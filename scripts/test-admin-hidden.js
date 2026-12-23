#!/usr/bin/env node
'use strict';
/**
 * test-admin-hidden.js — حسابُ الإدارة ليس متجراً ويدخل بالبريد وحده (v17.33) — بالتنفيذ لا بالقراءة.
 *
 * أمرُ ناصر (٢٢ ديسمبر ٢٠٢٦): «إخفاء الأدمن، ودخوله بالبريد وحده، وحذف عروض متجرك».
 * القاعدةُ نفسُها أُثبتت على PostgreSQL حقيقيّ وعلى GoTrue وPostgREST حقيقيَّين قبل النشر (انظر progress.md)؛
 * وهذا الملفُّ يحرس ما في المستودع من أن ينحرف بعدها:
 *
 * ① دالّةُ `telegram-auth` نفسُها (مترجمةً، بتوقيع تيليجرام صحيح، فوق عميلٍ وهميٍّ صارم):
 *    حسابُ إدارةٍ مربوطٌ بتيليجرام ⇒ `{exists:false, code:'admin_email_only'}` بلا رمز دخول ولا إنشاء حساب —
 *    ولو طُلب الإنشاء. وحسابُ التاجر والمشتري يدخلان بعنوانهما المخزَّن كما كان.
 *    والرمزُ لصاحب الحساب المربوط وحده: قراءةٌ فاشلة لا تُغيّر بريداً، وعنوانٌ عند حسابٍ آخر لا يُطلب له رمز
 *    ولا يُتبنّى، ورمزٌ عاد لغير الحساب المربوط لا يُسلَّم (العيوبُ الثلاثة قِيست على GoTrue حقيقيّ).
 * ② `publishErrorMessage`: رفضُ القاعدة `P0035` يُقال بلغة الواجهة وفيه الخطوةُ التالية، ولا يلتبس بـ`P0022`.
 *    ونصُّ الحارس في الهجرة نفسِها يمرّ في الدالّة فيُعرف (عقدٌ بين ملفّين).
 * ③ `telegramLoginFailureText`: زرُّ «متابعة سريعة عبر تيليجرام» يقول لحساب الإدارة السببَ بلغتين.
 * ④ الهجرة: أوّلُ سطرٍ `\set ON_ERROR_STOP on` · حارسُ المختبر · الحارسُ يسأل `taki_is_system_caller()` لا
 *    `current_user` · المشغّلُ على النشر · الدليلُ العامّ للتجّار وحدهم.
 *    والبانرات (أمرُ ناصر ٢٣ ديسمبر ٢٠٢٦: «لا تخفي البنر الذي يضعه الادمن»): لا يُطفأ بانرٌ ولا يُحذف — تُفرَّغ
 *    الوجهةُ التي تقود إلى الإدارة وحدها، والهجرةُ تتحقّق أن لا شيءَ غيرَها تغيّر في أيّ بانر.
 * 🔨 كسرات: كلُّ حارسٍ يُنزع وحده من نسخةٍ في الذاكرة فيسقط فحصُه هو.
 */
process.exitCode = 1;

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ts = require('typescript');
const { loadEdgeSource, readEdgeSource, post, strictAdmin } = require('./lib/edgeFn');
const { sqlCode, migrationBasics } = require('./lib/migrationText');
const { makeBreakOf } = require('./lib/breakOf');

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
    if (!done) { console.error('❌ test-admin-hidden: لم يكتمل (وعدٌ لم يُحسم)'); process.exit(1); }
});

// ── توقيعُ تيليجرام: مفتاحٌ يُولَّد لكلّ تشغيل، والدالّةُ تقرؤه من `app_secrets` كما في الإنتاج ──
const TG_SECRET_HEX = crypto.randomBytes(32).toString('hex');
function initDataFor(tgId, { stale = false, forged = false } = {}) {
    const authDate = Math.floor(Date.now() / 1000) - (stale ? 90000 : 5);
    const pairs = {
        auth_date: String(authDate),
        query_id: 'AAE' + tgId,
        user: JSON.stringify({ id: tgId, first_name: 'اختبار', username: 'u' + tgId }),
    };
    const dcs = Object.keys(pairs).sort().map((k) => `${k}=${pairs[k]}`).join('\n');
    const key = forged ? crypto.randomBytes(32) : Buffer.from(TG_SECRET_HEX, 'hex');
    const hash = crypto.createHmac('sha256', key).update(dcs).digest('hex');
    return Object.entries(pairs).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&') + `&hash=${hash}`;
}

const ADMIN_ID = 'a0000000-0000-4000-8000-000000000001';
const SELLER_ID = '50000000-0000-4000-8000-000000000002';
const BUYER_ID = 'b0000000-0000-4000-8000-000000000001';
const NOMAIL_ID = 'b0000000-0000-4000-8000-000000000009';

const SQUAT_ID = 'd0000000-0000-4000-8000-00000000000d';

/**
 * عالمٌ جديدٌ لكلّ حالة: أربعةُ حساباتٍ مربوطةٍ بتيليجرام، وبريدُ كلٍّ منها في المصادقة.
 *
 * 🪤 الوهميُّ يجيب كما يجيب GoTrue الحقيقيّ — قِيست الأجوبةُ الخمسة على GoTrue v2.200.0 قبل كتابتها:
 *    `getUserById` لمعرّفٍ غائب ⇒ `user: null` + خطأ 404 · `updateUserById` ببريدٍ عند حسابٍ آخر ⇒ خطأ ·
 *    `createUser` ببريدٍ مأخوذ ⇒ 422 · `generateLink` يبحث **بالبريد** ويُعيد صاحبَه في `data.user`،
 *    وإن لم يجد أنشأ حساباً جديداً. `squat`: عنوانٌ مصطنعٌ سبق إليه حسابٌ ليس له صفٌّ مربوط
 *    (زائرٌ سجّل به — والتسجيلُ العامُّ يقبله). `admin`: دوالُّ تُستبدل لحالةٍ بعينها.
 */
