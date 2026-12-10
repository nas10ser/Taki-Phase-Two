-- ═══════════════════════════════════════════════════════════════════════════
-- v16.89c — الحارسُ يرى ساعاتِ المتجر فعلاً (وكان أعمى)
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 **عيبٌ شحنتُه قبل دقائق في v16.89.** `taki_store_window` كانت
--    `SECURITY INVOKER`، فهي تقرأ `public.users` **بصلاحيّة المنادي**.
--    وسياسةُ `users` «صفُّك أو أدمن» ⇒ المشتري لا يرى صفَّ المتجر إطلاقاً
--    ⇒ تُرجع الدالّةُ `NULL` ⇒ شرطُ `v_store IS NOT NULL` يسقط ⇒ **فحصُ
--    ساعات المحلّ لا يقع أبداً على حجزٍ حقيقيّ**.
--
-- 🪤 **ولماذا لم تمسكه تجربتي**: شغّلتُها في `psql` بدور `supabase_admin`،
--    وهو يتجاوز RLS. فمرّت ٦/٦ وهي تُثبت شيئاً لا يقع للمستخدمين.
--    وهذا بالحرف درسُ v14.96 المكتوبُ في `CLAUDE.md`: «لا يمكن إثبات حارسٍ
--    كهذا من psql إطلاقاً — الجلسةُ نفسها نظام»، ودرسُ v14.77: «`SELECT …
--    INTO` على صفرِ صفوف يعود بـNULL بلا خطأ، وRLS تُصفّر النتيجة حين يكون
--    الدورُ `authenticated`». قرأتُ القاعدتين ثمّ وقعتُ فيهما.
--    قِيس بعد الشحن: بدور `authenticated` يرى المشتري **صفرَ صفوف** من
--    `users` عن المتجر، والدالّةُ تُرجع `NULL`.
--
-- ✅ والعلاجُ أن يرى الحارسُ ما يحرسه:
--    · `taki_store_window` ⇒ `SECURITY DEFINER` (كما `store_can_sell` تماماً،
--      وهي DEFINER للسبب نفسِه منذ v14.08). ولا تُسرّب شيئاً: تُرجع
--      «مفتوح/مغلق ومتى يفتح» وهي معلومةٌ تعرضها صفحةُ المتجر للجميع أصلاً.
--    · والمشغّلُ نفسُه ⇒ `SECURITY DEFINER` كذلك. اليوم `deals` مقروءةٌ
--      للمشترين (قِيس: ٢٢/٢٢)، فقراءتُه تمرّ — **لكنّ حارساً يعتمد على بقاء
--      RLS متساهلةً ليس حارساً**، وأيُّ تضييقٍ قادمٍ على `deals` كان
--      سيُعميه بصمتٍ مرّةً أخرى.
--
-- 🪤 ويبقى `SET search_path` على الاثنين — DEFINER بلا مسارٍ مثبَّت ثغرة.
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') LIKE '%TAKI_LAB_TOKYO%' THEN
        RAISE EXCEPTION 'TAKI: هذه هجرةُ إنتاج — ومُنع تنفيذُها على مختبر طوكيو.';
    END IF;
END
$guard$;

ALTER FUNCTION public.taki_store_window(text, timestamptz) SECURITY DEFINER;
ALTER FUNCTION public.tr_guard_booking_deal_window() SECURITY DEFINER;

COMMENT ON FUNCTION public.taki_store_window(text, timestamptz) IS
'v16.89c — ساعاتُ عمل المتجر الآن. SECURITY DEFINER عمداً: سياسةُ users تُخفي صفَّ المتجر عن المشتري، فكانت تُرجع NULL ويتخطّى الحارسُ الفحص. تُرجع حالةَ الفتح وحدَها — ولا بياناتٍ شخصيّة.';

-- ── التحقّق: يرفع استثناءً ───────────────────────────────────────────────
DO $verify$
BEGIN
    IF NOT (SELECT p.prosecdef FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'taki_store_window') THEN
        RAISE EXCEPTION 'TAKI: taki_store_window ما زالت INVOKER — ستبقى عمياء';
    END IF;
    IF NOT (SELECT p.prosecdef FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'tr_guard_booking_deal_window') THEN
        RAISE EXCEPTION 'TAKI: المشغّلُ ما زال INVOKER';
    END IF;
    -- DEFINER بلا search_path مثبَّت = ثغرةُ اختطافِ مسار
    IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                    WHERE n.nspname = 'public' AND p.proname = 'taki_store_window'
                      AND array_to_string(p.proconfig, ',') LIKE 'search_path=%') THEN
        RAISE EXCEPTION 'TAKI: taki_store_window صارت DEFINER بلا search_path مثبَّت';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                    WHERE n.nspname = 'public' AND p.proname = 'tr_guard_booking_deal_window'
                      AND array_to_string(p.proconfig, ',') LIKE 'search_path=%') THEN
        RAISE EXCEPTION 'TAKI: المشغّلُ صار DEFINER بلا search_path مثبَّت';
    END IF;
END
$verify$;

SELECT 'الخادم' AS "البند", inet_server_addr()::text AS "القيمة"
UNION ALL SELECT 'taki_store_window = DEFINER',
    (SELECT CASE WHEN p.prosecdef THEN '✅' ELSE '❌' END FROM pg_proc p
       JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname='taki_store_window')
UNION ALL SELECT 'المشغّل = DEFINER',
    (SELECT CASE WHEN p.prosecdef THEN '✅' ELSE '❌' END FROM pg_proc p
       JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname='tr_guard_booking_deal_window');
