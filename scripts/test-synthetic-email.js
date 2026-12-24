#!/usr/bin/env node
'use strict';
/**
 * test-synthetic-email.js — لا رسالةَ تخرج إلى عنوانٍ بلا صندوق بريد (v17.33) — بالتنفيذ لا بالقراءة.
 *
 * 🔴 العيبُ الذي يحرسه (قِيس على GoTrue حقيقيّ قبل الإصلاح): حسابُ تيليجرام بريدُه مصطنع
 *    `tg<المعرّف>@telegram.taki.app`، وحسابُ جوّالٍ قديمٌ بريدُه `<الجوال>@taki.app` — ونطاقُ `taki.app` ليس لنا.
 *    فطلبُ «نسيت كلمة المرور» لمثل هذا الحساب كان يُخرج رسالةً فيها رابطٌ يفتحه إلى مَن يملك ذلك النطاق.
 *    العلاجُ في ثلاثة مواضع تُقارَن هنا: النطاقُ الجديد `.invalid` (محجوزٌ في RFC 2606 فلا يستقبل بريداً أبداً)
 *    في دالّة `telegram-auth` وفي الهجرة، وتعرّفُ الموقع عليه، ودالّةُ `phone-login` لا تطلب رسالةً لعنوانٍ بلا صندوق.
 *
 * ① `phone-login` نفسُها (مترجمةً، فوق قاعدةٍ وهميّةٍ و`fetch` مسجَّل): استعادةٌ لحساب تيليجرام أو لحسابٍ قديم
 *    ⇒ `found:false` بلا أيّ نداءٍ لـ`/recover` — بالنطاقين القديم والجديد. وحسابٌ ببريدٍ حقيقيّ يُطلب له كما كان.
 *    وتحقّقُ الرمز لا يُسأل عنه GoTrue. والدخولُ بكلمة السرّ للحساب القديم لا يتأثّر.
 * ② المواضعُ الثلاثة تتّفق: النطاقُ الذي تصنعه `telegram-auth` يعرفه الموقع وتعرفه `phone-login`، وما تكتبه
 *    الهجرةُ هو هو، وعنوانُ الحساب القديم بعد الهجرة بلا صندوقٍ عند `phone-login`.
 * ③ لا موضعَ في الكود يصنع عنواناً على `taki.app` (التعرّفُ على القديم وحده يذكره).
 * ④ الموقع: ردُّ `reason:'telegram'` يُقال لصاحبه بلغتين قبل «لم نجد حساباً».
 * 🔨 كسرات: كلُّ حارسٍ يُنزع وحده من نسخةٍ في الذاكرة فيسقط فحصُه هو.
 */
process.exitCode = 1;
/* global Response */

const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const { walk } = require('./lib/walk');
const { loadEdgeSource, readEdgeSource, post, strictAdmin } = require('./lib/edgeFn');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let passed = 0;
let failed = 0;
let done = false;
const check = (name, ok, detail) => {
    if (ok) passed++; else failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};
process.on('beforeExit', () => {
    if (!done) { console.error('❌ test-synthetic-email: لم يكتمل (وعدٌ لم يُحسم)'); process.exit(1); }
});

const AR = /[\u0621-\u064A]/;
const ENV = { SUPABASE_URL: 'http://kong.test', SUPABASE_SERVICE_ROLE_KEY: 'service-key', SUPABASE_ANON_KEY: 'anon-key' };
const PASSWORD = 'Correct-Horse-9';

/** جوّالٌ ⇐ بريدُ حسابه، كما تُعيده `taki_phone_login_gate` (والإدارةُ لا تُعاد أصلاً). */
const BOOK = {
    '0557002002': 'tg7002@telegram.taki.app',
    '0557002003': 'tg7003@telegram.taki.invalid',
    '0551234567': '0551234567@taki.app',
    '0551234568': '0551234568@taki.invalid',
    '0500000033': 'buyer3@example.com',
    '0500000044': 'someone@mytaki.app',
};

