-- ═══════════════════════════════════════════════════════════════════════════
-- تجربةُ حارس v16.89 — تبني فخاخَها بنفسها ثمّ تُرجعها (BEGIN … ROLLBACK)
-- ═══════════════════════════════════════════════════════════════════════════
-- التشغيل على جدة (الهجرةُ في /tmp/m.sql داخل الحاوية):
--   scp supabase/migrations/v16_89_store_hours_guard.sql ubuntu@<ip>:/tmp/m.sql
--   scp supabase/tests/v16_89_store_hours_guard.test.sql ubuntu@<ip>:/tmp/dryrun.sql
--   ssh … "sudo docker cp /tmp/m.sql supabase-db:/tmp/m.sql && \
--          sudo docker cp /tmp/dryrun.sql supabase-db:/tmp/dryrun.sql && \
--          sudo docker exec -i supabase-db psql -U supabase_admin -d postgres \
--            -v ON_ERROR_STOP=1 -f /tmp/dryrun.sql"
--
-- المتوقَّع: «٦ ناجحاً · ٠ فاشلاً» ثمّ ROLLBACK (لا يُكتب شيءٌ في الإنتاج).
--
-- 🪤 ثلاثةُ فخاخٍ أسقطت هذه التجربةَ وهي تختبر كوداً **سليماً**، وكلُّها
--    من حرّاسَ قائمةٍ لا علاقةَ لها بالموضوع — فالفخُّ يُبنى كاملاً أو لا يُبنى:
--    ① `barcode` أرقامٌ فقط (v15.00) — حروفٌ ⇒ P0026.
--    ② `store_can_sell` تمنع البيعَ قبل إقرار طريقة الحساب (v14.08).
--    ③ `backup_code` NOT NULL.
-- 🪤 ومشغّلٌ على `users` يُنشئ صفَّ `store_profiles` تلقائياً ⇒ الإدراجُ
--    الأعمى يسقط على المفتاح؛ يُستعمل `ON CONFLICT`.
-- 🪤 وجُرِّبت التجربةُ نفسُها بكسرتين على الهجرة: إسقاطُ فحص المتجر أسقط ②⑤
--    وحدَهما، وإسقاطُ فحص الانتهاء أسقط ③④ وحدَهما.
-- ═══════════════════════════════════════════════════════════════════════════
BEGIN;
\i /tmp/m.sql
-- ═══ فخاخٌ تبنيها التجربةُ بنفسها ثمّ تُرجعها ═══
DO $t$
DECLARE
    v_store text := 'TEST_STORE_v1689';
    v_deal  text := 'TEST_DEAL_v1689';
    v_now   timestamptz := now();
    v_hh    int := EXTRACT(hour FROM (v_now AT TIME ZONE 'Asia/Riyadh'))::int;
    v_ok    boolean;
    v_hint  text;
    v_msg   text;
    v_pass  int := 0; v_fail int := 0;

    v_open_from text; v_open_to text;