function world({ squat = null, admin = {} } = {}) {
    const authEmails = {
        [ADMIN_ID]: 'owner@example.com',
        [SELLER_ID]: 'tg7001@telegram.taki.app',        // حسابٌ لم تبلغه الهجرةُ بعد
        [BUYER_ID]: 'tg7002@telegram.taki.invalid',     // وحسابٌ بلغته
        [NOMAIL_ID]: '',
    };
    if (squat) authEmails[SQUAT_ID] = squat;
    let created = 0;
    const ownerOf = (email) => Object.keys(authEmails)
        .find((id) => authEmails[id] && authEmails[id].toLowerCase() === String(email).toLowerCase());
    const taken = { message: 'A user with this email address has already been registered', status: 422, code: 'email_exists' };
    const newId = () => `c0000000-0000-4000-8000-00000000000${++created}`;
    const fake = strictAdmin({
        tables: {
            app_secrets: [{ key: 'telegram_secret_key', value: TG_SECRET_HEX }],
            tg_link_debug: [],
            users: [
                { id: ADMIN_ID, user_type: 'admin', telegram_id: 7999, telegram_chat_id: 7999, notify_via_telegram: true, name: 'م' },
                { id: SELLER_ID, user_type: 'seller', telegram_id: 7001, telegram_chat_id: 7001, notify_via_telegram: true, name: 'ت' },
                { id: BUYER_ID, user_type: 'buyer', telegram_id: 7002, telegram_chat_id: 7002, notify_via_telegram: true, name: 'ش' },
                { id: NOMAIL_ID, user_type: 'buyer', telegram_id: 7009, telegram_chat_id: 7009, notify_via_telegram: true, name: 'ب' },
            ],
        },
        auth: {
            self: {
                getUser: (jwt) => ({ data: { user: jwt === 'jwt-admin' ? { id: ADMIN_ID } : null }, error: null }),
            },
            admin: {
                getUserById: (id) => (id in authEmails
                    ? { data: { user: { id, email: authEmails[id] } }, error: null }
                    : { data: { user: null }, error: { message: 'User not found', status: 404, code: 'user_not_found' } }),
                updateUserById: (id, patch) => {
                    const owner = ownerOf(patch.email);
                    if (owner && owner !== id) return { data: { user: null }, error: { message: 'Error updating user', status: 500, code: 'unexpected_failure' } };
                    authEmails[id] = patch.email;
                    return { data: { user: { id } }, error: null };
                },
                createUser: (p) => {
                    if (ownerOf(p.email)) return { data: { user: null }, error: taken };
                    const id = newId();
                    authEmails[id] = p.email;
                    return { data: { user: { id } }, error: null };
                },
                deleteUser: () => ({ data: null, error: null }),
                generateLink: (p) => {
                    let id = ownerOf(p.email);
                    if (!id) { id = newId(); authEmails[id] = p.email; }   // كالحقيقيّ: عنوانٌ بلا حساب ⇒ حسابٌ جديد
                    return { data: { properties: { hashed_token: 'tok:' + p.email }, user: { id, email: p.email } }, error: null };
                },
                ...admin,
            },
        },
    });
    return { fake, authEmails };
}

const ENV = { SUPABASE_URL: 'http://edge.test', SUPABASE_SERVICE_ROLE_KEY: 'service-key' };
const kinds = (calls, k) => calls.filter((c) => c.kind === k);

