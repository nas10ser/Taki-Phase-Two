\set ON_ERROR_STOP on
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- v17.41 — حارسُ النشر لا يوقف طلباً: يُسأل عمّا يفعله صاحبُ العرض، لا عن كلّ كتابةٍ في صفّه
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- المتاحُ وعددُ الطلبات والمشاهداتُ والتقييمُ أعمدةٌ في صفّ العرض نفسِه، يكتبها حجزُ مشترٍ أو إلغاؤه أو مهمّةُ خادم.
-- وحرّاسُ النشر كانت ترفض كلَّ كتابةٍ في الصفّ. فقِيس على نسخةٍ من القاعدة:
--   • متجرٌ واحدٌ موقوفٌ أو محذوف له عرضٌ نشط: لا يستطيع المشتري إلغاءَ طلبه منه، وطلبٌ واحدٌ له انتهت مهلتُه يُرجع
--     دفعةَ الإلغاء التلقائيّ كلَّها فلا يُلغى طلبٌ في أيّ متجر (كلَّ دقيقتين)، ومشاهدةٌ واحدةٌ لعرضه توقف عدَّ
--     المشاهدات لكلّ العروض، وعرضُ «قريباً» عنده يوقف التنبيهَ عن عروض غيره.
--   • وعرضٌ نُشر قبل منع كلمات التخفيض وفي اسم أحد أنواعه كلمةٌ منها: المتاحُ يُكتب داخل الأنواع، فيُرفض كلُّ حجزٍ
--     منه وكلُّ إلغاء — ومعه الدفعةُ كلُّها.
--
-- ⇒ ① ما يكتبه غيرُ صاحب العرض في صفٍّ منشورٍ أصلاً يمرّ: مشغّلٌ على جدولٍ آخر (حجزُ مشترٍ · إلغاؤه · تقييم) أو مهمّةُ
--      خادم. وكلُّ ما يكتبه صاحبُه بنفسه، وإعادةُ نشر عرضٍ متوقّفٍ ولو من مهمّة: ممنوعان كما كانا.
--   ② واسمُ النوع يُفحص حين يتغيّر الاسم، لا حين يتغيّر العدد.
--   ③ والحجزُ الجديد عند متجرٍ موقوفٍ أو محذوف يُرفض عند بابه. كان يُرفض صدفةً — بحارس النشر وهو يكتب المتاح.
--   ④ والإلغاءُ التلقائيّ لا يوقفه طلبٌ واحد: إن تعذّرت الدفعةُ عولج كلُّ طلبٍ وحده، وما تعذّر يُقال للمدير مرّةً في اليوم.
--   ⑤ ولا تنبيهَ عن عرضٍ لمتجرٍ موقوف («قريباً» · التنبيهاتُ الذكيّة)، كما لا يظهر في الرئيسية ولا في «القريب منّي».
--
-- 🪤 تُعدَّل الدوالُّ من نصّها الحيّ ببصمة أجسامها: يُقبل الأصليُّ أو الجديد، ونصٌّ ثالثٌ يوقف الهجرةَ بلا تغيير.
-- 🪤 وتُجرَّب على هذا الخادم نفسِه في معاملةٍ فرعيّةٍ تُختم بخطأٍ دائماً، فلا يبقى منها أثر (لا إيقافَ ولا طلبَ ولا إشعار).
--    والتجربةُ جلسةُ خادم، فلا تُثبت أن صاحبَ المتجر الموقوف ممنوع: ذاك أُثبت بنداءٍ حقيقيٍّ عبر PostgREST على نسخةٍ محلّيّة.
-- ═════════════════════════════════════════════════════════════════════════════════════════════

-- ① حارسُ المختبر — هجرةُ إنتاج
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

