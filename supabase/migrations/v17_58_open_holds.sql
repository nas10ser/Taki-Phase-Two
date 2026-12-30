\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════
-- v17.58 — مهلةُ الحجز إلى ما يريده المدير: بلا سقفٍ عند السنة، أو بتاريخٍ ووقت
-- ═══════════════════════════════════════════════════════════════════════════
-- أمرُ ناصر (٣٠ ديسمبر ٢٠٢٦): «أعطني الصلاحيات من هنا، ولكن أضف لي بالأيام، وأعطني كذلك الصلاحية لأخلّيها إلى وقتٍ
-- أريده، سواء شهر أو شهرين أو سنة أو إلى ما أريد».
--   ① أربعُ دوالّ كانت تقصّ كلَّ مهلةٍ عند 8760 ساعة بصمت. صار حدُّها `taki_hold_limit()`: مئةُ سنة، حدُّ الحساب لا المدير.
--   ② وموعدان في إعدادات المدير: `pickup_until` لطلبات الاستلام عند من لم يختر مهلته، و`max_pickup_until` سقفٌ لما يختاره
--      التاجر. ومتى اقترب الموعدُ أو مضى عادت المدّةُ المكتوبة بالساعات.
--   ③ وما كان يُحسب على مهلةٍ من ثلاثة أيّام: شبكةُ أمان المندوب من انطلاقه لا من الحجز · وجهازُ من له طلبٌ قائم يبقى
--      مسجَّلاً ولو لم يفتح الموقعَ ثلاثةَ أشهر (وإلّا ضاع تذكيرُه الوحيد) · والمتجرُ الموقوف كالمغلق: لا تنتظره طلباتُ
--      الناس سنة، ويُقال لأصحابها موعدُها الجديد.
--   ④ وبطاقةُ المدير في تطبيقٍ أقدم تكتب الساعات ولا تعرف التاريخ: من غيّر الساعات منها أراد الساعات، فيسقط التاريخ.
-- لا صفَّ يتغيّر الآن: كلُّ حجزٍ قائمٍ على مهلته التي وُعد بها.
-- ═══════════════════════════════════════════════════════════════════════════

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

-- النصوصُ كما كتبتها v17.57 أو كما تكتبها هذه. والجديدتان: غيرُ موجودتين أو بنصّهما.
CREATE TEMP TABLE v1758_text (sig text PRIMARY KEY, was text, becomes text NOT NULL, acl text) ON COMMIT DROP;
INSERT INTO v1758_text (sig, was, becomes) VALUES
  ('public.taki_booking_grace_hours()', '432a1cca2cf5aeab14496407207a93b0', 'de1fcd11f08b8d6a29dcc38a1def676c'),
  ('public.taki_booking_hold_hours(text)', '68fe190ff6ef26953a5149fee0706daa', 'bde799fe5cca7a8e8c74a65ecc869577'),
  ('public.taki_booking_hold_max()', 'bedfe59e5491cb9b5851d17aa9a7eef7', '3bf92f3ef4a5d50d78e36c647c451937'),
  ('public.taki_pickup_hold_max()', '112b1e1b03f5af238ed889bedb73b605', '8b12fa61cc1476c2d69ae7446526978d'),
  ('public.taki_pickup_hold_until(text)', '466db117f987aeedc0c323e8e0b01d6a', '804ec4ab923a4d1d070ea6cbecd55ff2'),
  ('public.taki_autocancel_blocked(text,bigint,bigint,boolean)', '28f0bd6b72bbd7ae30d19e8a228c2113', '91dc931339b69ff8f2c60c94d2505802'),
  ('public.prune_push_subscriptions()', 'dae9d14ce1bea27e5cfcb92903b12db1', '57994573217594a783de84eb1becfc41'),
  ('public.prune_device_push_tokens()', '4210647b175476071dcc35eb65d0bc2c', '1695f2a5aabb5e52c0ca64cc3694eb35'),
  ('public.tr_closed_account_holds()', '81ef025419c230563e96f712e633913d', '678aa45def212b3cc56d702e74a3ad3d'),
  ('public.taki_hold_limit()', NULL, 'ff8cd0d4a352fccd5430d1b540463715'),
  ('public.taki_hold_until(text)', NULL, 'e43b0610e26b0e732c5a8680c5daded9'),
  ('public.tr_booking_holds_dates()', NULL, '43f1219496ec7c7677be64494c15625c'),
  ('taki_internal.minutes_text(integer,text)', '666db529fc2f5756806adc3b2eb28f0f', '326d7bf9c22d4c2c22b884d71fc4b947');
