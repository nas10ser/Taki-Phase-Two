\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- v17.46 — التاجرُ يدفع اشتراكَه من الموقع
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- ① يضغط «ادفع» فتُفتح له صفحةُ البوّابة، وما يُصدَّق بعدها جوابُ البوّابة عن سؤالنا بمفتاحنا وحده: لا ما يحمله
--    المتصفّح، ولا ما يُرسَل إلى عنوان الإشعار.
-- ② دفعةٌ وصلت تُنفَّذ مرّةً واحدة، أو تنتظر قرارَ الإدارة في قائمةٍ أمامها — ولا تضيع بصمت.
-- ③ البابُ مغلقٌ حتى يضع المديرُ الأعلى مفتاحَه الحيَّ ويدفع به ريالَ تجربة. وكلُّ مفتاحٍ جديدٍ يُغلقه حتى يُجرَّب.
-- ④ باقةٌ ثانيةٌ والأولى تسري: الأوسعُ أوّلاً ثمّ الأخرى، ولا يضيع يومٌ دُفع.
-- ⑤ الفاتورةُ تحفظ إعدادَ الضريبة لحظةَ الدفع، فلا يغيّرها تعديلُه بعدها.
--
-- 🪤 الدوالُّ القائمة تُبدَّل ببصمة أجسامها: يُقبل الأصليُّ أو الجديد، ونصٌّ ثالثٌ يوقف الهجرةَ بلا أثر.
-- 🪤 وآخرُ خطوةٍ قبل التثبيت دفعةٌ كاملةٌ تُجرَّب على متجرٍ حقيقيٍّ ثمّ تتراجع كلُّها.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

-- ⓪ حارسُ المختبر — هجرةُ إنتاج
DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
  END IF;
  IF to_regclass('taki_internal.app_purchases') IS NULL THEN RAISE EXCEPTION '🔴 v17.46: هجرتا v17.45 تُشغَّلان قبلها.'; END IF;
END
$guard$;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL client_min_messages = warning;

-- الجداولُ تُقفل كلُّها قبل أيّ شيء بلا انتظار: من ينتظر وهو ممسكٌ يقفل على غيره.
DO $lock$
BEGIN
  FOR i IN 1..100 LOOP
    BEGIN
      LOCK TABLE public.users, public.store_profiles IN SHARE ROW EXCLUSIVE MODE NOWAIT;
      LOCK TABLE public.subscription_payments, public.taki_restore_copies IN ACCESS EXCLUSIVE MODE NOWAIT;
      RETURN;
    EXCEPTION WHEN lock_not_available THEN
      PERFORM pg_sleep(0.05 + random() * 0.1);
    END;
  END LOOP;
  LOCK TABLE public.users, public.store_profiles IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.subscription_payments, public.taki_restore_copies IN ACCESS EXCLUSIVE MODE;
END
$lock$;

-- ما كانت عليه الدوالُّ القائمة — يُقارَن به بعد التعديل
CREATE TEMP TABLE _v1746 ON COMMIT DROP AS
SELECT k.fn, k.md5_old, k.md5_new, p.oid AS proc, md5(p.prosrc) AS md5_before, p.prosecdef, p.proowner, p.provolatile, p.proconfig,
       COALESCE(p.proacl::text, '(افتراضي)') AS acl
  FROM (VALUES
    ('public.admin_apply_subscription', '7615299eada50d6deb9dbdfc444e96ed', '881c1834995a58c20284aa12711319a2'),
    ('public.admin_grant_outage_credit', '9725f14428dfb8cfc9734e38914bc842', 'dbf405eaacc5e55a60ec89a4284240de'),
    ('public.bot_subscribe_plan', 'c86754a55ba8f6c89b7955cd9778e35d', 'a3c137c2221e4a9b0249ddf1224408bd'),
    ('public.bot_vat_mode', '7b0124b6a489197b980d25a4a89fde98', '6ba05d0bfff50e29e8d039e5ba3563ae'),
    ('public.my_subscription', '8c95511a89cbe54ec2d78355515bd871', 'b377a9a09a02c6b438e309573b58653d'),
    ('public.notify_subscription_invoice', '0de9ea42af86443cdb62dc814fe7c0a3', '9883e279a8428c2ce1a5dd0bc18d27f0'),
    ('public.subscribe_self_to_package', '26f3fc4130ee212c4c97f82de693e823', '2edca9ac8b33c367daf01aae816986a1'),
    ('taki_internal.next_text', '5fa061b4a2a4d9c4d59f3c33065a411a', '64dfcce532fed46195a58d78c19d3618'),
    ('taki_internal.subscription_state', '4d9e0e3debdca43c90f6deb7e125cf73', '47115eb9be0a47e612e21d509a5ab840'),
    ('taki_internal.subscription_tick', '5050adfaa43f63c39bb5179565e25c32', '38a773a7aaad6604e78201c507cb18a4'),
    ('taki_internal.sync_caps', 'f31db0f5486b6d7991046ca31647707f', 'b230b243be972e56ff58a85b00d952d1')
  ) k(fn, md5_old, md5_new)
  LEFT JOIN pg_proc p ON p.oid = to_regproc(k.fn);

DO $check$
DECLARE v_bad text;
BEGIN
  SELECT string_agg(fn || CASE WHEN proc IS NULL THEN ' (غيرُ موجودة)' ELSE ' (نصٌّ غيرُ معروف)' END, ' · ') INTO v_bad
    FROM _v1746 WHERE proc IS NULL OR md5_before NOT IN (md5_old, md5_new);
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.46: %', v_bad USING HINT = 'لم يتغيّر شيء.'; END IF;
END
$check$;

-- ═══ ① الجداول ═══
-- إعدادُ الدفع على الموقع: صفٌّ واحد. والمفتاحُ نفسُه في الخزنة لا هنا، ولا يعود إلى شاشة.
CREATE TABLE IF NOT EXISTS taki_internal.sub_pay (
  one        boolean PRIMARY KEY DEFAULT true CHECK (one),
  is_open    boolean NOT NULL DEFAULT false,            -- هل يراه التجّار؟
  env        text CHECK (env IN ('live', 'test')),      -- من بادئة المفتاح
  key_tail   text,                                      -- آخرُ محارفه: ليعرف المديرُ أيَّ مفتاحٍ محفوظ
  saved_at   timestamptz,
  checked_at timestamptz,                               -- متى قبلته البوّابةُ من خادمنا
  proved_at  timestamptz,                               -- متى اكتملت به دفعةُ تجربة
  problem    text,                                      -- آخرُ رفضٍ منها
  problem_at timestamptz,
  silent_since timestamptz,                            -- منذ متى لا تُجيبنا البوّابة
  tell_after timestamptz,                               -- لا يُعاد على الإدارة خبرُ التعثّر قبل هذا الوقت
  lost_after timestamptz,                               -- ولا خبرُ محاولةٍ لا يُعرف مصيرُها
  -- مفتاحُ الاختبار لا يمرّ به مال، ومفتاحٌ لم تكتمل به دفعةٌ لم يُختبر: لا يُفتح بهما للتجّار أيّاً كان الكاتب.
  CONSTRAINT sub_pay_open_needs_proof CHECK (NOT is_open OR (env = 'live' AND proved_at IS NOT NULL))
);
INSERT INTO taki_internal.sub_pay (one) VALUES (true) ON CONFLICT (one) DO NOTHING;

