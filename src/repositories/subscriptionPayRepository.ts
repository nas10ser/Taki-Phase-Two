import { supabase } from '../services/supabaseClient';
import { parsePayLook, type PayLook } from '../utils/subscriptionPay';

/** نداءُ دالّة الدفع. جوابُ الرفض يصل في `error.context` حين تكون حالتُه غيرَ ٢٠٠، وما لم يُجب أحدٌ عنه `network`. */
const ask = async (body: Record<string, unknown>): Promise<{ ok: true; value: any } | { ok: false; error: string }> => {
    const { data, error } = await supabase.functions.invoke('merchant-pay', { body }).catch((e: unknown) => ({ data: null, error: e as any }));
    let payload: any = data;
    if (error) payload = await Promise.resolve((error as any)?.context?.json?.()).catch(() => null);
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'network' };
    return typeof payload.error === 'string' ? { ok: false, error: payload.error } : { ok: true, value: payload };
};

/** `paid`: دفعةٌ سابقةٌ له وصلت ولم نكن نعلم — فلا تُفتح له صفحةٌ ثانية. */
export type PayOpened = { ok: true; url: string } | { ok: true; paid: string } | { ok: false; error: string };
export type PaySeen = { ok: true; look: PayLook } | { ok: false; error: string };

const opened = async (body: Record<string, unknown>): Promise<PayOpened> => {
    const r = await ask(body);
    if (r.ok === false) return r;
    if (r.value.paid === true && typeof r.value.id === 'string') return { ok: true, paid: r.value.id };
    return typeof r.value.url === 'string' && r.value.url.startsWith('https://') ? { ok: true, url: r.value.url } : { ok: false, error: 'gateway_silent' };
};

export const subscriptionPayRepository = {
    /** يفتح صفحةَ الدفع. والمبلغُ والمواقعُ والمدّةُ ما رآه التاجر: إن تغيّر شيءٌ منها بعده رفضت القاعدة. */
    open: (pkg: { id: number; max: number; durationDays: number }, halalas: number, lang: 'ar' | 'en'): Promise<PayOpened> =>
        opened({ op: 'sub_create', package_id: pkg.id, halalas, max: Math.max(1, pkg.max), days: pkg.durationDays, lang }),

    /** ريالُ التجربة — للمدير الأعلى وحده. */
    openTrial: (): Promise<PayOpened> => opened({ op: 'sub_trial' }),

    /** حالُ محاولةٍ لصاحبها. والخادمُ يسأل البوّابةَ قبل أن يجيب. */
    async look(id: string): Promise<PaySeen> {
        const r = await ask({ op: 'sub_status', id });
        if (r.ok === false) return r;
        const look = parsePayLook(r.value);
        return look ? { ok: true, look } : { ok: false, error: 'network' };
    },

    /** هل تقبل البوّابةُ المفتاحَ من خادمنا؟ */
    async checkKey(): Promise<{ ok: true } | { ok: false; error: string }> {
        const r = await ask({ op: 'sub_check' });
        if (r.ok === false) return r;
        return r.value.ok === true ? { ok: true } : { ok: false, error: String(r.value.problem || 'network') };
    },
};
