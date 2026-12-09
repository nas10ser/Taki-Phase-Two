-- ═══════════════════════════════════════════════════════════════════════════
-- v16.79 — أساسُ «السعر الواحد»: الحارس · البوت · الفرز
-- ═══════════════════════════════════════════════════════════════════════════
-- قرارُ ناصر (٩ ديسمبر ٢٠٢٦): تاكي تتوقّف عن عرض أيّ سعرٍ مشطوبٍ أو نسبةٍ
-- مئويّة. ومتى لم يوجد ادّعاءُ تخفيضٍ لم يُطرح سؤالُ ترخيص التخفيضات، فتبقى
-- العروضُ مفتوحةً طوال السنة.
--
-- وهذه الهجرةُ تفتح البابَ لما بعدها. ثلاثةُ أشياءَ قِيست قبل كتابتها:
--
-- ① `bot_add_deal` ترفض تساوي السعرين (`invalid_price`). وفي النموذج الجديد
--    السعرُ واحد ⇒ **كلُّ عرضٍ يُنشأ من تيليجرام أو واتساب كان سيُرفض**.
-- ② لا حارسَ في القاعدة على كلمات الادّعاء السعريّ. وفلترُ الواجهة وحده لا
--    يحمي: البوتان يكتبان في `deals` مباشرةً، والمتصفّحُ يُلتفّ عليه.
-- ③ `browse_deals` تعرف `discount` ولا تعرف الطلبَ ولا قربَ الانتهاء، و
--    «الأكثر تداولاً» تنادي `reliability` — أي أن الاسم يَعِد بما لا يفعله.
--
-- 🪤 وثلاثةُ فخاخٍ قِيست على القاعدة الحيّة قبل كتابة الحارس:
--    · `taki_norm` **يُسقط `%` و`٪`** (قِيس: «SALE 50% OFF» ⇒ «sale 50 off»)
--      ⇒ النسبةُ تُفحص على النصّ **الخام** لا المطبَّع.
--    · «متوفر» تحوي «وفر» ⇒ بلا حدّ كلمة (`\m…\M`) كان الحارسُ سيرفض أشيعَ
--      كلمةٍ في وصف المنتجات. قِيس: `متوفر ~ \mوفر\M` = false ✅
--    · «توفير الطاقة» وصفُ منتجٍ حقيقيّ لا ادّعاءُ سعر ⇒ استثناءٌ بنظرةٍ
--      أماميّة (مدعومةٌ في بوستجرس — جُرِّبت على الحيّ قبل الاعتماد).
-- ═══════════════════════════════════════════════════════════════════════════

-- ── حارسُ المختبر: هذه هجرةُ إنتاج ─────────────────────────────────────────
DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace')
       = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION 'رُفض التنفيذ: هذا مختبرُ طوكيو. هجرةُ الإنتاج تُنفَّذ على جدة وحدها.';
    END IF;
END
$guard$;

BEGIN;

