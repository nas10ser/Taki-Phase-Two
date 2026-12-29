\set ON_ERROR_STOP on
-- ══════════════════════════════════════════════════════════════════════════════
-- v17.51 — محوُ الحساب المحذوف يصل ملفّاتِه ومفاتيحَه وما تفرّق من بياناته
-- ══════════════════════════════════════════════════════════════════════════════
-- `purge_expired_accounts` تمحو بعد مهلة التراجع اسمَ صاحب الحساب وجوّالَه وعناوينَه. وهذه تُكمل ما لم تكن تصله:
--
-- ① الملفّات: صورتُه، ووثائقُ توثيقه، ومرفقاتُ شكاواه ومحادثاته، وصورُ عروضٍ لم يحجزها أحد. تمحوها دالّةُ الحافة
--    `account-files` من خدمة التخزين: حذفُ صفّ الملفّ من القاعدة يُبقيه على القرص، ولذلك تمنعه الخدمة (`protect_objects_delete`).
-- ② مفاتيحُ بوّابته ورموزُ ربط متجره: من جداولها ومن الخزنة، بأيّ طريقٍ حُذف صفُّها.
-- ③ نصوصُ متجره وأرقامُه الرسميّة، وفروعُه ومناطقُ توصيله، ومواقعُ عروضه، واسمُه وجوّالُه في سحوبات الإدارة ومسابقاتها.
-- ④ إشعاراتٌ عند غيره تذكره باسمه أو بنصّ رسالته، وبريدُه وعنوانُ جهازه في سجلّ الدخول.
-- ⑤ التحقّقُ بخطوتين، وهويّةُ الدخول من خارج تاكي: وإلّا فتحت له الحسابَ الممحوَّ لا حساباً جديداً.
--
-- ويبقى: ما حجزه غيرُه (دفترُ المشتري)، والفواتيرُ والدفعات (دفاترُ يُلزم بها النظام). وفاتورةُ اشتراكه عند تاكي كانت تُقرأ من صفوفه
-- الحيّة فتخلو من اسم المشتري بعد المحو ⇒ تُحفظ لها نسخةٌ في `taki_internal.invoice_customers`.
--
-- 🪤 بمشغّلٍ على `users.is_anonymized` لا بتعديل `purge_expired_accounts`: v17.48 تُبدّل نصَّها ببصمته، وأيُّ الهجرتين سبق فلا
--    توقفه الأخرى. والخطأُ هنا يُسقط محوَ ذلك الحساب وحده، ويُبلَّغ به المديرُ كما كان.
-- 🪤 كلُّ نصٍّ ورقمٍ يكتبه صاحبُ الحساب قد يُراد به غيرُه:
--    • رابطُ الصورة: من وضع في عرضه رابطَ صورة غيره ثمّ حذف حسابَه لا تُحذف به. ومجلّدُه باسم معرّفه له وحده، وما خارجه لا يُحذف
--      إلّا إن لم يذكره صفٌّ باقٍ. ونصٌّ يذكر ملايينَ الملفّات لا يُحفظ منه إلّا ما هو موجود.
--    • رقمُ العرض والتقييم والشكوى والطلب: يختاره كاتبُه، فيُقارَن كلُّ رقمٍ بمفتاح نوعه. ومعرّفُ الحساب وحده تُعطيه خدمةُ الدخول.
-- 🪤 ما لا مفتاحَ إليه (④ وروابطُ الصور عند غيره) يقرأ الجداولَ كلَّها ⇒ مرّةً في الليلة للجميع لا مرّةً لكلّ حساب.
-- 🪤 وقائمةُ الملفّات تُحسب مرّةً واحدةً في الليلة وتُكتب (`erased_files`)، ودالّةُ الحافة تأخذ منها بالدور: مئةٌ لكلّ حسابٍ ثمّ مئةٌ أخرى.
--    فحسابٌ له مئاتُ ألوف الملفّات، أو عروضٌ نصُّها ضخم، لا يؤخّر وثيقةَ هويّةِ غيره.
-- ══════════════════════════════════════════════════════════════════════════════

-- ⓪ حارسُ المختبر — هجرةُ إنتاج
DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
  END IF;
  IF to_regnamespace('taki_internal') IS NULL THEN RAISE EXCEPTION '🔴 v17.51: هجرتا v17.45 تُشغَّلان قبلها.'; END IF;
  IF to_regclass('storage.objects') IS NULL THEN RAISE EXCEPTION '🔴 v17.51: لا مستودعَ ملفّاتٍ في هذه القاعدة.'; END IF;
END
$guard$;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL client_min_messages = warning;