-- كلُّ محاولةِ دفع: ما عُرض على صاحبها بنصّه وسعره. وتبقى هنا لا في `subscription_payments`: كلُّ صفٍّ هناك
-- يأخذ رقمَ فاتورةٍ ضريبيّة، ومحاولةٌ لم تكتمل لا تحرق رقماً.
CREATE TABLE IF NOT EXISTS taki_internal.sub_checkouts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id      text REFERENCES public.users(id) ON DELETE SET NULL,
  kind          text NOT NULL DEFAULT 'package' CHECK (kind IN ('package', 'trial')),   -- trial: ريالُ تجربةٍ يدفعه المدير
  env           text NOT NULL CHECK (env IN ('live', 'test')),
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'applied', 'review', 'returned', 'closed')),
  offer         jsonb NOT NULL,
  halalas       integer NOT NULL CHECK (halalas > 0),
  ref           text UNIQUE,                            -- رقمُ الفاتورة عند البوّابة
  url           text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,                   -- بعدها لا يُدفع الرابط
  next_check_at timestamptz,                            -- متى تسأل المهمّةُ عنه
  asked_at      timestamptz,                            -- آخرُ مرّةٍ سألناها
  checks        integer NOT NULL DEFAULT 0,
  seen          text,                                   -- آخرُ ما قالته البوّابة عنه
  paid_at       timestamptz,
  payment_id    text,                                   -- صفُّه في `subscription_payments`
  problem       text,                                   -- لماذا ينتظر المدير
  done_at       timestamptz,
  done_by       text,
  note          text
);
CREATE INDEX IF NOT EXISTS sub_checkouts_store ON taki_internal.sub_checkouts (store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sub_checkouts_new   ON taki_internal.sub_checkouts (created_at DESC);   -- قائمةُ المدير: الأحدثُ أوّلاً
CREATE INDEX IF NOT EXISTS sub_checkouts_due   ON taki_internal.sub_checkouts (next_check_at) WHERE next_check_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS sub_checkouts_look  ON taki_internal.sub_checkouts (created_at DESC) WHERE status = 'review';

-- باقتان مختلفتان لمتجرٍ واحد: الأوسعُ تسري أوّلاً ثمّ الأصغر، ولا يضيع يومٌ دُفع. هنا التي تسري أوّلاً،
-- وفي `store_profiles` الأخيرةُ وتاريخُ نهاية الحقّ كلِّه.
CREATE TABLE IF NOT EXISTS taki_internal.lead_package (
  store_id   text PRIMARY KEY REFERENCES public.store_profiles(store_id) ON DELETE CASCADE,
  package_id integer,
  branches   integer NOT NULL CHECK (branches >= 1),
  days       integer NOT NULL CHECK (days >= 1),
  amount     numeric NOT NULL DEFAULT 0 CHECK (amount >= 0),
  ends_at    timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lead_package_ends ON taki_internal.lead_package (ends_at);

ALTER TABLE taki_internal.sub_pay       ENABLE ROW LEVEL SECURITY;
ALTER TABLE taki_internal.sub_checkouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE taki_internal.lead_package  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON taki_internal.sub_pay, taki_internal.sub_checkouts, taki_internal.lead_package FROM PUBLIC, anon, authenticated, service_role;

-- إعدادُ الضريبة لحظةَ الدفع: الفاتورةُ تُقرأ به أبداً ولو غيّرته الإدارةُ بعدها. وما سبق هذا الإصدارَ فراغ.
ALTER TABLE public.subscription_payments ADD COLUMN IF NOT EXISTS tax jsonb;
COMMENT ON COLUMN public.subscription_payments.tax IS 'لقطةُ tax_settings لحظةَ الدفع — يقرؤها كلُّ من يعرض الفاتورة، وفراغُها يعني إعدادَ اليوم';

-- ما اشتُري وله موعدُه المستقلّ عن باقة المتجر: من متجر أبل أو جوجل، أو باقةُ الموقع التي تسري أوّلاً (`web`، ولا تتجدّد).
CREATE OR REPLACE VIEW taki_internal.app_purchases AS
SELECT i.id, i.store_id, i.platform, i.package_id, i.max_branches, i.latest_txn_id, i.purchase_key,
       i.auto_renew AND i.status <> 'canceled' AS renews, i.expires_at AS ends_at,
       i.expires_at + CASE WHEN i.auto_renew AND i.status <> 'canceled' THEN interval '24 hours' ELSE interval '0' END AS covers_until,
       i.status = 'grace' AS in_grace   -- تعذّر تحصيلُ تجديده: ينتهي بانتهاء المهلة ما لم تُحدَّث وسيلةُ الدفع
  FROM public.store_iap_subscriptions i
 WHERE i.store_id IS NOT NULL AND i.expires_at IS NOT NULL AND i.status IN ('active', 'grace', 'canceled')
   AND (i.environment = 'Production'
        OR (SELECT btrim(value::text, '" ') = 'true' FROM public.platform_settings WHERE key = 'iap_allow_sandbox'))
UNION ALL
SELECT md5(l.store_id)::uuid, l.store_id, 'web', l.package_id, l.branches, NULL, NULL, false, l.ends_at, l.ends_at, false
  FROM taki_internal.lead_package l;

-- حالُ كلّ متجر (كما في v17.45)، وموعدُ نزول السقف يحسب كلَّ ما يسري له لا اثنين فقط.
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
               a.ends_at AS app_ends, a.covers_until AS app_until, a.renews AS app_renews, a.renews_at, a.cap AS app_cap, a.wide_ends, a.wide_renews,
               sp.package_branches, sp.custom_branches, sp AS profile,
               (SELECT taki_internal.subscription_required()) AS required
          FROM public.store_profiles sp
          LEFT JOIN LATERAL (SELECT max(p.ends_at) AS ends_at, max(p.covers_until) AS covers_until, bool_or(p.renews) AS renews,
                                    min(p.ends_at) FILTER (WHERE p.renews AND NOT p.in_grace AND p.ends_at > now()) AS renews_at, max(p.max_branches) AS cap,
                                    -- وأوسعُ مشترياته وحده: متى ينتهي، وهل يتجدّد؟
                                    (array_agg(p.ends_at ORDER BY p.max_branches DESC NULLS LAST, p.renews DESC, p.ends_at DESC))[1] AS wide_ends,
                                    (array_agg(p.renews  ORDER BY p.max_branches DESC NULLS LAST, p.renews DESC, p.ends_at DESC))[1] AS wide_renews
                               FROM taki_internal.app_purchases p WHERE p.store_id = sp.store_id AND p.covers_until > now()) a ON true) x
 CROSS JOIN LATERAL (SELECT CASE
          WHEN x.paid_until = 'infinity'::timestamptz        THEN 'exempt'
          WHEN GREATEST(x.paid_until, x.app_until) > now()   THEN 'paid'
          WHEN NOT x.required                                THEN 'free_all'
          WHEN x.free_until IS NULL AND COALESCE(x.free_left, 1) > 0 THEN 'waiting'
          WHEN x.free_until > now()                          THEN 'free_period'
          ELSE 'ended' END AS state) st
 -- له أكثرُ من حقٍّ يسري (باقتُنا · باقةُ الموقع التي تسري أوّلاً · مشتراه من متجر التطبيقات)، والأوسعُ ينتهي أوّلاً: حقُّه باقٍ
 -- بغيره، وسقفُه ينزل يومَها.
 CROSS JOIN LATERAL (SELECT CASE WHEN x.app_until > now() THEN CASE
          WHEN x.paid_until > now() AND isfinite(x.paid_until) AND (x.app_renews OR x.paid_until < x.app_ends)
               AND x.package_branches > GREATEST(x.app_cap, x.custom_branches) AND NOT taki_internal.renews_free(x.profile) THEN x.paid_until
          WHEN NOT x.wide_renews AND (x.app_renews OR x.wide_ends < GREATEST(x.paid_until, x.app_ends))
               AND x.app_cap > GREATEST(CASE WHEN x.paid_until > now() THEN x.package_branches END, x.custom_branches)       THEN x.wide_ends
          END END AS cap_falls_at) f;

-- من يدفع الآن، وما يساويه في الشهر (٣٠ يوماً) — تعريفٌ واحدٌ لكلّ شاشات الإيراد: ما دُفع فعلاً على المدّة التي دُفع عنها.
-- ومن له باقتان تُحسب التي تسري؛ والثانيةُ حين يأتي دورُها.
CREATE OR REPLACE VIEW taki_internal.paying_stores AS
SELECT q.store_id, sum(q.amount) AS amount, max(q.ends_at) AS ends_at, round(sum(q.amount * 30.0 / GREATEST(q.days, 1)), 2) AS monthly
  FROM (SELECT sp.store_id, taki_internal.paid_amount(sp.subscription_amount, sp.discount_percentage) AS amount, sp.subscription_expires_at AS ends_at, COALESCE(sp.package_days, 30) AS days
          FROM public.store_profiles sp
         WHERE sp.subscription_plan <> 'free' AND sp.subscription_expires_at > now() AND taki_internal.paid_amount(sp.subscription_amount, sp.discount_percentage) > 0
           AND NOT EXISTS (SELECT 1 FROM taki_internal.lead_package l WHERE l.store_id = sp.store_id AND l.ends_at > now())
        UNION ALL
        SELECT l.store_id, l.amount, GREATEST(l.ends_at, sp.subscription_expires_at), l.days
          FROM taki_internal.lead_package l JOIN public.store_profiles sp ON sp.store_id = l.store_id
         WHERE l.ends_at > now() AND l.amount > 0
        UNION ALL
        SELECT a.store_id, p.amount, a.ends_at, taki_internal.days_between(p.period_start, p.period_end)
          FROM taki_internal.app_purchases a
          JOIN public.subscription_payments p ON p.id = a.platform || ':' || COALESCE(a.latest_txn_id, a.purchase_key) AND p.status = 'paid' AND p.amount > 0
         WHERE a.covers_until > now()) q
  JOIN public.users u ON u.id = q.store_id AND u.user_type <> 'admin' AND u.deleted_at IS NULL AND NOT COALESCE(u.is_suspended, false)
 GROUP BY q.store_id;

-- ═══ ② أين تقع الباقةُ المدفوعة من اشتراك صاحبها ═══
-- ما يُدفع لباقةٍ سعرُها p_price: الصافي والضريبةُ والإجمالي — حسابٌ واحدٌ للعرض والدفع والفاتورة والبريد.
CREATE OR REPLACE FUNCTION taki_internal.bill(p_price numeric, p_tax jsonb)
 RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT jsonb_build_object('vat_on', t.on_, 'rate', t.rate, 'net', q.price - CASE WHEN t.incl THEN v.vat ELSE 0 END, 'vat', v.vat,
                            'total', q.price + CASE WHEN t.incl THEN 0 ELSE v.vat END)
    FROM (SELECT round(GREATEST(COALESCE(p_price, 0), 0), 2) AS price) q
   CROSS JOIN (SELECT COALESCE((p_tax->>'vat_enabled')::boolean, false) AS on_,
                      COALESCE(NULLIF(p_tax->>'vat_rate', '')::numeric, 15) AS rate,
                      COALESCE((p_tax->>'prices_include_vat')::boolean, true) AS incl) t
   CROSS JOIN LATERAL (SELECT CASE WHEN NOT t.on_ THEN 0
                                   WHEN t.incl    THEN round(q.price * t.rate / (100 + t.rate), 2)
                                   ELSE round(q.price * t.rate / 100, 2) END AS vat) v
$function$;

-- إعدادُ الضريبة كما يُطبَّق. ولا ضريبةَ بلا رقمٍ ضريبيٍّ صالح: من لا رقمَ له لا يُحصّلها، وفاتورتُه تقول ذلك.
CREATE OR REPLACE FUNCTION taki_internal.tax_now()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE WHEN COALESCE((t.v->>'vat_enabled')::boolean, false) AND NOT public.taki_is_saudi_vat(t.v->>'vat_number')
              THEN t.v || '{"vat_enabled": false}'::jsonb ELSE t.v END
    FROM (SELECT COALESCE((SELECT s.value FROM public.platform_settings s WHERE s.key = 'tax_settings' AND jsonb_typeof(s.value) = 'object'), '{}'::jsonb) AS v) t
$function$;

-- وتُكتب مع كلّ دفعةٍ كما كانت يومَها: فاتورةٌ صدرت لا يغيّرها تعديلٌ بعدها. وما دُفع في متجر أبل أو جوجل هو الإجماليّ: لا يُضاف
-- إليه شيء.
CREATE OR REPLACE FUNCTION taki_internal.tg_payment_tax()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  NEW.tax := taki_internal.tax_now();
  IF NEW.metadata->>'platform' IN ('apple', 'google') THEN NEW.tax := NEW.tax || '{"prices_include_vat": true}'::jsonb; END IF;
  RETURN NEW;
END
$function$;

-- القاعدة: الباقةُ نفسُها تُضاف أيّامُها إلى ما بقي، والأوسعُ تبدأ الآن وتُكمل الحاليّةُ بعدها، وما ليس أوسعَ
-- يبدأ بعد الحاليّة. فلا يضيع يومٌ دُفع، ولا ينزل سقفٌ قبل موعده. وباقةٌ ثالثةٌ تنتظر انتهاءَ الأولى.
-- والباقةُ نفسُها إن ضاقت بعد أن اشتراها (قلّلت الإدارةُ مواقعَها) باقةٌ أخرى: تبدأ بعدها ولا تُضيّقها.
--   how: new · more (تُمدّد الأخيرة) · more_first (تُمدّد التي تسري أوّلاً) · first · after، أو error.
--   starts_at/ends_at: مدّةُ هذه الدفعة. until: نهايةُ حقّه كلِّه بعدها.
CREATE OR REPLACE FUNCTION taki_internal.place_package(p_store_id text, p_package_id integer, p_max integer, p_days integer)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  sp    public.store_profiles;
  l     taki_internal.lead_package;
  v_add interval := make_interval(days => p_days);
  v_id  integer;
  v_cap integer;
  v_end timestamptz;
  v_free boolean := false;   -- الجاريةُ بلا مقابلٍ وتتجدّد وحدها
BEGIN
  SELECT * INTO sp FROM public.store_profiles x WHERE x.store_id = p_store_id;
  SELECT * INTO l  FROM taki_internal.lead_package x WHERE x.store_id = p_store_id AND x.ends_at > now();
  IF sp.subscription_plan <> 'free' AND COALESCE(sp.subscription_expires_at, 'infinity'::timestamptz) > now() THEN
    IF sp.subscription_expires_at IS NULL THEN RETURN jsonb_build_object('error', 'exempt'); END IF;
    v_id := sp.subscription_package_id; v_cap := COALESCE(sp.package_branches, sp.max_branches, 1); v_end := sp.subscription_expires_at;
    v_free := taki_internal.renews_free(sp);
  ELSIF l.store_id IS NOT NULL THEN
    v_id := l.package_id; v_cap := l.branches; v_end := l.ends_at; l := NULL;
  ELSE
    RETURN jsonb_build_object('how', 'new', 'starts_at', now(), 'ends_at', now() + v_add, 'until', now() + v_add);
  END IF;

  IF p_package_id = v_id AND p_max >= v_cap THEN
    RETURN jsonb_build_object('how', 'more', 'starts_at', v_end, 'ends_at', v_end + v_add, 'until', v_end + v_add);
  ELSIF p_package_id = l.package_id AND p_max >= l.branches THEN
    RETURN jsonb_build_object('how', 'more_first', 'starts_at', l.ends_at, 'ends_at', l.ends_at + v_add, 'until', v_end + v_add);
  ELSIF l.store_id IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'two_packages', 'after', l.ends_at);
  ELSIF p_max > v_cap THEN
    RETURN jsonb_build_object('how', 'first', 'starts_at', now(), 'ends_at', now() + v_add, 'until', v_end + v_add);
  ELSIF v_free THEN
    -- لا يأتي دورُ ما بعدها أبداً، وعددُ مواقعها يكفيه: لا يُباع له ما لا يستعمله.
    RETURN jsonb_build_object('error', 'covered');
  END IF;
  RETURN jsonb_build_object('how', 'after', 'starts_at', v_end, 'ends_at', v_end + v_add, 'until', v_end + v_add);
END
$function$;

