#!/usr/bin/env node
'use strict';
/**
 * test-v1741-release.js — هجرةُ «الطلباتُ لا يوقفها متجرٌ موقوف» وأمرُ نشرها على جدة، كما جُرِّبا (v17.41).
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * السلوكُ أُثبت بالتشغيل على PostgreSQL 17.6 بأدوار جدة (progress.md § v17.41): خمسةٌ وثلاثون مشهداً قبلها وبعدها،
 * ونداءاتُ المشتري والتاجر عبر PostgREST حقيقيّ، والأمرُ كاملاً بأداته — مرّتين. وهذا الملفُّ يحرس ما بعد ذلك:
 *
 *  ① شروطُ كلّ هجرة إنتاج، وبصمتُها بصمةُ ما جُرِّب: تعديلٌ بلا تجربةٍ بعده يسقط هنا.
 *  ② أمرُ النشر: كلُّ ما في أمر v17.40 بترتيبه، وبعده هذه الهجرة — فأمرٌ واحدٌ يكفي ناصراً.
 *  ③ الإعفاءُ ضيّق: صفٌّ منشورٌ أصلاً، والمتجرُ نفسُه، والكاتبُ غيرُ صاحبه (مشغّلٌ على جدولٍ آخر أو مهمّةُ خادم).
 *     نقصُ شرطٍ منها يفتح النشرَ لمتجرٍ أُوقف.
 *  ④ وما خرج من حارس النشر دخل باباً آخر: الحجزُ الجديد يُرفض عند بابه، ولا يُعلَن عن متجرٍ موقوف.
 *  ⑤ والمشتري يقرأ سببَ الرفض عن المتجر لا عن حسابه، بلغته.
 *  🔨 وكلُّ فحصٍ يُكسر وحده فيسقط هو.
 */
process.exitCode = 1;

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sqlCode, migrationBasics } = require('./lib/migrationText');
const { makeLoader } = require('./lib/realModules');

const ROOT = path.join(__dirname, '..');
const FILES = {
    sql: 'supabase/migrations/v17_41_orders_never_blocked.sql',
    before: 'supabase/ops/releases/v17.40.release',
    release: 'supabase/ops/releases/v17.41.release',
    said: 'src/utils/serverRefusal.ts',
};
/** بصمةُ ما جُرِّب. تُحدَّث بعد إعادة التجربة — لا قبلها. */
const REHEARSED_SHA256 = '6f4bfbf1f3dbb35de868d6dedf0a22ad3829c1465fb98786d7c2dfe1ff2a063e';

