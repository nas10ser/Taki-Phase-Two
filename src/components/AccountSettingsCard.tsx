/**
 * AccountSettingsCard — تعديل الاسم / الجوال / الإيميل / كلمة السر.
 *
 * v13.77 — أُعيدت كتابة طبقة الأمان بعد جرد كشف أربع ثغرات حقيقية في نسخة
 * v11.19. القاعدة المتّبعة في المنصّات الجادّة: **أي تغيير يمسّ هوية الدخول
 * (جوال · إيميل · كلمة سر) يتطلّب إعادة مصادقة بكلمة السر الحالية**، ولا يُكتب
 * أي مُعرِّف في قاعدتنا قبل أن يؤكّده صاحبه.
 *
 * الثغرات التي سُدّت:
 *
 *  ١) 🔴 تغيير كلمة السر بلا تحقّق لحسابات الجوال. كان الشرط:
 *        if (user.email) { …signInWithPassword… }
 *     وتاكي منصّة **جوال أولاً**؛ كثير من الحسابات لا يحمل ملفها إيميلاً، فكان
 *     الشرط يسقط و**تُغيَّر كلمة السر بلا أي تحقّق**. أي جلسة مسروقة (جهاز
 *     مفتوح، توكن مسرّب) تتحوّل إلى استيلاء دائم على الحساب — وهو عين ما كتب
 *     التعليق أنه يمنعه. الآن نقرأ بريد المصادقة من **الجلسة الحيّة** لا من
 *     الملف الشخصي (كل حساب في GoTrue له بريد ولو لم يظهر في ملفه)، وإن تعذّر
 *     نرفض التغيير — **الفشل مُغلق لا مفتوح**.
 *
 *  ٢) 🔴 الإيميل غير المؤكَّد كان يُكتب في جدول `users` فوراً. نتيجتان: من لم
 *     يضغط رابط التأكيد يصير جدولنا يقول بريداً وGoTrue يقول آخر فينكسر الدخول
 *     بالإيميل؛ ومن سرق جلسةً يكتب بريده هو في ملف الضحية بلا تأكيد. الآن
 *     المصدر الوحيد للحقيقة هو `auth.users` بعد التأكيد، ومشغّل
 *     `on_auth_user_updated` (v13.76) يُنزل القيمة المؤكَّدة إلى جدولنا وحده.
 *
 *  ٣) الجوال والإيميل كانا يُغيَّران بلا إعادة مصادقة — والجوال هو **مُعرِّف
 *     الدخول** في تاكي (`find_email_by_phone`)، فتغييره من جلسة مسروقة يحوّل
 *     الدخول للمهاجم. صارا يتطلّبان كلمة السر الحالية.
 *
 *  ٤) بعد تغيير كلمة السر لم تكن الجلسات الأخرى تُنهى — فمن سرق الجلسة يبقى
 *     داخلاً رغم تغيير الضحية لكلمتها. الآن تُنهى كل الجلسات الأخرى فوراً.
 *
 * وأُضيف: حدّ لمحاولات كلمة السر الخاطئة (تهدئة محلية فوق حدّ GoTrue)، وقياس
 * قوة كلمة السر، ورسالة عربية واضحة حين يكون الجوال مسجّلاً لحساب آخر (قيد
 * `users_phone_key` كان يعيد خطأ بوستجرس خاماً).
 */
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { supabase } from '../services/supabaseClient';
import { arCount, SECONDS } from '../utils/arPlural';
import { normalizeArabicNumerals } from '../utils/helpers';
import { samePhone } from '../../shared/phone';
import { phoneChangePatch, ProfileWriteError, readAccountBasics } from '../repositories/profileWrite';
import type { AccountBasics } from '../repositories/profileWrite';
import { authService } from '../services/authService';
import {
    accountErrorText, emailChangeSentText, emailPendingText, EMAIL_CHANGE_NOTE, isSyntheticAuthEmail, renameRequestText, SYNTHETIC_ACCOUNT_TEXT, isWrongPassword,
    LocalizedError,
} from '../utils/accountEdit';
import TurnstileWidget from './TurnstileWidget';
import PasswordField, { pwIsStrong, pwChecks } from './PasswordField';
import MerchantPhoneStep from './MerchantPhoneStep';
import { otpFixFirst, otpNotNeeded, useMerchantOtp } from '../hooks/useMerchantOtp';
import type { OtpPassed } from '../hooks/useMerchantOtp';
import { otpRefusalText } from '../services/merchantOtp';

type Section = 'name' | 'phone' | 'email' | 'password' | null;

/** رقمٌ جديدٌ ينتظر رمزَه: صاحبُه، وما كان سيُكتب له لو لم يلزم الرمز. */
interface PendingPhone { owner: string; phone: string; patch: ReturnType<typeof phoneChangePatch>['patch']; storeToo: boolean }

/** أقصى محاولات خاطئة لكلمة السر الحالية قبل تهدئة إجبارية. */
const MAX_REAUTH_TRIES = 5;
const COOLDOWN_MS = 60_000;

