#!/usr/bin/env node
/**
 * test-send-push.js — مُرسِلُ الإشعارات بقنواته الثلاث، كما يُنشر على جدة (v17.40)
 * ═══════════════════════════════════════════════════════════════════════════════
 * «اشعارات التطبيق لا تعمل» (ناصر، ١٩ ديسمبر ٢٠٢٦): لم يكن في المُرسِل إلّا المتصفّح.
 *
 * الدالّةُ تُشغَّل بنصّها، وأبل وجوجل وهميّان يتحقّقان كما يتحقّقان: توقيعُ أبل يُفكّ بالمفتاح
 * العامّ، وتوقيعٌ ثانٍ مختلفٌ يُردّ بـ`429` كما في وثيقتها، وجوجل لا تقبل إلّا الرمزَ الذي أصدرته.
 * (وقِيست الدالّةُ نفسُها على مشغّل دوالّ جدة بإصداره، وأبل الوهميّةُ لا تتكلّم إلّا HTTP/2 — ٢٣ فحصاً، progress.md.)
 *
 *   ① الباب: السرُّ أوّلاً.                      ② لا يُطرق إلّا خادمُ إشعاراتٍ معروف.
 *   ③ أبل: الترويساتُ والتوقيعُ الواحد.          ④ جوجل: الرسالةُ والرمزُ المخزَّن.
 *   ⑤ يُمحى الميّتُ وحده، ولا يُمحى جهازٌ لعطلٍ عندنا.   ⑥ كلُّ تعذّرٍ له اسم، ولا يخرج رمزُ جهاز.
 *   ⑦ اللغةُ والطول.                             ⑧ فحصُ المفتاحين قبل فتح القناة.
 * 🪤 ولكلّ فحصٍ كسرتُه في آخر الملفّ.
 */
process.exitCode = 1;
/* global Request, Response, URLSearchParams, AbortSignal, DOMException */
const crypto = require('crypto');
const nist = require('@noble/curves/nist.js');
const { loadEdgeSource, readEdgeSource, post, strictAdmin } = require('./lib/edgeFn');
const { makeBreakOf } = require('./lib/breakOf');
const { read } = require('./lib/realModules');

const FN = 'supabase/functions/send-push/index.ts';
let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── المفاتيحُ والخوادم ─────────────────────────────────────────────────────────
const pem = (k, type) => k.export({ type, format: 'pem' });
const APPLE = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const OTHER = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const GOOGLE = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const SECRETS = [
    { key: 'apns_key_p8', value: pem(APPLE.privateKey, 'pkcs8') },
    { key: 'apns_key_id', value: 'KEY1234567' },
    { key: 'apns_team_id', value: 'TEAM123456' },
    { key: 'fcm_service_account', value: JSON.stringify({ project_id: 'taki-lab', client_email: 'x@taki-lab.iam.gserviceaccount.com', private_key: pem(GOOGLE.privateKey, 'pkcs8') }) },
    { key: 'push_shared_secret', value: 'لا يُقرأ هنا' },
];
const jwt = (token, key, ec) => {
    const [h, c, s] = String(token).split('.');
    const ok = crypto.verify('sha256', Buffer.from(`${h}.${c}`), ec ? { key, dsaEncoding: 'ieee-p1363' } : key, Buffer.from(s ?? '', 'base64url'));
    return ok ? { head: JSON.parse(Buffer.from(h, 'base64url')), claims: JSON.parse(Buffer.from(c, 'base64url')) } : null;
};

const T0 = Date.parse('2026-12-24T08:00:00Z');      // أوّلُ نافذةٍ من أربعين دقيقة
const MIN = 60_000;
const U = 'u1', SECRET = 'سرٌّ-طويل';
const IOS = 'a1'.repeat(32), AND = 'dX:APA91bGOOD0000000000';
const web = (endpoint, last_used_at = '2026-12-24T07:00:00Z') => ({ user_id: U, endpoint, p256dh: 'p', auth: 'a', last_used_at });
const phone = (platform, token, last_used_at = '2026-12-24T07:00:00Z') => ({ user_id: U, platform, token, last_used_at });
const NOTE = { userId: U, titleAr: 'طلبٌ جديد 🎉', titleEn: 'New order', bodyAr: 'وصل «طلب» رقم ١٢٣', bodyEn: 'Order 123', type: 'booking', notifId: 'n1766000000abcde' };

