import React, { useState, useEffect, useMemo } from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useBookingBrowse } from '../hooks/useBookingBrowse';
import OrderSearchInput, { emptyOrdersLabel } from '../components/OrderSearchInput';
import InfiniteScrollSentinel from '../components/InfiniteScrollSentinel';
import BottomNav from '../components/BottomNav';
import PushOptIn from '../components/PushOptIn';
import RefundAction from '../components/RefundAction';
import Sidebar from '../components/Sidebar';
import { Booking, bookingRepository } from '../repositories/bookingRepository';
import BookingThread from '../components/BookingThread';
import BranchContactRow from '../components/BranchContactRow';
import { useBranchPhones } from '../hooks/useBranchPhones';
import PullToRefresh from '../components/PullToRefresh';
import ReportDialog from '../components/ReportDialog';
import DeliveryTrackMap from '../components/DeliveryTrackMap';
import { supabase } from '../services/supabaseClient';
import { printOrderInvoice, buildBookingInvoice } from '../utils/printInvoice';
import { thumbUrl, imgFallback, thumbSrcSet } from '../utils/thumb';
import { clickable } from '../utils/clickable';
import { refusalText } from '../utils/serverRefusal';
import QrImage from '../components/QrImage';
import SelfCloseNotice from '../components/SelfCloseNotice';
import { useBandSurface } from '../utils/statusBand';
import { useHeaderHeightRef } from '../hooks/useHeaderHeightRef';
import { useMergedRef } from '../utils/statusBand';

const BookingTimer: React.FC<{ expiry: number, onExpire: () => void }> = ({ expiry, onExpire }) => {
    const [timeLeft, setTimeLeft] = useState(Math.max(0, expiry - Date.now()));

    useEffect(() => {
        const timer = setInterval(() => {
            const newTime = Math.max(0, expiry - Date.now());
            setTimeLeft(newTime);
            if (newTime === 0) {
                onExpire();
                clearInterval(timer);
            }
        }, 1000);
        return () => clearInterval(timer);
    }, [expiry, onExpire]);

    const h = Math.floor(timeLeft / 3600000);
    const m = Math.floor((timeLeft % 3600000) / 60000);
    const s = Math.floor((timeLeft % 60000) / 1000);

    return (
        <span>{String(h).padStart(2, '0')}:{String(m).padStart(2, '0')}:{String(s).padStart(2, '0')}</span>
    );
};

/**
 * v14.06 — شريط طريقة الاستلام في بطاقة الطلب.
 * المشتري يحتاج أن يعرف بنظرة: هل يذهب للمتجر أم ينتظر المندوب؟ — ولذلك
 * يظهر في الطلبات الجارية **والسابقة** (السابقة سجلٌّ يُراجعه عند أي خلاف).
 */
const FulfillmentStrip: React.FC<{ booking: any; isRTL: boolean }> = ({ booking, isRTL }) => {
    const delivery = booking?.fulfillment === 'delivery';
    const addr = booking?.deliveryAddress || null;
    const fee = Number(booking?.deliveryFee) > 0 ? Number(booking.deliveryFee) : 0;
    return (
        <div style={{
            display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14,
            padding: '10px 13px', borderRadius: 14,
            background: delivery ? 'rgba(59,130,246,0.12)' : 'var(--gray-100)',
            border: `1.5px solid ${delivery ? 'rgba(59,130,246,0.45)' : 'var(--border-color)'}`,
        }}>
            <span style={{ fontSize: '1.2rem', lineHeight: 1 }}>{delivery ? '🚚' : '🏪'}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 900, fontSize: '0.88rem', color: delivery ? '#1e40af' : 'var(--text-primary)' }}>
                    {delivery ? (isRTL ? 'توصيل إلى عنوانك' : 'Delivery to your address')
                              : (isRTL ? 'استلام من المتجر' : 'Pickup at store')}
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.6 }}>
                    {delivery
                        ? [
                            addr?.label,
                            addr?.details,
                            addr?.city,
                            fee > 0 ? (isRTL ? `رسوم التوصيل ${fee} ر.س` : `delivery fee ${fee} SAR`) : (isRTL ? 'توصيل مجاني' : 'free delivery'),
                          ].filter(Boolean).join(' · ')
                        : (isRTL ? 'أظهر رمز الطلب للبائع عند الاستلام' : 'Show the order code to the seller on pickup')}
                </div>
            </div>
        </div>
    );
};

/** حالات التتبّع التي تعني أن الطلب غادر المتجر فعلاً. */
const DELIVERY_STARTED = ['on_the_way', 'arrived', 'delivered'];

/**
 * v14.10 — هل مهلة هذا الطلب ما زالت تمشي؟
 * مرآةٌ لقاعدة `expire_due_bookings` على الخادم حرفياً: الطلب المدفوع
 * إلكترونياً لا يُلغى تلقائياً أبداً، وطلب التوصيل الذي بدأ تجهيزه أو انطلق
 * مندوبه توقّف عدّاده. أي عدّاد يُعرض خارج هذه الحالة يكذب.
 */
const HOLD_STOPPED_STAGES = ['preparing', 'on_the_way', 'arrived', 'delivered'];
const holdRunning = (b: any, snap?: DlvSnap | null): boolean => {
    if (!b) return false;
    if (b.status !== 'pending' && b.status !== 'acknowledged') return false;
    if (b.paidAt) return false;
    return !snap?.holdStopped;
};

/**
 * 🔴 v15.49 — لقطةُ التتبّع ثلاثُ حقائق لا حالةٌ واحدة.
 * `status` حالةٌ **لحظيّة** يكتبها منظّفُ الخادم `cancelled` بعد ساعةٍ من صمت
 * هاتف المندوب — وهو مسحُ بثٍّ بائت لا رجوعٌ عن الانطلاق. ومطابقتُها بقائمةٍ
 * كانت تسحب زرّ «استلمت طلبي» من مشترٍ استلم بضاعته فعلاً، ثمّ يُلغى طلبُه
 * تلقائياً وتعود بضاعتُه للبيع. فالقاعدةُ تقول الجواب صريحاً الآن، والقائمتان
 * أدناه ارتدادٌ لخادمٍ لم تصله الهجرة وحده.
 */
type DlvSnap = { stage: string; dispatched: boolean; holdStopped: boolean };
const dlvSnapOf = (d: any): DlvSnap | null => (d?.ok ? {
    stage: String(d.status || ''),
    dispatched: typeof d.dispatched === 'boolean'
        ? d.dispatched : DELIVERY_STARTED.includes(String(d.status || '')),
    holdStopped: typeof d.hold_stopped === 'boolean'
        ? d.hold_stopped : HOLD_STOPPED_STAGES.includes(String(d.status || '')),
} : null);

/**
 * v14.08 (بلاغ ناصر ٧) — شريط مراحل الطلب.
 *
 * طلب الاستلام ثلاث مراحل كما كان، وطلب التوصيل **أربع**: بينهما مرحلة «بدأ
 * التوصيل» — وهي اللحظة التي يسأل عنها المشتري أكثر من غيرها. مصدرها
 * `delivery_track_get`، فإن لم يصل ردّها (لا تتبّع بعد، أو مُحي بعد التسليم)
 * يعود الشريط ثلاث مراحل بهدوء بلا رسالة خطأ.
 *
 * والإلغاء نهائي: الشريط كله أحمر بعلامات ✕ بدل ✓ خضراء عالقة عند «مؤكد».
 */
const OrderStages: React.FC<{ booking: any; isRTL: boolean; snap?: DlvSnap | null }> = ({ booking, isRTL, snap }) => {
    const cancelled = booking.status === 'cancelled';
    const ack = booking.status === 'acknowledged' || booking.status === 'completed';
    const done = booking.status === 'completed';
    const showDelivery = booking.fulfillment === 'delivery' && !!snap;
    const started = done || !!snap?.dispatched;
    const steps: Array<{ label: string; filled: boolean }> = [
        { label: isRTL ? 'مؤكد' : 'Confirmed', filled: true },
        { label: isRTL ? 'استلمه التاجر' : 'S. Received', filled: ack },
        ...(showDelivery ? [{ label: isRTL ? 'بدأ التوصيل' : 'On the way', filled: started }] : []),
        { label: isRTL ? 'تم الاستلام' : 'Received', filled: done },
    ];
    const RED = '#ef4444';
    const fill = cancelled ? RED : 'var(--primary)';
    const node = (on: boolean): React.CSSProperties => ({
        width: 28, height: 28, borderRadius: 14,
        background: on ? fill : 'var(--gray-200)',
        color: 'white', display: 'flex', alignItems: 'center',
        justifyContent: 'center', fontSize: '0.8rem',
    });
    const bar = (on: boolean): React.CSSProperties => ({
        flex: 1, height: 3, background: on ? fill : 'var(--gray-200)', borderRadius: 2,
    });
    const col: React.CSSProperties = {
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
        // أربع مراحل على شاشة جوال ضيّقة: عمود أنحف حتى لا يخرج الشريط عن العرض
        minWidth: steps.length > 3 ? 52 : 60,
    };
    const lbl: React.CSSProperties = { fontSize: '0.75rem', fontWeight: 900, color: 'var(--text-primary)', textAlign: 'center' };
    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {steps.map((s, i) => (
                <React.Fragment key={s.label}>
                    {i > 0 && <div style={bar(cancelled || s.filled)} />}
                    <div style={col}>
                        <div style={node(cancelled || s.filled)}>{cancelled ? '✕' : (s.filled ? '✓' : '')}</div>
                        <div style={lbl}>{s.label}</div>
                    </div>
                </React.Fragment>
            ))}
        </div>
    );
};

