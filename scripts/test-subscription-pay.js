#!/usr/bin/env node
'use strict';
/**
 * test-subscription-pay.js — دفعُ اشتراك تاكي من الموقع: دالّةُ الحافة (v17.46).
 *
 * تُشغَّل `merchant-pay` كما تُنشر، وأمامها قاعدةٌ وبوّابةٌ وهميّتان صارمتان: القاعدةُ ترفض
 * كلَّ نداءٍ لا يطابق توقيعَ دالّته في الهجرة، والبوّابةُ ترفض ما ترفضه ميسر.
 * ثمّ تُكسر الدالّةُ في مواضعها ويُرى سقوطُ الفحص المقصود.
 */
/* global Request, Response */
process.exitCode = 1;
const fs = require('fs');
const path = require('path');
const { compileTs, loadEdgeSource } = require('./lib/edgeFn');
const { makeBreakOf } = require('./lib/breakOf');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const FN = 'supabase/functions/merchant-pay/';
const INDEX = read(FN + 'index.ts');
const ADAPTERS = read(FN + 'adapters.ts');
const HELPERS = read(FN + 'helpers.ts');
const SQL = read('supabase/migrations/v17_46_subscription_pay.sql');

let good = 0; let bad = 0;
const check = (name, ok, why = '') => { if (ok) good++; else { bad++; console.log(`  ✗ ${name}${why ? ' — ' + why : ''}`); } };

// ── توقيعُ كلّ دالّةٍ من الهجرة نفسِها: وسيطٌ باسمٍ آخر يردّه PostgREST بـPGRST202 ──
const SIG = {};
for (const m of SQL.matchAll(/CREATE OR REPLACE FUNCTION public\.(sub_pay_\w+)\(([^)]*)\)/g)) {
    SIG[m[1]] = m[2].split(',').map((x) => x.trim()).filter(Boolean).map((x) => ({ name: x.split(/\s+/)[0], opt: /DEFAULT/i.test(x) }));
}

const KEY = 'sk_live_' + 'k'.repeat(24);
const SWEEP = 'sweep-secret-0123456789';
const SELLER = '50000000-0000-4000-8000-000000000001';
const OTHER = '50000000-0000-4000-8000-000000000002';
const ADMIN = 'a0000000-0000-4000-8000-000000000001';
const ID = 'c0000000-0000-4000-8000-000000000009';
const USERS = {
    [SELLER]: { id: SELLER, user_type: 'seller', is_super_admin: false, deleted_at: null },
    [OTHER]: { id: OTHER, user_type: 'admin', is_super_admin: false, deleted_at: null },
    [ADMIN]: { id: ADMIN, user_type: 'admin', is_super_admin: true, deleted_at: null },
};

function moduleOf(src, imports, fetchImpl) {
    const exports = {};
    new Function('require', 'exports', 'fetch', 'console', 'AbortSignal', compileTs(src))((id) => {
        if (!imports[id]) throw new Error(`استيرادٌ غيرُ متوقَّع ${id}`);
        return imports[id];
    }, exports, fetchImpl, { error() {}, log() {}, warn() {} }, { timeout: (ms) => ({ ms }) });
    return exports;
}

