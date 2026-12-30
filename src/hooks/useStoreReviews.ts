/**
 * useStoreReviews — مراجعات المتجر صفحةً صفحة (v14.27)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🪤 قبله: صفحة العرض تعرض `storeReviews.slice(0, 5)` — خمساً، ولا زرّ ولا
 * رسالة ولا أي أثر يدلّ على السادسة. ومصدر تلك الخمس نفسه مسقوف: المراجعات
 * تُحمَّل مع صفحة العروض بسقفٍ **واحد لثلاثين عرضاً** (٣٠٠ صفّاً)، فعرضٌ رائج
 * قد يبتلع الحصّة ويُجوّع البقية.
 *
 * المتوسط والعدد يبقيان من `deals.rating_avg`/`rating_count` المثبَّتين على
 * الصفّ، فلا يتأثّران بالصفحة — وهو نهج المتاجر العالمية نفسه.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { logger } from '../utils/logger';

const PAGE = 10;

export interface StoreReview {
    id: string;
    dealId: string;
    itemName?: string;
    userId: string;
    userName: string;
    score: number;
    comment: string;
    date: string;
    reply?: string;
    repliedBy?: string;
    likeCount?: number;
    likedBy?: string[];
    /**
     * v15.79 — بوليانيّان يُحسبان في القاعدة بدل تسليم المعرّفات.
     * 🔴 كانت `browse_store_ratings` تُعيد `SELECT rt.*`، أي `user_id`
     *    (معرّفُ مصادقةِ المُقيِّم) و`liked_by` (معرّفاتُ كلّ من أعجبه) إلى
     *    **أيّ زائرٍ مجهول** — فبترقيم المتاجر تُبنى خريطةُ «أيُّ حسابٍ قيَّم
     *    أيَّ متجرٍ وأعجبه»، وهي بيانُ سلوكٍ شخصيّ لا حاجةَ للشاشة به.
     * 🪤 والشاشةُ تدمج صفوفَ هذه الدالّة بصفوفٍ تُقرأ من الجدول مباشرةً
     *    (ولها الشكلُ الكامل)، فالقارئُ يقبل الشكلين كليهما.
     */
    isMine?: boolean;
    likedByMe?: boolean;
}

const fromRow = (r: any): StoreReview => ({
    id: r.id,
    dealId: r.deal_id,
    itemName: r.item_name ?? undefined,
    userId: r.user_id ?? '',          // لم تعُد الدالّةُ تُسلّمه — `isMine` بديله
    userName: r.user_name,
    score: Number(r.score) || 0,
    comment: r.comment ?? '',
    // بتوقيت الجهاز — toISOString (UTC) يُرجع اليوم للوراء قبل ٣ فجراً
    date: r.created_at
        ? (() => { const d = new Date(r.created_at);
                   return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })()
        : '',
    reply: r.reply ?? undefined,
    repliedBy: r.replied_by ?? undefined,
    likeCount: Number(r.like_count) || 0,
    // بلا هذا يظهر إعجابُ المستخدم مُلغًى على الصفحات المجلوبة من الخادم،
    // فيضغط مرّة ثانية ويُلغي إعجابه وهو يظنّ أنه يضيفه. والقاعدةُ تحسبه
    // الآن (`liked_by_me`) فلا تُسلَّم مصفوفةُ المعجبين إلى أحد.
    likedBy: Array.isArray(r.liked_by) ? r.liked_by : [],
    likedByMe: r.liked_by_me === true,
    isMine: r.is_mine === true,
});

/**
 * v16.94 — المرشِّحاتُ الثلاثة (أمرُ ناصر: «سوِّ الفلتر الثلاثة كلها»).
 * 🪤 و`totalAll` منفصلٌ عن `total` عمداً: عدّادُ الترويسة **لا يتبع البحث**
 *    (درسُ v16.31 — «نشطة (٧)» كانت تصير «(١)» لمجرّد أن التاجر يكتب حرفاً).
 */
export interface ReviewFilter {
    sort: 'new' | 'highest' | 'helpful';
    /** نطاقُ النجوم: null = الكلّ. */
    minScore: number | null;
    maxScore: number | null;
    query: string;
}

