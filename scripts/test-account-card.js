#!/usr/bin/env node
'use strict';
/**
 * test-account-card.js — بطاقةُ «بيانات الحساب» (`AccountSettingsCard.tsx`) تكتب للحساب الذي فُتح له القسمُ وحده
 * (v17.32 · SEG32-4) — بالتنفيذ لا بالقراءة.
 *
 * 🔴 العيبُ الذي يحرسه (قاسه المراجعُ بالمكوّن الحقيقيّ): تبويبٌ آخر يخرج ويدخل بحسابٍ آخر فيتبدّل الحسابُ هنا في
 *    مكانه والقسمُ مفتوحٌ بما كُتب للأوّل — فكان «حفظ الاسم» يكتب اسمَ الأوّل في صفّ الثاني ويطلب تغييرَ اسم متجره،
 *    و«حفظ الجوال» يجرّب كلمةَ سرّ الأوّل على بريد الثاني (فتُحسب عليه محاولةً خاطئة).
 *
 * يُشغَّل المكوّنُ الحقيقيّ (`ts.transpileModule`) بـ`lib/miniReact` (آثارُه تجري بعد الرسم)، والكاتبُ الحقيقيّ
 * `updateProfile` (`profileWrites.ts` ⇐ `profileWrite.ts`) فوق خادم `lib/profileHarness` الوهميّ: الكتابةُ تُرسل
 * بجلسة لحظتها، وRLS ترى صفَّ صاحب الجلسة وحده. وتبدّلُ الحساب كما يقع في التطبيق: ذاكرةُ المصادقة أوّلاً ثمّ
 * مرجعُ React ثمّ الرسم.
 *
 * ① الأساس بلا تبدّل: الاسمُ يُكتب ويُطلب تغييرُ اسم المتجر · الجوّالُ يُكتب · البريدُ وكلمةُ السرّ يصلان الخادم.
 * ② القسمُ يُغلق عند تبدّل الحساب، وكلمةُ السرّ المكتوبةُ تُمسح.
 * ③ زرُّ «حفظ الاسم» من رسمٍ قبل التبدّل: لا كتابةَ في صفّ أحد، ولا طلبَ تغيير اسم، ويُقال السبب.
 * ④ التبدّلُ أثناء كتابة الاسم: يُكتب لصاحبه، ولا يُرسَل طلبُ تغيير الاسم بجلسة الثاني، ويُقال ذلك.
 * ⑤ التبدّلُ ثمّ فتحُ قسمٍ للثاني والحفظُ الأوّلُ في الطريق: يبقى لصاحبه (يُلتقط لحظةَ الضغط).
 * ⑥ الجوّالُ بعد التبدّل: لا تُجرَّب كلمةُ السرّ على جلسة الثاني، ولا كتابة.
 * ⑦ البريدُ وكلمةُ السرّ: تبدّلٌ بعد التحقّق وقبل الإرسال ⇒ لا `updateUser` بجلسة الثاني.
 * ⑧ (v17.32 · AUD-TQ-1) مسوّداتُ الأوّل في الاسم واسم المتجر والجوّال والبريد: يفتح الثاني القسمَ فيرى ما خزّنته القاعدةُ له،
 *    وحفظُه لا يحمل شيئاً ممّا كتبه الأوّل.
 * ⑨ (v17.32 · AUD-TQ-6) حسابُ تيليجرام: ملاحظةٌ مكانَ كلمة السرّ في الأقسام الثلاثة، ولا عنوانَ مصطنعاً في أيّ موضع — ولا في
 *    حقل البريد إن ظهر بعد الفتح.
 * ⑩ والملفُّ بلا العنوان المصطنع والجلسةُ به: الحفظُ يقول السبب ولا يجرّب كلمةَ سرّ ولا يُحسب ولا يُهدَّأ.
 * ⑪ «هذا هو إيميلك الحالي» بلغتين: بريدُ الملفّ قبل أيّ نداء، وبريدُ الجلسة بعد التحقّق بلا `updateUser`.
 * ⑫ الطلبُ المعلّق (`new_email`): يُرسم بعنوانه ولغة الواجهة، ويُرسم الجديدُ بعد طلبٍ ناجح، ولا يراه الحسابُ الثاني.
 * ⑬ التهدئة: لا محاولةَ تصل الخادمَ حتى تنقضي، والرسالةُ بصيغة العدد («انتظر ثانيتين»).
 * ⑭ (v17.32 · VB-6) والتهدئةُ لحسابها: تبقى للأوّل بالمعرّف نفسِه، ولا تصل الثاني — لا بعد التبدّل ولا من محاولةٍ للأوّل كانت
 *    في الطريق حين تبدّل — فتصل أوّلُ محاولةٍ له الخادمَ، بلغتين. وتلك المحاولةُ يُقال فيها «تبدّل الحساب» لا «غيرُ صحيحة»،
 *    والعدُّ نفسُه يُصفَّر لا التهدئةُ وحدها، والقسمُ مغلقٌ ساعةَ التبدّل لا يُبقيها، وإغلاقُه لا يُصفّرها.
 * ⑮ (v17.32 · VB-2) رفضُ GoTrue (ردودٌ مسجَّلة تمرّ في `handleError` من auth-js) يُقال بترجمته بلغة الواجهة لا بنصّ الخادم:
 *    البريدُ وكلمةُ السرّ من `updateUser`، والتحقّقُ من `signInWithPassword` — ولا يُحسب ذاك محاولةً خاطئة.
 * 🔨 كسرات: كلُّ حارسٍ يُنزع وحده فيسقط فحصُه هو — ولكلّ كسرةٍ جديدة سببٌ يُفحص (لا يكفي أن يسقط شيء).
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const H = require('./lib/profileHarness');
const { makeReact } = require('./lib/miniReact');

const { ROOT, ts } = H;
const CARD = path.join(ROOT, 'src/components/AccountSettingsCard.tsx');
const PHONE = require(path.join(ROOT, 'shared/phone.js'));

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
    if (ok) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (detail ? '\n      ' + detail : '')); }
};
let finished = false;
process.on('beforeExit', () => { if (!finished) { console.error('❌ لم يكتمل الاختبار — وعدٌ معلّق'); process.exit(1); } });

const A = { id: 'A', name: 'سالم', shop: 'متجر سالم', userType: 'seller', phone: '0500000011', email: 'a@example.com' };
const B = { id: 'B', name: 'فهد', shop: 'متجر فهد', userType: 'seller', phone: '0500000022', email: 'b@example.com' };
const PW = 'Good#Pass1';
// v17.32 (AUD-TQ-6) — حسابُ تيليجرام كما يصنعه `telegram-auth`: بريدٌ مصطنع وكلمةُ سرٍّ عشوائيّةٌ لم يعرفها صاحبُه.
const SYN = 'tg42@telegram.taki.app';
const TG = { a: { email: SYN }, authA: { email: SYN, password: 'random-uuid-pair-never-shown' } };
const CARD_JS = new Map();
// v17.47 — إثباتُ الجوّال مطفأٌ في هذا الاختبار وله اختبارُه (`test-merchant-otp-ui.js`): من ناداه هنا فقد خالف المفتاح.
const otpOffHere = () => { throw new Error('إثباتُ الجوّال نُودي ومفتاحُه مطفأ'); };

/* global Response */
// 🪤 عالميٌّ في نود ١٨+ ويغيب عن قائمة المدقّق لسكربتات Node — فيُعلَن هنا لا في الإعداد العامّ (درسُ v17.25).
const { handleError } = require(path.join(ROOT, 'node_modules/@supabase/auth-js/dist/main/lib/fetch.js'));
const FX = require('./fixtures/gotrue-account-responses.json');
/**
 * v17.32 (VB-2) — ردُّ GoTrue المسجَّل من خادمٍ حقيقيّ (`fixtures/gotrue-account-responses.json`) يمرّ في `handleError` من
 * auth-js نفسِها: الخطأُ الذي تُعيده المكتبةُ للبطاقة كما يصلها في المتصفّح، لا كائنٌ مصنوعٌ باليد (كما في `test-account-edit.js`).
 */
const replay = async (name) => {
    const r = FX.responses[name];
    if (!r) throw new Error(`لا ردَّ مسجَّلاً باسم ${name}`);
    const res = new Response(JSON.stringify(r.body), {
        status: r.status, headers: { 'content-type': 'application/json', 'x-supabase-api-version': r.apiVersion },
    });
    try { await handleError(res); } catch (e) { return e; }
    throw new Error('handleError لم يرمِ');
};

/**
 * عالمٌ جديدٌ لكلّ سيناريو: خادمٌ وتطبيقٌ وبطاقةٌ مُترجَمةٌ بكسراتها (`mutations`: مرساةٌ فريدة ⇐ بديل).
 * v17.32 (AUD-TQ-1 · AUD-TQ-6) — `opts.a`: حقولٌ تُبدَّل في ملفّ A (بريدُه) · `opts.authA`: حسابُ A في GoTrue (`email` ·
 * `password` · `new_email`) · `opts.lang`: لغةُ الواجهة · `opts.holdUserReads`: ردودُ `getUser` تُمسك حتى
 * `releaseUserRead(الجلسة)`. v17.32 (VB-2) — `opts.updateUserError`: خطأٌ يُعيده `updateUser` لكلّ حقلٍ (`email` ·
 * `password`) · و`failSignIn(خطأ)`: يُعيده كلُّ `signInWithPassword` بعده.
 */
