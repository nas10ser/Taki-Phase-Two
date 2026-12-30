/**
 * Booking Repository — Data access layer for bookings.
 * All data operations are server-only via Supabase.
 */
import { supabase } from '../services/supabaseClient';
import { realtimeService } from '../services/realtimeService';
import { dealRepository } from './dealRepository';
import { logger } from '../utils/logger';
import { unnamedDeal } from '../utils/pageLang';

export interface BookingMessage {
    id: string;
    barcode: string;
    senderId: string;
    senderRole: 'buyer' | 'seller';
    body: string;
    createdAt: number;
    readAt: number | null;
    /** اسم الكائن في مستودع `chat` الخاص — لا عنوان عام (v14.27). */
    attachmentPath?: string | null;
}

/**
 * v13.28 — سقف نافذة الطلبات في الحالة العامة. القوائم الكاملة تُطلب صفحةً
 * صفحة عبر `browse()`، فهذا السقف لا يُخفي شيئاً عن المستخدم — إنما يمنع
 * تحميلاً ينمو بلا حد مع نجاح التاجر.
 */
export const BOOKINGS_WINDOW = 200;
/**
 * v17.58 — ومن امتلأت نافذتُه تُقرأ معها طلباتُه **القائمةُ** الأقدم: مهلةُ أشهرٍ تترك طلباً ينتظر خلف مئتين أحدث منه، وكان
 * التأكيدُ والإلغاءُ وكتابةُ رمزه لا تفعل شيئاً ولا تقول، ومحادثتُه «لا رسائل»، ونغمتُه تسكت.
 */
const OLDER_OPEN = 500;
/** أحدثُ ما يُعرض من محادثة. */
const MESSAGES_WINDOW = 200;

/** حجم صفحة قوائم الطلبات المُرقَّمة. */
export const BOOKINGS_PAGE_SIZE = 20;

/** مؤشّر keyset للطلبات: طابع الإنشاء + الباركود فاصلاً حاسماً. */
export interface BookingCursor { ts: string; id: string; }

export interface BookingBrowseParams {
    scope?: 'buyer' | 'seller';
    state?: 'active' | 'past' | 'all';
    query?: string | null;
    cursor?: BookingCursor | null;
    limit?: number;
}

export interface BookingBrowseResult {
    bookings: Booking[];
    total: number;
    totalCapped: boolean;
    hasMore: boolean;
    cursor: BookingCursor | null;
    /** لم يصل الجواب: القائمةُ مجهولةٌ لا فارغة. */
    failed?: boolean;
}

