-- ═══════════════════════════════════════════════════════════════════════════
-- v16.92 — فلترةُ كلمات التخفيض في كلّ ما يكتبه التاجر
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 طلبُ ناصر (١١ ديسمبر ٢٠٢٦) بنصّه: «فلترة التاجر قصدي فيها أن هناك
--    كلماتٍ مفلترة بحيث لا يستخدمها في الوصف أو شروط سياسة الاستبدال — مثل
--    فلترة الكلمات الإباحيّة في الرسائل الخاصّة. المقصود ألّا يذكر التاجر
--    الكلماتِ المتعلّقة بالتخفيض فأخالف وزارة التجارة».
--
-- ── ما كان محروساً فعلاً (قِيس على الإنتاج، لا افتُرض) ────────────────────
--   ✅ `deals.item_name` · `deals.description` · `deals.bundle_items`
--      (`tr_guard_deal_price_claim`، منذ v16.79b)
--   ✅ `store_profiles.refund_policy` · `store_terms`
--      (`tr_guard_store_price_claim`، منذ v16.82) — أي أن **سياسة الاستبدال
--      محروسةٌ أصلاً**، وهي أوّلُ ما سمّاه ناصر.
--
-- ── وما كان مفتوحاً، وأُثبت بتجربةٍ حيّةٍ داخل معاملةٍ مُراجَعة ──────────
--   ❌ `store_profiles.bio`   — نبذةُ بطاقة المتجر، يراها كلُّ مشترٍ.
--   ❌ `users.shop`           — **اسمُ المتجر** نفسُه («متجر التخفيضات»).
--   ❌ `deals.variants[].label`  — أسماءُ أنواع المنتج.
--   ❌ `deals.options[].title` و`options[].choices[].label` — أقسامُ
--      الإضافات وخياراتُها.
--   (الأربعةُ مرّت بلا منع. والواجهةُ تفحص `variants` وحدها — فالبوتان وأيُّ
--    نداءٍ مباشر يلتفّان عليها.)
--
-- 🪤 **ولا يُفحص إلّا ما تغيّر**: `IS NOT DISTINCT FROM` قبل كلّ فحص. بدونها
--    يصير صفٌّ قديمٌ مخالف **سجيناً**: لا يستطيع صاحبُه تعديلَ أيّ حقلٍ آخر
--    أبداً. (ولا مخالفَ اليوم — قِيس: صفرٌ في الأربعة — لكنّ القاعدةَ تبقى.)
-- 🪤 و`P0001` وحدها تعبر PostgREST، والرمزُ الآليُّ في `HINT` (درسُ v15.53).
-- 🪤 ويُسمّى الحقلُ بعينه: «لا تُذكر… في **اسم المتجر**» — فرسالةٌ لا تُسمّي
--    الحقلَ تترك التاجرَ يبحث في نموذجٍ من عشرين حقلاً.
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') LIKE '%TAKI_LAB_TOKYO%' THEN
        RAISE EXCEPTION 'TAKI: هذه هجرةُ إنتاج — ومُنع تنفيذُها على مختبر طوكيو.';
    END IF;
END
$guard$;

-- ── ① هل في مصفوفةِ أنواعٍ/اختياراتٍ ادّعاءٌ سعريّ؟ ───────────────────────
CREATE OR REPLACE FUNCTION public.taki_claim_in_variants(p_variants jsonb)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_catalog'
AS $fn$
    SELECT EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(p_variants, '[]'::jsonb)) v
         WHERE public.taki_has_price_claim(v->>'label')
    )
$fn$;

CREATE OR REPLACE FUNCTION public.taki_claim_in_options(p_options jsonb)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_catalog'
AS $fn$
    SELECT EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(p_options, '[]'::jsonb)) g
         WHERE public.taki_has_price_claim(g->>'title')
            OR EXISTS (
                SELECT 1 FROM jsonb_array_elements(COALESCE(g->'choices', '[]'::jsonb)) c
                 WHERE public.taki_has_price_claim(c->>'label')
            )
    )
$fn$;

