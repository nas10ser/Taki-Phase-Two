/**
 * messageTemplates.ts — نصوصُ الرسائل التلقائيّة كما تُرسلها القاعدةُ حين لا يغيّرها المدير (v17.45)
 *
 * `MESSAGE_DEFAULTS` مرآةُ `taki_msg_defaults()` في القاعدة حرفاً بحرف، و`scripts/test-message-templates.js` يقارنهما.
 * ويُحفظ في `platform_settings.message_settings` ما غيّره المديرُ وحده: كانت الشاشةُ تحفظ النصوصَ كلَّها عند أيّ
 * تعديل، فلا يصل إلى أحدٍ أيُّ تحسينٍ لاحقٍ في نصٍّ لم يلمسه.
 */
export type MessageEvent =
    | 'sub_started' | 'sub_warning' | 'sub_renewal' | 'sub_expired' | 'sub_new' | 'sub_granted' | 'sub_renewed'
    | 'sub_payment' | 'sub_cancelled' | 'sub_cap' | 'sub_free' | 'booking_reminder';

export interface MessageTemplate {
    enabled: boolean;
    channels: { inapp: boolean; email: boolean };
    title_ar: string;
    body_ar: string;
    title_en: string;
    body_en: string;
    days_before?: number;
    minutes_before?: number;
    email_invoice?: boolean;
}

export type MessageSettings = Record<MessageEvent, MessageTemplate>;
/** ما في القاعدة: لكلّ رسالةٍ ما غُيّر فيها، وقد تحمل مفاتيحَ لا تعرفها هذه الشاشة. */
export type MessageOverrides = Record<string, Partial<MessageTemplate> | undefined>;

export const MESSAGE_DEFAULTS: MessageSettings = {
    sub_started: {
        enabled: true, channels: { inapp: true, email: false },
        title_ar: '🎁 بدأت فترتك المجانية',
        title_en: '🎁 Your free period has started',
        body_ar: 'أهلاً {store}! استخدام تاكي مجاني لك حتى {expires}، وبعدها يلزم الاشتراك لتبقى عروضك ظاهرة. {next}',
        body_en: 'Hi {store}! TAKI is free for you until {expires}. After that, a subscription is needed to keep your deals visible. {next}',
    },
    sub_warning: {
        enabled: true, channels: { inapp: true, email: false }, days_before: 3,
        title_ar: '⏳ اقترب موعد انتهاء {what}',
        title_en: '⏳ {what} ends soon',
        body_ar: 'موعد انتهاء {what}: {expires} ({when}). {next}',
        body_en: '{what} ends on {expires} ({when}). {next}',
    },
    sub_renewal: {
        enabled: true, channels: { inapp: true, email: false },
        title_ar: '🔁 موعد تجديد اشتراكك يقترب',
        title_en: '🔁 Your subscription renewal date is near',
        body_ar: 'موعد تجديد اشتراكك: {expires} ({when}). يتجدد تلقائياً، إلا إن كنت أوقفت تجديده فينتهي في ذلك اليوم. {next}',
        body_en: 'Your subscription is due to renew on {expires} ({when}). It renews automatically, unless you have already turned renewal off, in which case it ends that day. {next}',
    },
    sub_expired: {
        enabled: true, channels: { inapp: true, email: false },
        title_ar: '🔴 انتهاء {what}',
        title_en: '🔴 {what} has ended',
        body_ar: 'أُوقف ظهور عروضك ولم يُحذف منها شيء. {next}',
        body_en: 'Your deals are no longer visible; nothing was deleted. {next}',
    },
    sub_new: {
        enabled: true, channels: { inapp: true, email: true }, email_invoice: true,
        title_ar: '🎉 تم تفعيل اشتراكك',
        title_en: '🎉 Subscription activated',
        body_ar: 'أهلاً {store}! تم تفعيل اشتراكك ({plan}) بمبلغ {price} ر.س حتى {expires}. {next} تجد فاتورتك في صفحة الاشتراك ← «🧾 فواتيري». شكراً لثقتك في تاكي.',
        body_en: 'Hi {store}! Your subscription ({plan}) of SAR {price} is active until {expires}. {next} Your invoice is on the subscription page → "My invoices". Thank you for choosing TAKI.',
    },
    sub_granted: {
        enabled: true, channels: { inapp: true, email: false },
        title_ar: '✅ اشتراكك فعّال',
        title_en: '✅ Your subscription is active',
        body_ar: 'أهلاً {store}! اشتراكك ({plan}) فعّال حتى {expires}. {next} شكراً لثقتك في تاكي.',
        body_en: 'Hi {store}! Your subscription ({plan}) is active until {expires}. {next} Thank you for choosing TAKI.',
    },
    sub_renewed: {
        enabled: true, channels: { inapp: true, email: false },
        title_ar: '🔄 تم تجديد اشتراكك تلقائياً',
        title_en: '🔄 Your subscription auto-renewed',
        body_ar: 'تجدّد اشتراكك ({plan}) تلقائياً حتى {expires}. {next}',
        body_en: 'Your subscription ({plan}) renewed automatically until {expires}. {next}',
    },
    sub_payment: {
        enabled: true, channels: { inapp: true, email: true },
        title_ar: '⚠️ تعذّر تجديد اشتراكك',
        title_en: '⚠️ Your renewal payment did not go through',
        body_ar: 'لم يتمكن متجر التطبيقات من تحصيل قيمة تجديد اشتراكك ({plan}). حدّث وسيلة الدفع من صفحة الاشتراكات في إعدادات جوالك حتى لا ينتهي اشتراكك في {expires}.',
        body_en: 'The app store could not collect the renewal of your subscription ({plan}). Update your payment method on the subscriptions page in your phone settings so that it does not end on {expires}.',
    },
    sub_cancelled: {
        enabled: true, channels: { inapp: true, email: false },
        title_ar: '👋 تم إلغاء التجديد التلقائي',
        title_en: '👋 Auto-renew cancelled',
        body_ar: 'تم إلغاء التجديد التلقائي لاشتراكك بناءً على طلبك. يبقى اشتراكك فعالاً حتى {expires} ولن يُجدَّد تلقائياً.',
        body_en: 'Auto-renew was cancelled as requested. Your subscription stays active until {expires} and will not renew automatically.',
    },
    sub_cap: {
        enabled: true, channels: { inapp: true, email: false },
        title_ar: '📍 تغيّر سقف مواقعك',
        title_en: '📍 Your location limit has changed',
        body_ar: '{next}',
        body_en: '{next}',
    },
    sub_free: {
        enabled: true, channels: { inapp: true, email: false },
        title_ar: '🎉 تاكي مجاني لك الآن',
        title_en: '🎉 TAKI is free for you now',
        body_ar: 'أهلاً {store}! لا يلزمك اشتراك الآن. {next}',
        body_en: 'Hi {store}! No subscription is needed now. {next}',
    },
    booking_reminder: {
        enabled: true, channels: { inapp: true, email: false }, minutes_before: 15,
        title_ar: '⏰ باقٍ {minutes_text} على حجزك',
        title_en: '⏰ {minutes_text} left on your booking',
        body_ar: 'باقٍ {minutes_text} على انتهاء حجز {item}. {next}',
        body_en: '{minutes_text} left before your booking for {item} ends. {next}',
    },
};

