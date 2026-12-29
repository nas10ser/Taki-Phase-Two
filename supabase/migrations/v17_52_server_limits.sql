\set ON_ERROR_STOP on
-- ════════════════════════════════════════════════════════════════════════════
-- v17.52 — سعةُ الخادم: لكلّ حسابٍ نصيبٌ ممّا يُرفع، ولسجلّات الزوّار حجمٌ تقف عنده
-- ════════════════════════════════════════════════════════════════════════════
-- ① ما يرفعه الحسابُ إلى المستودعات الأربعة يُعدّ في نافذةٍ متحرّكة، بالعدد وبالحجم. وكان لصور العروض وحدها سقفٌ
--    لا يتجدّد: تاجرٌ نشيطٌ يبلغه يوماً فلا يرفع بعده صورةً أبداً، ومنتجاتُه عندنا بلا حدّ. والمتجرُ الموثَّق نصيبُه أكبر.
-- ② الرفعُ طلبٌ واحدٌ كما يفعل الموقعُ والتطبيق. وطرقُ الرفع الأخرى التي تُتيحها الخدمةُ لا يستعملها شيءٌ عندنا فتُغلق: هنا،
--    وفي بوّابة الخادم (`supabase/ops/gate-uploads.sh`).
-- ③ مخطّطُ التخزين لا يُقرأ ولا يُكتب من واجهة القاعدة: خدمةُ التخزين وحدها بابُه.
-- ④ سجلّاتُ المشاهدات والبحث يكتبها الزائرُ بلا حساب: تقف عند حجمٍ معلوم فلا تأخذ مكانَ الطلبات. والمديرُ يُخبَر قبله.
--
-- 🪤 خدمةُ التخزين تسأل القاعدةَ قبل أن تكتب الملفّ: إدراجٌ بهويّة صاحبه يتراجع، ثمّ الملفُّ، ثمّ الإدراجُ الحقيقيّ.
--    فالمشغّلُ يردّ في الأولى ولا يبقى على القرص شيء.
-- 🪤 رمزُ الرفض `42501` لا رمزٌ من عندنا: الخدمةُ تردّه ٤٠٣ ومعه نصُّه، وما لا تعرفه تردّه ٥٠٠ بلا نصّ.
-- 🪤 `created_at` يكتبه المشغّلُ لا صاحبُ الطلب: النافذةُ تُحسب به.
-- 🪤 ما ترفعه البوتاتُ ودوالُّ الحافة بلا صاحبٍ (`owner` فارغ): لا يُعدّ هنا.
-- ════════════════════════════════════════════════════════════════════════════

-- ⓪ حارسُ المختبر — هجرةُ إنتاج
DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
  END IF;
  IF to_regclass('storage.objects') IS NULL THEN RAISE EXCEPTION '🔴 v17.52: لا مستودعَ ملفّاتٍ في هذه القاعدة.'; END IF;
  IF to_regprocedure('public.taki_store_verified(text)') IS NULL THEN RAISE EXCEPTION '🔴 v17.52: دالّةُ التوثيق غيرُ موجودة.'; END IF;
END
$guard$;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL client_min_messages = warning;

-- ═══ ① و② نصيبُ الحساب ممّا يُرفع ═══
DO $index$
BEGIN
  IF pg_get_indexdef(to_regclass('storage.taki_objects_owner')) !~ 'created_at' THEN DROP INDEX storage.taki_objects_owner; END IF;
END
$index$;
CREATE INDEX IF NOT EXISTS taki_objects_owner ON storage.objects (owner, bucket_id, created_at);

DROP TRIGGER IF EXISTS tr_taki_deals_quota ON storage.objects;
DROP FUNCTION IF EXISTS storage.taki_deals_quota();

CREATE OR REPLACE FUNCTION storage.taki_upload_limits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'storage', 'public', 'pg_temp'
AS $fn$
DECLARE
  c_days  constant interval := interval '30 days';
  c_mb    constant bigint := 1048576;
  v_known boolean;
  v_max   integer;
  v_size  bigint;
  v_n     integer;
  v_b     bigint;
