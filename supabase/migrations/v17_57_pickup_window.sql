\set ON_ERROR_STOP on
-- ════════════════════════════════════════════════════════════════════════════
-- v17.57 — مهلةُ الاستلام تصل شهراً، ويحدّدها التاجرُ بالساعات أو الأيّام أو بتاريخٍ ووقت
-- ════════════════════════════════════════════════════════════════════════════
-- كان للمهلتين (الاستلام والتوصيل) سقفٌ واحد. صار للاستلام سقفُه: مفتاحُ `max_pickup_hours` في صفّ `booking_holds`
-- (٧٤٤ ساعة = ٣١ يوماً، فيبلغ «مثلَ هذا اليوم من الشهر القادم» دائماً)، ويغيّره المدير. وسقفُ التوصيل كما هو.
-- وصار للتاجر أن يختار موعداً بعينه (`hold_pickup_until`): كلُّ حجزٍ يبقى إليه، فإذا اقترب أو مضى عادت مدّتُه المعتادة.
--
-- 🪤 حارسُ صفّ المتجر كان يقيس الاستلامَ بسقف التوصيل عند كلّ حفظٍ مباشر ⇒ من اختار عشرةَ أيّامٍ لا يحفظ بعدها
--    سياسةً ولا رسومَ توصيل. صار يقيسه بسقفه، وعند تغييره وحده.
-- 🪤 وما كان صواباً لساعات لا يصحّ لأيّام: «المحلُّ على وشك الإغلاق — استلم قبله» كان يُرسل أوّلَ ليلةٍ ولو بقي للمشتري
--    أسبوعان، ثمّ لا يُرسل ليلةَ انتهائها. صار لمن لا يفتح المتجرُ ثانيةً قبل انتهاء مهلته. وإشعارُ «انتهت مدة الحجز»
--    كان يقول «ساعتان» أيّاً كانت.
-- 🪤 وزرُّ «استلمت طلبي» لمن لم يؤكّد له المتجرُ كان يُفتح في آخر المهلة، والمحادثةُ بعد الإلغاء تُقفل بعد ساعاتٍ من
--    موعدها: الأوّلُ لا يتجاوز ثلاثةَ أيّامٍ كما كان، والثانيةُ تُحسب من لحظة الإلغاء.
-- 🪤 وتذكيرُ «باقٍ 15 دقيقة» لمن حُجز له أسابيع يصل بعد فوات الأوان: يصله قبل يوم. وحسابٌ يُحذف لا يُبقي بضاعةً
--    محجوزةً شهراً: ثلاثةُ أيّامٍ على الأكثر، ومن تراجع عن حذفه عادت مواعيدُ طلباته كما وُعد بها.
-- 🪤 النسخُ القديمة من التطبيق تقرأ `hold_pickup_hours` ولا تعرف الموعد ⇒ تقول ما بقي عليه مقرّباً إلى ربعٍ أدنى، فلا تعِد
--    بأكثر منه. وحفظُها لساعاتٍ كما هي لا يمحو موعداً حُدّد من الموقع.
-- ════════════════════════════════════════════════════════════════════════════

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
CREATE TEMP TABLE v1757_text (sig text PRIMARY KEY, was text NOT NULL, becomes text NOT NULL, must boolean NOT NULL) ON COMMIT DROP;
INSERT INTO v1757_text VALUES
  ('public.taki_booking_hold_hours(text,text)',            '55ff6a2d33fe325ccc8be41473bbd0c5', 'c978f3a7e69f0405090590ff878f2802', true),
  ('public.tr_ad_set_booking_hold()',                      '5e45649928cf4b1244d30e68e1912319', '0f9f966c5cfa10b591d60984e790bb64', true),
  ('public.store_policies(text)',                          'f99198e5852a52f0a47905040966c27f', '0acfb2c7266e50a4e7989dcc93ef7a34', true),
  ('public.merchant_set_booking_holds(numeric,numeric)',   '5d3add863358b5b7af14ada466f80c9f', 'abe703b194b033e394de2dd6abbcadcd', true),
  ('public.notify_shops_closing_soon()',                   'b7d8c4cce8c949dfd68e96d70517784d', '55f58b85ae1eb76da949bd8a31bb621d', true),
  ('public.tr_guard_store_billing()',                      'c584c8d62a64483b0ec0cd3321197c72', '79fbceae0f9f48dbc17b4c1d9d014ad2', true),
  ('public.handle_booking_notification()',                 '166ca100fd5368103643307028367233', '6e0cb7ecdea7d6dbbb02ed03835b0c2e', true),
  ('public.taki_self_close_opens_at(public.bookings)',      'd43a952028f9e0457e59a935e4c1580b', 'd7160186ad48a7804c528e3d0f2746d5', true),
  ('public.guard_booking_status()',                        'f4a09b1039cf5cb7d554513f5da367a5', '7047df12929e8ad97092547e971a04d8', true),
  ('public.warn_expiring_bookings()',                      '997645a11bf093bf0de0373cf3ff1aab', 'd6934583a938b0e51d31b588872e3f88', true),
  ('taki_internal.minutes_text(integer,text)',             '3fd80241888f6bdb955e90145910c5ad', '666db529fc2f5756806adc3b2eb28f0f', true),
  -- البوتان مطفآن، ونصٌّ آخر لحجزهما لا يوقف مهلةَ الموقع: يُترك كما هو ويُقال في الجدول.
  ('public.bot_book_deal(bigint,text,integer,text,text,text,text,text)', 'd9b8dcc46b684f23a8ba322e07f1f27f', '0e3f9b221e1bd88e418aa6cb18141852', false);
