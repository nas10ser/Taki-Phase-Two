import { supabase } from '../services/supabaseClient';
import { saveErrorMessage } from '../utils/publishError';

/**
 * «الدفع من الموقع» كما يديره المدير (v17.46): مفتاحُ حساب تاكي في البوّابة، وهل فُتح الدفعُ للتجار، وما ينتظر قراراً.
 *
 * المفتاحُ يُكتب ولا يُقرأ: لا تعيده القاعدةُ (إلّا آخرَ أربعة محارف)، ولا يبقى في الصفحة بعد حفظه.
 */
export interface PayGate {
    open: boolean;
    env: 'live' | 'test' | null;
    keyTail: string;
    /** متى قبلته البوّابةُ من خادمنا، ومتى اكتملت به دفعةُ التجربة. */
    checkedAt: string | null;
    provedAt: string | null;
    /** آخرُ رفضٍ منها. */
    problem: string | null;
    canEdit: boolean;
    /** محاولاتٌ تنتظر قرار المدير. */
    review: number;
}
export type PayGateRead = { kind: 'ready'; gate: PayGate } | { kind: 'old' } | { kind: 'denied' } | { kind: 'failed' };

export type PayTryStatus = 'open' | 'applied' | 'review' | 'returned' | 'closed';
export interface PayTry {
    id: string;
    kind: 'package' | 'trial';
    env: 'live' | 'test';
    status: PayTryStatus;
    problem: string | null;
    total: number;
    createdAt: string;
    paidAt: string | null;
    /** رقمُ الفاتورة عند البوّابة: به تُعرف في لوحتها. */
    ref: string;
    note: string;
    store: string;
    pkg: string;
    days: number;
    /** طلب المديرُ سؤالَ البوّابة عنها ولم يصل الجوابُ بعد. */
    asking: boolean;
}
export type PayTriesRead = { ok: true; rows: PayTry[]; more: boolean } | { ok: false };
export type PayWrite = { ok: true } | { ok: false; error: string };

const PAGE = 20;
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const when = (v: unknown): string | null => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
const STATUS: readonly PayTryStatus[] = ['open', 'applied', 'review', 'returned', 'closed'];

export const parseGate = (raw: any): PayGate | null => {
    if (!raw || typeof raw !== 'object' || typeof raw.is_open !== 'boolean') return null;
    return {
        open: raw.is_open, env: raw.env === 'live' || raw.env === 'test' ? raw.env : null, keyTail: text(raw.key_tail),
        checkedAt: when(raw.checked_at), provedAt: when(raw.proved_at), problem: text(raw.problem) || null,
        canEdit: raw.can_edit === true, review: Number.isInteger(raw.review) && raw.review > 0 ? raw.review : 0,
    };
};

/** صفٌّ لا يُقرأ يُسقط القائمةَ كلَّها بخطأ: مالٌ ينتظر لا يُخفى بصمت. */
export const parseTry = (raw: any): PayTry => {
    const total = Number(raw?.total);
    if (typeof raw?.id !== 'string' || !STATUS.includes(raw.status) || !Number.isFinite(total) || !when(raw.created_at)) throw new Error('BAD_ROW');
    return {
        id: raw.id, kind: raw.kind === 'trial' ? 'trial' : 'package', env: raw.env === 'test' ? 'test' : 'live', status: raw.status,
        problem: text(raw.problem) || null, total, createdAt: raw.created_at, paidAt: when(raw.paid_at), ref: text(raw.ref), note: text(raw.note), asking: raw.asking === true,
        store: text(raw.store), pkg: text(raw.package), days: Number.isInteger(raw.days) ? raw.days : 0,
    };
};

/** ما ترفضه دوالُّ الدفع بالعربيّة — لوحةُ المدير عربيّةٌ عمداً. */
export const payRefusal = (code: string): string => {
    switch (code) {
        case 'publishable': return 'هذا المفتاح المعلن، ويبدأ بـ pk. المطلوب المفتاح السري، ويبدأ بـ sk_live.';
        case 'bad_key': return 'هذا ليس مفتاحاً سرياً كاملاً. انسخه من لوحة ميسر كما هو، ويبدأ بـ sk_live.';
        case 'not_proved': return 'لا يُفتح الدفع قبل أن تنجح دفعة التجربة بالمفتاح الحي.';
        case 'not_waiting': return 'هذه المحاولة لم تعد تنتظر قراراً.';
        case 'amount': return 'المبلغ الذي وصل ليس مبلغ الباقة، فلا تُفعَّل به. ردّه من لوحة ميسر ثم اضغط «رددت المبلغ».';
        case 'missing': return 'لا نعرف هل وصل مالها، فلا تُفعَّل بها باقة. ابحث عنها في حساب ميسر السابق ثم أنهها.';
        case 'test_money': return 'دُفعت بمفتاح تجربة، فلا مال وراءها.';
        case 'two_packages': return 'لهذا المتجر باقتان الآن: الجارية والتي بعدها. فعّلها بعد أن تنتهي الأولى، أو ردّ المبلغ.';
        case 'exempt': return 'هذا المتجر معفى من الاشتراك. ألغِ إعفاءه أولاً، أو ردّ المبلغ.';
        case 'covered': return 'لهذا المتجر باقة بلا مقابل تكفي هذا العدد من المواقع. ردّ المبلغ.';
        case 'account_gone': return 'حُذف حساب هذا المتجر، فلا تُفعَّل له باقة. ردّ المبلغ من لوحة ميسر.';
        case 'note_needed': return 'اكتب ملاحظة أولاً، مثل رقم عملية الرد في ميسر.';
        default: return 'لم يُنفّذ شيء. أعد المحاولة بعد قليل.';
    }
};

const write = async (fn: string, args: Record<string, unknown>): Promise<PayWrite> => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { ok: false, error: error.code === '42501' ? 'هذا القرار للمدير الأعلى وحده.' : saveErrorMessage(error, true) };
    const res = data as any;
    return res?.success === true ? { ok: true } : { ok: false, error: payRefusal(String(res?.error ?? '')) };
};

export const subscriptionPayAdminRepository = {
    async gate(): Promise<PayGateRead> {
        const { data, error } = await supabase.rpc('admin_sub_pay');
        if (error) return { kind: error.code === 'PGRST202' ? 'old' : error.code === '42501' ? 'denied' : 'failed' };
        const gate = parseGate(data);
        return gate ? { kind: 'ready', gate } : { kind: 'failed' };
    },
    /** `waiting`: ما ينتظر قراراً وحده. و`before` موعدُ آخر ما عُرض: تُقرأ التي قبله. */
    async tries(waiting: boolean, before: string | null = null): Promise<PayTriesRead> {
        const { data, error } = await supabase.rpc('admin_sub_checkouts', { p_review: waiting, p_before: before, p_limit: PAGE });
        if (error || !Array.isArray(data)) return { ok: false };
        try { return { ok: true, rows: data.map(parseTry), more: data.length === PAGE }; } catch { return { ok: false }; }
    },
    saveKey: (key: string): Promise<PayWrite> => write('admin_sub_pay_key', { p_key: key }),
    setOpen: (open: boolean): Promise<PayWrite> => write('admin_sub_pay_open', { p_open: open }),
    decide: (id: string, action: 'apply' | 'returned' | 'ask', note: string | null): Promise<PayWrite> => write('admin_sub_checkout_do', { p_id: id, p_action: action, p_note: note }),
};
