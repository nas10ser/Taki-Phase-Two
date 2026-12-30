import { UserProfile, authService } from '../services/authService';
import { matchesPublicly } from '../utils/storePrivacy';
import { memoAsync, invalidateAsyncMemo } from '../utils/memoAsync';
import { supabase } from '../services/supabaseClient';

/**
 * v13.21 — الأعمدة التي تحتاجها واجهة «ملفات المتاجر» فعلاً.
 * كان الجلب `select('*')` فينزّل كل حقول كل تاجر لكل عميل عند كل تغيير.
 */
/**
 * v13.71 — أعمدة الدليل العام للمتاجر (`public.sellers_public`). أسماؤها هي
 * أسماء أعمدة `users` نفسها، فيبقى `mapUserRowToProfile` مُحوِّلاً واحداً
 * للمصدرين. ما ليس هنا (البريد، الجوال، معرّفات البوتات، ملاحظات الإدارة…)
 * لا يخرج للمتصفح إطلاقاً — انظر supabase/migration_v13_71_*.sql.
 */
/**
 * سقف الصفحة الأولى من دليل المتاجر (v13.80). ما فوقه يُجلب بالمعرّف عند
 * ظهور عرضه أو فتح صفحته — انظر `getSellersByIds` و`ensureStoreProfiles`.
 */
export const SELLER_DIRECTORY_CAP = 1000;

export const PUBLIC_SELLER_COLUMNS =
    'id,name,shop,avatar_url,bio,contact_phone,user_type,lat,lng,google_maps_link,working_hours,preferred_lang';

/**
 * هل يوجد العرض العام على الخادم؟ (null = لم نجرّب بعد). نتذكّر النتيجة فلا
 * نُطلق طلباً فاشلاً في كل تحديث قبل تطبيق ترحيل v13.71 على الخادم.
 */
let publicDirectoryAvailable: boolean | null = null;


/**
 * مُحوِّل واحد لصف `users` ← ملف المتجر. مشترك بين الجلب الكامل والتحديث
 * اللحظي التفاضلي في AppContext، فلا ينحرف الشكلان أبداً.
 */
export const mapUserRowToProfile = (d: any): UserProfile => ({
    id: d.id,
    name: d.name,
    phone: d.phone,
    email: d.email,
    userType: d.user_type,
    shop: d.shop,
    contactPhone: d.contact_phone,
    avatar_url: d.avatar_url,
    bio: d.bio,
    savings: d.savings,
    bookingsCount: d.bookings_count,
    smartAlerts: Array.isArray(d.smart_alerts) ? d.smart_alerts : [],
    preferredLang: d.preferred_lang || 'ar',
    followedMerchants: Array.isArray(d.followed_merchants) ? d.followed_merchants : [],
    blockedMerchants: Array.isArray(d.blocked_merchants) ? d.blocked_merchants : [],
    lat: d.lat,
    lng: d.lng,
    googleMapsLink: d.google_maps_link,
    workingHours: d.working_hours,
} as UserProfile);

/**
 * 🔴 v17.32 — ملفُّ متجرٍ في ذاكرة التطبيق (`storeProfiles`) يحمل ما يحمله الدليلُ العامّ وحده
 *    (`PUBLIC_SELLER_COLUMNS`)، من أيّ مصدرٍ جاء. كان التحديثُ اللحظيّ يدمج صفَّ `users` كاملاً —
 *    وصاحبُ المتجر يتلقّى صفَّه هو، والمديرُ كلَّ الصفوف — فدخل جوّالُ الدخول الخاصّ (`phone`) والبريدُ
 *    إلى ملفّ المتجر، وصارت صفحةُ المتجر وصفحةُ العرض وحجوزاتي ترتدّ إليه حين يخلو رقمُ التواصل: صاحبُ
 *    المتجر يرى رقمَ دخوله زرَّ اتّصالٍ لا يراه زبونٌ واحد.
 */
