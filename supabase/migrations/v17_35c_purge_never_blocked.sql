\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════
-- v17.35 — محوُ الحسابات المحذوفة: حسابٌ واحدٌ كان يوقف محوَ الجميع
-- ═══════════════════════════════════════════════════════════════════
-- كُشف أثناء جرد ما نحفظه من بيانات التوثيق. سياسةُ الخصوصيّة تَعِد بمحوٍ نهائيٍّ بعد مهلة التراجع،
-- وتنفّذه `purge_expired_accounts` كلَّ ليلة. وقِيس على PostgreSQL حقيقيّ:
--
--   ① الدالّةُ تكتب NULL في أربعة أعمدةٍ لا تقبله: رقمُ وثيقة التوثيق · نصُّ الشكوى · نصُّ الردّ
--      عليها · سببُ البلاغ. فحسابٌ محذوفٌ له واحدٌ منها يُسقط الدالّةَ (23502).
--   ② والدالّةُ معاملةٌ واحدةٌ لكلّ المستحقّين ⇒ لا يُمحى أحدٌ تلك الليلةَ ولا التي بعدها.
--   ③ وتنظيفُ جداول الدخول (البريد · الجوّال · الاسم) كان في كتلةٍ تبتلع خطأها، ثمّ يُختم الحسابُ
--      «مُجهَّلاً» فلا يُعاد إليه أبداً: لو سقط يوماً لبقي بريدُه عندنا بلا أن يعلم أحد.
--   ④ وحارسان يرفضان كتابةَ المحو نفسِها: عرضٌ بقي نشطاً لحسابٍ محذوف (P0018 — ومحوُ اسم المتجر
--      يُكتب في عروضه)، وتقييمُ تاجرٍ لمتجره (own_store — قِيس واحدٌ قائمٌ على الإنتاج في v16.95).
--   ⑤ ولم تكن تمحو: مسارَ صورة السجل · ما أجابه السجلُّ التجاريّ (وفيه أسماءُ ملّاك) · الرقمَ
--      الوطنيّ للمنشأة · رمزَ جهاز إشعارات التطبيق (مكتوبٌ «يجب» في هجرته منذ v15.80 ولم يُنفَّذ) ·
--      جوّالَ فروع المتجر وعناوينَها وإحداثيّاتها ورابطَ الخريطة · وسمَ عنوان المشتري وملاحظاتِه داخل
--      طلباته وسببَ استرداده · أجوبةَ المسابقات (وفيها حساباتُ التواصل) · رموزَ الدخول غيرَ المستعملة
--      (تحمل البريد) · وملاحظاتِ الإدارة على الحساب.
--
-- ما تفعله هذه الهجرة:
--   · كلُّ حسابٍ في معاملةٍ فرعيّة: ما تعذّر يتراجع وحده كاملاً ويُعاد غداً، والبقيّةُ تُمحى.
--   · وما تعذّر لا يُبتلع: إشعارٌ للمدير الأعلى وبريدُ تنبيهٍ من القاعدة، بعدد الحسابات واسم
--     العمود — بلا معرّفٍ ولا نصٍّ من بيانات أحد. وتعذّرُ الإبلاغ لا يُلغي ما مُحي.
--   · ومالكُ الدالّة على جدة ليس الدورَ الأعلى (قِيس: rolsuper=false) ⇒ ما ينقصه من صلاحيّةٍ على ما
--     تكتبه الدالّةُ يُمنح هنا ويُقال في جدول النتيجة، وما عنده لا يُمسّ.
--   · النصُّ الذي لا يقبل عمودُه الفراغَ تحلّ محلَّه جملةٌ ثابتةٌ بلغتين، ورقمُ الوثيقة علامةٌ فريدة.
--   · طلبُ التوثيق المفتوحُ أو المعتمدُ لحسابٍ مُحي يُغلق: وإلّا سأل كرونُ السجل التجاريّ عن رقمٍ
--     لم يعد رقماً، ونبّه من لم يعد موجوداً.
--
-- 🪤 تُعدَّل الدالّةُ من نصّها الحيّ لا من نسخةٍ مكتوبةٍ هنا (كما في v16.39): كلُّ مرساةٍ يجب أن توجد
--    مرّةً واحدةً بالضبط، وإلّا وقفت الهجرةُ بلا تغيير. فلا يُسقَط سطرٌ أُضيف ولا نعلمه.
-- 🪤 وبعد التعديل تُجرَّب على هذا الخادم: حساباتُه الحقيقيّة (عدا الإدارة) تُجعل مستحقّةً وتُمحى —
--    في معاملةٍ فرعيّةٍ تُختم بخطأٍ دائماً فلا يبقى منها أثر. فإن تعذّر محوُ واحدٍ منها لسببٍ يخصّ
--    هذا الخادمَ رُفضت الهجرةُ وبقيت الدالّةُ القديمة، وقيل السبب.
-- ⚠️ وما لا تفعله (مسجَّلٌ في progress.md): ملفّاتُ التخزين نفسُها (الصور والمرفقات) تُحذف عبر خدمة
--    التخزين لا بـSQL · ومفاتيحُ بوّابة التاجر وربطُ مخزونه في الخزنة.
-- ═══════════════════════════════════════════════════════════════════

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