/** عالمٌ واحد: قاعدةٌ وبوّابةٌ ودالّةٌ بينهما. `opt` يقول ما الذي يحدث في هذه الحالة. */
function world(indexSrc, adaptersSrc, opt = {}) {
    const w = { rpc: [], net: [], secrets: { sub_moyasar_key: KEY, sub_sweep_secret: SWEEP, bot_gateway_secret: 'bot-secret', ...(opt.secrets || {}) }, inv: {}, row: opt.row || null };
    const reply = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    const gateway = async (url, init = {}) => {
        const u = new URL(url); const method = init.method || 'GET';
        w.net.push({ method, path: u.pathname + u.search, body: init.body ? JSON.parse(init.body) : null });
        if (u.origin !== 'https://api.moyasar.com' || !u.pathname.startsWith('/v1/invoices')) throw new Error('عنوانٌ غيرُ ميسر: ' + url);
        if (!init.signal) throw new Error('نداءٌ بلا مهلة');
        w.net[w.net.length - 1].wait = init.signal.ms;
        if (opt.deaf && (opt.deaf === 'all' || u.pathname.includes(opt.deaf))) { const e = new Error('timeout'); e.name = 'TimeoutError'; throw e; }
        if (opt.gateway === 'down') { const e = new Error('timeout'); e.name = 'TimeoutError'; throw e; }
        if (opt.gateway === '500') return reply(500, { type: 'api_error' });
        if (opt.gateway === 'html') return reply(200, '<html>صيانة</html>');
        const auth = String(init.headers?.Authorization || '');
        if (opt.gateway === '401' || auth !== 'Basic ' + Buffer.from(KEY + ':').toString('base64')) return reply(401, { type: 'authentication_error' });
        if (method === 'POST' && u.pathname === '/v1/invoices') {
            const b = JSON.parse(init.body);
            const https = (x) => /^https:\/\/[^/]+\.net\//.test(String(x));
            const okBody = init.headers['Content-Type'] === 'application/json' && Number.isInteger(b.amount) && b.amount >= 100 && b.currency === 'SAR'
                && b.description && https(b.callback_url) && https(b.success_url) && https(b.back_url)
                && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(b.expired_at) && Object.values(b.metadata).every((x) => typeof x === 'string');
            if (!okBody || opt.gateway === '400') return reply(400, { type: 'invalid_request_error', message: 'bad' });
            const id = 'inv-new-00000001';
            w.inv[id] = { id, status: 'initiated', amount: b.amount, currency: 'SAR', payments: [] };
            return reply(201, { ...w.inv[id], url: opt.page || 'https://checkout.moyasar.com/invoices/' + id });
        }
        if (u.search === '?limit=1' && method === 'GET') return reply(200, { invoices: [] });
        const [, id, tail] = /^\/v1\/invoices\/([^/]+)(\/cancel)?$/.exec(u.pathname) || [];
        if (tail && method === 'PUT') { if (w.inv[id]) w.inv[id].status = 'canceled'; return reply(w.inv[id] ? 200 : 404, w.inv[id] || {}); }
        if (method !== 'GET' || !id) return reply(404, {});
        return w.inv[id] ? reply(200, opt.gateway === 'swap' ? { ...w.inv[id], id: 'inv-other-000001' } : w.inv[id]) : reply(404, { type: 'invalid_request_error' });
    };
    const answers = {
        sub_pay_begin: () => opt.begin || { id: ID, halalas: 19999, expires_at: '2030-01-01T10:00:00+03:00', cancel: [], package: { ar: 'الأساسية', en: 'Basic', max: 3, days: 30 } },
        sub_pay_trial: (a) => (USERS[a.p_user]?.is_super_admin ? { id: ID, halalas: 100, expires_at: '2030-01-01T10:00:00+03:00', cancel: [] } : { error: 'forbidden' }),
        sub_pay_ready: (a) => ({ ok: Boolean(a.p_ref) && !opt.lateRow }),
        sub_pay_look: (a) => (w.row && w.row.id === a.p_id && w.row.owner === a.p_user ? { id: w.row.id, ref: w.row.ref, env: 'live', kind: 'package', status: w.row.status, total: 199.99, url: w.row.status === 'open' ? 'https://p/x' : null, failed: false, replaced: false, how: 'new', was_ended: true, package: { ar: 'الأساسية', en: 'Basic' }, starts_at: null, ends_at: null } : null),
        sub_pay_ask: (a) => (w.row && (a.p_id === w.row.id || a.p_ref === w.row.ref) && ['open', 'closed'].includes(w.row.status) && !opt.tooSoon ? { id: w.row.id, ref: w.row.ref, env: 'live' } : null),
        sub_pay_due: () => opt.due || [],
        sub_pay_seen: (a) => { if (opt.poison === a.p_id) return new Error('boom'); if (w.row?.id === a.p_id) { if (a.p_seen.status === 'paid') w.row.status = 'applied'; return { status: w.row.status }; }
            return { status: a.p_seen.status === 'paid' ? opt.paidBecomes || 'applied' : a.p_seen.status === 'missing' ? 'review' : ['expired', 'canceled'].includes(a.p_seen.status) ? 'closed' : 'open' }; },
        sub_pay_key_seen: () => null,
    };
    const createClient = () => ({
        auth: { getUser: async (jwt) => ({ data: { user: USERS[jwt] ? { id: jwt } : null }, error: null }) },
        from: (table) => {
            const q = { eq: {} };
            const chain = {
                select: () => chain, eq: (c, v) => { q.eq[c] = v; return chain; },
                maybeSingle: async () => {
                    if (opt.vault === 'down') return { data: null, error: { code: '42P01', message: 'relation public.app_secrets does not exist' } };
                    if (table === 'app_secrets') return { data: w.secrets[q.eq.key] ? { value: w.secrets[q.eq.key] } : null, error: null };
                    if (table === 'users') return { data: USERS[q.eq.id] || null, error: null };
                    throw new Error('جدولٌ غيرُ متوقَّع ' + table);
                },
            };
            return chain;
        },
        rpc: async (fn, args) => {
            const sent = JSON.parse(JSON.stringify(args || {}));   // ما يُسقطه JSON يُسقط هنا
            w.rpc.push({ fn, args: sent });
            const sig = opt.oldServer ? null : SIG[fn];
            const names = Object.keys(sent);
            if (!sig || names.some((n) => !sig.some((s) => s.name === n)) || sig.some((s) => !s.opt && !names.includes(s.name))) return { data: null, error: { code: 'PGRST202', message: fn } };
            const r = answers[fn](sent);
            return r instanceof Error ? { data: null, error: { code: 'P0001', message: r.message } } : { data: r, error: null };
        },
    });
    const helpers = moduleOf(HELPERS, {}, gateway);
    const adapters = moduleOf(adaptersSrc, { './helpers.ts': helpers }, gateway);
    const handler = loadEdgeSource(indexSrc, {
        env: { SUPABASE_URL: 'http://kong:8000', SUPABASE_SERVICE_ROLE_KEY: 'service', API_PUBLIC_URL: 'https://api.takisa.net/', SITE_ORIGIN: 'https://www.takisa.net' },
        createClient, fetch: gateway, imports: { './adapters.ts': adapters, './helpers.ts': helpers }, globals: { console: { error() {}, log() {}, warn() {} } }, label: 'merchant-pay',
    });
    w.call = async (op, { as, body = {}, headers = {}, method = 'POST' } = {}) => {
        const res = await handler(new Request(`https://api.takisa.net/functions/v1/merchant-pay?op=${op}`, {
            method, headers: { 'content-type': 'application/json', ...(as ? { authorization: 'Bearer ' + as } : {}), ...headers }, ...(method === 'GET' ? {} : { body: JSON.stringify(body) }),
        }));
        const text = await res.text();
        return { status: res.status, text, body: JSON.parse(text) };
    };
    w.did = (fn) => w.rpc.filter((x) => x.fn === fn);
    return w;
}
const openRow = (over = {}) => ({ id: ID, ref: 'inv-row-00000001', owner: SELLER, status: 'open', ...over });
const OLD = [1, 2].map((n) => ({ id: ID.slice(0, -1) + n, ref: 'inv-old-0000000' + n, env: 'live' }));
const paid = (over = {}) => ({ id: 'inv-row-00000001', status: 'paid', amount: 19999, currency: 'SAR',
    payments: [{ status: 'failed' }, ...(over.status && over.status !== 'paid' ? [] : [{ status: 'paid', created_at: '2026-12-25T10:00:00Z', updated_at: '2026-12-25T10:01:00Z' }])], ...over });