/** أبل وجوجل وخدماتُ المتصفّحات. ما بدأ بـ`dead`/`old`/`bad` جهازٌ له حالُه. */
function makeNet() {
    const net = { seen: [], tokens: new Set(), oauth: 0, slow: false };
    const answer = (status, body) => new Response(body ? JSON.stringify(body) : null, { status });
    const google = (status, name, code) => answer(status, { error: { status: name, details: code ? [{ '@type': 'x' }, { errorCode: code }] : undefined } });
    net.fetch = async (url, init) => {
        const u = new URL(url);
        const body = String(init.body);
        const call = { url: String(url), host: u.host, headers: init.headers, body, signal: init.signal, redirect: init.redirect };
        net.seen.push(call);
        if (net.slow) return new Promise((_, no) => {
            if (init.signal.aborted) no(init.signal.reason);
            init.signal.addEventListener('abort', () => no(init.signal.reason));
        });
        if (net.down) throw new TypeError(`error sending request for url (${url})`);
        if (u.host === 'api.push.apple.com') {
            const token = init.headers.authorization.replace('bearer ', '');
            call.jwt = jwt(token, APPLE.publicKey, true);
            net.tokens.add(token);
            if (!call.jwt || call.jwt.head.kid !== 'KEY1234567' || call.jwt.claims.iss !== 'TEAM123456') return answer(403, { reason: 'InvalidProviderToken' });
            if (net.tokens.size > 1) return answer(429, { reason: 'TooManyProviderTokenUpdates' });
            const device = u.pathname.split('/').pop();
            if (/^(0+|bad.*)$/.test(device)) return answer(400, { reason: 'BadDeviceToken' });
            if (device.startsWith('topic')) return answer(400, { reason: 'DeviceTokenNotForTopic' });
            if (device.startsWith('dead')) return answer(410, { reason: 'Unregistered', timestamp: T0 - MIN });
            if (device.startsWith('old')) return answer(410, { reason: 'Unregistered', timestamp: Date.parse('2026-12-01T00:00:00Z') });
            if (device.startsWith('busy')) return answer(503, { reason: 'ServiceUnavailable' });
            return answer(200);
        }
        if (u.host === 'oauth2.googleapis.com') {
            net.oauth++;
            const j = jwt(new URLSearchParams(body).get('assertion'), GOOGLE.publicKey);
            call.jwt = j;
            return j && j.claims.exp - j.claims.iat === 3600 ? answer(200, { access_token: `AT${net.oauth}`, expires_in: 3599 }) : answer(400, { error: 'invalid_grant' });
        }
        if (u.host === 'fcm.googleapis.com' && u.pathname.startsWith('/v1/')) {
            if (init.headers.authorization !== `Bearer AT${net.oauth}`) return google(401, 'UNAUTHENTICATED');
            const { token } = JSON.parse(body).message;
            if (/^0+$/.test(token)) return google(400, 'INVALID_ARGUMENT', 'INVALID_ARGUMENT');
            if (token.startsWith('gone')) return google(404, 'NOT_FOUND', 'UNREGISTERED');
            if (token.startsWith('other')) return google(403, 'PERMISSION_DENIED', 'SENDER_ID_MISMATCH');
            return answer(200, { name: 'x' });
        }
        return answer(u.pathname.includes('gone') ? 410 : u.pathname.includes('lost') ? 404 : u.pathname.includes('moved') ? 302 : 201);
    };
    return net;
}

const webpush = { default: {
    setVapidDetails: (subject, pub, priv) => { if (!subject || !pub || !priv) throw new Error('No key set'); },
    generateRequestDetails: (sub, payload, o) => ({ endpoint: sub.endpoint, method: 'POST', headers: { TTL: o.TTL, Urgency: o.urgency, p256dh: sub.keys.p256dh, auth: sub.keys.auth }, body: payload }),
} };
const ENV = { PUSH_SHARED_SECRET: SECRET, VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv', SUPABASE_URL: 'http://kong:8000', SUPABASE_SERVICE_ROLE_KEY: 'k' };

/** `AbortSignal.timeout` بمؤقّتٍ يُبقي العمليّةَ حيّة (مؤقّتُ Node لا يُبقيها) — والخطأُ بالاسم نفسِه. */
const soon = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(new DOMException('انتهت المهلة', 'TimeoutError')), ms); return c.signal; };

