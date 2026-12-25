#!/usr/bin/env node
/**
 * check-invoice-print.js — **كلُّ ورقةٍ تُطبع داخل التطبيق، وزرُّها يعمل من اللحظة الأولى**
 * (v17.08 · v17.29 · v17.31)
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
 *    يُقاس **بالتنفيذ** في `scripts/test-print-sheet.js`.
 *
 * 🔴 **ووُسّع في v17.31 إلى كلّ مستندٍ يُطبع**: «🧾 فواتيري» عند التاجر، وفي لوحة
 *    المدير فاتورةُ الاشتراك والطباعةُ الجماعيّة والإقرارُ الضريبيّ وسندُ الدفع.
 *    كانت كلُّها نافذةً جديدة (`window.open('')`)، و**في تطبيق آيفون لا تُفتح نافذةٌ
 *    أبداً** — Capacitor يُعيد `nil` من `createWebViewWith` — فكان يُقال «اسمح
 *    بالنوافذ المنبثقة» عن إعدادٍ لا وجود له. صارت الطبقةُ واحدة
 *    (`src/utils/printOverlay.ts`) وسلوكُها يُقاس بالتنفيذ في
 *    `scripts/test-print-overlay.js`. وهذا الحارسُ يحرس ما لا يراه الاختباران — **الوصل**:
 *  Ⓐ الطبقة: تُفتح بلا انتظارٍ واحد · معالجُ الضغط يُسنَد والزرُّ لا يُعطَّل · ورقةٌ
 *     واحدةٌ يصلها نوعُ الورق ونسخةُ البوت · الرسمةُ تُزامن الجذرَ قبل الإطار · النقرةُ
 *     تسأل الورقةَ أوّلاً · ولا تُغلق إلّا مع الطبقة · وزرّان لا ثلاثة.
 *  Ⓑ فاتورةُ الطلب: إيصالٌ بنسخة البوت، يُرسم قبل أوّلِ انتظارٍ للشبكة، ولا ورقةَ
 *     ولا إطارَ خاصّاً بها.
 *  Ⓒ كلُّ مستندٍ آخر: الطبقةُ قبل أيّ انتظار · **وكلُّ انتظارٍ بعدها مسقوف**
 *     (`prepared`) — وإلّا بقيت «جارٍ التجهيز» إلى الأبد على شبكةٍ معلّقة ·
 *     والرسمُ بـ`invoiceDocument` · صفحةٌ لا إيصال · ولا نسخةَ بوت.
 *  Ⓓ لا نافذةَ فارغةً ولا «اسمح بالنوافذ المنبثقة» في المصدر كلّه، ولا تعود
 *     الدوالُّ المحذوفة.
 *  Ⓔ لا سكربتَ ولا معالجَ مضمَّنَ في مستندٍ يُطبع: السياسةُ (`script-src` بلا
 *     `unsafe-inline`) تمنعهما في الإطار فيصيران زرّاً ميّتاً.
 *  Ⓕ ولا يعود شيءٌ ممّا كسر الطباعةَ قبل v17.29: تنظيفٌ على `afterprint` · صنفُ
 *     `taki-printing` · إخفاءُ الأشقّاء بنمطٍ مضمَّن.
 *  Ⓖ ووسما `<style>` و`<body>` عاريان في المستندين، وهما ما تقرؤه الورقة.
 *  Ⓗ والاختباران السلوكيّان موصولان بـ`npm test` — فلا يسقطان من السلسلة بصمت.
 *
 * 🪤 وتُجرَّد التعليقاتُ قبل كلّ فحص: التعليقاتُ تذكر «جارٍ التجهيز» و`afterprint`
 *    و`window.open('')` و«النوافذ المنبثقة» حرفياً وهي **تشرح العيب** — وحارسٌ يقرأ
 *    تعليقَه يُفشل الإصلاحَ الصحيح.
 */
const fs = require('fs');
const path = require('path');
const { walk } = require('./lib/walk');

