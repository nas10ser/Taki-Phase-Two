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

/** كيف تدخل الباقةُ المدفوعة على ما له: جديدةٌ · تُمدّد الأخيرة · تُمدّد الجاريةَ وبعدها أخرى · تبدأ الآن قبل الحاليّة · بعد الحاليّة. */
export type PayHow = 'new' | 'more' | 'more_first' | 'first' | 'after';
/** ما يُدفع عن باقةٍ كما حسبته القاعدةُ لهذا المتجر الآن. */
export interface PayOffer {
    net: number; vat: number; total: number; rate: number; vatOn: boolean;
    /** المبلغُ الذي رآه: يُرسل مع الطلب، وترفض القاعدةُ إن تغيّر. */
    halalas: number;
    how: PayHow;
    /** مواقعُ متجره وهي سارية: مواقعُها، أو سقفُه الخاصّ إن كان أوسع. */
    cap: number | null;
    startsAt: string; endsAt: string;
    /** نهايةُ حقّه كلِّه بعدها. */
    until: string;
}
/** باقةٌ لا تُدفع الآن، و`after` متى تصحّ. */
export interface PayBlocked { error: string; after: string | null; cap: number | null }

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
    /** باقةٌ تبدأ حين تنتهي السارية: `cap` مواقعُ متجره حينها، و`renews` بلا مقابلٍ وتتجدّد وحدها. */
    nextPkg: { id: number; ar: string; en: string; max: number | null; cap: number | null; startsAt: string; startsIn: number | null; renews: boolean } | null;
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
    /** ولماذا لا يدفع الآن. */
    payWhy: string | null;
    /** محاولةُ دفعٍ لم تُحسم: وصل مالُها وتنتظر الإدارة، أو صفحتُها ما زالت مفتوحة. */
    openPay: string | null;
    /** سقفٌ خصّته به الإدارة: لا تُنزله باقة. */
    ownCap: number | null;
    /** ما يُدفع عن كلّ باقة، بمعرّفها. */
    offers: Record<string, PayOffer | PayBlocked>;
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
