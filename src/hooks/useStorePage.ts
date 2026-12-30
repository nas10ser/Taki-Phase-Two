/**
 * useStorePage — صفحةُ المتجر في نداءٍ واحد (v16.20)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **ما قِيس قبل هذا** (فتحٌ **مباشر** لـ`/store/<id>` على الإنتاج،
 *    ١٣ نوفمبر ٢٠٢٦): **١٩ نداءً**، سبعةٌ منها عن نفس المتجر:
 *      `users?select=*` · `sellers_public` (ثانيةً) · `store_is_verified`
 *      `store_policies` · `store_follower_count` · `store_branches`
 *      `store_profiles?select=max_branches`
 *
 * 🔴 وأغربُها: **`users?select=*` تعود `[]` لكلّ زائر** — RLS تحصر `users`
 *    في صفّك أو الأدمن. أي جولةُ شبكةٍ كاملةٌ تُهدر في كلّ فتحةٍ من كلّ
 *    زائرٍ ولا تُرجع بايتاً مفيداً. (وللمالك تُرجع صفَّه، فالحاجةُ له وحده.)
 *
 * ⇒ `taki_store_page` تجمعها كلَّها. والمقيسُ من الإنتاج كزائرٍ مجهول:
 *   **٢٨٢٦ بايتاً في ١٢٥ م.ث · نداءٌ واحد**.
 *
 * 🔴 ولا منطقَ جديد ولا امتيازَ جديد: الدالّةُ `SECURITY INVOKER` فكلُّ
 *    قراءةٍ تمرّ بـRLS **وبمنحِ الأعمدة** على المنادي — فما يصل هنا مجموعةٌ
 *    جزئيّةٌ ممّا كان المتصفّحُ يجلبه بسبعة نداءات، لا أكثر.
 *
 * 🪤 و`StorePolicies` و`VerifiedBadge` وعدّادُ المتابعين **لم تُمسّ**: تُزرع
 *    أجوبتُها في `memoAsync` بنفس مفاتيحها، فيصير سؤالُها إصابةً بلا شبكة.
 *    وهذا أقلُّ خطراً من إعادة توصيل ثلاثة مكوّناتٍ تعمل.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { reserveAsyncMemo } from '../utils/memoAsync';
import { followerCountKey } from '../repositories/userRepository';
import { storePoliciesKey } from '../repositories/refundRepository';
import { branchFromRow } from '../repositories/branchRepository';
import type { StoreBranch } from '../repositories/branchRepository';

export interface StorePageData {
    isOwner: boolean;
    store: any | null;
    owner: { id: string; name?: string; shop?: string; lat?: number; lng?: number;
             google_maps_link?: string; address?: string } | null;
    branches: StoreBranch[];
    maxBranches: number | null;
    /** `true` بعد أوّل جوابٍ — تفرّق بين «لم يصل» و«لا متجر». */
    ready: boolean;
    /** لم يصل جوابٌ: صمتُ الخادم ليس «لا متجر». */
    failed: boolean;
}

export type StoreOwnerRow = NonNullable<StorePageData['owner']>;

export interface StorePage extends StorePageData {
    /**
     * 🔴 v17.32 (SEG32-6) — صفُّ المالك في الحمولة لقطةٌ عند الفتح، والعنوانُ لا يصله تحديثٌ لحظيّ (ليس من أعمدة الدليل
     *    العامّ). فما حفظته الصفحةُ يُكتب فيه هنا، وإلّا فتح المحرّرُ التالي على العنوان القديم فأعاده الحفظُ فوق الجديد بصمت.
     *    ويُكتب في صفّ ذلك المتجر وحده: حفظٌ يعود بعد الانتقال إلى متجرٍ آخر لا يمسّ صفَّه.
     */
    patchOwner: (storeId: string, fields: Partial<Omit<StoreOwnerRow, 'id'>>) => void;
    /** يُعيد السؤالَ بعد تعذّره. */
    retry: () => void;
}

const EMPTY: StorePageData = {
    isOwner: false, store: null, owner: null, branches: [], maxBranches: null, ready: false, failed: false,
};
/** صفحةٌ بلا معرّف: لا سؤالَ ولا متجر. */
const NONE: StorePageData = { ...EMPTY, ready: true };

/**
 * المتجرُ كما تعرضه الصفحةُ لمن فتحها (v17.54). صفُّ المالك لصاحبه وحده، وغيرُه يقرأ اسمَه من بطاقته العامّة.
 * 🪤 كان اسمُه عند المشتري يُؤخذ من عروضه وحدها: متجرٌ بلا عروضٍ بعدُ يفتح رابطَه المشتري فيقرأ «المتجر غير موجود».
 */
export const storeOf = (page: StorePageData, id: string | undefined, isRTL: boolean) => {
    const own = page.owner, card = page.store;
    if (own && own.id === id) {
        return {
            id: own.id, name: own.shop || own.name || (isRTL ? 'متجر' : 'Store'), rating: 5, lat: Number(own.lat) || 0, lng: Number(own.lng) || 0,
            googleMapsLink: own.google_maps_link || '', address: own.address || '',
        };
    }
    return card && card.id === id ? { id: card.id as string, name: (card.shop || card.name || (isRTL ? 'متجر' : 'Store')) as string, rating: 5, lat: 0, lng: 0, googleMapsLink: '', address: '' } : null;
};

