-- ═══════════════════════════════════════════════════════════════════════════
-- v16.93 — تجربةُ «مفضّل المشترين» + تقييمٍ لكلّ منتج، **بدور المستخدم**
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 لا يُشغَّل بدور `supabase_admin` وحده: ذاك يتجاوز RLS فيُبرّئ ما لا يعمل
--    للناس (درسُ v16.89 — حارسُ ساعاتِ المحلّ مرّ ٦/٦ وهو ميّت).
-- 🪤 وكلُّ تجهيزٍ **يسبق** تبديلَ الدور: تعديلٌ بعد `SET ROLE authenticated`
--    ترفضه RLS **بصمت** (صفرُ صفوف، بلا خطأ) فيُتَّهم الكودُ السليم.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── التجهيز (بدور النظام، قبل أيّ تبديل) ────────────────────────────────
DO $f$
BEGIN
    INSERT INTO public.users (id,name,email,user_type,working_hours)
    VALUES ('11111111-1111-4111-8111-111111111111','متجرُ التجربة','s93@x.invalid','seller',
      jsonb_build_object('enabled',true,'days',(SELECT jsonb_object_agg(d::text,
        jsonb_build_array(jsonb_build_array('00:00','24:00'))) FROM generate_series(0,6) d)));
    INSERT INTO public.users (id,name,email,user_type)
    VALUES ('22222222-2222-4222-8222-222222222222','مشترِي التجربة','b93@x.invalid','buyer');
    INSERT INTO public.store_profiles (store_id,payment_declared_at,accepts_cod)
    VALUES ('11111111-1111-4111-8111-111111111111', now(), true)
    ON CONFLICT (store_id) DO UPDATE SET payment_declared_at=now(), accepts_cod=true;

    INSERT INTO public.deals (id,store_id,shop_name,item_name,category,original_price,
        discounted_price,discount_percentage,images,description,created_at,
        expires_in_minutes,quantity,status)
    SELECT x.id,'11111111-1111-4111-8111-111111111111','متجرُ التجربة',x.nm,'food',10,10,0,ARRAY[]::text[],'',
           (EXTRACT(epoch FROM now())*1000)::bigint,600,100,'active'
      FROM (VALUES ('d1111111-1111-4111-8111-111111111111','منتجٌ أوّل'),('d2222222-2222-4222-8222-222222222222','منتجٌ ثانٍ'),('d3333333-3333-4333-8333-333333333333','منتجٌ بلا شراء')) x(id,nm);

    INSERT INTO public.bookings (barcode,backup_code,deal_id,user_id,store_id,
        booked_quantity,status,completed_at)
    VALUES ('916930001','916930001B','d1111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111',1,'completed',now()),
           ('916930002','916930002B','d2222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111',1,'completed',now());
END $f$;

-- ── ① التصويتُ بدور المشتري: السببُ يُحفظ · الموجبُ بلا سبب · المجهولُ «آخر» ──
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
DO $t$
DECLARE v_real boolean; v_reason text; v_msg text;
BEGIN
    PERFORM public.cast_authenticity_vote('d1111111-1111-4111-8111-111111111111', false, 'qty');
    SELECT is_real, reason INTO v_real, v_reason FROM public.deal_authenticity_votes
     WHERE deal_id = 'd1111111-1111-4111-8111-111111111111' AND user_id = '22222222-2222-4222-8222-222222222222';
    IF v_real IS DISTINCT FROM false OR v_reason IS DISTINCT FROM 'qty' THEN
        RAISE EXCEPTION '✗ السببُ لم يُحفظ: is_real=% reason=%', v_real, v_reason;
    END IF;
    RAISE NOTICE '✓ «لم يعجبني» + سبب ⇒ is_real=false · reason=qty';

    PERFORM public.cast_authenticity_vote('d1111111-1111-4111-8111-111111111111', true, 'qty');
    SELECT is_real, reason INTO v_real, v_reason FROM public.deal_authenticity_votes
     WHERE deal_id = 'd1111111-1111-4111-8111-111111111111' AND user_id = '22222222-2222-4222-8222-222222222222';
    IF v_real IS DISTINCT FROM true OR v_reason IS NOT NULL THEN
        RAISE EXCEPTION '✗ الموجبُ يحمل سبباً: is_real=% reason=%', v_real, v_reason;
    END IF;
    RAISE NOTICE '✓ «أعجبني» ⇒ السببُ يُمحى (لا سببَ للرضا)';

    PERFORM public.cast_authenticity_vote('d1111111-1111-4111-8111-111111111111', false, 'لا-يوجد-هذا');
    SELECT reason INTO v_reason FROM public.deal_authenticity_votes
     WHERE deal_id = 'd1111111-1111-4111-8111-111111111111' AND user_id = '22222222-2222-4222-8222-222222222222';
    IF v_reason IS DISTINCT FROM 'other' THEN
        RAISE EXCEPTION '✗ رمزٌ مجهولٌ لم يصر «آخر»: %', v_reason;
    END IF;
    RAISE NOTICE '✓ رمزُ سببٍ مجهول ⇒ «other» (ولا يُرفض الصوتُ كلُّه)';

    -- النسخةُ ذاتُ المُعاملَين (البوتان والعملاءُ القدماء) لا تلتبس ولا تسقط
    PERFORM public.cast_authenticity_vote('d1111111-1111-4111-8111-111111111111', false);
    SELECT reason INTO v_reason FROM public.deal_authenticity_votes
     WHERE deal_id = 'd1111111-1111-4111-8111-111111111111' AND user_id = '22222222-2222-4222-8222-222222222222';
    IF v_reason IS NOT NULL THEN RAISE EXCEPTION '✗ الغلافُ الثنائيُّ يحمل سبباً: %', v_reason; END IF;
    RAISE NOTICE '✓ النداءُ بمُعاملَين يعمل (بلا «function is not unique»)';

    -- البوّابةُ الشرائيّة لم تُثقب
    BEGIN
        PERFORM public.cast_authenticity_vote('d3333333-3333-4333-8333-333333333333', true, NULL);
        RAISE EXCEPTION '✗ صوّت على عرضٍ لم يشترِه';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
        IF v_msg LIKE '%purchase required%' THEN RAISE NOTICE '✓ بلا شراءٍ ⇒ %', v_msg;
        ELSE RAISE EXCEPTION '✗ رُفض لسببٍ آخر: %', v_msg; END IF;
    END;
