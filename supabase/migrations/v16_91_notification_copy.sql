-- ═══════════════════════════════════════════════════════════════════════════
-- v16.91 — نصُّ الإشعارات: لا ادّعاءَ سعريّ، ولا ذكرَ للبوتين
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 بلاغا ناصر (١١ ديسمبر ٢٠٢٦)، وكلاهما مقيسٌ على صفٍّ حيّ:
--
--  ④ «عند نشر العرض لا تكتب أي شيء يخص البوتين».
--     `taki_notify_deal_published` تكتب: «…وصار ظاهراً للمشترين في الرئيسية
--     **والبحث وفي البوتين**». قِيس: صفّان في `notifications` يحملانها.
--
--  ⑤ «الإشعار مكتوبٌ فيه خصم — ونحن اتفقنا أن كلمة خصم تُحذف».
--     `taki_dispatch_smart_alert` تبني السطرَ الأوّل:
--         item_name || '  —  خصم ' || discount_percentage || '٪'
--     فظهر لناصر حرفياً: «شاي عالجمر — **خصم ٠٪**». وهو ادّعاءٌ سعريّ
--     يخالف قراره القانونيّ (نوفمبر–ديسمبر ٢٠٢٦)، **وكاذبٌ على نفسه**:
--     صفرٌ بالمئة ليس خصماً أصلاً — فالنسبةُ ماتت في v16.79 وبقي النصُّ
--     يقرؤها.
--     ⇒ يصير السطرُ **السعرَ المباشر** («٢٩ ر.س») — وهو ما تبيعه تاكي
--       فعلاً: سعرٌ واحد بلا مقارنة.
--
-- 🪤 **ولماذا لم يمسكها حارسُ الادّعاء السعريّ**: `taki_has_price_claim`
--    مربوطةٌ بمشغّلٍ على **`deals`** (اسمُ العرض · وصفُه · بنودُه) — ونصُّ
--    الإشعار يُبنى في دالّةٍ أخرى بعد أن يمرّ العرضُ سليماً. فالسطحُ الذي
--    يقرؤه المشتري أوسعُ من السطح المحروس.
--
-- 🪤 **ولا يُفرض الحارسُ على `notifications` كلِّها**: قِيس أن سبعةَ صفوفٍ
--    تحمل «ادّعاءً» اليوم، منها **إيجابيّةٌ كاذبة** صريحة —
--    «لم **يُخصم** أي مبلغ حقيقي» (محاكاةُ دفع): الكلمةُ هنا «حَسْم من
--    الحساب» لا «تخفيض». وأربعةٌ حملاتُ تسويقٍ قديمةٌ كتبها ناصر بنفسه قبل
--    القرار. فمشغّلٌ مانعٌ على الجدول كلِّه كان **يُسقط إشعارَ دفعٍ سليماً**
--    ويُعيد فتح فخّ «الحارسُ يتّهم النصَّ الذي يحرسه» (وقع تسعَ مرّات هنا).
--    ⇒ العلاجُ عند **المنبع**، ومعه `taki_audit_price_claims()` تقيس
--      الانحرافَ متى شئنا بدل أن تمنع بصمت.
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') LIKE '%TAKI_LAB_TOKYO%' THEN
        RAISE EXCEPTION 'TAKI: هذه هجرةُ إنتاج — ومُنع تنفيذُها على مختبر طوكيو.';
    END IF;
END
$guard$;

-- ── ④ إشعارُ النشر بلا ذكرِ البوتين ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.taki_notify_deal_published()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_msg text;
BEGIN
  IF NEW.status <> 'active' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'active' THEN RETURN NEW; END IF;
  v_msg := '✅ نُشر عرضك «' || COALESCE(NEW.item_name,'') || '» وصار ظاهراً للمشترين في الرئيسية والبحث.';
  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  VALUES (NEW.store_id, '✅ نُشر عرضك', '✅ Your deal is live', v_msg, v_msg, 'deal',
          jsonb_build_object('audience','seller','dealId', NEW.id,
                             'actionUrl','/deal/' || NEW.id, 'action_url','/deal/' || NEW.id));
  RETURN NEW;
