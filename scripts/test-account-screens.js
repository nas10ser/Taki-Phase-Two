#!/usr/bin/env node
/* global Response */
/**
 * شاشاتُ تعديل الحساب والمتجر: رسائلُها · مرآةُ صفحة المتجر · حقلُ التواصل — **بالتنفيذ** (v17.32)
 * ═══════════════════════════════════════════════════════════════════════════
 * أثبتت المراجعةُ الثانية (TS-2 · TS-3) بالكسر أن رجوعاً إلى عيوبٍ أصلحها v17.32 يمرّ والسلسلةُ خضراء، لأن
 * ما كان يحرسها مراسٍ نصّيّةٌ على أجزاءٍ لا تتغيّر بها:
 *   · رفضُ القاعدة لنبذةٍ فيها ادّعاءٌ سعريّ يُقال «تحقّق من اتصالك» (الشرطُ معكوساً) فيُعاد الحفظُ بلا نهاية.
 *   · فشلُ الدخول في الواجهة الإنجليزيّة يُقال بالعربيّة (`message` مكان `messageEn`).
 *   · تاجرٌ رقمُ تواصله مستقلّ يغيّر جوّالَه فيُقال له إن رقمَ متجره تغيّر.
 *   · حفظُ رقم التواصل لا يصل صفحةَ المتجر المفتوحة حتى التحديث (المرآةُ محذوفة).
 *   · صفٌّ يصل أثناء الكتابة يدهس ما يُكتب، أو يبقى الحقلُ فارغاً بعد التحديث فيصير «حفظ» محواً.
 * وأثبتت الثالثةُ (RUL-1 · STA-1) أن ردودَ GoTrue الخامّة («Email not confirmed» · «{}» · «Load failed») كانت تصل
 * العربيَّ كما هي، وأن ما يُكتب في حقل حسابٍ يبقى فيه حين يحلّ محلَّه حسابٌ آخر.
 * فخرج القرارُ من الشاشات إلى وحداتٍ صغيرةٍ تُشغَّل هنا كما تُشحن (مترجمةً بـ`transpileModule`):
 *   ① `loginErrorText` على أخطاءٍ **حقيقيّة**، بالمسار الذي يسلكه `Register.tsx`: `authService.signInWithPassword` نفسُه
 *      ثمّ supabase-js نفسُها (auth-js · functions-js) أمام خادمٍ مزيّفٍ يردّ بردود GoTrue المسجَّلة — بترويسة الإصدار
 *      وبدونها (المتصفّحُ لا يُريها إلّا بإذن CORS، فقد يضيع رمزُ الخطأ) وبرمزها وحده (نصُّها ليس عقداً) — وبانقطاع
 *      الشبكة وبوّابةٍ لا تستجيب وردودِ `phone-login`. فالخطأُ المقروء هو ما تصنعه المكتبةُ (`handleError` ·
 *      `AuthRetryableFetchError`) و`fail()`. ولكلّ قاعدةٍ من قواعد النصّ كسرةٌ تُسقطها هي (لا «النصّ» وحده).
 *   ② `storeCardFailText` — فشلُ حفظ النبذة والعنوان (`StoreDetails.tsx`).
 *   ③ مرآةُ رقم التواصل في `updateProfile` (`profileWrites.ts`) — موضعٌ واحدٌ لأربعة نماذج: كانت ثلاثةٌ تعكسه
 *      بأيديها و«أكمل بياناتك» لا يعكسه. (و`phoneChangePatch().storeToo` في ㉑ من `test-profile-writes.js`.)
 *   ④ `useStoredField` — حقلُ رقم التواصل في «حسابي»، ولصاحبه (`owner`): ما كتبه حسابٌ لا يرثه حسابٌ حلّ محلَّه.
 *   ⑤ ونداءُ الشاشات لها بنصّه الكامل (بلا تعليقات)، وما أُزيل منها غائب — مراسٍ احتياطيّةٌ لما لا يُشغَّل هنا.
 *   ⑥ `useStoreTaxFields` — حقلا الضريبة في محرّر المتجر (خرجا من `StoreDetails.tsx` حين تجاوز سقفَ الطول).
 * ولكلٍّ كسرةٌ تُحقن في المصدر الحقيقيّ (والمرساةُ فريدةٌ والحقنُ واقعٌ، أو يتوقّف الفحص)، ويُعاد معها كلُّ فحصٍ
 * يُحمِّل الملفَّ المكسور — فيُطبع ما سقط، ويجب أن يسقط المقصودُ **وحده** ولسببه.
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { createClient } = require('@supabase/supabase-js');
const { ROOT, ts, settle, same, makeServer, load, mount } = require('./lib/profileHarness');
const FX = require('./fixtures/gotrue-account-responses.json');

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };
let stage = 'البدء';
process.on('beforeExit', () => {
    console.log(`  ✗ تعلّق عند «${stage}»: وعدٌ لم يُحسم — والتعلّقُ فشلٌ لا نجاح`);
    process.exit(1);
});
const attempt = async (label, fn, mutations) => {
    stage = label;
    try { return await fn(mutations); } catch (e) { return { error: String(e && e.message || e) }; }
};
const ARABIC = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;
const ACC = 'src/utils/accountEdit.ts';
const AUTH = 'src/services/authService.ts';
const HOOK = 'src/hooks/useStoredField.ts';
const PWS = 'src/context/profileWrites.ts';
const TAX = 'src/hooks/useStoreTaxFields.ts';
const units = (m) => load(makeServer(), m, { extra: [ACC, HOOK] });

/* ═════════════════════════ ① نصُّ فشل الدخول ═════════════════════════ */
const TOKEN = 'POST /auth/v1/token';
const PHONE = 'POST /functions/v1/phone-login';
/**
 * `accountEdit.ts` و`authService.ts` كما يُشحنان (مع الكسرات)، و`authService` على عميل supabase-js حقيقيّ طلباتُه إلى
 * خادمٍ مزيّف. والبدائلُ أربعةٌ لا يمسّها مسارُ الدخول إلّا `awaitPendingLogout` (لا خروجَ معلّقاً هنا): عميلُ الإنتاج
 * (يُستبدل بالحقيقيّ المزيَّفِ خادمُه) · بوّابةُ الخروج · الإعداد · التخزين. وأيُّ وحدةٍ غيرُها تُطلب تُوقف الفحص.
 */
const loadLogin = (m = {}) => {
    let reply = () => { throw new TypeError('لا ردّ'); };
    const hits = [];
    const client = createClient('https://api.test.invalid', 'anon-key-for-tests', {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: { fetch: async (input, init = {}) => {
            const route = `${String(init.method || 'GET').toUpperCase()} ${new URL(typeof input === 'string' ? input : input.url).pathname}`;
            hits.push(route);
            return reply(route);
        } },
    });
    const stubs = {
        'src/services/supabaseClient': { supabase: client, storedTokens: () => null, revokeSessions: async () => {},
            takeImpersonationBackup: () => null, hasStoredSession: () => false },
        'src/services/authGate': { markLogoutStarted() {}, awaitPendingLogout: async () => {} },
        'src/config': { CONFIG: {} },
        'src/utils/safeStorage': { lsRemove() {}, lsKeys: () => [] },
    };
    const cache = new Map();
    const used = new Set();
    const loadFile = (rel) => {
        if (cache.has(rel)) return cache.get(rel).exports;
        let code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        for (const { anchor, to } of m[rel] || []) {
            if (code.split(anchor).length - 1 !== 1) throw new Error(`مرساةُ الكسرة غائبةٌ أو غيرُ فريدة في ${rel} — الكسرةُ غيرُ موثوقة`);
            code = code.replace(anchor, () => to);
            used.add(rel + '\0' + anchor);
        }
        const js = ts.transpileModule(code, {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true },
        }).outputText;
        const mod = { exports: {} };
        cache.set(rel, mod);
        const req = (id) => {
            if (!id.startsWith('.')) return Module.createRequire(path.join(ROOT, rel))(id);
            const dep = path.posix.join(path.posix.dirname(rel), id);
            if (stubs[dep]) return stubs[dep];
            for (const ext of ['.ts', '.tsx']) if (fs.existsSync(path.join(ROOT, dep + ext))) return loadFile(dep + ext);
            throw new Error(`وحدةٌ بلا بديلٍ في مسار الدخول: ${dep}`);
        };
        new Function('module', 'exports', 'require', js)(mod, mod.exports, req);
        return mod.exports;
    };
    const A = loadFile(ACC);
    const S = loadFile(AUTH).authService;
    if (used.size !== Object.values(m).flat().length) throw new Error('كسرةٌ لم تُحقن — الفحصُ غيرُ موثوق');
    return { A, S, hits, on: (fn) => { reply = fn; hits.length = 0; } };
};

const answer = (status, body, headers = {}) => () =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const gateway = (status) => () =>
    new Response(`<html><body><h1>${status}</h1></body></html>`, { status, headers: { 'content-type': 'text/html' } });
const unplugged = (message) => () => { throw new TypeError(message); };

