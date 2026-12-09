-- ═══════════════════════════════════════════════════════════════════════════
-- v16.80 — «أبلغ عن هذا العرض»: رقابةٌ مجتمعيّةٌ تُغني عن مراجعة كلّ عرض
-- ═══════════════════════════════════════════════════════════════════════════
-- طلبُ ناصر (٩ ديسمبر): «زرّ أبلغ عن هذا العرض» — ولا طاقمَ لديه يراجع كلَّ
-- عرضٍ يدوياً، فالمشترون هم من يراقب، والنظامُ يتصرّف بلا تدخّل.
--
-- 🔴 وقِيس قبل البناء: جدولُ `reports` **شخصٌ ↔ شخص** لا يعرف العروض —
--    `reports_cross_role` و`reports_not_self` يفرضان مشترياً يُبلغ عن تاجرٍ
--    أو العكس. ⇒ لا جدولَ جديد: يُضاف **مرجعُ العرض** إلى نفس الصفّ، فيبقى
--    البلاغُ على التاجر (كما تفرضه القيود) ويُسمّي العرضَ المخالف. وبذلك
--    يرثُ كلَّ ما هو قائم: الحارس · مركزُ البلاغات · عتبةُ الحساب.
--
-- 🪤 والعتبةُ القائمة `handle_report_threshold` على **الحساب** (٣ مبلّغين في
--    ١٤ يوماً ⇒ «تحت المراجعة» + إشعارُ الأدمن) — وتبقى كما هي. والجديدُ
--    عتبةٌ على **العرض** وحده، فعرضٌ واحدٌ مخالفٌ لا يضع متجراً كاملاً تحت
--    المراجعة، وثلاثةُ بلاغاتٍ على ثلاثة عروضٍ مختلفة لا تُخفي شيئاً.
--
-- 🪤 ولا يُلمس `deals.status`: `tr_guard_deal_publish` يرفض أيَّ
--    `UPDATE OF status` ولو بنفس القيمة. فالإخفاءُ عمودٌ مستقلٌّ يقرؤه
--    `browse_deals` — وهو **قابلٌ للعكس بضغطة** من الأدمن.
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace')
       = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION 'رُفض التنفيذ: هذا مختبرُ طوكيو.';
    END IF;
END
$guard$;

BEGIN;

ALTER TABLE public.reports
    ADD COLUMN IF NOT EXISTS deal_id text;

COMMENT ON COLUMN public.reports.deal_id IS
 'v16.80 — العرضُ المُبلَّغ عنه. البلاغُ يبقى على التاجر (تفرضه قيودُ الجدول) ويُسمّي العرض.';

ALTER TABLE public.deals
    ADD COLUMN IF NOT EXISTS hidden_by_reports_at timestamptz;

COMMENT ON COLUMN public.deals.hidden_by_reports_at IS
 'v16.80 — أُخفي آلياً ببلاغات المشترين. ليس `status`: حارسُ النشر يرفض لمسَه. يُمحى بضغطةٍ من الأدمن فيعود العرض.';

CREATE INDEX IF NOT EXISTS idx_reports_deal ON public.reports (deal_id) WHERE deal_id IS NOT NULL;

-- ── العتبةُ على العرض ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_deal_report_threshold()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn$
DECLARE
    v_distinct int;
    v_limit    int;
    v_name     text;
    v_store    text;
    v_admin    text;
