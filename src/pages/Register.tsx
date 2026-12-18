import React, { useState, useEffect, useRef, useCallback } from 'react';
import { returnTo } from '../utils/returnTo';
import { LEGAL_VERSION } from '../data/legalVersion';
import { useHistory } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { validationService } from '../services/validationService';
import { authService, MIN_AGE } from '../services/authService';
import { supabase } from '../services/supabaseClient';
import { normalizeArabicNumerals, maskEmail } from '../utils/helpers';
import { watchSlow } from '../utils/stuckGuard';
import { isTelegramMiniApp, loginViaTelegram } from '../services/telegramMiniApp';
import TurnstileWidget, { preloadTurnstile } from '../components/TurnstileWidget';
import SignupDemographics, { type Gender, type AgeBand } from '../components/auth/SignupDemographics';
preloadTurnstile(); // v16.33 — جذرُ حزمة التسجيل: يُسخَّن سكربتُ التحقّق والمستخدمُ ما زال على شاشة البداية (السببُ المقيس في `TurnstileWidget.tsx`).
import PasswordField, { pwIsStrong, pwChecks } from '../components/PasswordField';
import { isPasswordRecovery, markPasswordRecovery, clearPasswordRecovery } from '../utils/passwordRecovery'; import { useBandSurface } from '../utils/statusBand';

