\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════
-- v17.45 — اشتراكُ التاجر: مجّانيٌّ للجميع، ثمّ مدّةٌ مجّانيّةٌ تحدّدها الإدارة، ثمّ اشتراك
-- ═══════════════════════════════════════════════════════════════════════════
-- ① نظامان لا ثالث لهما، يبدّلهما مديرُ المنصّة بزرّ:
--    • مجّانيٌّ للجميع (الحالُ اليوم): لا مدّةَ تنقص ولا رسالةَ «انتهت» ولا عرضَ يتوقّف.
--    • الاشتراكُ يلزم: لكلّ تاجرٍ مدّةٌ مجّانيّةٌ كاملةٌ من يوم البدء، وللجديد نفسُ المدّة من يوم يوثَّق متجرُه.
--      وبعدها يتوقّف ظهورُ عروضه حتى يختار باقة. ولا يُحذف شيء، والحجوزاتُ القائمةُ تكتمل.
-- ② جوابٌ واحدٌ عن «ما حالُ هذا المتجر؟» (taki_internal.store_subscription) يقرؤه حارسُ النشر والمهمّةُ الدوريّة
--    والموقعُ والبوتان والإحصاءات. كان لكلٍّ منها حسابُه، فتقول شاشةٌ «انتهى» وأخرى «فعّال».
-- ③ المدّةُ المجّانيّة ساعةٌ تقف ما دامت باقةٌ تسري أو ما دام المتجرُ لا يستطيع البيع: لا يضيع يومٌ منها على من اشترك
--    مبكّراً، ولا يُحسب على من ينتظر التوثيق. وباقتُنا وما يُشترى من متجر أبل وجوجل مصدران منفصلان، لا يقصّر أحدُهما الآخر.
-- ④ الرسائلُ بلغة قارئها، وتُحيل إلى صفحة الاشتراك، ونصوصُها من لوحة الرسائل. وما يُكتب في البريد يُكتب نصّاً.
-- ⑤ سقفُ المواقع يتبع الباقةَ في النظامين، وعددُ المنتجات بلا حدّ.
-- ⑥ ما لم يعد له عملٌ من النظام السابق يُحذف بعد حفظ تعريفه في جدول الاسترجاع.
--
-- 🪤 الدوالُّ القائمة تُبدَّل ببصمة أجسامها: يُقبل الأصليُّ أو الجديد، ونصٌّ ثالثٌ يوقف الهجرةَ قبل أن تُغيّر شيئاً.
-- 🪤 وتُجرَّب الدورةُ كاملةً (بدءٌ ⇐ تنبيهٌ ⇐ انتهاءٌ ⇐ عودة) على متجرٍ حقيقيٍّ داخل معاملةٍ فرعيّةٍ تتراجع: لا يصل أحداً شيء.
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

-- الجداولُ تُقفل كلُّها قبل أيّ شيء، ولا يُمسك بعضُها وينتظر بعضاً: من ينتظر وهو ممسكٌ يقفل على طلبِ عميلٍ يمسك الآخر فيسقط أحدُهما.
-- 🪤 محاولةٌ بلا انتظارٍ تُترك كلُّها إن تعذّر واحدٌ منها. وإن بقيت مشغولةً نحو عشر ثوانٍ فالانتظارُ المعتاد بسقفه، وأداةُ النشر تُعيد.
DO $lock$
BEGIN
  FOR i IN 1..100 LOOP
    BEGIN
      LOCK TABLE public.deals, public.store_iap_subscriptions, public.store_profiles, public.merchant_subscriptions, public.platform_settings,
                 public.notifications, public.taki_restore_copies IN ACCESS EXCLUSIVE MODE NOWAIT;
      RETURN;
    EXCEPTION WHEN lock_not_available THEN
      PERFORM pg_sleep(0.05 + random() * 0.1);
    END;
  END LOOP;
  LOCK TABLE public.deals, public.store_iap_subscriptions, public.store_profiles, public.merchant_subscriptions, public.platform_settings,
             public.notifications, public.taki_restore_copies IN ACCESS EXCLUSIVE MODE;
END
$lock$;

-- ما كانت عليه الدوالُّ القائمة — يُقارَن به بعد التعديل
CREATE TEMP TABLE _v1745 ON COMMIT DROP AS
SELECT k.fn, k.md5_old, k.md5_new, p.oid AS proc, md5(p.prosrc) AS md5_before, p.prosecdef, p.proowner, p.provolatile, p.proconfig,
       COALESCE(p.proacl::text, '(افتراضي)') AS acl
  FROM (VALUES
    ('ensure_active_subscription', '98283c9dba022a289538cd543adb5e15', 'edcf756f8109e0b9c39306da5933ca8f'),
    ('bot_payments_enabled', 'f962f34cc9d9d2e62813f135381e91b7', 'a051301c3a795eefe4d8b78b3b54f557'),
    ('handle_new_seller_trial', '131bb4969bab6cd3da8141e7e6de166c', '96bee9dc28e7bf861e66f61d09efc59c'),
    ('guard_deal_publish', '900926edecc9aeae5415feb46c8bbc28', '0e5eeddd9b9ce83f4b3bda969b98daf8'),
    ('tr_guard_store_billing', '79701b4be9ce2449ce999d30a58dbcbd', 'c584c8d62a64483b0ec0cd3321197c72'),
    ('taki_email_wrap', '18002be9ea451b94b849abb4f68c1a75', 'fc58b124ec3255f3f56d66037cfdd794'),
    ('taki_msg_defaults', '40e38638a9b40bbbc10c9441e3f96237', '4aa85360fea20d7769dd42b1c9af2464'),
    ('warn_expiring_bookings', '38a4a90e7a07e67d268d081e30fed13d', '997645a11bf093bf0de0373cf3ff1aab'),
    ('taki_store_profiles_subscription_notify', '1d331059aab63ade9fac955ed76ade92', '64d8ac93142756fcda3b931c50d22190'),
    ('notify_subscription_invoice', 'b02d1c4102de1a62facea74b992bc9d6', '0de9ea42af86443cdb62dc814fe7c0a3'),
    ('admin_test_message_event', '0ee969861d8099c95879cf48d930dd96', '6196f6604cfacb8c6cf6bab4c22e4917'),
    ('admin_apply_subscription', '8db6d6f49d6007d5919c605aee8168aa', '7615299eada50d6deb9dbdfc444e96ed'),
    ('merchant_set_subscription_renew', 'cf5985f4295c099b738b88cf6fd62f5e', '82d62f0cd9113ef728e21fb76bbe5561'),
    ('subscribe_self_to_package', '5a1603f9664ece8859fd7e8b1408cb91', '26f3fc4130ee212c4c97f82de693e823'),
    ('_taki_apply_package', '8a9e5fc05e85e39b0f519dc55927b29c', 'b455d28d97edad80a740c8d09d300afc'),
    ('taki_outage_scope', '404a95092f3ee4e5e3480a0ccb68b70c', 'fe73cd01fa09b152a8216a0d0733812c'),
    ('taki_iap_sync', '13f593faf1d0a52a358907bcf56eb09a', '338e8d2524182eb6265482f6bf18cc9b'),
    ('admin_grant_outage_credit', '8b48b9fa8d9992376117c182f37533b5', '9725f14428dfb8cfc9734e38914bc842'),
    ('taki_subscription_maintenance', '975aa46772bb5ea6d1b7e193525a967c', '459c130372b58c4795049c7a319fe8c7'),
    ('bot_get_subscription', '44b73be17d0c7cd578dfdccaafdae9e0', '11662e051afb179382c821a03cea64f3'),
    ('_bot_profile', '9cb41bb60a7f6fa880033a067690f853', '51094999498650cf6427d3a49d4319d0'),
    ('bot_get_seller_stats', '0c73be9a1ab9c81603bd831ffc63abd5', '74c47de33608f93a555fad1c3fd3a7b6'),
    ('admin_revenue_forecast', '760b335c448af87bd400102206997fbe', 'ea5680b398c684326a35ec625db374d8'),
    ('admin_churned_subscribers', '18050a3558d8ea643389c3fa8ba84d0d', '52285d880bd08405b99da69d5f339d45'),
    ('admin_subscription_timeline', '03035376ebf48ae8d892824879339aa2', '4c1bb635f4b31740d71cd554cd2c831f'),
    ('admin_subscription_lifecycle', '721b3199b388be8934c167b3d59ec987', '111048597bb715169994351e6d0420fa'),
    ('admin_subscription_growth', '08bd51c3c5888166f2e63e5a523371a4', '5ecca74b862d3c828fd102d8f35ea84d'),
    ('admin_range_summary', '171a374bd6660cd93aedc5b8aa9f4c95', '4d9f8d7f5aac534daf39159035abf413'),
    ('get_live_stats', '61c74b743c9beedf5920b40721322a76', 'f697c6a4b1de62af14650caa92c64c62'),
    ('admin_ai_analyst', 'bb8afadc387f3a5a5cd4a60cfcee3305', '1bbfb636c252d213b68859d79a0861b9'),
    ('admin_search_users', '9826f55393e92da49d5cdf9e768e5ee8', 'a6adbfc296085dccd2333c902260fee6'),
    ('taki_iap_apply', '680cfa23798b1bb4967538ca3feca863', 'c66b7979fa77519d01fe5d592e1eda58'),
    ('_taki_sub_payment_ok', 'eaa4e97e0270654e9e0c6227ea5e847d', '2794b024f8b2991059e4090aab297786'),
    ('tr_guard_user_privileges', '7bf0118b8ce986f031fb2d64eff67754', '6340cbc66965f3d685ceceb812dce86b'),
    ('bot_subscribe_plan', '7d4afd553a9b5e10f7aa04eb03d39b16', 'c86754a55ba8f6c89b7955cd9778e35d'),
    ('admin_sync_package_limits', 'c1f2ef9cc3947e92a0e7f05d79bb4992', '5dd6016cefecffeadf9f301274e24012'),
    ('admin_top_sellers', '17a5baabd8e925a1123e9972cd060654', 'a0b743795beb04af26f8caf4c30763fe'),
    ('freeze_deals_on_downgrade', '5804e821cee77fb67aada22409228f40', '0dd05a5c4cea46ac117e66e03861d291'),
    ('taki_unfreeze_deals_within_cap', '66763e5bd9aad006488979127c69796e', '38a1d623dc817637aa3d06651e37bf3d')
  ) k(fn, md5_old, md5_new)
  LEFT JOIN pg_proc p ON p.proname = k.fn AND p.pronamespace = 'public'::regnamespace;

DO $before$
DECLARE v_bad text;
BEGIN
    SELECT string_agg(fn || ' (' || COALESCE(md5_before, 'غير قائمة') || ')', ' · ') INTO v_bad
      FROM _v1745 WHERE md5_before IS NULL OR md5_before NOT IN (md5_old, md5_new);
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION '🔴 v17.45: على هذا الخادم نصٌّ ليس الذي نعرفه: % — لم يُغيَّر شيء', v_bad;
    END IF;
    IF (SELECT count(*) FROM _v1745) <> 39 THEN RAISE EXCEPTION '🔴 v17.45: دالّةٌ بنسختين — لم يُغيَّر شيء'; END IF;
END
$before$;

-- نصوصُ الرسائل كما كانت قبل استبدالها: بها يُعرف ما كتبته الإدارةُ بنفسها.
CREATE TEMP TABLE _v1745_msgs ON COMMIT DROP AS SELECT public.taki_msg_defaults() AS d;

-- ═══ ① النموذج: مدّةٌ مجّانيّةٌ واحدةٌ لكلّ متجر، ثمّ باقةٌ مدفوعة ═══
-- `subscription_plan` كلمتان: free (لا باقة) · premium (باقةٌ من تاكي)، وتاريخُ الباقة لا يُقرأ إلّا لها.
-- وما يُشترى من متجر أبل أو جوجل مصدرٌ مستقلٌّ في `store_iap_subscriptions`: استردادُه لا يمسّ باقةً منّا، ولا العكس.
-- والمدّةُ المجّانيّة ساعةٌ تقف ما دامت باقةٌ سارية: `free_until` نهايتُها وهي تجري، و`free_left` أيّامُها وهي واقفة.
ALTER TABLE public.store_profiles
    ADD COLUMN IF NOT EXISTS free_until            timestamptz,
    ADD COLUMN IF NOT EXISTS free_left             integer,
    ADD COLUMN IF NOT EXISTS free_granted          boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS free_notice_due       boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS subscription_ended_at timestamptz,
    ADD COLUMN IF NOT EXISTS package_branches      integer,
    ADD COLUMN IF NOT EXISTS package_days          integer,
    ADD COLUMN IF NOT EXISTS custom_branches       integer,
    ADD COLUMN IF NOT EXISTS cap_due               boolean NOT NULL DEFAULT false;
ALTER TABLE public.store_iap_subscriptions
    ADD COLUMN IF NOT EXISTS max_branches          integer;
COMMENT ON COLUMN public.store_profiles.free_until IS
    'نهايةُ المدّة المجّانيّة وهي تجري (v17.45). NULL = لم تبدأ، أو واقفةٌ لأن باقةً تسري.';
COMMENT ON COLUMN public.store_profiles.free_left IS
    'أيّامُ المدّة المجّانيّة المحجوزةُ لهذا المتجر حتى تبدأ أو تُستأنف (v17.45). NULL = رقمُ المنصّة.';
COMMENT ON COLUMN public.store_profiles.free_granted IS
    'مدّتُه منحتها الإدارةُ له بعينه (v17.45): لا يُقصّرها رقمُ المنصّة.';
COMMENT ON COLUMN public.store_profiles.free_notice_due IS
    'صارت تاكي مجّانيّةً للجميع ولم يُبلَّغ بعد (v17.45): تُبلّغه المهمّةُ نهاراً.';
COMMENT ON COLUMN public.store_profiles.subscription_ended_at IS
    'لحظةُ انتهاء حقّ المتجر في النشر، بعد أن أُوقفت عروضُه وقيل له (v17.45). NULL = لم ينتهِ.';
COMMENT ON COLUMN public.store_profiles.last_expiry_warning_at IS
    'موعدُ الانتهاء الذي نُظر في التنبيه إليه آخرَ مرّة — لا وقتُ التنبيه (v17.45): تنبيهٌ واحدٌ لكلّ موعد.';
COMMENT ON COLUMN public.store_profiles.package_branches IS
    'سقفُ مواقع الباقة يوم أُخذت (v17.45): تعديلُ الكتالوج بعدها لا يُنقص من دفع.';
COMMENT ON COLUMN public.store_profiles.package_days IS
    'المدّةُ بالأيّام التي دُفع عنها `subscription_amount` (v17.45): بها يُحسب ما يساويه في الشهر.';
COMMENT ON COLUMN public.store_profiles.custom_branches IS
    'سقفُ مواقعَ خاصٌّ بهذا المتجر وضعته الإدارة (v17.45). NULL = بحسب باقته.';
COMMENT ON COLUMN public.store_profiles.cap_due IS
  'نزل السقفُ المستحقّ عن المطبَّق: تُطبّقه المهمّةُ نهاراً، وتقول لصاحبه ما توقّف من عروضه.';
COMMENT ON COLUMN public.store_profiles.max_branches IS
    'السقفُ الساري — تكتبه taki_internal.settle وحدها ممّا يسري الآن (v17.45).';

ALTER TABLE public.store_profiles DROP CONSTRAINT IF EXISTS store_profiles_free_chk;
ALTER TABLE public.store_profiles ADD CONSTRAINT store_profiles_free_chk
  CHECK (free_left >= 0 AND (free_until IS NULL OR free_left IS NULL) AND custom_branches >= 1 AND package_branches >= 1 AND package_days >= 1);

-- المفتاح: الاشتراكُ مطلوبٌ أم تاكي مجّانيّةٌ للجميع؟ غائبٌ أو غيرُ مفهومٍ = مجّانيّة.
CREATE OR REPLACE FUNCTION taki_internal.subscription_required()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE((SELECT btrim(value::text, '" ') = 'true'
                     FROM public.platform_settings WHERE key = 'payment_gateway_enabled'), false)
$function$;

-- طولُ المدّة المجّانيّة بالأيّام: رقمٌ واحدٌ تحفظه الإدارة، لكلّ متجرٍ قائمٍ وكلِّ متجرٍ جديد.
CREATE OR REPLACE FUNCTION taki_internal.free_days()
 RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT LEAST(365, GREATEST(1, COALESCE((
      SELECT CASE WHEN btrim(value::text, '" ') ~ '^[0-9]{1,4}$' THEN btrim(value::text, '" ')::int END
        FROM public.platform_settings WHERE key = 'trial_days'), 30)))
$function$;

-- آخرُ ثانيةٍ من يوم الرياض الذي تقع فيه اللحظة: «حتى ٢٤ يناير» تشمل اليومَ كلَّه.
CREATE OR REPLACE FUNCTION taki_internal.day_end(p_at timestamptz)
 RETURNS timestamptz LANGUAGE sql STABLE SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT (((p_at AT TIME ZONE 'Asia/Riyadh')::date + 1)::timestamp AT TIME ZONE 'Asia/Riyadh') - interval '1 second'
$function$;

-- كم يوماً بين لحظتين بتقويم الرياض، ولا يقلّ عن صفر. وبلا نهايةٍ = NULL.
CREATE OR REPLACE FUNCTION taki_internal.days_between(p_from timestamptz, p_to timestamptz)
 RETURNS integer LANGUAGE sql STABLE SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT CASE WHEN p_to IS NULL OR p_from IS NULL OR NOT isfinite(p_to) OR NOT isfinite(p_from) THEN NULL
              ELSE GREATEST(0, (p_to AT TIME ZONE 'Asia/Riyadh')::date - (p_from AT TIME ZONE 'Asia/Riyadh')::date) END
$function$;
-- كم يوماً بقي: صفرٌ = آخرُ يوم.
CREATE OR REPLACE FUNCTION taki_internal.days_until(p_end timestamptz)
 RETURNS integer LANGUAGE sql STABLE SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ SELECT taki_internal.days_between(now(), p_end) $function$;

-- الباقةُ من كتالوج الإدارة، والسعرُ الذي يُدفع فيها بعد حسمها (كما تحسبه `_taki_apply_package`).
CREATE OR REPLACE FUNCTION taki_internal.package_of(p_id integer)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT e FROM public.platform_settings s
   CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.value) = 'array' THEN s.value ELSE '[]'::jsonb END) e
   WHERE s.key = 'location_packages' AND e->>'id' = p_id::text
   LIMIT 1
$function$;
CREATE OR REPLACE FUNCTION taki_internal.package_net(p jsonb)
 RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT CASE WHEN jsonb_typeof(p) = 'object'
              THEN round(COALESCE((p->>'price')::numeric, 0) * (1 - COALESCE((p->>'discount')::numeric, 0) / 100.0), 2) END
$function$;

-- سقفُ مواقع المتجر بلا باقة = سقفُ الباقة الافتراضيّة. وإعدادٌ ناقصٌ أو معطوبٌ لا يُسقط تسجيلَ تاجر.
CREATE OR REPLACE FUNCTION taki_internal.default_location_cap()
 RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_max integer;
BEGIN
  SELECT (p->>'max')::int INTO v_max
    FROM public.platform_settings s
   CROSS JOIN LATERAL taki_internal.package_of(CASE WHEN btrim(s.value::text, '" ') ~ '^[0-9]{1,6}$' THEN btrim(s.value::text, '" ')::int END) p
   WHERE s.key = 'default_package_id' AND COALESCE((p->>'active')::boolean, true);
  RETURN GREATEST(COALESCE(v_max, 3), 1);
EXCEPTION WHEN OTHERS THEN
  RETURN 3;
END $function$;

-- المشترى من متجر أبل أو جوجل ولم يُغلق بعد. يسري إلى تاريخه — ولو أُوقف تجديدُه: ما دُفع يكتمل —
-- ويومٌ فوق تاريخه ما دام يتجدّد: إشعارُ التجديد قد يتأخّر عن موعده. ومشترى بيئة الاختبار يُحسب إن أذنت به الإدارة.
CREATE OR REPLACE VIEW taki_internal.app_purchases AS
SELECT i.id, i.store_id, i.platform, i.package_id, i.max_branches, i.latest_txn_id, i.purchase_key,
       i.auto_renew AND i.status <> 'canceled' AS renews, i.expires_at AS ends_at,
       i.expires_at + CASE WHEN i.auto_renew AND i.status <> 'canceled' THEN interval '24 hours' ELSE interval '0' END AS covers_until,
       i.status = 'grace' AS in_grace   -- تعذّر تحصيلُ تجديده: ينتهي بانتهاء المهلة ما لم تُحدَّث وسيلةُ الدفع
  FROM public.store_iap_subscriptions i
 WHERE i.store_id IS NOT NULL AND i.expires_at IS NOT NULL AND i.status IN ('active', 'grace', 'canceled')
   AND (i.environment = 'Production'
        OR (SELECT btrim(value::text, '" ') = 'true' FROM public.platform_settings WHERE key = 'iap_allow_sandbox'));

-- باقةٌ منّا سعرُها صفرٌ تتجدّد وحدها ما لم يوقفها صاحبُها. وما له سعرٌ لا يتجدّد من عندنا: لا نحتفظ ببطاقة أحد.
CREATE OR REPLACE FUNCTION taki_internal.renews_free(sp public.store_profiles)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT sp.subscription_plan <> 'free' AND sp.subscription_expires_at IS NOT NULL
     AND COALESCE(sp.auto_renew, true) AND sp.subscription_canceled_at IS NULL
     AND COALESCE((p->>'active')::boolean, false) AND COALESCE(taki_internal.package_net(p) = 0, false)
    FROM (SELECT taki_internal.package_of(sp.subscription_package_id) AS p) x
$function$;

-- الحسابُ الواحد: ما حالُ هذا المتجر، وإلى متى؟ يقرؤه حارسُ النشر والمهمّةُ والشاشاتُ والبوتان.
--   paid_until : نهايةُ باقتنا (infinity = بلا نهايةٍ منحتها الإدارة). app_ends/app_until: مشترى المتجرين — تاريخُه، وإلى متى يُغطّي.
--   notice_at  : الموعدُ الذي يُنبَّه إليه — تجديدُ شرائه (renews_at) أو نزولُ سقفه (cap_falls_at) أو نهايةُ حقّه، أيُّها أقرب.
--   state      : exempt (باقةٌ بلا نهاية) · paid · free_all (تاكي مجّانيّةٌ للجميع) · waiting (المدّةُ المجّانيّة لم تبدأ، وتبدأ
--                حين يستطيع البيع) · free_period · ended — وهذه وحدها تمنع النشر.
CREATE OR REPLACE VIEW taki_internal.store_subscription AS
SELECT x.store_id, x.plan, x.free_until, x.free_left, x.paid_until, x.app_ends, x.app_until, x.ended_at, st.state,
       CASE st.state WHEN 'paid'        THEN GREATEST(x.paid_until, x.app_ends)
                     WHEN 'free_period' THEN x.free_until
                     WHEN 'ended'       THEN COALESCE(x.ended_at, GREATEST(x.expires_at, x.free_until)) END AS ends_at,
       COALESCE(x.app_renews, false) AS app_renews,
       -- الموعدُ الذي يُذكَّر به صاحبُه: تجديدُ شرائه في متجر التطبيقات ما دام يتجدّد (ولو كانت له باقةٌ أطول)، وإلّا فنهايةُ حقّه.
       -- وقبلهما يومٌ ينزل فيه سقفُه. ومن تعذّر تحصيلُ تجديده قيل له في وقته، فلا يُقال له «يتجدّد».
       LEAST(f.cap_falls_at, CASE WHEN x.app_renews           THEN x.renews_at
                                  WHEN st.state = 'paid'        THEN GREATEST(x.paid_until, x.app_ends)
                                  WHEN st.state = 'free_period' THEN x.free_until END) AS notice_at,
       x.renews_at, f.cap_falls_at
  FROM (SELECT sp.store_id, sp.subscription_plan AS plan, sp.free_until, sp.free_left, sp.subscription_ended_at AS ended_at, sp.subscription_expires_at AS expires_at,
               CASE WHEN sp.subscription_plan <> 'free' THEN COALESCE(sp.subscription_expires_at, 'infinity'::timestamptz) END AS paid_until,
               a.ends_at AS app_ends, a.covers_until AS app_until, a.renews AS app_renews, a.renews_at, a.cap AS app_cap,
               sp.package_branches, sp.custom_branches, sp AS profile,
               (SELECT taki_internal.subscription_required()) AS required
          FROM public.store_profiles sp
          LEFT JOIN LATERAL (SELECT max(p.ends_at) AS ends_at, max(p.covers_until) AS covers_until, bool_or(p.renews) AS renews,
                                    min(p.ends_at) FILTER (WHERE p.renews AND NOT p.in_grace AND p.ends_at > now()) AS renews_at, max(p.max_branches) AS cap
                               FROM taki_internal.app_purchases p WHERE p.store_id = sp.store_id AND p.covers_until > now()) a ON true) x
 CROSS JOIN LATERAL (SELECT CASE
          WHEN x.paid_until = 'infinity'::timestamptz        THEN 'exempt'
          WHEN GREATEST(x.paid_until, x.app_until) > now()   THEN 'paid'
          WHEN NOT x.required                                THEN 'free_all'
          WHEN x.free_until IS NULL AND COALESCE(x.free_left, 1) > 0 THEN 'waiting'
          WHEN x.free_until > now()                          THEN 'free_period'
          ELSE 'ended' END AS state) st
 -- باقةٌ منّا ومشترىً من متجر التطبيقات معاً، والأوسعُ ينتهي أوّلاً: حقُّه باقٍ بالآخر، وسقفُه ينزل يومَها.
 CROSS JOIN LATERAL (SELECT CASE WHEN x.paid_until > now() AND x.app_until > now() THEN CASE
          WHEN isfinite(x.paid_until) AND (x.app_renews OR x.paid_until < x.app_ends)
               AND x.package_branches > GREATEST(x.app_cap, x.custom_branches) AND NOT taki_internal.renews_free(x.profile) THEN x.paid_until
          WHEN NOT x.app_renews AND x.app_ends < x.paid_until
               AND x.app_cap > GREATEST(x.package_branches, x.custom_branches)                                              THEN x.app_ends
          END END AS cap_falls_at) f;

-- السقفُ الذي يستحقّه المتجر الآن: أوسعُ ما يسري (باقتُه · مشتراه · ما خصّته به الإدارة)، وبلا باقةٍ فالخاصُّ أو الافتراضيّ.
CREATE OR REPLACE FUNCTION taki_internal.location_cap(p_store_id text)
 RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE WHEN k.live THEN GREATEST(k.n, sp.custom_branches, 1)
              ELSE COALESCE(sp.custom_branches, taki_internal.default_location_cap()) END
    FROM public.store_profiles sp
   CROSS JOIN LATERAL (
      SELECT count(*) > 0 AS live, max(COALESCE(q.n, sp.max_branches, 1)) AS n
        FROM (SELECT sp.package_branches AS n
               WHERE sp.subscription_plan <> 'free' AND COALESCE(sp.subscription_expires_at, 'infinity'::timestamptz) > now()
              UNION ALL
              SELECT a.max_branches FROM taki_internal.app_purchases a
               WHERE a.store_id = sp.store_id AND a.covers_until > now()) q) k
   WHERE sp.store_id = p_store_id
$function$;

-- من يستطيع البيع الآن فتجري مدّتُه؟ بلا إلزامِ توثيقٍ، أو موثَّقٌ، أو له عرضٌ منشورٌ أصلاً. ومتجرُ الإدارة خارج هذا كلِّه.
-- 🪤 يُقرأ وضعُ التوثيق المحفوظُ لا الساري: إجازةُ المراجعة تُخفّف الساريَ مؤقّتاً، ولو قُرئ لبدأت مدّةُ كلّ
--    منتظرٍ وانقضت وهو لا يستطيع النشر.
-- 🪤 والعرضُ المنشور يكفي أيّاً كان نوعُ الحساب: تبديلُه لا يُخرج متجراً من الحساب.
CREATE OR REPLACE VIEW taki_internal.startable_stores AS
SELECT u.id AS store_id
  FROM public.users u
 WHERE u.user_type <> 'admin' AND u.deleted_at IS NULL AND NOT COALESCE(u.is_suspended, false)
   AND ((u.user_type = 'seller'
         AND ((SELECT value->>'mode' FROM public.platform_settings WHERE key = 'verification') IS DISTINCT FROM 'required'
              OR public.taki_store_verified(u.id)))
        OR EXISTS (SELECT 1 FROM public.deals d WHERE d.store_id = u.id AND d.status = 'active'));

-- ما دُفع فعلاً: المبلغُ بعد خصم الإدارة لهذا المتجر — قاعدةٌ واحدةٌ للشاشات والرسائل والإيراد.
CREATE OR REPLACE FUNCTION taki_internal.paid_amount(p_amount numeric, p_discount numeric)
 RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ SELECT round(GREATEST(COALESCE(p_amount, 0), 0) * (100 - LEAST(GREATEST(COALESCE(p_discount, 0), 0), 100)) / 100, 2) $function$;

-- متى دفع كلُّ متجرٍ أوّلَ مرّة، ومنه «مشتركٌ جديد» في كلّ تقرير: دفعةٌ مسجَّلة، أو باقةٌ سجّلت الإدارةُ مبلغَها (ولا دفعةَ لها،
-- فيُحسب بدءُ آخرها).
CREATE OR REPLACE VIEW taki_internal.first_payments AS
SELECT q.store_id, min(q.paid_on) AS first_paid
  FROM (SELECT p.merchant_id AS store_id, p.paid_at AS paid_on FROM public.subscription_payments p WHERE p.status = 'paid' AND p.amount > 0
        UNION ALL
        SELECT sp.store_id, sp.subscription_started_at FROM public.store_profiles sp
         WHERE sp.subscription_started_at IS NOT NULL AND taki_internal.paid_amount(sp.subscription_amount, sp.discount_percentage) > 0) q
 GROUP BY q.store_id;

-- من يدفع الآن، وما يساويه في الشهر (٣٠ يوماً) — تعريفٌ واحدٌ لكلّ شاشات الإيراد: ما دُفع فعلاً على المدّة التي دُفع عنها.
CREATE OR REPLACE VIEW taki_internal.paying_stores AS
SELECT q.store_id, sum(q.amount) AS amount, max(q.ends_at) AS ends_at, round(sum(q.amount * 30.0 / GREATEST(q.days, 1)), 2) AS monthly
  FROM (SELECT sp.store_id, taki_internal.paid_amount(sp.subscription_amount, sp.discount_percentage) AS amount, sp.subscription_expires_at AS ends_at, COALESCE(sp.package_days, 30) AS days
          FROM public.store_profiles sp
         WHERE sp.subscription_plan <> 'free' AND sp.subscription_expires_at > now() AND taki_internal.paid_amount(sp.subscription_amount, sp.discount_percentage) > 0
        UNION ALL
        SELECT a.store_id, p.amount, a.ends_at, taki_internal.days_between(p.period_start, p.period_end)
          FROM taki_internal.app_purchases a
          JOIN public.subscription_payments p ON p.id = a.platform || ':' || COALESCE(a.latest_txn_id, a.purchase_key) AND p.status = 'paid' AND p.amount > 0
         WHERE a.covers_until > now()) q
  JOIN public.users u ON u.id = q.store_id AND u.user_type <> 'admin' AND u.deleted_at IS NULL AND NOT COALESCE(u.is_suspended, false)
 GROUP BY q.store_id;

-- خبرٌ عن معاملةٍ أقدم ممّا نعرفه عن الشراء نفسِه؟ أبل تجيب عن المعاملة التي سُئلت عنها لا عن أحدث ما في الاشتراك، وإشعاراتُها
-- تصل متأخّرةً وبلا ترتيب. فالحكمُ لتاريخ الشراء حين يُعرف في الخبرين: تاجرٌ انتقل من باقةِ سنةٍ إلى باقةِ شهرٍ نهايتُه الأحدثُ أقرب.
CREATE OR REPLACE FUNCTION taki_internal.app_report_is_older(p_new jsonb, p_new_end timestamptz, p_old jsonb, p_old_end timestamptz)
 RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT COALESCE(CASE WHEN n.at IS NOT NULL AND o.at IS NOT NULL AND n.at <> o.at THEN n.at < o.at ELSE p_new_end < p_old_end END, false)
    FROM (SELECT CASE WHEN p_new->>'purchaseDate' ~ '^[0-9]{10,16}$' THEN (p_new->>'purchaseDate')::numeric END AS at) n,
         (SELECT CASE WHEN p_old->>'purchaseDate' ~ '^[0-9]{10,16}$' THEN (p_old->>'purchaseDate')::numeric END AS at) o
$function$;

-- قبل الانتهاء بكم يومٍ يُنبَّه؟ رقمٌ تحفظه الإدارة مع نصّ التنبيه.
CREATE OR REPLACE FUNCTION taki_internal.warn_days()
 RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE WHEN d ~ '^[0-9]{1,3}$' THEN LEAST(GREATEST(d::int, 1), 60) ELSE 3 END
    FROM (SELECT public.taki_msg_setting('sub_warning')->>'days_before' AS d) x
$function$;