-- ═══ ١) كاشفُ الادّعاء السعريّ — مصدرٌ واحدٌ يقرؤه كلُّ حارس ═══════════════
CREATE OR REPLACE FUNCTION public.taki_has_price_claim(p_text text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_catalog'
AS $fn$
    SELECT CASE
        WHEN COALESCE(btrim(p_text), '') = '' THEN false
        ELSE
            -- النسبةُ المئويّة تُفحص على الخام: التطبيعُ يُسقط `%` و`٪`.
            p_text ~ '[0-9٠-٩]\s*[%٪]'
            OR p_text ~ '[%٪]\s*[0-9٠-٩]'
            OR public.taki_norm(p_text) ~ (
                   '(تخفيض'                       -- تخفيض · تخفيضات · التخفيض
                || '|خصم'                         -- خصم · الخصم · بخصم · خصمها
                || '|خصوم'                        -- خصومات
                || '|تنزيلات'
                || '|\mوفر\M'                     -- «وفر» وحدها لا «متوفر»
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

COMMENT ON FUNCTION public.taki_has_price_claim(text) IS
 'v16.79 — true إن حمل النصُّ ادّعاءَ تخفيضٍ سعريّ. النسبةُ تُفحص خاماً لأن taki_norm يُسقط ٪.';

-- ═══ ٢) حارسُ العروض ═══════════════════════════════════════════════════════
-- 🪤 يُفحص **عند التغيّر فقط**: صفّان قائمان يحملان الكلمةَ اليوم، ولو فُحص
--    كلُّ تحديثٍ لصارا غيرَ قابلَين للتعديل في أيّ حقلٍ آخر إلى الأبد.
--    (و`UPDATE OF` يُطلق على قائمة أعمدة الجملة لا على التغيّر الفعليّ.)
CREATE OR REPLACE FUNCTION public.tr_guard_deal_price_claim()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $fn$
DECLARE
    v_field text;
BEGIN
    IF TG_OP = 'UPDATE'
       AND NEW.item_name   IS NOT DISTINCT FROM OLD.item_name
       AND NEW.description IS NOT DISTINCT FROM OLD.description THEN
        RETURN NEW;
    END IF;

    IF    public.taki_has_price_claim(NEW.item_name)   THEN v_field := 'اسم العرض';
    ELSIF public.taki_has_price_claim(NEW.description) THEN v_field := 'وصف العرض';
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
    BEFORE INSERT OR UPDATE OF item_name, description ON public.deals
    FOR EACH ROW EXECUTE FUNCTION public.tr_guard_deal_price_claim();

-- ═══ ٣) حارسُ سياسات المتجر (الاستبدال والشروط) ════════════════════════════
CREATE OR REPLACE FUNCTION public.tr_guard_store_price_claim()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $fn$
DECLARE
    v_field text;
BEGIN
    IF TG_OP = 'UPDATE'
       AND NEW.refund_policy IS NOT DISTINCT FROM OLD.refund_policy
       AND NEW.store_terms   IS NOT DISTINCT FROM OLD.store_terms THEN
        RETURN NEW;
    END IF;

    IF    public.taki_has_price_claim(NEW.refund_policy) THEN v_field := 'سياسة الاستبدال والاسترداد';
    ELSIF public.taki_has_price_claim(NEW.store_terms)   THEN v_field := 'شروط المتجر';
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
$fn$;

DROP TRIGGER IF EXISTS tr_guard_store_price_claim ON public.store_profiles;
CREATE TRIGGER tr_guard_store_price_claim
    BEFORE INSERT OR UPDATE OF refund_policy, store_terms ON public.store_profiles
    FOR EACH ROW EXECUTE FUNCTION public.tr_guard_store_price_claim();

-- ═══ ٤) مفتاحُ الاستعجال: الوقتُ والكمّيةُ في رقمٍ واحدٍ قابلٍ للفرز ═══════
-- أصغرُ = أقربُ انتهاءً. والكمّيةُ المنخفضة تُترجَم إلى «ساعةٍ لكلّ وحدة»
-- فتتداخل طبيعياً مع المنتهي بالوقت وتسبق ما ينتهي بعد أيّام.
-- 🪤 و`expiry_date` **نصٌّ لا تاريخ** ⇒ يُشترط النمطُ قبل التحويل، وإلّا
--    أسقط صفٌّ واحدٌ فاسدٌ الاستعلامَ كلَّه.
CREATE OR REPLACE FUNCTION public.taki_deal_urgency_ms(
    p_expiry_type text, p_expiry_date text, p_expires_in_minutes integer,
    p_starts_at bigint, p_created_at bigint,
    p_quantity integer, p_is_unlimited boolean)
RETURNS bigint
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_catalog'
AS $fn$
    SELECT COALESCE(
        CASE
            WHEN p_expiry_type = 'date'
             AND p_expiry_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
                THEN (EXTRACT(epoch FROM ((p_expiry_date)::date + 1)) * 1000)::bigint
            WHEN p_expiry_type = 'duration' AND p_expires_in_minutes IS NOT NULL
                THEN COALESCE(p_starts_at, p_created_at, 0)
                     + (p_expires_in_minutes::bigint * 60000)
            WHEN COALESCE(p_is_unlimited, false) = false
             AND COALESCE(p_quantity, 0) > 0
             AND COALESCE(p_quantity, 0) < 10
                THEN (EXTRACT(epoch FROM now()) * 1000)::bigint
                     + (p_quantity::bigint * 3600000)
        END,
        9223372036854775807);
$fn$;

