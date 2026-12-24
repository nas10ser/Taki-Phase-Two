/**
 * passwordReset.ts — استعادةُ كلمة المرور: طلبُ الرمز والتحقّقُ منه، بالجوّال وبالبريد (v17.36).
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 v15.91 — بالجوّال يحسم الخادمُ البريدَ ويُرسل ويتحقّق (`supabase/functions/phone-login`)، ولا يصل المتصفّحَ إلّا
 *    مموَّهاً. كان يصله كاملاً من `find_email_by_phone` ثمّ تُقنّعه الشاشة، وذاك لا يمنع من ينادي الدالّةَ مباشرةً.
 *    🪤 ولا ارتدادَ إليها (v15.92): سُحب منحُ الزائر عنها، فنداؤها من هنا يقول «لا حساب» لحسابٍ موجود.
 *
 * 🔴 v17.36 — كلُّ جوابٍ يقول سببَه. كان كلُّ رفضٍ غيرِ «لست روبوتاً» يُقال «تأكّد من اتصالك»: حدُّ المحاولات، والمهلةُ
 *    بين رسالتين لحسابٍ واحد، وعطلُ الخادم — فيُعيد صاحبُه ما لن ينجح ويتّهم شبكتَه. ⇒ «اتصالك» تُقال حين لا يصل
 *    جوابٌ أصلاً، ولا يُعرض نصُّ الخادم الخامّ لأحد. (يُشغَّل كما يُشحن: `scripts/test-forgot-password.js`.)
 */
import { supabase } from './supabaseClient';
import { SITE_ORIGIN } from '../data/siteOrigin';
import { CAPTCHA_UNFINISHED_TEXT } from '../utils/accountEdit';
import { arCount, SECONDS } from '../utils/arPlural';
import { maskEmail } from '../utils/helpers';
import { settledOrTimeout } from '../utils/stuckGuard';

type Pair = readonly [ar: string, en: string];

/** أين يُرسَل الرمز: جوّالٌ أو بريد (أحدُهما فارغ). */
export interface ResetTo { phone: string; email: string }

export interface ResetRequestReply {
    /** البريدُ مموَّهاً ⇒ تُفتح شاشةُ الرمز. فارغٌ ⇒ لم يُرسَل شيء، والنصُّ يقول لماذا. */
    masked: string;
    /** لم يُرسَل جديد: طُلب رمزٌ لهذا الحساب قبل لحظات، وما وصل منه ما زال يعمل. */
    already: boolean;
    text: Pair;
}

export interface ResetVerifyReply { ok: boolean; text: Pair }

/** سقفُ انتظار الجواب: بلا سقفٍ يبقى الزرُّ معطَّلاً إلى الأبد خلف اتّصالٍ لا يردّ. */
const ANSWER_CAP_MS = 20000;

/** يصحّ لانقطاعٍ ولجوابٍ لم يصل في وقته: لا يُقال «لم يُرسَل» عمّا لا نعرفه. */
const NO_ANSWER: Pair = ['لم يصلنا ردٌّ من تاكي. تحقّق من اتصالك ثمّ أعد المحاولة.', 'No answer from TAKI. Check your connection, then try again.'];
const SEND_FAILED: Pair = ['تعذّر إرسال الرمز الآن، والسببُ عندنا لا في اتصالك. أعد المحاولة بعد قليل.',
    'We could not send the code right now — the problem is on our side, not your connection. Please try again shortly.'];
const CHECK_FAILED: Pair = ['تعذّر التحقّق من الرمز الآن، والسببُ عندنا لا في اتصالك. أعد المحاولة بعد قليل.',
    'We could not check the code right now — the problem is on our side, not your connection. Please try again shortly.'];
const BUSY: Pair = ['محاولات كثيرة — أعد المحاولة بعد قليل.', 'Too many attempts — please try again shortly.'];
const BAD_EMAIL: Pair = ['البريد المكتوب غير صحيح — راجعه ثمّ أعد المحاولة.', 'That email address is not valid — check it, then try again.'];
const WRONG_CODE: Pair = ['⚠️ الرمز غير صحيح أو انتهت صلاحيته. راجعه، أو اضغط «إرسال رمز جديد» بالأسفل.',
    '⚠️ The code is wrong or expired. Check it, or tap "Send a new code" below.'];
const NOT_STORED: Pair = ['تم التحقّق لكن تعذّر حفظ الجلسة على هذا المتصفّح. جرّب نافذةً عادية (لا خفيّة).',
    'Verified, but the session could not be stored in this browser. Try a normal (non-private) window.'];

const refused = (text: Pair): ResetRequestReply => ({ masked: '', already: false, text });

