import type { Deal } from '../data/mock';
import { dealPlaceKeys } from './dealRenewal';

/**
 * كم موقعاً يستعمله المتجر لو حُفظ هذا العرض — **بعدِّ القاعدة نفسِه** (v17.54).
 *
 * الحَكَمُ `enforce_seller_location_cap`: تجمع مواقعَ العروض النشطة **الأخرى** مع مواقع هذا العرض (الأساسيّ وفروعه)
 * وتقارن العددَ بسقف المتجر. وكان النموذجُ يعدّ العرضَ الذي يُعدَّل مع غيره، فصاحبُ سقفِ موقعٍ واحدٍ وعرضٍ واحدٍ يُقال له
 * «نقل المنتج لموقع جديد ممنوع» ويتعطّل زرُّ الحفظ، والقاعدةُ تقبله. ولا يعدّ فروعَ العروض، فيَقبل ما تردّه القاعدة.
 */

/** مواقعُ العروض النشطة، إلّا الذي بين يدي التاجر: ما يبقى مستعملاً ولو نُقل. */
export const otherPlaceKeys = (deals: Deal[], storeId: string | undefined, editingId: string | null): Set<string> =>
    new Set(deals.filter((d) => d.storeId === storeId && d.status === 'active' && d.id !== editingId).flatMap(dealPlaceKeys));

/** هل يردّ الخادمُ هذا الحفظَ لاكتمال المواقع؟ */
export const exceedsCap = (others: ReadonlySet<string>, mine: string[], cap: number): boolean =>
    new Set([...others, ...mine]).size > cap;

export interface PlaceState {
    /** المكانُ المختار الآن يتجاوز السقف. */
    full: boolean;
    /** مكانُ العرض المحفوظ ما زال مقبولاً: يُعرض الرجوعُ إليه. */
    canKeep: boolean;
    /** لم يطلب التاجرُ تغييرَه: يُعرض سطراً واحداً بلا خريطة. */
    shut: boolean;
}

/** حالُ موقع العرض في النموذج. `saved` مواقعُ العرض المحفوظ الذي يُعدَّل، أو `null` لعرضٍ جديد. */
export const placeState = ({ others, mine, saved, cap, admin, kept, live = false }: {
    others: ReadonlySet<string>; mine: string[]; saved: string[] | null; cap: number; admin: boolean; kept: boolean; live?: boolean;
}): PlaceState => {
    // عرضٌ قائمٌ باقٍ في مكانه: متجرٌ نزل سقفُه تحت مواقعه لا يُقال له إن مكانَ عرضه «ليس منها»، والقاعدةُ لا تسأل عمّا لم يُنقل.
    const full = !admin && !(live && kept) && exceedsCap(others, mine, cap);
    return { full, canKeep: !!saved && (admin || !exceedsCap(others, saved, cap)), shut: !!saved && kept && !full };
};