/** ما يُعرض ولم يُعرف المتجرُ بعد: ينتظر جوابَي الخادم (بطاقتُه وعروضُه)، وما تعذّر يُعاد، و«غير موجود» بعد أن أجابا معاً. */
export const storeDoor = (page: Pick<StorePageData, 'ready' | 'failed'>, deals: 'loading' | 'ready' | 'failed'): 'wait' | 'retry' | 'none' =>
    (!page.ready || deals === 'loading' ? 'wait' : page.failed || deals === 'failed' ? 'retry' : 'none');

/**
 * يُطلق الحمولةَ **مرّةً واحدةً لكلّ متجر** ويحجز مفاتيحَ الثلاثة فوراً.
 * 🪤 خريطةُ الطائر تُنظَّف عند الحسم: بقاؤها يجعل كلَّ فتحةٍ لاحقةٍ تُقدَّم
 *    من جوابٍ قديمٍ أبداً — وهو عيبٌ أهدأ من النداء المكرَّر وأسوأ منه.
 * 🪤 وكلُّ مفتاحٍ محجوزٍ له **ارتدادٌ إلى ندائه المستقلّ** عند فشل الحمولة،
 *    وإلّا سقطت السياسةُ والتوثيقُ والمتابعون معاً بسقوط نداءٍ واحد.
 */
const inflight = new Map<string, Promise<any>>();

// مُصدَّرةٌ ليُشغّلها `scripts/test-follower-count.js` كما هي — فالحجزُ المُختبَر
// هو الحجزُ الذي يُشحن، لا نسخةٌ منه.
export const startStorePage = (storeId: string): Promise<any> => {
    const hit = inflight.get(storeId);
    if (hit) return hit;
    // 🪤 ومُنشئُ سوبابيس «شبيهُ وعد» (`PromiseLike`) لا وعدٌ كامل: بلا
    //    `Promise.resolve` لا `catch` ولا `finally` عليه.
    const p: Promise<any> = Promise.resolve(
        supabase.rpc('taki_store_page', { p_store_id: storeId }) as any,
    ).then(({ data, error }: any) => { if (error) throw error; return data || {}; });
    inflight.set(storeId, p);
    void p.catch(() => undefined).finally(() => { inflight.delete(storeId); });

    const fall = async (fn: string): Promise<any> => await supabase.rpc(fn, { p_store_id: storeId });
    reserveAsyncMemo(storePoliciesKey(storeId),
        p.then((r: any) => ({ data: r.policies ?? null, error: null }))
         .catch(() => fall('store_policies')));
    reserveAsyncMemo(`store_is_verified:${storeId}`,
        p.then((r: any) => ({ data: r.verified === true, error: null }))
         .catch(() => fall('store_is_verified')));
    reserveAsyncMemo(followerCountKey(storeId),
        p.then((r: any) => ({ data: Number(r.followers) || 0, error: null }))
         .catch(() => fall('store_follower_count')));
    return p;
};

export const useStorePage = (storeId?: string | null): StorePage => {
    const [got, setGot] = useState<{ of: Promise<any> | null; data: StorePageData }>({ of: null, data: EMPTY });
    const [turn, setTurn] = useState(0);

    // 🔴 أثناء **التصيير** لا في الأثر: آثارُ الأبناء تسبق أثرَ الأب، فلو
    //    انتظرنا الأثرَ لخرجت نداءاتُهم الثلاثةُ قبل أن نحجز شيئاً.
    const promise = useMemo(
        () => (storeId ? startStorePage(storeId) : null), [storeId, turn]);

    useEffect(() => {
        let alive = true;
        promise?.then((row: any) => {
            if (!alive) return;
            setGot({ of: promise, data: {
                isOwner: row.is_owner === true,
                store: row.store ?? null,
                owner: row.owner ?? null,
                branches: (Array.isArray(row.branches) ? row.branches : []).map(branchFromRow),
                maxBranches: Number.isFinite(Number(row.max_branches)) ? Number(row.max_branches) : null,
                ready: true, failed: false,
            } });
        }).catch(() => { if (alive) setGot({ of: promise, data: { ...EMPTY, ready: true, failed: true } }); });
        return () => { alive = false; };
    }, [promise]);

    const patchOwner = useCallback((sid: string, fields: Partial<Omit<StoreOwnerRow, 'id'>>) => {
        setGot((g) => (g.data.owner?.id === sid ? { ...g, data: { ...g.data, owner: { ...g.data.owner, ...fields } } } : g));
    }, []);
    const retry = useCallback(() => setTurn((n) => n + 1), []);
    // 🪤 جوابُ سؤالٍ سابق يبقى مرسوماً حتى يعمل الأثر: بين متجرين كانت تظهر «المتجر غير موجود» ثمّ تختفي.
    const data = !promise ? NONE : got.of === promise ? got.data : EMPTY, { failed } = data;
    useEffect(() => { if (!failed) return; window.addEventListener('online', retry); return () => window.removeEventListener('online', retry); }, [failed, retry]);
    return useMemo(() => ({ ...data, patchOwner, retry }), [data, patchOwner, retry]);
};

export default useStorePage;
