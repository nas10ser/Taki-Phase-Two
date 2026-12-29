\set ON_ERROR_STOP on
-- ════════════════════════════════════════════════════════════════════════════
-- v17.52ب — كلُّ دالّةِ إدارةٍ بصلاحيّتها
-- ════════════════════════════════════════════════════════════════════════════
-- المديرُ الأعلى يفعل كلَّ شيء كما كان. والمساعدُ يفعل ما مُنح: `is_admin()` تعرف الدالّةَ التي نادتها من مكدّس النداء، وتسأل
-- `admin_rpc_permissions` عن صلاحيّتها. وهذه تُكمل الجدولَ بما أُضيف من دوالّ، وتجعل ما ليس فيه للمدير الأعلى وحده.
--
-- 🪤 الدالّةُ تُعرف من أقرب إطارٍ له صفٌّ في الجدول، من الداخل إلى الخارج: مشغّلٌ تُطلقه دالّةُ إدارةٍ يأخذ حكمَها.
-- 🪤 دالّةٌ بلغة SQL تُكتب في المكدّس بين علامتي تنصيصٍ وبلا قوس (`SQL function "x" statement 1`).
-- 🪤 والاسمُ يُقرأ من أوّل سطر الإطار: نصُّ جملةٍ في المكدّس قد يحمل كلاماً كتبه المستخدم.
-- 🪤 صفُّ شاشةٍ قديمٌ على دالّةٍ لها اليوم صلاحيّةُ فعلٍ يحلّ محلَّه صفُّ الفعل بعد أن يُحفظ، وما صفُّه لفعلٍ يبقى كما هو.
-- 🪤 و`*` تعني «أيّ مدير» (قائمةُ صلاحيّاته نفسِه).
-- ════════════════════════════════════════════════════════════════════════════

-- ⓪ حارسُ المختبر — هجرةُ إنتاج
DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
  END IF;
  IF to_regnamespace('taki_internal') IS NULL OR to_regclass('public.admin_rpc_permissions') IS NULL THEN RAISE EXCEPTION '🔴 v17.52ب: جدولُ الصلاحيّات غيرُ موجود.'; END IF;
END
$guard$;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL client_min_messages = warning;

-- النصّان كما كانا أو كما تكتبهما هذه الهجرة — ونصٌّ ثالثٌ على الخادم، ولو كان أحدث، يوقفها بلا تغيير.
DO $known$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure::text AS f, md5(p.prosrc) AS h FROM (VALUES
      ('public.is_admin(text)',          'c7a7849ffa2f3f3a3c7f585341799076', 'dc06a723312f4546783dc2f40c89249c'),
      ('public._admin_require_ctx()',    'a44717f04a76f7425570f2214a433ea5', 'e812351ac3932b1ece14c5cbb47c8647')) x(sig, was, now) JOIN pg_proc p ON p.oid = to_regprocedure(x.sig)
            WHERE md5(p.prosrc) NOT IN (x.was, x.now)
  LOOP RAISE EXCEPTION '🔴 v17.52ب: نصُّ % غيرُ المعروف (%)', r.f, r.h; END LOOP;
END
$known$;

-- NULL = لا دالّةَ إدارةٍ في المكدّس · {} = دالّةُ إدارةٍ بلا صفّ (للمدير الأعلى) · وإلّا يكفي واحدٌ منها.
CREATE OR REPLACE FUNCTION taki_internal.admin_ctx_perms(p_ctx text)
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
  WITH f AS (
    SELECT m.n, m.a[1] AS fn
      FROM regexp_matches(p_ctx, '^(?:PL/pgSQL|SQL) function "?(?:[a-z_][a-z0-9_]*\.)?([a-z_][a-z0-9_]*)"?[( ]', 'gn') WITH ORDINALITY m(a, n)
     WHERE m.a[1] NOT IN ('is_admin', '_admin_require_ctx')
  ), hit AS (
    SELECT f.n, r.required_perm FROM f JOIN public.admin_rpc_permissions r ON r.rpc_name = f.fn
  )
  SELECT COALESCE((SELECT array_agg(h.required_perm) FROM hit h WHERE h.n = (SELECT min(n) FROM hit)),
                  CASE WHEN EXISTS (SELECT 1 FROM f WHERE f.fn LIKE 'admin\_%') THEN '{}'::text[] END)