DO $known$
DECLARE r record; v text;
BEGIN
  FOR r IN SELECT * FROM v1758_text LOOP
    SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure(r.sig);
    IF v IS DISTINCT FROM r.was AND v IS DISTINCT FROM r.becomes THEN
      RAISE EXCEPTION '🔴 v17.58: نصُّ % غيرُ المعروف (%) — لم يُغيَّر شيء', r.sig, COALESCE(v, 'غيرُ موجود');
    END IF;
    UPDATE v1758_text t SET acl = (SELECT p.proacl::text FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig)) WHERE t.sig = r.sig AND r.was IS NOT NULL;
  END LOOP;
END
$known$;

-- ① الحدُّ في مكانٍ واحد. وبطاقةُ المدير تناديها لتعرف ما يقبله الخادم.
CREATE OR REPLACE FUNCTION public.taki_hold_limit()
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT 876000::numeric $function$;

CREATE OR REPLACE FUNCTION public.taki_booking_grace_hours()
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT GREATEST(1, LEAST(public.taki_hold_limit(), COALESCE(
    (SELECT (value->>'in_progress_hours')::numeric
       FROM public.platform_settings WHERE key = 'booking_holds' LIMIT 1), 72)));
$function$;

CREATE OR REPLACE FUNCTION public.taki_booking_hold_hours(p_fulfillment text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT GREATEST(
    public.taki_booking_hold_min(),         -- v15.50: الأرضيّة إعدادٌ لا ثابت
    LEAST(
      public.taki_hold_limit(),
      COALESCE(
        (SELECT CASE WHEN COALESCE(p_fulfillment,'pickup') = 'delivery'
                     THEN (value->>'delivery_hours')::numeric
                     ELSE (value->>'pickup_hours')::numeric END
           FROM public.platform_settings WHERE key = 'booking_holds' LIMIT 1),
        CASE WHEN COALESCE(p_fulfillment,'pickup') = 'delivery' THEN 6 ELSE 2 END
      )
    )
  );
$function$;

CREATE OR REPLACE FUNCTION public.taki_booking_hold_max()
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- 🪤 ولا تنادي هذه `taki_booking_hold_min()`: الأخيرةُ تناديها، فالعكسُ دور.
  SELECT GREATEST(0.25, LEAST(public.taki_hold_limit(), COALESCE(
    (SELECT NULLIF(value->>'max_hold_hours','')::numeric
       FROM public.platform_settings WHERE key = 'booking_holds' LIMIT 1), 72)));
$function$;

-- ② موعدٌ من إعدادات المدير (ميلّي ثانية)، ما بقي عليه أقصرُ مهلةٍ فأكثر؛ وإلّا فالعدم
CREATE OR REPLACE FUNCTION public.taki_hold_until(p_key text)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- قيمةٌ ليست رقماً تُقرأ كأنها لم تُكتب: خطأٌ هنا كان يوقف كلَّ حجز
  SELECT s.v FROM (SELECT CASE WHEN jsonb_typeof(value->p_key) = 'number' THEN LEAST((value->>p_key)::numeric, 253402300799000)::bigint END AS v
                     FROM public.platform_settings WHERE key = 'booking_holds' LIMIT 1) s
   WHERE s.v >= EXTRACT(EPOCH FROM now()) * 1000 + public.taki_booking_hold_min() * 3600000;
$function$;

CREATE OR REPLACE FUNCTION public.taki_pickup_hold_max()
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- لا ينزل عن أقلّ مهلة (وإلّا صار المدى مقلوباً فيُرفض كلُّ رقم). وسقفٌ بتاريخ: ما بقي عليه إلى ربع ساعةٍ أدنى.
  SELECT GREATEST(public.taki_booking_hold_min(), LEAST(public.taki_hold_limit(), COALESCE(
    round(floor((public.taki_hold_until('max_pickup_until') - EXTRACT(EPOCH FROM now()) * 1000) / 900000) / 4, 2),
    (SELECT NULLIF(value->>'max_pickup_hours','')::numeric
       FROM public.platform_settings WHERE key = 'booking_holds' LIMIT 1), 744)));
$function$;

CREATE OR REPLACE FUNCTION public.taki_pickup_hold_until(p_store_id text)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    (SELECT (EXTRACT(EPOCH FROM LEAST(sp.hold_pickup_until, public.taki_pickup_until_last())) * 1000)::bigint
       FROM public.store_profiles sp
      WHERE sp.store_id = p_store_id
        AND sp.hold_pickup_until >= now() + public.taki_booking_hold_min() * interval '1 hour'),
    -- ومن لم يختر ساعاتٍ ولا موعداً يسري عليه موعدُ المنصّة
    CASE WHEN NOT EXISTS (SELECT 1 FROM public.store_profiles sp WHERE sp.store_id = p_store_id AND sp.hold_pickup_hours IS NOT NULL)
         THEN public.taki_hold_until('pickup_until')
         -- ومن اختار ساعاتٍ تتجاوز سقفاً وضعه المديرُ تاريخاً فموعدُه ذلك التاريخ: يُقال بيومه، لا «100 يوم و5.25 ساعة»
         WHEN EXISTS (SELECT 1 FROM public.store_profiles sp WHERE sp.store_id = p_store_id
                       AND now() + sp.hold_pickup_hours * interval '1 hour' > to_timestamp(public.taki_hold_until('max_pickup_until') / 1000.0))
         THEN public.taki_hold_until('max_pickup_until') END);