const ROOT = path.join(__dirname, '..');
const R = (...p) => path.join(ROOT, ...p);
const strip = (s) => (s || '')
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/^[ \t]*\*[^\n]*$/gm, '')
    .replace(/[ \t]\/\/ [^\n'"`]*$/gm, '');
const read = (f) => {
    if (!fs.existsSync(R(f))) { console.error(`❌ ${f} مفقود`); process.exit(1); }
    return fs.readFileSync(R(f), 'utf8');
};

const ovSrc = strip(read('src/utils/printOverlay.ts'));
const inv = strip(read('src/utils/printInvoice.ts'));
const sheetSrc = strip(read('src/utils/printSheet.ts'));
const docSrc = strip(read('src/utils/invoice.ts'));

const ok = [], bad = [];
const check = (l, pass, hint) => (pass ? ok : bad).push(pass ? l : `${l}${hint ? ' — ' + hint : ''}`);
const at = (src, re) => { const m = re.exec(src); return m ? m.index : -1; };
const count = (src, re) => (src.match(re) || []).length;
/** كتلةٌ تبدأ بمرساةٍ وتنتهي بقوس إغلاقها المطابق — بالعدّ لا بنمطٍ يخمّن المسافات. */
const block = (src, anchor) => {
    const i = src.indexOf(anchor);
    if (i === -1) return '';
    const open = src.indexOf('{', i + anchor.length - 1);
    if (open === -1) return '';
    let depth = 0;
    for (let k = open; k < src.length; k++) {
        if (src[k] === '{') depth++;
        else if (src[k] === '}' && --depth === 0) return src.slice(i, k + 1);
    }
    return '';
};
const stop = (l) => { check(l, false, 'تغيّرت البنية — يُراجَع الحارس'); report(); };
function report() {
    for (const l of ok) console.log('✓ ' + l);
    for (const l of bad) console.log('✗ ' + l);
    if (bad.length) {
        console.error(`\n✗ الطباعة داخل التطبيق: ${bad.length} إخفاقاً — البناء متوقّف.`);
        process.exit(1);
    }
    console.log(`\n✅ كلُّ ورقةٍ تُطبع داخل التطبيق وزرُّها يعمل من اللحظة الأولى: ${ok.length} فحصاً · صفرُ إخفاق`);
    process.exit(0);
}

// ═══ Ⓐ الطبقة ═══════════════════════════════════════════════════════════════
const fnOv = block(ovSrc, 'export const openPrintOverlay');
if (!fnOv || !fnOv.includes('return { paint, close }')) stop('Ⓐ الدالّة `openPrintOverlay` موجودة وتُعيد `{ paint, close }`');

check('Ⓐ١ الطبقةُ تُفتح بلا انتظارٍ واحد',
    !/\b(async|await)\b/.test(fnOv),
    'انتظارٌ قبل الزرّ = زرٌّ صامتٌ ما دام النداءُ معلّقاً (v17.08)');
check('Ⓐ٢ ومعالجُ الضغط يُسنَد، ولا يُنشأ الزرُّ معطّلاً',
    /printBtn\.onclick\s*=/.test(fnOv) && !/\.disabled\s*=\s*true/.test(fnOv),
    '`disabled` خلف تجهيزٍ بلا سقف = زرٌّ ميّتٌ إلى الأبد');
const sheetCall = block(fnOv, 'createPrintSheet(');
check('Ⓐ٣ وورقةُ طباعةٍ واحدةٌ يصلها نوعُ الورق ونسخةُ البوت',
    count(ovSrc, /createPrintSheet\(/g) === 1 && /const sheet = createPrintSheet\(/.test(fnOv)
    && /\bpaper:\s*o\.paper\b/.test(sheetCall) && /\bbotCopy:\s*o\.botCopy\b/.test(sheetCall),
    'ورقةٌ بلا `paper` تطبع الصفحةَ إيصالاً ٨٠ملم، وبلا `botCopy` تُحيل فاتورةَ الطلب إلى المتصفّح');
const paint = block(fnOv, 'const paint = (html: string) => {');
check('Ⓐ٤ وكلُّ رسمةٍ تُزامن الجذرَ قبل الإطار — ما يُطبع هو ما يُرى',
    !!paint && paint.indexOf('sheet.update(') !== -1 && paint.indexOf('sheet.update(') < at(paint, /\bwrite\(/),
    'جذرٌ لا يُزامَن يطبع الورقةَ الأولى بلا الضريبة والرمز');
const click = block(fnOv, 'printBtn.onclick = () => {');
check('Ⓐ٥ والنقرةُ تسأل الورقةَ أوّلاً، والإطارُ ارتدادٌ بعدها',
    !!click && /if \(sheet\.print\(\)\) return;/.test(click)
    && click.indexOf('sheet.print()') < click.indexOf('iframe.contentWindow?.print'),
    'WKWebView لا يفتح ورقةَ الطباعة لإطارٍ داخليّ (v17.14)');
const close = block(fnOv, 'const close = () => {');
check('Ⓐ٦ ولا تُغلق الورقةُ إلّا مع الطبقة',
    count(ovSrc, /sheet\.destroy\(\)/g) === 1 && close.includes('sheet.destroy()'),
    'إغلاقٌ في غير موضعه يُزيل الجذرَ والطباعةُ في الطريق (عطبُ v17.16–v17.20)');
const appends = [...fnOv.matchAll(/bar\.appendChild\((\w+)\)/g)].map((m) => m[1]);
check('Ⓐ٧ والشريطُ يحمل زرَّين فقط: الطباعة والعودة',
    appends.length === 2 && appends.includes('printBtn') && appends.includes('backBtn'),
    `الحالي [${appends.join(', ')}] — أمرُ ناصر: زرُّ طباعةٍ واحد`);

// ═══ Ⓑ فاتورةُ الطلب ══════════════════════════════════════════════════════════
const iFn = inv.indexOf('export const printOrderInvoice');
if (iFn === -1) stop('Ⓑ الدالّة `printOrderInvoice` موجودة');
const body = inv.slice(iFn);
const orderOpen = block(body, 'openPrintOverlay(');
check('Ⓑ١ فاتورةُ الطلب تفتح الطبقةَ إيصالاً بنسخة البوت',
    !!orderOpen && /\bpaper:\s*'receipt'/.test(orderOpen) && /\bbotCopy:\s*true\b/.test(orderOpen),
    'فاتورةُ الطلب إيصالٌ ٨٠ملم، وتيليجرام يُحيل فيها إلى زرّ البوت');
const iOpen = at(body, /openPrintOverlay\(/);
const iPaint = at(body, /\.paint\(/);
const iAwait = at(body, /\bawait\s+(supabase\.rpc|qrFromTlv)\(/);
check('Ⓑ٢ وتُرسم قبل أوّلِ انتظارٍ للشبكة',
    iOpen !== -1 && iPaint !== -1 && iAwait !== -1 && iOpen < iPaint && iPaint < iAwait,
    'تعلُّقُ نداءٍ يترك الإطارَ على «جارٍ التجهيز» — زرُّ طباعةٍ بلا ورقة');
check('Ⓑ٣ ولا ورقةَ ولا إطارَ خاصّاً بها — الطبقةُ وحدها تملكهما',
    !/createPrintSheet\(|createElement\(\s*'iframe'\s*\)|\.write\(/.test(inv),
    'نسختان من الطبقة تنحرفان — وهذا ما جمعه v17.31 في `printOverlay.ts`');

// ═══ Ⓒ كلُّ مستندٍ آخر ════════════════════════════════════════════════════════
const SCREENS = [
    { file: 'src/components/MySubscriptionInvoices.tsx', fns: ['const openInvoice = async (p: InvoicePayment) => {'] },
    {
        file: 'src/pages/admin/AdminTax.tsx',
        fns: ['const openInvoice = async (p: PaymentRow) => {', 'const printAllInvoices = async () => {', 'const printVatReturn = () => {'],
    },
    { file: 'src/pages/admin/AdminInvoices.tsx', fns: ['const printRow = (r: LogRow) => {'] },
];
const handlerSources = [];
for (const s of SCREENS) {
    const src = strip(read(s.file));
    const name = path.basename(s.file);
    // كلُّ فتحٍ للطبقة في الشاشة: صفحةٌ لا إيصال، وبلا نسخة بوت.
    const opens = [...src.matchAll(/openPrintOverlay\(/g)].map((m) => block(src.slice(m.index), 'openPrintOverlay('));
    check(`Ⓒ ${name}: كلُّ فتحٍ للطبقة صفحةٌ بلا نسخة بوت`,
        opens.length >= 1 && opens.every((o) => /\bpaper:\s*'page'/.test(o) && !/\bbotCopy\b/.test(o)),
        'المستندُ صفحةٌ لا إيصال ٨٠ملم، و«زرُّ البوت» يخصّ فاتورةَ الطلب وحدها');
    for (const anchor of s.fns) {
        const fn = block(src, anchor);
        const label = `${name} ‹${anchor.replace(/^const (\w+).*$/, '$1')}›`;
        if (!fn) { check(`Ⓒ ${label} موجودة`, false, 'تغيّرت البنية — يُراجَع الحارس'); continue; }
        handlerSources.push([label, fn]);
        const iO = at(fn, /\b(openPrintOverlay|openDoc)\(/);
        const iA = at(fn, /\bawait\b/);
        check(`Ⓒ١ ${label}: الطبقةُ تُفتح قبل أيّ انتظار`,
            iO !== -1 && (iA === -1 || iO < iA),
            'انتظارٌ قبلها = نقرةٌ بلا أثرٍ ما دام النداءُ معلّقاً');
        const awaits = [...fn.matchAll(/\bawait\s+([\w.]+)/g)].map((m) => m[1]);
        check(`Ⓒ٢ ${label}: وكلُّ انتظارٍ بعدها مسقوف (\`prepared\`)`,
            awaits.every((a) => a === 'prepared'),
            `انتظارٌ بلا سقف [${awaits.filter((a) => a !== 'prepared').join(', ')}] يترك «جارٍ التجهيز» إلى الأبد`);
        const paints = count(fn, /\.paint\(/g);
        check(`Ⓒ٣ ${label}: والرسمُ مستندٌ كامل بـ\`invoiceDocument\``,
            paints >= 1 && paints === count(fn, /\.paint\(invoiceDocument\(/g),
            'جسمٌ بلا `<style>`/`<body>` عاريَين ⇒ جذرٌ فارغٌ وطباعةٌ صامتة');
    }
}
// ═══ Ⓓ لا نافذةَ فارغة ولا «اسمح بالنوافذ المنبثقة» — في المصدر كلّه ════════════
{
    const BANNED = [
        [/\b(openBlankWindow|fillPrintWindow|openPrintWindow)\b/, 'دالّةُ نافذةٍ محذوفة'],
        [/window\.open\(\s*(?:''|""|``)?\s*[,)]/, 'نافذةٌ فارغة تُكتب بيد — في تطبيق آيفون `null` دائماً'],
        [/\bonBlocked\b/, 'مسارُ «النافذةُ حُجبت»'],
        [/النوافذ المنبثقة|بالنوافذ|نافذة منبثقة|تعذّر فتح نافذة|[Aa]llow(?:ing)? pop-?ups?|[Pp]op-?ups? (?:must|are|is) |pop-?up blocker/,
            'رسالةٌ تتّهم جهازَ المستخدم بعيبٍ عندنا'],
    ];
    const files = walk(ROOT, ['src'], /\.(ts|tsx)$/);
    const hits = [];
    for (const f of files) {
        const src = strip(fs.readFileSync(R(f), 'utf8'));
        for (const [re, why] of BANNED) {
            const m = re.exec(src);
            if (m) hits.push(`${f}: «${m[0]}» (${why})`);
        }
    }
    check(`Ⓓ لا نافذةَ فارغةً ولا «اسمح بالنوافذ المنبثقة» في ${files.length} ملفّاً`,
        files.length > 100 && hits.length === 0,
        hits.length ? hits.slice(0, 6).join(' · ') : `عُدّ ${files.length} ملفّاً فقط — المسحُ لم يجرِ`);
}

// ═══ Ⓔ لا سكربتَ ولا معالجَ مضمَّنَ في مستندٍ يُطبع ═══════════════════════════════
{
    const SCRIPTY = /<script\b|<[a-zA-Z][^<>]*\son[a-z]+\s*=|javascript:/;
    const docs = [['invoice.ts', docSrc], ['printInvoice.ts', inv], ['printOverlay.ts', ovSrc], ...handlerSources];
    const hits = docs.filter(([, src]) => SCRIPTY.test(src)).map(([n, src]) => `${n}: «${SCRIPTY.exec(src)[0]}»`);
    check(`Ⓔ لا سكربتَ ولا معالجَ مضمَّنَ في ${docs.length} مصدرَ مستند`,
        docs.length >= 8 && hits.length === 0,
        hits.length ? hits.join(' · ') + ' — السياسةُ تمنعهما فيصيران زرّاً ميّتاً' : 'المصادرُ لم تُقرأ كلُّها');
}

// ═══ Ⓕ ما كسر الطباعةَ قبل v17.29 لا يعود ══════════════════════════════════════
for (const [name, src] of [['printOverlay.ts', ovSrc], ['printInvoice.ts', inv], ['printSheet.ts', sheetSrc]]) {
    check(`Ⓕ ${name}: لا شيءَ يُعلَّق على afterprint`,
        !/afterprint/.test(src),
        'WebKit يُطلقه بعد كلّ تمريرة ترقيم — فطُبع الموقعُ كلُّه بعد تبديل الاتّجاه');
    check(`Ⓕب ${name}: ولا صنفَ يُخفي الشاشة`,
        !/taki-printing/.test(src),
        'الإخفاءُ مكانُه `@media print` وحده — والشاشةُ لا تُمسّ');
    check(`Ⓕج ${name}: ولا إخفاءَ بنمطٍ مضمَّن`,
        !/setProperty\(\s*'display'/.test(src) && !/\.style\.display\s*=/.test(src),
        'نمطٌ مضمَّنٌ يُعاد بعد الطباعة = شاشةٌ بيضاء إن لم يُجب النداء');
}
check('Ⓕد ولا «فتح للطباعة» في الكود',
    !/فتح للطباعة|Open to print/.test(ovSrc + inv + docSrc),
    'أُسقط بأمرِ ناصر — ولا يعود بلا طلبه');

// ═══ Ⓖ ما تقرؤه الورقةُ من المستند ═══════════════════════════════════════════════
for (const [name, src] of [['printInvoice.ts', inv], ['invoice.ts', docSrc]]) {
    check(`Ⓖ ${name}: المستندُ يحمل \`<style>\` و\`<body>\` عاريَين مرّةً واحدة`,
        count(src, /^<style>$/gm) === 1 && count(src, /^<body>$/gm) === 1,
        'وسمٌ بسماتٍ لا تطابقه الورقة ⇒ جذرٌ فارغٌ وطباعةٌ صامتة');
}
check('Ⓖب والورقةُ تقرأ الوسمين بنفس الصيغة',
    sheetSrc.includes('/<style>([\\s\\S]*?)<\\/style>/') && sheetSrc.includes('/<body>([\\s\\S]*?)<\\/body>/'),
    'انحرافُ الصيغتين يُفرغ الجذر');

// ═══ Ⓗ السلوكُ يُقاس بالتنفيذ — والقياسُ لا يسقط من السلسلة ═══════════════════════
{
    const t = String(JSON.parse(read('package.json')).scripts?.test || '');
    for (const f of ['test-print-sheet.js', 'test-print-overlay.js']) {
        check(`Ⓗ \`${f}\` في سلسلة \`npm test\``,
            new RegExp(`(^|&&\\s*)node scripts/${f.replace('.', '\\.')}(\\s*&&|$)`).test(t),
            'الاختبارُ السلوكيُّ وحده يقيس النقرةَ والطبقةَ في كلّ غلاف');
    }
}

report();