-- ② ما كانت عليه الدوالُّ قبل التعديل — يُقارَن به بعده
CREATE TEMP TABLE _v1741 ON COMMIT DROP AS
SELECT k.fn, k.md5_old, k.md5_new, p.oid AS proc, md5(p.prosrc) AS md5_before, p.prosecdef, p.proowner, p.provolatile,
       COALESCE(p.proacl::text, '(افتراضي)') AS acl, p.proconfig::text AS cfg
  FROM (VALUES
    ('taki_guard_suspended_publish()', 'b34ddeeae9f90c2e34b6fcd5b6fddb2b', 'e704d18c49a934eccf9a62e8b9c8684d'),
    ('taki_guard_deal_merchant()', '5f2b0ab50c4eb76abea4972d228238da', '524cda2518b074664bd7a353cd6a8072'),
    ('taki_dispatch_coming_soon_window()', '1747de1a127de8f218f897aa03ddd37a', 'd8b9868fb6a9acbb1f509ec7ae341583'),
    ('handle_smart_alerts_backfill()', '490fca6cf51e4b4fbb70638a3fc80dbd', '4e475ebb16b318edb3bcbcc504314dd7'),
    ('tr_guard_deal_price_claim()', '04c1b420be2a8073b839a08e7a767b33', 'fbd66c0b01d9f48faa9adfad95184e74'),
    ('expire_due_bookings()', '20c7c009ef059a0752776921fd130f1e', 'd12f84078afb9ac0c63a01d03b41f999')
  ) k(fn, md5_old, md5_new)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure('public.' || k.fn);

DO $before$
DECLARE v_bad text;
BEGIN
    SELECT string_agg(fn || ' (' || COALESCE(md5_before, 'غير قائمة') || ')', ' · ') INTO v_bad
      FROM _v1741 WHERE md5_before IS NULL OR md5_before NOT IN (md5_old, md5_new);
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION '🔴 v17.41: على هذا الخادم نصٌّ ليس الذي نعرفه: % — لم يُغيَّر شيء', v_bad;
    END IF;
END
$before$;

-- حالُ الخادم قبل الإصلاح — يُقال في جدول النتيجة
CREATE TEMP TABLE _v1741_state ON COMMIT DROP AS
SELECT (SELECT count(DISTINCT d.store_id) FROM public.deals d JOIN public.users u ON u.id = d.store_id
         WHERE d.status = 'active' AND (COALESCE(u.is_suspended, false) OR u.deleted_at IS NOT NULL)) AS blocked_stores,
       (SELECT count(*) FROM public.bookings b
         WHERE b.status IN ('pending','acknowledged')
           AND b.expiry_time < (EXTRACT(EPOCH FROM now()) * 1000)::bigint
           AND NOT public.taki_autocancel_blocked(b.barcode, b.booked_at, b.expiry_time, b.paid_at IS NOT NULL)) AS overdue,
       NULL::text AS cron_failed, NULL::text AS probe;

DO $cron$
DECLARE v_n text;
BEGIN
    -- يُقرأ إن كان سجلُّ المجدولات مقروءاً، ولا يوقف شيئاً إن لم يكن.
    EXECUTE $q$SELECT count(*) FILTER (WHERE d.status = 'failed')::text || ' من ' || count(*)::text
                 FROM cron.job_run_details d
                WHERE d.command ILIKE '%taki_process_booking_expiry%' OR d.command ILIKE '%taki_sync_deal_counters%'$q$ INTO v_n;
    UPDATE _v1741_state SET cron_failed = v_n;
EXCEPTION WHEN OTHERS THEN
    NULL;
END
$cron$;

-- ③ التعديلُ من النصّ الحيّ: موضعٌ واحدٌ لا غير، والباقي كما هو
CREATE FUNCTION pg_temp.v1741_put(p_fn text, p_from text, p_to text) RETURNS text
LANGUAGE plpgsql
AS $f$
DECLARE v_k _v1741%ROWTYPE; v_def text;
BEGIN
    SELECT * INTO STRICT v_k FROM _v1741 WHERE fn = p_fn;
    IF v_k.md5_before = v_k.md5_new THEN RETURN 'كانت محدَّثة'; END IF;
    v_def := pg_get_functiondef(v_k.proc);
    IF (length(v_def) - length(replace(v_def, p_from, ''))) <> length(p_from) THEN
        RAISE EXCEPTION '🔴 v17.41: موضعُ التعديل في % ليس واحداً — أُلغي التغيير', p_fn;
    END IF;
    EXECUTE replace(v_def, p_from, p_to);
    RETURN 'عُدّلت';
END
$f$;

