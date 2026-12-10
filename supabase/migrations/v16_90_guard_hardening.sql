-- ═══════════════════════════════════════════════════════════════════════════
-- v16.90 — تقسيةُ حارس الوقت: ساعاتٌ مشوّهة لا تُوقف البيع
-- ═══════════════════════════════════════════════════════════════════════════
-- كشفتها مراجعةٌ خصوميّةٌ لعمل v16.89 نفسِه، وقِيست كلُّها على الإنتاج:
--
-- 🔴 ① **ساعةٌ مشوّهةٌ واحدة كانت تُوقف كلَّ بيع ذلك المتجر.**
--    `store_is_open` تفعل `split_part(sh->>0, ':', 1)::int`، فقيمةٌ فارغة أو
--    غيرُ رقميّة تنفجر بـ`22P02`. قِيس: `['' , '22:00']` ⇒ 22P02، و
--    `['abc','22:00']` ⇒ 22P02. وقبل v16.89 لم تكن هذه الدالّةُ على مسار
--    الحجز إطلاقاً، فالخطرُ **أدخلتُه أنا**: صفٌّ مشوّهٌ واحد ⇒ كلُّ حجوزات
--    ذلك المتجر ترفع خطأً خاماً لا يفهمه أحد.
--    ⇒ الحارسُ **يفشل مفتوحاً** عند التشوّه وحدَه: لا يمنع بيعاً بسبب
--    بياناتٍ لا يفهمها، ويترك البابَ كما كان قبله. (منعُ البيع على بياناتٍ
--    فاسدة عقوبةٌ على المشتري والتاجر معاً بسبب عطلٍ عندنا.)
--    🪤 وهو استثناءٌ **ضيّقٌ جداً**: يلتقط التشوّهَ ولا يبتلع رفضَ الحارس
--       نفسِه — رفضُه يقع **خارج** الكتلة المحميّة.
--
-- 🔴 ② **ترتيبُ الأسباب كان مختلفاً بين الموقع والبوت.** المشغّلُ كان
--    «المحلُّ ثمّ الانتهاء»، و`bot_book_deal` «الانتهاءُ ثمّ المحلّ» — فعرضٌ
--    انتهى في متجرٍ مغلق يقول للموقع «المحل مغلق» وللبوت «انتهى العرض».
--    ⇒ وُحِّدا على **الانتهاءِ أوّلاً**: عرضٌ ماتَ لا معنى لقول «المحل مغلق»
--    عنه — فتحُ المحلِّ لن يُعيده. ويبقى شرطُ ناصر محفوظاً: **المحلُّ قبل
--    النافذة** («اجعل العرض مغلقاً بسبب إغلاق المحل»).
--
-- 🔴 ③ **ورقمٌ مقيسٌ كتبتُه خطأً في هجرة v16.89**: «خمسُ وظائفَ مجدولة»،
--    والحقيقةُ **٤٣**. الخمسةُ كانت نتيجةَ ترشيحي بـ`command ~* 'expir|deal'`
--    لا عددَ الوظائف. والخلاصةُ لم تتغيّر (لا واحدةَ منها تُغلق العروضَ
--    المنتهية)، لكنّ رقماً مقيساً خطأً في ملفٍّ مشحون يُصدَّق لاحقاً.
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') LIKE '%TAKI_LAB_TOKYO%' THEN
        RAISE EXCEPTION 'TAKI: هذه هجرةُ إنتاج — ومُنع تنفيذُها على مختبر طوكيو.';
    END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.tr_guard_booking_deal_window()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_d      record;
    v_store  jsonb;
    v_win    jsonb;
    v_opens  int;
