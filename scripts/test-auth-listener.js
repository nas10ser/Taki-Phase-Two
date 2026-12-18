#!/usr/bin/env node
/**
 * test-auth-listener.js — **الدخولُ الثاني لا يتجمّد** (v17.24) — بالتنفيذ
 * ═══════════════════════════════════════════════════════════════════════════
 * بلاغُ ناصر: «خروج ⇒ دخولٌ بحسابٍ آخر ⇒ خروج ⇒ دخولٌ بالحساب الأوّل ⇒
 * يعلّق الموقع». والجذرُ قفلُ مصادقةٍ ميّت: المستمعُ القديم كان `async`
 * ينادي المكتبةَ وهي ممسكةٌ بالقفل (الشرحُ في `src/context/authListener.ts`).
 *
 * يُشغَّل هنا **الكودُ الحقيقيّ** لا نسخةٌ منه: `@supabase/supabase-js` كما
 * في الإنتاج، و`authService` و`supabaseClient` و`authListener` مترجَمةً من
 * `src/` — والشبكةُ وحدها وهميّة (GoTrue · PostgREST · دالّةُ `phone-login`).
 * وكلُّ حالةٍ في عمليّةٍ مستقلّة: عميلٌ وقفلٌ وتخزينٌ جديدة، فلا تتسرّب
 * مؤقّتاتُ حالةٍ إلى أخرى.
 *
 *  ① تسلسلُ ناصر بأربع تركيبات (جوّال/بريد × الحسابين): كلُّ خطوةٍ تنتهي،
 *     والقفلُ حرٌّ في الختام، والحسابُ الأخير محمَّلٌ من صفّه الحقيقيّ.
 *  ② عودةُ التطبيق من الخلفية (`visibilitychange`): المكتبةُ تبثّ `SIGNED_IN`
 *     وهي ممسكةٌ بالقفل — الطريقُ الثاني إلى نفس القفل الميّت.
 *  ③ تحميلٌ متأخّرٌ لا يكتب فوق حسابٍ خرج (خصوصيّةُ جهازٍ مشترك).
 *  ④ `SIGNED_OUT` يُحترم دائماً: تجديدٌ طائرٌ + خروج ⇒ لا «دخولَ شبحٍ».
 *  ⑤ الخروجُ يُبطل جلسةَ هذا الجهاز على الخادم (`scope=local`) — ولا يمسّ
 *     جلسةً أحدث، ولا يُعيد تحميلَ الصفحة.
 *  ⑥ الهويّةُ: يُفرَّغ المخزونُ عند تبدّلها وحده، والتحميلُ مرّةً لكلّ دخول.
 *  ⑦ ورمزٌ مخزَّنٌ انتهى (ساعةُ الجهاز متأخّرة) يرفضه الإبطالُ بـ`bad_jwt` —
 *     الردُّ المقيس على الإنتاج — فيُجدَّد تجديداً خامّاً ثمّ تُبطَل الجلسة،
 *     بلا أن تعود إلى الجهاز.
 *  ⑧ ويُبطَل ولو لم تبلغ ترويسةُ الإصدار المتصفّحَ (إعدادُ CORS): المكتبةُ
 *     حينها لا تقرأ `bad_jwt` من الشكل الجديد، فالتجديدُ لا يُشترط برمزٍ بعينه.
 *  ⑨ الخروجُ أثناء «الدخول كحسابٍ آخر» يُبطل الجلستين: التنكّرَ ونسخةَ المدير.
 *  ⑩ و`dropImpersonationBackup` (مستمعُ `SIGNED_OUT`): يمحو النسخةَ فوراً ولا
 *     يطلب الشبكةَ داخل الحدث، ثمّ يُبطلها بعده.
 *
 * 🪤 **والخادمُ الوهميُّ يُقاس على الحقيقيّ لا يُتخيَّل** (قِيس على الإنتاج):
 *    Kong يردّ ٤٠١ «No API key found in request» لكلّ طلبٍ بلا `apikey`، وGoTrue
 *    يردّ الشكلَ الجديد `{code,message}` لطلبٍ يحمل `X-Supabase-Api-Version`.
 *    ونومٌ ثابتٌ قبل الفحص لا يكفي: سلسلةُ إبطالٍ ثمّ خروجٍ متأخّرٍ أطولُ منه —
 *    فالفحصُ ينتظر **هدوءَ الشبكة** (`settle`).
 *
 * 🪤 **الفشلُ افتراضيّ** (`process.exitCode = 1`) وحارسُ تجمّدٍ لكلّ حالة:
 *    القفلُ الميّتُ وعدٌ لا ينتهي، وNode يخرج بصفرٍ صامتاً إن فرغت حلقتُه.
 * 🪤 وكُسر الاختبارُ عمداً قبل اعتماده (المستمعُ يَنتظر التحميل ⇒ ① و②
 *    تتجمّدان · `isCurrent` دائماً صحيح ⇒ ③ تسقط · إهمالُ `SIGNED_OUT` ⇒ ④ ·
 *    حذفُ الإبطال أو نطاقٌ `global` ⇒ ⑤ · إبطالٌ بلا تجديد ⇒ ⑦ · تجديدٌ
 *    بـ`refreshSession` يحفظ الجلسة ⇒ ⑦ · انتظارُ الإبطال قبل تسجيل الخروج ⇒ ⑤
 *    · تجديدٌ خامٌّ بلا `apikey` ⇒ ⑦ · الشرطُ `bad_jwt` وحده ⇒ ⑧ · خروجٌ لا يقرأ
 *    نسخةَ المدير ⇒ ⑨ · شبكةٌ داخل الحدث ⇒ ⑩) — والتفصيلُ في `progress.md`.
 */
