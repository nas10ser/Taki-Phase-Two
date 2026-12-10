-- ═══════════════════════════════════════════════════════════════════════════
-- v16.89 — ساعاتُ عمل المتجر وانتهاءُ العرض يُفرضان في القاعدة
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 أمرُ ناصر (١٠ ديسمبر ٢٠٢٦)، ثلاثُ حالاتٍ بنصّه:
--   (أ) «حتى مع إضافة تكرار يومي تأكد من أن العرض يتقفل عند انتهاء الوقت».
--   (ب) «المحل من ٨ صباحاً إلى ١٠ ليلاً والعرض من ٧ صباحاً إلى ١٢ ظهراً —
--        إذا المحل لا يفتح إلا الساعة ٨ فاجعل العرض مغلقاً بسبب إغلاق المحل
--        إلى أن يفتح المحل وينفتح العرض».
--   (ج) «العرض بعد الساعة ١٠ ليلاً والمحل يغلق الساعة ١٠ — إذا المحل مغلق
--        يتوقف العرض».
--
-- ── ما كان مقيساً قبل هذه الهجرة (لا مفترَضاً) ─────────────────────────────
--   ✅ نافذةُ العرض اليوميّة **مفروضةٌ فعلاً**: `tr_abz_guard_booking_deal_window`
--      قبل الإدراج على `bookings`، وترتيبُها الأبجديُّ يضعها **قبل**
--      `tr_booking_stock_reserve` فلا تُستهلك كمّيةٌ ثمّ يُرفض الحجز. ⇒ (أ)
--      في شقِّها «نافذة» مغلقة.
--   ❌ لكنْ **لا مشغّلَ واحدٌ على `bookings` يقرأ `users.working_hours`**
--      (قِيس: ١٦ مشغّلاً، صفرٌ منها). الموقعُ يمنع في الواجهة وحدها والبوتان
--      يمنعان في `bot_book_deal` — أي أن أيَّ طريقٍ ثالثٍ أو نسخةٍ قديمةٍ
--      مخزّنةٍ على جوّالٍ تمرّ. ⇒ (ب) و(ج) مفتوحتان عند السلطة.
--   ❌ و**لا مشغّلَ يقرأ انتهاءَ العرض إطلاقاً** (قِيس: صفرٌ من ١٦ يذكر
--      `expires_in_minutes` أو `expiry_type`)، **ولا كرونَ يُغلق العروض
--      المنتهية** (قِيس: خمسُ وظائفَ مجدولة، لا واحدةَ منها). فالعرضُ يبقى
--      `status='active'` بعد انتهاء وقته، و`browse_deals` تُخفيه من القوائم
--      بينما الإدراجُ المباشر يُقبل. ⇒ (أ) في شقِّها «الوقت» مفتوحة.
--
-- ── الترتيبُ مقصود: المتجرُ أوّلاً ─────────────────────────────────────────
-- ناصر طلب صراحةً أن يكون السببُ المعلن «إغلاق المحل» حين يجتمع الأمران،
-- فيُفحص المتجرُ قبل نافذة العرض. وهو نفسُ ترتيب الموقع اليوم
-- (`DealDetails.tsx`: `shopClosed` ثمّ `dealWin`) — فلا تختلف الرسالةُ
-- باختلاف الطريق.
--
-- 🪤 **`P0001` وحدها تعبر PostgREST** (درسُ v15.53): كلُّ رمزٍ آخر يصير
--    ٥٠٠ ونصّاً عامّاً. فالرمزُ الآليُّ في `HINT` والرسالةُ عربيّةٌ مفهومة.
-- 🪤 **ومتجرٌ بلا ساعاتٍ مضبوطة يبقى مفتوحاً دائماً**: `store_is_open` تُعيد
--    `{configured:false, open:true}` حين تكون `working_hours` فارغةً أو
--    مطفأة. قِيس قبل الشحن: **صفرُ متجرٍ من عشرة** له ساعاتٌ مفعّلة — أي أن
--    هذه الهجرة لا تمنع حجزاً واحداً اليوم، وتصير حارساً لحظةَ يضبط أوّلُ
--    تاجرٍ ساعاتِه.
-- 🪤 **ولا تُكتب صيغةُ الانتهاء نسخةً رابعة**: هي اليوم مكتوبةٌ في
--    `browse_deals` (مرّتين: live و ending) وفي `helpers.ts` في الواجهة.
--    تُستخرج هنا إلى `taki_deal_expiry_ms` ويُشير إليها الحارس، ويقارنها
--    `scripts/check-expiry-parity.js` بالواجهة.
-- 🪤 **ولا تُستعمل `taki_deal_urgency_ms` للانتهاء**: هي تخلط الوقتَ بالكمّية
--    (ترجع طابعاً مستقبلياً مصنوعاً لعرضٍ شحيح الكمّية)، فاستعمالُها هنا كان
--    سيُنهي عرضاً كمّيتُه قليلةٌ ووقتُه باقٍ.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── حارسُ المختبر: هذه الهجرةُ للإنتاج (جدة) وحدَه ─────────────────────────
DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') LIKE '%TAKI_LAB_TOKYO%' THEN
        RAISE EXCEPTION 'TAKI: هذه هجرةُ إنتاج — ومُنع تنفيذُها على مختبر طوكيو.';
    END IF;
