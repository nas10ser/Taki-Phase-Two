\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════
-- v17.25 — التكرارُ اليوميّ مع «بالأيام» و«بالتاريخ» وحدهما (أمرُ ناصر)
-- ═══════════════════════════════════════════════════════════════════════════
-- أمرُه حرفياً (١٧ ديسمبر ٢٠٢٦): «اذا حدد بالكميه ووضع تكرار يومي كم يوم راح
-- يتكرر والى متى وبعدها يتوقف لذذلك الغها من الكميه واجعلها بالايام
-- والتاريخ فقطط».
--
-- 🔴 وسؤالُه في محلّه — قِيس في الكود قبل أن يُكتب سطر:
--    «بالكمية» لا تاريخَ لها: `calcExpiryMinutes` تعطيها عمراً **مخفيّاً**
--    قدرُه ٥٢٥٦٠٠ دقيقة (سنةٌ كاملة) يُعاد تصفيرُه عند كلّ حفظٍ وتجديدٍ
--    وإعادةِ تفعيل. فـ«تكرارٌ يوميّ» عليها لا جوابَ صادقاً لسؤال «إلى متى؟».
--    و«بالساعات» تموت قبل أن تتكرّر فترتُها (رفضُها قائمٌ منذ v16.85).
--    ⇒ **قائمةُ سماحٍ لا قائمةُ منع**: النوافذُ تصحّ مع `duration` و`date`
--    وحدهما، وكلُّ ما سواهما (ومنه NULL) يُرفض.
--
-- 🪤 السطرُ الأوّل (`\set ON_ERROR_STOP on`) يوقف الملفَّ عند أوّل خطأ أيّاً
--    كانت طريقةُ تشغيله. بدونه يطبع psql خطأَ حارسِ المختبر **ثمّ يُكمل**
--    (سلوكُه الافتراضيّ) — فلا يحرس الحارسُ شيئاً إلّا إن تذكّر الأمرُ
--    `-v ON_ERROR_STOP=1`. وأداةٌ غيرُ psql تتعثّر به فلا تُنفّذ شيئاً.
-- 🪤 و`IS DISTINCT FROM` لا `NOT IN`: `NULL NOT IN ('duration','date')` يُعطي
--    NULL فيُعامَل «لا» ويمرّ العرضُ بلا نوعٍ ومعه نوافذ — وإعادةُ المحاولة
--    القديمة في `dealRepository.save` تستطيع إدراجَ صفٍّ بلا نوع.
-- 🪤 والحارسُ يُقاس عند تغيّر **أيٍّ** من الحقلين (درسُ v16.85: تبديلُ النوع
--    لاحقاً بابٌ خلفيّ)، ويصمت على تحديثٍ لا يمسّهما — وأكثرُه نقصُ الكمّيّة
--    مع كلّ حجز: صفٌّ لم يعد يوافق القاعدة لا يُحرم الحجزَ بسببها.
-- 🔴 لكنّ ذلك الصمتَ **لا يغطّي حفظَ الموقع**: PostgREST يحفظ بـ
--    `INSERT … ON CONFLICT DO UPDATE`، فيعمل مشغّلُ `BEFORE INSERT` على كلّ
--    حفظٍ — إيقافاً كان أو تجديداً — وإن لم يتغيّر شيء. فصفٌّ قائمٌ يخالف
--    القاعدةَ كان سيُرفض إيقافُه وتجديدُه من الموقع، ويُسقط تعديلُه أوقاتَه
--    بصمت (الحقلُ مخفيٌّ مع «بالكمية»). ⇒ **لا تُثبَّت القاعدةُ ما دام في
--    العروض صفٌّ يخالفها**: الهجرةُ تقفل الكتابةَ على العروض، وتعدّ المخالفين،
--    وترفض إن وُجد واحد — فالقرارُ فيه لصاحبه لا لهجرة. (قِيس الإنتاجُ ١٧
--    ديسمبر ٢٠٢٦ قراءةً فقط: عرضان بتكرار، **كلاهما «بالأيام»** — صفرُ مخالف.)
-- 🪤 والرسالةُ لا تحمل `expiry_type` ولا `expiry_date` ولا `starts_at`:
--    `dealRepository.save` يُعيد المحاولةَ بلا أعمدةٍ إن طابق خطأٌ تلك
--    الأسماء — فرسالةٌ تحملها كانت ستُحوّل الرفضَ إلى حفظٍ ناقص.
-- 🪤 والمفتاحُ `windows_need_days_or_date` يحلّ محلّ `windows_vs_hours`، والموقعُ
--    يقرأ الاثنين معاً (`publishError.ts`) فلا تنكسر نسخةٌ عالقةٌ ولا جديدة.
-- ═══════════════════════════════════════════════════════════════════════════

