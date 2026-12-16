-- ═══════════════════════════════════════════════════════════════════════════
-- v17.18 — **هويّةُ المالك وصورةُ السجل** مع طلب توثيق السجل التجاريّ
-- ═══════════════════════════════════════════════════════════════════════════
-- أمرُ ناصر: «أضِف رقمَ السجل المدنيّ للتحقّق من السجل التجاريّ عند تسجيله،
-- بالإضافة إلى صورةٍ من السجل، وتُحفظ في لوحة الأدمن — على أن تكون الصورةُ
-- المرفوعةُ **صغيرةً** كالمواقع العالميّة فلا تأكل مساحةَ الخادم».
--
-- 🪤 **ولا تُمسّ `merchant_submit_verification`**: هي دالّةٌ كبيرةٌ حيّة،
--    و`CREATE OR REPLACE` بمعاملٍ جديد **يُنشئ حِملاً ثانياً** فيصير النداءُ
--    ملتبساً ويصمت المنادي (درس v14.25). فالمرفقُ يُربط بدالّةٍ صغيرةٍ
--    مستقلّة بعد التقديم — نفسُ نمط الشكاوى المُثبَت (إنشاء ⇐ رفع ⇐ ربط).
--
-- 🪤 و**الهويّةُ ليست رقمَ المنشأة**: `cr_national` عمودٌ قائمٌ معناه الرقمُ
--    الوطنيُّ الموحّد (سلسلة ٧٠٠) يأتي من واثق. وهذا عمودٌ آخرُ تماماً:
--    هويّةُ **المالك** (١٠ أرقام تبدأ بـ١ أو ٢).
-- ═══════════════════════════════════════════════════════════════════════════

DO $$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION 'هذه هجرةُ إنتاج — رُفض التنفيذُ على المختبر (طوكيو).';
    END IF;
END $$;

-- ── ① العمودان ─────────────────────────────────────────────────────────────
ALTER TABLE public.store_verifications
    ADD COLUMN IF NOT EXISTS owner_nid  text,
    ADD COLUMN IF NOT EXISTS doc_path   text;

COMMENT ON COLUMN public.store_verifications.owner_nid IS
  'هويّةُ **المالك** (وطنيّة ١… أو إقامة ٢…) للتحقّق من ملكيّة السجل. ليست cr_national (رقمُ المنشأة ٧٠٠).';
COMMENT ON COLUMN public.store_verifications.doc_path IS
  'مسارُ صورة السجل في مستودع `verifications` الخاصّ — `<store_id>/<ver_id>/<uuid>.jpg`.';

ALTER TABLE public.store_verifications DROP CONSTRAINT IF EXISTS store_verifications_owner_nid_chk;
ALTER TABLE public.store_verifications
    ADD CONSTRAINT store_verifications_owner_nid_chk
    CHECK (owner_nid IS NULL OR owner_nid ~ '^[12][0-9]{9}$');

-- ── ② المستودع: خاصٌّ وصغير ────────────────────────────────────────────────
-- 🔴 السقفُ ٢ م.ب **حدٌّ أعلى للطوارئ لا هدف**: الواجهةُ تضغط قبل الرفع
--    فيخرج المستندُ بمئات الكيلوبايتات. والسقفُ يُقاس **بعد** الضغط لا قبله
--    (درس v14.72)، فصورةُ هاتفٍ ٨ م.ب تمرّ لأنها تصل مضغوطة.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('verifications', 'verifications', false, 2097152,
        ARRAY['image/jpeg','image/png','image/webp','application/pdf'])
ON CONFLICT (id) DO UPDATE
   SET public = false, file_size_limit = 2097152,
       allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','application/pdf'];

-- ── ③ السياسات: يكتب في مجلّده، ويقرأ هو أو الأدمن ─────────────────────────
DROP POLICY IF EXISTS verif_docs_write ON storage.objects;
DROP POLICY IF EXISTS verif_docs_read  ON storage.objects;
DROP POLICY IF EXISTS verif_docs_del   ON storage.objects;

-- 🪤 المسارُ جزءٌ من الحماية لا تنظيمٌ فقط: أوّلُ مقطعٍ هو معرّفُ المتجر،
--    والرفضُ يقع **عند الرفع** لا عند القراءة. و`name !~ '\.\.'` يمنع الخروج.
CREATE POLICY verif_docs_write ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'verifications'
    AND split_part(name, '/', 1) = (auth.uid())::text
    AND owner = auth.uid()
    AND name !~ '\.\.'
);

CREATE POLICY verif_docs_read ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'verifications'
    AND (split_part(name, '/', 1) = (auth.uid())::text
         OR public.taki_admin_perm('tab_verification'))
);

