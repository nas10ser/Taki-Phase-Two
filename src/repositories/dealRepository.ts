import { Deal, DealOptionGroup } from '../data/mock';
import { supabase } from '../services/supabaseClient';
import { logger } from '../utils/logger';
import { withTimeout } from '../utils/helpers';
import { hydrateRatingsFor, ratingsHeld } from './ratingsHydrator';
import { askedNow, type DealAnswer } from '../utils/dealAnswers';
import { changedColumns, dealRow } from './dealRow';
import { ranOut, withLiveStock, type OpenHold } from '../utils/dealLiveStock';
import { clearSoldOut } from '../utils/dealRenewal';

/**
 * v16.24 — ترطيبُ التقييمات **مسارٌ واحد** في `ratingsHydrator.ts`: نسختان من التحويل نفسِه انحرفتا مرّة،
 * وكانت الصفوفُ نفسُها تُنزَّل مرّتين في فتحةِ صفحة متجر.
 */
const hydrateRatings = async (deals: Deal[]): Promise<Deal[]> => {
    if (deals.length === 0) return deals;
    const byDeal = await hydrateRatingsFor(deals.map(d => d.id));
    for (const d of deals) d.ratings = (byDeal[d.id] || []) as any;
    return deals;
};

/** قائمةٌ من عمود JSON كما تُرسم: ما ليس كائناً يُسقط — صنفٌ فارغٌ في عرضٍ واحد كان يُسقط القائمةَ لكلّ زائر (v17.44). */
const rowsOf = <T>(v: unknown): T[] | undefined =>
    Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') as T[] : undefined;

/** حجم صفحة الواجهة الافتراضي — يملأ عدة شاشات دون إثقال أول رسمة. */
export const DEALS_PAGE_SIZE = 30;
/** أكثرُ ما يعيده الخادمُ من صفوفٍ في جوابٍ واحد: جوابٌ بهذا العدد قد تكون له بقيّة. */
const ROWS_PER_ANSWER = 1000;


// ─────────────────────────────────────────────────────────────────────────────
// v13.24 — محرك التصفّح التجاري (browse)
//
// المشكلة التي يحلّها: بعد ترقيم v13.22 صارت `deals` **نافذة** من ٣٠ عرضاً،
// بينما الترشيح والترتيب بقيا في المتصفح على تلك النافذة. عملياً:
//   • «الأقل سعراً» كانت ترتّب أرخص ٣٠ محمَّلاً، لا أرخص الكتالوج.
//   • فلترة مدينة صغيرة تعطي «لا نتائج» رغم وجود آلاف العروض فيها.
//   • العدّاد أعلى الصفحة يعرض حجم النافذة لا عدد المنتجات الحقيقي.
// الحل: نداء واحد `browse_deals` يفعل كل شيء على القاعدة (ترشيح + ترتيب +
// بحث + عدّ + مؤشّر keyset) — فما تراه الواجهة هو ما في القاعدة حرفياً.
// ─────────────────────────────────────────────────────────────────────────────

// v16.79 — `demand` (الأكثر طلباً · bookings_count) و`ending` (ينتهي قريباً ·
// مفتاحٌ يجمع الوقتَ والكمّيةَ دون عشرة). و`discount` يبقى في النوع لأن
// القاعدةَ ما زالت تقبله وتُعامله كـ«الأحدث» — فعميلٌ قديمٌ لا ينكسر.
export type BrowseSort = 'new' | 'price' | 'demand' | 'ending' | 'discount' | 'reliability' | 'best' | 'soon';

/** مؤشّر keyset مُعمَّم: قيمة مفتاح الترتيب + مُعرّف الفاصل الحاسم. */
export interface BrowseCursor { key: number; id: string; }

export interface BrowseParams {
    query?: string | null;
    category?: string | null;
    gender?: string | null;
    region?: string | null;
    city?: string | null;
    mall?: string | null;
    storeId?: string | null;
    seasonId?: string | null;
    sort?: BrowseSort;
    // v16.86 — `ending` وضعٌ لا فرزٌ: يُرشّح على القاعدة بالإلحاح نفسِه.
    mode?: 'live' | 'coming_soon' | 'ending';
    openNow?: boolean;
    verified?: boolean;
    /** التجار الذين حظرهم المشتري — يُستبعدون على القاعدة لا في المتصفح. */
    blocked?: string[] | null;
    /** استبعاد عروض ظهرت في نداء سابق (يُستخدم للتوسّع التدريجي في الأشرطة). */
    excludeIds?: string[] | null;
    cursor?: BrowseCursor | null;
    limit?: number;
}

export interface BrowseResult {
    deals: Deal[];
    /** عدد المطابقات الكلي في القاعدة — لا عدد المُحمّل. مسقوف بـ5000. */
    total: number;
    /** true = المطابقات تتجاوز السقف، فيُعرض «+5000». */
    totalCapped: boolean;
    hasMore: boolean;
    cursor: BrowseCursor | null;
}

