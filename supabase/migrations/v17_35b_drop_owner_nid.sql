\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════
-- v17.35ب — رقمُ هويّة المالك لا يُطلب ولا يُحفظ، وما حُفظ منه يُمحى
-- ═══════════════════════════════════════════════════════════════════
-- أمرُ ناصر (٢١ ديسمبر ٢٠٢٦): «عند ادخال السجل التجاري طلبت سابقا باضافة خانة لرقم السجل المدني
-- ولكن احذف اضافة رقم السجل المدني لاننا لا نحتاجها وابقي البقية». والبقيّةُ صورةُ السجل: تبقى كما هي.
--
-- ثلاثةُ أشياء في معاملةٍ واحدة:
--   ① `merchant_set_verification_doc` لا تطلب الهويّةَ ولا تقرؤها ولا تكتبها — تربط الصورةَ وحدها.
--   ② `admin_list_verifications` لا تُعيدها في طابور المدير.
--   ③ العمودُ `store_verifications.owner_nid` يُحذف بما فيه، ومعه قيدُه.
--
-- 🔴 المحوُ نهائيّ: لا نسخةَ استرجاعٍ عمداً — رقمُ هويّةٍ نحفظ نسخةً منه بعد أن قيل إنه لا يلزمنا هو
--    ما أُمرنا بإزالته. وتبقى الأرقامُ في النسخ الاحتياطية القديمة حتى تنقضي مدّةُ حفظها.
-- 🪤 وحذفُ العمود وحده لا يمحو شيئاً من القرص: PostgreSQL يُخفي العمودَ وتبقى قيمُه في صفوفها حتى
--    يُعاد كتابتُها. ⇒ يُعاد بناءُ الجدول (`CLUSTER` باسم الجدول، وتعمل داخل المعاملة) فيُكتب كلُّ
--    صفٍّ من جديدٍ بلا العمود المحذوف (قِيس: الرقمُ غيرُ موجودٍ في ملفّ الجدول بعدها).
--
-- 🪤 التوقيعُ `(text, text)` يبقى باسمَي معامليه: التطبيقُ المثبَّتُ على الجوّالات يحمل الشاشةَ القديمة
--    ويُرسل المعاملين، وPostgREST يختار الدالّةَ بالأسماء — فإسقاطُ معاملٍ كان يردّ كلَّ رفعٍ من
--    التطبيق بـ«لا دالّةَ بهذا الاسم». صار لكليهما افتراضٌ فيُقبل نداءٌ بالصورة وحدها، وما يصل في
--    `p_owner_nid` يُهمَل: لا يُفحص ولا يُكتب.
-- 🪤 الدالّتان تُستبدلان ببصمة جسمهما: الأصليُّ أو الجديد، ونصٌّ ثالثٌ يوقف الهجرةَ بلا تغيير.
-- 🪤 ولا دالّةَ أخرى تقرأ العمود: يُفحص على هذا الخادم قبل الحذف — دالّةٌ PL/pgSQL تقرأ عموداً محذوفاً
--    لا تُخطئ عند الحذف بل عند أوّل نداء.
-- ═══════════════════════════════════════════════════════════════════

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

-- ② القفلُ ثمّ المرجع: ما يُعدّ هنا هو ما يُمحى، ولا كتابةَ بينهما
LOCK TABLE public.store_verifications IN ACCESS EXCLUSIVE MODE;

CREATE TEMP TABLE _v1735b ON COMMIT DROP AS
SELECT p.proname::text AS fn, md5(p.prosrc) AS md5_before, p.prosecdef, p.proowner, p.provolatile,
       COALESCE(p.proacl::text, '(افتراضي)') AS acl, p.proconfig::text AS cfg
  FROM pg_proc p
 WHERE p.oid IN (to_regprocedure('public.merchant_set_verification_doc(text,text)'),
                 to_regprocedure('public.admin_list_verifications(text,integer,timestamptz,text)'));

CREATE TEMP TABLE _v1735b_n (rows_total bigint, had_nid bigint, had_col boolean, rest_md5 text) ON COMMIT DROP;

DO $before$
DECLARE
    v_md5   text;
    v_other text;
    v_col   boolean;
    v_had   bigint := 0;
