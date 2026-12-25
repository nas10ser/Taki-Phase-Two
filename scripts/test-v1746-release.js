#!/usr/bin/env node
/**
 * الدفعُ من الموقع — ما يُشغَّل على جدة يطابق ما يناديه الموقعُ ودالّةُ الدفع.
 * ═══════════════════════════════════════════════════════════════════════
 *  ① الهجرةُ: تقف عند أوّل خطأ · حارسُ المختبر · معاملةٌ واحدة · وهي ما جُرِّب على PostgreSQL حقيقيّ حرفاً بحرف.
 *  ② أمرُ النشر يحمل ملفّاتِ الدالّة كلَّها وقياسَيها، ثمّ الهجرةَ وحدها.
 *  ③ كلُّ نداءٍ من الموقع ومن دالّة الدفع بأسماء معاملات دالّته في القاعدة — ولا نداءَ لما لا تكتبه الهجرة.
 *  ④ وما تقرؤه صفحةُ الاشتراك من جواب القاعدة تكتبه القاعدةُ باسمه.
 *  ⑤ ونداءاتُ دالّة الدفع لا يبلغها زائرٌ ولا حساب: الهجرةُ تمنح دورَ الخدمة وحده.
 *  🔨 وكلُّ فحصٍ يُكسر وحده فيسقط هو.
 */
'use strict';
process.exitCode = 1;

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sqlCode, migrationBasics } = require('./lib/migrationText');
const { signatures, sources, callsIn, mismatches, bodyOf } = require('./lib/rpcCalls');

const ROOT = path.join(__dirname, '..');
const EDGE = 'supabase/functions/merchant-pay';
const FILES = {
    sql: 'supabase/migrations/v17_46_subscription_pay.sql',
    release: 'supabase/ops/releases/v17.46.release',
    edge: `${EDGE}/index.ts`,
    reader: 'shared/subscriptionText.js',
    admin: 'src/repositories/subscriptionPayAdminRepository.ts',
};
/** بصمةُ ما جُرِّب. تُحدَّث بعد إعادة التجربة — لا قبلها. */
const REHEARSED = '6e2c13fee400e524e59981bc125b4c766b92544dc2304fe9e9305e0708274ef0';
const RELEASE = `fn|merchant-pay/adapters.ts
fn|merchant-pay/helpers.ts
fn|merchant-pay/index.ts
probe|merchant-pay|404|UNKNOWN_OP|{"op":"release-probe"}
sql|v17_46_subscription_pay.sql`;

let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };
const lines = (s) => s.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).join('\n');
const SITE = sources().filter(([f]) => f !== FILES.admin);

const cases = (t) => {
    const sql = sqlCode(t.sql), basics = migrationBasics(t.sql), sigs = signatures(sql);
    const site = [...SITE, [FILES.admin, t.admin]].flatMap(([f, s]) => callsIn(f, s, f === FILES.admin ? 'write' : ''));
    const edge = callsIn(FILES.edge, t.edge, 'subDb').filter((c) => c.fn.startsWith('sub_'));   // وغيرُها دفعُ المشترين، وهو قائمٌ من قبل
    const mine = site.filter((c) => sigs[c.fn]);
    const parser = (/const parseSubscription = [\s\S]*?\n\};/.exec(t.reader) || [''])[0];
    const reads = [...new Set([...parser.matchAll(/\br\.([a-z_]+)/g)].map((m) => m[1]))];
    const written = bodyOf(sql, 'subscription_state') + bodyOf(sql, 'my_subscription');
    const missing = reads.filter((k) => !written.includes(`'${k}'`));
    const wrong = mismatches(sigs, [...mine, ...edge]), unknown = edge.filter((c) => !sigs[c.fn]).map((c) => c.fn);
    const service = [...new Set(edge.map((c) => c.fn))];
    const granted = service.filter((f) => new RegExp(`GRANT EXECUTE ON FUNCTION[^;]*\\b${f}\\b[^;]*TO [^;]*\\b(?:anon|authenticated|PUBLIC)\\b`, 'i').test(sql));
    return {
        basics: basics.stopFirst && basics.labGuard && basics.oneTransaction,
        bytes: crypto.createHash('sha256').update(t.sql, 'utf8').digest('hex') === REHEARSED,
        reload: /NOTIFY pgrst, 'reload schema';/.test(sql),
        release: lines(t.release) === RELEASE && fs.readdirSync(path.join(ROOT, EDGE)).every((f) => RELEASE.includes(`fn|merchant-pay/${f}\n`)),
        calls: new Set(mine.map((c) => c.fn)).size >= 8 && service.length === 8 && !wrong.length && !unknown.length,
        reads: reads.length >= 17 && !missing.length,
        shut: service.length === 8 && !granted.length,
        why: { calls: [...wrong, ...unknown, new Set(mine.map((c) => c.fn)).size, service.length].join(' · '), reads: `${reads.length}: ${missing.join(' ')}`, shut: granted.join(' ') },
    };
};
const NAMES = {
    basics: '① الهجرةُ تقف عند أوّل خطأ · حارسُ المختبر · معاملةٌ واحدة', bytes: '① وهي ما جُرِّب', reload: '① وتُعيد قراءةَ التوقيعات بعدها',
    release: '② أمرُ النشر: الدالّةُ كاملةً وقياساها ثمّ الهجرة', calls: '③ كلُّ نداءٍ من الموقع ودالّة الدفع بأسماء معاملاته',
    reads: '④ ما تقرؤه صفحةُ الاشتراك تكتبه القاعدةُ باسمه', shut: '⑤ ولا يُمنح ما تناديه دالّةُ الدفع لغيرها',
};

