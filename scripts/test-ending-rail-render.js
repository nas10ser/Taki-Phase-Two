#!/usr/bin/env node
/**
 * رفُّ «ينتهي قريباً» يُصيَّر فعلاً — بالتنفيذ لا بـgrep (v16.86)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر: «العرض الذي سينتهي قريباً لم يظهر في الصفحة الرئيسية — إذا
 *    كانت الكمّية أقلّ من ١٠ أو بقي أقلّ من يوم، مع عدّاد». وكان الرفُّ
 *    **غيرَ موجود**: بُنيت الشارةُ والفرزُ في v16.79 ولم يُبنَ الرفّ.
 *
 * 🪤 و`grep` لا يُثبت تصييراً: شرطُ عرضٍ مقلوبٌ يمرّ منه. فالمكوّنُ يُترجَم
 *    ثمّ **يُشغَّل** بـ`renderToStaticMarkup` ويُقرأ مخرَجُه.
 * 🪤 و`DealCard` وحدها تُستبدل بجذعٍ: هي تحتاج `AppContext` كاملاً، وليست
 *    موضعَ القياس — المقيسُ قراراتُ الرفّ (أيُّ شارةٍ · ومن يظهر · ومتى
 *    يختفي الرفُّ كلُّه).
 * 🪤 والمخرَجُ داخل المشروع: المكوّن ينادي `require('react')`.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const check = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };

console.log('\nرفُّ «ينتهي قريباً» — بالتصيير');

const out = fs.mkdtempSync(path.join(root, 'node_modules', '.cache-taki-ending-'));
const srcs = [
    'src/components/EndingSoonRail.tsx',
    'src/utils/helpers.ts',
    'src/utils/dealBadges.ts',
    'src/utils/arPlural.ts',
    'src/utils/tgLocation.ts',
    'src/data/mock.ts',
    // 🪤 `helpers.ts` يُعيد تصدير `waLink` من **خارج `src`**، فجذرُ الترجمة
    //    هو جذرُ المشروع لا `src` — وإلّا انكسر `require('../../shared/phone')`.
    'shared/phone.js',
].map(p => path.join(root, p));

const tsc = cp.spawnSync('npx', ['tsc', ...srcs,
    '--outDir', out, '--rootDir', root, '--allowJs',
    '--module', 'commonjs', '--target', 'es2019', '--jsx', 'react',
    '--esModuleInterop', '--skipLibCheck', '--moduleResolution', 'node',
], { cwd: root, encoding: 'utf8' });

if (tsc.status !== 0) {
    check('ترجمةُ الرفّ', false, String(tsc.stdout || tsc.stderr).slice(0, 600));
    fs.rmSync(out, { recursive: true, force: true });
    console.log(`\n❌ ${pass} ناجح · ${fail} فاشل\n`);
    process.exit(1);
}
check('ترجمةُ الرفّ', true);

// جذعُ البطاقة — يطبع اسمَ العرض ليُعرف من ظهر.
fs.writeFileSync(path.join(out, 'src', 'components', 'DealCard.js'),
    "const React=require('react');\n"
    + "module.exports=function(p){return React.createElement('div',{className:'card'},p.deal.itemName);};\n"
    + "module.exports.default=module.exports;\n");

const React = require(path.join(root, 'node_modules', 'react'));
const { renderToStaticMarkup } = require(path.join(root, 'node_modules', 'react-dom', 'server'));
const Rail = require(path.join(out, 'src', 'components', 'EndingSoonRail.js')).default;

const NOW = Date.now();
/** عرضٌ بعمرٍ بالدقائق من الآن. */
// 🪤 `bornAgo` لازمٌ: فخٌّ «منتهٍ» مولودٌ **الآن** وعمرُه دقيقةٌ ما زال حيّاً
//    دقيقةً كاملة — وأوّلُ صياغةٍ لهذا الاختبار سقطت بسببه، لا بسبب الرفّ.
const deal = (id, name, mins, qty, bornAgo = 0) => ({
    id, itemName: name, storeId: 's1', shopName: 'م', category: 'food',
    originalPrice: 10, discountedPrice: 10, images: [], description: '',
    createdAt: NOW - bornAgo, expiresInMinutes: mins, quantity: qty, status: 'active',
});

