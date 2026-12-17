#!/usr/bin/env node
/**
 * check-online-pay-gate.js — **الدفعُ الإلكترونيّ: حفظٌ صادقٌ ومحفظةٌ تعمل** (v17.21)
 * ═══════════════════════════════════════════════════════════════════════════
 * بلاغا ناصر (١٧ ديسمبر ٢٠٢٦):
 *  ① «عند تحديد الدفع الإلكترونيّ أو الاثنين معاً **بدون أكواد ميسر** يقبل
 *     ويحفظ — والمفروض ما يحفظ إلّا بإضافة الأكواد».
 *  ② «أريد آبل وسامسونج باي في حال إضافة أكواد ميسر، وليس البطاقات فقط».
 *
 * العقودُ المحروسة:
 *  ① شرطُ الحفظ في **القاعدة** (هي الحاكمة) — مفتاحٌ سرّيٌّ حيٌّ وعامٌّ محفوظ.
 *  ② والواجهةُ تمنع ما تمنعه القاعدة، فلا يُنقر زرٌّ ليُرفض بعدها.
 *  ③ وصفحةُ الدفع تُفتح في **متصفّح النظام** لا في عارض التطبيق — وإلّا لم
 *    يظهر آبل باي إطلاقاً (أبل توثّقه في Safari وSFSafariViewController).
 *  ④ والعودةُ تُقاس من القاعدة (`paid_at`) لا من رابط العودة.
 *  ⑤ ولا نَعِد بتشغيل آبل/سامسونج باي من عندنا — نقول أين تُفعَّل فعلاً.
 */
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, '..', ...p);
const strip = (s) => (s || '')
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/^[ \t]*\*[^\n]*$/gm, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/^\s*--[^\n]*$/gm, '');
const read = (f) => (fs.existsSync(R(f)) ? strip(fs.readFileSync(R(f), 'utf8')) : null);

const ok = [], bad = [];
const check = (l, pass, hint) => (pass ? ok : bad).push(pass ? l : `${l}${hint ? ' — ' + hint : ''}`);

// ① القاعدة
const mig = read('supabase/migrations/v17_21_online_mode_needs_keys.sql');
check('هجرةُ الحارس موجودة', mig !== null);
if (mig) {
    // 🪤 يُقاس **جسمُ الدالّة** وحدَه: `publishable_key` يرد أيضاً في تصحيح
    //    الصفوف وفي كتلة التحقّق، فنمطٌ على الملفّ كلِّه لا يستطيع السقوط
    //    (جُرّب فمرّ — ثمّ ثُبّت).
    const iFn = mig.indexOf('CREATE OR REPLACE FUNCTION public.merchant_set_payment_modes');
    const fn = iFn < 0 ? '' : mig.slice(iFn, mig.indexOf('$function$;', iFn));
    check('① القاعدةُ ترفض «إلكترونيّ» بلا مفتاحٍ سرّيٍّ حيّ',
        /_gateway_secret_live\(v_uid\)/.test(mig) && /ONLINE_NEEDS_KEYS/.test(mig),
        'الواجهةُ وحدها ليست حارساً — تُنادى الدالّةُ مباشرةً');
    check('①ب ويُشترط المفتاحُ العامُّ أيضاً',
        /publishable_key/.test(fn),
        'ميسر تحتاج الاثنين — وسرٌّ بلا عامٍّ لا يُنشئ فاتورة');
    check('①ج و«عند الاستلام» يبقى بلا شرط',
        /p_mode IN \('online','both'\)/.test(mig),
        'شرطٌ على الجميع يحبس التاجرَ خارج الإعداد كلِّه');
    check('①د والصفوفُ القائمةُ صُحّحت فلا تكذب الشاشة',
        /SET payment_modes = 'cod'/.test(mig),
        'إعدادٌ محفوظٌ لا يعمل يبقى كذباً على التاجر');
}

