/**
 * useStoreHold — مهلةُ حجزِ **هذا المتجر** (v15.43)
 * ═══════════════════════════════════════════════════════════════════════════
 * صارت المهلةُ بيد التاجر (أمرُ ناصر)، فلم يَعُد رقمُ المنصّة صحيحاً لكلّ عرض.
 * وهذا الخطّافُ هو الموضعُ الوحيد الذي يجلبه، فلا تُكتب سلسلةُ الارتداد
 * (استثناءُ المتجر ← افتراضُ المنصّة) في أربع شاشاتٍ تنحرف.
 *
 * 🪤 والحسابُ ليس هنا بل على القاعدة: `store_policies` تُعيد المهلةَ
 *    **الفعّالة** محسوبةً بـ`taki_booking_hold_hours(kind, store)` — وهي نفسُها
 *    الدالّةُ التي يستعملها مشغّلُ الحجز. فما يُعرض هو ما سيُطبَّق حرفاً بحرف.
 * 🪤 وقبل وصول الجواب يُحسب على قيمة المنصّة، ولا يُوعد بها المشتري (`known`، v17.58): مهلةُ المنصّة قد تكون الآن
 *    تاريخاً بعد أشهر، ومتجرٌ اختار ساعتين وتعذّرت قراءتُه كان يُقال لمشتريه «يبقى طلبك محجوزاً حتى مايو».
 * 🪤 والنتيجةُ تُحفظ في خريطةٍ على مستوى الوحدة: صفحةُ العرض وورقةُ الحجز
 *    تسألان عن نفس المتجر، وطلبان لنفس الرقم في ثانيةٍ واحدة هدرٌ بلا سبب.
 * 🪤 v17.57 — ومن اختار تاريخاً ووقتاً ينتهي موعدُه **بمرور الوقت** لا بتعديلٍ يُبثّ: إن بقي عليه أقلُّ من الأرضيّة
 *    رجع الخادمُ إلى المدّة المعتادة. فيُعاد الرسمُ في تلك اللحظة بها (تصل مع الموعد)، وإلّا وعدت الصفحةُ بموعدٍ فات.
 */
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { refundRepository } from '../repositories/refundRepository';
import { supabase } from '../services/supabaseClient';
import { HOUR_MS, liveMoment, LONGEST_TIMER } from '../utils/pickupWindow';

export interface StoreHold {
    /** بالساعات. والصياغةُ في `pickupWindow.windowLabel` وحدها. */
    pickup: number;
    delivery: number;
    /** الموعدُ الذي تبقى إليه طلباتُ الاستلام الجديدة، إن اختار المتجرُ تاريخاً ووقتاً وما زال سارياً. */
    pickupUntil: number | null;
    /** وصل الجوابُ، أو تعذّر فتبقى مهلةُ المنصّة: ما يُبنى عليها (تنبيهُ «يغلق قريباً») لا ينتظر جواباً لن يصل. */
    loaded: boolean;
    /** قالها الخادمُ لهذا المتجر. وإلّا فهي افتراضُ المنصّة: يُحسب عليه ولا يُوعد به مشترٍ. */
    known: boolean;
}

/** قراءةٌ تعذّرت تُعاد ما بقيت الصفحةُ مفتوحة: بعد 4 ثوانٍ، ثمّ بضعفها إلى دقيقة. */
const RETRY_MS = 4_000, RETRY_MAX = 60_000;
/** تغيّرت مهلُ المنصّة: لا تسأل الصفحاتُ المفتوحةُ كلُّها في لحظةٍ واحدة. */
const SPREAD_MS = 8_000;

/**
 * 🔴 v15.51 (شكوى ناصر: «عند تغيير ساعات الاستلام والتوصيل عند التاجر لا
 * يتغيّر في نفس اللحظة عند المشتري») — كانت هذه الخريطةُ **خالدة**: لا مهلةَ
 * ولا إبطال، وصفرُ `cache.delete` في الملفّ كلّه. فمشترٍ فتح صفحةَ عرضٍ لمتجرٍ
 * قبل التغيير يرى الرقمَ القديم **ما بقيت الصفحةُ مفتوحة**، ولو بدّل التاجرُ
 * مهلتَه عشر مرّات.
 *
 * والعلاجُ طبقتان، لا واحدة:
 *   ١) مهلةٌ قصيرة: أيُّ قراءةٍ بعدها تسأل الخادمَ من جديد — سقفٌ للخطأ.
 *   ٢) **بثٌّ لحظيّ** على `store_profiles` حين يتغيّر صفُّ هذا المتجر: يُبطل
 *      الخريطةَ فوراً فيُعاد الحساب في نفس اللحظة. والجدولُ منشورٌ للريل-تايم
 *      أصلاً ومفتاحُه `store_id`، وسياسةُ قراءته `true` للجميع — أي أن كلَّ
 *      القطع كانت موجودةً ولا أحدَ وصلها (قِيس على جدّة).
 * 🪤 ولا يُشترك على الجدول كلِّه: اشتراكٌ بلا مرشِّح لكلّ عميلٍ يعني أن كلَّ
 *    تعديلِ متجرٍ يوقظ كلَّ المتصلين — وهو بعينه ما يُسقط الموقع عند الآلاف.
 *    فالاشتراكُ **بمرشِّح `store_id=eq.<المتجر>`** وعلى المتجر المفتوح وحده.
 */