$fn$;
REVOKE ALL ON FUNCTION taki_internal.admin_ctx_perms(text) FROM PUBLIC, anon, authenticated, service_role;
-- 🪤 الدالّتان اللتان تناديانها تعملان بصلاحيّة مالكهما، وليس مالكَها: بلا هذا يُردّ المساعدُ من كلّ دالّة.
DO $owner$
DECLARE r record;
BEGIN
  FOR r IN SELECT DISTINCT pg_get_userbyid(p.proowner) AS o FROM pg_proc p WHERE p.oid IN ('public.is_admin(text)'::regprocedure, 'public._admin_require_ctx()'::regprocedure)
  LOOP
    EXECUTE format('GRANT USAGE ON SCHEMA taki_internal TO %I', r.o);
    EXECUTE format('GRANT EXECUTE ON FUNCTION taki_internal.admin_ctx_perms(text) TO %I', r.o);
  END LOOP;
END
$owner$;

CREATE OR REPLACE FUNCTION public.is_admin(uid text DEFAULT NULL::text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_super boolean;
  v_perms text[];
  v_ctx   text;
  v_reqs  text[];
BEGIN
  SELECT COALESCE(u.is_super_admin, false), COALESCE(u.admin_permissions, '{}'::text[]) INTO v_super, v_perms
    FROM public.users u WHERE u.id = COALESCE(uid, auth.uid()::text) AND u.user_type = 'admin' AND u.deleted_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_super THEN RETURN true; END IF;
  GET DIAGNOSTICS v_ctx = PG_CONTEXT;
  v_reqs := taki_internal.admin_ctx_perms(v_ctx);
  RETURN v_reqs IS NULL OR '*' = ANY(v_reqs) OR v_perms && v_reqs;
END;
$function$;

CREATE OR REPLACE FUNCTION public._admin_require_ctx()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_super boolean;
  v_perms text[];
  v_ctx   text;
  v_reqs  text[];
BEGIN
  SELECT COALESCE(u.is_super_admin, false), COALESCE(u.admin_permissions, '{}'::text[]) INTO v_super, v_perms
    FROM public.users u WHERE u.id = auth.uid()::text AND u.user_type = 'admin' AND u.deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'forbidden: admin required' USING ERRCODE = '42501'; END IF;
  IF v_super THEN RETURN; END IF;
  GET DIAGNOSTICS v_ctx = PG_CONTEXT;
  v_reqs := taki_internal.admin_ctx_perms(v_ctx);
  IF v_reqs IS NULL OR '*' = ANY(v_reqs) OR v_perms && v_reqs THEN RETURN; END IF;
  RAISE EXCEPTION 'forbidden: this account does not have any of the % permissions', v_reqs USING ERRCODE = '42501';
END;
$function$;

-- ═══ دوالُّ كانت تكتفي بأن المنادي مدير: تُقاس بالصلاحيّة كغيرها ═══
-- النصُّ الحيُّ يُعدَّل في موضعه وحده: بصمةٌ قبله وبصمةٌ بعده، وما اختلف عن المعروف يوقف الهجرة.
DO $gates$
DECLARE r record; v_oid oid; v_def text; i int;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public.admin_update_user(text,jsonb)', '4056b62c5cd7f364057586d97ed16c9e', '1da4bd83ce97568c47dbfc49167dedf9', ARRAY[
$a$    v_caller_role TEXT;
    v_caller_id TEXT;
BEGIN
    v_caller_id := auth.uid()::text;
    SELECT user_type INTO v_caller_role FROM public.users WHERE id = v_caller_id;
    IF v_caller_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Admin only';
    END IF;
$a$], ARRAY[
$b$    v_caller_id TEXT;
BEGIN
    PERFORM public._admin_require_ctx();
    v_caller_id := auth.uid()::text;
$b$]),
    ('public.update_rating(text,integer,text)', 'b7f833365716ddfa91f9d637ec487030', '0379a64ac313d0ea83997fe7dd981c2f', ARRAY[
$a$IF v_owner <> v_uid AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_uid AND u.user_type = 'admin') THEN$a$], ARRAY[
$b$IF v_owner <> v_uid THEN$b$]),
    ('public.delete_rating(text)', '0168a6a5a1748472d92dca1e10cba0c6', '9be8bbb6e9f97e8812f35a1121f3cd8a', ARRAY[
$a$NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_uid AND u.user_type='admin')$a$], ARRAY[
$b$NOT public.taki_admin_perm('action_delete_deals')$b$]),
    ('public.set_rating_reply(text,text)', 'c30785f37c3d823787c14f188797934c', '03924dc7471e65f33482122fa403d3a9', ARRAY[
$a$(or an admin) can reply$a$, $a$NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_uid AND u.user_type='admin')$a$], ARRAY[
$b$(or the platform owner) can reply$b$, $b$NOT public.is_super_admin()$b$]),
    ('public.get_live_stats(integer)', 'f697c6a4b1de62af14650caa92c64c62', 'cc7de37fc9f596f8d41a8f4ef2522878', ARRAY[
$a$    v_caller_role TEXT;
$a$, $a$    SELECT user_type INTO v_caller_role FROM users WHERE id = auth.uid()::text;
    IF v_caller_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Admin only';
    END IF;
$a$, $a$(SELECT COALESCE(SUM(p.monthly), 0)::NUMERIC FROM taki_internal.paying_stores p),$a$], ARRAY[
$b$$b$, $b$    PERFORM public._admin_require_ctx();
$b$, $b$CASE WHEN public.taki_admin_perm('action_view_finance')
                               THEN (SELECT COALESCE(SUM(p.monthly), 0)::NUMERIC FROM taki_internal.paying_stores p) END,$b$]),
    ('public.get_recent_activity(integer)', 'c007114ecc66c04754b250b48b7f1de1', 'f78abded15a5dec17dc8cb3a26fa7f4b', ARRAY[
$a$DECLARE
    v_caller_role TEXT;
BEGIN
    -- 🪤 `u.user_type` مؤهَّلاً: بلا التأهيل يلتبس بعمود الإخراج فتفشل الدالة
    --    كلّها — وهو ما كان يحدث.
    SELECT u.user_type INTO v_caller_role
      FROM public.users u
     WHERE u.id = auth.uid()::text;

    IF v_caller_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Admin only';
    END IF;
$a$], ARRAY[
$b$BEGIN
    PERFORM public._admin_require_ctx();
$b$]),
    ('public.get_bookings_timeline(timestamp with time zone,timestamp with time zone,text)', '19fb3bdeb2476f43b0fcf2507ad24016', '57c49e4172bb85800435860e35878b5b', ARRAY[
$a$    v_caller_role TEXT;
$a$, $a$    SELECT user_type INTO v_caller_role FROM users WHERE id = auth.uid()::text;
    IF v_caller_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Admin only';
    END IF;
$a$], ARRAY[
$b$$b$, $b$    PERFORM public._admin_require_ctx();
$b$]),
    ('public.get_deal_funnel(text,timestamp with time zone,timestamp with time zone)', 'a6368032e7ca54da1827bb027c5041a5', 'c2c5567f35a2e674ed09c6e10ee45b12', ARRAY[
$a$    v_caller_role TEXT;
$a$, $a$    SELECT user_type INTO v_caller_role FROM users WHERE id = auth.uid()::text;
    IF auth.uid()::text <> v_store_id AND v_caller_role <> 'admin' THEN
$a$], ARRAY[
$b$$b$, $b$    IF auth.uid()::text IS DISTINCT FROM v_store_id AND NOT public.taki_admin_perm('tab_analytics') THEN
$b$]),
    ('public.get_store_daily(text,integer)', '972f10cfdc326145c769098fc94831f2', '86772c688e78de5197e42c7409ca2640', ARRAY[
$a$DECLARE
    v_caller_role TEXT;
BEGIN
    SELECT user_type INTO v_caller_role FROM users WHERE id = auth.uid()::text;
    IF auth.uid()::text <> p_store_id AND v_caller_role <> 'admin' THEN
$a$], ARRAY[
$b$BEGIN
    IF auth.uid()::text IS DISTINCT FROM p_store_id AND NOT public.taki_admin_perm('tab_analytics') THEN
$b$]),
    ('public.get_store_funnel(text,timestamp with time zone,timestamp with time zone)', 'e158f9b02c032101d7fe18a3b750f8d6', '4c1beca1fe533f74ea5fd939a469fbf7', ARRAY[
$a$DECLARE
    v_caller_role TEXT;
BEGIN
    -- The owning seller and admins can run this.
    SELECT user_type INTO v_caller_role FROM users WHERE id = auth.uid()::text;
    IF auth.uid()::text <> p_store_id AND v_caller_role <> 'admin' THEN
$a$], ARRAY[
$b$BEGIN
    -- The owning seller, or an admin who holds the analytics permission.
    IF auth.uid()::text IS DISTINCT FROM p_store_id AND NOT public.taki_admin_perm('tab_analytics') THEN
$b$]),
    ('public.admin_set_store_delivery(text,boolean,text)', 'ac3d1d08db895341bb727ef63ab549c7', '283fd969ca611a96df1dc19851dca6d4', ARRAY[
$a$IF NOT public.taki_admin_perm('tab_sellers') THEN$a$], ARRAY[
$b$IF NOT (public.taki_admin_perm('tab_sellers') OR public.taki_admin_perm('tab_delivery')) THEN$b$])
  ) x(sig, was, now, old, new)
  LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN RAISE EXCEPTION '🔴 v17.52ب: % غيرُ موجودة', r.sig; END IF;
    CONTINUE WHEN (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = v_oid) = r.now;
    IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = v_oid) <> r.was THEN
      RAISE EXCEPTION '🔴 v17.52ب: نصُّ % غيرُ المعروف (%)', r.sig, (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = v_oid);
    END IF;
    v_def := pg_get_functiondef(v_oid);
    FOR i IN 1 .. array_length(r.old, 1) LOOP
      IF (length(v_def) - length(replace(v_def, r.old[i], ''))) <> length(r.old[i]) THEN RAISE EXCEPTION '🔴 v17.52ب: موضعُ التعديل % في % ليس واحداً', i, r.sig; END IF;
      v_def := replace(v_def, r.old[i], r.new[i]);
    END LOOP;
    EXECUTE v_def;
    IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = v_oid) <> r.now THEN RAISE EXCEPTION '🔴 v17.52ب: نصُّ % بعد التعديل غيرُ المقصود (%)', r.sig, (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = v_oid); END IF;
  END LOOP;
