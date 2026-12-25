/**
 * رفضُ الخادم تفعيلَ باقةٍ — جملةٌ مفهومةٌ بدل رمز
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر (١٩ نوفمبر ٢٠٢٦): «عند رفع الباقة يتعذّر التفعيل» — وكان يقرأ «payment_not_confirmed» كما هي.
 *    لا لغةَ قواعدِ بياناتٍ في رسالةٍ يراها المستخدم، وكلُّ رسالةٍ هنا تقول ما وقع ثمّ ماذا يفعل.
 *
 * والخادمُ هو من يمنع: باقةٌ لها ثمنٌ لا تُفعَّل إلّا بدفعةٍ أكّدتها بوّابة. والصفحةُ ترسم زرَّ التفعيل لباقةٍ بلا
 * مقابل، وزرَّ الدفع لما تقول القاعدةُ إنه يُدفع (v17.46) — فما هنا لمن سبقه تغييرُ السعر أو الإعداد، أو تعثّر دفعُه.
 */

import { sendComplaintPlace } from '../data/complaints';

export type SubscribeFailure =
    | 'payment_not_confirmed' | 'not_authenticated' | 'not_a_merchant' | 'verify_first' | 'free_mode' | 'exempt'
    | 'unknown_package' | 'package_inactive' | 'package_running' | string | null | undefined;

/** أسماءٌ أخرى للسبب نفسِه: دالّةُ الدفع تكتبها بطريقتها. */
const SAME: Record<string, string> = {
    not_seller: 'not_a_merchant', AUTH_REQUIRED: 'not_authenticated', RATE_LIMITED: 'slow_down', NOT_READY: 'closed',
    bad_package: 'package_inactive', network: 'Failed to fetch',
};

/** تعثّرُ الدفع من الموقع. ولم يخرج مالٌ في شيءٍ منها: لم تُفتح صفحةُ الدفع أصلاً. */
const PAY: Record<string, [ar: string, en: string]> = {
    price_changed: ['💳 تغيّرت هذه الباقة قبل أن تدفع، ولم يُخصم منك شيء. راجع مبلغها ومواقعها ومدتها كما صارت، ثم ادفع.',
        '💳 This package changed before you paid, and nothing was charged. Check its amount, locations and period as they are now, then pay.'],
    under_review: ['🕓 وصلنا منك دفع سابق ونراجعه، فلا تدفع مرة ثانية. تصلك رسالة بالنتيجة.', '🕓 We received an earlier payment from you and are reviewing it, so do not pay again. A message will reach you with the result.'],
    covered: ['📦 باقتك التي بلا مقابل تكفي هذا العدد من المواقع وتتجدد وحدها. الدفع لباقة أوسع منها وحدها.', '📦 Your package at no charge covers this number of locations and renews by itself. Only a larger package is paid for.'],
    no_price: ['🎁 صارت هذه الباقة بلا مقابل. فعّلها من الصفحة بلا دفع.', '🎁 This package now costs nothing. Activate it on the page without paying.'],
    two_packages: ['📦 لك باقتان: الجارية والتي بعدها. مدّد إحداهما، أو اختر غيرهما بعد انتهاء الأولى.',
        '📦 You have two packages: the current one and the one after it. Extend either of them, or choose another when the first ends.'],
    busy: ['⏳ نفتح لك صفحة الدفع من ضغطتك السابقة. انتظر لحظة ثم أعد المحاولة.', '⏳ We are opening the payment page from your previous tap. Wait a moment, then try again.'],
    slow_down: ['⏳ محاولات كثيرة متتالية. انتظر قليلاً ثم أعد المحاولة.', '⏳ Too many attempts in a row. Wait a little, then try again.'],
    gateway_silent: ['📡 لم تُجب بوابة الدفع الآن، فلم تُفتح صفحة الدفع. أعد المحاولة بعد قليل.', '📡 The payment gateway is not answering right now, so the payment page was not opened. Try again shortly.'],
    app_store: ['📱 باقتك من متجر التطبيقات سارية، فلا تُدفع معها باقة من الموقع حتى لا تدفع مرتين. غيّرها من التطبيق، أو أوقف تجديدها هناك وادفع هنا بعد انتهائها.',
        '📱 Your package from the app store is running, so no website package is paid for alongside it and you do not pay twice. Change it in the app, or turn off its renewal there and pay here after it ends.'],
};

export const subscribeErrorMessage = (reason: SubscribeFailure, isRTL: boolean): string => {
    const code_ = String(reason || '').trim();
    const r = SAME[code_] || code_;
    if (PAY[r]) return PAY[r][isRTL ? 0 : 1];
    const write = sendComplaintPlace(isRTL);
    if (r === 'gateway_refused') {
        return isRTL
            ? `⚠️ الدفع من الموقع متعطل الآن من جهتنا، ولم يُخصم منك شيء. أعد المحاولة بعد قليل، وإن تكرر فراسلنا من ${write}.`
            : `⚠️ Paying on the website is down on our side right now, and nothing was charged. Try again shortly, and if it keeps happening write to us from ${write}.`;
    }
    if (r === 'closed') {
        return isRTL
            ? `💳 الدفع من الموقع مغلق الآن، ولم يُخصم منك شيء. راسلنا من ${write} لنفعّل باقتك.`
            : `💳 Paying on the website is closed right now, and nothing was charged. Write to us from ${write} and we will activate your package.`;
    }
    if (r === 'suspended') {
        return isRTL
            ? `⛔ حسابك موقوف، فلا تبدأ له باقة. راسلنا من ${write}.`
            : `⛔ Your account is suspended, so no package can start for it. Write to us from ${write}.`;
    }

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
        // 🪤 كان النصُّ يطلب من التاجر حفظَ مفاتيح بوّابته — وتلك لمال زبائنه لا لباقات تاكي.
        return isRTL
            ? `💳 هذه الباقة لها ثمن، فلا تُفعَّل إلا بالدفع، ولم يُخصم منك شيء. حدّث الصفحة لترى طريقة الدفع، أو راسلنا من ${write}.`
            : `💳 This package has a price, so it is activated only by paying, and nothing was charged. Refresh the page to see how to pay, or write to us from ${write}.`;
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
