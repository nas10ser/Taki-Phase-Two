import { useCallback, useEffect, useRef, useState } from 'react';
import {
    bookingRepository,
    mapBookingRow,
    BOOKINGS_PAGE_SIZE,
    type Booking,
    type BookingBrowseParams,
    type BookingBrowseResult,
    type BookingCursor,
} from '../repositories/bookingRepository';
import { useApp } from '../context/AppContext';
import { retryWhenSeen } from '../utils/retryWhenSeen';

/**
 * v13.28 — قائمة طلبات مدفوعة من الخادم بترقيم keyset.
 *
 * نفس عقد `useDealBrowse`: تأجيل الكتابة، حارس أجيال يُلغي نتائج طلب فات
 * أوانه، وحارس تكرار بالباركود. الفرق أن مفتاح الترتيب هنا طابع الإنشاء
 * والباركود — فالصفحة المئة تكلّف القاعدة ما تكلّفه الأولى مهما بلغ عدد طلبات
 * التاجر.
 */
export interface BookingBrowseState {
    bookings: Booking[];
    total: number;
    totalCapped: boolean;
    hasMore: boolean;
    loading: boolean;
    loadingMore: boolean;
    loadMore: () => Promise<void>;
    reload: () => void;
}

const QUERY_DEBOUNCE_MS = 320;
/** أكثرُ ما تُعيد القراءةُ الهادئةُ قراءتَه ممّا حُمِّل، وما يقبله الخادمُ في النداء. */
const CATCH_UP_ROWS = 200, SERVER_PAGE = 50;
/** قراءةٌ لم تصل تُعاد وحدها، بتباعدٍ يتضاعف حتى هذا الحدّ. */
const RETRY_FIRST = 4_000, RETRY_MAX = 30_000;

