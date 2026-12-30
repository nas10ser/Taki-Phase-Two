#!/usr/bin/env node
/**
 * مرآةُ بطاقة مهلة الحجز — **تصييرٌ حقيقيّ** لا بحثٌ نصّيّ (v17.25)
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر (١٧ ديسمبر ٢٠٢٦): يُستبدل عنوانُ البطاقة بجملته **كاملةً**:
 *   «كم من الوقت سيبقى الطلب محجوزاً للمشتري، وفي حال عدم حضوره خلال
 *    المدّة التي تضعها سيُلغى طلبه».
 * والبطاقةُ تُعرض في موضعين: «سياسات متجري» (استلام) و«خدمة التوصيل» (توصيل).
 *
 * ما يحرسه هذا الملفّ — بقراءة ما يُصيَّر فعلاً للتاجر:
 *   ① عنوانُ الاستلام هو جملةُ ناصر بنصّها (عربياً) وترجمتُها (إنجليزياً).
 *   ② وعنوانُ التوصيل **لا** يقول «عدم حضوره»: مشتري التوصيل لا يحضر، والمهلةُ
 *      تتوقّف حين يبدأ التاجرُ التوصيل (`taki_delivery_hold_stopped`).
 *   ③ وأمثلةُ الاستلام (المخبز · «في طريقهم إليك») لا تظهر في بطاقة التوصيل —
 *      كانت تظهر فيها قبل v17.25 وهي كذبٌ هناك.
 *   ④ وشرطُ الإلغاء لا يُكرَّر تحت العنوان مرّةً ثانية، والاستثناءُ المدفوع يُقال.
 *   ⑥ المدى «بين …» مجرورٌ («بين ساعة واحدة وساعتين»)، والحقلُ يُقرأ بلا تخمين
 *      («١٫٥» ⇒ ١٫٥ لا ١ · «2-3» ⇒ رفضٌ لا ٢ · «8,760» ⇒ رفضٌ لا ٨).
 *   ⑦ **تفاعلٌ حقيقيّ** على دالّة المكوّن نفسِها: تحميلٌ ⇒ كتابةٌ ⇒ حفظٌ ⇒
 *      إعادةُ تصيير. كان «٣» يُحفظ ثمّ تقول البطاقة «الاستلام NaN ساعة»
 *      (`Number('٣')`)، و«١٫٥» يُحفظ ١ بصمت. والتصييرُ الساكن لا يُشغّل
 *      `useEffect` فلا يبلغ ذلك — ولا يُفرّق «بين ساعة و٧٢» (الصيغتان
 *      متطابقتان عند ١ و٧٢) — فالمدى يُقاس هنا على ١–٢ حيث تفترقان.
 *   ⑧ **نسختان معاً** (الاستلامُ في «سياسات متجري» والتوصيلُ في «خدمة التوصيل»):
 *      حفظُ إحداهما لا يُعيد ما حفظته الأخرى للتوّ — كانت الثانيةُ تُرسل قيمةَ
 *      الأولى من لحظة التحميل (أمسكته المراجعة). وتغييرٌ من جهازٍ آخر لا تُخفيه
 *      ذاكرةُ الدقيقة، والحفظُ يُبطلها، وتعذّرُ قراءة النصف المخفيّ يوقف الحفظ.
 *      والكاتبُ الثاني للذاكرة نفسِها (حفظُ سياسة الاستبدال) يُبطلها كذلك.
 *   ⑨ (v17.25، المراجعةُ الثانية) ما يُكتب **أثناء** الحفظ يبقى · والإبطالُ بعد عودة
 *      الكتابة لا قبلها · وردٌّ ضائعٌ بعد كتابةٍ وقعت يُبطل الذاكرةَ في الكاتبين ·
 *      وتفريغُ نصفٍ ثمّ حفظُ الآخر لا يُعيده رقماً · وقراءةٌ فاشلةٌ لا تُخزَّن فتعلق
 *      البطاقةُ على «تعذّر الجلب» · والنصفُ المخفيُّ خارج المدى يُسمّى هو وبطاقتُه.
 *   ⑩ (v17.26، المراجعة) **أرباعُ الساعة كبطاقة المدير**: «1.30» و«2.45» كانتا تُحفظان
 *      ١٫٣ و٢٫٤٥ ساعة بلا كلمة (لوحةُ الأرقام بلا نقطتين رأسيّتين) ⇒ رفضٌ بلغة الواجهة
 *      ولا نداء · والقسمةُ تامّة · وما لم يُمسّ يمرّ كما حُفظ، والنصفُ المخفيُّ كذلك ·
 *      وما كُتب يُفحص ولو طابق المحفوظَ الشاذَّ معنىً.
 * 🪤 والخادمُ الوهميُّ **أمينٌ للسلك** (أمسكت المراجعةُ ثلاثَ ثغراتٍ فيه): الوسائطُ
 *    تعبر `JSON` كما تعبر الشبكة (`undefined` يسقط فتردّ PostgREST بـ`PGRST202`
 *    لا بـ`null`) · ويفحص المدى كما تفحصه القاعدة (الاستلامُ أوّلاً) · ويُعيد
 *    المهلةَ **المعمولَ بها** مع المخصَّصة — وإلّا مرّت كسرةٌ تقرأ إحداهما مكان الأخرى.
 * 🪤 وحارسُ الاكتمال: وعدٌ لا يُحسم يُفرغ حلقةَ الأحداث فيخرج Node بصفرٍ بلا ملخّص.
 *
 * 🪤 ولماذا `transpileModule` لا `tsc`: المكوّن يستورد `AppContext`، و`tsc`
 *    يتبع الاستيرادَ فيُترجم التطبيقَ كلَّه. هنا يُترجم المكوّنُ وأدواتُه
 *    **ومستودعُه وذاكرتُه**، ويُستبدل `AppContext` ونداءُ الخادم (`supabase.rpc`)
 *    وحدهما — فالمُختبَرُ هو **ملفّاتُ التطبيق نفسُها** لا نسخٌ منها.
 * 🪤 والمخرَجُ داخل المشروع (`node_modules/.cache-…`) لا في /tmp: المكوّن
 *    يُنادي `require('react')`، وحلُّ الوحدات يصعد من موضع الملفّ.
 * 🪤 وكُسر قبل اعتماده (التفصيلُ في `progress.md`): «وإن لم…، سيُلغى» ⇒ ② ·
 *    `holdLabel` مكان `holdLabelGen` في المدى ⇒ ⑥ و⑦ · القراءةُ القديمة
 *    (`parseFloat` بعد الأرقام وحدها) ⇒ ⑥ و⑦ · حفظُ النصّ كما كُتب ⇒ ⑦ ·
 *    وفي v17.26: بلا فحص الخطوة ⇒ ⑩ · الفحصُ على ما لم يُمسّ أيضاً ⇒ ⑩ · رسالةٌ
 *    عربيّةٌ للّغتين ⇒ ⑩ · بلا «،» ⇒ ⑥.
 * 🪤 والمخرَجُ المؤقّت يُمسح عند **كلّ** خروج (`process.on('exit')`): خروجُ المهلة أو
 *    حارسِ الاكتمال لا يمرّ بـ`finally`، فبقي مجلّدٌ يتيمٌ في `node_modules` (وُجد).
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

console.log('\nمرآةُ بطاقة مهلة الحجز (تصييرٌ حقيقيّ)');
// 🪤 حارسُ الاكتمال (السببُ في الترويسة): خروجٌ قبل الملخّص فشلٌ لا نجاح.
let finished = false;
process.on('beforeExit', () => {
    if (!finished) { console.log('  ✗ الاختبارُ لم يكتمل — وعدٌ لم يُحسم فخرج Node قبل الملخّص'); process.exit(1); }
});
setTimeout(() => { console.log('  ✗ الاختبارُ تجاوز مهلتَه (٦٠ ثانية)'); process.exit(1); }, 60_000).unref();

let ts;
try { ts = require(path.join(root, 'node_modules', 'typescript')); }
catch (e) { console.log('  ✗ لا مترجم TypeScript — ' + e.message); process.exit(1); }

const out = fs.mkdtempSync(path.join(root, 'node_modules', '.cache-taki-holdcard-'));
// 🪤 يُمسح عند كلّ خروج (السببُ في الترويسة) — `rmSync` متزامنٌ فيعمل داخل `exit`.
process.on('exit', () => { try { fs.rmSync(out, { recursive: true, force: true }); } catch { /* مخزنٌ مؤقّت */ } });
const emit = (rel, js) => {
    const p = path.join(out, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, js);
};
for (const rel of ['components/seller/HoldHoursCard.tsx', 'utils/bookingHold.ts', 'utils/arPlural.ts',
    'repositories/refundRepository.ts', 'utils/memoAsync.ts']) {
    const src = fs.readFileSync(path.join(root, 'src', rel), 'utf8');
    const r = ts.transpileModule(src, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019,
            jsx: ts.JsxEmit.React, esModuleInterop: true,
        },
        fileName: rel,
    });
    emit(rel.replace(/\.tsx?$/, '.js'), r.outputText);
}
// المُستبدَلُ ثلاثةٌ صغيرة: سياقُ التطبيق · نداءُ الخادم · والسجلّ. ولا شيء غيرها.
emit('context/AppContext.js', 'exports.useApp = () => globalThis.__takiHoldCardApp;');
// والخادمُ يُوجَّه من كلّ حالة (⑦): التصييرُ الساكن لا يناديه أصلاً.
emit('services/supabaseClient.js', 'exports.supabase = { rpc: async (fn, args) => globalThis.__takiRpc(fn, args) };');
emit('services/realtimeService.js', 'exports.realtimeService = { rereadAccount() {} };');
emit('utils/logger.js', 'exports.logger = new Proxy({}, { get: () => () => {} });');

