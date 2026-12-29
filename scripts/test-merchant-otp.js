#!/usr/bin/env node
'use strict';
/**
 * test-merchant-otp.js — رمزُ التحقّق من جوّال التاجر: دالّةُ الحافة كما تُنشر (v17.48).
 *
 * أمامها ثلاثةُ بدائلَ صارمة: القاعدةُ (`lib/merchantOtpDb.js` — قورنت بدوالّ الهجرة على PostgreSQL)، وخدمةُ الدخول
 * (تفحص الكابتشا أوّلاً، ورمزُها يُستعمل مرّة)، ومزوّدُ الرسائل كما قِيس: يرفض المفتاحَ الخطأ 401 والرقمَ أو الشكلَ الخطأ 422.
 * ونداءٌ إلى غيرها، أو بلا مهلة، خطأ. ولا رسالةَ حقيقيّةٌ تخرج من هنا.
 *
 * ثمّ تُكسر الدالّةُ في موضعٍ واحدٍ كلَّ مرّة، فيسقط الفحصُ المقصودُ وحده.
 */
/* global Request, Response, DOMException */
process.exitCode = 1;
const fs = require('fs');
const path = require('path');
const { webcrypto, createHmac } = require('crypto');
const { compileTs, loadEdgeSource } = require('./lib/edgeFn');
const { makeBreakOf } = require('./lib/breakOf');
const { otpDb } = require('./lib/merchantOtpDb');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', 'supabase/functions/merchant-otp', p), 'utf8');
const SRC = { index: read('index.ts'), helpers: read('helpers.ts') };

let good = 0, bad = 0;
const check = (name, ok, why = '') => { if (ok) good++; else { bad++; console.log(`  ✗ ${name}${why ? ` — ${why}` : ''}`); } };

const SERVICE = 'service.key.of-the-test', ANON = 'anon.key.of-the-test', KEY = '$2y$10$Key.Of/The.Test', IP = '203.0.113.7, 172.18.0.2';
const SELLER = '50000000-0000-4000-8000-000000000001', OTHER = '50000000-0000-4000-8000-000000000002', BUYER = 'b0000000-0000-4000-8000-000000000001', GONE = 'e0000000-0000-4000-8000-000000000001';
const PHONE = '966559123456', LOCAL = '0559123456';
/** الشاشةُ تكفّ عن الانتظار بعد عشرين ثانية (`src/services/merchantOtp.ts`). */
const SCREEN_WAIT_MS = 20_000;
const CODES = { OFF: 403, BAD_REQUEST: 400, BAD_PHONE: 400, AUTH_REQUIRED: 401, NOT_A_MERCHANT: 403, PHONE_TAKEN: 409, SAME_PHONE: 409, CAPTCHA: 400, WAIT: 429, HOURLY_LIMIT: 429, BUSY: 503, SEND_FAILED: 503, NO_CODE: 409, EXPIRED: 410, WRONG_CODE: 400, TOO_MANY_ATTEMPTS: 429 };

const lost = (why) => new TypeError(`error sending request for url (https://api.authentica.sa/api/v2/send-otp): ${why}`);
/** ما يفعله المزوّدُ بعد أن يقبل الطلب: `[أوصلت الرسالة؟، جوابه]` — والنصوصُ كما قِيست في edge-runtime 1.74. */
const PROVIDER = {
    ok: [true, () => [200, { success: true, message: 'تم إرسال OTP بنجاح' }]],
    422: [false, (b) => [422, { success: false, message: `لا رصيد للرقم ${b.phone} والرمز ${b.otp}` }]],
    500: [false, () => [500, { message: 'Server Error' }]],
    503: [false, () => [503, '<html>Service Unavailable</html>']],
    no: [false, () => [200, { success: false, message: 'مرفوض' }]],
    refused: [false, () => { throw lost('client error (Connect): tcp connect error: Connection refused (os error 111)'); }],
    502: [true, () => [502, '<html>Bad Gateway</html>']],
    522: [true, () => [522, 'error code: 522']],
    garbage: [true, () => [200, '<html>']],
    cut: [true, () => { throw lost('client error (SendRequest): connection closed before message completed'); }],
    late: [true, () => { throw new DOMException('Signal timed out.', 'TimeoutError'); }],
};

