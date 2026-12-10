/**
 * DealHours — متى يُحجز هذا العرض؟ بطاقتان عرضيّتان (v16.83)
 * ═══════════════════════════════════════════════════════════════════════════
 * محوران مستقلّان، ولا يُغني أحدُهما عن الآخر:
 *   • `ShopHoursCard`   — ساعاتُ عملِ **المحل** (v11.77، `users.working_hours`).
 *   • `DealWindowNote`  — نافذةُ إتاحةِ **العرض** نفسِه (v16.83، طلبُ ناصر:
 *     «عرض في وقت قلة الشراء» — ٩ص–٢م و٧م–١٢ص مثلاً). فمحلٌّ مفتوحٌ طولَ اليوم
 *     قد يكون عرضُه الصباحيُّ مغلقاً، والعكسُ لا يصحّ: الحجزُ يلزمه الاثنان.
 *
 * 🪤 أُخرجتا من `DealDetails` لأن السقّافةَ رفضت نموَّه — وهي محقّة: كتلتان
 *    عرضيّتان خالصتان لا تعرفان شيئاً عن الصفحة. (ونموُّ الحزمة صفرٌ: النقلُ
 *    لا يُقسّم حزمةً، و`React.lazy` وحده يفعل — لكنّ الملفَّ صار مقروءاً.)
 */
import React from 'react';
import { getShopStatus, statusPill, todayHoursLabel, weekHoursLines } from '../utils/workingHours';
import { DealWindowState } from '../utils/dealWindow';

/** ساعاتُ عمل المحل — شارةُ الحالة + اليوم + كلُّ الأسبوع في `<details>`. */
export const ShopHoursCard: React.FC<{ shopWH: any; isRTL: boolean }> = ({ shopWH, isRTL }) => {
    if (!getShopStatus(shopWH).configured) return null;
    const pill = statusPill(shopWH, isRTL);
    const bg  = pill.tone === 'open' ? 'rgba(16,185,129,0.12)' : pill.tone === 'soon' ? 'rgba(245,158,11,0.14)' : 'rgba(239,68,68,0.12)';
    const col = pill.tone === 'open' ? '#10b981' : pill.tone === 'soon' ? '#f59e0b' : '#ef4444';
    const dot = pill.tone === 'closed' ? '🔴' : pill.tone === 'soon' ? '🟠' : '🟢';
    const week = weekHoursLines(shopWH, isRTL);

    return (
        <div className="animate-fade-in" style={{ background: 'var(--card-bg)', borderRadius: 20, padding: 20, marginBottom: 12, boxShadow: '0 4px 20px rgba(0,0,0,0.04)' }}>
            <h3 style={{ fontWeight: 800, marginBottom: 10, fontSize: '0.95rem' }}>🕐 {isRTL ? 'ساعات عمل المحل' : 'Working Hours'}</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
                <span style={{ background: bg, color: col, fontWeight: 900, fontSize: '0.8rem', padding: '5px 12px', borderRadius: 999 }}>{dot} {pill.text}</span>
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', fontWeight: 700 }}>
                    {isRTL ? 'اليوم: ' : 'Today: '}
                    <span style={{ direction: 'ltr', display: 'inline-block' }}>{todayHoursLabel(shopWH, isRTL)}</span>
                </span>
            </div>
            <details>
                <summary style={{ cursor: 'pointer', color: 'var(--primary)', fontWeight: 800, fontSize: '0.8rem' }}>
                    {isRTL ? 'عرض كل أيام الأسبوع' : 'View all week'}
                </summary>
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {week.map((w, i) => (
                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: '0.8rem', fontWeight: w.today ? 900 : 700, color: w.today ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
                            <span>{w.day}{w.today ? (isRTL ? ' (اليوم)' : ' (today)') : ''}</span>
                            <span style={{ direction: 'ltr' }}>{w.label}</span>
                        </div>
                    ))}
                </div>
            </details>
        </div>
    );
};

/** نافذةُ إتاحةِ العرض — تظهر فقط إن ضبَطها التاجر. */
export const DealWindowNote: React.FC<{ win: DealWindowState; isRTL: boolean; shopClosed?: boolean }> = ({ win, isRTL, shopClosed }) => {
    if (!win.gated) return null;
    // 🔴 v16.90 — «متاح الآن» فوق بطاقةٍ تقول «المحل مغلق» تناقضٌ على شاشةٍ
    //    واحدة: نافذةُ العرض مفتوحةٌ والمحلُّ مغلق. السببُ الحاكمُ المحلُّ
    //    (أمرُ ناصر)، فتُكتم بشارةُ النافذة ويبقى وقتُها معروضاً.
    const open = win.open && !shopClosed;
    return (
        <div style={{
            margin: '10px 0', padding: '10px 13px', borderRadius: 12,
            background: open ? 'rgba(16,185,129,0.10)' : 'rgba(245,158,11,0.12)',
            border: `1px solid ${open ? 'rgba(16,185,129,0.35)' : 'rgba(245,158,11,0.4)'}`,
            fontSize: '0.78rem', fontWeight: 800, lineHeight: 1.7, color: 'var(--text-primary)',
            display: 'flex', gap: 8, alignItems: 'flex-start',
        }}>
            <span style={{ fontSize: '1rem', flexShrink: 0 }}>🕒</span>
            <span>
                {isRTL ? 'يُحجز في هذه الأوقات: ' : 'Bookable at: '}
                <span style={{ direction: 'ltr', display: 'inline-block' }}>{win.label}</span>
                <span style={{ display: 'block', color: 'var(--text-muted)', fontWeight: 700 }}>{open ? win.note : (shopClosed ? (isRTL ? 'لا يُحجز الآن — المحل مغلق.' : 'Not bookable now — the shop is closed.') : win.note)}</span>
            </span>
        </div>
    );
};