const text = {};
for (const [k, rel] of Object.entries(FILES)) text[k] = fs.readFileSync(path.join(ROOT, rel), 'utf8');
const broken = new Set();
const fell = (t) => { const got = cases(t); return Object.keys(NAMES).filter((k) => got[k] !== true).sort().join(' '); };
const breakIt = (name, key, from, to, mustFail) => {
    const n = text[key].split(from).length - 1;
    if (n !== 1) { check(`🔨 ${name}`, false, `المرساةُ ليست فريدة (${n})`); return; }
    const got = fell({ ...text, [key]: text[key].replace(from, () => to) });
    mustFail.forEach((k) => broken.add(k));
    check(`🔨 ${name}`, got === [...mustFail].sort().join(' '), `سقط: «${got}» والمقصود: «${mustFail.join(' ')}»`);
};

console.log('\nالدفعُ من الموقع — ما يُشغَّل على جدة');
const now = cases(text);
for (const k of Object.keys(NAMES)) check(NAMES[k], now[k] === true, now.why[k]);
console.log('\n🔨 كسرات');
breakIt('الهجرةُ تُكمل بعد خطأ', 'sql', '\\set ON_ERROR_STOP on\n', '', ['basics', 'bytes']);
breakIt('شيءٌ بعد التثبيت', 'sql', '\nCOMMIT;', '\nCOMMIT;\nSELECT 1;', ['basics', 'bytes']);
breakIt('لا تُعاد قراءةُ التوقيعات', 'sql', "NOTIFY pgrst, 'reload schema';", '', ['bytes', 'reload']);
breakIt('الهجرةُ قبل الدالّة', 'release', 'sql|v17_46_subscription_pay.sql', 'sql|v17_45_subscription.sql', ['release']);
breakIt('نصفُ الدالّة يُنشر', 'release', 'fn|merchant-pay/adapters.ts\n', '', ['release']);
breakIt('دالّةُ الدفع تكتب معاملاً بغير اسمه', 'edge', "'sub_pay_ready', { p_id: id, p_ref: made", "'sub_pay_ready', { p_id: id, p_reference: made", ['calls']);
breakIt('دالّةُ الدفع تنادي ما لا تكتبه الهجرة', 'edge', "subDb('sub_pay_trial'", "subDb('sub_pay_try'", ['calls']);
breakIt('بطاقةُ المدير تكتب معاملاً بغير اسمه', 'admin', 'p_before: before', 'p_until: before', ['calls']);
breakIt('الصفحةُ تقرأ اسماً لا تكتبه القاعدة', 'reader', 'r.pay_why', 'r.pay_reason', ['reads']);
breakIt('الزائرُ يُمنح ما هو لدالّة الدفع', 'sql', '\nCOMMIT;', '\nGRANT EXECUTE ON FUNCTION public.sub_pay_seen(uuid, jsonb) TO anon;\nCOMMIT;', ['bytes', 'shut']);
check('وكلُّ فحصٍ أسقطته كسرة', Object.keys(NAMES).every((k) => broken.has(k)), Object.keys(NAMES).filter((k) => !broken.has(k)).join(' '));

console.log(`\n${failed ? '❌' : '✅'} هجرةُ v17.46: ${passed} نجح · ${failed} فشل`);
process.exitCode = failed ? 1 : 0;