const PUBLIC_SELLER_KEYS = PUBLIC_SELLER_COLUMNS.split(',');
export const mapPublicSellerRow = (d: any): UserProfile => {
    const pub: Record<string, unknown> = {};
    for (const k of PUBLIC_SELLER_KEYS) if (d && Object.prototype.hasOwnProperty.call(d, k)) pub[k] = d[k];
    return mapUserRowToProfile(pub);
};

/**
 * طابورٌ لكل عرضٍ على حدة (v14.64).
 * 🪤 نقرتان سريعتان على زرّ الحفظ (إضافة ثم إزالة خلال جزء من الثانية) كانتا
 * تنطلقان معاً، فأيّهما يصل الخادم أخيراً يفوز — وقد تكون الأولى. النتيجة
 * حالةٌ في القاعدة تخالف ما يراه المشتري على الشاشة. الآن تُسلسَل عمليات
 * **نفس العرض** فلا تتسابقان، وتبقى عمليات العروض الأخرى متوازية.
 */
const favQueue = new Map<string, Promise<boolean>>();
const queueFavorite = (dealId: string, task: () => Promise<boolean>): Promise<boolean> => {
    const prev = favQueue.get(dealId) || Promise.resolve(true);
    const next = prev.catch(() => false).then(task);
    favQueue.set(dealId, next);
    // تنظيفٌ حين يهدأ هذا العرض، فلا تنمو الخريطة بلا حدّ.
    next.finally(() => { if (favQueue.get(dealId) === next) favQueue.delete(dealId); });
    return next;
};

/**
 * مفتاحُ ذاكرة «عدد المتابعين» — **مصدرٌ واحد** (v17.24): به يقرأ
 * `getFollowerCount`، وبه يحجز `useStorePage` جوابَ الحمولة، وبه يُبطَل بعد
 * الحفظ. 🪤 ثلاثُ نسخٍ نصّيّةٍ لمفتاحٍ واحد تنحرف بصمت: مخالفةٌ في الحجز
 * تُنتج نداءً زائداً، ومخالفةٌ في الإبطال تُبقي الرقمَ القديم — بلا خطأٍ ظاهر.
 */
export const followerCountKey = (storeId: string): string => `store_follower_count:${storeId}`;

