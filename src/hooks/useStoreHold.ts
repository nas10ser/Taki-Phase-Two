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
 * 🔴 v17.61 (أمرُ ناصر) — وعرضُ الموسم الجاري لا يبقى حجزُه بعد آخر يومٍ فيه: يُمرَّر وسمُه `seasonId` فيُحسب كما يحسبه
 *    مشغّلُ الحجز. ومهلةٌ بالساعات تبلغ آخرَ الموسم **بمرور الوقت** كذلك، فتصير تاريخاً والصفحةُ مفتوحة.
 */
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { refundRepository, type SeasonWindow } from '../repositories/refundRepository';
import { supabase } from '../services/supabaseClient';
import { HOUR_MS, liveMoment, LONGEST_TIMER, riyadhParts } from '../utils/pickupWindow';

export interface StoreHold {
    /** بالساعات. والصياغةُ في `pickupWindow.windowLabel` وحدها. */
    pickup: number;
    delivery: number;
    /** الموعدُ الذي تبقى إليه طلباتُ الاستلام الجديدة، إن اختار المتجرُ تاريخاً ووقتاً وما زال سارياً. */
    pickupUntil: number | null;
    /** عرضٌ في الموسم الجاري، و`pickupUntil` في آخر يومٍ منه: يُنبَّه المشتري إليه. */
    seasonLastDay: boolean;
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
interface Known { pickup: number; delivery: number; until: number | null; usual: number; floor: number; season?: SeasonWindow; at: number }
const cache = new Map<string, Known>();
const inFlight = new Map<string, Promise<void>>();

/** يُبطل متجراً واحداً (أو الكلَّ) فتُعاد القراءةُ عند أقرب استعمال. */
export const invalidateStoreHold = (storeId?: string | null): void => {
    const id = (storeId || '').trim();
    if (id) cache.delete(id); else cache.clear();
};

/** من أوّل لحظةٍ في آخر يومٍ إلى آخر لحظةٍ فيه. */
const LAST_DAY_MS = 24 * HOUR_MS - 1;

export const useStoreHold = (storeId?: string | null, seasonId?: string | null): StoreHold => {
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
                        floor: r.holdMinHours ?? 0, season: r.season, at: Date.now(),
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

    // والمديرُ غيّر مهلَ المنصّة والصفحةُ مفتوحة: من يتبعها تغيّر موعدُه، ومن اختار أطولَ من سقفها كذلك. ومثلُها آخرُ الموسم.
    // 🪤 والإعداداتُ الواصلةُ مع فتح الصفحة تُبدّل الافتراضَ أيضاً: جوابٌ عمرُه ثوانٍ لا يُعاد سؤالُه.
    const camp = platformSettings.seasonCampaign;
    const platKey = [plat.pickupHours, plat.deliveryHours, plat.pickupUntil, plat.capUntil, plat.minHours, camp?.seasonId, camp?.publicTo].join();
    const seen = useRef(platKey);
    useEffect(() => {
        const had = cache.get(id);
        if (seen.current === platKey) return undefined;
        seen.current = platKey;
        if (!had || Date.now() - had.at < RETRY_MS) return undefined;
        const t = setTimeout(() => again.current(), Math.random() * SPREAD_MS);
        return () => clearTimeout(t);
    }, [id, platKey]);

    // والموسمُ ينتهي بساعة الخادم: جهازٌ ساعتُه متقدّمةٌ كان يقول «30 يوماً» لطلبٍ ينتهي الليلة
    const tagged = seasonId && hit?.season?.id === seasonId ? hit.season : null, skew = tagged?.skew ?? 0, now = Date.now() + skew;
    const season = tagged && tagged.ends > now ? tagged : null;
    const floor = (hit?.floor ?? 0) * HOUR_MS;
    /** موعدٌ بقي عليه أقلُّ من الأرضيّة لا يسري: هكذا يقرؤه الخادم. */
    const alive = (at?: number | null): number | null => (at != null && at - floor > now ? at : null);
    // موعدُ المتجر، ومدّتُه حين لا موعد. ولعروض الموسم موعدُها ومدّتُها، فإن مضى موعدُها ولا مدّةَ لها فموعدُ بقيّة عروضه
    const date = season ? alive(season.until) ?? (season.custom === null ? alive(hit?.until) : null) : alive(hit?.until);
    const hours = season ? season.hours : 0, full = now + hours * HOUR_MS;
    // ومدّةٌ تبلغ آخرَ يومٍ في الموسم تُقال بموعدها ولا تتجاوز آخرَه، ولو بقي له أقلُّ من أقصر مهلة
    const fills = season ? season.ends - LAST_DAY_MS - hours * HOUR_MS : Infinity;
    const at = date !== null ? Math.min(date, season?.ends ?? Infinity) : fills <= now ? Math.min(season!.ends, full) : null;
    const left = at === null ? 0 : (at - now) / HOUR_MS;
    // أقربُ لحظةٍ يتغيّر فيها ما يُعرض
    const next = Math.min(date !== null ? date - floor : Infinity, fills > now ? fills : Infinity, season ? season.ends : Infinity);
    useEffect(() => {
        if (!Number.isFinite(next)) return undefined;
        const t = setTimeout(() => setPassed((n) => n + 1), Math.min(LONGEST_TIMER, Math.max(1000, next - Date.now() - skew + 50)));      // ولا أسرعَ من ثانية: يُعاد ضبطُه بعد كلّ رنّة
        return () => clearTimeout(t);
    }, [next, passed, skew]);

    return {
        pickup: !hit ? plat.pickupHours : season ? (date === null && full <= season.ends ? hours : Math.floor(left) || Math.floor(left * 4) / 4) : hit.until && date === null ? hit.usual : hit.pickup,
        delivery: hit ? hit.delivery : plat.deliveryHours,
        pickupUntil: !hit ? liveMoment(plat.pickupUntil, plat.minHours) : at,
        seasonLastDay: season !== null && at !== null && riyadhParts(at).date === riyadhParts(season.ends).date,
        loaded: !!hit || (!!id && asked === id),
        known: !!hit,
    };
};

export default useStoreHold;