-- ② ما كانت عليه الدالّةُ قبل التعديل — يُقارَن به بعده
CREATE TEMP TABLE _v1735c ON COMMIT DROP AS
SELECT position('v17.35 — كلُّ حسابٍ في معاملةٍ فرعيّة' IN p.prosrc) > 0 AS already,
       p.prosecdef, p.proowner, p.provolatile,
       COALESCE(p.proacl::text, '(افتراضي)') AS acl, p.proconfig::text AS cfg,
       NULL::text AS bad_before, NULL::text AS granted, NULL::text AS probe
  FROM pg_proc p
 WHERE p.oid = to_regprocedure('public.purge_expired_accounts()');

-- أعمدةٌ تكتب فيها الدالّةُ NULL وجدولُها لا يقبله — تُقرأ من نصّها الحيّ ومن تعريف الجداول
CREATE FUNCTION pg_temp.v1735c_bad_nulls() RETURNS text
LANGUAGE sql
AS $f$
  WITH src AS (
    SELECT regexp_replace(p.prosrc, '--[^\n]*', '', 'g') AS s
      FROM pg_proc p WHERE p.oid = to_regprocedure('public.purge_expired_accounts()')
  ), stmt AS (
    SELECT regexp_match(x, 'UPDATE\s+((?:public|auth)\.\w+)\s+SET\s+(.*)$') AS m
      FROM src, regexp_split_to_table(src.s, ';') AS x
  ), col AS (
    SELECT m[1] AS tbl, (regexp_matches(m[2], '(\w+)\s*=\s*NULL', 'g'))[1] AS name
      FROM stmt WHERE m IS NOT NULL
  )
  SELECT string_agg(DISTINCT col.tbl || '.' || col.name, ' · ')
    FROM col
    JOIN pg_attribute a ON a.attrelid = to_regclass(col.tbl) AND a.attname = col.name
                       AND NOT a.attisdropped AND a.attnotnull;
$f$;

