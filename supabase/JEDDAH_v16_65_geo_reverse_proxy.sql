-- ═══════════════════════════════════════════════════════════════════════════
-- v16.65 — الترميزُ العكسيُّ يخرج من جهاز المستخدم إلى خادمنا
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 سياسةُ Nominatim **تطلب** هذا الوسيط ولا تمنعه، نصّاً:
--    «Apps must make sure that they can switch the service at our request at
--     any time … If at all possible, set up a proxy and also enable caching
--     of requests.» و«Results must be cached on your side.»
--    وسقفُها **للتطبيق كلِّه** لا لكلّ جهاز: «the sum of traffic by all your
--    users should not exceed the limits» ⇒ المباعدةُ في المتصفّح لا تَحرُس
--    شيئاً (عشرةُ مشترين = عشرةُ طلبات/ثانية).
-- 🪤 ولا تُستعمل `pg_net` هنا: قِيس على جدة أن `net.http_collect_response(
--    async := false)` داخل معاملةٍ **يعلّق أبداً** (العاملُ لا يرى طلباً غير
--    مُلتزَم)، و`net._http_response` لم يحمل الصفَّ ٥١٠ إطلاقاً — أي أن
--    الطلبَ لم يُرسل. فالطلبُ المتزامنُ الذي ينتظره مستخدمٌ مستحيلٌ بها.

DO $guard$
BEGIN
  IF coalesce(obj_description('public'::regnamespace, 'pg_namespace'), '')
       = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION 'هذه هجرةُ إنتاج (جدة) — مُنعت على مختبر طوكيو';
  END IF;
END $guard$;

BEGIN;

-- ── ١) المخزون ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.geo_reverse_cache (
    cell        text PRIMARY KEY,
    details     text NOT NULL DEFAULT '',
    city        text NOT NULL DEFAULT '',
    hits        integer NOT NULL DEFAULT 1,
    created_at  timestamptz NOT NULL DEFAULT now(),
    used_at     timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.geo_reverse_cache IS
  'مخزونُ الترميز العكسي. المفتاحُ خليّةٌ مقرَّبةٌ أربعَ خاناتٍ (~١١ متراً) + اللغة، '
  'و**بلا أيّ عمودِ هويّة** — لا user_id ولا جهاز ولا عنوانَ إنترنت. فهو لا يحمل '
  'بياناتٍ شخصيّةً ولذلك **لا يدخل** purge_expired_accounts. وأيُّ عمودِ هويّةٍ '
  'يُضاف إليه يوماً يُلزم إضافتَه هناك.';

ALTER TABLE public.geo_reverse_cache ENABLE ROW LEVEL SECURITY;

-- 🪤 الجدولُ الجديد **يُولد** بـarwdm لـauthenticated (ACL افتراضيّ على هذه
--    القاعدة) — فسحبُ PUBLIC و`anon` وحدهما يُبقي البابَ مفتوحاً. تُسحب الثلاثة.
REVOKE ALL ON public.geo_reverse_cache FROM PUBLIC;
REVOKE ALL ON public.geo_reverse_cache FROM anon;
REVOKE ALL ON public.geo_reverse_cache FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON public.geo_reverse_cache TO service_role;
-- ولا سياسةَ RLS واحدة عمداً: `service_role` يتجاوز RLS، وغيرُه لا يرى صفّاً.

-- ── ٢) المفتاحُ القابلُ للتبديل بلا نشرة ───────────────────────────────────
-- 🪤 وهذا المفتاح **لا يحتاج المواضعَ الثلاثة** (قاعدةُ v14.92/v15.25):
--    لا يقرؤه المتصفّحُ إطلاقاً — تقرؤه الدالّةُ الحافّة بدور الخدمة فتتجاوز
--    RLS. فلا سطرَ له في قائمةِ الجلب ولا في قائمةِ السماح، **وإضافتُه إليهما
--    تنشر عنوانَ المزوّد على كلّ زائر بلا داعٍ**.
INSERT INTO public.platform_settings (key, value, description)
VALUES ('geo_reverse_provider',
        to_jsonb('https://nominatim.openstreetmap.org/reverse'::text),
        'أساسُ عنوان الترميز العكسي. سياسةُ Nominatim تشترط إمكانَ التبديل بلا تحديثِ تطبيق — فهو هنا لا في الحزمة.')
ON CONFLICT (key) DO NOTHING;