END $function$;

-- ── ⑤ تنبيهُ المشتري يقول السعرَ لا «خصماً» ───────────────────────────────
-- 🪤 وتُعاد بناؤها **من نصّها الحيّ** باستبدال سطرين: الدالّةُ ٣٠٠ سطرٍ فيها
--    مطابقةُ قواعدِ التنبيه الذكيّ والمسافاتُ الجغرافيّة، وإعادةُ كتابتها
--    كانت ستدهس ما لا أعلمه.
DO $patch$
DECLARE
    v_src  text;
    v_old1 text := 'line1_ar := COALESCE(p_deal.item_name, ''عرض جديد'')';
    v_old2 text := 'line1_en := COALESCE(p_deal.item_name, ''New deal'')';
    v_new  text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_src
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'taki_dispatch_smart_alert';

    IF v_src IS NULL THEN RAISE EXCEPTION 'TAKI: taki_dispatch_smart_alert غيرُ موجودة'; END IF;

    IF position('خصم' IN v_src) = 0 AND position('% off' IN v_src) = 0 THEN
        RAISE NOTICE 'TAKI: النصُّ منظَّفٌ أصلاً — لا تغيير.';
        RETURN;
    END IF;

    IF position(v_old1 IN v_src) = 0 OR position(v_old2 IN v_src) = 0 THEN
        RAISE EXCEPTION 'TAKI: ضاعت مرساةُ السطر الأوّل — أوقِف ولا تُخمّن';
    END IF;

    -- العربيّة: الاسم ثمّ السعرُ المباشر.
    v_new := v_src;
    v_new := regexp_replace(
        v_new,
        'line1_ar := COALESCE\(p_deal\.item_name, ''عرض جديد''\)[\s\S]{0,200}?;',
        'line1_ar := COALESCE(p_deal.item_name, ''عرض جديد'')' || E'\n'
        || '                || ''  —  '' || COALESCE(p_deal.discounted_price::TEXT, ''؟'') || '' ر.س'';',
        'n');
    v_new := regexp_replace(
        v_new,
        'line1_en := COALESCE\(p_deal\.item_name, ''New deal''\)[\s\S]{0,200}?;',
        'line1_en := COALESCE(p_deal.item_name, ''New deal'')' || E'\n'
        || '                || ''  —  '' || COALESCE(p_deal.discounted_price::TEXT, ''?'') || '' SAR'';',
        'n');

    IF position('خصم' IN v_new) > 0 OR position('% off' IN v_new) > 0 THEN
        RAISE EXCEPTION 'TAKI: الاستبدالُ لم يُزل الادّعاءَ السعريّ';
    END IF;

    EXECUTE v_new;
END
$patch$;

-- ── ⑥ تذييلُ كلّ بريدٍ ترسله تاكي ────────────────────────────────────────
-- 🔴 وجدتُه أثناء جردِ الادّعاءات: `taki_email_wrap` تصف المنصّةَ بأنها
--    «منصة حجز **التخفيضات** في السعودية» — في **كلّ** بريدٍ يخرج منّا،
--    للمشتري والتاجر معاً. وهو أوسعُ سطحٍ حمل الادّعاءَ، ولم يُمسّ في
--    جولة v16.79 لأن السطحَ المحروس كان نصَّ العرض وحده.
--    ⇒ يصير التعريفُ كما في تذييل الموقع: «منصّة حجز العروض في السعودية».
DO $wrap$
DECLARE v_src text; v_new text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_src
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'taki_email_wrap';
    IF v_src IS NULL THEN RAISE EXCEPTION 'TAKI: taki_email_wrap غيرُ موجودة'; END IF;

    IF position('منصة حجز التخفيضات' IN v_src) = 0 THEN
        RAISE NOTICE 'TAKI: تذييلُ البريد منظَّفٌ أصلاً — لا تغيير.';
    ELSE
        v_new := replace(v_src, 'منصة حجز التخفيضات في السعودية', 'منصّة حجز العروض في السعودية');
        IF position('منصة حجز التخفيضات' IN v_new) > 0 THEN
            RAISE EXCEPTION 'TAKI: الاستبدالُ لم يقع في تذييل البريد';
        END IF;
        EXECUTE v_new;
    END IF;