const Bookings: React.FC = () => {
    const { bookings, language, cancelBooking, user, customAlert, customConfirm, refreshBookings, isAuthReady, storeProfiles } = useApp();
    const history = useHistory();
    // v17.30 — لوحُ شريط الحالة يرسم طلاءَ الرأس: تدرّجُه من `--primary` لا `--header-gradient`،
    // فيختلف عنه ليلاً وفي المواسم — ولوحٌ بلونٍ ثابتٍ كان يُظهر حدّاً فوقه.
    // v17.56 — وارتفاعُ الرأس يُكتب: دائرةُ «اسحب للتحديث» تنزل من تحته (`.taki-pull`).
    const bandRef = useMergedRef(useHeaderHeightRef(), useBandSurface());
    const location = useLocation();
    const isRTL = language === 'ar';
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [highlightedBarcode, setHighlightedBarcode] = useState<string | null>(null);
    // Buyer → merchant report (mirrors the seller's "🚩 إبلاغ" on order
    // cards). ReportDialog + reportRepository persist it to the DB; the
    // v10.79 trigger stamps it as a complaint against this store.
    const [reportStore, setReportStore] = useState<{ id: string; name?: string } | null>(null);
    // v14.07 — «أين طلبي؟»: باركود الطلب المفتوحة خريطته الحيّة (null = مغلقة).
    const [trackBarcode, setTrackBarcode] = useState<string | null>(null);
    // Default to newest-first so the most recently booked order is visible
    // without scrolling — matches what users expect from inbox-style screens.
    const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

    // Safety net — refetch on mount in case a realtime packet was dropped
    // between the booking commit and this page rendering. The optimistic
    // local insert in `bookDeal` already populates state, but a cold
    // navigation (e.g. user opens /bookings from a notification on a
    // different device) needs this to hydrate.
    useEffect(() => {
        refreshBookings();
    }, [refreshBookings, user?.id]);

    // v12.81 — الدفع المباشر لحساب التاجر: وضع طرق الدفع لكل متجر (يُجلب
    // كسولاً عند فتح بطاقة حجز غير مدفوع) + زر «ادفع الآن» يفتح صفحة الدفع
    // المستضافة على بوابة التاجر (الإنشاء والتأكيد خادميان بالكامل).
    const [storePayModes, setStorePayModes] = useState<Record<string, string>>({});
    const [payingBarcode, setPayingBarcode] = useState<string | null>(null);
    useEffect(() => {
        if (!expandedId) return;
        const b = bookings.find(x => x.barcode === expandedId);
        const storeId = b?.deal?.storeId;
        if (!b || !storeId || b.paidAt || (b.status !== 'pending' && b.status !== 'acknowledged')) return;
        if (storePayModes[storeId] !== undefined) return;
        let alive = true;
        supabase.rpc('deal_payment_mode', { p_store_id: storeId }).then(({ data }) => {
            if (alive) setStorePayModes(prev => ({ ...prev, [storeId]: String(data || 'cod') }));
        });
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [expandedId, bookings]);

    const payNow = async (barcode: string) => {
        if (payingBarcode) return;
        setPayingBarcode(barcode);
        try {
            const { data, error } = await supabase.functions.invoke('merchant-pay', {
                body: { op: 'create', barcode, lang: isRTL ? 'ar' : 'en' },
            });
            let payload: any = data;
            if (error) {
                try { payload = await (error as any).context?.json?.(); } catch { /* non-JSON */ }
            }
            if (payload?.url) {
                // 🔴 متصفّحُ النظام — انظر utils/openPayment.ts (آبل/سامسونج باي)
                const { openPaymentUrl } = await import('../utils/openPayment');
                if (await openPaymentUrl(String(payload.url), barcode) === 'paid') {
                    refreshBookings(); reloadActive(); reloadPast();
                    customAlert(isRTL ? '✅ تم الدفع بنجاح' : '✅ Payment completed');
                }
                return;
            }
            if (payload?.error === 'ALREADY_PAID') {
                customAlert(isRTL ? '✅ هذا الحجز مدفوع مسبقاً' : '✅ This booking is already paid');
                refreshBookings(); reloadActive(); reloadPast();
                return;
            }
            throw new Error(payload?.error || 'CREATE_FAILED');
        } catch {
            customAlert(isRTL
                ? '⚠️ تعذّر فتح صفحة الدفع الآن — حاول بعد قليل أو ادفع عند الاستلام.'
                : '⚠️ Could not open the payment page — try again shortly, or pay at pickup.');
        } finally {
            setPayingBarcode(null);
        }
    };

    // العودة من بوابة الدفع: ?paid=1 نجاح مؤكد خادمياً / ?paid=0 لم يكتمل.
    // (يوضع قبل تأثير ?barcode لأن ذاك يستهلك الرابط بـhistory.replace)
    useEffect(() => {
        const paid = new URLSearchParams(location.search).get('paid');
        if (paid === null) return;
        if (paid === '1') {
            customAlert(isRTL
                ? '✅ تم الدفع بنجاح! وصل المبلغ لحساب التاجر مباشرة وحجزك مُعلّم «مدفوع».'
                : '✅ Payment successful! The amount went directly to the merchant and your booking is marked paid.');
        } else {
            customAlert(isRTL
                ? 'ℹ️ لم يكتمل الدفع — يمكنك المحاولة مرة أخرى من زر «ادفع الآن»، أو الدفع عند الاستلام.'
                : 'ℹ️ Payment was not completed — try again with "Pay now", or pay at pickup.');
        }
        refreshBookings();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.search]);

    // Arriving here from the "✅ تم الحجز — انتقل لحجوزاتي" CTA (or any
    // navigation) keeps the previous page's scroll offset, so the user
    // landed in the MIDDLE of the list instead of at the newest booking
    // up top (sortOrder='newest'). Reset to the top on entry — unless a
    // ?barcode= deep-link wants a specific row centred (that effect below
    // handles its own scroll).
    useEffect(() => {
        if (new URLSearchParams(location.search).get('barcode')) return;
        window.scrollTo(0, 0);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Guard against bookings whose `deal` payload didn't come back from the
    // server (e.g. the deal was deleted but the booking row remains). Without
    // this, `b.deal.itemName` throws and blanks the whole page on refresh.
    // v13.28 — القائمتان تأتيان من الخادم بترقيم keyset بدل ترشيح مصفوفة
    // محلية. التاجر/المشتري كثير الطلبات لم يعد ينزّل تاريخه كله عند كل فتح،
    // والبحث يمرّ على محرك التطبيع العربي («قهوه» تجد «قهوة»).
    const {
        bookings: activeRows, total: activeTotal,
        hasMore: activeHasMore, loadingMore: activeLoadingMore, loadMore: activeLoadMore,
        loading: activeLoading, reload: reloadActive,
    } = useBookingBrowse({ scope: 'buyer', state: 'active', query: searchTerm });

    const {
        bookings: pastRows, total: pastTotal,
        hasMore: pastHasMore, loadingMore: pastLoadingMore, loadMore: pastLoadMore,
        loading: pastLoading, reload: reloadPast,
    } = useBookingBrowse({ scope: 'buyer', state: 'past', query: searchTerm });

    // الترتيب على القاعدة تنازلي بطابع الإنشاء؛ زر «الأقدم» يعكس الصفحة
    // المعروضة (وهو ما يتوقعه المستخدم من زر داخل القائمة الظاهرة).
    const sortBookings = (list: any[]) =>
        sortOrder === 'newest' ? list : [...list].reverse();

    /**
     * v16.52 (أمرُ ناصر) — رقمُ الفرع الذي حُجز منه، لا رقمُ المتجر وحده.
     * 🪤 نداءٌ **واحد** لكلّ الطلبات المعروضة مهما كثرت: المعرّفاتُ تُجمَّع
     *    وتُطلب دفعةً — لا طلبٌ لكلّ بطاقة (وهو ما يحوّل ميزةً صغيرةً إلى
     *    جدارِ مقياسٍ عند مشترٍ له عشرون طلباً).
     */
    /**
     * 🔴 الارتدادُ يُقرأ من `storeProfiles` لا من صفّ الحجز: قِيس أن `Deal`
     *    بلا `contactPhone` وأن صفّ الحجز بلا `storePhone` — فارتدادٌ إليهما
     *    كان سيبقى فارغاً أبداً، **ولا يظهر ذلك في أيّ خطأ** لأن رقم الفرع
     *    يُغطّي عليه حين يكون موجوداً.
     */
    const storePhoneOf = (b: any): string => {
        const sp: any = storeProfiles[String(b?.deal?.storeId || '')] || {};
        return String(sp.contactPhone || '');   // v17.32 — العامّ وحده (`sellers_public` بلا `phone`)
    };

    const branchPhones = useBranchPhones(
        useMemo(() => (bookings || []).map((b: any) => b?.locationId), [bookings]));

    const filteredActive = useMemo(() => sortBookings(activeRows),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [activeRows, sortOrder]);
    const filteredPast = useMemo(() => sortBookings(pastRows),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [pastRows, sortOrder]);

    /**
     * v14.08 (بلاغ ناصر ٧) — مرحلة «بدأ التوصيل» في شريط المراحل.
     *
     * تُجلب **مرة واحدة عند فتح البطاقة** لا في حلقة: هذا شريط حالة لا متتبّع،
     * والخريطة الحيّة (زرّ «تتبّع الطلب») هي التي تُحدّث نفسها كل عشر ثوانٍ.
     * و`ok:false` (لم يبدأ التتبّع، أو مُحي بعد التسليم) يُخزَّن كـ`null` فيعود
     * الشريط ثلاث مراحل بلا أي رسالة خطأ في وجه المشتري.
     */
    const [dlvStage, setDlvStage] = useState<Record<string, DlvSnap | null>>({});
    const [confirmingBarcode, setConfirmingBarcode] = useState<string | null>(null);
    /**
     * ما سبق جلبه، مفتاحه «الباركود|حالة الحجز». ربطُه بالحالة مقصود: انتقال
     * الحجز من `pending` إلى `acknowledged` هو بالضبط اللحظة التي يبدأ فيها
     * البثّ (القاعدة ترفضه قبلها بـNOT_ACKNOWLEDGED)، فلو حفظنا اللقطة بالباركود
     * وحده لبقي الشريط عالقاً على ما كان قبل التأكيد ما بقيت الصفحة مفتوحة.
     * وهو ref لا state لأنه سجلٌّ لا يُرسم — وضعُه في الاعتمادات يجعل الـeffect
     * يستدعي نفسه.
     */
    const dlvFetched = React.useRef<Set<string>>(new Set());
    /** حالةُ الحجز المفتوح ونوعه — قيمتان بسيطتان تُبقيان الاعتمادات ثابتة بالقيمة. */
    const expandedDelivery = useMemo(() => {
        if (!expandedId) return null;
        // نبحث في الصفوف المعروضة أيضاً: `bookings` قد لا يحمل الصفحات الأقدم
        // التي جلبها التمرير اللانهائي، فحجزٌ قديم مفتوح كان سيبقى بلا مرحلة رابعة.
        const b: any = bookings.find(x => x.barcode === expandedId)
            || [...activeRows, ...pastRows].find((x: any) => x.barcode === expandedId);
        if (!b || b.fulfillment !== 'delivery') return null;
        return { barcode: expandedId, status: String(b.status || '') };
    }, [expandedId, bookings, activeRows, pastRows]);
    useEffect(() => {
        if (!expandedDelivery) return;
        const { barcode, status } = expandedDelivery;
        const key = `${barcode}|${status}`;
        if (dlvFetched.current.has(key)) return;
        dlvFetched.current.add(key);
        let alive = true;
        (async () => {
            try {
                const { data, error } = await supabase.rpc('delivery_track_get', { p_barcode: barcode });
                if (!alive) return;
                const d: any = error ? null : data;
                setDlvStage(prev => ({ ...prev, [barcode]: dlvSnapOf(d) }));
            } catch {
                // شبكة متعثّرة ⇒ لا مرحلة رابعة ولا إزعاج للمشتري، لكن نُلغي الختم
                // حتى تُعاد المحاولة عند إعادة الفتح بدل تجميد الشريط إلى الأبد.
                if (alive) dlvFetched.current.delete(key);
            }
        })();
        return () => { alive = false; };
    }, [expandedDelivery]);

    // Auto-expand if only one active booking — ONCE per visit (v12.69).
    // كان يعيد فتح الحجز النشط الوحيد بعد كل محاولة إغلاق أو نقر على حجز
    // آخر (يتصارع مع اختيار المستخدم) — الآن يفتح تلقائياً مرة واحدة فقط.
    const autoExpandedRef = React.useRef(false);
    useEffect(() => {
        if (autoExpandedRef.current) return;
        if (filteredActive.length === 1 && !expandedId) {
            autoExpandedRef.current = true;
            setExpandedId(filteredActive[0].barcode);
        }
    }, [filteredActive, expandedId]);

    // When the user lands here from a booking notification (e.g. "✅ تم الحجز بنجاح"
    // or "💬 رسالة جديدة"), the URL carries ?barcode=XXX. Auto-expand that
    // booking, scroll it into view, and pulse a highlight so the chat thread
    // is immediately visible — no manual searching through the list.
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const target = params.get('barcode');
        if (!target) return;
        if (!bookings.some(b => b.barcode === target && b.userId === user?.id)) return;
        setExpandedId(target);
        setHighlightedBarcode(target);
        requestAnimationFrame(() => {
            const el = document.getElementById(`booking-${target}`);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        setTimeout(() => setHighlightedBarcode(null), 3500);
        // v12.69 — استهلاك رابط الإشعار مرة واحدة (سبب «يفتح لي الطلب
        // الخطأ»): كان ?barcode يبقى في العنوان، وكل تحديث لحظي للحجوزات
        // يعيد تشغيل هذا التأثير فيفتح ويمرر للطلب القديم ويخطف نقرة
        // المستخدم على الطلب الآخر. الآن يُزال فور استخدامه فتُحترم النقرات.
        history.replace('/bookings');
    }, [location.search, bookings, user?.id]);

    const copyCode = (code: string) => {
        navigator.clipboard.writeText(code);
        customAlert(isRTL ? '✅ تم نسخ الرمز!' : '✅ Code copied!');
    };

    /* v15.81 — الزائرُ بلا حساب كان يُقال له «لا توجد حجوزات حالياً».
       و«حجوزاتي» في شريط التنقّل **بلا شرط** (BottomNav.tsx)، أي أنّا ندعوه
       إليها ثمّ نُخبره بخبرٍ عن حسابٍ لا يملكه — وهو أوّلُ ما يراه أغلبُ
       الزوّار يومَ الافتتاح. وكلُّ شاشةٍ شقيقة تعرض دعوةَ الدخول
       (Notifications · MyComplaints · Profile · Contests).
       🪤 والشرطُ `isAuthReady && !user?.id` لا `!user` وحده: التحقّق يحتاج
          لحظةً عند التحديث، فمشترٍ له ١٢٠ طلباً كان سيرى «سجّل الدخول»
          تلمع ثم تختفي. (نفسُ ترتيب MyComplaints.tsx.)
       🪤 وموضعُها **بعد كلّ الخطّافات**: عودةٌ مبكّرةٌ قبلها تُسقط الشجرةَ
          عند أوّل تبديل (قاعدةُ `react-hooks/rules-of-hooks`). */
    if (isAuthReady && !user?.id) {
        return (
            <div style={{ minHeight: '100vh', background: 'var(--bg-color)', direction: isRTL ? 'rtl' : 'ltr' }}>
                <div style={{ padding: 'calc(var(--taki-safe-top) + 60px) 20px 60px', textAlign: 'center' }}>
                    <div style={{ fontSize: '3.5rem', marginBottom: 16 }} aria-hidden="true">🎟️</div>
                    <div style={{ fontWeight: 900, color: 'var(--text-primary)', fontSize: '1.05rem' }}>
                        {isRTL ? 'سجّل الدخول لتتابع حجوزاتك' : 'Sign in to follow your bookings'}
                    </div>
                    <div style={{ fontWeight: 700, color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: 8, lineHeight: 1.8 }}>
                        {isRTL
                            ? 'الحجزُ مجّاني، ويبقى رمزُ طلبك ومحادثتُك مع المتجر في حسابك.'
                            : 'Booking is free, and your order code and chat with the store stay in your account.'}
                    </div>
                    <button
                        type="button"
                        onClick={() => history.push('/register')}
                        style={{ marginTop: 20, padding: '13px 30px', borderRadius: 14, border: 'none', background: 'var(--primary)', color: '#fff', fontWeight: 900, cursor: 'pointer' }}
                    >{isRTL ? 'تسجيل الدخول' : 'Sign in'}</button>
                    <div>
                        <button
                            type="button"
                            onClick={() => history.push('/')}
                            style={{ marginTop: 12, padding: '11px 26px', borderRadius: 14, border: '1.5px solid var(--border-color)', background: 'transparent', color: 'var(--text-primary)', fontWeight: 800, cursor: 'pointer' }}
                        >{isRTL ? 'تصفّح العروض' : 'Browse deals'}</button>
                    </div>
                </div>
                <BottomNav />
            </div>
        );
    }

    return (
        <>
        <PullToRefresh isRTL={isRTL} onRefresh={() => {
            // Only the bookings table — the rest of the data on this page
            // (notifications, deals) doesn't need to round-trip on a swipe.
            refreshBookings(); reloadActive(); reloadPast();
            return Promise.resolve();
        }}>
        <div style={{ minHeight: '100vh', background: 'var(--bg-color)', direction: isRTL ? 'rtl' : 'ltr' }}>
            {/* Header */}
            <div ref={bandRef} style={{
                background: 'linear-gradient(135deg, var(--primary), var(--primary-dark))',
                // Use the safe-area inset so the header sits BELOW the notch /
                // status bar instead of riding up under it. Previously the
                // inline padding was 24px top, which on iPhone with notch
                // landed the menu icon right next to the camera cutout.
                padding: 'calc(var(--taki-safe-top) + 14px) 20px 24px',
                borderBottomLeftRadius: 24,
                borderBottomRightRadius: 24,
                position: 'sticky',
                top: 0,
                zIndex: 100,
                boxShadow: '0 4px 20px rgba(var(--primary-rgb), 0.2)'
            }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                    <button onClick={() => setSidebarOpen(true)} aria-label={isRTL ? 'القائمة' : 'Menu'} style={{ background: 'rgba(80, 80, 95, 0.2)', border: 'none', color: 'white', fontSize: '1.4rem', padding: 8, borderRadius: 12, cursor: 'pointer' }}>☰</button>
                    <h1 style={{ color: 'white', fontSize: '1.25rem', fontWeight: 900, margin: 0 }}>{isRTL ? 'حجوزاتي 🎟️' : 'My Bookings 🎟️'}</h1>
                    <div style={{ width: 40 }} />
                </div>
                {/* v16.28 — نفسُ الحقل ونفسُ الوعد في لوحة التاجر (`OrderSearchInput`):
                    رقمُ الطلب · الفاتورة · الجوّال · المنتج، بحثاً على الخادم. */}
                <OrderSearchInput value={searchTerm} onChange={setSearchTerm} isRTL={isRTL} tone="header" />
            </div>

            <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

            <div style={{ padding: '24px 16px 120px' }}>
                {/* Sort toggle — applies to both Active and Past sections.
                    Default is newest-first because a buyer's latest order is
                    almost always what they came to check. */}
                {(filteredActive.length > 0 || filteredPast.length > 0) && (
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        marginBottom: 18,
                        background: 'var(--card-bg)',
                        border: '1px solid var(--border-color)',
                        borderRadius: 14,
                        padding: '8px 12px',
                        boxShadow: 'var(--shadow-sm)',
                    }}>
                        <span style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-secondary, var(--gray-400))' }}>
                            {isRTL ? 'الترتيب:' : 'Sort:'}
                        </span>
                        <div style={{
                            display: 'flex',
                            gap: 4,
                            background: 'var(--body-bg)',
                            borderRadius: 999,
                            padding: 3,
                            flex: 1,
                        }}>
                            <button
                                onClick={() => setSortOrder('newest')}
                                aria-pressed={sortOrder === 'newest'}
                                style={{
                                    flex: 1,
                                    padding: '7px 10px',
                                    borderRadius: 999,
                                    border: 'none',
                                    background: sortOrder === 'newest' ? 'var(--primary)' : 'transparent',
                                    color: sortOrder === 'newest' ? '#ffffff' : 'var(--text-primary)',
                                    fontSize: '0.75rem',
                                    fontWeight: 900,
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap',
                                    minHeight: 36,
                                    transition: 'background 0.18s ease',
                                }}
                            >
                                ⬇️ {isRTL ? 'الأحدث أولاً' : 'Newest first'}
                            </button>
                            <button
                                onClick={() => setSortOrder('oldest')}
                                aria-pressed={sortOrder === 'oldest'}
                                style={{
                                    flex: 1,
                                    padding: '7px 10px',
                                    borderRadius: 999,
                                    border: 'none',
                                    background: sortOrder === 'oldest' ? 'var(--primary)' : 'transparent',
                                    color: sortOrder === 'oldest' ? '#ffffff' : 'var(--text-primary)',
                                    fontSize: '0.75rem',
                                    fontWeight: 900,
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap',
                                    minHeight: 36,
                                    transition: 'background 0.18s ease',
                                }}
                            >
                                ⬆️ {isRTL ? 'الأقدم أولاً' : 'Oldest first'}
                            </button>
                        </div>
                    </div>
                )}

                {/* v14.13 — زرّ تفعيل إشعارات الجوّال: هنا لا عند فتح التطبيق.
                    يظهر لمن له طلبٌ فعلاً، فالإشعار عنده له معنى محدَّد («قُبل
                    طلبك» · «انطلق المندوب» · «اقتربت المهلة»)، ويُخفى بضغطة. */}
                {(activeTotal > 0 || pastTotal > 0) && <PushOptIn place="orders" />}

                {/* Active Bookings Section */}
                {filteredActive.length > 0 && (
                    <div style={{ marginBottom: 40 }}>
                        <h3 style={{ fontSize: '1rem', fontWeight: 900, color: 'var(--primary)', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 10 }}>
                            🚀 {isRTL ? 'حجوزات نشطة' : 'Active Bookings'}
                            <span style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-secondary)' }}>({activeTotal.toLocaleString('en-US')})</span>
                            <div style={{ height: 1, flex: 1, background: 'var(--primary)', opacity: 0.1 }} />
                        </h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                            {filteredActive.map((booking: any) => {
                                const isExpanded = expandedId === booking.barcode;
                                const isHighlighted = highlightedBarcode === booking.barcode;

                                return (
                                    <div key={booking.barcode}
                                        id={`booking-${booking.barcode}`}
                                        {...clickable(
                                            () => setExpandedId(isExpanded ? null : booking.barcode),
                                            isRTL ? `حجز ${booking.deal?.itemName || ''}` : `Booking ${booking.deal?.itemName || ''}`,
                                        )}
                                        aria-expanded={isExpanded}
                                        style={{
                                            background: 'var(--card-bg)',
                                            borderRadius: 24,
                                            padding: 20,
                                            border: isHighlighted ? '2px solid var(--secondary)' : (isExpanded ? '2px solid var(--primary)' : '1px solid var(--border-color)'),
                                            boxShadow: isHighlighted ? '0 0 0 4px rgba(245,158,11,0.18), var(--shadow)' : (isExpanded ? '0 10px 40px rgba(0,0,0,0.1)' : 'var(--shadow-sm)'),
                                            transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                                            cursor: 'pointer',
                                            position: 'relative',
                                            overflow: 'hidden'
                                        }}>
                                        <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                                            <img 
                                                src={thumbUrl(booking.deal?.images?.[0]) || '/logo-mark.png'}
                                                srcSet={thumbSrcSet(booking.deal?.images?.[0]) || undefined}
                                                sizes="96px"
                                                onError={imgFallback(booking.deal?.images?.[0])}
                                                width={65} height={65} 
                                                alt={booking.deal?.itemName || ''}
                                                onClick={(e) => { e.stopPropagation(); if (booking.deal?.storeId) history.push(`/store/${booking.deal.storeId}`); }}
                                                style={{ width: 65, height: 65, borderRadius: 16, objectFit: 'cover', cursor: 'pointer', border: '1px solid var(--border-color)' }} 
                                            />
                                            <div style={{ flex: 1 }}>
                                                <div style={{ fontWeight: 900, fontSize: '1rem', color: 'var(--text-primary)', marginBottom: 4 }}>{booking.deal?.itemName}</div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                                                    <span>{isRTL ? 'التاجر:' : 'Seller:'} {booking.deal?.shopName}</span>
                                                    <span style={{ color: '#f59e0b' }}>★ {(booking.deal as any).rating || (isRTL ? 'جديد' : 'New')}</span>
                                                </div>
                                                {booking.deal?.storeId && (
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); setReportStore({ id: booking.deal.storeId, name: booking.deal.shopName }); }}
                                                        title={isRTL ? 'إبلاغ عن المتجر للإدارة' : 'Report this store to admin'}
                                                        style={{ marginTop: 8, background: 'rgba(239, 68, 68, 0.12)', color: 'var(--danger)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: 10, padding: '5px 12px', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer' }}
                                                    >
                                                        🚩 {isRTL ? 'إبلاغ' : 'Report'}
                                                    </button>
                                                )}
                                            </div>
                                            <div style={{ textAlign: 'end' }}>
                                                <div style={{ 
                                                    fontSize: '0.75rem', 
                                                    fontWeight: 900, 
                                                    padding: '6px 12px', 
                                                    borderRadius: 12,
                                                    background: '#e0f2fe',
                                                    color: '#0284c7',
                                                    marginBottom: 6
                                                }}>
                                                    {booking.status === 'acknowledged' ? (isRTL ? 'قيد التجهيز' : 'Preparing') : (isRTL ? 'مؤكد' : 'Confirmed')}
                                                </div>
                                                {/* v12.81 — شارة الدفع الإلكتروني المباشر لحساب التاجر */}
                                                {booking.paidAt && (
                                                    <div style={{ fontSize: '0.75rem', fontWeight: 900, padding: '5px 10px', borderRadius: 12, background: 'rgba(16, 185, 129, 0.15)', color: '#059669', marginBottom: 6 }}>
                                                        💳 {isRTL ? 'مدفوع' : 'Paid'}
                                                    </div>
                                                )}
                                                <div style={{ fontSize: '1rem', fontWeight: 900, color: 'var(--primary)' }}>{booking.deal?.discountedPrice} {isRTL ? 'ر.س' : 'SAR'}</div>
                                            </div>
                                        </div>

                                        {isExpanded && (
                                            <div className="animate-fade-in" style={{ marginTop: 24, paddingTop: 24, borderTop: '2px dashed var(--gray-100)' }} onClick={e => e.stopPropagation()}>
                                                {/* v12.81 — الدفع المباشر: مدفوع = سطر توثيق، غير مدفوع وتاجره
                                                    يستقبل الدفع الإلكتروني = زر «ادفع الآن» يفتح بوابته المرخصة */}
                                                {booking.paidAt ? (
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.35)', borderRadius: 14, padding: '12px 16px', marginBottom: 20 }}>
                                                        <span style={{ fontSize: '1.2rem' }}>💳</span>
                                                        <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#059669' }}>
                                                            {isRTL
                                                                ? `مدفوع إلكترونياً${booking.paidAmount ? ` — ${booking.paidAmount} ر.س` : ''} (المبلغ في حساب التاجر مباشرة)`
                                                                : `Paid online${booking.paidAmount ? ` — ${booking.paidAmount} SAR` : ''} (funds went directly to the merchant)`}
                                                        </div>
                                                    </div>
                                                ) : ((booking.status === 'pending' || booking.status === 'acknowledged') &&
                                                    // v13.11 (طلب ناصر): لا نعرض «ادفع الآن» لمن اختار الدفع عند الاستلام
                                                    // حتى لا تحصل لخبطة بين التاجر والمشتري (يدفع نقداً عند الاستلام فقط).
                                                    booking.paymentMethod !== 'cod' &&
                                                    ['online', 'both'].includes(storePayModes[booking.deal?.storeId] || '')) && (
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); payNow(booking.barcode); }}
                                                        disabled={payingBarcode === booking.barcode}
                                                        style={{ width: '100%', marginBottom: 20, padding: '14px', borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, #059669, #0d9488)', color: '#fff', fontWeight: 900, fontSize: '0.95rem', cursor: 'pointer', boxShadow: '0 6px 18px rgba(13, 148, 136, 0.35)', opacity: payingBarcode === booking.barcode ? 0.6 : 1 }}
                                                    >
                                                        {payingBarcode === booking.barcode
                                                            ? (isRTL ? '⏳ جاري فتح صفحة الدفع…' : '⏳ Opening payment page…')
                                                            : (isRTL ? '💳 ادفع الآن إلكترونياً — مدى / فيزا / ماستركارد' : '💳 Pay now — mada / Visa / Mastercard')}
                                                    </button>
                                                )}
                                                {/* Timer — v14.10: لا نعرض عدّاداً إلا والساعة تمشي فعلاً.
                                                    طلبٌ مدفوع بالبطاقة لا يُلغى تلقائياً أبداً، وطلب توصيل
                                                    انطلق مندوبه توقّفت مهلته — فعدّادٌ يتناقص عليهما يكذب
                                                    على المشتري ويُفزعه بلا سبب. */}
                                                {holdRunning(booking, dlvStage[booking.barcode]) && booking.expiryTime > Date.now() && (
                                                    <div style={{ background: 'var(--dark)', borderRadius: 16, padding: '12px 20px', marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 800 }}>
                                                            ⏰ {isRTL ? 'ينتهي خلال:' : 'Expires in:'}
                                                        </div>
                                                        <div style={{ color: 'white', fontFamily: 'monospace', fontSize: '1.2rem', fontWeight: 900 }}>
                                                            <BookingTimer expiry={booking.expiryTime} onExpire={() => {}} />
                                                        </div>
                                                    </div>
                                                )}
                                                {/* v14.10 — بديل العدّاد حين تتوقّف المهلة: سطرٌ يقول السبب،
                                                    فلا يظنّ المشتري أن طلبه بلا حماية. */}
                                                {!holdRunning(booking, dlvStage[booking.barcode])
                                                  && (booking.status === 'pending' || booking.status === 'acknowledged') && (
                                                    <div style={{ background: 'var(--dark)', borderRadius: 16, padding: '12px 20px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', fontSize: '0.78rem', fontWeight: 800 }}>
                                                        {booking.paidAt
                                                            ? (isRTL ? '🔒 مدفوع — لا تنتهي مهلته ولا يُلغى تلقائياً'
                                                                     : '🔒 Paid — no deadline, never auto-cancelled')
                                                            : (isRTL ? '⏸ توقّفت المهلة — طلبك قيد التجهيز'
                                                                     : '⏸ Hold paused — your order is being prepared')}
                                                    </div>
                                                )}

                                                {/* Tracker */}
                                                <div style={{ background: 'var(--body-bg)', padding: 20, borderRadius: 20, marginBottom: 24, border: '1px solid var(--border-color)' }}>
                                                    <OrderStages booking={booking} isRTL={isRTL} snap={dlvStage[booking.barcode]} />
                                                    {/* Seller message — always present so the buyer never wonders
                                                        whether the seller saw the order. If the seller wrote a real
                                                        note we show it; otherwise we narrate the order status.
                                                        The italic + lower-opacity style cues "this is auto-generated". */}
                                                    {(() => {
                                                        const realNote = booking.merchantNote;
                                                        let fallback = '';
                                                        if (!realNote) {
                                                            if (booking.status === 'completed') {
                                                                fallback = isRTL ? '✅ تم تسليم طلبك — شكراً لاستخدامك تاكي 💚' : '✅ Order received — thanks for using TAKI 💚';
                                                            } else if (booking.status === 'acknowledged') {
                                                                // v14.08 — طلب توصيل غادر المتجر فعلاً لا يُقال عنه «قيد التجهيز»:
                                                                // نفس اللقطة التي بنى عليها شريط المراحل، فلا يتناقض السطران.
                                                                const st = booking.fulfillment === 'delivery' ? dlvStage[booking.barcode]?.stage : null;
                                                                fallback = st === 'arrived'
                                                                    ? (isRTL ? '📍 وصل المندوب إلى عنوانك.' : '📍 The courier has arrived at your address.')
                                                                    : st === 'on_the_way'
                                                                        ? (isRTL ? '🚚 طلبك في الطريق إليك الآن.' : '🚚 Your order is on the way.')
                                                                        : (isRTL ? '📦 التاجر استلم طلبك وهو قيد التجهيز الآن.' : '📦 The seller received your order and is preparing it now.');
                                                            } else {
                                                                fallback = isRTL ? '⏳ بانتظار التاجر يؤكد استلام طلبك…' : '⏳ Waiting for the seller to acknowledge your order…';
                                                            }
                                                        }
                                                        const noteText = realNote || fallback;
                                                        const isAuto = !realNote;
                                                        return (
                                                            <div style={{ marginTop: 16, padding: 12, background: 'rgba(245, 158, 11, 0.1)', borderRadius: 12, borderRight: isRTL ? '3px solid #f59e0b' : 'none', borderLeft: !isRTL ? '3px solid #f59e0b' : 'none' }}>
                                                                <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#b45309', marginBottom: 4 }}>
                                                                    💬 {isRTL ? 'رسالة التاجر:' : 'Seller Message:'}
                                                                </div>
                                                                <div style={{ fontSize: '0.85rem', color: 'var(--text-primary)', fontWeight: 600, fontStyle: isAuto ? 'italic' : 'normal', opacity: isAuto ? 0.85 : 1 }}>
                                                                    {noteText}
                                                                </div>
                                                            </div>
                                                        );
                                                    })()}
                                                    {booking.notes && (
                                                        <div style={{ marginTop: 8, padding: 12, background: 'rgba(59, 130, 246, 0.08)', borderRadius: 12, borderRight: isRTL ? '3px solid #3b82f6' : 'none', borderLeft: !isRTL ? '3px solid #3b82f6' : 'none' }}>
                                                            <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#1e40af', marginBottom: 4 }}>📝 {isRTL ? 'ملاحظتك:' : 'Your note:'}</div>
                                                            <div style={{ fontSize: '0.85rem', color: 'var(--text-primary)', fontWeight: 600, whiteSpace: 'pre-line', lineHeight: 1.7 }}>{booking.notes}</div>
                                                        </div>
                                                    )}
                                                </div>

                                                {/* v14.06 — توصيل أم استلام؟
                                                    v14.08 (بلاغ ناصر ٧): موضعهما **تحت** شريط المراحل —
                                                    «وكذلك عند المشتري ضع التوصيل والتتبّع تحت الاستلام».
                                                    فالمشتري يقرأ أولاً أين وصل طلبه، ثم كيف سيصله. */}
                                                <FulfillmentStrip booking={booking} isRTL={isRTL} />

                                                {/* v14.07 — «أين طلبي؟» للطلبات الجارية بالتوصيل وحدها.
                                                    لا يظهر للاستلام (لا شيء يُتتبَّع) ولا للطلبات المنتهية
                                                    (الموقع يُمحى عند التسليم).
                                                    v14.08 — قبل أن يؤكّد التاجر استلام الطلب لا يوجد ما
                                                    يُتتبَّع أصلاً (القاعدة ترفض بثّ الموقع بـNOT_ACKNOWLEDGED)،
                                                    فنقول ذلك بسطر هادئ بدل زرٍّ يفتح خريطة فارغة. */}
                                                {booking.fulfillment === 'delivery' && booking.status === 'pending' && (
                                                    <div style={{
                                                        display: 'flex', alignItems: 'center', gap: 10,
                                                        marginBottom: 20, padding: '12px 14px', borderRadius: 14,
                                                        background: 'var(--gray-100)', border: '1px solid var(--border-color)',
                                                    }}>
                                                        <span style={{ fontSize: '1.1rem', lineHeight: 1 }}>⏳</span>
                                                        <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                                                            {isRTL ? 'يبدأ التتبّع بعد أن يؤكّد التاجر استلام طلبك.'
                                                                   : 'Tracking starts once the store acknowledges your order.'}
                                                        </div>
                                                    </div>
                                                )}
                                                {booking.fulfillment === 'delivery' && booking.status === 'acknowledged' && (
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); setTrackBarcode(booking.barcode); }}
                                                        style={{
                                                            width: '100%', marginBottom: 20, padding: '13px',
                                                            borderRadius: 14, border: 'none',
                                                            background: 'linear-gradient(135deg, #3b82f6, #1d4ed8)',
                                                            color: '#fff', fontWeight: 900, fontSize: '0.9rem',
                                                            cursor: 'pointer', boxShadow: '0 6px 18px rgba(59, 130, 246, 0.32)',
                                                        }}
                                                    >
                                                        🚚 {isRTL ? 'تتبّع الطلب على الخريطة' : 'Track order on the map'}
                                                    </button>
                                                )}
                                                {/* v14.10 — «استلمت طلبي»: كان إغلاق الطلب بيد التاجر وحده،
                                                    فطلبٌ وصل فعلاً ونسي التاجر ختمه ينقلب «ملغى» وتُرجَع كميته
                                                    للمخزون فتُباع لشخص آخر. الزرّ لا يظهر إلا بعد أن يعلن
                                                    التاجر انطلاق المندوب — والقاعدة تفرض الشرط نفسه، فالواجهة
                                                    مرآةٌ لا حارس. */}
                                                {/* 🔴 v15.41 (أمرُ ناصر) — كان الزرُّ لطلبات التوصيل وحدها،
                                                    وطلبُ الاستلام من المتجر لا يملك المشتري إغلاقَه أبداً.
                                                    وعلّةُ v14.10 نفسُها قائمةٌ فيه: طلبٌ سُلِّم ونسي التاجرُ
                                                    ختمَه ينقلب «ملغى» وتُباع كمّيتُه مرّةً ثانية. والاستلام
                                                    هو الوضعُ الافتراضيّ — وكلُّ طلبات المنصّة اليوم منه.
                                                    🪤 وشرطُ انطلاق المندوب باقٍ للتوصيل وحده. */}
                                                {/* 🔴 v15.42 (أمرُ ناصر) — ولا يظهر لحظةَ الحجز: مشترٍ يضغطه
                                                    من بيته يُختم طلبُه «مكتملاً» فتُصدَر فاتورتُه الضريبيّة
                                                    ويُخصم المخزون ويفقد حقَّ الإلغاء — وهو لم يذهب أصلاً.
                                                    والمهلةُ من `booked_at`، والقاعدة تفرضها بـP0028. */}
                                                {(booking.status === 'pending' || booking.status === 'acknowledged')
                                                  && (booking.fulfillment !== 'delivery'
                                                      || !!dlvStage[booking.barcode]?.dispatched) && (
                                                  <SelfCloseNotice
                                                    booking={booking}
                                                    beforeAck={(left, hold) => (isRTL
                                                        ? `بانتظار أن يؤكّد المتجر استلام طلبك. وزرّ «استلمت طلبي» يظهر بعد ${hold} من تأكيد المتجر — أو بعد ${left} تلقائياً إن لم يؤكّد.`
                                                        : `Waiting for the store to confirm your order. The “I received my order” button appears ${hold} after the store confirms — or automatically in ${left} if it never does.`)}
                                                    waiting={(left, hold) => (isRTL
                                                        ? `زرّ «استلمت طلبي» يظهر بعد ${left} (${hold} من تأكيد المتجر).`
                                                        : `The “I received my order” button appears in ${left} (${hold} after the store confirmed).`)}
                                                  >
                                                    <button
                                                        disabled={confirmingBarcode === booking.barcode}
                                                        onClick={async (e) => {
                                                            e.stopPropagation();
                                                            if (!(await customConfirm(isRTL
                                                                ? 'تأكيد أنك استلمت الطلب؟ سيُغلق الطلب نهائياً.'
                                                                : 'Confirm you received this order? It will be closed.'))) return;
                                                            setConfirmingBarcode(booking.barcode);
                                                            try {
                                                                await bookingRepository.buyerConfirmReceipt(booking.barcode);
                                                                await Promise.allSettled([reloadActive(), reloadPast()]);
                                                                refreshBookings();
                                                                customAlert(isRTL ? '✅ شكراً — أُغلق الطلب.' : '✅ Thanks — order closed.');
                                                            } catch (err: any) {
                                                                // السببُ بلغة القارئ. لا زرّ صامت.
                                                                customAlert(refusalText(err, isRTL, ['لم يُسجَّل استلامك.', 'Your receipt was not recorded.']));
                                                            } finally {
                                                                setConfirmingBarcode(null);
                                                            }
                                                        }}
                                                        style={{
                                                            width: '100%', marginBottom: 20, padding: '13px',
                                                            borderRadius: 14, border: 'none',
                                                            background: 'linear-gradient(135deg, #10b981, #047857)',
                                                            color: '#fff', fontWeight: 900, fontSize: '0.9rem',
                                                            cursor: confirmingBarcode === booking.barcode ? 'wait' : 'pointer',
                                                            opacity: confirmingBarcode === booking.barcode ? 0.7 : 1,
                                                            boxShadow: '0 6px 18px rgba(16, 185, 129, 0.32)',
                                                        }}
                                                    >
                                                        {confirmingBarcode === booking.barcode
                                                            ? (isRTL ? '⏳ جارٍ التأكيد…' : '⏳ Confirming…')
                                                            : (isRTL ? '✅ استلمت طلبي' : '✅ I received my order')}
                                                    </button>
                                                  </SelfCloseNotice>
                                                )}

                                                {/* v16.52 — اتصالٌ بالفرع الذي حُجز منه (أو بالرقم الموحّد). */}
                                                <BranchContactRow
                                                    branchPhone={booking.locationId ? branchPhones[booking.locationId] : null}
                                                    storePhone={storePhoneOf(booking)}
                                                    branchName={booking.deal?.locations?.find((l: any) => l.id === booking.locationId)?.name || null}
                                                    isRTL={isRTL}
                                                />

                                                {/* Buyer↔Seller chat thread (3+3 cap). Hidden once the
                                                    booking is closed-out so old completed orders don't
                                                    surface chat boxes. */}
                                                {booking.status !== 'cancelled' && (
                                                    <BookingThread barcode={booking.barcode} myRole="buyer" />
                                                )}

                                                {/* v13.59 (طلب ناصر): المشتري يحتاج سنداً مطبوعاً لكل حجز
                                                    نشط ليحاجّ به عند الاستلام — لا للمدفوع إلكترونياً
                                                    وحده. المدفوع تخرج له «فاتورة»، وغير المدفوع «سند
                                                    حجز» (والقالب أصلاً يميّز الحالتين عبر paidOnline). */}
                                                <button
                                                    onClick={(e) => { e.stopPropagation(); printOrderInvoice(buildBookingInvoice(booking, isRTL)); }}
                                                    style={{ width: '100%', padding: '12px', borderRadius: 16, background: 'var(--body-bg)', border: '1px dashed var(--primary)', color: 'var(--primary)', fontWeight: 900, cursor: 'pointer', marginBottom: 20 }}>
                                                    {booking.paidAt
                                                        ? (isRTL ? '🖨 طباعة الفاتورة' : '🖨 Print invoice')
                                                        : (isRTL ? '🖨 طباعة سند الحجز' : '🖨 Print reservation receipt')}
                                                </button>
                                                {/* Code & QR */}
                                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                                        <div style={{ background: 'var(--body-bg)', padding: '10px 24px', borderRadius: 12, letterSpacing: 4, fontWeight: 900, fontSize: '1.2rem', fontFamily: 'monospace' }}>
                                                            {booking.barcode}
                                                        </div>
                                                        <button onClick={() => copyCode(booking.barcode)} aria-label={isRTL ? 'نسخ رمز الحجز' : 'Copy booking code'} style={{ background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 12, padding: '10px', cursor: 'pointer' }}>📋</button>
                                                    </div>
                                                    <div style={{ padding: 12, background: 'var(--card-bg)', borderRadius: 16, border: '1px solid var(--border-color)' }}>
                                                        {/* v14.79 — يُولَّد على الجهاز: كان باركود الحجز يُرسَل
                                                            إلى api.qrserver.com، وتختفي التذكرة إن سقطت الخدمة. */}
                                                        <QrImage value={booking.barcode} size={240} isRTL={isRTL} alt={isRTL ? 'رمز الحجز' : 'Booking QR'} style={{ width: 120, height: 120 }} />
                                                    </div>
                                                    <div style={{ textAlign: 'center', marginTop: 8 }}>
                                                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 800 }}>
                                                            {isRTL ? 'الرمز الاحتياطي:' : 'Backup Code:'} <span style={{ color: 'var(--text-primary)' }}>{booking.backupCode}</span>
                                                        </div>
                                                        {/* v14.18 — الطلب المدفوع لا يُلغى بضغطة: الزرّ يصير
                                                            «طلب إلغاء واسترداد» بتحذير يذكر المبلغ ويشرح المسار.
                                                            🪤 كانت هذه البطاقة نفسها تقول «🔒 مدفوع — لا يُلغى
                                                            تلقائياً» وتحتها زرُّ إلغاء بلا أي شرط. */}
                                                        <RefundAction
                                                            booking={booking}
                                                            onCancel={async () => {
                                                                // v13.71 — ننتظر القاعدة ثم نُعيد تحميل القائمتين:
                                                                // الصفوف تأتي من الخادم (keyset) لا من مصفوفة السياق،
                                                                // فبلا هذا يبقى الحجز الملغى مكانه ولا ينتقل لـ«السابقة».
                                                                await cancelBooking(booking.barcode);
                                                                await Promise.allSettled([reloadActive(), reloadPast()]);
                                                            }}
                                                            onChanged={async () => { await Promise.allSettled([reloadActive(), reloadPast()]); }}
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Past Bookings Section */}
                {filteredPast.length > 0 && (
                    <div>
                        <h3 style={{ fontSize: '1rem', fontWeight: 900, color: 'var(--text-secondary)', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 10 }}>
                            📜 {isRTL ? 'سجل الطلبات السابقة' : 'Past Orders History'}
                            <span style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-secondary)' }}>({pastTotal.toLocaleString('en-US')})</span>
                            <div style={{ height: 1, flex: 1, background: 'var(--gray-200)', opacity: 0.5 }} />
                        </h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                            {filteredPast.map((booking: any) => {
                                const isExpanded = expandedId === booking.barcode;
                                const isHighlighted = highlightedBarcode === booking.barcode;

                                return (
                                    <div key={booking.barcode}
                                        id={`booking-${booking.barcode}`}
                                        {...clickable(
                                            () => setExpandedId(isExpanded ? null : booking.barcode),
                                            isRTL ? `حجز ${booking.deal?.itemName || ''}` : `Booking ${booking.deal?.itemName || ''}`,
                                        )}
                                        aria-expanded={isExpanded}
                                        style={{
                                            background: 'var(--card-bg)',
                                            borderRadius: 24,
                                            padding: 20,
                                            border: isHighlighted ? '2px solid var(--secondary)' : (isExpanded ? '2px solid var(--primary)' : '1px solid var(--border-color)'),
                                            boxShadow: isHighlighted ? '0 0 0 4px rgba(245,158,11,0.18), var(--shadow)' : undefined,
                                            opacity: isExpanded || isHighlighted ? 1 : 0.75,
                                            transition: 'all 0.3s ease',
                                            cursor: 'pointer'
                                        }}>
                                        <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                                            <img 
                                                src={thumbUrl(booking.deal?.images?.[0]) || '/logo-mark.png'}
                                                srcSet={thumbSrcSet(booking.deal?.images?.[0]) || undefined}
                                                sizes="96px"
                                                onError={imgFallback(booking.deal?.images?.[0])}
                                                width={60} height={60} 
                                                alt={booking.deal?.itemName || ''}
                                                onClick={(e) => { e.stopPropagation(); if (booking.deal?.storeId) history.push(`/store/${booking.deal.storeId}`); }}
                                                style={{ width: 60, height: 60, borderRadius: 16, objectFit: 'cover', cursor: 'pointer', border: '1px solid var(--border-color)' }} 
                                            />
                                            <div style={{ flex: 1 }}>
                                                <div style={{ fontSize: '1rem', fontWeight: 900, color: 'var(--text-primary)', marginBottom: 2 }}>{booking.deal?.itemName}</div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                                                    <span>{new Date(booking.bookedAt).toLocaleDateString(isRTL ? 'ar-SA-u-ca-gregory' : 'en-US')}</span>
                                                    <span style={{ color: '#f59e0b' }}>★ {(booking.deal as any).rating || (isRTL ? 'جديد' : 'New')}</span>
                                                </div>
                                                {booking.deal?.storeId && (
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); setReportStore({ id: booking.deal.storeId, name: booking.deal.shopName }); }}
                                                        title={isRTL ? 'إبلاغ عن المتجر للإدارة' : 'Report this store to admin'}
                                                        style={{ marginTop: 8, background: 'rgba(239, 68, 68, 0.12)', color: 'var(--danger)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: 10, padding: '5px 12px', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer' }}
                                                    >
                                                        🚩 {isRTL ? 'إبلاغ' : 'Report'}
                                                    </button>
                                                )}
                                            </div>
                                            <div style={{ 
                                                padding: '8px 16px', 
                                                borderRadius: 14, 
                                                fontSize: '0.8rem', 
                                                fontWeight: 900,
                                                background: booking.status === 'completed' ? 'var(--gray-50)' : '#fff1f2',
                                                color: booking.status === 'completed' ? 'var(--primary)' : '#f43f5e'
                                            }}>
                                                {booking.status === 'completed' ? (isRTL ? 'تم التسليم' : 'Received') : (isRTL ? 'ملغي' : 'Cancelled')}
                                            </div>
                                        </div>

                                        {isExpanded && (
                                            <div className="animate-fade-in" style={{ marginTop: 24, paddingTop: 24, borderTop: '2px dashed var(--gray-100)' }} onClick={e => e.stopPropagation()}>
                                                {/* Tracker Box */}
                                                <div style={{ background: booking.status === 'completed' ? 'var(--gray-100)' : 'var(--gray-50)', padding: 20, borderRadius: 20, marginBottom: 0, border: booking.status === 'completed' ? '1px solid var(--border-color)' : '1px solid var(--border-color)' }}>
                                                    <h4 style={{ fontSize: '0.85rem', fontWeight: 900, color: 'var(--primary)', marginBottom: 16, marginTop: 0, textAlign: isRTL ? 'right' : 'left' }}>
                                                        {booking.status === 'completed' ? (isRTL ? '🎊 تم الاستلام بنجاح!' : '🎊 Order received!') : (isRTL ? 'تفاصيل حالة الحجز:' : 'Booking Status Details:')}
                                                    </h4>
                                                    <OrderStages booking={booking} isRTL={isRTL} snap={dlvStage[booking.barcode]} />
                                                    {booking.status === 'completed' && (
                                                        <div style={{ marginTop: 16, textAlign: 'center', padding: '10px', background: 'var(--gray-100)', borderRadius: 12 }}>
                                                            <div style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--primary)' }}>
                                                                {isRTL ? 'تم تسليم طلبك بنجاح! شكراً لاستخدامك تاكي ✨' : 'You have received your order! Thanks for using Taki ✨'}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                                {/* v14.06 — سجلّ الطلب يوضّح أيضاً كيف سُلِّم */}
                                                <div style={{ marginTop: 16 }}>
                                                    <FulfillmentStrip booking={booking} isRTL={isRTL} />
                                                </div>

                                                {/* v13.11/13 (طلب ناصر): فاتورة لكل طلب منتهٍ للمراجعة —
                                                    المكتمل (كيف حوسب العميل + «الطلب مكتمل»)، والملغي
                                                    («الطلب ملغي» + من ألغاه: العميل/التاجر). */}
                                                <button
                                                    onClick={(e) => { e.stopPropagation(); printOrderInvoice(buildBookingInvoice(booking, isRTL)); }}
                                                    style={{ width: '100%', padding: '12px', borderRadius: 16, background: 'var(--body-bg)', border: '1px dashed var(--primary)', color: 'var(--primary)', fontWeight: 900, cursor: 'pointer', marginTop: 16 }}>
                                                    {isRTL ? '🖨 طباعة الفاتورة' : '🖨 Print invoice'}
                                                </button>
                                                {/* 🔴 v15.53 (شكوى ناصر: «عند اكتمال الطلب لا يظهر تقييم
                                                    المصداقية») — كان التقييمُ **نافذةً عابرة** وحدها: تظهر
                                                    مرّةً عند الاكتمال، فمن أغلقها أو كان جوّالُه في جيبه
                                                    فقد الطريق إليها تماماً. ومدخلٌ دائمٌ على الطلب نفسه
                                                    يجعلها متاحةً متى شاء — وهو ما يَعِد به «الأسئلة
                                                    والأجوبة» نصّاً: «يظهر لك خيار تقييم المتجر». */}
                                                {booking.status === 'completed' && booking.dealId && (
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); history.push(`/deal/${booking.dealId}`); }}
                                                        style={{ width: '100%', padding: '12px', borderRadius: 16, background: 'var(--body-bg)', border: '1px dashed #f59e0b', color: '#b45309', fontWeight: 900, cursor: 'pointer', marginTop: 10 }}>
                                                        {isRTL ? '⭐ قيّم المنتج والمتجر' : '⭐ Rate the product & store'}
                                                    </button>
                                                )}
                                                {/* v14.23 — مسار الاسترداد على الطلبات المنتهية أيضاً.
                                                    الشروط تُحيل مشتري طلبٍ **لم يصل** إلى هذا الزرّ، والتاجر
                                                    يستطيع ختم الطلب «مكتمل» من لوحته دون أن يصل شيء —
                                                    فكان الزرّ يختفي في اللحظة التي يُحتاج فيها. */}
                                                {booking.paidAt && (
                                                    <div style={{ marginTop: 4 }}>
                                                        <RefundAction
                                                            booking={booking}
                                                            onCancel={async () => { /* لا إلغاء لطلب منتهٍ */ }}
                                                            onChanged={async () => { await Promise.allSettled([reloadActive(), reloadPast()]); }}
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* «تصفح العروض» كانت تومض لأن الشرط ينتظر القائمة النشطة فقط
                    بينما السابقة ما زالت تُحمَّل — الآن ننتظر القائمتين معاً،
                    وأثناء التحميل الأول نعرض مؤشراً بدل الشاشة الفارغة. */}
                {(activeLoading || pastLoading) && filteredActive.length === 0 && filteredPast.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '100px 20px' }}>
                        <div className="spinner" style={{ width: 36, height: 36, border: '3px solid var(--gray-200)', borderTopColor: 'var(--primary)', borderRadius: '50%', margin: '0 auto 16px', animation: 'spin 0.8s linear infinite' }} />
                        <div style={{ fontWeight: 800, color: 'var(--text-muted)', fontSize: '0.95rem' }}>{isRTL ? 'جاري تحميل حجوزاتك…' : 'Loading your bookings…'}</div>
                    </div>
                )}
                {!activeLoading && !pastLoading && filteredActive.length === 0 && filteredPast.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '100px 20px' }}>
                        {/* v16.28 — فراغُ البحث ليس فراغَ الحساب: «لا حجوزات» مع
                            زرّ «تصفّح العروض» كانت تكذب على من بحث فلم يجد. */}
                        <div style={{ fontSize: '4rem', marginBottom: 20 }}>{searchTerm.trim() ? '🔍' : '🎟️'}</div>
                        <div style={{ fontWeight: 800, color: 'var(--text-muted)', fontSize: '1.1rem' }}>
                            {emptyOrdersLabel(!!searchTerm.trim(), false, isRTL ? 'لا توجد حجوزات حالياً' : 'No bookings found', isRTL)}
                        </div>
                        <button onClick={() => searchTerm.trim() ? setSearchTerm('') : history.push('/')} style={{ marginTop: 24, padding: '14px 36px', borderRadius: 16, background: 'var(--primary)', color: 'white', border: 'none', fontWeight: 900 }}>
                            {searchTerm.trim() ? (isRTL ? 'مسح البحث' : 'Clear search') : (isRTL ? 'تصفح العروض' : 'Browse Deals')}
                        </button>
                    </div>
                )}
            </div>
        </div>
        </PullToRefresh>
        <InfiniteScrollSentinel
            hasMore={activeHasMore || pastHasMore}
            loading={activeLoadingMore || pastLoadingMore}
            onLoadMore={async () => { if (activeHasMore) await activeLoadMore(); else await pastLoadMore(); }}
            isRTL={isRTL}
        />

        <BottomNav />
        {trackBarcode && (
            <DeliveryTrackMap
                barcode={trackBarcode}
                isRTL={isRTL}
                onClose={() => {
                    // الخريطة الحيّة رأت أحدث حالة؛ فعند إغلاقها نُحدّث لقطة الشريط
                    // مباشرةً (لا نكتفي بإبطالها — إبطالٌ بلا إعادة جلب يُنقص الشريط
                    // مرحلةً بدل أن يُصلحه) وإلا بقي يقول «قيد التجهيز» لطلبٍ رآه
                    // المشتري بعينه في الطريق قبل ثانية.
                    const bc = trackBarcode;
                    setTrackBarcode(null);
                    (async () => {
                        try {
                            const { data, error } = await supabase.rpc('delivery_track_get', { p_barcode: bc });
                            const d: any = error ? null : data;
                            setDlvStage(prev => ({ ...prev, [bc]: dlvSnapOf(d) }));
                        } catch { /* تعذّر التحديث ⇒ يبقى الشريط على آخر لقطة معروفة */ }
                    })();
                }}
            />
        )}
        {reportStore && (
            <ReportDialog
                reportedId={reportStore.id}
                reportedRole="seller"
                reportedName={reportStore.name}
                isRTL={isRTL}
                onClose={() => setReportStore(null)}
            />
        )}
        </>
    );
};

export default Bookings;
