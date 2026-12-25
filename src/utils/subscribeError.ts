/**
 * رفضُ الخادم تفعيلَ باقةٍ — جملةٌ مفهومةٌ بدل رمز
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر (١٩ نوفمبر ٢٠٢٦): «عند رفع الباقة يتعذّر التفعيل» — وكان يقرأ «payment_not_confirmed» كما هي.
 *    لا لغةَ قواعدِ بياناتٍ في رسالةٍ يراها المستخدم، وكلُّ رسالةٍ هنا تقول ما وقع ثمّ ماذا يفعل.
 *
 * والخادمُ هو من يمنع: باقةٌ لها ثمنٌ لا تُفعَّل إلّا بدفعةٍ أكّدتها بوّابة (`_taki_sub_payment_ok`، v15.40). والصفحةُ
 * لا ترسم زرَّ تفعيلٍ إلّا لباقةٍ بلا مقابل (v17.45)، فما هنا لمن سبقه تغييرُ السعر أو الإعداد.
 */

import { sendComplaintPlace } from '../data/complaints';

export type SubscribeFailure =
    | 'payment_not_confirmed' | 'not_authenticated' | 'not_a_merchant' | 'verify_first' | 'free_mode' | 'exempt'
    | 'unknown_package' | 'package_inactive' | 'package_running' | string | null | undefined;

export const subscribeErrorMessage = (reason: SubscribeFailure, isRTL: boolean): string => {
    const r = String(reason || '').trim();

    // نصُّ المتصفّحات الثلاثة حين لا يصل جواب. وقد يكون الطلبُ وصل، فلا يُقال «لم يتغيّر شيء».
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(r)) {
        return isRTL
            ? '📡 لم يصلنا جواب الخادم. تحقق من اتصالك، ثم انظر حالة اشتراكك أعلى الصفحة قبل أن تعيد المحاولة.'
            : '📡 We did not get an answer from the server. Check your connection, then look at your subscription status at the top of the page before trying again.';
    }
    if (/verify_first/i.test(r)) {
        return isRTL
            ? '🪪 وثّق متجرك أولاً: النشر مغلق حتى يُعتمد توثيقك، فلا تبدأ باقة قبله.'
            : '🪪 Verify your store first: publishing is closed until your verification is approved, so no package starts before that.';
    }
    if (/free_mode/i.test(r)) {
        return isRTL ? '🎉 تاكي مجانية للجميع الآن، فلا تلزمك باقة.' : '🎉 TAKI is free for everyone right now, so you do not need a package.';
    }
    if (/exempt/i.test(r)) {
        return isRTL ? '✅ متجرك لا يلزمه اشتراك.' : '✅ Your store does not need a subscription.';
    }
    if (/package_running/i.test(r)) {
        return isRTL
            ? `📦 باقتك الحالية ما زالت سارية، وتختار غيرها بعد انتهائها. لتغييرها قبل ذلك راسلنا من ${sendComplaintPlace(true)}.`
            : `📦 Your current package is still running; you can choose another when it ends. To change it sooner, write to us from ${sendComplaintPlace(false)}.`;
    }
    if (/payment_not_confirmed/i.test(r)) {
        // 🪤 كان النصُّ يطلب من التاجر حفظَ مفاتيح بوّابته — وتلك لمال زبائنه لا لباقات تاكي. وما دام الدفعُ على الموقع
        //    لم يُفتح (`canPay`) فالحالُ واحدة: لا دفعَ ولا خصم (يحرسها `test-subscribe-error.js`).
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
    // الرمزُ المجهولُ بين قوسين لمن يراسلنا به؛ و«failed» تكتبها الشاشةُ نفسُها فلا تقول لأحدٍ شيئاً.
    const code = r && r !== 'failed' ? `\n\n(${r})` : '';
    return isRTL
        ? `⚠️ تعذّر تفعيل الباقة الآن. حاول بعد قليل، وإن تكرّر فراسلنا من ${sendComplaintPlace(true)}.${code}`
        : `⚠️ Could not activate the plan right now. Try again shortly, and if it keeps happening write to us from ${sendComplaintPlace(false)}.${code}`;
};

export default subscribeErrorMessage;
