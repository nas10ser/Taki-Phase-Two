\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- v17.42 — ساعاتُ المتجر (على مدار الساعة · بعد منتصف الليل)، وأعمدةٌ يديرها الخادم
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- ① ساعاتُ العمل:
--    • متجرٌ يعمل على مدار الساعة لا يُقال عنه «يغلق بعد نصف ساعة» كلَّ ليلة، ولا يُغلق دقيقةً عند منتصف الليل.
--    • ودوامٌ يمتدّ بعد منتصف الليل دوامٌ واحد: يُحفظ في اليوم إلى ٢٤:٠٠ وفي التالي من ٠٠:٠٠، ويُحسب متّصلاً.
--    • ونهايةُ ٢٣:٥٩ (ما تكتبه النسخُ السابقة) نهايةُ اليوم.
--    • وساعاتٌ لا تُقرأ (وقتٌ ناقصٌ أو معكوس) لا حكمَ لها: المتجرُ كمن لم يضبط ساعاته. ولا تُحفظ بعد اليوم.
--    ولا يُفرض على متجرٍ ساعات: من لم يفعّلها مفتوحٌ دائماً، كما كان.
-- ② أعمدةٌ يديرها الخادم (عدّاداتٌ وحالاتٌ وأوقات) تبقى كما كتبها الخادم مهما أرسلت الواجهة. تُحفظ قيمُها بلا
--    رفض: الواجهةُ والتطبيقُ المثبَّت يُعيدان إرسالَ الصفّ كاملاً، ورفضُه يُسقط حفظاً سليماً.
-- ③ وما يُرسل يُفحص شكلُه وطولُه حين يتغيّر وحده: محفوظٌ قديمٌ لا يمنع صاحبَه من تعديل غيره. والطولُ يُقاس أيّاً كان
--    الطريق: كتابةً مباشرةً أو بدالّةِ خادمٍ تجري لطلب.
-- ④ وعرضٌ أخفته بلاغاتُ مشترين يعود حين تُغلق الإدارةُ بلاغاتِه كلَّها. كان النصُّ يَعِد التاجرَ بذلك ولا طريقَ إليه.
-- ⑤ وما يُضيفه حسابٌ واحدٌ في ساعةٍ له حدّ (إشعاراتٌ لنفسه · بلاغاتٌ · أجهزةٌ · عروض)، كالطلبات والشكاوى من قبل.
-- ⑥ ودوالُّ الخادم الداخليّة (تناديها القاعدةُ والمهامُّ المجدولةُ ودوالُّ الحافة) لا يناديها عميل.
--
-- 🪤 الحارسُ بصلاحيّة المنادي (`current_user` = دورُ الزائر أو المسجَّل حين تكتب الواجهةُ مباشرةً، ومالكُ الدالّة حين
--    تكتب دالّةُ خادم) — لا `taki_is_system_caller()`: البوتان يصلان بمفتاح الزائر وسرٍّ في الترويسة فتقول «ليس نظاماً».
-- 🪤 و`BEFORE INSERT` يجري على الصفّ المقترَح في كلّ `upsert` قبل فحص التعارض: فما يُصفَّر هناك يعود في `BEFORE UPDATE`
--    من المحفوظ، ولا يُستبدل وقتُ نشرٍ قديمٌ معقول (يصير «تجديداً» لم يطلبه أحد).
-- 🪤 والدوالُّ القائمة تُبدَّل ببصمة أجسامها: يُقبل الأصليُّ أو الجديد، ونصٌّ ثالثٌ يوقف الهجرةَ بلا تغيير.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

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

-- ما كانت عليه الدوالُّ القائمة — يُقارَن به بعد التعديل
-- لكلّ دالّةٍ نصٌّ معروفٌ أو أكثر (قبل ⇐ بعد)؛ يُختار ما يطابق هذا الخادم.
CREATE TEMP TABLE _v1742 ON COMMIT DROP AS
SELECT DISTINCT ON (k.fn) k.fn, k.md5_old, k.md5_new, p.oid AS proc, md5(p.prosrc) AS md5_before, p.prosecdef, p.proowner, p.provolatile,
       COALESCE(p.proacl::text, '(افتراضي)') AS acl, p.proconfig::text AS cfg
  FROM (VALUES
    ('store_is_open(jsonb,timestamp with time zone)',
     '196770b2381863f093a9ea79dd6fb51b', '6cc54005405410feab3195876469a9c6'),
    ('taki_dispatch_smart_alert(text,text[],jsonb,deals,text,text,double precision,double precision,boolean)',
     'cb8a313796651d78ff05e9762600f505', 'f9032b11b5318a89e1bc83b062b00d44'),
    ('taki_dispatch_smart_alert(text,text[],jsonb,deals,text,text,double precision,double precision,boolean)',
     '40eca2934e670d8de30d56e02a7332e9', '06c1e87f77897818320dcbb2b32e437b'),
    ('log_activity(text,text,text,jsonb)',
     'ecb9903c091f0628da8aed046197d4fa', '503712d9664c0f23d9e8958c3cbb63b4'),
    ('log_moderation_flag(text,text,text[])',
     'fa950c736add14c8ae20d1706480e701', 'de5c9f27d667caaace987f3c96d0c99c'),
    ('handle_deal_report_threshold()',
     '798138431af542452b6109ebdf379a07', '5922a97a65664b5a8d0b4856f07b2503')
  ) k(fn, md5_old, md5_new)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure('public.' || k.fn)
 ORDER BY k.fn, (md5(p.prosrc) IN (k.md5_old, k.md5_new)) DESC NULLS LAST;

DO $before$
DECLARE v_bad text;
BEGIN
    SELECT string_agg(fn || ' (' || COALESCE(md5_before, 'غير قائمة') || ')', ' · ') INTO v_bad
      FROM _v1742 WHERE md5_before IS NULL OR md5_before NOT IN (md5_old, md5_new);
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION '🔴 v17.42: على هذا الخادم نصٌّ ليس الذي نعرفه: % — لم يُغيَّر شيء', v_bad;
    END IF;
END
$before$;

-- ═══ المخطّطُ الداخليّ: لا يصله أحدٌ من واجهة البرمجة. قائمٌ على الخادم ولم يكن في ملفٍّ من المستودع. ═══
DO $schema$
BEGIN
    IF to_regnamespace('taki_internal') IS NULL THEN
        CREATE SCHEMA taki_internal AUTHORIZATION postgres;
    END IF;
END
$schema$;
GRANT USAGE ON SCHEMA taki_internal TO anon, authenticated, service_role, postgres;

-- ═══ ① ساعاتُ المتجر ═══
-- فتراتُ ثمانية أيّامٍ من اليوم المعطى بالدقائق، والمتلاصقُ يُضمّ وحده. NULL = لا تُقرأ.
-- 🪤 والموقعُ والبوتان يحسبان الحكمَ نفسَه عندهم: ما يتغيّر هنا يتغيّر معه حسابُهم.
CREATE OR REPLACE FUNCTION taki_internal.hours_spans(p_days jsonb, p_dow integer)
RETURNS int4multirange
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE
    c_time constant text := '^[0-9]{1,2}:[0-5][0-9]$';
    v_day   jsonb;
    v_shift jsonb;
    v_from  integer;
    v_to    integer;
    v_out   int4multirange := '{}';
BEGIN
    IF p_days IS NULL OR jsonb_typeof(p_days) <> 'object' THEN RETURN NULL; END IF;
    FOR v_off IN 0..7 LOOP
        v_day := p_days -> (((p_dow + v_off) % 7)::text);
        CONTINUE WHEN v_day IS NULL OR jsonb_typeof(v_day) = 'null';          -- يومٌ لم يُكتب = مغلق
        IF jsonb_typeof(v_day) <> 'array' THEN RETURN NULL; END IF;
        FOR v_shift IN SELECT e FROM jsonb_array_elements(v_day) AS e LOOP
            IF jsonb_typeof(v_shift) <> 'array'
               OR jsonb_typeof(v_shift -> 0) IS DISTINCT FROM 'string' OR jsonb_typeof(v_shift -> 1) IS DISTINCT FROM 'string'
               OR (v_shift ->> 0) !~ c_time OR (v_shift ->> 1) !~ c_time THEN
                RETURN NULL;
            END IF;
            v_from := split_part(v_shift ->> 0, ':', 1)::integer * 60 + split_part(v_shift ->> 0, ':', 2)::integer;
            v_to   := split_part(v_shift ->> 1, ':', 1)::integer * 60 + split_part(v_shift ->> 1, ':', 2)::integer;
            IF v_to = 1439 THEN v_to := 1440; END IF;                          -- ٢٣:٥٩ نهايةُ اليوم
            IF v_from > 1439 OR v_to > 1440 OR v_from >= v_to THEN RETURN NULL; END IF;
            v_out := v_out + int4multirange(int4range(v_off * 1440 + v_from, v_off * 1440 + v_to));
        END LOOP;
    END LOOP;
    RETURN v_out;
END
$function$;

CREATE OR REPLACE FUNCTION public.store_is_open(wh jsonb, at_ts timestamp with time zone DEFAULT now())
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    c_free constant jsonb := '{"open": true, "configured": false}';            -- لم يضبط ساعاته، أو لا تُقرأ
    v_local timestamp;
    v_now   integer;
    v_spans int4multirange;
    v_edge  integer;
BEGIN
    IF wh IS NULL OR jsonb_typeof(wh) <> 'object' OR (wh -> 'enabled') IS DISTINCT FROM 'true'::jsonb THEN
        RETURN c_free;
    END IF;
    v_local := at_ts AT TIME ZONE 'Asia/Riyadh';
    v_spans := taki_internal.hours_spans(wh -> 'days', EXTRACT(dow FROM v_local)::integer);
    IF v_spans IS NULL THEN RETURN c_free; END IF;
    v_now := EXTRACT(hour FROM v_local)::integer * 60 + EXTRACT(minute FROM v_local)::integer;

    SELECT upper(r) INTO v_edge FROM unnest(v_spans) AS r WHERE r @> v_now;
    IF FOUND THEN
        -- سبعةُ أيّامٍ متّصلة = لا يغلق: لا موعدَ إغلاقٍ يُقال
        RETURN jsonb_build_object('configured', true, 'open', true,
                                  'closes_in_min', CASE WHEN v_edge - v_now < 7 * 1440 THEN v_edge - v_now END);
    END IF;
    SELECT min(lower(r)) INTO v_edge FROM unnest(v_spans) AS r WHERE lower(r) > v_now;
    RETURN jsonb_build_object('configured', true, 'open', false, 'opens_in_min', v_edge - v_now);
END
$function$;

-- المتاجرُ المغلقة الآن تُخفيها القوائمُ لمن اختار «المفتوح الآن» — وهو الاختيارُ الافتراضيّ، فتُسأل مع كلّ فتحة.
-- كانت تقرأ صفوفَ المستخدمين كلَّها وتحسب ساعاتِ كلّ متجرٍ في كلّ نداء. فتُحفظ فتراتُ الأسبوع بالدقائق مرّةً عند الحفظ.
CREATE TABLE IF NOT EXISTS taki_internal.store_hours (
    store_id text PRIMARY KEY REFERENCES public.users (id) ON DELETE CASCADE,
    spans    int4multirange NOT NULL                       -- دقائقُ الأسبوع من منتصف ليل الأحد: [٠، ١٠٠٨٠)
);
ALTER TABLE taki_internal.store_hours OWNER TO postgres;
ALTER TABLE taki_internal.store_hours ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON taki_internal.store_hours FROM PUBLIC, anon, authenticated, service_role;
COMMENT ON TABLE taki_internal.store_hours IS 'فتراتُ عمل المتاجر التي فعّلت ساعاتِها، مشتقّةٌ من users.working_hours بمشغّلٍ — لا تُكتب باليد.';

