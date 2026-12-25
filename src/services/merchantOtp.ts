/**
 * merchantOtp.ts — إثباتُ جوّال التاجر برمزٍ في رسالةٍ نصّية: الإرسالُ والتحقّق، وجملةُ كلِّ جواب (v17.47).
 * ═══════════════════════════════════════════════════════════════════════════
 * للتاجر وحده وفي حالين: حسابُ تاجرٍ جديد (`register`) وتغييرُ جوّاله (`change_phone`). والعقدُ مع دالّة الحافة
 * `merchant-otp`: الرمزُ والعدُّ والمُهَل كلُّها هناك، ومدّةُ الانتظار **تُقرأ من جوابها** ولا تُكتب هنا.
 *
 * 🪤 `register` نقطةٌ عامّةٌ تصرف مالاً ⇒ يحمل كلُّ إرسالٍ رمزَ «لست روبوتاً»، ويعود التحقّقُ بإثباتٍ (`proof`) يذهب مع
 *    التسجيل. و`change_phone` لصاحب الجلسة، والخادمُ هو من يحفظ الرقمَ لحظةَ صحّ الرمز ⇒ لا يُكتب من هنا ثانيةً.
 * 🔴 `owner`: الحسابُ الذي كُتب له الرقم. الطلبُ يحمل رمزَ دخوله هو بعد فحص معرّفه، لا «الجلسةَ الحاضرة لحظةَ الإرسال»:
 *    تبويبٌ آخر يبدّل الحسابَ بين الضغطة والطلب فيُحفظ جوّالُ الأوّل في حساب الثاني.
 * 🪤 «أجاب الخادمُ برفض» غيرُ «لم يُجب أحد»: «اتصالك» تُقال للثانية وحدها، ونصُّ الخادم الخامّ لا يُعرض لأحد.
 */
import { supabase } from './supabaseClient';
import { CAPTCHA_UNFINISHED_TEXT } from '../utils/accountEdit';
import { arCount, enCount, ATTEMPTS, MINUTES, SECONDS } from '../utils/arPlural';
import { settledOrTimeout } from '../utils/stuckGuard';
import { waNumber } from '../../shared/phone';

export type OtpPair = readonly [ar: string, en: string];
export type OtpPurpose = 'register' | 'change_phone';

/** رموزُ العقد، وثلاثةٌ من عندنا: لم يُجب أحد · أجاب بما لا نعرفه · تبدّل صاحبُ الجلسة فلم يُرسَل شيء. */
export type OtpCode =
    | 'OFF' | 'BAD_REQUEST' | 'BAD_PHONE' | 'AUTH_REQUIRED' | 'NOT_A_MERCHANT' | 'PHONE_TAKEN' | 'SAME_PHONE'
    | 'CAPTCHA' | 'WAIT' | 'HOURLY_LIMIT' | 'BUSY' | 'SEND_FAILED'
    | 'NO_CODE' | 'EXPIRED' | 'WRONG_CODE' | 'TOO_MANY_ATTEMPTS'
    | 'NO_ANSWER' | 'UNKNOWN' | 'ACCOUNT_CHANGED';

export interface OtpRefusal {
    ok: false;
    code: OtpCode;
    /** كم ثانيةً قال الخادمُ أن تُنتظر — `0` إن لم يقل. */
    wait: number;
    attemptsLeft: number | null;
}
/** `sure`: قال مزوّدُ الرسائل إنه أرسلها. وإن لم يُجب الخادمَ في وقته فقد تصل، والرمزُ صالح (`uncertain`). */
export interface OtpSent { ok: true; resendIn: number; expiresIn: number; sure: boolean }
export type OtpSendReply = OtpSent | OtpRefusal;
export type OtpVerifyReply = { ok: true; proof: string } | OtpRefusal;

/** سقفُ انتظار الجواب كاملاً: بلا سقفٍ يبقى الزرُّ معطَّلاً خلف اتّصالٍ لا يردّ (`utils/stuckGuard.ts`). */
const ANSWER_CAP_MS = 20000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** جوّالٌ سعوديٌّ بأيّ كتابةٍ ⇐ `9665XXXXXXXX`، أو فارغٌ إن لم يكن جوّالاً: به يُعرف أن الرقمَ هو نفسُه. */
export const mobileKey = (phone: string | null | undefined): string => {
    const n = waNumber(phone);
    return /^9665\d{8}$/.test(n) ? n : '';
};

