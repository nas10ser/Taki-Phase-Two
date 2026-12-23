\set ON_ERROR_STOP on
-- ════════════════════════════════════════════════════════════════════════════════════════
-- v17.33 — حسابُ الإدارة ليس متجراً عامّاً · والبريدُ المصطنع على نطاقٍ لا يستقبل بريداً
-- ════════════════════════════════════════════════════════════════════════════════════════
-- أمرُ ناصر (٢٢ ديسمبر ٢٠٢٦): «إخفاءُ الأدمن، ودخولُه بالبريد وحده، وحذفُ عروض متجره»،
-- ومعه التحقّقُ من خطرٍ أشار إليه المراجع: «رمزُ استعادة كلمة المرور لبعض الحسابات قد يُرسل
-- إلى نطاقٍ غير نطاقنا».
--
-- ① الدليلُ العامّ (`sellers_public`) كان يعرض كلَّ حسابٍ ليس مشترياً — ومنه حسابُ الإدارة
--    بوصفه متجراً. صار يعرض حساباتِ التجّار وحدها. الأعمدةُ كما هي (العملاءُ المنشورون —
--    الموقعُ وتطبيقُ v17.23 — يطلبونها بأسمائها)، والمشغّلُ والمنحُ والخاصّيةُ كما هي.
--    🪤 التعريفُ الحيّ يُقارَن بالمتوقَّع قبل الاستبدال، والمقارنةُ على نصٍّ يُخرجه الخادمُ نفسُه
--       للطرفين (`pg_get_viewdef`) — فلا تتأثّر باختلاف نسخة PostgreSQL. تعريفٌ ثالثٌ ⇒ رفضٌ
--       بلا تغيير.
--
-- ② عروضُ حسابات الإدارة تُحذف كما يحذفها الموقعُ نفسُه (`dealRepository.remove`): حذفٌ ناعمٌ
--    (`status = 'deleted'`) فلا تظهر في أيّ قائمة، ثمّ حذفٌ نهائيٌّ لما لا طلبَ عليه. وما عليه
--    طلباتٌ يبقى محذوفاً ناعماً: الطلبُ وفاتورتُه يشيران إليه (`bookings.deal_id` لا يقبل الفراغ).
--    والعرضُ الذي يخالف قاعدةَ v17.25 (تكرارٌ يوميّ مع غير «بالأيام»/«بالتاريخ») يُطفأ تكرارُه
--    — وهو ما أوقف هجرةَ v17.25 في ١٧ ديسمبر، فتُشغَّل بعد هذه.
--
-- ③ ولا يعود حسابُ إدارةٍ متجراً منشوراً بعدها — مشغّلان يحرسان القاعدةَ من جهتيها:
--      · `tr_a9_guard_admin_not_merchant` على العروض: لا يُنشر عرضٌ صاحبُه حسابُ إدارة.
--      · `tr_guard_admin_has_no_live_deals` على الحسابات: لا يُحوَّل إلى الإدارة حسابٌ له
--        عروضٌ منشورة.
--    وكلاهما إضافةٌ مستقلّة لا تُعيد بناءَ دالّةٍ قائمة. و`taki_publish_block` (سؤالُ البوتين
--    «هل أنشر؟») تقول للإدارة `not_merchant` — وهي وحدها تُعاد بناءً، ببصمة جسمها الحيّ:
--    الأصليُّ أو الجديدُ يُقبلان، وجسمٌ ثالثٌ يُترك كما هو ويُقال في جدول النتيجة (المشغّلُ
--    يحرس في كلّ حال).
--
-- ④ دخولُ الإدارة بالبريد وحده: الجوّالُ مرفوضٌ لها في `find_email_by_phone` منذ v12.39 (قِيس
--    في نصّ الدالّة — أربعُ طبقاتٍ كلُّها تستثني الإدارة). ودخولُ تيليجرام تمنعه دالّةُ الحافة
--    `telegram-auth` (تُنشر مع هذه الهجرة في الأمر نفسِه).
--
-- ⑤ ما بقي من متجر الإدارة في جداولَ يقرؤها الزائرُ مباشرةً يُزال: رعايتُه (`sponsors`) ·
--    رعاياتُ عروضه (`sponsorships`) · تثبيتُه (`pinned_stores`) · وفروعُه (`store_branches` —
--    تحمل عنواناً ورقمَ تواصلٍ وموقعاً، وسياسةُ قراءتها مفتوحة، و`taki_store_page` تُعيدها لأيّ
--    سائل).
--    ورعاياتُ العروض ما اتّصل منها بحساب إدارة: صاحبُها (`merchant_id`) أو عرضُها (`deal_id`). وتُلتقط
--    قبل حذف العروض: مفتاحُها إلى العرض `ON DELETE CASCADE`، فالحذفُ النهائيُّ يمحوها معه — وما مُحي
--    هكذا قبل أن يُنسخ لا نسخةَ له.
--    والبانراتُ (`banners`) لا يُطفأ منها شيء — أمرُ ناصر (٢٣ ديسمبر ٢٠٢٦): «لا تخفي البنر الذي يضعه
--    الادمن». فكلُّ بانرٍ يبقى كما وضعته الإدارة: ظهورُه وصورتُه ومدّتُه وترتيبُه ورابطُه. والذي يُفرَّغ
--    وجهتُه وحدها حين كانت تقود إلى متجر الإدارة أو إلى عرضٍ من عروضه: صفُّ البانر يقرؤه كلُّ زائر
--    (والبوتان عبر `bot_active_banners`) فكان سينشر معرّفَ حساب الإدارة، والنقرةُ كانت ستقود إلى
--    صفحةِ متجرٍ أو عرضٍ لم يعد موجوداً. فالبانرُ بعدها صورةٌ منشورةٌ بلا وجهة (أو برابطه `target_url`
--    إن كان له رابط) تُعاد وجهتُه من لوحة المدير. وما كان يشير إليه محفوظٌ في نسخة الاسترجاع — ولذلك
--    تُلتقط قبل حذف العروض: الحذفُ النهائيُّ يُفرغ `deal_id` (المفتاحُ الأجنبيّ `ON DELETE SET NULL`)
--    فيضيع أثرُ ما كان يشير إليه.
--    وأرقامُ الجوّال تُمحى من حساب الأدمن الأعلى ومتجره: `users.phone` و`users.contact_phone`
--    و`store_profiles.phone` (والأخيرُ يقرؤه أيُّ مستخدمٍ مسجَّل، و`bot_store_contact` و
--    `bot_booking_contact` تُعيدان أوّلَ الثلاثة حضوراً — فكان رقمُ دخول الحساب يصل مشتريَ
--    البوت) ومرآتُها في بيانات المصادقة. والرقمُ بعدها حرٌّ: `account_exists` كانت تقول
--    «مسجَّلٌ مسبقاً» لمن يفتح به حسابَ تاجر.
--    🪤 وسياساتُ القراءة لا تُمسّ: تطبيقُ v17.23 والموقعُ يقرآن `sponsors` مباشرةً، فرعاةُ
--       التجّار يبقون كما هم (يُقاس في جدول النتيجة: قبل وبعد).
--    🪤 ومحوُ الأرقام لحسابات الأدمن الأعلى (`is_super_admin`) وحدها. وحسابُ إدارةٍ فرعيٌّ له
--       متجرٌ قائم (عروضٌ غيرُ محذوفة · فروع · رعاية · تثبيت) ⇒ ترفض الهجرةُ قبل أيّ تغيير
--       وتقول العدد — حذفُ متجر موظّفٍ قرارٌ لا يُتّخذ ضمناً. (وحسابٌ فرعيٌّ بلا متجرٍ قائم
--       يمرّ: عروضُه المحذوفةُ أصلاً تُنظَّف كغيرها، وما يقود إليه من بانرٍ تُفرَّغ وجهتُه.)
--
-- ⑤ب نسخةُ الاسترجاع: كلُّ ما يُمحى أو يُحذف في ⑤ يُحفظ قبلها في `public.taki_restore_copies`
--    (صفٌّ لكلّ رقمٍ ولكلّ صفٍّ محذوف، `payload` نصُّه كاملاً). جدولٌ خاصّ: حمايةُ الصفوف
--    مفعَّلةٌ بلا سياسة، وكلُّ المنح مسحوبةٌ من الزائر والمسجَّل ودور الخدمة — يقرؤه مالكُ
--    القاعدة وحده. ويُمحى ما يخصّ الحسابَ لحظةَ تجهيله (`tr_zz_drop_restore_copies_on_anon`،
--    على نمط `tr_zz_purge_user_blocks_on_anon`): نسخةُ استرجاعٍ لا تعيش بعد صاحبها.
--    والعروضُ لا تُنسخ: حذفُها أمرٌ صريح، والموقعُ نفسُه يحذفها بلا نسخة.
--
-- ⑥ البريدُ المصطنع: حسابُ تيليجرام يُنشأ ببريدٍ `tg<المعرّف>@telegram.taki.app`، والحساباتُ
--    الأقدم بالجوّال `<الجوّال>@taki.app` — ونطاقُ `taki.app` ليس لنا. فكلُّ رسالةٍ يُرسلها
--    GoTrue إلى العنوان (رابطُ استعادة كلمة المرور · رابطُ الدخول · تأكيدُ تغيير البريد) تذهب
--    إلى مَن يملك ذلك النطاق، ومن يعرف معرّفَ تيليجرام (أو رقمَ جوّالٍ) يطلبها بنفسه.
--    ⇒ العناوينُ القائمة تُنقل إلى `…taki.invalid` (`.invalid` محجوزٌ في RFC 2606 فلا يستقبل
--      بريداً أبداً): في `auth.users` و`auth.identities` والصفِّ العامّ معاً، وكلُّ رمزٍ معلَّقٍ
--      لتلك الحسابات يُبطَل (رابطٌ أُرسل قبل اليوم لا يفتح شيئاً بعده)، وما ينتظر في طابور
--      البريد إلى ذلك النطاق يُحذف. وكلماتُ السرّ والجلساتُ لا تُمسّ: الدخولُ يبقى كما هو.
--    ⇒ و`taki_queue_email` لا تُدرج رسالةً إلى `.invalid` (ببصمة الجسم كما في ③).
--
-- 🪤 `\set ON_ERROR_STOP on` أوّلُ سطر: بدونه يطبع psql خطأَ الحارس ثمّ يُكمل ويُثبّت.
-- 🪤 كلُّ تحقّقٍ هنا `DO` يرفع استثناءً؛ وجدولُ ✅/❌ في آخره للقراءة (صفٌّ ❌ لا يُفشل psql).
-- ════════════════════════════════════════════════════════════════════════════════════════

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
    v_cols text;
    v_n    int;
