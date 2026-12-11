-- ═══════════════════════════════════════════════════════════════════════════
-- v16.95 — **صاحبُ المتجر ليس عميلاً**: لا يمنح نفسَه شارةً ولا سنداً
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 كُشف أثناء بناء شارة v16.93، ومقيسٌ على الإنتاج لا مستنتَج:
--      · **٨ من ٢٤ صوتاً** صوَّتها صاحبُ المتجر على عرضِ **نفسه**.
--      · و**٢٦ من ١٠٩ طلباً مكتملاً** هي التاجرُ يحجز من متجره.
--      · وتقييمُ نجومٍ ذاتيٌّ واحدٌ قائم.
--      · و`cast_authenticity_vote` **بلا أيّ شرطِ مالك** (قُرئ نصُّها).
--    والبوّابةُ الشرائيّة لا تمنع ذلك: التاجرُ يشتري من نفسه بنزاهة، فيجتازها.
--
-- ⇒ أي أن شارةَ «💚 مفضّل المشترين» وعدّادَ «🔥 حُجز N مرّة» — وكلاهما شُحن
--   في v16.93 — **كان التاجرُ يمنحهما لنفسه بخمسِ نقراتٍ وخمسةِ طلبات**.
--   وشحنُ شارةٍ كهذه بلا هذا الحارس يعني شحنَ تزكيةٍ مزوّرة، لا ميزةً ناقصة.
--
-- ── والتفريق مقصودٌ بين ثلاثة أسطح، لأن حقَّ التاجر يختلف فيها ──────────
--   ① **الصوت**: يُرفض عند الباب — لا شأنَ لصاحب العرض برأي المشترين فيه.
--   ② **التقييمُ بالنجوم**: يُرفض عند الباب — لنفس السبب.
--   ③ **الحجز**: **يبقى مشروعاً** — التاجرُ يحتاج أن يجرّب متجرَه وسلّةَ
--      الدفع والباركود، ومنعُه يُعطّل عليه اختبارَ منصّته. فيُستثنى من
--      **العدّاد** وحده: الحجزُ يقع ولا يُحسب سنداً اجتماعياً.
--
-- 🪤 **ولا تُحذف الصفوفُ القائمة في هذه الهجرة**: ملكُ ناصر لا أملكه، وحذفُ
--    بياناتِ إنتاجٍ قرارُه. والعدّاداتُ تُعاد حسابَها مستثنيةً الذاتيَّ —
--    فيُحيَّد الأثرُ بلا أن يُمحى صفٌّ واحد. (وأصلاً لا عرضَ يبلغ عتبةَ
--    الشارة: أقصى عددِ أصواتٍ على عرضٍ واحدٍ = ٢ والعتبةُ ٥.)
-- 🪤 و`taki_is_system_caller()` **لا تُستعمل للإعفاء هنا**: الحارسُ يحرس
--    معنىً لا امتيازاً، فلا يُستثنى منه عملُ الخادم (ولو استُثني لصار
--    `service_role` طريقاً حولَه — وهو درسُ v14.96 معكوساً).
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') LIKE '%TAKI_LAB_TOKYO%' THEN
        RAISE EXCEPTION 'TAKI: هذه هجرةُ إنتاج — ومُنع تنفيذُها على مختبر طوكيو.';
    END IF;
END
$guard$;

-- ── ① الصوتُ الذاتيُّ يُرفض عند الباب ───────────────────────────────────
-- 🪤 مشغّلٌ على الجدول لا شرطٌ في الدالّة: الدالّةُ طريقٌ واحد، والجدولُ
--    يُكتب أيضاً بمنحٍ مباشرٍ لـ`authenticated` (قاعدةُ ACL الافتراضيّة).
CREATE OR REPLACE FUNCTION public.tr_guard_self_authvote()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF NEW.user_id IS NOT NULL AND NEW.store_id IS NOT NULL
       AND NEW.user_id = NEW.store_id THEN
        -- 🪤 P0001 وحدها تعبر PostgREST، والرمزُ الآليُّ يركب في HINT.
        RAISE EXCEPTION 'لا يمكن للتاجر أن يُقيّم عرضَ متجره.'
            USING ERRCODE = 'P0001', HINT = 'own_deal';
    END IF;
    RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS tr_ab_guard_self_authvote ON public.deal_authenticity_votes;