export interface Booking {
    deal: any;
    barcode: string;
    backupCode: string;
    expiryTime: number;
    bookedAt: number;
    /** v15.44 — لحظةُ تأكيد التاجر (مللي)، أو `undefined` إن لم يؤكّد بعد. */
    acknowledgedAt?: number;
    /** Epoch ms when the booking was marked completed (DB trigger sets
     *  `completed_at` on status flip to 'completed'). Used by v11.19 to
     *  hide the buyer's phone call button 2 hours after completion. */
    completedAt?: number;
    bookedQuantity: number;
    userId: string;
    userName?: string;
    userPhone?: string;
    prepTime?: string;
    notes?: string;          // Buyer's note attached at booking time
    /** v12.53 — اختيارات المشتري المهيكلة [{g,c,qty}] — حارس المخزون يقرؤها */
    selectedOptions?: Array<{ g: string; c: string; qty?: number }>;
    /** v12.91 — الفرع المختار (deal_locations.id) عند العرض متعدد المواقع */
    locationId?: string | null;
    merchantNote?: string;   // Seller's note left when acknowledging the order
    /** v12.81 — الدفع المباشر لحساب التاجر: تُعبّأ من الـwebhook بعد تأكيد
     *  خادم→خادم لدى بوابة التاجر. paidAt = epoch ms. */
    paidAt?: number;
    paymentProvider?: string;
    paidAmount?: number;
    /** v13.11 — نية الدفع التي اختارها المشتري وقت الحجز: 'cod' (عند الاستلام)
     *  أو 'online' (إلكتروني). undefined = حجز قديم قبل هذه الميزة. يُستخدم
     *  لإخفاء زر «ادفع الآن» عن حجوزات الدفع عند الاستلام (طلب ناصر). */
    paymentMethod?: 'cod' | 'online';
    /** v13.13 — من ألغى الطلب (يظهر على الفاتورة): 'buyer'|'seller'|'system'|'expired' */
    cancelledBy?: string;
    /** v14.06 — طريقة الاستلام: 'pickup' من المتجر أو 'delivery' إلى عنوان المشتري. */
    fulfillment?: 'pickup' | 'delivery';
    /** v14.06 — لقطة عنوان التوصيل وقت الحجز (يكتبها حارس القاعدة، لا العميل). */
    deliveryAddress?: { label?: string; details?: string; city?: string; phone?: string; lat?: number; lng?: number; zone_id?: string } | null;
    /** v14.06 — رسوم التوصيل التي ثبّتها الخادم من نطاق التاجر. */
    deliveryFee?: number;
    /** v14.11 — إجمالي الفاتورة الذي كتبه **الخادم** لحظة الحجز: بضاعة +
     *  إضافات + توصيل. هو نفسه المبلغ الذي يطالب به الدفع الإلكتروني وتطبعه
     *  الفاتورة وفاتورة البوتين — رقم واحد لا ثلاثة. مجمّد، فتغيير التاجر
     *  لسعر العرض بعد الحجز لا يُغيّر فاتورة طلبٍ قائم. */
    totalAmount?: number;
    /** v14.24 — حالة الاسترداد داخل الصفّ نفسه (من `browse_bookings`)، فلا
     *  تُطلق كل بطاقة نداءً مستقلّاً. `null` = لا طلب استرداد على هذا الحجز. */
    refund?: any | null;
    status: 'pending' | 'acknowledged' | 'completed' | 'cancelled';
    /** Messages exchanged on this booking. Up to 3 from each side
     *  (buyer + seller). Loaded lazily — undefined means "not fetched yet". */
    messages?: BookingMessage[];
}

const mapMessage = (m: any): BookingMessage => ({
    id: m.id,
    barcode: m.barcode,
    senderId: m.sender_id,
    senderRole: m.sender_role,
    body: m.body,
    createdAt: new Date(m.created_at).getTime(),
    readAt: m.read_at ? new Date(m.read_at).getTime() : null,
    attachmentPath: m.attachment_path ?? null,
});

/**
 * v17.56 — كلُّ تغييرٍ لحالة طلبٍ يمرّ من هنا. ما قبله الخادمُ يُعلَن بصفّه لكلّ من يعدّ الطلبات ويعرضها،
 * وما رفضه يعني أن شاشتَنا أقدمُ منه (سبقنا الطرفُ الآخر أو جهازٌ ثانٍ): فتُقرأ من جديد.
 */
const settle = async (fn: string, args: Record<string, unknown>): Promise<void> => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) { realtimeService.rereadAccount('booking refused'); throw error; }
    if (!data) throw new Error('RPC returned no row');
    logger.log('✅ Booking settled:', fn, args.p_barcode);
    realtimeService.bookingSettled(data);
};

/** صفّ طلب من القاعدة → كائن الطلب في الواجهة. مصدر تحويل واحد لكل المسارات. */
/**
 * صفّ `bookings` الخام → كائن الطلب في الواجهة.
 *
 * v13.80 — صار مُصدَّراً ليستعمله `useBookingBrowse` في ترقيع صفّ واحد عند
 * وصول حدث ريل‑تايم، بدل إعادة تحميل القائمة كلها: نفس المُحوِّل = صفر خطر
 * انحراف بين ما يصل من القاعدة أول مرة وما يصل لحظياً بعدها.
 */
