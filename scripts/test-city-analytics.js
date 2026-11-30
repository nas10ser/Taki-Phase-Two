#!/usr/bin/env node
/**
 * تحليلُ المدن للتاجر — الحمولةُ حقيقيّة، والتحويلُ يُنفَّذ لا يُقرأ (v16.60)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 أمرُ ناصر: «لا يوجد تحليل للمدن — كم باع من منتجٍ معيّن في مدينةٍ معيّنة،
 *    يحتاجها التاجر لتحليل السوق».
 *    ولم يكن ينقص **خطُّ بيانات**: المدينةُ مخزَّنةٌ أصلاً في
 *    `deal_branches.city` و`deals.city`. قِيس على جدّة (٣٠ نوفمبر):
 *    ١٧ طلباً مدينتُها من الفرع · ٨٣ من العرض · **صفرٌ بلا مدينة**.
 *    فالناقصُ كان محورَ عرضٍ، وهجرةُ v16.60 أضافت مفتاحين إلى
 *    `seller_order_stats` — والدالّةُ أُعيد بناؤها من **نصّها الحيّ**.
 *
 * 🪤 والحمولةُ في `fixtures/` ليست مُختلَقة: هي مخرَجُ الدالّة **من جدّة**
 *    لتاجرٍ حقيقيّ (انتُحلت هويّتُه داخل معاملةٍ ثمّ ROLLBACK). فلو انحرف
 *    شكلُ المفاتيح على القاعدة انكشف هنا بدل أن ينكشف على جوّال التاجر.
 *
 * 🪤 ولماذا لا يُصيَّر المكوّن: `SellerAnalytics` يجلب في `useEffect`،
 *    و`renderToStaticMarkup` لا يُشغّل الآثار ولا jsdom في المشروع — فمنطقٌ
 *    داخلَه لا يُقاس بالتنفيذ. ولذلك خرج التحويلُ إلى `utils/sellerCityStats`،
 *    ويُفحص موضعُ التصيير بنيويّاً فوقه.
 */
const cp = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path');
const root = path.join(__dirname, '..');

let pass = 0, fail = 0;
const check = (n, ok, d) => {
    console.log(`${ok ? '  ✓' : '  ✗'} ${n}`);
    if (!ok && d) console.log('      ' + d);
    ok ? pass++ : fail++;
};
const strip = (s) => s.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/^[ \t]*\/\/.*$/gm, '');

console.log('\nتحليلُ المدن — تحويلٌ مُنفَّذ على حمولةٍ من جدّة');

// ── ١) التحويل: يُترجَم ويُشغَّل ───────────────────────────────────────────
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-city-'));
let M;
try {
    cp.execFileSync('npx', ['tsc', path.join(root, 'src/utils/sellerCityStats.ts'),
        '--outDir', out, '--module', 'commonjs', '--target', 'es2020',
        '--skipLibCheck', '--esModuleInterop'], { cwd: root, stdio: 'pipe' });
    M = require(path.join(out, 'sellerCityStats.js'));
} catch (e) {
    check('ترجمةُ `sellerCityStats.ts`', false, String(e.stdout || e.message).slice(0, 400));
}

let payload = null;
try { payload = JSON.parse(fs.readFileSync(path.join(root, 'scripts/fixtures/seller-city-stats.json'), 'utf8')); } catch (e) {
    check('قراءةُ الحمولة الحقيقيّة', false, e.message);
}