$function$;

-- ③ شبكةُ أمان المندوب من انطلاقه: مهلةُ توصيلٍ بالأيّام كانت تستهلكها كلَّها قبل أن يخرج، فيُلغى طلبٌ في الطريق بعد ساعة
CREATE OR REPLACE FUNCTION public.taki_autocancel_blocked(p_barcode text, p_booked_at bigint, p_expiry_time bigint, p_paid boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$

  -- (أ) طلبٌ دفع صاحبه بالبطاقة لا يُلغى تلقائياً أبداً. إلغاؤه يخلق مطالبة
  --     استرداد كاذبة، ولا أحد يراجعها.
  SELECT COALESCE(p_paid, false)
      -- (ب) وطلبُ توصيلٍ توقّف عدّاده: محميٌّ حتى تنتهي شبكةُ الأمان.
      -- 🔴 v15.49 — تُقرأ حقيقةُ الانطلاق لا `status`: كان المنظّفُ يكتب
      --    `cancelled` بعد ساعةٍ من صمت الهاتف فتسقط الحمايةُ ويُلغى طلبٌ
      --    وصل صاحبَه فعلاً وتعود بضاعتُه للبيع.
      -- 🔴 وشبكةُ الأمان كانت تساوي صفراً عند الحدّ (مهلةٌ ٧٢ وشبكةٌ ٧٢):
      --    فكلُّ طلبٍ يُحمى حتى **ساعةٍ بعد انتهاء مهلته هو** على الأقلّ،
      --    فلا تُنقص مهلةُ تاجرٍ ولا تبقى الحمايةُ معدومةً عند أيّ ضبط.
      OR ( public.taki_delivery_hold_stopped(p_barcode)
           AND GREATEST(
                 -- v17.58 — وتُحسب من انطلاق المندوب (أو أوّلِ ما بدأ التجهيز) لا من الحجز وحده
                 GREATEST(COALESCE(p_booked_at, 0), COALESCE((SELECT (EXTRACT(EPOCH FROM COALESCE(t.dispatched_at, t.started_at, t.created_at)) * 1000)::bigint
                                                               FROM public.delivery_tracks t WHERE t.barcode = upper(btrim(p_barcode))), 0))
                   + (public.taki_booking_grace_hours() * 3600000)::bigint,
                 COALESCE(p_expiry_time, 0) + 3600000)
               > (EXTRACT(EPOCH FROM NOW())*1000)::bigint );
$function$;

-- ④ من له طلبٌ قائم يبقى جهازُه مسجَّلاً: تذكيرُ آخر يومٍ بعد أشهرٍ لا يجد إلى أين يصل
CREATE OR REPLACE FUNCTION public.prune_push_subscriptions()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_n integer;
BEGIN
  DELETE FROM public.push_subscriptions t
   WHERE coalesce(t.last_used_at, t.created_at) < now() - interval '90 days'
     AND NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.user_id = t.user_id AND b.status IN ('pending','acknowledged'))
     AND NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.store_id = t.user_id AND b.status IN ('pending','acknowledged'));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END
