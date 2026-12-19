#!/usr/bin/env node
/**
 * الفاتورة: سعرٌ لكلّ نوعٍ لا سعرٌ واحدٌ للجميع (v16.98)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر على الفاتورة TK-000076: «سعر القطعة مختلفة — كوب ورقي سعره ٢
 *    وكوب زجاج سعره [أعلى]، وهنا مكتوب في الفاتورة سعر القطعة ٢ ريال فقط».
 *    وقِيس على الإنتاج أنه محقّ تماماً: الطلبُ قطعتان بنوعين (٢ و٣) وإضافةٌ
 *    بريال، والإجماليُّ المجمَّد ٦٫٠٠ — بينما الورقةُ تطبع «سعر القطعة ٢٫٠٠».
 *    فيقرأ القارئُ ٢×٢=٤ ويرى الإجماليَّ ٦: **رقمان متناقضان على ورقةٍ واحدة**،
 *    وهي ورقةٌ يحتجّ بها المشتري والتاجرُ معاً.
 *    والسببُ أن `unitPrice` كان يُقرأ من **سعر العرض الأساس** مهما اختار المشتري.
 *
 * 🪤 **ولا تُعاد الفاتورةُ حسابَها أبداً** (قاعدةُ v14.17): `order_invoices`
 *    لقطةٌ مجمَّدةٌ لحظةَ الحجز، وقِيس أنها **لا تحفظ سعرَ قطعةٍ إطلاقاً** —
 *    تحفظ `total` فقط. فأسعارُ الأسطر تُقرأ من العرض الحيّ، وقد ينحرف لو بدّل
 *    التاجرُ سعرَ نوعٍ بعد البيع. ⇒ تُطبع **فقط** حين يساوي مجموعُها
 *    (+ التوصيل) الإجماليَّ المجمَّد. وإلّا طُبعت الأسماءُ بلا أسعار.
 *
 * 🪤 ويُشغَّل المكوّنُ فعلاً لا يُفحص نصُّه: فحصٌ نصّيٌّ لا يُثبت أن الرقم صار
 *    صحيحاً. والملفُّ هنا داخل المشروع عمداً — حلُّ الوحدات يصعد من موضع
 *    الملفّ، فملفٌّ في /tmp لا يرى `node_modules` (درسُ v16.28).
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');

const ROOT = path.join(__dirname, '..');
const ts = require(path.join(ROOT, 'node_modules/typescript'));

/** يُحمّل ملفَّ TypeScript وما يستورده من جيرانه، بلا خطوة بناء. */
const cache = new Map();
const loadTs = (abs) => {
    if (cache.has(abs)) return cache.get(abs);
    // 🪤 والامتداداتُ تُجرَّب كما يجرّبها المُجمِّع: `shared/` ملفّاتُها `.js`
    //    لا `.ts` (نسخةٌ واحدةٌ للموقع والبوتين)، وافتراضُ `.ts` وحده يكسر.
    const file = [abs, abs + '.ts', abs + '.tsx', abs + '.js',
                  path.join(abs, 'index.ts'), path.join(abs, 'index.js')]
        .find(f => { try { return fs.statSync(f).isFile(); } catch { return false; } });
    if (!file) throw new Error('تعذّر حلُّ الوحدة: ' + abs);
    // 🪤 `fileName` لازم (v17.31): بلا اسمٍ ومع `jsx` يقرأ المترجمُ **كلَّ** ملفٍّ بقواعد
    //    TSX، فتصير `<T>(p: Promise<T>) =>` في ملفّ `.ts` وسمَ JSX ويسقط الاختبار
    //    لسببٍ ليس من شأنه (`printOverlay.ts` → `prepared`). الامتدادُ يختار القواعد.
    const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, jsx: ts.JsxEmit.React },
        fileName: file,
    }).outputText;
    const mod = { exports: {} };
    cache.set(abs, mod.exports);
    // 🪤 ويُبدَّل عميلُ سوبابيس بقشرةٍ فارغة: `printInvoice` يصل إليه عبر
    //    سلسلةِ استيراد، وتحميلُه يرمي إن غابت متغيّراتُ البيئة — فيفشل
    //    الحارسُ **لسببٍ ليس من شأنه**. وهو لا يُنادى في بناء الفاتورة أصلاً.
    const req = (id) => /supabaseClient|services\/supabase/.test(id)
        ? { supabase: {} }
        : id.startsWith('.')
            ? loadTs(path.resolve(path.dirname(file), id))
            : Module.createRequire(file)(id);
    new Function('module', 'exports', 'require', js)(mod, mod.exports, req);
    cache.set(abs, mod.exports);
    return mod.exports;
};

const { buildBookingInvoice } = loadTs(path.join(ROOT, 'src/utils/printInvoice'));

let pass = 0, fail = 0;
const ck = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };

console.log('\nالفاتورة: سعرٌ لكلّ نوع');