-- يُدخل باقةً دُفع ثمنُها في اشتراك صاحبها، كما عُرضت عليه يومَ ضغط «ادفع» — لا كما صارت في الباقات بعدها.
CREATE OR REPLACE FUNCTION taki_internal.add_paid_package(p_store_id text, p_offer jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_id    integer := (p_offer->>'id')::int;
  v_max   integer := (p_offer->>'max')::int;
  v_days  integer := (p_offer->>'days')::int;
  v_price numeric := (p_offer->>'price')::numeric;
  v_add   interval := make_interval(days => (p_offer->>'days')::int);
  sp      public.store_profiles;
  v       jsonb;
  v_how   text;
  v_ended boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_store_id AND u.deleted_at IS NULL) THEN RETURN jsonb_build_object('error', 'account_gone'); END IF;
  -- متجرُ الإدارة لا يلزمه اشتراك.
  IF EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_store_id AND u.user_type = 'admin') THEN RETURN jsonb_build_object('error', 'exempt'); END IF;
  PERFORM set_config('taki.sub_notice', 'off', true);   -- رسالةٌ واحدةٌ تُرسل من هنا، ومشغّلُ الجدول ساكت
  INSERT INTO public.store_profiles (store_id, subscription_plan, subscription_amount, max_branches)
  VALUES (p_store_id, 'free', 0, taki_internal.default_location_cap()) ON CONFLICT (store_id) DO NOTHING;
  SELECT * INTO sp FROM public.store_profiles x WHERE x.store_id = p_store_id FOR UPDATE;

  v := taki_internal.place_package(p_store_id, v_id, v_max, v_days);
  IF v ? 'error' THEN RETURN v; END IF;
  v_how   := v->>'how';
  v_ended := sp.subscription_ended_at IS NOT NULL;

  -- انتهت الأخيرةُ وبقيت الأولى وحدها (عدّلت الإدارةُ التاريخ): تصير هي الأخيرة.
  IF v_how <> 'new' AND (sp.subscription_plan = 'free' OR sp.subscription_expires_at <= now()) THEN
    UPDATE public.store_profiles x
       SET subscription_plan = 'premium', subscription_package_id = l.package_id, package_branches = l.branches, package_days = l.days,
           subscription_amount = l.amount, discount_percentage = 0, subscription_expires_at = l.ends_at, auto_renew = false,
           subscription_canceled_at = NULL, updated_at = now()
      FROM taki_internal.lead_package l WHERE l.store_id = x.store_id AND x.store_id = p_store_id RETURNING x.* INTO sp;
    DELETE FROM taki_internal.lead_package WHERE store_id = p_store_id;
  END IF;

  IF v_how = 'first' THEN
    -- باقةٌ قديمةٌ لم يُسجَّل عددُ مواقعها: يُثبَّت ما هي عليه قبل أن ترفعه الأوسع، فتعود إليه بعدها.
    UPDATE public.store_profiles SET package_branches = max_branches WHERE store_id = p_store_id AND package_branches IS NULL;
    INSERT INTO taki_internal.lead_package AS l (store_id, package_id, branches, days, amount, ends_at)
    VALUES (p_store_id, v_id, v_max, v_days, v_price, now() + v_add)
    ON CONFLICT (store_id) DO UPDATE SET package_id = EXCLUDED.package_id, branches = EXCLUDED.branches, days = EXCLUDED.days,
           amount = EXCLUDED.amount, ends_at = EXCLUDED.ends_at, updated_at = now();
  ELSIF v_how = 'more_first' THEN
    UPDATE taki_internal.lead_package SET branches = v_max, days = v_days, amount = v_price, ends_at = ends_at + v_add, updated_at = now()
     WHERE store_id = p_store_id;
  ELSIF v_how = 'after' THEN
    INSERT INTO taki_internal.lead_package AS l (store_id, package_id, branches, days, amount, ends_at)
    VALUES (p_store_id, sp.subscription_package_id, COALESCE(sp.package_branches, sp.max_branches, 1), GREATEST(COALESCE(sp.package_days, 30), 1),
            taki_internal.paid_amount(sp.subscription_amount, sp.discount_percentage), sp.subscription_expires_at)
    ON CONFLICT (store_id) DO UPDATE SET package_id = EXCLUDED.package_id, branches = EXCLUDED.branches, days = EXCLUDED.days,
           amount = EXCLUDED.amount, ends_at = EXCLUDED.ends_at, updated_at = now();
  END IF;

  IF v_how IN ('first', 'more_first') THEN
    -- الحاليّةُ لا يتغيّر فيها إلّا موعدُها: تُكمل ما بقي منها بعد الأوسع.
    UPDATE public.store_profiles SET subscription_expires_at = subscription_expires_at + v_add, updated_at = now() WHERE store_id = p_store_id;
  ELSE
    UPDATE public.store_profiles
       SET subscription_plan = 'premium', subscription_package_id = v_id, package_branches = v_max, package_days = v_days,
           subscription_amount = v_price, discount_percentage = 0, subscription_expires_at = (v->>'ends_at')::timestamptz,
           -- بدايةُ الاشتراك لا تُعاد عند التجديد.
           subscription_started_at = COALESCE(subscription_started_at, now()),
           -- ما يُدفع على الموقع لا يتجدّد وحده: لا نحتفظ ببطاقة أحد.
           auto_renew = false, subscription_canceled_at = NULL, updated_at = now()
     WHERE store_id = p_store_id;
  END IF;

  PERFORM taki_internal.tell_store('sub_new', p_store_id, CASE WHEN v_ended THEN 'turn_on' WHEN v_how = 'after' THEN 'after_current' WHEN v_how IN ('first', 'more_first') THEN 'then_other' ELSE 'details' END,
    (v->>'ends_at')::timestamptz, false, v_id, GREATEST(v_max, sp.custom_branches), (p_offer->>'total')::numeric, p_mail => false);   -- وبريدُه يُرسله مشغّلُ الدفعة ومعه الفاتورة
  RETURN v || jsonb_build_object('was_ended', v_ended);
END
$function$;

CREATE OR REPLACE FUNCTION taki_internal.tg_lead_settle()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  PERFORM taki_internal.settle(COALESCE(NEW.store_id, OLD.store_id));
  RETURN NULL;
END
$function$;

-- ═══ ③ الدفع: يُفتح، ويُسأل عنه، ويُنفَّذ مرّةً واحدة ═══
-- هل يُدفع لهذه الباقة الآن من هذا المتجر؟ ما يُعرض على صاحبها هو ما يُدفع بعينه.
CREATE OR REPLACE FUNCTION taki_internal.package_offer(p_store_id text, p_package jsonb)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tax   jsonb   := taki_internal.tax_now();
  v_price numeric := taki_internal.package_net(p_package);
  v_max   integer := GREATEST(COALESCE((p_package->>'max')::int, 1), 1);
  v_days  integer := LEAST(GREATEST(COALESCE((p_package->>'durationDays')::int, 30), 1), 730);
  v_bill  jsonb   := taki_internal.bill(v_price, v_tax);
  v_place jsonb;
BEGIN
  IF NOT COALESCE((p_package->>'active')::boolean, false) THEN RETURN jsonb_build_object('error', 'bad_package'); END IF;
  IF COALESCE(v_price, 0) <= 0 THEN RETURN jsonb_build_object('error', 'no_price'); END IF;
  v_place := taki_internal.place_package(p_store_id, (p_package->>'id')::int, v_max, v_days);
  RETURN jsonb_build_object('id', (p_package->>'id')::int, 'ar', p_package->>'ar', 'en', p_package->>'en', 'max', v_max, 'days', v_days,
           -- ما يصير لمتجره بها: وسقفٌ خصّته به الإدارةُ لا تُنزله باقة.
           'cap', GREATEST(v_max, (SELECT sp.custom_branches FROM public.store_profiles sp WHERE sp.store_id = p_store_id)),
           'price', v_price, 'tax', v_tax, 'halalas', ((v_bill->>'total')::numeric * 100)::int) || v_bill || v_place;
END
$function$;

-- لماذا لا يدفع هذا المتجرُ الآن؟ NULL يعني: يدفع.
CREATE OR REPLACE FUNCTION taki_internal.pay_refusal(p_store_id text)
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE u public.users;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM taki_internal.sub_pay WHERE is_open) THEN RETURN 'closed'; END IF;
  SELECT * INTO u FROM public.users x WHERE x.id = p_store_id AND x.deleted_at IS NULL;
  IF u.id IS NULL OR u.user_type NOT IN ('seller', 'admin') THEN RETURN 'not_seller'; END IF;
  IF u.user_type = 'admin' OR EXISTS (SELECT 1 FROM taki_internal.store_subscription s WHERE s.store_id = p_store_id AND s.state = 'exempt') THEN RETURN 'exempt'; END IF;
  IF COALESCE(u.is_suspended, false) THEN RETURN 'suspended'; END IF;
  IF NOT taki_internal.subscription_required() THEN RETURN 'free_mode'; END IF;
  -- لا يُلزم أحدٌ بالدفع قبل أن يستطيع البيع: التوثيقُ أوّلاً.
  IF taki_internal.needs_verification(p_store_id) THEN RETURN 'verify_first'; END IF;
  -- ومن يخصم منه متجرُ أبل أو جوجل لا يُؤخذ منه مرّتين.
  IF EXISTS (SELECT 1 FROM taki_internal.app_purchases a WHERE a.store_id = p_store_id AND a.platform <> 'web' AND a.covers_until > now()) THEN RETURN 'app_store'; END IF;
  -- دفع ولم تُفعَّل باقتُه بعد: ينتظر قرارَ الإدارة، ولا يُؤخذ منه ثمنٌ ثانٍ قبله.
  IF EXISTS (SELECT 1 FROM taki_internal.sub_checkouts c WHERE c.store_id = p_store_id AND c.kind = 'package' AND c.status = 'review' AND c.env = 'live'
               AND c.problem IS DISTINCT FROM 'missing') THEN RETURN 'under_review'; END IF;
  RETURN NULL;
END
$function$;

-- يفتح محاولةَ دفعٍ أو يُعيد المفتوحةَ للباقة نفسِها بالمبلغ نفسِه: ضغطتان لا تُنتجان رابطين.
-- p_halalas وp_max وp_days: ما رآه صاحبُها على زرّ الدفع. تغيّر المبلغُ أو المواقعُ أو الأيّامُ بعدها؟ لا يدفع ثمنَ غير ما رأى.
CREATE OR REPLACE FUNCTION public.sub_pay_begin(p_store_id text, p_package_id integer, p_halalas integer, p_max integer, p_days integer)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_why   text;
  v_offer jsonb;
  c       taki_internal.sub_checkouts;
  v_env   text;
  v_old   jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('taki_sub_pay:' || p_store_id));
  v_why := taki_internal.pay_refusal(p_store_id);
  IF v_why IS NOT NULL THEN RETURN jsonb_build_object('error', v_why); END IF;
  v_offer := taki_internal.package_offer(p_store_id, taki_internal.package_of(p_package_id));
  IF v_offer ? 'error' THEN RETURN jsonb_build_object('error', v_offer->>'error', 'after', v_offer->>'after'); END IF;
  IF (v_offer->>'halalas')::int IS DISTINCT FROM p_halalas OR (v_offer->>'max')::int IS DISTINCT FROM p_max OR (v_offer->>'days')::int IS DISTINCT FROM p_days THEN
    RETURN jsonb_build_object('error', 'price_changed');
  END IF;
  SELECT env INTO v_env FROM taki_internal.sub_pay;
  DELETE FROM taki_internal.sub_checkouts x WHERE x.store_id = p_store_id AND x.status = 'closed' AND x.paid_at IS NULL AND x.created_at < now() - interval '90 days';

  -- صفحةٌ تُفتح له الآن عند البوّابة: ينتظرها. (وما قبلها يُلغى حين تُفتح، فلا يُعاد إليه.)
  IF EXISTS (SELECT 1 FROM taki_internal.sub_checkouts x WHERE x.store_id = p_store_id AND x.kind = 'package' AND x.status = 'open' AND x.ref IS NULL
               AND x.created_at > now() - interval '30 seconds') THEN
    RETURN jsonb_build_object('error', 'busy');
  END IF;
  SELECT * INTO c FROM taki_internal.sub_checkouts x
   WHERE x.store_id = p_store_id AND x.kind = 'package' AND x.status = 'open' AND x.env = v_env AND x.url IS NOT NULL
     AND x.seen IS DISTINCT FROM 'failed'   -- رُفضت بطاقتُه فيها: يبدأ بصفحةٍ جديدة
     AND x.offer->>'id' = v_offer->>'id' AND x.offer->>'max' = v_offer->>'max' AND x.offer->>'days' = v_offer->>'days'
     AND x.offer->'tax' = v_offer->'tax'   -- والفاتورةُ تُكتب بالضريبة التي فُتحت بها صفحتُها
     AND x.halalas = p_halalas AND x.expires_at > now() + interval '10 minutes'
   ORDER BY x.created_at DESC LIMIT 1;
  IF c.id IS NOT NULL THEN
    RETURN jsonb_build_object('id', c.id, 'url', c.url, 'reused', true);
  END IF;
  -- من يبدّل الباقةَ مراراً لا يفتح عند البوّابة روابطَ بلا حساب. وما لم يُفتح لعطلٍ عندها لا يُحسب عليه.
  IF (SELECT count(*) FROM taki_internal.sub_checkouts x WHERE x.store_id = p_store_id AND x.ref IS NOT NULL AND x.created_at > now() - interval '1 hour') >= 12 THEN
    RETURN jsonb_build_object('error', 'slow_down');
  END IF;
  -- روابطُه السابقة: تُسأل عنها البوّابةُ أوّلاً (قد يكون دفع إحداها ولم يصلنا خبرُها)، ثمّ تُلغى عندها بعد أن يُفتح الجديد.
  -- ولا تُغلق هنا: ما دُفع منها قبل الإلغاء يُنفَّذ.
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id, 'ref', x.ref, 'env', x.env)), '[]'::jsonb) INTO v_old FROM taki_internal.sub_checkouts x
   WHERE x.store_id = p_store_id AND x.kind = 'package' AND x.status = 'open' AND x.ref IS NOT NULL AND x.env = v_env;
  INSERT INTO taki_internal.sub_checkouts (store_id, env, offer, halalas, expires_at)
  VALUES (p_store_id, v_env, v_offer, p_halalas, date_trunc('second', now() + interval '2 hours')) RETURNING * INTO c;
  RETURN jsonb_build_object('id', c.id, 'halalas', c.halalas, 'expires_at', c.expires_at, 'cancel', v_old,
           'package', jsonb_build_object('ar', COALESCE(v_offer->>'ar', 'باقة تاكي'), 'en', COALESCE(v_offer->>'en', 'TAKI plan'), 'max', v_offer->'max', 'days', v_offer->'days'));