if (M && payload) {
    const cities = M.toCityRows(payload);
    const deals = M.toDealCityRows(payload);

    check('صفوفُ المدن تُبنى من الحمولة', cities.length === payload.cities.length,
        `${cities.length} ≠ ${payload.cities.length}`);
    check('الاسمُ عربيٌّ لا لصيقة', cities.some(c => /[؀-ۿ]/.test(c.label)),
        JSON.stringify(cities.map(c => c.label)));
    // 🔴 جوهرُ الطلب: الوحداتُ لا الطلبات — وهما يختلفان في الحمولة الحقيقيّة.
    const baha = cities.find(c => c.label === 'الباحة');
    check('الباحة: ٤٥ وحدة من ١٤ طلباً (وحداتٌ لا طلبات)',
        !!baha && baha.value === 45 && baha.orders === 14,
        JSON.stringify(baha));
    check('ومجموعُ الوحدات ≠ مجموعُ الطلبات في هذه الحمولة (وإلّا لم يُقَس شيء)',
        cities.reduce((a, c) => a + c.value, 0) !== cities.reduce((a, c) => a + c.orders, 0));

    check('صفوفُ المنتج×المدينة تُبنى', deals.length === payload.deal_cities.length,
        `${deals.length} ≠ ${payload.deal_cities.length}`);
    const mo = deals.find(r => r.name === 'مويه' && r.cityName === 'الباحة');
    check('«مويه» في «الباحة» = ٣٣ وحدة / ٧ طلبات (سؤالُ ناصر نصّاً)',
        !!mo && mo.units === 33 && mo.orders === 7, JSON.stringify(mo));

    // ── المرشِّح ──────────────────────────────────────────────────────────
    const tabs = M.cityTabsOf(deals);
    check('تبويباتُ المدن من النتيجة نفسِها، بلا تكرار',
        tabs.length === new Set(deals.map(r => r.city)).size && tabs.length > 1,
        JSON.stringify(tabs));
    const picked = M.filterByCity(deals, 'dammam');
    check('الترشيحُ بمدينةٍ يُصغّر القائمة ويُبقي مدينةً واحدة',
        picked.length > 0 && picked.length < deals.length && picked.every(r => r.city === 'dammam'),
        `${picked.length}/${deals.length}`);
    // 🪤 مدينةٌ اختِيرت ثمّ اختفت (تغيّرُ المدى) ⇒ الكلّ، لا جدولٌ فارغ.
    check('مدينةٌ غيرُ موجودةٍ ترتدّ إلى «الكل» لا إلى فراغ',
        M.filterByCity(deals, 'no_such_city').length === deals.length);
    check('و`null` تعني الكلّ', M.filterByCity(deals, null).length === deals.length);

    // ── الحمولاتُ المعطوبة لا تُسقط الشاشة ───────────────────────────────
    check('حمولةٌ فارغة ⇒ صفوفٌ فارغة لا انهيار',
        M.toCityRows(null).length === 0 && M.toDealCityRows(undefined).length === 0
        && M.toCityRows({ cities: 'nope' }).length === 0);
    // 🪤 `null` من مجموعٍ فارغ تصير صفراً لا NaN (درسُ `Number(null)`).
    const nullish = M.toCityRows({ cities: [{ city: 'x', units: null, orders: null, revenue: null }] })[0];
    check('قيمةٌ `null` تصير صفراً لا NaN', nullish.value === 0 && nullish.orders === 0,
        JSON.stringify(nullish));
}

// ── ٢) موضعُ التصيير: الشاشةُ تعرض الصفوف فعلاً ──────────────────────────
let ui = '';
try { ui = strip(fs.readFileSync(path.join(root, 'src/components/seller/SellerAnalytics.tsx'), 'utf8')); } catch { /* يسقط */ }
check('الشاشةُ تستورد التحويلَ ولا تُعيد كتابته',
    /from '\.\.\/\.\.\/utils\/sellerCityStats'/.test(ui) && !/stats\?\.deal_cities/.test(ui),
    'إمّا الاستيرادُ مفقود أو عاد المنطقُ نسخةً ثانيةً داخل المكوّن.');
check('قسمُ «المبيعات حسب المدينة» يُصيَّر من `cityRows`',
    /cityRows\.length > 0 &&/.test(ui) && /data=\{cityRows\.map/.test(ui),
    'القسمُ غائبٌ أو لا يقرأ `cityRows`.');
check('قسمُ «المنتج × المدينة» يُصيَّر من الصفوف **المُرشَّحة**',
    /shownDealCities\.slice\(/.test(ui) && !/\{dealCities\.map\(/.test(ui),
    'إمّا لا يُصيَّر، أو يُصيَّر من المصفوفة الخام فيصير المرشِّحُ حقلاً ميّتاً.');
check('ومفتاحُ المدى يُمرَّر إلى القاعدة (المدنُ تتبع المدى المختار)',
    /seller_order_stats'?,\s*\{\s*p_days:\s*range/.test(ui));

console.log(`\n${fail === 0 ? '✅' : '❌'} ناجح ${pass} · فاشل ${fail}\n`);
process.exit(fail === 0 ? 0 : 1);