BEGIN
  -- الرفعُ من طريقٍ واحد، لكلّ كاتب: الطريقُ الذي يحمل صاحبَ الملفّ فيُعدّ له.
  IF COALESCE(current_setting('storage.operation', true), '') NOT IN ('', 'storage.object.upload') THEN
    RAISE EXCEPTION 'UPLOAD_KIND_REFUSED' USING ERRCODE = '42501';
  END IF;
  -- الخدمةُ تكتب صاحبَ الملفّ في عمودين، والقديمُ منهما هو المفهرَس: إن تركته يوماً أُخذ من الجديد.
  IF NEW.owner IS NULL AND NEW.owner_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN NEW.owner := NEW.owner_id::uuid; END IF;
  IF NEW.owner IS NULL OR NEW.bucket_id NOT IN ('deals', 'chat', 'complaints', 'verifications') THEN RETURN NEW; END IF;
  NEW.created_at := now();
  v_known := public.taki_store_verified(NEW.owner::text)
             OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = NEW.owner::text AND u.user_type = 'admin' AND u.deleted_at IS NULL);
  -- الصورةُ الواحدة في العروض ثلاثةُ ملفّات (الأصلُ والمصغّرةُ والعريضة).
  SELECT l.files, l.mb * c_mb INTO v_max, v_size
    FROM (VALUES ('deals', true, 60000, 20480), ('deals', false, 3000, 600), ('chat', true, 10000, 5120), ('chat', false, 1000, 300),
                 ('complaints', true, 100, 200), ('complaints', false, 100, 200), ('verifications', true, 40, 80), ('verifications', false, 40, 80)) l(bucket, known, files, mb)
   WHERE l.bucket = NEW.bucket_id AND l.known = v_known;
  SELECT count(*), COALESCE(sum(CASE WHEN jsonb_typeof(o.metadata -> 'size') = 'number' THEN GREATEST((o.metadata ->> 'size')::numeric, 0) ELSE 0 END), 0)
    INTO v_n, v_b
    FROM storage.objects o
   WHERE o.owner = NEW.owner AND o.bucket_id = NEW.bucket_id AND o.created_at > now() - c_days;
  IF v_n >= v_max OR v_b >= v_size THEN RAISE EXCEPTION 'STORAGE_QUOTA_EXCEEDED' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END
$fn$;
REVOKE ALL ON FUNCTION storage.taki_upload_limits() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE TRIGGER tr_taki_upload_limits BEFORE INSERT ON storage.objects
  FOR EACH ROW EXECUTE FUNCTION storage.taki_upload_limits();

-- ═══ ③ مخطّطُ التخزين خارجَ واجهة القاعدة ═══
-- 🪤 إعدادُ PostgREST المكتوبُ في القاعدة يغلب ما في بيئته، ويُقرأ من `pg_db_role_setting` عند `reload config` وعند كلّ تشغيل.
DO $api$
BEGIN
  EXECUTE format('ALTER ROLE authenticator IN DATABASE %I SET pgrst.db_schemas TO %L', current_database(), 'public, graphql_public');
END
$api$;

-- ═══ ④ سجلّاتُ الزوّار تقف عند حجمٍ معلوم ═══
-- الحجمُ بالجيجابايت (`TG_ARGV[0]`) للصفوف وقيمِها الكبيرة. وما فوقه يُترك ولا يُرفض: الصفحةُ التي كتبته تعمل كما هي.
CREATE OR REPLACE FUNCTION taki_internal.table_fuse()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog'
AS $fn$
BEGIN
  IF pg_table_size(TG_RELID) > TG_ARGV[0]::bigint * 1073741824 THEN RETURN NULL; END IF;
  RETURN NEW;
END
$fn$;
REVOKE ALL ON FUNCTION taki_internal.table_fuse() FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE TRIGGER tr_aa_fuse BEFORE INSERT ON public.analytics_events       FOR EACH ROW EXECUTE FUNCTION taki_internal.table_fuse('15');
CREATE OR REPLACE TRIGGER tr_aa_fuse BEFORE INSERT ON public.store_analytics_events FOR EACH ROW EXECUTE FUNCTION taki_internal.table_fuse('15');
CREATE OR REPLACE TRIGGER tr_aa_fuse BEFORE INSERT ON public.site_sessions          FOR EACH ROW EXECUTE FUNCTION taki_internal.table_fuse('10');