-- ═══ ① حساباتٌ مُحيت وبقي منها ما لا يُمحى في لحظتها ═══
CREATE TABLE IF NOT EXISTS taki_internal.erased_accounts (
  user_id   text        PRIMARY KEY,
  files     text[]      NOT NULL DEFAULT '{}',
  refs      text[]      NOT NULL DEFAULT '{}',
  erased_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE  taki_internal.erased_accounts       IS 'حساباتٌ مُحيت وتنتظر كنسةَ الليلة: ذكرُها عند غيرها، وحصرُ ملفّاتها في `erased_files`. ثمّ يُحذف الصفّ.';
COMMENT ON COLUMN taki_internal.erased_accounts.files IS 'ملفّاتٌ له في المستودع `deals` خارج مجلّده: ما رفعه من البوت، وما رُفع قبل أن يكون لكلّ حسابٍ مجلّد.';
COMMENT ON COLUMN taki_internal.erased_accounts.refs  IS 'معرّفُه وأرقامُ طلباته وعروضه وتقييماته وشكاواه، كلٌّ بنوعه: بها تُعرف إشعاراتُ غيره التي تذكره.';
ALTER TABLE taki_internal.erased_accounts ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS taki_internal.erased_files (
  bucket    text        NOT NULL,
  name      text        NOT NULL,
  user_id   text        NOT NULL,
  turn      integer     NOT NULL,
  queued_at timestamptz NOT NULL DEFAULT now(),
  asked_at  timestamptz,
  PRIMARY KEY (bucket, name)
);
CREATE INDEX IF NOT EXISTS erased_files_order ON taki_internal.erased_files (asked_at NULLS FIRST, turn, user_id);
COMMENT ON TABLE  taki_internal.erased_files          IS 'ملفّاتُ حساباتٍ مُحيت، تمحوها دالّةُ الحافة `account-files`. يُحذف الصفُّ حين لا يبقى الملفُّ في المستودع.';
COMMENT ON COLUMN taki_internal.erased_files.turn     IS 'المئةُ التي هو فيها من ملفّات صاحبه: الأولى لكلّ الحسابات قبل الثانية لأيٍّ منها.';
COMMENT ON COLUMN taki_internal.erased_files.asked_at IS 'متى أُعطي لدالّة الحافة. وما لم يُمحَ بعدها يُعطى لها ثانيةً بعد غيره.';
ALTER TABLE taki_internal.erased_files ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS taki_internal.invoice_customers (
  user_id text        PRIMARY KEY,
  details jsonb       NOT NULL,
  kept_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE taki_internal.invoice_customers IS 'المشتري في فواتير تاكي لحسابٍ مُحي: اسمُه وعنوانُه ورقمُه الضريبيُّ وسجلُّه كما كانت. يُلزم نظامُ الضريبة بحفظ الفاتورة كما صدرت، وتقرؤه `invoice_customer_details` وحدها.';
ALTER TABLE taki_internal.invoice_customers ENABLE ROW LEVEL SECURITY;

-- ما رفعه حسابٌ بنفسه: مرّةً لكلّ حسابٍ يُمحى، فلا يُقرأ لها المستودعُ كلُّه.
CREATE INDEX IF NOT EXISTS taki_objects_owner ON storage.objects (owner, bucket_id, created_at);

-- جوالُ المشارك يُفرَّغ عند المحو، والقيدُ كان يقبل فارغاً واحداً في كلّ مسابقة ⇒ ثاني من يُمحى من مشاركيها يسقط محوُه كلُّه. التفرّدُ للجوال المكتوب وحده.
ALTER TABLE public.contest_entries DROP CONSTRAINT IF EXISTS contest_entries_contest_id_phone_key;
CREATE UNIQUE INDEX IF NOT EXISTS contest_entries_phone_once ON public.contest_entries (contest_id, phone) WHERE phone <> '';
-- ومشاركةُ البوت كانت تُكتب بلا معرّف صاحبها: تُنسب إليه بجوّاله (التفرّدُ في `users.phone`)، ومن هنا يكتبها البوتُ بمعرّفه (⑥).
CREATE INDEX IF NOT EXISTS contest_entries_unowned_phone ON public.contest_entries (phone) WHERE user_id IS NULL;
UPDATE public.contest_entries e SET user_id = u.id FROM public.users u
 WHERE e.user_id IS NULL AND e.phone <> '' AND u.phone = e.phone
   AND NOT EXISTS (SELECT 1 FROM public.contest_entries o WHERE o.contest_id = e.contest_id AND o.user_id = u.id);

-- ═══ ② أسماءُ الملفّات ═══
-- ما في النصّ من ملفّات المستودع العامّ `deals`، بأيّ رابطٍ وصلت: الأصلُ، والمصغّرةُ، ومن شبكة التوزيع.
CREATE OR REPLACE FUNCTION taki_internal.deal_files_in(p_text text)
RETURNS SETOF text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT DISTINCT q.f
    FROM (SELECT substring(t.part FROM '^[A-Za-z0-9_./-]+\.[A-Za-z0-9]{2,5}') AS f
            FROM string_to_table(p_text, '/public/deals/') WITH ORDINALITY t(part, n) WHERE t.n > 1) q
   WHERE q.f IS NOT NULL
$fn$;

-- الأصلُ والمصغّرةُ وصورةُ الصدارة (`_t` · `_h`) ملفّاتٌ باسمٍ واحد.
CREATE OR REPLACE FUNCTION taki_internal.deal_file_stem(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT regexp_replace(p_name, '(_[th])?\.[A-Za-z0-9]{2,5}$', '')
$fn$;

-- ملفّاتُ حسابٍ ممحوٍّ التي لا يشير إليها شيءٌ باقٍ.
CREATE OR REPLACE FUNCTION taki_internal.erased_account_files(p_user text, p_files text[])
RETURNS TABLE (bucket text, name text)
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $fn$
  -- مجلّدُه باسم معرّفه: ما بين «المعرّف/» و«المعرّف0» في ترتيب البايتات.
  WITH mine AS MATERIALIZED (
    SELECT o.bucket_id, o.name, taki_internal.deal_file_stem(o.name) AS stem FROM storage.objects o
     WHERE p_user ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
       AND o.bucket_id IN ('deals', 'verifications', 'complaints')
       AND o.name COLLATE "C" >= p_user || '/' AND o.name COLLATE "C" < p_user || '0'
  ), kept AS MATERIALIZED (
    -- عروضٌ له بقيت لأن غيرَه حجزها، وما علّقته الإدارةُ من صوره. ولا يُحفظ ممّا تذكره إلّا ما هو موجود.
    SELECT DISTINCT m.stem
      FROM (SELECT left(concat(d.images, d.variants, d.options), 200000) FROM public.deals d WHERE d.store_id = p_user
            UNION ALL SELECT b.image_url    FROM public.banners b
            UNION ALL SELECT s.image_url    FROM public.sponsorships s
            UNION ALL SELECT c.image_url    FROM public.promotional_campaigns c
            UNION ALL SELECT c.banner_image FROM public.contests c) t(x)
     CROSS JOIN LATERAL taki_internal.deal_files_in(t.x) f
      JOIN mine m ON m.bucket_id = 'deals' AND m.stem = taki_internal.deal_file_stem(f)
     WHERE EXISTS (SELECT 1 FROM mine WHERE mine.bucket_id = 'deals')
  )
  SELECT m.bucket_id, m.name FROM mine m WHERE m.bucket_id <> 'deals' OR NOT EXISTS (SELECT 1 FROM kept k WHERE k.stem = m.stem)
  UNION ALL
  -- وما كان له خارجه: نقّته الليليّةُ ممّا يذكره غيرُه.
  SELECT DISTINCT 'deals', o.name
    FROM unnest(p_files) n, unnest(ARRAY['', '.jpg', '.jpeg', '.png', '.webp', '.gif', '_t.jpg', '_h.jpg']) e, storage.objects o
   WHERE o.bucket_id = 'deals' AND o.name = CASE e WHEN '' THEN n ELSE taki_internal.deal_file_stem(n) || e END
  UNION ALL
  -- مرفقاتُ محادثاته: رسائلُه حُذفت، ومرفقُ الطرف الآخر باقٍ برسالته. ومرفقٌ رُفع الآن قد تلحقه رسالتُه.
  SELECT o.bucket_id, o.name
    FROM public.bookings b JOIN storage.objects o
      ON o.bucket_id = 'chat' AND o.name COLLATE "C" >= b.barcode || '/' AND o.name COLLATE "C" < b.barcode || '0'
   WHERE (b.user_id = p_user OR b.store_id = p_user) AND o.created_at < now() - interval '1 day'
     AND NOT EXISTS (SELECT 1 FROM public.booking_messages m WHERE m.barcode = b.barcode AND m.attachment_path = o.name)
$fn$;

-- ═══ ③ السرُّ يذهب مع صفّه ═══
-- كلُّ طريقٍ يحذف الصفّ: زرُّ حذف الربط، ومحوُ الحساب، وحذفٌ يتبع حذفَ المستخدم. وكان الزرُّ يترك رمزَ الدخول إلى متجره في الخزنة.
CREATE OR REPLACE FUNCTION public.taki_forget_secrets()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
BEGIN
  IF TG_TABLE_NAME = 'merchant_gateways' THEN
    DELETE FROM vault.secrets v WHERE v.id IN (OLD.secret_key_id, OLD.webhook_secret_id) OR v.name IN ('mg_' || OLD.merchant_id || '_sk', 'mg_' || OLD.merchant_id || '_whs');
  ELSE
    DELETE FROM vault.secrets v WHERE v.name = 'stock_tok:' || OLD.id::text;
  END IF;
  RETURN NULL;
END
$fn$;
CREATE OR REPLACE TRIGGER tr_zz_forget_secrets AFTER DELETE ON public.merchant_gateways  FOR EACH ROW EXECUTE FUNCTION public.taki_forget_secrets();
CREATE OR REPLACE TRIGGER tr_zz_forget_secrets AFTER DELETE ON public.stock_integrations FOR EACH ROW EXECUTE FUNCTION public.taki_forget_secrets();

-- ═══ ④ ما تفرّق من بياناته ═══
-- `p_was` صفُّه قبل المحو. و`p_gone`: صفُّه يُحذف كلُّه الآن، وتتبعه صفوفُه.
CREATE OR REPLACE FUNCTION taki_internal.erase_account_rest(p_user text, p_was jsonb DEFAULT NULL, p_gone boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE
  c_uuid  constant text := '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  v_files text[];
  v_table text;
BEGIN
  -- قبل كلّ شيء: ما يدلّ على ملفّاته، وعلى ما يذكره عند غيره.
  -- 🪤 `owner` من رفع الملفَّ لا من هو له: أداةُ ضغط الصور تكتب المديرَ مالكاً لصور المتاجر ⇒ مجلّدُ غيره لا يُمسّ.
  SELECT array_agg(DISTINCT u.f) INTO v_files
    FROM (SELECT o.name FROM storage.objects o
           WHERE o.bucket_id = 'deals' AND o.owner = CASE WHEN p_user ~ c_uuid THEN p_user::uuid END AND split_part(o.name, '/', 1) !~ c_uuid
          UNION ALL
          SELECT o.name
            FROM (SELECT DISTINCT taki_internal.deal_files_in(t.x) AS f
                    FROM (SELECT p_was ->> 'avatar_url'
                          UNION ALL SELECT p.avatar_url FROM public.store_profiles p WHERE p.store_id = p_user
                          UNION ALL SELECT left(concat(d.images, d.variants, d.options), 50000) FROM public.deals d WHERE d.store_id = p_user) t(x)) m
            JOIN storage.objects o ON o.bucket_id = 'deals' AND o.name = m.f
           WHERE split_part(m.f, '/', 1) !~ c_uuid) u(f);
  INSERT INTO taki_internal.erased_accounts AS a (user_id, files, refs)
  VALUES (p_user, COALESCE(v_files, '{}'), ARRAY(
    SELECT 'user:' || p_user
    UNION SELECT 'order:'     || b.barcode FROM public.bookings b            WHERE b.user_id = p_user OR b.store_id = p_user
    UNION SELECT 'deal:'      || d.id      FROM public.deals d               WHERE d.store_id = p_user
    UNION SELECT 'rating:'    || r.id      FROM public.ratings r             WHERE r.user_id = p_user OR r.store_id = p_user
    UNION SELECT 'complaint:' || c.id      FROM public.complaints c          WHERE c.user_id = p_user OR c.target_id = p_user
    UNION SELECT 'name:'      || q.id      FROM public.store_name_requests q WHERE q.store_id = p_user
    UNION SELECT 'verify:'    || v.id      FROM public.store_verifications v WHERE v.store_id = p_user))
  ON CONFLICT (user_id) DO UPDATE SET files = ARRAY(SELECT DISTINCT unnest(a.files || excluded.files)),
                                      refs  = ARRAY(SELECT DISTINCT unnest(a.refs  || excluded.refs));

  -- فاتورةُ اشتراكه عند تاكي تبقى كما صدرت.
  INSERT INTO taki_internal.invoice_customers (user_id, details)
  SELECT u.id, jsonb_build_object('name', COALESCE(NULLIF(p_was ->> 'shop', ''), NULLIF(p_was ->> 'name', ''), u.name),
                                  'vat', NULLIF(p.vat_number, ''), 'cr', NULLIF(p.cr_number, ''),
                                  'address', COALESCE(NULLIF(p.address, ''), NULLIF(p_was ->> 'address', '')))
    FROM public.users u LEFT JOIN public.store_profiles p ON p.store_id = u.id
   WHERE u.id = p_user AND EXISTS (SELECT 1 FROM public.subscription_payments y WHERE y.merchant_id = p_user AND y.invoice_no IS NOT NULL)
  ON CONFLICT (user_id) DO NOTHING;

  -- صفٌّ يُحذف الآن لا يُكتب فيه.
  UPDATE public.users SET working_hours = NULL, blocked_merchants = NULL
   WHERE NOT p_gone AND id = p_user AND (working_hours IS NOT NULL OR blocked_merchants IS NOT NULL);

  -- عرضٌ لم يحجزه أحدٌ ولم يقيّمه ولم يُتعاقد عليه لا يبقى. وما بقي يبقى موقوفاً بلا مكان.
  DELETE FROM public.deals d
   WHERE d.store_id = p_user
     AND NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.deal_id = d.id)
     AND NOT EXISTS (SELECT 1 FROM public.ratings r WHERE r.deal_id = d.id)
     AND NOT EXISTS (SELECT 1 FROM public.sponsorships s WHERE s.deal_id = d.id);
  UPDATE public.deals SET status = 'paused' WHERE store_id = p_user AND status = 'active';
  UPDATE public.deals
     SET locations = NULL, custom_location_name = NULL, google_maps_link = NULL, map_lat = NULL, map_lng = NULL
   WHERE store_id = p_user;

  DELETE FROM public.merchant_gateways   WHERE merchant_id = p_user;
  DELETE FROM public.stock_events        WHERE store_id = p_user;
  DELETE FROM public.stock_refresh_queue WHERE store_id = p_user;
  DELETE FROM public.stock_links         WHERE store_id = p_user;
  DELETE FROM public.stock_integrations  WHERE store_id = p_user;

  -- المتجر. وصفٌّ يُحذف صاحبُه كلُّه (`p_gone`) يذهب معه: لا يُكتب فيه، فحرّاسُه لا تعرف خدمةَ الدخول التي تحذفه.
  DELETE FROM public.store_name_requests  WHERE store_id = p_user;
  DELETE FROM public.store_delivery_zones WHERE store_id = p_user;
  UPDATE public.store_profiles
     SET vat_number = NULL, cr_number = NULL, vat_status = NULL, delivery_note = NULL,
         refund_policy = NULL, store_terms = NULL, delivery_block_reason = NULL
   WHERE NOT p_gone AND store_id = p_user;
  -- يُغلق الفرعُ مع تسميته: حارسُ تكرار الاسم يسأل الفروعَ المفتوحة وحدَها، وقد يكون أحدُها مسمًّى هكذا من قبل.
  UPDATE public.store_branches b SET is_active = false, name_ar = 'فرع محذوف ' || n.i, name_en = 'Deleted branch ' || n.i
    FROM (SELECT x.id, row_number() OVER (ORDER BY x.id) AS i FROM public.store_branches x WHERE x.merchant_id = p_user) n WHERE NOT p_gone AND n.id = b.id;
  UPDATE public.payment_attempts        SET gateway_response = NULL, error_message = NULL WHERE merchant_id = p_user;
  UPDATE public.store_iap_subscriptions SET raw = '{}'::jsonb                             WHERE store_id    = p_user;

  -- ما كتبه أو كُتب عنه
  UPDATE public.complaints       SET attachments = '{}'                         WHERE user_id     = p_user AND attachments <> '{}';
  UPDATE public.reports          SET admin_note = NULL                          WHERE reporter_id = p_user AND admin_note IS NOT NULL;
  UPDATE public.moderation_flags SET matched = NULL                             WHERE offender_id = p_user AND matched IS NOT NULL;
  UPDATE public.bookings         SET merchant_note = NULL, refund_reason = NULL WHERE user_id     = p_user AND (merchant_note IS NOT NULL OR refund_reason IS NOT NULL);
  UPDATE public.booking_refunds  SET merchant_note = NULL                       WHERE buyer_id    = p_user AND merchant_note IS NOT NULL;
  UPDATE public.user_warnings    SET reason = 'حُذف النصّ مع الحساب · Text removed with the account' WHERE user_id = p_user;
  UPDATE public.contest_entries  SET name = 'مشارك محذوف', phone = '', answers = '{}', social_answers = '{}'
   WHERE user_id = p_user OR (user_id IS NULL AND phone = NULLIF(p_was ->> 'phone', ''));
  UPDATE public.admin_draws d
     SET winners = (SELECT jsonb_agg(CASE WHEN e ->> 'id' = p_user THEN jsonb_build_object('id', p_user, 'name', 'مشارك محذوف', 'phone', NULL, 'shop', NULL) ELSE e END ORDER BY n)
                      FROM jsonb_array_elements(d.winners) WITH ORDINALITY x(e, n))
   WHERE d.winners @> jsonb_build_array(jsonb_build_object('id', p_user));

  -- صفٌّ يُحذف كلُّه لا يمرّ بالمحو الليليّ: ما لا مفتاحَ له إلى الحساب، أو مفتاحُه يُفرَّغ عند الحذف، يُمحى هنا كما يمحوه هو.
  IF p_gone THEN
    DELETE FROM public.email_outbox           WHERE user_id = p_user;
    DELETE FROM public.pending_warnings       WHERE user_id = p_user;
    DELETE FROM public.telegram_link_tokens   WHERE user_id = p_user;
    DELETE FROM public.analytics_events       WHERE user_id = p_user;
    DELETE FROM public.store_analytics_events WHERE user_id = p_user;
    DELETE FROM public.site_sessions          WHERE user_id = p_user;
    UPDATE public.complaints        SET subject = NULL, message = 'حُذف النصّ مع الحساب · Text removed with the account', admin_note = NULL WHERE user_id = p_user;
    UPDATE public.complaint_replies SET body = 'حُذف النصّ مع الحساب · Text removed with the account'   WHERE author_id = p_user;
    UPDATE public.reports           SET reason = 'حُذف النصّ مع الحساب · Text removed with the account' WHERE reporter_id = p_user;
    UPDATE public.moderation_flags  SET offender_name = 'مستخدم محذوف', content = NULL                  WHERE offender_id = p_user;
    UPDATE public.user_warnings     SET context_message = NULL, context_barcode = NULL                  WHERE user_id = p_user;
    UPDATE public.activity_log      SET metadata = NULL                                                 WHERE user_id = p_user;
    UPDATE public.admin_impersonation_log   SET target_email = NULL, ip_address = NULL, user_agent = NULL WHERE target_id::text = p_user;
    UPDATE public.verification_dup_attempts SET doc_number = 'محذوف-' || id, owner_shop = NULL          WHERE owner_store_id = p_user;
  END IF;

  -- الدخول: خدمةُ الدخول تُضيف جداولَ بين نسخةٍ وأخرى ⇒ يُسأل عن كلّ جدولٍ قبل لمسه.
  FOREACH v_table IN ARRAY ARRAY['mfa_factors', 'mfa_recovery_code_sets', 'webauthn_credentials', 'webauthn_challenges', 'flow_state', 'oauth_consents', 'oauth_authorizations'] LOOP
    IF to_regclass('auth.' || v_table) IS NOT NULL THEN
      EXECUTE format('DELETE FROM auth.%I WHERE user_id::text = $1', v_table) USING p_user;
    END IF;
  END LOOP;
  DELETE FROM auth.identities WHERE user_id::text = p_user AND provider <> 'email';
END
$fn$;

CREATE OR REPLACE FUNCTION public.taki_erase_account_rest()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
BEGIN
  PERFORM taki_internal.erase_account_rest(OLD.id, to_jsonb(OLD), TG_OP = 'DELETE');
  RETURN OLD;
END
$fn$;

CREATE OR REPLACE TRIGGER tr_zz_erase_account_rest AFTER UPDATE OF is_anonymized ON public.users
  FOR EACH ROW WHEN (COALESCE(NEW.is_anonymized, false) AND NOT COALESCE(OLD.is_anonymized, false))
  EXECUTE FUNCTION public.taki_erase_account_rest();
-- صفٌّ يُحذف كلُّه (تسجيلٌ لم يكتمل، أو حذفٌ من لوحة القاعدة لمن لا طلبَ له): قبل أن تذهب معه الصفوفُ التي تدلّ على ملفّاته.
CREATE OR REPLACE TRIGGER tr_zz_erase_deleted_account BEFORE DELETE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.taki_erase_account_rest();

-- ═══ ⑤ فاتورةُ الاشتراك لحسابٍ مُحي: كما صدرت ═══
DO $invoice$
DECLARE v_now text := (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = 'public.invoice_customer_details(text)'::regprocedure);
BEGIN
  IF v_now NOT IN ('b9e3702202b86e0df8b1fd3ed1c917cc', '8ec8e7f5ecc2aac9d759bd181dde5d81') THEN
    RAISE EXCEPTION '🔴 v17.51: نصُّ `invoice_customer_details` على الخادم غيرُ المنتظَر (%)', v_now;
  END IF;
END
$invoice$;
CREATE OR REPLACE FUNCTION public.invoice_customer_details(p_merchant_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
declare v_me text := auth.uid()::text; v_out jsonb;
begin
  if v_me is null then return null; end if;
  -- v15.80 ⑦ — ومنادي الأدمن هو `src/pages/admin/AdminTax.tsx:84` لأيّ تاجر،
  --   و`tab_launch` هو ما يفتح «الزكاة والضريبة» بنصّ الكتالوج.
  if v_me <> p_merchant_id and not public.taki_admin_finance() then return null; end if;

  -- v17.51 — حسابٌ مُحي: من النسخة المحفوظة لفاتورته، لا من صفوفٍ أُفرغت.
  select c.details into v_out from taki_internal.invoice_customers c where c.user_id = p_merchant_id;
  if found then return v_out; end if;

  select jsonb_build_object(
    'name',    coalesce(nullif(u.shop,''), u.name),
    'vat',     nullif(sp.vat_number,''),
    'cr',      nullif(sp.cr_number,''),
    'address', coalesce(nullif(sp.address,''), nullif(u.address,'')),
    'email',   coalesce(nullif(sp.email,''), nullif(u.email,'')),
    'phone',   coalesce(nullif(sp.phone,''), nullif(u.contact_phone,''), nullif(u.phone,''))
  ) into v_out
  from users u left join store_profiles sp on sp.store_id = u.id
  where u.id = p_merchant_id;

  return v_out;
end
$fn$;

-- ═══ ⑥ إشعاراتٌ تسمّي صاحبَ حسابٍ ولا تحمل معرّفَه ═══
-- يُضاف إليها `aboutId`، فتعرفها الكنسةُ بعد محوه. وكاشفُ الإلغاءات المتكرّرة يعرف تحذيراتِه السابقةَ بنصّها، والمحوُ يبدّل النصّ ⇒ لا ينظر في
-- حسابٍ محذوف. يُبدَّل الموضعُ وحده من النصّ الحيّ، وموضعٌ لم يُعثر عليه يوقف الهجرة.
-- إشعارُ دفعةٍ تنتظر قرارَ الإدارة يسمّي المتجر: صورةٌ من الدالّة تحمل المعرّف، والقديمةُ تناديها بلا معرّف.
CREATE OR REPLACE FUNCTION taki_internal.tell_admins_pay(p_title_ar text, p_title_en text, p_body_ar text, p_body_en text, p_about text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
BEGIN
  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  SELECT u.id, p_title_ar, p_title_en, p_body_ar, p_body_en, 'system',
         jsonb_strip_nulls(jsonb_build_object('audience', 'admin', 'kind', 'sub_pay', 'aboutId', p_about,
                                              'actionUrl', '/admin?tab=sellers', 'action_url', '/admin?tab=sellers'))
    FROM public.users u
   WHERE u.user_type = 'admin' AND u.deleted_at IS NULL AND COALESCE(u.is_super_admin, false);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'tell_admins_pay: %', SQLSTATE;
END
$fn$;
CREATE OR REPLACE FUNCTION taki_internal.tell_admins_pay(p_title_ar text, p_title_en text, p_body_ar text, p_body_en text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT taki_internal.tell_admins_pay(p_title_ar, p_title_en, p_body_ar, p_body_en, NULL);
$fn$;

DO $about$
DECLARE r record; v_def text; v_n integer;
BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('taki_moderation_escalate',     2, $a$(jsonb_build_object\('audience','admin')(\))$a$,                    $b$\1,'aboutId',NEW.offender_id\2$b$, '''aboutId'''),
      ('taki_cancel_abuse_scan',       1, $a$(jsonb_build_object\('audience', 'admin')(\))$a$,                   $b$\1, 'aboutId', r.user_id\2$b$, '''aboutId'''),
      ('taki_cancel_abuse_scan',       1, $a$(AND u\.user_type <> 'admin')$a$,                                    $b$\1 AND u.deleted_at IS NULL$b$, 'u.deleted_at IS NULL'),
      ('merchant_submit_verification', 1, $a$(jsonb_build_object\('audience','admin',)(\s*'actionUrl')$a$,       $b$\1'aboutId', v_uid,\2$b$, '''aboutId'''),
      ('taki_dispatch_smart_alert',    1, $a$('dealId',\s*p_deal\.id::TEXT,)(\s*'reasons_ar')$a$,                $b$\1 'aboutId', p_deal.store_id,\2$b$, '''aboutId'''),
      ('tell_review',                  2, $a$(in the «التجّار» screen\.'|returned the money\.')\);$a$,           $b$\1, c.store_id);$b$, ', c.store_id);'),
      ('bot_submit_contest_entry',     1, $a$(contest_entries\(contest_id,)(name,[^)]*\)\s+VALUES \(p_contest_id,)$a$, $b$\1user_id,\2v_uid,$b$, '(contest_id,user_id,'),
      ('bot_submit_contest_entry',     1, $a$AND e\.phone=v_phone\)$a$,                                           $b$AND (e.user_id=v_uid OR e.phone=v_phone))$b$, 'e.user_id=v_uid OR')) t(fn, times, was, becomes, mark)
  LOOP
    SELECT pg_get_functiondef(p.oid) INTO STRICT v_def FROM pg_proc p WHERE p.pronamespace IN ('public'::regnamespace, 'taki_internal'::regnamespace) AND p.proname = r.fn;
    CONTINUE WHEN position(r.mark IN v_def) > 0;
    v_n := regexp_count(v_def, r.was);
    IF v_n <> r.times THEN RAISE EXCEPTION '🔴 v17.51: موضعُ التعديل في `%` وُجد % مرّة والمنتظَر %', r.fn, v_n, r.times; END IF;
    EXECUTE regexp_replace(v_def, r.was, r.becomes, 'g');
  END LOOP;
END
$about$;

-- ═══ ⑦ دالّةُ الحافة تسأل، ثمّ تمحو، ثمّ تسأل: جوابٌ فارغٌ = لم يبقَ ما لم يُسأل عنه ═══
CREATE OR REPLACE FUNCTION public.account_files_due(p_limit integer DEFAULT 500)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET statement_timeout TO '60s'
AS $fn$
DECLARE v_out jsonb;
BEGIN
  -- ما مُحي منذ السؤال السابق يخرج من القائمة. والدليلُ المستودعُ لا جوابُ الحافة.
  DELETE FROM taki_internal.erased_files f
   WHERE f.asked_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = f.bucket AND o.name = f.name);
  -- بالدور. وما سُئل عنه ولم يُمحَ لا يعود في النداء نفسِه. وحسابٌ حيٌّ لا تُمحى ملفّاتُه وإن بقي له صفٌّ هنا.
  WITH due AS (
    SELECT f.bucket, f.name FROM taki_internal.erased_files f LEFT JOIN public.users u ON u.id = f.user_id
     WHERE (f.asked_at IS NULL OR f.asked_at < now() - interval '1 hour') AND (u.id IS NULL OR COALESCE(u.is_anonymized, false))
     ORDER BY f.asked_at NULLS FIRST, f.turn, f.user_id
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 500), 1), 1000)
       FOR UPDATE OF f SKIP LOCKED
  ), given AS (
    UPDATE taki_internal.erased_files f SET asked_at = now() FROM due WHERE f.bucket = due.bucket AND f.name = due.name RETURNING f.bucket, f.name
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('bucket', g.bucket, 'names', g.names)), '[]') INTO v_out
    FROM (SELECT bucket, jsonb_agg(name) AS names FROM given GROUP BY bucket) g;
  RETURN v_out;
