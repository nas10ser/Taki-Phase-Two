\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════
-- v17.61 — حجزُ عرض الموسم لا يبقى بعد آخر يومٍ في الموسم
-- ═══════════════════════════════════════════════════════════════════════════
-- أمرُ ناصر (٣٠ ديسمبر ٢٠٢٦): «أريد بطاقات المواسم أن تكون متّسقة مع مهلة الحجز، بحيث ما يكون هناك حجزٌ من مشترٍ إلى ما بعد
-- الموسم… وإذا وضع التاجر مدّة الحجز بالتاريخ إلى ما بعد الموسم هنا لا يُقبل… أمّا خارج المواسم فأبقها مثل ما هي الآن».
--   ① عرضٌ وسمُه موسمُ الحملة الجارية (`deals.season_id` = `season_campaign.season_id`): طلبُ استلامه يبقى إلى ما كان
--      سيبقى إليه أو إلى آخر يومٍ في النافذة العامّة، أيُّهما أسبق. يكتبه مشغّلُ الحجز، فيسري على كلّ طريق.
--   ② وللتاجر أن يختار لعروض الموسم مدّةً أو موعداً غيرَ ما لبقيّة عروضه، وما بعد آخر يومٍ في الموسم يُرفض.
--   ③ وعرضٌ بلا موسم، وموسمٌ انتهى أو لم يُحفظ، والتوصيلُ، والطلباتُ القائمة: لا شيءَ منها يتغيّر.
-- 🪤 الدرسُ المدفوع (v12.07) باقٍ: لا تُقصّ المهلةُ إلى نهاية **العرض**. هذا آخرُ **الموسم** وحدَه.
-- ═══════════════════════════════════════════════════════════════════════════

-- ⓪ حارسُ المختبر — هجرةُ إنتاج. ثمّ: مهلةُ v17.58 قبلها
DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
  END IF;
  IF to_regprocedure('public.taki_hold_until(text)') IS NULL THEN
    RAISE EXCEPTION '🔴 v17.61: شغّل v17.58 أوّلاً — لم يُغيَّر شيء.';
  END IF;
END
$guard$;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL client_min_messages = warning;

CREATE TEMP TABLE v1761_text (sig text PRIMARY KEY, was text, becomes text NOT NULL, acl text) ON COMMIT DROP;
INSERT INTO v1761_text (sig, was, becomes) VALUES
  ('public.taki_season_window(text)', NULL, '154f28599ad9a1c79b90567179ebee8d'),
  ('public.taki_season_hold(text,text,bigint)', NULL, 'de3809b023b5a65a8185014c03f8df56'),
  ('public.tr_ad_set_booking_hold()', '0f9f966c5cfa10b591d60984e790bb64', '5623c3674e86d98632d284b8f10496f2'),
  ('public.merchant_set_hold(text,numeric,timestamptz)', 'e0ae06321acb57a194dbdc445d40e1e0', '0f893e1e341467f9dba908dde474b17a'),
  ('public.store_policies(text)', '0acfb2c7266e50a4e7989dcc93ef7a34', '1af0558458c8de835bc5eaa48fe34025'),
  ('public.tr_guard_store_billing()', '79fbceae0f9f48dbc17b4c1d9d014ad2', 'cbe1d815b0b28785557df125f3495584');
DO $known$
DECLARE r record; v text;
BEGIN
  FOR r IN SELECT * FROM v1761_text LOOP
    SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure(r.sig);
    IF v IS DISTINCT FROM r.was AND v IS DISTINCT FROM r.becomes THEN
      RAISE EXCEPTION '🔴 v17.61: نصُّ % غيرُ المعروف (%) — لم يُغيَّر شيء', r.sig, COALESCE(v, 'غيرُ موجود');
    END IF;
    UPDATE v1761_text t SET acl = (SELECT p.proacl::text FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig)) WHERE t.sig = r.sig AND r.was IS NOT NULL;
  END LOOP;
END
$known$;

ALTER TABLE public.store_profiles
  ADD COLUMN IF NOT EXISTS hold_season_id    text,
  ADD COLUMN IF NOT EXISTS hold_season_last  date,
  ADD COLUMN IF NOT EXISTS hold_season_hours numeric,
  ADD COLUMN IF NOT EXISTS hold_season_until timestamptz;
