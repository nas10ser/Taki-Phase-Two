import { useCallback, useEffect, useRef, useState } from 'react';
import { notificationRepository, type AppNotification } from '../repositories/notificationRepository';
import { playSound } from '../services/notificationSound';
import { PUSH_ARRIVED_EVENT } from '../native/capacitor';

const FORGET_MS = 300_000;

/** «أوّلُ مرّة؟» لكلّ معرّف — ويُنسى ما مضى عليه خمسُ دقائق. */
const firstTime = () => {
    const seen = new Map<string, number>();
    return (id: string): boolean => {
        const now = Date.now();
        seen.forEach((at, k) => { if (now - at > FORGET_MS) seen.delete(k); });
        if (seen.has(id)) return false;
        seen.set(id, now);
        return true;
    };
};

/**
 * إشعارٌ وصل وتاكي مفتوح (v17.40): يدخل القائمةَ ومعه نغمةٌ وشريطٌ أعلى الشاشة — مرّةً لكلّ إشعار.
 *
 * وله طريقان: القناةُ اللحظيّة، و(في التطبيق) إشعارُ الجوّال نفسُه — النظامُ لا يعرضه والتطبيقُ مفتوح
 * (`capacitor.config.ts`)، فلو انقطعت القناةُ لحظتَها ضاع. وأيُّهما سبق كفى.
 *
 * 🔴 ولا `new Notification(…)` من الصفحة: يرمي على الجوّال (أندرويد وآيفون، وثيقةُ MDN) فيأخذ معه ما
 *    بعده — وكان ما بعده النغمةَ والشريط. وعلى الحاسوب كان إشعاراً ثانياً فوق إشعار الجهاز (`sw.js`).
 */
export function useNotificationArrival(userId: string | undefined, add: (n: AppNotification) => void) {
    const [inAppBanner, setInAppBanner] = useState<AppNotification | null>(null);
    const dismissInAppBanner = useCallback(() => setInAppBanner(null), []);

    // عدّادان لا واحد: إشعارٌ كتبته هذه الشاشةُ نغمتُه لحظةَ كتابته، وشريطُه حين يعود من القناة.
    const [firstTone] = useState(firstTime);
    const [firstBanner] = useState(firstTime);
    const soundNotification = useCallback((id: string) => { if (firstTone(id)) playSound(); }, [firstTone]);

    // صاحبُ الشاشة **الآن** لا لحظةَ بدأ الجلب: الحسابُ قد يتبدّل في مكانه.
    const me = useRef(userId);
    useEffect(() => { me.current = userId; }, [userId]);
    const arrive = useCallback((n: AppNotification) => {
        if (n.userId !== me.current) return;
        add(n);
        if (firstBanner(n.id)) setInAppBanner(n);
        soundNotification(n.id);
    }, [add, firstBanner, soundNotification]);

    useEffect(() => {
        const onPush = (e: Event) => {
            void notificationRepository.byId((e as CustomEvent<string>).detail).then((n) => { if (n) arrive(n); });
        };
        window.addEventListener(PUSH_ARRIVED_EVENT, onPush);
        return () => window.removeEventListener(PUSH_ARRIVED_EVENT, onPush);
    }, [arrive]);

    return { inAppBanner, dismissInAppBanner, soundNotification, arrive };
}
