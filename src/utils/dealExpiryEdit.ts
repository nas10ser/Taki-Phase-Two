/**
 * v17.47 — تعديلُ عرضٍ سارٍ لا يمسّ موعدَ انتهائه (بلاغُ ناصر ٢٥ ديسمبر ٢٠٢٦:
 * «لا يحتفظ بنفس التعديلات وانما يريد ان اعيد تحديد المده … اما في حال سريان
 * المنتج فلا تعدله»).
 *
 * كان كلُّ حفظٍ يكتب `createdAt` من الآن، فيبدأ العدُّ من جديد ولو لم يُغيَّر إلّا
 * صورة — ومن اختار «بالتاريخ» يُطلب منه التاريخُ ثانيةً لأن النموذج لا يستعيده.
 * القاعدةُ الآن: ما انتهى هو وحده ما يُسأل عنه.
 *   · الوقتُ باقٍ  ⇒ يبقى الموعدُ كما هو ولا يُسأل عنه.
 *   · الوقتُ انتهى ⇒ مدّةٌ جديدة، والعدُّ من لحظة الحفظ.
 *   · الكمّيةُ نفدت ⇒ كمّيةٌ جديدة، والموعدُ يبقى إن كان وقتُه باقياً.
 *
 * دوالُّ نقيّةٌ بلا React لتُختبر بالتنفيذ (`scripts/test-keep-deal-expiry.js`).
 */
import type { Deal } from '../data/mock';
import { dealExpiryTs, isDealExpiredByTime } from './helpers';
import { isDealSoldOut } from './dealAvailability';

const MINUTE = 60 * 1000;
/** افتراضُ `isDealExpiredByTime` نفسُه لصفٍّ قديمٍ بلا مدّة. */
const NO_SPAN_MINUTES = 120;

export type ExpiryType = NonNullable<Deal['expiryType']>;
/** ما يحدّد عمرَ العرض — يُكتب معاً أو يبقى معاً. */
export type DealSpan = Pick<Deal, 'createdAt' | 'startsAt' | 'expiresInMinutes' | 'expiryType' | 'expiryDate'>;

/** الوقتُ باقٍ؟ (وما لم يبدأ بعدُ باقٍ كذلك) — والكمّيةُ سؤالٌ آخر: `stockGap`. */
export const isSpanRunning = (deal: Deal): boolean => !isDealExpiredByTime(deal);

/**
 * هل غيّر التاجرُ موعدَ البدء؟ `start` هو الموعدُ في النموذج، أو لا شيء إن كانت
 * الجدولةُ مطفأة. المقارنةُ بالدقيقة لأن الحقل لا يحمل ما هو أدقّ منها.
 * 🪤 وعرضٌ انطلق يُفتح وجدولتُه مطفأة: ذاك ليس تغييراً، وإلّا مُحي موعدُ انطلاقه
 *    فحُسب عمرُه من يوم كتابته وانتهى قبل موعده.
 */
export const startChanged = (deal: Deal, start: number | undefined, now = Date.now()): boolean => {
    if (start === undefined) return (deal.startsAt ?? 0) > now;
    return deal.startsAt === undefined || Math.floor(deal.startsAt / MINUTE) !== Math.floor(start / MINUTE);
};

/**
 * عمرُ العرض بعد حفظٍ لم تُغيَّر فيه المدّة. وإن غُيّر موعدُ البدء وحده فالمدّةُ
 * بطولها من البدء الجديد، والمنتهي «بالتاريخ» يبقى على تاريخه.
 */
export const keepSpan = (deal: Deal, start: number | undefined, now = Date.now()): DealSpan => {
    const kept: DealSpan = {
        createdAt: deal.createdAt,
        startsAt: deal.startsAt,
        expiresInMinutes: deal.expiresInMinutes || NO_SPAN_MINUTES,
        expiryType: deal.expiryType,
        expiryDate: deal.expiryDate,
    };
    if (!startChanged(deal, start, now)) return kept;
    const begin = start ?? now;
    return {
        ...kept,
        createdAt: start === undefined ? now : deal.createdAt,
        startsAt: start,
        expiresInMinutes: deal.expiryType === 'date'
            ? Math.max(1, Math.floor((wholeMinute(dealExpiryTs({ ...deal, ...kept })) - begin) / MINUTE))
            : kept.expiresInMinutes,
    };
};

/** لحظةُ انتهاء العرض بعد هذا الحفظ. */
export const keptEndTs = (deal: Deal, start: number | undefined, now = Date.now()): number =>
    dealExpiryTs({ ...deal, ...keepSpan(deal, start, now) });

/**
 * الدقيقةُ التي اختارها التاجر: الحفظُ يُسقط كسرَ الدقيقة فيقع الموعدُ قبلها
 * بأقلّ من دقيقة، فيُعرض «٨:٥٩» لمن اختار «٩:٠٠». تُرفع إلى الدقيقة التالية،
 * وفسحةُ ثانيتين لمن وقع حفظُه على رأس الدقيقة.
 */
export const wholeMinute = (ts: number): number => Math.ceil((ts - 2000) / MINUTE) * MINUTE;

const pad = (n: number): string => String(n).padStart(2, '0');

/** «YYYY-MM-DD» هجريّاً كما يُعيده منتقي التاريخ — ظهرَ اليوم فلا يزحزحه توقيتُ الجهاز. */
export const hijriOf = (gregorian: string): string => {
    try {
        const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { year: 'numeric', month: '2-digit', day: '2-digit' })
            .formatToParts(new Date(`${gregorian}T12:00:00`));
        const of = (type: string) => parts.find(p => p.type === type)?.value || '';
        const [y, m, d] = [of('year'), of('month'), of('day')];
        return y && m && d ? `${y}-${m}-${d}` : '';
    } catch {
        return '';
    }
};

