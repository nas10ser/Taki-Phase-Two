#!/usr/bin/env node
/**
 * شارةُ «👥 المتابعين» تتبع المتابعةَ فوراً — **تنفيذيّ** (v17.24)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 العيب: يضغط المشتري «متابعة» في صفحة المتجر فيبقى `👥 N` على حاله حتى
 *    تُفتح الصفحةُ بعد أكثر من دقيقة — والتعليقُ فوق الأثر كان يَعِد بـ«فوراً».
 *    وقِيس قبل الإصلاح بنفس هذا الحامل، على الكود الذي كان يُشحن:
 *      ① الذاكرة: حجزُ ٥ ⇐ الخادمُ ٦ ⇐ `getFollowerCount` = ٥ (دقيقةً كاملة).
 *      ② الترتيب: القراءةُ عند انقلاب `isFollowed` = ٥، والخادمُ بعد الحفظ ٦.
 *      ③ والإبطالُ وحده لا يكفي: حمولةٌ بطيئةٌ بدأت قبل الحفظ تُحسم بعد
 *         القراءة الطازجة فتكتب فوقها القديم (٦ ⇐ ٥ لكلّ سائلٍ بعدها).
 *
 * ── ما يُشغَّل هنا هو ما يُشحن ───────────────────────────────────────────
 *    `memoAsync.ts` · `userRepository.ts` (ومعه `saveProfile` الحقيقيُّ كاتباً)
 *    · `useStorePage.ts` (الحجزُ الحقيقيّ) — مترجمةً بـ`transpileModule`.
 *    وسوبابيس مزيَّفٌ يحسب العددَ **لحظةَ وصول الطلب** من صفوف
 *    `followed_merchants` كما تفعل `store_follower_count`، والكتابةُ تلتزم حين
 *    تُفتح بوّابتُها — فالترتيبُ محكومٌ بيد الاختبار لا متروكٌ لمؤقّتات.
 *
 * ── واختبارُ الاختبار مُدمَج: كسراتٌ تُحقن في المصدر ويجب أن يسقط كلٌّ منها
 *    **لسببه**: حذفُ الإبطال · القراءةُ قبل حسم الكتابة · حذفُ شرط «الطائرِ
 *    المسجَّل» من `memoAsync` · وعودةُ `isFollowed` إلى أثر الصفحة.
 *    والمرساةُ فريدةٌ أو يتوقّف الفحص: كسرةٌ لا تُحقن تمرّ كاذبة.
 *
 * ── وصفحةُ المتجر نفسُها لا تُشغَّل هنا (لا DOM في سلسلة البناء)، فوصلاتُها
 *    تُحرس بنيوياً في آخر الملفّ: أثرٌ واحدٌ يقرأ العدد ولا يتعلّق بـ`isFollowed`،
 *    وكلا الكاتبَين (المتابعة · الحجب) يُسلّم وعدَ كتابته، والمفتاحُ نصٌّ واحد.
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { walk } = require('./lib/walk');
const ROOT = path.join(__dirname, '..');
const ts = require(path.join(ROOT, 'node_modules/typescript'));

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

/*
 * 🔴 وعدٌ لا يُحسم أبداً يُفرغ حلقةَ الأحداث فيخرج Node **بصفرٍ صامت** — أي
 *    «نجح» في سلسلة `&&`. وقِيس على هذا الملفّ نفسِه: حذفُ الإبطال من المصدر
 *    الحقيقيّ جعل ③ تنضمّ إلى طلبٍ لن يُحسم قبلها، فطبع الاختبارُ ✗ ثمّ خرج ٠.
 *    و`beforeExit` لا يقع مع `process.exit()` الصريح (قِيس)، فوقوعُه هنا = تعلّق.
 */
