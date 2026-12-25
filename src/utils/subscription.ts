/**
 * أنواعُ اشتراك المتجر (v17.45). والقراءةُ والجملُ في `shared/subscriptionText.js` يقرؤها الموقعُ والبوتان.
 * وما لم يُعرف لا يُقال: `null` ⇒ لا بطاقةَ ولا قفل، والخادمُ وحده يمنع النشرَ إن لزم.
 */
export type SubState =
    | 'exempt'       // لا يلزمه اشتراك
    | 'paid'         // باقةٌ سارية (منّا أو من متجر التطبيقات)
    | 'free_all'     // تاكي مجّانيّة للجميع
    | 'waiting'      // مدّتُه المجّانيّة محفوظةٌ لم تبدأ، أو وقفت حتى يستطيع البيع
    | 'free_period'  // مدّتُه المجّانيّة تجري
    | 'ended';       // انتهت، وعروضُه متوقّفة

export interface MySubscription {
    /** النظامُ يلزم الجميع؟ (وإلّا فتاكي مجّانيّةٌ الآن) */
    required: boolean;
    state: SubState;
    /** المدّةُ المجّانيّة التي ضبطها المدير لكلّ متجر. */
    freeDays: number;
    /** أيّامٌ مجّانيّةٌ محفوظةٌ لم تُستعمل. */
    freeLeft: number | null;
    /** آخرُ ما ينتهي ممّا له: باقتُنا أو مشتراه. */
    endsAt: string | null;
    /** نهايةُ باقتنا وحدها. */
    paidUntil: string | null;
    /** موعدُ تجديد مشتراه — قد يسبق `endsAt` إن كانت باقتُنا أطول. */
    renewsAt: string | null;
    /** أيتجدّد ما ينتهي في `endsAt` نفسُه؟ */
    endsRenews: boolean;
    /** تعذّر على متجر التطبيقات تحصيلُ تجديده، وهو في مهلته. */
    paymentFailed: boolean;
    /** بأيّام الرياض: صفر = تنتهي اليوم. */
    daysLeft: number | null;
    pkg: { id: number; ar: string; en: string; max: number | null } | null;
    maxLocations: number;
    /** سقفُه بعد نهاية باقته، حين تسري له باقة. */
    locationsAfter: number | null;
    /** مشتراه من متجر التطبيقات يُدار ويُوقف هناك. */
    appStore: 'apple' | 'google' | null;
    appRenews: boolean;
    /** شيءٌ ممّا له يتجدّد وحده، فلا يلزمه اختيارٌ بعده. */
    renews: boolean;
    /** باقةٌ بلا مقابلٍ تتجدّد وحدها: صحيحٌ أو موقوفٌ بيده · `null` ليست كذلك. */
    freeRenewal: boolean | null;
    needsVerification: boolean;
    /** الدفعُ على الموقع مفتوح؟ */
    canPay: boolean;
}

export type SubTone = 'ok' | 'info' | 'soon' | 'ended';
/** الخطوةُ التالية التي تنفع صاحبَ المتجر الآن — زرٌّ واحدٌ أو لا شيء. */
export type SubNext = 'verify' | 'packages' | null;

export interface SubView {
    tone: SubTone;
    icon: string;
    title: string;
    body: string[];
    facts: { label: string; value: string }[];
    /** موعدُ النهاية أو التجديد وحده — للبطاقة المختصرة. */
    when: { label: string; value: string } | null;
    next: SubNext;
}

export {
    parseSubscription, freeForAll, isEnded, subDay, leftText, storeName, describeSubscription, fewerText,
    daysText, locationsText,
} from '../../shared/subscriptionText';
