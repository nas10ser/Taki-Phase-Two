-- ═══════════════════════════════════════════════════════════════════════════
-- JEDDAH_v16_71_visitor_overview.sql
-- نظرةٌ عامّةٌ بمدى زمنيٍّ يختاره ناصر — زوّارٌ ومسجَّلون
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 طلبُ ناصر (٢ ديسمبر ٢٠٢٦): «أريد تحديثَ النظرة العامّة يشمل الزوّارَ
--    المسجَّلين في الموقع وغيرَ المسجَّلين، وإحصاءً بالوقت الذي أختاره أو
--    الساعة أو عدد الأيّام الذي أضيفه».
--
-- 🪤 والمصدرُ `site_sessions` لا `user_sessions`: الثاني **للمسجَّلين وحدهم**
--    (صفٌّ واحدٌ فيه اليوم)، والأوّل يحمل الزائرَ أيضاً — `user_id IS NULL`
--    هو الزائر. قِيس: ١٢٠٣ جلسة · ٩٩٥ زائراً · ٢٠٨ بحساب.
--
-- 🪤 ويُفصل **التطبيقُ عن المتصفّح** بعمود `is_pwa`: تطبيقا المتجرين
--    يفتحان بوضعٍ مستقلّ، فهما ما يُحتسب «من التطبيق». وهذا أقربُ ما تملكه
--    القاعدةُ — **وعددُ التنزيلات نفسُه لا تعرفه قاعدتُنا إطلاقاً**، إنما
--    يعرفه المتجران وحدهما (تقاريرُ أبل وقوقل)، فلا يُخترع هنا رقم.

DO $guard$
BEGIN
  IF coalesce(obj_description('public'::regnamespace,'pg_namespace'),'') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION 'STOP: هذه قاعدةُ المختبر (طوكيو). الهجرةُ تُعتمد على جدة.';
  END IF;
END $guard$;

DROP FUNCTION IF EXISTS public.admin_visitor_overview(integer);
CREATE FUNCTION public.admin_visitor_overview(p_hours integer DEFAULT 24)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
DECLARE
  v_h  integer;
  v_at timestamptz;
  v_prev timestamptz;
  r jsonb;