export const MESSAGE_EVENTS = Object.keys(MESSAGE_DEFAULTS) as MessageEvent[];

const TEXTS = ['title_ar', 'body_ar', 'title_en', 'body_en'] as const;
const OTHERS = ['enabled', 'days_before', 'minutes_before', 'email_invoice'] as const;

/** المحفوظُ فوق الأصل — كما تفعل `taki_msg_setting` في القاعدة. */
export function mergeTemplates(saved: MessageOverrides | null | undefined): MessageSettings {
    const out = {} as MessageSettings;
    for (const key of MESSAGE_EVENTS) {
        const base = MESSAGE_DEFAULTS[key];
        const own = saved?.[key] ?? {};
        out[key] = { ...base, ...own, channels: { ...base.channels, ...(own.channels ?? {}) } };
    }
    return out;
}

/** ما يختلف عن الأصل وحده. والنصُّ الفارغُ رجوعٌ إلى الأصل: لا تُرسَل رسالةٌ بلا نصّ. */
export function changedOnly(settings: MessageSettings, saved?: MessageOverrides | null): MessageOverrides {
    const out: MessageOverrides = {};
    for (const [key, value] of Object.entries(saved ?? {})) if (!(key in MESSAGE_DEFAULTS)) out[key] = value;
    for (const key of MESSAGE_EVENTS) {
        const base = MESSAGE_DEFAULTS[key];
        const now = settings[key];
        const diff: Partial<MessageTemplate> = {};
        for (const field of TEXTS) if (now[field].trim() && now[field] !== base[field]) diff[field] = now[field];
        for (const field of OTHERS) if (now[field] !== base[field]) (diff as Record<string, unknown>)[field] = now[field];
        if (now.channels.inapp !== base.channels.inapp || now.channels.email !== base.channels.email) diff.channels = now.channels;
        if (Object.keys(diff).length) out[key] = diff;
    }
    return out;
}

/** هل غيّر المديرُ نصَّ هذه الرسالة؟ */
export const textsChanged = (key: MessageEvent, now: MessageTemplate): boolean =>
    TEXTS.some((field) => now[field] !== MESSAGE_DEFAULTS[key][field]);

/** النصوصُ الأصليّةُ وحدها — القنواتُ والتوقيتُ كما هي. */
export const originalTexts = (key: MessageEvent): Pick<MessageTemplate, typeof TEXTS[number]> => {
    const { title_ar, body_ar, title_en, body_en } = MESSAGE_DEFAULTS[key];
    return { title_ar, body_ar, title_en, body_en };
};

/** رموزٌ في النصّ لا تملؤها القاعدةُ في هذه الرسالة: تصل القارئَ بقوسيها. */
export const unknownTokens = (now: MessageTemplate, known: readonly string[]): string[] =>
    [...new Set(TEXTS.flatMap((field) => now[field].match(/\{[^{}\s]*\}/g) ?? []))].filter((token) => !known.includes(token));
