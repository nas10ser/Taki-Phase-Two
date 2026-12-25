import { locationsText, subDay, type PayBlocked, type PayHow, type PayOffer } from './subscription';

/**
 * دفعُ اشتراك تاكي من الموقع (v17.46): ما يُقال قبل الدفع، وما يُقال بعد العودة من صفحة البوّابة.
 *
 * المتصفّحُ لا يحسب مبلغاً ولا يحكم بنجاح دفع: المبلغُ والمواعيدُ من القاعدة، والنتيجةُ ما قالته البوّابةُ لخادمنا.
 * وعنوانُ العودة رقمُ محاولةٍ لا أكثر — من كتبه بيده لا ينال به شيئاً.
 */

export type PayStatus = 'open' | 'applied' | 'review' | 'returned' | 'closed';

export interface PayLook {
    id: string;
    kind: 'package' | 'trial';
    /** بمفتاح تجربةٍ من البوّابة: لا مالَ وراءها. */
    test: boolean;
    status: PayStatus;
    total: number;
    /** صفحةُ البوّابة ما دامت تقبل الدفع. */
    url: string | null;
    pkg: { ar: string; en: string } | null;
    /** كيف أُضيفت إلى ما له. */
    how: PayHow | null;
    /** وصل دفعُه بعد انتهاء مدّته: عروضُه متوقّفةٌ حتى يعيدها بيده. */
    wasEnded: boolean;
    /** قالت البوّابةُ إن العمليّة لم تنجح. */
    failed: boolean;
    /** فتح بعدها صفحةً أخرى فأُلغيت. */
    replaced: boolean;
    startsAt: string | null;
    endsAt: string | null;
}

