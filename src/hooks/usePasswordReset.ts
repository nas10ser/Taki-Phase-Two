/**
 * usePasswordReset — مسارُ «نسيت كلمة المرور» كاملاً: طلبُ الرمز · شاشتُه · حفظُ الكلمة الجديدة (v17.36).
 * ═══════════════════════════════════════════════════════════════════════════
 * خرج من `Register.tsx` ليُشغَّل في الاختبار كما يُشحن (`scripts/test-forgot-password.js`).
 *
 * السؤالُ الذي يُظهر حقلَ الرمز هو «هل الهويّةُ مُثبَتةٌ الآن؟» لا «هل جاء من رابط؟» (v14.04)، وجوابُه يُقاس: جلسةٌ
 * حيّةٌ = مُثبَتة، من الرابط أو من رمزٍ قُبل. ومن طلب رمزاً فجوابُه «لا» صريحةً ولو بقيت جلسةٌ من زيارةٍ سابقة (v14.05).
 *
 * 🔴 v17.36 — المستخدمُ يغادر إلى بريده ليقرأ الرمز، والجوّالُ يُعيد تحميلَ الصفحة أثناء غيابه. فتُفتح شاشةُ الرمز
 *    **قبل** التنبيه، ويُحفظ معها لمن أُرسل (`utils/passwordRecovery.ts`): كان العائدُ يجد شاشةً لا تعرفه، فيُرفض رمزُه
 *    الصحيح و«رمزٌ جديد» معاً، ولا مخرجَ له إلّا طلبٌ ثانٍ ترفضه المهلةُ بين رسالتين — وهو بلاغُ ناصر.
 */
import { useCallback, useEffect, useState } from 'react';
import type { AuthMode } from '../components/auth/AuthTopBar';
import type { CaptchaTokenApi } from './useCaptchaToken';
import { pwIsStrong } from '../components/PasswordField';
import { requestPasswordReset, verifyResetCode, type ResetTo } from '../services/passwordReset';
import { supabase } from '../services/supabaseClient';
import { validationService } from '../services/validationService';
import { accountErrorText } from '../utils/accountEdit';
import { normalizeArabicNumerals } from '../utils/helpers';
import {
    clearPasswordRecovery, markPasswordRecovery, recoveryTarget, setRecoveryTarget, type RecoveryTarget,
} from '../utils/passwordRecovery';
import { settledOrTimeout } from '../utils/stuckGuard';

interface Props {
    mode: AuthMode;
    setMode: (mode: AuthMode) => void;
    isRTL: boolean;
    customAlert: (message: string) => Promise<unknown>;
    loading: boolean;
    setLoading: (on: boolean) => void;
    captcha: CaptchaTokenApi;
    /** بعد الحفظ: يغادر الشاشةَ (قبل التنبيه — v14.05). */
    onSaved: () => void;
}

/** سقفُ انتظار الحفظ: اتّصالٌ لا يردّ كان يترك الزرَّ يدور بلا نهاية (بلاغُ ناصر: «علّق الصفحة»). */
const SAVE_CAP_MS = 20000;

