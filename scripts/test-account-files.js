#!/usr/bin/env node
/**
 * محوُ ملفّات الحسابات المحذوفة — دالّةُ الحافة `account-files` (v17.51).
 * ═════════════════════════════════════════════════════════════════════
 * تُشغَّل الدالّةُ نفسُها على قاعدةٍ وخدمةِ تخزينٍ وهميّتين. (وعلى الحقيقيّتين — storage-api 1.60.4 وedge-runtime وPostgREST
 * وPostgreSQL — رحلةٌ كاملةٌ بملفّاتٍ على القرص، قبل النشر.)
 *  ① لا تعمل إلّا لمن يحمل السرّ: لا بسرٍّ خاطئ، ولا حين لا سرَّ في القاعدة.
 *  ② تمحو كلَّ ما تقوله القاعدة، بدفعاتٍ صغيرة، وتقف حين لا يبقى شيء.
 *  ③ ملفٌّ لا يُمحى لا يحبس غيرَه ولا يدور بها إلى الأبد، ويُقال.
 *  ④ وجوابُها أعدادٌ: لا اسمَ ملفٍّ فيه ولا معرّفَ حساب.
 *  🔨 وكلُّ فحصٍ يُكسر وحده فيسقط هو.
 */
/* global Request */
'use strict';
process.exitCode = 1;

const { loadEdgeSource, readEdgeSource } = require('./lib/edgeFn');
const { makeBreakOf } = require('./lib/breakOf');

const SOURCE = readEdgeSource('supabase/functions/account-files/index.ts');
const SECRET = 's'.repeat(64);
const WHO = '50000000-0000-4000-8000-000000000001';

let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };
const quiet = { ...console, error: () => {}, warn: () => {} };

/** قاعدةٌ تعطي كلَّ ملفٍّ مرّةً في الليلة، وخدمةُ تخزينٍ تمحو — وساعةٌ تتقدّم ثانيةً مع كلّ سؤالٍ عنها. */
function world(source, { files = [], secret = SECRET, stuck = [], broken = [], dbDown = false, tick = 1000 } = {}) {
    const left = new Set(files), given = new Set(), seen = { rpc: 0, batches: [], limits: [] };
    let clock = 1_800_000_000_000;
    const due = (limit) => {
        const out = {};
        for (const f of [...left].filter((x) => !given.has(x)).slice(0, limit)) given.add(f) && (out[f.slice(0, f.indexOf('/'))] ||= []).push(f.slice(f.indexOf('/') + 1));
        return Object.entries(out).map(([bucket, names]) => ({ bucket, names }));
    };
    const db = {
        rpc: async (fn, args) => {
            seen.rpc += 1; seen.limits.push(args.p_limit);
            if (fn !== 'account_files_due') return { data: null, error: { code: 'PGRST202', message: fn } };
            return dbDown ? { data: null, error: { code: '57014', message: 'timeout' } } : { data: due(args.p_limit), error: null };
        },
        from: (table) => ({ select: () => ({ eq: (_c, key) => ({ maybeSingle: async () => ({ data: table === 'app_secrets' && key === 'account_files_secret' && secret !== null ? { value: secret } : null, error: null }) }) }) }),
        storage: { from: (bucket) => ({ remove: async (names) => {
            seen.batches.push([bucket, names.length]);
            if (broken.includes(bucket)) return { data: null, error: { message: 'storage down' } };
            const gone = names.filter((n) => left.has(`${bucket}/${n}`) && !stuck.includes(`${bucket}/${n}`));
            gone.forEach((n) => left.delete(`${bucket}/${n}`));
            return { data: gone.map((name) => ({ name })), error: null };
        } }) },
    };
    class Clock extends Date { static now() { clock += tick; return clock; } }
    const handler = loadEdgeSource(source, { env: { SUPABASE_URL: 'http://db', SUPABASE_SERVICE_ROLE_KEY: 'k' }, createClient: () => db, globals: { console: quiet, Date: Clock }, label: 'account-files' });
    const call = async ({ method = 'POST', body = '{"op":"sweep"}', key = SECRET } = {}) => {
        const r = await handler(new Request('http://fn/account-files', { method, headers: key === null ? {} : { 'x-taki-sweep': key }, body: method === 'POST' ? body : undefined }));
        const text = await r.text();
        return { status: r.status, text, ...JSON.parse(text) };
    };
    return { call, left, seen };
}
const many = (n, bucket = 'deals') => Array.from({ length: n }, (_, i) => `${bucket}/${WHO}/${i}.jpg`);

