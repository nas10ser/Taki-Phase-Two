#!/usr/bin/env node
/**
 * build-store-screenshots.js — لقطاتُ المتجرين بالمقاسات التي تفرضها المتاجر.
 * ═══════════════════════════════════════════════════════════════════════════
 * التشغيل:  node scripts/build-store-screenshots.js
 *
 * 🔴 **المقاساتُ ليست اقتراحاً**: App Store Connect يرفض الرفعَ إن لم تكن
 *    اللقطةُ بالعرض والارتفاع بالضبط — بالبكسل لا بالنسبة. وقوقل تسقّف
 *    الضلعَ الأقصر بـ٣٢٠ والأطولَ بـ٣٨٤٠ وتشترط ٢–٨ لقطات.
 *
 * 🪤 ولا تُلتقط بتصغيرِ لقطةٍ كبيرة: التصغيرُ يُنتج نصّاً عربياً مشوّشاً،
 *    وأبل ترفض اللقطاتِ «المُمطَّطة». كلُّ مقاسٍ يُصوَّر بعرضِ نافذةٍ حقيقيّ
 *    ومعامل كثافةٍ صحيح، فيُعاد تخطيطُ الصفحة له.
 *
 * 🪤 والمصدرُ هو **الموقعُ الحيّ**: التطبيقُ يعرض نفسَ الواجهة حرفياً
 *    (حزمةٌ محليّةٌ من نفس `dist`)، فاللقطةُ صادقةٌ لا تمثيليّة. ولقطةٌ لا
 *    تطابق ما يراه المستخدم سببُ رفضٍ عند المتجرين معاً.
 */
const { capture } = require('./lib/cdp-shot');
const { DEMO_DEALS, imageHtml, DEMO_BANNERS, bannerHtml } = require('./lib/store-demo');
const { execFileSync } = require('child_process');
const os = require('os');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'store', 'screenshots');
const SITE = process.env.TAKI_SCREENSHOT_SITE || 'https://www.takisa.net';

// الوجهاتُ: شاشاتٌ عامّةٌ لا تحتاج تسجيلَ دخول، وتُظهر ما يفعله التطبيق.
/**
 * v16.65 — صورُ العروض التمثيليّة، تُولَّد مرّةً وتُمرَّر كـdata URI.
 * 🪤 ولا تُحفظ في المستودع: هي **للقطة وحدها**، ووجودُها ملفّاتٍ يُغري
 *    باستعمالها في التطبيق — وهي ليست منتجاتِ تاجرٍ حقيقيّ.
 */
/** مضيفٌ يسمح به `img-src` — والطلبُ لا يخرج إليه أصلاً (يُعترض). */
const DEMO_ORIGIN = 'https://api.takisa.net/storage/v1/object/public/deals/';

/** يُصوّر صفحةَ HTML واحدةً ويُعيد بايتاتِها base64. */
const shotHtml = (CH, dir, tag, html, w, h) => {
    const htmlPath = path.join(dir, tag + '.html');
    const png = path.join(dir, tag + '.png');
    fs.writeFileSync(htmlPath, html);
    execFileSync(CH, ['--headless=new', '--disable-gpu', '--hide-scrollbars',
        '--force-device-scale-factor=1', `--window-size=${w},${h}`,
        '--virtual-time-budget=3000', '--screenshot=' + png, 'file://' + htmlPath], { stdio: 'pipe' });
    return fs.readFileSync(png).toString('base64');
};

/**
 * 🔴 البنراتُ تُولَّد مع البطاقات — بلاغُ ناصر «لم تُغيّر صورةَ البنر».
 *    نسبتُها **٢٫٥:١** (`.banner-slider-card` في `src/styles.css`)، فـ١٥٠٠×٦٠٠.
 */