COMMENT ON COLUMN public.store_profiles.hold_season_id    IS 'v17.61 — الموسمُ الذي اختير له ما في الأعمدة التالية. موسمٌ غيرُه لا يقرؤها.';
COMMENT ON COLUMN public.store_profiles.hold_season_last  IS 'v17.61 — آخرُ يومٍ في الحملة التي اختير لها. حملةٌ تبدأ بعده لا تقرؤها وإن حملت الاسمَ نفسَه.';
COMMENT ON COLUMN public.store_profiles.hold_season_hours IS 'v17.61 — مدّةُ طلبات عروض الموسم بالساعات. فارغٌ: كبقيّة عروض المتجر.';
COMMENT ON COLUMN public.store_profiles.hold_season_until IS 'v17.61 — موعدٌ يبقى إليه كلُّ طلبٍ على عروض الموسم. فارغٌ: المدّةُ بالساعات.';

CREATE OR REPLACE FUNCTION public.taki_season_window(p_store_id text)
 RETURNS TABLE(season_id text, ends bigint, hours numeric, until bigint, custom numeric, saved bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- الموسمُ الجاري ومهلةُ هذا المتجر لعروضه: `ends` آخرُ لحظةٍ من آخر يومٍ في نافذته العامّة بتوقيت الرياض،
  -- و`until` موعدٌ لا يتجاوزه، و`hours` المدّةُ حين لا موعد (تُقصّ عند `ends` لحظةَ الحجز).
  -- و`custom` و`saved` ما اختاره المتجرُ لهذه الحملة. 🪤 والموسمُ نوعٌ يعود: «العيد» عيدان في السنة، فحملةٌ بدأت بعد
  -- آخر يومٍ في التي اختار لها تبدأ من جديد. وحملةٌ مُدّدت أو قُصّرت هي نفسُها.
  -- لا صفَّ ⇐ لا موسمَ جارٍ. وتاريخٌ لا يُقرأ كأنه لم يُكتب: خطأٌ هنا كان يوقف الحجز.
  WITH c AS MATERIALIZED (
    SELECT s.value->>'season_id' AS season_id,
           CASE WHEN s.value->>'public_to' ~ '^\d{4}-\d{2}-\d{2}$' AND pg_input_is_valid(s.value->>'public_to', 'date')
                THEN (EXTRACT(EPOCH FROM ((s.value->>'public_to')::date + 1)::timestamp AT TIME ZONE 'Asia/Riyadh') * 1000)::bigint - 1 END AS ends,
           CASE WHEN s.value->>'public_from' ~ '^\d{4}-\d{2}-\d{2}$' AND pg_input_is_valid(s.value->>'public_from', 'date')
                THEN (s.value->>'public_from')::date END AS begins
      FROM public.platform_settings s
     WHERE s.key = 'season_campaign' AND COALESCE(s.value->>'season_id', '') <> ''
  )
  SELECT c.season_id, c.ends,
         CASE WHEN sp.hold_season_hours IS NOT NULL
              THEN GREATEST(public.taki_booking_hold_min(), LEAST(public.taki_pickup_hold_max(), sp.hold_season_hours))
              ELSE public.taki_booking_hold_usual('pickup', p_store_id) END,
         CASE WHEN m.until IS NOT NULL THEN LEAST(m.until, c.ends) END,
         sp.hold_season_hours, (EXTRACT(EPOCH FROM sp.hold_season_until) * 1000)::bigint
    FROM c
    LEFT JOIN public.store_profiles sp ON sp.store_id = p_store_id AND sp.hold_season_id = c.season_id AND (c.begins > sp.hold_season_last) IS NOT TRUE
    CROSS JOIN LATERAL (SELECT COALESCE(
      CASE WHEN sp.hold_season_until >= now() + public.taki_booking_hold_min() * interval '1 hour'
           THEN (EXTRACT(EPOCH FROM LEAST(sp.hold_season_until, public.taki_pickup_until_last())) * 1000)::bigint END,
      -- ومن لم يختر مدّةً لعروض الموسم فهي كبقيّة عروضه، وموعدُها موعدُها
      CASE WHEN sp.hold_season_hours IS NULL THEN public.taki_pickup_hold_until(p_store_id)
           -- ومدّةٌ تتجاوز سقفاً وضعه المديرُ تاريخاً فموعدُها ذلك التاريخ، كما في بقيّة عروضه
           WHEN now() + sp.hold_season_hours * interval '1 hour' > to_timestamp(public.taki_hold_until('max_pickup_until') / 1000.0)
           THEN public.taki_hold_until('max_pickup_until') END) AS until) m
   WHERE c.ends > EXTRACT(EPOCH FROM now()) * 1000;
$function$;

CREATE OR REPLACE FUNCTION public.taki_season_hold(p_store_id text, p_deal_id text, p_from bigint)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- إلى متى يبقى طلبُ استلامٍ يُحجز الآن على عرضٍ في الموسم الجاري، أو لا شيء: عرضٌ خارج الموسم على مهلة متجره.
  SELECT LEAST(w.ends, COALESCE(w.until, p_from + (w.hours * 3600000)::bigint))
    FROM public.deals d
    CROSS JOIN LATERAL public.taki_season_window(p_store_id) w
   WHERE d.id = p_deal_id AND d.season_id IS NOT NULL AND d.season_id = w.season_id;
$function$;
-- مهلةُ الموسم تقرؤها دوالُّ الخادم وحدها، ومشغّلُ الحجز يعمل بصلاحيّة من يحجز فيحتاج الثانية
REVOKE ALL ON FUNCTION public.taki_season_window(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.taki_season_hold(text, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.taki_season_hold(text, text, bigint) TO postgres, authenticated, service_role;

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
  -- v17.61 — وعرضُ الموسم الجاري لا يبقى حجزُه بعد آخر يومٍ فيه. وما عداه كما كان.
  NEW.expiry_time := COALESCE(
    CASE WHEN v_kind <> 'delivery' THEN public.taki_season_hold(NEW.store_id, NEW.deal_id, NEW.booked_at) END,
    CASE WHEN v_kind <> 'delivery' THEN public.taki_pickup_hold_until(NEW.store_id) END,
    NEW.booked_at + (public.taki_booking_hold_usual(v_kind, NEW.store_id) * 3600000)::bigint);
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.merchant_set_hold(p_kind text, p_hours numeric DEFAULT NULL::numeric, p_until timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_me     text := (SELECT auth.uid()::text);
  v_pickup boolean := p_kind IS NOT DISTINCT FROM 'pickup';
  v_season boolean := COALESCE(p_kind LIKE 'season:%', false);
  v_min    numeric := public.taki_booking_hold_min();
  v_max    numeric := CASE WHEN v_pickup OR v_season THEN public.taki_pickup_hold_max() ELSE public.taki_booking_hold_max() END;
  v_last   timestamptz := public.taki_pickup_until_last();
  v_row    record;
  w        record;
BEGIN
  IF v_me IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u
                  WHERE u.id = v_me AND u.user_type <> 'buyer' AND u.deleted_at IS NULL) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_A_MERCHANT');
  END IF;
  IF p_kind IS NULL OR (p_kind NOT IN ('pickup', 'delivery') AND NOT v_season) OR (p_until IS NOT NULL AND NOT (v_pickup OR v_season)) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_KIND');
  END IF;
  -- v17.61 — مهلةُ عروض الموسم الجاري (`season:ramadan`): أبعدُها آخرُ يومٍ فيه، وما بعده يُرفض. والموسمُ يُسمّى: بدّله
  -- المديرُ وصفحةُ التاجر مفتوحة، فلا يُحفظ لغير ما رآه.
  IF v_season THEN
    SELECT t.season_id, t.ends INTO w FROM public.taki_season_window(v_me) t;
    IF w.season_id IS DISTINCT FROM substr(p_kind, 8) THEN RETURN jsonb_build_object('ok', false, 'error', 'NO_SEASON'); END IF;
    -- ومع الموعد تأتي المدّةُ التي تعقبه: تُقصّ عند آخر الموسم لحظةَ الحجز، فلا تُردّ به
    IF p_until IS NULL THEN
      v_max := GREATEST(v_min, LEAST(v_max, round(floor((w.ends - EXTRACT(EPOCH FROM now()) * 1000) / 900000) / 4, 2)));
    END IF;
    v_last := LEAST(v_last, to_timestamp(w.ends / 1000.0));
  END IF;
  -- ما خرج عن المدى يُرفض ولا يُقصّ بصمت، ومعه مداه: التاجرُ كتب رقماً، فتغييرُه تحت يده كذبٌ هادئ.
  IF p_hours IS NOT NULL AND (p_hours < v_min OR p_hours > v_max) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'OUT_OF_RANGE', 'min', v_min, 'max', v_max);
  END IF;
  IF p_until IS NOT NULL AND (p_until < now() + v_min * interval '1 hour' OR p_until > v_last) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNTIL_OUT_OF_RANGE', 'min', v_min, 'max', v_max,
                              'last', (EXTRACT(EPOCH FROM v_last) * 1000)::bigint);
  END IF;

  IF v_season THEN
    INSERT INTO public.store_profiles (store_id, hold_season_id, hold_season_last, hold_season_hours, hold_season_until)
    VALUES (v_me, w.season_id, (to_timestamp(w.ends / 1000.0) AT TIME ZONE 'Asia/Riyadh')::date, p_hours, p_until)
    ON CONFLICT (store_id) DO UPDATE
      SET hold_season_id = EXCLUDED.hold_season_id, hold_season_last = EXCLUDED.hold_season_last, hold_season_hours = EXCLUDED.hold_season_hours, hold_season_until = EXCLUDED.hold_season_until, updated_at = now();
  ELSIF v_pickup THEN
    INSERT INTO public.store_profiles (store_id, hold_pickup_hours, hold_pickup_until) VALUES (v_me, p_hours, p_until)
    ON CONFLICT (store_id) DO UPDATE
      SET hold_pickup_hours = EXCLUDED.hold_pickup_hours, hold_pickup_until = EXCLUDED.hold_pickup_until, updated_at = now();
  ELSE
    INSERT INTO public.store_profiles (store_id, hold_delivery_hours) VALUES (v_me, p_hours)
    ON CONFLICT (store_id) DO UPDATE SET hold_delivery_hours = EXCLUDED.hold_delivery_hours, updated_at = now();
  END IF;

  SELECT CASE WHEN v_season THEN sp.hold_season_hours WHEN v_pickup THEN sp.hold_pickup_hours ELSE sp.hold_delivery_hours END AS hours,
         CASE WHEN v_season THEN sp.hold_season_until ELSE sp.hold_pickup_until END AS until
    INTO v_row FROM public.store_profiles sp WHERE sp.store_id = v_me;
  IF v_row.hours IS DISTINCT FROM p_hours OR ((v_pickup OR v_season) AND v_row.until IS DISTINCT FROM p_until) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'WRITE_NOT_CONFIRMED');
  END IF;
  RETURN public.store_policies(v_me) || jsonb_build_object('ok', true);
