#!/usr/bin/env node
'use strict';
/**
 * test-v1742-release.js — هجرةُ «ما يُحفظ يُفحص» وأمرُ نشرها على جدة، كما جُرِّبا (v17.42).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * السلوكُ أُثبت بالتشغيل على PostgreSQL 17.6 بأدوار جدة وعبر PostgREST حقيقيّ (progress.md § v17.42). وهذا الملفُّ
 * يحرس ما بعد ذلك:
 *
 *  ① شروطُ كلّ هجرة إنتاج، وبصمتُها بصمةُ ما جُرِّب: تعديلٌ بلا تجربةٍ بعده يسقط هنا.
 *  ② أمرُ النشر: كلُّ ما في أمر v17.41 بترتيبه، وبعده هذه الهجرة.
 *  ③ حرّاسُ ما تكتبه الواجهة بصلاحيّة المنادي: بصلاحيّة المالك يصير `current_user` مالكَها فلا يُفحص شيء.
 *  ④ ولا يذكر الموقعُ ولا البوتان دالّةً أُغلقت عن العملاء: نداؤها يُردّ في الإنتاج بـ42501.
 *  ⑤ وكلُّ رفضٍ جديد يُقرأ في مكانه جملةً تقول ما يُفعل، بلغة قارئه — من نصّ الهجرة نفسِه.
 *  🔨 وكلُّ فحصٍ يُكسر وحده فيسقط هو.
 */
process.exitCode = 1;

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sqlCode, migrationBasics } = require('./lib/migrationText');
const { makeLoader } = require('./lib/realModules');
const { walk } = require('./lib/walk');

const ROOT = path.join(__dirname, '..');
const FILES = {
    sql: 'supabase/migrations/v17_42_stored_values_checked.sql',
    before: 'supabase/ops/releases/v17.41.release',
    release: 'supabase/ops/releases/v17.42.release',
    account: 'src/repositories/profileWrite.ts',
    deal: 'src/utils/publishError.ts',
    order: 'src/utils/serverRefusal.ts',
    report: 'src/repositories/reportRepository.ts',
    window: 'src/components/ReportDialog.tsx',
};
/** بصمةُ ما جُرِّب. تُحدَّث بعد إعادة التجربة — لا قبلها. */
const REHEARSED_SHA256 = '6b65c58e217bdcb5a92fd5d9445de2363ed193863bf19e5b34b06c4228de9891';

