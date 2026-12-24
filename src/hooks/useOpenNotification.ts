import { useEffect } from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import { notificationRepository } from '../repositories/notificationRepository';
import { notificationPath } from '../utils/notificationPath';

/**
 * ضغطةٌ على إشعار الجوّال تصل `/notifications?open=<المعرّف>` (v17.40): يُقرأ الإشعارُ ويُعلَّم
 * مقروءاً، ثمّ تُفتح وجهتُه هو. تُعيد `true` ما دام يُفتح.
 *
 * المعرّفُ وحده يعبر من الجهاز، لا العنوان: فالوجهةُ يقرّرها الموقعُ من صفّ الإشعار، ولا يصل
 * إلى صفٍّ إلّا صاحبُه. وما لم يُقرأ (شبكة · حُذف · لحسابٍ آخر) يُبقي القائمةَ مفتوحة.
 */
export function useOpenNotification(userId: string | undefined, markRead: (id: string) => void): boolean {
    const history = useHistory();
    const id = new URLSearchParams(useLocation().search).get('open');

    useEffect(() => {
        if (!id || !userId) return;
        let live = true;
        void notificationRepository.byId(id).then((n) => {
            if (!live) return;
            if (n && !n.isRead) markRead(n.id);
            history.replace((n && notificationPath(n, userId)) || '/notifications');
        });
        return () => { live = false; };
    }, [id, userId, markRead, history]);

    return !!id;
}