const world = (mutations = [], opts = {}) => {
    const a = { ...A, ...(opts.a || {}) };
    const srv = H.makeServer();
    const row = (u) => ({ id: u.id, user_type: 'seller', phone: u.phone, contact_phone: u.phone, shop: u.shop, name: u.name,
        followed_merchants: [], smart_alerts: [], blocked_merchants: [], preferred_lang: 'ar', working_hours: null, updated_at: 't0' });
    srv.rows.A = row(a);
    srv.rows.B = row(B);
    srv.session = 'A';
    const rpc = [];
    const auth = [];
    let onSignIn = null;
    let signInError = null;
    srv.supabase.rpc = async (fn, args) => { rpc.push({ fn, args, sess: srv.session }); return { data: { ok: true }, error: null }; };
    /*
     * GoTrue كما يراه المتصفّح (قُرئ في `internal/api/user.go` و`models/user.go`): `getUser` يُجاب بجلسة لحظة إرساله ولو
     * تأخّر ردُّه · `new_email` لا يظهر إلّا لطلب تغييرٍ معلّق (`omitempty`) · الدخولُ يُطابق البريدَ وكلمتَه · وطلبُ تغيير
     * البريد يُعلَّق في `new_email` ولا يمسّ `email` حتى يُفتح الرابطان، وبريدُ الحساب نفسُه ليس تغييراً (يُطبَّع بالحروف
     * الصغيرة ثمّ يُقارَن). 🪤 ولا يحاكي سقفَ تكرار رسائل التغيير: لا سيناريو يطلب تغييرين في عالمٍ واحد.
     */
    const gotrue = {
        A: { email: 'a@example.com', password: PW, new_email: '', ...(opts.authA || {}) },
        B: { email: 'b@example.com', password: PW, new_email: '' },
    };
    const heldUserReads = [];
    srv.supabase.auth = {
        getUser: () => {
            const sess = srv.session;
            const g = gotrue[sess];
            const out = { data: { user: { id: sess, email: g.email, ...(g.new_email ? { new_email: g.new_email } : {}) } }, error: null };
            return opts.holdUserReads ? new Promise((resolve) => heldUserReads.push({ sess, go: () => resolve(out) })) : Promise.resolve(out);
        },
        signInWithPassword: async ({ email, password }) => {
            auth.push(`signIn:${email}@${srv.session}`);
            if (onSignIn) { const f = onSignIn; onSignIn = null; f(); }
            if (signInError) return { data: {}, error: signInError };
            const g = Object.values(gotrue).find((x) => x.email === String(email).toLowerCase());
            return g && password === g.password ? { data: {}, error: null }
                : { data: {}, error: { code: 'invalid_credentials', message: 'Invalid login credentials', status: 400 } };
        },
        updateUser: async (attrs) => {
            auth.push(`updateUser:${Object.keys(attrs).sort().join()}@${srv.session}`);
            // v17.32 (VB-2) — رفضُ الخادم كما تُعيده auth-js (`_updateUser`): `{ data: { user: null }, error }` لا رمي.
            const refused = Object.keys(attrs).map((k) => (opts.updateUserError || {})[k]).find(Boolean);
            if (refused) return { data: { user: null }, error: refused };
            const g = gotrue[srv.session];
            const next = attrs.email ? String(attrs.email).toLowerCase() : '';
            if (next && next !== g.email) g.new_email = next;
            return { data: { user: {} }, error: null };
        },
        signOut: async (o) => { auth.push(`signOut:${(o && o.scope) || 'global'}@${srv.session}`); return { error: null }; },
    };
    /** يُطلق ردَّ أوّل قراءةٍ معلّقةٍ لتلك الجلسة — و`false` إن لم تُرسَل قراءةٌ أصلاً (فلا يمرّ غيابُها صامتاً). */
    const releaseUserRead = (sess) => {
        const i = heldUserReads.findIndex((h) => h.sess === sess);
        if (i < 0) return false;
        heldUserReads.splice(i, 1)[0].go();
        return true;
    };
    // v17.32 — كسرةٌ تحمل `file` تُحقن في تلك الوحدة (`H.load` يتحقّق أنها حُقنت)، وما سواها في البطاقة.
    const fileMut = {};
    for (const m of mutations) if (m.file) (fileMut[m.file] = fileMut[m.file] || []).push(m);
    // v17.32 (VB-6) — و`<html lang>` لهذا العالَم وحده كما يضبطه `AppContext` بلغة الواجهة: رسائلُ `ProfileWriteError` بلغته.
    const env = H.load(srv, fileMut, { extra: ['src/utils/accountEdit.ts', 'src/utils/arPlural.ts'],
        document: { documentElement: { lang: opts.lang || 'ar' } } });
    env.setMem({ ...a });
    const app = H.mount(env, { ...a }, { mirror: () => {} });
    const alerts = [];
    const ctx = { user: { ...a }, language: opts.lang || 'ar', updateProfile: (...x) => app.W.updateProfile(...x),
        platformSettings: { merchantPhoneOtp: false }, refreshPhones: otpOffHere,
        customAlert: async (m) => { alerts.push(String(m)); } };

    // React ثانٍ للبطاقة (الأوّلُ يحمل `profileWrites`): خاناتٌ منفصلة كما في شجرةٍ حقيقيّة.
    const R = makeReact();
    R.createElement = (type, props, ...children) => (typeof type === 'function'
        ? type({ ...(props || {}), children }) : { type, props: { ...(props || {}), children } });
    R.Fragment = 'Fragment';
    R.__esModule = true;
    R.default = R;

    let src = fs.readFileSync(CARD, 'utf8');
    for (const { anchor, to } of mutations.filter((m) => !m.file)) {
        const n = src.split(anchor).length - 1;
        if (n !== 1) throw new Error(`مرساةُ الكسرة تقع ${n} مرّة — الكسرةُ غيرُ موثوقة: ${anchor.slice(0, 70)}`);
        src = src.replace(anchor, () => to);
        if (src.includes(anchor) && !to.includes(anchor)) throw new Error('لم تُحقن الكسرة: ' + anchor.slice(0, 70));
    }
    // v17.32 (AUD-TQ-6) — الترجمةُ تُحفظ بنصّ المصدر بعد الكسرة (دالّةٌ نقيّة فيه): كلُّ كسرةٍ تُشغّل كلَّ السيناريوهات،
    // وترجمةُ البطاقة ~٦٠ م.ث لكلّ عالَم (قِيس) — والوحدةُ نفسُها تُنفَّذ من جديدٍ في كلّ عالَم فلا تتشارك العوالمُ حالةً.
    if (!CARD_JS.has(src)) CARD_JS.set(src, ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2019, esModuleInterop: true, jsx: ts.JsxEmit.React }, fileName: CARD }).outputText);
    const js = CARD_JS.get(src);
    const STUBS = {
        '../context/AppContext': { useApp: () => ctx },
        '../services/supabaseClient': { supabase: srv.supabase },
        '../services/authService': { authService: { getUser: () => env.mem() } },
        '../utils/arPlural': env.X['src/utils/arPlural.ts'],
        '../utils/helpers': { normalizeArabicNumerals: (s) => PHONE.toLatinDigits(s) },
        '../repositories/profileWrite': env.W,
        '../utils/accountEdit': env.X['src/utils/accountEdit.ts'],
        './TurnstileWidget': { __esModule: true, default: () => null },
        './PasswordField': { __esModule: true, default: (p) => ({ type: 'PasswordField', props: { ...p, children: [] } }),
            pwIsStrong: () => true, pwChecks: () => ({}) },
        '../hooks/useMerchantOtp': { useMerchantOtp: () => ({ busy: '', reset() {}, send: otpOffHere }), otpFixFirst: otpOffHere, otpNotNeeded: otpOffHere },
        './MerchantPhoneStep': { __esModule: true, default: otpOffHere },
        '../services/merchantOtp': { otpRefusalText: otpOffHere },
    };
    const mod = { exports: {} };
    new Function('module', 'exports', 'require', js)(mod, mod.exports, (id) => {
        if (id === 'react') return R;
        if (STUBS[id]) return STUBS[id];
        if (id === '../../shared/phone') return Module.createRequire(CARD)(id);
        throw new Error('استيرادٌ بلا بديلٍ في البطاقة: ' + id);
    });
    const Card = mod.exports.default;

    let tree = null;
    const render = () => { tree = R.render(() => Card({})); return tree; };
    const walk = (n, f) => {
        if (n == null || typeof n === 'boolean') return;
        if (Array.isArray(n)) { n.forEach((c) => walk(c, f)); return; }
        if (typeof n !== 'object') return;
        f(n);
        walk(n.props && n.props.children, f);
    };
    const text = (n) => {
        let s = '';
        const t = (x) => {
            if (x == null || typeof x === 'boolean') return;
            if (Array.isArray(x)) { x.forEach(t); return; }
            if (typeof x === 'object') { t(x.props && x.props.children); return; }
            s += String(x);
        };
        t(n);
        return s;
    };
    const all = (p) => { const o = []; walk(tree, (n) => { if (p(n)) o.push(n); }); return o; };
    const button = (label) => all((n) => n.type === 'button' && text(n).includes(label))[0];
    const field = (ph) => all((n) => (n.type === 'input' || n.type === 'PasswordField') && n.props.placeholder === ph)[0];
    const type = (ph, v) => {
        const f = field(ph);
        if (!f) throw new Error('لا حقلَ ' + ph);
        if (f.type === 'PasswordField') f.props.onChange(v); else f.props.onChange({ target: { value: v } });
        render();
    };
    const open = (label) => { button(label).props.onClick(); render(); };
    /** قيمةُ الحقل كما رُسمت، و`null` إن لم يُرسم — فيُقال «لم يُرسم» لا «انفجر الاختبار». */
    const val = (ph) => { const f = field(ph); return f ? f.props.value : null; };
    /** ضغطُ زرٍّ مرسوم (ويُنتظر عملُه)، و`false` إن لم يُرسم. */
    const press = async (label) => { const b = button(label); if (!b) return false; await b.props.onClick(); return true; };
    /**
     * تبدّلُ الحساب كما في التطبيق: ذاكرةُ المصادقة (مستمعٌ متزامن) ⇐ مرجعُ React ⇐ الرسم. ثمّ رسمٌ ثانٍ: React يُعيد
     * الرسمَ حين يضبط أثرٌ حالةً (إغلاقُ القسم)، و`miniReact` لا يفعل ذلك وحده. والمعرّفُ نفسُه = صفٌّ وصل في مكانه.
     */
    const switchTo = (u) => { srv.session = u.id; env.setMem({ ...u }); app.app.switchTo({ ...u }); ctx.user = { ...u }; render(); render(); };
    render();
    return { srv, rpc, auth, alerts, render, button, field, type, open, switchTo, all, val, press, text, gotrue, releaseUserRead,
        screen: () => text(tree), edit: env.X['src/utils/accountEdit.ts'],
        onSignIn: (f) => { onSignIn = f; }, failSignIn: (e) => { signInError = e; }, rows: () => ({ A: srv.rows.A, B: srv.rows.B }) };
};

const ACCOUNT_CHANGED = 'تبدّل الحسابُ المسجَّل في هذا المتصفّح';
const nameRows = (w) => `${w.rows().A.name}|${w.rows().B.name}`;

// ① الأساس — بلا تبدّل يصل كلُّ حفظٍ إلى صاحبه (فغيابُ الكتابة في السيناريوهات التالية ليس عطلاً في الأداة).
const base = async (mut) => {
    const w = world(mut);
    w.open('الاسم');
    w.type('الاسم الجديد', 'سالم العتيبي');
    w.type('اسم المتجر', 'متجر سالم الجديد');
    await w.button('حفظ الاسم').props.onClick();
    await H.settle();
    const name = { rows: nameRows(w), rpc: w.rpc.map((r) => `${r.fn}@${r.sess}`), alerts: w.alerts.splice(0) };
    w.open('رقم الجوال');
    w.type('05xxxxxxxx', '0500000099');
    w.type('كلمة السر الحالية', PW);
    await w.button('حفظ الجوال').props.onClick();
    await H.settle();
    const phone = { phoneA: w.rows().A.phone, auth: w.auth.splice(0), alerts: w.alerts.splice(0) };
    w.open('البريد الإلكتروني');
    w.type('you@example.com', 'new@example.com');
    w.type('كلمة السر الحالية', PW);
    await w.button('إرسال رابطَي التأكيد').props.onClick();
    await H.settle();
    const email = { auth: w.auth.splice(0), alerts: w.alerts.splice(0) };
    w.open('كلمة السر');
    w.type('كلمة السر الحالية', PW);
    w.type('كلمة السر الجديدة', 'New#Pass22');
    w.type('تأكيد كلمة السر الجديدة', 'New#Pass22');
    await w.button('تغيير كلمة السر').props.onClick();
    await H.settle();
    const password = { auth: w.auth.splice(0), alerts: w.alerts.splice(0) };
    return { name, phone, email, password };
};
const baseOk = (o) => o.name.rows === 'سالم العتيبي|فهد' && o.name.rpc.join() === 'merchant_request_store_name@A'
    && o.phone.phoneA === '0500000099' && o.phone.auth.join() === 'signIn:a@example.com@A'
    && o.email.auth.join() === 'signIn:a@example.com@A,updateUser:email@A'
    && o.password.auth.join() === 'signIn:a@example.com@A,updateUser:password@A,signOut:others@A';

// ② + ③ — تبدّلٌ والقسمُ مفتوح، ثمّ زرُّ الحفظ من الرسم القديم.
const staleName = async (mut) => {
    const w = world(mut);
    w.open('الاسم');
    w.type('الاسم الجديد', 'سالم العتيبي');
    w.type('اسم المتجر', 'متجر سالم الجديد');
    const save = w.button('حفظ الاسم').props.onClick;   // مرجعٌ من رسم A
    w.switchTo(B);
    const closed = !w.field('الاسم الجديد') && !w.button('حفظ الاسم');
    await save();
    await H.settle();
    return { closed, rows: nameRows(w), rpc: w.rpc.map((r) => `${r.fn}@${r.sess}`), alerts: w.alerts };
};
const staleNameOk = (o) => o.closed && o.rows === 'سالم|فهد' && o.rpc.length === 0
    && o.alerts.length === 1 && o.alerts[0].includes(ACCOUNT_CHANGED);

