\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════════
-- v17.45 (٢) — الإشعاراتُ والبريد: كلُّ خانةٍ بلغتها، وقائمةٌ للعروض التي أخفتها الإدارة
-- ═══════════════════════════════════════════════════════════════════════════════
-- ① كانت دوالُّ الإشعارات تكتب الجملةَ العربيّة في خانة الإنجليزيّة أيضاً: من لغتُه الإنجليزيّة صار يقرأ جملةً
--    إنجليزيّة. وما كتبه المديرُ بيده (سببٌ أو ملاحظة) يبقى كما كتبه في اللغتين.
-- ② كاتبُ التقييم يُبلَّغ حين يردّ عليه المتجر.
-- ③ ما أخفته الإدارةُ له قائمةٌ في لوحة المدير وزرُّ إعادة (admin_hidden_deals)، ويُحفظ معه سببُه.
-- ④ البلاغُ يُسمّي عرضَه.
-- ⑤ رسالةُ الشكوى إلى بريدنا تُبنى بصائغ بقيّة الرسائل.
-- ⑥ تذكيرُ إعداد المتجر خمسُ خطوات: ساعاتُ العمل اختياريّة.
--
-- 🪤 تعمل بعد هجرة الاشتراك (تستعمل منها `html_text` و`when_text`)، وتُرفض قبلها.
-- 🪤 الدوالُّ القائمة تُبدَّل ببصمة أجسامها: يُقبل الأصليُّ أو الجديد، ونصٌّ ثالثٌ يُرفض بلا تغيير.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ⓪ حارسُ المختبر — هجرةُ إنتاج
DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
    END IF;
END
$guard$;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL client_min_messages = warning;

-- ما كانت عليه الدوالُّ القائمة — يُقارَن به بعد التعديل
CREATE TEMP TABLE _v1745n ON COMMIT DROP AS
SELECT k.fn, k.md5_old, k.md5_new, md5(p.prosrc) AS md5_before, p.prosecdef, p.proowner, p.provolatile,
       COALESCE(p.proacl::text, '(افتراضي)') AS acl
  FROM (VALUES
    ('taki_ar_days', 'e118d0d6919bd0afcf724152564608df', 'ada13ae37a00c2aa005348cba1539ef3'),
    ('taki_notify_deal_published', 'dcd68f149238b61cb10574ee748db407', 'f18bd76dfd83f03f98b835b8b34649c3'),
    ('taki_guard_publish_needs_declaration', 'ff11d7c4460f58def1a6c058f83f02b2', 'e45adedee924c57a21312a5d75b44347'),
    ('taki_deliver_warnings', 'df8cc8cc9ebef10a710dc134faed1064', 'c47c216056a585172dbf825e8a086d74'),
    ('taki_moderation_escalate', '802f898fa5253127a6ac214bd8ede168', 'fed5639f66acd676707d4c09ca44cf71'),
    ('taki_cancel_abuse_scan', '54083c47b21850bd025085f99156f178', '65f438a2b58055aedf3e9bea40edc4ae'),
    ('taki_expire_verifications', '9fd1e092309bfa03a2fd5c848bb969de', '01c0fa4cf712427445a3833e98c137cb'),
    ('taki_verification_sla_alert', '11c9fb5b60e4ba061aa3d7b3bcf64b4c', '15677cddd713e4f60d11a1ecfc55fec3'),
    ('taki_merchant_setup_reminders', '067350726e7cc15c77435cc48f8c3391', '08ec703d6d2bd9297227fcbf1c347a0e'),
    ('taki_complaint_mail', 'a30e45307e38293d5eefa8948ec3753f', '9d6c1a118bd1fad186e343b15d626de9'),
    ('bot_delivery_track_status', 'd4848ee0a21b9ed057fc86406b7f4562', '4467d80d939720727911eded9b1bc4f6'),
    ('set_rating_reply', '5927ea3812e20aaf24f0ccfb8c4e71c5', 'c30785f37c3d823787c14f188797934c'),
    ('admin_delete_rating', '3955f29ec160068c607d0618be58b2d8', '939481f46bec3bcabd68c60c30b64e85'),
    ('admin_hide_deal', '167eef9c10fed79f77e11b1f4953e40b', '91cf60e05c6c959d9c9b1afdf855e838'),
    ('admin_list_reports', '3efe9fd5ea57ad81051f8bbc15c51b74', '7d051b77351b6593e3067184427718f2'),
    ('admin_resolve_store_name', 'dd258cea0d56a7e897da8df64f4fe0c0', 'da3d69b1006f917250df0d48137f7949'),
    ('admin_resolve_verification', '7cc99e9ae0ce7b96c8bb309ee2753963', '57775dcd94a0bdfc1c4e51a158a08d71'),
    ('admin_set_booking_ban', '6df318ebba6177e4033d91719a803ed0', '19b344f60a67f73216bfc55374da7a25'),
    ('admin_set_store_delivery', 'cf3e3fde8830506f666bd4aa52a20563', 'ac3d1d08db895341bb727ef63ab549c7'),
    ('admin_suspend_account', 'b50852ed78cfb00196079ef904f86fdd', '29b517465b72c3a10bc871423c6a8c89'),
    ('admin_sweep_unverified_deals', '86fd322a7b329ed1a246ae1ea03a5c40', '87515ed0c58695d2981023207b8b127a'),
    ('tr_deal_reports_closed', '31051d9297c181a3323ced086bf0318d', '18085b0bebbc2122d9e1b6cccce425d9'),
    ('analyst_weekly_pulse', '1762e9c126e5f17419e3e725ba6c18ec', '552e57ed25e8ab354fd142cc73d8db4c'),
    ('handle_new_complaint', '2af86d8b18e1f3f70b58b6cedf8ff237', '5a4046cda4b76a173fd0ee175b60ee68')
  ) k(fn, md5_old, md5_new)
  LEFT JOIN pg_proc p ON p.proname = k.fn AND p.pronamespace = 'public'::regnamespace;

DO $before$
DECLARE v_bad text;
BEGIN
    IF to_regprocedure('taki_internal.html_text(text)') IS NULL OR to_regprocedure('taki_internal.when_text(integer, text)') IS NULL THEN
        RAISE EXCEPTION '🔴 v17.45 (٢): هجرةُ الاشتراك (١) لم تُشغَّل بعد — لم يُغيَّر شيء';
    END IF;
    SELECT string_agg(fn || ' (' || COALESCE(md5_before, 'غير قائمة') || ')', ' · ') INTO v_bad
      FROM _v1745n WHERE md5_before IS NULL OR md5_before NOT IN (md5_old, md5_new);
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION '🔴 v17.45 (٢): على هذا الخادم نصٌّ ليس الذي نعرفه: % — لم يُغيَّر شيء', v_bad;
    END IF;
    IF (SELECT count(*) FROM _v1745n) <> 24 THEN RAISE EXCEPTION '🔴 v17.45 (٢): دالّةٌ بنسختين — لم يُغيَّر شيء'; END IF;
END
$before$;

-- ═══ ① الأعمدةُ والجدولُ والدوالُّ المساعدة ═════════════════════════════════════

-- نصُّ التنبيه المؤجَّل بالإنجليزيّة (ما كتبته الإدارةُ بيدها يبقى نصّاً واحداً كما كُتب)
ALTER TABLE public.pending_warnings ADD COLUMN IF NOT EXISTS message_en text;

-- عروضٌ أخفتها الإدارة. السببُ هنا لا في `deals`: ذاك الجدولُ يقرؤه كلُّ زائر.
CREATE TABLE IF NOT EXISTS taki_internal.deal_hides (
  deal_id    text PRIMARY KEY REFERENCES public.deals(id) ON DELETE CASCADE,
  reason     text NOT NULL,
  was_status text NOT NULL,
  hidden_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deal_hides_recent_idx ON taki_internal.deal_hides (hidden_at DESC);

-- نصٌّ كتبه إنسانٌ يُختم بنقطةٍ واحدة، إلّا إن ختمه صاحبُه
CREATE OR REPLACE FUNCTION taki_internal.with_stop(p_text text)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE WHEN t ~ '[.!?؟…]$' THEN t ELSE t || '.' END
    FROM (SELECT btrim(COALESCE(p_text, ''), E' \t\r\n') AS t) x
$function$;

CREATE OR REPLACE FUNCTION taki_internal.en_days(p_n integer)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT p_n::text || CASE WHEN p_n = 1 THEN ' day' ELSE ' days' END
$function$;

-- هل يراه المشترون الآن؟ بشرط صفحة العروض نفسِه: now ظاهر · soon نُشر ولم يبدأ موعدُه · no لا يظهر لهم
CREATE OR REPLACE FUNCTION taki_internal.deal_seen(d public.deals)
 RETURNS text LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN d.status IS DISTINCT FROM 'active' OR d.hidden_by_reports_at IS NOT NULL OR COALESCE(d.sold_out, false)
      OR NOT (COALESCE(d.is_unlimited, false) OR COALESCE(d.quantity, 0) > 0 OR COALESCE(d.initial_quantity, 0) <= 0)
      OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = d.store_id AND (u.is_suspended OR u.deleted_at IS NOT NULL)) THEN 'no'
    WHEN COALESCE(d.starts_at, 0) > t.at THEN 'soon'
    WHEN t.at <= GREATEST(COALESCE(d.starts_at, 0), d.created_at)
              + (CASE WHEN COALESCE(d.expires_in_minutes, 0) = 0 THEN 120 ELSE d.expires_in_minutes END)::bigint * 60000 THEN 'now'
    ELSE 'no' END
    FROM (SELECT (extract(epoch FROM now()) * 1000)::bigint AS at) t
$function$;

-- وما يُقال لصاحبه عنه: خاتمةٌ واحدةٌ لكلّ رسالةٍ تذكر ظهورَ عرض
CREATE OR REPLACE FUNCTION taki_internal.deal_seen_text(d public.deals, p_lang text)
 RETURNS text LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE taki_internal.deal_seen(d) || CASE WHEN p_lang = 'en' THEN '_en' ELSE '_ar' END
    WHEN 'now_ar'  THEN '، وهو ظاهر للمشترين الآن في الرئيسية والبحث.'
    WHEN 'now_en'  THEN '. Buyers can see it now on the home page and in search.'
    WHEN 'soon_ar' THEN '، ويبدأ يوم ' || taki_internal.day_text(t.at, 'ar') || ' الساعة ' || to_char(t.at AT TIME ZONE 'Asia/Riyadh', 'FMHH12:MI')
                        || CASE WHEN extract(hour FROM t.at AT TIME ZONE 'Asia/Riyadh') < 12 THEN ' ص.' ELSE ' م.' END
    WHEN 'soon_en' THEN '. It starts on ' || taki_internal.day_text(t.at, 'en') || ' at ' || to_char(t.at AT TIME ZONE 'Asia/Riyadh', 'FMHH12:MI AM') || '.'
    WHEN 'no_en'   THEN '. Buyers cannot see it right now — check it under “Deals”.'
    ELSE '، وهو غير ظاهر للمشترين الآن: راجعه في «عروضي».' END
    FROM (SELECT to_timestamp(COALESCE(d.starts_at, 0) / 1000.0) AS at) t
$function$;

