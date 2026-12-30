import { supabase } from '../services/supabaseClient';

/**
 * Contests / Surveys with prizes (v11.44).
 *
 * Public users submit (name + phone + answers) through the `submit_contest_entry`
 * SECURITY DEFINER RPC, which auto-grades server-side — the client can never set
 * its own score/qualified. Entries (PII) are admin-read-only via RLS. The draw and
 * the masked public results are also definer RPCs. The admin builds questions with
 * correct answers; qualification is decided by `pass_mode`.
 */

export type QuestionType = 'text' | 'fill' | 'choice';

export interface ContestQuestion {
    id: string;
    type: QuestionType;
    prompt: string;
    options?: string[];        // choice only
    correctAnswer?: string;    // legacy single answer (kept in sync = first of correctAnswers)
    /** v12.37 — choice questions may accept SEVERAL correct answers; the
     *  participant's single pick scores when it matches ANY of them.
     *  Empty/absent ⇒ not auto-graded (free answer). */
    correctAnswers?: string[];
    points?: number;           // default 1
    required?: boolean;
}

export interface SocialTask {
    id: string;
    prompt: string;            // e.g. «أين تابعت حسابنا؟» — self-declared text
}

export type ContestStatus = 'draft' | 'active' | 'closed' | 'drawn';
export type PassMode = 'all_correct' | 'any' | 'collect';
export type RevealPhone = 'full' | 'last4' | 'hidden';
export type ContestAudience = 'all' | 'buyers' | 'sellers';

export interface Contest {
    id: string;
    title: string;
    description: string;
    prize: string;
    status: ContestStatus;
    questions: ContestQuestion[];
    social_tasks: SocialTask[];
    pass_mode: PassMode;
    reveal_name: boolean;
    reveal_phone: RevealPhone;
    audience: ContestAudience;     // who the contest targets (v11.47)
    banner_image: string | null;   // optional custom hero-banner image (v11.49)
    starts_at: string | null;
    ends_at: string | null;
    /** v12.35 — owner toggle: send an in-app notification when activated. */
    notify_inapp: boolean;
    /** v12.35 — when the announcement was actually broadcast (null = never). */
    announced_at: string | null;
    created_at?: string;
}

export interface ContestEntry {
    id: string;
    contest_id: string;
    name: string;
    phone: string;
    answers: Record<string, string>;
    social_answers: Record<string, string>;
    score: number;
    max_score: number;
    qualified: boolean;
    is_winner: boolean;
    /** v14.65 — توثيق تسليم الجائزة (للإدارة وحدها). */
    prize_delivered?: boolean;
    prize_delivered_at?: string | null;
    prize_note?: string | null;
    /**
     * v16.55 (أمرُ ناصر) — متى أُشعر الفائزُ بفوزه، و`null` = **لم يُشعر بعد**.
     * الإشعارُ لم يعد تلقائياً مع السحب: بعضُ شروط المسابقة لا تُفحص آلياً
     * (أن يضع حسابه في التواصل · أن يكون متابِعاً)، فيتحقّق منها ناصرُ أوّلاً
     * ثمّ يضغط الزرّ.
     */
    notified_at?: string | null;
    created_at: string;
}

/** نصُّ رموز `notifyWinner` — مكانٌ واحد يقرؤه كلُّ من يعرض الخطأ. */
const WINNER_NOTIFY_ERRORS: Record<string, string> = {
    FORBIDDEN:   'لا تملك صلاحية المسابقات.',
    NOT_FOUND:   'لم أجد هذه المشاركة — حدّث الصفحة.',
    NOT_WINNER:  'هذه المشاركة ليست فائزة.',
    NO_ACCOUNT:  'هذا الفائز شارك بلا حساب في تاكي، فلا صندوقَ إشعاراتٍ يصله. تواصل معه على جواله.',
    RPC:         'تعذّر إرسال الإشعار — أعد المحاولة.',
};

export const winnerNotifyError = (code: string | null | undefined): string =>
    (code && WINNER_NOTIFY_ERRORS[code]) || WINNER_NOTIFY_ERRORS.RPC;

export interface MaskedWinner { name: string; phone: string | null; }

