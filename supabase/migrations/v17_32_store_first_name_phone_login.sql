\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════
-- v17.32 — الاسمُ الأوّلُ للمتجر ليس «تغييرَ اسم» · والدخولُ بالجوّال يقدّم رقمَ الحساب
-- ═══════════════════════════════════════════════════════════════════════════
-- مقيساً على اللقطة الحيّة (`supabase/schema/10-live-db-logic.sql`)، ثمّ على PostgreSQL 16
-- محلّيٍّ بجدول `users` ومشغّلاته الستّةَ عشرَ وسياساته الثلاث من اللقطة حرفياً (ومعها
-- حارسُ الادّعاء السعريّ من هجرة v16.92)، وبجدول `auth.users` بتعريفه وفهارسه ومشغّلاته
-- الثلاثة من التصدير الكامل (`supabase/schema/00-full-schema.sql`)، خلف PostgREST ومكتبة
-- سوبابيس الحقيقيّة — والمحضرُ في `progress.md` (v17.32):
--
-- ① `taki_guard_store_rename` يرفض كلَّ تغييرٍ في `shop` يكتبه صاحبُ الحساب بنفسه —
--    ومنه التسميةُ الأولى (`OLD.shop` فارغ). والتسميةُ الأولى ليست تغييراً: التاجرُ
--    المسجَّلُ بالبريد يُسمّي متجرَه في التسجيل (`handle_new_user` يُدرج الصفَّ، والإدراجُ
--    لا يمرّ بهذا الحارس)، أمّا الداخلُ بـGoogle أو Apple فيكمل ملفَّه بتعديلٍ
--    (`CompleteProfile.tsx`: الاسمُ والجوّالُ والنوعُ والمتجرُ في كتابةٍ واحدة) — فيُرفض
--    كلُّه بـ«تغيير اسم المتجر يمرّ بموافقة الإدارة» ولا اسمَ له أصلاً يُغيَّر، ويبقى
--    عالقاً في شاشة إكمال البيانات.
--    ⇒ يُعفى ما كان فارغاً (NULL أو مسافاتٍ وحدها)، ويبقى التغييرُ والمحوُ ممنوعَين كما
--      هما. ويبقى حارسُ الادّعاء السعريّ (`tr_guard_shop_name_claim`) يفحص الاسمَ الأوّل.
--    ⇒ والإعفاءُ من الطابور لا من قواعده: الاسمُ الأوّلُ يمرّ بقواعد طلب التغيير نفسِها
--      (`merchant_request_store_name`) بمفرداتها — `BAD_NAME` (الطول) · `BAD_WORDS` (الكلماتُ
--      الممنوعة) · `NAME_TAKEN` (اسمُ متجرٍ قائمٍ بعد التطبيع) — وإلّا سمّى أيُّ حسابٍ نفسَه
--      «متجر ناصر» بلا أن تراه الإدارة. والرفضُ `HINT = 'P0034'` والسببُ في `DETAIL`.
--      ولا إدارةَ تراجع هذا المسار، فاسمٌ لا حرفَ فيه ولا رقمَ (`taki_norm` فارغة) مرفوضٌ أيضاً.
--    ⇒ ورسالةُ الرفض كانت تُرسل التاجرَ إلى «لوحة التاجر» ولا طلبَ تغييرٍ فيها: الطلبُ في
--      «حسابي ← الإعدادات ← بيانات الحساب» (`AccountSettingsCard.tsx`)، فصارت تقول ذلك.
--
-- ② `find_email_by_phone` (يناديها مسارُ الدخول بالجوّال من الخادم وحده، عبر
--    `taki_phone_login_gate` في دالّة الحافة `phone-login`) كانت تبحث
--    `phone IN (…) OR contact_phone IN (…)` بـ`LIMIT 1` بلا ترتيب. و`contact_phone` رقمُ
--    تواصلِ المتجر: عامٌّ في دليل المتاجر، يكتبه التاجرُ بلا تحقّق، ولا قيدَ تفرّدٍ عليه.
--    فرقمُ تواصلٍ يساوي جوّالَ حسابٍ آخر يُعيد بريدَ أيٍّ منهما اتّفاقاً ⇒ صاحبُ الرقم لا
--    يدخل برقمه، و«نسيت كلمة المرور» تُرسَل إلى بريد غيره.
--    ⇒ أربعُ طبقاتٍ بالترتيب: جوّالُ الحساب · رقمُ التواصل · جوّالُ المصادقة · رقمُ التواصل
--      في بيانات التسجيل. وكلُّ طبقةٍ تُعيد بريداً واحداً أو تقف: رقمٌ يطابق بريدين في
--      طبقةٍ واحدة لا يُحسم بالصدفة (يدخل صاحبُه ببريده).
--    ⇒ والجدولُ العامُّ قبل المصادقة كلِّها: بياناتُ المصادقة لقطةُ التسجيل لا تُحدَّث
--      (تغييرُ الجوّال من «حسابي» يكتب الصفَّ العامَّ وحده)، فلا تسبق رقماً حاليّاً، ولا
--      يُؤخذ منها رقمٌ لحسابٍ يقول صفُّه العامُّ إن رقمَه اليومَ غيرُه — وإلّا أعاد رقمٌ
--      تركه صاحبُه بريدَه لمن صار الرقمُ له.
--    🪤 وما سواه حرفيٌّ — حدودُ المعدّل والتطبيعُ واستثناءُ الأدمن والتسجيلُ في السجلّ — إلّا
--       مفتاحَ دلو الرقم (④ أدناه).
--
-- ③ والاسمُ الأوّلُ في **التسجيل** لم يكن يمرّ بشيءٍ من قواعد ①: `handle_new_user` يُدرج الصفَّ
--    باسم المتجر من بيانات التسجيل كما هو، وحارسُ ① على التعديل وحده — فقُبل اسمُ متجرٍ قائم
--    وكلمةٌ ممنوعةٌ وحرفٌ واحدٌ و«!!!» حرفياً، وظهرت في دليل المتاجر (قاستها المراجعة).
--    ⇒ القواعدُ دالّةٌ واحدة (`taki_store_name_problem`، ورفعُها برسالته `taki_assert_store_name`)
--      يناديها حارسُ التعديل ومشغّلُ إدراجٍ جديد (`tr_ac_guard_store_name_insert`):
--      · صاحبُ الحساب يُدرج صفَّه ⇒ يُرفض بالسبب كما في التعديل.
--      · النظامُ يُدرج (مشغّلُ التسجيل · دوالُّ الخدمة) ⇒ **لا يُسقط الاسمُ تسجيلاً**: يُدرج
--        الحسابُ بلا اسم، فيُسأل التاجرُ عنه في «إكمال البيانات» حيث يقول حارسُ ① السبب.
--        ومعها الادّعاءُ السعريّ: كان حارسُه يُسقط التسجيلَ كلَّه بخطأ قاعدةٍ لا يُقرأ.
--      · إدراجٌ فوق صفٍّ قائم (upsert) لا يُمسّ: مسارُ التعديل يحرسه، وتفريغُ الاسم هنا كان
--        سيمحو اسماً قائماً (`EXCLUDED` في `ON CONFLICT DO UPDATE` يحمل ما يُرجعه المشغّل).
--    ⇒ وصفحةُ التسجيل تسأل قبل الإرسال (`taki_check_store_name` — للزائر، بحدّ معدّلٍ للعنوان
--      كأختها `account_exists`) فيعرف التاجرُ السببَ في مكانه، والمشغّلُ شبكةُ الأمان.
--    ⇒ وفهرسٌ على الاسم المطبَّع (`users_shop_norm_idx`): سؤالُ «هل الاسمُ قائم؟» صار متاحاً
--      للزائر، فلا يمسح جدولَ الحسابات كلَّه في كلّ نداء.
--      🪤 أيُّ تعديلٍ على `taki_norm` بعد اليوم يلزمه `REINDEX INDEX public.users_shop_norm_idx`
--         — فهرسُ تعبيرٍ لا يعرف أن دالّته تغيّرت، فيُخطئ بصمت.
--
-- ④ ودلوُ الرقم في الدخول بالجوّال (`fepph:`) كان على الرقم بصفره البادئ: «0581…» و«581…»
--    و«00581…» تصل الحسابَ نفسَه (`bare` يطابقها كلَّها) وكانت ثلاثةَ دلاء ⇒ ثلاثةُ أضعاف
--    السقف للرقم الواحد (قاستها المراجعة). ⇒ المفتاحُ بلا أصفارٍ بادئة.
--
-- 🪤 لا يُعاد بناءُ دالّةٍ على ظنّ: جسمُها الحيُّ يُقاس ببصمته (md5) قبل أيّ تغيير، ويُقبل
--    الأصليُّ (وهو نفسُه في اللقطة حرفاً بحرف) أو الجديدُ (إعادةُ تشغيلٍ آمنة) — وأيُّ
--    جسمٍ ثالث تعديلٌ لا نعرفه ⇒ رفضٌ بلا تغيير. وتُقاس البصمةُ ثانيةً بعد الاستبدال:
--    جسمٌ عُدّل في هذا الملفّ بلا تحديث بصمته لا يُثبَّت.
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
    v_md5  text;
    v_sig  text;
    v_want text;