-- ═══ ② ما أخفته الإدارةُ لا يعيده إلّا رفعُها ════════════════════════════════════
-- كانت الرسالةُ تقول للتاجر «راسل الإدارة لإعادته» وزرُّ «تفعيل» في لوحته يعيده فوراً.
-- الموقعُ يحفظ العرضَ كلَّه بـupsert، وهو على صفٍّ قائمٍ تعديلٌ يمرّ من هنا (والمخفيُّ قائمٌ دائماً: مفتاحٌ أجنبيّ).
-- والسببُ لا يُذكر في الرفض: يصل صاحبَه في إشعاراته وحده.
CREATE OR REPLACE FUNCTION taki_internal.guard_admin_hidden_deal()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM taki_internal.deal_hides h WHERE h.deal_id = NEW.id) THEN
    -- زرُّ «حفظ التعديلات والنشر» يعيده فيُرفض معه التعديلُ كلُّه: يُسمّى له الزرُّ الذي يحفظ
    RAISE EXCEPTION USING ERRCODE = 'P0001', HINT = 'P0042',
      MESSAGE = CASE WHEN EXISTS (SELECT 1 FROM public.users u WHERE u.id = NEW.store_id AND u.preferred_lang = 'en')
        THEN '🚫 TAKI hid this deal; the reason is in your alerts. Edit it, tap “Save Only”, then contact TAKI to bring it back.'
        ELSE '🚫 أخفت إدارة تاكي هذا العرض، والسبب في إشعاراتك. عدّله واضغط «حفظ التعديل فقط»، ثم راسل الإدارة لإعادته.' END;
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS tr_a_guard_admin_hidden ON public.deals;
CREATE TRIGGER tr_a_guard_admin_hidden BEFORE UPDATE OF status ON public.deals
  FOR EACH ROW WHEN (NEW.status = 'active') EXECUTE FUNCTION taki_internal.guard_admin_hidden_deal();

-- قائمةُ ما أخفته الإدارة، للوحة: الأحدثُ أوّلاً، ومعها العددُ كلُّه
CREATE OR REPLACE FUNCTION public.admin_hidden_deals(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT public.taki_admin_perm('action_delete_deals') THEN
    RAISE EXCEPTION 'ليست لديك صلاحية إخفاء العروض' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'total', (SELECT count(*) FROM taki_internal.deal_hides h JOIN public.deals d ON d.id = h.deal_id WHERE d.status <> 'deleted'),
    'rows', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('deal_id', x.id, 'name', x.item_name, 'store_id', x.store_id, 'store', x.store,
                                          'reason', x.reason, 'hidden_at', x.hidden_at) ORDER BY x.hidden_at DESC, x.id)
        FROM (SELECT d.id, d.item_name, d.store_id, COALESCE(NULLIF(btrim(u.shop), ''), u.name) AS store, h.reason, h.hidden_at
                FROM taki_internal.deal_hides h
                JOIN public.deals d ON d.id = h.deal_id
                LEFT JOIN public.users u ON u.id = d.store_id
               WHERE d.status <> 'deleted'
               ORDER BY h.hidden_at DESC, d.id
               LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200) OFFSET GREATEST(COALESCE(p_offset, 0), 0)) x), '[]'::jsonb));
END $function$;

INSERT INTO public.admin_rpc_permissions (rpc_name, required_perm)
SELECT 'admin_hidden_deals', 'action_delete_deals'
 WHERE NOT EXISTS (SELECT 1 FROM public.admin_rpc_permissions WHERE rpc_name = 'admin_hidden_deals');

-- ═══ ③ الدوالُّ القائمة ═══

CREATE OR REPLACE FUNCTION public.taki_ar_days(p_n integer)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN p_n = 1 THEN 'يوم واحد'
    WHEN p_n = 2 THEN 'يومان'
    WHEN p_n % 100 BETWEEN 3 AND 10  THEN p_n::text || ' أيام'
    WHEN p_n % 100 BETWEEN 11 AND 99 THEN p_n::text || ' يوماً'
    ELSE p_n::text || ' يوم'   -- 100 يوم · 200 يوم · 101 يوم
  END;
$function$;

CREATE OR REPLACE FUNCTION public.taki_notify_deal_published()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_name text; v_no boolean; v_path text;
BEGIN
  IF NEW.status <> 'active' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'active' THEN RETURN NEW; END IF;
  -- رفعُ الإخفاء يقوله بنفسه، فلا يصل صاحبَه إشعاران عن الشيء نفسِه
  IF current_setting('taki.quiet_publish', true) = '1' THEN RETURN NEW; END IF;
  v_name := COALESCE(NEW.item_name, '');
  -- يُقال ما يراه المشترون فعلاً: عرضٌ لم يبدأ موعدُه، أو نفد، أو حجبته البلاغات ليس ظاهراً لهم
  v_no   := taki_internal.deal_seen(NEW) = 'no';
  v_path := CASE WHEN v_no THEN '/seller?tab=products' ELSE '/deal/' || NEW.id END;
  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  VALUES (NEW.store_id,
          CASE WHEN v_no THEN '⚠️ عرضك مفعّل وغير ظاهر' ELSE '✅ نُشر عرضك' END,
          CASE WHEN v_no THEN '⚠️ Your deal is on but not visible' ELSE '✅ Your deal is published' END,
          CASE WHEN v_no THEN '⚠️ فُعّل عرضك «' ELSE '✅ نُشر عرضك «' END || v_name || '»' || taki_internal.deal_seen_text(NEW, 'ar'),
          CASE WHEN v_no THEN '⚠️ Your deal “' || v_name || '” is on' ELSE '✅ Your deal “' || v_name || '” is published' END
            || taki_internal.deal_seen_text(NEW, 'en'),
          'deal',
          jsonb_build_object('audience', 'seller', 'dealId', NEW.id, 'actionUrl', v_path, 'action_url', v_path));
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.taki_guard_publish_needs_declaration()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_sell jsonb; v_msg text; v_en text;
BEGIN
  IF NEW.status <> 'active' THEN RETURN NEW; END IF;
  -- لا نُزعج عرضاً نشطاً يُحدَّث لسببٍ آخر وهو مقرٌّ أصلاً.
  IF TG_OP = 'UPDATE' AND OLD.status = 'active' THEN RETURN NEW; END IF;

  v_sell := public.store_can_sell(NEW.store_id);
  IF COALESCE((v_sell->>'ok')::boolean, false) THEN RETURN NEW; END IF;

  NEW.status := 'paused';

  v_msg := CASE v_sell->>'reason'
    WHEN 'no_method' THEN
      '📝 عرضك «' || COALESCE(NEW.item_name,'') || '» حُفظ مسوّدة. أقررتَ ألّا تقبل الدفع عند الاستلام ولا الدفع الإلكتروني — فلا وسيلة لتحصيل ثمنه. عدّل إقرار طريقة الحساب في لوحة التاجر ثم انشره.'
    ELSE
      '📝 عرضك «' || COALESCE(NEW.item_name,'') || '» حُفظ مسوّدة ولم يُنشر: لم تُقرّ بعد بطريقة حساب متجرك. أكمل خطوة «أقرّ طريقة حسابك» في لوحة التاجر ثم انشره بضغطة.'
  END;
  v_en := '📝 Your deal “' || COALESCE(NEW.item_name,'') || '” was saved as a draft' || CASE v_sell->>'reason'
    WHEN 'no_method' THEN
      '. You declared that you accept neither payment at pickup nor online payment, so there is no way to collect its price. Change how you get paid in your seller dashboard, then publish it.'
    ELSE
      ' and not published: you have not declared how your store gets paid. Complete “Declare how you get paid” in your seller dashboard, then publish it with one tap.'
  END;

  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  VALUES (NEW.store_id, '📝 عرضك محفوظ مسوّدة', '📝 Your deal is saved as a draft',
          v_msg, v_en, 'system',
          jsonb_build_object('audience','seller','dealId', NEW.id,
                             'actionUrl','/seller','action_url','/seller'));
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.taki_deliver_warnings()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT * FROM pending_warnings WHERE sent_at IS NULL AND deliver_at <= now() ORDER BY deliver_at LIMIT 50
  LOOP
    INSERT INTO notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    VALUES (r.user_id, '⚠️ تنبيه من إدارة تاكي', '⚠️ Warning from TAKI', r.message, COALESCE(r.message_en, r.message), 'system',
            jsonb_build_object('audience', 'user', 'admin_warning', TRUE));
    UPDATE pending_warnings SET sent_at = now() WHERE id = r.id;
  END LOOP;
END $function$;

CREATE OR REPLACE FUNCTION public.taki_moderation_escalate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cnt int; v_susp boolean; v_role text; v_name text;
  v_delay int; v_wid uuid; v_msg text; v_en text;
BEGIN
  BEGIN
    IF NEW.offender_id IS NULL THEN RETURN NEW; END IF;
    SELECT count(*) INTO v_cnt FROM moderation_flags WHERE offender_id = NEW.offender_id;
    SELECT is_suspended, user_type, coalesce(shop, name) INTO v_susp, v_role, v_name
      FROM users WHERE id = NEW.offender_id;

    IF v_cnt = 2 THEN
      -- إنذار آلي (مرة واحدة عند المخالفة الثانية) — السجل فوري، والإشعار
      -- يحترم moderation_settings.warn_delay_minutes (إيحاء المراجعة البشرية)
      v_msg := 'رصدت إدارة تاكي محتوى مخالفاً متكرراً من حسابك (ألفاظ أو محتوى محظور). هذا إنذار رسمي — تكرار المخالفة مرة أخرى يؤدي إلى تعليق حسابك.';
      v_en := 'TAKI detected repeated prohibited content from your account (language or banned content). This is an official warning — one more violation will suspend your account.';
      INSERT INTO user_warnings (user_id, user_role, reason, context_message, admin_id)
      VALUES (NEW.offender_id, v_role, '⚠️ إنذار آلي: مخالفة محتوى متكررة (المخالفة الثانية)', left(coalesce(NEW.content,''), 300), NULL)
      RETURNING id INTO v_wid;
      v_delay := COALESCE((SELECT (value->>'warn_delay_minutes')::int FROM platform_settings WHERE key='moderation_settings'), 0);
      IF v_delay <= 0 THEN
        INSERT INTO notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
        VALUES (NEW.offender_id, '⚠️ تنبيه من إدارة تاكي', '⚠️ Warning from TAKI', v_msg, v_en, 'system',
                jsonb_build_object('audience','user','admin_warning', TRUE));
      ELSE
        INSERT INTO pending_warnings (warning_id, user_id, message, message_en, deliver_at)
        VALUES (v_wid, NEW.offender_id, v_msg, v_en, now() + make_interval(mins => v_delay));
      END IF;
      -- «تحت المجهر» — إبلاغ الأدمن
      INSERT INTO notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
      SELECT u.id, '🔎 حساب تحت المجهر', '🔎 Account under watch',
             'المستخدم «' || coalesce(v_name,'?') || '» سجّل مخالفتي محتوى — أُرسل له إنذار آلي. المخالفة الثالثة تعلق حسابه تلقائياً.',
             'Two content violations — auto-warning sent.', 'system',
             jsonb_build_object('audience','admin')
      FROM users u WHERE u.deleted_at IS NULL AND u.user_type = 'admin';

    ELSIF v_cnt >= 3 AND NOT COALESCE(v_susp, false) THEN
      UPDATE users SET is_suspended = true WHERE id = NEW.offender_id;
      INSERT INTO notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
      VALUES (NEW.offender_id, '⛔ تم تعليق حسابك', '⛔ Account suspended',
              'عُلّق حسابك لتكرار مخالفات المحتوى بعد إنذار رسمي. للاعتراض راسلنا من صفحة «اتصل بنا».',
              'Your account was suspended for repeated content violations after an official warning. To appeal, write to us from the “Contact us” page.', 'system',
              jsonb_build_object('audience','user'));
      INSERT INTO notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
      SELECT u.id, '⛔ تعليق تلقائي لحساب', '⛔ Auto-suspension',
             'عُلّق حساب «' || coalesce(v_name,'?') || '» تلقائياً بعد ٣ مخالفات محتوى. راجعه من «حسابات أوقفتها الإدارة» في «البلاغات والشكاوى».',
             'Account auto-suspended after 3 violations.', 'system',
             jsonb_build_object('audience','admin')
      FROM users u WHERE u.deleted_at IS NULL AND u.user_type = 'admin';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL; -- التصعيد لا يكسر تسجيل المخالفة أبداً
  END;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.taki_cancel_abuse_scan()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s jsonb; v_cats text[]; v_window int; v_thresh int;
  v_cb boolean; v_ct boolean; v_gap int; v_before int; v_action text; v_ban_days int;
  r record; v_warn_count int; v_last timestamptz; v_wid uuid; v_msg text; v_en text; v_delay int;
