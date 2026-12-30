\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════
-- v17.58 — قبل إعادة هجرات v17.57 ضمن هذا الإصدار: يُرفع الوسم
-- ═══════════════════════════════════════════════════════════════════════════
-- `v17_58_open_holds.sql` تُنهي عملَها بوسمٍ في `taki_internal.minutes_text`، فيتوقّف أمرُ v17.57 القديمُ إن شُغّل وحدَه بعدها
-- ولا يُرجع دوالَّ المهلة إلى نصّها السابق. وإعادةُ هذا الإصدار تمرّ بهجرة v17.57 ثمّ بهجرته: يُرفع الوسمُ هنا ويعود هناك.
-- خادمٌ لم تُشغَّل عليه v17.58 لا وسمَ فيه، فلا أثرَ لهذه. ولا صفَّ بيانات يتغيّر.
-- ═══════════════════════════════════════════════════════════════════════════

-- ⓪ حارسُ المختبر — هجرةُ إنتاج
DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
  END IF;
END
$guard$;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL client_min_messages = warning;

CREATE TEMP TABLE v1758_mark (was boolean NOT NULL) ON COMMIT DROP;
DO $open$
DECLARE v text := pg_get_functiondef(to_regprocedure('taki_internal.minutes_text(integer,text)'));
BEGIN
  INSERT INTO v1758_mark VALUES (COALESCE(position('-- v17.58:' IN v) > 0, false));
  IF v IS NOT NULL AND position('-- v17.58:' IN v) > 0 THEN
    EXECUTE regexp_replace(v, E'\\n *-- v17\\.58:[^\\n]*', '');
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc WHERE oid = to_regprocedure('taki_internal.minutes_text(integer,text)') AND prosrc LIKE '%-- v17.58:%') THEN
    RAISE EXCEPTION '🔴 v17.58: بقي الوسم — لم يُغيَّر شيء';
  END IF;
END
$open$;

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'سبق أن شُغّل هذا الإصدار', (SELECT CASE WHEN was THEN 'نعم — تُعاد هجراتُه كلُّها' ELSE 'لا' END FROM v1758_mark))
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
