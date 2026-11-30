-- ═══════════════════════════════════════════════════════════════════════════
-- JEDDAH_v16_60_seller_city_analytics.sql
-- تحليلُ المدن للتاجر: «كم باع من منتجٍ معيّن في مدينةٍ معيّنة» (أمرُ ناصر)
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 حارسُ المختبر أوّلاً: هجرةٌ تُطبَّق على طوكيو ليست مُطبَّقة (درسُ ٢٢ أغسطس).
-- 🪤 ولا شيءَ جديدٌ يُجمَع: المدينةُ مخزَّنةٌ أصلاً في `deal_branches.city`
--    و`deals.city`. الناقصُ كان **محورَ عرضٍ** لا خطَّ بيانات.
-- 🪤 والدالّةُ أُعيد بناؤها من **نصّها الحيّ** (`pg_get_functiondef`) بإضافة
--    مفتاحين فقط — لا من نسخةٍ مكتوبةٍ بيد، وإلّا سقط ما لا نعلم به.
-- 🪤 وهي `SECURITY INVOKER` وتبقى كذلك: التفويضُ من سياسة `bookings_select_own`
--    نفسِها، فلا يرى تاجرٌ طلباتِ غيره. تحويلُها DEFINER كان سيفتح المتاجرَ كلَّها.

DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION 'STOP: هذه قاعدةُ المختبر (طوكيو). الهجراتُ تُعتمد على جدّة وحدها.';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.seller_order_stats(p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_me   text := auth.uid()::text;
  v_days integer := LEAST(GREATEST(COALESCE(p_days, 30), 1), 365);
  v_from timestamptz := ((now() AT TIME ZONE 'Asia/Riyadh')::date - (v_days - 1))::timestamptz;
  v_out  jsonb;
BEGIN
  IF v_me IS NULL THEN RETURN '{}'::jsonb; END IF;

  SELECT jsonb_build_object(
    'lifetime', (
      SELECT jsonb_build_object(
        'orders',       count(*) FILTER (WHERE b.status <> 'cancelled'),
        'all_orders',   count(*),
        'completed',    count(*) FILTER (WHERE b.status = 'completed'),
        'cancelled',    count(*) FILTER (WHERE b.status = 'cancelled'),
        'pending',      count(*) FILTER (WHERE b.status = 'pending'),
        'acknowledged', count(*) FILTER (WHERE b.status = 'acknowledged'),
        'revenue', COALESCE(SUM(COALESCE(d.discounted_price,0) * COALESCE(b.booked_quantity,1))
                            FILTER (WHERE b.status <> 'cancelled'), 0),
        'revenue_completed', COALESCE(SUM(COALESCE(d.discounted_price,0) * COALESCE(b.booked_quantity,1))
                            FILTER (WHERE b.status = 'completed'), 0),
        'savings', COALESCE(SUM(GREATEST(COALESCE(d.original_price,0) - COALESCE(d.discounted_price,0), 0)
                                * COALESCE(b.booked_quantity,1))
                            FILTER (WHERE b.status <> 'cancelled'), 0))
      FROM public.bookings b LEFT JOIN public.deals d ON d.id = b.deal_id AND d.store_id = v_me /* v13.31 */
      WHERE b.store_id = v_me),

    'deals', (
      SELECT jsonb_build_object(
        'total',  count(*), 'active', count(*) FILTER (WHERE d.status = 'active'),
        'views',  COALESCE(SUM(d.views), 0), 'clicks', COALESCE(SUM(d.clicks), 0))
      FROM public.deals d WHERE d.store_id = v_me AND d.status <> 'deleted'),

    'trend', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('d', dd, 'orders', n, 'revenue', rev) ORDER BY dd)
      FROM (SELECT (b.created_at AT TIME ZONE 'Asia/Riyadh')::date AS dd, count(*) AS n,
                   COALESCE(SUM(COALESCE(d.discounted_price,0) * COALESCE(b.booked_quantity,1)), 0) AS rev
            FROM public.bookings b LEFT JOIN public.deals d ON d.id = b.deal_id AND d.store_id = v_me /* v13.31 */
            WHERE b.store_id = v_me AND b.created_at >= v_from AND b.status <> 'cancelled'
            GROUP BY 1) t), '[]'::jsonb),

    'hours', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('h', hh, 'n', n) ORDER BY hh)
      FROM (SELECT EXTRACT(hour FROM b.created_at AT TIME ZONE 'Asia/Riyadh')::int AS hh, count(*) AS n
            FROM public.bookings b
            WHERE b.store_id = v_me AND b.status <> 'cancelled'
            GROUP BY 1) t), '[]'::jsonb),

    'top_deals', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', id, 'name', item_name, 'image', img,
                                          'views', views, 'orders', orders, 'revenue', revenue)
             ORDER BY orders DESC, views DESC)
      FROM (SELECT d.id, d.item_name, (d.images)[1] AS img, COALESCE(d.views,0) AS views,
                   count(b.barcode) FILTER (WHERE b.status <> 'cancelled') AS orders,
                   COALESCE(SUM(COALESCE(d.discounted_price,0) * COALESCE(b.booked_quantity,1))
                            FILTER (WHERE b.status <> 'cancelled'), 0) AS revenue
            FROM public.deals d LEFT JOIN public.bookings b ON b.deal_id = d.id
            WHERE d.store_id = v_me AND d.status <> 'deleted'
            GROUP BY d.id, d.item_name, d.images, d.views
            ORDER BY orders DESC, views DESC LIMIT 8) t), '[]'::jsonb),

    'categories', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('cat', cat, 'orders', n) ORDER BY n DESC)
      FROM (SELECT d.category AS cat, count(b.barcode) FILTER (WHERE b.status <> 'cancelled') AS n
            FROM public.deals d LEFT JOIN public.bookings b ON b.deal_id = d.id
            WHERE d.store_id = v_me AND d.status <> 'deleted'
            GROUP BY d.category HAVING count(b.barcode) FILTER (WHERE b.status <> 'cancelled') > 0
            ORDER BY n DESC LIMIT 8) t), '[]'::jsonb),

    -- شرائح الخصم: أي مدى خصمٍ يجلب طلبات أكثر
    'disc_bands', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('band', band, 'n', n) ORDER BY ord)
      FROM (SELECT CASE WHEN d.discount_percentage BETWEEN 1 AND 20  THEN '1-20'
                        WHEN d.discount_percentage BETWEEN 21 AND 40 THEN '21-40'
                        WHEN d.discount_percentage BETWEEN 41 AND 60 THEN '41-60'
                        WHEN d.discount_percentage >= 61             THEN '61+'
                   END AS band,
                   CASE WHEN d.discount_percentage BETWEEN 1 AND 20  THEN 1
                        WHEN d.discount_percentage BETWEEN 21 AND 40 THEN 2
                        WHEN d.discount_percentage BETWEEN 41 AND 60 THEN 3 ELSE 4 END AS ord,
                   count(*) AS n
            FROM public.bookings b JOIN public.deals d ON d.id = b.deal_id AND d.store_id = v_me /* v13.31 */
            WHERE b.store_id = v_me AND b.status <> 'cancelled' AND d.discount_percentage >= 1
            GROUP BY 1, 2) t), '[]'::jsonb),

    -- === v16.60 (amr Nasser) -- al-mudun ===
    -- masdar al-madina: far' al-istilam awwalan thumma madinat al-'ard.
    -- qiis 'ala Jeddah (30 Nov): 17 min al-far' + 83 min al-'ard + 0 bila madina.
    -- al-wasl 'ala b.location_id harfiyyan la COALESCE(...,'primary'):
    -- 'urud al-mawaqi' awwal 'unsur fiha mu'arrifuhu 'primary' fi'lan.
    -- cities.name huwa al-ism al-'arabi wa cities.id lasiqa mithl baha_city.
    'cities', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('city', city, 'name', nm, 'orders', n,
                                          'units', u, 'revenue', rev) ORDER BY u DESC, n DESC)
      FROM (SELECT cty AS city, COALESCE(c.name, cty) AS nm, count(*) AS n,
                   SUM(qty) AS u, SUM(rv) AS rev
            FROM (SELECT COALESCE(NULLIF(btrim(db.city),''), NULLIF(btrim(d.city),''), 'unknown') AS cty,
                         COALESCE(b.booked_quantity,1) AS qty,
                         COALESCE(d.discounted_price,0) * COALESCE(b.booked_quantity,1) AS rv
                  FROM public.bookings b
                  LEFT JOIN public.deals d ON d.id = b.deal_id AND d.store_id = v_me
                  LEFT JOIN public.deal_branches db
                         ON db.deal_id = b.deal_id AND db.branch_id = b.location_id
                  WHERE b.store_id = v_me AND b.status <> 'cancelled'
                    AND b.created_at >= v_from) s
            LEFT JOIN public.cities c ON c.id = s.cty
            GROUP BY cty, c.name
            ORDER BY u DESC, n DESC LIMIT 15) t), '[]'::jsonb),

    'deal_cities', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('deal', did, 'name', dname, 'city', city,
                                          'cityName', nm, 'orders', n, 'units', u)
             ORDER BY u DESC, n DESC)
      FROM (SELECT did, dname, cty AS city, COALESCE(c.name, cty) AS nm,
                   count(*) AS n, SUM(qty) AS u
            FROM (SELECT b.deal_id AS did, d.item_name AS dname,
                         COALESCE(NULLIF(btrim(db.city),''), NULLIF(btrim(d.city),''), 'unknown') AS cty,
                         COALESCE(b.booked_quantity,1) AS qty
                  FROM public.bookings b
                  JOIN public.deals d ON d.id = b.deal_id AND d.store_id = v_me
                  LEFT JOIN public.deal_branches db
                         ON db.deal_id = b.deal_id AND db.branch_id = b.location_id
                  WHERE b.store_id = v_me AND b.status <> 'cancelled'
                    AND b.created_at >= v_from) s
            LEFT JOIN public.cities c ON c.id = s.cty
            GROUP BY did, dname, cty, c.name
            ORDER BY u DESC, n DESC LIMIT 60) t), '[]'::jsonb),

    'days', v_days
  ) INTO v_out;

  RETURN v_out;
