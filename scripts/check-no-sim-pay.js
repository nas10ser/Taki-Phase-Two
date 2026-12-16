#!/usr/bin/env node
/**
 * check-no-sim-pay.js — **لا مسارَ دفعٍ محاكىً في حزمةٍ منشورة** (v17.17)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 أمرُ ناصر قبل الرفع للمتجر: «ألغِ وضعَ المحاكاة للدفع».
 *    المزوّدُ `sim` كان يختم الطلبَ «مدفوعاً» بلا أن يمرّ ريال. وقد أُغلق على
 *    الأبواب في v15.45، **لكنّ ثلاثةَ أسطحٍ بقيت**: خيارٌ معروضٌ للتاجر في
 *    التطبيق · ومهايئٌ كاملٌ في دالّة الحافة · وقيمةٌ مقبولةٌ في قيد القاعدة.
 *    وv17.17 أزالت الثلاثة.
 *
 * ما يُحرَس (بنيوياً، بعد تجريد التعليقات):
 *  ① لا مزوّدَ `sim` في بطاقة بوّابة التاجر — ولا يُعرض للاختيار.
 *  ② ولا مهايئَ `sim` في دالّة الحافة ولا في سجلّ المزوّدين.
 *  ③ ولا فرعَ `provider === 'sim'` في مسار التأكيد.
 *  ④ وهجرةُ الإلغاء موجودةٌ وتُضيّق القيد.
 *
 * 🪤 وتُجرَّد التعليقاتُ أوّلاً: هذا الملفُّ وملفّاتُ v17.17 تذكر `sim` كثيراً
 *    **لتقول إنها أُزيلت** — وحارسٌ يقرأ تعليقَه يُفشل الإصلاحَ الصحيح.
 * 🪤 ولا يُمنع ذكرُها في `supabase/schema/` ولا في الهجرات القديمة: تلك
 *    **لقطاتٌ تاريخيّة** وسجلُّ ما جرى، ومسحُها يُخفي كيف أُغلق الباب.
 */
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, '..', ...p);
const strip = (s) => (s || '')
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/^[ \t]*\*[^\n]*$/gm, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
const read = (f) => (fs.existsSync(R(f)) ? strip(fs.readFileSync(R(f), 'utf8')) : null);

const ok = [], bad = [];
const check = (l, pass, hint) => (pass ? ok : bad).push(pass ? l : `${l}${hint ? ' — ' + hint : ''}`);

// ① بطاقةُ التاجر
const card = read('src/components/seller/GatewayCard.tsx');
check('بطاقةُ البوّابة موجودة', card !== null);
if (card) {
    check('① لا مزوّدَ محاكاةٍ معروضٌ للتاجر',
        !/\{\s*id:\s*'sim'/.test(card),
        'خيارٌ يختم الطلبَ «مدفوعاً» بلا مال — لا يُعرض في تطبيقٍ منشور');
    check('①ب ولا بقايا `noKeys` الميّتة',
        !/noKeys/.test(card),
        'حقلٌ كان للمحاكاة وحدها — بقاؤه يُغري بإعادتها');
}

// ② + ③ دالّةُ الحافة
const idx = read('supabase/functions/merchant-pay/index.ts');
const adp = read('supabase/functions/merchant-pay/adapters.ts');
check('دالّةُ الدفع موجودة', idx !== null && adp !== null);
if (adp) {
    check('② لا مهايئَ محاكاة',
        !/const\s+sim\s*:\s*ProviderAdapter/.test(adp),
        'المهايئُ هو القدرةُ نفسُها — إغلاقُ الباب لا يكفي مع بقائه');
    const reg = /export const ADAPTERS[^\n]*/.exec(adp);
    check('②ب ولا تسجيلَ له في سجلّ المزوّدين',
        !!reg && !/\bsim\b/.test(reg[0]),
        reg ? `السجلُّ: ${reg[0].slice(0, 90)}` : 'لم أجد السجلّ — يُراجَع الحارس');
    check('②ج ولا توقيعَ محاكاةٍ بمفتاح الخدمة',
        !/simpay\|/.test(adp) && !/const simKey/.test(adp),
        'بقاءُ التوقيع يعني بقاءَ طريقٍ لختم طلبٍ بلا مال');
}
if (idx) {
    check('③ ولا فرعَ محاكاةٍ في مسار التأكيد',
        !/provider\s*===\s*'sim'/.test(idx) && !/simref/.test(idx),
        '`?simref=` كان يُقبل كتأكيدِ مزوّد');
}

// ④ الهجرة
const mig = fs.existsSync(R('supabase/migrations/v17_17_drop_sim_provider.sql'))
    ? fs.readFileSync(R('supabase/migrations/v17_17_drop_sim_provider.sql'), 'utf8') : null;
check('④ هجرةُ الإلغاء موجودة', mig !== null,
    'الكودُ وحده لا يمنع كتابةً مباشرةً على الجدول');
if (mig) {
    check('④ب وتُضيّق القيدَ فلا يقبل المحاكاة',
        /ADD CONSTRAINT merchant_gateways_provider_check[\s\S]{0,200}?CHECK/.test(mig)
        && !/ARRAY\[[^\]]*'sim'/.test(mig),
        'قيدٌ يقبل القيمةَ يُبقي البابَ مفتوحاً لكتابةٍ مباشرة');
    check('④ج ولا تمسّ سجلَّ الحجوزات',
        !/DELETE FROM public\.bookings|UPDATE public\.bookings/.test(mig),
        '١١ حجزاً قديماً تحمل المزوّد — سجلٌّ تاريخيٌّ لا يُمحى');
}

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) {
    console.error(`\n✗ وضعُ المحاكاة: ${bad.length} إخفاقاً — البناء متوقّف.`);
    process.exit(1);
}
console.log(`\n✅ لا مسارَ دفعٍ محاكىً: ${ok.length} فحوص · صفرُ إخفاق`);