$function$;

CREATE OR REPLACE FUNCTION public.prune_device_push_tokens()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_n integer;
BEGIN
  DELETE FROM public.device_push_tokens t
   WHERE coalesce(t.last_used_at, t.created_at) < now() - interval '90 days'
     AND NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.user_id = t.user_id AND b.status IN ('pending','acknowledged'))
     AND NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.store_id = t.user_id AND b.status IN ('pending','acknowledged'));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END
$function$;

-- ⑤ والحسابُ الموقوف كالمغلق: لا يدخل صاحبُه، فلا تنتظره طلباتٌ أشهراً. وتعود مواعيدُها إن عاد. والمشتري يُقال له
ALTER TABLE taki_internal.holds_cut ADD COLUMN IF NOT EXISTS told boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.tr_closed_account_holds()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_now  bigint := (EXTRACT(EPOCH FROM now())*1000)::bigint;
  -- نهايةُ اليوم الثالث بعد اليوم بتوقيت السعودية: الإشعارُ يقول يوماً، فيشمله كلَّه
  v_end  bigint := (EXTRACT(EPOCH FROM (date_trunc('day', now() AT TIME ZONE 'Asia/Riyadh') + interval '3 days 23 hours 59 minutes') AT TIME ZONE 'Asia/Riyadh')*1000)::bigint;
  v_gone boolean := NEW.deleted_at IS NOT NULL OR COALESCE(NEW.is_suspended, false);
  v_shop text := NULLIF(btrim(NEW.shop), '');
  v_ar   text := 'المتجر' || COALESCE(' «' || v_shop || '»', '');
  v_en   text := 'The store' || COALESCE(' “' || v_shop || '”', '');
