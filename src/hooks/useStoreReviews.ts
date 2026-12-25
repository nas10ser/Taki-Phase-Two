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

export function useStoreReviews(
    storeId: string | undefined,
    enabled = true,
    filter: ReviewFilter = DEFAULT_REVIEW_FILTER,
) {
    const [rows, setRows] = useState<StoreReview[]>([]);
    const [hasMore, setHasMore] = useState(false);
    const [total, setTotal] = useState(0);
    const [totalAll, setTotalAll] = useState(0);
    const [busy, setBusy] = useState(false);
    const [ready, setReady] = useState(false);
    // 🪤 المؤشّرُ يحمل **قيمةَ مفتاح الفرز** أيضاً: بلا ذلك يُسقط الترقيمُ صفوفاً
    //    في ترتيبِ النجوم والإفادة — قِيس أنه يدور بلا نهاية (كسرةُ v16.94 ①).
    const cursor = useRef<{ at: string; id: string; num: number | null } | null>(null);
    const guard = useRef(0);
    const { sort, minScore, maxScore, query } = filter;

    const fetchPage = useCallback(async (first: boolean) => {
        if (!storeId || !enabled) { setReady(true); return; }
        const run = first ? ++guard.current : guard.current;
        setBusy(true);
        try {
            const { data, error } = await supabase.rpc('browse_store_ratings', {
                p_store_id: storeId,
                p_cursor_at: first ? null : (cursor.current?.at ?? null),
                p_cursor_id: first ? null : (cursor.current?.id ?? null),
                p_limit: PAGE,
                p_sort: sort,
                p_min_score: minScore,
                p_max_score: maxScore,
                p_query: query.trim() || null,
                p_cursor_num: first ? null : (cursor.current?.num ?? null),
            });
            if (guard.current !== run) return;
            if (error) { logger.warn('browse_store_ratings:', error.message); return; }
            const d: any = data || {};
            if (!d.ok) return;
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
                const seen = new Set<string>();
                return next.filter(r => (seen.has(r.id) ? false : (seen.add(r.id), true)));
            });
            setHasMore(!!d.has_more);
            setTotal(Number(d.total) || 0);
            // خادمٌ لم تصله الهجرةُ بعد لا يُرجع `total_all` — فالمرتدُّ هو `total`.
            setTotalAll(Number(d.total_all ?? d.total) || 0);
        } finally {
            if (guard.current === run) { setBusy(false); setReady(true); }
        }
    }, [storeId, enabled, sort, minScore, maxScore, query]);

    useEffect(() => { cursor.current = null; setRows([]); setReady(false); fetchPage(true); }, [fetchPage]);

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
                const gone = await acts.removeRating(dealId, id);
                if (gone) {
                    setRows((prev) => prev.filter((r) => r.id !== id));
                    setTotal((n) => Math.max(0, n - 1));
                    setTotalAll((n) => Math.max(0, n - 1));
                }
                return gone;
            },
        };
    };

    return { rows, hasMore, total, totalAll, busy, ready, mirror, loadMore: () => fetchPage(false), reload: () => fetchPage(true) };
}
