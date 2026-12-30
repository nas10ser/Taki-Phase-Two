\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════
-- v17.59ب — من حُجز له أسابيعَ أو شهوراً يُذكَّر في وقتٍ يكفيه، والمتجرُ يعرف ما ينتظره
-- ═══════════════════════════════════════════════════════════════════════════
-- صارت المهلةُ شهراً وسنةً وأكثر، والتذكيرُ واحدٌ قبل الموعد بيوم. ومن حجز لستّة أشهرٍ لم يصله شيءٌ طوالها، والمتجرُ
-- لا يعلم بطلبٍ نسيه إلا يومَ يُلغى.
--   ① `taki_order_reminders`: المشتري قبل موعده بسبعة أيّامٍ وثلاثين وتسعين ومئةٍ وثمانين وكلِّ سنة، ولا يُذكَّر قبل أن
--      يمضي نصفُ مدّته. والمتجرُ ملخّصٌ واحد في اليوم على الأكثر: ما لم يؤكّده، وما يقترب موعدُه، ومدفوعٌ لم يُسلَّم.
--   ② وموعدُ كلّ تذكيرٍ يُحسب من الطلب نفسِه، فلا عمودَ ولا كتابةَ على الطلب. وما أُرسل سطرٌ لكلّ شخصٍ في taki_told.
--   ③ وتذكيرُ آخر يومٍ نهاراً وحدَه (من 9 صباحاً)، ولا يقرأ كلَّ دقيقتين كلَّ طلبٍ مفتوحٍ على المنصّة ولو كان موعدُه بعد سنة.
--   ④ و«المتجر يغلق قريباً» لمن يستلم بنفسه ولم يدفع: كان يصل من ينتظر التوصيل «يُرجى الاستلام»، والمدفوعُ لا تنتهي مهلتُه.
--   ⑤ وكلُّ تذكيرٍ في معاملةٍ فرعيّة: طلبٌ واحدٌ تعذّرت كتابتُه كان يوقف إلغاءَ ما انتهت مهلتُه عند الجميع.
-- 🪤 الأوقاتُ بيوم الرياض: يومُ الموعد ناقصُ عددٍ من الأيّام. ويومان للّحاق إن توقّفت المهمّة.
-- ═══════════════════════════════════════════════════════════════════════════

-- ⓪ حارسُ المختبر — هجرةُ إنتاج. ثمّ: ملفُّ v17.59 الأوّلُ قبله
DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
  END IF;
  IF to_regprocedure('taki_internal.booked_item(text,jsonb,text)') IS NULL THEN
    RAISE EXCEPTION '🔴 v17.59ب: شغّل v17_59_booked_item.sql أوّلاً — لم يُغيَّر شيء.';
  END IF;
END
$guard$;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL client_min_messages = warning;

CREATE TEMP TABLE v1759b_text (sig text PRIMARY KEY, was text, becomes text NOT NULL, acl text) ON COMMIT DROP;
INSERT INTO v1759b_text (sig, was, becomes) VALUES
  ('public.warn_expiring_bookings()', 'd6934583a938b0e51d31b588872e3f88', '86d5089e1ac0273a3250be15d885e8b0'),
  ('public.notify_shops_closing_soon()', '55f58b85ae1eb76da949bd8a31bb621d', '2d39e98625b3699e25cdc3948a219d0e'),
  ('public.taki_process_booking_expiry()', '17fdf9ead15a61c2cd961587ddfe0a7d', 'bc3cf87d88084181a4a6dd0f9ae41c86'),
  ('public.taki_order_reminders(integer)', NULL, 'a806ef3eecc762b239d0affe360ace7d');
DO $known$
DECLARE r record; v text;
BEGIN
  FOR r IN SELECT * FROM v1759b_text LOOP
    SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure(r.sig);
    IF v IS DISTINCT FROM r.was AND v IS DISTINCT FROM r.becomes THEN
      RAISE EXCEPTION '🔴 v17.59ب: نصُّ % غيرُ المعروف (%) — لم يُغيَّر شيء', r.sig, COALESCE(v, 'غيرُ موجود');
    END IF;
    UPDATE v1759b_text t SET acl = (SELECT p.proacl::text FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig)) WHERE t.sig = r.sig AND r.was IS NOT NULL;
  END LOOP;
END
$known$;