COMMENT ON FUNCTION public.taki_deal_urgency_ms(text,text,integer,bigint,bigint,integer,boolean) IS
 'v16.79 — مفتاحُ فرز «ينتهي قريباً»: أصغرُ = أقرب. كمّيةٌ دون عشرة ⇒ ساعةٌ لكلّ وحدة.';

-- ═══ ٥) `bot_add_deal`: السعرُ الواحد يُقبَل ═══════════════════════════════
-- 🪤 يُعاد البناءُ **من النصّ الحيّ** لا من نسخةٍ مكتوبة: الدالّةُ تحمل خمسةً
--    وعشرين معامِلاً، وإعادةُ كتابتها يدوياً تُسقط ما لا نعلمه.
DO $patch$
DECLARE
    v_src text;
    v_new text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'bot_add_deal' AND p.prokind = 'f'
    LIMIT 1;

    IF v_src IS NULL THEN
        RAISE EXCEPTION 'bot_add_deal غير موجودة — توقّف قبل أن نكسر شيئاً.';
    END IF;

    v_new := replace(
        v_src,
        'IF p_discounted_price >= p_original_price THEN',
        'IF p_discounted_price > p_original_price THEN'
    );

    -- 🪤 خاملةُ التكرار: بعد أوّل تطبيقٍ تختفي المرساةُ القديمة. فالفشلُ يكون
    --    حين لا تُوجد **ولا** الصيغةُ الجديدة — أي أن النصّ تغيّر عمّا نعرف.
    IF v_new = v_src THEN
        IF position('IF p_discounted_price > p_original_price THEN' IN v_src) = 0 THEN
            RAISE EXCEPTION 'مرساةُ شرط السعر لم تُوجد في bot_add_deal ولا صيغتُها الجديدة — يُراجَع يدوياً.';
        END IF;
        RAISE NOTICE 'bot_add_deal مُصحّحةٌ سلفاً — تُخطّى.';
    END IF;

    -- وقسمةٌ على صفرٍ حين يكون السعرُ صفراً: النسبةُ تصير صفراً لا خطأً.
    v_new := replace(
        v_new,
        'v_discount  := ROUND(((p_original_price - p_discounted_price)/p_original_price)*100);',
        'v_discount  := CASE WHEN COALESCE(p_original_price,0) > 0 '
          || 'THEN ROUND(((p_original_price - p_discounted_price)/p_original_price)*100) ELSE 0 END;'
    );

    EXECUTE v_new;
END
$patch$;

-- ═══ ٦) `browse_deals`: فرزُ الطلب وفرزُ قرب الانتهاء ═════════════════════
DO $patch$
DECLARE
    v_src text;
    v_new text;
    v_anchor constant text :=
        '  ELSIF v_sort = ''discount'' THEN' || E'\n'
     || '    v_expr := ''d.discount_percentage''; v_cast := ''integer''; v_desc := true;';
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'browse_deals' AND p.prokind = 'f'
    LIMIT 1;

    IF v_src IS NULL THEN
        RAISE EXCEPTION 'browse_deals غير موجودة.';
    END IF;
    IF position(v_anchor IN v_src) = 0 THEN
        IF position('v_sort = ''demand''' IN v_src) > 0
           AND position('v_sort = ''ending''' IN v_src) > 0 THEN
            RAISE NOTICE 'browse_deals مُصحّحةٌ سلفاً — تُخطّى.';
            RETURN;
        END IF;
        RAISE EXCEPTION 'مرساةُ فرع الفرز لم تُوجد في browse_deals — يُراجَع النصّ الحيّ.';
    END IF;

    -- `discount` يبقى مقبولاً ويُعامَل كـ«الأحدث» حتى تُشحن الواجهة، فلا
    -- ينكسر عميلٌ قديمٌ عالقٌ على نسخةٍ سابقة (آيفون يثبت على القديم).
    v_new := replace(v_src, v_anchor,
        '  ELSIF v_sort = ''demand'' THEN' || E'\n'
     || '    v_expr := ''COALESCE(d.bookings_count,0)''; v_cast := ''integer''; v_desc := true;' || E'\n'
     || '  ELSIF v_sort = ''ending'' THEN' || E'\n'
     || '    v_expr := ''public.taki_deal_urgency_ms(d.expiry_type, d.expiry_date, d.expires_in_minutes, d.starts_at, d.created_at, d.quantity, d.is_unlimited)'';' || E'\n'
     || '    v_cast := ''bigint''; v_desc := false;'
    );

    EXECUTE v_new;