async function phoneCases(source) {
    const out = {};
    const run = async (body) => {
        const net = [];
        const fake = strictAdmin({
            rpc: {
                taki_phone_login_gate: (a) => ({ data: { email: BOOK[a.p_phone] || null }, error: null }),
                taki_phone_login_mark: () => ({ data: null, error: null }),
            },
        });
        const fetchImpl = async (url, init) => {
            const u = String(url);
            const b = JSON.parse(init.body);
            net.push({ url: u, email: b.email, type: b.type });
            if (u.endsWith('/auth/v1/recover')) return new Response('{}', { status: 200 });
            if (u.endsWith('/auth/v1/verify')) return new Response(JSON.stringify({ error_code: 'otp_expired' }), { status: 403 });
            if (u.includes('/auth/v1/token?grant_type=password')) {
                const ok = Object.values(BOOK).includes(b.email) && b.password === PASSWORD;
                return ok
                    ? new Response(JSON.stringify({ access_token: 'at', refresh_token: 'rt', user: { email: b.email } }), { status: 200 })
                    : new Response(JSON.stringify({ error_code: 'invalid_credentials' }), { status: 400 });
            }
            throw new Error('نداءُ شبكةٍ غيرُ متوقَّع: ' + u);
        };
        const handler = loadEdgeSource(source, { env: ENV, createClient: fake.createClient, fetch: fetchImpl, label: 'phone-login' });
        const res = await post(handler, body, { 'x-forwarded-for': '203.0.113.9' });
        return { ...res, net };
    };
    const to = (r, suffix) => r.net.filter((n) => n.url.endsWith(suffix) || n.url.includes(suffix));
    const silent = (r) => r.status === 200 && r.body && r.body.ok === true && r.body.found === false && !('masked' in r.body) && r.net.length === 0;

    const t1 = await run({ action: 'recover', phone: '0557002002' });
    out.tgOldNoMail = silent(t1) && t1.body.reason === 'telegram';
    const t2 = await run({ action: 'recover', phone: '0557002003' });
    out.tgNewNoMail = silent(t2) && t2.body.reason === 'telegram';
    const l1 = await run({ action: 'recover', phone: '0551234567' });
    out.legacyOldNoMail = silent(l1) && !('reason' in l1.body);
    const l2 = await run({ action: 'recover', phone: '0551234568' });
    out.legacyNewNoMail = silent(l2) && !('reason' in l2.body);

    const r1 = await run({ action: 'recover', phone: '0500000033' });
    out.realMailSent = r1.status === 200 && r1.body.ok === true && r1.body.found === true
        && r1.body.masked === 'bu••••@example.com' && !JSON.stringify(r1.body).includes('buyer3@')
        && r1.net.length === 1 && to(r1, '/auth/v1/recover').length === 1 && r1.net[0].email === 'buyer3@example.com';
    // نطاقٌ يشبه القديمَ وليس هو: صندوقٌ حقيقيٌّ لصاحبه
    const r2 = await run({ action: 'recover', phone: '0500000044' });
    out.lookalikeIsReal = r2.body.found === true && r2.net.length === 1 && r2.net[0].email === 'someone@mytaki.app';
    const r3 = await run({ action: 'recover', phone: '0599999999' });
    out.unknownPhone = silent(r3) && !('reason' in r3.body);

    const v1 = await run({ action: 'verify', phone: '0557002003', code: '123456' });
    const v2 = await run({ action: 'verify', phone: '0551234567', code: '123456' });
    out.verifyNotAsked = v1.status === 400 && v1.body.error === 'invalid_credentials' && v1.net.length === 0
        && v2.status === 400 && v2.body.error === 'invalid_credentials' && v2.net.length === 0;
    const v3 = await run({ action: 'verify', phone: '0500000033', code: '123456' });
    out.verifyRealAsked = v3.status === 400 && v3.body.error === 'bad_code' && to(v3, '/auth/v1/verify').length === 1;

    const g1 = await run({ action: 'login', phone: '0551234568', password: PASSWORD });
    out.legacyLoginWorks = g1.status === 200 && g1.body.ok === true && g1.net.length === 1
        && g1.net[0].email === '0551234568@taki.invalid' && g1.body.session.user.email === '0551234568@taki.invalid';
    const g2 = await run({ action: 'login', phone: '0551234568', password: 'wrong' });
    out.wrongPasswordDenied = g2.body.ok === false && g2.body.error === 'invalid_credentials';
    return out;
}
const PHONE_CHECKS = [
    ['tgOldNoMail', 'حسابُ تيليجرام بالنطاق القديم: لا نداءَ لـ/recover، والسببُ telegram'],
    ['tgNewNoMail', 'وبالنطاق الجديد .invalid كذلك'],
    ['legacyOldNoMail', 'حسابُ جوّالٍ قديم (<الجوال>@taki.app): لا رسالة، بلا سبب'],
    ['legacyNewNoMail', 'وبعد الهجرة (<الجوال>@taki.invalid) كذلك'],
    ['realMailSent', 'بريدٌ حقيقيّ: نداءٌ واحدٌ لـ/recover والردُّ مقنَّع'],
    ['lookalikeIsReal', 'نطاقٌ يشبه القديم (mytaki.app) صندوقٌ حقيقيّ فيُطلب له'],
    ['unknownPhone', 'رقمٌ بلا حساب: «لا حساب» بلا شبكة'],
    ['verifyNotAsked', 'تحقّقُ الرمز لعنوانٍ بلا صندوق لا يُسأل عنه GoTrue'],
    ['verifyRealAsked', 'وللبريد الحقيقيّ يُسأل كما كان'],
    ['legacyLoginWorks', 'الدخولُ بكلمة السرّ للحساب القديم لا يتأثّر'],
    ['wrongPasswordDenied', 'وكلمةٌ خاطئةٌ تُرفض بالردّ الموحّد'],
];

