/**
 * otpWorld.js — عالَمُ «إثبات جوّال التاجر» لاختباره (v17.47)
 *
 * خادمٌ وهميٌّ بصرامة العقد (`merchant-otp` · الدخولُ والتسجيلُ · صفُّ الحساب وحارسُه) تصله الشاشاتُ الثلاث **كما تُشحن**
 * عبر مكتبة Supabase نفسِها: فالترويسةُ والجسمُ وشكلُ الخطأ ما يراه المتصفّح، لا ما نظنّه.
 *
 *   const w = await openScreen('src/pages/Register', { on: true, lang: 'ar' });
 *   w.ui       الشاشةُ (`liveScreen.js`)          w.srv.log   ما وصل الخادمَ بترتيبه
 *   w.alerts   ما قيل في نوافذ التنبيه             w.srv.wrong ما خالف العقد — يبقى فارغاً دائماً
 *
 * 🪤 مُهَلُ الخادم هنا غيرُ مُهَله الحقيقيّة عمداً (٤٥ ثانية وأربعُ دقائق): رقمٌ مكتوبٌ في الشاشة بدل المقروء من الجواب يُكشف.
 */
'use strict';
/* global Response, Headers */
const { randomUUID } = require('crypto');
const React = require('react');
const { createClient } = require('@supabase/supabase-js');
const { makeLoader } = require('./realModules');
const { mountScreen } = require('./liveScreen');
const { makeClock } = require('./fakeClock');

const BASE = 'http://taki.test', ANON = 'anon-key';
const START = Date.UTC(2026, 11, 25, 9, 0, 0);
const RESEND_IN = 45, EXPIRES_IN = 240, HOUR = 3600, CAPTCHA_MS = 300;

