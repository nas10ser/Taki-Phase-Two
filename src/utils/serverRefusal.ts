/**
 * serverRefusal — رفضُ الخادم بلغة من يقرؤه (v17.41)
 * ═══════════════════════════════════════════════════════════════════════════
 * حرّاسُ القاعدة يكتبون السببَ بالعربيّة، والشاشاتُ كانت تلصقه كما وصل: فالإنجليزيُّ يقرأ جملةً لا
 * يفهمها، والعربيُّ يقرأ «Failed to fetch» أو «TAKI_PAID_NEEDS_REFUND»، ومن نفد نوعُه يُقال له
 * «تحقّق من اتصالك». هنا يصير الرفضُ جملةً بلغة القارئ — للطلب والمحادثة والحجز والمسابقات.
 * (حفظُ العروض ومواقعِ المتجر له مترجمُه: `publishError.ts`.)
 *
 * الترتيب: سببٌ معروف ⇐ جملةٌ من حرّاسنا ⇐ انقطاعُ الاتصال ⇐ «أعد المحاولة».
 *
 * 🪤 جملةٌ عربيّةٌ لا نعرفها لا تُخفى عن الإنجليزيّ ولا تُخترع لها ترجمة: يُقال له بلغته ما لم يتمّ،
 *    وتحته ردُّ تاكي كما كُتب، موسوماً بلغته (`arabicReply`).
 * 🪤 والجدولُ لا يتخلّف عن القاعدة بصمت: `scripts/test-reader-language.js` يقرأ كلَّ رفضٍ في نصّ
 *    القاعدة الحيّ وهجراتها يبلغ هذه الشاشات، ويُسقط البناءَ إن كان أحدُها بلا ترجمة.
 */
import { arCount, PIECES } from './arPlural';
import { minutesOrLongerGen } from './bookingHold';
import { arabicReply, isOurArabic } from './publishError';

type Pair = readonly [ar: string, en: string];

/** متجرٌ لا يستقبل الدفع: تقوله صفحةُ العرض قبل الحجز، ويقوله الرفضُ إن سبقه الحجز — نصٌّ واحد. */
export const STORE_NO_PAYMENT: Pair = [
    '⛔ هذا المتجر لم يحدّد طريقة الحساب بعد — تعذّر الحجز. جرّب لاحقاً أو تواصل مع المتجر.',
    '⛔ This store has not set its payment method yet — booking is unavailable. Try later or contact the store.',
];
export const STORE_CARD_ONLY: Pair = [
    '💳 هذا المتجر يستقبل الدفع بالبطاقة فقط — اختر الدفع الإلكتروني ثم أعد المحاولة.',
    '💳 This store accepts card payment only — choose online payment and try again.',
];

/**
 * ما ترفعه القاعدة ⇐ الإنجليزيّة، ومعها العربيّةُ حين يكون المرفوعُ رمزاً أو جملةً لا تخصّ القارئ.
 * وبلا عربيّةٍ يُعرض نصُّ القاعدة نفسُه، فلا نسختان لجملةٍ واحدة. و`$1` ما بين قوسي النمط.
 * 🪤 الأخصُّ قبل الأعمّ: أوّلُ نمطٍ يطابق هو الجواب.
 */
