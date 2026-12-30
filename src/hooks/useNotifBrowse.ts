/**
 * useNotifBrowse — إشعارات المستخدم صفحةً صفحة (v14.26) + بحثٌ وحذف (v14.63)
 * ═══════════════════════════════════════════════════════════════════════
 * 🪤 قبله: الشاشة تعرض مصفوفة الحالة العامة، وهي أحدث ١٠٠ صفّ. قِيس على
 * الإنتاج: حساب بـ٧٤٧ إشعاراً ⇒ ٦٤٧ غير مرئية، بلا زرّ ولا رسالة ولا أي أثر
 * يدلّ على أن هناك المزيد.
 *
 * الصفحات تأتي من `browse_notifications` بترقيم المفتاح. وما يصل لحظياً
 * (ريل-تايم) يبقى في الحالة العامة، فنَدمج الاثنين ونزيل التكرار بالمعرّف —
 * وإلا لظهر الإشعار الجديد مرّتين، أو لما ظهر حتى تُحدَّث الصفحة.
 *
 * v14.63 — **البحث من الخادم** لا من الصفحة المحمّلة (وإلا عاد العيب نفسه:
 * من له ٧٥٠ إشعاراً يبحث في آخر ٤٠).
 * 🪤 وأثناء البحث لا يُدمج ما وصل لحظياً: رسالةٌ جديدة لا تطابق البحث كانت
 * ستقفز إلى نتائج بحثٍ لا تخصّها.
 *
 * v17.54 — ما حُذف هنا يخرج من قائمة التطبيق معه (`list`)، فلا يعود منها إلى هذه الصفحة؛
 * والتعذّرُ يُقال (`failed`) ولا يُرسم «لا توجد إشعارات».
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { notificationRepository, AppNotification, type NotifPage } from '../repositories/notificationRepository';
import { askedNow, withoutGone } from '../utils/notifState';

/** كنافذة قائمة التطبيق (`useNotifList`): كانت أربعين، فضغطةُ «عرض المزيد» تأتي بما هو معروضٌ منها أصلاً ولا يتغيّر شيء. */
const PAGE = 100;

/** قائمةُ التطبيق نفسُها (`useNotifList`): تُخبَر بما حُذف هنا، وتُسأل عمّا على الصفحة ممّا لم يبقَ كما هو. */
export interface NotifListActs {
    drop: (n: AppNotification) => void;
    against: (page: AppNotification[]) => number;
    dropMany: (uid: string, which: (n: AppNotification) => boolean, all: boolean) => Promise<void>;
}

