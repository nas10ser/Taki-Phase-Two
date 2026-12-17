-- ═══════════════════════════════════════════════════════════════════════════
-- v17.22 — **أسماءٌ إنجليزيّةٌ للمواقع الناقصة** (ثمانٍ وثمانون)
-- ═══════════════════════════════════════════════════════════════════════════
-- بلاغُ ناصر (١٧ ديسمبر ٢٠٢٦): «أسماءُ المدن في اللغة الإنجليزيّة بالعربي».
--
-- القياس: `locations` على جدة = ٢٣٥ صفّاً، منها **١٤٧ فقط** بإنجليزيّة.
-- والكتالوجُ المحزوم في `src/data/mock.ts` كاملٌ ٢٣٤/٢٣٤ — و`replaceLocations`
-- كانت **تمسحه** وتضع صفوفَ القاعدة الناقصة مكانه، فتعود ٨٨ سوقاً للعربيّة.
-- أُصلح الدمجُ في الواجهة (لا يهدم حقلٌ فارغٌ حقلاً مملوءاً)، وهذه الهجرةُ
-- تجعل **القاعدةَ نفسَها** صادقةً فلا تعتمد اللوحةُ على ارتدادٍ في المتصفّح.
--
-- 🪤 والقيمُ **منقولةٌ من الكتالوج المحزوم** لا مخترَعة: ٨٨/٨٨ لها مقابلٌ
--    موثّقٌ فيه (قِيس قبل التوليد)، ولا يُكتب اسمٌ لم يكن موجوداً عندنا.
-- 🪤 ولا تُدهَس قيمةٌ قائمة: الشرطُ على الفارغ وحده، فتبقى تعديلاتُ اللوحة.

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION 'هذه هجرةُ إنتاج — ومُنعت على المختبر (طوكيو).';
    END IF;
END $guard$;

BEGIN;

