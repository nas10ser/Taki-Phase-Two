#!/usr/bin/env node
/**
 * العودةُ لحساب المدير: لا تَعلق، ولا تُدمّر جلسةً سليمة (v17.00)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر: «عند النقر على الرجوع يعلّق ولا يخرج ... إلى حساب الأدمن».
 *    سببان مقيسان، وكلاهما يُختبر هنا **بتشغيل المنطق** لا بقراءة نصِّه:
 *    ① قفلٌ كان يُرفع ولا يُخفض ⇒ كلُّ نقرةٍ بعد الأولى لا تفعل شيئاً أبداً.
 *    ② ومهلةُ السباق كانت تُسمّى فشلاً فيُستدعى `signOut` — بينما
 *       `GoTrueClient._setSession` يحفظ الجلسة **قبل** إشعار المستمعين
 *       (قُرئ من مصدر المكتبة). أي أن المهلة كانت تمحو جلسةَ مديرٍ سليمة.
 * 🪤 والضبطُ الموجب لازم: خطأٌ **صريح** يجب أن يُخرِج فعلاً — وإلّا كان
 *    «الإصلاح» تعطيلاً للخروج لا تصحيحاً له.
 * 🔴 v17.25 — ③ الخروجُ عند الفشل كان `signOut()` بنطاقه الافتراضيّ `global`
 *    والجلسةُ جلسةُ الهدف ⇒ يُخرج التاجرَ من **كلّ أجهزته**. صار خروجَ هذا
 *    الجهاز (`authService.logout`) مع إبطال الجلستين المتروكتين.
 *    ④ وعند النجاح كانت جلسةُ التنكّر تبقى حيّةً على الخادم ⇒ تُبطَل — إن كانت
 *    للهدف حقّاً، ومن الرمز المقروء **قبل** الاستعادة — ويُنتظر الإبطالُ قبل
 *    الانتقال (الانتقالُ يُجهض الطلبات الطائرة).
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const ROOT = path.join(__dirname, '..');
const ts = require(path.join(ROOT, 'node_modules/typescript'));

let pass = 0, fail = 0;
const ck = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };

// جلستا الجهاز: التنكّرُ (الهدف `t`) في التخزين، ونسخةُ المدير (`a`) في الخزنة المحلّية.
const IMP = { access: 'imp.jwt.x', refresh: 'imp-rt', uid: 't' };
const ADMIN = { access: 'adm.jwt.x', refresh: 'adm-rt', uid: 'a' };

/**
 * يُحمّل الوحدةَ بعميلِ سوبابيس مزيَّف ونافذةٍ مزيَّفة وخدمةِ مصادقةٍ مزيَّفة.
 * `world.stored` = ما في تخزين الجلسة الآن؛ و`setSession` المزيَّفة تكتب فيه جلسةَ
 * المدير كما تفعل الحقيقيّة — فقراءةُ الرمز **بعدها** تجد المديرَ لا التنكّر.
 */
function load(fakeSupabase, nav, world) {
    const file = path.join(ROOT, 'src/context/stopImpersonating.ts');
    const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 },
    }).outputText;
    const mod = { exports: {} };
    const req = (id) => {
        // v17.26 — `revokeSessions` انتقل إلى `supabaseClient` (يناديه مسارُ «التوكن مرفوض» هناك).
        if (id.includes('supabaseClient')) return {
            supabase: fakeSupabase, storedTokens: () => world.stored,
            revokeSessions: (list) => new Promise((res) => {
                world.revokes.push(list.filter(Boolean).map((t) => t.access));
                setTimeout(() => { world.revokeDone++; res(); }, 30);
            }),
        };
        if (id.includes('authService')) return {
            authService: { logout: async () => { world.calls.push('logout'); world.stored = null; } },
        };
        return Module.createRequire(file)(id);
    };
    global.window = { location: { assign: (to) => { nav.push(to); world.doneAtNav.push(world.revokeDone); } } };
    global.localStorage = {
        _v: JSON.stringify({ adminId: 'a', targetId: 't', adminAccessToken: ADMIN.access, adminRefreshToken: ADMIN.refresh }),
        getItem() { return this._v; }, removeItem() { this._v = null; },
    };
    new Function('module', 'exports', 'require', js)(mod, mod.exports, req);
    return mod.exports.runStopImpersonating;
}