DO $known$
DECLARE r record; v text;
BEGIN
  FOR r IN SELECT * FROM v1757_text WHERE must LOOP
    SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure(r.sig);
    IF v IS NULL OR v NOT IN (r.was, r.becomes) THEN
      RAISE EXCEPTION '🔴 v17.57: نصُّ % غيرُ المعروف (%) — لم يُغيَّر شيء', r.sig, COALESCE(v, 'غيرُ موجود');
    END IF;
  END LOOP;
END
$known$;

-- ① ما يُخزَّن: موعدُ التاجر، وسقفُ الاستلام في إعدادات المدير (لا يُدهس إن كُتب من قبل)
ALTER TABLE public.store_profiles ADD COLUMN IF NOT EXISTS hold_pickup_until timestamptz;
COMMENT ON COLUMN public.store_profiles.hold_pickup_until IS 'v17.57 — موعدٌ يبقى إليه كلُّ حجز استلام. فارغٌ: المدّةُ بالساعات. يُكتب من merchant_set_hold وحدها.';
INSERT INTO public.platform_settings (key, value) VALUES ('booking_holds', '{"max_pickup_hours": 744}')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value || platform_settings.value
  WHERE NOT platform_settings.value ? 'max_pickup_hours';

-- ② سقفُ الاستلام، وآخرُ موعدٍ يُقبل
CREATE OR REPLACE FUNCTION public.taki_pickup_hold_max()
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- لا ينزل عن أقلّ مهلة (وإلّا صار المدى مقلوباً فيُرفض كلُّ رقم)، ولا يزيد على سنة.
  SELECT GREATEST(public.taki_booking_hold_min(), LEAST(8760, COALESCE(
    (SELECT NULLIF(value->>'max_pickup_hours','')::numeric
       FROM public.platform_settings WHERE key = 'booking_holds' LIMIT 1), 744)));
$function$;

CREATE OR REPLACE FUNCTION public.taki_pickup_until_last()
 RETURNS timestamptz
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- آخرُ دقيقةٍ من اليوم الذي يبلغه السقف بتوقيت الرياض: من اختار آخرَ يومٍ فله ساعاتُه كلُّها.
  SELECT (date_trunc('day', (now() + public.taki_pickup_hold_max() * interval '1 hour') AT TIME ZONE 'Asia/Riyadh')
          + interval '1 day' - interval '1 minute') AT TIME ZONE 'Asia/Riyadh';
$function$;

-- ③ موعدُ المتجر الساري (ميلّي ثانية)، أو العدمُ حين لا موعدَ أو لم يبقَ عليه ما يكفي مشترياً
CREATE OR REPLACE FUNCTION public.taki_pickup_hold_until(p_store_id text)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT (EXTRACT(EPOCH FROM LEAST(sp.hold_pickup_until, public.taki_pickup_until_last())) * 1000)::bigint
    FROM public.store_profiles sp
   WHERE sp.store_id = p_store_id
     AND sp.hold_pickup_until >= now() + public.taki_booking_hold_min() * interval '1 hour';
$function$;

