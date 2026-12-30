/**
 * قائمةُ الإشعارات للتطبيق كلِّه (v17.54): أحدثُ مئةٍ، وعددُ ما لم يُقرأ من الجدول كلِّه.
 * الانتقالاتُ في `utils/notifState.ts`، وهنا موضعُها من الشاشة والخادم والنسخة المحفوظة على الجهاز.
 *
 * 🪤 تعذُّرُ الجلب ليس «لا إشعارات»: كان يُفرغ القائمةَ والجرسَ ويكتب الفراغَ في النسخة المحفوظة.
 * 🪤 والحالةُ في مرجعٍ أوّلاً ثمّ تُرسم: نقصُ العدد داخل مُحدِّثِ حالةٍ أخرى يقع مرّتين حين يعيد React تشغيلَه.
 */
import { useMemo, useRef, useState } from 'react';
import { notificationRepository, type AppNotification } from '../repositories/notificationRepository';
import { readSnapshot, writeSnapshot } from '../utils/snapshotCache';
import { NO_NOTIFS, against, allRead, arrived, askedNow, changed, dropped, droppedMany, fetched, isGone, read, type NotifChange, type NotifState } from '../utils/notifState';

const WINDOW = 100;

export function useNotifList() {
    const now = useRef<NotifState>(NO_NOTIFS);
    const [shown, setShown] = useState<NotifState>(NO_NOTIFS);
    const asked = useRef(0), answered = useRef(0), soon = useRef<ReturnType<typeof setTimeout>>();

    const acts = useMemo(() => {
        const put = (next: NotifState) => {
            const was = now.current;
            if (next === was) return;
            now.current = next;
            if (next.uid && next.rows !== was.rows) writeSnapshot('notif_' + next.uid, next.rows);
            setShown(next);
        };
        /** أحدثُ مئةٍ من الخادم. جوابٌ سبقه جوابُ سؤالٍ أحدثَ منه، أو لحسابٍ خرج، لا يُرسم. (والسؤالُ الأحدثُ إن تعذّر لا يُسقط ما قبله.) */
        const load = async (uid: string, isCurrent: () => boolean = () => true): Promise<boolean> => {
            const mine = ++asked.current, at = askedNow(), had = new Set(now.current.rows.map(n => n.id));
            const p = await notificationRepository.browsePage(null, WINDOW);
            if (!p.ok) return false;
            if (mine < answered.current || !isCurrent()) return true;
            answered.current = mine;
            put(fetched(uid, p.rows, p.unreadTotal, at, now.current.rows.filter(n => n.userId === uid && !had.has(n.id)), !p.hasMore));
            return true;
        };
        return {
            load,
            /** ما حُفظ على الجهاز من المرّة السابقة، حتى يصل جوابُ الخادم. */
            restore: (uid: string) => {
                const kept = readSnapshot<AppNotification[]>('notif_' + uid);
                if (kept) put(fetched(uid, kept, kept.filter(n => !n.isRead).length));
            },
            clear: () => { answered.current = ++asked.current; put(NO_NOTIFS); },
            add: (n: AppNotification) => put(arrived(now.current, n)),
            change: (c: NotifChange) => {
                const { uid, rows } = now.current, id = c.eventType === 'DELETE' ? c.old?.id : c.new?.id, elsewhere = !!id && !isGone(id) && !rows.some(n => n.id === id);
                put(changed(now.current, c));
                // حُذف أو قُرئ على جهازٍ آخر ما ليس في المئة: عددُ ما لم يُقرأ لا يُعرف إلّا من الخادم، فيُسأل مرّةً بعد أن تهدأ الأحداث.
                if (elsewhere && uid) { clearTimeout(soon.current); soon.current = setTimeout(() => { if (now.current.uid === uid) void load(uid); }, 800); }
            },
            markRead: (id: string) => {
                const { uid, rows } = now.current, beyond = !rows.some(n => n.id === id);
                put(read(now.current, id));
                // أقدمُ من المئة: ليس في القائمة، فعددُه من الخادم بعد أن يُكتب.
                void notificationRepository.markAsRead(id).then(() => { if (beyond && uid && now.current.uid === uid) void load(uid); });
            },
            markAllRead: (uid: string) => { put(allRead(now.current)); void notificationRepository.markAllAsRead(uid); },
            against: (page: AppNotification[]) => against(now.current, page),
            /** حُذف واحد: يخرج من القائمة والعدد والنسخة المحفوظة. */
            drop: (n: AppNotification) => put(dropped(now.current, n)),
            /** حُذف جملةً: يخرج ما حُذف حالاً، ثمّ يُسأل الخادمُ عمّا بقي. */
            dropMany: async (uid: string, which: (n: AppNotification) => boolean, all: boolean) => {
                if (now.current.uid !== uid) {       // تبدّل الحسابُ أثناء الحذف: نسختُه المحفوظة وحدها
                    const kept = readSnapshot<AppNotification[]>('notif_' + uid);
                    if (kept) writeSnapshot('notif_' + uid, kept.filter(n => !which(n)));
                    return;
                }
                put(droppedMany(now.current, which, all));
                await load(uid);
            },
        };
    }, []);

    return { rows: shown.rows, unread: shown.unread, acts };
}
