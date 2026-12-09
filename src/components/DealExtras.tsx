/**
 * DealExtras — ما يقرؤه المشتري تحت السعر في صفحة العرض (v16.79 · v16.80)
 * ═══════════════════════════════════════════════════════════════════════════
 * قسمان خرجا من `DealDetails` لأن السقّافة رفضت نموَّه — وهي محقّة: كلاهما
 * كتلةُ عرضٍ مستقلّة لا منطقَ صفحة.
 *
 * ① **ماذا يشمل العرض**: ما حلّ محلّ النسبة المئويّة في صناعة الإحساس
 *    بالقيمة. البطاقةُ تقصّ بالمساحة، وهنا تظهر كلُّ النقاط — فهذا موضعُ
 *    القرار لا التصفّح.
 * ② **أبلغ عن هذا العرض**: رقابةٌ مجتمعيّةٌ تُغني عن مراجعة كلّ عرضٍ يدوياً.
 *    🪤 والبلاغُ يبقى على **التاجر** لأن قيودَ `reports` تفرض مشترياً يُبلغ
 *       عن بائع — ويُسمّي العرض، فتعمل عتبةُ الإخفاء على العرض وحده.
 */
import React from 'react';

interface Props {
    isRTL: boolean;
    items?: string[];
    onReport: () => void;
}

export const DealExtras: React.FC<Props> = ({ isRTL, items, onReport }) => {
    const lines = (items || []).map(x => (x || '').trim()).filter(Boolean);
    return (
        <>
            {lines.length > 0 && (
                <div className="animate-fade-in" style={{ background: 'var(--card-bg)', borderRadius: 20, padding: 20, marginBottom: 12, boxShadow: '0 2px 12px rgba(0,0,0,0.05)' }}>
                    <h3 style={{ fontWeight: 800, marginBottom: 10, fontSize: '0.95rem' }}>
                        🧺 {isRTL ? 'ماذا يشمل العرض' : "What's included"}
                    </h3>
                    <ul style={{ margin: 0, paddingInlineStart: 18, display: 'grid', gap: 6 }}>
                        {lines.map((line, i) => (
                            <li key={i} style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', lineHeight: 1.7, fontWeight: 700 }}>
                                {line}
                            </li>
                        ))}
                    </ul>
                </div>
            )}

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
