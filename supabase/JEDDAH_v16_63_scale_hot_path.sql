-- ═══════════════════════════════════════════════════════════════════════════
-- JEDDAH_v16_63_scale_hot_path.sql
-- مسارُ الحجز الساخن: ثلاثةُ عيوبٍ تكبر مع الحمل (أمرُ ناصر، ٣٠ نوفمبر ٢٠٢٦)
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 حارسُ المختبر أوّلاً — هجرةٌ تُطبَّق على طوكيو ليست مُطبَّقة (درسُ ٢٢ أغسطس).
--
-- ① **عدٌّ تربيعيّ داخل القفل.** `_taki_sync_deal_bookings_count` كانت تُعيد
--    عدَّ **كلّ** حجوزات العرض من الصفر عند كلّ كتابة، ثمّ تكتب `deals` —
--    وهي نفسُ الصفّ الذي يقفله `adjust_deal_quantity`. فبيعُ k وحدةً يكلّف
--    ‎~k²/2 زيارةَ صفّ، وكلُّها **داخل قفل العرض**. ومعها كتابةُ `deals`
--    بهويّة نسخٍ FULL ⇒ صفٌّ كاملٌ في WAL (ومعه مصفوفةُ الصور) يفكّه
--    الريل‑تايم ويبثّه — عند **كلّ** حجز.
--    ⇒ فرقٌ تزايديّ (‎+1/-1/0)، **ولا تُكتب `deals` إطلاقاً حين الفرقُ صفر**.
--
-- ② **إعادةُ بناء الفروع عند كلّ حجز.** `tr_deal_branches_sync` يفرّع على
--    `UPDATE OF … status, quantity`، و`quantity` تنقص مع كلّ حجز — فيُعاد
--    بناءُ `deal_branches` (DELETE + INSERT بوصلتين) بلا أيّ تغيّرٍ فيها.
--    وهو فخُّ `UPDATE OF <col>` الموثَّق: يفرّع على **قائمة أعمدة الجملة** لا
--    على ما تغيّر فعلاً.
--    🪤 وقُرئ `_taki_rebuild_deal_branches` سطراً سطراً: مخرجُها يعتمد على
--       `locations · loc_qty_mode · location_id · map_lat · map_lng · region ·
--       city · custom_location_name · status` — و**لا يقرأ `d.quantity`
--       إطلاقاً** (كمّيةُ الفرع تأتي من `e->>'quantity'` داخل `locations`).
--       فخروجٌ مبكّرٌ حين لا يتغيّر أيٌّ من تلك التسعة **لا يمكن** أن يغيّر صفّاً.
--
-- ③ **ضغطُ WAL مُطفأ** و`deals`/`bookings`/`notifications`/`users` كلُّها
--    REPLICA IDENTITY FULL ⇒ كلُّ تحديثٍ يكتب الصفَّ القديم **كاملاً**.
--    و`wal_compression` سياقُه `superuser` (إعادةُ تحميلٍ لا إعادةُ تشغيل)،
--    و`lz4` مُضمَّنٌ في هذه النسخة. و`lz4` لا `zstd`: نواةٌ واحدة، والمطلوب
--    أقلُّ معالجٍ لا أعلى نسبةِ ضغط.
--    🪤 ولا تُخفَّض هويّةُ النسخ إلى DEFAULT هرباً من ذلك — قِيس ورُفض سابقاً:
--       يسقط حينها **كلُّ حدثِ حذفٍ** عن الاشتراكات المرشَّحة (`user_id=eq…`).

DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION 'STOP: هذه قاعدةُ المختبر (طوكيو). الهجراتُ تُعتمد على جدّة وحدها.';
  END IF;
END $guard$;


-- ═══ ① العدُّ التزايديّ ═══════════════════════════════════════════════════
-- المشغّلُ يبقى كما هو: AFTER INSERT OR DELETE OR UPDATE OF status, deal_id.
-- 🪤 و`deal_id` نفسُه قد يتغيّر في UPDATE — فتُحسب المساهمةُ القديمة على
--    العرض القديم والجديدةُ على الجديد، لا فرقٌ واحدٌ على صفٍّ واحد.
CREATE OR REPLACE FUNCTION public._taki_sync_deal_bookings_count()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_old_deal text;
  v_new_deal text;
  v_old_cnt  int := 0;   -- مساهمةُ الصفّ قبل التغيير (0 أو 1)
  v_new_cnt  int := 0;   -- ومساهمتُه بعده