// ② — كلمةُ السرّ المكتوبةُ لا تبقى في الذاكرة بعد التبدّل (يُعاد فتحُ القسم فارغاً للثاني).
const pwCleared = async (mut) => {
    const w = world(mut);
    w.open('رقم الجوال');
    w.type('كلمة السر الحالية', PW);
    w.switchTo(B);
    const closed = !w.button('حفظ الجوال');
    w.open('رقم الجوال');
    const f = w.field('كلمة السر الحالية');
    return { closed, pwAfter: f ? f.props.value : null };
};
const pwClearedOk = (o) => o.closed && o.pwAfter === '';

// ④ — التبدّلُ أثناء كتابة الاسم: الكتابةُ أُرسلت بجلسة A فتقع لـA، وطلبُ تغيير الاسم لا يُرسَل بجلسة B.
const midName = async (mut) => {
    const w = world(mut);
    w.open('الاسم');
    w.type('الاسم الجديد', 'سالم العتيبي');
    w.type('اسم المتجر', 'متجر سالم الجديد');
    w.srv.hold = true;
    const p = w.button('حفظ الاسم').props.onClick();
    await H.settle();
    w.switchTo(B);
    w.srv.hold = false;
    w.srv.release();
    await p;
    await H.settle();
    return { rows: nameRows(w), rpc: w.rpc.map((r) => `${r.fn}@${r.sess}`), alerts: w.alerts };
};
const midNameOk = (o) => o.rows === 'سالم العتيبي|فهد' && o.rpc.length === 0 && o.alerts.length === 1
    && o.alerts[0].includes('حُفظ اسمك') && o.alerts[0].includes(ACCOUNT_CHANGED);

// ⑤ — حفظُ الجوّال في الطريق (التحقّقُ ينتظر)، ثمّ يتبدّل الحسابُ ويُفتح قسمُ الاسم للثاني: يبقى الحفظُ لـA.
const reopened = async (mut) => {
    const w = world(mut);
    w.open('رقم الجوال');
    w.type('05xxxxxxxx', '0500000099');
    w.type('كلمة السر الحالية', PW);
    w.onSignIn(() => { w.switchTo(B); w.open('الاسم'); });   // يقع والتحقّقُ في الطريق
    await w.button('حفظ الجوال').props.onClick();
    await H.settle();
    return { phones: `${w.rows().A.phone}|${w.rows().B.phone}`, alerts: w.alerts, sectionB: !!w.field('الاسم الجديد') };
};
const reopenedOk = (o) => o.phones === '0500000011|0500000022' && o.sectionB
    && o.alerts.length === 1 && !o.alerts[0].includes('✅');

// ⑥ — الجوّالُ بعد التبدّل (زرٌّ من رسم A): لا تُجرَّب كلمةُ سرّ A على جلسة B، ولا كتابة.
const stalePhone = async (mut) => {
    const w = world(mut);
    w.open('رقم الجوال');
    w.type('05xxxxxxxx', '0500000099');
    w.type('كلمة السر الحالية', PW);
    const save = w.button('حفظ الجوال').props.onClick;
    w.switchTo(B);
    await save();
    await H.settle();
    return { auth: w.auth, phones: `${w.rows().A.phone}|${w.rows().B.phone}`, alerts: w.alerts };
};
const stalePhoneOk = (o) => o.auth.length === 0 && o.phones === '0500000011|0500000022'
    && o.alerts.length === 1 && o.alerts[0].includes(ACCOUNT_CHANGED);

// ⑦ — البريدُ وكلمةُ السرّ: التبدّلُ بعد التحقّق (أثناءه) وقبل الإرسال.
const midAuth = async (mut, which) => {
    const w = world(mut);
    if (which === 'email') {
        w.open('البريد الإلكتروني');
        w.type('you@example.com', 'new@example.com');
    } else {
        w.open('كلمة السر');
        w.type('كلمة السر الجديدة', 'New#Pass22');
        w.type('تأكيد كلمة السر الجديدة', 'New#Pass22');
    }
    w.type('كلمة السر الحالية', PW);
    w.onSignIn(() => w.switchTo(B));
    await w.button(which === 'email' ? 'إرسال رابطَي التأكيد' : 'تغيير كلمة السر').props.onClick();
    await H.settle();
    return { auth: w.auth, alerts: w.alerts };
};
const midAuthOk = (o) => o.auth.length === 1 && o.auth[0] === 'signIn:a@example.com@A'
    && o.alerts.length === 1 && o.alerts[0].includes(ACCOUNT_CHANGED);

/*
 * ⑧ (v17.32 · AUD-TQ-1) — مسوّداتُ الأوّل لا تُعرض للثاني ولا تُحفظ له: يكتب A ولا يحفظ، فيتبدّل الحسابُ في مكانه
 *    (فيُغلق القسم)، ويفتح B القسمَ نفسَه — فيرى ما خزّنته القاعدةُ له (`toggleSection` يملأ الحقولَ عند الفتح)، وحفظُه لا
 *    يحمل شيئاً ممّا كتبه A: لا اسمَه في صفّ B، ولا طلبَ تغيير اسم متجر B باسمٍ كتبه A، ولا جوّالَه، ولا بريدَه.
 */
const draftName = async (mut) => {
    const w = world(mut);
    w.open('الاسم');
    w.type('الاسم الجديد', 'سالم العتيبي');
    w.type('اسم المتجر', 'متجر سالم الجديد');
    w.switchTo(B);
    const closed = !w.field('الاسم الجديد');
    w.open('الاسم');
    const shown = `${w.val('الاسم الجديد')}|${w.val('اسم المتجر')}`;
    await w.press('حفظ الاسم');
    await H.settle();
    return { closed, shown, rows: nameRows(w), rpc: w.rpc.map((r) => `${r.fn}:${r.args.p_name}@${r.sess}`), alerts: w.alerts };
};
const draftNameOk = (o) => o.closed && o.shown === 'فهد|متجر فهد' && o.rows === 'سالم|فهد' && o.rpc.length === 0
    && o.alerts.length === 1 && o.alerts[0] === '✅ تم حفظ الاسم';

const draftPhone = async (mut) => {
    const w = world(mut);
    w.open('رقم الجوال');
    w.type('05xxxxxxxx', '0500000099');
    w.switchTo(B);
    const closed = !w.field('05xxxxxxxx');
    w.open('رقم الجوال');
    const shown = w.val('05xxxxxxxx');
    if (w.field('كلمة السر الحالية')) w.type('كلمة السر الحالية', PW);   // B يكتب كلمةَ سرّه هو
    await w.press('حفظ الجوال');
    await H.settle();
    return { closed, shown, phones: `${w.rows().A.phone}|${w.rows().B.phone}`, auth: w.auth, alerts: w.alerts };
};
const draftPhoneOk = (o) => o.closed && o.shown === '0500000022' && o.phones === '0500000011|0500000022' && o.auth.length === 0
    && o.alerts.length === 1 && o.alerts[0] === 'هذا هو رقمك الحالي.';

const draftEmail = async (mut) => {
    const w = world(mut);
    w.open('البريد الإلكتروني');
    w.type('you@example.com', 'a-draft@example.com');
    w.switchTo(B);
    const closed = !w.field('you@example.com');
    w.open('البريد الإلكتروني');
    const shown = w.val('you@example.com');
    if (w.field('كلمة السر الحالية')) w.type('كلمة السر الحالية', PW);
    await w.press('إرسال رابطَي التأكيد');
    await H.settle();
    return { closed, shown, auth: w.auth, pendingB: w.gotrue.B.new_email, alerts: w.alerts };
};
const draftEmailOk = (o) => o.closed && o.shown === 'b@example.com' && !o.auth.some((x) => x.startsWith('updateUser'))
    && !o.pendingB && o.alerts.length === 1 && o.alerts[0] === 'هذا هو إيميلك الحالي';

/* ⑨–⑬ (v17.32 · AUD-TQ-6) — كلُّ نصٍّ يُفحص كما رُسم (الشجرةُ أو `customAlert`)، ويُقارَن بنصّ الوحدة الحقيقيّة أو بالحرف. */
const ROW_ICONS = ['🪪', '📱', '✉️', '🔑'];
/** أزرارُ القسم المفتوح كما رُسمت (لا أزرارُ الصفوف الأربعة). */
const sectionButtons = (w) => w.all((n) => n.type === 'button').map((n) => w.text(n)).filter((t) => !ROW_ICONS.some((i) => t.startsWith(i)));
/** سطرُ الطلب المعلّق كما رُسم: عنصرٌ أبناؤه نصٌّ كلُّهم ويبدأ بـ«⏳» (لا حاويتُه) — والكاشفُ نفسُه يُثبت الحضورَ قبل الغياب. */
const pendingLines = (w) => w.all((n) => n.type === 'div' && [].concat(n.props.children).every((c) => typeof c === 'string')
    && w.text(n).startsWith('⏳')).map((n) => w.text(n));

// ⑨ — حسابُ تيليجرام (العنوانُ المصطنع في ملفّه وجلسته): مكانَ كلمة السرّ في الأقسام الثلاثة ملاحظةُ السبب وزرُّ إغلاقٍ
//    وحده — لا حقلَ كلمة سرّ ولا زرَّ حفظ — ولا يُرسم العنوانُ المصطنع في أيّ موضع، ولا نداءَ مصادقة.
const tgNote = async (mut) => {
    const w = world(mut, TG);
    const note = w.edit.SYNTHETIC_ACCOUNT_TEXT[0];
    const rows = { email: w.text(w.button('البريد الإلكتروني')), password: w.text(w.button('كلمة السر')) };
    const sections = {};
    for (const [key, label] of [['phone', 'رقم الجوال'], ['email', 'البريد الإلكتروني'], ['password', 'كلمة السر']]) {
        w.open(label);
        await H.settle();
        w.render();
        sections[key] = { note: w.screen().split(note).length - 1, pw: w.all((n) => n.type === 'PasswordField').length,
            inputs: w.all((n) => n.type === 'input').map((n) => n.props.type || 'text').join(), buttons: sectionButtons(w).join('|'),
            syn: w.screen().includes(SYN) };
        w.open(label);
    }
    return { rows, sections, auth: w.auth };
};
const tgNoteOk = (o) => o.rows.email === '✉️البريد الإلكتروني—تعديل' && o.rows.password.includes('لا كلمة سرّ (حسابُ تيليجرام)')
    && Object.values(o.sections).every((s) => s.note === 1 && s.pw === 0 && s.buttons === 'إغلاق' && !s.syn)
    && o.sections.phone.inputs === 'tel' && o.sections.email.inputs === '' && o.sections.password.inputs === '' && o.auth.length === 0;

// ⑨ — والعنوانُ المصطنع لا يوضع في حقل البريد قطّ، ولو ظهر الحقلُ بعد الفتح: يصير بريدُ الحساب حقيقيّاً والقسمُ مفتوح
//    (تأكيدُ تغييرٍ يُنزله `on_auth_user_updated` إلى الصفّ فيصل في مكانه، والحسابُ نفسُه) فيُرسم الحقلُ فارغاً ومعه حقلُ
//    كلمة السرّ.
const tgPrefill = async (mut) => {
    const w = world(mut, TG);
    w.open('البريد الإلكتروني');
    const before = w.val('you@example.com');
    w.gotrue.A.email = 'real@example.com';
    w.switchTo({ ...A, email: 'real@example.com' });
    return { before, value: w.val('you@example.com'), pw: !!w.field('كلمة السر الحالية'), syn: w.screen().includes(SYN), auth: w.auth };
};
const tgPrefillOk = (o) => o.before === null && o.value === '' && o.pw && !o.syn && o.auth.length === 0;

