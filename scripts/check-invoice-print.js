#!/usr/bin/env node
/**
 * check-invoice-print.js — **زرُّ الطباعة يعمل من اللحظة الأولى** (v17.08)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **وُلد من بلاغِ ناصر الثاني عن نفس الزرّ**: «لماذا أضفتَ سطر «افتح
 *    للطباعة»؟ أوّلاً كان مكتوباً «طباعة» ويطبع، الآن الزرُّ لا يعمل».
 *
 *    والعيبُ كان مُضافاً مني في v17.05: الزرُّ يبدأ `disabled` بنصّ «⏳ جارٍ
 *    التجهيز…» ولا يُفعَّل إلّا **بعد** ثلاثةِ `await` على القاعدة، و`doc.write`
 *    بعدها أيضاً. و`try/catch` يمسك **الخطأ** لا **التعلّق** — فنداءٌ لا يعود
 *    على شبكةِ جوّالٍ ضعيفة يترك الزرَّ معطّلاً والإطارَ فارغاً **إلى الأبد**.
 *    وهو نفسُ صنفِ العطب الذي كلّفنا رفضَ أبل («مؤشّرٌ يدور بلا نهاية»).
 *
 * العقودُ المحروسة داخل `printOrderInvoice`:
 *  ① الورقةُ تُرسم (`doc.write`) **قبل** أوّلِ `await` في الدالّة.
 *  ② ومعالجُ الضغط (`printBtn.onclick`) يُسنَد **قبل** أوّلِ `await`.
 *  ③ ولا يُنشَأ زرُّ الطباعة معطّلاً.
 *  ④ ونداءُ `print()` غيرُ مشروط — لا داخل `if` ولا مرهونٌ بقيمة إرجاع.
 *  ⑤ وزرٌّ واحدٌ للطباعة لا اثنان (أمرُ ناصر: أُسقط «📤 فتح للطباعة»).
 *
 * 🪤 وتُجرَّد التعليقاتُ قبل كلّ فحص: تعليقاتُ هذا الملفّ تذكر «جارٍ التجهيز»
 *    و«فتح للطباعة» حرفياً وهي **تشرح العيب** — وحارسٌ يقرأ تعليقَه يُفشل
 *    الإصلاحَ الصحيح (سادسُ مرّةٍ يقع هذا الفخُّ في المشروع).
 */
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, '..', ...p);
const strip = (s) => (s || '')
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/^[ \t]*\*[^\n]*$/gm, '');

const file = 'src/utils/printInvoice.ts';
const raw = fs.existsSync(R(file)) ? fs.readFileSync(R(file), 'utf8') : null;
if (raw === null) { console.error(`❌ ${file} مفقود`); process.exit(1); }
const src = strip(raw);

const ok = [], bad = [];
const check = (l, pass, hint) => (pass ? ok : bad).push(pass ? l : `${l}${hint ? ' — ' + hint : ''}`);

// جسمُ الدالّة وحدَها — لا الملفُّ كلُّه (فيه `buildHtml` وأدواتٌ أخرى).
const iFn = src.indexOf('export const printOrderInvoice');
check('الدالّة `printOrderInvoice` موجودة', iFn !== -1, 'تغيّرت البنية — يُراجَع الحارس');
if (iFn === -1) { console.error('\n✗ البناء متوقّف.'); process.exit(1); }
const body = src.slice(iFn);

const at = (re) => { const m = re.exec(body); return m ? m.index : -1; };
/**
 * 🪤 **الانتظارُ المقصودُ هو انتظارُ الشبكة على المسار الرئيسيّ** — لا أيُّ
 *    `await` في الملفّ. فبعد v17.16 صارت `nativePrint` دالّةً متداخلةً فيها
 *    `await`، وتُعرَّف قبل إسنادِ المعالج — فظنّ الحارسُ أن المعالجَ «بعد
 *    الانتظار» وأسقط كوداً سليماً. المرساةُ الصحيحة: نداءاتُ القاعدة نفسُها.
 */
