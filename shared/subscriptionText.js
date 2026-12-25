/**
 * shared/subscriptionText.js — اشتراكُ المتجر كما تقوله القاعدة: قراءةٌ واحدةٌ وعباراتٌ واحدة (v17.45)
 * ═══════════════════════════════════════════════════════════════════════
 * يقرؤه الموقعُ (بأنواعه من `src/utils/subscription.ts`) والبوتان: نسختان من هذه الجمل تنحرفان، والتاجرُ
 * يقرأ في بوته غيرَ ما يقرؤه في لوحته.
 *
 * المصدرُ حالةٌ من ستّ يحسبها الخادمُ وحده (`my_subscription` · `admin_store_subscription` ·
 * `bot_get_subscription`). لا تُستنتج حالةٌ هنا من تاريخٍ ولا من اسم باقة. وما لم يُعرف لا يُقال: جوابٌ لم
 * يصل، أو خادمٌ لم تبلغه الهجرة ⇒ `null`.
 */
const { arCount } = require('./arPlural');

/** @typedef {import('../src/utils/subscription').MySubscription} MySubscription */
/** @typedef {import('../src/utils/subscription').SubView} SubView */

const STATES = ['exempt', 'paid', 'free_all', 'waiting', 'free_period', 'ended'];
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v) => (typeof v === 'string' && v ? v : null);
/**
 * جوابُ القاعدة ⇐ شكلٌ مضمون، أو `null` إن لم يكن جواباً مفهوماً.
 * @param {unknown} raw
 * @returns {MySubscription | null}
 */
const parseSubscription = (raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw;
    if (!STATES.includes(r.state) || typeof r.required !== 'boolean') return null;
    const max = num(r.max_locations);
    if (max === null || max < 1) return null;
    const p = r.package && typeof r.package === 'object' && num(r.package.id) !== null ? r.package : null;
    return {
        required: r.required,
        state: r.state,
        freeDays: num(r.free_days) ?? 0,
        freeLeft: num(r.free_left),
        endsAt: str(r.ends_at),
        paidUntil: str(r.paid_until),
        renewsAt: str(r.renews_at),
        endsRenews: r.ends_renews === true,
        paymentFailed: r.payment_failed === true,
        daysLeft: num(r.days_left),
        pkg: p ? { id: p.id, ar: str(p.ar) || str(p.en) || '', en: str(p.en) || str(p.ar) || '', max: num(p.max) } : null,
        maxLocations: max,
        locationsAfter: num(r.locations_after),
        appStore: r.app_store === 'apple' || r.app_store === 'google' ? r.app_store : null,
        appRenews: r.app_renews === true,
        renews: r.renews === true,
        freeRenewal: typeof r.free_renewal === 'boolean' ? r.free_renewal : null,
        needsVerification: r.needs_verification === true,
        canPay: r.can_pay === true,
    };
};
/**
 * «مجّانيّةٌ للجميع» كما تقوله القاعدة — لخادمٍ لم تبلغه الهجرة، حين يقول مفتاحُ المنصّة ذلك صراحةً.
 * @param {number} maxLocations
 * @returns {MySubscription}
 */
const freeForAll = (maxLocations) => ({
    required: false, state: 'free_all', freeDays: 0, freeLeft: null, endsAt: null, daysLeft: null, pkg: null,
    paidUntil: null, renewsAt: null, endsRenews: false, paymentFailed: false,
    maxLocations, locationsAfter: null, appStore: null, appRenews: false, renews: false, freeRenewal: null,
    needsVerification: false, canPay: false,
});
/**
 * انتهت مدّتُه ويلزمه أن يختار باقة: لا يُضيف عرضاً ولا يُعيد تفعيل متوقّف. وما لم يُعرف لا يقفل شيئاً.
 * @param {MySubscription | null} s
 */
const isEnded = (s) => !!s && s.required && s.state === 'ended';
/**
 * اليومُ بتوقيت الرياض وبأرقام الرسائل نفسها: «25 ديسمبر 2026».
 * @param {string} iso
 * @param {boolean} isRTL
 * @returns {string}
 */
