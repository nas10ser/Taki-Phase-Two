/**
 * resetHarness.js — بيئةُ اختبار «نسيت كلمة المرور» (v17.36): كودُ الموقع ودالّةُ الحافة كما يُشحنان، أمام خادمِ دخولٍ مزيَّف.
 *
 * والمزيَّفُ صارمٌ كالحقيقيّ — أجوبتُه مقيسةٌ من GoTrue: رمزُ «لست روبوتاً» يُقبل مرّةً واحدة ويُفحص قبل كلّ شيء · ورسالتان
 * لحسابٍ واحد بينهما دقيقة ويُرفض الثاني قبل أن يُصنع رمزٌ جديد · وبريدٌ غيرُ مسجَّل يُجاب بـ«نجح» · والرمزُ يُستعمل مرّةً ·
 * وصيغةُ الخطأ تتبع ترويسةَ الإصدار (المتصفّحُ يُرسلها ودالّةُ الحافة لا).
 */
'use strict';
/* global Request, Response */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const ts = require('typescript');
const { createClient } = require('@supabase/supabase-js');
const { makeReact } = require('./miniReact');
const { loadEdgeSource } = require('./edgeFn');

const ROOT = path.join(__dirname, '..', '..');
const EDGE = 'supabase/functions/phone-login/index.ts';
const API = 'https://api.test.invalid';
const SITE = 'https://www.takisa.net';
const FAST = 40;                // مهلُ الكود تُقسَم عليه: ٨ ث ⇒ ٢٠٠ م.ث، و٢٠ ث ⇒ ٥٠٠
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

/** ملفٌّ كما هو، أو بكسرةٍ مرساتُها فريدة. */
const source = (rel, m = {}) => {
    let code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const [anchor, to] of m[rel] || []) {
        if (code.split(anchor).length !== 2) throw new Error(`مرساةُ الكسرة غائبةٌ أو غيرُ فريدة في ${rel}: ${anchor.slice(0, 60)}`);
        code = code.replace(anchor, () => to);
    }
    return code;
};

