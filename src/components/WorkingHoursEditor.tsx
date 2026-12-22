import React, { useState } from 'react';
import { WorkingHours, Shift, defaultWorkingHours, DAY_NAMES_AR, DAY_NAMES_EN, fmtClock, isValidWorkingHours, statusPill, todayHoursLabel } from '../utils/workingHours';

/**
 * WorkingHoursEditor — Google-Maps-style per-day shop hours (ساعات عمل المحل).
 * Each day: open/closed toggle + up to two shifts (e.g. 8:30–12:30 then 4:00–11:00).
 * "Copy to all days" for the common case, plus a master enable switch. v11.77
 */
interface Props {
    value?: WorkingHours | null;
    isRTL: boolean;
    saving?: boolean;
    /** v17.32 — `false` = لم يُحفظ: يبقى المحرّرُ مفتوحاً على ما كُتب فيه. */
    onSave: (wh: WorkingHours) => Promise<boolean> | void;
}

// Display order Sun→Sat (Saudi week). Friday/Saturday last so the weekend reads naturally.
const ORDER = [0, 1, 2, 3, 4, 5, 6];

const WorkingHoursEditor: React.FC<Props> = ({ value, isRTL, saving, onSave }) => {
    const init: WorkingHours = (value && value.days) ? { enabled: value.enabled !== false, days: { ...value.days } } : defaultWorkingHours();
    const [enabled, setEnabled] = useState<boolean>(init.enabled);
    const [days, setDays] = useState<Record<string, Shift[]>>(() => {
        const d: Record<string, Shift[]> = {};
        for (const i of ORDER) d[String(i)] = Array.isArray(init.days[String(i)]) ? init.days[String(i)].map(s => [s[0], s[1]] as Shift) : [];
        return d;
    });
    // Expanded the first time (no hours yet); collapsed once configured — the seller
    // taps «تعديل» to re-open it any time. v11.77
    const [expanded, setExpanded] = useState<boolean>(!isValidWorkingHours(value));
    const [err, setErr] = useState<string>('');
    const dayNames = isRTL ? DAY_NAMES_AR : DAY_NAMES_EN;

    // تحقّق: داخل كل فترة البداية قبل النهاية، والفترة الثانية تبدأ بعد نهاية الأولى
    // (بلا تداخل) — نفس قاعدة البوت. يمنع مثل «٧:٠٠ ثم ٤:٣٠» الذي قصده ناصر. v11.95
    const toMin = (hhmm: string) => { const [h, m] = String(hhmm).split(':'); return (parseInt(h, 10) || 0) * 60 + (parseInt(m, 10) || 0); };
    const save = () => {
        if (enabled) {
            for (const i of ORDER) {
                let prevEnd = -1;
                for (const sh of (days[String(i)] || [])) {
                    const a = toMin(sh[0]), b = toMin(sh[1]);
                    if (a >= b) { setErr(isRTL ? `يوم ${dayNames[i]}: وقت البداية يجب أن يكون قبل وقت النهاية.` : `${dayNames[i]}: start time must be before end time.`); return; }
                    if (a < prevEnd) { setErr(isRTL ? `يوم ${dayNames[i]}: الفترة الثانية يجب أن تبدأ بعد نهاية الأولى (مثلاً ٧:٠٠ص ثم ٤:٣٠م).` : `${dayNames[i]}: the second shift must start after the first ends.`); return; }
                    prevEnd = b;
                }
            }
        }
        setErr('');
        void Promise.resolve(onSave({ enabled, days })).then((ok) => { if (ok !== false) setExpanded(false); });
    };

    const setShift = (d: number, idx: number, which: 0 | 1, val: string) => {
        setDays(prev => {
            const arr = (prev[String(d)] || []).map(s => [s[0], s[1]] as Shift);
            if (!arr[idx]) arr[idx] = ['09:00', '22:00'];
            arr[idx][which] = val;
            return { ...prev, [String(d)]: arr };
        });
    };
    const toggleDay = (d: number, open: boolean) => setDays(prev => ({ ...prev, [String(d)]: open ? [['09:00', '22:00']] : [] }));
    const addShift = (d: number) => setDays(prev => ({ ...prev, [String(d)]: [...(prev[String(d)] || []), ['16:00', '23:00'] as Shift] }));
    const removeShift = (d: number, idx: number) => setDays(prev => ({ ...prev, [String(d)]: (prev[String(d)] || []).filter((_, i) => i !== idx) }));
    const copyToAll = (d: number) => {
        const src = days[String(d)] || [];
        setDays(() => { const out: Record<string, Shift[]> = {}; for (const i of ORDER) out[String(i)] = src.map(s => [s[0], s[1]] as Shift); return out; });
    };

    const card: React.CSSProperties = { background: 'var(--card-bg)', borderRadius: 16, padding: 14, border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' };

    // Collapsed summary — shown once hours are set; tap «تعديل» to re-open.
    if (!expanded) {
        const pill = enabled ? statusPill({ enabled, days }, isRTL) : { tone: 'none' as const, text: isRTL ? 'موقوفة' : 'Off' };
        const bg = pill.tone === 'open' ? 'rgba(16,185,129,0.12)' : pill.tone === 'soon' ? 'rgba(245,158,11,0.14)' : pill.tone === 'closed' ? 'rgba(239,68,68,0.12)' : 'var(--gray-100)';
        const col = pill.tone === 'open' ? '#10b981' : pill.tone === 'soon' ? '#f59e0b' : pill.tone === 'closed' ? '#ef4444' : 'var(--gray-500)';
        const dot = pill.tone === 'closed' ? '🔴' : pill.tone === 'soon' ? '🟠' : pill.tone === 'open' ? '🟢' : '⚪';
        return (
            <div style={{ ...card, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <span style={{ fontSize: '1.2rem' }}>🕐</span>
                    <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 900, color: 'var(--text-primary)', fontSize: '0.9rem' }}>{isRTL ? 'ساعات عمل المحل' : 'Working Hours'}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3, flexWrap: 'wrap' }}>
                            <span style={{ background: bg, color: col, fontWeight: 900, fontSize: '0.75rem', padding: '2px 9px', borderRadius: 999 }}>{dot} {pill.text}</span>
                            {enabled && <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary, var(--gray-400))', fontWeight: 700, direction: 'ltr' }}>{todayHoursLabel({ enabled, days }, isRTL)}</span>}
                        </div>
                    </div>
                </div>
                <button type="button" onClick={() => setExpanded(true)}
                    style={{ flexShrink: 0, background: 'var(--gray-100)', color: 'var(--primary)', border: 'none', borderRadius: 10, padding: '8px 14px', fontWeight: 900, fontSize: '0.8rem', cursor: 'pointer' }}>
                    ✏️ {isRTL ? 'تعديل' : 'Edit'}
                </button>
            </div>
        );
    }

    return (
        <div style={card}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: enabled ? 12 : 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: '1.3rem' }}>🕐</span>
                    <div>
                        <div style={{ fontWeight: 900, color: 'var(--text-primary)', fontSize: '0.95rem' }}>{isRTL ? 'ساعات عمل المحل' : 'Shop Working Hours'}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary, var(--gray-400))', fontWeight: 700 }}>{isRTL ? 'اختياري — تظهر للعملاء وتمنع الحجز خارج الدوام' : 'Optional — shown to customers; blocks booking when closed'}</div>
                    </div>
                </div>
                {/* master switch */}
                <button type="button" onClick={() => setEnabled(e => !e)} aria-label="toggle"
                    style={{ width: 50, height: 28, borderRadius: 999, border: 'none', cursor: 'pointer', background: enabled ? 'var(--primary)' : 'var(--gray-300)', position: 'relative', flexShrink: 0, transition: 'background .2s' }}>
                    <span style={{ position: 'absolute', top: 3, [enabled ? (isRTL ? 'left' : 'right') : (isRTL ? 'right' : 'left')]: 3, width: 22, height: 22, borderRadius: '50%', background: 'white', boxShadow: '0 1px 4px rgba(0,0,0,0.3)', transition: 'all .2s' } as React.CSSProperties} />
                </button>
            </div>

            {enabled && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {ORDER.map(d => {
                        const shifts = days[String(d)] || [];
                        const isOpen = shifts.length > 0;
                        return (
                            <div key={d} style={{ background: 'var(--body-bg)', borderRadius: 12, padding: '10px 12px', border: '1px solid var(--border-color)' }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                    <span style={{ fontWeight: 800, color: 'var(--text-primary)', fontSize: '0.85rem', minWidth: 64 }}>{dayNames[d]}</span>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                        {isOpen && shifts.length < 2 && (
                                            <button type="button" onClick={() => addShift(d)} title={isRTL ? 'فترة ثانية' : 'Second shift'}
                                                style={{ background: 'transparent', border: '1px dashed var(--primary)', color: 'var(--primary)', borderRadius: 8, padding: '3px 8px', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer' }}>+ {isRTL ? 'فترة' : 'shift'}</button>
                                        )}
                                        {isOpen && (
                                            <button type="button" onClick={() => copyToAll(d)} title={isRTL ? 'انسخ لكل الأيام' : 'Copy to all days'}
                                                style={{ background: 'transparent', border: 'none', color: 'var(--accent)', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer' }}>📋 {isRTL ? 'للكل' : 'all'}</button>
                                        )}
                                        <button type="button" onClick={() => toggleDay(d, !isOpen)}
                                            style={{ background: isOpen ? 'rgba(16,185,129,0.12)' : 'var(--gray-100)', color: isOpen ? 'var(--primary)' : 'var(--gray-500)', border: 'none', borderRadius: 8, padding: '4px 10px', fontSize: '0.75rem', fontWeight: 900, cursor: 'pointer', minWidth: 54 }}>
                                            {isOpen ? (isRTL ? 'مفتوح' : 'Open') : (isRTL ? 'مغلق' : 'Closed')}
                                        </button>
                                    </div>
                                </div>
                                {isOpen && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                                        {shifts.map((s, idx) => (
                                            <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary, var(--gray-400))', fontWeight: 700 }}>{isRTL ? 'من' : 'From'}</span>
                                                <input type="time" value={s[0]} onChange={e => setShift(d, idx, 0, e.target.value)}
                                                    style={{ padding: '5px 8px', borderRadius: 8, border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-primary)', fontWeight: 700, fontSize: '0.8rem' }} />
                                                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary, var(--gray-400))', fontWeight: 700 }}>{isRTL ? 'إلى' : 'to'}</span>
                                                <input type="time" value={s[1]} onChange={e => setShift(d, idx, 1, e.target.value)}
                                                    style={{ padding: '5px 8px', borderRadius: 8, border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-primary)', fontWeight: 700, fontSize: '0.8rem' }} />
                                                {idx > 0 && (
                                                    <button type="button" onClick={() => removeShift(d, idx)} aria-label={isRTL ? 'حذف هذه الفترة' : 'Delete this shift'} style={{ background: 'transparent', border: 'none', color: 'var(--danger)', fontSize: '0.95rem', cursor: 'pointer' }}>🗑</button>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {err && (
                <div role="alert" style={{ marginTop: 10, padding: '9px 12px', borderRadius: 10, background: 'rgba(239,68,68,0.12)', color: '#ef4444', fontSize: '0.82rem', fontWeight: 700, lineHeight: 1.6 }}>
                    ❗ {err}
                </div>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button type="button" disabled={saving} onClick={save}
                    style={{ flex: 1, padding: '11px', borderRadius: 12, background: 'var(--primary)', color: 'white', border: 'none', fontWeight: 900, fontSize: '0.9rem', cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.7 : 1, boxShadow: '0 6px 16px var(--primary-glow)' }}>
                    {saving ? (isRTL ? 'جارٍ الحفظ…' : 'Saving…') : (isRTL ? '💾 حفظ وتصغير' : '💾 Save')}
                </button>
                {isValidWorkingHours(value) && (
                    <button type="button" onClick={() => setExpanded(false)}
                        style={{ flexShrink: 0, padding: '11px 16px', borderRadius: 12, background: 'var(--gray-100)', color: 'var(--text-primary)', border: 'none', fontWeight: 900, fontSize: '0.9rem', cursor: 'pointer' }}>
                        ▲ {isRTL ? 'تصغير' : 'Collapse'}
                    </button>
                )}
            </div>
        </div>
    );
};

export default WorkingHoursEditor;