const React = require(path.join(root, 'node_modules', 'react'));
const { renderToStaticMarkup } = require(path.join(root, 'node_modules', 'react-dom', 'server'));
const Card = require(path.join(out, 'components', 'seller', 'HoldHoursCard.js')).default;
const hold = require(path.join(out, 'utils', 'bookingHold.js'));

// افتراضُ المنصّة — يقرؤه التطبيقُ الوهميّ والخادمُ الوهميّ من مصدرٍ واحد.
const PLAT = { p: 2, d: 6 };
const render = (only, language) => {
    globalThis.__takiHoldCardApp = {
        user: { id: 'u-test' }, language,
        platformSettings: { deliveryEnabled: true, bookingHolds: { pickupHours: PLAT.p, deliveryHours: PLAT.d } },
        customAlert: async () => {},
    };
    return renderToStaticMarkup(React.createElement(Card, only ? { only } : {}));
};
// النصُّ كما يقرؤه الإنسان: بلا وسوم، وبفكّ ترميز HTML.
const text = (html) => html.replace(/<[^>]+>/g, '\n')
    .replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&')
    .split('\n').map(s => s.trim()).filter(Boolean);

const NASSER_AR = '⏳ كم من الوقت سيبقى الطلب محجوزاً للمشتري؟ وفي حال عدم حضوره خلال المدّة التي تضعها، سيُلغى طلبه.';
const NASSER_EN = '⏳ How long will the order stay held for the buyer? If they do not show up within the window you set, their order will be cancelled.';

const pAr = text(render('pickup', 'ar'));
const pEn = text(render('pickup', 'en'));
const dAr = text(render('delivery', 'ar'));
const dEn = text(render('delivery', 'en'));

// ① عنوانُ الاستلام = جملةُ ناصر بنصّها، وهو أوّلُ ما في البطاقة
check('عنوانُ الاستلام هو جملةُ ناصر كاملةً', pAr[0] === NASSER_AR, `المُصيَّر: «${pAr[0]}»`);
check('وترجمتُها الإنجليزيّة', pEn[0] === NASSER_EN, `المُصيَّر: «${pEn[0]}»`);
check('ولا بقيّةَ للعنوان القديم', !pAr.join(' ').includes('كم مدّة الحجز') && !pAr.join(' ').includes('كم تنتظر'));

// ② عنوانُ التوصيل صادقٌ للتوصيل
check('عنوانُ التوصيل يسأل السؤالَ نفسَه', dAr[0].startsWith('⏳ كم من الوقت سيبقى طلب التوصيل محجوزاً للمشتري؟'), `المُصيَّر: «${dAr[0]}»`);
check('ويقول متى يُلغى التوصيلُ فعلاً — ببنية جملة ناصر',
    dAr[0] === '⏳ كم من الوقت سيبقى طلب التوصيل محجوزاً للمشتري؟ وفي حال عدم بدء توصيله خلال المدّة التي تضعها، سيُلغى طلبه.',
    `المُصيَّر: «${dAr[0]}»`);