export const usePasswordReset = ({ mode, setMode, isRTL, customAlert, loading, setLoading, captcha, onSaved }: Props) => {
    const t = (ar: string, en: string): string => (isRTL ? ar : en);
    const [target, setTarget] = useState<RecoveryTarget | null>(recoveryTarget);
    /** `null` = لم يُقَس بعد، فتُعرض «لحظة…» بدل حقلٍ قد يكون خاطئاً. */
    const [identityProven, setIdentityProven] = useState<boolean | null>(() => {
        const sent = recoveryTarget();
        return sent && !sent.proven ? false : null;
    });
    const [resetCode, setResetCode] = useState('');
    const [newPw, setNewPw] = useState('');
    const [newPw2, setNewPw2] = useState('');
    const [sending, setSending] = useState(false);

    const remember = useCallback((to: RecoveryTarget | null) => { setRecoveryTarget(to); setTarget(to); }, []);

    /** يغادر المسارَ إلى شاشة الدخول. */
    const leaveReset = useCallback(() => {
        clearPasswordRecovery();
        setTarget(null); setIdentityProven(null);
        setResetCode(''); setNewPw(''); setNewPw2('');
        setMode('login');
    }, [setMode]);

    const askAgainText = t('انتهت جلسة الاستعادة. اكتب جوالك أو بريدك واضغط «نسيت كلمة المرور؟» لنرسل رسالةً جديدة.',
        'The reset session has ended. Enter your phone or email and tap "Forgot password?" to get a new message.');

    // العَلَمُ يوقف كلَّ تحويلٍ ما دام المستخدمُ هنا: التحقّقُ يفتح جلسةً قبل أن تُحفظ الكلمةُ الجديدة.
    useEffect(() => {
        if (mode !== 'reset') return;
        markPasswordRecovery();
        if (identityProven !== null) return;   // حُسم: طُلب رمزٌ أو أُثبتت الهويّة
        let alive = true;
        const settle = (live: boolean) => {
            if (!alive) return;
            if (live || target) { setIdentityProven(live); return; }
            // عَلَمٌ بلا جلسةٍ ولا رمزٍ مطلوب (رابطٌ لم يُفتح، أو طلبٌ من نسخةٍ أقدم): لا شيء يُحفظ به من هنا.
            leaveReset();
            customAlert(askAgainText);
        };
        supabase.auth.getSession().then(({ data }) => settle(!!data?.session)).catch(() => settle(false));
        return () => { alive = false; };
    }, [mode, identityProven]); // eslint-disable-line react-hooks/exhaustive-deps

    // خطٌّ ثانٍ للرابط بعد `utils/passwordRecovery.ts`. 🪤 والتحقّقُ من رمز البريد يُطلق الحدثَ نفسَه، وكذلك الرابطُ إن
    // فُتح في تبويبٍ آخر — وفي كلّها أُثبتت الهويّة.
    useEffect(() => {
        const { data: sub } = supabase.auth.onAuthStateChange((event) => {
            if (event !== 'PASSWORD_RECOVERY') return;
            markPasswordRecovery();
            setRecoveryTarget(null); setTarget(null);
            setIdentityProven(true);
            setMode('reset');
        });
        return () => { sub?.subscription?.unsubscribe?.(); };
    }, [setMode]);

    const request = async (to: ResetTo, again: boolean): Promise<void> => {
        if (loading) return;
        setLoading(true); setSending(true);
        try {
            const r = await captcha.spend(token => requestPasswordReset(to, token, again));
            if (r.masked) {
                markPasswordRecovery();
                remember({ ...to, masked: r.masked, proven: false });
                setIdentityProven(false);
                if (!r.already) setResetCode('');           // الرمزُ المكتوبُ أُلغي؛ وإن لم يُرسَل غيرُه فهو ما زال يعمل
                if (!again) { setNewPw(''); setNewPw2(''); }
                setMode('reset');
            }
            setLoading(false); setSending(false);           // قبل التنبيه: لا زرَّ يدور خلف رسالة
            await customAlert(t(...r.text));
        } finally { setLoading(false); setSending(false); }
    };

    /** «نسيت كلمة المرور؟» — وتاكي منصّةُ جوّالٍ أوّلاً، فالخانةُ تقبل الجوّالَ كما تقبل البريد (v14.00). */
    const handleForgotPassword = async (typedRaw: string): Promise<void> => {
        const typed = typedRaw.trim();
        const digits = normalizeArabicNumerals(typed).replace(/\D/g, '');
        if (!typed.includes('@') && digits.length >= 9) return request({ phone: digits, email: '' }, false);
        if (!typed) {
            await customAlert(t('اكتب جوالك أو بريدك الإلكتروني في الخانة أعلاه أوّلاً.', 'Enter your phone or email in the field above first.'));
            return;
        }
        if (!validationService.isValidEmail(typed)) {
            await customAlert(t('اكتب رقم جوالٍ كاملاً أو بريداً إلكترونياً صحيحاً لنرسل إليك رسالة الاستعادة.',
                'Enter a complete phone number or a valid email so we can send the reset message.'));
            return;
        }
        return request({ phone: '', email: typed }, false);
    };

    /** «إرسال رمز جديد» من داخل الشاشة — بلا رجوعٍ ولا لبس (v14.01). */
    const handleResendResetCode = async (): Promise<void> => {
        if (target) return request({ phone: target.phone, email: target.email }, true);
        leaveReset();
        await customAlert(askAgainText);
    };

    /** يحاول الحفظ. فارغٌ = حُفظت، وإلّا فما يُقال للمستخدم. */
    const save = async (): Promise<string> => {
        if (!pwIsStrong(newPw)) return t('كلمة المرور يجب أن تستوفي الشروط الخمسة كاملة.', 'The password must meet all five requirements.');
        if (newPw !== newPw2) return t('كلمتا المرور غير متطابقتين.', 'The two passwords do not match.');
        if (identityProven !== true) {
            const digits = normalizeArabicNumerals(resetCode).replace(/\D/g, '');
            if (digits.length !== 6) return t('أدخل الرمز المكوّن من ٦ أرقام من رسالة البريد.', 'Enter the 6-digit code from the email.');
            if (!target) { leaveReset(); return askAgainText; }
            const v = await verifyResetCode(target, digits);
            if (!v.ok) return t(...v.text);
            // الرمزُ لا يُقبل مرّتين ⇒ لا يُطلب ثانيةً إن رُفضت الكلمةُ بعده، ولا بعد إعادة تحميل.
            remember({ ...target, proven: true });
            setIdentityProven(true);
        }
        const failed = ['تعذّر تغيير كلمة المرور الآن — أعد المحاولة بعد قليل.', 'Could not change the password right now — please try again shortly.'] as const;
        let error: any;
        try {
            const r = await settledOrTimeout(supabase.auth.updateUser({ password: newPw }), SAVE_CAP_MS);
            if (!r) return t('⏳ تأخّر الخادم في الرد، فلم نتأكّد هل حُفظت كلمتك الجديدة. تحقّق من اتصالك ثمّ اضغط «حفظ كلمة المرور» مرّةً أخرى.',
                '⏳ The server took too long, so we could not confirm the new password was saved. Check your connection, then tap "Save password" again.');
            error = r.error;
        } catch (e) { error = e; }
        if (!error) return '';
        if (error.name !== 'AuthSessionMissingError') return accountErrorText(error, !isRTL, failed);
        // الجلسةُ التي فتحها الرمزُ أو الرابطُ انتهت ⇒ الهويّةُ لم تعد مُثبَتة.
        if (!target) { leaveReset(); return askAgainText; }
        remember({ ...target, proven: false });
        setIdentityProven(false); setResetCode('');
        return t('انتهت صلاحية التحقّق من هويتك. اضغط «إرسال رمز جديد» بالأسفل، ثمّ احفظ كلمتك بالرمز الجديد.',
            'Your verification has expired. Tap "Send a new code" below, then save your password with the new code.');
    };

    const handleSetNewPassword = async (): Promise<void> => {
        if (loading) return;   // نقرتان سريعتان كانتا تُطلقان نداءين متسابقين
        setLoading(true);
        let problem: string;
        try { problem = await save(); } finally { setLoading(false); }
        if (problem) { await customAlert(problem); return; }
        clearPasswordRecovery();
        setTarget(null); setResetCode(''); setNewPw(''); setNewPw2('');
        onSaved();
        await customAlert(t('✅ تم تغيير كلمة المرور. يمكنك استخدامها الآن.', '✅ Password changed. You can use it now.'));
    };

    return {
        identityProven, sentTo: target?.masked || '', sending,
        resetCode, setResetCode, newPw, setNewPw, newPw2, setNewPw2,
        handleForgotPassword, handleResendResetCode, handleSetNewPassword, leaveReset,
    };
};