/** عددٌ موجبٌ من جواب الخادم، أو صفرٌ لما غاب أو فسد. */
const count = (v: unknown): number => {
    const n = Math.ceil(Number(v));
    return Number.isFinite(n) && n > 0 ? n : 0;
};

const refusal = (code: OtpCode, srv?: any): OtpRefusal => {
    const left = srv?.attempts_left;
    return { ok: false, code, wait: count(srv?.retry_after), attemptsLeft: Number.isInteger(left) && left >= 0 ? left : null };
};

type Asked = { srv: any } | OtpRefusal;

const askOnce = async (body: Record<string, unknown>, owner: string): Promise<Asked> => {
    try {
        let headers: Record<string, string> | undefined;
        if (owner) {
            const { data } = await supabase.auth.getSession();
            const session = data?.session;
            if (!session?.access_token) return refusal('AUTH_REQUIRED');
            if (session.user?.id !== owner) return refusal('ACCOUNT_CHANGED');
            headers = { Authorization: `Bearer ${session.access_token}` };
        }
        const r = await supabase.functions.invoke('merchant-otp', headers ? { body, headers } : { body });
        if (r?.data) return { srv: r.data };
        // 🪤 `invoke` تضع جسمَ الرفض (٤xx و٥xx) في `error.context` وهو `Response`، وعند الانقطاع لا `Response` هناك.
        const res: any = (r?.error as any)?.context;
        if (typeof res?.json === 'function') return { srv: (await res.json().catch(() => null)) || {} };
    } catch { /* لم يُجب أحد */ }
    return refusal('NO_ANSWER');
};

/** ينادي بسقفٍ واحدٍ للطلب ولقراءة جوابه معاً، ولا يرمي. */
const ask = async (body: Record<string, unknown>, owner: string): Promise<Asked> =>
    (await settledOrTimeout(askOnce(body, owner), ANSWER_CAP_MS)) ?? refusal('NO_ANSWER');

/** ما رفضه الخادمُ برمزه — ورمزٌ لا جملةَ له (بوّابةٌ سبقت الدالّة · نسخةٌ أحدث) «لا نعرفه» لا «اتصالك». */
const refusedBy = (srv: any): OtpRefusal => {
    const code = String(srv?.code || '');
    return refusal(Object.prototype.hasOwnProperty.call(TEXT, code) ? code as OtpCode : 'UNKNOWN', srv);
};

export interface OtpTarget {
    purpose: OtpPurpose;
    phone: string;
    /** لمن دخل: لتغيير الجوّال، ولمن يصير تاجراً من حسابه — والخادمُ يربط تحقّقَه به. */
    owner?: string;
}

/** يطلب رمزاً إلى الرقم. `captcha` لازمٌ للتسجيل. لا يرمي: كلُّ نتيجةٍ جوابٌ له جملة. */
export const sendMerchantOtp = async ({ purpose, phone, owner = '' }: OtpTarget, captcha = ''): Promise<OtpSendReply> => {
    const a = await ask({ op: 'send', purpose, phone, ...(captcha ? { captcha } : {}) }, owner);
    if (!('srv' in a)) return a;
    if (a.srv?.ok === true) return { ok: true, resendIn: count(a.srv.resend_in), expiresIn: count(a.srv.expires_in), sure: a.srv.uncertain !== true };
    return refusedBy(a.srv);
};

/** يتحقّق من الرمز. النجاحُ في التسجيل بلا إثباتٍ ليس نجاحاً: القاعدةُ سترفض الحساب. لا يرمي. */
export const verifyMerchantOtp = async ({ purpose, phone, owner = '' }: OtpTarget, code: string): Promise<OtpVerifyReply> => {
    const a = await ask({ op: 'verify', purpose, phone, code }, owner);
    if (!('srv' in a)) return a;
    if (a.srv?.ok === true && a.srv.verified === true) {
        const proof = UUID.test(String(a.srv.proof || '')) ? String(a.srv.proof) : '';
        return purpose === 'register' && !proof ? refusal('UNKNOWN') : { ok: true, proof };
    }
    return a.srv?.ok === true ? refusal('UNKNOWN') : refusedBy(a.srv);
};