// ② الواجهة
const card = read('src/components/seller/GatewayCard.tsx');
check('بطاقةُ البوّابة موجودة', card !== null);
if (card) {
    check('② الواجهةُ تمنع ما تمنعه القاعدة',
        /const keysMissing = m\.id !== 'cod'/.test(card) && /gw\.has_secret && String\(gw\.publishable_key \|\| ''\)\.trim\(\)/.test(card),
        'زرٌّ يُنقر ثمّ يُرفض تجربةٌ رديئة — ونفسُ الشرط في الموضعين');
    check('②ب والزرُّ معطَّلٌ فعلاً لا ملوَّنٌ فقط',
        /<button key=\{m\.id\} type="button" disabled=\{keysMissing\}/.test(card),
        'تلوينٌ بلا تعطيلٍ يبقى قابلاً للنقر');
    check('②ج ورسالةُ الرمز مترجَمة',
        /ONLINE_NEEDS_KEYS: \{/.test(card),
        'رمزٌ خامٌّ في وجه التاجر');
    // 🪤 الشقّان معاً: نمطٌ بـ«أو» يمرّ بعد حذف أحدهما.
    check('⑤ ولا نَعِد بتشغيل آبل باي من عندنا',
        /الإعدادات ← طرق الدفع/.test(card) && /Settings → Payment methods/.test(card),
        'وعدٌ بما لا نملكه — تُفعَّل من لوحة ميسر');
}

// ③④ فتحُ صفحة الدفع
const op = read('src/utils/openPayment.ts');
check('أداةُ فتح الدفع موجودة', op !== null);
if (op) {
    // 🪤 اسمُ الدالّة يرد في سطر الاستيراد أيضاً — فيُشترط **النداء**.
    check('③ تُفتح في متصفّح النظام على الأجهزة',
        /await openExternal\(url\)/.test(op),
        'WKWebView لا يُظهر آبل باي — أبل توثّقه في Safari وSFSafariViewController');
    check('③ب والويبُ يبقى كما كان',
        /window\.location\.href = url/.test(op),
        'كسرُ الويب ثمنٌ لا داعيَ له');
    check('④ والدفعُ يُثبَت من القاعدة لا من رابط العودة',
        /paidAt/.test(op),
        'رابطُ العودة يُزوَّر ويُقطع — والخادمُ هو الشاهد');
    check('④ب والورقةُ تُغلق عند ثبوت الدفع',
        /closeExternal\(\)/.test(op),
        'ورقةٌ تبقى مفتوحةً بعد الدفع تُربك المشتري');
    // 🪤 ويُستعمل فعلاً: إعلانٌ بلا استعمالٍ سقفٌ على الورق.
    // 🔴 و«غادرنا الصفحة» حالةٌ ثالثة: على الويب ننتقل بالعنوان، فلو تابع
    //    المنادي بـ`history.push` زاحم انتقالاً جارياً. (عيبٌ أُدخل في
    //    v17.21 وأمسكه تدقيقُ v17.22 — ولا يعود.)
    // 🪤 ويُقاس **مسارُ الويب نفسُه**: الكلمةُ ترد مراتٍ، فنمطٌ عليها وحدها
    //    لا يستطيع السقوط (جُرّب فمرّ — ثمّ ثُبّت).
    check('⑤ب و«غادرنا» حالةٌ مستقلّةٌ لا false',
        /export type PayOutcome = 'paid' \| 'closed' \| 'navigated'/.test(op)
        && (op.match(/window\.location\.href = url; return 'navigated';/g) || []).length === 2,
        'قيمةٌ منطقيّةٌ تخلط «لم يُدفع» بـ«غادرنا» فيُزاحَم الانتقال');
    check('④ج وللاستطلاع سقفٌ لا يدور للأبد',
        /const MAX_MS/.test(op) && /Date\.now\(\) \+ MAX_MS/.test(op)
        && /Date\.now\(\) < until/.test(op),
        'استطلاعٌ بلا سقفٍ يأكل البطاريةَ والشبكة');
}

{
    const dd = read('src/pages/DealDetails.tsx') || '';
    const i = dd.indexOf("openPaymentUrl(String(payload.url)");
    const seg = i < 0 ? '' : dd.slice(i, i + 420);
    check('⑤ج والمنادي يقف عند «غادرنا» قبل أيّ تنقّل',
        /if \(r === 'navigated'\) return;/.test(seg)
        && seg.indexOf("'navigated'") < seg.indexOf('history.push'),
        'دفعةُ تاريخٍ بعد انتقالٍ جارٍ تُجهضه أو تُومض بصفحةٍ أخرى');
    check('⑤د ولا يسقط التنفيذُ إلى حلقة إعادة المحاولة',
        /history\.push\([^\n]*\); return;/.test(seg),
        'سقوطٌ إلى ما بعده يُعيد نداءَ الدفع خمسَ مرّات');
}

for (const f of ['src/pages/DealDetails.tsx', 'src/pages/Bookings.tsx']) {
    const t = read(f);
    const name = f.split('/').pop();
    check(`③ج ${name} لا تنتقل بالعارض إلى صفحة الدفع`,
        t !== null && /openPaymentUrl\(String\(payload\.url\)/.test(t)
        && !/window\.location\.href = payload\.url/.test(t),
        'انتقالٌ مباشرٌ يُعيد العيبَ نفسَه');
}

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) {
    console.error(`\n✗ الدفعُ الإلكترونيّ: ${bad.length} إخفاقاً — البناء متوقّف.`);
    process.exit(1);
}
console.log(`\n✅ الدفعُ الإلكترونيّ: ${ok.length} فحوص · صفرُ إخفاق`);
