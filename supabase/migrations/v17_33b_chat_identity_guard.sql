\set ON_ERROR_STOP on
-- ══════════════════════════════════════════════════════════════════
-- v17.33b — هويّةُ المحادثة يكتبها الخادمُ وحده
-- ══════════════════════════════════════════════════════════════════
-- ثغرةٌ وُجدت عند مراجعة دخول تيليجرام (٢٣ ديسمبر ٢٠٢٦) وقِيست بالتنفيذ قبل علاجها:
--
--   سياسةُ `users_update_admin` تأذن لكلّ مستخدمٍ بتعديل صفّه، وما من حارسٍ على الأعمدة الثلاثة
--   `telegram_id` · `telegram_chat_id` · `whatsapp_chat_id`. فكان أيُّ حسابٍ مسجَّلٍ يكتب في صفّه
--   — بطلبٍ واحدٍ إلى واجهة البيانات — معرّفَ تيليجرام أو رقمَ واتساب لشخصٍ آخر:
--     · دالّةُ الحافة `telegram-auth` تجد الحسابَ بـ`telegram_id`. فمن لم يربط حسابَه بعدُ وفتح
--       تاكي من تيليجرام دخل حسابَ من سبقه إلى معرّفه، وكلُّ ما يكتبه هناك يقرؤه صاحبُ الحساب.
--     · والبوتان يعرفان صاحبَ الرسالة بالعمودين نفسيهما (`_bot_uid`).
--     · وإشعاراتُ الحساب تُرسل إلى المحادثة المكتوبة: رقمُ واتساب لم يطلب شيئاً يصله ما يُرسَل.
--
-- العلاج: مشغّلان على `public.users` يرفضان أيَّ تغييرٍ في الأعمدة الثلاثة إلّا من الخادم.
--   والخادمُ هنا ثلاثةٌ لا غير، وهم كلُّ من يكتبها اليوم (قِيس في نصوص الدوالّ الحيّة):
--     · دوالُّ الربط بصلاحيّة مالكها — `bot_consume_link_token` · `bot_touch_chat` · `bot_unlink` ·
--       `bot_verify_link_code` · `purge_expired_accounts` — وهي تتحقّق من سرّ البوت قبل الكتابة.
--     · دورُ الخدمة: دالّةُ الحافة `telegram-auth` (تتحقّق من توقيع تيليجرام قبل الكتابة).
--     · مالكُ القاعدة: الكرون والهجرات.
--   والموقعُ والتطبيقُ لا يكتبان هذه الأعمدة في أيّ موضع (قِيس: صفرُ ذكرٍ لها في `src`)، فلا
--   يتغيّر على أيّ مستخدمٍ شيء.
--
-- 🪤 دالّةُ الحارس بصلاحيّة المنادي (`INVOKER`) عمداً، كأختها `tr_guard_user_privileges`: بها يكون
--    `current_user` مالكَ الدالّة حين تكتب دالّةُ ربطٍ، و`authenticated` حين يكتب المتصفّح. ولو
--    كانت بصلاحيّة المالك لصار الشرطُ صادقاً في كلّ نداءٍ ولم يمنع أحداً (درس v14.93).
-- 🪤 و`taki_is_system_caller()` لا تصلح هنا: البوتان يصلان بمفتاح الزائر وسرٍّ في الترويسة، فهي
--    تقول عنهما «ليس نظاماً» — والذي يأذن لهما أنّ الكتابةَ تجري داخل دالّةٍ يملكها المالك.
-- 🪤 والشرطُ في `WHEN` على تغيّر القيمة لا على ورود العمود في الجملة: حفظٌ يُعيد القيمةَ نفسَها
--    يمرّ، وتغييرٌ يُحدثه مشغّلٌ سابقٌ يُرى.
-- 🪤 والفحصُ تجربةٌ حقيقيّة داخل المعاملة لا قراءةٌ للفهرس وحده، وتُجرى مرّتين — قبل الحارس
--    وبعده — بالدالّتين المؤقّتتين نفسيهما: كتابةُ المسجَّل في صفّه (كانت تمرّ ⇒ تُرفض)، وكتابةُ
--    دور الخدمة ودالّةِ ربطٍ يناديها دورُ الزائر (كانت تمرّ ⇒ تبقى تمرّ). فما يُقاس هو أثرُ
--    الحارس وحده: طريقٌ شرعيٌّ كان يعمل ثمّ توقّف ⇒ ترفض الهجرةُ ولا يُثبَّت شيء. وكلُّ تجربةٍ
--    في معاملةٍ فرعيّةٍ تُلغى دائماً، فلا يتغيّر صفّ.
-- 🪤 لا يُضاف فهرسٌ فريد: `users_telegram_id_key` قائمٌ منذ قبل، ورقمُ واتساب لا يكتبه بعد اليوم
--    إلّا دالّةٌ تُفرغه من غير صاحبه أوّلاً. وعددُ المكرَّر يُطبع في جدول النتيجة للعلم.
-- 🪤 `\set ON_ERROR_STOP on` أوّلُ سطر: بدونه يطبع psql خطأَ الحارس ثمّ يُكمل ويُثبّت.
-- ══════════════════════════════════════════════════════════════════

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