-- فتراتُ الأسبوع لمن فعّل ساعاتِه وهي تُقرأ، وإلّا NULL.
CREATE OR REPLACE FUNCTION taki_internal.week_spans(wh jsonb)
RETURNS int4multirange
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
    SELECT CASE WHEN jsonb_typeof(wh) = 'object' AND wh -> 'enabled' = 'true'::jsonb
                THEN taki_internal.hours_spans(wh -> 'days', 0) * '{[0,10080)}'::int4multirange END
$function$;

CREATE OR REPLACE FUNCTION taki_internal.sync_store_hours()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE v_spans int4multirange := taki_internal.week_spans(NEW.working_hours);
BEGIN
    IF v_spans IS NULL THEN
        DELETE FROM taki_internal.store_hours h WHERE h.store_id = NEW.id;
    ELSE
        INSERT INTO taki_internal.store_hours AS h (store_id, spans) VALUES (NEW.id, v_spans)
            ON CONFLICT (store_id) DO UPDATE SET spans = EXCLUDED.spans;
    END IF;
    RETURN NULL;
END
$function$;
ALTER FUNCTION taki_internal.sync_store_hours() OWNER TO postgres;

CREATE OR REPLACE TRIGGER tr_store_hours_ins AFTER INSERT ON public.users
    FOR EACH ROW WHEN (NEW.working_hours IS NOT NULL) EXECUTE FUNCTION taki_internal.sync_store_hours();
CREATE OR REPLACE TRIGGER tr_store_hours_upd AFTER UPDATE ON public.users
    FOR EACH ROW WHEN (OLD.working_hours IS DISTINCT FROM NEW.working_hours) EXECUTE FUNCTION taki_internal.sync_store_hours();

DELETE FROM taki_internal.store_hours h
 WHERE NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = h.store_id AND taki_internal.week_spans(u.working_hours) IS NOT NULL);
INSERT INTO taki_internal.store_hours AS h (store_id, spans)
SELECT u.id, taki_internal.week_spans(u.working_hours) FROM public.users u WHERE taki_internal.week_spans(u.working_hours) IS NOT NULL
    ON CONFLICT (store_id) DO UPDATE SET spans = EXCLUDED.spans;

-- هذه الدالّةُ قائمةٌ على الخادم ولم تكن في ملفٍّ من المستودع: يُبدَّل النصُّ الذي نعرفه، ونصٌّ غيرُه يبقى ويُذكر في الجدول.
DO $closed$
DECLARE v_now text := (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = to_regprocedure('taki_internal.closed_store_ids()'));
BEGIN
    IF v_now IS NOT NULL AND v_now NOT IN ('41334177d51546d1a3fc423ab1e4ebd4', 'fab73c7c1caa98d79710b1064633a24c') THEN RETURN; END IF;
    EXECUTE $create$
CREATE OR REPLACE FUNCTION taki_internal.closed_store_ids()
RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'pg_temp'
AS $body$
    SELECT COALESCE(array_agg(h.store_id), ARRAY[]::text[])
      FROM taki_internal.store_hours h, (SELECT now() AT TIME ZONE 'Asia/Riyadh' AS t) l
     WHERE NOT h.spans @> (EXTRACT(dow FROM l.t) * 1440 + EXTRACT(hour FROM l.t) * 60 + EXTRACT(minute FROM l.t))::integer
$body$
    $create$;
    ALTER FUNCTION taki_internal.closed_store_ids() OWNER TO postgres;
    GRANT EXECUTE ON FUNCTION taki_internal.closed_store_ids() TO anon, authenticated, service_role;
END
$closed$;

-- ═══ ② التنبيهاتُ الذكيّة ═══
-- رقمٌ يُقرأ وفي مداه: رقمُ JSON أو نصُّ رقم. والغائبُ والفارغ لا شيءَ فيهما.
CREATE OR REPLACE FUNCTION taki_internal.num_ok(p jsonb, p_lo numeric, p_hi numeric)
RETURNS boolean
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE v_kind text := jsonb_typeof(p);
BEGIN
    IF v_kind IS NULL OR v_kind = 'null' THEN RETURN true; END IF;
    IF v_kind = 'string' AND (p #>> '{}') !~ '^-?[0-9]{1,6}([.][0-9]{1,20})?$' THEN RETURN false; END IF;
    IF v_kind NOT IN ('number', 'string') THEN RETURN false; END IF;
    RETURN (p #>> '{}')::numeric BETWEEN p_lo AND p_hi;
END
$function$;

CREATE OR REPLACE FUNCTION taki_internal.alert_rule_ok(p jsonb)
RETURNS boolean
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE v_kind text; v_key text;
BEGIN
    IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RETURN false; END IF;
    FOREACH v_key IN ARRAY ARRAY['regions', 'cities', 'malls', 'categories', 'keywords'] LOOP
        IF COALESCE(jsonb_typeof(p -> v_key), 'null') NOT IN ('null', 'array') THEN RETURN false; END IF;
    END LOOP;
    v_kind := COALESCE(jsonb_typeof(p -> 'coords'), 'null');
    IF v_kind NOT IN ('null', 'object') THEN RETURN false; END IF;
    IF v_kind = 'object' AND NOT (taki_internal.num_ok(p -> 'coords' -> 'lat', -90, 90)
                                  AND taki_internal.num_ok(p -> 'coords' -> 'lng', -180, 180)) THEN
        RETURN false;
    END IF;
    RETURN taki_internal.num_ok(p -> 'radiusKm', 0, 100000);
END
$function$;

-- ما يُعمل به من قواعد المستخدم: ما لا يُقرأ يُتجاوز وحده فلا يوقف نشرَ عرضٍ ولا تنبيهَ غيره،
-- ونطاقٌ بلا نقطةٍ أو بلا مسافةٍ ليس شرطاً (كما كان: يُتجاوز وتبقى بقيّةُ القاعدة).
CREATE OR REPLACE FUNCTION taki_internal.usable_alert_rules(p jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
    SELECT CASE WHEN jsonb_typeof(p) = 'array' THEN
        COALESCE((SELECT jsonb_agg(CASE WHEN r.v -> 'coords' ?& ARRAY['lat', 'lng'] AND r.v ? 'radiusKm' THEN r.v
                                        ELSE r.v - 'coords' - 'radiusKm' END ORDER BY t.o)
                    FROM jsonb_array_elements(p) WITH ORDINALITY AS t(e, o)
                   CROSS JOIN LATERAL (SELECT jsonb_strip_nulls(t.e) AS v) AS r
                   WHERE taki_internal.alert_rule_ok(t.e)), '[]'::jsonb) END
$function$;

CREATE FUNCTION pg_temp.v1742_put(p_fn text, p_from text, p_to text) RETURNS text
LANGUAGE plpgsql AS $put$
DECLARE v_def text; v_oid oid := to_regprocedure('public.' || p_fn);
BEGIN
    IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = v_oid) = (SELECT md5_new FROM _v1742 WHERE fn = p_fn) THEN RETURN 'قائم'; END IF;
    v_def := pg_get_functiondef(v_oid);
    IF (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from) <> 1 THEN
        RAISE EXCEPTION '🔴 v17.42: موضعُ التعديل في % ليس واحداً', p_fn;
    END IF;
    EXECUTE replace(v_def, p_from, p_to);
    RETURN 'عُدّل';
END
$put$;

SELECT pg_temp.v1742_put('taki_dispatch_smart_alert(text,text[],jsonb,deals,text,text,double precision,double precision,boolean)',
$from$
BEGIN
    is_follower := p_followed_merchants IS NOT NULL$from$,
$to$
BEGIN
    -- v17.42 — قاعدةٌ لا تُقرأ تُتجاوز وحدها
    p_smart_alerts := taki_internal.usable_alert_rules(p_smart_alerts);
    is_follower := p_followed_merchants IS NOT NULL$to$);

-- ═══ ③ ما يُقبل حفظُه ═══
CREATE OR REPLACE FUNCTION taki_internal.hours_ok(p jsonb)
RETURNS boolean
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
BEGIN
    IF p IS NULL OR jsonb_typeof(p) = 'null' THEN RETURN true; END IF;
    IF jsonb_typeof(p) <> 'object' OR octet_length(p::text) > 4096
       OR COALESCE(jsonb_typeof(p -> 'enabled'), 'null') NOT IN ('boolean', 'null') THEN
        RETURN false;
    END IF;
    -- المطفأةُ لا تُفحص فتراتُها: لا يقرؤها أحدٌ حتى تُفعَّل
    RETURN (p -> 'enabled') IS DISTINCT FROM 'true'::jsonb OR taki_internal.hours_spans(p -> 'days', 0) IS NOT NULL;
END
$function$;

CREATE OR REPLACE FUNCTION taki_internal.alerts_ok(p jsonb)
RETURNS boolean
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
BEGIN
    IF p IS NULL THEN RETURN true; END IF;
    IF jsonb_typeof(p) <> 'array' OR jsonb_array_length(p) > 50 OR octet_length(p::text) > 65536 THEN RETURN false; END IF;
    RETURN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p) AS e WHERE NOT taki_internal.alert_rule_ok(e));
END
$function$;

-- قائمةُ أصنافٍ أو فروع: كلُّ عنصرٍ كائنٌ قيمُه مفردة، إلّا الحقولَ المتداخلة المسمّاة (كائنٌ مفردُ القيم أو قائمةُ مثلِه).
CREATE OR REPLACE FUNCTION taki_internal.items_ok(p jsonb, p_nested text[] DEFAULT '{}')
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
    SELECT CASE COALESCE(jsonb_typeof(p), 'null')
        WHEN 'null' THEN true
        WHEN 'array' THEN jsonb_array_length(p) <= 500 AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(p) AS e
             WHERE jsonb_typeof(e) <> 'object'
                OR EXISTS (SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(e) = 'object' THEN e ELSE '{}' END) AS f
                            WHERE jsonb_typeof(f.value) IN ('object', 'array')
                              AND NOT (f.key = ANY (p_nested)
                                       AND CASE jsonb_typeof(f.value)
                                             WHEN 'array' THEN NOT EXISTS (
                                                 SELECT 1 FROM jsonb_array_elements(f.value) AS x
                                                  WHERE jsonb_typeof(x) <> 'object'
                                                     OR EXISTS (SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(x) = 'object' THEN x ELSE '{}' END) AS y
                                                                 WHERE jsonb_typeof(y.value) IN ('object', 'array')))
                                             ELSE NOT EXISTS (SELECT 1 FROM jsonb_each(f.value) AS y
                                                               WHERE jsonb_typeof(y.value) IN ('object', 'array')) END)))
        ELSE false END
$function$;

