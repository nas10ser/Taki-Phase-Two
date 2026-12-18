/**
 * العودةُ من «الدخول كحسابٍ آخر» إلى حساب المدير (v17.00)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر: «عند النقر على الرجوع يعلّق ولا يخرج من حساب المشتري أو
 *    التاجر الذي دخل عليه إلى حساب الأدمن مباشرة». وله سببان مقيسان:
 *
 * ① **قفلٌ يُرفع ولا يُخفض أبداً.** `stoppingImpRef` كان يُضبط `true` ولا يُعاد
 *    إلى `false` في أيّ مسار. فأوّلُ محاولةٍ لا تنتقل تُجمّد الزرَّ **للأبد**،
 *    وكلُّ نقرةٍ بعدها تعود من أوّل سطرٍ بلا أيّ أثر. ⇒ `release()` في كلّ
 *    مسار، ومعها شبكةُ أمانٍ زمنيّة لو مُنع الانتقالُ نفسُه.
 *
 * ② 🔴 **والمهلةُ كانت تُدمّر جلسةً سليمة.** قُرئ من مصدر `@supabase/auth-js`
 *    (`GoTrueClient._setSession`) أن الترتيب:
 *        await this._saveSession(session);
 *        await this._notifyAllSubscribers('SIGNED_IN', session);
 *    أي أن الجلسةَ **تُحفظ قبل** إشعار المستمعين، والإشعارُ ينتظر مستمعَنا نحن
 *    ونداءاتِه الشبكيّة. فانقضاءُ المهلة أثناء الإشعار يعني أن جلسة المدير
 *    **محفوظةٌ فعلاً** — وكان الكودُ يسمّيه فشلاً فيستدعي `signOut()` فيمحوها،
 *    ويُلقي ناصراً خارجَ حسابه كلِّه. وهو بالضبط «لا يخرج إلى حساب الأدمن».
 *    ⇒ المهلةُ تنتقل إلى `/admin` ويُعيد الإقلاعُ قراءةَ المحفوظ. والخروجُ
 *    للخطأ **الصريح** وحده.
 *
 * 🪤 ولا يُنتظر `signOut` ولا التنبيهُ قبل فكّ القفل: الأوّلُ يتسلسل خلف طلبِ
 *    التجديد الذي هجره السباقُ ولم يُلغِه، والثاني ينتظر نقرةَ إنسان.
 *
 * ③ 🔴 v17.25 — **والخروجُ عند الفشل كان يُخرج التاجرَ من كلّ أجهزته.**
 *    `signOut()` بلا وسيطٍ نطاقُه `global` (افتراضُ المكتبة)، والجلسةُ الحاليّة
 *    حينها جلسةُ **الهدف** — فكان يُبطل كلَّ جلسات ذلك التاجر أو المشتري على
 *    جوّاله وحاسبه، وهو لم يفعل شيئاً. ⇒ خروجُ هذا الجهاز وحده (`authService.
 *    logout`: يمحو التخزينَ أوّلاً فلا يبقى الجهازُ داخلاً باسم الهدف ولو بلا
 *    شبكة، ويُبطل بنطاق `local`)، ومعه نسخةُ المدير التي لم تعد تُستعاد.
 * ④ 🔴 **وعند النجاح كانت جلسةُ التنكّر تبقى حيّةً على الخادم** — باسم الهدف،
 *    ورمزُها لا يحمله أحد. ⇒ تُبطَل بعد الاستعادة، **إن ثبت أنها للهدف**: إن
 *    كانت الجلسةُ المخزّنة للمدير نفسِه (نسخةٌ قديمةٌ لم تُمحَ) فإبطالُها يُخرجه.
 * 🪤 ويُنتظر الإبطالُ **بسقف** قبل الانتقال: `location.assign` يُجهض كلَّ طلبٍ
 *    طائر، فإبطالٌ بلا انتظارٍ قد لا يبلغ الخادمَ أبداً.
 */
import { supabase, storedTokens, revokeSessions, type StoredTokens } from '../services/supabaseClient';
import { authService } from '../services/authService';

