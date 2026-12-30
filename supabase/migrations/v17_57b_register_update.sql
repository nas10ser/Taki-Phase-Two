\set ON_ERROR_STOP on
-- ═════════════════════════════════════════════════════════════════════════════════════
-- v17.57 — تحديثُ السجل التجاريّ على الخادم: ما يُقال لصاحبه وللمدير
-- ═════════════════════════════════════════════════════════════════════════════════════
-- منذ v17.56 يرسل التاجرُ الموثّق سجلَّه الجديد ومتجرُه موثّقٌ بالقديم حتى يُبتّ فيه. ونصوصُ الخادم كُتبت يومَ لم يكن
-- للمتجر إلّا طلبٌ واحد ⇒ أربعةُ مواضع:
--   · من رُدّ تحديثُه وصله «لم يُقبل طلب التوثيق» وحدها، فيظنّ متجرَه خرج من التوثيق. صار يُقال إنه باقٍ كما هو.
--   · ومن قُبل تحديثُه وصله «وُثّق متجرك … يمكنك نشر عروضك الآن» وهو موثّقٌ من قبل.
--   · والمديرُ يصله «طلب توثيق جديد» ولا يعلم أنه تحديثٌ حتى يفتحه، ورقمُ المتجر نفسِه عُدّ عليه مكرّراً.
--   · وبطاقةُ من سُحب توثيقُه (أو انتهى) بعد تحديثٍ مردود كانت تقول «رُدّ طلبك» لا «سُحب توثيقُك»: الأحدثُ إرسالاً
--     ليس آخرَ ما جرى.
-- لا جدولَ يتغيّر ولا صفّ: نصوصُ أربع دوالّ، موضعاً موضعاً من نصّها الحيّ.
-- ═════════════════════════════════════════════════════════════════════════════════════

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

-- النصوصُ كما كانت أو كما تكتبها هذه الهجرة — ونصٌّ ثالثٌ على الخادم، ولو كان أحدث، يوقفها بلا تغيير.
CREATE TEMP TABLE v1757b_text (sig text PRIMARY KEY, was text NOT NULL, becomes text NOT NULL, acl text) ON COMMIT DROP;
INSERT INTO v1757b_text (sig, was, becomes) VALUES
  ('public.my_verification_state()',                                                'b424eca644a2c39820498054639eda42', '0eee283cbe483ced7676a7c86ff25359'),
  ('public.admin_list_verifications(text,integer,timestamptz,text)',                'ff5d7f023a7f3b236080b04512a1b1ed', '6994af0300eabd0965d33493d0ff2d2d'),
  ('public.admin_resolve_verification(text,boolean,text,text,text,date,boolean)',   '57775dcd94a0bdfc1c4e51a158a08d71', 'd35f81d38de4afad5e61de9013043729'),
  ('public.merchant_submit_verification(text,text,text,date)',                            '6b75e5cfa4f5f3dda79e2b8f95d2503e', 'cac95dc7c0c1c2f24b93c05a77fdb1de');
DO $known$
DECLARE r record; v text;
BEGIN
  FOR r IN SELECT * FROM v1757b_text LOOP
    SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure(r.sig);
    IF v IS NULL OR v NOT IN (r.was, r.becomes) THEN
      RAISE EXCEPTION '🔴 v17.57: نصُّ % غيرُ المعروف (%) — لم يُغيَّر شيء', r.sig, COALESCE(v, 'غيرُ موجود');
    END IF;
    UPDATE v1757b_text t SET acl = (SELECT p.proacl::text FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig)) WHERE t.sig = r.sig;
  END LOOP;
END
$known$;