BEGIN
    -- المنحُ يُحفظ قبل الاستبدال ليُقارَن بعده (`CREATE OR REPLACE` يُبقيه — ويُقاس لا يُفترض)
    CREATE TEMP TABLE _v1732_acl ON COMMIT DROP AS
        SELECT p.oid, p.proowner, p.proacl::text AS acl FROM pg_proc p
         WHERE p.oid IN ('public.taki_guard_store_rename()'::regprocedure,
                         'public.find_email_by_phone(text)'::regprocedure);
    IF to_regprocedure('public.taki_guard_store_rename()') IS NULL
       OR to_regprocedure('public.find_email_by_phone(text)') IS NULL THEN
        RAISE EXCEPTION '🔴 v17.32: إحدى الدالّتين غيرُ موجودة (taki_guard_store_rename · find_email_by_phone). لم يتغيّر شيء.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger
                    WHERE tgrelid = 'public.users'::regclass AND NOT tgisinternal
                      AND tgname = 'tr_ab_guard_store_rename'
                      AND tgfoid = 'public.taki_guard_store_rename()'::regprocedure) THEN
        RAISE EXCEPTION '🔴 v17.32: حارسُ تغيير اسم المتجر غيرُ موصولٍ بجدول users. لم يتغيّر شيء.';
    END IF;
    IF to_regprocedure('public._taki_client_ip()') IS NULL
       OR to_regprocedure('public.taki_rate_check(text,integer,integer,text)') IS NULL THEN
        RAISE EXCEPTION '🔴 v17.32: أدواتُ حدّ المعدّل غيرُ موجودة. لم يتغيّر شيء.';
    END IF;
    -- قواعدُ الاسم تنادي هذه الثلاث، والفهرسُ يشترط أن تكون `taki_norm` ثابتةً (IMMUTABLE)
    IF to_regprocedure('public.taki_norm(text)') IS NULL
       OR to_regprocedure('public.taki_match_terms(text)') IS NULL
       OR to_regprocedure('public.taki_has_price_claim(text)') IS NULL THEN
        RAISE EXCEPTION '🔴 v17.32: إحدى أدوات قواعد الاسم غيرُ موجودة (taki_norm · taki_match_terms · taki_has_price_claim). لم يتغيّر شيء.';
    END IF;
    IF (SELECT provolatile FROM pg_proc WHERE oid = 'public.taki_norm(text)'::regprocedure) <> 'i' THEN
        RAISE EXCEPTION '🔴 v17.32: taki_norm لم تعد IMMUTABLE — فهرسُ الاسم المطبَّع لا يُبنى عليها. لم يتغيّر شيء.';
    END IF;
    -- الاختبارُ الذاتيّ يُنشئ حساباتِ مصادقةٍ تجريبيّة ويعتمد على مشغّل التسجيل في إنشاء صفوفها
    IF NOT EXISTS (SELECT 1 FROM pg_trigger
                    WHERE tgrelid = 'auth.users'::regclass AND NOT tgisinternal
                      AND tgfoid = 'public.handle_new_user()'::regprocedure) THEN
        RAISE EXCEPTION '🔴 v17.32: مشغّلُ التسجيل (handle_new_user) غيرُ موصولٍ بجدول auth.users. لم يتغيّر شيء.';
    END IF;

    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p
     WHERE p.oid = 'public.taki_guard_store_rename()'::regprocedure;
    IF v_md5 = 'b95d5171068d222ac054b9264aa30a28' THEN
        RAISE NOTICE '✅ حارسُ الاسم: الجسمُ الحيُّ هو الأصليّ — يُستبدل';
    ELSIF v_md5 = '08124f5d7a0c14c77f53b6e7648212b8' THEN
        RAISE NOTICE '✅ حارسُ الاسم: الجسمُ الحيُّ هو جسمُ هذه الهجرة — إعادةُ تشغيلٍ آمنة';
    ELSE
        RAISE EXCEPTION '🔴 v17.32: جسمُ taki_guard_store_rename الحيُّ غيرُ ما كُتبت عليه هذه الهجرة (md5 %) — عُدّل بما لا نعرف، فلا يُدهس. لم يتغيّر شيء.', v_md5;
    END IF;

    -- والدوالُّ الأربعُ الجديدة: غائبةٌ (أوّلُ تشغيل) أو جسمُ هذه الهجرة (إعادةُ تشغيل) — لا ثالث
    FOR v_sig, v_want IN
        SELECT * FROM (VALUES
          ('public.taki_store_name_problem(text,text)', '8c27d045b86079729fa5cd8724c0f7b6'),
          ('public.taki_assert_store_name(text,text)',  'e45f76067cf808ee961878e7350d3624'),
          ('public.taki_guard_store_name_insert()',     '12d5a202c6ec3a47acfb9ab51b305e85'),
          ('public.taki_check_store_name(text)',        'f06023cfa238846814c6146b49108b1b')
        ) AS f(sig, want)
    LOOP
        SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(v_sig);
        IF v_md5 IS NOT NULL AND v_md5 <> v_want THEN
            RAISE EXCEPTION '🔴 v17.32: % موجودةٌ بجسمٍ غيرِ جسم هذه الهجرة (md5 %) — لا يُدهس. لم يتغيّر شيء.', v_sig, v_md5;
        END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_trigger
                WHERE tgrelid = 'public.users'::regclass AND tgname = 'tr_ac_guard_store_name_insert'
                  AND tgfoid IS DISTINCT FROM to_regprocedure('public.taki_guard_store_name_insert()')) THEN
        RAISE EXCEPTION '🔴 v17.32: على جدول users مشغّلٌ باسم tr_ac_guard_store_name_insert لا يُنادي حارسَ هذه الهجرة. لم يتغيّر شيء.';
    END IF;
    IF to_regclass('public.users_shop_norm_idx') IS NOT NULL
       AND replace(pg_get_indexdef(to_regclass('public.users_shop_norm_idx')), 'public.', '')
           IS DISTINCT FROM 'CREATE INDEX users_shop_norm_idx ON users USING btree (taki_norm(shop)) WHERE ((deleted_at IS NULL) AND (shop IS NOT NULL))' THEN
        RAISE EXCEPTION '🔴 v17.32: فهرسٌ باسم users_shop_norm_idx موجودٌ بتعريفٍ آخر (%). لم يتغيّر شيء.',
            pg_get_indexdef(to_regclass('public.users_shop_norm_idx'));
    END IF;

    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p
     WHERE p.oid = 'public.find_email_by_phone(text)'::regprocedure;
    IF v_md5 = 'a88af2191e0a634abd904ceab977cf1b' THEN
        RAISE NOTICE '✅ الدخولُ بالجوّال: الجسمُ الحيُّ هو الأصليّ — يُستبدل';
    ELSIF v_md5 = 'abd4ce3233709716f3d0efdbb63e8dda' THEN
        RAISE NOTICE '✅ الدخولُ بالجوّال: الجسمُ الحيُّ هو جسمُ هذه الهجرة — إعادةُ تشغيلٍ آمنة';
    ELSE
        RAISE EXCEPTION '🔴 v17.32: جسمُ find_email_by_phone الحيُّ غيرُ ما كُتبت عليه هذه الهجرة (md5 %) — عُدّل بما لا نعرف، فلا يُدهس. لم يتغيّر شيء.', v_md5;
    END IF;
END
$pre$;