/** الرقمُ كما يخزّنه الخادم — من أيّ كتابةٍ يقبلها العقد، أو فارغ. */
const canon = (raw) => {
    const m = /^(?:\+?966|0)?(5\d{8})$/.exec(String(raw ?? '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
    return m ? `966${m[1]}` : '';
};

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const makeServer = (clock, on) => {
    const now = () => START / 1000 + clock.now() / 1000;
    const srv = { log: [], wrong: [], sms: [], otps: [], users: {}, logins: {}, on, stored: undefined, captchas: new Set(), script: [], tokens: 0, sessions: 0 };

    srv.newCaptcha = () => { const t = `cf-${++srv.tokens}`; srv.captchas.add(t); return t; };
    /** حسابٌ قائم: صفُّه وبابُ دخوله. */
    srv.addUser = (id, row) => {
        srv.users[id] = { id, user_type: 'seller', name: `صاحب ${id}`, phone: null, contact_phone: null, shop: null, email: `${id}@taki.test`,
            followed_merchants: [], smart_alerts: [], blocked_merchants: [], updated_at: 't0', phone_verified_at: null, ...row };
        srv.logins[id] = { email: `${id}@taki.test`, password: `Pw-${id}-1`, meta: {} };
    };
    /** جوابٌ يُكتب للنداء التالي من هذا النوع: `{ status, body }`، أو دالّةٌ تُعيد `Response` أو ترمي — و`go()` جوابُ الخادم نفسِه. */
    srv.next = (what, answer) => srv.script.push([what, answer]);

    const takenBy = (phone, but) => Object.values(srv.users).some((u) => u.id !== but && canon(u.phone) === phone);
    const proven = (phone, id, proof) => srv.otps.find((o) => o.purpose === 'register' && o.phone === phone && !o.used && o.verified
        && now() - o.verified < HOUR && (o.id === proof || (id && o.user === id)));
    /** حارسُ القاعدة: جوّالُ تاجرٍ يكتبه المتصفّحُ أو التسجيلُ بلا إثباتٍ يصلح. */
    const guard = (next, old, proof) => {
        const merchantBefore = !!old && old.user_type !== 'buyer';
        if (!srv.on || next.user_type === 'buyer' || (merchantBefore && canon(next.phone) === canon(old.phone))) return true;
        const o = proven(canon(next.phone), next.id, proof);
        if (o) o.used = true;
        return !!o;
    };

    const otp = (b, who) => {
        const no = (status, code, more) => [status, { ok: false, code, ...more }];
        const known = ['op', 'purpose', 'phone', b.op === 'send' ? 'captcha' : 'code'];
        if (!['send', 'verify'].includes(b.op) || !['register', 'change_phone'].includes(b.purpose) || Object.keys(b).some((k) => !known.includes(k))
            || Object.values(b).some((v) => typeof v !== 'string') || (b.op === 'verify' && !/^\d{6}$/.test(b.code))) {
            srv.wrong.push(`طلبٌ خارج العقد: ${JSON.stringify(b)}`);
            return no(400, 'BAD_REQUEST');
        }
        if (!srv.on) return no(403, 'OFF');
        const phone = canon(b.phone), at = now();
        if (!phone) return no(400, 'BAD_PHONE');
        const me = who && srv.users[who];
        if (b.op === 'send') {
            if (b.purpose === 'register' && !srv.captchas.delete(b.captcha)) return no(400, 'CAPTCHA');
            if (b.purpose === 'change_phone') {
                if (b.captcha) srv.wrong.push('رمزُ «لست روبوتاً» في تغيير الجوّال');
                if (!me) return no(401, 'AUTH_REQUIRED');
                if (me.user_type === 'buyer') return no(403, 'NOT_A_MERCHANT');
                if (canon(me.phone) === phone) return no(409, 'SAME_PHONE');
            }
            if (takenBy(phone, who)) return no(409, 'PHONE_TAKEN');
            const last = srv.otps[srv.otps.length - 1];   // جهازٌ واحدٌ هنا: الفاصلُ لكلّ رقمٍ ولكلّ جهاز
            if (last && at - last.at < RESEND_IN) return no(429, 'WAIT', { retry_after: Math.ceil(last.at + RESEND_IN - at) });
            const code = String(271828 + srv.otps.length * 1111);
            srv.otps.push({ id: randomUUID(), phone, purpose: b.purpose, user: who, code, at, tries: 0, verified: 0, used: false });
            srv.sms.push({ to: phone, code });
            return [200, { ok: true, resend_in: RESEND_IN, expires_in: EXPIRES_IN }];
        }
        const o = srv.otps.filter((x) => x.phone === phone && x.purpose === b.purpose).pop();
        if (!o || (b.purpose === 'change_phone' && o.user !== who)) return no(409, 'NO_CODE');
        if (at - o.at >= EXPIRES_IN || o.used) return no(410, 'EXPIRED');
        if (o.tries >= 5) return no(429, 'TOO_MANY_ATTEMPTS');
        if (o.code !== b.code) return ++o.tries >= 5 ? no(429, 'TOO_MANY_ATTEMPTS') : no(400, 'WRONG_CODE', { attempts_left: 5 - o.tries });
        o.verified = at;
        if (b.purpose === 'register') { o.user = who; return [200, { ok: true, verified: true, proof: o.id }]; }
        if (takenBy(phone, who)) return no(409, 'PHONE_TAKEN');
        const local = `0${phone.slice(3)}`, follows = canon(me.contact_phone) && canon(me.contact_phone) === canon(me.phone);
        Object.assign(me, { phone: local, phone_verified_at: at, ...(follows ? { contact_phone: local } : {}) });
        return [200, { ok: true, verified: true }];
    };

    const userOf = (id) => ({ id, aud: 'authenticated', role: 'authenticated', email: srv.logins[id].email, user_metadata: srv.logins[id].meta, app_metadata: {}, created_at: 't0' });
    const refused = (status, code, message, more = {}) => [status, { code, error_code: code, msg: message, message, ...more }];
    const P0043 = { code: 'P0001', message: 'PHONE_NOT_VERIFIED', details: null, hint: 'P0043' };
    const signup = (b) => {
        if (!srv.captchas.delete(b.gotrue_meta_security && b.gotrue_meta_security.captcha_token)) return refused(400, 'captcha_failed', 'captcha protection: request disallowed');
        const m = b.data, id = randomUUID();
        if (!guard({ id, user_type: m.user_type, phone: m.phone }, null, m.phone_proof)) return [500, P0043];
        srv.addUser(id, { user_type: m.user_type, phone: m.phone, contact_phone: m.contact_phone, shop: m.shop, name: m.name });
        Object.assign(srv.logins[id], { email: b.email, password: b.password, meta: m });
        return [200, { ...userOf(id), identities: [{ id }], confirmation_sent_at: 't0' }];
    };
    const login = (b) => {
        if (!srv.captchas.delete(b.gotrue_meta_security && b.gotrue_meta_security.captcha_token)) return refused(400, 'captcha_failed', 'captcha protection: request disallowed');
        const id = Object.keys(srv.logins).find((k) => srv.logins[k].email === b.email && srv.logins[k].password === b.password);
        return id ? [200, srv.session(id)] : refused(400, 'invalid_credentials', 'Invalid login credentials');
    };
    const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    srv.session = (id) => ({ access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: id, exp: 4102444800, n: ++srv.sessions })}.c2ln`,
        refresh_token: `r-${id}`, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user: userOf(id) });
    const bearerOf = (headers) => {
        const t = String(headers.get('authorization') || '').replace(/^Bearer /, '');
        try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url')).sub || null; } catch { return null; }
    };
    const writeRow = (id, who, b) => {
        const old = srv.users[id];
        if (!old || who !== id) return [200, []];   // RLS: صفُّ غيرك لا يُرى
        const next = { ...old, ...b };
        if (b.phone && takenBy(canon(b.phone), id)) return [409, { code: '23505', message: 'duplicate key value violates unique constraint "users_phone_key"', details: null, hint: null }];
        if (!guard(next, old)) return [400, P0043];
        srv.users[id] = next;
        return [200, [{ id }]];
    };

    const route = (what, method, url, b, who) => {
        if (what === 'fn:merchant-otp' && method === 'POST') return otp(b, who);
        if (what === 'signup') return signup(b);
        if (what === 'token') return login(b);
        if (what === 'user' && method === 'GET') return who ? [200, userOf(who)] : refused(401, 'no_authorization', 'no token');
        if (what === 'user' && method === 'PUT') { Object.assign(srv.logins[who].meta, b.data); return [200, userOf(who)]; }
        if (what === 'rpc:account_exists') return [200, { email_taken: Object.values(srv.logins).some((l) => l.email === b.p_email), phone_taken: !!b.p_phone && takenBy(canon(b.p_phone), null) }];
        if (what === 'rpc:taki_check_store_name') return [200, null];
        if (what === 'rows:platform_settings') return [200, (srv.stored === undefined ? [] : [{ key: 'merchant_phone_otp', value: srv.stored }])
            .filter((r) => (url.searchParams.get('key') || '').includes(r.key))];
        if (what === 'rows:users') {
            const id = String(url.searchParams.get('id')).replace(/^eq\./, '');
            if (method === 'PATCH') return writeRow(id, who, b);
            const columns = String(url.searchParams.get('select')).split(',');
            return [200, who === id && srv.users[id] ? [Object.fromEntries(columns.map((c) => [c, srv.users[id][c]]))] : []];
        }
        srv.wrong.push(`نداءٌ لا يعرفه الاختبار: ${method} ${url.pathname}`);
        return [404, { message: 'not found' }];
    };
    const nameOf = (p) => p.replace('/functions/v1/', 'fn:').replace('/auth/v1/', '').replace('/rest/v1/rpc/', 'rpc:').replace('/rest/v1/', 'rows:');
    srv.fetch = async (input, init = {}) => {
        const url = new URL(String(input && input.url ? input.url : input)), headers = new Headers(init.headers), method = init.method || 'GET';
        const what = nameOf(url.pathname), who = bearerOf(headers);
        let b = null;
        if (init.body !== undefined && init.body !== null) {
            if (!/application\/json/.test(headers.get('content-type') || '')) srv.wrong.push(`جسمٌ بلا نوعه: ${what}`);
            b = JSON.parse(init.body);
        }
        if (headers.get('apikey') !== ANON) srv.wrong.push(`نداءٌ بلا مفتاح: ${what}`);
        srv.log.push({ what, method, query: url.search, body: b, who });
        const i = srv.script.findIndex(([w]) => w === what);
        const planned = i < 0 ? null : srv.script.splice(i, 1)[0][1];
        if (typeof planned === 'function') return planned(() => route(what, method, url, b, who));
        const [status, body] = planned ? [planned.status, planned.body] : route(what, method, url, b, who);
        return reply(status, body);
    };
    return srv;
};

/** النداءاتُ التي تخصّ السؤال، بلا قراءةٍ للجلسة ولا للإعدادات. */
const asked = (srv, from = 0) => srv.log.slice(from).filter((r) => r.what !== 'rows:platform_settings' && !(r.what === 'user' && r.method === 'GET'))
    .map((r) => `${r.what}${r.method === 'PATCH' ? ':PATCH' : ''}${r.body && r.body.op ? ':' + r.body.op : ''}`);

/**
 * يفتح شاشةً كما يفتحها التطبيق. `stored`: صفُّ الإعداد كما في الجدول (`undefined`: لا صفَّ) · `as`: حسابٌ من `users` داخلٌ الآن ·
 * `users`: صفوفُ الحسابات · `patched`: مصادرُ مكسورةٌ عمداً · `settingsDown`: تعذّرت قراءةُ الإعدادات.
 */
const openScreen = async (screen, { on = false, stored = on ? { enabled: true } : undefined, lang = 'ar', users = {}, as = null, patched = {}, settingsDown = false } = {}) => {
    const clock = makeClock();
    const srv = makeServer(clock, on);
    srv.stored = stored;
    Object.entries(users).forEach(([id, row]) => srv.addUser(id, row));
    const supabase = createClient(BASE, ANON, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: srv.fetch } });
    const session = { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 };
    const style = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, getAttribute: () => null, removeAttribute() {} });
    const live = { ui: null };
    const document = { get activeElement() { return (live.ui && live.ui.focused()) || document.body; }, documentElement: { ...style(), lang }, body: style(), visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, querySelector: () => null, getElementById: () => null };
    const window = { location: { origin: BASE, search: '', hash: '', href: BASE, pathname: '/' }, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), document };
    class FakeDate extends Date {
        constructor(...a) { if (a.length) super(...a); else super(START + clock.now()); }
        static now() { return START + clock.now(); }
    }
    const every = (f, ms) => { const t = {}; const arm = () => { t.id = clock.set(() => { arm(); f(); }, ms); }; arm(); return t; };
    // رمزُ «لست روبوتاً» يصل بعد لحظةٍ من كلّ تجديد كما في الواقع — فمن أرسل قبله أرسل فارغاً.
    const Turnstile = ({ onToken, resetSignal }) => {
        React.useEffect(() => { const t = clock.set(() => onToken(srv.newCaptcha()), CAPTCHA_MS); return () => clock.clear(t); }, [resetSignal]);
        React.useEffect(() => () => onToken(''), []);
        return React.createElement('div', { 'data-turnstile': '' });
    };
    const client = { supabase, supabaseConfig: { url: BASE, key: ANON }, storedTokens: () => null, hasStoredSession: () => false, takeImpersonationBackup: () => null, revokeSessions: async () => {} };
    const holder = { ctx: null };
    const routes = [];
    const load = makeLoader({ patched,
        stubs: {
            'services/supabaseClient': client, supabaseClient: client,
            'context/AppContext': { useApp: () => holder.ctx },
            'react-router-dom': { useHistory: () => ({ replace: (p) => { routes.push(p); }, push: (p) => { routes.push(p); }, goBack() {} }), useLocation: () => window.location },
            'components/TurnstileWidget': { __esModule: true, default: Turnstile, preloadTurnstile() {} },
            TurnstileWidget: { __esModule: true, default: Turnstile, preloadTurnstile() {} },
            'data/mock': { LOCATIONS: [], CITIES: [], findNearestCity: () => null },
        },
        globals: { window, document, navigator: { userAgent: 'test' }, localStorage: session, sessionStorage: session, Date: FakeDate, console: { ...console, error() {}, warn() {}, log() {} },
            setTimeout: clock.set, clearTimeout: clock.clear, setInterval: every, clearInterval: (t) => t && clock.clear(t.id), process: { env: { NODE_ENV: 'test' } } },
    });
    const { authService } = load('src/services/authService');
    const { useProfileWrites } = load('src/context/profileWrites');
    const S = load('src/context/platformSettings');
    const alerts = [], mirrored = [];
    const profileOf = (id) => { const r = srv.users[id]; return { id, name: r.name, email: srv.logins[id].email, phone: r.phone || '', contactPhone: r.contact_phone || '', shop: r.shop || '', userType: r.user_type }; };
    const signIn = async (id) => {
        const mark = srv.log.length;
        const { error } = await supabase.auth.signInWithPassword({ email: srv.logins[id].email, password: srv.logins[id].password, options: { captchaToken: srv.newCaptcha() } });
        if (error) throw error;
        srv.log.length = mark;
        authService.setUser(profileOf(id));
    };
    if (as) await signIn(as);
    let settings = S.defaultPlatformSettings();
    if (settingsDown) srv.next('rows:platform_settings', { status: 500, body: { message: 'down' } });
    const rows = await S.fetchPlatformSettingRows().catch(() => []);
    rows.forEach((r) => { settings = S.applyPlatformSetting(r.key, r.value)(settings); });
    const settingsAsked = [...srv.log];
    srv.log.length = 0;

    const app = { doc: document.documentElement };
    const Screen = load(screen).default;
    const Shell = () => {
        const [user, setUser] = React.useState(as ? profileOf(as) : null);
        const [language, setLanguageState] = React.useState(lang);
        const userRef = React.useRef(user);
        React.useEffect(() => { userRef.current = user; }, [user]);
        const alertRef = React.useRef((m) => { alerts.push(String(m)); });
        const mirror = React.useCallback((uid, phone) => { mirrored.push(`${uid}:${phone}`); }, []);
        const writes = useProfileWrites({ user, userRef, setUser, setLanguageState, isAuthReady: true, alertRef, mirrorStoreContact: mirror });
        app.setUser = setUser; app.user = user;
        holder.ctx = { user, language, platformSettings: settings, customAlert: async (m) => { alerts.push(String(m)); }, customConfirm: async () => true, ...writes };
        return React.createElement(Screen);
    };
    const ui = live.ui = mountScreen(Shell);
    await ui.settle();
    return {
        ui, srv, clock, supabase, signIn, alerts, routes, mirrored, app, load, settings, settingsAsked,
        asked: (from) => asked(srv, from),
        /** تمرّ الثواني ويُرسم ما تغيّر. */
        pass: async (seconds) => { await clock.run(seconds * 1000); await ui.settle(); },
        /** تبويبٌ آخر دخل بحسابٍ آخر: الجلسةُ أوّلاً، ثمّ ذاكرةُ المصادقة، ثمّ الرسم. */
        switchTo: async (id) => { await signIn(id); app.setUser(profileOf(id)); await ui.settle(); },
        code: () => srv.sms[srv.sms.length - 1].code,
    };
};

module.exports = { openScreen, reply, EXPIRES_IN };
