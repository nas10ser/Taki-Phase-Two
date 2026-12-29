#!/usr/bin/env node
/**
 * رمزُ جوّال التاجر — ما يُشغَّل على جدة يطابق ما تناديه دالّةُ الحافة وما يضعه أمرُ التشغيل (v17.48).
 * ═══════════════════════════════════════════════════════════════════════
 *  ① الهجرةُ: تقف عند أوّل خطأ · حارسُ المختبر · معاملةٌ واحدة · وهي ما جُرِّب على PostgreSQL حقيقيّ حرفاً بحرف.
 *  ② كلُّ نداءٍ من `merchant-otp` بأسماء معاملات دالّته في القاعدة، وكلُّ رفضٍ تقوله القاعدةُ له حالتُه في الجواب.
 *  ③ ما تناديه الدالّةُ لا يبلغه زائرٌ ولا حساب، وجدولُ الرموز لا يقرؤه أحدٌ بمفتاحٍ ولا بجلسة.
 *  ④ الحارسُ يرفض بـ`P0001` ورمزُه في HINT: غيرُها من `P00xx` يصل المتصفّحَ بلا نصّه (v15.53).
 *  ⑤ والرموزُ تُمحى مع الحساب وبعد يوم، والمفتاحُ مطفأٌ حتى يُشغّله أمرُه.
 *  ⑥ وأمرُ التشغيل يضع هذه الهجرةَ وملفّاتِ الدالّة كلَّها.
 *  🔨 وكلُّ فحصٍ يُكسر وحده فيسقط هو.
 */
'use strict';
process.exitCode = 1;

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ts = require('typescript');
const { sqlCode, migrationBasics } = require('./lib/migrationText');
const { signatures } = require('./lib/rpcCalls');

const ROOT = path.join(__dirname, '..');
const EDGE = 'supabase/functions/merchant-otp';
const FILES = { sql: 'supabase/migrations/v17_48_merchant_phone_otp.sql', edge: `${EDGE}/index.ts`, ops: 'supabase/ops/set-otp-key.sh' };
/** بصمةُ ما جُرِّب. تُحدَّث بعد إعادة التجربة — لا قبلها — ومعها مقارنةُ `lib/merchantOtpDb.js` بدوالّها. */
const REHEARSED = '011f6971f69c16018d8b22d208471d4873e281d7ea89b19f35bd7a900b1d2449';
/** العقدُ بين الشاشة والدالّة. */
const CODES = ['OFF', 'BAD_REQUEST', 'BAD_PHONE', 'AUTH_REQUIRED', 'NOT_A_MERCHANT', 'PHONE_TAKEN', 'SAME_PHONE', 'CAPTCHA', 'WAIT', 'HOURLY_LIMIT', 'BUSY', 'SEND_FAILED', 'NO_CODE', 'EXPIRED', 'WRONG_CODE', 'TOO_MANY_ATTEMPTS'];

let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };
const same = (a, b) => [...a].sort().join() === [...b].sort().join();