-- ③ قواعدُ الاسم الأوّل — مصدرٌ واحدٌ للتعديل والإدراج والسؤالِ المسبق
--    (قواعدُ طلب التغيير `merchant_request_store_name` بمفرداتها: الطولُ · الكلماتُ الممنوعة ·
--     اسمُ متجرٍ قائمٍ بعد التطبيع — ومعها: لا اسمَ بلا حرفٍ أو رقم، إذ لا إدارةَ تراجع هنا)
CREATE OR REPLACE FUNCTION public.taki_store_name_problem(p_name text, p_self text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_name text := btrim(COALESCE(p_name, ''));
BEGIN
  -- الفراغُ ليس اسماً فلا قاعدةَ عليه (ومحوُ اسمٍ قائمٍ يرفضه حارسُ التعديل قبل هذا)
  IF v_name = '' THEN
    RETURN NULL;
  END IF;
  -- الطولُ أوّلاً: نصٌّ طويلٌ لا يُطبَّع ولا يُقارَن (السؤالُ المسبق متاحٌ للزائر)
  IF length(v_name) < 2 OR length(v_name) > 60 THEN
    RETURN 'BAD_NAME';
  END IF;
  IF public.taki_norm(v_name) IS NULL THEN
    RETURN 'BAD_NAME';
  END IF;
  IF array_length(public.taki_match_terms(v_name), 1) IS NOT NULL THEN
    RETURN 'BAD_WORDS';
  END IF;
  -- 🪤 `IS DISTINCT FROM` لا `<>`: الزائرُ بلا هويّة (`p_self` فارغ)، و`<> NULL` لا يطابق صفّاً
  --    فيصير كلُّ اسمٍ «متاحاً». وشرطا `deleted_at` و`shop` هما شرطا الفهرس `users_shop_norm_idx`.
  IF EXISTS (SELECT 1 FROM public.users u
              WHERE u.deleted_at IS NULL AND u.shop IS NOT NULL
                AND public.taki_norm(u.shop) = public.taki_norm(v_name)
                AND u.id IS DISTINCT FROM p_self) THEN
    RETURN 'NAME_TAKEN';
  END IF;
  RETURN NULL;
END $function$;

-- والرفضُ برسالته — `HINT = 'P0034'` والسببُ في `DETAIL` (تقرؤهما الواجهةُ والبوتان)
CREATE OR REPLACE FUNCTION public.taki_assert_store_name(p_name text, p_self text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_why text := public.taki_store_name_problem(p_name, p_self);
  v_msg text;
BEGIN
  IF v_why IS NULL THEN
    RETURN;
  ELSIF v_why = 'BAD_NAME' THEN
    v_msg := 'اسم المتجر غيرُ صالح: اكتب اسماً بحروفٍ أو أرقام، لا قصيراً جداً ولا طويلاً جداً.';
  ELSIF v_why = 'BAD_WORDS' THEN
    v_msg := 'اسم المتجر يحوي كلمةً غيرَ مسموحة — اختر اسماً غيره.';
  ELSE
    v_msg := 'هذا الاسم مستعمَلٌ لمتجرٍ آخر — اختر اسماً غيره.';
  END IF;
  RAISE EXCEPTION USING MESSAGE = v_msg, ERRCODE = 'P0001', HINT = 'P0034', DETAIL = v_why;
END $function$;

-- حارسُ تغيير الاسم — التسميةُ الأولى ليست تغييراً، ولا تُعفى من قواعد الطابور
CREATE OR REPLACE FUNCTION public.taki_guard_store_rename()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.shop IS NOT DISTINCT FROM OLD.shop
     OR COALESCE(public.is_admin(), false)
     -- الدوال المالكة (طابور الموافقة) تعمل بلا `auth.uid()` أو بهوية الأدمن،
     -- وهذا الشرط يسمح لها ويمنع التاجر من الكتابة المباشرة من المتصفّح.
     OR auth.uid()::text IS DISTINCT FROM NEW.id THEN
    RETURN NEW;
  END IF;

  -- v17.32 — التسميةُ الأولى ليست تغييراً: ما كان فارغاً (NULL أو مسافاتٍ وحدها) يُسمّى
  -- بلا طابور، كما يُسمّي المسجَّلُ بالبريد متجرَه في التسجيل. والتغييرُ والمحوُ بعد
  -- ذلك ممنوعان كما كانا.
  IF NULLIF(btrim(COALESCE(OLD.shop, '')), '') IS NOT NULL THEN
    -- v17.32 — طلبُ التغيير في «حسابي ← الإعدادات ← بيانات الحساب» (`AccountSettingsCard.tsx`)،
    -- لا في لوحة التاجر.
    RAISE EXCEPTION 'تغيير اسم المتجر يمرّ بموافقة إدارة تاكي — اطلبه من «حسابي ← الإعدادات ← بيانات الحساب».'
      USING ERRCODE = 'P0001', HINT = 'P0020';
  END IF;

  -- v17.32 — وبلا طابورٍ لا يعني بلا قواعد: قواعدُ الطابور من مصدرها الواحد (ويناديه مشغّلُ
  -- الإدراج أيضاً)، وإلّا صار الاسمُ الأوّلُ بابَ انتحال متجرٍ لا تراه الإدارة.
  PERFORM public.taki_assert_store_name(NEW.shop, NEW.id);
  RETURN NEW;
END $function$;

-- مشغّلُ الإدراج — الاسمُ في التسجيل يمرّ بالقواعد نفسِها، ولا يُسقط تسجيلاً
CREATE OR REPLACE FUNCTION public.taki_guard_store_name_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NULLIF(btrim(COALESCE(NEW.shop, '')), '') IS NULL
     OR COALESCE(public.is_admin(), false)
     -- إدراجٌ فوق صفٍّ قائم (upsert): مسارُ التعديل يحرسه. وتفريغُ الاسم هنا كان سيمحو اسماً
     -- قائماً، فـ`EXCLUDED` في `ON CONFLICT DO UPDATE` يحمل ما يُرجعه هذا المشغّل.
     OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = NEW.id) THEN
    RETURN NEW;
  END IF;

  -- صاحبُ الحساب يُدرج صفَّه بنفسه ⇒ يُرفض بالسبب كما في التعديل
  IF auth.uid()::text = NEW.id THEN
    PERFORM public.taki_assert_store_name(NEW.shop, NEW.id);
    RETURN NEW;
  END IF;

  -- النظام: مشغّلُ التسجيل (`handle_new_user`) ودوالُّ الخدمة. لا يُسقط الاسمُ تسجيلاً — يُدرج
  -- الحسابُ بلا اسم، فيُسأل التاجرُ عنه في «إكمال البيانات» وهناك يقول حارسُ التعديل السبب.
  -- والادّعاءُ السعريُّ معها: حارسُه (يأتي بعد هذا المشغّل) كان يُسقط التسجيلَ كلَّه بخطأ قاعدة.
  IF public.taki_store_name_problem(NEW.shop, NEW.id) IS NOT NULL
     OR public.taki_has_price_claim(NEW.shop) THEN
    NEW.shop := NULL;
  END IF;
  RETURN NEW;
END $function$;

-- السؤالُ المسبق في صفحة التسجيل — للزائر، بحدّ العنوان كأختها `account_exists`.
-- يُعيد مفردةَ الحارس (`BAD_NAME` · `BAD_WORDS` · `NAME_TAKEN`) أو `PRICE_CLAIM`، أو لا شيء.
CREATE OR REPLACE FUNCTION public.taki_check_store_name(p_name text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_ip  text := public._taki_client_ip();
  v_why text;
BEGIN
  PERFORM public.taki_rate_check('scn1m:' || COALESCE(v_ip, 'noip'), 20, 60,
    '⏳ محاولات كثيرة خلال وقت قصير — انتظر دقيقة ثم أعد المحاولة.');
  PERFORM public.taki_rate_check('scn1h:' || COALESCE(v_ip, 'noip'), 200, 3600,
    '⏳ محاولات كثيرة — أعد المحاولة بعد قليل.');
  v_why := public.taki_store_name_problem(p_name, auth.uid()::text);
  IF v_why IS NULL AND public.taki_has_price_claim(btrim(COALESCE(p_name, ''))) THEN
    v_why := 'PRICE_CLAIM';
  END IF;
  RETURN v_why;
END $function$;

-- المالكُ مالكُ حارس الاسم (كما في v17.30)، ولا تنفيذَ لأحدٍ إلّا السؤالَ المسبق.
-- 🪤 `REVOKE … FROM PUBLIC` لا يُلغي منحَ `anon`/`authenticated` المباشر الذي تُعطيه
--    صلاحياتُ سوبابيس الافتراضيّةُ لكلّ دالّةٍ جديدة — فالثلاثةُ تُسحب معاً.
DO $own$
DECLARE
    v_owner text := (SELECT pg_get_userbyid(proowner) FROM pg_proc
                      WHERE oid = 'public.taki_guard_store_rename()'::regprocedure);
    v_sig   text;
BEGIN
    FOREACH v_sig IN ARRAY ARRAY['public.taki_store_name_problem(text,text)',
                                 'public.taki_assert_store_name(text,text)',
                                 'public.taki_guard_store_name_insert()',
                                 'public.taki_check_store_name(text)'] LOOP
        EXECUTE format('ALTER FUNCTION %s OWNER TO %I', v_sig, v_owner);
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_sig);
    END LOOP;
END
$own$;
GRANT EXECUTE ON FUNCTION public.taki_check_store_name(text) TO anon, authenticated;

-- الإدراجُ يمرّ بالقواعد — بعد حارس الحساب الموقوف (`tr_aa_…`) وقبل حارس الادّعاء
-- (`tr_guard_shop_name_claim`)، فالأبجديّةُ ترتيبُ مشغّلات الحدث الواحد.
DROP TRIGGER IF EXISTS tr_ac_guard_store_name_insert ON public.users;
CREATE TRIGGER tr_ac_guard_store_name_insert
    BEFORE INSERT ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.taki_guard_store_name_insert();

-- و«هل الاسمُ قائم؟» بفهرسٍ لا بمسح الجدول — بتعبير `taki_store_name_problem` وشرطَيها حرفاً
CREATE INDEX IF NOT EXISTS users_shop_norm_idx ON public.users (public.taki_norm(shop))
    WHERE deleted_at IS NULL AND shop IS NOT NULL;

-- ④ الدخولُ بالجوّال — رقمُ الحساب قبل رقم التواصل، والحاليُّ قبل لقطة التسجيل، ولا حسمَ بالصدفة
CREATE OR REPLACE FUNCTION public.find_email_by_phone(input_phone text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    digits_only TEXT;
    bare        TEXT;
    intl        TEXT;
    country     TEXT;
    found_email TEXT;
    v_ip        TEXT;
    v_n         INT;
BEGIN
    v_ip := public._taki_client_ip();
    -- v15.79 — بلا شرطٍ: عنوانٌ مجهولٌ يسقط في دلوٍ مشترك، لا في فراغ.
    PERFORM public.taki_rate_check('fep1m:' || COALESCE(v_ip, 'noip'), 3, 60,
      '⏳ محاولات كثيرة خلال وقت قصير — انتظر دقيقة ثم أعد المحاولة.');
    PERFORM public.taki_rate_check('fep1h:' || COALESCE(v_ip, 'noip'), 15, 3600,
      '⏳ محاولات كثيرة — أعد المحاولة بعد قليل.');

    digits_only := regexp_replace(COALESCE(input_phone, ''), '\D', '', 'g');

    IF length(digits_only) >= 13 AND left(digits_only, 5) = '00966' THEN
        digits_only := '0' || substring(digits_only from 6);
    ELSIF length(digits_only) >= 12 AND left(digits_only, 3) = '966' THEN
        digits_only := '0' || substring(digits_only from 4);
    END IF;

    IF length(digits_only) < 9 THEN
        RETURN NULL;
    END IF;

    -- v15.79 — دلوٌ لكلّ رقم: **بعد** التطبيع و**بعد** الخروج المبكّر، فلا
    -- يُنشئ نصٌّ مختلَقٌ صفَّ عدٍّ. وترتيبُه بعد دلوَي العنوان مقصود: نموُّ
    -- الصفوف يبقى محصوراً بسقف العنوان (١٥/ساعة) لا بخيال المهاجم.
    -- وموضعُه قبل أيّ بحثٍ في الجدول مقصودٌ أيضاً: فالخنقُ يقع سواءٌ كان
    -- الرقمُ مسجَّلاً أم لا، فلا يصير العدّادُ بنفسه عرّافاً عن وجود حساب.
    --
    -- 🔴 والسقفُ سخيٌّ عن قصدٍ مقيس: هذه الدالّة تُنادى في **كلّ** محاولة
    --    دخولٍ بالجوّال حتى الخاطئة — `src/services/authService.ts:293`
    --    قبل `signInWithPassword` في :298 — بنداءٍ واحدٍ لكلّ محاولة. وسقفُ
    --    العنوان (١٥/ساعة) يَبتُّ قبل هذا السقف لمن على اتّصالٍ واحد، فهذا
    --    الدلوُ لا يَعضُّ إلا هجمةً **موزَّعةً على عناوين كثيرة** — وهي
    --    الحالةُ التي يُفلتها سقفُ العنوان وحده. وشبكاتُ المشغّلين
    --    السعوديّة مشتركةُ العنوان (NAT)، فالمفتاحُ على **الرقم** لا على
    --    العنوان حتى لا يُعاقَب جارٌ بفعل جار.
    --
    -- 🔴 v17.32 — والمفتاحُ بلا أصفارٍ بادئة: «0581…» و«581…» و«00581…» تصل الحسابَ نفسَه (`bare`
    --    أدناه يطابقها كلَّها)، وكانت ثلاثةَ دلاءٍ لرقمٍ واحد ⇒ ثلاثةُ أضعاف السقف.
    PERFORM public.taki_rate_check('fepph:' || ltrim(digits_only, '0'), 20, 3600,
      '⏳ محاولات كثيرة على هذا الرقم — أعد المحاولة بعد قليل، أو ادخل ببريدك الإلكتروني.');

    IF left(digits_only, 1) = '0' THEN
        bare := substring(digits_only from 2);
    ELSE
        bare := digits_only;
    END IF;
    intl    := '+966' || bare;
    country := '966'  || bare;


    -- v12.39: admin accounts are excluded — their emails must never be
    -- resolvable from a phone number (admins log in with email).
    --
    -- 🔴 v17.32 — كان هنا `phone IN (…) OR contact_phone IN (…)` بـ`LIMIT 1` بلا ترتيب،
    --    و`contact_phone` رقمُ تواصلِ المتجر: عامٌّ، يكتبه التاجرُ بلا تحقّق، بلا قيد تفرّد.
    --    فرقمُ تواصلٍ يساوي جوّالَ حسابٍ آخر كان يُعيد بريدَ أيٍّ منهما اتّفاقاً.
    --    الآن أربعُ طبقاتٍ بالترتيب، وكلُّ طبقةٍ تُعيد بريداً واحداً أو تقف (بريدان ⇒ لا
    --    حسم، فيدخل صاحبُ الرقم ببريده):
    --      ① جوّالُ الحساب ② رقمُ التواصل ③ جوّالُ المصادقة ④ رقمُ التواصل في بيانات التسجيل.
    --    🪤 والجدولُ العامُّ قبل المصادقة كلِّها: `public.users` هو الحاليّ (وعلى جوّاله قيدُ
    --       التفرّد)، وبياناتُ المصادقة لقطةُ التسجيل لا تُحدَّث — تغييرُ الجوّال من «حسابي»
    --       يكتب الصفَّ العامَّ وحده. ولا يُؤخذ منها رقمٌ لحسابٍ يقول صفُّه العامُّ إن رقمَه
    --       اليومَ غيرُه، وإلّا أعاد رقمٌ تركه صاحبُه بريدَه لمن صار الرقمُ له.
    --    🪤 والبريدُ الفارغُ ليس بريداً (`NULLIF(…, '')`): لا يُحسب بريداً ثانياً فيُفسد حسماً،
    --       ولا يُعاد نصّاً فارغاً يُدخَل به.
    --    🪤 والتسجيلُ في `activity_log` كما كان: لما حُسم من المصادقة وحدها.

    -- ① جوّالُ الحساب
    SELECT min(u.email), count(DISTINCT u.email) INTO found_email, v_n
      FROM public.users u
     WHERE u.phone IN (digits_only, '0' || bare, bare, intl, country)
       AND u.user_type IS DISTINCT FROM 'admin'
       AND NULLIF(u.email, '') IS NOT NULL;
    IF v_n = 1 THEN
        RETURN found_email;
    ELSIF v_n > 1 THEN
        RETURN NULL;
    END IF;

    -- ② رقمُ التواصل
    SELECT min(u.email), count(DISTINCT u.email) INTO found_email, v_n
      FROM public.users u
     WHERE u.contact_phone IN (digits_only, '0' || bare, bare, intl, country)
       AND u.user_type IS DISTINCT FROM 'admin'
       AND NULLIF(u.email, '') IS NOT NULL;
    IF v_n = 1 THEN
        RETURN found_email;
    ELSIF v_n > 1 THEN
        RETURN NULL;
    END IF;

    -- ③ جوّالُ المصادقة — ما لم يكن لصاحبه اليومَ جوّالٌ غيرُه في صفّه العامّ
    SELECT min(a.e), count(DISTINCT a.e) INTO found_email, v_n
      FROM (SELECT NULLIF(COALESCE(au.email, au.raw_user_meta_data->>'email'), '') AS e
              FROM auth.users au
             WHERE (au.phone                      IN (digits_only, '0' || bare, bare, intl, country)
                OR au.raw_user_meta_data->>'phone' IN (digits_only, '0' || bare, bare, intl, country))
               AND NOT EXISTS (
                 SELECT 1 FROM public.users pu
                 WHERE pu.id = au.id::text AND pu.user_type = 'admin'
               )
               AND NOT EXISTS (
                 SELECT 1 FROM public.users pu
                 WHERE pu.id = au.id::text
                   AND NULLIF(pu.phone, '') IS NOT NULL
                   AND pu.phone NOT IN (digits_only, '0' || bare, bare, intl, country)
               )) a;
    IF v_n > 1 THEN
        RETURN NULL;
    END IF;

    IF v_n = 0 THEN
        -- ④ رقمُ التواصل في بيانات التسجيل — وهو نسخةُ الجوّال يومَ التسجيل (`Register.tsx`)،
        --    فيُردّ إن كان لصاحبه اليومَ رقمُ تواصلٍ غيرُه، أو جوّالٌ غيرُه ولا رقمَ تواصل
        --    (فتواصلُه جوّالُه، كما تعرضه الشاشات: `contactPhone || phone`).
        SELECT min(a.e), count(DISTINCT a.e) INTO found_email, v_n
          FROM (SELECT NULLIF(COALESCE(au.email, au.raw_user_meta_data->>'email'), '') AS e
                  FROM auth.users au
                 WHERE au.raw_user_meta_data->>'contact_phone' IN (digits_only, '0' || bare, bare, intl, country)
                   AND NOT EXISTS (
                     SELECT 1 FROM public.users pu
                     WHERE pu.id = au.id::text AND pu.user_type = 'admin'
                   )
                   AND NOT EXISTS (
                     SELECT 1 FROM public.users pu
                     WHERE pu.id = au.id::text
                       AND COALESCE(NULLIF(pu.contact_phone, ''), NULLIF(pu.phone, '')) IS NOT NULL
                       AND COALESCE(NULLIF(pu.contact_phone, ''), NULLIF(pu.phone, ''))
                           NOT IN (digits_only, '0' || bare, bare, intl, country)
                   )) a;
        IF v_n <> 1 THEN
            RETURN NULL;
        END IF;
    END IF;

    IF found_email IS NOT NULL THEN
      BEGIN
        INSERT INTO public.activity_log (action, entity_type, entity_id, metadata)
        VALUES ('phone_email_lookup', 'auth', left(digits_only, 4) || '****',
                jsonb_build_object('ip', v_ip));
      EXCEPTION WHEN OTHERS THEN NULL;
      END;
    END IF;
    RETURN found_email;
END;
$function$;

-- ⑤ الاختبارُ الذاتيّ — على صفوفٍ تجريبيّةٍ داخل كتلةٍ تُمحى برفعٍ أخيرٍ مقصود (`T1732`)
--    وأيُّ خطأٍ غيرُه يصعد فيُسقط الهجرةَ كلَّها (`ROLLBACK TO SAVEPOINT` وحده يُحيي
--    معاملةً فشل اختبارُها — درس v17.25).
--    🪤 حارسُ الاسم يقرأ `auth.uid()` و`is_admin()` من مطالبات الطلب، فيُختبر بانتحال
--       صاحب الصفّ (`request.jwt.claims`) — لا بدورٍ ولا بـ`current_user`.
--    🪤 وكلُّ نداءٍ للدخول بالجوّال بعنوانٍ تجريبيٍّ مستقلّ (`request.headers`، شبكةُ
--       التوثيق 203.0.113.0/24) فلا يستهلك دلوَ «بلا عنوان» المشترك، وعدّاداتُه تُمحى معه.
--       وبه وحده يُعَدّ السجلّ: حسمٌ حقيقيٌّ يقع أثناء الهجرة لا يُحسب على الاختبار.
--    🪤 وطبقتا المصادقة تُختبران على حساباتٍ تُنشأ في `auth.users` كما يُنشئها التسجيل،
--       فيبني مشغّلُ التسجيل صفوفَها العامّة — ثمّ تُشكَّل تلك الصفوفُ لكلّ حالة.
--    🪤 والاسمُ في التسجيل كذلك: حسابٌ في `auth.users` ببيانات تسجيلٍ فيها اسمُ متجر، ومشغّلُ
--       التسجيل يُدرج الصفَّ — فيُقاس المسارُ الذي يسلكه التاجرُ فعلاً لا محاكاتُه.
DO $t$
DECLARE
    v_bad     text[] := ARRAY[]::text[];
    v_ran     int := 0;
    v_want    int;
    v_ids     text[] := ARRAY(SELECT format('f1732000-0000-4000-8000-%s', lpad(i::text, 12, '0'))
                                FROM generate_series(1, 60) AS i);
    v_in_use  int;
    v_case    record;
    v_state   text;
    v_hint    text;
    v_detail  text;
    v_got     text;
    v_ip      int := 0;
    v_claim   boolean := EXISTS (SELECT 1 FROM pg_trigger
                                  WHERE tgrelid = 'public.users'::regclass AND NOT tgisinternal
                                    AND tgname = 'tr_guard_shop_name_claim');
    v_log0    bigint;
    v_log     bigint;
    v_left    int;
    v_clash   text;
    v_try     int := 0;
    v_con     text;
    v_n       int;
    v_hits    bigint;
    v_k       int;
BEGIN
    -- أرقامُ الاختبار ومعرّفاتُه وبُرُده غيرُ مستعملة — وإلّا قاس الاختبارُ بياناتٍ حقيقيّة
    SELECT count(*) INTO v_in_use FROM public.users u
     WHERE u.id = ANY(v_ids)
        OR u.email LIKE 't1732-%@example.invalid'
        OR regexp_replace(COALESCE(u.phone, ''), '\D', '', 'g') ~ '5817320[0-9]{2}$'
        OR regexp_replace(COALESCE(u.contact_phone, ''), '\D', '', 'g') ~ '5817320[0-9]{2}$';
    SELECT v_in_use + count(*) INTO v_in_use FROM auth.users au
     WHERE au.id::text = ANY(v_ids)
        OR au.email LIKE 't1732-%@example.invalid'
        OR regexp_replace(COALESCE(au.phone, ''), '\D', '', 'g') ~ '5817320[0-9]{2}$'
        OR regexp_replace(COALESCE(au.raw_user_meta_data->>'phone', ''), '\D', '', 'g') ~ '5817320[0-9]{2}$'
        OR regexp_replace(COALESCE(au.raw_user_meta_data->>'contact_phone', ''), '\D', '', 'g') ~ '5817320[0-9]{2}$';
    IF v_in_use > 0 THEN
        RAISE EXCEPTION '🔴 v17.32: أرقامُ الاختبار أو معرّفاتُه مستعملةٌ في القاعدة (%) — لم يتغيّر شيء.', v_in_use;
    END IF;
    -- ودلاءُ العدّ التي يقيسها الاختبار خاليةٌ قبله في نافذتها الحاليّة (رقمُ الاختبار وعناوينُ التوثيق
    -- 203.0.113.0/24) — وإلّا قاس عدّاً لم يكتبه. (وما قبل الساعة نافذةٌ مضت لا تُقاس.)
    SELECT count(*) INTO v_in_use FROM public.rate_limit_counters
     WHERE window_start >= now() - interval '1 hour'
       AND (bucket_key ~ '^fepph:0*5817320[0-9]{2}$' OR bucket_key ~ ':203\.0\.113\.');
    IF v_in_use > 0 THEN
        RAISE EXCEPTION '🔴 v17.32: دلاءُ عدٍّ لأرقام الاختبار أو عناوينه موجودةٌ في القاعدة (%) — أعد التشغيل بعد ساعة. لم يتغيّر شيء.', v_in_use;
    END IF;
    -- وأسماءُ المتاجر التي ينتظر الاختبارُ قبولَها لا تحملها متاجرُ حقيقيّة ولا تطابقها كلمةٌ ممنوعةٌ
    -- حقيقيّة — وإلّا رُفضت بحقٍّ فاتّهم الاختبارُ حارساً سليماً.
    SELECT string_agg(DISTINCT x, ' · ') INTO v_clash
      FROM unnest(ARRAY['متجر الاختبار الأول', 'متجر الاختبار الثاني', 'متجر الاختبار الثالث',
                        'متجر قديم محذوف للاختبار', repeat('م', 60), 'متجر بمسافات للاختبار',
                        'متجر خصم ٥٠٪', 'متجر الاختبار القائم', 'متجر الأمانة للاختبار',
                        'متجر صالح للاختبار', 'متجر ذاتي للاختبار', 'متجر صالح آخر للاختبار',
                        'متجر محذوف ثان للاختبار']) AS x
     WHERE array_length(public.taki_match_terms(x), 1) IS NOT NULL
        OR EXISTS (SELECT 1 FROM public.users u
                    WHERE u.deleted_at IS NULL
                      AND public.taki_norm(COALESCE(u.shop, '')) = public.taki_norm(x));
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION '🔴 v17.32: أسماءُ متاجر الاختبار محجوزةٌ أو تطابقها كلمةٌ ممنوعة في القاعدة (%) — لم يتغيّر شيء.', v_clash;
    END IF;
    SELECT count(*) INTO v_log0 FROM public.activity_log
     WHERE action = 'phone_email_lookup' AND metadata->>'ip' LIKE '203.0.113.%';

    -- 🪤 معرّفُ الإشعار `'n' || epoch(now()) || خمسُ خاناتٍ عشوائيّة`، و`now()` ثابتٌ في المعاملة:
    --    كلُّ إشعارٍ يكتبه الاختبار (كلُّ إدراجِ حسابٍ يُشعر كلَّ أدمن) يتشارك البادئة، والفرقُ عشرون
    --    بِتّاً — فتصادُمٌ عشوائيٌّ نادرٌ يُسقط الهجرةَ بخطأٍ لا يخصّها. ⇒ يُعاد الاختبارُ عليه وحده
    --    (`notifications_pkey`) حتى ثلاثَ مرّات، وكلُّ خطأٍ غيرِه يصعد كما هو.
    LOOP
    v_try := v_try + 1;
    v_bad := ARRAY[]::text[];
    v_ran := 0;
    v_ip  := 0;
    BEGIN
        -- مشترون كلُّهم (إلّا صفَّ الأدمن): لا مشغّلاتِ تجربةٍ ولا دليلَ متاجر.
        -- 🪤 ترتيبُ الإدراج مقصود: صاحبُ رقم التواصل (٥) قبل صاحب الرقم (٦)، فالمسحُ
        --    المتسلسلُ في الجسم القديم يجده أوّلاً — فتسقط الكسرةُ حتماً لا اتّفاقاً.
        INSERT INTO public.users (id, name, user_type, email, shop, phone, contact_phone) VALUES
          (v_ids[1],  'T1732', 'buyer', 't1732-01@example.invalid', NULL,                    NULL,           NULL),
          (v_ids[2],  'T1732', 'buyer', 't1732-02@example.invalid', '',                      NULL,           NULL),
          (v_ids[3],  'T1732', 'buyer', 't1732-03@example.invalid', '   ',                   NULL,           NULL),
          (v_ids[4],  'T1732', 'buyer', 't1732-04@example.invalid', 'متجر الاختبار القائم', NULL,           NULL),
          (v_ids[5],  'T1732', 'buyer', 't1732-05@example.invalid', NULL,                    NULL,           '0581732001'),
          (v_ids[6],  'T1732', 'buyer', 't1732-06@example.invalid', NULL,                    '0581732001',   NULL),
          (v_ids[7],  'T1732', 'buyer', 't1732-07@example.invalid', NULL,                    NULL,           '0581732002'),
          (v_ids[8],  'T1732', 'buyer', 't1732-08@example.invalid', NULL,                    NULL,           '0581732003'),
          (v_ids[9],  'T1732', 'buyer', 't1732-09@example.invalid', NULL,                    NULL,           '+966581732003'),
          (v_ids[10], 'T1732', 'buyer', 't1732-10@example.invalid', NULL,                    '0581732004',   NULL),
          (v_ids[11], 'T1732', 'buyer', 't1732-11@example.invalid', NULL,                    '966581732004', NULL),
          (v_ids[12], 'T1732', 'admin', 't1732-12@example.invalid', NULL,                    '0581732005',   NULL),
          (v_ids[13], 'T1732', 'buyer', 't1732-13@example.invalid', NULL,                    NULL,           '0581732006'),
          (v_ids[14], 'T1732', 'buyer', '',                         NULL,                    '0581732006',   NULL),
          (v_ids[28], 'T1732', 'buyer', '',                         NULL,                    NULL,           '0581732002'),
          -- حارسُ الاسم: حساباتٌ بلا اسمٍ تُسمّي أوّلَ مرّة (٣٣–٤٠). و٣٩ يصير أدمناً قبل حالته
          -- لا عند إدراجه: كلُّ إدراجٍ يُشعر كلَّ أدمن، فأدمنٌ زائدٌ يُضاعف إشعاراتِ الاختبار.
          (v_ids[33], 'T1732', 'buyer', 't1732-33@example.invalid', NULL,                    NULL,           NULL),
          (v_ids[34], 'T1732', 'buyer', 't1732-34@example.invalid', '',                      NULL,           NULL),
          (v_ids[35], 'T1732', 'buyer', 't1732-35@example.invalid', NULL,                    NULL,           NULL),
          (v_ids[36], 'T1732', 'buyer', 't1732-36@example.invalid', NULL,                    NULL,           NULL),
          (v_ids[37], 'T1732', 'buyer', 't1732-37@example.invalid', NULL,                    NULL,           NULL),
          (v_ids[38], 'T1732', 'buyer', 't1732-38@example.invalid', NULL,                    NULL,           NULL),
          (v_ids[39], 'T1732', 'buyer', 't1732-39@example.invalid', NULL,                    NULL,           NULL),
          (v_ids[40], 'T1732', 'buyer', 't1732-40@example.invalid', NULL,                    NULL,           NULL);
        -- واسمٌ قائمٌ لمتجرٍ حيّ (٣١) ولمتجرٍ محذوف (٣٢)
        INSERT INTO public.users (id, name, user_type, email, shop, deleted_at) VALUES
          (v_ids[31], 'T1732', 'buyer', 't1732-31@example.invalid', 'متجر الأمانة للاختبار',    NULL),
          (v_ids[32], 'T1732', 'buyer', 't1732-32@example.invalid', 'متجر قديم محذوف للاختبار', now()),
          (v_ids[51], 'T1732', 'buyer', 't1732-51@example.invalid', 'متجر محذوف ثان للاختبار',  now());
        -- (١٤ صاحبُ الرقم ٦ ببريدٍ فارغ، و١٣ صاحبُ تواصلٍ بالرقم نفسه ⇒ تبقى المرتبةُ للتواصل؛
        --  و٢٨ صاحبُ تواصلٍ بالرقم ٢ ببريدٍ فارغ ⇒ لا يُحسب بريداً ثانياً)

        -- ── أ) الدخولُ بالجوّال: الجدولُ العامّ ─────────────────────────────
        FOR v_case IN
            SELECT * FROM (VALUES
              ('0581732001',        't1732-06@example.invalid', 'جوّالُ الحساب يتقدّم رقمَ تواصلِ غيره'),
              ('+966581732001',     't1732-06@example.invalid', 'الصيغةُ الدوليّة'),
              ('00966 58 173 2001', 't1732-06@example.invalid', 'الصفران والمسافات'),
              ('581732001',         't1732-06@example.invalid', 'بلا صفرٍ بادئ'),
              ('00581732001',       't1732-06@example.invalid', 'صفران بادئان بلا رمز الدولة'),
              ('0581732002',        't1732-07@example.invalid', 'رقمُ تواصلٍ وحيد (والبريدُ الفارغ لا يُحسب)'),
              ('0581732003',        NULL,                       'رقمُ تواصلٍ لحسابين ⇒ لا حسم'),
              ('0581732004',        NULL,                       'جوّالُ حسابين بصيغتين ⇒ لا حسم'),
              ('0581732005',        NULL,                       'الأدمن مستثنى'),
              ('0581732006',        't1732-13@example.invalid', 'صاحبُ الرقم ببريدٍ فارغ ⇒ التواصل'),
              ('0581732009',        NULL,                       'رقمٌ لا يملكه أحد')
            ) AS c(phone, expect, label)
        LOOP
            v_ip := v_ip + 1;
            PERFORM set_config('request.headers',
                               json_build_object('x-forwarded-for', '203.0.113.' || v_ip)::text, true);
            v_got := public.find_email_by_phone(v_case.phone);
            IF v_got IS DISTINCT FROM v_case.expect THEN
                v_bad := v_bad || format('الدخول بالجوّال — %s: أعاد %s والمتوقَّع %s',
                                         v_case.label, COALESCE(v_got, 'لا شيء'), COALESCE(v_case.expect, 'لا شيء'));
            END IF;
            v_ran := v_ran + 1;
        END LOOP;
        PERFORM set_config('request.headers', '', true);
        SELECT count(*) INTO v_log FROM public.activity_log
         WHERE action = 'phone_email_lookup' AND metadata->>'ip' LIKE '203.0.113.%';
        IF v_log <> v_log0 THEN
            v_bad := v_bad || 'الدخول بالجوّال: سُجّل حسمٌ من الجدول العامّ (السجلُّ للمصادقة وحدها كما كان)'::text;
        END IF;
        v_ran := v_ran + 1;
        -- ودلوُ الرقم واحدٌ لصيغه الخمس أعلاه (‎0 · ‎+966 · ‎00966 · بلا صفر · ‎00) — خمسُ محاولاتٍ فيه
        SELECT count(DISTINCT bucket_key), min(bucket_key), COALESCE(sum(hits), 0)
          INTO v_n, v_got, v_hits
          FROM public.rate_limit_counters
         WHERE bucket_key ~ '^fepph:0*581732001$' AND window_start >= now() - interval '1 hour';
        IF v_n <> 1 OR v_got IS DISTINCT FROM 'fepph:581732001' OR v_hits <> 5 THEN
            v_bad := v_bad || format('الدخول بالجوّال: للرقم الواحد %s دلواً (أوّلُها %s) بـ%s محاولة — والمتوقَّع دلوٌ واحدٌ fepph:581732001 بخمس',
                                     v_n, COALESCE(v_got, '—'), v_hits);
        END IF;
        v_ran := v_ran + 1;

        -- ── ب) الدخولُ بالجوّال: بياناتُ المصادقة ───────────────────────────
        -- حساباتٌ كما يُنشئها التسجيل، ومشغّلُ التسجيل يبني صفوفَها العامّة (وينسخ جوّالَ التسجيل
        -- إلى الصفّ). 🪤 وجوّالُ الصفّ العامّ فريدٌ نصّاً، فحسابا الرقم ١٤ بصيغتين.
        -- و٢٩ و٣٠ بلا بريدٍ إلّا نصّاً فارغاً في بيانات التسجيل (والفارغُ في عمود البريد نفسِه
        -- لا يُجرَّب: عليه قيدُ تفرّدٍ في المصادقة، فحسابٌ حقيقيٌّ به يُسقط الهجرة).
        INSERT INTO auth.users (instance_id, id, aud, role, email, phone, raw_user_meta_data, created_at, updated_at)
        SELECT '00000000-0000-0000-0000-000000000000'::uuid, v_ids[f.i]::uuid, 'authenticated', 'authenticated',
               CASE WHEN f.mail THEN format('t1732-%s@example.invalid', f.i) END,
               f.ph, '{"name": "T1732"}'::jsonb || f.meta, now(), now()
          FROM (VALUES
            (15, '966581732010', '{}'::jsonb,                                              true),
            (16, NULL, '{"phone": "+966581732011"}',                                       true),
            (17, NULL, '{"phone": "0581732012", "contact_phone": "0581732012"}',           true),
            (19, NULL, '{"phone": "0581732014"}',                                          true),
            (20, NULL, '{"phone": "+966581732014"}',                                       true),
            (21, NULL, '{"contact_phone": "0581732014"}',                                  true),
            (22, NULL, '{"phone": "0581732015"}',                                          true),
            (23, NULL, '{"contact_phone": "0581732016"}',                                  true),
            (24, NULL, '{"contact_phone": "0581732017"}',                                  true),
            (25, NULL, '{"phone": "0581732018", "contact_phone": "0581732018"}',           true),
            (26, NULL, '{"phone": "0581732020"}',                                          true),
            (29, NULL, '{"email": "", "phone": "0581732021"}',                             false),
            (30, NULL, '{"email": "", "contact_phone": "0581732022"}',                     false)
          ) AS f(i, ph, meta, mail);
        IF (SELECT count(*) FROM public.users WHERE id = ANY(v_ids[15:30]) AND id <> v_ids[28]) <> 13 THEN
            v_bad := v_bad || 'مشغّلُ التسجيل لم يُنشئ الصفوفَ العامّة لحسابات المصادقة التجريبيّة'::text;
        END IF;
        v_ran := v_ran + 1;

        INSERT INTO public.users (id, name, user_type, email, contact_phone) VALUES
          (v_ids[18], 'T1732', 'buyer', 't1732-18@example.invalid', '0581732012'),
          (v_ids[27], 'T1732', 'buyer', 't1732-27@example.invalid', '0581732020');
        UPDATE public.users SET phone = NULL                                -- لا جوّالَ في الصفّ العامّ
         WHERE id IN (v_ids[16], v_ids[19], v_ids[20], v_ids[22], v_ids[26]);
        UPDATE public.users SET phone = '0581732013' WHERE id = v_ids[17];  -- غيّر جوّالَه بعد التسجيل
        UPDATE public.users SET phone = '0581732019' WHERE id = v_ids[25];  -- غيّره، ولا رقمَ تواصل
        UPDATE public.users SET user_type = 'admin' WHERE id IN (v_ids[22], v_ids[23]);

        FOR v_case IN
            SELECT * FROM (VALUES
              ('0581732010',     't1732-15@example.invalid', 'جوّالُ المصادقة مخزَّناً بلا «+»'),
              ('0581732011',     't1732-16@example.invalid', 'جوّالُ التسجيل بالصيغة الدوليّة'),
              ('0581732012',     't1732-18@example.invalid', 'جوّالُ تسجيلٍ تركه صاحبُه لا يسبق رقمَ تواصلٍ حاليّاً'),
              ('0581732013',     't1732-17@example.invalid', 'ومن غيّر جوّالَه يدخل بالجديد'),
              ('0581732014',     NULL,                       'جوّالُ تسجيلٍ لحسابين ⇒ لا حسم ولا نزولَ إلى تواصل التسجيل'),
              ('0581732015',     NULL,                       'الأدمن مستثنى من جوّال المصادقة'),
              ('0581732016',     NULL,                       'الأدمن مستثنى من تواصل التسجيل'),
              ('00966581732017', 't1732-24@example.invalid', 'رقمُ التواصل في التسجيل'),
              ('0581732018',     NULL,                       'رقمُ تسجيلٍ تركه صاحبُه ولا مالكَ له اليوم'),
              ('0581732019',     't1732-25@example.invalid', 'وصاحبُه يدخل بجوّاله الحاليّ'),
              ('0581732020',     't1732-27@example.invalid', 'رقمُ تواصلٍ حاليّ يسبق جوّالَ تسجيلٍ بلا جوّالٍ عامّ'),
              ('0581732021',     NULL,                       'البريدُ الفارغ في التسجيل ليس بريداً — جوّالُ المصادقة'),
              ('0581732022',     NULL,                       'البريدُ الفارغ في التسجيل ليس بريداً — تواصلُ التسجيل')
            ) AS c(phone, expect, label)
        LOOP
            v_ip := v_ip + 1;
            PERFORM set_config('request.headers',
                               json_build_object('x-forwarded-for', '203.0.113.' || v_ip)::text, true);
            v_got := public.find_email_by_phone(v_case.phone);
            IF v_got IS DISTINCT FROM v_case.expect THEN
                v_bad := v_bad || format('الدخول بالجوّال — %s: أعاد %s والمتوقَّع %s',
                                         v_case.label, COALESCE(v_got, 'لا شيء'), COALESCE(v_case.expect, 'لا شيء'));
            END IF;
            v_ran := v_ran + 1;
        END LOOP;
        PERFORM set_config('request.headers', '', true);
        -- ثلاثةٌ حُسمت من المصادقة (١٠ · ١١ · ١٧)، ولكلٍّ سطرٌ في السجلّ كما كان
        SELECT count(*) INTO v_log FROM public.activity_log
         WHERE action = 'phone_email_lookup' AND metadata->>'ip' LIKE '203.0.113.%';
        IF v_log <> v_log0 + 3 THEN
            v_bad := v_bad || format('الدخول بالجوّال: سُجّل %s حسماً من المصادقة والمتوقَّع 3', v_log - v_log0);
        END IF;
        v_ran := v_ran + 1;

        -- ── ج) حارسُ اسم المتجر — بهويّة صاحب الصفّ ─────────────────────────
        UPDATE public.users SET user_type = 'admin' WHERE id = v_ids[39];
        -- كلمةٌ ممنوعةٌ تجريبيّة (تُمحى مع الكتلة)؛ وإن وُجدت فهي هي
        INSERT INTO public.moderation_terms (term, match_mode) VALUES ('t1732بذيء', 'substr')
            ON CONFLICT (term) DO NOTHING;
        FOR v_case IN
            SELECT * FROM (VALUES
              (1,  1,  'متجر الاختبار الأول',      'ok',                    'تسميةٌ أولى من فراغ'),
              (2,  2,  'متجر الاختبار الثاني',     'ok',                    'تسميةٌ أولى من نصٍّ فارغ'),
              (3,  3,  'متجر الاختبار الثالث',     'ok',                    'تسميةٌ أولى من مسافات'),
              (4,  4,  'متجر الاختبار البديل',     'P0001/P0020',           'تغييرُ اسمٍ قائم'),
              (4,  4,  NULL,                       'P0001/P0020',           'محوُ اسمٍ قائم'),
              (4,  4,  '',                         'P0001/P0020',           'تفريغُ اسمٍ قائم'),
              -- قواعدُ الطابور على الاسم الأوّل (`merchant_request_store_name`)
              (33, 33, 'مَتجر  الأمانه للإختبار',   'P0001/P0034/NAME_TAKEN', 'اسمُ متجرٍ قائمٍ بعد التطبيع (تشكيل · تاء · همزة · مسافة)'),
              (33, 33, 'متجر قديم محذوف للاختبار', 'ok',                    'اسمُ متجرٍ محذوفٍ ليس محجوزاً'),
              (34, 34, 'ك',                        'P0001/P0034/BAD_NAME',   'حرفٌ واحد'),
              (34, 34, repeat('م', 61),            'P0001/P0034/BAD_NAME',   'أطولُ من ستّين'),
              (34, 34, '«…»',                      'P0001/P0034/BAD_NAME',   'لا حرفَ فيه ولا رقم'),
              (34, 34, '  ',                       'ok',                    'فراغٌ إلى فراغ ليس تسمية'),
              (35, 35, 'متجر ' || 't1732بذيء',     'P0001/P0034/BAD_WORDS',  'كلمةٌ ممنوعة'),
              (36, 36, repeat('م', 60),            'ok',                    'ستّون بالضبط'),
              (37, 37, '  متجر بمسافات للاختبار ', 'ok',                    'المسافاتُ حول الاسم لا تُحسب طولاً'),
              -- الأدمن (٣٩) يكتب لغيره بلا قواعد، وكاتبٌ غيرُ صاحب الصفّ يخرج من الحارس كما كان
              -- (وصلاحيّاتُه لسياسات الجدول: الاختبارُ بدورٍ يتجاوزها، فيقيس الحارسَ وحده)
              (38, 39, 'متجر الأمانة للاختبار',    'ok',                    'الأدمن مستثنى'),
              (40, 33, 'متجر الأمانة للاختبار',    'ok',                    'كاتبٌ غيرُ صاحب الصفّ')
            ) AS c(idx, actor, new_shop, expect, label)
        LOOP
            PERFORM set_config('request.jwt.claims',
                               json_build_object('sub', v_ids[v_case.actor], 'role', 'authenticated')::text, true);
            BEGIN
                UPDATE public.users SET shop = v_case.new_shop WHERE id = v_ids[v_case.idx];
                v_state := 'ok';
            EXCEPTION WHEN OTHERS THEN
                GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_hint = PG_EXCEPTION_HINT,
                                        v_detail = PG_EXCEPTION_DETAIL;
                v_state := v_state || '/' || COALESCE(v_hint, '')
                           || CASE WHEN v_hint = 'P0034' THEN '/' || COALESCE(v_detail, '') ELSE '' END;
            END;
            IF v_state IS DISTINCT FROM v_case.expect THEN
                v_bad := v_bad || format('اسم المتجر — %s: النتيجة %s والمتوقَّع %s', v_case.label, v_state, v_case.expect);
            END IF;
            v_ran := v_ran + 1;
        END LOOP;
        IF (SELECT shop FROM public.users WHERE id = v_ids[1]) IS DISTINCT FROM 'متجر الاختبار الأول'
           OR (SELECT shop FROM public.users WHERE id = v_ids[4]) IS DISTINCT FROM 'متجر الاختبار القائم'
           OR (SELECT shop FROM public.users WHERE id = v_ids[33]) IS DISTINCT FROM 'متجر قديم محذوف للاختبار'
           OR (SELECT shop FROM public.users WHERE id = v_ids[34]) IS DISTINCT FROM '  '
           OR (SELECT shop FROM public.users WHERE id = v_ids[35]) IS NOT NULL
           OR (SELECT shop FROM public.users WHERE id = v_ids[38]) IS DISTINCT FROM 'متجر الأمانة للاختبار'
           OR (SELECT shop FROM public.users WHERE id = v_ids[40]) IS DISTINCT FROM 'متجر الأمانة للاختبار' THEN
            v_bad := v_bad || 'اسم المتجر: المكتوبُ بعد المحاولات غيرُ المتوقَّع'::text;
        END IF;
        v_ran := v_ran + 1;

        -- والاسمُ الأوّلُ يمرّ بحارس الادّعاء السعريّ (إن كان موصولاً)
        IF v_claim THEN
            PERFORM set_config('request.jwt.claims',
                               json_build_object('sub', v_ids[13], 'role', 'authenticated')::text, true);
            BEGIN
                UPDATE public.users SET shop = 'متجر خصم ٥٠٪' WHERE id = v_ids[13];
                v_state := 'ok';
            EXCEPTION WHEN OTHERS THEN
                GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_hint = PG_EXCEPTION_HINT;
                v_state := v_state || '/' || COALESCE(v_hint, '');
            END;
            IF v_state IS DISTINCT FROM 'P0001/PRICE_CLAIM_NOT_ALLOWED' THEN
                v_bad := v_bad || format('اسم المتجر — اسمٌ أوّلُ بادّعاءٍ سعريّ: النتيجة %s', v_state);
            END IF;
            v_ran := v_ran + 1;
        END IF;
        PERFORM set_config('request.jwt.claims', '', true);

        -- ── د) الاسمُ الأوّلُ في التسجيل — مشغّلُ التسجيل يُدرج الصفَّ (النظام، بلا هويّة) ───
        -- كلُّ حسابٍ في جملةٍ مستقلّة (السابعُ يرى السادسَ اسماً قائماً). والاسمُ المرفوضُ يُفرَّغ
        -- ولا يُسقط التسجيل — والادّعاءُ السعريُّ كان يُسقطه كلَّه.
        FOR v_case IN
            SELECT * FROM (VALUES
              (41, 'متجر الأمانة للاختبار',  NULL,                  'اسمُ متجرٍ قائم'),
              (42, 'ك',                       NULL,                  'حرفٌ واحد'),
              (43, 'متجر ' || 't1732بذيء',    NULL,                  'كلمةٌ ممنوعة'),
              (44, '«…»',                     NULL,                  'لا حرفَ فيه ولا رقم'),
              (45, 'متجر خصم ٥٠٪',            NULL,                  'ادّعاءٌ سعريّ'),
              (46, 'متجر صالح للاختبار',      'متجر صالح للاختبار',  'اسمٌ صالحٌ يُحفظ كما هو'),
              (47, 'مَتجر صالح للإختبار',      NULL,                  'اسمٌ سُجّل قبله بلحظة (بعد التطبيع)'),
              (48, '   ',                     '   ',                 'الفراغُ لا يُمسّ')
            ) AS c(i, shop, expect, label)
        LOOP
            BEGIN
                INSERT INTO auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
                VALUES ('00000000-0000-0000-0000-000000000000'::uuid, v_ids[v_case.i]::uuid,
                        'authenticated', 'authenticated', format('t1732-%s@example.invalid', v_case.i),
                        jsonb_build_object('name', 'T1732', 'shop', v_case.shop), now(), now());
                SELECT u.shop INTO v_got FROM public.users u WHERE u.id = v_ids[v_case.i];
                IF NOT FOUND THEN
                    v_bad := v_bad || format('التسجيل — %s: لم يُنشأ الصفُّ العامّ', v_case.label);
                ELSIF v_got IS DISTINCT FROM v_case.expect THEN
                    v_bad := v_bad || format('التسجيل — %s: الاسمُ المحفوظ %s والمتوقَّع %s',
                                             v_case.label, COALESCE(v_got, 'لا شيء'), COALESCE(v_case.expect, 'لا شيء'));
                END IF;
            EXCEPTION
                WHEN unique_violation THEN RAISE;   -- تصادُمُ الإشعار يُعاد من الحلقة الخارجيّة
                WHEN OTHERS THEN
                    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_hint = PG_EXCEPTION_HINT;
                    v_bad := v_bad || format('التسجيل — %s: سقط التسجيلُ كلُّه (%s/%s)',
                                             v_case.label, v_state, COALESCE(v_hint, ''));
            END;
            v_ran := v_ran + 1;
        END LOOP;

        -- ── هـ) صاحبُ الحساب يُدرج صفَّه بنفسه ⇒ السببُ كما في التعديل ─────────────────
        -- (وفي الإنتاج يرفض حارسُ الامتيازات بعده كلَّ إدراجٍ من المتصفّح — فهذا السببُ أوّلُ ما يُقال؛
        --  وجلسةُ الهجرة نظامٌ عنده، فيُقاس هنا حارسُ الاسم وحده)
        -- (لكلّ حالةٍ حسابُها: إدراجٌ نجح على غير المتوقَّع لا يُصادم التاليةَ بمفتاحٍ مكرّر فيُخفي السبب)
        FOR v_case IN
            SELECT * FROM (VALUES
              (49, 'ك',                       'P0001/P0034/BAD_NAME',   'حرفٌ واحد'),
              (52, 'متجر الأمانة للاختبار',   'P0001/P0034/NAME_TAKEN', 'اسمُ متجرٍ قائم'),
              (53, 'متجر ' || 't1732بذيء',    'P0001/P0034/BAD_WORDS',  'كلمةٌ ممنوعة'),
              (54, 'متجر ذاتي للاختبار',      'ok',                     'اسمٌ صالح')
            ) AS c(i, shop, expect, label)
        LOOP
            PERFORM set_config('request.jwt.claims',
                               json_build_object('sub', v_ids[v_case.i], 'role', 'authenticated')::text, true);
            BEGIN
                INSERT INTO public.users (id, name, user_type, email, shop)
                VALUES (v_ids[v_case.i], 'T1732', 'buyer', format('t1732-%s@example.invalid', v_case.i), v_case.shop);
                v_state := 'ok';
            EXCEPTION
                WHEN unique_violation THEN RAISE;
                WHEN OTHERS THEN
                    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_hint = PG_EXCEPTION_HINT,
                                            v_detail = PG_EXCEPTION_DETAIL;
                    v_state := v_state || '/' || COALESCE(v_hint, '')
                               || CASE WHEN v_hint = 'P0034' THEN '/' || COALESCE(v_detail, '') ELSE '' END;
            END;
            IF v_state IS DISTINCT FROM v_case.expect THEN
                v_bad := v_bad || format('إدراجُ صاحب الحساب — %s: النتيجة %s والمتوقَّع %s',
                                         v_case.label, v_state, v_case.expect);
            END IF;
            v_ran := v_ran + 1;
        END LOOP;
        PERFORM set_config('request.jwt.claims', '', true);

        -- ── و) إدراجٌ فوق صفٍّ قائم (upsert) لا يمسّ اسمَه — ولو كان اسماً قديماً يخالف القواعد ──
        -- (٥٠ بلا اسم، ثمّ يأخذ اسمَ متجرٍ قائمٍ بكتابة النظام: التعديلُ من غير صاحب الصفّ لا يُحرس)
        INSERT INTO public.users (id, name, user_type, email) VALUES
          (v_ids[50], 'T1732', 'buyer', 't1732-50@example.invalid');
        UPDATE public.users SET shop = 'متجر الأمانة للاختبار' WHERE id = v_ids[50];
        FOR v_case IN
            SELECT * FROM (VALUES (NULL::int, 'النظام'), (50, 'صاحبُ الحساب')) AS c(actor, label)
        LOOP
            PERFORM set_config('request.jwt.claims',
                               CASE WHEN v_case.actor IS NULL THEN ''
                                    ELSE json_build_object('sub', v_ids[v_case.actor], 'role', 'authenticated')::text
                               END, true);
            BEGIN
                INSERT INTO public.users (id, name, user_type, email, shop)
                VALUES (v_ids[50], 'T1732 ' || v_case.label, 'buyer', 't1732-50@example.invalid',
                        'متجر الأمانة للاختبار')
                ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, shop = EXCLUDED.shop;
                SELECT u.shop, u.name INTO v_got, v_state FROM public.users u WHERE u.id = v_ids[50];
                v_state := CASE WHEN v_got IS NOT DISTINCT FROM 'متجر الأمانة للاختبار'
                                 AND v_state = 'T1732 ' || v_case.label THEN 'ok'
                                ELSE format('الاسم %s', COALESCE(v_got, 'لا شيء')) END;
            EXCEPTION
                WHEN unique_violation THEN RAISE;
                WHEN OTHERS THEN
                    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_hint = PG_EXCEPTION_HINT,
                                            v_detail = PG_EXCEPTION_DETAIL;
                    v_state := v_state || '/' || COALESCE(v_hint, '') || '/' || COALESCE(v_detail, '');
            END;
            IF v_state IS DISTINCT FROM 'ok' THEN
                v_bad := v_bad || format('إدراجٌ فوق صفٍّ قائم (%s): %s — والمتوقَّع أن يُكتب الإدراجُ ويبقى الاسم',
                                         v_case.label, v_state);
            END IF;
            v_ran := v_ran + 1;
        END LOOP;
        PERFORM set_config('request.jwt.claims', '', true);

        -- ── ز) السؤالُ المسبق في صفحة التسجيل — للزائر، بمفردات الحارس وحدِّ العنوان ──────
        PERFORM set_config('request.headers',
                           json_build_object('x-forwarded-for', '203.0.113.150')::text, true);
        FOR v_case IN
            SELECT * FROM (VALUES
              (NULL::int, 'ك',                          'BAD_NAME',    'حرفٌ واحد'),
              (NULL,      repeat('م', 61),              'BAD_NAME',    'أطولُ من ستّين'),
              (NULL,      '«…»',                        'BAD_NAME',    'لا حرفَ فيه ولا رقم'),
              (NULL,      'مَتجر  الأمانه للإختبار',     'NAME_TAKEN',  'اسمُ متجرٍ قائمٍ بعد التطبيع'),
              (NULL,      'متجر ' || 't1732بذيء',       'BAD_WORDS',   'كلمةٌ ممنوعة'),
              (NULL,      'متجر خصم ٥٠٪',               'PRICE_CLAIM', 'ادّعاءٌ سعريّ'),
              (NULL,      'متجر محذوف ثان للاختبار',    NULL,          'اسمُ متجرٍ محذوفٍ متاح'),
              (NULL,      'متجر صالح آخر للاختبار',     NULL,          'اسمٌ صالح'),
              (NULL,      '   ',                        NULL,          'الفراغ'),
              (46,        'متجر صالح للاختبار',         NULL,          'اسمُ صاحب السؤال نفسِه'),
              (33,        'متجر قديم محذوف للاختبار',   NULL,          'واسمُه وإن حمله متجرٌ محذوف'),
              (33,        'متجر الأمانة للاختبار',      'NAME_TAKEN',  'واسمُ غيره لصاحب حساب')
            ) AS c(actor, name, expect, label)
        LOOP
            PERFORM set_config('request.jwt.claims',
                               CASE WHEN v_case.actor IS NULL THEN ''
                                    ELSE json_build_object('sub', v_ids[v_case.actor], 'role', 'authenticated')::text
                               END, true);
            v_got := public.taki_check_store_name(v_case.name);
            IF v_got IS DISTINCT FROM v_case.expect THEN
                v_bad := v_bad || format('السؤالُ المسبق — %s: أعاد %s والمتوقَّع %s',
                                         v_case.label, COALESCE(v_got, 'لا شيء'), COALESCE(v_case.expect, 'لا شيء'));
            END IF;
            v_ran := v_ran + 1;
        END LOOP;
        PERFORM set_config('request.jwt.claims', '', true);
        -- وحدُّ العنوان: عشرون في الدقيقة تمرّ، والحاديةُ والعشرون تُرفض (P0011)
        PERFORM set_config('request.headers',
                           json_build_object('x-forwarded-for', '203.0.113.151')::text, true);
        v_state := 'لم يُرفض شيء';
        FOR v_k IN 1 .. 21 LOOP
            BEGIN
                PERFORM public.taki_check_store_name('متجر صالح آخر للاختبار');
            EXCEPTION WHEN OTHERS THEN
                GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_hint = PG_EXCEPTION_HINT;
                v_state := v_k || ':' || v_state || '/' || COALESCE(v_hint, '');
                EXIT;
            END;
        END LOOP;
        IF v_state IS DISTINCT FROM '21:P0001/P0011' THEN
            v_bad := v_bad || format('السؤالُ المسبق — حدُّ العنوان: %s والمتوقَّع رفضُ الحادية والعشرين (21:P0001/P0011)', v_state);
        END IF;
        v_ran := v_ran + 1;
        PERFORM set_config('request.headers', '', true);

        RAISE EXCEPTION USING ERRCODE = 'T1732', MESSAGE = 'v17.32: محوُ كتاباتِ الاختبار';
    EXCEPTION
        WHEN SQLSTATE 'T1732' THEN
            EXIT;   -- مُحيت كلُّ كتابةٍ في الكتلة، والنتائجُ باقيةٌ في المتغيّرات
        WHEN unique_violation THEN
            GET STACKED DIAGNOSTICS v_con = CONSTRAINT_NAME;
            IF v_con IS DISTINCT FROM 'notifications_pkey' OR v_try >= 3 THEN
                RAISE;
            END IF;
            RAISE NOTICE '↻ تصادُمُ معرّفِ إشعارٍ عشوائيّ في الاختبار (notifications_pkey) — يُعاد (المحاولة %)', v_try + 1;
    END;
    END LOOP;

    SELECT count(*) INTO v_left FROM public.users WHERE id = ANY(v_ids);
    SELECT v_left + count(*) INTO v_left FROM auth.users WHERE id::text = ANY(v_ids);
    IF v_left <> 0 THEN
        v_bad := v_bad || format('بقي %s صفّاً تجريبيّاً بعد المحو', v_left);
    END IF;

    -- 🪤 اختبارٌ يستطيع أن يجري صفرَ حالةٍ بصمت ليس اختباراً: العددُ يُشترط
    --    (ويُحسب في متغيّر: `CASE` داخل شرط `IF` يقطعه أوّلُ `THEN` فيه).
    v_want := CASE WHEN v_claim THEN 74 ELSE 73 END;
    IF v_ran <> v_want THEN
        v_bad := v_bad || format('جرت %s حالةً والمتوقَّع %s', v_ran, v_want);
    END IF;
    IF array_length(v_bad, 1) > 0 THEN
        RAISE EXCEPTION E'🔴 v17.32: الاختبارُ الذاتيّ فشل — لم يتغيّر شيء:\n❌ %', array_to_string(v_bad, E'\n❌ ');
    END IF;
    RAISE NOTICE '✅ الاختبارُ الذاتيّ: % حالةً — طبقاتُ الدخول بالجوّال الأربع (ومنها المصادقةُ على حساباتٍ تجريبيّة) ودلوُ الرقم الواحد · حارسُ الاسم وقواعدُ الطابور على الاسم الأوّل في التعديل والتسجيل والإدراج والسؤالِ المسبق% · صفرُ بقايا',
        v_ran, CASE WHEN v_claim THEN ' وحارسُ الادّعاء عليه' ELSE '' END;
