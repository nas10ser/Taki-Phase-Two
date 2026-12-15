#!/usr/bin/env node
/**
 * check-stuck-controls.js — **لا زرَّ يُعطَّل خلف انتظارٍ بلا سقف** (v17.09)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **عائلةُ عطبٍ كلّفتنا رفضَ أبل، ثمّ وُجدت في ثلاثة مواضعَ أخرى.**
 *    `try/catch` يمسك **الخطأ** لا **التعلّق**. واتّصالٌ يُفتح ولا يردّ
 *    (شبكةُ جوّالٍ ضعيفة · بوّابةٌ تبتلع) لا يُحلّ الوعدَ ولا يرفضه — فكلُّ
 *    زرٍّ عُطِّل قبله يبقى معطّلاً **إلى الأبد**، وكلُّ شاشةٍ تنتظره تبقى
 *    على «جارٍ…» بلا خطأٍ ولا مخرج. وهو نصُّ رفضِ أبل حرفياً:
 *    «the activity indicator spun indefinitely».
 *
 * المواضعُ المحروسة (قِيس كلٌّ منها على الكود الحيّ):
 *  ① `DealDetails` — زرُّ «تأكيد الحجز»: الانتظارُ مُسابَقٌ بمهلة.
 *  ② `Register`    — زرُّ التسجيل: مهلةٌ صريحةٌ تُحرّر الزرَّ وتُجدّد الرمز.
 *  ③ `Register`    — الفحوصُ المسبقة (بريد/جوّال) مُسابَقةٌ أيضاً، فهي تسبق
 *                    التسجيلَ نفسَه وتعلُّقُها يحبس الزرَّ قبل أن يبدأ.
 *  ④ ولا يُقال «فشل» عند مهلةِ حجز: الطلبُ قد يكون تمّ، و«أعد المحاولة»
 *    تُنتج حجزاً ثانياً (قاعدةُ v14.97: نتيجةٌ مجهولة لا تُسمّى فشلاً).
 *
 * 🪤 وتُجرَّد التعليقاتُ قبل كلّ فحص: تعليقاتُ هذه المواضع تشرح العيبَ
 *    بألفاظه، وحارسٌ يقرأ تعليقَه يمرّ على كودٍ معطوب.
 */
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, '..', ...p);
const strip = (s) => (s || '')
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/^[ \t]*\*[^\n]*$/gm, '');
const read = (f) => (fs.existsSync(R(f)) ? strip(fs.readFileSync(R(f), 'utf8')) : null);

const ok = [], bad = [];
const check = (l, pass, hint) => (pass ? ok : bad).push(pass ? l : `${l}${hint ? ' — ' + hint : ''}`);

// ① + ④ زرُّ تأكيد الحجز
const dd = read('src/pages/DealDetails.tsx');
check('DealDetails: الملفُّ موجود', dd !== null);
if (dd) {
    check('① انتظارُ الحجز مُسابَقٌ بمهلة',
        /settledOrTimeout\(\s*newBooking\.settled\s*,\s*\d+\s*\)/.test(dd),
        '`await newBooking.settled` عارياً يترك زرَّ الحجز معطّلاً إلى الأبد');
    // وفرعُ «لا جواب» يُحرّر الزرَّ ويُنهي المسار
    const m = /if\s*\(!res\)\s*\{([\s\S]{0,300}?)\n {8}\}/.exec(dd);
    check('① وفرعُ «لا جواب» يُحرّر الزرّ',
        !!m && /setBookingSubmitting\(false\)/.test(m[1]) && /return/.test(m[1]),
        'مهلةٌ لا تُحرّر الزرَّ لا تُخرج المشتري من الشاشة');
    check('④ ولا تُسمّى النتيجةُ المجهولة «فشلاً»',
        !!m && /unknownResultText\(/.test(m[1]) && !/setBookingError\(\s*isRTL\s*\?\s*'تعذّر/.test(m[1]),
        'الحجزُ قد يكون تمّ — و«أعد المحاولة» حينها تُنتج حجزاً ثانياً');
}

// ② + ③ مسارُ التسجيل
const rg = read('src/pages/Register.tsx');
check('Register: الملفُّ موجود', rg !== null);
if (rg) {
    const i = rg.indexOf('signUpWithEmail');
    const head = i === -1 ? '' : rg.slice(Math.max(0, i - 900), i);
    check('② للتسجيل مهلةٌ صريحة',
        /watchSlow\(\s*\d+\s*,\s*\(\)\s*=>\s*\{[\s\S]{0,200}?setLoading\(false\)/.test(head),
        'زرُّ التسجيل يبقى على «جاري المعالجة» — وهي شاشةُ مراجعِ أبل');
    check('② ومهلتُه تُجدّد رمزَ التحقّق',
        /watchSlow\(\s*\d+\s*,\s*\(\)\s*=>\s*\{[\s\S]{0,300}?renewCaptcha\(\)/.test(head),
        'الرمزُ يُستهلك مرّةً واحدة — فالمحاولةُ التالية تفشل بسبب مهلتِنا');
    check('② ونجاحٌ متأخّرٌ لا يُرمى',
        /signupTimedOut\s*&&\s*\(!response\s*\|\|\s*response\.error\)/.test(rg),
        'إن أُنشئ الحسابُ متأخّراً فإهمالُه يُصادم المستخدمَ بـ«البريد مسجّل»');
    check('③ والفحوصُ المسبقة مُسابَقةٌ بمهلة',
        /withTimeout\(\s*authService\.checkEmailExists/.test(rg)
        && /withTimeout\(\s*authService\.checkPhoneExists/.test(rg),
        'تعلُّقُها يحبس الزرَّ قبل أن يبدأ التسجيل أصلاً');
}

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) {
    console.error(`\n✗ أزرارٌ عالقة: ${bad.length} إخفاقاً — البناء متوقّف.`);
    process.exit(1);
}
console.log(`\n✅ لا زرَّ معطّلاً خلف انتظارٍ بلا سقف: ${ok.length} فحوص · صفرُ إخفاق`);