-- هل يلزم هذا المتجرَ أن يُوثَّق أوّلاً؟ (يُقرأ الوضعُ المحفوظ، كما في `startable_stores`.)
CREATE OR REPLACE FUNCTION taki_internal.needs_verification(p_store_id text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE((SELECT value->>'mode' FROM public.platform_settings WHERE key = 'verification'), '') = 'required'
     AND NOT public.taki_store_verified(p_store_id)
$function$;

-- ما يُعرض على صاحب المتجر وعلى الإدارة: جوابٌ واحدٌ لكلّ شاشة.
CREATE OR REPLACE FUNCTION taki_internal.subscription_state(p_store_id text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_req   boolean := taki_internal.subscription_required();
  sp      public.store_profiles;
  s       taki_internal.store_subscription;
  a       taki_internal.app_purchases;
  v_state text;
  v_own   boolean;
  v_id    integer;
  v_cap   integer;
  v_pkg   jsonb;
  v_on    public.store_profiles;   -- المتجرُ نفسُه لو كان التجديدُ مشغَّلاً
BEGIN
  SELECT * INTO sp FROM public.store_profiles WHERE store_id = p_store_id;
  v_on := sp; v_on.auto_renew := true; v_on.subscription_canceled_at := NULL;
  SELECT * INTO s  FROM taki_internal.store_subscription x WHERE x.store_id = p_store_id;
  -- متجرٌ بلا صفٍّ بعدُ: لم تبدأ مدّتُه (تُنشئ المهمّةُ صفَّه وتبدؤها). ومتجرُ الإدارة لا يلزمه اشتراك.
  v_state := CASE WHEN EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_store_id AND u.user_type = 'admin') THEN 'exempt'
                  ELSE COALESCE(s.state, CASE WHEN v_req THEN 'waiting' ELSE 'free_all' END) END;
  SELECT * INTO a FROM taki_internal.app_purchases p
   WHERE p.store_id = p_store_id AND p.covers_until > now()
   ORDER BY p.max_branches DESC NULLS LAST, p.ends_at DESC LIMIT 1;
  -- الباقةُ المعروضة أوسعُ ما يسري (باقتُنا أو مشتراه)، وبعد الانتهاء آخرُ باقة.
  v_own := COALESCE(s.paid_until > now(), false);
  IF a.id IS NOT NULL AND NOT (v_own AND COALESCE(sp.package_branches, 0) >= COALESCE(a.max_branches, 0)) THEN
    v_id := a.package_id; v_cap := a.max_branches;
  ELSIF v_own OR v_state = 'ended' THEN
    v_id := sp.subscription_package_id; v_cap := sp.package_branches;
  END IF;
  v_pkg := taki_internal.package_of(v_id);
  RETURN jsonb_build_object(
    'required',      v_req,
    'state',         v_state,
    'free_days',     taki_internal.free_days(),
    'free_until',    sp.free_until,
    -- أيّامٌ مجّانيّةٌ محفوظةٌ له لم تُستعمل: تبدأ (أو تُكمل) حين يستطيع البيع ولا باقةَ تسري.
    'free_left',     CASE WHEN v_req AND v_state IN ('paid', 'waiting') AND sp.free_until IS NULL
                          THEN COALESCE(sp.free_left, taki_internal.free_days()) END,
    'paid_until',    CASE WHEN isfinite(s.paid_until) THEN s.paid_until END,
    'ends_at',       CASE WHEN v_state <> 'exempt' THEN s.ends_at END,
    'days_left',     CASE WHEN v_state IN ('paid', 'free_period') THEN taki_internal.days_until(s.ends_at) END,
    'package',       CASE WHEN v_id IS NOT NULL THEN jsonb_build_object(
                         'id', v_id, 'ar', COALESCE(v_pkg->>'ar', 'باقة تاكي'), 'en', COALESCE(v_pkg->>'en', 'TAKI plan'),
                         'max', COALESCE(v_cap, (v_pkg->>'max')::int)) END,
    'amount',        CASE WHEN v_own AND v_state = 'paid' THEN round(COALESCE(taki_internal.paid_amount(sp.subscription_amount, sp.discount_percentage), 0), 2) END,
    'started_at',    CASE WHEN v_own THEN sp.subscription_started_at END,
    'max_locations', COALESCE(sp.max_branches, taki_internal.default_location_cap()),
    -- سقفُه بعد باقته: ما فوقه من عروضه يتوقّف يومَها، فتقوله الشاشةُ قبل أن يقع.
    'locations_after', CASE WHEN v_state = 'paid' THEN COALESCE(sp.custom_branches, taki_internal.default_location_cap()) END,
    -- مشتراه من متجر أبل أو جوجل: يُدار ويُوقف هناك لا عندنا.
    'app_store',     a.platform,
    'app_renews',    COALESCE(a.renews, false),
    -- موعدُ تجديد شرائه (قد يسبق `ends_at` حين تكون له باقةٌ أطول)، وهل ما ينتهي في `ends_at` يتجدّد وحده؟
    'renews_at',     s.renews_at,
    'ends_renews',   v_state = 'paid' AND (COALESCE(s.renews_at = s.ends_at, false)
                       OR COALESCE(taki_internal.renews_free(sp) AND s.paid_until = s.ends_at, false)),
    -- تعذّر على متجر التطبيقات تحصيلُ تجديده، ومهلتُه تجري.
    'payment_failed', EXISTS (SELECT 1 FROM taki_internal.app_purchases p
                               WHERE p.store_id = p_store_id AND p.in_grace AND p.renews AND p.covers_until > now()),
    -- له ما يتجدّد وحده؟ (شراءٌ حيٌّ يتجدّد يُبقي حقَّه أيّاً كان ما ينتهي معه)
    'renews',        v_state = 'paid' AND (COALESCE(taki_internal.renews_free(sp), false)
                       OR EXISTS (SELECT 1 FROM taki_internal.app_purchases p WHERE p.store_id = p_store_id AND p.renews
                                     AND p.covers_until > now())),
    -- باقةٌ بلا مقابلٍ تتجدّد وحدها يوقفها صاحبُها ويُعيدها: مشغَّلٌ أم موقوف. وما لا زرَّ له فراغ.
    'free_renewal',  CASE WHEN v_own AND v_state = 'paid' AND COALESCE(taki_internal.renews_free(v_on), false)
                          THEN COALESCE(taki_internal.renews_free(sp), false) END,
    'needs_verification', v_state <> 'exempt' AND taki_internal.needs_verification(p_store_id),
    -- الدفعُ على الموقع لم يُفتح بعد: شاشةُ الاشتراك تقول ذلك ولا تعرض زرّاً لا يعمل.
    'can_pay',       false);
END
$function$;
-- ═══ ② رسائلُ المنصّة: صياغةٌ واحدةٌ بلغة القارئ ═══
-- نصٌّ يدخل رسالةَ بريد: الأسماءُ والملاحظاتُ نصٌّ لا وسوم.
CREATE OR REPLACE FUNCTION taki_internal.html_text(p text)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT replace(replace(replace(replace(replace(replace(COALESCE(p, ''),
         '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;'), E'\n', '<br>')
$function$;

-- يومٌ بتقويم الرياض مكتوبٌ كما يُقرأ: «24 يناير 2026» · "24 January 2026". وبلا نهايةٍ: «إشعار آخر».
CREATE OR REPLACE FUNCTION taki_internal.day_text(p_at timestamptz, p_lang text)
 RETURNS text LANGUAGE sql STABLE SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN p_at IS NULL OR NOT isfinite(p_at) THEN CASE WHEN p_lang = 'en' THEN 'further notice' ELSE 'إشعار آخر' END
    WHEN p_lang = 'en' THEN to_char(p_at AT TIME ZONE 'Asia/Riyadh', 'FMDD FMMonth YYYY')
    ELSE to_char(p_at AT TIME ZONE 'Asia/Riyadh', 'FMDD') || ' '
      || (ARRAY['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'])
         [extract(month FROM p_at AT TIME ZONE 'Asia/Riyadh')::int]
      || ' ' || to_char(p_at AT TIME ZONE 'Asia/Riyadh', 'YYYY') END
$function$;

-- متى؟ «اليوم» · «غداً» · «بعد 3 أيام».
CREATE OR REPLACE FUNCTION taki_internal.when_text(p_days integer, p_lang text)
 RETURNS text LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN p_days IS NULL THEN ''
    WHEN p_lang = 'en' THEN CASE WHEN p_days <= 0 THEN 'today' WHEN p_days = 1 THEN 'tomorrow' ELSE 'in ' || p_days || ' days' END
    WHEN p_days <= 0 THEN 'اليوم'
    WHEN p_days = 1  THEN 'غداً'
    WHEN p_days = 2  THEN 'بعد يومين'
    ELSE 'بعد ' || public.taki_ar_days(p_days) END
$function$;

-- عددُ الدقائق بلغة القارئ (كان النصُّ العربيُّ يدخل القالبَ الإنجليزيّ، والقالبان يحملان الكلمةَ مرّةً ثانية).
CREATE OR REPLACE FUNCTION taki_internal.minutes_text(p_minutes integer, p_lang text)
 RETURNS text LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE WHEN p_lang = 'en' THEN CASE WHEN p_minutes = 1 THEN '1 minute' ELSE p_minutes || ' minutes' END
              ELSE public.taki_ar_minutes(p_minutes) END
$function$;

-- عددُ المواقع بعد حرف جرّ: «حتى موقع واحد» · «إلى موقعين» · «3 مواقع» · «11 موقعاً» · «100 موقع».
CREATE OR REPLACE FUNCTION taki_internal.locations_text(p_n integer, p_lang text)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT CASE WHEN p_lang = 'en' THEN CASE WHEN p_n = 1 THEN 'one location' ELSE p_n || ' locations' END
              WHEN p_n = 1 THEN 'موقع واحد'
              WHEN p_n = 2 THEN 'موقعين'
              WHEN p_n % 100 BETWEEN 3 AND 10  THEN p_n || ' مواقع'
              WHEN p_n % 100 BETWEEN 11 AND 99 THEN p_n || ' موقعاً'
              ELSE p_n || ' موقع' END
$function$;

-- مبلغٌ في رسالة، بلغة قارئها.
CREATE OR REPLACE FUNCTION taki_internal.money_text(p_amount numeric, p_en boolean)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT CASE WHEN p_en THEN 'SAR ' || to_char(p_amount, 'FM999999990.00') ELSE to_char(p_amount, 'FM999999990.00') || ' ر.س' END
$function$;

-- اسمُ الباقة في رسالة: «الباقة الثانية، حتى 3 مواقع». والسقفُ ما أُخذت به، وإلّا فسقفُها في الكتالوج.
CREATE OR REPLACE FUNCTION taki_internal.package_label(p_id integer, p_cap integer, p_lang text)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE WHEN p_lang = 'en' THEN COALESCE(NULLIF(btrim(k.pkg->>'en'), ''), 'TAKI plan')
              ELSE COALESCE(NULLIF(btrim(k.pkg->>'ar'), ''), 'باقة تاكي') END
      || CASE WHEN k.n IS NULL THEN ''
              WHEN p_lang = 'en' THEN CASE WHEN k.n = 1 THEN ', ' ELSE ', up to ' END || taki_internal.locations_text(k.n, 'en')
              ELSE CASE WHEN k.n = 1 THEN '، ' ELSE '، حتى ' END || taki_internal.locations_text(k.n, 'ar') END
    FROM (SELECT q.pkg, NULLIF(GREATEST(COALESCE(p_cap, (q.pkg->>'max')::int, 0), 0), 0) AS n
            FROM (SELECT taki_internal.package_of(p_id) AS pkg) q) k
$function$;

-- `{next}` في رسائل الاشتراك: ماذا يفعل هذا المتجرُ بعينه الآن؟ الحالُ يُحدّده، والقالبُ واحد.
CREATE OR REPLACE FUNCTION taki_internal.next_text(p_code text, p_cap integer, p_lang text)
 RETURNS text LANGUAGE sql STABLE SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT CASE WHEN p_lang = 'en' THEN CASE p_code
      WHEN 'details'       THEN 'See the subscription page for details.'
      WHEN 'turn_on'       THEN 'Turn each deal back on from the "Deals" tab to show it to buyers.'
      WHEN 'verify_turn_on' THEN 'Verify your store first, then turn each deal back on from the "Deals" tab.'
      WHEN 'cap'           THEN 'Your limit is now ' || taki_internal.locations_text(p_cap, 'en') || '; your deals beyond it were paused and nothing was deleted. Choose which ones stay visible from the "Deals" tab.'
      WHEN 'ended_cap'     THEN 'Your package has ended. ' || taki_internal.next_text('cap', p_cap, 'en')
      WHEN 'ended_less'    THEN 'Your package has ended, and your limit is now ' || taki_internal.locations_text(p_cap, 'en') || '.'
      WHEN 'renews_here'   THEN 'You can turn off its renewal on the subscription page.'
      WHEN 'renews_store'  THEN 'To turn off its renewal, open the subscriptions page in your phone settings.'
      WHEN 'choose'        THEN 'Choose your package on the subscription page before then to keep your deals visible.'
      WHEN 'choose_verify' THEN 'Verify your store first, then choose your package on the subscription page before then to keep your deals visible.'
      WHEN 'cap_soon'      THEN 'After that your limit goes back to ' || taki_internal.locations_text(p_cap, 'en') || ', and deals beyond it will be paused.'
      WHEN 'cap_left'      THEN 'Your store keeps running after that, but your limit goes down to ' || taki_internal.locations_text(p_cap, 'en') || ', and deals beyond it will be paused.'
      WHEN 'choose_then'   THEN 'After choosing your package on the subscription page, turn each deal back on from the "Deals" tab.'
      WHEN 'verify_then'   THEN 'Verify your store first, then choose your package on the subscription page and turn each deal back on from the "Deals" tab.'
      WHEN 'nothing'       THEN 'Your deals stay as they are, and nothing is required from you.'
      WHEN 'app_store'     THEN 'Your subscription through the app store does not stop by itself: turn off its renewal in your phone settings if you no longer want it.'
      ELSE '' END
  ELSE CASE p_code
      WHEN 'details'       THEN 'التفاصيل في صفحة الاشتراك.'
      WHEN 'turn_on'       THEN 'أعد تفعيل كل عرض من «عروضي» ليظهر للمشترين.'
      WHEN 'verify_turn_on' THEN 'وثّق متجرك أولاً، ثم أعد تفعيل كل عرض من «عروضي».'
      WHEN 'cap'           THEN 'نزل سقف مواقعك إلى ' || taki_internal.locations_text(p_cap, 'ar') || '، فتوقّف ما زاد عليه من عروضك ولم يُحذف منه شيء. اختر من «عروضي» ما يبقى ظاهراً.'
      WHEN 'ended_cap'     THEN 'انتهت باقتك. ' || taki_internal.next_text('cap', p_cap, 'ar')
      WHEN 'ended_less'    THEN 'انتهت باقتك، ونزل سقف مواقعك إلى ' || taki_internal.locations_text(p_cap, 'ar') || '.'
      WHEN 'renews_here'   THEN 'ويمكنك إيقاف تجديده من صفحة الاشتراك.'
      WHEN 'renews_store'  THEN 'ولإيقاف تجديده افتح صفحة الاشتراكات في إعدادات جوالك.'
      WHEN 'choose'        THEN 'اختر باقتك من صفحة الاشتراك قبل ذلك لتبقى عروضك ظاهرة.'
      WHEN 'choose_verify' THEN 'وثّق متجرك أولاً، ثم اختر باقتك من صفحة الاشتراك قبل ذلك لتبقى عروضك ظاهرة.'
      WHEN 'cap_soon'      THEN 'بعدها يعود سقف مواقعك إلى ' || taki_internal.locations_text(p_cap, 'ar') || '، ويتوقّف ما زاد عليه من عروضك.'
      WHEN 'cap_left'      THEN 'يستمر متجرك بعدها، وينزل سقف مواقعك إلى ' || taki_internal.locations_text(p_cap, 'ar') || '، ويتوقّف ما زاد عليه من عروضك.'
      WHEN 'choose_then'   THEN 'بعد اختيار باقتك من صفحة الاشتراك أعد تفعيل كل عرض من «عروضي».'
      WHEN 'verify_then'   THEN 'وثّق متجرك أولاً، ثم اختر باقتك من صفحة الاشتراك وأعد تفعيل كل عرض من «عروضي».'
      WHEN 'nothing'       THEN 'عروضك كما هي، ولا يلزمك شيء.'
      WHEN 'app_store'     THEN 'اشتراكك عبر متجر التطبيقات لا يتوقّف وحده: أوقف تجديده من إعدادات جوالك إن لم تعد تريده.'
      ELSE '' END END
$function$;

-- متغيّرٌ فارغٌ في وسط الجملة لا يترك مسافتين ولا مسافةً في آخرها.
CREATE OR REPLACE FUNCTION taki_internal.tidy(p text)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ SELECT btrim(regexp_replace(p, ' {2,}', ' ', 'g')) $function$;

-- بريدُ حدثٍ آليّ: القالبُ المحفوظُ بلغة صاحب الحساب، ومعه جزءٌ إضافيٌّ إن وُجد (جدولُ الفاتورة).
CREATE OR REPLACE FUNCTION taki_internal.mail_auto_message(p_event text, p_user_id text, p_ar jsonb, p_en jsonb,
                                                           p_extra_html text DEFAULT NULL, p_path text DEFAULT '')
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  s       jsonb := public.taki_msg_setting(p_event);
  v_lang  text  := CASE WHEN (SELECT u.preferred_lang FROM public.users u WHERE u.id = p_user_id) = 'en' THEN 'en' ELSE 'ar' END;
  v_vars  jsonb := CASE WHEN v_lang = 'en' THEN p_en ELSE p_ar END;
  v_title text  := taki_internal.tidy(public.taki_render_template(s->>('title_' || v_lang), v_vars));
BEGIN
  RETURN public.taki_queue_email(p_user_id, p_event, v_title, public.taki_email_wrap(v_title,
      '<p>' || taki_internal.html_text(taki_internal.tidy(public.taki_render_template(s->>('body_' || v_lang), v_vars))) || '</p>'
      || COALESCE(p_extra_html, ''), v_lang, p_path));
END
$function$;

-- حدثٌ آليٌّ إلى صاحبه: إشعارٌ باللغتين وبريدٌ بلغته، وكلٌّ منهما بمفتاحه في «الرسائل الآليّة».
CREATE OR REPLACE FUNCTION taki_internal.send_auto_message(p_event text, p_user_id text, p_ar jsonb, p_en jsonb,
                                                           p_type text, p_meta jsonb, p_mail boolean DEFAULT true)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  s jsonb := public.taki_msg_setting(p_event);
BEGIN
  IF NOT COALESCE((s->>'enabled')::boolean, true) THEN RETURN; END IF;
  IF COALESCE((s->'channels'->>'inapp')::boolean, true) THEN
    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
    VALUES (p_user_id,
            taki_internal.tidy(public.taki_render_template(s->>'title_ar', p_ar)), taki_internal.tidy(public.taki_render_template(s->>'title_en', p_en)),
            taki_internal.tidy(public.taki_render_template(s->>'body_ar',  p_ar)), taki_internal.tidy(public.taki_render_template(s->>'body_en',  p_en)),
            p_type, jsonb_build_object('event', p_event) || COALESCE(p_meta, '{}'::jsonb), now());
  END IF;
  IF p_mail AND COALESCE((s->'channels'->>'email')::boolean, false) THEN
    PERFORM taki_internal.mail_auto_message(p_event, p_user_id, p_ar, p_en, NULL, COALESCE(p_meta->>'actionUrl', ''));
  END IF;
END
$function$;

-- متغيّراتُ رسائل الاشتراك كلِّها، بلغةٍ واحدة. وأرقامُ `{days}` و`{price}` أرقامٌ كما كانت، فيبقى كلُّ قالبٍ محفوظٍ صالحاً.
CREATE OR REPLACE FUNCTION taki_internal.sub_vars(p_lang text, p_store text, p_package integer, p_cap integer, p_amount numeric,
                                                  p_end timestamptz, p_free boolean, p_next text, p_next_cap integer)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'store',   COALESCE(NULLIF(btrim(p_store), ''), CASE WHEN p_lang = 'en' THEN 'there' ELSE 'بك' END),
    'what',    CASE WHEN p_lang = 'en' THEN CASE WHEN p_free THEN 'Your free period' WHEN p_next = 'cap_left' THEN 'Your larger package' ELSE 'Your subscription' END
                    ELSE CASE WHEN p_free THEN 'فترتك المجانية' WHEN p_next = 'cap_left' THEN 'باقتك الأوسع' ELSE 'اشتراكك' END END,
    'plan',    taki_internal.package_label(p_package, p_cap, p_lang),
    'price',   trim(to_char(COALESCE(p_amount, 0), 'FM999999990.00')),
    'expires', taki_internal.day_text(p_end, p_lang),
    'days',    COALESCE(taki_internal.days_until(p_end)::text, ''),
    'when',    taki_internal.when_text(taki_internal.days_until(p_end), p_lang),
    'next',    COALESCE(taki_internal.next_text(p_next, p_next_cap, p_lang), ''))
$function$;

-- رسالةُ اشتراكٍ إلى صاحب متجر — نداءٌ واحدٌ للمهمّة ولشاشة الإدارة وللشراء. و`p_next` ما يفعله الآن.
CREATE OR REPLACE FUNCTION taki_internal.tell_store(p_event text, p_store_id text, p_next text DEFAULT NULL, p_end timestamptz DEFAULT NULL,
    p_free boolean DEFAULT false, p_package integer DEFAULT NULL, p_cap integer DEFAULT NULL, p_amount numeric DEFAULT NULL,
    p_next_cap integer DEFAULT NULL, p_mail boolean DEFAULT true)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_name text;
  -- لا يُقال «أعد تفعيل عروضك» لمن يُرفض تفعيلُه قبل التوثيق.
  v_next text := CASE WHEN p_next = 'turn_on' AND taki_internal.needs_verification(p_store_id) THEN 'verify_turn_on' ELSE p_next END;
  -- ما يُصلَح من «عروضي» يفتح لوحةَ التاجر، وما عداه صفحةَ الاشتراك.
  v_path text := CASE WHEN v_next IN ('turn_on', 'cap', 'ended_cap') THEN '/seller?tab=products'
                      WHEN v_next IN ('verify_turn_on', 'choose_verify', 'verify_then') THEN '/seller' ELSE '/subscription' END;
BEGIN
  SELECT COALESCE(NULLIF(btrim(u.shop), ''), u.name) INTO v_name FROM public.users u WHERE u.id = p_store_id;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM taki_internal.send_auto_message(p_event, p_store_id,
    taki_internal.sub_vars('ar', v_name, p_package, p_cap, p_amount, p_end, p_free, v_next, p_next_cap),
    taki_internal.sub_vars('en', v_name, p_package, p_cap, p_amount, p_end, p_free, v_next, p_next_cap),
    'subscription', jsonb_build_object('audience', 'seller', 'actionUrl', v_path, 'action_url', v_path), p_mail);
END
$function$;

-- الغلافُ صار يحمل لغةَ القارئ، ويكتب العنوانَ نصّاً. والصيغةُ القديمةُ تُحذف كي لا يلتبس النداء.
DROP FUNCTION IF EXISTS public.taki_email_wrap(text, text);
-- ═══ ③ المحرّك: يُسوّي الصفَّ، ويبدأ المدّة، ويُجدّد ما سعرُه صفر، ويُنبّه مرّةً، ويوقف الظهورَ عند الانتهاء ═══

-- نهاراً بتوقيت الرياض: من التاسعة صباحاً حتى ما قبل العاشرة مساءً.
CREATE OR REPLACE FUNCTION taki_internal.is_daytime(p_at timestamptz)
 RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $function$ SELECT EXTRACT(hour FROM p_at AT TIME ZONE 'Asia/Riyadh') BETWEEN 9 AND 21 $function$;

-- يُطابق الصفَّ بما يستحقّه المتجرُ الآن: باقةٌ سارية تُوقف ساعةَ المدّة المجّانيّة وتحفظ ما بقي منها، والسقفُ سقفُه.
-- يُنادى مع كلّ تغييرٍ في الباقة أو مشترى المتجرين، ومن المهمّة حين ينتهي شيءٌ بمرور الوقت. وتكرارُه بلا أثر.
-- 🪤 السقفُ يُرفع فوراً ولا يُخفض إلّا بـ`p_lower`: الخفضُ يوقف عروضاً، فتطبيقُه للمهمّة نهاراً ولأدوات الإدارة وحدهما — وهما
--    من يقول لصاحبه. ومن غيرهما يُعلَّم المتجرُ (`cap_due`) فتجده المهمّة.
-- تُعيد: NULL لم يُخفض · صفراً خُفض ولم يتوقّف عرض · وإلّا فعددَ ما توقّف.
CREATE OR REPLACE FUNCTION taki_internal.settle(p_store_id text, p_lower boolean DEFAULT false)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  sp      public.store_profiles;
  v_live  boolean;
  v_stop  boolean;
  v_cap   integer;
  v_low   boolean;
  v_later boolean;
  v_on    integer;
BEGIN
  SELECT * INTO sp FROM public.store_profiles WHERE store_id = p_store_id FOR UPDATE;
  -- متجرُ الإدارة لا يلزمه اشتراك، ولا يُمسّ سقفُه.
  IF NOT FOUND OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_store_id AND u.user_type = 'admin') THEN RETURN NULL; END IF;
  SELECT s.state IN ('paid', 'exempt') INTO v_live FROM taki_internal.store_subscription s WHERE s.store_id = p_store_id;
  v_stop  := v_live AND COALESCE(sp.free_until > now(), false);
  v_cap   := taki_internal.location_cap(p_store_id);
  v_low   := COALESCE(v_cap < sp.max_branches, false);
  v_later := v_low AND NOT p_lower;
  IF v_low AND p_lower THEN
    -- تُقفل عروضُه قبل الخفض: قفلٌ لا يُنال يؤجّل الخفضَ كلَّه، ولا يُخفض السقفُ ويبقى ما زاد عليه ظاهراً.
    SELECT count(*) INTO v_on FROM (SELECT 1 FROM public.deals WHERE store_id = p_store_id AND status = 'active' FOR UPDATE) q;
  END IF;
  UPDATE public.store_profiles
     SET free_left             = CASE WHEN v_stop THEN taki_internal.days_until(free_until) ELSE free_left END,
         free_until            = CASE WHEN v_stop THEN NULL ELSE free_until END,
         subscription_ended_at = CASE WHEN v_live THEN NULL ELSE subscription_ended_at END,
         max_branches          = CASE WHEN v_later THEN max_branches ELSE v_cap END,
         cap_due               = v_later,
         updated_at            = now()
   WHERE store_id = p_store_id
     AND (v_stop OR (v_live AND subscription_ended_at IS NOT NULL) OR cap_due <> v_later OR (NOT v_later AND max_branches IS DISTINCT FROM v_cap));
  IF NOT v_low OR v_later THEN RETURN NULL; END IF;
  RETURN v_on - (SELECT count(*) FROM public.deals WHERE store_id = p_store_id AND status = 'active');
END
$function$;

CREATE OR REPLACE FUNCTION taki_internal.tg_store_settle()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  PERFORM taki_internal.settle(NEW.store_id);
  RETURN NULL;
END
$function$;
CREATE OR REPLACE FUNCTION taki_internal.tg_app_purchase_settle()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.store_id IS DISTINCT FROM NEW.store_id AND OLD.store_id IS NOT NULL THEN
    PERFORM taki_internal.settle(OLD.store_id);
    PERFORM taki_internal.tell_old_apps(OLD.store_id);
  END IF;
  IF NEW.store_id IS NOT NULL THEN
    PERFORM taki_internal.settle(NEW.store_id);
    PERFORM taki_internal.tell_old_apps(NEW.store_id);
  END IF;
  RETURN NULL;
END
$function$;

-- تطبيقُ الجوّال المثبَّت قبل هذا الإصدار يقفل «➕ إضافة» ما لم يجد في `merchant_subscriptions` صفّاً سارياً، وتاريخُه هناك.
-- فيُكتب له ما يستحقّه المتجرُ الآن. تُحذف هذه ومشغّلُها حين لا يبقى جوّالٌ على نسخةٍ أقدم — ولا يقرؤها شيءٌ في القاعدة.
CREATE OR REPLACE FUNCTION taki_internal.tell_old_apps(p_store_id text)
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  INSERT INTO public.merchant_subscriptions (id, merchant_id, status, current_period_end)
  SELECT 'sub_' || gen_random_uuid(), s.store_id, 'active',
         -- الموعدُ لمن بعده توقّفٌ وحده: بلا موعدٍ يعمل التطبيقُ القديم، والخادمُ هو من يقرّر عند النشر.
         CASE WHEN s.state = 'ended' THEN LEAST(COALESCE(s.ends_at, now()), now())
              WHEN s.state = 'free_period' THEN s.free_until
              WHEN s.state = 'paid' AND taki_internal.subscription_required()
                   AND s.free_until IS NULL AND COALESCE(s.free_left, taki_internal.free_days()) = 0 THEN GREATEST(s.paid_until, s.app_until)
              WHEN s.state = 'paid' AND taki_internal.subscription_required() AND s.free_until IS NOT NULL THEN GREATEST(s.paid_until, s.app_until) END
    FROM taki_internal.store_subscription s
    JOIN public.users u ON u.id = s.store_id AND u.user_type <> 'admin'
   WHERE s.store_id = p_store_id
  ON CONFLICT (merchant_id) DO UPDATE
     SET status = 'active', current_period_end = EXCLUDED.current_period_end, trial_ends_at = NULL, updated_at = now()
   WHERE merchant_subscriptions.status <> 'active' OR merchant_subscriptions.current_period_end IS DISTINCT FROM EXCLUDED.current_period_end
$function$;
CREATE OR REPLACE FUNCTION taki_internal.tg_tell_old_apps()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  PERFORM taki_internal.tell_old_apps(NEW.store_id);
  RETURN NULL;
END
$function$;

-- يبدأ عدُّ المدّة المجّانيّة لمتجرٍ لم تبدأ (أو يُكملها بعد باقةٍ أو توقّف)، ويُقال له إلى متى.
-- تُناديها المهمّةُ لمن يستطيع البيع، وحارسُ النشر عند أوّل عرضٍ يُنشر: لا نشرَ بلا مدّةٍ تجري.
CREATE OR REPLACE FUNCTION taki_internal.start_one(p_store_id text, p_next text DEFAULT NULL)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  sp    public.store_profiles;
  v_end timestamptz;
  v_near boolean;
BEGIN
  SELECT * INTO sp FROM public.store_profiles WHERE store_id = p_store_id FOR UPDATE SKIP LOCKED;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_store_id AND u.user_type <> 'admin' AND u.deleted_at IS NULL)
     OR NOT EXISTS (SELECT 1 FROM taki_internal.store_subscription s WHERE s.store_id = p_store_id AND s.state = 'waiting') THEN
    RETURN false;
  END IF;
  v_end := taki_internal.day_end(now() + make_interval(days => COALESCE(sp.free_left, taki_internal.free_days())));
  -- بقي له يومٌ أو يومان: تُقال النهايةُ وما يلزمه قبلها في الرسالة نفسِها، فلا يتبعها تنبيهٌ بعد دقائق.
  v_near := p_next IS NULL AND sp.subscription_ended_at IS NULL AND taki_internal.days_until(v_end) <= taki_internal.warn_days();
  UPDATE public.store_profiles
     SET free_until = v_end, free_left = NULL, subscription_ended_at = NULL, updated_at = now(),
         last_expiry_warning_at = CASE WHEN v_near THEN v_end ELSE last_expiry_warning_at END
   WHERE store_id = p_store_id;
  PERFORM taki_internal.tell_store('sub_started', p_store_id,
    COALESCE(p_next, CASE WHEN sp.subscription_ended_at IS NOT NULL THEN 'turn_on'
                          WHEN NOT v_near THEN 'details'
                          WHEN taki_internal.needs_verification(p_store_id) THEN 'choose_verify' ELSE 'choose' END),
    v_end, true, p_next_cap => sp.max_branches);
  RETURN true;
END
$function$;

-- ما يلزم متجراً واحداً الآن، ويُقال ما كان:
--   renewed تجدّدت باقتُه · started بدأت مدّتُه · held وقفت مدّتُه لأنه لا يستطيع البيع · warned نُبّه · closed انتهت باقةٌ وبقي له غيرُها
--   ended انتهى حقُّه الآن · paused عرضٌ ظهر بعد الانتهاء فأوقف · freed صارت تاكي مجّانيّةً له · looked نُظر فلم يلزم تنبيه ·
--   capped نزل سقفُ مواقعه.
CREATE OR REPLACE FUNCTION taki_internal.subscription_tick(p_store_id text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_req    boolean := taki_internal.subscription_required();
  sp       public.store_profiles;
  s        taki_internal.store_subscription;
  a        taki_internal.app_purchases;
  v_cut    integer;    -- عددُ ما أوقفه خفضُ السقف في هذا النداء، وNULL إن لم يُخفض
  v_cap    text;       -- ما يُقال عن السقف
  v_after  integer := taki_internal.default_location_cap();
  v_closed boolean := false;
  v_free   boolean;
  v_days   integer;
  v_end    timestamptz;
  v_next   text;
BEGIN
  PERFORM set_config('taki.sub_notice', 'off', true);
  SELECT * INTO sp FROM public.store_profiles WHERE store_id = p_store_id FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN 'busy'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_store_id AND u.user_type <> 'admin' AND u.deleted_at IS NULL) THEN RETURN 'skipped'; END IF;
  v_after := COALESCE(sp.custom_branches, v_after);

  -- ① باقةٌ سعرُها صفرٌ تُمدَّد قبل موعدها: المهمّةُ لا تعمل ليلاً، ولا يجوز أن ينقطع ظهورُه حتى الصباح.
  IF sp.subscription_expires_at <= now() + interval '12 hours' AND taki_internal.renews_free(sp) THEN
    v_days := LEAST(GREATEST(COALESCE((taki_internal.package_of(sp.subscription_package_id)->>'durationDays')::int, 30), 1), 730);
    v_end  := taki_internal.day_end(GREATEST(sp.subscription_expires_at, now() - interval '1 day') + make_interval(days => v_days));
    -- وهذه المدّةُ بلا مقابل: ما كُتب للمدّة السابقة لا يُعدّ إيراداً لها.
    UPDATE public.store_profiles
       SET subscription_expires_at = v_end, subscription_amount = 0, discount_percentage = 0, package_days = v_days, updated_at = now()
     WHERE store_id = p_store_id;
    IF v_req THEN
      PERFORM taki_internal.tell_store('sub_renewed', p_store_id, 'renews_here', v_end, false, sp.subscription_package_id, sp.package_branches, 0);
    END IF;
    RETURN 'renewed';
  END IF;

  -- ② ما فات موعدُه يُغلق، كلُّ مصدرٍ وحده، ويُسوّي المشغّلُ السقفَ والمدّة.
  IF sp.subscription_plan <> 'free' AND sp.subscription_expires_at <= now() THEN
    UPDATE public.store_profiles SET subscription_plan = 'free', updated_at = now() WHERE store_id = p_store_id;
    v_closed := true;
  END IF;
  UPDATE public.store_iap_subscriptions i SET status = 'expired', last_event = 'job:expired', last_event_at = now(), updated_at = now()
   WHERE i.id IN (SELECT p.id FROM taki_internal.app_purchases p WHERE p.store_id = p_store_id AND p.covers_until <= now());
  v_closed := v_closed OR FOUND;
  v_cut := taki_internal.settle(p_store_id, true);

  SELECT * INTO sp FROM public.store_profiles WHERE store_id = p_store_id;
  SELECT * INTO s  FROM taki_internal.store_subscription x WHERE x.store_id = p_store_id;
  -- السقفُ نزل: يُقال ما توقّف، ومعه «انتهت باقتك» إن كان ذلك سببَه (أُغلقت الآن، أو أبلغ متجرُ التطبيقات بانتهائها قبل دورتنا).
  IF s.state NOT IN ('paid', 'exempt') AND (v_closed OR EXISTS (
       SELECT 1 FROM public.store_iap_subscriptions i
        WHERE i.store_id = p_store_id AND i.status IN ('expired', 'revoked') AND i.last_event_at > now() - interval '1 day')) THEN
    v_cap := CASE WHEN v_cut > 0 THEN 'ended_cap' WHEN v_cut = 0 THEN 'ended_less' END;
  ELSIF v_cut > 0 THEN
    v_cap := 'cap';
  END IF;

  -- ③ تاكي مجّانيّةٌ للجميع: من كانت له مدّةٌ أو انتهت أو نُبّه يُقال له ما تغيّر عليه.
  IF NOT v_req AND (sp.free_notice_due OR sp.subscription_ended_at IS NOT NULL) THEN
    UPDATE public.store_profiles
       SET free_notice_due = false, subscription_ended_at = NULL, updated_at = now(),
           free_until = CASE WHEN free_granted THEN free_until END, free_left = CASE WHEN free_granted THEN free_left END
     WHERE store_id = p_store_id;
    PERFORM taki_internal.tell_store('sub_free', p_store_id,
      CASE WHEN sp.subscription_ended_at IS NOT NULL THEN 'turn_on'
           WHEN v_cap IS NOT NULL THEN v_cap
           WHEN EXISTS (SELECT 1 FROM taki_internal.app_purchases p WHERE p.store_id = p_store_id AND p.renews) THEN 'app_store'
           ELSE 'nothing' END, p_free => true, p_next_cap => sp.max_branches);
    RETURN 'freed';
  END IF;

  -- ④ باقةٌ سارية: ما أوقفه سقفٌ نزل (باقةٌ أصغر، أو انتهت الأوسعُ من اثنتين)، ثمّ تنبيهٌ واحدٌ قبل موعدها إن كان لانتهائها أثر.
  IF s.state IN ('paid', 'exempt') AND v_cap IS NOT NULL THEN
    PERFORM taki_internal.tell_store('sub_cap', p_store_id, v_cap, p_next_cap => sp.max_branches);
  END IF;
  IF s.state IN ('paid', 'exempt') THEN
    IF taki_internal.days_until(s.notice_at) <= taki_internal.warn_days() AND sp.last_expiry_warning_at IS DISTINCT FROM s.notice_at THEN
      UPDATE public.store_profiles SET last_expiry_warning_at = s.notice_at WHERE store_id = p_store_id;
      -- الأوسعُ من اثنتين ينتهي: يُقال كم يبقى من سقفه قبل أن يتوقّف شيء.
      IF s.notice_at = s.cap_falls_at THEN
        PERFORM taki_internal.tell_store('sub_warning', p_store_id, 'cap_left', s.notice_at, p_next_cap => GREATEST(
          CASE WHEN s.notice_at = s.paid_until THEN (SELECT max(p.max_branches) FROM taki_internal.app_purchases p WHERE p.store_id = p_store_id AND p.covers_until > now())
               ELSE sp.package_branches END, sp.custom_branches, 1));
        RETURN 'warned';
      END IF;
      -- شراءٌ يتجدّد في متجره يُبقي حقَّه أيّاً كان ما ينتهي معه: يُذكَّر بموعد تجديده ليوقفه إن شاء، ولا يُنبَّه إلى نهايةٍ لن تقع.
      IF s.app_renews THEN
        SELECT * INTO a FROM taki_internal.app_purchases p WHERE p.store_id = p_store_id AND p.renews AND NOT p.in_grace AND p.ends_at = s.notice_at LIMIT 1;
        PERFORM taki_internal.tell_store('sub_renewal', p_store_id, 'renews_store', s.notice_at, false, a.package_id, a.max_branches);
        RETURN 'warned';
      END IF;
      v_next := CASE
        WHEN taki_internal.renews_free(sp) AND s.paid_until = s.ends_at THEN NULL
        WHEN NOT v_req OR (sp.free_until IS NULL AND COALESCE(sp.free_left, taki_internal.free_days()) > 0)
             THEN CASE WHEN v_after < sp.max_branches THEN 'cap_soon' END
        WHEN taki_internal.needs_verification(p_store_id) THEN 'choose_verify'
        ELSE 'choose' END;
      IF v_next IS NULL THEN RETURN 'looked'; END IF;
      PERFORM taki_internal.tell_store('sub_warning', p_store_id, v_next, s.ends_at, false, p_next_cap => v_after);
      RETURN 'warned';
    END IF;
    RETURN CASE WHEN v_closed THEN 'closed' WHEN v_cut IS NOT NULL THEN 'capped' ELSE 'nothing' END;
  END IF;

  -- ⑤ تاكي مجّانيّةٌ للجميع: السقفُ وحده تغيّر.
  IF s.state = 'free_all' THEN
    IF v_cap = 'cap' THEN
      PERFORM taki_internal.tell_store('sub_cap', p_store_id, v_cap, p_next_cap => sp.max_branches);
    ELSIF v_cap IS NOT NULL THEN
      PERFORM taki_internal.tell_store('sub_free', p_store_id, v_cap, p_free => true, p_next_cap => sp.max_branches);
    END IF;
    RETURN CASE WHEN v_closed THEN 'closed' WHEN v_cut IS NOT NULL THEN 'capped' ELSE 'nothing' END;
  END IF;

  -- ⑥ لم تبدأ مدّتُه، أو وقفت لباقةٍ انتهت الآن.
  IF s.state = 'waiting' THEN
    IF EXISTS (SELECT 1 FROM taki_internal.startable_stores x WHERE x.store_id = p_store_id)
       AND taki_internal.start_one(p_store_id, v_cap) THEN
      RETURN 'started';
    END IF;
  END IF;
  -- مدّتُه تنتظر أو تجري، ونزل سقفُه: يُقال وحده.
  IF s.state IN ('waiting', 'free_period') AND v_cap IS NOT NULL THEN
    PERFORM taki_internal.tell_store('sub_cap', p_store_id, v_cap, p_next_cap => sp.max_branches);
  END IF;
  IF s.state = 'waiting' THEN RETURN CASE WHEN v_closed THEN 'closed' WHEN v_cut IS NOT NULL THEN 'capped' ELSE 'nothing' END; END IF;

  -- ⑦ مدّتُه تجري: تقف إن لم يعد يستطيع البيع (سُحب توثيقُه أو أُوقف حسابُه)، وإلّا فتنبيهٌ واحدٌ قبل نهايتها.
  IF s.state = 'free_period' THEN
    IF NOT EXISTS (SELECT 1 FROM taki_internal.startable_stores x WHERE x.store_id = p_store_id) AND NOT public.taki_store_grandfathered(p_store_id) THEN
      UPDATE public.store_profiles SET free_left = taki_internal.days_until(free_until), free_until = NULL, updated_at = now() WHERE store_id = p_store_id;
      RETURN 'held';
    END IF;
    IF taki_internal.days_until(s.notice_at) <= taki_internal.warn_days() AND sp.last_expiry_warning_at IS DISTINCT FROM s.notice_at THEN
      UPDATE public.store_profiles SET last_expiry_warning_at = s.notice_at WHERE store_id = p_store_id;
      PERFORM taki_internal.tell_store('sub_warning', p_store_id,
        CASE WHEN taki_internal.needs_verification(p_store_id) THEN 'choose_verify' ELSE 'choose' END, s.ends_at, true);
      RETURN 'warned';
    END IF;
    RETURN CASE WHEN v_cut IS NOT NULL THEN 'capped' ELSE 'nothing' END;
  END IF;

  -- ⑧ انتهى حقُّه. الظهورُ وحده يتوقّف: لا يُحذف عرضٌ ولا طلب، والحجوزاتُ القائمة تكتمل.
  -- 🪤 بلا `subscription_frozen`: زيادةُ المواقع تُعيد نشرَ ما يحمله، والإعادةُ هنا بيد التاجر عرضاً عرضاً.
  UPDATE public.deals SET status = 'paused' WHERE store_id = p_store_id AND status = 'active';
  -- وما أوقفه السقفُ من قبلُ تسقط علامتُه: لا يعود عرضٌ وحده بعد الدفع ويبقى غيرُه موقوفاً.
  UPDATE public.deals SET subscription_frozen = false WHERE store_id = p_store_id AND subscription_frozen;
  IF sp.subscription_ended_at IS NOT NULL THEN RETURN 'paused'; END IF;
  -- وبانراتُه تُخفى، ولا يُعيدها إلّا مفتاحُ البانر في لوحة المدير.
  UPDATE public.banners SET is_active = false, frozen_reason = 'subscription_expired' WHERE store_id = p_store_id AND is_active;
  -- آخرُ ما كان له: اشتراكٌ أم مدّةٌ مجّانيّة؟ والشراءُ الذي رُدّ مبلغُه انتهى يومَ رُدّ لا في موعده.
  SELECT max(LEAST(i.expires_at, CASE WHEN i.status = 'revoked' THEN i.last_event_at END, now())) INTO v_end
    FROM public.store_iap_subscriptions i WHERE i.store_id = p_store_id;
  v_free := GREATEST(v_end, sp.subscription_expires_at) IS NULL
         OR COALESCE(sp.free_until >= GREATEST(v_end, sp.subscription_expires_at), false);
  v_end  := LEAST(GREATEST(v_end, sp.subscription_expires_at, sp.free_until), now());
  UPDATE public.store_profiles SET subscription_ended_at = v_end, updated_at = now() WHERE store_id = p_store_id;
  PERFORM taki_internal.tell_old_apps(p_store_id);
  PERFORM taki_internal.tell_store('sub_expired', p_store_id,
    CASE WHEN taki_internal.needs_verification(p_store_id) THEN 'verify_then' ELSE 'choose_then' END, v_end, v_free);
  RETURN 'ended';
END
$function$;

-- مَن يُنظر فيه الآن؟ الأسبقُ موعدُه أوّلاً، ومتجرُ الإدارة والحسابُ المحذوف خارجها.
CREATE OR REPLACE VIEW taki_internal.subscription_due AS
WITH k AS MATERIALIZED (
  SELECT taki_internal.subscription_required() AS required,
         taki_internal.day_end(now() + make_interval(days => taki_internal.warn_days())) AS soon)
SELECT q.store_id
  FROM (
    -- باقةٌ منّا اقترب موعدُها أو فات
    SELECT sp.store_id
      FROM k JOIN public.store_profiles sp ON sp.subscription_plan <> 'free' AND sp.subscription_expires_at <= k.soon
      JOIN taki_internal.store_subscription s ON s.store_id = sp.store_id
     WHERE sp.subscription_expires_at <= now() OR (s.notice_at <= k.soon AND sp.last_expiry_warning_at IS DISTINCT FROM s.notice_at)
        OR (sp.subscription_expires_at <= now() + interval '12 hours' AND taki_internal.renews_free(sp))
    UNION ALL
    -- مشترىً من متجر أبل أو جوجل
    SELECT a.store_id
      FROM k JOIN taki_internal.app_purchases a ON a.ends_at <= k.soon
      JOIN taki_internal.store_subscription s ON s.store_id = a.store_id
      JOIN public.store_profiles sp ON sp.store_id = a.store_id
     WHERE a.covers_until <= now() OR (s.notice_at <= k.soon AND sp.last_expiry_warning_at IS DISTINCT FROM s.notice_at)
    UNION ALL
    -- مدّةٌ مجّانيّةٌ اقتربت نهايتُها أو انتهت
    SELECT sp.store_id
      FROM k JOIN public.store_profiles sp ON k.required AND sp.free_until <= k.soon AND sp.subscription_ended_at IS NULL
      JOIN taki_internal.store_subscription s ON s.store_id = sp.store_id
     WHERE s.state = 'ended' OR (s.state = 'free_period' AND sp.last_expiry_warning_at IS DISTINCT FROM s.notice_at)
    UNION ALL
    -- صارت تاكي مجّانيّةً للجميع ولم يُقل له
    SELECT sp.store_id FROM k JOIN public.store_profiles sp ON NOT k.required AND (sp.free_notice_due OR sp.subscription_ended_at IS NOT NULL)
    UNION ALL
    -- عرضٌ ظهر بعد الانتهاء
    SELECT sp.store_id FROM k JOIN public.store_profiles sp ON k.required AND sp.subscription_ended_at IS NOT NULL
     WHERE EXISTS (SELECT 1 FROM public.deals d WHERE d.store_id = sp.store_id AND d.status = 'active')
       AND EXISTS (SELECT 1 FROM taki_internal.store_subscription s WHERE s.store_id = sp.store_id AND s.state = 'ended')
    UNION ALL
    -- نزل سقفُه المستحقّ ولم يُطبَّق بعد
    SELECT sp.store_id FROM public.store_profiles sp WHERE sp.cap_due
    UNION ALL
    -- انتهت باقتُه ولم يبقَ له يومٌ مجّانيّ محفوظ
    SELECT sp.store_id FROM k JOIN public.store_profiles sp ON k.required AND sp.free_until IS NULL AND sp.free_left = 0 AND sp.subscription_plan = 'free' AND sp.subscription_ended_at IS NULL
     WHERE NOT EXISTS (SELECT 1 FROM taki_internal.app_purchases a WHERE a.store_id = sp.store_id AND a.covers_until > now())
    UNION ALL
    -- يستطيع البيع ولم تبدأ مدّتُه
    SELECT sp.store_id FROM k JOIN public.store_profiles sp ON k.required AND sp.free_until IS NULL AND sp.subscription_plan = 'free' AND COALESCE(sp.free_left, 1) > 0
      JOIN taki_internal.startable_stores x ON x.store_id = sp.store_id
     WHERE NOT EXISTS (SELECT 1 FROM taki_internal.app_purchases a WHERE a.store_id = sp.store_id AND a.covers_until > now())
    UNION ALL
    -- مدّتُه تجري وهو لا يستطيع البيع
    SELECT sp.store_id FROM k JOIN public.store_profiles sp ON k.required AND sp.free_until > now()
     WHERE NOT EXISTS (SELECT 1 FROM taki_internal.startable_stores x WHERE x.store_id = sp.store_id)
       AND NOT public.taki_store_grandfathered(sp.store_id)) q
  JOIN public.users u ON u.id = q.store_id AND u.user_type <> 'admin' AND u.deleted_at IS NULL;

-- دفعةٌ واحدة: تُناديها المهمّةُ كلَّ دورة، وزرّا الإدارة لحظةَ الضغط فلا ينتظر أوّلُ المتاجر.
-- كلُّ متجرٍ في معاملةٍ فرعيّة: متجرٌ واحدٌ يتعذّر لا يؤخّر غيرَه.
CREATE OR REPLACE FUNCTION taki_internal.run_due(p_limit integer)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_t0     timestamptz := clock_timestamp();
  v_done   jsonb := '{}';
  v_did    text;
  v_failed integer := 0;
  v_why    text;
  r        record;
BEGIN
  PERFORM set_config('lock_timeout', '500ms', true);   -- إن تعارضت مع حفظ تاجرٍ تنحّت هي لا هو
  FOR r IN SELECT d.store_id FROM taki_internal.subscription_due d LIMIT p_limit LOOP
    EXIT WHEN clock_timestamp() > v_t0 + interval '3 seconds';   -- لا تُمسك صفوفُ المتاجر إلّا ثوانيَ، والباقي في الدورة التالية
    BEGIN
      v_did := taki_internal.subscription_tick(r.store_id);
    EXCEPTION
    WHEN deadlock_detected OR lock_not_available OR serialization_failure THEN
      v_did := 'busy';   -- صاحبُه يكتب فيه الآن: دورُه في الدورة التالية، وليس عطلاً يُبلَّغ
    WHEN OTHERS THEN
      v_did := 'failed'; v_failed := v_failed + 1; v_why := COALESCE(v_why, SQLSTATE);
      RAISE WARNING 'taki_internal.run_due: تعذّر متجر (%)', SQLSTATE;
    END;
    v_done := v_done || jsonb_build_object(v_did, COALESCE((v_done->>v_did)::int, 0) + 1);
  END LOOP;
  RETURN jsonb_build_object('started', 0, 'failed', v_failed, 'why', v_why) || v_done;
END
$function$;

-- ═══ سقوفُ المواقع تتبع الباقات ═══
-- ما يحفظه المديرُ في الباقات يصل كلَّ من يتبعها: دفعةٌ مع ضغطة الحفظ، والمهمّةُ تُكمل — فلا تُقفل ضغطةٌ واحدةٌ آلافَ المتاجر.
CREATE OR REPLACE FUNCTION taki_internal.sync_caps(p_limit integer)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_default integer := taki_internal.default_location_cap();
  v_own     integer := 0;
  v_app     integer := 0;
  v_rest    integer := 0;
BEGIN
  PERFORM set_config('taki.sub_notice', 'off', true);
  -- مشترىً سارٍ من متجر أبل أو جوجل. (وهو أوّلاً، وبلا انتظار: إشعارُ الشراء يقفل المشترى ثمّ المتجر.)
  WITH pkgs AS MATERIALIZED (
    SELECT (e->>'id')::int AS pid, GREATEST(1, (e->>'max')::int) AS pmax
      FROM jsonb_array_elements((SELECT value FROM public.platform_settings WHERE key = 'location_packages')) e
     WHERE NULLIF(e->>'id', '') IS NOT NULL AND NULLIF(e->>'max', '') IS NOT NULL
  ), t AS MATERIALIZED (
    SELECT i.id, p.pmax
      FROM pkgs p JOIN taki_internal.app_purchases a ON a.package_id = p.pid JOIN public.store_iap_subscriptions i ON i.id = a.id
     WHERE a.covers_until > now() AND i.max_branches IS DISTINCT FROM p.pmax
     LIMIT p_limit FOR UPDATE OF i SKIP LOCKED
  )
  UPDATE public.store_iap_subscriptions i SET max_branches = t.pmax, updated_at = now() FROM t WHERE i.id = t.id;
  GET DIAGNOSTICS v_app = ROW_COUNT;

  -- وباقةٌ منّا سارية: عددُ مواقعها الآن. ومشغّلُ الجدول يُسوّي سقفَ المتجر.
  WITH pkgs AS MATERIALIZED (
    SELECT (e->>'id')::int AS pid, GREATEST(1, (e->>'max')::int) AS pmax
      FROM jsonb_array_elements((SELECT value FROM public.platform_settings WHERE key = 'location_packages')) e
     WHERE NULLIF(e->>'id', '') IS NOT NULL AND NULLIF(e->>'max', '') IS NOT NULL
  ), t AS MATERIALIZED (
    SELECT sp.store_id, p.pmax
      FROM pkgs p JOIN public.store_profiles sp ON sp.subscription_package_id = p.pid
     WHERE sp.subscription_plan <> 'free' AND sp.package_branches IS DISTINCT FROM p.pmax
       AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = sp.store_id AND u.user_type = 'admin')
     LIMIT GREATEST(p_limit - v_app, 0) FOR UPDATE OF sp SKIP LOCKED
  )
  UPDATE public.store_profiles sp SET package_branches = t.pmax, updated_at = now() FROM t WHERE sp.store_id = t.store_id;
  GET DIAGNOSTICS v_own = ROW_COUNT;

  -- ومن لا باقةَ سارية له ولا سقفَ خاصّاً: سقفُ الباقة الافتراضيّة.
  WITH t AS MATERIALIZED (
    -- الخفضُ لمن له عروضٌ ظاهرة تُطبّقه المهمّةُ وتقول له ما توقّف، ولغيره يُكتب هنا.
    SELECT sp.store_id, sp.max_branches > v_default AND EXISTS (SELECT 1 FROM public.deals d WHERE d.store_id = sp.store_id AND d.status = 'active') AS later
      FROM public.store_profiles sp
     WHERE sp.subscription_plan = 'free' AND sp.custom_branches IS NULL AND NOT sp.cap_due AND sp.max_branches IS DISTINCT FROM v_default
       AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = sp.store_id AND u.user_type <> 'admin')
       AND NOT EXISTS (SELECT 1 FROM taki_internal.app_purchases a WHERE a.store_id = sp.store_id AND a.covers_until > now())
     LIMIT GREATEST(p_limit - v_own - v_app, 0) FOR UPDATE OF sp SKIP LOCKED
  )
  UPDATE public.store_profiles sp
     SET max_branches = CASE WHEN t.later THEN sp.max_branches ELSE v_default END, cap_due = COALESCE(t.later, false), updated_at = now()
    FROM t WHERE sp.store_id = t.store_id;
  GET DIAGNOSTICS v_rest = ROW_COUNT;

  RETURN jsonb_build_object('updated', v_own + v_app + v_rest, 'default_updated', v_rest, 'default_cap', v_default, 'more', v_own + v_app + v_rest >= p_limit OR EXISTS (SELECT 1 FROM public.store_profiles WHERE cap_due));
