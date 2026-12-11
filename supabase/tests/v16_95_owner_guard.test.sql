-- ═══════════════════════════════════════════════════════════════════════════
-- v16.95 — صاحبُ المتجر ليس عميلاً: سالبٌ **وموجبٌ** معاً
-- ═══════════════════════════════════════════════════════════════════════════
-- 🪤 حارسٌ يمنع الجميعَ يمرّ بالاختبار السالب وحده (قاعدةُ «حالةٌ موجبة
--    لكلّ شرط»). فلكلّ منعٍ هنا نظيرُه: المشتري الحقيقيُّ يُقبل **ويُعدّ**.
-- ═══════════════════════════════════════════════════════════════════════════

DO $f$
BEGIN
    INSERT INTO public.users (id,name,email,user_type,working_hours)
    VALUES ('11111111-1111-4111-8111-111111111111','متجرُ التجربة','s95@x.invalid','seller',
      jsonb_build_object('enabled',true,'days',(SELECT jsonb_object_agg(d::text,
        jsonb_build_array(jsonb_build_array('00:00','24:00'))) FROM generate_series(0,6) d)));
    INSERT INTO public.users (id,name,email,user_type)
    VALUES ('22222222-2222-4222-8222-222222222222','مشترٍ حقيقيّ','b95@x.invalid','buyer');
    INSERT INTO public.store_profiles (store_id,payment_declared_at,accepts_cod)
    VALUES ('11111111-1111-4111-8111-111111111111', now(), true)
    ON CONFLICT (store_id) DO UPDATE SET payment_declared_at=now(), accepts_cod=true;
    INSERT INTO public.deals (id,store_id,shop_name,item_name,category,original_price,
        discounted_price,discount_percentage,images,description,created_at,
        expires_in_minutes,quantity,status)
    VALUES ('d9500001-0000-4000-8000-000000000000','11111111-1111-4111-8111-111111111111',
        'متجرُ التجربة','منتجٌ للتجربة','food',10,10,0,ARRAY[]::text[],'',
        (EXTRACT(epoch FROM now())*1000)::bigint,600,100,'active');
END $f$;

-- ① الحجزُ الذاتيُّ **يُقبل** (التاجر يجرّب متجره) ولا يُعدّ
DO $t$
DECLARE n int;
BEGIN
    INSERT INTO public.bookings (barcode,backup_code,deal_id,user_id,store_id,
        booked_quantity,status,completed_at)
    VALUES ('916950001','916950001B','d9500001-0000-4000-8000-000000000000',
            '11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111',
            1,'completed',now());
    RAISE NOTICE '✓ الحجزُ الذاتيُّ مقبول (لم يُمنع التاجرُ من تجربة متجره)';
    SELECT bookings_count INTO n FROM public.deals WHERE id='d9500001-0000-4000-8000-000000000000';
    IF COALESCE(n,0) <> 0 THEN RAISE EXCEPTION '✗ الحجزُ الذاتيُّ عُدَّ سنداً: bookings_count=%', n; END IF;
    RAISE NOTICE '✓ ولم يُعدّ: bookings_count = 0';
END $t$;

-- ② وحجزُ مشترٍ حقيقيٍّ يُعدّ (الضبطُ الموجب)
DO $t$
DECLARE n int;
BEGIN
    INSERT INTO public.bookings (barcode,backup_code,deal_id,user_id,store_id,
        booked_quantity,status,completed_at)
    VALUES ('916950002','916950002B','d9500001-0000-4000-8000-000000000000',
            '22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111',
            1,'completed',now());
    SELECT bookings_count INTO n FROM public.deals WHERE id='d9500001-0000-4000-8000-000000000000';
    IF COALESCE(n,0) <> 1 THEN RAISE EXCEPTION '✗ حجزُ المشتري الحقيقيّ لم يُعدّ: %', n; END IF;
    RAISE NOTICE '✓ حجزُ مشترٍ حقيقيّ ⇒ bookings_count = 1';
END $t$;

