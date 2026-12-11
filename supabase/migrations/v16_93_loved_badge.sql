-- ═══════════════════════════════════════════════════════════════════════════
-- v16.93 — «💚 مفضّل المشترين»: رأيُ المشتري يصير إشارةً تُفيد، لا تدقيقاً
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 قرارُ ناصر (١٢ ديسمبر ٢٠٢٦) بعد استشارة. والخلفيّةُ مقيسةٌ لا مفترَضة:
--
--   · تصويتُ «🔵 مطابق للوصف / 🟡 غير مطابق» **وُلد ليكشف التخفيضات الوهميّة**
--     — والنصُّ في `helpers.ts` يقولها بنفسه: «كان يسأل: هل التخفيضُ فعليّ؟».
--     ولمّا أُلغيت التخفيضاتُ في v16.79 **غُيّرت الكلماتُ وبقيت الآلة**.
--   · والبياناتُ تقول إنه لم يعمل: **٢٤ صوتاً من مصوّتَين اثنين** على ٢٣ عرضاً،
--     و٦ تقييماتِ نجومٍ من متجرين، من ١٠٩ عمليّاتٍ مكتملة.
--   · و`deals.reliability_score` = **١٠٠ في كلّ صفّ** ⇒ فرزُ «الأوثق» لا
--     يُرتّب شيئاً إطلاقاً.
--
-- ── لماذا شارةٌ ولا نسبة (طلبُ ناصر الحرفيّ) ──────────────────────────────
-- «إذا قلتَ أعجب ٩ من ١٠ فكأنك تقول إن واحداً لم يعجبه». وهو محقّ: **أيُّ
-- نسبةٍ تُعرض تُلمّح بأن الباقي رفض**، والأسوأُ أن المشتري قد يقرأ المقامَ
-- على أنه عددُ المشترين لا عددَ المصوّتين. ⇒ لا نسبةَ ولا عدّاد: **شارةٌ
-- تُمنح أو لا تظهر**، والحسابُ مخفيّ. ومن لا يستحقّها **لا يظهر عليه شيء**
-- — لا شارةَ سلبيّة ولا رقم.
-- وهو نمطُ «Guest Favorite» عند Airbnb (٢٠٢٤): شارةٌ تلقائيّة، بحدٍّ أدنى
-- خمسِ تقييمات، تتقدّم في البحث، ولا تُعرض معها نسبةٌ ولا سلبيّات.
--
-- ── والسلبيُّ يصير تعليماتٍ للتاجر وحده ───────────────────────────────────
-- «لم يعجبني» رقمٌ لا يُصلح شيئاً؛ ومعها **سببٌ بنقرة** تصير قراراً:
-- «٣ من ٤ قالوا: الكميّة أقلّ ممّا توقّعوا». ولا يراها المشتري أبداً —
-- وهو ما فعله يوتيوب ٢٠٢١ حين أخفى عدّادَ الكره **حمايةً لصغار الناشرين**
-- وأبقاه ظاهراً لصاحب القناة وحده. وتجّارُنا صغار.
--
-- ── والشارةُ على **المنتج** لا على المتجر (طلبُ ناصر) ────────────────────
-- «التاجر قد يُنزل عرضين: أحدهما حقيقيّ والآخر سيّئ». فالحكمُ على العرض.
--
-- 🪤 **ولا تُضاف مُعاملٌ إلى دالّةٍ قائمةٍ بـCREATE OR REPLACE**: ذاك يُنشئ
--    **نسخةً ثانية** فيصير النداءُ ملتبساً وتسكت البوتان (درسُ v14.25).
--    فالنسخةُ ذاتُ المُعاملَين تبقى **غلافاً** ينادي الثلاثيّة — بلا قيمةٍ
--    افتراضيّةٍ في الثلاثيّة، وإلّا عاد الالتباسُ من بابه.
-- 🪤 وعتبتا الشارة دالّتان لا رقمان مكتوبان، ويقارنهما حارسٌ بالواجهة.
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') LIKE '%TAKI_LAB_TOKYO%' THEN
        RAISE EXCEPTION 'TAKI: هذه هجرةُ إنتاج — ومُنع تنفيذُها على مختبر طوكيو.';
    END IF;
END
$guard$;

-- ── ① عتبتا الشارة — مصدرٌ واحدٌ تقرؤه الواجهةُ والقاعدة ─────────────────
CREATE OR REPLACE FUNCTION public.taki_loved_min_votes() RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $fn$ SELECT 5 $fn$;

CREATE OR REPLACE FUNCTION public.taki_loved_min_pct() RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $fn$ SELECT 80 $fn$;