function makeServer(m = {}, accounts = {}) {
    const S = {
        users: { 'seller1@example.com': { id: 'u-1', phone: '966500000011', password: 'Old#Pass2026', ...accounts } },
        codes: {}, sentAt: {}, clock: 0, mails: [], calls: [], tokens: new Map(), sessions: new Map(), n: 0,
        offline: false, hang: false, mailCap: false, authDown: false, saveFault: false, gate: null, telegram: false,
    };
    const session = (email) => {
        const n = ++S.n, now = Math.floor(Date.now() / 1000), user = { id: S.users[email].id, email, aud: 'authenticated', user_metadata: {}, app_metadata: {} };
        const access = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, sid: `s${n}`, exp: now + 3600, aal: 'aal1' })}.c2ln`;
        S.sessions.set(access, email);
        return { access_token: access, refresh_token: `r${n}`, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, user };
    };
    const auth = async (method, url, headers, body) => {
        const versioned = !!headers.get('x-supabase-api-version');
        const say = (status, code, msg) => new Response(JSON.stringify(versioned ? { code, message: msg } : { code: status, error_code: code, msg }),
            { status, headers: { 'content-type': 'application/json', ...(versioned ? { 'x-supabase-api-version': '2024-01-01' } : {}) } });
        const ok = (b) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
        if (!headers.get('apikey')) return say(401, 'no_api_key', 'No API key found in request');
        const route = `${method} ${url.pathname.replace('/auth/v1', '')}`;
        if (S.authDown) return new Response('<html>502</html>', { status: 502, headers: { 'content-type': 'text/html' } });
        if (route === 'POST /recover') {
            const tok = body?.gotrue_meta_security?.captcha_token || '';
            S.calls.push({ to: body.email, token: tok, redirectTo: headers.get('redirect_to') || url.searchParams.get('redirect_to') });
            if (!tok) return say(400, 'captcha_failed', 'captcha protection: request disallowed (no captcha_token found)');
            if (S.tokens.get(tok) !== 'fresh') return say(400, 'captcha_failed', `captcha protection: request disallowed (${S.tokens.has(tok) ? 'timeout-or-duplicate' : 'invalid-input-response'})`);
            S.tokens.set(tok, 'spent');
            const email = String(body.email).trim().toLowerCase();
            if (!/^[^@\s]+@[^@\s]+$/.test(email)) return say(400, 'validation_failed', 'Unable to validate email address: invalid format');
            if (!S.users[email]) return ok({});
            const age = S.clock - (S.sentAt[email] ?? -1e9);
            if (age < 60) return say(429, 'over_email_send_rate_limit', `For security purposes, you can only request this after ${60 - age} seconds.`);
            if (S.mailCap) return say(429, 'over_email_send_rate_limit', 'email rate limit exceeded');
            S.sentAt[email] = S.clock;
            S.codes[email] = String(100000 + (++S.n) * 7919 % 900000);
            S.mails.push({ email, code: S.codes[email] });
            return ok({});
        }
        if (route === 'POST /verify') {
            const email = String(body.email).trim().toLowerCase();
            if (body.type !== 'recovery' || !S.codes[email] || S.codes[email] !== body.token) return say(403, 'otp_expired', 'Token has expired or is invalid');
            delete S.codes[email];
            return ok(session(email));
        }
        const who = S.sessions.get((headers.get('authorization') || '').replace(/^Bearer /, ''));
        if (/ \/user$/.test(route)) {
            if (!who) return say(403, 'session_not_found', 'Session from session_id claim in JWT does not exist');
            if (method === 'PUT') {
                if (S.saveFault) return say(500, 'unexpected_failure', 'Database error updating user');
                if (body.password === S.users[who].password) return say(422, 'same_password', 'New password should be different from the old password.');
                S.users[who].password = body.password;
            }
            return ok({ id: S.users[who].id, email: who, aud: 'authenticated', user_metadata: {}, app_metadata: {} });
        }
        throw new Error(`مسارُ دخولٍ غيرُ متوقَّع: ${route}`);
    };
    const direct = async (input, init = {}) => {
        const req = new Request(input, init);
        const text = await req.text();
        return auth(req.method, new URL(req.url), req.headers, text ? JSON.parse(text) : null);
    };
    const rpc = async (name, args) => {
        if (name === 'taki_phone_login_mark') return { data: null, error: null };
        if (name !== 'taki_phone_login_gate') throw new Error(`دالّةُ قاعدةٍ غيرُ متوقَّعة: ${name}`);
        if (S.gate) return { data: null, error: S.gate };
        const digits = String(args.p_phone).replace(/\D/g, '');
        const hit = digits.length >= 9 && Object.entries(S.users).find(([, u]) => u.phone.slice(-9) === digits.slice(-9));
        const email = hit ? (S.telegram ? 'tg7001@telegram.taki.invalid' : hit[0]) : null;
        return { data: { email }, error: null };
    };
    const edge = loadEdgeSource(source(EDGE, m), {
        env: { SUPABASE_URL: API, SUPABASE_SERVICE_ROLE_KEY: 'service', SUPABASE_ANON_KEY: 'anon' }, createClient: () => ({ rpc }), fetch: direct, label: 'phone-login',
    });
    /** شبكةُ المتصفّح: دالّةُ الحافة الحقيقيّة، أو خادمُ الدخول. */
    const net = async (input, init = {}) => {
        if (S.offline) throw new TypeError('Failed to fetch');
        if (S.hang) return new Promise(() => {});
        const url = new URL(typeof input === 'string' ? input : input.url);
        if (url.pathname === '/functions/v1/phone-login') return edge(new Request(url, init));
        return direct(url, init);
    };
    return Object.assign(S, { net, edge, session, issue: () => { const t = `tok-${++S.n}`; S.tokens.set(t, 'fresh'); return t; } });
}

/** ما له حالةٌ تخصّ الصفحة يُحمَّل من جديدٍ لكلّ صفحة؛ وما سواه (نصوصٌ وحسابٌ صرف) مرّةً واحدة. */
const PER_PAGE = new Set(['src/utils/passwordRecovery', 'src/hooks/useCaptchaToken', 'src/hooks/usePasswordReset', 'src/services/passwordReset',
    'src/services/nativeAuthReturn', 'src/components/TurnstileWidget', 'src/components/TurnstileBridge', 'src/utils/accountEdit', 'src/utils/stuckGuard']);
const pure = new Map();
const compiled = new Map();
const compile = (code, file) => {
    if (!compiled.has(code)) {
        compiled.set(code, ts.transpileModule(code, { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true, jsx: ts.JsxEmit.React } }).outputText
            .replace(/import\.meta\.url/g, '"file:///x"'));
    }
    return compiled.get(code);
};
const makeLoader = (m, stubs, globals) => {
    const own = new Map();
    const names = Object.keys(globals);
    const load = (dep) => {
        if (stubs[dep]) return stubs[dep];
        const cache = PER_PAGE.has(dep) ? own : pure;
        if (cache.has(dep)) return cache.get(dep).exports;
        const ext = ['.ts', '.tsx', '.js'].find((e) => fs.existsSync(path.join(ROOT, dep + e)));
        if (!ext) throw new Error(`وحدةٌ بلا بديل: ${dep}`);
        const mod = { exports: {} };
        cache.set(dep, mod);
        const req = (id) => (id.startsWith('.') ? load(path.posix.join(path.posix.dirname(dep), id))
            : (id === 'react' && PER_PAGE.has(dep) ? stubs.react : Module.createRequire(path.join(ROOT, dep + ext))(id)));
        try {
            new Function('module', 'exports', 'require', ...names, compile(source(dep + ext, PER_PAGE.has(dep) ? m : {}), dep + ext))(mod, mod.exports, req, ...names.map((n) => globals[n]));
        } catch (e) { cache.delete(dep); throw e; }   // وحدةٌ لم تكتمل لا تُحفظ: من يطلبها بعدها يرى السببَ نفسَه
        return mod.exports;
    };
    return load;
};

const storage = (map) => ({ getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)); }, removeItem: (k) => { map.delete(k); } });

/**
 * صفحةُ `/register` كما تُركَّب في `Register.tsx`: وضعٌ + ودجتُ «لست روبوتاً» + خطّافُ الاستعادة. و`store` ما يبقى بعد إعادة
 * التحميل (التخزينان)، فصفحةٌ ثانيةٌ به = إعادةُ تحميل.
 */
function openPage(S, m = {}, { store = { session: new Map(), local: new Map() }, lang = 'ar', at = '/register', native = false, captcha = {} } = {}) {
    const P = { store, said: [], leftAt: -1, gone: false, widget: { delay: 2, dead: false, ...captcha }, moved: [] };
    const base = new URL(at, native ? 'capacitor://localhost' : SITE);
    const loc = { origin: native ? 'capacitor://localhost' : base.origin, pathname: base.pathname, search: base.search, hash: base.hash, href: base.href };
    const hist = { state: null, replaceState: (_s, _t, u) => { P.moved.push(u); const n = new URL(u, SITE); loc.pathname = n.pathname; loc.search = n.search; loc.hash = n.hash; }, pushState() {} };
    const win = { location: loc, history: hist, sessionStorage: storage(store.session), localStorage: storage(store.local), addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
    const client = createClient(API, 'anon', { auth: { persistSession: true, storage: storage(store.local), storageKey: 'sb-taki-auth', autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: S.net } });
    const R = makeReact();
    const G = Object.create(globalThis, { Capacitor: { value: native ? { isNativePlatform: () => true } : undefined } });
    const load = makeLoader(m, { react: R, 'src/services/supabaseClient': { supabase: client } }, {
        window: win, PopStateEvent: class {}, sessionStorage: win.sessionStorage, localStorage: win.localStorage, history: hist, globalThis: G, setTimeout: (f, ms) => setTimeout(f, ms / FAST),
    });
    const recovery = load('src/utils/passwordRecovery');
    const { useCaptchaToken } = load('src/hooks/useCaptchaToken');
    const { usePasswordReset } = load('src/hooks/usePasswordReset');
    const Screen = () => {
        const [mode, setMode] = R.useState(() => (recovery.isPasswordRecovery() ? 'reset' : 'login'));
        const [loading, setLoading] = R.useState(false);
        const token = useCaptchaToken();
        const reset = usePasswordReset({ mode, setMode, isRTL: lang === 'ar', loading, setLoading, captcha: token, onSaved: () => { P.leftAt = P.said.length; P.gone = true; R.unmount(); },
            customAlert: async (text) => { P.draw(); P.said.push({ text, mode: P.view.mode, screen: store.session.has('taki_pw_recovery_to'), busy: P.view.loading }); await tick(); } });
        return { mode, setMode, loading, token, ...reset };
    };
    let shown = '';
    let round = 0;
    const widget = () => {                       // الودجت: تُركَّب مع شاشتها، وتُصدر رمزاً جديداً لكلّ تركيبٍ وتجديد
        const v = P.view;
        const key = v.mode === 'login' || (v.mode === 'reset' && v.identityProven === false) ? v.mode : '';
        const now = !key || P.widget.dead ? '' : key + v.token.nonce;
        if (now === shown) return;
        shown = now;
        const mine = ++round;
        if (now) setTimeout(() => { if (mine === round) P.view.token.onToken(S.issue()); }, P.widget.delay);
    };
    P.draw = () => { if (!P.gone) { P.view = R.render(Screen); widget(); } return P.view; };
    P.settle = async (ms = 12) => { const end = Date.now() + ms; do { P.draw(); await tick(1); } while (Date.now() < end); return P.draw(); };
    /** ينفّذ فعلَ المستخدم على الشاشة المعروضة ويُعيد رسمَها حتى ينتهي، ثمّ يُعيد آخرَ ما قيل له. */
    P.act = async (fn) => {
        let over = false;
        const run = Promise.resolve(fn(P.draw())).then(() => { over = true; }, (e) => { over = true; throw e; });
        const until = Date.now() + 5000;
        while (!over) { if (Date.now() > until) throw new Error('الشاشةُ لم تُجب'); P.draw(); await tick(1); }
        await run; await P.settle(6);
        return P.said.length ? P.said[P.said.length - 1].text : '';
    };
    P.forgot = (typed = '0500000011') => P.act((v) => v.handleForgotPassword(typed));
    P.again = () => P.act((v) => v.handleResendResetCode());
    P.type = (code, pw, pw2 = pw) => { const v = P.draw(); if (code !== null) v.setResetCode(code); if (pw) { v.setNewPw(pw); v.setNewPw2(pw2); } P.draw(); };
    P.save = () => P.act((v) => v.handleSetNewPassword());
    P.reload = (o = {}) => openPage(S, m, { store, lang, ...o });
    return Object.assign(P, { load, client, R, recovery, loc, stubs: { win } });
}

/** يُترجَم ما يلزم قبل أوّل حالة: ترجمةُ ملفٍّ كبيرٍ تحبس حلقةَ الأحداث، فتسبق مهلةٌ مضغوطةٌ جوابَها. */
const warm = async () => { const S = makeServer(); const p = openPage(S); await p.forgot(); };

module.exports = { ROOT, SITE, API, EDGE, FAST, source, makeServer, openPage, makeLoader, tick, warm };
