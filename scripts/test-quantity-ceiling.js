#!/usr/bin/env node
/**
 * سقفُ الكمّية — عدّادان، سقفٌ واحد، **ولا قصَّ تلقائيّ للقيمة** (v16.60)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 العيبُ المُبلَّغ (ناصر، بلقطةِ شاشة): عرضُ «Hbdd» متبقٍّ منه ٨. عدّادُ
 *    صفحة العرض يقف عند ٨ — وعدّادُ ورقة «إتمام الحجز» كان `q => q + 1`
 *    **عارياً بلا قصّ**، فبلغ ١٨. يملأ المشتري الخيارات والعنوان ثمّ يُرفض.
 *    ✅ ولا بيعَ زائداً: `adjust_deal_quantity` يُنقص بـcompare-and-swap
 *       (`WHERE quantity >= v_need`) ويرفع `P0010` على صفر صفوف. قُرئ على جدّة.
 *
 * 🔴 والفخُّ الثاني **صنعَته المسوّدةُ الأولى لهذا الإصلاح**، وأسقطَته مراجعةٌ
 *    خصوميّة قبل الشحن — وهو ما يحرسه القسمُ ٣ هنا:
 *    `useEffect` يقصّ `selectedQuantity` كلّما نزل السقف يبدو حمايةً، وهو
 *    على **عروض النسخ** بيعٌ زائدٌ حقيقيّ: هناك `selectedQuantity` مشتقّةٌ من
 *    مجموع القطع (`DealDetails` → `setSelectedQuantity(variantPiecesTotal)`)،
 *    فقصُّها إلى ٨ ومجموعُ النسخ ١٠ يُمرّر الحارسَ على ٨ ويخصم عشراً.
 *    ⇒ القصُّ على **الأزرار** وحدها، وحالةُ «نزل المخزون والورقةُ مفتوحة»
 *      تبقى للخادم. هذا الملفُّ يمنع عودةَ ذلك الخطّاف.
 *
 * 🪤 والقياسُ تنفيذٌ للدالّة + فحصٌ بنيويٌّ للعدّادين: «وجودُ الكود لا يُثبت
 *    أنه يُنادى»، والعكسُ كذلك — فالعدّادان يُقرأ موضعُ تصييرهما لا وجودُهما.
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
/** 🪤 التعليقُ يُجرَّد أوّلاً — حارسٌ قرأ تعليقَه هو وقع ٩ مرّات في هذا المشروع. */
const strip = (s) => s.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/^[ \t]*\/\/.*$/gm, '');

console.log('\nسقفُ الكمّية — عدّادان بسقفٍ واحد');

// ── ١) الدالّةُ تُترجَم وتُشغَّل على حالاتٍ حقيقيّة ────────────────────────
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-qty-'));
let ceil;
try {
    cp.execFileSync('npx', ['tsc', path.join(root, 'src/utils/dealQuantity.ts'),
        '--outDir', out, '--module', 'commonjs', '--target', 'es2020',
        '--skipLibCheck', '--esModuleInterop'], { cwd: root, stdio: 'pipe' });
    ({ dealQuantityCeiling: ceil } = require(path.join(out, 'dealQuantity.js')));
} catch (e) {
    check('ترجمةُ `dealQuantity.ts`', false, String(e.stdout || e.message).slice(0, 300));
}

if (typeof ceil !== 'function') {
    check('`dealQuantityCeiling` مُصدَّرة', false, 'لم تُحمَّل.');
} else {
    const C = (q, mx, cap = true) => ceil({ quantity: q, maxPerBooking: mx, hasStockCap: cap });
    // حالةُ ناصر بعينها: متبقٍّ ٨ بلا سقفِ تاجر ⇒ ٨ لا ١٨.
    check('متبقٍّ ٨ ⇒ السقف ٨ (حالةُ البلاغ)', C(8, null) === 8, `المقروء ${C(8, null)}`);
    check('سقفُ التاجر ٣ أقوى من متبقٍّ ٨', C(8, 3) === 3, `المقروء ${C(8, 3)}`);
    check('متبقٍّ ٢ أقوى من سقفِ تاجرٍ ٥', C(2, 5) === 2, `المقروء ${C(2, 5)}`);
    check('بلا كمّيةٍ محدّدة ⇒ بلا سقف', C(8, null, false) === Infinity, `المقروء ${C(8, null, false)}`);
    check('`unlimited` ⇒ بلا سقف', C('unlimited', null) === Infinity, `المقروء ${C('unlimited', null)}`);
    check('`unlimited` مع سقفِ تاجرٍ ٤ ⇒ ٤', C('unlimited', 4) === 4, `المقروء ${C('unlimited', 4)}`);
    // 🪤 صفرٌ متبقٍّ ⇒ ١ لا ٠: زرٌّ معطّلٌ وقيمةٌ صفرٌ لا يفهمها المشتري،
    //    والمنعُ الصحيح لنفاد الكمّية هو `isDealSoldOut` (تُخفي زرَّ الحجز).
    check('متبقٍّ ٠ ⇒ ١ لا ٠', C(0, null) === 1, `المقروء ${C(0, null)}`);
    check('سقفُ تاجرٍ ٠ = بلا سقف', C(8, 0) === 8, `المقروء ${C(8, 0)}`);
}

