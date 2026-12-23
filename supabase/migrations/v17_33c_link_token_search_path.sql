\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════
-- v17.33c — زرّا «اربط تيليجرام» و«اربط واتساب» من المتصفّح: رمزُ الربط يُصدَر
-- ═══════════════════════════════════════════════════════════════════
-- عيبٌ وُجد أثناء تمرين حارس هويّة المحادثة (٢٣ ديسمبر ٢٠٢٦):
--
--   `public.bot_create_link_token()` تُصدر الرمزَ بـ`gen_random_bytes(9)` بلا اسم مخطّطها، ومسارُ
--   بحثها `public` وحده — و`gen_random_bytes` تعيش في مخطّط `extensions` (كلُّ دالّةٍ حيّةٍ أخرى
--   تناديها باسمها الكامل `extensions.gen_random_bytes`). فالنداءُ يسقط بـ
--   «function gen_random_bytes(integer) does not exist»، والزرّان في الموقع يقولان «سجّل دخولك
--   أولاً» لمن هو مسجَّل. والربطُ من داخل تيليجرام طريقٌ آخر لا يمرّ بها، فلم يظهر العيبُ هناك.
--   قِيس على نسخةٍ محلّيّةٍ من عقل القاعدة الحيّ؛ وهذه الهجرةُ تقيسه على الخادم نفسِه قبل أن تمسّ.
--
-- تنادي الدالّةَ كما يناديها الموقع (بدور المسجَّل، في معاملةٍ فرعيّةٍ تُلغى دائماً فلا يبقى رمز):
--   · تُصدر الرمز ⇒ لا يُغيَّر شيء، وتقول ذلك.
--   · تسقط بذلك الخطأ بعينه و`extensions.gen_random_bytes` قائمة ⇒ يُضاف `extensions` إلى مسار
--     بحث الدالّة، ثمّ يُعاد القياس: يجب أن يُصدَر الرمز، وإلّا رُفضت الهجرةُ وأُلغي التغيير.
--   · تسقط بغيره، أو لا حسابَ تُجرى عليه التجربة ⇒ لا يُغيَّر شيء، ويُطبع السببُ كما هو (⚠️).
--
-- 🪤 يُعدَّل مسارُ البحث لا جسمُ الدالّة: الجسمُ يبقى حرفاً بحرف، فبصمتُه لا تتغيّر، وصلاحيّةُ
--    المالك والمالكُ ومنحُ التنفيذ كما هي — وتُقارَن الأربعةُ بما كانت عليه قبل التعديل، لا بما
--    نظنّه: الدالّةُ يناديها الزائرُ أيضاً (منحُ PUBLIC) وتردّه هي بـ«AUTH_REQUIRED»، فتحقّقٌ
--    يشترط «الزائرُ لا ينادي» كان يُسقط الهجرةَ على دالّةٍ سليمة (قِيس في أوّل تمرين).
-- 🪤 و`pg_temp` آخرَ المسار صراحةً: بدونه يُبحث فيه أوّلاً عن الجداول، والدالّةُ بصلاحيّة مالكها.
-- 🪤 الدالّةُ تُعرَف بـ`to_regprocedure` لا بـ`::regprocedure`: الثاني يرمي عند التخطيط إن غابت.
-- 🪤 `\set ON_ERROR_STOP on` أوّلُ سطر: بدونه يطبع psql خطأَ الحارس ثمّ يُكمل ويُثبّت.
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

CREATE TEMP TABLE _v1733c ON COMMIT DROP AS
SELECT NULL::text AS probe_before, NULL::text AS probe_after, NULL::text AS action,
       NULL::text AS path_before, NULL::text AS path_after;

-- ② القياس — تُنادى الدالّةُ كما يناديها الموقع. تُعيد «ok» أو سببَ ما منعها.
--    المعاملةُ الفرعيّةُ تُختم باستثناءٍ دائماً، فلا يبقى رمزٌ ولا يُحذف رمزٌ قائم.
CREATE FUNCTION pg_temp.v1733c_probe() RETURNS text
LANGUAGE plpgsql
AS $f$
DECLARE
    v_id  text;
    v_tok text;
    v_msg text;