BEGIN
  SELECT value INTO s FROM platform_settings WHERE key = 'cancel_abuse_settings';
  IF s IS NULL OR COALESCE((s->>'enabled')::boolean, false) IS NOT TRUE THEN RETURN; END IF;
  v_cats     := COALESCE(ARRAY(SELECT jsonb_array_elements_text(s->'categories')), '{}');
  v_window   := GREATEST(COALESCE((s->>'window_days')::int, 30), 1);
  v_thresh   := GREATEST(COALESCE((s->>'cancel_threshold')::int, 3), 1);
  v_cb       := COALESCE((s->>'count_buyer_cancel')::boolean, true);
  v_ct       := COALESCE((s->>'count_timeout')::boolean, true);
  v_gap      := GREATEST(COALESCE((s->>'warn_gap_hours')::int, 72), 1);
  v_before   := GREATEST(COALESCE((s->>'warnings_before_action')::int, 3), 1);
  v_action   := COALESCE(s->>'action', 'booking_ban');
  v_ban_days := GREATEST(COALESCE((s->>'ban_days')::int, 7), 1);
  v_delay    := COALESCE((SELECT (value->>'warn_delay_minutes')::int FROM platform_settings WHERE key = 'moderation_settings'), 0);

  FOR r IN
    SELECT b.user_id, u.name, count(*) AS n
    FROM bookings b
    JOIN deals d ON d.id = b.deal_id
    JOIN users u ON u.id = b.user_id
    WHERE b.status = 'cancelled'
      AND ((v_cb AND b.cancelled_by = 'buyer') OR (v_ct AND b.cancelled_by = 'timeout'))
      AND b.created_at >= now() - make_interval(days => v_window)
      AND (cardinality(v_cats) = 0 OR d.category = ANY(v_cats))
      AND u.user_type <> 'admin'
      AND COALESCE(u.is_suspended, false) = false
      AND (u.booking_banned_until IS NULL OR u.booking_banned_until < now())
      -- 🔴 v14.32 — العقوبة كانت تُجدّد نفسها إلى ما لا نهاية.
      -- السبب: فحص المهلة وعدّاد الإنذارات يبحثان عن صفوفٍ نصّها يبدأ بـ
      -- «⚠️ إلغاءات متكررة»، بينما صفّ **العقوبة** نصّه يبدأ بـ«⏸️ تم تعليق
      -- الحجز» أو «⛔ تم إيقاف حسابك». فالماسح لا يرى عقوبته السابقة إطلاقاً.
      -- والنتيجة: مشترٍ عوقب ٧ أيام على ثلاثة إلغاءات، يُعاقَب ٧ أيام أخرى
      -- فور انقضائها على **نفس** الإلغاءات، ويتكرّر حتى تخرج من نافذة الثلاثين
      -- يوماً — أي حظرٌ شبه دائم على مخالفةٍ واحدة.
      -- العلاج: لا يُحسب إلا ما وقع **بعد** آخر إجراء. فالعقوبة مرّة لكل مجموعة.
      AND b.created_at > COALESCE((
            SELECT max(w.created_at) FROM user_warnings w
             WHERE w.user_id = b.user_id
               AND (w.reason LIKE '⏸️ تم تعليق الحجز%'
                 OR w.reason LIKE '⛔ تم إيقاف حسابك بسبب تكرار%')
          ), '-infinity'::timestamptz)
    GROUP BY b.user_id, u.name
    HAVING count(*) >= v_thresh
  LOOP
    -- المهلة بين إنذار وإنذار — يحددها المالك
    -- المهلة تُقاس من آخر **أي** إجراء (إنذاراً كان أو عقوبة) لا من آخر إنذار
    -- وحده — وإلا أنذر الماسحُ من عاقبه قبل ساعة.
    SELECT max(created_at) INTO v_last FROM user_warnings
     WHERE user_id = r.user_id
       AND (reason LIKE '⚠️ إلغاءات متكررة%'
         OR reason LIKE '⏸️ تم تعليق الحجز%'
         OR reason LIKE '⛔ تم إيقاف حسابك بسبب تكرار%');
    IF v_last IS NOT NULL AND v_last > now() - make_interval(hours => v_gap) THEN CONTINUE; END IF;

    SELECT count(*) INTO v_warn_count FROM user_warnings
     WHERE user_id = r.user_id AND reason LIKE '⚠️ إلغاءات متكررة%';

    IF v_warn_count < v_before THEN
      v_msg := format('⚠️ إلغاءات متكررة: بلغ عدد حجوزاتك الملغاة أو غير المستلمة %s خلال الفترة الأخيرة (%s). تكرار ذلك يؤدي إلى تعليق الحجز أو إيقاف الحساب. (الإنذار %s من %s)',
                      r.n, public.taki_ar_days(v_window), v_warn_count + 1, v_before);
      v_en  := format('⚠️ Repeated cancellations: your cancelled or uncollected bookings reached %s in the recent period (%s). If it continues, booking will be suspended or your account stopped. (Warning %s of %s)',
                      r.n, taki_internal.en_days(v_window), v_warn_count + 1, v_before);
      INSERT INTO user_warnings (user_id, user_role, reason, admin_id)
      VALUES (r.user_id, 'buyer', v_msg, NULL) RETURNING id INTO v_wid;
      IF v_delay <= 0 THEN
        INSERT INTO notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
        VALUES (r.user_id, '⚠️ تنبيه من إدارة تاكي', '⚠️ Warning from TAKI', v_msg, v_en, 'system',
                jsonb_build_object('audience', 'user', 'admin_warning', TRUE));
      ELSE
        INSERT INTO pending_warnings (warning_id, user_id, message, message_en, deliver_at)
        VALUES (v_wid, r.user_id, v_msg, v_en, now() + make_interval(mins => v_delay));
      END IF;
    ELSE
      IF v_action = 'suspend' THEN
        UPDATE users SET is_suspended = true WHERE id = r.user_id;
        v_msg := '⛔ تم إيقاف حسابك بسبب تكرار إلغاء الحجوزات بعد عدة إنذارات. للاعتراض راسلنا من صفحة «اتصل بنا».';
        v_en  := '⛔ Your account was suspended for repeated booking cancellations after several warnings. To appeal, write to us from the “Contact us” page.';
      ELSE
        UPDATE users SET booking_banned_until = now() + make_interval(days => v_ban_days),
                         booking_ban_reason = 'إلغاءات متكررة (آلي)'
         WHERE id = r.user_id;
        v_msg := format('⏸️ تم تعليق الحجز على حسابك (المدّة: %s) بسبب تكرار الإلغاء أو عدم الاستلام بعد عدة إنذارات.', public.taki_ar_days(v_ban_days));
        v_en  := format('⏸️ Booking is suspended on your account for %s because of repeated cancellations or no-shows after several warnings.', taki_internal.en_days(v_ban_days));
      END IF;
      INSERT INTO user_warnings (user_id, user_role, reason, admin_id)
      VALUES (r.user_id, 'buyer', v_msg, NULL);
      INSERT INTO notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
      VALUES (r.user_id, '⛔ إجراء من إدارة تاكي', '⛔ TAKI enforcement', v_msg, v_en, 'system',
              jsonb_build_object('audience', 'user', 'admin_warning', TRUE));
      INSERT INTO notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
      SELECT id, '🚫 عقوبة إلغاءات متكررة', '🚫 Cancel-abuse action',
             format('طُبقت عقوبة تلقائية على «%s»: %s', COALESCE(r.name, r.user_id), v_msg),
             'Automatic cancel-abuse action applied', 'system',
             jsonb_build_object('audience', 'admin')
      FROM users WHERE user_type = 'admin';
    END IF;
  END LOOP;
END $function$;

CREATE OR REPLACE FUNCTION public.taki_expire_verifications()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  n int := 0;
  r record;
  v_msg text;
  v_en text;
  v_left int;
  v_stage smallint;
BEGIN
  -- ① التنبيه: عتبتان، بالمدى لا بالمساواة، ومرّةً واحدةً لكلّ عتبة.
  --    🪤 `ORDER BY doc_expiry` ليس تجميلاً: لو حُدّ العددُ يوماً ما فالأقربُ
  --       انتهاءً أولى بالتنبيه.
  FOR r IN
    SELECT id, store_id, (doc_expiry - current_date)::int AS days_left, warn_stage
      FROM public.store_verifications
     WHERE status = 'approved'
       AND doc_expiry IS NOT NULL
       AND doc_expiry >= current_date          -- المنتهي يُعالَج في ②
       AND (doc_expiry - current_date) <= 30
       AND warn_stage < 2
     ORDER BY doc_expiry
  LOOP
    -- العتبةُ المستحقّة: ٧ تعلو ٣٠، ولا يُنبَّه بعتبةٍ سبق تجاوزُها.
    v_stage := CASE WHEN r.days_left <= 7 THEN 2 ELSE 1 END;
    CONTINUE WHEN v_stage <= r.warn_stage;

    v_left := GREATEST(r.days_left, 0);
    -- «خلال يومان» و«خلال 0 يوماً» كانا يصلان التاجر: الموعدُ يُصاغ كاملاً (اليوم · غداً · بعد يومين)
    v_msg := '⚠️ ينتهي توثيق متجرك ' || taki_internal.when_text(v_left, 'ar')
          || '. جدّده من بطاقة التوثيق في لوحة التاجر — عروضك الحالية تبقى تعمل، لكن لن تستطيع نشر عرضٍ جديد بعد الانتهاء.';
    v_en  := '⚠️ Your store verification expires ' || taki_internal.when_text(v_left, 'en')
          || '. Renew it from the verification card in your seller dashboard — your current deals keep running, but you will not be able to publish a new one after it expires.';

    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    VALUES (r.store_id, '⚠️ توثيقك يقترب من الانتهاء', '⚠️ Verification expiring',
            v_msg, v_en, 'system',
            jsonb_build_object('audience', 'seller', 'actionUrl', '/seller',
                               'action_url', '/seller', 'days_left', v_left));

    UPDATE public.store_verifications SET warn_stage = v_stage WHERE id = r.id;
  END LOOP;

  -- ② الانتهاء — كما كان: يمنع النشر الجديد ولا يُسقط عرضاً حيّاً.
  FOR r IN SELECT id, store_id FROM public.store_verifications
            WHERE status = 'approved' AND doc_expiry IS NOT NULL AND doc_expiry < current_date LOOP
    UPDATE public.store_verifications SET status = 'expired', decided_at = now() WHERE id = r.id;
    v_msg := '⚠️ انتهت صلاحية توثيق متجرك. عروضك الحالية تعمل، ولا يمكنك نشر عرضٍ جديد حتى تجدّد.';
    v_en  := '⚠️ Your store verification has expired. Your current deals keep running, but you cannot publish a new one until you renew it.';
    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    VALUES (r.store_id, '⚠️ انتهى توثيق متجرك', '⚠️ Verification expired',
            v_msg, v_en, 'system',
            jsonb_build_object('audience', 'seller', 'actionUrl', '/seller', 'action_url', '/seller'));
    n := n + 1;
  END LOOP;

  RETURN n;
END
$function$;