// ⑩ — الملفُّ في الذاكرة بلا العنوان المصطنع والجلسةُ به (فتُرسم الحقول): كلُّ حفظٍ يقول السبب، ولا يجرّب كلمةَ سرٍّ لم
//    يعرفها صاحبُها، ولا يحسبها خاطئة — ستُّ محاولاتٍ (فوق حدّ التهدئة) بلا تهدئة — ولا يُطلب تغييرُ بريد.
const tgReauth = async (mut) => {
    const w = world(mut, { a: { email: '' }, authA: TG.authA });
    const note = w.edit.SYNTHETIC_ACCOUNT_TEXT[0];
    w.open('رقم الجوال');
    w.type('05xxxxxxxx', '0500000099');
    // `onClick={savePhone}`: الضغطةُ تُنتظر بعملها كلِّه، فلا تهدئةَ بين المحاولات — وواحدةٌ في الآخر.
    for (let i = 0; i < 6; i++) {
        w.type('كلمة السر الحالية', `Guess#${i}`);
        await w.press('حفظ الجوال');
    }
    w.open('البريد الإلكتروني');
    w.type('you@example.com', 'me@example.com');
    w.type('كلمة السر الحالية', 'Guess#e');
    await w.press('إرسال رابطَي التأكيد');
    await H.settle();
    return { note, auth: w.auth, alerts: w.alerts, phones: `${w.rows().A.phone}|${w.rows().B.phone}`, pending: w.gotrue.A.new_email };
};
const tgReauthOk = (o) => o.auth.length === 0 && o.alerts.length === 7
    && o.alerts.slice(0, 6).every((x) => x === 'فشل الحفظ: ' + o.note) && o.alerts[6] === 'فشل تحديث الإيميل: ' + o.note
    && o.phones === '0500000011|0500000022' && !o.pending;

// ⑪ — «هذا هو إيميلك الحالي» بلغة الواجهة: (ب) حسابُ جوّالٍ ملفُّه بلا بريد (يدخل ببريد GoTrue عبر `find_email_by_phone`)
//    يكتب بريدَ دخوله: يُقال بعد التحقّق، ولا `updateUser`، ويُغلق القسم · ثمّ يصل صفُّه ببريده (في مكانه، الحسابُ نفسُه) ·
//    (أ) فيكتبه بحروفٍ كبيرة ومسافات: يُقال قبل أيّ نداء.
const LABELS = {
    ar: { email: 'البريد الإلكتروني', pw: 'كلمة السر الحالية', send: 'إرسال رابطَي التأكيد', same: 'هذا هو إيميلك الحالي' },
    en: { email: 'Email', pw: 'Current password', send: 'Send confirmation links', same: 'This is already your email' },
};
const sameEmail = (lang) => async (mut) => {
    const L = LABELS[lang];
    const w = world(mut, { lang, a: { email: '' } });
    w.open(L.email);
    w.type('you@example.com', 'A@example.com');
    w.type(L.pw, PW);
    await w.press(L.send);
    await H.settle();
    w.render();
    const session = { auth: w.auth.splice(0), alerts: w.alerts.splice(0), closed: !w.field('you@example.com'), pending: w.gotrue.A.new_email };
    w.switchTo({ ...A });
    w.open(L.email);
    w.type('you@example.com', '  A@Example.COM ');
    w.type(L.pw, PW);
    await w.press(L.send);
    await H.settle();
    const profile = { auth: w.auth.splice(0), alerts: w.alerts.splice(0) };
    return { profile, session };
};
const sameEmailOk = (lang) => (o) => o.profile.auth.length === 0 && o.profile.alerts.join('¦') === LABELS[lang].same
    && o.session.auth.join() === 'signIn:a@example.com@A' && o.session.alerts.join('¦') === LABELS[lang].same
    && o.session.closed && !o.session.pending;

// ⑫ — الطلبُ المعلّق (`new_email`): يُرسم عند فتح القسم بالعنوان الذي ينتظر · وبعد طلبٍ ناجحٍ يُعاد فتحُ القسم فيُرسم الجديد
//    · ولا سطرَ حين لا طلب، ثمّ يُطلب التغييرُ من جهازٍ آخر فيُرسم بالإنجليزيّة للإنجليزيّ عند الفتح التالي.
const pending = async (mut) => {
    const w = world(mut, { authA: { new_email: 'next@example.com' } });
    const X = w.edit;
    w.open('البريد الإلكتروني');
    await H.settle();
    w.render();
    const first = pendingLines(w);
    w.type('you@example.com', 'newer@example.com');
    w.type('كلمة السر الحالية', PW);
    await w.press('إرسال رابطَي التأكيد');
    await H.settle();
    w.render();
    const sent = { closed: !w.field('you@example.com'), auth: w.auth.splice(0), alerts: w.alerts.splice(0) };
    w.open('البريد الإلكتروني');
    await H.settle();
    w.render();
    const second = pendingLines(w);
    const e = world(mut, { lang: 'en' });
    e.open('Email');
    await H.settle();
    e.render();
    const none = pendingLines(e);
    e.gotrue.A.new_email = 'next@example.com';
    e.open('Email');
    e.open('Email');
    await H.settle();
    e.render();
    const en = pendingLines(e);
    return { first, sent, second, en, none,
        want: { first: X.emailPendingText('next@example.com', false), second: X.emailPendingText('newer@example.com', false),
            en: X.emailPendingText('next@example.com', true), sent: X.emailChangeSentText('a@example.com', 'newer@example.com', false) } };
};
const pendingOk = (o) => o.first.join('¦') === o.want.first && o.second.join('¦') === o.want.second
    && o.en.join('¦') === o.want.en && !/[\u0600-\u06FF]/.test(o.en.join()) && o.none.length === 0
    && o.sent.closed && o.sent.auth.join() === 'signIn:a@example.com@A,updateUser:email@A' && o.sent.alerts.join('¦') === o.want.sent;

// ⑫ — والثاني لا يرى طلبَ الأوّل. الردودُ تُمسك فيُختار ترتيبُها: (أ) لا سطرَ قبل جواب القراءة، وجوابُ صاحب القسم يُرسم ولو
//    تأخّر (فغيابُ السطر بعده ليس عطلاً في الإمساك) · ثمّ يتبدّل الحسابُ ويفتح B القسمَ فلا يُرسم عنوانُ A، لا قبل جواب
//    قراءة B ولا بعده · (ب) قراءةُ A تتأخّر حتى يفتح B القسمَ: يعود جوابُها وقراءةُ B ما زالت في الطريق — وهو الترتيبُ
//    الوحيد في auth-js 2.105 (`getUser` يُصَفّ خلف القفل الممسوك في `pendingInLock` فلا يُرسَل طلبُ B حتى يعود طلبُ A) —
//    فلا يُرسم، ولا بعد جواب B.
const pendingSwitch = async (mut) => {
    const NEXT = 'next@example.com';
    const w = world(mut, { authA: { new_email: NEXT }, holdUserReads: true });
    w.open('البريد الإلكتروني');
    const beforeRead = pendingLines(w).length;
    const released = [w.releaseUserRead('A')];
    await H.settle();
    w.render();
    const ownA = pendingLines(w);
    w.switchTo(B);
    const afterSwitch = w.screen().includes(NEXT);
    w.open('البريد الإلكتروني');
    const atOpen = w.screen().includes(NEXT);
    released.push(w.releaseUserRead('B'));
    await H.settle();
    w.render();
    const afterRead = w.screen().includes(NEXT);
    const v = world(mut, { authA: { new_email: NEXT }, holdUserReads: true });
    v.open('البريد الإلكتروني');
    v.switchTo(B);
    v.open('البريد الإلكتروني');
    released.push(v.releaseUserRead('A'));
    await H.settle();
    v.render();
    const late = v.screen().includes(NEXT);
    released.push(v.releaseUserRead('B'));
    await H.settle();
    v.render();
    const lateAfterB = v.screen().includes(NEXT);
    return { beforeRead, ownA, afterSwitch, atOpen, afterRead, released, late, lateAfterB };
};
const pendingSwitchOk = (o) => o.beforeRead === 0 && o.ownA.length === 1 && o.ownA[0].includes('next@example.com') && !o.afterSwitch
    && !o.atOpen && !o.afterRead && o.released.join() === 'true,true,true,true' && !o.late && !o.lateAfterB;

// ⑬ — التهدئةُ بعد خمس كلماتٍ خاطئة: لا تصل محاولةٌ الخادمَ حتى تنقضي — ولو بالكلمة الصحيحة — والرسالةُ تعدّ ما بقي بصيغة
//    العدد: «انتظر 60 ثانية» عند بدئها، و«انتظر ثانيتين» (منصوبةً بعد فعلٍ متعدٍّ: `arCount(…, true)`) حين بقيت ثانيةٌ
//    ونصف (تُقرَّب إلى أعلى)، ثمّ تصل المحاولةُ بعد انقضائها. ساعةُ `Date.now` يمسكها السيناريو (مؤقّتاتُ Node لا تقرؤها).
//    v17.32 — والإنجليزيّةُ مثلُها (`cooldownEn`): كانت رسالتُها «Too many failed attempts — wait 60s…» تمرّ بأنماط
//    `accountErrorText` فتطابق `/too many/i` وتُستبدل بنصٍّ عامّ بلا مدّة. ورسائلُ البطاقة صارت `LocalizedError` تُعرض كما هي.
const COOL_LABELS = {
    ar: { section: 'رقم الجوال', pw: 'كلمة السر الحالية', save: 'حفظ الجوال', cancel: 'إلغاء' },
    en: { section: 'Phone', pw: 'Current password', save: '💾 Save', cancel: 'Cancel' },
};
const cooldownRun = (lang) => async (mut) => {
    const L = COOL_LABELS[lang];
    const realNow = Date.now;
    let now = Date.UTC(2026, 11, 22, 9, 0, 0);
    Date.now = () => now;
    try {
        const w = world(mut, { lang });
        w.open(L.section);
        w.type('05xxxxxxxx', '0500000099');
        const attempt = async (pw) => {
            if (!w.field(L.pw)) return;   // القسمُ أُغلق (حُفظ) — فلا محاولة
            w.type(L.pw, pw);
            await w.press(L.save);   // تُنتظر بعملها كلِّه (`onClick={savePhone}`)
        };
        for (let i = 0; i < 5; i++) await attempt(`Wrong#${i}`);
        const wrong = w.alerts.splice(0);
        await attempt(PW);
        now += 58_500;
        await attempt(PW);
        const blocked = w.alerts.splice(0);
        const triesBlocked = w.auth.length;
        now += 1_500;
        await attempt(PW);
        await H.settle();
        return { wrong, blocked, triesBlocked, tries: w.auth.length, phoneA: w.rows().A.phone, after: w.alerts.splice(0) };
    } finally { Date.now = realNow; }
};
const cooldown = cooldownRun('ar');
const cooldownEn = cooldownRun('en');
const COOL = (left) => `فشل الحفظ: محاولات كثيرة خاطئة — انتظر ${left} ثم أعد المحاولة.`;
const COOL_ANY = /^فشل الحفظ: محاولات كثيرة خاطئة — انتظر .+ ثم أعد المحاولة\.$/;
const cooldownOk = (o) => o.wrong.length === 5 && o.wrong.every((x) => x === 'فشل الحفظ: كلمة السر الحالية غير صحيحة.')
    && o.blocked.join('¦') === [COOL('60 ثانية'), COOL('ثانيتين')].join('¦') && o.triesBlocked === 5
    && o.tries === 6 && o.phoneA === '0500000099' && o.after.length === 1 && o.after[0].startsWith('✅ تم حفظ رقم الجوال');
const COOL_EN = (secs) => `Save failed: Too many failed attempts — wait ${secs}s and try again.`;
const cooldownEnOk = (o) => o.wrong.length === 5 && o.wrong.every((x) => x === 'Save failed: Current password is incorrect.')
    && o.blocked.join('¦') === [COOL_EN(60), COOL_EN(2)].join('¦') && o.triesBlocked === 5
    && o.tries === 6 && o.phoneA === '0500000099' && o.after.length === 1 && o.after[0].startsWith('✅ Phone saved');