const render = (deals) => renderToStaticMarkup(React.createElement(Rail, {
    deals, isRTL: true, onOpen: () => {}, onViewAll: () => {},
}));

// ── ① الرفُّ يختفي حين لا ينطبق على شيء ─────────────────────────────────
check('رفٌّ بلا عروضٍ لا يُصيَّر إطلاقاً (لا عنوانَ فوق فراغ)',
    render([]) === '',
    'عنوانٌ فوق شريطٍ فارغ يبدو عطلاً');

// ── ② وما انتهى لا يظهر ولو أرسلته القاعدة ──────────────────────────────
const expired = render([deal('X', 'منتهٍ', 1, 50, 7200000)]);   // وُلد قبل ساعتين وعمرُه دقيقة
check('وما انتهى زمنُه لا يُصيَّر (شبكةُ أمانٍ فوق القاعدة)',
    expired === '' && !expired.includes('منتهٍ'),
    'القاعدةُ ترشّح لحظةَ الطلب، والصفحةُ تبقى مفتوحةً بعدها');

// ── ③ قريبُ الانتهاء ⇒ عدّادٌ تنازليّ ───────────────────────────────────
const soon = render([deal('A', 'قريبٌ جداً', 180, 50)]);   // ٣ ساعات · كمّيةٌ وفيرة
// 🪤 لا يُفحص بـ«⏰» وحدها: عنوانُ الرفّ «ينتهي قريباً ⏰» يحملها، فالفحصُ
//    كان يمرّ ولو لم تُصيَّر شارةُ عدٍّ واحدة. يُشترط رقمٌ بعدها.
check('قريبُ الانتهاء يُصيَّر مع عدّاد',
    soon.includes('قريبٌ جداً') && /⏰\s*\d/.test(soon),
    'طلبُ ناصر الصريح: «مع عدّاد وقتي نزول»');
check('والعدّادُ يقول الساعاتِ والدقائق لا ثوانيَ تتراكض',
    /⏰\s*2س\s*5[0-9]د/.test(soon),
    'المقروءُ من المخرَج: ' + (soon.match(/⏰[^<]*/) || ['(لا شيء)'])[0]);
check('وبلا شارةِ كمّيةٍ لأنها وفيرة',
    !soon.includes('📦'),
    '«بقي ٥٠» ليست ندرةً — وإظهارُها يُدرّب على تجاهل الشارة');

// ── ④ شحيحُ الكمّية وموعدُه بعيد ⇒ كمّيةٌ بلا عدّاد ─────────────────────
const low = render([deal('B', 'شحيحٌ', 43200, 4)]);        // ٣٠ يوماً · ٤ قطع
check('شحيحُ الكمّية يُصيَّر مع «بقي ٤»',
    low.includes('شحيحٌ') && low.includes('بقي 4'),
    'السببُ يُقال كما هو');
check('وبلا عدّادٍ إلى موعدٍ بعيدٍ لا علاقة له بسبب وجوده',
    !/⏰\s*\d/.test(low),
    '«٢٩ي ٢٣س» على بطاقةٍ في رفّ «ينتهي قريباً» تناقضٌ ظاهر');

// ── ⑤ واجتماعُهما يُظهر الاثنين ─────────────────────────────────────────
const both = render([deal('C', 'الاثنان', 120, 3)]);
check('واجتماعُ الشحّ وقربِ الموعد يُظهر الشارتين',
    /⏰\s*\d/.test(both) && both.includes('بقي 3'));

fs.rmSync(out, { recursive: true, force: true });
console.log(`\n${fail ? '❌' : '✅'} رفُّ «ينتهي قريباً»: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
