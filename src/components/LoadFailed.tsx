/** قائمةٌ تعذّر تحميلُها: تُقال كما هي ومعها زرُّ الإعادة، ولا يُقال «لا يوجد شيء» (v17.54). */
import React, { useState } from 'react';

const LoadFailed: React.FC<{ isRTL: boolean; what: { ar: string; en: string }; busy?: boolean; onRetry: () => unknown; onHome?: () => void }> = ({ isRTL, what, busy, onRetry, onHome }) => {
    const [trying, setTrying] = useState(false), wait = busy || trying;
    /** والرسالةُ باقيةٌ حتى يصل الجواب: بلا هذا لا تُرى للضغطة نتيجة. */
    const again = async () => { setTrying(true); try { await onRetry(); } finally { setTrying(false); } };
    return (
    <div role="alert" style={{
        gridColumn: '1 / -1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 16,
        padding: '12px 14px', borderRadius: 14, border: '1.5px solid var(--danger)', background: 'var(--danger-light)', color: 'var(--text-primary)', fontWeight: 700, fontSize: '0.85rem',
    }}>
        <span style={{ flex: '1 1 180px' }}>{isRTL ? `تعذّر تحميل ${what.ar}. تأكّد من الإنترنت ثم أعد المحاولة.` : `Could not load ${what.en}. Check your connection and try again.`}</span>
        <button
            onClick={() => { void again(); }}
            disabled={wait}
            style={{ padding: '10px 14px', borderRadius: 12, border: 'none', background: 'var(--primary)', color: '#fff', fontWeight: 800, fontSize: '0.8rem', cursor: wait ? 'default' : 'pointer', opacity: wait ? 0.6 : 1 }}
        >{wait ? (isRTL ? 'جارٍ المحاولة…' : 'Trying…') : (isRTL ? '🔄 إعادة المحاولة' : '🔄 Try again')}</button>
        {/* الشاشةُ كلُّها تعذّرت: لا شريطَ عليها، والتطبيقُ بلا زرّ رجوع. */}
        {onHome && <button
            onClick={onHome}
            style={{ padding: '10px 14px', borderRadius: 12, border: '1.5px solid var(--border-color)', background: 'transparent', color: 'var(--text-primary)', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer' }}
        >{isRTL ? 'العودة للرئيسية' : 'Go Home'}</button>}
    </div>
    );
};

export default LoadFailed;