/*
 * ⑭ (v17.32 · VB-6) — المحاولاتُ الخاطئة ومهلتُها لحسابها: البطاقةُ لا يُعاد تركيبُها عند التبدّل (`Profile.tsx` بلا `key`)،
 *    فكان الثاني يُطالَب بانتظار ما أخطأه الأوّل. (أ) يبلغ A التهدئةَ فلا تصل محاولتُه التالية الخادم · ويُعاد رسمُه بالمعرّف
 *    نفسِه (صفٌّ وصل في مكانه — تجديدُ رمزٍ أو تحديثُ الحساب نفسِه) فتبقى تهدئتُه · ثمّ يتبدّل الحسابُ في مكانه إلى B فتصل
 *    أوّلُ محاولةٍ له الخادمَ ويُحفظ جوّالُه بلا «انتظر». (ب) خامسةُ A الخاطئةُ في الطريق حين يتبدّل الحساب: لا تُحسب على
 *    B ولا تُهدّئه، ولا يُقال لـB «غيرُ صحيحة» عن كلمةٍ لم يكتبها — بل «تبدّل الحساب» بلغة الواجهة (VB6-N1). (ج) والعدُّ نفسُه
 *    لا التهدئةُ وحدها (VB6-T1): أربعٌ خاطئةٌ لـA دون الحدّ ثمّ التبدّل ⇒ أربعٌ خاطئةٌ لـB تصل الخادمَ كلُّها بلا تهدئة (عدُّه
 *    من الصفر، لا ممّا بقي لـA) وصحيحتُه تحفظ، ثمّ خامستُه هو تبدأ تهدئتَه (التصفيرُ لا يُعطّل العدّ). (د) والقسمُ مغلقٌ ساعةَ
 *    التبدّل (VB6-T2) — وكلُّ تبدّلٍ قبله كان والقسمُ مفتوح: يبلغ A التهدئةَ ويُغلق القسمَ بصفّه ثمّ يفتحه فتبقى (الإغلاقُ لا
 *    يُصفّرها)، ويُغلقه بـ«إلغاء» ثمّ يتبدّل الحساب، فأوّلُ محاولةٍ لـB تصل الخادمَ وتحفظ.
 *    بالساعة الحقيقيّة (التهدئةُ دقيقةٌ والسيناريو أجزاءُ ثانية)، فلا يُفحص عددُ الثواني هنا (⑬ يفحصه).
 */
const COOL_RE = { ar: COOL_ANY, en: /^Save failed: Too many failed attempts — wait \d+s and try again\.$/ };
const WRONG_PW = { ar: 'فشل الحفظ: كلمة السر الحالية غير صحيحة.', en: 'Save failed: Current password is incorrect.' };
const PHONE_SAVED = { ar: '✅ تم حفظ رقم الجوال', en: '✅ Phone saved' };
const SIGN = { A: 'signIn:a@example.com@A', B: 'signIn:b@example.com@B' };
/** «تبدّل الحساب» بعد «فشل الحفظ:» بلغة الواجهة — والإنجليزيّةُ بلا حرفٍ عربيّ (`<html lang>` العالَم، لا الافتراضُ العربيّ). */
const CHANGED = { ar: 'فشل الحفظ: ' + ACCOUNT_CHANGED, en: 'Save failed: The signed-in account changed in this browser' };
const saidChanged = (a, lang) => typeof a === 'string' && a.startsWith(CHANGED[lang]) && (lang === 'ar' || !/[\u0600-\u06FF]/.test(a));
/** محاولةٌ وصلت الخادمَ بجلسة صاحبها وردّها «غيرُ صحيحة» · ومحاولةٌ ردّتها التهدئةُ قبل الخادم. */
const wrongTry = (t, who, lang) => t.ran && t.auth.join() === SIGN[who] && t.alerts.length === 1 && t.alerts[0] === WRONG_PW[lang];
const blockedTry = (t, lang) => t.ran && t.auth.length === 0 && t.alerts.length === 1 && COOL_RE[lang].test(t.alerts[0]);
/** محاولةٌ بالكلمة الصحيحة وصلت الخادمَ بجلسة صاحبها وحُفظ بها الجوّال. */
const savedTry = (t, who, lang) => t.ran && t.auth.join() === SIGN[who] && t.alerts.length === 1 && t.alerts[0].startsWith(PHONE_SAVED[lang]);
/** محاولةٌ في قسم الجوّال المفتوح تُنتظر بعملها كلِّه، وما سُجّل بعدها (نداءاتُ المصادقة · الرسائل) — و`ran: false` إن أُغلق. */
const phoneTry = (w, L) => async (pw) => {
    if (!w.field(L.pw)) return { ran: false, auth: w.auth.splice(0), alerts: w.alerts.splice(0) };
    w.type(L.pw, pw);
    await w.press(L.save);
    return { ran: true, auth: w.auth.splice(0), alerts: w.alerts.splice(0) };
};
/** خمسُ كلماتٍ خاطئة لـA في قسم الجوّال المفتوح — و`beforeFifth` يقع قبل الخامسة (يُسجَّل ليقع وهي في الطريق). */
const fiveWrong = async (w, L, attempt, beforeFifth) => {
    w.open(L.section);
    w.type('05xxxxxxxx', '0500000099');
    const tries = [];
    for (let i = 0; i < 5; i++) {
        if (i === 4 && beforeFifth) beforeFifth();
        tries.push(await attempt(`Wrong#${i}`));
    }
    return { auth: tries.flatMap((t) => t.auth), alerts: tries.flatMap((t) => t.alerts) };
};
/** يفتح B قسمَ الجوّال بعد التبدّل (إن أُغلق — وإغلاقُه يُفحص في `closed`) ويحفظ رقماً جديداً بكلمة سرّه هو. */
const bSaves = async (w, L, attempt) => {
    if (!w.field(L.pw)) w.open(L.section);
    w.type('05xxxxxxxx', '0500000098');
    const b = await attempt(PW);
    await H.settle();
    return b;
};
const wrongOk = (o, lang) => o.wrong.auth.join() === Array(5).fill('signIn:a@example.com@A').join()
    && o.wrong.alerts.join('¦') === Array(5).fill(WRONG_PW[lang]).join('¦');
const bOk = (o, lang) => o.closed && o.b.ran && o.b.auth.join() === 'signIn:b@example.com@B'
    && o.b.alerts.length === 1 && o.b.alerts[0].startsWith(PHONE_SAVED[lang]) && o.phones === '0500000011|0500000098';
const cooldownSwitchRun = (lang) => async (mut) => {
    const L = COOL_LABELS[lang];
    const w = world(mut, { lang });
    const attempt = phoneTry(w, L);
    const wrong = await fiveWrong(w, L, attempt);
    const blockedA = await attempt(PW);
    w.switchTo({ ...A });   // المعرّفُ نفسُه
    const sameA = await attempt(PW);
    w.switchTo(B);
    const closed = !w.field(L.pw);
    const b = await bSaves(w, L, attempt);
    return { wrong, blockedA, sameA, closed, b, phones: `${w.rows().A.phone}|${w.rows().B.phone}` };
};
const cooldownSwitchOk = (lang) => (o) => wrongOk(o, lang)
    && [o.blockedA, o.sameA].every((x) => x.ran && x.auth.length === 0 && x.alerts.length === 1 && COOL_RE[lang].test(x.alerts[0]))
    && bOk(o, lang);
const cooldownLateRun = (lang) => async (mut) => {
    const L = COOL_LABELS[lang];
    const w = world(mut, { lang });
    const attempt = phoneTry(w, L);
    const wrong = await fiveWrong(w, L, attempt, () => w.onSignIn(() => w.switchTo(B)));
    const closed = !w.field(L.pw);
    const b = await bSaves(w, L, attempt);
    return { wrong, closed, b, phones: `${w.rows().A.phone}|${w.rows().B.phone}` };
};
/** (ب) أربعٌ «غيرُ صحيحة» ثمّ الخامسةُ — ردُّها وصل بعد التبدّل — «تبدّل الحساب»، وB يحفظ بأوّل محاولة. */
const cooldownLateOk = (lang) => (o) => o.wrong.auth.join() === Array(5).fill(SIGN.A).join() && o.wrong.alerts.length === 5
    && o.wrong.alerts.slice(0, 4).every((x) => x === WRONG_PW[lang]) && saidChanged(o.wrong.alerts[4], lang) && bOk(o, lang);
/** (ج) `n` محاولاتٍ بكلماتٍ خاطئة، كلٌّ تُنتظر بعملها. */
const wrongs = async (attempt, n, tag) => {
    const out = [];
    for (let i = 0; i < n; i++) out.push(await attempt(`${tag}${i}`));
    return out;
};
const triesSwitchRun = (lang) => async (mut) => {
    const L = COOL_LABELS[lang];
    const w = world(mut, { lang });
    const attempt = phoneTry(w, L);
    w.open(L.section);
    w.type('05xxxxxxxx', '0500000099');
    const wrongA = await wrongs(attempt, 4, 'Wrong#');   // دون الحدّ: لا تهدئةَ تُصفَّر — العدُّ وحده
    w.switchTo(B);
    const closed = !w.field(L.pw);
    if (!w.field(L.pw)) w.open(L.section);                // ما لم يُغلقه التبدّل (وإغلاقُه يُفحص في `closed`)
    w.type('05xxxxxxxx', '0500000098');
    const wrongB = await wrongs(attempt, 4, 'WrongB#');
    const b = await attempt(PW);
    await H.settle();
    const phones = `${w.rows().A.phone}|${w.rows().B.phone}`;
    w.render();                                            // الحفظُ أغلق القسم: يُرسم قبل أن يُفتح ثانيةً
    if (!w.field(L.pw)) w.open(L.section);                // (ولم يُغلقه إن رُدّت المحاولة)
    w.type('05xxxxxxxx', '0500000097');
    const ownB = await wrongs(attempt, 5, 'WrongB2#');
    const coolB = await attempt(PW);
    return { wrongA, closed, wrongB, b, phones, ownB, coolB };
};
const triesSwitchOk = (lang) => (o) => o.wrongA.length === 4 && o.wrongA.every((t) => wrongTry(t, 'A', lang)) && o.closed
    && o.wrongB.length === 4 && o.wrongB.every((t) => wrongTry(t, 'B', lang)) && savedTry(o.b, 'B', lang) && o.phones === '0500000011|0500000098'
    && o.ownB.length === 5 && o.ownB.every((t) => wrongTry(t, 'B', lang)) && blockedTry(o.coolB, lang);
/** (د) */
const cooldownClosedRun = (lang) => async (mut) => {
    const L = COOL_LABELS[lang];
    const w = world(mut, { lang });
    const attempt = phoneTry(w, L);
    const wrong = await fiveWrong(w, L, attempt);
    const blockedA = await attempt(PW);
    w.open(L.section);                                     // يُغلق A القسمَ بضغط صفّه
    const byRow = !w.field(L.pw);
    w.open(L.section);                                     // ويفتحه من جديد
    w.type('05xxxxxxxx', '0500000099');
    const reopenedA = await attempt(PW);
    const cancelled = await w.press(L.cancel);            // ثمّ «إلغاء»
    w.render();
    const closed = byRow && cancelled && !w.field(L.pw);
    w.switchTo(B);                                         // والقسمُ مغلق
    const b = await bSaves(w, L, attempt);
    return { wrong, blockedA, reopenedA, closed, b, phones: `${w.rows().A.phone}|${w.rows().B.phone}` };
};
const cooldownClosedOk = (lang) => (o) => wrongOk(o, lang) && blockedTry(o.blockedA, lang) && blockedTry(o.reopenedA, lang) && bOk(o, lang);

