-- ═══════════════════════════════════════════════════════════════════════════
-- v16.89c — الحارسُ يُختبر **بدور المشتري** لا بدور النظام
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 لماذا هذا الملفُّ موجود: تجربةُ v16.89 الأولى شُغّلت بدور `supabase_admin`
--    (يتجاوز RLS) فمرّت ٦/٦ وهي تُثبت شيئاً **لا يقع للمستخدمين**: فحصُ
--    ساعات المحلّ كان ميّتاً لأن `taki_store_window` كانت INVOKER، وسياسةُ
--    `users` تُخفي صفَّ المتجر عن المشتري ⇒ NULL ⇒ تخطّي الفحص.
--    ⇒ **أيُّ حارسٍ يقرأ جدولاً عليه RLS يُختبر بدورِ من يحرسه.**
--
-- 🪤 ومعاملتان لا واحدة: تبديلُ `working_hours` **بعد** `SET ROLE authenticated`
--    ترفضه RLS **بصمت** (صفرُ صفوف، بلا خطأ) فيبقى المتجرُ مغلقاً ويُرفض
--    الحجزُ بالسبب الخطأ. كلُّ تجهيزٍ يسبق تبديلَ الدور.
--
-- التشغيل: sudo docker exec -i supabase-db psql -U supabase_admin -d postgres -f هذا-الملفّ
-- المتوقَّع: ثلاثةُ أسطر ✓ ثمّ ROLLBACK مرّتين (لا يُكتب شيءٌ في الإنتاج).
-- ═══════════════════════════════════════════════════════════════════════════

-- ── معاملةُ ①: المحلُّ مغلقٌ الآن ⇒ shop_closed ──────────────────────────
BEGIN;
DO $f$
DECLARE v_hh int := EXTRACT(hour FROM (now() AT TIME ZONE 'Asia/Riyadh'))::int;
BEGIN
    INSERT INTO public.users (id,name,email,user_type,working_hours)
    VALUES ('11111111-1111-4111-8111-111111111111','متجر','s@x.invalid','seller',
      jsonb_build_object('enabled',true,'days',(SELECT jsonb_object_agg(d::text,
        jsonb_build_array(jsonb_build_array(lpad(((v_hh+2)%24)::text,2,'0')||':00',
                                            lpad(((v_hh+3)%24)::text,2,'0')||':00')))
        FROM generate_series(0,6) d)));
    INSERT INTO public.users (id,name,email,user_type)
    VALUES ('22222222-2222-4222-8222-222222222222','مشتر','b@x.invalid','buyer');
    INSERT INTO public.store_profiles (store_id,payment_declared_at,accepts_cod)
    VALUES ('11111111-1111-4111-8111-111111111111', now(), true)
    ON CONFLICT (store_id) DO UPDATE SET payment_declared_at=now(), accepts_cod=true;
    INSERT INTO public.deals (id,store_id,shop_name,item_name,category,original_price,discounted_price,
        discount_percentage,images,description,created_at,expires_in_minutes,quantity,status)
    VALUES ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111',
        'متجر','منتج','food',10,10,0,ARRAY[]::text[],'',
        (EXTRACT(epoch FROM now())*1000)::bigint,600,100,'active');
END $f$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
DO $t$
DECLARE v jsonb; v_hint text; v_msg text;
BEGIN
    v := public.taki_store_window('11111111-1111-4111-8111-111111111111', now());
    IF v IS NULL THEN RAISE EXCEPTION '✗ الدالّةُ عمياء بدور المشتري (NULL) — DEFINER مفقودة';
    END IF;
    RAISE NOTICE '✓ الدالّةُ ترى المتجرَ بدور المشتري: %', v;
    BEGIN
        INSERT INTO public.bookings (barcode,backup_code,deal_id,user_id,store_id,booked_quantity,status)
        VALUES ('916899001','916899001B','33333333-3333-4333-8333-333333333333',
                '22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111',1,'pending');
        RAISE EXCEPTION '✗ قُبل حجزُ مشترٍ حقيقيٍّ والمحلُّ مغلق';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT, v_msg = MESSAGE_TEXT;
        IF v_hint LIKE 'shop_closed:%' THEN RAISE NOTICE '✓ مشترٍ حقيقيّ · محلٌّ مغلق ⇒ %  «%»', v_hint, v_msg;
        ELSE RAISE EXCEPTION '✗ رُفض لسببٍ آخر: % / %', v_hint, v_msg; END IF;
    END;
END $t$;
RESET ROLE;
ROLLBACK;

