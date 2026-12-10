-- ═══════════════════════════════════════════════════════════════════════════
-- v16.85 — النافذةُ اليوميّة لا تجتمع مع «بالساعات» (بلاغُ ناصر ٣)
-- ═══════════════════════════════════════════════════════════════════════════
-- بلاغُه حرفياً: «لو حدد التاجر منتج لمدة ساعتان وبعدها حدد تكرار يومي
-- لفترتين — إذا انتهت الساعتان والفترات شغّالة، لذلك أزلها.»
--
-- 🔴 وهو تضاربٌ حقيقيٌّ لا تجميل: «بالساعات» تعني أن العرضَ يموت بعد N ساعةً
--    من نشره (`expires_in_minutes`)، والنافذةُ اليوميّة تعني أنه يتكرّر كلَّ
--    يومٍ إلى ما لا نهاية. فاجتماعُهما يُنتج عرضاً **تقول بطاقتُه إنه يُحجز
--    ٧–١٢ مساءً وهو ميّتٌ أصلاً منذ ساعتين** — ولا رسالةَ خطأٍ في أيّ طبقة.
--
-- 🪤 والحارسُ السابق (v16.83) كان يتحقّق **عند تغيّر النوافذ وحدها**، فلو
--    بدّل التاجرُ `expiry_type` لاحقاً إلى `hours` على عرضٍ له نوافذ لمرّ
--    التضاربُ من الباب الخلفيّ. فصار يتحقّق عند تغيّر **أيٍّ منهما**.
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
    END IF;
END
$guard$;

BEGIN;

CREATE OR REPLACE FUNCTION public.tr_guard_deal_daily_windows()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $fn$
DECLARE v_err text;
BEGIN
    -- 🪤 يُقاس عند تغيّر **أيٍّ** من الحقلين: نوعُ الانتهاء جزءٌ من الشرط،
    --    فمراقبةُ النوافذ وحدها تترك باباً خلفياً مقيساً.
    IF TG_OP = 'UPDATE'
       AND NEW.daily_windows IS NOT DISTINCT FROM OLD.daily_windows
       AND NEW.expiry_type   IS NOT DISTINCT FROM OLD.expiry_type THEN
        RETURN NEW;
    END IF;

    v_err := public.taki_valid_daily_windows(NEW.daily_windows);
    IF v_err IS NOT NULL THEN
        RAISE EXCEPTION '%', v_err USING ERRCODE = 'P0001', HINT = 'bad_daily_windows';
    END IF;

    -- التضاربُ نفسُه: عمرٌ بالساعات + تكرارٌ يوميّ
    IF NEW.expiry_type = 'hours'
       AND NEW.daily_windows IS NOT NULL
       AND COALESCE((NEW.daily_windows->>'enabled')::boolean, false) THEN
        RAISE EXCEPTION 'التكرار اليوميّ لا يصحّ مع انتهاءٍ بالساعات — العرض ينتهي قبل أن تتكرّر فترته. اختر بالأيام أو بالتاريخ أو بالكمية.'
            USING ERRCODE = 'P0001', HINT = 'windows_vs_hours';
    END IF;

    RETURN NEW;
END
$fn$;

COMMIT;

-- ── تحقّقٌ يرفع استثناءً، ويبني فخّه بنفسه (ثمّ يُرجعه) ──────────────────
BEGIN;
DO $t$
DECLARE
    v_store text;
    v_did   text := 'TESTWH-' || substr(md5(random()::text), 1, 8);
    v_win   jsonb := '{"enabled":true,"days":{"0":[["09:00","14:00"]],"1":[["09:00","14:00"]],"2":[["09:00","14:00"]],"3":[["09:00","14:00"]],"4":[["09:00","14:00"]],"5":[["09:00","14:00"]],"6":[["09:00","14:00"]]}}'::jsonb;
    v_bad   text[] := ARRAY[]::text[];
    v_hint  text;