-- ④ المدّةُ المعتادة: ما اختاره التاجر بالساعات مقصوصاً بمداه، وإلّا إعدادُ المنصّة
CREATE OR REPLACE FUNCTION public.taki_booking_hold_usual(p_fulfillment text, p_store_id text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    (SELECT GREATEST(public.taki_booking_hold_min(),
              CASE WHEN COALESCE(p_fulfillment,'pickup') = 'delivery'
                   THEN LEAST(public.taki_booking_hold_max(), sp.hold_delivery_hours)
                   ELSE LEAST(public.taki_pickup_hold_max(), sp.hold_pickup_hours) END)
       FROM public.store_profiles sp
      WHERE sp.store_id = p_store_id
        AND (CASE WHEN COALESCE(p_fulfillment,'pickup') = 'delivery'
                  THEN sp.hold_delivery_hours ELSE sp.hold_pickup_hours END) IS NOT NULL
      LIMIT 1),
    public.taki_booking_hold_hours(p_fulfillment)
  );
$function$;

CREATE OR REPLACE FUNCTION public.taki_booking_hold_hours(p_fulfillment text, p_store_id text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    -- موعدٌ سارٍ: ما بقي عليه إلى ربعِ ساعةٍ أدنى — تقرؤه النسخُ التي لا تعرف الموعد
    (SELECT round(floor((public.taki_pickup_hold_until(p_store_id) - EXTRACT(EPOCH FROM now()) * 1000) / 900000) / 4, 2)
      WHERE COALESCE(p_fulfillment,'pickup') <> 'delivery'),
    public.taki_booking_hold_usual(p_fulfillment, p_store_id)
  );
$function$;

-- ⑤ ما يُكتب على الحجز
CREATE OR REPLACE FUNCTION public.tr_ad_set_booking_hold()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_kind text := COALESCE(NEW.fulfillment, 'pickup');
BEGIN
  NEW.booked_at := COALESCE(NEW.booked_at, (EXTRACT(EPOCH FROM NOW())*1000)::bigint);
  -- ⚠️ الدرس المدفوع (v12.07): لا تُقصّ المهلة إلى نهاية العرض إطلاقاً.
  -- v17.57 — وموعدُ المتجر يُكتب كما هو؛ وإلّا فمهلةُ **هذا المتجر**: استثناؤه إن وُجد، ثمّ المنصّة.
  NEW.expiry_time := COALESCE(
    CASE WHEN v_kind <> 'delivery' THEN public.taki_pickup_hold_until(NEW.store_id) END,
    NEW.booked_at + (public.taki_booking_hold_usual(v_kind, NEW.store_id) * 3600000)::bigint);
  RETURN NEW;
END;
$function$;

-- ⑥ ما يقرؤه الموقع والتطبيق
CREATE OR REPLACE FUNCTION public.store_policies(p_store_id text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'refund_policy', NULLIF(btrim(COALESCE(sp.refund_policy, '')), ''),
    'store_terms',   NULLIF(btrim(COALESCE(sp.store_terms,   '')), '')))
    || jsonb_build_object(
    'hold_pickup_hours',    public.taki_booking_hold_hours('pickup',   p_store_id),
    'hold_delivery_hours',  public.taki_booking_hold_hours('delivery', p_store_id),
    'hold_pickup_custom',   sp.hold_pickup_hours,
    'hold_delivery_custom', sp.hold_delivery_hours,
    -- v15.50 — الأرضيّةُ تصل الواجهةَ كما يصل السقف، فلا رقمَ مكتوبٌ فيها.
    'hold_min_hours',       public.taki_booking_hold_min(),
    'hold_max_hours',       public.taki_booking_hold_max(),
    -- v17.57 — سقفُ الاستلام وحده، وموعدُه الساري والمحفوظ، والمدّةُ بعده. ووجودُها يقول للموقع إن الخادم يعرفها.
    'hold_pickup_max',      public.taki_pickup_hold_max(),
    'hold_pickup_usual',    public.taki_booking_hold_usual('pickup', p_store_id),
    'hold_pickup_until',    public.taki_pickup_hold_until(p_store_id),
    'hold_pickup_until_saved', (EXTRACT(EPOCH FROM sp.hold_pickup_until) * 1000)::bigint)
    FROM (SELECT 1) z
    LEFT JOIN public.store_profiles sp ON sp.store_id = p_store_id;
$function$;