CREATE TRIGGER tr_ab_guard_self_authvote
    BEFORE INSERT OR UPDATE ON public.deal_authenticity_votes
    FOR EACH ROW EXECUTE FUNCTION public.tr_guard_self_authvote();

-- ── ② وتقييمُ النجوم الذاتيُّ كذلك ──────────────────────────────────────
-- 🪤 **والاسمُ `tr_zza_` مقصودٌ لا اعتباطيّ**: مشغّلاتُ BEFORE تعمل بالترتيب
--    الأبجديّ لأسمائها، و`tr_set_rating_store_id` هو من **يملأ `store_id`**
--    (قِيس: BEFORE INSERT). فحارسٌ يسبقه أبجدياً يرى NULL فلا يمنع أحداً.
--    والترتيبُ المقيس بعد الإضافة: aa_rate_limit → set_store_id →
--    zz_purchase → **zza_self** — أي أن حارسَنا آخرُهم ويرى العمودَ مملوءاً.
CREATE OR REPLACE FUNCTION public.tr_guard_self_rating()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF NEW.user_id IS NOT NULL AND NEW.store_id IS NOT NULL
       AND NEW.user_id = NEW.store_id THEN
        RAISE EXCEPTION 'لا يمكن للتاجر أن يُقيّم متجرَه.'
            USING ERRCODE = 'P0001', HINT = 'own_store';
    END IF;
    RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS tr_zza_guard_self_rating ON public.ratings;
CREATE TRIGGER tr_zza_guard_self_rating
    BEFORE INSERT OR UPDATE ON public.ratings
    FOR EACH ROW EXECUTE FUNCTION public.tr_guard_self_rating();

-- ── ③ وعدّادُ الحجوزات يتجاهل حجزَ صاحبِ المتجر ─────────────────────────
-- 🪤 ويُعاد بناؤه **من نصّه الحيّ** باستبدالَين — لا من نسخةٍ مكتوبةٍ هنا،
--    فجسمُه يحمل منطقَ فرقٍ دقيقاً (`v_new_cnt - v_old_cnt`) ونسخُه يدوياً
--    يُخاطر بدهسِ تصحيحٍ لا أعرفه.
DO $patch$
DECLARE v_src text; v_new text;
    v_o text := 'IF OLD.status IS DISTINCT FROM ''cancelled'' THEN v_old_cnt := 1; END IF;';
    v_n text := 'IF NEW.status IS DISTINCT FROM ''cancelled'' THEN v_new_cnt := 1; END IF;';
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_src
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = '_taki_sync_deal_bookings_count';
    IF v_src IS NULL THEN RAISE EXCEPTION 'TAKI: عدّادُ الحجوزات غيرُ موجود'; END IF;

    IF position('OLD.user_id IS DISTINCT FROM OLD.store_id' IN v_src) > 0 THEN
        RAISE NOTICE 'TAKI: العدّادُ يستثني الذاتيَّ أصلاً.';
    ELSE
        IF position(v_o IN v_src) = 0 OR position(v_n IN v_src) = 0 THEN
            RAISE EXCEPTION 'TAKI: ضاعت مرساةُ عدّاد الحجوزات — أوقِف ولا تُخمّن';
        END IF;
        v_src := replace(v_src, v_o,
            'IF OLD.status IS DISTINCT FROM ''cancelled'''
            || ' AND OLD.user_id IS DISTINCT FROM OLD.store_id THEN v_old_cnt := 1; END IF;');
        v_src := replace(v_src, v_n,
            'IF NEW.status IS DISTINCT FROM ''cancelled'''
            || ' AND NEW.user_id IS DISTINCT FROM NEW.store_id THEN v_new_cnt := 1; END IF;');
        EXECUTE v_src;
    END IF;
END
$patch$;

-- ── ④ وتُعاد الأرقامُ الثلاثةُ حسابَها مستثنيةً الذاتيَّ (بلا حذفِ صفّ) ──
UPDATE public.deals d SET
    auth_real_count = COALESCE(x.r, 0),
    auth_fake_count = COALESCE(x.f, 0)
  FROM (SELECT v.deal_id,
               count(*) FILTER (WHERE v.is_real)     AS r,
               count(*) FILTER (WHERE NOT v.is_real) AS f
          FROM public.deal_authenticity_votes v
         WHERE v.user_id IS DISTINCT FROM v.store_id
         GROUP BY v.deal_id) x
 WHERE x.deal_id = d.id
   AND (d.auth_real_count IS DISTINCT FROM COALESCE(x.r,0)
     OR d.auth_fake_count IS DISTINCT FROM COALESCE(x.f,0));