/* global Response, Headers */
// 🪤 عالميّان في نود ١٨+ (والمحرّكُ المعلَن ≥٢٤) ويغيبان عن قائمة المدقّق لسكربتات
//    Node — وغيابُهما أسقط `npm run lint` وحده: الاختبارُ أخضرُ تحت `node`، فلا
//    يكشفه `npm test`؛ البناءُ الكاملُ يكشفه. والتصريحُ هنا لا في الإعداد العامّ:
//    `scripts/lib/cdp-shot.js` يصرّح بـ`Response` لنفسه، فإدراجُه عامّاً يُسقطه
//    بـ`no-redeclare` (قِيس) — النمطُ القائمُ هو التصريحُ في الملفّ.
'use strict';
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'node_modules', '.cache-authlistener');
const STEP_MS = 3000;     // خطوةٌ لم تنتهِ في ثلاث ثوانٍ (والشبكةُ ١٥ م.ث) = متجمّدة

// ═══════════════════════════════════════════════════════════════════════════
//  الأب: يُترجم مرّةً ويُشغّل كلَّ حالةٍ في عمليّةٍ مستقلّة
// ═══════════════════════════════════════════════════════════════════════════
const SCENARIOS = [
    'relogin:phone:phone', 'relogin:phone:email', 'relogin:email:phone', 'relogin:email:email',
    'visibility', 'stale-hydration', 'signed-out-honored', 'revoke', 'revoke-expired', 'identity',
    'revoke-expired-hidden-version', 'impersonation-logout', 'drop-backup',
];

function parent() {
    process.exitCode = 1;
    fs.rmSync(OUT, { recursive: true, force: true });
    execFileSync('npx', ['tsc', 'src/services/authService.ts', 'src/context/authListener.ts',
        '--outDir', OUT, '--rootDir', 'src', '--module', 'commonjs', '--target', 'es2020',
        '--esModuleInterop', '--skipLibCheck'], { cwd: ROOT, stdio: 'pipe' });

    const ok = [], bad = [];
    for (const name of SCENARIOS) {
        const r = spawnSync(process.execPath, [__filename, '--run', name], { encoding: 'utf8', timeout: 25000 });
        const line = (r.stdout || '').split('\n').find((l) => l.startsWith('RESULT '));
        if (!line) {
            const why = r.error ? r.error.message : `خرجت بـ${r.status} بلا نتيجة`;
            bad.push(`[${name}] لم تكتمل — ${why}\n      ${(r.stderr || '').trim().split('\n').slice(-3).join('\n      ')}`);
            continue;
        }
        for (const c of JSON.parse(line.slice(7))) {
            (c.pass ? ok : bad).push(c.pass ? `[${name}] ${c.label}` : `[${name}] ${c.label} — ${c.hint}`);
        }
    }
    for (const l of ok) console.log('✓ ' + l);
    for (const l of bad) console.log('✗ ' + l);
    if (bad.length) {
        console.error(`\n✗ مستمعُ المصادقة: ${bad.length} إخفاقاً — البناء متوقّف.`);
        process.exit(1);
    }
    console.log(`\n✅ مستمعُ المصادقة: ${ok.length} فحصاً بالتنفيذ على supabase-js الحقيقيّة · صفرُ إخفاق`);
    process.exitCode = 0;
}

// ═══════════════════════════════════════════════════════════════════════════
//  الابن: بيئةُ متصفّحٍ وخادمٌ وهميّ، ثمّ حالةٌ واحدة
// ═══════════════════════════════════════════════════════════════════════════
class MemStorage {
    getItem(k) { return Object.prototype.hasOwnProperty.call(this, k) ? this[k] : null; }
    setItem(k, v) { this[k] = String(v); }
    removeItem(k) { delete this[k]; }
    clear() { for (const k of Object.keys(this)) delete this[k]; }
    key(i) { return Object.keys(this)[i] ?? null; }
    get length() { return Object.keys(this).length; }
}
for (const m of ['getItem', 'setItem', 'removeItem', 'clear', 'key']) {
    Object.defineProperty(MemStorage.prototype, m, { enumerable: false });
}

const SUPA = 'https://auth-sim.invalid';
const STORE_KEY = 'sb-taki-auth';
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const decode = (jwt) => JSON.parse(Buffer.from(String(jwt).split('.')[1], 'base64url').toString());
const USERS = {
    'u-A': { id: 'u-A', email: 'a@test.invalid', phone: '0500000001', name: 'حساب أ', user_type: 'seller' },
    'u-B': { id: 'u-B', email: 'b@test.invalid', phone: '0500000002', name: 'حساب ب', user_type: 'admin' },
};
let sessionSeq = 0;
// `jwtTtlSec` ⇒ انتهاءُ الرمز كما يراه **الخادم**؛ و`ttlSec` ⇒ كما يحفظه الجهاز
// (`expires_at`). اختلافُهما = ساعةُ جهازٍ متأخّرة. و`sid` يُمرَّر عند التجديد:
// GoTrue يُبقي معرّفَ الجلسة نفسَه، وإبطالُها يُسقط كلَّ رموز تحديثها.
function makeTokens(u, ttlSec = 3600, sid = `sess-${++sessionSeq}`, jwtTtlSec = ttlSec) {
    const now = Math.floor(Date.now() / 1000);
    const payload = { sub: u.id, aud: 'authenticated', role: 'authenticated', exp: now + jwtTtlSec, iat: now,
        iss: `${SUPA}/auth/v1`, session_id: sid };
    return { access_token: `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u(payload)}.c2ln`,
        refresh_token: `rt-${u.id}-${sid}`, expires_in: ttlSec, expires_at: now + ttlSec, token_type: 'bearer' };
}
const gotrueUser = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, phone: u.phone,
    app_metadata: { provider: 'email' }, user_metadata: { name: u.name, user_type: u.user_type },
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', identities: [] });