const Register: React.FC = () => {
    const history = useHistory(); const bandRef = useBandSurface();   // v17.30 — لوحُ شريط الحالة يرسم خلفيّةَ الشاشة
    const { language, setLanguage, customAlert, user, platformSettings } = useApp();
    const oauthGoogleEnabled = platformSettings.oauthGoogleEnabled;
    const oauthAppleEnabled = platformSettings.oauthAppleEnabled;
    const anyOAuthEnabled = oauthGoogleEnabled || oauthAppleEnabled;

    // Wrap the OAuth helpers so a "provider not enabled" or any other
    // misconfiguration surfaces as a friendly Arabic dialog instead of
    // navigating the user to the raw supabase.co JSON error page (which
    // is what produced the "اختفى زر أبل بعد محاولة جوجل" complaint).
    const handleOAuthClick = useCallback(async (provider: 'google' | 'apple') => {
        try {
            const fn = provider === 'google' ? authService.signInWithGoogle : authService.signInWithApple;
            const result = await fn();
            if (result?.error) {
                const msg = String(result.error.message || result.error).toLowerCase();
                if (msg.includes('not enabled') || msg.includes('unsupported')) {
                    await customAlert(language === 'ar'
                        ? `⚠️ تسجيل الدخول عبر ${provider === 'google' ? 'Google' : 'Apple'} غير مفعّل حالياً. استخدم البريد وكلمة المرور.`
                        : `⚠️ Sign-in with ${provider === 'google' ? 'Google' : 'Apple'} is not enabled yet. Please use email + password.`
                    );
                } else {
                    await customAlert(language === 'ar'
                        ? `⚠️ تعذر تسجيل الدخول: ${result.error.message || 'حاول مرة أخرى'}`
                        : `⚠️ Sign-in failed: ${result.error.message || 'try again'}`
                    );
                }
            }
            // No success branch — Supabase redirects the browser to the
            // provider, then back to / with an access_token hash. The AuthRedirector handles the rest.
        } catch (e: any) {
            await customAlert(language === 'ar'
                ? `⚠️ حدث خطأ: ${e?.message || 'حاول مرة أخرى'}`
                : `⚠️ Error: ${e?.message || 'try again'}`
            );
        }
    }, [customAlert, language]);

    // EXPLICIT "create a new account via Telegram" — only fires when the user
    // taps the Telegram-only quick button on the landing screen. This is the
    // opt-in replacement for the old silent auto-create (the forced-new-account
    // bug). On success the auth listener + AuthRedirector route the user
    // (to /profile?tglink=1 when linking from the bot, else to home). v11.71
    const inTelegram = isTelegramMiniApp();
    // Did the user arrive from the bot's "link my account" button (/register?tglink=1)?
    // If so the landing must make the LOGIN-vs-NEW choice explicit and steer an
    // existing-account owner to «تسجيل الدخول» (the auto-create button was what made
    // people feel forced into a brand-new account). v11.72
    const wantsTgLink = React.useMemo(() => {
        try { return sessionStorage.getItem('taki_tglink') === '1' || new URLSearchParams(window.location.search).get('tglink') === '1'; }
        catch { return false; }
    }, []);
    const handleTelegramQuickStart = useCallback(async () => {
        try {
            const ok = await loginViaTelegram();
            // v14.19 — هذا المسار كان يُنشئ حساباً **بلا أي أثر موافقة**: لا
            // إصدار ولا وقت ولا إقرار سنّ. النصّ فوق الزرّ يذكر الشروط،
            // فالإقرار قائم ويجب أن يُسجَّل مثله في مسار البريد تماماً.
            // v15.80 — ومن كاتبٍ واحدٍ يُثبت كتابته بقراءة، ولا يُبتلع فشلُه:
            // بوّابةُ الموافقة تُعيد السؤالَ عند الفتحة القادمة فيُستعاد.
            if (ok) {
                const rec = await authService.recordConsent(TERMS_VERSION);
                if (!rec.ok) await customAlert(language === 'ar'
                    ? '⚠️ لم نتمكّن من حفظ موافقتك على الوثائق القانونية — سنطلبها مرّةً أخرى عند فتح التطبيق.'
                    : '⚠️ We could not save your legal consent — we will ask again next time you open the app.');
            }
            if (!ok) {
                await customAlert(language === 'ar'
                    ? '⚠️ تعذّر إنشاء حساب عبر تيليجرام، حاول مجدداً أو سجّل بالبريد.'
                    : '⚠️ Could not create a Telegram account, try again or use email.');
            }
        } catch {
            await customAlert(language === 'ar' ? '⚠️ حدث خطأ، حاول لاحقاً.' : '⚠️ Something went wrong, try again later.');
        }
    }, [customAlert, language]);

    // UI Flow States v13.99 — 'reset' = شاشة تعيين كلمة مرور جديدة. كانت ناقصة تماماً: رابط
    // الاستعادة يُدخل المستخدم للموقع بجلسة استعادة **ولا يطلب منه كلمة مرور
    // جديدة إطلاقاً**، والرمز ذو الستّ خانات في البريد لم يكن له مكان يُدخل فيه.
    // v14.03 — الوضع الابتدائي يُحسم **عند أول تركيب** من الحالة المخزَّنة، لا
    // من حدث قد يكون وقع قبل أن نُركَّب. هذا ما يجعل رابط البريد يفتح شاشة
    // التعيين يقيناً بدل أن يمرّ المستخدم إلى الرئيسية.
    const [mode, setMode] = useState<'landing' | 'login' | 'type' | 'form' | 'verify' | 'reset'>(
        () => (isPasswordRecovery() ? 'reset' : 'landing'));
    const [newPw, setNewPw] = useState(''); const [newPw2, setNewPw2] = useState('');
    const [resetCode, setResetCode] = useState('');
    /**
     * v14.04 — 🔴 السؤال الوحيد الذي يحدّد ظهور حقل الرمز هو **«هل الهوية
     * مُثبَتة الآن؟»** لا «هل جاء من رابط؟».
     *
     * كان الاسم `resetViaLink` ويُهيّأ من العَلَم المخزَّن، فمن زار الرابط مرّة
     * ثم عاد لاحقاً ليطلب رمزاً من الموقع وجد الشاشة **بلا حقل رمز** ولا يفهم
     * لماذا («أشعر أن الصفحتين مختلفتان» — بلاغ ناصر). والصحيح أن الجواب
     * **واقعةٌ تُقاس**: هل توجد جلسة استعادة الآن؟ إن وُجدت فالهوية مُثبَتة
     * ولا رمز مطلوباً مهما كان طريق الوصول، وإلا فالرمز مطلوب.
     * `null` = لم نفحص بعد، فنعرض انتظاراً بدل حقلٍ قد يكون خاطئاً.
     */
    const [identityProven, setIdentityProven] = useState<boolean | null>(null);
    /** البريد الذي أُرسل إليه الرمز فعلاً — قد يكون محلولاً من رقم الجوال. */
    const [resetEmail, setResetEmail] = useState('');
    const [resetPhone, setResetPhone] = useState('');      // v15.91 — للخادم
    const [resetMasked, setResetMasked] = useState('');    // v15.91 — للعرض وحده
    const [userType, setUserType] = useState<'buyer' | 'seller' | ''>('');
    // Form States
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [email, setEmail] = useState('');
    // v13.40 (security): the id signUp() returned for the account awaiting
    // verification. cancel_unverified_signup now requires it as proof that we
    // are the ones who created this signup — an email alone used to be enough
    // for anybody to delete anybody else's pending registration.
    const [pendingUserId, setPendingUserId] = useState('');
    // v13.52 — Turnstile proof-of-human, handed to signUp. Empty until the
    // visitor clears the check (or after it expires and needs redoing).
    const [captchaToken, setCaptchaToken] = useState('');
    // v13.96 — رمز Turnstile يُستهلك مرة واحدة. بعد أي محاولة فاشلة نطلب
    // تحدّياً جديداً، وإلا فشلت المحاولة التالية بخطأ «كابتشا» مضلّل.
    const [captchaNonce, setCaptchaNonce] = useState(0);
    const renewCaptcha = React.useCallback(() => {
        setCaptchaToken('');
        setCaptchaNonce(n => n + 1);
    }, []);
    const [password, setPassword] = useState('');
    const [shopName, setShopName] = useState('');
    const [code, setCode] = useState('');
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [emailError, setEmailError] = useState(''); const [phoneError, setPhoneError] = useState('');
    const [emailChecking, setEmailChecking] = useState(false); const [phoneChecking, setPhoneChecking] = useState(false);
    const [emailSuccess, setEmailSuccess] = useState(false); const [phoneSuccess, setPhoneSuccess] = useState(false);
    const [resending, setResending] = useState(false);
    // v11.2 — explicit consent to terms+privacy+refund is now a hard
    // prerequisite for signup. The checkbox below records consent and
    // disables submission until ticked. After auth completes, record_user_consent
    // RPC writes the timestamp + IP + user-agent for legal evidence.
    const [acceptedLegal, setAcceptedLegal] = useState(false);
    // v14.19 — الإصدار يطابق تاريخ آخر تحديث للوثائق الثلاث. 🪤 كان '2026-05-20'
    // ولا يقابله تاريخُ أي صفحة، فما كان الأثر المحفوظ يدلّ على نصٍّ بعينه.
    const TERMS_VERSION = LEGAL_VERSION;
    // v15.80 — و`MIN_AGE` صار مستورداً من `authService`: كاتبُ الإقرار يملك
    // قيمتَه، وبوّابةُ الموافقة تحتاج نفسَ الرقم فلا يُكتب مرّتين.
    // v12.30 — «من أين سمعت عن تاكي؟» (اختياري) + رمز دعوة المتجر من الرابط.
    // ?ref=CODE يُلتقط فور فتح الصفحة ويثبت في sessionStorage حتى لو تنقّل
    // المستخدم بين الشاشات قبل إكمال التسجيل — فلا يفقد المتجر إحالته.
    const [heardFrom, setHeardFrom] = useState(''); const [gender, setGender] = useState<Gender | ''>(''); const [ageBand, setAgeBand] = useState<AgeBand | ''>('');  // v16.39 — سؤالا الجنس والفئة العمرية (اختياريان)
    const [heardStoreName, setHeardStoreName] = useState('');
    const [refCode] = useState<string>(() => {
        try {
            const fromUrl = new URLSearchParams(window.location.search).get('ref');
            if (fromUrl && fromUrl.trim()) {
                const clean = fromUrl.trim().toUpperCase().slice(0, 12);
                sessionStorage.setItem('taki_ref', clean);
                return clean;
            }
            return sessionStorage.getItem('taki_ref') || '';
        } catch { return ''; }
    });
    const emailDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const phoneDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Auto-redirect if the user is suddenly verified while on verify screen
    React.useEffect(() => {
        if (mode === 'verify' && user) {
            customAlert(language === 'ar' ? '✅ تم التحقق بنجاح!' : '✅ Verified successfully!');
            history.push(userType === 'seller' ? '/seller' : '/');
        }
    }, [user, mode, userType, history, language, customAlert]);

    // Force the page background to match the register gradient. Otherwise
    // iOS Safari's rubber-band overscroll exposes the light --body-bg
    // (#f1f5f9) below the navy container, producing a jarring white strip
    // on every pull. Restore on unmount so the rest of the app keeps its normal --body-bg.
    React.useEffect(() => {
        const prevHtmlBg = document.documentElement.style.background;
        const prevBodyBg = document.body.style.background;
        document.documentElement.style.background = '#050a18';
        document.body.style.background = '#050a18';
        return () => {
            document.documentElement.style.background = prevHtmlBg;
            document.body.style.background = prevBodyBg;
        };
    }, []);

    // 🔴 v15.89 — حُذف «الدخولُ التلقائيّ عبر الأجهزة»: كان `setInterval` كلَّ
    //    ٣ ثوانٍ ينادي `signInWithPassword(…, 'email')` **بلا رمز كابتشا**،
    //    وكابتشا GoTrue تحرس `/token` منذ v13.96 — فكلُّ نداءٍ منه يعود
    //    `captcha_failed`. أي أنه **ميّتٌ منذ إصدارين عشرَ**، وثمنُه ليس صفراً:
    //    ٢٠ محاولةَ دخولٍ فاشلةً في الدقيقة من عنوان المستخدم، تصل ٢٠٠ في
    // العشر دقائق التي تنتظرها هذه الشاشة — فتستهلك حدَّ محاولاته عند GoTrue قبل أن يدخل دخولَه الحقيقيّ.
    //    والمستخدمُ يؤكّد اليومَ برابط البريد أو برمز الستّة أرقام، وكلاهما قائم.

    // Password Validation Standards v14.01 — مصدر واحد للشروط: نفس دالة PasswordField المطابقة للخادم.
    // كانت هنا نسخة ثانية من التعبير النمطي، ونسختان تتباعدان مع أول تعديل.
    const pwCriteria = pwChecks(password);
    const strengthScore = Object.values(pwCriteria).filter(Boolean).length;
    const isPasswordValid = strengthScore === 5;

    const isRTL = language === 'ar';
    const t = useCallback((ar: string, en: string) => (isRTL ? ar : en), [isRTL]);

    // ⏰ 10-MINUTE VERIFICATION TIMEOUT If the user doesn't verify (link or code) within 10 minutes, the
    // unconfirmed auth.users row is deleted server-side and they are sent back to the landing screen.
    React.useEffect(() => {
        if (mode !== 'verify' || !email) return;
        const timeoutId = setTimeout(async () => {
            await authService.cancelUnverifiedSignup(email, pendingUserId);
            await customAlert(t(
                '⏰ انتهت مهلة التحقق (10 دقائق). تم إلغاء التسجيل، يرجى البدء من جديد.',
                '⏰ Verification timeout (10 min). Registration cancelled, please start again.'
            ));
            setEmail('');
            setPassword('');
            setName('');
            setPhone('');
            setShopName('');
            setCode('');
            setPendingUserId('');
            setMode('landing');
        }, 10 * 60 * 1000);
        return () => clearTimeout(timeoutId);
    }, [mode, email, pendingUserId, customAlert, t]);

    // v13.99 — Supabase يُطلق PASSWORD_RECOVERY حين يفتح المستخدم رابط
    // الاستعادة (يُنشئ جلسة استعادة). قبل هذا لم يكن أحد يستمع، فكان المستخدم
    // يجد نفسه داخل الموقع بلا أن يُطلب منه شيء — والغرض من الرابط لم يتحقّق.
    // دخول وضع التعيين من داخل التطبيق (طلب الرمز) يرفع العَلَم أيضاً، فيتوقّف
    // المُحوِّل عن سحب المستخدم بمجرد أن يُنشئ التحقّقُ جلسةً قبل حفظ الكلمة.
    useEffect(() => {
        if (mode !== 'reset') return;
        markPasswordRecovery();
        let alive = true;
        // نقيس الواقع: جلسةٌ حيّة = هوية مُثبَتة (جاءت من الرابط أو من رمز
        // تحقّقنا منه للتوّ). فالشاشة واحدة والقاعدة واحدة لكل الطرق.
        // يقيس مرّة واحدة عند الدخول، ولا يدهس قراراً صريحاً اتُّخذ قبله
        // (طلبُ رمز = false مقصودة، ونجاحُ تحقّق = true مقصودة).
        supabase.auth.getSession()
            .then(({ data }) => { if (alive) setIdentityProven(prev => prev === null ? !!data?.session : prev); })
            .catch(() => { if (alive) setIdentityProven(prev => prev === null ? false : prev); });
        return () => { alive = false; };
    }, [mode]);

    useEffect(() => {
        const { data: sub } = supabase.auth.onAuthStateChange((event) => {
            // خطّ ثانٍ لا أساسي: لو وصل الحدث في الوقت المناسب فبها، ولو فات
            // فالوحدة اليقينية أعلاه قد فتحت الشاشة أصلاً.
            if (event === 'PASSWORD_RECOVERY') {
                markPasswordRecovery();
                setIdentityProven(true);
                setNewPw(''); setNewPw2('');
                setMode('reset');
            }
        });
        return () => { sub?.subscription?.unsubscribe?.(); };
    }, []);

    /** يُخفي أغلب البريد: كشفه لمن يعرف رقم جوال فقط تسريبُ هوية. */

    /** إعادة إرسال رمز الاستعادة من داخل شاشة التعيين — بلا رجوع ولا لبس. */
    const handleResendResetCode = async () => {
        if (resetPhone) {                   // v15.91 — الخادمُ يُعيد الإرسال بالجوّال
            setLoading(true);
            const r = await authService.recoverByPhone(resetPhone, captchaToken, `${window.location.origin}/register`);
            setLoading(false); renewCaptcha();
            if (r.masked) { setResetCode(''); setIdentityProven(false); }
            await customAlert(t(r.ar || '📧 أرسلنا رمزاً جديداً.', r.en || '📧 A new code was sent.'));
            return;
        }
        const target = (resetEmail || email).trim();
        if (!target.includes('@')) {
            await customAlert(t('ارجع لتسجيل الدخول واطلب الاستعادة من جديد.',
                                'Go back to sign in and request the reset again.'));
            return;
        }
        setLoading(true);
        let err: any = null;
        try {
            ({ error: err } = await authService.resetPassword(target, captchaToken));
        } catch (e: any) { err = e; }
        finally { setLoading(false); renewCaptcha(); }
        if (err) {
            const low = String(err.message || '').toLowerCase();
            await customAlert(low.includes('captcha')
                ? t('🤖 انتهت صلاحية التحقّق من أنك لست روبوتاً. انتظر علامة الصح ثم أعد المحاولة.',
                    '🤖 The human check expired. Wait for the green tick, then try again.')
                : t(`تعذّر إرسال رمز جديد: ${err.message}`, `Could not send a new code: ${err.message}`));
            return;
        }
        setResetCode('');
        setIdentityProven(false);   // طلبَ رمزاً ⇒ يُعرض حقله
        await customAlert(t('📧 أرسلنا رمزاً جديداً. استعمل الأحدث — الرموز السابقة أُلغيت.',
                            '📧 A new code was sent. Use the newest one — earlier codes are now void.'));
    };

    /**
     * v14.04 — رسائل الخادم مترجمة كلها. قِيست على جدة بالتجربة:
     *   same_password · weak_password(مسرَّبة) · weak_password(ناقصة شرطاً)
     *   · weak_password(أقصر من ٨).
     * بلاغ ناصر: «ظهر أنه مسرَّب والأصحّ أنه مستخدم سابقاً» — والسببان
     * مختلفان فعلاً، وGoTrue يفحص القوة قبل المقارنة بالقديمة، فكلمةٌ قديمة
     * **ومسرَّبة** تُردّ برسالة التسريب. الآن لكلٍّ رسالته الصحيحة.
     */
    const explainPwError = (raw: string): string => {
        const low = raw.toLowerCase();
        if (low.includes('different from the old password') || low.includes('same_password')) {
            return t('🔁 هذه كلمة مرورك الحالية. اختر كلمة مرور جديدة مختلفة عنها.',
                     '🔁 That is your current password. Choose a different one.');
        }
        if (low.includes('known to be weak') || low.includes('pwned') || low.includes('easy to guess')) {
            return t('🔓 كلمة المرور هذه ظهرت في تسريبات معروفة على الإنترنت. اختر كلمة مرور أخرى.',
                     '🔓 This password appeared in known data breaches. Choose a different one.');
        }
        if (low.includes('at least one character of each') || low.includes('at least 8 characters')) {
            return t('كلمة المرور لا تستوفي الشروط الخمسة — راجع القائمة أسفل الحقل.',
                     'The password misses one of the five requirements — see the checklist below.');
        }
        if (low.includes('captcha')) {
            return t('🤖 انتهت صلاحية التحقّق من أنك لست روبوتاً. أعد المحاولة.',
                     '🤖 The human check expired. Try again.');
        }
        if (low.includes('rate limit') || low.includes('too many')) {
            return t('⏳ محاولات كثيرة — انتظر دقيقة ثم أعد المحاولة.',
                     '⏳ Too many attempts — wait a minute and try again.');
        }
        return t(`تعذّر تغيير كلمة المرور: ${raw}`, `Could not change password: ${raw}`);
    };

    /** يمنع أي نداء من تعليق الشاشة للأبد (بلاغ ناصر: «علّق الصفحة»). */
    const withTimeout = <T,>(pr: PromiseLike<T>, ms = 20000): Promise<T> =>
        Promise.race([
            Promise.resolve(pr),
            new Promise<T>((_, rej) => setTimeout(() => rej(new Error('TAKI_TIMEOUT')), ms)),
        ]);

    const handleSetNewPassword = async () => {
        if (loading) return;   // نقرتان سريعتان كانتا تُطلقان نداءين متسابقين
        if (!pwIsStrong(newPw)) {
            await customAlert(t('كلمة المرور يجب أن تستوفي الشروط الخمسة كاملة.',
                                'The password must meet all five requirements.'));
            return;
        }
        if (newPw !== newPw2) {
            await customAlert(t('كلمتا المرور غير متطابقتين.', 'The two passwords do not match.'));
            return;
        }

        setLoading(true);
        try {
            // مسار الرمز — يُسلك فقط حين لا تكون الهوية مُثبَتة بعد.
            if (identityProven !== true) {
                const code = normalizeArabicNumerals(resetCode).replace(/\D/g, '');
                if (code.length !== 6) {
                    await customAlert(t('أدخل الرمز المكوّن من ٦ أرقام من رسالة البريد.',
                                        'Enter the 6-digit code from the email.'));
                    return;
                }
                if (resetPhone) {   // v15.91 — الخادمُ يحسم البريدَ ويتحقّق ويُعيد الجلسة
                    const v = await withTimeout(authService.verifyResetByPhone(resetPhone, code, captchaToken));
                    if (!v.ok) { await customAlert(t(v.ar, v.en)); return; }
                } else {
                const { error: vErr } = await withTimeout(supabase.auth.verifyOtp({
                    email: (resetEmail || email).trim(), token: code, type: 'recovery',
                }));
                if (vErr) {
                    await customAlert(t('⚠️ الرمز غير صحيح أو انتهت صلاحيته. اضغط «إرسال رمز جديد» بالأسفل.',
                                        '⚠️ The code is wrong or expired. Tap "Send a new code" below.'));
                    return;
                }
                }
                // الرمز يُستهلك بنجاح التحقّق ⇒ الهوية صارت مُثبَتة. فلو رفض
                // الخادمُ كلمةَ المرور بعدها لا نطالبه برمزٍ لم يعد يملكه.
                setIdentityProven(true);
            }

            const { error } = await withTimeout(supabase.auth.updateUser({ password: newPw }));
            if (error) {
                await customAlert(explainPwError(String(error.message || '')));
                return;
            }

            setNewPw(''); setNewPw2(''); setResetCode('');
            clearPasswordRecovery();
            // v14.05 (بلاغ ناصر: «المفروض يتحدّث مباشرة في الموقع»):
            // ننتقل **أولاً** ثم نُظهر التنبيه. كان الانتقال ينتظر إغلاق
            // التنبيه، فمن تركه مفتوحاً بقي على شاشة التعيين وظنّ أن شيئاً لم يحدث — ولو حدّث الصفحة عادت تطلب رمزاً.
            history.replace('/');
            customAlert(t('✅ تم تغيير كلمة المرور. يمكنك استخدامها الآن.',
                          '✅ Password changed. You can use it now.'));
        } catch (e: any) {
            const msg = String(e?.message || '');
            await customAlert(msg === 'TAKI_TIMEOUT'
                ? t('⌛️ تأخّر الخادم في الرد. تحقّق من اتصالك ثم أعد المحاولة — لم يتغيّر شيء.',
                    '⌛️ The server took too long. Check your connection and try again — nothing changed.')
                : explainPwError(msg));
        } finally {
            // 🔴 في finally لا في كل مسار على حدة: نسيان واحدٍ منها هو ما ترك الزرّ يدور بلا نهاية في بلاغ ناصر.
            setLoading(false);
        }
    };

    const handleForgotPassword = async () => {
        let trimmedEmail = email.trim();

        // v14.00 — تاكي منصّة **جوال أولاً**، فأغلب من يضغط «نسيت كلمة المرور»
        // يكون قد كتب جواله في الخانة. كان يُقابَل بـ«أدخل بريداً صحيحاً» بلا
        // بديل — طريقٌ مسدود لمن لا يذكر بريده أصلاً. نحلّ الرقم إلى بريده أولاً.
        const digits = normalizeArabicNumerals(trimmedEmail).replace(/\D/g, '');
        if (!trimmedEmail.includes('@') && digits.length >= 9) {
            setLoading(true);
            // 🔴 v15.91 — الخادمُ يحسم البريدَ ويُرسل الرسالة؛ ولا يعود هنا إلّا
            //    بريدٌ **مُقنَّع**. والارتدادُ داخلها حين لا يُجيب الخادم.
            const rec = await authService.recoverByPhone(digits, captchaToken, `${window.location.origin}/register`);
            setLoading(false);
            if (rec.ar) await customAlert(t(rec.ar, rec.en));
            if (rec.stop) {                           // الخادمُ أرسلها — ولا تُرسَل مرّتين
                if (!rec.masked) return;              // لا حساب · كابتشا
                setResetCode(''); setNewPw(''); setNewPw2(''); setResetEmail('');
                setResetPhone(digits); setResetMasked(rec.masked); setIdentityProven(false); setMode('reset');
                return;
            }
            trimmedEmail = rec.email || trimmedEmail;
        }

        if (!trimmedEmail) {
            await customAlert(t(
                'يرجى كتابة بريدك الإلكتروني في خانة الإيميل أعلاه أولاً',
                'Please enter your email in the field above first'
            ));
            return;
        }
        if (!validationService.isValidEmail(trimmedEmail)) {
            await customAlert(t(
                'يجب إدخال بريد إلكتروني صحيح لإرسال رابط استعادة كلمة المرور',
                'A valid email is required to send the password reset link'
            ));
            return;
        }

        setLoading(true);
        // v12.76 — أي استثناء (انقطاع شبكة) كان يترك الزر يدور للأبد
        let error: any = null;
        try {
            ({ error } = await authService.resetPassword(trimmedEmail, captchaToken));
        } catch (e: any) {
            error = e;
        } finally {
            setLoading(false);
            renewCaptcha();   // أُنفق الرمز سواء نجح الطلب أو فشل
        }

        if (error) {
            await customAlert(t(
                `تعذر إرسال رابط الاستعادة: ${error.message}`,
                `Could not send reset link: ${error.message}`
            ));
            return;
        }

        // 🔴 v14.02 (بلاغ ناصر): كان يعرض البريد **كاملاً**. من يعرف رقم جوال
        // فقط كان يستطيع كشف بريد صاحبه — تعدادُ حسابات صريح. يُقنَّع دائماً،
        // ولو كتب المستخدم البريد بنفسه: الشاشة قد يراها غيره.
        await customAlert(t(
            `📧 أرسلنا رسالة إلى ${maskEmail(trimmedEmail)} فيها رابط ورمز من ٦ أرقام. افتح الرابط، أو أدخل الرمز في الشاشة التالية.`,
            `📧 We sent an email to ${maskEmail(trimmedEmail)} with a link and a 6-digit code. Open the link, or enter the code on the next screen.`
        ));
        // v13.99 — الرسالة تعرض رمزاً من ٦ أرقام، ولم يكن له مكان يُدخل فيه
        // إطلاقاً. الآن ننقل المستخدم لشاشة تُدخله وتضبط كلمة المرور الجديدة.
        setResetCode(''); setNewPw(''); setNewPw2('');
        setResetEmail(trimmedEmail);   // قد يكون محلولاً من الجوال
        // v14.05 — من طلب رمزاً **يريد مسار الرمز**. كان الفحص التلقائي يجد
        // جلسةً باقية من زيارة رابطٍ سابقة فيُخفي حقل الرمز، فيجد المستخدم
        // رمزاً في بريده بلا مكان يُدخله فيه (بلاغ ناصر). نيّتُه الصريحة
        // تسبق ما نقيسه: نُصفّر الإثبات فيظهر الحقل الذي طلبه.
        setIdentityProven(false);
        setMode('reset');
    };

    const handleLoginSubmit = async () => {
        if (!password) {
            await customAlert(t('الرجاء إدخال كلمة المرور', 'Please enter your password'));
            return;
        }

        const hasArabic = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(email);
        if (hasArabic) {
            setEmailError(t('⚠️ يرجى استخدام أحرف إنجليزية فقط (لا يسمح بالحروف العربية)', '⚠️ Please use English letters only'));
            return;
        }

        const trimmedEmail = email.trim();
        const normalizedIdentifier = normalizeArabicNumerals(trimmedEmail).replace(/\s/g, '');
        const isPhone = /^[0-9]+$/.test(normalizedIdentifier) && normalizedIdentifier.length >= 9;
        const type = isPhone ? 'phone' : 'email';

        setLoading(true);
        // Safety net: if signInWithPassword stalls (network or RPC hang), don't
        // leave the button stuck on "جاري المعالجة" forever — surface a
        // timeout after 10s so the user can retry. The login path now races
        // RPC + dummy-email in parallel so this should rarely fire.
        let timedOut = false;
        const timeoutHandle = setTimeout(() => {
            if (authService.isAuthenticated()) { timedOut = true; setLoading(false); return; }  // لا «شبكةٌ بطيئة» لمن دخل — services/authGate.ts
            timedOut = true; setLoading(false);
            // 🔴 v15.89 — تُجدَّد الكابتشا: الطلبُ المعلّق قد يكون أنفق الرمز،
            //    فالمحاولةُ التالية تفشل بسبب مهلتِنا لا بسبب المستخدم.
            renewCaptcha();
            customAlert(t(
                '⚠️ الشبكة بطيئة جداً. تأكد من الإنترنت وحاول مرة أخرى.',
                '⚠️ Network is too slow. Check your internet and try again.'
            ));
        }, 10000);

        try {
            const result = await authService.signInWithPassword(normalizedIdentifier, password, type, captchaToken);
            // 🔴 v15.89 — ونجاحٌ متأخّرٌ **لا يُرمى**: الجلسةُ أُثبتت، وتركُه على
            //    شاشة الدخول وهو داخلٌ هو عينُ «ماني مسجّل». الفشلُ وحده يُهمَل.
            if (timedOut && (result?.error || !result?.data?.user)) return;
            const error = result?.error;

            // ALWAYS clear the loading state before awaiting any modal — that
            // way the button reads "Sign In" again the moment the alert appears, never sticking on "Processing…".
            clearTimeout(timeoutHandle);
            setLoading(false);

            if (error) {
                renewCaptcha();   // الرمز أُنفق — المحاولة التالية تحتاج تحدّياً جديداً
                let msg = typeof error === 'string' ? error : (error.message || 'بيانات الدخول غير صحيحة');
                if (msg.toLowerCase().includes('captcha')) {
                    await customAlert(t(
                        '🤖 انتهت صلاحية التحقّق من أنك لست روبوتاً. انتظر ظهور علامة الصح ثم أعد المحاولة.',
                        '🤖 The human check expired. Wait for the green tick, then try again.'));
                    return;
                }
                if (msg.toLowerCase().includes('invalid login credentials')) {
                    msg = 'كلمة المرور أو البريد/الجوال غير صحيح، يرجى المحاولة مرة أخرى.';
                }
                await customAlert(t(`⚠️ خطأ في الدخول: ${msg}`, `⚠️ Login Error: ${msg}`));
            } else if (!result?.data?.user) {
                await customAlert(t(`⚠️ تعذر تسجيل الدخول، يرجى التأكد من صحة البيانات.`, `⚠️ Unable to login, please check your credentials.`));
            } else {
                // Belt-and-suspenders redirect — the AuthRedirector fires on the
                // user state change, but if anything delays that (rare), we
                // still get the user off /register immediately.
                const meta = result.data.user.user_metadata || {};
                // v14.28 — هذا التحويل يسابق AuthRedirector. لو أخذ هو الرئيسية
                // وأخذ الآخر وجهة العودة لتقافزت الشاشة بين اثنتين. فليقرأ
                // كلاهما من نفس المصدر: أوّلُ من يقرأ يستهلكه والثاني لا يجد شيئاً.
                const back = returnTo.take();
                const dest = back
                           ? back
                           : meta.user_type === 'admin' ? '/admin'
                           : meta.user_type === 'seller' ? '/seller'
                           : '/';
                history.replace(dest);
            }
        } catch (error: any) {
            clearTimeout(timeoutHandle);
            setLoading(false);
            if (timedOut) return;
            const msg = error?.message || (typeof error === 'string' ? error : 'حاول مجدداً');
            await customAlert(t(`⚠️ حدث خطأ غير متوقع: ${msg}`, `⚠️ Unexpected error: ${msg}`));
        }
    };

    const handleProceedToVerify = async () => {
        try {
            setEmailError('');
            setPhoneError('');

            const emailHasArabic = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(email);
            if (emailHasArabic) {
                setEmailError(t('الايميل غير صحيح', 'Invalid email'));
                return;
            }

            const trimmedEmail = email.trim();
            if (!trimmedEmail || !validationService.isValidEmail(trimmedEmail)) {
                setEmailError(t('الايميل غير صحيح', 'Invalid email'));
                return;
            }

            const phoneHasArabicOrLetters = /[^\d]/.test(phone);
            if (phoneHasArabicOrLetters) {
                setPhoneError(t('الجوال غير صحيح', 'Invalid phone'));
                return;
            }

            const normalizedPhone = normalizeArabicNumerals(phone).replace(/\D/g, '');
            if (!normalizedPhone || !validationService.isValidPhone(normalizedPhone)) {
                setPhoneError(t('الجوال غير صحيح', 'Invalid phone'));
                return;
            }

            if (userType === 'seller' && !shopName.trim()) {
                await customAlert(t('يرجى إدخال اسم المحل بشكل صحيح', 'Please enter the shop name correctly'));
                return;
            }
            if (password.length < 6) {
                await customAlert(t('يجب أن تتكون كلمة المرور من 6 أحرف على الأقل', 'Password must be at least 6 characters'));
                return;
            }
            if (!isPasswordValid) {
                await customAlert(t('يرجى التأكد من استيفاء جميع شروط قوة كلمة المرور', 'Please ensure all password strength requirements are met'));
                return;
            }

            setLoading(true);

            // Attempt DB checks if possible
            // 🪤 وتُسابَق هذه أيضاً: تعلُّقُها يحبس الزرَّ قبل أن يبدأ التسجيل.
            try {
                const isEmailUsed = await withTimeout(authService.checkEmailExists(trimmedEmail), 8000);
                if (isEmailUsed) {
                    setLoading(false);
                    setEmailError(t('الايميل مسجل مسبقا', 'Email is already registered'));
                    return;
                }

                const isPhoneUsed = await withTimeout(authService.checkPhoneExists(normalizedPhone), 8000);
                if (isPhoneUsed) {
                    setLoading(false);
                    setPhoneError(t('الجوال مسجل مسبقا', 'Phone is already registered'));
                    return;
                }
            } catch (e) {
                // Silently ignore RLS or network errors during pre-checks
            }

            const userData = {
                name: validationService.sanitizeText(name, 50),
                phone: normalizedPhone,
                user_type: userType,
                shop: userType === 'seller' ? shopName : null,
                contact_phone: normalizedPhone,
                address: '',
                // v12.30 — referral attribution: the ?ref= code wins (resolved
                // server-side in handle_new_user); otherwise the manual answer.
                referral_source: refCode ? 'store' : (heardFrom || null),
                referral_source_detail: heardFrom === 'store' ? validationService.sanitizeText(heardStoreName, 80) : null,
                referred_by_code: refCode || null,
                // v13.92 — اللغة المختارة في الواجهة تُحفظ في بيانات الحساب،
                // فيصل بريد التأكيد بلغة المستخدم لا بالإنجليزية دائماً.
                lang: language,
                gender: gender || null, age_band: ageBand || null,  // v16.39 — اختياريان؛ قائمةُ السماح في `handle_new_user`
            };

            // 🔴 v17.09 — زرُّ التسجيل كان يبقى على «جاري المعالجة» إلى الأبد
            //    على اتّصالٍ لا يردّ — وهي شاشةُ مراجعِ أبل. والشرحُ كاملاً في
            //    `utils/stuckGuard.ts`. ونجاحٌ متأخّرٌ لا يُرمى، والرمزُ يُجدَّد.
            let signupTimedOut = false;
            const stopSignupWatch = watchSlow(20000, () => {
                signupTimedOut = true; setLoading(false); renewCaptcha();
                customAlert(t('⚠️ الشبكة بطيئة جداً. تأكد من الإنترنت وحاول مرة أخرى.',
                              '⚠️ Network is too slow. Check your internet and try again.'));
            });
            const response = await authService.signUpWithEmail(trimmedEmail, password, userData, captchaToken);
            stopSignupWatch();
            if (signupTimedOut && (!response || response.error)) return;

            setLoading(false);

            if (!response) {
                await customAlert(t('لم يتم تلقي استجابة من الخادم، يرجى المحاولة لاحقاً', 'No response from server, please try again later'));
                return;
            }

            if (response.error) {
                renewCaptcha();   // الرمز أُنفق — المحاولة التالية تحتاج تحدّياً جديداً
                const errorStr = String(response.error.message || response.error).toLowerCase();

                if (errorStr.includes('already registered') || errorStr.includes('user already exists') || errorStr.includes('already been registered')) {
                    setEmailError(t('الايميل مسجل مسبقا', 'Email is already registered'));
                } else if (errorStr.includes('duplicate key') || errorStr.includes('unique constraint')) {
                    if (errorStr.includes('phone') || errorStr.includes('جوال')) {
                        setPhoneError(t('الجوال مسجل مسبقا', 'Phone is already registered'));
                    } else {
                        setEmailError(t('الايميل مسجل مسبقا', 'Email is already registered'));
                    }
                } else if (errorStr.includes('captcha')) {
                    // v13.93 — حماية «لست روبوتاً» مفعّلة على الخادم. الرمز
                    // ينتهي بعد دقائق، فالسبب الغالب صفحة بقيت مفتوحة طويلاً.
                    await customAlert(t(
                        '🤖 تعذّر التحقق من أنك لست روبوتاً. حدّث الصفحة وأعد المحاولة.',
                        '🤖 Could not verify you are human. Refresh the page and try again.'));
                } else if (errorStr.includes('weak') || errorStr.includes('pwned') || errorStr.includes('compromised') || errorStr.includes('easy to guess')) {
                    // v13.93 — كلمة المرور موجودة في تسريبات معروفة (HIBP).
                    await customAlert(t(
                        '🔓 كلمة المرور هذه ظهرت في تسريبات معروفة على الإنترنت. اختر كلمة مرور أخرى.',
                        '🔓 This password has appeared in known data breaches. Please choose a different one.'));
                } else if (errorStr.includes('rate limit') || errorStr.includes('only request this after') || errorStr.includes('too many')) {
                    await customAlert(t(
                        '⏳ الضغط على التسجيل مرتفع الآن. انتظر دقيقة ثم أعد المحاولة.',
                        '⏳ Sign-ups are busy right now. Wait a minute and try again.'));
                } else {
                    await customAlert(t(`خطأ في إنشاء الحساب: ${response.error.message || response.error}`, `Sign up Error: ${response.error.message || response.error}`));
                }
                return;
            }

            const userDataObj = response.data?.user;
            if (userDataObj && Array.isArray(userDataObj.identities) && userDataObj.identities.length === 0) {
                setEmailError(t('الايميل مسجل مسبقا', 'Email is already registered'));
                return;
            }

            if (response.data && response.data.session) {
                await customAlert(t('تم التسجيل بنجاح!', 'Registration successful!'));
                // AuthRedirector will automatically redirect them
                return;
            }

            await customAlert(t('نرجو اتمام التحقق لاكتمال التسجيل، راجع بريدك الإلكتروني', 'Please complete verification to finish registration. Check your email.'));

            setPhone(normalizedPhone);
            setPendingUserId(userDataObj?.id || '');
            setMode('verify');
        } catch (error) {
            setLoading(false);
            console.error("Signup error:", error);
            await customAlert(t('حدث خطأ غير متوقع، يرجى المحاولة مرة أخرى.', 'An unexpected error occurred. Please try again.'));
        }
    };

    const handleVerifySubmit = async () => {
        const normalizedCode = normalizeArabicNumerals(code);
        if (!normalizedCode || normalizedCode.length < 6) {
            await customAlert(t('يرجى إدخال الكود المكون من 6 أرقام الذي وصلك في الإيميل', 'Please enter the 6-digit code from your email'));
            return;
        }

        setLoading(true);
        // v12.76 — أي استثناء (انقطاع شبكة) كان يترك زر التحقق يدور للأبد
        let error: any = null;
        try {
            ({ error } = await authService.verifyOtp(email, normalizedCode, 'email'));
        } catch (e: any) {
            error = e;
        } finally {
            setLoading(false);
        }

        if (error) {
            await customAlert(t(`الكود غير صحيح أو انتهت صلاحيته: ${error.message}`, `Invalid or expired code: ${error.message}`));
            return;
        }

        // v11.2 — تُحفظ الموافقة الآن وقد صارت الجلسةُ موثَّقة.
        // v15.80 — 🔴 وكانت «أطلقها وانسَها» داخل `catch` فارغ، والتعليقُ
        // يَعِد بإعادةِ محاولةٍ «عند الدخول القادم» **لم تُكتب أبداً** (قِيس:
        // مطابقةٌ واحدة في المستودع كلّه، وهي التعليقُ نفسه). فانقطاعُ شبكةٍ
        // لحظةً كان يُفقد التوقيعَ القانونيَّ نهائيّاً وبصمت. الآن الكتابةُ
        // تُقرأ بعدها، وفشلُها يُقال، والتعافي قائمٌ ببوّابة الموافقة.
        const rec = await authService.recordConsent(TERMS_VERSION);
        if (!rec.ok) await customAlert(t(
            '⚠️ لم نتمكّن من حفظ موافقتك على الوثائق القانونية — سنطلبها مرّةً أخرى عند فتح التطبيق.',
            '⚠️ We could not save your legal consent — we will ask again next time you open the app.'));

        await customAlert(t('✅ تم التحقق والتسجيل بنجاح!', '✅ Registration verified successfully!'));
        history.push(userType === 'seller' ? '/seller' : '/');
    };

    const handleEmailBlur = () => {
        if (!email) return;
        const trimmed = email.trim();
        const hasArabic = /[\u0600-\u06FF]/.test(trimmed);
        const hasSpaces = /\s/.test(trimmed);

        if (hasArabic) {
            setEmailError(t('الرجاء استخدام أحرف إنجليزية فقط في البريد', 'Please use English characters only for email'));
            return;
        }
        if (hasSpaces) {
            setEmailError(t('الايميل لا يجب أن يحتوي على مسافات', 'Email should not contain spaces'));
            return;
        }
        if (mode !== 'login') {
            if (!validationService.isValidEmail(trimmed)) {
                setEmailError(t('الايميل غير صحيح', 'Invalid email'));
                return;
            }
        }

        // Only clear if it's NOT an "already registered" error
        if (emailError !== t('الايميل مسجل مسبقا', 'Email is already registered') &&
            emailError !== t('⚠️ البريد الإلكتروني مسجل مسبقاً لدينا، الرجاء تسجيل الدخول', '⚠️ Email already registered, please log in')) {
            setEmailError('');
        }
    };

    const handlePhoneBlur = () => {
        if (!phone) return;
        if (!validationService.isValidPhone(phone)) {
            setPhoneError(t('رقم الجوال غير صحيح (مثال: 05XXXXXXXX)', 'Invalid phone (e.g., 05XXXXXXXX)'));
        } else if (phoneError !== t('الجوال مسجل مسبقا', 'Phone is already registered') &&
            phoneError !== t('⚠️ رقم الجوال مسجل مسبقاً لدينا، نرجو تسجيل الدخول', '⚠️ Phone already registered, please log in')) {
            setPhoneError('');
        }
    };

    // Enhanced email change handler with immediate validation and error display
    const handleEmailChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        let rawVal = e.target.value;

        // --- Immediate validation & filtering --- 0. Convert Arabic numerals to English digits first
        rawVal = normalizeArabicNumerals(rawVal);
        setEmailSuccess(false);

        const hasArabic = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(rawVal);
        const hasSpaces = /\s/.test(rawVal);

        if (hasArabic) {
            // Remove remaining Arabic letters but keep converted digits
            rawVal = rawVal.replace(/[\u0600-\u066F\u0671-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g, '');
        }
        if (hasSpaces) {
            rawVal = rawVal.replace(/\s/g, '');
        }

        // Force DOM update to discard invalid characters immediately
        if (rawVal !== e.target.value) {
            setEmail(e.target.value);
            setTimeout(() => setEmail(rawVal), 0);
        } else {
            setEmail(rawVal);
        }

        let immediateError = '';

        if (hasArabic) {
            immediateError = t('⚠️ يرجى استخدام أحرف إنجليزية فقط', '⚠️ English characters only');
        } else if (hasSpaces) {
            immediateError = t('⚠️ لا يمكن أن يحتوي على مسافات', '⚠️ No spaces allowed');
        } else if (rawVal.length > 0) {
            if (mode === 'login') {
                // Remove format errors during login to avoid 'invalid email' confusion
                immediateError = '';
            } else {
                if (!validationService.isValidEmail(rawVal.trim())) {
                    immediateError = t('⚠️ صيغة البريد غير صحيحة', '⚠️ Invalid email format');
                }
            }
        }

        setEmailError(immediateError);

        // Clear previous debounce
        if (emailDebounceRef.current) clearTimeout(emailDebounceRef.current);

        const trimmed = rawVal.trim();
        const isPhonePotential = /^\d+$/.test(trimmed);
        // In login mode we skip the existence pre-check entirely: the actual
        // sign-in attempt is the source of truth, and the per-keystroke RPC
        // was making the login feel laggy + showing a misleading green ✅.
        // We still keep the async existence check on register so users learn up front that an email is taken.
        if (mode !== 'login' && trimmed && !hasArabic && !hasSpaces && (isPhonePotential || validationService.isValidEmail(trimmed))) {
            emailDebounceRef.current = setTimeout(async () => {
                setEmailChecking(true);
                try {
                    const exists = await authService.checkEmailExists(trimmed);
                    setEmailChecking(false);
                    if (exists) {
                        const errMsg = t('الايميل مسجل مسبقا', 'Email is already registered');
                        setEmailError(errMsg);
                        setEmailSuccess(false);
                        await customAlert(t('⚠️ هذا البريد الإلكتروني مسجل مسبقاً! يرجى تسجيل الدخول بدلاً من ذلك.', '⚠️ This email is already registered! Please log in instead.'));
                    } else if (!immediateError) {
                        setEmailError('');
                        setEmailSuccess(true);
                    }
                } catch (err: any) {
                    setEmailChecking(false);
                    setEmailSuccess(false);
                    if (err.message?.includes('rate limit')) {
                        setEmailError(t('⚠️ تم تجاوز حد المحاولات، يرجى المحاولة لاحقاً', '⚠️ Rate limit exceeded, please try again later'));
                    } else {
                        setEmailError(t('⚠️ خطأ في التحقق من البريد', '⚠️ Error checking email'));
                    }
                }
            }, 400);
        }
    }, [mode, t]);

    // Enhanced phone change handler: only allow digits (Arabic/English), max 10 digits, convert Arabic numerals
    const handlePhoneChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        let rawVal = e.target.value;

        // 1. Convert any Arabic numerals to English digits
        const converted = normalizeArabicNumerals(rawVal);
        setPhoneSuccess(false);

        // 2. Remove any non-digit character
        let digitsOnly = converted.replace(/\D/g, '');

        // 3. Limit to 10 digits
        if (digitsOnly.length > 10) {
            digitsOnly = digitsOnly.slice(0, 10);
        }

        // Force DOM update to discard typed letters immediately
        if (digitsOnly !== rawVal) {
            setPhone(rawVal);
            setTimeout(() => setPhone(digitsOnly), 0);
        } else {
            setPhone(digitsOnly);
        }

        // 5. Immediate error feedback
        if (digitsOnly.length > 0 && digitsOnly.length < 10) {
            if (!phoneError || !phoneError.includes('مسجل')) {
                setPhoneError(t('⚠️ يجب أن يتكون من 10 أرقام', '⚠️ Must be 10 digits'));
            }
        } else if (digitsOnly.length === 10 && !digitsOnly.startsWith('05')) {
            setPhoneError(t('⚠️ يجب أن يبدأ بـ 05', '⚠️ Must start with 05'));
        } else if (digitsOnly.length === 0) {
            setPhoneError('');
        } else if (digitsOnly.length === 10 && digitsOnly.startsWith('05')) {
            // Clear non-existence errors only
            if (phoneError && !phoneError.includes('مسجل') && !phoneError.includes('registered')) {
                setPhoneError('');
            }
        }

        // Clear previous debounce
        if (phoneDebounceRef.current) clearTimeout(phoneDebounceRef.current);

        // Async existence check for registration mode (not login)
        if (mode !== 'login' && digitsOnly.length >= 10) {
            phoneDebounceRef.current = setTimeout(async () => {
                if (!validationService.isValidPhone(digitsOnly)) {
                    setPhoneError(t('⚠️ رقم الجوال غير صحيح (يجب أن يبدأ بـ 05 ويتكون من 10 أرقام)', '⚠️ Invalid phone (must start with 05 and be 10 digits)'));
                    return;
                }

                setPhoneChecking(true);
                try {
                    const exists = await authService.checkPhoneExists(digitsOnly);
                    setPhoneChecking(false);
                        if (exists) {
                        const errMsg = t('الجوال مسجل مسبقا', 'Phone is already registered');
                        setPhoneError(errMsg);
                        setPhoneSuccess(false);
                        await customAlert(t('⚠️ رقم الجوال هذا مسجل مسبقاً لدينا! يرجى تسجيل الدخول أو استخدام رقم آخر.', '⚠️ This phone number is already registered! Please log in or use another number.'));
                    } else {
                        // Clear error if only existence was the issue
                        if (phoneError && phoneError.includes('مسجل')) {
                            setPhoneError('');
                        }
                        setPhoneSuccess(true);
                    }
                } catch (err: any) {
                    setPhoneChecking(false);
                    setPhoneSuccess(false);
                    if (err.message?.includes('rate limit')) {
                        setPhoneError(t('⚠️ تم تجاوز حد المحاولات، يرجى المحاولة لاحقاً', '⚠️ Rate limit exceeded, please try again later'));
                    } else {
                        setPhoneError(t('⚠️ خطأ في التحقق من الجوال', '⚠️ Error checking phone'));
                    }
                }
            }, 400);
        } else if (digitsOnly.length === 0 && mode !== 'login') {
            setPhoneError('');
        }
    }, [mode, phoneError, t]);

    const handleResendVerification = async () => {
        if (!email) return;
        setResending(true);
        const { error } = await authService.resendVerification(email, captchaToken);
        setResending(false);
        renewCaptcha();   // الرمز أُنفق سواء نجح الطلب أو فشل
        if (error) {
            await customAlert(t(`خطأ في إعادة الإرسال: ${error.message}`, `Resend Error: ${error.message}`));
        } else {
            await customAlert(t('✅ تم إعادة إرسال كود التحقق بنجاح!', '✅ Verification code resent successfully!'));
        }
    };

    const commonContainerStyle: React.CSSProperties = {
        minHeight: '100vh', background: 'linear-gradient(160deg, #050a18 0%, #0a1628 30%, #0f1f3a 60%, #081020 100%)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', padding: 24, color: 'white',
        direction: isRTL ? 'rtl' : 'ltr', position: 'relative', overflow: 'hidden', fontFamily: 'Tajawal, system-ui, -apple-system, sans-serif'
    };

    const TopHeader = () => (
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: 'calc(var(--taki-safe-top) + 14px) 20px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 50, direction: isRTL ? 'rtl' : 'ltr' }}>
            {mode !== 'landing' ? (
                <button onClick={() => setMode(mode === 'login' || mode === 'form' ? (mode === 'login' ? 'landing' : 'type') : 'landing')}
                    aria-label={isRTL ? 'رجوع' : 'Back'}
                    style={{ color: 'rgba(200, 200, 200, 1)', border: 'none', background: 'rgba(80, 80, 90, 0.2)', backdropFilter: 'blur(20px)', fontSize: '1.1rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', width: 42, height: 42, borderRadius: '50%', transition: 'all 0.3s' }}>
                    {isRTL ? '→' : '←'}
                </button>
            ) : <div />}
            <button
                onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
                style={{ background: 'rgba(80, 80, 90, 0.2)', backdropFilter: 'blur(20px)', border: '1px solid rgba(80, 80, 90, 0.2)', color: 'rgba(200, 200, 200, 0.9)', padding: '10px 20px', borderRadius: 24, fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', letterSpacing: 0.5, transition: 'all 0.3s' }}
            >
                {language === 'ar' ? 'English' : 'عربي'}
            </button>
        </div>
    );

    if (mode === 'landing') {
        return (
            <div ref={bandRef} style={commonContainerStyle}>
                <style>{`
                    @keyframes floatOrb { 0%,100%{transform:translate(0,0) scale(1)} 33%{transform:translate(30px,-20px) scale(1.1)} 66%{transform:translate(-20px,15px) scale(0.95)} }
                    @keyframes fadeUp { from{opacity:0;transform:translateY(30px)} to{opacity:1;transform:translateY(0)} }
                    @keyframes pulse { 0%,100%{opacity:0.6} 50%{opacity:1} }
                    .auth-btn:hover { transform:translateY(-2px); box-shadow:0 8px 30px var(--primary-glow) !important; }
                    .auth-btn-secondary:hover { background:rgba(100, 100, 100, 0.15) !important; border-color:rgba(80, 80, 95, 0.3) !important; }
                `}</style>
                <TopHeader />
                {/* Decorative orbs — wrapped in an absolutely-positioned, overflow-clipping div so the
                    400px orb can never push horizontal scroll on a 280px Galaxy Fold or 320px iPhone SE.
                    Sizes downscale via clamp() so they stay proportional on every phone. */}
                <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 0 }}>
                    <div style={{ position: 'absolute', top: '-15%', right: '-15%', width: 'clamp(220px, 60vw, 400px)', height: 'clamp(220px, 60vw, 400px)', borderRadius: '50%', background: 'radial-gradient(circle, rgba(15,23,42,0.12) 0%, transparent 70%)', filter: 'blur(40px)', animation: 'floatOrb 12s ease-in-out infinite' }} />
                    <div style={{ position: 'absolute', bottom: '-10%', left: '-12%', width: 'clamp(200px, 55vw, 350px)', height: 'clamp(200px, 55vw, 350px)', borderRadius: '50%', background: 'radial-gradient(circle, rgba(14,165,233,0.1) 0%, transparent 70%)', filter: 'blur(40px)', animation: 'floatOrb 15s ease-in-out infinite reverse' }} />
                    <div style={{ position: 'absolute', top: '40%', left: '50%', transform: 'translateX(-50%)', width: 'clamp(160px, 45vw, 250px)', height: 'clamp(160px, 45vw, 250px)', borderRadius: '50%', background: 'radial-gradient(circle, rgba(245,158,11,0.06) 0%, transparent 70%)', filter: 'blur(50px)', animation: 'floatOrb 18s ease-in-out infinite 3s' }} />
                </div>

                <div style={{ marginBottom: wantsTgLink ? 26 : 48, textAlign: 'center', marginTop: wantsTgLink ? 92 : 120, animation: 'fadeUp 0.8s ease-out' }}>
                    {/* 🔴 الشعار بدل كلمة TAKI (طلب ناصر ٢٥ أكتوبر): أول شاشة يراها مستخدم جديد، فالعلامة أولى من اسم مكتوب. وسطرٌ واحد لأن السقّافة تمنع نموّ هذا الملفّ. 🔴 v15.50 (أمرُ ناصر: «دقته جدا جدا ضعيفه») — المصدرُ كان ٢٥٦ بكسلاً يُعرض بـ١٦٨ CSS px، أي نحو ٢× تكبيرٍ على شاشة الجوال فيُرى ضبابياً. والآن ٥١٢ بصيغة WebP (٦٤ ك.ب مقابل ١٠٣ للقديم: ضعفُ الدقّة وأقلُّ بايتات)، و`onError` يرتدّ إلى PNG مرّةً واحدة فلا حلقة. 🪤 ولا `srcset` ولا `<picture>`: السقّافة تسجّل هذا الملفَّ عند سقفه بالضبط، فأيُّ سطرٍ مضاف يُفشل البناء — والتعديلُ محارفٌ داخل السطر. */}<img src="/logo-mark.webp" onError={e => { const i = e.currentTarget; if (!i.dataset.fb) { i.dataset.fb = '1'; i.src = '/logo-mark.png'; } }} alt="TAKI" style={{ width: wantsTgLink ? 136 : 168, height: 'auto', display: 'block', margin: '0 auto 10px', objectFit: 'contain', filter: 'drop-shadow(0 6px 18px rgba(0,0,0,.45))' }} />
                    <div style={{ fontSize: '1.1rem', opacity: 0.6, fontWeight: 400, letterSpacing: 1 }}>{wantsTgLink ? t('ربط حسابك بتيليجرام', 'Link your account to Telegram') : t('بوابتك للاقتصاد الذكي', 'Your Gateway to Smart Savings')}</div>
                </div>
                {wantsTgLink && (
                    <div style={{ width: '100%', maxWidth: 380, marginBottom: 16, padding: '14px 16px', borderRadius: 16, background: 'rgba(34,158,217,0.10)', border: '1px solid rgba(42,171,238,0.28)', animation: 'fadeUp 0.8s ease-out 0.1s both' }}>
                        <div style={{ fontSize: '0.95rem', fontWeight: 800, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="#2AABEE" aria-hidden><path d="M9.04 15.47 8.7 19.9c.46 0 .66-.2.9-.43l2.17-2.06 4.5 3.28c.82.45 1.42.21 1.63-.76l2.96-13.9c.27-1.24-.45-1.73-1.26-1.43L2.2 9.86c-1.2.47-1.18 1.14-.2 1.44l4.5 1.4 10.45-6.58c.49-.32.94-.14.57.18z"/></svg>
                            {t('عندك حساب في تاكي؟', 'Already have a TAKI account?')}
                        </div>
                        <div style={{ fontSize: '0.82rem', opacity: 0.7, lineHeight: 1.6 }}>
                            {t('اضغط «تسجيل الدخول» ليُربط حسابك الحالي بتيليجرام — لا داعي لإنشاء حساب جديد. وإن لم يكن لديك حساب، اختر «إنشاء حساب».',
                               'Tap "Sign In" to link your existing account to Telegram — no need to create a new one. New here? Choose "Create Account".')}
                        </div>
                    </div>
                )}

                <div style={{ width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: 14, animation: 'fadeUp 0.8s ease-out 0.2s both' }}>
                    <button className="auth-btn" onClick={() => setMode('login')} style={{ ...primaryButtonStyle, background: 'var(--primary)', boxShadow: '0 4px 20px var(--primary-glow)', fontSize: '1.05rem', letterSpacing: 0.3, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, transition: 'all 0.3s cubic-bezier(0.4,0,0.2,1)' }}>
                        {wantsTgLink ? t('🔓 لديّ حساب — تسجيل الدخول وربطه', '🔓 I have an account — Sign in & link') : t('تسجيل الدخول', 'Sign In')}
                    </button>
                    <button className="auth-btn-secondary" onClick={() => setMode('type')} style={{ ...primaryButtonStyle, background: 'rgba(80, 80, 90, 0.2)', border: '1.5px solid rgba(80, 80, 95, 0.12)', backdropFilter: 'blur(20px)', fontSize: '1.05rem', letterSpacing: 0.3, transition: 'all 0.3s cubic-bezier(0.4,0,0.2,1)' }}>
                        {wantsTgLink ? t('✨ أنا جديد — إنشاء حساب', '✨ I am new — Create account') : t('إنشاء حساب جديد', 'Create Account')}
                    </button>
                    {inTelegram && !wantsTgLink && (
                        <>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '6px 2px', opacity: 0.4, fontSize: '0.8rem' }}>
                                <div style={{ flex: 1, height: 1, background: 'currentColor', opacity: 0.3 }} />
                                {t('أو', 'or')}
                                <div style={{ flex: 1, height: 1, background: 'currentColor', opacity: 0.3 }} />
                            </div>
                            <button className="auth-btn" onClick={handleTelegramQuickStart} style={{ ...primaryButtonStyle, background: 'linear-gradient(135deg, #229ED9 0%, #2AABEE 100%)', boxShadow: '0 4px 20px rgba(34,158,217,0.35)', fontSize: '1.02rem', letterSpacing: 0.3, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, transition: 'all 0.3s cubic-bezier(0.4,0,0.2,1)' }}>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M9.04 15.47 8.7 19.9c.46 0 .66-.2.9-.43l2.17-2.06 4.5 3.28c.82.45 1.42.21 1.63-.76l2.96-13.9c.27-1.24-.45-1.73-1.26-1.43L2.2 9.86c-1.2.47-1.18 1.14-.2 1.44l4.5 1.4 10.45-6.58c.49-.32.94-.14.57.18z"/></svg>
                                {t('متابعة سريعة كمتسوّق عبر تيليجرام', 'Quick start as a shopper via Telegram')}
                            </button>
                            <div style={{ textAlign: 'center', opacity: 0.4, fontSize: '0.75rem' }}>
                                {t(`يُنشئ حساب متسوّق جديداً فوراً — اختر «تسجيل الدخول» فوق إن كان لديك حساب. وبالمتابعة تُقرّ بأنك أتممتَ ${MIN_AGE} عاماً وتوافق على الشروط وسياستَي الخصوصية والاسترداد.`, `Creates a new shopper account instantly — pick "Sign In" above if you already have one. By continuing you confirm you are at least ${MIN_AGE} years old and agree to the Terms, Privacy and Refund policies.`)}
                            </div>
                        </>
                    )}
                    <div style={{ textAlign: 'center', marginTop: 16, opacity: 0.35, fontSize: '0.75rem', lineHeight: 1.6 }}>
                        {t('بالدخول، أنت توافق على الشروط والأحكام', 'By continuing, you agree to our Terms & Privacy Policy')}
                    </div>
                </div>
            </div>
        );
    }

    if (mode === 'type') {
        return (
            <div ref={bandRef} style={commonContainerStyle}>
                <style>{`
                    @keyframes fadeUp { from{opacity:0;transform:translateY(30px)} to{opacity:1;transform:translateY(0)} }
                    .type-card { transition: all 0.4s cubic-bezier(0.4,0,0.2,1) !important; }
                    .type-card:hover { transform:translateY(-3px); border-color:var(--accent) !important; background:rgba(80, 80, 90, 0.2) !important; box-shadow:0 12px 40px rgba(0,0,0,0.3) !important; }
                `}</style>
                <TopHeader />
                <div style={{ animation: 'fadeUp 0.6s ease-out' }}>
                    <h2 style={{ fontSize: '1.6rem', fontWeight: 900, marginBottom: 8, marginTop: 90, textAlign: 'center', letterSpacing: -0.5 }}>{t('اختر نوع الحساب', 'Choose Account Type')}</h2>
                    <p style={{ opacity: 0.45, textAlign: 'center', fontSize: '0.88rem', marginBottom: 32 }}>{t('كيف تريد استخدام تاكي؟', 'How would you like to use TAKI?')}</p>
                </div>
                <div style={{ width: '100%', maxWidth: 420, display: 'grid', gap: 16, animation: 'fadeUp 0.6s ease-out 0.15s both' }}>
                    <button className="type-card" onClick={() => { setUserType('buyer'); setMode('form'); }} style={{ ...cardStyle, padding: 28, border: '1.5px solid rgba(80, 80, 90, 0.2)' }}>
                        <div style={{ width: 56, height: 56, borderRadius: 16, background: 'linear-gradient(135deg, rgba(14,165,233,0.15), rgba(15,23,42,0.1))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem', flexShrink: 0 }}>🛍️</div>
                        <div style={{ textAlign: isRTL ? 'right' : 'left' }}>
                            <div style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: 4 }}>{t('مشتري', 'Buyer')}</div>
                            <div style={{ fontSize: '0.82rem', opacity: 0.5, lineHeight: 1.5 }}>{t('ابحث عن أفضل العروض واحجزها فوراً', 'Discover & book the best deals')}</div>
                        </div>
                    </button>
                    <button className="type-card" onClick={() => { setUserType('seller'); setMode('form'); }} style={{ ...cardStyle, padding: 28, border: '1.5px solid rgba(80, 80, 90, 0.2)' }}>
                        <div style={{ width: 56, height: 56, borderRadius: 16, background: 'linear-gradient(135deg, rgba(245,158,11,0.15), rgba(239,68,68,0.1))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem', flexShrink: 0 }}>🏪</div>
                        <div style={{ textAlign: isRTL ? 'right' : 'left' }}>
                            <div style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: 4 }}>{t('بائع / متجر', 'Seller / Store')}</div>
                            <div style={{ fontSize: '0.82rem', opacity: 0.5, lineHeight: 1.5 }}>{t('اعرض عروضك وانمُ بأعمالك', 'Showcase your offers & grow your business')}</div>
                        </div>
                    </button>
                </div>
            </div>
        );
    }

    if (mode === 'login' || mode === 'form') {
        const isLogin = mode === 'login';

        // Password Validation — explicit light colors (CSS var --accent
        // resolves to near-black slate-800 which is invisible on the dark register gradient).
        const STRONG_GREEN = '#10b981';
        const CHECK_OFF = '#94a3b8';
        let strengthColor = CHECK_OFF;
        let strengthLabel = '';
        if (password.length > 0) {
            if (strengthScore <= 2) { strengthColor = '#ef4444'; strengthLabel = t('ضعيفة', 'Weak'); }
            else if (strengthScore <= 4) { strengthColor = '#f59e0b'; strengthLabel = t('متوسطة', 'Fair'); }
            else { strengthColor = STRONG_GREEN; strengthLabel = t('قوية', 'Strong'); }
        }

        // Email Validation
        const isEmailFormatValid = email.trim().length > 0 && validationService.isValidEmail(email.trim()) && !/[\u0600-\u06FF]/.test(email) && !/\s/.test(email);
        const emailExistsError = emailError === t('الايميل مسجل مسبقا', 'Email is already registered') || emailError === t('⚠️ البريد الإلكتروني مسجل مسبقاً لدينا، الرجاء تسجيل الدخول', '⚠️ Email already registered, please log in');
        const isEmailAvailableState = isEmailFormatValid && !emailChecking && !emailExistsError;

        // Phone Validation
        const isPhoneFormatValid = phone.length === 10 && phone.startsWith('05') && validationService.isValidPhone(phone);
        const phoneExistsError = phoneError === t('الجوال مسجل مسبقا', 'Phone is already registered') || phoneError === t('⚠️ رقم الجوال مسجل مسبقاً لدينا، نرجو تسجيل الدخول', '⚠️ Phone already registered, please log in');
        const isPhoneAvailableState = isPhoneFormatValid && !phoneChecking && !phoneExistsError && !phoneError;

        // Submit logic
        const isPhoneInEmailValid = isLogin && email.length >= 10 && /^\d+$/.test(email);

        const hasCriticalError = isLogin
            ? (emailError.includes('جاري') || emailError.includes('checking') || (email.length > 0 && !!emailError && !emailError.includes('مسجل') && !emailError.includes('registered') && !/^\d+$/.test(email)))
            : (!!emailError || !!phoneError);

        const isSubmitDisabled = loading || emailChecking || phoneChecking || hasCriticalError || !password || (isLogin ? false : !isPasswordValid) || (!isLogin && !acceptedLegal);

        // Login = green glow, Register = navy
        const activeBtnColor = isLogin ? '#10b981' : 'var(--primary)';
        const activeBtnGlow = isLogin ? '0 8px 25px rgba(16, 185, 129, 0.45)' : '0 8px 25px var(--primary-glow)';
        const buttonOpacity = isSubmitDisabled ? 0.4 : 1;

        return (
            <div ref={bandRef} style={commonContainerStyle}>
                <style>{`
                    @keyframes shakeError {
                        0%, 100% { transform: translateX(0); }
                        20%, 60% { transform: translateX(-4px); }
                        40%, 80% { transform: translateX(4px); }
                    }
                    @keyframes fadeUp { from{opacity:0;transform:translateY(20px)} to{opacity:1;transform:translateY(0)} }
                    @keyframes shimmer { 0%{background-position:-200% 0} 100%{background-position:200% 0} }
                    .inline-error {
                        color: #fca5a5; font-size: 0.82rem; margin-top: 8px; font-weight: 700;
                        background: rgba(239,68,68,0.08); padding: 10px 14px; border-radius: 12px;
                        border: 1px solid rgba(239,68,68,0.2); display: flex; align-items: center; gap: 8px;
                        animation: shakeError 0.4s cubic-bezier(.36,.07,.19,.97) both;
                        backdrop-filter: blur(10px);
                    }
                    .auth-input:focus { border-color: var(--accent) !important; box-shadow: 0 0 0 3px var(--primary-glow) !important; }
                    .auth-submit:hover:not(:disabled) { transform:translateY(-2px); box-shadow:0 8px 30px var(--primary-glow) !important; }
                    .auth-submit:disabled { opacity:0.5; cursor:not-allowed; }
                    .apple-btn:hover { transform:translateY(-1px); box-shadow:0 8px 25px rgba(100, 100, 100, 0.15) !important; }
                `}</style>
                <TopHeader />
                <div style={{ marginTop: 65, maxWidth: 400, width: '100%', animation: 'fadeUp 0.5s ease-out' }}>
                    <div style={{ textAlign: 'center', marginBottom: 28 }}>
                        <h2 style={{ fontSize: '1.6rem', fontWeight: 900, letterSpacing: -0.5, marginBottom: 6 }}>{isLogin ? t('تسجيل الدخول', 'Sign In') : t('إنشاء حساب', 'Create Account')}</h2>
                        <p style={{ opacity: 0.4, fontSize: '0.88rem' }}>{isLogin ? t('أهلاً بعودتك! أدخل تفاصيلك للمتابعة', 'Welcome back! Enter your details to continue') : t('أدخل تفاصيل حسابك للبدء', 'Enter your account details to start')}</p>
                    </div>

                    {oauthGoogleEnabled && (
                        <button className="google-btn" onClick={() => handleOAuthClick('google')} style={{ ...methodButtonStyle, background: '#ffffff', color: '#1f1f1f', width: '100%', marginBottom: 10, borderRadius: 14, padding: '15px 20px', border: '1px solid rgba(60, 60, 70, 0.15)', boxShadow: '0 2px 12px rgba(0, 0, 0, 0.18)', transition: 'all 0.3s cubic-bezier(0.4,0,0.2,1)' }}>
                            <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
                                <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"/>
                                <path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"/>
                                <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"/>
                                <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571.001-.001.002-.001.003-.002l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"/>
                            </svg>
                            <span style={{ fontWeight: 800, fontSize: '0.95rem' }}>{t('المتابعة عبر Google', 'Continue with Google')}</span>
                        </button>
                    )}

                    {oauthAppleEnabled && (
                        <button className="apple-btn" onClick={() => handleOAuthClick('apple')} style={{ ...methodButtonStyle, background: 'rgba(60, 60, 70, 0.95)', color: 'var(--text-primary)', width: '100%', marginBottom: 20, borderRadius: 14, padding: '15px 20px', border: 'none', boxShadow: '0 2px 12px rgba(80, 80, 90, 0.2)', transition: 'all 0.3s cubic-bezier(0.4,0,0.2,1)' }}>
                            <span style={{ fontSize: '1.2rem' }}>🍎</span><span style={{ fontWeight: 800, fontSize: '0.95rem' }}>{t('المتابعة عبر أبل', 'Continue with Apple')}</span>
                        </button>
                    )}

                    {anyOAuthEnabled && (
                        <div style={{ display: 'flex', alignItems: 'center', margin: '20px 0', opacity: 0.3 }}>
                            <div style={{ flex: 1, height: 1, background: 'linear-gradient(to right, transparent, rgba(80, 80, 95, 0.4), transparent)' }}></div>
                            <span style={{ margin: '0 16px', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: 1.5, fontWeight: 600 }}>{t('أو', 'OR')}</span>
                            <div style={{ flex: 1, height: 1, background: 'linear-gradient(to right, transparent, rgba(80, 80, 95, 0.4), transparent)' }}></div>
                        </div>
                    )}

                    <div style={{ display: 'grid', gap: 16 }}>
                        {!isLogin && (
                            <div>
                                <label style={labelStyle}>{t('الاسم الكامل', 'Full Name')} <span style={{ color: '#ef4444' }}>*</span></label>
                                <input value={name} onChange={e => setName(e.target.value)} placeholder={t('محمد أحمد', 'John Doe')} style={inputStyle} />
                            </div>
                        )}

                        <div>
                            <label style={labelStyle}>{isLogin ? t('الجوال أو البريد الإلكتروني', 'Phone or Email') : t('البريد الإلكتروني', 'Email Address')} <span style={{ color: '#ef4444' }}>*</span></label>
                            <div style={{ position: 'relative' }}>
                                <input
                                    value={email}
                                    onChange={handleEmailChange}
                                    onBlur={handleEmailBlur}
                                    placeholder={isLogin ? t('05xxxxxxxx أو user@example.com', '05xxxxxxxx or user@email.com') : 'user@example.com'}
                                    style={{ ...inputStyle, paddingLeft: isRTL ? 40 : 18, paddingRight: isRTL ? 18 : 40, borderColor: emailError ? (emailExistsError ? '#ef4444' : '#f59e0b') : (isEmailAvailableState ? '#10b981' : 'rgba(148, 163, 184, 0.25)'), boxShadow: emailError ? (emailExistsError ? '0 0 0 2px rgba(239,68,68,0.15)' : '0 0 0 2px rgba(245,158,11,0.1)') : (isEmailAvailableState ? '0 0 0 2px rgba(16,185,129,0.18)' : 'none') }}
                                    type={isLogin ? "text" : "email"}
                                    dir="ltr"
                                    autoComplete="email"
                                />
                                {emailChecking && <span style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', [isRTL ? 'left' : 'right']: 14, fontSize: '0.85rem', color: '#f59e0b' }}>⏳</span>}
                                {/* Hide success ✅ during login — the actual sign-in is the
                                    source of truth and an early checkmark felt misleading. */}
                                {!emailChecking && !isLogin && emailSuccess && !emailError && <span style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', [isRTL ? 'left' : 'right']: 14, fontSize: '0.85rem', color: '#10b981' }}>✅</span>}
                                {!emailChecking && !isLogin && emailExistsError && <span style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', [isRTL ? 'left' : 'right']: 14, fontSize: '0.85rem', color: '#ef4444' }}>❌</span>}
                            </div>
                            {emailError && <div className="inline-error">{emailError}</div>}
                            {!isLogin && emailChecking && <div style={{ marginTop: 6, fontSize: '0.78rem', color: '#f59e0b', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>⏳ {t('جاري التحقق من التوفر...', 'Checking availability...')}</div>}
                            {!isLogin && isEmailAvailableState && !emailError && <div style={{ marginTop: 6, fontSize: '0.78rem', color: '#10b981', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>✅ {t('البريد متاح وصالح', 'Email is available')}</div>}
                        </div>

                        {!isLogin && (
                            <div>
                                <label style={labelStyle}>{t('رقم الجوال', 'Phone Number')} <span style={{ color: '#ef4444' }}>*</span> <span style={{ opacity: 0.4, fontSize: '0.75rem' }}>{t('(يقبل عربي وإنجليزي)', '(Arabic & English digits)')}</span></label>
                                <div style={{ position: 'relative' }}>
                                    <input
                                        type="tel"
                                        value={phone}
                                        onChange={handlePhoneChange}
                                        onBlur={handlePhoneBlur}
                                        placeholder="05xxxxxxxx"
                                        style={{ ...inputStyle, paddingLeft: isRTL ? 40 : 18, paddingRight: isRTL ? 18 : 40, borderColor: phoneError ? (phoneExistsError ? '#ef4444' : '#f59e0b') : (isPhoneAvailableState ? '#10b981' : 'rgba(148, 163, 184, 0.25)'), boxShadow: phoneError ? (phoneExistsError ? '0 0 0 2px rgba(239,68,68,0.15)' : '0 0 0 2px rgba(245,158,11,0.1)') : (isPhoneAvailableState ? '0 0 0 2px rgba(16,185,129,0.18)' : 'none') }}
                                        dir="ltr"
                                        inputMode="numeric"
                                    />
                                    {phoneChecking && <span style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', [isRTL ? 'left' : 'right']: 14, fontSize: '0.85rem', color: '#f59e0b' }}>⏳</span>}
                                    {!phoneChecking && phoneSuccess && !phoneError && <span style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', [isRTL ? 'left' : 'right']: 14, fontSize: '0.85rem', color: '#10b981' }}>✅</span>}
                                    {!phoneChecking && phoneExistsError && <span style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', [isRTL ? 'left' : 'right']: 14, fontSize: '0.85rem', color: '#ef4444' }}>❌</span>}
                                </div>
                                {phoneError && <div className="inline-error">{phoneError}</div>}
                                {phoneChecking && <div style={{ marginTop: 6, fontSize: '0.78rem', color: '#f59e0b', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>⏳ {t('جاري التحقق من التوفر...', 'Checking availability...')}</div>}
                                {isPhoneAvailableState && !phoneError && <div style={{ marginTop: 6, fontSize: '0.78rem', color: '#10b981', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>✅ {t('الرقم متاح وصالح', 'Phone is available')}</div>}
                            </div>
                        )}

                        <div>
                            <label style={labelStyle}>{t('كلمة المرور', 'Password')} <span style={{ color: '#ef4444' }}>*</span></label>
                            <div style={{ position: 'relative' }}>
                                <input value={password} onChange={e => setPassword(e.target.value)} type={showPassword ? 'text' : 'password'} placeholder="******" style={{ ...inputStyle, paddingRight: isRTL ? 14 : 45, paddingLeft: isRTL ? 45 : 14 }}
                                    onKeyDown={e => { if (e.key === 'Enter') isLogin ? handleLoginSubmit() : handleProceedToVerify(); }}
                                />
                                <button type="button" onClick={() => setShowPassword(!showPassword)}
                                    aria-label={showPassword ? (isRTL ? 'إخفاء كلمة المرور' : 'Hide password') : (isRTL ? 'إظهار كلمة المرور' : 'Show password')}
                                    aria-pressed={showPassword}
                                    style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', [isRTL ? 'left' : 'right']: 10, background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1.2rem', cursor: 'pointer', padding: 5, zIndex: 5 }}>
                                    {showPassword ? '👁️' : '👁️‍🗨️'}
                                </button>
                            </div>

                            {isLogin && (
                                <div style={{ marginTop: 10, textAlign: isRTL ? 'left' : 'right' }}>
                                    <button
                                        type="button"
                                        onClick={handleForgotPassword}
                                        disabled={loading}
                                        style={{ background: 'none', border: 'none', color: '#38bdf8', fontSize: '0.82rem', fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', padding: '4px 0', textDecoration: 'underline', textUnderlineOffset: 3, opacity: loading ? 0.5 : 1 }}
                                    >
                                        {t('نسيت كلمة المرور؟', 'Forgot password?')}
                                    </button>
                                </div>
                            )}

                            {!isLogin && (
                                <div style={{ marginTop: 12, background: 'rgba(15, 25, 45, 0.5)', padding: 12, borderRadius: 12, border: `1px solid ${password.length > 0 ? strengthColor : 'rgba(148, 163, 184, 0.3)'}`, transition: 'border-color 0.3s' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, fontSize: '0.85rem', fontWeight: 700 }}>
                                        <span style={{ color: '#e2e8f0' }}>{t('قوة الكلمة:', 'Strength:')}</span>
                                        <span style={{ color: strengthColor, fontWeight: 800 }}>{strengthLabel}</span>
                                    </div>
                                    <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
                                        {[1, 2, 3, 4, 5].map(step => (
                                            <div key={step} style={{ height: 4, flex: 1, borderRadius: 2, background: password.length > 0 && step <= strengthScore ? strengthColor : 'rgba(148, 163, 184, 0.25)', transition: 'background 0.3s ease' }} />
                                        ))}
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: '0.8rem', fontWeight: 600 }}>
                                        <div style={{ color: pwCriteria.length ? STRONG_GREEN : CHECK_OFF }}>{pwCriteria.length ? '✅' : '⚪'} {t('8 أحرف فما فوق', '8+ chars')}</div>
                                        <div style={{ color: pwCriteria.uppercase ? STRONG_GREEN : CHECK_OFF }}>{pwCriteria.uppercase ? '✅' : '⚪'} {t('حرف كبير', 'Uppercase')}</div>
                                        <div style={{ color: pwCriteria.lowercase ? STRONG_GREEN : CHECK_OFF }}>{pwCriteria.lowercase ? '✅' : '⚪'} {t('حرف صغير', 'Lowercase')}</div>
                                        <div style={{ color: pwCriteria.number ? STRONG_GREEN : CHECK_OFF }}>{pwCriteria.number ? '✅' : '⚪'} {t('رقم', 'Number')}</div>
                                        <div style={{ color: pwCriteria.special ? STRONG_GREEN : CHECK_OFF, gridColumn: 'span 2' }}>{pwCriteria.special ? '✅' : '⚪'} {t('رمز خاص (@#$!)', 'Symbol (@#$!)')}</div>
                                    </div>
                                </div>
                            )}
                        </div>

                        {!isLogin && userType === 'seller' && (
                            <div>
                                <label style={labelStyle}>{t('اسم المحل', 'Shop Name')} <span style={{ color: '#ef4444' }}>*</span></label>
                                <input value={shopName} onChange={e => setShopName(e.target.value)} placeholder={t('بوتيك الأناقة', 'Elegance Boutique')} style={inputStyle} />
                                <div style={{ marginTop: 8, fontSize: '0.75rem', color: 'rgba(180, 195, 220, 0.6)', lineHeight: 1.5 }}>
                                    {t('📍 سيتم تحديد موقع المتجر لاحقاً من داخل التطبيق', '📍 Store location will be set later from inside the app')}
                                </div>
                            </div>
                        )}

                        {/* v12.30 — «من أين سمعت عن تاكي؟» (اختياري). عند الوصول عبر
                            رابط دعوة متجر (?ref=CODE) تُنسب الإحالة للمتجر تلقائياً
                            ويظهر توضيح بدل القائمة. */}
                        {!isLogin && (
                            refCode ? (
                                <div style={{
                                    padding: 14, borderRadius: 14,
                                    background: 'rgba(16, 185, 129, 0.08)',
                                    border: '1.5px solid rgba(16, 185, 129, 0.45)',
                                    fontSize: '0.82rem', lineHeight: 1.6, color: '#a7f3d0', fontWeight: 700,
                                }}>
                                    🎁 {t('وصلت عبر رابط دعوة من متجر — سيُسجَّل فضل تعريفك بتاكي لهذا المتجر تلقائياً.', 'You arrived via a store invite link — the referral will be credited to that store automatically.')}
                                    <span style={{ display: 'inline-block', marginInlineStart: 6, fontFamily: 'monospace', direction: 'ltr', opacity: 0.8 }}>({refCode})</span>
                                </div>
                            ) : (
                                <div>
                                    <label style={labelStyle}>{t('من أين سمعت عن تاكي؟', 'How did you hear about TAKI?')} <span style={{ opacity: 0.4, fontSize: '0.75rem' }}>{t('(اختياري)', '(optional)')}</span></label>
                                    <select
                                        aria-label={t('من أين سمعت عن تاكي؟', 'How did you hear about TAKI?')}
                                        value={heardFrom}
                                        onChange={e => setHeardFrom(e.target.value)}
                                        style={{ ...inputStyle, appearance: 'none' as const, cursor: 'pointer' }}
                                    >
                                        <option value="">{t('اختر…', 'Choose…')}</option>
                                        <option value="friend">{t('👥 صديق أو قريب', '👥 Friend or family')}</option>
                                        <option value="social">{t('📱 وسائل التواصل الاجتماعي', '📱 Social media')}</option>
                                        <option value="search">{t('🔎 البحث في الإنترنت', '🔎 Internet search')}</option>
                                        <option value="store">{t('🏬 متجر أخبرني عن تاكي', '🏬 A store told me about TAKI')}</option>
                                        <option value="ad">{t('📢 إعلان', '📢 An ad')}</option>
                                        <option value="other">{t('✨ أخرى', '✨ Other')}</option>
                                    </select>
                                    {heardFrom === 'store' && (
                                        <input
                                            value={heardStoreName}
                                            onChange={e => setHeardStoreName(e.target.value)}
                                            placeholder={t('اسم المتجر الذي أخبرك', 'Name of the store')}
                                            style={{ ...inputStyle, marginTop: 10 }}
                                        />
                                    )}
                                </div>
                            )
                        )}

                        {!isLogin && <SignupDemographics isRTL={isRTL} gender={gender} ageBand={ageBand} onGender={setGender} onAgeBand={setAgeBand} />}
                        {/* Legal consent — required for new registrations only.
                            Records intent to be bound (digital signature) before
                            we collect any further details. Without this tick,
                            the submit button stays disabled. */}
                        {!isLogin && (
                            <div style={{
                                marginTop: 18,
                                padding: 14,
                                background: acceptedLegal ? 'rgba(16, 185, 129, 0.08)' : 'rgba(15, 25, 45, 0.5)',
                                border: `1.5px solid ${acceptedLegal ? 'rgba(16, 185, 129, 0.45)' : 'rgba(148, 163, 184, 0.3)'}`,
                                borderRadius: 14,
                                transition: 'all 0.25s ease',
                            }}>
                                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', userSelect: 'none' }}>
                                    <span
                                        onClick={(e) => { e.preventDefault(); setAcceptedLegal(v => !v); }}
                                        style={{
                                            flexShrink: 0,
                                            marginTop: 2,
                                            width: 22,
                                            height: 22,
                                            borderRadius: 6,
                                            border: `2px solid ${acceptedLegal ? '#10b981' : 'rgba(148, 163, 184, 0.6)'}`,
                                            background: acceptedLegal ? '#10b981' : 'transparent',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            color: '#fff',
                                            fontSize: 14,
                                            fontWeight: 900,
                                            transition: 'all 0.2s',
                                        }}
                                    >
                                        {acceptedLegal ? '✓' : ''}
                                    </span>
                                    <input
                                        type="checkbox"
                                        checked={acceptedLegal}
                                        onChange={(e) => setAcceptedLegal(e.target.checked)}
                                        style={{ position: 'absolute', opacity: 0, pointerEvents: 'none' }}
                                        aria-label={t('أقرّ بأنني قرأت ووافقت على شروط الاستخدام وسياسة الخصوصية وسياسة الاسترداد', 'I acknowledge I have read and agree to the Terms, Privacy Policy, and Refund Policy')}
                                    />
                                    <div style={{ fontSize: '0.82rem', lineHeight: 1.6, color: '#e2e8f0', fontWeight: 600 }}>
                                        {t('أُقرّ بأنني قرأت ووافقت على', 'I have read and agree to the')}{' '}
                                        <a
                                            href="/terms"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={(e) => e.stopPropagation()}
                                            style={{ color: '#38bdf8', fontWeight: 800, textDecoration: 'underline', textUnderlineOffset: 2 }}
                                        >
                                            {t('شروط الاستخدام', 'Terms of Service')}
                                        </a>
                                        {' '}{t('و', 'and the')}{' '}
                                        <a
                                            href="/privacy"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={(e) => e.stopPropagation()}
                                            style={{ color: '#38bdf8', fontWeight: 800, textDecoration: 'underline', textUnderlineOffset: 2 }}
                                        >
                                            {t('سياسة الخصوصية', 'Privacy Policy')}
                                        </a>
                                        {' '}{t('و', 'and the')}{' '}
                                        <a
                                            href="/refund"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={(e) => e.stopPropagation()}
                                            style={{ color: '#38bdf8', fontWeight: 800, textDecoration: 'underline', textUnderlineOffset: 2 }}
                                        >
                                            {t('سياسة الاسترداد', 'Refund Policy')}
                                        </a>
                                        {t(`، وأُقرّ بأنني أتممتُ ${MIN_AGE} عاماً، وأتعهّد بتحمّل المسؤولية الكاملة عن أي محتوى أنشره أو معاملة أُجريها على TAKI.`, `, I confirm I am at least ${MIN_AGE} years old, and I take full responsibility for any content I publish or transactions I make on TAKI.`)}
                                    </div>
                                </label>
                                <div style={{
                                    marginTop: 10,
                                    paddingTop: 10,
                                    borderTop: '1px solid rgba(148, 163, 184, 0.15)',
                                    fontSize: '0.75rem',
                                    color: 'rgba(180, 195, 220, 0.7)',
                                    lineHeight: 1.5,
                                    fontWeight: 500,
                                }}>
                                    {t(
                                        `⚖️ موافقتك توقيع إلكتروني ملزم وفقاً لنظام التعاملات الإلكترونية السعودي (المادة 7). يُسجَّل تاريخ الموافقة ووقتها وإصدار الوثائق (${TERMS_VERSION}) وعنوان الإنترنت كدليل قانوني.`,
                                        `⚖️ Your consent is a legally binding electronic signature under Saudi Electronic Transactions Law (Art. 7). The date, time, document version (${TERMS_VERSION}) and IP address are logged as legal evidence.`
                                    )}
                                </div>
                            </div>
                        )}

                        {/* v13.52 — bot check, sign-up only. Login is already
                            rate-limited per account; registration was the one
                            door a script could walk through unlimited times. */}
                        {/* v13.96 — الكابتشا تحرس الدخول والاستعادة على الخادم كما تحرس التسجيل،
                            فلا بدّ من الودجت في الوضعين. عرضُه في التسجيل وحده كان يترك
                            الدخول بلا رمز فيُرفض بـ«no captcha_token found». */}
                        <TurnstileWidget onToken={setCaptchaToken} isRTL={isRTL} resetSignal={captchaNonce} />

                        <button className="auth-submit" onClick={isLogin ? handleLoginSubmit : handleProceedToVerify} disabled={isSubmitDisabled} style={{ ...primaryButtonStyle, background: isSubmitDisabled ? 'rgba(15,23,42,0.2)' : activeBtnColor, opacity: buttonOpacity, marginTop: 16, cursor: isSubmitDisabled ? 'not-allowed' : 'pointer', boxShadow: isSubmitDisabled ? 'none' : activeBtnGlow, transition: 'all 0.3s cubic-bezier(0.4,0,0.2,1)' }}>
                            {loading ? t('جاري المعالجة...', 'Processing...') : isLogin ? t('تسجيل الدخول', 'Sign In') : t('إرسال كود التحقق', 'Send Verification Code')}
                        </button>
                        {!isLogin && !acceptedLegal && (
                            <div style={{
                                marginTop: 8,
                                fontSize: '0.75rem',
                                color: 'rgba(251, 191, 36, 0.95)',
                                textAlign: 'center',
                                fontWeight: 700,
                            }}>
                                ⚠️ {t('ضع علامة الموافقة على الشروط لإكمال التسجيل', 'Tick the agreement box to complete registration')}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    if (mode === 'reset') {
        const pwOk = pwIsStrong(newPw);
        const matchOk = pwOk && newPw === newPw2;
        const codeOk = identityProven === true || normalizeArabicNumerals(resetCode).replace(/\D/g, '').length === 6;
        return (
            <div ref={bandRef} style={commonContainerStyle}>
                {/* ⚠️ لا نستعمل cardStyle هنا: هو مصمَّم للبطاقات الأفقية
                    (display:flex + alignItems:center بلا flexDirection) فيصفّ
                    الحقول في سطر واحد بدل عمود — وهذا ما كسر الشاشة أول مرة. */}
                <div style={{
                    maxWidth: 440, width: '100%', padding: 28, marginTop: 40,
                    display: 'flex', flexDirection: 'column',
                    border: '1px solid rgba(80, 80, 90, 0.2)', borderRadius: 28,
                    background: 'rgba(80, 80, 90, 0.15)',
                    backdropFilter: 'blur(24px) saturate(180%)',
                    WebkitBackdropFilter: 'blur(24px) saturate(180%)', color: 'white',
                }}>
                    <h1 style={{ fontSize: '1.6rem', fontWeight: 900, textAlign: 'center', marginBottom: 8 }}>
                        {t('تعيين كلمة مرور جديدة', 'Set a new password')}
                    </h1>
                    <p style={{ textAlign: 'center', opacity: 0.7, fontSize: '0.9rem', marginBottom: 6 }}>
                        {identityProven === null
                            ? t('لحظة… نتحقّق من حالتك.', 'One moment… checking your status.')
                            : identityProven
                            ? t('تحقّقنا من هويتك. اختر كلمة مرور جديدة لحسابك.',
                                'Your identity is verified. Choose a new password.')
                            : t('أدخل الرمز الذي وصلك في البريد، ثم كلمة المرور الجديدة.',
                                'Enter the code from your email, then your new password.')}
                    </p>
                    {/* v14.01 — إظهار وجهة الرمز: يقطع الشكّ «هل وصل للبريد الصحيح؟»
                        ويكشف فوراً لو أُرسل لحساب غير المقصود. مُقنَّع لحماية الهوية. */}
                    {identityProven === false && (resetEmail || resetMasked) && (
                        <p style={{ textAlign: 'center', fontSize: '0.8rem', marginBottom: 20, color: '#38bdf8' }}>
                            📧 {resetMasked || maskEmail(resetEmail)}
                        </p>
                    )}

                    {identityProven === false && (
                        <>
                            <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'block', marginBottom: 6 }}>
                                {t('الرمز من البريد', 'Code from the email')}
                            </label>
                            <input
                                value={resetCode}
                                onChange={e => setResetCode(e.target.value)}
                                inputMode="numeric"
                                maxLength={7}
                                placeholder="— — — — — —"
                                style={{ ...inputStyle, textAlign: 'center', fontSize: '1.5rem', letterSpacing: 8, fontWeight: 900, marginBottom: 18 }}
                            />
                        </>
                    )}

                    <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'block', marginBottom: 6 }}>
                        {t('كلمة المرور الجديدة', 'New password')}
                    </label>
                    <PasswordField value={newPw} onChange={setNewPw} isRTL={isRTL} />

                    <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'block', margin: '16px 0 6px' }}>
                        {t('تأكيد كلمة المرور', 'Confirm password')}
                    </label>
                    <PasswordField value={newPw2} onChange={setNewPw2} isRTL={isRTL} hideChecklist
                                   onEnter={() => { if (matchOk && codeOk) handleSetNewPassword(); }} />
                    <div style={{ fontSize: '0.75rem', margin: '6px 0 20px', color: matchOk ? '#10b981' : '#94a3b8' }}>
                        {matchOk ? '✅ ' : '⚪️ '}{t('الكلمتان متطابقتان', 'Passwords match')}
                    </div>

                    <button onClick={handleSetNewPassword} disabled={loading || !matchOk || !codeOk}
                            style={{ ...primaryButtonStyle, opacity: (loading || !matchOk || !codeOk) ? 0.5 : 1,
                                     cursor: (loading || !matchOk || !codeOk) ? 'not-allowed' : 'pointer' }}>
                        {loading ? t('جارٍ الحفظ…', 'Saving…') : t('حفظ كلمة المرور', 'Save password')}
                    </button>

                    {/* v14.01 — إعادة الإرسال **من داخل الشاشة**: كل طلب جديد يُبطل
                        الرمز السابق، وكان الرجوع للخلف وإعادة الطلب يترك المستخدم
                        بورقتين ولا يعرف أيّهما الحيّ — وهو سبب «الرمز غير صحيح». */}
                    {/* الكابتشا لازمة هنا: إعادة الإرسال تنادي /recover المحروس. */}
                    {identityProven === false && (
                        <TurnstileWidget onToken={setCaptchaToken} isRTL={isRTL} resetSignal={captchaNonce} />
                    )}
                    {identityProven === false && (
                        <button onClick={handleResendResetCode} disabled={loading}
                                style={{ width: '100%', marginTop: 14, padding: 12, borderRadius: 14,
                                         background: 'rgba(80, 80, 90, 0.2)', border: '1px solid rgba(80, 80, 90, 0.25)',
                                         color: '#38bdf8', fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem' }}>
                            {t('🔄 إرسال رمز جديد (يُلغي السابق)', '🔄 Send a new code (cancels the previous)')}
                        </button>
                    )}

                    <button onClick={() => { clearPasswordRecovery(); setMode('login'); }}
                            style={{ width: '100%', marginTop: 10, background: 'none', border: 'none',
                                     color: '#38bdf8', fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem' }}>
                        {t('◀ رجوع لتسجيل الدخول', '◀ Back to sign in')}
                    </button>
                </div>
            </div>
        );
    }

    if (mode === 'verify') {
        return (
            <div ref={bandRef} style={commonContainerStyle}>
                <style>{`
                    @keyframes fadeUp { from{opacity:0;transform:translateY(20px)} to{opacity:1;transform:translateY(0)} }
                    @keyframes float { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-8px)} }
                    @keyframes pulse2 { 0%,100%{opacity:0.5} 50%{opacity:1} }
                    .verify-btn:hover:not(:disabled) { transform:translateY(-2px); box-shadow:0 8px 30px var(--primary-glow) !important; }
                    .verify-action:hover { background:rgba(80, 80, 95, 0.12) !important; border-color:rgba(80, 80, 95, 0.25) !important; }
                `}</style>
                <TopHeader />
                <div style={{ marginTop: 80, textAlign: 'center', maxWidth: 420, width: '100%', padding: '0 20px', animation: 'fadeUp 0.6s ease-out' }}>
                    <div style={{ fontSize: '4rem', marginBottom: 20, animation: 'float 3s ease-in-out infinite' }}>✉️</div>
                    <h2 style={{ fontSize: '1.7rem', fontWeight: 900, marginBottom: 10, letterSpacing: -0.5 }}>{t('أكد حسابك', 'Confirm Your Account')}</h2>
                    <p style={{ opacity: 0.8, lineHeight: 1.7, marginBottom: 16, fontSize: '0.9rem', color: '#cbd5e1' }}>
                        {t('لقد أرسلنا إليك رابط تحقق إلى:', 'We sent a verification link to:')}<br />
                        <strong style={{ color: '#10b981', fontSize: '1rem' }}>{email}</strong>
                    </p>

                    {/* Bilingual waiting message */}
                    <div style={{ background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.35)', borderRadius: 16, padding: '16px 20px', marginBottom: 28, animation: 'pulse2 3s ease-in-out infinite' }}>
                        <p style={{ color: '#10b981', fontWeight: 700, fontSize: '0.9rem', margin: 0, lineHeight: 1.6 }}>
                            {t('افتح بريدك الإلكتروني واضغط على الرابط للتأكيد', 'Open your email and click the verification link')}
                        </p>
                        <p style={{ color: 'rgba(100, 100, 115, 0.5)', fontSize: '0.78rem', marginTop: 8, lineHeight: 1.5 }}>
                            {t('بمجرد التحقق سيتم تسجيل دخولك تلقائياً — حتى لو فتحت الرابط من تطبيق آخر', 'Once verified, you\'ll be logged in automatically — even if you open the link from another app')}
                        </p>
                    </div>

                    <div style={{ background: 'rgba(80, 80, 90, 0.15)', padding: 28, borderRadius: 24, border: '1px solid rgba(80, 80, 90, 0.2)', marginBottom: 24, backdropFilter: 'blur(20px)' }}>
                        <p style={{ fontSize: '0.88rem', marginBottom: 16, fontWeight: 700, opacity: 0.7 }}>{t('✅ الخيار الأساسي: اضغط على الرابط في الإيميل', '✅ Main option: Click the link in your email')}</p>
                        <div style={{ height: 1, background: 'linear-gradient(to right, transparent, rgba(80, 80, 90, 0.3), transparent)', margin: '16px 0' }} />
                        <p style={{ fontSize: '0.82rem', marginBottom: 14, fontWeight: 600, opacity: 0.5 }}>{t('أو إذا وصلك كود من 6 أرقام أدخله هنا:', 'Or if you received a 6-digit code, enter it here:')}</p>

                        <input
                            autoFocus value={code} onChange={e => {
                                let val = normalizeArabicNumerals(e.target.value).replace(/\D/g, '');
                                setCode(val);
                            }}
                            placeholder="— — — — — —" style={{ ...inputStyle, textAlign: 'center', fontSize: '1.6rem', letterSpacing: 10, fontWeight: 900, marginBottom: 20, padding: '18px', borderRadius: 16, background: 'rgba(80, 80, 90, 0.2)' }}
                            maxLength={6}
                            onKeyDown={e => { if (e.key === 'Enter') handleVerifySubmit(); }}
                        />

                        {/* v13.98 — ودجت خاص بشاشة التحقّق: زر «إعادة إرسال الكود»
                            ينادي /resend وهو من المسارات التي تحرسها الكابتشا. بدونه
                            يفشل الزر بـ«no captcha_token found» — نفس فخّ v13.96. */}
                        <TurnstileWidget onToken={setCaptchaToken} isRTL={isRTL} resetSignal={captchaNonce} />

                        <button className="verify-btn" onClick={handleVerifySubmit} disabled={loading} style={{ ...primaryButtonStyle, opacity: loading ? 0.6 : 1, boxShadow: '0 4px 20px var(--primary-glow)', transition: 'all 0.3s cubic-bezier(0.4,0,0.2,1)' }}>
                            {loading ? t('جاري التحقق...', 'Verifying...') : t('تأكيد الكود الرقمي', 'Confirm Code')}
                        </button>
                    </div>

                    <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
                        <button
                            className="verify-action"
                            onClick={handleResendVerification}
                            disabled={resending}
                            style={{ flex: 1, padding: '14px', borderRadius: 14, background: 'rgba(80, 80, 90, 0.2)', border: '1px solid rgba(80, 80, 90, 0.2)', color: '#38bdf8', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', opacity: resending ? 0.5 : 1, backdropFilter: 'blur(10px)', transition: 'all 0.3s' }}
                        >
                            {resending ? '⏳...' : t('📧 إعادة إرسال', '📧 Resend Code')}
                        </button>
                        <button
                            className="verify-action"
                            onClick={() => window.location.reload()}
                            style={{ flex: 1, padding: '14px', borderRadius: 14, background: 'rgba(80, 80, 90, 0.2)', border: '1px solid rgba(80, 80, 90, 0.2)', color: 'rgba(150, 150, 150, 0.8)', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer', backdropFilter: 'blur(10px)', transition: 'all 0.3s' }}
                        >
                            {t('🔄 تحديث', '🔄 Refresh')}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return null;
};

const cardStyle: React.CSSProperties = { padding: 28, border: '1px solid rgba(80, 80, 90, 0.2)', borderRadius: 28, background: 'rgba(80, 80, 90, 0.15)', backdropFilter: 'blur(24px) saturate(180%)', color: 'white', display: 'flex', alignItems: 'center', gap: 20, transition: 'all 0.4s cubic-bezier(0.4,0,0.2,1)', cursor: 'pointer', WebkitBackdropFilter: 'blur(24px) saturate(180%)' };
const methodButtonStyle: React.CSSProperties = { padding: '16px 20px', borderRadius: 18, border: '1px solid rgba(80, 80, 90, 0.2)', background: 'rgba(80, 80, 90, 0.2)', backdropFilter: 'blur(20px)', color: 'white', fontWeight: 700, fontSize: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, transition: 'all 0.3s ease', cursor: 'pointer' };
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.82rem', marginBottom: 8, opacity: 0.55, fontWeight: 500, letterSpacing: 0.3 };
const inputStyle: React.CSSProperties = { width: '100%', padding: '15px 18px', borderRadius: 14, background: 'rgba(80, 80, 90, 0.2)', border: '1.5px solid rgba(80, 80, 90, 0.2)', color: 'white', outline: 'none', backdropFilter: 'blur(10px)', transition: 'all 0.3s cubic-bezier(0.4,0,0.2,1)', fontSize: '0.95rem', fontFamily: 'inherit' };
const primaryButtonStyle: React.CSSProperties = { width: '100%', padding: 17, borderRadius: 16, background: 'var(--primary)', color: 'white', border: 'none', fontWeight: 800, fontSize: '1.05rem', transition: 'all 0.3s cubic-bezier(0.4,0,0.2,1)', cursor: 'pointer', letterSpacing: 0.3 };

export default Register;