-- ② فحصٌ قبل أيّ تغيير
CREATE TEMP TABLE _v1733b ON COMMIT DROP AS
SELECT 0::int AS writers,
       NULL::text AS hole_before, NULL::text AS hole_after,
       NULL::text AS service_before, NULL::text AS service_after,
       NULL::text AS definer_before, NULL::text AS definer_after;

DO $pre$
DECLARE
    v_n   int;
    v_bad text;
BEGIN
    SELECT count(*) INTO v_n
      FROM information_schema.columns c
     WHERE c.table_schema = 'public' AND c.table_name = 'users'
       AND (c.column_name, c.data_type) IN (('telegram_id', 'bigint'), ('telegram_chat_id', 'bigint'),
                                             ('whatsapp_chat_id', 'text'));
    IF v_n <> 3 THEN
        RAISE EXCEPTION '🔴 v17.33b: أعمدةُ هويّة المحادثة ليست كما يُتوقَّع (%/3) — لم يُغيَّر شيء', v_n;
    END IF;

    SELECT count(*) INTO v_n FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role');
    IF v_n <> 3 THEN
        RAISE EXCEPTION '🔴 v17.33b: أدوارُ الواجهة الثلاثة ليست كلُّها قائمة (%/3) — لم يُغيَّر شيء', v_n;
    END IF;

    -- كلُّ دالّةٍ تكتب الأعمدةَ الثلاثة يجب أن تعمل بصلاحيّة مالكٍ يأذن له الحارس — وإلّا كسرها.
    -- (التعليقاتُ تُنزع أوّلاً، والشرطُ على جزء `SET` وحده: `WHERE telegram_id = …` قراءةٌ لا كتابة.)
    SELECT count(*),
           string_agg(p.oid::regprocedure::text || ' [' || r.rolname
                      || CASE WHEN p.prosecdef THEN '' ELSE ' · بصلاحيّة المنادي' END || ']', ' · ')
             FILTER (WHERE NOT (p.prosecdef AND r.rolname IN ('postgres', 'supabase_admin')))
      INTO v_n, v_bad
      FROM pg_proc p
      JOIN pg_roles r ON r.oid = p.proowner
     WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
       AND (   regexp_replace(p.prosrc, '--[^\n]*', '', 'g')
                 ~* 'update\s+(public\.)?users\s+(as\s+)?(\w+\s+)?set\s((?!\mwhere\M)[^;])*\m(telegram_id|telegram_chat_id|whatsapp_chat_id)\s*='
            OR regexp_replace(p.prosrc, '--[^\n]*', '', 'g')
                 ~* 'insert\s+into\s+(public\.)?users\s*\([^)]*\m(telegram_id|telegram_chat_id|whatsapp_chat_id)\M');
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION '🔴 v17.33b: دالّةٌ تكتب هويّةَ المحادثة ولا يأذن لها الحارس: % — لم يُغيَّر شيء', v_bad;
    END IF;
    UPDATE _v1733b SET writers = v_n;
END
$pre$;

-- التجربتان — دالّتان مؤقّتتان تُناديان قبل الحارس وبعده. كلُّ كتابةٍ في معاملةٍ فرعيّةٍ تُختم
-- باستثناءٍ دائماً (`TAKI_PROBE_DONE`)، فلا يبقى من التجربة أثر.