BEGIN
  IF TG_OP <> 'INSERT' THEN
    v_old_deal := OLD.deal_id;
    IF OLD.status IS DISTINCT FROM 'cancelled' THEN v_old_cnt := 1; END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    v_new_deal := NEW.deal_id;
    IF NEW.status IS DISTINCT FROM 'cancelled' THEN v_new_cnt := 1; END IF;
  END IF;

  IF v_old_deal IS NOT DISTINCT FROM v_new_deal THEN
    -- نفسُ العرض: فرقٌ واحد. و**صفرٌ ⇒ لا كتابةَ أصلاً** — وهو الحالةُ
    -- الغالبة (تأكيدٌ أو إتمامٌ لا يغيّران كونَ الحجز غيرَ ملغى).
    IF v_new_cnt - v_old_cnt <> 0 AND v_new_deal IS NOT NULL THEN
      UPDATE public.deals
         SET bookings_count = GREATEST(0, COALESCE(bookings_count, 0) + (v_new_cnt - v_old_cnt))
       WHERE id = v_new_deal;
    END IF;
  ELSE
    IF v_old_cnt <> 0 AND v_old_deal IS NOT NULL THEN
      UPDATE public.deals
         SET bookings_count = GREATEST(0, COALESCE(bookings_count, 0) - v_old_cnt)
       WHERE id = v_old_deal;
    END IF;
    IF v_new_cnt <> 0 AND v_new_deal IS NOT NULL THEN
      UPDATE public.deals
         SET bookings_count = GREATEST(0, COALESCE(bookings_count, 0) + v_new_cnt)
       WHERE id = v_new_deal;
    END IF;
  END IF;

  RETURN NULL;
END
$function$;


-- ═══ ② خروجٌ مبكّرٌ من إعادة بناء الفروع ═══════════════════════════════════
-- 🪤 التسعةُ أدناه هي **كلُّ** ما يقرؤه `_taki_rebuild_deal_branches`. وأيُّ
--    عمودٍ يُضاف إليها مستقبلاً يجب أن يُضاف هنا — وحارسُ التحقّق أدناه يقارن
--    القائمتين فيصرخ إن انحرفتا.
CREATE OR REPLACE FUNCTION public._taki_deal_branches_sync()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.deal_branches WHERE deal_id = OLD.id;
    RETURN NULL;
  END IF;

  -- v16.63 — لا يُعاد البناءُ إن لم يتغيّر مُدخَلٌ واحدٌ من مُدخلاته.
  IF TG_OP = 'UPDATE'
     AND NEW.locations            IS NOT DISTINCT FROM OLD.locations
     AND NEW.loc_qty_mode         IS NOT DISTINCT FROM OLD.loc_qty_mode
     AND NEW.location_id          IS NOT DISTINCT FROM OLD.location_id
     AND NEW.map_lat              IS NOT DISTINCT FROM OLD.map_lat
     AND NEW.map_lng              IS NOT DISTINCT FROM OLD.map_lng
     AND NEW.region               IS NOT DISTINCT FROM OLD.region
     AND NEW.city                 IS NOT DISTINCT FROM OLD.city
     AND NEW.custom_location_name IS NOT DISTINCT FROM OLD.custom_location_name
     AND NEW.status               IS NOT DISTINCT FROM OLD.status
  THEN
    RETURN NULL;
  END IF;

  PERFORM public._taki_rebuild_deal_branches(NEW.id);
  RETURN NULL;
END
$function$;