/** العقدُ: ما يُقال لكلّ سببٍ بلغتين — بلا نصّ الخادم الخامّ. */
const PREFIX = ['⚠️ خطأ في الدخول: ', '⚠️ Login Error: '];
const said = (p) => [PREFIX[0] + p[0], PREFIX[1] + p[1]];
const LOGIN = {
    creds: ['كلمة المرور أو البريد/الجوال غير صحيح، يرجى المحاولة مرة أخرى.', 'Wrong password or email/phone — please try again.'],
    unconfirmed: ['لم يُؤكَّد بريدك بعد — افتح رسالة التأكيد التي أرسلناها إلى بريدك واضغط «تأكيد البريد»، ثمّ ادخل.',
        'Your email is not confirmed yet — open the confirmation email we sent you and tap «Confirm email», then sign in.'],
    banned: ['هذا الحساب موقوف، فلا يمكن الدخول به.', 'This account is suspended, so it cannot sign in.'],
    busy: ['محاولات كثيرة — أعد المحاولة بعد قليل.', 'Too many attempts — try again shortly.'],
    down: ['خدمةُ الدخول لا تستجيب الآن. أعد المحاولة بعد قليل.', 'The sign-in service is not responding right now. Try again shortly.'],
    offline: ['لا اتصال بتاكي. تحقّق من اتصالك وأعد المحاولة.', 'No connection to TAKI. Check your connection and try again.'],
    other: ['تعذّر تسجيل الدخول الآن — أعد المحاولة بعد قليل.', 'Could not sign in right now — please try again shortly.'],
};
/** ونصوصُ الدخول بالجوّال كما يكتبها `fail(ar, en)` في `authService.ts` — تُعرض كما هي بعد البادئة. */
const HINT = ['وإن تعذّر الدخولُ بالجوّال فادخل ببريدك الإلكتروني.', "If phone sign-in doesn't work, sign in with your email."];
// نصّا حدِّ المحاولات من القاعدة (`taki_rate_check` في `find_email_by_phone`) — أحدُهما يذكر البريدَ فلا يُكرَّر السطر.
const RATE_AR = '⏳ محاولات كثيرة — أعد المحاولة بعد قليل.';
const RATE_NUMBER_AR = '⏳ محاولات كثيرة على هذا الرقم — أعد المحاولة بعد قليل، أو ادخل ببريدك الإلكتروني.';
const PHONE_TEXT = {
    denied: ['كلمة المرور أو رقم الجوال غير صحيح، حاول مرة أخرى. ' + HINT[0], 'Wrong password or phone number — please try again. ' + HINT[1]],
    rate: [RATE_AR + ' ' + HINT[0], 'Too many attempts — please try again shortly. ' + HINT[1]],
    rateNumber: [RATE_NUMBER_AR, 'Too many attempts — please try again shortly. ' + HINT[1]],
    captcha: ['تعذّر التحقّق من أنك لست روبوتاً. أعد المحاولة.', "We couldn't confirm you're not a robot. Please try again."],
    unavailable: ['خدمةُ الدخول غير متاحة الآن. حاول بعد دقيقة.', 'The sign-in service is unavailable right now. Try again in a minute.'],
    generic: ['تعذّر الدخول الآن. تأكّد من اتصالك وأعد المحاولة بعد قليل.', "Couldn't sign you in right now. Check your connection and try again shortly."],
    session: ['تم التحقّق لكن تعذّر حفظ الجلسة على هذا المتصفّح. جرّب نافذةً عادية (لا خفيّة) أو متصفّحاً آخر.',
        'You were verified, but this browser could not save the session. Try a normal (non-private) window or another browser.'],
};

/** ما يُنتظر لكلّ ردٍّ مسجَّل. وردٌّ يُضاف إلى الملفّ بلا سطرٍ هنا يُسقط ① (لا يمرّ ما لم يُقرَّر له نصّ). */
const GOTRUE_KIND = {
    invalid_credentials: 'creds', email_not_confirmed: 'unconfirmed', user_banned: 'banned', over_request_rate_limit: 'busy',
    captcha_failed_no_token: 'captcha',
    // ردودُ `PUT /user` (تعديلُ الحساب) لا يُرجعها الدخول، وتمرّ هنا لأن ما لا يُعرف لا يجوز أن يصل نصُّه.
    over_email_send_rate_limit: 'busy', email_exists: 'other', same_password: 'other',
    weak_password_characters: 'other', weak_password_length_and_characters: 'other',
};
const UNMAPPED = [...Object.keys(FX.responses).filter((n) => !GOTRUE_KIND[n]), ...Object.keys(GOTRUE_KIND).filter((n) => !FX.responses[n])];
// GoTrue نفسُه حين تتعذّر قاعدتُه (`token.go`: `NewInternalServerError("Database error querying schema")` ⇒ ٥٠٠ برمز
// `unexpected_failure`، بصيغة `HTTPErrorResponse20240101` في `errors.go`).
const DB_DOWN = { code: 'unexpected_failure', message: 'Database error querying schema' };
const CASES = [];
for (const [name, r] of Object.entries(FX.responses)) {
    const signIn = /^POST \/token/.test(r.request);
    for (const hidden of [false, true]) {
        CASES.push({ id: name + (hidden ? '~' : ''), kind: GOTRUE_KIND[name], via: 'email', route: TOKEN,
            // `~` = بلا ترويسة الإصدار: يجب أن يضيع رمزُ ردّ الدخول فعلاً، وإلّا فالحالةُ لا تختبر القراءةَ بالنصّ. ويُفحص
            // في ردود الدخول وحدها: auth-js يستعيد `weak_password` من شكل الجسم بلا ترويسة (قِيس)، و`loginErrorText` لا يقرؤه.
            ...(signIn ? { code: hidden ? undefined : r.body.code } : {}),
            reply: answer(r.status, r.body, hidden ? {} : { 'x-supabase-api-version': r.apiVersion }) });
    }
    // `#` = الرمزُ وحده: نصُّ GoTrue ليس عقداً (الرمزُ هو العقد)، فردُّ دخولٍ بنصٍّ آخر يُقرأ برمزه — وإلّا فقراءةُ الرمز
    // لا يحرسها شيء (ما سُجّل يطابق النصَّ دائماً).
    if (signIn) {
        CASES.push({ id: name + '#', kind: GOTRUE_KIND[name], via: 'email', route: TOKEN, code: r.body.code,
            reply: answer(r.status, { ...r.body, message: 'Reworded by a newer GoTrue release' }, { 'x-supabase-api-version': r.apiVersion }) });
    }
}
for (const hidden of [false, true]) {
    CASES.push({ id: 'db_error' + (hidden ? '~' : ''), kind: 'down', via: 'email', route: TOKEN, code: hidden ? undefined : DB_DOWN.code,
        reply: answer(500, DB_DOWN, hidden ? {} : { 'x-supabase-api-version': '2024-01-01' }) });
}
// بوّابةٌ أمام GoTrue لا تستجيب: auth-js يرمي `AuthRetryableFetchError('{}', status)` — و٥٠٠ بجسمٍ غيرِ JSON «مجهول».
for (const s of [502, 503, 504]) CASES.push({ id: 'gw' + s, kind: 'down', via: 'email', route: TOKEN, reply: gateway(s) });
CASES.push({ id: 'gw500', kind: 'other', via: 'email', route: TOKEN, reply: gateway(500) });
// انقطاعُ `fetch` بنصّ كلّ متصفّح: كروم · سفاري · فايرفوكس · وسفاري القديم (لا يُعرف إلّا باسم الخطأ).
for (const [id, msg] of [['net-chrome', 'Failed to fetch'], ['net-safari', 'Load failed'],
    ['net-firefox', 'NetworkError when attempting to fetch resource.'], ['net-webkit', 'The Internet connection appears to be offline.']]) {
    CASES.push({ id, kind: 'offline', via: 'email', route: TOKEN, reply: unplugged(msg) });
}
// الدخولُ بالجوّال: ردودُ `phone-login` (supabase/functions/phone-login/index.ts) كما تكتبها.
const phoneCase = (id, pair, reply) => CASES.push({ id: 'phone-' + id, pair, via: 'phone', route: PHONE, reply });
phoneCase('denied', PHONE_TEXT.denied, answer(400, { ok: false, error: 'invalid_credentials' }));
phoneCase('rate', PHONE_TEXT.rate, answer(429, { ok: false, error: 'rate_limited', message: RATE_AR }));
phoneCase('rate-number', PHONE_TEXT.rateNumber, answer(429, { ok: false, error: 'rate_limited', message: RATE_NUMBER_AR }));
phoneCase('captcha', PHONE_TEXT.captcha,
    answer(400, { ok: false, error: 'captcha_failed', message: 'captcha protection: request disallowed (no captcha_token found)' }));
phoneCase('unavailable', PHONE_TEXT.unavailable, answer(503, { ok: false, error: 'auth_unavailable' }));
phoneCase('unreachable', PHONE_TEXT.generic, answer(503, { ok: false, error: 'auth_unreachable' }));
phoneCase('gate', PHONE_TEXT.generic, answer(503, { ok: false, error: 'gate_failed' }));
phoneCase('gateway', PHONE_TEXT.generic, gateway(502));
phoneCase('offline', PHONE_TEXT.generic, unplugged('Load failed'));
// جلسةٌ صحيحةُ الشكل يتعذّر تثبيتُها في المتصفّح (`setSession` يرفضها) — الرمزُ أُنفق فلا ارتداد.
phoneCase('session', PHONE_TEXT.session, (route) => (route === PHONE
    ? answer(200, { ok: true, session: { access_token: 'not.a.jwt', refresh_token: 'refresh-test' } })
    : answer(500, DB_DOWN))());
// وقيمٌ خامّة: نصٌّ عاديّ لا يُعاد كما هو · انقطاعُ fetch خامّاً (بنصّه وحده يُعرف) · ولا شيء.
for (const [id, value, kind] of [['text', 'انتهت المهلة', 'other'], ['fetch-raw', new TypeError('Failed to fetch'), 'offline'],
    ['null', null, 'other'], ['undefined', undefined, 'other'], ['empty', {}, 'other']]) CASES.push({ id, kind, value });
const CASE = Object.fromEntries(CASES.map((c) => [c.id, c]));
const PHONE_IDS = CASES.filter((c) => c.via === 'phone').map((c) => c.id);
/** حالاتُ ردٍّ مسجَّلٍ كلُّها: بالترويسة · وبدونها (`~`) · وبالرمز وحده (`#`، لردود الدخول). */
const of = (...names) => CASES.filter((c) => names.some((n) => [n, n + '~', n + '#'].includes(c.id))).map((c) => c.id);

const loginCases = async (m, cases = CASES) => {
    const env = loadLogin(m);
    const rows = [];
    const { error: logError, warn: logWarn } = console;
    for (const c of cases) {
        stage = `① ${c.id}`;
        if ('value' in c) {
            const leak = typeof c.value === 'string' ? c.value : String((c.value && c.value.message) || '');
            rows.push({ id: c.id, got: env.A.loginErrorText(c.value), leak });
            continue;
        }
        env.on(c.reply);
        console.error = console.warn = () => {};   // auth-js يطبع انقطاعَ الشبكة (`_handleRequest`) — ضجيجٌ لا نتيجة
        let res = null, threw = null;
        try {
            res = await env.S.signInWithPassword(c.via === 'phone' ? '0501234567' : 'buyer@test.invalid', 'secret-test-1', c.via, 'captcha-test');
        } catch (e) { threw = 'رمى: ' + String((e && e.message) || e); } finally { console.error = logError; console.warn = logWarn; }
        const err = res && res.error;
        rows.push({ id: c.id, got: env.A.loginErrorText(err), hit: env.hits[0] || null, code: err ? err.code : undefined,
            leak: err && !err.messageEn ? String(err.message || '') : '', threw: threw || (err ? null : 'بلا خطأ') });
    }
    return { rows, captcha: env.A.CAPTCHA_UNFINISHED_TEXT };
};
/** ما يخالف العقدَ في كلّ حالة: النصُّ بعينه · والعربيّةُ بلا لاتينيّ · والإنجليزيّةُ بلا عربيّ · بلا «{}» ولا نصّ الخادم · وبالبادئة.
 *  ولكلّ مخالفةٍ اسمٌ تُطابقه الكسراتُ (`need`): كسرةٌ تُثبت قاعدةً يجب أن يكون سقوطُها **بها** لا بالنصّ وحده. */
