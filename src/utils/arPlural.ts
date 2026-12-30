/**
 * arPlural — جمعُ العدد بالعربية في مكانٍ واحد (v14.93)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🪤 الدرس المدفوع مرّتين: «٦ ساعة» (v14.92) و«٣ رسالة» (هنا). العربية ليست
 *    `${n} ${unit}`: للواحد صيغة، وللاثنين مثنّى، ولثلاثةٍ إلى عشرة جمعُ قلّة،
 *    ولما فوقها مفردٌ منصوب. وكل موضعٍ يكتبها يدوياً يُخطئ في واحدةٍ منها.
 *
 * وكان في المشروع محرّكٌ لهذا داخل `bookingHold.ts` **للساعات وحدها**. فلمّا
 * احتاجت الرسائلُ مثلَه، كان البديل نسخَه — ونسخةٌ ثانية تنحرف. فخرج المحرّك
 * إلى هنا، و`bookingHold.ts` صار من زبائنه لا نسخةً موازية له.
 *
 * 🪤 وتُطابق هذه الصيغُ دالّةَ القاعدة `taki_ar_messages()` عمداً: رسالةُ الخطأ
 *    قد تأتي من الخادم (P0004) أو تُصاغ هنا، فاختلافُهما يُري المستخدم نصّين
 *    مختلفين للحالة نفسها.
 */

export interface ArForms {
    /** ١ — «ساعة واحدة» / «رسالة واحدة» */
    one: string;
    /** ٢ — المثنّى المرفوع: «ساعتان» / «رسالتان» */
    two: string;
    /** ٢ بعد حرف جرّ — المثنّى المنصوب/المجرور: «ساعتين». اتركه لغير المحتاج. */
    twoGen?: string;
    /** ٣‑١٠ — جمع القلّة: «ساعات» / «رسائل» (بلا العدد؛ يُضاف تلقائياً) */
    few: string;
    /** ١١ إلى ٩٩ — مفردٌ منصوب: «ساعة» / «يوماً» (بلا العدد؛ يُضاف تلقائياً) */
    many: string;
    /** المئاتُ وما يلحق بها (١٠٠ · ١٠١ · ٢٠٠) والصفر — مفردٌ بلا تنوين: «١٠٠ يوم». يُشتقّ من `many`، ولا يُكتب إلّا لما يشذّ («مشترٍ»). */
    hundred?: string;
}

/** «١١ يوماً» لكن «١٠٠ يوم»: بعد المئات يزول التنوين. */
const bare = (w: string): string => w.replace(/اً(?=\s|$)/g, '');

/**
 * صياغةُ الرقم نفسه. الافتراضُ `String` — أي الشكلُ الذي كانت عليه الدالّة
 * قبل v15.81 بالحرف، فلا يتغيّر مخرجٌ قائمٌ واحد بإضافة المُعامل.
 */
export type ArNumFmt = (x: number) => string;

/**
 * يُرجع العدد مصوغاً. `genitive` للمواضع بعد حرف جرّ («خلال ساعتين»).
 * 🪤 الكسور تُعامَل معاملة ما فوق العشرة («١٫٥ ساعة») — وهي واردة فعلاً:
 *    ومهلة الحجز تقبل الكسور فوق الأرضيّة (١٫٥ · ٢٫٥).
 *
 * 🪤 و`fmt` أُضيف لسببٍ قِيس، لا للتوسيع: لوحةُ الإدارة توحّد شكلَ الرقم على
 *    `admNum` (فواصلُ الآلاف وأرقامٌ لاتينية). فلو استُبدلت عباراتُها المصنوعة
 *    بيدها بـ`arCount` بلا هذا المُعامل، لسقطت فاصلةُ الآلاف فوق ٩٩٩ بصمت —
 *    وهو **سببُ** كتابةِ تلك العبارات بالأيدي أصلاً. فالمُعاملُ يُسبق التحويلَ،
 *    وإلّا صار الإصلاحُ يُنتج عيباً ثانياً أهدأ من الأوّل.
 * 🪤 ولا يُمسّ الرقمُ في فرعَي ١ و٢: الصيغتان لا تحويان رقماً إطلاقاً
 *    («يوم واحد» · «يومان»)، فتمريرُ `fmt` هناك لا معنى له.
 */