-- وعرضٌ كلُّ أصواته ذاتيّةٌ لا يظهر في الطرف الأعلى، فيُصفَّر صراحةً
UPDATE public.deals d SET auth_real_count = 0, auth_fake_count = 0
 WHERE (COALESCE(d.auth_real_count,0) + COALESCE(d.auth_fake_count,0)) > 0
   AND NOT EXISTS (SELECT 1 FROM public.deal_authenticity_votes v
                    WHERE v.deal_id = d.id AND v.user_id IS DISTINCT FROM v.store_id);

UPDATE public.deals d SET bookings_count = COALESCE(x.n, 0)
  FROM (SELECT b.deal_id, count(*) AS n
          FROM public.bookings b
         WHERE b.status IS DISTINCT FROM 'cancelled'
           AND b.user_id IS DISTINCT FROM b.store_id
         GROUP BY b.deal_id) x
 WHERE x.deal_id = d.id AND d.bookings_count IS DISTINCT FROM COALESCE(x.n,0);

UPDATE public.deals d SET bookings_count = 0
 WHERE COALESCE(d.bookings_count,0) > 0
   AND NOT EXISTS (SELECT 1 FROM public.bookings b
                    WHERE b.deal_id = d.id
                      AND b.status IS DISTINCT FROM 'cancelled'
                      AND b.user_id IS DISTINCT FROM b.store_id);

UPDATE public.deals d SET
    rating_avg   = COALESCE(x.a, 0),
    rating_count = COALESCE(x.n, 0)
  FROM (SELECT r.deal_id, round(avg(r.score)::numeric, 2) AS a, count(*) AS n
          FROM public.ratings r
         WHERE r.deleted_at IS NULL AND r.user_id IS DISTINCT FROM r.store_id
         GROUP BY r.deal_id) x
 WHERE x.deal_id = d.id
   AND (d.rating_avg IS DISTINCT FROM COALESCE(x.a,0) OR d.rating_count IS DISTINCT FROM COALESCE(x.n,0));

UPDATE public.deals d SET rating_avg = 0, rating_count = 0
 WHERE COALESCE(d.rating_count,0) > 0
   AND NOT EXISTS (SELECT 1 FROM public.ratings r
                    WHERE r.deal_id = d.id AND r.deleted_at IS NULL
                      AND r.user_id IS DISTINCT FROM r.store_id);

-- ── ⑤ وخلاصةُ التاجر تستثني الذاتيَّ أيضاً، وإلّا قرأ أرقامَ نفسِه ──────
CREATE OR REPLACE FUNCTION public.merchant_feedback_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_uid   text := (SELECT auth.uid())::text;
    v_liked int; v_total int; v_plat_liked int; v_plat_total int;
    v_reasons jsonb; v_weak jsonb;
BEGIN
    IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED'); END IF;

    SELECT count(*) FILTER (WHERE v.is_real), count(*)
      INTO v_liked, v_total
      FROM public.deal_authenticity_votes v
     WHERE v.store_id = v_uid AND v.user_id IS DISTINCT FROM v.store_id;

    SELECT count(*) FILTER (WHERE v.is_real), count(*)
      INTO v_plat_liked, v_plat_total
      FROM public.deal_authenticity_votes v
     WHERE v.user_id IS DISTINCT FROM v.store_id;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('reason', x.reason, 'n', x.n) ORDER BY x.n DESC), '[]'::jsonb)
      INTO v_reasons
      FROM (SELECT v.reason, count(*) AS n
              FROM public.deal_authenticity_votes v
             WHERE v.store_id = v_uid AND NOT v.is_real AND v.reason IS NOT NULL
               AND v.user_id IS DISTINCT FROM v.store_id
             GROUP BY v.reason) x;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('deal_id', y.id, 'name', y.item_name,
                                                 'liked', y.liked, 'total', y.total)
                              ORDER BY y.liked::numeric / NULLIF(y.total,0)), '[]'::jsonb)
      INTO v_weak
      FROM (SELECT d.id, d.item_name,
                   COALESCE(d.auth_real_count,0) AS liked,
                   COALESCE(d.auth_real_count,0) + COALESCE(d.auth_fake_count,0) AS total
              FROM public.deals d
             WHERE d.store_id = v_uid
               AND COALESCE(d.auth_real_count,0) + COALESCE(d.auth_fake_count,0) >= public.taki_loved_min_votes()
               AND NOT public.taki_deal_loved(d.auth_real_count, d.auth_fake_count)
             LIMIT 3) y;

    RETURN jsonb_build_object(
        'ok', true,
        'liked', COALESCE(v_liked,0), 'total', COALESCE(v_total,0),
        'platform_liked', COALESCE(v_plat_liked,0), 'platform_total', COALESCE(v_plat_total,0),
        'reasons', v_reasons, 'weak', v_weak,
        'min_votes', public.taki_loved_min_votes(), 'min_pct', public.taki_loved_min_pct());