-- فهرسان صغيران: ما عند المتجر من طلباتٍ مفتوحة بترتيب موعدها، وما لم يؤكّده أحدٌ بترتيب حجزه
CREATE INDEX IF NOT EXISTS idx_bookings_store_open_expiry ON public.bookings (store_id, expiry_time, barcode) WHERE status IN ('pending', 'acknowledged');
CREATE INDEX IF NOT EXISTS idx_bookings_pending_booked    ON public.bookings (booked_at) WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.warn_expiring_bookings()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_now bigint := (EXTRACT(EPOCH FROM NOW())*1000)::bigint;
  v_count int := 0; r record; v_item text; v_left int;
  s jsonb; v_min int; v_failed int := 0; v_why text;
  v_day boolean := taki_internal.is_daytime(now());
BEGIN
  s := public.taki_msg_setting('booking_reminder');
  IF NOT COALESCE((s->>'enabled')::boolean, true) THEN RETURN 0; END IF;
  v_min := LEAST(GREATEST(COALESCE((s->>'minutes_before')::int, 15), 5), 240);
  FOR r IN SELECT b.* FROM public.bookings b
           WHERE b.status IN ('pending','acknowledged')
             AND COALESCE(b.expiry_warned,false) = false
             AND b.expiry_time > v_now
             -- v17.59 — سقفٌ ثابتٌ قبل الشرط التالي: بلا هذا السطر يُقرأ كلُّ طلبٍ مفتوحٍ على المنصّة كلَّ دقيقتين، ولو كان موعدُه بعد سنة.
             AND b.expiry_time <= v_now + 86400000
             -- v17.57 — ومن حُجز له يومين فأكثر يُذكَّر قبل انتهائه بيوم: ربعُ ساعةٍ في آخر شهرٍ لا تكفي للوصول.
             -- v17.59 — وهذا التذكيرُ نهاراً وحدَه (وما وقع ليلاً يصل في التاسعة صباحاً وقد بقي إحدى عشرة ساعةً فأكثر)، ولا يلحق من قيل له إن المتجر يغلق ولن يفتح قبل موعده.
             AND b.expiry_time <= v_now + CASE WHEN b.expiry_time - b.booked_at < 172800000 THEN v_min::bigint * 60000
                                               WHEN v_day AND NOT COALESCE(b.closing_warned,false) THEN 86400000 ELSE 0 END
             AND b.paid_at IS NULL
             AND NOT public.taki_autocancel_blocked(b.barcode, b.booked_at, b.expiry_time, b.paid_at IS NOT NULL)
  LOOP
    BEGIN
    SELECT NULLIF(btrim(COALESCE(r.booked_item->>'item_name', d.item_name)), '') INTO v_item FROM public.deals d WHERE d.id = r.deal_id;
    -- ما بقي فعلاً على هذا الحجز، لا المهلةُ المضبوطة. و`{minutes}` رقمٌ و`{minutes_text}` عددٌ مصوغٌ بلغة القارئ.
    v_left := GREATEST(1, ceil((r.expiry_time - v_now) / 60000.0))::int;
    PERFORM taki_internal.send_auto_message('booking_reminder', r.user_id,
      jsonb_build_object('minutes', v_left, 'minutes_num', v_left, 'item', COALESCE(v_item, 'العرض'),
                         'minutes_text', taki_internal.minutes_text(v_left, 'ar'),
                         'next', CASE WHEN r.fulfillment = 'delivery' THEN 'لم يُرسل المتجر طلبك بعد. راسله من صفحة الطلب، فإن انتهت المهلة قبل إرساله أُلغي الطلب تلقائياً.'
                                      ELSE 'توجّه للاستلام قبل الإلغاء التلقائي.' END),
      jsonb_build_object('minutes', v_left, 'minutes_num', v_left, 'item', COALESCE(v_item, 'your deal'),
                         'minutes_text', taki_internal.minutes_text(v_left, 'en'),
                         'next', CASE WHEN r.fulfillment = 'delivery' THEN 'The store has not sent your order yet. Message the store from the order page; if the time runs out before it is sent, the order is cancelled automatically.'
                                      ELSE 'Pick it up before it is cancelled automatically.' END),
      'booking', jsonb_build_object('audience','buyer','event','warning','barcode',r.barcode,'dealId',r.deal_id));
    UPDATE public.bookings SET expiry_warned = true WHERE barcode = r.barcode;
    v_count := v_count + 1;
    EXCEPTION WHEN OTHERS THEN v_failed := v_failed + 1; v_why := SQLSTATE;      -- v17.59 — طلبٌ تعذّر تذكيرُه لا يمنع من بعدَه
    END;
  END LOOP;
  IF v_failed > 0 THEN RAISE WARNING 'warn_expiring_bookings: % not sent (%)', v_failed, v_why; END IF;
  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_shops_closing_soon()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_now  bigint := (EXTRACT(EPOCH FROM NOW())*1000)::bigint;
  v_count int := 0; s record; r record; v_os jsonb; v_next jsonb; v_mins int; v_item text; v_shop text; v_until bigint; v_failed int := 0; v_why text;