BEGIN
    -- متجرٌ ساعاتُه تُغطّي الساعةَ الحاليّة (مفتوح)
    INSERT INTO public.users (id, name, email, user_type, working_hours)
    VALUES (v_store, 'متجر تجربة', 'test1689@example.invalid', 'seller',
            jsonb_build_object('enabled', true, 'days',
              (SELECT jsonb_object_agg(d::text, jsonb_build_array(jsonb_build_array('00:00','24:00')))
                 FROM generate_series(0,6) d)));

    -- 🪤 حارسٌ قائمٌ آخر (v14.08): لا بيعَ قبل أن يُقرّ التاجرُ كيف يُحاسِب.
    --    أوّلُ صياغةٍ لهذه التجربة سقطت عليه فاتّهمتْ كودي السليم — فالفخُّ
    --    يُبنى كاملاً أو لم يُبنَ.
    -- 🪤 ومشغّلٌ على `users` يُنشئ صفَّ `store_profiles` تلقائياً — فالإدراجُ
    --    الأعمى يسقط على المفتاح. يُحدَّث الصفُّ القائم أو يُنشأ.
    INSERT INTO public.store_profiles (store_id, payment_declared_at, accepts_cod)
    VALUES (v_store, now(), true)
    ON CONFLICT (store_id) DO UPDATE SET payment_declared_at = now(), accepts_cod = true;

    INSERT INTO public.deals (id, store_id, shop_name, item_name, category,
            original_price, discounted_price, discount_percentage, images, description,
            created_at, expires_in_minutes, quantity, status, expiry_type)
    VALUES (v_deal, v_store, 'متجر تجربة', 'منتج تجربة', 'food',
            10, 10, 0, ARRAY[]::text[], '',
            (EXTRACT(epoch FROM now())*1000)::bigint, 600, 100, 'active',
            -- v17.24 — التكرارُ اليوميّ (الحالتان ④ و⑤) يُقبل مع «بالأيام»/«بالتاريخ» وحدهما
            'duration');

    -- ── ① الحالةُ السليمة: متجرٌ مفتوح · وقتٌ باقٍ · بلا نافذة ⇒ يُقبل
    BEGIN
        INSERT INTO public.bookings (barcode, backup_code, deal_id, user_id, store_id, booked_quantity, status)
        VALUES ('916890001', '916890001B', v_deal, v_store, v_store, 1, 'pending');
        v_pass := v_pass + 1; RAISE NOTICE '✓ ① حجزٌ سليمٌ يمرّ';
    EXCEPTION WHEN others THEN
        v_fail := v_fail + 1; RAISE WARNING '✗ ① رُفض حجزٌ سليم: % / %', SQLERRM, SQLSTATE;
    END;

    -- ── ② (ب)+(ج) المتجرُ مغلقٌ الآن ⇒ يُرفض بـshop_closed
    UPDATE public.users SET working_hours = jsonb_build_object('enabled', true, 'days',
        (SELECT jsonb_object_agg(d::text, jsonb_build_array(
            jsonb_build_array(lpad(((v_hh + 2) % 24)::text,2,'0')||':00',
                              lpad(((v_hh + 3) % 24)::text,2,'0')||':00')))
           FROM generate_series(0,6) d))
     WHERE id = v_store;
    BEGIN
        INSERT INTO public.bookings (barcode, backup_code, deal_id, user_id, store_id, booked_quantity, status)
        VALUES ('916890002', '916890002B', v_deal, v_store, v_store, 1, 'pending');
        v_fail := v_fail + 1; RAISE WARNING '✗ ② قُبل حجزٌ والمحلُّ مغلق';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT, v_msg = MESSAGE_TEXT;
        IF SQLSTATE = 'P0001' AND v_hint LIKE 'shop_closed:%' THEN
            v_pass := v_pass + 1; RAISE NOTICE '✓ ② المحلُّ مغلق ⇒ رُفض · hint=% · «%»', v_hint, v_msg;
        ELSE
            v_fail := v_fail + 1; RAISE WARNING '✗ ② رُفض لسببٍ آخر: % / % / %', SQLSTATE, v_hint, v_msg;
        END IF;
    END;

    -- ── ③ (أ) المتجرُ مفتوحٌ لكنّ وقتَ العرض انتهى ⇒ deal_expired
    UPDATE public.users SET working_hours = jsonb_build_object('enabled', true, 'days',
        (SELECT jsonb_object_agg(d::text, jsonb_build_array(jsonb_build_array('00:00','24:00')))
           FROM generate_series(0,6) d)) WHERE id = v_store;
    UPDATE public.deals SET created_at = (EXTRACT(epoch FROM now())*1000)::bigint - 7200000,
                            expires_in_minutes = 60
     WHERE id = v_deal;
    BEGIN
        INSERT INTO public.bookings (barcode, backup_code, deal_id, user_id, store_id, booked_quantity, status)
        VALUES ('916890003', '916890003B', v_deal, v_store, v_store, 1, 'pending');
        v_fail := v_fail + 1; RAISE WARNING '✗ ③ قُبل حجزٌ لعرضٍ انتهى وقتُه';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT, v_msg = MESSAGE_TEXT;
        IF SQLSTATE = 'P0001' AND v_hint LIKE 'deal_expired:%' THEN
            v_pass := v_pass + 1; RAISE NOTICE '✓ ③ انتهى وقتُ العرض ⇒ رُفض · «%»', v_msg;
        ELSE
            v_fail := v_fail + 1; RAISE WARNING '✗ ③ رُفض لسببٍ آخر: % / % / %', SQLSTATE, v_hint, v_msg;
        END IF;
    END;

    -- ── ④ (أ) تكرارٌ يوميٌّ قائم + وقتٌ منتهٍ ⇒ ما زال يُرفض بـdeal_expired
    UPDATE public.deals SET daily_windows = jsonb_build_object('enabled', true, 'days',
        (SELECT jsonb_object_agg(d::text, jsonb_build_array(jsonb_build_array('00:00','24:00')))
           FROM generate_series(0,6) d)) WHERE id = v_deal;
    BEGIN
        INSERT INTO public.bookings (barcode, backup_code, deal_id, user_id, store_id, booked_quantity, status)
        VALUES ('916890004', '916890004B', v_deal, v_store, v_store, 1, 'pending');
        v_fail := v_fail + 1; RAISE WARNING '✗ ④ التكرارُ اليوميُّ أحيا عرضاً منتهياً';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
        IF v_hint LIKE 'deal_expired:%' THEN
            v_pass := v_pass + 1; RAISE NOTICE '✓ ④ التكرارُ اليوميُّ لا يُحيي عرضاً انتهى وقتُه';
        ELSE
            v_fail := v_fail + 1; RAISE WARNING '✗ ④ hint=%', v_hint;
        END IF;
    END;

    -- ── ⑤ الأولويّة: المتجرُ مغلقٌ **والنافذةُ** مغلقة ⇒ السببُ «المحل»
    UPDATE public.deals SET created_at = (EXTRACT(epoch FROM now())*1000)::bigint,
                            expires_in_minutes = 600,
                            daily_windows = jsonb_build_object('enabled', true, 'days',
        (SELECT jsonb_object_agg(d::text, jsonb_build_array(
            jsonb_build_array(lpad(((v_hh + 5) % 24)::text,2,'0')||':00',
                              lpad(((v_hh + 6) % 24)::text,2,'0')||':00')))
           FROM generate_series(0,6) d)) WHERE id = v_deal;
    UPDATE public.users SET working_hours = jsonb_build_object('enabled', true, 'days',
        (SELECT jsonb_object_agg(d::text, jsonb_build_array(
            jsonb_build_array(lpad(((v_hh + 2) % 24)::text,2,'0')||':00',
                              lpad(((v_hh + 3) % 24)::text,2,'0')||':00')))
           FROM generate_series(0,6) d)) WHERE id = v_store;
    BEGIN
        INSERT INTO public.bookings (barcode, backup_code, deal_id, user_id, store_id, booked_quantity, status)
        VALUES ('916890005', '916890005B', v_deal, v_store, v_store, 1, 'pending');
        v_fail := v_fail + 1; RAISE WARNING '✗ ⑤ قُبل';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
        IF v_hint LIKE 'shop_closed:%' THEN
            v_pass := v_pass + 1; RAISE NOTICE '✓ ⑤ اجتماعُهما ⇒ السببُ «المحل مغلق» (طلبُ ناصر)';
        ELSE
            v_fail := v_fail + 1; RAISE WARNING '✗ ⑤ السببُ المعلن خاطئ: %', v_hint;
        END IF;
    END;

    -- ── ⑥ متجرٌ بلا ساعاتٍ مضبوطة ⇒ لا يتغيّر شيء (الحالةُ الراهنة لكلّ متاجرنا)
    UPDATE public.users SET working_hours = NULL WHERE id = v_store;
    UPDATE public.deals SET daily_windows = NULL WHERE id = v_deal;
    BEGIN
        INSERT INTO public.bookings (barcode, backup_code, deal_id, user_id, store_id, booked_quantity, status)
        VALUES ('916890006', '916890006B', v_deal, v_store, v_store, 1, 'pending');
        v_pass := v_pass + 1; RAISE NOTICE '✓ ⑥ متجرٌ بلا ساعات ⇒ يمرّ كما كان';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
        v_fail := v_fail + 1; RAISE WARNING '✗ ⑥ مُنع متجرٌ بلا ساعات: %', v_msg;
    END;

    RAISE NOTICE '═══ النتيجة: % ناجحاً · % فاشلاً ═══', v_pass, v_fail;
    IF v_fail > 0 THEN RAISE EXCEPTION 'TAKI: التجربةُ فشلت (% فاشلاً)', v_fail; END IF;
END
$t$;
ROLLBACK;