CREATE TEMP TABLE v1757b_cut (sig text NOT NULL, cut text NOT NULL, put text NOT NULL) ON COMMIT DROP;
INSERT INTO v1757b_cut VALUES
  -- ① حالُ من لا طلبَ مفتوحاً له ولا اعتماد: آخرُ ما جرى، لا الأحدثُ إرسالاً
  ('public.my_verification_state()', $a$v_shop text; r record; g timestamptz;$a$, $b$v_shop text; r record; e record; g timestamptz;$b$),
  ('public.my_verification_state()',
   $a$    SELECT * INTO r FROM public.store_verifications WHERE store_id = v_uid
     ORDER BY submitted_at DESC LIMIT 1;
$a$,
   $b$    SELECT * INTO r FROM public.store_verifications WHERE store_id = v_uid
     ORDER BY submitted_at DESC LIMIT 1;
    -- v17.57 — سُحب المعتمدُ أو انتهى بعد أن بُتَّ في تحديثه: ذلك حالُه الآن، ولو كان التحديثُ أحدثَ إرسالاً
    SELECT * INTO e FROM public.store_verifications WHERE store_id = v_uid AND status IN ('revoked','expired')
       AND decided_at > COALESCE(r.decided_at, r.submitted_at)
     ORDER BY decided_at DESC LIMIT 1;
    IF e.id IS NOT NULL THEN r := e; END IF;
$b$),
  -- ② الرقمُ المكرّر: عند متجرٍ آخر وحده
  ('public.admin_list_verifications(text,integer,timestamptz,text)',
   $a$                             WHERE d.id <> v.id AND d.status IN ('submitted','approved')$a$,
   $b$                             WHERE d.store_id <> v.store_id AND d.status IN ('submitted','approved')$b$),
  -- ③ القرارُ في تحديث: يُعرف قبل أن يُستبدل المعتمد
  ('public.admin_resolve_verification(text,boolean,text,text,text,date,boolean)',
   $a$v_msg text; v_en text; v_path text := '/seller';
BEGIN$a$,
   $b$v_msg text; v_en text; v_path text := '/seller';
        v_kept boolean;   -- v17.57: أرسله وهو موثّق ⇒ تحديثٌ لا طلبٌ أوّل
        v_cr boolean;     -- والوثيقةُ سجلٌّ تجاريّ
BEGIN$b$),
  ('public.admin_resolve_verification(text,boolean,text,text,text,date,boolean)',
   $a$    RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_DECIDED', 'status', r.status); END IF;
$a$,
   $b$    RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_DECIDED', 'status', r.status); END IF;
  v_kept := EXISTS (SELECT 1 FROM public.store_verifications k WHERE k.store_id = r.store_id AND k.status = 'approved');
  v_cr := r.doc_kind = 'cr';
$b$),
  ('public.admin_resolve_verification(text,boolean,text,text,text,date,boolean)',
   $a$    v_msg := '✅ وُثّق متجرك. الاسم المسجَّل: «' || v_name || '». ';
    v_en  := '✅ Your store is verified. Registered name: “' || v_name || '”. ';
    IF public.ensure_active_subscription(r.store_id) THEN
      v_msg := v_msg || 'يمكنك نشر عروضك الآن.';
      v_en  := v_en || 'You can publish your deals now.';$a$,
   $b$    v_msg := CASE WHEN v_kept THEN '✅ اعتُمد تحديث ' || CASE WHEN v_cr THEN 'سجلك التجاري' ELSE 'وثيقة توثيقك' END || '. الاسم المسجَّل: «' ELSE '✅ وُثّق متجرك. الاسم المسجَّل: «' END || v_name || '». ';
    v_en  := CASE WHEN v_kept THEN '✅ Your ' || CASE WHEN v_cr THEN 'registration' ELSE 'document' END || ' update is approved. Registered name: “' ELSE '✅ Your store is verified. Registered name: “' END || v_name || '”. ';
    IF public.ensure_active_subscription(r.store_id) THEN
      v_msg := v_msg || CASE WHEN v_kept THEN CASE WHEN v_cr THEN 'ومتجرك موثّق به الآن.' ELSE 'ومتجرك موثّق بها الآن.' END ELSE 'يمكنك نشر عروضك الآن.' END;
      v_en  := v_en || CASE WHEN v_kept THEN 'Your store is now verified with it.' ELSE 'You can publish your deals now.' END;$b$),
  ('public.admin_resolve_verification(text,boolean,text,text,text,date,boolean)',
   $a$    v_msg := '❌ لم يُقبل طلب التوثيق: ' || CASE$a$,
   $b$    v_msg := CASE WHEN v_kept THEN 'لم يُقبل تحديث ' || CASE WHEN v_cr THEN 'السجل التجاري' ELSE 'وثيقة التوثيق' END || '، ومتجرك ما زال موثّقا كما هو. السبب: ' ELSE '❌ لم يُقبل طلب التوثيق: ' END || CASE$b$),
  ('public.admin_resolve_verification(text,boolean,text,text,text,date,boolean)',
   $a$    v_en := '❌ Your verification request was not accepted: ' || CASE$a$,
   $b$    v_en := CASE WHEN v_kept THEN 'Your ' || CASE WHEN v_cr THEN 'registration' ELSE 'document' END || ' update was not accepted, and your store is still verified as before. Reason: ' ELSE '❌ Your verification request was not accepted: ' END || CASE$b$),
  ('public.admin_resolve_verification(text,boolean,text,text,text,date,boolean)',
   $a$  VALUES (r.store_id, CASE WHEN p_approve THEN '✅ متجرك موثّق' ELSE '❌ طلب التوثيق' END,
          CASE WHEN p_approve THEN '✅ Store verified' ELSE '❌ Verification request' END,$a$,
   $b$  VALUES (r.store_id, CASE WHEN v_kept THEN CASE WHEN p_approve THEN CASE WHEN v_cr THEN '✅ اعتُمد سجلك الجديد' ELSE '✅ اعتُمدت وثيقتك الجديدة' END WHEN v_cr THEN '❌ تحديث السجل التجاري' ELSE '❌ تحديث وثيقة التوثيق' END WHEN p_approve THEN '✅ متجرك موثّق' ELSE '❌ طلب التوثيق' END,
          CASE WHEN v_kept THEN CASE WHEN p_approve THEN CASE WHEN v_cr THEN '✅ New registration approved' ELSE '✅ New document approved' END WHEN v_cr THEN '❌ Registration update' ELSE '❌ Document update' END WHEN p_approve THEN '✅ Store verified' ELSE '❌ Verification request' END,$b$),
  -- ④ وإشعارُ المدير يقول إنه تحديث
  ('public.merchant_submit_verification(text,text,text,date)',
   $a$  SELECT u.id, '🪪 طلب توثيق جديد', '🪪 New verification request',
         'طلب توثيق من متجر «' || COALESCE(NULLIF(v_shop,''),'متجر') || '» — بانتظار مراجعتك.',
         'A merchant submitted a verification request.', 'system',$a$,
   $b$  SELECT u.id, CASE WHEN NOT k.kept THEN '🪪 طلب توثيق جديد' WHEN p_kind = 'cr' THEN '🔄 تحديث سجل متجر موثّق' ELSE '🔄 تحديث وثيقة متجر موثّق' END, CASE WHEN k.kept THEN CASE WHEN p_kind = 'cr' THEN '🔄 Registration update' ELSE '🔄 Document update' END ELSE '🪪 New verification request' END,
         CASE WHEN k.kept THEN 'أرسل متجر «' || COALESCE(NULLIF(v_shop,''),'متجر') || CASE WHEN p_kind = 'cr' THEN '» سجله التجاري الجديد' ELSE '» وثيقته الجديدة' END || CASE WHEN k.cr THEN '، وهو موثّق بسجله الحالي' ELSE '، وهو موثّق بوثيقته الحالية' END || ' — بانتظار مراجعتك.'
              ELSE 'طلب توثيق من متجر «' || COALESCE(NULLIF(v_shop,''),'متجر') || '» — بانتظار مراجعتك.' END,
         CASE WHEN k.kept THEN CASE WHEN p_kind = 'cr' THEN 'A verified store submitted an updated registration.' ELSE 'A verified store submitted an updated document.' END ELSE 'A merchant submitted a verification request.' END, 'system',$b$),
  ('public.merchant_submit_verification(text,text,text,date)',
   $a$    FROM public.users u
   WHERE u.user_type = 'admin' AND u.deleted_at IS NULL$a$,
   $b$    FROM public.users u
    CROSS JOIN (SELECT count(*) > 0 AS kept, bool_or(a.doc_kind = 'cr') AS cr FROM public.store_verifications a WHERE a.store_id = v_uid AND a.status = 'approved') k
   WHERE u.user_type = 'admin' AND u.deleted_at IS NULL$b$);
DO $cut$
DECLARE r record; c record; v text; v_def text;
BEGIN
  FOR r IN SELECT * FROM v1757b_text LOOP
    SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure(r.sig);
    IF v IS DISTINCT FROM r.was THEN CONTINUE; END IF;   -- أُعيدت الهجرة
    v_def := pg_get_functiondef(to_regprocedure(r.sig));
    FOR c IN SELECT * FROM v1757b_cut c2 WHERE c2.sig = r.sig LOOP
      IF (length(v_def) - length(replace(v_def, c.cut, ''))) <> length(c.cut) THEN
        RAISE EXCEPTION '🔴 v17.57: موضعُ التبديل في % ليس واحداً — لم يُغيَّر شيء', r.sig;
      END IF;
      v_def := replace(v_def, c.cut, c.put);
    END LOOP;
    EXECUTE v_def;
  END LOOP;
END
$cut$;

-- تحقّقٌ قبل الاعتماد: كلُّ نصٍّ كما جُرِّب، ومن ينادي ماذا كما كان (`CREATE OR REPLACE` لا يمسّ الصلاحيّات)
DO $verify$
DECLARE r record; v text;
BEGIN
  FOR r IN SELECT * FROM v1757b_text LOOP
    SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure(r.sig);
    IF v IS DISTINCT FROM r.becomes THEN RAISE EXCEPTION '🔴 v17.57: لم يُكتب نصُّ % كما جُرِّب (%)', r.sig, v; END IF;
    IF (SELECT p.proacl::text FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig)) IS DISTINCT FROM r.acl THEN
      RAISE EXCEPTION '🔴 v17.57: صلاحيّاتُ % ليست كما كانت', r.sig;
    END IF;
  END LOOP;
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'نصوصُ التوثيق المكتوبة', (SELECT count(*)::text FROM v1757b_text t JOIN pg_proc p ON p.oid = to_regprocedure(t.sig) AND md5(p.prosrc) = t.becomes) || ' من 4'),
  (2, 'متاجر موثّقة الآن', (SELECT count(DISTINCT store_id)::text FROM public.store_verifications WHERE status = 'approved')),
  (3, 'طلبات بانتظار المراجعة', (SELECT count(*)::text FROM public.store_verifications WHERE status = 'submitted'))
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
