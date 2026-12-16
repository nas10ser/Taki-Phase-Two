-- ═══════════════════════════════════════════════════════════════════════════
-- v17.17 — **إلغاءُ وضع المحاكاة للدفع نهائياً** (أمرُ ناصر قبل الرفع للمتجر)
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 المزوّدُ `sim` كان يختم الطلبَ «مدفوعاً» بلا أن يمرّ ريال. وأُغلق على
--    الأبواب في v15.45 (يُرفض خارج المختبر)، لكنّ **القيمةَ بقيت مقبولةً في
--    القيد**، والخيارُ بقي **معروضاً للتاجر** في التطبيق، والمهايئُ بقي في
--    دالّة الحافة. ووجودُ مسارِ دفعٍ محاكىً في حزمةٍ منشورةٍ على المتجر خطرٌ
--    لا فائدةَ تقابله.
--
-- ما يفعله هذا الملفّ (القاعدةُ وحدها؛ الكودُ أُزيل في نفس الإصدار):
--   ① يحذف صفَّ البوّابة التجريبيّ (قِيس: صفٌّ واحد · **معطَّل** · لحساب أدمن).
--   ② ويُضيّق `merchant_gateways_provider_check` فلا تُقبل `sim` أصلاً.
--
-- 🪤 **ولا تُمسّ `bookings`**: ١١ حجزاً قديماً تحمل `payment_provider='sim'`،
--    وهي **سجلٌّ تاريخيّ** لا يُحذف. والقيدُ على البوّابات لا على الحجوزات،
--    فلا تعارض.
-- 🪤 والتحقّقُ `DO` يرفع استثناءً — جدولُ «✅/❌» لا يُفشل `psql` (درس v14.50).
-- ═══════════════════════════════════════════════════════════════════════════

-- ── حارسُ المختبر: هذا الملفُّ للإنتاج (جدة) ───────────────────────────────
DO $$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION 'هذه هجرةُ إنتاج — رُفض التنفيذُ على المختبر (طوكيو).';
    END IF;
END $$;

-- ── ① الصفُّ التجريبيّ ─────────────────────────────────────────────────────
DO $$
DECLARE v_n int; v_on int;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE COALESCE(is_enabled, false))
      INTO v_n, v_on
      FROM public.merchant_gateways
     WHERE lower(COALESCE(provider, '')) IN ('sim', 'simulated');

    -- 🔴 صفٌّ **مفعَّل** يعني أن متجراً حيّاً يقبض مجّاناً الآن: يُوقف ويُبلَّغ،
    --    ولا يُحذف صامتاً — حذفُ ما لا نفهمه أسوأ من تركه.
    IF v_on > 0 THEN
        RAISE EXCEPTION 'صفُّ محاكاةٍ **مفعَّل** (% من %) — أوقفه من لوحة التاجر ثمّ أعِد التنفيذ.', v_on, v_n;
    END IF;

    DELETE FROM public.merchant_gateways
     WHERE lower(COALESCE(provider, '')) IN ('sim', 'simulated');
    RAISE NOTICE 'حُذف % صفَّ محاكاة (كلُّها معطَّلة).', v_n;
END $$;

-- ── ② القيد: لا تُقبل القيمةُ أصلاً ────────────────────────────────────────
ALTER TABLE public.merchant_gateways
    DROP CONSTRAINT IF EXISTS merchant_gateways_provider_check;

ALTER TABLE public.merchant_gateways
    ADD CONSTRAINT merchant_gateways_provider_check
    CHECK (provider = ANY (ARRAY['moyasar','tap','paytabs','payfort','hyperpay','checkout']));

-- ── التحقّق: يُقاس المُخرَج لا النيّة ───────────────────────────────────────
DO $$
DECLARE v_left int; v_def text; v_blocked boolean := false;
BEGIN
    SELECT count(*) INTO v_left FROM public.merchant_gateways
     WHERE lower(COALESCE(provider, '')) IN ('sim', 'simulated');
    IF v_left <> 0 THEN
        RAISE EXCEPTION 'بقي % صفَّ محاكاة بعد الحذف.', v_left;
    END IF;

    SELECT pg_get_constraintdef(oid) INTO v_def FROM pg_constraint
     WHERE conname = 'merchant_gateways_provider_check';
    IF v_def IS NULL THEN RAISE EXCEPTION 'القيدُ غائبٌ بعد إعادة بنائه.'; END IF;
    IF v_def ILIKE '%''sim''%' OR v_def ILIKE '%''simulated''%' THEN
        RAISE EXCEPTION 'القيدُ ما زال يقبل المحاكاة: %', v_def;
    END IF;

    -- 🪤 ووجودُ القيد ليس إثباتاً أنه يمنع — يُجرَّب الإدراجُ فعلاً.
    BEGIN
        INSERT INTO public.merchant_gateways (merchant_id, provider, is_enabled)
        VALUES ('00000000-0000-0000-0000-000000000000', 'sim', false);
        RAISE EXCEPTION 'الإدراجُ بـsim **نجح** — القيدُ لا يمنع شيئاً.';
    EXCEPTION
        WHEN check_violation THEN v_blocked := true;
        WHEN foreign_key_violation THEN
            RAISE EXCEPTION 'سقط على المفتاح الأجنبيّ قبل القيد — لم يُختبر المنع.';
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'لم يُرفض الإدراجُ بالقيد.'; END IF;

    RAISE NOTICE '✅ المحاكاةُ مُلغاة: صفرُ صفّ · القيدُ يرفض sim بالتجربة.';
END $$;