// ── ٢) العدّادان كلاهما مقصوصٌ على نفس القيمة ─────────────────────────────
let dd = '';
try { dd = strip(fs.readFileSync(path.join(root, 'src/pages/DealDetails.tsx'), 'utf8')); } catch { /* يسقط */ }

const incs = dd.match(/setSelectedQuantity\((?:q|selectedQuantity)\s*=>[^)]*\+\s*1[^)]*\)/g) || [];
check('عدّادا الزيادة اثنان لا أكثر', incs.length === 2, `وُجد ${incs.length}: ${JSON.stringify(incs)}`);
const unclamped = incs.filter(x => !/quantityCeiling/.test(x));
// 🔴 جوهرُ العيب: `q => q + 1` بلا `Math.min(quantityCeiling, …)`.
check('لا عدّادَ زيادةٍ بلا `quantityCeiling`', unclamped.length === 0,
    `بلا قصّ: ${JSON.stringify(unclamped)}`);
check('السقفُ يُحسب مرّةً واحدةً من `dealQuantityCeiling`',
    (dd.match(/dealQuantityCeiling\(/g) || []).length === 1
    && /import \{ dealQuantityCeiling \} from '\.\.\/utils\/dealQuantity'/.test(dd),
    'إمّا نسختان من الحساب أو الاستيرادُ مفقود.');
check('زرُّ ورقة الإتمام يُعطَّل عند السقف',
    /disabled=\{selectedQuantity >= quantityCeiling\}/.test(dd), 'لا تعطيلَ عند بلوغ السقف.');

// ── ٣) ولا يعود القصُّ التلقائيّ: خطّافٌ هنا = سقوطُ صفحةٍ أو بيعٌ زائد ────
// 🪤 موضعُ الحساب **بعد عودتين مبكّرتين** (`if (!deal …) return`), فأيُّ
//    `useMemo`/`useEffect` حولَه يُغيّر عددَ الخطّافات بين رسمتين.
const near = dd.slice(Math.max(0, dd.indexOf('const quantityCeiling') - 600),
    dd.indexOf('const quantityCeiling') + 600);
check('لا خطّافَ حول حساب السقف (عودتان مبكّرتان قبله)',
    !/use(Memo|Effect)\s*\(/.test(near),
    'خطّافٌ بعد عودةٍ مبكّرة ⇒ «Rendered more hooks…» ⇒ سقوطُ صفحة العرض.');
check('لا قصَّ تلقائيّاً لـ`selectedQuantity` على السقف (بيعٌ زائدٌ في عروض النسخ)',
    !/setSelectedQuantity\(\s*q\s*=>\s*\(?\s*q\s*>\s*quantityCeiling/.test(dd),
    'عاد القصُّ التلقائيّ — يفكّ ارتباطَ الكمّية بمجموع قطع النسخ.');
// والارتباطُ الذي يحميه ما سبق موجودٌ فعلاً — وإلّا كان الحارسُ يحرس عدماً.
check('ارتباطُ الكمّية بمجموع قطع النسخ قائم (مرساةُ الخطر)',
    /setSelectedQuantity\(variantPiecesTotal\)/.test(dd),
    'اختفى الارتباط — أعِد تقييمَ الفحص السابق، فقد تغيّر التصميم.');

console.log(`\n${fail === 0 ? '✅' : '❌'} ناجح ${pass} · فاشل ${fail}\n`);
process.exit(fail === 0 ? 0 : 1);