END
$function$;

-- فُتحت الفاتورةُ عند البوّابة: رقمُها ورابطُها. وما لم تُفتح يُغلق — لا رابطَ له عند أحدٍ فلا يُدفع.
CREATE OR REPLACE FUNCTION public.sub_pay_ready(p_id uuid, p_ref text, p_url text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE c taki_internal.sub_checkouts;
BEGIN
  IF NULLIF(btrim(p_ref), '') IS NULL OR COALESCE(p_url, '') !~ '^https://' THEN
    UPDATE taki_internal.sub_checkouts SET status = 'closed', seen = 'not_created', done_at = now() WHERE id = p_id AND status = 'open' AND ref IS NULL;
    RETURN jsonb_build_object('ok', false);
  END IF;
  UPDATE taki_internal.sub_checkouts SET ref = btrim(p_ref), url = p_url, next_check_at = now() + interval '2 minutes'
   WHERE id = p_id AND status = 'open' AND ref IS NULL RETURNING * INTO c;
  IF c.id IS NULL THEN RETURN jsonb_build_object('ok', false); END IF;
  -- صفحاتُه السابقةُ تُلغى الآن عند البوّابة: لا يُعاد أحدٌ إلى صفحةٍ ملغاة. ورقمُها يبقى: ما دُفع قبل إلغائها يُنفَّذ.
  UPDATE taki_internal.sub_checkouts SET url = NULL
   WHERE store_id = c.store_id AND kind = 'package' AND c.kind = 'package' AND status = 'open' AND env = c.env AND id <> c.id AND url IS NOT NULL;
  -- فتحت البوّابةُ صفحة: زال ما كان.
  UPDATE taki_internal.sub_pay SET problem = NULL, problem_at = NULL, silent_since = NULL,
         tell_after = CASE WHEN tell_after > now() + interval '1 hour' THEN now() + interval '1 hour' ELSE tell_after END
   WHERE (problem IS NOT NULL OR silent_since IS NOT NULL) AND env = c.env;
  RETURN jsonb_build_object('ok', true);
END
$function$;

-- خبرٌ لمن يملك الأمورَ الماليّة في الإدارة. ولا يمنع ما كُتب قبله: هو في لوحته على كلّ حال.
CREATE OR REPLACE FUNCTION taki_internal.tell_admins_pay(p_title_ar text, p_title_en text, p_body_ar text, p_body_en text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  SELECT u.id, p_title_ar, p_title_en, p_body_ar, p_body_en, 'system',
         jsonb_build_object('audience', 'admin', 'kind', 'sub_pay', 'actionUrl', '/admin?tab=sellers', 'action_url', '/admin?tab=sellers')
    FROM public.users u
   WHERE u.user_type = 'admin' AND u.deleted_at IS NULL AND COALESCE(u.is_super_admin, false);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'tell_admins_pay: %', SQLSTATE;
END
$function$;

-- يُدخل باقةَ المحاولة ويكتب دفعتَها — معاً أو لا شيء. تُعيد سببَ التعذّر أو NULL.
CREATE OR REPLACE FUNCTION taki_internal.fulfil_checkout(p_id uuid, p_paid_at timestamptz)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  c     taki_internal.sub_checkouts;
  v     jsonb;
  v_pay text;
BEGIN
  SELECT * INTO c FROM taki_internal.sub_checkouts x WHERE x.id = p_id;
  v_pay := 'moyasar:' || c.ref;   -- مفتاحُ الجدول: فاتورةٌ واحدة = دفعةٌ واحدة مهما تكرّر الجواب
  v := taki_internal.add_paid_package(c.store_id, c.offer);
  IF v ? 'error' THEN RETURN v->>'error'; END IF;
  INSERT INTO public.subscription_payments (id, merchant_id, amount, currency, status, payment_method, gateway_provider, gateway_reference,
         branches_count, period_start, period_end, paid_at, tax, metadata)
  VALUES (v_pay, c.store_id, (c.offer->>'price')::numeric, 'SAR', 'paid', 'online', 'moyasar', c.ref,
          (c.offer->>'max')::int, (v->>'starts_at')::timestamptz, (v->>'ends_at')::timestamptz, p_paid_at, c.offer->'tax',
          jsonb_build_object('package_id', c.offer->'id', 'platform', 'web', 'renewal', false, 'was_ended', v->'was_ended', 'how', v->'how', 'checkout', c.id));
  UPDATE taki_internal.sub_checkouts SET payment_id = v_pay WHERE id = p_id;
  RETURN NULL;
EXCEPTION
  -- صفُّ المتجر مشغولٌ الآن: تُعاد المحاولةُ كاملةً بعد قليل، ولا تُحسب تعذّراً.
  WHEN deadlock_detected OR lock_not_available OR serialization_failure THEN RAISE;
  WHEN OTHERS THEN
    RAISE WARNING 'fulfil_checkout: %', SQLERRM;
    RETURN 'failed:' || SQLSTATE;
END
$function$;

-- محاولةٌ تنتظر قرارَ المدير: وصل مالُها ولم تُفعَّل به باقة، أو لا تعرفها البوّابةُ بالمفتاح المحفوظ فلا نعلم أدُفعت أم لا.
CREATE OR REPLACE FUNCTION taki_internal.tell_review(c taki_internal.sub_checkouts, p_why text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_store text := (SELECT COALESCE(NULLIF(btrim(u.shop), ''), NULLIF(btrim(u.name), '')) FROM public.users u WHERE u.id = c.store_id);
  v_ar    text := taki_internal.money_text(c.halalas / 100.0, false) || COALESCE(' من «' || v_store || '»', '');
  v_en    text := taki_internal.money_text(c.halalas / 100.0, true) || COALESCE(' from “' || v_store || '”', '');
BEGIN
  IF p_why = 'missing' THEN
    -- عشراتٌ معاً حين يُبدَّل حسابُ البوّابة: خبرٌ واحدٌ في الساعة، وفي بطاقة الدفع كلُّ ما ينتظر.
    UPDATE taki_internal.sub_pay SET lost_after = now() + interval '1 hour' WHERE COALESCE(lost_after <= now(), true);
    IF NOT FOUND THEN RETURN; END IF;
    PERFORM taki_internal.tell_admins_pay('💳 محاولة دفع اشتراك تنتظر قرارك', '💳 A subscription payment attempt needs your decision',
      'محاولة دفع ' || v_ar || ' لا تجدها بوابة الدفع بالمفتاح المحفوظ الآن، فلا نعرف هل وصل مالها. ابحث عنها في حساب البوابة الذي كان قبله، ثم أنهها من بطاقة «الدفع من الموقع» في شاشة التجّار.',
      'The payment gateway cannot find an attempt to pay ' || v_en || ' with the key saved now, so we do not know whether its money arrived. Look for it in the gateway account used before, then finish it in the «الدفع من الموقع» card in the «التجّار» screen.');
  ELSE
    PERFORM taki_internal.tell_admins_pay('💳 دفعة اشتراك تنتظر قرارك', '💳 A subscription payment needs your decision',
      'وصل مبلغ ' || v_ar || ' ولم تُفعّل به باقة. افتح بطاقة «الدفع من الموقع» في شاشة التجّار: فعّل الباقة، أو سجّل أنك رددت المبلغ.',
      'A payment of ' || v_en || ' arrived and no package was activated. Open the «الدفع من الموقع» card in the «التجّار» screen: activate the package, or record that you returned the money.');
  END IF;
END
$function$;

-- ما قالته البوّابةُ عن فاتورةٍ سألناها عنها بمفتاحنا: {ref, status, amount, currency, paid_at}.
-- وحده الجوابُ عن سؤالنا يصل هنا — لا ما يحمله المتصفّح ولا ما يُرسَل إلى عنوان الإشعار.
CREATE OR REPLACE FUNCTION taki_internal.settle_checkout(p_id uuid, p_seen jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  c       taki_internal.sub_checkouts;
  v_seen  text := left(lower(COALESCE(p_seen->>'status', '')), 40);
  v_paid  timestamptz;
  v_why   text;
BEGIN
  SELECT * INTO c FROM taki_internal.sub_checkouts x WHERE x.id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'unknown'); END IF;
  -- التي لم تعرفها البوّابةُ يومَها (`missing`) تُبتّ متى عرفتها.
  IF c.status IN ('applied', 'returned') OR (c.status = 'review' AND c.problem IS DISTINCT FROM 'missing') OR c.ref IS NULL OR c.ref IS DISTINCT FROM p_seen->>'ref' THEN
    RETURN jsonb_build_object('status', c.status);
  END IF;

  -- والمغلقةُ إن دُفعت بعد إغلاقها تُنفَّذ كذلك: مالٌ وصل لا يُترك بلا أثر.
  IF v_seen = 'paid' THEN
    BEGIN v_paid := (p_seen->>'paid_at')::timestamptz; EXCEPTION WHEN OTHERS THEN v_paid := NULL; END;
    v_paid := LEAST(COALESCE(v_paid, now()), now());
    IF p_seen->>'amount' IS DISTINCT FROM c.halalas::text OR upper(COALESCE(p_seen->>'currency', '')) <> 'SAR' THEN v_why := 'amount';
    ELSIF c.kind = 'package' AND c.env <> 'live' THEN v_why := 'test_money';
    ELSIF c.kind = 'package' THEN v_why := taki_internal.fulfil_checkout(c.id, v_paid);
    ELSE
      -- ريالُ التجربة: أُثبت المفتاحُ المحفوظُ نفسُه، لا مفتاحٌ بُدّل بعد فتح الرابط.
      UPDATE taki_internal.sub_pay SET proved_at = now(), problem = NULL, problem_at = NULL WHERE env = c.env AND saved_at <= c.created_at;
    END IF;
    UPDATE taki_internal.sub_checkouts
       SET status = CASE WHEN v_why IS NULL THEN 'applied' ELSE 'review' END, problem = v_why, seen = v_seen, paid_at = v_paid,
           next_check_at = NULL, done_at = now()
     WHERE id = c.id;
    -- وصل مالٌ ولم يُفعَّل به شيء: يُقال لحظتَها، ويبقى في القائمة حتى يُبتّ فيه.
    IF v_why IS NOT NULL THEN PERFORM taki_internal.tell_review(c, v_why); END IF;
    RETURN jsonb_build_object('status', CASE WHEN v_why IS NULL THEN 'applied' ELSE 'review' END);
  END IF;

  IF c.status = 'closed' THEN
    -- دفعةٌ كانت عند البنك لحظةَ إغلاق الصفحة قد تنجح بعده، وقد يضيع إشعارُها: تُسأل ساعةً ثمّ يُكتفى.
    UPDATE taki_internal.sub_checkouts SET next_check_at = NULL WHERE id = c.id AND next_check_at IS NOT NULL AND done_at < now() - interval '1 hour';
    RETURN jsonb_build_object('status', 'closed');
  END IF;
  -- «قيد الانتظار» (on_hold: سداد) يبقى مفتوحاً بعد موعد الرابط: قد يُسدَّد من البنك بعد أيّام.
  IF v_seen IN ('expired', 'canceled', 'cancelled', 'voided', 'refunded')
     OR now() > c.expires_at + (CASE WHEN v_seen = 'on_hold' THEN interval '30 days' ELSE interval '1 day' END) THEN
    -- لا تعرفها البوّابةُ بمفتاحنا (بُدّل الحساب)، أو قالت عنها ما لا نفهمه: لا نعلم أدُفعت أم لا، فلا تُغلق بصمت.
    v_why := CASE WHEN c.kind = 'package' AND v_seen NOT IN ('expired', 'canceled', 'cancelled', 'voided', 'refunded', 'initiated', 'failed', 'on_hold') THEN 'missing' END;
    -- والتي أُغلقت صفحتُها للتوّ يبقى لها سؤالان أو ثلاثة (انظر أعلاه)، متباعدةً ولو أُغلقت لحظةَ فُتحت.
    UPDATE taki_internal.sub_checkouts SET status = CASE WHEN v_why IS NULL THEN 'closed' ELSE 'review' END, problem = v_why, seen = v_seen,
           next_check_at = CASE WHEN c.kind = 'package' AND v_seen IN ('expired', 'canceled', 'cancelled') THEN now() + interval '5 minutes' END,
           checks = GREATEST(checks, 6), done_at = now() WHERE id = c.id;
    IF v_why IS NOT NULL AND c.status = 'open' THEN PERFORM taki_internal.tell_review(c, v_why); END IF;
    RETURN jsonb_build_object('status', CASE WHEN v_why IS NULL THEN 'closed' ELSE 'review' END);
  END IF;
  -- بقيت مفتوحة. وموعدُ سؤالها التالي كتبته الدورةُ حين أخذتها: أسئلةُ صاحبها وهو ينتظر لا تُؤخّره.
  UPDATE taki_internal.sub_checkouts SET seen = NULLIF(v_seen, '') WHERE id = c.id;
  RETURN jsonb_build_object('status', 'open');
END
$function$;

-- ═══ ④ ما تناديه دالّةُ الدفع — دورُ الخدمة وحده ═══
CREATE OR REPLACE FUNCTION public.sub_pay_seen(p_id uuid, p_seen jsonb)
 RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$ SELECT taki_internal.settle_checkout(p_id, p_seen) $function$;

-- هل تُسأل البوّابةُ عن هذه المحاولة الآن؟ يُنادى حين يعود صاحبُها من صفحة الدفع، وحين يصل إشعارٌ يحمل رقمَ فاتورة —
-- والإشعارُ لا يُصدَّق منه غيرُ الرقم. وثوانٍ بين سؤالين: لا يُستعمل البابُ لإغراقها.
CREATE OR REPLACE FUNCTION public.sub_pay_ask(p_id uuid, p_ref text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE c taki_internal.sub_checkouts;
BEGIN
  SELECT * INTO c FROM taki_internal.sub_checkouts x
   WHERE (x.id = p_id OR x.ref = p_ref) AND x.ref IS NOT NULL AND (x.status IN ('open', 'closed') OR (x.status = 'review' AND x.problem = 'missing'));
  IF c.id IS NULL THEN RETURN NULL; END IF;
  IF p_ref IS NOT NULL THEN
    -- بابُ الإشعار بلا دخول: لمتجرٍ واحدٍ عشرون سؤالاً في الدقيقة، لا بعدد ما فتح من صفحات.
    IF (SELECT count(*) FROM taki_internal.sub_checkouts x WHERE x.store_id = c.store_id AND x.asked_at > now() - interval '1 minute') >= 20 THEN RETURN NULL; END IF;
    -- وما وصل إشعارُه يُقرَّب سؤالُ الدورة عنه، ولو كانت مغلقة: إن تعذّر سؤالُنا الآن لا يضيع.
    UPDATE taki_internal.sub_checkouts SET next_check_at = LEAST(next_check_at, now() + interval '1 minute') WHERE id = c.id;
  END IF;
  UPDATE taki_internal.sub_checkouts x SET asked_at = now()
   WHERE x.id = c.id AND COALESCE(x.asked_at < now() - CASE WHEN x.status = 'open' OR p_ref IS NULL THEN interval '3 seconds' ELSE interval '1 minute' END, true);
  RETURN CASE WHEN FOUND THEN jsonb_build_object('id', c.id, 'ref', c.ref, 'env', c.env) END;
END
$function$;

-- ما حان وقتُ السؤال عنه. ويُكتب موعدُه التالي لحظةَ أخذه — أبعدَ في كلّ مرّة: دورتان معاً لا تسألان عن واحد، ولا يُسأل
-- عن صفحةٍ تركها صاحبُها كلَّ دقيقتين.
CREATE OR REPLACE FUNCTION public.sub_pay_due(p_limit integer DEFAULT 20)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v jsonb;
  c taki_internal.sub_checkouts;
BEGIN
  UPDATE taki_internal.sub_checkouts SET status = 'closed', seen = 'not_created', done_at = now()
   WHERE status = 'open' AND ref IS NULL AND created_at < now() - interval '15 minutes';
  -- أسبوعٌ بعد موعدها ولم تُجب عنها البوّابةُ بما نفهمه: لا تُسأل إلى الأبد، ولا تُغلق بصمتٍ وقد يكون مالُها وصل.
  FOR c IN
    UPDATE taki_internal.sub_checkouts x SET status = CASE WHEN x.kind = 'package' THEN 'review' ELSE 'closed' END,
           problem = CASE WHEN x.kind = 'package' THEN 'missing' END, next_check_at = NULL, done_at = now()
     WHERE x.next_check_at <= now() AND x.status = 'open' AND x.ref IS NOT NULL
       AND x.expires_at < now() - CASE WHEN x.seen = 'on_hold' THEN interval '37 days' ELSE interval '7 days' END
    RETURNING x.*
  LOOP
    IF c.status = 'review' THEN PERFORM taki_internal.tell_review(c, 'missing'); END IF;
  END LOOP;
  WITH t AS MATERIALIZED (
    SELECT x.id FROM taki_internal.sub_checkouts x WHERE x.next_check_at <= now() AND x.ref IS NOT NULL
     ORDER BY x.next_check_at LIMIT LEAST(GREATEST(p_limit, 1), 50) FOR UPDATE SKIP LOCKED
  ), u AS (
    UPDATE taki_internal.sub_checkouts x SET asked_at = now(), checks = x.checks + 1,
           next_check_at = now() + LEAST(interval '2 minutes' * power(1.6, LEAST(x.checks, 20)), interval '6 hours') FROM t WHERE x.id = t.id
    RETURNING x.id, x.ref, x.env)
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', u.id, 'ref', u.ref, 'env', u.env)), '[]'::jsonb) INTO v FROM u;
  RETURN v;
END
$function$;

-- حالُ محاولةٍ لصاحبها وحده (`p_user` من رمز دخوله لا من طلبه).
CREATE OR REPLACE FUNCTION public.sub_pay_look(p_id uuid, p_user text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT jsonb_build_object('id', c.id, 'ref', c.ref, 'env', c.env, 'kind', c.kind, 'status', c.status, 'total', c.halalas / 100.0,
           'url', CASE WHEN c.status = 'open' AND c.expires_at > now() AND c.seen IS DISTINCT FROM 'failed' THEN c.url END, 'failed', c.status = 'open' AND COALESCE(c.seen = 'failed', false),
           -- فتح بعدها صفحةَ دفعٍ أخرى فأُلغيت هذه.
           'replaced', c.status = 'open' AND c.ref IS NOT NULL AND c.url IS NULL,
           'how', p.metadata->>'how', 'was_ended', COALESCE((p.metadata->>'was_ended')::boolean, false),
           'package', CASE WHEN c.kind = 'package' THEN jsonb_build_object('id', c.offer->'id', 'ar', c.offer->'ar', 'en', c.offer->'en', 'max', c.offer->'max') END,
           'starts_at', p.period_start, 'ends_at', p.period_end)
    FROM taki_internal.sub_checkouts c LEFT JOIN public.subscription_payments p ON p.id = c.payment_id
   WHERE c.id = p_id AND c.store_id = p_user
$function$;

-- ريالُ التجربة: يدفعه المديرُ الأعلى بنفسه ليرى الطريقَ كلَّه قبل أن يُفتح لتاجر.
CREATE OR REPLACE FUNCTION public.sub_pay_trial(p_user text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE c taki_internal.sub_checkouts; v_env text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user AND u.user_type = 'admin' AND u.is_super_admin AND u.deleted_at IS NULL) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  SELECT env INTO v_env FROM taki_internal.sub_pay;
  IF v_env IS NULL THEN RETURN jsonb_build_object('error', 'no_key'); END IF;
  INSERT INTO taki_internal.sub_checkouts (store_id, kind, env, offer, halalas, expires_at)
  VALUES (p_user, 'trial', v_env, '{}'::jsonb, 100, date_trunc('second', now() + interval '1 hour')) RETURNING * INTO c;
  RETURN jsonb_build_object('id', c.id, 'halalas', c.halalas, 'expires_at', c.expires_at, 'cancel', '[]'::jsonb);
END
$function$;

-- هل قبلت البوّابةُ المفتاحَ من خادمنا؟ (المفتاحُ الحيُّ يُرفض من عنوانٍ لم يُضف في لوحتها.)
CREATE OR REPLACE FUNCTION public.sub_pay_key_seen(p_problem text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  s      taki_internal.sub_pay;
  v_now  text;
  v_tell boolean;
BEGIN
  SELECT * INTO s FROM taki_internal.sub_pay WHERE env IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  -- نداءٌ لم تُجب عنه ليس عطلاً: تُسأل مع كلّ نبضةٍ حتى تُجيب، ولا يُقال شيءٌ إلّا إن طال.
  IF p_problem = 'silent' THEN
    UPDATE taki_internal.sub_pay SET silent_since = CASE WHEN s.is_open THEN COALESCE(s.silent_since, now()) END WHERE one;
    IF NOT s.is_open OR COALESCE(s.silent_since > now() - interval '30 minutes', true) THEN RETURN; END IF;
  ELSE
    UPDATE taki_internal.sub_pay SET silent_since = NULL WHERE silent_since IS NOT NULL;
  END IF;
  -- مفتاحٌ مقبولٌ لا يعني أنها تفتح الصفحات: رفضُ فتحها يزول حين تفتح واحدة (`sub_pay_ready`).
  v_now := CASE WHEN p_problem IS NOT NULL THEN left(p_problem, 60) WHEN s.problem = 'rejected' THEN s.problem END;
  -- توقّف الدفعُ على التجّار: يُقال عند أوّل رفضٍ، ثمّ لا يُعاد إلّا بعد ساعات — لا مع كلّ محاولة. وإن زال ثمّ عاد قيل من جديد.
  v_tell := s.is_open AND p_problem IS NOT NULL AND COALESCE(s.tell_after <= now(), true);
  UPDATE taki_internal.sub_pay SET checked_at = CASE WHEN p_problem IS NULL THEN now() ELSE checked_at END, problem = v_now,
         problem_at = CASE WHEN v_now IS NULL THEN NULL WHEN s.problem IS NOT DISTINCT FROM v_now THEN problem_at WHEN v_now = 'silent' THEN s.silent_since ELSE now() END,
         tell_after = CASE WHEN v_tell THEN now() + interval '6 hours'
                           WHEN v_now IS NULL AND s.problem IS NOT NULL AND tell_after > now() + interval '1 hour' THEN now() + interval '1 hour'
                           ELSE tell_after END
   WHERE one;
  IF v_tell AND p_problem = 'refused' THEN
    PERFORM taki_internal.tell_admins_pay('⚠️ بوابة الدفع ترفض مفتاح تاكي', '⚠️ The payment gateway refuses TAKI''s key',
      'لا يستطيع التجار دفع اشتراكاتهم من الموقع الآن. افتح بطاقة «الدفع من الموقع» في شاشة التجّار واضغط «افحص المفتاح».',
      'Merchants cannot pay for their subscriptions on the website right now. Open the «الدفع من الموقع» card in the «التجّار» screen and press «افحص المفتاح».');
  ELSIF v_tell AND p_problem = 'silent' THEN
    PERFORM taki_internal.tell_admins_pay('⚠️ بوابة الدفع لا تجيب', '⚠️ The payment gateway is not answering',
      'لا يستطيع التجار دفع اشتراكاتهم من الموقع الآن، لأن بوابة الدفع لا تجيب خادم تاكي. نعيد المحاولة وحدنا، ويعود الدفع حين تجيب. وإن طال ذلك فتواصل مع دعم ميسر.',
      'Merchants cannot pay for their subscriptions on the website right now, because the payment gateway is not answering TAKI''s server. We keep trying, and payment comes back once it answers. If it lasts, contact Moyasar support.');
  ELSIF v_tell THEN
    PERFORM taki_internal.tell_admins_pay('⚠️ بوابة الدفع لا تفتح صفحات الدفع', '⚠️ The payment gateway does not open payment pages',
      'حاول تاجر أن يدفع اشتراكه من الموقع فلم تفتح له البوابة صفحة الدفع. ادخل حسابك في ميسر وتأكد أنه مفعّل ويقبل الدفع، ثم جرّبه من بطاقة «الدفع من الموقع» في شاشة التجّار.',
      'A merchant tried to pay for a subscription on the website and the gateway did not open the payment page. Sign in to your Moyasar account and make sure it is active and accepts payments, then try it from the «الدفع من الموقع» card in the «التجّار» screen.');
  END IF;
END
$function$;

-- النبضة: لا نداءَ ما لم يحن وقتُ سؤال، أو كانت البوّابةُ لا تُجيب فيُرى هل عادت.
CREATE OR REPLACE FUNCTION public.taki_sub_pay_kick()
 RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_sec text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM taki_internal.sub_checkouts WHERE next_check_at <= now())
     AND NOT EXISTS (SELECT 1 FROM taki_internal.sub_pay WHERE is_open AND silent_since IS NOT NULL) THEN RETURN NULL; END IF;
  SELECT value INTO v_sec FROM public.app_secrets WHERE key = 'sub_sweep_secret';
  IF COALESCE(v_sec, '') = '' THEN RAISE WARNING 'sub_sweep_secret مفقود — لا يُسأل عن الدفعات.'; RETURN NULL; END IF;
  RETURN net.http_post(url := 'https://api.takisa.net/functions/v1/merchant-pay?op=sub_sweep', body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-taki-sweep', v_sec), timeout_milliseconds := 25000);
END
$function$;

-- ═══ ⑤ لوحةُ المدير ═══
CREATE OR REPLACE FUNCTION public.admin_sub_pay()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT (SELECT public.taki_admin_perm('action_view_finance')) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT to_jsonb(s) - 'one' - 'tell_after' - 'lost_after' - 'silent_since' FROM taki_internal.sub_pay s) || jsonb_build_object(
    'can_edit', (SELECT public.is_super_admin()), 'required', taki_internal.subscription_required(),
    'review',   (SELECT count(*) FROM taki_internal.sub_checkouts WHERE status = 'review'));
END $function$;

CREATE OR REPLACE FUNCTION public.admin_sub_pay_key(p_key text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_admin text := auth.uid()::text;
  v_key   text := btrim(COALESCE(p_key, ''));
  v_env   text;
  v_id    uuid;
BEGIN
  IF NOT (SELECT public.is_super_admin()) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF v_key ~ '^pk_' THEN RETURN jsonb_build_object('success', false, 'error', 'publishable'); END IF;
  v_env := substring(v_key FROM '^sk_(live|test)_[A-Za-z0-9_-]{16,200}$');
  IF v_env IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'bad_key'); END IF;
  SELECT s.id INTO v_id FROM vault.secrets s WHERE s.name = 'app_secret:sub_moyasar_key';
  IF v_id IS NULL THEN PERFORM vault.create_secret(v_key, 'app_secret:sub_moyasar_key', 'مفتاحُ بوّابة اشتراكات تاكي');
  ELSE PERFORM vault.update_secret(v_id, v_key); END IF;
  -- الكتابةُ في الخزنة تُثبَت بقراءةٍ بعدها.
  IF (SELECT s.decrypted_secret FROM vault.decrypted_secrets s WHERE s.name = 'app_secret:sub_moyasar_key') IS DISTINCT FROM v_key THEN RAISE EXCEPTION 'SECRET_WRITE_FAILED'; END IF;
  -- مفتاحٌ جديدٌ لم يُجرَّب: يُغلق البابُ حتى تكتمل به دفعةُ تجربة.
  UPDATE taki_internal.sub_pay SET is_open = false, env = v_env, key_tail = right(v_key, 4), saved_at = now(), checked_at = NULL, proved_at = NULL,
         problem = NULL, problem_at = NULL, silent_since = NULL, tell_after = NULL
   WHERE one;
  INSERT INTO public.activity_log (user_id, user_type, action, entity_type, entity_id, metadata)
  VALUES (v_admin, 'admin', 'admin_sub_pay_key', 'platform', 'sub_pay', jsonb_build_object('env', v_env));
  RETURN jsonb_build_object('success', true, 'env', v_env);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_sub_pay_open(p_open boolean)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT (SELECT public.is_super_admin()) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_open IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'bad_value'); END IF;
  IF p_open AND NOT EXISTS (SELECT 1 FROM taki_internal.sub_pay WHERE env = 'live' AND proved_at IS NOT NULL) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_proved');
  END IF;
  UPDATE taki_internal.sub_pay SET is_open = p_open, silent_since = NULL WHERE one;
  INSERT INTO public.activity_log (user_id, user_type, action, entity_type, entity_id, metadata)
  VALUES (auth.uid()::text, 'admin', 'admin_sub_pay_open', 'platform', 'sub_pay', jsonb_build_object('open', p_open));
  RETURN jsonb_build_object('success', true, 'is_open', p_open);
END $function$;

-- محاولاتُ الدفع، والذي ينتظر قراراً أوّلاً.
CREATE OR REPLACE FUNCTION public.admin_sub_checkouts(p_review boolean DEFAULT false, p_before timestamptz DEFAULT NULL, p_limit integer DEFAULT 30)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT (SELECT public.taki_admin_perm('action_view_finance')) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC) FROM (
    SELECT c.id, c.kind, c.env, c.status, c.problem, c.seen, c.halalas / 100.0 AS total, c.created_at, c.paid_at, c.ref, c.note, c.store_id,
           c.status = 'review' AND c.next_check_at IS NOT NULL AS asking,   -- طُلب سؤالُ البوّابة عنها ولم تُجب بعد
           COALESCE(NULLIF(btrim(u.shop), ''), NULLIF(btrim(u.name), '')) AS store, c.offer->>'ar' AS package, c.offer->'max' AS max, c.offer->'days' AS days
      FROM taki_internal.sub_checkouts c LEFT JOIN public.users u ON u.id = c.store_id
     WHERE (NOT COALESCE(p_review, false) OR c.status = 'review') AND (p_before IS NULL OR c.created_at < p_before)
     ORDER BY c.created_at DESC LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100)) q), '[]'::jsonb);
