\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════
-- v17.30 — رقاقتا «القسم» و«الفئة» في الرئيسية تسريان على «وصل حديثاً» و«ينتهي قريباً»
-- ═══════════════════════════════════════════════════════════════════════════
-- بلاغُ ناصر (ثلاثُ لقطاتٍ من تطبيق آيفون، ١٨ ديسمبر ٢٠٢٦): «تأكّد من أن الفلاترَ
-- العلويّة تعمل مع وصل حديثاً، ينتهي قريباً، وكل العروض — أمّا الأكثر تداولاً فأبقِه».
--
-- المقيسُ على الإنتاج (طلباتُ GET للقراءة وحدها):
--   · «كل العروض» تسأل `browse_deals` بالقسم والفئة فتُرشَّح على القاعدة:
--     `p_category=Cafe` ⇒ خمسةُ عروض (أربعةُ مقاهٍ وعرضٌ قسمُه «الكل»). سليمة.
--   · والرفّان يأتيان من `taki_home_payload`، ولا معاملَ فيها لقسمٍ ولا لفئة:
--     اختيارُ «مقاهي» لا يُغيّر «وصل حديثاً» ولا «ينتهي قريباً» — وهو البلاغ.
--
-- ⇒ ① `taki_home_rail` تقبل القسمَ والفئة وتمرّرهما إلى `browse_deals` نفسِها. فلا
--      مرشِّحَ ثانياً: معنى «الكل» ومعنى عرضٍ قسمُه «الكل» يبقيان في مكانهما الوحيد.
--   ② `taki_home_rails(القسم، الفئة، النطاق…)` تُعيد الرفّين معاً في نداءٍ واحد،
--      ويناديها الموقعُ حين تُختار رقاقةٌ وحدها — فالفتحةُ العاديّة نداءٌ واحدٌ كما كانت.
--   ③ والحمولةُ تأخذ رفّيها من الدالّة نفسِها بلا مرشِّح: تعريفُ الرفّين (الفرزُ
--      والوضع) في مكانٍ واحد، فلا ينحرف رفٌّ مرشَّحٌ عن أخيه غيرِ المرشَّح.
--   و«الأكثر تداولاً» لا يُمسّ (أمرُ ناصر)، ولا «العروض القادمة» ولا «عروض الموسم» (لم يُطلبا).
--
-- 🪤 `CREATE OR REPLACE` بمعاملاتٍ جديدة يُنشئ نسخةً ثانيةً بالاسم نفسِه، فيصير النداءُ
--    ملتبساً («function is not unique») وتسقط الرئيسيةُ كلُّها. فالقديمةُ تُحذف داخل
--    المعاملة نفسِها، ويُشترط بعدها أن يبقى للاسم دالّةٌ واحدة. والحذفُ يُسقط منحَها،
--    فيُنسخ منحُ القديمة كما هو (لا كما نظنّه) ويُقارَن بعد النسخ.
-- 🪤 ولا يُكتب جسمٌ على ظنّ: الدالّتان القائمتان تُبنيان من نصّهما الحيّ باستبدالاتٍ
--    مُثبَتة (كلُّ مرساةٍ مرّةً واحدةً بالضبط، وإلّا رفضٌ يطبع النصَّ الحيّ). والحمولةُ
--    تحمل البنراتِ والمسابقات أيضاً، فلا يُدهس فيها سطرٌ لا نعرفه.
-- 🪤 وشرطُ `browse_deals` يُكتب كما في نصّها الحيّ حرفاً: سطرُ الوضع فيها
--    `lower(COALESCE(p_mode,'live')) = 'ending'` بفاصلةٍ عليا مفردة، وصيغةُ القسم
--    داخل سلسلة `format` بفاصلتين (`''all''`). كتبتُ الأوّلَ أوّلَ مرّةٍ بفاصلتين فكان
--    الشرطُ سيرفض الإنتاجَ السليم — أمسكه التشغيلُ على نصّها المُعاد بناؤه.
-- 🪤 والاختبارُ الذاتيّ يجري قبل COMMIT، بدور `anon` (المنادي الحقيقيّ)، وبلا كتابةٍ
--    إطلاقاً: يقارن على البيانات الحيّة ويشترط عددَ حالاته. وأيُّ فشلٍ يُسقط الهجرةَ كلَّها.
--    والمعاملةُ REPEATABLE READ: كلُّ نداءٍ فيها يرى اللقطةَ نفسَها، فلا يُسقطها حجزٌ
--    يقع بين ندائين فيُغيّر كمّيةً بينهما.
-- 🪤 و`\set ON_ERROR_STOP on` أوّلُ سطر: بدونه يطبع psql خطأَ الحارس ثمّ يُكمل.
-- ═══════════════════════════════════════════════════════════════════════════