let stage = 'البدء';
process.on('beforeExit', () => {
    console.log(`  ✗ تعلّق عند «${stage}»: وعدٌ لم يُحسم — والتعلّقُ فشلٌ لا نجاح`);
    process.exit(1);
});
/** يُشغّل سيناريو بكسرة، ويُحوّل الكسرةَ التي لا تُحقن إلى فشلٍ مُسمّى بدل الانهيار. */
const attempt = async (label, fn, mutations) => {
    stage = label;
    try { return await fn(mutations); } catch (e) { return { error: String(e && e.message || e) }; }
};
const tick = () => new Promise((r) => setTimeout(r, 0));
/** بوّابةٌ تُفتح بيد الاختبار. */
const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };

const S = 'store-A';
const OTHERS = 5;

/** خادمٌ مزيَّف: `users.followed_merchants` ودالّتا العدّ والحمولة وكتابةُ الملفّ. */
const makeServer = () => {
    const srv = {
        users: [
            ...Array.from({ length: OTHERS }, (_, i) => ({ id: 'u' + i, followed_merchants: [S] })),
            { id: 'viewer', followed_merchants: [] },
        ],
        calls: [], payloadGate: null, commitGate: null, failWrite: false,
    };
    srv.count = (s) => srv.users.filter((u) => (u.followed_merchants || []).includes(s)).length;
    srv.supabase = {
        rpc: (fn, args) => {
            srv.calls.push(fn);
            // 🪤 العددُ يُحسب **لحظةَ وصول الطلب** — كما ينفّذ الخادمُ الاستعلام.
            const n = srv.count(args.p_store_id);
            if (fn === 'store_follower_count') return tick().then(() => ({ data: n, error: null }));
            if (fn === 'taki_store_page') {
                return (srv.payloadGate ? srv.payloadGate.p : tick()).then(() => ({ data: { followers: n }, error: null }));
            }
            return Promise.resolve({ data: null, error: { message: 'rpc غير متوقّعة: ' + fn } });
        },
        from: (table) => ({
            upsert: (row) => (srv.commitGate ? srv.commitGate.p : tick()).then(() => {
                if (table !== 'users') return { error: { message: 'جدول غير متوقّع: ' + table } };
                if (srv.failWrite) return { error: { message: 'شبكة' } };
                const u = srv.users.find((x) => x.id === row.id);
                if (Array.isArray(row.followed_merchants)) u.followed_merchants = row.followed_merchants;
                return { error: null };
            }),
        }),
    };
    return srv;
};

/**
 * شجرةٌ جديدةٌ من الوحدات الثلاث لكلّ تشغيل (فلكلٍّ ذاكرتُه)، مع كسراتٍ
 * اختياريّة تُحقن في مصادرها. وما ليس قيدَ الاختبار يُستبدل ببديلٍ صغير.
 */
const load = (srv, mutations = {}) => {
    const cache = new Map();
    const stubs = {
        'services/supabaseClient': { supabase: srv.supabase },
        'services/authService': { authService: { setUser() {}, getUser() { return null; } } },
        'utils/helpers': { withTimeout: (p) => p },
        'utils/logger': { logger: { info() {}, log() {}, warn() {}, error() {} } },
        'repositories/branchRepository': { branchFromRow: (r) => r },
    };
    const loadFile = (abs) => {
        if (cache.has(abs)) return cache.get(abs).exports;
        const rel = path.relative(ROOT, abs);
        let code = fs.readFileSync(abs, 'utf8');
        for (const { anchor, to } of mutations[rel] || []) {
            if (code.split(anchor).length - 1 !== 1) throw new Error(`مرساةُ الكسرة ليست فريدة في ${rel} — الكسرةُ غيرُ موثوقة`);
            code = code.replace(anchor, () => to);
        }
        const js = ts.transpileModule(code, {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true },
        }).outputText;
        const mod = { exports: {} };
        cache.set(abs, mod);
        const req = (id) => {
            for (const [k, v] of Object.entries(stubs)) if (id.endsWith('/' + k)) return v;
            if (id.startsWith('.')) {
                const base = path.join(path.dirname(abs), id);
                for (const ext of ['.ts', '.tsx']) if (fs.existsSync(base + ext)) return loadFile(base + ext);
            }
            return Module.createRequire(abs)(id);
        };
        new Function('module', 'exports', 'require', js)(mod, mod.exports, req);
        return mod.exports;
    };
    loadFile(path.join(ROOT, 'src/utils/memoAsync.ts'));
    const u = loadFile(path.join(ROOT, 'src/repositories/userRepository.ts'));
    const page = loadFile(path.join(ROOT, 'src/hooks/useStorePage.ts'));
    return { R: u.userRepository, key: u.followerCountKey, page };
};