END
$gates$;

-- ═══ أرقامُ متجرٍ بعينه في شاشة «تحليلات متجر» ═══
-- `seller_order_stats` تحسب لصاحب الجلسة: فكان المديرُ يختار متجراً ويقرأ أرقامَ حسابه هو. والحسابُ واحدٌ لا نسختان:
-- تُنادى دالّتا التاجر (أرقامُه ورأيُ مشتريه) بهويّته ثمّ تعود هويّةُ المنادي. وهويّةٌ لم تتبدّل توقف النداءَ بدل أن تعرض أرقامَ غيره.
CREATE OR REPLACE FUNCTION public.admin_store_order_stats(p_store_id text, p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog', 'pg_temp'
AS $fn$
DECLARE
  v_mine constant text := COALESCE(current_setting('request.jwt.claims', true), '');
  v_out  jsonb;
BEGIN
  PERFORM public._admin_require_ctx();
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_store_id AND u.user_type <> 'buyer') THEN
    RAISE EXCEPTION 'STORE_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', p_store_id, 'role', 'authenticated')::text, true);
  IF auth.uid()::text IS DISTINCT FROM p_store_id THEN RAISE EXCEPTION 'STORE_IDENTITY_NOT_SET'; END IF;
  v_out := public.seller_order_stats(p_days) || jsonb_build_object('feedback', public.merchant_feedback_summary());
  PERFORM set_config('request.jwt.claims', v_mine, true);
  RETURN v_out;