BEGIN
  IF v_gone THEN
    WITH kept AS (
      INSERT INTO taki_internal.holds_cut (barcode, expiry_time, told)
      SELECT b.barcode, b.expiry_time, b.store_id = NEW.id AND b.user_id IS DISTINCT FROM NEW.id FROM public.bookings b
       WHERE (b.user_id = NEW.id OR b.store_id = NEW.id) AND b.status IN ('pending','acknowledged') AND b.paid_at IS NULL AND b.expiry_time > v_end
      ON CONFLICT (barcode) DO UPDATE SET expiry_time = EXCLUDED.expiry_time, told = holds_cut.told OR EXCLUDED.told
      RETURNING barcode),
    cut AS (
      -- وتذكيرُ «توجّه للاستلام» و«المتجر يغلق قريباً» لا يُرسلان عن متجرٍ لا يعمل: يعودان مع الموعد
      UPDATE public.bookings b SET expiry_time = v_end, expiry_warned = true, closing_warned = true FROM kept k WHERE b.barcode = k.barcode
      RETURNING b.barcode, b.user_id, b.store_id, b.deal_id)
    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    SELECT c.user_id, '⏳ تغيّر موعد طلبك', '⏳ Your order’s deadline changed',
           v_ar || ' غير متاح حالياً. طلبك' || COALESCE(' «' || i.name || '»', '') || ' يبقى محجوزاً حتى ' || taki_internal.day_text(to_timestamp(v_end / 1000.0), 'ar') || '، ثم يُلغى تلقائياً. وإن عاد المتجر قبل ذلك عاد موعدك كما كان.',
           v_en || ' is not available right now. Your order' || COALESCE(' “' || i.name || '”', '') || ' stays held until ' || taki_internal.day_text(to_timestamp(v_end / 1000.0), 'en') || ', then it is cancelled automatically. If the store returns before then, your original deadline returns too.',
           'booking', jsonb_build_object('audience','buyer','event','deadline','barcode',c.barcode,'dealId',c.deal_id)
      FROM cut c LEFT JOIN LATERAL (SELECT NULLIF(btrim(d.item_name), '') AS name FROM public.deals d WHERE d.id = c.deal_id) i ON true
     WHERE c.store_id = NEW.id AND c.user_id IS DISTINCT FROM NEW.id;
  ELSE
    WITH back AS (
      -- ولا تُقصّر العودةُ موعداً زاد بعد القصّ
      UPDATE public.bookings b SET expiry_time = GREATEST(b.expiry_time, h.expiry_time), expiry_warned = false, closing_warned = false
        FROM taki_internal.holds_cut h
       WHERE h.barcode = b.barcode AND (b.user_id = NEW.id OR b.store_id = NEW.id) AND b.status IN ('pending','acknowledged')
         AND NOT EXISTS (SELECT 1 FROM public.users o WHERE o.id IN (b.user_id, b.store_id) AND (o.deleted_at IS NOT NULL OR COALESCE(o.is_suspended, false)))
      RETURNING b.barcode, b.user_id, b.store_id, b.deal_id, b.expiry_time, b.paid_at, h.told)
    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    SELECT c.user_id, '✅ عاد موعد طلبك', '✅ Your order’s deadline is back',
           'عاد المتجر' || COALESCE(' «' || s.shop || '»', '') || '، وطلبك' || COALESCE(' «' || i.name || '»', '') || ' محجوز حتى ' || taki_internal.day_text(to_timestamp(c.expiry_time / 1000.0), 'ar')
             || to_char(to_timestamp(c.expiry_time / 1000.0) AT TIME ZONE 'Asia/Riyadh', '"، الساعة "FMHH12:MI') || CASE WHEN extract(hour FROM to_timestamp(c.expiry_time / 1000.0) AT TIME ZONE 'Asia/Riyadh') < 12 THEN ' ص' ELSE ' م' END || ' كما كان.',
           'The store' || COALESCE(' “' || s.shop || '”', '') || ' is back, and your order' || COALESCE(' “' || i.name || '”', '') || ' is held until ' || taki_internal.day_text(to_timestamp(c.expiry_time / 1000.0), 'en')
             || to_char(to_timestamp(c.expiry_time / 1000.0) AT TIME ZONE 'Asia/Riyadh', '" at "FMHH12:MI AM') || ' as before.',
           'booking', jsonb_build_object('audience','buyer','event','deadline','barcode',c.barcode,'dealId',c.deal_id)
      FROM back c LEFT JOIN LATERAL (SELECT NULLIF(btrim(d.item_name), '') AS name FROM public.deals d WHERE d.id = c.deal_id) i ON true
                  LEFT JOIN LATERAL (SELECT NULLIF(btrim(o.shop), '') AS shop FROM public.users o WHERE o.id = c.store_id) s ON true
     -- وآخرُ العائدين قد يكون المشتري نفسَه: يُقال له إن كان قيل له من قبلُ إن موعدَه قُصّر
     -- وما قُصّ ثمّ دُفع يُقال عنه ما يُقال عن المدفوع أدناه
     WHERE c.paid_at IS NULL AND (c.told OR c.store_id = NEW.id) AND c.user_id IS DISTINCT FROM c.store_id AND c.expiry_time > v_now;
    DELETE FROM taki_internal.holds_cut h USING public.bookings b
     WHERE b.barcode = h.barcode AND (b.expiry_time >= h.expiry_time OR b.status NOT IN ('pending','acknowledged'));
  END IF;
  -- والمدفوعُ لا يُلغى تلقائياً فلا يُقصّ موعدُه: يُقال لصاحبه إن المتجر غاب أو عاد، بلا تاريخٍ لا يعنيه، ولا يُذكَّر بأن
  -- متجراً غائباً «يغلق قريباً»
  WITH paid AS (
    UPDATE public.bookings b SET closing_warned = v_gone
     WHERE b.store_id = NEW.id AND b.user_id IS DISTINCT FROM NEW.id AND b.status IN ('pending','acknowledged') AND b.paid_at IS NOT NULL
    RETURNING b.barcode, b.user_id, b.deal_id)
  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  SELECT b.user_id, CASE WHEN v_gone THEN '⏳ المتجر غير متاح حالياً' ELSE '✅ عاد المتجر' END, CASE WHEN v_gone THEN '⏳ The store is not available right now' ELSE '✅ The store is back' END,
         CASE WHEN v_gone THEN v_ar || ' غير متاح حالياً.' ELSE 'عاد ' || v_ar || '.' END || ' وطلبك المدفوع' || COALESCE(' «' || i.name || '»', '') || ' باقٍ كما هو، ولا يُلغى تلقائياً.',
         v_en || CASE WHEN v_gone THEN ' is not available right now.' ELSE ' is back.' END || ' Your paid order' || COALESCE(' “' || i.name || '”', '') || ' stays as it is and is not cancelled automatically.',
         'booking', jsonb_build_object('audience','buyer','event','deadline','barcode',b.barcode,'dealId',b.deal_id)
    FROM paid b LEFT JOIN LATERAL (SELECT NULLIF(btrim(d.item_name), '') AS name FROM public.deals d WHERE d.id = b.deal_id) i ON true;
  RETURN NULL;