-- كلَّ ساعة: سجلٌّ بلغ سبعين في المئة من حجمه، أو عشرةُ جيجابايت رُفعت في يوم، أو كبر مجموعُ الملفّات أو القاعدةِ كلِّها.
-- ولا يُعاد التنبيهُ قبل نصف يوم.
CREATE OR REPLACE FUNCTION taki_internal.server_room_check()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE
  c_gb   constant numeric := 1073741824;
  v_text text := '';
  v_day  numeric;
  v_all  numeric;
  v_db   numeric := pg_database_size(current_database()) / c_gb;
  r      record;
BEGIN
  FOR r IN SELECT c.relname, pg_table_size(c.oid) / c_gb AS gb, replace(encode(t.tgargs, 'escape'), '\000', '')::numeric AS cap
             FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
            WHERE t.tgfoid = 'taki_internal.table_fuse()'::regprocedure AND NOT t.tgisinternal ORDER BY c.relname
  LOOP
    IF r.gb >= r.cap * 0.7 THEN v_text := v_text || format(E'%s: %s GB / %s GB\n', r.relname, round(r.gb, 1), r.cap); END IF;
  END LOOP;
  SELECT COALESCE(sum(x.size), 0) / c_gb, COALESCE(sum(x.size) FILTER (WHERE x.created_at > now() - interval '1 day'), 0) / c_gb INTO v_all, v_day
    FROM (SELECT o.created_at, CASE WHEN jsonb_typeof(o.metadata -> 'size') = 'number' THEN GREATEST((o.metadata ->> 'size')::numeric, 0) ELSE 0 END AS size FROM storage.objects o) x;
  IF v_day >= 10  THEN v_text := v_text || format(E'storage / 24h: %s GB\n', round(v_day, 1)); END IF;
  IF v_all >= 100 THEN v_text := v_text || format(E'storage: %s GB\n', round(v_all, 1)); END IF;
  IF v_db  >= 50  THEN v_text := v_text || format(E'database: %s GB\n', round(v_db, 1)); END IF;
  IF v_text <> '' AND NOT EXISTS (SELECT 1 FROM public.taki_alert_log l WHERE l.fingerprint LIKE 'server\_room:%' AND l.ok AND l.sent_at > now() - interval '12 hours') THEN
    PERFORM public.taki_alert_dispatch('🚨 مساحةُ الخادم تحتاج نظراً · Server space needs attention',
      v_text || 'سجلٌّ يبلغ حدَّه يتوقّف وحده، والطلباتُ لا تتأثّر / a full log stops by itself, orders are not affected', 'crit', 'server_room');
  END IF;
  RETURN v_text;
END
$fn$;
REVOKE ALL ON FUNCTION taki_internal.server_room_check() FROM PUBLIC, anon, authenticated, service_role;

DO $cron$
DECLARE n integer := (SELECT count(*) FROM cron.job j WHERE j.command ~ '\mserver_room_check\M');
BEGIN
  IF n = 0 THEN PERFORM cron.schedule('taki-server-room', '20 * * * *', 'SELECT taki_internal.server_room_check();'); END IF;
  IF n > 1 THEN RAISE EXCEPTION '🔴 v17.52: مهمّةُ المساحة مجدولةٌ % مرّات', n; END IF;
END
$cron$;