export interface StopImpersonatingDeps {
    ref: { current: boolean };
    setBusy: (v: boolean) => void;
    clear: () => void;
    alert: (msg: string) => Promise<unknown>;
}

const KEY = 'TAKI_IMPERSONATION_SESSION';
/** سخيّةٌ عمداً: أقصرُ منها يُكثر المهلاتِ الكاذبة، وهي لم تعد تُتلف شيئاً. */
const RESTORE_TIMEOUT_MS = 8000;
/** حتى لو مُنع الانتقالُ نفسُه، يعود الزرُّ حيّاً بدل أن «يعلق». */
const RELEASE_SAFETY_MS = 12000;

export async function runStopImpersonating(d: StopImpersonatingDeps): Promise<void> {
    if (d.ref.current) return;
    d.ref.current = true;
    d.setBusy(true);
    const release = () => { d.ref.current = false; d.setBusy(false); };
    const leave = (to: string) => { release(); window.location.assign(to); };
    setTimeout(release, RELEASE_SAFETY_MS);

    const raw = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
    if (!raw) { leave('/admin'); return; }

    let backup: any;
    try { backup = JSON.parse(raw); }
    catch {
        try { localStorage.removeItem(KEY); } catch {}
        leave('/admin'); return;
    }

    // سجلُّ تدقيقٍ بلا انتظار: RLS ترفضه (نحن على جلسة الهدف) ولا يُعرض خطؤه —
    // صفُّ البدء هو السجلُّ المعتبَر وقد كُتب بـservice_role.
    try {
        supabase.from('admin_impersonation_log')
            .insert({ admin_id: backup.adminId, target_id: backup.targetId, action: 'stop' })
            .then(() => {}, () => {});
    } catch {}

    // جلسةُ التنكّر **قبل** أن تحلّ محلَّها جلسةُ المدير — تُبطَل بعد الاستعادة (④)
    // أو مع الخروج إن فشلت (③).
    const impersonation = storedTokens();
    const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
    const adminTokens: StoredTokens = { access: str(backup.adminAccessToken), refresh: str(backup.adminRefreshToken) };

    type R = { error: { message: string } | null };
    const restorePromise = supabase.auth.setSession({
        access_token: backup.adminAccessToken,
        refresh_token: backup.adminRefreshToken,
    }) as unknown as Promise<R>;
    const timeoutPromise: Promise<R> = new Promise((resolve) =>
        setTimeout(() => resolve({ error: { message: 'timeout' } }), RESTORE_TIMEOUT_MS));

    let restored = false, timedOut = false;
    try {
        const result = await Promise.race([restorePromise, timeoutPromise]);
        if (!result?.error) restored = true;
        else timedOut = result.error.message === 'timeout';
    } catch { /* يسقط إلى الفرع الصريح */ }

    // تُنظَّف الحالةُ المحلّيّة دائماً، نجحت الاستعادةُ أو لا.
    try { localStorage.removeItem(KEY); } catch {}
    d.clear();

    if (restored || timedOut) {
        // ④ — والمهلةُ لا تُبطل شيئاً: لا نعلم أيُّ الجلستين في التخزين الآن.
        if (restored && impersonation?.uid && impersonation.uid === backup.targetId) {
            await revokeSessions([impersonation]);
        }
        leave('/admin'); return;
    }

    release();
    // ③ — خروجُ هذا الجهاز وحده، وتُبطَل الجلستان اللتان يتخلّى عنهما.
    // 🪤 وجلسةُ التنكّر بالرمز المقروء **قبل** الاستعادة: استعادةٌ فشل تجديدُها
    //    تمحوها المكتبةُ من التخزين (`_removeSession`) **ولا تُبطلها** على الخادم.
    await Promise.all([
        authService.logout().catch(() => undefined),
        revokeSessions([impersonation, adminTokens]),
    ]);
    try { await d.alert('⚠️ تَعذَّرت العَودة لحساب المدير — سَجِّل الدخول مَرَّة أُخرى'); } catch {}
    leave('/register');
}
