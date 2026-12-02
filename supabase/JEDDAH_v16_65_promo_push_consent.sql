-- ═══════════════════════════════════════════════════════════════════════════
-- JEDDAH_v16_65_promo_push_consent.sql
-- موافقةٌ مستقلّةٌ لإشعارات العروض — بندُ أبل ٤.٥.٤
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 المقيس على جدة (٢ ديسمبر ٢٠٢٦): `handle_notification_push` **بلا أيّ
--    مرشّحِ نوع** — كلُّ صفٍّ في `notifications` لصاحبِ جهازٍ مسجَّل يُدفع إلى
--    `send-push`. و٥٩ صفّاً من نوع `marketing` موجودةٌ فعلاً، و٢ من المستخدمين
--    لهم اشتراكُ دفع. والنصُّ الذي وافقوا عليه يَعِد بإشعاراتِ الطلب وحدها.
--    ⇒ حملةٌ تسويقيّةٌ تصل على موافقةٍ لم تُعطَ لها: سببُ رفضٍ مباشر عند أبل.
--
-- 🪤 و`type` **ليس مميِّزاً** — في الاتّجاهين، وكلاهما مقيس:
--    · دعوةُ الموسم للتجار مكتوبةٌ بنوع `system` (AdminTools.tsx:444)
--      وإعلانُ المسابقة بنوع `contest` (contestRepository.ts:232) — وكلاهما
--      ترويجٌ صريح، فحارسٌ على `marketing` وحدها **يُسرّبهما**.
--    · وتنبيهُ المستخدم الذكيّ لغير المتابِع مكتوبٌ بنوع `marketing`
--      (`taki_dispatch_smart_alert`) — وهو تنبيهٌ **أنشأه المستخدم بنفسه**،
--      فحارسٌ على `marketing` وحدها **يكسره بصمت** ويُلغي بالضبط الموافقةَ
--      الصريحة التي تُبرّره.
--    ⇒ المميِّزُ تعبيرٌ واحدٌ صريحٌ يُعلن الترويج، لا عمودٌ يُستنتج منه.
--
-- 🪤 ويفشل **مغلقاً**: `SELECT … INTO` على صفر صفوف يعود NULL بلا خطأ (درس
--    v14.77)، فـ`COALESCE(v_ok,false)` تجعل غيابَ الصفّ منعاً لا سماحاً.
-- 🪤 والعلمُ عمودٌ في `users` لا مفتاحٌ في `platform_settings`: الموافقةُ
--    لكلّ شخص، وقاعدةُ «ثلاثة مواضع» (فرعُ التطبيق · قائمةُ الجلب · قائمةُ
--    السماح في RLS) **لا تنطبق** — يقرؤه مشغّلٌ DEFINER لا سياسةُ قراءة.
-- 🪤 وموضعُ الحارس **بعد** فحصِ وجود الجهاز وقبل قراءة الخزنة: فبثٌّ لمليون
--    مستخدمٍ يُسأل فيه عمودُ الموافقة لأصحاب الأجهزة وحدهم (درس v15.51)،
--    ويبقى شرطُ v15.51 (`push_subscriptions` قبل `push_url`) وشرطُ v15.80
--    (سؤالُ `device_push_tokens`) قائمين — ويتحقّق منهما الفحصُ أدناه.
-- 🪤 ولا يُمسّ صندوقُ الإشعارات داخل التطبيق: الحملةُ تظهر فيه كما كانت.
--    المحجوبُ هو **الدفعُ إلى الجوّال** وحده، وهذا ما يقوله النصُّ الظاهر.
-- 🪤 و`users` بهويّة نسخٍ FULL ومنشورٌ للريل‑تايم (قِيس في v16.63d)، فكلُّ
--    تبديلٍ يكتب الصفَّ كاملاً في WAL — وهو تبديلٌ بيد المستخدم مرّةً أو
--    مرّتين في عمر الحساب، فلا أثرَ له على المقياس.

DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION 'STOP: هذه قاعدةُ المختبر (طوكيو). الهجرةُ تُعتمد على جدة.';
  END IF;
END $guard$;