CREATE OR REPLACE FUNCTION public.taki_verification_sla_alert()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_h int; v_old int; n int := 0; v_msg text; v_en text;
BEGIN
  IF public.taki_verification_mode() = 'off' THEN RETURN 0; END IF;
  v_h := (public.taki_verification_policy()->>'sla_hours')::int;
  SELECT ROUND(EXTRACT(EPOCH FROM (now() - MIN(submitted_at)))/3600)::int INTO v_old
    FROM public.store_verifications WHERE status = 'submitted';
  IF v_old IS NULL OR v_old < v_h THEN RETURN 0; END IF;
  IF EXISTS (SELECT 1 FROM public.notifications
              WHERE type='system' AND meta_data->>'kind' = 'ver_sla'
                AND created_at > now() - interval '12 hours') THEN RETURN 0; END IF;
  v_msg := '⏰ طلب توثيقٍ تجاوز المهلة المعلنة (عمر أقدم طلب بالساعات: ' || v_old || '). افتح «توثيق التجّار».';
  v_en  := '⏰ A verification request is past the announced review time (age of the oldest request in hours: ' || v_old || '). Open merchant verification.';
  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  SELECT u.id, '⏰ تجاوزُ مهلة التوثيق', '⏰ Verification SLA breached', v_msg, v_en, 'system',
         jsonb_build_object('audience','admin','kind','ver_sla',
                            'actionUrl','/admin?tab=verification','action_url','/admin?tab=verification')
    FROM public.users u
   WHERE u.user_type='admin' AND u.deleted_at IS NULL
     AND (COALESCE(u.is_super_admin,false) OR 'tab_verification' = ANY(COALESCE(u.admin_permissions,'{}'::text[])));
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END
$function$;

CREATE OR REPLACE FUNCTION public.taki_merchant_setup_reminders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  r          record;
  v_gaps     jsonb;
  v_refund   boolean;
  v_paydecl  boolean;
  v_done     int;
  v_ar       text;
  v_en       text;
  v_sent     integer := 0;
BEGIN
  FOR r IN
    SELECT u.id
    FROM public.users u
    WHERE u.deleted_at IS NULL
      AND COALESCE(u.is_suspended, false) = false
      AND (u.user_type IN ('seller','admin') OR NULLIF(btrim(COALESCE(u.shop,'')), '') IS NOT NULL)
  LOOP
    v_gaps    := public.merchant_setup_gaps(r.id);
    v_refund  := COALESCE((v_gaps->>'refund_policy_missing')::boolean, false);
    v_paydecl := COALESCE((v_gaps->>'payment_undeclared')::boolean, false);
    -- شرط الإطلاق: النقصان المكلفان وحدهما (بلا تغيير عن v14.45).
    CONTINUE WHEN NOT (v_refund OR v_paydecl);

    -- فترة التهدئة: أسبوع كامل بين تذكيرين لنفس المتجر
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM public.notifications n
      WHERE n.user_id = r.id
        AND n.meta_data->>'kind' = 'setup_gap'
        AND n.created_at > now() - interval '7 days'
    );

    -- عدّادٌ يطابق الشريط على الشاشة حرفاً بحرف (الخطوات الخمس نفسها).
    v_done :=   COALESCE((v_gaps->>'pay_declared')::boolean, false)::int
              + COALESCE((v_gaps->>'profile_set')::boolean,  false)::int
              + COALESCE((v_gaps->>'refund_set')::boolean,   false)::int
              + COALESCE((v_gaps->>'vat_answered')::boolean, false)::int
              + COALESCE((v_gaps->>'has_live_deal')::boolean,false)::int;

    v_ar := 'أنجزتَ ' || v_done || ' من 5 خطوات:' || E'\n';
    v_en := 'You have completed ' || v_done || ' of 5 steps:' || E'\n';

    IF NOT COALESCE((v_gaps->>'pay_declared')::boolean, false) THEN
      v_ar := v_ar || '• لم تُقرّ طريقة الحساب — وعروضك تبقى مسوّدات لا يراها أحد حتى تُقرّها.' || E'\n';
      v_en := v_en || '• You have not declared how you get paid — your deals stay drafts until you do.' || E'\n';
    END IF;
    IF NOT COALESCE((v_gaps->>'profile_set')::boolean, false) THEN
      v_ar := v_ar || '• بطاقة متجرك ناقصة (الشعار أو النبذة) — وهي أوّل ما يراه المشتري. تُكمَل من صفحة «صفحتي» ← «تعديل البروفايل».' || E'\n';
      v_en := v_en || '• Your store card is incomplete (logo or blurb) — it is the first thing buyers see. Finish it in “My Store” → “Edit Profile”.' || E'\n';
    END IF;
    IF NOT COALESCE((v_gaps->>'refund_set')::boolean, false) THEN
      v_ar := v_ar || '• لم تكتب سياسة الاسترداد — وصفحة كل عرضٍ لك تقول للمشتري: «لم يُعلن هذا المتجر سياسة استرداد».' || E'\n';
      v_en := v_en || '• No refund policy — every deal page of yours tells buyers: “this store has not published a refund policy”.' || E'\n';
    END IF;
    IF NOT COALESCE((v_gaps->>'vat_answered')::boolean, false) THEN
      v_ar := v_ar || '• لم تحدّد وضعك الضريبي — وهو ما يحدّد شكل فاتورة كل طلب. وإجابة «غير مسجّل» كافية.' || E'\n';
      v_en := v_en || '• VAT status not stated — it decides the shape of every order invoice. “Not registered” is a complete answer.' || E'\n';
    END IF;
    IF NOT COALESCE((v_gaps->>'has_live_deal')::boolean, false) THEN
      v_ar := v_ar || '• لا عرض حيّ لديك — فمتجرك لا يظهر في الرئيسية ولا في «حولي».' || E'\n';
      v_en := v_en || '• No live deal — your store appears neither on the home feed nor in “Nearby”.' || E'\n';
    END IF;

    v_ar := v_ar || E'\nافتح لوحة التاجر وستجد المسار كاملاً في أعلى الصفحة، وزرّاً لكل خطوة.';
    v_en := v_en || E'\nOpen your seller dashboard — the full path is at the top of the page, with a button per step.';

    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    VALUES (r.id,
            '🧭 جهّز متجرك للبيع', 'Get your store ready to sell',
            v_ar, v_en, 'system',
            jsonb_build_object('audience', 'seller', 'kind', 'setup_gap',
                               -- وجهةٌ حقيقية: البوتان يبثّان الإشعار حرفياً،
                               -- وبلا هذا الحقل يصل التاجرَ إرشادٌ بلا زرّ.
                               'actionUrl', '/seller',
                               'steps_done', v_done,
                               'refund_policy_missing', v_refund,
                               'payment_undeclared', v_paydecl));
    v_sent := v_sent + 1;
  END LOOP;
  RETURN v_sent;
END $function$;

CREATE OR REPLACE FUNCTION public.taki_complaint_mail()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_box     text;
    v_to      text;
    v_key     text;
    v_from    text;
    v_subj    text;
    v_html    text;
    v_who     text;
    v_label   text;
    v_req     bigint;
    v_err     text;