const UUID = /[?&]pay=([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?![0-9a-z-])/i;
/** رقمُ المحاولة من عنوان العودة. البوّابةُ تُلحق بالعنوان ما تشاء، فيُقرأ بشكله لا بقارئ العناوين. */
export const payIdFrom = (search: string): string | null => UUID.exec(search || '')?.[1].toLowerCase() ?? null;

const HOWS: PayHow[] = ['new', 'more', 'more_first', 'first', 'after'];
const STATUSES: PayStatus[] = ['open', 'applied', 'review', 'returned', 'closed'];
const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

export const parsePayLook = (raw: any): PayLook | null => {
    if (!raw || typeof raw !== 'object' || !text(raw.id) || !STATUSES.includes(raw.status)) return null;
    if (raw.kind !== 'package' && raw.kind !== 'trial') return null;
    const p = raw.package && typeof raw.package === 'object' ? raw.package : null;
    const url = text(raw.url);
    return {
        id: raw.id, kind: raw.kind, status: raw.status, test: raw.env === 'test',
        total: Number(raw.total) || 0,
        url: url && url.startsWith('https://') ? url : null,
        pkg: p ? { ar: text(p.ar) || text(p.en) || '', en: text(p.en) || text(p.ar) || '' } : null,
        how: HOWS.includes(raw.how) ? raw.how : null,
        wasEnded: raw.was_ended === true, failed: raw.failed === true, replaced: raw.replaced === true,
        startsAt: text(raw.starts_at), endsAt: text(raw.ends_at),
    };
};

export const isBlocked = (o: PayOffer | PayBlocked): o is PayBlocked => 'error' in o;

/** متى تبدأ هذه الدفعةُ ومتى تنتهي، ومعها ما يحدث لما بقي له. */
export const offerWhen = (o: PayOffer, isRTL: boolean): string => {
    const [from, to, until] = [subDay(o.startsAt, isRTL), subDay(o.endsAt, isRTL), subDay(o.until, isRTL)];
    switch (o.how) {
        case 'more':
            return isRTL ? `تُضاف أيامها إلى باقتك، فتنتهي في ${to}.` : `Its days are added to your package, which then ends on ${to}.`;
        case 'more_first':
            return isRTL
                ? `تُضاف أيامها إلى باقتك الجارية فتنتهي في ${to}، ثم تبدأ باقتك التالية وتنتهي في ${until}.`
                : `Its days are added to your current package, which then ends on ${to}. Your next package starts after it and ends on ${until}.`;
        case 'first':
            return isRTL
                ? `تبدأ فور وصول دفعك وتنتهي في ${to}، ثم تُكمل باقتك الحالية ما بقي منها حتى ${until}.`
                : `It starts as soon as your payment arrives and ends on ${to}. Your current package then continues with its remaining days until ${until}.`;
        case 'after':
            return isRTL
                ? `تبدأ في ${from} حين تنتهي باقتك الحالية، وتنتهي في ${to}.`
                : `It starts on ${from}, when your current package ends, and ends on ${to}.`;
        default:
            return isRTL ? `تبدأ فور وصول دفعك وتنتهي في ${to}.` : `It starts as soon as your payment arrives and ends on ${to}.`;
    }
};

/** سقفُ المواقع حين تبدأ باقةٌ أضيقُ ممّا له الآن — وفي غير ذلك لا شيء. `max` ما يصير له فعلاً: باقتُه، أو سقفُه الخاصّ إن كان أوسع. */
export const offerFewer = (o: PayOffer, max: number, now: number, isRTL: boolean): string | null => {
    if (max >= now || (o.how !== 'new' && o.how !== 'after')) return null;
    return isRTL
        ? `⚠️ وحين تبدأ يصير لمتجرك حتى ${locationsText(max, true)}، ويتوقف ما زاد على ذلك من عروضك.`
        : `⚠️ When it starts, your store can publish at up to ${locationsText(max, false)}, and deals beyond that are paused.`;
};

export interface PayOutcome { icon: string; title: string; body: string; done: boolean }

/** ما يقرؤه بعد عودته من صفحة البوّابة. و`done` تعني: لا جوابَ بعده يُنتظر، و`asking` أن السؤالَ جارٍ الآن. */
export const payOutcome = (look: PayLook, isRTL: boolean, asking = true): PayOutcome => {
    const L = (ar: string, en: string) => (isRTL ? ar : en);
    const name = look.pkg ? L(look.pkg.ar, look.pkg.en) : '';
    switch (look.status) {
        case 'applied': {
            const later = !!look.startsAt && Date.parse(look.startsAt) > Date.now() + 60_000;
            const over = !!look.endsAt && Date.parse(look.endsAt) <= Date.now(); // رابطٌ قديمٌ فُتح بعد انتهاء ما دفعه
            const more = look.how === 'more' || look.how === 'more_first';
            const to = look.endsAt ? subDay(look.endsAt, isRTL) : '';
            const from = look.startsAt ? subDay(look.startsAt, isRTL) : '';
            return {
                icon: '✅', done: true, title: L('وصل دفعك', 'Your payment arrived'),
                body: (over ? L(`وانتهت باقته «${name}» في ${to}.`, `Its package "${name}" ended on ${to}.`)
                    : more ? L(`أُضيفت أيامها إلى باقتك «${name}»، فتنتهي في ${to}.`, `Its days were added to your package "${name}", which now ends on ${to}.`)
                    : later
                    ? L(`باقتك «${name}» تبدأ في ${from} وتنتهي في ${to}.`, `Your package "${name}" starts on ${from} and ends on ${to}.`)
                    : L(`باقتك «${name}» سارية حتى ${to}.`, `Your package "${name}" is active until ${to}.`))
                    + (look.wasEnded && !over ? L(' وعروضك التي توقفت لا تعود وحدها: أعد تفعيل كل عرض من «عروضي» في لوحتك.', ' Your paused deals do not come back by themselves: turn each deal back on from the "Deals" tab of your dashboard.') : '')
                    + L(' وفاتورتك أسفل هذه الصفحة.', ' Your invoice is at the bottom of this page.'),
            };
        }
        case 'review':
            return {
                icon: '🕓', done: true, title: L('نراجع هذا الدفع', 'We are reviewing this payment'),
                body: L('لم تُفعَّل به باقة بعد. لا تدفع مرة ثانية: نراجعه وتصلك رسالة بالنتيجة.',
                    'It has not activated a package yet. Do not pay again: we are reviewing it, and a message will reach you with the result.'),
            };
        case 'returned':
            return {
                icon: '↩️', done: true, title: L('هذا المبلغ رُدّ إليك', 'This amount was returned to you'),
                body: L('لم تُفعَّل به باقة. اختر باقتك من جديد متى شئت.', 'It did not activate a package. You can choose a package again whenever you like.'),
            };
        case 'closed':
            return {
                icon: '✖️', done: true, title: L('لم يكتمل هذا الدفع', 'This payment was not completed'),
                body: L('لم تُفعَّل به باقة. اختر باقتك من جديد متى شئت، وإن سُحب المبلغ من حسابك البنكي فراسلنا من «اتصل بنا».',
                    'It did not activate a package. You can choose a package again whenever you like. If you see a charge in your bank account, write to us from “Contact us”.'),
            };
        default:
            if (look.failed) {
                return {
                    icon: '✖️', done: true, title: L('لم تنجح عملية الدفع', 'The payment did not go through'),
                    body: L('لم يصلنا مبلغ، ولم تُفعَّل به باقة. اختر باقتك وادفع من جديد، وإن سُحب المبلغ من حسابك البنكي فراسلنا من «اتصل بنا».',
                        'We received no amount, and it did not activate a package. Choose your package and pay again. If you see a charge in your bank account, write to us from “Contact us”.'),
                };
            }
            if (look.replaced) {
                return {
                    icon: '↪️', done: true, title: L('أُغلقت صفحة الدفع هذه', 'This payment page was closed'),
                    body: L('فتحت بعدها صفحة أخرى، فلا يُدفع من هذه. وإن كنت دفعت فيها فلا تدفع مرة ثانية: نسأل عنها بوابة الدفع، وتصلك رسالة حين يصل تأكيدها.',
                        'You opened another page after it, so this one no longer takes a payment. If you did pay on it, do not pay again: we ask the payment gateway about it, and a message will reach you once it is confirmed.'),
                };
            }
            return {
                icon: '⏳', done: false, title: L('لم يصلنا تأكيد الدفع بعد', 'We have not received the payment confirmation yet'),
                body: (asking
                    ? L('إن كنت دفعت فانتظر قليلاً: نسأل بوابة الدفع الآن.', 'If you have paid, wait a little: we are asking the payment gateway now.')
                    : L('إن كنت دفعت فلا تدفع مرة ثانية: نتابعه مع بوابة الدفع، وتصلك رسالة حين يصل تأكيده.', 'If you have paid, do not pay again: we keep following it with the payment gateway, and a message will reach you once it is confirmed.'))
                    + (look.url ? L(' وإن لم تدفع بعد فأكمل من هنا.', ' If you have not paid yet, continue from here.') : ''),
            };
    }
};
