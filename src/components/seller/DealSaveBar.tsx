/**
 * v17.54 — أزرارُ حفظ العرض، وفوقها **لماذا لن يُحفظ** وكيف يُصلَح.
 *
 * كان الزرُّ يُعطَّل بلونٍ يكاد لا يُرى، والسببُ مكتوبٌ فوق الشاشة بعيداً عن العين: «يختفي زرُّ حفظ التعديلات والنشر»
 * (ناصر). ⇒ لا يُعطَّل إلّا أثناء الحفظ نفسِه. وما يمنع الحفظَ يُكتب فوقه مباشرةً ومعه زرُّ إصلاحه، ومن ضغط قبل
 * أن يقرأ قالته له فحوصُ الحفظ.
 */
import React from 'react';
import type { SaveStop } from '../../utils/dealSaveStops';

export type SaveMode = 'publish' | 'saveOnly' | 'addAnother';

const base: React.CSSProperties = {
    padding: 16, borderRadius: 16, minHeight: 52, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
    cursor: 'pointer',
};
const main: React.CSSProperties = {
    ...base, flex: 2, border: 'none', color: '#ffffff', fontWeight: 900, fontSize: '1rem',
    background: 'linear-gradient(135deg, var(--primary), var(--primary-dark))', boxShadow: '0 6px 20px var(--primary-glow)',
};
const side: React.CSSProperties = {
    ...base, flex: 1, border: '1.5px solid var(--border-color)', color: 'var(--text-primary)', fontWeight: 800, fontSize: '0.85rem',
    background: 'var(--card-bg)', gap: 6,
};
const Spin: React.FC<{ color: string }> = ({ color }) => (
    <span className="spinner" aria-hidden="true" style={{
        width: 20, height: 20, border: `3px solid ${color}`, borderTopColor: 'transparent', borderRadius: '50%',
        animation: 'spin 1s linear infinite',
    }} />
);

export const DealSaveBar: React.FC<{
    isRTL: boolean;
    editing: boolean;
    /** الزرُّ الذي يحفظ الآن. */
    saving: SaveMode | null;
    /** حُفظ، والنموذجُ يُغلق بعد لحظة: لمسةٌ ثانيةٌ لا تنشر العرضَ مرّتين. */
    saved: boolean;
    /** رابطُ الموقع يُقرأ الآن: يُقال ولا يُعطَّل شيء، فالحفظُ ينتظره. */
    reading: boolean;
    stops: SaveStop[];
    onSave: (mode: SaveMode) => void;
    onCancel: () => void;
}> = ({ isRTL, editing, saving, saved, reading, stops, onSave, onCancel }) => {
    const t = (ar: string, en: string) => (isRTL ? ar : en);
    const busy = saving !== null || saved;
    const act = (mode: SaveMode, style: React.CSSProperties, label: string) => (
        <button
            type="button" disabled={busy} aria-busy={saving === mode} onClick={() => onSave(mode)}
            style={{ ...style, ...(busy ? { cursor: 'progress', opacity: saving === mode ? 1 : 0.55 } : null) }}
        >
            {saving === mode
                ? <><Spin color={mode === 'publish' ? '#ffffff' : 'var(--text-secondary)'} />{t('نحفظ…', 'Saving…')}</>
                : label}
        </button>
    );
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 20 }}>
            {!saved && stops.map((s) => (
                <div key={s.text} role="alert" style={{
                    background: 'rgba(245, 158, 11, 0.12)', border: '1.5px solid rgba(245, 158, 11, 0.5)', borderRadius: 14,
                    padding: '12px 14px', fontSize: '0.85rem', fontWeight: 800, lineHeight: 1.7, color: 'var(--text-primary)',
                }}>
                    ⚠️ {s.text}
                    <button type="button" onClick={s.onFix} style={{
                        display: 'block', width: '100%', minHeight: 44, marginTop: 10, borderRadius: 12, cursor: 'pointer',
                        border: '1.5px solid var(--primary)', background: 'var(--card-bg)', color: 'var(--primary)',
                        fontWeight: 900, fontSize: '0.88rem',
                    }}>{s.fix}</button>
                </div>
            ))}
            {!saved && reading && (
                <div role="status" style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', textAlign: 'center' }}>
                    ⏳ {t('نقرأ رابط الموقع…', 'Reading the location link…')}
                </div>
            )}
            {saved && (
                <div role="status" style={{
                    background: 'rgba(16, 185, 129, 0.12)', border: '1.5px solid rgba(16, 185, 129, 0.5)', borderRadius: 14,
                    padding: '12px 14px', fontSize: '0.95rem', fontWeight: 900, textAlign: 'center', color: 'var(--text-primary)',
                }}>✅ {t('تم الحفظ بنجاح', 'Saved Successfully')}</div>
            )}
            <div style={{ display: 'flex', gap: 10 }}>
                {act('publish', main, editing ? t('حفظ التعديلات والنشر', 'Save & Publish') : t('حفظ وإضافة العرض', 'Save & Add Deal'))}
                {editing && act('saveOnly', side, `💾 ${t('حفظ التعديل فقط', 'Save Only')}`)}
            </div>
            {editing ? (
                <button type="button" disabled={busy} onClick={onCancel} style={{
                    width: '100%', minHeight: 48, padding: 14, borderRadius: 16, border: 'none', cursor: busy ? 'progress' : 'pointer', opacity: busy ? 0.55 : 1,
                    background: 'var(--body-bg)', color: 'var(--text-secondary)', fontWeight: 800,
                }}>❌ {t('إلغاء التعديل والعودة', 'Cancel & Go Back')}</button>
            ) : act('addAnother', { ...side, width: '100%' }, t('إضافة وتكرار', 'Add Another'))}
        </div>
    );
};