-- ③ الصوتُ الذاتيُّ يُرفض — ولو من دور النظام
DO $t$
DECLARE h text; m text;
BEGIN
    BEGIN
        INSERT INTO public.deal_authenticity_votes (deal_id,store_id,user_id,is_real)
        VALUES ('d9500001-0000-4000-8000-000000000000','11111111-1111-4111-8111-111111111111',
                '11111111-1111-4111-8111-111111111111',true);
        RAISE EXCEPTION '✗ قُبل صوتُ التاجر على عرضِ نفسه';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS h = PG_EXCEPTION_HINT, m = MESSAGE_TEXT;
        IF h = 'own_deal' THEN RAISE NOTICE '✓ الصوتُ الذاتيُّ مرفوض: «%» (hint=%)', m, h;
        ELSE RAISE EXCEPTION '✗ رُفض لسببٍ آخر: % / %', h, m; END IF;
    END;
END $t$;

-- ④ ومن طريق الدالّة كذلك، بدور التاجر نفسِه
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
DO $t$
DECLARE h text; m text;
BEGIN
    BEGIN
        PERFORM public.cast_authenticity_vote('d9500001-0000-4000-8000-000000000000', true, NULL);
        RAISE EXCEPTION '✗ الدالّةُ قبلت صوتَ التاجر على عرضِ نفسه';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS h = PG_EXCEPTION_HINT, m = MESSAGE_TEXT;
        IF h = 'own_deal' THEN RAISE NOTICE '✓ cast_authenticity_vote ترفض الذاتيَّ: hint=%', h;
        ELSE RAISE EXCEPTION '✗ رُفض لسببٍ آخر: % / %', h, m; END IF;
    END;
END $t$;

-- ⑤ وصوتُ المشتري الحقيقيّ يُقبل ويُعدّ (الضبطُ الموجب)
SET LOCAL request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
DO $t$
DECLARE r int; f int;
BEGIN
    PERFORM public.cast_authenticity_vote('d9500001-0000-4000-8000-000000000000', true, NULL);
    SELECT auth_real_count, auth_fake_count INTO r, f
      FROM public.deals WHERE id='d9500001-0000-4000-8000-000000000000';
    IF COALESCE(r,0) <> 1 THEN RAISE EXCEPTION '✗ صوتُ المشتري الحقيقيّ لم يُعدّ: real=% fake=%', r, f; END IF;
    RAISE NOTICE '✓ صوتُ مشترٍ حقيقيّ ⇒ auth_real_count = 1';
END $t$;

-- ⑥ وتقييمُ النجوم الذاتيُّ يُرفض · وتقييمُ المشتري يُقبل
RESET ROLE;
DO $t$
DECLARE h text; m text; n int;
BEGIN
    BEGIN
        INSERT INTO public.ratings (id,deal_id,user_id,user_name,score,comment)
        VALUES ('rt95-self','d9500001-0000-4000-8000-000000000000',
                '11111111-1111-4111-8111-111111111111','التاجر',5,'متجري ممتاز');
        RAISE EXCEPTION '✗ قُبل تقييمُ التاجر لمتجره';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS h = PG_EXCEPTION_HINT, m = MESSAGE_TEXT;
        IF h = 'own_store' THEN RAISE NOTICE '✓ التقييمُ الذاتيُّ مرفوض: «%»', m;
        ELSE RAISE EXCEPTION '✗ رُفض لسببٍ آخر: % / %', h, m; END IF;
    END;

    INSERT INTO public.ratings (id,deal_id,user_id,user_name,score,comment)
    VALUES ('rt95-real','d9500001-0000-4000-8000-000000000000',
            '22222222-2222-4222-8222-222222222222','مشترٍ حقيقيّ',4,'جيّد');
    SELECT rating_count INTO n FROM public.deals WHERE id='d9500001-0000-4000-8000-000000000000';
    IF COALESCE(n,0) <> 1 THEN RAISE EXCEPTION '✗ تقييمُ المشتري الحقيقيّ لم يُعدّ: %', n; END IF;
    RAISE NOTICE '✓ تقييمُ مشترٍ حقيقيّ ⇒ rating_count = 1';
END $t$;
