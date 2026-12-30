/**
 * priceClaim — كاشفُ الادّعاء السعريّ في الواجهة (v16.79)
 * ═══════════════════════════════════════════════════════════════════════════
 * نسخةُ الواجهة من `public.taki_has_price_claim` في القاعدة. وهي **تجربةُ
 * مستخدمٍ لا حماية**: الحمايةُ مشغّلٌ على `deals` و`store_profiles` يمنع
 * الكتابةَ مهما كان الطريق (الموقع · تيليجرام · واتساب · أيُّ مسارٍ قادم).
 * وفائدتُها أن يُخبَر التاجرُ قبل الحفظ بدل أن يُرفض بعده.
 *
 * 🪤 ثلاثةُ فخاخٍ قِيست على القاعدة الحيّة قبل كتابة النمط:
 *    · «متوفر» تحوي «وفر» ⇒ حدُّ الكلمة إلزاميّ، وإلّا رُفضت أشيعُ كلمةٍ في
 *      وصف المنتجات. (هنا `START` و`(?![\p{L}])` لأن جافاسكربت بلا `\m`.)
 *    · «توفير الطاقة» وصفُ منتجٍ حقيقيّ لا ادّعاءُ سعر ⇒ استثناء.
 *    · التشكيلُ يُجرَّد قبل المطابقة: «تَخْفِيض» و«تخفيض» واحد.
 *
 * 🪤 ويُقاس تطابقُها مع القاعدة في `scripts/test-price-claim.js`: نسختان
 *    تنحرفان بصمت، فترفض إحداهما ما تقبله الأخرى.
 */

/** تجريدُ التشكيل والتطويل وتوحيدُ الألف والياء — موازٍ لـ`taki_norm`. */
const strip = (s: string): string =>
    s.normalize('NFKC')
        .replace(/[ً-ْٰـ]/g, '')   // تشكيل + تطويل
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ة/g, 'ه')
        .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
        // 🪤 `taki_norm` يحوّل الشرطةَ مسافةً (قِيس: 'TK-000054' ⇒ 'tk 000054').
        //    وبلا هذا تنحرف النسختان: «final-sale» تمرّ عند القاعدة وتُرفض هنا.
        .replace(/[-_]+/g, ' ')
        .toLowerCase();

/**
 * 🪤 بلا نظرةٍ خلفيّة (v17.54): لا يعرفها سفاري قبل 16.4، والتعبيرُ المكتوبُ في الملفّ يُفحص قبل أن يُشغَّل منه شيء ⇒ سطرٌ واحدٌ
 *    منها كان يردّ ملفَّ الموقع كلَّه، فتبقى الشاشةُ بيضاء على كلّ آيفون أقدم. فيُطابَق ما قبل الكلمة بدل النظر خلفها
 *    (يحرسه `check-old-iphone.js` على ما يُشحن فعلاً).
 */
const WORD = '[\\p{L}\\p{N}]', START = '(?:^|[^\\p{L}\\p{N}])';
const w = (core: string) => `${START}${core}(?!${WORD})`;

const PATTERNS: RegExp[] = [
    /تخفيض/u,
    // 🔴 v16.99 (بلاغُ ناصر: «مشتقات تخفيض») — اسمُ المفعول كان يمرّ: قِيس أن
    //    «المنتجات المخفضة» و«مخفَّض» تمرّان بينما «تخفيض» تُمنع. وهي الصيغةُ
    //    التي يكتبها التاجرُ فعلاً، وهي التي ظهرت لناصر في سياسة الاسترداد.
    //    وبلا حدِّ كلمةٍ عمداً: العربيّةُ تُلصق «ال» و«ة» و«ين» فيسقط الحدُّ كلَّها.
    /مخفض/u,
    /خصم/u,
    /خصوم/u,
    /تنزيلات/u,
    new RegExp(w('وفر'), 'u'),
    new RegExp(w('وفرت'), 'u'),
    new RegExp(w('وفرنا'), 'u'),
    /توفير(?!\s+(الطاقه|الكهرباء|الماء|المياه|الوقود|البطاريه))/u,
    /بدلا من/u,
    /سعر سابق/u,
    /كان ب\s*[0-9]/u,
    // 🔴 والحدُّ على **البداية** وحدها: `\mdiscount\M` كان يُسقط «discounted»
    //    و«discounts» — قِيس أنهما تمرّان. (يطابق `taki_has_price_claim`.)
    new RegExp(`${START}discount`, 'u'),
    new RegExp(w('sale'), 'u'),
    new RegExp(w('off'), 'u'),
    new RegExp(w('save'), 'u'),
];

/** النسبةُ تُفحص على الخام: التجريدُ يُسقط `٪` كما يُسقطها `taki_norm`. */
const PCT = [/[0-9٠-٩]\s*[%٪]/u, /[%٪]\s*[0-9٠-٩]/u];

/**
 * 🪤 «final sale» مصطلحُ تجزئةٍ يعني «غيرُ قابلٍ للإرجاع» لا ادّعاءَ خصم —
 *    وقالبُ سياسة المتجر عندنا يستعمله. فيُنزع قبل المطابقة بدل استثناءٍ
 *    بنظرةٍ خلفيّة: بوستجرس لا يدعم النظرةَ الخلفيّة، والنسختان يجب أن
 *    تتطابقا. (ونفسُ المبدأ: «توفير الطاقة» وصفُ منتجٍ لا سعر.)
 */
const SAFE = /final\s+sale/gu;

export const hasPriceClaim = (text?: string | null): boolean => {
    const raw = (text || '').trim();
    if (!raw) return false;
    if (PCT.some(re => re.test(raw))) return true;
    const n = strip(raw).replace(SAFE, ' ');
    return PATTERNS.some(re => re.test(n));
};

/** أوّلُ حقلٍ يحمل ادّعاءً — أو `null`. يُستعمل لتسمية الحقل في الرسالة. */
export const findPriceClaim = (
    fields: { label: string; value?: string | null }[],
): string | null => fields.find(f => hasPriceClaim(f.value))?.label ?? null;

export const priceClaimMessage = (field: string, isRTL: boolean): string =>
    isRTL
        ? `تاكي منصّةُ عروضٍ وباقاتٍ بسعرٍ واحدٍ واضح: لا تُنشر فيها نسبةُ خصمٍ ولا سعرٌ سابق. أعد صياغة ${field} بالسعر النهائي وما يشمله العرض.`
        : `TAKI lists one clear price: no percentages and no previous prices. Please rewrite ${field} with the final price and what the offer includes.`;

/**
 * حارسُ ما قبل الحفظ: يُرجع الرسالةَ الجاهزة أو `null`.
 * 🪤 موضعُه هنا لا في لوحة التاجر: السقّافةُ ترفض نموَّ اللوحة، وهي محقّة —
 *    منطقٌ يُعاد استعمالُه مكانُه ملفُّه.
 */
export const priceClaimGuard = (
    fields: { label: string; value?: string | null }[], isRTL: boolean,
): string | null => {
    const field = findPriceClaim(fields);
    return field ? '⚠️ ' + priceClaimMessage(field, isRTL) : null;
};
