\set ON_ERROR_STOP on
-- ═════════════════════════════════════════════════════════════════════
-- v17.54 — ما حذفه صاحبُه من إشعاراته لا يعود إليه، ولا تبقى منه نسخةٌ في صفٍّ آخر
-- ═════════════════════════════════════════════════════════════════════
-- زرُّ الحذف كان يحذف الصفَّ من الجدول حقّاً. وهذه تُصلح ما حوله:
-- ① تذكيرُ التقييم كان يعرف أنّه أُرسل من وجود الإشعار، فمن حذفه وصله من جديد. صار ختماً على الطلب.
-- ② وقاعدةُ تنبيهٍ جديدة كانت تعيد ما طابق القواعدَ القديمة والمتاجرَ المتابَعة. صارت ترسل ما يطابقها وحدها ممّا يُحجز
--    الآن: لا عرضاً فات وقتُه أو نفد، ولا عرضَ متجرٍ حظره، ولا ما تُعلنه بعدها مهمّةُ «قريباً».
-- ③ والإنذارُ يخرج من صفّ انتظاره حين يُسلَّم (وهو باقٍ في سجلّ الإنذارات).
-- ④ ونسخةُ البريد الذي أُرسل تُحذف بعد أسبوعين.
-- ⑤ وتذكيرُ «جهّز متجرك» وتنبيهاتُ المدير كانت تعود في الدورة التالية لمن حذفها. صار وقتُ الإرسال يُحفظ وحده (سطرٌ قصيرٌ في taki_told).
-- ⑥ وكلُّ إشعارٍ يذهب بعد تسعين يوماً، قُرئ أو لم يُقرأ، كما تقول صفحةُ الخصوصيّة.
-- ⑦ وإعلانُ المدير (مسابقةٌ جديدة، بابُ موسم) كان يصل بالعربيّة وحدها لمن اختار الإنجليزيّة.
-- ⑧ وفهرسٌ مكرَّر (user_id) يُحذف: الفهرسُ (user_id, created_at) يغني عنه، وكان يُكتب مع كلّ إشعار.
--
-- 🪤 لا يُستدلّ على «أُرسل من قبل» بوجود إشعار: لصاحبه أن يحذفه متى شاء. الختمُ على ما أُرسل من أجله.
-- 🪤 ختمُ التذكير لا يكتبه المتصفّح: tr_client_write_bookings يعيده كما كان، مثلَ ختم سؤال التقييم.
-- ═════════════════════════════════════════════════════════════════════

-- ⓪ حارسُ المختبر — هجرةُ إنتاج
DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
  END IF;
END
$guard$;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL client_min_messages = warning;

-- النصوصُ كما كانت أو كما تكتبها هذه الهجرة — ونصٌّ ثالثٌ على الخادم، ولو كان أحدث، يوقفها بلا تغيير.
CREATE TEMP TABLE v1754_known (sig text, was text, now text) ON COMMIT DROP;
INSERT INTO v1754_known VALUES
      ('public.admin_broadcast_notification(text,text,text,text,jsonb,boolean,boolean)', '57ddbc467a3bf56b24f768d46e0f6346', '10d0bdbe0744ff7d53b610114fa58c85'),
      ('public.enqueue_rating_reminders()', 'f45b023cc9b33534876d11f868760cfc', 'de674a958ef41f0112082a8a44817c32'),
      ('public.expire_due_bookings()', 'd12f84078afb9ac0c63a01d03b41f999', '6c2ac65d3ba6deaa4a1e66a2b2f5932f'),
      ('public.handle_smart_alerts_backfill()', '4e475ebb16b318edb3bcbcc504314dd7', '26cf645d3d0868cd9133394f64449534'),
      ('public.taki_complaint_escalation()', 'f6f8e7fee194f7eea4fd1695aa2ce532', 'e89a865d47d7e6f4a9222b1c045437ea'),
      ('public.taki_deliver_warnings()', 'c47c216056a585172dbf825e8a086d74', '51da7e7b500df6f01d938b9ad750c105'),
      ('public.taki_merchant_setup_reminders()', '08ec703d6d2bd9297227fcbf1c347a0e', 'f7620dade6e24f839f75a8b8f31580aa'),
      ('public.taki_prune_notifications(integer)', '890f8ae65b28acdfae0170159590762c', '5125e97d1147c9fb047892b701c0d36d'),
      ('public.taki_subscription_maintenance()', '459c130372b58c4795049c7a319fe8c7', '1c1be5ecb0835453c731e45d6bb0fffd'),
      ('public.taki_verification_sla_alert()', '15677cddd713e4f60d11a1ecfc55fec3', '89c806e8c55ae4c17f6017051f8d1290'),
      ('public.taki_wathq_collect(integer)', '9db83dd3a8782e4cc8b4e1839cd4f013', '3960d79b64de06489ba499995e4305ec'),
      ('public.tr_client_write_bookings()', '1242b8eee949c82a0b9f3e3fe4091cc3', '3dfe3dcb644c15d35b759264c912bce5');
DO $known$
DECLARE r record;
BEGIN
  FOR r IN SELECT k.sig, md5(p.prosrc) AS h FROM v1754_known k LEFT JOIN pg_proc p ON p.oid = to_regprocedure(k.sig)
            WHERE md5(p.prosrc) IS DISTINCT FROM k.was AND md5(p.prosrc) IS DISTINCT FROM k.now
  LOOP RAISE EXCEPTION '🔴 v17.54: نصُّ % غيرُ المعروف (%) — لم يُغيَّر شيء', r.sig, COALESCE(r.h, 'غيرُ موجود'); END LOOP;
END
$known$;

-- ═══ ① تذكيرُ التقييم: ختمٌ على الطلب ═══
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS rating_reminded_at timestamptz;
COMMENT ON COLUMN public.bookings.rating_reminded_at IS 'v17.54 — متى ذُكِّر المشتري بتقييم هذا الطلب (مرّةً واحدة، ولو حذف التذكير)';
UPDATE public.bookings b SET rating_reminded_at = n.at
  FROM (SELECT x.meta_data->>'ratingReminder' AS code, x.user_id, max(x.created_at) AS at
          FROM public.notifications x WHERE x.meta_data ? 'ratingReminder' GROUP BY 1, 2) n
 WHERE b.barcode = n.code AND b.user_id = n.user_id AND b.rating_reminded_at IS NULL;
-- ومن حُذف تذكيرُه قبل هذه الهجرة: المهمّةُ تعمل كلَّ يومٍ في العاشرة بالتوقيت العالميّ وتُذكِّر بعد يوم، فما أُتمّ
-- قبل آخر عملٍ لها بيومٍ ذُكِّر صاحبُه.
UPDATE public.bookings SET rating_reminded_at = now()
 WHERE status = 'completed' AND rating_reminded_at IS NULL AND completed_at >= now() - interval '3 days'
   AND completed_at <= date_trunc('day', now() AT TIME ZONE 'UTC' - interval '10 hours') AT TIME ZONE 'UTC' + interval '10 hours' - interval '1 day';

CREATE OR REPLACE FUNCTION public.tr_client_write_bookings()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_now    bigint := (EXTRACT(epoch FROM now()) * 1000)::bigint;
    v_store  text;
    v_booked bigint;
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.acknowledged_at := OLD.acknowledged_at;
        NEW.prep_time := OLD.prep_time;
        NEW.expiry_warned := OLD.expiry_warned;
        NEW.closing_warned := OLD.closing_warned;
        NEW.restocked_qty := OLD.restocked_qty;
        NEW.refund_restock := OLD.refund_restock;
        NEW.rating_prompt_at := OLD.rating_prompt_at;
        NEW.rating_reminded_at := OLD.rating_reminded_at;
        RETURN NEW;
    END IF;

    SELECT d.store_id INTO v_store FROM public.deals d WHERE d.id = NEW.deal_id;
    NEW.store_id := COALESCE(v_store, NEW.store_id);
    NEW.booked_quantity := GREATEST(COALESCE(NEW.booked_quantity, 1), 1);
    -- إعادةُ إرسال الطلب نفسِه (`upsert`) تحمل وقتَه المحفوظ، وساعةُ جهازٍ بعيدةٌ عن الخادم لا تُحسب منها المهلة
    SELECT b.booked_at INTO v_booked FROM public.bookings b WHERE b.barcode = NEW.barcode;
    IF v_booked IS NOT NULL THEN
        NEW.booked_at := v_booked;
    ELSIF NEW.booked_at IS NULL OR NEW.booked_at NOT BETWEEN v_now - 300000 AND v_now + 300000 THEN
        NEW.booked_at := v_now;
    END IF;
    NEW.created_at := now();
    NEW.source := 'web';
    NEW.expiry_warned := false;
    NEW.closing_warned := false;
    NEW.restocked_qty := 0;
    NEW.refund_state := NULL;
    NEW.refund_claimed_at := NULL;
    NEW.refunded_at := NULL;
    NEW.refund_ref := NULL;
    NEW.refund_amount := NULL;
    NEW.refund_reason := NULL;
    NEW.refund_by := NULL;
    NEW.refund_restock := NULL;
    NEW.rating_prompt_at := NULL;
    NEW.rating_reminded_at := NULL;
    RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.enqueue_rating_reminders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_n int := 0;