-- ① حارسُ المختبر — هجرةُ إنتاج
DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
    END IF;
END
$guard$;

BEGIN ISOLATION LEVEL REPEATABLE READ;
SET LOCAL lock_timeout = '5s';

-- ② الشروطُ المسبقة — تقرأ فقط، وترفض قبل أيّ تغيير
DO $pre$
DECLARE
    v_n    int;
    v_body text;
BEGIN
    IF to_regprocedure('public.browse_deals(text,text,text,text,text,text,text,text,text,text,boolean,boolean,double precision,text,integer,text[],text[])') IS NULL THEN
        RAISE EXCEPTION '🔴 v17.30: browse_deals بغير التوقيع المعروف. لم يتغيّر شيء.';
    END IF;
    IF to_regprocedure('public.taki_home_payload(text,text,boolean,text,text,text[],integer,integer)') IS NULL THEN
        RAISE EXCEPTION '🔴 v17.30: taki_home_payload بغير التوقيع المعروف. لم يتغيّر شيء.';
    END IF;

    SELECT count(*) INTO v_n FROM pg_proc
     WHERE pronamespace = 'public'::regnamespace AND proname = 'taki_home_rail';
    IF v_n <> 1 THEN
        RAISE EXCEPTION '🔴 v17.30: لـtaki_home_rail % نسخة والمتوقّعُ واحدة. لم يتغيّر شيء.', v_n;
    END IF;
    IF to_regprocedure('public.taki_home_rail(text,text,integer,text,text,boolean,text,text,text[])') IS NULL
       AND to_regprocedure('public.taki_home_rail(text,text,integer,text,text,boolean,text,text,text[],text,text)') IS NULL THEN
        RAISE EXCEPTION '🔴 v17.30: taki_home_rail بتوقيعٍ غير معروف. لم يتغيّر شيء.';
    END IF;

    -- معنى الرقاقتين يعيش في browse_deals وحدها — فيُشترط أنه هناك قبل أن نعتمد عليه.
    SELECT regexp_replace(p.prosrc, '--[^\n]*', '', 'g') INTO v_body
      FROM pg_proc p
     WHERE p.oid = 'public.browse_deals(text,text,text,text,text,text,text,text,text,text,boolean,boolean,double precision,text,integer,text[],text[])'::regprocedure;
    IF position($q$(d.category = %L OR d.category = ''all'')$q$ IN v_body) = 0
       OR position($q$(d.gender = %L OR d.gender = ''all'')$q$ IN v_body) = 0 THEN
        RAISE EXCEPTION '🔴 v17.30: browse_deals لا ترشّح بالقسم والفئة كما كُتبت عليه هذه الهجرة. لم يتغيّر شيء.';
    END IF;
    -- ووضعُ «ينتهي قريباً» الذي يُبنى به رفُّه (v16.86)
    IF position($q$lower(COALESCE(p_mode,'live')) = 'ending'$q$ IN v_body) = 0 THEN
        RAISE EXCEPTION '🔴 v17.30: وضعُ ending غائبٌ عن browse_deals (هجرةُ v16.86). لم يتغيّر شيء.';
    END IF;
END
$pre$;

-- ②ب لقطةُ الحمولة قبل أيّ تغيير — بدور الزائر، في المعاملة نفسِها
--     (REPEATABLE READ: اللقطةُ نفسُها والساعةُ نفسُها `now()` حتى COMMIT، فما يُقارَن
--      بعد البناء يجب أن يطابقها حرفاً. والإعدادُ المحلّيُّ يزول مع المعاملة: لا كتابة.)
DO $snap$
DECLARE
    v_city   text;
    v_region text;