const AccountSettingsCard: React.FC = () => {
    const { user, language, updateProfile, refreshPhones, platformSettings, customAlert } = useApp();
    const isRTL = language === 'ar';
    const [open, setOpen] = useState<Section>(null);
    const [busy, setBusy] = useState(false);

    const [name, setName] = useState(user?.name || '');
    const [shop, setShop] = useState(user?.shop || '');
    const [phone, setPhone] = useState(user?.phone || '');
    const [email, setEmail] = useState(user?.email || '');
    const [currentPw, setCurrentPw] = useState('');
    // v13.99 — إعادة المصادقة تنادي signInWithPassword أي المسار /token، وهو
    // **محروس بالكابتشا** منذ v13.98. بدون رمز يفشل تغيير الجوال والإيميل
    // وكلمة السر جميعاً بخطأ «no captcha_token found». الرمز يُستهلك مرة
    // واحدة، فنجدّد التحدّي بعد كل محاولة.
    const [captchaToken, setCaptchaToken] = useState('');
    const [captchaNonce, setCaptchaNonce] = useState(0);
    const renewCaptcha = () => { setCaptchaToken(''); setCaptchaNonce(n => n + 1); };
    const [newPw, setNewPw] = useState('');
    const [confirmPw, setConfirmPw] = useState('');

    // تهدئة محلية: تمنع تجربة كلمات سر بالتسلسل من داخل الصفحة.
    const [failedTries, setFailedTries] = useState(0);
    const [cooldownUntil, setCooldownUntil] = useState(0);
    /**
     * v17.47 — جوّالُ التاجر الجديد يُثبَت برمزٍ قبل أن يصير جوّالَه (حين يكون التحقّقُ مشغَّلاً). والقديمُ باقٍ في الحساب حتى يصحّ
     * الرمز: يحفظ الخادمُ الجديدَ لحظتَها، فلا يُكتب من هنا ثانيةً — ومن أغلق القسمَ أو أخطأ الرمزَ لم يتغيّر له شيء.
     */
    const [pending, setPending] = useState<PendingPhone | null>(null);
    const otp = useMerchantOtp({ purpose: 'change_phone', phone: pending?.phone ?? '', owner: pending?.owner });
    /** أيُّ فتحةٍ للأقسام هذه: تزيد مع كلّ فتحٍ وإغلاق، فيُعرف أن قسماً طُلب منه الرمزُ تُرك. */
    const visit = useRef(0);
    // v17.32 — طلبُ تغيير بريدٍ معلّق (`new_email` في GoTrue): يُقرأ عند فتح القسم ويُعرض.
    const [pendingEmail, setPendingEmail] = useState<string | null>(null);

    /**
     * 🔴 v17.32 (SEG32-4) — القسمُ المفتوح يخصّ الحسابَ الذي مُلئت حقولُه منه (`openFor`). تبويبٌ آخر يخرج ويدخل بحسابٍ
     * آخر فيتبدّل الحسابُ هنا في مكانه، والحقولُ ما زالت تحمل ما كُتب للأوّل: كان «حفظ الاسم» يكتب اسمَ الأوّل في
     * صفّ الثاني ويطلب تغييرَ اسم متجره (قاسه المراجعُ بالمكوّن الحقيقيّ). ⇒ القسمُ يُغلق عند التبدّل، وكلُّ كتابةٍ
     * تُسأل قبلها: هل ما زال صاحبُ الجلسة هو صاحبَ القسم؟ (`updateProfile(…, expectId)` · `reauthenticate` · `stillOwner`).
     * 🪤 وصاحبُ القسم يُلتقط **لحظةَ الضغط** (`const owner = openFor.current`) لا عند كلّ كتابة: حفظٌ في الطريق
     *    والحسابُ يتبدّل ثمّ يُفتح قسمٌ للثاني — فقراءةُ المرجع بعد الانتظار تُعطي الثاني، فيمرّ ما كُتب للأوّل.
     */
    const openFor = useRef<string | null>(null);
    // وما كُتب فيه — كلمةُ السرّ معه — يُمسح عند فتحه التالي (`toggleSection`)، فلا يُعرض للثاني شيءٌ كتبه الأوّل.
    useEffect(() => {
        if (open && openFor.current !== (user?.id ?? null)) setOpen(null);
    }, [user?.id, open]);
    // 🔴 v17.32 (VB-6) — والمحاولاتُ الخاطئة ومهلتُها لحسابها: البطاقةُ لا يُعاد تركيبُها عند التبدّل، فكان الثاني يُطالَب
    //    بانتظار ما أخطأه الأوّل. وتُصفَّر حين يتبدّل المعرّفُ وحده — لا حين يُجدَّد الرمزُ أو يُحدَّث الحسابُ نفسُه.
    useEffect(() => { setFailedTries(0); setCooldownUntil(0); }, [user?.id]);

    if (!user) return null;
    /** صاحبُ الجلسة الآن (ذاكرةُ المصادقة تتبدّل قبل حالة React) هو `owner` — مَن فُتح له القسمُ لحظةَ الضغط. */
    const stillOwner = (owner: string): boolean => !!owner && (authService.getUser()?.id ?? user.id) === owner;
    // حسابُ تيليجرام بلا كلمة سرّ: لا يُطلب منه ما لا يملكه، ولا يُعرض بريدُه المصطنع كأنه بريدُه.
    const passwordless = isSyntheticAuthEmail(user.email);

    /** لا خطوةَ تنتظر رمزاً، ولا جوابٌ في الطريق يفتحها بعد الآن. */
    const dropPending = () => { visit.current++; setPending(null); otp.reset(); };

    const close = () => {
        setOpen(null);
        openFor.current = null;
        dropPending();
        setCurrentPw(''); setNewPw(''); setConfirmPw(''); renewCaptcha();
    };

    /**
     * إعادة المصادقة — البوابة الوحيدة لكل تغيير يمسّ هوية الدخول.
     *
     * تقرأ بريد المصادقة من **الجلسة الحيّة** لا من الملف الشخصي: حسابات
     * الجوال في تاكي تدخل عبر `find_email_by_phone` فلها بريد في GoTrue ولو
     * كان حقل `email` في ملفها فارغاً. الاعتماد على الملف هو ما فتح الثغرة (١).
     *
     * ترمي عند الفشل — فلا يمكن لمسار استدعاء أن «ينسى» فحص النتيجة.
     */
    const reauthenticate = async (password: string, owner: string): Promise<string> => {
        if (Date.now() < cooldownUntil) {
            const secs = Math.ceil((cooldownUntil - Date.now()) / 1000);
            throw new LocalizedError(isRTL
                ? `محاولات كثيرة خاطئة — انتظر ${arCount(secs, SECONDS, true)} ثم أعد المحاولة.`
                : `Too many failed attempts — wait ${secs}s and try again.`);
        }
        if (!password) {
            throw new LocalizedError(isRTL ? 'أدخل كلمة السر الحالية للتحقق.' : 'Enter your current password.');
        }

        const { data, error: sessErr } = await supabase.auth.getUser();
        // SEG32-4 — كلمةُ السرّ كُتبت لصاحب القسم: لا تُجرَّب على جلسةِ حسابٍ آخر (ولا تُحسب عليه محاولةً خاطئة).
        if (data?.user?.id && data.user.id !== owner) throw new ProfileWriteError('account_changed');
        const authEmail = data?.user?.email;
        // 🔴 v17.32 — حسابُ تيليجرام لم يعرف كلمةَ سرّه قطّ: لا تُحسب محاولتُه «خاطئة» ولا يُهدَّأ.
        if (authEmail && isSyntheticAuthEmail(authEmail)) throw new LocalizedError(SYNTHETIC_ACCOUNT_TEXT[isRTL ? 0 : 1]);
        if (sessErr || !authEmail) {
            // فشل مُغلق: لا نُكمل بلا تحقّق مهما كان السبب.
            throw new LocalizedError(isRTL
                ? 'تعذّر التحقّق من جلستك. سجّل خروجاً ثم دخولاً وأعد المحاولة.'
                : 'Could not verify your session. Sign out, sign in again, and retry.');
        }

        const { error } = await supabase.auth.signInWithPassword({ email: authEmail, password, options: captchaToken ? { captchaToken } : undefined } as any);
        if (error) {
            // 🔴 v17.32 — لا «غيرُ صحيحة» ولا محاولةٌ محسوبة إلّا لما رفضه الخادمُ لأجل الكلمة (`isWrongPassword`):
            //    تحقّقُ «لست روبوتاً» والشبكةُ والضغطُ تُترجَم في `humanError` بأسبابها.
            if (!isWrongPassword(error)) throw error;
            // v17.32 (VB-6) — وكلمةُ حسابٍ تبدّل وهي في الطريق: لا تُحسب على الحاضر ولا تُهدّئه، ولا يُقال له «غيرُ صحيحة» —
            //    لم يكتب شيئاً. يُقال ما وقع، كما يقوله التحقّقُ قبلها (`account_changed`).
            if (!stillOwner(owner)) throw new ProfileWriteError('account_changed');
            const tries = failedTries + 1;
            setFailedTries(tries);
            if (tries >= MAX_REAUTH_TRIES) {
                setCooldownUntil(Date.now() + COOLDOWN_MS);
                setFailedTries(0);
            }
            throw new LocalizedError(isRTL ? 'كلمة السر الحالية غير صحيحة.' : 'Current password is incorrect.');
        }
        setFailedTries(0);
        return authEmail;
    };

    /** رسالةٌ مفهومةٌ بلغة الواجهة بدل نصّ الخادم الخامّ (`utils/accountEdit.ts`). */
    const humanError = (e: any): string => accountErrorText(e, !isRTL);

    const saveName = async () => {
        if (busy) return;
        const owner = openFor.current ?? '';
        // A: control chars are stripped via escape sequences, never raw bytes.
        // A raw byte turns the file binary in git and breaks grep and review.
        const trimmed = name.replace(/[\u0000-\u001F\u007F]/g, '').trim();
        if (trimmed.length < 2 || trimmed.length > 60) {
            await customAlert(isRTL ? 'الاسم يجب أن يكون بين حرفين و٦٠ حرفاً.' : 'Name must be 2–60 characters.');
            return;
        }
        setBusy(true);
        try {
            // v14.36 — اسم المتجر لم يعد يُكتب مباشرةً (قرار ناصر: التوثيق أولاً).
            // 🪤 وكان الحفظ يقول «✅ تم حفظ الاسم» بينما **لا يصل عروض التاجر نفسه**:
            // لكل عرض نسخة مجمّدة من الاسم. الآن الاسم مصدرٌ واحد، وتغييره طلبٌ
            // يبتّ فيه الأدمن — والتغيير المباشر يرفضه حارس في القاعدة.
            const wantsRename = user.userType === 'seller'
                && shop.trim() && shop.trim() !== (user.shop || '');
            await updateProfile({ name: trimmed }, owner);

            if (wantsRename && !stillOwner(owner)) {
                // طلبُ تغيير الاسم يُرسَل باسم صاحب الجلسة — وقد صار غيرَ مَن كُتب له.
                await customAlert('✅ ' + (isRTL ? 'حُفظ اسمك' : 'Name saved') + '\n\n⚠️ ' + new ProfileWriteError('account_changed').message);
            } else if (wantsRename) {
                const { data, error: rnErr } = await supabase.rpc('merchant_request_store_name', {
                    p_name: shop.trim(), p_reason: null,
                });
                const d: any = data || {};
                if (!rnErr && d.ok) {
                    await customAlert(isRTL
                        ? '✅ حُفظ اسمك.\n\n🏷 وطلب تغيير اسم المتجر أُرسل لإدارة تاكي — يصلك إشعار بالقرار. اسمك الحالي يبقى ظاهراً حتى يُعتمد.'
                        : '✅ Name saved.\n\n🏷 Your store-rename request was sent to TAKI for review.');
                } else {
                    // 🔴 v17.32 — رموزُ الدالّة كلُّها (كان `BAD_WORDS` يُقال «تعذّر إرسال الطلب»)، وخطأُ النداء
                    //    نفسُه لا يُقرأ «لا رمز».
                    const why = renameRequestText(rnErr ? '' : d.error, !isRTL);
                    await customAlert('✅ ' + (isRTL ? 'حُفظ اسمك' : 'Name saved') + '\n\n⚠️ ' + why);
                }
            } else {
                await customAlert(isRTL ? '✅ تم حفظ الاسم' : '✅ Name saved');
            }
            close();
        } catch (e: any) {
            renewCaptcha();
            await customAlert((isRTL ? 'فشل الحفظ: ' : 'Save failed: ') + humanError(e));
        } finally { setBusy(false); }
    };

    const sayPhoneSaved = (storeToo: boolean) => customAlert(isRTL
        ? '✅ تم حفظ رقم الجوال' + (storeToo ? '\n\n📞 وصار رقمُ التواصل الظاهر للزبائن في صفحة متجرك هو الرقمَ الجديد أيضاً.' : '')
        : '✅ Phone saved' + (storeToo ? '\n\n📞 The contact number customers see on your store page is now the new number too.' : ''));

    /**
     * v17.47 — يطلب رمزاً إلى الرقم الجديد ويفتح خطوتَه. `false`: لا يلزمه (المفتاحُ مطفأ · مشترٍ · قال الخادمُ إنها لا تلزم)،
     * فيُحفظ كما كان يُحفظ. ويرمي ما يُصحَّح في الحقل (رقمٌ لغيره · جلسةٌ انتهت).
     * 🪤 `at`: فتحةُ القسم لحظةَ الضغط. تركَه صاحبُه قبل الإرسال ⇒ لا رسالةَ لمن لا خانةَ له؛ وبعده ⇒ لا تُفتح خطوتُه، ولا
     *    يُمسح ما كتبه في القسم الذي فتحه (كلمةُ السرّ حقلٌ واحدٌ للأقسام كلِّها). وفي الحالين رقمُه كما هو.
     */
    const askForCode = async (row: AccountBasics, next: string, owner: string, at: number): Promise<boolean> => {
        if (!platformSettings.merchantPhoneOtp || row.userType === 'buyer') return false;
        if (visit.current !== at) return true;
        const sent = await otp.send(next, owner);
        if (otpNotNeeded(sent)) return false;
        if (otpFixFirst(sent)) throw new LocalizedError(otpRefusalText(sent)[isRTL ? 0 : 1]);
        if (visit.current === at) { setPending({ owner, phone: next, ...phoneChangePatch(row, next) }); setCurrentPw(''); }
        return true;
    };

    /**
     * اجتاز الرقمُ خطوتَه. صحّ الرمزُ ⇒ حفظه الخادمُ في حساب `job.owner`: تُقرأ الواجهةُ من الصفّ، وتعذّرُ قراءته ليس «فشلَ
     * الحفظ». أو قال الخادمُ إن الخطوةَ لا تلزم ⇒ يُكتب كما كان يُكتب.
     * 🪤 وقد يكون قسمُه أُغلق وهو في الطريق وفُتح غيرُه: لا يُغلق هنا إلّا قسمُ جوّاله هو، فلا يضيع ما كُتب في الآخر.
     */
    const phonePassed = async (job: PendingPhone, how: OtpPassed) => {
        const writing = how === 'not_needed';
        if (writing) setBusy(true);
        try {
            if (writing) {
                await updateProfile(job.patch, job.owner);
                await sayPhoneSaved(job.storeToo);
            } else {
                const row = await refreshPhones(job.owner).catch(() => null);
                if (row) await sayPhoneSaved(job.storeToo && samePhone(row.contactPhone, job.phone));
                else if (stillOwner(job.owner)) {
                    await customAlert(isRTL ? '✅ تم حفظ رقم الجوال.\n\nحدّث الصفحة ليظهر الرقم الجديد هنا.' : '✅ Phone saved.\n\nRefresh the page to see the new number here.');
                } else {
                    await customAlert(isRTL ? '✅ حُفظ رقم الجوال الجديد في الحساب الذي طلبتَه له، والحسابُ المسجَّل في هذا المتصفّح الآن غيرُه.'
                        : '✅ The new number was saved to the account you requested it for. A different account is now signed in on this browser.');
                }
            }
            setOpen(o => (o === 'phone' && openFor.current === job.owner ? null : o));
        } catch (e: any) {
            await customAlert((isRTL ? 'فشل الحفظ: ' : 'Save failed: ') + humanError(e));
        } finally { if (writing) setBusy(false); }
    };

    const savePhone = async () => {
        if (busy) return;
        const owner = openFor.current ?? '';
        const at = visit.current;
        const cleaned = normalizeArabicNumerals(phone).replace(/\D/g, '');
        if (!/^05\d{8}$/.test(cleaned)) {
            await customAlert(isRTL ? 'رقم الجوال يجب أن يبدأ بـ 05 ويتكون من 10 أرقام' : 'Phone must start with 05 and be 10 digits');
            return;
        }
        if (samePhone(cleaned, user.phone)) {
            await customAlert(isRTL ? 'هذا هو رقمك الحالي.' : 'This is already your number.');
            return;
        }
        setBusy(true);
        try {
            // الجوال مُعرِّف الدخول في تاكي — تغييره يحتاج إثبات ملكية الحساب.
            await reauthenticate(currentPw, owner);
            // 🔴 v17.32 — رقمُ التواصل العامّ يتبع الجوّالَ حين كان هو جوّالَ الدخول وحده (`phoneChangePatch`)،
            //    ويُقال ذلك لصاحب المتجر. ويُقرَّر على صفّ الحساب **الآن** لا على نسخة الذاكرة: رقمٌ غيّره
            //    جهازٌ آخر أو البوتُ بعد تحميل الصفحة كان يُقرأ قديماً فيُكتب رقمُ التواصل أو يُترك خطأً.
            const row = await readAccountBasics(owner);
            if (samePhone(cleaned, row.phone)) {
                await customAlert(isRTL ? 'هذا هو رقمك الحالي.' : 'This is already your number.');
                close();
                return;
            }
            if (await askForCode(row, cleaned, owner, at)) return;
            const { patch, storeToo } = phoneChangePatch(row, cleaned);
            await updateProfile(patch, owner);   // ومرآةُ صفحة المتجر في الذاكرة تتبع رقمَ التواصل هناك
            await sayPhoneSaved(storeToo);
            close();
        } catch (e: any) {
            renewCaptcha();
            await customAlert((isRTL ? 'فشل الحفظ: ' : 'Save failed: ') + humanError(e));
        } finally { setBusy(false); }
    };

    const saveEmail = async () => {
        if (busy) return;
        const owner = openFor.current ?? '';
        const cleaned = email.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
            await customAlert(isRTL ? 'بريد إلكتروني غير صالح' : 'Invalid email');
            return;
        }
        if (cleaned === (user.email || '').toLowerCase()) {
            await customAlert(isRTL ? 'هذا هو إيميلك الحالي' : 'This is already your email');
            return;
        }
        setBusy(true);
        try {
            const authEmail = await reauthenticate(currentPw, owner);
            if (cleaned === authEmail.toLowerCase()) {
                await customAlert(isRTL ? 'هذا هو إيميلك الحالي' : 'This is already your email');
                close();
                return;
            }
            if (!stillOwner(owner)) throw new ProfileWriteError('account_changed');
            const { error } = await supabase.auth.updateUser({ email: cleaned });
            if (error) throw error;
            // ⚠️ لا نكتب البريد في جدول `users` هنا عمداً — لم يُؤكَّد بعد.
            // مشغّل `on_auth_user_updated` (v13.76) ينزله بعد التأكيد وحده.
            // 🔴 v17.32 — رابطان لا رابطٌ واحد (قِيس على GoTrue: `utils/accountEdit.ts`).
            await customAlert(emailChangeSentText(authEmail, cleaned, !isRTL));
            close();
        } catch (e: any) {
            renewCaptcha();
            await customAlert((isRTL ? 'فشل تحديث الإيميل: ' : 'Email update failed: ') + humanError(e));
        } finally { setBusy(false); }
    };

    /** قوة كلمة السر — يعيد رسالة الخطأ أو null إن كانت مقبولة. */
    const passwordProblem = (pw: string): string | null => {
        // v14.01 — الشروط الخمسة نفسها المفروضة عند التسجيل **وعلى خادم جدة**.
        // كانت هنا قاعدة أضعف (حروف + أرقام فقط)، فكان تغيير كلمة السر من
        // الإعدادات باباً خلفياً لكلمة أضعف مما يقبله التسجيل.
        if (!pwIsStrong(pw)) {
            const c = pwChecks(pw);
            const missing = [
                !c.length && (isRTL ? '٨ أحرف' : '8 characters'),
                !c.uppercase && (isRTL ? 'حرف كبير' : 'an uppercase letter'),
                !c.lowercase && (isRTL ? 'حرف صغير' : 'a lowercase letter'),
                !c.number && (isRTL ? 'رقم' : 'a number'),
                !c.special && (isRTL ? 'رمز خاص' : 'a symbol'),
            ].filter(Boolean).join(isRTL ? ' · ' : ', ');
            return (isRTL ? 'ينقصها: ' : 'Missing: ') + missing;
        }
        if (/^(.)\1+$/.test(pw)) return isRTL ? 'كلمة السر ضعيفة جداً.' : 'Password is too weak.';
        // لا تكن جوالك أو بريدك — أول ما يجرّبه المهاجم.
        const localPart = (user.email || '').split('@')[0];
        if (user.phone && pw.includes(user.phone)) {
            return isRTL ? 'لا تجعل كلمة السر رقم جوالك.' : 'Do not use your phone number as the password.';
        }
        if (localPart && localPart.length >= 4 && pw.toLowerCase().includes(localPart.toLowerCase())) {
            return isRTL ? 'لا تجعل كلمة السر جزءاً من بريدك.' : 'Do not use part of your email as the password.';
        }
        return null;
    };

    const savePassword = async () => {
        if (busy) return;
        const owner = openFor.current ?? '';
        const problem = passwordProblem(newPw);
        if (problem) { await customAlert(problem); return; }
        if (newPw !== confirmPw) {
            await customAlert(isRTL ? 'كلمتا السر غير متطابقتين' : 'Passwords do not match');
            return;
        }
        if (newPw === currentPw) {
            await customAlert(isRTL ? 'كلمة السر الجديدة مطابقة للحالية.' : 'New password matches the current one.');
            return;
        }
        setBusy(true);
        try {
            // إلزامية لكل الحسابات بلا استثناء — هذه كانت الثغرة (١).
            await reauthenticate(currentPw, owner);

            if (!stillOwner(owner)) throw new ProfileWriteError('account_changed');
            const { error } = await supabase.auth.updateUser({ password: newPw });
            if (error) throw error;

            // إنهاء كل الجلسات الأخرى: من كان داخلاً بجلسة مسروقة يخرج فوراً،
            // وجلستك أنت على هذا الجهاز تبقى.
            let othersRevoked = true;
            try {
                const { error: soErr } = await supabase.auth.signOut({ scope: 'others' });
                if (soErr) othersRevoked = false;
            } catch { othersRevoked = false; }

            await customAlert(
                othersRevoked
                    ? (isRTL ? '✅ تم تغيير كلمة السر، وأُنهيت جلساتك على الأجهزة الأخرى.'
                             : '✅ Password changed, and your sessions on other devices were signed out.')
                    : (isRTL ? '✅ تم تغيير كلمة السر. (تعذّر إنهاء الجلسات الأخرى — سجّل خروجاً من الأجهزة الأخرى يدوياً.)'
                             : '✅ Password changed. (Could not sign out other devices — do it manually.)')
            );
            close();
        } catch (e: any) {
            renewCaptcha();
            await customAlert((isRTL ? 'فشل التغيير: ' : 'Change failed: ') + humanError(e));
        } finally { setBusy(false); }
    };

    /**
     * 🔴 v17.32 — حقولُ التحرير تُملأ من الحساب **عند فتح القسم** (درسُ v14.72): كانت تُهيَّأ مرّةً واحدة عند
     * أوّل رسمٍ للبطاقة — قبل أن يصل الحساب أحياناً — فتُفتح فارغةً أو بقيمٍ قديمة، ويُحفظ ما فيها.
     */
    const toggleSection = (id: Section) => {
        const next = open === id ? null : id;
        openFor.current = next ? user.id : null;
        setOpen(next);
        setCurrentPw(''); setNewPw(''); setConfirmPw(''); renewCaptcha();
        dropPending();
        if (!next) return;
        setName(user.name || '');
        setShop(user.shop || '');
        setPhone(user.phone || '');
        setEmail(passwordless ? '' : (user.email || ''));
        setPendingEmail(null);
        if (next === 'email' && !passwordless) {
            supabase.auth.getUser().then(({ data }) => {
                // 🔴 v17.32 (AUD-TQ-6) — الجوابُ لصاحب القسم المفتوح الآن وحده: قراءةُ الأوّل تتأخّر حتى يتبدّل الحسابُ ويفتح
                //    الثاني القسمَ، فكان طلبُ الأوّل المعلّقُ يُرسم في قسم الثاني (قِيس بالمكوّن: `test-account-card.js` ⑫).
                if (data?.user?.id !== openFor.current) return;
                const nx = data?.user?.new_email;
                setPendingEmail(nx && nx.toLowerCase() !== String(data?.user?.email || '').toLowerCase() ? nx : null);
            }).catch(() => { /* العرضُ اختياريّ: لا يمنع الطلب */ });
        }
    };

    const Row = ({ id, icon, label, value, action }: { id: Section; icon: string; label: string; value: string; action: string; }) => (
        <button
            onClick={() => toggleSection(id)}
            style={{
                width: '100%',
                padding: 14,
                borderRadius: 12,
                border: '1.5px solid var(--border-color)',
                background: open === id ? 'var(--gray-100)' : 'var(--card-bg)',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                cursor: 'pointer',
                textAlign: isRTL ? 'right' : 'left',
                color: 'var(--text-primary)',
            }}
        >
            <span style={{ fontSize: '1.1rem', width: 26, textAlign: 'center' }}>{icon}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>{label}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</div>
            </div>
            <span style={{ fontSize: '0.75rem', color: 'var(--primary)', fontWeight: 800 }}>{open === id ? '×' : action}</span>
        </button>
    );

    const inputStyle: React.CSSProperties = {
        width: '100%', padding: 12, borderRadius: 10, border: '1.5px solid var(--gray-200)',
        fontSize: '0.9rem', outline: 'none', background: 'var(--body-bg)', color: 'var(--text-primary)', fontWeight: 600
    };
    const primaryBtn: React.CSSProperties = {
        flex: 1, padding: 12, borderRadius: 12, background: 'var(--primary)', color: 'white',
        fontWeight: 900, border: 'none', fontSize: '0.95rem', cursor: 'pointer'
    };
    const ghostBtn: React.CSSProperties = {
        padding: '12px 18px', borderRadius: 12, background: 'var(--gray-100)', color: 'var(--text-secondary)',
        fontWeight: 800, border: 'none', fontSize: '0.9rem', cursor: 'pointer'
    };
    const noteStyle: React.CSSProperties = {
        fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 700, lineHeight: 1.6
    };

    /**
     * حقل «كلمة السر الحالية» — يظهر في كل قسم حسّاس بنصّ واحد موحّد.
     *
     * يُستدعى **كدالة** `{currentPasswordField()}` لا كمكوّن `<X />` عمداً:
     * المكوّن المُعرَّف داخل جسم مكوّن آخر يحمل هوية جديدة في كل رسم، فيرى React
     * نوعاً مختلفاً ويفكّ الشجرة ويعيد تركيبها — أي أن الحقل **يفقد التركيز بعد
     * كل حرف يُكتب فيه**. الاستدعاء كدالة يُدرج العناصر بلا حدّ مكوّن فلا يحدث
     * ذلك. (نفس درس TDZ في v10.61: ترتيب التعريف وشكله ليسا تفصيلاً تجميلياً.)
     */
    const currentPasswordField = () => (
        <>
            <div style={{ ...noteStyle, color: '#b45309' }}>
                🔒 {isRTL
                    ? 'هذا تغيير يمسّ دخولك للحساب، فنطلب كلمة السر الحالية للتأكد أنك أنت.'
                    : 'This changes how you sign in, so we ask for your current password.'}
            </div>
            <PasswordField
                value={currentPw}
                onChange={setCurrentPw}
                isRTL={isRTL}
                hideChecklist
                autoComplete="current-password"
                placeholder={isRTL ? 'كلمة السر الحالية' : 'Current password'}
                inputStyle={inputStyle}
            />
            <TurnstileWidget onToken={setCaptchaToken} isRTL={isRTL} resetSignal={captchaNonce} />
        </>
    );

    /** v17.32 — ما يُقال لحساب تيليجرام بدل حقل كلمة سرٍّ لا يملكها (يُستدعى كدالة لِما ذُكر أعلاه). */
    const passwordlessNote = () => (
        <>
            <div style={{ ...noteStyle, color: '#b45309' }}>🔒 {SYNTHETIC_ACCOUNT_TEXT[isRTL ? 0 : 1]}</div>
            <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={close} style={ghostBtn}>{isRTL ? 'إغلاق' : 'Close'}</button>
            </div>
        </>
    );

    /** v17.47 — بعد «حفظ الجوال»: الرقمُ الجديد ينتظر رمزَه، ويُقال إن الحاليَّ باقٍ حتى يصحّ (يُستدعى كدالة لِما ذُكر أعلاه). */
    const phoneStep = (job: PendingPhone) => (
        <>
            <div style={noteStyle}>
                {isRTL ? 'رقمك الجديد. ويبقى رقمك الحالي كما هو حتى يتمّ التحقق.' : 'Your new number. Your current number stays as it is until this one is verified.'}
            </div>
            <MerchantPhoneStep
                otp={otp}
                isRTL={isRTL}
                surface="card"
                ready
                field={<input type="tel" value={job.phone} readOnly aria-label={isRTL ? 'رقمك الجديد' : 'Your new number'} dir="ltr" style={inputStyle} />}
                inputStyle={inputStyle}
                labelStyle={{ ...noteStyle, display: 'block', marginBottom: 6 }}
                onPassed={how => { void phonePassed(job, how); }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
                {/* معطَّلٌ لحظةَ التحقّق: «إلغاء» لا يُلغي رقماً يحفظه الخادمُ الآن */}
                <button onClick={close} disabled={busy || otp.busy === 'verify'} style={{ ...ghostBtn, opacity: busy || otp.busy === 'verify' ? 0.6 : 1 }}>{isRTL ? 'إلغاء' : 'Cancel'}</button>
            </div>
        </>
    );

    return (
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', padding: 20, borderRadius: 20 }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 900, marginBottom: 15 }}>
                {isRTL ? '👤 بيانات الحساب' : '👤 Account Info'}
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Row
                    id="name"
                    icon="🪪"
                    label={isRTL ? 'الاسم' : 'Name'}
                    value={user.name || '—'}
                    action={isRTL ? 'تعديل' : 'Edit'}
                />
                {open === 'name' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, background: 'var(--body-bg)', borderRadius: 12 }}>
                        <input value={name} onChange={e => setName(e.target.value)} placeholder={isRTL ? 'الاسم الجديد' : 'New name'} maxLength={60} style={inputStyle} />
                        {user.userType === 'seller' && (
                            <input value={shop} onChange={e => setShop(e.target.value)} placeholder={isRTL ? 'اسم المتجر' : 'Shop name'} maxLength={60} style={inputStyle} />
                        )}
                        <div style={{ display: 'flex', gap: 8 }}>
                            <button onClick={saveName} disabled={busy} style={{ ...primaryBtn, opacity: busy ? 0.6 : 1 }}>
                                {busy ? (isRTL ? '⏳ جاري الحفظ...' : '⏳ Saving...') : (isRTL ? '💾 حفظ الاسم' : '💾 Save')}
                            </button>
                            <button onClick={close} style={ghostBtn}>{isRTL ? 'إلغاء' : 'Cancel'}</button>
                        </div>
                    </div>
                )}

                <Row
                    id="phone"
                    icon="📱"
                    label={isRTL ? 'رقم الجوال' : 'Phone'}
                    value={user.phone || '—'}
                    action={isRTL ? 'تعديل' : 'Edit'}
                />
                {open === 'phone' && pending && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, background: 'var(--body-bg)', borderRadius: 12 }}>
                        {phoneStep(pending)}
                    </div>
                )}
                {open === 'phone' && !pending && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, background: 'var(--body-bg)', borderRadius: 12 }}>
                        <input
                            type="tel"
                            value={phone}
                            onChange={e => setPhone(normalizeArabicNumerals(e.target.value).replace(/\D/g, ''))}
                            placeholder="05xxxxxxxx"
                            maxLength={10}
                            autoComplete="tel"
                            style={inputStyle}
                        />
                        <div style={noteStyle}>
                            {isRTL ? 'يبدأ بـ 05 ويتكون من 10 أرقام — وبه تسجّل دخولك.' : 'Starts with 05, 10 digits — you sign in with it.'}
                        </div>
                        {passwordless ? passwordlessNote() : (<>
                            {currentPasswordField()}
                            <div style={{ display: 'flex', gap: 8 }}>
                                <button onClick={savePhone} disabled={busy} style={{ ...primaryBtn, opacity: busy ? 0.6 : 1 }}>
                                    {busy ? (isRTL ? '⏳ جاري الحفظ...' : '⏳ Saving...') : (isRTL ? '💾 حفظ الجوال' : '💾 Save')}
                                </button>
                                <button onClick={close} style={ghostBtn}>{isRTL ? 'إلغاء' : 'Cancel'}</button>
                            </div>
                        </>)}
                    </div>
                )}

                <Row
                    id="email"
                    icon="✉️"
                    label={isRTL ? 'البريد الإلكتروني' : 'Email'}
                    value={passwordless ? '—' : (user.email || '—')}
                    action={isRTL ? 'تعديل' : 'Edit'}
                />
                {open === 'email' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, background: 'var(--body-bg)', borderRadius: 12 }}>
                        {passwordless ? passwordlessNote() : (<>
                            <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" style={inputStyle} />
                            {pendingEmail && <div style={{ ...noteStyle, color: '#b45309' }}>{emailPendingText(pendingEmail, !isRTL)}</div>}
                            <div style={noteStyle}>{EMAIL_CHANGE_NOTE[isRTL ? 0 : 1]}</div>
                            {currentPasswordField()}
                            <div style={{ display: 'flex', gap: 8 }}>
                                <button onClick={saveEmail} disabled={busy} style={{ ...primaryBtn, opacity: busy ? 0.6 : 1 }}>
                                    {busy ? (isRTL ? '⏳ جاري الإرسال...' : '⏳ Sending...') : (isRTL ? '📧 إرسال رابطَي التأكيد' : '📧 Send confirmation links')}
                                </button>
                                <button onClick={close} style={ghostBtn}>{isRTL ? 'إلغاء' : 'Cancel'}</button>
                            </div>
                        </>)}
                    </div>
                )}

                <Row
                    id="password"
                    icon="🔑"
                    label={isRTL ? 'كلمة السر' : 'Password'}
                    value={passwordless ? (isRTL ? 'لا كلمة سرّ (حسابُ تيليجرام)' : 'No password (Telegram account)')
                        : (isRTL ? '•••••• (يمكن تغييرها في أي وقت)' : '•••••• (Change anytime)')}
                    action={isRTL ? 'تغيير' : 'Change'}
                />
                {open === 'password' && passwordless && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, background: 'var(--body-bg)', borderRadius: 12 }}>
                        {passwordlessNote()}
                    </div>
                )}
                {open === 'password' && !passwordless && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, background: 'var(--body-bg)', borderRadius: 12 }}>
                        {currentPasswordField()}
                        <PasswordField
                            value={newPw}
                            onChange={setNewPw}
                            isRTL={isRTL}
                            placeholder={isRTL ? 'كلمة السر الجديدة' : 'New password'}
                            inputStyle={inputStyle}
                        />
                        {newPw.length > 0 && (
                            <div style={{ ...noteStyle, color: passwordProblem(newPw) ? '#dc2626' : '#059669' }}>
                                {passwordProblem(newPw) || (isRTL ? '✅ كلمة سر مقبولة' : '✅ Password looks good')}
                            </div>
                        )}
                        <PasswordField
                            value={confirmPw}
                            onChange={setConfirmPw}
                            isRTL={isRTL}
                            hideChecklist
                            placeholder={isRTL ? 'تأكيد كلمة السر الجديدة' : 'Confirm new password'}
                            inputStyle={inputStyle}
                        />
                        <div style={noteStyle}>
                            {isRTL
                                ? 'بعد التغيير ستُنهى جلساتك على الأجهزة الأخرى تلقائياً.'
                                : 'Your sessions on other devices will be signed out automatically.'}
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                            <button onClick={savePassword} disabled={busy} style={{ ...primaryBtn, opacity: busy ? 0.6 : 1 }}>
                                {busy ? (isRTL ? '⏳ جاري التغيير...' : '⏳ Changing...') : (isRTL ? '🔒 تغيير كلمة السر' : '🔒 Change password')}
                            </button>
                            <button onClick={close} style={ghostBtn}>{isRTL ? 'إلغاء' : 'Cancel'}</button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AccountSettingsCard;