const EMPTY_BROWSE: BrowseResult = { deals: [], total: 0, totalCapped: false, hasMore: false, cursor: null };

/**
 * أعمدة العرض التي تحتاجها الواجهة.
 *
 * v13.24 — استبدلت `select('*')`. القاعدة صار فيها ثلاثة أعمدة بحث **مُولَّدة**
 * (`search_vec` و`name_norm` و`loc_keys`) تخدم الفهارس ولا تعني الواجهة في شيء؛
 * لو بقي `*` لانتقل متجه البحث الكامل لكل عرض عبر شبكة الجوال بلا فائدة.
 * `browse_deals` تُسقطها من جهة الخادم أصلاً، وهذه القائمة تفعل الشيء نفسه
 * للمسارات المباشرة.
 *
 * ⚠️ عند إضافة عمود جديد لجدول `deals`: أضفه هنا وفي `mapRowToDeal` معاً.
 */
export const DEAL_SELECT = [
    'id', 'store_id', 'shop_name', 'item_name', 'category', 'gender', 'size',
    'original_price', 'discounted_price', 'discount_percentage', 'images', 'description',
    'daily_windows',
    'location_id', 'custom_location_name', 'google_maps_link', 'map_lat', 'map_lng',
    'reliability_score', 'expires_in_minutes', 'quantity', 'is_unlimited', 'initial_quantity',
    'on_hand', 'sold_out',
    'prep_time', 'status', 'created_at', 'expiry_hijri', 'expiry_gregorian', 'updated_at',
    'city', 'region', 'expiry_type', 'expiry_date', 'views', 'clicks', 'starts_at',
    'coming_soon_notified_at', 'subscription_frozen', 'source', 'max_per_booking',
    'max_bookings_per_buyer', 'rebook_cooldown_minutes', 'season_id', 'options', 'variants',
    'pos_sku', 'locations', 'loc_qty_mode', 'auth_real_count', 'auth_fake_count',
    'rating_avg', 'rating_count', 'bookings_count',
].join(',');

/** عرضٌ مرتبط بفرع محدد + مسافته عن المستخدم (صفحة «حولي»). */
export interface NearbyDeal extends Deal {
    distance: number;
    lat: number;
    lng: number;
    /** مفتاح فريد للفرع: `<dealId>__<branchId>` — العرض الواحد قد يظهر لفروعه. */
    _key: string;
    _bId?: string;
    _bLocId?: string | null;
    _bName?: string;
    _bRegion?: string;
    _bCity?: string;
}

export interface NearbyParams {
    lat: number;
    lng: number;
    /** 0 = بلا حد مسافة. */
    radiusKm?: number;
    query?: string | null;
    category?: string | null;
    region?: string | null;
    city?: string | null;
    locationId?: string | null;
    locType?: string | null;
    openNow?: boolean;
    blocked?: string[] | null;
    cursor?: { dist: number; key: string } | null;
    limit?: number;
}

export interface NearbyResult {
    deals: NearbyDeal[];
    total: number;
    totalCapped: boolean;
    hasMore: boolean;
    cursor: { dist: number; key: string } | null;
}

/** سؤالُ الصفحة الأولى الذي لم يُجَب بعد — انظر الشرح فوق `getFeedPage`. */
let feedInFlight: Promise<DealAnswer> | null = null;

/** ما حُجز من عرضٍ ولم يُسلَّم بعد، بمكانه ونوعه — كما تعدّه القاعدةُ حين تطرحه ممّا يُكتب (`taki_open_holds`). */
const openHolds = async (dealId: string): Promise<OpenHold[]> => {
    const all: OpenHold[] = [];
    for (;;) {
        const { data, error } = await withTimeout(supabase.from('bookings').select('location_id, booked_quantity, selected_options')
            .eq('deal_id', dealId).in('status', ['pending', 'acknowledged']).order('barcode')
            .range(all.length, all.length + ROWS_PER_ANSWER - 1) as unknown as Promise<{ data: any[] | null; error: any }>, 25000);
        if (error) throw error;
        for (const b of data || []) {
            const types: Record<string, number> = {};
            for (const o of Array.isArray(b.selected_options) ? b.selected_options : []) {
                if (o?.g === '__variant__') types[o.c] = (types[o.c] ?? 0) + Math.max(1, Number(o.qty) || 1);
            }
            all.push({ place: b.location_id ?? null, n: Math.max(1, Number(b.booked_quantity) || 1), types });
        }
        if ((data?.length ?? 0) < ROWS_PER_ANSWER) return all;
    }
};