END
$function$;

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
    -- v17.61 — والموسمُ الجاري: آخرُ لحظةٍ فيه، ومهلةُ هذا المتجر لعروضه. ولا مفتاحَ منها بلا موسم.
    || COALESCE((SELECT jsonb_build_object(
    'hold_season_id',       w.season_id,
    'hold_season_ends',     w.ends,
    -- بساعة الخادم: جهازٌ ساعتُه متقدّمةٌ كان يظنّ الموسمَ انتهى فيعد المشتريَ بمهلةٍ لا تُعطى
    'hold_season_now',      (EXTRACT(EPOCH FROM now()) * 1000)::bigint,
    'hold_season_hours',    w.hours,
    'hold_season_until',    w.until,
    'hold_season_custom',   w.custom,
    'hold_season_until_saved', w.saved)
      FROM public.taki_season_window(p_store_id) w), '{}'::jsonb)
    FROM (SELECT 1) z
    LEFT JOIN public.store_profiles sp ON sp.store_id = p_store_id;
$function$;

CREATE OR REPLACE FUNCTION public.tr_guard_store_billing()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_touches boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_touches :=
         NEW.subscription_plan       IS NOT NULL
      OR NEW.subscription_expires_at IS NOT NULL
      OR NEW.subscription_started_at IS NOT NULL
      OR NEW.subscription_amount     IS NOT NULL
      OR NEW.subscription_package_id IS NOT NULL
      OR NEW.max_branches            IS NOT NULL
      OR coalesce(NEW.discount_percentage, 0) <> 0
      OR coalesce(NEW.is_pinned, false)
      OR coalesce(NEW.is_suspended, false)
      OR NEW.custom_features IS NOT NULL
      OR NEW.admin_notes     IS NOT NULL
      -- v15.46 — أعمدةٌ فاتت الحارسَ الأصلي، وقِيس أنّ تاجراً غيرَ أدمن يكتبها:
      OR coalesce(NEW.delivery_blocked_by_admin, false)
      OR NEW.delivery_block_reason   IS NOT NULL
      OR NEW.delivery_blocked_at     IS NOT NULL
      OR NEW.payment_declared_at     IS NOT NULL
      OR NEW.subscription_canceled_at IS NOT NULL
      OR NEW.last_expiry_warning_at  IS NOT NULL
      -- v17.45 — المدّةُ المجّانيّة ولحظةُ انتهائها يكتبهما الخادمُ والإدارةُ وحدهما.
      OR NEW.free_until              IS NOT NULL
      OR NEW.free_left               IS NOT NULL
      OR coalesce(NEW.free_granted, false)
      OR coalesce(NEW.cap_due, false)
      OR coalesce(NEW.free_notice_due, false)
      OR NEW.package_branches        IS NOT NULL
      OR NEW.package_days            IS NOT NULL
      OR NEW.custom_branches         IS NOT NULL
      OR NEW.subscription_ended_at   IS NOT NULL;
  ELSE
    v_touches :=
         NEW.subscription_plan       IS DISTINCT FROM OLD.subscription_plan
      OR NEW.subscription_expires_at IS DISTINCT FROM OLD.subscription_expires_at
      OR NEW.subscription_started_at IS DISTINCT FROM OLD.subscription_started_at
      OR NEW.subscription_amount     IS DISTINCT FROM OLD.subscription_amount
      OR NEW.subscription_package_id IS DISTINCT FROM OLD.subscription_package_id
      OR NEW.max_branches            IS DISTINCT FROM OLD.max_branches
      OR NEW.discount_percentage     IS DISTINCT FROM OLD.discount_percentage
      OR NEW.is_pinned               IS DISTINCT FROM OLD.is_pinned
      OR NEW.is_suspended            IS DISTINCT FROM OLD.is_suspended
      OR NEW.custom_features         IS DISTINCT FROM OLD.custom_features
      OR NEW.admin_notes             IS DISTINCT FROM OLD.admin_notes
      -- 🔴 v15.46 — الأخطرُ فيها الأوّل: الإدارةُ تحظر توصيلَ متجرٍ لسبب،
      --    والمتجرُ كان يرفع الحظرَ عن نفسه بـPATCH واحد. وقِيس على جدّة.
      OR NEW.delivery_blocked_by_admin IS DISTINCT FROM OLD.delivery_blocked_by_admin
      OR NEW.delivery_block_reason   IS DISTINCT FROM OLD.delivery_block_reason
      OR NEW.delivery_blocked_at     IS DISTINCT FROM OLD.delivery_blocked_at
      -- وتزويرُ الإقرار يفتح البيعَ لمتجرٍ لم يقل كيف يُحاسِب (بوّابةُ v14.08)
      OR NEW.payment_declared_at     IS DISTINCT FROM OLD.payment_declared_at
      OR NEW.accepts_cod             IS DISTINCT FROM OLD.accepts_cod
      OR NEW.subscription_canceled_at IS DISTINCT FROM OLD.subscription_canceled_at
      OR NEW.last_expiry_warning_at  IS DISTINCT FROM OLD.last_expiry_warning_at
      OR NEW.free_until              IS DISTINCT FROM OLD.free_until
      OR NEW.free_left               IS DISTINCT FROM OLD.free_left
      OR NEW.free_granted            IS DISTINCT FROM OLD.free_granted
      OR NEW.cap_due                 IS DISTINCT FROM OLD.cap_due
      OR NEW.free_notice_due         IS DISTINCT FROM OLD.free_notice_due
      OR NEW.package_branches        IS DISTINCT FROM OLD.package_branches
      OR NEW.package_days            IS DISTINCT FROM OLD.package_days
      OR NEW.custom_branches         IS DISTINCT FROM OLD.custom_branches
      OR NEW.subscription_ended_at   IS DISTINCT FROM OLD.subscription_ended_at;
  END IF;

  -- v15.46 — ومدى مهلة الحجز يُفحص لكلّ كتابةٍ من المتجر نفسه: كانت
  -- `merchant_set_booking_holds` ترفض ما فوق السقف و`PATCH` مباشرٌ يكتبه،
  -- فيُخزَّن ٨٧٦٠ ويُطبَّق ٧٢ وتكذب بطاقةُ التاجر عليه. (قِيس على جدّة.)
  IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
    -- v17.57 — بسقف الاستلام، وعند تغييره وحده: سقفٌ أنزله المدير لا يقفل على المتجر بقيّةَ صفّه. والموعدُ بابُه دالّتُه.
    IF NEW.hold_pickup_until IS DISTINCT FROM OLD.hold_pickup_until THEN
      RAISE EXCEPTION 'forbidden: pickup date is written by merchant_set_hold only'
        USING ERRCODE = '42501';
    END IF;
    -- v17.61 — ومهلةُ عروض الموسم كذلك: من يكتبها يفحص آخرَ يومٍ فيه.
    IF ROW(NEW.hold_season_id, NEW.hold_season_last, NEW.hold_season_hours, NEW.hold_season_until)
       IS DISTINCT FROM ROW(OLD.hold_season_id, OLD.hold_season_last, OLD.hold_season_hours, OLD.hold_season_until) THEN
      RAISE EXCEPTION 'forbidden: season hold is written by merchant_set_hold only'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.hold_pickup_hours IS NOT NULL AND NEW.hold_pickup_hours IS DISTINCT FROM OLD.hold_pickup_hours
       AND (NEW.hold_pickup_hours < public.taki_booking_hold_min() OR NEW.hold_pickup_hours > public.taki_pickup_hold_max()) THEN
      RAISE EXCEPTION 'forbidden: pickup hold outside the allowed range'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.hold_delivery_hours IS NOT NULL AND NEW.hold_delivery_hours IS DISTINCT FROM OLD.hold_delivery_hours
       AND (NEW.hold_delivery_hours < public.taki_booking_hold_min() OR NEW.hold_delivery_hours > public.taki_booking_hold_max()) THEN
      RAISE EXCEPTION 'forbidden: delivery hold outside the allowed range'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NOT v_touches THEN
    RETURN NEW;   -- ordinary profile edits (bio, phone, VAT number…) pass through
  END IF;

  -- The activation RPC, admin RPCs, pg_cron renewals and the service role all
  -- run as the owner; the merchant's own session does not.
  IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'forbidden: subscription, limit, admin-block and declaration fields are not self-editable'
    USING ERRCODE = '42501';