-- ① حارسُ المختبر — هجرةُ إنتاج
DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
    END IF;
END
$guard$;

-- ② الشروطُ المسبقة — تقرأ فقط، وترفض قبل أيّ تغيير
DO $pre$
DECLARE
    v_fn   regprocedure := to_regprocedure('public.tr_guard_deal_daily_windows()');
    v_def  text;
    v_trg  text;
    v_n    int;
BEGIN
    IF to_regclass('public.deals') IS NULL
       OR NOT EXISTS (SELECT 1 FROM pg_attribute
                       WHERE attrelid = 'public.deals'::regclass
                         AND attname = 'daily_windows' AND NOT attisdropped) THEN
        RAISE EXCEPTION '🔴 v17.25: عمودُ daily_windows غيرُ موجود — v16.83 لم تُطبَّق. لم يتغيّر شيء.';
    END IF;
    IF to_regprocedure('public.taki_valid_daily_windows(jsonb)') IS NULL THEN
        RAISE EXCEPTION '🔴 v17.25: مدقّقُ النوافذ taki_valid_daily_windows غيرُ موجود. لم يتغيّر شيء.';
    END IF;
    IF v_fn IS NULL THEN
        RAISE EXCEPTION '🔴 v17.25: دالّةُ الحارس tr_guard_deal_daily_windows غيرُ موجودة. لم يتغيّر شيء.';
    END IF;

    -- المشغّلُ موصولٌ مرّةً واحدة، مُفعَّل، قبل الكتابة، على كلّ تحديث (بلا «OF»)
    SELECT count(*), max(pg_get_triggerdef(t.oid)) INTO v_n, v_trg
      FROM pg_trigger t
     WHERE t.tgrelid = 'public.deals'::regclass AND NOT t.tgisinternal
       AND t.tgfoid = v_fn AND t.tgenabled IN ('O', 'A');
    IF v_n <> 1 THEN
        RAISE EXCEPTION '🔴 v17.25: الحارسُ موصولٌ بالعروض % مرّة (المطلوب ١ مُفعَّلة). لم يتغيّر شيء.', v_n;
    END IF;
    IF position('BEFORE INSERT OR UPDATE ON public.deals FOR EACH ROW' IN v_trg) = 0 THEN
        RAISE EXCEPTION '🔴 v17.25: شكلُ المشغّل تغيّر: %. لم يتغيّر شيء.', v_trg;
    END IF;

    -- النصُّ الحيّ يشبه v16.83/v16.85 (أو هذه الهجرةَ نفسَها إن أُعيدت)
    v_def := pg_get_functiondef(v_fn);
    IF position('taki_valid_daily_windows' IN v_def) = 0
       OR position('bad_daily_windows' IN v_def) = 0 THEN
        RAISE EXCEPTION '🔴 v17.25: النصُّ الحيّ للحارس لا يشبه ما بُنيت عليه الهجرة. لم يتغيّر شيء.';
    END IF;
    RAISE NOTICE 'ℹ️ الحارسُ الحيّ قبل التغيير: %',
        CASE WHEN position('windows_need_days_or_date' IN v_def) > 0 THEN 'v17.25 (إعادةُ تشغيل)'
             WHEN position('windows_vs_hours'          IN v_def) > 0 THEN 'v16.85'
             ELSE 'v16.83' END;
END
$pre$;

BEGIN;

-- ③ لا كتابةَ على العروض حتى تنتهي الهجرة: فلا يولد صفٌّ مخالفٌ بين العدّ
--    والتثبيت (نسخةٌ قديمةٌ من الموقع ما زالت تقبله حتى تلك اللحظة).
--    القراءةُ لا تتوقّف، والحجوزاتُ تنتظر جزءاً من ثانية لا تفشل.
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.deals IN SHARE ROW EXCLUSIVE MODE;