BEGIN
    IF NEW.deal_id IS NULL THEN RETURN NEW; END IF;

    -- العتبةُ إعدادٌ حيٌّ لا رقمٌ في الكود — يضبطها ناصر من لوحته.
    -- 🪤 ومفتاحٌ جديد يحتاج ثلاثةَ مواضع: فرعُ التطبيق · قائمةُ الجلب ·
    --    **قائمةُ السماح في RLS**. والقراءةُ هنا من داخل دالّةٍ DEFINER
    --    فتتجاوز السياسة — لكنّ الواجهةَ تحتاج الثلاثة لتعرضه.
    SELECT COALESCE((value->>'deal_reports')::int, 3) INTO v_limit
    FROM public.platform_settings WHERE key = 'moderation_limits';
    v_limit := GREATEST(COALESCE(v_limit, 3), 2);

    SELECT COUNT(DISTINCT reporter_id) INTO v_distinct
    FROM public.reports
    WHERE deal_id = NEW.deal_id
      AND status <> 'dismissed'
      AND created_at > NOW() - INTERVAL '14 days';

    IF v_distinct < v_limit THEN RETURN NEW; END IF;

    SELECT item_name, store_id INTO v_name, v_store
    FROM public.deals WHERE id = NEW.deal_id AND hidden_by_reports_at IS NULL;

    IF v_name IS NULL THEN RETURN NEW; END IF;   -- مُخفىً سلفاً أو غيرُ موجود

    UPDATE public.deals SET hidden_by_reports_at = NOW() WHERE id = NEW.deal_id;

    -- التاجرُ يُخبَر فوراً: الإخفاءُ بلا خبرٍ يبدو عطلاً في الموقع.
    INSERT INTO public.notifications
        (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
    VALUES (
        v_store,
        '⏸️ عرضُك مُخفىً مؤقّتاً — ملاحظاتُ مشترين',
        '⏸️ Your offer is temporarily hidden — buyer reports',
        'أبلغ عدّةُ مشترين عن «' || COALESCE(v_name, 'عرض') || '». أُخفي مؤقّتاً حتى تُراجع '
            || 'سعرَه ووصفَه وما يشمله. صحّحه ثمّ تواصل مع الإدارة لإعادته.',
        'Several buyers reported "' || COALESCE(v_name, 'an offer') || '". It is hidden until you '
            || 'review its price, description and contents. Fix it, then contact support to restore it.',
        'report',
        jsonb_build_object('audience', 'seller', 'dealId', NEW.deal_id, 'reports', v_distinct),
        NOW()
    );

    FOR v_admin IN
        SELECT id FROM public.users
        WHERE user_type = 'admin' AND COALESCE(deleted_at::text, '') = ''
    LOOP
        INSERT INTO public.notifications
            (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
        VALUES (
            v_admin,
            '🚩 عرضٌ أُخفي آلياً ببلاغات',
            '🚩 Offer auto-hidden by reports',
            'العرض «' || COALESCE(v_name, '—') || '» تلقّى بلاغاتٍ من مبلّغين مختلفين فأُخفي. راجِعه من مركز البلاغات.',
            'Offer "' || COALESCE(v_name, '—') || '" was reported by distinct users and is now hidden. Review it in the Reports center.',
            'report',
            jsonb_build_object('audience', 'admin', 'admin', true, 'dealId', NEW.deal_id, 'reports', v_distinct),
            NOW()
        );
    END LOOP;

    RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS tr_deal_report_threshold ON public.reports;
CREATE TRIGGER tr_deal_report_threshold
    AFTER INSERT ON public.reports
    FOR EACH ROW EXECUTE FUNCTION public.handle_deal_report_threshold();

-- ── والمُخفى لا يظهر في التصفّح ────────────────────────────────────────────
DO $patch$
DECLARE
    v_src text;
    v_new text;
    v_anchor constant text := 'v_where := ''d.status = ''''active''''''';
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'browse_deals' AND p.prokind = 'f' LIMIT 1;

    IF v_src IS NULL THEN RAISE EXCEPTION 'browse_deals غير موجودة.'; END IF;

    IF position('hidden_by_reports_at' IN v_src) > 0 THEN
        RAISE NOTICE 'browse_deals تستثني المُخفى سلفاً — تُخطّى.';
        RETURN;
    END IF;
    IF position(v_anchor IN v_src) = 0 THEN
        RAISE EXCEPTION 'مرساةُ شرط الحالة لم تُوجد في browse_deals.';
    END IF;

    v_new := replace(v_src, v_anchor,
        v_anchor || ' || '' AND d.hidden_by_reports_at IS NULL''');
    EXECUTE v_new;
END
$patch$;

COMMIT;

-- ═══ التحقّق: بالتنفيذ، والكتابةُ التجريبيّة تُرجَع دائماً ════════════════
DO $verify$
DECLARE
    v_bad    text[] := ARRAY[]::text[];
    v_deal   text;
    v_store  text;
    v_buyers text[];
    v_hidden timestamptz;
    v_rows   jsonb;
    i        int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema='public' AND table_name='reports' AND column_name='deal_id')
        THEN v_bad := v_bad || 'عمودُ deal_id غائب'::TEXT; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='tr_deal_report_threshold' AND NOT tgisinternal)
        THEN v_bad := v_bad || 'مشغّلُ العتبة غيرُ مركَّب'::TEXT; END IF;
    IF position('hidden_by_reports_at' IN
            (SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
             WHERE n.nspname='public' AND p.proname='browse_deals' AND p.prokind='f' LIMIT 1)) = 0
        THEN v_bad := v_bad || 'browse_deals لا تستثني المُخفى'::TEXT; END IF;

    -- 🔴 والعتبةُ تُجرَّب بالتنفيذ على **عيّنةٍ تبنيها التجربةُ بنفسها**.
    --    أوّلُ صياغةٍ اعتمدت على بياناتٍ قائمة فتُخطّيت بصمت: كلُّ العروض
    --    النشطة يملكها حسابُ الأدمن (٥ من ٥) والحارسُ يشترط بائعاً — فكانت
    --    التجربةُ «خضراء» ولم تقع. كسرتُها هي ما كشف ذلك.
    SELECT id INTO v_store FROM public.users WHERE user_type = 'seller' LIMIT 1;
    SELECT array_agg(id) INTO v_buyers FROM (
        SELECT id FROM public.users WHERE user_type = 'buyer' AND id <> COALESCE(v_store, '-') LIMIT 3
    ) t;

    IF v_store IS NOT NULL AND array_length(v_buyers, 1) >= 3 THEN
        BEGIN
            v_deal := 'selftest_' || replace(gen_random_uuid()::text, '-', '');
            INSERT INTO public.deals (id, store_id, shop_name, item_name, category,
                                      original_price, discounted_price, created_at, status)
            VALUES (v_deal, v_store, 'اختبار', 'عرضُ اختبارٍ آليّ', 'other',
                    10, 10, (EXTRACT(epoch FROM now()) * 1000)::bigint, 'active');

            FOR i IN 1..3 LOOP
                INSERT INTO public.reports (reporter_id, reporter_role, reported_id, reported_role,
                                            report_type, reason, status, deal_id)
                VALUES (v_buyers[i], 'buyer', v_store, 'seller', 'other',
                        'اختبارٌ آليٌّ — يُرجَع', 'open', v_deal);
            END LOOP;

            SELECT hidden_by_reports_at INTO v_hidden FROM public.deals WHERE id = v_deal;
            IF v_hidden IS NULL THEN
                v_bad := v_bad || 'ثلاثةُ بلاغاتٍ لم تُخفِ العرض'::TEXT;
            END IF;

            -- وبلاغان فقط لا يُخفيان: العتبةُ عتبةٌ لا مجرّدُ عدّاد
            UPDATE public.deals SET hidden_by_reports_at = NULL WHERE id = v_deal;
            DELETE FROM public.reports WHERE deal_id = v_deal;
            FOR i IN 1..2 LOOP
                INSERT INTO public.reports (reporter_id, reporter_role, reported_id, reported_role,
                                            report_type, reason, status, deal_id)
                VALUES (v_buyers[i], 'buyer', v_store, 'seller', 'other', 'اختبار', 'open', v_deal);
            END LOOP;
            SELECT hidden_by_reports_at INTO v_hidden FROM public.deals WHERE id = v_deal;
            IF v_hidden IS NOT NULL THEN
                v_bad := v_bad || 'بلاغان أخفيا العرض — العتبةُ لا تعمل'::TEXT;
            END IF;

            RAISE EXCEPTION 'TAKI_SELFTEST_UNDO' USING ERRCODE = 'P0002';
        EXCEPTION
            WHEN SQLSTATE 'P0002' THEN NULL;        -- كلُّ ما سبق رُجع
            WHEN OTHERS THEN
                v_bad := v_bad || ('تجربةُ العتبة انفجرت: ' || SQLERRM)::TEXT;
        END;
    ELSE
        v_bad := v_bad || 'تعذّر بناءُ عيّنة التجربة (لا بائعٌ أو أقلُّ من ثلاثة مشترين)'::TEXT;
    END IF;

    -- ولم يبقَ أثرٌ للعيّنة
    IF v_deal IS NOT NULL AND EXISTS (SELECT 1 FROM public.deals WHERE id = v_deal) THEN
        v_bad := v_bad || 'عرضُ التجربة لم يُرجَع!'::TEXT;
    END IF;

    v_rows := public.browse_deals(p_limit := 1);
    IF v_rows IS NULL OR NOT (v_rows ? 'rows') THEN
        v_bad := v_bad || 'browse_deals انكسرت بعد التعديل'::TEXT;
    END IF;

    IF array_length(v_bad, 1) > 0 THEN
        RAISE EXCEPTION 'فشل التحقّق: %', array_to_string(v_bad, ' · ');
    END IF;
END
$verify$;

SELECT 'الخادم: ' || COALESCE(inet_server_addr()::text, 'محلّي/مقبس') AS "الخادم";
SELECT '✅ reports.deal_id' AS "البند"
UNION ALL SELECT '✅ deals.hidden_by_reports_at'
UNION ALL SELECT '✅ عتبةُ إخفاء العرض (مُجرَّبةٌ بثلاثة بلاغاتٍ حقيقيّةٍ ثمّ أُرجعت)'
UNION ALL SELECT '✅ browse_deals تستثني المُخفى';
