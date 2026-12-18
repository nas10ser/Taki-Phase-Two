\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════
-- v17.27 — إشعارُ «التأكيد السنويّ للسجلّ»: بلا نجوم، وبالإنجليزيّة لمن لغتُه إنجليزيّة
-- ═══════════════════════════════════════════════════════════════════════════
-- العيبُ، مقيساً على اللقطة الحيّة (`supabase/schema/10-live-db-logic.sql`):
--   ① `taki_wathq_confirmation_sweep()` تكتب في نصّ الإشعار علامتَي Markdown حول
--      «التأكيد السنويّ» — والموقعُ وإشعارُ الجوّال والبوتان يعرضون النصَّ حرفياً،
--      فتظهر النجومُ للتاجر كما هي.
--   ② وتكتب **النصَّ العربيّ نفسَه في `body_en`** — فالتاجرُ الذي لغتُه الإنجليزيّة
--      يقرأ العنوانَ بالإنجليزيّة والنصَّ بالعربيّة (`notificationRepository` يقرأ
--      `body_en` لمن لغتُه إنجليزيّة، و`send-push` يحسم اللغةَ من `preferred_lang`).
--   ③ و«خلال يومان» لحنٌ: «خلال» تجرّ ⇒ «خلال يومين» (كدرس «بين» في المهلة).
--
-- ⇒ النصُّ يخرج إلى دالّةٍ صغيرة `taki_cr_confirmation_text(الباقي)` تُعيد
--   `{ar, en}`، والمسحُ يناديها. فيُختبر النصُّ لكلّ باقٍ ممكن (٠…٣٠) بلا جدولٍ
--   ولا تاجر، ويُختبر المسحُ نفسُه على توثيقٍ حقيقيٍّ داخل كتلةٍ تُمحى.
--
-- 🪤 لا يُعاد بناءُ الدالّة على ظنّ: جسمُها الحيُّ يُقاس ببصمته (md5) قبل أيّ
--    تغيير، ويُقبل أحدُ جسمين فقط — الأصليُّ (v15.30، وهو نفسُه في اللقطة حرفاً
--    بحرف) أو الجديدُ (إعادةُ تشغيلٍ آمنة). وأيُّ جسمٍ ثالث = تعديلٌ لا نعرفه
--    ⇒ رفضٌ بلا تغيير، فلا تُدهس كتابةٌ أحدث.
-- 🪤 والعددُ لا يُكتب نصّاً: يُصاغ من الباقي الحقيقيّ (`taki_ar_days`). و«السنويّ»
--    مدّةٌ ينصّ عليها نظامُ السجلّ التجاريّ — ويُسمّى النظامُ في الجملة نفسِها.
-- 🪤 و`\set ON_ERROR_STOP on` أوّلُ سطر: بدونه يطبع psql خطأَ الحارس ثمّ يُكمل.
-- ═══════════════════════════════════════════════════════════════════════════

-- ① حارسُ المختبر — هجرةُ إنتاج
DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
    END IF;
END
$guard$;

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ② الشروطُ المسبقة — تقرأ فقط، وترفض قبل أيّ تغيير
DO $pre$
DECLARE
    v_md5 text;
BEGIN
    IF to_regprocedure('public.taki_wathq_confirmation_sweep()') IS NULL THEN
        RAISE EXCEPTION '🔴 v17.27: الدالّة taki_wathq_confirmation_sweep غيرُ موجودة — v15.30 لم تُطبَّق. لم يتغيّر شيء.';
    END IF;
    IF to_regprocedure('public.taki_ar_days(integer)') IS NULL THEN
        RAISE EXCEPTION '🔴 v17.27: صائغُ الأيام taki_ar_days غيرُ موجود. لم يتغيّر شيء.';
    END IF;
    IF (SELECT count(*) FROM pg_attribute
         WHERE attrelid = 'public.store_verifications'::regclass AND NOT attisdropped
           AND attname IN ('id', 'store_id', 'status', 'confirmation_due', 'warn_stage_conf')) <> 5 THEN
        RAISE EXCEPTION '🔴 v17.27: أعمدةُ التأكيد السنويّ ناقصةٌ في store_verifications. لم يتغيّر شيء.';
    END IF;
    IF (SELECT count(*) FROM pg_attribute
         WHERE attrelid = 'public.notifications'::regclass AND NOT attisdropped
           AND attname IN ('user_id', 'title_ar', 'title_en', 'body_ar', 'body_en', 'type', 'meta_data')) <> 7 THEN
        RAISE EXCEPTION '🔴 v17.27: أعمدةُ الإشعارات ناقصة. لم يتغيّر شيء.';
    END IF;

    SELECT md5(p.prosrc) INTO v_md5
      FROM pg_proc p
     WHERE p.oid = 'public.taki_wathq_confirmation_sweep()'::regprocedure;
    IF v_md5 = '9c1cb6ad26246d367d26d5a060e31699' THEN
        RAISE NOTICE '✅ الجسمُ الحيُّ هو الأصليّ (v15.30) — يُستبدل';
    ELSIF v_md5 = 'd1f02aacc986a3e1d1b04c9ad957aac1' THEN
        RAISE NOTICE '✅ الجسمُ الحيُّ هو جسمُ هذه الهجرة — إعادةُ تشغيلٍ آمنة';
    ELSE
        RAISE EXCEPTION '🔴 v17.27: جسمُ taki_wathq_confirmation_sweep الحيُّ غيرُ ما كُتبت عليه هذه الهجرة (md5 %) — عُدّل بعد v15.30 بما لا نعرف، فلا يُدهس. لم يتغيّر شيء.', v_md5;
    END IF;