END
$function$;
-- ═══ ④ شاشةُ الإدارة وصفحةُ التاجر ═══

-- حالةُ اشتراكي — لصاحب المتجر وحده.
CREATE OR REPLACE FUNCTION public.my_subscription()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_uid text := (SELECT auth.uid())::text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_uid AND u.user_type IN ('seller', 'admin') AND u.deleted_at IS NULL) THEN
    RETURN NULL;
  END IF;
  RETURN taki_internal.subscription_state(v_uid);
END $function$;

-- حالةُ اشتراك متجرٍ كما تراها الإدارة.
CREATE OR REPLACE FUNCTION public.admin_store_subscription(p_store_id text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE sp public.store_profiles; v_money boolean;
BEGIN
  IF NOT (SELECT public.taki_admin_perm('tab_sellers')) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501'; END IF;
  v_money := (SELECT public.taki_admin_perm('action_view_finance'));
  SELECT * INTO sp FROM public.store_profiles WHERE store_id = p_store_id;
  RETURN taki_internal.subscription_state(p_store_id) || CASE WHEN v_money THEN '{}'::jsonb ELSE '{"amount": null}'::jsonb END
      || jsonb_build_object('package_id', sp.subscription_package_id, 'notes', sp.admin_notes,
                            -- السعرُ المتّفق عليه عن ثلاثين يوماً ونسبتُه: لمن تُعرض له المبالغُ وحده.
                            'monthly_amount', CASE WHEN v_money THEN round(sp.subscription_amount * 30.0 / GREATEST(COALESCE(sp.package_days, 30), 1), 2) END,
                            'discount',       CASE WHEN v_money THEN COALESCE(sp.discount_percentage, 0) END,
                            -- سقفُ مواقعَ خاصٌّ وضعته الإدارة، ومدّةٌ مجّانيّةٌ منحتها له بعينه.
                            'custom_locations', sp.custom_branches, 'free_granted', COALESCE(sp.free_granted, false));
END $function$;

-- نظامُ الاشتراك الآن: مجّانيٌّ للجميع أم يلزم، والمدّة، وأين المتاجر منه.
CREATE OR REPLACE FUNCTION public.admin_subscription_mode()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v jsonb;
BEGIN
  IF NOT (SELECT public.taki_admin_perm('tab_sellers')) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object(
           'stores',      count(*),
           'exempt',      count(*) FILTER (WHERE s.state = 'exempt'),
           'paid',        count(*) FILTER (WHERE s.state = 'paid'),
           'free_period', count(*) FILTER (WHERE s.state = 'free_period'),
           'ended',       count(*) FILTER (WHERE s.state = 'ended'),
           'unverified',  count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM public.store_verifications v WHERE v.store_id = u.id AND v.status = 'approved'
                                                                AND (v.doc_expiry IS NULL OR v.doc_expiry >= current_date))),
           'to_start',    count(*) FILTER (WHERE a.store_id IS NOT NULL AND COALESCE(s.state, 'waiting') = 'waiting'),
           'next_end',    min(s.ends_at) FILTER (WHERE s.state IN ('paid', 'free_period')))
    INTO v
    FROM public.users u
    LEFT JOIN taki_internal.store_subscription s ON s.store_id = u.id
    LEFT JOIN taki_internal.startable_stores a ON a.store_id = u.id
   WHERE u.deleted_at IS NULL AND (u.user_type = 'seller' OR (u.user_type <> 'admin' AND s.store_id IS NOT NULL AND s.state NOT IN ('waiting', 'free_all')));
  RETURN v || jsonb_build_object(
    'required',  taki_internal.subscription_required(),
    'free_days', taki_internal.free_days(),
    'can_edit',  (SELECT public.is_super_admin()),
    -- مشتركون عبر أبل وجوجل: خصمُهم هناك، ولا يوقفه إلّا صاحبُه من متجره.
    'app_store', (SELECT count(DISTINCT a.store_id) FROM taki_internal.app_purchases a JOIN public.users u ON u.id = a.store_id AND u.deleted_at IS NULL
                    WHERE a.renews AND a.covers_until > now()));
END $function$;

-- كم يوماً مجّانيّاً لكلّ تاجرٍ جديد. مدّةُ من بدأت مدّتُه لا تتغيّر.
CREATE OR REPLACE FUNCTION public.admin_subscription_days(p_days integer)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_admin text := (SELECT auth.uid())::text; v_old integer := taki_internal.free_days();
BEGIN
  IF NOT (SELECT public.is_super_admin()) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_days IS NULL OR p_days NOT BETWEEN 1 AND 365 THEN RETURN jsonb_build_object('success', false, 'error', 'bad_days'); END IF;
  INSERT INTO public.platform_settings (key, value, updated_by, updated_at) VALUES ('trial_days', to_jsonb(p_days), v_admin, now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now();
  INSERT INTO public.activity_log (user_id, user_type, action, entity_type, entity_id, metadata)
  VALUES (v_admin, 'admin', 'admin_subscription_days', 'platform', 'subscription', jsonb_build_object('days', p_days, 'before', v_old));
  RETURN jsonb_build_object('success', true, 'free_days', p_days);
END $function$;

-- بدءُ الاشتراك: كلُّ متجرٍ يأخذ المدّةَ المجّانيّة كاملةً، تبدأ حين يستطيع البيع، وبعدها يلزمه أن يختار باقة.
-- ومن أوقفنا ظهورَ عروضه من قبلُ تبقى لحظةُ انتهائه مسجَّلةً حتى تبدأ مدّتُه، فتقول له رسالةُ البدء كيف يُعيدها.
CREATE OR REPLACE FUNCTION public.admin_subscription_start(p_days integer)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_admin text := (SELECT auth.uid())::text;
  v_res   jsonb := '{}';
BEGIN
  IF NOT (SELECT public.is_super_admin()) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_days IS NULL OR p_days NOT BETWEEN 1 AND 365 THEN RETURN jsonb_build_object('success', false, 'error', 'bad_days'); END IF;
  -- القفلُ قبل السؤال: ضغطتان معاً، أو ضغطةٌ أثناء المهمّة.
  IF NOT pg_try_advisory_xact_lock(hashtext('taki_subscription')) THEN RETURN jsonb_build_object('success', false, 'error', 'busy'); END IF;
  IF taki_internal.subscription_required() THEN RETURN jsonb_build_object('success', false, 'error', 'already_started'); END IF;
  PERFORM public.admin_subscription_days(p_days);
  -- الجميعُ يبدأ من جديدٍ برقم المنصّة. ومن منحته الإدارةُ بعينه أطولَ منه يبقى له ما مُنح.
  UPDATE public.store_profiles
     SET free_left = CASE WHEN free_granted THEN GREATEST(p_days, COALESCE(taki_internal.days_until(free_until), free_left, 0)) END,
         free_until = NULL, free_notice_due = false, updated_at = now()
   WHERE free_until IS NOT NULL OR free_left IS NOT NULL OR free_notice_due;
  INSERT INTO public.platform_settings (key, value, updated_by, updated_at) VALUES ('payment_gateway_enabled', 'true', v_admin, now())
  ON CONFLICT (key) DO UPDATE SET value = 'true', updated_by = EXCLUDED.updated_by, updated_at = now();
  -- دفعةٌ أولى الآن، وما بقي تُكمله المهمّة. وليلاً تبدأ كلُّها صباحاً: لا تصل أحداً رسالةٌ وهو نائم.
  IF taki_internal.is_daytime(now()) THEN v_res := taki_internal.run_due(500); END IF;
  INSERT INTO public.activity_log (user_id, user_type, action, entity_type, entity_id, metadata)
  VALUES (v_admin, 'admin', 'admin_subscription_start', 'platform', 'subscription', v_res || jsonb_build_object('days', p_days));
  RETURN v_res || jsonb_build_object('success', true, 'mode', public.admin_subscription_mode());
END $function$;

-- مجّانيٌّ للجميع: لا يلزم اشتراكٌ أحداً. ومن كانت له مدّةٌ تجري أو انتهت أو نُبّه إلى موعدٍ تصله رسالةٌ بما تغيّر عليه.
CREATE OR REPLACE FUNCTION public.admin_subscription_free()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_admin text := (SELECT auth.uid())::text;
  v_res   jsonb := '{}';
BEGIN
  IF NOT (SELECT public.is_super_admin()) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF NOT pg_try_advisory_xact_lock(hashtext('taki_subscription')) THEN RETURN jsonb_build_object('success', false, 'error', 'busy'); END IF;
  IF NOT taki_internal.subscription_required() THEN RETURN jsonb_build_object('success', false, 'error', 'already_free'); END IF;
  UPDATE public.store_profiles sp
     SET free_notice_due = NOT (sp.subscription_plan <> 'free' AND sp.subscription_expires_at IS NULL),   -- والمعفى لا يتغيّر عليه شيءٌ يُقال
         free_until = CASE WHEN free_granted THEN free_until END, free_left = CASE WHEN free_granted THEN free_left END, updated_at = now()
   WHERE sp.free_until IS NOT NULL OR sp.free_left IS NOT NULL OR sp.subscription_ended_at IS NOT NULL OR sp.last_expiry_warning_at >= now()
      OR EXISTS (SELECT 1 FROM taki_internal.app_purchases a WHERE a.store_id = sp.store_id AND a.renews AND a.covers_until > now());
  UPDATE public.platform_settings SET value = 'false', updated_by = v_admin, updated_at = now() WHERE key = 'payment_gateway_enabled';
  IF taki_internal.is_daytime(now()) THEN v_res := taki_internal.run_due(500); END IF;
  INSERT INTO public.activity_log (user_id, user_type, action, entity_type, entity_id, metadata)
  VALUES (v_admin, 'admin', 'admin_subscription_free', 'platform', 'subscription', v_res);
  RETURN v_res || jsonb_build_object('success', true, 'mode', public.admin_subscription_mode());
END $function$;

-- دالّةُ إدارةٍ خارج خريطة الصلاحيات مفتوحةٌ لكلّ مشرفٍ فرعيّ، وفي هذه جوّالاتُ تجّارٍ ومبالغُ. ما غاب منها عن الخريطة يُضاف، وما فيها لا يُمسّ.
INSERT INTO public.admin_rpc_permissions (rpc_name, required_perm)
SELECT x.fn, x.perm
  FROM (VALUES ('admin_apply_subscription', 'action_manage_users'), ('admin_revenue_forecast', 'tab_analytics'), ('admin_churned_subscribers', 'tab_analytics'),
               ('admin_subscription_timeline', 'tab_analytics'), ('admin_subscription_growth', 'tab_analytics'), ('admin_subscription_lifecycle', 'tab_analytics'),
               ('admin_ai_analyst', 'tab_analytics')) x(fn, perm)
 WHERE NOT EXISTS (SELECT 1 FROM public.admin_rpc_permissions r WHERE r.rpc_name = x.fn);

-- ═══ ⑤ الدوالُّ القائمة ═══
CREATE OR REPLACE FUNCTION public.ensure_active_subscription(p_merchant_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- نعم للجميع ما دامت تاكي مجّانيّة، وللإدارة دائماً، ولكلّ متجرٍ لم ينتهِ حقُّه: حالةٌ واحدةٌ تمنع النشر.
  SELECT NOT taki_internal.subscription_required()
      OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_merchant_id AND u.user_type = 'admin')
      OR (p_merchant_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM taki_internal.store_subscription s
                           WHERE s.store_id = p_merchant_id AND s.state = 'ended'))
$function$;