export const mapBookingRow = (b: any, deal?: any): Booking => ({
    barcode: b.barcode,
    backupCode: b.backup_code,
    deal: deal || { id: b.deal_id, storeId: b.store_id, itemName: unnamedDeal() },
    userId: b.user_id,
    userName: b.user_name || undefined,
    userPhone: b.user_phone || undefined,
    bookedQuantity: b.booked_quantity,
    prepTime: b.prep_time,
    notes: b.notes,
    merchantNote: b.merchant_note,
    status: b.status,
    bookedAt: b.booked_at,
    // v15.44 — لحظةُ ضغط التاجر «تأكيد استلام الطلب»: منها تبدأ مهلةُ الختم بلا كود.
    acknowledgedAt: b.acknowledged_at ? new Date(b.acknowledged_at).getTime() : undefined,
    completedAt: b.completed_at ? new Date(b.completed_at).getTime() : undefined,
    paidAt: b.paid_at ? new Date(b.paid_at).getTime() : undefined,
    paymentProvider: b.payment_provider || undefined,
    paidAmount: b.paid_amount != null ? Number(b.paid_amount) : undefined,
    paymentMethod: (b.payment_method === 'cod' || b.payment_method === 'online') ? b.payment_method : undefined,
    cancelledBy: b.cancelled_by || undefined,
    fulfillment: b.fulfillment === 'delivery' ? 'delivery' : 'pickup',
    deliveryAddress: (b.delivery_address && typeof b.delivery_address === 'object') ? b.delivery_address : null,
    deliveryFee: b.delivery_fee != null ? Number(b.delivery_fee) : undefined,
    totalAmount: b.total_amount != null ? Number(b.total_amount) : undefined,
    refund: b.refund ?? undefined,
    selectedOptions: Array.isArray(b.selected_options) ? b.selected_options : undefined,
    locationId: b.location_id || undefined,
    expiryTime: b.expiry_time,
} as Booking);