-- ⑦ بابُ التاجر: مهلةٌ واحدةٌ في كلّ نداء، فلا تكتب بطاقةُ التوصيل على الاستلام ولا العكس
CREATE OR REPLACE FUNCTION public.merchant_set_hold(p_kind text, p_hours numeric DEFAULT NULL, p_until timestamptz DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_me     text := (SELECT auth.uid()::text);
  v_pickup boolean := p_kind IS NOT DISTINCT FROM 'pickup';
  v_min    numeric := public.taki_booking_hold_min();
  v_max    numeric := CASE WHEN v_pickup THEN public.taki_pickup_hold_max() ELSE public.taki_booking_hold_max() END;
  v_last   timestamptz := public.taki_pickup_until_last();
  v_row    record;
BEGIN
  IF v_me IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u
                  WHERE u.id = v_me AND u.user_type <> 'buyer' AND u.deleted_at IS NULL) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_A_MERCHANT');
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('pickup', 'delivery') OR (p_until IS NOT NULL AND NOT v_pickup) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_KIND');
  END IF;
  -- ما خرج عن المدى يُرفض ولا يُقصّ بصمت، ومعه مداه: التاجرُ كتب رقماً، فتغييرُه تحت يده كذبٌ هادئ.
  IF p_hours IS NOT NULL AND (p_hours < v_min OR p_hours > v_max) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'OUT_OF_RANGE', 'min', v_min, 'max', v_max);
  END IF;
  IF p_until IS NOT NULL AND (p_until < now() + v_min * interval '1 hour' OR p_until > v_last) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNTIL_OUT_OF_RANGE', 'min', v_min, 'max', v_max,
                              'last', (EXTRACT(EPOCH FROM v_last) * 1000)::bigint);
  END IF;

  IF v_pickup THEN
    INSERT INTO public.store_profiles (store_id, hold_pickup_hours, hold_pickup_until) VALUES (v_me, p_hours, p_until)
    ON CONFLICT (store_id) DO UPDATE
      SET hold_pickup_hours = EXCLUDED.hold_pickup_hours, hold_pickup_until = EXCLUDED.hold_pickup_until, updated_at = now();
  ELSE
    INSERT INTO public.store_profiles (store_id, hold_delivery_hours) VALUES (v_me, p_hours)
    ON CONFLICT (store_id) DO UPDATE SET hold_delivery_hours = EXCLUDED.hold_delivery_hours, updated_at = now();
  END IF;

  SELECT CASE WHEN v_pickup THEN sp.hold_pickup_hours ELSE sp.hold_delivery_hours END AS hours, sp.hold_pickup_until AS until
    INTO v_row FROM public.store_profiles sp WHERE sp.store_id = v_me;
  IF v_row.hours IS DISTINCT FROM p_hours OR (v_pickup AND v_row.until IS DISTINCT FROM p_until) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'WRITE_NOT_CONFIRMED');
  END IF;
  RETURN public.store_policies(v_me) || jsonb_build_object('ok', true);
END
$function$;

-- بابُ النسخ القديمة من التطبيق: بتوقيعه وجوابه، وسقفُ الاستلام سقفُه
CREATE OR REPLACE FUNCTION public.merchant_set_booking_holds(p_pickup numeric, p_delivery numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_me  text := (SELECT auth.uid()::text);
  v_max numeric := public.taki_booking_hold_max();
  v_far numeric := public.taki_pickup_hold_max();
  v_min numeric := public.taki_booking_hold_min();
  v_rp  numeric;
  v_rd  numeric;
BEGIN
  IF v_me IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u
                  WHERE u.id = v_me AND u.user_type <> 'buyer' AND u.deleted_at IS NULL) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_A_MERCHANT');
  END IF;

  -- العدمُ يعني «اتبع المنصّة»؛ وما دون الأرضيّة أو فوق السقف يُرفض صريحاً لا يُقصّ بصمت.
  IF p_pickup IS NOT NULL AND (p_pickup < v_min OR p_pickup > v_far) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'PICKUP_OUT_OF_RANGE', 'min', v_min, 'max', v_far);
  END IF;
  IF p_delivery IS NOT NULL AND (p_delivery < v_min OR p_delivery > v_max) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'DELIVERY_OUT_OF_RANGE', 'min', v_min, 'max', v_max);
  END IF;

  -- موعدٌ حُدّد من الموقع لا يمحوه حفظُ التوصيل من نسخةٍ لا تعرفه: يمحوه تغييرُ ساعات الاستلام وحده.
  INSERT INTO public.store_profiles AS sp (store_id, hold_pickup_hours, hold_delivery_hours)
  VALUES (v_me, p_pickup, p_delivery)
  ON CONFLICT (store_id) DO UPDATE
    SET hold_pickup_until   = CASE WHEN sp.hold_pickup_hours IS NOT DISTINCT FROM EXCLUDED.hold_pickup_hours THEN sp.hold_pickup_until END,
        hold_pickup_hours   = EXCLUDED.hold_pickup_hours,
        hold_delivery_hours = EXCLUDED.hold_delivery_hours,
        updated_at          = now();

  SELECT sp.hold_pickup_hours, sp.hold_delivery_hours INTO v_rp, v_rd
    FROM public.store_profiles sp WHERE sp.store_id = v_me;
  IF v_rp IS DISTINCT FROM p_pickup OR v_rd IS DISTINCT FROM p_delivery THEN
    RETURN jsonb_build_object('ok', false, 'error', 'WRITE_NOT_CONFIRMED');
  END IF;

  RETURN jsonb_build_object('ok', true,
    'hold_pickup_custom',   v_rp,
    'hold_delivery_custom', v_rd,
    'hold_pickup_hours',    public.taki_booking_hold_hours('pickup',   v_me),
    'hold_delivery_hours',  public.taki_booking_hold_hours('delivery', v_me),
    'hold_min_hours',       v_min,
    'hold_max_hours',       v_max);
