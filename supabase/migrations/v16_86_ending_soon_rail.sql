-- ═══════════════════════════════════════════════════════════════════════════
-- v16.86 — رفُّ «ينتهي قريباً» في الرئيسية (بلاغُ ناصر)
-- ═══════════════════════════════════════════════════════════════════════════
-- بلاغُه: «العرض الذي سينتهي قريباً لم يظهر في الصفحة الرئيسية كما ذكرنا
-- سابقاً — إذا كانت الكمّية أقلّ من ١٠ أو بقي أقلّ من يوم، مع عدّادٍ تنازليّ».
--
-- 🔴 وهو محقّ: بنيتُ في v16.79 **الشارةَ** (`بقي ٧`) و**الفرزَ** (`ending` في
--    `/deals`) ولم أبنِ **الرفَّ** إطلاقاً. `taki_home_payload` تُرجع ثلاثةَ
--    أرفف (trending · fresh · season) وصفرَ رفٍّ للإلحاح.
--
-- 🔴 وعيبٌ ثانٍ كشفه القياس: `taki_deal_urgency_ms` تطابق `'duration'` وحدها
--    ولا تطابق **`'hours'`** — وهو **النوعُ الافتراضيُّ في نموذج التاجر**
--    (`useState('hours')`). فعرضٌ عمرُه ساعتان كان يُحسب «غيرَ ملحّ» أبداً.
--
-- 🪤 ولا مُقيِّمَ ثانياً: المدّةُ تُحسب بنفس تعبير وضع `live` القائم
--    (`GREATEST(starts_at, created_at) + expires_in_minutes*60000`)، وهو
--    مرآةُ `dealExpiryTs` في الواجهة. ونسختان تنحرفان تقولان للمشتري
--    «بقيت ٥ دقائق» عن عرضٍ انتهى.
-- 🪤 والوضعُ الجديد `ending` يسقط إلى `live` إن لم يُطابَق — فأسوأُ فشلٍ
--    ممكنٍ رفٌّ غيرُ مرشَّح، لا خطأٌ يُسقط الرئيسية.
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
    END IF;
END
$guard$;

BEGIN;

-- ① عتبتا الإلحاح في مكانٍ واحدٍ على القاعدة ──────────────────────────────
--    (ومرآتُهما `LOW_STOCK_AT` و`ENDING_SOON_MS` في `src/utils/dealBadges.ts`،
--     و`scripts/check-urgency-parity.js` يرفض انحرافَهما.)
CREATE OR REPLACE FUNCTION public.taki_low_stock_at() RETURNS int
LANGUAGE sql IMMUTABLE AS $f$ SELECT 10 $f$;

CREATE OR REPLACE FUNCTION public.taki_ending_soon_ms() RETURNS bigint
LANGUAGE sql IMMUTABLE AS $f$ SELECT 86400000::bigint $f$;   -- يومٌ واحد

-- ② إصلاحُ `taki_deal_urgency_ms`: «بالساعات» نوعٌ حقيقيّ ───────────────
CREATE OR REPLACE FUNCTION public.taki_deal_urgency_ms(
    p_expiry_type text, p_expiry_date text, p_expires_in_minutes integer,
    p_starts_at bigint, p_created_at bigint, p_quantity integer, p_is_unlimited boolean)
RETURNS bigint LANGUAGE sql STABLE SET search_path TO 'public', 'pg_catalog'
AS $function$
    SELECT COALESCE(
        CASE
            WHEN p_expiry_type = 'date'
             AND p_expiry_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
                THEN (EXTRACT(epoch FROM ((p_expiry_date)::date + 1)) * 1000)::bigint
            -- 🔴 v16.86 — أُضيف `'hours'`: كان النوعُ الافتراضيُّ في نموذج
            --    التاجر يسقط إلى «غيرِ ملحّ» مهما قرب موعدُه.
            WHEN p_expiry_type IN ('duration', 'hours') AND p_expires_in_minutes IS NOT NULL
                THEN COALESCE(p_starts_at, p_created_at, 0)
                     + (p_expires_in_minutes::bigint * 60000)
            WHEN COALESCE(p_is_unlimited, false) = false
             AND COALESCE(p_quantity, 0) > 0
             AND COALESCE(p_quantity, 0) < public.taki_low_stock_at()
                THEN (EXTRACT(epoch FROM now()) * 1000)::bigint
                     + (p_quantity::bigint * 3600000)
        END,
        9223372036854775807);
