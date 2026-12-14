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
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const ROOT = path.join(__dirname, '..');
const ts = require(path.join(ROOT, 'node_modules/typescript'));

let pass = 0, fail = 0;
const ck = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };

/** يُحمّل الوحدةَ بعميلِ سوبابيس مزيَّف ونافذةٍ مزيَّفة. */
function load(fakeSupabase, nav) {
    const file = path.join(ROOT, 'src/context/stopImpersonating.ts');
    const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 },
    }).outputText;
    const mod = { exports: {} };
    const req = (id) => id.includes('supabaseClient') ? { supabase: fakeSupabase } : Module.createRequire(file)(id);
    global.window = { location: { assign: (to) => nav.push(to) } };
    global.localStorage = {
        _v: JSON.stringify({ adminId: 'a', targetId: 't', adminAccessToken: 'x', adminRefreshToken: 'y' }),
        getItem() { return this._v; }, removeItem() { this._v = null; },
    };
    new Function('module', 'exports', 'require', js)(mod, mod.exports, req);
    return mod.exports.runStopImpersonating;
}

const mkSupabase = (setSession, calls) => ({
    from: () => ({ insert: () => ({ then: () => {} }) }),
    auth: { setSession, signOut: async () => { calls.push('signOut'); } },
});

const deps = () => { const st = { busy: [], cleared: 0, alerts: [], ref: { current: false } };
    return [st, { ref: st.ref, setBusy: (v) => st.busy.push(v), clear: () => { st.cleared++; },
                  alert: async (m) => { st.alerts.push(m); } }]; };

(async () => {
console.log('\nالعودةُ لحساب المدير');

// ① مهلةٌ (الجلسةُ محفوظةٌ فعلاً) ⇒ ينتقل للمدير ولا يُخرِج أحداً
{
    const nav = [], calls = [];
    const run = load(mkSupabase(() => new Promise(() => {}), calls), nav);   // لا تُحسم أبداً
    const [st, d] = deps();
    const t0 = Date.now();
    await run(d);
    ck('المهلةُ تنتقل إلى /admin', nav[0] === '/admin', `nav=${JSON.stringify(nav)}`);
    ck('ولا تستدعي signOut (لا تُدمّر جلسةً محفوظة)', !calls.includes('signOut'), `calls=${calls}`);
    ck('والقفلُ مفكوكٌ بعدها', st.ref.current === false);
    ck('وانتظرت المهلةَ فعلاً (≥٧ث)', Date.now() - t0 >= 7000, `${Date.now() - t0}ms`);
}

// ② خطأٌ صريح ⇒ يُخرِج ويُنبّه ويذهب للتسجيل (الضبطُ الموجب)
{
    const nav = [], calls = [];
    const run = load(mkSupabase(async () => ({ error: { message: 'invalid refresh token' } }), calls), nav);
    const [st, d] = deps();
    await run(d);
    ck('الخطأُ الصريح يستدعي signOut', calls.includes('signOut'), `calls=${calls}`);
    ck('ويذهب إلى /register', nav[nav.length - 1] === '/register', `nav=${JSON.stringify(nav)}`);
    ck('ويُنبّه المستخدم', st.alerts.length === 1, JSON.stringify(st.alerts));
    ck('ولا يذكر التنبيهُ قاعدةَ البيانات', !/supabase|session|token|RLS/i.test(st.alerts[0] || ''));
    ck('والقفلُ مفكوك', st.ref.current === false);
}

// ③ نجاحٌ ⇒ /admin بلا إخراج
{
    const nav = [], calls = [];
    const run = load(mkSupabase(async () => ({ error: null }), calls), nav);
    const [st, d] = deps();
    await run(d);
    ck('النجاحُ ينتقل إلى /admin', nav[0] === '/admin');
    ck('بلا signOut', !calls.includes('signOut'));
    ck('ويُنظّف حالةَ الانتحال', st.cleared === 1);
}

// ④ القفلُ يمنع التزامنَ ولا يَعلق: نداءٌ ثانٍ **بعد** الأوّل يعمل
{
    const nav = [], calls = [];
    const run = load(mkSupabase(async () => ({ error: null }), calls), nav);
    const [st, d] = deps();
    await run(d);
    st.cleared = 0;
    global.localStorage._v = JSON.stringify({ adminId: 'a', targetId: 't', adminAccessToken: 'x', adminRefreshToken: 'y' });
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
