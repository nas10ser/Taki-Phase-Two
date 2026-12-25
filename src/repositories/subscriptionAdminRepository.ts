import { supabase } from '../services/supabaseClient';
import { clearAdminCache } from '../services/adminService';
import { saveErrorMessage } from '../utils/publishError';
import { parseSubscription, type MySubscription } from '../utils/subscription';
import type { GrantParams } from '../utils/subscriptionGrant';

/**
 * نظامُ الاشتراك كما يديره المدير (v17.45) — كلُّ كتابةٍ بدوالّ الخادم، ولا يُكتب إعدادٌ من إعداداته مباشرةً: القاعدةُ
 * ترفض ذلك (`tr_guard_subscription_settings`)، لأن تشغيلَ المفتاح وحده يترك المتاجرَ بلا أيّامها المجّانيّة وبلا رسالة.
 */
export interface SubscriptionMode {
    required: boolean;
    freeDays: number;
    /** المديرُ الأعلى وحده يُغيّر. */
    canEdit: boolean;
    stores: number;
    exempt: number;
    paid: number;
    freePeriod: number;
    ended: number;
    unverified: number;
    /** موثّقٌ لم تبدأ أيّامُه بعد. */
    toStart: number;
    nextEnd: string | null;
    /** يُجدَّد لهم من App Store أو Google Play. */
    appStore: number;
}

export type ModeRead = { kind: 'ready'; mode: SubscriptionMode } | { kind: 'old' } | { kind: 'failed' };
export type ModeWrite = { ok: true; mode: SubscriptionMode | null } | { ok: false; error: string };

/** متجرٌ بعينه: ما يراه صاحبُه، وما تعرفه الإدارةُ وحدها. */
export interface StoreSubscriptionAdmin {
    sub: MySubscription;
    packageId: number | null;
    /** سعرُه المتّفقُ عليه عن ثلاثين يوماً قبل النسبة، ونسبتُه — `null` لمن لا تُعرض له المبالغ. */
    monthly: number | null;
    discount: number | null;
    notes: string;
    /** سقفُ مواقعَ وضعته الإدارةُ لهذا المتجر، أو `null` = يتبع باقتَه. */
    customCap: number | null;
}
export type StoreRead = { kind: 'ready'; store: StoreSubscriptionAdmin } | { kind: 'old' } | { kind: 'failed' };
export type StoreWrite = {
    ok: true;
    /** `null`: خادمٌ لم تصله v17.45 لا يقول هل أرسل — فلا يُدّعى شيء. */
    told: boolean | null; sub: MySubscription | null;
    /** عروضُه التي توقّفت مع هذا الحفظ. */
    paused: number;
    /** حُفظ ليلاً: إيقافُ العروض ورسالتُه صباحاً. */
    atMorning: boolean;
    /** «إنهاء الباقة»: `false` = لم تكن له باقةٌ منّا، فلم يتغيّر شيء. و`null`: خادمٌ لا يقول. */
    ended: boolean | null;
} | { ok: false; error: string };

const amount = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const count = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; };

export const parseMode = (raw: any): SubscriptionMode | null => {
    if (!raw || typeof raw !== 'object' || typeof raw.required !== 'boolean') return null;
    return {
        required: raw.required, freeDays: count(raw.free_days), canEdit: raw.can_edit === true,
        stores: count(raw.stores), exempt: count(raw.exempt), paid: count(raw.paid), freePeriod: count(raw.free_period),
        ended: count(raw.ended), unverified: count(raw.unverified), toStart: count(raw.to_start),
        nextEnd: typeof raw.next_end === 'string' ? raw.next_end : null, appStore: count(raw.app_store),
    };
};

/** ما ترفضه دوالُّ الاشتراك بالعربيّة — لوحةُ المدير عربيّةٌ عمداً. */
export const refusalText = (code: string): string => {
    switch (code) {
        case 'bad_days': return 'اكتب عدداً من 1 إلى 365.';
        case 'busy': return 'المهمة التلقائية تعمل على الاشتراكات الآن. أعد الضغط بعد قليل.';
        case 'already_started': return 'الاشتراك ملزم أصلاً، ولم يتغيّر شيء.';
        case 'already_free': return 'المنصة مجانية للجميع أصلاً، ولم يتغيّر شيء.';
        default: return 'لم يُحفظ شيء. أعد المحاولة بعد قليل.';
    }
};

const write = async (fn: string, args: Record<string, unknown>): Promise<ModeWrite> => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { ok: false, error: error.code === '42501' ? 'هذا القرار للمدير الأعلى وحده.' : saveErrorMessage(error, true) };
    const res = data as any;
    if (res?.success !== true) return { ok: false, error: refusalText(String(res?.error ?? '')) };
    return { ok: true, mode: parseMode(res.mode) };
};

const apply = async (storeId: string, args: Record<string, unknown>): Promise<StoreWrite> => {
    const { data, error } = await supabase.rpc('admin_apply_subscription', { p_store_id: storeId, ...args });
    if (error) return { ok: false, error: saveErrorMessage(error, true) };
    const res = data as any;
    if (res?.success !== true) return { ok: false, error: refusalText('') };
    clearAdminCache();
    return { ok: true, told: typeof res.told === 'boolean' ? res.told : null, paused: count(res.paused), atMorning: res.at_morning === true, ended: typeof res.ended === 'boolean' ? res.ended : null, sub: parseSubscription(res.subscription) };
};

export const subscriptionAdminRepository = {
    async store(storeId: string): Promise<StoreRead> {
        const { data, error } = await supabase.rpc('admin_store_subscription', { p_store_id: storeId });
        if (error) return { kind: error.code === 'PGRST202' ? 'old' : 'failed' };
        const raw = data as any;
        const sub = parseSubscription(raw);
        if (!sub) return { kind: 'failed' };
        return {
            kind: 'ready',
            store: {
                sub,
                packageId: Number.isInteger(raw.package_id) ? raw.package_id : null,
                monthly: amount(raw.monthly_amount),
                discount: amount(raw.discount),
                notes: typeof raw.notes === 'string' ? raw.notes : '',
                customCap: Number.isInteger(raw.custom_locations) && raw.custom_locations > 0 ? raw.custom_locations : null,
            },
        };
    },
    grant: (storeId: string, params: GrantParams): Promise<StoreWrite> => apply(storeId, { ...params }),
    /** سقفُ المواقع وحده: صفرٌ = يتبع الباقة. لا يمسّ باقتَه ولا أيّامَه، ولا يُرسل شيئاً. */
    setCap: (storeId: string, cap: number): Promise<StoreWrite> => apply(storeId, { p_plan: 'keep', p_max_branches: cap, p_send_notification: false }),
    async mode(): Promise<ModeRead> {
        const { data, error } = await supabase.rpc('admin_subscription_mode');
        if (error) return { kind: error.code === 'PGRST202' ? 'old' : 'failed' };
        const mode = parseMode(data);
        return mode ? { kind: 'ready', mode } : { kind: 'failed' };
    },
    setDays: (days: number): Promise<ModeWrite> => write('admin_subscription_days', { p_days: days }),
    start: (days: number): Promise<ModeWrite> => write('admin_subscription_start', { p_days: days }),
    makeFree: (): Promise<ModeWrite> => write('admin_subscription_free', {}),
};