-- ── ١) العلم: عمودٌ في صفّ المستخدم، مطفأٌ افتراضاً ────────────────────────
-- 🔴 الافتراضُ `false` عمداً — خلافاً لـ`analytics_opt_out`: ذاك قياسٌ مجهول
--    الهويّة يُسمح به للمصلحة المشروعة، وهذا **تسويقٌ مباشر** يشترط موافقةً
--    صريحةً مسبقة. وما لا يُتأكَّد منه يفشل مغلقاً.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS promo_push_opt_in boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.users.promo_push_opt_in IS
  'موافقةٌ صريحةٌ مستقلّةٌ على دفعِ العروض والإعلانات إلى الجوّال (بند أبل 4.5.4). مطفأةٌ افتراضاً. لا تمسّ إشعاراتِ الطلب ولا التنبيهاتِ التي ينشئها المستخدم، ولا تمسّ صندوقَ الإشعارات داخل التطبيق.';

-- ── ٢) المميِّز: مكانٌ واحدٌ يُعرَّف فيه «ترويجيّ» ─────────────────────────
CREATE OR REPLACE FUNCTION public.taki_push_is_promotional(p_type text, p_meta jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- الأقواسُ صريحةٌ عمداً: سلسلةُ OR بلا أقواسٍ تُدمج مع الشرطِ الذي قبلها.
  -- 🔴 و`IS NOT DISTINCT FROM` لا `=`: المفتاحُ الغائب يُعيد NULL، و
  --    `FALSE OR NULL` في SQL ثلاثيّةِ القيم هو **NULL لا FALSE**. أمسكته
  --    كتلةُ التحقّق أدناه عند أوّل تنفيذ: صُنّف تنبيهُ المستخدم الذكيّ
  --    «غيرَ FALSE» فسقطت الهجرة. وأثرُه أبعدُ من الاختبار: كلُّ منادٍ يكتب
  --    `NOT fn(...)` يحصل على NULL — وهي **كاذبةٌ في IF** فيفشل مفتوحاً،
  --    وتُسقط الصفوفَ في أيّ `WHERE NOT fn(...)` (ومنه جدولُ القراءة أسفلَه).
  --    فالدالّةُ تُعيد منطقاً صارماً: TRUE أو FALSE، لا ثالثَ لهما.
  SELECT (p_type = 'marketing'
          AND COALESCE(p_meta, '{}'::jsonb)->>'audience' IS DISTINCT FROM 'alert')
      OR (COALESCE(p_meta, '{}'::jsonb)->>'promo' IS NOT DISTINCT FROM 'true');
$function$;

COMMENT ON FUNCTION public.taki_push_is_promotional(text, jsonb) IS
  'هل هذا الإشعارُ ترويجيّ (فيحتاج موافقةَ users.promo_push_opt_in قبل الدفع إلى الجوّال)؟ المكانُ الوحيد لتعريف «ترويجيّ». استثناءُ audience=alert هو تنبيهُ المستخدم الذكيّ: أنشأه بنفسه فهو موافقتُه الصريحة.';

-- لا يُنادى من عميلٍ إطلاقاً — يناديه المشغّلُ بصفته المالك.
-- 🪤 وREVOKE من PUBLIC لا يُلغي منحَ anon المباشر، ولا العكس: يلزم الاثنان.
REVOKE ALL ON FUNCTION public.taki_push_is_promotional(text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.taki_push_is_promotional(text, jsonb) FROM anon;
REVOKE ALL ON FUNCTION public.taki_push_is_promotional(text, jsonb) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.taki_push_is_promotional(text, jsonb) TO postgres, supabase_admin, service_role;

-- ── ٣) قراءةُ العلم وكتابتُه — على نمط `analytics_opt_out` حرفاً ───────────
CREATE OR REPLACE FUNCTION public.set_promo_push_opt_in(p_on boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_uid text := auth.uid()::text; n int;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول لحفظ هذا التفضيل على الحساب';
  END IF;
  -- 🪤 صفّي المستخدم وحده: `auth.uid()` لا وسيطٌ من العميل — لا وسيطَ معرّفٍ
  --    أصلاً، فلا يُبدّل أحدٌ موافقةَ غيره.
  UPDATE users SET promo_push_opt_in = COALESCE(p_on, false) WHERE id = v_uid;
  GET DIAGNOSTICS n = ROW_COUNT;
  -- الكتابةُ تُثبَت بالعدد لا بغياب الخطأ (درس الخزنة v14.44).
  IF n <> 1 THEN
    RAISE EXCEPTION 'لم يُحدَّث أي صفّ — التفضيل لم يُحفظ';
  END IF;
  RETURN COALESCE(p_on, false);
END $function$;

CREATE OR REPLACE FUNCTION public.get_promo_push_opt_in()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_uid text := auth.uid()::text; v_on boolean;
BEGIN
  IF v_uid IS NULL THEN RETURN NULL; END IF;   -- زائر: لا موافقةَ ولا دفع
  SELECT COALESCE(promo_push_opt_in, false) INTO v_on FROM users WHERE id = v_uid;
  RETURN COALESCE(v_on, false);   -- صفٌّ مفقود ⇒ مطفأ، لا مفتوح
END $function$;

REVOKE ALL ON FUNCTION public.set_promo_push_opt_in(boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_promo_push_opt_in(boolean) FROM anon;
REVOKE ALL ON FUNCTION public.get_promo_push_opt_in()        FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_promo_push_opt_in()        FROM anon;
GRANT EXECUTE ON FUNCTION public.set_promo_push_opt_in(boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_promo_push_opt_in()        TO authenticated, service_role;

-- ── ٤) المشغّل: أُعيد بناؤه من **نصّه الحيّ** بكتلةٍ واحدةٍ مُدخَلة ─────────
CREATE OR REPLACE FUNCTION public.handle_notification_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url      text;
  v_secret   text;
  v_promo_ok boolean;
BEGIN

  -- لا مشترك = لا نداء. يوفّر نداءً لكل إشعار لمستخدم بلا جهاز مسجَّل،
  -- وهي الحالة الغالبة اليوم (١١٧٧ إشعاراً مقابل صفر اشتراك).
  -- 🔴 v15.81 — **ويُسأل الجدولان**: تطبيقُ المتجر لا يستلم Web Push
  --    إطلاقاً، فرمزُ الجهاز هو قناتُه الوحيدة. وبسؤال جدولٍ واحدٍ كان
  --    مستخدمُ التطبيق يُستبعَد عند الباب.
  IF NOT EXISTS (SELECT 1 FROM public.push_subscriptions  WHERE user_id = NEW.user_id)
 AND NOT EXISTS (SELECT 1 FROM public.device_push_tokens WHERE user_id = NEW.user_id) THEN
    RETURN NEW;
  END IF;

  -- 🔴 v16.65 — بندُ أبل ٤.٥.٤: الترويجُ لا يُدفع إلى الجوّال إلّا بموافقةٍ
  --    صريحةٍ مستقلّة. وموضعُها هنا — بعد فحصِ الجهاز — فبثٌّ لمليون مستخدم
  --    يسأل العمودَ لأصحاب الأجهزة وحدهم.
  -- 🪤 ولا يُمسّ صندوقُ الإشعارات: الصفُّ مُدرَجٌ أصلاً، والمحجوبُ الدفعُ وحده.
  IF public.taki_push_is_promotional(NEW.type, NEW.meta_data) THEN
    SELECT COALESCE(promo_push_opt_in, false) INTO v_promo_ok
      FROM public.users WHERE id = NEW.user_id;
    -- 🪤 صفرُ صفوفٍ يعود NULL بلا خطأ (v14.77) ⇒ الافتراضُ منعٌ لا سماح.
    IF NOT COALESCE(v_promo_ok, false) THEN
      RETURN NEW;
    END IF;
  END IF;

  -- 🔴 v15.51 — الخزنةُ تُقرأ **بعد** الفحص لا قبله: بثٌّ لمليون مستخدمٍ
  --    كان يقرأ سرّين لكلّ صفّ (مليونا قراءة) قبل أن يسأل إن كان لصاحبه
  --    جهازٌ مسجَّل أصلاً. والفحصُ فهرسٌ على user_id، والقراءةُ أغلى منه.
  BEGIN
    SELECT value INTO v_url    FROM public.app_secrets WHERE key = 'push_url';
    SELECT value INTO v_secret FROM public.app_secrets WHERE key = 'push_shared_secret';
  EXCEPTION WHEN OTHERS THEN
    RETURN NEW;   -- الخزنة غير متاحة: لا نُسقط الإشعار نفسه أبداً
  END;
  IF coalesce(v_url, '') = '' OR coalesce(v_secret, '') = '' THEN
    RETURN NEW;
  END IF;

  BEGIN
    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'userId',  NEW.user_id,
        'titleAr', NEW.title_ar,
        'titleEn', NEW.title_en,
        'bodyAr',  NEW.body_ar,
        'bodyEn',  NEW.body_en,
        'type',    NEW.type,
        'data',    NEW.meta_data,
        'notifId', NEW.id
      ),
      headers := jsonb_build_object(
        'Content-Type',  'application/json',
        'x-push-secret', v_secret
      ),
      timeout_milliseconds := 5000
    );
  EXCEPTION WHEN OTHERS THEN
    -- إشعارٌ في القاعدة أهمّ من دفعةٍ فشلت: لا تُجهض الإدراج أبداً.
    NULL;
  END;
  RETURN NEW;
END;
$function$;

-- ── ٥) تحقّقٌ يرفع استثناءً (جدولُ ✅/❌ وحده لا يُفشل psql — درس v14.51) ──
DO $verify$
DECLARE v_def text; v_src text; v_acl text;
BEGIN
  -- ① العمودُ موجودٌ ومطفأٌ افتراضاً و NOT NULL
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema='public' AND table_name='users'
                    AND column_name='promo_push_opt_in'
                    AND is_nullable='NO' AND column_default='false') THEN
    RAISE EXCEPTION 'FAIL: promo_push_opt_in غائبٌ أو ليس NOT NULL DEFAULT false.';
  END IF;

  -- ② المميِّزُ يصنّف الحالاتَ الأربع كما قُصد — بالتنفيذ لا بالنظر
  IF public.taki_push_is_promotional('marketing', NULL) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL: حملةٌ بلا meta لم تُصنَّف ترويجيّة (يجب أن تفشل مغلقة).';
  END IF;
  IF public.taki_push_is_promotional('marketing', jsonb_build_object('audience','buyer')) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL: حملةُ المشترين لم تُصنَّف ترويجيّة.';
  END IF;
  IF public.taki_push_is_promotional('marketing', jsonb_build_object('audience','alert')) IS NOT FALSE THEN
    RAISE EXCEPTION 'FAIL: تنبيهُ المستخدم الذكيّ صُنّف ترويجيّاً — وهو أنشأه بنفسه.';
  END IF;
  IF public.taki_push_is_promotional('system', jsonb_build_object('promo',true)) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL: علامةُ promo الصريحة لا تُصنّف ترويجيّاً.';
  END IF;
  IF public.taki_push_is_promotional('booking', jsonb_build_object('audience','buyer')) IS NOT FALSE THEN
    RAISE EXCEPTION 'FAIL: إشعارُ الطلب صُنّف ترويجيّاً — سيُحجب عن كلّ مشتر.';
  END IF;
  -- 🔴 والصرامةُ نفسُها تُختبر: NULL ليست FALSE، و`NOT NULL` كاذبةٌ في IF
  --    فتفشل مفتوحةً. (هذه هي الحالةُ التي أسقطت أوّلَ تنفيذ.)
  IF public.taki_push_is_promotional('booking', NULL) IS NULL
     OR public.taki_push_is_promotional('booking', '{}'::jsonb) IS NULL
     OR public.taki_push_is_promotional('marketing', jsonb_build_object('audience','alert')) IS NULL THEN
    RAISE EXCEPTION 'FAIL: المميِّزُ يُعيد NULL — والمنادي بـNOT يفشل مفتوحاً.';
  END IF;

  -- ③ المشغّلُ يحرس فعلاً، و**ما كان يفعله لم يسقط**
  SELECT pg_get_functiondef(p.oid) INTO v_def FROM pg_proc p
    JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='handle_notification_push';
  IF v_def IS NULL THEN RAISE EXCEPTION 'FAIL: المشغّلُ غاب.'; END IF;
  -- يُجرَّد التعليقُ قبل الفحص: حارسٌ أمسك تعليقَه هو ثلاثَ مرّاتٍ في هذا
  -- المشروع (v14.97 · v15.22).
  v_src := regexp_replace(v_def, '--[^' || chr(10) || ']*', '', 'g');
  IF position('taki_push_is_promotional' IN v_src) = 0
     OR position('promo_push_opt_in' IN v_src) = 0 THEN
    RAISE EXCEPTION 'FAIL: حارسُ الترويج غيرُ موجودٍ في جسم المشغّل.';
  END IF;
  IF position('device_push_tokens' IN v_src) = 0 THEN
    RAISE EXCEPTION 'FAIL: سقط سؤالُ device_push_tokens (v15.80) — مستخدمُ التطبيق يُستبعَد.';
  END IF;
  IF position('push_subscriptions' IN v_src) >= position('push_url' IN v_src) THEN
    RAISE EXCEPTION 'FAIL: عادت قراءةُ الخزنة قبل فحصِ الجهاز (v15.51).';
  END IF;
  -- والحارسُ **بعد** فحصِ الجهاز وقبل قراءة الخزنة
  IF position('taki_push_is_promotional' IN v_src) <= position('device_push_tokens' IN v_src)
     OR position('taki_push_is_promotional' IN v_src) >= position('push_url' IN v_src) THEN
    RAISE EXCEPTION 'FAIL: موضعُ حارسِ الترويج خطأ — يجب أن يقع بين فحصِ الجهاز وقراءةِ الخزنة.';
  END IF;

  -- ④ لا سطحَ مجهولٍ جديد
  SELECT COALESCE(array_to_string(p.proacl::text[], ' | '), 'default') INTO v_acl
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='set_promo_push_opt_in';
  IF v_acl LIKE '%anon=%' OR v_acl = 'default' THEN
    RAISE EXCEPTION 'FAIL: set_promo_push_opt_in ما زالت ممنوحةً لـanon أو بلا ACL صريح: %', v_acl;
  END IF;
  SELECT COALESCE(array_to_string(p.proacl::text[], ' | '), 'default') INTO v_acl
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='taki_push_is_promotional';
  IF v_acl LIKE '%anon=%' OR v_acl LIKE '%authenticated=%' THEN
    RAISE EXCEPTION 'FAIL: المميِّزُ مكشوفٌ لعميل: %', v_acl;
  END IF;
