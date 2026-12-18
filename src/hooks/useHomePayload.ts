/**
 * useHomePayload — حمولةُ الصفحة الرئيسية في نداءٍ واحد (v16.16)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **ما قِيس قبل هذا** (بلاغُ ناصر «الموقع ثقيل والتنقّل ثقيل»، ١٢ نوفمبر):
 *    فتحةُ الرئيسية تُطلق **١٩ نداءً**، ستّةٌ منها لبناء ما فوق الشبكة وحده:
 *    أربعةُ أشرطةٍ (`browse_deals`) والبنراتُ والمسابقات. وكلُّ شريطٍ كان
 *    يوسّع نطاقَه **متتابعاً** (مدينتُك ← منطقتُك ← المملكة)، أي حتّى
 *    **اثنتي عشرة جولةَ شبكةٍ متتابعة** قبل أن تكتمل الصفحة لمن له مدينة.
 *    وعلى شبكة جوّالٍ (٣٠٠ م.ث للجولة) = ثلاثُ ثوانٍ انتظارٍ صافية.
 *
 * ⇒ `taki_home_payload` على القاعدة تُجري **نفسَ الحلقة** بلا جولةِ شبكةٍ
 *   بينها، وتُعيد الأشرطةَ والبنراتِ والمسابقاتِ معاً. والمقيسُ من الإنتاج
 *   كزائرٍ مجهول: **٢٢٬٦٧٢ بايتاً في ١٢٥–٢٦٠ م.ث · نداءٌ واحد**.
 *
 * 🔴 ولا منطقَ جديد: الدالّةُ تنادي `browse_deals` **نفسَها** و`SECURITY
 *    INVOKER` فتُطبَّق RLS على الزائر حرفياً كما قبلها. فما يصل هنا لا يزيد
 *    بايتاً عمّا كانت الستّةُ تجلبه.
 *
 * 🪤 والبذرةُ المحلّية باقيةٌ لنفس سبب v13.04: العودةُ إلى الرئيسية ترسم
 *    البنرَ فوراً بلا وميضٍ، ثمّ يصل الجديدُ فيُبدّلها.
 * 🪤 و**الفرزُ والسقوفُ مثبَّتةٌ في الدالّة** (reliability/discount/soon ·
 *    ٨ و١٢). فتغييرُ أيٍّ منها يكون هناك لا هنا، وإلّا اختلف ما يُطلب عمّا
 *    يُعاد. و`scripts/check-home-payload.js` يقارن الاثنين.
 *
 * 🔴 v17.30 — **رقاقتا «القسم» و«الفئة»** (بلاغُ ناصر ١٨ ديسمبر): الحمولةُ بلا
 *    قسمٍ ولا فئة، فكان اختيارُ «مقاهي» يُرشّح «كل العروض» وحدها ويترك «وصل حديثاً»
 *    و«ينتهي قريباً» كما هما. الآن حين تُختار رقاقةٌ يُسأل `taki_home_rails` عن الرفّين
 *    بها (نداءٌ ثانٍ **حينها وحدها** — الفتحةُ العاديّة نداءٌ واحدٌ كما كانت)، و«الأكثر
 *    تداولاً» يبقى من الحمولة كما هو (أمرُ ناصر). وما يُعرض قبل الجواب أو عند تعذّره:
 *    ما في الحمولة ممّا يطابق الرقاقة وحده (`railsView` في `utils/homeRails.ts`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { Deal } from '../data/mock';
import { dealRepository } from '../repositories/dealRepository';
import { Banner } from '../repositories/bannerRepository';
import { Contest, sanitizeContestRow } from '../repositories/contestRepository';
import { RailsResult, railFilterValue, railsView } from '../utils/homeRails';

export interface HomePayload {
    trending: Deal[];
    /** v16.79 — «وصل حديثاً» بدل «أقوى الخصومات». */
    fresh: Deal[];
    /** v16.86 — «ينتهي قريباً»: كمّيةٌ شحيحة أو أقلُّ من يومٍ على الموعد. */
    ending: Deal[];
    season: Deal[];
    coming: Deal[];
    banners: Banner[];
    contests: Contest[];
}