export const bookingRepository = {
    /**
     * v13.28 — صفحة طلبات من الخادم بترقيم keyset.
     *
     * الترشيح (مشترٍ/تاجر، جارٍ/سابق) والبحث والعدّ كلها على القاعدة، والعرض
     * مُرفَق في نفس الصف — فلا جولة شبكة ثانية لجلب المنتجات. البحث يمرّ على
     * محرك التطبيع العربي نفسه، فـ«قهوه» تجد «قهوة».
     */
    browse: async (p: BookingBrowseParams = {}): Promise<BookingBrowseResult> => {
        const empty: BookingBrowseResult = { bookings: [], total: 0, totalCapped: false, hasMore: false, cursor: null };
        try {
            const { data, error } = await supabase.rpc('browse_bookings', {
                p_scope:     p.scope || 'buyer',
                p_state:     p.state || 'all',
                p_query:     p.query?.trim() || null,
                p_cursor_ts: p.cursor ? p.cursor.ts : null,
                p_cursor_id: p.cursor ? p.cursor.id : null,
                p_limit:     Math.max(1, Math.min(50, p.limit ?? BOOKINGS_PAGE_SIZE)),
            });
            if (error) throw error;
            const rows: any[] = Array.isArray(data?.rows) ? data.rows : [];
            return {
                bookings: rows.map(r => mapBookingRow(r, r.deal ? dealRepository.mapRowToDeal(r.deal) : undefined)),
                total: Number(data?.total) || 0,
                totalCapped: !!data?.total_capped,
                hasMore: !!data?.has_more,
                cursor: (data?.has_more && data?.next_ts && data?.next_id)
                    ? { ts: String(data.next_ts), id: String(data.next_id) }
                    : null,
            };
        } catch (e) {
            console.error('❌ browse_bookings failed:', e);
            return { ...empty, failed: true };
        }
    },

    getAll: async (): Promise<Booking[]> => {
        // Return empty array if not specific to a user, as we don't fetch all bookings anymore
        return [];
    },

    /**
     * نافذة الطلبات الأحدث للمستخدم (مشترياً أو تاجراً) — تُغذّي الحالة العامة.
     *
     * v13.28 — كانت بلا حد ولا ترتيب: التاجر الناجح بعشرات الآلاف من الطلبات
     * ينزّلها **كلها** عند كل فتح للتطبيق. الآن سقف ثابت بترتيب الأحدث، فحجم
     * التحميل لا يكبر مع نجاح التاجر أبداً. القوائم الكاملة تأتي من
     * `browse()` المُرقَّم، والإحصاءات من `seller_order_stats` على القاعدة —
     * فلا شيء يعتمد على هذه النافذة ليكون صحيحاً.
     *
     * 🔴 v17.56 — وقراءةٌ لم تنجح **تُرمى** ولا تعود قائمةً فارغة: كان التاجرُ العائدُ إلى التطبيق والشبكةُ لم تستقرّ
     *    تختفي طلباتُه من الشاشة، فتسكت نغمتُها وتنطفئ علامتُها وهي تنتظره.
     */
    getByUser: async (userId: string, knownDeals?: any[]): Promise<Booking[]> => {
        try {
            // Fetch bookings where user is buyer (user_id) OR seller (store_id),
            // so the same call hydrates both sides of the transaction.
            const mine = () => supabase
                .from('bookings')
                .select('*')
                .or(`user_id.eq.${userId},store_id.eq.${userId}`);
            const { data: newest, error } = await mine()
                .order('created_at', { ascending: false })
                .limit(BOOKINGS_WINDOW);
            if (newest && !error) {
                let data = newest;
                if (newest.length >= BOOKINGS_WINDOW) {
                    // `lte` ثمّ إسقاطُ المكرَّر: طلبان في اللحظة نفسِها عند الحدّ لا يضيع أحدُهما
                    const older = await mine()
                        .in('status', ['pending', 'acknowledged'])
                        .lte('created_at', newest[newest.length - 1].created_at)
                        .order('created_at', { ascending: false })
                        .limit(OLDER_OPEN);
                    if (older.error) throw older.error;
                    const got = new Set(newest.map(b => b.barcode));
                    data = newest.concat((older.data || []).filter(b => !got.has(b.barcode)));
                }
                // Resolve the deal object WITHOUT re-fetching the entire deals
                // (+ ratings) tables. Before v10.71 this called
                // dealRepository.getAll() — two extra heavy Tokyo round-trips
                // on the critical path every time bookings loaded. Now: reuse
                // the caller's already-loaded deals; if absent, fetch only the
                // handful of deal rows these bookings actually reference.
                let deals: any[] = Array.isArray(knownDeals) ? knownDeals : [];
                const haveIds = new Set(deals.map(d => d.id));
                const missingIds = Array.from(
                    new Set(data.map(b => b.deal_id).filter(id => id && !haveIds.has(id)))
                );
                // مئةٌ مئة كما في `dealRepository.getByIds`: `.in()` تذهب في سطر العنوان وله حدّ طول، وصاحبُ مئات الطلبات
                // القائمة كانت تُردّ قائمتُه كلُّها فتُعرض طلباتُه بلا أسماء
                const parts = Array.from({ length: Math.ceil(missingIds.length / 100) }, (_, i) => missingIds.slice(i * 100, i * 100 + 100));
                for (const { data: dealRows } of await Promise.all(parts.map(ids => supabase.from('deals').select('*').in('id', ids)))) {
                    if (Array.isArray(dealRows)) deals = deals.concat(dealRows.map(dealRepository.mapRowToDeal));
                }
                const remoteBookings: Booking[] = data.map(b => ({
                    barcode: b.barcode,
                    backupCode: b.backup_code,
                    deal: deals.find(d => d.id === b.deal_id) || { id: b.deal_id, storeId: b.store_id, itemName: unnamedDeal() },
                    userId: b.user_id,
                    userName: b.user_name || undefined,
                    userPhone: b.user_phone || undefined,
                    bookedQuantity: b.booked_quantity,
                    prepTime: b.prep_time,
                    notes: b.notes,
                    merchantNote: b.merchant_note,
                    status: b.status as Booking['status'],
                    bookedAt: b.booked_at,
                    acknowledgedAt: b.acknowledged_at ? new Date(b.acknowledged_at).getTime() : undefined,
                    completedAt: b.completed_at ? new Date(b.completed_at).getTime() : undefined,
                    paidAt: b.paid_at ? new Date(b.paid_at).getTime() : undefined,
                    paymentProvider: b.payment_provider || undefined,
                    paidAmount: b.paid_amount != null ? Number(b.paid_amount) : undefined,
                    // v13.11 — نية الدفع وقت الحجز (يخفي «ادفع الآن» عن حجوزات COD)
                    paymentMethod: (b.payment_method === 'cod' || b.payment_method === 'online') ? b.payment_method : undefined,
                    // v13.13 — من ألغى الطلب (للفاتورة)
                    cancelledBy: b.cancelled_by || undefined,
                    // v14.06 — التوصيل: الطريقة والعنوان والرسوم (كلها من الخادم)
                    fulfillment: b.fulfillment === 'delivery' ? 'delivery' : 'pickup',
                    deliveryAddress: (b.delivery_address && typeof b.delivery_address === 'object') ? b.delivery_address : null,
                    deliveryFee: b.delivery_fee != null ? Number(b.delivery_fee) : undefined,
                    totalAmount: b.total_amount != null ? Number(b.total_amount) : undefined,
                    // v12.88 — الاختيارات المهيكلة تُقرأ لبناء باركود الكاشير في الفاتورة
                    selectedOptions: Array.isArray(b.selected_options) ? b.selected_options : undefined,
                    // v12.91 — الفرع المختار
                    locationId: b.location_id || undefined,
                    expiryTime: b.expiry_time
                } as Booking));

                return remoteBookings;
            }
            throw error ?? new Error('bookings: no answer');
        } catch (e) {
            console.warn('Remote booking fetch failed:', e);
            throw e;
        }
    },

    getByStore: async (storeId: string): Promise<Booking[]> => {
        const all = await bookingRepository.getAll();
        return all.filter(b => b.deal?.storeId === storeId);
    },

    getByBarcode: async (barcode: string): Promise<Booking | undefined> => {
        if (!/^[\w-]{1,64}$/.test(barcode)) return undefined;       // يصل من رابطٍ أيضاً، والفاصلةُ في المرشّح شرطٌ آخر
        try {
            const { data, error } = await supabase.from('bookings').select('*').or(`barcode.eq.${barcode},backup_code.eq.${barcode}`).single();
            if (data && !error) {
                const deal = await dealRepository.getById(data.deal_id).catch(() => undefined);
                return {
                    barcode: data.barcode,
                    backupCode: data.backup_code,
                    deal: deal || { id: data.deal_id, storeId: data.store_id, itemName: unnamedDeal() },
                    userId: data.user_id,
                    userName: data.user_name || undefined,
                    userPhone: data.user_phone || undefined,
                    bookedQuantity: data.booked_quantity,
                    prepTime: data.prep_time,
                    notes: data.notes,
                    merchantNote: data.merchant_note,
                    status: data.status as Booking['status'],
                    bookedAt: data.booked_at,
                acknowledgedAt: data.acknowledged_at ? new Date(data.acknowledged_at).getTime() : undefined,
                    completedAt: data.completed_at ? new Date(data.completed_at).getTime() : undefined,
                    paidAt: data.paid_at ? new Date(data.paid_at).getTime() : undefined,
                    paymentProvider: data.payment_provider || undefined,
                    paidAmount: data.paid_amount != null ? Number(data.paid_amount) : undefined,
                    paymentMethod: (data.payment_method === 'cod' || data.payment_method === 'online') ? data.payment_method : undefined,
                    cancelledBy: data.cancelled_by || undefined,
                    fulfillment: data.fulfillment === 'delivery' ? 'delivery' : 'pickup',
                    deliveryAddress: (data.delivery_address && typeof data.delivery_address === 'object') ? data.delivery_address : null,
                    deliveryFee: data.delivery_fee != null ? Number(data.delivery_fee) : undefined,
                    totalAmount: data.total_amount != null ? Number(data.total_amount) : undefined,
                    expiryTime: data.expiry_time
                };
            }
        } catch (e) {
            console.error('Remote fetch by barcode failed:', e);
        }
        return undefined;
    },

    /** يكتب الحجز، ويُعيد الموعدَ الذي كتبه الخادم (`tr_ad_set_booking_hold`): ما يُرسَل هنا يُدهس. */
    save: async (booking: Booking): Promise<number | null> => {
        // Sync to remote
        try {
            const bookingRecord = {
                barcode: booking.barcode,
                backup_code: booking.backupCode,
                deal_id: booking.deal?.id,
                user_id: booking.userId,
                // Denormalize the buyer's name + phone onto the booking row.
                // The seller's order list is a single bookings query and RLS
                // does not let a seller read the buyer's `users` row, so
                // without this the seller only ever saw the raw UUID. Captured
                // at booking time = correct even if the buyer renames later.
                user_name: booking.userName ?? null,
                user_phone: booking.userPhone ?? null,
                store_id: booking.deal?.storeId || booking.deal?.store_id, // handle both casing if needed
                booked_quantity: booking.bookedQuantity,
                prep_time: booking.prepTime,
                notes: booking.notes,
                // v12.53 — الاختيارات المهيكلة: يقرؤها tr_booking_options لخصم
                // كميات الخيارات المسقوفة (النص القارئ للتاجر داخل notes أصلاً)
                selected_options: (booking.selectedOptions && booking.selectedOptions.length) ? booking.selectedOptions : null,
                location_id: booking.locationId || null,
                // v13.11 — نية الدفع وقت الحجز (cod/online) لإخفاء «ادفع الآن» عن COD
                payment_method: booking.paymentMethod || null,
                // v14.06 — التوصيل: نرسل الطريقة والعنوان فقط. الرسوم يحسبها
                // حارس القاعدة من نطاق التاجر ويكتبها بنفسه — أي رقم من العميل
                // يُتجاهل، فلا يستطيع مشترٍ تخفيض رسوم توصيله.
                fulfillment: booking.fulfillment === 'delivery' ? 'delivery' : 'pickup',
                delivery_address: booking.fulfillment === 'delivery' ? (booking.deliveryAddress || null) : null,
                status: booking.status,
                booked_at: booking.bookedAt,
                expiry_time: booking.expiryTime
            };
            const { data, error } = await supabase.from('bookings').upsert(bookingRecord).select('expiry_time').maybeSingle();
            if (error) throw error;
            logger.log('✅ Booking saved to remote');
            return Number(data?.expiry_time) || null;
        } catch (e) {
            // v13.14 — لا ابتلاع: الرفض (نفدت الكمية/حظر/حدود) يجب أن يصل
            // للمستدعي ليتراجع محلياً ويعرض السبب للمشتري. كان الابتلاع هنا
            // يجعل rollback الـv12.76 في bookDeal لا يعمل أبداً.
            console.error('Remote booking sync failed:', e);
            throw e;
        }
    },

    updateStatus: async (barcode: string, status: Booking['status'], merchantNote?: string): Promise<void> => {
        // Atomic, awaited status transition via server-side RPC.
        // The RPC guards the precondition (status was pending/acknowledged),
        // checks auth, and raises a clear error if anything is off. This is
        // the v10.20 fix for the "completion silently reverts" bug — the
        // previous fire-and-forget `.update()` could fail without the
        // optimistic UI ever noticing.
        try {
            let rpcName: string;
            let args: Record<string, any>;
            if (status === 'completed') {
                rpcName = 'complete_booking';
                args = { p_barcode: barcode };
            } else if (status === 'acknowledged') {
                rpcName = 'acknowledge_booking';
                args = { p_barcode: barcode, p_merchant_note: merchantNote ?? null };
            } else if (status === 'cancelled') {
                rpcName = 'cancel_booking';
                args = { p_barcode: barcode };
            } else {
                throw new Error(`Unsupported status transition: ${status}`);
            }

            await settle(rpcName, args);
        } catch (e) {
            console.error('Remote status sync failed:', e);
            throw e;
        }
    },

    /**
     * v14.10 — «استلمت طلبي»: إغلاق المشتري لطلب توصيله بنفسه.
     *
     * لماذا دالة مستقلّة لا `updateStatus('completed')`؟ لأن `complete_booking`
     * تقبل المشتري والتاجر معاً بلا أي شرط آخر، فكان المشتري يستطيع إغلاق طلبٍ
     * لم يصله أصلاً. `buyer_confirm_receipt` تشترط أن يكون التاجر قد أعلن
     * انطلاق المندوب — وحالة المندوب لا يستطيع المشتري كتابتها إطلاقاً، فهي
     * الحصانة الحقيقية الوحيدة. وتُسجّل `completed_by='buyer'` كأثر للنزاعات.
     *
     * ترمي عند الرفض برسالة عربية جاهزة للعرض (P0001) — فلا زرّ صامت.
     */
    buyerConfirmReceipt: async (barcode: string): Promise<void> => {
        await settle('buyer_confirm_receipt', { p_barcode: barcode });
    },

    /**
     * v15.42 — اختصارُ التاجر: ختمُ الطلب **بلا كود**، للتاجر وحده وبعد
     * مهلة `self_close_minutes` (P0028 من القاعدة إن سبق وقتَه).
     * 🪤 ولا تُستعمل مكان `completeBooking`: مسارُ الكود هو الأصل، وهو فوريٌّ
     *    بلا مهلة — فعميلٌ واقفٌ عند الصندوق لا يُؤذَى بانتظار.
     */
    merchantHandover: async (barcode: string): Promise<void> => {
        await settle('merchant_handover_booking', { p_barcode: barcode });
    },

    /**
     * v15.76 — «سُئل عن هذا الطلب»: وسمٌ على الخادم لنافذة التقييم.
     *
     * 🔴 كانت النافذة تُحجب بشرطٍ **عُمريّ** (`has_rating AND has_vote`)،
     *    و`has_rating` تعني «قيّم هذا المتجرَ مرّةً في حياته» — فمن قيّم
     *    متجراً مرّةً لم يُسأل عنه أبداً بعدها، بكودٍ أو بلا كود. صار الوسمُ
     *    **لكلّ طلب**، والقاعدةُ هي من تحفظه فلا تُعيد النافذةُ نفسها على
     *    جهازٍ ثانٍ (ذاكرةُ المتصفّح كانت الحافظَ الوحيد).
     * 🪤 ولا يُرمى من هنا: فشلُ الوسم لا يُفسد تقييماً نجح — يبقى سجلّاً.
     */
    markRatingPromptSeen: async (barcode: string): Promise<void> => {
        const { error } = await supabase.rpc('rating_prompt_seen', { p_barcode: barcode });
        if (error) logger.warn('rating_prompt_seen:', error.message);
    },

    /**
     * v15.77 (أمرُ ناصر) — عددُ الطلبات التي تنتظر التاجر، **من الخادم**.
     *
     * 🪤 ولا يُعدّ من `bookings` المحمَّلة: نافذتُها `BOOKINGS_WINDOW` (٢٠٠ صفّ)
     *    وتشمل **الطرفين** (`user_id OR store_id`) — فتاجرٌ نشطٌ يخرج أقدمُ
     *    طلباته القائمة من النافذة، فتقول الشارةُ رقماً أصغر من الحقيقة عند
     *    أوّل ضغطٍ حقيقي. والعدُّ `head` بلا صفوف، فكلفتُه لا شيء.
     * 🪤 و`expiry_time` **bigint بالمللي ثانية** لا timestamp (فخُّ v14.29)،
     *    والصفُّ بلا مهلةٍ يُحسب قائماً — كما تفعل شارةُ المشتري بالضبط.
     */
    countOpenForStore: async (storeId: string): Promise<number | null> => {   // `null`: لم يصل العدّ، وليس صفراً
        const { count, error } = await supabase
            .from('bookings')
            .select('barcode', { count: 'exact', head: true })
            .eq('store_id', storeId)
            .in('status', ['pending', 'acknowledged'])
            .or(`expiry_time.is.null,expiry_time.gt.${Date.now()}`);
        if (error) { logger.warn('countOpenForStore:', error.message); return null; }
        return count ?? null;
    },

    // 🗑 v15.79 — حُذفت `remove(barcode)`: حذفٌ مباشرٌ لصفِّ حجز.
    //
    // قِيس أنها **ميتة** (صفرُ منادٍ في `src/` كلِّه)، وأُسقط معها منحُ
    // `DELETE ON bookings` من `authenticated` في هجرة v15.79 — فالسطحُ
    // كان يسمح لمشترٍ أن **يُحرق كمّيةَ التاجر إحراقاً دائماً**: مُشغّلُ
    // إعادةِ الكمّية `AFTER INSERT OR UPDATE` ولا يشمل `DELETE` إطلاقاً،
    // فتنقص الكمّيةُ ولا تعود. ويسمح لتاجرٍ أن يمحو طلباً حيّاً بلا أيّ أثر.
    //
    // والإلغاءُ له مسارٌ ذرّيٌّ مُدقَّقٌ يُعيد الكمّية: `cancel_booking` /
    // `bot_cancel_booking`. 🪤 ولا يُعاد بناءُ هذا الحذف: `tr_guard_booking_delete`
    // يرفض حذفَ حجزٍ صدرت فاتورتُه (P0016) لأن تسلسلَ الفواتير الضريبيّة
    // لا يحتمل فجوة.

    // ── Messages thread ──────────────────────────────────────────
    getMessages: async (barcode: string): Promise<BookingMessage[]> => {
        const { data, error } = await supabase
            .from('booking_messages')
            .select('*')
            .eq('barcode', barcode)
            .order('created_at', { ascending: false })   // 🔴 v17.58 — الأحدثُ: كانت تُقرأ **أقدمُ** مئتين، فمن طالت محادثتُه لا يرى جوابَ صاحبه
            .limit(MESSAGES_WINDOW);
        // 🪤 «تعذّرت» لا «لا رسائل»: كانت المحادثةُ المفتوحة تُفرَّغ أمام صاحبها حين يعود إلى التطبيق قبل شبكته.
        if (error) throw error;
        return (data || []).map(mapMessage).reverse();
    },

    sendMessage: async (barcode: string, body: string, attachmentPath?: string | null): Promise<BookingMessage> => {
        const { data, error } = await supabase.rpc('send_booking_message', {
            p_barcode: barcode,
            p_body: body,
            p_attachment_path: attachmentPath || null,
        });
        if (error) throw error;
        if (!data) throw new Error('RPC returned no row');
        return mapMessage(data);
    },

    markMessagesRead: async (barcode: string): Promise<number> => {
        const { data, error } = await supabase.rpc('mark_booking_messages_read', {
            p_barcode: barcode,
        });
        if (error) {
            console.warn('Mark-read failed:', error.message);
            return 0;
        }
        return Number(data) || 0;
    },

    clearAll: async (): Promise<void> => {
        // Remote clear not allowed
    }
};