// الطلبُ الحقيقيُّ ٧٤٦٣٩٥٠٥٧٨ كما قِيس على الإنتاج (١٢ ديسمبر ٢٠٢٦)
const DEAL = {
    itemName: 'شاي عالجمر', shopName: 'تاكي', discountedPrice: 2,
    variants: [
        { id: 'v_mxjb542dimrf', label: 'كوب ورقي', price: 2 },
        { id: 'v_mxjb5dh6wq63', label: 'كوب زجاج', price: 3 },
    ],
    options: [{ id: 'g_mxk6p32fx7yw', title: 'انواع الاكواب', choices: [
        { id: 'c_mxk6p32fa', label: 'كوب ورق' },
        { id: 'c_mxk6p32fb', label: 'كوب زجاج', price: 1 },
    ] }],
};
const ORDER = {
    barcode: '7463950578', bookedQuantity: 2, totalAmount: 6.00, userName: 'Nass',
    selectedOptions: [
        { c: 'c_mxk6p32fa', g: 'g_mxk6p32fx7yw', qty: 1 },
        { c: 'c_mxk6p32fb', g: 'g_mxk6p32fx7yw', qty: 1 },
        { c: 'v_mxjb542dimrf', g: '__variant__', qty: 1 },
        { c: 'v_mxjb5dh6wq63', g: '__variant__', qty: 1 },
    ],
    deal: DEAL,
};

const d = buildBookingInvoice(ORDER, true);
ck('لا سعرَ قطعةٍ واحدٍ مع الأنواع', d.unitPrice === undefined, `unitPrice=${d.unitPrice}`);
ck('الأسطرُ تتصالح مع الإجمالي المجمَّد', d.linePricesTrusted === true, `trusted=${d.linePricesTrusted}`);
const sum = d.items.reduce((a, i) => a + (i.price || 0) * (i.qty || 1), 0);
ck('مجموعُ الأسطر = ٦٫٠٠ (= الإجمالي)', Math.abs(sum - 6) < 0.005, `المجموع=${sum}`);
ck('«كوب ورقي» بسعره ٢', d.items.some(i => i.label === 'كوب ورقي' && i.price === 2));
ck('«كوب زجاج» بسعره ٣', d.items.some(i => i.label === 'كوب زجاج' && i.price === 3));
ck('والإضافةُ المدفوعة بريالها', d.items.some(i => i.kind === 'addon' && i.price === 1));

// الضبطُ الموجب: طلبٌ بسيط يبقى كما كان — وإلّا كان الإصلاحُ حذفاً لا تصحيحاً
const simple = buildBookingInvoice({
    barcode: '1', bookedQuantity: 3, totalAmount: 30, selectedOptions: [],
    deal: { itemName: 'منتج', discountedPrice: 10, variants: [], options: [] },
}, true);
ck('طلبٌ بلا أنواع: سعرُ القطعة يبقى ١٠', simple.unitPrice === 10, `unitPrice=${simple.unitPrice}`);
ck('ولا تُطبع له أسعارُ أسطر', simple.linePricesTrusted === false, `trusted=${simple.linePricesTrusted}`);

// وانحرافُ السعر بعد البيع لا يُطبع رقماً يناقض الإجماليَّ المجمَّد
const drift = buildBookingInvoice({ ...ORDER, deal: { ...DEAL, variants: [
    { id: 'v_mxjb542dimrf', label: 'كوب ورقي', price: 9 },
    { id: 'v_mxjb5dh6wq63', label: 'كوب زجاج', price: 9 },
] } }, true);
ck('سعرٌ بُدِّل بعد البيع ⇒ تُكتم أسعارُ الأسطر', drift.linePricesTrusted === false, `trusted=${drift.linePricesTrusted}`);

/**
 * ── زرُّ «اطبع الآن»: نُقل عقدُه إلى `scripts/check-invoice-print.js` (v17.08)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **وكان ما هنا يفرض تصميماً أمر ناصرٌ بإلغائه، ومبنيّاً على ادّعاءٍ لم أقِسه.**
 *    كتبتُ في v17.05 أن «`iframe.contentWindow.print()` لا يطبع شيئاً على iOS
 *    Safari — سلوكُ منصّةٍ موثَّق»، وبنيتُ عليه مساراً بديلاً وزرّاً ثانياً
 *    («📤 فتح للطباعة») وحارساً يفرضهما. ثمّ قال ناصر نصّاً: «أوّلاً كان مكتوباً
 *    طباعة **ويطبع**» — أي أن النداءَ البسيط كان يعمل عنده، وادّعائي كان خطأً.
 *    ⇒ أُسقط البديلُ والزرُّ الثاني، **والحارسُ معهما**: حارسٌ يحرس قراراً
 *    انعكس يصير جداراً أمام الإصلاح لا شبكةَ أمانٍ له.
 * 🪤 والعقدُ الجديد مقيسٌ لا مظنون: الورقةُ تُرسم قبل أيّ `await`، والزرُّ
 *    يُسنَد قبله، ولا يُنشَأ معطّلاً، ونداءُ `print()` غيرُ مشروط، وزرٌّ واحد.
 */

console.log(`\n${fail ? '❌' : '✅'} ${pass} ناجحاً · ${fail} فاشلاً\n`);
process.exit(fail ? 1 : 0);
