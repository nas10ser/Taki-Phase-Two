\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════════
-- v17.54 — كمّيةُ كلّ نوعٍ وكلّ فرعٍ محفوظةٌ كاملةً منذ يُنشر العرض
-- ═══════════════════════════════════════════════════════════════════════════════
-- المخزونُ عددان: الكامل (onHand) وما بقي للبيع بعد طرح المحجوز. وكان العرضُ الجديد يُحفظ وأنواعُه وفروعُه بلا كامل.
-- فمن نشر عرضاً بأربع قطعٍ من «صغير» وحُجزت واحدة، ثمّ غيّر سعرَ «كبير»: قرأ النموذجُ الباقي (٣) كأنّه الكامل، وطرحت
-- القاعدةُ المحجوزَ منه مرّةً ثانية ⇒ بقي للبيع اثنتان وعنده ثلاث.
-- ① الإدراجُ يكتب الكاملَ للأنواع والفروع (tr_stock_declare). ② وما أُدرج من قبلُ يُكتب له كاملُه الآن: الباقي والمحجوز.
--
-- 🪤 الإدراجُ فوق عرضٍ قائم (نسخُ التطبيق القديمة تحفظ به) يمرّ بفرع الإدراج ثمّ بفرع التعديل: يُكتب الكاملُ في الأوّل بلا
--    طرح، ويُطرح المحجوزُ في الثاني وحده.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ⓪ حارسُ المختبر — هجرةُ إنتاج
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

-- النصُّ كما كان أو كما تكتبه هذه الهجرة — ونصٌّ ثالثٌ على الخادم، ولو كان أحدث، يوقفها بلا تغيير.
DO $known$
DECLARE v text;
BEGIN
  SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure('public.tr_stock_declare()');
  IF v IS NULL OR v NOT IN ('1293e3c458bd3244d2818e14d92bc0ad', '570f690b6560664f24c58854d2e22b4b') THEN
    RAISE EXCEPTION '🔴 v17.54: نصُّ tr_stock_declare غيرُ المعروف (%) — لم يُغيَّر شيء', COALESCE(v, 'غيرُ موجود');
  END IF;
END
$known$;