END
$fn$;

-- ═══ ⑧ كنسةُ الليلة: بعد المحو، تقرأ الجداولَ الكبيرة مرّةً واحدةً لكلّ من مُحي ═══
CREATE OR REPLACE FUNCTION public.taki_erased_accounts_night()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE
  v_ids  text[];
  v_used text[] := '{}';
  v_sec  text;
  v_old  integer;
  r      record;
BEGIN
  -- صفٌّ حُذف ثمّ عاد حيّاً ليس حساباً ممحوّاً.
  DELETE FROM taki_internal.erased_accounts a USING public.users u WHERE u.id = a.user_id AND NOT COALESCE(u.is_anonymized, false);
  DELETE FROM taki_internal.erased_files    f USING public.users u WHERE u.id = f.user_id AND NOT COALESCE(u.is_anonymized, false);

  -- 🪤 من هؤلاء وحدهم: كلُّ جملةٍ هنا ترى ما ثُبّت قبلها، فمن مُحي أثناءها لم تكنسه الجملُ السابقة ⇒ ينتظر الليلةَ القادمة.
  SELECT array_agg(q.user_id) INTO v_ids FROM (SELECT a.user_id FROM taki_internal.erased_accounts a ORDER BY a.erased_at FOR UPDATE) q;
  IF v_ids IS NOT NULL THEN
    -- إشعاراتٌ عند غيره تذكره: معرّفُه تحت أيّ مفتاح، وكلُّ رقمٍ غيرِه بمفتاح نوعه.
    WITH refs AS MATERIALIZED (SELECT DISTINCT split_part(x, ':', 1) AS kind, substr(x, strpos(x, ':') + 1) AS val
                                 FROM taki_internal.erased_accounts a, unnest(a.refs) x WHERE a.user_id IN (SELECT unnest(v_ids))),
         hit  AS (SELECT DISTINCT n.id
                    FROM public.notifications n
                   CROSS JOIN LATERAL jsonb_each_text(CASE WHEN jsonb_typeof(n.meta_data) = 'object' THEN n.meta_data ELSE '{}' END) e
                    JOIN refs f ON f.val = e.value
                   WHERE f.kind = 'user'
                      OR e.key ~* CASE f.kind WHEN 'order'     THEN 'barcode$'
                                              WHEN 'deal'      THEN 'deal_?id$'
                                              WHEN 'rating'    THEN 'rating_?id$'
                                              WHEN 'complaint' THEN 'complaint_?id$'
                                              WHEN 'name'      THEN 'name_?request_?id$'
                                              WHEN 'verify'    THEN 'verification_?id$' END)
    DELETE FROM public.notifications n USING hit WHERE n.id = hit.id;
    -- وبريدُه وعنوانُ جهازه في سجلّ الدخول.
    DELETE FROM auth.audit_log_entries l
     WHERE (l.payload ->> 'actor_id') IN (SELECT unnest(v_ids)) OR (l.payload -> 'traits' ->> 'user_id') IN (SELECT unnest(v_ids));
    -- وسجلُّ الإدارة: من عدّل حسابَه أو نبّهه كُتبت فيه القيمُ ونصُّ التنبيه. يبقى الفعلُ ومن فعله ومتى، وأرقامُ القرار الماليّ.
    UPDATE public.activity_log l
       SET metadata = CASE WHEN l.entity_type = 'user' THEN NULL ELSE l.metadata - ARRAY['note', 'remote_id'] END
     WHERE (l.entity_type = 'user' AND l.metadata IS NOT NULL AND l.entity_id IN (SELECT unnest(v_ids)))
        OR (l.metadata ?| ARRAY['note', 'remote_id']
            AND (l.entity_id IN (SELECT unnest(v_ids)) OR (l.metadata ->> 'store_id') IN (SELECT unnest(v_ids))
              OR (l.entity_type = 'booking' AND l.entity_id IN (SELECT substr(x, 7) FROM taki_internal.erased_accounts a, unnest(a.refs) x
                                                                 WHERE a.user_id IN (SELECT unnest(v_ids)) AND x LIKE 'order:%'))));

    -- ملفٌّ خارج مجلّده يذكره أيُّ صفٍّ باقٍ ليس له وحده ⇒ لا يُمحى.
    IF EXISTS (SELECT 1 FROM taki_internal.erased_accounts a WHERE a.user_id IN (SELECT unnest(v_ids)) AND a.files <> '{}') THEN
      WITH theirs AS MATERIALIZED (SELECT DISTINCT taki_internal.deal_file_stem(n) AS stem
                                     FROM taki_internal.erased_accounts a, unnest(a.files) n WHERE a.user_id IN (SELECT unnest(v_ids)))
      SELECT COALESCE(array_agg(DISTINCT t.stem), '{}') INTO v_used
        FROM (SELECT concat(d.images, d.variants, d.options) FROM public.deals d
              UNION ALL SELECT u.avatar_url   FROM public.users u          WHERE u.avatar_url IS NOT NULL
              UNION ALL SELECT p.avatar_url   FROM public.store_profiles p WHERE p.avatar_url IS NOT NULL
              UNION ALL SELECT b.image_url    FROM public.banners b
              UNION ALL SELECT s.image_url    FROM public.sponsorships s
              UNION ALL SELECT c.image_url    FROM public.promotional_campaigns c
              UNION ALL SELECT c.banner_image FROM public.contests c) m(x)
       CROSS JOIN LATERAL taki_internal.deal_files_in(m.x) f
        JOIN theirs t ON t.stem = taki_internal.deal_file_stem(f);
    END IF;

    -- قائمةُ كلّ حسابٍ وحدها، ووثائقُه أوّلُها. وحسابٌ تعثّر حصرُ ملفّاته لا يوقف غيرَه: يبقى صفُّه لليلة القادمة.
    FOR r IN SELECT a.user_id, a.files FROM taki_internal.erased_accounts a WHERE a.user_id IN (SELECT unnest(v_ids)) LOOP
      BEGIN
        INSERT INTO taki_internal.erased_files (bucket, name, user_id, turn)
        SELECT l.bucket, l.name, r.user_id, (row_number() OVER (ORDER BY l.bucket DESC, l.name) - 1) / 100
          FROM taki_internal.erased_account_files(r.user_id, ARRAY(SELECT n FROM unnest(r.files) n
                                                                    WHERE taki_internal.deal_file_stem(n) NOT IN (SELECT unnest(v_used)))) l
        ON CONFLICT (bucket, name) DO NOTHING;
        DELETE FROM taki_internal.erased_accounts WHERE user_id = r.user_id;
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'taki_erased_accounts_night: % — % (%)', r.user_id, SQLERRM, SQLSTATE;
      END;
    END LOOP;
  END IF;

  SELECT count(*) INTO v_old FROM (SELECT user_id FROM taki_internal.erased_accounts WHERE erased_at < now() - interval '7 days'
                                   UNION SELECT user_id FROM taki_internal.erased_files WHERE queued_at < now() - interval '7 days') x;
  IF v_old > 0 THEN
    PERFORM public.taki_alert_dispatch('🚨 ملفّاتُ حسابٍ محذوفٍ لم تُمحَ · Files of a deleted account remain',
      'عددُ الحسابات / count: ' || v_old || E'\n' || 'تُعاد المحاولةُ كلَّ ليلة / retried every night', 'crit', 'account_files');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM taki_internal.erased_files) THEN RETURN NULL; END IF;
  SELECT value INTO v_sec FROM public.app_secrets WHERE key = 'account_files_secret';
  IF COALESCE(v_sec, '') = '' THEN RAISE WARNING 'account_files_secret مفقود — لا تُمحى ملفّاتُ الحسابات المحذوفة.'; RETURN NULL; END IF;
  RETURN net.http_post(url := 'https://api.takisa.net/functions/v1/account-files', body := '{"op":"sweep"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-taki-sweep', v_sec), timeout_milliseconds := 60000);
