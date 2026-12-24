/**
 * «تعذّر تفعيل الاشتراك: payment_not_confirmed» — جملةٌ مفهومةٌ بدل رمز
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر (١٩ نوفمبر ٢٠٢٦): «عند رفع الباقة يتعذّر التفعيل».
 *
 *    وقِيس السببُ كاملاً قبل أيّ تعديل:
 *    ① `paymentService.initiateMoyasarPayment` **محاكاةٌ** ترجع نجاحاً بعد
 *       ثانيةٍ ونصف بلا أيّ اتّصالٍ ببوّابة (موثّقٌ في جسمها: "Simulation").
 *    ② ثمّ `subscribe_self_to_package` تسأل `_taki_sub_payment_ok` التي
 *       تشترط صفَّ دفعٍ حقيقيّاً بمرجعِ بوّابةٍ غيرِ فارغ خلال ساعتين —
 *       وهو **حارسٌ صحيحٌ وُضع في v15.40** بعد أن كان أيُّ تاجرٍ يمنح نفسه
 *       أيَّ باقةٍ مجّاناً من الطرفيّة. فلا يُمسّ.
 *    ⇒ النتيجةُ الحتميّة: «❌ تعذّر تفعيل الاشتراك: payment_not_confirmed».
 *
 * 🪤 والرمزُ الإنجليزيُّ الخام مخالفةُ قاعدةٍ قائمة: **لا لغةَ قواعدِ بياناتٍ
 *    في رسالةٍ يراها المستخدم**. وكلُّ رسالةٍ هنا تنتهي بخطوةٍ يفعلها.
 */

import { sendComplaintPlace } from '../data/complaints';

export type SubscribeFailure =
    | 'payment_not_confirmed' | 'not_authenticated' | 'not_a_merchant'
    | 'unknown_package' | 'package_inactive' | string | null | undefined;

export const subscribeErrorMessage = (reason: SubscribeFailure, isRTL: boolean): string => {
    const r = String(reason || '').trim();

    if (/payment_not_confirmed/i.test(r)) {
        // 🪤 كان النصُّ يطلب من التاجر حفظَ مفاتيح بوّابته — وتلك لمال زبائنه لا لباقات تاكي، فلا يتغيّر شيء. وما دام
        //    الدفعُ في `paymentService` محاكاةً فالحالُ واحدة: لا دفعَ ولا خصم (يحرسها `test-subscribe-error.js`).
        return isRTL
            ? '💳 لم تُفعَّل الباقة، ولم يُخصم منك شيء: الدفعُ لباقات تاكي غيرُ متاحٍ الآن.\n\nلرفع باقتك افتح «اتصل بنا» أسفل صفحة «حسابي» وراسلنا.'
            : '💳 The plan was not activated and nothing was charged: paying for TAKI plans is not available right now.\n\nTo upgrade, open “Contact us” at the bottom of “Profile” and write to us.';
    }
    if (/not_authenticated/i.test(r)) {
        return isRTL
            ? '🔑 انتهت جلستُك. سجّل الدخول ثمّ أعِد المحاولة.'
            : '🔑 Your session expired. Sign in and try again.';
    }
    if (/not_a_merchant/i.test(r)) {
        return isRTL
            ? '🏪 هذه الباقات لحسابات المتاجر، وهذا الحسابُ ليس حسابَ متجر. إن كان لك متجرٌ فسجّل الدخول بحسابه.'
            : '🏪 These plans are for store accounts, and this account is not one. If you have a store, sign in with its account.';
    }
    if (/unknown_package/i.test(r)) {
        return isRTL
            ? '📦 هذه الباقة لم تعد موجودة. حدّث الصفحة واختر باقةً من القائمة.'
            : '📦 That plan no longer exists. Refresh the page and pick one from the list.';
    }
    if (/package_inactive/i.test(r)) {
        return isRTL
            ? '📦 هذه الباقة موقوفةٌ حالياً. اختر باقةً أخرى من القائمة.'
            : '📦 That plan is currently disabled. Pick another one.';
    }
    return isRTL
        ? `⚠️ تعذّر تفعيل الباقة الآن. حاول بعد قليل، وإن تكرّر فراسلنا من ${sendComplaintPlace(true)}.${r ? `\n\n(${r})` : ''}`
        : `⚠️ Could not activate the plan right now. Try again shortly, and if it keeps happening write to us from ${sendComplaintPlace(false)}.${r ? `\n\n(${r})` : ''}`;
};

export default subscribeErrorMessage;
