import React from 'react';

/** شاشاتُ الدخول والتسجيل في `Register`. */
export type AuthMode = 'landing' | 'login' | 'type' | 'form' | 'verify' | 'reset';

/**
 * شريطُ شاشات الدخول العلويّ: «رجوع» واللغة.
 * v17.32 — كان مكوّناً يُعرَّف **داخل** `Register` (`const TopHeader = () => …`)، فيصير نوعاً جديداً في كلّ رسمٍ
 * ويُفكّ ويُعاد تركيبُه مع كلّ حرفٍ يُكتب في الصفحة. وخرج إلى ملفّه حين أوقفت السقّافةُ نموَّ الصفحة.
 * 🪤 و`letterSpacing` للاتينيّة وحدها: الزرُّ يكتب «عربي» للإنجليزيّ، والتباعدُ يفكّ وصلَ الحرف العربيّ
 *    (قِيس v15.27 على آيفون: «ت ا ك ي»).
 */
const AuthTopBar: React.FC<{
    mode: AuthMode;
    setMode: (m: AuthMode) => void;
    language: 'ar' | 'en';
    setLanguage: (lang: 'ar' | 'en') => void;
}> = ({ mode, setMode, language, setLanguage }) => {
    const isRTL = language === 'ar';
    return (
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: 'calc(var(--taki-safe-top) + 14px) 20px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 50, direction: isRTL ? 'rtl' : 'ltr' }}>
            {mode !== 'landing' ? (
                <button onClick={() => setMode(mode === 'login' || mode === 'form' ? (mode === 'login' ? 'landing' : 'type') : 'landing')}
                    aria-label={isRTL ? 'رجوع' : 'Back'}
                    style={{ color: 'rgba(200, 200, 200, 1)', border: 'none', background: 'rgba(80, 80, 90, 0.2)', backdropFilter: 'blur(20px)', fontSize: '1.1rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', width: 42, height: 42, borderRadius: '50%', transition: 'all 0.3s' }}>
                    {isRTL ? '→' : '←'}
                </button>
            ) : <div />}
            <button
                onClick={() => setLanguage(isRTL ? 'en' : 'ar')}
                style={{ background: 'rgba(80, 80, 90, 0.2)', backdropFilter: 'blur(20px)', border: '1px solid rgba(80, 80, 90, 0.2)', color: 'rgba(200, 200, 200, 0.9)', padding: '10px 20px', borderRadius: 24, fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', letterSpacing: isRTL ? 0.5 : 0, transition: 'all 0.3s' }}
            >
                {isRTL ? 'English' : 'عربي'}
            </button>
        </div>
    );
};

export default AuthTopBar;
