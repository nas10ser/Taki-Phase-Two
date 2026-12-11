-- ═══════════════════════════════════════════════════════════════════════════
-- v16.96 — البوتان: «أعجبني / لم يعجبني» + السبب، وجوابٌ نظيفٌ للتاجر
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 سببان لا واحد:
--  ① **السبب**: v16.93 أضافت `reason` وشاشةَ الرقائق في الموقع، ودالّةُ
--     البوت لا تعرفه ⇒ مشترٍ يصوّت من تيليجرام أو واتساب لا يُسمّي سبباً
--     أبداً، فتُعطّل الميزةَ على قناةٍ كاملة. (وقاعدةُ المشروع: البوتان
--     يُعدَّلان معاً — ومعهما الموقع.)
--  ② **وجوابٌ نظيف**: هذه الدالّةُ تُدرج **مباشرةً** في الجدول، وحارسُ
--     v16.95 (`tr_ab_guard_self_authvote`) يرفع `P0001`. وهي دالّةٌ تُعيد
--     `jsonb` ولا تُمسك استثناءً ⇒ تاجرٌ يصوّت على عرضه يرى **خطأَ قاعدةٍ
--     خاماً** في بوت واتساب بدل رسالةٍ مفهومة. فالشرطُ يُفحص هنا أوّلاً
--     ويعود `{success:false, error:'own_deal'}` — ويبقى المشغّلُ شبكةَ أمان.
--
-- 🪤 **ولا تُضاف `p_reason` بـCREATE OR REPLACE**: التوقيعُ يتغيّر فتُنشأ
--    نسخةٌ ثانيةٌ ويصير نداءُ البوت الحاليّ ملتبساً — وهو بعينه ما أسكت
--    البوتين في v14.25. فتُسقط القديمةُ أوّلاً، و`p_reason` **بقيمةٍ
--    افتراضيّة** فيبقى نداءُ البوت المنشور (بلا سبب) عاملاً حتى تصله النشرة.
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') LIKE '%TAKI_LAB_TOKYO%' THEN
        RAISE EXCEPTION 'TAKI: هذه هجرةُ إنتاج — ومُنع تنفيذُها على مختبر طوكيو.';
    END IF;
END
$guard$;

DROP FUNCTION IF EXISTS public.bot_cast_authenticity_vote(text, boolean, bigint, text, text);

CREATE OR REPLACE FUNCTION public.bot_cast_authenticity_vote(
    p_deal_id     text,
    p_is_real     boolean,
    p_telegram_id bigint DEFAULT NULL,
    p_whatsapp_id text   DEFAULT NULL,
    p_barcode     text   DEFAULT NULL,
    p_reason      text   DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_uid text; v_store text; v_deal text; v_existing boolean; v_reason text;
BEGIN
    v_uid := public._bot_uid(p_telegram_id, p_whatsapp_id);
    IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_linked'); END IF;
    IF p_barcode IS NOT NULL THEN
        SELECT deal_id INTO v_deal FROM bookings
          WHERE barcode = p_barcode AND user_id = v_uid AND status = 'completed' LIMIT 1;
        IF v_deal IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_completed'); END IF;
    ELSE
        v_deal := p_deal_id;
    END IF;
    SELECT store_id INTO v_store FROM deals WHERE id = v_deal;
    IF v_store IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'deal_not_found'); END IF;
    IF NOT EXISTS (SELECT 1 FROM bookings WHERE deal_id = v_deal AND user_id = v_uid AND status = 'completed') THEN
        RETURN jsonb_build_object('success', false, 'error', 'purchase_required');
    END IF;
    -- v16.95 — صاحبُ المتجر ليس عميلاً. ويُفحص هنا ليخرج جوابٌ مفهوم؛
    -- والمشغّلُ على الجدول يبقى شبكةَ الأمان لأيّ طريقٍ آخر.
    IF v_uid = v_store THEN RETURN jsonb_build_object('success', false, 'error', 'own_deal'); END IF;

    -- السببُ للسلبيّ وحده؛ ورمزٌ مجهول يُحفظ «آخر» بدل أن يُرفض الصوتُ كلُّه.
    v_reason := CASE
        WHEN p_is_real THEN NULL
        WHEN p_reason IN ('qty','quality','wait','photos','other') THEN p_reason
        WHEN p_reason IS NULL THEN NULL
        ELSE 'other' END;

    SELECT is_real INTO v_existing FROM deal_authenticity_votes WHERE deal_id = v_deal AND user_id = v_uid;
    -- v12.29: re-voting UPDATES the previous vote (no longer immutable)
    INSERT INTO deal_authenticity_votes (deal_id, store_id, user_id, is_real, reason)
    VALUES (v_deal, v_store, v_uid, p_is_real, v_reason)
    ON CONFLICT (deal_id, user_id) DO UPDATE SET is_real = EXCLUDED.is_real, reason = EXCLUDED.reason;
    RETURN jsonb_build_object(
        'success', true,
        'already', false,
        'changed', (v_existing IS NOT NULL AND v_existing IS DISTINCT FROM p_is_real),
        'is_real', p_is_real
    );
END; $function$;

-- 🪤 ومنحُ `anon` مقصودٌ هنا: دوالُّ `bot_*` يحرسها **سرُّ البوّابة** لا الدور
--    (v12.12). والقاعدةُ الافتراضيّة تمنح `PUBLIC` تنفيذَ أيّ دالّةٍ جديدة،
--    فالمنحُ يُكتب صراحةً ليبقى مقروءاً لا مُستنتَجاً من افتراضٍ.
GRANT EXECUTE ON FUNCTION public.bot_cast_authenticity_vote(text, boolean, bigint, text, text, text) TO anon, authenticated, service_role;

DO $verify$
DECLARE n int; v text;
BEGIN
    SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace nm ON nm.oid=p.pronamespace
     WHERE nm.nspname='public' AND p.proname='bot_cast_authenticity_vote';
    IF n <> 1 THEN RAISE EXCEPTION 'TAKI: نسخُ bot_cast_authenticity_vote = % (المتوقَّع ١)', n; END IF;

    SELECT pg_get_functiondef(p.oid) INTO v FROM pg_proc p JOIN pg_namespace nm ON nm.oid=p.pronamespace
     WHERE nm.nspname='public' AND p.proname='bot_cast_authenticity_vote';
    IF v !~ 'own_deal' THEN RAISE EXCEPTION 'TAKI: دالّةُ البوت بلا حارس مالك'; END IF;
    IF v !~ 'purchase_required' THEN RAISE EXCEPTION 'TAKI: ضاعت البوّابةُ الشرائيّة'; END IF;
    IF v !~ 'reason = EXCLUDED\.reason' THEN RAISE EXCEPTION 'TAKI: السببُ لا يُحدَّث عند إعادة التصويت'; END IF;
    IF v !~ '_bot_gate_ok|_bot_uid' THEN RAISE EXCEPTION 'TAKI: ضاعت بوّابةُ البوت'; END IF;
END
$verify$;

SELECT 'الخادم' AS "البند",
    COALESCE(obj_description('public'::regnamespace,'pg_namespace'),
             'بلا وسمِ مختبر ⇒ الإنتاج (جدة)') AS "القيمة"
UNION ALL SELECT 'نسخُ bot_cast_authenticity_vote',
    (SELECT count(*)::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname='bot_cast_authenticity_vote')
UNION ALL SELECT 'مُعاملاتها',
    (SELECT pg_get_function_identity_arguments(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname='bot_cast_authenticity_vote');