function loadPure(source) {
    const out = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', out.outputText)(() => new Proxy({}, { get: () => () => undefined }), mod, mod.exports);
    return mod.exports;
}

/** `regexp_replace(<عمود>, '<نمط>', '<بديل>', 'i')` كما في الهجرة — يُطبَّق هنا على عنوانٍ قديم. */
function migrationRewrite(sql) {
    const all = [...sql.matchAll(/regexp_replace\((?:au\.email::text|u\.email), '([^']+)', '([^']+)', 'i'\)/g)];
    if (!all.length) return null;
    const first = all[0];
    if (!all.every((m) => m[1] === first[1] && m[2] === first[2])) return null;
    const re = new RegExp(first[1], 'i');
    return (addr) => addr.replace(re, first[2]);
}

async function agreementCases({ tgFn, phoneFn, accountEdit, sql }) {
    const out = {};
    const host = (tgFn.match(/const SYNTHETIC_EMAIL_HOST = "([^"]+)";/) || [])[1] || '';
    out.hostIsInvalid = host === 'telegram.taki.invalid';
    out.builtFromConstant = tgFn.includes('`tg${telegramId}@${SYNTHETIC_EMAIL_HOST}`');
    const made = `tg5512345678@${host}`;
    const { isSyntheticAuthEmail } = loadPure(accountEdit);
    out.siteKnowsNew = typeof isSyntheticAuthEmail === 'function' && isSyntheticAuthEmail(made) === true;
    out.siteKnowsOld = typeof isSyntheticAuthEmail === 'function' && isSyntheticAuthEmail('tg5512345678@telegram.taki.app') === true
        && isSyntheticAuthEmail('0551234567@taki.invalid') === false && isSyntheticAuthEmail(`x${made}`) === false
        && isSyntheticAuthEmail(`${made}.evil.com`) === false;
    const rewrite = migrationRewrite(sql);
    out.migrationRewrites = !!rewrite && rewrite('tg5512345678@telegram.taki.app') === made
        && rewrite('0551234567@taki.app') === '0551234567@taki.invalid' && rewrite('someone@example.com') === 'someone@example.com';
    out.migrationSweep = (sql.match(/@\(telegram\\\.\)\?taki\\\.app\$/g) || []).length >= 6
        && /RAISE EXCEPTION '🔴 v17\.33: بقي عنوانٌ على taki\.app بعد النقل';/.test(sql);
    // ما تصنعه الدالّةُ وما تكتبه الهجرة: كلاهما بلا صندوقٍ عند phone-login
    const noMail = (phoneFn.match(/const NO_MAILBOX = (\/.+\/i);/) || [])[1];
    const tgOnly = (phoneFn.match(/const TELEGRAM_SYNTHETIC = (\/.+\/i);/) || [])[1];
    let reNo = null;
    let reTg = null;
    try { reNo = noMail && new RegExp(noMail.slice(1, noMail.lastIndexOf('/')), 'i'); reTg = tgOnly && new RegExp(tgOnly.slice(1, tgOnly.lastIndexOf('/')), 'i'); } catch { /* نمطٌ لا يُبنى ⇒ يسقط الفحص */ }
    out.phoneKnowsBoth = !!reNo && !!reTg && reNo.test(made) && reTg.test(made)
        && !!rewrite && reNo.test(rewrite('0551234567@taki.app')) && !reTg.test(rewrite('0551234567@taki.app'))
        && !reNo.test('someone@example.com') && !reNo.test('someone@mytaki.app') && !reNo.test('a@invalid.example.com');
    return out;
}
const AGREEMENT_CHECKS = [
    ['hostIsInvalid', 'نطاقُ telegram-auth هو telegram.taki.invalid'],
    ['builtFromConstant', 'والعنوانُ يُبنى من الثابت نفسِه'],
    ['siteKnowsNew', 'الموقعُ يعرف ما تصنعه الدالّة'],
    ['siteKnowsOld', 'ويعرف القديمَ أيضاً، ولا يعدّ غيرَهما مصطنعاً'],
    ['migrationRewrites', 'الهجرةُ تكتب النطاقَ نفسَه (تيليجرام والجوّال القديم) ولا تمسّ بريداً حقيقيّاً'],
    ['migrationSweep', 'والهجرةُ ترفض أن يبقى عنوانٌ على النطاق القديم'],
    ['phoneKnowsBoth', 'و phone-login تعدّ العنوانين (المصنوع والمنقول) بلا صندوق'],
];

