#!/usr/bin/env node
'use strict';
/**
 * test-chat-identity-guard.js — هويّةُ المحادثة يكتبها الخادمُ وحده، وزرّا الربط يُصدران رمزاً (v17.33).
 *
 * ثغرةٌ وُجدت في ٢٣ ديسمبر ٢٠٢٦ وقِيست قبل علاجها: أيُّ حسابٍ مسجَّلٍ كان يكتب في صفّه — بطلبٍ واحدٍ إلى واجهة
 * البيانات — معرّفَ تيليجرام أو رقمَ واتساب لشخصٍ آخر، ودخولُ تيليجرام يجد الحسابَ بذلك المعرّف.
 * والعلاجُ هجرتان أُثبتتا بالتنفيذ قبل النشر (PostgreSQL حقيقيّ بمشاهدَ وكسرات، ثمّ طلباتٌ حقيقيّة عبر PostgREST
 * وGoTrue: الكتابةُ كانت تمرّ فصارت تُرفض بـ`42501`، وربطُ تيليجرام وإنشاءُ الحساب ما زالا يعملان).
 * وهذا الملفُّ يحرس ما في المستودع من أن ينحرف بعدها:
 *
 * ① `v17_33b`: دالّةُ الحارس بصلاحيّة المنادي (ولو صارت بصلاحيّة المالك لم تمنع أحداً — درس v14.93) · تأذن
 *    للخادم وحده · ترفض برمزها ونصّها · مشغّلان (إدراجٌ وتحديث) على الأعمدة الثلاثة كلِّها · وتقيس الثغرةَ
 *    والطريقين الشرعيَّين قبل الحارس وبعده، وكلُّ تجربةٍ تُلغى.
 * ② العقدُ بين الملفّات: الحارسُ يأذن لدور الخدمة لأن `telegram-auth` تكتب به — والموقعُ لا يكتب هذه الأعمدة
 *    في أيّ موضع (كتابةٌ تُضاف غداً في `src` تُرفض عند كلّ مستخدم، فيقولها هذا الفحصُ قبل النشر).
 * ③ `v17_33c`: تمسّ مسارَ بحث الدالّة وحده، وحين يُقاس العيبُ بعينه · تُعيد القياسَ بعده · وتقارن ما لم يُقصد
 *    تغييرُه بما كان قبله (لا بحالٍ مفترَضة) · وما لم يُصلَح لا يُمسّ.
 * 🔨 كسرات: كلُّ حارسٍ يُنزع وحده من نسخةٍ في الذاكرة فيسقط فحصُه هو ويبقى غيرُه.
 */
process.exitCode = 1;

const fs = require('fs');
const path = require('path');
const { walk } = require('./lib/walk');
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
    if (!done) { console.error('❌ test-chat-identity-guard: لم يكتمل'); process.exit(1); }
});
const breakOf = makeBreakOf(check);
const count = (text, re) => (text.match(re) || []).length;

const COLUMNS = ['telegram_id', 'telegram_chat_id', 'whatsapp_chat_id'];
const GUARD_MSG = 'forbidden: chat identity is server-managed';