/**
 * حفظٌ أُرسل ولم يُعرف جوابُه: الصفُّ والحجوزاتُ كما قُرئت قبله. قد يكون وصل، فصار الصفُّ بأماكنه وأنواعه الجديدة
 * والمحجوزُ بمعرّفات القديمة، ومن أعاد الحفظَ من ذلك الصفّ طُرح محجوزُه مرّتين أو لم يُطرح (v17.54).
 */
const unheard = new Map<string, { live: Deal; holds: OpenHold[] }>();
/** أماكنُ العرض وأنواعُه دون أعدادها. */
const shelvesOf = (d: Deal) => JSON.stringify([d.locQtyMode ?? null, (d.variants ?? []).map((v) => v.id), (d.locations ?? []).map((l) => [l.id, l.name, l.lat, l.lng])]);

/** كتابةُ ما تغيّر في عرضٍ قائم — لا تُنادى إلّا من `update`. */
const writeChanged = async (next: Deal, was: Deal, status?: 'active' | 'paused', tried?: Deal): Promise<void> => {
    const parts = { ...changedColumns(was, next), ...(tried && changedColumns(was, tried)) }, first = tried && unheard.get(next.id);
    // وكمّيةُ عرضٍ من أجزاءٍ مجموعُها: تُحسب معها. (حجزٌ أُخذ قبل أن يُضاف فرعٌ ليس في خانةٍ منها، فمن غيّر المدّةَ وحدها نفد عرضُه.)
    const inParts = (d: Deal) => (d.locations?.length ?? 0) > 1 || !!d.variants?.length;
    if ('variants' in parts || 'locations' in parts || ('quantity' in parts && (inParts(was) || inParts(next)))) {
        // 🪤 كمّياتُ الأنواع والمواقع في عمودٍ واحدٍ مع أسعارها وأسمائها: تُقرأ من الخادم الآن. وذاكرةُ الصفحة قد
        //    يفوتها بيعٌ (اتّصالٌ انقطع)، فيعود ما بيع إلى البيع بتغيير سعر نوعٍ آخر.
        const [live, holds] = await Promise.all([withTimeout(dealRepository.rowById(next.id), 25000), openHolds(next.id)]);
        if (!live) throw new Error('DEAL_GONE');
        const from = first && shelvesOf(first.live) !== shelvesOf(live) ? first : { live, holds };
        [next, was] = [withLiveStock(next, was, from.live, from.holds), withLiveStock(was, was, from.live, from.holds)];
        unheard.set(next.id, from);
    }
    const changes: Record<string, unknown> = changedColumns(was, next), now: Record<string, unknown> = dealRow(next);
    if (tried) for (const c of Object.keys(changedColumns(was, tried))) changes[c] = now[c];
    if (status || !Object.keys(changes).length) {
        const { data, error } = await withTimeout(
            supabase.from('deals').select('status').eq('id', next.id).maybeSingle() as unknown as Promise<{ data: { status: string } | null; error: any }>,
            25000
        );
        if (error) throw error;
        if (!data || data.status === 'deleted') throw new Error('DEAL_GONE');
        if (status && data.status !== status) changes.status = status;
        if (!Object.keys(changes).length) return;
    }
    const { data, error } = await withTimeout(
        supabase.from('deals').update(changes).eq('id', next.id).neq('status', 'deleted').select('id, on_hand') as unknown as Promise<{ data: { id: string; on_hand: number | null }[] | null; error: any }>,
        25000
    );
    if (error) {
        console.error('❌ Deal update failed:', error.message);
        if (error.code && !first) unheard.delete(next.id);      // رفضٌ صريح: لم يُكتب شيء
        throw error;
    }
    if (!data?.length) throw new Error('DEAL_GONE');
    // 🪤 كتب «7» والمتاحُ الآن 7 من 10 والباقي محجوز: عمودُ الكمّية لم يتغيّر، فلا تراه القاعدةُ إعلاناً (`tr_stock_declare`)
    //    ويبقى الكاملُ 10. فيُقرأ ما صار، ويُعلَن العددُ بدالّته إن لم يصر هو الكامل.
    if (typeof changes.quantity === 'number' && typeof data[0].on_hand === 'number' && data[0].on_hand !== changes.quantity) {
        const { data: told, error: refused } = await withTimeout(
            supabase.rpc('merchant_set_stock', { p_deal_id: next.id, p_on_hand: changes.quantity }) as unknown as Promise<{ data: { ok?: boolean } | null; error: any }>, 25000);
        if (refused || told?.ok !== true) throw new Error('STOCK_NOT_SAVED');
    }
    unheard.delete(next.id);
    logger.log('✅ Deal updated:', next.id, Object.keys(changes).join());
};

