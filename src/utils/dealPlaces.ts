/**
 * v17.45 — المواقعُ التي يُنشر فيها العرضُ الواحد: ما يُعرض للاختيار في نموذج العرض، وبأيّ معرّفٍ يُحفظ.
 *
 * كانت القائمةُ فروعَ المتجر المحفوظة ومواقعَ عروضه النشطة وحدها، والحفظُ يبني مواقعَ العرض منها. ففرعٌ غاب عنها —
 * لأن قائمةَ الفروع لم تصل، أو لأنه حُذف بعد النشر — كان يسقط من العرض عند حفظ أيّ تعديلٍ آخر، بلا كلمةٍ للتاجر.
 */
import { calculateDistance, CITIES, findNearestCity, type City, type DealLocation } from '../data/mock';
import { locKey } from './dealRenewal';
import type { LatLng } from './mapLink';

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
    link?: string | null;
}

/** المعرّفُ الذي يُختار به الموقعُ ويُحفظ به في العرض. */
export const chipId = (c: LocationChip): string => c.placeId || c.branchId || c.key;

/**
 * مواقعُ عرضٍ كما رُسمت حين فُتح، بأسمائها وأماكنها المحفوظةِ فيه (v17.54): ففرعٌ سمّاه التاجرُ أو نقله بعد نشر العرض
 * يُكتب اسمُه ومكانُه الجديدان مع أوّل حفظ، وصل قبل فتح النموذج أو بعده. ومكانُ الموقع الأساسيّ في أعمدة العرض نفسِه.
 */
export const placesAsStored = (drawn: DealLocation[] | undefined, stored: DealLocation[] | null | undefined): DealLocation[] | undefined =>
    drawn?.map((l) => {
        const s = stored?.find((x) => x.id === l.id);
        if (!s) return l;
        const as = { ...l, name: s.name ?? l.name };
        return l.id === 'primary' ? as : {
            ...as, locationId: s.locationId ?? l.locationId, lat: s.lat ?? l.lat, lng: s.lng ?? l.lng, region: s.region ?? l.region, city: s.city ?? l.city,
        };
    });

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
            locationId: p.locationId, regionId: p.region, cityId: p.city, lat: p.lat, lng: p.lng, link: p.googleMapsLink,
        });
    }
    return out;
};

/** بدايةُ الخريطة قبل أن يُعرف مكانُ المتجر. */
export const RIYADH: LatLng = [24.7136, 46.6753];

/** هل تقع النقطةُ في المدينة أو أطرافها؟ (من وسط الرياض إلى أطرافها نحوٌ من هذا، والدرعيةُ والخبرُ داخله من جارتيهما.) */
export const isNearCity = (city: City, lat: number, lng: number): boolean => calculateDistance(lat, lng, city.lat, city.lng) <= 40;

/** مدينةُ النقطة: التي اختارها صاحبُها إن كانت قريبةً منها، وإلّا فالأقربُ مركزاً. المسافةُ وحدها لا تفصل الرياضَ عن الدرعية. */
export const cityFor = (lat: number, lng: number, chosen?: string | null): City | undefined => {
    const mine = CITIES.find((c) => c.id === chosen);
    return mine && isNearCity(mine, lat, lng) ? mine : findNearestCity(lat, lng);
};

/** من أين يبدأ عرضٌ جديد: دبّوسُ المتجر، أو وسطُ مدينته. */
export const storeStart = (store: { lat?: number | null; lng?: number | null; cityId?: string | null } | null | undefined): { at: LatLng; city: City | undefined } => {
    if (store?.lat && store?.lng) return { at: [store.lat, store.lng], city: cityFor(store.lat, store.lng, store.cityId) };
    const home = CITIES.find((c) => c.id === store?.cityId);
    return home && home.id !== 'riyadh_city' ? { at: [home.lat, home.lng], city: home } : { at: RIYADH, city: cityFor(...RIYADH) };
};