/** عاملٌ واحدٌ من الدالّة: قاعدتُه وشبكتُه وساعتُه وسجلُّه. */
function worker(src, { rows = {}, env = {}, net = makeNet(), now = T0, secrets = SECRETS } = {}) {
    const logs = [], waits = [];
    const tables = { users: [{ id: U, preferred_lang: 'ar' }], push_subscriptions: [], device_push_tokens: [], app_secrets: secrets, ...rows };
    const db = strictAdmin({ tables });
    const clock = { now };
    class FixedDate extends Date { static now() { return clock.now; } }
    const log = (...a) => logs.push(a.join(' '));
    const handler = loadEdgeSource(src, {
        env: { ...ENV, ...env }, createClient: db.createClient, fetch: net.fetch, label: 'send-push',
        imports: { 'npm:web-push@3.6.7': webpush, 'npm:@noble/curves@2.5.2/nist.js': nist },
        globals: { Date: FixedDate, console: { log, warn: log, error: log }, AbortSignal: { timeout: (ms) => { waits.push(ms); return soon(20); } } },
    });
    const send = (body = NOTE, secret = SECRET) => post(handler, body, { 'x-push-secret': secret === SECRET ? Buffer.from(secret).toString('latin1') : secret });
    return { send, handler, net, tables, db, logs, waits, clock };
}
// الترويساتُ في Node بايتات: السرُّ العربيُّ يُقرأ كما أُرسل
const plain = (o = {}) => ({ ...o, env: { ...o.env, PUSH_SHARED_SECRET: Buffer.from(SECRET).toString('latin1') } });
const run = (src, o) => worker(src, plain(o));
const hosts = (net) => net.seen.map((c) => c.host);