BEGIN
    SET LOCAL ROLE anon;
    SELECT city, region INTO v_city, v_region FROM public.deals
     WHERE status = 'active' AND COALESCE(city, '') <> ''
     ORDER BY created_at DESC, id LIMIT 1;
    PERFORM set_config('taki.v1730_pay', public.taki_home_payload()::text, true);
    PERFORM set_config('taki.v1730_city', COALESCE(v_city, ''), true);
    PERFORM set_config('taki.v1730_pay_c',
        CASE WHEN v_city IS NULL THEN ''
             ELSE public.taki_home_payload(p_city := v_city, p_region := v_region)::text END, true);
    RESET ROLE;
END
$snap$;

-- ③ taki_home_rail تقبل القسمَ والفئة — من نصّها الحيّ، وبمنحها هي
DO $rail$
DECLARE
    v_old      regprocedure := to_regprocedure('public.taki_home_rail(text,text,integer,text,text,boolean,text,text,text[])');
    v_sig      constant text := 'public.taki_home_rail(text,text,integer,text,text,boolean,text,text,text[],text,text)';
    v_def      text;
    v_owner    text;
    v_cmt      text;
    v_grantees text[];
    v_now      text[];
    v_g        text;
    v_hdr      text := 'p_blocked text[] DEFAULT NULL::text[])';
    v_call     text := E'            p_blocked     := p_blocked,\n';
    v_new      text;
BEGIN
    IF v_old IS NULL THEN
        RAISE NOTICE 'ℹ️ taki_home_rail تقبل القسمَ والفئةَ سلفاً — لا تغيير';
        RETURN;
    END IF;

    v_def   := pg_get_functiondef(v_old);
    v_owner := (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid = v_old);
    v_cmt   := obj_description(v_old, 'pg_proc');
    -- من يملك التنفيذَ اليوم (عدا المالك) — يُنسخ كما هو بعد الحذف
    SELECT array_agg(g ORDER BY g) INTO v_grantees FROM (
        SELECT DISTINCT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(a.grantee)) END AS g
          FROM pg_proc p CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
         WHERE p.oid = v_old AND a.privilege_type = 'EXECUTE' AND a.grantee <> p.proowner) s;

    IF (length(v_def) - length(replace(v_def, v_hdr, ''))) / length(v_hdr) <> 1 THEN
        RAISE EXCEPTION E'🔴 v17.30: مرساةُ توقيع taki_home_rail ليست مرّةً واحدة. لم يتغيّر شيء. النصُّ الحيّ:\n%', v_def;
    END IF;
    IF (length(v_def) - length(replace(v_def, v_call, ''))) / length(v_call) <> 1 THEN
        RAISE EXCEPTION E'🔴 v17.30: مرساةُ نداء browse_deals في taki_home_rail ليست مرّةً واحدة. لم يتغيّر شيء. النصُّ الحيّ:\n%', v_def;
    END IF;

    v_new := replace(v_def, v_hdr,
        'p_blocked text[] DEFAULT NULL::text[], p_category text DEFAULT NULL::text, p_gender text DEFAULT NULL::text)');
    v_new := replace(v_new, v_call, v_call
        || E'            -- v17.30 — رقاقتا القسم والفئة: تُمرَّران كما هما، ومعناهما في browse_deals وحدها.\n'
        || E'            p_category    := p_category,\n'
        || E'            p_gender      := p_gender,\n');

    -- القديمةُ أوّلاً: لو بقيت لصار نداءُ الحمولة (تسعةُ معاملات) ملتبساً بين اثنتين.
    DROP FUNCTION public.taki_home_rail(text,text,integer,text,text,boolean,text,text,text[]);
    EXECUTE v_new;

    EXECUTE format('ALTER FUNCTION %s OWNER TO %I', v_sig, v_owner);
    IF v_cmt IS NOT NULL THEN
        EXECUTE format('COMMENT ON FUNCTION %s IS %L', v_sig, v_cmt);
    END IF;

    -- المنحُ: يُمحى ما منحته الإنشاءُ تلقائياً، ثمّ يُعاد منحُ القديمة حرفاً
    FOR v_g IN
        SELECT DISTINCT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(a.grantee)) END
          FROM pg_proc p CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
         WHERE p.oid = v_sig::regprocedure AND a.grantee <> p.proowner
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %s', v_sig, v_g);
    END LOOP;
    FOREACH v_g IN ARRAY COALESCE(v_grantees, ARRAY[]::text[]) LOOP
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %s', v_sig, v_g);
    END LOOP;

    SELECT array_agg(g ORDER BY g) INTO v_now FROM (
        SELECT DISTINCT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(a.grantee)) END AS g
          FROM pg_proc p CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
         WHERE p.oid = v_sig::regprocedure AND a.privilege_type = 'EXECUTE' AND a.grantee <> p.proowner) s;
    IF v_now IS DISTINCT FROM v_grantees THEN
        RAISE EXCEPTION '🔴 v17.30: منحُ taki_home_rail بعد البناء (%) غيرُ منحها قبله (%). لم يتغيّر شيء.',
            array_to_string(v_now, ','), array_to_string(v_grantees, ',');
    END IF;

    RAISE NOTICE '✅ taki_home_rail تقبل القسمَ والفئة (المالكُ % والمنحُ % كما كانا)',
        v_owner, array_to_string(v_grantees, '،');
