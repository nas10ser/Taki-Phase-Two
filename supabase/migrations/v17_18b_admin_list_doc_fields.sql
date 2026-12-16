-- ═══════════════════════════════════════════════════════════════════════════
-- v17.18ب — طابورُ الأدمن يُرجع هويّةَ المالك ومسارَ صورة السجل
-- ═══════════════════════════════════════════════════════════════════════════
-- 🪤 **أُعيد بناؤها من نصّها الحيّ** () بإضافة حقلين
--    اثنين — لا من نسخةٍ مكتوبةٍ في هجرةٍ قديمة، وإلّا ضاع كلُّ تعديلٍ لاحقٍ
--    لا نعلم به. (نفسُ قاعدة إعادة بناء سياسات RLS في v14.38.)
-- 🪤 والتوقيعُ **لم يتغيّر**:  بمعاملٍ جديد يُنشئ حِملاً
--    ثانياً فيصير النداءُ ملتبساً ويصمت المنادي (درس v14.25).

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION 'هجرةُ إنتاج — رُفض التنفيذُ على المختبر.';
    END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.admin_list_verifications(p_status text DEFAULT 'submitted'::text, p_limit integer DEFAULT 50, p_cursor timestamp with time zone DEFAULT NULL::timestamp with time zone, p_q text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_rows jsonb;
  -- v16.30 — مفتاحُ المعرّفات (رقمُ السجلّ · الجوّال) ومفتاحُ الأسماء، كلٌّ لبابه.
  v_key  text := public.taki_search_key(p_q);
  v_name text := NULLIF(public.taki_norm(COALESCE(p_q, '')), '');
BEGIN
  IF NOT public.taki_admin_perm('tab_verification') THEN
    RAISE EXCEPTION 'غير مصرّح' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_agg(x ORDER BY (x->>'submitted_at') DESC) INTO v_rows FROM (
    SELECT jsonb_build_object(
      'id', v.id, 'store_id', v.store_id, 'shop', u.shop, 'owner_name', u.name,
      'owner_phone', u.phone, 'owner_email', u.email,
      'doc_kind', v.doc_kind, 'doc_number', v.doc_number, 'claimed_name', v.claimed_name,
      'legal_name', v.legal_name, 'doc_expiry', v.doc_expiry, 'status', v.status,
      'reject_code', v.reject_code, 'admin_note', v.admin_note,
      'submitted_at', v.submitted_at, 'decided_at', v.decided_at,
             'owner_nid',  v.owner_nid,
             'doc_path',   v.doc_path,
      'dup_number', EXISTS (SELECT 1 FROM public.store_verifications d
                             WHERE d.id <> v.id AND d.status IN ('submitted','approved')
                               AND d.doc_kind = v.doc_kind
                               AND lower(btrim(d.doc_number)) = lower(btrim(v.doc_number))),
      'name_matches', (public.taki_norm(COALESCE(v.claimed_name,'')) = public.taki_norm(COALESCE(u.shop,'')))
    ) AS x
      FROM public.store_verifications v JOIN public.users u ON u.id = v.store_id
     WHERE (p_status IS NULL OR v.status = p_status)
       AND (p_cursor IS NULL OR v.submitted_at < p_cursor)
       AND (
         (v_key IS NULL AND v_name IS NULL)
         OR (v_key IS NOT NULL AND public.taki_search_key(v.doc_number) LIKE '%' || v_key || '%')
         OR (v_key IS NOT NULL AND public.taki_search_key(u.phone)      LIKE '%' || v_key || '%')
         OR (v_name IS NOT NULL AND public.taki_norm(COALESCE(u.shop,'') || ' ' || COALESCE(u.name,''))
             LIKE '%' || v_name || '%')
         OR (v_name IS NOT NULL AND public.taki_norm(COALESCE(v.claimed_name,'') || ' ' || COALESCE(v.legal_name,''))
             LIKE '%' || v_name || '%')
       )
     ORDER BY v.submitted_at DESC LIMIT GREATEST(1, LEAST(200, p_limit))
  ) s;
  RETURN jsonb_build_object('ok', true, 'rows', COALESCE(v_rows, '[]'::jsonb));
END
$function$

;

DO $verify$
DECLARE d text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public' AND p.proname='admin_list_verifications';
    IF d IS NULL THEN RAISE EXCEPTION 'الدالّةُ غائبة.'; END IF;
    IF d NOT LIKE '%owner_nid%' OR d NOT LIKE '%doc_path%' THEN
        RAISE EXCEPTION 'الحقلان غيرُ موجودين في التعريف.';
    END IF;
    IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
         WHERE n.nspname='public' AND p.proname='admin_list_verifications') <> 1 THEN
        RAISE EXCEPTION 'أكثرُ من حِملٍ واحدٍ للدالّة — النداءُ سيصير ملتبساً.';
    END IF;
    RAISE NOTICE '✅ الطابورُ يُرجع هويّةَ المالك ومسارَ الصورة · حِملٌ واحد.';
END $verify$;