SELECT pg_temp.v1741_put('taki_guard_suspended_publish()',
$from$BEGIN
  SELECT (is_suspended$from$,
$to$BEGIN
  -- v17.41 — الحارسُ على ما يفعله المتجرُ في عرضه، لا على كلّ كتابةٍ في صفّه: المتاحُ وعددُ الطلبات والتقييمُ
  -- والمشاهداتُ يكتبها غيرُه — حجزُ مشترٍ أو إلغاؤه (مشغّلٌ على جدولٍ آخر) ومهامُّ الخادم. ورفضُها كان يردّ على
  -- المشتري إلغاءَه، ويُسقط المهمّةَ لكلّ المتاجر.
  IF TG_OP = 'UPDATE' AND OLD.status = 'active' AND OLD.store_id IS NOT DISTINCT FROM NEW.store_id
     AND (pg_trigger_depth() > 1 OR public.taki_is_system_caller()) THEN RETURN NEW; END IF;
  SELECT (is_suspended$to$);

SELECT pg_temp.v1741_put('taki_guard_deal_merchant()',
$from$  IF public.taki_is_system_caller() THEN RETURN NEW; END IF;
$from$,
$to$  IF public.taki_is_system_caller() THEN RETURN NEW; END IF;
  -- v17.41 — وما يكتبه غيرُ صاحب العرض في صفٍّ منشورٍ أصلاً (متاحٌ يعود بإلغاء مشترٍ · تقييم) ليس نشراً.
  IF TG_OP = 'UPDATE' AND OLD.status = 'active' AND OLD.store_id IS NOT DISTINCT FROM NEW.store_id
     AND pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
$to$);

SELECT pg_temp.v1741_put('taki_dispatch_coming_soon_window()',
$from$          AND starts_at <= window_cutoff          -- inside the 7-day window
$from$,
$to$          AND starts_at <= window_cutoff          -- inside the 7-day window
          -- v17.41 — لا يُعلَن عن متجرٍ موقوفٍ أو محذوف (وإن رُفع الإيقافُ قبل البداية أُعلن حينها)
          AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = deals.store_id
                           AND (COALESCE(u.is_suspended, false) OR u.deleted_at IS NOT NULL))
$to$);

SELECT pg_temp.v1741_put('handle_smart_alerts_backfill()',
$from$          AND NOT (store_id = ANY(COALESCE(NEW.blocked_merchants, ARRAY[]::TEXT[])))
$from$,
$to$          AND NOT (store_id = ANY(COALESCE(NEW.blocked_merchants, ARRAY[]::TEXT[])))
          -- v17.41 — ولا يُقترَح عرضُ متجرٍ موقوفٍ أو محذوف
          AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = deals.store_id
                           AND (COALESCE(u.is_suspended, false) OR u.deleted_at IS NOT NULL))
$to$);

SELECT pg_temp.v1741_put('tr_guard_deal_price_claim()',
$from$    ELSIF (TG_OP = 'INSERT' OR NEW.variants IS DISTINCT FROM OLD.variants)
$from$,
$to$    -- v17.41 — المتاحُ يُكتب داخل `variants` مع كلّ حجزٍ وإلغاء: يُفحص الاسمُ حين يتغيّر الاسم لا حين يتغيّر العدد.
    ELSIF (TG_OP = 'INSERT'
           OR jsonb_path_query_array(COALESCE(NEW.variants, '[]'::jsonb), '$[*].label')
              IS DISTINCT FROM jsonb_path_query_array(COALESCE(OLD.variants, '[]'::jsonb), '$[*].label'))
$to$);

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
      INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
      SELECT u.id, '🚨 طلبٌ انتهت مهلتُه ولم يُلغَ', '🚨 An expired order could not be cancelled',
             'طلباتٌ انتهت مهلتُها وتعذّر إلغاؤها تلقائيّاً — عددُها: ' || v_failed || '. السبب: ' || v_why
               || '. بقيّةُ الطلبات أُلغيت، وتُعاد المحاولةُ في الدورة التالية.',
             'Some expired orders could not be cancelled automatically — count: ' || v_failed || '. Cause: ' || v_why
               || '. The other orders were cancelled and the job will retry on its next run.',
             'system', jsonb_build_object('audience','admin','kind','expiry_failed')
        FROM public.users u
       WHERE u.user_type = 'admin' AND u.deleted_at IS NULL AND COALESCE(u.is_super_admin, false)
         AND NOT EXISTS (SELECT 1 FROM public.notifications n
                          WHERE n.user_id = u.id AND n.meta_data->>'kind' = 'expiry_failed'
                            AND n.created_at > now() - interval '1 day');
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'expire_due_bookings: تعذّر إشعارُ المدير (%)', SQLSTATE;
    END;
  END IF;

  RETURN v_count;