END
$t$;

-- ⑥ تحقّقٌ يرفع استثناءً (جدولُ ✅/❌ وحده لا يُفشل psql)
DO $verify$
DECLARE
    v_body  text;
    v_owner oid := (SELECT proowner FROM pg_proc WHERE oid = 'public.taki_guard_store_rename()'::regprocedure);
BEGIN
    -- البصمةُ بعد الاستبدال: المثبَّتُ هو المبصومُ في هذه الهجرة حرفاً بحرف
    IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.taki_guard_store_rename()'::regprocedure)
           IS DISTINCT FROM '08124f5d7a0c14c77f53b6e7648212b8'
       OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.find_email_by_phone(text)'::regprocedure)
           IS DISTINCT FROM 'abd4ce3233709716f3d0efdbb63e8dda'
       OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.taki_store_name_problem(text,text)'::regprocedure)
           IS DISTINCT FROM '8c27d045b86079729fa5cd8724c0f7b6'
       OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.taki_assert_store_name(text,text)'::regprocedure)
           IS DISTINCT FROM 'e45f76067cf808ee961878e7350d3624'
       OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.taki_guard_store_name_insert()'::regprocedure)
           IS DISTINCT FROM '12d5a202c6ec3a47acfb9ab51b305e85'
       OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.taki_check_store_name(text)'::regprocedure)
           IS DISTINCT FROM 'f06023cfa238846814c6146b49108b1b' THEN
        RAISE EXCEPTION '🔴 v17.32: جسمٌ مثبَّتٌ غيرُ المبصوم في هذه الهجرة — عُدّل الملفُّ بلا تحديث بصمته';
    END IF;

    -- تُجرَّد التعليقاتُ قبل الفحص: حارسٌ يمسك تعليقَه ليس حارساً
    SELECT regexp_replace(p.prosrc, '--[^\n]*', '', 'g') INTO v_body FROM pg_proc p
     WHERE p.oid = 'public.taki_guard_store_rename()'::regprocedure;
    IF position($q$NULLIF(btrim(COALESCE(OLD.shop, '')), '') IS NOT NULL$q$ IN v_body) = 0
       OR position($q$HINT = 'P0020'$q$ IN v_body) = 0
       OR position('auth.uid()::text IS DISTINCT FROM NEW.id' IN v_body) = 0 THEN
        RAISE EXCEPTION '🔴 v17.32: حارسُ الاسم الحيّ ليس جسمَ هذه الهجرة';
    END IF;
    -- وقواعدُ الطابور على الاسم الأوّل من مصدرها الواحد، بعد رفض التغيير لا قبله
    IF position('public.taki_assert_store_name(NEW.shop, NEW.id)' IN v_body) = 0
       OR position('public.taki_assert_store_name(NEW.shop, NEW.id)' IN v_body)
          < position($q$HINT = 'P0020'$q$ IN v_body) THEN
        RAISE EXCEPTION '🔴 v17.32: حارسُ الاسم لا يُنادي قواعدَ الطابور بعد رفض التغيير';
    END IF;
    SELECT regexp_replace(p.prosrc, '--[^\n]*', '', 'g') INTO v_body FROM pg_proc p
     WHERE p.oid = 'public.taki_store_name_problem(text,text)'::regprocedure;
    IF position('public.taki_match_terms(v_name)' IN v_body) = 0
       OR position('u.deleted_at IS NULL' IN v_body) = 0
       OR position('public.taki_norm(v_name) IS NULL' IN v_body) = 0
       OR position('u.id IS DISTINCT FROM p_self' IN v_body) = 0
       OR position('public.taki_norm(u.shop) = public.taki_norm(v_name)' IN v_body) = 0 THEN
        RAISE EXCEPTION '🔴 v17.32: سقطت من قواعد الاسم إحدى قواعد الطابور (أو صار الزائرُ يرى كلَّ اسمٍ متاحاً)';
    END IF;
    SELECT regexp_replace(p.prosrc, '--[^\n]*', '', 'g') INTO v_body FROM pg_proc p
     WHERE p.oid = 'public.taki_assert_store_name(text,text)'::regprocedure;
    IF position($q$HINT = 'P0034'$q$ IN v_body) = 0 OR position('DETAIL = v_why' IN v_body) = 0 THEN
        RAISE EXCEPTION '🔴 v17.32: رفضُ الاسم لم يعد بـP0034 وسببه';
    END IF;
    -- ومشغّلُ الإدراج: لا يمسّ صفّاً قائماً · صاحبُ الحساب يُرفض بالسبب · النظامُ يُفرَّغ اسمُه ولا يسقط
    SELECT regexp_replace(p.prosrc, '--[^\n]*', '', 'g') INTO v_body FROM pg_proc p
     WHERE p.oid = 'public.taki_guard_store_name_insert()'::regprocedure;
    IF position('EXISTS (SELECT 1 FROM public.users u WHERE u.id = NEW.id)' IN v_body) = 0
       OR position('public.taki_assert_store_name(NEW.shop, NEW.id)' IN v_body) = 0
       OR position('public.taki_has_price_claim(NEW.shop)' IN v_body) = 0
       OR position('NEW.shop := NULL' IN v_body) = 0 THEN
        RAISE EXCEPTION '🔴 v17.32: مشغّلُ إدراج الاسم ليس جسمَ هذه الهجرة';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger
                    WHERE tgrelid = 'public.users'::regclass AND NOT tgisinternal
                      AND tgname = 'tr_ac_guard_store_name_insert'
                      AND tgfoid = 'public.taki_guard_store_name_insert()'::regprocedure
                      AND tgtype = 7            -- ROW · BEFORE · INSERT
                      AND tgenabled = 'O' AND tgqual IS NULL) THEN
        RAISE EXCEPTION '🔴 v17.32: مشغّلُ إدراج الاسم ليس موصولاً بجدول users (قبل الإدراج، لكلّ صفّ، مفعَّلاً، بلا شرط)';
    END IF;
    IF to_regclass('public.users_shop_norm_idx') IS NULL
       OR replace(pg_get_indexdef(to_regclass('public.users_shop_norm_idx')), 'public.', '')
          IS DISTINCT FROM 'CREATE INDEX users_shop_norm_idx ON users USING btree (taki_norm(shop)) WHERE ((deleted_at IS NULL) AND (shop IS NOT NULL))' THEN
        RAISE EXCEPTION '🔴 v17.32: فهرسُ الاسم المطبَّع غائبٌ أو بغير تعريف هذه الهجرة';
    END IF;
    -- والسؤالُ المسبق للزائر وحده من الأربع، والمالكُ مالكُ الحارس، والمستدعي (DEFINER) حيث يلزم
    IF NOT has_function_privilege('anon', 'public.taki_check_store_name(text)', 'EXECUTE')
       OR NOT has_function_privilege('authenticated', 'public.taki_check_store_name(text)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.taki_store_name_problem(text,text)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.taki_store_name_problem(text,text)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.taki_assert_store_name(text,text)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.taki_assert_store_name(text,text)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.taki_guard_store_name_insert()', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.taki_guard_store_name_insert()', 'EXECUTE') THEN
        RAISE EXCEPTION '🔴 v17.32: منحُ دوالّ الاسم غيرُ المقصود (السؤالُ المسبق وحده للزائر والموثَّق)';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
                WHERE p.oid IN ('public.taki_store_name_problem(text,text)'::regprocedure,
                                'public.taki_assert_store_name(text,text)'::regprocedure,
                                'public.taki_guard_store_name_insert()'::regprocedure,
                                'public.taki_check_store_name(text)'::regprocedure)
                  AND a.grantee = 0) THEN
        RAISE EXCEPTION '🔴 v17.32: إحدى دوالّ الاسم ممنوحةٌ للعموم (PUBLIC)';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_proc p
                WHERE p.oid IN ('public.taki_store_name_problem(text,text)'::regprocedure,
                                'public.taki_assert_store_name(text,text)'::regprocedure,
                                'public.taki_guard_store_name_insert()'::regprocedure,
                                'public.taki_check_store_name(text)'::regprocedure)
                  AND p.proowner <> v_owner)
       OR NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.taki_guard_store_name_insert()'::regprocedure)
       OR NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.taki_check_store_name(text)'::regprocedure) THEN
        RAISE EXCEPTION '🔴 v17.32: دوالُّ الاسم ليست لمالك الحارس، أو فقد المشغّلُ أو السؤالُ المسبق صلاحيةَ المالك';
    END IF;

    SELECT regexp_replace(p.prosrc, '--[^\n]*', '', 'g') INTO v_body FROM pg_proc p
     WHERE p.oid = 'public.find_email_by_phone(text)'::regprocedure;
    IF v_body ~* 'LIMIT\s+1' OR v_body ~* 'OR\s+contact_phone' THEN
        RAISE EXCEPTION '🔴 v17.32: الدخولُ بالجوّال ما زال يحسم بـLIMIT 1 أو يخلط رقمَ التواصل بجوّال الحساب';
    END IF;
    IF position($q$'fep1m:'$q$ IN v_body) = 0 OR position($q$'fep1h:'$q$ IN v_body) = 0
       OR position($q$'fepph:' || ltrim(digits_only, '0')$q$ IN v_body) = 0
       OR position('phone_email_lookup' IN v_body) = 0 THEN
        RAISE EXCEPTION '🔴 v17.32: سقط من الدخول بالجوّال حدُّ معدّلٍ أو التسجيلُ في السجلّ';
    END IF;
    -- استثناءُ الأدمن في الطبقات الأربع: العامّتان بـ`IS DISTINCT FROM` والمصادقتان بـ`NOT EXISTS`
    IF length(v_body) - length(replace(v_body, $q$IS DISTINCT FROM 'admin'$q$, ''))
           <> 2 * length($q$IS DISTINCT FROM 'admin'$q$)
       OR length(v_body) - length(replace(v_body, $q$pu.user_type = 'admin'$q$, ''))
           <> 2 * length($q$pu.user_type = 'admin'$q$) THEN
        RAISE EXCEPTION '🔴 v17.32: استثناءُ الأدمن ليس في طبقات الدخول بالجوّال الأربع كلّها';
    END IF;
    -- وطبقتا المصادقة لا تأخذان رقماً يخالفه الصفُّ العامّ، وتأتيان بعد الجدول العامّ كلِّه
    IF position('pu.phone NOT IN' IN v_body) = 0
       OR position($q$COALESCE(NULLIF(pu.contact_phone, ''), NULLIF(pu.phone, ''))$q$ IN v_body) = 0 THEN
        RAISE EXCEPTION '🔴 v17.32: سقط من إحدى طبقتي المصادقة ما يُبطل بياناتِ تسجيلٍ يخالفها الصفُّ العامّ';
    END IF;
    IF position('u.contact_phone IN' IN v_body) = 0
       OR position('u.contact_phone IN' IN v_body) > position('FROM auth.users' IN v_body) THEN
        RAISE EXCEPTION '🔴 v17.32: بياناتُ المصادقة تُسأل قبل رقم التواصل العامّ';
    END IF;

    -- الأمانُ كما كان: DEFINER، والمنحُ والمالكُ كما كانا قبل الاستبدال حرفاً
    IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.find_email_by_phone(text)'::regprocedure)
       OR NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.taki_guard_store_rename()'::regprocedure) THEN
        RAISE EXCEPTION '🔴 v17.32: إحدى الدالّتين لم تعد SECURITY DEFINER';
    END IF;
    IF (SELECT count(*) FROM _v1732_acl) <> 2
       OR EXISTS (SELECT 1 FROM _v1732_acl a JOIN pg_proc p ON p.oid = a.oid
                   WHERE p.proacl::text IS DISTINCT FROM a.acl OR p.proowner <> a.proowner) THEN
        RAISE EXCEPTION '🔴 v17.32: تغيّر منحُ إحدى الدالّتين أو مالكُها بالاستبدال';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger
                    WHERE tgrelid = 'public.users'::regclass AND NOT tgisinternal
                      AND tgname = 'tr_ab_guard_store_rename'
                      AND tgfoid = 'public.taki_guard_store_rename()'::regprocedure) THEN
        RAISE EXCEPTION '🔴 v17.32: حارسُ الاسم انفصل عن جدول users';
    END IF;
    RAISE NOTICE '✅ الأجسامُ الستّةُ المثبَّتة هي المبصومة · قواعدُ الاسم من مصدرٍ واحدٍ في التعديل والإدراج والسؤالِ المسبق · المشغّلُ والفهرسُ موصولان · الحدودُ (ودلوُ الرقم الواحد) والتسجيلُ واستثناءُ الأدمن في الطبقات الأربع · المصادقةُ بعد الجدول العامّ ولا تخالفه · المنحُ والمالكُ كما كانا';
