/**
 * useStoreDeals — عروضُ متجرٍ واحدٍ كلُّها: صفحةُ المتجر ولوحةُ التاجر (v17.54)
 * ═════════════════════════════════════════════════
 * القائمةُ في السياق نافذةٌ على المنصّة، وقد لا تحوي من هذا المتجر شيئاً. يسأل هذا الخطّافُ عن عروضه وحدها ويضع الجوابَ
 * فيها، ويسأل ثانيةً حين يعود الإنترنت أو يعود صاحبُ الجوّال بعد غياب: فما حُذف في غيابه يخرج.
 *
 * 🪤 كانت كلُّ صفحةٍ تسأل مرّةً وتبتلع الفشل، وتعليقُها يقول «الاستطلاع الدوري يغطّي». والاستطلاعُ يجلب أحدثَ صفحةٍ في المنصّة
 *    كلِّها لا عروضَ هذا المتجر. فمن فتح المتجرَ والشبكةُ منقطعةٌ قيل له «لا توجد عروض حالياً».
 */
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { dealRepository } from '../repositories/dealRepository';

/** غيابٌ أقصرُ من هذا لا يستحقّ سؤالاً جديداً. */
const FRESH_MS = 60_000;

export type StoreDealsState = 'loading' | 'ready' | 'failed';

/** `unrated`: وصلت العروضُ وتعذّرت تقييماتُها. */
export const useStoreDeals = (storeId: string | undefined): { state: StoreDealsState; unrated: boolean; retry: () => Promise<void> } => {
    const { takeDeals } = useApp();
    const [state, setState] = useState<StoreDealsState>('loading');
    const [unrated, setUnrated] = useState(false);
    const ask = useRef<() => Promise<void>>(async () => {});

    useEffect(() => {
        if (!storeId) return;
        let alive = true, busy = false, at = 0;
        const run = async () => {
            if (busy) return;
            busy = true;
            setState(s => s === 'failed' ? 'loading' : s);
            const answer = await dealRepository.getByStore(storeId);
            busy = false;
            if (!alive) return;
            if (answer.ok) { at = answer.unrated ? 0 : Date.now(); setUnrated(!!answer.unrated); takeDeals(answer, d => d.storeId === storeId); }
            setState(s => answer.ok || s === 'ready' ? 'ready' : 'failed');   // وما عُرض من قبلُ يبقى إن تعذّر التجديد
        };
        const back = () => { if (document.visibilityState === 'visible' && Date.now() - at > FRESH_MS) void run(); };
        ask.current = run;
        setState('loading'); setUnrated(false);
        void run();
        document.addEventListener('visibilitychange', back);
        window.addEventListener('online', back);
        return () => {
            alive = false;
            document.removeEventListener('visibilitychange', back);
            window.removeEventListener('online', back);
        };
    }, [storeId, takeDeals]);

    return { state, unrated, retry: () => ask.current() };
};
