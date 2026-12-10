-- ═══════════════════════════════════════════════════════════════════════════
-- v16.82 — نوعُ إشعار «complaint» يدخل القيد (عيبٌ كشفه التشغيل)
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 **العيبُ الذي وقعتُ فيه وأنا أقتبس تحذيرَه.** `notifications_type_check`
--    يسمح بتسعة أنواع، و`complaint_reply` و`taki_complaint_escalation` من
--    v16.81 يكتبان نوعاً عاشراً اسمُه `complaint`. والأثرُ ليس إشعاراً ضائعاً
--    وحده: الإدراجُ داخل `complaint_reply` **فيفشل الردُّ كلُّه** — يكتب
--    التاجرُ ردَّه فلا يُحفظ، ولا يرى سبباً مفهوماً.
--
-- 🔴 **ولم يكشفه حارسي البنيويّ** (`check-complaint-merchant.js`): هو يقرأ
--    المصدرَ ولا يُشغّل شيئاً، والقيدُ يعيش في القاعدة. كشفَته تجربةٌ حقيقيّة
--    بهويّتَي تاجرٍ ومشترٍ — وهذا بعينه «الفحصُ النصّيُّ لا يُثبت الحياة».
--
-- ✅ والكاشفُ القائم `taki_audit_notification_types()` (v14.78) سمّى الدالّتين
--    بالاسم فورَ سؤاله. أداةٌ كانت موجودةً ولم أسألها قبل الشحن.
--
-- 🪤 ونوعُ `report` (بلاغاتُ العروض · v16.80) **مسموحٌ أصلاً** — قِيس، فلا
--    يُمسّ. وُسِّع القيدُ بعنصرٍ واحدٍ لا أكثر.
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace')
       = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION 'رُفض التنفيذ: هذا مختبرُ طوكيو.';
    END IF;
END
$guard$;

BEGIN;

-- 🪤 يُعاد بناءُ القيد **من نصّه الحيّ** بإضافة عنصرٍ واحد: كتابتُه من
--    الذاكرة تُسقط نوعاً لا نعلم به فتُصمت مساراتٌ أخرى.
DO $patch$
DECLARE
    v_def text;
    v_new text;