END
$verify$;

-- PostgREST يقرأ السؤالَ المسبق الجديد دون انتظار (يصل الإشعارُ عند COMMIT)
NOTIFY pgrst, 'reload schema';

COMMIT;

-- ⑦ النتيجة — أوّلُ سطرٍ اسمُ الخادم. والأرقامُ عدّاتٌ بلا هويّة.
--    🪤 «من يفقد الدخولَ بالجوّال» يُحسب بمحاكاة الجسمين القديم والجديد على كلّ رقمٍ مخزَّن،
--       لا بنداء الدالّة (تكتب في السجلّ وتستهلك حدودَ المعدّل). والرقمُ بمفتاحه القانونيّ
--       (‎0 ثمّ الأرقام) كما تطبّعه الدالّة؛ ورقمٌ مخزَّنٌ بصيغةٍ لا تُطبَّع لا يطابقه شيء.
--    🪤 والقديمُ يأخذ أوّلَ صفٍّ يجده ولو كان بلا بريد، فـ«كان يُدخل» حدٌّ أعلى لا عدٌّ تامّ.
WITH v AS (
    -- (الطبقة، البريد، الرقمُ المخزَّن، ورقمُ الصفّ العامّ الذي يُبطل بياناتِ التسجيل إن خالفها)
    SELECT 1 AS layer, NULLIF(u.email, '') AS email, u.phone AS s, NULL::text AS ref
      FROM public.users u WHERE u.user_type IS DISTINCT FROM 'admin'
    UNION ALL
    SELECT 2, NULLIF(u.email, ''), u.contact_phone, NULL
      FROM public.users u WHERE u.user_type IS DISTINCT FROM 'admin'
    UNION ALL
    SELECT 3, NULLIF(COALESCE(a.email, a.raw_user_meta_data->>'email'), ''), x.s, NULLIF(p.phone, '')
      FROM auth.users a
      LEFT JOIN public.users p ON p.id = a.id::text
      CROSS JOIN LATERAL (VALUES (a.phone::text), (a.raw_user_meta_data->>'phone')) AS x(s)
     WHERE p.user_type IS DISTINCT FROM 'admin'
    UNION ALL
    SELECT 4, NULLIF(COALESCE(a.email, a.raw_user_meta_data->>'email'), ''), a.raw_user_meta_data->>'contact_phone',
           COALESCE(NULLIF(p.contact_phone, ''), NULLIF(p.phone, ''))
      FROM auth.users a
      LEFT JOIN public.users p ON p.id = a.id::text
     WHERE p.user_type IS DISTINCT FROM 'admin'
), k AS (
    SELECT layer, email, ref IS NOT NULL AND ref_key IS DISTINCT FROM key AS stale, key
      FROM (SELECT layer, email, ref,
                   CASE WHEN s ~ '^0[0-9]{8,}$'       THEN s
                        WHEN s ~ '^\+966[0-9]{8,}$'   THEN '0' || substring(s FROM 5)
                        WHEN s ~ '^966[0-9]{8,}$'     THEN '0' || substring(s FROM 4)
                        WHEN s ~ '^[1-9][0-9]{7,}$'   THEN '0' || s
                   END AS key,
                   CASE WHEN ref ~ '^0[0-9]{8,}$'     THEN ref
                        WHEN ref ~ '^\+966[0-9]{8,}$' THEN '0' || substring(ref FROM 5)
                        WHEN ref ~ '^966[0-9]{8,}$'   THEN '0' || substring(ref FROM 4)
                        WHEN ref ~ '^[1-9][0-9]{7,}$' THEN '0' || ref
                   END AS ref_key
              FROM v) z
     WHERE key IS NOT NULL AND email IS NOT NULL
), per AS (
    SELECT key,
           count(DISTINCT email) FILTER (WHERE layer = 1)                 AS n1,
           count(DISTINCT email) FILTER (WHERE layer = 2)                 AS n2,
           count(DISTINCT email) FILTER (WHERE layer = 3 AND NOT stale)   AS n3,
           count(DISTINCT email) FILTER (WHERE layer = 4 AND NOT stale)   AS n4,
           -- القديم: الجدولُ العامُّ (جوّالاً أو تواصلاً) بـ`LIMIT 1`، فإن خلا فالمصادقةُ كلُّها
           count(DISTINCT email) FILTER (WHERE layer IN (1, 2))           AS old_pub,
           count(DISTINCT email) FILTER (WHERE layer IN (3, 4))           AS old_auth
      FROM k
     GROUP BY key
), sim AS (
    SELECT key,
           CASE WHEN n1 > 0 THEN n1 = 1
                WHEN n2 > 0 THEN n2 = 1
                WHEN n3 > 0 THEN n3 = 1
                ELSE n4 = 1 END                                         AS new_ok,
           CASE WHEN old_pub > 0 THEN old_pub ELSE old_auth END          AS old_n
      FROM per
)
SELECT 'الخادم' AS "البند",
       COALESCE(host(inet_server_addr()), 'محلّي/مقبس') || ' · ' || current_database()
       || ' · PostgreSQL ' || current_setting('server_version') AS "الحالة"