BEGIN
  -- v17.54 — «ذُكِّر من قبل» ختمٌ على الطلب، لا وجودُ الإشعار: من حذف التذكيرَ لا يصله من جديد.
  WITH due AS (
    SELECT b.barcode
      FROM public.bookings b
     WHERE b.status = 'completed'
       AND b.completed_at >= now() - interval '3 days'
       AND b.completed_at <= now() - interval '1 day'
       AND b.user_id IS NOT NULL
       AND b.rating_reminded_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.ratings r WHERE r.user_id = b.user_id AND r.store_id = b.store_id AND r.deleted_at IS NULL)
     ORDER BY b.completed_at
     LIMIT 200
       FOR UPDATE OF b SKIP LOCKED
  ), marked AS (
    UPDATE public.bookings b SET rating_reminded_at = now() FROM due WHERE b.barcode = due.barcode
    RETURNING b.barcode, b.user_id, b.deal_id, b.store_id
  ), ins AS (
    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    SELECT m.user_id, '⭐ كيف كانت تجربتك؟', '⭐ How was your experience?',
           'قيّم ' || s.shop_name || ' في دقيقة — تقييمك يساعد غيرك على الاختيار.',
           'Rate ' || s.shop_name || ' in under a minute — your rating helps other buyers choose.',
           'rating',
           jsonb_build_object('audience', 'buyer', 'barcode', m.barcode, 'dealId', m.deal_id, 'storeId', m.store_id,
                              'ratingReminder', m.barcode, 'actionUrl', '/bookings?barcode=' || m.barcode)
      FROM marked m
      LEFT JOIN public.deals d ON d.id = m.deal_id
      LEFT JOIN public.users u ON u.id = m.store_id
      CROSS JOIN LATERAL (SELECT COALESCE(d.shop_name, NULLIF(u.shop, ''), u.name, 'المتجر') AS shop_name) s
    RETURNING 1
  )
  SELECT count(*) INTO v_n FROM ins;
  RETURN v_n;
END
$function$;

-- ═══ ② القاعدةُ الجديدة وحدها ═══
CREATE OR REPLACE FUNCTION public.handle_smart_alerts_backfill()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    deal_rec        public.deals;
    deal_region_id  TEXT;
    deal_city_id    TEXT;
    deal_lat        DOUBLE PRECISION;
    deal_lng        DOUBLE PRECISION;
    nearest_row     public.sa_cities_geo;
    added           JSONB;   -- القواعدُ التي أُضيفت الآن وحدها
    cutoff_ms       BIGINT;
