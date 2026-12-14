-- ═══════════════════════════════════════════════════════════════════════════
-- v16.99 — مفرداتُ المنع تشمل **المشتقّات**: «مخفَّض» و«discounted»
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 بلاغُ ناصر: «اتفقنا أن نتبع شروط وزارة التجارة في فلترة وحذف أيّ كلمةٍ من
--    **مشتقات** توفير وتخفيض وخصم». وقِيس بالتنفيذ على الإنتاج أن ثلاثَ صيغٍ
--    من أشيع المشتقّات **تمرّ**:
--        taki_has_price_claim('المنتجات المخفضة')  ⇒ false
--        taki_has_price_claim('discounted items')  ⇒ false
--    بينما «تخفيض» نفسُها تُمنع. أي أن الحارسَ يمنع المصدرَ ويُجيز اسمَ المفعول —
--    وهي الصيغةُ التي يكتبها التاجرُ فعلاً («منتجات مخفّضة»).
--    وهي بعينُها الكلمةُ التي ظهرت لناصر في سياسة الاسترداد.
--
-- 🪤 **والنسختان تتغيّران معاً**: `src/utils/priceClaim.ts` و هذه الدالّة،
--    و`scripts/test-price-claim.js` يقارن مخرجَيهما على متّجهاتٍ مشتركة —
--    فتعديلُ طرفٍ واحدٍ يجعل أحدَهما يرفض ما يقبله الآخر **بصمت**.
-- 🪤 و`discount` كانت محدودةً بالطرفين (`\mdiscount\M`) فتسقط «discounted»
--    و«discounts». الحدُّ يبقى على **البداية** وحدها فتُلتقط المشتقّات،
--    ولا يُلتقط ما يسبقه حرف (فلا «undiscounted» بمعنى منفيّ... وهي لا تَرِد).
-- 🪤 و«مخفض» بلا حدٍّ طرفيّ عمداً: العربيّةُ تُلصق «ال» و«ة» و«ين»، وحدُّ
--    الكلمة يُسقطها كلَّها.
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') LIKE '%TAKI_LAB_TOKYO%' THEN
        RAISE EXCEPTION 'TAKI: هذه هجرةُ إنتاج — ومُنع تنفيذُها على مختبر طوكيو.';
    END IF;
END
$guard$;

DO $patch$
DECLARE v_src text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_src
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'taki_has_price_claim';
    IF v_src IS NULL THEN RAISE EXCEPTION 'TAKI: taki_has_price_claim غيرُ موجودة'; END IF;

    IF position('مخفض' IN v_src) > 0 THEN
        RAISE NOTICE 'TAKI: المفرداتُ موسَّعةٌ أصلاً.';
    ELSE
        IF position('''(تخفيض''' IN v_src) = 0 THEN
            RAISE EXCEPTION 'TAKI: ضاعت مرساةُ المفردات — أوقِف ولا تُخمّن';
        END IF;
        v_src := replace(v_src, '''(تخفيض''', '''(تخفيض|مخفض''');
        IF position('\mdiscount\M' IN v_src) = 0 THEN
            RAISE EXCEPTION 'TAKI: ضاعت مرساةُ discount';
        END IF;
        v_src := replace(v_src, '\mdiscount\M', '\mdiscount');
        EXECUTE v_src;
    END IF;
END
$patch$;

DO $verify$
BEGIN
    -- المشتقّاتُ تُمنع الآن
    IF NOT public.taki_has_price_claim('المنتجات المخفضة') THEN RAISE EXCEPTION 'TAKI: «المخفضة» ما زالت تمرّ'; END IF;
    IF NOT public.taki_has_price_claim('المنتجات المخفَّضة') THEN RAISE EXCEPTION 'TAKI: «المخفَّضة» ما زالت تمرّ'; END IF;
    IF NOT public.taki_has_price_claim('discounted items') THEN RAISE EXCEPTION 'TAKI: «discounted» ما زالت تمرّ'; END IF;
    IF NOT public.taki_has_price_claim('discounts today') THEN RAISE EXCEPTION 'TAKI: «discounts» ما زالت تمرّ'; END IF;
    -- والأصلُ كما كان
    IF NOT public.taki_has_price_claim('تخفيض نهائي') THEN RAISE EXCEPTION 'TAKI: ضاع منعُ «تخفيض»'; END IF;
    IF NOT public.taki_has_price_claim('خصم ٥٠٪') THEN RAISE EXCEPTION 'TAKI: ضاع منعُ «خصم»'; END IF;
    -- 🔴 والضبطُ الموجب: نصٌّ بريءٌ لا يُمنع، وإلّا صار كلُّ تاجرٍ سجيناً
    IF public.taki_has_price_claim('قهوة مختصّة طازجة كل يوم') THEN RAISE EXCEPTION 'TAKI: نصٌّ بريءٌ مُنع'; END IF;
    IF public.taki_has_price_claim('المنتجات المعروضة بسعرٍ نهائيّ') THEN RAISE EXCEPTION 'TAKI: صياغتُنا البديلة تُمنع'; END IF;
    IF public.taki_has_price_claim('توفير الطاقة') THEN RAISE EXCEPTION 'TAKI: «توفير الطاقة» مُنع (استثناءٌ قائم)'; END IF;
END
$verify$;

SELECT 'الخادم' AS "البند",
    COALESCE(obj_description('public'::regnamespace,'pg_namespace'),
             'بلا وسمِ مختبر ⇒ الإنتاج (جدة)') AS "القيمة"
UNION ALL SELECT 'المخفضة تُمنع', public.taki_has_price_claim('المنتجات المخفضة')::text
UNION ALL SELECT 'discounted تُمنع', public.taki_has_price_claim('discounted items')::text
UNION ALL SELECT 'نصٌّ بريءٌ يمرّ', (NOT public.taki_has_price_claim('قهوة مختصّة طازجة'))::text;
