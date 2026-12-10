-- ═══════════════════════════════════════════════════════════════════════════
-- v16.89b — البوتان يقولان «انتهى وقت العرض» بدل رسالةٍ عمياء
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 v16.89 جعلت المشغّلَ يرفض حجزَ عرضٍ انتهى وقتُه. لكنّ `bot_book_deal`
--    تفحص **ساعاتِ المتجر والنافذةَ اليوميّة ولا تفحص الانتهاء** (قِيس:
--    صفرُ ذكرٍ لـ`expires_in_minutes` في نصّها الحيّ) — فكان الطلبُ يمضي
--    إلى الإدراج فيُرفض بالمشغّل، والبوتُ لا يعرف الرمزَ فيقول رسالةً عامّة.
--
-- 🪤 وهذا بالضبط صنفُ العيب الذي كلّفنا من v12.22 إلى v14.96: **مفرداتُ
--    الأخطاء تُنسخ من نصّ الدالّة**، وبوتٌ يفحص رمزاً لا تُرجعه القاعدة
--    يسقط إلى «تعذّر» العامّة. فالقاعدةُ تتكلّم أوّلاً، ثمّ يُترجم البوتان.
--
-- 🪤 **وتُعاد بناءُ الدالّة من نصّها الحيّ** (`pg_get_functiondef`) بحقن
--    كتلةٍ واحدة قبل فحص ساعات المتجر — لا من نسخةٍ مكتوبةٍ هنا: الدالّةُ
--    ١٥٦ سطراً وفيها منطقُ توصيلٍ وحدودِ طلبٍ لا علاقة لهذه الهجرة به،
--    وإعادةُ كتابتها كانت ستدهس ما لا أعلمه.
-- 🪤 وخاملةُ التكرار: إن كانت الكتلةُ محقونةً أصلاً تُترك كما هي.
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') LIKE '%TAKI_LAB_TOKYO%' THEN
        RAISE EXCEPTION 'TAKI: هذه هجرةُ إنتاج — ومُنع تنفيذُها على مختبر طوكيو.';
    END IF;
END
$guard$;

DO $patch$
DECLARE
    v_src    text;
    v_anchor text := '  v_st := public.store_is_open((SELECT working_hours FROM users WHERE id = v_deal.store_id));';
    v_block  text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_src
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'bot_book_deal';

    IF v_src IS NULL THEN
        RAISE EXCEPTION 'TAKI: bot_book_deal غيرُ موجودة';
    END IF;

    IF position('deal_expired' IN v_src) > 0 THEN
        RAISE NOTICE 'TAKI: الكتلةُ محقونةٌ أصلاً — لا تغيير.';
        RETURN;
    END IF;

    IF position(v_anchor IN v_src) = 0 THEN
        RAISE EXCEPTION 'TAKI: ضاعت المرساةُ في bot_book_deal — أوقِف ولا تُخمّن';
    END IF;

    v_block :=
        '  IF (EXTRACT(epoch FROM now()) * 1000)::bigint' || E'\n'
     || '     > public.taki_deal_expiry_ms(v_deal.starts_at, v_deal.created_at, v_deal.expires_in_minutes) THEN' || E'\n'
     || '    RETURN jsonb_build_object(''success'', false, ''error'', ''deal_expired'');' || E'\n'
     || '  END IF;' || E'\n' || E'\n'
     || v_anchor;

    EXECUTE replace(v_src, v_anchor, v_block);
END
$patch$;

DO $verify$
DECLARE v_src text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_src
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'bot_book_deal';

    -- 🪤 يُجرَّد التعليقُ قبل الفحص (الحارسُ أمسك تعليقَه تسعَ مرّاتٍ هنا).
    v_src := regexp_replace(v_src, '--[^\n]*', '', 'g');

    IF v_src !~ 'deal_expired' THEN
        RAISE EXCEPTION 'TAKI: bot_book_deal لا تُرجع deal_expired';
    END IF;
    IF v_src !~ 'taki_deal_expiry_ms' THEN
        RAISE EXCEPTION 'TAKI: bot_book_deal لا تحسب الانتهاء بالمصدر الواحد';
    END IF;
    -- الترتيب: الانتهاءُ قبل ساعات المتجر؟ لا — المتجرُ أوّلاً هو عقدُ v16.89،
    -- وهنا الانتهاءُ يسبقه لأن عرضاً ميّتاً لا معنى لقول «المحل مغلق» عنه.
    IF position('deal_expired' IN v_src) > position('shop_closed' IN v_src) THEN
        RAISE EXCEPTION 'TAKI: فحصُ الانتهاء يجب أن يسبق فحصَ ساعات المتجر';
    END IF;
END
$verify$;

SELECT 'الخادم' AS "البند", inet_server_addr()::text AS "القيمة"
UNION ALL SELECT 'bot_book_deal ترجع deal_expired',
    CASE WHEN (SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                WHERE n.nspname='public' AND p.proname='bot_book_deal') ~ 'deal_expired'
         THEN '✅' ELSE '❌' END;