BEGIN
    SELECT pg_get_constraintdef(oid) INTO v_def
    FROM pg_constraint WHERE conname = 'notifications_type_check';

    IF v_def IS NULL THEN
        RAISE EXCEPTION 'قيدُ أنواع الإشعارات غير موجود — يُراجَع يدوياً.';
    END IF;
    IF position('''complaint''' IN v_def) > 0 THEN
        RAISE NOTICE 'القيدُ يقبل complaint سلفاً — يُخطّى.';
        RETURN;
    END IF;
    IF position('''contest''::text' IN v_def) = 0 THEN
        RAISE EXCEPTION 'مرساةُ آخر نوعٍ لم تُوجد في القيد — تغيّر نصُّه.';
    END IF;

    v_new := replace(v_def, '''contest''::text', '''contest''::text, ''complaint''::text');

    EXECUTE 'ALTER TABLE public.notifications DROP CONSTRAINT notifications_type_check';
    EXECUTE 'ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check ' || v_new;
END
$patch$;

-- ═══ والكاشفُ يقرأ القيدَ الحيَّ لا قائمةً مكتوبةً بيد ═══════════════════
-- 🔴 عيبٌ من الدرجة الثانية: `taki_audit_notification_types` وُجدت لتكشف
--    انحرافَ الكود عن القيد — وهي نفسُها تحمل **نسخةً يدويّةً** من الأنواع
--    التسعة. فتوسيعُ القيد يجعلها تصرخ كذباً، وإنذارٌ كاذبٌ يُدرَّب على
--    تجاهله فيصمت يومَ يصدق. تُشتقّ القائمةُ من `pg_get_constraintdef` فلا
--    تنحرف أبداً.
CREATE OR REPLACE FUNCTION public.taki_audit_notification_types()
RETURNS TABLE(fn text, bad_type text)
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH f AS (
    SELECT p.proname::text AS fn, pg_get_functiondef(p.oid) AS def
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prokind IN ('f','p')
  ), ins AS (
    SELECT fn, def FROM f WHERE def ~* 'INSERT INTO (public\.)?notifications'
  ), lit AS (
    SELECT fn,
           (regexp_matches(def,
             $re$'([a-z_]+)'\s*,\s*(?:jsonb_build_object|'\{|COALESCE\s*\(\s*p_meta|p_meta|v_meta)$re$,
             'g'))[1] AS t
      FROM ins
  ), allowed AS (
    -- المصدرُ الحيُّ: القيدُ نفسُه.
    SELECT m[1] AS t
      FROM pg_constraint c,
           LATERAL regexp_matches(pg_get_constraintdef(c.oid), $re$'([a-z_]+)'::text$re$, 'g') m
     WHERE c.conname = 'notifications_type_check'
  )
  SELECT DISTINCT l.fn, l.t
    FROM lit l
   WHERE l.t NOT IN (SELECT t FROM allowed)
     -- مفاتيح jsonb معروفة ليست أنواعاً (سببُ أوّل إنذارٍ كاذب)
     AND l.t NOT IN ('dates','notified','audience','event','barcode','channels')
   ORDER BY 1, 2;
$function$;

COMMIT;

-- ═══ التحقّق: بالتنفيذ — تُكتب إشعاراتٌ حقيقيّةٌ ثمّ تُرجَع ═══════════════
DO $verify$
DECLARE
    v_bad    text[] := ARRAY[]::text[];
    v_drift  text;
    v_seller text; v_buyer text; v_cid uuid; v_n int;
BEGIN
    -- ① القيدُ يقبل النوع
    IF pg_get_constraintdef((SELECT oid FROM pg_constraint WHERE conname='notifications_type_check'))
       NOT LIKE '%''complaint''%' THEN
        v_bad := v_bad || 'القيدُ لا يقبل complaint'::TEXT;
    END IF;

    -- ② والكاشفُ القائم لا يجد انحرافاً بعد اليوم — سؤالُ الأداة قبل الشحن
    SELECT string_agg(t::text, ' · ') INTO v_drift
    FROM public.taki_audit_notification_types() t;
    IF COALESCE(v_drift, '') <> '' THEN
        v_bad := v_bad || ('انحرافٌ باقٍ: ' || v_drift)::TEXT;
    END IF;

    -- ③ 🔴 والردُّ يُجرَّب **بالتنفيذ**: هذا ما كشف العيبَ أوّلاً، فلا يُكتفى
    --    بقراءة القيد. عيّنةٌ تُبنى وتُرجَع كاملةً.
    SELECT id INTO v_seller FROM public.users WHERE user_type='seller' LIMIT 1;
    SELECT id INTO v_buyer  FROM public.users WHERE user_type='buyer'  LIMIT 1;
    IF v_seller IS NULL OR v_buyer IS NULL THEN
        v_bad := v_bad || 'تعذّر بناءُ العيّنة'::TEXT;
    ELSE
        BEGIN
            INSERT INTO public.complaints (user_id, user_role, category, subject, message,
                                           target_id, status, attachments)
            VALUES (v_buyer, 'buyer', 'store_issue', 'تحقّقٌ آليّ', 'نصّ',
                    v_seller, 'open', ARRAY[]::text[])
            RETURNING id INTO v_cid;

            PERFORM set_config('request.jwt.claims',
                json_build_object('sub', v_seller, 'role', 'authenticated')::text, true);
            PERFORM public.complaint_reply(v_cid, 'ردُّ تحقّقٍ آليّ');

            SELECT count(*) INTO v_n FROM public.notifications
             WHERE user_id = v_buyer AND type = 'complaint'
               AND meta_data->>'complaintId' = v_cid::text;
            IF v_n < 1 THEN
                v_bad := v_bad || 'ردُّ التاجر لم يُنتج إشعاراً للمشتري'::TEXT;
            END IF;

            RAISE EXCEPTION 'TAKI_SELFTEST_UNDO' USING ERRCODE = 'P0002';
        EXCEPTION
            WHEN SQLSTATE 'P0002' THEN NULL;
            WHEN OTHERS THEN v_bad := v_bad || ('تجربةُ الردّ انفجرت: ' || SQLERRM)::TEXT;
        END;
    END IF;

    IF EXISTS (SELECT 1 FROM public.complaints WHERE subject = 'تحقّقٌ آليّ') THEN
        v_bad := v_bad || 'عيّنةُ التحقّق لم تُرجَع!'::TEXT;
    END IF;

    IF array_length(v_bad, 1) > 0 THEN
        RAISE EXCEPTION 'فشل التحقّق: %', array_to_string(v_bad, ' · ');
    END IF;
END
$verify$;

SELECT 'الخادم: ' || COALESCE(inet_server_addr()::text, 'محلّي/مقبس') AS "الخادم";
SELECT '✅ نوعُ complaint داخلَ القيد' AS "البند"
UNION ALL SELECT '✅ وصفرُ انحرافٍ في taki_audit_notification_types'
UNION ALL SELECT '✅ وردُّ التاجر يُنتج إشعارَ المشتري فعلاً (مُجرَّبٌ ثمّ أُرجع)';

-- ═══════════════════════════════════════════════════════════════════════════
-- ⑬ «final sale» مصطلحُ تجزئةٍ لا ادّعاءُ خصم (ملحقٌ بنفس الهجرة)
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 قالبُ سياسة المتجر الإنجليزيُّ **الذي نشحنه نحن** يقول «final-sale
--    items» — وحارسُنا كان يرفضه. أي أننا نمنع التاجرَ من قالبنا.
-- 🪤 والنزعُ قبل المطابقة لا استثناءٌ بنظرةٍ خلفيّة: بوستجرس لا يدعمها،
--    والنسختان (القاعدة والواجهة) يجب أن تتطابقا حرفاً.
CREATE OR REPLACE FUNCTION public.taki_has_price_claim(p_text text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_catalog'
AS $fn$
    SELECT CASE
        WHEN COALESCE(btrim(p_text), '') = '' THEN false
        ELSE
            p_text ~ '[0-9٠-٩]\s*[%٪]'
            OR p_text ~ '[%٪]\s*[0-9٠-٩]'
            OR replace(public.taki_norm(p_text), 'final sale', ' ') ~ (
                   '(تخفيض'
                || '|خصم'
                || '|خصوم'
                || '|تنزيلات'
                || '|\mوفر\M'
                || '|\mوفرت\M|\mوفرنا\M'
                || '|توفير(?!\s+(الطاقه|الكهرباء|الماء|المياه|الوقود|البطاريه))'
                || '|بدلا من'
                || '|سعر سابق'
                || '|كان ب\s*[0-9]'
                || '|\mdiscount\M|\msale\M|\moff\M|\msave\M'
                || ')'
               )
    END
$fn$;

DO $v$
DECLARE v_bad text[] := ARRAY[]::text[];
BEGIN
    IF     public.taki_has_price_claim('No refunds on final-sale items') THEN v_bad := v_bad || 'رفض «final sale»'::TEXT; END IF;
    IF     public.taki_has_price_claim('final sale items')               THEN v_bad := v_bad || 'رفض «final sale» بلا شرطة'::TEXT; END IF;
    IF NOT public.taki_has_price_claim('Summer sale now')                THEN v_bad := v_bad || 'لم يمسك «sale» وحدها'::TEXT; END IF;
    IF NOT public.taki_has_price_claim('خصم خاص')                        THEN v_bad := v_bad || 'لم يمسك «خصم»'::TEXT; END IF;
    IF     public.taki_has_price_claim('المنتج متوفر')                   THEN v_bad := v_bad || 'رفض «متوفر»'::TEXT; END IF;
    IF array_length(v_bad,1) > 0 THEN
        RAISE EXCEPTION 'فشل تحقّق الكاشف: %', array_to_string(v_bad, ' · ');
    END IF;
END
$v$;