const WHY = { text: 'النصّ', latin: 'العربيّةُ بلاتينيّ', arabic: 'الإنجليزيّةُ بعربيّ', braces: '«{}»', prefix: 'بلا بادئة',
    leak: 'نصُّ الخادم', code: 'رمزُ الخطأ', route: 'لم يبلغ', none: 'بلا توقّع' };
const loginBad = (o) => {
    if (!o || !Array.isArray(o.rows)) return [{ id: '—', bad: [String((o && o.error) || 'لا نتيجة')] }];
    const out = [];
    for (const r of o.rows) {
        const c = CASE[r.id];
        const pair = c.kind ? LOGIN[c.kind] : c.pair;
        const want = c.kind === 'captcha' ? o.captcha : pair ? said(pair) : null;
        const [ar, en] = Array.isArray(r.got) && r.got.length === 2 ? r.got.map(String) : ['', ''];
        const bad = [];
        if (!want) bad.push(`${WHY.none} («${c.kind}»)`);
        if (r.threw) bad.push(r.threw);
        if (c.route && r.hit !== c.route) bad.push(`${WHY.route} ${c.route} (بلغ ${r.hit})`);
        if ('code' in c && r.code !== c.code) bad.push(`${WHY.code} «${r.code}» لا «${c.code}»`);
        if (!same(r.got, want)) bad.push(WHY.text);
        if (!ARABIC.test(ar) || LATIN.test(ar.replace(/\S+@\S+/g, ''))) bad.push(WHY.latin);
        if (ARABIC.test(en)) bad.push(WHY.arabic);
        if ((ar + en).includes('{}')) bad.push(WHY.braces);
        if (!same(r.got, o.captcha) && !(ar.startsWith(PREFIX[0]) && en.startsWith(PREFIX[1]))) bad.push(WHY.prefix);
        if (r.leak && r.leak.length > 2 && (ar.includes(r.leak) || en.includes(r.leak))) bad.push(WHY.leak);
        if (bad.length) out.push({ id: r.id, bad, got: r.got });
    }
    return out;
};
const loginOk = (o) => !!o && Array.isArray(o.rows) && o.rows.length === CASES.length && UNMAPPED.length === 0 && loginBad(o).length === 0;

/* ═════════════════════════ ② فشلُ حفظ النبذة والعنوان ═════════════════════════ */
const cardTexts = async (m) => {
    const { X } = units(m);
    const f = X[ACC].storeCardFailText;
    const claim = { code: 'P0001', message: 'price claim', details: null, hint: 'PRICE_CLAIM_NOT_ALLOWED' };
    return {
        claimAr: f(claim, false), claimEn: f(claim, true),
        otherAr: f({ code: '42501', message: 'permission denied', hint: null }, false),
        otherEn: f({ code: '42501', message: 'permission denied', hint: null }, true),
        thrown: f(new TypeError('Failed to fetch'), false),
        ok: f(null, false),
    };
};
const loadPriceClaim = () => load(makeServer(), {}, { extra: ['src/utils/priceClaim.ts'] }).X['src/utils/priceClaim.ts'];
const CONN_AR = 'تعذّر حفظ النبذة والعنوان — تحقّق من اتصالك وأعد المحاولة.';
const CONN_EN = 'Could not save the blurb and address — check your connection and try again.';
const cardOk = (o, pc) => o.claimAr === pc.priceClaimMessage('نبذة المتجر', true) && o.claimEn === pc.priceClaimMessage('the store bio', false)
    && o.otherAr === CONN_AR && o.otherEn === CONN_EN && o.thrown === CONN_AR && o.ok === null && !ARABIC.test(o.claimEn);

/* ═════════════════════════ ③ مرآةُ رقم التواصل ═════════════════════════ */
// كلُّ ما يكتب رقمَ التواصل يمرّ بـ`updateProfile`، والمرآةُ تُنادى بعد أن تقول القاعدةُ نعم — ومعها صفُّ
// الخادم لحظتَها، فمرآةٌ قبل الكتابة تُرى بالرقم القديم.
const SELLER = { id: 'seller', name: 'تاجر', userType: 'seller', phone: '0500000002', contactPhone: '0500000002' };
const mirrorFlow = async (m) => {
    const srv = makeServer();
    srv.session = 'seller';
    const env = load(srv, m);
    env.setMem({ ...SELLER });
    const calls = [];
    const { app, W } = mount(env, { ...SELLER }, { mirror: (uid, c) => calls.push([uid, c, srv.rows[uid].contact_phone]) });
    const out = {};
    await W.updateProfile({ contactPhone: '0511111111' });
    out.write = calls.splice(0);
    await W.updateProfile({ contactPhone: '' });
    out.erase = calls.splice(0);
    await W.updateProfile({ name: 'تاجرٌ آخر' });
    out.nameOnly = calls.splice(0);
    await W.updateProfile({ phone: '0533333333', contactPhone: '0533333333' });
    out.phoneChange = calls.splice(0);
    srv.next.push({ on: 'update', kind: 'offline' });
    try { await W.updateProfile({ contactPhone: '0544444444' }); out.offlineThrew = null; } catch (e) { out.offlineThrew = (e && e.reason) || String(e); }
    out.offline = calls.splice(0);
    // كتابةٌ في الطريق ثمّ يتبدّل الحساب: المرآةُ لمتجر من كتب (صفُّه هو الذي تغيّر)، لا للحساب اللاحق.
    srv.hold = true;
    const p = W.updateProfile({ contactPhone: '0555555555' });
    await settle();
    srv.session = 'viewer';
    app.switchTo({ id: 'viewer', name: 'مشترٍ', userType: 'buyer', phone: '0500000001', contactPhone: '0500000001' });
    srv.hold = false; srv.release();
    try { await p; out.switchThrew = null; } catch (e) { out.switchThrew = (e && e.reason) || String(e); }
    await settle();
    out.switched = calls.splice(0);
    out.ui = app.user.contactPhone;
    return out;
};
const mirrorOk = (o) => same(o.write, [['seller', '0511111111', '0511111111']])
    && same(o.erase, [['seller', '', '']])
    && same(o.nameOnly, [])
    && same(o.phoneChange, [['seller', '0533333333', '0533333333']])
    && o.offlineThrew === 'offline' && same(o.offline, [])
    && o.switchThrew === null && same(o.switched, [['seller', '0555555555', '0555555555']]);

/* ═════════════════════════ ④ حقلُ التواصل ═════════════════════════ */
const fieldFlow = async (m) => {
    const env = units(m);
    const { useStoredField } = env.X[HOOK];
    let stored = '';
    let f;
    const draw = () => { f = env.R.render(() => useStoredField(stored)); return f[0]; };
    const out = {};
    out.first = draw();
    stored = '0500000001'; draw();                 // الحسابُ يصل بعد الرسم الأوّل (الأثرُ يكتب الحالة)
    out.arrived = draw();
    f[1]('0511');                                  // صاحبُه يكتب…
    stored = '0500000002'; draw();                 // …وصفٌّ يصل أثناء الكتابة
    out.typing = draw();
    f[2]('0599999999');                            // حُفظ
    out.saved = draw();
    stored = '0598888888'; draw();                 // تغيّر من جهازٍ آخر بعد الحفظ
    out.afterSave = draw();
    // v17.32 (STA-1) — وصاحبُ الحقل (`owner`، و«حسابي» يمرّر `user?.id`): حسابٌ يحلّ محلَّ آخر والحقلُ مفتوح (تبويبٌ آخر
    // خرج ودخل) لا يرث ما كتبه الأوّل — ولو تساوى المحفوظان (كلاهما بلا رقم تواصل)، وإلّا كتب «حفظ» رقمَ الأوّل في حساب الثاني.
    const own = units(m);
    let kept = '', who = 'A';
    let g;
    const drawOwn = () => { g = own.R.render(() => own.X[HOOK].useStoredField(kept, who)); return g[0]; };
    const o2 = {};
    drawOwn();
    g[1]('0511');                                  // «أ» يكتب في حقلٍ فارغ…
    o2.typed = drawOwn();
    who = 'B'; drawOwn();                          // …ويحلّ «ب» محلَّه، بلا رقم تواصلٍ هو الآخر
    o2.switched = drawOwn();
    g[1]('0522');                                  // «ب» يكتب…
    kept = '0533333333'; drawOwn();                // …وصفُّه يصل أثناء الكتابة: صاحبُه هو، فما يكتبه باقٍ
    o2.sameOwner = drawOwn();
    who = 'A'; kept = '0544444444'; drawOwn();     // ويعود «أ» برقمه
    o2.back = drawOwn();
    // v17.32 (SEG32-3) — حفظٌ يعود لصاحبه يُعيد الحقلَ تابعاً بما حُفظ؛ وحفظٌ لـ«أ» يعود بعد أن حلّ «ب» محلَّه لا يمسّ
    // حقلَ «ب» ويقول ذلك (`false`) — فلا يُقال «حُفظ» على شاشته، ولا يصير رقمُ «أ» محفوظاً يكتبه حفظُ «ب» التالي.
    g[1]('0566');
    o2.ownSave = { ok: g[2]('0566', 'A'), value: drawOwn() };
    g[1]('0567');                                  // «أ» يكتب ثانيةً ويحفظ…
    who = 'B'; kept = '0577777777'; drawOwn();     // …ويحلّ «ب» محلَّه قبل أن يعود الحفظ
    o2.lateSave = { ok: g[2]('0567', 'A'), value: drawOwn() };
    kept = '0588888888'; drawOwn();                // والحقلُ ما زال تابعاً لمحفوظ «ب»
    o2.lateFollow = drawOwn();
    out.owner = o2;
    return out;
};
const fieldOk = (o) => o.first === '' && o.arrived === '0500000001' && o.typing === '0511'
    && o.saved === '0599999999' && o.afterSave === '0598888888'
    && same(o.owner, { typed: '0511', switched: '', sameOwner: '0522', back: '0544444444',
        ownSave: { ok: true, value: '0566' }, lateSave: { ok: false, value: '0577777777' }, lateFollow: '0588888888' });

