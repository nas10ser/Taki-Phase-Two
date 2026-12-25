/**
 * useMerchantOtp — حالُ خطوة «إثبات الجوّال» لرقمٍ واحدٍ بعينه: لم يُرسَل · أُرسل · صحّ (v17.47).
 * ═══════════════════════════════════════════════════════════════════════════
 * يستعملها التسجيل و«أكمل بياناتك» وبطاقةُ «بيانات الحساب»، وترسمها `components/MerchantPhoneStep.tsx`.
 *
 * 🔴 الحالُ مربوطةٌ بالرقم وبالحساب الذي كُتب له (`key` · `owner`): رقمٌ آخر في الحقل يبدأ من جديد فوراً — رمزاً ينتظر
 *    ونجاحاً اكتمل — والعودةُ إلى الأوّل لا تُعيد نجاحَه، وكذلك حسابٌ تبدّل من تبويبٍ آخر. وجوابُ طلبٍ طائرٍ لرقمٍ
 *    تُرك أو خطوةٍ أُغلقت يُهمَل (`run`)، فلا يُكتب نجاحٌ على غير رقمه.
 * 🪤 و`verify` تُعيد نتيجتَها وإن أُغلقت الخطوةُ أثناءها: في تغيير الجوّال يكون الخادمُ قد حفظ الرقم، فالمنادي يُحدّث
 *    شاشتَه ويقول ما وقع — لا يصمت لأن النافذةَ أُغلقت.
 */
import { useEffect, useRef, useState } from 'react';
import {
    mobileKey, otpRefusalText, otpSentText, sendMerchantOtp, verifyMerchantOtp, OTP_SEND_UNANSWERED, OTP_VERIFIED_TEXT,
} from '../services/merchantOtp';
import type { OtpCode, OtpPair, OtpPurpose, OtpRefusal, OtpSendReply, OtpVerifyReply } from '../services/merchantOtp';
import type { CaptchaTokenApi } from './useCaptchaToken';
import { toLatinDigits } from '../../shared/phone';

/** خاناتُ الرمز كما يصنعه الخادم. */
export const OTP_LENGTH = 6;

/** اجتاز الخطوة: صحّ الرمز، أو قال الخادمُ إنها لا تلزم هذا الحساب. */
export type OtpPassed = 'verified' | 'not_needed';

interface Step {
    /** الرقمُ الذي تخصّه بصيغته الدوليّة — فارغٌ قبل أوّل إرسال. */
    key: string;
    owner: string;
    stage: 'idle' | 'sent' | 'verified';
    busy: '' | 'send' | 'verify';
    /** الطلبُ الذي يُنتظر جوابُه — وجوابُ غيره يُهمَل. */
    run: number;
    code: string;
    note: { text: OtpPair; good: boolean } | null;
    /** متى يُقبل طلبُ رمزٍ آخر (من جواب الخادم) — صفرٌ إن لم يقل. */
    resendAt: number;
    proof: string;
}

const START: Step = { key: '', owner: '', stage: 'idle', busy: '', run: 0, code: '', note: null, resendAt: 0, proof: '' };

/** لا تلزم: أُطفئ التحقّقُ على الخادم، أو الحسابُ ليس حسابَ تاجر. القاعدةُ هي الحارس فيُكمَل كما قبل التحقّق. */
const NOT_NEEDED: ReadonlySet<OtpCode> = new Set<OtpCode>(['OFF', 'NOT_A_MERCHANT']);
export const otpNotNeeded = (r: OtpSendReply | OtpVerifyReply | null): boolean => !!r && !r.ok && NOT_NEEDED.has(r.code);

/** رفضٌ سببُه الرقمُ المكتوب أو الجلسة: يُصحَّح في الحقل، ولا ينفعه رمزٌ ولا انتظار. */
const FIX_FIRST: ReadonlySet<OtpCode> = new Set<OtpCode>(['BAD_REQUEST', 'BAD_PHONE', 'AUTH_REQUIRED', 'PHONE_TAKEN', 'SAME_PHONE', 'ACCOUNT_CHANGED']);
export const otpFixFirst = (r: OtpSendReply | null): r is OtpRefusal => !!r && !r.ok && FIX_FIRST.has(r.code);

/** إرسالٌ رُفض وقد يكون في يد صاحبه رمزٌ سابقٌ يعمل ⇒ تبقى له الخانة. */
const CODE_MAY_WORK: ReadonlySet<OtpCode> = new Set<OtpCode>(['WAIT', 'HOURLY_LIMIT', 'NO_ANSWER']);
/** رمزٌ لم يعد ينفع: لا خانةَ تُملأ، بل يُطلب غيرُه. */
const CODE_IS_GONE: ReadonlySet<OtpCode> = new Set<OtpCode>(['NO_CODE', 'EXPIRED', 'TOO_MANY_ATTEMPTS']);
const isFor = (s: Step, key: string, owner: string): boolean => s.key === key && s.owner === owner;

const afterSend = (prev: Step, r: OtpSendReply, shown: string, now: number): Step => {
    if (r.ok) return { ...prev, busy: '', stage: 'sent', code: '', resendAt: now + r.resendIn * 1000, note: { text: otpSentText(shown, r), good: r.sure } };
    return {
        ...prev, busy: '',
        stage: CODE_MAY_WORK.has(r.code) ? 'sent' : prev.stage,
        resendAt: r.wait ? now + r.wait * 1000 : 0,
        note: { text: r.code === 'NO_ANSWER' ? OTP_SEND_UNANSWERED : otpRefusalText(r), good: false },
    };
};

