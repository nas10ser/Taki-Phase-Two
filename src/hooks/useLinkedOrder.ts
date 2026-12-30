/**
 * useLinkedOrder — الطلبُ الذي فُتحت الصفحةُ من إشعاره (v17.58)
 *
 * `/seller?tab=orders&barcode=…` و`/bookings?barcode=…`. كانت بطاقتُه تُبحث في أوّل صفحةٍ وحدها (عشرون طلباً)، ومن عنده
 * مهلةٌ من أشهرٍ طلبُه القديمُ في الصفحة الثالثة: يفتح إشعارَه على قائمةٍ ليس فيها، ولا كلمةَ تقول لماذا.
 *   ① الرابطُ يُستهلك مرّةً: بقاؤه كان يخطف الشاشةَ عند كلّ تحديثٍ لحظيّ (v12.69).
 *   ② ثمّ يُنتظر الطلب: في القائمة التي وصلت (ولو تعذّرت الأخرى)، وإلّا من الذاكرة، وإلّا يُقرأ برقمه — ويُعرض أوّلَ قائمته
 *      ويُضاء. 🪤 والذاكرةُ والخادمُ بعد وصول القائمتين معاً: من لم يصل بعدُ في قائمته يُفتح من نسخةٍ أقلَّ مما فيها.
 *   ③ ولم يُوجد ⇒ يُقال.
 */
import { useEffect, useRef, useState } from 'react';
import { bookingRepository, type Booking } from '../repositories/bookingRepository';
import { jumpToAnchor } from '../utils/anchorJump';

const GLOW_MS = 3500;

export const isOpenOrder = (b: { status?: string }): boolean => b.status === 'pending' || b.status === 'acknowledged';

interface Input {
    /** `location.search`. */
    search: string;
    /** تبويبُ الطلبات ظاهر. */
    enabled: boolean;
    /** وصلت الصفحةُ الأولى من القائمتين. */
    ready: boolean;
    /** ما حُمّل من القائمتين: قائمةٌ لم تصل بعدُ لا يُعطى منها شيء. */
    loaded: Booking[];
    /** ما في الذاكرة: أحدثُ الطلبات، وكلُّ قائمٍ أقدمَ منها. */
    known: Booking[];
    /** طلبٌ لصاحب هذه الشاشة؟ */
    mine: (b: Booking) => boolean;
    /** معرّفُ البطاقة في الصفحة. */
    anchor: (barcode: string) => string;
    /** يُزيل `?barcode` من العنوان. */
    consume: () => void;
    /** وُجد: يُفتح تبويبُه أو تُفتح بطاقتُه. */
    found: (b: Booking) => void;
    /** لم يُوجد. */
    lost: () => void;
}

export interface LinkedOrder {
    /** رقمُ الطلب المضيء الآن. */
    glow: string | null;
    /** القائمةُ وأوّلَها الطلبُ المقصودُ إن لم يكن فيها. */
    withLinked: (list: Booking[], open: boolean) => Booking[];
}

export const useLinkedOrder = (input: Input): LinkedOrder => {
    const { search, enabled, ready, loaded, known } = input;
    const [wanted, setWanted] = useState<string | null>(null);
    const [row, setRow] = useState<Booking | null>(null);
    const [glow, setGlow] = useState<string | null>(null);
    const now = useRef(input);
    now.current = input;
    const asked = useRef<string | null>(null);      // قراءةٌ واحدةٌ لكلّ رابط مهما تغيّرت القوائمُ أثناءها

    useEffect(() => {
        const code = new URLSearchParams(search).get('barcode');
        if (!code || !enabled) return;
        asked.current = null;
        setWanted(code);
        setRow(null);
        setGlow(null);
        now.current.consume();
    }, [search, enabled]);

    useEffect(() => {
        if (!wanted || asked.current === wanted) return;
        const show = (b: Booking) => {
            setWanted(null);
            setRow(b);
            setGlow(b.barcode);
            now.current.found(b);
        };
        const here = (ready ? [...loaded, ...known] : loaded).find(b => b.barcode === wanted && now.current.mine(b));
        if (here) { show(here); return; }
        if (!ready) return;
        asked.current = wanted;
        void bookingRepository.getByBarcode(wanted).then(b => {
            if (asked.current !== wanted) return;                // فُتح إشعارٌ آخر أثناءها
            if (b && now.current.mine(b)) { show(b); return; }
            setWanted(null);
            now.current.lost();
        });
    }, [wanted, ready, loaded, known]);

    useEffect(() => {
        if (!glow) return;
        const stop = jumpToAnchor(now.current.anchor(glow));
        const t = window.setTimeout(() => setGlow(null), GLOW_MS);
        return () => { window.clearTimeout(t); stop(); };
    }, [glow]);
    useEffect(() => () => { asked.current = null; }, []);       // جوابٌ بعد مغادرة الصفحة لا يُعرض

    // نسختُه في الذاكرة أحدث: يتبدّل حالُه أمام صاحبه ولو لم يكن في الصفحة المحمَّلة
    const live = row && (known.find(b => b.barcode === row.barcode) ?? row);
    const shown = live && input.mine(live) ? live : null;       // ولا يبقى لمن خرج من حسابه
    return {
        glow,
        withLinked: (list, open) => (shown && isOpenOrder(shown) === open && !list.some(b => b.barcode === shown.barcode) ? [shown, ...list] : list),
    };
};