BEGIN
    SELECT u.id INTO v_id
      FROM public.users u
     WHERE u.id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       AND u.user_type IN ('buyer', 'seller') AND u.deleted_at IS NULL
     ORDER BY (u.user_type = 'buyer') DESC, u.created_at
     LIMIT 1;
    IF v_id IS NULL THEN
        RETURN 'no_row';
    END IF;
    BEGIN
        SET LOCAL ROLE authenticated;
        PERFORM set_config('request.jwt.claim.sub', v_id, true);
        PERFORM set_config('request.jwt.claims',
                           json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
        v_tok := public.bot_create_link_token();
        RAISE EXCEPTION 'TAKI_PROBE_DONE:%', (v_tok IS NOT NULL AND length(v_tok) >= 12) USING ERRCODE = 'P0001';
    EXCEPTION
        WHEN OTHERS THEN
            GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
            RETURN CASE v_msg WHEN 'TAKI_PROBE_DONE:t' THEN 'ok'
                              WHEN 'TAKI_PROBE_DONE:f' THEN 'failed: empty token'
                              ELSE 'failed: ' || v_msg END;
    END;
END
$f$;

-- ③ القرار
DO $fix$
DECLARE
    v_fn          regprocedure := to_regprocedure('public.bot_create_link_token()');
    v_before      text;
    v_after       text;
    v_action      text;
    v_path_before text;
    v_path_after  text;
    v_md5_before  text;
    v_acl_before  text;
    v_def_before  boolean;
    v_own_before  oid;
    v_ok          boolean;
BEGIN
    IF v_fn IS NULL THEN
        RAISE EXCEPTION '🔴 v17.33c: الدالّةُ bot_create_link_token() غيرُ قائمة — لم يُغيَّر شيء';
    END IF;

    SELECT COALESCE((SELECT substr(c, 13) FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%'), '(غير مضبوط)'),
           md5(p.prosrc), COALESCE(p.proacl::text, '(افتراضي)'), p.prosecdef, p.proowner
      INTO v_path_before, v_md5_before, v_acl_before, v_def_before, v_own_before
      FROM pg_proc p
     WHERE p.oid = v_fn;

    v_before := pg_temp.v1733c_probe();

    IF v_before = 'ok' THEN
        v_action := 'none_needed';
        v_after  := v_before;
    ELSIF v_before = 'failed: function gen_random_bytes(integer) does not exist'
          AND to_regprocedure('extensions.gen_random_bytes(integer)') IS NOT NULL THEN
        ALTER FUNCTION public.bot_create_link_token() SET search_path TO 'public', 'extensions', 'pg_temp';

        v_after := pg_temp.v1733c_probe();
        IF v_after <> 'ok' THEN
            RAISE EXCEPTION '🔴 v17.33c: أُضيف extensions إلى مسار البحث وما زال الرمزُ لا يُصدَر (%) — أُلغي التغيير', v_after;
        END IF;

        -- ما لم يُقصد تغييرُه لم يتغيّر: يُقارَن بما كان قبل التعديل (الجسم · صلاحيّةُ المالك ·
        -- المالك · منحُ التنفيذ)، ومسارُ البحث هو المقصودُ بعينه
        SELECT md5(p.prosrc) = v_md5_before
               AND p.prosecdef = v_def_before
               AND p.proowner = v_own_before
               AND COALESCE(p.proacl::text, '(افتراضي)') = v_acl_before
               AND p.proconfig @> ARRAY['search_path=public, extensions, pg_temp']
          INTO v_ok
          FROM pg_proc p
         WHERE p.oid = v_fn;
        IF v_ok IS NOT TRUE THEN
            RAISE EXCEPTION '🔴 v17.33c: تغيّر في الدالّة غيرُ مسار بحثها (الجسم · صلاحيّةُ المالك · المالك · منحُ التنفيذ) أو المسارُ ليس المقصود — أُلغي التغيير';
        END IF;
        v_action := 'fixed';
    ELSE
        v_action := 'untouched';
        v_after  := v_before;
    END IF;

    SELECT COALESCE((SELECT substr(c, 13) FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%'), '(غير مضبوط)')
      INTO v_path_after
      FROM pg_proc p
     WHERE p.oid = v_fn;

    -- ما لم يُصلَح لم يُمسّ
    IF v_action <> 'fixed' AND v_path_after IS DISTINCT FROM v_path_before THEN
        RAISE EXCEPTION '🔴 v17.33c: تغيّر مسارُ البحث بلا إصلاح («%» ⇐ «%»)', v_path_before, v_path_after;
    END IF;

    UPDATE _v1733c SET probe_before = v_before, probe_after = v_after, action = v_action,
                       path_before = v_path_before, path_after = v_path_after;
END
$fix$;

DROP FUNCTION pg_temp.v1733c_probe();

-- ④ جدولُ النتيجة — للقراءة. أوّلُ سطرٍ اسمُ الخادم.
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
    SELECT 2, 'رمزُ الربط قبل هذه الهجرة',
           CASE (SELECT probe_before FROM _v1733c)
                WHEN 'ok' THEN 'كان يُصدَر'
                WHEN 'no_row' THEN 'لم يُجرَّب: لا حسابَ تُجرى عليه التجربة'
                ELSE 'كان لا يُصدَر — ' || (SELECT probe_before FROM _v1733c) END,
           '—'
    UNION ALL
    SELECT 3, 'ما فعلته الهجرة',
           CASE (SELECT action FROM _v1733c)
                WHEN 'none_needed' THEN 'لا شيء: الزرّان يعملان'
                WHEN 'fixed' THEN 'أُضيف extensions إلى مسار بحث الدالّة'
                ELSE 'لا شيء: السببُ ليس ممّا تعالجه هذه الهجرة' END,
           CASE (SELECT action FROM _v1733c) WHEN 'untouched' THEN '⚠️' ELSE '✅' END
    UNION ALL
    SELECT 4, 'رمزُ الربط الآن',
           CASE (SELECT probe_after FROM _v1733c)
                WHEN 'ok' THEN 'يُصدَر (جُرّب بدور المسجَّل)'
                WHEN 'no_row' THEN 'لم يُجرَّب'
                ELSE 'لا يُصدَر — ' || (SELECT probe_after FROM _v1733c) END,
           CASE (SELECT probe_after FROM _v1733c) WHEN 'ok' THEN '✅' ELSE '⚠️' END
    UNION ALL
    SELECT 5, 'مسارُ بحث الدالّة: قبل ⇐ بعد',
           (SELECT path_before || ' ⇐ ' || path_after FROM _v1733c), '—'
  ) x
 ORDER BY x.ord;

COMMIT;