BEGIN
    SELECT md5_before INTO v_md5 FROM _v1735b WHERE fn = 'merchant_set_verification_doc';
    IF v_md5 IS NULL OR v_md5 NOT IN ('da306f6cdb12c43765587938bcde1e8d', 'f11002b3a30e4cfd88bc2c1f94872a8d') THEN
        RAISE EXCEPTION '🔴 v17.35ب: نصُّ merchant_set_verification_doc على هذا الخادم ليس الذي نعرفه (%) — لم يُغيَّر شيء', COALESCE(v_md5, 'غيرُ قائمة');
    END IF;
    SELECT md5_before INTO v_md5 FROM _v1735b WHERE fn = 'admin_list_verifications';
    IF v_md5 IS NULL OR v_md5 NOT IN ('7e5010241c10c09b76ddd72847474db7', 'ff5d7f023a7f3b236080b04512a1b1ed') THEN
        RAISE EXCEPTION '🔴 v17.35ب: نصُّ admin_list_verifications على هذا الخادم ليس الذي نعرفه (%) — لم يُغيَّر شيء', COALESCE(v_md5, 'غيرُ قائمة');
    END IF;

    -- مَن يذكر العمودَ غيرُ هاتين الدالّتين؟ (كلُّ المخطّطات، لا public وحده)
    SELECT string_agg(p.oid::regprocedure::text, ' · ' ORDER BY p.oid::regprocedure::text) INTO v_other
      FROM pg_proc p
     WHERE p.prosrc ~ '(^|[^a-z_])owner_nid([^a-z_]|$)'
       AND p.oid IS DISTINCT FROM to_regprocedure('public.merchant_set_verification_doc(text,text)')
       AND p.oid IS DISTINCT FROM to_regprocedure('public.admin_list_verifications(text,integer,timestamptz,text)');
    IF v_other IS NOT NULL THEN
        RAISE EXCEPTION '🔴 v17.35ب: دالّةٌ أخرى تقرأ رقم الهويّة وتنكسر بحذفه: % — لم يُغيَّر شيء', v_other;
    END IF;

    SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.store_verifications'::regclass
                      AND attname = 'owner_nid' AND NOT attisdropped) INTO v_col;
    IF v_col THEN
        EXECUTE 'SELECT count(*) FROM public.store_verifications WHERE owner_nid IS NOT NULL' INTO v_had;
    END IF;
    -- وبصمةُ كلِّ ما عداه: كلُّ صفٍّ بأعمدته كلِّها إلّا العمودَ المحذوف
    INSERT INTO _v1735b_n
    SELECT count(*), v_had, v_col,
           md5(COALESCE(string_agg((to_jsonb(v) - 'owner_nid')::text, E'\n' ORDER BY v.id), ''))
      FROM public.store_verifications v;
END
$before$;

-- ③ ربطُ صورة السجل — بلا هويّة
CREATE OR REPLACE FUNCTION public.merchant_set_verification_doc(p_owner_nid text DEFAULT NULL::text, p_doc_path text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_uid text; v_id text; v_status text;
BEGIN
    v_uid := (SELECT auth.uid())::text;
    IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED'); END IF;

    -- v17.35 — المعاملُ الأوّل يصل من تطبيقٍ مثبَّتٍ قديم فيُهمَل: رقمُ الهويّة لا يُطلب ولا يُحفظ.

    -- 🪤 والمسارُ يُفحص هنا أيضاً لا في التخزين وحده: الربطُ يكتب في جدولٍ
    --    آخر، فمسارٌ لمتجرٍ غيره يُسرّب مستنداً عند أوّل عرضٍ للأدمن.
    IF p_doc_path IS NULL OR split_part(p_doc_path, '/', 1) <> v_uid OR p_doc_path ~ '\.\.' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'PATH_INVALID');
    END IF;

    SELECT id, status INTO v_id, v_status
      FROM public.store_verifications
     WHERE store_id = v_uid
     ORDER BY submitted_at DESC NULLS LAST
     LIMIT 1;

    IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'NO_REQUEST'); END IF;
    -- 🔴 ولا يُعدَّل طلبٌ بُتَّ فيه: تغييرُ مستندٍ بعد القبول يُفرغ القرار من معناه.
    IF v_status NOT IN ('submitted', 'draft') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'NOT_OPEN');
    END IF;

    UPDATE public.store_verifications
       SET doc_path = p_doc_path
     WHERE id = v_id;

    RETURN jsonb_build_object('ok', true, 'id', v_id);