BEGIN
    IF NEW.smart_alerts IS NULL
       OR jsonb_typeof(NEW.smart_alerts) <> 'array'
       OR jsonb_array_length(NEW.smart_alerts) = 0
    THEN
        RETURN NEW;
    END IF;

    SELECT jsonb_agg(new_rule) INTO added FROM jsonb_array_elements(NEW.smart_alerts) AS new_rule
     WHERE NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(OLD.smart_alerts, '[]'::jsonb)) AS old_rule
        WHERE old_rule = new_rule
     );
    IF added IS NULL THEN
        RETURN NEW;
    END IF;

    cutoff_ms := (EXTRACT(EPOCH FROM (NOW() - INTERVAL '7 days')) * 1000)::BIGINT;

    FOR deal_rec IN
        SELECT * FROM public.deals
        WHERE status = 'active'
          AND created_at > cutoff_ms
          AND store_id <> NEW.id
          AND NOT (store_id = ANY(COALESCE(NEW.blocked_merchants, ARRAY[]::TEXT[])))
          -- v17.41 — ولا يُقترَح عرضُ متجرٍ موقوفٍ أو محذوف
          AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = deals.store_id
                           AND (COALESCE(u.is_suspended, false) OR u.deleted_at IS NOT NULL))
          -- v17.54 — وما لم يُعلَن بعدُ عن قرب بدايته تُعلنه للجميع مهمّتُه (`taki_dispatch_coming_soon_window`):
          --          كان يُنبَّه به هنا قبلها، فإن حذفه وصله ثانيةً
          AND (coming_soon_notified_at IS NOT NULL OR COALESCE(starts_at, 0) <= (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT)
          -- ولا عرضٌ فات وقتُه أو نفد: حالُه تبقى `active` حتى يفتح متجرُه التطبيق
          AND (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT <= public.taki_deal_expiry_ms(starts_at, created_at, expires_in_minutes)
          AND NOT COALESCE(sold_out, false)
          AND (COALESCE(is_unlimited, false) OR COALESCE(initial_quantity, 0) <= 0 OR quantity > 0)
          -- ولا متجرٌ حظر هذا المشتري، كما في النشر نفسِه
          AND NOT EXISTS (SELECT 1 FROM public.user_blocks ub WHERE ub.blocker_id = deals.store_id AND ub.blocked_id = NEW.id)
        ORDER BY created_at DESC
        LIMIT 200
    LOOP
        deal_region_id := deal_rec.region;
        deal_city_id   := deal_rec.city;
        deal_lat       := deal_rec.map_lat;
        deal_lng       := deal_rec.map_lng;

        IF deal_region_id IS NULL OR deal_city_id IS NULL THEN
            SELECT l.city_id, c.region_id,
                   COALESCE(deal_lat, l.lat),
                   COALESCE(deal_lng, l.lng)
            INTO deal_city_id, deal_region_id, deal_lat, deal_lng
            FROM public.locations l
            LEFT JOIN public.cities c ON c.id = l.city_id
            WHERE l.id = deal_rec.location_id;
        END IF;
        IF (deal_region_id IS NULL OR deal_city_id IS NULL)
           AND deal_lat IS NOT NULL AND deal_lng IS NOT NULL
        THEN
            SELECT * INTO nearest_row FROM public.find_nearest_sa_city(deal_lat, deal_lng);
            IF nearest_row.city_id IS NOT NULL THEN
                deal_region_id := COALESCE(deal_region_id, nearest_row.region_id);
                deal_city_id   := COALESCE(deal_city_id,   nearest_row.city_id);
            END IF;
        END IF;

        PERFORM public.taki_dispatch_smart_alert(
            NEW.id,
            -- v17.54 — القواعدُ القديمة والمتاجرُ المتابَعة وصل تنبيهُها عند النشر، فلا يُعاد ما حذفه صاحبُه منها إلّا إن طلبته القاعدةُ الجديدةُ نفسُها
            NULL,
            added,
            deal_rec,
            deal_region_id, deal_city_id,
            deal_lat, deal_lng,
            TRUE
        );
    END LOOP;

    RETURN NEW;
END;
$function$;

-- ═══ ③ ما سُلِّم يخرج من صفّه ═══
CREATE OR REPLACE FUNCTION public.taki_deliver_warnings()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- v17.54 — ما سُلِّم يخرج من الصفّ في الخطوة نفسِها: لا يُسلَّم مرّتين ولا تبقى منه نسخة. والإنذارُ نفسُه في user_warnings.
  WITH due AS (
    DELETE FROM public.pending_warnings p
     WHERE p.id IN (SELECT q.id FROM public.pending_warnings q
                     WHERE q.sent_at IS NULL AND q.deliver_at <= now()
                     ORDER BY q.deliver_at LIMIT 50 FOR UPDATE SKIP LOCKED)
    RETURNING p.user_id, p.message, p.message_en
  )
  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  SELECT due.user_id, '⚠️ تنبيه من إدارة تاكي', '⚠️ Warning from TAKI', due.message, COALESCE(due.message_en, due.message), 'system',
         jsonb_build_object('audience', 'user', 'admin_warning', TRUE)
    FROM due;
END
$function$;
CREATE TEMP TABLE v1754_was ON COMMIT DROP AS SELECT count(*) AS warnings FROM public.pending_warnings WHERE sent_at IS NOT NULL;
DELETE FROM public.pending_warnings WHERE sent_at IS NOT NULL;

-- ═══ ④ نسخُ البريد المنتهية ═══
-- أبعدُ من يقرأ الصفَّ ينظر إلى يومين (سقفُ البريد لكلّ شخص، وتنبيهُ سعة الخادم). وما لم يُرسَل بعدُ لا يُمسّ.
CREATE OR REPLACE FUNCTION public.taki_prune_email_outbox(p_days integer DEFAULT 14, p_batch integer DEFAULT 5000)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_n integer;
BEGIN
  DELETE FROM public.email_outbox WHERE id IN (
    SELECT o.id FROM public.email_outbox o
     WHERE o.status IN ('sent', 'failed', 'expired') AND o.created_at < now() - make_interval(days => GREATEST(p_days, 3))
     ORDER BY o.created_at LIMIT LEAST(GREATEST(p_batch, 1), 20000));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END
$function$;
REVOKE ALL ON FUNCTION public.taki_prune_email_outbox(integer, integer) FROM PUBLIC, anon, authenticated;

DO $cron$
DECLARE r record; n integer;
BEGIN
  FOR r IN SELECT * FROM (VALUES ('taki-prune-email-outbox', '50 2 * * *', 'taki_prune_email_outbox'), ('taki-notifications-prune', '40 3 * * *', 'taki_prune_notifications')) v(job, at, fn)
  LOOP
    SELECT count(*) INTO n FROM cron.job j WHERE j.command ~ ('\m' || r.fn || '\M');
    IF n = 0 THEN PERFORM cron.schedule(r.job, r.at, 'SELECT public.' || r.fn || '();'); END IF;
    IF n > 1 THEN RAISE EXCEPTION '🔴 v17.54: % مجدولةٌ % مرّات', r.fn, n; END IF;
  END LOOP;
END
$cron$;

-- ═══ ⑤ رسالةٌ تُعاد كلَّ مدّة: متى أُرسلت يُعرف من هنا، لا من بقاء الرسالة عند صاحبها ═══
CREATE TABLE IF NOT EXISTS public.taki_told (what text NOT NULL, about text NOT NULL, at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (what, about));
COMMENT ON TABLE public.taki_told IS 'v17.54 — متى أُرسلت رسالةٌ تتكرّر: للخادم وحده، ويُنظَّف بعد ثلاثين يوماً';
CREATE INDEX IF NOT EXISTS taki_told_at ON public.taki_told (at);
ALTER TABLE public.taki_told ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.taki_told FROM PUBLIC, anon, authenticated, service_role;

-- تعيد «نعم» مرّةً كلَّ مدّة، وتكتب وقتَها في المعاملة نفسِها: رسالةٌ لم تُكتب لا يبقى لها وقت.
CREATE OR REPLACE FUNCTION public.taki_tell_once(p_what text, p_about text, p_every interval)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  INSERT INTO public.taki_told AS t (what, about) VALUES (p_what, p_about)
  ON CONFLICT (what, about) DO UPDATE SET at = now() WHERE t.at <= now() - p_every;
  RETURN FOUND;
END
$function$;
REVOKE ALL ON FUNCTION public.taki_tell_once(text, text, interval) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.taki_tell_once(text, text, interval) TO postgres;   -- مالكُ دالّتين ممّا يناديها

-- وما أُرسل قبل هذه الهجرة وبقي عند صاحبه يُحسب من يوم أُرسل.
INSERT INTO public.taki_told (what, about, at)
SELECT k.what, k.about, max(k.at) FROM (
  SELECT CASE WHEN n.meta_data ? 'escalatedStore' THEN 'escalated' WHEN n.meta_data->>'code' = 'WATHQ_KEY_REJECTED' THEN 'wathq_key' ELSE n.meta_data->>'kind' END AS what,
         CASE WHEN n.meta_data ? 'escalatedStore' THEN n.meta_data->>'escalatedStore' WHEN n.meta_data->>'kind' = 'setup_gap' THEN n.user_id ELSE '-' END AS about, n.created_at AS at
    FROM public.notifications n
   WHERE n.created_at > now() - interval '7 days'
     AND (n.meta_data ? 'escalatedStore' OR n.meta_data->>'code' = 'WATHQ_KEY_REJECTED' OR n.meta_data->>'kind' IN ('setup_gap', 'ver_sla', 'expiry_failed', 'subscription_failed'))) k
 WHERE k.about IS NOT NULL GROUP BY 1, 2
ON CONFLICT (what, about) DO NOTHING;

CREATE OR REPLACE FUNCTION public.taki_merchant_setup_reminders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  r          record;
  v_gaps     jsonb;
  v_refund   boolean;
  v_paydecl  boolean;
  v_done     int;
  v_ar       text;
  v_en       text;
  v_sent     integer := 0;
BEGIN
  FOR r IN
    SELECT u.id
    FROM public.users u
    WHERE u.deleted_at IS NULL
      AND COALESCE(u.is_suspended, false) = false
      AND (u.user_type IN ('seller','admin') OR NULLIF(btrim(COALESCE(u.shop,'')), '') IS NOT NULL)
  LOOP
    v_gaps    := public.merchant_setup_gaps(r.id);
    v_refund  := COALESCE((v_gaps->>'refund_policy_missing')::boolean, false);
    v_paydecl := COALESCE((v_gaps->>'payment_undeclared')::boolean, false);
    -- شرط الإطلاق: النقصان المكلفان وحدهما (بلا تغيير عن v14.45).
    CONTINUE WHEN NOT (v_refund OR v_paydecl);

    -- فترة التهدئة: أسبوع كامل بين تذكيرين لنفس المتجر، ولو حذف صاحبُه التذكير (v17.54)
    CONTINUE WHEN NOT public.taki_tell_once('setup_gap', r.id, interval '7 days');

    -- عدّادٌ يطابق الشريط على الشاشة حرفاً بحرف (الخطوات الخمس نفسها).
    v_done :=   COALESCE((v_gaps->>'pay_declared')::boolean, false)::int
              + COALESCE((v_gaps->>'profile_set')::boolean,  false)::int
              + COALESCE((v_gaps->>'refund_set')::boolean,   false)::int
              + COALESCE((v_gaps->>'vat_answered')::boolean, false)::int
              + COALESCE((v_gaps->>'has_live_deal')::boolean,false)::int;

    v_ar := 'أنجزتَ ' || v_done || ' من 5 خطوات:' || E'\n';
    v_en := 'You have completed ' || v_done || ' of 5 steps:' || E'\n';

    IF NOT COALESCE((v_gaps->>'pay_declared')::boolean, false) THEN
      v_ar := v_ar || '• لم تُقرّ طريقة الحساب — وعروضك تبقى مسوّدات لا يراها أحد حتى تُقرّها.' || E'\n';
      v_en := v_en || '• You have not declared how you get paid — your deals stay drafts until you do.' || E'\n';
    END IF;
    IF NOT COALESCE((v_gaps->>'profile_set')::boolean, false) THEN
      v_ar := v_ar || '• بطاقة متجرك ناقصة (الشعار أو النبذة) — وهي أوّل ما يراه المشتري. تُكمَل من صفحة «صفحتي» ← «تعديل البروفايل».' || E'\n';
      v_en := v_en || '• Your store card is incomplete (logo or blurb) — it is the first thing buyers see. Finish it in “My Store” → “Edit Profile”.' || E'\n';
    END IF;
    IF NOT COALESCE((v_gaps->>'refund_set')::boolean, false) THEN
      v_ar := v_ar || '• لم تكتب سياسة الاسترداد — وصفحة كل عرضٍ لك تقول للمشتري: «لم يُعلن هذا المتجر سياسة استرداد».' || E'\n';
      v_en := v_en || '• No refund policy — every deal page of yours tells buyers: “this store has not published a refund policy”.' || E'\n';
    END IF;
    IF NOT COALESCE((v_gaps->>'vat_answered')::boolean, false) THEN
      v_ar := v_ar || '• لم تحدّد وضعك الضريبي — وهو ما يحدّد شكل فاتورة كل طلب. وإجابة «غير مسجّل» كافية.' || E'\n';
      v_en := v_en || '• VAT status not stated — it decides the shape of every order invoice. “Not registered” is a complete answer.' || E'\n';
    END IF;
    IF NOT COALESCE((v_gaps->>'has_live_deal')::boolean, false) THEN
      v_ar := v_ar || '• لا عرض حيّ لديك — فمتجرك لا يظهر في الرئيسية ولا في «حولي».' || E'\n';
      v_en := v_en || '• No live deal — your store appears neither on the home feed nor in “Nearby”.' || E'\n';
    END IF;

    v_ar := v_ar || E'\nافتح لوحة التاجر وستجد المسار كاملاً في أعلى الصفحة، وزرّاً لكل خطوة.';
    v_en := v_en || E'\nOpen your seller dashboard — the full path is at the top of the page, with a button per step.';

    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    VALUES (r.id,
            '🧭 جهّز متجرك للبيع', 'Get your store ready to sell',
            v_ar, v_en, 'system',
            jsonb_build_object('audience', 'seller', 'kind', 'setup_gap',
                               -- وجهةٌ حقيقية: البوتان يبثّان الإشعار حرفياً،
                               -- وبلا هذا الحقل يصل التاجرَ إرشادٌ بلا زرّ.
                               'actionUrl', '/seller',
                               'steps_done', v_done,
                               'refund_policy_missing', v_refund,
                               'payment_undeclared', v_paydecl));
    v_sent := v_sent + 1;
  END LOOP;
  RETURN v_sent;
END $function$;

CREATE OR REPLACE FUNCTION public.taki_complaint_escalation()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_limit int;
    v_row   record;
    v_admin text;
    v_sent  int := 0;
BEGIN
    SELECT COALESCE((value->>'complaints_unanswered')::int, 5) INTO v_limit
    FROM public.platform_settings WHERE key = 'moderation_limits';
    v_limit := GREATEST(COALESCE(v_limit, 5), 2);

    FOR v_row IN
        SELECT c.target_id AS store_id,
               count(*)    AS overdue,
               COALESCE(NULLIF(u.shop,''), u.name, 'متجر') AS shop
          FROM public.complaints c
          JOIN public.users u ON u.id = c.target_id
         WHERE c.merchant_due_at IS NOT NULL
           AND c.merchant_due_at < now()
           AND c.status NOT IN ('resolved','dismissed')
         GROUP BY c.target_id, u.shop, u.name
        HAVING count(*) >= v_limit
    LOOP
        -- 🪤 ولا يتكرّر التنبيهُ كلَّ ساعة: إنذارٌ يُكرَّر يُدرَّب على تجاهله.
        CONTINUE WHEN NOT public.taki_tell_once('escalated', v_row.store_id, interval '24 hours');

        FOR v_admin IN
            SELECT id FROM public.users
             WHERE user_type = 'admin' AND COALESCE(deleted_at::text,'') = ''
        LOOP
            INSERT INTO public.notifications
                (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
            VALUES (
                v_admin,
                '🚩 تاجرٌ لم يردّ على شكاوى',
                '🚩 Merchant not answering complaints',
                'لدى «' || v_row.shop || '» ' || v_row.overdue
                    || ' شكوى تجاوزت مهلة الردّ ولم يردّ عليها. افتح مركز الشكاوى للتدخّل.',
                'Store "' || v_row.shop || '" has ' || v_row.overdue
                    || ' complaints past the reply deadline. Open the complaints center to step in.',
                'complaint',
                jsonb_build_object('audience','admin','admin',true,
                                   'escalatedStore', v_row.store_id,
                                   'overdue', v_row.overdue),
                now()
            );
            v_sent := v_sent + 1;
        END LOOP;
    END LOOP;

    RETURN jsonb_build_object('ok', true, 'notified', v_sent, 'threshold', v_limit);
END
$function$;

CREATE OR REPLACE FUNCTION public.taki_verification_sla_alert()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_h int; v_old int; n int := 0; v_msg text; v_en text;
BEGIN
  IF public.taki_verification_mode() = 'off' THEN RETURN 0; END IF;
  v_h := (public.taki_verification_policy()->>'sla_hours')::int;
  SELECT ROUND(EXTRACT(EPOCH FROM (now() - MIN(submitted_at)))/3600)::int INTO v_old
    FROM public.store_verifications WHERE status = 'submitted';
  IF v_old IS NULL OR v_old < v_h THEN RETURN 0; END IF;
  IF NOT public.taki_tell_once('ver_sla', '-', interval '12 hours') THEN RETURN 0; END IF;
  v_msg := '⏰ طلب توثيقٍ تجاوز المهلة المعلنة (عمر أقدم طلب بالساعات: ' || v_old || '). افتح «توثيق التجّار».';
  v_en  := '⏰ A verification request is past the announced review time (age of the oldest request in hours: ' || v_old || '). Open merchant verification.';
  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  SELECT u.id, '⏰ تجاوزُ مهلة التوثيق', '⏰ Verification SLA breached', v_msg, v_en, 'system',
         jsonb_build_object('audience','admin','kind','ver_sla',
                            'actionUrl','/admin?tab=verification','action_url','/admin?tab=verification')
    FROM public.users u
   WHERE u.user_type='admin' AND u.deleted_at IS NULL
     AND (COALESCE(u.is_super_admin,false) OR 'tab_verification' = ANY(COALESCE(u.admin_permissions,'{}'::text[])));
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END
$function$;

CREATE OR REPLACE FUNCTION public.expire_due_bookings()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_now     bigint  := (EXTRACT(EPOCH FROM NOW())*1000)::bigint;
  v_count   int;
  v_one     int;
  v_failed  int := 0;
  v_state   text;
  v_hint    text;
  v_why     text;
  r         record;
BEGIN
  BEGIN
    WITH upd AS (
      UPDATE public.bookings b
         SET status = 'cancelled', cancelled_by = 'system'
       WHERE b.status IN ('pending','acknowledged')
         AND b.expiry_time IS NOT NULL
         AND b.expiry_time < v_now
         -- حقيقةٌ واحدة: الدفعُ بالبطاقة وشبكةُ أمان المنطلق كلاهما داخلها.
         AND NOT public.taki_autocancel_blocked(b.barcode, b.booked_at, b.expiry_time, b.paid_at IS NOT NULL)
      RETURNING 1
    ) SELECT count(*) INTO v_count FROM upd;
    RETURN COALESCE(v_count,0);
  EXCEPTION WHEN OTHERS THEN
    -- v17.41 — طلبٌ واحدٌ يُرفض إلغاؤه كان يُرجع الدفعةَ كلَّها، فيقف الإلغاءُ لكلّ المتاجر عند كلّ دورة.
    -- فإن تعذّرت الدفعةُ عولج كلُّ طلبٍ وحده: يُلغى ما يُلغى، ويُقال ما تعذّر.
    v_count := 0;
  END;

  FOR r IN SELECT b.barcode FROM public.bookings b
            WHERE b.status IN ('pending','acknowledged') AND b.expiry_time < v_now LOOP
    BEGIN
      -- الشرطُ كاملاً في الكتابة نفسِها: ما دُفع أو تغيّرت مهلتُه بين القراءة والكتابة لا يُلغى.
      UPDATE public.bookings b
         SET status = 'cancelled', cancelled_by = 'system'
       WHERE b.barcode = r.barcode
         AND b.status IN ('pending','acknowledged')
         AND b.expiry_time IS NOT NULL
         AND b.expiry_time < v_now
         AND NOT public.taki_autocancel_blocked(b.barcode, b.booked_at, b.expiry_time, b.paid_at IS NOT NULL);
      GET DIAGNOSTICS v_one = ROW_COUNT;
      v_count := v_count + v_one;
    EXCEPTION WHEN OTHERS THEN
      -- الرمزُ وحده: نصُّ الخطأ قد يحمل قيمةً من بيانات صاحب الطلب.
      GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_hint = PG_EXCEPTION_HINT;
      v_failed := v_failed + 1;
      v_why    := COALESCE(v_why, v_state || CASE WHEN v_hint ~ '^[A-Z0-9]{5}$' THEN ' · ' || v_hint ELSE '' END);
      RAISE WARNING 'expire_due_bookings: تعذّر إلغاءُ طلبٍ انتهت مهلتُه (%)', v_state;
    END;
  END LOOP;

  -- مرّةً في اليوم لا في كلّ دورة، وفي معاملةٍ فرعيّة: تعذّرُ الإبلاغ لا يُلغي ما أُلغي.
  IF v_failed > 0 THEN
    BEGIN
      IF public.taki_tell_once('expiry_failed', '-', interval '1 day') THEN
      INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
      SELECT u.id, '🚨 طلبٌ انتهت مهلتُه ولم يُلغَ', '🚨 An expired order could not be cancelled',
             'طلباتٌ انتهت مهلتُها وتعذّر إلغاؤها تلقائيّاً — عددُها: ' || v_failed || '. السبب: ' || v_why
               || '. بقيّةُ الطلبات أُلغيت، وتُعاد المحاولةُ في الدورة التالية.',
             'Some expired orders could not be cancelled automatically — count: ' || v_failed || '. Cause: ' || v_why
               || '. The other orders were cancelled and the job will retry on its next run.',
             'system', jsonb_build_object('audience','admin','kind','expiry_failed')
        FROM public.users u
       WHERE u.user_type = 'admin' AND u.deleted_at IS NULL AND COALESCE(u.is_super_admin, false);
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'expire_due_bookings: تعذّر إشعارُ المدير (%)', SQLSTATE;
    END;
  END IF;

  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.taki_subscription_maintenance()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- كلَّ عشر دقائق نهاراً. ما يلزم كلَّ متجرٍ يقرّره `taki_internal.subscription_tick`؛ وهنا متى يُنظر، وماذا إن تعذّر.
DECLARE
  v_req boolean := taki_internal.subscription_required();
  v_res jsonb;
  v_caps jsonb := '{}';
BEGIN
  -- الرسائلُ وإيقافُ الظهور نهاراً وحده: لا تصل أحداً رسالةٌ ليلاً، ومن انتهت مدّتُه آخرَ اليوم يُنظر فيه صباحاً.
  IF NOT taki_internal.is_daytime(now()) THEN
    RETURN jsonb_build_object('mode', CASE WHEN v_req THEN 'paid' ELSE 'free' END, 'waiting_for_morning', true);
  END IF;
  -- لا تعمل مرّتين معاً، ولا أثناء تبديل الإدارة للنظام.
  IF NOT pg_try_advisory_xact_lock(hashtext('taki_subscription')) THEN
    RETURN jsonb_build_object('mode', CASE WHEN v_req THEN 'paid' ELSE 'free' END, 'busy', true);
  END IF;

  IF v_req THEN
    -- تاجرٌ بلا صفّ متجر (سُجّل قبل المشغّل، أو تعذّر): لا يُترك خارج النظام.
    INSERT INTO public.store_profiles (store_id, subscription_plan, subscription_amount, max_branches)
    SELECT u.id, 'free', 0, taki_internal.default_location_cap()
      FROM public.users u
     WHERE u.user_type = 'seller' AND u.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.store_profiles sp WHERE sp.store_id = u.id)
     LIMIT 2000
    ON CONFLICT (store_id) DO NOTHING;
  END IF;
  v_res := taki_internal.run_due(2000);
  -- وما لم تُكمله ضغطةُ حفظ الباقات من سقوف المواقع يكتمل هنا.
  BEGIN
    v_caps := taki_internal.sync_caps(500);
  EXCEPTION
  WHEN deadlock_detected OR lock_not_available OR serialization_failure THEN
    NULL;   -- صاحبُه يكتب فيه الآن: في الدورة التالية
  WHEN OTHERS THEN
    v_res := v_res || jsonb_build_object('failed', (v_res->>'failed')::int + 1, 'why', COALESCE(v_res->>'why', SQLSTATE));
    RAISE WARNING 'taki_subscription_maintenance: تعذّرت سقوفُ المواقع (%)', SQLSTATE;
  END;

  IF (v_res->>'failed')::int > 0 THEN
    -- مرّةً في اليوم لا كلَّ دورة، وفي معاملةٍ فرعيّة: تعذّرُ الإبلاغ لا يُلغي ما تمّ.
    BEGIN
      IF public.taki_tell_once('subscription_failed', '-', interval '20 hours') THEN
      INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
      SELECT u.id, '🚨 اشتراكات تعذّر تحديثها', '🚨 Some subscriptions could not be updated',
             'تعذّر تحديث اشتراك متاجر — عددها: ' || (v_res->>'failed') || '. بقية المتاجر حُدّثت، وتُعاد المحاولة تلقائياً. إن وصلك هذا التنبيه غداً أيضاً فأرسله لمن يتابع الموقع تقنياً.',
             'Some store subscriptions could not be updated — count: ' || (v_res->>'failed') || '. The others were updated and the job retries automatically. If you get this alert again tomorrow, forward it to whoever maintains the site.',
             'system', jsonb_build_object('audience', 'admin', 'kind', 'subscription_failed', 'code', v_res->>'why')
        FROM public.users u
       WHERE u.user_type = 'admin' AND u.deleted_at IS NULL AND COALESCE(u.is_super_admin, false);
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'taki_subscription_maintenance: تعذّر إشعارُ المدير (%)', SQLSTATE;
    END;
  END IF;
  RETURN v_res || jsonb_build_object('mode', CASE WHEN v_req THEN 'paid' ELSE 'free' END, 'caps', COALESCE((v_caps->>'updated')::int, 0));
END;
$function$;

CREATE OR REPLACE FUNCTION public.taki_wathq_collect(p_cap integer DEFAULT 200)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row record; v_resp record; v_body jsonb; v_p jsonb; v_cfg jsonb;
  v_price numeric; v_nat text; v_ver record; v_names text[]; v_match boolean;
  v_ok int := 0; v_retry int := 0; v_dead int := 0; v_wait int := 0;
  MAX_TRIES constant int := 5;
BEGIN
  v_cfg := public._taki_wathq_cfg();

  FOR v_row IN
    SELECT c.* FROM public.store_verification_checks c
     WHERE c.status = 'awaiting'
     ORDER BY c.sent_at NULLS FIRST, c.id
     LIMIT GREATEST(COALESCE(p_cap, 200), 1)
  LOOP
    -- (أ) حُجز ولم يُرسل
    IF v_row.request_id IS NULL THEN
      IF v_row.sent_at < now() - interval '3 minutes' THEN
        UPDATE public.store_verification_checks
           SET status = CASE WHEN attempts >= MAX_TRIES THEN 'failed' ELSE 'pending' END,
               last_error = 'CLAIMED_NOT_SENT',
               done_at = CASE WHEN attempts >= MAX_TRIES THEN now() END,
               due_at = now() + make_interval(secs => (60 * power(2, LEAST(attempts, 5)))::int)
         WHERE id = v_row.id;
        v_retry := v_retry + 1;
      ELSE v_wait := v_wait + 1; END IF;
      CONTINUE;
    END IF;

    SELECT * INTO v_resp FROM net._http_response WHERE id = v_row.request_id;

    -- (ب) لم يهبط بعد — أو ضاع
    IF NOT FOUND THEN
      IF v_row.sent_at < now() - interval '5 minutes' THEN
        UPDATE public.store_verification_checks
           SET status = CASE WHEN attempts >= MAX_TRIES THEN 'failed' ELSE 'pending' END,
               last_error = 'RESPONSE_LOST',
               done_at = CASE WHEN attempts >= MAX_TRIES THEN now() END,
               due_at = now() + make_interval(secs => (60 * power(2, LEAST(attempts, 5)))::int)
         WHERE id = v_row.id;
        v_retry := v_retry + 1;
      ELSE v_wait := v_wait + 1; END IF;
      CONTINUE;
    END IF;

    -- (ج) شبكةٌ أو مهلة
    IF COALESCE(v_resp.timed_out, false) OR v_resp.error_msg IS NOT NULL THEN
      UPDATE public.store_verification_checks
         SET status = CASE WHEN attempts >= MAX_TRIES THEN 'failed' ELSE 'pending' END,
             last_error = 'NET:' || left(COALESCE(v_resp.error_msg, 'TIMEOUT'), 120),
             http_status = v_resp.status_code,
             done_at = CASE WHEN attempts >= MAX_TRIES THEN now() END,
             due_at = now() + make_interval(secs => (60 * power(2, LEAST(attempts, 5)))::int)
       WHERE id = v_row.id;
      v_retry := v_retry + 1; CONTINUE;
    END IF;

    -- (د) ٤٢٩ — لا يُستهلك رصيدُ المحاولات، والسقفُ ٥/ثانية فالتأجيلُ قصير
    IF v_resp.status_code = 429 THEN
      UPDATE public.store_verification_checks
         SET status = 'pending', http_status = 429, last_error = 'RATE_LIMITED',
             attempts = GREATEST(attempts - 1, 0), due_at = now() + interval '60 seconds'
       WHERE id = v_row.id;
      v_retry := v_retry + 1; CONTINUE;
    END IF;

    -- (هـ) مفتاحٌ مرفوض أو رصيدٌ نافد — لا يُعاد بغبائه، ويُنبَّه الأدمن مرّةً
    IF v_resp.status_code IN (401, 403) THEN
      UPDATE public.store_verification_checks
         SET status = 'failed', http_status = v_resp.status_code,
             last_error = 'KEY_REJECTED', done_at = now()
       WHERE id = v_row.id;
      v_dead := v_dead + 1;
      -- 🪤 ولا يُغرَق الأدمن: إشعارٌ واحد كلَّ ١٢ ساعة على الأكثر.
      IF public.taki_tell_once('wathq_key', '-', interval '12 hours') THEN
        INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
        SELECT u.id, '⚠️ واثق ترفض المفتاح', '⚠️ Wathq rejected the key',
               'ترفض واثق مفتاحَنا (أو نفد رصيدُ الباقة) — فحصُ السجلّات التجارية موقوفٌ حتى يُحدَّث المفتاح.',
               'Wathq rejected our key (or the balance ran out) — commercial-registration checks are paused.',
               'system',
               jsonb_build_object('audience', 'admin', 'code', 'WATHQ_KEY_REJECTED',
                                  'actionUrl', '/admin', 'action_url', '/admin')
          FROM public.users u WHERE u.user_type = 'admin';
      END IF;
      CONTINUE;
    END IF;

    -- (و) ٤٠٤ / ٤٠٠ — رقمٌ غير موجود. **لا يُخصَم** (نصُّ واثق)، فالكلفةُ صفر.
    --     وهنا تقع الخطوةُ الذكيّة: الإنتاجُ لا يقبل رقمَ السجل العشَريّ
    --     للسجلّات السارية، فيُحوَّل مرّةً واحدةً ثمّ يُعاد السؤال.
    IF v_resp.status_code IN (400, 404) THEN
      UPDATE public.store_verification_checks
         SET status = 'done', http_status = v_resp.status_code,
             last_error = 'NOT_FOUND', cost_sar = 0, done_at = now(),
             result = jsonb_build_object('not_found', true)
       WHERE id = v_row.id;

      IF v_row.kind = 'status'
         AND (v_cfg->>'convert_cr')::boolean
         AND v_row.arg ~ '^[0-9]{10}$' AND left(v_row.arg, 1) <> '7'
         AND NOT EXISTS (SELECT 1 FROM public.store_verification_checks
                          WHERE ver_id = v_row.ver_id AND kind = 'crnational') THEN
        PERFORM public._taki_wathq_enqueue(v_row.ver_id, 'crnational', v_row.arg);
      ELSE
        UPDATE public.store_verifications
           SET registry_state = jsonb_build_object('found', false, 'asked', v_row.arg),
               registry_at = now()
         WHERE id = v_row.ver_id;
      END IF;
      v_ok := v_ok + 1; CONTINUE;
    END IF;

    IF v_resp.status_code < 200 OR v_resp.status_code >= 300 THEN
      UPDATE public.store_verification_checks
         SET status = CASE WHEN attempts >= MAX_TRIES THEN 'failed' ELSE 'pending' END,
             http_status = v_resp.status_code, last_error = 'HTTP_' || v_resp.status_code,
             done_at = CASE WHEN attempts >= MAX_TRIES THEN now() END,
             due_at = now() + make_interval(secs => (60 * power(2, LEAST(attempts, 5)))::int)
       WHERE id = v_row.id;
      v_retry := v_retry + 1; CONTINUE;
    END IF;

    -- ── ٢٠٠: هنا وحدها تُحتسب الكلفة ───────────────────────────────────
    BEGIN v_body := v_resp.content::jsonb;
    EXCEPTION WHEN OTHERS THEN
      UPDATE public.store_verification_checks
         SET status = 'failed', http_status = 200, last_error = 'BODY_NOT_JSON', done_at = now()
       WHERE id = v_row.id;
      v_dead := v_dead + 1; CONTINUE;
    END;

    v_price := COALESCE((v_cfg->'endpoints'->v_row.kind->>'price')::numeric, 0);
    SELECT * INTO v_ver FROM public.store_verifications WHERE id = v_row.ver_id;

    IF v_row.kind = 'status' THEN
      v_p := public._taki_wathq_parse_status(v_body);
      UPDATE public.store_verification_checks
         SET status = 'done', http_status = 200, cost_sar = v_price,
             result = v_p, done_at = now() WHERE id = v_row.id;

      UPDATE public.store_verifications
         SET registry_state = COALESCE(registry_state, '{}'::jsonb)
                              || jsonb_build_object('found', true)
                              || v_p
                              || jsonb_build_object('asked', v_row.arg),
             registry_at = now(),
             cr_national = CASE WHEN v_row.arg ~ '^7[0-9]{9}$' THEN v_row.arg ELSE cr_national END,
             confirmation_due = COALESCE((v_p->>'confirmation_due')::date, confirmation_due)
       WHERE id = v_row.ver_id;

      -- سلسلةُ المُلّاك — مُطفأةٌ افتراضاً لأنها مدفوعة
      IF (v_cfg->>'check_owners')::boolean AND (v_p->>'active')::boolean THEN
        PERFORM public._taki_wathq_enqueue(v_row.ver_id, 'owners', v_row.arg);
      END IF;
      v_ok := v_ok + 1;

    ELSIF v_row.kind = 'crnational' THEN
      v_nat := public._taki_wathq_parse_crnational(v_body);
      UPDATE public.store_verification_checks
         SET status = 'done', http_status = 200, cost_sar = v_price,
             result = jsonb_build_object('cr_national', v_nat), done_at = now()
       WHERE id = v_row.id;
      IF v_nat IS NOT NULL THEN
        UPDATE public.store_verifications SET cr_national = v_nat WHERE id = v_row.ver_id;
        PERFORM public._taki_wathq_enqueue(v_row.ver_id, 'status', v_nat);
      ELSE
        UPDATE public.store_verifications
           SET registry_state = jsonb_build_object('found', false, 'why', 'NO_NATIONAL_NUMBER'),
               registry_at = now()
         WHERE id = v_row.ver_id;
      END IF;
      v_ok := v_ok + 1;

    ELSE  -- owners
      v_p := public._taki_wathq_parse_owners(v_body);
      SELECT array_agg(x) INTO v_names
        FROM jsonb_array_elements_text(COALESCE(v_p->'names', '[]'::jsonb)) x;
      -- 🪤 المطابقةُ **تُحسب ولا تحكم**: تطابقُ الأسماء العربية بالتطبيع
      --    وحده يُخطئ في كلا الاتجاهين، فالقرارُ للمراجع والرقمُ معلومةٌ له.
      v_match := EXISTS (
        SELECT 1 FROM unnest(COALESCE(v_names, '{}')) n
         WHERE public.taki_norm(n) = public.taki_norm(COALESCE(v_ver.legal_name, v_ver.claimed_name, '')));
      UPDATE public.store_verification_checks
         SET status = 'done', http_status = 200, cost_sar = v_price,
             result = v_p || jsonb_build_object('name_match', v_match), done_at = now()
       WHERE id = v_row.id;
      UPDATE public.store_verifications
         SET registry_state = COALESCE(registry_state, '{}'::jsonb)
                              || jsonb_build_object('owner_names', COALESCE(v_p->'names', '[]'::jsonb),
                                                    'owner_name_match', v_match),
             registry_at = now()
       WHERE id = v_row.ver_id;
      v_ok := v_ok + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('done', v_ok, 'retried', v_retry, 'dead', v_dead, 'waiting', v_wait);
END
$function$;

-- ═══ ⑥ تسعون يوماً لكلّ إشعار ═══
CREATE OR REPLACE FUNCTION public.taki_prune_notifications(p_batch integer DEFAULT 2000)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_n int;
BEGIN
  -- 🔴 السقفُ ليس تجميلاً: الجدولُ في نشرِ البثّ الحيّ، فكلُّ صفٍّ محذوفٍ حدثٌ
  --    يُرسَل ويُقيَّم أمام كلّ متّصل. وبالسقف يُصرَّف الركامُ على أيامٍ بلا أثر.
  -- v17.54 — كلُّ إشعارٍ يذهب بعد تسعين يوماً، قُرئ أو لم يُقرأ: هذا ما تقوله صفحةُ الخصوصيّة.
  WITH victims AS (
    SELECT id FROM public.notifications
     WHERE created_at < now() - interval '90 days'
     ORDER BY created_at
     LIMIT GREATEST(1, LEAST(p_batch, 20000))
  )
  DELETE FROM public.notifications n USING victims v WHERE n.id = v.id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  DELETE FROM public.taki_told WHERE at < now() - interval '30 days';   -- أطولُ مدّةٍ بين رسالتين أسبوع
  RETURN v_n;
END $function$;

-- ═══ ⑦ إعلانُ المدير بلغة القارئ: نصُّه الإنجليزيُّ يأتي في p_meta (title_en · body_en)، وبدونه يصل كما كان ═══
CREATE OR REPLACE FUNCTION public.admin_broadcast_notification(p_title_ar text, p_body_ar text DEFAULT ''::text, p_audience text DEFAULT 'all'::text, p_type text DEFAULT 'system'::text, p_meta jsonb DEFAULT '{}'::jsonb, p_inapp boolean DEFAULT true, p_email boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_notified int := 0;
    v_emailed  int := 0;
    v_html     text;
    v_type     text;
    r RECORD;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'forbidden: admin only';
    END IF;
    IF COALESCE(btrim(p_title_ar), '') = '' THEN
        RETURN jsonb_build_object('success', false, 'error', 'empty_title');
    END IF;
    -- v14.78 — النوع يُتحقّق منه أوّلاً: كان يُمرَّر كما يصل، فأي قيمةٍ خارج
    -- القيد تُفجّر الإدراج برسالةٍ إنجليزية خام يراها المدير كما رآها ناصر.
    v_type := public.taki_notification_type_guard(p_type);
    IF NOT p_inapp AND NOT p_email THEN
        RETURN jsonb_build_object('success', true, 'notified', 0, 'emailed', 0);
    END IF;

    IF p_inapp THEN
        INSERT INTO notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
        SELECT u.id,
               p_title_ar, COALESCE(NULLIF(btrim(p_meta->>'title_en'), ''), p_title_ar),
               COALESCE(p_body_ar, ''), COALESCE(NULLIF(btrim(p_meta->>'body_en'), ''), p_body_ar, ''),
               v_type,
               (COALESCE(p_meta, '{}'::jsonb) - 'title_en' - 'body_en') || jsonb_build_object('broadcast', true),
               NOW()
        FROM users u
        WHERE u.deleted_at IS NULL
          AND CASE
                -- «التجار» يشمل حسابات الأدمن المالكة لمتاجر (قاعدة v11.79)
                WHEN p_audience = 'sellers' THEN u.user_type IN ('seller', 'admin')
                WHEN p_audience = 'buyers'  THEN u.user_type IN ('buyer', 'admin')
                ELSE TRUE
              END;
        GET DIAGNOSTICS v_notified = ROW_COUNT;
    END IF;

    IF p_email THEN
        -- Minimal HTML-escape so a title with < or & can't break the email.
        v_html := '<p style="font-size:15px;line-height:1.9;margin:0">'
                  || replace(replace(replace(replace(COALESCE(p_body_ar, ''),
                       '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), E'\n', '<br>')
                  || '</p>';
        FOR r IN
            SELECT u.id FROM users u
            WHERE u.deleted_at IS NULL
              AND CASE
                    WHEN p_audience = 'sellers' THEN u.user_type IN ('seller', 'admin')
                    WHEN p_audience = 'buyers'  THEN u.user_type IN ('buyer', 'admin')
                    ELSE TRUE
                  END
        LOOP
            -- taki_queue_email validates the address and skips bot placeholders.
            IF public.taki_queue_email(r.id, 'admin_broadcast', p_title_ar,
                                       public.taki_email_wrap(p_title_ar, v_html)) THEN
                v_emailed := v_emailed + 1;
            END IF;
        END LOOP;
    END IF;

    RETURN jsonb_build_object('success', true, 'notified', v_notified, 'emailed', v_emailed);
END $function$;

-- ═══ ⑧ الفهرسُ المكرَّر ═══
DO $index$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
                  WHERE i.indrelid = 'public.notifications'::regclass AND c.relname = 'idx_notifs_user_created' AND i.indisvalid AND i.indpred IS NULL
                    AND pg_get_indexdef(i.indexrelid, 1, true) = 'user_id') THEN
    RAISE EXCEPTION '🔴 v17.54: الفهرسُ الذي يغني عن المكرَّر غيرُ موجود';
  END IF;
END
$index$;
DROP INDEX IF EXISTS public.idx_notifs_user;

-- ═══ ⑨ لا تُثبَّت قبل أن تُرى تعمل على هذا الخادم (وتتراجع التجربةُ كلُّها) ═══
DO $verify$
DECLARE
  r record;
  v_code text; v_deal text; v_buyer text; v_wid uuid; v_n integer; v_said text := '';
BEGIN
  FOR r IN SELECT k.sig, md5(p.prosrc) AS h FROM v1754_known k LEFT JOIN pg_proc p ON p.oid = to_regprocedure(k.sig) WHERE md5(p.prosrc) IS DISTINCT FROM k.now
  LOOP RAISE EXCEPTION '🔴 v17.54: لم يُكتب نصُّ % كما جُرِّب (%)', r.sig, COALESCE(r.h, 'غيرُ موجود'); END LOOP;

  SELECT u.id INTO v_buyer FROM public.users u
   WHERE u.user_type = 'buyer' AND u.deleted_at IS NULL AND NOT COALESCE(u.is_suspended, false) ORDER BY u.id LIMIT 1;
  BEGIN
    -- أ) تذكيرٌ يُحذف ولا يعود
    SELECT b.barcode INTO v_code FROM public.bookings b JOIN public.users u ON u.id = b.user_id
     WHERE b.status = 'completed' AND NOT EXISTS (SELECT 1 FROM public.ratings x WHERE x.user_id = b.user_id AND x.store_id = b.store_id AND x.deleted_at IS NULL)
     ORDER BY b.completed_at DESC NULLS LAST LIMIT 1;
    IF v_code IS NOT NULL THEN
      UPDATE public.bookings SET completed_at = now() - interval '71 hours', rating_reminded_at = NULL WHERE barcode = v_code;
      PERFORM public.enqueue_rating_reminders();
      IF NOT EXISTS (SELECT 1 FROM public.bookings WHERE barcode = v_code AND rating_reminded_at IS NOT NULL) THEN RAISE EXCEPTION '🔴 v17.54: لم يُختم الطلبُ بعد التذكير'; END IF;
      DELETE FROM public.notifications WHERE meta_data->>'ratingReminder' = v_code;
      PERFORM public.enqueue_rating_reminders();
      IF EXISTS (SELECT 1 FROM public.notifications WHERE meta_data->>'ratingReminder' = v_code) THEN RAISE EXCEPTION '🔴 v17.54: عاد تذكيرٌ حذفه صاحبُه'; END IF;
      v_said := v_said || ' · التذكير';
    END IF;

    -- ب) قاعدةٌ لا تطابق شيئاً لا تعيد ما حُذف
    SELECT d.id, d.store_id, d.category INTO r FROM public.deals d
     WHERE d.status = 'active' AND d.category IS NOT NULL AND d.store_id IS DISTINCT FROM v_buyer
     ORDER BY ((extract(epoch FROM now()) * 1000)::bigint <= public.taki_deal_expiry_ms(d.starts_at, d.created_at, d.expires_in_minutes)
               AND NOT COALESCE(d.sold_out, false) AND (COALESCE(d.is_unlimited, false) OR COALESCE(d.initial_quantity, 0) <= 0 OR d.quantity > 0)) DESC,
              d.created_at DESC LIMIT 1;
    v_deal := r.id;
    IF v_deal IS NOT NULL AND v_buyer IS NOT NULL THEN
      UPDATE public.users SET smart_alerts = '[]'::jsonb, followed_merchants = ARRAY[r.store_id] WHERE id = v_buyer;
      DELETE FROM public.notifications WHERE user_id = v_buyer;
      UPDATE public.users SET smart_alerts = jsonb_build_array(jsonb_build_object('id', 'v1754a', 'categories', jsonb_build_array(r.category))) WHERE id = v_buyer;
      SELECT count(*) INTO v_n FROM public.notifications WHERE user_id = v_buyer;
      DELETE FROM public.notifications WHERE user_id = v_buyer;
      UPDATE public.users SET smart_alerts = smart_alerts || '[{"id":"v1754b","keywords":["zzqqv1754"]}]'::jsonb WHERE id = v_buyer;
      IF EXISTS (SELECT 1 FROM public.notifications WHERE user_id = v_buyer) THEN RAISE EXCEPTION '🔴 v17.54: عاد تنبيهُ عرضٍ حذفه صاحبُه'; END IF;
      v_said := v_said || CASE WHEN v_n > 0 THEN ' · تنبيهات العروض' ELSE ' · (تنبيهات العروض لم تُجرَّب: لم يصل في التجربة تنبيه)' END;
    END IF;

    -- ج) إنذارٌ يُسلَّم ويخرج من الصفّ
    IF v_buyer IS NOT NULL THEN
      INSERT INTO public.user_warnings (user_id, reason) VALUES (v_buyer, 'v17.54') RETURNING id INTO v_wid;
      INSERT INTO public.pending_warnings (warning_id, user_id, message, deliver_at) VALUES (v_wid, v_buyer, 'v17.54', '2000-01-01');
      PERFORM public.taki_deliver_warnings();
      IF EXISTS (SELECT 1 FROM public.pending_warnings WHERE warning_id = v_wid) THEN RAISE EXCEPTION '🔴 v17.54: بقي الإنذارُ في الصفّ بعد تسليمه'; END IF;
      SELECT count(*) INTO v_n FROM public.notifications WHERE user_id = v_buyer AND body_ar = 'v17.54';
      IF v_n <> 1 THEN RAISE EXCEPTION '🔴 v17.54: وصل الإنذارُ % مرّة', v_n; END IF;

      -- د) إشعارٌ لم يُقرأ يذهب بعد تسعين يوماً لا قبلها
      DELETE FROM public.notifications WHERE created_at < now() - interval '90 days';
      INSERT INTO public.notifications (id, user_id, title_ar, title_en, body_ar, body_en, type, created_at) VALUES
        ('v1754-old', v_buyer, '-', '-', '-', '-', 'system', now() - interval '91 days'), ('v1754-new', v_buyer, '-', '-', '-', '-', 'system', now() - interval '89 days');
      PERFORM public.taki_prune_notifications();
      SELECT count(*) FILTER (WHERE id = 'v1754-old') * 10 + count(*) FILTER (WHERE id = 'v1754-new') INTO v_n FROM public.notifications WHERE id IN ('v1754-old', 'v1754-new');
      IF v_n <> 1 THEN RAISE EXCEPTION '🔴 v17.54: التنظيفُ لم يحذف ما يُحذف وحده (%)', v_n; END IF;
      v_said := v_said || ' · الإنذار · التسعون يوماً';
    END IF;

    -- و) تذكيرُ «جهّز متجرك» لا يعود في الدورة التالية لمن حذفه، ويعود بعد مدّته
    DELETE FROM public.taki_told WHERE what = 'setup_gap';
    DELETE FROM public.notifications WHERE meta_data->>'kind' = 'setup_gap';
    PERFORM public.taki_merchant_setup_reminders();
    DELETE FROM public.notifications WHERE meta_data->>'kind' = 'setup_gap';
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n > 0 THEN
      PERFORM public.taki_merchant_setup_reminders();
      IF EXISTS (SELECT 1 FROM public.notifications WHERE meta_data->>'kind' = 'setup_gap') THEN RAISE EXCEPTION '🔴 v17.54: عاد تذكيرُ المتجر لمن حذفه'; END IF;
      UPDATE public.taki_told SET at = now() - interval '8 days' WHERE what = 'setup_gap';
      PERFORM public.taki_merchant_setup_reminders();
      IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE meta_data->>'kind' = 'setup_gap') THEN RAISE EXCEPTION '🔴 v17.54: لم يعد تذكيرُ المتجر بعد أسبوع'; END IF;
      v_said := v_said || ' · تذكير المتاجر';
    END IF;

    -- ه) نسخةُ بريدٍ أُرسل تذهب، وما ينتظر الإرسال يبقى
    INSERT INTO public.email_outbox (to_email, subject, html, status, created_at) VALUES
      ('v1754@example.invalid', 'v1754-sent', '-', 'sent', '2000-01-01'), ('v1754@example.invalid', 'v1754-wait', '-', 'pending', '2000-01-01');
    PERFORM public.taki_prune_email_outbox();
    SELECT count(*) FILTER (WHERE subject = 'v1754-sent') * 10 + count(*) FILTER (WHERE subject = 'v1754-wait') INTO v_n FROM public.email_outbox WHERE to_email = 'v1754@example.invalid';
    IF v_n <> 1 THEN RAISE EXCEPTION '🔴 v17.54: تنظيفُ البريد لم يحذف ما يُحذف وحده (%)', v_n; END IF;
    v_said := v_said || ' · البريد';
    RAISE EXCEPTION USING ERRCODE = 'T1754', MESSAGE = 'تراجع';
  EXCEPTION WHEN SQLSTATE 'T1754' THEN NULL;
  END;

  IF EXISTS (SELECT 1 FROM public.user_warnings WHERE reason = 'v17.54') OR EXISTS (SELECT 1 FROM public.notifications WHERE id LIKE 'v1754-%' OR body_ar = 'v17.54')
     OR EXISTS (SELECT 1 FROM public.email_outbox WHERE to_email = 'v1754@example.invalid') THEN RAISE EXCEPTION '🔴 v17.54: بقي من التجربة أثر'; END IF;
  IF EXISTS (SELECT 1 FROM public.pending_warnings WHERE sent_at IS NOT NULL) THEN RAISE EXCEPTION '🔴 v17.54: بقي في الصفّ إنذارٌ سُلِّم'; END IF;
  PERFORM set_config('taki.v1754_try', 'نجح: ' || ltrim(v_said, ' ·') || '. ثمّ تراجع كلُّ شيء', true);
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'الإشعاراتُ المحفوظة الآن (صفوف · ميجابايت)', (SELECT count(*)::text FROM public.notifications) || ' · ' || round(pg_total_relation_size('public.notifications') / 1048576.0, 1)),
  (2, 'أقدمُ من تسعين يوماً (تُحذف على دفعاتٍ ليليّة)', (SELECT count(*)::text FROM public.notifications WHERE created_at < now() - interval '90 days')),
  (3, 'نسخُ البريد (صفوف · ميجابايت) · ومنها ما يُحذف على دفعاتٍ ليليّة', (SELECT count(*) || ' · ' || round(pg_total_relation_size('public.email_outbox') / 1048576.0, 1) || ' · '
        || count(*) FILTER (WHERE status IN ('sent', 'failed', 'expired') AND created_at < now() - interval '14 days') FROM public.email_outbox)),
  (4, 'إنذاراتٌ سُلِّمت من قبلُ وأُخرجت من الصفّ', (SELECT warnings::text FROM v1754_was)),
  (5, 'طلباتٌ خُتم تذكيرُها', (SELECT count(*)::text FROM public.bookings WHERE rating_reminded_at IS NOT NULL)),
  (6, 'مهمّتا التنظيف', (SELECT string_agg(j.jobname || ' ' || j.schedule || CASE WHEN j.active THEN '' ELSE ' (موقوفة)' END, ' · ' ORDER BY j.jobname) FROM cron.job j WHERE j.command ~ '\m(taki_prune_email_outbox|taki_prune_notifications)\M')),
  (7, 'رسائلُ متكرّرةٌ يُعرف وقتُ إرسالها', (SELECT count(*)::text FROM public.taki_told)),
  (8, 'تجربةٌ على هذا الخادم', current_setting('taki.v1754_try', true))
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
