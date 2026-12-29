\set ON_ERROR_STOP on
-- ══════════════════════════════════════════════════════════════════════════════
-- v17.51 — ما يُقرأ من صفّ المتجر قائمةٌ مسمّاة، وسؤالُ «هل البريدُ مسجَّل» بمساواةٍ على فهرس
-- ══════════════════════════════════════════════════════════════════════════════
-- ① صفُّ `store_profiles` مقروءٌ لكلّ أحدٍ عمداً (النبذةُ والرقمُ الضريبيّ وإعداداتُ التوصيل)، فما يُقرأ منه تحدّده صلاحيّةُ الأعمدة وحدَها.
--   وهذه تجعلها للحساب المسجَّل ما يراه الزائرُ، وعمودَي منع التوصيل اللذين تعرضهما لوحةُ التاجر. والتاجرُ يقرأ اشتراكَه من دالّته، والإدارةُ من
--   دوالّها، وكلُّها بصلاحيّة المالك فلا يمسّها شيء.
--   🪤 قائمةٌ مسموحةٌ لا ممنوعة: عمودٌ يُضاف لاحقاً لا يُقرأ حتى يُضاف هنا. و`scripts/test-v1751-release.js` يقارنها بما تطلبه الواجهةُ فعلاً.
--   🪤 منحُ الجدول كلِّه يغلب منعَ العمود ⇒ يُسحب منحُ الجدول (ومعه منحُ أعمدته كلِّها) ثمّ تُمنح القائمة.
--   🪤 نسخُ التطبيق قبل v17.45 كانت تقرأ أعمدةَ الاشتراك من هنا مباشرةً ⇒ تُحدَّث قبل أن تُفتح لوحةُ التاجر منها.
-- ② `account_exists` تُسأل عند كلّ تسجيل، وكانت المقارنةُ تمرّ على الحسابات كلِّها. صارت مساواةً على فهرس: بريدٌ كاملٌ بأيّ حالةِ أحرفٍ وبلا مسافات طرفيّة.
-- ══════════════════════════════════════════════════════════════════════════════

-- ⓪ حارسُ المختبر — هجرةُ إنتاج
DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
  END IF;
END
$guard$;

-- النصُّ الحيُّ هو الذي قُرئ وجُرِّب عليه: القديمُ أو ما تكتبه هذه.
DO $base$
DECLARE v text;
BEGIN
  SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure('public.account_exists(text,text)');
  IF v IS NULL OR v NOT IN ('7f48089119886be645e69c926e03e921', 'a80d7509062d416bea2b801275b12394') THEN
    RAISE EXCEPTION '🔴 v17.51: account_exists على هذا الخادم ليست النصَّ المنتظَر (%) — لم يتغيّر شيء.', COALESCE(v, 'غير موجودة');
  END IF;
END
$base$;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL client_min_messages = warning;

REVOKE SELECT ON public.store_profiles FROM PUBLIC, authenticated;
GRANT SELECT (
  store_id, avatar_url, bio, max_branches, is_suspended, vat_number, cr_number, vat_status, delivery_enabled, delivery_payment, delivery_fee, delivery_min_order,
  delivery_eta_min, delivery_note, accepts_cod, refund_policy, store_terms, instant_refund, delivery_blocked_by_admin, delivery_block_reason
) ON public.store_profiles TO authenticated;

CREATE INDEX IF NOT EXISTS idx_users_email_lower ON public.users (lower(email));

