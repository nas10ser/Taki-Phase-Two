-- ═══════════════════════════════════════════════════════════════════════════
-- JEDDAH_v16_63b_wal_compression.sql  — ضغطُ سجلّ الكتابة (WAL)
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 لماذا: `deals` و`bookings` و`notifications` و`users` كلُّها
--    **REPLICA IDENTITY FULL** ومنشورةٌ للريل‑تايم، فكلُّ `UPDATE` يكتب الصفَّ
--    القديم **كاملاً** في WAL — ومعه `deals.images` و`description` — ثمّ
--    يقرؤه فاكُّ الريل‑تايم ويبثّه. وفكُّ WAL كان **٢١٫٧٪ من زمن القاعدة**
--    لستّة مستخدمين. فكلُّ بايتٍ يُوفَّر هنا يُوفَّر ثلاثَ مرّات: قرصاً، وفكّاً،
--    ونسخةً احتياطيّة.
--
-- 🪤 و`lz4` لا `zstd`: الخادمُ **نواةٌ واحدة**، والمطلوبُ أقلُّ معالجٍ لا أعلى
--    نسبةِ ضغط. وكلاهما مُضمَّنٌ في هذه النسخة (قِيس: enumvals تحوي الأربعة).
--
-- 🪤 **ولا تُخفَّض هويّةُ النسخ إلى DEFAULT** هرباً من الحجم — قِيس ورُفض:
--    يسقط حينها كلُّ **حدثِ حذفٍ** عن الاشتراكات المرشَّحة (`user_id=eq…`).
--
-- ✅ ولا إعادةَ تشغيل: سياقُ `wal_compression` هو `superuser` ⇒ إعادةُ تحميلٍ
--    تكفي، ولا تنقطع ثانيةٌ واحدة عن `api`.
-- 🪤 و`ALTER SYSTEM` **لا يعمل داخل معاملة** — ولذلك هذا ملفٌّ مستقلٌّ عن
--    هجرة v16.63، كي تبقى تلك قابلةً للتجربة بـBEGIN/ROLLBACK.

DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION 'STOP: هذه قاعدةُ المختبر (طوكيو).';
  END IF;
  IF current_setting('wal_level') <> 'logical' THEN
    RAISE EXCEPTION 'STOP: wal_level ليس logical — الريل‑تايم يعتمد عليه.';
  END IF;
END $guard$;

ALTER SYSTEM SET wal_compression = 'lz4';
SELECT pg_reload_conf();

-- ═══ التحقّق — **في جلسةٍ جديدة** ═══════════════════════════════════════
-- 🪤 ولا يُكتب التحقّقُ في هذا الملفّ: `current_setting()` داخل الجلسة التي
--    أصدرت `ALTER SYSTEM` تُعيد القيمةَ **المخزَّنة في الجلسة** لا المُعاد
--    تحميلُها — قِيس: الملفُّ سقط بـ«ما زال off» بينما `pg_settings` في جلسةٍ
--    جديدة تقول `lz4` و`pending_restart = f`. فحصٌ يقرأ الجلسةَ القديمة
--    يتّهم تغييراً ناجحاً.
-- ⇒ يُشغَّل هذا الأمرُ **بعد** الملفّ أعلاه، في نداءِ psql مستقلّ:
--
--   SELECT name, setting, pending_restart FROM pg_settings WHERE name='wal_compression';
--
--   المتوقَّع:  wal_compression | lz4 | f
--   و`f` تعني: سرى بلا إعادة تشغيل.