COMMENT ON FUNCTION public.taki_loved_min_votes() IS
'v16.93 — أقلُّ عددِ أصواتٍ تظهر عنده شارةُ «مفضّل المشترين». خمسةٌ: صوتٌ واحدٌ موجب يعني «١٠٠٪» وهي كذبة، وهو نفسُ الحدّ الأدنى عند Airbnb.';

-- ── ② قاعدةُ الشارة — نعم أو لا، ولا رقمَ يخرج منها ──────────────────────
CREATE OR REPLACE FUNCTION public.taki_deal_loved(p_real integer, p_fake integer)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $fn$
    SELECT COALESCE(p_real, 0) + COALESCE(p_fake, 0) >= public.taki_loved_min_votes()
       AND COALESCE(p_real, 0) * 100
           >= public.taki_loved_min_pct() * (COALESCE(p_real, 0) + COALESCE(p_fake, 0))
$fn$;

COMMENT ON FUNCTION public.taki_deal_loved(integer, integer) IS
'v16.93 — هل يستحقّ العرضُ شارةَ «💚 مفضّل المشترين»؟ تُرجع منطقيّةً فقط: لا نسبةَ تخرج منها ولا عدّاد، فلا يُلمَّح للمشتري بأن أحداً رفض.';

-- ── ③ سببُ عدم الإعجاب — نقرةٌ واحدة، وللتاجر وحده ──────────────────────
ALTER TABLE public.deal_authenticity_votes
    ADD COLUMN IF NOT EXISTS reason text;

DO $ck$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conrelid = 'public.deal_authenticity_votes'::regclass
                      AND conname = 'deal_vote_reason_check') THEN
        ALTER TABLE public.deal_authenticity_votes
            ADD CONSTRAINT deal_vote_reason_check
            CHECK (reason IS NULL OR reason IN ('qty','quality','wait','photos','other'));
    END IF;
END
$ck$;

COMMENT ON COLUMN public.deal_authenticity_votes.reason IS
'v16.93 — سببُ عدم الإعجاب برمزٍ ثابت (qty/quality/wait/photos/other). NULL عند الإعجاب. لا يراه المشتري أبداً — للتاجر والإدارة فقط.';

-- ── ④ التصويت: ثلاثيّةٌ تحمل السبب، وثنائيّةٌ غلافٌ لا تكسر منادياً ──────
CREATE OR REPLACE FUNCTION public.cast_authenticity_vote(
    p_deal_id text, p_is_real boolean, p_reason text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_uid text; v_store text; v_reason text;
BEGIN
    v_uid := auth.uid()::text;
    IF v_uid IS NULL THEN RAISE EXCEPTION 'auth required'; END IF;
    SELECT store_id INTO v_store FROM deals WHERE id = p_deal_id;
    IF v_store IS NULL THEN RAISE EXCEPTION 'deal not found'; END IF;
    -- البوّابةُ الشرائيّة كما هي: لا يصوّت إلّا من اشترى فعلاً.
    IF NOT EXISTS (SELECT 1 FROM bookings WHERE deal_id = p_deal_id AND user_id = v_uid AND status = 'completed') THEN
        RAISE EXCEPTION 'purchase required';
    END IF;
    -- السببُ للسلبيّ وحده؛ ورمزٌ مجهول يُحفظ «آخر» بدل أن يُرفض الصوتُ كلُّه.
    v_reason := CASE
        WHEN p_is_real THEN NULL
        WHEN p_reason IN ('qty','quality','wait','photos','other') THEN p_reason
        WHEN p_reason IS NULL THEN NULL
        ELSE 'other' END;
    INSERT INTO deal_authenticity_votes (deal_id, store_id, user_id, is_real, reason)
    VALUES (p_deal_id, v_store, v_uid, p_is_real, v_reason)
    ON CONFLICT (deal_id, user_id)
    DO UPDATE SET is_real = EXCLUDED.is_real, reason = EXCLUDED.reason;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cast_authenticity_vote(p_deal_id text, p_is_real boolean)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$ SELECT public.cast_authenticity_vote($1, $2, NULL::text) $fn$;

-- ── ⑤ خلاصةُ التاجر: نسبتُه · متوسّطُ تاكي · وأكثرُ سببٍ يتكرّر ─────────
-- 🪤 نسبيّةٌ لا مطلقة: تجربةٌ ميدانيّة (Journal of Accounting Research 2021)
--    وجدت أن حصرَ القياس في صيغةٍ **نسبيّة** يرفع الأداء لأنه يزيد انخراطَ
--    الشخص في مقارنة نفسِه بأقرانه. وتبقى **خاصّةً به**: بحثُ ٢٠٢٥ في POM
--    يحذّر أن مقارنةَ البائعين علناً ليست دائماً محفّزة.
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
     WHERE v.store_id = v_uid;

    SELECT count(*) FILTER (WHERE v.is_real), count(*)
      INTO v_plat_liked, v_plat_total
      FROM public.deal_authenticity_votes v;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('reason', x.reason, 'n', x.n) ORDER BY x.n DESC), '[]'::jsonb)
      INTO v_reasons
      FROM (SELECT v.reason, count(*) AS n
              FROM public.deal_authenticity_votes v
             WHERE v.store_id = v_uid AND NOT v.is_real AND v.reason IS NOT NULL
             GROUP BY v.reason) x;

    -- أضعفُ عرضٍ عنده ممّا بلغ العتبة — ليعرف أين يبدأ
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