END
$function$;

-- ⑧ «المحلُّ على وشك الإغلاق»: لمن لا يفتح المتجرُ ثانيةً قبل انتهاء مهلته
CREATE OR REPLACE FUNCTION public.notify_shops_closing_soon()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_now  bigint := (EXTRACT(EPOCH FROM NOW())*1000)::bigint;
  v_count int := 0; r record; v_wh jsonb; v_os jsonb; v_next jsonb; v_mins int; v_item text; v_shop text;
BEGIN
  FOR r IN SELECT b.* FROM public.bookings b
           WHERE b.status IN ('pending','acknowledged')
             AND COALESCE(b.closing_warned,false) = false
             AND b.expiry_time > v_now
             -- v17.57 — من بقي له أكثرُ من ثمانية أيّام يدركه يومُ عملٍ آخر حتماً (ساعاتُ المتجر أسبوعيّة): لا يُسأل عنه كلَّ مرّة.
             AND b.expiry_time <= v_now + 691200000
  LOOP
    SELECT working_hours INTO v_wh FROM public.users WHERE id = r.store_id;
    IF v_wh IS NULL THEN CONTINUE; END IF;
    v_os := public.store_is_open(v_wh);
    IF COALESCE((v_os->>'configured')::boolean,false)
       AND COALESCE((v_os->>'open')::boolean,false)
       AND (v_os->>'closes_in_min') IS NOT NULL THEN
      v_mins := (v_os->>'closes_in_min')::int;
      IF v_mins > 0 AND v_mins <= 60 THEN
        -- v17.57 — ومن يفتح له المتجرُ مرّةً أخرى، ويبقى له بعد فتحه ساعة، يُترك إلى آخر إغلاقٍ يسبق انتهاء مهلته.
        v_next := public.store_is_open(v_wh, now() + (v_mins + 1) * interval '1 minute');
        IF COALESCE((v_next->>'open')::boolean, false)
           OR v_now + (v_mins + 1 + (v_next->>'opens_in_min')::bigint) * 60000 + 3600000 < r.expiry_time THEN CONTINUE; END IF;
        SELECT item_name, shop_name INTO v_item, v_shop FROM public.deals WHERE id = r.deal_id;
        INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
        VALUES (r.user_id,
          '🔔 محل ' || COALESCE(v_shop,'التاجر') || ' على وشك الإغلاق',
          '🔔 ' || COALESCE(v_shop,'The shop') || ' is about to close',
          'محل ' || COALESCE(v_shop,'التاجر') || ' سيغلق بعد ' || public.taki_ar_minutes(v_mins) || ' — يُرجى استلام طلب ' || COALESCE(v_item,'حجزك') || ' قبل الإغلاق.',
          COALESCE(v_shop,'The shop') || ' closes in ' || v_mins || ' minutes — please collect your order for ' || COALESCE(v_item,'your booking') || ' before it closes.',
          'booking', jsonb_build_object('audience','buyer','event','closing_soon','barcode',r.barcode,'dealId',r.deal_id), NOW());
        UPDATE public.bookings SET closing_warned = true WHERE barcode = r.barcode;
        v_count := v_count + 1;
      END IF;
    END IF;
  END LOOP;
  RETURN v_count;
END; $function$;

