import { supabase } from '../services/supabaseClient';

export interface AppNotification {
    id: string;
    userId: string;
    title: { ar: string, en: string };
    body: { ar: string, en: string };
    /** 🪤 `report` موجود في الواجهة ولا تسمح به قيود الجدول اليوم (٦ أنواع فقط)،
     *  فتوجيه «تقرير بلاغات» في صفحة الإشعارات فرعٌ ميت لا يُنفَّذ أبداً.
     *  أُبقي في النوع كي لا يتعطّل الفرع يوم يُوسَّع القيد. */
    type: 'booking' | 'deal' | 'system' | 'rating' | 'follow' | 'marketing' | 'report';
    isRead: boolean;
    createdAt: number;
    metadata?: any;
}

export interface NotifPage {
    /** `false`: تعذّر الجلب — وليس «لا إشعارات» (v17.54). */
    ok: boolean;
    rows: AppNotification[];
    hasMore: boolean;
    unreadTotal: number;
    total: number;
    /** عدد المطابق للبحث في **الجدول كلّه** — يساوي `total` حين لا بحث. (v14.63) */
    matched: number;
    cursor: { at: string; id: string } | null;
}

export const notificationFromRow = (n: any): AppNotification => ({
    id: n.id,
    userId: n.user_id,
    title: { ar: n.title_ar, en: n.title_en },
    body: { ar: n.body_ar, en: n.body_en },
    type: n.type as any,
    isRead: !!n.is_read,
    createdAt: new Date(n.created_at).getTime(),
    metadata: n.meta_data,
});

export const notificationRepository = {
    /**
     * صفحة من الإشعارات بترقيم المفتاح (v14.26).
     *
     * 🪤 ما كان قبله: جلبُ ١٠٠ ثمّ التوقّف، والشاشة تعرضها كلها بلا
     * زرّ «المزيد». قِيس على الإنتاج في ١٤ سبتمبر: حسابٌ لديه ٧٤٧ إشعاراً، أي
     * **٦٤٧ إشعاراً غير مرئية**، وعدّادُ الشريط السفلي يعدّ غير المقروء داخل
     * المئة وحدها فيكذب على صاحبه.
     *
     * المؤشّر مركّب `(created_at, id)` لا `created_at` وحده: إشعارات الحجز
     * الواحد تُكتب في نفس اللحظة من نفس المشغّل، فبلا فاصلٍ ثانٍ ثابت يتكرّر
     * صفٌّ ويُبتلع آخر عند حدّ الصفحة.
     */
    browsePage: async (
        cursor?: { at: string; id: string } | null,
        limit = 40,
        q?: string,
    ): Promise<NotifPage> => {
        const empty: NotifPage = { ok: false, rows: [], hasMore: false, unreadTotal: 0, total: 0, matched: 0, cursor: null };
        try {
            const { data, error } = await supabase.rpc('browse_notifications', {
                p_cursor_at: cursor?.at ?? null,
                p_cursor_id: cursor?.id ?? null,
                p_limit: limit,
                // v14.63 — البحث من الخادم: من له ٧٥٠ إشعاراً لا يبحث في آخر ٤٠.
                p_q: q && q.trim() ? q.trim() : null,
            });
            if (error) { console.warn('browse_notifications:', error.message); return empty; }
            const d: any = data || {};
            if (!d.ok) return empty;
            const raw: any[] = Array.isArray(d.rows) ? d.rows : [];
            const last = raw[raw.length - 1];
            return {
                ok: true,
                rows: raw.map(notificationFromRow),
                hasMore: !!d.has_more,
                unreadTotal: Number(d.unread_total) || 0,
                total: Number(d.total) || 0,
                matched: d.matched != null ? Number(d.matched) : (Number(d.total) || 0),
                cursor: last ? { at: last.created_at, id: last.id } : null,
            };
        } catch { return empty; }
    },


    /**
     * حذفُ إشعارٍ واحد. `true`: لم يعد في القاعدة — حُذف الآن، أو كان محذوفاً من جهازٍ آخر.
     * 🪤 حذفٌ ترفضه RLS يعود بـ`error = null` وصفرِ صفوف، ومثلُه حذفُ ما لا وجود له: القراءةُ بعده تفرّق بينهما.
     */
    remove: async (id: string): Promise<boolean> => {
        const { data, error } = await supabase
            .from('notifications').delete().eq('id', id).select('id');
        if (error) { console.warn('notif delete:', error.message); return false; }
        if (data?.length) return true;
        const left = await supabase.from('notifications').select('id').eq('id', id).maybeSingle();
        return !left.error && !left.data;
    },

    /**
     * حذفٌ جملةً: ما قُرئ وحده، أو كلُّ ما كُتب حتى `upTo` (وقتُ أحدثِ إشعارٍ كما قاله الخادم). يعيد العددَ، و`null`: تعذّر.
     * 🪤 العددُ في رأس الجواب: كان الحذفُ يعيد معرّفَ كلّ صفّ، وصندوقٌ كبيرٌ جوابُه أكبرُ من صفحته.
     */
    removeMany: async (userId: string, what: { readOnly: true } | { upTo: string }): Promise<number | null> => {
        const mine = supabase.from('notifications').delete({ count: 'exact' }).eq('user_id', userId);
        const { count, error } = await ('upTo' in what ? mine.lte('created_at', what.upTo) : mine.eq('is_read', true));
        if (error) { console.warn('notif bulk delete:', error.message); return null; }
        return count ?? 0;
    },

    /** إشعارٌ واحد بمعرّفه — لصاحبه وحده (سياسةُ الجدول). `null`: لا وجودَ له أو تعذّرت القراءة. */
    byId: async (id: string): Promise<AppNotification | null> => {
        try {
            const { data } = await supabase.from('notifications').select('*').eq('id', id).maybeSingle();
            return data ? notificationFromRow(data) : null;
        } catch { return null; }
    },

    save: async (notif: AppNotification): Promise<void> => {
        try {
            const dbData = {
                id: notif.id,
                user_id: notif.userId,
                title_ar: notif.title.ar,
                title_en: notif.title.en,
                body_ar: notif.body.ar,
                body_en: notif.body.en,
                type: notif.type,
                is_read: notif.isRead,
                meta_data: notif.metadata || {},
                created_at: new Date(notif.createdAt).toISOString()
            };

            const { error } = await supabase.from('notifications').upsert(dbData);
            if (error) throw error;
        } catch (error) {
            console.warn('❌ Failed to save notification:', error);
        }
    },

    markAsRead: async (id: string): Promise<void> => {
        try {
            const { error } = await supabase
                .from('notifications')
                .update({ is_read: true })
                .eq('id', id);

            if (error) throw error;
        } catch (error) {
            console.warn('❌ Failed to mark notification as read:', error);
        }
    },

    // Mark every unread notification for a user as read in one round-trip — powers
    // the "قراءة الكل / Mark all read" button. RLS (notifs_update_own) restricts the
    // UPDATE to the caller's own rows, so user_id must be the signed-in user.
    markAllAsRead: async (userId: string): Promise<void> => {
        try {
            const { error } = await supabase
                .from('notifications')
                .update({ is_read: true })
                .eq('user_id', userId)
                .eq('is_read', false);

            if (error) throw error;
        } catch (error) {
            console.warn('❌ Failed to mark all notifications as read:', error);
        }
    }
};