const TTL_MS = 45_000;
interface Known { pickup: number; delivery: number; until: number | null; usual: number; floor: number; at: number }
const cache = new Map<string, Known>();
const inFlight = new Map<string, Promise<void>>();

/** يُبطل متجراً واحداً (أو الكلَّ) فتُعاد القراءةُ عند أقرب استعمال. */
export const invalidateStoreHold = (storeId?: string | null): void => {
    const id = (storeId || '').trim();
    if (id) cache.delete(id); else cache.clear();
};

export const useStoreHold = (storeId?: string | null): StoreHold => {
    const { platformSettings } = useApp();
    const plat = platformSettings.bookingHolds;
    const id = (storeId || '').trim();
    const [hit, setHit] = useState(() => (id ? cache.get(id) : undefined));
    const [asked, setAsked] = useState('');
    const [passed, setPassed] = useState(0);
    const again = useRef<() => void>(() => {});

    useEffect(() => {
        if (!id) { setHit(undefined); return; }
        let alive = true, retry: ReturnType<typeof setTimeout> | undefined, wait = RETRY_MS;

        const load = (force = false) => {
            const known = cache.get(id);
            if (!force && known && Date.now() - known.at < TTL_MS) { setHit(known); return; }
            if (force) cache.delete(id);
            const run = inFlight.get(id) || (async () => {
                // `force`: تغيّر الصفُّ الآن، وذاكرةُ `storePolicies` عمرُها دقيقة
                const r = await refundRepository.storePolicies(id, { fresh: force });
                // 🪤 ولا يُخزَّن فشلٌ عابر: `ok:false` تعني «تعذّرت القراءة» لا
                //    «يتبع المنصّة» — وتخزينُه يُجمّد رقماً خاطئاً لبقيّة الجلسة.
                if (r.ok && r.holdPickupHours != null && r.holdDeliveryHours != null) {
                    cache.set(id, {
                        pickup: r.holdPickupHours, delivery: r.holdDeliveryHours,
                        until: r.holdPickupUntil ?? null, usual: r.holdPickupUsual ?? r.holdPickupHours,
                        floor: r.holdMinHours ?? 0, at: Date.now(),
                    });
                }
            })().finally(() => inFlight.delete(id));
            inFlight.set(id, run);
            run.then(() => { if (alive) setHit(cache.get(id)); }).catch(() => { /* يبقى افتراضُ المنصّة */ }).finally(() => {
                if (!alive) return;
                setAsked(id);
                clearTimeout(retry);
                if (cache.has(id)) { wait = RETRY_MS; return; }
                retry = setTimeout(() => load(), wait);
                wait = Math.min(RETRY_MAX, wait * 2);
            });
        };
        again.current = () => load(true);

        load();

        // البثُّ اللحظيّ على صفّ هذا المتجر وحده.
        const ch = supabase
            .channel(`store-hold-${id}`)
            .on('postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'store_profiles', filter: `store_id=eq.${id}` },
                () => { if (alive) load(true); })
            .subscribe();

        return () => { alive = false; clearTimeout(retry); try { supabase.removeChannel(ch); } catch { /* أُغلقت */ } };
    }, [id]);

    // والمديرُ غيّر مهلَ المنصّة والصفحةُ مفتوحة: من يتبعها تغيّر موعدُه، ومن اختار أطولَ من سقفها كذلك.
    // 🪤 والإعداداتُ الواصلةُ مع فتح الصفحة تُبدّل الافتراضَ أيضاً: جوابٌ عمرُه ثوانٍ لا يُعاد سؤالُه.
    const platKey = [plat.pickupHours, plat.deliveryHours, plat.pickupUntil, plat.capUntil, plat.minHours].join();
    const seen = useRef(platKey);
    useEffect(() => {
        const had = cache.get(id);
        if (seen.current === platKey) return undefined;
        seen.current = platKey;
        if (!had || Date.now() - had.at < RETRY_MS) return undefined;
        const t = setTimeout(() => again.current(), Math.random() * SPREAD_MS);
        return () => clearTimeout(t);
    }, [id, platKey]);

    const ends = hit?.until ? hit.until - hit.floor * HOUR_MS : 0;
    const live = ends > Date.now();
    useEffect(() => {
        if (!live) return undefined;
        const t = setTimeout(() => setPassed((n) => n + 1), Math.min(LONGEST_TIMER, Math.max(1000, ends - Date.now() + 50)));      // ولا أسرعَ من ثانية: يُعاد ضبطُه بعد كلّ رنّة
        return () => clearTimeout(t);
    }, [live, ends, passed]);

    return {
        pickup: !hit ? plat.pickupHours : hit.until && !live ? hit.usual : hit.pickup,
        delivery: hit ? hit.delivery : plat.deliveryHours,
        pickupUntil: !hit ? liveMoment(plat.pickupUntil, plat.minHours) : hit.until && live ? hit.until : null,
        loaded: !!hit || (!!id && asked === id),
        known: !!hit,
    };
};

export default useStoreHold;