-- ── ② حارسُ المتجر: **كلُّ حقلٍ يُفحص إن تغيّر هو** ──────────────────────
-- 🔴 أوّلُ صياغةٍ لهذه الهجرة أضافت النبذةَ إلى سلسلةِ `ELSIF` القائمة،
--    فسقطت على الإنتاج في التجربة: تعديلُ النبذة — ولو كانت سليمة — كان
--    يُرفض باسم **سياسة الاستبدال**، لأن السلسلةَ تفحص الحقولَ الثلاثة
--    جميعاً مهما كان المتغيّر. ومتجرٌ واحدٌ حقيقيٌّ اليوم سياستُه تحمل
--    كلمةً من القائمة (قِيس: ١ من ٤) ⇒ كان سيصير **سجيناً**: لا يستطيع
--    تعديلَ نبذته أبداً بسبب حقلٍ آخر لم يمسّه.
-- ⇒ لكلّ حقلٍ شرطُه: يُفحص عند الإدراج، أو عند تغيّره هو وحده.
CREATE OR REPLACE FUNCTION public.tr_guard_store_price_claim()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE v_field text;
BEGIN
    IF    (TG_OP = 'INSERT' OR NEW.refund_policy IS DISTINCT FROM OLD.refund_policy)
      AND public.taki_has_price_claim(NEW.refund_policy) THEN v_field := 'سياسة الاستبدال والاسترداد';
    ELSIF (TG_OP = 'INSERT' OR NEW.store_terms IS DISTINCT FROM OLD.store_terms)
      AND public.taki_has_price_claim(NEW.store_terms)   THEN v_field := 'شروط المتجر';
    ELSIF (TG_OP = 'INSERT' OR NEW.bio IS DISTINCT FROM OLD.bio)
      AND public.taki_has_price_claim(NEW.bio)           THEN v_field := 'نبذة المتجر';
    END IF;

    IF v_field IS NOT NULL THEN
        RAISE EXCEPTION
          USING ERRCODE = 'P0001',
                MESSAGE = 'لا تُذكر نسبةُ خصمٍ ولا سعرٌ سابق في ' || v_field
                       || '. اكتبها بالشروط والمدد وحدها.',
                HINT    = 'PRICE_CLAIM_NOT_ALLOWED';
    END IF;
    RETURN NEW;
END
$function$;

DO $retrig_store$
DECLARE v_def text;
BEGIN
    SELECT pg_get_triggerdef(t.oid) INTO v_def FROM pg_trigger t
     WHERE t.tgrelid = 'public.store_profiles'::regclass
       AND t.tgname = 'tr_guard_store_price_claim' AND NOT t.tgisinternal;
    IF v_def IS NULL THEN RAISE EXCEPTION 'TAKI: مشغّلُ المتجر غيرُ موصول'; END IF;
    IF position(' bio' IN v_def) = 0 THEN
        EXECUTE 'DROP TRIGGER tr_guard_store_price_claim ON public.store_profiles';
        EXECUTE 'CREATE TRIGGER tr_guard_store_price_claim BEFORE INSERT OR UPDATE OF '
             || 'refund_policy, store_terms, bio ON public.store_profiles '
             || 'FOR EACH ROW EXECUTE FUNCTION public.tr_guard_store_price_claim()';
    END IF;
END
$retrig_store$;

-- ── ③ حارسُ العرض: الأنواعُ والاختياراتُ، وكلُّ حقلٍ إن تغيّر هو ─────────
-- 🔴 **ودالّةٌ مُصحَّحةٌ بلا مشغّلٍ يسمع = لا شيء**، ومعها حارسٌ يعود مبكّراً:
--    الصياغةُ القائمة تبدأ بـ«إن لم يتغيّر الاسمُ ولا الوصفُ ولا البنودُ
--    فاخرج» — فتعديلُ الأنواع أو الاختيارات وحدَها **لا يبلغ الفحصَ أبداً**،
--    ولو أُضيفت إلى الدالّة. (امتدادُ درس «`UPDATE OF <col>` trigger gap».)
CREATE OR REPLACE FUNCTION public.tr_guard_deal_price_claim()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE v_field text; v_line text;
BEGIN
    IF    (TG_OP = 'INSERT' OR NEW.item_name IS DISTINCT FROM OLD.item_name)
      AND public.taki_has_price_claim(NEW.item_name)   THEN v_field := 'اسم العرض';
    ELSIF (TG_OP = 'INSERT' OR NEW.description IS DISTINCT FROM OLD.description)
      AND public.taki_has_price_claim(NEW.description) THEN v_field := 'وصف العرض';
    ELSIF (TG_OP = 'INSERT' OR NEW.variants IS DISTINCT FROM OLD.variants)
      AND public.taki_claim_in_variants(NEW.variants)  THEN v_field := 'اسم أحد أنواع المنتج';
    ELSIF (TG_OP = 'INSERT' OR NEW.options IS DISTINCT FROM OLD.options)
      AND public.taki_claim_in_options(NEW.options)    THEN v_field := 'أحد أقسام إضافات المنتج أو خياراتها';
    ELSIF (TG_OP = 'INSERT' OR NEW.bundle_items IS DISTINCT FROM OLD.bundle_items) THEN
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
$function$;

DO $retrig$
DECLARE v_def text;
BEGIN
    SELECT pg_get_triggerdef(t.oid) INTO v_def FROM pg_trigger t
     WHERE t.tgrelid = 'public.deals'::regclass
       AND t.tgname = 'tr_guard_deal_price_claim' AND NOT t.tgisinternal;
    IF v_def IS NULL THEN RAISE EXCEPTION 'TAKI: مشغّلُ العرض غيرُ موصول'; END IF;
    IF position('variants' IN v_def) = 0 THEN
        EXECUTE 'DROP TRIGGER tr_guard_deal_price_claim ON public.deals';
        EXECUTE 'CREATE TRIGGER tr_guard_deal_price_claim BEFORE INSERT OR UPDATE OF '
             || 'item_name, description, bundle_items, variants, options ON public.deals '
             || 'FOR EACH ROW EXECUTE FUNCTION public.tr_guard_deal_price_claim()';
    END IF;