DO $legacy$
DECLARE v_n int; v_list text;
BEGIN
    -- العدُّ لا يُصدَّق إلّا والقفلُ ممسوك (وإلّا وُلد مخالفٌ بعده)
    IF NOT EXISTS (SELECT 1 FROM pg_locks
                    WHERE locktype = 'relation' AND relation = 'public.deals'::regclass
                      AND pid = pg_backend_pid() AND mode = 'ShareRowExclusiveLock' AND granted) THEN
        RAISE EXCEPTION '🔴 v17.25: قفلُ الكتابة على العروض غيرُ ممسوك — العدُّ بلا قيمة. لم يتغيّر شيء.';
    END IF;

    SELECT count(*),
           string_agg(format('%s · %s · %s · %s', d.id, d.status,
                             COALESCE(d.expiry_type, 'بلا نوع'), left(COALESCE(d.item_name, ''), 40)),
                      E'\n   ' ORDER BY d.created_at DESC)
      INTO v_n, v_list
      FROM public.deals d
     WHERE COALESCE((d.daily_windows->>'enabled')::boolean, false)
       AND d.expiry_type IS DISTINCT FROM 'duration'
       AND d.expiry_type IS DISTINCT FROM 'date';
    IF v_n > 0 THEN
        RAISE EXCEPTION E'🔴 v17.25: عروضٌ قائمةٌ بتكرارٍ يوميٍّ مع غير «بالأيام»/«بالتاريخ» (العدد: %).\nالحارسُ الجديد كان سيمنع إيقافَها وتجديدَها من الموقع، وتعديلُها كان سيُسقط أوقاتَها بصمت — والقرارُ فيها لصاحبها. لم يتغيّر شيء:\n   %', v_n, v_list;
    END IF;
    RAISE NOTICE '✅ صفرُ عرضٍ قائمٍ يخالف القاعدةَ الجديدة';
END
$legacy$;

-- ④ الحارس — قائمةُ سماح
CREATE OR REPLACE FUNCTION public.tr_guard_deal_daily_windows()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $fn$
DECLARE v_err text;
BEGIN
    -- يُقاس عند تغيّر أيٍّ من الحقلين: نوعُ الانتهاء جزءٌ من الشرط (v16.85)
    IF TG_OP = 'UPDATE'
       AND NEW.daily_windows IS NOT DISTINCT FROM OLD.daily_windows
       AND NEW.expiry_type   IS NOT DISTINCT FROM OLD.expiry_type THEN
        RETURN NEW;
    END IF;

    -- الشكلُ أوّلاً: نافذةٌ فاسدةٌ تُسمّى بسببها لا بنوع الانتهاء
    v_err := public.taki_valid_daily_windows(NEW.daily_windows);
    IF v_err IS NOT NULL THEN
        RAISE EXCEPTION '%', v_err USING ERRCODE = 'P0001', HINT = 'bad_daily_windows';
    END IF;

    -- v17.25 (أمرُ ناصر): «بالأيام» و«بالتاريخ» وحدهما — والباقي ومنه NULL مرفوض
    IF COALESCE((NEW.daily_windows->>'enabled')::boolean, false)
       AND NEW.expiry_type IS DISTINCT FROM 'duration'
       AND NEW.expiry_type IS DISTINCT FROM 'date' THEN
        RAISE EXCEPTION 'التكرار اليوميّ يعمل مع الانتهاء «بالأيام» أو «بالتاريخ» فقط — اختر أحدهما أو أطفئ التكرار.'
            USING ERRCODE = 'P0001', HINT = 'windows_need_days_or_date';
    END IF;

    RETURN NEW;
END
$fn$;