CREATE OR REPLACE FUNCTION public.tr_stock_declare()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_id text := NEW.id;
BEGIN
  -- كتابةٌ من داخل مشغّلٍ آخر = عدّادُ المتاح (حجز/إلغاء) — لا تُلمَس.
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  -- وكتابةٌ من `taki_set_on_hand` = المشتقّ محسوبٌ أصلاً.
  IF COALESCE(current_setting('taki.stock_derived', true), '') = '1' THEN RETURN NEW; END IF;

  -- عرضٌ بلا حدّ: لا كاملَ له — وصفرٌ فيه يعني «نفد».
  IF COALESCE(NEW.is_unlimited, false) THEN
    NEW.on_hand := NULL;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.on_hand := GREATEST(0, COALESCE(NEW.quantity, 0));   -- عرضٌ جديد: لا محجوزَ بعد
    -- v17.54 — والأنواعُ والفروعُ كذلك. كانت تُترك بلا «كامل»، فيُقرأ ما بقي منها كاملاً عند أوّل تعديل ويُطرح المحجوزُ منه ثانيةً.
    -- 🪤 بلا طرحٍ هنا: الإدراجُ فوق عرضٍ قائم (نسخُ التطبيق القديمة) يمرّ بهذا الفرع ثمّ بفرع التعديل، وهناك يُطرح المحجوز.
    IF jsonb_typeof(NEW.variants) = 'array' THEN
      NEW.variants := COALESCE((
        SELECT jsonb_agg(CASE WHEN jsonb_typeof(e) IS DISTINCT FROM 'object' THEN e
                              WHEN NULLIF(e->>'qty','') IS NULL THEN e - 'onHand'
                              ELSE jsonb_set(e, '{onHand}', to_jsonb(GREATEST(0, (e->>'qty')::int))) END ORDER BY t.ord)
        FROM jsonb_array_elements(NEW.variants) WITH ORDINALITY AS t(e, ord)), NEW.variants);
    END IF;
    IF jsonb_typeof(NEW.locations) = 'array' THEN
      NEW.locations := COALESCE((
        SELECT jsonb_agg(CASE WHEN jsonb_typeof(e) IS DISTINCT FROM 'object' THEN e ELSE
            (CASE WHEN NULLIF(e->>'quantity','') IS NULL THEN e - 'onHand'
                  ELSE jsonb_set(e, '{onHand}', to_jsonb(GREATEST(0, (e->>'quantity')::int))) END - 'variantOnHand')
            || CASE WHEN jsonb_typeof(e->'variantQtys') = 'object' THEN jsonb_build_object('variantOnHand', COALESCE((
                 SELECT jsonb_object_agg(c.key, GREATEST(0, (c.value #>> '{}')::int))
                   FROM jsonb_each(e->'variantQtys') c WHERE NULLIF(c.value #>> '{}','') IS NOT NULL), '{}'::jsonb)) ELSE '{}'::jsonb END
          END ORDER BY t.ord)
        FROM jsonb_array_elements(NEW.locations) WITH ORDINALITY AS t(e, ord)), NEW.locations);
    END IF;
    NEW.stock_observed_at := now(); NEW.stock_source := 'merchant';
    RETURN NEW;
  END IF;

  -- ── الإجمالي ────────────────────────────────────────────────────────────
  -- 🪤 الشرط `IS DISTINCT FROM OLD` مقصود: حفظٌ لا يمسّ الكمّية (تغييرُ صورة،
  --    وصف، سعر) لا يُعيد الاشتقاق ولا يلمس شيئاً — فلا أثرَ جانبيّ لحفظٍ بريء.
  IF NEW.quantity IS DISTINCT FROM OLD.quantity THEN
    NEW.on_hand := GREATEST(0, COALESCE(NEW.quantity, 0));
    NEW.quantity := GREATEST(0, NEW.on_hand - public.taki_open_holds(v_id, NULL, NULL));
    NEW.stock_observed_at := now(); NEW.stock_source := 'merchant';
  END IF;

  -- ── الأصناف ─────────────────────────────────────────────────────────────
  IF NEW.variants IS DISTINCT FROM OLD.variants
     AND NEW.variants IS NOT NULL AND jsonb_typeof(NEW.variants) = 'array' THEN
    NEW.variants := COALESCE((
      SELECT jsonb_agg(
        CASE WHEN (e ? 'qty') AND NULLIF(e->>'qty','') IS NOT NULL
             THEN jsonb_set(jsonb_set(e, '{onHand}', to_jsonb(GREATEST(0, (e->>'qty')::int))),
                            '{qty}', to_jsonb(GREATEST(0, (e->>'qty')::int
                              - public.taki_open_holds(v_id, e->>'id', NULL))))
             WHEN jsonb_typeof(e) = 'object' THEN e - 'onHand'   -- v17.54: نوعٌ فُتح (مُسح عددُه) لا كاملَ له
             ELSE e END ORDER BY t.ord)
      FROM jsonb_array_elements(NEW.variants) WITH ORDINALITY AS t(e, ord)), NEW.variants);
  END IF;

  -- ── الفروع وأصنافُها ────────────────────────────────────────────────────
  IF NEW.locations IS DISTINCT FROM OLD.locations
     AND NEW.locations IS NOT NULL AND jsonb_typeof(NEW.locations) = 'array' THEN
    NEW.locations := COALESCE((
      SELECT jsonb_agg(public._taki_loc_declare(v_id, t.e) ORDER BY t.ord)
      FROM jsonb_array_elements(NEW.locations) WITH ORDINALITY AS t(e, ord)), NEW.locations);
  END IF;

  RETURN NEW;
END
$function$;

-- ② ما أُدرج من قبلُ بلا كامل: الباقي ومعه المحجوز. بلا مشغّلات: لا يتغيّر للمشتري ولا للتاجر شيءٌ ممّا يُباع.
CREATE TEMP TABLE v1754b_fix ON COMMIT DROP AS
SELECT d.id,
       CASE WHEN jsonb_typeof(d.variants) = 'array' THEN (
         SELECT jsonb_agg(CASE WHEN jsonb_typeof(e) IS DISTINCT FROM 'object' THEN e
                               WHEN NULLIF(e->>'qty','') IS NULL THEN e - 'onHand'
                               WHEN NULLIF(e->>'onHand','') IS NULL THEN jsonb_set(e, '{onHand}', to_jsonb(GREATEST(0, (e->>'qty')::int + public.taki_open_holds(d.id, e->>'id', NULL))))
                               ELSE e END ORDER BY t.ord)
           FROM jsonb_array_elements(d.variants) WITH ORDINALITY AS t(e, ord)) END AS variants,
       CASE WHEN jsonb_typeof(d.locations) = 'array' THEN (
         SELECT jsonb_agg(CASE WHEN jsonb_typeof(e) = 'object' THEN public._taki_loc_seed(d.id, e) ELSE e END ORDER BY t.ord)
           FROM jsonb_array_elements(d.locations) WITH ORDINALITY AS t(e, ord)) END AS locations
  FROM public.deals d
 WHERE NOT COALESCE(d.is_unlimited, false) AND d.status IS DISTINCT FROM 'deleted';
DELETE FROM v1754b_fix f USING public.deals d
 WHERE d.id = f.id AND COALESCE(f.variants, d.variants) IS NOT DISTINCT FROM d.variants AND COALESCE(f.locations, d.locations) IS NOT DISTINCT FROM d.locations;
SET LOCAL session_replication_role = replica;
UPDATE public.deals d SET variants = COALESCE(f.variants, d.variants), locations = COALESCE(f.locations, d.locations)
  FROM v1754b_fix f WHERE d.id = f.id;
SET LOCAL session_replication_role = origin;

-- تحقّقٌ قبل الاعتماد: النصُّ كما جُرِّب، وتجربةٌ على جدولٍ مؤقّتٍ بالمشغّل نفسِه، ولا عرضَ محدودٌ بقي ناقصاً.
CREATE TEMP TABLE v1754b_try (LIKE public.deals INCLUDING DEFAULTS) ON COMMIT DROP;
DO $verify$
DECLARE v text; r record;
BEGIN
  SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure('public.tr_stock_declare()');
  IF v IS DISTINCT FROM '570f690b6560664f24c58854d2e22b4b' THEN RAISE EXCEPTION '🔴 v17.54: لم يُكتب نصُّ tr_stock_declare كما جُرِّب (%)', v; END IF;

  FOR r IN SELECT a.attname FROM pg_attribute a WHERE a.attrelid = 'v1754b_try'::regclass AND a.attnum > 0 AND a.attnotnull AND NOT a.attisdropped
  LOOP EXECUTE format('ALTER TABLE v1754b_try ALTER COLUMN %I DROP NOT NULL', r.attname); END LOOP;
  CREATE TRIGGER t BEFORE INSERT OR UPDATE ON v1754b_try FOR EACH ROW EXECUTE FUNCTION public.tr_stock_declare();
  INSERT INTO v1754b_try (id, is_unlimited, quantity, loc_qty_mode, variants, locations)
  VALUES ('v1754b-try', false, 9, 'per_location', '[{"id":"a","qty":4},{"id":"b","qty":5},{"id":"c","onHand":7}]',
          '[{"id":"primary","quantity":4,"variantQtys":{"a":4}},{"id":"two","variantQtys":{"b":5}},{"id":"three"}]');
  SELECT * INTO r FROM v1754b_try;
  IF r.on_hand IS DISTINCT FROM 9 OR r.variants IS DISTINCT FROM '[{"id":"a","qty":4,"onHand":4},{"id":"b","qty":5,"onHand":5},{"id":"c"}]'::jsonb
     OR r.locations IS DISTINCT FROM '[{"id":"primary","quantity":4,"onHand":4,"variantQtys":{"a":4},"variantOnHand":{"a":4}},{"id":"two","variantQtys":{"b":5},"variantOnHand":{"b":5}},{"id":"three"}]'::jsonb
  THEN RAISE EXCEPTION '🔴 v17.54: العرضُ الجديد لم يُكتب كاملُه (% · % · %)', r.on_hand, r.variants, r.locations; END IF;
  INSERT INTO v1754b_try (id, is_unlimited, variants) VALUES ('v1754b-open', true, '[{"id":"a","qty":4}]');
  IF (SELECT variants FROM v1754b_try WHERE id = 'v1754b-open') IS DISTINCT FROM '[{"id":"a","qty":4}]'::jsonb THEN RAISE EXCEPTION '🔴 v17.54: عرضٌ بلا حدّ تغيّرت كمّياتُه'; END IF;

  SELECT count(*)::text INTO v FROM public.deals d
   WHERE NOT COALESCE(d.is_unlimited, false) AND d.status IS DISTINCT FROM 'deleted'
     AND ((jsonb_typeof(d.variants) = 'array' AND EXISTS (SELECT 1 FROM jsonb_array_elements(d.variants) e WHERE NULLIF(e->>'qty','') IS NOT NULL AND NULLIF(e->>'onHand','') IS NULL))
       OR (jsonb_typeof(d.locations) = 'array' AND EXISTS (SELECT 1 FROM jsonb_array_elements(d.locations) e WHERE NULLIF(e->>'quantity','') IS NOT NULL AND NULLIF(e->>'onHand','') IS NULL)));
  IF v <> '0' THEN RAISE EXCEPTION '🔴 v17.54: بقي % عرضاً بلا كامل', v; END IF;
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'عروضٌ كُتب لأنواعها وفروعها كاملُها الآن', (SELECT count(*)::text FROM v1754b_fix)),
  (2, 'العرضُ الجديد بأنواعه وفروعه', 'جُرّب على هذا الخادم في جدولٍ مؤقّت: كُتب كاملُه')
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