const buildDemoBanners = () => {
    const CH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    if (!fs.existsSync(CH)) return [];
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-ban-'));
    try {
        return DEMO_BANNERS.map((b, i) => ({
            title_ar: b.ar, title_en: b.en,
            img: DEMO_ORIGIN + 'banner-' + i + '.png?t=1',
            bytes: shotHtml(CH, dir, 'b' + i, bannerHtml(b, 1500, 600), 1500, 600),
        }));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};

const buildDemoImages = () => {
    const CH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    if (!fs.existsSync(CH)) return DEMO_DEALS.map(d => ({ ...d, img: null }));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-demo-'));
    try {
        return DEMO_DEALS.map((d, i) => {
            const html = path.join(dir, 'i' + i + '.html');
            const png = path.join(dir, 'i' + i + '.png');
            // 🪤 ٤٢٠ لا ٨٠٠: شريطُ «الأكثر تداولاً» يحمّل صورَه **دفعةً واحدة**
            //    (eager منذ v12.74)، وثماني صورٍ بـ٨٠٠×٨٠٠ مضمّنةً تكسر الترميزَ
            //    في المتصفّح بلا رأس فتظهر أيقونةُ صورةٍ مكسورة — قِيس. والبطاقةُ
            //    تُعرض بعرض ~١٨٠ نقطة، فـ٤٢٠ أوضحُ ممّا تُظهره الشاشة أصلاً.
            fs.writeFileSync(html, imageHtml(d, 420, 420));
            execFileSync(CH, ['--headless=new', '--disable-gpu', '--hide-scrollbars',
                '--force-device-scale-factor=1', '--window-size=420,420',
                '--virtual-time-budget=3000', '--screenshot=' + png, 'file://' + html], { stdio: 'pipe' });
            // 🔴 **رابطٌ على مضيفٍ مسموحٍ به، والبايتاتُ تُقدَّم بالاعتراض.**
            //    قِيس بمتغيّرٍ واحد: data URI يعمل في `/deals` و**ينكسر في شريط
            //    «الأكثر تداولاً»** على الرئيسيّة، ورابطٌ حقيقيٌّ يعمل في الاثنين.
            //    فلا يُستعمل `data:`؛ ويُعطى رابطٌ تحت `api.takisa.net` (يسمح به
            //    `img-src`) ثمّ يُعترض في المتصفّح فتُردّ هذه البايتات — فلا
            //    يُكتب شيءٌ على الإنتاج ولا يُطلب منه شيء.
            // 🔴 **وبلا العلامة `?t=1`.** قِيس بسردِ كلّ صورةٍ عرضُها
            //    الطبيعيُّ صفر: الواجهةُ تطلب `demo-N_t.jpg?t=1` لا
            //    `demo-N.png` — لأن `?t=1` تعني «لهذه الصورة توأمٌ مصغَّر»
            //    (`thumb.ts:THUMB_MARK`) فيبدّل `thumbUrl` الامتدادَ إلى
            //    `_t.jpg`. فالصورُ كلُّها كانت تُطلب باسمٍ لا يُعترض ولا
            //    يوجد ⇒ أيقونةُ صورةٍ مكسورةٍ في بطاقات المتجر. وبإسقاط
            //    العلامة يُرجع `thumbUrl` العنوانَ كما هو.
            return { ...d, img: DEMO_ORIGIN + 'demo-' + i + '.png',
                     bytes: fs.readFileSync(png).toString('base64') };
        });
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};

/**
 * 🔴 **المرساةُ تُؤطّر اللقطةَ على المحتوى** (بلاغُ ناصر: «الصورُ جدّاً
 *    سيّئة»). وكان محقّاً: أعلى كلِّ شاشةٍ ترويسةٌ وبحثٌ و**أربعةُ صفوفِ
 *    مرشِّحات**، فكانت اللقطةُ تُنفق ثلثَي إطارها في ضجيجِ تصفية وتقصّ
 *    بطاقاتِ المنتجات من منتصفها. والمرساةُ تلفُّ المستندَ فتُثبَّت
 *    الترويسةُ اللاصقةُ أعلاه (`.premium-bar`) والشريطُ أسفلَه — أي **نفسُ
 *    الشكل، ومحتوىً أفضل**، وهو بالضبط ما طلبه.
 * 🪤 و`anchorPad` كسرٌ من ارتفاع الشاشة يُترك **فوق** المرساة: الترويسةُ
 *    اللاصقةُ تغطّي أعلى الإطار، فبلا فسحةٍ يختفي أوّلُ ما نريد إظهاره
 *    خلفها (قِيس: بفسحةِ ٠٫٠٢ اختفى البنرُ كلُّه إلّا شريطاً).
 */
const PAGES = [
    { slug: 'home',   url: '/',       wait: 7000, anchor: '.home-banner-wrap',        anchorPad: 0.185 },
    { slug: 'deals',  url: '/deals',  wait: 8000, anchor: '.taki-deals-list-grid',    anchorPad: 0.215 },
    // 🔴 **الخريطةُ خرجت من طقم الهاتف** (قِيس ٢ ديسمبر): لقطةُ «حولي» تُظهر
    //    «النتائجُ القريبة (٠)» و«لا توجد عروضٌ في هذا النطاق» — لأن المتصفّحَ
    //    بلا رأسٍ لا موقعَ له، فالاستعلامُ يعود فارغاً مهما كان المحتوى
    //    التمثيليّ. ولقطةٌ تقول «لا نتائج» على صفحة المتجر تقرأ «تطبيقٌ فارغ».
    //    وصفحةُ العرض أقوى أصلاً: تُظهر المنتجَ والسعرَ قبل الخصم وبعده
    //    و«وفّر كذا» وزرَّ الحجز — أي **ما يفعله التطبيق** لا أين يقع.
    { slug: 'deal',   url: '/deal/1780072084641', wait: 8000, anchor: '.deal-hero-img', anchorPad: 0.215 },
];

// 🔴 الآيباد لا يُصوَّر على الخريطة: قِيس أنها **تتعثّر دائماً** عند
//    ٢٠٦٤×٢٧٥٢ (٥٫٧ ميجابكسل مع لوحة بلاطاتٍ حيّة) — تجمّدٌ في المحرّك لا
//    خطأٌ يُعالَج. وصفحةُ العرض أنسبُ للمتجر أصلاً: تُظهر المنتجَ والسعرَ
//    وزرَّ الحجز، أي **ما يفعله التطبيق** لا أين يقع.
const PAGES_IPAD = [
    { slug: 'home',  url: '/',       wait: 7000, anchor: '.home-banner-wrap',     anchorPad: 0.16 },
    { slug: 'deals', url: '/deals',  wait: 8000, anchor: '.taki-deals-list-grid', anchorPad: 0.16 },
    { slug: 'deal',  url: '/deal/1780072084641', wait: 8000, anchor: '.deal-hero-img', anchorPad: 0.16 },
];

/**
 * المقاسات. العرضُ المنطقيُّ × الكثافة = البكسل المطلوب بالضبط.
 * • آيفون ٦٫٩ بوصة (١٦ Pro Max): ١٣٢٠×٢٨٦٨ = 440×956 @3x
 * • آيفون ٦٫٥ بوصة (احتياطيّ)  : ١٢٤٢×٢٦٨٨ = 414×896 @3x
 * • آيباد ١٣ بوصة              : ٢٠٦٤×٢٧٥٢ = 1032×1376 @2x
 * • جوّال أندرويد               : ١٠٨٠×٢٣٤٠ = 360×780 @3x
 */
const SIZES = [
    { name: 'ios-6.9',     w: 440,  h: 956,  dpr: 3, px: [1320, 2868] },
    { name: 'ios-6.5',     w: 414,  h: 896,  dpr: 3, px: [1242, 2688] },
    { name: 'ios-ipad-13', w: 1032, h: 1376, dpr: 2, px: [2064, 2752], mobile: false },
    { name: 'android',     w: 360,  h: 780,  dpr: 3, px: [1080, 2340] },
];

/**
 * 🔴 بذرةُ التخزين المحلّي: بلا مدينةٍ محفوظة تفتح بوّابةُ «وين مدينتك؟»
 *    فوق الشاشة — وقد وقع ذلك فعلاً في أوّل محاولة، فخرجت اثنتا عشرة لقطةً
 *    كلُّها نافذةُ إذنٍ لا منتج. والمتجران يرفضان لقطةً تُظهر حاجزاً.
 *    والمدينةُ هنا **الرياض**: أكبرُ سوقٍ وأكثرُها عروضاً، فاللقطةُ تمتلئ.
 */
const SEED = {
    'taki_home_city': JSON.stringify({ regionId: 'riyadh', cityId: 'riyadh' }),
    'taki_live_loc_dismissed': '1',
    'taki_initialized_v8': 'true',
};

(async () => {
    // 🔴 **متصفّحٌ مستقلٌّ لكلّ مقاس** — آخرُ درسٍ في هذه السلسلة: حين تتجمّد
    //    لقطةٌ واحدة لا يتعافى **المتصفّحُ كلُّه**، لا الصفحةُ وحدها. جُرّبت
    //    صفحةٌ جديدةٌ لكلّ لقطة فبقي العطلُ ينتقل (٨ من ١٢). وبعزل العمليّة
    //    يصير أسوأُ ما يحدث: مقاسٌ واحدٌ يسقط والباقي سليم.
    //    والكلفةُ أربعُ عمليّاتِ متصفّحٍ بدل واحدة — دقائقُ معدودة.
    const shots = [];
const DEMO = buildDemoImages();
const BANNERS = buildDemoBanners();
console.log(`   · محتوىً تمثيليّ: ${DEMO.length} عرضاً · صورٌ مُولَّدة: ${DEMO.filter(d => d.img).length} · بنراتٌ مُصمَّمة: ${BANNERS.length}`);

    for (const size of SIZES) {
        try {
            const pages = size.name.includes('ipad') ? PAGES_IPAD : PAGES;
            shots.push(...await capture({ site: SITE, pages, sizes: [size], seed: SEED, outDir: OUT, demo: DEMO, banners: BANNERS }));
        } catch (e) {
            console.error(`   ❌ المقاس ${size.name}: ${e.message}`);
            for (const p of (size.name.includes('ipad') ? PAGES_IPAD : PAGES)) shots.push({ name: `${size.name}/${p.slug}`, w: 0, h: 0, want: size.px, bytes: 0 });
        }
    }

    let ok = 0, bad = 0;
    for (const s of shots) {
        const sizeOk = s.w === s.want[0] && s.h === s.want[1];
        const fullOk = s.bytes > 20000;      // لقطةٌ شبهُ فارغةٍ تمرّ بفحص المقاس وحده
        console.log(`   ${sizeOk && fullOk ? '✓' : '❌'} ${s.name.padEnd(22)} ${s.w}×${s.h}  ${(s.bytes/1024).toFixed(0)} ك.ب` +
                    (sizeOk ? '' : `  (المطلوب ${s.want[0]}×${s.want[1]})`) +
                    (fullOk ? '' : '  — لقطةٌ شبهُ فارغة'));
        if (sizeOk && fullOk) ok++; else bad++;
    }
    console.log(`\n${bad ? '❌' : '✅'} اللقطات: ${ok} سليمة · ${bad} فاشلة · في store/screenshots/`);
    if (bad) { console.error('   🪤 ومقاسٌ خاطئٌ واحد يكفي لرفض الرفعة كلِّها عند أبل.'); process.exit(1); }
})();