/*
 * ⑮ (v17.32 · VB-2) — رفضُ GoTrue يُقال بترجمته بلغة الواجهة، لا بنصّ الخادم: `LocalizedError` يُعرض كما هو، فلفُّ خطأ الخادم
 *    به يُري العربيَّ الإنجليزيّةَ الخامّة (وكانت الاختباراتُ الثلاثةُ خضراءَ عليه — قاسه المراجع). البريدُ: `email_exists`
 *    من `updateUser` · كلمةُ السرّ: `same_password` من `updateUser` · والتحقّقُ: `captcha_failed` من `signInWithPassword` —
 *    يُرمى كما هو فلا يُقال «غيرُ صحيحة»، ولا يُحسب محاولةً خاطئة: ستُّ محاولاتٍ تصل الخادمَ كلُّها بلا تهدئة.
 */
const SERVER_ERR = {
    email: { fixture: 'email_exists', prefix: { ar: 'فشل تحديث الإيميل: ', en: 'Email update failed: ' } },
    password: { fixture: 'same_password', prefix: { ar: 'فشل التغيير: ', en: 'Change failed: ' } },
    reauth: { fixture: 'captcha_failed_no_token', prefix: { ar: 'فشل الحفظ: ', en: 'Save failed: ' } },
};
const ERR_LABELS = {
    ar: { email: 'البريد الإلكتروني', send: 'إرسال رابطَي التأكيد', password: 'كلمة السر', change: 'تغيير كلمة السر',
        newPw: 'كلمة السر الجديدة', confirm: 'تأكيد كلمة السر الجديدة' },
    en: { email: 'Email', send: 'Send confirmation links', password: 'Password', change: 'Change password',
        newPw: 'New password', confirm: 'Confirm new password' },
};
/**
 * الأجزاءُ الثلاثة في عالَمٍ واحدٍ لكلّ لغة (ترجمةُ الوحدات لكلّ عالَمٍ هي أغلى ما في الاختبار — قِيس): كلُّ جزءٍ يفتح قسمَه من
 * جديد، وما قبله نجح تحقّقُه فلا محاولةَ خاطئةً محسوبةً تعبر إليه. ورفضُ التحقّق آخرُها: يُضبط بعد أن احتاج الجزءان قبله دخولاً ناجحاً.
 */
const serverErrRun = (lang) => async (mut) => {
    const L = { ...COOL_LABELS[lang], ...ERR_LABELS[lang] };
    const err = {};
    for (const [kind, { fixture }] of Object.entries(SERVER_ERR)) err[kind] = await replay(fixture);
    const w = world(mut, { lang, updateUserError: { email: err.email, password: err.password } });
    const part = (kind, extra) => ({ kind, auth: w.auth.splice(0), alerts: w.alerts.splice(0), open: !!w.field(L.pw),
        prefix: SERVER_ERR[kind].prefix[lang], raw: String(err[kind].message), text: w.edit.accountErrorText(err[kind], lang === 'en'), ...extra });
    w.open(L.email);
    w.type('you@example.com', 'taken@example.com');
    w.type(L.pw, PW);
    await w.press(L.send);
    await H.settle();
    w.render();
    const email = part('email', { pending: w.gotrue.A.new_email });
    w.open(L.password);
    w.type(L.pw, PW);
    w.type(L.newPw, 'New#Pass22');
    w.type(L.confirm, 'New#Pass22');
    await w.press(L.change);
    await H.settle();
    w.render();
    const password = part('password');
    w.failSignIn(err.reauth);
    w.open(L.section);
    w.type('05xxxxxxxx', '0500000099');
    for (let i = 0; i < 6; i++) { w.type(L.pw, PW); await w.press(L.save); }
    await H.settle();
    w.render();
    const reauth = part('reauth', { phoneA: w.rows().A.phone });
    return { email, password, reauth };
};
/** الرسالةُ ترجمةُ `accountErrorText` بلغة الواجهة — لا نصُّ الخادم — في كلّ رسالةٍ للجزء، والقسمُ باقٍ مفتوحاً على ما كُتب. */
const errPartOk = (p, lang, n) => (lang === 'ar' ? /[\u0600-\u06FF]/.test(p.text) : !/[\u0600-\u06FF]/.test(p.text)) && p.text !== p.raw
    && p.alerts.length === n && p.alerts.every((x) => x === p.prefix + p.text) && p.open;
const serverErrOk = (lang) => (o) => errPartOk(o.email, lang, 1) && o.email.auth.join() === 'signIn:a@example.com@A,updateUser:email@A' && !o.email.pending
    && errPartOk(o.password, lang, 1) && o.password.auth.join() === 'signIn:a@example.com@A,updateUser:password@A'
    && errPartOk(o.reauth, lang, 6) && o.reauth.auth.join() === Array(6).fill('signIn:a@example.com@A').join() && o.reauth.phoneA === '0500000011';

const SCENARIOS = {
    base: [base, baseOk, '① الأساس بلا تبدّل: الاسمُ وطلبُ تغيير اسم المتجر والجوّالُ لـA، والبريدُ وكلمةُ السرّ يصلان الخادمَ بجلسة A'],
    staleName: [staleName, staleNameOk, '②③ التبدّلُ يُغلق القسم، وزرُّ «حفظ الاسم» من رسمٍ قبله لا يكتب في صفّ أحد ولا يطلب تغيير اسم، ويقول السبب'],
    pwCleared: [pwCleared, pwClearedOk, '② كلمةُ السرّ المكتوبةُ تُمسح عند التبدّل، والقسمُ يُفتح للثاني فارغاً'],
    midName: [midName, midNameOk, '④ التبدّلُ أثناء كتابة الاسم: يُكتب لصاحبه، ولا يُرسَل طلبُ تغيير الاسم بجلسة الثاني، ويُقال ذلك'],
    reopened: [reopened, reopenedOk, '⑤ حفظٌ في الطريق ثمّ قسمٌ يُفتح للثاني: يبقى الحفظُ لصاحبه ولا يُكتب جوّالُ الأوّل في صفّ الثاني'],
    stalePhone: [stalePhone, stalePhoneOk, '⑥ الجوّالُ بعد التبدّل: لا تُجرَّب كلمةُ سرّ الأوّل على جلسة الثاني، ولا كتابة'],
    midEmail: [(m) => midAuth(m, 'email'), midAuthOk, '⑦ البريد: تبدّلٌ أثناء التحقّق ⇒ لا `updateUser` بجلسة الثاني'],
    midPassword: [(m) => midAuth(m, 'password'), midAuthOk, '⑦ كلمةُ السرّ: تبدّلٌ أثناء التحقّق ⇒ لا `updateUser` بجلسة الثاني'],
    draftName: [draftName, draftNameOk, '⑧ مسوّدةُ الاسم واسم المتجر: يفتح الثاني القسمَ فيرى اسمَه واسمَ متجره، وحفظُه لا يكتب اسمَ الأوّل ولا يطلب تغييرَ اسم'],
    draftPhone: [draftPhone, draftPhoneOk, '⑧ مسوّدةُ الجوّال: يفتح الثاني القسمَ فيرى جوّالَه، وحفظُه لا يكتب جوّالَ الأوّل في صفّه'],
    draftEmail: [draftEmail, draftEmailOk, '⑧ مسوّدةُ البريد: يفتح الثاني القسمَ فيرى بريدَه، وحفظُه لا يطلب تغييرَ بريده إلى ما كتبه الأوّل'],
    tgNote: [tgNote, tgNoteOk, '⑨ حسابُ تيليجرام: ملاحظةُ السبب مكانَ كلمة السرّ في الأقسام الثلاثة، ولا عنوانَ مصطنعاً يُرسم، ولا نداء'],
    tgPrefill: [tgPrefill, tgPrefillOk, '⑨ العنوانُ المصطنع لا يوضع في حقل البريد — ولو ظهر الحقلُ بعد أن استُبدل البريدُ والقسمُ مفتوح'],
    tgReauth: [tgReauth, tgReauthOk, '⑩ الجلسةُ بالعنوان المصطنع: الحفظُ يقول السبب، ولا يجرّب كلمةَ سرّ ولا يحسبها ولا يُهدّئ (ستُّ محاولات)'],
    sameEmailAr: [sameEmail('ar'), sameEmailOk('ar'), '⑪ «هذا هو إيميلك الحالي»: بريدُ الملفّ بلا أيّ نداء، وبريدُ الجلسة بلا `updateUser`'],
    sameEmailEn: [sameEmail('en'), sameEmailOk('en'), '⑪ «This is already your email» — بالإنجليزيّة للواجهة الإنجليزيّة، بالمسارين'],
    pending: [pending, pendingOk, '⑫ الطلبُ المعلّق يُرسم بعنوانه وبلغة الواجهة، والجديدُ بعد طلبٍ ناجح، ولا سطرَ بلا طلب'],
    pendingSwitch: [pendingSwitch, pendingSwitchOk, '⑫ الثاني لا يرى طلبَ الأوّل المعلّق: لا عند الفتح، ولا حين يتأخّر جوابُ قراءة الأوّل'],
    cooldown: [cooldown, cooldownOk, '⑬ التهدئة: لا محاولةَ تصل الخادمَ حتى تنقضي، و«انتظر 60 ثانية» ثمّ «انتظر ثانيتين»'],
    cooldownEn: [cooldownEn, cooldownEnOk, '⑬ والإنجليزيّةُ تقول المدّةَ أيضاً: «wait 60s» ثمّ «wait 2s» — لا «try again shortly» عامّة'],
    cooldownSwitchAr: [cooldownSwitchRun('ar'), cooldownSwitchOk('ar'), '⑭ تهدئةُ الأوّل تبقى له بالمعرّف نفسِه، ولا تصل الثاني بعد التبدّل: أوّلُ محاولةٍ له تصل الخادمَ ويُحفظ جوّالُه'],
    cooldownSwitchEn: [cooldownSwitchRun('en'), cooldownSwitchOk('en'), '⑭ وبالإنجليزيّة: لا «wait …s» للثاني، وتبقى للأوّل بالمعرّف نفسِه'],
    cooldownLateAr: [cooldownLateRun('ar'), cooldownLateOk('ar'), '⑭ خامسةُ الأوّل الخاطئةُ في الطريق حين يتبدّل الحساب: لا تُحسب على الثاني ولا تُهدّئه، ويُقال «تبدّل الحساب» لا «غيرُ صحيحة»'],
    cooldownLateEn: [cooldownLateRun('en'), cooldownLateOk('en'), '⑭ وبالإنجليزيّة: محاولةُ الأوّل المتأخّرة لا تُهدّئ الثاني، و«The signed-in account changed» بالإنجليزيّة'],
    triesSwitchAr: [triesSwitchRun('ar'), triesSwitchOk('ar'), '⑭ والعدُّ لحسابه: أربعٌ خاطئةٌ للأوّل ثمّ التبدّل ⇒ أربعٌ خاطئةٌ للثاني تصل الخادمَ بلا تهدئة وصحيحتُه تحفظ، وخامستُه هو تبدأ تهدئتَه'],
    triesSwitchEn: [triesSwitchRun('en'), triesSwitchOk('en'), '⑭ وبالإنجليزيّة: عدُّ الثاني يبدأ من الصفر لا ممّا بقي للأوّل'],
    cooldownClosedAr: [cooldownClosedRun('ar'), cooldownClosedOk('ar'), '⑭ والقسمُ مغلقٌ ساعةَ التبدّل: تهدئةُ الأوّل تبقى بعد إغلاق القسم وفتحه، ولا تصل الثاني — أوّلُ محاولةٍ له تصل الخادمَ وتحفظ'],
    cooldownClosedEn: [cooldownClosedRun('en'), cooldownClosedOk('en'), '⑭ وبالإنجليزيّة: لا «wait …s» للثاني والقسمُ مغلقٌ ساعةَ التبدّل'],
    errAr: [serverErrRun('ar'), serverErrOk('ar'), '⑮ رفضُ GoTrue بترجمته العربيّة لا بنصّ الخادم: البريدُ (`email_exists`) · كلمةُ السرّ (`same_password`) · والتحقّقُ (`captcha_failed`) ستَّ مرّاتٍ بلا «غيرُ صحيحة» ولا تهدئة'],
    errEn: [serverErrRun('en'), serverErrOk('en'), '⑮ وبالإنجليزيّة: ترجمتُه لا نصُّ الخادم الخامّ في الأجزاء الثلاثة'],
};
const run = async (key, mut = []) => {
    const [fn, ok] = SCENARIOS[key];
    try { const o = await fn(mut); return { o, ok: ok(o) }; } catch (e) { return { o: { error: String(e && e.stack || e) }, ok: false }; }
};
/*
 * v17.32 (AUD-TQ-6) — السيناريوهاتُ تجري معاً: لكلّ عالمٍ خادمُه وReact وبطاقتُه، ولا حالةَ على مستوى الوحدة في
 * `lib/profileHarness` ولا `lib/miniReact` (قُرئا). إلّا ما يمسك ساعةَ `Date.now` العامّة فيجري وحده بعد الباقي.
 * والسببُ زمنُ `npm run build`: كلُّ كسرةٍ تُشغّل كلَّ السيناريوهات، ونحوُ نصف زمن المرور انتظارُ `H.settle()` (قِيس).
 */