UNION ALL
SELECT 'ليس مختبرَ طوكيو',
       CASE WHEN obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382'
            THEN '❌' ELSE '✅' END
UNION ALL
SELECT 'الاسمُ الأوّلُ للمتجر لا يُعامَل تغييراً، ويمرّ بقواعد الطابور (الطول · الكلمات · اسمٌ قائم)',
       CASE WHEN position('NULLIF(btrim(COALESCE(OLD.shop' IN
                 (SELECT regexp_replace(prosrc, '--[^\n]*', '', 'g') FROM pg_proc
                   WHERE oid = 'public.taki_guard_store_rename()'::regprocedure)) > 0
              AND position('public.taki_assert_store_name(NEW.shop, NEW.id)' IN
                 (SELECT regexp_replace(prosrc, '--[^\n]*', '', 'g') FROM pg_proc
                   WHERE oid = 'public.taki_guard_store_rename()'::regprocedure)) > 0
            THEN '✅' ELSE '❌' END
UNION ALL
SELECT 'والاسمُ في التسجيل يمرّ بالقواعد نفسِها ولا يُسقط تسجيلاً (يُسأل عنه في إكمال البيانات)',
       CASE WHEN EXISTS (SELECT 1 FROM pg_trigger
                          WHERE tgrelid = 'public.users'::regclass AND tgname = 'tr_ac_guard_store_name_insert'
                            AND tgenabled = 'O')
            THEN '✅' ELSE '❌' END