END
$fn$;

DO $grants$
DECLARE r record; v_n integer := 0;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS obj, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE (n.nspname = 'taki_internal' AND p.proname IN ('deal_files_in', 'deal_file_stem', 'erased_account_files', 'erase_account_rest'))
               OR (n.nspname = 'public' AND p.proname IN ('taki_forget_secrets', 'taki_erase_account_rest', 'account_files_due', 'taki_erased_accounts_night'))
  LOOP
    -- من يلمس الخزنةَ أو جداولَ الدخول أو الملفّات لمالك القاعدة.
    EXECUTE format('ALTER FUNCTION %s OWNER TO supabase_admin', r.obj);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', r.obj);
    IF r.proname = 'account_files_due' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.obj); END IF;
    v_n := v_n + 1;
  END LOOP;
  IF v_n <> 8 THEN RAISE EXCEPTION '🔴 v17.51: عددُ الدوالّ % والمنتظَر 8', v_n; END IF;
  ALTER FUNCTION taki_internal.tell_admins_pay(text, text, text, text, text) OWNER TO postgres;
  REVOKE ALL ON FUNCTION taki_internal.tell_admins_pay(text, text, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
  ALTER TABLE taki_internal.erased_accounts   OWNER TO postgres;
  ALTER TABLE taki_internal.erased_files      OWNER TO postgres;
  ALTER TABLE taki_internal.invoice_customers OWNER TO postgres;
  REVOKE ALL ON taki_internal.erased_accounts, taki_internal.erased_files, taki_internal.invoice_customers FROM PUBLIC, anon, authenticated, service_role;
END
$grants$;

-- سرٌّ بين القاعدة ودالّة الحافة، يُولَّد هنا ولا يراه أحد.
DO $secret$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'app_secret:account_files_secret') THEN
    PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'app_secret:account_files_secret', 'نداءُ محو ملفّات الحسابات المحذوفة');
  END IF;
  IF COALESCE((SELECT length(value) FROM public.app_secrets WHERE key = 'account_files_secret'), 0) < 32 THEN RAISE EXCEPTION '🔴 v17.51: السرُّ لم يُحفظ'; END IF;