END
$function$;

-- ④ طابورُ المدير — بنصّه الحيّ إلّا سطرَ الهويّة
CREATE OR REPLACE FUNCTION public.admin_list_verifications(p_status text DEFAULT 'submitted'::text, p_limit integer DEFAULT 50, p_cursor timestamp with time zone DEFAULT NULL::timestamp with time zone, p_q text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_rows jsonb;
  -- v16.30 — مفتاحُ المعرّفات (رقمُ السجلّ · الجوّال) ومفتاحُ الأسماء، كلٌّ لبابه.
  v_key  text := public.taki_search_key(p_q);
  v_name text := NULLIF(public.taki_norm(COALESCE(p_q, '')), '');
BEGIN
  IF NOT public.taki_admin_perm('tab_verification') THEN
    RAISE EXCEPTION 'غير مصرّح' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_agg(x ORDER BY (x->>'submitted_at') DESC) INTO v_rows FROM (
    SELECT jsonb_build_object(
      'id', v.id, 'store_id', v.store_id, 'shop', u.shop, 'owner_name', u.name,
      'owner_phone', u.phone, 'owner_email', u.email,
      'doc_kind', v.doc_kind, 'doc_number', v.doc_number, 'claimed_name', v.claimed_name,
      'legal_name', v.legal_name, 'doc_expiry', v.doc_expiry, 'status', v.status,
      'reject_code', v.reject_code, 'admin_note', v.admin_note,
      'submitted_at', v.submitted_at, 'decided_at', v.decided_at,
             'doc_path',   v.doc_path,
      'dup_number', EXISTS (SELECT 1 FROM public.store_verifications d
                             WHERE d.id <> v.id AND d.status IN ('submitted','approved')
                               AND d.doc_kind = v.doc_kind
                               AND lower(btrim(d.doc_number)) = lower(btrim(v.doc_number))),
      'name_matches', (public.taki_norm(COALESCE(v.claimed_name,'')) = public.taki_norm(COALESCE(u.shop,'')))
    ) AS x
      FROM public.store_verifications v JOIN public.users u ON u.id = v.store_id
     WHERE (p_status IS NULL OR v.status = p_status)
       AND (p_cursor IS NULL OR v.submitted_at < p_cursor)
       AND (
         (v_key IS NULL AND v_name IS NULL)
         OR (v_key IS NOT NULL AND public.taki_search_key(v.doc_number) LIKE '%' || v_key || '%')
         OR (v_key IS NOT NULL AND public.taki_search_key(u.phone)      LIKE '%' || v_key || '%')
         OR (v_name IS NOT NULL AND public.taki_norm(COALESCE(u.shop,'') || ' ' || COALESCE(u.name,''))
             LIKE '%' || v_name || '%')
         OR (v_name IS NOT NULL AND public.taki_norm(COALESCE(v.claimed_name,'') || ' ' || COALESCE(v.legal_name,''))
             LIKE '%' || v_name || '%')
       )
     ORDER BY v.submitted_at DESC LIMIT GREATEST(1, LEAST(200, p_limit))
  ) s;
  RETURN jsonb_build_object('ok', true, 'rows', COALESCE(v_rows, '[]'::jsonb));
END
$function$;

-- ⑤ العمودُ وقيدُه، ثمّ إعادةُ بناء الجدول فلا يبقى الرقمُ في ملفّه
ALTER TABLE public.store_verifications DROP CONSTRAINT IF EXISTS store_verifications_owner_nid_chk;
ALTER TABLE public.store_verifications DROP COLUMN IF EXISTS owner_nid;
CLUSTER public.store_verifications USING store_verifications_pkey;
ALTER TABLE public.store_verifications SET WITHOUT CLUSTER;

-- ⑥ التحقّق — آخرُ كتلةٍ قبل التثبيت
DO $verify$
DECLARE v_bad text; v_n record; v_total bigint; v_md5 text;
BEGIN
    -- الدالّتان: الجسمُ هو المقصود، وما عداه كما كان
    SELECT string_agg(b.fn, ' · ') INTO v_bad
      FROM _v1735b b
      LEFT JOIN pg_proc p ON p.oid = CASE b.fn
               WHEN 'merchant_set_verification_doc' THEN to_regprocedure('public.merchant_set_verification_doc(text,text)')
               ELSE to_regprocedure('public.admin_list_verifications(text,integer,timestamptz,text)') END
     WHERE p.oid IS NULL
        OR md5(p.prosrc) IS DISTINCT FROM CASE b.fn WHEN 'merchant_set_verification_doc' THEN 'f11002b3a30e4cfd88bc2c1f94872a8d' ELSE 'ff5d7f023a7f3b236080b04512a1b1ed' END
        OR p.prosecdef <> b.prosecdef OR p.proowner <> b.proowner OR p.provolatile <> b.provolatile
        OR COALESCE(p.proacl::text, '(افتراضي)') <> b.acl
        OR p.proconfig::text IS DISTINCT FROM b.cfg;
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION '🔴 v17.35ب: دالّةٌ بعد الاستبدال ليست المقصودة أو تغيّر فيها غيرُ جسمها: % — أُلغي التغيير', v_bad;
    END IF;
    -- حِملٌ واحدٌ لكلٍّ منهما: ثانٍ يجعل النداءَ ملتبساً
    IF (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace
         AND proname IN ('merchant_set_verification_doc', 'admin_list_verifications')) <> 2 THEN
        RAISE EXCEPTION '🔴 v17.35ب: أكثرُ من نسخةٍ لإحدى الدالّتين — أُلغي التغيير';
    END IF;

    IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.store_verifications'::regclass
                  AND attname = 'owner_nid' AND NOT attisdropped) THEN
        RAISE EXCEPTION '🔴 v17.35ب: العمودُ ما زال قائماً — أُلغي التغيير';
    END IF;

    -- ولم يتغيّر غيرُه: الصفوفُ كلُّها بأعمدتها الباقية كما كانت
    SELECT * INTO v_n FROM _v1735b_n;
    SELECT count(*), md5(COALESCE(string_agg((to_jsonb(v) - 'owner_nid')::text, E'\n' ORDER BY v.id), ''))
      INTO v_total, v_md5
      FROM public.store_verifications v;
    IF v_total <> v_n.rows_total OR v_md5 <> v_n.rest_md5 THEN
        RAISE EXCEPTION '🔴 v17.35ب: تغيّر في طلبات التوثيق غيرُ رقم الهويّة — أُلغي التغيير';
    END IF;
