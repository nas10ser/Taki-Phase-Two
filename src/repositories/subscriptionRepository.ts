import { supabase } from '../services/supabaseClient';
import { parseSubscription, type MySubscription } from '../utils/subscription';

/** لماذا لم يتغيّر التجديد؟ `store` = يُدار من متجر التطبيقات · `none` = لا باقةَ تتجدّد وحدها · `failed` = تعذّر. */
export type RenewRefusal = 'store' | 'none' | 'failed';

/** مفتاحُ الاشتراك كما حُفظ: `null` = لم يُقرأ أو لم يُحفظ. */
const gate = async (): Promise<boolean | null> => {
    const { data, error } = await supabase.from('platform_settings').select('value').eq('key', 'payment_gateway_enabled').maybeSingle();
    return !error && typeof data?.value === 'boolean' ? data.value : null;
};

export const subscriptionRepository = {
    /** حالةُ اشتراك صاحب الجلسة. `null` = لم تُعرف: تعذّرت القراءة، أو خادمٌ لم تبلغه هجرةُ v17.45. */
    async mine(): Promise<MySubscription | null> {
        const { data, error } = await supabase.rpc('my_subscription');
        return error ? null : parseSubscription(data);
    },

    /** سقفُ مواقع المتجر من صفّه — حين لا تُعرف حالةُ اشتراكه. */
    async myLocationCap(uid: string): Promise<number | null> {
        const { data, error } = await supabase.from('store_profiles').select('max_branches').eq('store_id', uid).maybeSingle();
        const n = Number(data?.max_branches);
        return error || !(n > 0) ? null : n;
    },

    /** هل مفتاحُ المنصّة يقول «مجّانيّةٌ للجميع»؟ يُسأل حين لا تُعرف حالةُ المتجر (خادمٌ قبل v17.45)، وما لم يُقرأ ليس «نعم». */
    async freeForEveryone(): Promise<boolean> { return (await gate()) === false; },

    /** يلزم الاشتراكُ لنشر العروض؟ وما لم يُقرأ ليس «نعم». */
    async required(): Promise<boolean> { return (await gate()) === true; },

    // 🔴 v17.32 — حُذف `updateSubscription` و`grantCustomSubscription`: بلا منادٍ، وكلاهما `upsert` على صفّ
    //    المتجر — إدراجٌ يرفضه حارسُ الاشتراك (`tr_guard_store_billing_ins`) لكلّ تاجر. الاشتراكُ يُكتب في
    //    القاعدة وحدها (`admin_apply_subscription` · مسارُ الدفع)، و`test-profile-writes.js` يمنع عودةَ الإدراج.

    /** تفعيلُ باقةٍ بلا مقابل. يُعيد `null` إن فُعّلت، أو رمزَ الرفض (يصوغه `subscribeErrorMessage`). */
    async subscribeFree(packageId: number): Promise<string | null> {
        const { data, error } = await supabase.rpc('subscribe_self_to_package', { p_package_id: packageId });
        if (error) return error.message || 'failed';
        return data?.success ? null : data?.error || 'failed';
    },

    /** إيقافُ تجديد باقةٍ بلا مقابلٍ أو إعادتُه. الباقةُ تبقى ساريةً إلى موعدها في الحالين. */
    async setAutoRenew(on: boolean): Promise<{ ok: true } | { ok: false; why: RenewRefusal }> {
        const { error } = await supabase.rpc('merchant_set_subscription_renew', { p_on: on });
        if (!error) return { ok: true };
        return { ok: false, why: error.hint === 'managed_by_store' ? 'store' : error.hint === 'nothing_to_renew' ? 'none' : 'failed' };
    },
};