END
$function$;
DROP TRIGGER IF EXISTS tr_zy_closed_account_holds ON public.users;
CREATE TRIGGER tr_zy_closed_account_holds AFTER UPDATE OF deleted_at, is_suspended ON public.users
  FOR EACH ROW WHEN ((OLD.deleted_at IS NOT NULL OR COALESCE(OLD.is_suspended, false)) IS DISTINCT FROM (NEW.deleted_at IS NOT NULL OR COALESCE(NEW.is_suspended, false)))
  EXECUTE FUNCTION public.tr_closed_account_holds();

-- بطاقةٌ أقدمُ من هذا الإصدار (في تطبيق الجوّال) تحفظ الساعات وتُعيد التاريخ كما قرأته، فتقول «سرت» وهو الساري لا هي.
-- وبطاقةُ اليوم لا تغيّر الاثنين إلّا معاً: من كتب ساعاتٍ محت التاريخ، ومن كتب تاريخاً بقيت ساعاتُه.
CREATE OR REPLACE FUNCTION public.tr_booking_holds_dates()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  -- وساعاتٌ لم تكن مكتوبةً أصلاً ليست تغييراً: البطاقةُ الأقدم تكتب افتراضَها مع كلّ حفظ
  IF OLD.value ? 'pickup_hours' AND NEW.value->'pickup_hours' IS DISTINCT FROM OLD.value->'pickup_hours' AND NEW.value->'pickup_until' IS NOT DISTINCT FROM OLD.value->'pickup_until' THEN
    NEW.value := NEW.value - 'pickup_until';
  END IF;
  IF OLD.value ? 'max_pickup_hours' AND NEW.value->'max_pickup_hours' IS DISTINCT FROM OLD.value->'max_pickup_hours' AND NEW.value->'max_pickup_until' IS NOT DISTINCT FROM OLD.value->'max_pickup_until' THEN
    NEW.value := NEW.value - 'max_pickup_until';
  END IF;
  RETURN NEW;
END
$function$;
DROP TRIGGER IF EXISTS tr_booking_holds_dates ON public.platform_settings;
CREATE TRIGGER tr_booking_holds_dates BEFORE UPDATE OF value ON public.platform_settings
  FOR EACH ROW WHEN (NEW.key = 'booking_holds' AND jsonb_typeof(NEW.value) = 'object')
  EXECUTE FUNCTION public.tr_booking_holds_dates();