// ── الحالات ───────────────────────────────────────────────────────────────────
async function cases(src) {
    const r = {};
    const everyone = () => ({ push_subscriptions: [web('https://web.push.apple.com/x')], device_push_tokens: [phone('ios', IOS), phone('android', AND)] });

    { // ① الباب
        const w = run(src, { rows: everyone() });
        const wrong = await w.send(NOTE, 'x');
        const none = await post(w.handler, NOTE);
        const get = await w.handler(new Request('http://edge.test/fn'));
        const unset = await worker(src, { rows: everyone(), env: { PUSH_SHARED_SECRET: '' } }).send(NOTE, '');
        const noUser = await w.send({ ...NOTE, userId: '' });
        const noBody = await w.handler(new Request('http://edge.test/fn', { method: 'POST', headers: { 'x-push-secret': Buffer.from(SECRET).toString('latin1') }, body: 'ليس JSON' }));
        r.gate = wrong.status === 401 && wrong.body.error === 'UNAUTHORIZED' && none.status === 401 && get.status === 405
            && unset.status === 503 && unset.body.error === 'PUSH_SECRET_UNSET' && w.net.seen.length === 0;
        r.badRequest = noUser.status === 400 && noBody.status === 400 && w.net.seen.length === 0;
    }
    { // الثلاثةُ معاً
        const w = run(src, { rows: everyone() });
        const a = await w.send();
        const [ios, and, br] = ['api.push.apple.com', 'fcm.googleapis.com', 'web.push.apple.com'].map((h) => w.net.seen.find((c) => c.host === h));
        r.allThree = a.status === 200 && same(a.body, { sent: 3, failed: 0, dropped: 0, lang: 'ar', problems: {} });
        r.ios = !!ios && ios.url === `https://api.push.apple.com/3/device/${IOS}` && ios.headers['apns-topic'] === 'net.takisa.app'
            && ios.headers['apns-push-type'] === 'alert' && ios.headers['apns-priority'] === '10' && ios.headers['apns-collapse-id'] === NOTE.notifId
            && ios.headers['apns-expiration'] === String(T0 / 1000 + 86400)
            && same(JSON.parse(ios.body), { aps: { alert: { title: NOTE.titleAr, body: NOTE.bodyAr }, sound: 'default' }, notifId: NOTE.notifId });
        r.iosSigned = !!ios?.jwt && same(ios.jwt.head, { alg: 'ES256', kid: 'KEY1234567' }) && same(ios.jwt.claims, { iss: 'TEAM123456', iat: T0 / 1000 });
        const m = and && JSON.parse(and.body);
        r.android = !!m && and.url === 'https://fcm.googleapis.com/v1/projects/taki-lab/messages:send' && m.validate_only === false
            && same(m.message, { token: AND, notification: { title: NOTE.titleAr, body: NOTE.bodyAr }, data: { notifId: NOTE.notifId },
                android: { priority: 'HIGH', ttl: '86400s', notification: { channel_id: 'taki', tag: NOTE.notifId } } });
        const oauth = w.net.seen.find((c) => c.host === 'oauth2.googleapis.com');
        r.androidSigned = oauth?.jwt?.claims.scope === 'https://www.googleapis.com/auth/firebase.messaging' && oauth.jwt.claims.aud === 'https://oauth2.googleapis.com/token';
        r.web = !!br && same(JSON.parse(br.body), { title: NOTE.titleAr, body: NOTE.bodyAr, type: 'booking', notifId: NOTE.notifId, data: { url: `/notifications?open=${NOTE.notifId}` } })
            && br.headers.TTL === 86400 && br.redirect === 'manual';
        r.deadline = w.waits.length === 1 && w.net.seen.every((c) => c.signal instanceof AbortSignal)
            && w.waits[0] < Number(/timeout_milliseconds := (\d+)/.exec(read('supabase/schema/10-live-db-logic.sql').slice(read('supabase/schema/10-live-db-logic.sql').indexOf('FUNCTION public.handle_notification_push')))?.[1]) - 500;
    }
    { // ③ عاملان في نافذةٍ واحدة: التوقيعُ نفسُه — والتاليةُ توقيعٌ جديدٌ لم يبلغ ساعة
        const net = makeNet();
        const rows = () => ({ device_push_tokens: [phone('ios', IOS)] });
        const a = await run(src, { rows: rows(), net }).send();
        const b = await run(src, { rows: rows(), net, now: T0 + 39 * MIN }).send();
        const later = makeNet();
        await run(src, { rows: rows(), net: later, now: T0 + 40 * MIN }).send();
        r.oneToken = a.body.sent === 1 && b.body.sent === 1 && net.tokens.size === 1;
        r.freshToken = later.seen[0]?.jwt?.claims.iat === (T0 + 40 * MIN) / 1000;
    }
    { // ④ رمزُ جوجل يُطلب مرّةً ثمّ يُعاد استعمالُه — ويُجدَّد قبل انتهائه
        const w = run(src, { rows: { device_push_tokens: [phone('android', AND)] } });
        await w.send(); await w.send();
        const once = w.net.oauth;
        w.clock.now = T0 + 56 * MIN;
        const late = await w.send();
        r.googleCached = once === 1 && w.net.oauth === 2 && late.body.sent === 1;
    }
    { // ② العناوينُ الغريبة
        const strange = ['http://web.push.apple.com/x', 'https://web.push.apple.com:8443/x', 'https://evil-googleapis.com/x', 'https://127.0.0.1/x', 'https://kong:8000/x',
            'https://googleapis.com.evil.net/x', 'https://a@evil.net/fcm.googleapis.com', 'ليس عنواناً'];
        const known = ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-par02p.notify.windows.com/w/?token=x'];
        const w = run(src, { rows: { push_subscriptions: [...strange, ...known].map((e) => web(e)) } });
        const a = await w.send();
        r.onlyPushServices = w.net.seen.length === known.length && a.body.sent === known.length && a.body.problems['web: unknown push service'] === strange.length
            && w.tables.push_subscriptions.length === strange.length + known.length;
        const moved = run(src, { rows: { push_subscriptions: [web('https://web.push.apple.com/moved')] } });
        const b = await moved.send();
        r.noRedirect = b.body.sent === 0 && b.body.problems['web: 302'] === 1 && moved.net.seen.length === 1;
        const many = run(src, { rows: { push_subscriptions: Array.from({ length: 30 }, (_, i) => web(`https://web.push.apple.com/${i}`, `2026-12-${String(i + 1).padStart(2, '0')}T00:00:00Z`)) } });
        await many.send();
        const got = many.net.seen.map((c) => Number(c.url.split('/').pop())).sort((x, y) => x - y);
        r.capped = got.length === 20 && got[0] === 10;
    }
    { // ⑤ من يُمحى ومن يبقى
        const w = run(src, { rows: {
            push_subscriptions: [web('https://web.push.apple.com/gone'), web('https://web.push.apple.com/lost'), web('https://web.push.apple.com/ok')],
            device_push_tokens: [phone('ios', 'dead1'), phone('ios', 'old1'), phone('ios', 'bad1'), phone('ios', 'topic1'), phone('ios', 'busy1'), phone('ios', IOS),
                phone('android', 'gone1'), phone('android', 'other1'), phone('android', AND)],
        } });
        const a = await w.send();
        r.dead = same(w.tables.push_subscriptions.map((x) => x.endpoint), ['https://web.push.apple.com/ok'])
            && !w.tables.device_push_tokens.some((x) => /^(dead|bad|topic|gone)/.test(x.token));
        r.alive = ['old1', 'busy1', 'other1', IOS, AND].every((x) => w.tables.device_push_tokens.some((d) => d.token === x));
        r.counted = a.body.sent === 3 && a.body.failed === 9 && a.body.dropped === 6;
        const leak = JSON.stringify(a.body) + w.logs.join('\n');
        r.named = a.body.problems['ios: 503 ServiceUnavailable'] === 1 && a.body.problems['android: 403 SENDER_ID_MISMATCH'] === 1 && w.logs.some((l) => l.includes('SENDER_ID_MISMATCH'));
        r.noTokens = !/dead1|old1|busy1|other1|gone1|a1a1|APA91|push\.apple\.com\//.test(leak);
    }
    { // ⑤ عطلٌ عندنا أو عندهم لا يمحو جهازاً
        const states = [];
        for (const broken of ['slow', 'down']) {
            const net = makeNet(); net[broken] = true;
            const w = run(src, { rows: everyone(), net });
            const a = await w.send();
            states.push(a.status === 200 && a.body.sent === 0 && a.body.dropped === 0 && w.tables.device_push_tokens.length === 2 && w.tables.push_subscriptions.length === 1
                && a.body.problems[`ios: ${broken === 'slow' ? 'TimeoutError' : 'TypeError'}`] === 1 && !/https?:/.test(JSON.stringify(a.body) + w.logs.join()));
        }
        r.outage = states.every(Boolean);
        const wrongKey = run(src, { rows: everyone(), secrets: [{ key: 'apns_key_p8', value: pem(OTHER.privateKey, 'pkcs8') }, ...SECRETS.slice(1)] });
        const b = await wrongKey.send();
        r.wrongKey = b.body.problems['ios: 403 InvalidProviderToken'] === 1 && b.body.sent === 2 && wrongKey.tables.device_push_tokens.length === 2;
        const noKeys = run(src, { rows: everyone(), secrets: [] });
        const c = await noKeys.send();
        r.noKey = same(c.body.problems, { 'ios: NO_KEY': 1, 'android: NO_KEY': 1 }) && c.body.sent === 1 && noKeys.tables.device_push_tokens.length === 2;
        const noVapid = run(src, { rows: everyone(), env: { VAPID_PRIVATE_KEY: '' } });
        const d = await noVapid.send();
        r.noVapid = same(d.body.problems, { 'web: VAPID_UNSET': 1 }) && d.body.sent === 2;
        const badKey = run(src, { rows: everyone(), secrets: [{ key: 'apns_key_p8', value: 'ليس مفتاحاً' }, ...SECRETS.slice(1)] });
        const e = await badKey.send();
        r.badKey = e.status === 200 && e.body.sent === 2 && Object.keys(e.body.problems).length === 1 && !JSON.stringify(e.body).includes('ليس مفتاحاً');
    }
    { // ⑥ قراءةٌ تعذّرت ليست «لا أجهزة»
        const err = { error: { message: 'timeout' } };
        const a = await run(src, { rows: { ...everyone(), device_push_tokens: err } }).send();
        const b = await run(src, { rows: { ...everyone(), push_subscriptions: err } }).send();
        const c = await run(src, { rows: everyone(), secrets: err }).send();
        r.readFailure = a.status === 500 && b.status === 500 && a.body.error === 'DEVICES_READ_FAILED' && c.status === 500 && c.body.error === 'KEYS_READ_FAILED';
        const noOne = run(src);
        const d = await noOne.send();
        r.noDevices = d.status === 200 && d.body.sent === 0 && d.body.failed === 0 && !noOne.db.calls.some((x) => x.table === 'app_secrets');
        const lang = await run(src, { rows: { ...everyone(), users: err } }).send();
        r.langFailure = lang.status === 200 && lang.body.sent === 3 && lang.body.lang === 'ar';
    }
    { // ⑦ اللغةُ والطول
        const en = { ...everyone(), users: [{ id: U, preferred_lang: 'en' }] };
        const w = run(src, { rows: en });
        await w.send();
        const ios = JSON.parse(w.net.seen.find((c) => c.host === 'api.push.apple.com').body);
        const half = run(src, { rows: { ...en, push_subscriptions: [...en.push_subscriptions] } });
        await half.send({ ...NOTE, titleEn: '', bodyEn: null });
        const mixed = JSON.parse(half.net.seen.find((c) => c.host === 'web.push.apple.com').body);
        r.english = ios.aps.alert.title === 'New order' && ios.aps.alert.body === 'Order 123' && mixed.title === NOTE.titleAr && mixed.body === NOTE.bodyAr;
        const long = run(src, { rows: everyone() });
        await long.send({ ...NOTE, titleAr: 'ع🎉'.repeat(400), bodyAr: '«"\n\u2028😀'.repeat(2000) });
        const sizes = long.net.seen.filter((c) => c.host !== 'oauth2.googleapis.com').map((c) => Buffer.byteLength(c.body));
        const text = JSON.parse(long.net.seen.find((c) => c.host === 'web.push.apple.com').body);
        r.clipped = sizes.length === 3 && sizes.every((n) => n > 1500 && n <= 3500) && text.body.endsWith('…') && !/[\ud800-\udbff](?![\udc00-\udfff])/.test(text.title + text.body)
            && NOTE.bodyAr === JSON.parse((await (async () => { const s = run(src, { rows: everyone() }); await s.send(); return s; })()).net.seen.find((c) => c.host === 'web.push.apple.com').body).body;
    }
    { // ⑧ فحصُ المفتاحين
        const w = run(src, { rows: everyone() });
        const good = await w.send({ check: true });
        const dry = JSON.parse(w.net.seen.find((c) => c.host === 'fcm.googleapis.com').body);
        w.tables.app_secrets = [{ key: 'apns_key_p8', value: pem(OTHER.privateKey, 'pkcs8') }, ...SECRETS.slice(1, 3)];
        const bad = await w.send({ check: true });
        r.check = same(good.body, { ios: 'ok', android: 'ok' }) && same(bad.body, { ios: '403 InvalidProviderToken', android: 'NO_KEY' });
        r.checkSilent = dry.validate_only === true && dry.message.token === '0'.repeat(64) && !w.db.calls.some((c) => c.table !== 'app_secrets') && hosts(w.net).every((h) => h !== 'web.push.apple.com');
        r.checkGuarded = (await w.send({ check: true }, 'x')).status === 401;
    }
    return r;
}

