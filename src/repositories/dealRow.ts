import type { Deal } from '../data/mock';

/**
 * صفُّ العرض في جدوله، وما اختلف منه بين نسختين (v17.54).
 *
 * كان حفظُ عرضٍ قائمٍ يكتب صفَّه كلَّه إدراجاً فوقه، ولذلك ثمنان: ما تغيّر فيه منذ فُتح النموذج (سعرٌ من البوت، قطعٌ
 * سُلِّمت) يُمحى بما كان؛ والإدراجُ يوقظ حرّاسَ النشر كأنّه عرضٌ جديد، فيُرفض تعديلُ صورةٍ لسببٍ لم يلمسه التاجر.
 * ⇒ القائمُ يُكتب منه ما تغيّر وحده (`dealRepository.update`).
 */
/**
 * الكمّيةُ الأولى. 🪤 وصفرٌ في كلّ المواقع يُكتب ١: بصفرٍ يعدّ الخادمُ والبطاقةُ العرضَ «بلا كمّية»، فيبقى في الرئيسيّة ولا
 * يُحجز منه شيء. وبواحدٍ هو «نفد» كما أراد صاحبُه.
 */
const firstStock = (deal: Deal): number | null => {
    const n = deal.initialQuantity ?? deal.quantity;
    return n === 'unlimited' ? null : n === 0 ? 1 : n;
};

export const dealRow = (deal: Deal) => ({
    id: deal.id,
    store_id: deal.storeId,
    shop_name: deal.shopName,
    item_name: deal.itemName,
    category: deal.category,
    gender: deal.gender || 'all',
    size: deal.size || null,
    original_price: deal.originalPrice,
    discounted_price: deal.discountedPrice,
    discount_percentage: deal.discountPercentage,
    images: deal.images || [],
    description: deal.description || '',
    // لا يُكتب `bundle_items` (v16.87): حقلُه أُزيل من النموذج، والعمودُ باقٍ لما كُتب فيه من قبل.
    daily_windows: deal.dailyWindows ?? null,
    location_id: deal.locationId || null,
    google_maps_link: deal.googleMapsLink || null,
    map_lat: deal.mapLocation?.lat ?? null,
    map_lng: deal.mapLocation?.lng ?? null,
    // Denormalized region/city so the filter chain works for
    // deals whose location_id is a `custom_<ts>` (not in LOCATIONS).
    region: deal.region || null,
    city: deal.city || null,
    reliability_score: deal.reliabilityScore ?? 100,
    expires_in_minutes: deal.expiresInMinutes ?? 525600,
    expiry_type: deal.expiryType || null,
    expiry_date: deal.expiryDate || null,
    quantity: deal.quantity === 'unlimited' ? null : deal.quantity,
    is_unlimited: deal.quantity === 'unlimited',
    initial_quantity: firstStock(deal),
    status: deal.status,
    created_at: deal.createdAt || Date.now(),
    // v11.20 — scheduled launch (Coming Soon). null = launches immediately.
    starts_at: typeof deal.startsAt === 'number' ? deal.startsAt : null,
    // v12.28 — merchant booking limits (0/undefined = unlimited → NULL)
    max_per_booking: deal.maxPerBooking || null,
    max_bookings_per_buyer: deal.maxBookingsPerBuyer || null,
    rebook_cooldown_minutes: deal.rebookCooldownMinutes || null,
    // v12.48 — وسم الموسم (null = عرض عادي). نافذة الوسم يحرسها tr_deal_season.
    season_id: deal.seasonId || null,
    // v12.53 — اختيارات المنتج (أقسام/خيارات/كميات) — null = بلا اختيارات
    options: (deal.options && deal.options.length) ? deal.options : null,
    // v12.61 — نسخ المنتج بأسعار مختلفة (تجريبي) — null = بلا نسخ
    variants: (deal.variants && deal.variants.length) ? deal.variants : null,
    // v12.88 — رمز الكاشير (SKU) للمنتج الأساسي (رموز الأنواع/الإضافات داخل JSONB)
    pos_sku: (deal.posSku && deal.posSku.trim()) ? deal.posSku.trim() : null,
    // v12.91 — العرض الواحد في عدة مواقع (null = موقع واحد كالمعتاد)
    locations: (deal.locations && deal.locations.length > 1) ? deal.locations : null,
    loc_qty_mode: (deal.locations && deal.locations.length > 1) ? (deal.locQtyMode || 'per_location') : null
});

/** لا يكتبها حفظُ عرضٍ قائم: هويّتُه، وما تملكه القاعدة، وحالُه التي يُسأل عنها الخادم. */
const NOT_EDITED = new Set(['id', 'store_id', 'shop_name', 'reliability_score', 'status']);

/** الأعمدةُ التي تختلف بين نسختين من العرض، بقيمها في الثانية. */
export const changedColumns = (was: Deal, next: Deal): Partial<ReturnType<typeof dealRow>> => {
    const before: Record<string, unknown> = dealRow(was);
    return Object.fromEntries(Object.entries(dealRow(next))
        .filter(([key, value]) => !NOT_EDITED.has(key) && JSON.stringify(value) !== JSON.stringify(before[key])));
};
