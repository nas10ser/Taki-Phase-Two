-- ═══════════════════════════════════════════════════════════════════════════
-- JEDDAH_v16_63d_heartbeat_write_amplification.sql
-- نبضُ الجلسة — أغلى استعلامٍ في القاعدة، وأكثرُه عملاً بلا داعٍ
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 مقيسٌ على جدة (نافذةُ ٤٢ يوماً): `session_heartbeat` **أوّلُ استعلامٍ
--    بالزمن الكلّيّ** — ٢٦٬٠٥١ ثانيةً من ٥٩٬١٤١، أي **٤٤٪ من زمن القاعدة
--    كلِّه**، بوسيط ٢١٤ م.ث للنداء الواحد على ١٢١٬٧١٤ نداء. ووسيطٌ كهذا
--    لتحديثِ صفٍّ واحدٍ بمفتاحه الأوّليّ ليس طبيعياً.
--
-- 🔴 والسبب: `UPDATE users SET last_active_at = NOW()` في كلّ نبضة.
--    و`public.users` **REPLICA IDENTITY FULL ومنشورٌ للريل‑تايم** (قِيس)،
--    فكلُّ تحديثٍ يكتب الصفَّ القديم **كاملاً** في WAL — ومعه `notif_keywords`
--    و`followed_merchants` و`smart_alerts` و`delivery_address` — ثمّ يفكّه
--    الريل‑تايم ويبثّه. أي أن عمودَ «آخر نشاط» يدفع ثمنَ الصفّ كلِّه، مرّتين
--    في الدقيقة، لكلّ لوحةِ إدارةٍ مفتوحة.
--
-- ⇒ لا يُحذف العمود (تقرؤه ثلاثُ شاشاتِ إدارة: «آخر نشاط» في المشترين
--   والبائعين والمحلّل)، بل **لا يُكتب إلّا حين يَبلى**. والدقّةُ اللحظيّة
--   محفوظةٌ في موضعها الصحيح: `user_sessions.last_seen_at` تُحدَّث كلَّ نبضة
--   وهي جدولٌ **غيرُ منشورٍ للريل‑تايم** (قِيس: صفرُ نشرة) وبهويّة DEFAULT —
--   فكتابتُه رخيصة.
--
-- 🪤 والنافذةُ خمسُ دقائق: النبضُ كلَّ نصف دقيقة ⇒ تنخفض كتاباتُ `users`
--    **عشرةَ أضعاف**، ويبقى عمودُ «آخر نشاط» صادقاً في حدود دقائق — وهو
--    عمودُ مؤشّرٍ لا عمودُ تدقيق. (ومَن أراد اللحظةَ بالضبط فـ`user_sessions`.)
-- 🪤 ولا يُكتب هذا الرقمُ في أيّ نصٍّ ظاهر — هو تفصيلُ تنفيذٍ لا وعدٌ لمستخدم.

DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION 'STOP: هذه قاعدةُ المختبر (طوكيو).';
  END IF;
END $guard$;

-- أُعيد بناؤها من **نصّها الحيّ** بتغييرِ جملةِ الشرط وحدها.
CREATE OR REPLACE FUNCTION public.session_heartbeat(
  p_page text DEFAULT NULL::text,
  p_user_agent text DEFAULT NULL::text,
  p_device_type text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_user_id TEXT;
    v_user_type TEXT;
BEGIN
    v_user_id := auth.uid()::text;
    IF v_user_id IS NULL THEN RETURN; END IF;

    SELECT user_type INTO v_user_type FROM users WHERE id = v_user_id;

    -- الحضورُ اللحظيّ: جدولٌ رخيصٌ غيرُ منشور. يُكتب كلَّ نبضة كما كان.
    INSERT INTO user_sessions (user_id, user_type, current_page, user_agent, device_type, last_seen_at)
    VALUES (v_user_id, v_user_type, p_page, p_user_agent, p_device_type, NOW())
    ON CONFLICT (user_id) DO UPDATE SET
        last_seen_at = NOW(),
        current_page = COALESCE(EXCLUDED.current_page, user_sessions.current_page),
        device_type  = COALESCE(EXCLUDED.device_type, user_sessions.device_type);

    -- v16.63 — و«آخر نشاط» لا تُكتب إلّا حين تبلى: `users` بهويّة نسخٍ FULL
    -- ومنشورٌ للريل‑تايم، فكلُّ كتابةٍ هنا صفٌّ كاملٌ في WAL ثمّ بثٌّ.
    UPDATE users SET last_active_at = NOW()
     WHERE id = v_user_id
       AND (last_active_at IS NULL OR last_active_at < NOW() - INTERVAL '5 minutes');
END $function$;

DO $verify$
DECLARE v_def text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def FROM pg_proc p
    JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='session_heartbeat';
  IF v_def IS NULL THEN RAISE EXCEPTION 'FAIL: الدالّةُ غابت.'; END IF;

  -- ① الحضورُ اللحظيّ ما زال يُكتب كلَّ نبضة (وإلّا ضاعت شاشةُ «المتصلون الآن»).
  IF position('INSERT INTO user_sessions' IN v_def) = 0
     OR position('last_seen_at = NOW()' IN v_def) = 0 THEN
    RAISE EXCEPTION 'FAIL: سقطت كتابةُ الحضور اللحظيّ.';
  END IF;

  -- ② وكتابةُ `users` صارت مشروطة.
  IF position('last_active_at < NOW() - INTERVAL' IN v_def) = 0 THEN
    RAISE EXCEPTION 'FAIL: كتابةُ users ما زالت بلا شرطٍ — المضاعفةُ قائمة.';
  END IF;

  -- ③ والعمودُ ما زال موجوداً: ثلاثُ شاشاتِ إدارةٍ تقرؤه.
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema='public' AND table_name='users'
                    AND column_name='last_active_at') THEN
    RAISE EXCEPTION 'FAIL: العمودُ حُذف — شاشاتُ «آخر نشاط» ستنكسر.';
  END IF;

  -- ④ وتُنفَّذ فعلاً (بلا auth.uid() تخرج مبكّراً — فالمقياسُ ألّا ترمي).
  PERFORM public.session_heartbeat('/x', 'probe', 'desktop');

  RAISE NOTICE '✅ النبض: حضورٌ لحظيٌّ كلَّ نبضة · و«آخر نشاط» عند البلى وحده.';
END $verify$;
