#!/usr/bin/env node
/**
 * check-canonical.js — v16.72
 * ---------------------------------------------------------------------------
 * 🔴 **العيبُ الذي وُلد هذا الحارسُ من قياسه.** كان `index.html` يحمل
 *    `<link rel="canonical" href="https://www.takisa.net/">`، فيعامله Parcel
 *    معاملةَ ملفٍّ في المشروع ويستبدله بـ`href=4f17003bd82aa371` — بصمةُ
 *    حزمةٍ بلا نطاق. وهي **نسبيّة**، فتُحلّ على كلّ مسارٍ إلى عنوانٍ آخر:
 *      /                      ⇒ /4f17003bd82aa371
 *      /terms                 ⇒ /4f17003bd82aa371
 *      /deal/1786045276470    ⇒ /deal/4f17003bd82aa371
 *
 *    والأثرُ مقيسٌ في Search Console لا مُستنتَج: العنوانُ الوهميّ
 *    `/deal/4f17003bd82aa371` — و**لا صفَّ له في القاعدة** — دخل الفهرس،
 *    وصفحاتُنا الحقيقيّةُ وُسمت «Alternate page with proper canonical tag»
 *    و«Duplicate, Google chose different canonical than user». ستُّ صفحاتٍ
 *    مفهرسةٌ من موقعٍ كامل.
 *
 * 🪤 **ولماذا لم يمسكه حارسٌ قائم؟** `fix-head-tags.js` كان يتحقّق أن كلمة
 *    `canonical` **موجودةٌ داخل `<head>`** — وهي موجودةٌ فعلاً، بقيمةٍ فاسدة.
 *    فحصُ الوجود لا يفحص الصحّة. (صنفُ «فحصٌ لا يستطيع أن يفشل».)
 *
 * العقدُ الآن: **لا وسمَ canonical ثابتاً إطلاقاً** — لا في المصدر ولا في
 * المُخرَج — ومصدرُه الوحيد `applyRouteSeo` التي تبنيه من `location.pathname`
 * فوق ثابتٍ مطلق. وهذا الحارسُ يرفض أيَّ عودةٍ للوسم الثابت، ويرفض انقطاعَ
 * السلك (استيراد · تصيير · بناءُ العنوان المطلق).
 */
const fs = require('fs');
const path = require('path');

const R = (...p) => path.join(__dirname, '..', ...p);
const read = (f) => (fs.existsSync(R(f)) ? fs.readFileSync(R(f), 'utf8') : null);

/** يجرّد التعليقات فلا يتّهم الحارسُ النصَّ الذي يحرسه (درس v15.00). */
const stripHtmlComments = (s) => s.replace(/<!--[\s\S]*?-->/g, '');
const stripJsComments = (s) =>
    s.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/^[ \t]*\/\/[^\n]*$/gm, '');

const fails = [];
const ok = [];
const check = (label, pass, hint) => (pass ? ok : fails).push(pass ? label : `${label}${hint ? ' — ' + hint : ''}`);

// ── ١) المصدر: لا وسمَ ثابتاً ────────────────────────────────────────────
const src = read('index.html');
if (src === null) { console.error('✗ لم أجد index.html'); process.exit(1); }
check('المصدر بلا <link rel=canonical> ثابت',
    !/<link[^>]+rel=["']?canonical/i.test(stripHtmlComments(src)),
    'Parcel سيُفسد قيمتَه — يُضبط من applyRouteSeo وحدها');

// ── ٢) المُخرَج: ولا وسمَ هناك أيضاً ─────────────────────────────────────
const dist = read('dist/index.html');
if (dist !== null) {
    check('المُخرَج بلا <link rel=canonical> ثابت',
        !/<link[^>]+rel=["']?canonical/i.test(dist),
        'وسمٌ في dist يعني أن Parcel أعاد حقنَه أو أن المصدر تغيّر');
} else {
    ok.push('(dist غير موجود — فُحص المصدر وحده)');
}

// ── ٣) السلك: المصدرُ الوحيد يبني عنواناً **مطلقاً** ─────────────────────
const seo = stripJsComments(read('src/utils/seo.ts') || '');
check('seo.ts: applyRouteSeo مُصدَّرة', /export const applyRouteSeo\s*=/.test(seo));
check('seo.ts: canonical يُبنى من ثابتٍ مطلق',
    /setCanonical\(\s*SITE\s*\+\s*path\s*\)/.test(seo),
    'لا يجوز عنوانٌ نسبيّ — هو أصلُ العيب');
check("seo.ts: SITE مطلقٌ بـhttps", /const SITE\s*=\s*'https:\/\/[^']+'/.test(seo));

const app = stripJsComments(read('src/App.tsx') || '');
check('App.tsx: يستورد applyRouteSeo', /import\s*\{[^}]*applyRouteSeo[^}]*\}\s*from\s*'\.\/utils\/seo'/.test(app));
check('App.tsx: RouteSeo مُعرَّف', /const RouteSeo:\s*React\.FC/.test(app));
check('App.tsx: RouteSeo مُصيَّر', /<RouteSeo\s*\/>/.test(app));

// ── ٤) كلُّ مسارٍ مجهولٍ يُمنع من الفهرس (v16.98) ────────────────────────
// 🔴 قِيس ١٤ ديسمبر ٢٠٢٦: `/4f17003bd82aa371` — عنوانٌ لا وجودَ له — فُهرس،
//    واختبارُ قوقل الحيُّ قال «Page can be indexed». السببُ أن `NotFound`
//    كانت تعرض نصّاً وتقول في تعليقها إنها «مهمّةٌ للسيو» **بلا وسمٍ واحد**.
const nf = stripJsComments(read('src/pages/NotFound.tsx') || '');
check('NotFound.tsx: يستورد useNoIndex',
    /import\s*\{[^}]*\buseNoIndex\b[^}]*\}\s*from\s*'\.\.\/hooks\/useNoIndex'/.test(nf),
    'بلا استيرادٍ لا وسمَ — وكلُّ عنوانٍ مخترَع يصير صفحةً قابلةً للفهرسة');
check('NotFound.tsx: يُفعّل المنعَ بلا شرط',
    /useNoIndex\(\s*true\s*,\s*true\s*\)/.test(nf),
    'الشرطُ هنا خطأ: المسارُ مجهولٌ يقيناً فلا ينتظر جلباً');

// والمشغّلُ نفسُه: خطّافٌ يُسقط الشرطَ يُبطل الحارسَين أعلاه بلا أن يُمسّا.
const hook = stripJsComments(read('src/hooks/useNoIndex.ts') || '');
check('useNoIndex: يمرّر الشرطَ إلى applyNoIndex',
    /applyNoIndex\(\s*missing\s*&&\s*ready\s*\)/.test(hook),
    'بلا تمريرٍ يصير الخطّافُ صامتاً والصفحاتُ الوهميّة مفهرسة');
check('seo.ts: applyNoIndex يكتب content=noindex',
    /'noindex,\s*follow'/.test(seo),
    'الوسمُ بلا قيمةٍ صحيحة لا يمنع شيئاً');

for (const l of ok) console.log('✓ ' + l);
for (const l of fails) console.log('✗ ' + l);
if (fails.length) {
    console.error(`\n✗ check-canonical: ${fails.length} إخفاقاً — البناء متوقّف.`);
    process.exit(1);
}
console.log(`\n✅ check-canonical: ${ok.length} فحصاً · صفرُ إخفاق`);