-- ═══ ⑤ لا تُثبَّت قبل أن تُرى تعمل على هذا الخادم ═══
DO $verify$
DECLARE
  v_id   uuid;
  v_n    integer := 0;
  v_at   timestamptz;
  v_code text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_db_role_setting s JOIN pg_roles a ON a.oid = s.setrole JOIN pg_database d ON d.oid = s.setdatabase
                  WHERE a.rolname = 'authenticator' AND d.datname = current_database() AND 'pgrst.db_schemas=public, graphql_public' = ANY(s.setconfig)) THEN
    RAISE EXCEPTION '🔴 v17.52: قائمةُ المخطّطات لم تُكتب';
  END IF;
  SELECT u.id::uuid INTO v_id FROM public.users u WHERE u.user_type = 'buyer' AND u.id ~ '^[0-9a-f]{8}-[0-9a-f-]{27}$' ORDER BY u.id LIMIT 1;
  IF v_id IS NOT NULL THEN
    BEGIN
      FOREACH v_code IN ARRAY ARRAY['storage.tus.upload.create', 'storage.s3.upload', 'storage.object.sign_upload_url', 'storage.object.copy'] LOOP
        PERFORM set_config('storage.operation', v_code, true);
        BEGIN
          INSERT INTO storage.objects (bucket_id, name) VALUES ('complaints', v_id || '/v1752/' || v_code);
          RAISE EXCEPTION '🔴 v17.52: قُبل رفعٌ بغير الطريق المستعمل (%)', v_code;
        EXCEPTION WHEN insufficient_privilege THEN NULL;
        END;
      END LOOP;
      v_code := NULL;
      PERFORM set_config('storage.operation', 'storage.object.upload', true);
      LOOP
        v_n := v_n + 1;
        EXIT WHEN v_n > 101;
        BEGIN
          INSERT INTO storage.objects (bucket_id, name, owner, created_at) VALUES ('complaints', v_id || '/v1752/' || v_n, v_id, '2020-01-01') RETURNING created_at INTO v_at;
          IF v_at < now() THEN RAISE EXCEPTION '🔴 v17.52: تاريخُ الملفّ كتبه صاحبُه'; END IF;
        EXCEPTION WHEN insufficient_privilege THEN v_code := SQLERRM; EXIT;
        END;
      END LOOP;
      IF v_code IS DISTINCT FROM 'STORAGE_QUOTA_EXCEEDED' THEN RAISE EXCEPTION '🔴 v17.52: لم يقف الرفعُ عند نصيبه (%)', v_code; END IF;
      RAISE EXCEPTION USING ERRCODE = 'T1752', MESSAGE = 'تراجع';
    EXCEPTION WHEN SQLSTATE 'T1752' THEN NULL;
    END;
    IF EXISTS (SELECT 1 FROM storage.objects WHERE name LIKE v_id || '/v1752/%') THEN RAISE EXCEPTION '🔴 v17.52: بقي من التجربة أثر'; END IF;
  END IF;
  CREATE TEMP TABLE v1752_fuse (x integer) ON COMMIT DROP;
  CREATE TRIGGER tr_aa_fuse BEFORE INSERT ON v1752_fuse FOR EACH ROW EXECUTE FUNCTION taki_internal.table_fuse('0');
  INSERT INTO v1752_fuse VALUES (1);
  INSERT INTO v1752_fuse VALUES (2);
  IF (SELECT count(*) FROM v1752_fuse) <> 1 THEN RAISE EXCEPTION '🔴 v17.52: السجلُّ لم يقف عند حجمه'; END IF;
  DROP TABLE v1752_fuse;
  PERFORM taki_internal.server_room_check();
  PERFORM set_config('taki.v1752_try', CASE WHEN v_id IS NULL THEN 'لا مشتريَ يُجرَّب عليه' ELSE 'وقف حسابُ التجربة عند الملفّ ' || v_n || '، ثمّ تراجع كلُّ شيء' END, true);
END
$verify$;

NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'أكثرُ حسابٍ رفعاً في ثلاثين يوماً', (SELECT COALESCE(string_agg(b.bucket_id || ' ' || b.n, ' · ' ORDER BY b.bucket_id), 'لا شيء') FROM (
        SELECT o.bucket_id, max(o.n) AS n FROM (SELECT bucket_id, owner, count(*) AS n FROM storage.objects WHERE owner IS NOT NULL AND created_at > now() - interval '30 days' GROUP BY 1, 2) o GROUP BY 1) b)),
  (2, 'سجلّاتُ الزوّار (ميجابايت)', (SELECT string_agg(t.tgrelid::regclass::text || ' ' || pg_table_size(t.tgrelid) / 1048576, ' · ') FROM pg_trigger t WHERE t.tgfoid = 'taki_internal.table_fuse()'::regprocedure)),
  (3, 'موعدُ فحص المساحة', (SELECT string_agg(j.schedule || CASE WHEN j.active THEN '' ELSE ' (موقوفة)' END, ' · ') FROM cron.job j WHERE j.command ~ '\mserver_room_check\M')),
  (4, 'تجربةٌ على هذا الخادم', current_setting('taki.v1752_try', true))
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
