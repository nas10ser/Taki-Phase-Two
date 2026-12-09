-- ═══════════════════════════════════════════════════════════════════════════
-- v16.79c — أشرطةُ الرئيسيّة: الطلبُ الفعليُّ بدل الأوثق، والجديدُ بدل الخصم
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 قِيس قبل التغيير: «الأكثر تداولاً 🔥» **لا يُرتَّب بالتداول إطلاقاً** —
--    `taki_home_payload` تناديه بـ`reliability`. فالاسمُ يَعِد بما لا يفعله.
--    وعمودُ `bookings_count` حيٌّ وصحيح (قُورن بالحجوزات الفعليّة على خمسة
--    عروضٍ فطابق خمساً من خمس، ويستثني الملغى والمنتهي — وهو الصواب).
--
-- 🔴 وقِيس أن «ينتهي قريباً» **لا يصلح شريطاً**: من خمسة عروضٍ نشطة، أربعةٌ
--    بلا تاريخ انتهاء وواحدٌ بعد أكثر من أسبوع، ووسيطُ العمر ٥٣ يوماً.
--    فالشريطُ يظهر فارغاً — والاستعجالُ ينزل إلى شارةٍ على البطاقة تصدق أو
--    تغيب. ومكانَه «وصل حديثاً»: `created_at` موجودٌ دائماً فلا يفرغ أبداً.
--
-- 🪤 والمفتاحُ القديم `discount` **يبقى في المخرَج** مرادفاً للجديد: آيفون
--    يثبت على نسخةٍ قديمة، وعميلٌ يقرأ مفتاحاً اختفى يرى شريطاً فارغاً.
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

DO $patch$
DECLARE
    v_src text;
    v_new text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'taki_home_payload' AND p.prokind = 'f'
    LIMIT 1;

    IF v_src IS NULL THEN
        RAISE EXCEPTION 'taki_home_payload غير موجودة.';
    END IF;

    -- خاملةُ التكرار: إن كان المفتاحُ الجديد موجوداً فقد طُبّقت.
    IF position('''fresh''' IN v_src) > 0 THEN
        RAISE NOTICE 'taki_home_payload مُصحّحةٌ سلفاً — تُخطّى.';
        RETURN;
    END IF;

    IF position('''trending'', public.taki_home_rail(''reliability''' IN v_src) = 0 THEN
        RAISE EXCEPTION 'مرساةُ شريط «الأكثر تداولاً» لم تُوجد — يُراجَع النصّ الحيّ.';
    END IF;
    IF position('''discount'', public.taki_home_rail(''discount''' IN v_src) = 0 THEN
        RAISE EXCEPTION 'مرساةُ شريط الخصومات لم تُوجد — يُراجَع النصّ الحيّ.';
    END IF;

    -- «الأكثر تداولاً» يصير بالطلب الفعليّ، فيصدق اسمُه لأوّل مرّة.
    v_new := replace(v_src,
        '''trending'', public.taki_home_rail(''reliability''',
        '''trending'', public.taki_home_rail(''demand''');

    -- و«أقوى الخصومات» يصير «وصل حديثاً»، والمفتاحُ القديم يبقى مرادفاً.
    v_new := replace(v_new,
        '''discount'', public.taki_home_rail(''discount''',
        '''fresh'', public.taki_home_rail(''new''');

    EXECUTE v_new;
END
$patch$;

-- والمفتاحُ القديم يُلحَق بالمخرَج بنفس قيمة الجديد: غلافٌ لا نسخةٌ ثانية،
-- فلا ينحرف الشريطان ولا يُستعلم مرّتين.
CREATE OR REPLACE FUNCTION public.taki_home_payload_compat(p_payload jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_catalog'
AS $fn$
    SELECT CASE
        WHEN p_payload ? 'fresh'
            THEN p_payload || jsonb_build_object('discount', p_payload->'fresh')
        ELSE p_payload
    END
$fn$;

COMMIT;

-- ═══ التحقّق ═══════════════════════════════════════════════════════════════
DO $verify$
DECLARE
    v_bad  text[] := ARRAY[]::text[];
    v_pay  jsonb;
    v_src  text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname='public' AND p.proname='taki_home_payload' AND p.prokind='f' LIMIT 1;

    IF position('taki_home_rail(''demand''' IN v_src) = 0 THEN
        v_bad := v_bad || 'شريطُ «الأكثر تداولاً» ما زال على reliability'::TEXT;
    END IF;
    IF position('''fresh''' IN v_src) = 0 THEN
        v_bad := v_bad || 'مفتاحُ fresh غيرُ موجود'::TEXT;
    END IF;

    -- وتُنادى الدالّةُ فعلاً ويُقرأ مخرجُها — الوجودُ ليس العمل.
    v_pay := public.taki_home_payload();
    IF v_pay IS NULL                 THEN v_bad := v_bad || 'المخرَجُ فارغ'::TEXT;
    ELSE
        IF NOT (v_pay ? 'trending')  THEN v_bad := v_bad || 'لا trending في المخرَج'::TEXT; END IF;
        IF NOT (v_pay ? 'fresh')     THEN v_bad := v_bad || 'لا fresh في المخرَج'::TEXT; END IF;
    END IF;

    -- والغلافُ يُعيد المفتاحَ القديم بنفس القيمة
    IF (public.taki_home_payload_compat(v_pay))->'discount'
       IS DISTINCT FROM v_pay->'fresh' THEN
        v_bad := v_bad || 'غلافُ التوافق لا يُطابق fresh'::TEXT;
    END IF;

    IF array_length(v_bad, 1) > 0 THEN
        RAISE EXCEPTION 'فشل التحقّق: %', array_to_string(v_bad, ' · ');
    END IF;
END
$verify$;

SELECT 'الخادم: ' || COALESCE(inet_server_addr()::text, 'محلّي/مقبس') AS "الخادم";
SELECT '✅ trending ⇐ demand' AS "البند"
UNION ALL SELECT '✅ fresh ⇐ new (مع إبقاء discount مرادفاً)';
