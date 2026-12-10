-- ═══════════════════════════════════════════════════════════════════════════
-- v16.83 — «تكرارٌ يوميّ في أوقاتٍ محدّدة» للعرض (طلبُ ناصر ٤)
-- ═══════════════════════════════════════════════════════════════════════════
-- الطلبُ حرفياً: «عند اضافة بالساعات او بالايام … اضف عليه خيار تكرار يوميا
-- في ساعات محدده … من ٩ صباحا للساعه ٢ مساء … وبعدها فتره ثانيه من الساعه
-- ٧ مساء الى ١٢ صباحا — فترتين او فتره واحده اعطه الخيار، وايضا اعطه خيار
-- يبقيها كما هي من تاريخ الى تاريخ فقط.»
--
-- 🟢 ما أُعيد استعمالُه بدل أن يُبنى: الشكلُ والمُقيِّم معاً.
--    `public.store_is_open(wh jsonb, at timestamptz)` **عامّةٌ**: تقبل أيَّ
--    jsonb بشكل `{enabled, days:{"0":[["09:00","14:00"],…]}}` ولا تعرف شيئاً
--    عن المتاجر. ونظيرتُها في الواجهة `getShopStatus` مطابقةٌ لها ١:١ منذ
--    v11.77. فاستعمالُ نفس الشكل = صفرُ مُقيِّمٍ جديد وصفرُ احتمالِ انحراف.
--
-- 🔴 وفخُّ مثالِ ناصر نفسِه — مقيسٌ على الدالّة الحيّة قبل كتابة سطر:
--      ["19:00","00:00"] الساعةَ ٩ مساءً ⇒ open = **false**
--      ["19:00","24:00"] الساعةَ ٩ مساءً ⇒ open = **true**
--    لأن المقارنة `cur >= o AND cur < c` و`00:00` تساوي صفراً. أي أن
--    «٧ مساءً إلى ١٢ صباحاً» كُتبت بالصيغة البديهيّة **لا تفتح أبداً**،
--    بلا خطأٍ ولا أثر. ⇒ منتصفُ الليل يُكتب `24:00`، والحارسُ **يرفض**
--    أيَّ نهايةٍ ليست بعد البداية فلا يُمكن إنشاءُ العيب الصامت إطلاقاً.
--
-- 🔴 وأينَ يُفرض؟ قِيس: **لا مشغّلَ واحدٌ على `bookings` يفحص ساعاتَ العمل**
--    — `store_is_open` يناديها ستُّ دوالّ بوتٍ وحدها، والموقعُ يكتفي بتعطيل
--    الزرّ. فلو فُرضت النافذةُ في الواجهة لصار لها بابٌ خلفيٌّ مفتوح.
--    ⇒ الحارسُ مشغّلٌ على `bookings` يسبق حجزَ المخزون، فيغطّي الموقعَ
--    والبوتين وأيَّ طريقٍ قادم. (نفسُ درس v14.95: حارسُ البيع حيث يقع البيع.)
-- ═══════════════════════════════════════════════════════════════════════════

-- ① حارسُ المختبر — لا تُنفَّذ على طوكيو
DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
    END IF;
END
$guard$;

BEGIN;

-- ② العمود — NULL يعني «كما هي، من تاريخٍ إلى تاريخ» (سلوكُ اليوم بلا تغيير)
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS daily_windows jsonb;

COMMENT ON COLUMN public.deals.daily_windows IS
'نوافذُ إتاحةٍ يوميّةٌ متكرّرة، بنفس شكل users.working_hours فتُقيَّم بـstore_is_open.
 NULL أو enabled=false ⇒ العرضُ متاحٌ طولَ مدّته. منتصفُ الليل يُكتب 24:00 لا 00:00.';