END
$secret$;

DO $cron$
DECLARE n integer := (SELECT count(*) FROM cron.job j WHERE j.command ~ '\mtaki_erased_accounts_night\M');
BEGIN
  IF n = 0 THEN PERFORM cron.schedule('taki-erased-accounts', '35 1 * * *', 'SELECT public.taki_erased_accounts_night();'); END IF;
  IF n > 1 THEN RAISE EXCEPTION '🔴 v17.51: المهمّةُ الليليّةُ مجدولةٌ % مرّات', n; END IF;
END
$cron$;

-- ═══ ⑨ ما مضى قبل هذه الهجرة: حساباتٌ مُحيت، ورموزٌ حُذف ربطُها وبقيت في الخزنة ═══
DO $before$
DECLARE r record; v_n integer;
BEGIN
  FOR r IN SELECT u.id FROM public.users u WHERE COALESCE(u.is_anonymized, false) LOOP
    PERFORM taki_internal.erase_account_rest(r.id);
  END LOOP;
  DELETE FROM vault.secrets v
   WHERE (v.name ~ '^stock_tok:[0-9a-f-]{36}$' AND NOT EXISTS (SELECT 1 FROM public.stock_integrations s WHERE v.name = 'stock_tok:' || s.id::text))
      OR (v.name ~ '^mg_[0-9a-f-]{36}_(sk|whs)$' AND NOT EXISTS (SELECT 1 FROM public.merchant_gateways g
            WHERE v.id IN (g.secret_key_id, g.webhook_secret_id) OR v.name IN ('mg_' || g.merchant_id || '_sk', 'mg_' || g.merchant_id || '_whs')));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  PERFORM set_config('taki.v1751_orphans', v_n::text, true);