-- ⑨ ثلاثُ دوالَّ طويلة: يُبدَّل سطرُها وحده في نصّها الذي على الخادم، ويُقاس النصُّ كلُّه بعده
CREATE TEMP TABLE v1757_cut (sig text NOT NULL, cut text NOT NULL, put text NOT NULL) ON COMMIT DROP;
INSERT INTO v1757_cut VALUES
  ('public.tr_guard_store_billing()',
   $a$    IF NEW.hold_pickup_hours IS NOT NULL
       AND (NEW.hold_pickup_hours < public.taki_booking_hold_min() OR NEW.hold_pickup_hours > public.taki_booking_hold_max()) THEN$a$,
   $b$    -- v17.57 — بسقف الاستلام، وعند تغييره وحده: سقفٌ أنزله المدير لا يقفل على المتجر بقيّةَ صفّه. والموعدُ بابُه دالّتُه.
    IF NEW.hold_pickup_until IS DISTINCT FROM OLD.hold_pickup_until THEN
      RAISE EXCEPTION 'forbidden: pickup date is written by merchant_set_hold only'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.hold_pickup_hours IS NOT NULL AND NEW.hold_pickup_hours IS DISTINCT FROM OLD.hold_pickup_hours
       AND (NEW.hold_pickup_hours < public.taki_booking_hold_min() OR NEW.hold_pickup_hours > public.taki_pickup_hold_max()) THEN$b$),
  ('public.tr_guard_store_billing()',
   $a$    IF NEW.hold_delivery_hours IS NOT NULL
       AND ($a$,
   $b$    IF NEW.hold_delivery_hours IS NOT NULL AND NEW.hold_delivery_hours IS DISTINCT FROM OLD.hold_delivery_hours
       AND ($b$),
  ('public.handle_booking_notification()', $a$ || ' (ساعتان) فأُلغي تلقائياً$a$, $b$ || ' فأُلغي تلقائياً$b$),
  ('public.handle_booking_notification()', $a$ || ' expired (2h window) and was$a$, $b$ || ' expired and was$b$),
  ('public.taki_self_close_opens_at(public.bookings)',
   $a$               COALESCE(NULLIF(p_booking.expiry_time, 0), 9223372036854775807) - v.ms)
    ),$a$,
   $b$               -- v17.57 — ومن لم يؤكّد له المتجرُ لا ينتظر آخرَ مهلةٍ قد تبلغ شهراً: ثلاثةُ أيّامٍ من حجزه على الأكثر، كما كان أطولُ انتظار.
               LEAST(COALESCE(NULLIF(p_booking.booked_at, 0) + 259200000, 9223372036854775807),
                     COALESCE(NULLIF(p_booking.expiry_time, 0), 9223372036854775807) - v.ms))
    ),$b$),
  ('public.guard_booking_status()',
   $a$        NEW.completed_at := NOW();
    END IF;$a$,
   $b$        NEW.completed_at := NOW();
    END IF;

    -- v17.57 — والملغى تنتهي مهلتُه لحظةَ إلغائه. منها تُحسب ساعاتُ المحادثة بعد إغلاق الطلب، وكانت تُحسب من موعدٍ
    -- قد يبعد شهراً. ومن انتهت مهلتُه قبل إلغائه يبقى موعدُه كما هو: به يُعرف أن المهلة هي التي انتهت.
    IF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
        NEW.expiry_time := LEAST(NEW.expiry_time, (EXTRACT(EPOCH FROM NOW())*1000)::bigint);
    END IF;$b$),
  ('public.warn_expiring_bookings()',
   $a$             AND b.expiry_time <= v_now + (v_min::bigint * 60000)   -- bigint: no int32 overflow$a$,
   $b$             -- v17.57 — ومن حُجز له يومين فأكثر يُذكَّر قبل انتهائه بيوم: ربعُ ساعةٍ في آخر شهرٍ لا تكفي للوصول.
             AND b.expiry_time <= v_now + CASE WHEN b.expiry_time - b.booked_at >= 172800000 THEN 86400000 ELSE v_min::bigint * 60000 END$b$),
  ('taki_internal.minutes_text(integer,text)',
   $a$  SELECT CASE WHEN p_lang = 'en' THEN$a$,
   $b$  -- v17.57 — ساعتان فأكثر تُقال بالساعات: «24 ساعة» لا «1440 دقيقة»، و«ساعتان و30 دقيقة» لا «ساعتان». وما دون خمس دقائق حول تمام الساعة لا يُذكر.
  SELECT CASE WHEN p_minutes >= 120 THEN CASE WHEN p_lang = 'en' THEN (p_minutes + 5) / 60 || ' hours' ELSE public.taki_ar_hours((p_minutes + 5) / 60) END
                || CASE WHEN (p_minutes + 5) % 60 < 10 THEN '' WHEN p_lang = 'en' THEN ' and ' || (p_minutes + 5) % 60 - 5 || ' minutes' ELSE ' و' || public.taki_ar_minutes((p_minutes + 5) % 60 - 5) END
              WHEN p_lang = 'en' THEN$b$),
  ('public.bot_book_deal(bigint,text,integer,text,text,text,text,text)',
   $a$ THEN v_addr ELSE NULL END);$a$,
   $b$ THEN v_addr ELSE NULL END)
    RETURNING expiry_time INTO v_expiry;   -- v17.57: الموعدُ كما كتبه مشغّلُ المهلة، لا ساعتان محسوبتان هنا$b$);