-- وما تلمسه الدالّةُ ولا يملك مالكُها صلاحيّتَه — من نصّها أيضاً، فلا تتخلّف القائمةُ عنه
CREATE FUNCTION pg_temp.v1735c_missing() RETURNS TABLE(priv text, obj text, grantee name)
LANGUAGE sql
AS $f$
  WITH src AS (
    SELECT p.proowner AS o, regexp_replace(p.prosrc, '--[^\n]*', '', 'g') AS s
      FROM pg_proc p WHERE p.oid = to_regprocedure('public.purge_expired_accounts()')
  ), hit AS (
    SELECT src.o, m[1] AS verb, m[2] AS tbl
      FROM src, regexp_matches(src.s, '\m(UPDATE|DELETE FROM|INSERT INTO|FROM)\s+((?:public|auth)\.\w+)', 'g') AS m
  ), need AS (
    SELECT o, split_part(verb, ' ', 1) AS priv, tbl FROM hit WHERE verb <> 'FROM'
    UNION SELECT o, 'SELECT', tbl FROM hit
  )
  SELECT n.priv, n.tbl, pg_get_userbyid(n.o)
    FROM need n WHERE NOT has_table_privilege(n.o, to_regclass(n.tbl), n.priv)
  UNION ALL
  SELECT 'USAGE', 'SCHEMA auth', pg_get_userbyid(src.o)
    FROM src WHERE NOT has_schema_privilege(src.o, 'auth', 'USAGE')
  UNION ALL
  SELECT 'EXECUTE', 'FUNCTION public.taki_alert_dispatch(text,text,text,text)', pg_get_userbyid(src.o)
    FROM src WHERE NOT has_function_privilege(src.o, 'public.taki_alert_dispatch(text,text,text,text)', 'EXECUTE');
$f$;

DO $before$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM _v1735c) THEN
        RAISE EXCEPTION '🔴 v17.35c: الدالّةُ purge_expired_accounts غيرُ قائمة — لم يُغيَّر شيء';
    END IF;
    IF to_regprocedure('public.taki_alert_dispatch(text,text,text,text)') IS NULL THEN
        RAISE EXCEPTION '🔴 v17.35c: دالّةُ التنبيه taki_alert_dispatch غيرُ قائمة — لم يُغيَّر شيء';
    END IF;
    -- 🪤 كتابةٌ تحجبها حمايةُ الصفوف تعود بصفرِ صفوفٍ بلا خطأ. فيُقال السببُ هنا لا بعد تجربةٍ لا تمحو شيئاً.
    IF NOT EXISTS (SELECT 1 FROM _v1735c b JOIN pg_roles r ON r.oid = b.proowner WHERE r.rolsuper OR r.rolbypassrls) THEN
        RAISE EXCEPTION '🔴 v17.35c: مالكُ الدالّة لا يتجاوز حمايةَ الصفوف، فلا يصل محوُها إلى الجداول — لم يُغيَّر شيء';
    END IF;
    UPDATE _v1735c SET bad_before = pg_temp.v1735c_bad_nulls();
END
$before$;

-- ③ التعديلُ من النصّ الحيّ
CREATE FUNCTION pg_temp.v1735c_swap(p_src text, p_old text, p_new text) RETURNS text
LANGUAGE plpgsql
AS $f$
DECLARE n int := (length(p_src) - length(replace(p_src, p_old, ''))) / length(p_old);
BEGIN
    IF n <> 1 THEN
        RAISE EXCEPTION '🔴 v17.35c: نصُّ purge_expired_accounts على هذا الخادم ليس الذي نعرفه: «%» وُجد فيه % مرّة — لم يُغيَّر شيء',
              left(btrim(p_old, E' \n'), 70), n;
    END IF;
    RETURN replace(p_src, p_old, p_new);
END
$f$;

