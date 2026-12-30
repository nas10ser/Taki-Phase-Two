/**
 * refundRepository — طلب الإلغاء والاسترداد على طلبٍ مدفوع (v14.18)
 * ═══════════════════════════════════════════════════════════════════════════
 * المبدأ: **تاكي وسيط ولا تملك المال.** الدفع المباشر يذهب من بطاقة المشتري
 * إلى حساب التاجر (٠٪ عمولة، لا تمرّ الأموال بالمنصّة أصلاً)، فلا تستطيع
 * المنصّة أن تردّ مبلغاً لا تحتفظ به. دورها: تُسجّل الطلب، وتُبلّغ الطرفين،
 * وتُثبت ما جرى بتاريخ ومرجع ومبلغ، وتُظهره إشعاراً دائناً على الفاتورة.
 * القرار والتنفيذ للتاجر وفق سياسته المعلنة.
 *
 * كل الكتابات عبر دوال SECURITY DEFINER على القاعدة — لا يكتب المتصفّح صفّاً
 * واحداً في `booking_refunds` مباشرة (لا سياسة كتابة عليها أصلاً).
 */

import { memoAsync, invalidateAsyncMemo } from '../utils/memoAsync';
import { supabase } from '../services/supabaseClient';
import { logger } from '../utils/logger';
import { realtimeService } from '../services/realtimeService';

export type RefundStatus = 'requested' | 'declined' | 'approved' | 'refunded' | 'withdrawn';

/**
 * مفتاحُ ذاكرة سياسة المتجر — **مصدرٌ واحد** (v17.25): به يقرأ `storePolicies`،
 * وبه يحجز `useStorePage` جوابَ الحمولة، وبه يُبطَل بعد الحفظ.
 * 🪤 كان هنا دالّةٌ داخليّةٌ والحجزُ ينسخ نصَّها — فـ«يطابقه الحجز» وعدٌ في تعليق،
 *    أمسكه `check-store-page.js` (الحجزُ والقراءةُ بالتعبير نفسِه، لا بنسختين).
 */
export const storePoliciesKey = (storeId: string): string => `store_policies:${storeId}`;

/**
 * v14.97 — حالةُ **التنفيذ** على صفّ الحجز نفسه، لا حالةُ الطلب أعلاه.
 * `null` لم يُطلب قطّ · `claiming` نداءٌ جارٍ عند المزوّد (قفل) ·
 * `refunded` خرج المال فعلاً · `failed` ردَّ المزوّد بالرفض (تُعاد المحاولة).
 */
export type RefundExecState = 'claiming' | 'refunded' | 'failed';

export interface RefundExec {
    state: RefundExecState | null;
    claimedAt: string | null;
    refundedAt: string | null;
    ref: string | null;
    amount: number | null;
    reason: string | null;
}

const EXEC_COLS = 'refund_state, refund_claimed_at, refunded_at, refund_ref, refund_amount, refund_reason';

export interface BookingRefund {
    barcode: string;
    status: RefundStatus;
    amount: number;
    openedBy: 'buyer' | 'seller' | 'admin';
    reason?: string | null;
    requestedAt?: string | null;
    merchantNote?: string | null;
    decidedAt?: string | null;
    refundedAt?: string | null;
    refundAmount?: number | null;
    refundRef?: string | null;
    refundMethod?: string | null;
    creditNoteNo?: string | null;
}

/** يحوّل صفّ القاعدة إلى الشكل الذي تقرؤه الواجهة. مُصدَّر لأن الصفّ
 *  قد يصل داخل `browse_bookings` بلا نداء منفصل (v14.24). */
export const mapRefundRow = (r: any): BookingRefund | null => r ? ({
    barcode: r.barcode,
    status: r.status,
    amount: Number(r.amount) || 0,
    openedBy: r.opened_by,
    reason: r.reason ?? null,
    requestedAt: r.requested_at ?? null,
    merchantNote: r.merchant_note ?? null,
    decidedAt: r.decided_at ?? null,
    refundedAt: r.refunded_at ?? null,
    refundAmount: r.refund_amount != null ? Number(r.refund_amount) : null,
    refundRef: r.refund_ref ?? null,
    refundMethod: r.refund_method ?? null,
    creditNoteNo: r.credit_note_no ?? null,
}) : null;

