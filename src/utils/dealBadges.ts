/**
 * dealBadges — ما يُكتب على بطاقة العرض بعد سقوط النسبة المئويّة (v16.79)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **شارةٌ على كلّ بطاقة ليست شارة.** أوّلُ اقتراحٍ كان «حصري في تاكي» على
 *    كلّ عرض — وهو ضجيجٌ بصريٌّ لا يفرّق بين شيئين، ونقوعٌ في نفس فخّ
 *    `-40%` الذي خرجنا منه. فالشارةُ هنا **تُشتقّ من البيانات ولا يدّعيها
 *    التاجر**: باقةٌ إن كان المحتوى سطرين فأكثر، ولا شارةَ للمنتج المفرد.
 *
 * 🪤 وتُعدّ من **نقاط المحتوى وحدها** لا من النسخ: لو عدّت النسخَ لظهر برجرٌ
 *    بثلاثة أحجام وكأنّه باقةٌ من ثلاثة أصناف — وهما شيئان مختلفان تماماً.
 *
 * 🪤 والعددُ يُصاغ بـ`arCount` لا بيد: «٣ أصناف» و«صنفان» و«١١ صنفاً» ثلاثُ
 *    صيغٍ لا واحدة، وحارسُ الجمع يرفض عدداً مثبَّتاً في سلسلة.
 */
import type { Deal } from '../data/mock';
import { arCount, ITEMS } from './arPlural';

/** دون هذه الكمّية تُعدّ الندرةُ صادقةً فتظهر (قرارُ ناصر ٩ ديسمبر ٢٠٢٦). */
export const LOW_STOCK_AT = 10;

/** نقاطُ المحتوى بعد تنظيفِ الفارغ — المصدرُ الوحيد لعدّها. */
export const bundleLines = (deal: Pick<Deal, 'bundleItems'>): string[] =>
    (deal.bundleItems || []).map(s => (s || '').trim()).filter(Boolean);

/**
 * شارةُ الباقة. `null` للمنتج المفرد — فالمساحةُ تذهب للندرة بدل شارةٍ فارغة.
 */
export const bundleBadge = (deal: Pick<Deal, 'bundleItems'>, isRTL: boolean): string | null => {
    const n = bundleLines(deal).length;
    if (n < 2) return null;
    return isRTL ? `باقة · ${arCount(n, ITEMS)}` : `Bundle · ${n} items`;
};

/**
 * ندرةُ الكمّية. لا تظهر على اللامحدود ولا على ما نفد (لذاك نصُّه الخاصّ)،
 * ولا على كمّيةٍ وفيرة — «بقي ٤٠» ليست ندرةً، وإظهارُها يُدرّب على التجاهل.
 */
export const lowStockLabel = (
    deal: Pick<Deal, 'quantity'>, isRTL: boolean,
): string | null => {
    if (deal.quantity === 'unlimited') return null;
    const q = typeof deal.quantity === 'number' ? deal.quantity : 0;
    if (q <= 0 || q >= LOW_STOCK_AT) return null;
    return isRTL ? `بقي ${q}` : `${q} left`;
};