WITH src(id, name_en) AS (VALUES
    ('abha_mall', 'Abha Mall'),
    ('abraj_bait', 'Abraj Al Bait'),
    ('ahsa_mall', 'Al Ahsa Mall'),
    ('ahsa_souq', 'Al Suwaiq Souq in Al Ahsa'),
    ('al_alyat_mall', 'Al Aliyah Mall'),
    ('andalus_jeddah', 'Andalus Mall'),
    ('arar_mall', 'Arar Mall'),
    ('asir_mall', 'Asir Mall'),
    ('avenues_riyadh', 'The Avenues'),
    ('aziz_mall', 'Al Aziz Mall'),
    ('aziziyah_souq', 'Al Aziziyah Souq'),
    ('baha_mall', 'Al Baha Mall'),
    ('baha_souq', 'Al Khamis Souq in Al Baha'),
    ('balad_souq', 'Al Balad Souq'),
    ('barzan_souq', 'Barzan Souq'),
    ('batha_souq', 'Al Batha Souq'),
    ('bawadi_souq', 'Al Bawadi Souq'),
    ('buraidah_souq', 'Buraydah Central Souq'),
    ('cena_mall', 'Centria Mall'),
    ('dana_mall', 'Al Dana Mall'),
    ('darin_mall', 'Darin Mall'),
    ('dhahran_mall', 'Dhahran Mall'),
    ('dira_souq', 'Al Dirah Souq'),
    ('diyafa_mall', 'Al Diyafa Mall'),
    ('fanateer_mall', 'Fanateer Mall'),
    ('granada_riyadh', 'Granada Mall'),
    ('hail_mall', 'Hail Mall'),
    ('hamra_mall', 'Al Hamra Mall'),
    ('hayat_mall', 'Hayat Mall'),
    ('heraa_mall', 'Haifa Mall'),
    ('hijaz_mall', 'Al Hijaz Souq'),
    ('jawhara_mall', 'Al Jawharah Mall'),
    ('jazan_mall', 'Kadi Mall'),
    ('jazan_souq', 'Jazan Inner Souq (Al Balad)'),
    ('jouf_mall', 'Al Jouf Plaza'),
    ('jouf_souq', 'Sakaka Popular Souq'),
    ('jouri_mall', 'Jouri Mall'),
    ('jubail_mall', 'Jubail Mall'),
    ('khamis_mall', 'Khamis Avenue'),
    ('kharj_mall', 'Al Kharj Mall'),
    ('kingdom_mall', 'Kingdom Centre'),
    ('makkah_mall', 'Makkah Mall'),
    ('mall_dhahran', 'Amwaj Mall'),
    ('mall_of_arabia', 'Mall of Arabia'),
    ('manar_mall', 'Al Manar Mall'),
    ('marina_mall', 'Marina Mall'),
    ('mikhwah_souq', 'Al Makhwah Popular Souq'),
    ('mushait_mall', 'Mojan Park'),
    ('najran_mall', 'Najran Mall'),
    ('najran_souq', 'Al Janabi Popular Souq'),
    ('nakheel_buraidah', 'Nakheel Plaza'),
    ('nakheel_dammam', 'Nakheel Mall Dammam'),
    ('nakheel_riyadh', 'Nakheel Mall'),
    ('noor_mall', 'Al Noor Mall'),
    ('othaim_buraidah', 'Othaim Mall Buraydah'),
    ('othaim_dammam', 'Othaim Mall Dammam'),
    ('othaim_riyadh', 'Othaim Mall'),
    ('ovais_souq', 'Al Owais Souq'),
    ('panorama_riyadh', 'Panorama Mall'),
    ('qaisariyyah_souq', 'Qaisariyah Souq'),
    ('qasr_mall', 'Al Qasr Mall'),
    ('quba_souq', 'Quba Souq'),
    ('qurayyat_mall', 'Qurayyat Mall'),
    ('rashid_mall_abha', 'Rashid Mall Abha'),
    ('rashid_mall_jazan', 'Rashid Mall Jazan'),
    ('rashid_mall_madinah', 'Al Rashid Mega Mall'),
    ('rashid_mega_mall', 'Rashid Mega Mall'),
    ('rass_mall', 'Ar Rass Mall'),
    ('red_sea_mall', 'Red Sea Mall'),
    ('riyadh_gallery', 'Riyadh Gallery'),
    ('riyadh_park', 'Riyadh Park'),
    ('roshen_mall', 'Roshan Mall'),
    ('salam_mall_jeddah', 'Al Salam Mall'),
    ('salma_mall', 'Salma Mall'),
    ('shatea_souq', 'Al Shati Souq'),
    ('souq_thulathi', 'Tuesday Souq'),
    ('stars_avenue', 'Stars Avenue'),
    ('suwaileh_souq', 'Al Suwailem Markets'),
    ('tabuk_park', 'Tabuk Park'),
    ('tabuk_souq', 'Tabuk Popular Souq'),
    ('taibah_souq', 'Taibah Souq'),
    ('taif_heart', 'Heart of Taif'),
    ('tala_mall', 'Tala Mall'),
    ('tariq_souq', 'Tariq Souq'),
    ('unaizah_mall', 'Unaizah Mall'),
    ('venezia_mall', 'Venezia Mall'),
    ('via_riyadh', 'Via Riyadh'),
    ('yanbu_mall', 'Yanbu Mall')
), done AS (
    UPDATE public.locations l
       SET name_en = s.name_en
      FROM src s
     WHERE l.id = s.id
       AND COALESCE(btrim(l.name_en), '') = ''
    RETURNING 1
)
SELECT count(*) AS "مواقعُ مُلئت" FROM done;

DO $verify$
DECLARE v_missing int; v_total int;
BEGIN
    SELECT count(*) FILTER (WHERE COALESCE(btrim(name_en),'') = ''), count(*)
      INTO v_missing, v_total FROM public.locations;
    IF v_missing > 0 THEN
        RAISE EXCEPTION 'بقي % موقعاً بلا اسمٍ إنجليزيّ من %', v_missing, v_total;
    END IF;
    RAISE NOTICE '✅ % موقعاً · كلُّها بأسماءٍ إنجليزيّة', v_total;
END $verify$;

COMMIT;
