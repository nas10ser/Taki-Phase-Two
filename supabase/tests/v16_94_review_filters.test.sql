-- ═══════════════════════════════════════════════════════════════════════════
-- v16.94 — المرشِّحاتُ الثلاثة: كلُّ واحدٍ يُرشِّح فعلاً، والترقيمُ لا يُسقط صفّاً
-- ═══════════════════════════════════════════════════════════════════════════
-- 🪤 حقلٌ ميّتٌ لا يكسر شيئاً: يكتب المستخدم ولا يتغيّر شيء (درسُ v16.31).
--    فلا يكفي أن تنجح الدالّة — يُشترط أن **تتغيّر الصفوف** بتغيّر المرشِّح.
-- 🪤 وكلُّ تجهيزٍ يسبق تبديلَ الدور (RLS ترفض التعديلَ بعده بصمت).
-- 🪤 وثلاثةُ مشترين لا واحد: `tr_rate_limit_booking` يسمح بأربعةِ حجوزاتٍ في
--    الساعة **لكلّ مشترٍ**، فستُّ حجوزاتٍ بمشترٍ واحدٍ تُرفض بـP0011 —
--    وتُتَّهم الدالّةُ الجديدةُ بما ليس فيها.
-- ═══════════════════════════════════════════════════════════════════════════

DO $f$
DECLARE v_b text; v_d text; i int := 0;
BEGIN
    INSERT INTO public.users (id,name,email,user_type,working_hours)
    VALUES ('11111111-1111-4111-8111-111111111111','متجرُ التجربة','s94@x.invalid','seller',
      jsonb_build_object('enabled',true,'days',(SELECT jsonb_object_agg(d::text,
        jsonb_build_array(jsonb_build_array('00:00','24:00'))) FROM generate_series(0,6) d)));
    INSERT INTO public.store_profiles (store_id,payment_declared_at,accepts_cod)
    VALUES ('11111111-1111-4111-8111-111111111111', now(), true)
    ON CONFLICT (store_id) DO UPDATE SET payment_declared_at=now(), accepts_cod=true;

    FOR i IN 1..3 LOOP
        INSERT INTO public.users (id,name,email,user_type)
        VALUES ('b000000'||i||'-0000-4000-8000-000000000000','مشترٍ '||i,'b94'||i||'@x.invalid','buyer');
    END LOOP;

    INSERT INTO public.deals (id,store_id,shop_name,item_name,category,original_price,
        discounted_price,discount_percentage,images,description,created_at,
        expires_in_minutes,quantity,status)
    SELECT x.id,'11111111-1111-4111-8111-111111111111','متجرُ التجربة',x.nm,'food',
           10,10,0,ARRAY[]::text[],'',(EXTRACT(epoch FROM now())*1000)::bigint,600,100,'active'
      FROM (VALUES ('d0000001-0000-4000-8000-000000000000','قهوة مختصّة'),
                   ('d0000002-0000-4000-8000-000000000000','كرواسون لوز')) x(id,nm);

    i := 0;
    FOREACH v_b IN ARRAY ARRAY['b0000001-0000-4000-8000-000000000000',
                               'b0000002-0000-4000-8000-000000000000',
                               'b0000003-0000-4000-8000-000000000000'] LOOP
        FOREACH v_d IN ARRAY ARRAY['d0000001-0000-4000-8000-000000000000',
                                   'd0000002-0000-4000-8000-000000000000'] LOOP
            i := i + 1;
            INSERT INTO public.bookings (barcode,backup_code,deal_id,user_id,store_id,
                booked_quantity,status,completed_at)
            VALUES ('9169400'||i,'9169400'||i||'B',v_d,v_b,
                    '11111111-1111-4111-8111-111111111111',1,'completed',now());
        END LOOP;
    END LOOP;
END $f$;

