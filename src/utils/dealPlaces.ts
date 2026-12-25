/**
 * v17.45 — المواقعُ التي يُنشر فيها العرضُ الواحد: ما يُعرض للاختيار في نموذج العرض، وبأيّ معرّفٍ يُحفظ.
 *
 * كانت القائمةُ فروعَ المتجر المحفوظة ومواقعَ عروضه النشطة وحدها، والحفظُ يبني مواقعَ العرض منها. ففرعٌ غاب عنها —
 * لأن قائمةَ الفروع لم تصل، أو لأنه حُذف بعد النشر — كان يسقط من العرض عند حفظ أيّ تعديلٍ آخر، بلا كلمةٍ للتاجر.
 */
import type { DealLocation } from '../data/mock';
import { locKey } from './dealRenewal';

export interface LocationChip {
    key: string;
    label: string;
    /** فرعٌ محفوظٌ في `store_branches`. */
    branchId?: string;
    /** معرّفُ الموقع كما حُفظ في العرض الذي يُعدَّل — يسبق غيرَه، فلا يتبدّل معرّفُ موقعٍ لم يمسّه التاجر. */
    placeId?: string;
    locationId?: string | null;
    regionId?: string | null;
    cityId?: string | null;
    lat?: number;
    lng?: number;
}

/** المعرّفُ الذي يُختار به الموقعُ ويُحفظ به في العرض. */
export const chipId = (c: LocationChip): string => c.placeId || c.branchId || c.key;

/** مواقعُ المتجر، ومعها ما ينقصها من مواقع العرض الذي يُعدَّل (`places` بلا الموقع الأساسيّ). */
export const withDealPlaces = (chips: LocationChip[], places: DealLocation[]): LocationChip[] => {
    if (!places.length) return chips;
    const out = chips.map(c => ({ ...c }));
    for (const p of places) {
        const key = locKey(p.locationId, p.lat, p.lng);
        const same = out.find(c => c.branchId === p.id) || out.find(c => c.key === key);
        if (same) { same.placeId = same.placeId || p.id; continue; }
        out.push({
            key, placeId: p.id, label: p.name || '',
            locationId: p.locationId, regionId: p.region, cityId: p.city, lat: p.lat, lng: p.lng,
        });
    }
    return out;
};