export const useBookingBrowse = (
    params: Omit<BookingBrowseParams, 'cursor'>,
    opts?: { pageSize?: number; enabled?: boolean }
): BookingBrowseState => {
    const pageSize = opts?.pageSize ?? BOOKINGS_PAGE_SIZE;
    const enabled = opts?.enabled !== false;

    const rawQuery = (params.query || '').trim();
    const [typedQuery, setTypedQuery] = useState(rawQuery);
    useEffect(() => {
        if (rawQuery === typedQuery) return;
        if (!rawQuery) { setTypedQuery(''); return; }
        const t = setTimeout(() => setTypedQuery(rawQuery), QUERY_DEBOUNCE_MS);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rawQuery]);

    const [bookings, setBookings] = useState<Booking[]>([]);
    const [total, setTotal] = useState(0);
    const [totalCapped, setTotalCapped] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(enabled);
    const [loadingMore, setLoadingMore] = useState(false);
    const [reloadKey, setReloadKey] = useState(0);

    const paramsRef = useRef(params);
    paramsRef.current = { ...params, query: typedQuery || null };

    const cursorRef = useRef<BookingCursor | null>(null);
    const genRef = useRef(0);
    const busyRef = useRef(false);
    const loadingRef = useRef(false);
    const missedRef = useRef(false);      // طُلبت قراءةٌ هادئةٌ وأخرى جارية: تُعاد بعدها
    /** ما تعذّر يُعاد بعد `ms`. و`stop` قائمةٌ ما دامت إعادةٌ منتظَرة. */
    const retry = useRef<{ stop: (() => void) | null; ms: number }>({ stop: null, ms: RETRY_FIRST });
    const again = (run: () => void) => {
        retry.current.stop?.();
        retry.current.stop = retryWhenSeen(() => { retry.current.stop = null; run(); }, retry.current.ms);
        retry.current.ms = Math.min(RETRY_MAX, retry.current.ms * 2);
    };

    // 🔴 v17.54 — ومن تركها مفتوحةً ثمّ خرج ودخل غيرُه من لسانٍ آخر بقيت أمامه طلباتُ الأوّل وأرقامُ استلامها.
    const { lastBookingEvent, user } = useApp();
    const me = user?.id ?? '';
    const [owner, setOwner] = useState(me);
    const mine = owner === me;

    const sig = [me, enabled, pageSize, typedQuery, params.scope, params.state]
        .map(v => String(v ?? '')).join('|');

    useEffect(() => {
        const gen = ++genRef.current;
        if (!mine) { setBookings([]); setTotal(0); setHasMore(false); setOwner(me); }
        hush();                                         // هذه القراءةُ تغني عمّا كان ينتظر
        missedRef.current = false;
        loadingRef.current = enabled && !!me;
        const heard = seenSeqRef.current;
        if (!enabled || !me) { setBookings([]); setLoading(enabled); return; }     // لم يُعرف صاحبُها بعد: يُنتظر، ولا يُقال «لا توجد حجوزات»
        cursorRef.current = null;
        busyRef.current = false;
        setLoadingMore(false);                          // 🪤 و«المزيد» الذي قُطع لا يُنهيه أحد: كان زرُّه يبقى «جاري التحميل…» بعد كلّ بحث
        setLoading(true);
        bookingRepository.browse({ ...paramsRef.current, cursor: null, limit: pageSize })
            .then(res => {
                if (gen !== genRef.current) return;
                // 🔴 v17.56 — لم يصل الجواب: تبقى «نقرأ» وتُعاد، ولا يُقال «لا طلبات» لقراءةٍ فشلت.
                if (res.failed) {
                    again(() => setReloadKey(k => k + 1));
                    return;
                }
                retry.current.ms = RETRY_FIRST;
                show(res.bookings, res, res);
                loadingRef.current = false;
                setLoading(false);
                if (missedRef.current || heard !== seenSeqRef.current) later(0);      // وقع أثناءها ما قد لا يحمله جوابُها
            });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sig, reloadKey]);

    const show = (rows: Booking[], first: BookingBrowseResult, last: BookingBrowseResult) => {
        setBookings(rows);
        setTotal(first.total);
        setTotalCapped(first.totalCapped);
        setHasMore(last.hasMore);
        cursorRef.current = last.cursor;
    };

    const loadMore = useCallback(async () => {
        if (busyRef.current || !cursorRef.current) return;
        const gen = genRef.current;
        busyRef.current = true;
        setLoadingMore(true);
        try {
            const res = await bookingRepository.browse({
                ...paramsRef.current, cursor: cursorRef.current, limit: pageSize,
            });
            if (gen !== genRef.current || res.failed) return;       // ما حُمِّل يبقى، ومؤشّرُه مكانه: تُطلب من جديد
            setBookings(prev => {
                const seen = new Set(prev.map(b => b.barcode));
                return prev.concat(res.bookings.filter(b => !seen.has(b.barcode)));
            });
            setHasMore(res.hasMore);
            cursorRef.current = res.cursor;
        } finally {
            if (gen === genRef.current) { busyRef.current = false; setLoadingMore(false); }
            if (missedRef.current) later(0);
        }
    }, [pageSize]);

    const reload = useCallback(() => later(0), []);

    // ─────────────────────────────────────────────────────────────
    // v13.80 — القائمة صارت حيّة (بلاغ ناصر: «الطلب اكتمل ووصلني الإشعار
    // والبطاقة ما زالت في الجارية ولم تنتقل للسجل»).
    //
    // القائمة مُرقَّمة من الخادم (v13.28)، فكانت جامدة بين النداءات: الريل‑تايم
    // يحدّث مصفوفة السياق وحدها. الآن نستهلك الحدث الخام من السياق ونتصرّف
    // بأقلّ تدخّل ممكن:
    //   • صفّ معروض تغيّرت حالته وما زال ينتمي لهذه القائمة → **ترقيع في مكانه**
    //     (بلا نداء شبكة، وبلا فقدان الصفحات المُحمَّلة ولا موضع التمرير).
    //   • صفّ معروض لم يعد ينتمي (اكتمل/أُلغي في قائمة «الجارية») → يُنزع فوراً
    //     ويُنقص العدّاد.
    //   • صفّ **دخل** هذه القائمة للتوّ (طلب جديد، أو انتقل إلى «السابقة») →
    //     إعادة تحميل مُجمَّعة، لأن الصفّ يحتاج بيانات العرض المرفقة من الخادم.
    //   • v17.56 — `SYNC` (عاد من الخلفية، أو عاد البثُّ بعد انقطاع)، أو حدثٌ سبقه غيرُه ولم نره
    //     (حدثان في رسمةٍ واحدة) → نفسُ الإعادة: ما فات لا يُعاد بثُّه.
    //
    // تعريف «الجارية/السابقة» هنا يطابق `browse_bookings` حرفياً:
    // مكتمل أو ملغى = سابق، وما عداه = جارٍ.
    // ─────────────────────────────────────────────────────────────
    const listRef = useRef<Booking[]>(bookings), moreRef = useRef(hasMore);
    listRef.current = bookings;
    moreRef.current = hasMore;
    const seenSeqRef = useRef(lastBookingEvent?.seq ?? 0);     // ما وقع قبل أن تُفتح تقرؤه قراءتُها الأولى
    const rtReloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const hush = () => {
        if (rtReloadTimer.current) clearTimeout(rtReloadTimer.current);
        retry.current.stop?.();
        rtReloadTimer.current = retry.current.stop = null;
    };
    useEffect(() => hush, []);

    // تجميع نصف ثانية يمنع عاصفة نداءات حين تتغيّر عدة طلبات معاً.
    const later = (ms = 500) => {
        if (rtReloadTimer.current) clearTimeout(rtReloadTimer.current);
        rtReloadTimer.current = setTimeout(() => { rtReloadTimer.current = null; void catchUp.current(); }, ms);
    };

    /**
     * v17.56 — قراءةٌ هادئة: بعدد ما حُمِّل، وما على الشاشة يبقى حتى يصل بدلُه. وفشلُها لا يمسح شيئاً.
     * 🪤 ولا تُزاحم قراءةً جارية (الأولى، أو «المزيد»): تنتظرها، وما حُمِّل أثناءها يُعيدها لا يضيع. والأولى إن فشلت وتنتظر
     *    إعادتَها فليست جارية: تُعاد الآن، وكانت «نقرأ» تبقى وقد عاد الخادمُ وعادت العلامة.
     */
    const catchUp = useRef(async () => {});
    catchUp.current = async () => {
        if (!enabled || !me || !mine) return;
        if (loadingRef.current && retry.current.stop) { setReloadKey(k => k + 1); return; }
        missedRef.current = loadingRef.current || busyRef.current;
        if (missedRef.current) return;
        retry.current.stop?.();
        retry.current.stop = null;
        const gen = genRef.current, had = listRef.current.length, heard = seenSeqRef.current;
        const want = Math.min(CATCH_UP_ROWS, Math.max(pageSize, had));
        let rows: Booking[] = [], at: BookingCursor | null = null, first: BookingBrowseResult | null = null, last: BookingBrowseResult;
        do {
            last = await bookingRepository.browse({
                ...paramsRef.current, cursor: at, limit: Math.min(SERVER_PAGE, want - rows.length),
            });
            if (gen !== genRef.current) return;
            if (last.failed) { again(() => { void catchUp.current(); }); return; }
            first = first || last;
            rows = rows.concat(last.bookings);
            at = last.cursor;
        } while (at && rows.length < want);
        // وصل حدثٌ أو حُمّلت صفحةٌ أثناءها: جوابُها قد يسبقهما، فلا يُعيد إلى «النشطة» طلباً أُغلق للتوّ
        if (busyRef.current || heard !== seenSeqRef.current || listRef.current.length > had) { later(); return; }
        retry.current.ms = RETRY_FIRST;
        // ومن حمّل أكثرَ ممّا يُعاد يبقى له ما بعده، ومؤشّرُه مكانه: كانت قائمتُه تقصر وهو يقرؤها.
        // 🪤 وما بعد آخرِ ما أُعيد وحدَه. ومن أُعيد كلُّ ما حمّله لا بقيّةَ له: طلبٌ أُغلق في الغيبة كان يبقى «نشطاً» في ذيلها.
        const old = listRef.current, end = rows[rows.length - 1]?.barcode;
        const met = last.cursor && had > want ? old.findIndex(b => b.barcode === end) : -1, rest = met < 0 ? [] : old.slice(met + 1);
        show(rows.concat(rest), first, rest.length ? { ...last, hasMore: moreRef.current, cursor: cursorRef.current } : last);
    };

    useEffect(() => {
        if (!lastBookingEvent || lastBookingEvent.seq === seenSeqRef.current) return;
        const { type, row, seq } = lastBookingEvent;
        const skipped = seq - seenSeqRef.current > 1;
        seenSeqRef.current = seq;
        if (!enabled) return;
        if (type === 'SYNC' || skipped) later(type === 'SYNC' ? 0 : 500);

        const barcode = row?.barcode;
        if (!barcode) return;

        const known = listRef.current.some(b => b.barcode === barcode);

        if (type === 'DELETE') {
            if (known) {
                setBookings(prev => prev.filter(b => b.barcode !== barcode));
                setTotal(t => Math.max(0, t - 1));
            }
            return;
        }

        // هل يخصّ هذا الصفّ دور هذه القائمة أصلاً؟ (لوحة التاجر تعرض قوائم
        // التاجر، وصفحة الحجوزات قوائم المشتري — ونفس الحساب قد يكون الطرفين.)
        const scope = paramsRef.current.scope || 'buyer';
        const mineHere = scope === 'seller' ? row.store_id === user?.id : row.user_id === user?.id;
        if (!mineHere && !known) return;

        const state = paramsRef.current.state || 'all';
        const isPast = row.status === 'completed' || row.status === 'cancelled';
        const belongs = state === 'all' ? true : (state === 'active' ? !isPast : isPast);

        if (known) {
            if (belongs) {
                setBookings(prev => prev.map(b => b.barcode === barcode ? mapBookingRow(row, b.deal) : b));
            } else {
                setBookings(prev => prev.filter(b => b.barcode !== barcode));
                setTotal(t => Math.max(0, t - 1));
            }
            return;
        }

        if (belongs) {
            // دخل القائمة للتوّ — نحتاج صفّاً كاملاً من الخادم (مع العرض المرفق).
            later();
        } else if (state === 'active' && moreRef.current) later();      // أُغلق ما لم يُحمَّل بعد: العددُ فوق القائمة ينقص
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lastBookingEvent?.seq, enabled, user?.id]);

    // وقبل أن يصل جوابُه لا يُرسم له شيءٌ من قائمة من سبقه، ولا رسمةً واحدة
    if (!mine) return { bookings: [], total: 0, totalCapped: false, hasMore: false, loading: enabled, loadingMore: false, loadMore, reload };
    return { bookings, total, totalCapped, hasMore, loading, loadingMore, loadMore, reload };
};

export default useBookingBrowse;
