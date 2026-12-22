/**
 * authListener.ts — **مستمعُ المصادقة متزامن، والتحميلُ الثقيلُ بعد الحدث** (v17.25)
 * ═══════════════════════════════════════════════════════════════════════════
 * بلاغُ ناصر (١٧ ديسمبر): «خروجٌ ثمّ دخولٌ بحسابٍ آخر ثمّ خروجٌ ثمّ دخولٌ
 * بالحساب الأوّل ⇒ يعلّق الموقع»: «جاري تحميل حجوزاتك…» و«جارٍ تحميل
 * إشعاراتك…» بلا نهاية، والشريطُ السفليُّ شريطُ مشترٍ لحسابِ تاجر.
 *
 * 🔴 **الجذرُ قفلٌ ميّت — أُثبت بالتنفيذ على supabase-js الحقيقيّة (2.105.1):**
 *    ① الدخولُ بالجوّال ينتهي بـ`setSession()`، وهي تأخذ قفلَ المصادقة ثمّ
 *       تبثّ `SIGNED_IN` **وهي ممسكةٌ به**، و**تنتظر** كلَّ مستمعٍ حتى ينتهي.
 *    ② والمستمعُ كان `async` ينتظر `findById` ⇒ `getSession()` ⇒ يطلب القفلَ
 *       نفسَه ⇒ يُصفّ **خلف** `setSession`، و`setSession` تنتظره هو.
 *    ⇒ كلٌّ ينتظر الآخرَ إلى الأبد، والقفلُ يبقى محجوزاً فيُصفّ خلفه **كلُّ**
 *      طلبٍ بعده (الحجوزات · الإشعارات · …) حتى يُعاد فتحُ التطبيق. والصفُّ
 *      الحقيقيّ للحساب لا يصل أبداً، فتبقى الهويّةُ المتفائلة («مشترٍ»).
 *    ويقع في **الدخول الثاني** لأن الإقلاعَ البارد لا يمرّ بـ`setSession`،
 *    والدخولُ بالبريد (`signInWithPassword`) لا يمسك القفل. وهو نصُّ وثيقة
 *    المكتبة: «لا تنتظر نداءً آخر للمكتبة داخل المستمع — أرسله بـ
 *    `setTimeout(…, 0)`» — والمستمعُ القديم خالفه.
 *    و`v17.11` (سقفُ القفل) و`v17.20` (حاجزُ الترتيب) عالجا عَرَضاً لا هذا.
 *
 * ⇒ المستمعُ هنا **متزامنٌ لا يُرجع وعداً**: ما يفتح الواجهةَ فوراً (الهويّةُ
 *   المتفائلة · الخروج) يقع في مكانه بلا أيّ نداءٍ للمكتبة، وكلُّ ما ينادي
 *   المكتبةَ يُرسل إلى ما بعد الحدث. و«الجيلُ» يمنع تحميلاً متأخّراً من
 *   الكتابة فوق حسابٍ خرج أو تبدّل (خصوصيّةٌ على جهازٍ مشترك).
 *
 * 🪤 و`SIGNED_OUT` **يُحترم دائماً**: المكتبةُ تمسح التخزينَ قبل أن تبثّه،
 *    فإهمالُه يُبقي حساباً في الشاشة بلا جلسة. وكان `v17.20` يُهمله بحدسٍ
 *    زمنيّ (`staleSignOut`) — وأُثبت بالتنفيذ أنه يُنتج «دخولاً شبحاً»
 *    (تجديدٌ طائر + نقرُ خروج ⇒ الشاشةُ بحسابٍ والتخزينُ بلا جلسة) — فأُزيل.
 */
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import type { UserProfile } from '../services/authService';

export interface AuthListenerSink {
    /**
     * آخرُ معرّفٍ حُمِّل كاملاً — **مشتركٌ** مع مسار الإقلاع البارد (`initData`)
     * الذي يحمّل الحسابَ بنفسه، فلا يُعاد تحميلُه عند كلّ تركيزٍ للنافذة.
     */
    hydrated: { current: string | null };
    /**
     * تبدّلت الهويّة **أثناء التشغيل** (ومنها إلى «لا أحد»). متزامن.
     * 🔴 v17.25 — وهويّةُ الإقلاع (`INITIAL_SESSION`) ليست تبدّلاً: كلُّ طلبٍ قبلها
     *    خرج بها أصلاً — كلُّ نداءٍ عبر العميل ينتظر `getSession()` ⇐
     *    `initializePromise` فيحمل الجلسةَ المستعادةَ نفسَها.
     */
    onIdentityChange: (uid: string | null) => void;
    /** خروج ⇒ تُمسح كلُّ حالةٍ خاصّة. متزامن، **بلا** نداءٍ للمكتبة. */
    onSignedOut: () => void;
    /** جلسةٌ بمستخدم ⇒ الهويّةُ المتفائلة وفتحُ الواجهة. متزامن، بلا نداءٍ للمكتبة. */
    onSessionUser: (user: User) => void;
    /** التحميلُ الثقيل — يعمل **بعد** الحدث، ويسأل `isCurrent()` قبل كلّ كتابة. */
    hydrate: (user: User, isCurrent: () => boolean) => Promise<void> | void;
    /**
     * إقلاعٌ بلا مستخدم (`INITIAL_SESSION` بلا جلسة) — متزامن، بلا نداءٍ للمكتبة (v17.26).
     * لإسقاط نسخة المدير اليتيمة (`dropOrphanImpersonationBackup`): المكتبةُ قد تمسح الجلسةَ
     * عند الإقلاع **قبل** أن نشترك، فلا يصلنا `SIGNED_OUT` — والإقلاعُ هو آخرُ من يعلم.
     */
    onNoSessionAtBoot?: () => void;
    onError?: (e: unknown) => void;
    /** كيف يُؤجَّل التحميل — للاختبار وحده. الافتراضيّ `setTimeout(fn, 0)`. */
    defer?: (fn: () => void) => void;
}