-- التقييماتُ الستُّ بهويّة كلِّ مشترٍ على حدة (RLS تشترط صفَّه هو)
SET LOCAL ROLE authenticated;
DO $f$
DECLARE r record;
BEGIN
    FOR r IN SELECT * FROM (VALUES
        ('rt94-1','b0000001-0000-4000-8000-000000000000','d0000001-0000-4000-8000-000000000000',5,'طعمٌ رائع'),
        ('rt94-2','b0000002-0000-4000-8000-000000000000','d0000001-0000-4000-8000-000000000000',4,'جيّد'),
        ('rt94-3','b0000003-0000-4000-8000-000000000000','d0000001-0000-4000-8000-000000000000',3,'مقبول'),
        ('rt94-4','b0000001-0000-4000-8000-000000000000','d0000002-0000-4000-8000-000000000000',2,'بطيء'),
        ('rt94-5','b0000002-0000-4000-8000-000000000000','d0000002-0000-4000-8000-000000000000',1,'سيّئ'),
        ('rt94-6','b0000003-0000-4000-8000-000000000000','d0000002-0000-4000-8000-000000000000',5,'ممتاز جداً')
    ) v(rid,uid,did,sc,cm) LOOP
        PERFORM set_config('request.jwt.claims',
            json_build_object('sub', r.uid, 'role', 'authenticated')::text, true);
        INSERT INTO public.ratings (id,deal_id,user_id,user_name,score,comment)
        VALUES (r.rid, r.did, r.uid, 'مشترٍ', r.sc, r.cm);
    END LOOP;
END $f$;
RESET ROLE;

-- قيمٌ معلومةٌ للإعجاب والتاريخ (بدور النظام، قبل القياس)
UPDATE public.ratings SET like_count = v.lc, created_at = now() - (v.mins || ' minutes')::interval
  FROM (VALUES ('rt94-1',0,10),('rt94-2',9,20),('rt94-3',3,30),
               ('rt94-4',7,40),('rt94-5',1,50),('rt94-6',5,60)) v(rid,lc,mins)
 WHERE public.ratings.id = v.rid;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"b0000001-0000-4000-8000-000000000000","role":"authenticated"}';

DO $t$
DECLARE
    S text := '11111111-1111-4111-8111-111111111111';
    d jsonb; ids text[]; scores int[]; lcs int[];
BEGIN
    -- ① الترتيب: الأحدث
    d := public.browse_store_ratings(S, NULL, NULL, 10, 'new');
    SELECT array_agg(e->>'id' ORDER BY ord) INTO ids
      FROM jsonb_array_elements(d->'rows') WITH ORDINALITY t(e, ord);
    IF ids <> ARRAY['rt94-1','rt94-2','rt94-3','rt94-4','rt94-5','rt94-6'] THEN
        RAISE EXCEPTION '✗ «الأحدث» بترتيبٍ خاطئ: %', ids; END IF;
    IF (d->>'total_all')::int <> 6 THEN RAISE EXCEPTION '✗ total_all = % لا ٦', d->>'total_all'; END IF;
    RAISE NOTICE '✓ الأحدث: %', ids;

    -- ② الترتيب: الأعلى تقييماً
    d := public.browse_store_ratings(S, NULL, NULL, 10, 'highest');
    SELECT array_agg((e->>'score')::int ORDER BY ord) INTO scores
      FROM jsonb_array_elements(d->'rows') WITH ORDINALITY t(e, ord);
    IF EXISTS (SELECT 1 FROM generate_subscripts(scores,1) i WHERE i > 1 AND scores[i] > scores[i-1]) THEN
        RAISE EXCEPTION '✗ «الأعلى تقييماً» غيرُ مرتَّب: %', scores; END IF;
    IF scores[1] <> 5 OR scores[6] <> 1 THEN RAISE EXCEPTION '✗ طرفا «الأعلى تقييماً» خطأ: %', scores; END IF;
    RAISE NOTICE '✓ الأعلى تقييماً: %', scores;

    -- ③ الترتيب: الأكثر إفادة
    d := public.browse_store_ratings(S, NULL, NULL, 10, 'helpful');
    SELECT array_agg((e->>'like_count')::int ORDER BY ord) INTO lcs
      FROM jsonb_array_elements(d->'rows') WITH ORDINALITY t(e, ord);
    IF EXISTS (SELECT 1 FROM generate_subscripts(lcs,1) i WHERE i > 1 AND lcs[i] > lcs[i-1]) THEN
        RAISE EXCEPTION '✗ «الأكثر إفادة» غيرُ مرتَّب: %', lcs; END IF;
    IF lcs[1] <> 9 THEN RAISE EXCEPTION '✗ أعلى إعجاب ليس الأوّل: %', lcs; END IF;
    RAISE NOTICE '✓ الأكثر إفادة: %', lcs;

    -- ④ مرشِّحُ النجوم
    d := public.browse_store_ratings(S, NULL, NULL, 10, 'new', 5, 5);
    IF jsonb_array_length(d->'rows') <> 2 OR (d->>'total')::int <> 2 THEN
        RAISE EXCEPTION '✗ «٥ نجوم» أعادت % صفّاً (total=%)', jsonb_array_length(d->'rows'), d->>'total'; END IF;
    IF (d->>'total_all')::int <> 6 THEN
        RAISE EXCEPTION '✗ total_all تبع المرشِّح (%) — عدّادُ الترويسة سيكذب', d->>'total_all'; END IF;
    RAISE NOTICE '✓ ٥ نجوم ⇒ ٢ صفّاً · والعدّادُ الكامل باقٍ ٦';

    d := public.browse_store_ratings(S, NULL, NULL, 10, 'new', 4, NULL);
    IF (d->>'total')::int <> 3 THEN RAISE EXCEPTION '✗ «٤ وأعلى» = % لا ٣', d->>'total'; END IF;
    d := public.browse_store_ratings(S, NULL, NULL, 10, 'new', NULL, 3);
    IF (d->>'total')::int <> 3 THEN RAISE EXCEPTION '✗ «٣ وأقلّ» = % لا ٣', d->>'total'; END IF;
    RAISE NOTICE '✓ ٤ وأعلى ⇒ ٣ · ٣ وأقلّ ⇒ ٣';

    -- ⑤ البحثُ النصّيّ
    d := public.browse_store_ratings(S, NULL, NULL, 10, 'new', NULL, NULL, 'رائع');
    IF (d->>'total')::int <> 1 THEN RAISE EXCEPTION '✗ البحثُ في التعليق = % لا ١', d->>'total'; END IF;
    d := public.browse_store_ratings(S, NULL, NULL, 10, 'new', NULL, NULL, 'قهوة');
    IF (d->>'total')::int <> 3 THEN RAISE EXCEPTION '✗ البحثُ في اسم المنتج = % لا ٣', d->>'total'; END IF;
    d := public.browse_store_ratings(S, NULL, NULL, 10, 'new', NULL, NULL, 'قهوه');
    IF (d->>'total')::int <> 3 THEN RAISE EXCEPTION '✗ التطبيعُ لا يعمل: % لا ٣', d->>'total'; END IF;
    d := public.browse_store_ratings(S, NULL, NULL, 10, 'new', NULL, NULL, 'لا-يوجد-هذا-النص');
    IF (d->>'total')::int <> 0 OR jsonb_array_length(d->'rows') <> 0 THEN
        RAISE EXCEPTION '✗ بحثٌ لا يطابق أعاد صفوفاً'; END IF;
    RAISE NOTICE '✓ البحث: تعليق ⇒ ١ · اسمُ منتج ⇒ ٣ · بالتطبيع ⇒ ٣ · بلا مطابقة ⇒ ٠';