END $function$;

-- النتيجةُ تصل صاحبَ الدفعة: قيل له «تصلك رسالةٌ بالنتيجة». (والتفعيلُ رسالتُه الفاتورة.)
CREATE OR REPLACE FUNCTION taki_internal.tell_payer(c taki_internal.sub_checkouts, p_returned boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  m_ar text := taki_internal.money_text(c.halalas / 100.0, false);
  m_en text := taki_internal.money_text(c.halalas / 100.0, true);
BEGIN
  IF c.kind <> 'package' THEN RETURN; END IF;
  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  VALUES (c.store_id,
    CASE WHEN p_returned THEN '↩️ رُدّ إليك مبلغ اشتراكك' ELSE '✖️ لم يصلنا مبلغ اشتراكك' END,
    CASE WHEN p_returned THEN '↩️ Your subscription payment was returned' ELSE '✖️ Your subscription payment did not arrive' END,
    CASE WHEN p_returned THEN 'رددنا إليك ' || m_ar || ' دفعتها لباقة «' || COALESCE(c.offer->>'ar', 'باقة تاكي') || '»، ولم تُفعَّل بها باقة. يظهر المبلغ في حسابك حين يمرّره بنكك.'
         ELSE 'راجعنا محاولة دفع ' || m_ar || ' لباقة «' || COALESCE(c.offer->>'ar', 'باقة تاكي') || '» فلم نجد مبلغاً وصلنا منها. اختر باقتك من جديد متى شئت، وإن سُحب المبلغ من حسابك البنكي فراسلنا من «اتصل بنا».' END,
    CASE WHEN p_returned THEN 'We returned ' || m_en || ' you paid for the “' || COALESCE(c.offer->>'en', 'TAKI plan') || '” package, and it did not activate a package. The amount appears in your account once your bank processes it.'
         ELSE 'We reviewed an attempt to pay ' || m_en || ' for the “' || COALESCE(c.offer->>'en', 'TAKI plan') || '” package and found no money that reached us. Choose your package again whenever you like, and if you see a charge in your bank account write to us from “Contact us”.' END,
    'system', jsonb_build_object('audience', 'seller', 'kind', 'sub_pay', 'actionUrl', '/subscription', 'action_url', '/subscription'));
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'tell_payer: %', SQLSTATE;   -- قرارُ المدير يُسجَّل ولو تعذّرت رسالتُه
END
$function$;

-- قرارُ الإدارة في محاولةٍ تنتظر: ask يُعيد سؤالَ البوّابة عمّا لم تعرفه، وapply يُعيد التفعيل، وreturned يُنهيها بملاحظة: رُدّ مالُها من لوحة البوّابة، أو لم يصل منها مالٌ أصلاً.
CREATE OR REPLACE FUNCTION public.admin_sub_checkout_do(p_id uuid, p_action text, p_note text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  c      taki_internal.sub_checkouts;
  v_note text := NULLIF(left(btrim(COALESCE(p_note, '')), 500), '');
  v_why  text;
BEGIN
  IF NOT (SELECT public.is_super_admin()) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM taki_internal.sub_checkouts x WHERE x.id = p_id FOR UPDATE;
  IF c.id IS NULL OR c.status <> 'review' THEN RETURN jsonb_build_object('success', false, 'error', 'not_waiting'); END IF;
  IF p_action = 'apply' THEN
    -- مبلغٌ غيرُ المعروض، أو فاتورةٌ لم نرَ أنها دُفعت: لا تُفعَّل بها باقة.
    IF c.problem IN ('amount', 'missing', 'test_money') THEN RETURN jsonb_build_object('success', false, 'error', c.problem); END IF;
    v_why := taki_internal.fulfil_checkout(c.id, COALESCE(c.paid_at, now()));
    IF v_why IS NOT NULL THEN
      UPDATE taki_internal.sub_checkouts SET problem = v_why WHERE id = c.id;
      RETURN jsonb_build_object('success', false, 'error', v_why);
    END IF;
    UPDATE taki_internal.sub_checkouts SET status = 'applied', done_at = now(), done_by = auth.uid()::text, note = v_note WHERE id = c.id;
  ELSIF p_action = 'ask' THEN
    IF c.problem IS DISTINCT FROM 'missing' THEN RETURN jsonb_build_object('success', false, 'error', 'bad_value'); END IF;
    UPDATE taki_internal.sub_checkouts SET next_check_at = now(), checks = 0 WHERE id = c.id;   -- تأخذها أوّلُ دورة
    RETURN jsonb_build_object('success', true);
  ELSIF p_action = 'returned' THEN
    IF v_note IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'note_needed'); END IF;
    -- لم نرَ لها دفعاً: لا يُقال لصاحبها إن مالاً رُدّ إليه.
    UPDATE taki_internal.sub_checkouts SET status = CASE WHEN c.paid_at IS NULL THEN 'closed' ELSE 'returned' END,
           done_at = now(), done_by = auth.uid()::text, note = v_note WHERE id = c.id;
    PERFORM taki_internal.tell_payer(c, c.paid_at IS NOT NULL);
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'bad_value');
  END IF;
  INSERT INTO public.activity_log (user_id, user_type, action, entity_type, entity_id, metadata)
  VALUES (auth.uid()::text, 'admin', 'admin_sub_checkout_' || p_action, 'store', c.store_id, jsonb_build_object('checkout', c.id, 'halalas', c.halalas, 'note', v_note));
  RETURN jsonb_build_object('success', true);