const SOLO = new Set(['cooldown', 'cooldownEn']);
const runAll = async (mut = []) => {
    const keys = Object.keys(SCENARIOS);
    const out = {};
    await Promise.all(keys.filter((k) => !SOLO.has(k)).map(async (k) => { out[k] = await run(k, mut); }));
    for (const k of keys.filter((x) => SOLO.has(x))) out[k] = await run(k, mut);
    return out;
};

/*
 * [الاسم · الكسرات · ما يسقط بالضبط · السبب (اختياريّ): دالّةٌ على مخرجات السيناريوهات الساقطة تقول إنها سقطت لِما قُصد].
 * v17.32 (AUD-TQ-1 · AUD-TQ-6) — كلُّ كسرةٍ جديدة لها سببُها: سقوطٌ لسببٍ آخر (استثناءٌ في الأداة مثلاً) لا يُبرّئها.
 */
const DRAFTS = ['draftName', 'draftPhone', 'draftEmail'];
const SAME = ['sameEmailAr', 'sameEmailEn'];
// v17.32 (VB-6 · VB-2) — ⑭ و⑮ بلغتيهما: [السيناريو، اللغة].
const COOL_SWITCH = [['cooldownSwitchAr', 'ar'], ['cooldownSwitchEn', 'en']];
const COOL_LATE = [['cooldownLateAr', 'ar'], ['cooldownLateEn', 'en']];
const TRIES_SWITCH = [['triesSwitchAr', 'ar'], ['triesSwitchEn', 'en']];
const COOL_CLOSED = [['cooldownClosedAr', 'ar'], ['cooldownClosedEn', 'en']];
const ERRS = [['errAr', 'ar'], ['errEn', 'en']];
/** الجزءُ قال نصَّ الخادم الخامّ في كلّ رسالةٍ له. */
const rawPart = (p, n) => p.alerts.length === n && p.alerts.every((x) => x === p.prefix + p.raw);
/** والجزءان الآخران على حالهما: الكسرةُ أسقطت جزءَها وحده. */
const otherPartsOk = (o, lang, broken) => [['email', 1], ['password', 1], ['reauth', 6]]
    .filter(([kind]) => kind !== broken).every(([kind, n]) => errPartOk(o[kind], lang, n));
const keysOf = (pairs) => pairs.map(([k]) => k);
/** B لم يبلغ الخادمَ وقيل له «انتظر»: تهدئةُ الأوّل وصلته. */
const bBlocked = (o, pairs) => pairs.every(([k, lang]) => o[k].b.ran && o[k].b.auth.length === 0 && o[k].b.alerts.length === 1
    && COOL_RE[lang].test(o[k].b.alerts[0]));