END
$pre$;

-- ③ النصُّ ثنائيُّ اللغة — مكانٌ واحد يُختبر وحده
CREATE OR REPLACE FUNCTION public.taki_cr_confirmation_text(p_left integer)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT jsonb_build_object(
    'ar', 'ℹ️ يستحقّ التأكيد السنويّ لبيانات سجلك التجاري '
          || CASE WHEN s.n = 0 THEN 'اليوم'
                  WHEN s.n = 2 THEN 'خلال يومين'
                  ELSE 'خلال ' || public.taki_ar_days(s.n) END
          || '. أكّده من منصّة المركز السعودي للأعمال — ولا يلزمك تجديدُ السجل، '
          || 'فنظامُ السجل التجاري الجديد ألغى تاريخَ انتهائه.',
    'en', 'ℹ️ The annual confirmation of your commercial registration data is due '
          || CASE WHEN s.n = 0 THEN 'today'
                  ELSE 'within ' || s.n || CASE WHEN s.n = 1 THEN ' day' ELSE ' days' END END
          || '. Confirm it on the Saudi Business Center platform — you do not need to renew '
          || 'the registration: the new Commercial Register Law removed its expiry date.')
    FROM (SELECT GREATEST(COALESCE(p_left, 0), 0) AS n) s;
$fn$;