END $function$;

-- ═══ ⑥ ما كان قائماً ويعرف الآن الدفعَ من الموقع ═══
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
        DELETE FROM taki_internal.lead_package WHERE store_id = p_store_id;   -- والتي تسري أوّلاً معها
        v_ended := FOUND;
        -- إنهاءُ باقته منّا الآن، ولو اختير معها يوم. وما اشتراه من متجر أبل أو جوجل يُدار هناك ولا يُمسّ.
        UPDATE public.store_profiles
           SET subscription_expires_at = LEAST(COALESCE(subscription_expires_at, 'infinity'), now()), auto_renew = false, subscription_canceled_at = now()
         WHERE store_id = p_store_id AND subscription_plan <> 'free';
        v_ended := v_ended OR FOUND;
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
        CASE WHEN v_saved THEN 'حُفظ لك ' || public.taki_ar_days(p_days) || ' مجاناً تعويضاً عن العطل، لما بعد انتهاء اشتراكك.'
             ELSE 'أُضيف إلى فترتك ' || public.taki_ar_days(p_days) || ' تعويضاً عن العطل، فصارت تنتهي ' || taki_internal.day_text(v_after, 'ar') || '.' END
          || ' السبب: ' || v_reason || CASE WHEN s.state = 'ended' THEN E'\n' || taki_internal.next_text(CASE WHEN taki_internal.needs_verification(r.merchant_id) THEN 'verify_turn_on' ELSE 'turn_on' END, NULL, 'ar') ELSE '' END,
        CASE WHEN v_saved THEN 'We reserved ' || v_days_en || ' free of charge for you as a service credit, starting after your subscription ends.'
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
  IF COALESCE((v_dry->>'net')::numeric, 1) > 0 THEN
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

CREATE OR REPLACE FUNCTION public.bot_vat_mode()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when public._bot_gate_ok() then
    (select jsonb_build_object(
       'enabled', coalesce((value->>'vat_enabled')::boolean, false) and public.taki_is_saudi_vat(value->>'vat_number'),
       'add_on_top', coalesce((value->>'prices_include_vat')::boolean, true) = false,
       'rate', coalesce(nullif(value->>'vat_rate','')::numeric, 15))
     from platform_settings where key = 'tax_settings')
  else null end;
$function$;