-- ── ⑥ تقييمٌ لكلّ **منتج** لا لكلّ متجر (طلبُ ناصر الحرفيّ) ─────────────
-- 🔴 والجدارُ **فهرسٌ في القاعدة لا نصٌّ في الواجهة** — وهذا ما قِيس:
--    على `ratings` فهرسان فريدان لا واحد:
--      · `ratings_deal_id_user_id_key`  → (deal_id, user_id)  ⇒ مرّةٌ لكلّ منتج
--      · `ratings_store_user_active_uq` → (store_id, user_id) WHERE deleted_at
--        IS NULL ⇒ **مرّةٌ واحدةٌ لكلّ متجرٍ في العمر** ← هو الحاجز.
--    فمن قيّم منتجاً من متجرٍ، يُرفض تقييمُه لكلّ منتجٍ آخر منه بـ`23505`.
--    وكودُ الواجهة يقولها بنفسه: «أي أنه قيّم هذا **المتجر** سابقاً».
--    وناصر يريد العكس: «يقيّم المشتري التاجرَ مرّةً واحدة على **كلّ منتج**».
-- 🪤 ويُسقط **الفهرسُ المتجريُّ وحده**، ويبقى `(deal_id,user_id)` غيرَ جزئيّ
--    **عمداً**: لو جُعل جزئياً بـ`deleted_at IS NULL` لصار كلُّ تقييمٍ يحذفه
--    الإشرافُ قابلاً لإعادة نشره — فيُلتَفّ على الإشراف بإعادة الكتابة.
-- 🪤 ولا دالّةَ قاعدةٍ تكتب التقييمات إطلاقاً (قِيس: صفرُ دالّة تُدرج أو تُحدّث
--    `ratings`) فلا `ON CONFLICT` يستند إلى الفهرس المُسقَط. والبوتان يقرآن
--    المتوسّطَ والعدَّ فقط.
DROP INDEX IF EXISTS public.ratings_store_user_active_uq;

-- ── ⑦ والتقييمُ السابق يصير للمنتج لا للمتجر ────────────────────────────
-- 🔴 بلا هذا يصير الإسقاطُ أعلاه عيباً أسوأ: `pending_rating_prompts` تُعيد
--    `prev_rating` بشرط `r.store_id = b.store_id` — أي **تقييمَ منتجٍ آخر**.
--    والواجهةُ تملأ به المحرّر وتُرسل `update_rating` على معرّفه ⇒ يقيّم
--    المشتري منتجَه الجديد فيُعدَّل **تقييمُ منتجٍ قديم** ولا يُنشأ تقييمٌ له.
-- 🪤 ويُعاد بناؤها من نصّها الحيّ باستبدالٍ واحد — لا من نسخةٍ مكتوبةٍ هنا.
DO $patch$
DECLARE v_src text; v_new text;
    v_old text := 'WHERE r.user_id = b.user_id AND r.store_id = b.store_id';
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_src
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'pending_rating_prompts';
    IF v_src IS NULL THEN RAISE EXCEPTION 'TAKI: pending_rating_prompts غيرُ موجودة'; END IF;

    IF position('r.deal_id = b.deal_id' IN v_src) > 0 THEN
        RAISE NOTICE 'TAKI: التقييمُ السابق مضبوطٌ على المنتج أصلاً.';
    ELSE
        IF position(v_old IN v_src) = 0 THEN
            RAISE EXCEPTION 'TAKI: ضاعت مرساةُ التقييم السابق — أوقِف ولا تُخمّن';
        END IF;
        v_new := replace(v_src, v_old, 'WHERE r.user_id = b.user_id AND r.deal_id = b.deal_id');
        EXECUTE v_new;
    END IF;
END
$patch$;