export const userRepository = {
    getCurrentUser: async (): Promise<UserProfile | null> => {
        const memory = authService.getUser();
        if (memory) return memory;

        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user) {
                const profile = await userRepository.findById(session.user.id);
                if (profile) {
                    authService.setUser(profile);
                    return profile;
                }
                // Optimistic fallback: a valid session whose `users` row is
                // missing or blocked by RLS used to leave us treating the
                // visitor as a guest forever. Build the profile from the JWT
                // metadata so the UI unlocks immediately. The realtime
                // listener replaces this with the canonical row when it lands.
                const meta = (session.user.user_metadata || {}) as Record<string, any>;
                const fallback: UserProfile = {
                    id: session.user.id,
                    name: meta.name || 'مستخدم',
                    phone: meta.phone || session.user.phone || '',
                    email: meta.email || session.user.email || '',
                    userType: (meta.user_type as UserProfile['userType']) || 'buyer',
                    shop: meta.shop || '',
                    contactPhone: meta.contact_phone || meta.phone || session.user.phone || '',
                    address: meta.address || '',
                    savings: 0,
                    bookingsCount: 0,
                    smartAlerts: [],
                    preferredLang: 'ar',
                    followedMerchants: [],
                    blockedMerchants: [],
                    synthetic: true,   // v17.32 — ليس صفَّ الحساب: لا يُكتب منه ولا يُرطَّب به
                };
                authService.setUser(fallback);
                return fallback;
            }
        } catch (e) {
            console.error('Failed to fetch session from remote', e);
        }
        return null;
    },

    // 🔴 v17.32 — أُزيل `saveProfile` (كان `upsert` للملفّ كلّه فيسقط على حارس الإدراج
    //    لكلّ من ليس أدمناً أعلى). الكاتبُ الآن `patchProfile` في `profileWrite.ts`.

    /**
     * المفضّلةُ من جدولها. `null`: تعذّر السؤال، فما على الشاشة ونسخةُ الجهاز كما هما — وكانت تعود `[]`
     * فيُقال «لم تحفظ أي عرض بعد» لمن انقطع عنه الإنترنت، وتُمحى نسختُه المحفوظة (v17.54).
     */
    getFavorites: async (uid: string): Promise<string[] | null> => {
        try {
            // getSession() reads the in-memory/localStorage session — no
            // network. getUser() round-trips to the GoTrue /user endpoint
            // every call; this runs on every cold load and every focus
            // re-sync, so that round-trip was pure latency.
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user?.id !== uid) return null;
            const { data, error } = await supabase.from('favorites').select('deal_id').eq('user_id', uid);
            // 🪤 v14.63 — والمصفوفةُ الفارغة جوابٌ صحيح: من أزال آخرَ مفضّلةٍ له لا تعود إليه من نسخةٍ أقدم.
            if (!error) return (data || []).map(r => r.deal_id);
            console.warn('Failed to fetch remote favorites:', error.message);
        } catch (e) {
            console.warn('Failed to fetch remote favorites', e);
        }
        return null;
    },

    /**
     * v14.63 — مفضلة حقيقية: **صفٌّ واحد لكل نقرة**.
     * ═══════════════════════════════════════════════════════════════════
     * كانت `setFavorites` تقرأ كل الصفوف ثم تفارق ثم تكتب ثم تنادي
     * `auth.updateUser` — أربع جولات شبكة لكل نقرة، و«آخر كاتبٍ يفوز» فنقرتان
     * سريعتان تضيّع إحداهما، ونداءُ `updateUser` يُطلق حدث `USER_UPDATED`
     * فيُعاد ترطيب الحساب كلّه. والأهمّ: كانت **صامتة** — لا تتحقّق من شيء،
     * وقاعدة المشروع أن كل كتابة تُثبَت بـ`.select()` وعدد صفوف، لأن ما ترفضه
     * RLS يعود بـ`error = null` وصفر صفوف.
     */
    addFavorite: (uid: string, dealId: string): Promise<boolean> => queueFavorite(dealId, async () => {
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user?.id !== uid) return false;      // حسابٌ خرج والضغطةُ في الطابور
            // 🪤 لا `upsert` هنا: PostgREST يترجمها إلى `ON CONFLICT DO UPDATE`،
            // و`public.favorites` **بلا سياسة UPDATE** — فإعادة حفظ صفٍّ قائم
            // كانت سترفضها RLS. الإدراج المباشر يكفي، و«مكرّر» (23505) معناه
            // أن المطلوب حاصلٌ أصلاً فهو نجاح لا فشل.
            const { data, error } = await supabase
                .from('favorites')
                .insert({ user_id: uid, deal_id: dealId })
                .select('deal_id');
            if (error) {
                if (error.code === '23505') return true;
                console.warn('addFavorite:', error.message);
                return false;
            }
            return (data?.length ?? 0) > 0;
        } catch (e) { console.warn('addFavorite failed', e); return false; }
    }),

    removeFavorite: (uid: string, dealId: string): Promise<boolean> => queueFavorite(dealId, async () => {
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user?.id !== uid) return false;
            const { data, error } = await supabase
                .from('favorites').delete()
                .eq('user_id', uid).eq('deal_id', dealId)
                .select('deal_id');
            if (error) { console.warn('removeFavorite:', error.message); return false; }
            if (data?.length) return true;
            // لم يُحذف صفّ: أُزيل من قبلُ (من جهازٍ آخر) وهو المطلوب، أو رفضته القاعدةُ فبقي (v17.54)
            const { data: left, error: unread } = await supabase.from('favorites').select('deal_id').eq('user_id', uid).eq('deal_id', dealId);
            return !unread && !left?.length;
        } catch (e) { console.warn('removeFavorite failed', e); return false; }
    }),

    /**
     * ما حفظه زائراً يُكتب في حسابه. يعود بما لا يُرسل ثانيةً: وصل، أو رفضه الخادمُ نهائيّاً (عرضٌ حُذف). و`owed` ما بقي عليه
     * **الآن**: ما أزاله صاحبُه والإرسالُ في الطريق لا يُكتب بعدها (v17.54).
     */
    mergeFavorites: async (uid: string, owed: () => string[]): Promise<{ kept: string[]; refused: string[] }> => {
        const write = async (ids: string[]): Promise<'kept' | 'refused' | 'later'> => {
            const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 20_000);
            try {
                const { data: { session } } = await supabase.auth.getSession();
                if (session?.user?.id !== uid) return 'later';
                // `ignoreDuplicates` ⇒ `ON CONFLICT DO NOTHING`: لا حاجة لسياسة UPDATE.
                const { error } = await supabase.from('favorites')
                    .upsert(ids.map(deal_id => ({ user_id: uid, deal_id })), { onConflict: 'user_id,deal_id', ignoreDuplicates: true })
                    .abortSignal(ac.signal);
                return !error ? 'kept' : /^(22|23|42|P0)/.test(error.code || '') ? 'refused' : 'later';
            } catch (e) { console.warn('mergeFavorites failed', e); return 'later'; } finally { clearTimeout(timer); }
        };
        const ids = owed(), together = ids.length ? await write(ids) : 'later';
        if (together !== 'refused') return { kept: together === 'kept' ? ids : [], refused: [] };
        // صفٌّ يشير إلى عرضٍ حُذف يُسقط الدفعة كلها بمفتاحٍ أجنبي، فنُدرج واحداً واحداً: ما يفشل لا يُسقط الباقي.
        const done: Record<'kept' | 'refused' | 'later', string[]> = { kept: [], refused: [], later: [] };
        for (const id of ids) if (owed().includes(id)) done[await write([id])].push(id);
        return done;
    },

    /**
     * Count how many users follow a given store. Uses the array-contains
     * operator on users.followed_merchants. `null`: تعذّر السؤال — وكان صفراً، فيُقرأ «بلا متابعين».
     */
    getFollowerCount: async (storeId: string): Promise<number | null> => {
        // v11.43: via SECURITY DEFINER RPC — the users RLS policy no longer lets
        // anon/buyers be counted directly (PII lockdown), so a table read would
        // under-count. The RPC counts buyers who follow this store safely.
        try {
            const { data, error } = await memoAsync<{ data: any; error: any }>(
                followerCountKey(storeId), 60_000,
                async () => await supabase.rpc('store_follower_count', { p_store_id: storeId }));
            if (error) throw error;
            return Number(data) || 0;
        } catch (e) {
            console.warn('Follower count fetch failed:', e);
            return null;
        }
    },

    /**
     * 🔴 v17.24 — عددُ المتابعين **بعد** أن تلتزم كتابةُ المتابعة، لا قبلها.
     * كانت صفحةُ المتجر تسأل عند انقلاب `isFollowed` — والانقلابُ تفاؤليٌّ يقع
     * **قبل** أن يصل الحفظُ إلى القاعدة، والجوابُ مخزَّنٌ دقيقةً أصلاً ولا شيء
     * يُبطله ⇒ بقيت الشارةُ على الرقم القديم حتى تُفتح الصفحةُ بعد دقيقة.
     * فالترتيبُ هنا هو العقد: ① حسمُ الكتابة ② إبطالُ المخزَّن ③ السؤال.
     * 🪤 حسمُها **نجاحاً أو فشلاً**: الخادمُ هو الحقيقة في الحالين، والحجبُ
     *    يُسقط المتابعةَ بمشغّلٍ على القاعدة ولو فشل حفظُ الواجهة بعده.
     *    وهذه الدالّةُ لا تُبلّغ عن الفشل: على من أطلق الكتابةَ أن ينتظرها
     *    بنفسه، فيصلَ فشلُها المراقبةَ كما كان.
     */
    followerCountAfter: async (storeId: string, write: PromiseLike<unknown>): Promise<number | null> => {
        await Promise.resolve(write).then(() => undefined, () => undefined);
        invalidateAsyncMemo(followerCountKey(storeId));
        return userRepository.getFollowerCount(storeId);
    },

    findById: async (id: string): Promise<UserProfile | null> => {
        // Try remote first
        try {
            const { data, error } = await supabase
                .from('users')
                .select('*')
                .eq('id', id)
                .maybeSingle();

            if (data && !error) {
                return {
                    id: data.id,
                    name: data.name,
                    phone: data.phone,
                    email: data.email,
                    userType: data.user_type,
                    shop: data.shop,
                    contactPhone: data.contact_phone,
                    savings: data.savings,
                    bookingsCount: data.bookings_count,
                    smartAlerts: Array.isArray(data.smart_alerts) ? data.smart_alerts : [],
                    preferredLang: data.preferred_lang || 'ar',
                    followedMerchants: Array.isArray(data.followed_merchants) ? data.followed_merchants : [],
                    blockedMerchants: Array.isArray(data.blocked_merchants) ? data.blocked_merchants : [],
                    lat: data.lat,
                    lng: data.lng,
                    // v14.06 — عنوان التوصيل الدائم. `select('*')` يُرجعه أصلاً،
                    // وكان يسقط في التحويل فيصل التطبيق «بلا عنوان» فيُخفي التوصيل.
                    deliveryAddress: (data.delivery_address && typeof data.delivery_address === 'object')
                        ? data.delivery_address : null,
                    googleMapsLink: data.google_maps_link,
                    workingHours: data.working_hours,
                    isSuperAdmin: data.is_super_admin === true,
                    adminPermissions: Array.isArray(data.admin_permissions) ? data.admin_permissions : []
                };
            }
        } catch (e) {
            console.error('Remote user lookup failed', e);
        }

        // Fallback to local
        const current = authService.getUser();
        return current?.id === id ? current : null;
    },

    searchStores: async (query: string): Promise<UserProfile[]> => {
        if (!query || !query.trim()) return [];
        try {
            // SECURITY: Sanitize query to prevent PostgREST filter injection.
            // Escape %, _, and \ which are special in ILIKE patterns.
            const sanitized = query.trim()
                .substring(0, 100) // Limit length
                .replace(/\\/g, '\\\\')
                .replace(/%/g, '\\%')
                .replace(/_/g, '\\_')
                .replace(/['"(),.:]/g, ''); // Strip filter-breaking chars

            if (!sanitized) return [];

            // v13.71 — نفس مبدأ getAllSellers: الدليل العام أولاً (حقول عامة
            // فقط)، وارتداد للجدول قبل تطبيق الترحيل. و`neq('buyer')` بدل
            // `eq('seller')` حتى يظهر متجر ناصر المملوك لحساب أدمن في البحث.
            if (publicDirectoryAvailable !== false) {
                const viaView = await supabase
                    .from('sellers_public')
                    .select(PUBLIC_SELLER_COLUMNS)
                    .or(`shop.ilike.%${sanitized}%,name.ilike.%${sanitized}%`)
                    .limit(10);
                publicDirectoryAvailable = !viaView.error;
                // 🔴 v16.36 — الاستعلامُ يطابق `name` أيضاً (لا سبيل للتعبير عن
                //    «إلّا إن كان المتجرُ بلا اسم» في PostgREST)، فتُصفّى النتيجةُ
                //    هنا: لا يظهر متجرٌ طابق اسمُ **صاحبه** وله اسمُ متجرٍ ظاهر.
                if (!viaView.error) {
                    return (viaView.data as any[] || [])
                        .filter((row) => matchesPublicly(row, query))
                        .map(mapUserRowToProfile);
                }
            }

            const { data, error } = await supabase
                .from('users')
                .select(PUBLIC_SELLER_COLUMNS)
                .neq('user_type', 'buyer')
                .or(`shop.ilike.%${sanitized}%,name.ilike.%${sanitized}%`)
                .limit(10);
            
            if (data && !error) {
                // v13.71 — كان هنا نسخة ثانية يدوية من محوّل الصفوف تنحرف عن
                // `mapUserRowToProfile` (كانت تُسقط `working_hours` مثلاً).
                return (data as any[]).map(mapUserRowToProfile);
            }
        } catch (e) {
            console.error('Failed to search stores', e);
        }
        return [];
    },

    /**
     * v13.80 — دليل المتاجر صار **مسقوفاً**، والباقي يُجلب عند الحاجة.
     *
     * كان يُنزّل صفوف **كل تاجر في المنصّة** عند كل فتح للتطبيق وعند كل تحديث
     * كامل. بعشرات التجار هذا لا يُلاحَظ؛ بمئة ألف تاجر يصير كل فتح تنزيلاً
     * بعشرات الميغابايتات على كل جهاز — وهو أعنف سقف في المشروع قبل الملايين.
     *
     * الآن: صفحة أولى مسقوفة تكفي التصفّح العام، وأي متجر خارجها يُجلب
     * بمعرّفه لحظة ظهور عرضه أو فتح صفحته (`getSellersByIds`). النتيجة على
     * الشاشة واحدة، والحِمل صار بحجم ما يراه المستخدم لا بحجم المنصّة.
     */
    getAllSellers: async (limit: number = SELLER_DIRECTORY_CAP): Promise<UserProfile[]> => {
        try {
            // v13.71 — الدليل العام للمتاجر يُقرأ من `sellers_public` (حقول
            // عامة فقط)، وإن لم يوجد العرض بعد — أي قبل تطبيق ترحيل v13.71 على
            // الخادم — نرتدّ إلى الجدول كما كان. فالنشر آمن في الحالتين.
            if (publicDirectoryAvailable !== false) {
                const viaView = await supabase.from('sellers_public').select(PUBLIC_SELLER_COLUMNS).limit(limit);
                publicDirectoryAvailable = !viaView.error;
                if (!viaView.error) return (viaView.data as any[] || []).map(mapUserRowToProfile);
            }

            // v13.71 — `neq('user_type','buyer')` لا `eq('seller')`: متجر ناصر
            // مملوك لحساب **أدمن**، وكل مرشِّح `user_type='seller'` في هذا
            // المستودع أخفاه تاريخياً (نفس درس قناة realtime في realtimeService).
            // النتيجة كانت: بطاقات متجره بلا شعار ولا ساعات عمل ولا رقم تواصل.
            const { data, error } = await supabase
                .from('users')
                .select(PUBLIC_SELLER_COLUMNS)
                .neq('user_type', 'buyer')
                .limit(limit);

            if (data && !error) return (data as any[]).map(mapUserRowToProfile);
        } catch (e) {
            console.error('Failed to fetch all sellers', e);
        }
        return [];
    },

    /**
     * v13.80 — ملفات متاجر بعينها (ما نقص عن الصفحة المسقوفة أعلاه).
     * تُجزَّأ الطلبات فلا يطول رابط الاستعلام مهما كثرت المعرّفات.
     */
    getSellersByIds: async (ids: string[]): Promise<UserProfile[]> => {
        const unique = Array.from(new Set((ids || []).filter(Boolean)));
        if (unique.length === 0) return [];
        const out: UserProfile[] = [];
        const CHUNK = 100;
        for (let i = 0; i < unique.length; i += CHUNK) {
            const slice = unique.slice(i, i + CHUNK);
            try {
                if (publicDirectoryAvailable !== false) {
                    const viaView = await supabase.from('sellers_public').select(PUBLIC_SELLER_COLUMNS).in('id', slice);
                    publicDirectoryAvailable = !viaView.error;
                    if (!viaView.error) { out.push(...((viaView.data as any[]) || []).map(mapUserRowToProfile)); continue; }
                }
                const { data, error } = await supabase
                    .from('users')
                    .select(PUBLIC_SELLER_COLUMNS)
                    .in('id', slice)
                    .neq('user_type', 'buyer');
                if (!error && data) out.push(...(data as any[]).map(mapUserRowToProfile));
            } catch (e) {
                console.warn('getSellersByIds chunk failed:', e);
            }
        }
        return out;
    }
};