DO $swap$
DECLARE v text;
BEGIN
    IF (SELECT already FROM _v1735c) THEN RETURN; END IF;
    v := pg_get_functiondef(to_regprocedure('public.purge_expired_accounts()'));

    v := pg_temp.v1735c_swap(v, $o$DECLARE v_n integer := 0; r record; v_mask text;$o$,
$n$DECLARE v_n integer := 0; r record; v_mask text;
  -- v17.35 — نصٌّ لا يقبل عمودُه الفراغَ تحلّ محلَّه هذه الجملة (بلغتين: قد يقرؤها غيرُ المدير).
  v_gone   constant text := 'حُذف النصّ مع حساب كاتبه · Text removed with its author’s account';
  v_failed integer := 0; v_why text; v_state text; v_tbl text; v_col text; v_con text; v_hint text; v_msg text;$n$);

    v := pg_temp.v1735c_swap(v, $o$    v_mask := 'deleted+' || substr(md5(r.id), 1, 12) || '@takisa.invalid';
$o$, $n$   -- v17.35 — كلُّ حسابٍ في معاملةٍ فرعيّة: ما تعذّر يتراجع وحده ويُعاد غداً، ولا يوقف البقيّة.
   BEGIN
    -- عرضٌ بقي نشطاً يرفض حارسُه أيَّ كتابةٍ بعد حذف صاحبه (P0018)، ومنها اسمُ المتجر الذي يُمحى أدناه.
    UPDATE public.deals SET status = 'paused' WHERE store_id = r.id AND status = 'active';
    v_mask := 'deleted+' || substr(md5(r.id), 1, 12) || '@takisa.invalid';
$n$);

    v := pg_temp.v1735c_swap(v, $o$           lat = NULL, lng = NULL,
$o$, $n$           lat = NULL, lng = NULL, google_maps_link = NULL,
           referral_source_detail = NULL, admin_notes = NULL, booking_ban_reason = NULL,
$n$);

    -- 🪤 كان ابتلاعُ الخطأ هنا يختم الحسابَ «مُجهَّلاً» وبريدُه باقٍ في جداول الدخول، فلا يُعاد إليه.
    v := pg_temp.v1735c_swap(v, $o$    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'auth scrub skipped for %: %', r.id, SQLERRM;
    END;
$o$, $n$      -- v17.35 — رمزُ استعادةٍ أو تغييرِ بريدٍ لم يُستعمل يحمل البريدَ نفسَه.
      DELETE FROM auth.one_time_tokens WHERE user_id::text = r.id;
    END;
$n$);

    v := pg_temp.v1735c_swap(v, $o$    UPDATE public.ratings SET user_name = 'مستخدم محذوف' WHERE user_id = r.id;
$o$, $n$    -- v17.35 — تقييمُ تاجرٍ لمتجره (قبل v16.95) يرفض حارسُه أيَّ تعديل ⇒ يُحذف: لا قيمةَ له أصلاً.
    DELETE FROM public.ratings WHERE user_id = r.id AND store_id = r.id;
    UPDATE public.ratings SET user_name = 'مستخدم محذوف' WHERE user_id = r.id;
    UPDATE public.booking_refunds SET reason = NULL WHERE buyer_id = r.id;
$n$);
    v := pg_temp.v1735c_swap(v, $o$SET name = 'مشارك محذوف', phone = ''$o$,
                                $n$SET name = 'مشارك محذوف', phone = '', answers = '{}'::jsonb, social_answers = '{}'::jsonb$n$);

    v := pg_temp.v1735c_swap(v, $o$    UPDATE public.store_verifications
       SET doc_number = NULL, legal_name = NULL, claimed_name = NULL, admin_note = NULL
     WHERE store_id = r.id;
$o$, $n$    -- v17.35 — والرقمُ علامةٌ فريدةٌ لا NULL (العمودُ لا يقبله)، ومعه مسارُ الصورة وما أجابه السجل.
    UPDATE public.store_verification_checks
       SET arg = 'محذوف', result = NULL, last_error = NULL,
           status = CASE WHEN status IN ('pending','awaiting') THEN 'skipped' ELSE status END,
           done_at = COALESCE(done_at, now())
     WHERE ver_id IN (SELECT v.id FROM public.store_verifications v WHERE v.store_id = r.id);
    UPDATE public.store_verifications
       SET doc_number = 'محذوف-' || id, legal_name = NULL, claimed_name = NULL, admin_note = NULL,
           doc_path = NULL, registry_state = NULL, cr_national = NULL,
           status = CASE status WHEN 'submitted' THEN 'withdrawn' WHEN 'approved' THEN 'expired' ELSE status END
     WHERE store_id = r.id;
    UPDATE public.verification_dup_attempts SET claimed_name = NULL, admin_note = NULL WHERE store_id = r.id;
    UPDATE public.verification_dup_attempts
       SET doc_number = 'محذوف-' || id, owner_shop = NULL
     WHERE owner_store_id = r.id;
    DELETE FROM public.device_push_tokens WHERE user_id = r.id;
$n$);

    v := pg_temp.v1735c_swap(v, $o$SET user_name = NULL, user_phone = NULL,$o$,
                                $n$SET user_name = NULL, user_phone = NULL, notes = NULL,$n$);
    v := pg_temp.v1735c_swap(v, $o$ELSE delivery_address - 'phone' - 'details' - 'lat'$o$,
                                $n$ELSE delivery_address - 'phone' - 'details' - 'label' - 'lat'$n$);

    v := pg_temp.v1735c_swap(v, $o$SET subject = NULL, message = NULL, admin_note = NULL$o$,
                                $n$SET subject = NULL, message = v_gone, admin_note = NULL$n$);
    v := pg_temp.v1735c_swap(v, $o$UPDATE public.complaint_replies SET body = NULL$o$,
                                $n$UPDATE public.complaint_replies SET body = v_gone$n$);
    v := pg_temp.v1735c_swap(v, $o$UPDATE public.reports           SET reason = NULL$o$,
                                $n$UPDATE public.reports           SET reason = v_gone$n$);

    -- 🪤 الإيقافُ في الجملة نفسِها: سقفُ المواقع يحرس تغييرَ الإحداثيّات لفرعٍ نشط.
    v := pg_temp.v1735c_swap(v, $o$           bio = NULL, avatar_url = NULL, admin_notes = NULL
     WHERE store_id = r.id;
$o$, $n$           bio = NULL, avatar_url = NULL, admin_notes = NULL
     WHERE store_id = r.id;
    UPDATE public.store_branches
       SET is_active = false, phone = NULL, address = NULL,
           map_lat = NULL, map_lng = NULL, google_maps_link = NULL
     WHERE merchant_id = r.id;
$n$);

    v := pg_temp.v1735c_swap(v, $o$    v_n := v_n + 1;
  END LOOP;
$o$, $n$    v_n := v_n + 1;
   EXCEPTION WHEN OTHERS THEN
    -- الرمزُ واسمُ العمود ورمزُ الحارس وحدها: نصُّ الخطأ قد يحمل قيمةً من بيانات صاحب الحساب —
    -- إلّا أخطاءَ الصلاحيّة والتعريف (42…): نصُّها اسمُ جدولٍ أو دالّة، وبلاه لا يُعرف ما ينقص.
    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_tbl = TABLE_NAME, v_col = COLUMN_NAME,
                            v_con = CONSTRAINT_NAME, v_hint = PG_EXCEPTION_HINT, v_msg = MESSAGE_TEXT;
    v_state  := concat_ws(' · ', v_state, NULLIF(concat_ws('.', NULLIF(v_tbl, ''), NULLIF(v_col, '')), ''), NULLIF(v_con, ''),
                          CASE WHEN v_hint ~ '^[A-Za-z0-9_]{1,40}$' THEN v_hint END,
                          CASE WHEN v_state LIKE '42%' THEN left(v_msg, 120) END);
    v_failed := v_failed + 1;
    v_why    := COALESCE(v_why, v_state);
    RAISE WARNING 'purge_expired_accounts: تعذّر محوُ حساب (%)', v_state;
   END;
  END LOOP;

  -- قناتان، كلٌّ في معاملةٍ فرعيّة: تعذّرُ الإبلاغ لا يُلغي ما مُحي، وتعذّرُ إحداهما لا يُسكت الأخرى.
  IF v_failed > 0 THEN
   BEGIN
    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    SELECT u.id, '🚨 تعذّر محوُ حسابٍ محذوف', '🚨 A deleted account could not be erased',
           'انتهت مهلةُ التراجع لحساباتٍ محذوفة وتعذّر محوُ بياناتها — عددُها: ' || v_failed || '. السبب: ' || v_why
             || '. بقيّةُ الحسابات مُحيت، وتُعاد المحاولةُ كلَّ ليلة.',
           'Some deleted accounts could not be erased — count: ' || v_failed || '. Cause: ' || v_why
             || '. The other accounts were erased and the job retries every night.',
           'system', jsonb_build_object('audience','admin','kind','purge_failed')
      FROM public.users u
     WHERE u.user_type = 'admin' AND u.deleted_at IS NULL AND COALESCE(u.is_super_admin, false);
   EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'purge_expired_accounts: تعذّر إشعارُ المدير (%)', SQLSTATE;
   END;
   BEGIN
    PERFORM public.taki_alert_dispatch(
      '🚨 تعذّر محوُ حسابٍ محذوف · Account erasure failed',
      'عددُ الحسابات / count: ' || v_failed || E'\n' || 'السبب / cause: ' || v_why, 'crit', 'purge');
   EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'purge_expired_accounts: تعذّر بريدُ التنبيه (%)', SQLSTATE;
   END;
  END IF;
$n$);

    EXECUTE v;