export interface ExpiryFields { type: ExpiryType; hours: string; days: string; date: string; hijri: string; time: string }

/**
 * ما يُعرض في حقول «نظام انتهاء العرض» لعرضٍ محفوظ. والتاريخُ الذي مضى لا يُعرض:
 * حقلٌ يحمل تاريخاً ميتاً يبدو معبّأً ثمّ يُرفض حفظُه.
 */
export const expiryFields = (deal: Deal): ExpiryFields => {
    const minutes = deal.expiresInMinutes || 0;
    // صفوفُ ما قبل v8.16 بلا نوع: أقلُّ من يومٍ ساعاتٌ، وغيرُه أيّام.
    const type: ExpiryType = deal.expiryType ?? (minutes >= 1440 ? 'duration' : 'hours');
    const fields: ExpiryFields = { type, hours: '', days: '', date: '', hijri: '', time: '23:59' };
    // مدّةٌ انتهت لا تُملأ: قيمتُها القديمةُ في الحقل تجعل ضغطةَ «حفظ» واحدةً تُعيد نشرَ العرض بلا قصد.
    if (!isSpanRunning(deal)) return fields;
    if (type === 'hours' && minutes) fields.hours = String(minutes / 60);
    if (type === 'duration' && minutes) fields.days = String(Math.ceil(minutes / 1440));
    if (type === 'date' && deal.expiryDate) {
        const end = new Date(wholeMinute(dealExpiryTs(deal)));
        fields.date = deal.expiryDate;
        fields.hijri = hijriOf(deal.expiryDate);
        fields.time = `${pad(end.getHours())}:${pad(end.getMinutes())}`;
    }
    return fields;
};

type Stock = number | 'unlimited';

/** كمّيةُ العرض كاملةً (المتاحُ والمحجوز) — ما يعرضه النموذج ويكتبه. */
export const fullStock = (deal: Deal): Stock =>
    deal.quantity === 'unlimited' ? 'unlimited' : (deal.onHand ?? deal.quantity);

/**
 * ما يُكتب من الكمّية بعد حفظٍ أُبقيت فيه المدّة. ما لم يلمسه التاجر (`next` هو
 * ما فُتح عليه النموذج) يُكتب كما هو **الآن** لا كما كان عند الفتح — وإلّا أعاد
 * حفظُ صورةٍ ما بيع أثناء الكتابة — وتبقى الكمّيةُ الأولى التي يُعيدها «تجديد».
 */
export const keptStock = (deal: Deal, opened: Stock | null, next: Stock): { quantity: Stock; initialQuantity: Stock } =>
    next === opened
        ? { quantity: fullStock(deal), initialQuantity: deal.initialQuantity ?? fullStock(deal) }
        : { quantity: next, initialQuantity: next };

/**
 * عرضٌ نفدت كمّيتُه يُحفظ بكمّيةٍ لا تُعيده إلى البيع: يُرجع عددَ المحجوز منها
 * (صفرٌ إن بيعت كلُّها)، أو `null` إن كانت الكمّيةُ الجديدة تكفي أو لم ينفد أصلاً.
 * و«نفد» الذي رفعه التاجرُ بيده ليس هنا: يُسأل عنه، ولا يُمنع به الحفظ.
 */
export const stockGap = (deal: Deal | null | undefined, next: Stock): number | null => {
    if (!deal || next === 'unlimited' || !isDealSoldOut({ ...deal, soldOut: false })) return null;
    const held = Math.max(0, (deal.onHand ?? 0) - (Number(deal.quantity) || 0));
    return next <= held ? held : null;
};

// ── ما يُقال للتاجر (نفسُ النصّ في السطر الظاهر وفي رسالة الرفض) ─────────────
export const endedWhileEditingText = (isRTL: boolean): string => (isRTL
    ? '⏰ انتهت مدة العرض وأنت تعدّله. حدّد مدة جديدة ثم احفظ.'
    : '⏰ This offer ended while you were editing it. Set a new duration, then save.');

export const stockGapText = (held: number, isRTL: boolean): string => {
    if (held > 0) {
        return isRTL
            ? `📦 كل ما بقي من هذا العرض محجوز (${held}). اكتب كمية أكبر من المحجوز ثم احفظ، ليعود إلى المشترين.`
            : `📦 Everything left of this offer is reserved (${held}). Enter more than the reserved amount, then save, to bring it back to buyers.`;
    }
    return isRTL
        ? '📦 نفدت كمية هذا العرض. اكتب الكمية الجديدة ثم احفظ، ليعود إلى المشترين.'
        : '📦 This offer is out of stock. Enter the new stock, then save, to bring it back to buyers.';
};

export const zeroStockText = (isRTL: boolean): string => (isRTL
    ? '📦 الكمية صفر. اكتب كمية أكبر، أو اختر «لامحدود».'
    : '📦 The stock is zero. Enter a higher number, or tick “Unlim”.');

export const backOnSaleAsk = (isRTL: boolean): string => (isRTL
    ? 'هذا العرض موسوم «نفد».\nهل عادت الكمية؟\n\n«موافق» يُعيده إلى البيع، و«إلغاء» يحفظ التعديل ويُبقيه «نفد».'
    : 'This offer is marked “Sold out”.\nIs it back in stock?\n\nOK puts it back on sale. Cancel saves your changes and keeps it sold out.');