const NOT_FOUND = refused([
    'لم نجد حساباً بهذا الرقم يمكن استعادته. اكتب بريدك الإلكتروني في الخانة أعلاه.',
    'No recoverable account for this number. Enter your email address in the field above.',
]);
// v17.33 — حسابٌ أنشأه دخولُ تيليجرام: لا بريدَ له يستقبل رمزاً، والخادمُ لا يُرسل شيئاً.
const TELEGRAM_ACCOUNT = refused([
    'هذا الحساب أُنشئ بالدخول عبر تيليجرام، وليس له بريدٌ يستقبل رمز الاستعادة. افتح تاكي من تيليجرام لتدخل إليه.',
    'This account was created by signing in with Telegram and has no email inbox for a reset code. Open TAKI from Telegram to sign in.',
]);

/** 🪤 خدمةُ الدخول تجيب «نجح» لبريدٍ غيرِ مسجَّلٍ أيضاً (فلا تكشف وجودَه) ⇒ طلبٌ بالبريد لا يقول «أرسلنا» جزماً. */
const sentText = (masked: string, certain: boolean, again: boolean): Pair => {
    const what: Pair = again
        ? ['رمزاً جديداً. استعمله هو — الرموزُ السابقة أُلغيت.', 'a new code. Use that one — earlier codes are now void.']
        : ['رسالةً فيها رابطٌ ورمزٌ من ٦ أرقام. افتح الرابط، أو أدخل الرمز في هذه الشاشة.',
            'an email with a link and a 6-digit code. Open the link, or enter the code on this screen.'];
    return certain
        ? [`📧 أرسلنا إلى بريدك ${masked} ${what[0]}`, `📧 We sent ${masked} ${what[1]}`]
        : [`📧 إن كان ${masked} مسجَّلاً في تاكي فقد أرسلنا إليه ${what[0]}`, `📧 If ${masked} is registered with TAKI, we have sent it ${what[1]}`];
};

/**
 * طلبٌ ثانٍ داخل المهلة بين رسالتين لحسابٍ واحد. 🪤 وتلك المهلةُ يشترك فيها رابطُ الدخول، فلا يُقال «أرسلنا رمزاً» بل
 * «طُلب». ورمزٌ وصل قبل هذا الرفض يبقى صالحاً: خدمةُ الدخول ترفض قبل أن تصنع غيرَه.
 */
const alreadyText = (masked: string, seconds: number): Pair => {
    const known = Number.isInteger(seconds) && seconds > 0;
    return [
        `📧 طُلب رمزٌ لهذا الحساب قبل لحظات. إن وصل إلى ${masked} فأدخله في هذه الشاشة، وإلّا فاطلب رمزاً جديداً بعد ${known ? arCount(seconds, SECONDS, true) : 'قليل'}.`,
        `📧 A code was requested for this account a moment ago. If it reached ${masked}, enter it on this screen; otherwise request a new one ${known ? `in ${seconds}s` : 'shortly'}.`,
    ];
};

/** نصُّ الحدّ من القاعدة (عربيّ، ويقول كم يُنتظر) — وللإنجليزيّ نصٌّ عامّ. */
const busyText = (srv: any): Pair => [String(srv?.message || BUSY[0]), BUSY[1]];

/**
 * عنوانُ عودة الرابط. 🔴 v17.36 — داخل تطبيقَي المتجرين `window.location.origin` محلّيٌّ لا تقبله خدمةُ الدخول، فتُعيد
 * الرابطَ إلى أصل الموقع بلا `/register` (قِيس). ⇒ عنوانُ الموقع العامّ: يُفتح في متصفّح أيّ جهازٍ وتُضبط الكلمةُ فيه.
 */
const resetReturnUrl = (): string => {
    let native = false;
    try { native = !!(globalThis as any).Capacitor?.isNativePlatform?.(); } catch { /* متصفّح */ }
    return `${native ? SITE_ORIGIN : window.location.origin}/register`;
};

/**
 * نداءُ دالّة الجوّال. 🪤 `invoke` لا تُعيد جسمَ الردّ عند ٤xx و٥xx بل تضعه في `error.context` (وهو `Response`)، وعند
 * انقطاع الشبكة لا `Response` هناك. و`answered` هي الفرقُ بين «أجاب الخادمُ برفض» و«لم يُجب أحد».
 */
const askPhoneLogin = async (body: Record<string, unknown>): Promise<{ srv: any; answered: boolean }> => {
    try {
        const r = await settledOrTimeout(supabase.functions.invoke('phone-login', { body }), ANSWER_CAP_MS);
        if (r?.data) return { srv: r.data, answered: true };
        const res: any = (r?.error as any)?.context;
        if (typeof res?.json === 'function') return { srv: await res.json().catch(() => null), answered: true };
    } catch { /* لم يُجب أحد */ }
    return { srv: null, answered: false };
};