const KNOWN: ReadonlyArray<readonly [when: RegExp, en: string, ar?: string]> = [
    // ── الطلب ──
    [/يجب تسجيل الدخول/, 'Sign in first, then try again.'],
    [/لم يتم العثور على (?:الطلب|الحجز)/, 'This order was not found on your account.'],
    [/(?:الطلب|الحجز) مغلق بالفعل/, 'This order is already closed.'],
    [/الحجز مغلق ولا يمكن إلغاؤه/, 'This order is closed, so it can no longer be cancelled.'],
    [/الحجز ليس في حالة انتظار/, 'This order is no longer waiting to be confirmed.'],
    [/TAKI_PAID_NEEDS_REFUND/,
        'This order is already paid, so cancelling it goes through a refund on the order itself: the buyer uses “Request cancellation & refund”, the store uses “Approve cancelling & record the debt”.',
        'هذا الطلب مدفوع، فإلغاؤه يمرّ بردّ المال من الطلب نفسِه: المشتري من «طلب إلغاء واسترداد»، والمتجر من «أقرّ الإلغاء وسجّل الدَّين».'],
    [/اضغط «تأكيد استلام الطلب» أوّلاً/, 'Press “Confirm Receipt of Order” first — the waiting time starts from that moment.'],
    [/لم تمضِ المهلة بعد — واستلامُ الكود/, 'The waiting time is not over yet — but the buyer’s code works now, without waiting.'],
    [/لم يؤكّد التاجر استلام طلبك بعد/, 'The store has not confirmed your order yet.'],
    [/لم تمضِ المهلة بعد استلام المتجر للطلب/, 'The waiting time after the store confirmed your order is not over yet.'],
    [/لم يبدأ التاجر التوصيل بعد/, 'The store has not started the delivery yet.'],

    // ── المحادثة ──
    [/الرسالة يجب أن تكون بين ١ و ٥٠٠ حرف/, 'A message must be between 1 and 500 characters.'],
    [/ليست لديك صلاحية للكتابة على هذا الحجز/, 'You cannot write on this order.'],
    [/انتهى هذا الطلب — المحادثة للقراءة فقط/, 'This order has ended, so its conversation is read-only.'],
    [/المرفق (?:لا يخصّ هذا الطلب|غير موجود)/, 'The attached image could not be linked to this order. Attach it again.'],
    [/وصلت الحد الأقصى \(.*?\)\. اتصل بالطرف الآخر/, 'You have reached the message limit on this order. Contact the other party directly.'],
    [/لا يمكن إرسال رسالة في هذه المحادثة/, 'Messages cannot be sent in this conversation.'],
    [/تعذّر إرسال المزيد من الرسائل على هذا الطلب/, 'No more messages can be sent on this order — contact the other party directly.'],

    // ── الحجز: الخياراتُ والكمّية ──
    [/NEEDS_OPTIONS/,
        '⚠️ Please choose the required product options first, then try again.',
        '⚠️ اختر خيارات المنتج المطلوبة أولاً ثم أعد المحاولة.'],
    [/VARIANT_STOCK:([^:]*):(\d+)/,
        '“$1” is sold out — others booked it first (available now: $2)',
        'نفدت كمية «$1» — سبقك مشترون آخرون إليها (المتاح الآن: $2)'],
    [/نفدت كمية «(.+?)» — المتاح الآن بهذا الفرع: (\d+)/, 'Not enough “$1” left at this branch (available now: $2).'],
    [/نفدت كمية «(.+?)» — المتاح الآن: (\d+)/, 'Not enough “$1” left (available now: $2).'],
    [/نفد هذا النوع في الفرع المختار — المتاح الآن: (\d+)/, 'Not enough of this option left at the chosen branch (available now: $1).'],
    [/نفد هذا النوع في الفرع المختار — أوقف التاجر/, 'This option is sold out at the chosen branch — the store has paused it for now.'],
    [/نفد هذا النوع — أوقف التاجر/, 'This option is sold out — the store has paused it for now.'],
    [/نفدت الكمية في هذا الفرع — أوقف التاجر/, 'Sold out at this branch — the store has paused sales there for now.'],
    [/نفدت الكمية — أوقف التاجر/, 'Sold out — the store has paused sales for now.'],
    [/نفدت الكمية — سبقك مشترون آخرون إليها \(المتاح الآن: (\d+)\)/, 'Not enough left — others booked first (available now: $1).'],
    [/(?:نفدت كمية النوع المختار|نفد هذا النوع في الفرع المختار) — سبقك/, 'This option is sold out — others booked it first.'],
    [/نفدت كمية هذا الفرع — سبقك/, 'Sold out at this branch — others booked first.'],
    [/نفدت الكمية — سبقك/, 'Sold out — others booked first.'],
    [/العرض لم يعد موجوداً/, 'This deal no longer exists.'],
    [/DEAL_NOT_ACTIVE/,
        '⛔ This deal is no longer available — the merchant paused it or it ended. Refresh to see live deals.',
        '⛔ هذا العرض لم يعد متاحاً — أوقفه التاجر أو انتهى. حدّث الصفحة لترى العروض السارية.'],

    // ── الحجز: الوقت ──
    [/انتهى وقت هذا العرض/, 'This deal has ended.'],
    [/المحل مغلق الآن/, 'The store is closed now — you can book once it opens.'],
    [/هذا العرض متاح في أوقاتٍ محدّدة من اليوم/, 'This deal is available only at certain times of the day, and it is closed right now.'],

    // ── الحجز: المتجرُ والحساب ──
    // 🔴 متجرٌ موقوفٌ أو محذوف يرفض حارسُ الحجز (`taki_guard_booking_store_open`) الطلبَ عنده. وعلى خادمٍ لم تصله
    //    هجرةُ v17.41 يرفضه حارسُ **النشر** بجملةٍ مكتوبةٍ للتاجر («حسابك موقوف — لا يمكنك نشر عروض»)، فكان
    //    المشتري يقرأ أن حسابَه هو الموقوف. الرمزُ واحدٌ في الحالين.
    [/\bP00(?:18|22|35)\b/,
        '⛔ This store is not available right now.',
        '⛔ هذا المتجر غيرُ متاحٍ الآن.'],
    [/حسابك موقوف — تواصل مع إدارة تاكي/, 'Your account is suspended — contact TAKI.'],
    [/تم تعليق الحجز على حسابك حتى (.+?) بسبب إلغاءات متكررة/, 'Booking on your account is paused until $1 because of repeated cancellations.'],
    [/رقم الطلب يجب أن يكون أرقاماً فقط/, 'Your copy of TAKI is out of date — update it, then try again.'],
    [/TAKI_STORE_NO_PAYMENT/, STORE_NO_PAYMENT[1], STORE_NO_PAYMENT[0]],
    [/TAKI_STORE_CARD_ONLY/, STORE_CARD_ONLY[1], STORE_CARD_ONLY[0]],

    // ── الحجز: التوصيل (الرموزُ آليّة، v14.06) ──
    [/TAKI_DELIVERY_MIN_ORDER:([0-9.]+)/,
        '⛔ This store’s delivery minimum is $1 SAR — add more or choose pickup.',
        '⛔ الحد الأدنى لطلب التوصيل من هذا المتجر $1 ر.س — أضِف المزيد أو اختر الاستلام من المتجر.'],
    [/TAKI_DELIVERY_OUT_OF_ZONE/,
        '⛔ Your address is outside this store’s delivery area — choose pickup or update your address.',
        '⛔ عنوانك خارج نطاق التوصيل الذي حدّده هذا المتجر — اختر الاستلام من المتجر أو حدّث عنوانك.'],
    [/TAKI_DELIVERY_NO_ADDRESS/,
        '📍 No saved delivery address — add it in “Profile → Settings → Delivery addresses”, then retry.',
        '📍 لا يوجد عنوان توصيل محفوظ — أضِفه من «حسابي ← الإعدادات ← عناوين التوصيل» ثم أعد المحاولة.'],
    [/TAKI_DELIVERY_CARD_ONLY/,
        '💳 Delivery at this store is card-only — choose online payment and retry.',
        '💳 التوصيل لدى هذا المتجر بالبطاقة فقط — اختر الدفع الإلكتروني ثم أعد المحاولة.'],
    [/TAKI_DELIVERY_OFF/,
        '🚫 Delivery is not available for this deal right now — store pickup is.',
        '🚫 التوصيل غير متاح لهذا العرض الآن — والاستلام من المتجر متاح.'],

    // ── المسابقات ──
    [/أكمل رقم جوالك في حسابك أولاً/, 'Add your phone number to your account first, then enter.'],
    [/المسابقة غير موجودة/, 'This contest no longer exists.'],
    [/المسابقة غير مفعّلة/, 'This contest is not open right now.'],
    [/المسابقة لم تبدأ بعد/, 'This contest has not started yet.'],
    [/انتهت مدة المسابقة/, 'This contest has ended.'],
    [/هذه المسابقة مخصّصة للتجار/, 'This contest is for merchants only.'],
    [/هذه المسابقة مخصّصة للمشترين/, 'This contest is for buyers only.'],
    [/لقد شاركت في هذه المسابقة من قبل/, 'You have already entered this contest — one entry per person.'],

    // ── ما طال (v17.42) ──
    [/النصُّ أطولُ من المسموح \((\d+) حرف/, 'This text is too long ($1 characters at most) — shorten it and try again.'],
    [/البياناتُ أكبرُ من المسموح/, 'This is more than can be sent at once — shorten the text or the options, then try again.'],

    // ── الإغراق: نصُّه العربيُّ يختلف بالموضع، ورمزُه واحد ──
    [/وصلت الحد الأقصى لعدد الحجوزات خلال ساعة/, '⏳ You reached the most bookings allowed in one hour — this protects against automated use. Try again later.'],
    [/\bP0011\b/, '⏳ Too many attempts in a short time — wait a little, then try again.'],
];

const OFFLINE: Pair = ['لا اتصال بتاكي. تحقّق من الاتصال وأعد المحاولة.', 'No connection to TAKI. Check your connection and try again.'];
const AGAIN: Pair = ['أعد المحاولة بعد قليل.', 'Please try again shortly.'];

const parts = (err: unknown): { msg: string; raw: string } => {
    const e = (err && typeof err === 'object' ? err : { message: err }) as { code?: unknown; message?: unknown; hint?: unknown };
    const msg = String(e.message || '').trim();
    return { msg, raw: `${String(e.code || '')} ${msg} ${String(e.hint || '')}` };
};

const knownReason = (err: unknown, isRTL: boolean): string | null => {
    const { msg, raw } = parts(err);
    for (const [when, en, ar] of KNOWN) {
        const m = raw.match(when);
        if (!m) continue;
        const text = isRTL ? ar : en;
        return text ? text.replace(/\$(\d)/g, (_, i: string) => m[Number(i)] ?? '') : msg;
    }
    return null;
};

/** السببُ وحده، بلغة القارئ: لا يعود فارغاً، ولا يحمل نصّاً تقنيّاً. */
export const refusalReason = (err: unknown, isRTL: boolean): string => {
    const known = knownReason(err, isRTL);
    if (known) return known;
    const { msg } = parts(err);
    if (isOurArabic(msg)) return isRTL ? msg : arabicReply(msg);
    const why = /failed to fetch|networkerror|load failed|network request failed/i.test(msg) ? OFFLINE : AGAIN;
    return why[isRTL ? 0 : 1];
};

/** ما يُعرض حين لا يتمّ الفعل: **ما الذي لم يتمّ** بلغة القارئ دائماً، ثمّ السبب. */
export const refusalText = (err: unknown, isRTL: boolean, what: Pair): string =>
    `⚠️ ${what[isRTL ? 0 : 1]}\n\n${refusalReason(err, isRTL)}`;

/**
 * ما يقرؤه المشتري حين يُرفض حجزُه.
 * 🔴 v13.31 — حدودُ الحجز يرفعها `taki_enforce_booking_rules` برموزٍ آليّة، وكانت تصله كما هي
 *    («TAKI_REBOOK_LIMIT:2») داخل «تحقّق من اتصالك». ومعدودُها يُصاغ هنا لا في الجدول.
 */
export const bookingRefusalText = (err: unknown, isRTL: boolean): string => {
    const limit = parts(err).msg.match(/TAKI_(MAX_QTY|REBOOK_LIMIT|REBOOK_WAIT):(\d+)/);
    if (limit) {
        const n = Number(limit[2]);
        if (limit[1] === 'MAX_QTY') {
            return isRTL
                ? `⛔ الحد الأقصى ${arCount(n, PIECES)} في الطلب الواحد لهذا العرض — قلّل الكمية وأعد المحاولة.`
                : `⛔ Max ${n} per order for this deal — lower the quantity and try again.`;
        }
        if (limit[1] === 'REBOOK_LIMIT') {
            return isRTL
                ? `⛔ وصلت للحد المسموح (${n}) من الحجوزات على هذا العرض.`
                : `⛔ You reached the limit (${n}) of bookings on this deal.`;
        }
        return isRTL
            ? `⏳ لا يمكنك إعادة الحجز على هذا العرض إلا بعد ${minutesOrLongerGen(n, true)}.`
            : `⏳ You can rebook this deal in ${minutesOrLongerGen(n, false)}.`;
    }
    const known = knownReason(err, isRTL);
    // رمزُ البداية من عند الجملة إن حملته، وإلّا «⛔»: السببُ دائمٌ ولا تصلحه إعادةُ المحاولة.
    if (known) return /^[\p{L}\p{N}“«]/u.test(known) ? `⛔ ${known}` : known;
    return refusalText(err, isRTL, ['لم يكتمل تسجيل الحجز.', 'The booking was not saved.']);
};