-- ⑤ اختبارٌ ذاتيّ على الجدول الحقيقيّ — في نفس المعاملة
--    🪤 كتاباتُ الاختبار داخل كتلةٍ فرعيّة تُمحى برفعٍ أخير مقصود (`T1725`)
--    تمسكه الكتلةُ نفسُها، والنتائجُ باقيةٌ في المتغيّرات. ثمّ إن فشلت حالةٌ
--    رُفع خطأٌ **لا يمسكه أحد** ⇒ تُجهَض المعاملةُ كلُّها ومعها الحارسُ الجديد،
--    و`COMMIT` بعدها يصير `ROLLBACK` حتى لو أُسقط `ON_ERROR_STOP`.
--    (كانت نقطةَ حفظٍ صريحة يُتراجَع إليها — و`ROLLBACK TO SAVEPOINT` **يُحيي**
--    معاملةً أجهضها الفشل، فيُثبَّت الحارسُ الذي لم يُثبَت. قِيس.)
--    والعروضُ التجريبيّة «موقوفة» فلا يمرّ عليها حرّاسُ النشر ولا إشعاراتُه.
DO $t$
DECLARE
    v_store text;
    v_id    text := 'TESTWD-' || substr(md5(random()::text || clock_timestamp()::text), 1, 10);
    v_now   bigint := (EXTRACT(epoch FROM now()) * 1000)::bigint;
    v_on    text := '{"enabled":true,"days":{"0":[["09:00","14:00"],["19:00","24:00"]],"1":[["09:00","14:00"]],"2":[["09:00","14:00"]],"3":[["09:00","14:00"]],"4":[["09:00","14:00"]],"5":[["09:00","14:00"]],"6":[["09:00","14:00"]]}}';
    v_off   text := '{"enabled":false,"days":{}}';
    v_junk  text := '{"enabled":true,"days":{"0":[["19:00","00:00"]]}}';
    v_no    text := 'P0001:windows_need_days_or_date';
    v_ins   text;
    v_ups   text;
    v_super boolean;
    v_case  record;
    v_got   text;
    v_state text;
    v_hint  text;
    v_bad   text[] := ARRAY[]::text[];
    v_ran   int := 0;
    v_want  int;
    v_left  int;