const NAMES = {
    gate: '① بلا السرّ لا يُرسَل شيء، وبلا سرٍّ مضبوطٍ البابُ مقفل', badRequest: 'وطلبٌ بلا صاحبٍ أو بلا جسمٍ يُردّ',
    allThree: 'إشعارٌ واحدٌ يصل المتصفّحَ والآيفونَ والأندرويد', ios: '③ أبل: العنوانُ والترويساتُ والنصُّ والوجهة', iosSigned: 'وتوقيعُها يفكّه مفتاحُها العامّ',
    oneToken: 'وعاملان في النافذة نفسِها يحملان التوقيعَ نفسَه (وإلّا 429)', freshToken: 'والنافذةُ التالية توقيعٌ جديد',
    android: '④ جوجل: الرسالةُ وقناتُها ووسمُها', androidSigned: 'وتوقيعُها يفكّه مفتاحُها العامّ', googleCached: 'ورمزُها يُطلب مرّةً ويُجدَّد قبل انتهائه',
    web: 'المتصفّح: النصُّ والوجهةُ وما تقرؤه النسخةُ القديمة', deadline: 'ولكلّ نداءٍ مهلةٌ تسبق قطعَ القاعدة لندائها',
    onlyPushServices: '② لا يُطرق إلّا خادمُ إشعاراتٍ معروف', noRedirect: 'ولا يُتبع تحويل', capped: 'وأحدثُ عشرين متصفّحاً لا غير',
    dead: '⑤ جهازٌ قالت خدمتُه إنه غيرُ موجودٍ يُمحى', alive: 'وما عداه يبقى: من سجّل بعد الرفض، والمشغول، وخطأُ مشروعنا', counted: 'والأعدادُ صحيحة',
    outage: 'وانقطاعُ خدمةٍ أو بطؤها لا يمحو جهازاً', wrongKey: '⑥ مفتاحٌ خاطئٌ يُسمّى ولا يوقف غيرَه', noKey: 'ومفتاحٌ غائبٌ يُسمّى', noVapid: 'وغيابُ مفتاح المتصفّح لا يوقف التطبيق',
    badKey: 'ومفتاحٌ مشوَّهٌ لا يُسقط الطلبَ ولا يُطبع', named: 'والسببُ في الردّ والسجلّ', noTokens: 'بلا رمزِ جهازٍ ولا عنوانِه',
    readFailure: 'وقراءةٌ تعذّرت خطأٌ لا «لا أجهزة»', noDevices: 'ومن لا جهازَ له لا تُقرأ له مفاتيح', langFailure: 'وتعذّرُ قراءة اللغة لا يمنع الإشعار',
    english: '⑦ الإنجليزيُّ لصاحبه، والعربيُّ إن غاب', clipped: 'ونصٌّ طويلٌ يُقصّ عند حرفٍ كاملٍ تحت سقف الخدمات',
    check: '⑧ الفحصُ يقول أيقبلون المفتاح — ويقرؤه من جديدٍ كلَّ مرّة', checkSilent: 'ولا يصل أحداً ولا يمسّ جدولَ جهاز', checkGuarded: 'وبالسرّ نفسِه',
};