-- ═══ إصلاحُ العدّادات القائمة مرّةً واحدة ═══════════════════════════════════
-- 🪤 بعد التحوّل إلى الفرق، أيُّ انحرافٍ قديمٍ يبقى إلى الأبد — فيُصحَّح الآن.
UPDATE public.deals d
   SET bookings_count = COALESCE((SELECT count(*) FROM public.bookings b
                                   WHERE b.deal_id = d.id AND b.status <> 'cancelled'), 0)
 WHERE COALESCE(d.bookings_count, 0) IS DISTINCT FROM
       COALESCE((SELECT count(*) FROM public.bookings b
                  WHERE b.deal_id = d.id AND b.status <> 'cancelled'), 0);


-- ③ ضغطُ WAL خرج إلى `JEDDAH_v16_63b_wal_compression.sql`:
--    `ALTER SYSTEM` **لا يعمل داخل معاملة**، وهذا الملفُّ يُجرَّب أوّلاً
--    بـBEGIN/ROLLBACK على الإنتاج. فصلُهما يُبقي التجربةَ ممكنة.


-- ═══ التحقّق: كلُّ فحصٍ يرفع استثناءً — جدولُ ✅/❌ وحده لا يُفشل psql ═══
DO $verify$
DECLARE
  v_def  text;
  v_bad  int;
  v_cols text[] := ARRAY['locations','loc_qty_mode','location_id','map_lat','map_lng',
                         'region','city','custom_location_name','status'];
  v_c    text;
BEGIN
  -- ① لم يعد فيها عدٌّ كامل.
  SELECT pg_get_functiondef(p.oid) INTO v_def FROM pg_proc p
    JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='_taki_sync_deal_bookings_count';
  IF v_def IS NULL THEN RAISE EXCEPTION 'FAIL: دالّةُ العدّ غابت.'; END IF;
  IF position('SELECT count(*) FROM public.bookings' IN v_def) > 0 THEN
    RAISE EXCEPTION 'FAIL: العدُّ الكاملُ ما زال داخل المشغّل.';
  END IF;
  IF position('GREATEST(0' IN v_def) = 0 THEN
    RAISE EXCEPTION 'FAIL: لا حارسَ ضدّ السالب في العدّاد.';
  END IF;

  -- ② الخروجُ المبكّر موجود، ويذكر كلَّ عمودٍ تقرؤه دالّةُ البناء.
  SELECT pg_get_functiondef(p.oid) INTO v_def FROM pg_proc p
    JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='_taki_deal_branches_sync';
  FOREACH v_c IN ARRAY v_cols LOOP
    IF position('NEW.'||v_c||' ' IN v_def) = 0 THEN
      RAISE EXCEPTION 'FAIL: الخروجُ المبكّر لا يفحص العمود «%» — تغيّرُه سيضيع.', v_c;
    END IF;
  END LOOP;
  -- 🪤 و`quantity` يجب ألّا تكون في الحارس: هي سببُ العيب لا من مُدخلاته.
  IF position('NEW.quantity ' IN v_def) > 0 THEN
    RAISE EXCEPTION 'FAIL: الحارسُ يفحص quantity — فيُعاد البناءُ عند كلّ حجزٍ كما كان.';
  END IF;

  -- ③ العدّاداتُ كلُّها مطابقةٌ للعدّ الحقيقيّ بعد الإصلاح.
  SELECT count(*) INTO v_bad
    FROM public.deals d
    LEFT JOIN LATERAL (SELECT count(*)::int AS n FROM public.bookings b
                        WHERE b.deal_id = d.id AND b.status <> 'cancelled') c ON TRUE
   WHERE COALESCE(d.bookings_count,0) IS DISTINCT FROM COALESCE(c.n,0);
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'FAIL: % عرضاً عدّادُه لا يطابق العدَّ الحقيقيّ.', v_bad;
  END IF;

  RAISE NOTICE '✅ مسارُ الحجز: عدٌّ تزايديّ · ولا إعادةَ بناءِ فروعٍ بلا تغيّر.';
END $verify$;

SELECT 'عروضٌ بعدّادٍ خاطئ' AS k,
  (SELECT count(*)::text FROM public.deals d
     LEFT JOIN LATERAL (SELECT count(*)::int AS n FROM public.bookings b
                         WHERE b.deal_id = d.id AND b.status <> 'cancelled') c ON TRUE
    WHERE COALESCE(d.bookings_count,0) IS DISTINCT FROM COALESCE(c.n,0));
