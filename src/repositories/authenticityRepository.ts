import { supabase } from '../services/supabaseClient';

/**
 * authenticityRepository — buyer votes on whether an OFFER is real or fake.
 *
 * One vote per (deal, user); re-voting UPDATES the previous vote (editable
 * since v12.30 — a buyer can flip real/fake after a re-purchase, so merchants
 * can't lock-in a first favourable vote by swapping the product). Writes go through the
 * SECURITY DEFINER RPC `cast_authenticity_vote` (reads auth.uid(), resolves the
 * store server-side) so the client never needs INSERT rights on the table and
 * the voter's identity is never exposed publicly. Aggregate counts come from
 * `authenticity_counts` (also DEFINER) which returns per-deal real/fake totals
 * plus the caller's own vote. v11.97
 */
export interface AuthenticityCount {
    dealId: string;
    realCount: number;
    fakeCount: number;
    myVote: boolean | null;
}

export const authenticityRepository = {
    /**
     * تسجيلُ «أعجبني / لم يعجبني» على عرض — ومع السلبيّ **سببٌ بنقرة**.
     *
     * 🔴 v16.93 — السببُ هو ما يحوّل الرقمَ إلى قرار: «لم يعجبني» عدٌّ لا
     *    يُصلح شيئاً، ومعه «٣ من ٤ قالوا: الكمّيّة أقلّ ممّا توقّعوا» تصير
     *    تعليماتٍ للتاجر. ولا يراه المشتري أبداً (طلبُ ناصر: «في حال عدم
     *    الإعجاب لا تظهره إلّا للتاجر نفسه ليقيّم عرضه»).
     * 🪤 وثلاثةُ مُعاملاتٍ مسمّاةٍ تختار النسخةَ الثلاثيّة بلا لبس: النسخةُ
     *    ذاتُ المُعاملَين باقيةٌ **غلافاً** لعملاءَ لم تصلهم النشرةُ بعد،
     *    وإسقاطُها كان يُسكت كلَّ واحدٍ منهم (فخُّ v14.25).
     */
    vote: async (dealId: string, isReal: boolean, reason?: string | null): Promise<boolean> => {
        const { error } = await supabase.rpc('cast_authenticity_vote', {
            p_deal_id: dealId,
            p_is_real: isReal,
            p_reason: isReal ? null : (reason || null),
        });
        if (error) {
            console.error('cast_authenticity_vote failed:', error.message);
            return false;
        }
        return true;
    },

    /** Per-deal real/fake counts (+ caller's own vote) for a batch of deals. */
    counts: async (dealIds: string[]): Promise<Record<string, AuthenticityCount>> => {
        if (!dealIds || dealIds.length === 0) return {};
        const { data, error } = await supabase.rpc('authenticity_counts', { p_deal_ids: dealIds });
        if (error) {
            console.warn('authenticity_counts failed:', error.message);
            return {};
        }
        const out: Record<string, AuthenticityCount> = {};
        for (const r of (data || []) as any[]) {
            out[r.deal_id] = {
                dealId: r.deal_id,
                realCount: Number(r.real_count) || 0,
                fakeCount: Number(r.fake_count) || 0,
                myVote: typeof r.my_vote === 'boolean' ? r.my_vote : null,
            };
        }
        return out;
    },
};