let passed = 0;
let failed = 0;
const check = (name, ok, detail) => {
    if (ok) passed++; else failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const lines = (s) => s.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

/** كودُ الموقع والبوتين بلا تعليقاته (الاسمُ في تعليقٍ ليس نداءً). */
const CLIENT = walk(ROOT, ['src', 'server', 'shared', 'api'], /\.(tsx?|m?js)$/)
    .map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')).join('\n');

const GUARDS = ['users', 'deals', 'bookings', 'ratings', 'complaints', 'reports', 'notifications', 'size'].map((t) => `tr_client_write_${t}`);
const guardHead = (sql, fn) => (new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\(\\)([\\s\\S]*?)AS \\$function\\$`).exec(sql) || [])[1];

/** رفضُ الهجرة بنصّه كما يصل من الخادم. `%` تُملأ بعددٍ كما يملؤها. */
const refusal = (sql, hint, has) => {
    const all = [...sql.matchAll(/RAISE EXCEPTION '([^']+)'[^;]*?ERRCODE = 'P0001', HINT = '(P\d{4})'/g)].filter((m) => m[2] === hint && (!has || m[1].includes(has)));
    return all.length === 1 ? { code: 'P0001', hint, message: all[0][1].replace('%', '500'), details: null } : null;
};
const AR = /[\u0600-\u06FF]/;
/** جملةٌ عربيّةٌ وأخرى إنجليزيّةٌ بلا حرفٍ عربيّ، وليستا الجملةَ العامّة التي تُقال لما لا يُعرف. */
const worded = (say, err, vague) => {
    if (!err) return false;
    const [ar, en] = [say(err, true), say(err, false)];
    return AR.test(ar) && ar !== say(vague, true) && !!en && !AR.test(en) && en !== say(vague, false);
};
const VAGUE = { code: 'XX000', message: 'internal error', hint: null };

const cases = async (t) => {
    const sql = sqlCode(t.sql);
    const basics = migrationBasics(t.sql);
    const closed = [...((/CREATE TEMP TABLE _v1742_inner[\s\S]*?ANY \(ARRAY\[([\s\S]*?)\]\)/.exec(sql) || [])[1] || '').matchAll(/'([a-z_0-9]+)'/g)].map((m) => m[1]);
    const supabase = { from: () => ({ insert: async () => ({ error: { code: 'P0001', hint: 'P0011', message: '⏳ بلاغات كثيرة' } }) }) };
    const patched = { [FILES.account]: t.account, [FILES.deal]: t.deal, [FILES.order]: t.order, [FILES.report]: t.report };
    const inPage = (lang) => makeLoader({ patched, stubs: { 'services/supabaseClient': { supabase } }, globals: { document: { documentElement: { lang } } } });
    const pages = { true: inPage('ar'), false: inPage('en') };
    const account = (e, ar) => pages[ar](FILES.account).profileWriteErrorFrom(e).message;
    const deal = (e, ar) => pages[ar](FILES.deal).saveErrorMessage(e, ar);
    const order = (e, ar) => pages[ar](FILES.order).bookingRefusalText(e, ar);
    const long = refusal(sql, 'P0039', 'حرف'); const big = refusal(sql, 'P0039', 'البياناتُ');
    const warn = console.warn; console.warn = () => {};
    const reported = await pages.true(FILES.report).reportRepository.create({ reason: 'x' }).finally(() => { console.warn = warn; });
    return {
        basics: basics.stopFirst && basics.labGuard && basics.oneTransaction,
        bytes: sha(t.sql) === REHEARSED_SHA256,
        release: lines(t.release).join('\n') === [...lines(t.before), 'sql|v17_42_stored_values_checked.sql'].join('\n'),
        invoker: GUARDS.every((fn) => { const h = guardHead(sql, fn); return !!h && !/SECURITY\s+DEFINER/i.test(h); }),
        closed: closed.length === 137 && closed.every((n) => !new RegExp(`['"\`]${n}['"\`]`).test(CLIENT)),
        account: ['P0037', 'P0038'].every((h) => worded(account, refusal(sql, h), VAGUE)) && worded(account, long, VAGUE),
        deal: ['P0040', 'P0041'].every((h) => worded(deal, refusal(sql, h), VAGUE)) && worded(deal, big, VAGUE)
            && worded(deal, long, VAGUE) && [true, false].every((ar) => deal(long, ar).includes('500'))
            && worded(deal, { code: 'P0001', hint: 'P0011', message: '⏳ عروض كثيرة' }, VAGUE),
        order: worded(order, long, VAGUE) && worded(order, big, VAGUE) && order(long, false).includes('500'),
        report: reported.ok === false && reported.code === 'too_many'
            && /case 'too_many':\s+return isRTL \? '[^']*كثيرة[^']*' : '[^'\u0600-\u06FF]*Too many reports[^'\u0600-\u06FF]*';/.test(t.window),
    };
};

const NAMES = {
    basics: '① الهجرة: تقف عند أوّل خطأ · حارسُ المختبر · معاملةٌ واحدة',
    bytes: '① والهجرةُ هي ما جُرِّب',
    release: '② أمرُ النشر: كلُّ ما في أمر v17.41 بترتيبه، وبعده هذه الهجرة',
    invoker: '③ حرّاسُ ما تكتبه الواجهة بصلاحيّة المنادي',
    closed: '④ الموقعُ والبوتان لا يذكران دالّةً أُغلقت عن العملاء (١٣٧)',
    account: '⑤ حفظُ الحساب: ساعاتٌ ناقصة · تنبيهاتٌ غير مكتملة · نصٌّ طويل',
    deal: '⑤ حفظُ العرض: صورةٌ لم تُرفع · خياراتٌ ناقصة · نصٌّ طويلٌ بحدّه · عروضٌ كثيرة',
    order: '⑤ والطلب: ما طال يُقال بحدّه',
    report: '⑤ والبلاغ: «كثيرة» لا «تحقّق من الاتصال»',
};

const text = {};
for (const [k, rel] of Object.entries(FILES)) text[k] = fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** كسرةٌ في نسخةٍ بالذاكرة: المرساةُ فريدة، ويسقط ما سُمّي بعينه لا غيرُه. */
const broken = new Set();
const breakIt = async (name, key, from, to, mustFail) => {
    if (text[key].split(from).length !== 2) { check(`🔨 ${name}`, false, `المرساةُ ليست فريدة (${text[key].split(from).length - 1})`); return; }
    const got = await cases({ ...text, [key]: text[key].replace(from, () => to) });
    const fell = Object.keys(got).filter((k) => got[k] !== true).sort().join(' ');
    mustFail.forEach((k) => broken.add(k));
    check(`🔨 ${name}`, fell === [...mustFail].sort().join(' '), `سقط: «${fell}» والمقصود: «${mustFail.join(' ')}»`);
};

(async () => {
    console.log('\nما يُحفظ يُفحص — ما يُشغَّل على جدة');
    const now = await cases(text);
    for (const k of Object.keys(now)) check(NAMES[k] || k, now[k] === true);
    check('وكلُّ فحصٍ له اسمُه', Object.keys(now).join(' ') === Object.keys(NAMES).join(' '));

    console.log('\n🔨 كسرات');
    await breakIt('هجرةٌ لا تقف عند أوّل خطأ', 'sql', '\\set ON_ERROR_STOP on\n', '', ['basics', 'bytes']);
    await breakIt('حارسٌ بصلاحيّة المالك', 'sql', 'FUNCTION public.tr_client_write_deals()\nRETURNS trigger\nLANGUAGE plpgsql\n', 'FUNCTION public.tr_client_write_deals()\nRETURNS trigger\nLANGUAGE plpgsql SECURITY DEFINER\n', ['bytes', 'invoker']);
    await breakIt('دالّةٌ يناديها الموقع أُضيفت إلى المغلقة', 'sql', "    '_apply_merchant_payment', '_booking_amount_due',", "    'browse_deals', '_booking_amount_due',", ['bytes', 'closed']);
    await breakIt('والقائمةُ لا تُقرأ', 'sql', 'CREATE TEMP TABLE _v1742_inner ON COMMIT DROP AS', 'CREATE TEMP TABLE _v1742_other ON COMMIT DROP AS', ['bytes', 'closed']);
    await breakIt('الهجرةُ سقطت من أمر النشر', 'release', 'sql|v17_42_stored_values_checked.sql\n', '', ['release']);
    await breakIt('وسقط من الأمر شيءٌ كان في السابق', 'release', 'sql|v17_40_device_push.sql\n', '', ['release']);
    await breakIt('ساعاتٌ ناقصةٌ تُقال «تعذّر الحفظ»', 'account', "hint === 'P0037'", "hint === 'P9937'", ['account']);
    await breakIt('والنصُّ الطويل كذلك', 'account', "hint === 'P0039'", "hint === 'P9939'", ['account']);
    await breakIt('صورةٌ لم تُرفع بلا جملتها', 'deal', '/\\bP0040\\b/', '/\\bP9940\\b/', ['deal']);
    await breakIt('والحدُّ لا يُذكر للتاجر', 'deal', '/\\((\\d+) حرف/', '/\\[(\\d+) حرف/', ['deal']);
    await breakIt('والمشتري يقرأ العربيّةَ في الإنجليزيّة', 'order', '/النصُّ أطولُ من المسموح', '/النصُّ أقصرُ من المسموح', ['order']);
    await breakIt('والبلاغاتُ الكثيرة تُقرأ عطلَ اتصال', 'report', "error.hint === 'P0011'", "error.hint === 'P9911'", ['report']);
    await breakIt('والنافذةُ لا تعرف «كثيرة»', 'window', "case 'too_many':", "case 'too_much':", ['report']);
    check('ولكلّ فحصٍ كسرتُه', Object.keys(NAMES).every((k) => broken.has(k)), Object.keys(NAMES).filter((k) => !broken.has(k)).join(' '));

    console.log(`\n${failed ? '❌' : '✅'} ما يُحفظ يُفحص: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('❌', e); process.exitCode = 1; });
