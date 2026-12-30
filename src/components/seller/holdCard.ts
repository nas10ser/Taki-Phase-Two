/** أنماطُ بطاقتَي المهلة (الاستلام · التوصيل): واحدةٌ فلا تفترقان (v17.57). */
import type { CSSProperties } from 'react';

export const holdCard = {
    box: {
        marginTop: 12, padding: '14px 15px', borderRadius: 18,
        background: 'var(--card-bg)', border: '1px solid var(--border-color)',
    },
    // العنوانُ جملتان، فيلتفّ على الجوّال سطرين أو ثلاثة.
    title: { fontWeight: 900, fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 4 },
    input: {
        width: '100%', padding: '11px 13px', borderRadius: 14,
        border: '1px solid var(--border-color)', background: 'var(--body-bg)',
        color: 'var(--text-primary)', fontSize: '0.85rem', fontWeight: 800, outline: 'none',
    },
    label: { display: 'block', fontSize: '0.78rem', fontWeight: 900, color: 'var(--text-primary)', marginBottom: 6 },
    hint: { fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.7 },
} satisfies Record<string, CSSProperties>;

export const saveButton = (on: boolean): CSSProperties => ({
    marginTop: 12, width: '100%', padding: '11px', borderRadius: 14, border: 'none',
    background: on ? 'linear-gradient(135deg,#10b981,#059669)' : 'var(--gray-400)',
    color: '#fff', fontWeight: 900, fontSize: '0.8rem', cursor: on ? 'pointer' : 'default',
});
