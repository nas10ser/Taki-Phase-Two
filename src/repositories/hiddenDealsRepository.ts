/**
 * hiddenDealsRepository — إخفاءُ الإدارة لعرضٍ ورفعُه (v17.45).
 *
 * كان الإخفاءُ بلا رجعة من هنا: زرٌّ يُخفي ولا شاشةَ تُعيد. والقاعدةُ تحفظ الآن ما أُخفي وسببَه، ولا يعيده إلى
 * المشترين إلّا رفعُ الإخفاء — فهذه الشاشةُ بابُه الوحيد.
 */
import { supabase } from '../services/supabaseClient';
import { isOurArabic } from '../utils/publishError';

export interface HiddenDeal {
    dealId: string;
    name: string;
    store: string;
    reason: string;
    hiddenAt: string;
}

export interface HiddenDealsPage { total: number; rows: HiddenDeal[] }

export type HideResult = { ok: true; /** ظاهرٌ الآن أم متوقّف */ active: boolean } | { ok: false; message: string };

const WHY: Record<string, string> = {
    NOT_FOUND: 'هذا العرض لم يعد موجوداً.',
    DEAL_DELETED: 'حذف التاجر هذا العرض، فلا يراه أحد.',
    NOT_HIDDEN: 'لا إخفاء على هذا العرض الآن.',
    REASON_REQUIRED: 'اكتب سبب الإخفاء، فهو يصل التاجر.',
};
const FAILED = 'لم يصل الطلب إلى الخادم. تحقّق من اتصالك وأعد المحاولة.';

const setHidden = async (dealId: string, hide: boolean, reason: string | null): Promise<HideResult> => {
    try {
        const { data, error } = await supabase.rpc('admin_hide_deal', { p_deal_id: dealId, p_hide: hide, p_reason: reason });
        if (error) return { ok: false, message: isOurArabic(error.message) ? error.message : FAILED };
        const r = (data ?? {}) as { ok?: boolean; error?: string; status?: string };
        return r.ok ? { ok: true, active: r.status === 'active' } : { ok: false, message: WHY[r.error ?? ''] ?? FAILED };
    } catch {
        return { ok: false, message: FAILED };
    }
};

export const hiddenDealsRepository = {
    /** `'missing'` = قاعدةٌ لم تصلها الهجرةُ بعد (فلا تُرسم القائمة) · `null` = تعذّرت القراءة. */
    async list(offset = 0): Promise<HiddenDealsPage | 'missing' | null> {
        try {
            const { data, error } = await supabase.rpc('admin_hidden_deals', { p_limit: 50, p_offset: offset });
            if (error) return error.code === 'PGRST202' ? 'missing' : null;
            const d = data as { total?: number; rows?: Record<string, string | null>[] } | null;
            if (!d || !Array.isArray(d.rows)) return null;
            return {
                total: Number(d.total) || 0,
                rows: d.rows.map((r) => ({
                    dealId: r.deal_id ?? '', name: r.name?.trim() || 'عرض بلا اسم', store: r.store?.trim() || 'متجر بلا اسم',
                    reason: r.reason ?? '', hiddenAt: r.hidden_at ?? '',
                })),
            };
        } catch {
            return null;
        }
    },
    hide: (dealId: string, reason: string): Promise<HideResult> => setHidden(dealId, true, reason),
    restore: (dealId: string): Promise<HideResult> => setHidden(dealId, false, null),
};