const afterVerify = (prev: Step, r: OtpVerifyReply, now: number): Step => {
    if (r.ok) return { ...prev, busy: '', stage: 'verified', code: '', proof: r.proof, note: { text: OTP_VERIFIED_TEXT, good: true } };
    const gone = CODE_IS_GONE.has(r.code);
    return {
        ...prev, busy: '',
        stage: gone ? 'idle' : prev.stage,
        // 🪤 وضاع الجوابُ ⇒ يبقى ما كُتب: الخادمُ يُعيد «نعم» نفسَها لمن أعاد رمزاً قُبل، فضغطةُ «تأكيد» ثانيةً تكفي.
        code: gone || r.code === 'WRONG_CODE' ? '' : prev.code,
        resendAt: r.wait ? now + r.wait * 1000 : prev.resendAt,
        note: { text: otpRefusalText(r), good: false },
    };
};

export interface MerchantOtpOptions {
    purpose: OtpPurpose;
    /** ما في حقل الجوّال الآن. */
    phone: string;
    /** الحسابُ الذي كُتب له الرقم — فارغٌ لمن يُنشئ حسابَه الآن. */
    owner?: string;
    /** للتسجيل: `captcha.spend` — كلُّ إرسالٍ يُنفق رمزَ «لست روبوتاً» خاصّاً به. */
    spend?: CaptchaTokenApi['spend'];
}

export interface MerchantOtpApi extends Omit<Step, 'owner' | 'key'> {
    /** قال الخادمُ إن التحقّق لا يلزم (`OFF`) — والصفحةُ قرأت المفتاحَ قبل ذلك. */
    off: boolean;
    /** يُنظّف ما كُتب (أرقامٌ عربيّة · مسافات · رسالةٌ مُلصقة) ويُعيده. */
    setCode: (raw: string) => string;
    /** `null`: لم يُرسَل طلبٌ (رقمٌ ناقصٌ أو طلبٌ طائر). */
    send: (to?: string, as?: string) => Promise<OtpSendReply | null>;
    verify: (code?: string) => Promise<OtpPassed | null>;
    reset: () => void;
}

export const useMerchantOtp = ({ purpose, phone, owner = '', spend }: MerchantOtpOptions): MerchantOtpApi => {
    const key = mobileKey(phone);
    const [step, setStep] = useState<Step>(START);
    const [off, setOff] = useState(false);
    const runs = useRef(0);
    // تغيّر الرقمُ أو صاحبُه ⇒ يُمحى ما قبله، فالعودةُ إليه تبدأ من جديد. وما يُعرض قبل هذا المحو `live`: للحاضر وحده.
    useEffect(() => { setStep(prev => (prev.key && !isFor(prev, key, owner) ? START : prev)); }, [key, owner]);
    const live = step.key && isFor(step, key, owner) ? step : START;

    const setCode = (raw: string): string => {
        const code = toLatinDigits(raw).replace(/\D/g, '').slice(0, OTP_LENGTH);
        // وتُكتب خاناتُ رمزٍ في اليد وطلبُ غيره في الطريق: إن رُفض الطلبُ فهي ما زالت تعمل، وإن أُرسل غيرُه مُحيت معه.
        setStep(prev => (prev.busy === 'verify' ? prev : { ...prev, code }));
        return code;
    };

    const send = async (to = phone, as = owner): Promise<OtpSendReply | null> => {
        const target = mobileKey(to);
        if (!target || (step.busy && isFor(step, target, as))) return null;
        const shown = '0' + target.slice(3);   // كما يكتبه صاحبُه، وكما يُحفظ في الحساب
        const run = ++runs.current;
        setStep(prev => ({ ...(isFor(prev, target, as) ? prev : START), key: target, owner: as, run, busy: 'send' }));
        const ask = (captcha: string) => sendMerchantOtp({ purpose, phone: shown, owner: as }, captcha);
        const reply = await (spend ? spend(ask) : ask(''));
        setStep(prev => (prev.run === run ? afterSend(prev, reply, shown, Date.now()) : prev));
        if (otpNotNeeded(reply)) setOff(true);
        return reply;
    };

    const verify = async (code = live.code): Promise<OtpPassed | null> => {
        if (live.stage !== 'sent' || live.busy || code.length !== OTP_LENGTH) return null;
        const run = ++runs.current;
        setStep(prev => (isFor(prev, live.key, live.owner) ? { ...prev, code, run, busy: 'verify' } : prev));
        const reply = await verifyMerchantOtp({ purpose, phone: '0' + live.key.slice(3), owner: live.owner }, code);
        setStep(prev => (prev.run === run ? afterVerify(prev, reply, Date.now()) : prev));
        if (reply.ok) return 'verified';
        if (!otpNotNeeded(reply)) return null;
        setOff(true);
        return 'not_needed';
    };

    return {
        stage: live.stage, busy: live.busy, run: live.run, code: live.code, note: live.note, resendAt: live.resendAt, proof: live.proof,
        off, setCode, send, verify, reset: () => setStep(START),
    };
};