BEGIN
    -- ① الصندوق بحسب النوع. 🪤 قائمةُ سماحٍ صريحة لا `CASE ELSE complain`:
    --    نوعٌ جديد يُضاف للتطبيق ولا يُضاف هنا يجب أن **يَظهر** لا أن يُفرَز
    --    بالتخمين إلى صندوق الشكاوى.
    v_box := CASE NEW.category
        WHEN 'app_issue'   THEN 'complain'
        WHEN 'store_issue' THEN 'complain'
        WHEN 'payment'     THEN 'complain'
        WHEN 'suggestion'  THEN 'info'
        WHEN 'other'       THEN 'info'
        ELSE NULL
    END;
    v_label := CASE NEW.category
        WHEN 'app_issue'   THEN 'مشكلة في التطبيق'
        WHEN 'store_issue' THEN 'مشكلة مع متجر'
        WHEN 'payment'     THEN 'دفع / سعر'
        WHEN 'suggestion'  THEN 'اقتراح / تحسين'
        WHEN 'other'       THEN 'أخرى'
        ELSE COALESCE(NEW.category, '—')
    END;

    IF v_box IS NULL THEN
        INSERT INTO public.complaint_mail (complaint_id, category, mailbox, error)
        VALUES (NEW.id, COALESCE(NEW.category,'?'), '—',
                'نوعٌ غيرُ معروفٍ للموجّه — أضِفه إلى taki_complaint_mail')
        ON CONFLICT (complaint_id) DO NOTHING;
        RETURN NEW;
    END IF;

    SELECT NULLIF(btrim(value ->> v_box), '') INTO v_to
      FROM public.platform_settings WHERE key = 'contact_emails';

    SELECT decrypted_secret INTO v_key
      FROM vault.decrypted_secrets WHERE name = 'app_secret:resend_api_key';

    IF v_to IS NULL THEN
        v_err := format('صندوق «%s» غير مضبوط في contact_emails', v_box);
    ELSIF v_key IS NULL OR length(v_key) < 20 THEN
        v_err := 'مفتاح Resend غير موجودٍ في الخزنة';
    END IF;

    IF v_err IS NOT NULL THEN
        INSERT INTO public.complaint_mail (complaint_id, category, mailbox, to_email, error)
        VALUES (NEW.id, NEW.category, v_box, v_to, v_err)
        ON CONFLICT (complaint_id) DO NOTHING;
        RETURN NEW;
    END IF;

    SELECT COALESCE(NULLIF(u.name,''), NULLIF(u.email,''), 'مستخدم')
      INTO v_who FROM public.users u WHERE u.id = NEW.user_id;

    -- عنوانُ الرسالة سطرٌ واحد: لا سطرَ جديداً ولا محرفَ تحكّمٍ يكتبه المُرسِل
    v_subj := left(regexp_replace(format('[%s] %s', v_label,
                     COALESCE(NULLIF(btrim(NEW.subject), ''), left(COALESCE(NEW.message,''), 60))),
                     '[[:cntrl:]]+', ' ', 'g'), 200);
    v_from := 'TAKI <no-reply@takisa.net>';

    v_html :=
        '<div dir="rtl" style="font-family:system-ui,-apple-system,Segoe UI,Tahoma,sans-serif;line-height:1.9">'
     || '<h2 style="margin:0 0 10px">📣 ' || taki_internal.html_text(v_label) || '</h2>'
     || '<p style="margin:0 0 4px"><b>من:</b> ' || taki_internal.html_text(COALESCE(v_who,'مستخدم'))
     || ' · <b>الدور:</b> ' || CASE lower(btrim(COALESCE(NEW.user_role, ''))) WHEN 'seller' THEN 'تاجر' WHEN 'buyer' THEN 'مشترٍ' WHEN 'admin' THEN 'من الإدارة' WHEN '' THEN '—'
          ELSE taki_internal.html_text(NEW.user_role) END || '</p>'
     || '<p style="margin:0 0 4px"><b>العنوان:</b> '
     || taki_internal.html_text(COALESCE(NULLIF(btrim(NEW.subject),''), '—')) || '</p>'
     || '<hr style="border:none;border-top:1px solid #ddd;margin:12px 0">'
     || '<p style="white-space:pre-wrap;margin:0">'
     || taki_internal.html_text(COALESCE(NEW.message,''))
     || '</p>'
     || CASE WHEN COALESCE(array_length(NEW.attachments, 1), 0) > 0
             THEN '<p style="margin:12px 0 0"><b>مرفقات:</b> '
                  || array_length(NEW.attachments, 1)
                  || ' — تُفتح من لوحة الإدارة</p>'
             ELSE '' END
     || '<p style="margin:16px 0 0"><a href="https://www.takisa.net/admin?tab=reports">فتح الشكوى في لوحة الإدارة</a></p>'
     || '</div>';

    BEGIN
        SELECT net.http_post(
            url     := 'https://api.resend.com/emails',
            headers := jsonb_build_object(
                           'Authorization', 'Bearer ' || v_key,
                           'Content-Type',  'application/json'),
            body    := jsonb_build_object(
                           'from',     v_from,
                           'to',       jsonb_build_array(v_to),
                           'subject',  v_subj,
                           'html',     v_html),
            timeout_milliseconds := 8000
        ) INTO v_req;
    EXCEPTION WHEN others THEN
        v_err := left(SQLERRM, 300);
    END;

    INSERT INTO public.complaint_mail (complaint_id, category, mailbox, to_email, request_id, error)
    VALUES (NEW.id, NEW.category, v_box, v_to, v_req, v_err)
    ON CONFLICT (complaint_id) DO NOTHING;

    RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.bot_delivery_track_status(p_telegram_id bigint, p_barcode text, p_status text, p_whatsapp_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_uid text; v_b public.bookings%ROWTYPE; v_msg text; v_en text;
BEGIN
  IF NOT public._bot_gate_ok() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_authorized');
  END IF;
  IF p_status NOT IN ('on_the_way','arrived','delivered','cancelled') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bad_status');
  END IF;
  SELECT id INTO v_uid FROM public.users
   WHERE id = public._bot_uid(p_telegram_id, p_whatsapp_id) AND deleted_at IS NULL LIMIT 1;
  IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_linked'); END IF;

  SELECT * INTO v_b FROM public.bookings WHERE barcode = upper(btrim(p_barcode));
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  -- التاجر وحده يحرّك حالة التوصيل: هو من يوصّل.
  IF v_b.store_id IS DISTINCT FROM v_uid THEN RETURN jsonb_build_object('ok', false, 'error', 'forbidden'); END IF;
  IF COALESCE(v_b.fulfillment,'pickup') <> 'delivery' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_delivery');
  END IF;
  IF p_status IN ('on_the_way','arrived') AND v_b.status = 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_acknowledged');
  END IF;

  INSERT INTO public.delivery_tracks (barcode, store_id, user_id, status, updated_at)
  VALUES (upper(btrim(p_barcode)), v_b.store_id, v_b.user_id, p_status, now())
  ON CONFLICT (barcode) DO UPDATE
    SET status = EXCLUDED.status, updated_at = now();

  -- المشتري يُشعَر بما يعنيه فعلاً. «ألغي البثّ» ليس خبراً سيئاً فلا نُقلقه به.
  v_msg := CASE p_status
    WHEN 'arrived'   THEN '📍 وصل المندوب إلى عنوانك — طلبك عند الباب.'
    WHEN 'delivered' THEN '✅ سُلّم طلبك. إن لم تستلمه فراسل التاجر فوراً.'
    ELSE NULL END;
  v_en := CASE p_status
    WHEN 'arrived'   THEN '📍 The courier has reached your address — your order is at the door.'
    WHEN 'delivered' THEN '✅ Your order was delivered. If you did not receive it, message the seller right away.'
    ELSE NULL END;
  IF v_msg IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    VALUES (v_b.user_id,
            CASE p_status WHEN 'arrived' THEN '📍 وصل المندوب' ELSE '✅ سُلّم طلبك' END,
            CASE p_status WHEN 'arrived' THEN '📍 Courier arrived' ELSE '✅ Delivered' END,
            v_msg, v_en, 'booking',
            jsonb_build_object('audience','buyer','barcode', v_b.barcode,
                               'actionUrl','/bookings?barcode='||v_b.barcode,
                               'action_url','/bookings?barcode='||v_b.barcode));
  END IF;

  RETURN jsonb_build_object('ok', true, 'status', p_status, 'barcode', v_b.barcode);
END $function$;

CREATE OR REPLACE FUNCTION public.set_rating_reply(p_rating_id text, p_reply text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_uid text := (auth.uid())::text;
    v_store_id text;
    v_rater_id text;
    v_deal text;
    v_item text;
    v_first boolean;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'auth required';
    END IF;
    -- Only the seller who owns the deal (or an admin) can reply
    SELECT d.store_id, r.user_id, CASE WHEN d.status <> 'deleted' THEN d.id END, NULLIF(btrim(d.item_name), ''), r.reply IS NULL
      INTO v_store_id, v_rater_id, v_deal, v_item, v_first FROM public.ratings r
        JOIN public.deals d ON d.id = r.deal_id
        WHERE r.id = p_rating_id AND r.deleted_at IS NULL;
    IF v_store_id IS NULL THEN
        RAISE EXCEPTION 'rating not found';
    END IF;
    IF v_store_id <> v_uid AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_uid AND u.user_type='admin') THEN
        RAISE EXCEPTION 'forbidden';
    END IF;
    -- v15.80 — الحجب يقطع الردَّ العامّ لا التقييم. ولو أسكت التقييمَ لصار
    -- أداةَ تاجرٍ يدفن نقّاده، ولذلك `ratings` تبقى كما هي تماماً.
    -- 🪤 ومحوُ الردّ (نصٌّ فارغ) يبقى مسموحاً: سحبُ كلامٍ منشورٍ ليس إساءة.
    IF v_rater_id IS NOT NULL
       AND NULLIF(trim(p_reply), '') IS NOT NULL
       AND public.taki_is_blocked_pair(v_uid, v_rater_id) THEN
        RAISE EXCEPTION 'لا يمكن الرد على هذا التقييم'
          USING ERRCODE = 'P0001', HINT = 'P0032';
    END IF;
    UPDATE public.ratings
        SET reply = NULLIF(trim(p_reply), ''),
            replied_at = CASE WHEN NULLIF(trim(p_reply),'') IS NULL THEN NULL ELSE now() END,
            replied_by = CASE WHEN NULLIF(trim(p_reply),'') IS NULL THEN NULL ELSE v_uid END,
            updated_at = now()
        WHERE id = p_rating_id;

    -- كاتبُ التقييم يُبلَّغ بأوّل ردٍّ عليه: لا بتعديله، ولا بسحبه، ولا بإعادته في اليوم نفسِه.
    -- (كان المتصفّحُ يحاول كتابةَ هذا الإشعار في صندوق غيره فتردّه السياسة، فلم يصل أحداً قطّ.)
    IF v_first AND NULLIF(trim(p_reply), '') IS NOT NULL AND v_rater_id IS DISTINCT FROM v_uid
       AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_rater_id AND u.deleted_at IS NULL)
       AND NOT EXISTS (SELECT 1 FROM public.notifications n
                        WHERE n.user_id = v_rater_id AND n.meta_data->>'kind' = 'rating_reply'
                          AND n.meta_data->>'ratingId' = p_rating_id AND n.created_at > now() - interval '1 day') THEN
        INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
        VALUES (v_rater_id, '💬 ردٌّ على تقييمك', '💬 A reply to your review',
                'ردّ المتجر على تقييمك' || COALESCE(' لعرض «' || v_item || '»', '') || '.',
                'The store replied to your review' || COALESCE(' of “' || v_item || '”', '') || '.',
                'rating',
                jsonb_strip_nulls(jsonb_build_object('audience', 'buyer', 'kind', 'rating_reply', 'ratingId', p_rating_id,
                    'dealId', v_deal, 'storeId', v_store_id,
                    'actionUrl', CASE WHEN v_deal IS NOT NULL THEN '/deal/' || v_deal ELSE '/store/' || v_store_id END)));
    END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.admin_delete_rating(p_rating_id text, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_r public.ratings%ROWTYPE; v_msg text; v_en text;
BEGIN
  IF NOT public.taki_admin_perm('action_delete_deals') THEN
    RAISE EXCEPTION 'ليست لديك صلاحية حذف التقييمات';
  END IF;
  IF COALESCE(btrim(p_reason),'') = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'REASON_REQUIRED');
  END IF;
  SELECT * INTO v_r FROM public.ratings WHERE id = p_rating_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'NOT_FOUND'); END IF;
  IF v_r.deleted_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_DELETED');
  END IF;

  -- حذفٌ ناعم: المتوسط والعدد على `deals` يُعاد حسابهما بمشغّل التقييمات،
  -- والصفّ يبقى دليلاً على ما جرى.
  UPDATE public.ratings SET deleted_at = now() WHERE id = p_rating_id;

  v_msg := '🚫 حذفت إدارة تاكي تقييمك — ' || taki_internal.with_stop(p_reason);
  v_en  := '🚫 TAKI removed your review — ' || taki_internal.with_stop(p_reason);
  INSERT INTO public.user_warnings (user_id, user_role, reason, admin_id)
  VALUES (v_r.user_id, 'buyer', v_msg, auth.uid()::text);
  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  VALUES (v_r.user_id, '🚫 حذف تقييم', '🚫 Review removed', v_msg, v_en, 'system',
          jsonb_build_object('audience','user'));
  RETURN jsonb_build_object('ok', true);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_hide_deal(p_deal_id text, p_hide boolean, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_d    public.deals%ROWTYPE;
  v_why  text := btrim(COALESCE(p_reason, ''));
  v_was  text;
  v_path text;
  v_name text;
  v_ar   text;
  v_en   text;
BEGIN
  IF NOT public.taki_admin_perm('action_delete_deals') THEN
    RAISE EXCEPTION 'ليست لديك صلاحية إخفاء العروض' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_d FROM public.deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'NOT_FOUND'); END IF;
  -- المحذوفُ يبقى محذوفاً: كان الإخفاءُ يكتب عليه «متوقّف» فيعود إلى قائمة صاحبه
  IF v_d.status = 'deleted' THEN RETURN jsonb_build_object('ok', false, 'error', 'DEAL_DELETED'); END IF;
  v_name := COALESCE(NULLIF(btrim(v_d.item_name), ''), p_deal_id);

  IF p_hide THEN
    IF v_why = '' THEN RETURN jsonb_build_object('ok', false, 'error', 'REASON_REQUIRED'); END IF;
    -- الإخفاءُ يُسجَّل، فلا يعيد العرضَ إلى المشترين إلّا رفعُه من هنا (`guard_admin_hidden_deal`).
    -- وإخفاءٌ ثانٍ يبدّل السببَ ويُبقي الحالَ التي كان عليها قبل الأوّل.
    INSERT INTO taki_internal.deal_hides (deal_id, reason, was_status) VALUES (p_deal_id, v_why, v_d.status)
    ON CONFLICT (deal_id) DO UPDATE SET reason = EXCLUDED.reason, hidden_at = now();
    -- لا يُحذف شيء: الإخفاءُ يُبقي الطلباتِ والفواتيرَ المرتبطةَ سليمة.
    UPDATE public.deals SET status = 'paused' WHERE id = p_deal_id AND status = 'active';

    v_ar := '🚫 أخفت إدارة تاكي عرضك «' || v_name || '» — ' || taki_internal.with_stop(v_why) || ' عدّله واضغط «حفظ التعديل فقط»، ثم راسل الإدارة لإعادته.';
    v_en := '🚫 TAKI hid your deal “' || v_name || '” — ' || taki_internal.with_stop(v_why) || ' Edit it, tap “Save Only”, then contact TAKI to bring it back.';
    INSERT INTO public.user_warnings (user_id, user_role, reason, admin_id)
    VALUES (v_d.store_id, 'seller', v_ar, auth.uid()::text);
  ELSE
    DELETE FROM taki_internal.deal_hides WHERE deal_id = p_deal_id RETURNING was_status INTO v_was;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'NOT_HIDDEN'); END IF;
    -- يعود إلى ما كان عليه: ما أوقفه صاحبُه قبل الإخفاء يبقى متوقّفاً
    -- يعود ظاهراً إن كان ظاهراً يوم أُخفي، ومتجرُه ما زال يحقّ له النشر: صلاحيّةُ الإدارة لا تنشر لمن لا يستطيع
    IF v_was = 'active' AND v_d.status = 'paused'
       AND public.ensure_active_subscription(v_d.store_id) AND public.taki_publish_block(v_d.store_id) IS NULL THEN
      BEGIN
        PERFORM set_config('taki.quiet_publish', '1', true);
        UPDATE public.deals SET status = 'active' WHERE id = p_deal_id;
      EXCEPTION WHEN raise_exception THEN
        NULL;   -- حارسُ نشرٍ آخر رفض (سقفُ مواقع…): الإخفاءُ رُفع، ويشغّله صاحبُه حين يستوفي شرطَه
      END;
      PERFORM set_config('taki.quiet_publish', '', true);
    END IF;
    SELECT * INTO v_d FROM public.deals WHERE id = p_deal_id;
    v_ar := '✅ رفعت إدارة تاكي الإخفاء عن عرضك «' || v_name || '»' || taki_internal.deal_seen_text(v_d, 'ar');
    v_en := '✅ TAKI is no longer hiding your deal “' || v_name || '”' || taki_internal.deal_seen_text(v_d, 'en');
  END IF;
  -- يُعدّله من «عروضي»، ولا يُرسل إلى صفحةٍ لا يراها المشترون
  v_path := CASE WHEN p_hide OR taki_internal.deal_seen(v_d) = 'no' THEN '/seller?tab=products' ELSE '/deal/' || p_deal_id END;

  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  VALUES (v_d.store_id, CASE WHEN p_hide THEN '🚫 إخفاء عرض' ELSE '✅ رفع الإخفاء عن عرض' END,
          CASE WHEN p_hide THEN '🚫 Deal hidden' ELSE '✅ Deal no longer hidden' END,
          v_ar, v_en, 'system',
          jsonb_build_object('audience', 'seller', 'dealId', p_deal_id,
                             'actionUrl', v_path, 'action_url', v_path));
  RETURN jsonb_build_object('ok', true, 'hidden', p_hide,
                            'status', (SELECT status FROM public.deals WHERE id = p_deal_id));