BEGIN
  -- 🪤 الحارسُ أوّلاً: `taki_admin_perm` تسأل صفَّ المستخدم مباشرةً، ولا
  --    تُستعمل `is_admin()` (ترجع TRUE لأيّ أدمن من داخل RLS — درس v14.38).
  IF NOT public.taki_admin_perm('tab_overview') THEN
    RAISE EXCEPTION 'غيرُ مصرَّح' USING ERRCODE = 'P0001';
  END IF;

  -- 🪤 المدى يُقصّ: ساعةٌ على الأقلّ وسنةٌ على الأكثر. ومدىً بلا سقفٍ يمسح
  --    الجدولَ كلَّه على نواةٍ واحدة كلَّما فُتحت اللوحة.
  v_h := GREATEST(1, LEAST(COALESCE(p_hours, 24), 24 * 366));
  v_at   := now() - make_interval(hours => v_h);
  v_prev := now() - make_interval(hours => v_h * 2);

  SELECT jsonb_build_object(
    'hours', v_h,
    'since', v_at,
    -- ── الزيارات ────────────────────────────────────────────────────────
    'sessions',        (SELECT count(*)::int FROM site_sessions WHERE started_at > v_at),
    'guests',          (SELECT count(*)::int FROM site_sessions WHERE started_at > v_at AND user_id IS NULL),
    'signed_sessions', (SELECT count(*)::int FROM site_sessions WHERE started_at > v_at AND user_id IS NOT NULL),
    'signed_people',   (SELECT count(DISTINCT user_id)::int FROM site_sessions WHERE started_at > v_at AND user_id IS NOT NULL),
    'from_app',        (SELECT count(*)::int FROM site_sessions WHERE started_at > v_at AND is_pwa),
    'from_web',        (SELECT count(*)::int FROM site_sessions WHERE started_at > v_at AND NOT COALESCE(is_pwa,false)),
    'booked_sessions', (SELECT count(*)::int FROM site_sessions WHERE started_at > v_at AND COALESCE(booked,false)),
    -- ── الحسابات والطلبات في نفس المدى ─────────────────────────────────
    'new_accounts',    (SELECT count(*)::int FROM users WHERE created_at > v_at AND deleted_at IS NULL),
    'new_buyers',      (SELECT count(*)::int FROM users WHERE created_at > v_at AND deleted_at IS NULL AND user_type='buyer'),
    'new_sellers',     (SELECT count(*)::int FROM users WHERE created_at > v_at AND deleted_at IS NULL AND user_type='seller'),
    'bookings',        (SELECT count(*)::int FROM bookings WHERE created_at > v_at),
    -- ── المدى السابقُ المساوي، للمقارنة ────────────────────────────────
    'prev_sessions',   (SELECT count(*)::int FROM site_sessions WHERE started_at > v_prev AND started_at <= v_at),
    'prev_accounts',   (SELECT count(*)::int FROM users WHERE created_at > v_prev AND created_at <= v_at AND deleted_at IS NULL),
    -- ── الإجماليُّ منذ البداية (لا يتأثّر بالمدى) ───────────────────────
    'total_accounts',  (SELECT count(*)::int FROM users WHERE deleted_at IS NULL),
    'total_sessions',  (SELECT count(*)::int FROM site_sessions),
    -- ── من أين جاؤوا ───────────────────────────────────────────────────
    'channels', (SELECT COALESCE(jsonb_object_agg(c, n), '{}'::jsonb) FROM (
        SELECT COALESCE(NULLIF(channel,''),'مباشر') AS c, count(*)::int AS n
          FROM site_sessions WHERE started_at > v_at
         GROUP BY 1 ORDER BY 2 DESC LIMIT 8) t),
    'devices', (SELECT COALESCE(jsonb_object_agg(d, n), '{}'::jsonb) FROM (
        SELECT COALESCE(NULLIF(device,''),'غير معروف') AS d, count(*)::int AS n
          FROM site_sessions WHERE started_at > v_at
         GROUP BY 1 ORDER BY 2 DESC LIMIT 6) t)
  ) INTO r;
  RETURN r;
END $fn$;

REVOKE ALL ON FUNCTION public.admin_visitor_overview(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_visitor_overview(integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_visitor_overview(integer) TO authenticated, service_role;

-- ── تحقّقٌ يرفع استثناءً (جدولُ ✅/❌ وحده لا يُفشل psql) ────────────────────
DO $v$
DECLARE acl text;
BEGIN
  SELECT COALESCE(array_to_string(proacl::text[], ' | '), 'default') INTO acl
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='admin_visitor_overview';
  IF acl = 'default' OR acl LIKE '%anon=%' THEN
    RAISE EXCEPTION 'FAIL: الدالّةُ بلا ACL صريح أو ممنوحةٌ لـanon: %', acl;
  END IF;
  -- 🪤 ولا يُختبر «هل تعمل؟» من psql: الجلسةُ بلا `auth.uid()` فيرفضها
  --    الحارسُ عند الباب — وذاك سلوكٌ صحيح لا عطل (درس v14.96/v15.00).
  BEGIN
    PERFORM public.admin_visitor_overview(24);
    RAISE EXCEPTION 'FAIL: مرّت بلا هويّةِ أدمن — الحارسُ لا يحرس.';
  EXCEPTION WHEN sqlstate 'P0001' THEN
    IF sqlerrm <> 'غيرُ مصرَّح' THEN RAISE; END IF;
  END;
END $v$;

SELECT 'الخادم' AS "البند", COALESCE(obj_description('public'::regnamespace,'pg_namespace'),'إنتاج (جدة)') AS "القيمة"
UNION ALL SELECT 'الدالّة', CASE WHEN EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='admin_visitor_overview') THEN '✅' ELSE '❌' END
UNION ALL SELECT 'جلسات', (SELECT count(*)::text FROM public.site_sessions)
UNION ALL SELECT 'منها زوّار', (SELECT count(*)::text FROM public.site_sessions WHERE user_id IS NULL);