BEGIN
    IF to_regclass('public.users') IS NULL OR to_regclass('public.deals') IS NULL
       OR to_regclass('public.sellers_public') IS NULL OR to_regclass('public.sponsors') IS NULL
       OR to_regclass('public.email_outbox') IS NULL OR to_regclass('public.bookings') IS NULL
       OR to_regclass('public.store_branches') IS NULL OR to_regclass('public.banners') IS NULL
       OR to_regclass('auth.users') IS NULL OR to_regclass('auth.identities') IS NULL THEN
        RAISE EXCEPTION '🔴 v17.33: جدولٌ لازمٌ غيرُ موجود (users · deals · bookings · sellers_public · sponsors · store_branches · banners · email_outbox · auth.users · auth.identities). لم يتغيّر شيء.';
    END IF;
    IF to_regprocedure('public.taki_is_system_caller()') IS NULL THEN
        RAISE EXCEPTION '🔴 v17.33: taki_is_system_caller غيرُ موجودة (v14.96 لم تُطبَّق). لم يتغيّر شيء.';
    END IF;

    SELECT string_agg(attname::text, ',' ORDER BY attnum) INTO v_cols
      FROM pg_attribute
     WHERE attrelid = 'public.sellers_public'::regclass AND attnum > 0 AND NOT attisdropped;
    IF v_cols IS DISTINCT FROM
       'id,name,shop,avatar_url,bio,contact_phone,user_type,lat,lng,google_maps_link,working_hours,preferred_lang,created_at' THEN
        RAISE EXCEPTION '🔴 v17.33: أعمدةُ sellers_public ليست ما بُنيت عليه الهجرة: %. لم يتغيّر شيء.', v_cols;
    END IF;

    SELECT count(*) INTO v_n FROM public.users WHERE user_type = 'admin';
    IF v_n = 0 THEN
        RAISE EXCEPTION '🔴 v17.33: لا حسابَ إدارةٍ في هذه القاعدة — ليست قاعدةَ الإنتاج. لم يتغيّر شيء.';
    END IF;
    IF to_regclass('public.store_profiles') IS NULL
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'is_super_admin')
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'is_anonymized') THEN
        RAISE EXCEPTION '🔴 v17.33: store_profiles أو users.is_super_admin أو users.is_anonymized غيرُ موجود. لم يتغيّر شيء.';
    END IF;

    -- حذفُ صفوف متجر الإدارة لا يتسلسل إلى جدولٍ آخر: لا مفتاحَ أجنبيّاً يشير إلى الجداول الأربعة
    -- (قِيس في لقطة المخطّط؛ ويُعاد القياسُ هنا على القاعدة الحيّة لأن اللقطةَ قد تتخلّف).
    SELECT string_agg(c.conrelid::regclass::text || '.' || c.conname, ' · ' ORDER BY c.conname) INTO v_cols
      FROM pg_constraint c
     WHERE c.contype = 'f'
       AND c.confrelid IN (to_regclass('public.store_branches'), to_regclass('public.sponsors'),
                           to_regclass('public.sponsorships'), to_regclass('public.pinned_stores'));
    IF v_cols IS NOT NULL THEN
        RAISE EXCEPTION '🔴 v17.33: مفتاحٌ أجنبيٌّ يشير إلى جدولٍ تُحذف منه صفوفُ متجر الإدارة (%) — قد يتسلسل الحذف. لم يتغيّر شيء.', v_cols;
    END IF;

    -- المحوُ والحذفُ لحسابات الأدمن الأعلى وحدها (انظر الرأس ⑤)
    IF NOT EXISTS (SELECT 1 FROM public.users WHERE user_type = 'admin' AND COALESCE(is_super_admin, false)) THEN
        RAISE EXCEPTION '🔴 v17.33: لا حسابَ أدمن أعلى (is_super_admin) بين حسابات الإدارة (%). لم يتغيّر شيء.', v_n;
    END IF;
    SELECT count(*) INTO v_n
      FROM public.users u
     WHERE u.user_type = 'admin' AND NOT COALESCE(u.is_super_admin, false)
       AND (EXISTS (SELECT 1 FROM public.deals d WHERE d.store_id = u.id AND d.status IS DISTINCT FROM 'deleted')
            OR EXISTS (SELECT 1 FROM public.store_branches x WHERE x.merchant_id = u.id)
            OR EXISTS (SELECT 1 FROM public.sponsors s WHERE s.store_id = u.id));
    -- الجدولان الاختياريّان في فرعٍ لكلٍّ منهما: جملةٌ تذكر جدولاً غائباً تسقط عند التخطيط وإن لم
    -- يُنفَّذ فرعُها من الشرط.
    IF v_n = 0 AND to_regclass('public.sponsorships') IS NOT NULL THEN
        SELECT count(*) INTO v_n
          FROM public.users u
         WHERE u.user_type = 'admin' AND NOT COALESCE(u.is_super_admin, false)
           AND EXISTS (SELECT 1 FROM public.sponsorships x WHERE x.merchant_id = u.id);
    END IF;
    IF v_n = 0 AND to_regclass('public.pinned_stores') IS NOT NULL THEN
        SELECT count(*) INTO v_n
          FROM public.users u
         WHERE u.user_type = 'admin' AND NOT COALESCE(u.is_super_admin, false)
           AND EXISTS (SELECT 1 FROM public.pinned_stores x WHERE x.store_id = u.id);
    END IF;
    IF v_n > 0 THEN
        RAISE EXCEPTION '🔴 v17.33: % حسابَ إدارةٍ فرعيّاً له متجرٌ قائم (عروضٌ غيرُ محذوفة أو فروعٌ أو رعايةٌ أو تثبيت). حذفُ متجر موظّفٍ قرارٌ لا يُتّخذ ضمناً: أعِده تاجراً أو احذف متجرَه من لوحته، ثمّ أعِد التشغيل. لم يتغيّر شيء.', v_n;
    END IF;

    -- لقطةُ ما قبل: تُقارَن بها النتيجة (رعاةُ التجّار · متاجرُ الدليل)
    CREATE TEMP TABLE _v1733_before ON COMMIT DROP AS
    SELECT (SELECT count(*) FROM public.sponsors s
             WHERE s.is_active AND s.store_id NOT IN (SELECT id FROM public.users WHERE user_type = 'admin'))::int AS merchant_sponsors,
           (SELECT count(*) FROM public.sellers_public sp
             WHERE sp.id NOT IN (SELECT id FROM public.users WHERE user_type = 'admin'))::int                     AS merchant_stores,
           (SELECT count(*) FROM public.sellers_public sp
             WHERE sp.id IN (SELECT id FROM public.users WHERE user_type = 'admin'))::int                         AS admin_in_dir,
           (SELECT count(*) FROM public.deals d
             WHERE d.status = 'active' AND d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin'))::int AS admin_live_deals,
           (SELECT count(*) FROM auth.users au WHERE au.email ~* '@(telegram\.)?taki\.app$')::int                  AS foreign_mail,
           (SELECT count(*) FROM public.store_branches x
             WHERE x.merchant_id NOT IN (SELECT id FROM public.users WHERE user_type = 'admin'))::int             AS merchant_branches,
           (SELECT count(*) FROM public.users u
             WHERE u.user_type = 'admin' AND COALESCE(u.is_super_admin, false)
               AND (NULLIF(btrim(u.phone), '') IS NOT NULL OR NULLIF(btrim(u.contact_phone), '') IS NOT NULL))::int AS admin_phones,
           has_table_privilege('anon', 'public.sponsors', 'SELECT')                                              AS anon_reads_sponsors,
           (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.sponsors'::regclass)::int                    AS sponsor_policies;
END
$pre$;

-- ③ الدليلُ العامّ: التجّارُ وحدهم
--    التعريفان (القائمُ المتوقَّع · الجديد) يُكتبان عرضين مؤقّتين، فيُقارَن الحيُّ بنصّهما كما
--    يُخرجه الخادمُ نفسُه، ويُبنى الجديدُ من نصّه هو — مصدرٌ واحدٌ لا نسختان.
CREATE TEMP VIEW _v1733_dir_old AS
  SELECT
    u.id,
    u.name,
    u.shop,
    u.avatar_url,
    u.bio,
    u.contact_phone,
    CASE WHEN u.user_type = 'buyer' THEN 'buyer'::text ELSE 'seller'::text END AS user_type,
    u.lat,
    u.lng,
    u.google_maps_link,
    u.working_hours,
    u.preferred_lang,
    u.created_at
  FROM public.users u
  WHERE u.user_type <> 'buyer'
    AND u.deleted_at IS NULL
    AND COALESCE(u.is_suspended, false) = false;

CREATE TEMP VIEW _v1733_dir_new AS
  SELECT
    u.id,
    u.name,
    u.shop,
    u.avatar_url,
    u.bio,
    u.contact_phone,
    CASE WHEN u.user_type = 'buyer' THEN 'buyer'::text ELSE 'seller'::text END AS user_type,
    u.lat,
    u.lng,
    u.google_maps_link,
    u.working_hours,
    u.preferred_lang,
    u.created_at
  FROM public.users u
  WHERE u.user_type = 'seller'
    AND u.deleted_at IS NULL
    AND COALESCE(u.is_suspended, false) = false;

DO $dir$
DECLARE
    v_live  text := pg_get_viewdef('public.sellers_public'::regclass, true);
    v_old   text := pg_get_viewdef('pg_temp._v1733_dir_old'::regclass, true);
    v_new   text := pg_get_viewdef('pg_temp._v1733_dir_new'::regclass, true);
    v_owner oid;
    v_acl   text;
BEGIN
    SELECT relowner, relacl::text INTO v_owner, v_acl FROM pg_class WHERE oid = 'public.sellers_public'::regclass;

    IF v_live = v_new THEN
        RAISE NOTICE '✅ الدليلُ العامّ على التعريف الجديد أصلاً (إعادةُ تشغيل)';
    ELSIF v_live = v_old THEN
        EXECUTE 'CREATE OR REPLACE VIEW public.sellers_public AS ' || v_new;
        RAISE NOTICE '✅ الدليلُ العامّ: التجّارُ وحدهم';
    ELSE
        RAISE EXCEPTION E'🔴 v17.33: تعريفُ sellers_public الحيّ ليس ما بُنيت عليه الهجرة. لم يتغيّر شيء:\n%', v_live;
    END IF;

    -- يُعاد تأكيدُ الخاصّية والمنح (خاملةُ التكرار) — ثمّ يُقاس كلُّ شيء
    EXECUTE 'ALTER VIEW public.sellers_public SET (security_barrier = true)';
    EXECUTE 'GRANT SELECT ON public.sellers_public TO anon, authenticated';

    IF pg_get_viewdef('public.sellers_public'::regclass, true) IS DISTINCT FROM v_new THEN
        RAISE EXCEPTION '🔴 v17.33: الدليلُ بعد الاستبدال ليس التعريفَ الجديد';
    END IF;
    IF (SELECT relowner FROM pg_class WHERE oid = 'public.sellers_public'::regclass) IS DISTINCT FROM v_owner THEN
        RAISE EXCEPTION '🔴 v17.33: مالكُ الدليل تغيّر';
    END IF;
    IF NOT COALESCE((SELECT reloptions @> ARRAY['security_barrier=true'] FROM pg_class
                      WHERE oid = 'public.sellers_public'::regclass), false) THEN
        RAISE EXCEPTION '🔴 v17.33: خاصّيةُ security_barrier سقطت عن الدليل';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.sellers_public'::regclass
                    AND tgname = 'tr_sellers_public_readonly' AND tgenabled = 'O') THEN
        RAISE EXCEPTION '🔴 v17.33: مشغّلُ «قراءةٌ فقط» سقط عن الدليل';
    END IF;
    IF NOT (has_table_privilege('anon', 'public.sellers_public', 'SELECT')
            AND has_table_privilege('authenticated', 'public.sellers_public', 'SELECT')) THEN
        RAISE EXCEPTION '🔴 v17.33: منحُ القراءة سقط عن الدليل';
    END IF;
    IF has_table_privilege('anon', 'public.sellers_public', 'INSERT')
       OR has_table_privilege('anon', 'public.sellers_public', 'UPDATE')
       OR has_table_privilege('anon', 'public.sellers_public', 'DELETE') THEN
        RAISE NOTICE 'ℹ️ للزائر منحُ كتابةٍ على الدليل (قائمٌ قبل الهجرة — المشغّلُ يرفض الكتابة)';
    END IF;
END
$dir$;

DROP VIEW _v1733_dir_old;
DROP VIEW _v1733_dir_new;

-- ④ عروضُ حسابات الإدارة: تُحذف كما يحذفها الموقع
--    القفلُ يمنع نشرَ عرضٍ جديدٍ بين العدّ والتثبيت (ومعه يُنشأ الحارسُ في ⑤ بلا سباق). والبانراتُ
--    تُقفل معه — بعد العروض، بالترتيب الذي يأخذه حذفُ العرض (مفتاحُه الأجنبيّ) وكرونُ انتهاء
--    الاشتراك — فلا يكتب فيها أحدٌ بين أخذ مرجعها والتحقّق منه. القراءةُ لا يحجبها هذا القفل.
LOCK TABLE public.deals, public.banners IN SHARE ROW EXCLUSIVE MODE;

-- مرجعُ البانرات — يُؤخذ الآن تحت القفل وقبل أيّ تغيير، ويُقارَن به في ⑨ (آخرُ ما يُنفَّذ قبل
-- التثبيت): لا يتغيّر في أيّ بانرٍ شيءٌ سوى الوجهة التي كانت تقود إلى الإدارة (أمرُ ناصر ٢٣ ديسمبر
-- ٢٠٢٦ — انظر الرأس ⑤).
CREATE TEMP TABLE _v1733_banner_ref ON COMMIT DROP AS
SELECT (SELECT count(*) FROM public.banners b
         WHERE EXISTS (SELECT 1 FROM public.users a WHERE a.id = b.store_id AND a.user_type = 'admin')
            OR EXISTS (SELECT 1 FROM public.deals d
                        WHERE d.id = b.deal_id
                          AND d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin')))::int AS admin_banners,
       (SELECT count(*) FROM public.banners b WHERE b.is_active)::int                                    AS active_banners,
       -- بصمةُ كلّ بانرٍ بكلّ أعمدته عدا الوجهتين: تبقى كما هي (لا يُطفأ بانرٌ ولا يُمسّ ولا يُحذف)
       (SELECT md5(COALESCE(string_agg((to_jsonb(b) - 'store_id' - 'deal_id')::text, E'\n' ORDER BY b.id), ''))
          FROM public.banners b)                                                                         AS rest_md5,
       -- بصمةُ الوجهات كما يجب أن تصير: ما يقود إلى الإدارة يُفرَّغ، وغيرُه كما هو
       (SELECT md5(COALESCE(string_agg(
                   b.id::text || '|'
                   || CASE WHEN EXISTS (SELECT 1 FROM public.users a WHERE a.id = b.store_id AND a.user_type = 'admin')
                           THEN '' ELSE COALESCE(b.store_id, '') END || '|'
                   || CASE WHEN EXISTS (SELECT 1 FROM public.deals d
                                         WHERE d.id = b.deal_id
                                           AND d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin'))
                           THEN '' ELSE COALESCE(b.deal_id, '') END,
                   E'\n' ORDER BY b.id), ''))
          FROM public.banners b)                                                                         AS ptr_want_md5;

CREATE TEMP TABLE _v1733_deals ON COMMIT DROP AS
SELECT 0::int AS windows_off, 0::int AS soft_deleted, 0::int AS hard_deleted, 0::int AS kept, 0::int AS open_bookings;

-- البانراتُ التي تشير إلى حساب إدارةٍ أو إلى عرضٍ من عروضه — تُلتقط الآن، قبل أن يُفرغ حذفُ العرض
-- النهائيُّ عمودَ `deal_id` (انظر الرأس ⑤). تُفرَّغ وجهتُها وتُنسخ في ⑦ب بعد إنشاء جدول النسخة،
-- ولا يُطفأ منها شيء.
CREATE TEMP TABLE _v1733_banners ON COMMIT DROP AS
SELECT b.id, b.store_id, b.deal_id, b.is_active,
       (a.id IS NOT NULL) AS store_is_admin,
       (d.id IS NOT NULL) AS deal_is_admin,
       COALESCE(a.id, d.store_id) AS owner_id
  FROM public.banners b
  LEFT JOIN public.users a ON a.id = b.store_id AND a.user_type = 'admin'
  LEFT JOIN public.deals d ON d.id = b.deal_id
                          AND d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin')
 WHERE a.id IS NOT NULL OR d.id IS NOT NULL;

-- رعاياتُ العروض (`sponsorships`) المتّصلةُ بحساب إدارة — صاحبُها أو عرضُها — تُلتقط الآن بصفّها كاملاً:
-- مفتاحُها إلى العرض `ON DELETE CASCADE`، فالحذفُ النهائيُّ أدناه يمحوها مع العرض، وما مُحي لا يعود
-- بـ`RETURNING` ليُنسخ. فنسختُها في ⑦ب من هذه اللقطة. (الجدولُ اختياريّ: غائبٌ ⇒ اللقطةُ فارغة.)
CREATE TEMP TABLE _v1733_spn (id text NOT NULL, owner_id text NOT NULL, payload jsonb NOT NULL) ON COMMIT DROP;
DO $spn$
DECLARE
    v_got int;
    v_ref int;
BEGIN
    IF to_regclass('public.sponsorships') IS NULL THEN
        RETURN;
    END IF;
    INSERT INTO _v1733_spn (id, owner_id, payload)
    SELECT x.id, COALESCE(m.id, o.store_id), to_jsonb(x)
      FROM public.sponsorships x
      LEFT JOIN public.users m ON m.id = x.merchant_id AND m.user_type = 'admin'
      LEFT JOIN public.deals o ON o.id = x.deal_id
                              AND o.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin')
     WHERE m.id IS NOT NULL OR o.id IS NOT NULL;
    GET DIAGNOSTICS v_got = ROW_COUNT;
    -- عدٌّ مستقلٌّ بصيغةٍ أخرى: اللقطةُ هي كلُّ ما يتّصل بالإدارة، لا أكثر ولا أقلّ
    SELECT count(*) INTO v_ref
      FROM public.sponsorships x
     WHERE EXISTS (SELECT 1 FROM public.users a WHERE a.id = x.merchant_id AND a.user_type = 'admin')
        OR EXISTS (SELECT 1 FROM public.deals d
                    WHERE d.id = x.deal_id
                      AND d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin'));
    IF v_got IS DISTINCT FROM v_ref THEN
        RAISE EXCEPTION '🔴 v17.33: التُقط من رعايات العروض (%) غيرُ ما يتّصل بحسابات الإدارة (%)', v_got, v_ref;
    END IF;
END
$spn$;

DO $deals$
DECLARE
    v_win  int;
    v_soft int;
    v_open int;
    v_hard int := 0;
    v_kept int;
    r      record;
BEGIN
    -- ما يخالف قاعدةَ v17.25 يُطفأ تكرارُه (العرضُ محذوفٌ في السطر التالي؛ والهجرةُ v17.25 تعدّ كلَّ
    -- الصفوف أيّاً كانت حالتُها)
    UPDATE public.deals d
       SET daily_windows = jsonb_set(d.daily_windows, '{enabled}', 'false'::jsonb)
     WHERE d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin')
       AND jsonb_typeof(d.daily_windows) = 'object'
       AND COALESCE((d.daily_windows->>'enabled')::boolean, false)
       AND d.expiry_type IS DISTINCT FROM 'duration'
       AND d.expiry_type IS DISTINCT FROM 'date';
    GET DIAGNOSTICS v_win = ROW_COUNT;

    UPDATE public.deals d
       SET status = 'deleted'
     WHERE d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin')
       AND d.status IS DISTINCT FROM 'deleted';
    GET DIAGNOSTICS v_soft = ROW_COUNT;

    SELECT count(*) INTO v_open
      FROM public.bookings b
      JOIN public.deals d ON d.id = b.deal_id
     WHERE d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin')
       AND b.status IN ('pending', 'acknowledged');

    IF EXISTS (SELECT 1 FROM public.deals d
                WHERE d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin')
                  AND d.status IS DISTINCT FROM 'deleted') THEN
        RAISE EXCEPTION '🔴 v17.33: بقي لحساب الإدارة عرضٌ غيرُ محذوف (مشغّلٌ أعاد حالتَه؟)';
    END IF;

    -- ثمّ الحذفُ النهائيّ لما لا طلبَ عليه — «أفضلُ جهد» كما في الموقع: عرضٌ يمنع حذفَه قيدٌ يبقى
    -- محذوفاً ناعماً ولا يُسقط الهجرة. (الاستثناءاتُ مسمّاةٌ بأعيانها: غيرُها يصعد.)
    FOR r IN
        SELECT d.id FROM public.deals d
         WHERE d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin')
           AND NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.deal_id = d.id)
         ORDER BY d.id
    LOOP
        BEGIN
            DELETE FROM public.deals WHERE id = r.id;
            v_hard := v_hard + 1;
        EXCEPTION WHEN foreign_key_violation OR restrict_violation OR not_null_violation THEN
            NULL;
        END;
    END LOOP;
    SELECT count(*) INTO v_kept FROM public.deals d
     WHERE d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin');

    UPDATE _v1733_deals SET windows_off = v_win, soft_deleted = v_soft, hard_deleted = v_hard,
                            kept = v_kept, open_bookings = v_open;
    RAISE NOTICE '✅ عروضُ حسابات الإدارة: حُذف % (نهائياً %) · بقي محذوفاً مع طلباته % · أُطفئ تكرارُ % · طلباتٌ مفتوحةٌ عليها %',
        v_soft, v_hard, v_kept, v_win, v_open;
END
$deals$;

-- ⑤ الحارسان: حسابُ الإدارة لا ينشر · ولا يُحوَّل إلى الإدارة متجرٌ له عروضٌ منشورة
CREATE OR REPLACE FUNCTION public.taki_guard_admin_not_merchant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_t text;
BEGIN
    IF NEW.status IS DISTINCT FROM 'active' THEN RETURN NEW; END IF;
    -- الحارسُ على النشر لا على كلّ كتابة: عرضٌ منشورٌ أصلاً يُحدَّث لسببٍ آخر (عدّادُ المتاح عند
    -- حجزِ مشترٍ) لا يُعاد فحصُه — وإلّا صار رفضاً في وجه المشتري لا صاحبِ العرض.
    IF TG_OP = 'UPDATE' AND OLD.status = 'active'
       AND OLD.store_id IS NOT DISTINCT FROM NEW.store_id THEN RETURN NEW; END IF;
    -- عملُ الخادم (الهجرات واختباراتُها الذاتيّة · الكرون) يمرّ، كما في `taki_guard_deal_merchant`
    IF public.taki_is_system_caller() THEN RETURN NEW; END IF;
    SELECT u.user_type INTO v_t FROM public.users u WHERE u.id = NEW.store_id;
    IF v_t = 'admin' THEN
        RAISE EXCEPTION 'حسابُ الإدارة لا ينشر عروضاً — انشر من حساب تاجر.'
            USING ERRCODE = 'P0001', HINT = 'P0035';
    END IF;
    RETURN NEW;
END
$fn$;

REVOKE ALL ON FUNCTION public.taki_guard_admin_not_merchant() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.taki_guard_admin_not_merchant() FROM anon, authenticated;

DROP TRIGGER IF EXISTS tr_a9_guard_admin_not_merchant ON public.deals;
CREATE TRIGGER tr_a9_guard_admin_not_merchant
    BEFORE INSERT OR UPDATE ON public.deals
    FOR EACH ROW WHEN (NEW.status = 'active')
    EXECUTE FUNCTION public.taki_guard_admin_not_merchant();

CREATE OR REPLACE FUNCTION public.taki_guard_admin_has_no_live_deals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
BEGIN
    IF NEW.user_type = 'admin' AND OLD.user_type IS DISTINCT FROM 'admin'
       AND EXISTS (SELECT 1 FROM public.deals d WHERE d.store_id = NEW.id AND d.status = 'active') THEN
        -- رمزٌ غيرُ رمز النشر (P0035): رسالتُه في الموقع «حسابُ الإدارة لا ينشر»، وهذه رسالةٌ أخرى
        -- لشاشةٍ أخرى (لوحةُ المدير تعرض نصَّها العربيَّ كما هو).
        RAISE EXCEPTION 'لا يُحوَّل إلى حساب إدارةٍ متجرٌ له عروضٌ منشورة — أوقِف عروضَه أو احذفها أوّلاً.'
            USING ERRCODE = 'P0001', HINT = 'P0036';
    END IF;
    RETURN NEW;
END
$fn$;

REVOKE ALL ON FUNCTION public.taki_guard_admin_has_no_live_deals() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.taki_guard_admin_has_no_live_deals() FROM anon, authenticated;

DROP TRIGGER IF EXISTS tr_guard_admin_has_no_live_deals ON public.users;
CREATE TRIGGER tr_guard_admin_has_no_live_deals
    BEFORE UPDATE OF user_type ON public.users
    FOR EACH ROW
    EXECUTE FUNCTION public.taki_guard_admin_has_no_live_deals();

-- ⑥ دالّتان قائمتان تُعادان بناءً ببصمة جسمهما الحيّ — الأصليُّ أو الجديدُ يُقبل، والثالثُ يُترك
CREATE TEMP TABLE _v1733_fn (name text PRIMARY KEY, state text NOT NULL) ON COMMIT DROP;

DO $fn$
DECLARE
    -- بصمتا الجسم الأصليّ: `md5(prosrc)` لنصّ الدالّتين في اللقطة الحيّة
    -- (`supabase/schema/10-live-db-logic.sql`) — قِيستا بعد تشغيل نصّ اللقطة حرفياً على PostgreSQL
    -- حقيقيّ، و`scripts/test-admin-hidden.js` يُعيد حسابهما من نصّ اللقطة ويقارن.
    c_block_old text := '8a5f05a02ed80846eaae9be4d564b9a4';
    c_queue_old text := 'fb88d9340750a14da2dfc45bc2b23bce';
    v_md5   text;
    v_owner oid;
    v_acl   text;
    v_body  text;
BEGIN
    -- ── taki_publish_block: حسابُ الإدارة ليس متجراً ──
    v_body := $body$
DECLARE v_t text;
BEGIN
  SELECT user_type INTO v_t FROM public.users WHERE id = p_store_id AND deleted_at IS NULL;
  -- v17.33 — حسابُ الإدارة ليس متجراً (كان «متجرَ المنصّة» ويمرّ بلا شرط): التاجرُ وحده ينشر.
  IF v_t IS NULL OR v_t <> 'seller' THEN RETURN 'not_merchant'; END IF;
  IF public.taki_verification_mode() <> 'required' THEN RETURN NULL; END IF;
  IF public.taki_store_verified(p_store_id) THEN RETURN NULL; END IF;
  IF public.taki_store_grandfathered(p_store_id) THEN RETURN NULL; END IF;
  RETURN 'not_verified';
END
$body$;
    IF to_regprocedure('public.taki_publish_block(text)') IS NULL THEN
        INSERT INTO _v1733_fn VALUES ('taki_publish_block', 'missing');
    ELSE
        SELECT md5(prosrc), proowner, proacl::text INTO v_md5, v_owner, v_acl
          FROM pg_proc WHERE oid = 'public.taki_publish_block(text)'::regprocedure;
        IF v_md5 = md5(v_body) THEN
            INSERT INTO _v1733_fn VALUES ('taki_publish_block', 'already');
        ELSIF v_md5 = c_block_old THEN
            EXECUTE 'CREATE OR REPLACE FUNCTION public.taki_publish_block(p_store_id text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS ' || quote_literal(v_body);
            IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.taki_publish_block(text)'::regprocedure)
               IS DISTINCT FROM md5(v_body) THEN
                RAISE EXCEPTION '🔴 v17.33: جسمُ taki_publish_block بعد الاستبدال ليس الجديد';
            END IF;
            IF (SELECT proowner FROM pg_proc WHERE oid = 'public.taki_publish_block(text)'::regprocedure) IS DISTINCT FROM v_owner
               OR (SELECT proacl::text FROM pg_proc WHERE oid = 'public.taki_publish_block(text)'::regprocedure) IS DISTINCT FROM v_acl THEN
                RAISE EXCEPTION '🔴 v17.33: مالكُ taki_publish_block أو منحُها تغيّر بالاستبدال';
            END IF;
            INSERT INTO _v1733_fn VALUES ('taki_publish_block', 'replaced');
        ELSE
            INSERT INTO _v1733_fn VALUES ('taki_publish_block', 'drift');
            RAISE NOTICE '⚠️ taki_publish_block: جسمُها الحيّ ليس الأصليَّ ولا الجديد — تُركت كما هي (المشغّلُ يحرس النشر)';
        END IF;
    END IF;

    -- ── taki_queue_email: لا رسالةَ إلى `.invalid` ──
    v_body := $body$
DECLARE v_email text;
BEGIN
  SELECT email INTO v_email FROM users WHERE id = p_user_id;
  IF v_email IS NULL
     OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     OR v_email ILIKE '%telegram%' OR v_email ILIKE '%whatsapp%' OR v_email ILIKE '%.local'
     -- v17.33 — `.invalid` محجوز (RFC 2606): عنوانٌ مصطنعٌ لا يستقبل بريداً، فلا يُدرج له شيء.
     OR v_email ILIKE '%.invalid'
  THEN
    RETURN false;
  END IF;
  INSERT INTO email_outbox (user_id, to_email, subject, html, event)
  VALUES (p_user_id, v_email, COALESCE(p_subject,'TAKI'), COALESCE(p_html,''), p_event);
  RETURN true;
END $body$;
    IF to_regprocedure('public.taki_queue_email(text,text,text,text)') IS NULL THEN
        INSERT INTO _v1733_fn VALUES ('taki_queue_email', 'missing');
    ELSE
        SELECT md5(prosrc), proowner, proacl::text INTO v_md5, v_owner, v_acl
          FROM pg_proc WHERE oid = 'public.taki_queue_email(text,text,text,text)'::regprocedure;
        IF v_md5 = md5(v_body) THEN
            INSERT INTO _v1733_fn VALUES ('taki_queue_email', 'already');
        ELSIF v_md5 = c_queue_old THEN
            EXECUTE 'CREATE OR REPLACE FUNCTION public.taki_queue_email(p_user_id text, p_event text, p_subject text, p_html text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS ' || quote_literal(v_body);
            IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.taki_queue_email(text,text,text,text)'::regprocedure)
               IS DISTINCT FROM md5(v_body) THEN
                RAISE EXCEPTION '🔴 v17.33: جسمُ taki_queue_email بعد الاستبدال ليس الجديد';
            END IF;
            IF (SELECT proowner FROM pg_proc WHERE oid = 'public.taki_queue_email(text,text,text,text)'::regprocedure) IS DISTINCT FROM v_owner
               OR (SELECT proacl::text FROM pg_proc WHERE oid = 'public.taki_queue_email(text,text,text,text)'::regprocedure) IS DISTINCT FROM v_acl THEN
                RAISE EXCEPTION '🔴 v17.33: مالكُ taki_queue_email أو منحُها تغيّر بالاستبدال';
            END IF;
            INSERT INTO _v1733_fn VALUES ('taki_queue_email', 'replaced');
        ELSE
            INSERT INTO _v1733_fn VALUES ('taki_queue_email', 'drift');
            RAISE NOTICE '⚠️ taki_queue_email: جسمُها الحيّ ليس الأصليَّ ولا الجديد — تُركت كما هي';
        END IF;
    END IF;
END
$fn$;

-- ⑦ نسخةُ الاسترجاع — جدولٌ خاصّ يُكتب فيه ما يُمحى ويُحذف في ⑦ب قبل محوه
--    لا سياسةَ قراءةٍ ولا منحَ لأحد: الزائرُ والمسجَّلُ ودورُ الخدمة لا يصلونه، ومالكُ القاعدة
--    وحده يقرؤه. والمعرّفُ `uuid` لا تسلسلاً: التسلسلُ كائنٌ ثانٍ له منحُه الافتراضيّة.
CREATE TABLE IF NOT EXISTS public.taki_restore_copies (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    source     text        NOT NULL,
    owner_id   text        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    kind       text        NOT NULL,
    payload    jsonb       NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS taki_restore_copies_owner_idx ON public.taki_restore_copies (owner_id);
ALTER TABLE public.taki_restore_copies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.taki_restore_copies FROM PUBLIC;
REVOKE ALL ON TABLE public.taki_restore_copies FROM anon, authenticated, service_role;
COMMENT ON TABLE public.taki_restore_copies IS
    'نسخُ استرجاعٍ لما تمحوه الهجرات (source = الإصدار · kind = نوعُ الصفّ · payload = نصُّه). خاصّ: بلا سياسةٍ ولا منح. يُمحى ما يخصّ الحسابَ عند تجهيله.';

-- نسخةُ استرجاعٍ لا تعيش بعد صاحبها: تُمحى لحظةَ تجهيل الحساب (`purge_expired_accounts` ترفع
-- `is_anonymized`) — على نمط `tr_zz_purge_user_blocks_on_anon`، فلا تُعاد بناءُ دالّة التجهيل.
CREATE OR REPLACE FUNCTION public.taki_drop_restore_copies_on_anon()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
BEGIN
    DELETE FROM public.taki_restore_copies WHERE owner_id = NEW.id;
    RETURN NULL;
END
$fn$;

REVOKE ALL ON FUNCTION public.taki_drop_restore_copies_on_anon() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.taki_drop_restore_copies_on_anon() FROM anon, authenticated;

DROP TRIGGER IF EXISTS tr_zz_drop_restore_copies_on_anon ON public.users;
CREATE TRIGGER tr_zz_drop_restore_copies_on_anon
    AFTER UPDATE OF is_anonymized ON public.users
    FOR EACH ROW WHEN (COALESCE(NEW.is_anonymized, false) AND NOT COALESCE(OLD.is_anonymized, false))
    EXECUTE FUNCTION public.taki_drop_restore_copies_on_anon();

-- ⑦ب ما بقي من متجر الإدارة في جداولَ يقرؤها الزائرُ مباشرةً (سياساتُ القراءة لا تُمسّ) · وأرقامُ الجوّال
--     كلُّ حذفٍ ومحوٍ جملةٌ واحدة تكتب النسخةَ ممّا حُذف بعينه (`RETURNING`): لا صفَّ يُحذف بلا
--     نسخة، ولا نسخةَ لصفٍّ لم يُحذف. (ورعاياتُ العروض وحدها نسختُها من لقطة ④: بعضُها محاه حذفُ
--     عرضه قبل أن نبلغ هذا الموضع.)
CREATE TEMP TABLE _v1733_public ON COMMIT DROP AS
SELECT 0::int AS sponsors, 0::int AS sponsorships, 0::int AS pins, 0::int AS branches, 0::int AS banners,
       0::int AS user_phones, 0::int AS profile_phones, 0::int AS auth_meta, 0::int AS auth_identities;
DO $sp$
DECLARE
    v_sp   int := 0;
    v_spn  int := 0;
    v_pin  int := 0;
    v_br   int := 0;
    v_bn   int := 0;
    v_ph   int := 0;
    v_pp   int := 0;
    v_am   int := 0;
    v_ai   int := 0;
    v_pin_want int := 0;
    v_want text;
    v_kept text;
BEGIN
    -- ما يجب أن يُنسخ، معدوداً قبل أيّ حذف — بنوعه. (🪤 عددُ صفوف جملةِ الحذف‑والنسخ هو عددُ ما
    -- أُدرج في النسخة لا ما حُذف: نسخةٌ ناقصةٌ تُساوي نفسَها دائماً. فالمرجعُ عدٌّ مستقلٌّ سابق.)
    -- الجدولُ الاختياريّ يُعدّ في فرعه (جملةٌ تذكر جدولاً غائباً تسقط عند التخطيط). ورعاياتُ العروض
    -- بعدد لقطة ④ — وهناك أُثبت أنها كلُّ ما يتّصل بالإدارة، قبل أن يمحو حذفُ العروض شيئاً منها.
    IF to_regclass('public.pinned_stores') IS NOT NULL THEN
        SELECT count(*) INTO v_pin_want FROM public.pinned_stores x
         WHERE x.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin');
    END IF;
    SELECT 'banner:' || (SELECT count(*) FROM _v1733_banners)
        || ' pinned_store:' || v_pin_want
        || ' sponsor:' || (SELECT count(*) FROM public.sponsors s
                            WHERE s.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin'))
        || ' sponsorship:' || (SELECT count(*) FROM _v1733_spn)
        || ' store_branch:' || (SELECT count(*) FROM public.store_branches x
                                 WHERE x.merchant_id IN (SELECT id FROM public.users WHERE user_type = 'admin'))
        || ' store_profile_phone:' || (SELECT count(*) FROM public.store_profiles sp
                                        WHERE sp.phone IS NOT NULL
                                          AND sp.store_id IN (SELECT id FROM public.users
                                                               WHERE user_type = 'admin' AND COALESCE(is_super_admin, false)))
        || ' user_phones:' || (SELECT count(*) FROM public.users u
                                WHERE u.user_type = 'admin' AND COALESCE(u.is_super_admin, false)
                                  AND (u.phone IS NOT NULL OR u.contact_phone IS NOT NULL))
      INTO v_want;

    WITH gone AS (
        DELETE FROM public.sponsors s
         WHERE s.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin')
        RETURNING s.*
    )
    INSERT INTO public.taki_restore_copies (source, owner_id, kind, payload)
    SELECT 'v17.33', g.store_id, 'sponsor', to_jsonb(g) FROM gone g;
    GET DIAGNOSTICS v_sp = ROW_COUNT;

    -- رعاياتُ العروض: النسخةُ من لقطة ④ — صفٌّ لكلّ ما التُقط، ومنه ما محاه حذفُ عرضه بالتسلسل — ثمّ
    -- يُحذف ما بقي منها في الجدول. والتحقّقُ الأخير (⑨) يرفض إن بقي ما يتّصل بحساب إدارة.
    INSERT INTO public.taki_restore_copies (source, owner_id, kind, payload)
    SELECT 'v17.33', c.owner_id, 'sponsorship', c.payload FROM _v1733_spn c;
    GET DIAGNOSTICS v_spn = ROW_COUNT;
    IF to_regclass('public.sponsorships') IS NOT NULL THEN
        DELETE FROM public.sponsorships x WHERE x.id IN (SELECT c.id FROM _v1733_spn c);
    END IF;
    IF to_regclass('public.pinned_stores') IS NOT NULL THEN
        WITH gone AS (
            DELETE FROM public.pinned_stores x
             WHERE x.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin')
            RETURNING x.*
        )
        INSERT INTO public.taki_restore_copies (source, owner_id, kind, payload)
        SELECT 'v17.33', g.store_id, 'pinned_store', to_jsonb(g) FROM gone g;
        GET DIAGNOSTICS v_pin = ROW_COUNT;
    END IF;
    WITH gone AS (
        DELETE FROM public.store_branches x
         WHERE x.merchant_id IN (SELECT id FROM public.users WHERE user_type = 'admin')
        RETURNING x.*
    )
    INSERT INTO public.taki_restore_copies (source, owner_id, kind, payload)
    SELECT 'v17.33', g.merchant_id, 'store_branch', to_jsonb(g) FROM gone g;
    GET DIAGNOSTICS v_br = ROW_COUNT;

    -- البانراتُ الملتقطةُ في ④: يُفرَّغ منها العمودُ الذي كان يشير إلى الإدارة وحده (عمودٌ يشير إلى تاجرٍ
    -- يبقى كما هو) — ولا يُكتب في هذه الجملة عمودٌ غيرُ الوجهتين: البانرُ يبقى منشوراً كما وضعته الإدارة.
    -- وما كان عليه كلٌّ منها في النسخة — قبل حذف العروض، لا بعده.
    WITH hit AS (
        UPDATE public.banners b
           SET store_id  = CASE WHEN o.store_is_admin THEN NULL ELSE b.store_id END,
               deal_id   = CASE WHEN o.deal_is_admin  THEN NULL ELSE b.deal_id  END
          FROM _v1733_banners o
         WHERE b.id = o.id
        RETURNING b.id, o.owner_id, o.store_id AS was_store_id, o.deal_id AS was_deal_id, o.is_active AS was_active
    )
    INSERT INTO public.taki_restore_copies (source, owner_id, kind, payload)
    SELECT 'v17.33', h.owner_id, 'banner',
           jsonb_build_object('id', h.id, 'store_id', h.was_store_id, 'deal_id', h.was_deal_id,
                              'is_active', h.was_active)
      FROM hit h;
    GET DIAGNOSTICS v_bn = ROW_COUNT;

    -- أرقامُ الجوّال: حسابُ الأدمن الأعلى وبطاقةُ متجره. الصفُّ يُقفل قبل النسخ (`FOR UPDATE`)
    -- فلا يُنسخ رقمٌ ثمّ يُمحى غيرُه.
    WITH tgt AS (
        SELECT u.id, u.phone, u.contact_phone
          FROM public.users u
         WHERE u.user_type = 'admin' AND COALESCE(u.is_super_admin, false)
           AND (u.phone IS NOT NULL OR u.contact_phone IS NOT NULL)
           FOR UPDATE
    ), kept AS (
        INSERT INTO public.taki_restore_copies (source, owner_id, kind, payload)
        SELECT 'v17.33', t.id, 'user_phones',
               jsonb_build_object('phone', t.phone, 'contact_phone', t.contact_phone)
          FROM tgt t
        RETURNING owner_id
    )
    UPDATE public.users u
       SET phone = NULL, contact_phone = NULL
      FROM kept k
     WHERE u.id = k.owner_id;
    GET DIAGNOSTICS v_ph = ROW_COUNT;

    WITH tgt AS (
        SELECT sp.store_id, sp.phone
          FROM public.store_profiles sp
         WHERE sp.phone IS NOT NULL
           AND sp.store_id IN (SELECT id FROM public.users
                                WHERE user_type = 'admin' AND COALESCE(is_super_admin, false))
           FOR UPDATE
    ), kept AS (
        INSERT INTO public.taki_restore_copies (source, owner_id, kind, payload)
        SELECT 'v17.33', t.store_id, 'store_profile_phone', jsonb_build_object('phone', t.phone)
          FROM tgt t
        RETURNING owner_id
    )
    UPDATE public.store_profiles sp
       SET phone = NULL
      FROM kept k
     WHERE sp.store_id = k.owner_id;
    GET DIAGNOSTICS v_pp = ROW_COUNT;

    -- مرآةُ الرقم في بيانات المصادقة (يكتبها التسجيلُ و`mirrorAuthMetadata`): مشتقّةٌ من الصفّ فلا
    -- نسخةَ لها — إن أُعيد الرقمُ إلى الصفّ عادت المرآةُ عند أوّل حفظٍ للملفّ.
    UPDATE auth.users au
       SET raw_user_meta_data = au.raw_user_meta_data - 'phone' - 'contact_phone'
     WHERE au.raw_user_meta_data ?| ARRAY['phone', 'contact_phone']
       AND au.id::text IN (SELECT id FROM public.users
                            WHERE user_type = 'admin' AND COALESCE(is_super_admin, false));
    GET DIAGNOSTICS v_am = ROW_COUNT;
    UPDATE auth.identities i
       SET identity_data = i.identity_data - 'phone' - 'contact_phone'
     WHERE i.identity_data ?| ARRAY['phone', 'contact_phone']
       AND i.user_id::text IN (SELECT id FROM public.users
                                WHERE user_type = 'admin' AND COALESCE(is_super_admin, false));
    GET DIAGNOSTICS v_ai = ROW_COUNT;

    UPDATE _v1733_public
       SET sponsors = v_sp, sponsorships = v_spn, pins = v_pin, branches = v_br, banners = v_bn,
           user_phones = v_ph, profile_phones = v_pp, auth_meta = v_am, auth_identities = v_ai;

    IF (SELECT count(*) FROM public.sponsors s
         WHERE s.is_active AND s.store_id NOT IN (SELECT id FROM public.users WHERE user_type = 'admin'))
       IS DISTINCT FROM (SELECT merchant_sponsors FROM _v1733_before) THEN
        RAISE EXCEPTION '🔴 v17.33: عددُ رعاة التجّار تغيّر — لا يجوز أن يمسّهم شيء';
    END IF;
    IF (SELECT count(*) FROM public.store_branches x
         WHERE x.merchant_id NOT IN (SELECT id FROM public.users WHERE user_type = 'admin'))
       IS DISTINCT FROM (SELECT merchant_branches FROM _v1733_before) THEN
        RAISE EXCEPTION '🔴 v17.33: عددُ فروع التجّار تغيّر — لا يجوز أن يمسّها شيء';
    END IF;
    -- النسخةُ كاملة: لكلّ نوعٍ صفوفٌ بعدد ما كان قبل الحذف (`now()` وقتُ المعاملة، واحدٌ لكلّ صفوفها)
    SELECT string_agg(k.kind || ':' || (SELECT count(*) FROM public.taki_restore_copies c
                                         WHERE c.source = 'v17.33' AND c.created_at = now() AND c.kind = k.kind),
                      ' ' ORDER BY k.kind)
      INTO v_kept
      FROM (VALUES ('banner'), ('pinned_store'), ('sponsor'), ('sponsorship'), ('store_branch'),
                   ('store_profile_phone'), ('user_phones')) k(kind);
    IF v_kept IS DISTINCT FROM v_want THEN
        RAISE EXCEPTION '🔴 v17.33: نسخةُ الاسترجاع (%) لا تساوي ما كان قبل الحذف والمحو (%)', v_kept, v_want;
    END IF;
    IF v_ph IS DISTINCT FROM (SELECT count(*)::int FROM public.taki_restore_copies c
                               WHERE c.source = 'v17.33' AND c.created_at = now() AND c.kind = 'user_phones')
       OR v_pp IS DISTINCT FROM (SELECT count(*)::int FROM public.taki_restore_copies c
                                  WHERE c.source = 'v17.33' AND c.created_at = now() AND c.kind = 'store_profile_phone') THEN
        RAISE EXCEPTION '🔴 v17.33: رقمٌ نُسخ ولم يُمحَ (حساب % · بطاقةُ متجر %)', v_ph, v_pp;
    END IF;
    RAISE NOTICE '✅ متجرُ الإدارة في الجداول المفتوحة: رعاية % · رعاياتُ عروض % · تثبيت % · فروع % · بانراتٌ أُفرغت وجهتُها % · أرقامٌ مُحيت: حساب % · بطاقةُ متجر %',
        v_sp, v_spn, v_pin, v_br, v_bn, v_ph, v_pp;
END
$sp$;

-- ⑧ البريدُ المصطنع: من نطاقٍ ليس لنا إلى `.invalid`
CREATE TEMP TABLE _v1733_mail_stats ON COMMIT DROP AS
SELECT 0::int AS moved, 0::int AS identities, 0::int AS public_rows, 0::int AS outbox_dropped,
       0::int AS tokens_killed, 0::int AS clashes;

DO $mail$
DECLARE
    v_auth  int := 0;
    v_ident int := 0;
    v_pub   int := 0;
    v_out   int := 0;
    v_tok   int := 0;
    v_tok2  int := 0;
    v_clash int := 0;
    v_pub2  int := 0;
BEGIN
    CREATE TEMP TABLE _v1733_mail ON COMMIT DROP AS
    SELECT au.id,
           au.email::text AS old_email,
           regexp_replace(au.email::text, 'taki\.app$', 'taki.invalid', 'i') AS new_email
      FROM auth.users au
     WHERE au.email ~* '@(telegram\.)?taki\.app$';

    -- عنوانٌ جديدٌ يحمله حسابٌ آخر أصلاً: لا يقع إلّا لحسابٍ يتيمٍ فُكّ ربطُه بتيليجرام ثمّ أُنشئ لمعرّفه
    -- حسابٌ جديدٌ بالدالّة الجديدة قبل هذه الهجرة. اليتيمُ يُحيَّد بعنوانٍ فريدٍ على `.invalid` (جزءٌ من
    -- معرّفه) — فلا يبقى على النطاق القديم، ولا تسقط الهجرةُ كلُّها لأجله. ويُعدّ في جدول النتيجة.
    UPDATE _v1733_mail m
       SET new_email = regexp_replace(m.new_email, '@', '.dup-' || left(replace(m.id::text, '-', ''), 8) || '@')
     WHERE EXISTS (SELECT 1 FROM auth.users au
                    WHERE lower(au.email::text) = lower(m.new_email) AND au.id <> m.id);
    GET DIAGNOSTICS v_clash = ROW_COUNT;
    IF EXISTS (SELECT 1 FROM _v1733_mail m
                 JOIN auth.users au ON lower(au.email::text) = lower(m.new_email) AND au.id <> m.id)
       OR (SELECT count(*) FROM _v1733_mail) <> (SELECT count(DISTINCT lower(new_email)) FROM _v1733_mail) THEN
        RAISE EXCEPTION '🔴 v17.33: عنوانٌ جديدٌ ما زال يصطدم بعنوانٍ قائم بعد التحييد. لم يتغيّر شيء.';
    END IF;

    -- 🪤 لا يُعدّ هنا «كم حساباً طُلب له رابطُ استعادة»: دخولُ تيليجرام نفسُه (`generateLink` بنوع
    --    magiclink) يختم `recovery_sent_at` ويكتب `user_recovery_requested` في سجلّ GoTrue عند كلّ
    --    دخول (قِيس على GoTrue حقيقيّ)، فالعدُّ إنذارٌ كاذبٌ لكلّ مستخدم تيليجرام. والدليلُ الصادق على
    --    رسالةٍ خرجت إلى النطاق القديم هو سجلُّ مزوّد البريد وحده.

    -- كلُّ رمزٍ معلَّقٍ لهذه الحسابات يُبطَل: رابطٌ أُرسل إلى النطاق القديم لا يفتح شيئاً بعد اليوم
    UPDATE auth.users au
       SET email                      = m.new_email,
           raw_user_meta_data         = CASE WHEN lower(au.raw_user_meta_data->>'email') = lower(m.old_email)
                                             THEN jsonb_set(au.raw_user_meta_data, '{email}', to_jsonb(m.new_email))
                                             ELSE au.raw_user_meta_data END,
           recovery_token             = '',
           confirmation_token         = '',
           email_change_token_new     = '',
           email_change_token_current = '',
           reauthentication_token     = '',
           email_change               = ''
      FROM _v1733_mail m
     WHERE au.id = m.id;
    GET DIAGNOSTICS v_auth = ROW_COUNT;

    IF to_regclass('auth.one_time_tokens') IS NOT NULL THEN
        EXECUTE 'DELETE FROM auth.one_time_tokens t USING _v1733_mail m WHERE t.user_id = m.id';
        GET DIAGNOSTICS v_tok = ROW_COUNT;
    END IF;
    IF to_regclass('auth.flow_state') IS NOT NULL THEN
        EXECUTE 'DELETE FROM auth.flow_state f USING _v1733_mail m WHERE f.user_id = m.id';
        GET DIAGNOSTICS v_tok2 = ROW_COUNT;
    END IF;

    UPDATE auth.identities i
       SET identity_data = jsonb_set(i.identity_data, '{email}', to_jsonb(m.new_email)),
           provider_id   = CASE WHEN lower(i.provider_id) = lower(m.old_email) THEN m.new_email ELSE i.provider_id END
      FROM _v1733_mail m
     WHERE i.user_id = m.id
       AND lower(i.identity_data->>'email') = lower(m.old_email);
    GET DIAGNOSTICS v_ident = ROW_COUNT;

    -- الصفُّ العامّ: مشغّلُ `on_auth_user_updated` ينقل البريدَ المؤكَّد، وهذا يلتقط ما لم ينقله —
    -- بعنوان المصادقة نفسِه أوّلاً (الدخولُ بالجوّال يقرأ الصفَّ العامّ)، ثمّ صفٌّ بلا حساب مصادقة.
    UPDATE public.users u
       SET email = m.new_email
      FROM _v1733_mail m
     WHERE u.id = m.id::text AND lower(u.email) = lower(m.old_email);
    GET DIAGNOSTICS v_pub = ROW_COUNT;
    UPDATE public.users u
       SET email = regexp_replace(u.email, 'taki\.app$', 'taki.invalid', 'i')
     WHERE u.email ~* '@(telegram\.)?taki\.app$';
    GET DIAGNOSTICS v_pub2 = ROW_COUNT;
    v_pub := v_pub + v_pub2;

    DELETE FROM public.email_outbox o
     WHERE o.status = 'pending' AND o.to_email ~* '@(telegram\.)?taki\.app$';
    GET DIAGNOSTICS v_out = ROW_COUNT;

    UPDATE _v1733_mail_stats
       SET moved = v_auth, identities = v_ident, public_rows = v_pub, outbox_dropped = v_out,
           tokens_killed = v_tok + v_tok2, clashes = v_clash;

    IF EXISTS (SELECT 1 FROM auth.users WHERE email ~* '@(telegram\.)?taki\.app$')
       OR EXISTS (SELECT 1 FROM auth.identities WHERE email ~* '@(telegram\.)?taki\.app$'
                                                   OR provider_id ~* '@(telegram\.)?taki\.app$')
       OR EXISTS (SELECT 1 FROM public.users WHERE email ~* '@(telegram\.)?taki\.app$')
       OR EXISTS (SELECT 1 FROM public.email_outbox WHERE status = 'pending' AND to_email ~* '@(telegram\.)?taki\.app$') THEN
        RAISE EXCEPTION '🔴 v17.33: بقي عنوانٌ على taki.app بعد النقل';
    END IF;
    -- كلُّ حسابٍ نُقل ما زال صفُّه العامُّ يحمل بريدَ المصادقة نفسَه (الدخولُ بالجوّال يقرأ الصفَّ العامّ)
    IF EXISTS (SELECT 1 FROM _v1733_mail m
                 JOIN public.users u ON u.id = m.id::text
                WHERE NULLIF(u.email, '') IS NOT NULL AND lower(u.email) <> lower(m.new_email)
                  AND lower(u.email) = lower(m.old_email)) THEN
        RAISE EXCEPTION '🔴 v17.33: صفٌّ عامٌّ بقي على العنوان القديم';
    END IF;
    RAISE NOTICE '✅ البريدُ المصطنع: نُقل % حساباً · % هويّة · % صفّاً عامّاً · حُذف من الطابور % · أُبطل % رمزاً',
        v_auth, v_ident, v_pub, v_out, v_tok + v_tok2;
END
$mail$;

-- ⑨ تحقّقٌ أخير — يرفع استثناءً فلا يُثبَّت شيءٌ ناقص
DO $verify$
DECLARE v_n int;
BEGIN
    SELECT count(*) INTO v_n FROM public.sellers_public sp
     WHERE sp.id IN (SELECT id FROM public.users WHERE user_type = 'admin');
    IF v_n <> 0 THEN RAISE EXCEPTION '🔴 v17.33: حسابُ إدارةٍ ما زال في الدليل العامّ (%)', v_n; END IF;

    IF (SELECT count(*) FROM public.sellers_public sp
         WHERE sp.id NOT IN (SELECT id FROM public.users WHERE user_type = 'admin'))
       IS DISTINCT FROM (SELECT merchant_stores FROM _v1733_before) THEN
        RAISE EXCEPTION '🔴 v17.33: عددُ متاجر التجّار في الدليل تغيّر — لا يجوز أن يمسّهم شيء';
    END IF;

    SELECT count(*) INTO v_n FROM public.deals d
     WHERE d.status = 'active' AND d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin');
    IF v_n <> 0 THEN RAISE EXCEPTION '🔴 v17.33: عرضٌ منشورٌ ما زال لحساب إدارة (%)', v_n; END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                    WHERE t.tgrelid = 'public.deals'::regclass AND t.tgname = 'tr_a9_guard_admin_not_merchant'
                      AND t.tgenabled = 'O' AND NOT t.tgisinternal
                      AND t.tgfoid = 'public.taki_guard_admin_not_merchant()'::regprocedure) THEN
        RAISE EXCEPTION '🔴 v17.33: حارسُ النشر غيرُ موصولٍ بالعروض';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                    WHERE t.tgrelid = 'public.users'::regclass AND t.tgname = 'tr_guard_admin_has_no_live_deals'
                      AND t.tgenabled = 'O' AND NOT t.tgisinternal
                      AND t.tgfoid = 'public.taki_guard_admin_has_no_live_deals()'::regprocedure) THEN
        RAISE EXCEPTION '🔴 v17.33: حارسُ التحويل إلى الإدارة غيرُ موصولٍ بالحسابات';
    END IF;
    IF has_function_privilege('anon', 'public.taki_guard_admin_not_merchant()', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.taki_guard_admin_not_merchant()', 'EXECUTE')
       OR has_function_privilege('anon', 'public.taki_guard_admin_has_no_live_deals()', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.taki_guard_admin_has_no_live_deals()', 'EXECUTE') THEN
        RAISE EXCEPTION '🔴 v17.33: دالّةُ حارسٍ قابلةٌ للنداء من الزائر';
    END IF;
    -- قراءةُ الرعاة كما كانت قبل الهجرة (منحاً وسياساتٍ): التطبيقُ المنشور يقرأ الجدولَ مباشرةً
    IF has_table_privilege('anon', 'public.sponsors', 'SELECT')
       IS DISTINCT FROM (SELECT anon_reads_sponsors FROM _v1733_before)
       OR (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.sponsors'::regclass)
          IS DISTINCT FROM (SELECT sponsor_policies FROM _v1733_before) THEN
        RAISE EXCEPTION '🔴 v17.33: منحُ قراءة الرعاة أو سياساتُهم تغيّرت — لا يجوز أن يمسّها شيءٌ هنا';
    END IF;

    -- متجرُ الإدارة: لا صفَّ له في الجداول الأربعة، ولا رقمَ جوّالٍ لحساب الأدمن الأعلى
    SELECT (SELECT count(*) FROM public.sponsors s
             WHERE s.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin'))
         + (SELECT count(*) FROM public.store_branches x
             WHERE x.merchant_id IN (SELECT id FROM public.users WHERE user_type = 'admin'))
      INTO v_n;
    IF v_n <> 0 THEN RAISE EXCEPTION '🔴 v17.33: بقي لمتجر الإدارة صفٌّ في الرعاة أو الفروع (%)', v_n; END IF;
    IF to_regclass('public.sponsorships') IS NOT NULL THEN
        SELECT count(*) INTO v_n FROM public.sponsorships x
         WHERE x.merchant_id IN (SELECT id FROM public.users WHERE user_type = 'admin')
            OR x.deal_id IN (SELECT d.id FROM public.deals d
                              WHERE d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin'));
        IF v_n <> 0 THEN RAISE EXCEPTION '🔴 v17.33: بقيت رعايةُ عرضٍ تتّصل بحساب إدارة (%)', v_n; END IF;
    END IF;
    IF to_regclass('public.pinned_stores') IS NOT NULL THEN
        SELECT count(*) INTO v_n FROM public.pinned_stores x
         WHERE x.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin');
        IF v_n <> 0 THEN RAISE EXCEPTION '🔴 v17.33: بقي لمتجر الإدارة تثبيت (%)', v_n; END IF;
    END IF;

    SELECT count(*) INTO v_n FROM public.banners b
     WHERE b.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin')
        OR b.deal_id IN (SELECT d.id FROM public.deals d
                          WHERE d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin'));
    IF v_n <> 0 THEN RAISE EXCEPTION '🔴 v17.33: بقي بانرٌ يشير إلى حساب إدارةٍ أو إلى عرضٍ من عروضه (%)', v_n; END IF;

    -- البانرات — أمرُ ناصر (٢٣ ديسمبر ٢٠٢٦): لا يتغيّر في أيّ بانرٍ شيءٌ سوى الوجهة التي كانت تقود إلى
    -- الإدارة. يُقاس هنا، في آخر كتلةٍ تُنفَّذ قبل التثبيت: كتابةٌ في البانرات تقع قبل هذا الموضع — أينما
    -- كانت — تُسقط الهجرةَ كلَّها. المراجعُ الثلاثة أُخذت في ④ تحت القفل وقبل أيّ تغيير: عددُ ما كان يشير
    -- إلى الإدارة · بصمةُ كلّ الأعمدة عدا الوجهتين · وبصمةُ الوجهات كما يجب أن تصير.
    IF (SELECT count(*) FROM _v1733_banners) IS DISTINCT FROM (SELECT admin_banners FROM _v1733_banner_ref) THEN
        RAISE EXCEPTION '🔴 v17.33: التُقط من البانرات (%) غيرُ ما كان يشير إلى الإدارة قبل أيّ تغيير (%)',
            (SELECT count(*) FROM _v1733_banners), (SELECT admin_banners FROM _v1733_banner_ref);
    END IF;
    IF (SELECT md5(COALESCE(string_agg((to_jsonb(b) - 'store_id' - 'deal_id')::text, E'\n' ORDER BY b.id), ''))
          FROM public.banners b)
       IS DISTINCT FROM (SELECT rest_md5 FROM _v1733_banner_ref) THEN
        RAISE EXCEPTION '🔴 v17.33: تغيّر في بانرٍ شيءٌ غيرُ وجهته (ظهورُه · صورتُه · مدّتُه · ترتيبُه · رابطُه) أو حُذف بانر — لا يجوز أن يمسّه شيء';
    END IF;
    IF (SELECT md5(COALESCE(string_agg(b.id::text || '|' || COALESCE(b.store_id, '') || '|' || COALESCE(b.deal_id, ''),
                                       E'\n' ORDER BY b.id), ''))
          FROM public.banners b)
       IS DISTINCT FROM (SELECT ptr_want_md5 FROM _v1733_banner_ref) THEN
        RAISE EXCEPTION '🔴 v17.33: وجهاتُ البانرات ليست ما يجب — يُفرَّغ ما كان يقود إلى الإدارة وحده، ووجهةُ التاجر تبقى';
    END IF;
    -- ونسخةُ الاسترجاع تحمل لكلّ بانرٍ التُقط ما كان عليه قبل أيّ تغيير (وجهتاه وظهورُه) — لا ما صار إليه
    SELECT count(*) INTO v_n
      FROM _v1733_banners o
     WHERE NOT EXISTS (SELECT 1 FROM public.taki_restore_copies c
                        WHERE c.source = 'v17.33' AND c.created_at = now() AND c.kind = 'banner'
                          AND c.owner_id = o.owner_id
                          AND c.payload = jsonb_build_object('id', o.id, 'store_id', o.store_id,
                                                             'deal_id', o.deal_id, 'is_active', o.is_active));
    IF v_n <> 0 THEN RAISE EXCEPTION '🔴 v17.33: نسخةُ الاسترجاع لا تحمل ما كان عليه % بانراً قبل التغيير', v_n; END IF;

    SELECT count(*) INTO v_n
      FROM public.users u
      LEFT JOIN public.store_profiles sp ON sp.store_id = u.id
      LEFT JOIN auth.users au ON au.id::text = u.id
     WHERE u.user_type = 'admin' AND COALESCE(u.is_super_admin, false)
       AND (u.phone IS NOT NULL OR u.contact_phone IS NOT NULL OR sp.phone IS NOT NULL
            OR COALESCE(au.raw_user_meta_data ?| ARRAY['phone', 'contact_phone'], false));
    IF v_n <> 0 THEN RAISE EXCEPTION '🔴 v17.33: بقي رقمُ جوّالٍ على حساب أدمن أعلى أو بطاقةِ متجره (%)', v_n; END IF;

    -- نسخةُ الاسترجاع مغلقة: حمايةُ الصفوف مفعَّلة بلا سياسة، ولا منحَ للزائر ولا للمسجَّل ولا لدور الخدمة
    IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.taki_restore_copies'::regclass)
       OR EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.taki_restore_copies'::regclass) THEN
        RAISE EXCEPTION '🔴 v17.33: نسخةُ الاسترجاع بلا حماية صفوف، أو عليها سياسةٌ تفتحها';
    END IF;
    SELECT count(*) INTO v_n
      FROM (VALUES ('anon'), ('authenticated'), ('service_role')) r(role)
      CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(priv)
     WHERE has_table_privilege(r.role, 'public.taki_restore_copies', p.priv);
    IF v_n <> 0 THEN RAISE EXCEPTION '🔴 v17.33: نسخةُ الاسترجاع عليها % منحاً لدورٍ عامّ', v_n; END IF;
    IF EXISTS (SELECT 1 FROM information_schema.column_privileges
                WHERE table_schema = 'public' AND table_name = 'taki_restore_copies'
                  AND grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC')) THEN
        RAISE EXCEPTION '🔴 v17.33: نسخةُ الاسترجاع عليها منحُ عمودٍ لدورٍ عامّ';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                    WHERE t.tgrelid = 'public.users'::regclass AND t.tgname = 'tr_zz_drop_restore_copies_on_anon'
                      AND t.tgenabled = 'O' AND NOT t.tgisinternal
                      AND t.tgfoid = 'public.taki_drop_restore_copies_on_anon()'::regprocedure) THEN
        RAISE EXCEPTION '🔴 v17.33: مشغّلُ محو نسخة الاسترجاع عند التجهيل غيرُ موصول';
    END IF;
    IF has_function_privilege('anon', 'public.taki_drop_restore_copies_on_anon()', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.taki_drop_restore_copies_on_anon()', 'EXECUTE') THEN
        RAISE EXCEPTION '🔴 v17.33: دالّةُ محو نسخة الاسترجاع قابلةٌ للنداء من الزائر';
    END IF;
END
$verify$;

NOTIFY pgrst, 'reload schema';

-- ⑩ النتيجة — أوّلُ سطرٍ اسمُ الخادم. والأرقامُ عدّاتٌ بلا هويّة.
SELECT 'الخادم' AS "البند",
       COALESCE(host(inet_server_addr()), 'محلّي/مقبس') || ' · ' || current_database()
       || ' · PostgreSQL ' || current_setting('server_version') AS "الحالة"
UNION ALL
SELECT 'ليس مختبرَ طوكيو',
       CASE WHEN obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382'
            THEN '❌' ELSE '✅' END
UNION ALL
SELECT 'حساباتُ الإدارة في الدليل العامّ (كانت ' || (SELECT admin_in_dir FROM _v1733_before) || ')',
       CASE WHEN (SELECT count(*) FROM public.sellers_public sp
                   WHERE sp.id IN (SELECT id FROM public.users WHERE user_type = 'admin')) = 0
            THEN '✅ صفر' ELSE '❌' END
UNION ALL
SELECT 'متاجرُ التجّار في الدليل (قبل ← بعد، ويجب أن يتساويا)',
       (SELECT merchant_stores FROM _v1733_before)::text || ' ← '
       || (SELECT count(*) FROM public.sellers_public)::text
UNION ALL
SELECT 'عروضُ حسابات الإدارة المنشورة (كانت ' || (SELECT admin_live_deals FROM _v1733_before) || ')',
       CASE WHEN (SELECT count(*) FROM public.deals d
                   WHERE d.status = 'active'
                     AND d.store_id IN (SELECT id FROM public.users WHERE user_type = 'admin')) = 0
            THEN '✅ صفر' ELSE '❌' END
UNION ALL
SELECT 'عروضُ الإدارة في هذا التشغيل: حُذفت · منها نهائياً · بقي محذوفاً مع طلباته · أُطفئ تكرارُه اليوميّ',
       (SELECT soft_deleted::text || ' · ' || hard_deleted::text || ' · ' || kept::text || ' · ' || windows_off::text
          FROM _v1733_deals)
UNION ALL
SELECT 'طلباتٌ مفتوحةٌ على عروض الإدارة المحذوفة (تبقى لأصحابها حتى تنتهي مهلتُها — للعلم)',
       (SELECT open_bookings FROM _v1733_deals)::text
UNION ALL
SELECT 'عروضٌ ما زالت تخالف قاعدةَ v17.25 (يجب أن تكون صفراً لتُشغَّل هجرتُها)',
       (SELECT count(*)::text FROM public.deals d
         WHERE jsonb_typeof(d.daily_windows) = 'object'
           AND COALESCE((d.daily_windows->>'enabled')::boolean, false)
           AND d.expiry_type IS DISTINCT FROM 'duration'
           AND d.expiry_type IS DISTINCT FROM 'date')
UNION ALL
SELECT 'حارسُ النشر: حسابُ الإدارة لا ينشر عرضاً',
       CASE WHEN EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.deals'::regclass
                          AND tgname = 'tr_a9_guard_admin_not_merchant' AND tgenabled = 'O')
            THEN '✅' ELSE '❌' END
UNION ALL
SELECT 'حارسُ الحسابات: لا يُحوَّل إلى الإدارة متجرٌ له عروضٌ منشورة',
       CASE WHEN EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.users'::regclass
                          AND tgname = 'tr_guard_admin_has_no_live_deals' AND tgenabled = 'O')
            THEN '✅' ELSE '❌' END
UNION ALL
SELECT 'سؤالُ البوتين «هل أنشر؟» يقول للإدارة: ليس حسابَ تاجر',
       (SELECT CASE state WHEN 'replaced' THEN '✅ استُبدلت' WHEN 'already' THEN '✅ على الجديد أصلاً'
                          WHEN 'drift' THEN '⚠️ جسمُها الحيّ غيرُ متوقَّع — تُركت (المشغّلُ يحرس)'
                          ELSE '⚠️ غيرُ موجودة' END
          FROM _v1733_fn WHERE name = 'taki_publish_block')
UNION ALL
SELECT 'رعاةُ التجّار النشطون (قبل ← بعد، ويجب أن يتساويا)',
       (SELECT merchant_sponsors FROM _v1733_before)::text || ' ← '
       || (SELECT count(*) FROM public.sponsors WHERE is_active)::text
UNION ALL
SELECT 'أُزيل من متجر الإدارة: رعاية · رعاياتُ عروض · تثبيت · فروع',
       (SELECT sponsors::text || ' · ' || sponsorships::text || ' · ' || pins::text || ' · ' || branches::text
          FROM _v1733_public)
UNION ALL
SELECT 'بانراتٌ كانت تقود إلى متجر الإدارة أو عرضٍ من عروضه: بقيت كما هي وأُفرغت وجهتُها وحدها في هذا التشغيل',
       (SELECT banners::text FROM _v1733_public)
UNION ALL
SELECT 'البانراتُ المنشورة (قبل ← بعد، ويجب أن يتساويا: لا يُطفأ بانر)',
       (SELECT active_banners FROM _v1733_banner_ref)::text || ' ← '
       || (SELECT count(*) FROM public.banners WHERE is_active)::text
UNION ALL
SELECT 'عناوينُ البانرات التي أُفرغت وجهتُها في هذا التشغيل (تُعاد وجهتُها من لوحة المدير ← الأدوات ← البانرات)',
       COALESCE((SELECT string_agg(COALESCE(NULLIF(btrim(b.title_ar), ''), NULLIF(btrim(b.title_en), ''),
                                            'بلا عنوان — ترتيبُه ' || COALESCE(b.display_order::text, '؟')),
                                   ' · ' ORDER BY b.display_order, b.id)
                   FROM _v1733_banners o
                   JOIN public.banners b ON b.id = o.id), '— لا شيء')
UNION ALL
SELECT 'بانراتٌ رابطُها (target_url) يحمل معرّفَ حساب إدارة — للعلم: الرابطُ يبقى كما كُتب، ويُعدَّل من اللوحة',
       (SELECT count(*)::text FROM public.banners b
         WHERE EXISTS (SELECT 1 FROM public.users a
                        WHERE a.user_type = 'admin' AND position(a.id IN COALESCE(b.target_url, '')) > 0))
UNION ALL
SELECT 'فروعُ التجّار (قبل ← بعد، ويجب أن يتساويا)',
       (SELECT merchant_branches FROM _v1733_before)::text || ' ← '
       || (SELECT count(*) FROM public.store_branches)::text
UNION ALL
SELECT 'أرقامُ جوّالٍ مُحيت في هذا التشغيل: حسابُ الأدمن الأعلى · بطاقةُ متجره (وكان له رقمٌ: '
       || (SELECT admin_phones FROM _v1733_before) || ')',
       (SELECT user_phones::text || ' · ' || profile_phones::text FROM _v1733_public)
UNION ALL
SELECT 'حسابُ الأدمن الأعلى بلا رقم جوّالٍ الآن (الحساب · رقمُ التواصل · بطاقةُ المتجر)',
       CASE WHEN NOT EXISTS (SELECT 1 FROM public.users u
                               LEFT JOIN public.store_profiles sp ON sp.store_id = u.id
                              WHERE u.user_type = 'admin' AND COALESCE(u.is_super_admin, false)
                                AND (u.phone IS NOT NULL OR u.contact_phone IS NOT NULL OR sp.phone IS NOT NULL))
            THEN '✅' ELSE '❌' END
UNION ALL
SELECT 'نسخةُ الاسترجاع: صفوفٌ حُفظت في هذا التشغيل · مجموعُ ما فيها من v17.33',
       (SELECT count(*) FILTER (WHERE created_at = now())::text || ' · ' || count(*)::text
          FROM public.taki_restore_copies WHERE source = 'v17.33')
UNION ALL
SELECT 'نسخةُ الاسترجاع مغلقة: لا يقرؤها زائرٌ ولا مسجَّلٌ ولا دورُ الخدمة',
       CASE WHEN NOT has_table_privilege('anon', 'public.taki_restore_copies', 'SELECT')
             AND NOT has_table_privilege('authenticated', 'public.taki_restore_copies', 'SELECT')
             AND NOT has_table_privilege('service_role', 'public.taki_restore_copies', 'SELECT')
             AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.taki_restore_copies'::regclass)
            THEN '✅' ELSE '❌' END
UNION ALL
SELECT 'الزائرُ يقرأ جدولَ الرعاة (تطبيقُ v17.23 يقرؤه مباشرةً) — لم يتغيّر بالهجرة',
       CASE WHEN has_table_privilege('anon', 'public.sponsors', 'SELECT') THEN '✅ يقرأ'
            ELSE '⚠️ لا يقرأ — وكان كذلك قبل الهجرة' END
UNION ALL
SELECT 'عناوينُ بريدٍ على نطاق taki.app (كانت ' || (SELECT foreign_mail FROM _v1733_before) || ')',
       CASE WHEN NOT EXISTS (SELECT 1 FROM auth.users WHERE email ~* '@(telegram\.)?taki\.app$')
             AND NOT EXISTS (SELECT 1 FROM public.users WHERE email ~* '@(telegram\.)?taki\.app$')
            THEN '✅ صفر' ELSE '❌' END
UNION ALL
SELECT 'حساباتٌ نُقل بريدُها إلى .invalid · هويّات · رموزٌ معلَّقةٌ أُبطلت · رسائلُ حُذفت من الطابور',
       (SELECT moved::text || ' · ' || identities::text || ' · ' || tokens_killed::text || ' · ' || outbox_dropped::text
          FROM _v1733_mail_stats)
UNION ALL
SELECT 'حساباتٌ يتيمةٌ حُيّد عنوانُها لتعارضه مع حسابٍ قائم (المتوقَّع صفر)',
       (SELECT CASE WHEN clashes = 0 THEN '✅ صفر' ELSE '⚠️ ' || clashes::text END FROM _v1733_mail_stats)
UNION ALL
SELECT 'طابورُ البريد لا يُدرج رسالةً إلى .invalid',
       (SELECT CASE state WHEN 'replaced' THEN '✅ استُبدلت' WHEN 'already' THEN '✅ على الجديد أصلاً'
                          WHEN 'drift' THEN '⚠️ جسمُها الحيّ غيرُ متوقَّع — تُركت'
                          ELSE '⚠️ غيرُ موجودة' END
          FROM _v1733_fn WHERE name = 'taki_queue_email')
UNION ALL
SELECT 'حساباتُ الإدارة · منها أدمن أعلى',
       (SELECT count(*)::text || ' · ' || count(*) FILTER (WHERE COALESCE(is_super_admin, false))::text
          FROM public.users WHERE user_type = 'admin');

COMMIT;