let passed = 0;
let failed = 0;
const check = (name, ok, detail) => {
    if (ok) passed++; else failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const lines = (s) => s.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const flat = (s) => s.replace(/\s+/g, ' ');

/** ما يصير إليه موضعُ الدالّة بعد الهجرة (`v1741_put(اسم، من، إلى)`). */
const putInto = (sql, fn) => {
    const m = new RegExp(`v1741_put\\('${fn}\\(\\)',\\s*\\$from\\$([\\s\\S]*?)\\$from\\$,\\s*\\$to\\$([\\s\\S]*?)\\$to\\$\\)`).exec(sql);
    return m ? { from: flat(m[1]), to: flat(m[2]) } : { from: '', to: '' };
};
const SAME_LIVE_ROW = "IF TG_OP = 'UPDATE' AND OLD.status = 'active' AND OLD.store_id IS NOT DISTINCT FROM NEW.store_id AND ";
const BLOCKED_STORE = 'NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = deals.store_id AND (COALESCE(u.is_suspended, false) OR u.deleted_at IS NOT NULL))';

const cases = (t) => {
    const sql = sqlCode(t.sql);
    const basics = migrationBasics(t.sql);
    const suspended = putInto(sql, 'taki_guard_suspended_publish').to;
    const merchant = putInto(sql, 'taki_guard_deal_merchant').to;
    const claim = putInto(sql, 'tr_guard_deal_price_claim').to;
    const door = flat((/FUNCTION public\.taki_guard_booking_store_open\(\)([\s\S]*?)\$function\$;/.exec(sql) || ['', ''])[1]);
    const refusal = (/RAISE EXCEPTION '([^']+)' USING ERRCODE = 'P0001', HINT = '(P\d{4})'/.exec(door) || []);
    const { bookingRefusalText } = makeLoader({ patched: { [FILES.said]: t.said } })(FILES.said);
    const heard = (ar) => bookingRefusalText({ code: 'P0001', hint: refusal[2], message: refusal[1] }, ar);
    return {
        basics: basics.stopFirst && basics.labGuard && basics.oneTransaction,
        bytes: sha(t.sql) === REHEARSED_SHA256,
        release: lines(t.release).join('\n') === [...lines(t.before), 'sql|v17_41_orders_never_blocked.sql'].join('\n'),
        narrow: suspended.includes(`${SAME_LIVE_ROW}(pg_trigger_depth() > 1 OR public.taki_is_system_caller()) THEN RETURN NEW; END IF;`)
            && merchant.includes(`${SAME_LIVE_ROW}pg_trigger_depth() > 1 THEN RETURN NEW; END IF;`),
        labels: claim.includes("jsonb_path_query_array(COALESCE(NEW.variants, '[]'::jsonb), '$[*].label') IS DISTINCT FROM"),
        door: /BEFORE INSERT ON public\.bookings\s+FOR EACH ROW EXECUTE FUNCTION public\.taki_guard_booking_store_open\(\);/.test(sql)
            && ['PUBLIC', 'anon, authenticated'].every((who) => sql.includes(`REVOKE ALL ON FUNCTION public.taki_guard_booking_store_open() FROM ${who};`))
            && /is_suspended/.test(door) && /deleted_at IS NOT NULL/.test(door) && refusal[2] === 'P0018',
        silent: ['taki_dispatch_coming_soon_window', 'handle_smart_alerts_backfill'].every((f) => putInto(sql, f).to.includes(BLOCKED_STORE)),
        heard: /^⛔ هذا المتجر غيرُ متاحٍ الآن\.$/.test(heard(true)) && heard(false) === '⛔ This store is not available right now.',
    };
};

const NAMES = {
    basics: '① الهجرة: تقف عند أوّل خطأ · حارسُ المختبر · معاملةٌ واحدة',
    bytes: '① والهجرةُ هي ما جُرِّب',
    release: '② أمرُ النشر: كلُّ ما في أمر v17.40 بترتيبه، وبعده هذه الهجرة',
    narrow: '③ يمرّ ما يكتبه غيرُ صاحب العرض في صفٍّ منشورٍ أصلاً — وحده',
    labels: '③ واسمُ النوع يُفحص حين يتغيّر الاسم، لا حين يتغيّر العدد',
    door: '④ الحجزُ عند متجرٍ موقوفٍ أو محذوف يُرفض عند بابه، ولا يُنادى الحارسُ من الموقع',
    silent: '④ ولا تنبيهَ عن عرضٍ لمتجرٍ موقوف',
    heard: '⑤ والمشتري يقرأ أن المتجرَ غيرُ متاح — بلغته، لا أن حسابَه موقوف',
};

const text = {};
for (const [k, rel] of Object.entries(FILES)) text[k] = fs.readFileSync(path.join(ROOT, rel), 'utf8');

console.log('\nالطلباتُ لا يوقفها متجرٌ موقوف — ما يُشغَّل على جدة');
const now = cases(text);
for (const k of Object.keys(now)) check(NAMES[k] || k, now[k] === true);
check('وكلُّ فحصٍ له اسمُه', Object.keys(now).join(' ') === Object.keys(NAMES).join(' '));