let done = false;
process.on('beforeExit', () => { if (!done) { console.error('❌ توقّف الاختبارُ قبل آخره: وعدٌ لم يُحسم'); process.exit(1); } });

(async () => {
    const src = readEdgeSource(FN);
    console.log('\n📣 مُرسِلُ الإشعارات');
    const now = await cases(src);
    check(`عددُ الحالات ${Object.keys(NAMES).length}`, same(Object.keys(now).sort(), Object.keys(NAMES).sort()), Object.keys(now).join(' '));
    for (const [k, n] of Object.entries(NAMES)) check(n, now[k] === true, k);

    const breakOf = makeBreakOf(check);
    const b = (name, from, to, mustFail, mustPass = ['allThree']) => breakOf(name, src, from, to, cases, mustFail, mustPass);
    const breaks = [
        b('السرُّ لا يُفحص', "if (!timingSafeEqual(req.headers.get('x-push-secret') || '', PUSH_SECRET))", "if (!req.headers.get('x-push-secret'))", ['gate', 'checkGuarded']),
        b('سرٌّ غيرُ مضبوطٍ يفتح الباب', "if (!PUSH_SECRET) return json({ error: 'PUSH_SECRET_UNSET' }, 503);", '', ['gate']),
        b('أيُّ عنوانٍ يُطرق', "if (!isPushService(sub.endpoint)) return { sent: false, why: 'unknown push service' };", '', ['onlyPushServices']),
        b('اسمٌ ينتهي باسمها يكفي', 'u.hostname.endsWith(`.${host}`)', 'u.hostname.endsWith(host)', ['onlyPushServices']),
        b('وأيُّ منفذ', "&& u.port === ''", '', ['onlyPushServices']),
        b('التحويلُ يُتبع', "redirect: 'manual', ", '', ['web'], ['ios']),
        b('توقيعٌ بوقته الدقيق', 'Math.floor(Date.now() / 1000 / 2400) * 2400', 'Math.floor(Date.now() / 1000)', ['oneToken']),
        b('توقيعٌ عشوائيّ', '{ lowS: false }', '{ lowS: false, extraEntropy: true }', ['oneToken']),
        b('نافذةٌ أطولُ من ساعة', '/ 2400) * 2400', '/ 7200) * 7200', ['freshToken'], ['oneToken']),
        b('الوجهةُ لا تصل الآيفون', "sound: 'default' }, notifId: note.notifId }", "sound: 'default' } }", ['ios'], ['android']),
        b('رمزُ جوجل يُطلب كلَّ مرّة', 'if (fcm && fcm.until > now) return fcm.token;', '', ['googleCached']),
        b('ولا يُجدَّد قبل انتهائه', '- 300, token', '+ 300, token', ['googleCached']),
        b('النسخةُ القديمة من الموقع بلا وجهة', 'data: { url: open }', 'data: {}', ['web'], ['ios']),
        b('بلا مهلة', 'body: req.body, redirect: \'manual\', signal }', "body: req.body, redirect: 'manual' }", ['deadline'], ['web']),
        b('مهلةٌ بعد قطع القاعدة', 'DEADLINE_MS = 4000', 'DEADLINE_MS = 5000', ['deadline']),
        b('جهازٌ عاد بعد الرفض يُمحى', "if (o.deadAt) gone = gone.lte('last_used_at', new Date(o.deadAt).toISOString());", '', ['alive'], ['dead']),
        b('كلُّ رفضٍ من أبل يمحو', "dead: ['BadDeviceToken', 'DeviceTokenNotForTopic'].includes(answer.reason)", 'dead: !res.ok', ['alive', 'wrongKey'], ['dead']),
        b('خطأُ مشروعنا يمحو أجهزةَ الناس', "dead: code === 'UNREGISTERED'", 'dead: !res.ok', ['alive'], ['dead']),
        b('الميّتُ لا يُمحى', 'if (!o.dead) return;', 'return;', ['dead', 'counted'], ['alive']),
        b('عدٌّ يضيع في التوازي', 'const { count } = await gone;', 'const count = 0; dropped += (await gone).count ?? 0;', ['counted'], ['dead']),
        b('قراءةٌ فاشلة تُقرأ «لا أجهزة»', "if (browsers.error || phones.error) return json({ error: 'DEVICES_READ_FAILED' }, 500);", 'browsers.data ??= []; phones.data ??= [];', ['readFailure']),
        b('ومفاتيحُ تعذّرت تُقرأ «لا مفتاح»', "if (error) throw new Refused('KEYS_READ_FAILED');", '', ['readFailure']),
        b('نصُّ الخطأ في الردّ', '(e as Error)?.name', '(e as Error)?.message', ['outage']),
        b('غيابُ مفتاح المتصفّح يوقف الجميع', "if (p.check === true)", "if (!VAPID_PRIVATE) return json({ error: 'VAPID_UNSET' }, 503);\n        if (p.check === true)", ['noVapid']),
        b('بلا قصّ', 'body: clip(pick(p.bodyEn, p.bodyAr), 1800)', 'body: pick(p.bodyEn, p.bodyAr)', ['clipped']),
        b('قصٌّ بالحروف لا بالبايتات', 'used += utf8.encode(JSON.stringify(ch)).length - 2;', 'used += 1;', ['clipped']),
        b('الإنجليزيُّ لكلّ أحد', "who.data?.preferred_lang === 'en' ? 'en' : 'ar'", "'en'", ['allThree', 'langFailure'], ['english']),
        b('النصُّ الغائبُ يصل فارغاً', "lang === 'en' ? en || ar : ar", "lang === 'en' ? en : ar", ['english']),
        b('الفحصُ يجيب بمفتاحٍ قرأه قبل الحفظ', 'keys = fcm = null;', '', ['check'], ['checkSilent']),
        b('والفحصُ يُرسل فعلاً', 'validate_only: dryRun', 'validate_only: false', ['checkSilent'], ['android']),
    ];
    console.log('\n🔨 الكسرات');
    await Promise.all(breaks.map((go) => go()));
    console.log(`\n${fail ? '❌' : '✅'} مُرسِلُ الإشعارات: ${pass} نجح · ${fail} فشل\n`);
    done = true;
    process.exitCode = fail ? 1 : 0;
})();