BEGIN
  -- v17.59 — المتجرُ يُسأل مرّةً واحدة لا مرّةً لكلّ طلبٍ عنده. ولمن يستلم بنفسه ولم يدفع: المدفوعُ لا تنتهي مهلته، والتوصيلُ لا يذهب صاحبُه إلى المتجر.
  FOR s IN SELECT u.id, u.working_hours FROM public.users u
            WHERE u.working_hours IS NOT NULL
              AND u.id IN (SELECT b.store_id FROM public.bookings b
                            WHERE b.status IN ('pending','acknowledged')
                              AND COALESCE(b.closing_warned,false) = false
                              AND b.expiry_time > v_now
                              -- v17.57 — من بقي له أكثرُ من ثمانية أيّام يدركه يومُ عملٍ آخر حتماً (ساعاتُ المتجر أسبوعيّة): لا يُسأل عنه كلَّ مرّة.
                              AND b.expiry_time <= v_now + 691200000
                              AND b.paid_at IS NULL AND COALESCE(b.fulfillment, 'pickup') = 'pickup')
  LOOP
    v_os := public.store_is_open(s.working_hours);
    IF COALESCE((v_os->>'configured')::boolean,false)
       AND COALESCE((v_os->>'open')::boolean,false)
       AND (v_os->>'closes_in_min') IS NOT NULL THEN
      v_mins := (v_os->>'closes_in_min')::int;
      IF v_mins > 0 AND v_mins <= 60 THEN
        -- v17.57 — ومن يفتح له المتجرُ مرّةً أخرى، ويبقى له بعد فتحه ساعة، يُترك إلى آخر إغلاقٍ يسبق انتهاء مهلته.
        v_next := public.store_is_open(s.working_hours, now() + (v_mins + 1) * interval '1 minute');
        IF COALESCE((v_next->>'open')::boolean, false) THEN CONTINUE; END IF;
        v_until := LEAST(v_now + 691200000, COALESCE(v_now + (v_mins + 1 + (v_next->>'opens_in_min')::bigint) * 60000 + 3600000, v_now + 691200000));
        FOR r IN SELECT b.barcode, b.user_id, b.deal_id, b.booked_item FROM public.bookings b
                  WHERE b.store_id = s.id AND b.status IN ('pending','acknowledged')
                    AND COALESCE(b.closing_warned,false) = false
                    AND b.expiry_time > v_now AND b.expiry_time < v_until
                    AND b.paid_at IS NULL AND COALESCE(b.fulfillment, 'pickup') = 'pickup'
        LOOP
          BEGIN
          SELECT COALESCE(r.booked_item->>'item_name', d.item_name), d.shop_name INTO v_item, v_shop FROM public.deals d WHERE d.id = r.deal_id;
          INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
          VALUES (r.user_id,
            '🔔 محل ' || COALESCE(v_shop,'التاجر') || ' على وشك الإغلاق',
            '🔔 ' || COALESCE(v_shop,'The shop') || ' is about to close',
            'محل ' || COALESCE(v_shop,'التاجر') || ' سيغلق بعد ' || public.taki_ar_minutes(v_mins) || ' — يُرجى استلام طلب ' || COALESCE(v_item,'حجزك') || ' قبل الإغلاق.',
            COALESCE(v_shop,'The shop') || ' closes in ' || v_mins || ' minutes — please collect your order for ' || COALESCE(v_item,'your booking') || ' before it closes.',
            'booking', jsonb_build_object('audience','buyer','event','closing_soon','barcode',r.barcode,'dealId',r.deal_id), NOW());
          UPDATE public.bookings SET closing_warned = true WHERE barcode = r.barcode;
          v_count := v_count + 1;
          EXCEPTION WHEN OTHERS THEN v_failed := v_failed + 1; v_why := SQLSTATE;
          END;
        END LOOP;
      END IF;
    END IF;
  END LOOP;
  IF v_failed > 0 THEN RAISE WARNING 'notify_shops_closing_soon: % not sent (%)', v_failed, v_why; END IF;
  RETURN v_count;