/* ═════════════════════════ ⑤ نداءُ الشاشات ═════════════════════════ */
// مراسٍ احتياطيّةٌ لما لا يُشغَّل هنا (الشاشاتُ نفسُها)، بلا تعليقات (النمطُ الآمن على `accept="image/*"` — CLAUDE.md v16.30).
// والمرساةُ نصٌّ، أو قائمةُ نصوصٍ يجب أن تَرِد بترتيبها (ما يُفحص قبل ما يُكتب).
const strip = (text) => text
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/[ \t]+\/\/[^\n'"`]*$/gm, '');
const raw = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const stripped = new Map();
const src = (file) => { if (!stripped.has(file)) stripped.set(file, strip(raw(file))); return stripped.get(file); };
const REG = 'src/pages/Register.tsx';
const SD = 'src/pages/StoreDetails.tsx';
const PRO = 'src/pages/Profile.tsx';
const ASC = 'src/components/AccountSettingsCard.tsx';
const APP = 'src/context/AppContext.tsx';
const NAME_CHECK = "                if (userType === 'seller') {\n"
    + "                    const { data: nameProblem } = await withTimeout(supabase.rpc('taki_check_store_name', { p_name: shopName.trim() }), 8000);\n"
    + "                    if (typeof nameProblem === 'string' && nameProblem) {\n"
    + '                        setLoading(false);\n'
    + '                        await customAlert(new ProfileWriteError(storeNameProblemReason(nameProblem)).message);\n'
    + '                        return;\n'
    + '                    }\n'
    + '                }\n';
const ERASE_SD = "            if (phone.kind === 'erase' && !(await customConfirm(contactEraseConfirm(platformSettings)[isRTL ? 0 : 1]))) return;\n";
const VALID_PRO = "                                            if (!valid) { await customAlert('⚠️ ' + CONTACT_INVALID_TEXT[isRTL ? 0 : 1]); return; }\n";
const OWNER_PRO = "                                            const owner = user?.id ?? '';\n";
const ERASE_PRO = "                                            if (kind === 'erase' && !(await customConfirm(contactEraseConfirm(platformSettings)[isRTL ? 0 : 1]))) return;\n";
const SCREENS = [
    /* 0 */ [REG, '                renewCaptcha();\n\n                await customAlert(t(...loginErrorText(error)));\n            } else if (!result?.data?.user) {',
        'فشلُ الدخول يُقال بنصّ `loginErrorText` بلغة الواجهة (①)'],
    /* 1 */ [REG, [NAME_CHECK + '            } catch (e) {', 'await authService.signUpWithEmail('],
        'اسمُ المتجر يُفحص على الخادم (`taki_check_store_name`) داخل الفحص المسبق قبل إنشاء الحساب، ورفضُه يُقال بسببه (DB-1)'],
    /* 2 */ [SD, 'const bioClaim = editBio !== editBioBase.current\n            && priceClaimGuard([{ label: STORE_BIO_LABEL[isRTL ? 0 : 1], value: editBio }], isRTL);\n'
        + '        if (bioClaim) { customAlert(bioClaim); return; }',
    'النبذةُ تُفحص قبل الإرسال باسم حقلها — إن غيّرها التاجرُ عمّا فُتح عليه المحرّر وحده (SCR-4)'],
    /* 3 */ [SD, "const phone = contactEdit(editPhoneBase.current, editPhone);\n        if (!phone.valid) { customAlert('⚠️ ' + CONTACT_INVALID_TEXT[isRTL ? 0 : 1]); return; }",
        'ورقمُ تواصلٍ غيرُ صالحٍ يُرفض بسببه قبل أيّ كتابة (SCR-3)'],
    /* 4 */ [SD, [ERASE_SD, 'await saveStoreVat('], 'ومحوُه يُسأل عنه بنصّ «حسابي» قبل أوّل كتابة (SCR-2)'],
    /* 5 */ [SD, 'await updateProfile({ contactPhone: phone.next }, id);\n                    if (live()) editPhoneBase.current = phone.next;',
        'ويُكتب بـ`updateProfile` لصاحب الصفحة وحده (ومعه المرآة)، وأساسُه لجلسة المحرّر (STA-1 · SCR-1)'],
    /* 6 */ [SD, "if (!live()) throw new ProfileWriteError('account_changed');\n"
        + "                    const { data, error } = await withTimeout(Promise.resolve(supabase.rpc('merchant_set_store_card', {\n"
        + "                        p_bio: cardArgs.p_bio,\n                        p_address: cardArgs.p_address,\n                    })), PROFILE_WRITE_TIMEOUT_MS);",
    'والنبذةُ والعنوانُ لجلسة المحرّر وصاحبه، بسقفٍ زمنيّ'],
    /* 7 */ [SD, "} catch (e) { cardError = e || new Error('merchant_set_store_card threw'); }\n"
        + "                if ((cardError as { reason?: unknown } | null)?.reason === 'account_changed') halt();\n"
        + '                else {\n                    const cardFail = storeCardFailText(cardError, !isRTL);\n                    if (cardFail) failed.push(cardFail);',
    'ورفضُ القاعدة للنبذة يُقال بنصّ `storeCardFailText`، ورميُ النداء فشلٌ لا نجاح (②)'],
    /* 8 */ [SD, 'const ownerNow = (): boolean => !!id && (authService.getUser()?.id ?? user?.id) === id;\n'
        + '    const closeStoreEditor = () => { editSession.current++; setIsEditingStore(false); };\n'
        + '    useEffect(() => {\n        if (!isOwner) { editSession.current++; setIsEditingStore(false); }\n    }, [isOwner]);',
    'صاحبُ المحرّر من ذاكرة الجلسة، ويُغلَق المحرّرُ حين يتبدّل الحساب (STA-1)'],
    /* 9 */ [SD, '{isOwner && (\n                        <button disabled={profileSaving} onClick={() => {',
        'وزرُّ التعديل لصاحب الصفحة، معطَّلٌ أثناء الحفظ (SCR-1)'],
    /* 10 */ [SD, ['const openStoreEditor = () => {\n        if (savingRef.current || !ownerNow()) return;\n',
        'const handleSaveProfile = async () => {\n        if (savingRef.current || !ownerNow()) return;\n'],
    'ولا يُفتح المحرّرُ ولا يبدأ حفظٌ ثانٍ أثناء الحفظ: فتحٌ في منتصفه يبدّل جلستَه فيتوقّف بـ«تبدّل الحساب» (SCR-1)'],
    /* 11 */ [SD, "                if (!ownerNow()) {\n                    customAlert('⚠️ ' + new ProfileWriteError('account_changed').message);\n"
        + "                    return;\n                }\n                const { error } = await supabase.rpc('merchant_set_store_card', { p_avatar_url: url });",
    'والشعارُ لا يُكتب في بطاقة حسابٍ تبدّل أثناء رفعه، ويُكتب لصاحبه وإن أُغلق المحرّرُ أثناءه (STA-1 · SEG32-1)'],
    /* 12 */ [SD, "<input type=\"tel\" aria-label={isRTL ? 'جوال المتجر' : 'Store phone'} value={editPhone} onChange={e => setEditPhone(contactInput(e.target.value))}",
        'وحقلُ رقم التواصل يمرّ بـ`contactInput`: أرقامٌ لاتينيّة و«+» في أوّله وحده (SCR-3 · SEG32-5)'],
    /* 13 */ [SD, "        setEditPhone(storeContactPhone);\n        tax.load();\n        setIsEditingStore(true);\n",
        'ويقرأ حقلَي الضريبة عند كلّ فتحٍ للمحرّر (⑥)'],
    /* 14 */ [SD, '        const vatBase = tax.base.current;\n        const vatNext = tax.vat.trim();\n',
        'والحفظُ يقارن الرقمَ الضريبيّ بما فُتح عليه الحقل (⑥)'],
    /* 15 */ [ASC, ["    const sayPhoneSaved = (storeToo: boolean) => customAlert(isRTL\n        ? '✅ تم حفظ رقم الجوال' + (storeToo ? '\\n\\n📞 وصار رقمُ التواصل الظاهر للزبائن في صفحة متجرك هو الرقمَ الجديد أيضاً.' : '')\n"
        + "        : '✅ Phone saved' + (storeToo ? '\\n\\n📞 The contact number customers see on your store page is now the new number too.' : ''));\n",
        '            const { patch, storeToo } = phoneChangePatch(row, cleaned);\n            await updateProfile(patch, owner);\n            await sayPhoneSaved(storeToo);\n'],
    'تغييرُ الجوّال يُكتب لصاحب القسم، ويقول «📞» من `storeToo` وحده (SEG32-4)'],
    /* 16 */ [PRO, 'const [contactPhone, editContactPhone, contactSaved] = useStoredField(storedContact, user?.id);',
        '«حسابي»: حقلُ التواصل من `useStoredField` لصاحبه (④)'],
    /* 17 */ [PRO, 'onChange={e => editContactPhone(contactInput(e.target.value))}', 'وما يُكتب فيه كتابةُ صاحبه، بـ`contactInput` (SEG32-5)'],
    /* 18 */ [PRO, "value={isSyntheticAuthEmail(user.email) ? '—' : (user.email || '')}", 'وبريدُ تيليجرام المصطنع لا يُعرض بريداً (SCR-5)'],
    /* 19 */ [PRO, [VALID_PRO, OWNER_PRO], 'ورقمٌ غيرُ صالحٍ يُرفض بسببه قبل السؤال والكتابة (SCR-3)'],
    /* 20 */ [PRO, OWNER_PRO + ERASE_PRO, 'ومحوُه يُسأل عنه بالنصّ المشترك، وصاحبُه يُحفظ قبل السؤال (SCR-2 · STA-1)'],
    /* 21 */ [PRO, ['try { await updateProfile({ contactPhone: next }, owner); }\n'
        + "                                            catch (e: any) { await customAlert('⚠️ ' + (e?.message || (isRTL ? 'تعذّر الحفظ.' : 'Could not save.'))); return; }\n",
    '                                            if (!contactSaved(next, owner)) return;\n                                            await customAlert(next\n'],
    'والحفظُ لصاحبه، ثمّ يُعيد الحقلَ تابعاً بما حُفظ — ولا «حُفظ» على شاشة حسابٍ حلّ محلَّه (SEG32-3)'],
    /* 22 */ [APP, 'const mirrorStoreContact = useCallback((uid: string, contactPhone: string) => {\n        updateStoreProfile(uid, { contactPhone });\n    }, [updateStoreProfile]);',
        'السياقُ يعكس رقمَ التواصل في ملفّ المتجر'],
    /* 23 */ [APP, 'isAuthReady, alertRef: customAlertRef,\n        mirrorStoreContact });', 'ويمرّر المرآةَ إلى كتّاب الملفّ'],
];
const GONE = [
    [REG, 'msgEn', 'نصُّ الدخول الإنجليزيّ يُبنى في الشاشة'],
    [SD, 'bioRejected', 'رفضُ النبذة يُقرَّر في الشاشة'],
    [SD, 'updateStoreProfile(id, { contactPhone', 'مرآةٌ ثانيةٌ لرقم التواصل في محرّر المتجر'],
    [PRO, 'updateStoreProfile(', 'مرآةٌ ثانيةٌ لرقم التواصل في «حسابي»'],
    [PRO, 'contactEdited', 'حقلُ التواصل يُدار بيد الشاشة'],
    [ASC, 'updateStoreProfile(', 'مرآةٌ ثانيةٌ لرقم التواصل في بطاقة الحساب'],
    [ASC, "row.userType !== 'buyer'", '«📞» يُحسب في البطاقة'],
];
const found = (text, code) => {
    if (typeof code === 'string') return text.includes(code);
    let at = 0;
    for (const part of code) { const i = text.indexOf(part, at); if (i < 0) return false; at = i + part.length; }
    return true;
};
const screenMiss = (pick) => SCREENS.filter(([file, code]) => !found(pick(file), code)).map(([file, , why]) => file + ': ' + why);
const screenBack = (pick) => GONE.filter(([file, code]) => pick(file).includes(code)).map(([file, , why]) => file + ': ' + why);
/** رجوعٌ نصّيّ: كلُّ مقطعٍ يُستبدل فريدٌ في الملفّ، وإلّا فالرجوعُ نفسُه غيرُ موثوق (`null`). */
const sub = (...pairs) => (s) => pairs.reduce((t, [from, to]) => (t !== null && t.split(from).length === 2 ? t.replace(from, () => to) : null), s);
/** ينقل سطراً فريداً إلى ما بعد السطر الذي فيه `marker` (فريداً). */
const moveAfter = (line, marker) => (s) => {
    if (s.split(line).length !== 2) return null;
    const t = s.replace(line, '');
    if (t.split(marker).length !== 2) return null;
    const at = t.indexOf('\n', t.indexOf(marker)) + 1;
    return t.slice(0, at) + line + t.slice(at);
};
/** وإلى ما قبل `marker` (أوّلُ سطرٍ بمسافته). */
const moveBefore = (line, marker) => (s) => {
    if (s.split(line).length !== 2) return null;
    const t = s.replace(line, '');
    return t.split(marker).length === 2 ? t.replace(marker, () => line + marker) : null;
};
// رجوعٌ واقعيٌّ في كلّ نداء: [الملفّ، التعديل، المرساةُ التي يجب أن تسقط وحدها].
const REGRESS = [
    [REG, sub(['await customAlert(t(...loginErrorText(error)));', 'await customAlert(t(...[error.message, error.message]));']), 0],
    [REG, sub(['storeNameProblemReason(nameProblem)', "'store_name_invalid'"]), 1],
    [REG, moveAfter(NAME_CHECK, 'await authService.signUpWithEmail('), 1],                       // الاسمُ يُفحص بعد إنشاء الحساب
    [SD, sub(['const bioClaim = editBio !== editBioBase.current\n            && priceClaimGuard(', 'const bioClaim = priceClaimGuard(']), 2],
    [SD, sub(['value: editBio }], isRTL);', 'value: editBio }], true);']), 2],
    [SD, sub(["        if (!phone.valid) { customAlert('⚠️ ' + CONTACT_INVALID_TEXT[isRTL ? 0 : 1]); return; }\n", '']), 3],
    [SD, sub([ERASE_SD, '']), 4],
    [SD, moveBefore(ERASE_SD, "            if (phone.kind !== 'unchanged' && go()) {"), 4],                 // يُسأل بعد كتابة الرقم الضريبيّ
    [SD, sub(['await updateProfile({ contactPhone: phone.next }, id);', 'await updateProfile({ contactPhone: phone.next });']), 5],
    [SD, sub(['if (live()) editPhoneBase.current = phone.next;', 'editPhoneBase.current = phone.next;']), 5],
    [SD, sub(["                    if (!live()) throw new ProfileWriteError('account_changed');\n", '']), 6],
    [SD, sub(["await withTimeout(Promise.resolve(supabase.rpc('merchant_set_store_card', {", "await supabase.rpc('merchant_set_store_card', {"],
        ['})), PROFILE_WRITE_TIMEOUT_MS);', '});']), 6],
    [SD, sub(['if (cardFail) failed.push(cardFail);', 'if (!cardFail) failed.push(cardFail);']), 7],
    [SD, sub(["} catch (e) { cardError = e || new Error('merchant_set_store_card threw'); }", '} catch (e) { void e; }']), 7],        // رميُ النداء يُبتلع فيُعدّ نجاحاً
    [SD, sub(['(authService.getUser()?.id ?? user?.id) === id', 'user?.id === id']), 8],
    [SD, sub(['        if (!isOwner) { editSession.current++; setIsEditingStore(false); }\n', '']), 8],
    [SD, sub(['<button disabled={profileSaving} onClick={() => {', '<button onClick={() => {']), 9],
    [SD, sub(['const openStoreEditor = () => {\n        if (savingRef.current || !ownerNow()) return;',
        'const openStoreEditor = () => {\n        if (!ownerNow()) return;']), 10],                           // `?edit=1` يفتحه في منتصف الحفظ
    [SD, sub(['const handleSaveProfile = async () => {\n        if (savingRef.current || !ownerNow()) return;',
        'const handleSaveProfile = async () => {\n        if (!ownerNow()) return;']), 10],                    // حفظان متداخلان
    [SD, sub(["                if (!ownerNow()) {\n                    customAlert('⚠️ ' + new ProfileWriteError('account_changed').message);\n"
        + '                    return;\n                }\n', '']), 11],
    [SD, sub(['                if (!ownerNow()) {\n                    customAlert(', '                if (editSession.current !== session || !ownerNow()) {\n                    customAlert(']), 11],   // SEG32-1: إغلاقُ المحرّر يُضيّع الشعار
    [SD, sub(['onChange={e => setEditPhone(contactInput(e.target.value))}', 'onChange={e => setEditPhone(e.target.value)}']), 12],
    [SD, sub(['onChange={e => setEditPhone(contactInput(e.target.value))}', "onChange={e => setEditPhone(toLatinDigits(e.target.value).replace(/\\D/g, ''))}"]), 12],   // SEG32-5: «+» يُنزع
    [SD, sub(['        tax.load();\n', '']), 13],
    [SD, sub(['const vatBase = tax.base.current;', 'const vatBase = tax.vat;']), 14],
    [ASC, sub(["? '✅ تم حفظ رقم الجوال' + (storeToo ?", "? '✅ تم حفظ رقم الجوال' + (true ?"]), 15],
    [ASC, sub(['            await updateProfile(patch, owner);', '            await updateProfile(patch, user.id);']), 15],                   // SEG32-4: صاحبُ لحظة الحفظ
    [PRO, sub(['= useStoredField(storedContact, user?.id);', '= useStoredField(storedContact);']), 16],
    [PRO, sub(['= useStoredField(storedContact, user?.id);', '= useStoredField(user?.phone || storedContact, user?.id);']), 16],
    [PRO, sub(['onChange={e => editContactPhone(', 'onChange={e => contactSaved(']), 17],
    [PRO, sub(['editContactPhone(contactInput(e.target.value))', "editContactPhone(normalizeArabicNumerals(e.target.value).replace(/\\D/g, ''))"]), 17],   // SEG32-5
    [PRO, sub(["value={isSyntheticAuthEmail(user.email) ? '—' : (user.email || '')}", "value={user.email || ''}"]), 18],
    [PRO, sub([VALID_PRO, '']), 19],
    [PRO, moveAfter(VALID_PRO, "catch (e: any) { await customAlert('⚠️ ' + (e?.message || (isRTL ? 'تعذّر الحفظ.' : 'Could not save.'))); return; }"), 19],   // يُفحص بعد الكتابة                                          // يُفحص بعد الكتابة
    [PRO, sub([OWNER_PRO + ERASE_PRO, ERASE_PRO + OWNER_PRO]), 20],                                  // صاحبُه يُقرأ بعد السؤال
    [PRO, sub(['customConfirm(contactEraseConfirm(platformSettings)[isRTL ? 0 : 1])', "customConfirm(isRTL ? 'سيُحذف رقم التواصل.' : 'Remove the contact number?')"]), 20],
    [PRO, sub(['await updateProfile({ contactPhone: next }, owner);', 'await updateProfile({ contactPhone: next });']), 21],
    [PRO, sub(['                                            if (!contactSaved(next, owner)) return;\n', '']), 21],
    [PRO, sub(['if (!contactSaved(next, owner)) return;', 'contactSaved(next);']), 21],                            // SEG32-3
    [APP, sub(['updateStoreProfile(uid, { contactPhone });', 'void uid; void contactPhone;']), 22],
    [APP, sub(['alertRef: customAlertRef,\n        mirrorStoreContact });', 'alertRef: customAlertRef });']), 23],
];

/* ═════════════════════════ ⑥ حقلا الضريبة ═════════════════════════ */
// `useStoreTaxFields` كما يُشحن، بعميلٍ يُمسك كلَّ قراءةٍ حتى يقرّر الاختبارُ جوابَها وترتيبَه: ما لم يُقرأ لا يُكتب
// (`base = null`) · وجوابُ قراءةٍ سبقتها لا يكتب · والفشلُ «تعذّر» لا «فارغ» · والقراءةُ لمتجر الصفحة الحاضر.
const taxFlow = async (m) => {
    const calls = [];
    const supabase = { from: (table) => ({ select: (cols) => ({ eq: (col, v) => ({ maybeSingle: () => new Promise((resolve, reject) => {
        calls.push({ asked: [table, cols, col, v], ok: (data) => resolve({ data, error: null }), deny: (error) => resolve({ data: null, error }),
            drop: () => reject(new TypeError('Failed to fetch')) });
    }) }) }) }) };
    const env = load({ supabase, warns: [] }, m, { extra: [TAX] });
    const { useStoreTaxFields } = env.X[TAX];
    let storeId = 'seller';
    let t;
    const draw = () => { t = env.R.render(() => useStoreTaxFields(storeId)); return { vat: t.vat, cr: t.cr, state: t.state, base: t.base.current }; };
    const answerRead = async (i, how, v) => { calls[i][how](v); await settle(); return draw(); };
    const open = async () => { t.load(); await settle(); return draw(); };
    const out = {};
    out.first = draw();                                   // قبل أيّ فتح: مقفلٌ ولا أساس
    await open();                                         // فتحٌ…
    out.loading = await open();                           // …ثمّ إغلاقٌ وفتحٌ سريع
    out.asked = calls.map((c) => c.asked);
    out.ready = await answerRead(1, 'ok', { vat_number: '300000000000003', cr_number: '1010123456' });
    out.lateIgnored = await answerRead(0, 'ok', { vat_number: '399999999999993', cr_number: '7' });   // جوابُ الفتح الأوّل متأخّراً
    t.setVat('3111'); out.typed = draw();                 // يكتب ثمّ يُغلق بلا حفظ
    out.reopen = await open();
    out.dropped = await answerRead(2, 'drop');
    await open();
    out.denied = await answerRead(3, 'deny', { code: '42501', message: 'permission denied', details: null, hint: null });
    await open(); await open();
    out.noRow = await answerRead(5, 'ok', null);          // لا صفَّ بعد: فارغٌ مقروء
    out.lateDrop = await answerRead(4, 'drop');           // وانقطاعُ قراءةٍ سبقتها لا يقلب المقروء
    storeId = 'other'; draw();
    await open();
    out.otherStore = calls[6] ? calls[6].asked[3] : null;
    out.calls = calls.length;
    return out;
};
const LOCKED = { vat: '', cr: '', state: 'loading', base: null };
const READY = { vat: '300000000000003', cr: '1010123456', state: 'ready', base: '300000000000003' };
const taxOk = (o) => same(o.first, LOCKED) && same(o.loading, LOCKED)
    && same(o.asked, [['store_profiles', 'vat_number, cr_number', 'store_id', 'seller'], ['store_profiles', 'vat_number, cr_number', 'store_id', 'seller']])
    && same(o.ready, READY) && same(o.lateIgnored, READY)
    && same(o.typed, { ...READY, vat: '3111' })
    && same(o.reopen, LOCKED)
    && same(o.dropped, { ...LOCKED, state: 'failed' }) && same(o.denied, { ...LOCKED, state: 'failed' })
    && same(o.noRow, { vat: '', cr: '', state: 'ready', base: '' }) && same(o.lateDrop, o.noRow)
    && o.otherStore === 'other' && o.calls === 7;
const M_TAX_NO_SEQ = { [TAX]: [{ anchor: '                if (mine !== seq.current) return;\n', to: '' }] };
const M_TAX_BASE_KEPT = { [TAX]: [{ anchor: '        base.current = null;\n', to: '' }] };
const M_TAX_NO_CLEAR = { [TAX]: [{ anchor: "        setVat(''); setCr('');\n", to: '' }] };
const M_TAX_ERROR_EMPTY = { [TAX]: [{ anchor: "                if (error) { setState('failed'); return; }\n", to: '' }] };
const M_TAX_LATE_FAIL = { [TAX]: [{ anchor: "}, () => { if (mine === seq.current) setState('failed'); });", to: "}, () => { setState('failed'); });" }] };
const M_TAX_STALE_STORE = { [TAX]: [{ anchor: '    }, [storeId]);\n', to: '    }, []);\n' }] };

/* ═════════════════════════ الكسرات ═════════════════════════ */
// رجوعُ العيوب التي أمسكتها المراجعات، في الوحدات نفسِها. فرعٌ يُحذف من `loginErrorText` = سطرُه بعينه.
const drop = (anchor) => ({ [ACC]: [{ anchor, to: '' }] });
const M_LOGIN_UNCONFIRMED = drop("    if (code === 'email_not_confirmed' || raw.includes('email not confirmed')) return wrap(LOGIN_FAIL.unconfirmed);\n");
const M_LOGIN_BANNED = drop("    if (code === 'user_banned' || raw.includes('user is banned')) return wrap(LOGIN_FAIL.banned);\n");
const M_LOGIN_BUSY = drop('    if (status === 429 || /rate limit|too many/.test(raw)) return wrap(LOGIN_FAIL.busy);\n');
const M_LOGIN_DOWN = drop('    if (status >= 500) return wrap(LOGIN_FAIL.down);\n');
const M_LOGIN_OFFLINE = drop("    if (e.name === 'AuthRetryableFetchError' || /failed to fetch|networkerror|load failed|network request failed/.test(raw)) {\n"
    + '        return wrap(LOGIN_FAIL.offline);\n    }\n');
const M_LOGIN_CREDS = drop("    if (code === 'invalid_credentials' || raw.includes('invalid login credentials')) return wrap(LOGIN_FAIL.creds);\n");
const M_LOGIN_PASSTHROUGH = drop('    if (ar && en) return wrap([ar, en]);\n');
const M_LOGIN_CAPTCHA = drop("    if (code === 'captcha_failed' || raw.includes('captcha')) return CAPTCHA_UNFINISHED_TEXT;\n");
const M_LOGIN_EN_FROM_AR = { [ACC]: [{ anchor: 'return wrap([ar, en]);', to: 'return wrap([ar, ar]);' }] };
const M_LOGIN_CREDS_CODE_ONLY = { [ACC]: [{ anchor: "code === 'invalid_credentials' || raw.includes('invalid login credentials')", to: "code === 'invalid_credentials'" }] };
const M_LOGIN_OFFLINE_TEXT_ONLY = { [ACC]: [{ anchor: "e.name === 'AuthRetryableFetchError' || /failed", to: '/failed' }] };
const M_LOGIN_TEXT_ONLY = { [ACC]: [{ anchor: "const code = String(e.code || '');", to: "const code = '';" }] };
const M_AUTH_NO_EN = { [AUTH]: [{ anchor: '({ error: { message: ar, messageEn: en } })', to: '({ error: { message: ar } })' }] };
// والجوّالُ يُرسَل دخولاً بالبريد (النمطُ القديم `<الجوال>@taki.app`): فحصُ «بلغ مسارَه» هو ما يُثبت أن حالاتِ الجوّال تمرّ بـ`phone-login`.
const M_AUTH_PHONE_AS_EMAIL = { [AUTH]: [{ anchor: "        if (type === 'phone') {\n", to: "        if (type === 'phone' && false) {\n" }] };
// وكسراتٌ تُثبت قواعدَ النصّ نفسَها (لا فرعاً): ردُّ GoTrue الخامّ يصل · «{}» يصل · وبلا بادئة.
const M_LOGIN_CREDS_RAW = { [ACC]: [{ anchor: 'return wrap(LOGIN_FAIL.creds);', to: 'return wrap([ar, ar]);' }] };
const M_LOGIN_DOWN_RAW = { [ACC]: [{ anchor: 'if (status >= 500) return wrap(LOGIN_FAIL.down);', to: 'if (status >= 500) return wrap([ar, ar]);' }] };
const M_LOGIN_NO_PREFIX = { [ACC]: [{
    anchor: 'const wrap = (p: Pair): Pair => [`⚠️ خطأ في الدخول: ${p[0]}`, `⚠️ Login Error: ${p[1]}`];',
    to: 'const wrap = (p: Pair): Pair => [p[0], p[1]];' }] };
const M_CARD_INVERTED = { [ACC]: [{
    anchor: "    if ((error as { hint?: unknown }).hint === 'PRICE_CLAIM_NOT_ALLOWED') return",
    to: "    if ((error as { hint?: unknown }).hint !== 'PRICE_CLAIM_NOT_ALLOWED') return" }] };
const M_CARD_LANG = { [ACC]: [{
    anchor: 'return priceClaimMessage(pick(STORE_BIO_LABEL, en), !en);',
    to: 'return priceClaimMessage(pick(STORE_BIO_LABEL, en), en);' }] };
const M_NO_MIRROR = { [PWS]: [{
    anchor: "        if (typeof defined.contactPhone === 'string') mirrorStoreContact?.(uid, defined.contactPhone);\n",
    to: '' }] };
const M_MIRROR_TRUTHY = { [PWS]: [{
    anchor: "        if (typeof defined.contactPhone === 'string') mirrorStoreContact?.(uid, defined.contactPhone);\n",
    to: '        if (defined.contactPhone) mirrorStoreContact?.(uid, defined.contactPhone as string);\n' }] };
const M_MIRROR_EARLY = { [PWS]: [{
    anchor: '        await patchProfile(uid, data);\n',
    to: "        if (typeof data.contactPhone === 'string') mirrorStoreContact?.(uid, data.contactPhone);\n        await patchProfile(uid, data);\n" }, {
    anchor: "        if (typeof defined.contactPhone === 'string') mirrorStoreContact?.(uid, defined.contactPhone);\n",
    to: '' }] };
const M_MIRROR_CURRENT = { [PWS]: [{
    anchor: "        if (typeof defined.contactPhone === 'string') mirrorStoreContact?.(uid, defined.contactPhone);\n",
    to: "        if (typeof defined.contactPhone === 'string') mirrorStoreContact?.(userRef.current?.id, defined.contactPhone);\n" }] };
const M_FIELD_NO_EDIT_FLAG = { [HOOK]: [{
    anchor: '    const edit = useCallback((v: string) => { edited.current = true; setValue(v); }, []);\n',
    to: '    const edit = useCallback((v: string) => { setValue(v); }, []);\n' }] };
const M_FIELD_NO_SYNC = { [HOOK]: [{
    anchor: '        if (!edited.current) setValue(stored);\n',
    to: '' }] };
const M_FIELD_SAVED_STAYS = { [HOOK]: [{
    anchor: '        edited.current = false; setValue(v); return true;\n',
    to: '        setValue(v); return true;\n' }] };
const M_FIELD_SAVED_ANY_OWNER = { [HOOK]: [{
    anchor: '        if (forOwner !== undefined && lastOwner.current !== forOwner) return false;\n',
    to: '' }] };
const M_FIELD_NO_OWNER_RESET = { [HOOK]: [{
    anchor: '        if (lastOwner.current !== owner) { lastOwner.current = owner; edited.current = false; }\n',
    to: '' }] };
const M_FIELD_OWNER_NOT_DEP = { [HOOK]: [{ anchor: '    }, [stored, owner]);\n', to: '    }, [stored]);\n' }] };

(async () => {
    console.log('\n🧾 شاشاتُ تعديل الحساب والمتجر — بالتنفيذ');
    global.document = { documentElement: { lang: 'ar' } };
    const pc = loadPriceClaim();
    // كلُّ فحصٍ بالملفّات التي يُحمِّلها مُحمِّلُه ممّا تكسره الكسرات: كسرةٌ في أحدها تُعيد تشغيلَه.
    const FLOWS = [
        { n: '①', run: loginCases, ok: loginOk, files: [ACC, AUTH] },
        { n: '②', run: cardTexts, ok: (o) => cardOk(o, pc), files: [ACC, HOOK, PWS] },
        { n: '③', run: mirrorFlow, ok: mirrorOk, files: [PWS] },
        { n: '④', run: fieldFlow, ok: fieldOk, files: [ACC, HOOK, PWS] },
        { n: '⑥', run: taxFlow, ok: taxOk, files: [PWS, TAX] },
    ];

    const lt = await attempt('①', loginCases);
    check(`① فشلُ الدخول على ${CASES.length} خطأً حقيقيّاً (ردودُ GoTrue المسجَّلة بترويسة الإصدار وبدونها وبرمزها وحده · انقطاعُ الشبكة · بوّابةٌ لا تستجيب`
        + ' · ردودُ دالّة الجوّال · قيمٌ خامّة): لكلٍّ نصُّه بعينه، والعربيّةُ بلا لاتينيّ والإنجليزيّةُ بلا عربيّ، بلا «{}» ولا نصّ الخادم، وبالبادئة',
    loginOk(lt), JSON.stringify(UNMAPPED.length ? { بلا_توقّع: UNMAPPED } : (lt && lt.error) || loginBad(lt)));
    const ct = await attempt('②', cardTexts);
    check('② رفضُ القاعدة لنبذةٍ فيها ادّعاءٌ سعريّ يُسمّى بلغة الواجهة، وغيرُه «تحقّق من اتصالك»، والنجاحُ لا شيء',
        cardOk(ct, pc), JSON.stringify(ct));
    const mf = await attempt('③', mirrorFlow);
    check('③ مرآةُ رقم التواصل في `updateProfile`: بعد الكتابة · والمحوُ يُعكس · ولا مرآةَ لغير الرقم ولا لفشل · ولمتجر من كتب',
        mirrorOk(mf), JSON.stringify(mf));
    const ff = await attempt('④', fieldFlow);
    check('④ حقلُ التواصل: يتبع ما يصل · ولا يدهس ما يُكتب · وبعد الحفظ يتبع ثانيةً · ولا يرث حسابٌ ما كتبه حسابٌ حلّ محلَّه',
        fieldOk(ff), JSON.stringify(ff));
    check('⑤ الشاشاتُ تنادي الوحداتِ المختبَرة بنصّها، وما أُزيل منها غائب',
        screenMiss(src).length === 0 && screenBack(src).length === 0, [...screenMiss(src), ...screenBack(src)].join(' ، '));
    const tf = await attempt('⑥', taxFlow);
    check('⑥ حقلا الضريبة: مقفلان حتى يُقرآ · وجوابُ قراءةٍ سبقت لا يكتب · ويُفرَّغان عند كلّ فتح · والفشلُ «تعذّر» · ولمتجر الصفحة',
        taxOk(tf), JSON.stringify(tf));

    console.log('\n🔨 كسراتٌ مقصودة — يُعاد معها كلُّ فحصٍ يُحمِّل الملفَّ المكسور، ويجب أن يسقط المقصودُ وحده');
    const fellUnder = async (label, M) => {
        const fell = [], outs = {};
        for (const f of FLOWS) {
            const mine = Object.fromEntries(Object.entries(M).filter(([file]) => f.files.includes(file)));
            if (!Object.keys(mine).length) continue;
            outs[f.n] = await attempt(`🔨 ${label} ${f.n}`, f.run, mine);
            if (!f.ok(outs[f.n])) fell.push(f.n);
        }
        return { fell, outs };
    };
    const k = async (label, n, M, reason, why) => {
        const { fell, outs } = await fellUnder(label, M);
        const o = outs[n];
        check(`${label} ⇒ ${why} — سقط: ${fell.join(' ') || 'لا شيء'}`,
            same(fell, [n]) && !!o && !o.error && reason(o), String(JSON.stringify(o ?? null)).slice(0, 1500));
    };
    /** ① بعينه: الحالاتُ التي سقطت هي المتوقَّعةُ بالضبط، وكلٌّ منها يقول ما يقوله الرجوع (`shows`)، وسببُ سقوطها
     *  فيه القاعدةُ التي تُثبتها الكسرة (`need`: [اسمُ المخالفة، الحالات]) — لا «النصّ» وحده. */
    const kLogin = async (label, M, ids, shows, why, need = []) => {
        const { fell, outs } = await fellUnder(label, M);
        const o = outs['①'];
        const bad = o && !o.error ? loginBad(o) : [];
        const got = bad.map((r) => r.id).sort();
        const because = Object.fromEntries(bad.map((r) => [r.id, r.bad]));
        const rows = o && Array.isArray(o.rows) ? o.rows.filter((r) => got.includes(r.id)) : [];
        const missing = need.flatMap(([w, nids]) => nids.filter((id) => !(because[id] || []).some((b) => b.startsWith(w))).map((id) => `${id}: بلا «${w}»`));
        const others = CASES.map((c) => c.id).filter((id) => !got.includes(id));
        const list = got.length > 12 && others.length < got.length ? `كلُّها عدا ${others.join(' · ') || '—'}` : got.join(' · ');
        check(`${label} ⇒ ${why} — سقط: ${fell.join(' ') || 'لا شيء'} (${got.length}: ${list})`
            + (need.length ? ` — بسبب: ${need.map(([w]) => w).join(' · ')}` : ''),
            same(fell, ['①']) && same(got, [...ids].sort()) && rows.length > 0 && rows.every(shows) && missing.length === 0,
            String(JSON.stringify(o && o.error ? o : { missing, bad })).slice(0, 1500));
    };
    const shows = (kind) => (r) => same(r.got, said(LOGIN[kind]));
    await kLogin('بلا فرع «لم يُؤكَّد بريدك»', M_LOGIN_UNCONFIRMED, of('email_not_confirmed'), shows('other'),
        'يُقال لمن لم يؤكّد بريدَه «تعذّر تسجيل الدخول» ولا يعرف أن رسالةَ التأكيد تنتظره');
    await kLogin('بلا فرع «موقوف»', M_LOGIN_BANNED, of('user_banned'), shows('other'),
        'يُعيد الموقوفُ المحاولةَ بلا نهاية');
    await kLogin('بلا فرع «محاولات كثيرة»', M_LOGIN_BUSY, of('over_email_send_rate_limit', 'over_request_rate_limit'), shows('other'),
        'لا يُقال لمن تجاوز الحدَّ أن ينتظر');
    await kLogin('بلا فرع «لا يستجيب»', M_LOGIN_DOWN, [...of('db_error'), 'gw502', 'gw503', 'gw504'],
        (r) => same(r.got, said(LOGIN[r.id.startsWith('gw') ? 'offline' : 'other'])),
        'بوّابةٌ لا تستجيب تُقال «لا اتصال» فيُتّهم جهازُ المستخدم');
    await kLogin('بلا فرع «لا اتصال»', M_LOGIN_OFFLINE, ['fetch-raw', 'net-chrome', 'net-firefox', 'net-safari', 'net-webkit'], shows('other'),
        'انقطاعُ الشبكة يُقال «تعذّر» بلا سببه');
    await kLogin('بلا فرع «الكلمة خاطئة»', M_LOGIN_CREDS, of('invalid_credentials'), shows('other'),
        'كلمةٌ خاطئة تُقال «أعد المحاولة بعد قليل» فينتظر ما لا يأتي');
    await kLogin('بلا تمرير نصّ الجوّال', M_LOGIN_PASSTHROUGH, PHONE_IDS, shows('other'),
        'تضيع رسائلُ الدخول بالجوّال (ومعها «ادخل ببريدك») خلف «تعذّر»');
    await kLogin('بلا فرع التحقّق من الروبوت', M_LOGIN_CAPTCHA, of('captcha_failed_no_token'), shows('other'),
        'تحقّقٌ لم يكتمل يُقال «تعذّر» فلا يعرف أن ينتظر الودجت');
    await kLogin('الإنجليزيّةُ من `message`', M_LOGIN_EN_FROM_AR, PHONE_IDS, (r) => ARABIC.test(r.got[1]),
        'يرى صاحبُ الواجهة الإنجليزيّة نصَّ الجوّال بالعربيّة', [[WHY.arabic, PHONE_IDS]]);
    await kLogin('الكلمةُ الخاطئة برمزها وحده', M_LOGIN_CREDS_CODE_ONLY, ['invalid_credentials~'], shows('other'),
        'حين يحجب CORS ترويسةَ الإصدار يضيع الرمز — والحالةُ `~` وحدها تمسكه');
    await kLogin('الرمزُ مُهمَل', M_LOGIN_TEXT_ONLY, ['captcha_failed_no_token#', 'email_not_confirmed#', 'invalid_credentials#', 'user_banned#'], shows('other'),
        'يُقرأ الخطأُ بنصّه وحده فيضيع حين يُعاد صوغُه (و«محاولات كثيرة» باقيةٌ بحالة ٤٢٩)');
    await kLogin('«لا اتصال» بالنصّ وحده', M_LOGIN_OFFLINE_TEXT_ONLY, ['net-webkit'], shows('other'),
        'سفاري القديم («The Internet connection appears to be offline.») لا يُعرف إلّا باسم الخطأ');
    await kLogin('`authService` بلا `messageEn`', M_AUTH_NO_EN, PHONE_IDS, shows('other'),
        'تُبنى رسائلُ الجوّال بلغةٍ واحدة فتضيع — والحالاتُ تُشغّل `fail()` نفسَها لا نسخةً منها');
    await kLogin('ردُّ GoTrue الخامّ للكلمة الخاطئة', M_LOGIN_CREDS_RAW, of('invalid_credentials'),
        (r) => r.leak.length > 2 && same(r.got, [PREFIX[0] + r.leak, PREFIX[1] + r.leak]),
        'يرى العربيُّ «Invalid login credentials»', [[WHY.latin, of('invalid_credentials')], [WHY.leak, of('invalid_credentials')]]);
    await kLogin('نصُّ الخادم حين لا يستجيب', M_LOGIN_DOWN_RAW, [...of('db_error'), 'gw502', 'gw503', 'gw504'],
        (r) => same(r.got, r.id.startsWith('gw') ? [PREFIX[0] + '{}', PREFIX[1] + '{}'] : [PREFIX[0] + DB_DOWN.message, PREFIX[1] + DB_DOWN.message]),
        'يرى المستخدمُ «{}» أو «Database error querying schema»', [[WHY.braces, ['gw502', 'gw503', 'gw504']], [WHY.latin, of('db_error')]]);
    await kLogin('الجوّالُ يُرسَل كبريد', M_AUTH_PHONE_AS_EMAIL, PHONE_IDS, (r) => r.hit === TOKEN,
        'يُطلب دخولُ الجوّال من `/token` فلا تصل رسائلُ `phone-login`', [[WHY.route, PHONE_IDS]]);
    const PREFIXED = CASES.filter((c) => c.kind !== 'captcha').map((c) => c.id);
    await kLogin('بلا بادئة', M_LOGIN_NO_PREFIX, PREFIXED, (r) => !r.got[0].startsWith(PREFIX[0]) && !r.got[1].startsWith(PREFIX[1]),
        'تصل الرسالةُ بلا «⚠️ خطأ في الدخول:» فلا يُعرف أنها عن الدخول', [[WHY.prefix, PREFIXED]]);
    await k('شرطُ الادّعاء معكوساً', '②', M_CARD_INVERTED,
        (o) => o.claimAr === CONN_AR, 'يُقال للتاجر «تحقّق من اتصالك» عن نبذةٍ رفضتها القاعدة');
    await k('رسالةُ الادّعاء بلغةٍ أخرى', '②', M_CARD_LANG,
        (o) => ARABIC.test(o.claimEn), 'تصل العربيّةُ للواجهة الإنجليزيّة');
    await k('بلا مرآة', '③', M_NO_MIRROR,
        (o) => same(o.write, []), 'تبقى صفحةُ المتجر على الرقم القديم');
    await k('المرآةُ لما ليس فارغاً', '③', M_MIRROR_TRUTHY,
        (o) => same(o.erase, []), 'يبقى الرقمُ المحذوف ظاهراً في صفحة المتجر');
    await k('المرآةُ قبل الكتابة', '③', M_MIRROR_EARLY,
        (o) => o.offline.length === 1, 'تَعرض الصفحةُ رقماً رفضته القاعدة');
    await k('المرآةُ للحساب الحاضر', '③', M_MIRROR_CURRENT,
        (o) => o.switched.length === 1 && o.switched[0][0] === 'viewer', 'يُكتب رقمُ التاجر في ملفّ حسابٍ آخر');
    await k('الكتابةُ لا تُعلَّم', '④', M_FIELD_NO_EDIT_FLAG,
        (o) => o.typing === '0500000002', 'يدهس صفٌّ وصل ما يكتبه التاجر');
    await k('بلا متابعة المحفوظ', '④', M_FIELD_NO_SYNC,
        (o) => o.arrived === '', 'يبقى الحقلُ فارغاً بعد التحديث فيصير «حفظ» محواً');
    await k('الحفظُ لا يُعيده تابعاً', '④', M_FIELD_SAVED_STAYS,
        (o) => o.afterSave === '0599999999', 'لا يصل تغييرٌ من جهازٍ آخر بعد الحفظ');
    await k('الحفظُ يُقبل لأيّ صاحب', '④', M_FIELD_SAVED_ANY_OWNER,
        (o) => o.owner.lateSave.ok === true && o.owner.lateSave.value === '0567',
        'يدخل رقمُ «أ» حقلَ «ب» ويُقال «حُفظ» على شاشته (SEG32-3)');
    await k('صاحبُ الحقل لا يُعيده تابعاً', '④', M_FIELD_NO_OWNER_RESET,
        (o) => o.owner.switched === '0511' && o.owner.back === '0522', 'يرث الحسابُ اللاحق ما كتبه السابق فيحفظه في حسابه');
    await k('صاحبُ الحقل خارج التبعيّات', '④', M_FIELD_OWNER_NOT_DEP,
        (o) => o.owner.switched === '0511', 'تبدّلُ الحساب وحده (والمحفوظُ واحد) لا يُعيد الحقل');
    await k('بلا ترتيب القراءات', '⑥', M_TAX_NO_SEQ,
        (o) => o.lateIgnored.vat === '399999999999993', 'يحلّ جوابُ فتحٍ سابقٍ محلَّ المقروء');
    await k('الأساسُ يبقى أثناء القراءة', '⑥', M_TAX_BASE_KEPT,
        (o) => o.reopen.base === '300000000000003', 'يقارن حفظٌ أثناء القراءة الفراغَ برقمٍ قديمٍ فيمحوه');
    await k('الحقلُ لا يُفرَّغ عند الفتح', '⑥', M_TAX_NO_CLEAR,
        (o) => o.reopen.vat === '3111' && o.dropped.vat === '3111', 'يبقى ما لم يُحفظ ظاهراً بجوار «تعذّر التحميل»');
    await k('الرفضُ يُقرأ فراغاً', '⑥', M_TAX_ERROR_EMPTY,
        (o) => o.denied.state === 'ready' && o.denied.base === '', 'يُفتح حقلٌ فارغٌ لم يُقرأ للكتابة');
    await k('انقطاعٌ سابقٌ يقلب المقروء', '⑥', M_TAX_LATE_FAIL,
        (o) => o.lateDrop.state === 'failed', 'يُقفل حقلٌ قُرئ لأن قراءةً قديمةً انقطعت');
    await k('القراءةُ لمتجرٍ سابق', '⑥', M_TAX_STALE_STORE,
        (o) => o.otherStore === 'seller', 'يُقرأ رقمُ المتجر الأوّل في محرّر الثاني');

    // وأدواتُ الفحص نفسُها: الحالةُ `~` تُخفي الرمزَ فعلاً (لو ظهرت الترويسةُ لسقطت بسببها) — وإلّا فما تختبره ليس القراءةَ
    // بالنصّ · و«يُعاد مع الكسرة كلُّ فحصٍ يُحمِّل ملفَّها» صحيحٌ بالقياس: كسرةٌ لا تغيّر شيئاً تُقبل في كلّ ملفٍّ يُحمِّله
    // الفحص، وتُرفض («لم تُحقن») في كلّ ملفٍّ لا يُحمِّله — فلا ملفَّ تُعاد معه فحوصٌ أقلّ ممّا يُحمِّله.
    const shown = { ...CASE['invalid_credentials~'],
        reply: answer(400, FX.responses.invalid_credentials.body, { 'x-supabase-api-version': FX.responses.invalid_credentials.apiVersion }) };
    const sh = await attempt('🔨 الترويسةُ ظاهرة', (m) => loginCases(m, [shown]), {});
    const shBad = sh && Array.isArray(sh.rows) ? loginBad(sh) : [];
    check('🔨 والحالةُ `~` تُخفي رمزَ الخطأ فعلاً: لو ظهرت ترويسةُ الإصدار لسقطت بسببها',
        shBad.length === 1 && shBad[0].bad.length === 1 && shBad[0].bad[0].startsWith(WHY.code), JSON.stringify(sh && sh.error ? sh : shBad));
    const PROBE = { [ACC]: 'return wrap([ar, en]);', [AUTH]: '({ error: { message: ar, messageEn: en } })',
        [HOOK]: '    }, [stored, owner]);\n', [PWS]: M_NO_MIRROR[PWS][0].anchor, [TAX]: '    }, [storeId]);\n' };
    const mapWrong = [];
    for (const f of FLOWS) {
        for (const [file, anchor] of Object.entries(PROBE)) {
            const o = await attempt(`🔨 خريطة ${f.n} ${file}`, f.run, { [file]: [{ anchor, to: anchor }] });
            const loads = !(o && o.error && /لم تُحقن/.test(o.error));
            if (loads !== f.files.includes(file) || (loads && !f.ok(o))) mapWrong.push(`${f.n} ${file}: ${loads ? 'يُحمِّله' : 'لا يُحمِّله'}`);
        }
    }
    check(`🔨 ولكلّ فحصٍ ملفّاتُه: ${FLOWS.map((f) => f.n + ' ' + f.files.map((x) => path.basename(x)).join('+')).join(' · ')}`,
        mapWrong.length === 0, mapWrong.join(' ، '));

    // ⑤ رجوعٌ واقعيٌّ في كلّ نداءٍ يُسقط مرساتَه هي وحدها — فلا مرساةَ لا ترى ما تحرسه، ولا رجوعَ لا يقع.
    const notOwn = REGRESS.map(([file, edit, i]) => {
        const after = edit(src(file));
        if (after === null || after === src(file)) return `${file}: رجوعٌ لا يقع (مقطعُه غائبٌ أو غيرُ فريد) ⇒ ${SCREENS[i][2]}`;
        const misses = screenMiss((f) => (f === file ? after : src(f)));
        return misses.length === 1 && misses[0] === file + ': ' + SCREENS[i][2] ? null : `${file} ⇒ ${SCREENS[i][2]}: ${JSON.stringify(misses)}`;
    }).filter(Boolean);
    const covered = new Set(REGRESS.map((r) => r[2]));
    check(`🔨 ${REGRESS.length} رجوعاً واقعيّاً يُسقط كلٌّ منها مرساتَه وحدها، ولكلّ مرساةٍ من ${SCREENS.length} رجوع`,
        notOwn.length === 0 && covered.size === SCREENS.length, notOwn.join(' ، ') || `بلا رجوع: ${SCREENS.map((_, i) => i).filter((i) => !covered.has(i))}`);
    const backOne = GONE.map(([file, code, why]) => {
        const misses = screenBack((f) => (f === file ? src(f).replace('\n', () => '\n' + code + '\n') : src(f)));
        return misses.length === 1 && misses[0] === file + ': ' + why ? null : why;
    }).filter(Boolean);
    check(`🔨 وكلُّ عائدٍ من ${GONE.length} يُرصد وحده`, backOne.length === 0, backOne.join(' ، '));
    check('🔨 والمراسي تُقرأ بلا تعليقات: تعليقٌ يحمل الكودَ القديم لا يُتّهم',
        screenBack((f) => strip(raw(f) + '\n// contactEdited كان هنا\nconst x = 1; // msgEn bioRejected\n')).length === 0,
        'المُجرِّدُ لا ينزع تعليقاً');

    console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} ناجح · ${fail} فاشل`);
    stage = 'انتهى';
    process.exitCode = fail === 0 ? 0 : 1;
    process.removeAllListeners('beforeExit');
})().catch((e) => { console.log('✗ تعذّر التشغيل: ' + (e && e.stack || e)); process.exit(1); });