const EMPTY: HomePayload = { trending: [], fresh: [], ending: [], season: [], coming: [], banners: [], contests: [] };

/** كاشُ الوحدة — يُبقي الرئيسيةَ مرسومةً عند العودة إليها (v13.04). */
let _cache: HomePayload = EMPTY;

export interface HomePayloadParams {
    city?: string | null;
    region?: string | null;
    expand?: boolean;
    mall?: string | null;
    /** مُمرَّرٌ فقط حين يكون الموسمُ حيّاً — وإلّا لا يُستعلَم عنه أصلاً. */
    seasonId?: string | null;
    blocked?: string[] | null;
    /** v17.30 — رقاقتا الرئيسية: تسريان على «وصل حديثاً» و«ينتهي قريباً» وحدهما. */
    category?: string | null;
    gender?: string | null;
}

const toDeals = (rows: any): Deal[] =>
    (Array.isArray(rows) ? rows : []).map(dealRepository.mapRowToDeal);

export const useHomePayload = (p: HomePayloadParams): {
    payload: HomePayload; loading: boolean; railsLoading: boolean; reload: () => void;
} => {
    const [payload, setPayload] = useState<HomePayload>(_cache);
    const [loading, setLoading] = useState(true);

    // توقيعُ المعاملات: تغيّرُه وحده يُعيد الجلب (لا هويّةُ الكائن).
    const sig = [p.city, p.region, p.expand, p.mall, p.seasonId,
                 (p.blocked || []).join(',')].map(v => String(v ?? '')).join('|');
    const sigRef = useRef(sig);
    sigRef.current = sig;
    const paramsRef = useRef(p);
    paramsRef.current = p;

    // v17.30 — مفتاحُ الرفّين المرشَّحين: النطاقُ والرقاقتان. فارغٌ ⇔ لا رقاقة (لا نداءَ ثانٍ).
    const cat = railFilterValue(p.category);
    const gen = railFilterValue(p.gender);
    const railsKey = (cat || gen) ? `${sig}|${cat ?? ''}|${gen ?? ''}` : '';
    const railsKeyRef = useRef(railsKey);
    railsKeyRef.current = railsKey;
    const [rails, setRails] = useState<RailsResult | null>(null);
    const [railsLoading, setRailsLoading] = useState(false);
    const railsAtRef = useRef(0);

    /**
     * 🔴 v16.21 — **كابحٌ على إعادة الجلب عند العودة** (قِيس على الإنتاج:
     * `taki_home_payload` خرجت **ستَّ مرّات** في فتحةٍ واحدة). السببُ أن
     * `visibilitychange` و`focus` و`pageshow` تقع متتابعةً عند كلّ عودةٍ
     * إلى التطبيق — وكلُّها كانت تُطلق الحمولةَ كاملةً بلا أيّ مهلة.
     * وهي أثقلُ نداءٍ في الصفحة (أربعةُ أشرطةٍ + بنرات + مسابقات).
     * 🪤 والكابحُ على **إعادة** الجلب وحدها: الجلبةُ الأولى وتغيُّرُ النطاق
     *    يمرّان دائماً، وإلّا بقيت الصفحةُ على نطاقٍ تركه المستخدم.
     */
    const lastAtRef = useRef(0);
    const REFETCH_MIN_MS = 30_000;

    const fetchNow = useCallback(async (opts?: { throttled?: boolean }) => {
        if (opts?.throttled && Date.now() - lastAtRef.current < REFETCH_MIN_MS) return;
        lastAtRef.current = Date.now();
        const mine = sigRef.current;
        const q = paramsRef.current;
        const { data, error } = await supabase.rpc('taki_home_payload', {
            p_city:      q.city || null,
            p_region:    q.region || null,
            p_expand:    q.expand !== false,
            p_mall:      q.mall || null,
            p_season_id: q.seasonId || null,
            p_blocked:   (q.blocked && q.blocked.length) ? q.blocked : null,
        });
        // وصل جوابُ طلبٍ قديمٍ بعد تغيّر النطاق ⇒ يُهمَل.
        if (sigRef.current !== mine) return;
        if (error || !data) { setLoading(false); return; }
        const next: HomePayload = {
            trending: toDeals((data as any).trending),
            fresh: toDeals((data as any).fresh ?? (data as any).discount),
            ending:   toDeals((data as any).ending),
            season:   toDeals((data as any).season),
            coming:   toDeals((data as any).coming),
            banners:  Array.isArray((data as any).banners) ? (data as any).banners : [],
            contests: (Array.isArray((data as any).contests) ? (data as any).contests : [])
                        .map(sanitizeContestRow),
        };
        _cache = next;
        setPayload(next);
        setLoading(false);
    }, []);

    /**
     * v17.30 — الرفّان بالرقاقة. 🪤 الجوابُ يُقبل لمفتاحه وحده: رقاقةٌ أحدث أو نطاقٌ
     * آخر أو إطفاءُ الرقاقة في أثناء الطلب ⇒ يُهمَل، وإلّا ظهرت «مقاهي» تحت «رياضة».
     */
    const fetchRails = useCallback(async (opts?: { throttled?: boolean }) => {
        const mine = railsKeyRef.current;
        if (!mine) return;
        if (opts?.throttled && Date.now() - railsAtRef.current < REFETCH_MIN_MS) return;
        railsAtRef.current = Date.now();
        const q = paramsRef.current;
        setRailsLoading(true);
        let data: unknown = null;
        let failed = true;
        try {
            const res = await supabase.rpc('taki_home_rails', {
                p_category: railFilterValue(q.category),
                p_gender:   railFilterValue(q.gender),
                p_city:     q.city || null,
                p_region:   q.region || null,
                p_expand:   q.expand !== false,
                p_mall:     q.mall || null,
                p_blocked:  (q.blocked && q.blocked.length) ? q.blocked : null,
            });
            data = res.data;
            failed = !!res.error || !res.data;
        } catch { /* الشبكةُ — يبقى ما يطابق من الحمولة */ }
        if (railsKeyRef.current !== mine) return;
        setRailsLoading(false);
        if (failed) return;
        setRails({ key: mine, fresh: toDeals((data as any).fresh), ending: toDeals((data as any).ending) });
    }, []);

    useEffect(() => {
        setLoading(true);
        lastAtRef.current = 0;   // تغيّرُ النطاق يتجاوز الكابح دائماً
        void fetchNow();
        // العودةُ إلى التطبيق تُجدّد المسابقةَ المنتهيةَ والبنرَ الجديد —
        // وهو سببُ وجود هذه المستمعات منذ v11.49، وقد صارت نداءً واحداً.
        const onVisible = () => {
            if (document.visibilityState !== 'visible') return;
            void fetchNow({ throttled: true });
            void fetchRails({ throttled: true });   // v17.30 — لا شيءَ بلا رقاقة
        };
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('focus', onVisible);
        window.addEventListener('pageshow', onVisible);
        return () => {
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('focus', onVisible);
            window.removeEventListener('pageshow', onVisible);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sig]);

    // v17.30 — الرقاقةُ أو النطاقُ تغيّرا ⇒ يُسأل الخادمُ فوراً (الكابحُ للعودة وحدها).
    useEffect(() => {
        railsAtRef.current = 0;
        if (!railsKey) { setRailsLoading(false); return; }
        void fetchRails();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [railsKey]);

    const view = useMemo(() => railsView(payload, railsKey, cat, gen, rails),
        [payload, railsKey, cat, gen, rails]);
    const reload = useCallback(() => { void fetchNow(); void fetchRails(); }, [fetchNow, fetchRails]);

    return { payload: view, loading, railsLoading, reload };
};

export default useHomePayload;