CREATE OR REPLACE FUNCTION public.bot_payments_enabled()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT taki_internal.subscription_required()
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_seller_trial()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF NEW.user_type IS DISTINCT FROM 'seller' THEN
        RETURN NEW;
    END IF;
    -- صفُّ المتجر الجديد: بلا باقةٍ وبلا مدّة. المدّةُ المجّانيّة تبدؤها المهمّةُ الساعيّة يوم يستطيع البيع.
    -- صفٌّ قائمٌ لا يُمسّ: تغييرُ نوع الحساب لا يُعيد لأحدٍ مدّةً ولا يمحو باقة.
    INSERT INTO public.store_profiles (store_id, subscription_plan, subscription_amount, max_branches)
    VALUES (NEW.id, 'free', 0, taki_internal.default_location_cap())
    ON CONFLICT (store_id) DO NOTHING;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_deal_publish()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    -- الاشتراكُ يحرس ظهورَ العرض وحده: الإيقافُ والحذفُ والتعديلُ والمسودّةُ مسموحةٌ دائماً.
    IF NEW.status IS DISTINCT FROM 'active' THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        IF OLD.status = 'active' THEN
            RETURN NEW;
        END IF;
    -- 🪤 الموقعُ يحفظ العرضَ القائم بـupsert، فيمرّ تعديلُه من هنا «إدراجاً» قبل أن يُعرف أنه قائم.
    ELSIF EXISTS (SELECT 1 FROM public.deals d
                   WHERE d.id = NEW.id AND d.store_id = NEW.store_id AND d.status = 'active') THEN
        RETURN NEW;
    END IF;
    IF public.ensure_active_subscription(NEW.store_id) THEN
        -- لا نشرَ بلا مدّةٍ تجري: من لم تبدأ مدّتُه تبدأ بأوّل عرضٍ ينشره. وتعذّرُها لا يمنع نشراً — تُعيدها المهمّة.
        BEGIN
            PERFORM taki_internal.start_one(NEW.store_id);
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'guard_deal_publish: تعذّر بدءُ المدّة (%)', SQLSTATE;
        END;
        RETURN NEW;
    END IF;
    IF EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid()::text AND u.user_type = 'admin') THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'SUBSCRIPTION_REQUIRED: Merchant subscription is not active. Renew to publish new deals.'
        USING ERRCODE = 'P0001';
END;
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
    IF NEW.hold_pickup_hours IS NOT NULL
       AND (NEW.hold_pickup_hours < public.taki_booking_hold_min() OR NEW.hold_pickup_hours > public.taki_booking_hold_max()) THEN
      RAISE EXCEPTION 'forbidden: pickup hold outside the allowed range'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.hold_delivery_hours IS NOT NULL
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

