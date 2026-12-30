/**
 * v17.54 — «الموقع والمكان» عند تعديل عرضٍ محفوظ:
 *   · `PlaceKept`  موقعُه باقٍ كما هو، وزرٌّ لمن يريد تغييرَه (كما في `ExpiryKept`).
 *   · `PlaceBack`  فوق الحقول المفتوحة: طريقُ الرجوع إلى موقعه.
 * كانت الخريطةُ مفتوحةً في طريق النزول إلى زرّ الحفظ، ولمسةٌ عابرةٌ عليها تنقل الدبّوس بلا أن يراها صاحبُها:
 * فيُحفظ العرضُ في مكانٍ آخر، أو يكتمل سقفُ المواقع فيتوقّف الحفظُ وعرضُه سارٍ لم يتغيّر فيه شيء.
 */
import React from 'react';

const button: React.CSSProperties = {
    minHeight: 44, width: '100%', borderRadius: 12, border: '1.5px solid var(--primary)',
    background: 'transparent', color: 'var(--primary)', fontWeight: 800, fontSize: '0.88rem', cursor: 'pointer',
};

export const PlaceKept: React.FC<{ name: string; isRTL: boolean; onChange: () => void }> = ({ name, isRTL, onChange }) => {
    const t = (ar: string, en: string) => (isRTL ? ar : en);
    return (
        <div style={{ background: 'var(--gray-50)', border: '1px solid var(--border-color)', borderRadius: 16, padding: 14 }}>
            <div style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.7 }}>
                📍 {t('موقع هذا العرض:', 'This offer’s location:')} <bdi>{name}</bdi>
            </div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
                {t('حفظ التعديل لا يغيّر موقعه.', 'Saving your changes keeps it where it is.')}
            </div>
            <button type="button" onClick={onChange} style={{ ...button, marginTop: 10 }}>{t('تغيير الموقع', 'Change the location')}</button>
        </div>
    );
};

export const PlaceBack: React.FC<{ isRTL: boolean; onBack: () => void }> = ({ isRTL, onBack }) => (
    <button type="button" onClick={onBack} style={{ ...button, marginBottom: 12 }}>
        ↩️ {isRTL ? 'إبقاء موقع العرض كما كان' : 'Keep the offer’s location as it was'}
    </button>
);