BEGIN
    SELECT d.store_id, d.starts_at, d.created_at, d.expires_in_minutes, d.daily_windows
      INTO v_d
      FROM public.deals d
     WHERE d.id = NEW.deal_id;

    IF NOT FOUND THEN RETURN NEW; END IF;

    -- ① انتهاءُ وقت العرض — أوّلاً، لأن فتحَ المحلِّ لا يُعيد عرضاً ماتَ.
    --    (ونفسُ ترتيب `bot_book_deal`، فلا يختلف السببُ باختلاف الطريق.)
    IF (EXTRACT(epoch FROM now()) * 1000)::bigint
       > public.taki_deal_expiry_ms(v_d.starts_at, v_d.created_at, v_d.expires_in_minutes) THEN
        RAISE EXCEPTION 'انتهى وقت هذا العرض.'
            USING ERRCODE = 'P0001', HINT = 'deal_expired:';
    END IF;

    -- ② ساعاتُ المحلّ — قبل نافذة العرض (أمرُ ناصر الصريح).
    --    🪤 والقراءةُ وحدَها محميّة: ساعاتٌ مشوّهة ⇒ لا حكمَ، لا انفجار.
    BEGIN
        v_store := public.taki_store_window(v_d.store_id, now());
    EXCEPTION WHEN others THEN
        v_store := NULL;
    END;
    IF v_store IS NOT NULL
       AND COALESCE((v_store->>'configured')::boolean, false)
       AND NOT COALESCE((v_store->>'open')::boolean, true) THEN
        v_opens := (v_store->>'opens_in_min')::int;
        RAISE EXCEPTION 'المحل مغلق الآن — لا يمكن الحجز إلا بعد أن يفتح.'
            USING ERRCODE = 'P0001',
                  HINT    = 'shop_closed:' || COALESCE(v_opens::text, '');
    END IF;

    -- ③ نافذةُ العرض اليوميّة — ونفسُ الحماية من التشوّه.
    BEGIN
        v_win := public.taki_deal_window(NEW.deal_id, now());
    EXCEPTION WHEN others THEN
        v_win := NULL;
    END;
    IF v_win IS NULL OR (v_win->>'open')::boolean THEN RETURN NEW; END IF;

    v_opens := (v_win->>'opens_in_min')::int;
    RAISE EXCEPTION 'هذا العرض متاح في أوقاتٍ محدّدة من اليوم، وهو مغلقٌ الآن.'
        USING ERRCODE = 'P0001',
              HINT    = 'deal_window_closed:' || COALESCE(v_opens::text, '');
END
$function$;

DO $verify$
DECLARE v_src text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_src
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'tr_guard_booking_deal_window';
    v_src := regexp_replace(v_src, '--[^\n]*', '', 'g');

    IF NOT (SELECT p.prosecdef FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname='public' AND p.proname='tr_guard_booking_deal_window') THEN
        RAISE EXCEPTION 'TAKI: المشغّلُ فقد SECURITY DEFINER — ستُعميه RLS';
    END IF;
    IF position('taki_deal_expiry_ms' IN v_src) > position('taki_store_window' IN v_src) THEN
        RAISE EXCEPTION 'TAKI: الانتهاءُ يجب أن يسبق ساعاتِ المحلّ (توحيدٌ مع البوت)';
    END IF;
    IF position('taki_store_window' IN v_src) > position('taki_deal_window' IN v_src) THEN
        RAISE EXCEPTION 'TAKI: المحلُّ يجب أن يسبق النافذة (أمرُ ناصر)';
    END IF;
    IF (SELECT count(*) FROM regexp_matches(v_src, 'EXCEPTION WHEN others THEN', 'g')) <> 2 THEN
        RAISE EXCEPTION 'TAKI: حمايةُ التشوّه ناقصةٌ أو زائدة (المتوقَّع اثنتان)';
    END IF;
    IF (SELECT count(*) FROM regexp_matches(v_src, 'ERRCODE = ''P0001''', 'g')) <> 3 THEN
        RAISE EXCEPTION 'TAKI: ليست كلُّ الرفوض P0001 — ما سواها يصير ٥٠٠ ونصّاً عامّاً';
    END IF;
END
$verify$;

SELECT 'الخادم' AS "البند", inet_server_addr()::text AS "القيمة"
UNION ALL SELECT 'المشغّل DEFINER',
    (SELECT CASE WHEN p.prosecdef THEN '✅' ELSE '❌' END FROM pg_proc p
       JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname='tr_guard_booking_deal_window')
UNION ALL SELECT 'وظائفُ الكرون (العددُ الحقيقيّ)', (SELECT count(*)::text FROM cron.job);