UNION ALL
SELECT 'وصفحةُ التسجيل تسأل عن الاسم قبل الإرسال (للزائر، بحدّ العنوان)',
       CASE WHEN has_function_privilege('anon', 'public.taki_check_store_name(text)', 'EXECUTE')
            THEN '✅' ELSE '❌' END
UNION ALL
SELECT 'متاجرُ قائمةٌ يخالف اسمُها القواعد (تُركت كما هي — للعلم)',
       (SELECT count(*)::text FROM public.users u
         WHERE u.deleted_at IS NULL AND NULLIF(btrim(COALESCE(u.shop, '')), '') IS NOT NULL
           AND public.taki_store_name_problem(u.shop, u.id) IS NOT NULL)
UNION ALL
-- 🪤 يُجرَّد التعليقُ أوّلاً: الجسمُ الجديد يقتبس النمطَ القديم في تعليقه (قِيس: ❌ كاذب)
SELECT 'الدخولُ بالجوّال: رقمُ الحساب قبل التواصل، والحاليُّ قبل لقطة التسجيل',
       CASE WHEN (SELECT regexp_replace(prosrc, '--[^\n]*', '', 'g') FROM pg_proc
                   WHERE oid = 'public.find_email_by_phone(text)'::regprocedure) !~* 'OR\s+contact_phone|LIMIT\s+1'
            THEN '✅' ELSE '❌' END