function world(src, opts = {}) {
    const { provider = 'ok', balance = '100', auth = 'ok', env = {}, draws = [] } = opts;
    const setting = 'setting' in opts ? opts.setting : { enabled: true };   // و`undefined` = المفتاحُ غائب
    const w = { t: Date.UTC(2026, 0, 5, 9), provider, balance, auth, sent: [], said: [], steps: [], waits: [], used: new Set(), xff: [] };
    const db = w.db = otpDb({
        now: () => ++w.t, setting, serviceKey: SERVICE, sessions: { s: SELLER, o: OTHER, b: BUYER, g: GONE },
        users: [
            { id: SELLER, user_type: 'seller', phone: '0500000011', contact_phone: '0500000011', deleted_at: null },
            { id: OTHER, user_type: 'seller', phone: '0500000904', contact_phone: null, deleted_at: null },
            { id: BUYER, user_type: 'buyer', phone: '0500000021', contact_phone: null, deleted_at: null },
            { id: GONE, user_type: 'seller', phone: '0500000031', contact_phone: null, deleted_at: '2026-01-01' },
        ],
    });
    const fake = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
    const fetchFake = async (url, init = {}) => {
        if (!init.signal?.ms) throw new Error(`نداءٌ بلا مهلة: ${url}`);
        const h = init.headers, body = init.body ? JSON.parse(init.body) : null;
        if (url === 'http://kong:8000/auth/v1/token?grant_type=password' && init.method === 'POST') {
            w.steps.push('captcha');
            w.xff.push(h['x-forwarded-for']);
            if (w.auth === 'down') throw new TypeError('fetch failed');
            if (w.auth !== 'ok') return fake(w.auth, { code: w.auth, error_code: w.auth === 429 ? 'over_request_rate_limit' : 'unexpected_failure' });
            const token = body.gotrue_meta_security?.captcha_token;
            if (h.apikey !== ANON || h['Content-Type'] !== 'application/json' || !/^[^@\s]+@[^@\s]+\.invalid$/.test(body.email) || !body.password) return fake(400, { code: 400, error_code: 'validation_failed' });
            if (!/^human-\d+$/.test(token) || w.used.has(token)) return fake(400, { code: 400, error_code: 'captcha_failed', msg: 'captcha protection: request disallowed (timeout-or-duplicate)' });
            w.used.add(token);
            return fake(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
        }
        const at = /^https:\/\/api\.authentica\.sa\/api\/v2\/(send-otp|balance)$/.exec(url)?.[1];
        if (!at || (init.method ?? 'GET') !== { 'send-otp': 'POST', balance: 'GET' }[at]) throw new Error(`نداءٌ غيرُ متوقَّع: ${init.method} ${url}`);
        w.steps.push(at);
        if (h.Accept !== 'application/json') return fake(302, '<html>');
        if (w.provider === 'silent') throw new DOMException('Signal timed out.', 'TimeoutError');
        if (h['X-Authorization'] !== KEY) return fake(401, { errors: [{ message: 'Unauthorized' }] });
        if (at === 'balance') return fake(200, { success: true, data: { balance: w.balance }, message: 'Balance fetched successfully' });
        const known = Object.keys(body).every((k) => ['method', 'phone', 'otp', 'template_id'].includes(k)) && h['Content-Type'] === 'application/json';
        if (!known || body.method !== 'sms' || !/^\+9665\d{8}$/.test(body.phone) || typeof body.otp !== 'string' || !/^.{4,10}$/.test(body.otp) || ('template_id' in body && !Number.isInteger(body.template_id))) {
            return fake(422, { success: false, message: 'The given data was invalid.' });
        }
        const [arrives, reply] = PROVIDER[w.provider];
        if (arrives) w.sent.push(body);
        w.tried = body.otp;
        return fake(...reply(body));
    };
    const note = (...a) => w.said.push(a.map(String).join(' '));
    const shared = {
        console: { log: note, info: note, warn: note, error: note },
        AbortSignal: { timeout: (ms) => { w.waits.push(ms); return { ms }; } },
        crypto: { subtle: webcrypto.subtle, randomUUID: () => webcrypto.randomUUID(), getRandomValues: (box) => { if (!draws.length) return webcrypto.getRandomValues(box); box[0] = draws.shift(); return box; } },
    };
    const helpers = {};
    new Function('exports', 'fetch', ...Object.keys(shared), compileTs(src.helpers, 'helpers.ts'))(helpers, fetchFake, ...Object.values(shared));
    const rpc = db.rpc;
    db.rpc = (name, ...rest) => { w.steps.push(name.replace('merchant_otp_', '')); return rpc(name, ...rest); };
    const handler = loadEdgeSource(src.index, {
        env: { SUPABASE_URL: 'http://kong:8000', SUPABASE_SERVICE_ROLE_KEY: SERVICE, SUPABASE_ANON_KEY: ANON, OTP_API_KEY: KEY, ...env },
        createClient: db.createClient, fetch: fetchFake, imports: { './helpers.ts': helpers }, globals: shared, label: 'merchant-otp',
    });
    /** نداءٌ واحد. كلُّ جوابٍ يُحفظ نصُّه، وكلُّ رفضٍ يُفحص شكلُه: حالتُه في العقد، ولا حقلَ غيرَ ما فيه. */
    w.call = async (body, { as = ANON, method = 'POST', raw, ip = IP } = {}) => {
        const res = await handler(new Request('http://edge.test/merchant-otp', { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${as}`, 'x-forwarded-for': ip }, ...(method === 'POST' ? { body: raw ?? JSON.stringify(body) } : {}) }));
        const text = await res.text();
        w.said.push(text);
        let b = null;
        try { b = JSON.parse(text); } catch { /* «ok» جوابُ OPTIONS */ }
        if (method !== 'OPTIONS') {
            const known = ['ok', 'code', 'retry_after', 'attempts_left', 'resend_in', 'expires_in', 'verified', 'proof', 'uncertain', 'balance'];
            const refusal = b?.ok === false && (res.status === CODES[b.code] || (res.status === 405 && b.code === 'BAD_REQUEST') || (res.status === 200 && /^KEY_|^NO_ANSWER$/.test(b.code)));
            if (!(refusal || (b?.ok === true && res.status === 200)) || !Object.keys(b).every((k) => known.includes(k)) || res.headers.get('access-control-allow-origin') !== '*') w.shape = false;
        }
        return { status: res.status, ...b };
    };
    let n = 0;
    w.human = () => `human-${++n}`;
    w.send = (more = {}, o) => w.call({ op: 'send', purpose: 'register', phone: LOCAL, captcha: w.human(), ...more }, o);
    w.verify = (code, more = {}, o) => w.call({ op: 'verify', purpose: 'register', phone: LOCAL, code, ...more }, o);
    w.last = () => w.sent[w.sent.length - 1]?.otp;
    w.pass = (sec) => { w.t += sec * 1000; };
    /** لا رقمَ ولا رمزَ في جوابٍ ولا سجلّ، ولا رمزَ فيما تراه القاعدة. */
    w.quiet = () => {
        const codes = w.sent.map((s) => s.otp).concat(w.tried ?? []), said = w.said.join('\n'), seen = JSON.stringify(db.calls);
        return !codes.some((c) => said.includes(c) || seen.includes(`"${c}"`)) && !said.includes(PHONE.slice(3)) && w.shape !== false;
    };
    return w;
}
const wrongFor = (code) => (code === '111111' ? '222222' : '111111');
const is = (r, code, more = {}) => r.ok === false && r.code === code && Object.entries(more).every(([k, v]) => r[k] === v);
const all = async (list) => (await Promise.all(list)).every(Boolean);

const CASES = {
    off: ['مطفأٌ أو غائبٌ أو على غير شكله أو لا يُقرأ: لا رسالةَ ولا كتابةَ ولا سؤالَ لأحد', async (src) => all(
        [undefined, null, {}, { enabled: false }, { enabled: 'true' }, { enabled: 1 }, 'on', 'unreadable'].map(async (setting) => {
            const w = world(src, { setting: setting === 'unreadable' ? { enabled: true } : setting });
            if (setting === 'unreadable') w.db.down.add('settings');
            const r = [await w.send(), await w.verify('123456'), await w.send({ purpose: 'change_phone' }, { as: 's' })];
            return r.every((x) => is(x, 'OFF')) && !w.steps.length && !w.db.rows.length;
        }))],
    register: ['تسجيلُ متجر: كابتشا ثمّ إذنُ القاعدة ثمّ رسالةٌ واحدة، والرمزُ الصحيحُ يُعيد الإثبات', async (src) => {
        const w = world(src), a = await w.send(), [row] = w.db.rows, code = w.last(), b = await w.verify(code);
        const hash = createHmac('sha256', SERVICE).update(`${row.id}:${PHONE}:register:${code}`).digest('hex');
        return a.ok && a.resend_in === 60 && a.expires_in === 300 && !('uncertain' in a) && w.sent.length === 1 && /^\d{6}$/.test(code) && w.sent[0].phone === `+${PHONE}` && !('template_id' in w.sent[0])
            && row.phone === PHONE && row.code_hash === hash && row.delivery === 'sent' && row.merchant_id === null
            && b.ok && b.verified && b.proof === row.id && w.steps.join() === 'captcha,reserve,send-otp,delivery,open,verify' && w.quiet();
    }],
    phones: ['الرقمُ بكلّ كتاباته رقمٌ واحد، وما ليس جوّالاً سعوديّاً لا يُسأل عنه أحد', async (src) => all([
        ...['0559123456', '559123456', '966559123456', '+966559123456', '00966559123456', '٠٥٥٩١٢٣٤٥٦', '۰۵۵۹۱۲۳۴۵۶', ' 055 912-3456 ', '\u202a+966 55 912 3456\u202c'].map(async (phone) => {
            const w = world(src);
            return (await w.send({ phone })).ok && w.db.rows[0].phone === PHONE && (await w.verify(w.last(), { phone })).proof === w.db.rows[0].id;
        }),
        ...['0112345678', '055912345', '05591234567', '+15591234567', 'abc', '', null, 559123456, ['0559123456'], { a: 1 }, `05${'5'.repeat(60)}`].map(async (phone) => {
            const w = world(src);
            return is(await w.send({ phone }), 'BAD_PHONE') && !w.steps.length;
        })])],
    captcha: ['بلا رمز كابتشا أو برمزٍ خطأ أو مستعمَل: لا رسالةَ ولا حصّةَ تُحرق', async (src) => {
        const w = world(src), none = await w.send({ captcha: undefined }), before = w.steps.length, wrong = await w.send({ captcha: 'robot' });
        const first = await w.send({ captcha: 'human-77' });
        w.pass(61);
        const again = await w.send({ captcha: 'human-77' });
        return is(none, 'CAPTCHA') && before === 0 && is(wrong, 'CAPTCHA') && first.ok && is(again, 'CAPTCHA') && w.db.rows.length === 1 && w.sent.length === 1;
    }],
    captchaDown: ['خدمةُ الدخول لا تقول إن الكابتشا قُبلت: لا رسالة، ويُعاد الطلب', async (src) => all(['down', 500, 429].map(async (auth) => {
        const w = world(src, { auth });
        return is(await w.send(), 'SEND_FAILED') && !w.db.rows.length && !w.sent.length;
    }))],
    change: ['تغييرُ الرقم: بجلسةٍ وبلا كابتشا، والرقمُ يُحفظ مع الرمز الصحيح لا قبله', async (src) => {
        const w = world(src), me = w.db.users[0], o = { as: 's' }, p = { purpose: 'change_phone' };
        const a = await w.send({ ...p, captcha: undefined }, o), before = me.phone, x = await w.verify(wrongFor(w.last()), p, o), still = me.phone, b = await w.verify(w.last(), p, o);
        return a.ok && before === '0500000011' && is(x, 'WRONG_CODE', { attempts_left: 4 }) && still === before && b.ok && b.verified && !('proof' in b)
            && me.phone === LOCAL && me.contact_phone === LOCAL && !!me.phone_verified_at && w.db.rows[0].merchant_id === SELLER && !w.steps.includes('captcha') && w.quiet();
    }],
    changeWho: ['ولا يُغيَّر رقمٌ لزائرٍ ولا لمشترٍ ولا إلى رقمه نفسِه ولا إلى رقم غيره، ولا رمزُ تاجرٍ يفتح لغيره', async (src) => {
        const p = { purpose: 'change_phone', captcha: undefined };
        const refused = await all([[{}, ANON, 'AUTH_REQUIRED'], [{}, 'expired', 'AUTH_REQUIRED'], [{}, 'g', 'AUTH_REQUIRED'], [{}, 'b', 'NOT_A_MERCHANT'], [{ phone: '+966500000011' }, 's', 'SAME_PHONE'], [{ phone: '500000904' }, 's', 'PHONE_TAKEN']].map(async ([more, as, code]) => {
            const w = world(src);
            return is(await w.send({ ...p, ...more }, { as }), code) && !w.sent.length && !w.db.rows.length;
        }));
        const w = world(src), a = await w.send(p, { as: 's' }), thief = await w.verify(w.last(), p, { as: 'o' }), visitor = await w.verify(w.last(), p), cross = await w.verify(w.last());
        return refused && a.ok && is(thief, 'NO_CODE') && is(visitor, 'AUTH_REQUIRED') && is(cross, 'NO_CODE') && w.db.users[1].phone === '0500000904';
    }],
    authDown: ['وخدمةُ دخولٍ متعطّلة ليست «سجّل دخولك»: يُعاد الطلب', async (src) => {
        const w = world(src), p = { purpose: 'change_phone' };
        w.db.down.add('auth');
        return is(await w.send(p, { as: 's' }), 'SEND_FAILED') && is(await w.verify('123456', p, { as: 's' }), 'BUSY') && !w.db.rows.length;
    }],
    google: ['مشترٍ داخلٌ يصير تاجراً: تحقّقُه يُربط بحسابه', async (src) => {
        const w = world(src);
        await w.send({}, { as: 'b' });
        return w.db.rows[0]?.merchant_id === BUYER && (await w.verify(w.last(), {}, { as: 'b' })).ok && w.db.rows[0].merchant_id === BUYER;
    }],
    limits: ['الحدودُ تُسأل قبل المزوّد: دقيقةٌ بين رمزين، وخمسةٌ في الساعة، وسقفٌ للجميع', async (src) => {
        const w = world(src), first = await w.send(), soon = await w.send();
        for (let i = 0; i < 4; i++) { w.pass(61); await w.send(); }
        w.pass(61);
        const sixth = await w.send(), spent = w.sent.length, c = world(src);
        for (let i = 0; i < 60; i++) c.db.rows.push({ id: `x${i}`, phone: `96658200${String(i).padStart(4, '0')}`, purpose: 'register', created_at: c.t - 1000 * i, ip_hash: `x${i}`, delivery: 'sent' });
        const crowded = await c.send();
        return first.ok && is(soon, 'WAIT', { retry_after: 60 }) && is(sixth, 'HOURLY_LIMIT') && sixth.retry_after > 3000 && spent === 5 && is(crowded, 'BUSY') && crowded.retry_after > 3500 && !c.sent.length;
    }],
    refused: ['رفضٌ من المزوّد، أو لم يخرج الطلبُ إليه: يُقال إنها لم تُرسَل، ولا تُحسب في حصّة الساعة', async (src) => all(['422', '500', '503', 'no', 'refused', 'key'].map(async (provider) => {
        const w = world(src, provider === 'key' ? { env: { OTP_API_KEY: 'old-key' } } : { provider }), r = await w.send();
        const said = w.said.some((l) => l.startsWith('merchant-otp: provider '));
        return is(r, 'SEND_FAILED', { retry_after: 60 }) && w.db.rows[0].delivery === 'failed' && is(await w.verify(w.tried ?? '123456'), 'NO_CODE') && said && w.quiet();
    }))],
    late: ['لم يُجب المزوّدُ أو انقطع الخطّ: يُقال إنها قد تصل، ورمزُها يُقبل', async (src) => all(['502', '522', 'garbage', 'cut', 'late'].map(async (provider) => {
        const w = world(src, { provider }), r = await w.send();
        return r.ok && r.uncertain === true && w.db.rows[0].delivery === 'unknown' && !!(await w.verify(w.last())).proof && w.quiet();
    }))],
    verify: ['خمسُ محاولاتٍ لا أكثر ولو صحّ بعدها، ولا يُقبل قديمٌ ولا منتهٍ ولا ما لم يُطلب', async (src) => {
        const w = world(src), none = await w.verify('123456'), junk = await w.verify('12345'), left = [];
        await w.send();
        const code = w.last(), long = await w.verify(`${code}1`);
        for (let i = 0; i < 5; i++) left.push(await w.verify(wrongFor(code)));
        const closed = await w.verify(code), asked = async () => { const x = world(src); await x.send(); return x; };
        const v = await asked(), old = v.last();
        v.pass(61);
        await v.send();
        const stale = old === v.last() || is(await v.verify(old), 'WRONG_CODE'), newest = await v.verify(v.last());
        const a = await asked(), spaced = await a.verify(` ${a.last().slice(0, 3)} ${a.last().slice(3)} `);
        const b = await asked(), arabic = await b.verify(b.last().replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]));
        const e = await asked();
        e.pass(300);
        return is(none, 'NO_CODE') && is(junk, 'BAD_REQUEST') && is(long, 'BAD_REQUEST')
            && left.slice(0, 4).every((r, i) => is(r, 'WRONG_CODE', { attempts_left: 4 - i })) && is(left[4], 'TOO_MANY_ATTEMPTS') && is(closed, 'TOO_MANY_ATTEMPTS')
            && stale && newest.ok && spaced.ok && arabic.ok && is(await e.verify(e.last()), 'EXPIRED');
    }],
    stray: ['غريبٌ يعرف الرقمَ يُخطئ حتّى يُغلق عليه وحده، وصاحبُ الطلب بمحاولاته كلِّها، ومن تغيّرت شبكتُه يُقبل رمزُه', async (src) => {
        const w = world(src), far = { ip: '198.51.100.9' }, left = [];
        await w.send();
        const code = w.last();
        for (let i = 0; i < 5; i++) left.push(await w.verify(wrongFor(code), {}, far));
        const shut = await w.verify(code, {}, far), slip = await w.verify(wrongFor(code)), mine = await w.verify(code);
        const m = world(src);
        await m.send();
        return left.slice(0, 4).every((r, i) => is(r, 'WRONG_CODE', { attempts_left: 4 - i })) && is(left[4], 'TOO_MANY_ATTEMPTS') && is(shut, 'TOO_MANY_ATTEMPTS')
            && is(slip, 'WRONG_CODE', { attempts_left: 4 }) && !!mine.proof && !!(await m.verify(m.last(), {}, far)).proof;
    }],
    ops: ['أمرُ التشغيل بمفتاح الخدمة وحده: الرصيدُ وتجربةٌ والإعدادُ مطفأ، ولا إثباتَ يخرج منها', async (src) => {
        const o = { as: SERVICE }, w = world(src, { setting: undefined }), ops = (op, more = {}, by = o) => w.call({ op, phone: LOCAL, ...more }, by);
        const strangers = await all(['ops_balance', 'ops_send', 'ops_verify'].flatMap((op) => [ANON, 's', ''].map(async (as) => is(await ops(op, { code: '123456' }, { as }), 'BAD_REQUEST'))));
        const untouched = !w.steps.length, bal = await ops('ops_balance'), none = await ops('ops_verify', { code: '000000' }), sent = await ops('ops_send'), v = await ops('ops_verify', { code: w.last() });
        const keys = await all([[{ OTP_API_KEY: undefined }, 'ok', 'KEY_MISSING'], [{ OTP_API_KEY: 'old' }, 'ok', 'KEY_REJECTED'], [{}, 'silent', 'NO_ANSWER']].map(async ([env, provider, code]) => is(await world(src, { env, provider }).call({ op: 'ops_balance' }, o), code)));
        return strangers && untouched && bal.ok && bal.balance === '100' && is(none, 'NO_CODE') && sent.ok && v.ok && v.verified && !('proof' in v) && w.db.rows[0].used_at !== null && keys && w.quiet();
    }],
    shape: ['ما ليس طلباً يُردّ، وما تعطّل عندنا «حاول بعد قليل»', async (src) => {
        const w = world(src), bad400 = await all([w.call({}), w.call({ op: 'send' }), w.call({ op: 'send', purpose: 'login', phone: LOCAL }), w.call({ op: 'x', purpose: 'register' }), w.call(null, { raw: '{' }), w.call(null, { raw: '"x"' })].map(async (r) => is(await r, 'BAD_REQUEST')));
        const get = await w.call(null, { method: 'GET' }), pre = await w.call(null, { method: 'OPTIONS' }), bare = world(src, { env: { SUPABASE_SERVICE_ROLE_KEY: undefined } }), d = world(src);
        d.db.down.add('rpc');
        return bad400 && !w.steps.length && get.status === 405 && pre.status === 200 && is(await bare.send(), 'BUSY') && is(await d.send(), 'SEND_FAILED') && is(await d.verify('123456'), 'BUSY') && !d.sent.length && d.quiet();
    }],
    ip: ['عنوانُ الجهاز يصل القاعدةَ وخدمةَ الدخول كما وصلنا، ومفتاحُ بصمته ليس مفتاحَ الخدمة', async (src) => {
        const w = world(src);
        await w.send();
        const { args } = w.db.calls.find((c) => c.name === 'merchant_otp_reserve');
        return w.db.clients.every((c) => c.ip === IP) && w.xff.join() === IP && args.p_ip_key === createHmac('sha256', SERVICE).update('merchant-otp:ip').digest('hex');
    }],
    waits: ['والشاشةُ تسمع الجوابَ قبل أن تكفّ عن الانتظار', async (src) => {
        const w = world(src);
        await w.send();
        return w.waits.length === 2 && w.waits.reduce((a, b) => a + b) <= SCREEN_WAIT_MS - 3000;
    }],
    code: ['الرمزُ من مولّدٍ آمن وكلُّ رمزٍ باحتمالٍ واحد، ورقمُ القالب عددٌ متى وُضع', async (src) => {
        const w = world(src, { draws: [4_294_000_000, 4_294_967_295, 42], env: { OTP_TEMPLATE_ID: '7' } }), x = world(src, { draws: [4_293_999_999] });
        await w.send();
        await x.send();
        return w.last() === '000042' && x.last() === '999999' && w.sent[0].template_id === 7;
    }],
};

const run = async (src) => Object.fromEntries(await Promise.all(Object.entries(CASES).map(async ([k, [, f]]) => {
    try { return [k, (await f(src)) === true]; } catch (e) { return [k, false, console.error(`  · ${k}: ${e.message}`)]; }
})));

(async () => {
    const now = await run(SRC);
    for (const [k, [name]] of Object.entries(CASES)) check(name, now[k]);
    const breakOf = makeBreakOf(check), broken = new Set();
    /** `fails`: ما يسقط بهذه الكسرة — وكلُّ ما سواه يبقى. */
    const brk = (name, file, from, to, fails) => {
        fails.forEach((k) => broken.add(k));
        return breakOf(name, SRC[file], from, to, (text) => run({ ...SRC, [file]: text }), fails, Object.keys(CASES).filter((k) => !fails.includes(k)))();
    };
    const quietly = console.error;
    console.error = () => {};   // الكسرةُ قد ترمي داخل مشهدها، وسقوطُه هو المطلوب
    await Promise.all([
        brk('كلُّ قيمةٍ تُشغّله', 'index', '!error && data?.value?.enabled === true', '!error && !!data?.value', ['off']),
        brk('ما لا يُقرأ يُعدّ يعمل', 'index', 'return !error && data?.value', 'return !!error || data?.value', ['off']),
        brk('بابُ التسجيل بلا كابتشا', 'index', "if (op === 'send' && purpose === 'register') await passCaptcha", 'if (false) await passCaptcha', ['register', 'captcha', 'captchaDown', 'ip', 'waits']),
        brk('كابتشا لم تُفحص تُعدّ مقبولة', 'index', "if (why !== 'invalid_credentials') throw new Refusal('SEND_FAILED');", '', ['captchaDown']),
        brk('الرقمُ يُقرأ بأرقامه اللاتينيّة وحدها', 'helpers', ".replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))", '', ['phones', 'verify']),
        brk('زائرٌ يصل إلى تغيير الرقم', 'index', "if (purpose === 'change_phone' && !user) throw new Refusal('AUTH_REQUIRED');", '', ['changeWho']),
        brk('خدمةُ دخولٍ متعطّلة تصير «سجّل دخولك»', 'index', 'if (status < 400 || status === 429 || status >= 500) throw new Refusal(trouble);', '', ['authDown']),
        brk('التحقّقُ لا يُربط بصاحبه', 'index', '\n        p_ip_key: await ipKey(), p_user: user,', '\n        p_ip_key: await ipKey(), p_user: null,', ['change', 'changeWho', 'google']),
        brk('الرسالةُ قبل إذن القاعدة', 'index', 'const code = newCode();', "const code = newCode();\n    await sendSms(Deno.env.get('OTP_API_KEY') ?? '', '', phone, code);", ['register', 'limits', 'changeWho', 'captcha', 'waits', 'shape', 'code']),
        brk('رفضُ المزوّد يُقال عنه «أُرسلت»', 'index', "if (delivery === 'failed') throw", 'if (false) throw', ['refused']),
        brk('ما لم يُجب عنه المزوّدُ يُعدّ مرفوضاً', 'helpers', "return neverLeft(e) ? 'failed' : 'unknown';", "return 'failed';", ['late']),
        brk('وسيطٌ في الطريق يُعدّ رفضاً', 'helpers', '|| status === 502 || status === 504 || status >= 520', '', ['late']),
        brk('طلبٌ لم يخرج يُقال إنه قد يصل', 'helpers', "return neverLeft(e) ? 'failed' : 'unknown';", "return 'unknown';", ['refused']),
        brk('كلامُ المزوّد يُكتب كما هو', 'helpers', "String(s ?? '').replace(/[\\d٠-٩۰-۹]/g, '#')", "String(s ?? '')", ['refused']),
        brk('الرمزُ يعود في الجواب', 'index', 'return { ok: true, resend_in: got.resend_in,', 'return { ok: true, code, resend_in: got.resend_in,', ['register', 'change', 'late', 'ops']),
        brk('الرمزُ يصل القاعدة', 'index', 'p_id: id, p_purpose: purpose, p_phone: phone, p_hash: await codeHash(id, phone, purpose, code),', 'p_id: id, p_purpose: purpose, p_phone: phone, p_hash: await codeHash(id, phone, purpose, code), p_code: code,', ['register', 'phones', 'captcha', 'change', 'changeWho', 'google', 'limits', 'refused', 'late', 'verify', 'stray', 'ops', 'waits', 'code']),
        brk('البصمةُ بلا الغرض', 'index', '`${id}:${phone}:${purpose}:${code}`', '`${id}:${phone}:${code}`', ['register']),
        brk('رمزٌ من خمس خاناتٍ يحرق محاولة', 'index', "if (op === 'verify' && !code) throw new Refusal('BAD_REQUEST');", '', ['verify']),
        brk('أوامرُ التشغيل لكلّ أحد', 'index', "op.startsWith('ops_') && timingSafeEqual(bearer, SERVICE_KEY)", "op.startsWith('ops_')", ['ops']),
        brk('عنوانُ الجهاز لا يُمرَّر', 'index', "xff ? { 'x-forwarded-for': xff } : {} },\n});", '{} },\n});', ['ip', 'stray']),
        brk('الإدخالُ يُبصم بغير مفتاح الطلب', 'index', 'purpose, code), p_ip_key: await ipKey(),', "purpose, code), p_ip_key: SERVICE_KEY.padEnd(32, '.'),", ['stray']),
        brk('انتظارٌ أطولُ من صبر الشاشة', 'helpers', 'SMS_WAIT_MS = 10_000', 'SMS_WAIT_MS = 15_000', ['waits']),
        brk('الأرقامُ الأولى أرجح', 'helpers', 'while (box[0] >= top)', 'while (false)', ['code']),
        brk('رقمُ القالب نصّ', 'helpers', 'template_id: Number(template)', 'template_id: template', ['code']),
        brk('عطلٌ عندنا يُقال عنه «طلبٌ خطأ»', 'index', "if (!URL_ || !SERVICE_KEY || !ANON_KEY) throw new Refusal('BUSY');", "if (!URL_ || !SERVICE_KEY || !ANON_KEY) throw new Refusal('BAD_REQUEST');", ['shape']),
    ]);
    console.error = quietly;
    check('وكلُّ فحصٍ أسقطته كسرة', Object.keys(CASES).every((k) => broken.has(k)), Object.keys(CASES).filter((k) => !broken.has(k)).join(' '));
    console.log(`${bad ? '❌' : '✅'} رمزُ جوّال التاجر — دالّةُ الحافة: ${good} نجح · ${bad} فشل`);
    process.exitCode = bad ? 1 : 0;
})();