BEGIN
    SELECT rolsuper INTO v_super FROM pg_roles WHERE rolname = current_user;

    BEGIN   -- ← كلُّ كتابةٍ هنا تُمحى عند `T1725` في آخرها
        -- متجرٌ حقيقيّ يقبل الحارسُ نشرَه اليوم (وإلّا رُفض الإدراجُ لسببٍ آخر).
        -- النشطُ أوّلاً، ثمّ أيُّ متجرٍ له عرض — فلا تتوقّف الهجرةُ لأن كلَّ
        -- العروض موقوفةٌ لحظةَ التشغيل.
        SELECT d.store_id INTO v_store
          FROM public.deals d
         WHERE public.ensure_active_subscription(d.store_id)
         ORDER BY (d.status = 'active') DESC, d.created_at DESC
         LIMIT 1;
        IF v_store IS NULL THEN
            RAISE EXCEPTION '🔴 v17.25: لا متجرَ صالحاً للاختبار — كان سيُتخطّى بصمت. لم يتغيّر شيء.';
        END IF;

        v_ins := 'INSERT INTO public.deals (id, store_id, shop_name, item_name, category, '
              || 'discounted_price, original_price, status, quantity, created_at, '
              || 'expiry_type, expiry_date, expires_in_minutes, daily_windows) VALUES ('
              || '%L, %L, %L, %L, %L, 10, 10, %L, 5, %s, %s, %s, %s, %s)';

        -- مسارُ الموقع حرفياً: PostgREST يحفظ بـ`INSERT … ON CONFLICT DO UPDATE`
        -- (الإيقافُ والاستئنافُ والتجديدُ كلُّها تُرسل العرضَ كاملاً هكذا)
        v_ups := 'INSERT INTO public.deals (id, store_id, shop_name, item_name, category, '
              || 'discounted_price, original_price, status, quantity, created_at, '
              || 'expiry_type, expiry_date, expires_in_minutes, daily_windows) '
              || 'SELECT id, store_id, shop_name, item_name, category, discounted_price, '
              || 'original_price, %L, quantity, created_at, %s, expiry_date, '
              || 'expires_in_minutes, daily_windows FROM public.deals WHERE id = %L '
              || 'ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, '
              || 'expiry_type = EXCLUDED.expiry_type, daily_windows = EXCLUDED.daily_windows, '
              || 'item_name = EXCLUDED.item_name';

        -- صفٌّ قديمٌ مخالف لاختبارَي #19–#20: لا يوجد في الإنتاج (رُفض أعلاه لو
        -- وُجد)، لكنّ حجوزاتِه لا تُحرم إن وُلد يوماً — يُبنى بلا مشغّلات
        IF v_super THEN
            PERFORM set_config('session_replication_role', 'replica', true);
            EXECUTE format(v_ins, v_id||'-L', v_store, 'متجرُ اختبار', 'صفٌّ قديم', 'food', 'paused', v_now,
                           quote_literal('stock'), 'NULL', 'NULL', quote_literal(v_on)||'::jsonb');
            PERFORM set_config('session_replication_role', 'origin', true);
        ELSE
            RAISE NOTICE 'ℹ️ اختبارا الصفّ القديم (#19–#20) لن يُجريا: الدورُ ليس مالكاً أعلى';
        END IF;

        FOR v_case IN
            SELECT * FROM (VALUES
              -- رقم · الوصف · الأمر · المتوقَّع · يحتاج المالكَ الأعلى
              ( 1, 'إنشاءٌ «بالأيام» + تكرار ⇒ يُقبل',
                   format(v_ins, v_id||'-D', v_store, 'متجرُ اختبار', 'اختبارُ التكرار', 'food', 'paused', v_now,
                          quote_literal('duration'), 'NULL', '4320', quote_literal(v_on)||'::jsonb'), 'ok', false),
              ( 2, 'إنشاءٌ «بالتاريخ» + تكرار ⇒ يُقبل',
                   format(v_ins, v_id||'-T', v_store, 'متجرُ اختبار', 'اختبارُ التكرار', 'food', 'paused', v_now,
                          quote_literal('date'), quote_literal(to_char(now() + interval '10 days', 'YYYY-MM-DD')),
                          '14400', quote_literal(v_on)||'::jsonb'), 'ok', false),
              ( 3, 'إنشاءٌ «بالكمية» + تكرار ⇒ يُرفض',
                   format(v_ins, v_id||'-S', v_store, 'متجرُ اختبار', 'اختبارُ التكرار', 'food', 'paused', v_now,
                          quote_literal('stock'), 'NULL', 'NULL', quote_literal(v_on)||'::jsonb'), v_no, false),
              ( 4, 'إنشاءٌ «بالساعات» + تكرار ⇒ يُرفض',
                   format(v_ins, v_id||'-H', v_store, 'متجرُ اختبار', 'اختبارُ التكرار', 'food', 'paused', v_now,
                          quote_literal('hours'), 'NULL', '120', quote_literal(v_on)||'::jsonb'), v_no, false),
              ( 5, 'إنشاءٌ بلا نوع (NULL) + تكرار ⇒ يُرفض',
                   format(v_ins, v_id||'-N', v_store, 'متجرُ اختبار', 'اختبارُ التكرار', 'food', 'paused', v_now,
                          'NULL', 'NULL', 'NULL', quote_literal(v_on)||'::jsonb'), v_no, false),
              ( 6, 'إنشاءٌ «بالكمية» بلا تكرار ⇒ يُقبل (سلوكُ اليوم)',
                   format(v_ins, v_id||'-S0', v_store, 'متجرُ اختبار', 'اختبارُ التكرار', 'food', 'paused', v_now,
                          quote_literal('stock'), 'NULL', 'NULL', 'NULL'), 'ok', false),
              ( 7, 'إنشاءٌ «بالكمية» وتكرارٌ مُطفأ ⇒ يُقبل',
                   format(v_ins, v_id||'-S1', v_store, 'متجرُ اختبار', 'اختبارُ التكرار', 'food', 'paused', v_now,
                          quote_literal('stock'), 'NULL', 'NULL', quote_literal(v_off)||'::jsonb'), 'ok', false),
              ( 8, 'نافذةٌ فاسدة مع «بالأيام» ⇒ تُسمّى بشكلها (bad_daily_windows)',
                   format(v_ins, v_id||'-J', v_store, 'متجرُ اختبار', 'اختبارُ التكرار', 'food', 'paused', v_now,
                          quote_literal('duration'), 'NULL', '4320', quote_literal(v_junk)||'::jsonb'), 'P0001:bad_daily_windows', false),
              ( 9, 'نافذةٌ فاسدة مع «بالكمية» ⇒ الشكلُ يُسمّى أوّلاً',
                   format(v_ins, v_id||'-J2', v_store, 'متجرُ اختبار', 'اختبارُ التكرار', 'food', 'paused', v_now,
                          quote_literal('stock'), 'NULL', 'NULL', quote_literal(v_junk)||'::jsonb'), 'P0001:bad_daily_windows', false),
              -- البابُ الخلفيّ: تبديلُ النوع على عرضٍ له تكرار
              (10, 'تبديل «بالأيام» ← «بالكمية» والتكرارُ باقٍ ⇒ يُرفض',
                   format('UPDATE public.deals SET expiry_type = %L WHERE id = %L', 'stock', v_id||'-D'), v_no, false),
              (11, 'تبديل «بالأيام» ← «بالساعات» والتكرارُ باقٍ ⇒ يُرفض',
                   format('UPDATE public.deals SET expiry_type = %L WHERE id = %L', 'hours', v_id||'-D'), v_no, false),
              (12, 'تبديل «بالأيام» ← بلا نوع والتكرارُ باقٍ ⇒ يُرفض',
                   format('UPDATE public.deals SET expiry_type = NULL WHERE id = %L', v_id||'-D'), v_no, false),
              (13, 'تعديلٌ لا يمسّ الحقلين ⇒ يُقبل',
                   format('UPDATE public.deals SET item_name = %L WHERE id = %L', 'اختبارُ التكرار المعدَّل', v_id||'-D'), 'ok', false),
              (14, 'تبديل «بالأيام» ← «بالتاريخ» والتكرارُ باقٍ ⇒ يُقبل',
                   format('UPDATE public.deals SET expiry_type = %L, expiry_date = %L WHERE id = %L',
                          'date', to_char(now() + interval '5 days', 'YYYY-MM-DD'), v_id||'-D'), 'ok', false),
              -- مسارُ الموقع: «بالكمية» يُطفئ التكرار في نفس الحفظ
              (15, 'تبديل ← «بالكمية» مع إطفاء التكرار في نفس الحفظ ⇒ يُقبل',
                   format('UPDATE public.deals SET expiry_type = %L, daily_windows = NULL WHERE id = %L', 'stock', v_id||'-T'), 'ok', false),
              (16, 'إضافةُ تكرارٍ لعرضٍ «بالكمية» ⇒ يُرفض',
                   format('UPDATE public.deals SET daily_windows = %L::jsonb WHERE id = %L', v_on, v_id||'-S0'), v_no, false),
              (17, 'إضافةُ تكرارٍ مع تبديله إلى «بالأيام» في نفس الحفظ ⇒ يُقبل',
                   format('UPDATE public.deals SET daily_windows = %L::jsonb, expiry_type = %L, expires_in_minutes = 4320 WHERE id = %L',
                          v_on, 'duration', v_id||'-S0'), 'ok', false),
              -- حفظُ الموقع (upsert) لعرضٍ مكرَّرٍ صالح: إيقافُه وتجديدُه يمرّان
              (18, 'إيقافُ عرضٍ مكرَّرٍ «بالتاريخ» بحفظ الموقع (upsert) ⇒ يُقبل',
                   format(v_ups, 'paused', 'expiry_type', v_id||'-D'), 'ok', false),
              (19, 'صفٌّ قديمٌ مخالف: تعديلٌ لا يمسّ الحقلين ⇒ يُقبل (الحجزُ لا يُحرم)',
                   format('UPDATE public.deals SET item_name = %L WHERE id = %L', 'صفٌّ قديمٌ معدَّل', v_id||'-L'), 'ok', true),
              (20, 'صفٌّ قديمٌ مخالف: تصحيحُه إلى «بالأيام» ⇒ يُقبل',
                   format('UPDATE public.deals SET expiry_type = %L, expires_in_minutes = 4320 WHERE id = %L', 'duration', v_id||'-L'), 'ok', true),
              (21, 'حفظُ الموقع (upsert) يبدّل المكرَّرَ إلى «بالكمية» ⇒ يُرفض',
                   format(v_ups, 'paused', quote_literal('stock'), v_id||'-D'), v_no, false)
            ) AS c(n, label, cmd, expect, needs_super)
            ORDER BY n
        LOOP
            CONTINUE WHEN v_case.needs_super AND NOT v_super;
            BEGIN
                EXECUTE v_case.cmd;
                v_got := 'ok';
            EXCEPTION WHEN OTHERS THEN
                GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_hint = PG_EXCEPTION_HINT;
                v_got := v_state || ':' || COALESCE(NULLIF(v_hint, ''), '-');
            END;
            v_ran := v_ran + 1;
            IF v_got IS DISTINCT FROM v_case.expect THEN
                v_bad := v_bad || format('#%s %s — المتوقَّع %s والناتج %s', v_case.n, v_case.label, v_case.expect, v_got);
            END IF;
        END LOOP;

        -- #22 عقدُ الرسالة مع الموقع: لا اسمَ عمودٍ يُطلق إعادةَ المحاولة في
        -- `dealRepository.save`، وعبارةٌ يعرفها `publishError.ts` إن ضاع المفتاح
        BEGIN
            EXECUTE format(v_ins, v_id||'-M', v_store, 'متجرُ اختبار', 'اختبارُ التكرار', 'food', 'paused', v_now,
                           quote_literal('stock'), 'NULL', 'NULL', quote_literal(v_on)||'::jsonb');
            v_bad := v_bad || '#22 «بالكمية» + تكرار مرّ'::TEXT;
        EXCEPTION WHEN raise_exception THEN
            GET STACKED DIAGNOSTICS v_got = MESSAGE_TEXT;
            IF v_got ~* 'expiry_(type|date)|starts_at|column "(region|city)"' THEN
                v_bad := v_bad || ('#22 رسالةُ الرفض تحمل اسمَ عمودٍ يُطلق إعادةَ المحاولة في الموقع: ' || v_got)::TEXT;
            END IF;
            IF position('يعمل مع الانتهاء' IN v_got) = 0 THEN
                v_bad := v_bad || ('#22 رسالةُ الرفض تغيّرت فلن يتعرّفها الموقع: ' || v_got)::TEXT;
            END IF;
        END;
        v_ran := v_ran + 1;

        RAISE EXCEPTION USING ERRCODE = 'T1725', MESSAGE = 'v17.25: محوُ كتاباتِ الاختبار';
    EXCEPTION WHEN SQLSTATE 'T1725' THEN
        NULL;   -- مُحيت كلُّ كتابةٍ في الكتلة، والنتائجُ باقيةٌ في المتغيّرات
    END;

    SELECT count(*) INTO v_left FROM public.deals WHERE id LIKE 'TESTWD-%';
    IF v_left <> 0 THEN
        v_bad := v_bad || format('عروضٌ تجريبيّةٌ باقية: %s', v_left);
    END IF;
    -- 🪤 اختبارٌ يستطيع أن يجري صفرَ حالةٍ بصمت ليس اختباراً: العددُ يُشترط
    --    (ويُحسب في متغيّر: `CASE` داخل شرط `IF` يقطعه أوّلُ `THEN` فيه)
    v_want := CASE WHEN v_super THEN 22 ELSE 20 END;
    IF v_ran <> v_want THEN
        v_bad := v_bad || format('جرت %s حالةً من %s', v_ran, v_want);
    END IF;

    IF array_length(v_bad, 1) > 0 THEN
        RAISE EXCEPTION E'🔴 v17.25: الاختبارُ الذاتيّ فشل — لم يتغيّر شيء:\n❌ %', array_to_string(v_bad, E'\n❌ ');
    END IF;
    RAISE NOTICE '✅ الاختبارُ الذاتيّ: % حالةً كلُّها كما يُتوقَّع · صفرُ بقايا', v_ran;
