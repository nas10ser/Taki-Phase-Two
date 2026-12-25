import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useHistory } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { authService } from '../services/authService';
import { validationService } from '../services/validationService';
import { normalizeArabicNumerals } from '../utils/helpers';
import { accountErrorText } from '../utils/accountEdit';
import { useBandSurface } from '../utils/statusBand';
import { completionDefaults, mirrorAuthMetadata, planProfileCompletion, readAccountBasics } from '../repositories/profileWrite';
import { samePhone } from '../../shared/phone';
import { useCaptchaToken } from '../hooks/useCaptchaToken';
import { useMerchantOtp } from '../hooks/useMerchantOtp';
import type { OtpPassed } from '../hooks/useMerchantOtp';
import MerchantPhoneStep from '../components/MerchantPhoneStep';
import TurnstileWidget from '../components/TurnstileWidget';

// Shown after a user signs in via Google/Apple OAuth. The OAuth provider
// gives us email + name but never the Saudi phone number, the buyer/seller
// choice, or the shop name — so we collect those here before letting the
// user into the rest of the app. Existing email/password users skip this
// screen entirely because they fill the same fields during /register.
const CompleteProfile: React.FC = () => {
    const history = useHistory();
    const bandRef = useBandSurface();   // v17.30 — لوحُ شريط الحالة يرسم خلفيّةَ الشاشة
    const { user, language, customAlert, updateProfile, refreshPhones, platformSettings } = useApp();
    const isRTL = language === 'ar';
    const t = useCallback((ar: string, en: string) => (isRTL ? ar : en), [isRTL]);

    /**
     * 🔴 v17.32 — الشاشةُ تُكمل ما نقص ولا تُعيد كتابةَ ما في الحساب: كانت تبدأ فارغةً كلَّها، فتاجرٌ
     *    له جوّالٌ يكتبه فيُقال «مسجَّلٌ مسبقاً» (يُعَدّ صفُّه هو)، وله اسمُ متجرٍ يُعيد كتابتَه فيرفضه
     *    حارسُ تغيير الاسم. الآن يُعرض ما في الحساب، والتاجرُ لا يُسأل عن نوعه، واسمُ متجرٍ قائمٌ
     *    يُعرض ولا يُحرَّر. وما يُكتب يُقرَّر على صفّ الحساب لحظةَ الحفظ (`planProfileCompletion`).
     */
    const defaults = completionDefaults(user);
    // 🔴 v17.32 (SC-4) — رقمُ التواصل العامّ يتبع هذا الجوّال حين كان فارغاً أو هو جوّالَ الدخول نفسَه
    //    (`planProfileCompletion`)، فيظهر للزبائن في صفحة المتجر — يُقال ذلك هنا قبل الحفظ لا بعد النشر.
    const contactFollowsPhone = !String(user?.contactPhone || '').trim() || samePhone(user?.contactPhone, user?.phone);
    const [name, setName] = useState('');
    const [phone, setPhone] = useState(defaults.phone);
    const [userType, setUserType] = useState<'buyer' | 'seller' | ''>(defaults.seller ? 'seller' : '');
    const [shopName, setShopName] = useState('');
    // الحسابُ قد يصل بعد أوّل رسم (إعادةُ التحميل): الحقلُ يتبعه ما لم يكتب فيه صاحبُه.
    const nameEdited = useRef(false);
    const phoneEdited = useRef(false);
    useEffect(() => {
        if (!phoneEdited.current) setPhone(defaults.phone);
    }, [defaults.phone]);
    useEffect(() => {
        if (defaults.seller) setUserType('seller');
    }, [defaults.seller]);
    const [phoneError, setPhoneError] = useState('');
    const [phoneChecking, setPhoneChecking] = useState(false);
    const [loading, setLoading] = useState(false);

    /**
     * v17.47 — جوّالُ التاجر يُثبَت برمزٍ حين يكون التحقّقُ مشغَّلاً، والمشتري لا يُسأل عن شيء. وهو حالان: مَن يصير تاجراً من
     * حسابه (`register`: يربط الخادمُ التحقّقَ بحسابه، والقاعدةُ تطلبه عند «متابعة»)، وتاجرٌ ينقصه الجوّالُ (`change_phone`:
     * يحفظه الخادمُ لحظةَ صحّ الرمز). ورقمُ التاجر كما هو في حسابه لا يلزمه شيء.
     */
    const captcha = useCaptchaToken();
    const otp = useMerchantOtp({ purpose: defaults.seller ? 'change_phone' : 'register', phone, owner: user?.id, spend: defaults.seller ? undefined : captcha.spend });
    const otpOn = platformSettings.merchantPhoneOtp && userType === 'seller' && !otp.off;
    const otpSkip = defaults.seller && samePhone(phone, user?.phone);
    const phoneUnproven = otpOn && !otpSkip && otp.stage !== 'verified';

    // Match the Register page background so iOS rubber-band overscroll
    // doesn't expose the light --body-bg behind the navy gradient.
    useEffect(() => {
        const prevHtmlBg = document.documentElement.style.background;
        const prevBodyBg = document.body.style.background;
        document.documentElement.style.background = '#050a18';
        document.body.style.background = '#050a18';
        return () => {
            document.documentElement.style.background = prevHtmlBg;
            document.body.style.background = prevBodyBg;
        };
    }, []);

    // If no session, bounce to /register. Profile-complete users skip this screen.
    useEffect(() => {
        if (!user) {
            history.replace('/register');
            return;
        }
        // 🔴 v17.32 — الأدمنُ لا يُكمل هنا: الشاشةُ تكتب نوعَ الحساب، فكانت تُنزله مشترياً أو تاجراً.
        if (user.userType === 'admin') {
            history.replace('/admin');
            return;
        }
        const hasPhone = !!user.phone && user.phone.length >= 9;
        const hasShop = user.userType !== 'seller' || !!user.shop;
        if (hasPhone && hasShop) {
            history.replace(user.userType === 'seller' ? '/seller' : '/');
        }
    }, [user, history]);

    // Prefill name from the OAuth provider's metadata so the user doesn't
    // have to retype it. We still let them edit before submitting.
    useEffect(() => {
        if (user?.name && user.name !== 'مستخدم' && !nameEdited.current) {
            setName(user.name);
        }
    }, [user?.name]);

    const isPasswordRequired = false; // OAuth flow — no password collected here
    const isPhoneFormatValid = phone.length === 10 && phone.startsWith('05') && validationService.isValidPhone(phone);

    const handlePhoneChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const digits = normalizeArabicNumerals(e.target.value).replace(/\D/g, '').slice(0, 10);
        phoneEdited.current = true;
        setPhone(digits);
        if (digits.length === 0) { setPhoneError(''); return; }
        if (digits.length < 10) { setPhoneError(t('⚠️ يجب أن يتكون من 10 أرقام', '⚠️ Must be 10 digits')); return; }
        if (!digits.startsWith('05')) { setPhoneError(t('⚠️ يجب أن يبدأ بـ 05', '⚠️ Must start with 05')); return; }
        setPhoneError('');
    }, [t]);

    const handlePhoneBlur = useCallback(async () => {
        if (!isPhoneFormatValid) return;
        // رقمُ الحساب نفسُه ليس «مسجَّلاً مسبقاً»: الفحصُ يَعُدّ صفَّ صاحبه.
        if (samePhone(phone, user?.phone)) return;
        setPhoneChecking(true);
        try {
            const exists = await authService.checkPhoneExists(phone);
            if (exists) {
                setPhoneError(t('الجوال مسجل مسبقا', 'Phone is already registered'));
            }
        } catch {
            // ignore — final check happens on submit
        } finally {
            setPhoneChecking(false);
        }
    }, [phone, isPhoneFormatValid, t, user?.phone]);

    const handleSubmit = async () => {
        if (!user) return;
        if (!name.trim()) {
            await customAlert(t('يرجى إدخال الاسم الكامل', 'Please enter your full name'));
            return;
        }
        if (!userType) {
            await customAlert(t('يرجى اختيار نوع الحساب', 'Please choose account type'));
            return;
        }
        if (!isPhoneFormatValid) {
            setPhoneError(t('⚠️ رقم جوال غير صحيح', '⚠️ Invalid phone'));
            return;
        }
        if (userType === 'seller' && !defaults.shop && !shopName.trim()) {
            await customAlert(t('يرجى إدخال اسم المحل', 'Please enter the shop name'));
            return;
        }

        setLoading(true);
        try {
            const plan = planProfileCompletion(await readAccountBasics(user.id), {
                name: validationService.sanitizeText(name, 50),
                phone,
                userType,
                // ستّون محرفاً سقفُ قاعدة الاسم (`taki_guard_store_rename` · `merchant_request_store_name`)، والحقلُ
                // لا يقبل أكثر منها — فالقصُّ هنا لا يقع، ولا يُرسَل اسمٌ يُقصّ بصمت.
                shop: validationService.sanitizeText(shopName, 60),
            }, defaults);
            if (plan.kind === 'admin') { history.replace('/admin'); return; }

            // Phone uniqueness is checked at submit time too — but only for a new
            // number: the account's own phone is counted as "taken" by its own row.
            if (plan.checkPhone && await authService.checkPhoneExists(phone)) {
                setPhoneError(t('الجوال مسجل مسبقا', 'Phone is already registered'));
                return;
            }

            await updateProfile(plan.patch, user.id);

            // Mirror into auth user_metadata so the next session restore (and any trigger reading
            // raw_user_meta_data) sees the canonical values. The DB row is authoritative either way:
            // the mirror retries once, logs, and never fails a profile that was just saved (SC-6).
            await mirrorAuthMetadata({
                name: plan.patch.name,
                phone,
                user_type: plan.userType,
                shop: plan.userType === 'seller' ? plan.shop : null,
            });

            await customAlert(t('✅ تم إكمال البيانات بنجاح!', '✅ Profile completed successfully!'));
            history.replace(plan.userType === 'seller' ? '/seller' : '/');
        } catch (err: any) {
            console.error('complete profile failed', err);
            if (err?.reason === 'phone_not_verified') otp.reset();   // قدُم التحقّقُ أو استُعمل: لا تبقى الشاشةُ تقول «تم»
            await customAlert('⚠️ ' + accountErrorText(err, language !== 'ar', ['لم تُحفظ بياناتك — أعد المحاولة بعد قليل.', 'Your details were not saved — please try again shortly.']));
        } finally {
            setLoading(false);
        }
    };

    /**
     * تاجرٌ صحّ رمزُه ⇒ حُفظ جوّالُه للتوّ، فقد ينقله اكتمالُ صفّه من هذه الشاشة (الريل-تايم) قبل أن يضغط «متابعة» فيضيع ما
     * كتبه فيها ⇒ تُحدَّث الواجهةُ من الصفّ ويُكمَل الحفظُ من ضغطته هذه. ومن يصير تاجراً الآن لم يُحفظ له شيءٌ بعد: يضغطها هو.
     */
    const onPhonePassed = async (how: OtpPassed) => {
        if (how !== 'verified' || !defaults.seller || !user) return;
        await refreshPhones(user.id).catch(() => undefined);   // تعذّرت القراءة ⇒ يقولها الحفظُ بعدها، وهو يقرأ الصفَّ بنفسه
        if (name.trim() && (defaults.shop || shopName.trim())) await handleSubmit();
    };

    const containerStyle: React.CSSProperties = {
        minHeight: '100vh',
        background: 'linear-gradient(160deg, #050a18 0%, #0a1628 30%, #0f1f3a 60%, #081020 100%)',
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        // v17.30 — الحافّةُ العلويّة بالرمز الواحد كبقيّة الشاشات: كانت ٢٤ بكسلاً
        // ثابتة، فالمحتوى تحت شريط الحالة يُحسب بالمصادفة (هامشُ البطاقة ٤٠).
        padding: 'calc(var(--taki-safe-top) + 24px) 24px 24px', color: 'white',
        direction: isRTL ? 'rtl' : 'ltr',
        fontFamily: 'Tajawal, system-ui, -apple-system, sans-serif',
    };

    const labelStyle: React.CSSProperties = {
        display: 'block', fontSize: '0.82rem', marginBottom: 8,
        opacity: 0.7, fontWeight: 500, letterSpacing: 0.3, color: '#cbd5e1'
    };
    const inputStyle: React.CSSProperties = {
        width: '100%', padding: '15px 18px', borderRadius: 14,
        background: 'rgba(80, 80, 90, 0.2)', border: '1.5px solid rgba(148, 163, 184, 0.25)',
        color: 'white', outline: 'none', fontSize: '0.95rem', fontFamily: 'inherit'
    };
    const typeCardStyle = (active: boolean): React.CSSProperties => ({
        flex: 1, padding: 18, borderRadius: 16,
        background: active ? 'rgba(16, 185, 129, 0.12)' : 'rgba(80, 80, 90, 0.18)',
        border: `1.5px solid ${active ? '#10b981' : 'rgba(148, 163, 184, 0.25)'}`,
        color: 'white', cursor: 'pointer', textAlign: 'center',
        fontWeight: 700, transition: 'all 0.2s'
    });

    const submitDisabled = loading || phoneChecking || !!phoneError || !name.trim() || !userType || !isPhoneFormatValid || (userType === 'seller' && !defaults.shop && !shopName.trim()) || phoneUnproven;

    const phoneField = (
        <input type="tel" value={phone} onChange={handlePhoneChange} onBlur={handlePhoneBlur}
               placeholder="05xxxxxxxx" inputMode="numeric" dir="ltr"
               style={{ ...inputStyle, borderColor: phoneError ? '#ef4444' : (isPhoneFormatValid && !phoneChecking ? '#10b981' : 'rgba(148, 163, 184, 0.25)') }} />
    );
    const phoneLines = (
        <>
            {phoneError && (
                <div style={{ marginTop: 8, fontSize: '0.82rem', color: '#fca5a5', fontWeight: 700,
                    background: 'rgba(239,68,68,0.08)', padding: '10px 14px', borderRadius: 12,
                    border: '1px solid rgba(239,68,68,0.2)' }}>
                    {phoneError}
                </div>
            )}
            {phoneChecking && (
                <div style={{ marginTop: 6, fontSize: '0.78rem', color: '#f59e0b', fontWeight: 600 }}>
                    ⏳ {t('جاري التحقق من التوفر...', 'Checking availability...')}
                </div>
            )}
        </>
    );

    return (
        <div ref={bandRef} style={containerStyle}>
            <div style={{ maxWidth: 420, width: '100%', marginTop: 40 }}>
                <div style={{ textAlign: 'center', marginBottom: 28 }}>
                    <div style={{ fontSize: '3rem', marginBottom: 8 }}>👋</div>
                    <h2 style={{ fontSize: '1.6rem', fontWeight: 900, letterSpacing: -0.5, marginBottom: 6 }}>
                        {t('أكمل بياناتك', 'Complete your profile')}
                    </h2>
                    <p style={{ opacity: 0.6, fontSize: '0.9rem', lineHeight: 1.6 }}>
                        {t('سجلت الدخول بنجاح! نحتاج بعض المعلومات الإضافية لاستكمال حسابك.',
                           'You\'re signed in! We need a few extra details to finish setting up your account.')}
                    </p>
                </div>

                <div style={{ display: 'grid', gap: 16 }}>
                    <div>
                        <label style={labelStyle}>{t('الاسم الكامل', 'Full Name')} <span style={{ color: '#ef4444' }}>*</span></label>
                        <input value={name} onChange={e => { nameEdited.current = true; setName(e.target.value); }}
                               placeholder={t('محمد أحمد', 'John Doe')} style={inputStyle} />
                    </div>

                    {!defaults.seller && (<div>
                        <label style={labelStyle}>{t('نوع الحساب', 'Account Type')} <span style={{ color: '#ef4444' }}>*</span></label>
                        <div style={{ display: 'flex', gap: 10 }}>
                            <button type="button" onClick={() => setUserType('buyer')} style={typeCardStyle(userType === 'buyer')}>
                                <div style={{ fontSize: '1.4rem', marginBottom: 4 }}>🛍️</div>
                                {t('مشتري', 'Buyer')}
                            </button>
                            <button type="button" onClick={() => setUserType('seller')} style={typeCardStyle(userType === 'seller')}>
                                <div style={{ fontSize: '1.4rem', marginBottom: 4 }}>🏪</div>
                                {t('بائع / متجر', 'Seller')}
                            </button>
                        </div>
                    </div>)}

                    <div>
                        <label style={labelStyle}>{t('رقم الجوال', 'Phone Number')} <span style={{ color: '#ef4444' }}>*</span></label>
                        {otpOn ? (
                            <MerchantPhoneStep otp={otp} isRTL={isRTL} surface="navy" field={phoneField} skip={otpSkip}
                                ready={isPhoneFormatValid && !phoneError} inputStyle={inputStyle} labelStyle={labelStyle}
                                onPassed={how => { void onPhonePassed(how); }}>
                                {phoneLines}
                            </MerchantPhoneStep>
                        ) : <>{phoneField}{phoneLines}</>}
                        {/* كلُّ إرسالٍ يُنفق رمزَ «لست روبوتاً» — ومن له حسابُ تاجرٍ يُعرف بجلسته */}
                        {otpOn && !defaults.seller && <TurnstileWidget onToken={captcha.onToken} isRTL={isRTL} resetSignal={captcha.nonce} />}
                        {userType === 'seller' && contactFollowsPhone && (
                            <div style={{ marginTop: 8, fontSize: '0.75rem', color: 'rgba(180, 195, 220, 0.6)', lineHeight: 1.5 }}>
                                {t('📞 يظهر هذا الرقم لزبائنك رقماً للتواصل مع متجرك. ولتغييره بعد إكمال بياناتك: «حسابي ← الإعدادات ← معلومات التواصل للمتجر».',
                                   '📞 This number is shown to your customers as your store’s contact number. To change it after completing your details: Profile → Settings → Store Contact Info.')}
                            </div>
                        )}
                    </div>

                    {userType === 'seller' && defaults.shop && (
                        <div>
                            <label style={labelStyle}>{t('اسم المحل', 'Shop Name')}</label>
                            <input value={defaults.shop} readOnly aria-readonly="true" style={{ ...inputStyle, opacity: 0.75, cursor: 'default' }} />
                            <div style={{ marginTop: 8, fontSize: '0.75rem', color: 'rgba(180, 195, 220, 0.6)', lineHeight: 1.5 }}>
                                {t('ولتغييره بعد إكمال بياناتك: «حسابي ← الإعدادات ← بيانات الحساب» — ويمرّ بموافقة الإدارة.',
                                   'To change it after completing your details: Profile → Settings → Account Info — it needs admin approval.')}
                            </div>
                        </div>
                    )}
                    {userType === 'seller' && !defaults.shop && (
                        <div>
                            <label style={labelStyle}>{t('اسم المحل', 'Shop Name')} <span style={{ color: '#ef4444' }}>*</span></label>
                            <input value={shopName} onChange={e => setShopName(e.target.value)} maxLength={60}
                                   placeholder={t('بوتيك الأناقة', 'Elegance Boutique')} style={inputStyle} />
                            <div style={{ marginTop: 8, fontSize: '0.75rem', color: 'rgba(180, 195, 220, 0.6)', lineHeight: 1.5 }}>
                                {t('📍 سيتم تحديد موقع المتجر لاحقاً من داخل التطبيق',
                                   '📍 Store location will be set later from inside the app')}
                            </div>
                        </div>
                    )}

                    <button onClick={handleSubmit} disabled={submitDisabled}
                            style={{
                                width: '100%', padding: 17, borderRadius: 16,
                                background: submitDisabled ? 'rgba(15,23,42,0.3)' : 'var(--primary)',
                                color: 'white', border: 'none', fontWeight: 800, fontSize: '1.05rem',
                                marginTop: 16, cursor: submitDisabled ? 'not-allowed' : 'pointer',
                                boxShadow: submitDisabled ? 'none' : '0 8px 25px var(--primary-glow)',
                                opacity: submitDisabled ? 0.5 : 1, transition: 'all 0.3s'
                            }}>
                        {loading ? t('جاري الحفظ...', 'Saving...') : t('متابعة', 'Continue')}
                    </button>
                    {phoneUnproven && (
                        <div style={{ fontSize: '0.75rem', color: 'rgba(251, 191, 36, 0.95)', textAlign: 'center', fontWeight: 700 }}>
                            ⚠️ {t('تحقّق من رقم جوالك للمتابعة', 'Verify your mobile number to continue')}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default CompleteProfile;
