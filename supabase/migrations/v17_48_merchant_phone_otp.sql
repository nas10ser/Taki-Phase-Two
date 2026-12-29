\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════
-- v17.48 — جوّالُ التاجر يُتحقّق منه برمزٍ يصله رسالةً
-- ═══════════════════════════════════════════════════════════════════════════
-- مطفأةٌ حتى يُشغّلها `supabase/ops/set-otp-key.sh` بعد رسالةٍ حقيقيّةٍ وصلت. وما دامت مطفأة لا يتغيّر شيءٌ على أحد.
--
-- ① رمزُ كلّ إرسالٍ صفٌّ في `merchant_phone_otps`: بصمتُه لا هو، وعددُ محاولاته، وهل وصل، وهل استُعمل.
-- ② الحدودُ كلُّها في `merchant_otp_reserve` تحت قفلٍ واحد، قبل أن يُنادى مزوّدُ الرسائل: ما رُفض لا يُنفَق عليه.
-- ③ `merchant_otp_verify` يحكم مرّةً واحدة ولو جاءه عشرةٌ معاً. وفي تغيير الجوّال يُحفظ الرقمُ الجديد في الخطوة نفسِها.
-- ④ حارسٌ على `users`: لا متجرَ جديدٌ ولا رقمَ جديدٌ لمتجرٍ من المتصفّح بلا تحقّق. والمشتري لا يُسأل أبداً، ودوالُّ
--    الإدارة وأعمالُ الخادم خارجَه.
-- ⑤ `phone_verified_at` لرقم الحساب الحاليّ وحده: يتغيّر الرقمُ من غير هذا الباب فيُمحى الوقت.
-- ⑥ `terms_accepted_at` و`ip_address` للتاجر يحسبهما الخادمُ من سجلّ الموافقة (`record_user_consent`): مصدرٌ واحد،
--    ولا يكتبهما أحدٌ بيده.
--
-- 🪤 الرفضُ `P0001` ورمزُه في HINT (`P0043`): ما عداها من `P00xx` يصل المتصفّحَ خطأً عامّاً بلا نصّه (v15.53).
-- 🪤 والمشغّلُ يعرف الكاتبَ من شرطه (`WHEN`) لا من داخله: الدالّةُ تعمل باسم مالكها فلا ترى مَن كتب.
-- ═══════════════════════════════════════════════════════════════════════════

-- ⓪ حارسُ المختبر — هجرةُ إنتاج
DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
  END IF;
  IF to_regnamespace('taki_internal') IS NULL THEN RAISE EXCEPTION '🔴 v17.48: هجرتا v17.45 تُشغَّلان قبلها.'; END IF;
END
$guard$;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL client_min_messages = warning;

-- الجدولان يُقفلان قبل أيّ شيء بلا انتظار: من ينتظر وهو ممسكٌ يقفل على غيره.
DO $lock$
BEGIN
  FOR i IN 1..100 LOOP
    BEGIN
      LOCK TABLE public.users, public.platform_settings IN ACCESS EXCLUSIVE MODE NOWAIT;
      RETURN;
    EXCEPTION WHEN lock_not_available THEN
      PERFORM pg_sleep(0.05 + random() * 0.1);
    END;
  END LOOP;
  LOCK TABLE public.users, public.platform_settings IN ACCESS EXCLUSIVE MODE;
END
$lock$;

-- ما كان قبلها — يُقارَن به بعد التعديل
CREATE TEMP TABLE _v1748 ON COMMIT DROP AS
SELECT k.fn, k.md5_old, k.md5_new, p.oid AS proc, md5(p.prosrc) AS md5_before, p.prosecdef, p.proowner, p.provolatile, p.proconfig,
       COALESCE(p.proacl::text, '(افتراضي)') AS acl, y.qual AS policy_qual, y.roles::text AS policy_roles,
       (SELECT s.value FROM public.platform_settings s WHERE s.key = 'merchant_phone_otp') AS setting
  FROM (VALUES
    ('public.purge_expired_accounts', 'f4fcc405b17068d27e0cf9366e1b040a', 'ea37eb3119a4d4b2d116573d4b08c805')
  ) k(fn, md5_old, md5_new)
  LEFT JOIN pg_proc p ON p.oid = to_regproc(k.fn)
  LEFT JOIN pg_policies y ON y.schemaname = 'public' AND y.tablename = 'platform_settings' AND y.policyname = 'platform_settings_select'
                         AND y.permissive = 'PERMISSIVE' AND y.cmd = 'SELECT';

DO $check$
DECLARE v_bad text;
BEGIN
  SELECT string_agg(fn || CASE WHEN proc IS NULL THEN ' (غيرُ موجودة)' ELSE ' (نصٌّ غيرُ معروف)' END, ' · ') INTO v_bad
    FROM _v1748 WHERE proc IS NULL OR md5_before NOT IN (md5_old, md5_new);
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.48: %', v_bad USING HINT = 'لم يتغيّر شيء.'; END IF;
  IF (SELECT count(*) FROM _v1748 WHERE policy_qual IS NOT NULL) <> 1 THEN
    RAISE EXCEPTION '🔴 v17.48: سياسةُ قراءة الإعدادات (platform_settings_select) ليست كما نعرفها' USING HINT = 'لم يتغيّر شيء.';
  END IF;
END
$check$;

-- ═══ ① الجدولُ والأعمدة ═══
CREATE TABLE IF NOT EXISTS public.merchant_phone_otps (
  id          uuid        PRIMARY KEY,
  phone       text        NOT NULL CHECK (phone ~ '^9665[0-9]{8}$'),
  purpose     text        NOT NULL CHECK (purpose IN ('register', 'change_phone')),
  merchant_id text,
  code_hash   text        NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  expires_at  timestamptz NOT NULL,
  attempts    smallint    NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  strays      smallint    NOT NULL DEFAULT 0 CHECK (strays BETWEEN 0 AND 5),
  verified_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  ip_hash     text        NOT NULL,
  delivery    text        NOT NULL DEFAULT 'pending' CHECK (delivery IN ('pending', 'sent', 'unknown', 'failed')),
  used_at     timestamptz,
  CONSTRAINT merchant_phone_otps_owner CHECK (purpose = 'register' OR merchant_id IS NOT NULL)
);
COMMENT ON TABLE  public.merchant_phone_otps IS 'رموزُ التحقّق من جوّال التاجر. يكتبها الخادمُ وحده، وتُمحى بعد يوم (taki_prune_merchant_otps) ومع محو الحساب.';
COMMENT ON COLUMN public.merchant_phone_otps.merchant_id IS 'صاحبُ الحساب. فارغٌ لمن لم يُنشئ حسابَه بعد، ويُكتب حين يستعمل تحقّقَه.';
COMMENT ON COLUMN public.merchant_phone_otps.ip_hash  IS 'بصمةُ عنوان الجهاز بسرٍّ ليس في القاعدة: يُعدّ بها ولا يُعرف منها العنوان.';
COMMENT ON COLUMN public.merchant_phone_otps.strays   IS 'محاولاتٌ خاطئةٌ من جهازٍ غير الذي طلب الرمز: تُعدّ وحدها، فلا يُنفق غريبٌ يعرف الرقمَ محاولاتِ صاحبه.';
COMMENT ON COLUMN public.merchant_phone_otps.delivery IS 'pending نودي المزوّدُ ولم يُكتب جوابُه · sent قَبِلها · unknown لم يُجب فقد تصل · failed رفضها فلا رمزَ عند أحد.';
COMMENT ON COLUMN public.merchant_phone_otps.used_at  IS 'التحقّقُ يُستعمل مرّةً واحدة: حسابٌ واحد، أو تغييرٌ واحد.';
CREATE INDEX IF NOT EXISTS merchant_phone_otps_phone_idx ON public.merchant_phone_otps (phone, created_at DESC);
CREATE INDEX IF NOT EXISTS merchant_phone_otps_recent_idx ON public.merchant_phone_otps (created_at DESC);
ALTER TABLE public.merchant_phone_otps OWNER TO postgres;
ALTER TABLE public.merchant_phone_otps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.merchant_phone_otps FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS phone_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz GENERATED ALWAYS AS (CASE WHEN user_type <> 'buyer' THEN consent_terms_at END) STORED,
  ADD COLUMN IF NOT EXISTS ip_address        text        GENERATED ALWAYS AS (CASE WHEN user_type <> 'buyer' THEN consent_ip END) STORED;