-- ── التحقّق: يرفع استثناءً ───────────────────────────────────────────────
DO $verify$
DECLARE v text; n int;
BEGIN
    IF to_regprocedure('public.taki_deal_loved(integer,integer)') IS NULL THEN
        RAISE EXCEPTION 'TAKI: قاعدةُ الشارة لم تُنشأ';
    END IF;
    -- العتبةُ تعمل فعلاً: ٤ أصواتٍ كلُّها موجبة ⇒ لا شارة · ٥ ⇒ شارة
    IF public.taki_deal_loved(4, 0) THEN RAISE EXCEPTION 'TAKI: الشارةُ تظهر دون العتبة'; END IF;
    IF NOT public.taki_deal_loved(5, 0) THEN RAISE EXCEPTION 'TAKI: الشارةُ لا تظهر عند العتبة'; END IF;
    IF public.taki_deal_loved(7, 3) THEN RAISE EXCEPTION 'TAKI: الشارةُ تظهر تحت ٨٠٪'; END IF;
    IF NOT public.taki_deal_loved(8, 2) THEN RAISE EXCEPTION 'TAKI: الشارةُ لا تظهر عند ٨٠٪'; END IF;
    IF public.taki_deal_loved(0, 0) THEN RAISE EXCEPTION 'TAKI: الشارةُ تظهر بلا أصوات'; END IF;

    -- التصويتُ نسختان لا أكثر، والثنائيّةُ غلافٌ (وإلّا التبس النداء)
    SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace nm ON nm.oid=p.pronamespace
     WHERE nm.nspname='public' AND p.proname='cast_authenticity_vote';
    IF n <> 2 THEN RAISE EXCEPTION 'TAKI: نسخُ cast_authenticity_vote = % (المتوقَّع ٢)', n; END IF;

    SELECT pg_get_functiondef(p.oid) INTO v FROM pg_proc p JOIN pg_namespace nm ON nm.oid=p.pronamespace
     WHERE nm.nspname='public' AND p.proname='cast_authenticity_vote'
       AND pg_get_function_identity_arguments(p.oid) = 'text, boolean, text';
    IF v !~ 'purchase required' THEN RAISE EXCEPTION 'TAKI: ضاعت البوّابةُ الشرائيّة'; END IF;
    IF v !~ 'reason' THEN RAISE EXCEPTION 'TAKI: السببُ لا يُحفظ'; END IF;

    -- الجدارُ المتجريّ سقط، والفهرسُ المنتجيُّ باقٍ (وإلّا صار التقييمُ مكرَّراً)
    IF EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public'
                AND indexname='ratings_store_user_active_uq') THEN
        RAISE EXCEPTION 'TAKI: فهرسُ «تقييمٌ لكلّ متجر» ما زال يمنع التقييمَ لكلّ منتج';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public'
                    AND indexname='ratings_deal_id_user_id_key') THEN
        RAISE EXCEPTION 'TAKI: ضاع قيدُ «تقييمٌ واحدٌ لكلّ منتج» — صار التكرارُ ممكناً';
    END IF;

    SELECT pg_get_functiondef(p.oid) INTO v FROM pg_proc p JOIN pg_namespace nm ON nm.oid=p.pronamespace
     WHERE nm.nspname='public' AND p.proname='pending_rating_prompts';
    IF v ~ 'r\.store_id = b\.store_id' THEN
        RAISE EXCEPTION 'TAKI: التقييمُ السابق ما زال للمتجر لا للمنتج';
    END IF;
    IF v !~ 'r\.deal_id = b\.deal_id' THEN
        RAISE EXCEPTION 'TAKI: التقييمُ السابق لا يُقرأ للمنتج';
    END IF;
END
$verify$;

SELECT 'الخادم' AS "البند",
    COALESCE(obj_description('public'::regnamespace,'pg_namespace'),
             'بلا وسمِ مختبر ⇒ الإنتاج (جدة)') AS "القيمة"
UNION ALL SELECT 'عتبةُ الشارة', public.taki_loved_min_votes()::text || ' أصوات · ' || public.taki_loved_min_pct()::text || '٪'
UNION ALL SELECT 'عمودُ السبب',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
                       AND table_name='deal_authenticity_votes' AND column_name='reason') THEN '✅' ELSE '❌' END
UNION ALL SELECT 'تقييمٌ لكلّ منتج',
    CASE WHEN NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public'
                           AND indexname='ratings_store_user_active_uq') THEN '✅' ELSE '❌' END
UNION ALL SELECT 'عروضٌ تستحقّ الشارة اليوم',
    (SELECT count(*)::text FROM public.deals WHERE public.taki_deal_loved(auth_real_count, auth_fake_count));