CREATE OR REPLACE FUNCTION public.account_exists(p_email text DEFAULT NULL::text, p_phone text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_email_taken boolean := false;
  v_phone_taken boolean := false;
  v_ip          text;
BEGIN
  v_ip := public._taki_client_ip();
  -- v15.79 — بلا شرطٍ (انظر `find_email_by_phone`). ولا دلوَ رقمٍ هنا عن
  -- قصد: `p_phone` تُقرأ **خاماً** (`WHERE phone = p_phone`) فمفتاحٌ على
  -- نصٍّ غيرِ مطبَّعٍ يُنشئ صفَّ عدٍّ لكلّ صيغةِ كتابة — والبديلُ (تطبيعٌ
  -- هنا) يغيّر دلالةَ الفحص. فالحدُّ على العنوان وحده، والبندُ مُسجَّلٌ في
  -- التقرير بوصفه خياراً مؤجَّلاً لا نسياناً.
  PERFORM public.taki_rate_check('acex1m:' || COALESCE(v_ip, 'noip'), 20, 60,
    '⏳ محاولات كثيرة خلال وقت قصير — انتظر دقيقة ثم أعد المحاولة.');
  PERFORM public.taki_rate_check('acex1h:' || COALESCE(v_ip, 'noip'), 200, 3600,
    '⏳ محاولات كثيرة — أعد المحاولة بعد قليل.');

  IF p_email IS NOT NULL AND length(btrim(p_email)) > 0 THEN
    SELECT EXISTS(SELECT 1 FROM public.users WHERE lower(email) = lower(btrim(p_email)) AND deleted_at IS NULL) INTO v_email_taken;
  END IF;
  IF p_phone IS NOT NULL AND length(btrim(p_phone)) > 0 THEN
    SELECT EXISTS(SELECT 1 FROM public.users WHERE phone = p_phone AND deleted_at IS NULL) INTO v_phone_taken;
  END IF;
  RETURN jsonb_build_object('email_taken', v_email_taken, 'phone_taken', v_phone_taken);
END;
$function$;

-- لا تُثبَّت قبل أن تُجرَّب بصلاحيّة الزائر وبصلاحيّة تاجرٍ حقيقيّ. وما كتبته التجربةُ يتراجع معها (T1751).
DO $verify$
DECLARE
  c_only_signed constant text[] := ARRAY['delivery_block_reason', 'delivery_blocked_by_admin'];
  v_more text[]; v_less text[]; v_id text; v_mail text; v_n int;
BEGIN
  SELECT array_agg(a.attname::text ORDER BY a.attname) FILTER (WHERE has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT') AND NOT has_column_privilege('anon', a.attrelid, a.attnum, 'SELECT')),
         array_agg(a.attname::text ORDER BY a.attname) FILTER (WHERE NOT has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT') AND has_column_privilege('anon', a.attrelid, a.attnum, 'SELECT'))
    INTO v_more, v_less
    FROM pg_attribute a WHERE a.attrelid = 'public.store_profiles'::regclass AND a.attnum > 0 AND NOT a.attisdropped;
  IF v_more IS DISTINCT FROM c_only_signed THEN RAISE EXCEPTION '🔴 v17.51: ما يزيد به المسجَّلُ على الزائر هو % لا %', v_more, c_only_signed; END IF;
  IF v_less IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.51: الزائرُ يقرأ ما لا يقرؤه المسجَّل: %', v_less; END IF;

  SELECT u.id, u.email INTO v_id, v_mail FROM public.users u JOIN public.store_profiles p ON p.store_id = u.id
   WHERE u.user_type = 'seller' AND u.deleted_at IS NULL AND u.email LIKE '__%@%' ORDER BY u.created_at, u.id LIMIT 1;
  IF v_id IS NULL THEN RETURN; END IF;

  BEGIN
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
    SET LOCAL ROLE anon;
    IF NOT ((public.account_exists(v_mail, NULL) ->> 'email_taken')::boolean AND (public.account_exists(' ' || upper(v_mail) || ' ', NULL) ->> 'email_taken')::boolean) THEN
      RAISE EXCEPTION '🔴 v17.51: بريدٌ مسجَّلٌ لم يُعرف';
    END IF;
    IF (public.account_exists(left(v_mail, 1) || '%', NULL) ->> 'email_taken')::boolean OR (public.account_exists(overlay(v_mail PLACING '_' FROM 1 FOR 1), NULL) ->> 'email_taken')::boolean THEN
      RAISE EXCEPTION '🔴 v17.51: عُرف بريدٌ ناقص';
    END IF;
    RESET ROLE;

    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_id, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM (SELECT p.max_branches, p.vat_number, p.cr_number, p.vat_status, p.instant_refund, p.delivery_enabled, p.delivery_payment, p.delivery_fee, p.delivery_min_order,
                                          p.delivery_eta_min, p.delivery_note, p.delivery_blocked_by_admin, p.delivery_block_reason FROM public.store_profiles p WHERE p.store_id = v_id) x;
    IF v_n <> 1 THEN RAISE EXCEPTION '🔴 v17.51: التاجرُ لا يقرأ إعداداتِ متجره (%)', v_n; END IF;
    IF public.my_subscription() IS NULL THEN RAISE EXCEPTION '🔴 v17.51: التاجرُ لا يقرأ اشتراكَه'; END IF;
    UPDATE public.store_profiles SET vat_status = vat_status WHERE store_id = v_id;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN RAISE EXCEPTION '🔴 v17.51: التاجرُ لا يحفظ وضعَه الضريبيّ (%)', v_n; END IF;
    BEGIN
      PERFORM p.subscription_amount FROM public.store_profiles p WHERE p.store_id = v_id;
      RAISE EXCEPTION '🔴 v17.51: عمودٌ خارجَ القائمة قُرئ';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    RAISE EXCEPTION 'نجحت التجربة' USING ERRCODE = 'T1751';
  EXCEPTION WHEN SQLSTATE 'T1751' THEN NULL;
  END;
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'أعمدةُ المتجر التي يقرؤها الزائر', (SELECT count(*)::text FROM pg_attribute a WHERE a.attrelid = 'public.store_profiles'::regclass AND a.attnum > 0 AND NOT a.attisdropped AND has_column_privilege('anon', a.attrelid, a.attnum, 'SELECT'))),
  (2, 'والتي يقرؤها الحسابُ المسجَّل', (SELECT count(*)::text FROM pg_attribute a WHERE a.attrelid = 'public.store_profiles'::regclass AND a.attnum > 0 AND NOT a.attisdropped AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT'))),
  (3, 'سؤالُ البريد بمساواةٍ على فهرس', (SELECT CASE WHEN p.prosrc !~* 'ILIKE' AND to_regclass('public.idx_users_email_lower') IS NOT NULL THEN 'نعم' ELSE 'لا' END FROM pg_proc p WHERE p.oid = 'public.account_exists(text,text)'::regprocedure))
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