export const arCount = (
    n: number, f: ArForms, genitive = false, fmt: ArNumFmt = String,
): string => {
    if (!Number.isFinite(n)) return `${fmt(n)} ${f.many}`;
    if (!Number.isInteger(n)) return `${fmt(n)} ${f.many}`;
    if (n === 1) return f.one;
    if (n === 2) return genitive ? (f.twoGen || f.two) : f.two;
    const r = Math.abs(n) % 100;
    if (r >= 3 && r <= 10) return `${fmt(n)} ${f.few}`;
    if (r >= 11) return `${fmt(n)} ${f.many}`;
    return `${fmt(n)} ${f.hundred || bare(f.many)}`;
};

export const HOURS: ArForms = {
    one: 'ساعة واحدة', two: 'ساعتان', twoGen: 'ساعتين', few: 'ساعات', many: 'ساعة',
};

export const MINUTES: ArForms = {
    one: 'دقيقة واحدة', two: 'دقيقتان', twoGen: 'دقيقتين', few: 'دقائق', many: 'دقيقة',
};

export const WORDS: ArForms = {
    one: 'كلمة واحدة', two: 'كلمتان', twoGen: 'كلمتين', few: 'كلمات', many: 'كلمة',
};

export const MESSAGES: ArForms = {
    one: 'رسالة واحدة', two: 'رسالتان', twoGen: 'رسالتين', few: 'رسائل', many: 'رسالة',
};

// v16.28 — نتائجُ البحث في الطلبات. وهي صيغةُ موقعٍ وحدها: لا يقولها بوتٌ ولا
// قاعدة، فلا نسخةَ لها في `shared/` ولا في `taki_ar_messages()`.
export const RESULTS: ArForms = {
    one: 'نتيجة واحدة', two: 'نتيجتان', twoGen: 'نتيجتين', few: 'نتائج', many: 'نتيجة',
};

// ═══════════════════════════════════════════════════════════════════════════
// صيغٌ مشتركة — يستعملها الموقعُ ولوحةُ الإدارة معاً
// ═══════════════════════════════════════════════════════════════════════════
// 🪤 وموضعُها **هنا** لا في `adminForms.ts`: ذاك ملفُّ لوحةٍ يُحمَّل كسولاً،
//    فاستيرادُ صيغةٍ منه في صفحةِ مشترٍ يسحب اللوحةَ كلَّها إلى حزمة الدخول.
//    و`adminForms.ts` يُعيد تصديرَها فلا تنكسر إحالةٌ قائمة ولا تُنشأ نسخةٌ ثانية.
// 🪤 و«المفردُ المنصوب» في `many` ليس زينةً: «١١ يوماً» صوابٌ و«١١ يوم» خطأ.

export const DAYS: ArForms = {
    one: 'يوم واحد', two: 'يومان', twoGen: 'يومين', few: 'أيام', many: 'يوماً',
};

export const MONTHS: ArForms = {
    one: 'شهر واحد', two: 'شهران', twoGen: 'شهرين', few: 'أشهر', many: 'شهراً',
};

export const YEARS: ArForms = {
    one: 'سنة واحدة', two: 'سنتان', twoGen: 'سنتين', few: 'سنوات', many: 'سنة',
};

export const SECONDS: ArForms = {
    one: 'ثانية واحدة', two: 'ثانيتان', twoGen: 'ثانيتين', few: 'ثوانٍ', many: 'ثانية',
};

export const PIECES: ArForms = {
    one: 'قطعة واحدة', two: 'قطعتان', twoGen: 'قطعتين', few: 'قطع', many: 'قطعة',
};