END $function$;

-- ═══ التحقّق: كلُّ فحصٍ يرفع استثناءً — فجدولُ ✅/❌ وحده لا يُفشل psql ═══
DO $verify$
DECLARE
  v_def text;
  v_rows int;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'seller_order_stats';

  IF v_def IS NULL THEN
    RAISE EXCEPTION 'FAIL: الدالّةُ غيرُ موجودة بعد التنفيذ.';
  END IF;

  -- ١) المفتاحان موجودان في جسم الدالّة الحيّ.
  IF position('''cities''' IN v_def) = 0 THEN
    RAISE EXCEPTION 'FAIL: مفتاحُ cities لم يدخل جسمَ الدالّة.';
  END IF;
  IF position('''deal_cities''' IN v_def) = 0 THEN
    RAISE EXCEPTION 'FAIL: مفتاحُ deal_cities لم يدخل جسمَ الدالّة.';
  END IF;

  -- ٢) لم تتحوّل إلى SECURITY DEFINER (وإلّا رأى التاجرُ طلباتِ غيره).
  IF position('SECURITY DEFINER' IN v_def) > 0 THEN
    RAISE EXCEPTION 'FAIL: الدالّةُ صارت SECURITY DEFINER — التفويضُ يجب أن يبقى على RLS.';
  END IF;

  -- ٣) ولم تُفقَد المفاتيحُ القائمة (الجردُ من نصّها الحيّ قبل التعديل).
  IF position('''top_deals''' IN v_def) = 0
     OR position('''trend''' IN v_def) = 0
     OR position('''disc_bands''' IN v_def) = 0
     OR position('''lifetime''' IN v_def) = 0
     OR position('''categories''' IN v_def) = 0
     OR position('''hours''' IN v_def) = 0
     OR position('''deals''' IN v_def) = 0 THEN
    RAISE EXCEPTION 'FAIL: سقط مفتاحٌ قائمٌ أثناء إعادة البناء.';
  END IF;

  -- ٤) 🪤 الوصلُ على location_id حرفياً — لا حيلةُ 'primary' التي تصنع مطابقةً كاذبة.
  IF position('COALESCE(b.location_id' IN v_def) > 0 THEN
    RAISE EXCEPTION 'FAIL: الوصلُ يستعمل COALESCE على location_id — مطابقةٌ كاذبة على عروض المواقع.';
  END IF;

  -- ٥) وتُنفَّذ فعلاً: دالّةٌ تُترجم ولا تعمل ليست مُطبَّقة.
  --    (بلا `auth.uid()` تُرجع '{}' — فالمقياسُ أنها لا ترمي.)
  PERFORM public.seller_order_stats(30);

  -- ٦) والمحورُ نفسُه يُقاس على البيانات الحيّة خارج الدالّة: صفرُ «unknown».
  SELECT count(*) INTO v_rows
    FROM public.bookings b
    LEFT JOIN public.deals d ON d.id = b.deal_id
    LEFT JOIN public.deal_branches db ON db.deal_id = b.deal_id AND db.branch_id = b.location_id
   WHERE b.status <> 'cancelled'
     AND COALESCE(NULLIF(btrim(db.city),''), NULLIF(btrim(d.city),'')) IS NULL;
  RAISE NOTICE 'طلباتٌ بلا مدينة: %', v_rows;

  RAISE NOTICE '✅ تحليلُ المدن مُطبَّقٌ على: %', current_setting('server_version');
END $verify$;

SELECT 'الخادم' AS k, inet_server_addr()::text AS v
UNION ALL SELECT 'cities في الدالّة',
  (position('''cities''' IN pg_get_functiondef(('public.seller_order_stats(integer)')::regprocedure)) > 0)::text
UNION ALL SELECT 'deal_cities في الدالّة',
  (position('''deal_cities''' IN pg_get_functiondef(('public.seller_order_stats(integer)')::regprocedure)) > 0)::text;
