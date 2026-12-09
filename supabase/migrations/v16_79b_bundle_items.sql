-- ═══════════════════════════════════════════════════════════════════════════
-- v16.79b — «ماذا يشمل العرض»: محتوى الباقة
-- ═══════════════════════════════════════════════════════════════════════════
-- حقلٌ جديدٌ يكتب فيه التاجر ما يأخذه المشتري بالضبط، سطراً سطراً. وهو ما
-- يحلّ محلّ النسبة المئويّة في صناعة الإحساس بالقيمة: حين يقرأ المشتري
-- «قهوتان + كرواسان + عصير بـ٢٩» فهو من يحسب القيمة، ونحن لا نقارن بشيء.
--
-- وعددُ النقاط **بلا حدٍّ عند التاجر** (قرارُ ناصر ٩ ديسمبر): يكتب أربعاً أو
-- عشراً، والبطاقةُ تعرض ما تسعه المساحةُ وحده، وصفحةُ العرض تعرضها كلَّها.
--
-- 🪤 وهي داخلةٌ في حارس الادّعاء السعريّ: لولا ذلك لكتب التاجر «خصم ٣٠٪»
--    نقطةً من نقاط المحتوى فمرّت من الباب الذي أُغلق في الاسم والوصف.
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

ALTER TABLE public.deals
    ADD COLUMN IF NOT EXISTS bundle_items text[];

COMMENT ON COLUMN public.deals.bundle_items IS
 'v16.79 — «ماذا يشمل العرض»: سطرٌ لكلّ صنفٍ يأتي مع العرض. وصفٌ لا سعرَ له ولا مخزونَ ولا يختاره المشتري (يختلف عن variants وعن options).';

-- الحارسُ يشمل المحتوى: مصفوفةٌ تُفحص سطراً سطراً.
CREATE OR REPLACE FUNCTION public.tr_guard_deal_price_claim()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $fn$
DECLARE
    v_field text;
    v_line  text;
BEGIN
    IF TG_OP = 'UPDATE'
       AND NEW.item_name    IS NOT DISTINCT FROM OLD.item_name
       AND NEW.description  IS NOT DISTINCT FROM OLD.description
       AND NEW.bundle_items IS NOT DISTINCT FROM OLD.bundle_items THEN
        RETURN NEW;
    END IF;

    IF    public.taki_has_price_claim(NEW.item_name)   THEN v_field := 'اسم العرض';
    ELSIF public.taki_has_price_claim(NEW.description) THEN v_field := 'وصف العرض';
    ELSE
        FOREACH v_line IN ARRAY COALESCE(NEW.bundle_items, ARRAY[]::text[]) LOOP
            IF public.taki_has_price_claim(v_line) THEN
                v_field := 'ما يشمله العرض';
                EXIT;
            END IF;
        END LOOP;
    END IF;

    IF v_field IS NOT NULL THEN
        RAISE EXCEPTION
          USING ERRCODE = 'P0001',
                MESSAGE = 'تاكي منصّةُ عروضٍ وباقاتٍ بسعرٍ واحدٍ واضح: لا تُنشر فيها '
                       || 'نسبةُ خصمٍ ولا سعرٌ سابق. أعد صياغة ' || v_field
                       || ' بالسعر النهائي وما يشمله العرض.',
                HINT    = 'PRICE_CLAIM_NOT_ALLOWED';
    END IF;

    RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS tr_guard_deal_price_claim ON public.deals;
CREATE TRIGGER tr_guard_deal_price_claim
    BEFORE INSERT OR UPDATE OF item_name, description, bundle_items ON public.deals
    FOR EACH ROW EXECUTE FUNCTION public.tr_guard_deal_price_claim();

COMMIT;

-- ═══ التحقّق: بالتنفيذ لا بالقراءة ═════════════════════════════════════════
DO $verify$
DECLARE
    v_bad  text[] := ARRAY[]::text[];
    v_id   text;
    v_hit  boolean;
    v_rows jsonb;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema='public' AND table_name='deals' AND column_name='bundle_items') THEN
        v_bad := v_bad || 'العمودُ غيرُ موجود'::TEXT;
    END IF;

    SELECT id INTO v_id FROM public.deals ORDER BY created_at DESC LIMIT 1;
    IF v_id IS NOT NULL THEN
        -- ① نقطةٌ فيها ادّعاء ⇒ تُرفض
        v_hit := false;
        BEGIN
            UPDATE public.deals SET bundle_items = ARRAY['قهوتان','خصم ٢٠ بالمية'] WHERE id = v_id;
            RAISE EXCEPTION 'UNDO' USING ERRCODE = 'P0002';
        EXCEPTION
            WHEN SQLSTATE 'P0001' THEN v_hit := true;
            WHEN SQLSTATE 'P0002' THEN v_hit := false;
        END;
        IF NOT v_hit THEN v_bad := v_bad || 'الحارسُ لم يفحص نقاطَ المحتوى'::TEXT; END IF;

        -- ② نقاطٌ سليمة ⇒ تمرّ
        v_hit := true;
        BEGIN
            UPDATE public.deals SET bundle_items = ARRAY['قهوتان مختصّتان','كرواسان زبدة','عصير طازج'] WHERE id = v_id;
            RAISE EXCEPTION 'UNDO' USING ERRCODE = 'P0002';
        EXCEPTION
            WHEN SQLSTATE 'P0001' THEN v_hit := false;
            WHEN SQLSTATE 'P0002' THEN v_hit := true;
        END;
        IF NOT v_hit THEN v_bad := v_bad || 'الحارسُ رفض نقاطاً سليمة'::TEXT; END IF;
    END IF;

    -- ③ العمودُ يصل الواجهة فعلاً عبر browse_deals
    v_rows := (public.browse_deals(p_limit := 1))->'rows'->0;
    IF v_rows IS NOT NULL AND NOT (v_rows ? 'bundle_items') THEN
        v_bad := v_bad || 'العمودُ لا يصل مخرجاتِ browse_deals'::TEXT;
    END IF;

    IF array_length(v_bad, 1) > 0 THEN
        RAISE EXCEPTION 'فشل التحقّق: %', array_to_string(v_bad, ' · ');
    END IF;
END
$verify$;

SELECT 'الخادم: ' || COALESCE(inet_server_addr()::text, 'محلّي/مقبس') AS "الخادم";
SELECT '✅ عمودُ bundle_items' AS "البند",
       (SELECT count(*)::text FROM information_schema.columns
        WHERE table_schema='public' AND table_name='deals' AND column_name='bundle_items') AS "العدد";