export const ITEMS: ArForms = {
    one: 'صنف واحد', two: 'صنفان', twoGen: 'صنفين', few: 'أصناف', many: 'صنفاً',
};

export const COMPLAINTS: ArForms = {
    one: 'شكوى واحدة', two: 'شكويان', twoGen: 'شكويين', few: 'شكاوى', many: 'شكوى',
};

export const DEALS: ArForms = {
    one: 'عرض واحد', two: 'عرضان', twoGen: 'عرضين', few: 'عروض', many: 'عرضاً',
};

/** 🪤 «عرض حصري» صفةٌ تتبع المعدود: «عرضان حصريّان» لا «عرضان حصري». */
export const EXCLUSIVE_DEALS: ArForms = {
    one: 'عرض حصري واحد', two: 'عرضان حصريّان', twoGen: 'عرضين حصريّين',
    few: 'عروض حصريّة', many: 'عرضاً حصرياً',
};

export const LOCATIONS: ArForms = {
    one: 'موقع واحد', two: 'موقعان', twoGen: 'موقعين', few: 'مواقع', many: 'موقعاً',
};

export const PHOTOS: ArForms = {
    one: 'صورة واحدة', two: 'صورتان', twoGen: 'صورتين', few: 'صور', many: 'صورة',
};

export const FILES: ArForms = {
    one: 'ملف واحد', two: 'ملفّان', twoGen: 'ملفّين', few: 'ملفّات', many: 'ملفّاً',
};

export const POINTS: ArForms = {
    one: 'نقطة واحدة', two: 'نقطتان', twoGen: 'نقطتين', few: 'نقاط', many: 'نقطة',
};

export const SECTIONS: ArForms = {
    one: 'قسم واحد', two: 'قسمان', twoGen: 'قسمين', few: 'أقسام', many: 'قسماً',
};

export const TIMES: ArForms = {
    one: 'مرّة واحدة', two: 'مرّتان', twoGen: 'مرّتين', few: 'مرّات', many: 'مرّة',
};

export const ATTEMPTS: ArForms = {
    one: 'محاولة واحدة', two: 'محاولتان', twoGen: 'محاولتين', few: 'محاولات', many: 'محاولة',
};

export const NOTICES: ArForms = {
    one: 'إشعار واحد', two: 'إشعاران', twoGen: 'إشعارين', few: 'إشعارات', many: 'إشعاراً',
};

// v16.60 — «طلبات»: كانت نسخةً محلّيّةً داخل `BottomNav.tsx` وحدها، فلمّا
// احتاجتها شاشةُ التحليلات كتبتُ «${n} طلب» بيدي — وأمسكها `check-ar-plural`
// فوراً («٢٧ طلب» والصوابُ «٢٧ طلباً»). فالصيغةُ موضعُها هنا، نسخةً واحدة.
export const ORDERS: ArForms = {
    one: 'طلب واحد', two: 'طلبان', twoGen: 'طلبين', few: 'طلبات', many: 'طلباً',
};

export const NEW_ORDERS: ArForms = {
    one: 'طلب جديد واحد', two: 'طلبان جديدان', twoGen: 'طلبين جديدين', few: 'طلبات جديدة', many: 'طلباً جديداً',
};

export const CONFIRMED_ORDERS: ArForms = {
    one: 'طلب مؤكد واحد', two: 'طلبان مؤكدان', twoGen: 'طلبين مؤكدين', few: 'طلبات مؤكدة', many: 'طلباً مؤكداً',
};

/** «٣ رسائل» / «رسالة واحدة» — يطابق `taki_ar_messages()` في القاعدة. */
export const arMessages = (n: number): string => arCount(n, MESSAGES);

/** الإنجليزية أبسط، لكنها تُخطئ أيضاً: «1 hours». */
export const enCount = (n: number, one: string, many: string): string =>
    n === 1 ? `one ${one}` : n === 2 ? `two ${many}` : `${n} ${many}`;
