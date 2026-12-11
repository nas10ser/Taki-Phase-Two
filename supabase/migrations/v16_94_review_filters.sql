-- ═══════════════════════════════════════════════════════════════════════════
-- v16.94 — المرشِّحاتُ الثلاثة على التعليقات (أمرُ ناصر: «سوِّ الفلتر الثلاثة كلها»)
-- ═══════════════════════════════════════════════════════════════════════════
--   ① الترتيب:  الأحدث · الأعلى تقييماً · الأكثر إفادة (عددُ الإعجاب بالتعليق)
--   ② النجوم:   الكلّ · ٥ · ٤ وأعلى · ٣ وأقلّ
--   ③ البحث:    في نصّ التعليق واسمِ المنتج، بتطبيعٍ عربيّ
--
-- 🪤 **ولا يُضاف مُعاملٌ بـCREATE OR REPLACE**: التوقيعُ يتغيّر فتُنشأ نسخةٌ
--    ثانية، فيصير النداءُ بأربعة مُعاملاتٍ ملتبساً بين الاثنتين
--    («function is not unique») — وهو ما أسكت البوتين في v14.25. فتُسقط
--    القديمةُ أوّلاً، والجديدةُ **كلُّ مُعاملاتها الجديدة بقيمٍ افتراضيّة**
--    فيبقى نداءُ العميل القديم (أربعةُ مُعاملات) عاملاً حتى تصله النشرة.
--
-- 🪤 والترقيمُ **مفتاحيٌّ لا بإزاحة**: «لا شيء يسقط» قاعدةٌ في هذا المشروع
--    (٦٤٧ إشعاراً كانت غيرَ مرئيّة). والإزاحةُ تُسقط صفوفاً كلّما كُتب تعليقٌ
--    جديدٌ أثناء التصفّح. فالمؤشّرُ يحمل **قيمةَ مفتاح الفرز** أيضاً
--    (`p_cursor_num`)، والمقارنةُ صفّيّةٌ `(a,b,c) < (x,y,z)`.
--
-- 🔴 **والعدّادُ لا يتبع البحث** (درسُ v16.31): «نشطة (٧)» كانت تصير «(١)»
--    لمجرّد أن التاجر يكتب حرفاً، فتبدّلت أرقامُه أمام عينه. فيُرجَع عدّادان:
--    `total` للمرشَّح (منطقُ «المزيد» و«لا نتيجة») و`total_all` بلا ترشيح
--    (العدّادُ في الترويسة).
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') LIKE '%TAKI_LAB_TOKYO%' THEN
        RAISE EXCEPTION 'TAKI: هذه هجرةُ إنتاج — ومُنع تنفيذُها على مختبر طوكيو.';
    END IF;
END
$guard$;

DROP FUNCTION IF EXISTS public.browse_store_ratings(text, timestamptz, text, integer);

