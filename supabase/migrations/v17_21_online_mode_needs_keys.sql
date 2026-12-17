-- ═══════════════════════════════════════════════════════════════════════════
-- v17.21 — **لا يُحفظ «دفعٌ إلكترونيّ» بلا مفاتيحِ بوّابة**
-- ═══════════════════════════════════════════════════════════════════════════
-- بلاغُ ناصر (١٧ ديسمبر ٢٠٢٦): «عند تحديد بوّابة الدفع الإلكترونيّ أو
-- الاثنين معاً **بدون أن أُضيف أكواد ميسر** فإنه يقبل ويحفظ. وعند الحجز لا
-- يظهر خيارُ الدفع — معناه الاختيارُ صحيح، لكن المفروض ما يحفظ إلّا بإضافة
-- أكواد ميسر».
--
-- وهو محقٌّ تماماً، والقياس:
--   `merchant_set_payment_modes` تفحص **وجودَ الصفّ وحده** ثمّ تكتب.
--   و`deal_payment_mode` ترتدّ إلى 'cod' بصمتٍ حين لا يكون المفتاحُ حيّاً.
--   ⇒ شاشةُ التاجر تقول «إلكترونيّ» والحقيقةُ «عند الاستلام» — إعدادٌ يكذب.
--
-- العقدُ هنا: شرطا الحفظ هما ما **يملكه التاجر** وحده:
--   ① مفتاحٌ سرّيٌّ حيٌّ في الخزنة (`_gateway_secret_live`)
--   ② ومفتاحٌ عامٌّ محفوظ (`publishable_key`)
-- ولا تُشترط شروطُ المنصّة (`direct_pay_on` · `pay_provider_on` ·
-- `disabled_by_admin` · `fail_count`): ليست من فعله، ورفضُ حفظه بسببها
-- يُحوّل عطلاً عندنا إلى اتّهامٍ له.
-- ═══════════════════════════════════════════════════════════════════════════

-- 🔴 حارسُ المختبر: هذه هجرةُ إنتاج (جدة). ترفض التنفيذَ على طوكيو.
DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION 'هذه هجرةُ إنتاج — ومُنعت على المختبر (طوكيو).';
    END IF;
END $guard$;

BEGIN;

CREATE OR REPLACE FUNCTION public.merchant_set_payment_modes(p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid text := auth.uid()::text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('cod','online','both') THEN RAISE EXCEPTION 'BAD_MODE'; END IF;

  -- 🔴 v17.21 — الدفعُ الإلكترونيّ يحتاج مفاتيحَ تعمل، وإلّا كان الإعدادُ
  --    كذباً على التاجر: الشاشةُ «إلكترونيّ» والحجزُ «عند الاستلام».
  IF p_mode IN ('online','both') THEN
    IF NOT public._gateway_secret_live(v_uid) THEN
      RAISE EXCEPTION 'ONLINE_NEEDS_KEYS';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.merchant_gateways g
      WHERE g.merchant_id = v_uid
        AND COALESCE(btrim(g.publishable_key), '') <> ''
    ) THEN
      RAISE EXCEPTION 'ONLINE_NEEDS_KEYS';
    END IF;
  END IF;

  UPDATE public.merchant_gateways SET payment_modes = p_mode, updated_at = now() WHERE merchant_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'NO_GATEWAY'; END IF;
  RETURN public.get_my_gateway();
END $function$;

-- ═══ تصحيحُ الصفوف القائمة: إعدادٌ لا يستطيع العملَ يُقال كما هو ═══
-- 🪤 ولا تغييرَ في السلوك: `deal_payment_mode` تُرجع 'cod' لهؤلاء أصلاً.
--    هذا يجعل **المخزَّن** يطابق **المنفَّذ**، فلا تكذب شاشةُ التاجر.
WITH fixed AS (
    UPDATE public.merchant_gateways g
       SET payment_modes = 'cod', updated_at = now()
     WHERE g.payment_modes IN ('online','both')
       AND (NOT public._gateway_secret_live(g.merchant_id)
            OR COALESCE(btrim(g.publishable_key), '') = '')
    RETURNING 1
)
SELECT count(*) AS "صفوفٌ صُحّحت" FROM fixed;

-- ═══ تحقّقٌ يرفع استثناءً — جدولُ ✅/❌ لا يُفشل psql ═══
DO $verify$
DECLARE v_bad int; v_has_guard boolean;
BEGIN
    SELECT count(*) INTO v_bad
      FROM public.merchant_gateways g
     WHERE g.payment_modes IN ('online','both')
       AND (NOT public._gateway_secret_live(g.merchant_id)
            OR COALESCE(btrim(g.publishable_key), '') = '');
    IF v_bad > 0 THEN
        RAISE EXCEPTION 'بقي % صفّاً يدّعي الدفعَ الإلكترونيَّ بلا مفاتيح', v_bad;
    END IF;

    SELECT pg_get_functiondef(p.oid) LIKE '%ONLINE_NEEDS_KEYS%'
      INTO v_has_guard
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'merchant_set_payment_modes';
    IF NOT COALESCE(v_has_guard, false) THEN
        RAISE EXCEPTION 'الحارسُ غيرُ موجودٍ في الدالّة الحيّة';
    END IF;

    IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'merchant_set_payment_modes') <> 1 THEN
        RAISE EXCEPTION 'حِملٌ ثانٍ للدالّة — المنادي سيلتبس';
    END IF;

    RAISE NOTICE '✅ الحارسُ حيّ · حِملٌ واحد · صفرُ صفٍّ يدّعي ما لا يستطيع';
END $verify$;

COMMIT;