END
$before$;

-- ═══ ⑩ لا تُثبَّت قبل أن تُرى تعمل على هذا الخادم ═══
DO $verify$
DECLARE
  v_id    text;
  v_deals integer;
  v_files integer := 0;
  v_told  integer := 0;
  v_try   text := 'لا متجرَ له عروضٌ يُجرَّب عليه';
  r       record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure::text AS f, x.role FROM pg_proc p CROSS JOIN (VALUES ('anon'), ('authenticated'), ('service_role')) x(role)
            WHERE p.pronamespace IN ('public'::regnamespace, 'taki_internal'::regnamespace)
              AND p.proname IN ('deal_files_in', 'deal_file_stem', 'erased_account_files', 'erase_account_rest', 'taki_forget_secrets', 'taki_erase_account_rest', 'account_files_due', 'taki_erased_accounts_night', 'tell_admins_pay')
              AND has_function_privilege(x.role, p.oid, 'EXECUTE') <> (p.proname = 'account_files_due' AND x.role = 'service_role')
  LOOP RAISE EXCEPTION '🔴 v17.51: صلاحيّةٌ في غير موضعها: % لـ%', r.f, r.role; END LOOP;

  -- أكبرُ متجرٍ هنا يُمحى بالمحو الليليّ نفسِه، ويُقاس، ثمّ يتراجع كلُّ شيء.
  SELECT d.store_id INTO v_id FROM public.deals d JOIN public.users u ON u.id = d.store_id
   WHERE NOT COALESCE(u.is_anonymized, false) AND u.deleted_at IS NULL AND u.user_type = 'seller' GROUP BY d.store_id ORDER BY count(*) DESC LIMIT 1;
  IF v_id IS NOT NULL THEN
    v_deals := (SELECT count(*) FROM public.deals WHERE store_id = v_id);
    BEGIN
      UPDATE public.users SET deleted_at = now() - interval '31 days', purge_after = now() - interval '1 day' WHERE id = v_id;
      PERFORM public.purge_expired_accounts();
      IF NOT COALESCE((SELECT u.is_anonymized FROM public.users u WHERE u.id = v_id), false) THEN RAISE EXCEPTION '🔴 v17.51: المحوُ الليليُّ لم يمحُ متجرَ التجربة (سببُه في التحذير أعلاه)'; END IF;
      IF NOT EXISTS (SELECT 1 FROM taki_internal.erased_accounts WHERE user_id = v_id) THEN RAISE EXCEPTION '🔴 v17.51: لم يُكتب الحسابُ في الطابور'; END IF;
      IF EXISTS (SELECT 1 FROM public.merchant_gateways WHERE merchant_id = v_id) OR EXISTS (SELECT 1 FROM public.stock_integrations WHERE store_id = v_id)
         OR EXISTS (SELECT 1 FROM vault.secrets WHERE name IN ('mg_' || v_id || '_sk', 'mg_' || v_id || '_whs'))
         OR EXISTS (SELECT 1 FROM public.deals d WHERE d.store_id = v_id AND (d.map_lat IS NOT NULL OR d.locations IS NOT NULL OR NOT EXISTS (
              SELECT 1 FROM public.bookings b WHERE b.deal_id = d.id UNION ALL SELECT 1 FROM public.ratings t WHERE t.deal_id = d.id UNION ALL SELECT 1 FROM public.sponsorships s WHERE s.deal_id = d.id))) THEN
        RAISE EXCEPTION '🔴 v17.51: بقي من المتجر ما كان ينبغي أن يُمحى';
      END IF;
      IF EXISTS (SELECT 1 FROM public.subscription_payments y WHERE y.merchant_id = v_id AND y.invoice_no IS NOT NULL)
         AND NOT EXISTS (SELECT 1 FROM taki_internal.invoice_customers c WHERE c.user_id = v_id AND c.details ->> 'name' <> 'مستخدم محذوف') THEN
        RAISE EXCEPTION '🔴 v17.51: فاتورةُ اشتراكه فقدت اسمَ المشتري';
      END IF;
      v_told := (SELECT count(*) FROM public.notifications);
      PERFORM public.taki_erased_accounts_night();
      v_told := v_told - (SELECT count(*) FROM public.notifications);
      IF EXISTS (SELECT 1 FROM public.notifications n JOIN public.bookings b ON b.barcode = n.meta_data ->> 'barcode' WHERE b.store_id = v_id) THEN
        RAISE EXCEPTION '🔴 v17.51: بقي عند غيره إشعارٌ يذكره';
      END IF;
      IF EXISTS (SELECT 1 FROM taki_internal.erased_accounts WHERE user_id = v_id) THEN RAISE EXCEPTION '🔴 v17.51: كنسةُ الليلة لم تُكمل متجرَ التجربة (سببُه في التحذير أعلاه)'; END IF;
      v_files := (SELECT count(*) FROM taki_internal.erased_files WHERE user_id = v_id);
      IF public.account_files_due(1000) = '[]' AND v_files > 0 THEN RAISE EXCEPTION '🔴 v17.51: ملفّاتُه في القائمة ولا تُعطى لدالّة الحافة'; END IF;
      RAISE EXCEPTION USING ERRCODE = 'T1751', MESSAGE = 'تراجع';
    EXCEPTION WHEN SQLSTATE 'T1751' THEN NULL;
    END;
    IF v_deals <> (SELECT count(*) FROM public.deals WHERE store_id = v_id) OR (SELECT is_anonymized OR purge_after < now() FROM public.users WHERE id = v_id)
       OR EXISTS (SELECT 1 FROM taki_internal.erased_accounts WHERE user_id = v_id) OR EXISTS (SELECT 1 FROM taki_internal.erased_files WHERE user_id = v_id) THEN
      RAISE EXCEPTION '🔴 v17.51: بقي من التجربة أثر';
    END IF;
    v_try := 'مُحي متجرٌ له ' || v_deals || ' عرضاً بالمحو الليليّ نفسِه، ووُجد له ' || v_files || ' ملفّاً و' || v_told || ' إشعاراً عند غيره، ثمّ تراجع كلُّ شيء';
  END IF;
  PERFORM set_config('taki.v1751_try', v_try, true);
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'حساباتٌ مُحيت من قبل وأُكمل محوُها', (SELECT count(*)::text FROM public.users WHERE COALESCE(is_anonymized, false))),
  (2, 'حساباتٌ تنتظر محوَ ملفّاتها الليلة', (SELECT count(*)::text FROM taki_internal.erased_accounts)),
  (3, 'رموزُ ربطٍ متروكةٌ حُذفت من الخزنة', current_setting('taki.v1751_orphans', true)),
  (4, 'موعدُ المحو', (SELECT string_agg(j.schedule || CASE WHEN j.active THEN '' ELSE ' (موقوفة)' END, ' · ') FROM cron.job j WHERE j.command ~ '\mtaki_erased_accounts_night\M')),
  (5, 'تجربةٌ على هذا الخادم', current_setting('taki.v1751_try', true))
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