export const dealRepository = {
    openHolds,
    /** محجوزُ عرضٍ نفد من الحجوزات نفسِها: قد يقول صفُّه أقلَّ منه (كُتب فيه دون المحجوز) أو أكثر. بلا قيمة: لم ينفد، أو تعذّر السؤال فيُؤخذ بما يقوله الصفّ. */
    heldIfOut: async (deal: Deal | null | undefined): Promise<OpenHold[] | undefined> =>
        (deal && ranOut(deal) ? openHolds(deal.id).catch(() => undefined) : undefined),
    /**
     * v13.26 — «حولي» على مستوى **الفرع** ومن الخادم.
     *
     * كانت الصفحة توسّع فروع العروض وتحسب المسافات في المتصفح على النافذة
     * المُحمّلة — أي أن «أقرب العروض إليك» كانت أقرب ما بين آخر ٣٠ عرضاً.
     * الآن القاعدة تقصّ الجوار بمرشّح صندوقي على فهرس الإحداثيات ثم تحسب
     * المسافة الدقيقة للناجين فقط، وترتّب بالأقرب مع ترقيم keyset.
     */
    browseNearby: async (p: NearbyParams): Promise<NearbyResult> => {
        const empty: NearbyResult = { deals: [], total: 0, totalCapped: false, hasMore: false, cursor: null };
        if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return empty;
        try {
            const { data, error } = await withTimeout(
                supabase.rpc('browse_nearby', {
                    p_lat: p.lat,
                    p_lng: p.lng,
                    p_radius_km: p.radiusKm ?? 0,
                    p_query: p.query?.trim() || null,
                    p_category: p.category && p.category !== 'all' ? p.category : null,
                    p_region: p.region || null,
                    p_city: p.city || null,
                    p_location_id: p.locationId || null,
                    p_loc_type: p.locType || null,
                    p_open_now: !!p.openNow,
                    p_blocked: (p.blocked && p.blocked.length) ? p.blocked : null,
                    p_limit: Math.max(1, Math.min(60, p.limit ?? DEALS_PAGE_SIZE)),
                    p_cursor_dist: p.cursor ? p.cursor.dist : null,
                    p_cursor_key: p.cursor ? p.cursor.key : null,
                }) as unknown as Promise<{ data: any; error: any }>,
                20000
            );
            if (error) throw error;
            const rows: any[] = Array.isArray(data?.rows) ? data.rows : [];
            const deals = rows.map(r => Object.assign(dealRepository.mapRowToDeal(r), {
                distance: Number(r.distance) || 0,
                lat: Number(r.lat) || 0,
                lng: Number(r.lng) || 0,
                _key: String(r._key),
                _bId: r._bId ?? undefined,
                _bLocId: r._bLocId ?? undefined,
                _bName: r._bName ?? undefined,
                _bRegion: r._bRegion ?? undefined,
                _bCity: r._bCity ?? undefined,
            }) as NearbyDeal);
            return {
                deals,
                total: Number(data?.total) || 0,
                totalCapped: !!data?.total_capped,
                hasMore: !!data?.has_more,
                cursor: (data?.has_more && data?.next_key != null && data?.next_dist != null)
                    ? { dist: Number(data.next_dist), key: String(data.next_key) }
                    : null,
            };
        } catch (e) {
            console.error('❌ browse_nearby failed:', e);
            return empty;
        }
    },

    /**
     * v13.24 — صفحة تصفّح/بحث كاملة من الخادم: نداء واحد يعيد العروض + العدد
     * الكلي + مؤشّر الصفحة التالية.
     *
     * لماذا نداء واحد: كل جولة شبكة إضافية تُضاف مباشرة لزمن ظهور الصفحة على
     * جوال المستخدم. العدّادات (التقييم/الأصالة) صارت مثبّتة على صف العرض
     * بـtriggers، فلا حاجة لجلب صفوف التقييمات ولا لنداء عدّ الأصالة.
     */
    browse: async (p: BrowseParams = {}): Promise<BrowseResult> => {
        try {
            const { data, error } = await withTimeout(
                supabase.rpc('browse_deals', {
                    p_query:      p.query?.trim() || null,
                    p_category:   p.category && p.category !== 'all' ? p.category : null,
                    p_gender:     p.gender && p.gender !== 'all' ? p.gender : null,
                    p_region:     p.region || null,
                    p_city:       p.city || null,
                    p_mall:       p.mall || null,
                    p_store_id:   p.storeId || null,
                    p_season_id:  p.seasonId || null,
                    p_sort:       p.sort || 'new',
                    p_mode:       p.mode || 'live',
                    p_open_now:   !!p.openNow,
                    p_verified:   !!p.verified,
                    p_cursor_key: p.cursor ? p.cursor.key : null,
                    p_cursor_id:  p.cursor ? p.cursor.id : null,
                    p_limit:      Math.max(1, Math.min(60, p.limit ?? DEALS_PAGE_SIZE)),
                    p_blocked:      (p.blocked && p.blocked.length) ? p.blocked : null,
                    p_exclude_ids:  (p.excludeIds && p.excludeIds.length) ? p.excludeIds : null,
                }) as unknown as Promise<{ data: any; error: any }>,
                20000
            );
            if (error) throw error;
            const rows: any[] = Array.isArray(data?.rows) ? data.rows : [];
            const nextKey = data?.next_key;
            const nextId  = data?.next_id;
            return {
                deals: rows.map(dealRepository.mapRowToDeal),
                total: Number(data?.total) || 0,
                totalCapped: !!data?.total_capped,
                hasMore: !!data?.has_more,
                cursor: (data?.has_more && nextId != null && nextKey != null)
                    ? { key: Number(nextKey), id: String(nextId) }
                    : null,
            };
        } catch (e) {
            console.error('❌ browse_deals failed:', e);
            return EMPTY_BROWSE;
        }
    },

    /**
     * v13.22 — صفحة من واجهة العروض بترقيم **keyset** (أسلوب التطبيقات الكبرى).
     *
     * لماذا keyset لا OFFSET: مع OFFSET تُجبَر القاعدة على عدّ وتخطّي كل الصفوف
     * السابقة، فتتباطأ الصفحة كلما تعمّق المستخدم (الصفحة ١٠٠ أبطأ ١٠٠ مرة من
     * الأولى). أما keyset فيسأل «أعطني ما بعد هذا العنصر» فيقفز الفهرس مباشرة —
     * زمن ثابت مهما بلغ عمق التمرير أو حجم الكتالوج.
     *
     * الترتيب `created_at DESC, id DESC` يطابق الفهرس `idx_deals_feed_keyset`
     * تماماً، و`id` فاصلٌ حاسم يمنع تكرار أو تخطّي عرض عند تساوي الطابع الزمني.
     */
    /**
     * 🔴 v16.15 — **نداءان متطابقان في اللحظة صفر، مقيسان على الإنتاج.**
     * `AppContext` يجلب الصفحةَ الأولى عند الإقلاع، و`Home` ينادي
     * `refreshDeals()` عند التركيب — فيخرج الاستعلامُ نفسُه **مرّتين**
     * (قِيس: `startTime` صفر لكليهما، و**٤٠٬٦٣٦ بايتاً** للنداء الواحد).
     * أي أن كلَّ زائرٍ كان يدفع ثمانين كيلوبايتاً نصفُها مُهدَر، في أحرج
     * لحظةٍ في عمر الصفحة ومن نواةٍ واحدةٍ على الخادم.
     *
     * ⇒ **مشاركةُ الطلب الطائر** لا نافذةٌ زمنيّة: النداءُ الثاني يستلم
     *   **نفسَ الوعد** ما دام الأوّل لم يُحسم. فلا شيءَ يُتخطّى ولا يتأخّر
     *   جوابٌ واحد — يسقط الطلبُ الزائد وحده.
     * 🪤 ويُمسح في `finally` — وإلّا صارت هذه ذاكرةً تُقدّم جواباً
     *    قديماً أبداً، وهو عيبٌ أسوأ من الطلب المُكرَّر.
     */
    getFeedPage: (): Promise<DealAnswer> => {
        feedInFlight ??= dealRepository._feedPage().finally(() => { feedInFlight = null; });
        return feedInFlight;
    },

    /** التنفيذُ الفعليُّ لصفحة الواجهة — لا يُنادى إلّا من `getFeedPage`. */
    _feedPage: async (): Promise<DealAnswer> => {
        const asked = askedNow();
        try {
            const { data, error } = await supabase.from('deals').select(DEAL_SELECT).neq('status', 'deleted')
                .order('created_at', { ascending: false })
                .order('id', { ascending: false })
                .limit(DEALS_PAGE_SIZE + 1);           // +1 لمعرفة وجود المزيد بلا عدّ إضافي
            if (error) throw error;
            const rows = data || [];
            const page = rows.slice(0, DEALS_PAGE_SIZE).map(dealRepository.mapRowToDeal);
            await hydrateRatings(page);
            return { ok: true, deals: page, asked, hasMore: rows.length > DEALS_PAGE_SIZE };
        } catch (e) {
            console.error('❌ Deal feed page fetch failed:', e);
            return { ok: false, deals: [], asked, hasMore: false };
        }
    },

    /**
     * v13.22 — كل عروض متجر واحد (لوحة التاجر + صفحة المتجر).
     * كانت هاتان الصفحتان تُرشّحان المصفوفة العامة، فمع الترقيم كانتا سترى ما
     * حُمّل في النافذة فقط. الاستعلام الموجّه يضمن اكتمالها دائماً — وهو أسرع
     * أصلاً (فهرس `idx_deals_store_created`).
     */
    getByStore: async (storeId: string): Promise<DealAnswer> => {
        const asked = askedNow();
        try {
            const { data, error } = await supabase
                .from('deals').select(DEAL_SELECT)
                .eq('store_id', storeId)
                .neq('status', 'deleted')
                .order('created_at', { ascending: false });
            if (error) throw error;
            const list = (data || []).map(dealRepository.mapRowToDeal);
            await hydrateRatings(list);
            return { ok: true, deals: list, asked, hasMore: list.length >= ROWS_PER_ANSWER, unrated: list.some(d => (d.ratingCount || 0) > 0 && !ratingsHeld(d.id)) };
        } catch (e) {
            console.error('❌ Store deals fetch failed:', e);
            return { ok: false, deals: [], asked, hasMore: false };
        }
    },

    /** `undefined` = لا عرضَ بهذا المعرّف. وما تعذّر يُرمى: صمتُ الخادم ليس «غير موجود» (v17.54). */
    getById: async (id: string): Promise<Deal | undefined> => {
        return dealRepository.rowById(id);
    },
    /** العرضُ ومعه تقييماتُه (نسخةٌ: ما أُعطي قد يكون مرسوماً). 🪤 وقد يطول سؤالُها أو يتعذّر، فلا ينتظره ظهورُ العرض. */
    rated: async (deal: Deal): Promise<Deal> => (await hydrateRatings([{ ...deal }]))[0],
    /** العرضُ كما هو في الجدول الآن، بلا تقييماته. */
    rowById: async (id: string): Promise<Deal | undefined> => {
        const { data, error } = await supabase.from('deals').select(DEAL_SELECT).eq('id', id).maybeSingle();
        if (error) throw error;
        return data ? dealRepository.mapRowToDeal(data) : undefined;
    },

    /**
     * v14.63 — جلب عروضٍ بمعرّفاتها. صفحةُ «المفضلة» تحتاجها لأن `deals` في
     * السياق **نافذةٌ مرقّمة** (keyset): مفضلةٌ قديمة خارج النافذة لا تظهر
     * أبداً لو اكتفينا بترشيح المصفوفة — وهو نفس الفخّ الموثّق في
     * صفحات المتجر والروابط المباشرة. القطع على ١٠٠ لأن `.in()` تذهب في سطر
     * العنوان وله حدّ طول.
     */
    getByIds: async (ids: string[]): Promise<DealAnswer> => {
        const asked = askedNow();
        const CHUNK = 100;
        const out: Deal[] = [];
        try {
            for (let i = 0; i < ids.length; i += CHUNK) {
                const { data, error } = await supabase
                    .from('deals').select(DEAL_SELECT)
                    .in('id', ids.slice(i, i + CHUNK))
                    .neq('status', 'deleted');   // الحذف عندنا «ناعم» — لولا هذا لظهر المحذوف في المفضلة
                if (error) throw error;
                out.push(...(data || []).map(dealRepository.mapRowToDeal));
            }
            return { ok: true, deals: out, asked, hasMore: false };
        } catch (e) {
            console.error('❌ Deals fetch by ids failed:', e);
            return { ok: false, deals: out, asked, hasMore: false };   // ما وصل يُعرض — لا شاشة فارغة بسبب قطعةٍ واحدة
        }
    },

    /** عرضٌ جديد. ومعرّفُه من النموذج: إعادةُ المحاولة بعد انقطاعٍ تكتب الصفَّ نفسَه ولا تكرّره. */
    save: async (deal: Deal): Promise<void> => {
        const dbDeal: Record<string, any> = dealRow(deal);

        // Internal 25s ceiling per attempt. The deal triggers
        // (handle_deal_smart_notifications + tr_enforce_location_cap +
        // tr_guard_deal_publish) plus AP-NE1 RTT can take a few seconds
        // on healthy 4G, but anything past 25s means the request is hung
        // (commonly: Supabase JS auth-refresh inTabLock on backgrounded
        // iOS Safari). Surfacing fast lets the caller try again instead
        // of holding the spinner against an outer 40s wall.
        let { error } = await withTimeout(
            supabase.from('deals').upsert(dbDeal) as unknown as Promise<{ error: any }>,
            25000
        );
        // Tolerate the case where the deals table is on an older schema that
        // hasn't yet picked up the expiry_type / expiry_date columns
        // (migration v8.16). Drop the new fields and retry once so the user
        // can still publish — the values will start sticking the moment the
        // migration runs, without forcing a hard release coupling.
        if (error && /expiry_(type|date)/i.test(error.message || '')) {
            const { expiry_type, expiry_date, ...legacyDeal } = dbDeal;
            const retry = await withTimeout(
                supabase.from('deals').upsert(legacyDeal) as unknown as Promise<{ error: any }>,
                25000
            );
            error = retry.error;
        }
        // Same tolerance if the region/city columns don't exist yet.
        if (error && /column "(region|city)"/i.test(error.message || '')) {
            const { region, city, ...noGeo } = dbDeal;
            const retry = await withTimeout(
                supabase.from('deals').upsert(noGeo) as unknown as Promise<{ error: any }>,
                25000
            );
            error = retry.error;
        }
        // v11.20 — same forward-compat trick for starts_at (Coming Soon).
        // If the migration hasn't yet landed in the target DB, drop the field
        // and retry so the merchant can still publish (without scheduling).
        if (error && /starts_at/i.test(error.message || '')) {
            const { starts_at, ...noStart } = dbDeal;
            const retry = await withTimeout(
                supabase.from('deals').upsert(noStart) as unknown as Promise<{ error: any }>,
                25000
            );
            error = retry.error;
        }
        if (error) {
            console.error('❌ Remote deal upsert failed:', error.message);
            throw error;
        }
        logger.log('✅ Deal saved to remote:', deal.id);
    },

    /**
     * عرضٌ قائم: يُكتب ما اختلف بين `was` و`next` وحده (`dealRow.ts`). `status` حالٌ طلبها التاجر، وبدونها تبقى حالُه
     * على الخادم كما هي: «حفظ التعديل فقط» لا يُعيد نشرَ عرضٍ أُوقف من جهازٍ آخر. و`tried` حفظٌ سبق هذا ولم يُعرف جوابُه: قد
     * يكون وصل، فأعمدتُه تُكتب ثانيةً ولو أعادها التاجرُ إلى ما كانت. وعرضٌ حُذف لا يُعيده حفظُ نموذجه.
     */
    update: async (next: Deal, was: Deal, status?: 'active' | 'paused', tried?: Deal): Promise<void> => {
        await writeChanged(next, was, status, tried);
        // «نفد» يُرفع بعد أن يُكتب التعديل: لو رُفع قبله ثمّ رُفض الحفظ لعاد العرضُ إلى البيع بسعره القديم.
        if (was.soldOut && next.soldOut === false && !(await clearSoldOut(was))) throw new Error('STILL_SOLD_OUT');
    },

    /** انتهى وقتُ العرض: تُكتب حالُه وحدها، لا نسخةُ هذا الجهاز منه فوق ما تغيّر بعدها. */
    expire: async (deal: Deal): Promise<void> => {
        // 🪤 جهازٌ كان نائماً يرى العمرَ القديم لعرضٍ جُدِّد من جهازٍ آخر: يُنهى العمرُ الذي رآه وحده، فلا يُسحب الجديدُ من البيع.
        const { error } = await supabase.from('deals').update({ status: 'expired' }).eq('id', deal.id)
            .eq('created_at', deal.createdAt).eq('expires_in_minutes', deal.expiresInMinutes).in('status', ['active', 'paused']);
        if (error) throw error;
    },

    remove: async (id: string): Promise<void> => {
        // Soft-delete first: set status to 'deleted' so FK constraints (bookings)
        // don't block the operation. The client filters out 'deleted' deals on fetch.
        // If soft-delete succeeds, also attempt hard delete for cleanup.
        try {
            const { error: softError } = await supabase
                .from('deals')
                .update({ status: 'deleted' })
                .eq('id', id);
            if (softError) throw softError;
            logger.log('✅ Deal soft-deleted from remote');

            // Best-effort hard delete — may fail if bookings still reference it
            const { error: hardError } = await supabase.from('deals').delete().eq('id', id);
            if (hardError) {
                // Expected when bookings exist — soft delete is sufficient
                logger.log('ℹ️ Hard delete skipped (FK constraint), soft delete active');
            } else {
                logger.log('✅ Deal hard-deleted from remote');
            }
        } catch (e) {
            console.error('Remote delete failed:', e);
            throw e; // Let caller handle the error
        }
    },

    mapRowToDeal: (d: any): Deal => {
        const deal: Deal = {
            id: d.id,
            storeId: d.store_id,
            shopName: d.shop_name,
            itemName: d.item_name,
            category: d.category,
            gender: d.gender || 'all',
            size: d.size || undefined,
            originalPrice: Number(d.original_price) || 0,
            discountedPrice: Number(d.discounted_price) || 0,
            discountPercentage: Number(d.discount_percentage) || 0,
            images: Array.isArray(d.images) ? d.images : [],
            description: d.description || '',
            dailyWindows: d.daily_windows ?? null,
            locationId: d.location_id || '',
            reliabilityScore: Number(d.reliability_score) || 100,
            expiresInMinutes: Number(d.expires_in_minutes) || 525600,
            quantity: d.is_unlimited ? 'unlimited' : (d.quantity ?? 0),
            // v15.02 — المخزون الكامل بجانب المتاح. يُقرأ ولا يُكتب: القاعدة
            // تشتقّه ممّا يكتبه التاجر في `quantity` (المشغّل tr_b0_stock_declare).
            onHand: d.is_unlimited ? null : (d.on_hand ?? null),
            soldOut: d.sold_out === true,   // v15.07 — مفتاح «نفد» اليدويّ
            initialQuantity: d.is_unlimited ? 'unlimited' : (d.initial_quantity ?? d.quantity ?? 0),
            ratings: [],
            authReal: 0,
            authFake: 0,
            myAuthVote: null,
            prepTime: d.prep_time || undefined,
            status: (d.status === 'expired' ? 'expired' : (d.status === 'paused' ? 'paused' : (d.status === 'deleted' ? 'deleted' as any : 'active'))),
            createdAt: isNaN(Number(d.created_at)) ? new Date(d.created_at).getTime() : Number(d.created_at)
        };

        // Only add location fields if they exist in the payload to avoid overwriting with undefined during partial realtime updates
        if ('google_maps_link' in d) deal.googleMapsLink = d.google_maps_link || undefined;
        if ('map_lat' in d && 'map_lng' in d) {
            // بلا دبّوسٍ محفوظ لا يُقال «صفر، صفر»: تلك نقطةٌ في خليج غينيا، وأقربُ مدينةٍ إليها جدّة.
            deal.mapLocation = d.map_lat == null || d.map_lng == null ? undefined : { lat: Number(d.map_lat), lng: Number(d.map_lng) };
        }
        if ('region' in d) deal.region = d.region || undefined;
        if ('city' in d) deal.city = d.city || undefined;
        // 🪤 وما فرغ في القاعدة يُكتب فارغاً: هذا الصفُّ يُدمج فوق نسخةٍ في الذاكرة، وما غاب عنه يبقى فيها — موعدُ بدءٍ أُلغي بقي «قريباً» (v17.54).
        if ('expiry_type' in d) deal.expiryType = d.expiry_type || undefined;
        if ('expiry_date' in d) deal.expiryDate = d.expiry_date || undefined;
        // v12.28 — merchant booking limits (NULL → undefined = unlimited)
        if ('max_per_booking' in d) deal.maxPerBooking = d.max_per_booking || undefined;
        if ('max_bookings_per_buyer' in d) deal.maxBookingsPerBuyer = d.max_bookings_per_buyer || undefined;
        if ('rebook_cooldown_minutes' in d) deal.rebookCooldownMinutes = d.rebook_cooldown_minutes || undefined;
        // v12.48 — وسم حملة الموسم
        if ('season_id' in d) deal.seasonId = d.season_id || undefined;
        // v12.53 — اختيارات المنتج
        if ('options' in d) deal.options = rowsOf<DealOptionGroup>(d.options)?.map((g) => ({ ...g, choices: rowsOf(g.choices) || [] }));
        // v12.61 — نسخ المنتج (تجريبي)
        if ('variants' in d) deal.variants = rowsOf(d.variants);
        // v12.88 — رمز الكاشير للمنتج الأساسي
        if ('pos_sku' in d) deal.posSku = d.pos_sku || undefined;
        // v12.91 — مواقع العرض المتعددة
        if ('locations' in d) deal.locations = rowsOf(d.locations);
        if ('loc_qty_mode' in d) deal.locQtyMode = d.loc_qty_mode || undefined;
        // v11.20 — scheduled launch (Coming Soon). Stored as BIGINT epoch ms.
        if ('starts_at' in d) {
            deal.startsAt = d.starts_at == null ? undefined : isNaN(Number(d.starts_at)) ? new Date(d.starts_at).getTime() : Number(d.starts_at);
        }

        // Analytics counters (migration v13). Optional — older rows may be null.
        if ('views' in d && d.views != null)   deal.views  = Number(d.views)  || 0;
        if ('clicks' in d && d.clicks != null) deal.clicks = Number(d.clicks) || 0;

        // v13.24 — عدّادات مثبّتة على الصف بـtriggers في القاعدة. وجودها يُغني
        // الصفحة عن جولتَي شبكة (صفوف التقييمات + نداء عدّ الأصالة).
        if ('auth_real_count' in d && d.auth_real_count != null) deal.authReal = Number(d.auth_real_count) || 0;
        if ('auth_fake_count' in d && d.auth_fake_count != null) deal.authFake = Number(d.auth_fake_count) || 0;
        if ('rating_avg'   in d && d.rating_avg   != null) deal.ratingAvg   = Number(d.rating_avg)   || 0;
        if ('rating_count' in d && d.rating_count != null) deal.ratingCount = Number(d.rating_count) || 0;
        if ('bookings_count' in d && d.bookings_count != null) deal.bookingsCount = Number(d.bookings_count) || 0;

        return deal;
    }
};