$function$;

-- ③ وضعُ `ending` داخل `browse_deals` — بناءً من نصّها الحيّ ──────────────
DO $rebuild$
DECLARE
    v_def text;
    v_old text;
    v_new text;
BEGIN
    SELECT pg_get_functiondef(oid) INTO v_def
      FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'browse_deals';
    IF v_def IS NULL THEN RAISE EXCEPTION '🔴 browse_deals غير موجودة'; END IF;

    IF position('''ending''' in v_def) > 0 AND position('taki_ending_soon_ms' in v_def) > 0 THEN
        RAISE NOTICE 'ℹ️ مطبَّقةٌ سلفاً — وضعُ ending موجود';
        RETURN;
    END IF;

    v_old := '      ''            + (CASE WHEN COALESCE(d.expires_in_minutes,0) = 0 THEN 120 ELSE d.expires_in_minutes END)::bigint * 60000)'', v_now, v_now);
  END IF;';

    IF position(v_old in v_def) = 0 THEN
        RAISE EXCEPTION '🔴 المرساةُ غير موجودة — تغيّرت browse_deals، لا تُعدّل بالتخمين';
    END IF;

    v_new := '      ''            + (CASE WHEN COALESCE(d.expires_in_minutes,0) = 0 THEN 120 ELSE d.expires_in_minutes END)::bigint * 60000)'', v_now, v_now);
    -- v16.86 — وضعُ «ينتهي قريباً»: نفسُ شروط live، وفوقها الإلحاحُ نفسُه
    -- الذي سمّاه ناصر: كمّيةٌ شحيحة **أو** أقلُّ من يومٍ على الموعد.
    IF lower(COALESCE(p_mode,''live'')) = ''ending'' THEN
      v_where := v_where || format('' AND ((NOT COALESCE(d.is_unlimited,false)''
        '' AND COALESCE(d.quantity,0) > 0 AND COALESCE(d.quantity,0) < %s)''
        '' OR ((GREATEST(COALESCE(d.starts_at,0), d.created_at)::bigint''
        ''      + (CASE WHEN COALESCE(d.expires_in_minutes,0) = 0 THEN 120 ELSE d.expires_in_minutes END)::bigint * 60000)''
        ''     - %s) < %s)'',
        public.taki_low_stock_at(), v_now, public.taki_ending_soon_ms());
    END IF;
  END IF;';

    EXECUTE replace(v_def, v_old, v_new);
    RAISE NOTICE '✅ أُضيف وضعُ ending إلى browse_deals';
END
$rebuild$;

