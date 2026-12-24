\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════
-- v17.35 — سحبُ توثيقِ متجرٍ معتمد: ما يفعله السحبُ على الخادم
-- ═══════════════════════════════════════════════════════════════════
-- أمرُ ناصر (٢١ ديسمبر ٢٠٢٦): «اعطني خانة الغاء التوثيق لاي سبب قد يطرا … وقد يكون ليس هو صاحب
-- الشان فاسحب التوثيق». الدالّةُ `admin_revoke_verification` قائمةٌ منذ v14.95 ولم يكن لها زرٌّ في
-- أيّ شاشة، فلمّا صار لها زرٌّ قُرئ ما تفعله سطراً سطراً، ونقصتها أربعة:
--
--   ① المهلةُ الانتقاليّة (`store_verification_grace`) تأذن بالنشر بلا توثيق حتى تاريخها. فمتجرٌ
--      سُحب توثيقُه ومهلتُه لم تنتهِ يُعيد نشرَ ما أُوقف بضغطة، والإشعارُ يقول له العكس.
--      ⇒ تنتهي مهلةُ ذلك المتجر وحده مع السحب.
--   ② رقمُ السجلّ يُكتب في ملفّ المتجر لحظةَ الاعتماد، ومنه يُطبع على فاتورة كلّ طلبٍ جديد
--      (`tr_af_order_invoice_draft`). فالرقمُ الذي سحبنا الاعترافَ به يبقى يُطبع باسم المتجر.
--      ⇒ يُمحى إن كان رقمَ الوثيقة المسحوبة بعينه. والفواتيرُ التي صدرت لقطاتٌ مجمّدةٌ لا تُمسّ.
--   ③ نصُّ الإشعار الإنجليزيّ كان عربيّاً، والنصّان يقولان «أُوقفت عروضك» لمن لا عرضَ له، و«حتى
--      تُعيد التوثيق» في وضعٍ لا يمنع النشر أصلاً. ⇒ كلُّ جملةٍ تُقال حين تصحّ وحدها، وبلغتيها.
--   ④ الجوابُ كان لا يقول هل يستطيع المتجرُ أن يُعيد نشرَ عروضه. ⇒ `can_publish` من بوّابة النشر
--      نفسِها (`taki_publish_block`) بعد السحب، فتقوله الشاشةُ للمدير كما هو لا كما تفترضه.
--   والسببُ صار شرطاً على الخادم كما هو في الشاشة: هو ما يقرؤه التاجر.
--
-- 🪤 تُستبدل الدالّةُ ببصمة جسمها: يُقبل الأصليُّ أو الجديد، ونصٌّ ثالثٌ يوقف الهجرةَ بلا تغيير —
--    فلا تُدهس كتابةٌ أحدثُ لا نعلم بها.
-- 🪤 وبعد الاستبدال تُجرَّب على هذا الخادم نفسِه: سحبٌ كاملٌ لمتجرٍ موثَّقٍ بهويّة مديرٍ له الصلاحيّة،
--    في معاملةٍ فرعيّةٍ تُختم بخطأٍ دائماً فلا يبقى منها أثر (لا سحبَ ولا إشعار). فإن سقطت لسببٍ
--    يخصّ هذا الخادمَ وحده رُفضت الهجرةُ كلُّها وبقيت الدالّةُ القديمة تعمل.
--    وهي تُثبت أن الدالّة تعمل هنا — لا أن حرّاس الموقع يأذنون: جلسةُ psql يعدّونها نظاماً. ذاك
--    أُثبت بنداءٍ حقيقيٍّ عبر PostgREST على نسخةٍ محلّيّة.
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

-- ② ما كانت عليه الدالّةُ قبل الاستبدال — يُقارَن به بعده
CREATE TEMP TABLE _v1735 ON COMMIT DROP AS
SELECT md5(p.prosrc) AS md5_before, p.prosecdef, p.proowner, p.provolatile,
       COALESCE(p.proacl::text, '(افتراضي)') AS acl, p.proconfig::text AS cfg,
       NULL::text AS probe
  FROM pg_proc p
 WHERE p.oid = to_regprocedure('public.admin_revoke_verification(text,text)');

DO $before$
DECLARE v_md5 text;
BEGIN
    SELECT md5_before INTO v_md5 FROM _v1735;
    IF v_md5 IS NULL THEN
        RAISE EXCEPTION '🔴 v17.35: الدالّةُ admin_revoke_verification غيرُ قائمة — لم يُغيَّر شيء';
    END IF;
    IF v_md5 NOT IN ('f5deb9fa3075fb81c15a3b0a2504780e', '5c42a4eb4bcfaa32dbeea69f1c61a401') THEN
        RAISE EXCEPTION '🔴 v17.35: نصُّ admin_revoke_verification على هذا الخادم ليس الذي نعرفه (%) — لم يُغيَّر شيء', v_md5;
    END IF;