END
$patch$;

COMMIT;

-- ═══ التحقّق: كلُّ عقدٍ يرفع استثناءً إن سقط ═══════════════════════════════
-- 🪤 جدولُ «✅/❌» وحده لا يُفشل psql — صفٌّ يقول ❌ ليس خطأً في SQL.
DO $verify$
DECLARE
    v_bad text[] := ARRAY[]::text[];
    v_id  text;
    v_res jsonb;
BEGIN
    -- الكاشف: يمسك ما يجب، ويُمرّر ما يجب
    IF NOT public.taki_has_price_claim('تخفيض ٥٠ في المية')      THEN v_bad := v_bad || 'لم يمسك «تخفيض»'::TEXT; END IF;
    IF NOT public.taki_has_price_claim('خصم خاص')                 THEN v_bad := v_bad || 'لم يمسك «خصم»'::TEXT; END IF;
    IF NOT public.taki_has_price_claim('خصومات الموسم')           THEN v_bad := v_bad || 'لم يمسك «خصومات»'::TEXT; END IF;
    IF NOT public.taki_has_price_claim('وفر ٢٠ ريال')             THEN v_bad := v_bad || 'لم يمسك «وفر»'::TEXT; END IF;
    IF NOT public.taki_has_price_claim('بدلاً من ٩٩')             THEN v_bad := v_bad || 'لم يمسك «بدلاً من»'::TEXT; END IF;
    IF NOT public.taki_has_price_claim('السعر 50% اليوم')         THEN v_bad := v_bad || 'لم يمسك «%»'::TEXT; END IF;
    IF NOT public.taki_has_price_claim('السعر ٥٠٪ اليوم')         THEN v_bad := v_bad || 'لم يمسك «٪»'::TEXT; END IF;
    IF NOT public.taki_has_price_claim('SALE 50% OFF')            THEN v_bad := v_bad || 'لم يمسك «SALE»'::TEXT; END IF;
    -- ولا يمسك البريء
    IF     public.taki_has_price_claim('المنتج متوفر الآن')       THEN v_bad := v_bad || 'رفض «متوفر»'::TEXT; END IF;
    IF     public.taki_has_price_claim('ثلاجة توفير الطاقة')      THEN v_bad := v_bad || 'رفض «توفير الطاقة»'::TEXT; END IF;
    IF     public.taki_has_price_claim('عرض مخصص لك')             THEN v_bad := v_bad || 'رفض «مخصص»'::TEXT; END IF;
    IF     public.taki_has_price_claim('ملخص الطلب')              THEN v_bad := v_bad || 'رفض «ملخص»'::TEXT; END IF;
    IF     public.taki_has_price_claim('عرض خاص لعملاء تاكي')     THEN v_bad := v_bad || 'رفض نصّاً سليماً'::TEXT; END IF;
    IF     public.taki_has_price_claim('Special offer for you')   THEN v_bad := v_bad || 'رفض «offer»'::TEXT; END IF;

    -- الحارسان مركّبان فعلاً على الجدولين
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'tr_guard_deal_price_claim'  AND NOT tgisinternal)
        THEN v_bad := v_bad || 'حارسُ العروض غيرُ مركَّب'::TEXT; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'tr_guard_store_price_claim' AND NOT tgisinternal)
        THEN v_bad := v_bad || 'حارسُ السياسات غيرُ مركَّب'::TEXT; END IF;

    -- `bot_add_deal` لم تعد ترفض التساوي
    IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
               WHERE n.nspname='public' AND p.proname='bot_add_deal' AND p.prokind='f'
                 AND pg_get_functiondef(p.oid) LIKE '%p_discounted_price >= p_original_price%')
        THEN v_bad := v_bad || 'bot_add_deal ما زالت ترفض تساوي السعرين'::TEXT; END IF;

    -- الفرزان الجديدان موجودان
    IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                   WHERE n.nspname='public' AND p.proname='browse_deals' AND p.prokind='f'
                     AND pg_get_functiondef(p.oid) LIKE '%v_sort = ''demand''%')
        THEN v_bad := v_bad || 'فرزُ demand غيرُ موجود'::TEXT; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                   WHERE n.nspname='public' AND p.proname='browse_deals' AND p.prokind='f'
                     AND pg_get_functiondef(p.oid) LIKE '%v_sort = ''ending''%')
        THEN v_bad := v_bad || 'فرزُ ending غيرُ موجود'::TEXT; END IF;

    -- والفرزان يعملان فعلاً لا أنهما مكتوبان: تُنادى الدالّةُ ويُقرأ المخرَج
    v_res := public.browse_deals(p_sort := 'demand', p_limit := 3);
    IF v_res IS NULL OR NOT (v_res ? 'rows') THEN v_bad := v_bad || 'browse_deals(demand) لم تُرجع rows'::TEXT; END IF;
    v_res := public.browse_deals(p_sort := 'ending', p_limit := 3);
    IF v_res IS NULL OR NOT (v_res ? 'rows') THEN v_bad := v_bad || 'browse_deals(ending) لم تُرجع rows'::TEXT; END IF;

    -- 🔴 الوجودُ ليس الإطلاق: التجربةُ الأولى مرّت خضراءَ والحارسُ ينفجر
    --    بـ«RAISE option already specified» لأن لا شيءَ كان يُطلقه. يُطلَق الآن
    --    على صفٍّ حقيقيّ داخل نقطة حفظٍ تُرجَع، ويُشترط الرمزُ بعينه.
    DECLARE
        v_id text; v_fired boolean := false; v_msg text;
    BEGIN
        SELECT id INTO v_id FROM public.deals ORDER BY created_at DESC LIMIT 1;
        IF v_id IS NOT NULL THEN
            -- 🪤 ولو لم يمنع الحارسُ لبقيت الكتابةُ في عرضٍ حقيقيّ. فيُرفع
            --    استثناءٌ بعدها عمداً: كلا المسارين يُرجع نقطةَ الحفظ الضمنيّة.
            BEGIN
                UPDATE public.deals SET description = 'خصم ٣٠ بالمية' WHERE id = v_id;
                RAISE EXCEPTION 'TAKI_SELFTEST_UNDO' USING ERRCODE = 'P0002';
            EXCEPTION
                WHEN SQLSTATE 'P0001' THEN
                    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
                    v_fired := true;
                WHEN SQLSTATE 'P0002' THEN
                    v_fired := false;   -- مرّت الكتابةُ ⇒ الحارسُ عاجز (والصفُّ رُجع)
            END;
            IF NOT v_fired THEN
                v_bad := v_bad || 'الحارسُ لم يُطلق على وصفٍ فيه «خصم»'::TEXT;
            ELSIF v_msg NOT LIKE '%سعرٍ واحدٍ واضح%' THEN
                v_bad := v_bad || ('رسالةُ الحارس ليست العربيّةَ المقصودة: ' || left(v_msg,40))::TEXT;
            END IF;
        END IF;
    END;

    IF array_length(v_bad, 1) > 0 THEN
        RAISE EXCEPTION 'فشل التحقّق: %', array_to_string(v_bad, ' · ');
    END IF;