const requestByPhone = async (phone: string, captchaToken: string, again: boolean): Promise<ResetRequestReply> => {
    const { srv, answered } = await askPhoneLogin({ action: 'recover', phone, captchaToken, redirectTo: resetReturnUrl() });
    if (srv?.ok === true && srv?.found === false && srv?.reason === 'telegram') return TELEGRAM_ACCOUNT;
    if (srv?.ok === true && srv?.found === false) return NOT_FOUND;
    if (srv?.ok === true && srv?.masked) {
        const masked = String(srv.masked);
        return srv.already_sent === true
            ? { masked, already: true, text: alreadyText(masked, Number(srv.retry_after)) }
            : { masked, already: false, text: sentText(masked, true, again) };
    }
    const code = String(srv?.error || '');
    if (code === 'captcha_failed') return refused(CAPTCHA_UNFINISHED_TEXT);
    if (code === 'rate_limited') return refused(busyText(srv));
    return refused(answered ? SEND_FAILED : NO_ANSWER);
};

/** ما ردّته خدمةُ الدخول في مسار البريد: لا جواب · تحقّقٌ ناقص · حدّ — أو `null` لِما يخصّ النداءَ نفسَه. */
const commonRefusal = (error: any): Pair | null => {
    const code = String(error?.code || '');
    const status = Number(error?.status) || 0;
    if (code === 'captcha_failed') return CAPTCHA_UNFINISHED_TEXT;
    if (error?.name === 'AuthRetryableFetchError' && status < 500) return NO_ANSWER;
    if (status === 429 && code !== 'over_email_send_rate_limit') return BUSY;
    return null;
};

const requestByEmail = async (email: string, captchaToken: string, again: boolean): Promise<ResetRequestReply> => {
    let r: { error: any } | null;
    try {
        r = await settledOrTimeout(supabase.auth.resetPasswordForEmail(email, {
            redirectTo: resetReturnUrl(), ...(captchaToken ? { captchaToken } : {}),
        }), ANSWER_CAP_MS);
    } catch (e) { r = { error: e }; }
    if (!r) return refused(NO_ANSWER);
    const masked = maskEmail(email);
    if (!r.error) return { masked, already: false, text: sentText(masked, false, again) };
    const common = commonRefusal(r.error);
    if (common) return refused(common);
    const code = String(r.error.code || '');
    // المهلةُ بين رسالتين تذكر الثواني؛ وسقفُ الرسائل العامّ («email rate limit exceeded») بالرمز نفسِه ولا يذكرها.
    const wait = Number((String(r.error.message || '').match(/after (\d+) seconds?/i) || [])[1]) || 0;
    if (code === 'over_email_send_rate_limit' && wait > 0) return { masked, already: true, text: alreadyText(masked, wait) };
    if (code === 'validation_failed' || code === 'email_address_invalid') return refused(BAD_EMAIL);
    return refused(SEND_FAILED);
};

/** يطلب رمزَ الاستعادة. لا يرمي: كلُّ نتيجةٍ نصٌّ يُعرض. `again` = من زرّ «إرسال رمز جديد». */
export const requestPasswordReset = (to: ResetTo, captchaToken: string, again = false): Promise<ResetRequestReply> =>
    (to.phone ? requestByPhone(to.phone, captchaToken, again) : requestByEmail(to.email, captchaToken, again));

const verifyByPhone = async (phone: string, code: string): Promise<ResetVerifyReply> => {
    const { srv, answered } = await askPhoneLogin({ action: 'verify', phone, code });
    const sess = srv?.session;
    if (srv?.ok === true && sess?.access_token && sess?.refresh_token) {
        const saved = await settledOrTimeout(supabase.auth.setSession({
            access_token: sess.access_token, refresh_token: sess.refresh_token,
        }), ANSWER_CAP_MS);
        if (!saved) return { ok: false, text: NO_ANSWER };
        return !saved.error && saved.data?.user ? { ok: true, text: ['', ''] } : { ok: false, text: NOT_STORED };
    }
    const why = String(srv?.error || '');
    if (why === 'bad_code' || why === 'invalid_credentials') return { ok: false, text: WRONG_CODE };
    if (why === 'rate_limited') return { ok: false, text: busyText(srv) };
    return { ok: false, text: answered ? CHECK_FAILED : NO_ANSWER };
};

const verifyByEmail = async (email: string, token: string): Promise<ResetVerifyReply> => {
    let r: { error: any } | null;
    try {
        r = await settledOrTimeout(supabase.auth.verifyOtp({ email, token, type: 'recovery' }), ANSWER_CAP_MS);
    } catch (e) { r = { error: e }; }
    if (!r) return { ok: false, text: NO_ANSWER };
    if (!r.error) return { ok: true, text: ['', ''] };
    const wrong = String(r.error.code || '') === 'otp_expired' || /expired or is invalid/i.test(String(r.error.message || ''));
    return { ok: false, text: wrong ? WRONG_CODE : commonRefusal(r.error) || CHECK_FAILED };
};

/** يتحقّق من الرمز ويفتح الجلسةَ التي تُحفظ بها الكلمةُ الجديدة. لا يرمي. */
export const verifyResetCode = (to: ResetTo, code: string): Promise<ResetVerifyReply> =>
    (to.phone ? verifyByPhone(to.phone, code) : verifyByEmail(to.email, code));