END
$swap$;

-- ④ ما ينقص مالكَ الدالّة من صلاحيّةٍ على ما تلمسه — يُمنح هو وحده
DO $grant$
DECLARE m record; v_list text;
BEGIN
    FOR m IN SELECT * FROM pg_temp.v1735c_missing() ORDER BY obj, priv LOOP
        EXECUTE format('GRANT %s ON %s TO %I', m.priv, m.obj, m.grantee);
        v_list := concat_ws(' · ', v_list, m.priv || ' ' || regexp_replace(m.obj, '^(FUNCTION|SCHEMA) |\(.*$', '', 'g'));
    END LOOP;
    UPDATE _v1735c SET granted = v_list;
END
$grant$;

-- ⑤ التجربةُ على هذا الخادم — محوٌ كاملٌ يُلغى دائماً. تُعيد «ok:<عدد>» أو «no_account» أو سببَ السقوط.
CREATE FUNCTION pg_temp.v1735c_probe() RETURNS text
LANGUAGE plpgsql
AS $f$
DECLARE v_ids text[]; v_n int; v_msg text;
BEGIN
    SELECT array_agg(x.id) INTO v_ids
      FROM (SELECT u.id FROM public.users u
             WHERE u.user_type <> 'admin' AND NOT COALESCE(u.is_anonymized, false)
             ORDER BY u.created_at DESC LIMIT 50) x;
    IF v_ids IS NULL THEN
        RETURN 'no_account';
    END IF;
    BEGIN
        UPDATE public.users
           SET deleted_at = COALESCE(deleted_at, now()), purge_after = now() - interval '1 minute'
         WHERE id = ANY (v_ids);
        PERFORM public.purge_expired_accounts();

        SELECT count(*) INTO v_n FROM public.users
         WHERE id = ANY (v_ids) AND COALESCE(is_anonymized, false) AND email LIKE 'deleted+%@takisa.invalid';
        IF v_n <> cardinality(v_ids) THEN
            SELECT substring(n.body_en FROM 'Cause: (.*)\. The other accounts') INTO v_msg
              FROM public.notifications n
             WHERE n.meta_data->>'kind' = 'purge_failed' ORDER BY n.created_at DESC LIMIT 1;
            -- 🪤 الدالّةُ تعزل كلَّ خطأ، فمهلةُ قفلٍ داخلها تصل هنا سبباً لا خطأً. تُرفع بنصّها الأصليّ:
            --    به تعرف أداةُ النشر أنها عابرةٌ فتُعيد الهجرة.
            IF v_msg LIKE '55P03%' THEN
                RAISE lock_not_available USING MESSAGE = 'canceling statement due to lock timeout (تجربةُ المحو)';
            ELSIF v_msg LIKE '40P01%' THEN
                RAISE deadlock_detected USING MESSAGE = 'deadlock detected (تجربةُ المحو)';
            END IF;
            RAISE EXCEPTION 'مُحي % من % — السبب: %', v_n, cardinality(v_ids), COALESCE(v_msg, 'في التحذير أعلاه');
        END IF;
        IF EXISTS (SELECT 1 FROM auth.users a WHERE a.id::text = ANY (v_ids) AND a.email NOT LIKE 'deleted+%@takisa.invalid')
           OR EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id::text = ANY (v_ids) AND i.identity_data->>'email' NOT LIKE 'deleted+%@takisa.invalid')
           OR EXISTS (SELECT 1 FROM public.complaints WHERE user_id = ANY (v_ids)
                         AND (subject IS NOT NULL OR admin_note IS NOT NULL OR message NOT LIKE 'حُذف النصّ مع حساب كاتبه · %'))
           OR EXISTS (SELECT 1 FROM public.complaint_replies WHERE author_id = ANY (v_ids) AND body NOT LIKE 'حُذف النصّ مع حساب كاتبه · %')
           OR EXISTS (SELECT 1 FROM public.reports WHERE reporter_id = ANY (v_ids) AND reason NOT LIKE 'حُذف النصّ مع حساب كاتبه · %')
           OR EXISTS (SELECT 1 FROM public.store_verifications WHERE store_id = ANY (v_ids)
                         AND (doc_number <> 'محذوف-' || id OR doc_path IS NOT NULL OR status IN ('submitted','approved')))
           OR EXISTS (SELECT 1 FROM public.store_branches WHERE merchant_id = ANY (v_ids)
                         AND (phone IS NOT NULL OR address IS NOT NULL OR map_lat IS NOT NULL OR is_active))
           OR EXISTS (SELECT 1 FROM public.bookings WHERE user_id = ANY (v_ids)
                         AND (user_name IS NOT NULL OR user_phone IS NOT NULL OR notes IS NOT NULL
                              OR delivery_address ?| ARRAY['phone','details','label','lat','lng']))
           OR EXISTS (SELECT 1 FROM auth.one_time_tokens t WHERE t.user_id::text = ANY (v_ids))
           OR EXISTS (SELECT 1 FROM public.booking_refunds WHERE buyer_id = ANY (v_ids) AND reason IS NOT NULL)
           OR EXISTS (SELECT 1 FROM public.contest_entries WHERE user_id = ANY (v_ids)
                         AND (answers <> '{}'::jsonb OR social_answers <> '{}'::jsonb))
           OR EXISTS (SELECT 1 FROM public.device_push_tokens WHERE user_id = ANY (v_ids)) THEN
            RAISE EXCEPTION 'بقي بعد المحو ما كان يجب أن يزول';
        END IF;
        RAISE EXCEPTION 'TAKI_PROBE_DONE' USING ERRCODE = 'T1735';
    EXCEPTION
        WHEN SQLSTATE 'T1735' THEN RETURN 'ok:' || cardinality(v_ids);
        WHEN lock_not_available OR deadlock_detected THEN RAISE;   -- أداةُ النشر تُعيد المحاولة لهما
        WHEN OTHERS THEN
            GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
            RETURN 'failed: ' || v_msg;
    END;
