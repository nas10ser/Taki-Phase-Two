/**
 * قائمةُ الإشعارات في التطبيق وعددُ ما لم يُقرأ — موضعٌ واحدٌ لكلّ ما يغيّرهما (v17.54)
 * ═════════════════════════════════════════════════════════════════════
 * يكتب في القائمة خمسة: الجلبُ من الخادم، والنسخةُ المحفوظة على الجهاز، والقناةُ اللحظيّة، والضغطُ على إشعار، والحذف.
 * وكان لكلٍّ سطرُه، فما حذفته الصفحةُ يعود من القائمة أو من نسخةٍ محفوظة. هنا كلُّها دوالُّ: الحالةُ قبلُ ⇒ الحالةُ بعد.
 *
 * 🪤 وتعيد الحالةَ **نفسَها** حين لا يتغيّر شيء: حذفُ ألف إشعارٍ ألفُ حدث، وكلُّ مصفوفةٍ جديدة رسمٌ للتطبيق كلِّه.
 */
import type { AppNotification } from '../repositories/notificationRepository';

/** `whole`: القائمةُ هي كلُّ ما في الصندوق، لا أحدثُ مئةٍ منه وحدها. */
export interface NotifState { uid?: string; rows: AppNotification[]; unread: number; whole?: boolean }
export const NO_NOTIFS: NotifState = { rows: [], unread: 0 };

/** ما حُذف في هذه الجلسة، ورقمُ لحظته. جوابٌ سُئل قبل الحذف لا يعيده، وجوابٌ سُئل بعده هو الحقيقة: ما فيه لم يُحذف. */
let step = 0;
const gone = new Map<string, number>();
export const askedNow = (): number => ++step;
export const isGone = (id: string | undefined): boolean => !!id && gone.has(id);
export const withoutGone = (rows: AppNotification[], asked = 0): AppNotification[] => {
    rows.forEach(n => { if ((gone.get(n.id) ?? Infinity) < asked) gone.delete(n.id); });
    return rows.some(n => gone.has(n.id)) ? rows.filter(n => !gone.has(n.id)) : rows;
};

/** ما قاله الخادم. والعددُ منه يشمل ما حُذف بعد أن سُئل. */
export const fetched = (uid: string, rows: AppNotification[], unreadTotal: number, asked = 0, late: AppNotification[] = [], whole = false): NotifState => {
    const kept = withoutGone(rows, asked), came = late.filter(n => !rows.some(r => r.id === n.id));     // وصل بعد أن سُئل: ليس في الجواب
    return {
        uid, whole,
        rows: came.concat(kept),
        unread: Math.max(0, unreadTotal - rows.filter(n => gone.has(n.id) && !n.isRead).length) + came.filter(n => !n.isRead).length,
    };
};

/** كم ممّا في `page` خالفته القائمةُ: حُذف أو قُرئ على جهازٍ آخر. وما هو أقدمُ من القائمة لا تقول فيه شيئاً. */
export const against = ({ uid, rows, unread, whole }: NotifState, page: AppNotification[]): number => {
    if (!uid) return 0;                                     // لم تُقرأ بعد
    const here = new Map(rows.map(n => [n.id, n])), oldest = whole ? 0 : rows.length ? rows[rows.length - 1].createdAt : Infinity;
    const left = withoutGone(page).filter(n => here.has(n.id) || n.createdAt <= oldest), drawn = new Set(page.map(n => n.id));
    // ما وصل ولم يُرسم على الصفحة بعدُ من العدد كذلك: وإلّا ستر جديدٌ لم يُقرأ قديماً قُرئ على جهازٍ آخر
    const open = left.filter(n => !(here.get(n.id) ?? n).isRead).length + rows.filter(n => !n.isRead && !drawn.has(n.id)).length;
    return page.length - left.length + Math.max(0, open - unread);
};

export const arrived = (s: NotifState, n: AppNotification): NotifState =>
    (gone.has(n.id) || s.rows.some(r => r.id === n.id) ? s : { ...s, rows: [n, ...s.rows], unread: s.unread + (n.isRead ? 0 : 1) });

const setRead = (s: NotifState, id: string | undefined, isRead: boolean): NotifState => {
    const row = s.rows.find(r => r.id === id);
    if (!row || row.isRead === isRead) return s;
    return { ...s, rows: s.rows.map(r => (r === row ? { ...r, isRead } : r)), unread: Math.max(0, s.unread + (isRead ? -1 : 1)) };
};
export const read = (s: NotifState, id: string): NotifState => setRead(s, id, true);

export const allRead = (s: NotifState): NotifState => ({ ...s, rows: s.rows.map(r => (r.isRead ? r : { ...r, isRead: true })), unread: 0 });

/** حُذف واحد. وقد يصل خبرُه مرّتين (جوابُ الحذف وحدثُه اللحظيّ) فلا يُنقَص العددُ إلا مرّة. */
export const dropped = (s: NotifState, n: AppNotification): NotifState => {
    if (gone.has(n.id)) return s;
    gone.set(n.id, ++step);
    const here = s.rows.find(r => r.id === n.id);
    return { ...s, rows: here ? s.rows.filter(r => r !== here) : s.rows, unread: Math.max(0, s.unread - ((here ?? n).isRead ? 0 : 1)) };
};

/**
 * حُذف جملةً: يخرج من القائمة كلُّ ما يصدق عليه `which`، ولا يُعدّ «محذوفاً» حتى يقوله جوابُ الخادم بعده:
 * ما ضاع خبرُ قراءته على الشبكة بقي في القاعدة غيرَ مقروء، فيعود إلى القائمة. `all`: لم يبقَ إلّا ما في القائمة.
 */
export const droppedMany = (s: NotifState, which: (n: AppNotification) => boolean, all: boolean): NotifState => {
    const rows = s.rows.filter(n => !which(n)), unreadIn = (l: AppNotification[]) => l.filter(n => !n.isRead).length;
    if (rows.length === s.rows.length && !all) return s;
    return { ...s, rows, unread: all ? unreadIn(rows) : Math.max(0, s.unread - unreadIn(s.rows) + unreadIn(rows)) };
};

/** قُرئ أو حُذف على جهازٍ آخر أو من البوت. */
export interface NotifChange { eventType?: string; new?: { id?: string; is_read?: boolean } | null; old?: { id?: string } | null }
export const changed = (s: NotifState, c: NotifChange): NotifState => {
    if (c.eventType !== 'DELETE') return setRead(s, c.new?.id, !!c.new?.is_read);
    const row = s.rows.find(r => r.id === c.old?.id);
    if (!row && c.old?.id && !gone.has(c.old.id)) gone.set(c.old.id, ++step);
    return row ? dropped(s, row) : s;
};