CREATE OR REPLACE FUNCTION public.taki_email_wrap(p_title text, p_body_html text, p_lang text DEFAULT 'ar'::text, p_path text DEFAULT ''::text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- العنوانُ نصٌّ (فيه اسمُ منتجٍ أو متجر) ويُكتب نصّاً هنا؛ والجسمُ HTML يبنيه المنادي.
SELECT '<!DOCTYPE html><html dir="' || k.dir || '" lang="' || k.lang || '"><head><meta charset="utf-8"></head>'
    || '<body style="margin:0;padding:0;background:#f4f7f6;font-family:-apple-system,''Segoe UI'',Tahoma,Arial,sans-serif;">'
    || '<div style="max-width:600px;margin:0 auto;padding:24px 16px;">'
    || '<div style="background:linear-gradient(135deg,#10b981,#0d9488);border-radius:16px 16px 0 0;padding:22px 24px;text-align:center;">'
    || '<div style="font-size:26px;font-weight:900;color:#ffffff;letter-spacing:1px;">TAKI — تاكي</div>'
    || '<div style="font-size:12px;color:#d1fae5;margin-top:4px;">' || CASE WHEN k.en THEN 'Offers worth booking' ELSE 'منصّة حجز العروض في السعودية' END || '</div></div>'
    || '<div style="background:#ffffff;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 16px 16px;padding:26px 24px;">'
    || '<h1 style="font-size:19px;margin:0 0 14px;color:#111827;text-align:' || k.side || ';">' || taki_internal.html_text(p_title) || '</h1>'
    || '<div style="font-size:14px;line-height:2;color:#374151;text-align:' || k.side || ';">' || COALESCE(p_body_html,'') || '</div>'
    || '<div style="margin-top:22px;text-align:center;">'
    || '<a href="https://www.takisa.net' || CASE WHEN p_path ~ '^/[a-z0-9/_-]*([?][a-z]+=[a-z0-9_-]+)?$' THEN p_path ELSE '' END || '" style="display:inline-block;background:#10b981;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 28px;border-radius:12px;">' || CASE WHEN k.en THEN 'Open TAKI' ELSE 'فتح تاكي' END || '</a></div></div>'
    || '<div style="text-align:center;font-size:11px;color:#9ca3af;padding:14px 6px;">' || CASE WHEN k.en THEN 'You received this because you have a TAKI account.' ELSE 'وصلتك هذه الرسالة لأن لك حساباً في تاكي.' END || '</div>'
    || '</div></body></html>'
  FROM (SELECT p_lang = 'en' AS en, CASE WHEN p_lang = 'en' THEN 'ltr' ELSE 'rtl' END AS dir,
               CASE WHEN p_lang = 'en' THEN 'en' ELSE 'ar' END AS lang,
               CASE WHEN p_lang = 'en' THEN 'left' ELSE 'right' END AS side) k;
$function$;

CREATE OR REPLACE FUNCTION public.taki_msg_defaults()
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
SELECT jsonb_build_object(
 'sub_started', jsonb_build_object(
    'enabled', true,
    'channels', jsonb_build_object('inapp', true, 'email', false),
    'title_ar', '🎁 بدأت فترتك المجانية',
    'title_en', '🎁 Your free period has started',
    'body_ar',  'أهلاً {store}! استخدام تاكي مجاني لك حتى {expires}، وبعدها يلزم الاشتراك لتبقى عروضك ظاهرة. {next}',
    'body_en',  'Hi {store}! TAKI is free for you until {expires}. After that, a subscription is needed to keep your deals visible. {next}'),
 'sub_new', jsonb_build_object(
    'enabled', true,
    'channels', jsonb_build_object('inapp', true, 'email', true),
    'email_invoice', true,
    'title_ar', '🎉 تم تفعيل اشتراكك',
    'title_en', '🎉 Subscription activated',
    'body_ar',  'أهلاً {store}! تم تفعيل اشتراكك ({plan}) بمبلغ {price} ر.س حتى {expires}. {next} تجد فاتورتك في صفحة الاشتراك ← «🧾 فواتيري». شكراً لثقتك في تاكي.',
    'body_en',  'Hi {store}! Your subscription ({plan}) of SAR {price} is active until {expires}. {next} Your invoice is on the subscription page → "My invoices". Thank you for choosing TAKI.'),
 'sub_granted', jsonb_build_object(
    'enabled', true,
    'channels', jsonb_build_object('inapp', true, 'email', false),
    'title_ar', '✅ اشتراكك فعّال',
    'title_en', '✅ Your subscription is active',
    'body_ar',  'أهلاً {store}! اشتراكك ({plan}) فعّال حتى {expires}. {next} شكراً لثقتك في تاكي.',
    'body_en',  'Hi {store}! Your subscription ({plan}) is active until {expires}. {next} Thank you for choosing TAKI.'),
 'sub_warning', jsonb_build_object(
    'enabled', true,
    'days_before', 3,
    'channels', jsonb_build_object('inapp', true, 'email', false),
    'title_ar', '⏳ اقترب موعد انتهاء {what}',
    'title_en', '⏳ {what} ends soon',
    'body_ar',  'موعد انتهاء {what}: {expires} ({when}). {next}',
    'body_en',  '{what} ends on {expires} ({when}). {next}'),
 'sub_renewal', jsonb_build_object(
    'enabled', true,
    'channels', jsonb_build_object('inapp', true, 'email', false),
    'title_ar', '🔁 موعد تجديد اشتراكك يقترب',
    'title_en', '🔁 Your subscription renewal date is near',
    'body_ar',  'موعد تجديد اشتراكك: {expires} ({when}). يتجدد تلقائياً، إلا إن كنت أوقفت تجديده فينتهي في ذلك اليوم. {next}',
    'body_en',  'Your subscription is due to renew on {expires} ({when}). It renews automatically, unless you have already turned renewal off, in which case it ends that day. {next}'),
 'sub_renewed', jsonb_build_object(
    'enabled', true,
    'channels', jsonb_build_object('inapp', true, 'email', false),
    'title_ar', '🔄 تم تجديد اشتراكك تلقائياً',
    'title_en', '🔄 Your subscription auto-renewed',
    'body_ar',  'تجدّد اشتراكك ({plan}) تلقائياً حتى {expires}. {next}',
    'body_en',  'Your subscription ({plan}) renewed automatically until {expires}. {next}'),
 'sub_payment', jsonb_build_object(
    'enabled', true,
    'channels', jsonb_build_object('inapp', true, 'email', true),
    'title_ar', '⚠️ تعذّر تجديد اشتراكك',
    'title_en', '⚠️ Your renewal payment did not go through',
    'body_ar',  'لم يتمكن متجر التطبيقات من تحصيل قيمة تجديد اشتراكك ({plan}). حدّث وسيلة الدفع من صفحة الاشتراكات في إعدادات جوالك حتى لا ينتهي اشتراكك في {expires}.',
    'body_en',  'The app store could not collect the renewal of your subscription ({plan}). Update your payment method on the subscriptions page in your phone settings so that it does not end on {expires}.'),
 'sub_cap', jsonb_build_object(
    'enabled', true,
    'channels', jsonb_build_object('inapp', true, 'email', false),
    'title_ar', '📍 تغيّر سقف مواقعك',
    'title_en', '📍 Your location limit has changed',
    'body_ar',  '{next}',
    'body_en',  '{next}'),
 'sub_expired', jsonb_build_object(
    'enabled', true,
    'channels', jsonb_build_object('inapp', true, 'email', false),
    'title_ar', '🔴 انتهاء {what}',
    'title_en', '🔴 {what} has ended',
    'body_ar',  'أُوقف ظهور عروضك ولم يُحذف منها شيء. {next}',
    'body_en',  'Your deals are no longer visible; nothing was deleted. {next}'),
 'sub_free', jsonb_build_object(
    'enabled', true,
    'channels', jsonb_build_object('inapp', true, 'email', false),
    'title_ar', '🎉 تاكي مجاني لك الآن',
    'title_en', '🎉 TAKI is free for you now',
    'body_ar',  'أهلاً {store}! لا يلزمك اشتراك الآن. {next}',
    'body_en',  'Hi {store}! No subscription is needed now. {next}'),
 'sub_cancelled', jsonb_build_object(
    'enabled', true,
    'channels', jsonb_build_object('inapp', true, 'email', false),
    'title_ar', '👋 تم إلغاء التجديد التلقائي',
    'title_en', '👋 Auto-renew cancelled',
    'body_ar',  'تم إلغاء التجديد التلقائي لاشتراكك بناءً على طلبك. يبقى اشتراكك فعالاً حتى {expires} ولن يُجدَّد تلقائياً.',
    'body_en',  'Auto-renew was cancelled as requested. Your subscription stays active until {expires} and will not renew automatically.'),
 'booking_reminder', jsonb_build_object(
    'enabled', true,
    'minutes_before', 15,
    'channels', jsonb_build_object('inapp', true, 'email', false),
    'title_ar', '⏰ باقٍ {minutes_text} على حجزك',
    'title_en', '⏰ {minutes_text} left on your booking',
    'body_ar',  'باقٍ {minutes_text} على انتهاء حجز {item}. {next}',
    'body_en',  '{minutes_text} left before your booking for {item} ends. {next}')
);
$function$;

CREATE OR REPLACE FUNCTION public.warn_expiring_bookings()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_now bigint := (EXTRACT(EPOCH FROM NOW())*1000)::bigint;
  v_count int := 0; r record; v_item text; v_left int;
  s jsonb; v_min int;
BEGIN
  s := public.taki_msg_setting('booking_reminder');
  IF NOT COALESCE((s->>'enabled')::boolean, true) THEN RETURN 0; END IF;
  v_min := LEAST(GREATEST(COALESCE((s->>'minutes_before')::int, 15), 5), 240);
  FOR r IN SELECT b.* FROM public.bookings b
           WHERE b.status IN ('pending','acknowledged')
             AND COALESCE(b.expiry_warned,false) = false
             AND b.expiry_time > v_now
             AND b.expiry_time <= v_now + (v_min::bigint * 60000)   -- bigint: no int32 overflow
             AND b.paid_at IS NULL
             AND NOT public.taki_autocancel_blocked(b.barcode, b.booked_at, b.expiry_time, b.paid_at IS NOT NULL)
  LOOP
    SELECT NULLIF(btrim(item_name), '') INTO v_item FROM public.deals WHERE id = r.deal_id;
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
  END LOOP;
  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.taki_store_profiles_subscription_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_longer boolean := TG_OP = 'INSERT';
  v_was    boolean := false;
  v_event  text;
BEGIN
  -- من يكتب التغييرَ ويُرسل رسالتَه بنفسه (المهمّةُ · شاشةُ الإدارة · تعويضُ العطل) يُسكت هذه، فلا تصل رسالتان.
  IF NEW.subscription_plan IS DISTINCT FROM 'premium' OR current_setting('taki.sub_notice', true) = 'off' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    v_was    := OLD.subscription_ended_at IS NOT NULL;
    v_longer := OLD.subscription_plan IS DISTINCT FROM 'premium' OR OLD.subscription_package_id IS DISTINCT FROM NEW.subscription_package_id
             OR COALESCE(NEW.subscription_expires_at, 'infinity') > COALESCE(OLD.subscription_expires_at, 'infinity');
  END IF;
  IF v_longer THEN
    -- وما يصل هنا اشتراكٌ أخذه صاحبُه أو دفعه بيده: ليس «تجديداً تلقائيّاً» (ذاك تكتبه المهمّةُ وتُرسل رسالتَه).
    v_event := CASE WHEN COALESCE(NEW.subscription_amount, 0) > 0 THEN 'sub_new' ELSE 'sub_granted' END;
    -- بريدُ المدفوع يُرسله مشغّلُ الدفعة ومعه الفاتورة؛ وهنا الإشعارُ وحده.
    PERFORM taki_internal.tell_store(v_event, NEW.store_id, CASE WHEN v_was THEN 'turn_on' ELSE 'details' END, NEW.subscription_expires_at, false,
      NEW.subscription_package_id, NEW.package_branches, taki_internal.paid_amount(NEW.subscription_amount, NEW.discount_percentage),
      p_mail => COALESCE(NEW.subscription_amount, 0) = 0);
  ELSIF OLD.auto_renew IS DISTINCT FROM false AND NEW.auto_renew IS FALSE AND NEW.subscription_expires_at > now() THEN
    PERFORM taki_internal.tell_store('sub_cancelled', NEW.store_id, NULL, NEW.subscription_expires_at, false, NEW.subscription_package_id, NEW.package_branches);
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- الرسالةُ لا تمنع كتابةَ اشتراكٍ أبداً.
  RAISE WARNING 'taki_store_profiles_subscription_notify: %', SQLERRM;
  RETURN NEW;
END 
$function$;

CREATE OR REPLACE FUNCTION public.notify_subscription_invoice()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s jsonb; v_tax jsonb; v_name text;
  v_vat_on boolean; v_rate numeric; v_incl boolean;
  v_gross numeric; v_vat numeric; v_net numeric; v_total numeric;
  v_entity text; v_period text; v_html text; v_pkg int; v_vat_no text; v_cust text;
  v_event text := CASE WHEN NEW.metadata->>'renewal' = 'true' THEN 'sub_renewed' ELSE 'sub_new' END;
  v_next  text;
  v_en    boolean;
  v_row   text := '<tr><td style="border:1px solid #e5e5e5;padding:7px 10px;%3$s">%1$s</td><td style="border:1px solid #e5e5e5;padding:7px 10px;%3$s">%2$s</td></tr>';
  v_bold  text := 'background:#fffbe6;font-weight:800;';
BEGIN
  IF NEW.merchant_id IS NOT NULL AND (
       (TG_OP = 'INSERT' AND NEW.status = 'paid')
    -- واستردادٌ أُلغي: فاتورتُه وصلت يومَ الدفع، فلا تُرسل ثانية.
    OR (TG_OP = 'UPDATE' AND NEW.status = 'paid' AND COALESCE(OLD.status, '') NOT IN ('paid', 'refunded'))
  ) THEN
    s := public.taki_msg_setting('sub_new');
    IF NOT COALESCE((s->>'enabled')::boolean, true)
       OR NOT COALESCE((s->'channels'->>'email')::boolean, false) THEN
      RETURN NEW;   -- in-app activation notice comes from the store_profiles trigger
    END IF;

    SELECT COALESCE(NULLIF(btrim(u.shop), ''), u.name), u.name, COALESCE(u.preferred_lang = 'en', false) INTO v_name, v_cust, v_en FROM users u WHERE u.id = NEW.merchant_id;
    v_pkg := CASE WHEN NEW.metadata->>'package_id' ~ '^[0-9]{1,6}$' THEN (NEW.metadata->>'package_id')::int END;
    SELECT COALESCE(sp.vat_number, '') INTO v_vat_no FROM store_profiles sp WHERE sp.store_id = NEW.merchant_id;
    IF COALESCE((s->>'email_invoice')::boolean, true) THEN
      v_tax    := COALESCE((SELECT value FROM platform_settings WHERE key = 'tax_settings'), '{}'::jsonb);
      v_vat_on := COALESCE((v_tax->>'vat_enabled')::boolean, false);
      v_rate   := COALESCE(NULLIF(v_tax->>'vat_rate','')::numeric, 15);
      v_incl   := COALESCE((v_tax->>'prices_include_vat')::boolean, true);
      v_entity := COALESCE(NULLIF(v_tax->>'entity_name',''), 'TAKI — تاكي');
      v_gross  := COALESCE(NEW.amount, 0);
      v_vat    := CASE WHEN v_vat_on THEN
                    CASE WHEN v_incl THEN round(v_gross * v_rate / (100 + v_rate), 2)
                         ELSE round(v_gross * v_rate / 100, 2) END
                  ELSE 0 END;
      v_net    := CASE WHEN v_incl THEN v_gross - v_vat ELSE v_gross END;
      v_total  := CASE WHEN v_incl THEN v_gross ELSE v_gross + v_vat END;
      -- باليوم الذي يعيشه صاحبُها: نهايةٌ آخرَ الليل بتوقيت الرياض ليست اليومَ السابق.
      v_period := CASE WHEN NEW.period_start IS NOT NULL AND NEW.period_end IS NOT NULL
                    THEN to_char(NEW.period_start AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD') || CASE WHEN v_en THEN ' → ' ELSE ' ← ' END
                      || to_char(NEW.period_end AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD') ELSE '—' END;
      v_html := CASE WHEN v_en THEN '<div dir="ltr" style="text-align:left;' ELSE '<div dir="rtl" style="text-align:right;' END
        || 'border:1px solid #e5e7eb;border-radius:12px;padding:16px;margin-top:14px;background:#fafafa;">'
        || '<div style="font-weight:800;font-size:15px;margin-bottom:8px;">🧾 '
        || CASE WHEN v_vat_on AND COALESCE(v_tax->>'vat_number', '') <> '' THEN CASE WHEN v_en THEN 'Tax invoice' ELSE 'فاتورة ضريبية' END
                ELSE CASE WHEN v_en THEN 'Invoice' ELSE 'فاتورة' END END
        || '</div>'
        || '<div style="font-size:12px;color:#6b7280;margin-bottom:10px;">' || taki_internal.html_text(v_entity)
        || CASE WHEN COALESCE(v_tax->>'cr_number', '') <> '' THEN CASE WHEN v_en THEN ' — Registration/document: ' ELSE ' — سجل/وثيقة: ' END || taki_internal.html_text(v_tax->>'cr_number') ELSE '' END
        || CASE WHEN v_vat_on AND COALESCE(v_tax->>'vat_number', '') <> '' THEN CASE WHEN v_en THEN ' — VAT number: ' ELSE ' — الرقم الضريبي: ' END || taki_internal.html_text(v_tax->>'vat_number') ELSE '' END
        || '</div>'
        || '<table style="width:100%;border-collapse:collapse;font-size:13px;">'
        || format(v_row, CASE WHEN v_en THEN 'Invoice number' ELSE 'رقم الفاتورة' END,
                  'INV-' || CASE WHEN NEW.invoice_no IS NOT NULL THEN lpad(NEW.invoice_no::text, 6, '0') ELSE taki_internal.html_text(NEW.id::text) END, 'font-weight:700;')
        || format(v_row, CASE WHEN v_en THEN 'Date' ELSE 'التاريخ' END, to_char(COALESCE(NEW.paid_at, NEW.created_at) AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD'), '')
        || format(v_row, CASE WHEN v_en THEN 'Customer (merchant)' ELSE 'العميل (التاجر)' END, taki_internal.html_text(COALESCE(v_cust, '—')), '')
        || CASE WHEN v_vat_no <> '' THEN format(v_row, CASE WHEN v_en THEN 'Customer VAT number' ELSE 'الرقم الضريبي للعميل' END, taki_internal.html_text(v_vat_no), '') ELSE '' END
        || format(v_row, CASE WHEN v_en THEN 'Description' ELSE 'البيان' END,
                  CASE WHEN v_en THEN 'Store locations package' ELSE 'اشتراك باقة مواقع' END
                  || CASE WHEN COALESCE(NEW.branches_count, 0) > 0
                          THEN ' (' || CASE WHEN NEW.branches_count = 1 THEN '' WHEN v_en THEN 'up to ' ELSE 'حتى ' END
                               || taki_internal.locations_text(NEW.branches_count, CASE WHEN v_en THEN 'en' ELSE 'ar' END) || ')' ELSE '' END
                  || CASE WHEN v_en THEN ' — period: ' ELSE ' — الفترة: ' END || v_period, '')
        || format(v_row, CASE WHEN v_en THEN 'Net amount' ELSE 'الصافي' END, taki_internal.money_text(v_net, v_en), '')
        || CASE WHEN v_vat_on THEN format(v_row, CASE WHEN v_en THEN 'VAT' ELSE 'ضريبة القيمة المضافة' END || ' (' || rtrim(to_char(v_rate, 'FM990.99'), '.') || '%)',
                                          taki_internal.money_text(v_vat, v_en), '') ELSE '' END
        || format(v_row, CASE WHEN v_en THEN 'Total' ELSE 'الإجمالي' END, taki_internal.money_text(v_total, v_en), v_bold)
        || '</table>'
        || '<div style="font-size:11px;color:#9ca3af;margin-top:8px;">'
        || CASE WHEN v_en THEN 'For the official printable copy (with the QR code): subscription page → "My invoices".'
                ELSE 'للنسخة الرسمية القابلة للطباعة (مع رمز QR): صفحة الاشتراك ← «🧾 فواتيري».' END
        || '</div></div>';
    END IF;
    -- من توقّف ظهورُ عروضه يُقال له كيف يُعيدها.
    v_next := CASE WHEN NEW.metadata->>'was_ended' = 'true'
                     OR EXISTS (SELECT 1 FROM store_profiles sp WHERE sp.store_id = NEW.merchant_id AND sp.subscription_ended_at IS NOT NULL)
                   THEN CASE WHEN taki_internal.needs_verification(NEW.merchant_id) THEN 'verify_turn_on' ELSE 'turn_on' END
                   WHEN v_event = 'sub_new' THEN 'details'
                   WHEN NEW.metadata->>'platform' IN ('apple', 'google') THEN 'renews_store' ELSE 'renews_here' END;
    PERFORM taki_internal.mail_auto_message(v_event, NEW.merchant_id,
      taki_internal.sub_vars('ar', v_name, v_pkg, NEW.branches_count, NEW.amount, NEW.period_end, false, v_next, NULL),
      taki_internal.sub_vars('en', v_name, v_pkg, NEW.branches_count, NEW.amount, NEW.period_end, false, v_next, NULL), v_html,
      CASE WHEN v_next IN ('turn_on', 'verify_turn_on') THEN '/seller' ELSE '/subscription' END);
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'notify_subscription_invoice: %', SQLERRM;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.admin_test_message_event(p_event text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid text := auth.uid()::text;
  s jsonb; v_ar jsonb; v_en jsonb; v_title text; v_emailed boolean := false;
  v_mins int; v_end timestamptz;
  v_free boolean := p_event IN ('sub_started', 'sub_free');
  v_next text := CASE p_event WHEN 'sub_warning' THEN 'choose' WHEN 'sub_expired' THEN 'choose_then' WHEN 'sub_free' THEN 'nothing' WHEN 'sub_renewal' THEN 'renews_store' ELSE 'details' END;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admins only'; END IF;
  IF p_event IS NULL OR NOT public.taki_msg_defaults() ? p_event THEN
    RAISE EXCEPTION 'unknown event %', p_event;
  END IF;
  s := public.taki_msg_setting(p_event);
  v_mins := COALESCE((s->>'minutes_before')::int, 15);
  v_end := now() + make_interval(days => COALESCE((s->>'days_before')::int, CASE WHEN p_event = 'sub_renewal' THEN taki_internal.warn_days() END, 30));
  v_ar := taki_internal.sub_vars('ar', 'متجر للاختبار', NULL, 3, 399.99, v_end, v_free, v_next, NULL)
          || jsonb_build_object('minutes', v_mins, 'minutes_text', taki_internal.minutes_text(v_mins, 'ar'), 'item', 'منتج للاختبار');
  v_en := taki_internal.sub_vars('en', 'Test store', NULL, 3, 399.99, v_end, v_free, v_next, NULL)
          || jsonb_build_object('minutes', v_mins, 'minutes_text', taki_internal.minutes_text(v_mins, 'en'), 'item', 'Test item');
  v_title := public.taki_render_template(s->>'title_ar', v_ar);
  INSERT INTO notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
  VALUES (v_uid, v_title || ' (اختبار)', public.taki_render_template(s->>'title_en', v_en) || ' (test)',
          public.taki_render_template(s->>'body_ar', v_ar), public.taki_render_template(s->>'body_en', v_en),
          'system', jsonb_build_object('audience','admin','event','msg_test'), now());
  IF COALESCE((s->'channels'->>'email')::boolean, false) THEN
    v_emailed := public.taki_queue_email(v_uid, p_event, v_title || ' (اختبار)',
        public.taki_email_wrap(v_title, '<p>' || taki_internal.html_text(public.taki_render_template(s->>'body_ar', v_ar)) || '</p>'));
  END IF;
  RETURN jsonb_build_object('success', true, 'sent_inapp', true, 'queued_email', v_emailed);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_apply_subscription(p_store_id text, p_plan text, p_started_at timestamp with time zone DEFAULT now(), p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_discount numeric DEFAULT 0, p_amount numeric DEFAULT 199, p_notes text DEFAULT NULL::text, p_send_notification boolean DEFAULT true, p_max_branches integer DEFAULT NULL::integer, p_package_id integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_admin text := auth.uid()::text;
    v_name  text;
    v_store text;
    v_pkg   integer := p_package_id;
    v_end   timestamptz := CASE WHEN p_expires_at IS NOT NULL THEN taki_internal.day_end(p_expires_at) END;
    v_was   public.store_profiles;
    v_row   public.store_profiles;
    v_state taki_internal.store_subscription;
    v_max   integer;
    v_cap   integer;
    v_next  text;
    v_ended boolean := false;
    v_told  boolean := false;
    v_on    integer;
    v_day   boolean := taki_internal.is_daytime(now());
BEGIN
    PERFORM public._admin_require_ctx();
    -- التبويبُ يُري الاشتراك، وتغييرُه لمن له «تعديل حسابات المستخدمين» أيضاً: القاعدةُ التي تعمل بها الشاشة.
    IF NOT (SELECT public.taki_admin_perm('tab_sellers')) OR NOT (SELECT public.taki_admin_perm('action_manage_users')) THEN
        RAISE EXCEPTION 'Admin only' USING ERRCODE = '42501';
    END IF;
    IF p_plan IS NULL OR p_plan NOT IN ('free','trial','premium','keep') THEN RAISE EXCEPTION 'Invalid plan: %', p_plan; END IF;
    IF p_max_branches < 0 THEN RAISE EXCEPTION 'Invalid package size: %', p_max_branches; END IF;
    IF v_end <= now() THEN
        RAISE EXCEPTION 'تاريخ الانتهاء مضى — اختر يوماً قادماً.' USING ERRCODE = 'P0001', HINT = 'expiry_in_past';
    END IF;
    SELECT u.name, COALESCE(NULLIF(btrim(u.shop), ''), u.name) INTO v_name, v_store FROM public.users u WHERE u.id = p_store_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Store not found: %', p_store_id; END IF;

    -- v13.16: معرّف الباقة — إن لم يُمرَّر، استنتجه من عدد المواقع المطلوب
    IF v_pkg IS NULL AND p_max_branches IS NOT NULL AND p_plan <> 'keep' THEN
        SELECT (e->>'id')::int INTO v_pkg
          FROM public.platform_settings s
         CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.value) = 'array' THEN s.value ELSE '[]'::jsonb END) e
         WHERE s.key = 'location_packages' AND (e->>'max')::int = p_max_branches
         ORDER BY (e->>'id')::int LIMIT 1;
    END IF;

    INSERT INTO public.store_profiles (store_id, subscription_plan, subscription_amount) VALUES (p_store_id, 'free', 0) ON CONFLICT (store_id) DO NOTHING;
    BEGIN
        -- بترتيب إشعار الشراء نفسِه (المشترى ثمّ المتجر): لا ينتظر أحدُهما الآخر.
        PERFORM set_config('lock_timeout', '3s', true);
        PERFORM 1 FROM public.store_iap_subscriptions WHERE store_id = p_store_id ORDER BY id FOR UPDATE;
        SELECT * INTO v_was FROM public.store_profiles WHERE store_id = p_store_id FOR UPDATE;
    EXCEPTION WHEN lock_not_available OR deadlock_detected THEN
        RAISE EXCEPTION 'يُحدَّث اشتراك هذا المتجر الآن من مكان آخر. أعد المحاولة بعد لحظات.' USING ERRCODE = 'P0001', HINT = 'busy';
    END;
    SELECT count(*) INTO v_on FROM public.deals WHERE store_id = p_store_id AND status = 'active';
    SELECT * INTO v_state FROM taki_internal.store_subscription x WHERE x.store_id = p_store_id;

    -- سقفُ المواقع يتبع الباقة. و٠ يعني «حسب الباقة»، ورقمٌ غيرُ رقمها سقفٌ خاصٌّ بهذا المتجر يبقى له حتى تُزيله الإدارة،
    -- والرقمُ الذي يعمل به الآن لا يغيّر شيئاً.
    v_pkg := CASE WHEN p_plan = 'premium' THEN COALESCE(v_pkg, v_was.subscription_package_id) END;
    v_max := (taki_internal.package_of(v_pkg)->>'max')::int;
    -- بلا سعرٍ (مشرفٌ لا تُعرض له المبالغ): سعرُ المتجر المتّفق عليه ما دامت باقتُه نفسُها سارية، وإلّا فسعرُ الباقة. عن ثلاثين يوماً.
    IF p_plan = 'premium' AND p_amount IS NULL AND v_end IS NOT NULL THEN
        IF v_was.subscription_plan <> 'free' AND v_was.subscription_expires_at > now() AND v_was.subscription_package_id = v_pkg THEN
            p_amount   := round(v_was.subscription_amount * 30.0 / GREATEST(COALESCE(v_was.package_days, 30), 1), 2);
            p_discount := v_was.discount_percentage;
        ELSE
            SELECT round((p->>'price')::numeric * 30.0 / GREATEST(COALESCE((p->>'durationDays')::int, 30), 1), 2), (p->>'discount')::numeric
              INTO p_amount, p_discount FROM taki_internal.package_of(v_pkg) p;
        END IF;
    END IF;
    v_cap := CASE WHEN p_plan = 'keep' AND p_max_branches > 0 THEN p_max_branches
                  WHEN p_max_branches IS NULL OR p_max_branches = v_was.max_branches THEN v_was.custom_branches
                  WHEN p_max_branches = 0 OR p_max_branches = COALESCE(v_max, taki_internal.default_location_cap()) THEN NULL
                  ELSE p_max_branches END;

    -- رسالةٌ واحدةٌ يُرسلها هذا النداءُ إن طُلبت، ومشغّلُ الجدول ساكت.
    PERFORM set_config('taki.sub_notice', 'off', true);
    v_next := CASE WHEN v_was.subscription_ended_at IS NOT NULL THEN 'turn_on' ELSE 'details' END;
    IF p_plan = 'premium' THEN
        -- باقةٌ إلى آخر اليوم المختار ثمّ تنتهي: لا يُمدَّد ما حدّدت الإدارةُ موعدَه. وبلا يومٍ: معفىً دائماً.
        UPDATE public.store_profiles
           SET subscription_plan = 'premium', subscription_package_id = v_pkg, package_branches = v_max, package_days = 30,
               subscription_started_at = COALESCE(p_started_at, subscription_started_at, now()), subscription_expires_at = v_end,
               discount_percentage = LEAST(GREATEST(COALESCE(p_discount, 0), 0), 100), subscription_amount = GREATEST(COALESCE(p_amount, 0), 0),
               auto_renew = false, subscription_canceled_at = NULL, custom_branches = v_cap,
               admin_notes = COALESCE(NULLIF(btrim(p_notes), ''), admin_notes), updated_at = now()
         WHERE store_id = p_store_id RETURNING * INTO v_row;
        IF p_send_notification THEN
            PERFORM taki_internal.tell_store('sub_granted', p_store_id, v_next, v_end, false, v_pkg, taki_internal.location_cap(p_store_id),
                taki_internal.paid_amount(v_row.subscription_amount, v_row.discount_percentage));
            v_told := true;
        END IF;
    ELSIF p_plan = 'trial' THEN
        -- أيّامٌ مجّانيّةٌ لهذا المتجر وحده، إلى آخر اليوم المختار أو بمدّة المنصّة.
        v_end := COALESCE(v_end, taki_internal.day_end(now() + make_interval(days => taki_internal.free_days())));
        IF v_state.state = 'exempt' OR (v_state.state = 'paid' AND taki_internal.days_between(v_state.ends_at, v_end) = 0) THEN
            RAISE EXCEPTION '%', CASE WHEN v_state.state = 'exempt' THEN 'هذا المتجر معفى من الاشتراك، فلا تلزمه أيام مجانية.'
                ELSE 'باقة هذا المتجر تنتهي بعد هذا التاريخ. اختر يوماً بعد نهايتها.' END USING ERRCODE = 'P0001', HINT = 'covered';
        END IF;
        -- ومن له باقةٌ تنتهي قبله تُحفظ له الأيّامُ التي بعدها، وتبدأ حين تنتهي.
        UPDATE public.store_profiles
           SET free_until = CASE WHEN v_state.state <> 'paid' THEN v_end END,
               free_left  = CASE WHEN v_state.state = 'paid' THEN taki_internal.days_between(v_state.ends_at, v_end) END,
               free_granted = true, free_notice_due = false, subscription_ended_at = NULL, custom_branches = v_cap,
               admin_notes = COALESCE(NULLIF(btrim(p_notes), ''), admin_notes), updated_at = now()
         WHERE store_id = p_store_id;
        -- وما دامت تاكي مجّانيّةً للجميع فلا معنى لرسالةٍ تقول «بعدها يلزم الاشتراك».
        IF p_send_notification AND v_state.state <> 'paid' AND taki_internal.subscription_required() THEN
            PERFORM taki_internal.tell_store('sub_started', p_store_id, v_next, v_end, true);
            v_told := true;
        END IF;
    ELSIF p_plan = 'keep' THEN
        -- سقفُه وملاحظتُه وحدهما: لا تُمسّ باقتُه ولا مدّتُه.
        v_end := v_was.subscription_expires_at;
        UPDATE public.store_profiles
           SET custom_branches = v_cap, admin_notes = COALESCE(NULLIF(btrim(p_notes), ''), admin_notes), updated_at = now()
         WHERE store_id = p_store_id;
    ELSE
        -- إنهاءُ باقته منّا الآن، ولو اختير معها يوم. وما اشتراه من متجر أبل أو جوجل يُدار هناك ولا يُمسّ.
        UPDATE public.store_profiles
           SET subscription_expires_at = LEAST(COALESCE(subscription_expires_at, 'infinity'), now()), auto_renew = false, subscription_canceled_at = now()
         WHERE store_id = p_store_id AND subscription_plan <> 'free';
        v_ended := FOUND;
        UPDATE public.store_profiles
           SET custom_branches = v_cap, admin_notes = COALESCE(NULLIF(btrim(p_notes), ''), admin_notes), updated_at = now()
         WHERE store_id = p_store_id;
        v_end := NULL;
    END IF;

    -- إنهاءُ باقةٍ أو سقفٌ نزل: أثرُه الآن نهاراً ومعه رسالتُه لصاحبه، وليلاً تُكمله المهمّةُ صباحاً. وعرضٌ يُكتب فيه هذه اللحظةَ
    -- يؤجّله إلى دورتها التالية ولا يُسقط ما حُفظ.
    IF v_day AND (v_ended OR (SELECT cap_due FROM public.store_profiles WHERE store_id = p_store_id)) THEN
        BEGIN
            PERFORM taki_internal.subscription_tick(p_store_id);
        EXCEPTION WHEN lock_not_available OR deadlock_detected THEN
            NULL;
        END;
        v_told := v_told OR EXISTS (SELECT 1 FROM public.notifications WHERE user_id = p_store_id AND type = 'subscription' AND created_at = now());
    END IF;

    SELECT * INTO v_row FROM public.store_profiles WHERE store_id = p_store_id;
    INSERT INTO public.activity_log (user_id, user_type, action, entity_type, entity_id, metadata)
    VALUES (v_admin, 'admin', 'admin_apply_subscription', 'store', p_store_id,
        jsonb_build_object('plan', p_plan, 'discount', p_discount, 'amount', p_amount, 'expires_at', v_end,
                           'max_branches', p_max_branches, 'package_id', v_pkg));
    RETURN jsonb_build_object('success', true, 'store_id', p_store_id, 'store_name', v_name, 'plan', p_plan, 'ended', v_ended, 'told', v_told,
        'paused', v_on - (SELECT count(*) FROM public.deals WHERE store_id = p_store_id AND status = 'active'),
        'at_morning', NOT v_day AND (v_ended OR v_row.cap_due),
        'max_branches', v_row.max_branches, 'package_id', v_pkg,
        'subscription', taki_internal.subscription_state(p_store_id)
                        || CASE WHEN (SELECT public.taki_admin_perm('action_view_finance')) THEN '{}'::jsonb ELSE '{"amount": null}'::jsonb END);
END $function$;

CREATE OR REPLACE FUNCTION public.merchant_set_subscription_renew(p_on boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_caller text := auth.uid()::text;
    v_en     boolean := (SELECT u.preferred_lang = 'en' FROM public.users u WHERE u.id = auth.uid()::text);
    v_row    public.store_profiles;
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;
    SELECT * INTO v_row FROM public.store_profiles WHERE store_id = v_caller FOR UPDATE;
    -- الرفضُ استثناءٌ لا جوابٌ ناجح: الشاشةُ القديمة تقرأ كلَّ جوابٍ نجاحاً فتقول «أُوقف التجديد» ولم يتوقّف.
    IF NOT FOUND OR v_row.subscription_plan = 'free' OR v_row.subscription_expires_at IS NULL OR v_row.subscription_expires_at <= now() THEN
        -- اشتراكٌ من متجر أبل أو جوجل يُدار هناك: علامةٌ عندنا لا توقف خصماً ولا تُعيده.
        IF EXISTS (SELECT 1 FROM public.store_iap_subscriptions i WHERE i.store_id = v_caller AND i.status IN ('active', 'grace', 'on_hold', 'canceled')
                      AND i.expires_at > now() - interval '24 hours') THEN
            RAISE EXCEPTION '%', CASE WHEN v_en THEN 'Your subscription is managed by the app store: change its renewal from the subscriptions page in your phone settings.'
                ELSE 'اشتراكك يُدار من متجر التطبيقات: غيّر تجديده من صفحة الاشتراكات في إعدادات جوالك.' END USING ERRCODE = 'P0001', HINT = 'managed_by_store';
        END IF;
        RAISE EXCEPTION '%', CASE WHEN v_en THEN 'You have no running package with an end date.' ELSE 'لا باقة سارية لها موعد انتهاء.' END
            USING ERRCODE = 'P0001', HINT = 'nothing_to_renew';
    END IF;
    -- باقةٌ لها سعرٌ لا تتجدّد وحدها بلا دفع ⇒ لا يُشغَّل تجديدُها.
    IF p_on AND taki_internal.package_net(taki_internal.package_of(v_row.subscription_package_id)) IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION '%', CASE WHEN v_en THEN 'This package does not renew by itself: choose your package again when it ends.'
            ELSE 'هذه الباقة لا تتجدّد وحدها: اختر باقتك من جديد عند انتهائها.' END USING ERRCODE = 'P0001', HINT = 'nothing_to_renew';
    END IF;
    UPDATE public.store_profiles
       SET auto_renew = p_on, subscription_canceled_at = CASE WHEN p_on THEN NULL ELSE now() END,
           -- موعدُها صار يعني غيرَ ما كان: يُنظر في التنبيه إليه من جديد. وما قيل عن تجديد شرائه من متجر التطبيقات قيل.
           last_expiry_warning_at = CASE WHEN EXISTS (SELECT 1 FROM taki_internal.store_subscription s WHERE s.store_id = v_caller
                                                         AND s.renews_at = store_profiles.last_expiry_warning_at) THEN last_expiry_warning_at END,
           updated_at = now()
     WHERE store_id = v_caller
    RETURNING * INTO v_row;
    -- v12.32: لا استعادة تلقائية للعروض المجمّدة — التاجر يفعّلها بنفسه.
    RETURN jsonb_build_object('success', true, 'auto_renew', v_row.auto_renew,
        'canceled_at', v_row.subscription_canceled_at, 'expires_at', v_row.subscription_expires_at);
END;
$function$;

CREATE OR REPLACE FUNCTION public.subscribe_self_to_package(p_package_id integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_uid text := auth.uid()::text; v_role text; v_res jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  SELECT user_type INTO v_role FROM public.users WHERE id = v_uid;
  IF v_role NOT IN ('seller', 'admin') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_a_merchant');
  END IF;
  -- تاكي مجّانيّةٌ للجميع: لا باقةَ تُشترى، ويُقال ذلك بدل أن يُطلب دفعٌ لا لزومَ له.
  IF NOT taki_internal.subscription_required() THEN
    RETURN jsonb_build_object('success', false, 'error', 'free_mode');
  END IF;
  -- لا تبدأ باقةٌ وصاحبُها لا يستطيع النشر بعد: التوثيقُ أوّلاً.
  IF v_role = 'seller' AND taki_internal.needs_verification(v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'verify_first');
  END IF;
  v_res := public._taki_apply_package_dry(p_package_id);
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN RETURN v_res; END IF;
  IF NOT public._taki_sub_payment_ok(v_uid, p_package_id, (v_res->>'net')::numeric) THEN
    RETURN jsonb_build_object('success', false, 'error', 'payment_not_confirmed');
  END IF;
  -- مسارُ البوّابة: لا تاريخَ من متجرٍ ⇒ مدّةُ الكتالوج، والتجديدُ يُفعَّل.
  RETURN public._taki_apply_package(v_uid, p_package_id, NULL, true);
END $function$;

CREATE OR REPLACE FUNCTION public._taki_apply_package(p_store_id text, p_package_id integer, p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_auto_renew boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_pkg   jsonb;
  v_price numeric; v_disc numeric; v_days integer; v_max integer; v_net numeric;
  v_now   timestamptz := now();
  v_end   timestamptz;
  sp      public.store_profiles;
  v_live  boolean;
BEGIN
  SELECT pkg INTO v_pkg
    FROM public.platform_settings ps,
         LATERAL jsonb_array_elements(ps.value) AS pkg
   WHERE ps.key = 'location_packages' AND (pkg->>'id')::int = p_package_id
   LIMIT 1;
  IF v_pkg IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'unknown_package');
  END IF;
  IF COALESCE((v_pkg->>'active')::boolean, false) IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'error', 'package_inactive');
  END IF;

  v_price := COALESCE((v_pkg->>'price')::numeric, 0);
  v_disc  := COALESCE((v_pkg->>'discount')::numeric, 0);
  v_days  := LEAST(GREATEST(COALESCE((v_pkg->>'durationDays')::int, 30), 1), 730);
  v_max   := GREATEST(COALESCE((v_pkg->>'max')::int, 1), 1);
  v_net   := round(v_price * (1 - (v_disc / 100.0)), 2);

  -- باقةٌ تُؤخذ على الموقع أو من البوت. وما يُشترى من متجر أبل وجوجل سجلٌّ مستقلٌّ لا يمرّ من هنا (`taki_iap_apply`).
  v_end := COALESCE(p_expires_at, v_now + make_interval(days => v_days));
  IF v_end <= v_now THEN
    RETURN jsonb_build_object('success', false, 'error', 'expiry_in_past', 'expires_at', v_end);
  END IF;
  SELECT * INTO sp FROM public.store_profiles WHERE store_id = p_store_id FOR UPDATE;
  v_live := FOUND AND sp.subscription_plan <> 'free' AND COALESCE(sp.subscription_expires_at, 'infinity'::timestamptz) > v_now;
  -- من أعفته الإدارةُ لا يُباع له شيء، ولا تُستبدل باقةٌ دُفعت أو مُنحت بباقةٍ بلا سعر: ضغطةٌ لا تُفقد صاحبَها ما له.
  IF v_live AND sp.subscription_expires_at IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'exempt');
  END IF;
  IF v_live AND v_net = 0 AND sp.subscription_package_id IS DISTINCT FROM p_package_id
     AND (COALESCE(sp.subscription_amount, 0) > 0 OR COALESCE(taki_internal.package_net(taki_internal.package_of(sp.subscription_package_id)), 1) > 0) THEN
    RETURN jsonb_build_object('success', false, 'error', 'package_running', 'expires_at', sp.subscription_expires_at);
  END IF;

  INSERT INTO public.store_profiles AS p (
    store_id, subscription_plan, subscription_started_at, subscription_expires_at, subscription_amount, max_branches,
    subscription_package_id, package_branches, package_days, auto_renew, subscription_canceled_at, updated_at)
  VALUES (p_store_id, 'premium', v_now, v_end, v_net, v_max, p_package_id, v_max, v_days,
          COALESCE(p_auto_renew, true), CASE WHEN p_auto_renew IS FALSE THEN v_now END, v_now)
  ON CONFLICT (store_id) DO UPDATE SET
    subscription_plan        = 'premium',
    -- 🪤 وبدايةُ الاشتراك لا تُعاد عند التجديد: إعادتُها تُفقد تاريخَ أوّل اشتراكٍ وتُفسد تقاريرَ الأقدميّة والاستبقاء.
    subscription_started_at  = COALESCE(p.subscription_started_at, v_now),
    -- والباقةُ نفسُها: ما دُفع يُضاف بعد ما بقي، وما لا ثمنَ له لا يتراكم بالضغط. وباقةٌ أخرى تبدأ من الآن: مدّةُ السابقة لا تنتقل إليها.
    subscription_expires_at  = CASE WHEN NOT v_live OR p.subscription_package_id IS DISTINCT FROM p_package_id THEN v_end
                                    WHEN v_net > 0 AND p_expires_at IS NULL THEN p.subscription_expires_at + make_interval(days => v_days)
                                    ELSE GREATEST(p.subscription_expires_at, v_end) END,
    subscription_amount      = v_net,
    discount_percentage      = 0,
    subscription_package_id  = p_package_id,
    package_branches         = v_max,
    package_days             = v_days,
    auto_renew               = COALESCE(p_auto_renew, true),
    subscription_canceled_at = CASE WHEN p_auto_renew IS FALSE THEN COALESCE(p.subscription_canceled_at, v_now) END,
    updated_at               = v_now;

  RETURN jsonb_build_object('success', true, 'plan', 'premium', 'amount', v_net,
    'days', v_days, 'max_branches', v_max,
    'expires_at', (SELECT subscription_expires_at FROM public.store_profiles
                    WHERE store_id = p_store_id),
    'package_ar', v_pkg->>'ar', 'net', v_net,
    'from_store_date', p_expires_at IS NOT NULL);
END $function$;

CREATE OR REPLACE FUNCTION public.taki_outage_scope(p_scope text, p_ids text[])
 RETURNS TABLE(merchant_id text, shop text, expires_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT u.id,
         COALESCE(NULLIF(btrim(u.shop),''), NULLIF(btrim(u.name),''), 'متجر'),
         s.ends_at
    FROM public.users u
    LEFT JOIN taki_internal.store_subscription s ON s.store_id = u.id
   WHERE u.deleted_at IS NULL
     -- 🪤 «ليس مشترياً» لا `user_type='seller'`: كلُّ مرشِّحٍ بـ`seller`
     --    يُخفي متجرَ ناصر المملوكَ لحساب أدمن (قاعدةٌ مدفوعةُ الثمن).
     AND u.user_type <> 'buyer'
     AND (NULLIF(btrim(COALESCE(u.shop,'')),'') IS NOT NULL OR u.user_type = 'seller')
     AND (
          (p_scope = 'all')
       OR (p_scope = 'selected' AND u.id = ANY(COALESCE(p_ids, '{}'::text[])))
       -- المشتركون فقط: من له مدّةٌ تعمل الآن، مدفوعةً كانت أو مجّانيّة — وهم من ضاع من مدّتهم بالعطل.
       OR (p_scope = 'subscribed' AND s.state IN ('paid', 'free_period'))
     )
   ORDER BY 2;
$function$;

CREATE OR REPLACE FUNCTION public.taki_iap_sync(p_platform text, p_purchase_key text, p_status text, p_expires_at timestamp with time zone, p_auto_renew boolean, p_event text, p_raw jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row  public.store_iap_subscriptions;
  v_prev public.store_iap_subscriptions;
  v_txn  text;
BEGIN
  IF NOT public.taki_is_system_caller() THEN
    RAISE EXCEPTION 'IAP_SERVER_ONLY' USING HINT = 'IAP_SERVER_ONLY';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('iap:' || p_platform || ':' || p_purchase_key, 0));
  SELECT * INTO v_prev FROM public.store_iap_subscriptions
   WHERE platform = p_platform AND purchase_key = p_purchase_key FOR UPDATE;

  -- المردودُ مبلغُه لا يبقى إيراداً: دفعةُ المعاملة التي يتكلّم عنها الخبر، لا أحدثُ دفعة.
  v_txn := COALESCE(NULLIF(p_raw->>'transactionId', ''), NULLIF(p_raw->>'latestOrderId', ''), v_prev.latest_txn_id, p_purchase_key);
  IF p_status = 'revoked' AND v_prev.id IS NOT NULL THEN
    UPDATE public.subscription_payments SET status = 'refunded' WHERE id = p_platform || ':' || v_txn AND status = 'paid';
  ELSIF p_event LIKE 'REFUND_REVERSED%' THEN
    -- أُلغي الاسترداد عن فترةٍ مضت: المبلغُ لنا من جديد.
    UPDATE public.subscription_payments SET status = 'paid' WHERE id = p_platform || ':' || v_txn AND status = 'refunded';
  END IF;
  -- خبرٌ متأخّرٌ عن فترةٍ مضت، وصاحبُها تجدّد بعدها: لا يُنهي الجاريةَ. (وجوجل تجيب دائماً عن الحال الآن لا عن معاملةٍ بعينها.)
  IF p_platform = 'apple' AND v_prev.id IS NOT NULL AND taki_internal.app_report_is_older(p_raw, p_expires_at, v_prev.raw, v_prev.expires_at) THEN
    RETURN jsonb_build_object('success', true, 'status', v_prev.status, 'store_id', v_prev.store_id, 'older_report', true);
  END IF;

  UPDATE public.store_iap_subscriptions SET
    status        = p_status,
    expires_at    = COALESCE(p_expires_at, expires_at),
    auto_renew    = COALESCE(p_auto_renew, auto_renew),
    last_event    = p_event,
    last_event_at = now(),
    raw           = COALESCE(p_raw, raw),
    updated_at    = now()
   WHERE platform = p_platform AND purchase_key = p_purchase_key
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    -- 🪤 إشعارٌ عن شراءٍ لا نعرفه **ليس خطأً يُعاد**: أبل تُرسل إشعاراتَ
    --    بيئة الاختبار وإشعاراتِ مشترياتٍ سبقت الربط. يُجاب بنجاحٍ وإلّا
    --    أعادت المحاولةَ أيّاماً. (ونفسُ منطق ٤٢٩ مع زد في v15.22.)
    RETURN jsonb_build_object('success', true, 'unknown_purchase', true);
  END IF;

  -- والحقُّ يُقرأ من هذا الصفّ نفسِه، فلا تُمسّ باقةٌ منّا ولا مدّتُها.
  -- أوقف صاحبُه التجديدَ من متجره: يكتمل ما دفعه، ويُقال له، ويُنظر في التنبيه إلى موعده من جديد.
  IF v_row.store_id IS NOT NULL AND v_row.expires_at > now() AND v_prev.auto_renew AND v_prev.status IN ('active', 'grace')
     AND (p_status = 'canceled' OR (p_status IN ('active', 'grace') AND NOT v_row.auto_renew)) THEN
    UPDATE public.store_profiles SET last_expiry_warning_at = NULL WHERE store_id = v_row.store_id AND last_expiry_warning_at >= now();
    BEGIN
      PERFORM taki_internal.tell_store('sub_cancelled', v_row.store_id, NULL, v_row.expires_at, false, v_row.package_id, v_row.max_branches);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'taki_iap_sync: تعذّرت الرسالة (%)', SQLSTATE;
    END;
  END IF;

  RETURN jsonb_build_object('success', true, 'status', p_status,
                            'store_id', v_row.store_id);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_grant_outage_credit(p_batch_key text, p_scope text, p_ids text[], p_kind text, p_days integer, p_amount numeric, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_me     text := (SELECT auth.uid())::text;
  v_batch  text;
  v_reason text := btrim(COALESCE(p_reason, ''));
  r        record;
  v_before timestamptz;
  v_after  timestamptz;
  v_done   integer := 0;
  v_skipped integer := 0;
  v_no_end  integer := 0;
  s        taki_internal.store_subscription;
  v_n      integer;
  v_money  text;
  v_own    boolean;
  v_saved  boolean;
  v_days_en text := CASE WHEN p_days = 1 THEN '1 day' ELSE p_days || ' days' END;
BEGIN
  IF NOT (SELECT public.taki_admin_perm('action_grant_credit')) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_scope NOT IN ('all','selected','subscribed') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_SCOPE'); END IF;
  IF p_kind NOT IN ('days','cash') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BAD_KIND'); END IF;
  IF length(v_reason) < 10 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'REASON_REQUIRED'); END IF;
  IF NULLIF(btrim(COALESCE(p_batch_key,'')),'') IS NULL THEN
    -- بلا مفتاحٍ لا ضمانَ ضدّ ضغطتين. يُرفض بدل أن يُخترع هنا.
    RETURN jsonb_build_object('ok', false, 'error', 'BATCH_KEY_REQUIRED'); END IF;

  IF p_kind = 'days' THEN
    IF p_days IS NULL OR p_days < 1 OR p_days > 365 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'BAD_DAYS'); END IF;
  ELSE
    IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 50000 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'BAD_AMOUNT'); END IF;
  END IF;

  -- حدُّ المعدّل **قبل** أيّ أثر: خمسُ دفعاتٍ في الساعة تكفي عطلاً حقيقياً،
  -- وتمنع سيناريو «ضغطٌ متكرّرٌ في لحظة ذعر».
  BEGIN
    PERFORM public.taki_rate_check('outage:' || v_me, 5, 3600, 'RATE_LIMIT');
  EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('ok', false, 'error', 'TOO_MANY');
  END;

  v_batch := 'ocb_' || encode(extensions.digest(v_me || '|' || btrim(p_batch_key), 'sha256'), 'hex');

  SELECT count(*) INTO v_n FROM public.taki_outage_scope(p_scope, p_ids);
  IF v_n = 0 THEN RETURN jsonb_build_object('ok', false, 'error', 'EMPTY_SCOPE'); END IF;
  IF v_n > 500 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'SCOPE_TOO_LARGE', 'count', v_n); END IF;

  FOR r IN SELECT * FROM public.taki_outage_scope(p_scope, p_ids) LOOP
    -- 🔴 القفلُ على صفّ المتجر قبل قراءته: دفعتان متزامنتان لا تقرآن نفسَ
    --    التاريخ القديم فتكتبان فوق بعضهما (أثرُ أحدهما يضيع صامتاً).
    PERFORM 1 FROM public.store_profiles sp WHERE sp.store_id = r.merchant_id FOR UPDATE;
    SELECT * INTO s FROM taki_internal.store_subscription x WHERE x.store_id = r.merchant_id;
    v_before := s.ends_at;

    IF p_kind = 'days' THEN
      -- ما ينتهي أخيراً هو ما يطول: باقتُه منّا أو مدّتُه المجّانيّة. ومن يدفع في متجر أبل أو جوجل يُدار موعدُه هناك، فتُحفظ
      -- له الأيّامُ مدّةً مجّانيّةً تبدأ بعد اشتراكه. ومن لا موعدَ له (تاكي مجّانيّةٌ للجميع · معفىً · لم تبدأ مدّتُه) يُعدّ ويُقال.
      IF s.state IS NULL OR s.state NOT IN ('paid', 'free_period', 'ended') THEN v_no_end := v_no_end + 1; CONTINUE; END IF;
      v_own   := s.state = 'paid' AND COALESCE(s.paid_until = s.ends_at, false);
      v_saved := s.state = 'paid' AND NOT v_own;
      -- 🔴 يُضاف ولا يَدهس: من بقيت له عشرون يوماً يصير عنده سبعةٌ وعشرون لا سبعة.
      v_after := CASE WHEN NOT v_saved THEN taki_internal.day_end(GREATEST(v_before, now()) + make_interval(days => p_days)) END;
      INSERT INTO public.outage_credits
        (batch_id, merchant_id, kind, days, status, reason, admin_id, expires_before, expires_after)
      VALUES (v_batch, r.merchant_id, 'days', p_days, 'applied', v_reason, v_me, v_before, v_after)
      ON CONFLICT (batch_id, merchant_id) DO NOTHING;
      IF NOT FOUND THEN v_skipped := v_skipped + 1; CONTINUE; END IF;

      -- الكتابةُ في المصدر الحاكم، وبعد نجاح السجلّ لا قبله.
      -- ورسالةُ التعويض وحدها تصل.
      PERFORM set_config('taki.sub_notice', 'off', true);
      UPDATE public.store_profiles
         SET subscription_expires_at = CASE WHEN v_own THEN v_after ELSE subscription_expires_at END,
             free_until = CASE WHEN v_own THEN free_until WHEN v_saved THEN NULL ELSE v_after END,
             free_left  = CASE WHEN v_saved THEN COALESCE(free_left, CASE WHEN free_until IS NULL THEN taki_internal.free_days() ELSE 0 END) + p_days
                               WHEN v_own THEN free_left END,
             -- أيّامٌ منحتها الإدارة: تغييرُ مدّة المنصّة لاحقاً لا يُنقصها.
             free_granted = free_granted OR NOT v_own,
             subscription_ended_at = NULL, updated_at = now()
       WHERE store_id = r.merchant_id;
      -- 🪤 `subscription` نوعٌ مسموحٌ في `notifications_type_check` (قِيس):
      --    قيدُ CHECK والكودُ الذي يكتبه ينحرفان بلا صوت، وثلاثةُ مسارات في
      --    هذه المنصّة لم تنجح ولا مرّة بسبب ذلك (v14.78).
      INSERT INTO public.notifications
        (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
      VALUES (r.merchant_id, '🎁 عوّضناك عن العطل', 'Service credit applied',
        CASE WHEN v_saved THEN 'حُفظ لك ' || public.taki_ar_days(p_days) || ' مجاناً تعويضاً عن العطل، لما بعد انتهاء اشتراكك من متجر التطبيقات.'
             ELSE 'أُضيف إلى فترتك ' || public.taki_ar_days(p_days) || ' تعويضاً عن العطل، فصارت تنتهي ' || taki_internal.day_text(v_after, 'ar') || '.' END
          || ' السبب: ' || v_reason || CASE WHEN s.state = 'ended' THEN E'\n' || taki_internal.next_text(CASE WHEN taki_internal.needs_verification(r.merchant_id) THEN 'verify_turn_on' ELSE 'turn_on' END, NULL, 'ar') ELSE '' END,
        CASE WHEN v_saved THEN 'We reserved ' || v_days_en || ' free of charge for you as a service credit, starting after your app store subscription ends.'
             ELSE 'We added ' || v_days_en || ' to your period as a service credit; it now ends on ' || taki_internal.day_text(v_after, 'en') || '.' END
          || ' Reason: ' || v_reason || CASE WHEN s.state = 'ended' THEN E'\n' || taki_internal.next_text(CASE WHEN taki_internal.needs_verification(r.merchant_id) THEN 'verify_turn_on' ELSE 'turn_on' END, NULL, 'en') ELSE '' END,
        'subscription',
        jsonb_build_object('audience','seller','actionUrl', CASE WHEN s.state <> 'ended' THEN '/subscription' WHEN taki_internal.needs_verification(r.merchant_id) THEN '/seller' ELSE '/seller?tab=products' END,
                           'action_url', CASE WHEN s.state <> 'ended' THEN '/subscription' WHEN taki_internal.needs_verification(r.merchant_id) THEN '/seller' ELSE '/seller?tab=products' END));
      v_done := v_done + 1;

    ELSE
      -- مبلغٌ مستحقّ: يُسجَّل ويُشعَر به، **ولا يُدَّعى أنه وصل**.
      INSERT INTO public.outage_credits
        (batch_id, merchant_id, kind, amount, status, reason, admin_id, expires_before)
      VALUES (v_batch, r.merchant_id, 'cash', round(p_amount,2), 'pending_cash', v_reason, v_me, v_before)
      ON CONFLICT (batch_id, merchant_id) DO NOTHING;
      IF NOT FOUND THEN v_skipped := v_skipped + 1; CONTINUE; END IF;

      v_money := trim(to_char(round(p_amount,2), 'FM999999990.00'));
      INSERT INTO public.notifications
        (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
      VALUES (r.merchant_id, '💸 تعويضٌ مستحقٌّ لك', 'A credit is due to you',
        'سجّلنا لك تعويضاً قدره ' || v_money || ' ر.س عن العطل، وسيصلك بالتحويل. السبب: ' || v_reason,
        'We recorded a ' || v_money || ' SAR credit for the outage; it will reach you by transfer. Reason: ' || v_reason,
        'subscription',
        jsonb_build_object('audience','seller','actionUrl','/subscription','action_url','/subscription'));
      v_done := v_done + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'batch_id', v_batch, 'kind', p_kind,
                            'granted', v_done, 'skipped', v_skipped, 'no_end', v_no_end, 'scope_count', v_n);
END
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
      INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
      SELECT u.id, '🚨 اشتراكات تعذّر تحديثها', '🚨 Some subscriptions could not be updated',
             'تعذّر تحديث اشتراك متاجر — عددها: ' || (v_res->>'failed') || '. بقية المتاجر حُدّثت، وتُعاد المحاولة تلقائياً. إن وصلك هذا التنبيه غداً أيضاً فأرسله لمن يتابع الموقع تقنياً.',
             'Some store subscriptions could not be updated — count: ' || (v_res->>'failed') || '. The others were updated and the job retries automatically. If you get this alert again tomorrow, forward it to whoever maintains the site.',
             'system', jsonb_build_object('audience', 'admin', 'kind', 'subscription_failed', 'code', v_res->>'why')
        FROM public.users u
       WHERE u.user_type = 'admin' AND u.deleted_at IS NULL AND COALESCE(u.is_super_admin, false)
         AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = u.id AND n.meta_data->>'kind' = 'subscription_failed'
                            AND n.created_at > now() - interval '20 hours');
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'taki_subscription_maintenance: تعذّر إشعارُ المدير (%)', SQLSTATE;
    END;
  END IF;
  RETURN v_res || jsonb_build_object('mode', CASE WHEN v_req THEN 'paid' ELSE 'free' END, 'caps', COALESCE((v_caps->>'updated')::int, 0));
END;
$function$;

CREATE OR REPLACE FUNCTION public.bot_get_subscription(p_telegram_id bigint, p_whatsapp_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_sid text; v_auto boolean;
BEGIN
  SELECT id INTO v_sid FROM users WHERE id = public._bot_uid(p_telegram_id, p_whatsapp_id) AND user_type IN ('seller','admin') AND deleted_at IS NULL LIMIT 1;
  IF v_sid IS NULL THEN RETURN jsonb_build_object('success',false,'error','not_seller'); END IF;
  SELECT auto_renew INTO v_auto FROM store_profiles WHERE store_id = v_sid;
  RETURN taki_internal.subscription_state(v_sid)
      || jsonb_build_object('success', true, 'auto_renew', COALESCE(v_auto, true), 'active', ensure_active_subscription(v_sid));
END; $function$;

CREATE OR REPLACE FUNCTION public._bot_profile(v_user users)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  RETURN jsonb_build_object(
    'id', v_user.id, 'name', v_user.name, 'phone', v_user.phone,
    'user_type', v_user.user_type, 'shop', v_user.shop,
    'is_suspended', COALESCE(v_user.is_suspended, false),
    'is_super_admin', COALESCE(v_user.is_super_admin, false),
    'admin_permissions', COALESCE(v_user.admin_permissions, ARRAY[]::text[]),
    'lat', v_user.lat,
    'lng', v_user.lng,
    'bot_lang', COALESCE(v_user.bot_lang, 'ar')
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.bot_get_seller_stats(p_telegram_id bigint, p_whatsapp_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_sid text; v_shop text; v_today bigint;
  v_total int; v_today_n int; v_pending int; v_active int; v_rev numeric; v_sub jsonb;
BEGIN
  SELECT id, shop INTO v_sid, v_shop FROM users WHERE id = public._bot_uid(p_telegram_id, p_whatsapp_id) AND user_type IN ('seller','admin') AND deleted_at IS NULL LIMIT 1;
  IF v_sid IS NULL THEN RETURN NULL; END IF;
  v_today := (EXTRACT(EPOCH FROM date_trunc('day', NOW() AT TIME ZONE 'Asia/Riyadh')) * 1000)::bigint;
  SELECT COUNT(*) INTO v_total   FROM bookings WHERE store_id = v_sid;
  SELECT COUNT(*) INTO v_today_n FROM bookings WHERE store_id = v_sid AND booked_at >= v_today;
  SELECT COUNT(*) INTO v_pending FROM bookings WHERE store_id = v_sid AND status IN ('pending','acknowledged');
  SELECT COUNT(*) INTO v_active  FROM deals WHERE store_id = v_sid AND status = 'active';
  SELECT COALESCE(SUM(d.discounted_price * b.booked_quantity),0) INTO v_rev
    FROM bookings b JOIN deals d ON d.id = b.deal_id WHERE b.store_id = v_sid AND b.status = 'completed';
  v_sub := taki_internal.subscription_state(v_sid);
  RETURN jsonb_build_object('shop', v_shop, 'total_bookings', v_total, 'today_bookings', v_today_n,
    'pending_bookings', v_pending, 'active_deals', v_active, 'total_revenue', v_rev,
    'subscription_state', v_sub->>'state', 'subscription_ends_at', v_sub->>'ends_at');
END; $function$;

CREATE OR REPLACE FUNCTION public.admin_revenue_forecast()
 RETURNS TABLE(monthly_expected numeric, paying_sellers integer, free_sellers integer, trial_sellers integer, expires_7d integer, expires_30d integer, avg_arpu numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF NOT is_admin() THEN
        RAISE EXCEPTION 'admin only';
    END IF;
    RETURN QUERY
    WITH st AS (
        SELECT s.state, s.ends_at, p.monthly
          FROM users u
          JOIN taki_internal.store_subscription s ON s.store_id = u.id
          LEFT JOIN taki_internal.paying_stores p ON p.store_id = u.id
         WHERE u.user_type = 'seller' AND u.deleted_at IS NULL AND COALESCE(u.is_suspended, FALSE) = FALSE
    )
    -- `trial_sellers` = من هم داخل مدّتهم المجّانيّة، و`free_sellers` = من لا يدفع ولا مدّةَ تجري له (الاسمان باقيان لأن الشاشات تقرؤهما).
    SELECT COALESCE(SUM(st.monthly), 0)::numeric,
           COUNT(st.monthly)::int,
           (COUNT(*) FILTER (WHERE st.monthly IS NULL AND st.state NOT IN ('free_period', 'ended')))::int,
           (COUNT(*) FILTER (WHERE st.state = 'free_period'))::int,
           (COUNT(*) FILTER (WHERE st.state IN ('paid', 'free_period') AND st.ends_at <= now() + INTERVAL '7 days'))::int,
           (COUNT(*) FILTER (WHERE st.state IN ('paid', 'free_period') AND st.ends_at <= now() + INTERVAL '30 days'))::int,
           COALESCE(ROUND(SUM(st.monthly) / NULLIF(COUNT(st.monthly), 0), 2), 0)::numeric
      FROM st;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_churned_subscribers(p_days integer DEFAULT 90, p_limit integer DEFAULT 100)
 RETURNS TABLE(store_id text, name text, shop text, phone text, plan text, ended_at timestamp with time zone, days_since_churn integer, last_amount numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF NOT is_admin() THEN
        RAISE EXCEPTION 'admin only';
    END IF;
    -- من انتهت مدّتُه وأُوقف ظهورُ عروضه، ولم يعد له حقٌّ منذئذ.
    RETURN QUERY
    SELECT u.id::TEXT, u.name::TEXT, u.shop::TEXT, u.phone::TEXT,
           (CASE WHEN pay.net > 0 THEN 'paid' ELSE 'free_period' END)::TEXT,
           s.ended_at,
           GREATEST(0, EXTRACT(DAY FROM (now() - s.ended_at))::INT),
           COALESCE(pay.net, 0)
      FROM taki_internal.store_subscription s
      JOIN store_profiles sp ON sp.store_id = s.store_id
      JOIN users u ON u.id = s.store_id
     -- آخرُ ما دفعه: باقةٌ منّا سُجّل مبلغُها، أو دفعةٌ — أيُّهما أحدث، ولو تلتها أيّامٌ مجّانيّة.
     CROSS JOIN LATERAL (SELECT (SELECT q.net FROM (
               SELECT taki_internal.paid_amount(sp.subscription_amount, sp.discount_percentage) AS net, sp.subscription_expires_at AS till
               UNION ALL
               SELECT p.amount, COALESCE(p.period_end, p.paid_at) FROM public.subscription_payments p WHERE p.merchant_id = s.store_id AND p.status = 'paid') q
              WHERE q.net > 0 ORDER BY q.till DESC NULLS LAST LIMIT 1) AS net) pay
     WHERE s.state = 'ended' AND s.ended_at >= now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 90), 1), 3650))
       AND u.user_type = 'seller' AND u.deleted_at IS NULL AND COALESCE(u.is_suspended, FALSE) = FALSE
     ORDER BY s.ended_at DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 1000);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_subscription_timeline(p_limit integer DEFAULT 200)
 RETURNS TABLE(store_id text, name text, shop text, phone text, plan text, started_at timestamp with time zone, expires_at timestamp with time zone, days_remaining integer, amount numeric, discount numeric, net_amount numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF NOT is_admin() THEN
        RAISE EXCEPTION 'admin only';
    END IF;
    -- `plan` حالةُ الاشتراك كما في كلّ الشاشات (exempt · paid · free_all · waiting · free_period · ended).
    RETURN QUERY
    SELECT u.id::TEXT, u.name::TEXT, u.shop::TEXT, u.phone::TEXT, s.state::TEXT,
           CASE WHEN s.state IN ('exempt', 'paid') THEN sp.subscription_started_at END,
           s.ends_at,
           CASE WHEN s.state IN ('paid', 'free_period') THEN taki_internal.days_until(s.ends_at) END,
           COALESCE(p.amount, 0)::NUMERIC,
           COALESCE(sp.discount_percentage, 0)::NUMERIC,
           COALESCE(p.amount, 0)::NUMERIC
      FROM taki_internal.store_subscription s
      JOIN store_profiles sp ON sp.store_id = s.store_id
      JOIN users u ON u.id = s.store_id
      LEFT JOIN taki_internal.paying_stores p ON p.store_id = s.store_id
     WHERE u.user_type = 'seller' AND u.deleted_at IS NULL AND COALESCE(u.is_suspended, FALSE) = FALSE
     ORDER BY CASE WHEN s.state IN ('paid', 'free_period') THEN s.ends_at END ASC NULLS LAST, u.created_at DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 1000);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_subscription_lifecycle()
 RETURNS TABLE(status text, cnt integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF NOT is_admin() THEN
        RAISE EXCEPTION 'admin only';
    END IF;
    RETURN QUERY
    SELECT COALESCE(s.state, 'waiting')::TEXT, COUNT(*)::INT
      FROM users u
      LEFT JOIN taki_internal.store_subscription s ON s.store_id = u.id
     WHERE u.user_type = 'seller' AND u.deleted_at IS NULL
     GROUP BY COALESCE(s.state, 'waiting')
     ORDER BY COUNT(*) DESC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_subscription_growth(p_months integer DEFAULT 12)
 RETURNS TABLE(month_key text, month_label text, new_subs integer, churned_subs integer, net_change integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF NOT is_admin() THEN
        RAISE EXCEPTION 'admin only';
    END IF;
    RETURN QUERY
    WITH months AS (
        SELECT date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh') - make_interval(months => n) AS m
        FROM generate_series(0, GREATEST(p_months, 1) - 1) AS n
    ),
    -- مشتركٌ جديد = أوّلُ دفعةٍ له. وانتهى = أُوقف ظهورُه بعد أن كان يدفع. والشهرُ بتوقيت الرياض.
    news AS (
        SELECT date_trunc('month', f.first_paid AT TIME ZONE 'Asia/Riyadh') AS m, COUNT(*) AS cnt FROM taki_internal.first_payments f GROUP BY 1
    ),
    churns AS (
        SELECT date_trunc('month', sp.subscription_ended_at AT TIME ZONE 'Asia/Riyadh') AS m, COUNT(*) AS cnt
          FROM store_profiles sp JOIN taki_internal.first_payments f ON f.store_id = sp.store_id
         WHERE sp.subscription_ended_at IS NOT NULL
         GROUP BY 1
    )
    SELECT to_char(months.m, 'YYYY-MM')::TEXT,
           to_char(months.m, 'Mon YY')::TEXT,
           COALESCE(news.cnt, 0)::INT,
           COALESCE(churns.cnt, 0)::INT,
           (COALESCE(news.cnt, 0) - COALESCE(churns.cnt, 0))::INT
    FROM months
    LEFT JOIN news   ON news.m   = months.m
    LEFT JOIN churns ON churns.m = months.m
    ORDER BY months.m ASC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_range_summary(p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS TABLE(new_buyers integer, new_sellers integer, new_users integer, bookings integer, completed_bookings integer, cancelled_bookings integer, gmv numeric, new_subscriptions integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden: admin only'; END IF;
  RETURN QUERY
    SELECT
      (SELECT count(*) FROM users u    WHERE u.user_type = 'buyer'  AND u.created_at >= p_from AND u.created_at < p_to)::int,
      (SELECT count(*) FROM users u    WHERE u.user_type = 'seller' AND u.created_at >= p_from AND u.created_at < p_to)::int,
      (SELECT count(*) FROM users u    WHERE u.created_at >= p_from AND u.created_at < p_to)::int,
      (SELECT count(*) FROM bookings b WHERE b.created_at >= p_from AND b.created_at < p_to)::int,
      (SELECT count(*) FROM bookings b WHERE b.status = 'completed' AND b.created_at >= p_from AND b.created_at < p_to)::int,
      (SELECT count(*) FROM bookings b WHERE b.status = 'cancelled' AND b.created_at >= p_from AND b.created_at < p_to)::int,
      COALESCE((SELECT sum(d.discounted_price * b.booked_quantity) FROM bookings b JOIN deals d ON d.id = b.deal_id WHERE b.created_at >= p_from AND b.created_at < p_to), 0),
      (SELECT count(*) FROM taki_internal.first_payments f
        WHERE f.first_paid >= p_from AND f.first_paid < p_to)::int;
END $function$;

CREATE OR REPLACE FUNCTION public.get_live_stats(p_minutes integer DEFAULT 5)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_caller_role TEXT;
    v_threshold TIMESTAMPTZ;
    result JSONB;
BEGIN
    SELECT user_type INTO v_caller_role FROM users WHERE id = auth.uid()::text;
    IF v_caller_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Admin only';
    END IF;

    v_threshold := NOW() - (p_minutes || ' minutes')::INTERVAL;

    SELECT jsonb_build_object(
        'active_users',   (SELECT COUNT(DISTINCT user_id)::INT FROM user_sessions WHERE last_seen_at > v_threshold),
        'active_buyers',  (SELECT COUNT(DISTINCT user_id)::INT FROM user_sessions WHERE user_type = 'buyer'  AND last_seen_at > v_threshold),
        'active_sellers', (SELECT COUNT(DISTINCT user_id)::INT FROM user_sessions WHERE user_type = 'seller' AND last_seen_at > v_threshold),
        'bookings_today', (SELECT COUNT(*)::INT FROM bookings WHERE created_at >= NOW()::DATE),
        'bookings_hour',  (SELECT COUNT(*)::INT FROM bookings WHERE created_at > NOW() - INTERVAL '1 hour'),
        'bookings_5min',  (SELECT COUNT(*)::INT FROM bookings WHERE created_at > NOW() - INTERVAL '5 minutes'),
        'new_users_today',(SELECT COUNT(*)::INT FROM users    WHERE created_at >= NOW()::DATE),
        -- v14.33 — كانت تعدّ المحذوفين، بينما «إدارة المشترين» تستبعدهم.
        -- فالزرّ في الرئيسية يقول عدداً والقائمة التي يفتحها تعرض أقلّ منه.
        'total_users',    (SELECT COUNT(*)::INT FROM users WHERE deleted_at IS NULL),
        'total_buyers',   (SELECT COUNT(*)::INT FROM users WHERE user_type = 'buyer'  AND deleted_at IS NULL),
        'total_sellers',  (SELECT COUNT(*)::INT FROM users WHERE user_type = 'seller' AND deleted_at IS NULL),
        -- «النشطة» كانت تشمل `paused` لأن الشرط نفيٌ لحالتين فقط، ومجال
        -- الحالات أربع. الإثبات أوضح من النفي.
        'active_deals',   (SELECT COUNT(*)::INT FROM deals  WHERE status = 'active'),
        'paying_sellers', (SELECT COUNT(*)::INT FROM taki_internal.paying_stores),
        'mrr',            (SELECT COALESCE(SUM(p.monthly), 0)::NUMERIC FROM taki_internal.paying_stores p),
        'as_of',          NOW()
    ) INTO result;

    RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.admin_ai_analyst(p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    d int := GREATEST(7, LEAST(365, COALESCE(p_days, 30)));
    since timestamptz := now() - (GREATEST(7, LEAST(365, COALESCE(p_days, 30)))::text || ' days')::interval;
    res jsonb;
BEGIN
    IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden: admin only'; END IF;

    SELECT jsonb_build_object(
      'generated_at', now(),
      'days', d,

      'peak_hours', (
        SELECT COALESCE(jsonb_agg(jsonb_build_object('h', h, 'n', n) ORDER BY h), '[]'::jsonb)
        FROM (SELECT extract(hour FROM created_at AT TIME ZONE 'Asia/Riyadh')::int h, count(*) n
              FROM bookings WHERE created_at >= since GROUP BY 1) t),
      'peak_days', (
        SELECT COALESCE(jsonb_agg(jsonb_build_object('dow', dow, 'n', n) ORDER BY dow), '[]'::jsonb)
        FROM (SELECT extract(dow FROM created_at AT TIME ZONE 'Asia/Riyadh')::int dow, count(*) n
              FROM bookings WHERE created_at >= since GROUP BY 1) t),

      'funnel', (
        SELECT jsonb_build_object(
          'deal_views',  (SELECT count(*) FROM analytics_events WHERE kind='deal_view'  AND created_at >= since),
          'store_views', (SELECT count(*) FROM analytics_events WHERE kind='store_view' AND created_at >= since),
          'bookings',    (SELECT count(*) FROM bookings WHERE created_at >= since),
          'completed',   (SELECT count(*) FROM bookings WHERE created_at >= since AND status='completed'),
          'cancelled',   (SELECT count(*) FROM bookings WHERE created_at >= since AND status IN ('cancelled','canceled','expired'))
        )),

      'monthly', (
        SELECT COALESCE(jsonb_agg(row_to_json(m)::jsonb ORDER BY m.mon), '[]'::jsonb) FROM (
          SELECT to_char(gs, 'YYYY-MM') mon,
            (SELECT count(*) FROM users u WHERE u.user_type='seller' AND u.deleted_at IS NULL AND date_trunc('month', u.created_at AT TIME ZONE 'Asia/Riyadh') = gs) new_sellers,
            (SELECT count(*) FROM users u WHERE u.user_type='buyer'  AND u.deleted_at IS NULL AND date_trunc('month', u.created_at AT TIME ZONE 'Asia/Riyadh') = gs) new_buyers,
            (SELECT count(*) FROM bookings b WHERE date_trunc('month', b.created_at AT TIME ZONE 'Asia/Riyadh') = gs) bookings,
            (SELECT COALESCE(sum(p.amount),0) FROM subscription_payments p WHERE p.status='paid' AND date_trunc('month', p.paid_at AT TIME ZONE 'Asia/Riyadh') = gs) revenue
          FROM generate_series(date_trunc('month', (now() AT TIME ZONE 'Asia/Riyadh') - interval '5 months'),
                               date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh'), interval '1 month') gs
        ) m),

      'seasonal', (
        SELECT COALESCE(jsonb_agg(row_to_json(m)::jsonb ORDER BY m.mon), '[]'::jsonb) FROM (
          SELECT to_char(date_trunc('month', b.created_at AT TIME ZONE 'Asia/Riyadh'), 'YYYY-MM') mon, count(*) bookings
          FROM bookings b WHERE b.created_at >= now() - interval '12 months' GROUP BY 1
        ) m),

      'renewals', (
        SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb ORDER BY r.mon), '[]'::jsonb) FROM (
          SELECT to_char(date_trunc('month', p.period_end AT TIME ZONE 'Asia/Riyadh'), 'YYYY-MM') mon,
                 count(*) expired,
                 count(*) FILTER (WHERE EXISTS (
                   SELECT 1 FROM subscription_payments p2
                   WHERE p2.merchant_id = p.merchant_id AND p2.status='paid'
                     AND p2.period_start > p.period_start
                     AND p2.period_start <= p.period_end + interval '21 days'
                 )) renewed
          FROM subscription_payments p
          WHERE p.status='paid' AND p.period_end >= now() - interval '6 months' AND p.period_end <= now()
          GROUP BY 1
        ) r),

      'sellers', (
        SELECT COALESCE(jsonb_agg(row_to_json(s)::jsonb), '[]'::jsonb) FROM (
          SELECT u.id, COALESCE(NULLIF(btrim(u.shop),''), u.name) shop,
                 -- مدينة التاجر = المدينة الأكثر تكراراً في عروضه
                 (SELECT dl.city FROM deals dl WHERE dl.store_id=u.id AND COALESCE(btrim(dl.city),'') <> ''
                   GROUP BY dl.city ORDER BY count(*) DESC LIMIT 1) city,
                 u.created_at, u.last_active_at,
                 ss.state plan, ss.ends_at expires_at,
                 (SELECT count(*) FROM deals dl WHERE dl.store_id=u.id AND dl.status='active') active_deals,
                 (SELECT count(*) FROM deals dl WHERE dl.store_id=u.id AND dl.status<>'active') inactive_deals,
                 (SELECT count(*) FROM bookings b WHERE b.store_id=u.id AND b.created_at >= now() - interval '30 days') bookings_30,
                 (SELECT count(*) FROM bookings b WHERE b.store_id=u.id AND b.created_at >= now() - interval '60 days' AND b.created_at < now() - interval '30 days') bookings_prev30,
                 (SELECT count(*) FROM analytics_events e WHERE e.store_id=u.id AND e.kind='deal_view'  AND e.created_at >= now() - interval '30 days') deal_views_30,
                 (SELECT count(*) FROM analytics_events e WHERE e.store_id=u.id AND e.kind='store_view' AND e.created_at >= now() - interval '30 days') store_views_30,
                 (SELECT round(avg(r.score)::numeric, 1) FROM ratings r WHERE r.store_id=u.id AND r.deleted_at IS NULL) rating_avg,
                 (SELECT count(*) FROM ratings r WHERE r.store_id=u.id AND r.deleted_at IS NULL) rating_count,
                 (SELECT dl.category FROM deals dl LEFT JOIN bookings b2 ON b2.deal_id=dl.id
                   WHERE dl.store_id=u.id GROUP BY dl.category
                   ORDER BY count(b2.barcode) DESC NULLS LAST LIMIT 1) top_category,
                 (SELECT round(avg(COALESCE(array_length(dl.images,1),0))::numeric,1)
                   FROM deals dl WHERE dl.store_id=u.id AND dl.status='active') avg_images,
                 (SELECT count(*) FROM deals dl WHERE dl.store_id=u.id AND dl.status='active'
                   AND COALESCE(array_length(dl.images,1),0) <= 1) weak_image_deals,
                 (SELECT count(*) FROM deals dl WHERE dl.store_id=u.id AND dl.status='active'
                   AND length(COALESCE(dl.description,'')) < 20) weak_desc_deals,
                 COALESCE((u.working_hours->>'enabled')::boolean, false) has_hours
          FROM users u
          LEFT JOIN store_profiles sp ON sp.store_id = u.id
          LEFT JOIN taki_internal.store_subscription ss ON ss.store_id = u.id
          WHERE u.user_type IN ('seller','admin') AND u.deleted_at IS NULL AND u.is_suspended IS NOT TRUE
            AND (u.user_type='seller' OR COALESCE(NULLIF(btrim(u.shop),''),'') <> '')
        ) s),

      'cities', (
        SELECT COALESCE(jsonb_agg(row_to_json(c)::jsonb ORDER BY c.bookings DESC), '[]'::jsonb) FROM (
          SELECT COALESCE(NULLIF(btrim(dl.city),''),'غير محدد') city,
                 count(DISTINCT dl.id) FILTER (WHERE dl.status='active') deals,
                 count(b.barcode) bookings
          FROM deals dl LEFT JOIN bookings b ON b.deal_id = dl.id AND b.created_at >= since
          GROUP BY 1 ORDER BY count(b.barcode) DESC LIMIT 15
        ) c),
      'regions', (
        SELECT COALESCE(jsonb_agg(row_to_json(c)::jsonb ORDER BY c.bookings DESC), '[]'::jsonb) FROM (
          SELECT COALESCE(NULLIF(btrim(dl.region),''),'غير محدد') region,
                 count(DISTINCT dl.id) FILTER (WHERE dl.status='active') deals,
                 count(b.barcode) bookings
          FROM deals dl LEFT JOIN bookings b ON b.deal_id = dl.id AND b.created_at >= since
          GROUP BY 1 ORDER BY count(b.barcode) DESC LIMIT 13
        ) c),
      'categories', (
        SELECT COALESCE(jsonb_agg(row_to_json(c)::jsonb ORDER BY c.bookings DESC), '[]'::jsonb) FROM (
          SELECT COALESCE(NULLIF(btrim(dl.category),''),'other') category,
                 count(DISTINCT dl.id) FILTER (WHERE dl.status='active') deals,
                 count(b.barcode) bookings
          FROM deals dl LEFT JOIN bookings b ON b.deal_id = dl.id AND b.created_at >= since
          GROUP BY 1 ORDER BY count(b.barcode) DESC LIMIT 20
        ) c),
      'malls', (
        SELECT COALESCE(jsonb_agg(row_to_json(m)::jsonb ORDER BY m.bookings DESC), '[]'::jsonb) FROM (
          SELECT COALESCE(l.name, dl.custom_location_name, 'غير محدد') mall,
                 count(DISTINCT dl.id) FILTER (WHERE dl.status='active') deals,
                 count(b.barcode) bookings
          FROM deals dl
          LEFT JOIN locations l ON l.id = dl.location_id
          LEFT JOIN bookings b ON b.deal_id = dl.id AND b.created_at >= since
          GROUP BY 1 ORDER BY count(b.barcode) DESC LIMIT 12
        ) m),

      -- مدن نشاط المشترين = أين يحجزون فعلاً
      'buyers_by_city', (
        SELECT COALESCE(jsonb_agg(row_to_json(t)::jsonb ORDER BY t.buyers DESC), '[]'::jsonb) FROM (
          SELECT COALESCE(NULLIF(btrim(dl.city),''),'غير محدد') city,
                 count(DISTINCT b.user_id) buyers, count(*) bookings
          FROM bookings b JOIN deals dl ON dl.id = b.deal_id
          WHERE b.created_at >= now() - interval '90 days'
          GROUP BY 1 ORDER BY 2 DESC LIMIT 15
        ) t),

      'content', (
        SELECT jsonb_build_object(
          'active_deals', count(*),
          'no_image',  count(*) FILTER (WHERE COALESCE(array_length(images,1),0) = 0),
          'one_image', count(*) FILTER (WHERE COALESCE(array_length(images,1),0) = 1),
          'no_desc',   count(*) FILTER (WHERE length(COALESCE(description,'')) < 20)
        ) FROM deals WHERE status='active'),

      'buyers', (
        SELECT jsonb_build_object(
          'total',      (SELECT count(*) FROM users WHERE user_type='buyer' AND deleted_at IS NULL),
          'active_30',  (SELECT count(DISTINCT b.user_id) FROM bookings b WHERE b.created_at >= now() - interval '30 days'),
          'with_booking', (SELECT count(DISTINCT b.user_id) FROM bookings b),
          'repeaters',  (SELECT count(*) FROM (SELECT b.user_id FROM bookings b GROUP BY b.user_id HAVING count(*) >= 2) t),
          'dormant_30', (SELECT count(*) FROM users u WHERE u.user_type='buyer' AND u.deleted_at IS NULL
                           AND COALESCE(u.last_active_at, u.created_at) < now() - interval '30 days')
        ))
    ) INTO res;
    RETURN res;
END $function$;

DROP FUNCTION IF EXISTS public.admin_search_users(text, text, integer, integer);
CREATE OR REPLACE FUNCTION public.admin_search_users(p_query text DEFAULT ''::text, p_user_type text DEFAULT NULL::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(id text, name text, phone text, email text, user_type text, shop text, address text, is_suspended boolean, total_bookings integer, total_spent numeric, last_active_at timestamp with time zone, created_at timestamp with time zone, subscription_plan text, subscription_expires_at timestamp with time zone, subscription_amount numeric, discount_percentage numeric, sub_state text, sub_ends_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_caller_role TEXT;
    v_q TEXT;
    v_money boolean := (SELECT public.taki_admin_perm('action_view_finance'));   -- المبالغُ لمن تُعرض له وحده
BEGIN
  PERFORM public._admin_require_ctx();
    SELECT u.user_type INTO v_caller_role FROM users u WHERE u.id = auth.uid()::text;
    IF v_caller_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Admin only';
    END IF;

    v_q := '%' || COALESCE(p_query, '') || '%';

    RETURN QUERY
    SELECT u.id, u.name, u.phone, u.email, u.user_type, u.shop, u.address,
           COALESCE(u.is_suspended, FALSE),
           (SELECT COUNT(*)::int FROM bookings b WHERE b.user_id = u.id),
           -- v14.33 — `u.total_spent` عمودٌ ميّت: DEFAULT 0 ولا يكتبه أحد في
           -- المنصّة كلها (قِيس: صفر لكل الحسابات). فبطاقة المشتري كانت تقول
           -- «٠ ر.س مصروفة» مهما أنفق، ومرشّح «الأكثر إنفاقاً» يرتّب بقيمة
           -- ثابتة فلا يرتّب. المصدر الصحيح هو الإجمالي المُجمَّد على الحجز.
           public.taki_user_spend(u.id),
           u.last_active_at, u.created_at,
           sp.subscription_plan,
           sp.subscription_expires_at,
           -- سعرُ الباقة عن ثلاثين يوماً: شاشةُ التجّار تكتبه «ر.س/شهر» وتجمعه، والباقةُ
           -- قد تكون أسبوعاً أو سنة. (المبلغُ كما سُجِّل يبقى في صفّه لا يُمسّ.)
           CASE WHEN v_money THEN round(sp.subscription_amount * 30.0 / GREATEST(COALESCE(sp.package_days, 30), 1), 2) END,
           CASE WHEN v_money THEN sp.discount_percentage::numeric END,
           CASE WHEN u.user_type = 'admin' AND sp.store_id IS NOT NULL THEN 'exempt'
                WHEN u.user_type = 'seller' THEN COALESCE((SELECT s.state FROM taki_internal.store_subscription s WHERE s.store_id = u.id), 'waiting') END,
           CASE WHEN u.user_type = 'seller' THEN (SELECT s.ends_at FROM taki_internal.store_subscription s WHERE s.store_id = u.id) END
    FROM users u
    LEFT JOIN store_profiles sp ON sp.store_id = u.id
    WHERE (u.deleted_at IS NULL)
      AND (
        p_user_type IS NULL
        OR u.user_type = p_user_type
        OR (p_user_type = 'buyer' AND u.user_type <> 'seller'
            AND EXISTS (SELECT 1 FROM bookings b WHERE b.user_id = u.id))
      )
      AND (
        p_query = '' OR
        u.name  ILIKE v_q OR
        u.phone ILIKE v_q OR
        u.email ILIKE v_q OR
        u.shop  ILIKE v_q OR
        u.address ILIKE v_q
      )
    ORDER BY u.created_at DESC
    LIMIT p_limit OFFSET p_offset;
END $function$;

CREATE OR REPLACE FUNCTION public.taki_iap_apply(p_store_id text, p_platform text, p_product_id text, p_purchase_key text, p_latest_txn text, p_expires_at timestamp with time zone, p_environment text, p_auto_renew boolean, p_event text, p_raw jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_pkg_id  integer;
  v_owner   text;
  v_pkg     jsonb;
  v_max     integer;
  v_days    integer;
  v_net     numeric;
  v_ends    timestamptz;
  v_prev    public.store_iap_subscriptions;
  v_ended   timestamptz;
  v_pay_id  text;
  v_plan_id text;
  v_env     text := COALESCE(p_environment, 'Production');
  -- «مهلةُ السداد» في جوجل: رُفض تحصيلُ التجديد، والحقُّ باقٍ أيّاماً حتى يُصلح صاحبُه وسيلةَ دفعه.
  v_grace   boolean := COALESCE(p_raw->>'subscriptionState', '') = 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD';
  v_back    boolean := COALESCE(p_event LIKE 'REFUND_REVERSED%', false);   -- ألغت أبل استردادَه: العمليّةُ نفسُها حيّةٌ من جديد
  v_older   boolean := false;
  v_again   boolean;    -- تجديدٌ للباقة نفسِها بلا انقطاع
  v_off     boolean;    -- أُوقف التجديدُ الآن
  v_row     public.store_iap_subscriptions;
BEGIN
  IF NOT public.taki_is_system_caller() THEN
    RAISE EXCEPTION 'IAP_SERVER_ONLY' USING HINT = 'IAP_SERVER_ONLY';
  END IF;
  IF p_platform NOT IN ('apple', 'google') THEN
    RAISE EXCEPTION 'IAP_BAD_PLATFORM' USING HINT = 'IAP_BAD_PLATFORM';
  END IF;
  IF COALESCE(p_purchase_key, '') = '' THEN
    RAISE EXCEPTION 'IAP_NO_KEY' USING HINT = 'IAP_NO_KEY';
  END IF;

  -- 🔴 بيئةُ الاختبار لا تُفعّل اشتراكاً حقيقياً ولا تكتب دفعةً «مدفوعة».
  --    و`appleLookup` تسقط إلى خادم الاختبار عند ٤٠٤ وهو **المسارُ الطبيعيّ**
  --    لشراء اختبار — فبلا هذا الفحص كان شراءُ سَندبوكس يمنح باقةً مجّاناً
  --    ويُدرج إيراداً وهمياً في التقارير والإقرار الضريبيّ.
  IF v_env = 'Sandbox'
     AND COALESCE((SELECT value::text FROM public.platform_settings
                    WHERE key = 'iap_allow_sandbox'), 'false') <> 'true' THEN
    RETURN jsonb_build_object('success', false, 'error', 'sandbox_not_allowed',
      'hint', 'يُفعَّل عمداً بمفتاح iap_allow_sandbox للاختبار وحده');
  END IF;

  SELECT (kv.value->>'package_id')::int INTO v_pkg_id
    FROM public.platform_settings ps, LATERAL jsonb_each(ps.value) AS kv
   WHERE ps.key = 'iap_products' AND kv.key = p_product_id
   LIMIT 1;
  IF v_pkg_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'unmapped_product',
      'product_id', p_product_id,
      'hint', 'يُضاف المعرّف بـ scripts/iap-wire-products.js');
  END IF;

  -- الباقةُ كما هي في الكتالوج، ولو أخفتها الإدارة: من دفع في متجره يأخذ ما دفع ثمنه.
  v_pkg  := taki_internal.package_of(v_pkg_id);
  v_max  := GREATEST(COALESCE((v_pkg->>'max')::int, taki_internal.default_location_cap()), 1);
  v_days := LEAST(GREATEST(COALESCE((v_pkg->>'durationDays')::int, 30), 1), 730);
  v_net  := COALESCE(taki_internal.package_net(v_pkg), 0);
  v_ends := COALESCE(p_expires_at, now() + make_interval(days => v_days));

  -- القفلُ على الشراء ولو لم يُكتب صفُّه بعد: إشعاران معاً لا يكتب ثانيهما فوق ما لم يره، ولا تخرج عنه رسالتان.
  PERFORM pg_advisory_xact_lock(hashtextextended('iap:' || p_platform || ':' || p_purchase_key, 0));
  SELECT * INTO v_prev FROM public.store_iap_subscriptions
   WHERE platform = p_platform AND purchase_key = p_purchase_key FOR UPDATE;
  v_owner := v_prev.store_id;

  -- 🔴 والمالكُ لا يُستبدل صامتاً. الحمايةُ صحيحة (لا يُسند شراءُ تاجرٍ
  --    لآخر)، لكنّ ردَّ «نجاح» لمن لم يُفعَّل له شيء **كذب**: تُعرض له
  --    «✅ تم تفعيل اشتراكك» ويبقى بلا اشتراك. يُقال له الحقيقةُ برمزٍ صريح.
  --    🪤 و`p_store_id IS NULL` مسارُ الإشعار (لا هويّةَ فيه) فيُقرأ المالك.
  IF p_store_id IS NOT NULL AND v_owner IS NOT NULL AND v_owner <> p_store_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'owned_by_another_account',
      'hint', 'هذا الشراءُ مسجَّلٌ لحسابٍ آخر — سجّل الدخول بذلك الحساب');
  END IF;

  v_older := v_prev.id IS NOT NULL AND taki_internal.app_report_is_older(p_raw, v_ends, v_prev.raw, v_prev.expires_at);
  -- أوقف التجديدَ وهو في مهلة السداد: لم يُحصَّل منه شيء، فتبقى المهلةُ مهلة — إلّا إن امتدّت فترتُه (حُصّل ثمّ أوقفه).
  v_grace := v_grace OR (NOT v_older AND v_prev.status = 'grace' AND COALESCE(p_raw->>'subscriptionState', '') = 'SUBSCRIPTION_STATE_CANCELED'
                         AND v_ends <= v_prev.expires_at + interval '2 days');
  -- مبلغٌ رُدّ لصاحبه لا يُحييه إيصالُه نفسُه ولا ما قبله. ومن اشترى بعده فعمليّتُه غيرُها، ولو كانت أقصر.
  IF v_prev.status = 'revoked' AND NOT v_back
     AND (v_older OR COALESCE(p_latest_txn, p_purchase_key) = COALESCE(v_prev.latest_txn_id, v_prev.purchase_key)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'revoked');
  END IF;
  v_owner := COALESCE(v_prev.store_id, p_store_id);
  SELECT subscription_ended_at INTO v_ended FROM public.store_profiles WHERE store_id = v_owner;

  INSERT INTO public.store_iap_subscriptions AS i (
    store_id, platform, product_id, package_id, max_branches, purchase_key, latest_txn_id,
    environment, status, expires_at, auto_renew, last_event, last_event_at, raw)
  VALUES (p_store_id, p_platform, p_product_id, v_pkg_id, v_max, p_purchase_key, p_latest_txn,
          v_env, CASE WHEN v_grace THEN 'grace' ELSE 'active' END, v_ends, COALESCE(p_auto_renew, true),
          p_event, now(), COALESCE(p_raw, '{}'::jsonb))
  ON CONFLICT (platform, purchase_key) DO UPDATE SET
    store_id      = COALESCE(i.store_id, EXCLUDED.store_id),
    product_id    = EXCLUDED.product_id,
    package_id    = EXCLUDED.package_id,
    -- تعديلُ الكتالوج لا يُنقص من اشتراكٍ يُدفع ثمنُه.
    max_branches  = CASE WHEN i.package_id = EXCLUDED.package_id THEN GREATEST(i.max_branches, EXCLUDED.max_branches) ELSE EXCLUDED.max_branches END,
    latest_txn_id = EXCLUDED.latest_txn_id,
    environment   = EXCLUDED.environment,
    status        = EXCLUDED.status,
    expires_at    = EXCLUDED.expires_at,
    auto_renew    = EXCLUDED.auto_renew,
    last_event    = EXCLUDED.last_event,
    last_event_at = now(),
    raw           = EXCLUDED.raw,
    updated_at    = now()
   -- خبرٌ عن فترةٍ أقدم ممّا نعرفه لا يكتب فوق الأحدث (تصل متأخّرةً وبلا ترتيب).
   WHERE NOT v_older;
  IF v_older AND v_prev.store_id IS NULL AND p_store_id IS NOT NULL THEN
    -- إيصالٌ قديمٌ عرّفنا بصاحب الشراء: يُربط به، وتبقى فترتُه الأحدث.
    UPDATE public.store_iap_subscriptions SET store_id = p_store_id, updated_at = now() WHERE id = v_prev.id;
  END IF;
  SELECT * INTO v_row FROM public.store_iap_subscriptions WHERE platform = p_platform AND purchase_key = p_purchase_key;

  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_owner',
      'hint', 'الشراءُ مسجَّلٌ بلا مالك — يربطه التاجر من التطبيق');
  END IF;

  -- 🔴 والفاتورةُ تُفحص **قبل** الإدراج لا بـ`ON CONFLICT DO NOTHING`: مشغّلُ
  --    `tr_invoice_no` يُسند `nextval` قبل كشف التعارض، و`nextval` لا يتراجع
  --    — فكلُّ إعادةِ إشعارٍ تحرق رقماً من تسلسلٍ ضريبيٍّ لا يُفترض أن فيه
  --    فجوة. وأبل تُعيد الإرسال أيّاماً، فالفجواتُ كانت ستتراكم.
  v_again  := v_prev.store_id IS NOT NULL AND v_prev.status NOT IN ('expired', 'revoked') AND v_prev.package_id = v_pkg_id AND v_ended IS NULL;
  v_pay_id := p_platform || ':' || COALESCE(p_latest_txn, p_purchase_key);
  IF v_back THEN
    UPDATE public.subscription_payments SET status = 'paid' WHERE id = v_pay_id AND status = 'refunded';
  END IF;
  -- وتحصيلٌ مرفوضٌ ليس دفعة: لا فاتورةَ له ولا إيراد.
  IF NOT v_grace AND NOT EXISTS (SELECT 1 FROM public.subscription_payments WHERE id = v_pay_id) THEN
    SELECT id INTO v_plan_id FROM public.subscription_plans
     WHERE code = 'premium' OR id = 'premium' LIMIT 1;
    INSERT INTO public.subscription_payments (
      id, merchant_id, plan_id, amount, currency, status, payment_method,
      gateway_provider, gateway_reference, branches_count, period_start, period_end,
      metadata, paid_at, created_at)
    VALUES (
      v_pay_id, v_owner, v_plan_id, v_net, 'SAR', 'paid',
      CASE p_platform WHEN 'apple' THEN 'apple_iap' ELSE 'google_play' END,
      CASE p_platform WHEN 'apple' THEN 'App Store' ELSE 'Google Play' END,
      COALESCE(p_latest_txn, p_purchase_key),
      v_max,
      -- الفترةُ التي دُفع عنها، لا لحظةُ وصول الخبر: شراءٌ يُسجَّل متأخّراً لا يبدو أقصرَ ممّا هو.
      v_ends - make_interval(days => v_days), v_ends,
      jsonb_build_object('platform', p_platform, 'product_id', p_product_id,
                         'environment', v_env, 'event', p_event,
                         'package_id', v_pkg_id,
                         'renewal', COALESCE(v_again, false),
                         'was_ended', v_ended IS NOT NULL,
                         'source', CASE p_platform WHEN 'apple' THEN 'app_store' ELSE 'play_store' END),
      now(), now());
  END IF;

  IF v_row.expires_at <= now() THEN
    RETURN jsonb_build_object('success', false, 'error', 'expiry_in_past', 'expires_at', v_row.expires_at);
  END IF;
  -- الحقُّ يُقرأ من جدول المشتريات نفسِه: لا تُمسّ باقةٌ منّا، ولا يضيع يومٌ دُفع. ورسالةٌ واحدةٌ لكلّ ما جدّ على الشراء.
  v_off := v_prev.store_id IS NOT NULL AND v_prev.auto_renew AND v_prev.status IN ('active', 'grace') AND NOT v_row.auto_renew;
  IF v_off THEN
    -- يُنظر في التنبيه إلى موعده من جديد: كان يتجدّد فلم يُنبَّه.
    UPDATE public.store_profiles SET last_expiry_warning_at = NULL WHERE store_id = v_owner AND last_expiry_warning_at >= now();
  END IF;
  BEGIN
    IF v_row.status = 'grace' THEN
      IF v_prev.status IS DISTINCT FROM 'grace' THEN
        PERFORM taki_internal.tell_store('sub_payment', v_owner, NULL, v_row.expires_at, false, v_row.package_id, v_row.max_branches);
      ELSIF v_off THEN
        PERFORM taki_internal.tell_store('sub_cancelled', v_owner, NULL, v_row.expires_at, false, v_row.package_id, v_row.max_branches);
      END IF;
    -- (ومن أصلح وسيلةَ دفعه في المهلة قد يعود برقم العمليّة نفسِه: خروجُه منها هو الخبر)
    ELSIF v_prev.store_id IS NULL OR (NOT v_older AND (v_prev.status IN ('expired', 'revoked', 'grace') OR v_row.latest_txn_id IS DISTINCT FROM v_prev.latest_txn_id)) THEN
      PERFORM taki_internal.tell_store(CASE WHEN v_again THEN 'sub_renewed' ELSE 'sub_new' END, v_owner,
        CASE WHEN v_ended IS NOT NULL THEN 'turn_on' WHEN NOT COALESCE(v_again, false) THEN 'details' WHEN v_row.auto_renew THEN 'renews_store' END,
        v_row.expires_at, false, v_row.package_id, v_row.max_branches, v_net, p_mail => false);   -- والبريدُ ومعه الفاتورةُ يُرسله مشغّلُ الدفعة
    ELSIF v_off THEN
      PERFORM taki_internal.tell_store('sub_cancelled', v_owner, NULL, v_row.expires_at, false, v_row.package_id, v_row.max_branches);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'taki_iap_apply: تعذّرت الرسالة (%)', SQLSTATE;
  END;
  RETURN jsonb_build_object('success', true, 'plan', 'premium', 'amount', v_net, 'net', v_net, 'days', v_days,
    'max_branches', v_row.max_branches, 'expires_at', v_row.expires_at, 'package_ar', v_pkg->>'ar', 'from_store_date', p_expires_at IS NOT NULL,
    'payment_id', v_pay_id, 'package_id', v_row.package_id, 'environment', v_env);
END $function$;

CREATE OR REPLACE FUNCTION public._taki_sub_payment_ok(p_uid text, p_package_id integer, p_net numeric)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(p_net, 0) <= 0 OR EXISTS (
    SELECT 1 FROM public.subscription_payments sp
     WHERE sp.merchant_id = p_uid
       AND sp.status = 'paid'
       -- 🔴 مرجعُ البوّابة شرطٌ لا تجميل: الدفعاتُ التي تكتبها الواجهةُ بعد
       --    المحاكاة تأتي **بلا مرجع**، فهي لا تُمرّر هذا الشرط أبداً.
       AND COALESCE(sp.gateway_reference, '') <> ''
       AND sp.amount >= p_net
       -- وما دُفع في متجر أبل أو جوجل صُرف هناك: لا يُصرف مرّةً ثانيةً على الموقع أو من البوت.
       AND COALESCE(sp.payment_method, '') NOT IN ('apple_iap', 'google_play')
       AND sp.created_at > now() - interval '2 hours');
$function$;

CREATE OR REPLACE FUNCTION public.tr_guard_user_privileges()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_touches_privilege boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- 🪤 `admin_permissions` عمودٌ `NOT NULL DEFAULT '{}'`، فهذا الشرطُ
    --    صادقٌ دائماً — وهو سلوكُ الإنتاج اليوم، أُبقي حرفياً. والأعمدةُ
    --    المضافةُ بعده للصحّة لا للسلوك (أثرُها صفر ما بقي الشرطُ أعلاه).
    v_touches_privilege :=
         NEW.user_type = 'admin'
      OR coalesce(NEW.is_super_admin, false)
      OR NEW.admin_permissions IS NOT NULL
      OR coalesce(NEW.is_suspended, false)
      OR coalesce(NEW.under_review, false)
      OR coalesce(NEW.is_anonymized, false)
      OR NEW.under_review_at      IS NOT NULL
      OR NEW.booking_banned_until IS NOT NULL
      OR NEW.booking_ban_reason   IS NOT NULL
      OR NEW.deleted_at           IS NOT NULL
      OR NEW.purge_after          IS NOT NULL
      OR NEW.anonymized_at        IS NOT NULL
      OR NEW.admin_notes          IS NOT NULL;
  ELSE
    v_touches_privilege :=
      -- الامتيازات (كما كانت)
         NEW.user_type            IS DISTINCT FROM OLD.user_type
      OR NEW.is_super_admin       IS DISTINCT FROM OLD.is_super_admin
      OR NEW.admin_permissions    IS DISTINCT FROM OLD.admin_permissions
      -- v15.79 — أعمدةُ الفرض: العقوبةُ والمراجعةُ والحذفُ والتجهيلُ
      OR NEW.is_suspended         IS DISTINCT FROM OLD.is_suspended
      OR NEW.under_review         IS DISTINCT FROM OLD.under_review
      OR NEW.under_review_at      IS DISTINCT FROM OLD.under_review_at
      OR NEW.booking_banned_until IS DISTINCT FROM OLD.booking_banned_until
      OR NEW.booking_ban_reason   IS DISTINCT FROM OLD.booking_ban_reason
      OR NEW.deleted_at           IS DISTINCT FROM OLD.deleted_at
      OR NEW.purge_after          IS DISTINCT FROM OLD.purge_after
      OR NEW.is_anonymized        IS DISTINCT FROM OLD.is_anonymized
      OR NEW.anonymized_at        IS DISTINCT FROM OLD.anonymized_at
      OR NEW.admin_notes          IS DISTINCT FROM OLD.admin_notes;
  END IF;

  -- كتابةٌ لا تمسّ شيئاً من ذلك تمرّ كما هي (فالحفظُ الجزئيّ للملفّ الشخصيّ
  -- ونداءُ «احفظ» مكرَّراً بنفس القيمة لا يُرفضان).
  IF NOT v_touches_privilege THEN
    RETURN NEW;
  END IF;

  -- المنادونَ الموثوقون: الدوالُّ الإداريّة (`DEFINER` ⇒ المالك)، والكرون
  -- (قِيس: `cron.job.username = supabase_admin` في الوظائف كلِّها)، ودورُ
  -- الخدمة. 🪤 يبقى `current_user` لأنّ هذه الدالّةَ `INVOKER` — ولو كانت
  -- `DEFINER` لصار الشرطُ صادقاً في كلّ نداءٍ ولم يمنع أحداً (v14.93).
  IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  -- الأدمنُ الأعلى يُدير الأدوار. (وبعد ⑦ صارت `is_super_admin()` ترفض
  -- الأدمنَ المحذوفَ ناعماً أيضاً.)
  IF public.is_super_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'forbidden: cannot create a privileged account'
      USING ERRCODE = '42501';
  END IF;

  -- v15.79 — الرفضُ الجديد **قبل** الذيل القديم، فلا يُمسّ الذيل.
  IF NEW.is_suspended         IS DISTINCT FROM OLD.is_suspended
  OR NEW.under_review         IS DISTINCT FROM OLD.under_review
  OR NEW.under_review_at      IS DISTINCT FROM OLD.under_review_at
  OR NEW.booking_banned_until IS DISTINCT FROM OLD.booking_banned_until
  OR NEW.booking_ban_reason   IS DISTINCT FROM OLD.booking_ban_reason
  OR NEW.deleted_at           IS DISTINCT FROM OLD.deleted_at
  OR NEW.purge_after          IS DISTINCT FROM OLD.purge_after
  OR NEW.is_anonymized        IS DISTINCT FROM OLD.is_anonymized
  OR NEW.anonymized_at        IS DISTINCT FROM OLD.anonymized_at
  OR NEW.admin_notes          IS DISTINCT FROM OLD.admin_notes THEN
    RAISE EXCEPTION 'forbidden: account enforcement fields are server-managed'
      USING ERRCODE = '42501';
  END IF;

  -- ── الذيلُ القديم، حرفياً: ترقيةُ المشتري تاجراً تبقى تعمل ─────────────
  IF NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin THEN
    RAISE EXCEPTION 'forbidden: is_super_admin is not self-editable'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.admin_permissions IS DISTINCT FROM OLD.admin_permissions THEN
    RAISE EXCEPTION 'forbidden: admin_permissions is not self-editable'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.user_type IS DISTINCT FROM OLD.user_type
     AND NEW.user_type NOT IN ('buyer', 'seller') THEN
    RAISE EXCEPTION 'forbidden: cannot grant yourself the % role', NEW.user_type
      USING ERRCODE = '42501';
  END IF;
  -- v17.45 — والتاجرُ لا يعود مشترياً بيده: لمتجره عروضٌ واشتراكٌ وطلبات، ولا شاشةَ تُرسل هذا.
  IF OLD.user_type = 'seller' AND NEW.user_type = 'buyer' THEN
    RAISE EXCEPTION 'forbidden: a store account cannot become a buyer account'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.bot_subscribe_plan(p_telegram_id bigint, p_package_id integer, p_whatsapp_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_sid text; v_dry jsonb; v_res jsonb; v_pkg jsonb; v_vat numeric;
BEGIN
  IF NOT public.bot_payments_enabled() THEN
    RETURN jsonb_build_object('success', false, 'error', 'free_mode');
  END IF;
  SELECT id INTO v_sid FROM users
   WHERE id = public._bot_uid(p_telegram_id, p_whatsapp_id)
     AND user_type IN ('seller','admin') AND deleted_at IS NULL LIMIT 1;
  IF v_sid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_seller');
  END IF;
  -- لا تبدأ باقةٌ وصاحبُها لا يستطيع النشر بعد: التوثيقُ أوّلاً.
  IF taki_internal.needs_verification(v_sid) AND NOT EXISTS (SELECT 1 FROM users WHERE id = v_sid AND user_type = 'admin') THEN
    RETURN jsonb_build_object('success', false, 'error', 'verify_first');
  END IF;
  v_dry := public._taki_apply_package_dry(p_package_id);
  IF NOT COALESCE((v_dry->>'success')::boolean, false) THEN
    RETURN jsonb_build_object('success', false, 'error',
      CASE v_dry->>'error' WHEN 'unknown_package' THEN 'bad_package'
                           WHEN 'package_inactive' THEN 'bad_package'
                           ELSE COALESCE(v_dry->>'error','bad_package') END);
  END IF;
  IF NOT public._taki_sub_payment_ok(v_sid, p_package_id, (v_dry->>'net')::numeric) THEN
    RETURN jsonb_build_object('success', false, 'error', 'payment_not_confirmed');
  END IF;
  v_res := public._taki_apply_package(v_sid, p_package_id, NULL, true);
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN RETURN v_res; END IF;
  SELECT pkg INTO v_pkg FROM public.platform_settings ps,
         LATERAL jsonb_array_elements(ps.value) AS pkg
   WHERE ps.key = 'location_packages' AND (pkg->>'id')::int = p_package_id LIMIT 1;
  SELECT CASE WHEN COALESCE((s.value->>'vat_enabled')::boolean, false)
               AND COALESCE((s.value->>'prices_include_vat')::boolean, true) = false
              THEN round((v_res->>'net')::numeric
                         * COALESCE(NULLIF(s.value->>'vat_rate','')::numeric, 15) / 100, 2)
              ELSE 0 END
    INTO v_vat
    FROM (SELECT value FROM public.platform_settings WHERE key = 'tax_settings'
          UNION ALL SELECT '{}'::jsonb LIMIT 1) s;
  RETURN jsonb_build_object('success', true, 'plan_ar', v_pkg->>'ar',
    'max_branches', (v_res->>'max_branches')::int, 'price', (v_res->>'net')::numeric,
    'expires_at', v_res->>'expires_at', 'days', (v_res->>'days')::int,
    'vat', v_vat, 'total', round((v_res->>'net')::numeric + v_vat, 2));
END $function$;

CREATE OR REPLACE FUNCTION public.admin_sync_package_limits()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_done    jsonb;
  v_special jsonb;
BEGIN
  PERFORM public._admin_require_ctx();
  -- يُطبّق ما حفظه المديرُ الأعلى في الباقات، فلا يناديها غيرُه.
  IF NOT (SELECT public.is_super_admin()) THEN
    RAISE EXCEPTION 'Admin only' USING ERRCODE = '42501';
  END IF;
  BEGIN
    PERFORM set_config('lock_timeout', '3s', true);
    v_done := taki_internal.sync_caps(500);
  EXCEPTION WHEN lock_not_available OR deadlock_detected THEN
    RAISE EXCEPTION 'تُكتب في اشتراكات المتاجر الآن تغييراتٌ أخرى. أعد المحاولة بعد لحظات.' USING ERRCODE = 'P0001', HINT = 'busy';
  END;

  -- وسقفٌ خاصٌّ وضعته الإدارةُ لمتجرٍ لا يتبع الباقات: يُقال بالاسم (أوّلُ خمسين، والعددُ كاملاً).
  SELECT COALESCE(jsonb_agg(jsonb_build_object('store_id', x.store_id, 'name', x.name, 'max_branches', x.max_branches) ORDER BY x.created_at) FILTER (WHERE x.n <= 50), '[]'::jsonb)
    INTO v_special
    FROM (SELECT sp.store_id, COALESCE(NULLIF(btrim(u.shop), ''), u.name) AS name, sp.max_branches, u.created_at, row_number() OVER (ORDER BY u.created_at, u.id) AS n
            FROM public.store_profiles sp JOIN public.users u ON u.id = sp.store_id
           WHERE sp.custom_branches IS NOT NULL AND u.deleted_at IS NULL AND u.user_type <> 'admin') x;

  RETURN jsonb_build_object('success', true, 'stores_updated', (v_done->>'updated')::int, 'default_updated', (v_done->>'default_updated')::int,
                            'default_cap', (v_done->>'default_cap')::int, 'more', (v_done->>'more')::boolean,
                            'stores_unbound', (SELECT count(*) FROM public.store_profiles sp JOIN public.users u ON u.id = sp.store_id
                                                WHERE sp.custom_branches IS NOT NULL AND u.deleted_at IS NULL AND u.user_type <> 'admin'),
                            'unbound', v_special);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_top_sellers(p_limit integer DEFAULT 20, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(id text, name text, shop text, phone text, deals_count integer, bookings_count integer, subscription_plan text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden: admin only'; END IF;
  RETURN QUERY
    SELECT t.id, t.name, t.shop, t.phone, t.deals_count, t.bookings_count,
           -- «مدفوع» من حاله الآن: من اشترك في متجر أبل أو جوجل لا يحمله صفُّ باقتنا
           CASE WHEN EXISTS (SELECT 1 FROM taki_internal.store_subscription s WHERE s.store_id = t.id AND s.state IN ('paid', 'exempt')) THEN 'premium' ELSE 'free' END
    FROM (
      SELECT u.id, u.name, u.shop, u.phone,
        count(DISTINCT d.id) FILTER (WHERE d.status IS NULL OR d.status <> 'deleted')::int AS deals_count,
        count(DISTINCT b.barcode) FILTER (
          WHERE b.barcode IS NOT NULL
            AND (p_from IS NULL OR b.created_at >= p_from)
            AND (p_to   IS NULL OR b.created_at <  p_to)
        )::int AS bookings_count
      FROM users u
      LEFT JOIN deals d ON d.store_id = u.id
      LEFT JOIN bookings b ON b.store_id = u.id
      WHERE u.user_type = 'seller'
      GROUP BY u.id, u.name, u.shop, u.phone
    ) t
    ORDER BY t.bookings_count DESC, t.deals_count DESC
    LIMIT GREATEST(1, COALESCE(p_limit, 20));
END $function$;

CREATE OR REPLACE FUNCTION public.freeze_deals_on_downgrade()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_max INT;
  r RECORD;
  v_keys TEXT[] := ARRAY[]::TEXT[];
  v_deal_keys TEXT[];
BEGIN
    IF NEW.max_branches IS NULL OR OLD.max_branches IS NULL
       OR NEW.max_branches >= OLD.max_branches THEN
      RETURN NEW;   -- ترقية أو بلا تغيير → لا شيء
    END IF;
    v_max := GREATEST(1, NEW.max_branches);

    -- (١) العروض التي تتجاوز السقف بذاتها
    UPDATE deals d
       SET status = 'paused', subscription_frozen = TRUE
     WHERE d.store_id = NEW.store_id
       AND d.status = 'active'
       AND (SELECT count(DISTINCT k)
              FROM public._taki_deal_loc_keys(d.location_id, d.map_lat, d.map_lng, d.locations) k) > v_max;

    -- (٢) اتحاد الباقي: نُبقي الأقدم ونوقف ما يدفع الاتحاد فوق السقف
    FOR r IN
      SELECT d.id,
             ARRAY(SELECT DISTINCT k
                     FROM public._taki_deal_loc_keys(d.location_id, d.map_lat, d.map_lng, d.locations) k) AS keys
        FROM deals d
       WHERE d.store_id = NEW.store_id AND d.status = 'active'
       ORDER BY d.created_at ASC NULLS FIRST, d.id ASC
    LOOP
      v_deal_keys := (SELECT array_agg(DISTINCT k) FROM unnest(v_keys || r.keys) k);
      IF COALESCE(array_length(v_deal_keys, 1), 0) > v_max THEN
        UPDATE deals SET status = 'paused', subscription_frozen = TRUE WHERE id = r.id;
      ELSE
        v_keys := v_deal_keys;   -- هذا العرض يسع داخل الباقة
      END IF;
    END LOOP;
  -- وعرضٌ تعذّر إيقافُه يُلغي الخفضَ كلَّه: لا ينزل السقفُ ويبقى ما زاد عليه ظاهراً بلا أن يعلم أحد. ولا يخفضه إلّا
  -- المهمّةُ (تُعيد في دورتها وتُبلّغ الإدارة) وأدواتُ الإدارة، فلا يتعطّل به دفعُ أحد.
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.taki_unfreeze_deals_within_cap(p_store_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_max        int;
  v_keys       text[] := ARRAY[]::text[];
  v_deal_keys  text[];
  r            record;
  v_unfrozen   int := 0;
  v_republished int := 0;
  -- لا يعود عرضٌ وحده لمتجرٍ لا يحقّ له النشرُ الآن: اشتراكٌ انتهى، أو توثيقٌ أو طريقةُ حسابٍ ناقصة.
  v_may        boolean := public.taki_publish_block(p_store_id) IS NULL AND public.ensure_active_subscription(p_store_id);
BEGIN
  SELECT max_branches INTO v_max FROM public.store_profiles WHERE store_id = p_store_id;
  IF v_max IS NULL OR v_max <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_cap');
  END IF;

  -- الأساس: مفاتيح ما هو **حيّ** اليوم (فروع نشطة + عروض نشطة) — هي ما يشغل
  -- الخانات فعلاً، ولا يُفكّ عرضٌ يدفع الاتحاد فوق السقف.
  SELECT COALESCE(array_agg(DISTINCT k), ARRAY[]::text[]) INTO v_keys
    FROM (
      SELECT k FROM public.deals d
        CROSS JOIN LATERAL public._taki_deal_loc_keys(d.location_id, d.map_lat, d.map_lng, d.locations) k
       WHERE d.store_id = p_store_id AND d.status = 'active'
      UNION ALL
      SELECT CASE WHEN b.location_id IS NOT NULL AND b.location_id <> 'other'
                   AND b.location_id NOT LIKE 'custom\_%' ESCAPE '\'
                  THEN 'loc:' || b.location_id
                  ELSE 'geo:' || ROUND(COALESCE(b.map_lat,0)::numeric,3)::text || ',' ||
                                 ROUND(COALESCE(b.map_lng,0)::numeric,3)::text END
        FROM public.store_branches b
       WHERE b.merchant_id = p_store_id AND COALESCE(b.is_active, true)
    ) t;

  FOR r IN
    SELECT d.id,
           ARRAY(SELECT DISTINCT k
                   FROM public._taki_deal_loc_keys(d.location_id, d.map_lat, d.map_lng, d.locations) k) AS keys,
           d.status
      FROM public.deals d
     WHERE d.store_id = p_store_id AND COALESCE(d.subscription_frozen, false)
     ORDER BY d.created_at ASC NULLS FIRST, d.id ASC
  LOOP
    -- العرض بذاته أكبر من السقف ⇒ يبقى مجمّداً (لا خانة تكفيه أصلاً)
    CONTINUE WHEN array_length(r.keys, 1) IS NOT NULL AND array_length(r.keys, 1) > v_max;

    v_deal_keys := ARRAY(SELECT DISTINCT x FROM unnest(v_keys || r.keys) x);
    CONTINUE WHEN array_length(v_deal_keys, 1) > v_max;

    v_keys := v_deal_keys;

    -- (١) تُفكّ العلامة دائماً: القرار يعود للتاجر.
    UPDATE public.deals SET subscription_frozen = false WHERE id = r.id;
    v_unfrozen := v_unfrozen + 1;

    -- (٢) ويُحاول الإحياء — وحارس النشر هو من يبتّ، لا نحن.
    IF v_may AND r.status = 'paused' THEN
      BEGIN
        UPDATE public.deals SET status = 'active' WHERE id = r.id;
        v_republished := v_republished + 1;
      EXCEPTION WHEN OTHERS THEN
        NULL;   -- اشتراكٌ غير فعّال أو حارسٌ آخر: يبقى موقوفاً بلا تجميد
      END;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'unfrozen', v_unfrozen,
                            'republished', v_republished, 'cap', v_max);
END $function$;

-- ═══ ⑥ ما على الخادم الآن ═══
-- كلُّ ما يُبدَّل أو يُحذف يُحفظ أوّلاً في جدول الاسترجاع (لا يقرؤه زائرٌ ولا مسجَّل ولا خدمة).
CREATE TABLE IF NOT EXISTS public.taki_restore_copies (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source     text NOT NULL,
    owner_id   text REFERENCES public.users(id) ON DELETE CASCADE,
    kind       text NOT NULL,
    payload    jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
-- تعريفُ دالّةٍ أو مهمّةٍ لا يخصّ حساباً. وما يخصّ متجراً يُكتب باسم صاحبه فيُمحى معه.
ALTER TABLE public.taki_restore_copies ALTER COLUMN owner_id DROP NOT NULL;
CREATE INDEX IF NOT EXISTS taki_restore_copies_owner_idx ON public.taki_restore_copies (owner_id);
ALTER TABLE public.taki_restore_copies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.taki_restore_copies FROM PUBLIC, anon, authenticated, service_role;

-- المرجعُ يُؤخذ والجداولُ مقفلةٌ (من أوّل المعاملة) ثمّ يُقارَن به.
SELECT set_config('taki.sub_notice', 'off', true) AS "الإشعارات أثناء الهجرة";

-- أعمدةُ الاشتراك في صفّ المتجر: ما تكتبه هذه الهجرةُ وحده. تُكتب هنا مرّةً ويقرؤها الفحصُ الأخير — وما عداها لا يتغيّر.
CREATE TEMP TABLE _v1745_columns ON COMMIT DROP AS
SELECT ARRAY['subscription_plan', 'subscription_started_at', 'subscription_expires_at', 'subscription_amount', 'discount_percentage', 'auto_renew',
             'last_expiry_warning_at', 'free_until', 'free_left', 'free_granted', 'free_notice_due', 'subscription_ended_at', 'max_branches',
             'package_branches', 'package_days', 'custom_branches', 'cap_due', 'updated_at'] AS mine;

-- ما كان لكلّ متجر: باقتُه وسقفُه وعروضُه الظاهرة، وكلُّ ما ليس من الاشتراك.
CREATE TEMP TABLE _v1745_before ON COMMIT DROP AS
SELECT sp.store_id, u.user_type = 'admin' AS is_admin,
       to_jsonb(sp) - (SELECT c.mine FROM _v1745_columns c) AS rest,
       sp.max_branches AS cap,
       (SELECT count(*) FROM public.deals d WHERE d.store_id = sp.store_id AND d.status = 'active') AS live_deals,
       -- أبعدُ حقٍّ له اليوم، من صفّه أو من الجدول القديم أو من متجر التطبيقات. وNULL: لا حقَّ يسري الآن.
       GREATEST(CASE WHEN lower(COALESCE(sp.subscription_plan, 'free')) NOT IN ('free', 'trial', 'expired')
                     THEN COALESCE(sp.subscription_expires_at, 'infinity'::timestamptz) END,
                (SELECT max(COALESCE(ms.current_period_end, ms.grant_expires_at, 'infinity'::timestamptz)) FROM public.merchant_subscriptions ms
                  WHERE ms.merchant_id = sp.store_id AND ms.status IN ('active', 'gifted'))) AS right_until
  FROM public.store_profiles sp JOIN public.users u ON u.id = sp.store_id;

-- 🔴 النقلُ مرّةً واحدة: إعادةُ الهجرة بعد أن يعمل النظامُ لا تُعيد إعفاءً أنهته الإدارة ولا تمحو مبلغَ من اشترك بعدها.
CREATE TEMP TABLE _v1745_move ON COMMIT DROP AS
SELECT sp.store_id FROM public.store_profiles sp
 WHERE NOT EXISTS (SELECT 1 FROM public.taki_restore_copies c WHERE c.source = 'v17.45' AND c.kind = 'moved');

INSERT INTO public.taki_restore_copies (source, owner_id, kind, payload)
SELECT 'v17.45', sp.store_id, 'subscription',
       jsonb_build_object('plan', sp.subscription_plan, 'started_at', sp.subscription_started_at, 'expires_at', sp.subscription_expires_at,
                          'amount', sp.subscription_amount, 'discount', sp.discount_percentage, 'warned_at', sp.last_expiry_warning_at,
                          'max_branches', sp.max_branches, 'package_id', sp.subscription_package_id, 'auto_renew', sp.auto_renew,
                          'canceled_at', sp.subscription_canceled_at)
  FROM public.store_profiles sp JOIN _v1745_move USING (store_id);
INSERT INTO public.taki_restore_copies (source, owner_id, kind, payload)
SELECT 'v17.45', ms.merchant_id, 'merchant_subscription', to_jsonb(ms)
  FROM public.merchant_subscriptions ms JOIN _v1745_move m ON m.store_id = ms.merchant_id;
INSERT INTO public.taki_restore_copies (source, kind, payload)
SELECT 'v17.45', 'moved', jsonb_build_object('stores', (SELECT count(*) FROM _v1745_move),
         'notifications_id_default', (SELECT pg_get_expr(d.adbin, d.adrelid) FROM pg_attrdef d JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
                                       WHERE d.adrelid = 'public.notifications'::regclass AND a.attname = 'id'),
         'jobs', (SELECT jsonb_agg(jsonb_build_object('name', j.jobname, 'schedule', j.schedule, 'command', j.command)) FROM cron.job j
                   WHERE j.command ~ '\mtaki_subscription_maintenance\M'))
 WHERE NOT EXISTS (SELECT 1 FROM public.taki_restore_copies c WHERE c.source = 'v17.45' AND c.kind = 'moved');

-- ═══ ⑦ ما لم يعد له عمل ═══
-- تعريفُ كلٍّ منها يُحفظ قبل حذفه. `DROP` بلا `CASCADE`: شيءٌ ما زال يستعمل واحدةً منها يوقف الهجرةَ بدل أن يُحذف معها.
DO $drops$
DECLARE
  v_names constant text[] := ARRAY['auto_start_seller_trial', 'start_trial_for_merchant', 'expire_trials', 'send_trial_warnings', 'send_trial_ending_notifications',
    'grant_subscription_bulk', 'compute_subscription_price', 'cancel_subscription', 'resume_subscription', 'revoke_subscription',
    'confirm_subscription_payment', 'record_subscription_payment', 'admin_enforce_subscription_choice', 'sync_branch_count',
    -- يكتب سقفَ الباقة عند تبديلها وحده: السقفُ يتبع الباقةَ الآن بدايةً ونهايةً في مكانٍ واحد.
    'tg_branch_cap_on_package_change'];
  r record;
BEGIN
  FOR r IN SELECT t.oid, t.tgname, t.tgrelid::regclass AS tbl, p.proname
             FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = ANY (v_names) AND NOT t.tgisinternal
  LOOP
    INSERT INTO public.taki_restore_copies (source, kind, payload)
    VALUES ('v17.45', 'trigger', jsonb_build_object('name', r.tgname, 'table', r.tbl::text, 'def', pg_get_triggerdef(r.oid)));
    EXECUTE format('DROP TRIGGER %I ON %s', r.tgname, r.tbl);
  END LOOP;
  FOR r IN SELECT p.oid, p.oid::regprocedure AS sig, p.proacl::text AS acl, pg_get_userbyid(p.proowner) AS owner
             FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname = ANY (v_names)
  LOOP
    INSERT INTO public.taki_restore_copies (source, kind, payload)
    VALUES ('v17.45', 'function', jsonb_build_object('name', r.sig::text, 'def', pg_get_functiondef(r.oid), 'acl', r.acl, 'owner', r.owner));
    EXECUTE format('DROP FUNCTION %s', r.sig);
  END LOOP;
  -- ومهمّةٌ مجدولةٌ تنادي واحدةً منها تصير خطأً كلَّ يوم.
  FOR r IN SELECT j.jobid, j.jobname, j.schedule, j.command FROM cron.job j
            WHERE EXISTS (SELECT 1 FROM unnest(v_names) x WHERE j.command ~ ('\m' || x || '\M'))
  LOOP
    INSERT INTO public.taki_restore_copies (source, kind, payload)
    VALUES ('v17.45', 'cron', jsonb_build_object('name', r.jobname, 'schedule', r.schedule, 'command', r.command));
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END
$drops$;

-- المهمّةُ كلَّ عشر دقائق بدفعاتٍ صغيرة — كانت كلَّ ساعةٍ بدفعةٍ واحدة. وليلاً لا تفعل شيئاً.
DO $cron$
DECLARE r record; n integer := 0;
BEGIN
  FOR r IN SELECT j.jobid FROM cron.job j WHERE j.command ~ '\mtaki_subscription_maintenance\M' LOOP
    PERFORM cron.alter_job(r.jobid, '*/10 * * * *');
    n := n + 1;
  END LOOP;
  IF n = 0 THEN PERFORM cron.schedule('taki-subscription-maintenance', '*/10 * * * *', 'SELECT public.taki_subscription_maintenance();'); END IF;
  IF n > 1 THEN RAISE EXCEPTION '🔴 v17.45: مهمّةُ الاشتراكات مجدولةٌ % مرّات', n; END IF;
END
$cron$;

-- 🔴 رقمُ الإشعار كان وقتَ المعاملة وخمسَ خاناتٍ عشوائيّة، فيتكرّر حين تُكتب مئاتُ الإشعارات في معاملةٍ واحدة (قِيس: ١٧٧ من ٢٠ ألفاً)،
-- وتكرارٌ واحدٌ يُسقط الجملةَ كلَّها: رسالةٌ عامّةٌ لألفَي حساب، أو بدءُ المدّة للجميع. ولا أحدَ يقرأ من الرقم معنىً.
ALTER TABLE public.notifications ALTER COLUMN id SET DEFAULT ('n' || replace(gen_random_uuid()::text, '-', ''));

-- ═══ ⑧ نقلُ الاشتراكات القائمة إلى النموذج الجديد ═══
-- حقٌّ مسجَّلٌ في الجدول القديم وحده (مُهدىً أو فعّال، ونهايتُه قادمةٌ أو بلا نهاية) يُنقل إلى صفّ المتجر.
UPDATE public.store_profiles sp
   SET subscription_plan = 'premium',
       subscription_started_at = COALESCE(sp.subscription_started_at, m.started_at),
       subscription_expires_at = CASE WHEN m.ends_at = 'infinity' THEN NULL ELSE m.ends_at END,
       subscription_amount = CASE WHEN lower(COALESCE(sp.subscription_plan, 'free')) IN ('free', 'trial', 'expired') THEN 0 ELSE sp.subscription_amount END
  FROM (SELECT ms.merchant_id, min(ms.current_period_start) AS started_at,
               max(COALESCE(ms.current_period_end, ms.grant_expires_at, 'infinity'::timestamptz)) AS ends_at
          FROM public.merchant_subscriptions ms
         WHERE ms.status IN ('active', 'gifted')
         GROUP BY ms.merchant_id) m
 WHERE m.merchant_id = sp.store_id AND m.ends_at > now() AND sp.store_id IN (SELECT store_id FROM _v1745_move)
   AND NOT (lower(COALESCE(sp.subscription_plan, 'free')) NOT IN ('free', 'trial', 'expired')
            AND COALESCE(sp.subscription_expires_at, 'infinity'::timestamptz) >= m.ends_at);

-- كلُّ مشترىً من متجر أبل أو جوجل يحمل سقفَ باقته، وحقُّه يُقرأ من صفّه.
UPDATE public.store_iap_subscriptions i
   SET max_branches = GREATEST(COALESCE((taki_internal.package_of(i.package_id)->>'max')::int, sp.max_branches, 1), 1)
  FROM public.store_profiles sp WHERE sp.store_id = i.store_id AND i.max_branches IS NULL;

-- كلمتان لا غير: «free» بلا باقةٍ منّا، و«premium» باقةٌ أو إعفاء. وما كان تجربةً أو منتهياً يصير بلا باقة —
-- ومدّتُه المجّانيّةُ يأخذها كاملةً يوم تبدأ الإدارةُ الاشتراك.
UPDATE public.store_profiles
   SET subscription_plan = 'free', subscription_expires_at = NULL, subscription_started_at = NULL, subscription_amount = 0, discount_percentage = 0
 WHERE lower(COALESCE(subscription_plan, 'free')) IN ('free', 'trial', 'expired') AND store_id IN (SELECT store_id FROM _v1745_move);
UPDATE public.store_profiles SET subscription_plan = 'premium' WHERE subscription_plan NOT IN ('free', 'premium') AND store_id IN (SELECT store_id FROM _v1745_move);
-- باقةٌ كتبها شراءٌ من متجر التطبيقات في صفّ المتجر أيضاً: تبقى في سجلّ المشتريات وحده، وإلّا عُدّت مرّتين.
UPDATE public.store_profiles sp SET subscription_plan = 'free', subscription_expires_at = NULL, subscription_amount = 0
 WHERE sp.subscription_plan = 'premium' AND sp.store_id IN (SELECT store_id FROM _v1745_move)
   AND EXISTS (SELECT 1 FROM taki_internal.app_purchases a WHERE a.store_id = sp.store_id AND abs(extract(epoch FROM a.ends_at - sp.subscription_expires_at)) < 120);
-- وباقةٌ فات موعدُها تُغلق بلا رسالة، وتبقى بياناتُها سجلّاً.
UPDATE public.store_profiles SET subscription_plan = 'free', auto_renew = false
 WHERE subscription_plan = 'premium' AND subscription_expires_at <= now() AND store_id IN (SELECT store_id FROM _v1745_move);
UPDATE public.store_profiles SET subscription_amount = COALESCE(subscription_amount, 0), last_expiry_warning_at = NULL
 WHERE (subscription_amount IS NULL OR last_expiry_warning_at IS NOT NULL) AND store_id IN (SELECT store_id FROM _v1745_move);

-- السقفُ كما هو لكلّ متجر: من له باقةٌ تحمله باقتُه، ومن يخالف سقفَ المنصّة يصير سقفاً خاصّاً به.
-- (وما دون الواحد ليس سقفاً فيُقرأ كالفارغ. ويمرّ بالفارغ أوّلاً: رفعُ السقف يُعيد ما جمّده، ولا يعود عرضٌ وحده.)
UPDATE public.store_profiles sp SET max_branches = NULL
 WHERE sp.max_branches < 1 AND sp.store_id IN (SELECT store_id FROM _v1745_before WHERE NOT is_admin);
UPDATE public.store_profiles sp SET max_branches = 3   -- الفارغُ كان يُقرأ ثلاثةً عند النشر. ولمتجر الإدارة يعني «بلا حدّ» فيبقى
 WHERE sp.max_branches IS NULL AND sp.store_id IN (SELECT store_id FROM _v1745_before WHERE NOT is_admin);
UPDATE public.store_profiles sp
   SET package_branches = CASE WHEN sp.max_branches > c.cap THEN c.cap ELSE sp.max_branches END, package_days = 30
  FROM (SELECT m.store_id, GREATEST((taki_internal.package_of(p.subscription_package_id)->>'max')::int, 1) AS cap
          FROM _v1745_move m JOIN public.store_profiles p USING (store_id)) c
 WHERE c.store_id = sp.store_id AND sp.subscription_plan = 'premium' AND sp.package_branches IS NULL AND sp.max_branches >= 1;
UPDATE public.store_profiles sp SET custom_branches = sp.max_branches
 WHERE sp.custom_branches IS NULL AND sp.max_branches >= 1 AND sp.store_id IN (SELECT m.store_id FROM _v1745_move m JOIN _v1745_before b USING (store_id) WHERE NOT b.is_admin)
   AND taki_internal.location_cap(sp.store_id) IS DISTINCT FROM sp.max_branches;

ALTER TABLE public.store_profiles
  ALTER COLUMN subscription_plan SET DEFAULT 'free', ALTER COLUMN subscription_plan SET NOT NULL,
  ALTER COLUMN subscription_amount SET DEFAULT 0;
ALTER TABLE public.store_profiles DROP CONSTRAINT IF EXISTS store_profiles_plan_chk;
ALTER TABLE public.store_profiles ADD CONSTRAINT store_profiles_plan_chk CHECK (subscription_plan IN ('free', 'premium'));

-- ما تسأل عنه المهمّةُ كلَّ دورة: صفوفُ الموعد القريب وحدها.
CREATE INDEX IF NOT EXISTS store_profiles_package_end_idx ON public.store_profiles (subscription_expires_at) WHERE subscription_plan <> 'free';
CREATE INDEX IF NOT EXISTS store_profiles_free_until_idx ON public.store_profiles (free_until) WHERE free_until IS NOT NULL;
CREATE INDEX IF NOT EXISTS store_profiles_not_started_idx ON public.store_profiles (store_id) WHERE free_until IS NULL AND subscription_plan = 'free';
CREATE INDEX IF NOT EXISTS store_profiles_cap_due_idx ON public.store_profiles (store_id) WHERE cap_due;
CREATE INDEX IF NOT EXISTS store_profiles_sub_notice_idx ON public.store_profiles (store_id) WHERE free_notice_due OR subscription_ended_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS store_iap_subscriptions_end_idx ON public.store_iap_subscriptions (expires_at) WHERE status IN ('active', 'grace', 'canceled');

-- نصوصُ الرسائل: كانت لوحةُ الرسائل تحفظ كلَّ نصٍّ ولو لم يُغيَّر، فلا يصل تاجراً نصٌّ جديدٌ أبداً.
-- ما يطابق النصَّ الافتراضيَّ السابق يُرفع من المحفوظ فيعمل الجديد، وما كتبته الإدارةُ بنفسها يبقى كما هو.
DO $msgs$
DECLARE
  v_old  jsonb := (SELECT d FROM _v1745_msgs);
  v_set  jsonb := (SELECT value FROM public.platform_settings WHERE key = 'message_settings');
  v_out  jsonb := '{}';
  v_ev   text; v_one jsonb; v_kept jsonb; v_ch jsonb;
BEGIN
  IF v_set IS NULL OR jsonb_typeof(v_set) <> 'object' THEN RETURN; END IF;
  INSERT INTO public.taki_restore_copies (source, kind, payload)
  SELECT 'v17.45', 'message_settings', v_set
   WHERE NOT EXISTS (SELECT 1 FROM public.taki_restore_copies c WHERE c.source = 'v17.45' AND c.kind = 'message_settings');
  FOR v_ev, v_one IN SELECT * FROM jsonb_each(v_set) LOOP
    IF jsonb_typeof(v_one) <> 'object' OR NOT v_old ? v_ev THEN v_out := v_out || jsonb_build_object(v_ev, v_one); CONTINUE; END IF;
    SELECT COALESCE(jsonb_object_agg(e.key, e.value), '{}') INTO v_kept
      FROM jsonb_each(v_one) e WHERE e.key <> 'channels' AND e.value IS DISTINCT FROM v_old->v_ev->e.key;
    -- القناتان تُقرآن معاً، فتبقيان معاً إن غُيّرت إحداهما.
    v_ch := v_one->'channels';
    IF jsonb_typeof(v_ch) = 'object' AND NOT (v_old->v_ev->'channels') @> v_ch THEN
      v_kept := v_kept || jsonb_build_object('channels', (v_old->v_ev->'channels') || v_ch);
    END IF;
    IF v_kept <> '{}' THEN v_out := v_out || jsonb_build_object(v_ev, v_kept); END IF;
  END LOOP;
  IF v_out IS DISTINCT FROM v_set THEN
    UPDATE public.platform_settings SET value = v_out, updated_at = now() WHERE key = 'message_settings';
  END IF;
END
$msgs$;

-- ═══ ⑨ الحرّاسُ والمشغّلات ═══
-- مفتاحُ النظام ومدّتُه يُبدَّلان من بطاقتهما وحدها: معها تُحسب المددُ وتُرسل الرسائل. وأسعارُ الباقات يغيّرها المديرُ الأعلى.
-- 🪤 بصلاحيّة المنادي عمداً: في دالّةٍ بصلاحيّة مالكها يصير الشرطُ صادقاً دائماً ولا يمنع أحداً.
CREATE OR REPLACE FUNCTION public.tr_guard_subscription_settings()
 RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_key text := CASE WHEN TG_OP = 'DELETE' THEN OLD.key ELSE NEW.key END;
BEGIN
  -- وكتابةُ القيمة نفسِها تمرّ (شاشةٌ تحفظ كلَّ إعداداتها) — إلّا مفتاحَ النظام: اللوحةُ القديمةُ تكتبه أوّلاً ثمّ تمرّ على المتاجر
  -- كلِّها، ومرورُه بقيمته كان يُكمل بها ما بعده.
  IF current_user IN ('postgres', 'service_role', 'supabase_admin')
     OR (TG_OP <> 'DELETE' AND NEW.key <> 'payment_gateway_enabled' AND NEW.value IS NOT DISTINCT FROM (SELECT s.value FROM public.platform_settings s WHERE s.key = NEW.key)
         AND (TG_OP = 'INSERT' OR OLD.key = NEW.key)) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF v_key IN ('payment_gateway_enabled', 'trial_days') OR (TG_OP = 'UPDATE' AND OLD.key IN ('payment_gateway_enabled', 'trial_days')) THEN
    RAISE EXCEPTION 'يُبدَّل نظامُ الاشتراك ومدّتُه من بطاقة «نظام الاشتراك» في شاشة التجّار. حدّث الصفحة إن لم تظهر لك.'
      USING ERRCODE = '42501', HINT = 'use_subscription_card';
  END IF;
  IF NOT (SELECT public.is_super_admin()) THEN
    RAISE EXCEPTION 'أسعارُ الباقات وربطُها بمتجري التطبيقات يغيّرها المديرُ الأعلى وحده.' USING ERRCODE = '42501', HINT = 'super_admin_only';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END
$function$;
DROP TRIGGER IF EXISTS tr_guard_subscription_settings_ins ON public.platform_settings;
CREATE TRIGGER tr_guard_subscription_settings_ins BEFORE INSERT ON public.platform_settings FOR EACH ROW
  WHEN (NEW.key IN ('payment_gateway_enabled', 'trial_days', 'location_packages', 'default_package_id', 'iap_products', 'iap_allow_sandbox'))
  EXECUTE FUNCTION public.tr_guard_subscription_settings();
DROP TRIGGER IF EXISTS tr_guard_subscription_settings_upd ON public.platform_settings;
CREATE TRIGGER tr_guard_subscription_settings_upd BEFORE UPDATE ON public.platform_settings FOR EACH ROW
  WHEN (OLD.key IN ('payment_gateway_enabled', 'trial_days', 'location_packages', 'default_package_id', 'iap_products', 'iap_allow_sandbox')
     OR NEW.key IN ('payment_gateway_enabled', 'trial_days', 'location_packages', 'default_package_id', 'iap_products', 'iap_allow_sandbox'))
  EXECUTE FUNCTION public.tr_guard_subscription_settings();
DROP TRIGGER IF EXISTS tr_guard_subscription_settings_del ON public.platform_settings;
CREATE TRIGGER tr_guard_subscription_settings_del BEFORE DELETE ON public.platform_settings FOR EACH ROW
  WHEN (OLD.key IN ('payment_gateway_enabled', 'trial_days', 'location_packages', 'default_package_id', 'iap_products', 'iap_allow_sandbox'))
  EXECUTE FUNCTION public.tr_guard_subscription_settings();

-- سقفُ المواقع يُفحص على فروع العرض وعلى متجره أيضاً، لا على موقعه الأساسيّ وحده.
DROP TRIGGER IF EXISTS tr_enforce_location_cap ON public.deals;
CREATE TRIGGER tr_enforce_location_cap BEFORE INSERT OR UPDATE OF status, location_id, map_lat, map_lng, locations, store_id ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.enforce_seller_location_cap();

-- كلُّ ما يغيّر حقَّ متجرٍ يُسوّي سقفَه ومدّتَه في المعاملة نفسِها، أيّاً كان كاتبُه.
DROP TRIGGER IF EXISTS tr_settle_subscription ON public.store_profiles;
CREATE TRIGGER tr_settle_subscription AFTER INSERT OR UPDATE OF subscription_plan, subscription_expires_at, subscription_package_id, package_branches, custom_branches
  ON public.store_profiles FOR EACH ROW EXECUTE FUNCTION taki_internal.tg_store_settle();
DROP TRIGGER IF EXISTS tr_settle_app_purchase ON public.store_iap_subscriptions;
CREATE TRIGGER tr_settle_app_purchase AFTER INSERT OR UPDATE OF store_id, status, expires_at, auto_renew, package_id, max_branches
  ON public.store_iap_subscriptions FOR EACH ROW EXECUTE FUNCTION taki_internal.tg_app_purchase_settle();
DROP TRIGGER IF EXISTS tr_tell_old_apps ON public.store_profiles;
CREATE TRIGGER tr_tell_old_apps AFTER INSERT OR UPDATE OF free_until, subscription_plan, subscription_expires_at
  ON public.store_profiles FOR EACH ROW EXECUTE FUNCTION taki_internal.tg_tell_old_apps();

-- النسخُ المثبَّتةُ من التطبيق تقرأ الجدولَ القديم: يُكتب لها ما على كلّ متجرٍ الآن.
DO $old$ BEGIN PERFORM taki_internal.tell_old_apps(b.store_id) FROM _v1745_before b WHERE NOT b.is_admin; END $old$;

-- ═══ ⑩ من ينادي ماذا ═══
-- الداخليّةُ لمالكها وحده (تناديها دوالُّ الخادم)، وصفحةُ الاشتراك وشاشةُ الإدارة لمن سجّل دخولَه — وكلٌّ منها تسأل عن صاحبها.
DO $grants$
DECLARE r record; v_n integer := 0;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS obj, n.nspname
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE (n.nspname = 'taki_internal' AND p.proname = ANY (ARRAY['app_report_is_older', 'day_end', 'day_text', 'days_between', 'days_until', 'default_location_cap', 'free_days', 'html_text', 'is_daytime', 'location_cap', 'locations_text', 'mail_auto_message', 'minutes_text', 'money_text', 'needs_verification', 'next_text', 'package_label', 'package_net', 'package_of', 'paid_amount', 'renews_free', 'run_due', 'send_auto_message', 'settle', 'start_one', 'sub_vars', 'subscription_required', 'subscription_state', 'subscription_tick', 'sync_caps', 'tell_old_apps', 'tell_store', 'tg_app_purchase_settle', 'tg_store_settle', 'tg_tell_old_apps', 'tidy', 'warn_days', 'when_text']))
        OR (n.nspname = 'public' AND p.proname IN ('my_subscription', 'admin_store_subscription', 'admin_subscription_mode', 'admin_subscription_days',
              'admin_subscription_start', 'admin_subscription_free', 'tr_guard_subscription_settings'))
  LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO postgres', r.obj);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', r.obj);
    IF r.nspname = 'public' AND r.obj::text !~ 'tr_guard' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.obj); END IF;
    v_n := v_n + 1;
  END LOOP;
  IF v_n <> 45 THEN RAISE EXCEPTION '🔴 v17.45: عددُ الدوالّ الجديدة % والمنتظَر 45', v_n; END IF;
  -- والاثنتان اللتان تغيّر توقيعُهما: مالكُهما كما كان. قالبُ البريد تناديه القاعدةُ وحدها.
  FOR r IN SELECT p.oid::regprocedure AS obj, p.proname, k.proowner::regrole AS owner
             FROM pg_proc p JOIN _v1745 k ON k.fn = p.proname
            WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('taki_email_wrap', 'admin_search_users')
  LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO %s', r.obj, r.owner);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', r.obj);
    IF r.proname = 'admin_search_users' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.obj); END IF;
  END LOOP;
  FOR r IN SELECT c.oid::regclass AS obj FROM pg_class c WHERE c.relnamespace = 'taki_internal'::regnamespace AND c.relname = ANY (ARRAY['app_purchases', 'first_payments', 'paying_stores', 'startable_stores', 'store_subscription', 'subscription_due']) LOOP
    EXECUTE format('ALTER VIEW %s OWNER TO postgres', r.obj);
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC, anon, authenticated, service_role', r.obj);
  END LOOP;
END
$grants$;


-- ═══ ⑨ التحقّق — آخرُ كتلةٍ قبل التثبيت، وأيُّ خطأٍ فيها يُلغي كلَّ شيء ═══
DO $verify$
DECLARE
  c_known constant text := 'auto_start_seller_trial|start_trial_for_merchant|expire_trials|send_trial_warnings|send_trial_ending_notifications|grant_subscription_bulk|compute_subscription_price|cancel_subscription|resume_subscription|revoke_subscription|confirm_subscription_payment|record_subscription_payment|admin_enforce_subscription_choice|sync_branch_count|tg_branch_cap_on_package_change';
  v_bad text; v_n integer; v_store text; v_state text; v_job jsonb; v_msgs bigint; v_active integer; v_mode boolean;
BEGIN
  -- ① كلُّ دالّةٍ هي النصُّ المقصود، ومالكُها ووضعُ أمانها كما كانا
  SELECT string_agg(k.fn, ' · ') INTO v_bad
    FROM _v1745 k LEFT JOIN pg_proc p ON p.proname = k.fn AND p.pronamespace = 'public'::regnamespace
   WHERE md5(p.prosrc) IS DISTINCT FROM k.md5_new OR p.prosecdef IS DISTINCT FROM k.prosecdef OR p.proowner IS DISTINCT FROM k.proowner
      -- ومسارُ البحث كما كان، أو أُضيف إليه `pg_temp` آخراً (لا يسبق مخطّطَنا اسمٌ مؤقّت)
      OR (p.proconfig IS DISTINCT FROM k.proconfig AND NOT (k.proconfig = ARRAY['search_path=public'] AND p.proconfig = ARRAY['search_path=public, pg_temp']))
      OR (p.provolatile IS DISTINCT FROM k.provolatile AND k.fn NOT IN ('bot_get_subscription', 'ensure_active_subscription'));
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.45: دوالُّ لم تصل كما قُصدت: %', v_bad; END IF;
  -- ② ومن يناديها كما كان — إلّا الاثنتين اللتين تغيّر توقيعُهما فضُبطتا صراحةً
  SELECT string_agg(k.fn, ' · ') INTO v_bad
    FROM _v1745 k JOIN pg_proc p ON p.proname = k.fn AND p.pronamespace = 'public'::regnamespace
   WHERE COALESCE(p.proacl::text, '(افتراضي)') <> k.acl AND k.fn NOT IN ('taki_email_wrap', 'admin_search_users');
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.45: تغيّر من ينادي: %', v_bad; END IF;
  SELECT string_agg(r || ' ⇐ ' || x.f, ' · ') INTO v_bad
    FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r
   CROSS JOIN LATERAL (
      SELECT p.oid::regprocedure::text AS f, n.nspname, p.proname, p.oid
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE (n.nspname = 'taki_internal' AND p.proname = ANY (ARRAY['app_report_is_older', 'day_end', 'day_text', 'days_between', 'days_until', 'default_location_cap', 'free_days', 'html_text', 'is_daytime', 'location_cap', 'locations_text', 'mail_auto_message', 'minutes_text', 'money_text', 'needs_verification', 'next_text', 'package_label', 'package_net', 'package_of', 'paid_amount', 'renews_free', 'run_due', 'send_auto_message', 'settle', 'start_one', 'sub_vars', 'subscription_required', 'subscription_state', 'subscription_tick', 'sync_caps', 'tell_old_apps', 'tell_store', 'tg_app_purchase_settle', 'tg_store_settle', 'tg_tell_old_apps', 'tidy', 'warn_days', 'when_text']))
          OR (n.nspname = 'public' AND p.proname IN ('my_subscription', 'admin_store_subscription', 'admin_subscription_mode', 'admin_subscription_days',
                'admin_subscription_start', 'admin_subscription_free', 'tr_guard_subscription_settings', 'taki_email_wrap', 'admin_search_users'))) x
   WHERE has_function_privilege(r, x.oid, 'EXECUTE')
     AND NOT (r = 'authenticated' AND x.nspname = 'public' AND x.proname NOT IN ('taki_email_wrap', 'tr_guard_subscription_settings'))
     AND NOT (r = 'service_role' AND x.proname = 'admin_search_users');
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.45: يستطيع النداءَ من لا يحقّ له: %', v_bad; END IF;
  SELECT string_agg(r || ' ⇐ ' || v, ' · ') INTO v_bad
    FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r
   CROSS JOIN unnest(ARRAY['public.taki_restore_copies', 'taki_internal.app_purchases', 'taki_internal.first_payments', 'taki_internal.paying_stores', 'taki_internal.startable_stores', 'taki_internal.store_subscription', 'taki_internal.subscription_due']) v
   WHERE has_table_privilege(r, v, 'SELECT, INSERT, UPDATE, DELETE');
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.45: يقرأ من لا يحقّ له: %', v_bad; END IF;

  -- ③ ما حُذف لا يناديه شيء
  SELECT string_agg(p.proname, ' · ') INTO v_bad
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname IN ('public', 'taki_internal') AND p.prokind = 'f'
     AND (p.proname ~ ('^(' || c_known || ')$') OR regexp_replace(p.prosrc, '--[^\n]*', '', 'g') ~ ('\m(' || c_known || ')\s*\('));
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.45: ما زال قائماً أو يُنادى: %', v_bad; END IF;
  IF EXISTS (SELECT 1 FROM cron.job j WHERE j.command ~ ('\m(' || c_known || ')\M')) THEN RAISE EXCEPTION '🔴 v17.45: مهمّةٌ مجدولةٌ تنادي ما حُذف'; END IF;

  -- ④ لم يتغيّر في المتاجر إلّا أعمدةُ الاشتراك، والسقفُ والعروضُ الظاهرةُ كما كانا، ولم يفقد أحدٌ حقّاً كان له
  SELECT count(DISTINCT d.store_id), string_agg(DISTINCT k.key, ' · ') INTO v_n, v_bad
    FROM (SELECT store_id, COALESCE(b.rest, '{}') AS was, COALESCE(n.rest, '{}') AS now
            FROM _v1745_before b
            FULL JOIN (SELECT sp.store_id, to_jsonb(sp) - (SELECT c.mine FROM _v1745_columns c) AS rest FROM public.store_profiles sp) n USING (store_id)
           WHERE b.rest IS DISTINCT FROM n.rest) d
   CROSS JOIN LATERAL (SELECT x.key FROM jsonb_object_keys(d.was || d.now) x(key) WHERE d.was->x.key IS DISTINCT FROM d.now->x.key) k;
  IF v_n > 0 THEN RAISE EXCEPTION '🔴 v17.45: تغيّر في % متجراً ما ليس من الاشتراك (%)', v_n, v_bad; END IF;
  SELECT count(*) INTO v_n FROM _v1745_before b JOIN public.store_profiles sp USING (store_id)
   WHERE sp.max_branches IS DISTINCT FROM CASE WHEN b.is_admin OR b.cap >= 1 THEN b.cap ELSE 3 END
      -- (ومن نُقل من قبلُ قد تنتظر المهمّةُ الصباحَ لتُنزل سقفَه: يُسأل هذا لمن يُنقل الآن وحده)
      OR (NOT b.is_admin AND b.store_id IN (SELECT store_id FROM _v1745_move) AND sp.max_branches IS DISTINCT FROM taki_internal.location_cap(b.store_id))
      OR b.live_deals <> (SELECT count(*) FROM public.deals d WHERE d.store_id = b.store_id AND d.status = 'active');
  IF v_n > 0 THEN RAISE EXCEPTION '🔴 v17.45: تغيّر سقفُ المواقع أو العروضُ الظاهرة في % متجراً', v_n; END IF;
  SELECT count(*) INTO v_n FROM _v1745_move m JOIN _v1745_before b USING (store_id) JOIN taki_internal.store_subscription s USING (store_id)
   WHERE b.right_until > now() AND COALESCE(GREATEST(s.paid_until, s.app_until), '-infinity'::timestamptz) < b.right_until;
  IF v_n > 0 THEN RAISE EXCEPTION '🔴 v17.45: نقص حقُّ % متجراً', v_n; END IF;
  IF (SELECT count(*) FROM _v1745_move) <> (SELECT count(*) FROM public.taki_restore_copies c JOIN _v1745_move m ON m.store_id = c.owner_id
                                             WHERE c.source = 'v17.45' AND c.kind = 'subscription') THEN
    RAISE EXCEPTION '🔴 v17.45: متاجرُ نُقلت بلا نسخةِ استرجاع';
  END IF;

  -- ⑤ الدورةُ كاملةً على متجرٍ حقيقيّ بصلاحيّات هذا الخادم — ثمّ يُلغى كلُّ ما فعلته. ولا يُجرَّب على من له باقةٌ تسري.
  v_mode := taki_internal.subscription_required();
  SELECT a.store_id INTO v_store FROM taki_internal.startable_stores a JOIN taki_internal.store_subscription s USING (store_id)
   WHERE s.state NOT IN ('paid', 'exempt')
   ORDER BY (SELECT count(*) FROM public.deals d WHERE d.store_id = a.store_id AND d.status = 'active') DESC, a.store_id LIMIT 1;
  IF v_store IS NOT NULL THEN
   SELECT count(*) INTO v_msgs FROM public.notifications WHERE user_id = v_store;
   BEGIN
    -- رسالةٌ أطفأتها الإدارةُ من لوحتها ليست عيباً: تُعدّ رسائلُ التجربة بالإعداد الافتراضيّ.
    UPDATE public.platform_settings SET value = '{}' WHERE key = 'message_settings';
    INSERT INTO public.platform_settings (key, value) VALUES ('payment_gateway_enabled', 'true') ON CONFLICT (key) DO UPDATE SET value = 'true';
    UPDATE public.store_profiles SET subscription_ended_at = NULL, free_until = NULL, free_left = NULL, free_granted = false, free_notice_due = false WHERE store_id = v_store;
    v_job := to_jsonb(taki_internal.subscription_tick(v_store));
    v_state := taki_internal.subscription_state(v_store)->>'state';
    IF v_job <> '"started"' OR v_state <> 'free_period' OR NOT public.ensure_active_subscription(v_store) THEN
      RAISE EXCEPTION '🔴 v17.45: لم تبدأ المدّة (% · %)', v_job, v_state; END IF;
    UPDATE public.store_profiles SET free_until = now() + interval '1 hour' WHERE store_id = v_store;
    v_state := taki_internal.subscription_tick(v_store);
    IF v_state <> 'warned' OR taki_internal.subscription_tick(v_store) <> 'nothing' THEN RAISE EXCEPTION '🔴 v17.45: التنبيه (%)', v_state; END IF;
    UPDATE public.store_profiles SET free_until = now() - interval '1 hour' WHERE store_id = v_store;
    v_state := taki_internal.subscription_tick(v_store);
    SELECT count(*) INTO v_active FROM public.deals WHERE store_id = v_store AND status = 'active';
    IF v_state <> 'ended' OR v_active <> 0 OR public.ensure_active_subscription(v_store) THEN RAISE EXCEPTION '🔴 v17.45: الانتهاء (% · %)', v_state, v_active; END IF;
    IF (SELECT count(*) FROM public.notifications WHERE user_id = v_store) < v_msgs + 3 THEN RAISE EXCEPTION '🔴 v17.45: رسائلُ الدورة لم تُكتب'; END IF;
    UPDATE public.platform_settings SET value = 'false' WHERE key = 'payment_gateway_enabled';
    v_state := taki_internal.subscription_tick(v_store);
    IF NOT public.ensure_active_subscription(v_store) OR v_state <> 'freed' THEN RAISE EXCEPTION '🔴 v17.45: العودةُ إلى المجّانيّ (%)', v_state; END IF;
    RAISE EXCEPTION USING ERRCODE = 'T1745', MESSAGE = 'تراجع';
   EXCEPTION WHEN SQLSTATE 'T1745' THEN NULL;
   END;
   -- والتراجعُ وقع فعلاً
   IF taki_internal.subscription_required() IS DISTINCT FROM v_mode OR (SELECT count(*) FROM public.notifications WHERE user_id = v_store) <> v_msgs THEN
     RAISE EXCEPTION '🔴 v17.45: بقي من التجربة أثر';
   END IF;
  END IF;
  PERFORM set_config('taki.v1745_try', CASE WHEN v_store IS NULL THEN 'لا متجرَ يُجرَّب عليه' ELSE 'بدأت ونبّهت وانتهت وعادت، ثمّ تراجع كلُّ أثر' END, true);
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'النظامُ الآن', CASE WHEN taki_internal.subscription_required() THEN 'الاشتراكُ يلزم' ELSE 'مجّانيٌّ للجميع' END),
  (2, 'المدّةُ المجّانيّة عند البدء ولكلّ جديد', public.taki_ar_days(taki_internal.free_days())),
  (3, 'دوالُّ استُبدلت', (SELECT count(*)::text FROM _v1745)),
  (4, 'متاجر', (SELECT COALESCE(sum(x.n), 0) || ' — ' || COALESCE(string_agg(x.state || '=' || x.n, ' · ' ORDER BY x.state), '') FROM (SELECT state, count(*) AS n FROM taki_internal.store_subscription GROUP BY state) x)),
  (5, 'ما حُذف وحُفظ تعريفُه', (SELECT count(*)::text FROM public.taki_restore_copies WHERE source = 'v17.45' AND kind IN ('function', 'trigger', 'cron'))),
  (6, 'نصوصُ رسائلَ كتبتها الإدارةُ بنفسها وبقيت', COALESCE((SELECT CASE WHEN jsonb_typeof(value) = 'object' THEN (SELECT count(*)::text FROM jsonb_object_keys(value)) ELSE '0' END FROM public.platform_settings WHERE key = 'message_settings'), '0')),
  (7, 'موعدُ المهمّة', (SELECT string_agg(j.schedule || CASE WHEN j.active THEN '' ELSE ' (موقوفة)' END, ' · ') FROM cron.job j WHERE j.command ~ '\mtaki_subscription_maintenance\M')),
  (8, 'تجربةُ الدورة على هذا الخادم', current_setting('taki.v1745_try', true))
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
