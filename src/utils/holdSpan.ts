/**
 * holdSpan.ts — المدّةُ بالساعة واليوم والشهر والسنة (v17.58)
 *
 * أمرُ ناصر (٣٠ ديسمبر ٢٠٢٦): «أضف لي بالأيام، وأعطني الصلاحية لأخلّيها إلى وقتٍ أريده، سواء شهر أو شهرين أو سنة أو
 * إلى ما أريد». والقاعدةُ تحفظ ساعات، والشهرُ هنا ثلاثون يوماً والسنةُ 365: مدّةٌ واحدة أيّاً كان يومُ الحجز.
 */
import { arCount, DAYS, enCount, MONTHS, YEARS } from './arPlural';
import { windowLabel } from './pickupWindow';

export type SpanUnit = 'hour' | 'day' | 'month' | 'year';
export const SPAN_HOURS: Record<SpanUnit, number> = { hour: 1, day: 24, month: 720, year: 8760 };

/** أكبرُ وحدةٍ تُكتب بها المدّةُ عدداً صحيحاً. */
export const spanUnit = (hours: number): SpanUnit =>
    (['year', 'month', 'day'] as const).find((u) => hours > 0 && hours % SPAN_HOURS[u] === 0) ?? 'hour';

/** «0.7 شهر» واحدٌ وعشرون يوماً تماماً: الضربُ العشريّ يُخرجها ناقصةً جزءاً لا يُرى. */
export const spanToHours = (n: number, unit: SpanUnit): number =>
    (unit === 'hour' ? n : Math.round(n * SPAN_HOURS[unit] * 1e6) / 1e6);

/** وسطَ الجملة: «شهرين» · «5 سنوات» لما كان أشهراً أو سنين كاملة من شهرين فأكثر (لا «1825 يوماً»)، وما عداه بأيّامه وساعاته. */
export const spanLabel = (hours: number, isRTL: boolean, gen = false): string => {
    const days = hours / 24;
    const [n, ar, one, many] = days % 365 === 0 ? [days / 365, YEARS, 'year', 'years'] as const : [days / 30, MONTHS, 'month', 'months'] as const;
    if (days < 60 || !Number.isInteger(n)) return windowLabel(hours, isRTL, gen);
    return isRTL ? arCount(n, ar, gen) : enCount(n, one, many);
};

/** «أسبوع» · «شهر» · «3 أشهر» · «سنة» حين يكون للمدّة اسم، وإلّا فأيّامُها. */
export const spanName = (days: number, isRTL: boolean): string => {
    // 31: سقفُ «شهرٍ» كما وضعته هجرةُ v17.57
    const named: Record<number, [string, string]> = { 7: ['أسبوع', 'One week'], 14: ['أسبوعان', 'Two weeks'], 30: ['شهر', 'One month'], 31: ['شهر', 'One month'], 365: ['سنة', 'One year'] };
    if (named[days]) return named[days][isRTL ? 0 : 1];
    const [n, ar, one, many] = days % 365 === 0 ? [days / 365, YEARS, 'year', 'years'] as const
        : days % 30 === 0 ? [days / 30, MONTHS, 'month', 'months'] as const : [days, DAYS, 'day', 'days'] as const;
    if (isRTL) return arCount(n, ar);
    const en = enCount(n, one, many);
    return en.charAt(0).toUpperCase() + en.slice(1);
};