const iAwait   = at(/\bawait\s+(supabase\.rpc|qrFromTlv)\(/);
const iWrite   = at(/\.write\(/);
const iOnclick = at(/printBtn\.onclick\s*=/);

check('① الورقةُ تُرسم قبل أوّلِ await',
    iWrite !== -1 && iAwait !== -1 && iWrite < iAwait,
    'تعلُّقُ نداءٍ يترك الإطارَ فارغاً — زرُّ طباعةٍ على ورقةٍ بيضاء');
check('② ومعالجُ الضغط يُسنَد قبل أوّلِ await',
    iOnclick !== -1 && iAwait !== -1 && iOnclick < iAwait,
    'معالجٌ بعد الانتظار = زرٌّ صامتٌ ما دام النداءُ معلّقاً');
check('③ ولا يُنشَأ زرُّ الطباعة معطّلاً',
    !/printBtn\.disabled\s*=\s*true/.test(body),
    '`disabled` خلف `await` بلا سقفٍ زمنيّ = زرٌّ ميّتٌ إلى الأبد');

/**
 * ④ **النداءُ غيرُ مشروطٍ بقيمةٍ تكذب** — والعقدُ تغيّر في v17.14 فأُعيد
 *    تعريفُ ما يُقاس (لا إضعافُه):
 *    · المسارُ الأوّل `window.print()` على **النافذة نفسِها** — وهو الذي
 *      يفتح ورقةَ النظام على آيفون؛ وطباعةُ الإطار يتجاهلها WKWebView
 *      (قِيس بالنقر: النداءُ يصل الإطارَ ولا تظهر ورقة).
 *    · ونداؤه داخل `printFromTopWindow` **بلا أيّ `if` يسبقه**.
 *    · و`execCommand` تبقى ممنوعة — تُرجع `true` بلا طباعة.
 * 🪤 وفرعُ `if (printFromTopWindow()) return;` في `onclick` **ليس شرطاً على
 *    الطباعة** بل اختيارُ مسار: الأوّلُ نفّذ `window.print()` فعلاً، والثاني
 *    ارتدادٌ لا يُنفَّذ إلّا إن تعذّر البناء. فالفحصُ على **جسم الدالّة**.
 */
const mTop = /const printFromTopWindow[\s\S]*?\n {4}\};/.exec(body);
check('④ المسارُ الأوّل يطبع من النافذة نفسِها',
    !!mTop && /window\.print\(\)/.test(mTop[0]),
    'طباعةُ الإطار وحدها لا تفتح ورقةَ النظام على آيفون — بلاغُ ناصر الرابع');
check('④ب ونداؤه غيرُ مشروط',
    !!mTop && !/if\s*\([^)]*\)\s*\{?[^}]*window\.print\(\)/.test(mTop[0]),
    'شرطٌ على الطباعة يُعيد عطبَ v17.05');
/**
 * ⑤ **وداخل التطبيق لا يُعتمد على جافاسكربت إطلاقاً.**
 * 🔴 `WKWebView` يتجاهل `window.print()` **بصمت** (سلوكُ WebKit موثَّقٌ في
 *    بلاغاتِ Capacitor وCordova) — ولذلك تكرّر بلاغُ ناصر أربعَ مرّات:
 *    النداءُ يصل كلَّ مرّةٍ ولا شيءَ يحدث. الطريقُ الوحيد
 *    `UIPrintInteractionController`، وتغلّفه `@rdlabo/capacitor-printer`.
 * 🪤 ولا يُراهَن على `@media print` في الطابع الأصليّ: يلزم صنفٌ صريحٌ
 *    (`html.taki-printing`) يُخفي ما عدا الفاتورة **بلا وسيط**.
 * 🪤 ولا يُترك الفشلُ صامتاً — الصمتُ هو ما كرّر البلاغ.
 */
check('⑤ التطبيقُ يستعمل الطابعَ الأصليّ',
    /Printer\.printWebView\(/.test(body) && /@rdlabo\/capacitor-printer/.test(body),
    '`window.print()` وحدها لا تطبع شيئاً داخل WKWebView');
check('⑤ب ويُحمَّل ديناميكياً فلا يُثقل الويب',
    /await import\(\s*'@rdlabo\/capacitor-printer'\s*\)/.test(body),
    'استيرادٌ ساكنٌ يُدخل إضافةَ المنصّتين في حزمة كلّ زائر');
check('⑤ج وإخفاءُ ما عدا الفاتورة لا يعتمد على وسيط الطباعة',
    /html\.taki-printing body>\*\{display:none!important\}/.test(body),
    'الطابعُ الأصليُّ قد لا يطبّق `@media print` — فتُطبع الشاشةُ كلُّها');
check('⑤د ولا يبقى فشلُ الطباعة صامتاً',
    /catch[\s\S]{0,200}?hintBar\(/.test(body),
    'الصمتُ هو ما جعل البلاغَ يتكرّر أربعَ مرّات');

const mClick = /printBtn\.onclick\s*=\s*\(\)\s*=>\s*\{([\s\S]*?)\n {4}\};/.exec(body);
check('④ج والإطارُ ارتدادٌ بعده لا بديلٌ عنه',
    !!mClick && /printFromTopWindow\(\)/.test(mClick[1])
    && mClick[1].indexOf('printFromTopWindow') < mClick[1].indexOf('iframe.contentWindow?.print'),
    'ترتيبٌ معكوسٌ يُعيد الاعتمادَ على ما لا يعمل في التطبيق');

// ⑤ زرُّ طباعةٍ واحد: عدُّ ما يُلحَق بالشريط.
const appends = [...body.matchAll(/bar\.appendChild\((\w+)\)/g)].map((m) => m[1]);
check('⑤ الشريطُ يحمل زرَّين فقط: الطباعة والعودة',
    appends.length === 2 && appends.includes('printBtn') && appends.includes('backBtn'),
    `الحالي [${appends.join(', ')}] — أمرُ ناصر: زرُّ طباعةٍ واحد`);
check('⑤ب ولا «فتح للطباعة» في الكود',
    !/فتح للطباعة|Open to print/.test(body),
    'أُسقط بأمرِ ناصر — ولا يعود بلا طلبه');

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) {
    console.error(`\n✗ زرُّ الطباعة: ${bad.length} إخفاقاً — البناء متوقّف.`);
    process.exit(1);
}
console.log(`\n✅ زرُّ الطباعة يعمل من اللحظة الأولى: ${ok.length} فحوص · صفرُ إخفاق`);