END
$verify$;

-- ⑦ PostgREST يحفظ تواقيعَ الدوالّ عند إقلاعه: بلا هذا الطلب يردّ النداءَ بالصورة وحدها بـ«لا دالّةَ
--    بهذا الاسم» (PGRST202) حتى يُعاد تشغيلُه — قِيس. ويصله مع التثبيت لا قبله.
NOTIFY pgrst, 'reload schema';

-- ⑧ جدولُ النتيجة — للقراءة. أوّلُ سطرٍ اسمُ الخادم.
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
    SELECT 2, 'خانةُ رقم الهويّة',
           CASE WHEN (SELECT had_col FROM _v1735b_n) THEN 'حُذفت من القاعدة' ELSE 'محذوفةٌ من قبل' END, '✅'
    UNION ALL
    SELECT 3, 'أرقامُ هويّةٍ كانت محفوظةً ومُحيت', (SELECT had_nid::text FROM _v1735b_n), '—'
    UNION ALL
    SELECT 4, 'طلباتُ التوثيق (لم يتغيّر فيها غيرُ ذلك)', (SELECT rows_total::text FROM _v1735b_n), '✅'
    UNION ALL
    SELECT 5, 'طلباتٌ تحمل صورةَ السجل (باقيةٌ كما هي)',
           (SELECT count(*)::text FROM public.store_verifications WHERE doc_path IS NOT NULL), '✅'
  ) x
 ORDER BY x.ord;

COMMIT;
