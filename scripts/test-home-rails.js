#!/usr/bin/env node
/**
 * رقاقتا الرئيسية على «وصل حديثاً» و«ينتهي قريباً» — **تنفيذيّ** (v17.30)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر (ثلاثُ لقطاتٍ من تطبيق آيفون، ١٨ ديسمبر ٢٠٢٦): «تأكّد من أن الفلاترَ
 *    العلويّة تعمل مع وصل حديثاً، ينتهي قريباً، وكل العروض — أمّا الأكثر تداولاً
 *    فأبقِه». الشبكةُ كانت تتبع الرقاقتين، والرفّان لا (الحمولةُ بلا قسمٍ ولا فئة).
 *
 * ── ما يُشغَّل هنا هو ما يُشحن ───────────────────────────────────────────
 *    `useHomePayload.ts` و`utils/homeRails.ts` مترجمَين بـ`transpileModule`، وخطّافاتُ
 *    React تُشغَّل بمشغّلٍ صغيرٍ هنا (لا DOM في سلسلة البناء)، وسوبابيس مزيَّفٌ تُحسم
 *    طلباتُه بيد الاختبار — فالترتيبُ محكومٌ لا متروكٌ لمؤقّتات. والسيناريوهات:
 *      ① بلا رقاقة: نداءٌ واحد (الحمولة) ولا نداءَ ثانٍ — الفتحةُ العاديّة كما كانت.
 *      ② رقاقةٌ: معاملاتُ `taki_home_rails` حرفاً، وما يُعرض قبل الجواب ما يطابقها
 *         وحده، ثمّ جوابُ الخادم؛ و«الأكثر تداولاً» من الحمولة لا يُمسّ.
 *      ③ جوابٌ قديم (رقاقةٌ أُبدلت قبل وصوله) يُهمَل.
 *      ④ تعذّرُ الخادم (ومنه «الدالّةُ غيرُ موجودة» قبل تشغيل الهجرة): يبقى ما يطابق.
 *      ⑤ إطفاءُ الرقاقة في أثناء الطلب: الحمولةُ كما هي، ومؤشّرُ التحميل ينطفئ.
 *      ⑥ العودةُ إلى التطبيق: الرفّان يُعادان بالكابح نفسِه، وبلا رقاقةٍ لا شيء.
 *      ⑦ تغيّرُ النطاق برقاقةٍ قائمة يُعيد سؤالَ الرفّين بالنطاق الجديد.
 *    ثمّ «عرض المزيد» (`withRailFilter`) والمرآةُ (`matchesRailFilter`) مقارنةً بشرط
 *    `browse_deals` المكتوب في الهجرة نفسِها.
 *
 * ── واختبارُ الاختبار مُدمَج: كسراتٌ تُحقن في المصدر ويجب أن يسقط كلٌّ منها
 *    **لسببه**، والمرساةُ فريدةٌ أو يتوقّف الفحص (كسرةٌ لا تُحقن تمرّ كاذبة).
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const ROOT = path.join(__dirname, '..');
const ts = require(path.join(ROOT, 'node_modules/typescript'));

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

// وعدٌ لا يُحسم يُفرغ حلقةَ الأحداث فيخرج Node بصفرٍ صامت — والتعلّقُ فشل.
let stage = 'البدء';
process.on('beforeExit', () => { console.log(`  ✗ تعلّق عند «${stage}»`); process.exit(1); });

// ── مشغّلُ خطّافاتٍ صغير: ما يكفي هذا الخطّاف وحده ─────────────────────────
const makeRunner = () => {
    let slots = [], i = 0, queued = [], dirty = false, comp, props, out;
    const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
    const R = {
        useState(init) {
            const k = i++;
            if (!(k in slots)) slots[k] = { v: typeof init === 'function' ? init() : init };
            const s = slots[k];
            return [s.v, (nv) => { const v = typeof nv === 'function' ? nv(s.v) : nv; if (!Object.is(v, s.v)) { s.v = v; dirty = true; } }];
        },
        useRef(init) { const k = i++; if (!(k in slots)) slots[k] = { current: init }; return slots[k]; },
        useMemo(fn, deps) {
            const k = i++; const s = slots[k];
            if (s && same(s.deps, deps)) return s.v;
            slots[k] = { v: fn(), deps }; return slots[k].v;
        },
        useCallback(fn, deps) { return R.useMemo(() => fn, deps); },
        useEffect(fn, deps) {
            const k = i++; const s = slots[k];
            if (s && same(s.deps, deps)) return;
            queued.push(() => { if (s && s.cleanup) s.cleanup(); const c = fn(); slots[k] = { deps, cleanup: typeof c === 'function' ? c : null }; });
        },
    };
    const render = () => { i = 0; queued = []; dirty = false; out = comp(props); const fx = queued; queued = []; fx.forEach((f) => f()); };
    const settle = async () => {
        for (let n = 0; n < 100; n++) {
            await new Promise((r) => setTimeout(r, 0));
            if (dirty) render(); else return;
        }
        throw new Error('حلقةُ تصيير');
    };
    return {
        R,
        mount: async (c, p) => { comp = c; props = p; render(); await settle(); },
        update: async (p) => { props = p; render(); await settle(); },
        settle,
        get out() { return out; },
        unmount: () => slots.forEach((s) => s && s.cleanup && s.cleanup()),
    };
};

// ── سوبابيس مزيَّف: كلُّ نداءٍ يُسجَّل ويُحسم بيد الاختبار ───────────────────
const makeServer = () => {
    const calls = [];
    const supabase = {
        rpc(name, args) {
            let resolve;
            const p = new Promise((r) => { resolve = r; });
            calls.push({ name, args, resolve, settled: false });
            return p;
        },
    };
    const pending = (name) => calls.filter((c) => c.name === name && !c.settled);
    // نداءٌ غائب (تحت كسرةٍ مثلاً) لا يُسقط السيناريو: يُكمل ويحكم الفحصُ المقصود.
    const answer = (call, res) => { if (!call) return false; call.settled = true; call.resolve(res); return true; };
    const find = (name, pred) => pending(name).find(pred);
    return { supabase, calls, pending, answer, find };
};

// ── بيئةُ المتصفّح التي يلمسها الخطّاف: مستمعاتُ العودة وحدها ─────────────────
const listeners = [];
const target = () => ({
    addEventListener: (t, f) => listeners.push({ t, f }),
    removeEventListener: (t, f) => { const k = listeners.findIndex((l) => l.t === t && l.f === f); if (k >= 0) listeners.splice(k, 1); },
});
global.document = Object.assign(target(), { visibilityState: 'visible' });
global.window = target();
const fire = (t) => listeners.filter((l) => l.t === t).forEach((l) => l.f());

// ── تحميلُ الملفّين كما يُشحنان، مع كسراتٍ اختياريّة ─────────────────────────
const load = (srv, runner, mutations = {}) => {
    const cache = new Map();
    const stubs = {
        'services/supabaseClient': { supabase: srv.supabase },
        'repositories/dealRepository': {
            // مرآةُ ما يخصّ الاختبارَ من `mapRowToDeal`: الفئةُ الغائبةُ «الكل».
            dealRepository: { mapRowToDeal: (d) => ({ ...d, gender: d.gender || 'all' }) },
        },
        'repositories/contestRepository': { sanitizeContestRow: (c) => c },
    };
    const loadFile = (abs) => {
        if (cache.has(abs)) return cache.get(abs).exports;
        const rel = path.relative(ROOT, abs);
        let code = fs.readFileSync(abs, 'utf8');
        for (const { anchor, to } of mutations[rel] || []) {
            if (code.split(anchor).length - 1 !== 1) throw new Error(`مرساةُ الكسرة ليست فريدة في ${rel}: ${anchor.slice(0, 60)}`);
            code = code.replace(anchor, () => to);
        }
        const js = ts.transpileModule(code, {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true },
        }).outputText;
        const mod = { exports: {} };
        cache.set(abs, mod);
        const req = (id) => {
            if (id === 'react') return runner.R;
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
    return {
        hook: loadFile(path.join(ROOT, 'src/hooks/useHomePayload.ts')).useHomePayload,
        rails: loadFile(path.join(ROOT, 'src/utils/homeRails.ts')),
    };
};

// ── بياناتٌ: حمولةٌ بلا رقاقة، وجوابا الخادم برقاقتين ─────────────────────────
const D = (id, category, gender) => ({ id, category, gender });
const PAYLOAD = {
    trending: [D('t1', 'Sports', 'men'), D('t2', 'Cafe', 'all'), D('t3', 'Library', 'kids')],
    fresh:    [D('f1', 'Cafe', 'all'), D('f2', 'Sports', 'men'), D('f3', 'all', 'women'), D('f4', 'Cafe', null), D('f5', 'Library', 'kids')],
    ending:   [D('e1', 'Sports', 'men'), D('e2', 'Cafe', 'women')],
    season: [], coming: [], banners: [], contests: [],
};
const CAFE  = { fresh: [D('c1', 'Cafe', 'all'), D('c2', 'Cafe', 'all'), D('c3', 'all', 'all')], ending: [D('ce', 'Cafe', 'all')] };
const SPORT = { fresh: [D('s1', 'Sports', 'men'), D('s2', 'all', 'all')], ending: [] };
const LIB   = { fresh: [D('l1', 'Library', 'kids'), D('l2', 'all', 'all')], ending: [D('le', 'Library', 'all')] };
const ids = (a) => (a || []).map((d) => d.id).join(',') || '∅';
const BASE = { city: null, region: null, expand: true, mall: null, seasonId: null, blocked: [] };

/** يُشغّل السيناريوهات السبعة كلَّها ويُرجع ما قِيس — لا يحكم؛ الحكمُ بعده. */
const scenarios = async (mutations) => {
    listeners.length = 0;   // مستمعاتُ تشغيلٍ سابقٍ انهار لا تُطلَق هنا
    const m = {};
    // ① بلا رقاقة
    stage = '① بلا رقاقة';
    let srv = makeServer(); let run = makeRunner(); let L = load(srv, run, mutations);
    await run.mount(L.hook, { ...BASE, category: 'all', gender: 'all' });
    srv.answer(srv.pending('taki_home_payload')[0], { data: PAYLOAD, error: null });
    await run.settle();
    m.plain = { calls: srv.calls.map((c) => c.name), fresh: ids(run.out.payload.fresh), railsLoading: run.out.railsLoading,
                payloadArgs: srv.calls[0].args };

    // ② رقاقةُ «مقاهي»
    stage = '② رقاقة';
    await run.update({ ...BASE, category: 'Cafe', gender: 'all' });
    const q2 = srv.pending('taki_home_rails');
    m.cafeArgs = q2.length === 1 ? q2[0].args : null;
    m.cafeWaiting = { fresh: ids(run.out.payload.fresh), ending: ids(run.out.payload.ending), trending: ids(run.out.payload.trending), loading: run.out.railsLoading };
    srv.answer(q2[0], { data: CAFE, error: null });
    await run.settle();
    m.cafeDone = { fresh: ids(run.out.payload.fresh), ending: ids(run.out.payload.ending), trending: ids(run.out.payload.trending), loading: run.out.railsLoading };
    m.payloadCalls2 = srv.calls.filter((c) => c.name === 'taki_home_payload').length;

    // ③ رقاقتان متتاليتان، والجوابان يصلان بترتيبٍ معكوس
    stage = '③ جوابٌ قديم';
    // ③أ القديمُ يصل أوّلاً: لا يُعرض، ولا يُطفئ مؤشّرَ الطلب الحاليّ
    await run.update({ ...BASE, category: 'Library', gender: 'all' });
    const qLib = srv.find('taki_home_rails', (c) => c.args.p_category === 'Library');
    await run.update({ ...BASE, category: 'Sports', gender: 'all' });
    const qSport = srv.find('taki_home_rails', (c) => c.args.p_category === 'Sports');
    srv.answer(qLib, { data: LIB, error: null });
    await run.settle();
    m.staleFirst = { fresh: ids(run.out.payload.fresh), loading: run.out.railsLoading };
    srv.answer(qSport, { data: SPORT, error: null });
    await run.settle();
    m.sportShown = { fresh: ids(run.out.payload.fresh), ending: ids(run.out.payload.ending), loading: run.out.railsLoading };
    // ③ب القديمُ يصل أخيراً: لا يمحو جوابَ الحاليّ
    await run.update({ ...BASE, category: 'Cafe', gender: 'all' });
    const qCafe = srv.find('taki_home_rails', (c) => c.args.p_category === 'Cafe');
    await run.update({ ...BASE, category: 'Library', gender: 'all' });
    const qLib2 = srv.find('taki_home_rails', (c) => c.args.p_category === 'Library');
    srv.answer(qLib2, { data: LIB, error: null });
    await run.settle();
    srv.answer(qCafe, { data: CAFE, error: null });
    await run.settle();
    m.staleLast = { fresh: ids(run.out.payload.fresh), ending: ids(run.out.payload.ending), loading: run.out.railsLoading };

    // ④ تعذّرُ الخادم (الهجرةُ لم تُشغَّل: PGRST202) برقاقة «رجال»
    stage = '④ تعذّر';
    await run.update({ ...BASE, category: 'all', gender: 'men' });
    const q4 = srv.find('taki_home_rails', (c) => c.args.p_gender === 'men');
    srv.answer(q4, { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.taki_home_rails' } });
    await run.settle();
    m.failed = { fresh: ids(run.out.payload.fresh), ending: ids(run.out.payload.ending), loading: run.out.railsLoading,
                 args: q4 ? { g: q4.args.p_gender, c: q4.args.p_category } : null };

    // ⑤ رقاقةٌ في الطريق ثمّ تُطفأ
    stage = '⑤ إطفاء';
    await run.update({ ...BASE, category: 'Cafe', gender: 'all' });
    const q5 = srv.find('taki_home_rails', (c) => c.args.p_category === 'Cafe');
    await run.update({ ...BASE, category: 'all', gender: 'all' });
    m.offWhileWaiting = { fresh: ids(run.out.payload.fresh), loading: run.out.railsLoading };
    srv.answer(q5, { data: CAFE, error: null });
    await run.settle();
    m.offAfter = { fresh: ids(run.out.payload.fresh), loading: run.out.railsLoading };

    // ⑥ العودةُ إلى التطبيق: بلا رقاقةٍ لا رفَّين، وبرقاقةٍ بالكابح
    stage = '⑥ العودة';
    const realNow = Date.now; let clock = realNow();
    Date.now = () => clock;
    try {
        clock += 60_000;
        const before = srv.calls.filter((c) => c.name === 'taki_home_rails').length;
        fire('visibilitychange'); fire('focus'); fire('pageshow');
        await run.settle();
        m.backNoChip = srv.calls.filter((c) => c.name === 'taki_home_rails').length - before;
        await run.update({ ...BASE, category: 'Cafe', gender: 'all' });
        srv.pending('taki_home_rails').forEach((c) => srv.answer(c, { data: CAFE, error: null }));
        await run.settle();
        const n0 = srv.calls.filter((c) => c.name === 'taki_home_rails').length;
        clock += 5_000;
        fire('visibilitychange'); fire('focus'); fire('pageshow');
        await run.settle();
        m.backSoon = srv.calls.filter((c) => c.name === 'taki_home_rails').length - n0;
        clock += 31_000;
        fire('visibilitychange'); fire('focus'); fire('pageshow');
        await run.settle();
        m.backLater = srv.calls.filter((c) => c.name === 'taki_home_rails').length - n0 - m.backSoon;
        srv.pending('taki_home_rails').forEach((c) => srv.answer(c, { data: CAFE, error: null }));
        srv.pending('taki_home_payload').forEach((c) => srv.answer(c, { data: PAYLOAD, error: null }));
        await run.settle();
    } finally { Date.now = realNow; }

    // ⑦ تغيّرُ النطاق برقاقةٍ قائمة
    stage = '⑦ النطاق';
    await run.update({ ...BASE, city: 'riyadh', region: 'central', category: 'Cafe', gender: 'all' });
    const q7 = srv.pending('taki_home_rails');
    m.scope = q7.length === 1 ? { city: q7[0].args.p_city, region: q7[0].args.p_region, cat: q7[0].args.p_category } : { n: q7.length };
    srv.calls.filter((c) => !c.settled).forEach((c) => srv.answer(c, { data: c.name === 'taki_home_rails' ? CAFE : PAYLOAD, error: null }));
    await run.settle();
    run.unmount();
    m.leftListeners = listeners.length;
    stage = 'انتهى';
    return m;
};

const verdicts = (m) => {
    const v = {};
    v.plain = m.plain.calls.join(',') === 'taki_home_payload' && m.plain.fresh === 'f1,f2,f3,f4,f5' && m.plain.railsLoading === false;
    v.payloadUnfiltered = !('p_category' in m.plain.payloadArgs) && !('p_gender' in m.plain.payloadArgs);
    v.cafeArgs = !!m.cafeArgs && JSON.stringify(m.cafeArgs) === JSON.stringify({
        p_category: 'Cafe', p_gender: null, p_city: null, p_region: null, p_expand: true, p_mall: null, p_blocked: null });
    v.cafeWaiting = m.cafeWaiting.fresh === 'f1,f3,f4' && m.cafeWaiting.ending === 'e2' && m.cafeWaiting.loading === true;
    v.cafeDone = m.cafeDone.fresh === 'c1,c2,c3' && m.cafeDone.ending === 'ce' && m.cafeDone.loading === false;
    v.trending = m.cafeWaiting.trending === 't1,t2,t3' && m.cafeDone.trending === 't1,t2,t3' && m.payloadCalls2 === 1;
    // ما يطابق «رياضة» من الحمولة: f2 (رياضة) وf3 (قسمُه «الكل»).
    v.stale = m.staleFirst.fresh === 'f2,f3' && m.staleFirst.loading === true
           && m.sportShown.fresh === 's1,s2' && m.sportShown.ending === '∅' && m.sportShown.loading === false
           && m.staleLast.fresh === 'l1,l2' && m.staleLast.ending === 'le' && m.staleLast.loading === false;
    // ما يطابق «رجال»: f1 (الكل) · f2 (رجال) · f4 (فئتُه غائبة ⇒ «الكل» كما تقرؤها mapRowToDeal) — وe1 وحده.
    v.failed = m.failed.fresh === 'f1,f2,f4' && m.failed.ending === 'e1' && m.failed.loading === false
             && !!m.failed.args && m.failed.args.g === 'men' && m.failed.args.c === null;
    v.off = m.offWhileWaiting.fresh === 'f1,f2,f3,f4,f5' && m.offWhileWaiting.loading === false
         && m.offAfter.fresh === 'f1,f2,f3,f4,f5' && m.offAfter.loading === false;
    v.back = m.backNoChip === 0 && m.backSoon === 0 && m.backLater === 1;
    v.scope = m.scope.city === 'riyadh' && m.scope.region === 'central' && m.scope.cat === 'Cafe';
    v.listeners = m.leftListeners === 0;
    return v;
};

/** ما يُطبع عند السقوط — مقاسُ كلِّ فحصٍ وحده. */
const details = (m) => ({
    plain: m.plain, payloadUnfiltered: m.plain.payloadArgs, cafeArgs: m.cafeArgs, cafeWaiting: m.cafeWaiting,
    cafeDone: m.cafeDone, trending: { w: m.cafeWaiting.trending, d: m.cafeDone.trending, payloadCalls: m.payloadCalls2 },
    stale: { first: m.staleFirst, sport: m.sportShown, last: m.staleLast }, failed: m.failed,
    off: { waiting: m.offWhileWaiting, after: m.offAfter }, back: { noChip: m.backNoChip, soon: m.backSoon, later: m.backLater },
    scope: m.scope, listeners: m.leftListeners,
});

const NAMES = {
    plain: '① بلا رقاقة: نداءُ الحمولة وحده، والرفُّ كما هو',
    payloadUnfiltered: '① والحمولةُ لا تحمل رقاقةً أبداً («الأكثر تداولاً» يبقى)',
    cafeArgs: '② «مقاهي»: معاملاتُ taki_home_rails حرفاً (والفئةُ «الكل» ⇐ null)',
    cafeWaiting: '② وقبل الجواب: ما يطابق من الحمولة وحده (f1 · f3 قسمُه «الكل» · f4 فئتُه غائبة) ومؤشّرُ التحميل يعمل',
    cafeDone: '② وبعده: جوابُ الخادم، ومؤشّرُ التحميل ينطفئ',
    trending: '② و«الأكثر تداولاً» لم يتغيّر في الحالتين، ولا نداءَ حمولةٍ ثانٍ',
    stale: '③ جوابُ رقاقةٍ تُركت يُهمَل — وصل قبل الحاليّ (لا يُطفئ مؤشّرَه) أو بعده (لا يمحو جوابَه)',
    failed: '④ تعذّرُ الخادم (PGRST202): يبقى ما يطابق «رجال» من الحمولة، والمؤشّرُ ينطفئ',
    off: '⑤ إطفاءُ الرقاقة في أثناء الطلب: الحمولةُ فوراً، وجوابُها المتأخّر لا يُعرض',
    back: '⑥ العودةُ: بلا رقاقةٍ لا رفَّين · خلال المهلة لا شيء · بعدها نداءٌ واحد',
    scope: '⑦ تغيّرُ النطاق برقاقةٍ قائمة يسأل بالنطاق الجديد',
    listeners: 'وكلُّ مستمعٍ يُزال عند المغادرة',
};

const HOOK = 'src/hooks/useHomePayload.ts';
const RAILS = 'src/utils/homeRails.ts';
const MUTATIONS = [
    { name: 'حذفُ إهمال الجواب القديم', breaks: 'stale',
      m: { [HOOK]: [{ anchor: '        if (railsKeyRef.current !== mine) return;\n', to: '' }] } },
    { name: 'الرفّان يُسألان بلا رقاقة', breaks: 'plain',
      m: { [HOOK]: [{ anchor: "    const railsKey = (cat || gen) ? `${sig}|${cat ?? ''}|${gen ?? ''}` : '';", to: "    const railsKey = `${sig}|${cat ?? ''}|${gen ?? ''}`;" }] } },
    { name: 'العودةُ تسأل عن الرفّين بلا رقاقة', breaks: 'back',
      m: { [HOOK]: [{ anchor: '        if (!mine) return;\n', to: '' }] } },
    { name: 'القسمُ لا يُرسل', breaks: 'cafeArgs',
      m: { [HOOK]: [{ anchor: '                p_category: railFilterValue(q.category),', to: '                p_category: null,' }] } },
    { name: 'الحمولةُ غيرُ المرشَّحة عند التعذّر (العيبُ الذي بلّغ عنه ناصر)', breaks: 'failed',
      m: { [RAILS]: [{ anchor: '    return { ...payload, fresh: payload.fresh.filter(keep), ending: payload.ending.filter(keep) };', to: '    return payload;' }] } },
    { name: 'المرآةُ تنسى «الكل» في القسم', breaks: 'cafeWaiting',
      m: { [RAILS]: [{ anchor: "    return (!c || d.category === c || d.category === 'all')", to: '    return (!c || d.category === c)' }] } },
    { name: 'المرآةُ تنسى الفئة', breaks: 'failed',
      m: { [RAILS]: [{ anchor: "        && (!g || d.gender === g || d.gender === 'all');", to: ';' }] } },
    { name: 'مؤشّرُ التحميل لا ينطفئ عند الإطفاء', breaks: 'off',
      m: { [HOOK]: [{ anchor: '        if (!railsKey) { setRailsLoading(false); return; }', to: '        if (!railsKey) return;' }] } },
    { name: 'العودةُ بلا كابح', breaks: 'back',
      m: { [HOOK]: [{ anchor: '        if (opts?.throttled && Date.now() - railsAtRef.current < REFETCH_MIN_MS) return;\n        railsAtRef.current = Date.now();\n        const q = paramsRef.current;\n        setRailsLoading(true);', to: '        railsAtRef.current = Date.now();\n        const q = paramsRef.current;\n        setRailsLoading(true);' }] } },
    { name: 'النطاقُ خارجُ مفتاح الرفّين', breaks: 'scope',
      m: { [HOOK]: [{ anchor: "    const railsKey = (cat || gen) ? `${sig}|${cat ?? ''}|${gen ?? ''}` : '';", to: "    const railsKey = (cat || gen) ? `${cat ?? ''}|${gen ?? ''}` : '';" }] } },
];

(async () => {
    console.log('\nرقاقتا الرئيسية على الرفّين — الخطّافُ الحقيقيّ');
    const m = await scenarios({});
    const v = verdicts(m);
    const detail = details(m);
    for (const [k, n] of Object.entries(NAMES)) check(n, v[k], JSON.stringify(detail[k]));

    console.log('\nالمرآةُ و«عرض المزيد» — الملفُّ الحقيقيّ');
    const { rails } = load(makeServer(), makeRunner(), {});
    const mig = fs.readFileSync(path.join(ROOT, 'supabase/migrations/v17_30_home_rail_filters.sql'), 'utf8');
    // الهجرةُ ترفض التنفيذ ما لم يكن هذا شرطَ browse_deals — والمرآةُ تُقاس عليه.
    check('الهجرةُ تشترط شرطَ browse_deals الذي تعكسه المرآة («القيمةُ أو الكل»)',
        mig.includes("(d.category = %L OR d.category = ''all'')") && mig.includes("(d.gender = %L OR d.gender = ''all'')"));
    const cases = [
        [{ category: 'Cafe', gender: 'men' }, 'Cafe', null, true], [{ category: 'all', gender: 'men' }, 'Cafe', null, true],
        [{ category: 'Sports', gender: 'all' }, 'Cafe', null, false], [{ category: null, gender: 'all' }, 'Cafe', null, false],
        [{ category: 'Cafe', gender: 'women' }, null, 'men', false], [{ category: 'Cafe', gender: 'all' }, null, 'men', true],
        [{ category: 'Cafe', gender: 'women' }, 'Cafe', 'women', true], [{ category: 'all', gender: 'all' }, 'Cafe', 'kids', true],
        [{ category: 'Sports', gender: 'kids' }, 'all', 'all', true], [{ category: 'Sports', gender: 'kids' }, '', '', true],
    ];
    const bad = cases.filter(([d, c, g, want]) => rails.matchesRailFilter(d, c, g) !== want);
    check(`المرآةُ تطابق «القيمةُ أو الكل» في ${cases.length} حالات`, bad.length === 0, JSON.stringify(bad));
    const urls = [
        [['/deals?type=fresh', 'Cafe', 'all'], '/deals?type=fresh&cat=Cafe'],
        [['/deals?type=ending', 'all', 'women'], '/deals?type=ending&gender=women'],
        [['/deals?type=all', 'Cafe', 'kids'], '/deals?type=all&cat=Cafe&gender=kids'],
        [['/deals?type=trending', 'all', 'all'], '/deals?type=trending'],
        [['/deals', 'Food', null], '/deals?cat=Food'],
    ];
    const badU = urls.map(([a, want]) => [a, want, rails.withRailFilter(...a)]).filter(([, w, got]) => w !== got);
    check('«عرض المزيد» يحمل الرقاقتين — وبلا رقاقةٍ الرابطُ كما هو حرفاً', badU.length === 0, JSON.stringify(badU));

    console.log('\nاختبارُ الاختبار — كلُّ كسرةٍ تُسقط فحصَها هي');
    for (const mu of MUTATIONS) {
        let mv, mm, err = null;
        try { mm = await scenarios(mu.m); mv = verdicts(mm); } catch (e) { err = String(e && e.message || e); }
        // TAKI_VERBOSE=1 يطبع ما قاسه الفحصُ تحت الكسرة — ليُرى أنه سقط لسببها هي.
        if (process.env.TAKI_VERBOSE && mm) console.log('      ' + JSON.stringify(details(mm)[mu.breaks]));
        if (err && /مرساةُ الكسرة/.test(err)) { check(`كسرة «${mu.name}» تُحقن`, false, err); continue; }
        check(`كسرة «${mu.name}» يُسقطها فحصُ «${NAMES[mu.breaks].slice(0, 40)}…»`, !!mv && mv[mu.breaks] === false,
            err ? `انهار بدل أن يسقط الفحص: ${err}` : 'مرّ الفحصُ والكودُ مكسور');
    }

    console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} ناجح · ${fail} فاشل\n`);
    process.exit(fail === 0 ? 0 : 1);
})();