END
$function$;

REVOKE EXECUTE ON FUNCTION public.merchant_feedback_summary() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.merchant_feedback_summary() FROM anon;
GRANT  EXECUTE ON FUNCTION public.merchant_feedback_summary() TO authenticated;

-- ── التحقّق: يرفع استثناءً ───────────────────────────────────────────────
DO $verify$
DECLARE n int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='tr_ab_guard_self_authvote'
                    AND tgrelid='public.deal_authenticity_votes'::regclass AND NOT tgisinternal) THEN
        RAISE EXCEPTION 'TAKI: حارسُ الصوت الذاتيّ غيرُ مربوط';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='tr_zza_guard_self_rating'
                    AND tgrelid='public.ratings'::regclass AND NOT tgisinternal) THEN
        RAISE EXCEPTION 'TAKI: حارسُ التقييم الذاتيّ غيرُ مربوط';
    END IF;
    IF (SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace nm ON nm.oid=p.pronamespace
         WHERE nm.nspname='public' AND p.proname='_taki_sync_deal_bookings_count')
       !~ 'NEW\.user_id IS DISTINCT FROM NEW\.store_id' THEN
        RAISE EXCEPTION 'TAKI: عدّادُ الحجوزات ما زال يحسب حجزَ صاحب المتجر';
    END IF;

    -- ولا عدّادٌ باقٍ يحمل أثرَ صفٍّ ذاتيّ
    SELECT count(*) INTO n FROM public.deals d
     WHERE COALESCE(d.auth_real_count,0) + COALESCE(d.auth_fake_count,0) <> (
       SELECT count(*) FROM public.deal_authenticity_votes v
        WHERE v.deal_id = d.id AND v.user_id IS DISTINCT FROM v.store_id);
    IF n > 0 THEN RAISE EXCEPTION 'TAKI: % عرضاً عدّادُ أصواته ما زال مخالفاً', n; END IF;

    SELECT count(*) INTO n FROM public.deals d
     WHERE COALESCE(d.bookings_count,0) <> (
       SELECT count(*) FROM public.bookings b
        WHERE b.deal_id = d.id AND b.status IS DISTINCT FROM 'cancelled'
          AND b.user_id IS DISTINCT FROM b.store_id);
    IF n > 0 THEN RAISE EXCEPTION 'TAKI: % عرضاً عدّادُ حجوزاته ما زال مخالفاً', n; END IF;
END
$verify$;

SELECT 'الخادم' AS "البند",
    COALESCE(obj_description('public'::regnamespace,'pg_namespace'),
             'بلا وسمِ مختبر ⇒ الإنتاج (جدة)') AS "القيمة"
UNION ALL SELECT 'أصواتٌ ذاتيّةٌ باقيةٌ في الجدول (لا تُحسب)',
    (SELECT count(*)::text FROM public.deal_authenticity_votes WHERE user_id IS NOT DISTINCT FROM store_id)
UNION ALL SELECT 'أصواتٌ تُحسب فعلاً',
    (SELECT count(*)::text FROM public.deal_authenticity_votes WHERE user_id IS DISTINCT FROM store_id)
UNION ALL SELECT 'حجوزاتٌ ذاتيّةٌ لم تُعدّ',
    (SELECT count(*)::text FROM public.bookings WHERE user_id IS NOT DISTINCT FROM store_id AND status IS DISTINCT FROM 'cancelled')
UNION ALL SELECT 'عروضٌ تستحقّ الشارة اليوم',
    (SELECT count(*)::text FROM public.deals WHERE public.taki_deal_loved(auth_real_count, auth_fake_count));