/** كودٌ بلا تعليقاته — التعليقُ يذكر النطاقَ القديم ليشرح، والكودُ لا يصنعه. */
const stripComments = (src) => src
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/[ \t]\/\/ [^\n]*$/gm, '');
const CODE_DIRS = ['src', 'server', 'shared', 'api', 'supabase/functions'];
const CODE_EXT = /\.(?:ts|tsx|js|mjs|cjs)$/;
/** المواضعُ التي يحقّ لها ذكرُ النطاق القديم: التعرّفُ عليه لا صنعُه. */
const RECOGNISERS = {
    'src/utils/accountEdit.ts': /\/\^tg\\d\+@telegram\\\.taki\\\.\(\?:invalid\|app\)\$\/i/,
    'supabase/functions/phone-login/index.ts': /const (?:NO_MAILBOX|TELEGRAM_SYNTHETIC) = \/.+\/i;/,
};
function makerCases(files) {
    const out = {};
    const offenders = [];
    let seen = 0;
    for (const [rel, raw] of files) {
        seen++;
        const code = stripComments(raw);
        code.split('\n').forEach((line, i) => {
            if (!/taki\\?\.(?:\(\?:[a-z|]*app[a-z|]*\)|app)(?![a-z])/i.test(line)) return;
            const allow = RECOGNISERS[rel];
            if (allow && allow.test(line)) return;
            offenders.push(`${rel}:${i + 1}`);
        });
    }
    out.scanned = seen > 200;
    out.noMaker = offenders.length === 0;
    out.detail = offenders.slice(0, 5).join(' · ');
    return out;
}
const MAKER_CHECKS = [
    ['scanned', 'مُسح كودُ الموقع والبوت ودوالّ الحافة'],
    ['noMaker', 'لا موضعَ يصنع عنواناً على taki.app'],
];