// «إنْ» أداةُ شرط، وجوابُها المبدوءُ بالسين يلزمه الفاء («فسيُلغى») — و«في حال» ليست أداةً.
check('ولا جوابَ شرطٍ بالسين بلا فاء في أيّ سطر', ![...pAr, ...dAr].some((l) => /(^|\s)وإن لم[^،.؟]*،\s*س/.test(l)),
    [...pAr, ...dAr].find((l) => /(^|\s)وإن لم[^،.؟]*،\s*س/.test(l)));
check('ولا يَعِد بـ«عدم حضوره» في التوصيل', !dAr.join(' ').includes('حضوره') && !dEn.join(' ').includes('show up'),
    'مشتري التوصيل لا يحضر — المهلةُ تتوقّف ببدء التوصيل');
check('والعنوانُ الإنجليزيّ للتوصيل', dEn[0] === '⏳ How long will a delivery order stay held for the buyer? If you do not start delivering it within the window you set, the order will be cancelled.', `المُصيَّر: «${dEn[0]}»`);

// ③ الأمثلةُ في موضعها
const has = (lines, s) => lines.some(l => l.includes(s));
check('مثالُ المخبز في بطاقة الاستلام', has(pAr, 'المخبز') && has(pEn, 'bakery'));
check('ولا يظهر في بطاقة التوصيل', !has(dAr, 'المخبز') && !has(dEn, 'bakery'),
    'كان يظهر هناك قبل v17.25');
check('«في طريقهم إليك» للاستلام وحده', has(pAr, 'في طريقهم إليك') && !has(dAr, 'في طريقهم إليك') && !has(dEn, 'on their way'));
// الجملُ بنصّها لا بكلماتٍ مفتاحيّة: جملةٌ تسمّي الحدثَ الخطأ («تأكيد الاستلام» يوقف
// المهلة) تحوي الكلماتِ نفسَها وهي كاذبة — `acknowledge_booking` لا تكتب `delivery_tracks`.
const D_STOP_AR = 'تتوقّف المهلة بمجرّد أن تضغط «🚚 بدء التوصيل»، ويظهر هذا الزرّ بعد «تأكيد استلام الطلب».';
const D_STOP_EN = 'The clock stops the moment you press “🚚 Start delivery”; that button appears after “Confirm Receipt of Order”.';
const D_SAFE_AR = 'وبعد التسليم امسح رمز المشتري لإتمام الطلب؛ فالطلب الذي انطلق ولم يُتمَّ يُلغى تلقائياً بعد مهلة أمانٍ تحدّدها المنصّة.';
const D_SAFE_EN = 'After handing it over, scan the buyer’s code to complete the order — an order that left but was never completed is still cancelled automatically after a safety period set by the platform.';
check('وبطاقةُ التوصيل تقول متى تتوقّف المهلة (بنصّها)', dAr.includes(D_STOP_AR) && dEn.includes(D_STOP_EN),
    `عربيّ: ${dAr.includes(D_STOP_AR)} · إنجليزيّ: ${dEn.includes(D_STOP_EN)}`);
check('وأنّ التوقّف ليس إلى الأبد: يُتمّ بمسح الرمز، وإلّا أُلغي بعد مهلة الأمان', dAr.includes(D_SAFE_AR) && dEn.includes(D_SAFE_EN),
    `عربيّ: ${dAr.includes(D_SAFE_AR)} · إنجليزيّ: ${dEn.includes(D_SAFE_EN)}`);
check('ومهلةُ الأمان بلا رقم (إعدادٌ يُضبط)', ![D_SAFE_AR, D_SAFE_EN].some((t) => /[0-9٠-٩]/.test(t)));
check('ولا يظهر شرحُ التوصيل في بطاقة الاستلام', !has(pAr, 'بدء التوصيل') && !has(pEn, 'Start delivery'));

// ④ لا تكرار، والمدفوعُ يُقال
const count = (lines, s) => lines.join('\n').split(s).length - 1;
check('شرطُ «عدم حضوره» يُقال مرّةً واحدة (في العنوان)', count(pAr, 'عدم حضوره') === 1, `عددُه: ${count(pAr, 'عدم حضوره')}`);
check('واستثناءُ المدفوع يُقال في البطاقتين', has(pAr, 'المدفوع إلكترونياً لا يُلغى تلقائياً') && has(dAr, 'المدفوع إلكترونياً لا يُلغى تلقائياً')
    && has(pEn, 'paid online is never cancelled') && has(dEn, 'paid online is never cancelled'));

// ⑤ ولا تسرّب لغة: الإنجليزيّةُ بلا حرفٍ عربيّ، والحقلان في موضعهما
check('النسخةُ الإنجليزيّة بلا حرفٍ عربيّ', ![...pEn, ...dEn].some(l => /[\u0600-\u06FF]/.test(l)),
    [...pEn, ...dEn].find(l => /[\u0600-\u06FF]/.test(l)));
check('بطاقةُ الاستلام تعرض حقلَ الاستلام وحده', has(pAr, 'الاستلام (ساعات)') && !has(pAr, 'التوصيل (ساعات)'));
check('وبطاقةُ التوصيل حقلَ التوصيل وحده', has(dAr, 'التوصيل (ساعات)') && !has(dAr, 'الاستلام (ساعات)'));

// ⑥ المدى والقراءة — الدالّتان نفسُهما
check('المدى مجرورٌ بعد «بين» (حيث تفترق الصيغتان)', hold.holdRangeLabel(1, 2, true) === 'بين ساعة واحدة وساعتين',
    `المُخرَج: «${hold.holdRangeLabel(1, 2, true)}»`);
check('وبالإنجليزيّة', hold.holdRangeLabel(1, 2, false) === 'between one hour and two hours', hold.holdRangeLabel(1, 2, false));
const PARSE = [['٣', 3], ['١٫٥', 1.5], ['1,5', 1.5], ['۲', 2], [' 2 ', 2], ['.5', 0.5], ['3.', 3], ['٠٫٢٥', 0.25],
    ['', null], ['   ', null], ['abc', undefined], ['2-3', undefined], ['1.5.2', undefined], ['٣ ساعات', undefined],
    ['NaN', undefined], ['Infinity', undefined], ['1e2', undefined],
    // ما يصحّ قراءتُه آلافاً ملتبسٌ (ثمانيةُ آلافٍ أم ٨٫٧٦؟) ⇒ رفضٌ لا تخمين؛ وما لا يصحّ آلافاً كسرٌ.
    ['8,760', undefined], ['1,000', undefined], ['٨٬٧٦٠', undefined], ['1,234,567', undefined],
    ['12,25', 12.25], ['0,5', 0.5], ['0,250', 0.25],
    // v17.26 — والفاصلةُ العربيّة «،» كسرٌ كالأخريين، وتلتبس بالآلاف مثلَهما.
    ['1،5', 1.5], ['١،٥', 1.5], ['12،25', 12.25], ['8،760', undefined], ['٨،٧٦٠', undefined]];