END;
$function$;

DO $verify$
DECLARE r record; v text;
BEGIN
  FOR r IN SELECT * FROM v1761_text LOOP
    SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure(r.sig);
    IF v IS DISTINCT FROM r.becomes THEN RAISE EXCEPTION '🔴 v17.61: لم يُكتب نصُّ % كما جُرِّب (%)', r.sig, v; END IF;
    IF r.was IS NOT NULL AND (SELECT p.proacl::text FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig)) IS DISTINCT FROM r.acl THEN
      RAISE EXCEPTION '🔴 v17.61: صلاحيّاتُ % ليست كما كانت', r.sig;
    END IF;
  END LOOP;
  IF has_function_privilege('anon', 'public.taki_season_window(text)', 'EXECUTE') OR has_function_privilege('authenticated', 'public.taki_season_window(text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.taki_season_hold(text,text,bigint)', 'EXECUTE') OR NOT has_function_privilege('authenticated', 'public.taki_season_hold(text,text,bigint)', 'EXECUTE') THEN
    RAISE EXCEPTION '🔴 v17.61: صلاحيّاتُ مهلة الموسم ليست كما يجب';
  END IF;
  -- ولا متجرَ تعذّرت قراءةُ مهلته بعدها، ولا مفتاحَ سقط ممّا تقرؤه التطبيقات
  IF EXISTS (SELECT 1 FROM (SELECT sp.store_id FROM public.store_profiles sp ORDER BY sp.store_id LIMIT 500) x
              WHERE NOT public.store_policies(x.store_id) ?& ARRAY['hold_pickup_hours','hold_delivery_hours','hold_pickup_custom','hold_min_hours','hold_max_hours',
                                                                   'hold_pickup_max','hold_pickup_usual','hold_pickup_until','hold_pickup_until_saved']) THEN
    RAISE EXCEPTION '🔴 v17.61: سقط مفتاحٌ من مهلة المتاجر';
  END IF;
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'النصوص المكتوبة', (SELECT count(*)::text FROM v1761_text t JOIN pg_proc p ON p.oid = to_regprocedure(t.sig) AND md5(p.prosrc) = t.becomes) || ' من ' || (SELECT count(*) FROM v1761_text)),
  (2, 'الموسم الجاري', COALESCE((SELECT w.season_id || ' حتى ' || to_char(to_timestamp(w.ends / 1000.0) AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD') FROM public.taki_season_window('') w), 'لا موسم الآن')),
  (3, 'عروض موسومة به', (SELECT count(*)::text FROM public.deals d JOIN public.taki_season_window('') w ON w.season_id = d.season_id WHERE d.status = 'active'))
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