/** `ask(db, 'اسم', { … })` و`db.rpc('اسم', { … })` في الدالّة، بأسماء معاملاتها. */
const edgeCalls = (source) => {
    const out = [];
    const see = (node) => {
        if (ts.isCallExpression(node)) {
            const [name, args] = node.expression.getText() === 'ask' ? node.arguments.slice(1) : /\.rpc$/.test(node.expression.getText()) ? node.arguments : [];
            if (name && ts.isStringLiteralLike(name) && args && ts.isObjectLiteralExpression(args)) out.push({ fn: name.text, args: args.properties.map((p) => p.name.text) });
        }
        ts.forEachChild(node, see);
    };
    see(ts.createSourceFile('index.ts', source, ts.ScriptTarget.Latest, true));
    return out;
};
const list = (text, name) => [...((new RegExp(`${name}\\s+constant text\\[\\] := ARRAY\\[([^\\]]*)\\]`).exec(text) || [])[1] || '').matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
/** جسمُ دالّةٍ، بأيّ العلامتين كُتب (`$fn$` لما هو جديد · `$function$` لما أُخذ من نصّه الحيّ). */
const body = (sql, name) => (new RegExp(`CREATE OR REPLACE FUNCTION (?:public|taki_internal)\\.${name}\\([\\s\\S]*?AS \\$(fn|function)\\$([\\s\\S]*?)\\$\\1\\$`).exec(sql) || [])[2] || '';

const cases = (t) => {
    const sql = sqlCode(t.sql), basics = migrationBasics(t.sql), sigs = signatures(sql), calls = edgeCalls(t.edge), service = list(sql, 'c_service');
    const wrong = calls.filter((c) => !sigs[c.fn] || c.args.some((a) => !sigs[c.fn].all.includes(a)) || sigs[c.fn].must.some((a) => !c.args.includes(a))).map((c) => c.fn);
    const status = Object.fromEntries([...(/const STATUS[^{]*\{([\s\S]*?)\};/.exec(t.edge) || [])[1].matchAll(/([A-Z_]+): (\d+)/g)].map((m) => [m[1], Number(m[2])]));
    const said = [...new Set([...sql.matchAll(/merchant_otp_no\('([A-Z_]+)'/g)].map((m) => m[1]))];
    const guard = body(sql, 'taki_guard_merchant_phone'), purge = body(sql, 'purge_expired_accounts'), key = 'merchant_phone_otp';
    const files = (/^ {2}FILES='([^']+)'$/m.exec(t.ops) || [])[1]?.split(' ') || [];
    return {
        basics: basics.stopFirst && basics.labGuard && basics.oneTransaction,
        bytes: crypto.createHash('sha256').update(t.sql, 'utf8').digest('hex') === REHEARSED,
        reload: /NOTIFY pgrst, 'reload schema';/.test(sql),
        calls: calls.length === 4 && !wrong.length && same(new Set(calls.map((c) => c.fn)), service),
        codes: same(Object.keys(status), CODES) && Object.values(status).every((n) => n >= 400 && n < 600) && said.length === 12 && said.every((c) => c in status),
        shut: service.length === 4 && /EXECUTE format\('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', r\.obj\);/.test(sql) && /r\.proname = ANY \(c_service\) THEN EXECUTE format\('GRANT EXECUTE ON FUNCTION %s TO service_role'/.test(sql)
            && !/GRANT[^;]*\b(?:anon|authenticated|PUBLIC)\b/i.test(sql.replace(/REVOKE[^;]*;/g, '')) && /REVOKE ALL ON public\.merchant_phone_otps FROM PUBLIC, anon, authenticated, service_role;/.test(sql) && /ALTER TABLE public\.merchant_phone_otps ENABLE ROW LEVEL SECURITY;/.test(sql) && !/CREATE POLICY [^;]*ON public\.merchant_phone_otps/.test(sql),
        guard: /RAISE EXCEPTION 'PHONE_NOT_VERIFIED' USING ERRCODE = 'P0001', HINT = 'P0043';/.test(guard) && (guard.match(/RAISE EXCEPTION/g) || []).length === 1 && /NOT taki_internal\.merchant_otp_on\(\)/.test(guard),
        clean: purge.indexOf('DELETE FROM public.merchant_phone_otps') > 0 && purge.indexOf('DELETE FROM public.merchant_phone_otps') < purge.indexOf('is_anonymized = true') && /DELETE FROM public\.merchant_phone_otps WHERE created_at < now\(\) - interval '1 day';/.test(body(sql, 'taki_prune_merchant_otps')) && /cron\.schedule\('taki-merchant-otp-prune', '[\d ]+\* \* \*', 'SELECT public\.taki_prune_merchant_otps\(\);'\)/.test(sql),
        off: body(sql, 'merchant_otp_on').includes(`s.key = '${key}'), false)`) && t.edge.includes(`.eq('key', '${key}')`) && t.ops.includes(`VALUES ('${key}', `) && sql.includes(`'\\1''${key}''::text, '`),
        ops: t.ops.includes(`\n  MIG=${path.basename(FILES.sql)}\n`) && same(files, fs.readdirSync(path.join(ROOT, EDGE))),
        why: { calls: `${calls.length}: ${wrong.join(' ')}`, codes: said.filter((c) => !(c in status)).join(' '), ops: files.join(' ') },
    };
};
const NAMES = {
    basics: '① الهجرةُ تقف عند أوّل خطأ · حارسُ المختبر · معاملةٌ واحدة', bytes: '① وهي ما جُرِّب', reload: '① وتُعيد قراءةَ التوقيعات بعدها',
    calls: '② كلُّ نداءٍ من الدالّة بأسماء معاملاته، ولا دالّةَ تُمنح ولا تُنادى', codes: '② ولكلّ رفضٍ حالتُه، ورموزُ الرفض هي ما في العقد',
    shut: '③ لا يبلغها زائرٌ ولا حساب، والجدولُ مغلقٌ على الجميع', guard: '④ الحارسُ يرفض بصيغةٍ تصل المتصفّح، ولا يرفض وهو مطفأ',
    clean: '⑤ الرموزُ تُمحى مع الحساب وبعد يوم', off: '⑤ ومفتاحٌ واحدٌ باسمه في القاعدة والدالّة والأمر، ومطفأٌ ما لم يُكتب', ops: '⑥ أمرُ التشغيل يضع هذه الهجرةَ وملفّاتِ الدالّة كلَّها',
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

console.log('\nرمزُ جوّال التاجر — ما يُشغَّل على جدة');
const now = cases(text);
for (const k of Object.keys(NAMES)) check(NAMES[k], now[k] === true, now.why[k]);
console.log('\n🔨 كسرات');
breakIt('الهجرةُ تُكمل بعد خطأ', 'sql', '\\set ON_ERROR_STOP on\n', '', ['basics', 'bytes']);
breakIt('شيءٌ بعد التثبيت', 'sql', '\nCOMMIT;', '\nCOMMIT;\nSELECT 1;', ['basics', 'bytes']);
breakIt('لا تُعاد قراءةُ التوقيعات', 'sql', "NOTIFY pgrst, 'reload schema';", '', ['bytes', 'reload']);
breakIt('الدالّةُ تكتب معاملاً بغير اسمه', 'edge', '\n        p_ip_key: await', '\n        p_ip: await', ['calls']);
breakIt('والإدخالُ بلا بصمة العنوان', 'edge', 'purpose, code), p_ip_key: await ipKey(),', 'purpose, code),', ['calls']);
breakIt('الدالّةُ تنادي ما ليس في الهجرة', 'edge', "db.rpc('merchant_otp_delivery'", "db.rpc('merchant_otp_sent'", ['calls']);
breakIt('رفضٌ من القاعدة بلا حالة', 'edge', 'NO_CODE: 409, ', '', ['codes']);
breakIt('رفضٌ يعود بحالة نجاح', 'edge', 'WAIT: 429', 'WAIT: 200', ['codes']);
breakIt('الدالّةُ يناديها كلُّ حساب', 'sql', 'EXECUTE ON FUNCTION %s TO service_role', 'EXECUTE ON FUNCTION %s TO service_role, authenticated', ['bytes', 'shut']);
breakIt('الجدولُ يُقرأ بمفتاح الخدمة', 'sql', 'REVOKE ALL ON public.merchant_phone_otps FROM PUBLIC, anon, authenticated, service_role;', 'REVOKE ALL ON public.merchant_phone_otps FROM PUBLIC, anon, authenticated;', ['bytes', 'shut']);
breakIt('رفضٌ لا يصل نصُّه إلى المتصفّح', 'sql', "USING ERRCODE = 'P0001', HINT = 'P0043'", "USING ERRCODE = 'P0043'", ['bytes', 'guard']);
breakIt('الحارسُ يعمل وهو مطفأ', 'sql', 'OR NOT taki_internal.merchant_otp_on() OR public.is_super_admin()', 'OR public.is_super_admin()', ['bytes', 'guard']);
breakIt('الرموزُ تبقى بعد محو الحساب', 'sql', '    DELETE FROM public.merchant_phone_otps o\n', '    SELECT 1 FROM public.merchant_phone_otps o\n', ['bytes', 'clean']);
breakIt('والقديمةُ لا تُمحى', 'sql', "PERFORM cron.schedule('taki-merchant-otp-prune'", "PERFORM format('taki-merchant-otp-prune'", ['bytes', 'clean']);
breakIt('غيابُ المفتاح يُشغّله', 'sql', "s.key = 'merchant_phone_otp'), false)", "s.key = 'merchant_phone_otp'), true)", ['bytes', 'off']);
breakIt('الأمرُ يُشغّل مفتاحاً آخر', 'ops', "VALUES ('merchant_phone_otp', ", "VALUES ('merchant_otp', ", ['off']);
breakIt('الأمرُ يضع نصفَ الدالّة', 'ops', "FILES='index.ts helpers.ts'", "FILES='index.ts'", ['ops']);
check('وكلُّ فحصٍ أسقطته كسرة', Object.keys(NAMES).every((k) => broken.has(k)), Object.keys(NAMES).filter((k) => !broken.has(k)).join(' '));

console.log(`\n${failed ? '❌' : '✅'} هجرةُ v17.48: ${passed} نجح · ${failed} فشل`);
process.exitCode = failed ? 1 : 0;
