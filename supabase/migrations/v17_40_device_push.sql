\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════════
-- v17.40 — إشعاراتُ الجهاز في تطبيقَي المتجرين: رمزُ الجهاز لمن دخل به الآن
-- ═══════════════════════════════════════════════════════════════════════════════
-- الجدولُ (`device_push_tokens`) والمشغّلُ الذي يسأله قائمان منذ v15.80، ولم يكتب فيه أحدٌ قطّ. وما يمنع
-- الكتابةَ الصحيحة سياستُه نفسُها: رمزٌ سُجّل لحسابٍ لا يستطيع حسابٌ آخر على الجهاز نفسِه أن يأخذه
-- (`42501`) — فمن دخل بعد غيره بلا إشعارات، وإشعاراتُ الأوّل تصل إلى جهازٍ لم يعد له.
--
--   ① `device_push_claim`   — الداخلُ يأخذ رمزَ جهازه ممّن سبقه، وآخرُ عشرة أجهزةٍ لكلّ حساب.
--   ② `device_push_release` — الخروجُ يمحو الرمز. بلا جلسة: خروجٌ انقطعت شبكتُه يُكمَل بعد أن مُسحت،
--      ومن يملك الرمزَ هو الجهازُ وحده (لا يُعاد لأحدٍ ولا يُعرض).
--   ③ ولا طريقَ إلى الجدول غيرُهما: سياساتُه الأربعُ وصلاحيّاتُ المتصفّح عليه تُزال (صفرُ قارئٍ وكاتب).
--   ④ `native_push` في قائمة ما يُقرأ من الإعدادات: التطبيقُ لا يسأل عن الإذن قبل أن يستطيع الخادمُ
--      الإرسال. ولا يُكتب هنا — يكتبه `supabase/ops/set-push-keys.sh` بعد أن تقبل أبل المفتاح.
--   ⑤ وحقُّ العدّاد في `push_subscriptions`: بدونه لا يُحفظ جهازٌ في الموقع أصلاً. يُثبَّت، ويقول الجدولُ
--      في الآخر هل كان ناقصاً.
-- ═══════════════════════════════════════════════════════════════════════════════

-- حارسُ المختبر — هجرةُ إنتاج
DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
    END IF;
END
$guard$;

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ما كان قبلها
CREATE TEMP TABLE _v1740 ON COMMIT DROP AS
SELECT (SELECT count(*) FROM public.device_push_tokens)                                                 AS tokens,
       has_sequence_privilege('authenticated', 'public.push_subscriptions_id_seq', 'USAGE')             AS web_seq,
       p.qual AS policy_qual, p.roles::text AS policy_roles, p.permissive, p.cmd,
       NULL::text AS tried
  FROM pg_policies p
 WHERE p.schemaname = 'public' AND p.tablename = 'platform_settings' AND p.policyname = 'platform_settings_select';

DO $before$
DECLARE
    v_owner pg_roles%ROWTYPE;
BEGIN
    IF (SELECT count(*) FROM _v1740) <> 1 OR (SELECT permissive || cmd FROM _v1740) <> 'PERMISSIVESELECT' THEN
        RAISE EXCEPTION '🔴 v17.40: سياسةُ قراءة الإعدادات (platform_settings_select) ليست كما نعرفها — لم يُغيَّر شيء';
    END IF;
    -- المشغّلُ يسأل جدولَ الجوّالات، ومالكُه يقرؤه رغم حماية الصفوف: وإلّا سُجّلت الأجهزةُ ولم يُرسَل إليها
    SELECT r.* INTO v_owner
      FROM pg_proc f JOIN pg_roles r ON r.oid = f.proowner
     WHERE f.oid = to_regprocedure('public.handle_notification_push()')
       AND f.prosecdef AND position('device_push_tokens' in f.prosrc) > 0;
    IF NOT FOUND THEN
        RAISE EXCEPTION '🔴 v17.40: مشغّلُ الإشعارات على هذا الخادم لا يسأل عن أجهزة التطبيق — لم يُغيَّر شيء';
    END IF;
    IF NOT (v_owner.rolsuper OR v_owner.rolbypassrls) THEN
        RAISE EXCEPTION '🔴 v17.40: مالكُ مشغّل الإشعارات (%) لا يرى صفوفَ أجهزة التطبيق — لم يُغيَّر شيء', v_owner.rolname;
    END IF;
END
$before$;