UNION ALL
SELECT 'ودلوُ الرقم واحدٌ لكلّ صيغه (بلا أصفارٍ بادئة)',
       CASE WHEN position($q$'fepph:' || ltrim(digits_only, '0')$q$ IN
                 (SELECT regexp_replace(prosrc, '--[^\n]*', '', 'g') FROM pg_proc
                   WHERE oid = 'public.find_email_by_phone(text)'::regprocedure)) > 0
            THEN '✅' ELSE '❌' END
UNION ALL
SELECT 'الزائرُ لا يستخرج بريداً من جوّال (منحُ v15.87)',
       CASE WHEN has_function_privilege('anon', 'public.find_email_by_phone(text)', 'EXECUTE')
              OR has_function_privilege('authenticated', 'public.find_email_by_phone(text)', 'EXECUTE')
            THEN '❌ ما زالت قابلةً للنداء — v15.87 لم تُطبَّق' ELSE '✅' END
UNION ALL
SELECT 'أرقامٌ لم يعد الدخولُ بها (تطابق حسابين فيدخل أصحابُها بالبريد، أو رقمٌ قديمٌ غيّره صاحبُه)',
       (SELECT count(*)::text FROM sim WHERE old_n >= 1 AND NOT new_ok)
UNION ALL
SELECT 'أرقامٌ كان صاحبُها يُختار صدفةً وصارت تُحسم بالترتيب',
       (SELECT count(*)::text FROM sim WHERE old_n > 1 AND new_ok)
UNION ALL
SELECT 'تجّارٌ بلا اسم متجر',
       (SELECT count(*)::text FROM public.users
         WHERE user_type = 'seller' AND NULLIF(btrim(COALESCE(shop, '')), '') IS NULL);