// ── ① هجرةُ الحارس ──────────────────────────────────────────────────────────
function guardCases(sql) {
    const out = { ...migrationBasics(sql) };
    const code = sqlCode(sql);

    // تعريفُ دالّة الحارس: ترويستُه (من CREATE إلى `AS $fn$`) ثمّ جسمُه
    const at = code.indexOf('CREATE OR REPLACE FUNCTION public.taki_guard_chat_identity()');
    const open = at < 0 ? -1 : code.indexOf('$fn$', at);
    const close = open < 0 ? -1 : code.indexOf('$fn$', open + 4);
    const head = open < 0 ? '' : code.slice(at, open);
    const body = close < 0 ? '' : code.slice(open + 4, close);

    out.invoker = !!head && !/SECURITY\s+DEFINER/i.test(head)
        && /WHERE p\.oid = 'public\.taki_guard_chat_identity\(\)'::regprocedure AND NOT p\.prosecdef;\s+IF v_n <> 1 THEN\s+RAISE EXCEPTION/.test(code);
    out.pinnedPath = /SET search_path TO 'public', 'pg_temp'/.test(head);
    out.trustedCallers = /IF current_user IN \('postgres', 'service_role', 'supabase_admin'\) THEN\s+RETURN NEW;\s+END IF;/.test(body)
        && !/taki_is_system_caller/.test(body);
    out.refusesByCode = new RegExp(`RAISE EXCEPTION '${GUARD_MSG}'\\s+USING ERRCODE = '42501';`).test(body);

    out.updateTrigger = /CREATE TRIGGER tr_ag_guard_chat_identity\s+BEFORE UPDATE ON public\.users\s+FOR EACH ROW WHEN \(NEW\.telegram_id IS DISTINCT FROM OLD\.telegram_id\s+OR NEW\.telegram_chat_id IS DISTINCT FROM OLD\.telegram_chat_id\s+OR NEW\.whatsapp_chat_id IS DISTINCT FROM OLD\.whatsapp_chat_id\)\s+EXECUTE FUNCTION public\.taki_guard_chat_identity\(\);/.test(code);
    out.insertTrigger = /CREATE TRIGGER tr_ag_guard_chat_identity_ins\s+BEFORE INSERT ON public\.users\s+FOR EACH ROW WHEN \(NEW\.telegram_id IS NOT NULL OR NEW\.telegram_chat_id IS NOT NULL\s+OR NEW\.whatsapp_chat_id IS NOT NULL\)\s+EXECUTE FUNCTION public\.taki_guard_chat_identity\(\);/.test(code);
    out.triggersVerified = /AND t\.tgname IN \('tr_ag_guard_chat_identity', 'tr_ag_guard_chat_identity_ins'\)\s+AND t\.tgqual IS NOT NULL;\s+IF v_n <> 2 THEN\s+RAISE EXCEPTION/.test(code);

    out.revoked = /REVOKE ALL ON FUNCTION public\.taki_guard_chat_identity\(\) FROM PUBLIC;/.test(code)
        && /REVOKE ALL ON FUNCTION public\.taki_guard_chat_identity\(\) FROM anon, authenticated;/.test(code)
        && /IF has_function_privilege\('anon', 'public\.taki_guard_chat_identity\(\)', 'EXECUTE'\)\s+OR has_function_privilege\('authenticated', 'public\.taki_guard_chat_identity\(\)', 'EXECUTE'\) THEN\s+RAISE EXCEPTION/.test(code);

    // الثغرةُ تُقاس قبل الحارس وبعده بالدالّة نفسِها، وبعده يجب أن تُرفض الأربع
    const firstProbe = code.indexOf('v_hole := pg_temp.v1733b_hole();');
    const secondProbe = firstProbe < 0 ? -1 : code.indexOf('v_hole := pg_temp.v1733b_hole();', firstProbe + 1);
    out.measuredBeforeAndAfter = firstProbe > 0 && at > firstProbe && secondProbe > at
        && /IF v_hole <> 'refused:4 passed:0' THEN\s+RAISE EXCEPTION/.test(code.slice(secondProbe));
    // والرفضُ يُحسب للحارس وحده: رفضٌ بنصٍّ آخر يُسقط الهجرة ولا يُعدّ نجاحاً
    out.refusalIsGuardOnly = new RegExp(`WHEN insufficient_privilege THEN\\s+GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;\\s+IF v_msg = '${GUARD_MSG}' THEN\\s+v_refused := v_refused \\+ 1;\\s+ELSE\\s+RAISE EXCEPTION`).test(code);
    // والتجربةُ التي لم تبلغ الصفَّ لا يُبنى عليها حكم
    out.zeroRowsRefused = /ELSIF v_msg = 'TAKI_PROBE_DONE:0' THEN\s+RAISE EXCEPTION/.test(code);
    // والطريقان الشرعيّان: ما كان يعمل قبل الحارس يجب أن يبقى يعمل
    out.legitCompared = /IF v_b\.service_before = 'ok' AND v_l\.service <> 'ok' THEN\s+RAISE EXCEPTION/.test(code)
        && /IF v_b\.definer_before = 'ok' AND v_l\.definer <> 'ok' THEN\s+RAISE EXCEPTION/.test(code);
    // كلُّ تجربةٍ تبدّل الدور تُختم باستثناءٍ فتُلغى: لا يبقى منها صفٌّ ولا دور
    const roles = count(code, /SET LOCAL ROLE (?:authenticated|service_role|anon);/g);
    out.probesRollBack = roles === 3 && count(code, /RAISE EXCEPTION 'TAKI_PROBE_DONE:%'/g) === roles;
    // وكلُّ دالّةٍ تكتب الأعمدةَ الثلاثة تعمل بصلاحيّة مالكٍ يأذن له الحارس — وإلّا كسرها
    out.writersTrusted = /FILTER \(WHERE NOT \(p\.prosecdef AND r\.rolname IN \('postgres', 'supabase_admin'\)\)\)/.test(code)
        && /IF v_bad IS NOT NULL THEN\s+RAISE EXCEPTION/.test(code);
    return out;
}
const GUARD_CHECKS = [
    ['stopFirst', 'أوّلُ سطرٍ `\\set ON_ERROR_STOP on`'],
    ['labGuard', 'ترفض التنفيذ على المختبر'],
    ['oneTransaction', 'معاملةٌ واحدةٌ تنتهي بـCOMMIT'],
    ['invoker', 'دالّةُ الحارس بصلاحيّة المنادي، وتتحقّق الهجرةُ من ذلك بعد إنشائها'],
    ['pinnedPath', 'ومسارُ بحثها مثبَّت'],
    ['trustedCallers', 'وتأذن للخادم وحده: مالكُ القاعدة · دورُ الخدمة (بـcurrent_user)'],
    ['refusesByCode', 'وترفض برمز 42501 ونصٍّ ثابت'],
    ['updateTrigger', 'مشغّلُ التحديث على تغيّر أيٍّ من الأعمدة الثلاثة'],
    ['insertTrigger', 'ومشغّلُ الإدراج على حضور أيٍّ منها'],
    ['triggersVerified', 'والمشغّلان يُتحقَّق أنهما قائمان مفعَّلان بشرطهما'],
    ['revoked', 'ودالّةُ الحارس لا يناديها الزائرُ ولا المسجَّل'],
    ['measuredBeforeAndAfter', 'الثغرةُ تُقاس قبل الحارس وبعده، وبعده تُرفض الأربع'],
    ['refusalIsGuardOnly', 'ورفضٌ بغير نصّ الحارس لا يُعدّ نجاحاً'],
    ['zeroRowsRefused', 'وتجربةٌ لم تبلغ الصفَّ لا يُبنى عليها حكم'],
    ['legitCompared', 'وطريقا الخادم (دورُ الخدمة · دالّةُ الربط) يُجرَّبان قبله وبعده'],
    ['probesRollBack', 'وكلُّ تجربةٍ تبدّل الدور تُختم باستثناءٍ فتُلغى'],
    ['writersTrusted', 'وكلُّ دالّةٍ تكتب الأعمدةَ يُتحقَّق أن الحارس يأذن لمالكها'],
];

