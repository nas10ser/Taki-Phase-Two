#!/usr/bin/env node
/**
 * check-invoice-print.js — **زرُّ الطباعة يعمل من اللحظة الأولى** (v17.08 · v17.29)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **وُلد من بلاغِ ناصر الثاني عن نفس الزرّ**: «لماذا أضفتَ سطر «افتح
 *    للطباعة»؟ أوّلاً كان مكتوباً «طباعة» ويطبع، الآن الزرُّ لا يعمل».
 *
 *    والعيبُ كان مُضافاً مني في v17.05: الزرُّ يبدأ `disabled` بنصّ «⏳ جارٍ
 *    التجهيز…» ولا يُفعَّل إلّا **بعد** ثلاثةِ `await` على القاعدة، و`doc.write`
 *    بعدها أيضاً. و`try/catch` يمسك **الخطأ** لا **التعلّق** — فنداءٌ لا يعود
 *    على شبكةِ جوّالٍ ضعيفة يترك الزرَّ معطّلاً والإطارَ فارغاً **إلى الأبد**.
 *
 * 🔴 **وأُعيد تعريفُه في v17.29** بعد البلاغ السادس («عند النقر طباعه الان لا
 *    يعمل مرة اخرى»): آليّةُ الطباعة خرجت إلى `src/utils/printSheet.ts`، وسلوكُها
 *    يُقاس **بالتنفيذ** في `scripts/test-print-sheet.js`. وهذا الحارسُ يحرس ما لا
 *    يراه ذاك — **الوصلَ** داخل `printOrderInvoice`:
 *  ① الورقةُ تُرسم (`doc.write`) **قبل** أوّلِ انتظارٍ للشبكة.
 *  ② ومعالجُ الضغط يُسنَد قبله، ③ ولا يُنشأ الزرُّ معطّلاً.
 *  ④ وورقةُ الطباعة تُنشأ قبله، وكلُّ رسمةٍ تُزامنها قبل الإطار، والنقرةُ تسألها
 *     أوّلاً والإطارُ ارتدادٌ بعدها، ولا تُغلق إلّا مع الطبقة.
 *  ⑤ وزرّان لا ثلاثة (أمرُ ناصر: أُسقط «📤 فتح للطباعة»).
 *  ⑥ ولا يعود شيءٌ ممّا كسر الطباعةَ قبل v17.29 — في الملفّين: تنظيفٌ على
 *     `afterprint` · صنفُ `taki-printing` · إخفاءُ الأشقّاء بنمطٍ مضمَّن.
 *  ⑦ ووسما `<style>` و`<body>` في مستند الفاتورة عاريان، وهما ما تقرؤه الورقة.
 *  ⑧ والاختبارُ السلوكيُّ موصولٌ بـ`npm test` — فلا يسقط من السلسلة بصمت.
 *
 * 🪤 وتُجرَّد التعليقاتُ قبل كلّ فحص: تعليقاتُ الملفّين تذكر «جارٍ التجهيز»
 *    و`afterprint` و`taki-printing` حرفياً وهي **تشرح العيب** — وحارسٌ يقرأ
 *    تعليقَه يُفشل الإصلاحَ الصحيح.
 */
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, '..', ...p);
const strip = (s) => (s || '')
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/^[ \t]*\*[^\n]*$/gm, '')
    .replace(/[ \t]\/\/ [^\n'"`]*$/gm, '');
const read = (f) => {
    if (!fs.existsSync(R(f))) { console.error(`❌ ${f} مفقود`); process.exit(1); }
    return fs.readFileSync(R(f), 'utf8');
};

const inv = strip(read('src/utils/printInvoice.ts'));
const sheetSrc = strip(read('src/utils/printSheet.ts'));

const ok = [], bad = [];
const check = (l, pass, hint) => (pass ? ok : bad).push(pass ? l : `${l}${hint ? ' — ' + hint : ''}`);

// جسمُ الدالّة وحدَها — لا الملفُّ كلُّه (فيه `buildHtml` وأدواتٌ أخرى).
const iFn = inv.indexOf('export const printOrderInvoice');
check('الدالّة `printOrderInvoice` موجودة', iFn !== -1, 'تغيّرت البنية — يُراجَع الحارس');
if (iFn === -1) { console.error('\n✗ البناء متوقّف.'); process.exit(1); }
const body = inv.slice(iFn);
const at = (re) => { const m = re.exec(body); return m ? m.index : -1; };
/** كتلةٌ تبدأ بمرساةٍ وتنتهي بقوس إغلاقها المطابق — بالعدّ لا بنمطٍ يخمّن المسافات. */
const block = (src, anchor) => {
    const i = src.indexOf(anchor);
    if (i === -1) return '';
    const open = src.indexOf('{', i + anchor.length - 1);
    let depth = 0;
    for (let k = open; k < src.length; k++) {
        if (src[k] === '{') depth++;
        else if (src[k] === '}' && --depth === 0) return src.slice(i, k + 1);
    }
    return '';
};

/**
 * 🪤 **الانتظارُ المقصودُ هو انتظارُ الشبكة على المسار الرئيسيّ** — لا أيُّ
 *    `await` في الملفّ. المرساةُ الصحيحة: نداءاتُ القاعدة نفسُها.
 */
const iAwait = at(/\bawait\s+(supabase\.rpc|qrFromTlv)\(/);
const iWrite = at(/\.write\(/);
// 🪤 موضعُ **النداء** لا التعريف: `paint` تُعرَّف قبل الانتظار دائماً، فقياسُ
//    `.write(` وحده يمرّ ولو لم تُنادَ إلّا بعده (قِيس بكسرةٍ مرّت).
const iPaint = at(/^[ \t]*paint\(\);/m);
const iOnclick = at(/printBtn\.onclick\s*=/);
const iSheet = at(/createPrintSheet\(/);

check('① الورقةُ تُرسم قبل أوّلِ انتظارٍ للشبكة',
    iWrite !== -1 && iPaint !== -1 && iAwait !== -1 && iWrite < iPaint && iPaint < iAwait,
    'تعلُّقُ نداءٍ يترك الإطارَ فارغاً — زرُّ طباعةٍ على ورقةٍ بيضاء');
check('② ومعالجُ الضغط يُسنَد قبله',
    iOnclick !== -1 && iAwait !== -1 && iOnclick < iAwait,
    'معالجٌ بعد الانتظار = زرٌّ صامتٌ ما دام النداءُ معلّقاً');
check('③ ولا يُنشَأ زرُّ الطباعة معطّلاً',
    !/printBtn\.disabled\s*=\s*true/.test(body),
    '`disabled` خلف `await` بلا سقفٍ زمنيّ = زرٌّ ميّتٌ إلى الأبد');

check('④ ورقةُ الطباعة تُنشأ مرّةً واحدةً قبل أوّلِ انتظار',
    iSheet !== -1 && iSheet < iAwait && (body.match(/createPrintSheet\(/g) || []).length === 1
    && /const sheet = createPrintSheet\(/.test(body),
    'ورقةٌ بعد الانتظار = نقرةٌ بلا شيءٍ تطبعه على شبكةٍ بطيئة');
const paint = block(body, 'const paint = () => {');
check('④ب وكلُّ رسمةٍ تُزامنها قبل الإطار — ما يُطبع هو ما يُرى',
    !!paint && paint.indexOf('sheet.update(') !== -1 && paint.indexOf('sheet.update(') < paint.indexOf('.write('),
    'جذرٌ لا يُزامَن يطبع السندَ الأوّل بلا الضريبة والرمز');
const click = block(body, 'printBtn.onclick = () => {');
check('④ج والنقرةُ تسأل الورقةَ أوّلاً، والإطارُ ارتدادٌ بعدها',
    !!click && /if \(sheet\.print\(\)\) return;/.test(click)
    && click.indexOf('sheet.print()') < click.indexOf('iframe.contentWindow?.print'),
    'WKWebView لا يفتح ورقةَ الطباعة لإطارٍ داخليّ (v17.14)');
const close = block(body, 'const close = () => {');
check('④د ولا تُغلق الورقةُ إلّا مع الطبقة',
    (body.match(/sheet\.destroy\(\)/g) || []).length === 1 && close.includes('sheet.destroy()'),
    'إغلاقٌ في غير موضعه يُزيل الجذرَ والطباعةُ في الطريق (عطبُ v17.16–v17.20)');

// ⑤ زرُّ طباعةٍ واحد: عدُّ ما يُلحَق بالشريط.
const appends = [...body.matchAll(/bar\.appendChild\((\w+)\)/g)].map((m) => m[1]);
check('⑤ الشريطُ يحمل زرَّين فقط: الطباعة والعودة',
    appends.length === 2 && appends.includes('printBtn') && appends.includes('backBtn'),
    `الحالي [${appends.join(', ')}] — أمرُ ناصر: زرُّ طباعةٍ واحد`);
check('⑤ب ولا «فتح للطباعة» في الكود',
    !/فتح للطباعة|Open to print/.test(inv),
    'أُسقط بأمرِ ناصر — ولا يعود بلا طلبه');

// ⑥ ما كسر الطباعةَ قبل v17.29 لا يعود — في الملفّين.
for (const [name, src] of [['printInvoice.ts', inv], ['printSheet.ts', sheetSrc]]) {
    check(`⑥ ${name}: لا شيءَ يُعلَّق على afterprint`,
        !/afterprint/.test(src),
        'WebKit يُطلقه بعد كلّ تمريرة ترقيم — فطُبع الموقعُ كلُّه بعد تبديل الاتّجاه');
    check(`⑥ب ${name}: ولا صنفَ يُخفي الشاشة`,
        !/taki-printing/.test(src),
        'الإخفاءُ مكانُه `@media print` وحده — والشاشةُ لا تُمسّ');
    check(`⑥ج ${name}: ولا إخفاءَ بنمطٍ مضمَّن`,
        !/setProperty\(\s*'display'/.test(src) && !/\.style\.display\s*=/.test(src),
        'نمطٌ مضمَّنٌ يُعاد بعد الطباعة = شاشةٌ بيضاء إن لم يُجب النداء');
}

// ⑦ ما تقرؤه الورقةُ من المستند.
check('⑦ مستندُ الفاتورة يحمل `<style>` و`<body>` عاريَين مرّةً واحدة',
    (inv.match(/^<style>$/gm) || []).length === 1 && (inv.match(/^<body>$/gm) || []).length === 1,
    'وسمٌ بسماتٍ لا تطابقه الورقة ⇒ جذرٌ فارغٌ وطباعةٌ صامتة');
check('⑦ب والورقةُ تقرأ الوسمين بنفس الصيغة',
    sheetSrc.includes('/<style>([\\s\\S]*?)<\\/style>/') && sheetSrc.includes('/<body>([\\s\\S]*?)<\\/body>/'),
    'انحرافُ الصيغتين يُفرغ الجذر');

// ⑧ السلوكُ يُقاس بالتنفيذ — والقياسُ لا يسقط من السلسلة.
{
    const pkg = JSON.parse(read('package.json'));
    const t = String(pkg.scripts?.test || '');
    check('⑧ `test-print-sheet.js` في سلسلة `npm test`',
        /(^|&&\s*)node scripts\/test-print-sheet\.js(\s*&&|$)/.test(t),
        'الاختبارُ السلوكيُّ وحده يقيس النقرةَ في كلّ غلاف');
}

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) {
    console.error(`\n✗ زرُّ الطباعة: ${bad.length} إخفاقاً — البناء متوقّف.`);
    process.exit(1);
}
console.log(`\n✅ زرُّ الطباعة يعمل من اللحظة الأولى: ${ok.length} فحوص · صفرُ إخفاق`);