END $function$;

DROP FUNCTION IF EXISTS public.admin_list_reports(text, text, text, text, integer, integer, integer);
CREATE OR REPLACE FUNCTION public.admin_list_reports(p_query text DEFAULT ''::text, p_reported_role text DEFAULT NULL::text, p_type text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_days integer DEFAULT 0, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, created_at timestamp with time zone, report_type text, reason text, status text, admin_note text, reporter_id text, reporter_name text, reporter_phone text, reporter_role text, reporter_filed_count bigint, reported_id text, reported_name text, reported_phone text, reported_role text, reported_under_review boolean, reported_received_count bigint, reported_distinct_reporters bigint, deal_id text, deal_name text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_role TEXT;
    v_q TEXT;
BEGIN
  PERFORM public._admin_require_ctx();
    SELECT u.user_type INTO v_role FROM public.users u WHERE u.id = auth.uid()::text;
    IF v_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Admin only';
    END IF;
    v_q := '%' || COALESCE(p_query, '') || '%';

    RETURN QUERY
    SELECT
        r.id, r.created_at, r.report_type, r.reason, r.status, r.admin_note,
        r.reporter_id,
        COALESCE(NULLIF(ru.name,''), ru.shop, '—'),
        ru.phone, r.reporter_role,
        (SELECT COUNT(*) FROM public.reports rf WHERE rf.reporter_id = r.reporter_id),
        r.reported_id,
        COALESCE(NULLIF(du.name,''), du.shop, '—'),
        du.phone, r.reported_role,
        COALESCE(du.under_review, FALSE),
        (SELECT COUNT(*) FROM public.reports rc
            WHERE rc.reported_id = r.reported_id AND rc.status <> 'dismissed'),
        (SELECT COUNT(DISTINCT rd.reporter_id) FROM public.reports rd
            WHERE rd.reported_id = r.reported_id AND rd.status <> 'dismissed'
              AND rd.created_at > NOW() - INTERVAL '14 days'),
        r.deal_id,
        (SELECT NULLIF(btrim(dl.item_name), '') FROM public.deals dl WHERE dl.id = r.deal_id)
    FROM public.reports r
    LEFT JOIN public.users ru ON ru.id = r.reporter_id
    LEFT JOIN public.users du ON du.id = r.reported_id
    WHERE (p_reported_role IS NULL OR r.reported_role = p_reported_role)
      AND (p_type   IS NULL OR r.report_type = p_type)
      AND (p_status IS NULL OR r.status = p_status)
      AND (p_days  <= 0 OR r.created_at > NOW() - (p_days || ' days')::INTERVAL)
      AND (
          p_query = '' OR
          r.reporter_id ILIKE v_q OR r.reported_id ILIKE v_q OR
          ru.name ILIKE v_q OR du.name ILIKE v_q OR
          ru.shop ILIKE v_q OR du.shop ILIKE v_q OR
          ru.phone ILIKE v_q OR du.phone ILIKE v_q OR
          r.reason ILIKE v_q
      )
    ORDER BY r.created_at DESC
    LIMIT GREATEST(p_limit, 1) OFFSET GREATEST(p_offset, 0);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_resolve_store_name(p_id text, p_approve boolean, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE r public.store_name_requests%ROWTYPE; v_msg text; v_en text;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Admin only'; END IF;
  SELECT * INTO r FROM public.store_name_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'NOT_FOUND'); END IF;
  IF r.status <> 'requested' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_DECIDED', 'status', r.status);
  END IF;

  IF p_approve THEN
    -- المشغّل على `users.shop` ينشر الاسم على كل عروض المتجر تلقائياً.
    UPDATE public.users SET shop = r.wanted_name WHERE id = r.store_id;
    v_msg := '✅ اعتُمد اسم متجرك الجديد: ' || r.wanted_name;
    v_en  := '✅ Your new store name is approved: ' || r.wanted_name;
  ELSE
    v_msg := '❌ لم يُعتمد تغيير اسم متجرك إلى «' || r.wanted_name || '»'
             || CASE WHEN COALESCE(btrim(p_note),'') <> '' THEN ' — ' || taki_internal.with_stop(p_note) ELSE '.' END;
    v_en  := '❌ Your request to rename the store to “' || r.wanted_name || '” was not approved'
             || CASE WHEN COALESCE(btrim(p_note),'') <> '' THEN ' — ' || taki_internal.with_stop(p_note) ELSE '.' END;
  END IF;

  UPDATE public.store_name_requests
     SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
         admin_note = NULLIF(btrim(COALESCE(p_note,'')), ''),
         admin_id = auth.uid()::text, decided_at = now()
   WHERE id = p_id;

  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  VALUES (r.store_id, CASE WHEN p_approve THEN '✅ اسم المتجر' ELSE '❌ اسم المتجر' END,
          CASE WHEN p_approve THEN '✅ Store name' ELSE '❌ Store name' END,
          v_msg, v_en, 'system', jsonb_build_object('audience','seller'));

  RETURN jsonb_build_object('ok', true, 'approved', p_approve);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_resolve_verification(p_id text, p_approve boolean, p_legal_name text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_reject_code text DEFAULT NULL::text, p_expiry date DEFAULT NULL::date, p_name_ack boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE r record; v_uid text := (SELECT auth.uid())::text; v_shop text;
        v_name text := btrim(COALESCE(p_legal_name,'')); v_msg text; v_en text; v_path text := '/seller';
BEGIN
  IF NOT public.taki_admin_perm('tab_verification') THEN
    RAISE EXCEPTION 'غير مصرّح' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.store_verifications WHERE id = p_id FOR UPDATE;
  IF r.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'NOT_FOUND'); END IF;
  IF r.status <> 'submitted' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_DECIDED', 'status', r.status); END IF;

  IF p_approve THEN
    IF length(v_name) < 3 THEN RETURN jsonb_build_object('ok', false, 'error', 'LEGAL_NAME_REQUIRED'); END IF;
    -- إعادةُ فحص التفرّد **تحت القفل**: الفهرس وحده يعطي المراجع انتهاكَ قيدٍ خاماً.
    IF EXISTS (SELECT 1 FROM public.store_verifications d
                WHERE d.status = 'approved' AND d.store_id <> r.store_id
                  AND d.doc_kind = r.doc_kind
                  AND lower(btrim(d.doc_number)) = lower(btrim(r.doc_number))) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'NUMBER_TAKEN'); END IF;
    SELECT shop INTO v_shop FROM public.users WHERE id = r.store_id;
    IF public.taki_norm(v_name) <> public.taki_norm(COALESCE(v_shop,'')) AND NOT COALESCE(p_name_ack,false) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'NAME_MISMATCH_UNACKED',
                                'legal_name', v_name, 'shop', v_shop); END IF;

    UPDATE public.store_verifications SET status = 'superseded', decided_at = now()
     WHERE store_id = r.store_id AND status = 'approved';
    UPDATE public.store_verifications
       SET status = 'approved', legal_name = v_name, doc_expiry = COALESCE(p_expiry, r.doc_expiry),
           assurance = CASE WHEN r.doc_kind = 'freelance' THEN 'declared' ELSE 'registry' END,
           name_ack = COALESCE(p_name_ack,false), admin_note = p_note, admin_id = v_uid,
           reject_code = NULL, decided_at = now()
     WHERE id = r.id;
    -- الفاتورة (v14.17) تقرأ `store_profiles.cr_number` — فالرقمُ المعتمد يُكتب
    -- هنا بدور الأدمن، والمشغّل يستثنيه. أي أن لا نسختين متباعدتين من هويّة.
    UPDATE public.store_profiles SET cr_number = btrim(r.doc_number) WHERE store_id = r.store_id;
    v_msg := '✅ وُثّق متجرك. الاسم المسجَّل: «' || v_name || '». ';
    v_en  := '✅ Your store is verified. Registered name: “' || v_name || '”. ';
    IF public.ensure_active_subscription(r.store_id) THEN
      v_msg := v_msg || 'يمكنك نشر عروضك الآن.';
      v_en  := v_en || 'You can publish your deals now.';
    ELSE
      v_path := '/subscription';   -- انتهت مدّتُه: التوثيقُ وحده لا يُظهر عروضَه
      v_msg := v_msg || taki_internal.next_text('choose_then', NULL, 'ar');
      v_en  := v_en || taki_internal.next_text('choose_then', NULL, 'en');
    END IF;
  ELSE
    UPDATE public.store_verifications
       SET status = 'rejected', reject_code = COALESCE(p_reject_code,'other'),
           admin_note = p_note, admin_id = v_uid, decided_at = now()
     WHERE id = r.id;
    v_msg := '❌ لم يُقبل طلب التوثيق: ' || CASE COALESCE(p_reject_code,'other')
      WHEN 'not_found'      THEN 'الرقم غير موجود في السجل الرسمي.'
      WHEN 'name_mismatch'  THEN 'الاسم في السجل لا يطابق اسم متجرك.'
      WHEN 'expired_doc'    THEN 'السجل/الوثيقة منتهية الصلاحية.'
      WHEN 'suspended_doc'  THEN 'السجل موقوف.'
      WHEN 'not_owner'      THEN 'الوثيقة ليست باسم صاحب الحساب.'
      WHEN 'duplicate_cr'   THEN 'هذا الرقم موثَّق لمتجرٍ آخر.'
      WHEN 'wrong_activity' THEN 'النشاط لا يشمل البيع الإلكتروني.'
      ELSE CASE WHEN btrim(COALESCE(p_note,'')) = '' THEN 'راسل الإدارة لمعرفة السبب.' ELSE 'راجع الملاحظة أدناه.' END END
      || COALESCE(E'\n' || NULLIF(btrim(p_note), ''), '');
    v_en := '❌ Your verification request was not accepted: ' || CASE COALESCE(p_reject_code,'other')
      WHEN 'not_found'      THEN 'the number is not in the official register.'
      WHEN 'name_mismatch'  THEN 'the registered name does not match your store name.'
      WHEN 'expired_doc'    THEN 'the registration or document has expired.'
      WHEN 'suspended_doc'  THEN 'the registration is suspended.'
      WHEN 'not_owner'      THEN 'the document is not in the account owner’s name.'
      WHEN 'duplicate_cr'   THEN 'this number is already verified for another store.'
      WHEN 'wrong_activity' THEN 'the registered activity does not cover online selling.'
      ELSE CASE WHEN btrim(COALESCE(p_note,'')) = '' THEN 'contact TAKI to find out why.' ELSE 'see the note below.' END END
      || COALESCE(E'\n' || NULLIF(btrim(p_note), ''), '');
  END IF;

  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  VALUES (r.store_id, CASE WHEN p_approve THEN '✅ متجرك موثّق' ELSE '❌ طلب التوثيق' END,
          CASE WHEN p_approve THEN '✅ Store verified' ELSE '❌ Verification request' END,
          v_msg, v_en, 'system',
          jsonb_build_object('audience','seller','actionUrl',v_path,'action_url',v_path));
  RETURN jsonb_build_object('ok', true, 'approved', p_approve);
