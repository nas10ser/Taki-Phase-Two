import React, { useEffect, useState } from 'react';
import { applySwUpdate, updateWaiting, UPDATE_EVENT } from '../sw-cleanup';
import { useApp } from '../context/AppContext';

/**
 * الشريطُ الأخضر: على الخادم نسخةٌ أحدث، وصاحبُ الصفحة يستعملها — فلا تُبدَّل تحته (`sw-cleanup.ts` يقرّر).
 * و«لاحقاً» تُخفيه حتى يعود إلى الصفحة: الشريطُ يغطّي أزرارَ الترويسة، وبلا مخرجٍ يصير «حدّث وأضِع ما كتبت» خيارَه الوحيد.
 */
const UpdateBanner: React.FC = () => {
    const { language } = useApp();
    const isRTL = language === 'ar';

    const [available, setAvailable] = useState(false);
    const [applying, setApplying] = useState(false);

    useEffect(() => {
        const onAvail = () => setAvailable(updateWaiting());
        onAvail();   // هذا المكوّن يُحمَّل كسولاً: قد يسبقه الحدث
        window.addEventListener(UPDATE_EVENT, onAvail);
        return () => window.removeEventListener(UPDATE_EVENT, onAvail);
    }, []);

    if (!available) return null;

    const handleUpdate = () => { setApplying(true); void applySwUpdate(); };

    return (
        <div
            role="status"
            aria-live="polite"
            style={{
                position: 'fixed',
                top: 'calc(var(--taki-safe-top) + 8px)',
                insetInlineStart: 12,
                insetInlineEnd: 12,
                zIndex: 99999,
                background: 'linear-gradient(135deg, #10b981, #059669)',
                color: '#ffffff',
                borderRadius: 14,
                padding: '10px 14px',
                display: 'flex',
                flexWrap: 'wrap',   // شاشةٌ ضيّقة: الزرّان في سطرٍ تحت النصّ
                alignItems: 'center',
                gap: 10,
                boxShadow: '0 10px 30px rgba(16, 185, 129, 0.35)',
                fontWeight: 800,
                direction: isRTL ? 'rtl' : 'ltr',
                animation: 'taki-update-banner-in 0.35s cubic-bezier(0.2, 0.9, 0.3, 1)',
            }}
        >
            <style>{`
                @keyframes taki-update-banner-in {
                    from { transform: translateY(-20px); opacity: 0; }
                    to   { transform: translateY(0);     opacity: 1; }
                }
            `}</style>
            <span style={{ fontSize: '1.3rem' }}>🆕</span>
            <div style={{ flex: '1 1 140px', minWidth: 0 }}>
                <div style={{ fontSize: '0.88rem', fontWeight: 900 }}>
                    {isRTL ? 'تحديث جديد جاهز' : 'A new version is ready'}
                </div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, opacity: 0.95 }}>
                    {isRTL ? 'أكمل ما بيدك ثمّ حدّث' : 'Finish what you’re doing, then update'}
                </div>
            </div>
            <div style={{ display: 'flex', flex: '1 0 auto', gap: 8 }}>
                <button
                    onClick={handleUpdate}
                    disabled={applying}
                    style={{
                        flex: 1, minHeight: 36, padding: '8px 14px', border: 'none', borderRadius: 10,
                        background: '#ffffff', color: '#047857', whiteSpace: 'nowrap',
                        fontSize: '0.78rem', fontWeight: 900, cursor: applying ? 'wait' : 'pointer',
                    }}
                >
                    {applying ? (isRTL ? 'جارٍ…' : 'Updating…') : (isRTL ? 'تحديث الآن' : 'Update now')}
                </button>
                {!applying && (
                    <button
                        onClick={() => setAvailable(false)}
                        aria-label={isRTL ? 'لاحقاً' : 'Later'}
                        style={{
                            flexShrink: 0, width: 36, height: 36, border: 'none', borderRadius: 10,
                            background: 'rgba(255, 255, 255, 0.18)', color: '#ffffff',
                            fontSize: '0.95rem', fontWeight: 900, cursor: 'pointer',
                        }}
                    >
                        ✕
                    </button>
                )}
            </div>
        </div>
    );
};

export default UpdateBanner;