END
$retrig$;

-- ── ④ اسمُ المتجر ─────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.tr_guard_shop_name_claim()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $function$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.shop IS NOT DISTINCT FROM OLD.shop THEN
        RETURN NEW;
    END IF;
    IF public.taki_has_price_claim(NEW.shop) THEN
        RAISE EXCEPTION
          USING ERRCODE = 'P0001',
                MESSAGE = 'لا تُذكر نسبةُ خصمٍ ولا كلمةُ تخفيضٍ في اسم المتجر. اختر اسماً بلا ادّعاءٍ سعريّ.',
                HINT    = 'PRICE_CLAIM_NOT_ALLOWED';
    END IF;
    RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS tr_guard_shop_name_claim ON public.users;
CREATE TRIGGER tr_guard_shop_name_claim
    BEFORE INSERT OR UPDATE OF shop ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.tr_guard_shop_name_claim();

-- ── التحقّق: يرفع استثناءً ───────────────────────────────────────────────
DO $verify$
DECLARE v text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public' AND p.proname='tr_guard_store_price_claim';
    IF v !~ 'NEW\.bio' THEN RAISE EXCEPTION 'TAKI: النبذةُ غيرُ محروسة'; END IF;
    -- كلُّ حقلٍ يُفحص إن تغيّر **هو** — لا سلسلةً تفحص الجميعَ مهما تغيّر
    IF v !~ 'NEW\.bio IS DISTINCT FROM OLD\.bio' THEN
        RAISE EXCEPTION 'TAKI: النبذةُ تُفحص بلا شرطِ تغيّرِها — فيصير صاحبُ سياسةٍ قديمةٍ مخالفة سجيناً';
    END IF;
    IF v !~ 'NEW\.refund_policy IS DISTINCT FROM OLD\.refund_policy' THEN
        RAISE EXCEPTION 'TAKI: سياسةُ الاستبدال تُفحص بلا شرطِ تغيّرِها';
    END IF;
    SELECT pg_get_triggerdef(t.oid) INTO v FROM pg_trigger t
     WHERE t.tgrelid='public.store_profiles'::regclass AND t.tgname='tr_guard_store_price_claim' AND NOT t.tgisinternal;
    IF v !~ ' bio' THEN
        RAISE EXCEPTION 'TAKI: مشغّلُ المتجر لا يسمع تغيّرَ النبذة — دالّةٌ صحيحةٌ بلا مشغّلٍ = لا شيء';
    END IF;

    SELECT pg_get_functiondef(p.oid) INTO v FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public' AND p.proname='tr_guard_deal_price_claim';
    IF v !~ 'taki_claim_in_variants' OR v !~ 'taki_claim_in_options' THEN
        RAISE EXCEPTION 'TAKI: الأنواعُ أو الاختياراتُ غيرُ محروسة';
    END IF;
    IF v ~ 'IS NOT DISTINCT FROM OLD\.bundle_items THEN\s*RETURN NEW' THEN
        RAISE EXCEPTION 'TAKI: عودةٌ مبكّرةٌ مركّبة — تعديلُ الأنواع وحدَها لن يبلغ الفحص';
    END IF;
    IF v !~ 'NEW\.variants IS DISTINCT FROM OLD\.variants' THEN
        RAISE EXCEPTION 'TAKI: الأنواعُ تُفحص بلا شرطِ تغيّرِها';
    END IF;

    SELECT pg_get_triggerdef(t.oid) INTO v FROM pg_trigger t
     WHERE t.tgrelid='public.deals'::regclass AND t.tgname='tr_guard_deal_price_claim' AND NOT t.tgisinternal;
    IF v !~ 'variants' OR v !~ 'options' THEN
        RAISE EXCEPTION 'TAKI: المشغّلُ لا يسمع تغيّرَ الأنواع/الاختيارات';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid='public.users'::regclass
                    AND t.tgname='tr_guard_shop_name_claim' AND NOT t.tgisinternal) THEN
        RAISE EXCEPTION 'TAKI: حارسُ اسم المتجر غيرُ موصول';
    END IF;
END
$verify$;

SELECT 'الخادم' AS "البند", inet_server_addr()::text AS "القيمة"
UNION ALL SELECT 'نبذةُ المتجر',  CASE WHEN (SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='tr_guard_store_price_claim') ~ 'NEW\.bio' THEN '✅' ELSE '❌' END
UNION ALL SELECT 'أنواعُ المنتج',  CASE WHEN (SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='tr_guard_deal_price_claim') ~ 'taki_claim_in_variants' THEN '✅' ELSE '❌' END
UNION ALL SELECT 'اختياراتُ المنتج', CASE WHEN (SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='tr_guard_deal_price_claim') ~ 'taki_claim_in_options' THEN '✅' ELSE '❌' END
UNION ALL SELECT 'اسمُ المتجر',    CASE WHEN EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid='public.users'::regclass AND t.tgname='tr_guard_shop_name_claim' AND NOT t.tgisinternal) THEN '✅' ELSE '❌' END;
