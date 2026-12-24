import React from 'react';

/**
 * PromoConsentCheck — «عروض تاكي على جوّالي»: سؤالٌ اختياريٌّ واحد (v17.39)
 * ═══════════════════════════════════════════════════════════════════════════
 * يُسأل عند التسجيل وفي بوّابة الموافقة بدل بطاقةٍ دائمةٍ في «حسابي» (أمرُ ناصر ٢١ ديسمبر).
 * 🔴 غيرُ مؤشَّرٍ عليه افتراضاً، ومنفصلٌ عن الموافقة على الشروط، ولا يُقفل زرّاً: الدفعُ الترويجيّ
 *    إلى الجوّال يلزمه قبولٌ صريحٌ مستقلّ (بندُ أبل ٤.٥.٤)، ومن لم يُجب فجوابُه «لا».
 * والسحبُ من المفتاح الدائم في سياسة الخصوصية (`/privacy#choices`).
 */
const PromoConsentCheck: React.FC<{
    checked: boolean;
    onChange: (next: boolean) => void;
    isRTL: boolean;
}> = ({ checked, onChange, isRTL }) => (
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', userSelect: 'none' }}>
        <span aria-hidden="true" style={{
            flexShrink: 0, marginTop: 1, width: 22, height: 22, borderRadius: 6,
            border: `2px solid ${checked ? '#10b981' : 'rgba(148, 163, 184, 0.6)'}`,
            background: checked ? '#10b981' : 'transparent',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#fff', fontSize: 14, fontWeight: 900, transition: 'all 0.2s',
        }}>
            {checked ? '✓' : ''}
        </span>
        <input
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            style={{ position: 'absolute', opacity: 0, pointerEvents: 'none' }}
        />
        <span style={{ fontSize: '0.8rem', lineHeight: 1.6, color: '#e2e8f0', fontWeight: 600 }}>
            {isRTL
                ? 'أرسلوا لي عروض تاكي وإعلاناتها على جوّالي (اختياريّ).'
                : 'Send me TAKI offers and announcements on my phone (optional).'}
            <span style={{ display: 'block', fontSize: '0.74rem', color: 'rgba(180, 195, 220, 0.75)', fontWeight: 500 }}>
                {isRTL
                    ? 'تُوقفها متى شئت من سياسة الخصوصية. وإشعاراتُ طلباتك تصلك في الحالتين.'
                    : 'Turn it off any time from the Privacy Policy. Your order notifications reach you either way.'}
            </span>
        </span>
    </label>
);

export default PromoConsentCheck;