END;
$function$;

-- ④ لا حجزَ جديداً عند متجرٍ موقوفٍ أو محذوف. واسمُ المشغّل يضعه بعد شكل الرقم وحدِّ المعدّل وقبل سواهما:
--    فلا يُقال للمشتري سببٌ آخر وهذا هو السبب.
CREATE OR REPLACE FUNCTION public.taki_guard_booking_store_open()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- المتجرُ من العرض نفسِه لا ممّا أرسله الطلب. والرمزُ رمزُ «المتجرُ غيرُ متاح» في الموقع.
  IF EXISTS (SELECT 1 FROM public.deals d JOIN public.users u ON u.id = d.store_id
              WHERE d.id = NEW.deal_id
                AND ((COALESCE(u.is_suspended, false) OR u.deleted_at IS NOT NULL) OR u.user_type NOT IN ('seller','admin'))) THEN
    RAISE EXCEPTION 'هذا المتجر غير متاحٍ للحجز الآن.' USING ERRCODE = 'P0001', HINT = 'P0018';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION public.taki_guard_booking_store_open() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.taki_guard_booking_store_open() FROM anon, authenticated;

DROP TRIGGER IF EXISTS tr_ab2_guard_store_open ON public.bookings;
CREATE TRIGGER tr_ab2_guard_store_open
    BEFORE INSERT ON public.bookings
    FOR EACH ROW EXECUTE FUNCTION public.taki_guard_booking_store_open();

-- ⑤ التجربةُ على هذا الخادم: متجرٌ موقوفٌ له عرضٌ نشطٌ وثلاثةُ أرقام طلبات — أحدُها يتعذّر إلغاؤه عمداً
CREATE FUNCTION pg_temp.v1741_refuse() RETURNS trigger
LANGUAGE plpgsql
AS $f$
BEGIN
    IF NEW.backup_code = 'TAKI-V1741-STUCK' AND NEW.status = 'cancelled' THEN
        RAISE EXCEPTION 'تجربة' USING ERRCODE = 'P0001', HINT = 'P1741';
    END IF;
    RETURN NEW;
END
$f$;

CREATE FUNCTION pg_temp.v1741_probe() RETURNS text
LANGUAGE plpgsql
AS $f$
DECLARE v_deal text; v_store text; v_buyer text; v_hint text; v_msg text; v_c text[]; v_admins int; v_told int;
        v_now bigint := (EXTRACT(EPOCH FROM now()) * 1000)::bigint;