-- ⓐ كتابةُ المسجَّل في صفّه: أربعُ جمل (الأعمدةُ الثلاثة، والتفريغ). تُعيد «refused:N passed:N»،
--    أو ترفع إن لم تبلغ التجربةُ الصفَّ أو رُفضت بغير الحارس (فلا يُبنى حكمٌ على تجربةٍ لم تُجرَ).
CREATE FUNCTION pg_temp.v1733b_hole() RETURNS text
LANGUAGE plpgsql
AS $f$
DECLARE
    v_id      text;
    v_stmt    text;
    v_msg     text;
    v_rows    int;
    v_refused int := 0;
    v_passed  int := 0;
BEGIN
    SELECT u.id INTO v_id
      FROM public.users u
     WHERE u.id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       AND u.user_type IN ('buyer', 'seller') AND u.deleted_at IS NULL
     ORDER BY (u.user_type = 'buyer') DESC, (u.telegram_id IS NOT NULL) DESC, u.created_at
     LIMIT 1;
    IF v_id IS NULL THEN
        RAISE EXCEPTION '🔴 v17.33b: لا حسابَ تُجرى عليه التجربة — لا يُثبَّت حارسٌ لم يُقَس';
    END IF;

    FOREACH v_stmt IN ARRAY ARRAY[
        'UPDATE public.users SET telegram_id = -17330 WHERE id = $1',
        'UPDATE public.users SET telegram_chat_id = -17330 WHERE id = $1',
        'UPDATE public.users SET whatsapp_chat_id = ''v1733b-probe@c.us'' WHERE id = $1',
        'UPDATE public.users SET telegram_id = NULL, telegram_chat_id = -17331 WHERE id = $1'
    ] LOOP
        BEGIN
            SET LOCAL ROLE authenticated;
            PERFORM set_config('request.jwt.claim.sub', v_id, true);
            PERFORM set_config('request.jwt.claims',
                               json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
            EXECUTE v_stmt USING v_id;
            GET DIAGNOSTICS v_rows = ROW_COUNT;
            RAISE EXCEPTION 'TAKI_PROBE_DONE:%', v_rows USING ERRCODE = 'P0001';
        EXCEPTION
            WHEN insufficient_privilege THEN
                GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
                IF v_msg = 'forbidden: chat identity is server-managed' THEN
                    v_refused := v_refused + 1;
                ELSE
                    RAISE EXCEPTION '🔴 v17.33b: التجربةُ رُفضت بغير الحارس: %', v_msg;
                END IF;
            WHEN raise_exception THEN
                GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
                IF v_msg = 'TAKI_PROBE_DONE:1' THEN
                    v_passed := v_passed + 1;
                ELSIF v_msg = 'TAKI_PROBE_DONE:0' THEN
                    RAISE EXCEPTION '🔴 v17.33b: التجربةُ لم تبلغ الصفّ (صفرُ صفوف) — لا يُثبَّت حارسٌ لم يُقَس';
                ELSE
                    RAISE;
                END IF;
        END;
    END LOOP;
    RETURN 'refused:' || v_refused || ' passed:' || v_passed;
END
$f$;

-- ⓑ الطريقان الشرعيّان: دورُ الخدمة يكتب في الصفّ (دالّةُ الحافة)، ودالّةُ ربطٍ يناديها دورُ الزائر
--    (كما يفعل البوتان). تُعيد لكلٍّ «ok» أو سببَ ما منعه.
CREATE FUNCTION pg_temp.v1733b_legit(OUT service text, OUT definer text)
LANGUAGE plpgsql
AS $f$
DECLARE
    v_id    text;
    v_tid   bigint;
    v_chat  bigint;
    v_after bigint;
    v_msg   text;
    v_rows  int;
BEGIN
    SELECT u.id INTO v_id
      FROM public.users u
     WHERE u.user_type IN ('buyer', 'seller') AND u.deleted_at IS NULL
     ORDER BY (u.user_type = 'buyer') DESC, (u.telegram_id IS NOT NULL) DESC, u.created_at
     LIMIT 1;
    IF v_id IS NULL THEN
        service := 'no_row';
    ELSE
        BEGIN
            SET LOCAL ROLE service_role;
            UPDATE public.users SET telegram_chat_id = -17332 WHERE id = v_id;
            GET DIAGNOSTICS v_rows = ROW_COUNT;
            RAISE EXCEPTION 'TAKI_PROBE_DONE:%', v_rows USING ERRCODE = 'P0001';
        EXCEPTION
            WHEN OTHERS THEN
                GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
                service := CASE WHEN v_msg = 'TAKI_PROBE_DONE:1' THEN 'ok' ELSE 'failed: ' || v_msg END;
        END;
    END IF;

    SELECT u.telegram_id, u.telegram_chat_id INTO v_tid, v_chat
      FROM public.users u
     WHERE u.telegram_id IS NOT NULL AND u.deleted_at IS NULL
     ORDER BY u.created_at
     LIMIT 1;
    IF to_regprocedure('public.bot_touch_chat(bigint,bigint)') IS NULL THEN
        definer := 'no_function';
    ELSIF v_tid IS NULL THEN
        definer := 'no_linked_account';
    ELSE
        BEGIN
            SET LOCAL ROLE anon;
            PERFORM public.bot_touch_chat(v_tid, COALESCE(v_chat, 0) - 17333);
            RESET ROLE;
            SELECT u.telegram_chat_id INTO v_after FROM public.users u WHERE u.telegram_id = v_tid;
            RAISE EXCEPTION 'TAKI_PROBE_DONE:%',
                CASE WHEN v_after IS NOT DISTINCT FROM COALESCE(v_chat, 0) - 17333 THEN 'written' ELSE 'not_written' END
                USING ERRCODE = 'P0001';
        EXCEPTION
            WHEN OTHERS THEN
                GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
                definer := CASE WHEN v_msg = 'TAKI_PROBE_DONE:written' THEN 'ok' ELSE 'failed: ' || v_msg END;
        END;
    END IF;
END
$f$;

-- القياسُ قبل الحارس
DO $before$
DECLARE
    v_hole text;
    v_l    record;
BEGIN
    v_hole := pg_temp.v1733b_hole();
    -- «تمرّ الأربع» (أوّلُ تشغيل) أو «تُرفض الأربع» (إعادةُ تشغيلٍ والحارسُ قائم) — وغيرُهما لا يُفهم
    IF v_hole NOT IN ('refused:0 passed:4', 'refused:4 passed:0') THEN
        RAISE EXCEPTION '🔴 v17.33b: قياسُ ما قبل الحارس غيرُ مفهوم (%) — لم يُغيَّر شيء', v_hole;
    END IF;
    SELECT * INTO v_l FROM pg_temp.v1733b_legit();
    UPDATE _v1733b SET hole_before = v_hole, service_before = v_l.service, definer_before = v_l.definer;
END
$before$;

-- ③ الحارس
CREATE OR REPLACE FUNCTION public.taki_guard_chat_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $fn$
BEGIN
    -- المنادونَ الموثوقون: دوالُّ الربط (بصلاحيّة مالكها)، ودورُ الخدمة، ومالكُ القاعدة.
    IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'forbidden: chat identity is server-managed'
        USING ERRCODE = '42501';
END
$fn$;

REVOKE ALL ON FUNCTION public.taki_guard_chat_identity() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.taki_guard_chat_identity() FROM anon, authenticated;

DROP TRIGGER IF EXISTS tr_ag_guard_chat_identity_ins ON public.users;
CREATE TRIGGER tr_ag_guard_chat_identity_ins
    BEFORE INSERT ON public.users
    FOR EACH ROW WHEN (NEW.telegram_id IS NOT NULL OR NEW.telegram_chat_id IS NOT NULL
                       OR NEW.whatsapp_chat_id IS NOT NULL)
    EXECUTE FUNCTION public.taki_guard_chat_identity();

DROP TRIGGER IF EXISTS tr_ag_guard_chat_identity ON public.users;
CREATE TRIGGER tr_ag_guard_chat_identity
    BEFORE UPDATE ON public.users
    FOR EACH ROW WHEN (NEW.telegram_id IS DISTINCT FROM OLD.telegram_id
                       OR NEW.telegram_chat_id IS DISTINCT FROM OLD.telegram_chat_id
                       OR NEW.whatsapp_chat_id IS DISTINCT FROM OLD.whatsapp_chat_id)
    EXECUTE FUNCTION public.taki_guard_chat_identity();

-- ④ التحقّق: الفهرسُ ثمّ التجربةُ نفسُها بعد الحارس
DO $verify$
DECLARE
    v_n    int;
    v_hole text;
    v_l    record;
    v_b    record;
BEGIN
    SELECT count(*) INTO v_n
      FROM pg_proc p
     WHERE p.oid = 'public.taki_guard_chat_identity()'::regprocedure AND NOT p.prosecdef;
    IF v_n <> 1 THEN
        RAISE EXCEPTION '🔴 v17.33b: دالّةُ الحارس ليست بصلاحيّة المنادي';
    END IF;

    SELECT count(*) INTO v_n
      FROM pg_trigger t
     WHERE t.tgrelid = 'public.users'::regclass AND NOT t.tgisinternal AND t.tgenabled = 'O'
       AND t.tgfoid = 'public.taki_guard_chat_identity()'::regprocedure
       AND t.tgname IN ('tr_ag_guard_chat_identity', 'tr_ag_guard_chat_identity_ins')
       AND t.tgqual IS NOT NULL;
    IF v_n <> 2 THEN
        RAISE EXCEPTION '🔴 v17.33b: مشغّلا الحارس ليسا قائمين مفعَّلين (%/2)', v_n;
    END IF;

    IF has_function_privilege('anon', 'public.taki_guard_chat_identity()', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.taki_guard_chat_identity()', 'EXECUTE') THEN
        RAISE EXCEPTION '🔴 v17.33b: دالّةُ الحارس يناديها الزائرُ أو المسجَّل';
    END IF;

    v_hole := pg_temp.v1733b_hole();
    IF v_hole <> 'refused:4 passed:0' THEN
        RAISE EXCEPTION '🔴 v17.33b: كتابةُ المسجَّل في هويّة المحادثة لم تُرفض كلُّها بعد الحارس (%)', v_hole;
    END IF;

    SELECT * INTO v_l FROM pg_temp.v1733b_legit();
    SELECT service_before, definer_before INTO v_b FROM _v1733b;
    -- طريقٌ شرعيٌّ كان يعمل قبل الحارس يجب أن يبقى يعمل بعده
    IF v_b.service_before = 'ok' AND v_l.service <> 'ok' THEN
        RAISE EXCEPTION '🔴 v17.33b: الحارسُ كسر كتابةَ دور الخدمة — دخولُ تيليجرام كان سينكسر: %', v_l.service;
    END IF;
    IF v_b.definer_before = 'ok' AND v_l.definer <> 'ok' THEN
        RAISE EXCEPTION '🔴 v17.33b: الحارسُ كسر دالّةَ الربط — البوتان كانا سينكسران: %', v_l.definer;
    END IF;
    -- وما لم يكن يعمل قبله لا يُنسب إليه: يُقال في جدول النتيجة كما هو (قبل = بعد)
    IF v_b.service_before <> 'ok' AND v_l.service IS DISTINCT FROM v_b.service_before THEN
        RAISE EXCEPTION '🔴 v17.33b: كتابةُ دور الخدمة تغيّر حالُها بعد الحارس: «%» ⇐ «%»', v_b.service_before, v_l.service;
    END IF;
    IF v_b.definer_before <> 'ok' AND v_l.definer IS DISTINCT FROM v_b.definer_before THEN
        RAISE EXCEPTION '🔴 v17.33b: دالّةُ الربط تغيّر حالُها بعد الحارس: «%» ⇐ «%»', v_b.definer_before, v_l.definer;
    END IF;
    UPDATE _v1733b SET hole_after = v_hole, service_after = v_l.service, definer_after = v_l.definer;
END
$verify$;

DROP FUNCTION pg_temp.v1733b_hole();
DROP FUNCTION pg_temp.v1733b_legit();

-- ⑤ جدولُ النتيجة — للقراءة. أوّلُ سطرٍ اسمُ الخادم، والأرقامُ عدّاتٌ بلا هويّة.
SELECT x.item AS "البند", x.val AS "القيمة", x.ok AS "الحال"
  FROM (
    SELECT -1 AS ord, 'الخادم' AS item,
           COALESCE(host(inet_server_addr()), 'محلّي/مقبس') || ' · ' || current_database()
           || ' · PostgreSQL ' || current_setting('server_version') AS val,
           '—' AS ok
    UNION ALL
    SELECT 0, 'ليس مختبرَ طوكيو', '',
           CASE WHEN obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382'
                THEN '❌' ELSE '✅' END
    UNION ALL
    SELECT 1, 'قبل هذه الهجرة: كتابةُ المسجَّل في هويّة المحادثة',
           CASE (SELECT hole_before FROM _v1733b)
                WHEN 'refused:0 passed:4' THEN 'كانت تمرّ (٤ من ٤)'
                ELSE 'كانت مرفوضة (الحارسُ قائمٌ من تشغيلٍ سابق)' END AS val,
           '—' AS ok
    UNION ALL
    SELECT 2, 'بعدها: مرفوضةٌ في التجارب الأربع',
           (SELECT hole_after FROM _v1733b),
           CASE WHEN (SELECT hole_after FROM _v1733b) = 'refused:4 passed:0' THEN '✅' ELSE '❌' END
    UNION ALL
    SELECT 3, 'دورُ الخدمة (دخولُ تيليجرام) يكتب كما كان',
           CASE WHEN (SELECT service_after FROM _v1733b) = 'ok' THEN 'جُرّب قبل الحارس وبعده'
                ELSE 'لا يكتب — وكان كذلك قبل الحارس: ' || (SELECT service_after FROM _v1733b) END,
           CASE WHEN (SELECT service_after FROM _v1733b) = 'ok' THEN '✅' ELSE '⚠️' END
    UNION ALL
    SELECT 4, 'دالّةُ ربط البوت تكتب كما كانت',
           CASE (SELECT definer_after FROM _v1733b)
                WHEN 'ok' THEN 'جُرّبت على حسابٍ مربوط قبل الحارس وبعده'
                WHEN 'no_linked_account' THEN 'لم تُجرَّب: لا حسابَ مربوطاً بتيليجرام'
                WHEN 'no_function' THEN 'لم تُجرَّب: الدالّةُ غيرُ قائمة'
                ELSE 'لا تكتب — وكانت كذلك قبل الحارس: ' || (SELECT definer_after FROM _v1733b) END,
           CASE (SELECT definer_after FROM _v1733b)
                WHEN 'ok' THEN '✅' WHEN 'no_linked_account' THEN '—' WHEN 'no_function' THEN '—' ELSE '⚠️' END
    UNION ALL
    SELECT 5, 'دوالُّ تكتب هويّةَ المحادثة · كلُّها بصلاحيّة مالكٍ موثوق',
           (SELECT writers::text FROM _v1733b), '✅'
    UNION ALL
    SELECT 6, 'حساباتٌ مربوطة: تيليجرام · واتساب',
           (SELECT count(*) FILTER (WHERE telegram_id IS NOT NULL)::text || ' · '
                || count(*) FILTER (WHERE whatsapp_chat_id IS NOT NULL)::text FROM public.users), '—'
    UNION ALL
    SELECT 7, 'ربطٌ غيرُ معتاد: معرّفُ تيليجرام بلا محادثة',
           (SELECT count(*)::text FROM public.users WHERE telegram_id IS NOT NULL AND telegram_chat_id IS NULL), '—'
    UNION ALL
    SELECT 8, 'رقمُ واتساب مكتوبٌ في أكثر من حساب',
           (SELECT count(*)::text FROM (SELECT 1 FROM public.users WHERE whatsapp_chat_id IS NOT NULL
                                         GROUP BY whatsapp_chat_id HAVING count(*) > 1) d),
           CASE WHEN EXISTS (SELECT 1 FROM public.users WHERE whatsapp_chat_id IS NOT NULL
                              GROUP BY whatsapp_chat_id HAVING count(*) > 1) THEN '⚠️' ELSE '✅' END
    UNION ALL
    SELECT 9, 'معرّفُ تيليجرام فريدٌ بفهرس',
           COALESCE((SELECT i.indexrelid::regclass::text
                       FROM pg_index i
                      WHERE i.indrelid = 'public.users'::regclass AND i.indisunique AND i.indnatts = 1
                        AND i.indkey[0] = (SELECT a.attnum FROM pg_attribute a
                                            WHERE a.attrelid = 'public.users'::regclass AND a.attname = 'telegram_id')
                      LIMIT 1), 'لا فهرس'),
           CASE WHEN EXISTS (SELECT 1 FROM pg_index i
                              WHERE i.indrelid = 'public.users'::regclass AND i.indisunique AND i.indnatts = 1
                                AND i.indkey[0] = (SELECT a.attnum FROM pg_attribute a
                                                    WHERE a.attrelid = 'public.users'::regclass AND a.attname = 'telegram_id'))
                THEN '✅' ELSE '⚠️' END
  ) x
 ORDER BY x.ord;

COMMIT;