END
$t$;

-- ⑥ تحقّقٌ يرفع استثناءً (جدولُ ✅/❌ وحده لا يُفشل psql)
DO $verify$
DECLARE v_def text; v_body text; v_left int;
BEGIN
    v_def := pg_get_functiondef('public.tr_guard_deal_daily_windows()'::regprocedure);
    -- تُجرَّد التعليقات قبل الفحص: حارسٌ يمسك تعليقَه ليس حارساً
    v_body := regexp_replace(v_def, '--[^\n]*', '', 'g');
    IF position('windows_need_days_or_date' IN v_body) = 0 THEN
        RAISE EXCEPTION '🔴 v17.25: المفتاحُ الجديد غيرُ موجودٍ في الدالّة الحيّة';
    END IF;
    IF v_body !~ 'expiry_type\s+IS\s+DISTINCT\s+FROM\s+''duration'''
       OR v_body !~ 'expiry_type\s+IS\s+DISTINCT\s+FROM\s+''date''' THEN
        RAISE EXCEPTION '🔴 v17.25: قائمةُ السماح (duration/date) غيرُ موجودة';
    END IF;
    IF v_body ~* '\mNOT\s+IN\M' THEN
        RAISE EXCEPTION '🔴 v17.25: «NOT IN» في الحارس — يُمرّر NULL';
    END IF;
    IF position('bad_daily_windows' IN v_body) = 0
       OR position('taki_valid_daily_windows' IN v_body) = 0 THEN
        RAISE EXCEPTION '🔴 v17.25: مدقّقُ الشكل سقط من الحارس';
    END IF;
    IF v_body !~ 'daily_windows\s+IS\s+NOT\s+DISTINCT\s+FROM\s+OLD\.daily_windows'
       OR v_body !~ 'expiry_type\s+IS\s+NOT\s+DISTINCT\s+FROM\s+OLD\.expiry_type' THEN
        RAISE EXCEPTION '🔴 v17.25: الخروجُ المبكّر على الحقلين معاً سقط';
    END IF;
    SELECT count(*) INTO v_left FROM public.deals WHERE id LIKE 'TESTWD-%';
    IF v_left <> 0 THEN
        RAISE EXCEPTION '🔴 v17.25: عروضٌ تجريبيّةٌ باقية: %', v_left;
    END IF;
    SELECT count(*) INTO v_left
      FROM public.deals
     WHERE COALESCE((daily_windows->>'enabled')::boolean, false)
       AND expiry_type IS DISTINCT FROM 'duration'
       AND expiry_type IS DISTINCT FROM 'date';
    IF v_left <> 0 THEN
        RAISE EXCEPTION '🔴 v17.25: عروضٌ تخالف القاعدةَ قبل الالتزام: %', v_left;
    END IF;
    RAISE NOTICE '✅ الحارسُ الحيّ: قائمةُ سماح · مدقّقُ الشكل أوّلاً · خروجٌ مبكّرٌ على الحقلين · صفرُ بقايا · صفرُ مخالف';