-- داخليّةٌ: يناديها المسحُ (مالكُه) وحده. و`REVOKE … FROM PUBLIC` لا يُلغي منحَ
-- anon/authenticated المباشر على الدوالّ الجديدة — فالثلاثة معاً.
REVOKE ALL ON FUNCTION public.taki_cr_confirmation_text(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.taki_cr_confirmation_text(integer) FROM anon;
REVOKE ALL ON FUNCTION public.taki_cr_confirmation_text(integer) FROM authenticated;

-- ④ المسحُ — الجسمُ الأصليُّ حرفياً إلّا سطرَي النصّ
CREATE OR REPLACE FUNCTION public.taki_wathq_confirmation_sweep()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_q int := 0; v_w int := 0; v_row record; v_txt jsonb; v_left int; v_stage smallint;
BEGIN
  -- (أ) إعادةُ السؤال المجّانيّة لكلّ سجلٍّ موثَّقٍ لم يُسأل عنه منذ أسبوع
  IF public._taki_wathq_key() IS NOT NULL THEN
    FOR v_row IN
      SELECT v.id, COALESCE(v.cr_national, v.doc_number) AS num
        FROM public.store_verifications v
       WHERE v.status = 'approved' AND v.doc_kind = 'cr'
         AND (v.registry_at IS NULL OR v.registry_at < now() - interval '7 days')
       ORDER BY v.registry_at NULLS FIRST
       LIMIT 200
    LOOP
      IF public._taki_wathq_enqueue(v_row.id, 'status', v_row.num) IS NOT NULL THEN
        v_q := v_q + 1;
      END IF;
    END LOOP;
  END IF;

  -- (ب) تنبيهُ التأكيد السنويّ — بالمدى وعلامةٍ، كدرس v15.29
  FOR v_row IN
    SELECT id, store_id, (confirmation_due - current_date)::int AS days_left, warn_stage_conf
      FROM public.store_verifications
     WHERE status = 'approved' AND confirmation_due IS NOT NULL
       AND confirmation_due >= current_date
       AND (confirmation_due - current_date) <= 30
       AND warn_stage_conf < 2
     ORDER BY confirmation_due
  LOOP
    v_stage := CASE WHEN v_row.days_left <= 7 THEN 2 ELSE 1 END;
    CONTINUE WHEN v_stage <= v_row.warn_stage_conf;
    v_left := GREATEST(v_row.days_left, 0);
    -- 🪤 ولا يُكتب العددُ نصّاً: يُصاغ من الباقي الحقيقي — بلغتين (v17.27).
    v_txt := public.taki_cr_confirmation_text(v_left);
    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    VALUES (v_row.store_id, 'ℹ️ التأكيد السنويّ لسجلك', 'ℹ️ Annual CR confirmation due',
            v_txt->>'ar', v_txt->>'en', 'system',
            jsonb_build_object('audience', 'seller', 'actionUrl', '/seller',
                               'action_url', '/seller', 'days_left', v_left,
                               'code', 'CR_ANNUAL_CONFIRMATION'));
    UPDATE public.store_verifications SET warn_stage_conf = v_stage WHERE id = v_row.id;
    v_w := v_w + 1;
  END LOOP;

  RETURN jsonb_build_object('queued', v_q, 'warned', v_w);
END
$fn$;

-- ⑤ الاختبارُ الذاتيّ — ما يُعرض فعلاً، لكلّ باقٍ ممكن، ثمّ المسحُ على توثيقٍ حقيقيّ
--    🪤 كتاباتُ المسح داخل كتلةٍ فرعيّة تُمحى برفعٍ أخيرٍ مقصود (`T1727`)، وأيُّ خطأٍ
--       غيرُه يصعد فيُسقط الهجرةَ كلَّها (`ROLLBACK TO SAVEPOINT` وحده يُحيي معاملةً
--       فشل اختبارُها — درس v17.25).
DO $t$
DECLARE
    v_bad    text[] := ARRAY[]::text[];
    v_ran    int := 0;
    v_n      int;
    v_j      jsonb;
    v_ar     text;
    v_en     text;
    v_ver    record;
    v_res    jsonb;
    v_exp_ar text;
    v_exp_en text;
    v_before int;
    v_after  int;
    v_badb   int;
    v_bada   int;
    v_tested boolean := false;
    v_want   int;
BEGIN
    -- (أ) النصّ: كلُّ باقٍ يمكن أن يُرسل (٠…٣٠)
    FOR v_n IN 0..30 LOOP
        v_j  := public.taki_cr_confirmation_text(v_n);
        v_ar := v_j->>'ar';
        v_en := v_j->>'en';
        v_ran := v_ran + 1;
        IF v_ar IS NULL OR v_en IS NULL OR v_ar = '' OR v_en = '' THEN
            v_bad := v_bad || format('#%s نصٌّ فارغ', v_n); CONTINUE;
        END IF;
        IF v_ar ~ '\*\*' OR v_en ~ '\*\*' THEN
            v_bad := v_bad || format('#%s نجمتان في النصّ', v_n);
        END IF;
        IF position('التأكيد السنويّ' IN v_ar) = 0 OR position('نظامُ السجل التجاري' IN v_ar) = 0 THEN
            v_bad := v_bad || format('#%s النصُّ العربيّ ناقص: %s', v_n, v_ar);
        END IF;
        IF v_en ~ '[\u0600-\u06FF]' THEN
            v_bad := v_bad || format('#%s حرفٌ عربيٌّ في النصّ الإنجليزيّ: %s', v_n, v_en);
        END IF;
        IF position('Commercial Register Law' IN v_en) = 0 OR position('Saudi Business Center' IN v_en) = 0 THEN
            v_bad := v_bad || format('#%s النصُّ الإنجليزيّ ناقص: %s', v_n, v_en);
        END IF;
        IF position('يومان' IN v_ar) > 0 THEN
            v_bad := v_bad || format('#%s «خلال يومان» — «خلال» تجرّ', v_n);
        END IF;
    END LOOP;
    -- صيغُ العدد في الطرفين
    IF position('التجاري اليوم.' IN public.taki_cr_confirmation_text(0)->>'ar') = 0
       OR position('due today.' IN public.taki_cr_confirmation_text(0)->>'en') = 0 THEN
        v_bad := v_bad || 'الباقي صفر لا يقول «اليوم» / «today»'::TEXT;
    END IF;
    IF position('خلال يوم واحد.' IN public.taki_cr_confirmation_text(1)->>'ar') = 0
       OR position('within 1 day.' IN public.taki_cr_confirmation_text(1)->>'en') = 0 THEN
        v_bad := v_bad || 'الباقي واحد: صيغةُ المفرد خاطئة'::TEXT;
    END IF;
    IF position('خلال يومين.' IN public.taki_cr_confirmation_text(2)->>'ar') = 0
       OR position('within 2 days.' IN public.taki_cr_confirmation_text(2)->>'en') = 0 THEN
        v_bad := v_bad || 'الباقي اثنان: صيغةُ المثنّى خاطئة'::TEXT;
    END IF;
    IF position('خلال 30 يوماً.' IN public.taki_cr_confirmation_text(30)->>'ar') = 0
       OR position('within 30 days.' IN public.taki_cr_confirmation_text(30)->>'en') = 0 THEN
        v_bad := v_bad || 'الباقي ثلاثون: الصيغة خاطئة'::TEXT;
    END IF;
    IF public.taki_cr_confirmation_text(NULL) IS DISTINCT FROM public.taki_cr_confirmation_text(0) THEN
        v_bad := v_bad || 'الباقي المجهول لا يُعامَل صفراً'::TEXT;
    END IF;
    v_ran := v_ran + 5;

    -- (ب) المسحُ نفسُه على توثيقٍ معتمَدٍ حقيقيّ — يُحرَّك موعدُه داخل الكتلة ثمّ يُمحى
    BEGIN
        SELECT id, store_id INTO v_ver
          FROM public.store_verifications
         WHERE status = 'approved'
         ORDER BY id
         LIMIT 1;
        IF FOUND THEN
            v_tested := true;
            -- يُعدّ قبلُ وبعدُ — لا بالوقت (الكتابةُ والقراءةُ في معاملةٍ واحدة).
            v_exp_ar := public.taki_cr_confirmation_text(3)->>'ar';
            v_exp_en := public.taki_cr_confirmation_text(3)->>'en';
            SELECT count(*) FILTER (WHERE body_ar = v_exp_ar AND body_en = v_exp_en),
                   count(*) FILTER (WHERE body_ar ~ '\*\*' OR body_en ~ '\*\*' OR body_en ~ '[\u0600-\u06FF]')
              INTO v_before, v_badb
              FROM public.notifications
             WHERE user_id = v_ver.store_id AND meta_data->>'code' = 'CR_ANNUAL_CONFIRMATION';
            UPDATE public.store_verifications
               SET confirmation_due = current_date + 3, warn_stage_conf = 0
             WHERE id = v_ver.id;
            v_res := public.taki_wathq_confirmation_sweep();
            SELECT count(*) FILTER (WHERE body_ar = v_exp_ar AND body_en = v_exp_en),
                   count(*) FILTER (WHERE body_ar ~ '\*\*' OR body_en ~ '\*\*' OR body_en ~ '[\u0600-\u06FF]')
              INTO v_after, v_bada
              FROM public.notifications
             WHERE user_id = v_ver.store_id AND meta_data->>'code' = 'CR_ANNUAL_CONFIRMATION';
            IF v_after - v_before <> 1 THEN
                v_bad := v_bad || format('المسح: %s إشعاراً بالنصّ الجديد لتوثيق الاختبار (المطلوب ١) — %s',
                                         v_after - v_before, v_res);
            END IF;
            IF v_bada <> v_badb THEN
                v_bad := v_bad || format('المسح: كتب %s إشعاراً بنجومٍ أو بعربيّةٍ في body_en', v_bada - v_badb);
            END IF;
            IF (SELECT warn_stage_conf FROM public.store_verifications WHERE id = v_ver.id) IS DISTINCT FROM 2 THEN
                v_bad := v_bad || 'المسح: علامةُ الإنذار لم تُختم ٢ (باقٍ ثلاثة أيام)'::TEXT;
            END IF;
            v_ran := v_ran + 1;
        END IF;
        RAISE EXCEPTION USING ERRCODE = 'T1727', MESSAGE = 'v17.27: محوُ كتاباتِ الاختبار';
    EXCEPTION WHEN SQLSTATE 'T1727' THEN
        NULL;   -- مُحيت كلُّ كتابةٍ في الكتلة، والنتائجُ باقيةٌ في المتغيّرات
    END;

    -- 🪤 اختبارٌ يستطيع أن يجري صفرَ حالةٍ بصمت ليس اختباراً: العددُ يُشترط
    --    (ويُحسب في متغيّر: `CASE` داخل شرط `IF` يقطعه أوّلُ `THEN` فيه — قِيس هنا ثانيةً)
    v_want := CASE WHEN v_tested THEN 37 ELSE 36 END;
    IF v_ran <> v_want THEN
        v_bad := v_bad || format('جرت %s حالةً', v_ran);
    END IF;
    IF array_length(v_bad, 1) > 0 THEN
        RAISE EXCEPTION E'🔴 v17.27: الاختبارُ الذاتيّ فشل — لم يتغيّر شيء:\n❌ %', array_to_string(v_bad, E'\n❌ ');
    END IF;
    IF v_tested THEN
        RAISE NOTICE '✅ الاختبارُ الذاتيّ: % حالةً — النصُّ لكلّ باقٍ (٠…٣٠) والمسحُ على توثيقٍ حقيقيّ · صفرُ بقايا', v_ran;
    ELSE
        RAISE NOTICE '✅ الاختبارُ الذاتيّ: % حالةً — النصُّ لكلّ باقٍ (٠…٣٠). ⚪ المسحُ لم يُجرَّب: لا توثيقَ معتمداً بعد', v_ran;
    END IF;
END
$t$;

-- ⑥ تحقّقٌ يرفع استثناءً (جدولُ ✅/❌ وحده لا يُفشل psql)
DO $verify$
DECLARE v_body text;
BEGIN
    SELECT p.prosrc INTO v_body FROM pg_proc p
     WHERE p.oid = 'public.taki_wathq_confirmation_sweep()'::regprocedure;
    -- تُجرَّد التعليقات قبل الفحص: حارسٌ يمسك تعليقَه ليس حارساً
    v_body := regexp_replace(v_body, '--[^\n]*', '', 'g');
    IF position('taki_cr_confirmation_text(v_left)' IN v_body) = 0
       OR position($q$v_txt->>'en'$q$ IN v_body) = 0 THEN
        RAISE EXCEPTION '🔴 v17.27: المسحُ الحيّ لا ينادي النصَّ ثنائيَّ اللغة';
    END IF;
    IF v_body ~ '\*\*' THEN
        RAISE EXCEPTION '🔴 v17.27: نجمتان باقيتان في جسم المسح الحيّ';
    END IF;
    -- الصلاحيةُ الفعليّة (عبر PUBLIC أو منحٍ مباشر) — لا قائمةُ المنح وحدها
    IF has_function_privilege('anon', 'public.taki_cr_confirmation_text(integer)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.taki_cr_confirmation_text(integer)', 'EXECUTE') THEN
        RAISE EXCEPTION '🔴 v17.27: taki_cr_confirmation_text قابلةٌ للنداء من anon/authenticated';
    END IF;
    RAISE NOTICE '✅ المسحُ الحيّ ينادي النصَّ ثنائيَّ اللغة · بلا نجوم · والدالّةُ الجديدة داخليّة';
END
$verify$;

COMMIT;

-- ⑦ النتيجة — أوّلُ سطرٍ اسمُ الخادم
SELECT 'الخادم' AS "البند",
       COALESCE(host(inet_server_addr()), 'محلّي/مقبس') || ' · ' || current_database()
       || ' · PostgreSQL ' || current_setting('server_version') AS "الحالة"
UNION ALL
SELECT 'ليس مختبرَ طوكيو',
       CASE WHEN obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382'
            THEN '❌' ELSE '✅' END
UNION ALL
SELECT 'المسحُ يكتب نصّاً لكلّ لغة',
       CASE WHEN position('taki_cr_confirmation_text' IN
                 pg_get_functiondef('public.taki_wathq_confirmation_sweep()'::regprocedure)) > 0
            THEN '✅' ELSE '❌' END
UNION ALL
SELECT 'نصُّ اليوم الثالث (عربيّ)', public.taki_cr_confirmation_text(3)->>'ar'
UNION ALL
SELECT 'نصُّ اليوم الثالث (إنجليزيّ)', public.taki_cr_confirmation_text(3)->>'en'
UNION ALL
SELECT 'إشعاراتٌ قديمةٌ بنجومٍ (تبقى كما كُتبت)',
       (SELECT count(*)::text FROM public.notifications
         WHERE meta_data->>'code' = 'CR_ANNUAL_CONFIRMATION' AND body_ar ~ '\*\*');