const OURS: OtpPair = ['والسببُ عندنا لا في اتصالك.', 'The problem is on our side, not your connection.'];

/**
 * جملةُ كلِّ رفض، بلا مدّة: المدّةُ تأتي بعدها من الجواب (`otpRefusalText`). 🪤 `WAIT` والحدُّ الساعيّ يُعَدّان للرقم
 * **وللاتّصال** أيضاً، فلا يُقال «أرسلنا إليك» — وما وصل من رمزٍ قبلهما ما زال يعمل، فالخانةُ تبقى له.
 */
const TEXT: Record<OtpCode, OtpPair> = {
    OFF: ['التحقق من الجوال برسالة نصّية غير مستعمل الآن.', 'Text-message verification is not in use right now.'],
    BAD_REQUEST: ['تعذّر تنفيذ الطلب. حدّث الصفحة ثمّ أعد المحاولة.', 'That request could not be completed. Refresh the page, then try again.'],
    BAD_PHONE: ['رقم الجوال غير صحيح. اكتب جوالاً سعودياً يبدأ بـ 05.', 'That mobile number is not valid. Enter a Saudi mobile number starting with 05.'],
    AUTH_REQUIRED: ['انتهت جلستك. سجّل الدخول من جديد ثمّ أعد المحاولة.', 'Your session ended. Sign in again, then try once more.'],
    NOT_A_MERCHANT: ['التحقق برسالة نصّية لحسابات التجّار وحدها.', 'Text-message verification is for merchant accounts only.'],
    PHONE_TAKEN: ['هذا الرقم مسجَّل لحساب آخر. اكتب رقماً غيره.', 'This number belongs to another account. Enter a different one.'],
    SAME_PHONE: ['هذا هو رقمك الحالي.', 'This is already your number.'],
    CAPTCHA: CAPTCHA_UNFINISHED_TEXT,
    WAIT: ['طُلب رمزٌ قبل قليل. إن وصلك فاكتبه هنا.', 'A code was requested a moment ago. If it reached you, enter it here.'],
    HOURLY_LIMIT: ['طُلبت رموزٌ كثيرة في وقتٍ قصير. إن وصلك رمزٌ فاكتبه هنا.', 'Too many codes were requested in a short time. If one reached you, enter it here.'],
    BUSY: ['خدمة التحقق من الجوال مشغولة الآن.', 'The mobile verification service is busy right now.'],
    SEND_FAILED: [`تعذّر إرسال الرسالة النصّية، ${OURS[0]}`, `We could not send the text message. ${OURS[1]}`],
    NO_CODE: ['لا يوجد رمزٌ صالح لهذا الرقم. اطلب رمزاً جديداً.', 'There is no valid code for this number. Request a new one.'],
    EXPIRED: ['انتهت صلاحية الرمز. اطلب رمزاً جديداً.', 'The code has expired. Request a new one.'],
    WRONG_CODE: ['الرمز غير صحيح. راجع الرسالة ثمّ اكتبه من جديد.', 'That code is not right. Check the message, then enter it again.'],
    TOO_MANY_ATTEMPTS: ['كُتب الرمز خطأً مرّاتٍ كثيرة فأُلغي. اطلب رمزاً جديداً.', 'The code was entered incorrectly too many times, so it was cancelled. Request a new one.'],
    NO_ANSWER: ['لم يصلنا ردٌّ من تاكي. تحقّق من اتصالك ثمّ أعد المحاولة.', 'No answer from TAKI. Check your connection, then try again.'],
    UNKNOWN: [`تعذّر إتمام الطلب، ${OURS[0]}`, `We could not complete that. ${OURS[1]}`],
    ACCOUNT_CHANGED: ['تبدّل الحسابُ المسجَّل في هذا المتصفّح، فلم يُرسل شيء. افتح الصفحة من جديد.', 'The signed-in account changed in this browser, so nothing was sent. Reopen the page.'],
};