/** الموسمُ الجاري، ومهلةُ هذا المتجر لعروضه (v17.61). */
export interface SeasonWindow {
    id: string;
    /** آخرُ لحظةٍ في الموسم: لا يبقى طلبُ استلامٍ على عرضٍ فيه بعدها. */
    ends: number;
    /** إلى موعد، أو بالساعات حين لا موعد. */
    until: number | null;
    hours: number;
    /** ما اختاره التاجرُ لعروض الموسم وحدها، ولو مضى موعدُه — لشاشته. */
    custom: number | null;
    untilSaved: number | null;
    /** ساعةُ الخادم ناقصُ ساعة الجهاز لحظةَ الجواب. */
    skew: number;
}

/** نتيجةُ `store_policies` — نصُّ السياسة ومهلةُ المتجر الفعّالة معاً. */
export interface StorePoliciesResult {
    /** `false` = تعذّرت القراءة، لا «لا شيء» (درس v14.18). */
    ok: boolean;
    refundPolicy?: string;
    storeTerms?: string;
    /** المهلةُ الفعّالة لهذا المتجر — محسوبةٌ على القاعدة. */
    holdPickupHours?: number;
    holdDeliveryHours?: number;
    /** الخامُ: `undefined` = يتبع افتراضَ المنصّة. لشاشةِ التاجر وحدها. */
    holdPickupCustom?: number;
    holdDeliveryCustom?: number;
    /** أقصى مهلة **توصيل** يملك التاجرُ اختيارَها (يضبطها المدير). */
    holdMaxHours?: number;
    /** v17.57 — وأقصى مهلة استلام: سقفٌ وحدَه، حتى شهر. */
    holdPickupMax?: number;
    /** المدّةُ التي تعود إليها الطلباتُ الجديدة حين يمضي الموعد. */
    holdPickupUsual?: number;
    /** الموعدُ الساري (مللي ثانية)، والمحفوظُ ولو مضى — لشاشة التاجر. */
    holdPickupUntil?: number;
    holdPickupUntilSaved?: number;
    /** `false`: الموعدُ الساري موعدُ المنصّة لا موعدُ المتجر (v17.58). */
    holdPickupUntilOwn?: boolean;
    /** وأقلُّه — v15.50. الأرضيّةُ إعدادٌ يضبطه المدير، فلا رقمَ في الشاشة. */
    holdMinHours?: number;
    /** غائبٌ: لا موسمَ الآن، أو خادمٌ لا يعرف مهلتَه بعد. */
    season?: SeasonWindow;
}