END
$rail$;

-- ④ الرفّان معاً — بالقسم والفئة، في نداءٍ واحد
CREATE OR REPLACE FUNCTION public.taki_home_rails(
    p_category   text    DEFAULT NULL,
    p_gender     text    DEFAULT NULL,
    p_city       text    DEFAULT NULL,
    p_region     text    DEFAULT NULL,
    p_expand     boolean DEFAULT true,
    p_mall       text    DEFAULT NULL,
    p_blocked    text[]  DEFAULT NULL,
    p_rail_limit int     DEFAULT 8
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE
    v_rail_limit int := LEAST(GREATEST(COALESCE(p_rail_limit, 8), 1), 24);
BEGIN
    RETURN jsonb_build_object(
        -- «وصل حديثاً»: الأحدثُ أوّلاً (أمرُ ناصر ١٠ ديسمبر ٢٠٢٦)
        'fresh',  public.taki_home_rail('new', 'live', v_rail_limit,
                      p_city, p_region, p_expand, p_mall, NULL, p_blocked, p_category, p_gender),
        -- «ينتهي قريباً»: يُفرز بالإلحاح ويُرشَّح به معاً (v16.86)
        'ending', public.taki_home_rail('ending', 'ending', v_rail_limit,
                      p_city, p_region, p_expand, p_mall, NULL, p_blocked, p_category, p_gender)
    );
END
$fn$;

COMMENT ON FUNCTION public.taki_home_rails(text,text,text,text,boolean,text,text[],integer) IS
'v17.30 — رفّا «وصل حديثاً» و«ينتهي قريباً» في الرئيسية بقسمٍ وفئة. taki_home_payload تضمّهما منها بلا مرشِّح، والموقعُ يناديها حين تُختار رقاقة. معنى الرقاقة في browse_deals وحدها.';

-- نفسُ سطح أختها (المالكُ والمنح)، لا أوسع
DO $own$
BEGIN
    EXECUTE format('ALTER FUNCTION public.taki_home_rails(text,text,text,text,boolean,text,text[],integer) OWNER TO %I',
        (SELECT pg_get_userbyid(proowner) FROM pg_proc
          WHERE oid = 'public.taki_home_payload(text,text,boolean,text,text,text[],integer,integer)'::regprocedure));
END
$own$;
REVOKE ALL ON FUNCTION public.taki_home_rails(text,text,text,text,boolean,text,text[],integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.taki_home_rails(text,text,text,text,boolean,text,text[],integer) TO anon, authenticated, service_role;

-- ⑤ الحمولةُ تأخذ رفّيها من الدالّة نفسِها — من نصّها الحيّ
DO $payload$
DECLARE
    v_def  text := pg_get_functiondef('public.taki_home_payload(text,text,boolean,text,text,text[],integer,integer)'::regprocedure);
    v_old  text := E'        \'fresh\', public.taki_home_rail(\'new\', \'live\', v_rail_limit,\n'
                || E'                        p_city, p_region, p_expand, p_mall, NULL, p_blocked),\n'
                || E'        -- v16.86 — «ينتهي قريباً»: يُفرز بالإلحاح ويُرشَّح به معاً.\n'
                || E'        \'ending\', public.taki_home_rail(\'ending\', \'ending\', v_rail_limit,\n'
                || E'                        p_city, p_region, p_expand, p_mall, NULL, p_blocked),\n';
    v_end  text := E'\n    );\nEND';
    v_call text := 'public.taki_home_rails(NULL, NULL, p_city, p_region, p_expand, p_mall, p_blocked, v_rail_limit)';
    v_new  text;
BEGIN
    IF position(v_call IN v_def) > 0 THEN
        RAISE NOTICE 'ℹ️ الحمولةُ تأخذ رفّيها من taki_home_rails سلفاً — لا تغيير';
        RETURN;
    END IF;
    IF (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 THEN
        RAISE EXCEPTION E'🔴 v17.30: مرساةُ الرفّين في taki_home_payload ليست مرّةً واحدة. لم يتغيّر شيء. النصُّ الحيّ:\n%', v_def;
    END IF;
    IF (length(v_def) - length(replace(v_def, v_end, ''))) / length(v_end) <> 1 THEN
        RAISE EXCEPTION E'🔴 v17.30: مرساةُ ختام taki_home_payload ليست مرّةً واحدة. لم يتغيّر شيء. النصُّ الحيّ:\n%', v_def;
    END IF;

    v_new := replace(v_def, v_old,
           E'        -- v17.30 — «وصل حديثاً» و«ينتهي قريباً» يُضمّان في الختام من taki_home_rails:\n'
        || E'        --          تعريفُهما في مكانٍ واحد، والموقعُ يناديها بالقسم والفئة حين تُختار رقاقة.\n');
    v_new := replace(v_new, v_end, E'\n    ) || ' || v_call || E';\nEND');

    -- التوقيعُ نفسُه ⇒ استبدالٌ لا نسخةٌ ثانية، والمنحُ والمالكُ يبقيان.
    EXECUTE v_new;
    RAISE NOTICE '✅ الحمولةُ تأخذ رفّيها من taki_home_rails';
END
$payload$;

-- ⑥ الاختبارُ الذاتيّ — قبل COMMIT، بدور الزائر، وبلا كتابة
DO $t$
DECLARE
    v_bad    text[] := ARRAY[]::text[];
    v_ran    int := 0;
    v_want   int;
    v_n      int;
    v_body   text;
    v_live_a int;      -- العروضُ النشطة كما يراها المالك
    v_live   int;      -- … وكما يراها الزائر
    v_cats   text[];
    v_gens   text[];
    v_city   text;
    v_region text;
    v_v      text;
    v_pay    jsonb;
    v_pay_c  jsonb;
    v_r0     jsonb;
    v_rall   jsonb;
    v_rcity  jsonb;
    v_cases  jsonb := '[]'::jsonb;
    v_c      jsonb;
    v_col    text;
    v_side   text;
    v_rows   int := 0;
    v_cut    int := 0;
BEGIN
    -- (أ) بنيويّاً
    SELECT count(*) INTO v_n FROM pg_proc
     WHERE pronamespace = 'public'::regnamespace AND proname = 'taki_home_rail';
    IF v_n <> 1 THEN v_bad := v_bad || format('لـtaki_home_rail %s نسخة', v_n); END IF;
    v_ran := v_ran + 1;

    IF to_regprocedure('public.taki_home_rail(text,text,integer,text,text,boolean,text,text,text[],text,text)') IS NULL THEN
        v_bad := v_bad || 'taki_home_rail بلا معاملَي القسم والفئة'::TEXT;
    END IF;
    IF to_regprocedure('public.taki_home_rails(text,text,text,text,boolean,text,text[],integer)') IS NULL THEN
        v_bad := v_bad || 'taki_home_rails غائبة'::TEXT;
    END IF;
    v_ran := v_ran + 2;

    SELECT count(*) INTO v_n FROM pg_proc
     WHERE pronamespace = 'public'::regnamespace
       AND proname IN ('taki_home_rail', 'taki_home_rails', 'taki_home_payload')
       AND (prosecdef OR provolatile <> 's');
    IF v_n <> 0 THEN v_bad := v_bad || 'دالّةٌ من الثلاث ليست INVOKER ثابتة (STABLE)'::TEXT; END IF;
    v_ran := v_ran + 1;

    FOREACH v_v IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF NOT has_function_privilege(v_v, 'public.taki_home_rails(text,text,text,text,boolean,text,text[],integer)', 'EXECUTE')
           OR NOT has_function_privilege(v_v, 'public.taki_home_rail(text,text,integer,text,text,boolean,text,text,text[],text,text)', 'EXECUTE')
           OR NOT has_function_privilege(v_v, 'public.taki_home_payload(text,text,boolean,text,text,text[],integer,integer)', 'EXECUTE') THEN
            v_bad := v_bad || format('الدورُ %s لا يملك تنفيذَ الدوالّ الثلاث', v_v);
        END IF;
        v_ran := v_ran + 1;
    END LOOP;

    SELECT regexp_replace(prosrc, '--[^\n]*', '', 'g') INTO v_body FROM pg_proc
     WHERE oid = 'public.taki_home_payload(text,text,boolean,text,text,text[],integer,integer)'::regprocedure;
    IF position('|| public.taki_home_rails(NULL, NULL, p_city, p_region, p_expand, p_mall, p_blocked, v_rail_limit)' IN v_body) = 0 THEN
        v_bad := v_bad || 'الحمولةُ لا تضمّ رفّيها من taki_home_rails'::TEXT;
    END IF;
    IF position($q$'fresh', public.taki_home_rail($q$ IN v_body) > 0 OR position($q$'ending', public.taki_home_rail($q$ IN v_body) > 0 THEN
        v_bad := v_bad || 'الحمولةُ ما زالت تبني الرفّين بنفسها — تعريفان سينحرفان'::TEXT;
    END IF;
    IF position($q$'trending', public.taki_home_rail('demand', 'live', v_rail_limit,$q$ IN v_body) = 0 THEN
        v_bad := v_bad || '«الأكثر تداولاً» تغيّر — وأمرُ ناصر أن يبقى'::TEXT;
    END IF;
    v_ran := v_ran + 3;

    -- (ب) سلوكيّاً، بدور الزائر — ثمّ يُعاد الدورُ قبل أيّ حكم (درس v14.77)
    SELECT count(*) INTO v_live_a FROM public.deals WHERE status = 'active';

    SET LOCAL ROLE anon;
    SELECT count(*) INTO v_live FROM public.deals WHERE status = 'active';
    -- الأقسامُ والفئاتُ الحيّة، ومعها قيمةٌ لا عرضَ لها أغلبَ الظنّ (الرفُّ يقصر
    -- حينها على ما قيمتُه «الكل»). و UNION يُسقط المكرَّر فلا تتصادم حالتان.
    SELECT array_agg(c ORDER BY c) INTO v_cats FROM (
        (SELECT DISTINCT category AS c FROM public.deals
          WHERE status = 'active' AND COALESCE(category, '') NOT IN ('', 'all')
          ORDER BY 1 LIMIT 12)
        UNION SELECT 'Other') s;
    SELECT array_agg(g ORDER BY g) INTO v_gens FROM (
        (SELECT DISTINCT gender AS g FROM public.deals
          WHERE status = 'active' AND COALESCE(gender, '') NOT IN ('', 'all')
          ORDER BY 1 LIMIT 6)
        UNION SELECT 'kids') s;
    SELECT city, region INTO v_city, v_region FROM public.deals
     WHERE status = 'active' AND COALESCE(city, '') <> ''
     ORDER BY created_at DESC, id LIMIT 1;

    v_pay  := public.taki_home_payload();
    v_r0   := public.taki_home_rails();
    v_rall := public.taki_home_rails('all', 'all');
    IF v_city IS NOT NULL THEN
        v_pay_c := public.taki_home_payload(p_city := v_city, p_region := v_region);
        v_rcity := public.taki_home_rails(p_city := v_city, p_region := v_region);
    END IF;

    FOREACH v_v IN ARRAY v_cats LOOP
        v_cases := v_cases || jsonb_build_array(jsonb_build_object('kind', 'category', 'v', v_v,
            'rails',  public.taki_home_rails(v_v, NULL),
            'fresh',  COALESCE(public.browse_deals(p_category := v_v, p_sort := 'new', p_mode := 'live', p_limit := 8)->'rows', '[]'::jsonb),
            'ending', COALESCE(public.browse_deals(p_category := v_v, p_sort := 'ending', p_mode := 'ending', p_limit := 8)->'rows', '[]'::jsonb)));
    END LOOP;
    FOREACH v_v IN ARRAY v_gens LOOP
        v_cases := v_cases || jsonb_build_array(jsonb_build_object('kind', 'gender', 'v', v_v,
            'rails',  public.taki_home_rails(NULL, v_v),
            'fresh',  COALESCE(public.browse_deals(p_gender := v_v, p_sort := 'new', p_mode := 'live', p_limit := 8)->'rows', '[]'::jsonb),
            'ending', COALESCE(public.browse_deals(p_gender := v_v, p_sort := 'ending', p_mode := 'ending', p_limit := 8)->'rows', '[]'::jsonb)));
    END LOOP;
    RESET ROLE;

    IF v_live_a > 0 AND v_live = 0 THEN
        v_bad := v_bad || format('الزائرُ لا يرى أيَّ عرضٍ نشط (المالكُ يرى %s) — الاختبارُ كان سيمرّ فارغاً', v_live_a);
    END IF;
    v_ran := v_ran + 1;

    -- الحمولةُ بعد البناء = الحمولةُ قبله، حرفاً بحرف (كلُّ المفاتيح، لا الرفّان وحدهما)
    IF v_pay IS DISTINCT FROM current_setting('taki.v1730_pay')::jsonb THEN
        v_bad := v_bad || 'الحمولةُ تغيّرت بالهجرة — وما يراه الزائرُ بلا رقاقةٍ يجب أن يبقى كما هو'::TEXT;
    END IF;
    IF COALESCE(v_city, '') IS DISTINCT FROM current_setting('taki.v1730_city') THEN
        v_bad := v_bad || 'مدينةُ الاختبار تغيّرت بين اللقطتين — المعاملةُ ليست لقطةً واحدة'::TEXT;
    ELSIF v_city IS NOT NULL AND v_pay_c IS DISTINCT FROM current_setting('taki.v1730_pay_c')::jsonb THEN
        v_bad := v_bad || format('حمولةُ المدينة %s تغيّرت بالهجرة', v_city);
    END IF;
    v_ran := v_ran + 2;

    -- الحمولةُ = الرفّان بلا مرشِّح، حرفاً بحرف
    IF (v_pay->'fresh') IS DISTINCT FROM (v_r0->'fresh') THEN
        v_bad := v_bad || 'رفُّ «وصل حديثاً» في الحمولة يختلف عن taki_home_rails'::TEXT;
    END IF;
    IF (v_pay->'ending') IS DISTINCT FROM (v_r0->'ending') THEN
        v_bad := v_bad || 'رفُّ «ينتهي قريباً» في الحمولة يختلف عن taki_home_rails'::TEXT;
    END IF;
    -- و«الكل» ليست مرشِّحاً
    IF v_rall IS DISTINCT FROM v_r0 THEN
        v_bad := v_bad || 'رقاقتا «الكل» غيّرتا الرفّين'::TEXT;
    END IF;
    -- ومفاتيحُ الحمولة كما كانت، لا أكثرَ ولا أقلّ
    IF (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(v_pay) k)
       IS DISTINCT FROM ARRAY['banners', 'coming', 'contests', 'ending', 'fresh', 'season', 'trending'] THEN
        v_bad := v_bad || format('مفاتيحُ الحمولة تغيّرت: %s',
            (SELECT string_agg(k, ',' ORDER BY k) FROM jsonb_object_keys(v_pay) k));
    END IF;
    v_ran := v_ran + 4;

    IF v_city IS NOT NULL THEN
        IF (v_pay_c->'fresh') IS DISTINCT FROM (v_rcity->'fresh')
           OR (v_pay_c->'ending') IS DISTINCT FROM (v_rcity->'ending') THEN
            v_bad := v_bad || format('نطاقُ المدينة %s: الحمولةُ والرفّان يختلفان', v_city);
        END IF;
        v_ran := v_ran + 1;
    END IF;

    -- كلُّ رقاقة: كلُّ صفٍّ يطابقها (أو قيمتُه «الكل»)، والرفُّ = browse_deals نفسُها حرفاً
    FOR v_c IN SELECT x FROM jsonb_array_elements(v_cases) x LOOP
        v_col := v_c->>'kind';                  -- عمودُ الصفّ: category أو gender
        v_v   := v_c->>'v';
        FOREACH v_side IN ARRAY ARRAY['fresh', 'ending'] LOOP
            v_rows := v_rows + jsonb_array_length(COALESCE(v_c->'rails'->v_side, '[]'::jsonb));
            IF EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(v_c->'rails'->v_side, '[]'::jsonb)) r
                        WHERE COALESCE(r->>v_col, '') NOT IN (v_v, 'all')) THEN
                v_bad := v_bad || format('%s=%s: في «%s» صفٌّ لا يطابق', v_col, v_v, v_side);
            END IF;
            IF COALESCE(v_c->'rails'->v_side, '[]'::jsonb) IS DISTINCT FROM (v_c->v_side) THEN
                v_bad := v_bad || format('%s=%s: «%s» لا يساوي browse_deals بالمرشِّح نفسِه', v_col, v_v, v_side);
            END IF;
            v_ran := v_ran + 2;
        END LOOP;
        -- كم صفّاً أسقطته الرقاقةُ من «وصل حديثاً» غيرِ المرشَّح؟ (أثرُها مقيساً، للتقرير)
        v_cut := v_cut + (SELECT count(*) FROM jsonb_array_elements(COALESCE(v_r0->'fresh', '[]'::jsonb)) r
                           WHERE COALESCE(r->>v_col, '') NOT IN (v_v, 'all'))::int;
    END LOOP;

    -- اختبارٌ يستطيع أن يجري صفرَ حالةٍ بصمت ليس اختباراً: العددُ يُحسب من المدخلات
    v_want := 1 + 2 + 1 + 2 + 3 + 1 + 2 + 4
            + CASE WHEN v_city IS NOT NULL THEN 1 ELSE 0 END
            + 4 * (cardinality(v_cats) + cardinality(v_gens));
    IF v_ran <> v_want OR jsonb_array_length(v_cases) <> cardinality(v_cats) + cardinality(v_gens) THEN
        v_bad := v_bad || format('جرت %s حالةً والمطلوبُ %s', v_ran, v_want);
    END IF;

    IF array_length(v_bad, 1) > 0 THEN
        RAISE EXCEPTION E'🔴 v17.30: الاختبارُ الذاتيّ فشل — لم يتغيّر شيء:\n❌ %', array_to_string(v_bad, E'\n❌ ');
    END IF;
    RAISE NOTICE '✅ الاختبارُ الذاتيّ: % حالةً · % قسماً و% فئةً · % صفّاً فُحص · % صفّاً أسقطته الرقاقاتُ من «وصل حديثاً» · الزائرُ يرى % عرضاً نشطاً',
        v_ran, cardinality(v_cats), cardinality(v_gens), v_rows, v_cut, v_live;
END
$t$;

-- PostgREST يقرأ الدالّةَ الجديدة دون انتظار (يصل الإشعارُ عند COMMIT)
NOTIFY pgrst, 'reload schema';

COMMIT;

-- ⑦ للقراءة — أوّلُ سطرٍ اسمُ الخادم
SELECT 'الخادم: ' || COALESCE(inet_server_addr()::text, 'مقبسٌ محلّيّ') || ' · القاعدة: ' || current_database() AS "v17.30"
UNION ALL SELECT '✅ taki_home_rail تقبل القسمَ والفئة — ونسخةٌ واحدةٌ بالاسم'
UNION ALL SELECT '✅ taki_home_rails تُعيد «وصل حديثاً» و«ينتهي قريباً» بالمرشِّح'
UNION ALL SELECT '✅ الحمولةُ تأخذ الرفّين منها — و«الأكثر تداولاً» كما هو';