const VIEWER = { id: 'viewer', name: 'مشترٍ' };

/** ② فتحٌ ثمّ متابعةٌ ثمّ إلغاء — وفي كلٍّ يُطلب العددُ **قبل** أن تلتزم الكتابة. */
const followFlow = async (mutations) => {
    const srv = makeServer();
    const { R, page } = load(srv, mutations);
    page.startStorePage(S);
    const before = await R.getFollowerCount(S);          // ٥ — ومخزَّنٌ الآن دقيقة
    const toggle = async (list) => {
        srv.commitGate = gate();
        const write = R.saveProfile({ ...VIEWER, followedMerchants: list });
        const shown = R.followerCountAfter(S, write);
        await tick(); await tick();                        // خرج الطلبُ ولم تلتزم الكتابةُ بعد
        srv.commitGate.open();
        return shown;
    };
    const afterFollow = await toggle([S]);
    const afterUnfollow = await toggle([]);
    return { before, afterFollow, afterUnfollow };
};

/** ③ حمولةٌ بطيئةٌ حُسب عددُها قبل الحفظ، وتصل بعد القراءة الطازجة. */
const raceFlow = async (mutations) => {
    const srv = makeServer();
    const { R, page } = load(srv, mutations);
    srv.payloadGate = gate();
    page.startStorePage(S);                                 // حُسب العددُ (٥) ولم يصل
    const opening = R.getFollowerCount(S);                  // قراءةُ الفتح تنضمّ إليها
    const fresh = await R.followerCountAfter(S, R.saveProfile({ ...VIEWER, followedMerchants: [S] }));
    srv.payloadGate.open();                                 // القديمةُ تُحسم الآن — بعد الطازجة
    const late = await opening;
    await tick();
    const reopened = await R.getFollowerCount(S);           // فتحٌ ثانٍ داخل الدقيقة
    return { fresh, late, reopened };
};

const M_NO_INVALIDATE = { 'src/repositories/userRepository.ts': [{
    anchor: '        invalidateAsyncMemo(followerCountKey(storeId));\n',
    to: '',
}] };
const M_READ_FIRST = { 'src/repositories/userRepository.ts': [{
    anchor: '        await Promise.resolve(write).then(() => undefined, () => undefined);\n'
          + '        invalidateAsyncMemo(followerCountKey(storeId));\n'
          + '        return userRepository.getFollowerCount(storeId);\n',
    to: '        invalidateAsyncMemo(followerCountKey(storeId));\n'
      + '        const early = userRepository.getFollowerCount(storeId);\n'
      + '        await Promise.resolve(write).then(() => undefined, () => undefined);\n'
      + '        return early;\n',
}] };
// 🪤 v17.25: السطرُ صار يحمل شرطَ «الجوابُ الفاشلُ لا يُخزَّن» أيضاً — والكسرةُ تنزع
//    شرطَ «الطائرِ المسجَّل» **وحده** وتُبقي الآخر، فيسقط ③ لسببه لا لغيره.
const M_ANY_FLIGHT_WRITES = { 'src/utils/memoAsync.ts': [{
    anchor: '.then((v) => { if (live.get(key) === flight && !failed(v)) done.set(key, { at: Date.now(), value: v }); return v; })',
    to: '.then((v) => { if (!failed(v)) done.set(key, { at: Date.now(), value: v }); return v; })',
}] };