/** «42 ثانية» أو «12 دقيقة» — مجرورةً، من ثوانٍ قالها الخادم. */
const span = (seconds: number): OtpPair => {
    if (seconds < 120) return [arCount(seconds, SECONDS, true), enCount(seconds, 'second', 'seconds')];
    const m = Math.ceil(seconds / 60);
    return [arCount(m, MINUTES, true), enCount(m, 'minute', 'minutes')];
};

/** سطرُ العدّ تحت الخانة. */
export const otpWaitText = (seconds: number): OtpPair => {
    const [ar, en] = span(seconds);
    return [`يمكنك طلب رمزٍ جديد بعد ${ar}.`, `You can request a new code in ${en}.`];
};

/** رفضٌ بابُه «أعد المحاولة لاحقاً»: إن لم يقل الخادمُ متى قلنا «بعد قليل» — وإلّا فسطرُ العدّ يقولها ثانيةً بثانية. */
const TRY_LATER: ReadonlySet<OtpCode> = new Set<OtpCode>(['BUSY', 'SEND_FAILED', 'UNKNOWN']);

/** جملةُ الرفض كما تُعرض. */
export const otpRefusalText = (r: OtpRefusal): OtpPair => {
    const [ar, en] = TEXT[r.code];
    if (r.code === 'WRONG_CODE' && r.attemptsLeft) {
        return [`الرمز غير صحيح. بقيت لك ${arCount(r.attemptsLeft, ATTEMPTS)}.`,
            `That code is not right. You have ${enCount(r.attemptsLeft, 'attempt', 'attempts')} left.`];
    }
    return TRY_LATER.has(r.code) && !r.wait ? [`${ar} أعد المحاولة بعد قليل.`, `${en} Please try again shortly.`] : [ar, en];
};

/** ما يُقال بعد إرسالٍ قبله الخادم — وعمرُ الرمز كما قاله هو. */
export const otpSentText = (phone: string, { expiresIn, sure }: OtpSent): OtpPair => {
    const [ar, en] = span(expiresIn);
    if (!sure) {
        return [`طلبنا إرسال رمز التحقق إلى ${phone}، وقد يتأخّر وصوله. إن وصلك فاكتبه هنا، وإلّا فاطلب رمزاً جديداً.`,
            `We asked for a verification code to be texted to ${phone}, and it may be delayed. If it arrives, enter it here; otherwise request a new one.`];
    }
    return expiresIn
        ? [`📩 أرسلنا رمز التحقق برسالة نصّية إلى ${phone}. يعمل الرمز خلال ${ar} من إرساله.`, `📩 We texted a verification code to ${phone}. It works for ${en} after it is sent.`]
        : [`📩 أرسلنا رمز التحقق برسالة نصّية إلى ${phone}.`, `📩 We texted a verification code to ${phone}.`];
};

export const OTP_VERIFIED_TEXT: OtpPair = ['✅ تم التحقق من رقم جوالك.', '✅ Your mobile number is verified.'];
/** لا جوابَ عن **إرسال**: الرسالةُ قد تكون في الطريق، فلا يُقال «لم تُرسَل». */
export const OTP_SEND_UNANSWERED: OtpPair = ['لم يصلنا ردٌّ من تاكي. إن وصلك رمزٌ فاكتبه هنا، وإلّا فتحقّق من اتصالك ثمّ اطلب رمزاً جديداً.',
    'No answer from TAKI. If a code reached you, enter it here; otherwise check your connection, then request a new one.'];

/**
 * أرفضت القاعدةُ التسجيلَ لأن الإثباتَ غاب أو قدُم أو استُعمل (`P0043`)؟ 🪤 وخدمةُ الدخول قد تُخفي سببَ القاعدة خلف
 * «Database error saving new user» — فيُعاد التحقّقُ في الحالين، وإلّا بقيت الشاشةُ تقول «تم التحقق» عن إثباتٍ لا يُقبل.
 */
export const signupProofRefused = (error: any): boolean =>
    /PHONE_NOT_VERIFIED|\bP0043\b|error saving new user/i.test([error?.message, error?.code, error?.hint].map(v => String(v || '')).join(' '));

export const SIGNUP_PROOF_REFUSED_TEXT: OtpPair = ['لم يُنشأ الحساب. أعد التحقق من رقم جوالك ثمّ أكمل التسجيل.',
    'The account was not created. Verify your mobile number again, then complete the registration.'];