-- ── ٣) ابدأ: مخزونٌ أوّلاً، ثمّ سقفُ المزوّد ───────────────────────────────
DROP FUNCTION IF EXISTS public.taki_geo_reverse_begin(text);
CREATE FUNCTION public.taki_geo_reverse_begin(p_cell text)
RETURNS TABLE (hit boolean, details text, city text, provider text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE r record;
BEGIN
  SELECT c.details, c.city INTO r FROM geo_reverse_cache c WHERE c.cell = p_cell;
  IF FOUND THEN
    UPDATE geo_reverse_cache c SET used_at = now(), hits = c.hits + 1 WHERE c.cell = p_cell;
    RETURN QUERY SELECT true, r.details, r.city, NULL::text;
    RETURN;
  END IF;

  -- السقفُ **بعد** المخزون: إصابةُ مخزونٍ لا تستهلك حصّةَ المزوّد.
  PERFORM public.taki_rate_check('geo_rev_1s', 1, 1, 'geo_busy');

  RETURN QUERY
    SELECT false, ''::text, ''::text,
           coalesce(nullif(trim(ps.value #>> '{}'), ''),
                    'https://nominatim.openstreetmap.org/reverse')
      FROM (SELECT 1) one
      LEFT JOIN platform_settings ps ON ps.key = 'geo_reverse_provider';
END $fn$;

DROP FUNCTION IF EXISTS public.taki_geo_reverse_store(text, text, text);
CREATE FUNCTION public.taki_geo_reverse_store(p_cell text, p_details text, p_city text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
  INSERT INTO geo_reverse_cache (cell, details, city)
  VALUES (p_cell, left(coalesce(p_details, ''), 300), left(coalesce(p_city, ''), 60))
  ON CONFLICT (cell) DO UPDATE
    SET details = EXCLUDED.details, city = EXCLUDED.city,
        used_at = now(), hits = geo_reverse_cache.hits + 1;
$fn$;

-- الحراسةُ بالمنح لا بتخمينِ هويّةِ المنادي: دورُ الخدمة وحده.
REVOKE ALL ON FUNCTION public.taki_geo_reverse_begin(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.taki_geo_reverse_begin(text) FROM anon;
REVOKE ALL ON FUNCTION public.taki_geo_reverse_begin(text) FROM authenticated;
REVOKE ALL ON FUNCTION public.taki_geo_reverse_store(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.taki_geo_reverse_store(text, text, text) FROM anon;
REVOKE ALL ON FUNCTION public.taki_geo_reverse_store(text, text, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.taki_geo_reverse_begin(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.taki_geo_reverse_store(text, text, text) TO service_role;

-- ── ٤) منظّفٌ من أوّل يوم ──────────────────────────────────────────────────
-- 🪤 نافذةُ الاحتفاظ تُشتقّ من أوسعِ قارئٍ مقيس لا من شعورٍ بالأمان (v15.93):
--    القارئُ الوحيد هنا هو «أيُّ بحثٍ قادمٍ عن نفس الخليّة»، فالمعيارُ طزاجةُ
--    بيانات OSM لا نافذةُ تقرير. ١٨٠ يوماً **منذ آخر استعمال** (لا الإنشاء).
SELECT cron.schedule('taki-geo-cache-purge', '41 4 * * *', $cron$
  DELETE FROM public.geo_reverse_cache WHERE used_at < now() - interval '180 days';
$cron$)
WHERE NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'taki-geo-cache-purge');

-- ── ٥) تحقّقٌ يرفع استثناءً ─────────────────────────────────────────────────
-- 🪤 جدولُ ✅/❌ لا يُفشل psql (صفٌّ يقول ❌ ليس خطأً في SQL) — فكلُّ تحقّقٍ `DO`.
DO $v$
DECLARE n int; v record;
BEGIN
  SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
    WHERE s.nspname = 'public' AND c.relname = 'geo_reverse_cache' AND c.relrowsecurity;
  IF n <> 1 THEN RAISE EXCEPTION 'RLS غير مفعّلة على geo_reverse_cache'; END IF;

  IF has_table_privilege('authenticated', 'public.geo_reverse_cache', 'SELECT')
  OR has_table_privilege('anon',          'public.geo_reverse_cache', 'SELECT') THEN
    RAISE EXCEPTION 'ACL الافتراضيّ لم يُسحب — المخزونُ مقروءٌ من المتصفّح';
  END IF;

  IF has_function_privilege('authenticated', 'public.taki_geo_reverse_begin(text)', 'EXECUTE')
  OR has_function_privilege('anon',          'public.taki_geo_reverse_begin(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'القارئةُ ممنوحةٌ لغير دور الخدمة';
  END IF;
  -- 🔴 والكاتبةُ أيضاً — وهي الأخطر: مَن ينفّذها يُسمّم وصفَ عنوانِ غيره.
  --    (سقطت من أوّل صياغة، وهي تُولد `anon=X, authenticated=X` بالـACL
  --    الافتراضيّ على هذه القاعدة.)
  IF has_function_privilege('authenticated', 'public.taki_geo_reverse_store(text,text,text)', 'EXECUTE')
  OR has_function_privilege('anon',          'public.taki_geo_reverse_store(text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'الكاتبةُ ممنوحةٌ لغير دور الخدمة — يُسمَّم وصفُ عنوانِ أيِّ مشتر';
  END IF;

  -- ── السقفُ يعمل فعلاً: الثاني في نفس الثانية يُرفض بـP0001/geo_busy ──────
  DELETE FROM public.rate_limit_counters WHERE bucket_key = 'geo_rev_1s';
  PERFORM public.taki_geo_reverse_begin('__selftest__|ar');
  BEGIN
    PERFORM public.taki_geo_reverse_begin('__selftest2__|ar');
    RAISE EXCEPTION 'سقفُ الثانيةِ الواحدة لم يرفض الطلبَ الثاني';
  EXCEPTION WHEN sqlstate 'P0001' THEN
    IF sqlerrm <> 'geo_busy' THEN RAISE; END IF;   -- الرمزُ بعينه لا أيُّ استثناء
  END;

  -- 🔴 **والعدّادُ يُصفَّر قبل ما بعده — وإلّا كان ما بعده وهماً.** في أوّل
  --    صياغةٍ جاء فحصُ «المزوّد يعود للمنادي» بعد كتلةِ السقف مباشرةً، فكان
  --    النداءُ الثالثُ يقع في نفس الثانية فيرفع `geo_busy` **فيبتلعه معالجٌ
  --    خارجيّ** ويُطبع «مقبول» — أي أن أخطرَ تعبيرٍ في الهجرة لم يُنفَّذ ولا
  --    مرّة. (فخُّ v14.96 نفسُه، في الهجرة التي تقتبسه.)
  DELETE FROM public.rate_limit_counters WHERE bucket_key = 'geo_rev_1s';

  -- ── إخفاقُ المخزون يعود بالمزوّد (وهو ما تنادي به الدالّةُ الحافّة) ──────
  SELECT * INTO v FROM public.taki_geo_reverse_begin('__nocell__|ar') LIMIT 1;
  IF v.hit IS NOT FALSE THEN
    RAISE EXCEPTION 'إخفاقُ المخزون عاد بـhit=% — والمتوقَّع false', v.hit;
  END IF;
  IF coalesce(v.provider,'') NOT LIKE 'http%' THEN
    RAISE EXCEPTION 'لم يعد عنوانُ المزوّد عند إخفاق المخزون (القيمة: %) — فالدالّةُ الحافّة لن تعرف أين تسأل', coalesce(v.provider,'(فارغ)');
  END IF;

  -- ── وإصابةُ المخزون تعود بالنصّ ولا تستهلك حصّةً ─────────────────────────
  DELETE FROM public.rate_limit_counters WHERE bucket_key = 'geo_rev_1s';
  PERFORM public.taki_geo_reverse_store('__selfhit__|ar', 'حيُّ الاختبار، شارعُ القياس', 'الرياض');
  SELECT * INTO v FROM public.taki_geo_reverse_begin('__selfhit__|ar') LIMIT 1;
  IF v.hit IS NOT TRUE OR v.details <> 'حيُّ الاختبار، شارعُ القياس' OR v.city <> 'الرياض' THEN
    RAISE EXCEPTION 'إصابةُ المخزون لم تُعِد النصَّ المخزون (hit=% details=% city=%)', v.hit, v.details, v.city;
  END IF;
  -- وإصابةٌ ثانيةٌ في نفس الثانية تمرّ: السقفُ **بعد** المخزون لا قبله.
  SELECT * INTO v FROM public.taki_geo_reverse_begin('__selfhit__|ar') LIMIT 1;
  IF v.hit IS NOT TRUE THEN
    RAISE EXCEPTION 'إصابةُ مخزونٍ ثانيةٌ في نفس الثانية رُفضت — السقفُ وُضع قبل المخزون';
  END IF;

  DELETE FROM public.geo_reverse_cache WHERE cell LIKE '\_\_self%' ESCAPE '\';
  RAISE NOTICE 'التحقّقُ كاملاً: ACL · السقف · المزوّد · المخزون ✅';
END $v$;

DELETE FROM public.rate_limit_counters WHERE bucket_key = 'geo_rev_1s';

SELECT 'الخادم: ' || current_setting('cluster_name', true) || ' · ' || inet_server_addr()::text AS "①",
       CASE WHEN EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename='geo_reverse_cache')
            THEN '✅ geo_reverse_cache' ELSE '❌ geo_reverse_cache' END AS "②",
       CASE WHEN EXISTS (SELECT 1 FROM cron.job WHERE jobname='taki-geo-cache-purge')
            THEN '✅ منظّف' ELSE '❌ منظّف' END AS "③";

COMMIT;