CREATE POLICY verif_docs_del ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'verifications'
    AND split_part(name, '/', 1) = (auth.uid())::text
);

-- ── ④ الربط: دالّةٌ صغيرةٌ مستقلّة ─────────────────────────────────────────
DROP FUNCTION IF EXISTS public.merchant_set_verification_doc(text, text);

CREATE FUNCTION public.merchant_set_verification_doc(p_owner_nid text, p_doc_path text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_uid text; v_id text; v_status text;
BEGIN
    v_uid := (SELECT auth.uid())::text;
    IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED'); END IF;

    IF p_owner_nid IS NULL OR p_owner_nid !~ '^[12][0-9]{9}$' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'NID_INVALID');
    END IF;

    -- 🪤 والمسارُ يُفحص هنا أيضاً لا في التخزين وحده: الربطُ يكتب في جدولٍ
    --    آخر، فمسارٌ لمتجرٍ غيره يُسرّب مستنداً عند أوّل عرضٍ للأدمن.
    IF p_doc_path IS NULL OR split_part(p_doc_path, '/', 1) <> v_uid OR p_doc_path ~ '\.\.' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'PATH_INVALID');
    END IF;

    SELECT id, status INTO v_id, v_status
      FROM public.store_verifications
     WHERE store_id = v_uid
     ORDER BY submitted_at DESC NULLS LAST
     LIMIT 1;

    IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'NO_REQUEST'); END IF;
    -- 🔴 ولا يُعدَّل طلبٌ بُتَّ فيه: تغييرُ مستندٍ بعد القبول يُفرغ القرار من معناه.
    IF v_status NOT IN ('submitted', 'draft') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'NOT_OPEN');
    END IF;

    UPDATE public.store_verifications
       SET owner_nid = p_owner_nid, doc_path = p_doc_path
     WHERE id = v_id;

    RETURN jsonb_build_object('ok', true, 'id', v_id);
END
$fn$;

REVOKE ALL ON FUNCTION public.merchant_set_verification_doc(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merchant_set_verification_doc(text, text) TO authenticated;

-- ── التحقّق: يُقاس المُخرَج لا النيّة ───────────────────────────────────────
DO $$
DECLARE v_n int; v_bucket record;
BEGIN
    SELECT count(*) INTO v_n FROM information_schema.columns
     WHERE table_schema='public' AND table_name='store_verifications'
       AND column_name IN ('owner_nid','doc_path');
    IF v_n <> 2 THEN RAISE EXCEPTION 'العمودان غيرُ مكتملين (%).', v_n; END IF;

    SELECT * INTO v_bucket FROM storage.buckets WHERE id='verifications';
    IF v_bucket IS NULL THEN RAISE EXCEPTION 'المستودعُ لم يُنشأ.'; END IF;
    IF v_bucket.public THEN RAISE EXCEPTION 'المستودعُ عامّ — مستنداتُ هويّةٍ لا تُنشر.'; END IF;
    IF COALESCE(v_bucket.file_size_limit, 0) > 2097152 THEN
        RAISE EXCEPTION 'سقفُ المستودع أكبرُ من ٢ م.ب (%).', v_bucket.file_size_limit;
    END IF;

    -- 🪤 ووجودُ القيد ليس إثباتاً أنه يمنع — يُجرَّب.
    BEGIN
        PERFORM 1 FROM public.store_verifications LIMIT 0;
        INSERT INTO public.store_verifications (id, store_id, doc_kind, doc_number, owner_nid)
        VALUES ('__chk__', '__chk__', 'cr', '1', '9999999999');
        RAISE EXCEPTION 'هويّةٌ غيرُ صالحةٍ قُبلت — القيدُ لا يمنع.';
    EXCEPTION
        WHEN check_violation THEN NULL;         -- المطلوب
        WHEN foreign_key_violation THEN
            RAISE EXCEPTION 'سقط على مفتاحٍ أجنبيٍّ قبل القيد — لم يُختبر المنع.';
        WHEN unique_violation THEN
            RAISE EXCEPTION 'تعارضُ مفتاح — لم يُختبر المنع.';
    END;

    IF to_regprocedure('public.merchant_set_verification_doc(text,text)') IS NULL THEN
        RAISE EXCEPTION 'الدالّةُ لم تُنشأ.';
    END IF;

    RAISE NOTICE '✅ العمودان · المستودعُ الخاصُّ (٢ م.ب) · ثلاثُ سياسات · والدالّة — والقيدُ يرفض هويّةً غيرَ صالحة.';
END $$;
