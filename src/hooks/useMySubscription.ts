import { useCallback, useEffect, useRef, useState } from 'react';
import { authService } from '../services/authService';
import { supabase } from '../services/supabaseClient';
import { subscriptionRepository } from '../repositories/subscriptionRepository';
import type { MySubscription } from '../utils/subscription';

/**
 * حالةُ اشتراك صاحب الجلسة — قراءةٌ واحدةٌ لكلّ الشاشات، تتجدّد وحدها (v17.45)
 *
 * تُعاد عند العودة إلى التطبيق، وحين يتغيّر صفُّ المتجر في القاعدة: ما تفعله الإدارةُ (باقةٌ · أيّامٌ
 * مجّانيّة) يظهر لصاحبه بلا إعادة فتح.
 *
 * `unknown` ليست «منتهية»: قراءةٌ تعذّرت، أو خادمٌ لم تبلغه هجرةُ v17.45 ⇒ لا بطاقةَ ولا قفل، والقاعدةُ وحدها
 * تمنع النشر إن لزم. وما عُرف مرّةً لا يُنسى بقراءةٍ تعذّرت بعده.
 */
export interface MySubscriptionRead {
    status: 'loading' | 'ready' | 'unknown';
    sub: MySubscription | null;
    /** سقفُ مواقع المتجر — يُعرف على الخادم القديم أيضاً. */
    maxLocations: number | null;
    reload: () => Promise<void>;
}

interface Known { uid: string; status: 'ready' | 'unknown'; sub: MySubscription | null; maxLocations: number | null }

/** قناةٌ لكلّ تركيب: المكتبةُ تُعيد القناةَ القائمة بالاسم نفسِه، وإضافةُ مستمعٍ إليها بعد اشتراكها ترمي. */
let channels = 0;

/** العودةُ إلى الصفحة تبثّ `focus` و`visibilitychange` معاً: قراءةٌ واحدةٌ لهما. */
const SAME_RETURN_MS = 1500;

export const useMySubscription = (uid: string | undefined): MySubscriptionRead => {
    const [known, setKnown] = useState<Known | null>(null);
    const seq = useRef(0);
    const startedAt = useRef(0);

    const reload = useCallback(async () => {
        if (!uid) return;
        const mine = ++seq.current;
        startedAt.current = Date.now();
        const sub = await subscriptionRepository.mine();
        const maxLocations = sub ? sub.maxLocations : await subscriptionRepository.myLocationCap(uid);
        // جوابٌ أقدمُ ممّا بعده، أو لحسابٍ تبدّل في تبويبٍ آخر أثناء الانتظار: لا يُكتب باسم من صار.
        if (mine !== seq.current || authService.getUser()?.id !== uid) return;
        setKnown((prev) => {
            const old = prev?.uid === uid ? prev : null;
            if (sub) return { uid, status: 'ready', sub, maxLocations };
            return old?.sub ? old : { uid, status: 'unknown', sub: null, maxLocations: maxLocations ?? old?.maxLocations ?? null };
        });
    }, [uid]);

    useEffect(() => {
        void reload();
        return () => { seq.current += 1; };
    }, [reload]);

    useEffect(() => {
        if (!uid) return undefined;
        const onReturn = () => {
            if (document.visibilityState === 'visible' && Date.now() - startedAt.current > SAME_RETURN_MS) void reload();
        };
        window.addEventListener('focus', onReturn);
        document.addEventListener('visibilitychange', onReturn);
        channels += 1;
        const channel = supabase
            .channel(`my-subscription-${uid}-${channels}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'store_profiles', filter: `store_id=eq.${uid}` }, () => { void reload(); })
            .subscribe();
        return () => {
            window.removeEventListener('focus', onReturn);
            document.removeEventListener('visibilitychange', onReturn);
            void supabase.removeChannel(channel);
        };
    }, [uid, reload]);

    const now = known && known.uid === uid ? known : null;
    return { status: now?.status ?? 'loading', sub: now?.sub ?? null, maxLocations: now?.maxLocations ?? null, reload };
};

/**
 * أتقول المنصّةُ «مجّانيّةٌ للجميع»؟ يُسأل حين لا تُعرف حالةُ المتجر وحده. `null` = لم يصل الجوابُ بعد، وما تعذّر ليس «نعم».
 */
export const useFreeForEveryone = (wanted: boolean): { free: boolean | null; ask: () => void } => {
    const [free, setFree] = useState<boolean | null>(null);
    const [asked, setAsked] = useState(0);
    useEffect(() => {
        if (!wanted) return undefined;
        let alive = true;
        subscriptionRepository.freeForEveryone().then((v) => { if (alive) setFree(v); }, () => { if (alive) setFree(false); });
        return () => { alive = false; };
    }, [wanted, asked]);
    const ask = useCallback(() => { setFree(null); setAsked((n) => n + 1); }, []);
    return { free, ask };
};

export default useMySubscription;