const BREAKS = [
    ['التبدّلُ لا يُغلق القسم', [{ anchor: 'if (open && openFor.current !== (user?.id ?? null)) setOpen(null);', to: 'if (false) setOpen(null);' }],
        ['staleName', 'pwCleared', ...DRAFTS, 'pendingSwitch', ...keysOf(COOL_SWITCH), ...keysOf(COOL_LATE), ...keysOf(TRIES_SWITCH)],
        (o) => ['staleName', 'pwCleared', ...DRAFTS, ...keysOf(COOL_SWITCH), ...keysOf(COOL_LATE), ...keysOf(TRIES_SWITCH)]
            .every((k) => o[k].closed === false) && o.pendingSwitch.afterSwitch === true],
    ['الاسمُ بلا معرّفٍ متوقَّع', [{ anchor: 'await updateProfile({ name: trimmed }, owner);', to: 'await updateProfile({ name: trimmed });' }], ['staleName']],
    ['طلبُ تغيير الاسم لا يسأل عن صاحب الجلسة', [{ anchor: 'if (wantsRename && !stillOwner(owner)) {', to: 'if (false) {' }], ['midName']],
    ['صاحبُ القسم يُقرأ عند الكتابة لا لحظةَ الضغط', [
        { anchor: 'await updateProfile(patch, owner);', to: 'await updateProfile(patch, openFor.current ?? \'\');' },
        { anchor: 'const row = await readAccountBasics(owner);', to: 'const row = await readAccountBasics(openFor.current ?? \'\');' },
        { anchor: "            await reauthenticate(currentPw, owner);\n            // 🔴 v17.32 — رقمُ التواصل", to: "            await reauthenticate(currentPw, openFor.current ?? '');\n            // 🔴 v17.32 — رقمُ التواصل" },
    ], ['reopened']],
    ['التحقّقُ يجرّب كلمةَ السرّ على أيّ جلسة', [{ anchor: "if (data?.user?.id && data.user.id !== owner) throw new ProfileWriteError('account_changed');", to: '' }], ['stalePhone']],
    ['البريدُ يُرسَل بلا سؤال', [{ anchor: "            if (!stillOwner(owner)) throw new ProfileWriteError('account_changed');\n            const { error } = await supabase.auth.updateUser({ email: cleaned });", to: '            const { error } = await supabase.auth.updateUser({ email: cleaned });' }], ['midEmail']],
    ['كلمةُ السرّ تُرسَل بلا سؤال', [{ anchor: "            if (!stillOwner(owner)) throw new ProfileWriteError('account_changed');\n            const { error } = await supabase.auth.updateUser({ password: newPw });", to: '            const { error } = await supabase.auth.updateUser({ password: newPw });' }], ['midPassword']],
    ['فتحُ القسم لا يمسح كلمةَ السرّ', [{ anchor: "        setOpen(next);\n        setCurrentPw(''); setNewPw(''); setConfirmPw(''); renewCaptcha();", to: "        setOpen(next);\n        setNewPw(''); setConfirmPw(''); renewCaptcha();" }], ['pwCleared']],
    // ⑧ (v17.32 · AUD-TQ-1) — ملءُ الحقول عند الفتح.
    ['فتحُ القسم لا يملأ الاسم', [{ anchor: "        setName(user.name || '');\n", to: '' }], ['draftName'],
        (o) => o.draftName.shown === 'سالم العتيبي|متجر فهد' && o.draftName.rows === 'سالم|سالم العتيبي' && o.draftName.rpc.length === 0],
    ['فتحُ القسم لا يملأ اسمَ المتجر', [{ anchor: "        setShop(user.shop || '');\n", to: '' }], ['draftName'],
        (o) => o.draftName.shown === 'فهد|متجر سالم الجديد' && o.draftName.rows === 'سالم|فهد'
            && o.draftName.rpc.join() === 'merchant_request_store_name:متجر سالم الجديد@B'],
    ['فتحُ القسم لا يملأ الجوّال', [{ anchor: "        setPhone(user.phone || '');\n", to: '' }], ['draftPhone'],
        (o) => o.draftPhone.shown === '0500000099' && o.draftPhone.phones === '0500000011|0500000099'
            && o.draftPhone.auth.join() === 'signIn:b@example.com@B'],
    ['فتحُ القسم لا يملأ البريد', [{ anchor: "        setEmail(passwordless ? '' : (user.email || ''));\n", to: '' }], ['draftEmail', 'tgPrefill'],
        (o) => o.draftEmail.shown === 'a-draft@example.com' && o.draftEmail.pendingB === 'a-draft@example.com' && o.tgPrefill.value === SYN],
    // ⑨–⑩ (v17.32 · AUD-TQ-6) — حسابُ تيليجرام.
    ['حسابُ تيليجرام يُعامَل كأنّ له كلمةَ سرّ', [{ anchor: 'const passwordless = isSyntheticAuthEmail(user.email);', to: 'const passwordless = false;' }],
        ['tgNote', 'tgPrefill'],
        (o) => o.tgNote.sections.phone.pw === 1 && o.tgNote.rows.email.includes(SYN) && o.tgPrefill.before === SYN
            && Object.values(o.tgNote.sections).every((s) => s.syn && s.note === 0)],
    ['العنوانُ المصطنع يُملأ في حقل البريد', [{ anchor: "setEmail(passwordless ? '' : (user.email || ''));", to: "setEmail(user.email || '');" }], ['tgPrefill'],
        (o) => o.tgPrefill.before === null && o.tgPrefill.value === SYN],
    ['التحقّقُ يجرّب كلمةَ سرٍّ على العنوان المصطنع', [{ anchor: 'if (authEmail && isSyntheticAuthEmail(authEmail)) throw new LocalizedError(SYNTHETIC_ACCOUNT_TEXT[isRTL ? 0 : 1]);', to: '' }],
        ['tgReauth'],
        (o) => o.tgReauth.auth.join() === Array(5).fill(`signIn:${SYN}@A`).join() && COOL_ANY.test(o.tgReauth.alerts[5])],
    // ⑪ — «هذا هو إيميلك الحالي».
    ['بريدُ الجلسة نفسُه يُرسَل تغييراً', [{ anchor: 'if (cleaned === authEmail.toLowerCase()) {', to: 'if (false) {' }], SAME,
        (o) => SAME.every((k) => o[k].session.auth.join() === 'signIn:a@example.com@A,updateUser:email@A')],
    ['بريدُ الملفّ نفسُه يمرّ إلى التحقّق', [{ anchor: "if (cleaned === (user.email || '').toLowerCase()) {", to: 'if (false) {' }], SAME,
        (o) => SAME.every((k) => o[k].profile.auth.join() === 'signIn:a@example.com@A' && o[k].profile.alerts.join() === LABELS[k === 'sameEmailAr' ? 'ar' : 'en'].same)],
    // ⑫ — الطلبُ المعلّق.
    ['سطرُ الطلب المعلّق لا يُرسم', [{ anchor: '{pendingEmail && <div', to: '{false && pendingEmail && <div' }], ['pending', 'pendingSwitch'],
        (o) => o.pending.first.length === 0 && o.pending.second.length === 0 && o.pendingSwitch.ownA.length === 0],
    ['الطلبُ المعلّق لا يُقرأ من جواب `getUser`', [{ anchor: 'setPendingEmail(nx && nx.toLowerCase()', to: 'setPendingEmail(false && nx && nx.toLowerCase()' }],
        ['pending', 'pendingSwitch'],
        (o) => o.pending.first.length === 0 && o.pending.second.length === 0 && o.pendingSwitch.ownA.length === 0],
    ['فتحُ القسم لا يمسح الطلبَ المعلّق المعروض', [{ anchor: '        setPendingEmail(null);\n', to: '' }], ['pendingSwitch'],
        (o) => o.pendingSwitch.atOpen === true && o.pendingSwitch.afterRead === false && o.pendingSwitch.late === false],
    ['جوابُ قراءةٍ متأخّرٌ يُكتب لغير صاحب القسم', [{ anchor: '                if (data?.user?.id !== openFor.current) return;\n', to: '' }], ['pendingSwitch'],
        (o) => o.pendingSwitch.late === true && o.pendingSwitch.atOpen === false && o.pendingSwitch.afterRead === false
            && o.pendingSwitch.lateAfterB === false],
    // ⑬ — التهدئة.
    ['رسالةُ التهدئة بلا صيغة النصب', [{ anchor: 'arCount(secs, SECONDS, true)', to: 'arCount(secs, SECONDS)' }], ['cooldown'],
        (o) => o.cooldown.blocked[1] === COOL('ثانيتان') && o.cooldown.triesBlocked === 5],
    ['التهدئةُ لا تمنع المحاولة', [{ anchor: 'if (Date.now() < cooldownUntil) {', to: 'if (false) {' }],
        ['cooldown', 'cooldownEn', ...keysOf(COOL_SWITCH), ...keysOf(TRIES_SWITCH), ...keysOf(COOL_CLOSED)],
        (o) => o.cooldown.triesBlocked === 6 && o.cooldown.blocked[0].startsWith('✅ تم حفظ رقم الجوال')
            && o.cooldownEn.triesBlocked === 6 && o.cooldownEn.blocked[0].startsWith('✅ Phone saved')
            && COOL_SWITCH.every(([k, lang]) => o[k].blockedA.auth.join() === 'signIn:a@example.com@A'
                && o[k].blockedA.alerts[0].startsWith(PHONE_SAVED[lang]))
            // بعد خمسٍ خاطئة: صحيحةُ B (ج) وصحيحةُ A (د) تصلان الخادمَ وتحفظان.
            && TRIES_SWITCH.every(([k, lang]) => savedTry(o[k].coolB, 'B', lang))
            && COOL_CLOSED.every(([k, lang]) => savedTry(o[k].blockedA, 'A', lang))],
    ['رسائلُ البطاقة تمرّ بأنماط الخادم', [{ file: 'src/utils/accountEdit.ts',
        anchor: "    if (e?.name === 'LocalizedError' && e?.message) return String(e.message);\n", to: '' }],
        ['cooldownEn', 'cooldownSwitchEn', 'triesSwitchEn', 'cooldownClosedEn'],
        (o) => o.cooldownEn.blocked.join('¦') === Array(2).fill('Save failed: Too many attempts — try again shortly.').join('¦')
            && o.cooldownEn.triesBlocked === 5
            && [o.cooldownSwitchEn.blockedA, o.cooldownSwitchEn.sameA, o.triesSwitchEn.coolB, o.cooldownClosedEn.blockedA,
                o.cooldownClosedEn.reopenedA].every((x) => x.auth.length === 0 && x.alerts.join() === 'Save failed: Too many attempts — try again shortly.')],
    // ⑭ (v17.32 · VB-6) — المحاولاتُ الخاطئة ومهلتُها لحسابها.
    ['المحاولاتُ الخاطئة لا تُصفَّر حين يتبدّل الحساب', [{ anchor: '    useEffect(() => { setFailedTries(0); setCooldownUntil(0); }, [user?.id]);\n', to: '' }],
        [...keysOf(COOL_SWITCH), ...keysOf(TRIES_SWITCH), ...keysOf(COOL_CLOSED)],
        (o) => bBlocked(o, COOL_SWITCH) && bBlocked(o, COOL_CLOSED) && TRIES_SWITCH.every(([k, lang]) => wrongTry(o[k].wrongB[0], 'B', lang)
            && blockedTry(o[k].wrongB[1], lang))],
    ['وتُصفَّر لكلّ رسمٍ جديدٍ للحساب نفسِه', [{ anchor: 'setCooldownUntil(0); }, [user?.id]);', to: 'setCooldownUntil(0); }, [user]);' }],
        keysOf(COOL_SWITCH), (o) => COOL_SWITCH.every(([k]) => o[k].sameA.auth.join() === 'signIn:a@example.com@A')],
    // VB6-T1 — يُصفَّر الانتظارُ وحده: أربعُ A تبقى، فأوّلُ خاطئةٍ لـB خامسةٌ تبدأ التهدئةَ وتردّ الثانية.
    ['يُصفَّر الانتظارُ وحده لا العدّ', [{ anchor: 'useEffect(() => { setFailedTries(0); setCooldownUntil(0); }, [user?.id]);',
        to: 'useEffect(() => { setCooldownUntil(0); }, [user?.id]);' }],
        keysOf(TRIES_SWITCH), (o) => TRIES_SWITCH.every(([k, lang]) => wrongTry(o[k].wrongB[0], 'B', lang) && blockedTry(o[k].wrongB[1], lang))],
    // VB6-T2 — التصفيرُ لقسمٍ مفتوحٍ وحده: أغلقه A قبل التبدّل فبقيت تهدئتُه لـB · وإغلاقُ القسم يُصفّرها: يفتحه A فيحفظ.
    ['التصفيرُ مشروطٌ بقسمٍ مفتوح', [{ anchor: 'useEffect(() => { setFailedTries(0); setCooldownUntil(0); }, [user?.id]);',
        to: 'useEffect(() => { if (open) { setFailedTries(0); setCooldownUntil(0); } }, [user?.id]);' }],
        keysOf(COOL_CLOSED), (o) => bBlocked(o, COOL_CLOSED)],
    ['إغلاقُ القسم يُصفّر التهدئة', [{ anchor: 'setCooldownUntil(0); }, [user?.id]);', to: 'setCooldownUntil(0); }, [user?.id, open]);' }],
        keysOf(COOL_CLOSED), (o) => COOL_CLOSED.every(([k, lang]) => savedTry(o[k].reopenedA, 'A', lang))],
    // VB6-N1 — ردُّ كلمةِ A وصل بعد التبدّل: (أ) يُحسب على B فيُهدّئه · (ب) أو لا يُحسب ويقول لـB «غيرُ صحيحة» (ما قبل VB6-N1).
    ['ردُّ كلمةِ حسابٍ تبدّل يُحسب على الحاضر', [{ anchor: "            if (!stillOwner(owner)) throw new ProfileWriteError('account_changed');\n            const tries = failedTries + 1;",
        to: '            const tries = failedTries + 1;' }],
        keysOf(COOL_LATE), (o) => bBlocked(o, COOL_LATE) && COOL_LATE.every(([k, lang]) => o[k].wrong.alerts[4] === WRONG_PW[lang])],
    ['وردُّها يقول للحاضر «غيرُ صحيحة»', [{
        anchor: "            if (!stillOwner(owner)) throw new ProfileWriteError('account_changed');\n            const tries = failedTries + 1;\n"
            + '            setFailedTries(tries);\n            if (tries >= MAX_REAUTH_TRIES) {\n                setCooldownUntil(Date.now() + COOLDOWN_MS);\n'
            + '                setFailedTries(0);\n            }\n',
        to: '            if (stillOwner(owner)) {\n                const tries = failedTries + 1;\n                setFailedTries(tries);\n'
            + '                if (tries >= MAX_REAUTH_TRIES) {\n                    setCooldownUntil(Date.now() + COOLDOWN_MS);\n'
            + '                    setFailedTries(0);\n                }\n            }\n' }],
        keysOf(COOL_LATE), (o) => COOL_LATE.every(([k, lang]) => o[k].wrong.alerts[4] === WRONG_PW[lang] && bOk(o[k], lang))],
    // ولغتُها لغةُ الواجهة (`<html lang>`): كاتبٌ لا يقرؤها يقول للإنجليزيّ بالعربيّة — وB يحفظ كما هو.
    ['رسالةُ «تبدّل الحساب» لا تقرأ لغةَ الواجهة', [{ file: 'src/repositories/profileWrite.ts',
        anchor: "    try { return document.documentElement.lang === 'en'; } catch { return false; }\n", to: '    return false;\n' }],
        ['cooldownLateEn'], (o) => o.cooldownLateEn.wrong.alerts[4].startsWith('Save failed: ' + ACCOUNT_CHANGED) && bOk(o.cooldownLateEn, 'en')],
    // ⑮ (v17.32 · VB-2) — رفضُ GoTrue يُلفّ بنصّه الخامّ في `LocalizedError` فيُعرض كما هو: يسقط جزؤه وحده، والجزءان الآخران سليمان.
    ['رفضُ تغيير البريد يُعرض بنصّ الخادم', [{ anchor: '            const { error } = await supabase.auth.updateUser({ email: cleaned });\n            if (error) throw error;',
        to: '            const { error } = await supabase.auth.updateUser({ email: cleaned });\n            if (error) throw new LocalizedError(String(error.message));' }],
        keysOf(ERRS), (o) => ERRS.every(([k, lang]) => rawPart(o[k].email, 1) && otherPartsOk(o[k], lang, 'email'))],
    ['رفضُ تغيير كلمة السرّ يُعرض بنصّ الخادم', [{ anchor: '            const { error } = await supabase.auth.updateUser({ password: newPw });\n            if (error) throw error;',
        to: '            const { error } = await supabase.auth.updateUser({ password: newPw });\n            if (error) throw new LocalizedError(String(error.message));' }],
        keysOf(ERRS), (o) => ERRS.every(([k, lang]) => rawPart(o[k].password, 1) && otherPartsOk(o[k], lang, 'password'))],
    ['رفضُ التحقّق يُعرض بنصّ الخادم', [{ anchor: 'if (!isWrongPassword(error)) throw error;', to: 'if (!isWrongPassword(error)) throw new LocalizedError(String(error.message));' }],
        keysOf(ERRS), (o) => ERRS.every(([k, lang]) => rawPart(o[k].reauth, 6) && o[k].reauth.auth.length === 6 && otherPartsOk(o[k], lang, 'reauth'))],
    ['كلُّ رفضٍ في التحقّق يُحسب كلمةً خاطئة', [{ anchor: '            if (!isWrongPassword(error)) throw error;\n', to: '' }],
        keysOf(ERRS), (o) => ERRS.every(([k, lang]) => o[k].reauth.auth.length === 5
            && o[k].reauth.alerts.slice(0, 5).join('¦') === Array(5).fill(WRONG_PW[lang]).join('¦') && COOL_RE[lang].test(o[k].reauth.alerts[5])
            && otherPartsOk(o[k], lang, 'reauth'))],
];

(async () => {
    console.log('👤 بطاقةُ «بيانات الحساب»: كلُّ حفظٍ لحساب القسم الذي فُتح — بالتنفيذ');
    const keys = Object.keys(SCENARIOS);
    const clean = await runAll();
    for (const key of keys) check(SCENARIOS[key][2], clean[key].ok, JSON.stringify(clean[key].o).slice(0, 600));
    console.log('🔨 كسراتٌ مقصودة — كلٌّ يُسقط فحصَه هو، وما سواه أخضر');
    for (const [name, mut, expect, why] of BREAKS) {
        const res = await runAll(mut);
        const anchorErr = keys.map((k) => res[k].o && res[k].o.error).find((e) => e && /مرساةُ الكسرة|لم تُحقن/.test(e));
        const err = anchorErr ? anchorErr.split('\n')[0] : '';
        const fell = keys.filter((k) => !res[k].ok);
        const outs = Object.fromEntries(keys.map((k) => [k, res[k].o]));
        const exact = !err && fell.sort().join() === [...expect].sort().join();
        // v17.32 (AUD-TQ-1 · AUD-TQ-6) — والسببُ يُفحص على مخرجات ما سقط: استثناءٌ في الأداة لا يُحسب سقوطاً «للسبب».
        let because = true;
        if (exact && why) { try { because = why(outs) === true; } catch { because = false; } }
        check(`${name} ⇒ يسقط ${expect.join(' · ')}${err ? ' — ' + err : ''} (سقط: ${fell.join(' · ') || 'لا شيء'})${why ? ' — وللسبب المقصود' : ''}`,
            exact && because, exact && !because ? JSON.stringify(expect.map((k) => outs[k])).slice(0, 900) : '');
    }
    finished = true;
    console.log(fail ? `\n❌ ${pass} ناجح · ${fail} فاشل` : `\n✅ ${pass} ناجح · 0 فاشل`);
    process.exit(fail ? 1 : 0);
})();