/**
 * يبني المستمعَ الذي يُمرَّر إلى `supabase.auth.onAuthStateChange`.
 * 🔴 **لا يصير `async` ولا يُرجع وعدَ `hydrate`** — المكتبةُ تنتظر ما يُرجعه
 *    المستمع وهي ممسكةٌ بالقفل، فأيُّ وعدٍ يُرجع هنا يُعيد القفلَ الميّت.
 *    (`scripts/test-auth-listener.js` يكسره عمداً ويُثبت أن الدخولَ يتجمّد.)
 */
export function createAuthListener(sink: AuthListenerSink): (event: AuthChangeEvent, session: Session | null) => void {
    // 🪤 يبدأ `null` لا `undefined`: الزائرُ المجهول يصل بـ`null`، فبدءٌ بغيره
    //    يجعل أوّلَ حدثٍ «تبدّلاً» فيُفرَّغ المخزونُ وسطَ طلبٍ طائر (v16.25).
    let lastUid: string | null = null;
    let generation = 0;
    const defer = sink.defer ?? ((fn: () => void) => { setTimeout(fn, 0); });
    const fail = (e: unknown) => { try { sink.onError?.(e); } catch { /* المُبلِّغُ لا يُسقط المستمع */ } };

    return (event, session) => {
        try {
            const user = session?.user ?? null;
            const uid = user?.id ?? null;
            if (uid !== lastUid) {
                lastUid = uid;
                generation++;
                // حسابٌ آخر يُحمَّل من جديد؛ ونفسُ الحساب الذي حمّله الإقلاعُ لا.
                if (sink.hydrated.current !== uid) sink.hydrated.current = null;
                // 🔴 v17.25 — وكان الإقلاعُ بحسابٍ محفوظٍ «تبدّلاً» يُفرّغ الذاكرة: يمحو
                //    جوابَ الإقلاع **الطائر** وقد خرج بالهويّة نفسِها، فيُعاد (قاسته
                //    المراجعة: دفعةُ الإعدادات مرّتين في كلّ فتحٍ بحساب).
                if (event !== 'INITIAL_SESSION') sink.onIdentityChange(uid);
            }
            if (event === 'SIGNED_OUT' || (!user && event !== 'INITIAL_SESSION')) {
                sink.hydrated.current = null;   // الدخولُ التالي — ولو بنفس الحساب — يُحمَّل
                sink.onSignedOut();
                return;
            }
            if (!user) {
                if (event === 'INITIAL_SESSION') sink.onNoSessionAtBoot?.();
                return;
            }
            sink.onSessionUser(user);
            // التحميلُ الثقيل عند دخولٍ صريح وحده، ومرّةً لكلّ معرّف:
            // `INITIAL_SESSION` يملكه الإقلاع · `TOKEN_REFRESHED`/`USER_UPDATED`
            // وتكرارُ `SIGNED_IN` عند عودة النافذة لا تُعيد الجلب.
            if (event !== 'SIGNED_IN' || sink.hydrated.current === user.id) return;
            sink.hydrated.current = user.id;
            const gen = generation;
            const isCurrent = () => gen === generation;
            defer(() => {
                if (!isCurrent()) return;
                Promise.resolve().then(() => sink.hydrate(user, isCurrent)).catch(fail);
            });
        } catch (e) { fail(e); }
    };
}

/** الهويّةُ المتفائلة من بيانات الجلسة — تكفي لفتح الواجهة حتى يصل صفُّ الحساب. */
export function optimisticProfileOf(spUser: User): UserProfile {
    const meta = (spUser.user_metadata || {}) as Record<string, any>;
    return {
        id: spUser.id,
        name: meta.name || 'مستخدم',
        phone: meta.phone || spUser.phone || '',
        email: meta.email || spUser.email || '',
        userType: meta.user_type || 'buyer',
        shop: meta.shop || '',
        contactPhone: meta.contact_phone || meta.phone || spUser.phone || '',
        address: meta.address || '',
        savings: 0,
        bookingsCount: 0,
        smartAlerts: [],
        preferredLang: 'ar',
        followedMerchants: [],
        blockedMerchants: [],
        synthetic: true,   // v17.32 — ليس صفَّ الحساب: لا يُكتب منه ولا يُرطَّب به
    };
}