END
$before$;

-- ③ الدالّة
CREATE OR REPLACE FUNCTION public.admin_revoke_verification(p_store_id text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  -- نقطةٌ في آخر السبب تُنزع: النصُّ يضع نقطتَه.
  v_reason text := NULLIF(rtrim(btrim(COALESCE(p_reason, ''), E' \t\r\n'), E'. \t\r\n'), '');
  v_doc    text;
  v_paused int := 0;
  v_can    boolean;
BEGIN
  IF NOT public.taki_admin_perm('tab_verification') THEN
    RAISE EXCEPTION 'غير مصرّح' USING ERRCODE = '42501'; END IF;
  IF v_reason IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'REASON_REQUIRED'); END IF;

  UPDATE public.store_verifications
     SET status = 'revoked', admin_note = v_reason, admin_id = (SELECT auth.uid())::text, decided_at = now()
   WHERE store_id = p_store_id AND status = 'approved'
  RETURNING doc_number INTO v_doc;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'NOT_VERIFIED'); END IF;

  -- v17.35 — المهلةُ الانتقاليّة تأذن بالنشر بلا توثيق: تنتهي لهذا المتجر مع السحب.
  UPDATE public.store_verification_grace SET until = now()
   WHERE store_id = p_store_id AND until > now();

  -- v17.35 — الرقمُ كُتب هنا عند الاعتماد ومنه يُطبع على الفواتير الجديدة. غيرُه لا يُمسّ.
  UPDATE public.store_profiles SET cr_number = NULL
   WHERE store_id = p_store_id AND btrim(cr_number) = btrim(v_doc);

  UPDATE public.deals SET status = 'paused' WHERE store_id = p_store_id AND status = 'active';
  GET DIAGNOSTICS v_paused = ROW_COUNT;

  -- جوابُ بوّابة النشر نفسِها بعد ما سبق — لا افتراضُ أن الوضعَ «إلزام».
  v_can := public.taki_publish_block(p_store_id) IS NULL;

  INSERT INTO public.notifications (user_id, title_ar, title_en, body_ar, body_en, type, meta_data)
  VALUES (p_store_id, '🚫 سُحب التوثيق', '🚫 Verification revoked',
          'سُحب توثيق متجرك. السبب: ' || v_reason || '.'
            || CASE WHEN v_paused > 0 THEN ' أُوقفت عروضك المنشورة.' ELSE '' END
            || CASE WHEN v_can THEN '' ELSE ' لا يمكنك نشر عروضك حتى يُعتمد لك طلب توثيقٍ جديد.' END
            || ' طلباتك القائمة تكمل كما هي.',
          'Your store’s verification was revoked. Reason: ' || v_reason || '.'
            || CASE WHEN v_paused > 0 THEN ' Your published deals were paused.' ELSE '' END
            || CASE WHEN v_can THEN '' ELSE ' You cannot publish deals until a new verification request is approved.' END
            || ' Your current orders continue as they are.',
          'system',
          jsonb_build_object('audience','seller','actionUrl','/seller','action_url','/seller'));

  RETURN jsonb_build_object('ok', true, 'paused_deals', v_paused, 'can_publish', v_can);
END
$function$;

-- ④ التجربةُ على هذا الخادم — سحبٌ كاملٌ يُلغى دائماً. تُعيد «ok» أو «no_store» أو سببَ السقوط.
CREATE FUNCTION pg_temp.v1735_probe() RETURNS text
LANGUAGE plpgsql
AS $f$
DECLARE
    v_store  text;
    v_doc    text;
    v_admin  text;
    v_active int;
    v_res    jsonb;
    v_msg    text;
