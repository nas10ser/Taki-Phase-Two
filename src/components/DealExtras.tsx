/**
 * DealExtras — ما يقرؤه المشتري تحت السعر في صفحة العرض (v16.79 · v16.80)
 * ═══════════════════════════════════════════════════════════════════════════
 * خرج من `DealDetails` لأن السقّافة رفضت نموَّه — وهي محقّة: كتلةُ عرضٍ
 * مستقلّة لا منطقَ صفحة.
 *
 * 🗑 v17.04 — كان معه قسمُ «ماذا يشمل العرض»، وسقط بأمر ناصر: مُنتِجُه حُذف
 *    من نموذج التاجر في v16.87 فصار قسماً لا يملؤه أحد (صفرُ عرضٍ من ٢٣).
 *
 * **أبلغ عن هذا العرض**: رقابةٌ مجتمعيّةٌ تُغني عن مراجعة كلّ عرضٍ يدوياً.
 *    🪤 والبلاغُ يبقى على **التاجر** لأن قيودَ `reports` تفرض مشترياً يُبلغ
 *       عن بائع — ويُسمّي العرض، فتعمل عتبةُ الإخفاء على العرض وحده.
 */
import React from 'react';

interface Props {
    isRTL: boolean;
    onReport: () => void;
}

export const DealExtras: React.FC<Props> = ({ isRTL, onReport }) => {
    return (
        <>
            <div style={{ display: 'flex', justifyContent: 'center', margin: '4px 0 12px' }}>
                <button
                    type="button"
                    onClick={onReport}
                    style={{
                        background: 'transparent', border: 'none', cursor: 'pointer',
                        color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 800,
                        padding: '8px 12px', textDecoration: 'underline',
                    }}
                >
                    🚩 {isRTL ? 'أبلغ عن هذا العرض' : 'Report this offer'}
                </button>
            </div>
        </>
    );
};

export default DealExtras;