/** v12.30 — «سحب مخصص»: draw straight from platform activity, no questions. */
export type DrawSource = 'buyers_booked' | 'stores_booked' | 'registered';
export type DrawRole = 'all' | 'buyers' | 'sellers';
export interface DrawWinner { id: string; name: string | null; phone: string | null; shop?: string | null; }
export interface CustomDraw {
    id: string;
    title: string;
    source: DrawSource;
    role_filter: DrawRole;
    from_ts: string | null;
    to_ts: string | null;
    winners_count: number;
    pool_size: number;
    winners: DrawWinner[];
    created_at: string;
}

/**
 * Is a contest LIVE right now for the public? Must be active AND inside its
 * scheduled window. A contest scheduled to start later stays invisible until
 * its `starts_at` passes — even if the admin pressed «تفعيل» early. (v11.46)
 */
export const isContestLive = (c: Contest): boolean => {
    if (c.status !== 'active') return false;
    const now = Date.now();
    if (c.starts_at && new Date(c.starts_at).getTime() > now) return false;
    if (c.ends_at && new Date(c.ends_at).getTime() < now) return false;
    return true;
};

/**
 * Should a contest appear on the public list? Only LIVE contests show — once a
 * contest ends, is stopped (closed), or has been drawn, it disappears entirely
 * (no «انتهت المسابقة» placeholder). A future `starts_at` also keeps it hidden
 * until it begins. (v11.47 — owner asked ended contests to vanish.)
 */
export const isContestPubliclyVisible = (c: Contest): boolean => isContestLive(c);

/**
 * Does this contest target the given user type? `all` → everyone; `sellers` →
 * sellers only; `buyers` → buyers + guests (potential shoppers). Admins always
 * see everything (so the owner can preview any audience). (v11.47)
 */
export const contestMatchesAudience = (c: Contest, userType?: string | null): boolean => {
    const aud = c.audience || 'all';
    if (aud === 'all' || userType === 'admin') return true;
    if (aud === 'sellers') return userType === 'seller';
    // buyers: anyone who isn't a seller (registered buyers + guests)
    return userType !== 'seller';
};

/**
 * v16.16 — يُصدَّر لأن `taki_home_payload` تُعيد صفوفَ المسابقات **خاماً**
 * مع بقيّة حمولة الرئيسية في نداءٍ واحد. فلو حُوِّلت هناك بنسخةٍ ثانية
 * لانحرفت الصيغتان بأوّل عمودٍ يُضاف (درسُ «النسخةُ الثانية تنحرف»).
 */
export const sanitizeContestRow = (r: any): Contest => sanitize(r);

const sanitize = (r: any): Contest => ({
    id: r.id,
    title: r.title || '',
    description: r.description || '',
    prize: r.prize || '',
    status: (r.status as ContestStatus) || 'draft',
    questions: Array.isArray(r.questions) ? r.questions : [],
    social_tasks: Array.isArray(r.social_tasks) ? r.social_tasks : [],
    pass_mode: (r.pass_mode as PassMode) || 'all_correct',
    reveal_name: r.reveal_name !== false,
    reveal_phone: (r.reveal_phone as RevealPhone) || 'last4',
    audience: (r.audience as ContestAudience) || 'all',
    banner_image: r.banner_image ?? null,
    starts_at: r.starts_at ?? null,
    ends_at: r.ends_at ?? null,
    notify_inapp: r.notify_inapp !== false,
    announced_at: r.announced_at ?? null,
    created_at: r.created_at,
});