// ── ② العقدُ بين الملفّات ────────────────────────────────────────────────────
/** نصُّ ملفّ TypeScript بلا تعليقاته (التعليقُ يبدأ في أوّل سطرٍ أو بعد `{` — `image/*` ليس تعليقاً، v16.30). */
const tsCode = (text) => text
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/.*$/gm, '');

function contractCases({ guardSql, linkSql, tgFn, files }) {
    const out = {};
    const fn = tsCode(tgFn);
    // دالّةُ الحافة تكتب الأعمدةَ بعميل دور الخدمة — وهو ما يأذن له الحارس
    const serviceClient = /const SERVICE_ROLE = Deno\.env\.get\("SUPABASE_SERVICE_ROLE_KEY"\)!;\s+const admin = createClient\(SUPABASE_URL, SERVICE_ROLE,/.test(fn);
    const writes = count(fn, /admin\s*\.from\("users"\)\s*\.(?:update|upsert)\(\{[^}]*\btelegram_id:/g)
        + count(fn, /\.update\(\{ telegram_id: telegramId,/g);
    out.edgeWritesAsService = serviceClient && writes >= 3
        && /IF current_user IN \([^)]*'service_role'[^)]*\) THEN/.test(sqlCode(guardSql));
    // ولا كتابةَ لهذه الأعمدة بعميلٍ آخر في الدالّة (عميلُ المنادي يُرفض بعد الحارس)
    out.edgeNoCallerWrites = !/\b(?!admin\b)[A-Za-z_$][\w$]*\s*\.from\("users"\)\s*\.(?:update|upsert|insert)\(\{[^}]*\b(?:telegram_id|telegram_chat_id|whatsapp_chat_id):/.test(fn);
    // والموقعُ لا يذكر الأعمدةَ الثلاثة في كوده إطلاقاً
    const offenders = files.filter(([, text]) => new RegExp(`\\b(?:${COLUMNS.join('|')})\\b`).test(tsCode(text))).map(([rel]) => rel);
    out.siteNeverWrites = offenders.length === 0;
    out.offenders = offenders;
    // وزرّا الربط يناديان الدالّةَ التي تعالجها الهجرةُ الثالثة باسمها
    const callers = files.filter(([rel]) => /(?:Telegram|WhatsApp)LinkButton\.tsx$/.test(rel));
    out.linkCallers = callers.length === 2 && callers.every(([, text]) => /supabase\.rpc\('bot_create_link_token'\)/.test(tsCode(text)))
        && /to_regprocedure\('public\.bot_create_link_token\(\)'\)/.test(sqlCode(linkSql));
    return out;
}
const CONTRACT_CHECKS = [
    ['edgeWritesAsService', 'دالّةُ telegram-auth تكتب هويّةَ المحادثة بعميل دور الخدمة، والحارسُ يأذن له'],
    ['edgeNoCallerWrites', 'ولا تكتبها بعميلٍ آخر'],
    ['siteNeverWrites', 'والموقعُ لا يذكر الأعمدةَ الثلاثة في كوده (كتابتُها من المتصفّح تُرفض)'],
    ['linkCallers', 'وزرّا الربط يناديان bot_create_link_token — وهي ما تعالجه الهجرةُ الثالثة'],
];

// ── ③ هجرةُ رمز الربط ────────────────────────────────────────────────────────
function linkCases(sql) {
    const out = { ...migrationBasics(sql) };
    const code = sqlCode(sql);
    const FN = 'public\\.bot_create_link_token';
    out.pathOnly = count(code, new RegExp(`ALTER FUNCTION ${FN}\\(\\)`, 'g')) === 1
        && new RegExp(`ALTER FUNCTION ${FN}\\(\\) SET search_path TO 'public', 'extensions', 'pg_temp';`).test(code)
        && !new RegExp(`(?:CREATE|DROP|GRANT|REVOKE)[^;]*${FN}`).test(code);
    out.onlyOnMeasuredDefect = new RegExp(`ELSIF v_before = 'failed: function gen_random_bytes\\(integer\\) does not exist'\\s+AND to_regprocedure\\('extensions\\.gen_random_bytes\\(integer\\)'\\) IS NOT NULL THEN\\s+ALTER FUNCTION ${FN}\\(\\)`).test(code);
    out.remeasured = /v_after := pg_temp\.v1733c_probe\(\);\s+IF v_after <> 'ok' THEN\s+RAISE EXCEPTION/.test(code);
    out.restCompared = /SELECT md5\(p\.prosrc\) = v_md5_before\s+AND p\.prosecdef = v_def_before\s+AND p\.proowner = v_own_before\s+AND COALESCE\(p\.proacl::text, '\(افتراضي\)'\) = v_acl_before\s+AND p\.proconfig @> ARRAY\['search_path=public, extensions, pg_temp'\]\s+INTO v_ok/.test(code)
        && /IF v_ok IS NOT TRUE THEN\s+RAISE EXCEPTION/.test(code)
        && /md5\(p\.prosrc\), COALESCE\(p\.proacl::text, '\(افتراضي\)'\), p\.prosecdef, p\.proowner\s+INTO v_path_before, v_md5_before, v_acl_before, v_def_before, v_own_before/.test(code);
    // المنحُ يُقارَن بما كان، لا بحالٍ مفترَضة: الدالّةُ يناديها الزائرُ أيضاً وتردّه هي
    out.noAssumedGrants = !/has_function_privilege\(/.test(code);
    out.untouchedStays = /IF v_action <> 'fixed' AND v_path_after IS DISTINCT FROM v_path_before THEN\s+RAISE EXCEPTION/.test(code);
    // القياسُ كما يناديها الموقع، وفي معاملةٍ فرعيّةٍ تُختم باستثناءٍ دائماً
    out.probeAsSite = /SET LOCAL ROLE authenticated;\s+PERFORM set_config\('request\.jwt\.claim\.sub', v_id, true\);/.test(code);
    out.probeRollsBack = new RegExp(`v_tok := ${FN}\\(\\);\\s+RAISE EXCEPTION 'TAKI_PROBE_DONE:%'`).test(code)
        && count(code, /SET LOCAL ROLE /g) === 1;
    // وما لا تعالجه يُقال ⚠️ ولا يُسقط ما بعدها
    out.warnsNotFails = /CASE \(SELECT action FROM _v1733c\) WHEN 'untouched' THEN '⚠️' ELSE '✅' END/.test(code)
        && /CASE \(SELECT probe_after FROM _v1733c\) WHEN 'ok' THEN '✅' ELSE '⚠️' END/.test(code);
    return out;
}
const LINK_CHECKS = [
    ['stopFirst', 'أوّلُ سطرٍ `\\set ON_ERROR_STOP on`'],
    ['labGuard', 'ترفض التنفيذ على المختبر'],
    ['oneTransaction', 'معاملةٌ واحدةٌ تنتهي بـCOMMIT'],
    ['pathOnly', 'تمسّ مسارَ بحث الدالّة وحده (لا إعادةَ تعريفٍ ولا حذفَ ولا منح)'],
    ['onlyOnMeasuredDefect', 'وحين يُقاس العيبُ بعينه و`extensions.gen_random_bytes` قائمة'],
    ['remeasured', 'وتُعيد القياسَ بعد التعديل، وترفض إن لم يُصدَر الرمز'],
    ['restCompared', 'وتقارن الجسمَ وصلاحيّةَ المالك والمالكَ والمنحَ بما كانت قبله'],
    ['noAssumedGrants', 'ولا تفترض حالَ المنح (درسُ أوّل تمرين)'],
    ['untouchedStays', 'وما لم يُصلَح لا يتغيّر مسارُه'],
    ['probeAsSite', 'القياسُ بدور المسجَّل ومطالبتِه، كما يناديها الموقع'],
    ['probeRollsBack', 'وفي معاملةٍ فرعيّةٍ تُختم باستثناءٍ دائماً (لا يبقى رمز)'],
    ['warnsNotFails', 'وما لا تعالجه يُقال ⚠️ في جدول النتيجة'],
];

const report = (title, list, got) => {
    console.log(title);
    for (const [k, name] of list) {
        check(name, got[k] === true, k === 'siteNeverWrites' ? `ملفّات: ${(got.offenders || []).join(' · ')}` : `القيمة: ${JSON.stringify(got[k])}`);
    }
};

(async () => {
    const guardSql = read('supabase/migrations/v17_33b_chat_identity_guard.sql');
    const linkSql = read('supabase/migrations/v17_33c_link_token_search_path.sql');
    const tgFn = read('supabase/functions/telegram-auth/index.ts');
    const files = walk(ROOT, ['src'], /\.(ts|tsx)$/).filter((rel) => !rel.endsWith('.d.ts')).map((rel) => [rel, read(rel)]);
    const contract = (over = {}) => contractCases({ guardSql, linkSql, tgFn, files, ...over });

    check('ملفّاتُ الموقع قُرئت (المسحُ ليس فارغاً)', files.length > 200, `عدد: ${files.length}`);
    report('① حارسُ هويّة المحادثة (v17_33b)', GUARD_CHECKS, guardCases(guardSql));
    report('② العقدُ بين الملفّات', CONTRACT_CHECKS, contract());
    report('③ رمزُ الربط (v17_33c)', LINK_CHECKS, linkCases(linkSql));

    console.log('🔨 كسرات');
    const breaks = [
        // ① الحارس
        breakOf('الحارسُ بصلاحيّة المالك ⇒ يسقط ①', guardSql,
            "LANGUAGE plpgsql\nSET search_path TO 'public', 'pg_temp'\nAS $fn$", "LANGUAGE plpgsql\nSECURITY DEFINER\nSET search_path TO 'public', 'pg_temp'\nAS $fn$",
            guardCases, ['invoker'], ['trustedCallers', 'updateTrigger']),
        breakOf('التحقّقُ من صلاحيّة المنادي منزوع ⇒ يسقط ①', guardSql,
            "'public.taki_guard_chat_identity()'::regprocedure AND NOT p.prosecdef;", "'public.taki_guard_chat_identity()'::regprocedure;",
            guardCases, ['invoker'], ['refusesByCode']),
        breakOf('الحارسُ يأذن للمسجَّل ⇒ يسقط ①', guardSql,
            "IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN", "IF current_user IN ('postgres', 'service_role', 'supabase_admin', 'authenticated') THEN",
            guardCases, ['trustedCallers'], ['invoker', 'refusesByCode']),
        breakOf('الحارسُ يسأل taki_is_system_caller ⇒ يسقط ①', guardSql,
            "IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN", 'IF public.taki_is_system_caller() THEN',
            guardCases, ['trustedCallers'], ['invoker']),
        breakOf('رمزُ الرفض غيرُ 42501 ⇒ يسقط ①', guardSql,
            "USING ERRCODE = '42501';", "USING ERRCODE = 'P0001';",
            guardCases, ['refusesByCode'], ['trustedCallers', 'refusalIsGuardOnly']),
        breakOf('مشغّلُ التحديث بلا رقم واتساب ⇒ يسقط ①', guardSql,
            "\n                       OR NEW.whatsapp_chat_id IS DISTINCT FROM OLD.whatsapp_chat_id)", ')',
            guardCases, ['updateTrigger'], ['insertTrigger', 'triggersVerified']),
        breakOf('مشغّلُ التحديث على ورود العمود لا تغيّره ⇒ يسقط ①', guardSql,
            'BEFORE UPDATE ON public.users', 'BEFORE UPDATE OF telegram_id, telegram_chat_id, whatsapp_chat_id ON public.users',
            guardCases, ['updateTrigger'], ['insertTrigger']),
        breakOf('بلا مشغّل الإدراج ⇒ يسقط ①', guardSql,
            'CREATE TRIGGER tr_ag_guard_chat_identity_ins\n    BEFORE INSERT ON public.users', 'CREATE TRIGGER tr_ag_guard_chat_identity_ins\n    BEFORE INSERT ON public.user_drafts',
            guardCases, ['insertTrigger'], ['updateTrigger']),
        breakOf('بلا سحب منح دالّة الحارس ⇒ يسقط ①', guardSql,
            'REVOKE ALL ON FUNCTION public.taki_guard_chat_identity() FROM anon, authenticated;', '',
            guardCases, ['revoked'], ['invoker', 'updateTrigger']),
        breakOf('الثغرةُ تُقاس بعد الحارس وحده ⇒ يسقط ①', guardSql,
            "    v_hole := pg_temp.v1733b_hole();\n    -- «تمرّ الأربع»", "    v_hole := 'refused:0 passed:4';\n    -- «تمرّ الأربع»",
            guardCases, ['measuredBeforeAndAfter'], ['legitCompared']),
        breakOf('بعد الحارس يُقبل أيُّ قياس ⇒ يسقط ①', guardSql,
            "IF v_hole <> 'refused:4 passed:0' THEN", 'IF false THEN',
            guardCases, ['measuredBeforeAndAfter'], ['refusalIsGuardOnly']),
        breakOf('أيُّ رفضٍ يُعدّ نجاحاً ⇒ يسقط ①', guardSql,
            `IF v_msg = '${GUARD_MSG}' THEN\n                    v_refused := v_refused + 1;`, 'IF true THEN\n                    v_refused := v_refused + 1;',
            guardCases, ['refusalIsGuardOnly'], ['measuredBeforeAndAfter']),
        breakOf('تجربةٌ بصفر صفوفٍ تُعدّ مرفوضة ⇒ يسقط ①', guardSql,
            "ELSIF v_msg = 'TAKI_PROBE_DONE:0' THEN\n                    RAISE EXCEPTION", "ELSIF v_msg = 'TAKI_PROBE_DONE:0' THEN\n                    v_refused := v_refused + 1; --",
            guardCases, ['zeroRowsRefused'], ['refusalIsGuardOnly']),
        breakOf('كسرُ دور الخدمة لا يُسقط الهجرة ⇒ يسقط ①', guardSql,
            "IF v_b.service_before = 'ok' AND v_l.service <> 'ok' THEN", 'IF false THEN',
            guardCases, ['legitCompared'], ['measuredBeforeAndAfter']),
        breakOf('تجربةٌ لا تُلغى ⇒ يسقط ①', guardSql,
            "            RAISE EXCEPTION 'TAKI_PROBE_DONE:%', v_rows USING ERRCODE = 'P0001';\n        EXCEPTION\n            WHEN OTHERS THEN", "        EXCEPTION\n            WHEN OTHERS THEN",
            guardCases, ['probesRollBack'], ['legitCompared']),
        breakOf('كاتبٌ بصلاحيّة المنادي يُقبل ⇒ يسقط ①', guardSql,
            'IF v_bad IS NOT NULL THEN', 'IF false THEN',
            guardCases, ['writersTrusted'], ['measuredBeforeAndAfter']),
        // ② العقد
        breakOf('الحارسُ لا يأذن لدور الخدمة ⇒ يسقط ②', guardSql,
            "IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN", "IF current_user IN ('postgres', 'supabase_admin') THEN",
            (x) => contract({ guardSql: x }), ['edgeWritesAsService'], ['siteNeverWrites', 'linkCallers']),
        breakOf('دالّةُ الحافة تكتب بعميل المنادي ⇒ يسقط ②', tgFn,
            '.update({ telegram_id: telegramId, telegram_chat_id: telegramId, notify_via_telegram: true })', '.update({ notify_via_telegram: true }); await userClient.from("users").update({ telegram_id: telegramId })',
            (x) => contract({ tgFn: x }), ['edgeNoCallerWrites'], ['siteNeverWrites']),
        async () => {
            // الموقعُ يكتب العمود ⇒ يسقط · وتعليقٌ يذكره وحده ⇒ لا يسقط (الحارسُ لا يتّهم تعليقاً)
            const wrote = contract({ files: [...files, ['src/x/Fake.ts', "export const f = (s) => s.from('users').update({ telegram_id: 1 });\n"]] });
            const commented = contract({ files: [...files, ['src/x/Fake.ts', '// telegram_id يكتبه الخادمُ وحده\n/* whatsapp_chat_id كذلك */\nexport const ok = 1;\n']] });
            check('🔨 الموقعُ يكتب العمود ⇒ يسقط ② (ويُسمّى الملفّ)', wrote.siteNeverWrites === false && wrote.offenders.join() === 'src/x/Fake.ts' && wrote.linkCallers === true,
                `wrote=${wrote.siteNeverWrites} offenders=${wrote.offenders}`);
            check('🔨 وتعليقٌ يذكر العمود ⇒ لا يسقط', commented.siteNeverWrites === true, `offenders=${commented.offenders}`);
        },
        async () => {
            const tg = files.find(([rel]) => rel.endsWith('TelegramLinkButton.tsx'));
            if (!tg || !tg[1].includes("supabase.rpc('bot_create_link_token')")) { check('🔨 زرُّ الربط ينادي دالّةً أخرى ⇒ يسقط ②', false, 'مرساةُ الكسرة غيرُ موجودة'); return; }
            const swapped = files.map(([rel, text]) => (rel === tg[0] ? [rel, text.replace("supabase.rpc('bot_create_link_token')", "supabase.rpc('bot_new_link_token')")] : [rel, text]));
            const got = contract({ files: swapped });
            check('🔨 زرُّ الربط ينادي دالّةً أخرى ⇒ يسقط ②', got.linkCallers === false && got.siteNeverWrites === true, `linkCallers=${got.linkCallers}`);
        },
        // ③ رمزُ الربط
        breakOf('إعادةُ تعريف الدالّة بدل مسارها ⇒ يسقط ③', linkSql,
            "        ALTER FUNCTION public.bot_create_link_token() SET search_path TO 'public', 'extensions', 'pg_temp';",
            "        ALTER FUNCTION public.bot_create_link_token() SET search_path TO 'public', 'extensions', 'pg_temp';\n        GRANT EXECUTE ON FUNCTION public.bot_create_link_token() TO anon;",
            linkCases, ['pathOnly'], ['onlyOnMeasuredDefect', 'remeasured']),
        breakOf('المسارُ بلا pg_temp ⇒ يسقط ③', linkSql,
            "SET search_path TO 'public', 'extensions', 'pg_temp';", "SET search_path TO 'public', 'extensions';",
            linkCases, ['pathOnly'], ['remeasured', 'untouchedStays']),
        breakOf('تعديلٌ عند أيّ فشل ⇒ يسقط ③', linkSql,
            "    ELSIF v_before = 'failed: function gen_random_bytes(integer) does not exist'\n          AND to_regprocedure('extensions.gen_random_bytes(integer)') IS NOT NULL THEN", "    ELSIF v_before <> 'no_row' THEN",
            linkCases, ['onlyOnMeasuredDefect'], ['pathOnly', 'remeasured']),
        breakOf('بلا إعادة القياس ⇒ يسقط ③', linkSql,
            "IF v_after <> 'ok' THEN", 'IF false THEN',
            linkCases, ['remeasured'], ['pathOnly', 'restCompared']),
        breakOf('المنحُ لا يُقارَن ⇒ يسقط ③', linkSql,
            "\n               AND COALESCE(p.proacl::text, '(افتراضي)') = v_acl_before", '',
            linkCases, ['restCompared'], ['remeasured', 'noAssumedGrants']),
        breakOf('المالكُ لا يُقارَن ⇒ يسقط ③', linkSql,
            '\n               AND p.proowner = v_own_before', '',
            linkCases, ['restCompared'], ['remeasured']),
        breakOf('المقارنةُ لا تُسقط ⇒ يسقط ③', linkSql,
            'IF v_ok IS NOT TRUE THEN', 'IF false THEN',
            linkCases, ['restCompared'], ['remeasured', 'untouchedStays']),
        breakOf('افتراضُ أن الزائر لا ينادي ⇒ يسقط ③', linkSql,
            "               AND p.proconfig @> ARRAY['search_path=public, extensions, pg_temp']", "               AND p.proconfig @> ARRAY['search_path=public, extensions, pg_temp']\n               AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')",
            linkCases, ['noAssumedGrants', 'restCompared'], ['remeasured']),
        breakOf('فرعُ «لا تُمسّ» بلا تحقّق ⇒ يسقط ③', linkSql,
            "IF v_action <> 'fixed' AND v_path_after IS DISTINCT FROM v_path_before THEN", 'IF false THEN',
            linkCases, ['untouchedStays'], ['restCompared']),
        breakOf('القياسُ بدور المالك ⇒ يسقط ③', linkSql,
            '        SET LOCAL ROLE authenticated;\n', '',
            linkCases, ['probeAsSite', 'probeRollsBack'], ['remeasured']),
        breakOf('القياسُ لا يُلغى ⇒ يسقط ③', linkSql,
            "        RAISE EXCEPTION 'TAKI_PROBE_DONE:%', (v_tok IS NOT NULL AND length(v_tok) >= 12) USING ERRCODE = 'P0001';", "        RETURN 'ok';",
            linkCases, ['probeRollsBack'], ['probeAsSite', 'remeasured']),
        breakOf('ما لا تعالجه يُقال ✅ ⇒ يسقط ③', linkSql,
            "CASE (SELECT action FROM _v1733c) WHEN 'untouched' THEN '⚠️' ELSE '✅' END", "'✅'",
            linkCases, ['warnsNotFails'], ['untouchedStays']),
    ];
    for (const b of breaks) await b();

    done = true;
    console.log(`\n${failed ? '❌' : '✅'} test-chat-identity-guard: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed ? 1 : 0;
})().catch((e) => { done = true; console.error('❌ test-chat-identity-guard: ' + (e && e.stack || e)); process.exitCode = 1; });
