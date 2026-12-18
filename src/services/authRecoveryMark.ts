/**
 * authRecoveryMark.ts — **وسمُ «استعادةٍ حديثة» يعبر إعادةَ التحميل** (v17.28)
 * ═══════════════════════════════════════════════════════════════════════════
 * مسارُ «التوكن مرفوض» (`fetchWithAuthRecovery` في `supabaseClient.ts`) يمسح الجلسةَ
 * ويُبطلها ثمّ يُعيد التحميل — وإعادةُ التحميل تمحو كلَّ ما عرفته الصفحة، فلا تدري
 * الصفحةُ التالية أنها وُلدت من استعادة. ومن هنا ثغرتان:
 *
 * 🔴 ① **حلقةٌ لا تنتهي داخل تيليجرام**: التطبيقُ المصغّر يُدخل صاحبَه تلقائياً عند كلّ
 *    إقلاع (`initTelegramMiniApp`). فإن رفض PostgREST رموزاً أصدرها GoTrue للتوّ (سرّان
 *    مختلفان لحظةَ تدوير المفتاح — `supabase/ops/ROTATE-JWT.md`، الخطوة ٥): دخولٌ ⇐ رفضٌ
 *    ⇐ مسحٌ وإبطال ⇐ تحميلٌ ⇐ دخولٌ… بلا نهاية، وكلُّ دورةٍ جلسةٌ جديدةٌ على الخادم.
 * 🔴 ② **تجديدٌ طائرٌ يُعيد الجلسةَ بعد آخر فحص** (من تبويبٍ آخر غالباً — التخزينُ مشترك):
 *    تُقلع الصفحةُ بجلسةٍ أُبطلت للتوّ، تعمل حتى ينتهي رمزُ وصولها ثمّ تُطرد.
 *
 * ⇒ وسمٌ صغيرٌ (`{at, sid, notice}`) يُكتب **قبل** إعادة التحميل:
 *    • استعادةٌ ثانيةٌ داخل النافذة **لا تُعيد التحميل**: تخرج في الصفحة نفسِها وتقول السبب.
 *      كاسرُ حلقةٍ عامّ — لا يحتاج أن نعرف كلَّ مصدرٍ للدخول التلقائيّ.
 *    • والإقلاعُ **يُسقط جلسةً تحمل معرّفَ الوسم** قبل أن تراها المكتبة (`supabaseClient.ts`).
 *    • و**يُتخطّى دخولُ تيليجرام التلقائيّ** في الإقلاع الذي يلي استعادةً حديثة — والدخولُ
 *      الصريحُ بزرّه يبقى متاحاً.
 *
 * 🪤 **`sessionStorage` لا `localStorage`**: يبقى عبر إعادة التحميل في التبويب نفسِه، ويولد
 *    فارغاً في تبويبٍ جديد — فلا يُعطَّل الدخولُ التلقائيّ في فتحةٍ أخرى بوسمِ غيرها.
 * 🪤 والنافذةُ ثابتٌ هنا لا رقمٌ في نصٍّ ظاهر (أمرُ ناصر: لا تُكتب مدّةٌ برقم).
 */

const KEY = 'taki-auth-recovery';

/**
 * استعادةٌ أحدثُ من هذا تعني أن الصفحةَ وُلدت من استعادة — أو أنها تدور في حلقة.
 * 🪤 **وله أرضيّة** (`check-relogin-order.js` يرفض ما دون نصف دقيقة): بين كتابة الوسم وسؤاله
 *    في الإقلاع التالي انتظارُ الإبطال (`REVOKE_WAIT_CAP_MS`) ثمّ إعادةُ تحميلٍ ثمّ تحميلُ سكربت
 *    تيليجرام (سقفُه في `telegramMiniApp.ts`) على جوّالٍ قد يكون بطيئاً — ونافذةٌ أقصرُ من الدورة
 *    لا ترى الحلقةَ أصلاً، والاختباراتُ (خادمٌ وهميٌّ سريع) خضراء.
 *    وطولُها لا يحبس أحداً: ما يتغيّر داخلها أن الاستعادةَ تخرج في مكانها بلا تحميل وتقول السبب.
 */
export const AUTH_RECOVERY_WINDOW_MS = 2 * 60 * 1000;

/** يُبثّ على `window` حين تخرج الصفحةُ في مكانها بلا تحميل — فيُقال للمستخدم السبب. */
export const AUTH_RECOVERY_EVENT = 'taki:auth-recovery';