COMMENT ON COLUMN public.users.phone_verified_at IS 'متى أثبت التاجرُ أن جوّالَه الحاليَّ بيده. يكتبه الخادمُ وحده، ويُمحى إن تغيّر الرقمُ بغير تحقّق.';
COMMENT ON COLUMN public.users.terms_accepted_at IS 'موافقةُ التاجر على الشروط: محسوبٌ من consent_terms_at.';
COMMENT ON COLUMN public.users.ip_address        IS 'عنوانُ الجهاز لحظةَ موافقة التاجر: محسوبٌ من consent_ip.';

-- ═══ ② ما تحتاجه الدوالّ ═══
-- الرقمُ السعوديُّ بصيغةٍ واحدة (9665XXXXXXXX) أيّاً كانت كتابتُه، وNULL لغيره. حكمُ `waNumber` في shared/phone.js.
CREATE OR REPLACE FUNCTION taki_internal.sa_mobile(p text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
SET search_path TO 'pg_catalog'
AS $fn$
  SELECT '966' || substring(regexp_replace(translate(p, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '[^0-9]', '', 'g')
                            FROM '^(?:00)?(?:966)?0*(5[0-9]{8})$')
$fn$;

-- المفتاحُ: لا يُشغّله إلّا `true` صريحة. غائبٌ أو على غير شكله = مطفأ.
CREATE OR REPLACE FUNCTION taki_internal.merchant_otp_on()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT COALESCE((SELECT s.value -> 'enabled' = 'true'::jsonb FROM public.platform_settings s WHERE s.key = 'merchant_phone_otp'), false)
$fn$;

-- بصمةُ عنوان الجهاز الذي ينادي الآن، بسرٍّ ليس في القاعدة: يُعدّ بها عند الطلب، ويُعرف بها طالبُ الرمز عند الإدخال.
CREATE OR REPLACE FUNCTION taki_internal.merchant_otp_ip(p_key text)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $fn$
BEGIN
  IF p_key IS NULL OR length(p_key) < 32 THEN RAISE EXCEPTION 'BAD_ARGUMENT' USING ERRCODE = '22023'; END IF;
  RETURN encode(sha256(convert_to(p_key || ':' || COALESCE(public._taki_client_ip(), 'noip'), 'UTF8')), 'hex');
END
$fn$;

-- الرقمُ عند حسابٍ آخر، بأيّ كتابة. والمحذوفُ الذي لم يُمحَ بعد يُحسب: قيدُ التفرّد يرفض رقمَه.
CREATE OR REPLACE FUNCTION taki_internal.merchant_phone_taken(p_phone text, p_except text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.users u
                  WHERE u.phone = ANY (ARRAY['0' || substr(p_phone, 4), substr(p_phone, 4), p_phone, '+' || p_phone, '00' || p_phone])
                    AND u.id IS DISTINCT FROM p_except)
$fn$;

-- معرّفُ الحساب نصٌّ في جدولنا وuuid في جدول الدخول: يُحوَّل هو لا العمود، فيُبحث بالفهرس.
CREATE OR REPLACE FUNCTION taki_internal.auth_id(p text)
RETURNS uuid
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
SET search_path TO 'pg_catalog'
AS $fn$
  SELECT CASE WHEN p ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN p::uuid END
$fn$;

CREATE OR REPLACE FUNCTION taki_internal.merchant_otp_no(p_code text, p_until timestamptz DEFAULT NULL, p_now timestamptz DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO 'pg_catalog'
AS $fn$
  SELECT jsonb_strip_nulls(jsonb_build_object('ok', false, 'code', p_code,
           'retry_after', CASE WHEN p_until IS NOT NULL THEN GREATEST(1, ceil(extract(epoch FROM p_until - p_now)))::int END))
$fn$;

-- ═══ ③ ما تناديه دالّةُ الحافة ═══
-- الإذنُ بإرسالٍ واحد. الدالّةُ تولّد الرمزَ وتُمرّر بصمتَه، فيُكتب الصفُّ كاملاً قبل أن تخرج الرسالة.
CREATE OR REPLACE FUNCTION public.merchant_otp_reserve(
  p_id uuid, p_purpose text, p_phone text, p_hash text, p_ip_key text, p_user text DEFAULT NULL, p_trial boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE
  c_gap  constant interval := '60 seconds';  -- بين محاولتين، للرقم وللجهاز
  c_max  constant integer  := 5;             -- في الساعة، للرقم وللجهاز
  c_all  constant integer  := 60;            -- في الساعة، للجميع: سقفُ ما يُنفَق من الرصيد
  c_hour constant interval := '1 hour';
  c_life constant interval := '5 minutes';
  v_now  timestamptz;
  v_ip   constant text := taki_internal.merchant_otp_ip(p_ip_key);
  v_free timestamptz;
  u      record;
BEGIN
  IF p_id IS NULL OR p_purpose IS NULL OR p_purpose NOT IN ('register', 'change_phone') OR p_phone IS NULL OR p_phone !~ '^9665[0-9]{8}$'
     OR p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'BAD_ARGUMENT' USING ERRCODE = '22023';
  END IF;

  IF NOT p_trial THEN
    IF NOT taki_internal.merchant_otp_on() THEN RETURN taki_internal.merchant_otp_no('OFF'); END IF;
    IF p_purpose = 'change_phone' THEN
      SELECT x.user_type, x.phone, x.deleted_at INTO u FROM public.users x WHERE x.id = p_user;
      IF NOT FOUND OR u.deleted_at IS NOT NULL THEN RETURN taki_internal.merchant_otp_no('AUTH_REQUIRED'); END IF;
      IF u.user_type = 'buyer' THEN RETURN taki_internal.merchant_otp_no('NOT_A_MERCHANT'); END IF;
      IF taki_internal.sa_mobile(u.phone) = p_phone THEN RETURN taki_internal.merchant_otp_no('SAME_PHONE'); END IF;
    END IF;
    IF taki_internal.merchant_phone_taken(p_phone, p_user) THEN RETURN taki_internal.merchant_otp_no('PHONE_TAKEN'); END IF;
  END IF;

  -- قفلٌ واحدٌ للجميع: السقفُ العامُّ يعدّ الصفوفَ كلَّها، وهذه الخطوةُ لحظة. والوقتُ يُقرأ بعده لا قبله:
  -- `now()` وقتُ بداية الطلب، ومن انتظر القفلَ بدأ قبل أن يُكتب الصفُّ الذي انتظره.
  PERFORM pg_advisory_xact_lock(hashtextextended('merchant_phone_otps', 0));
  v_now := clock_timestamp();

  -- ما رفضه المزوّدُ لم يُنفَق عليه شيء: لا يُحسب في الساعة. وبين كلّ محاولتين دقيقةٌ ولو رُفضت الأولى.
  SELECT max(t.free_at) INTO v_free FROM (
    (SELECT o.created_at + c_hour AS free_at FROM public.merchant_phone_otps o
      WHERE o.phone = p_phone AND o.delivery <> 'failed' AND o.created_at > v_now - c_hour ORDER BY o.created_at DESC OFFSET c_max - 1 LIMIT 1)
    UNION ALL
    (SELECT o.created_at + c_hour FROM public.merchant_phone_otps o
      WHERE o.ip_hash = v_ip AND o.delivery <> 'failed' AND o.created_at > v_now - c_hour ORDER BY o.created_at DESC OFFSET c_max - 1 LIMIT 1)) t;
  IF v_free IS NOT NULL THEN RETURN taki_internal.merchant_otp_no('HOURLY_LIMIT', v_free, v_now); END IF;

  SELECT max(o.created_at) + c_gap INTO v_free FROM public.merchant_phone_otps o
   WHERE (o.phone = p_phone OR o.ip_hash = v_ip) AND o.created_at > v_now - c_gap;
  IF v_free IS NOT NULL THEN RETURN taki_internal.merchant_otp_no('WAIT', v_free, v_now); END IF;

  SELECT o.created_at + c_hour INTO v_free FROM public.merchant_phone_otps o
   WHERE o.delivery <> 'failed' AND o.created_at > v_now - c_hour ORDER BY o.created_at DESC OFFSET c_all - 1 LIMIT 1;
  IF v_free IS NOT NULL THEN RETURN taki_internal.merchant_otp_no('BUSY', v_free, v_now); END IF;

  INSERT INTO public.merchant_phone_otps (id, phone, purpose, merchant_id, code_hash, expires_at, created_at, ip_hash)
  VALUES (p_id, p_phone, p_purpose, p_user, p_hash, v_now + c_life, v_now, v_ip);
  RETURN jsonb_build_object('ok', true, 'resend_in', extract(epoch FROM c_gap)::int, 'expires_in', extract(epoch FROM c_life)::int);
END
$fn$;

-- جوابُ المزوّد: sent أو unknown أو failed. ولا يُكتب إلّا مرّة.
CREATE OR REPLACE FUNCTION public.merchant_otp_delivery(p_id uuid, p_delivery text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
BEGIN
  IF p_delivery IS NULL OR p_delivery NOT IN ('sent', 'unknown', 'failed') THEN RAISE EXCEPTION 'BAD_ARGUMENT' USING ERRCODE = '22023'; END IF;
  UPDATE public.merchant_phone_otps SET delivery = p_delivery WHERE id = p_id AND delivery = 'pending';
  RETURN FOUND;
END
$fn$;

-- آخرُ رمزٍ لهذا الرقم وهذا الغرض: معرّفُه يدخل في بصمة الرمز، فتطلبه الدالّةُ قبل أن تحسبها.
CREATE OR REPLACE FUNCTION public.merchant_otp_open(p_purpose text, p_phone text, p_user text DEFAULT NULL, p_trial boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE o record;
BEGIN
  IF NOT p_trial AND NOT taki_internal.merchant_otp_on() THEN RETURN taki_internal.merchant_otp_no('OFF'); END IF;
  SELECT x.id, x.merchant_id INTO o FROM public.merchant_phone_otps x
   WHERE x.phone = p_phone AND x.purpose = p_purpose AND x.delivery <> 'failed' ORDER BY x.created_at DESC LIMIT 1;
  IF NOT FOUND OR (p_purpose = 'change_phone' AND o.merchant_id IS DISTINCT FROM p_user) THEN RETURN taki_internal.merchant_otp_no('NO_CODE'); END IF;
  RETURN jsonb_build_object('ok', true, 'id', o.id);
END
$fn$;

-- الحكم. الصفُّ يُقفل أوّلاً: عشرُ محاولاتٍ معاً تُعدّ عشراً، وخمسٌ تكفي ليُغلق.
CREATE OR REPLACE FUNCTION public.merchant_otp_verify(p_id uuid, p_hash text, p_ip_key text, p_user text DEFAULT NULL, p_trial boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE
  c_tries constant integer := 5;
  v_ip    constant text := taki_internal.merchant_otp_ip(p_ip_key);
  v_own   boolean;
  v_spent integer;
  o       public.merchant_phone_otps%ROWTYPE;
  u       record;
  v_now   timestamptz;
  v_local text;
  v_ok    constant jsonb := jsonb_build_object('ok', true, 'verified', true);
BEGIN
  IF NOT p_trial AND NOT taki_internal.merchant_otp_on() THEN RETURN taki_internal.merchant_otp_no('OFF'); END IF;
  SELECT * INTO o FROM public.merchant_phone_otps x WHERE x.id = p_id FOR UPDATE;
  IF NOT FOUND OR o.delivery = 'failed' OR (o.purpose = 'change_phone' AND o.merchant_id IS DISTINCT FROM p_user) THEN
    RETURN taki_internal.merchant_otp_no('NO_CODE');
  END IF;
  v_now := clock_timestamp();
  -- لا يُقبل إلّا الأحدث: طُلب رمزٌ بعده فانتهى هذا.
  IF EXISTS (SELECT 1 FROM public.merchant_phone_otps x
              WHERE x.phone = o.phone AND x.purpose = o.purpose AND x.delivery <> 'failed' AND x.created_at > o.created_at)
     OR (CASE WHEN o.verified_at IS NULL THEN o.expires_at ELSE o.verified_at + interval '1 hour' END) <= v_now THEN
    RETURN taki_internal.merchant_otp_no('EXPIRED');
  END IF;
  -- في التسجيل لا يُعرف من يُدخل الرمزَ إلّا بجهازه: خطأُ جهازٍ آخر يُعدّ وحده. وتغييرُ الجوّال لا يُدخله إلّا صاحبُ الحساب.
  v_own   := o.purpose = 'change_phone' OR o.ip_hash = v_ip;
  v_spent := CASE WHEN v_own THEN o.attempts ELSE o.strays END;
  IF v_spent >= c_tries THEN RETURN taki_internal.merchant_otp_no('TOO_MANY_ATTEMPTS'); END IF;
  IF o.code_hash IS DISTINCT FROM p_hash THEN
    UPDATE public.merchant_phone_otps SET attempts = attempts + v_own::int, strays = strays + (NOT v_own)::int WHERE id = o.id;
    IF v_spent + 1 >= c_tries THEN RETURN taki_internal.merchant_otp_no('TOO_MANY_ATTEMPTS'); END IF;
    RETURN taki_internal.merchant_otp_no('WRONG_CODE') || jsonb_build_object('attempts_left', c_tries - v_spent - 1);
  END IF;

  -- الرمزُ صحيح. وإن كان قد قُبل من قبل فالجوابُ الأوّل ضاع في الطريق: يُعاد كما كان، ولا رسالةَ جديدة.
  IF o.purpose = 'register' THEN
    IF o.used_at IS NOT NULL THEN RETURN taki_internal.merchant_otp_no('EXPIRED'); END IF;
    -- تجربةُ التشغيل لا تترك تحقّقاً يُستعمل.
    UPDATE public.merchant_phone_otps
       SET verified_at = COALESCE(verified_at, v_now), merchant_id = p_user, used_at = CASE WHEN p_trial THEN v_now END
     WHERE id = o.id;
    RETURN CASE WHEN p_trial THEN v_ok ELSE v_ok || jsonb_build_object('proof', o.id) END;
  END IF;

  SELECT x.id, x.user_type, x.phone, x.contact_phone, x.deleted_at INTO u FROM public.users x WHERE x.id = p_user FOR UPDATE;
  IF NOT FOUND OR u.deleted_at IS NOT NULL THEN RETURN taki_internal.merchant_otp_no('AUTH_REQUIRED'); END IF;
  IF o.verified_at IS NOT NULL THEN
    RETURN CASE WHEN taki_internal.sa_mobile(u.phone) = o.phone THEN v_ok ELSE taki_internal.merchant_otp_no('EXPIRED') END;
  END IF;
  IF u.user_type = 'buyer' THEN RETURN taki_internal.merchant_otp_no('NOT_A_MERCHANT'); END IF;
  IF taki_internal.merchant_phone_taken(o.phone, u.id) THEN RETURN taki_internal.merchant_otp_no('PHONE_TAKEN'); END IF;

  -- كما يحفظه الموقع: 05…، ورقمُ التواصل يتبعه إن كان هو هو (`phoneChangePatch`)، ونسخةُ بيانات الدخول معه.
  v_local := '0' || substr(o.phone, 4);
  u.contact_phone := CASE WHEN btrim(u.contact_phone) <> '' AND btrim(u.phone) <> ''
                           AND (btrim(u.contact_phone) = btrim(u.phone) OR taki_internal.sa_mobile(u.contact_phone) = taki_internal.sa_mobile(u.phone))
                          THEN v_local END;
  BEGIN
    UPDATE public.users x
       SET phone = v_local, contact_phone = COALESCE(u.contact_phone, x.contact_phone), phone_verified_at = v_now
     WHERE x.id = u.id;
  EXCEPTION WHEN unique_violation THEN RETURN taki_internal.merchant_otp_no('PHONE_TAKEN');
  END;
  UPDATE auth.users a
     SET raw_user_meta_data = COALESCE(a.raw_user_meta_data, '{}'::jsonb)
                              || jsonb_strip_nulls(jsonb_build_object('phone', v_local, 'contact_phone', u.contact_phone))
   WHERE a.id = taki_internal.auth_id(u.id);
  UPDATE public.merchant_phone_otps SET verified_at = v_now, used_at = v_now WHERE id = o.id;
  RETURN v_ok;
END
$fn$;

-- ═══ ④ الحارس ═══
CREATE OR REPLACE FUNCTION public.taki_guard_merchant_phone()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE
  v_phone text := taki_internal.sa_mobile(NEW.phone);
  v_same  boolean := false;   -- الرقمُ نفسُه ولو كُتب بغير صيغته
  v_known boolean := false;   -- تاجرٌ من قبل، أو رقمٌ تحقّقنا منه له
  v_proof text;
  v_at    timestamptz;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- 🪤 `upsert` على صفٍّ قائمٍ يمرّ من هنا أوّلاً، ومشغّلُ التعديل يحكم فيه.
    IF EXISTS (SELECT 1 FROM public.users x WHERE x.id = NEW.id) THEN RETURN NEW; END IF;
    NEW.phone_verified_at := NULL;
  ELSE
    v_same  := NULLIF(btrim(NEW.phone), '') IS NOT DISTINCT FROM NULLIF(btrim(OLD.phone), '') OR COALESCE(v_phone = taki_internal.sa_mobile(OLD.phone), false);
    v_known := OLD.user_type IS DISTINCT FROM 'buyer' OR OLD.phone_verified_at IS NOT NULL;
    NEW.phone_verified_at := CASE WHEN v_same THEN OLD.phone_verified_at END;
  END IF;

  IF TG_ARGV[0] = 'server' OR NEW.user_type = 'buyer' OR (v_same AND v_known)
     OR NOT taki_internal.merchant_otp_on() OR public.is_super_admin() THEN
    RETURN NEW;
  END IF;

  -- تحقّقٌ لم يُستعمل، من رقمه هذا، وعمرُه أقلُّ من ساعة: إمّا بجلسته، وإمّا بمعرّفه في بيانات تسجيله.
  SELECT a.raw_user_meta_data ->> 'phone_proof' INTO v_proof FROM auth.users a WHERE a.id = taki_internal.auth_id(NEW.id);
  UPDATE public.merchant_phone_otps o
     SET used_at = now(), merchant_id = NEW.id
   WHERE o.used_at IS NULL
     AND o.id = (SELECT x.id FROM public.merchant_phone_otps x
                  WHERE x.purpose = 'register' AND x.phone = v_phone AND x.used_at IS NULL AND x.verified_at > now() - interval '1 hour'
                    AND (x.merchant_id = NEW.id OR x.id::text = lower(v_proof))
                  ORDER BY x.verified_at DESC LIMIT 1)
  RETURNING o.verified_at INTO v_at;
  IF NOT FOUND THEN RAISE EXCEPTION 'PHONE_NOT_VERIFIED' USING ERRCODE = 'P0001', HINT = 'P0043'; END IF;
  NEW.phone_verified_at := v_at;
  RETURN NEW;
END
$fn$;

-- من المتصفّح مباشرةً، ومن خدمة الدخول وهي تُنشئ الحساب. وغيرُهما (دوالُّ الإدارة · المهامُّ · مفتاحُ الخدمة) لا يصل هنا.
DROP TRIGGER IF EXISTS tr_zz_guard_merchant_phone_ins ON public.users;
CREATE TRIGGER tr_zz_guard_merchant_phone_ins BEFORE INSERT ON public.users FOR EACH ROW
  WHEN ((current_user IN ('authenticated', 'anon') OR session_user = 'supabase_auth_admin')
        AND (NEW.user_type IS DISTINCT FROM 'buyer' OR NEW.phone_verified_at IS NOT NULL))
  EXECUTE FUNCTION public.taki_guard_merchant_phone('client');

DROP TRIGGER IF EXISTS tr_zz_guard_merchant_phone_upd ON public.users;
CREATE TRIGGER tr_zz_guard_merchant_phone_upd BEFORE UPDATE ON public.users FOR EACH ROW
  WHEN (current_user IN ('authenticated', 'anon')
        AND (NEW.phone IS DISTINCT FROM OLD.phone OR NEW.user_type IS DISTINCT FROM OLD.user_type OR NEW.phone_verified_at IS DISTINCT FROM OLD.phone_verified_at)
        AND (NEW.user_type IS DISTINCT FROM 'buyer' OR OLD.phone_verified_at IS NOT NULL OR NEW.phone_verified_at IS NOT NULL))
  EXECUTE FUNCTION public.taki_guard_merchant_phone('client');

-- وتغييرٌ من الخادم بغير تحقّق: الوقتُ القديم لرقمٍ آخر.
DROP TRIGGER IF EXISTS tr_zz_phone_verified_follows ON public.users;
CREATE TRIGGER tr_zz_phone_verified_follows BEFORE UPDATE ON public.users FOR EACH ROW
  WHEN (current_user NOT IN ('authenticated', 'anon') AND OLD.phone_verified_at IS NOT NULL
        AND NEW.phone IS DISTINCT FROM OLD.phone AND NEW.phone_verified_at IS NOT DISTINCT FROM OLD.phone_verified_at)
  EXECUTE FUNCTION public.taki_guard_merchant_phone('server');

-- ═══ ⑤ التنظيف ═══
CREATE OR REPLACE FUNCTION public.taki_prune_merchant_otps()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_n integer;
BEGIN
  DELETE FROM public.merchant_phone_otps WHERE created_at < now() - interval '1 day';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END
$fn$;

-- محوُ الحساب يمحو رموزَه: من نصّها الحيّ، بحذفٍ واحدٍ وعمودٍ واحدٍ يُضافان.
CREATE OR REPLACE FUNCTION public.purge_expired_accounts()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_n integer := 0; r record; v_mask text;
  -- v17.35 — نصٌّ لا يقبل عمودُه الفراغَ تحلّ محلَّه هذه الجملة (بلغتين: قد يقرؤها غيرُ المدير).
  v_gone   constant text := 'حُذف النصّ مع حساب كاتبه · Text removed with its author’s account';
  v_failed integer := 0; v_why text; v_state text; v_tbl text; v_col text; v_con text; v_hint text; v_msg text;
BEGIN
  FOR r IN
    SELECT id FROM public.users
     WHERE purge_after IS NOT NULL AND purge_after < now()
       AND COALESCE(is_anonymized, false) = false
  LOOP
   -- v17.35 — كلُّ حسابٍ في معاملةٍ فرعيّة: ما تعذّر يتراجع وحده ويُعاد غداً، ولا يوقف البقيّة.
   BEGIN
    -- عرضٌ بقي نشطاً يرفض حارسُه أيَّ كتابةٍ بعد حذف صاحبه (P0018)، ومنها اسمُ المتجر الذي يُمحى أدناه.
    UPDATE public.deals SET status = 'paused' WHERE store_id = r.id AND status = 'active';
    v_mask := 'deleted+' || substr(md5(r.id), 1, 12) || '@takisa.invalid';

    -- v17.48 — رموزُ التحقّق من جوّاله: قبل أن يُمحى رقمُه أدناه، فبه تُعرف.
    DELETE FROM public.merchant_phone_otps o
     WHERE o.merchant_id = r.id
        OR o.phone = (SELECT taki_internal.sa_mobile(u.phone) FROM public.users u WHERE u.id = r.id);

    -- (أ) الصفّ العامّ
    UPDATE public.users
       SET name = 'مستخدم محذوف',
           shop = NULL, bio = NULL, address = NULL, avatar_url = NULL,
           phone = NULL, contact_phone = NULL, phone_verified_at = NULL,
           email = v_mask,
           lat = NULL, lng = NULL, google_maps_link = NULL,
           referral_source_detail = NULL, admin_notes = NULL, booking_ban_reason = NULL,
           delivery_address = NULL,
           notif_keywords = NULL, smart_alerts = NULL, followed_merchants = NULL,
           telegram_id = NULL, telegram_chat_id = NULL, whatsapp_chat_id = NULL,
           telegram_link_otp = NULL, telegram_link_otp_expires_at = NULL,
           consent_ip = NULL, consent_user_agent = NULL,
           gender = NULL, age_band = NULL,
           is_anonymized = true, anonymized_at = now(),
           purge_after = NULL
     WHERE id = r.id;

    -- (ب) صفّ المصادقة **وهويّاته**. 🪤 v14.22 نظّفت `auth.users` وحدها، و
    --     `auth.identities.identity_data` تحمل البريد والاسم والجوال والعنوان.
    BEGIN
      UPDATE auth.users
         SET email = v_mask, phone = NULL, encrypted_password = '',
             raw_user_meta_data = '{}'::jsonb,
             email_change = NULL, phone_change = NULL
       WHERE id::text = r.id;
      UPDATE auth.identities
         SET identity_data = jsonb_build_object('sub', r.id, 'email', v_mask)
       WHERE user_id::text = r.id;
      DELETE FROM auth.refresh_tokens WHERE user_id = r.id;
      DELETE FROM auth.sessions WHERE user_id::text = r.id;
      -- v17.35 — رمزُ استعادةٍ أو تغييرِ بريدٍ لم يُستعمل يحمل البريدَ نفسَه.
      DELETE FROM auth.one_time_tokens WHERE user_id::text = r.id;
    END;

    -- (ج) ما يحمل هويّته خارج صفّه
    DELETE FROM public.user_addresses     WHERE user_id = r.id;
    DELETE FROM public.push_subscriptions WHERE user_id = r.id;
    DELETE FROM public.delivery_tracks    WHERE user_id = r.id;
    DELETE FROM public.email_outbox       WHERE user_id = r.id;
    DELETE FROM public.notifications      WHERE user_id = r.id;
    -- v17.35 — تقييمُ تاجرٍ لمتجره (قبل v16.95) يرفض حارسُه أيَّ تعديل ⇒ يُحذف: لا قيمةَ له أصلاً.
    DELETE FROM public.ratings WHERE user_id = r.id AND store_id = r.id;
    UPDATE public.ratings SET user_name = 'مستخدم محذوف' WHERE user_id = r.id;
    UPDATE public.booking_refunds SET reason = NULL WHERE buyer_id = r.id;
    -- v14.77 — المشاركات: السجلّ يبقى والهويّة تُجهَّل.
    UPDATE public.contest_entries
       SET name = 'مشارك محذوف', phone = '', answers = '{}'::jsonb, social_answers = '{}'::jsonb
     WHERE user_id = r.id;

    -- v14.94 — التوثيق: القرار يبقى أثراً، والهويّة تذهب.
    -- v17.35 — والرقمُ علامةٌ فريدةٌ لا NULL (العمودُ لا يقبله)، ومعه مسارُ الصورة وما أجابه السجل.
    UPDATE public.store_verification_checks
       SET arg = 'محذوف', result = NULL, last_error = NULL,
           status = CASE WHEN status IN ('pending','awaiting') THEN 'skipped' ELSE status END,
           done_at = COALESCE(done_at, now())
     WHERE ver_id IN (SELECT v.id FROM public.store_verifications v WHERE v.store_id = r.id);
    UPDATE public.store_verifications
       SET doc_number = 'محذوف-' || id, legal_name = NULL, claimed_name = NULL, admin_note = NULL,
           doc_path = NULL, registry_state = NULL, cr_national = NULL,
           status = CASE status WHEN 'submitted' THEN 'withdrawn' WHEN 'approved' THEN 'expired' ELSE status END
     WHERE store_id = r.id;
    UPDATE public.verification_dup_attempts SET claimed_name = NULL, admin_note = NULL WHERE store_id = r.id;
    UPDATE public.verification_dup_attempts
       SET doc_number = 'محذوف-' || id, owner_shop = NULL
     WHERE owner_store_id = r.id;
    DELETE FROM public.device_push_tokens WHERE user_id = r.id;
    -- v14.94 — نصوص المحادثات: فجوةٌ قائمة منذ v14.27، تكبر مع رفع حدّ الرسائل.
    DELETE FROM public.booking_messages WHERE sender_id = r.id;

    -- (د) الطلبات تبقى سجلّاً للتاجر، بلا اسم ولا جوال ولا ما يقود لبيته
    UPDATE public.bookings
       SET user_name = NULL, user_phone = NULL, notes = NULL,
           delivery_address = CASE
             WHEN delivery_address IS NULL THEN NULL
             ELSE delivery_address - 'phone' - 'details' - 'label' - 'lat' - 'lng' END
     WHERE user_id = r.id;

    -- ───────────────────────────────────────────────────────────────────
    -- (هـ) v15.79 — قياسٌ سلوكيّ: **يُحذف**. لا قيمةَ قانونيّةَ ولا مالية،
    --      وهو يحمل إحداثيّاتٍ ونصَّ بحثٍ وجهازاً ومُحيلاً وحملةً — كلُّها
    --      مربوطةٌ بالمعرّف، وكانت تبقى ١٨٠ يوماً **بعد** وعدِ المحو.
    DELETE FROM public.analytics_events        WHERE user_id = r.id;
    DELETE FROM public.store_analytics_events  WHERE user_id = r.id;
    DELETE FROM public.site_sessions           WHERE user_id = r.id;
    DELETE FROM public.user_sessions           WHERE user_id = r.id;
    DELETE FROM public.favorites               WHERE user_id = r.id;
    DELETE FROM public.deal_authenticity_votes WHERE user_id = r.id;
    DELETE FROM public.promo_impressions       WHERE user_id = r.id;
    DELETE FROM public.pending_warnings        WHERE user_id = r.id;
    DELETE FROM public.telegram_link_tokens    WHERE user_id = r.id;

    -- (و) v15.79 — أثرٌ إداريٌّ يبقى، ونصُّه الحرُّ وهويّتُه يذهبان. ولا
    --     يُحذف الصفُّ: بلاغٌ أو إنذارٌ لا يُمحى بطلبِ من صدر بحقّه.
    --     🪤 وهذه الخمسةُ **بلا منظّفٍ دوريٍّ إطلاقاً** (صفرُ وظيفةِ كرون
    --        تذكرها) — أي أنّ نصَّها كان يبقى أبداً.
    UPDATE public.complaints
       SET subject = NULL, message = v_gone, admin_note = NULL
     WHERE user_id = r.id;
    UPDATE public.complaint_replies SET body = v_gone            WHERE author_id  = r.id;
    UPDATE public.reports           SET reason = v_gone          WHERE reporter_id = r.id;
    UPDATE public.moderation_flags
       SET offender_name = 'مستخدم محذوف', content = NULL
     WHERE offender_id = r.id;
    UPDATE public.user_warnings
       SET context_message = NULL, context_barcode = NULL
     WHERE user_id = r.id;
    UPDATE public.activity_log      SET user_id = NULL, metadata = NULL WHERE user_id = r.id;
    UPDATE public.admin_impersonation_log
       SET target_email = NULL, ip_address = NULL, user_agent = NULL
     WHERE target_id::text = r.id;

    -- (ز) v15.79 — وللبائع: `store_id` **هو** معرّفُ حسابه. فبياناتُ
    --     الاتّصال شخصيّةٌ وتذهب؛ و`cr_number`/`vat_number` تبقى لأنها
    --     سجلٌّ تجاريٌّ مجمَّدٌ على الفواتير الضريبية أصلاً.
    UPDATE public.store_profiles
       SET email = NULL, phone = NULL, address = NULL,
           bio = NULL, avatar_url = NULL, admin_notes = NULL
     WHERE store_id = r.id;
    UPDATE public.store_branches
       SET is_active = false, phone = NULL, address = NULL,
           map_lat = NULL, map_lng = NULL, google_maps_link = NULL
     WHERE merchant_id = r.id;

    v_n := v_n + 1;
   EXCEPTION WHEN OTHERS THEN
    -- الرمزُ واسمُ العمود ورمزُ الحارس وحدها: نصُّ الخطأ قد يحمل قيمةً من بيانات صاحب الحساب —
    -- إلّا أخطاءَ الصلاحيّة والتعريف (42…): نصُّها اسمُ جدولٍ أو دالّة، وبلاه لا يُعرف ما ينقص.
    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_tbl = TABLE_NAME, v_col = COLUMN_NAME,
                            v_con = CONSTRAINT_NAME, v_hint = PG_EXCEPTION_HINT, v_msg = MESSAGE_TEXT;
    v_state  := concat_ws(' · ', v_state, NULLIF(concat_ws('.', NULLIF(v_tbl, ''), NULLIF(v_col, '')), ''), NULLIF(v_con, ''),
                          CASE WHEN v_hint ~ '^[A-Za-z0-9_]{1,40}$' THEN v_hint END,
                          CASE WHEN v_state LIKE '42%' THEN left(v_msg, 120) END);
    v_failed := v_failed + 1;
    v_why    := COALESCE(v_why, v_state);
    RAISE WARNING 'purge_expired_accounts: تعذّر محوُ حساب (%)', v_state;
   END;
  END LOOP;

  -- قناتان، كلٌّ في معاملةٍ فرعيّة: تعذّرُ الإبلاغ لا يُلغي ما مُحي، وتعذّرُ إحداهما لا يُسكت الأخرى.
  IF v_failed > 0 THEN
   BEGIN
    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    SELECT u.id, '🚨 تعذّر محوُ حسابٍ محذوف', '🚨 A deleted account could not be erased',
           'انتهت مهلةُ التراجع لحساباتٍ محذوفة وتعذّر محوُ بياناتها — عددُها: ' || v_failed || '. السبب: ' || v_why
             || '. بقيّةُ الحسابات مُحيت، وتُعاد المحاولةُ كلَّ ليلة.',
           'Some deleted accounts could not be erased — count: ' || v_failed || '. Cause: ' || v_why
             || '. The other accounts were erased and the job retries every night.',
           'system', jsonb_build_object('audience','admin','kind','purge_failed')
      FROM public.users u
     WHERE u.user_type = 'admin' AND u.deleted_at IS NULL AND COALESCE(u.is_super_admin, false);
   EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'purge_expired_accounts: تعذّر إشعارُ المدير (%)', SQLSTATE;
   END;
   BEGIN
    PERFORM public.taki_alert_dispatch(
      '🚨 تعذّر محوُ حسابٍ محذوف · Account erasure failed',
      'عددُ الحسابات / count: ' || v_failed || E'\n' || 'السبب / cause: ' || v_why, 'crit', 'purge');
   EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'purge_expired_accounts: تعذّر بريدُ التنبيه (%)', SQLSTATE;
   END;
  END IF;
  RETURN v_n;
END
$function$;

-- ═══ ⑥ الصلاحياتُ وقائمةُ القراءة والمهمّة ═══
DO $grants$
DECLARE
  r record; v_n integer := 0;
  c_service constant text[] := ARRAY['merchant_otp_reserve', 'merchant_otp_delivery', 'merchant_otp_open', 'merchant_otp_verify'];
  c_own     constant text[] := ARRAY['taki_guard_merchant_phone', 'taki_prune_merchant_otps'];
  c_inner   constant text[] := ARRAY['sa_mobile', 'auth_id', 'merchant_otp_on', 'merchant_otp_ip', 'merchant_phone_taken', 'merchant_otp_no'];
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS obj, n.nspname, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE (n.nspname = 'taki_internal' AND p.proname = ANY (c_inner)) OR (n.nspname = 'public' AND p.proname = ANY (c_service || c_own))
  LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO postgres', r.obj);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', r.obj);
    IF r.nspname = 'public' AND r.proname = ANY (c_service) THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.obj); END IF;
    v_n := v_n + 1;
  END LOOP;
  IF v_n <> 12 THEN RAISE EXCEPTION '🔴 v17.48: عددُ الدوالّ الجديدة % والمنتظَر 12', v_n; END IF;
END
$grants$;

-- المفتاحُ يقرؤه الزائرُ كبقيّة المفاتيح العامّة: السياسةُ من نصّها الحيّ، بعنصرٍ واحدٍ يُضاف، وبأدوارها كما هي.
DO $policy$
DECLARE v_qual text; v_roles text;
BEGIN
  SELECT policy_qual, policy_roles INTO v_qual, v_roles FROM _v1748 LIMIT 1;
  IF position('''merchant_phone_otp''::text' IN v_qual) > 0 THEN RETURN; END IF;
  v_qual := regexp_replace(v_qual, '(key = ANY \(ARRAY\[)', '\1''merchant_phone_otp''::text, ');
  IF position('''merchant_phone_otp''::text' IN v_qual) = 0 THEN RAISE EXCEPTION '🔴 v17.48: تعذّرت إضافةُ المفتاح إلى سياسة القراءة'; END IF;
  DROP POLICY platform_settings_select ON public.platform_settings;
  EXECUTE format('CREATE POLICY platform_settings_select ON public.platform_settings FOR SELECT TO %s USING (%s)', trim(both '{}' from v_roles), v_qual);
END
$policy$;

DO $cron$
DECLARE n integer := (SELECT count(*) FROM cron.job j WHERE j.command ~ '\mtaki_prune_merchant_otps\M');
BEGIN
  IF n = 0 THEN PERFORM cron.schedule('taki-merchant-otp-prune', '25 2 * * *', 'SELECT public.taki_prune_merchant_otps();'); END IF;
  IF n > 1 THEN RAISE EXCEPTION '🔴 v17.48: مهمّةُ التنظيف مجدولةٌ % مرّات', n; END IF;
END
$cron$;

-- ═══ ⑦ التحقّق — آخرُ كتلةٍ قبل التثبيت، وأيُّ خطأٍ فيها يُلغي كلَّ شيء ═══
DO $verify$
DECLARE
  v_bad text; v_qual text; v_roles text; v_id text; v_new text; v_hint text; c uuid := gen_random_uuid(); v jsonb;
  v_try text := 'لا تاجرَ يُجرَّب عليه';
BEGIN
  SELECT string_agg(k.fn, ' · ') INTO v_bad FROM _v1748 k JOIN pg_proc p ON p.oid = k.proc
   WHERE md5(p.prosrc) <> k.md5_new OR p.prosecdef <> k.prosecdef OR p.proowner <> k.proowner OR p.provolatile <> k.provolatile
      OR p.proconfig IS DISTINCT FROM k.proconfig OR COALESCE(p.proacl::text, '(افتراضي)') <> k.acl;
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.48: لم تُستبدل كما يجب: %', v_bad; END IF;

  -- لا يناديها ولا يقرأ جدولَها إلّا الخادم
  SELECT string_agg(p.proname, ' · ') INTO v_bad FROM pg_proc p
   WHERE p.pronamespace IN ('public'::regnamespace, 'taki_internal'::regnamespace)
     AND p.proname IN ('merchant_otp_reserve', 'merchant_otp_delivery', 'merchant_otp_open', 'merchant_otp_verify', 'taki_guard_merchant_phone', 'taki_prune_merchant_otps',
                       'sa_mobile', 'auth_id', 'merchant_otp_on', 'merchant_otp_ip', 'merchant_phone_taken', 'merchant_otp_no')
     AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE')
          OR has_function_privilege('service_role', p.oid, 'EXECUTE') <> (p.proname ~ '^merchant_otp_(reserve|delivery|open|verify)$'));
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.48: صلاحيّةٌ في غير موضعها: %', v_bad; END IF;
  SELECT string_agg(r || '/' || a, ' · ') INTO v_bad
    FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r, unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) a
   WHERE has_table_privilege(r, 'public.merchant_phone_otps', a);
  IF v_bad IS NOT NULL OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.merchant_phone_otps'))
     OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'merchant_phone_otps') THEN
    RAISE EXCEPTION '🔴 v17.48: جدولُ الرموز مكشوف: %', COALESCE(v_bad, 'سياسةٌ أو حمايةٌ مطفأة');
  END IF;

  SELECT qual, roles::text INTO v_qual, v_roles FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'platform_settings' AND policyname = 'platform_settings_select';
  IF replace(v_qual, '''merchant_phone_otp''::text, ', '') IS DISTINCT FROM (SELECT replace(policy_qual, '''merchant_phone_otp''::text, ', '') FROM _v1748 LIMIT 1)
     OR v_roles IS DISTINCT FROM (SELECT policy_roles FROM _v1748 LIMIT 1) OR position('''merchant_phone_otp''::text' IN v_qual) = 0 THEN
    RAISE EXCEPTION '🔴 v17.48: تغيّر في سياسة القراءة غيرُ المفتاح المضاف';
  END IF;

  IF (SELECT count(*) FROM pg_trigger t WHERE t.tgrelid = to_regclass('public.users') AND NOT t.tgisinternal AND t.tgenabled = 'O'
         AND t.tgfoid = to_regprocedure('public.taki_guard_merchant_phone()')
         AND pg_get_triggerdef(t.oid) ~ CASE t.tgname
               WHEN 'tr_zz_guard_merchant_phone_ins' THEN $re$BEFORE INSERT ON .*CURRENT_USER.*SESSION_USER = 'supabase_auth_admin'.*\('client'\)$$re$
               WHEN 'tr_zz_guard_merchant_phone_upd' THEN $re$BEFORE UPDATE ON .*CURRENT_USER.*new\.phone IS DISTINCT.*new\.user_type IS DISTINCT.*new\.phone_verified_at IS DISTINCT.*\('client'\)$$re$
               WHEN 'tr_zz_phone_verified_follows'   THEN $re$BEFORE UPDATE ON .*CURRENT_USER <> ALL.*\('server'\)$$re$
               ELSE '^$' END) <> 3 THEN
    RAISE EXCEPTION '🔴 v17.48: حارسُ الجوّال ناقص';
  END IF;

  IF (SELECT count(*) FROM pg_attribute WHERE attrelid = to_regclass('public.users') AND attname IN ('terms_accepted_at', 'ip_address') AND attgenerated = 's') <> 2
     OR EXISTS (SELECT 1 FROM public.users u WHERE u.terms_accepted_at IS DISTINCT FROM (CASE WHEN u.user_type <> 'buyer' THEN u.consent_terms_at END)
                                                OR u.ip_address IS DISTINCT FROM (CASE WHEN u.user_type <> 'buyer' THEN u.consent_ip END)) THEN
    RAISE EXCEPTION '🔴 v17.48: عمودا الموافقة لا يطابقان سجلَّها';
  END IF;

  -- غريبٌ يعرف الرقمَ يُخطئ حتى يُغلق عليه، وصاحبُ الطلب بمحاولاته الخمس. ثمّ يتراجع كلُّ شيء.
  BEGIN
    INSERT INTO public.merchant_phone_otps (id, phone, purpose, code_hash, expires_at, created_at, ip_hash, delivery)
    VALUES (c, '966500000000', 'register', repeat('a', 64), clock_timestamp() + interval '5 minutes', clock_timestamp() + interval '1 second',
            taki_internal.merchant_otp_ip(repeat('b', 64)), 'sent');
    FOR n IN 1..6 LOOP v := public.merchant_otp_verify(c, repeat('c', 64), repeat('d', 64), NULL, true); END LOOP;
    IF v ->> 'code' IS DISTINCT FROM 'TOO_MANY_ATTEMPTS' OR NOT EXISTS (SELECT 1 FROM public.merchant_phone_otps o WHERE o.id = c AND o.strays = 5 AND o.attempts = 0) THEN
      RAISE EXCEPTION '🔴 v17.48: محاولاتُ الغريب: %', v;
    END IF;
    v := public.merchant_otp_verify(c, repeat('c', 64), repeat('b', 64), NULL, true);
    IF v IS DISTINCT FROM '{"ok": false, "code": "WRONG_CODE", "attempts_left": 4}'::jsonb THEN RAISE EXCEPTION '🔴 v17.48: محاولاتُ صاحب الطلب: %', v; END IF;
    v := public.merchant_otp_verify(c, repeat('a', 64), repeat('b', 64), NULL, true);
    IF v IS DISTINCT FROM '{"ok": true, "verified": true}'::jsonb THEN RAISE EXCEPTION '🔴 v17.48: صاحبُ الطلب لم يُقبل رمزُه: %', v; END IF;
    RAISE EXCEPTION USING ERRCODE = 'T1748', MESSAGE = 'تراجع';
  EXCEPTION WHEN SQLSTATE 'T1748' THEN NULL;
  END;

  -- رحلةٌ كاملةٌ على تاجرٍ حقيقيّ برقمٍ لا يملكه أحد: تُرفض بلا رمز، وتُحفظ به، ثمّ يتراجع كلُّ شيء.
  SELECT u.id INTO v_id FROM public.users u JOIN auth.users a ON a.id = taki_internal.auth_id(u.id)
   WHERE u.user_type = 'seller' AND u.deleted_at IS NULL AND NOT COALESCE(u.is_suspended, false) AND NULLIF(u.phone, '') IS NOT NULL ORDER BY u.created_at LIMIT 1;
  SELECT x.n INTO v_new FROM (SELECT '9665' || lpad(floor(random() * 100000000)::int::text, 8, '0') AS n FROM generate_series(1, 50)) x
   WHERE NOT taki_internal.merchant_phone_taken(x.n, NULL) LIMIT 1;
  IF v_id IS NOT NULL THEN
    BEGIN
      INSERT INTO public.platform_settings (key, value) VALUES ('merchant_phone_otp', '{"enabled": true}')
      ON CONFLICT (key) DO UPDATE SET value = excluded.value;
      PERFORM set_config('request.jwt.claims', json_build_object('sub', v_id, 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', v_id, true);
      SET LOCAL ROLE authenticated;
      IF NOT EXISTS (SELECT 1 FROM public.platform_settings s WHERE s.key = 'merchant_phone_otp') THEN RAISE EXCEPTION '🔴 v17.48: المفتاحُ لا يُقرأ من المتصفّح'; END IF;
      v_hint := 'لم يُرفض';
      BEGIN
        UPDATE public.users SET phone = '0' || substr(v_new, 4) WHERE id = v_id;
      EXCEPTION WHEN raise_exception THEN GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
      END;
      RESET ROLE;
      IF v_hint <> 'P0043' THEN RAISE EXCEPTION '🔴 v17.48: رقمٌ بلا تحقّق: %', v_hint; END IF;

      v := public.merchant_otp_reserve(c, 'change_phone', v_new, repeat('a', 64), repeat('b', 64), v_id);
      IF v ->> 'code' = 'BUSY' THEN
        v_try := 'رُفض الرقمُ بلا رمز. ولم يُجرَّب الرمزُ: سقفُ الساعة ممتلئٌ الآن';
      ELSE
        IF v ->> 'ok' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION '🔴 v17.48: لم يُؤذن بالإرسال (%)', v; END IF;
        -- ومحاولاتُ صاحب الحساب واحدةٌ من أيّ جهاز.
        v := public.merchant_otp_verify(c, repeat('c', 64), repeat('d', 64), v_id) || jsonb_build_object('next', public.merchant_otp_verify(c, repeat('c', 64), repeat('b', 64), v_id) -> 'attempts_left');
        IF v IS DISTINCT FROM '{"ok": false, "code": "WRONG_CODE", "attempts_left": 4, "next": 3}'::jsonb THEN RAISE EXCEPTION '🔴 v17.48: رمزٌ خطأ: %', v; END IF;
        v := public.merchant_otp_verify(c, repeat('a', 64), repeat('b', 64), v_id);
        IF v ->> 'verified' IS DISTINCT FROM 'true' OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_id AND u.phone = '0' || substr(v_new, 4) AND u.phone_verified_at IS NOT NULL)
           OR NOT EXISTS (SELECT 1 FROM auth.users a WHERE a.id = taki_internal.auth_id(v_id) AND a.raw_user_meta_data ->> 'phone' = '0' || substr(v_new, 4)) THEN
          RAISE EXCEPTION '🔴 v17.48: لم يُحفظ الرقمُ بعد الرمز (%)', v;
        END IF;
        v_try := 'رُفض الرقمُ بلا رمز، وحُفظ به، ثمّ تراجع كلُّ شيء';
      END IF;
      RAISE EXCEPTION USING ERRCODE = 'T1748', MESSAGE = 'تراجع';
    EXCEPTION WHEN SQLSTATE 'T1748' THEN NULL;
    END;
    IF EXISTS (SELECT 1 FROM public.users u WHERE u.phone = '0' || substr(v_new, 4)) OR EXISTS (SELECT 1 FROM public.merchant_phone_otps o WHERE o.id = c)
       OR (SELECT s.value FROM public.platform_settings s WHERE s.key = 'merchant_phone_otp') IS DISTINCT FROM (SELECT setting FROM _v1748 LIMIT 1) THEN
      RAISE EXCEPTION '🔴 v17.48: بقي من التجربة أثر';
    END IF;
  END IF;
  PERFORM set_config('taki.v1748_try', v_try, true);
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'التحقّقُ من جوّال التاجر', CASE WHEN taki_internal.merchant_otp_on() THEN 'يعمل' ELSE 'مطفأ — يُشغّله أمرُ المفتاح بعد رسالةٍ حقيقيّة' END),
  (2, 'متاجرُ لها وقتُ موافقةٍ وعنوان', (SELECT count(*) FILTER (WHERE terms_accepted_at IS NOT NULL) || ' · ' || count(*) FILTER (WHERE ip_address IS NOT NULL) || ' من ' || count(*)
                                          FROM public.users WHERE user_type <> 'buyer' AND deleted_at IS NULL)),
  (3, 'دوالُّ استُبدلت', (SELECT count(*)::text FROM _v1748)),
  (4, 'تنظيفُ الرموز القديمة', (SELECT string_agg(j.schedule || CASE WHEN j.active THEN '' ELSE ' (موقوفة)' END, ' · ') FROM cron.job j WHERE j.command ~ '\mtaki_prune_merchant_otps\M')),
  (5, 'رحلةٌ كاملةٌ على هذا الخادم', current_setting('taki.v1748_try', true))
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
