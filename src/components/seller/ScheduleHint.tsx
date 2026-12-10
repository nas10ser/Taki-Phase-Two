/**
 * ScheduleHint — ماذا يحدث للعرض المجدول، بلغةِ التاجر (v16.83)
 * ═══════════════════════════════════════════════════════════════════════════
 * أُخرج من `SellerDashboard` لأن السقّافةَ رفضت نموَّها — وهي محقّة: هذه كتلةٌ
 * عرضيّةٌ خالصة لا تعرف شيئاً عن النموذج، ومكانُها ملفُّها.
 * (قاعدةُ v14.92: «الحلُّ عند رفضها قلِّص، لا ترفع السقف».)
 *
 * 🪤 والقاعدةُ المتّفق عليها منذ v12.60: العرضُ المجدول يظهر للجمهور — في كلّ
 *    الصفحات بما فيها صفحةُ الموسم — **فقط** عندما يبقى ≤٧ أيّام على انطلاقه،
 *    مقفلاً بعدّاد. فالنصّان مختلفان قبل النافذة وداخلها.
 */
import React from 'react';
import { arCount, DAYS } from '../../utils/arPlural';

const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export const ScheduleHint: React.FC<{ scheduledAt: string; isRTL: boolean }> = ({ scheduledAt, isRTL }) => {
    const startMs = new Date(scheduledAt).getTime();
    if (isNaN(startMs)) return null;
    const diff = startMs - Date.now();
    if (diff <= 0) return null;

    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff / 3600000) % 24);
    const inWindow = diff <= WINDOW_MS;

    return (
        <div style={{
            marginTop: 8, padding: '10px 12px', borderRadius: 10,
            background: inWindow ? 'rgba(99,102,241,0.12)' : 'var(--gold-soft)',
            border: inWindow ? '1px solid rgba(99,102,241,0.35)' : '1px solid var(--gold-border)',
            color: 'var(--text-primary)', fontSize: '0.78rem', fontWeight: 700,
            lineHeight: 1.5, display: 'flex', gap: 8, alignItems: 'flex-start',
        }}>
            <span style={{ fontSize: '1rem' }}>{inWindow ? '⏳' : '📅'}</span>
            <span>
                {isRTL
                    ? (inWindow
                        ? `سيظهر العرض في "العروض القادمة" مقفلاً بعدّاد، ويفتح للحجز خلال ${days > 0 ? days + 'ي ' : ''}${hours}س`
                        : `العرض محفوظ ومجدول. سيظهر للمشترين قبل أسبوع من البدء (يبقى ${arCount(days - 7, DAYS)} للظهور).`)
                    : (inWindow
                        ? `Will appear in Coming Soon (locked, with countdown) — opens for booking in ${days > 0 ? days + 'd ' : ''}${hours}h`
                        : `Saved & scheduled. Visible to buyers 7 days before launch (${days - 7} days until visible).`)}
            </span>
        </div>
    );
};

export default ScheduleHint;
