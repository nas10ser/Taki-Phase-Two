/**
 * v17.47 — سطورُ «نظام انتهاء العرض» عند تعديل عرضٍ محفوظ:
 *   · `ExpiryKept`  الوقتُ باقٍ: موعدُ الانتهاء كما هو، وزرٌّ لمن يريد تغييرَه.
 *   · `ExpiryNote`  فوق الحقول: انتهى الوقتُ فتلزم مدّة، أو طريقُ الرجوع إلى الموعد.
 *   · `StockGone`   نفدت الكمّيةُ فتلزم كمّية.
 * والقرارُ نفسُه في `utils/dealExpiryEdit.ts`؛ هنا العرضُ وحده.
 */
import React from 'react';
import type { Deal } from '../../data/mock';
import { ExpiryType, isSpanRunning, keptEndTs, stockGap, stockGapText, wholeMinute } from '../../utils/dealExpiryEdit';

const box: React.CSSProperties = {
    background: 'var(--gray-50)', border: '1px solid var(--border-color)', borderRadius: 16, padding: 14,
};
const line: React.CSSProperties = { fontSize: '0.88rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.7 };
const sub: React.CSSProperties = { fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', lineHeight: 1.7 };
const button: React.CSSProperties = {
    marginTop: 10, minHeight: 44, width: '100%', borderRadius: 12, border: '1.5px solid var(--primary)',
    background: 'transparent', color: 'var(--primary)', fontWeight: 800, fontSize: '0.88rem', cursor: 'pointer',
};
const alert: React.CSSProperties = {
    ...line, background: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.45)',
    borderRadius: 14, padding: '10px 14px', marginBottom: 12,
};

/** `start` موعدُ البدء في النموذج الآن — فيتبعه الموعدُ المعروض كما سيُحفظ. */
export const ExpiryKept: React.FC<{ deal: Deal; start?: number; isRTL: boolean; onChange: () => void }> =
({ deal, start, isRTL, onChange }) => {
    const t = (ar: string, en: string) => (isRTL ? ar : en);
    const when = new Date(wholeMinute(keptEndTs(deal, start))).toLocaleString(isRTL ? 'ar-SA-u-ca-gregory' : 'en-US', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit',
    });
    const byStock = deal.expiryType === 'stock';
    return (
        <div style={box}>
            <div style={line}>
                {byStock
                    ? t('📦 ينتهي هذا العرض حين تنفد كميته.', '📦 This offer ends when its stock runs out.')
                    : t(`⏳ ينتهي هذا العرض: ${when}`, `⏳ This offer ends: ${when}`)}
            </div>
            <div style={sub}>
                {byStock
                    ? t('حفظ التعديل لا يغيّر ذلك.', 'Saving your changes keeps it that way.')
                    : t('حفظ التعديل لا يغيّر هذا الموعد.', 'Saving your changes keeps this end time.')}
            </div>
            <button type="button" onClick={onChange} style={button}>{t('تغيير المدة', 'Change the duration')}</button>
        </div>
    );
};

/** فوق حقول المدّة حين تكون مفتوحةً لعرضٍ محفوظ. */
export const ExpiryNote: React.FC<{ deal?: Deal; type: ExpiryType; scheduled: boolean; isRTL: boolean; onKeep: () => void }> =
({ deal, type, scheduled, isRTL, onKeep }) => {
    if (!deal) return null;
    const t = (ar: string, en: string) => (isRTL ? ar : en);
    if (!isSpanRunning(deal)) {
        return (
            <div role="status" style={alert}>
                {t('⏰ انتهت مدة هذا العرض. حدّد مدة جديدة ليعود إلى المشترين.',
                    '⏰ This offer’s time is over. Set a new duration to bring it back to buyers.')}
            </div>
        );
    }
    return (
        <div style={{ ...box, marginBottom: 12 }}>
            {(type === 'hours' || type === 'duration') && (
                <div style={sub}>
                    {scheduled
                        ? t('المدة الجديدة تُحسب من موعد البدء.', 'The new duration starts at the launch time.')
                        : t('المدة الجديدة تُحسب من لحظة الحفظ.', 'The new duration starts when you save.')}
                </div>
            )}
            <button type="button" onClick={onKeep} style={{ ...button, marginTop: type === 'hours' || type === 'duration' ? 10 : 0 }}>
                {t('إبقاء الموعد الحالي', 'Keep the current end')}
            </button>
        </div>
    );
};

/** فوق حقل الكمّية حين يُعدَّل عرضٌ نفدت كمّيتُه. */
export const StockGone: React.FC<{ deal?: Deal; isRTL: boolean }> = ({ deal, isRTL }) => {
    const held = stockGap(deal, 0);
    return held === null ? null : <div role="status" style={alert}>{stockGapText(held, isRTL)}</div>;
};