async function run(indexSrc, adaptersSrc) {
    const R = {};
    const W = (opt) => world(indexSrc, adaptersSrc, opt);
    const buy = { as: SELLER, body: { package_id: 1, halalas: 19999, max: 3, days: 30, lang: 'ar' } };
    // ① فتحُ الدفع
    let w = W(); let r = await w.call('sub_create', buy); let inv = w.net[0]?.body || {};
    R.create = r.status === 200 && r.body.id === ID && r.body.url === 'https://checkout.moyasar.com/invoices/inv-new-00000001' && !r.body.error;
    R.createArgs = JSON.stringify(w.did('sub_pay_begin')[0]?.args) === JSON.stringify({ p_store_id: SELLER, p_package_id: 1, p_halalas: 19999, p_max: 3, p_days: 30 });
    R.createReady = JSON.stringify(w.did('sub_pay_ready')[0]?.args) === JSON.stringify({ p_id: ID, p_ref: 'inv-new-00000001', p_url: 'https://checkout.moyasar.com/invoices/inv-new-00000001' });
    R.createUrls = inv.callback_url === 'https://api.takisa.net/functions/v1/merchant-pay?op=sub_notify' && inv.success_url === `https://www.takisa.net/subscription?pay=${ID}` && inv.back_url === inv.success_url;
    R.createBody = inv.expired_at === '2030-01-01T07:00:00.000Z' && inv.metadata?.checkout === ID && inv.description === 'اشتراك تاكي: الأساسية';
    R.noLeak = !r.text.includes(KEY) && !JSON.stringify(inv).includes(SELLER);
    w = W({ begin: { id: ID, halalas: 25000, expires_at: '2030-01-01T10:00:00+03:00', cancel: [], package: { ar: 'أ', en: 'Basic' } } });
    await w.call('sub_create', { ...buy, body: { ...buy.body, lang: 'en', store_id: OTHER, uid: OTHER, p_store_id: OTHER } }); inv = w.net[0]?.body || {};
    R.amountFromDb = inv.amount === 25000 && inv.description === 'TAKI subscription: Basic';
    R.ownerFromJwt = w.did('sub_pay_begin')[0]?.args.p_store_id === SELLER;
    w = W(); await w.call('sub_create', { ...buy, body: { package_id: '1', halalas: 199.99, max: '3' } });
    R.badNumbers = JSON.stringify(w.did('sub_pay_begin')[0]?.args) === JSON.stringify({ p_store_id: SELLER, p_package_id: null, p_halalas: null, p_max: null, p_days: null });
    w = W(); r = await w.call('sub_create', { body: buy.body }); const r2 = await w.call('sub_create', { body: { ...buy.body, uid: SELLER }, headers: { 'x-bot-secret': 'bot-secret' } });
    R.jwtOnly = r.status === 401 && r2.status === 401 && w.rpc.length === 0 && w.net.length === 0;
    w = W({ begin: { error: 'price_changed' } }); r = await w.call('sub_create', buy);
    R.refusal = r.status === 200 && r.body.error === 'price_changed' && w.net.length === 0;
    w = W({ begin: { id: ID, url: 'https://p/same', reused: true } }); r = await w.call('sub_create', buy);
    R.reused = r.body.url === 'https://p/same' && w.net.length === 0;
    w = W({ begin: { id: ID, halalas: 100, expires_at: '2030-01-01T10:00:00+03:00', cancel: OLD, package: {} } });
    const old = (world_, a, b) => { world_.inv['inv-old-00000001'] = paid({ id: 'inv-old-00000001', status: a }); world_.inv['inv-old-00000002'] = paid({ id: 'inv-old-00000002', status: b }); };
    const posts = (world_) => world_.net.filter((x) => x.method === 'POST').length; const puts = (world_) => world_.net.filter((x) => x.method === 'PUT');
    old(w, 'initiated', 'failed'); r = await w.call('sub_create', buy);
    R.cancelsOld = w.inv['inv-old-00000001'].status === 'canceled' && w.inv['inv-old-00000002'].status === 'canceled' && r.body.url?.startsWith('https://') && posts(w) === 1;
    R.cancelAfterOpen = w.net.findIndex((x) => x.method === 'POST') < w.net.findIndex((x) => x.method === 'PUT') && w.net.slice(0, 2).every((x) => x.method === 'GET');
    R.cancelQuick = puts(w).every((x) => x.wait === 4000) && w.net[0]?.wait === 6000 && w.net[1]?.wait === 6000;
    // دفع في صفحةٍ سابقةٍ ولم يصلنا خبرُها: لا تُفتح له صفحةٌ ثانية، ويُردّ إلى ما دفعه
    const again = { id: ID, halalas: 100, expires_at: '2030-01-01T10:00:00+03:00', cancel: OLD, package: {} };
    for (const [name, becomes] of [['applied', 'applied'], ['review', 'review']]) {
        w = W({ begin: again, paidBecomes: becomes }); old(w, 'initiated', 'paid'); r = await w.call('sub_create', buy);
        R['paidBefore_' + name] = r.body.paid === true && r.body.id === OLD[1].id && !r.body.url && posts(w) === 0 && puts(w).length === 0
            && JSON.stringify(w.did('sub_pay_ready')[0]?.args) === JSON.stringify({ p_id: ID, p_ref: '', p_url: '' });
    }
    // لم تُجب عنها: لا يُعرف أدفع فيها أم لا، فلا يُفتح له بابُ دفعٍ ثانٍ
    w = W({ begin: again, deaf: 'inv-old-00000002' }); old(w, 'initiated', 'paid'); r = await w.call('sub_create', buy);
    const wq = W({ begin: again, poison: OLD[1].id }); old(wq, 'initiated', 'paid'); const rq = await wq.call('sub_create', buy);
    R.unsureBefore = r.body.error === 'gateway_silent' && posts(w) === 0 && w.did('sub_pay_ready')[0]?.args.p_ref === '' && rq.body.error === 'gateway_silent' && posts(wq) === 0 && wq.did('sub_pay_ready')[0]?.args.p_ref === '';
    // انتهت سابقتُه أو لا تعرفها البوّابة: يمضي، ولا يُلغى ما ليس قائماً
    w = W({ begin: again }); w.inv['inv-old-00000001'] = paid({ id: 'inv-old-00000001', status: 'expired' }); r = await w.call('sub_create', buy);
    R.deadBefore = Boolean(r.body.url) && posts(w) === 1 && puts(w).length === 0 && w.did('sub_pay_seen').length === 2;
    // ② بوّابةٌ لا تُجيب أو ترفض: تُغلق المحاولةُ ولا يخرج رابط
    for (const [name, gateway, error, key] of [['down', 'down', 'gateway_silent', 'silent'], ['e500', '500', 'gateway_silent', 'silent'], ['e401', '401', 'gateway_refused', 'refused'], ['e400', '400', 'gateway_refused', 'rejected'], ['html', 'html', 'gateway_refused', 'rejected']]) {
        w = W({ gateway }); r = await w.call('sub_create', buy);
        R['fail_' + name] = r.status === 200 && r.body.error === error && !r.body.url && w.did('sub_pay_ready')[0]?.args.p_ref === '' && w.did('sub_pay_key_seen').map((x) => x.args.p_problem).join() === key;
    }
    // صفحةُ الدفع عند ميسر وحدها
    R.pageHost = true;
    for (const page of ['https://moyasar.com.evil.net/i/1', 'https://evilmoyasar.com/i/1', 'http://checkout.moyasar.com/i/1', 'https://checkout.moyasar.com@evil.net/i/1', 'https://checkout.moyasar.com:8443/i/1', 'javascript:alert(1)']) {
        w = W({ page }); r = await w.call('sub_create', buy);
        R.pageHost = R.pageHost && r.body.error === 'gateway_refused' && !r.text.includes(page) && w.did('sub_pay_ready')[0]?.args.p_url === '' && w.did('sub_pay_key_seen')[0]?.args.p_problem === 'rejected';
    }
    R.pageHostOk = (await W({ page: 'https://moyasar.com/pay/1' }).call('sub_create', buy)).body.url === 'https://moyasar.com/pay/1';
    w = W({ secrets: { sub_moyasar_key: '' } }); r = await w.call('sub_create', buy);
    R.noKey = r.body.error === 'gateway_refused' && w.net.length === 0 && w.did('sub_pay_ready').length === 1 && w.did('sub_pay_key_seen')[0]?.args.p_problem === 'refused';
    w = W({ lateRow: true }); r = await w.call('sub_create', buy);
    R.lateRow = r.body.error === 'gateway_silent' && !r.body.url && w.inv['inv-new-00000001']?.status === 'canceled';
    // ③ حالُ محاولتي
    w = W({ row: openRow() }); w.inv['inv-row-00000001'] = paid(); r = await w.call('sub_status', { as: SELLER, body: { id: ID } });
    R.status = r.body.status === 'applied' && JSON.stringify(w.did('sub_pay_seen')[0]?.args) === JSON.stringify({ p_id: ID, p_seen: { ref: 'inv-row-00000001', status: 'paid', amount: 19999, currency: 'SAR', paid_at: '2026-12-25T10:01:00Z' } });
    R.statusShape = Object.keys(r.body).sort().join() === 'ends_at,failed,how,id,kind,package,replaced,starts_at,status,total,url,was_ended';
    R.statusWait = w.net[0]?.wait === 8000;
    // أُغلقت الصفحةُ ثمّ أكّد البنكُ دفعةً كانت عنده: المالُ وصل، فيُقرأ من الدفعة نفسِها — وما رُدّ لا يُحسب مدفوعاً
    const seen = async (over) => { w = W({ row: openRow() }); w.inv['inv-row-00000001'] = paid(over); await w.call('sub_status', { as: SELLER, body: { id: ID } }); const a = w.did('sub_pay_seen')[0]?.args.p_seen; return [a?.status, a?.amount, a?.currency, a?.paid_at?.slice(0, 16)].join(); };
    const got_ = [{ status: 'failed' }, { status: 'paid', amount: 19998, currency: 'SAR', updated_at: '2026-12-25T10:05:00Z' }];
    R.latePaid = (await seen({ status: 'canceled', payments: got_ })) === 'paid,19998,SAR,2026-12-25T10:05' && (await seen({ status: 'expired', payments: got_ })) === 'paid,19998,SAR,2026-12-25T10:05'
        && (await seen({ status: 'canceled', payments: [{ status: 'failed' }, { status: 'refunded', amount: 19999 }] })).startsWith('canceled,') && (await seen({ status: 'refunded', payments: got_ })).startsWith('refunded,');
    R.keyOk = w.did('sub_pay_key_seen')[0]?.args.p_problem === null;
    w = W({ row: openRow() }); w.inv['inv-row-00000001'] = paid(); r = await w.call('sub_status', { as: OTHER, body: { id: ID } });
    R.statusOwner = r.status === 404 && w.net.length === 0;
    w = W({ row: openRow({ status: 'applied' }) }); r = await w.call('sub_status', { as: SELLER, body: { id: ID } }); const w3 = W({ row: openRow(), tooSoon: true }); const r3 = await w3.call('sub_status', { as: SELLER, body: { id: ID } });
    R.statusQuiet = r.body.status === 'applied' && w.net.length === 0 && r3.body.status === 'open' && w3.net.length === 0;
    w = W({ row: openRow() }); r = await w.call('sub_status', { as: SELLER, body: { id: "x' OR 1=1" } });
    R.statusId = r.status === 404 && w.rpc.length === 0;
    // ④ إشعارُ البوّابة: رقمٌ لا أكثر
    w = W({ row: openRow() }); w.inv['inv-row-00000001'] = paid({ status: 'initiated', payments: [] }); r = await w.call('sub_notify', { body: { id: 'inv-row-00000001', status: 'paid', amount: 19999, currency: 'SAR' } });
    R.notifyAsks = r.status === 200 && w.did('sub_pay_seen')[0]?.args.p_seen.status === 'initiated' && w.row.status === 'open';
    w = W({ row: openRow() }); r = await w.call('sub_notify', { body: { id: 'inv-unknown-0001' } }); const w4 = W({ row: openRow() }); const r4 = await w4.call('sub_notify', { body: { id: '../../v1/payments?x=' } });
    R.notifyUnknown = r.status === 200 && w.net.length === 0 && r4.status === 200 && w4.rpc.length === 0;
    // ⑤ دورةُ القاعدة
    const due = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: ID.slice(0, -1) + n, ref: `inv-due-0000000${n}` }));
    w = W({ due, poison: due[1].id }); due.forEach((d) => { w.inv[d.ref] = paid({ id: d.ref }); }); r = await w.call('sub_sweep', { headers: { 'x-taki-sweep': SWEEP } });
    R.sweepMany = w.did('sub_pay_due')[0]?.args.p_limit === 50;
    R.sweep = r.body.asked === 7 && new Set(w.did('sub_pay_seen').map((x) => x.args.p_id)).size === 7;
    w = W({ due }); r = await w.call('sub_sweep', { headers: { 'x-taki-sweep': 'x' } }); const r5 = await w.call('sub_sweep', { as: ADMIN }); const w5 = W({ due, secrets: { sub_sweep_secret: '' } }); const r6 = await w5.call('sub_sweep', { headers: { 'x-taki-sweep': '' } });
    R.sweepSecret = r.status === 401 && r5.status === 401 && r6.status === 401 && w.rpc.length === 0 && w5.rpc.length === 0;
    // تعطّلت القراءةُ من الداخل: لا مالَ يُسأل عنه، ولا يُقال للسائل ما الذي تعطّل
    w = W({ due, vault: 'down' }); r = await w.call('sub_sweep', { headers: { 'x-taki-sweep': SWEEP } });
    R.innerQuiet = r.status === 500 && JSON.stringify(r.body) === '{"error":"INTERNAL"}' && w.net.length === 0 && w.rpc.length === 0;
    // نُودينا ولا موعدَ لأحد: يُرى هل عادت البوّابة
    w = W(); r = await w.call('sub_sweep', { headers: { 'x-taki-sweep': SWEEP } }); const w12 = W({ gateway: 'down' }); await w12.call('sub_sweep', { headers: { 'x-taki-sweep': SWEEP } });
    R.sweepProbe = r.body.asked === 0 && w.net.length === 1 && w.net[0].path === '/v1/invoices?limit=1' && w.did('sub_pay_key_seen')[0]?.args.p_problem === null && w12.did('sub_pay_key_seen')[0]?.args.p_problem === 'silent';
    R.sweepGet = (await W({ due }).call('sub_sweep', { method: 'GET', headers: { 'x-taki-sweep': SWEEP } })).status === 404;
    w = W({ due: due.slice(0, 1), gateway: '401' }); await w.call('sub_sweep', { headers: { 'x-taki-sweep': SWEEP } });
    R.sweepRefused = w.did('sub_pay_key_seen')[0]?.args.p_problem === 'refused' && w.did('sub_pay_seen').length === 0;
    // ⑥ جوابٌ لا يُبنى عليه شيء لا يصل القاعدة
    for (const [name, gateway] of [['down', 'down'], ['e500', '500'], ['html', 'html'], ['swap', 'swap']]) {
        w = W({ row: openRow(), gateway }); w.inv['inv-row-00000001'] = paid(); r = await w.call('sub_status', { as: SELLER, body: { id: ID } });
        R['mute_' + name] = r.body.status === 'open' && w.did('sub_pay_seen').length === 0 && w.did('sub_pay_key_seen').map((x) => x.args.p_problem).join() === (['down', 'e500'].includes(name) ? 'silent' : '');
    }
    w = W({ row: openRow() }); await w.call('sub_status', { as: SELLER, body: { id: ID } });
    R.missing = w.did('sub_pay_seen')[0]?.args.p_seen.status === 'missing';
    w = W({ row: openRow() }); w.inv['inv-row-00000001'] = paid({ amount: '19999', currency: undefined, payments: null }); await w.call('sub_status', { as: SELLER, body: { id: ID } });
    R.noGuess = JSON.stringify(w.did('sub_pay_seen')[0]?.args.p_seen) === JSON.stringify({ ref: 'inv-row-00000001', status: 'paid' });
    // ⑦ المدير
    w = W(); r = await w.call('sub_trial', { as: ADMIN }); inv = w.net[0]?.body || {};
    R.trial = r.body.url?.startsWith('https://') && inv.amount === 100 && inv.success_url === `https://www.takisa.net/admin?tab=sellers&pay=${ID}`;
    w = W(); r = await w.call('sub_trial', { as: OTHER }); R.trialSuper = r.body.error === 'forbidden' && w.net.length === 0;
    w = W(); r = await w.call('sub_check', { as: OTHER }); const r7 = await w.call('sub_check', { as: SELLER }); R.checkSuper = r.status === 403 && r7.status === 403 && w.net.length === 0;
    w = W(); r = await w.call('sub_check', { as: ADMIN }); const w8 = W({ gateway: '401' }); const r8 = await w8.call('sub_check', { as: ADMIN }); const w9 = W({ gateway: 'down' }); const r9 = await w9.call('sub_check', { as: ADMIN });
    R.check = r.body.ok === true && w.did('sub_pay_key_seen')[0]?.args.p_problem === null && r8.body.problem === 'refused' && w8.did('sub_pay_key_seen')[0]?.args.p_problem === 'refused' && r9.body.problem === 'unreachable' && w9.did('sub_pay_key_seen')[0]?.args.p_problem === 'silent';
    const w11 = W({ gateway: '400' }); w11.secrets.sub_moyasar_key = KEY; const r11 = await w11.call('sub_check', { as: ADMIN }); R.checkOnly = r11.body.ok === true;
    R.checkNoKey = (await W({ secrets: { sub_moyasar_key: '' } }).call('sub_check', { as: ADMIN })).body.problem === 'no_key';
    // ⑧ خادمٌ لم تصله الهجرةُ بعد، وإغراق
    r = await W({ oldServer: true }).call('sub_create', buy); R.notReady = r.status === 503 && r.body.error === 'NOT_READY';
    w = W(); const codes = []; for (let i = 0; i < 9; i++) codes.push((await w.call('sub_create', buy)).status); R.rate = codes.slice(0, 8).every((c) => c === 200) && codes[8] === 429;
    R.unknown = (await W().call('sub_nothing', { as: SELLER })).status === 404;
    return R;
}