function child(name) {
    process.exitCode = 1;
    const WATCHDOG = setTimeout(() => {
        console.error(`✗ [${name}] تجمّدت الحالة كلُّها — لم تكتمل خلال ٢٠ ثانية`);
        process.exit(1);
    }, 20000);

    // ── بيئةُ المتصفّح ─────────────────────────────────────────────────────
    const storage = new MemStorage();
    const winListeners = {};
    let reloads = 0;
    globalThis.window = {
        localStorage: storage,
        location: Object.assign(new URL('https://www.takisa.net/register'), { reload: () => { reloads++; } }),
        history: { replaceState() {} },
        addEventListener(t, cb) { (winListeners[t] ||= []).push(cb); },
        removeEventListener(t, cb) { winListeners[t] = (winListeners[t] || []).filter((x) => x !== cb); },
        dispatchEvent() { return true; },
    };
    globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
    globalThis.localStorage = storage;
    globalThis.BroadcastChannel = undefined;     // تبويبٌ واحد
    process.env.SUPABASE_URL = SUPA;
    process.env.SUPABASE_ANON_KEY = 'anon-key-test';

    // ── الخادمُ الوهميّ ────────────────────────────────────────────────────
    const lat = { default: 15 };                 // ساقُ الطلب: يبلغ الخادمَ متأخّراً (ثمّ يُعالَج)
    const latResp = {};                          // ساقُ الردّ: عُولج فوراً وتأخّر ردُّه
    const mockOpts = { hideApiVersion: false };  // ترويسةُ الإصدار محجوبةٌ عن المتصفّح (CORS)
    const revoked = new Map();                   // session_id ⇒ scope
    const requests = [];
    let inflight = 0;
    const json = (status, body, extra = {}) => new Response(body === null ? null : JSON.stringify(body),
        { status, headers: { 'content-type': 'application/json', ...extra } });
    // كما GoTrue (قِيس على الإنتاج): طلبٌ يحمل `X-Supabase-Api-Version` ⇒ الشكلُ الجديد
    // `{code,message}` ومعه ترويسةُ الإصدار في الردّ؛ وبلاها ⇒ الشكلُ القديم. والمتصفّحُ لا
    // يُري الترويسةَ للمكتبة إلّا إن سمح بها CORS — وإخفاؤها (`hideApiVersion`) يُحاكي ذلك.
    const gotrueError = (rec, status, code, message) => {
        const body = rec.versioned ? { code, message } : { code: status, error_code: code, msg: message };
        rec.hiddenVersion = mockOpts.hideApiVersion;
        return json(status, body, mockOpts.hideApiVersion ? {} : { 'x-supabase-api-version': '2024-01-01' });
    };
    globalThis.fetch = async (input, init = {}) => {
        const url = new URL(typeof input === 'string' ? input : input.url);
        const method = (init.method || 'GET').toUpperCase();
        const h = new Headers(init.headers);
        const bearer = (h.get('authorization') || '').replace(/^Bearer\s+/i, '');
        const route = `${method} ${url.pathname}`;
        const rec = { route, search: url.search, bearer, versioned: (h.get('x-supabase-api-version') || '') >= '2024-01-01' };
        requests.push(rec);
        if (url.origin !== SUPA) throw new Error(`[mock] شبكةٌ حقيقيّةٌ مرفوضة: ${url.href}`);
        inflight++;
        try {
        const grant = url.searchParams.get('grant_type') || '';
        const key = `${route}${grant ? ':' + grant : ''}`;
        await new Promise((r) => setTimeout(r, lat[key] ?? lat[route] ?? lat.default));
        const res = (() => {
        // كما Kong (قِيس على الإنتاج: ٤٠١ «No API key found in request»): كلُّ مسارٍ هنا يحرسه `key-auth`.
        if (!h.get('apikey')) { rec.result = 'no_apikey'; return json(401, { message: 'No API key found in request' }); }
        const body = init.body ? JSON.parse(init.body) : null;
        if (route === 'GET /auth/v1/user') {
            const p = decode(bearer);
            if (revoked.has(p.session_id)) return gotrueError(rec, 403, 'session_not_found', 'Session not found');
            return json(200, gotrueUser(USERS[p.sub]));
        }
        if (route === 'POST /auth/v1/token' && grant === 'password') {
            const u = Object.values(USERS).find((x) => x.email === body.email);
            if (!u) return gotrueError(rec, 400, 'invalid_credentials', 'Invalid login credentials');
            return json(200, { ...makeTokens(u), user: gotrueUser(u) });
        }
        if (route === 'POST /auth/v1/token' && grant === 'refresh_token') {
            const parts = String(body.refresh_token).split('-');          // rt-<u-X>-<sess-N>
            const u = USERS[parts.slice(1, 3).join('-')];
            const sid = parts.slice(3).join('-');
            if (revoked.has(sid)) {                                         // جلسةٌ أُبطلت لا تُجدَّد
                rec.result = 'refresh_token_not_found';
                return gotrueError(rec, 400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
            }
            rec.result = 'refreshed';
            return json(200, { ...makeTokens(u, 3600, sid), user: gotrueUser(u) });
        }
        if (route === 'POST /auth/v1/logout') {
            const p = decode(bearer);
            // كما GoTrue: رمزٌ منتهٍ يُرفض قبل أيّ شيء (`parseJWTClaims`) — والنصُّ والرمزُ
            // كما قِيسا على الإنتاج (`bad_jwt` · 403).
            if (p.exp <= Math.floor(Date.now() / 1000)) {
                rec.result = 'bad_jwt';
                return gotrueError(rec, 403, 'bad_jwt',
                    'invalid JWT: unable to parse or verify signature, token has invalid claims: token is expired');
            }
            if (revoked.has(p.session_id)) { rec.result = 'session_not_found'; return gotrueError(rec, 403, 'session_not_found', 'Session not found'); }
            rec.result = 'revoked';
            revoked.set(p.session_id, url.searchParams.get('scope') || 'global');
            return new Response(null, { status: 204 });
        }
        if (route === 'POST /functions/v1/phone-login') {
            const u = Object.values(USERS).find((x) => x.phone === body.phone);
            if (!u) return json(400, { ok: false, error: 'invalid_credentials' });
            const t = makeTokens(u);
            return json(200, { ok: true, session: { access_token: t.access_token, refresh_token: t.refresh_token } });
        }
        if (route === 'GET /rest/v1/users') {
            const u = USERS[(url.searchParams.get('id') || '').replace(/^eq\./, '')];
            return json(200, u ? [{ id: u.id, name: u.name, user_type: u.user_type }] : []);
        }
        if (url.pathname.startsWith('/rest/v1/')) return json(200, []);
        throw new Error(`[mock] مسارٌ غيرُ معرَّف: ${route}`);
        })();
        const back = latResp[key] ?? latResp[route] ?? 0;
        if (back) await new Promise((r) => setTimeout(r, back));
        return res;
        } finally { inflight--; }
    };

    const storeSession = (uid, ttlSec, jwtTtlSec = ttlSec) => {
        const t = makeTokens(USERS[uid], ttlSec, undefined, jwtTtlSec);
        storage.setItem(STORE_KEY, JSON.stringify({ ...t, user: gotrueUser(USERS[uid]) }));
        return decode(t.access_token).session_id;
    };
    const storedSid = () => { const raw = storage.getItem(STORE_KEY); return raw ? decode(JSON.parse(raw).access_token).session_id : null; };
    const storedUid = () => { const raw = storage.getItem(STORE_KEY); return raw ? JSON.parse(raw).user?.id : null; };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    // هدوءُ الشبكة: لا طلبَ طائرٌ طوالَ `quietMs` — بسقف. نومٌ ثابتٌ (كان ٧٠٠ م.ث) أقصرُ
    // من سلسلة «إبطالٍ ثمّ خروجٍ متأخّر» (٤٠٠ + ٤٠٠)، فمرّ بها كسرٌ يمحو الجلسةَ الأحدث.
    async function settle(quietMs = 150, capMs = 8000) {
        const t0 = Date.now();
        let quietSince = null;
        while (Date.now() - t0 < capMs) {
            await sleep(10);
            if (inflight > 0) quietSince = null;
            else if (quietSince === null) quietSince = Date.now();
            else if (Date.now() - quietSince >= quietMs) return true;
        }
        return false;
    }
    const IMP_KEY = 'TAKI_IMPERSONATION_SESSION';
    const backupAdmin = () => {                    // نسخةُ المدير كما يكتبها `startImpersonating`
        const t = makeTokens(USERS['u-B']);
        storage.setItem(IMP_KEY, JSON.stringify({ adminAccessToken: t.access_token, adminRefreshToken: t.refresh_token,
            adminId: 'u-B', adminName: 'حساب ب', targetId: 'u-A', startedAt: '2026-12-17T00:00:00Z' }));
        return decode(t.access_token).session_id;
    };
    async function within(p, ms) {
        let timer;
        const r = await Promise.race([
            Promise.resolve(p).then((v) => ({ done: true, v }), (e) => ({ done: true, err: e })),
            new Promise((res) => { timer = setTimeout(() => res({ done: false }), ms); }),
        ]);
        clearTimeout(timer);
        return r;
    }

    // الحالةُ التي تحتاج جلسةً مخزّنةً عند الإقلاع تضعها قبل تحميل العميل.
    if (/^relogin|^visibility/.test(name)) storeSession('u-A', 3600);
    if (name === 'signed-out-honored') storeSession('u-A', 60);           // ٦٠ ث ⇒ داخل هامش التجديد
    if (/^revoke-expired/.test(name)) storeSession('u-A', 3600, -60);    // الجهازُ: ساعةٌ باقية · الخادمُ: انتهى منذ دقيقة
    if (name === 'impersonation-logout' || name === 'drop-backup') storeSession('u-A', 3600);   // جلسةُ التنكّر: المديرُ ب «يتصفّح كـ» أ

    const { authService, dropImpersonationBackup } = require(path.join(OUT, 'services/authService.js'));
    const { supabase, storedTokens } = require(path.join(OUT, 'services/supabaseClient.js'));
    const { createAuthListener, optimisticProfileOf } = require(path.join(OUT, 'context/authListener.js'));

    // ── نسخةُ `AppContext`: الحالةُ والمصبّ كما في التطبيق ─────────────────
    const app = { user: null, hydrated: { current: null }, identity: [], hydrations: [], events: [],
        signedOut: 0, snapshots: {}, errors: [], hydrateCalls: 0 };
    const sink = {
        hydrated: app.hydrated,
        onIdentityChange: (uid) => app.identity.push(uid),
        onSignedOut: () => { app.user = null; authService.setUser(null); app.snapshots = {}; app.signedOut++; },
        onSessionUser: (u) => {
            const o = optimisticProfileOf(u);
            app.user = app.user && app.user.id === o.id ? app.user : { ...o, optimistic: true };
            authService.setUser(o);
        },
        // مثلُ `hydrate` في `AppContext`: صفُّ الحساب (REST ⇐ `getSession` ⇐ القفل)
        // ثمّ نداءُ حالةِ الحساب ثمّ القوائمُ في الخلفية — وكلُّ كتابةٍ تسأل `isCurrent`.
        hydrate: async (u, isCurrent) => {
            app.hydrateCalls++;
            const { data: row } = await supabase.from('users').select('*').eq('id', u.id).maybeSingle();
            if (!isCurrent()) return;
            if (row) app.user = { id: row.id, name: row.name, userType: row.user_type, canonical: true };
            await supabase.rpc('get_my_account_status');
            if (!isCurrent()) return;
            app.hydrations.push(u.id);
            supabase.from('bookings').select('*').then(() => { if (isCurrent()) app.snapshots['bk_' + u.id] = true; });
        },
        onError: (e) => app.errors.push(String(e && e.message || e)),
    };
    // كما في التطبيق: يُسجَّل بعد أوّل رسمٍ (`useEffect` + استيرادٌ ديناميكيّ).
    const register = () => {
        supabase.auth.onAuthStateChange((event, session) => { app.events.push(`${event}:${session?.user?.id || '-'}`); });
        supabase.auth.onAuthStateChange(createAuthListener(sink));
    };
    const lockFree = () => supabase.auth.lockAcquired === false && supabase.auth.pendingInLock.length === 0;
    const lockState = () => `lockAcquired=${supabase.auth.lockAcquired} · pendingInLock=${supabase.auth.pendingInLock.length}`;
    const logoutLikeApp = () => { app.user = null; authService.logout().catch(() => {}); };   // `AppContext.logout`: لا يُنتظر
    const login = (mode, uid) => authService.signInWithPassword(mode === 'phone' ? USERS[uid].phone : USERS[uid].email, 'pw', mode);
    const dataFetch = () => supabase.rpc('browse_bookings', { p_scope: 'buyer' });     // ما تفعله صفحةُ الحجوزات

    const checks = [];
    const check = (label, pass, hint) => checks.push({ label, pass: !!pass, hint: pass ? '' : hint });
    const finish = () => {
        console.log('RESULT ' + JSON.stringify(checks));
        clearTimeout(WATCHDOG);
        process.exitCode = 0;
        setTimeout(() => process.exit(0), 10);
    };

    const coldStart = async () => {
        const s0 = await within(supabase.auth.getSession(), STEP_MS);        // `initData` يحمّل الحسابَ بنفسه
        app.hydrated.current = s0.v?.data?.session?.user?.id || null;
        if (app.hydrated.current) app.user = { id: app.hydrated.current, canonical: true };
        await sleep(30); register(); await sleep(30);
        return s0.done;
    };

    (async () => {
        try {
            if (name.startsWith('relogin:')) {
                const [, modeA, modeB] = name.split(':');
                const steps = [];
                const step = async (label, p) => { const r = await within(p, STEP_MS); steps.push({ label, done: r.done, lock: lockState() }); return r; };
                check('إقلاعٌ باردٌ بجلسةٍ مخزّنة', await coldStart(), 'الإقلاعُ نفسُه تجمّد');
                await step('جلبُ بياناتٍ بعد الإقلاع', dataFetch());
                logoutLikeApp(); await sleep(300);
                await step(`دخولُ الحساب ب (${modeB})`, login(modeB, 'u-B'));
                await sleep(200);   // المستخدمُ ينظر إلى لوحته قبل أن يخرج
                await step('جلبُ بياناتٍ للحساب ب', dataFetch());
                logoutLikeApp(); await sleep(300);
                await step(`دخولُ الحساب أ ثانيةً (${modeA})`, login(modeA, 'u-A'));
                await sleep(200);
                await step('جلبُ بياناتٍ للحساب أ', dataFetch());
                for (const s of steps) check(`${s.label} ينتهي`, s.done, `تجمّد ${STEP_MS} م.ث — ${s.lock}`);
                check('والقفلُ حرٌّ في الختام', lockFree(), `القفلُ ما زال محجوزاً — ${lockState()}`);
                check('والحسابُ أ محمَّلٌ من صفّه الحقيقيّ (لا الهويّة المتفائلة)',
                    app.user && app.user.id === 'u-A' && app.user.canonical && app.user.userType === 'seller',
                    `الشاشةُ: ${JSON.stringify(app.user)} — تاجرٌ يظهر بشريط مشترٍ`);
                check('وكلٌّ من الحسابين حُمِّل مرّةً عند دخوله',
                    app.hydrations.join(',') === 'u-B,u-A', `التحميلات: ${app.hydrations.join(',') || '(لا شيء)'}`);
                check('والتخزينُ يحمل جلسةَ الحساب أ', storedUid() === 'u-A', `التخزين: ${storedUid()}`);
                check('وبلا خطأٍ في المستمع', app.errors.length === 0, app.errors.join(' | '));
            } else if (name === 'visibility') {
                // `initData` لم يُنهِ تحميلَه (شبكةٌ متقطّعة) ⇒ المعرّفُ غيرُ محجوز
                await coldStart();
                app.hydrated.current = null;
                for (const cb of winListeners.visibilitychange || []) cb();   // العودةُ من الخلفية
                await sleep(100);
                const r = await within(dataFetch(), STEP_MS);
                await sleep(200);
                check('العودةُ من الخلفية تبثّ SIGNED_IN تحت القفل', app.events.filter((e) => e === 'SIGNED_IN:u-A').length >= 1,
                    `الأحداث: ${app.events.join(' → ')} — الحالةُ لا تختبر ما تدّعيه`);
                check('وجلبُ البيانات بعدها ينتهي', r.done, `تجمّد — ${lockState()}`);
                check('والتحميلُ وقع (خارج القفل)', app.hydrations.includes('u-A'), `التحميلات: ${app.hydrations.join(',') || '(لا شيء)'}`);
                check('والقفلُ حرّ', lockFree(), lockState());
            } else if (name === 'stale-hydration') {
                await coldStart();                                   // زائرٌ بلا جلسة
                lat['GET /rest/v1/users'] = 600;                     // صفُّ الحساب بطيء
                const r = await within(login('email', 'u-A'), STEP_MS);
                await sleep(100);                                    // التحميلُ المؤجَّل بدأ وينتظر الصفّ
                const startedBeforeLogout = app.hydrateCalls;
                logoutLikeApp();
                await sleep(1200);                                   // يصل الصفُّ المتأخّر بعد الخروج
                check('الدخولُ ينتهي', r.done, 'تجمّد');
                check('والتحميلُ بدأ قبل الخروج (وإلّا فالحالةُ لا تختبر شيئاً)', startedBeforeLogout === 1,
                    `نداءاتُ التحميل قبل الخروج: ${startedBeforeLogout}`);
                check('وصفٌّ متأخّرٌ لا يُرجع الحسابَ إلى شاشةٍ خرج منها', app.user === null,
                    `الشاشةُ بعد الخروج: ${JSON.stringify(app.user)}`);
                check('ولا تُكتب قوائمُه بعد الخروج', Object.keys(app.snapshots).length === 0,
                    `كُتب: ${Object.keys(app.snapshots).join(',')}`);
            } else if (name === 'signed-out-honored') {
                // جلسةٌ داخل هامش التجديد ⇒ تجديدٌ طائرٌ على شبكةٍ بطيئة، ثمّ نقرُ «خروج»
                // 🪤 والبطءُ في ساقِ **الردّ**: الخادمُ جدّد قبل أن يبلغه الإبطال. فلو تأخّر
                //    الطلبُ نفسُه لأبطل الخروجُ الجلسةَ أوّلاً فرُفض التجديد — كما يفعل GoTrue
                //    حقّاً، وكما صار الخادمُ الوهميُّ يفعل — فلا يقع `TOKEN_REFRESHED` أصلاً.
                latResp['POST /auth/v1/token:refresh_token'] = 400;
                await coldStart();
                const refreshing = supabase.auth.refreshSession();
                await sleep(50);
                logoutLikeApp();
                await within(refreshing, STEP_MS);
                await sleep(800);
                const stored = storage.getItem(STORE_KEY);
                check('الحالةُ تختبر ما تدّعيه: SIGNED_OUT وصل بعد التجديد',
                    app.events.indexOf('SIGNED_OUT:-') > app.events.indexOf('TOKEN_REFRESHED:u-A') && app.events.includes('TOKEN_REFRESHED:u-A'),
                    `الأحداث: ${app.events.join(' → ')}`);
                check('لا «دخولَ شبح»: الشاشةُ تطابق التخزين',
                    (app.user === null) === (stored === null),
                    `الشاشة: ${JSON.stringify(app.user)} · التخزين: ${stored ? 'فيه جلسة' : 'بلا جلسة'}`);
                check('والنتيجةُ خروجٌ فعليّ', app.user === null && stored === null, `الشاشة: ${JSON.stringify(app.user)}`);
            } else if (name === 'revoke') {
                await coldStart();
                await within(login('email', 'u-A'), STEP_MS);
                const sidA = storedSid();
                lat['POST /auth/v1/logout'] = 400;                   // الإبطالُ بطيء — والخروجُ لا ينتظره
                const t0 = Date.now();
                logoutLikeApp();
                const r = await within(login('email', 'u-B'), STEP_MS);   // دخولٌ سريعٌ بعده
                const tLogin = Date.now() - t0;
                const sidB = storedSid();
                const quiet = await settle();
                check('والشبكةُ هدأت قبل الفحص (وإلّا فالفحصُ مبكّر)', quiet, `طلباتٌ طائرة: ${inflight}`);
                check('الخروجُ يُبطل جلسةَ هذا الجهاز على الخادم', revoked.has(sidA),
                    `جلساتٌ مُبطَلة: ${[...revoked.keys()].join(',') || '(لا شيء)'} — رمزُ التحديث يبقى صالحاً بعد الخروج`);
                check('وبنطاق local وحده (لا كلّ أجهزة الحساب)', revoked.get(sidA) === 'local',
                    `النطاق: ${revoked.get(sidA)}`);
                check('والدخولُ التالي لا ينتظر نداءَ الإبطال', r.done && tLogin < 350,
                    `استغرق الدخولُ ${tLogin} م.ث والإبطالُ ٤٠٠`);
                check('والجلسةُ الأحدث لم تُمسّ', sidB && !revoked.has(sidB) && storedUid() === 'u-B',
                    `ب: ${sidB} · مُبطَلة: ${[...revoked.keys()].join(',')}`);
                check('ولا إعادةَ تحميلٍ للصفحة', reloads === 0, `أُعيد التحميل ${reloads} مرّة`);
                const refreshes = requests.filter((q) => q.route === 'POST /auth/v1/token' && /refresh_token/.test(q.search)).length;
                check('ولا تجديدَ حين يكون الرمزُ صالحاً', refreshes === 0, `طلباتُ تجديد: ${refreshes}`);
            } else if (name === 'revoke-expired') {
                // ساعةُ الجهاز متأخّرة: التخزينُ يقول «صالحٌ ساعةً» فلا تجدّده المكتبة،
                // والخادمُ يراه منتهياً. (وهو أيضاً حالُ جهازٍ فشل تجديدُه بلا شبكةٍ ثمّ عاد.)
                await coldStart();
                const sidA = storedSid();
                logoutLikeApp();
                await settle();
                const outs = requests.filter((q) => q.route === 'POST /auth/v1/logout');
                check('الحالةُ تختبر ما تدّعيه: الرمزُ المخزَّن رُفض لانتهائه (`bad_jwt`)',
                    outs[0] && outs[0].result === 'bad_jwt',
                    `نتائجُ الإبطال: ${outs.map((q) => q.result).join(' → ') || '(لا طلب)'}`);
                check('الخروجُ يُبطل جلسةَ هذا الجهاز ولو انتهى رمزُها', revoked.has(sidA),
                    `مُبطَلة: ${[...revoked.keys()].join(',') || '(لا شيء)'} — جلسةٌ حيّةٌ على الخادم بعد «تسجيل الخروج»`);
                check('وبنطاق local وحده', revoked.get(sidA) === 'local', `النطاق: ${revoked.get(sidA)}`);
                check('والتجديدُ لم يُعِد الجلسةَ إلى الجهاز',
                    storage.getItem(STORE_KEY) === null && app.user === null && !app.events.includes('TOKEN_REFRESHED:u-A'),
                    `التخزين: ${storage.getItem(STORE_KEY) ? 'فيه جلسة' : 'فارغ'} · الشاشة: ${JSON.stringify(app.user)} · الأحداث: ${app.events.join(' → ')}`);
                check('ولا إعادةَ تحميلٍ للصفحة', reloads === 0, `أُعيد التحميل ${reloads} مرّة`);
            } else if (name === 'revoke-expired-hidden-version') {
                // ⑧ إعدادُ CORS لا يُري `X-Supabase-Api-Version` ⇒ المكتبةُ لا تقرأ `code`
                //    من الشكل الجديد فيصل الخطأُ بلا رمز. والإبطالُ يجب ألّا يتوقّف بصمت.
                mockOpts.hideApiVersion = true;
                await coldStart();
                const sidA = storedSid();
                logoutLikeApp();
                await settle();
                const outs = requests.filter((q) => q.route === 'POST /auth/v1/logout');
                check('الحالةُ تختبر ما تدّعيه: رُفض بالشكل الجديد والترويسةُ محجوبة',
                    outs[0] && outs[0].result === 'bad_jwt' && outs[0].versioned && outs[0].hiddenVersion,
                    `أوّلُ إبطال: ${JSON.stringify(outs[0] || null)}`);
                check('والجلسةُ تُبطَل ولو لم تُقرأ ترويسةُ الإصدار', revoked.get(sidA) === 'local',
                    `مُبطَلة: ${[...revoked.keys()].join(',') || '(لا شيء)'} — رمزُ الخطأ لم يُقرأ فتوقّف الإبطالُ بصمت`);
                check('والتجديدُ لم يُعِد الجلسةَ إلى الجهاز', storage.getItem(STORE_KEY) === null,
                    'التخزينُ فيه جلسة');
            } else if (name === 'impersonation-logout') {
                // ⑨ المديرُ ب «يتصفّح كـ» التاجر أ ثمّ يخرج: الجهازُ يحمل جلستين.
                const sidAdmin = backupAdmin();
                await coldStart();
                const sidImp = storedSid();
                const st = storedTokens();
                check('ويقرأ `storedTokens` صاحبَ الجلسة من رمزها (`uid`)', st && st.uid === 'u-A',
                    `uid: ${st && st.uid}`);
                logoutLikeApp();
                check('ونسخةُ المدير تُمحى في لحظة النقر', storage.getItem(IMP_KEY) === null, 'بقيت في التخزين');
                const quiet = await settle();
                check('والشبكةُ هدأت قبل الفحص', quiet, `طلباتٌ طائرة: ${inflight}`);
                check('الخروجُ يُبطل جلسةَ التنكّر', revoked.get(sidImp) === 'local',
                    `مُبطَلة: ${JSON.stringify([...revoked])}`);
                check('ويُبطل نسخةَ جلسة المدير — لا تبقى حيّةً على الخادم بلا حامل', revoked.get(sidAdmin) === 'local',
                    `مُبطَلة: ${JSON.stringify([...revoked])} — المديرُ ${sidAdmin}`);
                check('والجهازُ بلا جلسة', storage.getItem(STORE_KEY) === null && app.user === null, 'بقيت جلسة');
                check('ولا إعادةَ تحميلٍ للصفحة', reloads === 0, `أُعيد التحميل ${reloads} مرّة`);
            } else if (name === 'drop-backup') {
                // ⑩ ما يناديه مستمعُ `SIGNED_OUT` في `AppContext` — والمكتبةُ ممسكةٌ بالقفل.
                const sidAdmin = backupAdmin();
                await coldStart();
                const sidCur = storedSid();
                const before = requests.length;
                dropImpersonationBackup();
                check('النسخةُ تُمحى فوراً', storage.getItem(IMP_KEY) === null, 'بقيت في التخزين');
                check('ولا طلبَ شبكةٍ داخل النداء نفسِه (لا يجري داخل الحدث)', requests.length === before,
                    `طلباتٌ داخل النداء: ${requests.slice(before).map((q) => q.route).join(' · ')}`);
                await settle();
                check('ثمّ تُبطَل جلسةُ المدير بعد الحدث', revoked.get(sidAdmin) === 'local',
                    `مُبطَلة: ${JSON.stringify([...revoked])}`);
                check('ولا تُمسّ الجلسةُ الحاليّة', !revoked.has(sidCur) && storedUid() === 'u-A',
                    `مُبطَلة: ${JSON.stringify([...revoked])} · التخزين: ${storedUid()}`);
                dropImpersonationBackup();
                await settle();
                check('ونداءٌ بلا نسخةٍ لا يفعل شيئاً', revoked.size === 1, `مُبطَلة: ${JSON.stringify([...revoked])}`);
            } else if (name === 'identity') {
                // المستمعُ وحده، بأحداثٍ مصنوعة — عقودُ الهويّة والتحميل
                const ids = []; let hydrations = 0; const deferred = [];
                const h = { current: null };
                const L = createAuthListener({ hydrated: h, onIdentityChange: (u) => ids.push(u), onSignedOut: () => {},
                    onSessionUser: () => {}, hydrate: () => { hydrations++; }, defer: (fn) => deferred.push(fn) });
                const sess = (uid) => ({ user: { id: uid, user_metadata: {} } });
                const ret = L('INITIAL_SESSION', null);
                check('المستمعُ لا يُرجع وعداً (المكتبةُ تنتظره ممسكةً بالقفل)', ret === undefined, `أرجع: ${typeof ret}`);
                check('الزائرُ المجهولُ ليس «تبدّلاً»', ids.length === 0, `تبدّلات: ${JSON.stringify(ids)}`);
                L('SIGNED_IN', sess('u-A')); L('TOKEN_REFRESHED', sess('u-A')); L('SIGNED_IN', sess('u-A')); L('USER_UPDATED', sess('u-A'));
                check('دخولٌ ثمّ تجديدٌ وتكرار ⇒ تبدّلٌ واحد', JSON.stringify(ids) === '["u-A"]', `تبدّلات: ${JSON.stringify(ids)}`);
                check('والتحميلُ لا يقع داخل الحدث', hydrations === 0 && deferred.length === 1, `داخل الحدث: ${hydrations} · مؤجَّل: ${deferred.length}`);
                deferred.splice(0).forEach((f) => f()); await sleep(0);
                check('ومرّةً واحدةً لكلّ دخول', hydrations === 1, `حُمِّل ${hydrations} مرّة`);
                L('SIGNED_OUT', null); L('SIGNED_IN', sess('u-A'));
                deferred.splice(0).forEach((f) => f()); await sleep(0);
                check('والخروجُ ثمّ نفسُ الحساب ⇒ يُحمَّل من جديد', hydrations === 2 && JSON.stringify(ids) === '["u-A",null,"u-A"]',
                    `حُمِّل ${hydrations} · تبدّلات ${JSON.stringify(ids)}`);
                L('SIGNED_IN', sess('u-B')); L('SIGNED_OUT', null);
                deferred.splice(0).forEach((f) => f()); await sleep(0);
                check('وتحميلٌ تجاوزه خروجٌ قبل موعده لا يبدأ', hydrations === 2, `حُمِّل ${hydrations}`);
                h.current = 'u-Z'; L('SIGNED_OUT', null);     // بلا تبدّل هويّة (المجهولُ يخرج ثانيةً)
                check('والخروجُ يُسقط حجزَ التحميل ولو بلا تبدّل هويّة', h.current === null, `بقي محجوزاً: ${h.current}`);
                h.current = 'u-C'; L('SIGNED_IN', sess('u-C'));
                check('وحسابٌ حمّله الإقلاعُ لا يُعاد تحميلُه', deferred.length === 0, `مؤجَّل: ${deferred.length}`);
                // 🔴 v17.24 — الإقلاعُ بحسابٍ محفوظ ليس «تبدّلاً»: كلُّ طلبٍ قبله خرج بالجلسة
                //    نفسِها، وتفريغُ الذاكرة عنده يمحو جوابَ الإقلاع الطائر فيُعاد.
                const ids2 = [];
                const L2 = createAuthListener({ hydrated: { current: null }, onIdentityChange: (u) => ids2.push(u),
                    onSignedOut: () => {}, onSessionUser: () => {}, hydrate: () => {}, defer: () => {} });
                L2('INITIAL_SESSION', sess('u-boot')); L2('SIGNED_IN', sess('u-boot')); L2('TOKEN_REFRESHED', sess('u-boot'));
                check('والإقلاعُ بحسابٍ محفوظ ليس «تبدّلاً» — ولا دخولُ الحساب نفسِه بعده', ids2.length === 0,
                    `تبدّلات: ${JSON.stringify(ids2)}`);
                L2('SIGNED_OUT', null); L2('SIGNED_IN', sess('u-other'));
                check('والخروجُ بعده ثمّ حسابٌ آخر تبدّلان', JSON.stringify(ids2) === '[null,"u-other"]',
                    `تبدّلات: ${JSON.stringify(ids2)}`);
            } else {
                check('حالةٌ معروفة', false, `لا حالةَ بهذا الاسم: ${name}`);
            }
        } catch (e) {
            check('الحالةُ اكتملت بلا استثناء', false, String(e && e.stack || e));
        }
        finish();
    })();
}

if (process.argv[2] === '--run') child(process.argv[3]);
else parent();