const subDay = (iso, isRTL) => new Intl.DateTimeFormat(isRTL ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { timeZone: 'Asia/Riyadh', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
/** @param {number} n @param {boolean} isRTL @param {boolean} [genitive] @returns {string} */
const daysText = (n, isRTL, genitive = false) => (isRTL ? arCount(n, 'days', genitive) : n === 1 ? 'one day' : `${n} days`);
/** @param {number} n @param {boolean} isRTL @returns {string} */
const locationsText = (n, isRTL) => (isRTL ? arCount(n, 'locations', true) : n === 1 ? 'one location' : `${n} locations`);
/**
 * «تنتهي اليوم» · «تنتهي غداً» · «بقي 12 يوماً».
 * @param {number} n
 * @param {boolean} isRTL
 * @returns {string}
 */
const leftText = (n, isRTL) => {
    if (n <= 0) return isRTL ? 'تنتهي اليوم' : 'ends today';
    if (n === 1) return isRTL ? 'تنتهي غداً' : 'ends tomorrow';
    return isRTL ? `بقي ${daysText(n, true)}` : `${daysText(n, false)} left`;
};
/** @param {'apple' | 'google'} s @param {boolean} isRTL @returns {string} */
const storeName = (s, isRTL) => (s === 'apple' ? (isRTL ? 'متجر أبل' : 'the App Store') : (isRTL ? 'متجر جوجل' : 'Google Play'));
/** قبل النهاية بأسبوعٍ فأقلّ تصير البطاقةُ تنبيهاً. (الرسالةُ يحكم موعدَها الخادم.) */
const SOON_DAYS = 7;
/**
 * ما يُقال لصاحب المتجر عن اشتراكه — جملٌ تصحّ في حالته هو، بلا رمزٍ ولا وعدٍ لا يقع.
 * @param {MySubscription} s
 * @param {boolean} isRTL
 * @param {{ deals?: string }} [names] اسمُ شاشة العروض حيث تُقرأ الجملة: اسمُها في البوت غيرُه في الموقع
 * @returns {SubView}
 */
const describeSubscription = (s, isRTL, names = {}) => {
    const deals = names.deals || (isRTL ? '«عروضي»' : 'the "Deals" tab');
    const L = (ar, en) => (isRTL ? ar : en);
    const facts = [];
    const body = [];
    const pkgName = s.pkg ? (isRTL ? s.pkg.ar : s.pkg.en) : '';
    const soon = s.daysLeft !== null && s.daysLeft <= SOON_DAYS;
    if (pkgName && s.state !== 'waiting') {
        facts.push({ label: s.state === 'ended' ? L('آخر باقة', 'Last package') : L('الباقة', 'Package'), value: pkgName });
    }
    let when = null;
    if (s.endsAt && (s.state === 'paid' || s.state === 'free_period')) {
        const auto = s.state === 'paid' && s.endsRenews; // قد يتجدّد غيرُ ما ينتهي هنا: باقةٌ منّا أطولُ من مشتراه
        when = {
            label: auto ? L('تتجدد في', 'Renews on') : L('تنتهي في', 'Ends on'),
            value: subDay(s.endsAt, isRTL) + (auto || s.daysLeft === null ? '' : ` — ${leftText(s.daysLeft, isRTL)}`),
        };
        facts.push(when);
    }
    // من انتهت مدّتُه عروضُه متوقّفة: «حتى كذا موقعاً» و«بلا حد» عنها تناقض
    if (s.state !== 'ended') facts.push({ label: L('المواقع', 'Locations'), value: L(`حتى ${locationsText(s.maxLocations, true)}`, `up to ${locationsText(s.maxLocations, false)}`) });
    if (s.state !== 'ended') facts.push({ label: L('العروض والحجوزات', 'Deals and bookings'), value: L('بلا حد', 'unlimited') });
    const appStoreNote = L('اشتراكك عبر متجر التطبيقات لا يتوقف وحده: أوقف تجديده من إعدادات جوالك إن لم تعد تريده.', 'Your subscription through the app store does not stop by itself: turn off its renewal in your phone settings if you no longer want it.');
    switch (s.state) {
        case 'exempt':
            body.push(L('لا يلزمك اشتراك، ولا تاريخ انتهاء.', 'You do not need a subscription, and there is no end date.'));
            if (s.appStore && s.appRenews)
                body.push(appStoreNote);
            return { tone: 'ok', icon: '⭐', title: L('متجرك معفى من الاشتراك', 'Your store is exempt from the subscription'), body, facts, when, next: null };
        case 'free_all':
            body.push(L('لا يلزمك اشتراك ولا دفع. وإن تغيّر ذلك تصلك رسالة، ولك حينها مدة مجانية كاملة قبل أن تختار باقة.', 'You do not need to subscribe or pay. If that changes we will message you, and you will get a full free period before choosing a package.'));
            return { tone: 'ok', icon: '🎉', title: L('تاكي مجانية للجميع الآن', 'TAKI is free for everyone right now'), body, facts, when, next: null };
        case 'waiting': {
            const n = s.freeLeft ?? s.freeDays;
            body.push(n < s.freeDays
                ? L(`بقي لك من مدتك المجانية ${daysText(n, true)}، محفوظة لك. تُكمل حين يستطيع متجرك النشر.`, `You still have ${daysText(n, false)} of your free period, saved for you. They resume when your store can publish.`)
                : L(`لك ${daysText(n, true)} مجاناً. تبدأ حين يستطيع متجرك النشر لا قبله، وتصلك رسالة بموعد نهايتها.`, `You get ${daysText(n, false)} free. The period starts when your store can publish, not before, and a message will tell you when it ends.`));
            if (s.needsVerification)
                body.push(L('وثّق متجرك لتنشر عروضك.', 'Verify your store to publish your deals.'));
            return { tone: 'info', icon: '⏳', title: L('مدتك المجانية محفوظة لك', 'Your free period is saved for you'), body, facts, when, next: s.needsVerification ? 'verify' : null };
        }
        case 'free_period':
            body.push(L('بعدها تختار باقة لتبقى عروضك ظاهرة، ولا يُحذف منها شيء.', 'After that you choose a package to keep your deals visible. Nothing is deleted.'));
            if (s.needsVerification)
                body.push(L('وثّق متجرك قبل ذلك: الباقة تُختار بعد التوثيق.', 'Verify your store before then: a package can be chosen only after verification.'));
            return {
                tone: soon ? 'soon' : 'ok', icon: '🎁', title: L('أنت في مدتك المجانية', 'You are in your free period'), body, facts, when,
                next: s.needsVerification ? 'verify' : 'packages',
            };
        case 'paid': {
            if (!s.required) {
                body.push(L('تاكي مجانية للجميع الآن: لا يلزمك تجديد ولا باقة بعدها.', 'TAKI is free for everyone right now: you do not need to renew or to choose a package after it.'));
            }
            if (s.appStore) {
                const store = storeName(s.appStore, isRTL);
                if (!s.appRenews)
                    body.push(L(`اشتراكك من ${store} لن يتجدد.`, `Your subscription through ${store} will not renew.`));
                else if (!s.required)
                    body.push(appStoreNote);
                else if (s.paymentFailed)
                    body.push(L(`تعذّر على ${store} تحصيل تجديد اشتراكك. حدّث وسيلة الدفع هناك ليتجدد.`, `Your renewal could not be collected by ${store}. Update your payment method there so it can renew.`));
                else {
                    const on = s.renewsAt && !s.endsRenews ? subDay(s.renewsAt, isRTL) : null;
                    // أبل لا تقول لخادمنا إنه أوقف تجديدَه: تُقال الحالان معاً
                    body.push((on
                        ? L(`اشتراكك من ${store} يتجدد في ${on}، وتجديده وإيقافه من هناك.`, `Your subscription through ${store} renews on ${on}; renewing and stopping it happens there.`)
                        : L(`اشتراكك من ${store}، وتجديده وإيقافه من هناك.`, `You subscribed through ${store}; renewing and stopping it happens there.`))
                        + (s.appStore === 'apple' ? L(' وإن كنت أوقفته فينتهي في موعده ولا يتجدد.', ' If you have already turned renewal off, it ends on that date instead.') : ''));
                }
            }
            else if (s.freeRenewal) {
                body.push(L('باقتك بلا مقابل وتتجدد وحدها.', 'Your package costs nothing and renews by itself.'));
            }
            const last = !s.renews; // لا يتبعها تجديد
            const kept = last && s.required ? s.freeLeft || 0 : 0; // أيّامٌ مجّانيّةٌ محفوظةٌ بعدها
            const mustChoose = last && s.required && !kept;
            if (kept)
                body.push(L(`وبعدها لك مدة مجانية محفوظة: ${daysText(kept, true)}.`, `After it you still have a saved free period: ${daysText(kept, false)}.`));
            if (mustChoose) {
                body.push(s.needsVerification
                    ? L('وثّق متجرك أولاً، ثم اختر باقتك قبل هذا التاريخ لتبقى عروضك ظاهرة.', 'Verify your store first, then choose your package before that date to keep your deals visible.')
                    : L('اختر باقتك قبل هذا التاريخ لتبقى عروضك ظاهرة.', 'Choose your package before that date to keep your deals visible.'));
            }
            else if (last && s.locationsAfter !== null && s.locationsAfter < s.maxLocations) {
                body.push(L(`وحين تنتهي باقتك يعود سقف مواقعك إلى ${locationsText(s.locationsAfter, true)}، ويتوقف ما زاد عليه من عروضك.`, `When your package ends, your limit goes back to ${locationsText(s.locationsAfter, false)}, and deals beyond it will be paused.`));
            }
            // تعذّر التحصيل ولا باقةَ منّا بعده: هذا هو الخبر، لا «سارٍ»
            const failed = s.required && s.paymentFailed && s.endsAt !== s.paidUntil;
            return {
                tone: failed || (soon && mustChoose) ? 'soon' : 'ok', icon: failed ? '⚠️' : '✅',
                title: failed ? L('تعذّر تجديد اشتراكك', 'Your renewal payment did not go through') : L('اشتراكك سارٍ', 'Your subscription is active'), body, facts, when,
                next: s.renews || !s.required ? null : s.needsVerification ? 'verify' : 'packages',
            };
        }
        case 'ended':
            body.push(L('عروضك متوقفة ولا يراها المشترون، ولم يُحذف منها شيء.', 'Your deals are paused and buyers cannot see them. Nothing was deleted.'));
            body.push(s.needsVerification
                ? L(`وثّق متجرك أولاً، ثم اختر باقتك وأعد تفعيل كل عرض من ${deals}.`, `Verify your store first, then choose your package and turn each deal back on from ${deals}.`)
                : L(`بعد اختيار باقتك أعد تفعيل كل عرض من ${deals}.`, `After choosing your package, turn each deal back on from ${deals}.`));
            return { tone: 'ended', icon: '⌛', title: L('انتهت مدتك', 'Your period has ended'), body, facts, when, next: s.needsVerification ? 'verify' : 'packages' };
    }
};

/**
 * الحالةُ في عبارةٍ واحدة، لسطرٍ بين أسطرٍ أخرى (شاشةُ الأرقام وحسابُ المتجر في البوتين).
 * @param {unknown} state
 * @param {unknown} endsAt
 * @param {boolean} isRTL
 * @returns {string} فارغةٌ حين لا تُعرف الحالة
 */
const subscriptionLine = (state, endsAt, isRTL) => {
    const at = str(endsAt);
    const until = at ? (isRTL ? ` حتى ${subDay(at, true)}` : ` until ${subDay(at, false)}`) : '';
    switch (state) {
        case 'exempt': return isRTL ? 'معفى من الاشتراك' : 'exempt from the subscription';
        case 'free_all': return isRTL ? 'تاكي مجانية للجميع' : 'TAKI is free for everyone';
        case 'waiting': return isRTL ? 'مدة مجانية محفوظة' : 'a saved free period';
        case 'paid': return (isRTL ? 'باقة سارية' : 'active package') + until;
        case 'free_period': return (isRTL ? 'مدة مجانية' : 'free period') + until;
        case 'ended': return isRTL ? 'انتهت المدة' : 'the period has ended';
        default: return '';
    }
};

/**
 * قبل تفعيل باقةٍ مواقعُها أقلُّ ممّا للمتجر الآن.
 * @param {number} now سقفُ المتجر الآن
 * @param {boolean} isRTL
 */
const fewerText = (now, isRTL) => (isRTL
    ? `⚠️ متجرك الآن يستطيع النشر في ${locationsText(now, true)}، ومواقع هذه الباقة أقل، فتتوقف العروض الزائدة عليها.`
    : `⚠️ Your store can publish at ${locationsText(now, false)} now, and this package has fewer, so the deals beyond its limit will be paused.`);

module.exports = {
    parseSubscription, freeForAll, isEnded, subDay, leftText, storeName, describeSubscription, subscriptionLine,
    daysText, locationsText, fewerText,
};