DO $cut$
DECLARE r record; c record; v text; v_def text;
BEGIN
  FOR r IN SELECT t.* FROM v1757_text t WHERE EXISTS (SELECT 1 FROM v1757_cut c2 WHERE c2.sig = t.sig) LOOP
    SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure(r.sig);
    IF v IS DISTINCT FROM r.was THEN CONTINUE; END IF;   -- أُعيدت الهجرة، أو نصٌّ لا يلزم (قيل فوق)
    v_def := pg_get_functiondef(to_regprocedure(r.sig));
    FOR c IN SELECT * FROM v1757_cut c2 WHERE c2.sig = r.sig LOOP
      IF (length(v_def) - length(replace(v_def, c.cut, ''))) <> length(c.cut) THEN
        RAISE EXCEPTION '🔴 v17.57: موضعُ التبديل في % ليس واحداً — لم يُغيَّر شيء', r.sig;
      END IF;
      v_def := replace(v_def, c.cut, c.put);
    END LOOP;
    EXECUTE v_def;
  END LOOP;
END
$cut$;

-- ⑩ من ينادي ماذا: القراءةُ لكلّ زائر، والكتابةُ لمن دخل
REVOKE ALL ON FUNCTION public.taki_pickup_hold_max(), public.taki_pickup_until_last(), public.taki_pickup_hold_until(text),
  public.taki_booking_hold_usual(text, text), public.merchant_set_hold(text, numeric, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.taki_pickup_hold_max(), public.taki_pickup_until_last(), public.taki_pickup_hold_until(text),
  public.taki_booking_hold_usual(text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.merchant_set_hold(text, numeric, timestamptz) TO authenticated, service_role;

-- تحقّقٌ قبل الاعتماد: كلُّ نصٍّ كما جُرِّب، والمدى معقول، والجوابُ يحمل ما يقرؤه الموقع
-- ── طلباتُ من حذف حسابه ──────────────────────────────────────────────────────────
-- طلبُه القائم، مشترياً كان أو متجراً، لا يبقى محجوزاً شهراً بعد رحيله: ثلاثةُ أيّامٍ على الأكثر كما كانت أطولُ مهلة. والحذفُ
-- يُتراجع عنه، فالموعدُ الأوّل محفوظ: يعود حين لا يبقى أحدُ الطرفين محذوفاً، ومعه تذكيرُه. وبمشغّلٍ على الحساب لا في دالّةٍ
-- واحدة: أبوابُ الحذف والاستعادة أكثرُ من باب.
CREATE TABLE IF NOT EXISTS taki_internal.holds_cut (
  barcode     text PRIMARY KEY REFERENCES public.bookings(barcode) ON DELETE CASCADE,
  expiry_time bigint NOT NULL
);
ALTER TABLE taki_internal.holds_cut ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON taki_internal.holds_cut FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.tr_closed_account_holds()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_end bigint := (EXTRACT(EPOCH FROM now())*1000)::bigint + 259200000;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    WITH kept AS (
      INSERT INTO taki_internal.holds_cut (barcode, expiry_time)
      SELECT b.barcode, b.expiry_time FROM public.bookings b
       WHERE (b.user_id = NEW.id OR b.store_id = NEW.id) AND b.status IN ('pending','acknowledged') AND b.expiry_time > v_end
      ON CONFLICT (barcode) DO UPDATE SET expiry_time = EXCLUDED.expiry_time
      RETURNING barcode)
    UPDATE public.bookings b SET expiry_time = v_end FROM kept k WHERE b.barcode = k.barcode;
  ELSE
    UPDATE public.bookings b SET expiry_time = h.expiry_time, expiry_warned = false, closing_warned = false
      FROM taki_internal.holds_cut h
     WHERE h.barcode = b.barcode AND (b.user_id = NEW.id OR b.store_id = NEW.id) AND b.status IN ('pending','acknowledged')
       AND NOT EXISTS (SELECT 1 FROM public.users o WHERE o.id IN (b.user_id, b.store_id) AND o.deleted_at IS NOT NULL);
    DELETE FROM taki_internal.holds_cut h USING public.bookings b
     WHERE b.barcode = h.barcode AND (b.expiry_time = h.expiry_time OR b.status NOT IN ('pending','acknowledged'));
  END IF;
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION public.tr_closed_account_holds() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS tr_zy_closed_account_holds ON public.users;
CREATE TRIGGER tr_zy_closed_account_holds AFTER UPDATE OF deleted_at ON public.users FOR EACH ROW
  WHEN ((OLD.deleted_at IS NULL) IS DISTINCT FROM (NEW.deleted_at IS NULL)) EXECUTE FUNCTION public.tr_closed_account_holds();

DO $verify$
DECLARE r record; v text; v_p jsonb;
BEGIN
  FOR r IN SELECT * FROM v1757_text WHERE must LOOP
    SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure(r.sig);
    IF v IS DISTINCT FROM r.becomes THEN RAISE EXCEPTION '🔴 v17.57: لم يُكتب نصُّ % كما جُرِّب (%)', r.sig, v; END IF;
  END LOOP;
  IF public.taki_pickup_hold_max() < public.taki_booking_hold_min() OR public.taki_pickup_until_last() < now() THEN
    RAISE EXCEPTION '🔴 v17.57: سقفُ الاستلام % وأقلُّ المهلة % وآخرُ موعد %', public.taki_pickup_hold_max(), public.taki_booking_hold_min(), public.taki_pickup_until_last();
  END IF;
  v_p := public.store_policies('v1757-none');
  IF NOT v_p ?& ARRAY['hold_pickup_max','hold_pickup_usual','hold_pickup_until','hold_pickup_until_saved','hold_max_hours']
     OR (v_p->>'hold_pickup_usual')::numeric IS DISTINCT FROM public.taki_booking_hold_hours('pickup') THEN
    RAISE EXCEPTION '🔴 v17.57: جوابُ سياسات المتجر ناقص: %', v_p;
  END IF;
  IF has_function_privilege('anon', 'public.merchant_set_hold(text, numeric, timestamptz)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.merchant_set_hold(text, numeric, timestamptz)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.taki_pickup_hold_until(text)', 'EXECUTE') THEN
    RAISE EXCEPTION '🔴 v17.57: صلاحيّاتُ الدوالّ ليست كما يجب';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.users'::regclass AND tgname = 'tr_zy_closed_account_holds' AND tgenabled = 'O')
     OR has_function_privilege('authenticated', 'public.tr_closed_account_holds()', 'EXECUTE')
     OR has_table_privilege('authenticated', 'taki_internal.holds_cut', 'SELECT, INSERT, UPDATE, DELETE') OR has_table_privilege('anon', 'taki_internal.holds_cut', 'SELECT, INSERT, UPDATE, DELETE') THEN
    RAISE EXCEPTION '🔴 v17.57: مهلةُ طلبات الحساب المحذوف ليست كما يجب';
  END IF;
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'أقصى مهلة الاستلام', trim_scale(public.taki_pickup_hold_max())::text || ' ساعة (' || trim_scale(round(public.taki_pickup_hold_max() / 24, 2))::text || ' يوماً)'),
  (2, 'أقصى مهلة التوصيل — لم تُمسّ', trim_scale(public.taki_booking_hold_max())::text || ' ساعة'),
  (3, 'متاجر حدّدت مهلة استلامها بنفسها', (SELECT count(*)::text FROM public.store_profiles WHERE hold_pickup_hours IS NOT NULL OR hold_pickup_until IS NOT NULL)),
  (4, 'حجزُ البوت يقول الموعدَ الصحيح', (SELECT CASE WHEN md5(p.prosrc) = t.becomes THEN 'نعم' ELSE 'نصُّه على الخادم مختلف — تُرك كما هو (' || md5(p.prosrc) || ')' END
      FROM v1757_text t JOIN pg_proc p ON p.oid = to_regprocedure(t.sig) WHERE NOT t.must))
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