BEGIN
    SELECT d.id, d.store_id INTO v_deal, v_store
      FROM public.deals d JOIN public.users u ON u.id = d.store_id
     WHERE u.user_type = 'seller' ORDER BY (d.status = 'active') DESC, d.id LIMIT 1;
    IF v_deal IS NULL THEN RETURN 'no_deal'; END IF;
    SELECT u.id INTO v_buyer FROM public.users u
     WHERE u.id <> v_store AND u.user_type <> 'admin' AND u.deleted_at IS NULL ORDER BY u.id LIMIT 1;
    v_buyer := COALESCE(v_buyer, v_store);
    SELECT array_agg(c) INTO v_c FROM (
        SELECT DISTINCT (1000000000 + floor(random() * 8999999999))::bigint::text AS c FROM generate_series(1, 40)) g
     WHERE NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.barcode = g.c);
    BEGIN
        -- تحذيرُ «تعذّر إلغاءُ طلب» هنا مقصود (طلبُ التجربة)، فلا يُطبع في ناتج النشر
        SET LOCAL client_min_messages = error;
        -- تهيئةُ المشهد بلا مشغّلات: المقصودُ قياسُ ما بعده
        SET LOCAL session_replication_role = replica;
        UPDATE public.deals SET status = 'active', is_unlimited = false,
               variants = '[{"id":"taki-v1741","label":"خصم","qty":5}]'::jsonb WHERE id = v_deal;
        INSERT INTO public.bookings (barcode, backup_code, deal_id, user_id, store_id, booked_at, expiry_time, status, booked_quantity, selected_options)
        VALUES (v_c[1], v_c[1],             v_deal, v_buyer, v_store, v_now - 7200000, v_now - 60000, 'pending', 1,
                '[{"g":"__variant__","c":"taki-v1741","qty":1}]'::jsonb),
               (v_c[2], 'TAKI-V1741-STUCK', v_deal, v_buyer, v_store, v_now - 7200000, v_now - 60000, 'pending', 1, NULL);
        UPDATE public.users SET is_suspended = true WHERE id = v_store;
        DELETE FROM public.notifications WHERE meta_data->>'kind' = 'expiry_failed';
        SET LOCAL session_replication_role = origin;

        -- (أ) الإلغاءُ التلقائيّ وأحدُ الطلبات يتعذّر: يُلغى الآخرُ ويُبلَّغ المدير
        CREATE TRIGGER zz_v1741_refuse BEFORE UPDATE ON public.bookings
            FOR EACH ROW EXECUTE FUNCTION pg_temp.v1741_refuse();
        PERFORM public.expire_due_bookings();
        IF NOT EXISTS (SELECT 1 FROM public.bookings WHERE barcode = v_c[1] AND status = 'cancelled' AND cancelled_by = 'system') THEN
            RAISE EXCEPTION 'طلبٌ انتهت مهلتُه لم يُلغَ لأن طلباً آخر تعذّر';
        END IF;
        IF (SELECT d.variants->0->>'qty' FROM public.deals d WHERE d.id = v_deal) IS DISTINCT FROM '6' THEN
            RAISE EXCEPTION 'المتاحُ لم يعد إلى نوع المنتج بعد الإلغاء';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.bookings WHERE barcode = v_c[2] AND status = 'pending') THEN
            RAISE EXCEPTION 'الطلبُ المتعذّر لم يبقَ كما كان';
        END IF;
        SELECT count(*) INTO v_admins FROM public.users u
         WHERE u.user_type = 'admin' AND u.deleted_at IS NULL AND COALESCE(u.is_super_admin, false);
        PERFORM public.expire_due_bookings();
        SELECT count(*) INTO v_told FROM public.notifications WHERE meta_data->>'kind' = 'expiry_failed';
        IF v_told <> v_admins THEN RAISE EXCEPTION 'إبلاغُ المدير: % لعدد %', v_told, v_admins; END IF;

        -- (ب) وبلا متعذّرٍ يُلغى ما بقي — وعرضُه لمتجرٍ موقوف
        DROP TRIGGER zz_v1741_refuse ON public.bookings;
        PERFORM public.expire_due_bookings();
        IF NOT EXISTS (SELECT 1 FROM public.bookings WHERE barcode = v_c[2] AND status = 'cancelled' AND cancelled_by = 'system') THEN
            RAISE EXCEPTION 'طلبٌ انتهت مهلتُه عند متجرٍ موقوف لم يُلغَ';
        END IF;

        -- (ج) وإعادةُ نشر عرضٍ متوقّفٍ ممنوعة
        v_hint := NULL;
        UPDATE public.deals SET status = 'paused' WHERE id = v_deal;
        BEGIN
            UPDATE public.deals SET status = 'active' WHERE id = v_deal;
        EXCEPTION WHEN raise_exception THEN GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
        END;
        IF v_hint IS DISTINCT FROM 'P0018' THEN RAISE EXCEPTION 'إعادةُ النشر لمتجرٍ موقوف لم تُمنع (%)', COALESCE(v_hint, 'مرّت'); END IF;
        SET LOCAL session_replication_role = replica;
        UPDATE public.deals SET status = 'active' WHERE id = v_deal;
        SET LOCAL session_replication_role = origin;

        -- (د) والحجزُ الجديد ممنوع
        v_hint := NULL;
        BEGIN
            INSERT INTO public.bookings (barcode, backup_code, deal_id, user_id, store_id, booked_at, expiry_time)
            VALUES (v_c[3], v_c[3], v_deal, v_buyer, v_store, v_now, v_now + 7200000);
        EXCEPTION WHEN raise_exception THEN GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
        END;
        IF v_hint IS DISTINCT FROM 'P0018' THEN RAISE EXCEPTION 'الحجزُ عند متجرٍ موقوف لم يُمنع (%)', COALESCE(v_hint, 'مرّ'); END IF;
        RAISE EXCEPTION 'TAKI_PROBE_DONE' USING ERRCODE = 'T1741';
    EXCEPTION
        WHEN SQLSTATE 'T1741' THEN RETURN 'ok';
        WHEN lock_not_available OR deadlock_detected THEN RAISE;   -- أداةُ النشر تُعيد المحاولة لهما
        WHEN OTHERS THEN
            GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT, v_hint = PG_EXCEPTION_HINT;
            RETURN 'failed: ' || concat_ws(' · ', SQLSTATE, NULLIF(v_hint, ''), v_msg);
    END;