END
$guard$;

-- ── ① صيغةُ الانتهاء — مصدرٌ واحدٌ في القاعدة ──────────────────────────────
-- مرآةُ `helpers.ts`: `max(startsAt, createdAt) + (expiresInMinutes || 120) * 60000`
-- ونفسُ ما يُرشّح به `browse_deals` وضعَ `live` حرفاً بحرف.
CREATE OR REPLACE FUNCTION public.taki_deal_expiry_ms(
    p_starts_at          bigint,
    p_created_at         bigint,
    p_expires_in_minutes integer
) RETURNS bigint
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_catalog'
AS $fn$
    SELECT GREATEST(COALESCE(p_starts_at, 0), COALESCE(p_created_at, 0))::bigint
         + (CASE WHEN COALESCE(p_expires_in_minutes, 0) = 0 THEN 120
                 ELSE p_expires_in_minutes END)::bigint * 60000
$fn$;

COMMENT ON FUNCTION public.taki_deal_expiry_ms(bigint, bigint, integer) IS
'v16.89 — لحظةُ انتهاء العرض بالمللي ثانية. مرآةُ dealExpiryTs/isDealExpiredByTime في الواجهة ونفسُ مرشِّح browse_deals للوضع live. لا تخلط الكمّيةَ بالوقت (خلافاً لـtaki_deal_urgency_ms).';

-- ── ② حالةُ متجرٍ بعينه الآن ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.taki_store_window(
    p_store_id text,
    p_at       timestamptz DEFAULT now()
) RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_catalog'
AS $fn$
    SELECT public.store_is_open(u.working_hours, p_at)
      FROM public.users u
     WHERE u.id = p_store_id
$fn$;

COMMENT ON FUNCTION public.taki_store_window(text, timestamptz) IS
'v16.89 — ساعاتُ عمل المتجر الآن. NULL إن لم يوجد المتجر؛ و{configured:false,open:true} إن لم تُضبط ساعاتُه.';

-- ── ③ الحارسُ: متجرٌ مغلق ⇒ عرضٌ منتهٍ ⇒ نافذةٌ مغلقة ──────────────────────
-- يُستبدل جسمُ الدالّة القائمة (نفسُ الاسم ونفسُ المشغّل `tr_abz_…`)، فيبقى
-- ترتيبُها قبل حجز الكمّية كما هو.
CREATE OR REPLACE FUNCTION public.tr_guard_booking_deal_window()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_d      record;
    v_store  jsonb;
    v_win    jsonb;
    v_opens  int;
BEGIN
    SELECT d.store_id, d.starts_at, d.created_at, d.expires_in_minutes, d.daily_windows
      INTO v_d
      FROM public.deals d
     WHERE d.id = NEW.deal_id;

    IF NOT FOUND THEN RETURN NEW; END IF;   -- حارسٌ آخر يتكفّل بعرضٍ غير موجود

    -- (ب)+(ج) المتجرُ أوّلاً — السببُ المعلن «إغلاق المحل» كما طلب ناصر.
    v_store := public.taki_store_window(v_d.store_id, now());
    IF v_store IS NOT NULL
       AND COALESCE((v_store->>'configured')::boolean, false)
       AND NOT COALESCE((v_store->>'open')::boolean, true) THEN
        v_opens := (v_store->>'opens_in_min')::int;
        RAISE EXCEPTION 'المحل مغلق الآن — لا يمكن الحجز إلا بعد أن يفتح.'
            USING ERRCODE = 'P0001',
                  HINT    = 'shop_closed:' || COALESCE(v_opens::text, '');
    END IF;

    -- (أ) انتهاءُ وقت العرض — يسري ولو كان له تكرارٌ يوميّ.
    IF (EXTRACT(epoch FROM now()) * 1000)::bigint
       > public.taki_deal_expiry_ms(v_d.starts_at, v_d.created_at, v_d.expires_in_minutes) THEN
        RAISE EXCEPTION 'انتهى وقت هذا العرض.'
            USING ERRCODE = 'P0001',
                  HINT    = 'deal_expired:';
    END IF;

    -- (أ) نافذةُ العرض اليوميّة — كما كانت.
    v_win := public.taki_deal_window(NEW.deal_id, now());
    IF v_win IS NULL OR (v_win->>'open')::boolean THEN RETURN NEW; END IF;

    v_opens := (v_win->>'opens_in_min')::int;
    RAISE EXCEPTION 'هذا العرض متاح في أوقاتٍ محدّدة من اليوم، وهو مغلقٌ الآن.'
        USING ERRCODE = 'P0001',
              HINT    = 'deal_window_closed:' || COALESCE(v_opens::text, '');