END; $function$;

CREATE OR REPLACE FUNCTION public.taki_process_booking_expiry()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- v17.59 — كلُّ تذكيرٍ في معاملةٍ فرعيّة: طلبٌ واحدٌ تعذّرت كتابتُه كان يُسقط الدورةَ كلَّها فلا يُلغى طلبٌ انتهت مهلتُه في أيّ متجر.
  -- و«المتجر يغلق» قبل «باقٍ يوم»: من وصله الأوّلُ لا يصله الثاني في الدقيقة نفسِها.
  BEGIN PERFORM public.notify_shops_closing_soon(); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'notify_shops_closing_soon: %', SQLSTATE; END;
  BEGIN PERFORM public.warn_expiring_bookings();    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'warn_expiring_bookings: %', SQLSTATE; END;
  PERFORM public.expire_due_bookings();
END; $function$;

CREATE OR REPLACE FUNCTION public.taki_order_reminders(p_limit integer DEFAULT 1000)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  -- موعدُ كلّ تذكيرٍ يُحسب من الطلب نفسِه: يومُ انتهاء مهلته ناقصُ عددٍ من الأيّام. فلا عمودَ ولا كتابةَ على الطلب،
  -- ومن مُدّت مهلتُه أو قُصّرت حُسب موعدُه من جديد وحدَه. وما أُرسل يُسجَّل سطراً واحداً لكلّ شخصٍ في taki_told: لا رسالتين
  -- في يومٍ واحد. ويومان للّحاق إن توقّفت المهمّة.
  c_day    constant bigint := 86400000;
  v_day0   bigint := (EXTRACT(EPOCH FROM date_trunc('day', now() AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh') * 1000)::bigint;
  v_far    int; v_old int; v_count int := 0; v_left int; v_open int; v_hours numeric; r record; o record;
  v_ar text; v_en text; v_item_ar text; v_item_en text; v_day_ar text; v_day_en text; v_b public.bookings%ROWTYPE; v_done boolean; v_failed int := 0; v_why text;
BEGIN
  IF NOT taki_internal.is_daytime(now())
     OR NOT COALESCE((public.taki_msg_setting('booking_reminder')->>'enabled')::boolean, true) THEN RETURN 0; END IF;

  -- ── المشتري ──
  SELECT ((max(b.expiry_time) - v_day0) / c_day)::int INTO v_far FROM public.bookings b WHERE b.status IN ('pending','acknowledged');
  FOR r IN
    WITH step(n) AS (                          -- كم يوماً قبل الموعد، وسالبُها بعده (للمدفوع وحدَه: لا يُلغى تلقائياً)
      SELECT unnest(ARRAY[7, 30, 90, 180, -1, -31, -61]) UNION ALL SELECT generate_series(365, COALESCE(v_far, 0) + 2, 365)
    )
    SELECT DISTINCT ON (b.user_id) b.user_id, b.barcode, b.deal_id, b.expiry_time, b.fulfillment, b.paid_at, COALESCE(b.booked_item->>'item_name', d.item_name) AS item, COALESCE(NULLIF(btrim(m.shop), ''), d.shop_name) AS shop
      FROM step s
      CROSS JOIN LATERAL (
        SELECT x.*, s.n - floor((x.expiry_time - v_day0)::numeric / c_day)::int AS late        -- كم يوماً مضى على موعد التذكير (0 إلى 2)
          FROM public.bookings x
         WHERE x.status IN ('pending','acknowledged')
           AND x.expiry_time >= v_day0 + (s.n - 2) * c_day AND x.expiry_time < v_day0 + (s.n + 1) * c_day
           AND CASE WHEN s.n < 0 THEN x.paid_at IS NOT NULL
                    ELSE x.paid_at IS NULL AND x.expiry_time - x.booked_at > 2 * s.n * c_day END                -- ولا يُذكَّر قبل أن يمضي نصفُ مدّته
           AND COALESCE(x.refund_state, 'failed') = 'failed'
      ) b
      JOIN public.users u ON u.id = b.user_id  AND u.deleted_at IS NULL AND NOT COALESCE(u.is_suspended, false)
      JOIN public.users m ON m.id = b.store_id AND m.deleted_at IS NULL AND NOT COALESCE(m.is_suspended, false)
      LEFT JOIN public.deals d ON d.id = b.deal_id
      LEFT JOIN public.taki_told t ON t.what = 'order_reminder' AND t.about = b.user_id
     WHERE (t.at IS NULL OR t.at < to_timestamp((v_day0 - b.late * c_day) / 1000.0))
       AND (COALESCE(b.fulfillment, 'pickup') = 'pickup' OR NOT public.taki_delivery_hold_stopped(b.barcode))      -- انطلق المندوب: لا يُذكَّر بما هو في الطريق
     ORDER BY b.user_id, (b.paid_at IS NOT NULL), b.expiry_time, b.barcode
     LIMIT GREATEST(1, p_limit)
  LOOP
    BEGIN
      IF NOT public.taki_tell_once('order_reminder', r.user_id, interval '12 hours') THEN CONTINUE; END IF;
      SELECT count(*) INTO v_open FROM public.bookings b WHERE b.user_id = r.user_id AND b.status IN ('pending','acknowledged');
      v_ar := CASE WHEN v_open > 1 THEN ' طلباتك المفتوحة الآن: ' || v_open || '.' ELSE '' END;
      v_en := CASE WHEN v_open > 1 THEN ' Your open orders now: ' || v_open || '.' ELSE '' END;
      v_item_ar := COALESCE(NULLIF(btrim(r.item), ''), 'العرض');
      v_item_en := COALESCE(NULLIF(btrim(r.item), ''), 'your deal');
      IF r.paid_at IS NULL THEN
        v_left := ((r.expiry_time - v_day0) / c_day)::int;
        v_day_ar := taki_internal.day_text(to_timestamp(r.expiry_time / 1000.0), 'ar');
        v_day_en := taki_internal.day_text(to_timestamp(r.expiry_time / 1000.0), 'en');
        PERFORM taki_internal.send_auto_message('booking_reminder', r.user_id,
          jsonb_build_object('minutes', v_left * 1440, 'minutes_num', v_left * 1440, 'item', v_item_ar, 'minutes_text', public.taki_ar_days(v_left),
                             'next', CASE WHEN r.fulfillment = 'delivery' THEN 'لم يُرسل المتجر طلبك بعد. راسله من صفحة الطلب، فإن لم يُرسله حتى ' || v_day_ar || ' أُلغي تلقائياً.'
                                          ELSE 'محجوز لك حتى ' || v_day_ar || '، وبعده يُلغى تلقائياً.' END || v_ar),
          jsonb_build_object('minutes', v_left * 1440, 'minutes_num', v_left * 1440, 'item', v_item_en, 'minutes_text', taki_internal.en_days(v_left),
                             'next', CASE WHEN r.fulfillment = 'delivery' THEN 'The store has not sent your order yet. Message the store from the order page; if it is not sent by ' || v_day_en || ', the order is cancelled automatically.'
                                          ELSE 'It is held for you until ' || v_day_en || ', then it is cancelled automatically.' END || v_en),
          'booking', jsonb_build_object('audience','buyer','event','order_reminder','barcode',r.barcode,'dealId',r.deal_id));
      ELSE
        SELECT * INTO v_b FROM public.bookings WHERE barcode = r.barcode;
        v_done := public.taki_self_close_opens_at(v_b) <= (EXTRACT(EPOCH FROM now()) * 1000)::bigint;      -- هل يظهر له زرُّ «استلمت طلبي» الآن؟
        INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
        VALUES (r.user_id,
          CASE WHEN r.fulfillment = 'delivery' THEN '📦 هل وصلك طلبك المدفوع؟' ELSE '📦 طلبك المدفوع ما زال ينتظرك' END,
          CASE WHEN r.fulfillment = 'delivery' THEN '📦 Has your paid order arrived?' ELSE '📦 Your paid order is still waiting for you' END,
          CASE WHEN r.fulfillment = 'delivery'
               THEN 'طلب ' || v_item_ar || ' مدفوع، ولم يُسجَّل إرساله بعد. راسل ' || COALESCE(r.shop, 'المتجر') || ' من صفحة الطلب.'
               ELSE 'طلب ' || v_item_ar || ' مدفوع ومحفوظ لك في ' || COALESCE(r.shop, 'المتجر') || '، ولا يُلغى تلقائياً.' || CASE WHEN v_done THEN ' وإن كنت استلمته فاضغط «استلمت طلبي» في صفحة الطلب.' ELSE '' END END || v_ar,
          CASE WHEN r.fulfillment = 'delivery'
               THEN 'Your order for ' || v_item_en || ' is paid but not marked as sent yet. Message ' || COALESCE(r.shop, 'the store') || ' from the order page.'
               ELSE 'Your order for ' || v_item_en || ' is paid and kept for you at ' || COALESCE(r.shop, 'the store') || '. It is never cancelled automatically.' || CASE WHEN v_done THEN ' If you already have it, tap "I received my order" on the order page.' ELSE '' END END || v_en,
          'booking', jsonb_build_object('audience','buyer','event','order_reminder','barcode',r.barcode,'dealId',r.deal_id), now());
      END IF;
      v_count := v_count + 1;
    EXCEPTION WHEN OTHERS THEN
      v_failed := v_failed + 1; v_why := SQLSTATE;      -- شخصٌ تعذّر إبلاغُه لا يمنع من بعدَه. والرمزُ وحده: نصُّ الخطأ قد يحمل بيانات
    END;
  END LOOP;

  -- ── المتجر: ملخّصٌ واحد في اليوم على الأكثر، ولا يصل إلا إذا بلغ طلبٌ عنده موعداً جديداً ──
  SELECT LEAST(((v_day0 - min(b.booked_at)) / c_day)::int + 1, 3650) INTO v_old FROM public.bookings b WHERE b.status = 'pending';
  FOR r IN
    WITH due AS (
      -- (أ) لم يؤكّده المتجر: بعد يومٍ، ثمّ ثلاثة، ثمّ سبعة، ثمّ كلَّ ثلاثين
      SELECT x.store_id, ((v_day0 - 1 - x.booked_at) / c_day + 1)::int - s.n AS late
        FROM (SELECT unnest(ARRAY[1, 3, 7]) AS n UNION ALL SELECT generate_series(30, COALESCE(v_old, 0), 30)) s
        JOIN LATERAL (SELECT b.store_id, b.booked_at FROM public.bookings b
                       WHERE b.status = 'pending' AND b.booked_at >= v_day0 - (s.n + 2) * c_day AND b.booked_at < v_day0 - (s.n - 1) * c_day
                         AND b.expiry_time - b.booked_at >= 2 * c_day) x ON true
      UNION ALL
      -- (ب) ينتهي موعدُه: قبل ثلاثة أيّام (لمن حُجز أسبوعاً فأكثر)، وقبل يوم (ليومين فأكثر)
      SELECT x.store_id, s.n - ((x.expiry_time - v_day0) / c_day)::int
        FROM (VALUES (3, 7), (1, 2)) s(n, w)
        JOIN LATERAL (SELECT b.store_id, b.expiry_time FROM public.bookings b
                       WHERE b.status IN ('pending','acknowledged') AND b.paid_at IS NULL
                         AND b.expiry_time >= v_day0 + GREATEST(s.n - 2, 0) * c_day AND b.expiry_time < v_day0 + (s.n + 1) * c_day
                         AND b.expiry_time - b.booked_at >= s.w * c_day) x ON true
      UNION ALL
      -- (ج) مدفوعٌ مضى موعدُه ولم يُسلَّم: بعد يوم، ثمّ كلَّ ثلاثين يوماً إلى سنة
      SELECT x.store_id, s.n - floor((x.expiry_time - v_day0)::numeric / c_day)::int
        FROM (SELECT -1 - 30 * g AS n FROM generate_series(0, 12) g) s
        JOIN LATERAL (SELECT b.store_id, b.expiry_time FROM public.bookings b
                       WHERE b.status IN ('pending','acknowledged') AND b.paid_at IS NOT NULL AND COALESCE(b.refund_state, 'failed') = 'failed'
                         AND b.expiry_time >= v_day0 + (s.n - 2) * c_day AND b.expiry_time < v_day0 + (s.n + 1) * c_day) x ON true
    )
    SELECT d.store_id, min(d.late) AS late
      FROM due d
      JOIN public.users m ON m.id = d.store_id AND m.deleted_at IS NULL AND NOT COALESCE(m.is_suspended, false)
      LEFT JOIN public.taki_told t ON t.what = 'orders_digest' AND t.about = d.store_id
     WHERE t.at IS NULL OR t.at < to_timestamp((v_day0 - d.late * c_day) / 1000.0)
     GROUP BY d.store_id
     LIMIT GREATEST(1, p_limit)
  LOOP
    BEGIN
      IF NOT public.taki_tell_once('orders_digest', r.store_id, interval '12 hours') THEN CONTINUE; END IF;
      SELECT count(*) FILTER (WHERE b.status = 'pending' AND b.booked_at < v_day0) AS waiting,
             min(b.booked_at) FILTER (WHERE b.status = 'pending') AS oldest,
             count(*) FILTER (WHERE b.paid_at IS NULL AND b.expiry_time >= v_day0 AND b.expiry_time < v_day0 + 4 * c_day) AS ending,
             count(*) FILTER (WHERE b.paid_at IS NOT NULL AND b.expiry_time < v_day0 AND COALESCE(b.refund_state, 'failed') = 'failed') AS overdue,
             (array_agg(b.barcode ORDER BY (b.paid_at IS NULL AND b.expiry_time < v_day0 + 4 * c_day) DESC, (b.status = 'pending') DESC, b.expiry_time, b.barcode))[1] AS barcode
        INTO o
        FROM public.bookings b WHERE b.store_id = r.store_id AND b.status IN ('pending','acknowledged');
      IF o.waiting + o.ending + o.overdue = 0 THEN CONTINUE; END IF;
      INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
      VALUES (r.store_id, '📋 طلبات مفتوحة تنتظرك', '📋 Open orders waiting for you',
        concat_ws(' ',
          CASE WHEN o.waiting > 0 THEN 'بانتظار تأكيدك: ' || o.waiting || '، أقدمها من ' || taki_internal.day_text(to_timestamp(o.oldest / 1000.0), 'ar') || '.' END,
          CASE WHEN o.ending  > 0 THEN 'يقترب انتهاء موعدها: ' || o.ending || '.' END,
          CASE WHEN o.overdue > 0 THEN 'مدفوعة مضى موعدها ولم تُسلَّم: ' || o.overdue || '.' END),
        concat_ws(' ',
          CASE WHEN o.waiting > 0 THEN 'Waiting for your confirmation: ' || o.waiting || ', oldest from ' || taki_internal.day_text(to_timestamp(o.oldest / 1000.0), 'en') || '.' END,
          CASE WHEN o.ending  > 0 THEN 'Ending soon: ' || o.ending || '.' END,
          CASE WHEN o.overdue > 0 THEN 'Paid, past their date and not handed over: ' || o.overdue || '.' END),
        'booking', jsonb_build_object('audience','seller','event','orders_digest','barcode',o.barcode), now());
      v_count := v_count + 1;
    EXCEPTION WHEN OTHERS THEN
      v_failed := v_failed + 1; v_why := SQLSTATE;
    END;
  END LOOP;

  -- ── موعدٌ اختاره المتجرُ لمهلة الاستلام ومضى: عادت مهلتُه إلى الساعات، ولم يكن يعلم إلا إذا فتح البطاقة ──
  FOR r IN SELECT sp.store_id, sp.hold_pickup_until AS until FROM public.store_profiles sp
             JOIN public.users m ON m.id = sp.store_id AND m.deleted_at IS NULL AND NOT COALESCE(m.is_suspended, false)
            WHERE sp.hold_pickup_until <= now() AND sp.hold_pickup_until > now() - interval '2 days' LIMIT GREATEST(1, p_limit)
  LOOP
    BEGIN
      IF NOT public.taki_tell_once('hold_until_passed', r.store_id, interval '3 days') THEN CONTINUE; END IF;
      v_hours := public.taki_booking_hold_hours('pickup', r.store_id);
      v_ar := CASE WHEN v_hours >= 48 AND v_hours % 24 = 0 THEN public.taki_ar_days((v_hours / 24)::int) ELSE taki_internal.minutes_text((v_hours * 60)::int, 'ar') END;
      v_en := CASE WHEN v_hours >= 48 AND v_hours % 24 = 0 THEN taki_internal.en_days((v_hours / 24)::int) ELSE taki_internal.minutes_text((v_hours * 60)::int, 'en') END;
      INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
      VALUES (r.store_id, '⏳ انتهى الموعد الذي حدّدته لمهلة الاستلام', '⏳ The pickup date you had set has passed',
        'كان كل طلب استلام يبقى محجوزاً حتى ' || taki_internal.day_text(r.until, 'ar') || '. ومن الآن يبقى كل طلب جديد محجوزاً ' || v_ar || '. ولتغييرها افتح «لوحتي» ثم بطاقة «كم من الوقت سيبقى الطلب محجوزاً للمشتري؟».',
        'Every pickup order was held until ' || taki_internal.day_text(r.until, 'en') || '. From now on each new order is held for ' || v_en || '. To change it, open "Dashboard", then the card "How long will the order stay held for the buyer?".',
        'system', jsonb_build_object('audience','seller','event','hold_until_passed','actionUrl','/seller'), now());
      v_count := v_count + 1;
    EXCEPTION WHEN OTHERS THEN
      v_failed := v_failed + 1; v_why := SQLSTATE;
    END;
  END LOOP;
  IF v_failed > 0 THEN RAISE WARNING 'taki_order_reminders: % not sent (%)', v_failed, v_why; END IF;
  RETURN v_count;
END;
$function$;
REVOKE ALL ON FUNCTION public.taki_order_reminders(integer) FROM PUBLIC, anon, authenticated;

-- كلَّ عشر دقائق (ولا تعمل الدالّةُ إلا نهاراً): ألفُ شخصٍ في المرّة، ومن بقي في التالية
DO $job$
DECLARE n integer := (SELECT count(*) FROM cron.job j WHERE j.command ~ '\mtaki_order_reminders\M');
BEGIN
  IF n = 0 THEN PERFORM cron.schedule('taki-order-reminders', '*/10 * * * *', 'SELECT public.taki_order_reminders();'); END IF;
END
$job$;

DO $verify$
DECLARE r record; v text;
BEGIN
  FOR r IN SELECT * FROM v1759b_text LOOP
    SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure(r.sig);
    IF v IS DISTINCT FROM r.becomes THEN RAISE EXCEPTION '🔴 v17.59ب: لم يُكتب نصُّ % كما جُرِّب (%)', r.sig, v; END IF;
    IF r.was IS NOT NULL AND (SELECT p.proacl::text FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig)) IS DISTINCT FROM r.acl THEN
      RAISE EXCEPTION '🔴 v17.59ب: صلاحيّاتُ % ليست كما كانت', r.sig;
    END IF;
  END LOOP;
  IF has_function_privilege('authenticated', 'public.taki_order_reminders(integer)', 'EXECUTE') OR has_function_privilege('anon', 'public.taki_order_reminders(integer)', 'EXECUTE') THEN
    RAISE EXCEPTION '🔴 v17.59ب: مهمّةُ التذكير مفتوحةٌ للعميل';
  END IF;
  IF (SELECT count(*) FROM cron.job j WHERE j.command ~ '\mtaki_order_reminders\M') <> 1 THEN RAISE EXCEPTION '🔴 v17.59ب: مهمّةُ التذكير ليست واحدة'; END IF;
  IF (SELECT count(*) FROM pg_index i WHERE i.indrelid = 'public.bookings'::regclass AND i.indisvalid AND i.indexrelid IN (to_regclass('public.idx_bookings_store_open_expiry'), to_regclass('public.idx_bookings_pending_booked'))) <> 2 THEN
    RAISE EXCEPTION '🔴 v17.59ب: الفهرسان ليسا كما يجب';
  END IF;
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'النصوص المكتوبة', (SELECT count(*)::text FROM v1759b_text t JOIN pg_proc p ON p.oid = to_regprocedure(t.sig) AND md5(p.prosrc) = t.becomes) || ' من ' || (SELECT count(*) FROM v1759b_text)),
  (2, 'مهمّة التذكير', (SELECT j.schedule || CASE WHEN j.active THEN '' ELSE ' (موقوفة)' END FROM cron.job j WHERE j.command ~ '\mtaki_order_reminders\M')),
  (3, 'طلبات مفتوحة الآن', (SELECT count(*)::text FROM public.bookings WHERE status IN ('pending','acknowledged')))
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