END
$fn$;
REVOKE ALL ON FUNCTION public.admin_store_order_stats(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_store_order_stats(text, integer) TO authenticated, service_role;

-- وقائمةُ المتاجر في الشاشة نفسِها: ما تعرضه وحده — الاسمُ والحالة.
CREATE OR REPLACE FUNCTION public.admin_store_list(p_query text DEFAULT '', p_limit integer DEFAULT 25)
 RETURNS TABLE(id text, shop text, name text, is_suspended boolean)
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog', 'pg_temp'
AS $fn$
DECLARE
  v_q constant text := btrim(COALESCE(public.taki_norm(p_query), ''));
BEGIN
  PERFORM public._admin_require_ctx();
  RETURN QUERY
  SELECT u.id, u.shop, u.name, COALESCE(u.is_suspended, false)
    FROM public.users u
   WHERE u.user_type = 'seller' AND u.deleted_at IS NULL
     AND (v_q = '' OR position(v_q IN COALESCE(public.taki_norm(u.shop), '')) > 0 OR position(v_q IN COALESCE(public.taki_norm(u.name), '')) > 0)
   ORDER BY u.created_at DESC, u.id
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100);
END
$fn$;
REVOKE ALL ON FUNCTION public.admin_store_list(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_store_list(text, integer) TO authenticated, service_role;

-- دالّةٌ حلّ محلَّها إيقافُ الحساب (`admin_suspend_account`) ولا يناديها شيء: لا تُنادى من خارج الخادم.
DO $unused$
BEGIN
  IF to_regprocedure('public.admin_soft_delete_user(text)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.admin_soft_delete_user(text) FROM PUBLIC, anon, authenticated;
  END IF;
END
$unused$;

-- ═══ الجدول: دالّةٌ ⇒ صلاحيّةُ الشاشة التي تناديها ═══
CREATE TEMP TABLE v1752_map ON COMMIT DROP AS
SELECT btrim(f) AS fn, x.perm FROM (VALUES
  ('*',                        'admin_my_permissions'),
  ('tab_overview',             'admin_visitor_overview get_live_stats get_recent_activity'),
  ('tab_analytics',            'admin_activity_heatmap admin_ai_analyst admin_ai_custom admin_ai_funnel admin_ai_hours admin_ai_matrix admin_ai_pulse2 admin_ai_seller_competitors
                                admin_ai_seller_report admin_authenticity_stats admin_booking_funnel admin_bot_analytics admin_browse_no_book admin_category_funnel admin_churned_subscribers
                                admin_daily_metrics admin_first_members admin_geo_insights admin_geographic_breakdown admin_lookup_by_date admin_lookup_by_month admin_lookup_by_year admin_range_summary
                                admin_referral_stats admin_retention_curve admin_revenue_forecast admin_store_list admin_store_order_stats admin_subscription_growth admin_subscription_lifecycle admin_subscription_timeline
                                admin_top_activity admin_top_buyers admin_top_sellers admin_user_cohorts get_bookings_timeline get_live_stats get_recent_activity'),
  ('action_view_finance',      'admin_gmv_monthly admin_investor_kpis admin_mrr_monthly resolve_booking_refund'),
  ('tab_reports',              'admin_delete_flag admin_delete_warning admin_list_complaints admin_list_reports admin_list_warned_users admin_moderation_flags admin_moderation_overview
                                admin_reports_summary admin_set_complaint_due admin_set_complaint_status admin_set_flag_status admin_set_report_status admin_suspended_accounts admin_user_warnings'),
  ('action_manage_users',      'admin_apply_subscription admin_set_booking_ban admin_suspend_account admin_update_user'),
  ('action_moderate_messages', 'admin_delete_message admin_warn_user'),
  ('tab_messages',             'admin_get_thread_messages admin_list_message_threads'),
  ('action_manage_sponsors',   'admin_list_sponsors admin_remove_sponsor admin_set_sponsor'),
  ('action_manage_campaigns',  'admin_broadcast_notification admin_campaign_audience admin_notify_user broadcast_campaign'),
  ('tab_contests',             'admin_custom_draw admin_custom_draw_preview admin_reset_contest_winners admin_set_prize_delivered draw_contest_winners'),
  ('tab_delivery',             'admin_delivery_orders admin_delivery_overview admin_delivery_stores delivery_track_get'),
  ('tab_tools',                'admin_delete_location admin_list_platform_settings admin_test_message_event admin_upsert_location get_recent_activity'),
  ('tab_launch',               'admin_health_check admin_launch_audit admin_list_gateways admin_list_payment_attempts admin_payment_gateway_status admin_payment_log admin_payment_log_export
                                admin_payment_log_stats admin_set_gateway_blocked admin_system_health admin_vat_status_summary
                                get_bookings_timeline get_live_stats get_recent_activity'),
  ('tab_sellers',              'admin_list_store_name_requests admin_resolve_store_name admin_search_users admin_sync_package_limits'),
  ('tab_buyers',               'admin_search_users lookup_booking_by_code'),
  ('tab_admins',               'admin_search_users')
) x(perm, fns), regexp_split_to_table(x.fns, '\s+') f;

-- صفوفٌ كُتبت قبل أن يكون للأفعال صلاحيّاتُها تُوحَّد مع ما تقوله لوحةُ الإدارة اليوم: تُحفظ ثمّ يحلّ محلَّها صفُّ الفعل.
WITH old_rows AS (
  DELETE FROM public.admin_rpc_permissions r
   WHERE r.required_perm LIKE 'tab\_%'
     AND EXISTS (SELECT 1 FROM v1752_map m WHERE m.fn = r.rpc_name AND m.perm LIKE 'action\_%')
  RETURNING r.*
), kept AS (
  INSERT INTO public.taki_restore_copies (source, kind, payload)
  SELECT 'v17.52', 'admin_rpc_permissions', to_jsonb(o) FROM old_rows o
  RETURNING payload ->> 'rpc_name' AS fn
)
SELECT set_config('taki.v1752b_old', (SELECT COALESCE(string_agg(DISTINCT fn, ' '), 'لا شيء') FROM kept), true);

-- وما صفُّه لشاشةٍ يُضاف إليه ما يناديه من شاشاتٍ أخرى. وما صفُّه لفعلٍ يبقى كما هو.
INSERT INTO public.admin_rpc_permissions (rpc_name, required_perm, note)
SELECT m.fn, m.perm, 'v17.52' FROM v1752_map m
 WHERE EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = m.fn)
   AND NOT EXISTS (SELECT 1 FROM public.admin_rpc_permissions r WHERE r.rpc_name = m.fn AND r.required_perm NOT LIKE 'tab\_%')
ON CONFLICT (rpc_name, required_perm) DO NOTHING;
SELECT set_config('taki.v1752b_new', (SELECT count(*)::text FROM public.admin_rpc_permissions WHERE note = 'v17.52'), true);

-- ═══ لا تُثبَّت قبل أن تُرى تعمل على هذا الخادم ═══
DO $verify$
DECLARE
  v_id    text;
  v_admin text;
  v_out   text;
  v_need  text[];
  v_free  text[];
  v_try   record;
  v_store text;
BEGIN
  SELECT u.id INTO v_admin FROM public.users u WHERE u.user_type = 'admin' AND u.deleted_at IS NULL AND COALESCE(u.is_super_admin, false) AND u.id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' ORDER BY u.id LIMIT 1;
  IF v_admin IS NULL OR NOT public.is_admin(v_admin) THEN RAISE EXCEPTION '🔴 v17.52ب: المديرُ الأعلى لم يُعرف'; END IF;
  SELECT u.id INTO v_id FROM public.users u WHERE u.user_type = 'buyer' AND u.deleted_at IS NULL AND u.id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' ORDER BY u.id LIMIT 1;
  IF v_id IS NOT NULL AND public.is_admin(v_id) THEN RAISE EXCEPTION '🔴 v17.52ب: مشترٍ عُدّ مديراً'; END IF;
  IF taki_internal.admin_ctx_perms(E'PL/pgSQL function is_admin(text) line 9 at GET DIAGNOSTICS\nSQL expression "NOT public.is_admin()"\nPL/pgSQL function admin_payment_log(date) line 3 at IF') IS NULL
     OR taki_internal.admin_ctx_perms(E'PL/pgSQL function is_admin(text) line 9\nSQL function "admin_suspended_accounts" statement 1') IS NULL
     OR taki_internal.admin_ctx_perms('PL/pgSQL function admin_not_in_the_table(text) line 3 at IF') IS DISTINCT FROM '{}'::text[]
     OR taki_internal.admin_ctx_perms(E'PL/pgSQL function is_admin(text) line 9 at GET DIAGNOSTICS') IS NOT NULL
     OR taki_internal.admin_ctx_perms(E'SQL statement "SELECT \'function admin_my_permissions(\'"\nPL/pgSQL function admin_not_in_the_table(text) line 3 at IF') IS DISTINCT FROM '{}'::text[] THEN
    RAISE EXCEPTION '🔴 v17.52ب: الدالّةُ لا تُعرف من مكدّس النداء';
  END IF;

  IF EXISTS (SELECT 1 FROM v1752_map m JOIN public.admin_rpc_permissions r ON r.rpc_name = m.fn AND r.required_perm LIKE 'tab\_%'
              WHERE m.perm LIKE 'action\_%')
     OR EXISTS (SELECT 1 FROM v1752_map m JOIN pg_proc p ON p.pronamespace = 'public'::regnamespace AND p.proname = m.fn
              WHERE NOT EXISTS (SELECT 1 FROM public.admin_rpc_permissions r WHERE r.rpc_name = m.fn AND (r.required_perm = m.perm OR r.required_perm NOT LIKE 'tab\_%'))) THEN
    RAISE EXCEPTION '🔴 v17.52ب: الجدولُ لا يطابق ما تقوله لوحةُ الإدارة';
  END IF;

  IF has_function_privilege('anon', 'public.admin_store_order_stats(text,integer)', 'EXECUTE') OR has_function_privilege('anon', 'public.admin_store_list(text,integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', to_regprocedure('public.admin_soft_delete_user(text)'), 'EXECUTE') THEN
    RAISE EXCEPTION '🔴 v17.52ب: دالّةٌ يناديها من لا تخصّه';
  END IF;
  -- قائمةُ المتاجر كما يطلبها المديرُ الأعلى: المتاجرُ كلُّها حتى سقف القائمة.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  IF (SELECT count(*) FROM public.admin_store_list('', 100)) IS DISTINCT FROM (SELECT LEAST(count(*), 100) FROM public.users u WHERE u.user_type = 'seller' AND u.deleted_at IS NULL) THEN
    RAISE EXCEPTION '🔴 v17.52ب: قائمةُ المتاجر عند المدير ليست المتاجرَ كلَّها';
  END IF;
  PERFORM set_config('request.jwt.claims', '', true);

  -- أرقامُ أكثر متجرٍ طلباتٍ كما يطلبها المديرُ الأعلى: طلباتُ ذلك المتجر كلُّها، والهويّةُ بعدها هويّتُه.
  SELECT b.store_id INTO v_store FROM public.bookings b JOIN public.users u ON u.id = b.store_id AND u.user_type <> 'buyer'
   GROUP BY b.store_id ORDER BY (b.store_id = v_admin), count(*) DESC, b.store_id LIMIT 1;
  IF v_store IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    IF (public.admin_store_order_stats(v_store, 30) -> 'lifetime' ->> 'all_orders')::bigint IS DISTINCT FROM (SELECT count(*) FROM public.bookings b WHERE b.store_id = v_store)
       OR auth.uid()::text IS DISTINCT FROM v_admin THEN
      RAISE EXCEPTION '🔴 v17.52ب: أرقامُ المتجر عند المدير ليست أرقامَه';
    END IF;
    PERFORM set_config('request.jwt.claims', '', true);
  END IF;

  -- مساعدٌ حقيقيٌّ يُجرَّب بهويّته: يفتح ما مُنح ويُردّ عن غيره، ثمّ يتراجع كلُّ شيء.
  IF v_id IS NULL THEN
    PERFORM set_config('taki.v1752b_try', 'لا مشتريَ يُجرَّب عليه', true);
    RETURN;
  END IF;
  BEGIN
    v_need := ARRAY(SELECT DISTINCT r.required_perm FROM public.admin_rpc_permissions r WHERE r.rpc_name IN ('admin_suspended_accounts', 'admin_list_reports'));
    UPDATE public.users SET user_type = 'admin', is_super_admin = false, admin_permissions = v_need WHERE id = v_id;
    IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = v_id AND user_type = 'admin' AND NOT is_super_admin AND admin_permissions = v_need) THEN
      RAISE EXCEPTION '🔴 v17.52ب: لم يُكتب مساعدُ التجربة';
    END IF;
    v_free := ARRAY(SELECT p.rpc_name FROM public.admin_rpc_permissions p WHERE p.required_perm = ANY(v_need));
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_id, true);
    SET LOCAL ROLE authenticated;
    IF public.admin_suspended_accounts() IS NULL THEN RAISE EXCEPTION '🔴 v17.52ب: مساعدٌ رُدّ عمّا مُنح'; END IF;
    PERFORM * FROM public.admin_list_reports() LIMIT 1;
    FOR v_try IN SELECT * FROM (VALUES
        ('admin_payment_log_stats', 'SELECT count(*) FROM public.admin_payment_log_stats()'),
        ('admin_update_user',       'SELECT public.admin_update_user($1, ''{}''::jsonb)'),
        ('admin_store_order_stats', 'SELECT public.admin_store_order_stats($1, 30)'),
        ('admin_store_list',        'SELECT count(*) FROM public.admin_store_list($1, 5)'),
        ('get_live_stats',          'SELECT public.get_live_stats(5)')) x(fn, q)
    LOOP
      CONTINUE WHEN v_try.fn = ANY(v_free);
      BEGIN
        EXECUTE v_try.q USING v_id;
        v_out := v_try.fn;
      EXCEPTION WHEN insufficient_privilege OR raise_exception THEN v_out := NULL;
      END;
      IF v_out IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.52ب: مساعدٌ وصل إلى ما لم يُمنح (%)', v_out; END IF;
    END LOOP;
    RESET ROLE;
    RAISE EXCEPTION USING ERRCODE = 'T1752', MESSAGE = 'تراجع';
  EXCEPTION WHEN SQLSTATE 'T1752' THEN NULL;
  END;
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.users WHERE id = v_id AND user_type = 'admin') THEN RAISE EXCEPTION '🔴 v17.52ب: بقي من التجربة أثر'; END IF;
  PERFORM set_config('taki.v1752b_try', 'مساعدٌ فتح ما مُنح ورُدّ عن غيره، ثمّ تراجع كلُّ شيء', true);
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'دوالُّ إدارةٍ في الجدول', (SELECT count(DISTINCT rpc_name)::text FROM public.admin_rpc_permissions)),
  (2, 'أُضيفت الآن', current_setting('taki.v1752b_new', true)),
  (2, 'وُحّدت صفوفُها القديمة', current_setting('taki.v1752b_old', true)),
  (3, 'للمدير الأعلى وحده (بلا صفّ)', (SELECT COALESCE(string_agg(DISTINCT p.proname, ' '), 'لا شيء') FROM pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'admin\_%' AND p.prosrc ~ '(\mis_admin\s*\(|_admin_require_ctx)'
          AND NOT EXISTS (SELECT 1 FROM public.admin_rpc_permissions r WHERE r.rpc_name = p.proname))),
  (4, 'دوالُّ إدارةٍ لا تسأل عن الصلاحيّة', (SELECT COALESCE(string_agg(DISTINCT p.proname, ' '), 'لا شيء') FROM pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND p.proname LIKE 'admin\_%' AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
          AND p.prosrc !~ '\m(is_admin|_admin_require_ctx|taki_admin_perm|has_admin_permission|is_super_admin|taki_admin_finance)\s*\(')),
  (5, 'مساعدون', (SELECT count(*)::text FROM public.users WHERE user_type = 'admin' AND deleted_at IS NULL AND NOT COALESCE(is_super_admin, false))),
  (6, 'تجربةٌ على هذا الخادم', current_setting('taki.v1752b_try', true))
) r(n, "البند", "القيمة") ORDER BY n, "البند";

COMMIT;