CREATE OR REPLACE FUNCTION public.browse_store_ratings(
    p_store_id   text,
    p_cursor_at  timestamptz DEFAULT NULL,
    p_cursor_id  text        DEFAULT NULL,
    p_limit      integer     DEFAULT 10,
    p_sort       text        DEFAULT 'new',      -- new | highest | helpful
    p_min_score  integer     DEFAULT NULL,
    p_max_score  integer     DEFAULT NULL,
    p_query      text        DEFAULT NULL,
    p_cursor_num integer     DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_lim   int  := GREATEST(1, LEAST(50, COALESCE(p_limit, 10)));
  v_me    text := (SELECT auth.uid())::text;
  v_sort  text := CASE WHEN p_sort IN ('new','highest','helpful') THEN p_sort ELSE 'new' END;
  v_min   int  := CASE WHEN p_min_score BETWEEN 1 AND 5 THEN p_min_score ELSE NULL END;
  v_max   int  := CASE WHEN p_max_score BETWEEN 1 AND 5 THEN p_max_score ELSE NULL END;
  -- 🪤 التطبيعُ ينزع الحركاتَ ويوحّد ة/ه، ويحوّل الشرطةَ **مسافة** — فالمقارنةُ
  --    تُنزع منها الفواصلُ من الطرفين معاً، وإلّا فشل البحثُ على أشيعِ ما يكتبه
  --    بشرٌ (درسُ v16.28 مع رقم الفاتورة).
  v_q     text := NULLIF(replace(public.taki_norm(COALESCE(p_query,'')), ' ', ''), '');
  v_rows jsonb; v_more boolean := false; v_total int; v_total_all int;
BEGIN
  IF p_store_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'STORE_REQUIRED');
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.ord_num DESC, r.created_at DESC, r.id DESC), '[]'::jsonb)
    INTO v_rows
  FROM (
    -- v15.79 — أعمدةٌ مُسمّاةٌ لا `rt.*`: أيُّ عمودٍ جديدٍ على `ratings`
    -- لا يُنشر من تلقاء نفسه بعد اليوم.
    SELECT rt.id, rt.deal_id, rt.store_id, rt.user_name, rt.score, rt.comment,
           rt.created_at, rt.reply, rt.replied_at, rt.like_count,
           (v_me IS NOT NULL AND rt.user_id = v_me)                            AS is_mine,
           (v_me IS NOT NULL AND v_me = ANY(COALESCE(rt.liked_by, '{}'::text[]))) AS liked_by_me,
           d.item_name,
           CASE v_sort WHEN 'highest' THEN rt.score
                       WHEN 'helpful' THEN rt.like_count
                       ELSE 0 END                                              AS ord_num
    FROM public.ratings rt
    JOIN public.deals d ON d.id = rt.deal_id
    WHERE d.store_id = p_store_id
      AND rt.deleted_at IS NULL
      AND (v_min IS NULL OR rt.score >= v_min)
      AND (v_max IS NULL OR rt.score <= v_max)
      AND (v_q IS NULL
           OR replace(public.taki_norm(COALESCE(rt.comment,'')), ' ', '')   LIKE '%' || v_q || '%'
           OR replace(public.taki_norm(COALESCE(d.item_name,'')), ' ', '')  LIKE '%' || v_q || '%')
      AND (p_cursor_at IS NULL
           OR (CASE v_sort
                 WHEN 'highest' THEN ROW(rt.score,      rt.created_at, rt.id)
                 WHEN 'helpful' THEN ROW(rt.like_count, rt.created_at, rt.id)
                 ELSE                ROW(0,             rt.created_at, rt.id)
               END)
              < (CASE v_sort
                   WHEN 'new' THEN ROW(0, p_cursor_at, p_cursor_id)
                   ELSE            ROW(COALESCE(p_cursor_num, 0), p_cursor_at, p_cursor_id)
                 END))
    ORDER BY ord_num DESC, rt.created_at DESC, rt.id DESC
    LIMIT v_lim + 1
  ) r;

  IF jsonb_array_length(v_rows) > v_lim THEN
    v_more := true;
    v_rows := (SELECT jsonb_agg(e) FROM (SELECT e FROM jsonb_array_elements(v_rows) e LIMIT v_lim) s);
  END IF;

  -- العدُّ المرشَّح: منطقُ «المزيد» و«لا نتيجة تطابق بحثك»
  SELECT count(*) INTO v_total
  FROM public.ratings rt JOIN public.deals d ON d.id = rt.deal_id
  WHERE d.store_id = p_store_id AND rt.deleted_at IS NULL
    AND (v_min IS NULL OR rt.score >= v_min)
    AND (v_max IS NULL OR rt.score <= v_max)
    AND (v_q IS NULL
         OR replace(public.taki_norm(COALESCE(rt.comment,'')), ' ', '')  LIKE '%' || v_q || '%'
         OR replace(public.taki_norm(COALESCE(d.item_name,'')), ' ', '') LIKE '%' || v_q || '%');

  -- والعدُّ الكامل: عدّادُ الترويسة لا يتبدّل لأن أحداً يكتب حرفاً
  SELECT count(*) INTO v_total_all
  FROM public.ratings rt JOIN public.deals d ON d.id = rt.deal_id
  WHERE d.store_id = p_store_id AND rt.deleted_at IS NULL;

  RETURN jsonb_build_object('ok', true, 'rows', COALESCE(v_rows,'[]'::jsonb),
                            'has_more', v_more, 'total', v_total, 'total_all', v_total_all);
END
$function$;

COMMENT ON FUNCTION public.browse_store_ratings(text, timestamptz, text, integer, text, integer, integer, text, integer) IS
'v16.94 — تعليقاتُ المتجر صفحةً صفحة، مع ترتيبٍ ومرشّحِ نجومٍ وبحثٍ نصّيّ. الترقيمُ مفتاحيٌّ يحمل قيمةَ مفتاح الفرز، و`total_all` عدّادٌ لا يتبع البحث.';

DO $verify$
DECLARE n int; d jsonb;
BEGIN
    SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace nm ON nm.oid=p.pronamespace
     WHERE nm.nspname='public' AND p.proname='browse_store_ratings';
    IF n <> 1 THEN RAISE EXCEPTION 'TAKI: نسخُ browse_store_ratings = % (المتوقَّع ١ — وإلّا التبس النداء)', n; END IF;

    -- نداءُ العميل القديم (أربعةُ مُعاملات) ما زال يعمل
    d := public.browse_store_ratings('لا-يوجد-متجر', NULL, NULL, 10);
    IF (d->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'TAKI: النداءُ الرباعيُّ سقط: %', d; END IF;
    IF d->'total_all' IS NULL THEN RAISE EXCEPTION 'TAKI: total_all غائب — عدّادُ الترويسة سيتبع البحث'; END IF;

    -- ترتيبٌ مجهول يرتدّ إلى «الأحدث» بدل أن ينفجر
    d := public.browse_store_ratings('لا-يوجد-متجر', NULL, NULL, 10, 'لا-يوجد', NULL, NULL, NULL, NULL);
    IF (d->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'TAKI: ترتيبٌ مجهولٌ أسقط الدالّة: %', d; END IF;
END
$verify$;

SELECT 'الخادم' AS "البند",
    COALESCE(obj_description('public'::regnamespace,'pg_namespace'),
             'بلا وسمِ مختبر ⇒ الإنتاج (جدة)') AS "القيمة"
UNION ALL SELECT 'نسخُ browse_store_ratings',
    (SELECT count(*)::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname='browse_store_ratings')
UNION ALL SELECT 'مُعاملاتها',
    (SELECT pg_get_function_identity_arguments(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname='browse_store_ratings');