END
$f$;

-- ⑥ التحقّق — آخرُ كتلةٍ قبل التثبيت
DO $verify$
DECLARE v_ok boolean; v_bad text; v_probe text;
BEGIN
    SELECT position('v17.35 — كلُّ حسابٍ في معاملةٍ فرعيّة' IN p.prosrc) > 0
           AND position('auth scrub skipped' IN p.prosrc) = 0
           AND p.prosecdef = b.prosecdef AND p.proowner = b.proowner AND p.provolatile = b.provolatile
           AND COALESCE(p.proacl::text, '(افتراضي)') = b.acl
           AND p.proconfig::text IS NOT DISTINCT FROM b.cfg
      INTO v_ok
      FROM pg_proc p, _v1735c b
     WHERE p.oid = to_regprocedure('public.purge_expired_accounts()');
    IF v_ok IS NOT TRUE THEN
        RAISE EXCEPTION '🔴 v17.35c: الدالّةُ بعد التعديل ليست المقصودة، أو تغيّر فيها غيرُ جسمها (المالك · صلاحيّةُ المالك · المنح · الإعداد) — أُلغي التغيير';
    END IF;

    v_bad := pg_temp.v1735c_bad_nulls();
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION '🔴 v17.35c: ما زالت الدالّةُ تكتب NULL في عمودٍ لا يقبله (%) — أُلغي التغيير', v_bad;
    END IF;

    SELECT string_agg(m.priv || ' ' || m.obj, ' · ') INTO v_bad FROM pg_temp.v1735c_missing() m;
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION '🔴 v17.35c: ما زال مالكُ الدالّة بلا صلاحيّةٍ على ما تكتبه (%) — أُلغي التغيير', v_bad;
    END IF;

    v_probe := pg_temp.v1735c_probe();
    IF v_probe !~ '^(ok:[0-9]+|no_account)$' THEN
        RAISE EXCEPTION '🔴 v17.35c: جُرّب المحوُ على هذا الخادم فلم ينجح (%) — أُلغي التغيير', v_probe;
    END IF;
    UPDATE _v1735c SET probe = v_probe;