(async () => {
    check('⓪ تواقيعُ الدوالّ مقروءةٌ من الهجرة', ['begin', 'ready', 'seen', 'ask', 'due', 'look', 'trial', 'key_seen'].every((n) => SIG['sub_pay_' + n]?.length), JSON.stringify(Object.keys(SIG)));
    const R = await run(INDEX, ADAPTERS);
    for (const [k, v] of Object.entries(R)) check(k, v === true);
    check('عددُ الحالات', Object.keys(R).length === 60, String(Object.keys(R).length));

    const breakOf = makeBreakOf(check);
    const I = (src) => run(src, ADAPTERS); const A = (src) => run(INDEX, src);
    for (const go of [
        breakOf('المبلغُ من المتصفّح', INDEX, 'halalas: Number(b.halalas)', 'halalas: 19999', I, ['amountFromDb'], ['create']),
        breakOf('صاحبُ الطلب من جسمه', INDEX, "p_store_id: uid,", "p_store_id: String(body.store_id || uid),", I, ['ownerFromJwt'], ['create']),
        breakOf('سرُّ البوت يكفي', INDEX, "const uid = req.headers.get('x-bot-secret') ? null : await resolveUid(req, body);", 'const uid = await resolveUid(req, body);', I, ['jwtOnly'], ['create']),
        breakOf('محاولةُ غيره تُسأل', INDEX, "        if (!c) return json(404, { error: 'NOT_FOUND' });\n        const a", '        const a', I, ['statusOwner'], ['status']),
        breakOf('الكسرُ يُقبل رقماً', INDEX, "(typeof v === 'number' && Number.isSafeInteger(v) ? v : null)", '(Number(v))', I, ['badNumbers'], ['create']),
        breakOf('الرفضُ لا يوقف', INDEX, '    if (b.error) return json(200, { error: b.error });\n', '', I, ['refusal'], ['create']),
        breakOf('الرابطُ القائمُ يُفتح ثانيةً', INDEX, '    if (b.url) return json(200, { id: b.id, url: b.url });', '', I, ['reused'], ['create']),
        breakOf('السابقُ لا يُلغى', INDEX, "    await Promise.all(before.filter((c) => now[c.id] === 'open').map((c) => subCancelInvoice(key, c.ref)));\n", '', I, ['cancelsOld'], ['create']),
        breakOf('يُلغى ما ليس قائماً', INDEX, "before.filter((c) => now[c.id] === 'open').map(", 'before.map(', I, ['deadBefore'], ['cancelsOld']),
        breakOf('لا يُسأل عن سابقته', INDEX, 'Array.isArray(b.cancel) ? b.cancel as SubAsk[] : []', '[] as SubAsk[]', I, ['paidBefore_applied', 'paidBefore_review', 'unsureBefore'], ['create']),
        breakOf('المدفوعةُ التي تنتظر قراراً تُنسى', INDEX, "now[c.id] === 'applied' || now[c.id] === 'review');", "now[c.id] === 'applied');", I, ['paidBefore_review'], ['paidBefore_applied']),
        breakOf('المحاولةُ الجديدةُ تبقى معلّقة', INDEX, 'if (paid) { await shut(); return', 'if (paid) { return', I, ['paidBefore_applied'], ['create']),
        breakOf('وما لم يُعرف مصيرُه كذلك', INDEX, "now[c.id] === 'unknown')) { await shut(); return", "now[c.id] === 'unknown')) { return", I, ['unsureBefore'], ['create']),
        breakOf('الصامتةُ تُحسب غيرَ مدفوعة', INDEX, "now[c.id] === 'unreachable' || now[c.id] === 'unknown'", "now[c.id] === 'unknown'", I, ['unsureBefore'], ['create']),
        breakOf('وتعثّرُ القاعدة كذلك', INDEX, "now[c.id] === 'unreachable' || now[c.id] === 'unknown'", "now[c.id] === 'unreachable'", I, ['unsureBefore'], ['create']),
        breakOf('الإلغاءُ ينتظر طويلاً', ADAPTERS, "'PUT', undefined, 4_000);", "'PUT');", A, ['cancelQuick'], ['cancelsOld']),
        breakOf('والسؤالُ كذلك', INDEX, 'await subAskAll(before, 6_000);', 'await subAskAll(before);', I, ['cancelQuick'], ['cancelsOld']),
        breakOf('المواقعُ لا تُرسل', INDEX, ', p_max: whole(body.max), p_days', ', p_days', I, ['create', 'createArgs']),
        breakOf('صفحةٌ عند غير ميسر', ADAPTERS, 'if (ref && isGatewayPage(url))', "if (ref && url.startsWith('https://'))", A, ['pageHost'], ['create']),
        breakOf('نطاقٌ يشبهه', ADAPTERS, '/(^|\\.)moyasar\\.com$/', '/moyasar\\.com$/', A, ['pageHost'], ['create', 'pageHostOk']),
        breakOf('الدورةُ بعددٍ قليل', INDEX, "'sub_pay_due', { p_limit: 50 }", "'sub_pay_due', { p_limit: 20 }", I, ['sweepMany'], ['sweep']),
        breakOf('فاتورةٌ لم تُحفظ تُعطى', INDEX, 'if (ready?.ok !== true) {', 'if (false) {', I, ['lateRow'], ['create']),
        breakOf('المحاولةُ الفاشلةُ لا تُغلق', INDEX, "p_ref: made?.ok ? made.value.ref : ''", "p_ref: made?.ok ? made.value.ref : 'x'", I, ['fail_down', 'fail_e401'], ['create']),
        breakOf('رفضُ المفتاح لا يُقال', INDEX, "        await subDb('sub_pay_key_seen', { p_problem: made?.problem === 'unreachable' ? 'silent' : made?.problem || 'refused' });\n", '', I, ['fail_e401', 'fail_e400', 'fail_down'], ['create']),
        breakOf('كلُّ تعثّرٍ رفضٌ للمفتاح', INDEX, "made?.problem === 'unreachable' ? 'silent' : made?.problem || 'refused' });", "made?.problem || 'refused' });", I, ['fail_down'], ['fail_e401']),
        breakOf('صمتُ البوّابة لا يُقال', INDEX, "    else if (failed.has('unreachable')) await subDb('sub_pay_key_seen', { p_problem: 'silent' });\n", '', I, ['mute_down', 'mute_e500'], ['sweepRefused']),
        breakOf('ولا يُرى هل عادت', INDEX, 'if (!due.length) await subKeyCheck();', '', I, ['sweepProbe'], ['sweep']),
        breakOf('والمفقودةُ «دُفعت»', INDEX, "r.value.status === 'missing' ? 'missing' : String(s || 'unknown')", "String(s || 'unknown')", I, ['deadBefore'], ['paidBefore_applied']),
        breakOf('رفضُ الفتح يُقال رفضَ مفتاح', INDEX, "made?.problem || 'refused' });", "'refused' });", I, ['fail_e400'], ['fail_e401']),
        breakOf('مالٌ وصل على صفحةٍ أُغلقت «ملغاة»', ADAPTERS, "const late = !!paid && ", 'const late = false && !!paid && ', A, ['latePaid'], ['status']),
        breakOf('والمردودُ يُحسب مدفوعاً', ADAPTERS, "!['paid', 'refunded', 'voided'].includes(str(b.status))", "str(b.status) !== 'paid'", A, ['latePaid'], ['status']),
        breakOf('ومبلغُه مبلغُ الفاتورة لا ما دُفع', ADAPTERS, 'const money = late ? paid : b;', 'const money = b;', A, ['latePaid'], ['status']),
        breakOf('الإشعارُ يُصدَّق', INDEX, 'const r = await subReadInvoice(key, c.ref, waitMs);', "const r = op_paid ? { ok: true as const, value: { ref: c.ref, status: 'paid' } } : await subReadInvoice(key, c.ref);".replace('op_paid', 'true'), I, ['notifyAsks', 'mute_down'], ['create']),
        breakOf('رقمٌ مشوَّهٌ يصل القاعدة', INDEX, '/^[A-Za-z0-9-]{8,80}$/.test(ref)', 'ref', I, ['notifyUnknown'], ['notifyAsks']),
        breakOf('الدورةُ بلا سرّ', INDEX, "if (!secret || !timingSafeEqual(secret, req.headers.get('x-taki-sweep') || ''))", 'if (false)', I, ['sweepSecret'], ['sweep']),
        breakOf('سرٌّ فارغٌ يفتح', INDEX, 'if (!secret || !timingSafeEqual', 'if (!timingSafeEqual', I, ['sweepSecret'], ['sweep']),
        breakOf('واحدةٌ تحبس الدورة', INDEX, "} catch (e) { console.error('sub_seen_failed:', c.id, String((e as Error)?.message || e).slice(0, 160)); }", '} finally { /* */ }', I, ['sweep'], ['sweepSecret']),
        breakOf('الحالُ لا تُقرأ بعد السؤال', INDEX, 'await subAskAll([a]); c = await look() || c;', 'await subAskAll([a]);', I, ['status'], ['statusOwner']),
        breakOf('رقمُ الفاتورة يخرج', INDEX, 'return json(200, { id: cid, kind,', 'return json(200, { ref: c.ref, id: cid, kind,', I, ['statusShape'], ['status']),
        breakOf('معرّفٌ مشوَّه', INDEX, "if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return json(404, { error: 'NOT_FOUND' });", '', I, ['statusId'], ['status']),
        breakOf('أيُّ مديرٍ يفحص المفتاح', INDEX, 'me.is_super_admin !== true || ', '', I, ['checkSuper'], ['check']),
        breakOf('خادمٌ قديمٌ «عطل»', INDEX, "if (error?.code === 'PGRST202') throw new SubNotReady(fn);", '', I, ['notReady'], ['create']),
        breakOf('بلا حدّ', INDEX, 'if (rateLimited(`sp_${uid}`, 8))', 'if (false)', I, ['rate'], ['create']),
        breakOf('العطلُ الداخليُّ يُقال للسائل', INDEX, "json(500, { error: 'INTERNAL' })", "json(500, { error: 'INTERNAL', detail: String((e as Error)?.message || e) })", I, ['innerQuiet'], ['sweepSecret']),
        breakOf('الاشتراكُ بنداء GET', INDEX, "if (op.startsWith('sub_') && req.method === 'POST')", "if (op.startsWith('sub_'))", I, ['sweepGet'], ['sweep']),
        breakOf('جوابُ فاتورةٍ أخرى يُقبل', ADAPTERS, "if (str(b.id) !== ref || !str(b.status))", 'if (!str(b.status))', A, ['mute_swap'], ['status']),
        breakOf('الغائبُ يُخمَّن', ADAPTERS, '...(Number.isInteger(money.amount) ? { amount: money.amount as number } : {}),', 'amount: Number(money.amount),', A, ['noGuess'], ['status']),
        breakOf('ما لا تعرفه يُسكت عنه', ADAPTERS, "if (r.value.status === 404) return { ok: true, value: { ref, status: 'missing' } };", "if (r.value.status === 404) return { ok: false, problem: 'rejected' };", A, ['missing'], ['status']),
        breakOf('الخطأُ ٥٠٠ جواب', ADAPTERS, "if (r.status === 429 || r.status >= 500) return { ok: false, problem: 'unreachable' };", '', A, ['fail_e500'], ['create']),
        breakOf('نداءٌ بلا مهلة', ADAPTERS, 'body: payload ? JSON.stringify(payload) : undefined,\n            signal: AbortSignal.timeout(waitMs),\n', 'body: payload ? JSON.stringify(payload) : undefined,\n', A, ['create']),
        breakOf('أوّلُ دفعةٍ لا المدفوعة', ADAPTERS, ".find((p) => p?.status === 'paid');\n    // أكّد", '[0];\n    // أكّد', A, ['status', 'latePaid'], ['create']),
        breakOf('انتهاءٌ بيومٍ لا بساعة', ADAPTERS, 'expired_at: new Date(ask.expiresAt).toISOString(),', 'expired_at: ask.expiresAt.slice(0, 10),', A, ['create']),
    ]) await go();

    console.log(`الدفعُ من الموقع — دالّةُ الحافة: نجح ${good} · فشل ${bad}`);
    process.exit(bad ? 1 : 0);
})();
