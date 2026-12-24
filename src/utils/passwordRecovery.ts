/**
 * passwordRecovery.ts — مصدر واحد يقيني لحالة «نحن في مسار إعادة تعيين كلمة المرور»
 * ---------------------------------------------------------------------------
 * 🔴 المشكلة التي يحلّها (بلاغ ناصر: «الرابط من الإيميل دخّلني الموقع مباشرة»):
 *
 * رابط الاستعادة يعود إلى `/register#access_token=…&type=recovery`. وكان
 * كشفُ هذا الوضع يعتمد على حدث `PASSWORD_RECOVERY` من supabase-js — وهو حدث
 * **يقع مرّة واحدة عند تهيئة العميل**، أي غالباً **قبل** أن تُركَّب صفحة
 * التسجيل ويُسجَّل مستمعُها. فيُفوَّت الحدث، ولا يُفتح وضع التعيين، ويبقى
 * للمستخدم جلسةٌ صالحة ⇒ يسحبه `AuthRedirector` إلى الرئيسية بكلمته القديمة.
 *
 * ولم يكن ذلك التحويل الوحيد: `AuthRedirector` يحوّل أيضاً بمجرد رؤية
 * `access_token` في التجزئة — وتجزئةُ رابط الاستعادة تحتويه.
 *
 * ✅ الحلّ: **لا نعتمد على توقيت أي حدث**. نقرأ العنوان **لحظة تحميل هذه
 * الوحدة** (قبل أن يمسح supabase-js التجزئة عند `detectSessionInUrl`)، ونثبّت
 * النتيجة في `sessionStorage` فتبقى بعد مسح التجزئة وبعد أي إعادة تركيب أو
 * إعادة تحميل داخل نفس التبويب. وتُمحى **فقط** بعد حفظ كلمة المرور فعلاً أو
 * بمغادرة المستخدم الشاشة صراحةً.
 *
 * لماذا `sessionStorage` لا `localStorage`: الحالة تخصّ هذا التبويب وهذه
 * المحاولة. `localStorage` كان سيُبقي المستخدم عالقاً في وضع التعيين على كل
 * تبويب وفي كل زيارة لاحقة لو انقطع في المنتصف.
 */

const KEY = 'taki_pw_recovery';
const TARGET_KEY = 'taki_pw_recovery_to';

/**
 * v17.36 — لمن أُرسل رمزُ الاستعادة. 🔴 كان العَلَمُ وحده يعبر إعادةَ التحميل، والمستخدمُ يغادر ليقرأ الرمزَ في
 * بريده فيُعيد الجوّالُ تحميلَ الصفحة: تفتح على شاشة الرمز ولا تعرف لمن أُرسل، فيُرفض الرمزُ الصحيح و«رمزٌ جديد»
 * معاً (أُعيد إظهارُه في متصفّحٍ حقيقيّ). ⇒ يُحفظ معه، في التبويب نفسِه وحده، ويُمحى بمحوه.
 */
export interface RecoveryTarget {
    /** الجوّالُ كما كُتب، أو فارغٌ إن طُلب الرمزُ بالبريد. */
    phone: string;
    /** البريدُ كما كُتب، أو فارغٌ إن طُلب بالجوّال (الخادمُ لا يُسلّمه إلّا مموَّهاً). */
    email: string;
    /** ما يُعرض على الشاشة: البريدُ مموَّهاً. */
    masked: string;
    /** قُبل الرمزُ وبقيت الكلمةُ الجديدة وحدها — والرمزُ لا يُقبل مرّتين. */
    proven: boolean;
}

/** هل يحمل العنوان الحالي علامة مسار الاستعادة؟ */
const urlSaysRecovery = (): boolean => {
    try {
        // GoTrue يعيد: /register#access_token=…&type=recovery&…
        // ونفحص `search` أيضاً تحسّباً لأي تهيئة تضع المعاملات في الاستعلام.
        const hay = `${window.location.hash || ''}&${window.location.search || ''}`;
        return /[?&#]type=recovery(?:&|$)/.test(hay);
    } catch {
        return false;
    }
};

// ── يُنفَّذ مرّة عند أول استيراد، قبل أن تُمسح التجزئة ────────────────────────
if (urlSaysRecovery()) {
    try {
        sessionStorage.setItem(KEY, '1');
        sessionStorage.removeItem(TARGET_KEY);   // الرابطُ نفسُه يُثبت الهويّة؛ ورمزٌ طُلب قبله في هذا التبويب لا يخصّها
    } catch { /* وضع التصفّح الخاص قد يمنع التخزين — نسقط للفحص المباشر أدناه */ }
    // 🔴 v17.36 — رابطٌ طُلب من داخل التطبيق يعود إلى أصل الموقع لا إلى `/register`: عنوانُ التطبيق محلّيٌّ لا تقبله
    //    خدمةُ الدخول (قِيس عليها)، فكان صاحبُه يدخل الرئيسيةَ ولا تُطلب منه كلمةٌ جديدة. والمسارُ وحده يُبدَّل هنا:
    //    التجزئةُ (وفيها الجلسة) تبقى حتى تقرأها supabase-js.
    try {
        if (window.location.pathname !== '/register') {
            window.history.replaceState(window.history.state, '', `/register${window.location.search}${window.location.hash}`);
        }
    } catch { /* تجاهل */ }
}

/** يرفع العَلَم يدوياً (يستدعيه مستمع PASSWORD_RECOVERY كخطّ ثانٍ). */
export const markPasswordRecovery = (): void => {
    try { sessionStorage.setItem(KEY, '1'); } catch { /* تجاهل */ }
};

/**
 * هل نحن داخل مسار إعادة تعيين كلمة المرور؟
 * يقرأ المخزَّن أولاً، ويعود للعنوان إن تعذّر التخزين (تصفّح خاص).
 */
export const isPasswordRecovery = (): boolean => {
    try {
        if (sessionStorage.getItem(KEY) === '1') return true;
    } catch { /* تجاهل */ }
    return urlSaysRecovery();
};

/** لمن أُرسل الرمز — أو `null` (لم يُطلب رمزٌ في هذا التبويب، أو جاء المستخدمُ من الرابط). */
export const recoveryTarget = (): RecoveryTarget | null => {
    try {
        const t = JSON.parse(sessionStorage.getItem(TARGET_KEY) || 'null');
        const text = (v: unknown): string => (typeof v === 'string' ? v : '');
        const out = { phone: text(t?.phone), email: text(t?.email), masked: text(t?.masked), proven: t?.proven === true };
        return out.phone || out.email ? out : null;
    } catch {
        return null;
    }
};

/** يحفظ لمن أُرسل الرمز، أو يمحوه (`null`). تخزينٌ ممنوع ⇒ تبقى حالةُ الشاشة وحدها، كما كانت. */
export const setRecoveryTarget = (t: RecoveryTarget | null): void => {
    try {
        if (t) sessionStorage.setItem(TARGET_KEY, JSON.stringify(t));
        else sessionStorage.removeItem(TARGET_KEY);
    } catch { /* تجاهل */ }
};

/** يُمحى بعد حفظ كلمة المرور، أو بمغادرة المستخدم الشاشة صراحةً. */
export const clearPasswordRecovery = (): void => {
    try { sessionStorage.removeItem(KEY); } catch { /* تجاهل */ }
    setRecoveryTarget(null);
};