(async () => {
    console.log('\n👥 شارةُ المتابعين — مُقاسةٌ بالتنفيذ');

    // ① فتحُ الصفحة: القراءةُ الأولى تُصيب حجزَ الحمولة — بنفس المفتاح
    {
        const srv = makeServer();
        const { R, page, key } = load(srv);
        page.startStorePage(S);
        const n = await R.getFollowerCount(S);
        check('① فتحُ الصفحة يقرأ العددَ من الحمولة نفسِها (نداءٌ واحد)',
            n === OTHERS && srv.calls.join() === 'taki_store_page',
            `العدد=${n} · النداءات=${srv.calls.join(' ، ')}`);
        check('   والمفتاحُ هو نفسُه الذي كان قبل التوحيد', key(S) === `store_follower_count:${S}`, key(S));
    }

    // ② العيبُ المُبلَّغ: متابعةٌ ⇒ ٦ فوراً، وإلغاؤها ⇒ ٥
    const ok = await attempt('②', followFlow);
    check('② متابعةٌ ⇒ الشارةُ ٦ فوراً، وإلغاؤها ⇒ ٥',
        ok.before === 5 && ok.afterFollow === 6 && ok.afterUnfollow === 5, JSON.stringify(ok));

    // ③ طلبٌ أُبطل لا يكتب جوابَه
    const race = await attempt('③', raceFlow);
    check('③ حمولةٌ بدأت قبل الحفظ وعادت بعده لا تكتب القديمَ فوق الجديد',
        race.fresh === 6 && race.reopened === 6, JSON.stringify(race));

    // ④ فشلُ الحفظ: الشارةُ على رقم الخادم، والفشلُ يبقى لمن أطلق الكتابة
    stage = '④';
    {
        const srv = makeServer();
        const { R, page } = load(srv);
        page.startStorePage(S);
        await R.getFollowerCount(S);
        srv.failWrite = true;
        const [err, warn] = [console.error, console.warn];
        console.error = console.warn = () => {};
        const write = R.saveProfile({ ...VIEWER, followedMerchants: [S] });
        let n, threw = false, rejected = false;
        try { n = await R.followerCountAfter(S, write); } catch { threw = true; }
        try { await write; } catch { rejected = true; }
        [console.error, console.warn] = [err, warn];
        check('④ فشلُ الحفظ ⇒ الشارةُ على رقم الخادم (٥) والفشلُ لا يُبتلع عن مُطلِقه',
            n === 5 && !threw && rejected, `العدد=${n} · رمت=${threw} · رُفضت الكتابة=${rejected}`);
    }

    // ── 🔨 كسراتٌ مقصودة: يجب أن يسقط كلٌّ منها لسببه ──────────────────────
    console.log('\n🔨 كسراتٌ مقصودة');
    const b1 = await attempt('🔨 بلا إبطال', followFlow, M_NO_INVALIDATE);
    check('بلا إبطال ⇒ يعود الرقمُ المخزَّن (٥) بعد المتابعة',
        b1.afterFollow === 5, `كان يجب أن يسقط ② — جاء ${JSON.stringify(b1)}`);
    const b2 = await attempt('🔨 القراءة أوّلاً', followFlow, M_READ_FIRST);
    check('القراءةُ قبل حسم الكتابة ⇒ رقمُ ما قبل الحفظ (٥)',
        b2.afterFollow === 5, `كان يجب أن يسقط ② — جاء ${JSON.stringify(b2)}`);
    const b3 = await attempt('🔨 كلُّ طائرٍ يكتب', raceFlow, M_ANY_FLIGHT_WRITES);
    check('كلُّ طائرٍ يكتب ⇒ القديمُ (٥) يُقدَّم بعد الطازج',
        b3.fresh === 6 && b3.reopened === 5, `كان يجب أن يسقط ③ — جاء ${JSON.stringify(b3)}`);

    // ── وصلاتُ الصفحة — بنيويّةٌ لأن الصفحةَ لا تُشغَّل هنا ─────────────────
    stage = 'الوصلات';
    console.log('\n🔗 وصلاتُ صفحة المتجر');
    const strip = (src) => src
        .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
        .replace(/^[ \t]*\/\/[^\n]*$/gm, '');
    const PAGE = 'src/pages/StoreDetails.tsx';
    const pageSrc = fs.readFileSync(path.join(ROOT, PAGE), 'utf8');
    // المرساةُ هي **القراءة** نفسُها: أيُّ أثرٍ يحويها هو ما يُقاس — فلو عاد
    // الأثرُ القديم (يقرأ عند انقلاب isFollowed) سُمّيت تبعيّاتُه في سبب السقوط.
    const READ = 'userRepository.getFollowerCount(';
    const wiring = (raw) => {
        const s = strip(raw);
        const at = s.indexOf(READ);
        const open = at < 0 ? -1 : s.lastIndexOf('useEffect(', at);
        const depsM = open < 0 ? null : /\},\s*\[([^\]]*)\]\);/.exec(s.slice(at));
        const deps = depsM ? depsM[1].split(',').map((x) => x.trim()).filter(Boolean).sort() : [];
        const effect = depsM ? s.slice(open, at + depsM.index) : '';
        return {
            deps,
            reads: s.split(READ).length - 1,
            afterWrite: effect.includes('userRepository.followerCountAfter('),
            follow: /const (\w+) = toggleFollowMerchant\(id\);\s*setFollowWrite\(\{ store: id, done: \1 \}\);[\s\S]{0,400}?await \1;\s*\};/.test(s),
            block: /const (\w+) = toggleBlockMerchant\(id\);\s*if \(isFollowed\) setFollowWrite\(\{ store: id, done: \1 \}\);\s*await \1;/.test(s),
        };
    };
    const w = wiring(pageSrc);
    check('أثرٌ واحدٌ يقرأ العدد، ويقيس بعد الكتابة الملتزمة لا عند انقلاب isFollowed',
        JSON.stringify(w.deps) === JSON.stringify(['followWrite', 'id']) && w.reads === 1 && w.afterWrite,
        `التبعيّات=[${w.deps}] · قراءات=${w.reads} · يقيس بعد الكتابة=${w.afterWrite}`);
    check('زرُّ المتابعة يُسلّم وعدَ كتابته ثمّ ينتظره (فلا يُبتلع فشلُه)', w.follow);
    check('والحجبُ يُسلّم وعدَه حين يُسقط متابعةً', w.block);

    const back = pageSrc.replace('}, [id, followWrite]);', '}, [id, followWrite, isFollowed]);');
    check('🔨 كسرة: عودةُ isFollowed إلى الأثر تُسقط الفحص',
        back !== pageSrc && wiring(back).deps.includes('isFollowed'), 'الكسرةُ لم تُحقن أو لم تُرصد');

    // والمفتاحُ نصٌّ واحد في الواجهة كلّها: تعريفُ `followerCountKey` وحده
    const spellings = walk(ROOT, ['src'], /\.(ts|tsx)$/)
        .flatMap((f) => (strip(fs.readFileSync(path.join(ROOT, f), 'utf8')).match(/store_follower_count:/g) || []).map(() => f));
    check('مفتاحُ الذاكرة مكتوبٌ مرّةً واحدة (followerCountKey)',
        spellings.length === 1 && spellings[0] === 'src/repositories/userRepository.ts', spellings.join(' ، '));

    console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} ناجح · ${fail} فاشل\n`);
    process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('✗ تعذّر التشغيل:', e && e.stack || e); process.exit(1); });