/** حالاتُ الدالّة — تُعاد على أيّ نصٍّ لها، فتُشغَّل الكسراتُ بالفحوص نفسِها. */
async function telegramCases(source) {
    const out = {};
    const run = async (body, headers, worldOpts) => {
        const w = world(worldOpts);
        const handler = loadEdgeSource(source, { env: ENV, createClient: w.fake.createClient, label: 'telegram-auth' });
        const res = await post(handler, body, headers);
        return { ...res, calls: w.fake.calls, authEmails: w.authEmails };
    };
    const noToken = (r) => !(r.body && 'hashed_token' in r.body);
    const authCalls = (r, k) => kinds(r.calls, 'auth.admin.' + k).length;
    const refusedWith = (r, re) => r.status === 500 && !!r.body && re.test(String(r.body.error || '')) && noToken(r);
    const noSession = (r) => kinds(r.calls, 'auth.admin.generateLink').length === 0
        && kinds(r.calls, 'auth.admin.createUser').length === 0
        && kinds(r.calls, 'auth.admin.getUserById').length === 0
        && kinds(r.calls, 'auth.admin.updateUserById').length === 0;

    const a1 = await run({ initData: initDataFor(7999) });
    out.adminRefused = a1.status === 200 && a1.body && a1.body.exists === false && a1.body.code === 'admin_email_only'
        && !('hashed_token' in a1.body) && noSession(a1);
    const a2 = await run({ initData: initDataFor(7999), allowCreate: true });
    out.adminRefusedOnCreate = a2.status === 200 && a2.body && a2.body.exists === false && a2.body.code === 'admin_email_only'
        && !('hashed_token' in a2.body) && noSession(a2) && kinds(a2.calls, 'upsert').length === 0;

    const s1 = await run({ initData: initDataFor(7001) });
    const s1Link = kinds(s1.calls, 'auth.admin.generateLink');
    out.sellerStoredEmail = s1.status === 200 && s1.body.hashed_token === 'tok:tg7001@telegram.taki.app'
        && s1Link.length === 1 && s1Link[0].args[0].type === 'magiclink' && s1Link[0].args[0].email === 'tg7001@telegram.taki.app'
        && kinds(s1.calls, 'auth.admin.updateUserById').length === 0;
    const b1 = await run({ initData: initDataFor(7002) });
    out.buyerStoredEmail = b1.status === 200 && b1.body.hashed_token === 'tok:tg7002@telegram.taki.invalid';

    const n1 = await run({ initData: initDataFor(8001) });
    out.unknownNoCreate = n1.status === 200 && n1.body.exists === false && !('code' in n1.body) && noSession(n1);
    const n2 = await run({ initData: initDataFor(8001), allowCreate: true });
    const n2Create = kinds(n2.calls, 'auth.admin.createUser');
    const n2Row = kinds(n2.calls, 'upsert').find((c) => c.table === 'users');
    out.newOnInvalid = n2.status === 200 && n2.body.isNew === true
        && n2Create.length === 1 && n2Create[0].args[0].email === 'tg8001@telegram.taki.invalid' && n2Create[0].args[0].email_confirm === true
        && n2.body.hashed_token === 'tok:tg8001@telegram.taki.invalid'
        && !!n2Row && n2Row.row.user_type === 'buyer' && n2Row.row.telegram_id === 8001;

    const m1 = await run({ initData: initDataFor(7009) });
    const m1Upd = kinds(m1.calls, 'auth.admin.updateUserById');
    out.noMailGetsInvalid = m1.status === 200 && m1Upd.length === 1 && m1Upd[0].args[1].email === 'tg7009@telegram.taki.invalid'
        && m1.body.hashed_token === 'tok:tg7009@telegram.taki.invalid';

    const f1 = await run({ initData: initDataFor(7999, { forged: true }) });
    out.forgedRejected = f1.status === 401 && noSession(f1) && kinds(f1.calls, 'select').every((c) => c.table !== 'users');
    const f2 = await run({ initData: initDataFor(7001, { stale: true }) });
    out.staleRejected = f2.status === 401 && noSession(f2);

    // الربطُ (`mode: link`) يبقى لحساب الإدارة: هو لإشعارات البوت لا للدخول
    const l1 = await run({ initData: initDataFor(4242), mode: 'link' }, { Authorization: 'Bearer jwt-admin' });
    out.adminLinkStays = l1.status === 200 && l1.body.success === true && l1.body.linked === true && noSession(l1);

    // ── الرمزُ لصاحب الحساب المربوط وحده، وقراءةٌ فاشلة لا تُغيّر بريداً ──
    // تعثّرٌ لحظيٌّ في قراءة الحساب (المكتبةُ لا ترمي: `user: null` + خطأ) — والكتابةُ بعده كانت ستنجح
    const t1 = await run({ initData: initDataFor(7001) }, undefined, {
        admin: { getUserById: () => ({ data: { user: null }, error: { message: 'fetch failed', status: 0, name: 'AuthRetryableFetchError' } }) },
    });
    out.lookupFailureKeepsEmail = refusedWith(t1, /^could not start session: account lookup failed$/)
        && authCalls(t1, 'updateUserById') === 0 && authCalls(t1, 'generateLink') === 0
        && t1.authEmails[SELLER_ID] === 'tg7001@telegram.taki.app';
    // صفٌّ مربوطٌ بلا حسابٍ في المصادقة: لا يُطلب رمزٌ (فطلبُه يُنشئ حساباً جديداً باسم الأوّل)
    const t2 = await run({ initData: initDataFor(7001) }, undefined, {
        admin: { getUserById: () => ({ data: { user: null }, error: { message: 'User not found', status: 404, code: 'user_not_found' } }) },
    });
    out.missingAuthUserNoStray = refusedWith(t2, /^could not start session: account lookup failed$/)
        && authCalls(t2, 'generateLink') === 0 && authCalls(t2, 'updateUserById') === 0 && authCalls(t2, 'createUser') === 0;
    // حسابٌ بلا بريدٍ والعنوانُ المصطنعُ سبق إليه غيرُه: لا رمزَ يُطلب لعنوانٍ ليس لهذا الحساب
    const t3 = await run({ initData: initDataFor(7009) }, undefined, { squat: 'tg7009@telegram.taki.invalid' });
    out.takenAddressNoToken = refusedWith(t3, /^could not start session: Error updating user$/)
        && authCalls(t3, 'updateUserById') === 1 && authCalls(t3, 'generateLink') === 0
        && t3.authEmails[NOMAIL_ID] === '' && t3.authEmails[SQUAT_ID] === 'tg7009@telegram.taki.invalid';
    // العنوانُ انتقل إلى حسابٍ آخر بين القراءة وطلب الرمز: الرمزُ الذي يعود ليس لصاحب الحساب المربوط
    const t4 = await run({ initData: initDataFor(7002) }, undefined, {
        admin: { generateLink: (p) => ({ data: { properties: { hashed_token: 'tok:' + p.email }, user: { id: SQUAT_ID, email: p.email } }, error: null }) },
    });
    out.tokenForLinkedAccountOnly = refusedWith(t4, /^could not start session: account mismatch$/) && authCalls(t4, 'generateLink') === 1;
    // معرّفٌ جديدٌ وعنوانُه المصطنعُ مأخوذ: لا يُتبنّى حسابُ غيره ولا يُكتب صفٌّ — يُرفض الإنشاء
    const t5 = await run({ initData: initDataFor(8001), allowCreate: true }, undefined, { squat: 'tg8001@telegram.taki.invalid' });
    out.takenAddressNeverAdopted = refusedWith(t5, /^could not create account: /)
        && authCalls(t5, 'createUser') === 1 && authCalls(t5, 'generateLink') === 0 && kinds(t5.calls, 'upsert').length === 0;
    return out;
}

const TELEGRAM_CHECKS = [
    ['adminRefused', 'حسابُ الإدارة لا يدخل بتيليجرام: admin_email_only بلا رمز ولا قراءةِ بريده'],
    ['adminRefusedOnCreate', 'ولا مع طلب الإنشاء: لا حسابَ ثانٍ ولا صفَّ جديد'],
    ['sellerStoredEmail', 'التاجرُ يدخل بعنوانه المخزَّن كما هو (حسابٌ لم تبلغه الهجرة)'],
    ['buyerStoredEmail', 'والمشتري بعنوانه بعد الهجرة'],
    ['unknownNoCreate', 'معرّفٌ غيرُ مربوط بلا طلب إنشاء: «لا حساب» بلا رمز سبب'],
    ['newOnInvalid', 'حسابٌ جديدٌ يُنشأ على telegram.taki.invalid مشترياً'],
    ['noMailGetsInvalid', 'حسابٌ بلا بريدٍ في المصادقة يُعطى عنوانَ .invalid'],
    ['forgedRejected', 'توقيعٌ مزوَّر يُرفض قبل أيّ بحثٍ عن حساب'],
    ['staleRejected', 'بياناتُ تيليجرام قديمةٌ تُرفض'],
    ['adminLinkStays', 'ربطُ تيليجرام بحساب الإدارة (للإشعارات) يبقى يعمل'],
    ['lookupFailureKeepsEmail', 'تعثّرُ قراءة الحساب لا يكتب عنواناً مصطنعاً فوق بريده ولا يطلب رمزاً'],
    ['missingAuthUserNoStray', 'صفٌّ مربوطٌ بلا حسابِ مصادقة: يُرفض قبل أن يُنشأ حسابٌ باسمه'],
    ['takenAddressNoToken', 'حسابٌ بلا بريدٍ وعنوانُه المصطنعُ عند غيره: لا رمزَ يُطلب'],
    ['tokenForLinkedAccountOnly', 'رمزٌ عاد لحسابٍ غيرِ المربوط لا يُسلَّم'],
    ['takenAddressNeverAdopted', 'معرّفٌ جديدٌ وعنوانُه مأخوذ: لا يُتبنّى حسابُ غيره'],
];

/**
 * يُحمّل وحدةَ TypeScript ويُعيد صادراتها. بلا `inert` يرمي عند أيّ استيراد (وحدةٌ صافية)؛ ومعه يُعطى كلُّ
 * استيرادٍ كائناً خاملاً — لوحدةٍ نقرأ منها دالّةَ نصٍّ لا تمسّ ما استوردته.
 */
