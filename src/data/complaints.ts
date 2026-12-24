/**
 * الشكاوى: تصنيفاتُها بلغتيها، وأين تُرسل وأين تُتابَع — مصدرٌ واحدٌ لكلّ شاشةٍ تذكرها (v17.41)
 * ═════════════════════════════════════════════════
 * 🔴 كانت ثلاثَ نسخ: النموذجُ بلغتين، و«شكواي» و«شكاوى عملائي» بالعربيّة وحدها — فمن
 *    يستعمل الإنجليزيّة يختار "App issue" ثمّ يجدها في قائمته «مشكلة في التطبيق».
 * 🔴 وكانت ثلاثُ رسائلَ تُحيل إلى «حسابي ← شكواي» و«حسابي ← الدعم»، ولا وجودَ لهما: الرابطان في
 *    تذييل الموقع منذ v16.74، ولا يُرسم التذييلُ في لوحتَي التاجر والمدير — فيُسمّى مكانُهما كما هو.
 */
import type { ComplaintCategory } from '../repositories/complaintRepository';

export const COMPLAINT_CATEGORIES: { key: ComplaintCategory; ar: string; en: string }[] = [
    { key: 'app_issue',   ar: 'مشكلة في التطبيق', en: 'App issue' },
    { key: 'store_issue', ar: 'مشكلة مع متجر',     en: 'Store issue' },
    { key: 'payment',     ar: 'دفع / سعر',         en: 'Payment / price' },
    { key: 'suggestion',  ar: 'اقتراح / تحسين',    en: 'Suggestion' },
    { key: 'other',       ar: 'أخرى',              en: 'Other' },
];

/** اسمُ التصنيف بلغة القارئ؛ ورمزٌ لا نعرفه (نسخةٌ أحدث على الخادم) يُعرض كما هو. */
export const complaintCategory = (key: string, isRTL: boolean): string => {
    const c = COMPLAINT_CATEGORIES.find((x) => x.key === key);
    return c ? (isRTL ? c.ar : c.en) : key;
};

/** أين تُرسل الشكوى — بنصّ الرابط كما يرسمه `SiteFooter`. */
export const sendComplaintPlace = (isRTL: boolean): string => isRTL
    ? '«أرسل شكوى للإدارة» أسفل صفحة «حسابي»'
    : '“Send a complaint” at the bottom of “Profile”';

/** لماذا لم تُرسَل الشكوى أو الردّ — بلغة القارئ؛ فنصُّ القاعدة في حدّ الإرسال عربيٌّ وحده ولا يُعرض. */
export const complaintSendError = (tooMany: boolean | undefined, isRTL: boolean): string => {
    if (tooMany) {
        return isRTL
            ? '⏳ أرسلتَ كثيراً خلال وقتٍ قصير — انتظر قليلاً ثمّ أعد المحاولة.'
            : '⏳ You have sent a lot in a short time — wait a little, then try again.';
    }
    return isRTL
        ? '❌ تعذّر الإرسال. تحقّق من الاتصال وحاول مرّةً أخرى.'
        : '❌ Could not send. Check your connection and try again.';
};

/** أين تُتابَع ويُقرأ ردُّها. */
export const myComplaintsPlace = (isRTL: boolean): string => isRTL
    ? '«شكواي» أسفل صفحة «حسابي»'
    : '“My complaints” at the bottom of “Profile”';