export const refundRepository = {
    /** حالة الاسترداد لطلبٍ واحد — null إن لم يُفتح طلب بعد. */
    get: async (barcode: string): Promise<BookingRefund | null> => {
        try {
            const { data, error } = await supabase.rpc('get_booking_refund', { p_barcode: barcode });
            if (error) { logger.warn('get_booking_refund:', error.message); return null; }
            return mapRefundRow(data);
        } catch { return null; }
    },

    /** المشتري يطلب إلغاءً واسترداداً. يُرجع رسالة خطأ عربية عند الرفض. */
    request: async (barcode: string, reason?: string): Promise<{ ok: boolean; error?: string; status?: string }> => {
        const { data, error } = await supabase.rpc('request_booking_refund', {
            p_barcode: barcode, p_reason: reason || null,
        });
        if (error) return { ok: false, error: error.message };
        const d: any = data || {};
        if (!d.ok) return { ok: false, error: d.error || 'FAILED' };
        return { ok: true, status: d.status };
    },

    /** المشتري يسحب طلبه. */
    withdraw: async (barcode: string): Promise<{ ok: boolean; error?: string }> => {
        const { data, error } = await supabase.rpc('withdraw_booking_refund', { p_barcode: barcode });
        if (error) return { ok: false, error: error.message };
        const d: any = data || {};
        return d.ok ? { ok: true } : { ok: false, error: d.error || 'FAILED' };
    },

    /**
     * قرار التاجر. `action`:
     *  - `decline` يرفض وفق سياسته المعلنة — الطلب يبقى قائماً
     *  - `refund`  يُثبت ردّ المال بمرجع ومبلغ ⇒ يُلغى الطلب ويصدر إشعار دائن
     *  - `open`    يفتحها بنفسه حين يُلغي طلباً مدفوعاً (نفاد بضاعة) فيُسجَّل الدَّين
     */
    resolve: async (
        barcode: string,
        action: 'decline' | 'refund' | 'open',
        opts: { note?: string; amount?: number; ref?: string; method?: string; restock?: boolean } = {},
    ): Promise<{ ok: boolean; error?: string; creditNoteNo?: string; orderCancelled?: boolean }> => {
        const { data, error } = await supabase.rpc('resolve_booking_refund', {
            p_barcode: barcode,
            p_action: action,
            p_note: opts.note || null,
            p_amount: opts.amount ?? null,
            p_ref: opts.ref || null,
            p_method: opts.method || null,
            // v15.09 — «رجعت البضاعة؟» قرارُ التاجر في هذا الطلب، لا إعدادُ متجره
            p_restock: typeof opts.restock === 'boolean' ? opts.restock : null,
        });
        if (error) return { ok: false, error: error.message };
        const d: any = data || {};
        if (!d.ok) return { ok: false, error: d.error || 'FAILED' };
        if (d.order_cancelled) realtimeService.rereadAccount('refund cancelled the order');      // أُلغي من غير باب `settle`
        return { ok: true, creditNoteNo: d.credit_note_no, orderCancelled: !!d.order_cancelled };
    },

    /**
     * السياسة المعلنة لمتجر — يقرؤها الزائر قبل الحجز.
     * 🪤 يجب التفريق بين «أجاب الخادم ولا سياسة» و«لم يُجب»: كان الفشل العابر
     * يُترجَم على الشاشة «لم يُعلن هذا المتجر سياسة استرداد» — نفيٌ قاطع عن
     * تاجرٍ أعلنها. `ok:false` تعني «تعذّرت القراءة»، لا «لا شيء».
     * `fresh`: يُسأل الخادمُ ولا تُقبل الذاكرة — لمن علم أن الصفَّ تغيّر الآن.
     */
    storePolicies: async (storeId: string, opts: { fresh?: boolean } = {}): Promise<StorePoliciesResult> => {
        if (opts.fresh) invalidateAsyncMemo(storePoliciesKey(storeId));
        try {
            const { data, error } = await memoAsync<{ data: any; error: any }>(
                storePoliciesKey(storeId), 60_000,
                async () => await supabase.rpc('store_policies', { p_store_id: storeId }));
            if (error) { logger.warn('store_policies:', error.message); return { ok: false }; }
            const d: any = data || {};
            // v15.43 — ومعها مهلةُ **هذا المتجر** محسوبةً على القاعدة (استثناؤه
            // إن وُجد، وإلّا افتراضُ المنصّة). 🪤 ولا تُحسب هنا: سلسلةُ الارتداد
            // لو كُتبت في الواجهة لصارت نسخةً ثانية تنحرف عن القاعدة.
            const n = (x: any): number | undefined =>
                (x == null || x === '' || !Number.isFinite(Number(x))) ? undefined : Number(x);
            const ends = n(d.hold_season_ends), hours = n(d.hold_season_hours);
            return {
                ok: true,
                season: d.hold_season_id && ends != null && hours != null ? {
                    id: String(d.hold_season_id), ends, hours, until: n(d.hold_season_until) ?? null,
                    custom: n(d.hold_season_custom) ?? null, untilSaved: n(d.hold_season_until_saved) ?? null, skew: (n(d.hold_season_now) ?? Date.now()) - Date.now(),
                } : undefined,
                refundPolicy: d.refund_policy || undefined,
                storeTerms: d.store_terms || undefined,
                holdPickupHours: n(d.hold_pickup_hours),
                holdDeliveryHours: n(d.hold_delivery_hours),
                holdPickupCustom: n(d.hold_pickup_custom),
                holdDeliveryCustom: n(d.hold_delivery_custom),
                holdMaxHours: n(d.hold_max_hours),
                holdMinHours: n(d.hold_min_hours),
                holdPickupMax: n(d.hold_pickup_max),
                holdPickupUsual: n(d.hold_pickup_usual),
                holdPickupUntil: n(d.hold_pickup_until),
                holdPickupUntilSaved: n(d.hold_pickup_until_saved),
                holdPickupUntilOwn: n(d.hold_pickup_until_saved) != null && n(d.hold_pickup_until_saved)! >= (n(d.hold_pickup_until) ?? 0),
            };
        } catch { return { ok: false }; }
    },

    /**
     * v15.43 — التاجر يضبط مهلة حجزه. `hours: null` = «اتبع افتراضي المنصّة».
     * 🪤 والقاعدة **ترفض** ما خرج عن المدى ولا تقصّه بصمت: التاجرُ كتب رقماً،
     *    فتغييرُه تحت يده دون أن يُقال كذبٌ هادئ. ولذلك تُعاد الحدود مع الخطأ.
     * 🔴 v17.57 — ونداءٌ لكلّ مهلةٍ وحدَها (`merchant_set_hold`): كان الحفظُ يُرسل الاستلامَ والتوصيلَ معاً، فتقرأ كلُّ
     *    بطاقةٍ نصفَها المخفيَّ من الخادم لحظةَ الحفظ كي لا تمحوه. و`until` موعدٌ للاستلام، وما يُرسل هو ما يُحفظ:
     *    موعدٌ غائبٌ يُلغي الموعد.
     * v17.61 — و`season:ramadan` لعروض الموسم الجاري وحدها، وما بعد آخر يومٍ فيه يردّه الخادم. والموسمُ يُسمّى: بدّله المديرُ
     *    والبطاقةُ مفتوحة، فلا يُحفظ لغير ما رآه التاجر.
     */
    saveHold: async (
        storeId: string, kind: 'pickup' | 'delivery' | `season:${string}`, hours: number | null, until: number | null = null,
    ): Promise<{ ok: boolean; error?: string; min?: number; max?: number; last?: number }> => {
        let { data, error } = await supabase.rpc('merchant_set_hold', {
            p_kind: kind, p_hours: hours, p_until: until === null ? null : new Date(until).toISOString(),
        });
        // الخادمُ قبل هجرة v17.57 لا يعرف هذا الباب: يُحفظ من القديم، ومعه المهلةُ الأخرى كما يعمل بها الخادمُ الآن.
        if (error?.code === 'PGRST202' && until === null && (kind === 'pickup' || kind === 'delivery')) {
            const now = await refundRepository.storePolicies(storeId, { fresh: true });
            if (!now.ok) return { ok: false, error: 'FAILED' };
            const { holdMinHours: lo = 0, holdMaxHours: hi = Infinity } = now;
            const other = (kind === 'pickup' ? now.holdDeliveryCustom : now.holdPickupCustom) ?? null;
            const kept = other === null ? null : Math.max(lo, Math.min(hi, other));
            ({ data, error } = await supabase.rpc('merchant_set_booking_holds',
                kind === 'pickup' ? { p_pickup: hours, p_delivery: kept } : { p_pickup: kept, p_delivery: hours }));
        }
        // 🔴 v17.25 — والحفظُ يُبطل ذاكرةَ السياسة **أيّاً كانت النتيجة** (خطأُ
        //    نقلٍ لا يعني أن الكتابة لم تقع): قارئٌ بعده — بطاقةٌ تُفتح، صفحةُ
        //    المتجر — كان يرى ما قبل الحفظ دقيقةً كاملة.
        invalidateAsyncMemo(storePoliciesKey(storeId));
        if (error) return { ok: false, error: error.message };
        const d: any = data || {};
        return d.ok ? { ok: true }
                    : { ok: false, error: String(d.error || 'FAILED').replace(/^(PICKUP|DELIVERY)_/, ''), min: d.min, max: d.max, last: d.last };
    },

    /**
     * v14.97 — **الردّ الفعليّ بضغطة**: يأمر بوّابة التاجر نفسها بإعادة المبلغ.
     * ═══════════════════════════════════════════════════════════════════════
     * 🔴 وهذا غير `resolve(...,'refund')` تماماً: تلك **تسجّل** ردّاً أجراه
     *    التاجر بيده خارج المنصّة؛ وهذه **تُجريه**. المالُ يخرج من حساب التاجر
     *    عند مزوّده — لا من تاكي، فتاكي لا تملك ريالاً منه أصلاً.
     *
     * والقفلُ في القاعدة لا هنا: `taki_claim_booking_refund` تُرجع `ok` مرّةً
     * واحدة لكلّ ردّ، فضغطتان متلاحقتان أو تبويبان لا يُخرجان المبلغ مرّتين.
     * ودورُ هذه الدالّة أن تنقل سببَ المزوّد كما هو — لا أن تُترجمه إلى
     * «تعذّر الاتصال» فيبقى التاجر لا يعرف لماذا رفضت بوّابته.
     */
    refundPaid: async (
        barcode: string, reason?: string, restock?: boolean | null,
    ): Promise<{ ok: boolean; error?: string; detail?: string; amount?: number; creditNoteNo?: string; settleFailed?: boolean }> => {
        try {
            const { data, error } = await supabase.functions.invoke('merchant-pay', {
                // v15.09 — جوابُ التاجر لهذا الردّ بعينه. `undefined` = لم يُسأل
                //           ⇒ يُؤخذ الجواب المقترَح من ملفّ المتجر.
                body: { op: 'refund', barcode, reason: reason || null,
                        ...(typeof restock === 'boolean' ? { restock } : {}) },
            });
            let payload: any = data;
            // 🪤 دالّةُ الحافة تردّ التفاصيل في جسمٍ بحالةٍ غير 2xx، و`invoke`
            //    تجعله `error` وتُخفي الجسم — فيُقرأ من `context` كما في
            //    مسار «ادفع الآن» (Bookings.tsx). بدونه يضيع سببُ المزوّد.
            if (error) {
                try { payload = await (error as any).context?.json?.(); } catch { /* ردٌّ غير JSON */ }
                if (!payload) return { ok: false, error: 'NETWORK', detail: error.message };
            }
            if (payload?.ok) {
                return {
                    ok: true, amount: Number(payload.amount) || undefined,
                    creditNoteNo: payload.credit_note_no || undefined,
                    settleFailed: !!payload.settle_failed,
                };
            }
            // 🪤 رفضُ المزوّد يعود بحالة 2xx وبمفتاح `reason` لا `error` — وقراءةُ
            //    `error` وحدها كانت تبتلعه وتعرض «REFUND_FAILED» العامّة، وهي
            //    بالضبط الجملةُ التي بُني هذا المسار كلّه على تجنّبها.
            const code = payload?.error || payload?.reason;
            return { ok: false, error: code || 'REFUND_FAILED', detail: payload?.detail || undefined };
        } catch (e) {
            return { ok: false, error: 'NETWORK', detail: (e as Error)?.message };
        }
    },

    /**
     * v14.97 — حالةُ التنفيذ على صفّ الحجز. تُقرأ من الجدول مباشرةً
     * (`bookings_select_own` تسمح للتاجر والمشتري بصفّهما وحده).
     * 🪤 `null` هنا تعني «لم يُطلب ردٌّ قطّ» — ولا تعني «تعذّرت القراءة»:
     *    الفشلُ يعود `null` أيضاً، ولذلك لا يُبنى عليه نفيٌ قاطع في الشاشة،
     *    بل تبقى الأزرار كما هي (درس `storePolicies` أعلاه).
     */
    execState: async (barcode: string): Promise<RefundExec | null> => {
        try {
            const { data, error } = await supabase
                .from('bookings').select(EXEC_COLS).eq('barcode', barcode).maybeSingle();
            if (error) { logger.warn('refund execState:', error.message); return null; }
            if (!data) return null;
            const r: any = data;
            return {
                state: (r.refund_state as RefundExecState) ?? null,
                claimedAt: r.refund_claimed_at ?? null,
                refundedAt: r.refunded_at ?? null,
                ref: r.refund_ref ?? null,
                amount: r.refund_amount != null ? Number(r.refund_amount) : null,
                reason: r.refund_reason ?? null,
            };
        } catch { return null; }
    },

    /**
     * التاجر يحفظ سياسته وشروطه.
     * 🔴 v17.25 — ويُبطل ذاكرةَ السياسة **أيّاً كانت النتيجة**، كحفظ المهلة: هو الكاتبُ
     *    الثاني للمفتاح نفسِه. بلا ذلك تُفتح بطاقتُه خلال الدقيقة بالنصّ **القديم**
     *    وزرُّها «محفوظة»، وحفظٌ بعدها يُعيد القديمَ فوق الجديد (قِيس).
     */
    savePolicies: async (
        storeId: string, refundPolicy: string, storeTerms: string,
    ): Promise<{ ok: boolean; error?: string }> => {
        const { data, error } = await supabase.rpc('merchant_set_policies', {
            p_refund_policy: refundPolicy || null, p_store_terms: storeTerms || null,
        });
        invalidateAsyncMemo(storePoliciesKey(storeId));
        if (error) return { ok: false, error: error.message };
        const d: any = data || {};
        return d.ok ? { ok: true } : { ok: false, error: d.error || 'FAILED' };
    },
};