// v17.36 — خرج «نسيت كلمة المرور» إلى وحدته، وتشغيلُه كما يُشحن في `test-forgot-password.js`؛ وهنا النصُّ والترتيب.
const RESET = 'src/services/passwordReset.ts';
function siteCases(resetSrc) {
    const out = {};
    const iTg = resetSrc.indexOf("if (srv?.ok === true && srv?.found === false && srv?.reason === 'telegram') return TELEGRAM_ACCOUNT;");
    const iNot = resetSrc.indexOf('if (srv?.ok === true && srv?.found === false) return NOT_FOUND;');
    out.reasonFirst = iTg > 0 && iNot > iTg;
    const blk = (resetSrc.match(/const TELEGRAM_ACCOUNT = refused\(\[([\s\S]*?)\]\);/) || [])[1] || '';
    const [ar = '', en = ''] = [...blk.matchAll(/^\s*'([^']+)',$/gm)].map((x) => x[1]);
    out.bothLanguages = /تيليجرام/.test(ar) && /Telegram/.test(en) && !AR.test(en);
    out.noNumbers = !!ar && !!en && !/[0-9\u0660-\u0669]/.test(ar + en);
    return out;
}
const SITE_CHECKS = [
    ['reasonFirst', 'سببُ «حساب تيليجرام» يُفحص قبل «لم نجد حساباً»'],
    ['bothLanguages', 'ويُقال بلغتين، والإنجليزيُّ بلا حرفٍ عربيّ'],
    ['noNumbers', 'ولا رقمَ في النصّين'],
];

const report = (title, list, got) => {
    console.log(title);
    for (const [k, name] of list) check(name, got[k] === true, got.detail || `القيمة: ${JSON.stringify(got[k])}`);
};
const breakOf = (name, src, from, to, cases, mustFail, mustPass = []) => async () => {
    if (!src.includes(from)) { check(`🔨 ${name}`, false, 'مرساةُ الكسرة غيرُ موجودة'); return; }
    let got;
    // 🪤 بدالّةٍ لا بنصّ: «$'» في نصّ البديل (ونمطُ SQL يحمله) يعني عند replace «ما بعد المطابقة».
    try { got = await cases(src.replace(from, () => to)); } catch (e) { check(`🔨 ${name}`, false, 'الكسرةُ ترمي بدل أن تُسقط فحصاً: ' + (e.message || e)); return; }
    const fell = mustFail.every((k) => got[k] === false);
    const kept = mustPass.every((k) => got[k] === true);
    check(`🔨 ${name}`, fell && kept, `سقط: ${mustFail.map((k) => `${k}=${got[k]}`).join(' ')} · بقي: ${mustPass.map((k) => `${k}=${got[k]}`).join(' ')}`);
};