function loadPure(source, { inert = false } = {}) {
    const out = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
    const mod = { exports: {} };
    const req = (id) => {
        if (inert) return new Proxy({}, { get: () => () => undefined });
        throw new Error('استيرادٌ غيرُ متوقَّع: ' + id);
    };
    new Function('require', 'module', 'exports', out.outputText)(req, mod, mod.exports);
    return mod.exports;
}

const AR = /[\u0621-\u064A]/;
const GUARD_FN = 'taki_guard_admin_not_merchant';

/** جسمُ دالّةٍ من الهجرة بلا تعليقاته. */
function sqlBody(sql, fn) {
    const at = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${fn}()`);
    if (at < 0) return '';
    const open = sql.indexOf('$fn$', at);
    const close = sql.indexOf('$fn$', open + 4);
    if (open < 0 || close < 0) return '';
    return sql.slice(open + 4, close).replace(/--[^\n]*/g, '');
}

function publishCases(publishSrc, migrationSql) {
    const out = {};
    const { publishErrorMessage, saveErrorMessage } = loadPure(publishSrc);
    const arTxt = publishErrorMessage('P0001 x P0035', true);
    const enTxt = publishErrorMessage('P0001 x P0035', false);
    out.byCode = !!arTxt && !!enTxt && /حساب الإدارة لا ينشر/.test(arTxt) && /admin account does not publish/i.test(enTxt);
    out.nextStep = !!arTxt && !!enTxt && /حساب تاجر/.test(arTxt) && /merchant account/i.test(enTxt);
    out.englishIsEnglish = !!enTxt && !AR.test(enTxt);
    out.noNumbers = !!arTxt && !!enTxt && !/[0-9\u0660-\u0669]/.test(arTxt + enTxt);
    // ما يصل من PostgREST فعلاً: code=P0001 والرمزُ في hint والرسالةُ عربيّة
    const body = sqlBody(migrationSql, GUARD_FN);
    const m = /RAISE EXCEPTION '([^']+)'\s+USING ERRCODE = 'P0001', HINT = 'P0035'/.exec(body);
    const guardMsg = m ? m[1] : '';
    out.guardRaises = !!guardMsg;
    out.byMessageAlone = !!guardMsg && !!enTxt && publishErrorMessage(guardMsg, false) === enTxt && publishErrorMessage(guardMsg, true) === arTxt;
    out.viaSaveError = !!guardMsg && !!enTxt && saveErrorMessage({ code: 'P0001', message: guardMsg, hint: 'P0035' }, false) === enTxt;
    const p22 = publishErrorMessage('P0022', true);
    out.notP0022 = !!p22 && p22 !== arTxt && /ليس حساب تاجر/.test(p22);
    return out;
}
const PUBLISH_CHECKS = [
    ['byCode', 'P0035 يُقال بلغة الواجهة (عربيّ وإنجليزيّ)'],
    ['nextStep', 'وفيه الخطوةُ التالية: حسابُ تاجر'],
    ['englishIsEnglish', 'والإنجليزيُّ بلا حرفٍ عربيّ'],
    ['noNumbers', 'ولا رقمَ في النصّين'],
    ['guardRaises', 'حارسُ الهجرة يرفع P0001 والرمزُ P0035 في HINT'],
    ['byMessageAlone', 'ونصُّ الحارس وحده (بلا رمز) يُعرف أيضاً'],
    ['viaSaveError', 'و`saveErrorMessage` بشكل خطأ PostgREST يُعيد النصَّ نفسَه'],
    ['notP0022', 'ولا يلتبس بـP0022 (ليس حسابَ تاجر)'],
];

function failureTextCases(tgSrc) {
    const out = {};
    let mod;
    try { mod = loadPure(tgSrc, { inert: true }); } catch (e) { out.loads = false; out.err = String(e.message || e); return out; }
    out.loads = typeof mod.telegramLoginFailureText === 'function';
    if (!out.loads) return out;
    const f = mod.telegramLoginFailureText;
    out.adminAr = /بالبريد الإلكتروني وكلمة المرور فقط/.test(f('admin_email_only', true));
    out.adminEn = /email and password only/i.test(f('admin_email_only', false)) && !AR.test(f('admin_email_only', false));
    out.genericDiffers = f('', true) !== f('admin_email_only', true) && f('', false) !== f('admin_email_only', false)
        && /تعذّر إنشاء حساب عبر تيليجرام/.test(f('', true)) && !AR.test(f('', false));
    out.passesCode = /data\?\.code === 'admin_email_only'\) onRefusal\?\.\('admin_email_only'\)/.test(tgSrc);
    return out;
}
const FAILURE_CHECKS = [
    ['loads', 'وحدةُ تيليجرام تُحمَّل وتُصدّر telegramLoginFailureText'],
    ['adminAr', 'لحساب الإدارة بالعربيّة: يدخل بالبريد وكلمة المرور فقط'],
    ['adminEn', 'وبالإنجليزيّة بلا حرفٍ عربيّ'],
    ['genericDiffers', 'وكلُّ فشلٍ آخر يبقى على نصّه العامّ بلغتين'],
    ['passesCode', '`loginViaTelegram` تُسلّم رمزَ الرفض لمناديها'],
];

function migrationCases(sql) {
    const out = { ...migrationBasics(sql) };
    const body = sqlBody(sql, GUARD_FN);
    out.systemCaller = /IF public\.taki_is_system_caller\(\) THEN RETURN NEW; END IF;/.test(body) && !/current_user/.test(body);
    out.publishOnly = /IF NEW\.status IS DISTINCT FROM 'active' THEN RETURN NEW; END IF;/.test(body);
    out.triggerOnPublish = /CREATE TRIGGER tr_a9_guard_admin_not_merchant\s+BEFORE INSERT OR UPDATE ON public\.deals\s+FOR EACH ROW WHEN \(NEW\.status = 'active'\)\s+EXECUTE FUNCTION public\.taki_guard_admin_not_merchant\(\);/.test(sql);
    out.directorySellersOnly = /WHERE u\.user_type = 'seller'/.test(sql) && /CREATE OR REPLACE VIEW public\.sellers_public AS/.test(sql);
    out.revoked = /REVOKE ALL ON FUNCTION public\.taki_guard_admin_not_merchant\(\) FROM PUBLIC;/.test(sql)
        && /REVOKE ALL ON FUNCTION public\.taki_guard_admin_not_merchant\(\) FROM anon, authenticated;/.test(sql);

    // ── حارسُ التحويل برمزٍ غيرِ رمز النشر ──
    const promote = sqlBody(sql, 'taki_guard_admin_has_no_live_deals');
    out.promoteCode = /USING ERRCODE = 'P0001', HINT = 'P0036'/.test(promote) && !/P0035/.test(promote)
        && /HINT = 'P0035'/.test(body) && !/P0036/.test(body);

    // ── نسخةُ الاسترجاع ومحوُ الأرقام: التعليقاتُ تُنزع أوّلاً (سطراً كاملاً — لا «--» داخل نصّ) ──
    const code = sqlCode(sql);
    out.restoreClosed = /ALTER TABLE public\.taki_restore_copies ENABLE ROW LEVEL SECURITY;/.test(code)
        && /REVOKE ALL ON TABLE public\.taki_restore_copies FROM PUBLIC;/.test(code)
        && /REVOKE ALL ON TABLE public\.taki_restore_copies FROM anon, authenticated, service_role;/.test(code)
        && !/CREATE POLICY[^;]*taki_restore_copies/.test(code) && !/GRANT[^;]*taki_restore_copies/.test(code);
    out.restoreDiesWithOwner = /CREATE TRIGGER tr_zz_drop_restore_copies_on_anon\s+AFTER UPDATE OF is_anonymized ON public\.users\s+FOR EACH ROW WHEN \(COALESCE\(NEW\.is_anonymized, false\) AND NOT COALESCE\(OLD\.is_anonymized, false\)\)\s+EXECUTE FUNCTION public\.taki_drop_restore_copies_on_anon\(\);/.test(code)
        && /DELETE FROM public\.taki_restore_copies WHERE owner_id = NEW\.id;/.test(sqlBody(sql, 'taki_drop_restore_copies_on_anon'))
        && /owner_id\s+text\s+NOT NULL REFERENCES public\.users\(id\) ON DELETE CASCADE/.test(code);
    // كلُّ حذفٍ من جداول متجر الإدارة الأربعة داخل جملةٍ واحدةٍ تكتب نسختَه ممّا حُذف بعينه
    const TABLES = '(?:sponsors|sponsorships|pinned_stores|store_branches)';
    const deletes = code.match(new RegExp(`DELETE FROM public\\.${TABLES}\\b`, 'g')) || [];
    const archived = code.match(new RegExp(
        `WITH gone AS \\(\\s*DELETE FROM public\\.${TABLES} [a-z]\\s+WHERE [^;]*?RETURNING [a-z]\\.\\*\\s*\\)\\s*INSERT INTO public\\.taki_restore_copies \\(source, owner_id, kind, payload\\)\\s*SELECT 'v17\\.33', g\\.[a-z_]+, '[a-z_]+', to_jsonb\\(g\\) FROM gone g;`, 'g')) || [];
    out.copyBeforeDelete = deletes.length === 4 && archived.length === 4;
    // الأرقام: للأدمن الأعلى وحده، والمحوُ من النسخة نفسِها (`FROM kept`) لا من شرطٍ مستقلّ
    const wipes = code.match(/SET phone = NULL(?:, contact_phone = NULL)?\s+FROM kept k\s+WHERE (?:u\.id|sp\.store_id) = k\.owner_id;/g) || [];
    const scoped = code.match(/WHERE u\.user_type = 'admin' AND COALESCE\(u\.is_super_admin, false\)\s+AND \(u\.phone IS NOT NULL OR u\.contact_phone IS NOT NULL\)\s+FOR UPDATE/g) || [];
    out.phonesSuperOnly = wipes.length === 2 && scoped.length === 1
        && (code.match(/SET phone = NULL/g) || []).length === 2
        && /WHERE user_type = 'admin' AND COALESCE\(is_super_admin, false\)\)\s+FOR UPDATE/.test(code);
    // والاكتمالُ يُقاس بعدٍّ سابقٍ مستقلّ (لا بعدد ما أُدرج في النسخة نفسِها)
    out.completeness = /INTO v_want;[\s\S]*WITH gone AS \(/.test(code)
        && /IF v_kept IS DISTINCT FROM v_want THEN\s+RAISE EXCEPTION/.test(code);
    // ── البانرات (أمرُ ناصر ٢٣ ديسمبر ٢٠٢٦: «لا تخفي البنر الذي يضعه الادمن») ──
    //    لا يُطفأ بانرٌ ولا يُحذف: تُفرَّغ الوجهةُ التي تقود إلى الإدارة وحدها، بنسخةٍ في الجملة نفسِها.
    //    الجدولُ يُقفل مع العروض (بعدها) ومرجعُه يُؤخذ تحت القفل قبل أيّ تغيير · والالتقاطُ قبل حذف العروض
    //    (الحذفُ النهائيُّ يُفرغ `deal_id` بالمفتاح الأجنبيّ) · ويُتحقَّق بعدها ببصمتين: كلُّ الأعمدة عدا
    //    الوجهتين كما كانت، والوجهاتُ كما يجب أن تصير.
    const at = (needle) => code.indexOf(needle);
    const lock = at('LOCK TABLE public.deals, public.banners IN SHARE ROW EXCLUSIVE MODE;');
    const ref = at('CREATE TEMP TABLE _v1733_banner_ref ON COMMIT DROP AS');
    const capture = at('CREATE TEMP TABLE _v1733_banners ON COMMIT DROP AS');
    const hardDelete = at('DELETE FROM public.deals WHERE id = r.id;');
    const firstDealWrite = code.search(/\b(UPDATE|DELETE FROM|INSERT INTO) public\.deals\b/);
    const firstBannerWrite = code.search(/\b(UPDATE|DELETE FROM|INSERT INTO) public\.banners\b/);
    out.bannersLocked = lock > 0 && ref > lock && capture > ref
        && firstDealWrite > ref && firstBannerWrite > ref
        && (code.match(/\bLOCK TABLE\b/g) || []).length === 1;
    out.bannersCapturedFirst = capture > 0 && hardDelete > 0 && capture < hardDelete
        && /WHERE a\.id IS NOT NULL OR d\.id IS NOT NULL;/.test(code);
    out.bannersPointerOnly = /WITH hit AS \(\s*UPDATE public\.banners b\s+SET store_id\s+= CASE WHEN o\.store_is_admin THEN NULL ELSE b\.store_id END,\s+deal_id\s+= CASE WHEN o\.deal_is_admin\s+THEN NULL ELSE b\.deal_id\s+END\s+FROM _v1733_banners o\s+WHERE b\.id = o\.id\s+RETURNING [^)]*\)\s*INSERT INTO public\.taki_restore_copies \(source, owner_id, kind, payload\)\s*SELECT 'v17\.33', h\.owner_id, 'banner',/.test(code)
        && (code.match(/\bUPDATE public\.banners\b/g) || []).length === 1
        && !/\b(DELETE FROM|INSERT INTO|TRUNCATE(?: TABLE)?) public\.banners\b/.test(code)
        && !/\bis_active\s*=/.test(code);
    const REST = "(to_jsonb(b) - 'store_id' - 'deal_id')::text, E'\\n' ORDER BY b.id";
    out.bannersVerified = /SELECT 'banner:' \|\| \(SELECT count\(\*\) FROM _v1733_banners\)/.test(code)
        && /\(VALUES \('banner'\), \('pinned_store'\)/.test(code)
        && /IF \(SELECT count\(\*\) FROM _v1733_banners\) IS DISTINCT FROM \(SELECT admin_banners FROM _v1733_banner_ref\) THEN\s+RAISE EXCEPTION/.test(code)
        && code.split(REST).length - 1 === 2
        && /FROM public\.banners b\)\s+IS DISTINCT FROM \(SELECT rest_md5 FROM _v1733_banner_ref\) THEN\s+RAISE EXCEPTION/.test(code)
        && /b\.id::text \|\| '\|' \|\| COALESCE\(b\.store_id, ''\) \|\| '\|' \|\| COALESCE\(b\.deal_id, ''\),\s+E'\\n' ORDER BY b\.id\), ''\)\)\s+FROM public\.banners b\)\s+IS DISTINCT FROM \(SELECT ptr_want_md5 FROM _v1733_banner_ref\) THEN\s+RAISE EXCEPTION/.test(code)
        && /IF v_n <> 0 THEN RAISE EXCEPTION '🔴 v17\.33: بقي بانرٌ يشير إلى حساب إدارةٍ/.test(code);
    return out;
}
const MIGRATION_CHECKS = [
    ['stopFirst', 'أوّلُ سطرٍ `\\set ON_ERROR_STOP on`'],
    ['labGuard', 'ترفض التنفيذ على المختبر'],
    ['oneTransaction', 'معاملةٌ واحدةٌ تنتهي بـCOMMIT'],
    ['systemCaller', 'الحارسُ يسأل taki_is_system_caller() لا current_user'],
    ['publishOnly', 'والحارسُ على النشر وحده (حالةٌ غيرُ «منشور» تمرّ)'],
    ['triggerOnPublish', 'والمشغّلُ قبل الإدراج والتحديث حين الحالةُ «منشور»'],
    ['directorySellersOnly', 'الدليلُ العامّ للتجّار وحدهم'],
    ['revoked', 'ودالّةُ الحارس لا تُنادى من الزائر ولا من المسجَّل'],
    ['promoteCode', 'حارسُ التحويل إلى الإدارة برمزه (P0036) لا برمز النشر'],
    ['restoreClosed', 'نسخةُ الاسترجاع مغلقة: حمايةُ صفوفٍ بلا سياسة، وسحبُ كلّ منحٍ من الأدوار الثلاثة'],
    ['restoreDiesWithOwner', 'ونسخةُ الاسترجاع تُمحى عند تجهيل صاحبها (مشغّلٌ) وعند حذف صفّه (تسلسل)'],
    ['copyBeforeDelete', 'كلُّ حذفٍ من الجداول الأربعة جملةٌ واحدة تكتب نسخةَ ما حُذف'],
    ['phonesSuperOnly', 'محوُ الأرقام للأدمن الأعلى وحده، ومن النسخة المكتوبة نفسِها'],
    ['completeness', 'واكتمالُ النسخة يُقاس بعدٍّ سابقٍ للحذف'],
    ['bannersLocked', 'البانراتُ تُقفل مع العروض (بعدها)، ومرجعُها يُؤخذ تحت القفل قبل أيّ كتابة'],
    ['bannersCapturedFirst', 'والتي تشير إلى الإدارة تُلتقط قبل حذف العروض'],
    ['bannersPointerOnly', 'لا يُطفأ بانرٌ ولا يُحذف: تُفرَّغ الوجهةُ التي تقود إلى الإدارة وحدها، بنسخةٍ في الجملة نفسِها'],
    ['bannersVerified', 'ويُتحقَّق: النسخةُ بعدد الملتقَط · لا يتغيّر في بانرٍ غيرُ وجهته · الوجهاتُ كما يجب · ولا بانرَ يشير إلى الإدارة'],
];

const report = (title, list, got) => {
    console.log(title);
    for (const [k, name] of list) check(name, got[k] === true, got.err || `القيمة: ${JSON.stringify(got[k])}`);
};
const breakOf = makeBreakOf(check);

(async () => {
    const tgFn = readEdgeSource('supabase/functions/telegram-auth/index.ts');
    const publishSrc = read('src/utils/publishError.ts');
    const tgSrc = read('src/services/telegramMiniApp.ts');
    const sql = read('supabase/migrations/v17_33_admin_hidden_synthetic_email.sql');
    // كتلةُ التقاط البانرات كما هي في الهجرة — كسرتُها تنقلها إلى ما بعد حذف العروض
    const capFrom = sql.indexOf('CREATE TEMP TABLE _v1733_banners ON COMMIT DROP AS');
    const capEnd = ' WHERE a.id IS NOT NULL OR d.id IS NOT NULL;\n';
    const BANNER_CAPTURE = capFrom < 0 ? '\u0000' : sql.slice(capFrom, sql.indexOf(capEnd, capFrom) + capEnd.length);

    report('① دالّةُ telegram-auth (بالتنفيذ)', TELEGRAM_CHECKS, await telegramCases(tgFn));
    report('② رسالةُ رفض النشر P0035', PUBLISH_CHECKS, publishCases(publishSrc, sql));
    report('③ نصُّ فشل «متابعة سريعة عبر تيليجرام»', FAILURE_CHECKS, failureTextCases(tgSrc));
    report('④ الهجرة', MIGRATION_CHECKS, migrationCases(sql));

    console.log('🔨 كسرات');
    const breaks = [
        breakOf('بلا رفض الإدارة ⇒ يسقط ①', tgFn,
            'if (existing?.id && existing.user_type === "admin") {', 'if (false) {',
            telegramCases, ['adminRefused', 'adminRefusedOnCreate'], ['sellerStoredEmail', 'newOnInvalid']),
        breakOf('البحثُ لا يطلب user_type ⇒ يسقط ①', tgFn,
            '.from("users").select("id, user_type").eq("telegram_id", telegramId)', '.from("users").select("id").eq("telegram_id", telegramId)',
            telegramCases, ['adminRefused'], ['sellerStoredEmail']),
        breakOf('النطاقُ القديم ⇒ يسقط الإنشاءُ على .invalid', tgFn,
            'const SYNTHETIC_EMAIL_HOST = "telegram.taki.invalid";', 'const SYNTHETIC_EMAIL_HOST = "telegram.taki.app";',
            telegramCases, ['newOnInvalid', 'noMailGetsInvalid'], ['adminRefused', 'sellerStoredEmail']),
        breakOf('العنوانُ المخزَّن يُهمَل ⇒ يسقط دخولُ حسابٍ قبل الهجرة', tgFn,
            'email = au.user.email || null;', 'email = null;',
            telegramCases, ['sellerStoredEmail'], ['adminRefused', 'newOnInvalid']),
        breakOf('المنطقُ القديم (غيابُ البريد في الردّ = لا بريد) ⇒ يُكتب فوق البريد ويُنشأ حسابٌ شارد', tgFn,
            'if (gErr || !au?.user) return json({ error: "could not start session: account lookup failed" }, 500);\n      email = au.user.email || null;',
            'email = au?.user?.email || null;',
            telegramCases, ['lookupFailureKeepsEmail', 'missingAuthUserNoStray'], ['sellerStoredEmail', 'noMailGetsInvalid', 'tokenForLinkedAccountOnly']),
        breakOf('فشلُ القراءة بلا رفضٍ صريح ⇒ يسقط نصُّ الرفض', tgFn,
            'if (gErr || !au?.user) return json(', 'if (false) return json(',
            telegramCases, ['lookupFailureKeepsEmail', 'missingAuthUserNoStray'], ['sellerStoredEmail', 'takenAddressNoToken']),
        breakOf('كتابةُ العنوان المرفوضةُ تُهمَل ⇒ يُطلب رمزٌ لعنوان غيره', tgFn,
            'if (uErr) return json({ error: "could not start session: " + uErr.message }, 500);', '',
            telegramCases, ['takenAddressNoToken'], ['noMailGetsInvalid', 'lookupFailureKeepsEmail', 'tokenForLinkedAccountOnly']),
        breakOf('بلا مطابقة صاحب الرمز ⇒ يُسلَّم رمزُ حسابٍ آخر', tgFn,
            'if (link.user?.id !== userId) {', 'if (false) {',
            telegramCases, ['tokenForLinkedAccountOnly'], ['sellerStoredEmail', 'newOnInvalid', 'takenAddressNoToken']),
        breakOf('عنوانٌ مأخوذٌ يُتبنّى عند الإنشاء ⇒ يسقط', tgFn,
            'if (cErr || !created?.user) return json({ error: "could not create account: " + (cErr?.message || "") }, 500);',
            'if (cErr || !created?.user) { const { data: adopt } = await admin.auth.admin.generateLink({ type: "magiclink", email }); return json({ hashed_token: adopt?.properties?.hashed_token, isNew: false, user: { id: adopt?.user?.id } }, 200); }',
            telegramCases, ['takenAddressNeverAdopted'], ['newOnInvalid', 'sellerStoredEmail']),
        breakOf('بلا فرع P0035 ⇒ تسقط الرسالة', publishSrc,
            "if (/\\bP0035\\b/.test(raw) || ", 'if (false && ',
            (s) => publishCases(s, sql), ['byCode', 'byMessageAlone', 'viaSaveError'], ['notP0022', 'guardRaises']),
        breakOf('الفرعُ بالرمز وحده ⇒ يسقط التعرّفُ بالنصّ', publishSrc,
            " || /حساب الاداره لا ينشر/.test(n.replace(/ة/g, 'ه'))", '',
            (s) => publishCases(s, sql), ['byMessageAlone'], ['byCode', 'viaSaveError']),
        breakOf('الحارسُ يسأل current_user ⇒ يسقط ④', sql,
            'IF public.taki_is_system_caller() THEN RETURN NEW; END IF;', "IF current_user IN ('postgres','supabase_admin') THEN RETURN NEW; END IF;",
            migrationCases, ['systemCaller'], ['stopFirst', 'triggerOnPublish']),
        breakOf('حارسُ التحويل برمز النشر ⇒ يسقط ④', sql,
            "USING ERRCODE = 'P0001', HINT = 'P0036';", "USING ERRCODE = 'P0001', HINT = 'P0035';",
            migrationCases, ['promoteCode'], ['systemCaller', 'restoreClosed']),
        breakOf('نسخةُ الاسترجاع بلا سحب منحِ دور الخدمة ⇒ يسقط ④', sql,
            'REVOKE ALL ON TABLE public.taki_restore_copies FROM anon, authenticated, service_role;',
            'REVOKE ALL ON TABLE public.taki_restore_copies FROM anon, authenticated;',
            migrationCases, ['restoreClosed'], ['restoreDiesWithOwner', 'copyBeforeDelete']),
        breakOf('سياسةُ قراءةٍ على نسخة الاسترجاع ⇒ يسقط ④', sql,
            'ALTER TABLE public.taki_restore_copies ENABLE ROW LEVEL SECURITY;',
            'ALTER TABLE public.taki_restore_copies ENABLE ROW LEVEL SECURITY;\nCREATE POLICY x ON public.taki_restore_copies FOR SELECT USING (true);',
            migrationCases, ['restoreClosed'], ['restoreDiesWithOwner']),
        breakOf('مشغّلُ التجهيل على كلّ تحديث ⇒ يسقط ④', sql,
            'FOR EACH ROW WHEN (COALESCE(NEW.is_anonymized, false) AND NOT COALESCE(OLD.is_anonymized, false))\n    EXECUTE FUNCTION public.taki_drop_restore_copies_on_anon();',
            'FOR EACH ROW\n    EXECUTE FUNCTION public.taki_drop_restore_copies_on_anon();',
            migrationCases, ['restoreDiesWithOwner'], ['restoreClosed']),
        breakOf('فروعٌ تُحذف بلا نسخة ⇒ يسقط ④', sql,
            "    WITH gone AS (\n        DELETE FROM public.store_branches x\n         WHERE x.merchant_id IN (SELECT id FROM public.users WHERE user_type = 'admin')\n        RETURNING x.*\n    )\n    INSERT INTO public.taki_restore_copies (source, owner_id, kind, payload)\n    SELECT 'v17.33', g.merchant_id, 'store_branch', to_jsonb(g) FROM gone g;",
            "    DELETE FROM public.store_branches x\n     WHERE x.merchant_id IN (SELECT id FROM public.users WHERE user_type = 'admin');",
            migrationCases, ['copyBeforeDelete'], ['restoreClosed', 'phonesSuperOnly']),
        breakOf('محوُ الأرقام لكلّ حساب إدارة ⇒ يسقط ④', sql,
            "         WHERE u.user_type = 'admin' AND COALESCE(u.is_super_admin, false)\n           AND (u.phone IS NOT NULL OR u.contact_phone IS NOT NULL)",
            "         WHERE u.user_type = 'admin'\n           AND (u.phone IS NOT NULL OR u.contact_phone IS NOT NULL)",
            migrationCases, ['phonesSuperOnly'], ['copyBeforeDelete']),
        breakOf('محوٌ ثالثٌ للأرقام خارج النسخة ⇒ يسقط ④', sql,
            "    GET DIAGNOSTICS v_pp = ROW_COUNT;",
            "    GET DIAGNOSTICS v_pp = ROW_COUNT;\n    UPDATE public.users SET phone = NULL WHERE user_type = 'admin';",
            migrationCases, ['phonesSuperOnly'], ['copyBeforeDelete']),
        breakOf('الاكتمالُ بلا عدٍّ سابق ⇒ يسقط ④', sql,
            'IF v_kept IS DISTINCT FROM v_want THEN', 'IF false THEN',
            migrationCases, ['completeness'], ['copyBeforeDelete', 'phonesSuperOnly']),
        breakOf('البانراتُ تُلتقط بعد حذف العروض ⇒ يسقط ④', sql, BANNER_CAPTURE, '',
            (x) => migrationCases(x.replace('$deals$;\n', () => '$deals$;\n' + BANNER_CAPTURE)),
            ['bannersCapturedFirst'], ['bannersPointerOnly', 'bannersVerified', 'copyBeforeDelete']),
        breakOf('بانرُ الإدارة يُطفأ (ما منعه أمرُ ناصر) ⇒ يسقط ④', sql,
            '           SET store_id  = CASE WHEN o.store_is_admin', '           SET is_active = false,\n               store_id  = CASE WHEN o.store_is_admin',
            migrationCases, ['bannersPointerOnly'], ['bannersLocked', 'bannersCapturedFirst', 'bannersVerified']),
        breakOf('بانرٌ يُطفأ في جملةٍ أخرى ⇒ يسقط ④', sql,
            "    GET DIAGNOSTICS v_bn = ROW_COUNT;", "    GET DIAGNOSTICS v_bn = ROW_COUNT;\n    UPDATE public.banners SET is_active = false WHERE store_id IS NULL;",
            migrationCases, ['bannersPointerOnly'], ['bannersCapturedFirst', 'bannersVerified']),
        breakOf('مؤشّرُ التاجر على البانر يُفرَّغ مع مؤشّر الإدارة ⇒ يسقط ④', sql,
            'store_id  = CASE WHEN o.store_is_admin THEN NULL ELSE b.store_id END,', 'store_id  = NULL,',
            migrationCases, ['bannersPointerOnly'], ['bannersCapturedFirst', 'bannersVerified']),
        breakOf('بانرٌ يُحذف ⇒ يسقط ④', sql,
            "    GET DIAGNOSTICS v_bn = ROW_COUNT;", "    GET DIAGNOSTICS v_bn = ROW_COUNT;\n    DELETE FROM public.banners WHERE NOT is_active;",
            migrationCases, ['bannersPointerOnly'], ['bannersCapturedFirst', 'copyBeforeDelete']),
        breakOf('البانراتُ خارج القفل ⇒ يسقط ④', sql,
            'LOCK TABLE public.deals, public.banners IN SHARE ROW EXCLUSIVE MODE;', 'LOCK TABLE public.deals IN SHARE ROW EXCLUSIVE MODE;',
            migrationCases, ['bannersLocked'], ['bannersCapturedFirst', 'bannersPointerOnly', 'bannersVerified']),
        breakOf('فحصُ «لا يتغيّر في بانرٍ غيرُ وجهته» معطَّل ⇒ يسقط ④', sql,
            'IS DISTINCT FROM (SELECT rest_md5 FROM _v1733_banner_ref) THEN', 'IS DISTINCT FROM (SELECT rest_md5 FROM _v1733_banner_ref) AND false THEN',
            migrationCases, ['bannersVerified'], ['bannersPointerOnly', 'bannersLocked']),
        breakOf('بصمةُ المرجع تستثني عموداً ثالثاً (الظهور) ⇒ يسقط ④', sql,
            "       (SELECT md5(COALESCE(string_agg((to_jsonb(b) - 'store_id' - 'deal_id')::text, E'\\n' ORDER BY b.id), ''))\n          FROM public.banners b)                                                                         AS rest_md5,",
            "       (SELECT md5(COALESCE(string_agg((to_jsonb(b) - 'store_id' - 'deal_id' - 'is_active')::text, E'\\n' ORDER BY b.id), ''))\n          FROM public.banners b)                                                                         AS rest_md5,",
            migrationCases, ['bannersVerified'], ['bannersPointerOnly', 'bannersLocked']),
        breakOf('فحصُ الوجهات معطَّل ⇒ يسقط ④', sql,
            'IS DISTINCT FROM (SELECT ptr_want_md5 FROM _v1733_banner_ref) THEN', 'IS DISTINCT FROM (SELECT ptr_want_md5 FROM _v1733_banner_ref) AND false THEN',
            migrationCases, ['bannersVerified'], ['bannersPointerOnly', 'bannersLocked']),
        breakOf('التحقّقُ الأخير لا يسأل عن البانرات ⇒ يسقط ④', sql,
            "IF v_n <> 0 THEN RAISE EXCEPTION '🔴 v17.33: بقي بانرٌ يشير إلى حساب إدارةٍ", "IF false THEN RAISE EXCEPTION '🔴 v17.33: بقي بانرٌ يشير إلى حساب إدارةٍ",
            migrationCases, ['bannersVerified'], ['bannersPointerOnly', 'completeness']),
        breakOf('الدليلُ بـ«غير المشتري» ⇒ يسقط ④', sql,
            "WHERE u.user_type = 'seller'", "WHERE u.user_type <> 'buyer'",
            migrationCases, ['directorySellersOnly'], ['systemCaller']),
        breakOf('الرفضُ لا يُسلَّم للمنادي ⇒ يسقط ③', tgSrc,
            "if (!error && data?.code === 'admin_email_only') onRefusal?.('admin_email_only');", '',
            (s) => failureTextCases(s), ['passesCode'], ['adminAr', 'adminEn']),
    ];
    for (const b of breaks) await b();

    done = true;
    console.log(`\n${failed ? '❌' : '✅'} test-admin-hidden: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed ? 1 : 0;
})().catch((e) => { done = true; console.error('❌ test-admin-hidden: ' + (e && e.stack || e)); process.exitCode = 1; });