END $verify$;

-- ── ٦) جدولُ القراءة — أوّلُ سطرٍ فيه اسمُ الخادم ──────────────────────────
SELECT 'الخادم' AS "البند", inet_server_addr()::text || ' / ' || current_database() AS "القيمة"
UNION ALL SELECT 'المخطّط مختبر؟', COALESCE(obj_description('public'::regnamespace,'pg_namespace'),'لا — إنتاج')
UNION ALL SELECT 'العمود promo_push_opt_in',
  CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema='public' AND table_name='users'
                       AND column_name='promo_push_opt_in') THEN '✅' ELSE '❌' END
UNION ALL SELECT 'موافقون حالياً', (SELECT count(*)::text FROM public.users WHERE promo_push_opt_in)
UNION ALL SELECT 'إشعاراتٌ ترويجيّةٌ قائمة',
  (SELECT count(*)::text FROM public.notifications
    WHERE public.taki_push_is_promotional(type, meta_data))
UNION ALL SELECT 'إشعاراتٌ تمرّ كما كانت',
  (SELECT count(*)::text FROM public.notifications
    WHERE NOT public.taki_push_is_promotional(type, meta_data))
UNION ALL SELECT 'حارسُ الترويج في المشغّل',
  CASE WHEN position('taki_push_is_promotional' IN
         pg_get_functiondef('public.handle_notification_push()'::regprocedure)) > 0
       THEN '✅' ELSE '❌' END;
