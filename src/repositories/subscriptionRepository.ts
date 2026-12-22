import { supabase } from '../services/supabaseClient';

export interface SubscriptionStatus {
    plan: string;
    expiresAt: string | null;
    startedAt: string | null;
    amount: number;
    isPinned: boolean;
    maxBranches: number;
    /** v11.38 — auto-renew flag (default true) + cancellation timestamp. */
    autoRenew: boolean;
    canceledAt: string | null;
}

export const subscriptionRepository = {
    async getStoreSubscription(storeId: string): Promise<SubscriptionStatus | null> {
        const { data, error } = await supabase
            .from('store_profiles')
            .select('subscription_plan, subscription_expires_at, subscription_started_at, subscription_amount, is_pinned, max_branches, auto_renew, subscription_canceled_at')
            .eq('store_id', storeId)
            .single();

        if (error) {
            console.error('Error fetching subscription:', error);
            return null;
        }

        return {
            plan: data.subscription_plan || 'free',
            expiresAt: data.subscription_expires_at,
            startedAt: data.subscription_started_at,
            amount: Number(data.subscription_amount) || 0,
            isPinned: data.is_pinned || false,
            maxBranches: data.max_branches || 3,
            // Columns added in v11.38 — default safely for older cached rows.
            autoRenew: data.auto_renew !== false,
            canceledAt: data.subscription_canceled_at ?? null,
        };
    },

    // 🔴 v17.32 — حُذف `updateSubscription` و`grantCustomSubscription`: بلا منادٍ، وكلاهما `upsert` على صفّ
    //    المتجر — إدراجٌ يرفضه حارسُ الاشتراك (`tr_guard_store_billing_ins`) لكلّ تاجر. الاشتراكُ يُكتب في
    //    القاعدة وحدها (`admin_apply_subscription` · مسارُ الدفع)، و`test-profile-writes.js` يمنع عودةَ الإدراج.

    /**
     * Cancel (keep the paid period) or resume auto-renew (v11.38).
     * p_on=false → auto-renew off + canceled stamp, access stays until expiry.
     * p_on=true  → auto-renew on, cancellation cleared, frozen deals restored.
     */
    async setAutoRenew(on: boolean): Promise<{ success: boolean; expiresAt?: string | null; error?: string }> {
        const { data, error } = await supabase.rpc('merchant_set_subscription_renew', { p_on: on });
        if (error) return { success: false, error: error.message };
        return { success: true, expiresAt: (data as any)?.expires_at ?? null };
    },

};