-- ③ المدقّق — يرفض كلَّ شكلٍ يُنتج عرضاً لا يُحجز أبداً
CREATE OR REPLACE FUNCTION public.taki_valid_daily_windows(p jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public', 'pg_catalog'
AS $fn$
DECLARE
    d        record;
    w        jsonb;
    v_open   int;
    v_close  int;
    v_any    boolean := false;
    v_count  int;
    v_prev   int;
BEGIN
    -- لا نوافذَ = مقبول (وهو الافتراضُ وسلوكُ اليوم)
    IF p IS NULL OR jsonb_typeof(p) = 'null' THEN RETURN NULL; END IF;
    IF jsonb_typeof(p) <> 'object' THEN RETURN 'شكلُ الأوقات غير صالح.'; END IF;
    IF COALESCE((p->>'enabled')::boolean, false) = false THEN RETURN NULL; END IF;
    IF jsonb_typeof(p->'days') <> 'object' THEN RETURN 'لم تُحدَّد أيُّ أوقات.'; END IF;

    FOR d IN SELECT key, value FROM jsonb_each(p->'days') LOOP
        IF d.key !~ '^[0-6]$' THEN RETURN 'يومٌ غيرُ معروف في الأوقات.'; END IF;
        IF jsonb_typeof(d.value) <> 'array' THEN RETURN 'أوقاتُ اليوم يجب أن تكون قائمة.'; END IF;

        v_count := jsonb_array_length(d.value);
        IF v_count > 2 THEN RETURN 'فترتان في اليوم كحدٍّ أقصى.'; END IF;

        v_prev := NULL;
        FOR w IN SELECT * FROM jsonb_array_elements(d.value) LOOP
            IF jsonb_typeof(w) <> 'array' OR jsonb_array_length(w) <> 2 THEN
                RETURN 'كلُّ فترةٍ من وقتِ بدايةٍ ووقتِ نهاية.';
            END IF;
            -- 🪤 الصيغةُ تقبل 24:00 (منتصفَ الليل) وترفض 24:30
            IF (w->>0) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
               OR ((w->>1) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND (w->>1) <> '24:00') THEN
                RETURN 'صيغةُ الوقت يجب أن تكون ساعة:دقيقة.';
            END IF;
            v_open  := split_part(w->>0, ':', 1)::int * 60 + split_part(w->>0, ':', 2)::int;
            v_close := split_part(w->>1, ':', 1)::int * 60 + split_part(w->>1, ':', 2)::int;

            -- 🔴 الفخُّ المقيس: نهايةٌ ليست بعد البداية ⇒ فترةٌ لا تفتح أبداً
            IF v_close <= v_open THEN
                RETURN 'وقتُ نهاية الفترة يجب أن يكون بعد بدايتها — ومنتصفُ الليل يُكتب 24:00.';
            END IF;
            IF v_prev IS NOT NULL AND v_open < v_prev THEN
                RETURN 'الفترةُ الثانية يجب أن تبدأ بعد انتهاء الأولى.';
            END IF;
            v_prev := v_close;
            v_any := true;
        END LOOP;
    END LOOP;

    -- 🔴 مُفعَّلٌ وبلا فترةٍ واحدة = عرضٌ لا يُحجز أبداً، وهو أسوأُ من الخطأ
    IF NOT v_any THEN RETURN 'فعّلتَ التكرارَ اليوميَّ بلا أيّ فترة.'; END IF;
    RETURN NULL;
END
$fn$;

-- ④ حارسُ الكتابة على العرض — يرفض الشكلَ الفاسد برسالةٍ يفهمها التاجر
CREATE OR REPLACE FUNCTION public.tr_guard_deal_daily_windows()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $fn$
DECLARE v_err text;
BEGIN
    -- يُقاس عند التغيّر وحده: صفٌّ قديمٌ فاسدٌ لا يَمنع تعديلَ حقلٍ آخر
    IF TG_OP = 'UPDATE' AND NEW.daily_windows IS NOT DISTINCT FROM OLD.daily_windows THEN
        RETURN NEW;
    END IF;
    v_err := public.taki_valid_daily_windows(NEW.daily_windows);
    IF v_err IS NOT NULL THEN
        RAISE EXCEPTION '%', v_err USING ERRCODE = 'P0001', HINT = 'bad_daily_windows';
    END IF;
    RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS tr_guard_deal_daily_windows ON public.deals;
CREATE TRIGGER tr_guard_deal_daily_windows
    BEFORE INSERT OR UPDATE ON public.deals
    FOR EACH ROW EXECUTE FUNCTION public.tr_guard_deal_daily_windows();

-- ⑤ «هل العرضُ مفتوحٌ الآن؟» — غلافٌ رقيقٌ على المُقيِّم القائم، لا نسخةٌ ثانية
CREATE OR REPLACE FUNCTION public.taki_deal_window(p_deal_id text, p_at timestamptz DEFAULT now())
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_catalog'
AS $fn$
    SELECT CASE
        WHEN d.daily_windows IS NULL
          OR COALESCE((d.daily_windows->>'enabled')::boolean, false) = false
        THEN jsonb_build_object('configured', false, 'open', true)
        ELSE public.store_is_open(d.daily_windows, p_at)
    END
      FROM public.deals d
     WHERE d.id = p_deal_id
$fn$;

-- ⑥ الحارسُ الحقيقيّ: لا حجزَ خارج النافذة — على الجدول فيغطّي كلَّ طريق
--    (الاسمُ `tr_abz_` ليقع بعد حارسِ السلامة وقبل حجزِ المخزون: لا تُستهلك
--     وحدةٌ ثمّ يُرفض الطلب.)
CREATE OR REPLACE FUNCTION public.tr_guard_booking_deal_window()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $fn$
DECLARE
    v_st     jsonb;
    v_opens  int;
BEGIN
    v_st := public.taki_deal_window(NEW.deal_id, now());
    IF v_st IS NULL OR (v_st->>'open')::boolean THEN RETURN NEW; END IF;

    v_opens := (v_st->>'opens_in_min')::int;
    RAISE EXCEPTION 'هذا العرض متاح في أوقاتٍ محدّدة من اليوم، وهو مغلقٌ الآن.'
        USING ERRCODE = 'P0001',
              HINT    = 'deal_window_closed:' || COALESCE(v_opens::text, '');
END
$fn$;

DROP TRIGGER IF EXISTS tr_abz_guard_booking_deal_window ON public.bookings;
CREATE TRIGGER tr_abz_guard_booking_deal_window
    BEFORE INSERT ON public.bookings
    FOR EACH ROW EXECUTE FUNCTION public.tr_guard_booking_deal_window();

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════════
-- ⑦ البوتان: الحقلُ يُسلَّم، والرفضُ يُسمّى
-- ═══════════════════════════════════════════════════════════════════════════
-- 🪤 `browse_deals` و`taki_home_payload` و`browse_nearby` تُسلّم العمودَ
--    **تلقائياً** (قِيس: ٥٩ مفتاحاً وفيها `daily_windows`) لأنها `to_jsonb(صفّ)`.
--    و`bot_get_deal` تبني مفاتيحَها صراحةً ⇒ تحتاج إضافةً يدويّة.
-- 🪤 ولا يُعاد بناءُ الدالّة من الذاكرة: تُقرأ من `pg_get_functiondef` ويُستبدل
--    مرساةٌ واحدة. والهجرةُ خاملةُ التكرار: تَقبل «مُصلَحةٌ سابقاً».
DO $patch$
DECLARE
    v_def text;
    v_new text;
BEGIN
    SELECT pg_get_functiondef(oid) INTO v_def
      FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'bot_get_deal';

    IF v_def IS NULL THEN
        RAISE EXCEPTION '🔴 bot_get_deal غيرُ موجودة — لا تُبنَ من الذاكرة';
    END IF;

    IF position('daily_windows' in v_def) > 0 THEN
        RAISE NOTICE 'ℹ️ bot_get_deal تحمل الحقلَ أصلاً — تُخطّى';
    ELSE
        v_new := replace(v_def,
            '''expiry_type'',v_d.expiry_type,',
            '''expiry_type'',v_d.expiry_type,''daily_windows'',v_d.daily_windows,');
        IF v_new = v_def THEN
            RAISE EXCEPTION '🔴 مرساةُ bot_get_deal لم تُطابق — تغيّر النصّ الحيّ';
        END IF;
        EXECUTE v_new;
    END IF;
END
$patch$;

-- رفضٌ مُسمّى في البوت: المشغّلُ يَمنع على كلّ حال، لكنّ الرسالةَ العامّة
-- «تعذّر الحجز» تُرسل التاجرَ والمشتريَ إلى الظنّ. (درسُ v14.96: مفرداتُ
-- الأخطاء تُنسخ من نصّ الدالّة، ولا يُفحص رمزٌ لا تُرجعه القاعدة.)
DO $patch2$
DECLARE
    v_def text;
    v_new text;
BEGIN
    SELECT pg_get_functiondef(oid) INTO v_def
      FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'bot_book_deal';
    IF v_def IS NULL THEN RAISE EXCEPTION '🔴 bot_book_deal غيرُ موجودة'; END IF;

    IF position('deal_window_closed' in v_def) > 0 THEN
        RAISE NOTICE 'ℹ️ bot_book_deal تفحص النافذةَ أصلاً — تُخطّى';
    ELSE
        -- يُحقَن **بعد** فحص إغلاق المتجر: نفسُ الموضع المنطقيّ
        v_new := replace(v_def,
            '''shop_closed'', ''opens_in_min'', (v_st->>''opens_in_min'')::int);
  END IF;',
            '''shop_closed'', ''opens_in_min'', (v_st->>''opens_in_min'')::int);
  END IF;

  v_st := public.taki_deal_window(p_deal_id, now());
  IF (v_st->>''open'')::boolean = false THEN
    RETURN jsonb_build_object(''success'', false, ''error'', ''deal_window_closed'',
                              ''opens_in_min'', (v_st->>''opens_in_min'')::int);
  END IF;');
        IF v_new = v_def THEN
            RAISE EXCEPTION '🔴 مرساةُ bot_book_deal لم تُطابق — تغيّر النصّ الحيّ';
        END IF;
        EXECUTE v_new;
    END IF;
END
$patch2$;

-- تحقّقٌ يرفع استثناءً (جدولُ ✅ لا يُفشل psql — درسُ v14.52)
DO $v$
DECLARE v_bad text[] := ARRAY[]::text[];
BEGIN
    IF NOT (SELECT pg_get_functiondef(oid) ~ 'daily_windows' FROM pg_proc
             WHERE pronamespace='public'::regnamespace AND proname='bot_get_deal')
        THEN v_bad := v_bad || 'bot_get_deal لا تُسلّم الحقل'::TEXT; END IF;
    IF NOT (SELECT pg_get_functiondef(oid) ~ 'deal_window_closed' FROM pg_proc
             WHERE pronamespace='public'::regnamespace AND proname='bot_book_deal')
        THEN v_bad := v_bad || 'bot_book_deal لا تُسمّي الرفض'::TEXT; END IF;
    IF array_length(v_bad,1) > 0 THEN
        RAISE EXCEPTION 'فشل تحقّقُ البوت: %', array_to_string(v_bad, ' · ');
    END IF;
    RAISE NOTICE '✅ البوت: الحقلُ مُسلَّمٌ والرفضُ مُسمّى';
END
$v$;

-- ═══════════════════════════════════════════════════════════════════════════
-- ⑧ ورسالةُ الرفض تحتاج الأوقاتَ نفسَها لا المدّةَ وحدها
-- ═══════════════════════════════════════════════════════════════════════════
-- 🪤 كُتبت رسالةُ البوت تقرأ `result.windows` — و`bot_book_deal` لا تُرجعه،
--    فكان `windowLabel(undefined)` يُنتج نصّاً **فارغاً** بلا خطأ: «متاحٌ في
--    أوقاتٍ محدّدة» ولا يقول أيّها. حقلٌ يُقرأ ولا يُرسل = رسالةٌ ناقصةٌ صامتة.
DO $patch3$
DECLARE v_def text; v_new text;
BEGIN
    SELECT pg_get_functiondef(oid) INTO v_def
      FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='bot_book_deal';
    IF v_def IS NULL THEN RAISE EXCEPTION '🔴 bot_book_deal غيرُ موجودة'; END IF;

    IF position('''windows'', v_deal.daily_windows' in v_def) > 0 THEN
        RAISE NOTICE 'ℹ️ الأوقاتُ تُرسل أصلاً — تُخطّى';
    ELSE
        v_new := replace(v_def,
            '''error'', ''deal_window_closed'',
                              ''opens_in_min'', (v_st->>''opens_in_min'')::int);',
            '''error'', ''deal_window_closed'',
                              ''opens_in_min'', (v_st->>''opens_in_min'')::int,
                              ''windows'', v_deal.daily_windows);');
        IF v_new = v_def THEN
            RAISE EXCEPTION '🔴 مرساةُ رسالةِ الرفض لم تُطابق';
        END IF;
        EXECUTE v_new;
    END IF;
END
$patch3$;

DO $v$
BEGIN
    IF NOT (SELECT pg_get_functiondef(oid) ~ 'windows'', v_deal\.daily_windows' FROM pg_proc
             WHERE pronamespace='public'::regnamespace AND proname='bot_book_deal') THEN
        RAISE EXCEPTION '🔴 bot_book_deal لا تُرسل الأوقاتَ مع الرفض';
    END IF;
    RAISE NOTICE '✅ الرفضُ يحمل أوقاتَه';
END
$v$;