export interface RecoveryMark {
    /** متى كُتب (`Date.now()`). */
    at: number;
    /** معرّفُ الجلسة المرفوضة (`session_id`) — جلسةٌ تحمله تُسقَط عند الإقلاع. */
    sid: string | null;
    /** رسالةُ السبب لم تُعرض بعد. */
    notice: boolean;
}

/** الوسمُ إن وُجد وصحّ — ولا يرمي أبداً (تخزينٌ محجوبٌ يرمي عند القراءة نفسِها). */
export const readRecoveryMark = (): RecoveryMark | null => {
    try {
        if (typeof window === 'undefined') return null;
        const raw = window.sessionStorage.getItem(KEY);
        const m = raw ? JSON.parse(raw) : null;
        if (!m || typeof m.at !== 'number' || !Number.isFinite(m.at)) return null;
        return { at: m.at, sid: typeof m.sid === 'string' && m.sid ? m.sid : null, notice: m.notice === true };
    } catch { return null; }
};

/**
 * الوسمُ إن كُتب داخل النافذة — وإلّا `null`.
 * 🪤 ووسمٌ «من المستقبل» (ساعةُ الجهاز رجعت) ليس حديثاً: يُعاد التحميلُ مرّةً ويُكتب وسمٌ بالساعة
 *    الجديدة، فتُرى الحلقةُ من الدورة التالية.
 */
export const recentRecovery = (now = Date.now()): RecoveryMark | null => {
    const m = readRecoveryMark();
    return m && now - m.at >= 0 && now - m.at < AUTH_RECOVERY_WINDOW_MS ? m : null;
};

/**
 * يكتب الوسمَ **ويتحقّق أنه كُتب** — `false` إن تعذّر (تخزينٌ ممتلئ أو محجوب).
 * 🪤 ومن لا يستطيع أن يكتب وسمَه لا يُعيد التحميل (`supabaseClient.ts`): الصفحةُ التالية لن
 *    تعرف أنها وُلدت من استعادة، فيعود الدخولُ التلقائيّ ⇒ حلقةٌ لا يراها شيء.
 */
export const writeRecoveryMark = (m: RecoveryMark): boolean => {
    try {
        if (typeof window === 'undefined') return false;
        const raw = JSON.stringify(m);
        window.sessionStorage.setItem(KEY, raw);
        return window.sessionStorage.getItem(KEY) === raw;
    } catch { return false; }
};

/**
 * رسالةُ السبب مرّةً لكلّ استعادة: `true` إن كانت معلّقةً في وسمٍ حديث — ويطويها.
 * 🪤 ويطويها **قبل** أن تُعرض: إعادةُ تحميلٍ يدويّةٌ والرسالةُ مفتوحةٌ لا تُعيدها.
 */
export const takeRecoveryNotice = (now = Date.now()): boolean => {
    const m = recentRecovery(now);
    if (!m || !m.notice) return false;
    writeRecoveryMark({ ...m, notice: false });
    return true;
};

/**
 * يعرض الرسالةَ حين يجب — مرّةً عند الإقلاع إن وُلدت الصفحةُ من استعادة، ومع كلّ خروجٍ في الصفحة
 * نفسِها (`AUTH_RECOVERY_EVENT`) — ويُرجع ما يُلغي الاشتراك. (`AuthRecoveryNotice` يوصله بنافذة
 * التطبيق؛ والمنطقُ هنا لا في المكوّن ليُقاس بالتنفيذ: `test-auth-listener.js`.)
 * 🪤 والحدثُ يَعرض **ولو لم يُكتب الوسم**: تعذّرُ كتابته أحدُ سببَي الخروج في المكان أصلاً.
 */
export const subscribeRecoveryNotice = (show: () => void): (() => void) => {
    const safeShow = () => { try { show(); } catch { /* العارضُ لا يُسقط الإقلاع */ } };
    if (takeRecoveryNotice()) safeShow();
    const onEvent = () => { takeRecoveryNotice(); safeShow(); };
    try { window.addEventListener(AUTH_RECOVERY_EVENT, onEvent); } catch { return () => {}; }
    return () => { try { window.removeEventListener(AUTH_RECOVERY_EVENT, onEvent); } catch { /* لا شيء */ } };
};

/** نصُّ الرسالة — بلا رقمٍ ولا مدّة (أمرُ ناصر)، وبلغة الواجهة. */
export const RECOVERY_NOTICE = {
    ar: '🔑 تعذّر إبقاءُ تسجيل دخولك، فأخرجناك حمايةً لحسابك. سجّل الدخولَ مرّةً أخرى، وإن تكرّر ذلك فحاوِل بعد قليل.',
    en: "🔑 We couldn't keep you signed in, so we signed you out to protect your account. Please sign in again — if it keeps happening, try again a little later.",
} as const;
