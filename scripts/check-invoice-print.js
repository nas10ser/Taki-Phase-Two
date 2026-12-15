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
const iAwait   = at(/\bawait\s+/);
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

// ④ النداءُ غيرُ مشروط: `print()` في جسم `onclick` مباشرةً لا داخل `if`.
const mClick = /printBtn\.onclick\s*=\s*\(\)\s*=>\s*\{([\s\S]*?)\n {4}\};/.exec(body);
check('④ نداءُ print() غيرُ مشروط',
    !!mClick && /\.print\(\)/.test(mClick[1]) && !/if\s*\([\s\S]*?\.print\(\)/.test(mClick[1]),
    'v17.05 شرطته بقيمةِ `execCommand` التي تُرجع true بلا طباعة — فلم يُنادَ ولا مرّة');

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