/** `live` و`bell` قائمةُ التطبيق وعددُ ما لم يُقرأ في الجدول كلِّه: رقمُ الجرس نفسُه، فلا يختلفان. */
export function useNotifBrowse(userId: string | undefined, live: AppNotification[], bell: number, query: string, list: NotifListActs) {
    const [pages, setPages] = useState<AppNotification[]>([]);
    const [hasMore, setHasMore] = useState(false);
    const [busy, setBusy] = useState(false);
    const [ready, setReady] = useState(false);
    const [failed, setFailed] = useState(false);
    const [known, setKnown] = useState(false);          // أجاب الخادمُ مرّةً: قبلها لا عددَ يُقال، ولا «هذه كلُّ إشعاراتك»
    /** `q`: السؤالُ الذي أجابه الخادم. ما على الشاشة قبل جوابٍ يخصّها ليس «كلَّ إشعاراتك»، ولا لها «عرض المزيد». */
    const [totals, setTotals] = useState<{ total: number; matched: number | null; q: string }>({ total: 0, matched: 0, q: '' });
    const cursor = useRef<{ at: string; id: string } | null>(null);
    /** أحدثُ ما عدّه آخرُ جواب. `null`: كان جوابَ بحثٍ، ولا يقول ما أحدثُ ما في الصندوق. */
    const newest = useRef<number | null>(null);
    const guard = useRef(0), depth = useRef(0), asking = useRef(0);      // `asking`: كم سؤالاً عن العدد في الطريق
    depth.current = pages.length;
    const q = query.trim(), answered = totals.q === q;

    const draw = useCallback((p: NotifPage, more: boolean, at: number) => {
        setBusy(false); setReady(true); setFailed(!p.ok);
        if (!p.ok) return;                          // ما على الشاشة يبقى، ومعه «تعذّر التحميل»
        cursor.current = p.cursor;
        if (!more) newest.current = q ? null : p.rows[0]?.createdAt ?? 0;
        const rows = withoutGone(p.rows, at), hidden = p.rows.length - rows.length;     // حُذف والجوابُ في الطريق: ليس في عدده
        setPages(prev => (more ? prev.concat(rows) : rows));
        setHasMore(p.hasMore);
        setKnown(true);
        if (!more) setTotals({ total: p.total - hidden, matched: p.matched - hidden, q });     // وما وصل بعد الجواب الأوّل يُعدّ وحده (`came`)
    }, [q]);

    /** من أوّلها، و`upTo`: بقدر ما كان معروضاً. من حمّل ثلاثمئةٍ لا يعود إلى مئةٍ لأنّ واحداً حُذف على جهازٍ آخر. */
    const loadFirst = useCallback(async (upTo = 0) => {
        if (!userId) { setReady(true); return; }
        const run = ++guard.current;
        setBusy(true); setFailed(false); asking.current += 1;
        const at = askedNow(), first = await notificationRepository.browsePage(null, PAGE, q);
        asking.current -= 1;
        let last = first, rows = first.rows;
        while (last.ok && last.hasMore && last.cursor && rows.length < upTo && guard.current === run) {
            last = await notificationRepository.browsePage(last.cursor, PAGE, q);
            rows = rows.concat(last.rows);
        }
        if (guard.current === run) draw({ ...first, ok: last.ok, rows, cursor: last.cursor, hasMore: last.hasMore }, false, at);  // وإلّا: تبديلُ حسابٍ أو بحثٍ أثناء الجلب
    }, [userId, q, draw]);
    const reload = useCallback(() => { void loadFirst(depth.current); }, [loadFirst]);
    /** السؤالُ القائمُ الآن وما أمامه، لمن انتظر الخادمَ ثمّ يُعيد القراءة: قد كُتب بحثٌ أو مُسح أثناء انتظاره. */
    const now = useRef({ loadFirst, pages });
    now.current = { loadFirst, pages };

    useEffect(() => { setKnown(false); newest.current = null; }, [userId]);
    useEffect(() => { setPages([]); setReady(false); cursor.current = null; void loadFirst(); }, [loadFirst]);
    // تعذّر، ثمّ عاد الإنترنت: يُعاد بلا ضغطة.
    useEffect(() => {
        if (!failed) return;
        window.addEventListener('online', reload);
        return () => window.removeEventListener('online', reload);
    }, [failed, reload]);

    const loadMore = useCallback(async () => {
        if (busy || !hasMore || !cursor.current) return;
        const run = guard.current;
        setBusy(true); setFailed(false);
        const at = askedNow(), p = await notificationRepository.browsePage(cursor.current, PAGE, q);
        if (guard.current === run) draw(p, true, at);
    }, [busy, hasMore, q, draw]);

    /** ما نقص العددُ لأجله: ضغطتان على واحدٍ حذفٌ واحد. ولا يُسأل عنه `withoutGone`: خبرُ حذفه بالبثّ قد يسبق جوابَه. */
    const lowered = useRef(new Set<string>());
    /** حذفُ إشعارٍ واحد. `false`: تعذّر، والإشعارُ باقٍ في مكانه. */
    const remove = useCallback(async (n: AppNotification): Promise<boolean> => {
        const run = guard.current, quiet = !asking.current;
        if (!await notificationRepository.remove(n.id)) return false;
        const counted = !lowered.current.has(n.id) && (pages.some(x => x.id === n.id) || newest.current === null || n.createdAt <= newest.current);     // وما وصل بعد آخر جوابٍ ليس في عدده
        lowered.current.add(n.id);
        list.drop(n);
        setPages(prev => prev.filter(x => x.id !== n.id));
        // وعددٌ سُئل عنه أثناء الحذف قد يعدّه جوابُه وقد لا يعدّه: يُسأل ثانيةً
        if (!quiet || guard.current !== run) void now.current.loadFirst(depth.current);
        else if (counted) setTotals(t => ({ ...t,
            total: Math.max(0, t.total - 1),
            matched: t.matched && t.matched - 1,
        }));
        return true;
    }, [list, pages]);

    /** حذفٌ جملةً: `upTo` كلُّ ما كُتب حتى ذلك الوقت، وبلا وقتٍ ما قُرئ وحده. يعيد العددَ، و`null`: تعذّر ولم تتغيّر الشاشة. */
    const removeMany = useCallback(async (upTo?: string): Promise<number | null> => {
        if (!userId) return 0;
        const n = await notificationRepository.removeMany(userId, upTo ? { upTo } : { readOnly: true });
        if (!n) return n;
        const last = upTo ? Date.parse(upTo) : 0;
        const which = upTo ? (x: AppNotification) => x.createdAt <= last : (x: AppNotification) => x.isRead;
        setPages(prev => prev.filter(x => !which(x)));
        setTotals(t => ({ ...t, total: Math.max(0, t.total - n), matched: t.q ? null : Math.max(0, t.total - n) }));     // كم منها من نتائج البحث؟ يقوله الجوابُ القادم
        await Promise.all([list.dropMany(userId, which, !!upTo), now.current.loadFirst(now.current.pages.filter(x => !which(x)).length)]);
        return n;
    }, [userId, list]);

    /** كم في الصندوق الآن وما وقتُ أحدثِه — يُسأل الخادمُ قبل «حذف الكل»: ما يصل بعد السؤال يبقى. `null`: تعذّر. */
    const latest = useCallback(async () => {
        const p = await notificationRepository.browsePage(null, 1);
        return p.ok ? { upTo: p.cursor?.at || '', total: p.total, unread: p.unreadTotal } : null;
    }, []);

    // الدمج: الصفحات هي الأساس، وما وصل لحظياً يُضاف فوقها. المعرّف يمنع
    // الازدواج، والحالة الحيّة تفوز لأنها تحمل «قُرئ» بعد الضغط مباشرة.
    const rows = useMemo(() => {
        const map = new Map<string, AppNotification>();
        for (const n of withoutGone(pages)) if (n.userId === userId) map.set(n.id, n);     // ورسمةُ من دخل بعد غيره لا تحمل شيئاً لمن قبله
        const mine = live.filter(n => n.userId === userId);
        for (const n of mine) {
            // أثناء البحث: نحدّث ما هو معروضٌ أصلاً (حالة «قُرئ») ولا نُقحم جديداً.
            if (q && !map.has(n.id)) continue;
            map.set(n.id, n);
        }
        return Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
    }, [pages, live, userId, q]);

    // وما وصل بعد آخر جوابٍ يُضاف إلى عدده. (وبعد جواب بحثٍ لا: لا يقول ما أحدثُ ما في الصندوق.)
    const came = useMemo(() => {
        const last = newest.current;
        return last === null ? [] : live.filter(n => n.userId === userId && n.createdAt > last && !pages.some(p => p.id === n.id));
    }, [live, pages, userId]);

    // حُذف أو قُرئ على جهازٍ آخر بعضُ ما على هذه الصفحة، ولو لم يصل خبرُه (جوّالٌ كان نائماً): ما عليها وعددُها من الخادم.
    const behind = list.against(pages);
    useEffect(() => { if (!behind) return; const t = setTimeout(() => { void loadFirst(depth.current); }, 900); return () => clearTimeout(t); }, [behind, loadFirst]);
    // حُذف ما على الشاشة واحداً واحداً وبقي غيرُه: يأتي وحده، ولا يُقال «لا يوجد».
    const bare = ready && !busy && !failed && hasMore && !rows.length;
    useEffect(() => { if (bare) void loadFirst(); }, [bare, loadFirst]);
    /** قُرئ واحدٌ من هذه الصفحة، أو قُرئت كلُّها (بلا معرّف): الخادمُ علّم كلَّ ما في الجدول، لا ما على الشاشة وحده. */
    const seen = useCallback((id?: string) => {
        setPages(prev => prev.map(n => (n.isRead || (id && n.id !== id) ? n : { ...n, isRead: true })));
    }, []);

    return {
        rows, hasMore: answered && hasMore, whole: known && answered && !hasMore && !failed, busy, ready, failed, known, loadMore, reload, remove, removeMany, latest,
        seen, total: totals.total + came.length, matched: answered ? totals.matched : null, unread: Math.max(bell, rows.filter(n => !n.isRead).length), searching: !!q,
    };
}