(async () => {
    const tgFn = readEdgeSource('supabase/functions/telegram-auth/index.ts');
    const phoneFn = readEdgeSource('supabase/functions/phone-login/index.ts');
    const accountEdit = read('src/utils/accountEdit.ts');
    const resetSrc = read(RESET);
    const sql = read('supabase/migrations/v17_33_admin_hidden_synthetic_email.sql');
    const files = [];
    for (const rel of walk(ROOT, CODE_DIRS, CODE_EXT)) {
        files.push([rel.split(path.sep).join('/'), fs.readFileSync(path.join(ROOT, rel), 'utf8')]);
    }
    const agree = (over = {}) => agreementCases({ tgFn, phoneFn, accountEdit, sql, ...over });

    report('① دالّةُ phone-login (بالتنفيذ)', PHONE_CHECKS, await phoneCases(phoneFn));
    report('② المواضعُ الثلاثة تتّفق', AGREEMENT_CHECKS, await agree());
    report('③ لا صانعَ للنطاق القديم', MAKER_CHECKS, makerCases(files));
    report('④ الموقع', SITE_CHECKS, siteCases(resetSrc));

    console.log('🔨 كسرات');
    const breaks = [
        breakOf('الاستعادةُ بلا فحص الصندوق ⇒ تخرج الرسالة', phoneFn,
            'if (NO_MAILBOX.test(email)) {', 'if (false) {',
            phoneCases, ['tgOldNoMail', 'tgNewNoMail', 'legacyOldNoMail', 'legacyNewNoMail'], ['realMailSent', 'verifyNotAsked']),
        breakOf('التحقّقُ بلا فحص الصندوق ⇒ يُسأل GoTrue', phoneFn,
            'if (!email || NO_MAILBOX.test(email)) return json(DENIED, 400);', 'if (!email) return json(DENIED, 400);',
            phoneCases, ['verifyNotAsked'], ['tgNewNoMail', 'verifyRealAsked']),
        breakOf('النمطُ بلا .invalid ⇒ الجديدُ يُعدّ صندوقاً', phoneFn,
            'const NO_MAILBOX = /(?:\\.invalid|@(?:telegram\\.)?taki\\.app)$/i;', 'const NO_MAILBOX = /@(?:telegram\\.)?taki\\.app$/i;',
            phoneCases, ['tgNewNoMail', 'legacyNewNoMail'], ['tgOldNoMail', 'realMailSent']),
        breakOf('النمطُ بلا القديم ⇒ حسابٌ لم تبلغه الهجرة يُراسَل', phoneFn,
            'const NO_MAILBOX = /(?:\\.invalid|@(?:telegram\\.)?taki\\.app)$/i;', 'const NO_MAILBOX = /\\.invalid$/i;',
            phoneCases, ['tgOldNoMail', 'legacyOldNoMail'], ['tgNewNoMail', 'realMailSent']),
        breakOf('النمطُ بلا مرساة النهاية ⇒ نطاقٌ شبيهٌ يُحرم رسالتَه', phoneFn,
            'const NO_MAILBOX = /(?:\\.invalid|@(?:telegram\\.)?taki\\.app)$/i;', 'const NO_MAILBOX = /(?:\\.invalid|taki\\.app)/i;',
            phoneCases, ['lookalikeIsReal'], ['tgNewNoMail', 'realMailSent']),
        breakOf('دالّةُ تيليجرام على النطاق القديم ⇒ يسقط الاتّفاق', tgFn,
            'const SYNTHETIC_EMAIL_HOST = "telegram.taki.invalid";', 'const SYNTHETIC_EMAIL_HOST = "telegram.taki.app";',
            (s) => agree({ tgFn: s }), ['hostIsInvalid', 'migrationRewrites'], ['siteKnowsOld']),
        breakOf('الموقعُ لا يعرف الجديد ⇒ يسقط الاتّفاق', accountEdit,
            '/^tg\\d+@telegram\\.taki\\.(?:invalid|app)$/i', '/^tg\\d+@telegram\\.taki\\.app$/i',
            (s) => agree({ accountEdit: s }), ['siteKnowsNew'], ['hostIsInvalid', 'migrationRewrites']),
        breakOf('الهجرةُ تكتب نطاقاً آخر ⇒ يسقط الاتّفاق', sql,
            "regexp_replace(au.email::text, 'taki\\.app$', 'taki.invalid', 'i')", "regexp_replace(au.email::text, 'taki\\.app$', 'taki.example', 'i')",
            (s) => agree({ sql: s }), ['migrationRewrites'], ['hostIsInvalid', 'siteKnowsNew']),
        breakOf('صانعٌ يعود في الموقع ⇒ يسقط ③', resetSrc,
            'const TELEGRAM_ACCOUNT = refused([', 'const dummyEmail = `${digits}@taki.app`;\nconst TELEGRAM_ACCOUNT = refused([',
            (s) => makerCases(files.map(([rel, raw]) => [rel, rel === RESET ? s : raw])), ['noMaker'], ['scanned']),
        breakOf('الإنجليزيُّ عربيّ ⇒ يسقط ④', resetSrc,
            "'This account was created by signing in with Telegram and has no email inbox", "'هذا الحساب — This account was created by signing in with Telegram and has no email inbox",
            (s) => siteCases(s), ['bothLanguages'], ['reasonFirst', 'noNumbers']),
        breakOf('السببُ بعد «لم نجد» ⇒ يسقط ④', resetSrc,
            "if (srv?.ok === true && srv?.found === false && srv?.reason === 'telegram') return TELEGRAM_ACCOUNT;\n", '',
            (s) => siteCases(s), ['reasonFirst'], ['bothLanguages']),
    ];
    for (const b of breaks) await b();

    done = true;
    console.log(`\n${failed ? '❌' : '✅'} test-synthetic-email: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed ? 1 : 0;
})().catch((e) => { done = true; console.error('❌ test-synthetic-email: ' + (e && e.stack || e)); process.exitCode = 1; });