const mkWorld = (stored = IMP) => ({ stored, calls: [], revokes: [], revokeDone: 0, doneAtNav: [] });
const mkSupabase = (setSession, world) => ({
    from: () => ({ insert: () => ({ then: () => {} }) }),
    auth: {
        setSession: async (t) => {
            const r = await setSession(t);
            if (r && !r.error) world.stored = ADMIN;          // الاستعادةُ تحلّ محلّ التنكّر
            return r;
        },
        signOut: async (o) => { world.calls.push('signOut:' + ((o && o.scope) || 'global')); },
    },
});

const deps = () => { const st = { busy: [], cleared: 0, alerts: [], ref: { current: false } };
    return [st, { ref: st.ref, setBusy: (v) => st.busy.push(v), clear: () => { st.cleared++; },
                  alert: async (m) => { st.alerts.push(m); } }]; };

(async () => {
console.log('\nالعودةُ لحساب المدير');

// ① مهلةٌ (الجلسةُ محفوظةٌ فعلاً) ⇒ ينتقل للمدير ولا يُخرِج أحداً
{
    const nav = [], w = mkWorld();
    const run = load(mkSupabase(() => new Promise(() => {}), w), nav, w);   // لا تُحسم أبداً
    const [st, d] = deps();
    const t0 = Date.now();
    await run(d);
    ck('المهلةُ تنتقل إلى /admin', nav[0] === '/admin', `nav=${JSON.stringify(nav)}`);
    ck('ولا تُخرج أحداً (لا تُدمّر جلسةً محفوظة)', w.calls.length === 0, `calls=${w.calls}`);
    ck('ولا تُبطل شيئاً (لا نعلم أيُّ الجلستين في التخزين)', w.revokes.length === 0, JSON.stringify(w.revokes));
    ck('والقفلُ مفكوكٌ بعدها', st.ref.current === false);
    ck('وانتظرت المهلةَ فعلاً (≥٧ث)', Date.now() - t0 >= 7000, `${Date.now() - t0}ms`);
}

// ② خطأٌ صريح ⇒ يُخرِج ويُنبّه ويذهب للتسجيل (الضبطُ الموجب)
{
    const nav = [], w = mkWorld();
    const run = load(mkSupabase(async () => ({ error: { message: 'invalid refresh token' } }), w), nav, w);
    const [st, d] = deps();
    await run(d);
    ck('الخطأُ الصريح يُخرج هذا الجهاز (authService.logout)', w.calls.includes('logout'), `calls=${w.calls}`);
    ck('🔴 ولا يُخرج التاجرَ من كلّ أجهزته (لا signOut بنطاق global)', !w.calls.includes('signOut:global'),
        `calls=${w.calls} — نطاقُ global يُبطل كلَّ جلسات الهدف`);
    ck('ويُبطل جلسةَ التنكّر ونسخةَ المدير معاً', JSON.stringify(w.revokes.flat().sort()) === JSON.stringify([ADMIN.access, IMP.access].sort()),
        `أُبطل: ${JSON.stringify(w.revokes)}`);
    ck('وينتظر الإبطالَ قبل الانتقال', w.doneAtNav[w.doneAtNav.length - 1] >= 1, `اكتمل قبل الانتقال: ${w.doneAtNav}`);
    ck('ويذهب إلى /register', nav[nav.length - 1] === '/register', `nav=${JSON.stringify(nav)}`);
    ck('ويُنبّه المستخدم', st.alerts.length === 1, JSON.stringify(st.alerts));
    ck('ولا يذكر التنبيهُ قاعدةَ البيانات', !/supabase|session|token|RLS/i.test(st.alerts[0] || ''));
    ck('والقفلُ مفكوك', st.ref.current === false);
}

// ③ نجاحٌ ⇒ /admin بلا إخراج
{
    const nav = [], w = mkWorld();
    const run = load(mkSupabase(async () => ({ error: null }), w), nav, w);
    const [st, d] = deps();
    await run(d);
    ck('النجاحُ ينتقل إلى /admin', nav[0] === '/admin');
    ck('بلا خروج', w.calls.length === 0, `calls=${w.calls}`);
    ck('ويُنظّف حالةَ الانتحال', st.cleared === 1);
    ck('ويُبطل جلسةَ التنكّر — بالرمز المقروء قبل الاستعادة', JSON.stringify(w.revokes) === JSON.stringify([[IMP.access]]),
        `أُبطل: ${JSON.stringify(w.revokes)} — جلسةٌ باسم الهدف تبقى حيّةً على الخادم`);
    ck('وينتظر الإبطالَ قبل الانتقال', w.doneAtNav[0] === 1, `اكتمل قبل الانتقال: ${w.doneAtNav}`);
}

// ③ب نجاحٌ والجلسةُ المخزّنة **ليست** للهدف (نسخةٌ قديمة والمديرُ داخلٌ أصلاً) ⇒ لا إبطال
{
    const nav = [], w = mkWorld(ADMIN);
    const run = load(mkSupabase(async () => ({ error: null }), w), nav, w);
    const [, d] = deps();
    await run(d);
    ck('جلسةٌ ليست للهدف لا تُبطَل (وإلّا خرج المديرُ نفسُه)', w.revokes.length === 0, `أُبطل: ${JSON.stringify(w.revokes)}`);
    ck('وينتقل إلى /admin', nav[0] === '/admin');
}

// ③ج نجاحٌ ورمزٌ بلا هويّةٍ مقروءة ⇒ يمتنع (لا يُبطل ما لا يعرف صاحبَه)
{
    const nav = [], w = mkWorld({ access: null, refresh: 'imp-rt', uid: null });
    const run = load(mkSupabase(async () => ({ error: null }), w), nav, w);
    const [, d] = deps();
    await run(d);
    ck('رمزٌ مجهولُ الصاحب لا يُبطَل', w.revokes.length === 0, `أُبطل: ${JSON.stringify(w.revokes)}`);
}

// ④ القفلُ يمنع التزامنَ ولا يَعلق: نداءٌ ثانٍ **بعد** الأوّل يعمل
{
    const nav = [], w = mkWorld();
    const run = load(mkSupabase(async () => ({ error: null }), w), nav, w);
    const [st, d] = deps();
    await run(d);
    st.cleared = 0;
    global.localStorage._v = JSON.stringify({ adminId: 'a', targetId: 't', adminAccessToken: ADMIN.access, adminRefreshToken: ADMIN.refresh });
    await run(d);
    ck('نداءٌ ثانٍ يعمل (القفلُ لم يَعلق)', nav.length === 2, `nav=${JSON.stringify(nav)}`);
}

// ⑤ ولا شريطَ انتحالٍ ثانٍ يُغطّي الشريطَ السفليّ
ck('لا نسخةَ ثانيةً من شريط الانتحال',
    !fs.existsSync(path.join(ROOT, 'src/components/ImpersonationBanner.tsx'))
    && !/ImpersonationBanner/.test(fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8')),
    'الشريطُ السفليُّ كان يُغطّي الإشعاراتِ والشريطَ السفليّ');

console.log(`\n${fail ? '❌' : '✅'} ${pass} ناجحاً · ${fail} فاشلاً\n`);
process.exit(fail ? 1 : 0);
})();