/** كسرةٌ في نسخةٍ بالذاكرة: المرساةُ فريدة، ويسقط ما سُمّي بعينه لا غيرُه. */
const broken = new Set();
const breakIt = (name, key, from, to, mustFail) => {
    if (text[key].split(from).length !== 2) { check(`🔨 ${name}`, false, `المرساةُ ليست فريدة (${text[key].split(from).length - 1})`); return; }
    const got = cases({ ...text, [key]: text[key].replace(from, () => to) });
    const fell = Object.keys(got).filter((k) => got[k] !== true).sort().join(' ');
    mustFail.forEach((k) => broken.add(k));
    check(`🔨 ${name}`, fell === [...mustFail].sort().join(' '), `سقط: «${fell}» والمقصود: «${mustFail.join(' ')}»`);
};
const LIVE_ROW = "  IF TG_OP = 'UPDATE' AND OLD.status = 'active' AND OLD.store_id IS NOT DISTINCT FROM NEW.store_id\n";
console.log('\n🔨 كسرات');
breakIt('هجرةٌ لا تقف عند أوّل خطأ', 'sql', '\\set ON_ERROR_STOP on\n', '', ['basics', 'bytes']);
breakIt('الإعفاءُ يشمل عرضاً متوقّفاً (يعيد الموقوفُ نشرَه)', 'sql', `${LIVE_ROW}     AND (pg_trigger_depth()`,
    "  IF TG_OP = 'UPDATE' AND OLD.store_id IS NOT DISTINCT FROM NEW.store_id\n     AND (pg_trigger_depth()", ['bytes', 'narrow']);
breakIt('والإعفاءُ يشمل صاحبَ العرض نفسَه', 'sql', '     AND pg_trigger_depth() > 1 THEN RETURN NEW; END IF;', '     AND pg_trigger_depth() > 0 THEN RETURN NEW; END IF;', ['bytes', 'narrow']);
breakIt('اسمُ النوع يُفحص مع كلّ حجزٍ وإلغاء', 'sql', "           OR jsonb_path_query_array(COALESCE(NEW.variants, '[]'::jsonb), '$[*].label')\n", '           OR NEW.variants\n', ['bytes', 'labels']);
breakIt('الحجزُ عند متجرٍ موقوف لا يُسأل عنه', 'sql', '    BEFORE INSERT ON public.bookings\n', '    BEFORE UPDATE ON public.bookings\n', ['bytes', 'door']);
breakIt('والزائرُ ينادي دالّةَ الحارس', 'sql', 'REVOKE ALL ON FUNCTION public.taki_guard_booking_store_open() FROM anon, authenticated;\n', '', ['bytes', 'door']);
breakIt('والرفضُ برمزٍ لا يعرفه الموقع', 'sql', "HINT = 'P0018';\n  END IF;\n  RETURN NEW;", "HINT = 'P0099';\n  END IF;\n  RETURN NEW;", ['bytes', 'door', 'heard']);
breakIt('تنبيهٌ عن عرضٍ لمتجرٍ موقوف', 'sql', '          -- v17.41 — ولا يُقترَح عرضُ متجرٍ موقوفٍ أو محذوف\n          AND NOT EXISTS', '          AND EXISTS', ['bytes', 'silent']);
breakIt('الهجرةُ سقطت من أمر النشر', 'release', 'sql|v17_41_orders_never_blocked.sql\n', '', ['release']);
breakIt('وسقط من الأمر شيءٌ كان في السابق', 'release', 'sql|v17_35b_drop_owner_nid.sql\n', '', ['release']);
breakIt('المشتري يقرأ جملةَ القاعدة كما هي', 'said', '[/\\bP00(?:18|22|35)\\b/,', '[/\\bP00(?:22|35)\\b/,', ['heard']);
check('ولكلّ فحصٍ كسرتُه', Object.keys(NAMES).every((k) => broken.has(k)), Object.keys(NAMES).filter((k) => !broken.has(k)).join(' '));

console.log(`\n${failed ? '❌' : '✅'} الطلباتُ لا يوقفها متجرٌ موقوف: ${passed} نجح · ${failed} فشل`);
process.exitCode = failed ? 1 : 0;
