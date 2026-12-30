/**
 * pickupWindow.ts — مهلةُ الاستلام بتاريخٍ ووقت (v17.57)
 * ═══════════════════════════════════════════════════════
 * أمرُ ناصر (٣٠ ديسمبر ٢٠٢٦): «ارفع سقف الاستلام واجعله يحدد بالساعات أو الأيام أو بالتاريخ والوقت بحيث
 * يصل أقصى حد للاستلام لمدة شهر». والسقفُ إعدادٌ على الخادم (`max_pickup_hours`) لا رقمٌ هنا.
 *
 * 🪤 الساعةُ ساعةُ المتجر: يُكتب الموعدُ ويُقرأ بتوقيت السعودية (ثابتٌ بلا توقيتٍ صيفيّ) أيّاً كان جهازُ القارئ.
 *    تاجرٌ مسافرٌ اختار الرابعةَ عصراً كان سيحفظ رابعةَ البلد الذي هو فيه.
 * 🪤 وآخرُ موعدٍ يُختار نهايةُ اليوم الذي يبلغه السقف، كما تفحصه القاعدة (`taki_pickup_until_last`): من اختار
 *    آخرَ يومٍ في التقويم لا يُردّ لأن ساعةَ «الآن» سبقت ما كتبه.
 */
import { arCount, enCount, DAYS, HOURS } from './arPlural';

export const HOUR_MS = 3_600_000;
/** أطولُ ما ينتظره `setTimeout` (24.8 يوماً): ما فوقه يُطلقه المتصفّحُ فوراً. */
export const LONGEST_TIMER = 2 ** 31 - 1;
const RIYADH_MS = 3 * HOUR_MS;

/**
 * المدّةُ كما تُقال: من يومين فأكثر بالأيّام، وما زاد عنها بالساعات («3 أيام» · «يومان و6 ساعات»).
 * كانت «72 ساعة» تُكتب كما هي لأن السقفَ ثلاثةُ أيّام، ومهلةُ شهرٍ «744 ساعة» رقمٌ لا يقرؤه أحد.
 * `gen` بعد حرف جرٍّ أو ظرف: «خلال يومين».
 */
export const windowLabel = (hours: number, isRTL: boolean, gen = false): string => {
    const say = (n: number, day: boolean): string => (isRTL
        ? arCount(n, day ? DAYS : HOURS, gen)
        : enCount(n, day ? 'day' : 'hour', day ? 'days' : 'hours'));
    const days = Math.floor(hours / 24), rest = hours - days * 24;
    if (days < 2) return say(hours, false);
    return rest ? `${say(days, true)}${isRTL ? ' و' : ' and '}${say(rest, false)}` : say(days, true);
};

/** موعدٌ بقي عليه أقلُّ من أقصر مهلةٍ لا يسري، فتعود الطلباتُ الجديدة إلى المدّة المعتادة: هكذا تقرؤه القاعدة. */
export const liveMoment = (until: number | null, minHours: number, now: number = Date.now()): number | null =>
    (until !== null && until >= now + minHours * HOUR_MS ? until : null);

/** «2027-01-02» و«16:30» بتوقيت السعودية ⇒ لحظتُهما، أو `null` لِما لا يُقرأ. */
export const riyadhMoment = (date: string, time: string): number | null => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
    const ms = Date.parse(`${date}T${time}:00+03:00`);
    return Number.isFinite(ms) && riyadhParts(ms).date === date ? ms : null;
};

export const riyadhParts = (ms: number): { date: string; time: string } => {
    const iso = new Date(ms + RIYADH_MS).toISOString();
    return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
};

/** آخرُ لحظةٍ يُقبل فيها موعد: نهايةُ اليوم الذي يبلغه السقفُ من الآن. */
export const lastPickupMoment = (now: number, maxHours: number): number =>
    riyadhMoment(riyadhParts(now + maxHours * HOUR_MS).date, '23:59') as number;

const inRiyadh = (isRTL: boolean, calendar: 'gregory' | 'islamic-umalqura', o: Intl.DateTimeFormatOptions, ms: number): string =>
    new Intl.DateTimeFormat(`${isRTL ? 'ar-SA' : 'en-US'}-u-ca-${calendar}-nu-latn`, { timeZone: 'Asia/Riyadh', ...o }).format(ms);

/** «الخميس 2 يناير 2027». والسنةُ تُقال حين تكون غيرَ سنة اليوم. */
export const dayLabel = (ms: number, isRTL: boolean, now: number = Date.now()): string => {
    const year = riyadhParts(ms).date.slice(0, 4) !== riyadhParts(now).date.slice(0, 4);
    const day = inRiyadh(isRTL, 'gregory', { weekday: 'long', day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) }, ms);
    return isRTL ? day.replace('،', '') : day;
};

/** «24 رجب 1448 هـ». */
export const hijriLabel = (ms: number, isRTL: boolean): string =>
    inRiyadh(isRTL, 'islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }, ms);

/** «الخميس 2 يناير 2027، الساعة 4:30 م». */
export const momentLabel = (ms: number, isRTL: boolean, now: number = Date.now()): string => {
    const time = inRiyadh(isRTL, 'gregory', { hour: 'numeric', minute: '2-digit', hour12: true }, ms);
    return `${dayLabel(ms, isRTL, now)}${isRTL ? '، الساعة ' : ' at '}${time}`;
};
