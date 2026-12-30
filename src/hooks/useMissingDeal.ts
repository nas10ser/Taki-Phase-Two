import { useCallback, useEffect, useRef, useState } from 'react';
import type { Deal } from '../data/mock';
import { dealRepository } from '../repositories/dealRepository';

/**
 * عرضٌ فُتح برابطه وليس في القائمة المحمَّلة: رابطٌ من بوتٍ أو إشعارٍ أو مشاركة، أو عرضٌ قديم. يُسأل عنه الخادمُ وحده
 * ويدخل القائمةَ فتفتح صفحتُه (v13.22). وثلاثةُ أحوالٍ لا تختلط:
 *   · `wait` ما دام الجوابُ في الطريق. (v14.28: كانت الصفحةُ تقول «غير موجود» قبله، فيخرج من فتحه من واتساب.)
 *   · `none` أجاب الخادمُ: لا عرضَ بهذا المعرّف.
 *   · `lost` لم يُجب: يُقال «تعذّر» ويُعاد، بزرّه أو بعودة الإنترنت. (v17.54: كان يُقال «غير موجود» كذلك.)
 *
 * 🪤 وإن خرج من القائمة بعد أن عُرض سُئل عنه من جديد: قد يكون لصاحب الجوّال طلبٌ عليه.
 */
export const useMissingDeal = (id: string | undefined, known: boolean, take: (deals: Deal[], under?: boolean) => void) => {
    const asked = useRef<string | null>(null);
    const [answer, setAnswer] = useState<'wait' | 'none' | 'lost'>('wait');
    const [turn, setTurn] = useState(0);
    const retry = useCallback(() => { asked.current = null; setTurn((n) => n + 1); }, []);

    useEffect(() => {
        if (known) { asked.current = null; return; }
        if (!id || asked.current === id) return;
        asked.current = id;
        setAnswer('wait');
        let alive = true;
        dealRepository.getById(id)
            .then((deal) => {
                if (!alive) return;
                if (!deal) { setAnswer('none'); return; }
                take([deal]);
                void dealRepository.rated(deal).then((d) => take([d], true));     // تلحق به تقييماتُه، ولا تكتب فوق ما تغيّر فيه بعده
            })
            .catch(() => { if (alive) setAnswer('lost'); });
        return () => { alive = false; };
    }, [id, known, take, turn]);

    useEffect(() => {
        if (answer !== 'lost') return;
        window.addEventListener('online', retry);
        return () => window.removeEventListener('online', retry);
    }, [answer, retry]);

    return { answer: asked.current === id ? answer : 'wait' as const, retry };
};