export const contestRepository = {
    /** RLS returns active/closed/drawn to the public; everything to admins. */
    /** `null` = تعذّرت القراءة؛ والقائمةُ الفارغة = لا مسابقات. */
    async list(): Promise<Contest[] | null> {
        const { data, error } = await supabase.from('contests').select('*').order('created_at', { ascending: false });
        if (error) { console.error('[contestRepository.list]', error); return null; }
        return (data || []).map(sanitize);
    },

    async get(id: string): Promise<Contest | null> {
        const { data } = await supabase.from('contests').select('*').eq('id', id).maybeSingle();
        return data ? sanitize(data) : null;
    },

    async save(c: Partial<Contest>): Promise<{ success: boolean; error?: string; id?: string }> {
        const row: any = {
            title: (c.title || '').trim(),
            description: c.description || '',
            prize: c.prize || '',
            status: c.status || 'draft',
            questions: c.questions || [],
            social_tasks: c.social_tasks || [],
            pass_mode: c.pass_mode || 'all_correct',
            reveal_name: c.reveal_name !== false,
            reveal_phone: c.reveal_phone || 'last4',
            audience: c.audience || 'all',
            banner_image: c.banner_image || null,
            starts_at: c.starts_at || null,
            ends_at: c.ends_at || null,
            notify_inapp: c.notify_inapp !== false,
            updated_at: new Date().toISOString(),
        };
        if (!row.title) return { success: false, error: 'العنوان مطلوب' };
        if (c.id) {
            const { error } = await supabase.from('contests').update(row).eq('id', c.id);
            return error ? { success: false, error: error.message } : { success: true, id: c.id };
        }
        const { data, error } = await supabase.from('contests').insert(row).select('id').maybeSingle();
        return error ? { success: false, error: error.message } : { success: true, id: data?.id };
    },

    async setStatus(id: string, status: ContestStatus): Promise<{ error?: any }> {
        return supabase.from('contests').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
    },

    /**
     * v12.35 — broadcast an in-app announcement for a contest to its audience
     * (via the gated admin_broadcast_notification RPC), then stamp
     * announced_at so it's never sent twice by accident.
     */
    async announce(c: Contest): Promise<{ success: boolean; notified?: number; error?: string }> {
        const lines = (prize: string, now: string) => [c.prize ? `🏆 ${prize}: ${c.prize}` : '', (c.description || '').trim(), now].filter(Boolean).join('\n');
        const body = lines('الجائزة', 'شارك الآن من صفحة المسابقات!');
        const { data, error } = await supabase.rpc('admin_broadcast_notification', {
            p_title_ar: `🎁 مسابقة جديدة: ${c.title}`,
            p_body_ar: body,
            p_audience: c.audience === 'sellers' ? 'sellers' : c.audience === 'buyers' ? 'buyers' : 'all',
            p_type: 'contest',
            // v16.65 — إعلانُ المسابقة ترويجٌ: يُعلن نفسَه فيحجبه حارسُ الدفع
            // عمّن لم يوافق (بندُ أبل ٤.٥.٤)، ويبقى في صندوق الإشعارات.
            // ومن واجهتُه إنجليزيّةٌ يقرؤه بها: ما كتبه المديرُ كما كتبه، وما حوله مترجَم (v17.54)
            p_meta: {
                contestId: c.id, actionUrl: '/contests', promo: true,
                title_en: `🎁 New contest: ${c.title}`, body_en: lines('Prize', 'Enter now from the Contests page!'),
            },
            p_inapp: true,
            p_email: false,
        });
        if (error) return { success: false, error: error.message };
        const d = data as any;
        if (!d?.success) return { success: false, error: d?.error || 'تعذّر الإرسال' };
        await supabase.from('contests')
            .update({ announced_at: new Date().toISOString(), updated_at: new Date().toISOString() })
            .eq('id', c.id);
        return { success: true, notified: Number(d?.notified) || 0 };
    },

    async remove(id: string): Promise<{ error?: any }> {
        return supabase.from('contests').delete().eq('id', id);
    },

    /**
     * Admin only (RLS). Full PII rows for management.
     *
     * v13.80 — مسقوفة بألف مشاركة (الأحدث أولاً). مسابقة تنتشر بمئة ألف
     * مشاركة كانت ستُنزَّل كاملة إلى متصفّح الأدمن فتُجمّده. السحب **لا يتأثر**
     * إطلاقاً: الفائزون يُختارون داخل القاعدة عبر `draw_contest_winners` على
     * كل المشاركات لا على هذه القائمة — فهذه للعرض والإدارة فقط.
     */
    /** سقف العرض — مُعلَنٌ للشاشة كي تقول للقارئ كم صفّاً يرى من كم. */
    ENTRIES_CAP: 1000 as const,

    async entries(contestId: string): Promise<{ rows: ContestEntry[]; total: number; capped: boolean } | null> {
        // 🪤 v14.89 — كان السقف **صامتاً**: تُعاد ألف مشاركةٍ وتُرسم كلّها،
        //    ويقرأ ناصر قائمةً ناقصةً ظانّاً أنها كاملة. الآن يُقرأ العدد
        //    الحقيقي معها (`count: 'exact'`) فتقول الشاشة الحقيقة.
        const { data, count, error } = await supabase.from('contest_entries')
            .select('*', { count: 'exact' })
            .eq('contest_id', contestId)
            .order('created_at', { ascending: false })
            .limit(1000);
        if (error) { console.error('[contestRepository.entries]', error); return null; }
        const rows = (data || []) as ContestEntry[];
        const total = typeof count === 'number' ? count : rows.length;
        return { rows, total, capped: total > rows.length };
    },

    /** Public submit + server-side auto-grade. */
    async submit(
        contestId: string, name: string, phone: string,
        answers: Record<string, string>, social: Record<string, string>,
    ): Promise<{ success: boolean; qualified?: boolean; score?: number; max?: number; refusal?: unknown }> {
        const { data, error } = await supabase.rpc('submit_contest_entry', {
            p_contest_id: contestId, p_name: name, p_phone: phone, p_answers: answers, p_social: social,
        });
        if (error) return { success: false, refusal: error };   // الشاشةُ تقوله بلغة القارئ
        const d = data as any;
        return { success: true, qualified: !!d?.qualified, score: d?.score, max: d?.max_score };
    },

    /**
     * Draw `count` NEW winners. Winners accumulate across draws and a previous
     * winner is never picked again — the returned list is only THIS draw's new
     * winners. (v11.49)
     */
    async draw(contestId: string, count: number): Promise<{ success: boolean; winners?: { name: string; phone: string }[]; notified?: number; error?: string }> {
        const { data, error } = await supabase.rpc('draw_contest_winners', { p_contest_id: contestId, p_count: count });
        if (error) return { success: false, error: error.message };
        // v14.65 — الدالة صارت تُرجع `{ winners, notified }` بعد أن صارت تُبلّغ
        // الفائزين. 🪤 ونقبل الشكل القديم (مصفوفة مجرّدة) أيضاً: تغييرُ شكل
        // ردٍّ بلا تحمّلٍ للشكل السابق يكسر الواجهة في الفجوة بين نشر القاعدة
        // ونشر الموقع — وفي قاعدة المعاينة حتى تُزامَن.
        const raw: any = data;
        const winners = Array.isArray(raw) ? raw : (raw?.winners || []);
        const notified = Array.isArray(raw) ? 0 : Number(raw?.notified ?? 0);
        return { success: true, winners, notified };
    },

    /**
     * v14.65 — توثيق تسليم الجائزة. كانت المسابقة بجوائز بلا أي حقلٍ يقول
     * «سُلِّمت» — ثغرةُ توثيق. يُثبَت بالعدد الراجع لا بغياب الخطأ.
     */
    /**
     * v16.55 (أمرُ ناصر) — إشعارُ فائزٍ **واحد**، بيد الأدمن لا تلقائياً مع
     * السحب. يُرجع رمزاً لا جملة، والنصُّ في `winnerNotifyError` أدناه.
     *
     * 🪤 وفرديٌّ بالقصد: لا زرَّ «أشعِر الجميع». الغرضُ أن يتحقّق ناصر من شرط
     *    كلّ فائزٍ على حدة (أن يضع حسابه في التواصل · أن يكون متابِعاً) قبل
     *    أن يهنّئه — وزرُّ «الكلّ» يُعيد المسارَ التلقائيَّ بخطوةٍ إضافية.
     */
    async notifyWinner(entryId: string):
        Promise<{ ok: boolean; already?: boolean; error?: string }> {
        const { data, error } = await supabase.rpc('admin_notify_contest_winner', { p_entry_id: entryId });
        if (error) {
            console.warn('notifyWinner:', error.message);
            // 42501 يصل كخطأ PostgREST لا كـ`ok:false` — يُترجَم هنا.
            return { ok: false, error: /42501|forbidden/i.test(error.message) ? 'FORBIDDEN' : 'RPC' };
        }
        const d = data as any;
        // 🪤 `ok:false` يصل بـ`error=null` — فمن يفحص الخطأ وحده يقول «أُرسل» عن لا شيء.
        if (d?.ok !== true) return { ok: false, error: String(d?.error || 'RPC') };
        return { ok: true, already: d.already === true };
    },

    async setPrizeDelivered(entryId: string, delivered: boolean, note?: string): Promise<boolean> {
        const { data, error } = await supabase.rpc('admin_set_prize_delivered', {
            p_entry_id: entryId, p_delivered: delivered, p_note: note ?? null,
        });
        if (error) { console.warn('setPrizeDelivered:', error.message); return false; }
        return !!(data as any)?.ok;
    },

    /** Clear all winners so the owner can redo the draw from scratch. (v11.49) */
    async resetWinners(contestId: string): Promise<{ success: boolean; error?: string }> {
        const { data, error } = await supabase.rpc('admin_reset_contest_winners', { p_contest_id: contestId });
        if (error) return { success: false, error: error.message };
        return { success: !!(data as any)?.success };
    },

    async publicResults(contestId: string): Promise<MaskedWinner[]> {
        const { data } = await supabase.rpc('contest_public_results', { p_contest_id: contestId });
        return (data as any) || [];
    },

    async counts(contestId: string): Promise<{ total: number; qualified: number } | null> {
        const { data, error } = await supabase.rpc('contest_counts', { p_contest_id: contestId });
        if (error) { console.error('[contestRepository.counts]', error); return null; }
        const d = data as any;
        return { total: d?.total || 0, qualified: d?.qualified || 0 };
    },

    /** The signed-in user's OWN entry status (powers the one-entry-per-user UX). */
    async myEntry(contestId: string): Promise<{ entered: boolean; qualified?: boolean; score?: number; max?: number }> {
        const { data } = await supabase.rpc('my_contest_entry', { p_contest_id: contestId });
        const d = data as any;
        return { entered: !!d?.entered, qualified: d?.qualified, score: d?.score, max: d?.max_score };
    },

    /**
     * v12.30 — «سحب مخصص»: server-side random draw from real activity
     * (buyers who booked / stores that received bookings / everyone who
     * registered) inside an arbitrary date window. Winners + pool size are
     * persisted in admin_draws for the history list.
     */
    async customDraw(params: {
        source: DrawSource; role: DrawRole;
        from: string | null; to: string | null;
        count: number; title: string;
    }): Promise<{ success: boolean; pool?: number; winners?: DrawWinner[]; error?: string }> {
        const { data, error } = await supabase.rpc('admin_custom_draw', {
            p_source: params.source,
            p_role: params.role,
            p_from: params.from,
            p_to: params.to,
            p_count: params.count,
            p_title: params.title,
        });
        if (error) return { success: false, error: error.message };
        const d = data as any;
        if (!d?.success) return { success: false, error: d?.error === 'empty_pool' ? 'لا يوجد أي مشارك مطابق في هذه الفترة.' : (d?.error || 'تعذّر السحب') };
        return { success: true, pool: d.pool, winners: d.winners || [] };
    },

    /**
     * v12.32 — pool size + a random name sample (≤40) so the custom draw can
     * spin the SAME slot-machine reel as the regular contest draw («قف» stops
     * on the server-chosen winner).
     */
    async drawPreview(params: {
        source: DrawSource; role: DrawRole;
        from: string | null; to: string | null;
    }): Promise<{ pool: number; sample: { id: string; name: string; phone: string }[] } | null> {
        const { data, error } = await supabase.rpc('admin_custom_draw_preview', {
            p_source: params.source,
            p_role: params.role,
            p_from: params.from,
            p_to: params.to,
        });
        if (error) return null;   // تعذّر السؤال: ليس «لا أحدَ في هذه الفترة»
        const d = data as any;
        return { pool: Number(d?.pool) || 0, sample: Array.isArray(d?.sample) ? d.sample : [] };
    },

    /** History of custom draws (admin-only via RLS on admin_draws). */
    async listDraws(limit = 15): Promise<CustomDraw[]> {
        const { data } = await supabase
            .from('admin_draws')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(limit);
        return (data || []).map((r: any) => ({
            ...r,
            winners: Array.isArray(r.winners) ? r.winners : [],
        })) as CustomDraw[];
    },
};