END
$verify$;

-- ⑦ النتيجة — أوّلُ سطرٍ اسمُ الخادم. داخل المعاملة (v17.34b): لا جملةَ بعد التثبيت. جملةٌ تفشل بعده تُخرج psql بحالة
--    «خطأٌ في السكربت» والهجرةُ ثابتة — وأداةُ النشر تقول عن تلك الحالة «رُفضت ولم تُبقِ أثراً».
SELECT 'الخادم' AS "البند",
       COALESCE(host(inet_server_addr()), 'محلّي/مقبس') || ' · ' || current_database()
       || ' · PostgreSQL ' || current_setting('server_version') AS "الحالة"
UNION ALL
SELECT 'ليس مختبرَ طوكيو',
       CASE WHEN obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382'
            THEN '❌' ELSE '✅' END
UNION ALL
SELECT 'الحارس يرفض «بالكمية» و«بالساعات» وبلا نوع',
       CASE WHEN position('windows_need_days_or_date' IN
                 pg_get_functiondef('public.tr_guard_deal_daily_windows()'::regprocedure)) > 0
            THEN '✅' ELSE '❌' END
UNION ALL
SELECT 'عروضٌ بتكرارٍ مع «بالأيام»/«بالتاريخ»',
       'ℹ️ ' || count(*)::text
  FROM public.deals
 WHERE COALESCE((daily_windows->>'enabled')::boolean, false)
   AND expiry_type IN ('duration', 'date')
UNION ALL
SELECT 'عروضٌ بتكرارٍ مع غيرهما (يجب أن تكون صفراً)',
       CASE WHEN count(*) = 0 THEN '✅ 0' ELSE '❌ ' || count(*)::text END
  FROM public.deals
 WHERE COALESCE((daily_windows->>'enabled')::boolean, false)
   AND expiry_type IS DISTINCT FROM 'duration'
   AND expiry_type IS DISTINCT FROM 'date';

COMMIT;