END $t$;

-- ── ② تقييمٌ لكلّ منتج: منتجان من نفس المتجر ⇒ تقييمان ──────────────────
DO $t$
DECLARE n int; v_prev jsonb; v_rows jsonb;
BEGIN
    INSERT INTO public.ratings (id,deal_id,user_id,user_name,score,comment)
    VALUES (gen_random_uuid()::text,'d1111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','مشترِي التجربة',5,'المنتجُ الأوّل ممتاز');
    INSERT INTO public.ratings (id,deal_id,user_id,user_name,score,comment)
    VALUES (gen_random_uuid()::text,'d2222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222','مشترِي التجربة',4,'الثاني جيّد');
    SELECT count(*) INTO n FROM public.ratings WHERE user_id = '22222222-2222-4222-8222-222222222222' AND deleted_at IS NULL;
    IF n <> 2 THEN RAISE EXCEPTION '✗ عددُ التقييمات % لا ٢', n; END IF;
    RAISE NOTICE '✓ منتجان من نفس المتجر ⇒ تقييمان (كان الثاني يُرفض بـ23505)';

    -- والتقييمُ السابق يُقرأ **للمنتج** لا للمتجر
    v_rows := public.pending_rating_prompts();
    SELECT e->'prev_rating' INTO v_prev
      FROM jsonb_array_elements(v_rows) e WHERE e->>'deal_id' = 'd2222222-2222-4222-8222-222222222222';
    IF v_prev IS NULL OR v_prev = 'null'::jsonb THEN
        RAISE EXCEPTION '✗ لا تقييمَ سابقاً للمنتج الثاني وقد قُيّم';
    END IF;
    IF v_prev->>'deal_id' IS DISTINCT FROM 'd2222222-2222-4222-8222-222222222222' THEN
        RAISE EXCEPTION '✗ التقييمُ السابق لمنتجٍ آخر (%) ⇒ التعديلُ سيدهس تقييمَ غيره', v_prev->>'deal_id';
    END IF;
    RAISE NOTICE '✓ prev_rating للمنتج نفسِه: deal=% score=%', v_prev->>'deal_id', v_prev->>'score';
END $t$;

-- ── ③ خلاصةُ التاجر: يراها التاجرُ لنفسه، ولا يراها مجهول ───────────────
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
DO $t$
DECLARE v jsonb;
BEGIN
    v := public.merchant_feedback_summary();
    IF (v->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION '✗ الخلاصةُ ترفض التاجر: %', v; END IF;
    IF (v->>'total')::int < 1 THEN RAISE EXCEPTION '✗ الخلاصةُ لا ترى أصواتَ متجره: %', v; END IF;
    IF (v->>'min_votes')::int <> public.taki_loved_min_votes() THEN
        RAISE EXCEPTION '✗ العتبةُ المُعادة تخالف المصدرَ الواحد'; END IF;
    RAISE NOTICE '✓ خلاصةُ التاجر: له %/% · المنصّة %/% · الأسباب %',
        v->>'liked', v->>'total', v->>'platform_liked', v->>'platform_total', v->'reasons';
END $t$;

DO $t$
DECLARE v jsonb;
BEGIN
    SET LOCAL request.jwt.claims = '{"role":"authenticated"}';
    v := public.merchant_feedback_summary();
    IF (v->>'error') IS DISTINCT FROM 'AUTH_REQUIRED' THEN
        RAISE EXCEPTION '✗ بلا هويّةٍ ولم تُرجع AUTH_REQUIRED: %', v; END IF;
    RAISE NOTICE '✓ بلا هويّة ⇒ AUTH_REQUIRED';
END $t$;
RESET ROLE;

DO $t$
BEGIN
    IF has_function_privilege('anon','public.merchant_feedback_summary()','EXECUTE') THEN
        RAISE EXCEPTION '✗ خلاصةُ التاجر ممنوحةٌ لـanon';
    END IF;
    RAISE NOTICE '✓ anon لا تملك تنفيذَ خلاصة التاجر';
END $t$;