export const DEFAULT_REVIEW_FILTER: ReviewFilter = {
    sort: 'new', minScore: null, maxScore: null, query: '',
};

export const reviewFilterActive = (f: ReviewFilter): boolean =>
    f.sort !== 'new' || f.minScore !== null || f.maxScore !== null || f.query.trim() !== '';

/** ما يفعله القارئُ بتعليقٍ من القائمة — كما يقدّمه `AppContext`. */
export interface ReviewActs {
    toggleRatingLike: (dealId: string, ratingId: string) => Promise<{ liked: boolean; likeCount: number } | null>;
    removeRating: (dealId: string, ratingId: string) => Promise<boolean>;
    addReply: (dealId: string, ratingId: string, text: string) => Promise<boolean>;
}

/** `loading` · `failed`: لا يُقال «لا توجد تقييمات» قبل أن يجيب الخادم، ولا حين يتعذّر (v17.54). */
export type ReviewsState = 'loading' | 'ready' | 'failed';

export function useStoreReviews(
    storeId: string | undefined,
    enabled = true,
    filter: ReviewFilter = DEFAULT_REVIEW_FILTER,
) {
    const [rows, setRows] = useState<StoreReview[]>([]);
    const [hasMore, setHasMore] = useState(false);
    const [total, setTotal] = useState(0);
    const [totalAll, setTotalAll] = useState<number | null>(null);     // `null`: لم يُجب بعد، وليس صفراً
    const [busy, setBusy] = useState(false);
    const [state, setState] = useState<ReviewsState>('loading');
    const [moreFailed, setMoreFailed] = useState(false);               // تعذّرت صفحةٌ تالية، وما قبلها أمامه
    // 🪤 المؤشّرُ يحمل **قيمةَ مفتاح الفرز** أيضاً: بلا ذلك يُسقط الترقيمُ صفوفاً
    //    في ترتيبِ النجوم والإفادة — قِيس أنه يدور بلا نهاية (كسرةُ v16.94 ①).
    const cursor = useRef<{ at: string; id: string; num: number | null } | null>(null);
    const guard = useRef(0);
    /** كم سُئل عن العدد حتى الآن، وكم سؤالاً منها في الطريق، ورقمُ السؤال الذي على الشاشة عددُه. */
    const asks = useRef({ sent: 0, open: 0, told: 0 });
    /** حُذفت هنا: جوابٌ سُئل قبل حذفها لا يعيدها ولا يعدّها. */
    const gone = useRef(new Set<string>());
    const { sort, minScore, maxScore, query } = filter;

    /** سؤالٌ بالترشيح القائم. ورقمُه: العددُ لأحدث سؤالٍ طلباً، لا لآخر جوابٍ وصولاً. */
    const ask = useCallback(async (from: typeof cursor.current, limit: number) => {
        const nth = ++asks.current.sent;
        asks.current.open += 1;
        try {
            const { data, error } = await supabase.rpc('browse_store_ratings', {
                p_store_id: storeId,
                p_cursor_at: from?.at ?? null,
                p_cursor_id: from?.id ?? null,
                p_limit: limit,
                p_sort: sort,
                p_min_score: minScore,
                p_max_score: maxScore,
                p_query: query.trim() || null,
                p_cursor_num: from?.num ?? null,
            });
            if (error) logger.warn('browse_store_ratings:', error.message);
            const d: any = error ? null : data;
            return { d: d?.ok ? d : null, nth };
        } finally { asks.current.open -= 1; }
    }, [storeId, sort, minScore, maxScore, query]);

    const tally = useCallback((d: any, nth: number) => {
        if (nth < asks.current.told) return;
        asks.current.told = nth;
        setTotal(Number(d.total) || 0);
        // خادمٌ لم تصله الهجرةُ بعد لا يُرجع `total_all` — فالمرتدُّ هو `total`.
        setTotalAll(Number(d.total_all ?? d.total) || 0);
    }, []);

    const fetchPage = useCallback(async (first: boolean) => {
        if (!storeId || !enabled) return;
        const run = first ? ++guard.current : guard.current;
        let ok = false;
        setBusy(true); setMoreFailed(false);
        if (first) setState(s => (s === 'failed' ? 'loading' : s));
        try {
            const { d, nth } = await ask(first ? null : cursor.current, PAGE);
            if (guard.current !== run || !d) return;
            ok = true;
            const raw: any[] = Array.isArray(d.rows) ? d.rows : [];
            const last = raw[raw.length - 1];
            if (last) cursor.current = {
                at: last.created_at, id: last.id,
                num: sort === 'highest' ? Number(last.score) || 0
                   : sort === 'helpful' ? Number(last.like_count) || 0
                   : null,
            };
            setRows(prev => {
                const next = first ? raw.map(fromRow) : prev.concat(raw.map(fromRow));
                // حارس: صفحةٌ تُعاد بنفس المؤشّر لن تُضاعف الصفوف.
                const seen = new Set<string>(gone.current);
                return next.filter(r => (seen.has(r.id) ? false : (seen.add(r.id), true)));
            });
            setHasMore(!!d.has_more);
            tally(d, nth);
        } finally {
            if (guard.current === run) { setBusy(false); setMoreFailed(!ok && !first); setState(s => (ok || s === 'ready' ? 'ready' : 'failed')); }     // وما عُرض من قبلُ يبقى
        }
    }, [storeId, enabled, sort, ask, tally]);

    useEffect(() => { cursor.current = null; setRows([]); setHasMore(false); setTotal(0); setState('loading'); fetchPage(true); }, [fetchPage]);
    useEffect(() => { setTotalAll(null); }, [storeId]);
    const reload = useCallback(() => { void fetchPage(true); }, [fetchPage]);
    /** حُذف واحدٌ وسؤالٌ في الطريق: يُسأل عن العدد وحده بعد حذفه، وما حُمّل على الشاشة يبقى. */
    const recount = useRef<() => Promise<void>>();
    recount.current = async () => {
        const run = guard.current, { d, nth } = await ask(null, 1);
        if (d && guard.current === run) tally(d, nth);
    };
    // تعذّر، ثمّ عاد الإنترنت: يُعاد بلا ضغطة.
    useEffect(() => {
        if (state !== 'failed') return;
        window.addEventListener('online', reload);
        return () => window.removeEventListener('online', reload);
    }, [state, reload]);

    /**
     * v17.45 — الأفعالُ نفسُها، ونتيجتُها على صفوف هذه القائمة أيضاً. `AppContext` لا يعرف إلّا التعليقاتِ المحمَّلةَ مع
     * العروض؛ فتعليقٌ من صفحةٍ تالية (أو أيُّ تعليقٍ أثناء الترشيح) كان يبقى كما هو بعد ردٍّ أو إعجابٍ نجح، والمحذوفُ يبقى ظاهراً.
     */
    const mirror = (acts: ReviewActs): ReviewActs => {
        const patch = (id: string, change: Partial<StoreReview>) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...change } : r)));
        return {
            addReply: async (dealId, id, text) => {
                const saved = await acts.addReply(dealId, id, text);
                if (saved) patch(id, { reply: text.trim() || undefined });
                return saved;
            },
            toggleRatingLike: async (dealId, id) => {
                const now = await acts.toggleRatingLike(dealId, id);
                if (now) patch(id, { likedByMe: now.liked, likedBy: [], likeCount: now.likeCount });
                return now;
            },
            removeRating: async (dealId, id) => {
                const { sent, open } = asks.current;
                const deleted = await acts.removeRating(dealId, id);
                if (deleted && !gone.current.has(id)) {        // وضغطتان على واحدٍ حذفٌ واحد
                    gone.current.add(id);
                    setRows((prev) => prev.filter((r) => r.id !== id));
                    // وعددٌ سُئل عنه أثناء الحذف قد يعدّه جوابُه وقد لا يعدّه: يُسأل ثانيةً
                    if (open || asks.current.sent !== sent) void recount.current?.();
                    else { setTotal((n) => Math.max(0, n - 1)); setTotalAll((n) => n && n - 1); }
                }
                return deleted;
            },
        };
    };

    return { rows, hasMore, total, totalAll, busy, state, moreFailed, mirror, loadMore: () => fetchPage(false), reload };
}
