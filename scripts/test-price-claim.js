#!/usr/bin/env node
/**
 * test-price-claim.js — نسختا كاشفِ الادّعاء السعريّ لا تنحرفان (v16.79)
 * ═══════════════════════════════════════════════════════════════════════════
 * الكاشفُ موجودٌ مرّتين بالضرورة: `public.taki_has_price_claim` في القاعدة
 * (وهي الحمايةُ الحقيقيّة، تمنع الكتابةَ من أيّ طريق) و`src/utils/priceClaim.ts`
 * في الواجهة (تجربةُ مستخدمٍ تُخبر التاجرَ قبل الحفظ).
 *
 * ونسختان تنحرفان بصمت: ترفض إحداهما ما تقبله الأخرى، فيرى التاجرُ حقلاً
 * أخضرَ ثمّ يُرفض حفظُه برسالةٍ لا يفهم سببها. فهذا الفحصُ يُشغّل نسخةَ
 * الواجهة على الحالات الحدّيّة ويقارنها بالجواب المقصود — وهو نفسُ ما تجيبه
 * القاعدة (قِيس على جدة: الأربعةَ عشرَ حالةً طابقت).
 *
 * 🪤 وهو لا يُقاس بـ`grep`: الكاشفُ تعبيرٌ نمطيٌّ، والنمطُ لا يُفحص بالنظر.
 *    يُترجَم الملفُّ ثمّ **يُنفَّذ**.
 */
const { execFileSync } = require('child_process');
const fs   = require('fs');
const path = require('path');

const ROOT  = path.resolve(__dirname, '..');
// 🪤 مخرَجُ الترجمة داخل المشروع: الوحدةُ لا تستورد شيئاً هنا، لكنّ حلَّ
//    الوحدات يصعد من موضع الملفّ — ومجلّدٌ في /tmp لا يرى node_modules.
const OUT   = path.join(ROOT, 'node_modules', '.cache-price-claim');
const SRC   = path.join(ROOT, 'src', 'utils', 'priceClaim.ts');

/** [النصّ, هل هو ادّعاءٌ سعريّ؟] — الحالاتُ الحدّيّة لا الواضحةُ وحدها. */
const CASES = [
    // 🔴 v16.99 — المشتقّات: قِيس أن هذه الثلاثَ كانت **تمرّ** في النسختين معاً
    //    بينما «تخفيض» تُمنع — واسمُ المفعول هو ما يكتبه التاجرُ فعلاً.
    ['المنتجات المخفضة', true],
    ['المنتجات المخفَّضة', true],
    ['discounted items', true],
    ['discounts today', true],
    // وضبطٌ موجب: صياغتُنا البديلة واستثناءُ «توفير الطاقة» يبقيان مارَّين.
    ['المنتجات المعروضة بسعرٍ نهائيّ', false],
    ['توفير الطاقة', false],
    ['تخفيض ٥٠ في المية',      true],
    ['تَخْفِيض كبير',           true],   // التشكيل يُجرَّد
    ['خصم خاص',                 true],
    ['خصومات الموسم',           true],
    ['وفر ٢٠ ريال',             true],
    ['بدلاً من ٩٩',             true],
    ['السعر 50% اليوم',         true],
    ['السعر ٥٠٪ اليوم',         true],   // النسبةُ بالعلامة العربيّة
    ['SALE 50% OFF',            true],
    ['Big discount today',      true],
    ['المنتج متوفر الآن',       false],  // «متوفر» تحوي «وفر»
    ['متوفّر بكل المقاسات',     false],
    ['ثلاجة توفير الطاقة',      false],  // وصفُ منتجٍ لا ادّعاءُ سعر
    ['عرض مخصص لك',             false],  // «مخصص» لا تحوي «خصم»
    ['ملخص الطلب',              false],
    ['عرض خاص لعملاء تاكي',     false],
    ['Special offer for you',   false],  // «offer» لا «off»
    ['final sale items',        false],  // مصطلحُ تجزئةٍ لا ادّعاءُ خصم
    ['No refunds on final-sale items', false],
    ['Summer sale now',         true],   // «sale» وحدها ما زالت تُمسك
    ['باقة تشمل قهوتين',        false],
    ['',                        false],
];

function build() {
    fs.rmSync(OUT, { recursive: true, force: true });
    execFileSync('npx', ['tsc', SRC,
        '--outDir', OUT, '--module', 'commonjs', '--target', 'es2022',
        '--lib', 'es2022', '--skipLibCheck'], { cwd: ROOT, stdio: 'pipe' });
    return path.join(OUT, 'priceClaim.js');
}

let built;
try {
    built = build();
} catch (e) {
    console.error('❌ تعذّرت ترجمةُ priceClaim.ts:\n' + (e.stdout || e.message || '').toString().slice(0, 900));
    process.exit(1);
}

const { hasPriceClaim } = require(built);

let bad = 0;
for (const [text, want] of CASES) {
    const got = hasPriceClaim(text);
    if (got !== want) {
        console.error(`❌ «${text}» ⇒ ${got} والمتوقَّع ${want}`);
        bad++;
    }
}

fs.rmSync(OUT, { recursive: true, force: true });

if (bad) {
    console.error(`\n❌ كاشفُ الادّعاء السعريّ: ${bad} من ${CASES.length} حالةً خاطئة.`);
    process.exit(1);
}
console.log(`✅ كاشفُ الادّعاء السعريّ: ${CASES.length} حالةً حدّيّة — كلُّها مطابقة.`);