BEGIN
    SELECT v.store_id, v.doc_number INTO v_store, v_doc
      FROM public.store_verifications v JOIN public.users u ON u.id = v.store_id
     WHERE v.status = 'approved' AND u.deleted_at IS NULL
     ORDER BY v.decided_at DESC NULLS LAST, v.id
     LIMIT 1;
    IF v_store IS NULL THEN
        RETURN 'no_store';
    END IF;
    BEGIN
        -- أوّلُ مديرٍ تقول القاعدةُ إن له الصلاحيّة
        FOR v_admin IN
            SELECT u.id FROM public.users u
             WHERE u.user_type = 'admin' AND u.deleted_at IS NULL ORDER BY u.created_at
        LOOP
            PERFORM set_config('request.jwt.claim.sub', v_admin, true);
            PERFORM set_config('request.jwt.claims',
                               json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
            EXIT WHEN public.taki_admin_perm('tab_verification');
        END LOOP;
        IF v_admin IS NULL OR NOT public.taki_admin_perm('tab_verification') THEN
            RAISE EXCEPTION 'لا مديرَ له صلاحيّةُ التوثيق على هذا الخادم';
        END IF;

        SELECT count(*) INTO v_active FROM public.deals WHERE store_id = v_store AND status = 'active';
        v_res := public.admin_revoke_verification(v_store, 'تجربة نشر');

        IF v_res->>'ok' IS DISTINCT FROM 'true'
           OR (v_res->>'paused_deals')::int IS DISTINCT FROM v_active
           OR jsonb_typeof(v_res->'can_publish') IS DISTINCT FROM 'boolean' THEN
            RAISE EXCEPTION 'جوابٌ غيرُ متوقَّع: %', v_res;
        END IF;
        IF EXISTS (SELECT 1 FROM public.store_verifications WHERE store_id = v_store AND status = 'approved')
           OR EXISTS (SELECT 1 FROM public.store_verification_grace WHERE store_id = v_store AND until > now())
           OR EXISTS (SELECT 1 FROM public.store_profiles WHERE store_id = v_store AND btrim(cr_number) = btrim(v_doc))
           OR EXISTS (SELECT 1 FROM public.deals WHERE store_id = v_store AND status = 'active') THEN
            RAISE EXCEPTION 'بقي بعد السحب ما كان يجب أن يزول';
        END IF;
        RAISE EXCEPTION 'TAKI_PROBE_DONE' USING ERRCODE = 'T1735';
    EXCEPTION
        WHEN SQLSTATE 'T1735' THEN RETURN 'ok';
        WHEN lock_not_available OR deadlock_detected THEN RAISE;   -- أداةُ النشر تُعيد المحاولة لهما
        WHEN OTHERS THEN
            GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
            RETURN 'failed: ' || v_msg;
    END;
END
$f$;

-- ⑤ التحقّق — آخرُ كتلةٍ قبل التثبيت
DO $verify$
DECLARE v_ok boolean; v_probe text;
BEGIN
    SELECT md5(p.prosrc) = '5c42a4eb4bcfaa32dbeea69f1c61a401'
           AND p.prosecdef = b.prosecdef AND p.proowner = b.proowner AND p.provolatile = b.provolatile
           AND COALESCE(p.proacl::text, '(افتراضي)') = b.acl
           AND p.proconfig::text IS NOT DISTINCT FROM b.cfg
      INTO v_ok
      FROM pg_proc p, _v1735 b
     WHERE p.oid = to_regprocedure('public.admin_revoke_verification(text,text)');
    IF v_ok IS NOT TRUE THEN
        RAISE EXCEPTION '🔴 v17.35: الدالّةُ بعد الاستبدال ليست المقصودة، أو تغيّر فيها غيرُ جسمها (المالك · صلاحيّةُ المالك · المنح · الإعداد) — أُلغي التغيير';
    END IF;

    v_probe := pg_temp.v1735_probe();
    IF v_probe NOT IN ('ok', 'no_store') THEN
        RAISE EXCEPTION '🔴 v17.35: جُرّب السحبُ على هذا الخادم فلم ينجح (%) — أُلغي التغيير', v_probe;
    END IF;
    UPDATE _v1735 SET probe = v_probe;
END
$verify$;

-- ⑥ جدولُ النتيجة — للقراءة. أوّلُ سطرٍ اسمُ الخادم.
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
    SELECT 2, 'دالّةُ سحب التوثيق',
           CASE (SELECT md5_before FROM _v1735) WHEN '5c42a4eb4bcfaa32dbeea69f1c61a401' THEN 'كانت محدَّثةً من قبل' ELSE 'استُبدلت' END,
           '✅'
    UNION ALL
    SELECT 3, 'التجربةُ على هذا الخادم',
           CASE (SELECT probe FROM _v1735)
                WHEN 'ok' THEN 'سُحب توثيقُ متجرٍ موثَّقٍ وأُلغيت التجربةُ كلُّها (لم يتغيّر عليه شيء)'
                ELSE 'لم تُجرَّب: لا متجرَ موثَّقاً الآن' END,
           CASE (SELECT probe FROM _v1735) WHEN 'ok' THEN '✅' ELSE '—' END
    UNION ALL
    SELECT 4, 'متاجرُ موثَّقةٌ الآن',
           (SELECT count(*)::text FROM public.store_verifications WHERE status = 'approved'), '—'
  ) x
 ORDER BY x.ord;

COMMIT;
