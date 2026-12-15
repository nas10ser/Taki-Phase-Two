#!/usr/bin/env node
/**
 * check-footer-align.js — **سطرُ التذييل على خطٍّ واحد** (v17.08)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **ثالثُ بلاغٍ من ناصر عن نفس السطر**، ومحاولتان سابقتان فشلتا:
 *    v16.81 لفّت الزوجَ في غلاف (`nowrap`)، وv17.05 أضافت `alignItems:'center'`
 *    — **وكلتاهما تعالج الصناديق، والعيبُ داخلها**.
 *
 * ── السببُ، مقيساً بمتصفّحٍ حقيقيّ على نفس CSS ─────────────────────────────
 *    الصندوقان متطابقان تماماً: `top:101` وارتفاعُ `44` لكليهما.
 *    **لكنّ النصّ يختلف ١١ بكسلاً**: الزرُّ عند ١١٦ والرابطُ عند ١٠٥.
 *    لأن `styles.css` يعطي **`button` و`a` معاً** `min-height: 44px`
 *    (هدفُ لمسٍ ٤٤ — Apple HIG + WCAG 2.5.5)، وكلاهما عنصرُ `flex` فيُحوَّل
 *    إلى كتلةٍ فيسري السقف. و`<button>` **يُوسّط محتواه رأسياً بحكم نمط
 *    المتصفّح**، و`<a>` ككتلةٍ يضع نصَّه في **أعلى** الصندوق:
 *        (44 − 20.48) / 2 ≈ **١١ بكسلاً** — وهو الفرقُ المرئيّ بعينه.
 *
 * ── العقدُ المحروس ─────────────────────────────────────────────────────────
 *  ① قاعدةُ هدف اللمس باقيةٌ وتشمل `button` و`a` (حقُّ وصولٍ لا يُنقَص).
 *  ② ولأنها باقية، `itemStyle` في التذييل **يجب** أن يُوسّط محتوى كلّ عنصر
 *    صراحةً (`display:flex` + `alignItems:center`) — فلا يبقى للسلوك
 *    الافتراضيّ للمتصفّح أثرٌ في المحاذاة.
 *  ③ والزرُّ والرابطُ يأخذان **نفسَ** `itemStyle` — نمطان ينحرفان عند أوّل تعديل.
 *
 * 🪤 ولا يُقاس هذا بمتصفّحٍ في سلسلة البناء: Vercel تبني بلا متصفّح، وفحصٌ
 *    يتخطّى نفسَه هناك «لا يستطيع الفشل» حيث يهمّ. فالمحروسُ هو **الشرطُ
 *    البنيويُّ الذي أنتج العيب**، وقد قِيس أثرُه بالمتصفّح مرّةً واحدةً
 *    وكُتب هنا: ١١ بكسلاً ⇐ صفر على ٣٤٤ و٦٢٦ و١٣٦٦.
 */
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, '..', ...p);
const read = (f) => (fs.existsSync(R(f)) ? fs.readFileSync(R(f), 'utf8') : null);
const strip = (s) => (s || '')
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/^[ \t]*\*[^\n]*$/gm, '');

const ok = [], bad = [];
const check = (l, pass, hint) => (pass ? ok : bad).push(pass ? l : `${l}${hint ? ' — ' + hint : ''}`);

// ① قاعدةُ هدف اللمس
const css = read('src/styles.css') || '';
const tap = /(^|\})\s*([^{}]*?\bbutton\b[^{}]*?)\{([^}]*min-height\s*:\s*44px[^}]*)\}/m.exec(css);
check('① قاعدةُ هدف اللمس ٤٤ بكسلاً موجودة', !!tap,
    'حقُّ وصولٍ تشترطه أبل وWCAG — لا يُحذف لأجل محاذاة');
const selectors = tap ? tap[2] : '';
const tapHitsAnchor = /(^|,)\s*a\s*(,|$)/m.test(selectors.replace(/\s*\n\s*/g, ''));
check('① والقاعدةُ تشمل الروابط أيضاً', tapHitsAnchor,
    'إن لم تعد تشملها فقد تغيّر أساسُ هذا الحارس — يُراجَع');

// ② + ③ نمطُ عناصر التذييل
const footer = strip(read('src/components/SiteFooter.tsx'));
const mItem = /const itemStyle:\s*React\.CSSProperties\s*=\s*\{([\s\S]*?)\};/.exec(footer);
check('② `itemStyle` موجود', !!mItem, 'تغيّرت البنية — يُراجَع الحارس');
if (mItem) {
    const st = mItem[1];
    check('② يُوسّط محتواه صراحةً (display:flex)',
        /display:\s*'flex'/.test(st),
        'بدونه يقع نصُّ الرابط في أعلى صندوق الـ٤٤ ونصُّ الزرّ في وسطه — فرقُ ١١ بكسلاً');
    check('② ومحاذاةٌ رأسيّةٌ في الوسط (alignItems:center)',
        /alignItems:\s*'center'/.test(st),
        'نفسُ العيب — الصندوقُ ٤٤ والنصُّ في أعلاه');
}
// والزوجُ يأخذ نفسَ النمط
const pair = footer.slice(footer.indexOf('setShowComplaint'));
check('③ زرُّ الشكوى يرث `itemStyle`', /\.\.\.itemStyle/.test(pair),
    'نمطٌ منسوخٌ ينحرف عن أخيه عند أوّل تعديل');
check('③ ورابطُ «شكواي» يأخذ `itemStyle` نفسَه',
    /to="\/complaints"[\s\S]{0,80}?style=\{itemStyle\}/.test(footer),
    'نمطٌ ثانٍ = انحرافٌ مؤجَّل');

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) {
    console.error(`\n✗ محاذاةُ التذييل: ${bad.length} إخفاقاً — البناء متوقّف.`);
    process.exit(1);
}
console.log(`\n✅ سطرُ التذييل على خطٍّ واحد: ${ok.length} فحوص · صفرُ إخفاق`);