-- ① الداخلُ يأخذ رمزَ جهازه
CREATE OR REPLACE FUNCTION public.device_push_claim(p_token text, p_platform text, p_app_version text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE
    v_uid text := auth.uid()::text;
    v_ok  boolean;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '42501';
    END IF;
    v_ok := CASE p_platform
                WHEN 'ios'     THEN length(p_token) BETWEEN 64 AND 200  AND p_token ~ '^[0-9a-f]+$'
                WHEN 'android' THEN length(p_token) BETWEEN 20 AND 2048 AND p_token ~ '^[A-Za-z0-9_:.=-]+$'
            END;
    IF v_ok IS NOT TRUE THEN
        RAISE EXCEPTION 'BAD_TOKEN' USING ERRCODE = '22023';
    END IF;
    PERFORM public.taki_rate_check('devpush1h:' || v_uid, 60, 3600, 'RATE_LIMIT');

    INSERT INTO public.device_push_tokens (user_id, token, platform, app_version)
    VALUES (v_uid, p_token, p_platform, NULLIF(left(p_app_version, 20), ''))
    ON CONFLICT (token) DO UPDATE
       SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform,
           app_version = EXCLUDED.app_version, last_used_at = now();

    DELETE FROM public.device_push_tokens
     WHERE user_id = v_uid
       AND id NOT IN (SELECT d.id FROM public.device_push_tokens d WHERE d.user_id = v_uid
                       ORDER BY d.last_used_at DESC, d.id DESC LIMIT 10);
END
$fn$;

-- ② الخروجُ يمحوه
CREATE OR REPLACE FUNCTION public.device_push_release(p_token text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$ DELETE FROM public.device_push_tokens WHERE token = p_token; $fn$;

REVOKE ALL ON FUNCTION public.device_push_claim(text, text, text), public.device_push_release(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.device_push_claim(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.device_push_release(text) TO anon, authenticated;

-- ③ ولا طريقَ غيرُهما
DROP POLICY IF EXISTS device_tokens_self_select ON public.device_push_tokens;
DROP POLICY IF EXISTS device_tokens_self_insert ON public.device_push_tokens;
DROP POLICY IF EXISTS device_tokens_self_update ON public.device_push_tokens;
DROP POLICY IF EXISTS device_tokens_self_delete ON public.device_push_tokens;
ALTER TABLE public.device_push_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.device_push_tokens FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.device_push_tokens_id_seq FROM PUBLIC, anon, authenticated;

-- ④ قائمةُ ما يُقرأ من الإعدادات: من نصّها الحيّ، بعنصرٍ واحدٍ يُضاف، وبأدوارها كما هي
DO $policy$
DECLARE
    v_qual  text;
    v_roles text;
BEGIN
    SELECT policy_qual, policy_roles INTO v_qual, v_roles FROM _v1740;
    IF position('''native_push''::text' in v_qual) > 0 THEN RETURN; END IF;
    v_qual := regexp_replace(v_qual, '(key = ANY \(ARRAY\[)', '\1''native_push''::text, ');
    IF position('''native_push''::text' in v_qual) = 0 THEN
        RAISE EXCEPTION '🔴 v17.40: تعذّرت إضافةُ المفتاح إلى سياسة القراءة — أُلغي التغيير';
    END IF;
    DROP POLICY platform_settings_select ON public.platform_settings;
    EXECUTE format('CREATE POLICY platform_settings_select ON public.platform_settings FOR SELECT TO %s USING (%s)',
                   trim(both '{}' from v_roles), v_qual);
END
$policy$;

-- ⑤ حفظُ جهازٍ في الموقع يحتاج رقماً من عدّاده
GRANT USAGE ON SEQUENCE public.push_subscriptions_id_seq TO authenticated;

-- ⑥ التجربةُ بأدوار الطلبات الحقيقيّة، ثمّ تُلغى كلُّها (الرمزُ T1740 يعني: بلغت آخرَها)
DO $try$
DECLARE
    v_ids  text[];
    v_tok  text := repeat('0123456789abcdef', 4);
    v_who  text;
    v_n    integer;
BEGIN
    SELECT array_agg(id) INTO v_ids
      FROM (SELECT id FROM public.users WHERE id ~ '^[0-9a-f-]{36}$' ORDER BY id LIMIT 2) u;
    IF COALESCE(cardinality(v_ids), 0) < 2 THEN
        UPDATE _v1740 SET tried = 'لم تُجرَّب: أقلُّ من حسابين';
        RETURN;
    END IF;
    BEGIN
        INSERT INTO public.platform_settings (key, value) VALUES ('native_push', '{"ios": true}')
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

        SET LOCAL ROLE authenticated;
        PERFORM set_config('request.jwt.claim.sub', v_ids[1], true),
                set_config('request.jwt.claims', json_build_object('sub', v_ids[1], 'role', 'authenticated')::text, true);
        PERFORM public.device_push_claim(v_tok, 'ios', '17.40');
        PERFORM set_config('request.jwt.claim.sub', v_ids[2], true),
                set_config('request.jwt.claims', json_build_object('sub', v_ids[2], 'role', 'authenticated')::text, true);
        PERFORM public.device_push_claim(v_tok, 'ios', '17.40');
        BEGIN
            PERFORM public.device_push_claim('ليس رمزَ جهاز', 'ios');
            RAISE EXCEPTION '🔴 v17.40: قُبل رمزٌ فاسد — أُلغي التغيير';
        EXCEPTION WHEN invalid_parameter_value THEN NULL;
        END;
        BEGIN
            PERFORM 1 FROM public.device_push_tokens;
            RAISE EXCEPTION '🔴 v17.40: المسجَّلُ ما زال يقرأ الجدول — أُلغي التغيير';
        EXCEPTION WHEN insufficient_privilege THEN NULL;
        END;
        RESET ROLE;
        SELECT count(*), min(user_id) INTO v_n, v_who FROM public.device_push_tokens WHERE token = v_tok;
        IF v_n <> 1 OR v_who <> v_ids[2] THEN
            RAISE EXCEPTION '🔴 v17.40: الرمزُ لم ينتقل إلى الداخل الثاني — أُلغي التغيير';
        END IF;

        PERFORM set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
        SET LOCAL ROLE anon;
        SELECT count(*) INTO v_n FROM public.platform_settings WHERE key = 'native_push';
        PERFORM public.device_push_release(v_tok);
        BEGIN
            PERFORM public.device_push_claim(v_tok, 'ios');
            RAISE EXCEPTION '🔴 v17.40: زائرٌ بلا حسابٍ سجّل جهازاً — أُلغي التغيير';
        EXCEPTION WHEN insufficient_privilege THEN NULL;
        END;
        RESET ROLE;
        IF v_n <> 1 THEN
            RAISE EXCEPTION '🔴 v17.40: المفتاحُ native_push لا يُقرأ — أُلغي التغيير';
        END IF;
        IF EXISTS (SELECT 1 FROM public.device_push_tokens WHERE token = v_tok) THEN
            RAISE EXCEPTION '🔴 v17.40: الخروجُ لم يمحُ الرمز — أُلغي التغيير';
        END IF;
        RAISE EXCEPTION 'بلغت التجربةُ آخرَها' USING ERRCODE = 'T1740';
    EXCEPTION WHEN SQLSTATE 'T1740' THEN NULL;
    END;
    UPDATE _v1740 SET tried = 'نجحت';
END
$try$;

-- ⑦ ولم يتغيّر غيرُ ما ذُكر
DO $verify$
DECLARE
    v   _v1740%ROWTYPE;
    v_q text;
    v_r text;
BEGIN
    SELECT * INTO v FROM _v1740;
    SELECT qual, roles::text INTO v_q, v_r FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'platform_settings' AND policyname = 'platform_settings_select';
    IF replace(v_q, '''native_push''::text, ', '') IS DISTINCT FROM replace(v.policy_qual, '''native_push''::text, ', '')
       OR v_r IS DISTINCT FROM v.policy_roles OR position('''native_push''::text' in v_q) = 0 THEN
        RAISE EXCEPTION '🔴 v17.40: تغيّر في سياسة القراءة غيرُ المفتاح المضاف — أُلغي التغيير';
    END IF;
    IF (SELECT count(*) FROM public.device_push_tokens) <> v.tokens THEN
        RAISE EXCEPTION '🔴 v17.40: تغيّر عددُ الأجهزة المسجَّلة — أُلغي التغيير';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'device_push_tokens')
       OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.device_push_tokens'::regclass) THEN
        RAISE EXCEPTION '🔴 v17.40: على جدول الأجهزة سياسةٌ لا نعرفها، أو حمايتُه مطفأة — أُلغي التغيير';
    END IF;
    IF NOT (has_table_privilege('service_role', 'public.device_push_tokens', 'SELECT')
            AND has_table_privilege('service_role', 'public.device_push_tokens', 'DELETE')
            AND has_table_privilege('service_role', 'public.app_secrets', 'SELECT')) THEN
        RAISE EXCEPTION '🔴 v17.40: دالّةُ الإرسال لا تقرأ الأجهزةَ أو مفاتيحَها — أُلغي التغيير';
    END IF;
END
$verify$;

NOTIFY pgrst, 'reload schema';

-- ⑧ جدولُ النتيجة — للقراءة. أوّلُ سطرٍ اسمُ الخادم.
SELECT x.item AS "البند", x.val AS "القيمة", x.ok AS "الحال"
  FROM (
    SELECT 0 AS ord, 'الخادم' AS item,
           COALESCE(host(inet_server_addr()), 'محلّي/مقبس') || ' · ' || current_database()
           || ' · PostgreSQL ' || current_setting('server_version') AS val, '—' AS ok
    UNION ALL
    SELECT 1, 'ليس مختبرَ طوكيو', '',
           CASE WHEN obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382'
                THEN '❌' ELSE '✅' END
    UNION ALL
    SELECT 2, 'تجربةُ التسجيل والانتقال والخروج (أُلغي أثرُها)', tried,
           CASE WHEN tried = 'نجحت' THEN '✅' ELSE '—' END FROM _v1740
    UNION ALL
    SELECT 3, 'جوّالاتٌ مسجَّلةٌ في التطبيقين الآن', tokens::text, '—' FROM _v1740
    UNION ALL
    SELECT 4, 'أجهزةٌ مسجَّلةٌ في الموقع الآن', (SELECT count(*)::text FROM public.push_subscriptions), '—'
    UNION ALL
    SELECT 5, 'حفظُ جهازٍ في الموقع قبل هذه الهجرة',
           CASE WHEN web_seq THEN 'كان مسموحاً' ELSE 'كان ممنوعاً — فُتح الآن' END, '✅' FROM _v1740
  ) x
 ORDER BY x.ord;

COMMIT;