-- ④ والرفُّ في حمولة الرئيسية ──────────────────────────────────────────────
DO $payload$
DECLARE v_def text; v_old text;
BEGIN
    SELECT pg_get_functiondef(oid) INTO v_def
      FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'taki_home_payload';

    IF position('''ending'',' in v_def) > 0 THEN
        RAISE NOTICE 'ℹ️ مطبَّقةٌ سلفاً — رفُّ ending موجود';
        RETURN;
    END IF;

    v_old := '        ''fresh'', public.taki_home_rail(''new'', ''live'', v_rail_limit,
                        p_city, p_region, p_expand, p_mall, NULL, p_blocked),';
    IF position(v_old in v_def) = 0 THEN
        RAISE EXCEPTION '🔴 مرساةُ الحمولة غير موجودة';
    END IF;

    EXECUTE replace(v_def, v_old, v_old || '
        -- v16.86 — «ينتهي قريباً»: يُفرز بالإلحاح ويُرشَّح به معاً.
        ''ending'', public.taki_home_rail(''ending'', ''ending'', v_rail_limit,
                        p_city, p_region, p_expand, p_mall, NULL, p_blocked),');
    RAISE NOTICE '✅ أُضيف رفُّ ending إلى taki_home_payload';
END
$payload$;

COMMIT;

-- ── تحقّقٌ يرفع استثناءً، ويبني فخّه بنفسه ثمّ يُرجعه ────────────────────
BEGIN;
DO $t$
DECLARE
    v_store text;
    v_now   bigint := (EXTRACT(epoch FROM now()) * 1000)::bigint;
    v_bad   text[] := ARRAY[]::text[];
    v_rail  jsonb;
    v_ids   text[];
BEGIN
    SELECT store_id INTO v_store FROM public.deals WHERE status = 'active' LIMIT 1;
    IF v_store IS NULL THEN RAISE EXCEPTION '🔴 لا متجرَ — الاختبارُ كان سيُتخطّى بصمت'; END IF;

    -- فخٌّ ① كمّيةٌ شحيحة (٣) وموعدٌ بعيد  ⇒ يجب أن يظهر
    INSERT INTO public.deals (id, store_id, shop_name, item_name, category, discounted_price,
                              original_price, status, quantity, is_unlimited, created_at,
                              expiry_type, expires_in_minutes)
    VALUES ('URG-LOW', v_store, 'فخُّ اختبار', 'شحيحُ الكمّية', 'food', 10, 10, 'active',
            3, false, v_now, 'duration', 43200);
    -- فخٌّ ② كمّيةٌ وفيرة (٥٠) وموعدٌ قريب (٣ ساعات) ⇒ يجب أن يظهر
    INSERT INTO public.deals (id, store_id, shop_name, item_name, category, discounted_price,
                              original_price, status, quantity, is_unlimited, created_at,
                              expiry_type, expires_in_minutes)
    VALUES ('URG-SOON', v_store, 'فخُّ اختبار', 'قريبُ الانتهاء', 'food', 10, 10, 'active',
            50, false, v_now, 'hours', 180);
    -- فخٌّ ③ وفيرٌ وبعيد ⇒ يجب ألّا يظهر
    INSERT INTO public.deals (id, store_id, shop_name, item_name, category, discounted_price,
                              original_price, status, quantity, is_unlimited, created_at,
                              expiry_type, expires_in_minutes)
    VALUES ('URG-CALM', v_store, 'فخُّ اختبار', 'هادئٌ تماماً', 'food', 10, 10, 'active',
            50, false, v_now, 'duration', 43200);

    v_rail := public.taki_home_rail('ending', 'ending', 24, NULL, NULL, true, NULL, NULL, NULL);
    SELECT array_agg(x->>'id') INTO v_ids FROM jsonb_array_elements(v_rail) x;

    IF NOT ('URG-LOW'  = ANY(COALESCE(v_ids, ARRAY[]::text[]))) THEN v_bad := v_bad || 'الشحيحُ لم يظهر'::TEXT; END IF;
    IF NOT ('URG-SOON' = ANY(COALESCE(v_ids, ARRAY[]::text[]))) THEN v_bad := v_bad || 'قريبُ الانتهاء لم يظهر (وهو بالساعات)'::TEXT; END IF;
    IF     ('URG-CALM' = ANY(COALESCE(v_ids, ARRAY[]::text[]))) THEN v_bad := v_bad || 'الهادئُ ظهر — المرشِّحُ لا يُرشّح'::TEXT; END IF;

    -- ④ و«بالساعات» صارت ملحّةً في دالّة الإلحاح نفسِها
    IF public.taki_deal_urgency_ms('hours', NULL, 180, NULL, v_now, 50, false) = 9223372036854775807 THEN
        v_bad := v_bad || '«بالساعات» ما زالت غيرَ ملحّة في taki_deal_urgency_ms'::TEXT;
    END IF;

    -- ⑤ ولم يُكسر الرفُّ القائم
    IF jsonb_array_length(public.taki_home_rail('demand', 'live', 8, NULL, NULL, true, NULL, NULL, NULL)) = 0 THEN
        v_bad := v_bad || 'رفُّ «الأكثر تداولاً» صار فارغاً'::TEXT;
    END IF;

    IF array_length(v_bad,1) > 0 THEN
        RAISE EXCEPTION E'\n❌ %', array_to_string(v_bad, E'\n❌ ');
    END IF;
    RAISE NOTICE '✅ الرفّ: الشحيحُ ظهر · وقريبُ الانتهاء بالساعات ظهر · والهادئُ لم يظهر · والأرففُ القائمة سليمة';
END
$t$;
ROLLBACK;