END
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_booking_ban(p_user_id text, p_days integer, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_msg text; v_en text;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Admin only'; END IF;
  IF p_days IS NULL OR p_days <= 0 THEN
    UPDATE users SET booking_banned_until = NULL, booking_ban_reason = NULL WHERE id = p_user_id;
    INSERT INTO notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    VALUES (p_user_id, '✅ رفع تعليق الحجز', '✅ Booking ban lifted',
            'تم رفع تعليق الحجز عن حسابك — يمكنك الحجز الآن.', 'The booking suspension on your account is lifted — you can book now.', 'system',
            jsonb_build_object('audience', 'user'));
    RETURN jsonb_build_object('success', true, 'cleared', true);
  END IF;
  -- 🪤 البدايةُ يقرؤها كنسُ الإلغاء المتكرّر (`taki_cancel_abuse_scan`) ليبدأ العدَّ من آخر تعليق — لا تُغيَّر
  v_msg := '⏸️ تم تعليق الحجز على حسابك (المدّة: ' || public.taki_ar_days(p_days) || ')'
           || CASE WHEN COALESCE(TRIM(p_reason), '') <> '' THEN ' — السبب: ' || taki_internal.with_stop(p_reason) ELSE '.' END;
  v_en  := '⏸️ Booking is suspended on your account for ' || taki_internal.en_days(p_days)
           || CASE WHEN COALESCE(TRIM(p_reason), '') <> '' THEN ' — reason: ' || taki_internal.with_stop(p_reason) ELSE '.' END;
  UPDATE users SET booking_banned_until = now() + make_interval(days => p_days),
                   booking_ban_reason = COALESCE(NULLIF(TRIM(p_reason), ''), 'قرار إداري')
   WHERE id = p_user_id;
  INSERT INTO user_warnings (user_id, user_role, reason, admin_id)
  VALUES (p_user_id, (SELECT user_type FROM users WHERE id = p_user_id), v_msg, auth.uid()::text);
  INSERT INTO notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  VALUES (p_user_id, '⏸️ تعليق الحجز', '⏸️ Booking suspended', v_msg, v_en, 'system',
          jsonb_build_object('audience', 'user', 'admin_warning', TRUE));
  RETURN jsonb_build_object('success', true, 'until', now() + make_interval(days => p_days));
END $function$;

CREATE OR REPLACE FUNCTION public.admin_set_store_delivery(p_store_id text, p_blocked boolean, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_msg text; v_en text;
BEGIN
  IF NOT public.taki_admin_perm('tab_sellers') THEN RAISE EXCEPTION 'Not allowed'; END IF;
  UPDATE public.store_profiles
     SET delivery_blocked_by_admin = p_blocked,
         delivery_block_reason = CASE WHEN p_blocked THEN NULLIF(btrim(COALESCE(p_reason,'')),'') END,
         delivery_blocked_at = CASE WHEN p_blocked THEN now() END
   WHERE store_id = p_store_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'STORE_NOT_FOUND'); END IF;

  v_msg := CASE WHEN p_blocked
    THEN '🚚 أوقفت إدارة تاكي خدمة التوصيل على متجرك'
         || CASE WHEN COALESCE(btrim(p_reason),'')<>'' THEN ' — ' || taki_internal.with_stop(p_reason) ELSE '.' END
         || ' الاستلام من المتجر يبقى متاحاً.'
    ELSE '✅ أُعيدت خدمة التوصيل على متجرك.' END;
  v_en := CASE WHEN p_blocked
    THEN '🚚 TAKI paused delivery for your store'
         || CASE WHEN COALESCE(btrim(p_reason),'')<>'' THEN ' — ' || taki_internal.with_stop(p_reason) ELSE '.' END
         || ' Pickup from the store stays available.'
    ELSE '✅ Delivery is available for your store again.' END;
  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  VALUES (p_store_id, CASE WHEN p_blocked THEN '🚚 إيقاف التوصيل' ELSE '✅ إعادة التوصيل' END,
          CASE WHEN p_blocked THEN '🚚 Delivery paused' ELSE '✅ Delivery restored' END,
          v_msg, v_en, 'system', jsonb_build_object('audience','seller'));
  RETURN jsonb_build_object('ok', true, 'blocked', p_blocked);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_suspend_account(p_user_id text, p_suspend boolean, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_msg text; v_en text; v_type text; v_uuid uuid; v_sessions int := 0;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Admin only'; END IF;
  SELECT user_type INTO v_type FROM users WHERE id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'المستخدم غير موجود'; END IF;
  IF v_type = 'admin' THEN RAISE EXCEPTION 'لا يمكن إيقاف حساب إداري من هنا'; END IF;

  UPDATE users SET is_suspended = p_suspend WHERE id = p_user_id;
  BEGIN v_uuid := p_user_id::uuid; EXCEPTION WHEN others THEN v_uuid := NULL; END;

  IF p_suspend THEN
    -- (أ) منع الدخول. GoTrue يرفض إصدار أي رمز ما دام `banned_until` مستقبلاً.
    --     تاريخٌ بعيد لا «إلى الأبد»: العمود زمنيّ، وفكّ الإيقاف يُفرغه.
    IF v_uuid IS NOT NULL THEN
      UPDATE auth.users SET banned_until = now() + interval '100 years' WHERE id = v_uuid;
      -- (ب) إنهاء ما هو قائم. بلا هذا يبقى الموقوف يعمل من تبويبٍ مفتوح
      --     أسابيع: منعُ الدخول لا يلمس رمزاً صدر قبله.
      DELETE FROM auth.refresh_tokens WHERE user_id = p_user_id;
      WITH d AS (DELETE FROM auth.sessions WHERE user_id = v_uuid RETURNING 1)
      SELECT count(*) INTO v_sessions FROM d;
    END IF;

    v_msg := '⛔ تم إيقاف حسابك من إدارة تاكي' ||
             CASE WHEN COALESCE(TRIM(p_reason), '') <> '' THEN ' — السبب: ' || taki_internal.with_stop(p_reason) ELSE '.' END;
    v_en := '⛔ TAKI suspended your account' ||
            CASE WHEN COALESCE(TRIM(p_reason), '') <> '' THEN ' — reason: ' || taki_internal.with_stop(p_reason) ELSE '.' END;
    INSERT INTO user_warnings (user_id, user_role, reason, admin_id)
    VALUES (p_user_id, v_type, v_msg, auth.uid()::text);
  ELSE
    IF v_uuid IS NOT NULL THEN
      UPDATE auth.users SET banned_until = NULL WHERE id = v_uuid;
    END IF;
    v_msg := '✅ أُعيد تفعيل حسابك — أهلاً بعودتك.';
    v_en  := '✅ Your account is active again — welcome back.';
  END IF;

  INSERT INTO notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  VALUES (p_user_id, CASE WHEN p_suspend THEN '⛔ إيقاف الحساب' ELSE '✅ إعادة التفعيل' END,
          CASE WHEN p_suspend THEN '⛔ Account suspended' ELSE '✅ Account restored' END,
          v_msg, v_en, 'system', jsonb_build_object('audience', 'user'));

  RETURN jsonb_build_object('success', true, 'suspended', p_suspend,
                            'sessions_killed', v_sessions);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_sweep_unverified_deals(p_dry_run boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE n int := 0; r record; v_msg text; v_en text; v_last text;
BEGIN
  IF NOT public.taki_admin_perm('tab_verification') THEN
    RAISE EXCEPTION 'غير مصرّح' USING ERRCODE = '42501'; END IF;
  SELECT count(*) INTO n FROM public.deals d JOIN public.users u ON u.id = d.store_id
   WHERE d.status = 'active' AND u.user_type = 'seller' AND u.deleted_at IS NULL
     AND NOT public.taki_store_verified(u.id) AND NOT public.taki_store_grandfathered(u.id);
  IF p_dry_run THEN RETURN jsonb_build_object('ok', true, 'dry_run', true, 'would_pause', n); END IF;
  FOR r IN SELECT DISTINCT d.store_id FROM public.deals d JOIN public.users u ON u.id = d.store_id
            WHERE d.status = 'active' AND u.user_type = 'seller' AND u.deleted_at IS NULL
              AND NOT public.taki_store_verified(u.id) AND NOT public.taki_store_grandfathered(u.id)
  LOOP
    UPDATE public.deals SET status = 'paused' WHERE store_id = r.store_id AND status = 'active';
    SELECT CASE WHEN v.status = 'approved' THEN 'expired' ELSE v.status END INTO v_last
      FROM public.store_verifications v WHERE v.store_id = r.store_id AND v.status NOT IN ('superseded', 'withdrawn')
     ORDER BY v.submitted_at DESC, v.id DESC LIMIT 1;
    v_msg := '📝 أُوقفت عروضك مؤقتاً: ' || CASE COALESCE(v_last, '')
      WHEN 'submitted' THEN 'انتهت مهلة التوثيق وطلبك قيد المراجعة. يصلك إشعار بالنتيجة، وبعد التوثيق أعد تفعيل كل عرض من «عروضي».'
      WHEN 'expired'   THEN 'انتهت صلاحية توثيقك. جدّده من بطاقة التوثيق في لوحة التاجر، ثم أعد تفعيل كل عرض من «عروضي».'
      ELSE 'انتهت مهلة التوثيق ومتجرك غير موثّق. أرسل طلبك من بطاقة التوثيق في لوحة التاجر، وبعد التوثيق أعد تفعيل كل عرض من «عروضي».' END;
    v_en  := '📝 Your deals are paused: ' || CASE COALESCE(v_last, '')
      WHEN 'submitted' THEN 'the verification deadline has passed and your request is still under review. You will get an alert with the result; once verified, turn each deal back on from the "Deals" tab.'
      WHEN 'expired'   THEN 'your verification has expired. Renew it from the verification card in your seller dashboard, then turn each deal back on from the "Deals" tab.'
      ELSE 'the verification deadline has passed and your store is not verified. Send your request from the verification card in your seller dashboard; once verified, turn each deal back on from the "Deals" tab.' END;
    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    VALUES (r.store_id, '📝 عروضك متوقفة', '📝 Your deals are paused', v_msg, v_en, 'system',
            jsonb_build_object('audience','seller','actionUrl','/seller','action_url','/seller'));
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'dry_run', false, 'paused', n);
END
$function$;

CREATE OR REPLACE FUNCTION public.tr_deal_reports_closed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_d public.deals%ROWTYPE; v_seen text; v_path text;
BEGIN
  IF EXISTS (SELECT 1 FROM public.reports r
              WHERE r.deal_id = NEW.deal_id AND r.status NOT IN ('dismissed', 'resolved')) THEN
    RETURN NULL;
  END IF;
  UPDATE public.deals SET hidden_by_reports_at = NULL
   WHERE id = NEW.deal_id AND hidden_by_reports_at IS NOT NULL
   RETURNING * INTO v_d;
  IF NOT FOUND OR v_d.status = 'deleted' THEN RETURN NULL; END IF;
  -- وما أخفته الإدارةُ بنفسها له رسالتُه، ولا يعود بإغلاق البلاغات
  IF EXISTS (SELECT 1 FROM taki_internal.deal_hides h WHERE h.deal_id = v_d.id) THEN RETURN NULL; END IF;
  BEGIN                                                                        -- إشعارٌ لم يُكتب لا يُسقط قرارَ الإدارة
    v_seen := taki_internal.deal_seen(v_d);
    v_path := CASE WHEN v_seen = 'no' THEN '/seller?tab=products' ELSE '/deal/' || v_d.id END;
    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
    VALUES (v_d.store_id,
            CASE WHEN v_seen = 'now' THEN '✅ عاد عرضك للظهور' ELSE '✅ أُغلقت البلاغات عن عرضك' END,
            CASE WHEN v_seen = 'now' THEN '✅ Your deal is visible again' ELSE '✅ Reports about your deal are closed' END,
            'راجعت إدارة تاكي البلاغات عن عرضك «' || COALESCE(v_d.item_name, '') || '» وأغلقتها' || taki_internal.deal_seen_text(v_d, 'ar'),
            'TAKI has reviewed and closed the reports about your deal “' || COALESCE(v_d.item_name, '') || '”' || taki_internal.deal_seen_text(v_d, 'en'),
            'report',
            jsonb_build_object('audience', 'seller', 'dealId', v_d.id, 'actionUrl', v_path, 'action_url', v_path),
            now());
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'tr_deal_reports_closed: %', SQLERRM;
  END;
  RETURN NULL;
END
$function$;

CREATE OR REPLACE FUNCTION public.analyst_weekly_pulse()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    churned int; renewed int; new_this int; new_prev int;
    v_title text; v_title_en text; v_ar text; v_en text;
BEGIN
    -- فترات انتهت الأسبوع الماضي: من جدّد ومن لم يجدّد
    SELECT count(DISTINCT p.merchant_id) FILTER (WHERE NOT EXISTS (
             SELECT 1 FROM subscription_payments p2
             WHERE p2.merchant_id=p.merchant_id AND p2.status='paid' AND p2.period_start > p.period_start)),
           count(DISTINCT p.merchant_id) FILTER (WHERE EXISTS (
             SELECT 1 FROM subscription_payments p2
             WHERE p2.merchant_id=p.merchant_id AND p2.status='paid' AND p2.period_start > p.period_start))
      INTO churned, renewed
      FROM subscription_payments p
     WHERE p.status='paid' AND p.period_end >= now() - interval '7 days' AND p.period_end < now();

    SELECT count(*) INTO new_this FROM users WHERE user_type='seller' AND deleted_at IS NULL
      AND created_at >= now() - interval '7 days';
    SELECT count(*) INTO new_prev FROM users WHERE user_type='seller' AND deleted_at IS NULL
      AND created_at >= now() - interval '14 days' AND created_at < now() - interval '7 days';

    IF churned >= 2 AND churned > renewed THEN
        v_title    := '🚨 المحلل الذكي: تجّار لا يجدّدون';
        v_title_en := '🚨 Smart analyst: merchants are not renewing';
        v_ar := 'هذا الأسبوع انتهى اشتراك تجّار ولم يجدّدوا: ' || churned || '، ومن جدّدوا: ' || renewed || '. الأسباب المرجّحة لكل تاجر في تبويب «المحلل الذكي».';
        v_en := 'This week, subscriptions that ended without renewal: ' || churned || '; renewed: ' || renewed || '. Open the “المحلل الذكي” tab for the likely reason per merchant.';
    ELSIF new_this >= 3 AND new_this > new_prev * 2 THEN
        v_title    := '📈 المحلل الذكي: قفزة في انضمام التجار';
        v_title_en := '📈 Smart analyst: more merchants are joining';
        v_ar := 'انضم هذا الأسبوع من التجّار: ' || new_this || '، والأسبوع الماضي: ' || new_prev || '. المدن والتصنيفات التي تقود النمو في تبويب «المحلل الذكي».';
        v_en := 'Merchants who joined this week: ' || new_this || '; last week: ' || new_prev || '. Open the “المحلل الذكي” tab for the cities and categories behind it.';
    END IF;

    IF v_title IS NOT NULL THEN
        INSERT INTO notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
        SELECT u.id, v_title, v_title_en, v_ar, v_en, 'system',
               jsonb_build_object('from_analyst', true, 'actionUrl', '/admin?tab=analyst'), NOW()
        FROM users u WHERE u.user_type='admin' AND u.deleted_at IS NULL;
    END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.handle_new_complaint()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE a RECORD; v_from text; v_body text;   -- نصٌّ كتبه صاحبُ الشكوى: كما كتبه في الخانتين
BEGIN
  SELECT COALESCE(NULLIF(btrim(name), ''), NULLIF(email, '')) INTO v_from
  FROM public.users WHERE id = NEW.user_id;
  v_body := ': ' || left(COALESCE(NEW.message, NEW.subject, ''), 160);

  FOR a IN SELECT id FROM public.users
           WHERE user_type = 'admin' AND deleted_at IS NULL
  LOOP
    INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
    VALUES (a.id, '📮 شكوى جديدة', '📮 New complaint', COALESCE(v_from, 'مستخدم') || v_body, COALESCE(v_from, 'A user') || v_body, 'system',
            jsonb_build_object('audience','admin', 'complaintId', NEW.id,
                               'actionUrl', '/admin?tab=reports',
                               'action_url', '/admin?tab=reports'));
    -- 🔴 v16.50 (أمرُ ناصر): لا بريدَ إلى حساب الأدمن الشخصيّ. الشكوى
    --    تذهب إلى صندوقها بحسب النوع في `taki_complaint_mail`
    --    (complain@ للمشاكل · info@ للاقتراحات)، والجرسُ هنا يبقى.
  END LOOP;
  RETURN NEW;
END $function$;

-- ═══ ④ من ينادي ماذا ═══
DO $grants$
DECLARE r record; v_n integer := 0;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS obj, n.nspname
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE (n.nspname = 'taki_internal' AND p.proname IN ('with_stop', 'en_days', 'guard_admin_hidden_deal', 'deal_seen', 'deal_seen_text'))
        OR (n.nspname = 'public' AND p.proname = 'admin_hidden_deals')
  LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO postgres', r.obj);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', r.obj);
    IF r.nspname = 'public' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.obj); END IF;
    v_n := v_n + 1;
  END LOOP;
  IF v_n <> 6 THEN RAISE EXCEPTION '🔴 v17.45 (٢): عددُ الدوالّ الجديدة % والمنتظَر 6', v_n; END IF;
  -- وقائمةُ البلاغات أُنشئت من جديدٍ بعمودين زائدين: مالكُها كما كان، ولمن سجّل دخولَه وحده (وهي تسأل عن الإدارة بنفسها)
  FOR r IN SELECT p.oid::regprocedure AS obj, k.proowner::regrole AS owner
             FROM pg_proc p JOIN _v1745n k ON k.fn = p.proname
            WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'admin_list_reports'
  LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO %s', r.obj, r.owner);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', r.obj);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.obj);
  END LOOP;
  ALTER TABLE taki_internal.deal_hides OWNER TO postgres;
  ALTER TABLE taki_internal.deal_hides ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON taki_internal.deal_hides FROM PUBLIC, anon, authenticated, service_role;
