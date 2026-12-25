/**
 * باقةُ مواقع: سقفُ المواقع المختلفة التي تُعرض فيها عروضُ المتجر معاً، وسعرُها عن مدّتها كلِّها.
 * الكتالوجُ في القاعدة وحدها (`packageRepository`) ويحرّره المديرُ من «باقات المواقع والأسعار» — ولا نسخةَ منه
 * في الكود: نسخةٌ هنا كانت تُعرض للتاجر بأسعارٍ ليست أسعارَنا كلّما تعذّرت القراءة (v17.45).
 */
export interface LocationPackage {
    id: number;
    max: number;            // allowed distinct active locations
    price: number;          // SAR for one whole period of `durationDays` (before discount)
    discount: number;       // percent 0..100 off that price
    durationDays: number;   // billing period length (default 30 = monthly)
    ar: string;
    en: string;
    active: boolean;        // hidden from merchants when false
}

/** سعرُ المدّة بعد نسبة الباقة، بخانتين عشريّتين. */
export const effectivePrice = (p: { price: number; discount?: number }): number =>
    Math.max(0, Math.round((Number(p.price) || 0) * (1 - (Number(p.discount) || 0) / 100) * 100) / 100);
