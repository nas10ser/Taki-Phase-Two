-- ═══════════════════════════════════════════════════════════════════════════
-- v17.00 — فاتورةُ البوتين: سعرٌ لكلّ نوع، ولا سعرَ سابقٍ مشطوب
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 نفسُ بلاغِ ناصر على الفاتورة الورقيّة، لكنّه يصيب **ثلاثةَ أسطحٍ أخرى**
--    تتغذّى كلُّها من `bot_get_booking_invoice`: PDF البوت · نصُّ تيليجرام ·
--    نصُّ واتساب. والدالّةُ تُعيد `unit_price = deals.discounted_price` —
--    وذاك **ليس سعرَ قطعة بل سعرُ «يبدأ من»**: لوحةُ التاجر تكتب فيه سعرَ
--    **أرخصِ نوع** حين تقود الأنواعُ التسعير، والبطاقةُ تعرضه بصدقٍ «يبدأ من».
--    ثمّ تُعيد الفواتيرُ تسميتَه «سعر القطعة» — فيقرأ التاجرُ ٢×٢=٤ والإجماليُّ ٦.
--
-- ⇒ ① `unit_price` يصير **NULL** متى اختار المشتري أنواعاً. وكلُّ الأسطح
--      الثلاثة تحرس عليه أصلاً (`!= null` / `> 0`) فتُسقط السطرَ بلا تعديل.
--    ② ولكلّ سطرٍ سعرُه في `items.price` — من العرض نفسِه الذي تُقرأ منه الأسماء.
--
-- 🔴 ③ **وسطرُ «السعر ~٥٠~» المشطوب يسقط**: `bot.js` كان يطبعه كلّما كان
--      `original_price > unit_price` — أي على ٢٢ عرضاً من ٢٣ حيّاً. وهو
--      مقارنةُ «قبل/بعد» بعينِها، وهي أوّلُ ما منعه ناصر (قاعدة ١١). ويسقط
--      الحقلُ من هنا أيضاً فلا يعود لأيّ سطحٍ أن يطبعه.
--
-- 🪤 ولا تُعاد الفاتورةُ حسابَها: `order_invoices` لقطةٌ مجمَّدة وهي مصدرُ
--    الإجمالي. وأسعارُ الأسطر **عرضٌ** من العرض الحيّ — وقد تنحرف لو بدّل
--    التاجرُ سعراً بعد البيع، ولذلك يحرسها المنادي بمصالحةٍ مع الإجمالي.
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') LIKE '%TAKI_LAB_TOKYO%' THEN
        RAISE EXCEPTION 'TAKI: هذه هجرةُ إنتاج — ومُنع تنفيذُها على مختبر طوكيو.';
    END IF;
END
$guard$;

DO $patch$
DECLARE v text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'bot_get_booking_invoice';
    IF v IS NULL THEN RAISE EXCEPTION 'TAKI: bot_get_booking_invoice غيرُ موجودة'; END IF;

    IF position('v_has_variants' IN v) > 0 THEN
        RAISE NOTICE 'TAKI: الدالّةُ مُصحَّحةٌ أصلاً.';
        RETURN;
    END IF;

    -- متغيّرٌ يحمل «هل اختار أنواعاً؟»
    IF position('  v_choice  jsonb;' IN v) = 0 THEN RAISE EXCEPTION 'TAKI: ضاعت مرساةُ التصريحات'; END IF;
    v := replace(v, '  v_choice  jsonb;',
                    '  v_choice  jsonb;' || E'\n  v_has_variants boolean := false;');

    -- سعرُ النوع على سطره، ووسمُ أن المشتري اختار أنواعاً
    IF position('        ''sku'',   nullif(btrim(coalesce(v_choice->>''posSku'''''','''')),'''')' IN v) = 0 THEN
        NULL;   -- الاقتباسُ يختلف بين الإصدارات؛ نعتمد المرساةَ الأدقّ أدناه
    END IF;
    IF position('''label'', v_label,' IN v) = 0 THEN RAISE EXCEPTION 'TAKI: ضاعت مرساةُ بناء السطر'; END IF;
    v := replace(v, '''label'', v_label,',
                    '''label'', v_label, ''price'', nullif(v_choice->>''price'','''')::numeric,');

    IF position('IF v_row->>''g'' = ''__variant__'' THEN' IN v) = 0 THEN
        RAISE EXCEPTION 'TAKI: ضاعت مرساةُ فرع الأنواع';
    END IF;
    v := replace(v, 'IF v_row->>''g'' = ''__variant__'' THEN',
                    'IF v_row->>''g'' = ''__variant__'' THEN' || E'\n      v_has_variants := true;');

    -- سعرُ القطعة الواحد يسقط مع الأنواع، والسعرُ السابق يسقط مطلقاً
    IF position('''unit_price'',    v_d.discounted_price,' IN v) = 0 THEN
        RAISE EXCEPTION 'TAKI: ضاعت مرساةُ unit_price';
    END IF;
    v := replace(v, '''unit_price'',    v_d.discounted_price,',
                    '''unit_price'',    CASE WHEN v_has_variants THEN NULL ELSE v_d.discounted_price END,');
    IF position('''original_price'',v_d.original_price,' IN v) = 0 THEN
        RAISE EXCEPTION 'TAKI: ضاعت مرساةُ original_price';
    END IF;
    v := replace(v, '''original_price'',v_d.original_price,', '''original_price'',NULL::numeric,');

    EXECUTE v;
END
$patch$;

DO $verify$
DECLARE v text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public' AND p.proname='bot_get_booking_invoice';
    IF v !~ 'v_has_variants boolean' THEN RAISE EXCEPTION 'TAKI: لم يُضف وسمُ الأنواع'; END IF;
    IF v !~ 'CASE WHEN v_has_variants THEN NULL' THEN RAISE EXCEPTION 'TAKI: سعرُ القطعة ما زال يُرسَل مع الأنواع'; END IF;
    IF v ~ '''original_price'',v_d\.original_price' THEN RAISE EXCEPTION 'TAKI: السعرُ السابق ما زال يُرسَل'; END IF;
    IF v !~ '''price'', nullif\(v_choice->>''price''' THEN RAISE EXCEPTION 'TAKI: سعرُ السطر لا يُرسَل'; END IF;
    IF v !~ '_bot_gate_ok|_bot_uid' THEN RAISE EXCEPTION 'TAKI: ضاعت بوّابةُ البوت'; END IF;
END
$verify$;

SELECT 'الخادم' AS "البند",
    COALESCE(obj_description('public'::regnamespace,'pg_namespace'),
             'بلا وسمِ مختبر ⇒ الإنتاج (جدة)') AS "القيمة"
UNION ALL SELECT 'سعرُ القطعة يسقط مع الأنواع',
    CASE WHEN (SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                WHERE n.nspname='public' AND p.proname='bot_get_booking_invoice') ~ 'CASE WHEN v_has_variants THEN NULL'
         THEN '✅' ELSE '❌' END
UNION ALL SELECT 'السعرُ السابق لم يعد يُرسَل',
    CASE WHEN (SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                WHERE n.nspname='public' AND p.proname='bot_get_booking_invoice') !~ '''original_price'',v_d\.original_price'
         THEN '✅' ELSE '❌' END;