CREATE OR REPLACE FUNCTION public.my_subscription()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_uid text := (SELECT auth.uid())::text; v jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_uid AND u.user_type IN ('seller', 'admin') AND u.deleted_at IS NULL) THEN
    RETURN NULL;
  END IF;
  v := taki_internal.subscription_state(v_uid);
  -- كلُّ باقةٍ كما ستُدفع: إجماليُّها، ومتى تبدأ ومتى تنتهي.
  IF (v->>'can_pay')::boolean THEN
    v := v || jsonb_build_object('offers', (
      SELECT COALESCE(jsonb_object_agg(e->>'id', taki_internal.package_offer(v_uid, e) - 'tax'), '{}'::jsonb)
        FROM public.platform_settings s CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.value) = 'array' THEN s.value ELSE '[]'::jsonb END) e
       WHERE s.key = 'location_packages' AND COALESCE((e->>'active')::boolean, false)));
  END IF;
  -- صفحةُ دفعٍ فتحها ولم يُعرف مصيرُها بعد: تسأل عنها شاشتُه ولو عاد إليها بغير رابطها.
  RETURN v || jsonb_build_object('open_pay', (
    SELECT c.id FROM taki_internal.sub_checkouts c WHERE c.store_id = v_uid AND c.kind = 'package'
       AND ((c.status = 'open' AND c.ref IS NOT NULL) OR (c.status = 'review' AND c.env = 'live' AND c.problem IS DISTINCT FROM 'missing'))
     ORDER BY c.status = 'review' DESC, c.created_at DESC LIMIT 1));
END $function$;

CREATE OR REPLACE FUNCTION public.notify_subscription_invoice()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s jsonb; v_tax jsonb; v_name text;
  v_bill  jsonb; v_vat_on boolean; v_rate numeric; v_vat numeric; v_net numeric; v_total numeric;
  v_web   boolean := NEW.metadata->>'platform' IS NOT DISTINCT FROM 'web';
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
    v_tax    := COALESCE(NEW.tax, taki_internal.tax_now());   -- كما كان إعدادُ الضريبة لحظةَ الدفع
    v_bill   := taki_internal.bill(NEW.amount, v_tax);
    v_total  := (v_bill->>'total')::numeric;
    IF COALESCE((s->>'email_invoice')::boolean, true) THEN
      v_vat_on := (v_bill->>'vat_on')::boolean;
      v_rate   := (v_bill->>'rate')::numeric;
      v_vat    := (v_bill->>'vat')::numeric;
      v_net    := (v_bill->>'net')::numeric;
      v_entity := COALESCE(NULLIF(v_tax->>'entity_name',''), 'TAKI — تاكي');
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
                   WHEN v_web AND NEW.metadata->>'how' = 'after' THEN 'after_current'
                   WHEN v_web AND NEW.metadata->>'how' IN ('first', 'more_first') THEN 'then_other'
                   WHEN v_event = 'sub_new' THEN 'details'
                   WHEN NEW.metadata->>'platform' IN ('apple', 'google') THEN 'renews_store' ELSE 'renews_here' END;
    PERFORM taki_internal.mail_auto_message(v_event, NEW.merchant_id,
      -- ما دُفع على الموقع يُقال بإجماليّه، كما ظهر على زرّ الدفع.
      taki_internal.sub_vars('ar', v_name, v_pkg, NEW.branches_count, CASE WHEN v_web THEN v_total ELSE NEW.amount END, NEW.period_end, false, v_next, NULL),
      taki_internal.sub_vars('en', v_name, v_pkg, NEW.branches_count, CASE WHEN v_web THEN v_total ELSE NEW.amount END, NEW.period_end, false, v_next, NULL), v_html,
      CASE WHEN v_next IN ('turn_on', 'verify_turn_on') THEN '/seller' ELSE '/subscription' END);
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'notify_subscription_invoice: %', SQLERRM;
  RETURN NEW;
END $function$;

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
  -- ما له ثمنٌ يُفعَّل من صفحة الدفع وحدها، حين تؤكّده البوّابة.
  IF COALESCE((v_res->>'net')::numeric, 1) > 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'payment_not_confirmed');
  END IF;
  -- وما سعرُه صفرٌ يتجدّد وحده ما لم يوقفه صاحبُه.
  RETURN public._taki_apply_package(v_uid, p_package_id, NULL, true);
END $function$;

CREATE OR REPLACE FUNCTION taki_internal.next_text(p_code text, p_cap integer, p_lang text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT CASE WHEN p_lang = 'en' THEN CASE p_code
      WHEN 'details'       THEN 'See the subscription page for details.'
      WHEN 'after_current' THEN 'It starts when your current package ends, so you do not lose a day.'
      WHEN 'then_other'    THEN 'Your other package then continues with the days it has left.'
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
      WHEN 'after_current' THEN 'وتبدأ حين تنتهي باقتك الحالية، فلا يضيع منها يوم.'
      WHEN 'then_other'    THEN 'ثم تُكمل باقتك الأخرى ما بقي من أيامها.'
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

CREATE OR REPLACE FUNCTION taki_internal.subscription_state(p_store_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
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
  v_why   text := taki_internal.pay_refusal(p_store_id);
  l       taki_internal.lead_package;   -- باقةُ الموقع التي تسري أوّلاً، وبعدها باقةُ المتجر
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
  SELECT * INTO l FROM taki_internal.lead_package x WHERE x.store_id = p_store_id AND x.ends_at > now();
  -- الباقةُ المعروضة أوسعُ ما يسري (باقتُنا أو مشتراه)، وبعد الانتهاء آخرُ باقة.
  v_own := COALESCE(s.paid_until > now(), false);
  IF a.id IS NOT NULL AND (a.platform = 'web' OR NOT (v_own AND COALESCE(sp.package_branches, 0) >= COALESCE(a.max_branches, 0))) THEN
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
    -- وما يسري بعدها: لا يضيع يومٌ دُفع.
    'next_package',  CASE WHEN l.store_id IS NOT NULL AND s.paid_until > l.ends_at AND v_state = 'paid' THEN (
                       SELECT jsonb_build_object('id', sp.subscription_package_id, 'ar', COALESCE(n->>'ar', 'باقة تاكي'), 'en', COALESCE(n->>'en', 'TAKI plan'),
                                'max', COALESCE(sp.package_branches, (n->>'max')::int),
                                'cap', GREATEST(COALESCE(sp.package_branches, (n->>'max')::int), sp.custom_branches),
                                'starts_at', l.ends_at, 'starts_in', taki_internal.days_until(l.ends_at), 'renews', taki_internal.renews_free(sp))
                         FROM (SELECT taki_internal.package_of(sp.subscription_package_id) AS n) q) END,
    'amount',        CASE WHEN a.platform = 'web' AND v_state = 'paid' THEN round(l.amount, 2)
                          WHEN v_own AND v_state = 'paid' THEN round(COALESCE(taki_internal.paid_amount(sp.subscription_amount, sp.discount_percentage), 0), 2) END,
    'started_at',    CASE WHEN v_own THEN sp.subscription_started_at END,
    'max_locations', COALESCE(sp.max_branches, taki_internal.default_location_cap()),
    -- سقفُه بعد باقته: ما فوقه من عروضه يتوقّف يومَها، فتقوله الشاشةُ قبل أن يقع.
    'locations_after', CASE WHEN v_state = 'paid' THEN COALESCE(sp.custom_branches, taki_internal.default_location_cap()) END,
    -- وسقفٌ خصّته به الإدارةُ لا تُنزله باقة: لا يُخوَّف صاحبُه من باقةٍ أضيق.
    'own_cap',       sp.custom_branches,
    -- مشتراه من متجر أبل أو جوجل: يُدار ويُوقف هناك لا عندنا.
    'app_store',     (SELECT p.platform FROM taki_internal.app_purchases p WHERE p.store_id = p_store_id AND p.platform <> 'web' AND p.covers_until > now()
                       ORDER BY p.max_branches DESC NULLS LAST, p.ends_at DESC LIMIT 1),
    'app_renews',    EXISTS (SELECT 1 FROM taki_internal.app_purchases p WHERE p.store_id = p_store_id AND p.renews AND p.covers_until > now()),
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
    -- (وما دامت أخرى تسري قبلها فلا زرَّ لها الآن.)
    'free_renewal',  CASE WHEN l.store_id IS NULL AND v_own AND v_state = 'paid' AND COALESCE(taki_internal.renews_free(v_on), false)
                          THEN COALESCE(taki_internal.renews_free(sp), false) END,
    'needs_verification', v_state <> 'exempt' AND taki_internal.needs_verification(p_store_id),
    -- هل يدفع على الموقع الآن؟ وإلّا قالت الشاشةُ لماذا، ولا تعرض زرّاً لا يعمل.
    'can_pay',       v_why IS NULL,
    'pay_why',       v_why);
END
$function$;

CREATE OR REPLACE FUNCTION taki_internal.subscription_tick(p_store_id text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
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
  DELETE FROM taki_internal.lead_package WHERE store_id = p_store_id AND ends_at <= now();   -- انتهت الأولى، وتُكمل التي بعدها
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

CREATE OR REPLACE FUNCTION taki_internal.sync_caps(p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_default integer := taki_internal.default_location_cap();
  v_own     integer := 0;
  v_app     integer := 0;
  v_rest    integer := 0;
  v_lead    integer := 0;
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

  -- وباقةُ الموقع التي تسري أوّلاً. (يُقفل المتجرُ قبلها كما يفعل كلُّ من يكتبها.)
  WITH pkgs AS MATERIALIZED (
    SELECT (e->>'id')::int AS pid, GREATEST(1, (e->>'max')::int) AS pmax
      FROM jsonb_array_elements((SELECT value FROM public.platform_settings WHERE key = 'location_packages')) e
     WHERE NULLIF(e->>'id', '') IS NOT NULL AND NULLIF(e->>'max', '') IS NOT NULL
  ), t AS MATERIALIZED (
    SELECT l.store_id, p.pmax
      FROM pkgs p JOIN taki_internal.lead_package l ON l.package_id = p.pid JOIN public.store_profiles sp ON sp.store_id = l.store_id
     WHERE l.ends_at > now() AND l.branches IS DISTINCT FROM p.pmax
     LIMIT p_limit FOR UPDATE OF sp SKIP LOCKED
  )
  UPDATE taki_internal.lead_package l SET branches = t.pmax, updated_at = now() FROM t WHERE l.store_id = t.store_id;
  GET DIAGNOSTICS v_lead = ROW_COUNT;
  v_app := v_app + v_lead;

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

-- ═══ ⑦ المشغّلُ والصلاحيات والمهمّة ═══
DROP TRIGGER IF EXISTS tr_lead_settle ON taki_internal.lead_package;
CREATE TRIGGER tr_lead_settle AFTER INSERT OR UPDATE OR DELETE ON taki_internal.lead_package FOR EACH ROW EXECUTE FUNCTION taki_internal.tg_lead_settle();

DROP TRIGGER IF EXISTS tr_payment_tax ON public.subscription_payments;
CREATE TRIGGER tr_payment_tax BEFORE INSERT ON public.subscription_payments FOR EACH ROW WHEN (NEW.tax IS NULL) EXECUTE FUNCTION taki_internal.tg_payment_tax();

-- سجلُّ الدفعات يكتبه الخادمُ وحده: لا يُضاف إليه ولا يُعدَّل ولا يُحذف منه من المتصفّح، ولو كان صاحبُه مديراً.
DROP POLICY IF EXISTS pay_insert_admin ON public.subscription_payments;
DROP POLICY IF EXISTS pay_update_admin ON public.subscription_payments;
DROP POLICY IF EXISTS pay_delete_admin ON public.subscription_payments;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.subscription_payments FROM PUBLIC, anon, authenticated;

-- ما كان يسأل «هل دُفع ثمنُها؟» قبل أن توجد صفحةُ دفع: لم يعد له منادٍ.
DO $drop$
DECLARE p oid := to_regprocedure('public._taki_sub_payment_ok(text,integer,numeric)');
BEGIN
  IF p IS NOT NULL THEN
    INSERT INTO public.taki_restore_copies (source, kind, payload)
    SELECT 'v17.46', 'function', jsonb_build_object('name', x.oid::regprocedure::text, 'def', pg_get_functiondef(x.oid), 'acl', x.proacl::text, 'owner', x.proowner::regrole::text)
      FROM pg_proc x WHERE x.oid = p;
    DROP FUNCTION public._taki_sub_payment_ok(text, integer, numeric);
  END IF;
END
$drop$;

DO $grants$
DECLARE
  r record; v_n integer := 0;
  c_service constant text[] := ARRAY['sub_pay_begin', 'sub_pay_ready', 'sub_pay_seen', 'sub_pay_ask', 'sub_pay_due', 'sub_pay_look', 'sub_pay_trial', 'sub_pay_key_seen'];
  c_admin   constant text[] := ARRAY['admin_sub_pay', 'admin_sub_pay_key', 'admin_sub_pay_open', 'admin_sub_checkouts', 'admin_sub_checkout_do'];
  c_inner   constant text[] := ARRAY['bill', 'tax_now', 'tg_payment_tax', 'place_package', 'add_paid_package', 'tg_lead_settle', 'package_offer', 'pay_refusal', 'tell_admins_pay',
                                     'fulfil_checkout', 'settle_checkout', 'tell_review', 'tell_payer'];
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS obj, n.nspname, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE (n.nspname = 'taki_internal' AND p.proname = ANY (c_inner))
               OR (n.nspname = 'public' AND p.proname = ANY (c_service || c_admin || 'taki_sub_pay_kick'::text))
  LOOP
    -- من يقرأ الخزنةَ أو يكتبها لمالك القاعدة: لا يصلها غيرُه.
    EXECUTE format('ALTER FUNCTION %s OWNER TO %s', r.obj, CASE WHEN r.proname IN ('taki_sub_pay_kick', 'admin_sub_pay_key') THEN 'supabase_admin' ELSE 'postgres' END);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', r.obj);
    IF r.nspname = 'public' AND r.proname = ANY (c_service) THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.obj); END IF;
    IF r.nspname = 'public' AND r.proname = ANY (c_admin)   THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.obj); END IF;
    v_n := v_n + 1;
  END LOOP;
  IF v_n <> 27 THEN RAISE EXCEPTION '🔴 v17.46: عددُ الدوالّ الجديدة % والمنتظَر 27', v_n; END IF;
  FOR r IN SELECT c.oid::regclass AS obj, c.relkind FROM pg_class c WHERE c.relnamespace = 'taki_internal'::regnamespace
            AND c.relname IN ('sub_pay', 'sub_checkouts', 'lead_package', 'app_purchases', 'paying_stores')
  LOOP
    EXECUTE format('ALTER %s %s OWNER TO postgres', CASE WHEN r.relkind = 'v' THEN 'VIEW' ELSE 'TABLE' END, r.obj);
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC, anon, authenticated, service_role', r.obj);
  END LOOP;
END
$grants$;

-- سرٌّ بين القاعدة ودالّة الدفع، يُولَّد هنا ولا يراه أحد.
DO $secret$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'app_secret:sub_sweep_secret') THEN
    PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'app_secret:sub_sweep_secret', 'نبضةُ متابعة دفعات الاشتراك');
  END IF;
  IF COALESCE((SELECT length(value) FROM public.app_secrets WHERE key = 'sub_sweep_secret'), 0) < 32 THEN RAISE EXCEPTION '🔴 v17.46: سرُّ النبضة لم يُحفظ'; END IF;