END
$grants$;

-- ═══ ⑤ التحقّق — آخرُ كتلةٍ قبل التثبيت، وأيُّ خطأٍ فيها يُلغي كلَّ شيء ═══
CREATE TEMP TABLE _v1745n_done (did text) ON COMMIT DROP;
DO $verify$
DECLARE v_bad text; v_deal record; v_hint text; v_said boolean := false;
BEGIN
  -- ① كلُّ دالّةٍ هي النصُّ المقصود، ومالكُها ووضعُ أمانها ومن يناديها كما كانت
  SELECT string_agg(k.fn, ' · ') INTO v_bad
    FROM _v1745n k LEFT JOIN pg_proc p ON p.proname = k.fn AND p.pronamespace = 'public'::regnamespace
   WHERE md5(p.prosrc) IS DISTINCT FROM k.md5_new OR p.prosecdef IS DISTINCT FROM k.prosecdef
      OR p.proowner IS DISTINCT FROM k.proowner OR p.provolatile IS DISTINCT FROM k.provolatile
      OR (k.fn <> 'admin_list_reports' AND COALESCE(p.proacl::text, '(افتراضي)') <> k.acl);
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.45 (٢): دوالُّ لم تصل كما قُصدت: %', v_bad; END IF;
  -- ② لا نداءَ ولا قراءةَ لمن لا يحقّ له
  SELECT string_agg(r || ' ⇐ ' || p.oid::regprocedure::text, ' · ') INTO v_bad
    FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r
   CROSS JOIN pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE ((n.nspname = 'taki_internal' AND p.proname IN ('with_stop', 'en_days', 'guard_admin_hidden_deal', 'deal_seen', 'deal_seen_text'))
          OR (n.nspname = 'public' AND p.proname IN ('admin_hidden_deals', 'admin_list_reports')))
     AND has_function_privilege(r, p.oid, 'EXECUTE')
     AND NOT (r = 'authenticated' AND n.nspname = 'public') AND NOT (r = 'service_role' AND p.proname = 'admin_list_reports');
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.45 (٢): يستطيع النداءَ من لا يحقّ له: %', v_bad; END IF;
  IF has_table_privilege('anon', 'taki_internal.deal_hides', 'SELECT') OR has_table_privilege('authenticated', 'taki_internal.deal_hides', 'SELECT')
     OR has_table_privilege('service_role', 'taki_internal.deal_hides', 'SELECT') THEN
    RAISE EXCEPTION '🔴 v17.45 (٢): أسبابُ الإخفاء يقرؤها من لا يحقّ له';
  END IF;
  -- ③ لا خانةَ إنجليزيّةً تأخذ نصَّ العربيّة: في أيّ دالّةٍ كانت
  SELECT string_agg(p.proname, ' · ') INTO v_bad
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
     -- رسالةٌ كتبها إنسانٌ بيده (التاجر · المدير): نصٌّ واحدٌ كما كُتب
     AND p.proname NOT IN ('bot_complete_booking', 'admin_warn_user', 'admin_broadcast_notification', 'admin_notify_user')
     AND p.prosrc ~ 'title_ar'
     AND regexp_replace(p.prosrc, '--[^\n]*', '', 'g') ~ '(\m(v_msg|v_body|v_ar|v_title|body|title)\M), *\1\M';
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '🔴 v17.45 (٢): ما زالت تكتب العربيّةَ في خانة الإنجليزيّة: %', v_bad; END IF;

  -- ④ الإخفاءُ مجرَّبٌ على عرضٍ حقيقيٍّ من هذا الخادم — ثمّ يُلغى كلُّ ما فعلته التجربة
  SELECT id, store_id, status INTO v_deal FROM public.deals WHERE status <> 'deleted' ORDER BY (status = 'active') DESC, id LIMIT 1;
  IF v_deal.id IS NULL THEN
    INSERT INTO _v1745n_done VALUES ('➖ لا عرضَ على هذا الخادم يُجرَّب عليه');
  ELSE
    BEGIN
      UPDATE public.deals SET status = 'paused' WHERE id = v_deal.id;
      INSERT INTO taki_internal.deal_hides (deal_id, reason, was_status) VALUES (v_deal.id, 'تجربة', v_deal.status)
      ON CONFLICT (deal_id) DO NOTHING;
      BEGIN
        UPDATE public.deals SET status = 'active' WHERE id = v_deal.id;
      EXCEPTION WHEN raise_exception THEN
        GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
        v_said := v_hint = 'P0042';
      END;
      IF NOT v_said THEN RAISE EXCEPTION '🔴 v17.45 (٢): عرضٌ مخفيٌّ عاد بلا رفع الإخفاء (%)', COALESCE(v_hint, 'بلا رفض'); END IF;
      RAISE EXCEPTION 'تراجعٌ مقصود' USING ERRCODE = 'T1745';
    EXCEPTION WHEN SQLSTATE 'T1745' THEN NULL;
    END;
    IF (SELECT status FROM public.deals WHERE id = v_deal.id) IS DISTINCT FROM v_deal.status THEN
      RAISE EXCEPTION '🔴 v17.45 (٢): أبقت التجربةُ أثراً';
    END IF;
    INSERT INTO _v1745n_done VALUES ('✅ رُفضت إعادةُ عرضٍ مخفيّ، ولم يبقَ للتجربة أثر');
  END IF;
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'دوالُّ استُبدلت', (SELECT count(*)::text FROM _v1745n)),
  (2, 'عروضٌ أخفتها الإدارة (ولا تعود إلّا برفع الإخفاء)', (SELECT count(*)::text FROM taki_internal.deal_hides)),
  (3, 'تجربةُ الإخفاء على هذا الخادم', (SELECT did FROM _v1745n_done LIMIT 1))
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