END
$verify$;

-- ⑦ جدولُ النتيجة — للقراءة. أوّلُ سطرٍ اسمُ الخادم.
SELECT x.item AS "البند", x.val AS "القيمة", x.ok AS "الحال"
  FROM (
    SELECT 0 AS ord, 'الخادم' AS item,
           COALESCE(host(inet_server_addr()), 'محلّي/مقبس') || ' · ' || current_database()
           || ' · PostgreSQL ' || current_setting('server_version') AS val,
           '—' AS ok
    UNION ALL
    SELECT 1, 'ليس مختبرَ طوكيو', '',
           CASE WHEN obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382'
                THEN '❌' ELSE '✅' END
    UNION ALL
    SELECT 2, 'دالّةُ محو الحسابات',
           CASE WHEN (SELECT already FROM _v1735c) THEN 'كانت محدَّثةً من قبل' ELSE 'عُدّلت من نصّها الحيّ' END, '✅'
    UNION ALL
    SELECT 3, 'أعمدةٌ كانت تُسقط المحوَ كلَّه',
           COALESCE((SELECT bad_before FROM _v1735c), 'لا شيء'), '✅'
    UNION ALL
    SELECT 4, 'صلاحيّاتٌ كانت تنقص مالكَ الدالّة ومُنحت',
           COALESCE((SELECT granted FROM _v1735c), 'لا شيء'), '✅'
    UNION ALL
    SELECT 5, 'التجربةُ على هذا الخادم',
           CASE WHEN (SELECT probe FROM _v1735c) = 'no_account' THEN 'لم تُجرَّب: لا حسابَ غيرُ الإدارة'
                ELSE 'مُحيت حساباتُ الخادم وأُلغيت التجربةُ كلُّها، فلم يُمحَ منها شيء (عددُها: '
                     || substr((SELECT probe FROM _v1735c), 4) || ')' END,
           CASE WHEN (SELECT probe FROM _v1735c) = 'no_account' THEN '—' ELSE '✅' END
    UNION ALL
    SELECT 6, 'حساباتٌ محذوفةٌ حان محوُها الآن (تُمحى الليلة)',
           (SELECT count(*)::text FROM public.users
             WHERE purge_after IS NOT NULL AND purge_after < now() AND COALESCE(is_anonymized, false) = false), '—'
  ) x
 ORDER BY x.ord;

COMMIT;