-- ═══ ④ حرّاسُ الكتابة المباشرة (بصلاحيّة المنادي) ═══
-- الحساب: شكلُ الساعات والتنبيهات أيّاً كان الكاتب، وما يديره الخادمُ لا يكتبه صاحبُ الصفّ.
CREATE OR REPLACE FUNCTION public.tr_client_write_users()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_hours  jsonb;
    v_alerts jsonb;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        v_hours := OLD.working_hours;
        v_alerts := OLD.smart_alerts;
    ELSE
        -- `upsert` يجري هنا أوّلاً: ما هو محفوظٌ أصلاً لا يُفحص ثانيةً
        SELECT u.working_hours, u.smart_alerts INTO v_hours, v_alerts FROM public.users u WHERE u.id = NEW.id;
    END IF;
    IF NEW.working_hours IS DISTINCT FROM v_hours AND NOT taki_internal.hours_ok(NEW.working_hours) THEN
        RAISE EXCEPTION 'ساعات العمل غير مكتملة: لكلّ فترةٍ وقتُ بدايةٍ ووقتُ نهايةٍ بعدها.' USING ERRCODE = 'P0001', HINT = 'P0037';
    END IF;
    IF NEW.smart_alerts IS DISTINCT FROM v_alerts AND NOT taki_internal.alerts_ok(NEW.smart_alerts) THEN
        RAISE EXCEPTION 'تعذّر حفظ التنبيهات: عددُها أكبر من المسموح أو فيها تنبيهٌ غير مكتمل.' USING ERRCODE = 'P0001', HINT = 'P0038';
    END IF;

    IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.email := OLD.email;
        NEW.bookings_count := OLD.bookings_count;
        NEW.total_bookings := OLD.total_bookings;
        NEW.total_spent := OLD.total_spent;
        NEW.referral_code := OLD.referral_code;
        NEW.referred_by_store := OLD.referred_by_store;
        NEW.telegram_link_otp := OLD.telegram_link_otp;
        NEW.telegram_link_otp_expires_at := OLD.telegram_link_otp_expires_at;
    ELSE
        NEW.email := NULLIF(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', '');
        NEW.bookings_count := 0;
        NEW.total_bookings := 0;
        NEW.total_spent := 0;
        NEW.referral_code := NULL;
        NEW.referred_by_store := NULL;
        NEW.telegram_link_otp := NULL;
        NEW.telegram_link_otp_expires_at := NULL;
    END IF;
    RETURN NEW;
END
$function$;

-- العرض: التقييمُ والعدّاداتُ والإخفاءُ والتجميدُ والمصدرُ من الخادم وحده، ووقتُ النشر لا يسبق الساعة.
CREATE OR REPLACE FUNCTION public.tr_client_write_deals()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    c_floor constant bigint := 1577836800000;                                    -- ٢٠٢٠: قبلها ليس وقتَ نشر
    v_now   bigint := (EXTRACT(epoch FROM now()) * 1000)::bigint;
    v_old   public.deals%ROWTYPE;
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' THEN
        v_old := OLD;
        NEW.rating_avg := OLD.rating_avg;
        NEW.rating_count := OLD.rating_count;
        NEW.auth_real_count := OLD.auth_real_count;
        NEW.auth_fake_count := OLD.auth_fake_count;
        NEW.bookings_count := OLD.bookings_count;
        NEW.views := OLD.views;
        NEW.clicks := OLD.clicks;
        NEW.reliability_score := OLD.reliability_score;
        NEW.hidden_by_reports_at := OLD.hidden_by_reports_at;
        NEW.subscription_frozen := OLD.subscription_frozen;
        NEW.coming_soon_notified_at := OLD.coming_soon_notified_at;
        NEW.sold_out := OLD.sold_out;
        NEW.source := OLD.source;
    ELSE
        SELECT * INTO v_old FROM public.deals d WHERE d.id = NEW.id;             -- `upsert` على عرضٍ قائم
        NEW.rating_avg := 0;
        NEW.rating_count := 0;
        NEW.auth_real_count := 0;
        NEW.auth_fake_count := 0;
        NEW.bookings_count := 0;
        NEW.views := 0;
        NEW.clicks := 0;
        NEW.reliability_score := 100;
        NEW.hidden_by_reports_at := NULL;
        NEW.subscription_frozen := false;
        NEW.coming_soon_notified_at := NULL;
        NEW.sold_out := false;
        NEW.source := 'web';
    END IF;

    -- ساعةُ جهازٍ متقدّمةٌ دقائقَ مقبولة؛ وما بعدها وقتُ الخادم. والقديمُ المعقولُ يبقى كما أُرسل.
    IF NEW.created_at IS NULL OR NEW.created_at < c_floor THEN
        NEW.created_at := COALESCE(CASE WHEN v_old.created_at >= c_floor THEN v_old.created_at END, v_now);
    ELSIF NEW.created_at > v_now + 600000 THEN
        NEW.created_at := v_now;
    END IF;
    -- نقطةٌ خارج الخريطة ليست نقطة
    IF NEW.map_lat IS NULL OR NEW.map_lng IS NULL
       OR NOT (NEW.map_lat BETWEEN -90 AND 90 AND NEW.map_lng BETWEEN -180 AND 180) THEN
        NEW.map_lat := NULL;
        NEW.map_lng := NULL;
    END IF;

    IF NEW.images IS DISTINCT FROM v_old.images
       AND (cardinality(NEW.images) > 12 OR EXISTS (SELECT 1 FROM unnest(NEW.images) AS i WHERE i IS NULL OR length(i) > 2000)) THEN
        RAISE EXCEPTION 'صورةٌ من صور العرض لم يكتمل رفعُها — احذفها ثم أضفها من جديد.' USING ERRCODE = 'P0001', HINT = 'P0040';
    END IF;
    IF (NEW.variants IS DISTINCT FROM v_old.variants AND NOT taki_internal.items_ok(NEW.variants))
       OR (NEW.options IS DISTINCT FROM v_old.options AND NOT taki_internal.items_ok(NEW.options, ARRAY['choices']))
       OR (NEW.locations IS DISTINCT FROM v_old.locations
           AND NOT taki_internal.items_ok(NEW.locations, ARRAY['variantQtys', 'variantOnHand', 'variantOff'])) THEN
        RAISE EXCEPTION 'خياراتُ العرض أو فروعُه لم تصل كاملة — حدّث الصفحة وأعد المحاولة.' USING ERRCODE = 'P0001', HINT = 'P0041';
    END IF;
    RETURN NEW;
END
$function$;

-- الطلب: المتجرُ متجرُ العرض، والأوقاتُ والحالاتُ التي يديرها الخادم منه.
CREATE OR REPLACE FUNCTION public.tr_client_write_bookings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_now    bigint := (EXTRACT(epoch FROM now()) * 1000)::bigint;
    v_store  text;
    v_booked bigint;
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.acknowledged_at := OLD.acknowledged_at;
        NEW.prep_time := OLD.prep_time;
        NEW.expiry_warned := OLD.expiry_warned;
        NEW.closing_warned := OLD.closing_warned;
        NEW.restocked_qty := OLD.restocked_qty;
        NEW.refund_restock := OLD.refund_restock;
        NEW.rating_prompt_at := OLD.rating_prompt_at;
        RETURN NEW;
    END IF;

    SELECT d.store_id INTO v_store FROM public.deals d WHERE d.id = NEW.deal_id;
    NEW.store_id := COALESCE(v_store, NEW.store_id);
    NEW.booked_quantity := GREATEST(COALESCE(NEW.booked_quantity, 1), 1);
    -- إعادةُ إرسال الطلب نفسِه (`upsert`) تحمل وقتَه المحفوظ، وساعةُ جهازٍ بعيدةٌ عن الخادم لا تُحسب منها المهلة
    SELECT b.booked_at INTO v_booked FROM public.bookings b WHERE b.barcode = NEW.barcode;
    IF v_booked IS NOT NULL THEN
        NEW.booked_at := v_booked;
    ELSIF NEW.booked_at IS NULL OR NEW.booked_at NOT BETWEEN v_now - 300000 AND v_now + 300000 THEN
        NEW.booked_at := v_now;
    END IF;
    NEW.created_at := now();
    NEW.source := 'web';
    NEW.expiry_warned := false;
    NEW.closing_warned := false;
    NEW.restocked_qty := 0;
    NEW.refund_state := NULL;
    NEW.refund_claimed_at := NULL;
    NEW.refunded_at := NULL;
    NEW.refund_ref := NULL;
    NEW.refund_amount := NULL;
    NEW.refund_reason := NULL;
    NEW.refund_by := NULL;
    NEW.refund_restock := NULL;
    NEW.rating_prompt_at := NULL;
    RETURN NEW;
END
$function$;

-- التقييم: ردُّ المتجر والإعجابُ والتاريخُ من الخادم، والاسمُ اسمُ الحساب.
CREATE OR REPLACE FUNCTION public.tr_client_write_ratings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_name text;
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
    SELECT NULLIF(btrim(u.name), '') INTO v_name FROM public.users u WHERE u.id = NEW.user_id;
    NEW.user_name := left(COALESCE(v_name, NULLIF(btrim(NEW.user_name), ''), 'مستخدم'), 80);
    NEW.reply := NULL;
    NEW.replied_at := NULL;
    NEW.replied_by := NULL;
    NEW.liked_by := '{}';
    NEW.like_count := 0;
    NEW.deleted_at := NULL;
    NEW.created_at := now();
    NEW.updated_at := now();
    RETURN NEW;
END
$function$;

-- الإشعار: يكتبه صاحبُه لنفسه بوقت الخادم، ولا يتغيّر بعدها إلّا «قُرئ».
CREATE OR REPLACE FUNCTION public.tr_client_write_notifications()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_read boolean;
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' THEN
        v_read := NEW.is_read;
        NEW := OLD;
        NEW.is_read := v_read;
        RETURN NEW;
    END IF;
    NEW.created_at := now();
    NEW.bot_pushed_at := NULL;
    RETURN NEW;
END
$function$;

-- الشكوى والبلاغ: يُفتحان مفتوحَين، وما تكتبه الإدارةُ والمتجرُ والمهلةُ يأتي بعدهما.
CREATE OR REPLACE FUNCTION public.tr_client_write_complaints()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
    NEW.status := 'open';
    NEW.admin_note := NULL;
    NEW.resolved_by := NULL;
    NEW.resolved_at := NULL;
    NEW.merchant_due_at := NULL;
    NEW.merchant_replied_at := NULL;
    NEW.attachments := '{}';                                                     -- تُربط بعد الرفع بـ`complaint_set_attachments`
    NEW.created_at := now();
    RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.tr_client_write_reports()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
    NEW.status := 'open';
    NEW.admin_note := NULL;
    NEW.resolved_by := NULL;
    NEW.resolved_at := NULL;
    NEW.created_at := now();
    RETURN NEW;
END
$function$;

-- ═══ ⑤ الأحجام ═══
-- سقفٌ واسعٌ لما يُرسله الحسابُ مباشرةً: نصُّ كلّ خانةٍ بالحروف، والصفُّ كلُّه بالبايت.
-- المعاملات: المفتاح · سقفُ الصفّ · سقفُ النصّ · ثمّ «عمود=سقف» لما يخصّه حدٌّ أضيق أو أوسع.
CREATE OR REPLACE FUNCTION public.tr_client_write_size()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    c_row  constant integer := TG_ARGV[1]::integer;
    c_text constant integer := TG_ARGV[2]::integer;
    v_caps jsonb := '{}';
    v_new  jsonb;
    v_old  jsonb;
    v_over text[];
    v_col  text;
    v_size integer;
    v_was  integer;
BEGIN
    -- مَن يُقاس ما يكتبه: الواجهةُ مباشرةً، ودالّةُ خادمٍ تجري لطلبٍ من واجهة البرمجة أو من خدمة الدخول.
    -- المهامُّ المجدولةُ والهجراتُ لا تُقاس، وتعديلٌ لم يُكبِّر الصفَّ (عدّادُ مشاهدةٍ مثلاً) يمرّ بلا حساب.
    IF current_user NOT IN ('authenticated', 'anon') THEN
        IF session_user NOT IN ('authenticator', 'supabase_auth_admin') THEN RETURN NEW; END IF;
        IF TG_OP = 'UPDATE' THEN
            IF pg_column_size(NEW) <= pg_column_size(OLD) THEN RETURN NEW; END IF;
        END IF;
    END IF;
    FOR i IN 3 .. TG_NARGS - 1 LOOP
        v_caps := v_caps || jsonb_build_object(split_part(TG_ARGV[i], '=', 1), split_part(TG_ARGV[i], '=', 2)::integer);
    END LOOP;
    v_new := to_jsonb(NEW);
    v_size := octet_length(NEW::text);
    SELECT array_agg(e.key) INTO v_over
      FROM jsonb_each(v_new) AS e
     WHERE jsonb_typeof(e.value) = 'string' AND length(e.value #>> '{}') > COALESCE((v_caps ->> e.key)::integer, c_text);
    IF v_over IS NULL AND v_size <= c_row THEN RETURN NEW; END IF;

    -- تجاوز حدّاً. يُرفض ما كبر في هذه الكتابة وحده: محفوظٌ قديمٌ كبيرٌ لا يمنع صاحبَه من تعديل غيره
    IF TG_OP = 'UPDATE' THEN
        v_old := to_jsonb(OLD);
        v_was := octet_length(OLD::text);
    ELSE
        EXECUTE format('SELECT to_jsonb(t), octet_length(t::text) FROM %I.%I t WHERE t.%I::text = $1', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_ARGV[0])
           INTO v_old, v_was USING v_new ->> TG_ARGV[0];                         -- `upsert` على صفٍّ قائم
    END IF;
    SELECT k INTO v_col FROM unnest(v_over) AS k WHERE length(v_new ->> k) > COALESCE(length(v_old ->> k), 0) LIMIT 1;
    IF v_col IS NOT NULL THEN
        RAISE EXCEPTION 'النصُّ أطولُ من المسموح (% حرف كحدٍّ أقصى): اختصره ثم أعد المحاولة.', COALESCE((v_caps ->> v_col)::integer, c_text)
              USING ERRCODE = 'P0001', HINT = 'P0039', DETAIL = v_col;
    END IF;
    -- صفٌّ دون السقف لا يعبره. وصفٌّ كان فوقه قبل هذا الحدّ (صورةٌ قديمةٌ محفوظةٌ نصّاً) يزيد في كلّ كتابةٍ ما تزيده الكتابةُ العاديّة
    IF v_size > c_row AND (v_was > c_row AND v_size <= v_was + 8192) IS NOT TRUE THEN
        RAISE EXCEPTION 'البياناتُ أكبرُ من المسموح: قلّل النصوص أو الخيارات ثم أعد المحاولة.'
              USING ERRCODE = 'P0001', HINT = 'P0039', DETAIL = TG_TABLE_NAME;
    END IF;
    RETURN NEW;
END
$function$;

-- ═══ ⑤ب العدد ═══
-- ما يُضيفه حسابٌ واحدٌ بالكتابة المباشرة في ساعة. صفٌّ جديدٌ يُعدّ، و`upsert` على صفٍّ قائمٍ تعديلٌ لا يُعدّ.
-- المعاملات: البادئة · المفتاح (فارغٌ حيث لا `upsert`) · العدد · المدّة بالثواني · ما يُقال.
-- 🪤 بصلاحيّة المالك (العدّادُ لا يُنادى من واجهة)، فمَن الكاتبُ يُسأل في شرط المشغّل لا هنا.
CREATE OR REPLACE FUNCTION public.tr_rate_limit_client()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_uid   text := auth.uid()::text;
    v_known boolean := false;
BEGIN
    IF v_uid IS NULL THEN RETURN NEW; END IF;                                    -- بلا هويّة: سياسةُ الجدول تردّه
    IF TG_ARGV[1] <> '' THEN
        EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I.%I t WHERE t.%I = ($1).%I)', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_ARGV[1], TG_ARGV[1]) INTO v_known USING NEW;
    END IF;
    IF NOT v_known AND NOT public._taki_user_is_admin(v_uid) THEN
        PERFORM public.taki_rate_check(TG_ARGV[0] || ':' || v_uid, TG_ARGV[2]::integer, TG_ARGV[3]::integer, TG_ARGV[4]);
    END IF;
    RETURN NEW;
END
$function$;

-- ═══ ⑤ج سجلّان ═══
-- سجلُّ العمليات تكتبه لوحةُ الإدارة، فلا يكتبه غيرُها. وأعلامُ الصور تُرسَل من جهاز صاحب الصورة، فلها حدّ.
SELECT pg_temp.v1742_put('log_activity(text,text,text,jsonb)',
$from$    SELECT user_type INTO v_user_type FROM users WHERE id = v_user_id;
$from$,
$to$    SELECT user_type INTO v_user_type FROM users WHERE id = v_user_id;
    IF v_user_type IS DISTINCT FROM 'admin' THEN RETURN; END IF;
$to$);
SELECT pg_temp.v1742_put('log_moderation_flag(text,text,text[])',
$from$  IF p_source NOT IN ('upload','chat','rating','deal') THEN RAISE EXCEPTION 'bad source'; END IF;
$from$,
$to$  IF p_source NOT IN ('upload','chat','rating','deal') THEN RAISE EXCEPTION 'bad source'; END IF;
  PERFORM public.taki_rate_check('mf1h:' || v_uid, 30, 3600, '⏳ محاولات كثيرة خلال وقت قصير — انتظر قليلاً ثم أعد المحاولة.');
$to$);

-- ═══ ⑥ عرضٌ أخفته بلاغاتُ مشترين ═══
-- العتبةُ تعدّ ما لم يُبتّ فيه وحده: بلاغٌ أغلقته الإدارةُ لا يُخفي العرضَ ثانيةً.
SELECT pg_temp.v1742_put('handle_deal_report_threshold()', $from$AND status <> 'dismissed'$from$,
                                                           $to$AND status NOT IN ('dismissed', 'resolved')$to$);
-- والأدمنُ يُقال له كيف يعود (الوعدُ يُكتب حيث يصير صحيحاً).
SELECT pg_temp.v1742_put('handle_deal_report_threshold()', $from$راجِعه من مركز البلاغات.'$from$,
                                                           $to$راجِعه من مركز البلاغات، ومتى أُغلقت بلاغاتُه كلُّها عاد للظهور.'$to$);
SELECT pg_temp.v1742_put('handle_deal_report_threshold()', $from$Review it in the Reports center.'$from$,
                                                           $to$Review it in the Reports center; it becomes visible again once all its reports are closed.'$to$);

-- وحين تُغلق الإدارةُ آخرَ بلاغٍ عنه يعود للظهور ويُخبَر التاجر — كما وُعد عند الإخفاء.
CREATE OR REPLACE FUNCTION public.tr_deal_reports_closed()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_store text; v_name text;
BEGIN
    IF EXISTS (SELECT 1 FROM public.reports r
                WHERE r.deal_id = NEW.deal_id AND r.status NOT IN ('dismissed', 'resolved')) THEN
        RETURN NULL;
    END IF;
    UPDATE public.deals SET hidden_by_reports_at = NULL
     WHERE id = NEW.deal_id AND hidden_by_reports_at IS NOT NULL
     RETURNING store_id, item_name INTO v_store, v_name;
    IF NOT FOUND THEN RETURN NULL; END IF;
    BEGIN                                                                        -- إشعارٌ لم يُكتب لا يُسقط قرارَ الإدارة
        INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
        VALUES (v_store,
                '✅ عاد عرضُك للظهور',
                '✅ Your offer is visible again',
                'راجعت الإدارةُ البلاغات عن «' || COALESCE(v_name, 'عرضك') || '» وعاد للظهور.',
                'The reports about "' || COALESCE(v_name, 'your offer') || '" have been reviewed and it is visible again.',
                'report',
                jsonb_build_object('audience', 'seller', 'dealId', NEW.deal_id),
                now());
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'tr_deal_reports_closed: %', SQLERRM;
    END;
    RETURN NULL;
END
$function$;

-- ═══ ⑦ ربطُ المشغّلات ═══
-- 🪤 الترتيبُ بالاسم: `tr_a00_` قبل كلّ حارسٍ قائم، فيرى ما بعده القيمَ المصحَّحة.
DO $triggers$
DECLARE r record;
BEGIN
    FOR r IN SELECT * FROM (VALUES
        ('users',          'tr_a00_client_write', 'BEFORE INSERT OR UPDATE', 'tr_client_write_users()'),
        ('deals',          'tr_a00_client_write', 'BEFORE INSERT OR UPDATE', 'tr_client_write_deals()'),
        ('bookings',       'tr_a00_client_write', 'BEFORE INSERT OR UPDATE', 'tr_client_write_bookings()'),
        ('ratings',        'tr_a00_client_write', 'BEFORE INSERT',           'tr_client_write_ratings()'),
        ('complaints',     'tr_a00_client_write', 'BEFORE INSERT',           'tr_client_write_complaints()'),
        ('reports',        'tr_a00_client_write', 'BEFORE INSERT',           'tr_client_write_reports()'),
        ('notifications',  'tr_a00_client_write', 'BEFORE INSERT OR UPDATE', 'tr_client_write_notifications()'),
        ('users',          'tr_a01_client_size',  'BEFORE INSERT OR UPDATE', $a$tr_client_write_size('id', '131072', '2000', 'name=200', 'shop=200', 'contact_phone=100')$a$),
        ('deals',          'tr_a01_client_size',  'BEFORE INSERT OR UPDATE', $a$tr_client_write_size('id', '131072', '2000', 'item_name=500', 'description=10000')$a$),
        ('store_profiles', 'tr_a01_client_size',  'BEFORE INSERT OR UPDATE', $a$tr_client_write_size('store_id', '65536', '4000')$a$),
        ('store_branches', 'tr_a01_client_size',  'BEFORE INSERT OR UPDATE', $a$tr_client_write_size('id', '32768', '2000', 'name_ar=200', 'name_en=200')$a$),
        ('bookings',       'tr_a01_client_size',  'BEFORE INSERT OR UPDATE', $a$tr_client_write_size('barcode', '131072', '4000', 'notes=20000')$a$),   -- `notes`: سطرٌ لكلّ قطعةٍ وإضافة
        ('user_addresses', 'tr_a01_client_size',  'BEFORE INSERT OR UPDATE', $a$tr_client_write_size('id', '16384', '2000')$a$),
        ('ratings',        'tr_a01_client_size',  'BEFORE INSERT OR UPDATE', $a$tr_client_write_size('id', '32768', '4000')$a$),
        ('complaints',     'tr_a01_client_size',  'BEFORE INSERT',           $a$tr_client_write_size('id', '65536', '10000')$a$),
        ('reports',        'tr_a01_client_size',  'BEFORE INSERT',           $a$tr_client_write_size('id', '16384', '4000')$a$),
        ('push_subscriptions', 'tr_a01_client_size', 'BEFORE INSERT OR UPDATE', $a$tr_client_write_size('endpoint', '8192', '2000')$a$)
      ) t(tbl, tg, ev, fn) LOOP
        EXECUTE format('CREATE OR REPLACE TRIGGER %I %s ON public.%I FOR EACH ROW EXECUTE FUNCTION public.%s', r.tg, r.ev, r.tbl, r.fn);
    END LOOP;
    -- الإشعار: ما يكتبه صاحبُه وحده. وما يكتبه الخادمُ مبنيٌّ من نصوصٍ لها سقفُها في جداولها.
    CREATE OR REPLACE TRIGGER tr_a01_client_size BEFORE INSERT ON public.notifications FOR EACH ROW WHEN (current_user IN ('authenticated', 'anon'))
        EXECUTE FUNCTION public.tr_client_write_size('id', '16384', '2000');
    -- وجداولُ لا تكتبها إلّا دوالُّ الخادم باسم طلب
    FOR r IN SELECT * FROM (VALUES
        ('complaint_replies',      'BEFORE INSERT',           $a$'id', '65536', '10000'$a$),
        ('booking_messages',       'BEFORE INSERT',           $a$'id', '16384', '2000'$a$),
        ('user_sessions',          'BEFORE INSERT OR UPDATE', $a$'id', '16384', '2000'$a$),
        ('contest_entries',        'BEFORE INSERT OR UPDATE', $a$'id', '65536', '4000'$a$),
        ('store_name_requests',    'BEFORE INSERT OR UPDATE', $a$'id', '32768', '4000'$a$),
        ('stock_links',            'BEFORE INSERT OR UPDATE', $a$'id', '16384', '2000'$a$),
        ('stock_integrations',     'BEFORE INSERT OR UPDATE', $a$'id', '1048576', '8000'$a$),
        ('merchant_gateways',      'BEFORE INSERT OR UPDATE', $a$'merchant_id', '32768', '4000'$a$),
        ('moderation_flags',       'BEFORE INSERT',           $a$'id', '131072', '20000'$a$),
        ('activity_log',           'BEFORE INSERT',           $a$'id', '131072', '20000'$a$),
        ('store_analytics_events', 'BEFORE INSERT',           $a$'id', '8192', '500'$a$),
        ('analytics_events',       'BEFORE INSERT',           $a$'id', '8192', '500'$a$)
      ) t(tbl, ev, args) WHERE to_regclass('public.' || t.tbl) IS NOT NULL LOOP
        EXECUTE format('CREATE OR REPLACE TRIGGER tr_a01_client_size %s ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tr_client_write_size(%s)', r.ev, r.tbl, r.args);
    END LOOP;
    FOR r IN SELECT * FROM (VALUES
        ('notifications',      'nt1h', 'id',       '60',  '⏳ إشعارات كثيرة خلال وقت قصير — انتظر قليلاً ثم أعد المحاولة.'),
        ('reports',            'rp1h', '',         '10',  '⏳ بلاغات كثيرة خلال وقت قصير — انتظر قليلاً ثم أعد المحاولة.'),
        ('push_subscriptions', 'ps1h', 'endpoint', '20',  '⏳ محاولات كثيرة خلال وقت قصير — انتظر قليلاً ثم أعد المحاولة.'),
        ('deals',              'dl1h', 'id',       '300', '⏳ عروض كثيرة خلال وقت قصير — انتظر قليلاً ثم أعد المحاولة.')
      ) t(tbl, pre, key, cap, msg) LOOP
        EXECUTE format($q$CREATE OR REPLACE TRIGGER tr_a02_client_rate BEFORE INSERT ON public.%I FOR EACH ROW WHEN (current_user IN ('authenticated', 'anon'))
                          EXECUTE FUNCTION public.tr_rate_limit_client(%L, %L, %L, '3600', %L)$q$, r.tbl, r.pre, r.key, r.cap, r.msg);
    END LOOP;
    CREATE OR REPLACE TRIGGER tr_deal_reports_closed AFTER UPDATE OF status ON public.reports
        FOR EACH ROW WHEN (NEW.deal_id IS NOT NULL AND NEW.status IN ('dismissed', 'resolved') AND OLD.status IS DISTINCT FROM NEW.status)
        EXECUTE FUNCTION public.tr_deal_reports_closed();
END
$triggers$;

-- ═══ ⑧ أبوابُ كتابةٍ لا تستعملها شاشةٌ ولا تطبيق ═══
-- سجلُّ محاولات الدفع وسجلُّ العمليات يكتبهما الخادم وحده، وتعديلُ التقييم بدالّته (`update_rating`) لا بالصفّ،
-- وجلساتُ المتواجدين بدالّتها (`session_heartbeat`).
DROP POLICY IF EXISTS payment_attempts_insert ON public.payment_attempts;
DROP POLICY IF EXISTS activity_insert_self ON public.activity_log;
DROP POLICY IF EXISTS ratings_update_own ON public.ratings;
DROP POLICY IF EXISTS sessions_upsert_self ON public.user_sessions;
DROP POLICY IF EXISTS sessions_update_self ON public.user_sessions;
REVOKE INSERT, UPDATE, DELETE ON public.payment_attempts, public.activity_log, public.user_sessions FROM anon, authenticated;
REVOKE UPDATE ON public.ratings FROM anon, authenticated;

-- الدوالُّ الداخليّةُ النقيّة يناديها الحارسُ بدور الكاتب؛ ودوالُّ المشغّلات لا تُنادى.
REVOKE ALL ON FUNCTION taki_internal.hours_spans(jsonb, integer), taki_internal.week_spans(jsonb), taki_internal.hours_ok(jsonb), taki_internal.num_ok(jsonb, numeric, numeric),
    taki_internal.alert_rule_ok(jsonb), taki_internal.usable_alert_rules(jsonb), taki_internal.alerts_ok(jsonb), taki_internal.items_ok(jsonb, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION taki_internal.hours_spans(jsonb, integer), taki_internal.week_spans(jsonb), taki_internal.hours_ok(jsonb), taki_internal.num_ok(jsonb, numeric, numeric),
    taki_internal.alert_rule_ok(jsonb), taki_internal.usable_alert_rules(jsonb), taki_internal.alerts_ok(jsonb), taki_internal.items_ok(jsonb, text[])
    TO anon, authenticated, service_role, postgres;
REVOKE ALL ON FUNCTION taki_internal.sync_store_hours() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tr_client_write_users(), public.tr_client_write_deals(), public.tr_client_write_bookings(), public.tr_client_write_ratings(),
    public.tr_client_write_complaints(), public.tr_client_write_reports(), public.tr_client_write_notifications(), public.tr_client_write_size(),
    public.tr_rate_limit_client(), public.tr_deal_reports_closed() FROM PUBLIC, anon, authenticated, service_role;


-- ═══ ⑧ب دوالُّ الخادم الداخليّة ═══
-- تناديها القاعدةُ والمهامُّ المجدولةُ ودوالُّ الحافة، ولا يناديها موقعٌ ولا تطبيقٌ ولا بوت: فلا تُنادى بحسابٍ ولا بزيارة.
-- 🪤 الاعتمادُ يُقرأ من هذا الخادم نفسِه: ما تذكره سياسةٌ أو قيدٌ أو عرضٌ أو دالّةٌ بصلاحيّة المنادي يُترك ويُسمّى في الجدول.
-- 🪤 وما كان لغير الحسابات والزوّار (المهامُّ بـ`postgres` · دوالُّ الحافة بـ`service_role`) يبقى كما كان، ولو كان مصدرُه المنحَ العامّ.
CREATE TEMP TABLE _v1742_ctx ON COMMIT DROP AS
          SELECT regexp_replace(p.prosrc, '--[^\n]*', '', 'g') AS txt FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE NOT p.prosecdef AND p.prokind IN ('f', 'p') AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND p.probin IS NULL
UNION ALL SELECT COALESCE(qual, '') || ' ' || COALESCE(with_check, '') FROM pg_policies
UNION ALL SELECT pg_get_viewdef(c.oid) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind IN ('v', 'm') AND n.nspname NOT IN ('pg_catalog', 'information_schema')
UNION ALL SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c WHERE c.contype = 'c'
UNION ALL SELECT pg_get_expr(d.adbin, d.adrelid) FROM pg_attrdef d
UNION ALL SELECT i.indexdef FROM pg_indexes i WHERE i.schemaname NOT IN ('pg_catalog', 'information_schema')
UNION ALL SELECT pg_get_triggerdef(t.oid) FROM pg_trigger t WHERE NOT t.tgisinternal AND t.tgqual IS NOT NULL;

-- مَن يبقى له ما كان: أدوارُ الخادم، ومَن تجري باسمه مهمّةٌ مجدولة
CREATE TEMP TABLE _v1742_keep ON COMMIT DROP AS
SELECT r.oid AS role, r.rolname::text AS name FROM pg_roles r
 WHERE r.rolname IN ('postgres', 'service_role', 'supabase_auth_admin', 'supabase_storage_admin', 'supabase_functions_admin', 'dashboard_user');
DO $cron$
BEGIN
    IF to_regclass('cron.job') IS NOT NULL THEN
        EXECUTE $q$INSERT INTO _v1742_keep SELECT DISTINCT r.oid, r.rolname::text FROM cron.job j JOIN pg_roles r ON r.rolname = j.username
                    WHERE r.rolname NOT IN ('anon', 'authenticated') AND NOT EXISTS (SELECT 1 FROM _v1742_keep k WHERE k.role = r.oid)$q$;
    END IF;
END
$cron$;

CREATE TEMP TABLE _v1742_inner ON COMMIT DROP AS
SELECT p.oid AS proc, p.proname::text AS fn, p.oid::regprocedure::text AS sig,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS by_visitor, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS by_account,
       ARRAY(SELECT k.name FROM _v1742_keep k WHERE has_function_privilege(k.role, p.oid, 'EXECUTE') ORDER BY 1) AS others,
       EXISTS (SELECT 1 FROM _v1742_ctx c WHERE c.txt ~ ('\m' || p.proname || '\s*\(')) AS needed
  FROM pg_proc p
 WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND p.prosecdef
   AND p.proname = ANY (ARRAY[
    '_apply_merchant_payment', '_booking_amount_due', '_booking_card', '_bot_profile', '_broadcast_campaign_core', '_bump_gateway_fail',
    '_gateway_masked', '_gateway_secret_live', '_gateway_secrets', '_gateway_write', '_refund_notify', '_stamp_gateway_verified', '_taki_apply_package',
    '_taki_apply_package_dry', '_taki_loc_declare', '_taki_loc_on_hand', '_taki_loc_seed', '_taki_rebuild_deal_branches', '_taki_set_off',
    '_taki_stock_app', '_taki_stock_apply', '_taki_stock_enqueue', '_taki_stock_event', '_taki_stock_token', '_taki_stock_token_set',
    '_taki_sub_payment_ok', '_taki_user_is_admin', '_taki_wathq_cfg', '_taki_wathq_enqueue', '_taki_wathq_key', 'analyst_weekly_pulse',
    'cleanup_old_activity', 'confirm_subscription_payment', 'direct_pay_on', 'enqueue_rating_reminders', 'ensure_active_subscription',
    'expire_due_bookings', 'expire_trials', 'find_email_by_phone', 'get_setting', 'increment_sponsorship_metric', 'merchant_setup_gaps',
    'notify_shops_closing_soon', 'pay_provider_on', 'prune_analytics_events', 'prune_device_push_tokens', 'prune_push_subscriptions',
    'purge_expired_accounts', 'purge_old_site_sessions', 'send_trial_ending_notifications', 'send_trial_warnings', 'taki_alert_dispatch',
    'taki_audit_payment_drift', 'taki_autocancel_blocked', 'taki_block_since', 'taki_booking_grace_hours', 'taki_booking_options_fault',
    'taki_cancel_abuse_scan', 'taki_capacity_check', 'taki_chat_after_close_hours', 'taki_chat_limits', 'taki_chat_window_open',
    'taki_complaint_escalation', 'taki_cron_health', 'taki_cron_seen_sync', 'taki_deliver_warnings', 'taki_delivery_dispatched',
    'taki_delivery_globally_on', 'taki_delivery_hold_stopped', 'taki_dispatch_coming_soon_window', 'taki_dispatch_smart_alert',
    'taki_expire_delivery_tracks', 'taki_expire_verifications', 'taki_geo_reverse_begin', 'taki_geo_reverse_store', 'taki_is_blocked_pair',
    'taki_issue_order_invoice', 'taki_merchant_setup_reminders', 'taki_merchant_vat_rate', 'taki_msg_setting', 'taki_open_holds', 'taki_outage_scope',
    'taki_process_booking_expiry', 'taki_prune_analytics', 'taki_prune_auth_audit', 'taki_prune_notifications', 'taki_prune_stock_inbox',
    'taki_prune_stock_parked', 'taki_prune_stock_queue', 'taki_prune_wathq_checks', 'taki_publish_block', 'taki_queue_email', 'taki_rate_check',
    'taki_reconcile_all_branch_display', 'taki_reconcile_branch_display', 'taki_reconcile_location_caps', 'taki_recur_campaigns', 'taki_refund_cap',
    'taki_refund_policy', 'taki_refund_remaining', 'taki_saturation', 'taki_season_reminders', 'taki_season_sync_theme', 'taki_season_theme_effective',
    'taki_set_on_hand', 'taki_set_store_card', 'taki_stock_inbound_guard', 'taki_stock_oauth_bind_salla', 'taki_stock_oauth_job_secret',
    'taki_stock_oauth_resolve_state', 'taki_stock_oauth_revoke', 'taki_stock_oauth_store', 'taki_stock_refresh_collect', 'taki_stock_refresh_dispatch',
    'taki_stock_refresh_periodic', 'taki_stock_set_inbound_secret', 'taki_stock_token_reap', 'taki_stock_token_refresh_claim',
    'taki_stock_token_refresh_done', 'taki_stock_token_refresh_kick', 'taki_stock_webhook', 'taki_store_grandfathered', 'taki_store_verified',
    'taki_store_window', 'taki_subscription_maintenance', 'taki_sync_deal_counters', 'taki_unfreeze_deals_within_cap', 'taki_user_in_campaign',
    'taki_user_spend', 'taki_verification_mode', 'taki_verification_policy', 'taki_verification_sla_alert', 'taki_wathq_collect',
    'taki_wathq_confirmation_sweep', 'taki_wathq_dispatch', 'taki_write_heartbeat', 'warn_expiring_bookings']);

DO $inner$
DECLARE r record; v_role text;
BEGIN
    FOR r IN SELECT * FROM _v1742_inner WHERE NOT needed AND (by_visitor OR by_account) LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
        FOREACH v_role IN ARRAY r.others LOOP
            IF NOT has_function_privilege(v_role, r.proc, 'EXECUTE') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', r.sig, v_role); END IF;
        END LOOP;
    END LOOP;
END
$inner$;
-- ═══ ⑨ التجربةُ الذاتيّة ═══
-- (أ) الدوالُّ النقيّة على حالاتٍ معروفة الجواب — سقوطُ واحدةٍ يُلغي الهجرةَ كلَّها.
DO $pure$
DECLARE
    -- ٢٠٢٧-٠١-٠٣ أحدٌ (٠) بتوقيت الرياض
    c_day constant timestamptz := '2027-01-03 00:00:00+03';
    r record; v_got text; v_bad text := '';
BEGIN
    FOR r IN SELECT * FROM (VALUES
        ('لم يضبط',            NULL,                                                                 600,  't,,,f'),
        ('مطفأة',              '{"enabled":false,"days":{"0":[["09:00","10:00"]]}}',                   1200, 't,,,f'),
        ('يومٌ عاديّ مفتوح',    '{"enabled":true,"days":{"0":[["09:00","22:00"]]}}',                    600,  't,720,,t'),
        ('قبل الفتح',          '{"enabled":true,"days":{"0":[["09:00","22:00"]]}}',                    480,  'f,,60,t'),
        ('لحظةُ الإغلاق',      '{"enabled":true,"days":{"0":[["09:00","22:00"]],"1":[["09:00","22:00"]]}}', 1320, 'f,,660,t'),
        ('الاثنين وحده',       '{"enabled":true,"days":{"1":[["09:00","22:00"]]}}',                    600,  'f,,1380,t'),
        ('لا يفتح أبداً',      '{"enabled":true,"days":{}}',                                          600,  'f,,,t'),
        ('على مدار الساعة',    '{"enabled":true,"days":{"0":[["00:00","24:00"]],"1":[["00:00","24:00"]],"2":[["00:00","24:00"]],"3":[["00:00","24:00"]],"4":[["00:00","24:00"]],"5":[["00:00","24:00"]],"6":[["00:00","24:00"]]}}', 1410, 't,,,t'),
        ('وبنهاية ٢٣:٥٩',      '{"enabled":true,"days":{"0":[["00:00","23:59"]],"1":[["00:00","23:59"]],"2":[["00:00","23:59"]],"3":[["00:00","23:59"]],"4":[["00:00","23:59"]],"5":[["00:00","23:59"]],"6":[["00:00","23:59"]]}}', 1439, 't,,,t'),
        ('بعد منتصف الليل',    '{"enabled":true,"days":{"0":[["16:00","24:00"]],"1":[["00:00","02:00"]]}}', 1430, 't,130,,t'),
        ('وقتٌ فارغ',          '{"enabled":true,"days":{"0":[["","22:00"]]}}',                         600,  't,,,f'),
        ('وقتٌ معكوس',         '{"enabled":true,"days":{"0":[["22:00","02:00"]]}}',                    600,  't,,,f'),
        ('يومٌ ليس قائمة',     '{"enabled":true,"days":{"3":"x"}}',                                   600,  't,,,f'),
        ('مفتاحٌ ليس منطقيّاً', '{"enabled":"x","days":{"0":[["09:00","10:00"]]}}',                     600,  't,,,f')
      ) AS t(label, wh, at_min, expected) LOOP
        SELECT concat_ws(',', left(s ->> 'open', 1), COALESCE(s ->> 'closes_in_min', ''), COALESCE(s ->> 'opens_in_min', ''), left(s ->> 'configured', 1)) INTO v_got
          FROM public.store_is_open(r.wh::jsonb, c_day + make_interval(mins => r.at_min)) AS s;
        IF v_got IS DISTINCT FROM r.expected THEN v_bad := v_bad || format(' · %s: %s بدل %s', r.label, v_got, r.expected); END IF;
    END LOOP;

    FOR r IN SELECT * FROM (VALUES
        ('ساعاتٌ سليمة',       taki_internal.hours_ok('{"enabled":true,"days":{"0":[["16:00","24:00"]],"1":[["00:00","02:00"]]}}'), true),
        ('ساعاتٌ بوقتٍ فارغ',  taki_internal.hours_ok('{"enabled":true,"days":{"0":[["","22:00"]]}}'), false),
        ('ساعاتٌ مطفأةٌ ناقصة', taki_internal.hours_ok('{"enabled":false,"days":{"0":[["","22:00"]]}}'), true),
        ('تنبيهٌ سليم',        taki_internal.alerts_ok('[{"cities":["riyadh_city"],"coords":{"lat":24.7,"lng":46.7},"radiusKm":5}]'), true),
        ('تنبيهٌ بنقطةٍ نصّيّة', taki_internal.alerts_ok('[{"coords":{"lat":"24.7","lng":"46.7"},"radiusKm":"5"}]'), true),
        ('تنبيهٌ بنقطةٍ ليست رقماً', taki_internal.alerts_ok('[{"coords":{"lat":"x","lng":46.7},"radiusKm":5}]'), false),
        ('تنبيهٌ ليس قاعدة',   taki_internal.alerts_ok('[1]'), false),
        ('أصنافٌ سليمة',       taki_internal.items_ok('[{"id":"a","label":"كبير","qty":3,"price":12.5}]'), true),
        ('صنفٌ فارغ',          taki_internal.items_ok('[null]'), false),
        ('صنفٌ اسمُه كائن',    taki_internal.items_ok('[{"id":"a","label":{},"qty":3}]'), false),
        ('خياراتٌ باختياراتها', taki_internal.items_ok('[{"id":"g","title":"الحجم","choices":[{"id":"1","label":"كبير","price":2}]}]', ARRAY['choices']), true),
        ('اختيارٌ فارغ',       taki_internal.items_ok('[{"id":"g","title":"الحجم","choices":[null]}]', ARRAY['choices']), false),
        ('فرعٌ بكميّات أصنافه', taki_internal.items_ok('[{"id":"l1","quantity":4,"variantQtys":{"a":4}}]', ARRAY['variantQtys', 'variantOnHand', 'variantOff']), true)
      ) AS t(label, got, expected) LOOP
        IF r.got IS DISTINCT FROM r.expected THEN v_bad := v_bad || format(' · %s', r.label); END IF;
    END LOOP;
    IF taki_internal.usable_alert_rules('[1,{"cities":["x"],"coords":{"lat":1},"radiusKm":5},{"cities":["y"]}]') <> '[{"cities":["x"]},{"cities":["y"]}]'::jsonb THEN
        v_bad := v_bad || ' · تنقيةُ التنبيهات';
    END IF;
    IF v_bad <> '' THEN RAISE EXCEPTION '🔴 v17.42: التجربةُ الذاتيّة سقطت%', v_bad; END IF;
END
$pure$;

-- (ب) الحرّاسُ على جداول هذا الخادم بدور المسجَّل: صفٌّ فارغٌ يمرّ بكلّ حارسٍ أوّلاً ثمّ يردّه جدولُه — وخطأٌ من داخل الحارس
--     (عمودٌ ناقصٌ أو نوعٌ آخر) يُلغي الهجرة. ثمّ كتابةٌ حقيقيّةٌ باسم صاحب صفٍّ قائمٍ على عرضه وحسابه وطلبه وإشعاره:
--     قيمةٌ بقيت كما أُرسلت تُلغيها. وكلُّ ذلك يُتراجَع عنه.
CREATE FUNCTION pg_temp.v1742_probe() RETURNS void
LANGUAGE plpgsql AS $probe$
DECLARE v_tbl text; v_where text; v_said text;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY['users', 'deals', 'bookings', 'ratings', 'complaints', 'reports', 'store_profiles', 'store_branches', 'user_addresses',
                                 'notifications', 'push_subscriptions'] LOOP
        BEGIN
            SET LOCAL ROLE authenticated;
            EXECUTE format('INSERT INTO public.%I DEFAULT VALUES', v_tbl);
            RAISE EXCEPTION USING ERRCODE = 'T1742';
        EXCEPTION
            WHEN SQLSTATE 'T1742' THEN NULL;
            WHEN OTHERS THEN
                GET STACKED DIAGNOSTICS v_where = PG_EXCEPTION_CONTEXT, v_said = MESSAGE_TEXT;
                IF v_where LIKE '%tr\_client\_%' OR v_where LIKE '%tr\_rate\_limit\_client%' THEN
                    RAISE EXCEPTION '🔴 v17.42: حارسُ «%» لا يعمل على هذا الخادم: % (%)', v_tbl, v_said, SQLSTATE;
                END IF;
        END;
    END LOOP;
    SET LOCAL ROLE authenticated;
    PERFORM taki_internal.items_ok('[{"id":"a"}]'), taki_internal.hours_ok('{"enabled":true,"days":{"0":[["09:00","10:00"]]}}'), taki_internal.alerts_ok('[{"cities":["x"]}]'),
            public.store_is_open('{"enabled":true,"days":{"0":[["09:00","10:00"]]}}'), taki_internal.closed_store_ids();
    SET LOCAL ROLE anon;
    PERFORM public.store_is_open('{"enabled":true,"days":{"0":[["09:00","10:00"]]}}'), taki_internal.closed_store_ids();
    RESET ROLE;
END
$probe$;

-- كتابةٌ باسم حسابٍ ثمّ سؤالٌ عن أثرها ثمّ تراجعٌ عنها. الجواب: سليم · تغيّر · أو لِمَ لم تُجرَّب
CREATE FUNCTION pg_temp.v1742_try(p_uid text, p_sql text, p_ask text) RETURNS text
LANGUAGE plpgsql AS $try$
DECLARE v_rows integer; v_ok boolean; v_said text;
BEGIN
    IF p_uid IS NULL THEN RETURN 'لا صفَّ يُجرَّب عليه'; END IF;
    BEGIN
        PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
        SET LOCAL ROLE authenticated;
        EXECUTE p_sql;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        RESET ROLE;
        IF v_rows = 1 THEN EXECUTE p_ask INTO v_ok; END IF;
        v_said := CASE WHEN v_rows <> 1 THEN 'لم يُكتب صفّ' WHEN v_ok THEN 'سليم' ELSE 'تغيّر' END;
        RAISE EXCEPTION USING ERRCODE = 'T1742';
    EXCEPTION
        WHEN SQLSTATE 'T1742' THEN RETURN v_said;
        WHEN OTHERS THEN RETURN 'تعذّرت (' || SQLSTATE || ')';
    END;
END
$try$;
DO $probed$ BEGIN PERFORM pg_temp.v1742_probe(); END $probed$;
CREATE TEMP TABLE _v1742_probe ON COMMIT DROP AS
SELECT 1 AS n, 'عرض' AS what, pg_temp.v1742_try(d.store_id,
           format('UPDATE public.deals SET views = 987654321, rating_avg = 4.99 WHERE id = %L', d.id),
           format('SELECT views IS NOT DISTINCT FROM %L::integer AND rating_avg IS NOT DISTINCT FROM %L::numeric FROM public.deals WHERE id = %L', d.views, d.rating_avg, d.id)) AS said
  FROM (SELECT 1) one LEFT JOIN LATERAL (SELECT d.* FROM public.deals d JOIN public.users u ON u.id = d.store_id
         WHERE d.status <> 'deleted' AND u.user_type = 'seller' AND u.deleted_at IS NULL AND COALESCE(u.is_suspended, false) = false ORDER BY d.created_at DESC LIMIT 1) d ON true
UNION ALL
SELECT 2, 'حساب', pg_temp.v1742_try(u.id,
           format('UPDATE public.users SET total_spent = 987654, bookings_count = 98765, total_bookings = 98765 WHERE id = %L', u.id),
           format('SELECT total_spent IS NOT DISTINCT FROM %L::numeric AND bookings_count IS NOT DISTINCT FROM %L::integer AND total_bookings IS NOT DISTINCT FROM %L::integer FROM public.users WHERE id = %L',
                  u.total_spent, u.bookings_count, u.total_bookings, u.id))
  FROM (SELECT 1) one LEFT JOIN LATERAL (SELECT u.* FROM public.users u WHERE u.user_type = 'buyer' AND u.deleted_at IS NULL AND COALESCE(u.is_suspended, false) = false ORDER BY u.created_at DESC LIMIT 1) u ON true
UNION ALL
SELECT 3, 'طلب', pg_temp.v1742_try(b.user_id,
           format('UPDATE public.bookings SET acknowledged_at = now() + interval ''9 days'', restocked_qty = 98765, expiry_warned = NOT COALESCE(expiry_warned, false) WHERE barcode = %L', b.barcode),
           format('SELECT acknowledged_at IS NOT DISTINCT FROM %L::timestamptz AND restocked_qty IS NOT DISTINCT FROM %L::integer AND expiry_warned IS NOT DISTINCT FROM %L::boolean FROM public.bookings WHERE barcode = %L',
                  b.acknowledged_at, b.restocked_qty, b.expiry_warned, b.barcode))
  FROM (SELECT 1) one LEFT JOIN LATERAL (SELECT b.* FROM public.bookings b JOIN public.users u ON u.id = b.user_id
         WHERE u.deleted_at IS NULL AND COALESCE(u.is_suspended, false) = false ORDER BY b.booked_at DESC LIMIT 1) b ON true
UNION ALL
SELECT 4, 'إشعار', pg_temp.v1742_try(n.user_id,
           format('UPDATE public.notifications SET title_ar = ''v1742'', created_at = ''2001-01-01'', is_read = NOT COALESCE(is_read, false) WHERE id = %L', n.id),
           format('SELECT title_ar IS NOT DISTINCT FROM %L AND created_at IS NOT DISTINCT FROM %L::timestamptz AND is_read IS DISTINCT FROM %L::boolean FROM public.notifications WHERE id = %L',
                  n.title_ar, n.created_at, COALESCE(n.is_read, false), n.id))
  FROM (SELECT 1) one LEFT JOIN LATERAL (SELECT n.* FROM public.notifications n JOIN public.users u ON u.id = n.user_id WHERE u.deleted_at IS NULL ORDER BY n.created_at DESC LIMIT 1) n ON true
UNION ALL
SELECT 5, 'إشعارٌ جديد', pg_temp.v1742_try(u.id,
           format('INSERT INTO public.notifications (id, user_id, title_ar, title_en, body_ar, body_en, type, created_at, bot_pushed_at) VALUES (''v1742-probe'', %L, ''-'', ''-'', ''-'', ''-'', ''system'', ''2001-01-01'', now())', u.id),
           format('SELECT created_at = now() AND bot_pushed_at IS NULL AND EXISTS (SELECT 1 FROM public.rate_limit_counters c WHERE c.bucket_key = %L) FROM public.notifications WHERE id = ''v1742-probe''', 'nt1h:' || u.id))
  FROM (SELECT 1) one LEFT JOIN LATERAL (SELECT u.id FROM public.users u WHERE u.user_type = 'buyer' AND u.deleted_at IS NULL ORDER BY u.created_at DESC LIMIT 1) u ON true;
DO $tried$
DECLARE v_bad text;
BEGIN
    SELECT string_agg(what, ' · ') INTO v_bad FROM _v1742_probe WHERE said = 'تغيّر';
    IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.42: ما يديره الخادمُ كتبه صاحبُ الصفّ: %', v_bad; END IF;
END
$tried$;

-- ═══ ⑩ التحقّق — آخرُ كتلةٍ قبل الجدول، وما يسقط فيها يُلغي كلَّ ما فوقها ═══
DO $verify$
DECLARE v_bad text;
BEGIN
    SELECT string_agg(v.fn, ' · ') INTO v_bad
      FROM _v1742 v JOIN pg_proc p ON p.oid = v.proc
     WHERE md5(p.prosrc) <> v.md5_new OR p.prosecdef <> v.prosecdef OR p.proowner <> v.proowner OR p.provolatile <> v.provolatile
        OR (COALESCE(p.proacl::text, '(افتراضي)') <> v.acl AND NOT EXISTS (SELECT 1 FROM _v1742_inner i WHERE i.proc = v.proc))   -- والداخليّةُ أُغلقت أعلاه
        OR p.proconfig::text IS DISTINCT FROM v.cfg;
    IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.42: دالّةٌ لم تصر كما يجب: %', v_bad; END IF;

    -- الحارسُ أوّلُ حرّاسنا (`tr_…`) على جدوله، ومفعَّل. وما يسبقه بغير هذا الاسم يُذكر في الجدول
    SELECT string_agg(w.tbl, ' · ') INTO v_bad
      FROM (VALUES ('users'), ('deals'), ('bookings'), ('ratings'), ('complaints'), ('reports'), ('notifications')) w(tbl)
     WHERE (SELECT t.tgname FROM pg_trigger t
             WHERE t.tgrelid = ('public.' || w.tbl)::regclass AND NOT t.tgisinternal AND t.tgenabled = 'O' AND (t.tgtype::integer & 2) = 2
               AND t.tgname LIKE 'tr\_%'
             ORDER BY t.tgname::text COLLATE "C" LIMIT 1) IS DISTINCT FROM 'tr_a00_client_write';
    IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.42: الحارسُ ليس أوّلَ مشغّلات: %', v_bad; END IF;
    SELECT string_agg(w.tbl, ' · ') INTO v_bad
      FROM unnest(ARRAY['users', 'deals', 'store_profiles', 'store_branches', 'bookings', 'user_addresses', 'ratings', 'complaints', 'reports', 'notifications', 'push_subscriptions',
                        'complaint_replies', 'booking_messages', 'user_sessions', 'contest_entries', 'store_name_requests', 'stock_links', 'stock_integrations', 'merchant_gateways',
                        'moderation_flags', 'activity_log', 'store_analytics_events', 'analytics_events']) w(tbl)
     WHERE to_regclass('public.' || w.tbl) IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum > 0 AND NOT a.attisdropped
                        WHERE t.tgrelid = to_regclass('public.' || w.tbl) AND t.tgname = 'tr_a01_client_size' AND t.tgenabled = 'O'
                          AND a.attname = split_part(encode(t.tgargs, 'escape'), '\000', 1));                       -- والمفتاحُ عمودٌ في الجدول نفسِه
    IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.42: حدودُ الأحجام ليست على: %', v_bad; END IF;
    IF (SELECT string_agg(t.tgrelid::regclass::text, ',' ORDER BY t.tgrelid::regclass::text COLLATE "C") FROM pg_trigger t
         WHERE t.tgname = 'tr_a02_client_rate' AND t.tgenabled = 'O' AND t.tgqual IS NOT NULL) IS DISTINCT FROM 'deals,notifications,push_subscriptions,reports' THEN
        RAISE EXCEPTION '🔴 v17.42: حدودُ العدد ليست على جداولها الأربعة';
    END IF;

    -- المغلقةُ الآن من الفترات المحفوظة هي المغلقةُ بحساب كلّ متجرٍ وحده
    SELECT string_agg(u.id, ' · ') INTO v_bad FROM public.users u
     WHERE (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = to_regprocedure('taki_internal.closed_store_ids()')) = 'fab73c7c1caa98d79710b1064633a24c'
       AND (u.working_hours IS NOT NULL AND NOT (public.store_is_open(u.working_hours, now()) ->> 'open')::boolean)
        IS DISTINCT FROM (u.id = ANY (taki_internal.closed_store_ids()));
    IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.42: المتاجرُ المغلقة لا تطابق حسابَ ساعاتها (% متجراً)', cardinality(string_to_array(v_bad, ' · ')); END IF;

    -- الحرّاسُ بصلاحيّة المنادي: بصلاحيّة المالك لا يمنعون أحداً
    SELECT string_agg(p.proname, ' · ') INTO v_bad FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'tr\_client\_write\_%' AND p.prosecdef;
    IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.42: حارسٌ بصلاحيّة المالك: %', v_bad; END IF;

    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                AND policyname IN ('payment_attempts_insert', 'activity_insert_self', 'ratings_update_own', 'sessions_upsert_self', 'sessions_update_self'))
       OR has_table_privilege('authenticated', 'public.user_sessions', 'INSERT') OR has_table_privilege('authenticated', 'public.user_sessions', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.payment_attempts', 'INSERT') OR has_table_privilege('authenticated', 'public.activity_log', 'INSERT')
       OR has_table_privilege('authenticated', 'public.ratings', 'UPDATE') OR NOT has_table_privilege('authenticated', 'public.ratings', 'INSERT') THEN
        RAISE EXCEPTION '🔴 v17.42: أبوابُ الكتابة ليست كما يجب';
    END IF;

    -- الدوالُّ الداخليّة: ما لم يُغلق يُذكر في الجدول ولا يوقف ما فوقه، ومَن كان له حقٌّ من أدوار الخادم بقي له
    SELECT string_agg(i.fn || ' ⇐ ' || o.name, ' · ') INTO v_bad FROM _v1742_inner i CROSS JOIN LATERAL unnest(i.others) o(name)
     WHERE NOT has_function_privilege(o.name, i.proc, 'EXECUTE');
    IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.42: دورٌ من أدوار الخادم فقد دالّةً يناديها: %', v_bad; END IF;
END
$verify$;

-- ═══ ⑪ النتيجة — تُقرأ ولا تُكتب ═══
SELECT x.item AS "البند", x.val AS "القيمة", x.ok AS "الحال"
  FROM (VALUES
    (1,  'الخادم', COALESCE(inet_server_addr()::text, 'محليّ') || ' · ' || current_database() || ' · PostgreSQL ' || current_setting('server_version'), '✅'),
    (2,  'دوالُّ عُدّلت', (SELECT count(*) FILTER (WHERE md5_before = md5_old) || ' الآن · ' || count(*) FILTER (WHERE md5_before = md5_new) || ' كانت قائمة' FROM _v1742), '✅'),
    (3,  'متاجرُ فعّلت ساعاتِها', (SELECT count(*)::text FROM public.users u WHERE jsonb_typeof(u.working_hours) = 'object' AND u.working_hours -> 'enabled' = 'true'::jsonb), 'ℹ️'),
    (4,  'منها ساعاتٌ لا تُقرأ (تُعامل كمن لم يضبطها)', (SELECT count(*)::text FROM public.users u WHERE u.working_hours IS NOT NULL AND NOT taki_internal.hours_ok(u.working_hours)),
         CASE WHEN EXISTS (SELECT 1 FROM public.users u WHERE u.working_hours IS NOT NULL AND NOT taki_internal.hours_ok(u.working_hours)) THEN '⚠️' ELSE '✅' END),
    (5,  'حساباتٌ في تنبيهاتها ما لا يُقرأ (يُتجاوز وحده)', (SELECT count(*)::text FROM public.users u WHERE NOT taki_internal.alerts_ok(u.smart_alerts)),
         CASE WHEN EXISTS (SELECT 1 FROM public.users u WHERE NOT taki_internal.alerts_ok(u.smart_alerts)) THEN '⚠️' ELSE '✅' END),
    (6,  'عروضٌ بوقت نشرٍ أو نقطةٍ لا تصحّ', (SELECT count(*)::text FROM public.deals d WHERE d.created_at > (EXTRACT(epoch FROM now()) * 1000)::bigint + 600000 OR d.created_at < 1577836800000
              OR (d.map_lat IS NOT NULL AND NOT (d.map_lat BETWEEN -90 AND 90 AND COALESCE(d.map_lng, 999) BETWEEN -180 AND 180))),
         CASE WHEN EXISTS (SELECT 1 FROM public.deals d WHERE d.created_at > (EXTRACT(epoch FROM now()) * 1000)::bigint + 600000 OR d.created_at < 1577836800000
              OR (d.map_lat IS NOT NULL AND NOT (d.map_lat BETWEEN -90 AND 90 AND COALESCE(d.map_lng, 999) BETWEEN -180 AND 180))) THEN '⚠️' ELSE '✅' END),
    (7,  'عروضٌ بخياراتٍ أو فروعٍ لا تصحّ', (SELECT count(*)::text FROM public.deals d WHERE NOT (taki_internal.items_ok(d.variants) AND taki_internal.items_ok(d.options, ARRAY['choices'])
              AND taki_internal.items_ok(d.locations, ARRAY['variantQtys', 'variantOnHand', 'variantOff']))),
         CASE WHEN EXISTS (SELECT 1 FROM public.deals d WHERE NOT (taki_internal.items_ok(d.variants) AND taki_internal.items_ok(d.options, ARRAY['choices'])
              AND taki_internal.items_ok(d.locations, ARRAY['variantQtys', 'variantOnHand', 'variantOff']))) THEN '⚠️' ELSE '✅' END),
    (8,  'عروضٌ بصورةٍ لم تُرفع (محفوظةٌ نصّاً)', (SELECT count(*)::text FROM public.deals d WHERE EXISTS (SELECT 1 FROM unnest(d.images) i WHERE length(i) > 2000)),
         CASE WHEN EXISTS (SELECT 1 FROM public.deals d WHERE EXISTS (SELECT 1 FROM unnest(d.images) i WHERE length(i) > 2000)) THEN '⚠️' ELSE '✅' END),
    (9,  'أكبرُ صفٍّ محفوظ (بايت): عرض · حساب · طلب · تقييم', (SELECT COALESCE(max(octet_length(d::text)), 0) FROM public.deals d) || ' · ' || (SELECT COALESCE(max(octet_length(u::text)), 0) FROM public.users u)
              || ' · ' || (SELECT COALESCE(max(octet_length(b::text)), 0) FROM public.bookings b) || ' · ' || (SELECT COALESCE(max(octet_length(r::text)), 0) FROM public.ratings r), 'ℹ️'),
    (10, 'طلباتٌ متجرُها غيرُ متجر عرضها', (SELECT count(*)::text FROM public.bookings b JOIN public.deals d ON d.id = b.deal_id WHERE b.store_id <> d.store_id),
         CASE WHEN EXISTS (SELECT 1 FROM public.bookings b JOIN public.deals d ON d.id = b.deal_id WHERE b.store_id <> d.store_id) THEN '⚠️' ELSE '✅' END),
    (11, 'عروضٌ مخفيّةٌ ببلاغات · منها ما أُغلقت بلاغاتُه كلُّها', (SELECT count(*) || ' · ' || count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM public.reports r
              WHERE r.deal_id = d.id AND r.status NOT IN ('dismissed', 'resolved'))) FROM public.deals d WHERE d.hidden_by_reports_at IS NOT NULL), 'ℹ️'),
    (12, 'محاولاتُ دفعٍ مسجَّلة', (SELECT count(*)::text FROM public.payment_attempts), 'ℹ️'),
    (13, 'تجربةُ كتابةٍ باسم صاحبها (تُراجَع)', (SELECT string_agg(what || ': ' || said, ' · ' ORDER BY n) FROM _v1742_probe),
         CASE WHEN (SELECT bool_and(said = 'سليم') FROM _v1742_probe) THEN '✅' ELSE '➖' END),
    (14, 'متاجرُ مغلقةٌ الآن بساعاتها · دالّتُها', cardinality(taki_internal.closed_store_ids()) || ' · ' ||
          CASE WHEN (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = 'taki_internal.closed_store_ids()'::regprocedure) = 'fab73c7c1caa98d79710b1064633a24c' THEN 'الجديدة' ELSE 'نصٌّ آخر بقي كما هو' END, '✅'),
    (15, 'مشغّلاتٌ تجري قبل الحارس (غيرُ ختم آخر تعديل)', COALESCE((SELECT string_agg(t.tgrelid::regclass || ' ' || t.tgname, ' · ') FROM pg_trigger t
          JOIN pg_trigger g ON g.tgrelid = t.tgrelid AND g.tgname = 'tr_a00_client_write'
         WHERE NOT t.tgisinternal AND t.tgenabled <> 'D' AND (t.tgtype::integer & 2) = 2 AND t.tgname::text COLLATE "C" < g.tgname::text COLLATE "C"
           AND t.tgname NOT LIKE 'set\_updated\_at\_%'), 'لا شيء'), 'ℹ️'),
    (16, 'دوالُّ داخليّةٌ كانت تُنادى بحساب · بزيارة', (SELECT count(*) FILTER (WHERE by_account) || ' · ' || count(*) FILTER (WHERE by_visitor) || ' من ' || count(*)
              || COALESCE(' — منها: ' || string_agg(fn, ' · ' ORDER BY fn) FILTER (WHERE (by_account OR by_visitor)
                   AND fn IN ('_gateway_secrets', '_apply_merchant_payment', '_gateway_write', '_stamp_gateway_verified', 'taki_queue_email', 'taki_rate_check', 'find_email_by_phone')), '') FROM _v1742_inner), 'ℹ️'),
    (17, 'وما بقي منها كذلك بعد هذه الهجرة', COALESCE((SELECT string_agg(fn || CASE WHEN needed THEN ' (يحتاجها سياقُ عميل)' ELSE '' END, ' · ' ORDER BY fn) FROM _v1742_inner
              WHERE has_function_privilege('authenticated', proc, 'EXECUTE') OR has_function_privilege('anon', proc, 'EXECUTE')), 'لا شيء'),
         CASE WHEN EXISTS (SELECT 1 FROM _v1742_inner WHERE has_function_privilege('authenticated', proc, 'EXECUTE') OR has_function_privilege('anon', proc, 'EXECUTE')) THEN '⚠️' ELSE '✅' END),
    (18, 'أكثرُ ما كُتب لحسابٍ في ساعة: إشعارات · بلاغات', (SELECT COALESCE(max(c), 0) FROM (SELECT count(*) AS c FROM public.notifications GROUP BY user_id, date_trunc('hour', created_at)) n)
              || ' · ' || (SELECT COALESCE(max(c), 0) FROM (SELECT count(*) AS c FROM public.reports GROUP BY reporter_id, date_trunc('hour', created_at)) q), 'ℹ️')
  ) AS x(ord, item, val, ok)
 ORDER BY x.ord;

COMMIT;