async function cases(source) {
    const got = {}, some = many(3);
    const nothing = async (opts, ask) => { const w = world(source, { files: some, ...opts }), r = await w.call(ask); return { r, still: w.left.size === some.length, w }; };
    {
        const get = await nothing({}, { method: 'GET' }), other = await nothing({}, { body: '{"op":"release-probe"}' }), junk = await nothing({}, { body: 'x' });
        got.op = get.r.status === 405 && [other, junk].every((x) => x.r.status === 404 && x.r.error === 'UNKNOWN_OP' && x.w.seen.rpc === 0) && [get, other, junk].every((x) => x.still);
    }
    {
        const bad = [await nothing({}, { key: null }), await nothing({}, { key: 'x'.repeat(64) }), await nothing({}, { key: SECRET.slice(1) })];
        got.secret = bad.every((x) => x.r.status === 401 && x.still && x.w.seen.rpc === 0);
        const none = [await nothing({ secret: null }, { key: null }), await nothing({ secret: null }, { key: 'undefined' }), await nothing({ secret: '' }, { key: null })];
        got.unset = none.every((x) => x.r.status === 401 && x.still);
    }
    {
        const w = world(source, { files: [...many(1230), ...many(7, 'verifications'), ...many(3, 'chat'), ...many(2, 'complaints')], tick: 100 }), r = await w.call();
        got.all = r.status === 200 && r.done === true && r.removed === 1242 && w.left.size === 0;
        got.batch = w.seen.batches.length > 0 && w.seen.batches.every(([, n]) => n >= 1 && n <= 100) && w.seen.limits.every((n) => n > 0 && n <= 1000);
        got.quiet = !/\.jpg|50000000/.test(r.text) && !r.text.includes(SECRET);
    }
    {
        const w = world(source, { files: many(250), stuck: [`deals/${WHO}/5.jpg`] }), r = await w.call();
        got.stuck = r.status === 502 && r.error === 'NOT_REMOVED' && r.removed === 249 && w.left.size === 1 && w.seen.rpc === 2 && !/\.jpg/.test(r.text);
    }
    {
        const w = world(source, { files: [...many(150), ...many(4, 'verifications')], broken: ['deals'] }), r = await w.call();
        got.others = r.status === 502 && r.removed === 4 && [...w.left].every((f) => f.startsWith('deals/')) && w.left.size === 150;
    }
    { const x = await nothing({ dbDown: true }); got.db = x.r.status === 502 && x.r.error === 'DB' && x.still; }
    { const w = world(source, { files: many(2, 'backups') }), r = await w.call(); got.bucket = r.status === 502 && w.left.size === 2 && w.seen.batches.length === 0; }
    { const w = world(source, { files: many(3000), tick: 20_000 }), r = await w.call(); got.budget = r.status === 200 && r.done === false && r.removed > 0 && w.left.size > 0; }
    return got;
}
const NAMES = {
    op: '① غيرُ عمليّتها لا يصل القاعدة', secret: '① بلا سرٍّ أو بسرٍّ خاطئ: لا يُسأل ولا يُمحى', unset: '① ولا سرَّ في القاعدة: لا يفتحها فراغٌ ولا «undefined»',
    all: '② يُمحى كلُّ شيءٍ من المستودعات الأربعة', batch: '② بدفعاتٍ لا تزيد على مئة', bucket: '② ومستودعٌ لا تعرفه لا تلمسه', budget: '② وما لم يسعه الوقتُ يُقال إنه لم يكتمل',
    stuck: '③ ملفٌّ لا يُمحى: يقف ويُقال، وغيرُه مُحي', others: '③ ومستودعٌ متوقّفٌ لا يحبس غيرَه', db: '③ والقاعدةُ لا تجيب: يُقال',
    quiet: '④ الجوابُ أعدادٌ وحدها',
};

const breakOf = makeBreakOf(check);
const broken = new Set();
const breakIt = (name, from, to, fall) => { fall.forEach((k) => broken.add(k)); return breakOf(name, SOURCE, from, to, cases, fall, Object.keys(NAMES).filter((k) => !fall.includes(k)))(); };

(async () => {
    console.log('\nمحوُ ملفّات الحسابات المحذوفة');
    const now = await cases(SOURCE);
    for (const k of Object.keys(NAMES)) check(NAMES[k], now[k] === true);
    console.log('\n🔨 كسرات');
    await breakIt('أيُّ نداءٍ يمحو', "if (body?.op !== 'sweep') return json(404, { error: 'UNKNOWN_OP' });", '', ['op']);
    await breakIt('أيُّ سرٍّ يفتح', 'return diff === 0;', 'return true;', ['secret']);
    await breakIt('غيابُ السرّ يفتح', 'if (!data?.value || !(await sameSecret(String(data.value),', 'if (!(await sameSecret(String(data?.value),', ['unset']);
    await breakIt('دورةٌ واحدة', 'while (Date.now() < end) {', 'for (let once = true; once; once = false) {', ['all', 'stuck', 'others']);
    await breakIt('دفعةٌ بألف', 'const BATCH = 100;', 'const BATCH = 1000;', ['batch']);
    await breakIt('مستودعٌ غريبٌ يُمحى منه', "if (!BUCKETS.includes(bucket)) return json(502, { error: 'BUCKET', removed });", '', ['bucket']);
    await breakIt('بلا حدٍّ للوقت', 'while (Date.now() < end)', 'while (end)', ['budget']);
    await breakIt('ما لم يُمحَ لا يُقال', 'if (removed === asked)', 'if (asked)', ['stuck', 'others']);
    await breakIt('يُعدّ ما طُلب لا ما مُحي', 'removed += gone?.length ?? 0;', 'removed += names.slice(i, i + BATCH).length;', ['stuck', 'others']);
    await breakIt('أوّلُ خطأٍ يوقف الباقي', "if (failed) console.error('remove', bucket, failed.message);", "if (failed) return json(502, { error: 'STORAGE', removed });", ['others']);
    await breakIt('خطأُ القاعدة يُقرأ «لا شيء»', "return json(502, { error: 'DB', removed });", 'return json(200, { done: true, removed });', ['db']);
    await breakIt('الجوابُ يسرد الملفّات', 'new Response(JSON.stringify(body),', "new Response(JSON.stringify({ ...(body as object), of: '50000000' }),", ['quiet']);
    check('وكلُّ فحصٍ أسقطته كسرة', Object.keys(NAMES).every((k) => broken.has(k)), Object.keys(NAMES).filter((k) => !broken.has(k)).join(' '));
    console.log(`\n${failed ? '❌' : '✅'} دالّةُ محو الملفّات: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed ? 1 : 0;
})();