-- ⑦ أمرُ v17.57 القديم لو شُغّل بعد هذه أرجع دوالَّ السقف والموعد إلى نصّها السابق بصمت، فيسقط تاريخُ المدير ولا يُقال.
--    وحارسُه يتوقّف عند نصٍّ لا يعرفه بلا تغيير ⇒ يُوسَم نصٌّ ممّا يفحصه بسطر. ومن أعاد هجرات هذا الإصدار كلَّها
--    رفعت `v17_58_0_before_rerun.sql` الوسمَ قبلها، وعاد هنا.
DO $mark$
DECLARE v text := pg_get_functiondef('taki_internal.minutes_text(integer,text)'::regprocedure);
BEGIN
  IF position('-- v17.58:' IN v) = 0 THEN
    EXECUTE replace(v, 'AS $function$', 'AS $function$' || E'\n  -- v17.58: بعد هذا الوسم يرفض أمرُ v17.57 القديمُ أن يعمل وحدَه، فلا يُرجع دوالَّ المهلة إلى نصّها السابق');
  END IF;
END
$mark$;

-- من ينادي الجديدتين: الحدُّ لبطاقة المدير (رقمٌ ثابت لا يقول شيئاً عن أحد)، والموعدُ لدوالّ القاعدة وحدها
REVOKE ALL ON FUNCTION public.taki_hold_limit(), public.taki_hold_until(text), public.tr_booking_holds_dates() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.taki_hold_limit() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.taki_hold_until(text) TO service_role;

-- تحقّقٌ قبل الاعتماد: كلُّ نصٍّ كما جُرِّب، ومن ينادي ماذا كما كان، والمشغّلُ على الحقلين
DO $verify$
DECLARE r record; v text;
BEGIN
  FOR r IN SELECT * FROM v1758_text LOOP
    SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure(r.sig);
    IF v IS DISTINCT FROM r.becomes THEN RAISE EXCEPTION '🔴 v17.58: لم يُكتب نصُّ % كما جُرِّب (%)', r.sig, v; END IF;
    IF r.was IS NOT NULL AND (SELECT p.proacl::text FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig)) IS DISTINCT FROM r.acl THEN
      RAISE EXCEPTION '🔴 v17.58: صلاحيّاتُ % ليست كما كانت', r.sig;
    END IF;
  END LOOP;
  IF has_function_privilege('anon', 'public.taki_hold_until(text)', 'EXECUTE') OR NOT has_function_privilege('authenticated', 'public.taki_hold_limit()', 'EXECUTE') THEN
    RAISE EXCEPTION '🔴 v17.58: صلاحيّاتُ الدالّتين الجديدتين ليست كما يجب';
  END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgrelid = 'public.users'::regclass AND tgname = 'tr_zy_closed_account_holds' AND tgenabled = 'O' AND array_length(tgattr::int2[], 1) = 2) <> 1 THEN
    RAISE EXCEPTION '🔴 v17.58: مشغّلُ الحساب المغلق أو الموقوف ليس كما يجب';
  END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgrelid = 'public.platform_settings'::regclass AND tgname = 'tr_booking_holds_dates' AND tgenabled = 'O') <> 1 THEN
    RAISE EXCEPTION '🔴 v17.58: مشغّلُ مهلة الحجز ليس كما يجب';
  END IF;
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'أطول مهلة يقبلها الخادم (بالساعات)', public.taki_hold_limit()::text),
  (2, 'النصوص المكتوبة', (SELECT count(*)::text FROM v1758_text t JOIN pg_proc p ON p.oid = to_regprocedure(t.sig) AND md5(p.prosrc) = t.becomes) || ' من ' || (SELECT count(*) FROM v1758_text)),
  (3, 'أقصى مهلة استلام يختارها التاجر الآن (بالساعات)', public.taki_pickup_hold_max()::text),
  (4, 'طلبات قائمة لم تُمس', (SELECT count(*)::text FROM public.bookings WHERE status IN ('pending','acknowledged')))
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