END
$f$;

-- ⑥ التحقّق — آخرُ كتلةٍ قبل التثبيت
DO $verify$
DECLARE v_bad text; v_probe text;
BEGIN
    SELECT string_agg(k.fn, ' · ') INTO v_bad
      FROM _v1741 k JOIN pg_proc p ON p.oid = k.proc
     WHERE (md5(p.prosrc) = k.md5_new AND p.prosecdef = k.prosecdef AND p.proowner = k.proowner AND p.provolatile = k.provolatile
            AND COALESCE(p.proacl::text, '(افتراضي)') = k.acl AND p.proconfig::text IS NOT DISTINCT FROM k.cfg) IS NOT TRUE;
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION '🔴 v17.41: بعد التعديل ليست المقصودة، أو تغيّر فيها غيرُ جسمها (المالك · المنح · الإعداد): % — أُلغي التغيير', v_bad;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                    WHERE t.tgrelid = 'public.bookings'::regclass AND t.tgname = 'tr_ab2_guard_store_open' AND t.tgenabled = 'O'
                      AND t.tgfoid = to_regprocedure('public.taki_guard_booking_store_open()')) THEN
        RAISE EXCEPTION '🔴 v17.41: حارسُ الحجز غيرُ مركَّب — أُلغي التغيير';
    END IF;
    v_probe := pg_temp.v1741_probe();
    IF v_probe NOT IN ('ok', 'no_deal') THEN
        RAISE EXCEPTION '🔴 v17.41: جُرّب الإصلاحُ على هذا الخادم فلم ينجح (%) — أُلغي التغيير', v_probe;
    END IF;
    UPDATE _v1741_state SET probe = v_probe;
END
$verify$;

-- ⑦ جدولُ النتيجة — للقراءة. أوّلُ سطرٍ اسمُ الخادم.
SELECT x.item AS "البند", x.val AS "القيمة", x.ok AS "الحال"
  FROM (
    SELECT 0 AS ord, 'الخادم' AS item,
           COALESCE(host(inet_server_addr()), 'محلّي/مقبس') || ' · ' || current_database()
           || ' · PostgreSQL ' || current_setting('server_version') AS val,
           '—' AS ok
    UNION ALL
    SELECT 1, 'ليس مختبرَ طوكيو', '',
           CASE WHEN obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382'
                THEN '❌' ELSE '✅' END
    UNION ALL
    SELECT 2, 'الدوالُّ الستّ',
           CASE WHEN (SELECT bool_and(md5_before = md5_new) FROM _v1741) THEN 'كانت محدَّثةً من قبل'
                ELSE 'عُدّلت: ' || (SELECT count(*) FROM _v1741 WHERE md5_before <> md5_new) END, '✅'
    UNION ALL
    SELECT 3, 'التجربةُ على هذا الخادم',
           CASE (SELECT probe FROM _v1741_state)
                WHEN 'ok' THEN 'نجحت: أُوقف متجرٌ وأُلغيت طلباتٌ عنده ورُفض حجزٌ جديد، ثمّ أُلغي أثرُ التجربة كلُّه'
                ELSE 'لم تُجرَّب: لا عرضَ لتاجرٍ الآن' END,
           CASE (SELECT probe FROM _v1741_state) WHEN 'ok' THEN '✅' ELSE '—' END
    UNION ALL
    SELECT 4, 'متاجرُ موقوفةٌ أو محذوفةٌ لها عروضٌ نشطة الآن',
           (SELECT blocked_stores::text FROM _v1741_state), '—'
    UNION ALL
    SELECT 5, 'طلباتٌ انتهت مهلتُها ولم تُلغَ بعد (تُلغى خلال دقيقتين)',
           (SELECT overdue::text FROM _v1741_state), '—'
    UNION ALL
    SELECT 6, 'مرّاتٌ فشلت فيها مهمّتا الإلغاء والعدّ في السجلّ المحفوظ',
           COALESCE((SELECT cron_failed FROM _v1741_state), 'السجلُّ غيرُ مقروء'), '—'
  ) x
 ORDER BY x.ord;

COMMIT;