const badParse = PARSE.filter(([raw, want]) => !Object.is(hold.parseHoldHours(raw), want));
check(`قراءةُ الحقل: ${PARSE.length} مُدخلاً — رقمٌ نظيفٌ أو فراغٌ أو رفض`, badParse.length === 0,
    badParse.map(([raw, want]) => `«${raw}» ⇒ ${hold.parseHoldHours(raw)} (المتوقَّع ${want})`).join(' · '));
const cardSrc = fs.readFileSync(path.join(root, 'src/components/seller/HoldHoursCard.tsx'), 'utf8');
check('والبطاقةُ لا تصوغ المدى بيدها ولا تقرأ المحفوظَ بـ`Number`',
    !/hold(Label|LabelGen)\((min|max|lo|hi)\b/.test(cardSrc) && !/Number\(saved\./.test(cardSrc)
        && (cardSrc.match(/holdRangeLabel\(/g) || []).length === 3,
    'المدى في التنبيه (بلغة الواجهة) وفي التلميح (بلغتين) = ثلاثة نداءات');

// ⑦ تفاعلٌ حقيقيّ على دالّة المكوّن نفسِها — بخطّافاتٍ مصغّرة (لا DOM هنا).
//    المترجَمُ يقرأ `useState` حيّةً من كائن React (`__importStar` يُنشئ مُحصِّلات)،
//    فيُستبدل على الكائن نفسِه **أثناء تصيير النسخة وحدها** ثمّ يُعاد — فتعيش
//    نسختان معاً كلٌّ بحالتها (⑧).
//    والمستودعُ وذاكرتُه **حقيقيّان**؛ المُستبدَلُ نداءُ الخادم وحده.
const kids = (e) => { const c = e && e.props && e.props.children; return c == null ? [] : Array.isArray(c) ? c.flat(Infinity) : [c]; };
const find = (e, pred) => {
    if (!e || typeof e !== 'object') return null;
    if (pred(e)) return e;
    for (const k of kids(e)) { const r = find(k, pred); if (r) return r; }
    return null;
};
const findAll = (e, pred, acc = []) => {
    if (!e || typeof e !== 'object') return acc;
    if (pred(e)) acc.push(e);
    for (const k of kids(e)) findAll(k, pred, acc);
    return acc;
};
const textOf = (e) => (e == null || typeof e === 'boolean') ? []
    : (typeof e === 'string' || typeof e === 'number') ? [String(e)]
        : Array.isArray(e) ? e.flatMap(textOf) : kids(e).flatMap(textOf);

const memo = require(path.join(out, 'utils', 'memoAsync.js'));
const repo = require(path.join(out, 'repositories', 'refundRepository.js')).refundRepository;
// خادمٌ وهميٌّ بعقد الدالّتين الحيّتين: `store_policies` تُعيد المخصَّصَ (أو `null`)
// والحدّين، و`merchant_set_booking_holds` تكتب **النصفين معاً** كما تفعل القاعدة.
let server;
const resetServer = (o = {}) => {
    memo.clearAsyncMemo();                   // الذاكرةُ حالةُ وحدة: لا تتسرّب بين الحالات
    server = { p: null, d: null, min: 1, max: 2, policy: null, terms: null,
        saveResult: null, failReads: false, gate: null, lostResponse: false, calls: [], ...o };
};
// ردٌّ ضاع في الطريق **بعد** أن وقعت الكتابة — كما يُرجعه سوبابيس لخطأ نقل.
const LOST = { data: null, error: { message: 'TypeError: Failed to fetch' } };
globalThis.__takiRpc = async (fn, rawArgs) => {
    // الوسائطُ تعبر السلكَ كما تعبره فعلاً: `undefined` يسقط من JSON.
    const args = JSON.parse(JSON.stringify(rawArgs ?? {}));
    if (fn === 'store_policies') {
        if (server.failReads) return { data: null, error: { message: 'network' } };
        // ومعها المعمولُ بها (المخصَّصةُ وإلّا افتراضُ المنصّة) كما تُعيدها الدالّةُ الحيّة.
        return { data: { hold_pickup_custom: server.p, hold_delivery_custom: server.d,
            hold_pickup_hours: server.p ?? PLAT.p, hold_delivery_hours: server.d ?? PLAT.d,
            hold_min_hours: server.min, hold_max_hours: server.max,
            refund_policy: server.policy, store_terms: server.terms }, error: null };
    }
    if (fn === 'merchant_set_booking_holds') {
        // الوسيطان بلا افتراض ⇒ غيابُ أحدهما لا يصل الدالّة: PostgREST لا تجد توقيعاً.
        if (!('p_pickup' in args) || !('p_delivery' in args)) {
            return { data: null, error: { code: 'PGRST202',
                message: 'Could not find the function public.merchant_set_booking_holds in the schema cache' } };
        }
        server.calls.push([args.p_pickup, args.p_delivery]);
        if (server.saveResult) return { data: server.saveResult, error: null };
        if (server.gate) await server.gate;           // الطلبُ في الطريق: الخادمُ لم يكتب بعد
        // المدى كما تفحصه القاعدة: الاستلامُ أوّلاً، والرفضُ يُعيد الحدّين.
        const out = (v) => v != null && (v < server.min || v > server.max);
        if (out(args.p_pickup)) return { data: { ok: false, error: 'PICKUP_OUT_OF_RANGE', min: server.min, max: server.max }, error: null };
        if (out(args.p_delivery)) return { data: { ok: false, error: 'DELIVERY_OUT_OF_RANGE', min: server.min, max: server.max }, error: null };
        server.p = args.p_pickup; server.d = args.p_delivery;
        return server.lostResponse ? LOST : { data: { ok: true }, error: null };
    }
    if (fn === 'merchant_set_policies') {
        server.policy = args.p_refund_policy; server.terms = args.p_store_terms;
        return server.lostResponse ? LOST : { data: { ok: true }, error: null };
    }
    return { data: null, error: { message: `نداءٌ غيرُ متوقَّع: ${fn}` } };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

function mount(only, language, alerts, deliveryEnabled = true) {
    const states = []; let idx = 0; let effects = [];
    const shim = {
        useState: (init) => {
            const k = idx++;
            if (!(k in states)) states[k] = typeof init === 'function' ? init() : init;
            return [states[k], (v) => { states[k] = typeof v === 'function' ? v(states[k]) : v; }];
        },
        useCallback: (fn) => fn,
        useEffect: (fn) => { effects.push(fn); },
    };
    const render = () => {
        const real = { useState: React.useState, useEffect: React.useEffect, useCallback: React.useCallback };
        Object.assign(React, shim);
        globalThis.__takiHoldCardApp = {
            user: { id: 'u-test' }, language,
            platformSettings: { deliveryEnabled, bookingHolds: { pickupHours: 2, deliveryHours: 6 } },
            customAlert: async (m) => { alerts.push(m); },
        };
        try { idx = 0; effects = []; return Card(only ? { only } : {}); }
        finally { Object.assign(React, real); }
    };
    return {
        load: async () => { render(); for (const fn of effects) fn(); await tick(); },   // التركيب ⇒ `load()`
        type: (v) => find(render(), (e) => e.type === 'input').props.onChange({ target: { value: v } }),
        typeNth: (n, v) => findAll(render(), (e) => e.type === 'input')[n].props.onChange({ target: { value: v } }),
        save: async () => { await find(render(), (e) => e.type === 'button').props.onClick(); },
        view: () => {
            const tree = render();
            const inp = find(tree, (e) => e.type === 'input');   // حالةُ «تعذّر الجلب» بلا حقل
            return {
                lines: textOf(tree).map((t) => t.trim()).filter(Boolean),
                input: inp ? inp.props.value : null,
                inputs: findAll(tree, (e) => e.type === 'input').map((e) => e.props.value),
                button: textOf(find(tree, (e) => e.type === 'button')).join(''),
            };
        },
    };
}
async function interact({ only, language, typed, srv = {}, saveResult = null, deliveryEnabled = true }) {
    resetServer({ ...srv, saveResult });
    const alerts = [];
    const card = mount(only, language, alerts, deliveryEnabled);
    await card.load();
    card.type(typed);
    await card.save();
    return { ...card.view(), calls: server.calls, alerts };
}

(async () => {
    // أ — «١٫٥» بلوحة عربيّة: يُحفظ ١٫٥ لا ١، ويُعرض المحفوظُ، ولا NaN، والزرُّ «محفوظة»
    const a = await interact({ only: 'pickup', language: 'ar', typed: '١٫٥' });
    check('«١٫٥» يُرسَل ١٫٥ إلى القاعدة (لا ١)', JSON.stringify(a.calls) === '[[1.5,null]]', `أُرسل: ${JSON.stringify(a.calls)}`);
    check('والمدى بعد التحميل مجرور، والمعمولُ به هو المحفوظ',
        a.lines.includes('بين ساعة واحدة وساعتين. والمعمول به الآن: الاستلام 1.5 ساعة.'),
        `السطر: «${a.lines.find((l) => l.startsWith('بين')) || '(لا سطر)'}»`);
    check('والحقلُ يعرض ما حُفظ، والزرُّ «محفوظة»', a.input === '1.5' && a.button === '✓ محفوظة',
        `الحقل: «${a.input}» · الزرّ: «${a.button}»`);
    // ب — «٣» بأرقامٍ هنديّة: لا «NaN ساعة» بعد الحفظ
    const b = await interact({ only: 'pickup', language: 'ar', typed: '٣', srv: { max: 72 } });
    check('«٣» يُرسَل ٣، ولا «NaN» في البطاقة بعد الحفظ',
        JSON.stringify(b.calls) === '[[3,null]]' && !b.lines.some((l) => /NaN/.test(l))
            && b.lines.includes(`${hold.holdRangeLabel(1, 72, true)}. والمعمول به الآن: الاستلام ${hold.holdLabel(3, true)}.`),
        `أُرسل: ${JSON.stringify(b.calls)} · ${b.lines.find((l) => /NaN|المعمول/.test(l))}`);
    // ج — بطاقةُ التوصيل بالإنجليزيّة: النصفُ المخفيّ يُرسل ما على الخادم
    const c = await interact({ only: 'delivery', language: 'en', typed: '١٫٥', srv: { p: 1.25 } });
    check('التوصيلُ يُرسل ١٫٥ والاستلامُ المخفيّ ما على الخادم (١٫٢٥)', JSON.stringify(c.calls) === '[[1.25,1.5]]', `أُرسل: ${JSON.stringify(c.calls)}`);
    check('وبالإنجليزيّة: المدى والمعمولُ به بلا NaN',
        c.lines.includes('Between one hour and two hours. In effect now: delivery 1.5 hours.'),
        `السطر: «${c.lines.find((l) => l.startsWith('Between')) || '(لا سطر)'}»`);
    // د — مُدخلٌ غيرُ نظيف: رفضٌ برسالة، ولا نداءَ للقاعدة
    const d = await interact({ only: 'pickup', language: 'ar', typed: '2-3' });
    check('«2-3» يُرفض برسالةٍ ولا يُرسَل شيء', d.calls.length === 0 && /اكتب رقم ساعات صحيحاً/.test(d.alerts[0] || ''),
        `أُرسل: ${JSON.stringify(d.calls)} · التنبيه: ${d.alerts[0]}`);
    // هـ — رفضُ القاعدة خارج المدى: التنبيهُ مجرورٌ ومن حدود القاعدة
    const e = await interact({ only: 'pickup', language: 'ar', typed: '5',
        saveResult: { ok: false, error: 'PICKUP_OUT_OF_RANGE', min: 1, max: 2 } });
    check('وتنبيهُ «خارج المدى» مجرورٌ: «بين ساعة واحدة وساعتين»',
        e.alerts[0] === 'المهلة يجب أن تكون بين ساعة واحدة وساعتين.', `التنبيه: «${e.alerts[0]}»`);

    // ⑧ نسختان معاً — وكسراتُها مقيسة: لقطةُ التركيب للنصف المخفيّ (سلوكُ ما قبل
    //    v17.25) ⇒ أ+ب · بلا إبطالٍ بعد الحفظ ⇒ ج وحدها · بلا `fresh` ⇒ ب+د (الذاكرةُ
    //    تُخفي تعذّرَ القراءة أيضاً فيُرسَل القديمُ ويُقال «حُفظت») · تجاهلُ التعذّر ⇒ د وحدها
    //    · حفظُ السياسة بلا إبطال ⇒ هـ وحدها.
    // ⑧أ اللوحةُ نفسُها: يحفظ الاستلامَ ثمّ التوصيلَ ⇒ لا يُعاد الاستلامُ إلى ما قبل حفظه.
    resetServer({ p: 2, d: 6, max: 72 });
    const al = [];
    const P = mount('pickup', 'ar', al), D = mount('delivery', 'ar', al);
    await P.load(); await D.load();
    P.type('24'); await P.save();
    D.type('3'); await D.save();
    check('بطاقتان مفتوحتان معاً: حفظُ التوصيل لا يُعيد الاستلامَ المحفوظ للتوّ',
        JSON.stringify(server.calls) === '[[24,6],[24,3]]' && server.p === 24 && server.d === 3,
        `أُرسل: ${JSON.stringify(server.calls)} · على الخادم: ${server.p}/${server.d} (المتوقَّع 24/3)`);
    check('وكلا الحفظين قال «حُفظت» — وصدق', al.length === 2 && al.every((m) => m.startsWith('✅')), al.join(' | '));
    // ⑧ب جهازٌ آخر غيّر الاستلامَ بعد أن حُمّلت البطاقة: ذاكرةُ الدقيقة لا تُخفيه عند الحفظ.
    resetServer({ p: 2, d: 6, max: 72 });
    const D2 = mount('delivery', 'ar', []);
    await D2.load();
    server.p = 30;
    D2.type('3'); await D2.save();
    check('وتغييرٌ من جهازٍ آخر لا تُخفيه الذاكرة: يُرسل ما على الخادم الآن',
        JSON.stringify(server.calls) === '[[30,3]]', `أُرسل: ${JSON.stringify(server.calls)} (المتوقَّع [[30,3]])`);
    // ⑧ج الحفظُ يُبطل الذاكرة: بطاقةٌ تُفتح بعده وقارئُ صفحة المتجر يريان المحفوظ.
    resetServer({ p: 2, d: 6, max: 72 });
    const P3 = mount('pickup', 'ar', []);
    await P3.load(); P3.type('24'); await P3.save();
    const P4 = mount('pickup', 'ar', []);
    await P4.load();
    const pol = await repo.storePolicies('u-test');
    check('والحفظُ يُبطل الذاكرة: بطاقةٌ تُفتح بعده وصفحةُ المتجر تريان المحفوظ',
        P4.view().input === '24' && pol.holdPickupCustom === 24,
        `البطاقة: «${P4.view().input}» · الصفحة: ${pol.holdPickupCustom} (المتوقَّع 24)`);
    // ⑧د تعذّرُ قراءة النصف المخفيّ يوقف الحفظ: إرسالُ لقطةٍ قديمةٍ هو العيبُ نفسُه.
    resetServer({ p: 2, d: 6, max: 72 });
    const al4 = [];
    const D5 = mount('delivery', 'ar', al4);
    await D5.load();
    server.failReads = true;
    D5.type('3'); await D5.save();
    check('وتعذّرُ قراءة النصف المخفيّ يوقف الحفظ برسالة',
        server.calls.length === 0 && al4[0] === 'تعذّر الحفظ — حاول مرة أخرى.',
        `أُرسل: ${JSON.stringify(server.calls)} · التنبيه: ${al4[0]}`);
    check('والزرُّ لا يعلق على «جارٍ الحفظ…» بعد التوقّف', D5.view().button === '💾 حفظ المهلة',
        `الزرّ: «${D5.view().button}»`);
    // ⑧هـ والمفتاحُ نفسُه يكتبه كاتبٌ ثانٍ — حفظُ «سياسة الاستبدال» — فيُبطله كذلك:
    //    وإلّا فُتحت بطاقتُه خلال الدقيقة بالنصّ القديم وزرُّها «محفوظة»، وحفظٌ بعدها
    //    يُعيد القديمَ فوق الجديد.
    resetServer({ policy: 'السياسة القديمة' });
    const pol1 = await repo.storePolicies('u-test');
    const sp = await repo.savePolicies('u-test', 'السياسة الجديدة', '');
    const pol2 = await repo.storePolicies('u-test');
    check('وحفظُ سياسة الاستبدال يُبطل الذاكرةَ نفسَها: تُقرأ الجديدةُ لا القديمة',
        pol1.refundPolicy === 'السياسة القديمة' && sp.ok && pol2.refundPolicy === 'السياسة الجديدة',
        `قبل: ${pol1.refundPolicy} · بعد الحفظ: ${pol2.refundPolicy} (المتوقَّع: السياسة الجديدة)`);

    // ⑨أ ما يُكتب أثناء الحفظ يبقى: الحقلُ لا يُقفل، والحفظُ نداءان (قراءةٌ ثمّ كتابة)
    resetServer({ p: 2, d: 6, max: 72 });
    let openA; server.gate = new Promise((r) => { openA = r; });
    const PA = mount('pickup', 'ar', []);
    await PA.load(); PA.type('24');
    const savingA = PA.save(); await tick();
    PA.type('25');
    openA(); await savingA;
    const vA = PA.view();
    check('وما كتبه التاجرُ أثناء الحفظ يبقى، وزرُّ الحفظ نشطٌ له',
        JSON.stringify(server.calls) === '[[24,6]]' && server.p === 24 && vA.input === '25' && vA.button === '💾 حفظ المهلة',
        `أُرسل: ${JSON.stringify(server.calls)} · الحقل: «${vA.input}» (المتوقَّع 25) · الزرّ: «${vA.button}»`);

    // ⑨ب الإبطالُ **بعد** عودة الكتابة لا قبلها: صفحةُ المتجر تقرأ والكتابةُ في الطريق
    resetServer({ p: 2, d: 6, max: 72 });
    let openB; server.gate = new Promise((r) => { openB = r; });
    const PB = mount('pickup', 'ar', []);
    await PB.load(); PB.type('24');
    const savingB = PB.save(); await tick();
    const during = await repo.storePolicies('u-test');
    openB(); await savingB;
    const afterB = await repo.storePolicies('u-test');
    check('والإبطالُ بعد عودة الكتابة: قراءةٌ أثناءها لا تبقى بعدها',
        during.holdPickupCustom === 2 && afterB.holdPickupCustom === 24,
        `أثناء: ${during.holdPickupCustom} · بعد: ${afterB.holdPickupCustom} (المتوقَّع 24)`);

    // ⑨ج ردٌّ ضائعٌ بعد كتابةٍ وقعت — في الكاتبين — لا يُبقي الذاكرةَ على ما قبلها
    resetServer({ p: 2, d: 6, max: 72, lostResponse: true });
    const alC = [];
    const PC = mount('pickup', 'ar', alC);
    await PC.load(); PC.type('24'); await PC.save();
    const polC = await repo.storePolicies('u-test');
    const spC = await repo.savePolicies('u-test', 'نصٌّ وصل', '');
    const polC2 = await repo.storePolicies('u-test');
    check('وردٌّ ضائعٌ بعد كتابةٍ وقعت: يُقال «تعذّر» وتُقرأ الحقيقةُ بعده — في المهلة والسياسة',
        alC[0] === 'تعذّر الحفظ — حاول مرة أخرى.' && polC.holdPickupCustom === 24 && !spC.ok && polC2.refundPolicy === 'نصٌّ وصل',
        `التنبيه: ${alC[0]} · المهلة بعده: ${polC.holdPickupCustom} (24) · السياسة بعده: ${polC2.refundPolicy}`);

    // ⑨د تفريغُ الاستلام («اتبع تاكي») ثمّ حفظُ التوصيل: يبقى الاستلامُ فارغاً لا رقماً
    resetServer({ p: 2, d: 6, max: 72 });
    const PD = mount('pickup', 'ar', []), DD = mount('delivery', 'ar', []);
    await PD.load(); await DD.load();
    PD.type(''); await PD.save();
    DD.type('3'); await DD.save();
    check('وتفريغُ نصفٍ ثمّ حفظُ الآخر لا يُعيد الأوّلَ رقماً (ولا افتراضَ المنصّة)',
        JSON.stringify(server.calls) === '[[null,6],[null,3]]' && server.p === null && server.d === 3,
        `أُرسل: ${JSON.stringify(server.calls)} · على الخادم: ${server.p}/${server.d} (المتوقَّع null/3)`);

    // ⑨هـ قراءةٌ طازجةٌ فشلت لا تُخزَّن: بطاقةٌ تُفتح بعد عودة الخادم تعرض المحفوظ
    resetServer({ p: 2, d: 6, max: 72 });
    const DE = mount('delivery', 'ar', []);
    await DE.load();
    server.failReads = true; DE.type('3'); await DE.save();
    server.failReads = false;
    const PE = mount('pickup', 'ar', []);
    await PE.load();
    const vE = PE.view();
    check('وقراءةٌ فاشلةٌ لا تُخزَّن: البطاقةُ بعدها تعرض المحفوظ لا «تعذّر الجلب»',
        vE.input === '2' && !vE.lines.some((l) => l.startsWith('تعذّر جلب')),
        `الحقل: «${vE.input}» · ${vE.lines.find((l) => l.startsWith('تعذّر')) || ''}`);

    // ⑨و النصفُ المخفيُّ خارج المدى (ضيّقه المديرُ بعد حفظه): التنبيهُ يسمّيه وبطاقتَه
    const f = await interact({ only: 'pickup', language: 'ar', typed: '1.5', srv: { p: null, d: 6 } });
    check('وبطاقةُ الاستلام تسمّي مهلةَ التوصيل وبطاقتَها حين تكون هي خارج المدى',
        JSON.stringify(f.calls) === '[[1.5,6]]'
            && f.alerts[0] === 'مهلة التوصيل المحفوظة لمتجرك يجب أن تكون بين ساعة واحدة وساعتين — عدّلها أوّلاً من بطاقة «🚚 خدمة التوصيل» ثمّ احفظ هنا.',
        `أُرسل: ${JSON.stringify(f.calls)} · التنبيه: «${f.alerts[0]}»`);
    // ⑨ز v17.38 — والتوصيلُ موقوفٌ على المنصّة: بطاقتُه لا تُرسم، فلا يُحال التاجرُ إليها ولا يُقفل
    //    حفظُ الاستلام بها. وتُرسل المهلةُ المعمولُ بها (ما تقرؤه `taki_booking_hold_hours` مقصوصاً).
    const off1 = await interact({ only: 'pickup', language: 'ar', typed: '1.5', srv: { p: null, d: 6 }, deliveryEnabled: false });
    check('⑨ز موقوفٌ ومهلةُ توصيلٍ محفوظةٌ فوق السقف ⇒ يُحفظ الاستلام، والتوصيلُ بالسقف المعمول به',
        JSON.stringify(off1.calls) === '[[1.5,2]]' && (off1.alerts[0] || '').startsWith('✅') && !/توصيل/.test(off1.alerts.join('') + off1.lines.join('')),
        `أُرسل: ${JSON.stringify(off1.calls)} · التنبيه: «${off1.alerts[0]}»`);
    const off2 = await interact({ only: 'pickup', language: 'en', typed: '1.5', srv: { p: null, d: 0.25 }, deliveryEnabled: false });
    check('⑨ز وتحت الأرضيّة ⇒ بالأرضيّة', JSON.stringify(off2.calls) === '[[1.5,1]]' && (off2.alerts[0] || '').startsWith('✅') && !/deliver/i.test(off2.alerts.join('') + off2.lines.join('')),
        `أُرسل: ${JSON.stringify(off2.calls)} · التنبيه: «${off2.alerts[0]}»`);
    const off3 = await interact({ only: 'pickup', language: 'ar', typed: '1.5', srv: { p: null, d: 1.75 }, deliveryEnabled: false });
    const off4 = await interact({ only: 'pickup', language: 'ar', typed: '1.5', srv: { p: null, d: null }, deliveryEnabled: false });
    check('⑨ز وما كان داخل المدى — أو فارغاً «اتبع افتراضي تاكي» — يُعاد كما هو',
        JSON.stringify(off3.calls) === '[[1.5,1.75]]' && JSON.stringify(off4.calls) === '[[1.5,null]]',
        `أُرسل: ${JSON.stringify(off3.calls)} · ${JSON.stringify(off4.calls)}`);
    const g = await interact({ only: 'delivery', language: 'en', typed: '1.5', srv: { p: 5, d: null } });
    check('وبطاقةُ التوصيل تسمّي مهلةَ الاستلام وبطاقتَها (بالإنجليزيّة)',
        g.alerts[0] === 'Your saved pickup window must be between one hour and two hours — change it first in the “Your refund, exchange and store terms” card, then save here.',
        `التنبيه: «${g.alerts[0]}»`);
    const h = await interact({ only: 'delivery', language: 'ar', typed: '5', srv: { p: null, d: null } });
    check('وخطأُ الحقل المعروض نفسِه يبقى رسالتَه', h.alerts[0] === 'المهلة يجب أن تكون بين ساعة واحدة وساعتين.',
        `التنبيه: «${h.alerts[0]}»`);
    // واسما البطاقتين في التنبيه هما عنواناهما كما يُصيَّران — إعادةُ تسميةِ إحداهما تُسقط هذا.
    const deliverySrc = fs.readFileSync(path.join(root, 'src/components/seller/DeliveryStatus.tsx'), 'utf8');   // رأسُ البطاقة خرج إليه في v17.38
    const policiesSrc = fs.readFileSync(path.join(root, 'src/components/seller/StorePoliciesCard.tsx'), 'utf8');
    check('واسما البطاقتين في التنبيه يطابقان عنوانيهما',
        deliverySrc.includes("🚚 {t('خدمة التوصيل', 'Delivery service')}")
            && policiesSrc.includes("'سياسة الاسترداد والاستبدال وشروط متجرك' : 'Your refund, exchange and store terms'"));

    // ⑩ v17.26 — أرباعُ الساعة كبطاقة المدير (السببُ عند `HOLD_HOUR_STEP` في bookingHold.ts)
    const STEP_AR = `المهلة تُضبط ${hold.holdStepReason(true)}`;
    const STEP_EN = `The window is set ${hold.holdStepReason(false)}`;
    const q1 = await interact({ only: 'pickup', language: 'ar', typed: '1.30' });
    check('⑩ «1.30» في الاستلام ⇒ رسالةُ الأرباع ولا يُرسَل شيء (كانت تُحفظ ١٫٣ ساعة)',
        q1.calls.length === 0 && q1.alerts[0] === STEP_AR, `أُرسل: ${JSON.stringify(q1.calls)} · التنبيه: «${q1.alerts[0]}»`);
    const q2 = await interact({ only: 'delivery', language: 'en', typed: '2.45', srv: { max: 72 } });
    check('⑩ و«2.45» في التوصيل بالإنجليزيّة ⇒ رسالتُها بالإنجليزيّة ولا يُرسَل شيء',
        q2.calls.length === 0 && q2.alerts[0] === STEP_EN, `أُرسل: ${JSON.stringify(q2.calls)} · التنبيه: «${q2.alerts[0]}»`);
    const q3 = await interact({ only: 'pickup', language: 'ar', typed: '١٫٢٥' });
    check('⑩ و«١٫٢٥» ربعٌ ⇒ يُرسَل ١٫٢٥', JSON.stringify(q3.calls) === '[[1.25,null]]' && (q3.alerts[0] || '').startsWith('✅'),
        `أُرسل: ${JSON.stringify(q3.calls)} · التنبيه: «${q3.alerts[0]}»`);
    const q4 = await interact({ only: 'pickup', language: 'ar', typed: '1.2500000001' });
    check('⑩ و«1.2500000001» تقارب الربعَ ولا تساويه ⇒ رفض (القسمةُ تامّة)',
        q4.calls.length === 0 && q4.alerts[0] === STEP_AR, `أُرسل: ${JSON.stringify(q4.calls)} · التنبيه: «${q4.alerts[0]}»`);
    // ما لم يُمسّ يمرّ كما حُفظ: البطاقةُ بالحقلين (بلا `only`) — استلامٌ محفوظٌ ١٫٣ وحفظُ التوصيل وحده
    resetServer({ p: 1.3, d: null, max: 72 });
    const alQ = [];
    const BQ = mount(undefined, 'ar', alQ);
    await BQ.load();
    const shownQ = BQ.view().inputs;
    BQ.typeNth(1, '2'); await BQ.save();
    check('⑩ ومحفوظٌ قديمٌ خارج الأرباع لم يُمسّ لا يقفل حفظَ الحقل الآخر — يُرسَل كما هو',
        JSON.stringify(shownQ) === '["1.3",""]' && JSON.stringify(server.calls) === '[[1.3,2]]' && (alQ[0] || '').startsWith('✅'),
        `المعروض: ${JSON.stringify(shownQ)} · أُرسل: ${JSON.stringify(server.calls)} · التنبيه: «${alQ[0]}»`);
    const q6 = await interact({ only: 'delivery', language: 'ar', typed: '1.5', srv: { p: 1.3, max: 72 } });
    check('⑩ والنصفُ المخفيُّ الشاذّ يُرسَل كما على الخادم (بطاقةُ التوصيل والاستلامُ ١٫٣)',
        JSON.stringify(q6.calls) === '[[1.3,1.5]]' && (q6.alerts[0] || '').startsWith('✅'),
        `أُرسل: ${JSON.stringify(q6.calls)} · التنبيه: «${q6.alerts[0]}»`);
    const q7 = await interact({ only: 'pickup', language: 'ar', typed: '١٫٣', srv: { p: 1.3, max: 72 } });
    check('⑩ وما كُتب يُفحص ولو طابق المحفوظَ الشاذَّ معنىً («١٫٣» فوق «1.3» ⇒ رفض)',
        q7.calls.length === 0 && q7.alerts[0] === STEP_AR, `أُرسل: ${JSON.stringify(q7.calls)} · التنبيه: «${q7.alerts[0]}»`);
    // 🪤 ما **عرضته البطاقة** لا النصُّ المتوقَّع: فحصُ الثابتين مرّ والبطاقةُ تعرض العربيّة للإنجليزيّ (كسرةٌ أمسكته).
    const shownStep = [q1.alerts[0] || '', q2.alerts[0] || ''];
    check('⑩ ولا رقمَ مدّةٍ في الرسالة المعروضة، والإنجليزيّةُ بلا حرفٍ عربيّ',
        shownStep.every(Boolean) && !shownStep.some((t) => /[0-9٠-٩]/.test(t)) && !/[\u0600-\u06FF]/.test(shownStep[1]),
        shownStep.join(' · '));
})().catch((err) => check('التفاعلُ اكتمل بلا استثناء', false, String(err && err.stack || err)))
    .finally(() => {
        finished = true;
        if (fail) { console.log(`\n❌ ${pass} ناجح · ${fail} فاشل\n`); process.exit(1); }
        console.log(`\n✅ ${pass}/${pass} — البطاقةُ تقول جملةَ ناصر، وتقول للتوصيل ما يصدق عليه، وتحفظ ما كُتب\n`);
    });