END
$verify$;

-- ═══ التقرير ═══════════════════════════════════════════════════════════════
SELECT 'الخادم: ' || COALESCE(inet_server_addr()::text, 'محلّي/مقبس') ||
       ' · قاعدة: ' || current_database() AS "الخادم";
SELECT '✅ كاشفُ الادّعاء السعريّ' AS "البند",
       (SELECT count(*)::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname='taki_has_price_claim') AS "العدد"
UNION ALL SELECT '✅ حارسُ العروض',
       (SELECT count(*)::text FROM pg_trigger WHERE tgname='tr_guard_deal_price_claim' AND NOT tgisinternal)
UNION ALL SELECT '✅ حارسُ سياسات المتجر',
       (SELECT count(*)::text FROM pg_trigger WHERE tgname='tr_guard_store_price_claim' AND NOT tgisinternal)
UNION ALL SELECT '✅ مفتاحُ الاستعجال',
       (SELECT count(*)::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname='taki_deal_urgency_ms')
UNION ALL SELECT '📋 عروضٌ قائمةٌ تحمل ادّعاءً (تحتاج تنظيفاً يدويّاً)',
       (SELECT count(*)::text FROM public.deals
        WHERE public.taki_has_price_claim(COALESCE(item_name,'') || ' ' || COALESCE(description,'')));