END $t$;

-- ⑥ الترقيم لا يُسقط صفّاً ولا يُكرّره — في الترتيبات الثلاثة
DO $t$
DECLARE
    S text := '11111111-1111-4111-8111-111111111111';
    srt text; d jsonb; seen text[]; cat timestamptz; cid text; cnum int;
    guard int; last jsonb;
BEGIN
    FOREACH srt IN ARRAY ARRAY['new','highest','helpful'] LOOP
        seen := ARRAY[]::text[]; cat := NULL; cid := NULL; cnum := NULL; guard := 0;
        LOOP
            guard := guard + 1;
            IF guard > 20 THEN RAISE EXCEPTION '✗ [%] الترقيمُ لا ينتهي', srt; END IF;
            d := public.browse_store_ratings(S, cat, cid, 2, srt, NULL, NULL, NULL, cnum);
            seen := seen || ARRAY(SELECT e->>'id' FROM jsonb_array_elements(d->'rows') e);
            EXIT WHEN (d->>'has_more')::boolean IS NOT TRUE;
            SELECT e INTO last FROM jsonb_array_elements(d->'rows') WITH ORDINALITY t(e,ord)
             ORDER BY ord DESC LIMIT 1;
            cat  := (last->>'created_at')::timestamptz;
            cid  := last->>'id';
            cnum := CASE srt WHEN 'highest' THEN (last->>'score')::int
                             WHEN 'helpful' THEN (last->>'like_count')::int
                             ELSE NULL END;
        END LOOP;
        IF array_length(seen,1) <> 6 THEN
            RAISE EXCEPTION '✗ [%] الترقيمُ أعاد % صفّاً لا ٦: %', srt, array_length(seen,1), seen; END IF;
        IF (SELECT count(DISTINCT x) FROM unnest(seen) x) <> 6 THEN
            RAISE EXCEPTION '✗ [%] الترقيمُ كرَّر صفّاً: %', srt, seen; END IF;
        RAISE NOTICE '✓ [%] ستُّ صفحاتٍ بصفحتين: بلا سقوطٍ ولا تكرار', srt;
    END LOOP;
END $t$;
RESET ROLE;