END
$function$;

-- ── التحقّق: يرفع استثناءً، لا يطبع صفّاً ────────────────────────────────
-- 🪤 جدولُ «✅/❌» لا يُفشل psql (درسُ v14.52) — فكلُّ شرطٍ هنا `DO` يرفع.
DO $verify$
DECLARE
    v_src text;
BEGIN
    IF to_regprocedure('public.taki_deal_expiry_ms(bigint,bigint,integer)') IS NULL THEN
        RAISE EXCEPTION 'TAKI: taki_deal_expiry_ms لم تُنشأ';
    END IF;
    IF to_regprocedure('public.taki_store_window(text,timestamptz)') IS NULL THEN
        RAISE EXCEPTION 'TAKI: taki_store_window لم تُنشأ';
    END IF;

    SELECT pg_get_functiondef(p.oid) INTO v_src
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'tr_guard_booking_deal_window';

    -- 🪤 يُجرَّد التعليقُ قبل الفحص: هذا الملفُّ يذكر كلَّ اسمٍ يبحث عنه،
    --    وحارسٌ أمسك تعليقَه هو تسعَ مرّاتٍ في هذا المشروع.
    v_src := regexp_replace(v_src, '--[^\n]*', '', 'g');

    IF v_src !~ 'taki_store_window' THEN
        RAISE EXCEPTION 'TAKI: الحارسُ لا يسأل عن ساعات المتجر';
    END IF;
    IF v_src !~ 'taki_deal_expiry_ms' THEN
        RAISE EXCEPTION 'TAKI: الحارسُ لا يسأل عن انتهاء العرض';
    END IF;
    IF v_src !~ 'taki_deal_window' THEN
        RAISE EXCEPTION 'TAKI: الحارسُ فقد فحصَ النافذة اليوميّة';
    END IF;
    -- الترتيب: المتجرُ قبل النافذة (طلبُ ناصر الصريح)
    IF position('taki_store_window' IN v_src) > position('taki_deal_window' IN v_src) THEN
        RAISE EXCEPTION 'TAKI: فحصُ النافذة يسبق فحصَ المتجر — الرسالةُ ستقول السببَ الخطأ';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger t
         WHERE t.tgrelid = 'public.bookings'::regclass
           AND t.tgname  = 'tr_abz_guard_booking_deal_window'
           AND NOT t.tgisinternal
    ) THEN
        RAISE EXCEPTION 'TAKI: المشغّلُ غيرُ موصول بـbookings';
    END IF;
END
$verify$;

-- ── جدولُ القراءة (أوّلُ سطرٍ اسمُ الخادم) ────────────────────────────────
SELECT 'الخادم' AS "البند", current_setting('server_version') || ' @ ' || inet_server_addr()::text AS "القيمة"
UNION ALL SELECT 'taki_deal_expiry_ms',
    CASE WHEN to_regprocedure('public.taki_deal_expiry_ms(bigint,bigint,integer)') IS NULL THEN '❌' ELSE '✅' END
UNION ALL SELECT 'taki_store_window',
    CASE WHEN to_regprocedure('public.taki_store_window(text,timestamptz)') IS NULL THEN '❌' ELSE '✅' END
UNION ALL SELECT 'متاجرُ لها ساعاتٌ مفعّلة',
    (SELECT count(*)::text FROM public.users WHERE COALESCE((working_hours->>'enabled')::boolean, false))
UNION ALL SELECT 'عروضٌ لها نوافذُ يوميّة',
    (SELECT count(*)::text FROM public.deals WHERE COALESCE((daily_windows->>'enabled')::boolean, false));