-- ── معاملةُ ②: المحلُّ مفتوحٌ · العرضُ انتهى وقتُه ومعه تكرارٌ يوميّ ─────
BEGIN;
DO $f$
BEGIN
    INSERT INTO public.users (id,name,email,user_type,working_hours)
    VALUES ('11111111-1111-4111-8111-111111111111','متجر','s@x.invalid','seller',
      jsonb_build_object('enabled',true,'days',(SELECT jsonb_object_agg(d::text,
        jsonb_build_array(jsonb_build_array('00:00','24:00'))) FROM generate_series(0,6) d)));
    INSERT INTO public.users (id,name,email,user_type)
    VALUES ('22222222-2222-4222-8222-222222222222','مشتر','b@x.invalid','buyer');
    INSERT INTO public.store_profiles (store_id,payment_declared_at,accepts_cod)
    VALUES ('11111111-1111-4111-8111-111111111111', now(), true)
    ON CONFLICT (store_id) DO UPDATE SET payment_declared_at=now(), accepts_cod=true;
    INSERT INTO public.deals (id,store_id,shop_name,item_name,category,original_price,discounted_price,
        discount_percentage,images,description,created_at,expires_in_minutes,quantity,status,expiry_type,daily_windows)
    VALUES ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111',
        'متجر','منتج','food',10,10,0,ARRAY[]::text[],'',
        (EXTRACT(epoch FROM now())*1000)::bigint - 7200000, 60, 100, 'active', 'duration',  -- v17.24: التكرارُ مع «بالأيام»/«بالتاريخ» وحدهما
        jsonb_build_object('enabled',true,'days',(SELECT jsonb_object_agg(d::text,
          jsonb_build_array(jsonb_build_array('00:00','24:00'))) FROM generate_series(0,6) d)));
END $f$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
DO $t$
DECLARE v_hint text; v_msg text;
BEGIN
    BEGIN
        INSERT INTO public.bookings (barcode,backup_code,deal_id,user_id,store_id,booked_quantity,status)
        VALUES ('916899002','916899002B','33333333-3333-4333-8333-333333333333',
                '22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111',1,'pending');
        RAISE EXCEPTION '✗ مشترٍ حقيقيّ حجز عرضاً انتهى وقتُه (والتكرارُ اليوميُّ مفعّل)';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT, v_msg = MESSAGE_TEXT;
        IF v_hint LIKE 'deal_expired:%' THEN
            RAISE NOTICE '✓ مشترٍ حقيقيّ · عرضٌ منتهٍ والتكرارُ مفعّل ⇒ رُفض «%»', v_msg;
        ELSE RAISE EXCEPTION '✗ hint=% / %', v_hint, v_msg; END IF;
    END;
END $t$;
RESET ROLE;
ROLLBACK;

-- ── معاملةُ ③: ساعاتٌ مشوّهة ⇒ لا تُوقف البيع ولا تنفجر (v16.90) ─────────
BEGIN;
DO $f$
BEGIN
    INSERT INTO public.users (id,name,email,user_type,working_hours)
    VALUES ('11111111-1111-4111-8111-111111111111','متجر','s@x.invalid','seller',
      jsonb_build_object('enabled',true,'days',
        jsonb_build_object('0',jsonb_build_array(jsonb_build_array('','22:00')),
                           '1',jsonb_build_array(jsonb_build_array('abc','22:00')),
                           '2',jsonb_build_array(jsonb_build_array('','22:00')),
                           '3',jsonb_build_array(jsonb_build_array('','22:00')),
                           '4',jsonb_build_array(jsonb_build_array('','22:00')),
                           '5',jsonb_build_array(jsonb_build_array('','22:00')),
                           '6',jsonb_build_array(jsonb_build_array('','22:00')))));
    INSERT INTO public.users (id,name,email,user_type)
    VALUES ('22222222-2222-4222-8222-222222222222','مشتر','b@x.invalid','buyer');
    INSERT INTO public.store_profiles (store_id,payment_declared_at,accepts_cod)
    VALUES ('11111111-1111-4111-8111-111111111111', now(), true)
    ON CONFLICT (store_id) DO UPDATE SET payment_declared_at=now(), accepts_cod=true;
    INSERT INTO public.deals (id,store_id,shop_name,item_name,category,original_price,discounted_price,
        discount_percentage,images,description,created_at,expires_in_minutes,quantity,status)
    VALUES ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111',
        'متجر','منتج','food',10,10,0,ARRAY[]::text[],'',
        (EXTRACT(epoch FROM now())*1000)::bigint,600,100,'active');
END $f$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
DO $t$
DECLARE v_msg text;
BEGIN
    BEGIN
        INSERT INTO public.bookings (barcode,backup_code,deal_id,user_id,store_id,booked_quantity,status)
        VALUES ('916899003','916899003B','33333333-3333-4333-8333-333333333333',
                '22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111',1,'pending');
        RAISE NOTICE '✓ ساعاتٌ مشوّهة ⇒ البيعُ يمرّ كما كان (فشلٌ مفتوح، بلا انفجار)';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
        RAISE EXCEPTION '✗ ساعاتٌ مشوّهة أوقفت البيع: % / %', SQLSTATE, v_msg;
    END;
END $t$;
RESET ROLE;
ROLLBACK;