END
$wrap$;

-- ── كاشفٌ يقيس الانحراف ولا يمنع بصمت ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.taki_audit_price_claims()
RETURNS TABLE (مصدر text, تفصيل text)
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_catalog'
AS $fn$
    SELECT 'دالّة'::text, p.proname::text
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prokind = 'f'
       AND p.proname <> 'taki_has_price_claim'
       AND p.proname <> 'taki_audit_price_claims'
       AND regexp_replace(pg_get_functiondef(p.oid), '--[^\n]*', '', 'g') ~ '(خصم |تخفيض|وفّر|وفر أكثر|% off)'
    UNION ALL
    SELECT 'إشعارٌ من نوع ' || n2.type,
           left(COALESCE(n2.title_ar, '') || ' ⟫ ' || COALESCE(n2.body_ar, ''), 120)
      FROM public.notifications n2
     WHERE public.taki_has_price_claim(n2.body_ar) OR public.taki_has_price_claim(n2.title_ar)
     ORDER BY 1, 2
$fn$;

COMMENT ON FUNCTION public.taki_audit_price_claims() IS
'v16.91 — يقيس أين بقي ادّعاءٌ سعريّ: في نصوص الدوال وفي صفوف الإشعارات. يقرأ فقط. 🪤 وفيه إيجابيّاتٌ كاذبة بطبعها («لم يُخصم أي مبلغ») فهو كاشفٌ للقراءة لا مانعٌ آليّ.';

REVOKE EXECUTE ON FUNCTION public.taki_audit_price_claims() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.taki_audit_price_claims() FROM anon;

-- ── التحقّق: يرفع استثناءً ───────────────────────────────────────────────
DO $verify$
DECLARE v_pub text; v_alert text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_pub FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public' AND p.proname='taki_notify_deal_published';
    SELECT pg_get_functiondef(p.oid) INTO v_alert FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public' AND p.proname='taki_dispatch_smart_alert';

    IF v_pub ~ 'البوتين' THEN
        RAISE EXCEPTION 'TAKI: إشعارُ النشر ما زال يذكر البوتين';
    END IF;
    IF v_pub !~ 'في الرئيسية والبحث' THEN
        RAISE EXCEPTION 'TAKI: ضاع نصُّ إشعار النشر';
    END IF;
    IF v_alert ~ 'خصم ' OR v_alert ~ '% off' THEN
        RAISE EXCEPTION 'TAKI: تنبيهُ المشتري ما زال يحمل ادّعاءً سعريّاً';
    END IF;
    IF v_alert !~ 'discounted_price::TEXT' THEN
        RAISE EXCEPTION 'TAKI: تنبيهُ المشتري لا يقول السعر';
    END IF;
    IF to_regprocedure('public.taki_audit_price_claims()') IS NULL THEN
        RAISE EXCEPTION 'TAKI: الكاشفُ لم يُنشأ';
    END IF;
    IF (SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
         WHERE n.nspname='public' AND p.proname='taki_email_wrap') ~ 'التخفيضات' THEN
        RAISE EXCEPTION 'TAKI: تذييلُ البريد ما زال يقول «التخفيضات»';
    END IF;
END
$verify$;

SELECT 'الخادم' AS "البند", inet_server_addr()::text AS "القيمة"
UNION ALL SELECT 'إشعارُ النشر بلا «البوتين»',
    CASE WHEN (SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                WHERE n.nspname='public' AND p.proname='taki_notify_deal_published') ~ 'البوتين'
         THEN '❌' ELSE '✅' END
UNION ALL SELECT 'تنبيهُ المشتري بلا «خصم»',
    CASE WHEN (SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                WHERE n.nspname='public' AND p.proname='taki_dispatch_smart_alert') ~ 'خصم '
         THEN '❌' ELSE '✅' END
UNION ALL SELECT 'دوالٌّ ما زالت تحمل ادّعاءً',
    (SELECT count(*)::text FROM public.taki_audit_price_claims() WHERE مصدر = 'دالّة');