END
$secret$;

DO $cron$
DECLARE n integer := (SELECT count(*) FROM cron.job j WHERE j.command ~ '\mtaki_sub_pay_kick\M');
BEGIN
  IF n = 0 THEN PERFORM cron.schedule('taki-sub-pay', '*/2 * * * *', 'SELECT public.taki_sub_pay_kick();'); END IF;
  IF n > 1 THEN RAISE EXCEPTION '🔴 v17.46: مهمّةُ الدفعات مجدولةٌ % مرّات', n; END IF;
END
$cron$;

-- ═══ ⑧ التحقّق — آخرُ كتلةٍ قبل التثبيت، وأيُّ خطأٍ فيها يُلغي كلَّ شيء ═══
DO $verify$
DECLARE
  v_bad text; v_store text; v_pkg jsonb; v_offer jsonb; c uuid; v jsonb; v_msgs bigint; v_pays bigint := (SELECT count(*) FROM public.subscription_payments);
  v_try text := 'لا متجرَ أو لا باقةَ لها سعرٌ يُجرَّب عليها';
BEGIN
  SELECT string_agg(k.fn, ' · ') INTO v_bad FROM _v1746 k JOIN pg_proc p ON p.oid = k.proc
   WHERE md5(p.prosrc) <> k.md5_new OR p.prosecdef <> k.prosecdef OR p.proowner <> k.proowner OR p.provolatile <> k.provolatile
      OR p.proconfig IS DISTINCT FROM k.proconfig OR COALESCE(p.proacl::text, '(افتراضي)') <> k.acl;
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.46: لم تُستبدل كما يجب: %', v_bad; END IF;
  -- ما للخدمة وحدها لا يناديه زائرٌ ولا مسجَّل، والجداولُ لا يقرؤها أحدٌ من الخارج.
  SELECT string_agg(p.proname, ' · ') INTO v_bad FROM pg_proc p
   WHERE p.pronamespace IN ('public'::regnamespace, 'taki_internal'::regnamespace)
     AND (p.proname ~ '^sub_pay_' OR p.proname IN ('taki_sub_pay_kick', 'add_paid_package', 'fulfil_checkout', 'settle_checkout'))
     AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.46: مفتوحةٌ لغير الخدمة: %', v_bad; END IF;
  SELECT string_agg(p.proname, ' · ') INTO v_bad FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname ~ '^sub_pay_' AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE');
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.46: لا تستطيع دالّةُ الدفع نداءَ: %', v_bad; END IF;
  IF (SELECT count(*) FROM pg_trigger t WHERE NOT t.tgisinternal AND t.tgenabled = 'O' AND pg_get_triggerdef(t.oid) IN (
        'CREATE TRIGGER tr_lead_settle AFTER INSERT OR DELETE OR UPDATE ON taki_internal.lead_package FOR EACH ROW EXECUTE FUNCTION taki_internal.tg_lead_settle()',
        'CREATE TRIGGER tr_payment_tax BEFORE INSERT ON public.subscription_payments FOR EACH ROW WHEN ((new.tax IS NULL)) EXECUTE FUNCTION taki_internal.tg_payment_tax()')) <> 2 THEN
    RAISE EXCEPTION '🔴 v17.46: مشغّلٌ ناقص';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname ~ '^admin_sub_' AND has_function_privilege('anon', p.oid, 'EXECUTE')) THEN
    RAISE EXCEPTION '🔴 v17.46: لوحةُ الدفع مفتوحةٌ لزائر';
  END IF;
  SELECT string_agg(t || '/' || r || '/' || a, ' · ') INTO v_bad
    FROM unnest(ARRAY['taki_internal.sub_pay', 'taki_internal.sub_checkouts', 'taki_internal.lead_package']) t, unnest(ARRAY['anon', 'authenticated']) r,
         unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) a WHERE has_table_privilege(r, t, a);
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.46: جدولٌ مكشوف: %', v_bad; END IF;
  IF has_table_privilege('authenticated', 'public.subscription_payments', 'INSERT') OR has_table_privilege('authenticated', 'public.subscription_payments', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.subscription_payments', 'DELETE') OR NOT has_table_privilege('authenticated', 'public.subscription_payments', 'SELECT') THEN
    RAISE EXCEPTION '🔴 v17.46: صلاحياتُ سجلّ الدفعات';
  END IF;
  IF (SELECT count(*) FROM taki_internal.sub_pay) <> 1 THEN RAISE EXCEPTION '🔴 v17.46: إعدادُ الدفع'; END IF;

  -- دفعةٌ كاملةٌ على متجرٍ حقيقيّ: تُنفَّذ مرّةً، ولا تُنفَّذ ثانيةً، ثمّ يتراجع كلُّ شيء.
  SELECT e INTO v_pkg FROM public.platform_settings s, jsonb_array_elements(CASE WHEN jsonb_typeof(s.value) = 'array' THEN s.value ELSE '[]'::jsonb END) e
   WHERE s.key = 'location_packages' AND COALESCE((e->>'active')::boolean, false) AND taki_internal.package_net(e) > 0 ORDER BY (e->>'id')::int LIMIT 1;
  SELECT u.id INTO v_store FROM public.users u JOIN taki_internal.store_subscription s ON s.store_id = u.id
   WHERE u.user_type = 'seller' AND u.deleted_at IS NULL AND s.state <> 'exempt' AND NOT taki_internal.package_offer(u.id, v_pkg) ? 'error' ORDER BY u.created_at LIMIT 1;
  IF v_store IS NOT NULL AND v_pkg IS NOT NULL THEN
    -- رسائلُه من هذه المعاملة وحدها: ما يصل غيرَه أثناءها ليس من تجربتنا.
    v_msgs := (SELECT count(*) FROM public.notifications n WHERE n.user_id = v_store AND n.created_at = now());
    BEGIN
      PERFORM set_config('client_min_messages', 'error', true);   -- التنفيذُ الثاني يُرفض عمداً: لا يُطبع رفضُه كأنه خطأ
      v_offer := taki_internal.package_offer(v_store, v_pkg);
      INSERT INTO taki_internal.sub_checkouts (store_id, env, offer, halalas, ref, url, expires_at)
      VALUES (v_store, 'live', v_offer, (v_offer->>'halalas')::int, 'v1746-try', 'https://example.invalid/', now() + interval '1 hour') RETURNING id INTO c;
      -- مبلغٌ غيرُ ما فُتحت به: لا يُفعَّل به شيء.
      v := taki_internal.settle_checkout(c, jsonb_build_object('ref', 'v1746-try', 'status', 'paid', 'amount', (v_offer->>'halalas')::int - 1, 'currency', 'SAR', 'paid_at', now()));
      IF v->>'status' <> 'review' OR (SELECT count(*) FROM public.subscription_payments) <> v_pays THEN RAISE EXCEPTION '🔴 v17.46: فُعّلت بمبلغٍ آخر (%)', v->>'status'; END IF;
      UPDATE taki_internal.sub_checkouts SET status = 'open', problem = NULL WHERE id = c;
      v := taki_internal.settle_checkout(c, jsonb_build_object('ref', 'v1746-try', 'status', 'paid', 'amount', v_offer->'halalas', 'currency', 'SAR', 'paid_at', now()));
      IF v->>'status' <> 'applied' OR (SELECT count(*) FROM public.subscription_payments) <> v_pays + 1
         OR (SELECT state FROM taki_internal.store_subscription WHERE store_id = v_store) <> 'paid' THEN
        RAISE EXCEPTION '🔴 v17.46: لم تُفعَّل الدفعة (% · %)', v->>'status', (SELECT problem FROM taki_internal.sub_checkouts WHERE id = c);
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.subscription_payments p JOIN taki_internal.sub_checkouts x ON x.payment_id = p.id
                      WHERE x.id = c AND p.merchant_id = v_store AND p.period_end - p.period_start = make_interval(days => (v_offer->>'days')::int)
                        AND (p.metadata->>'how' = 'after' OR (SELECT sp.max_branches FROM public.store_profiles sp WHERE sp.store_id = v_store) >= (v_offer->>'max')::int)) THEN
        RAISE EXCEPTION '🔴 v17.46: فُعّلت بغير أيّامها أو مواقعها';
      END IF;
      UPDATE taki_internal.sub_checkouts SET status = 'open' WHERE id = c;
      v := taki_internal.settle_checkout(c, jsonb_build_object('ref', 'v1746-try', 'status', 'paid', 'amount', v_offer->'halalas', 'currency', 'SAR'));
      IF (SELECT count(*) FROM public.subscription_payments) <> v_pays + 1 THEN RAISE EXCEPTION '🔴 v17.46: نُفّذت الدفعةُ مرّتين'; END IF;
      RAISE EXCEPTION USING ERRCODE = 'T1746', MESSAGE = 'تراجع';
    EXCEPTION WHEN SQLSTATE 'T1746' THEN NULL;
    END;
    IF (SELECT count(*) FROM public.subscription_payments) <> v_pays OR (SELECT count(*) FROM public.notifications n WHERE n.user_id = v_store AND n.created_at = now()) <> v_msgs
       OR EXISTS (SELECT 1 FROM taki_internal.sub_checkouts WHERE ref = 'v1746-try') THEN
      RAISE EXCEPTION '🔴 v17.46: بقي من التجربة أثر';
    END IF;
    v_try := 'دُفعت ونُفّذت مرّةً واحدة، ثمّ تراجع كلُّ شيء';
  END IF;
  PERFORM set_config('taki.v1746_try', v_try, true);
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'النظامُ الآن', CASE WHEN taki_internal.subscription_required() THEN 'الاشتراكُ يلزم' ELSE 'مجّانيٌّ للجميع' END),
  (2, 'الدفعُ من الموقع', (SELECT CASE WHEN is_open THEN 'مفتوح' WHEN env IS NULL THEN 'مغلقٌ حتى تضع مفتاحَك من لوحة المدير' ELSE 'مغلق — المفتاحُ محفوظ' END FROM taki_internal.sub_pay)),
  (3, 'دوالُّ استُبدلت', (SELECT count(*)::text FROM _v1746)),
  (4, 'مهمّةُ متابعة الدفعات', (SELECT string_agg(j.schedule || CASE WHEN j.active THEN '' ELSE ' (موقوفة)' END, ' · ') FROM cron.job j WHERE j.command ~ '\mtaki_sub_pay_kick\M')),
  (5, 'تجربةُ دفعةٍ على هذا الخادم', current_setting('taki.v1746_try', true))
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