BEGIN
    SELECT store_id INTO v_store FROM public.deals WHERE status = 'active' LIMIT 1;
    IF v_store IS NULL THEN RAISE EXCEPTION '🔴 لا متجرَ للاختبار — كان سيُتخطّى بصمت'; END IF;

    -- ① النوافذُ مع «بالأيام» مقبولة
    INSERT INTO public.deals (id, store_id, shop_name, item_name, category,
                              discounted_price, original_price, status, quantity,
                              created_at, expiry_type, daily_windows)
    VALUES (v_did, v_store, 'متجرُ اختبار', 'اختبارُ التضارب', 'food',
            10, 10, 'active', 5, (EXTRACT(epoch FROM now())*1000)::bigint, 'duration', v_win);

    -- ② وتبديلُ النوع إلى «بالساعات» لاحقاً يُرفض (البابُ الخلفيُّ المقيس)
    BEGIN
        UPDATE public.deals SET expiry_type = 'hours' WHERE id = v_did;
        v_bad := v_bad || 'مرّ تبديلُ النوع إلى hours على عرضٍ له نوافذ'::TEXT;
    EXCEPTION WHEN raise_exception THEN
        GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
        IF v_hint <> 'windows_vs_hours' THEN
            v_bad := v_bad || ('رُفض لسببٍ آخر: ' || COALESCE(v_hint,'(بلا)'))::TEXT;
        END IF;
    END;

    -- ③ وإنشاءٌ مباشرٌ بالساعات + نوافذ يُرفض
    BEGIN
        INSERT INTO public.deals (id, store_id, shop_name, item_name, category,
                                  discounted_price, original_price, status, quantity,
                                  created_at, expiry_type, daily_windows)
        VALUES (v_did || 'B', v_store, 'متجرُ اختبار', 'اختبارٌ ثانٍ', 'food',
                10, 10, 'active', 5, (EXTRACT(epoch FROM now())*1000)::bigint, 'hours', v_win);
        v_bad := v_bad || 'مرّ إنشاءٌ بالساعات مع نوافذ'::TEXT;
    EXCEPTION WHEN raise_exception THEN
        GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
        IF v_hint <> 'windows_vs_hours' THEN
            v_bad := v_bad || ('الإنشاءُ رُفض لسببٍ آخر: ' || COALESCE(v_hint,'(بلا)'))::TEXT;
        END IF;
    END;

    -- ④ و«بالساعات» بلا نوافذ تبقى مقبولةً (سلوكُ اليوم لم يُكسر)
    BEGIN
        INSERT INTO public.deals (id, store_id, shop_name, item_name, category,
                                  discounted_price, original_price, status, quantity,
                                  created_at, expiry_type, expires_in_minutes)
        VALUES (v_did || 'C', v_store, 'متجرُ اختبار', 'اختبارٌ ثالث', 'food',
                10, 10, 'active', 5, (EXTRACT(epoch FROM now())*1000)::bigint, 'hours', 120);
    EXCEPTION WHEN raise_exception THEN
        GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
        v_bad := v_bad || ('كُسر سلوكُ «بالساعات» العاديّ: ' || COALESCE(v_hint,'(بلا)'))::TEXT;
    END;

    IF array_length(v_bad,1) > 0 THEN
        RAISE EXCEPTION E'\n❌ %', array_to_string(v_bad, E'\n❌ ');
    END IF;
    RAISE NOTICE '✅ التضارب: «بالساعات»+نوافذ مرفوضٌ إنشاءً وتبديلاً · و«بالساعات» وحدها سليمة';
END
$t$;
-- 🪤 التراجعُ صريحٌ لا بحيلةِ استثناءٍ تُلتقط: الفِخاخُ التي بناها الاختبارُ
--    يجب ألّا تبقى عرضاً حقيقياً في متجرٍ حيّ.
ROLLBACK;
