/**
 * HoldSpanField — خانةُ مهلةٍ في بطاقة المدير: رقمٌ ووحدتُه، أو تاريخٌ ووقت (v17.58)
 *
 * أمرُ ناصر (٣٠ ديسمبر ٢٠٢٦): «أضف لي بالأيام، وأعطني الصلاحية لأخلّيها إلى وقتٍ أريده، سواء شهر أو شهرين أو سنة أو
 * إلى ما أريد». وتحت الخانة ما تعنيه بالأيّام وتاريخُ نهايتها: «ساعتان» و«شهران» رقمٌ واحد لا يفرّقهما إلا الوحدة.
 *
 * 🪤 والرقمُ يبقى حين تتبدّل الوحدة: من كتب 60 ثمّ ضغط «يوم» أراد ستّين يوماً، لا يومين ونصفاً.
 * 🪤 والتاريخُ يحمل معه المدّةَ المحفوظة: إليها تعود الطلباتُ الجديدة حين يقترب أو يمضي.
 */
import React from 'react';
import { HOUR_MS, dayLabel, hijriLabel, momentLabel, riyadhMoment, riyadhParts, windowLabel } from '../../utils/pickupWindow';
import { SPAN_HOURS, spanToHours, spanUnit, type SpanUnit } from '../../utils/holdSpan';
import { parseHoldHours } from '../../utils/bookingHold';

export type HoldUnit = SpanUnit | 'date' | 'min';
/** ما تحت يد المدير. */
export interface HoldDraft { text: string; unit: HoldUnit; date: string; time: string; /** وحدةُ `text` والخانةُ تاريخ. */ of?: SpanUnit }
/** ما على الخادم: المدّةُ (بالساعات، أو بالدقائق للختم) والموعدُ إن كان سارياً. */
export interface HoldSaved { n: number; until: number | null }

/** نهايةُ اليوم: ما يبدأ به الوقت، وما يُحسب به سقفٌ يُختار يومُه وحده. */
export const DAY_END = '23:59';

export const holdDraft = ({ n, until }: HoldSaved, minutes = false): HoldDraft => {
    const unit = minutes ? 'min' : spanUnit(n), at = until === null ? { date: '', time: DAY_END } : riyadhParts(until);
    return { text: String(minutes ? n : n / SPAN_HOURS[unit as SpanUnit]), unit: until === null ? unit : 'date', of: minutes ? undefined : unit as SpanUnit, ...at };
};
/** ضغطُ وحدة. ومن «تاريخ» تعود المدّةُ التي قبله بوحدتها: 31 يوماً تصير 744 ساعة لا 31 ساعة، وما لا يتمّ بها يُترك فارغاً ليُكتب. */
export const withUnit = (d: HoldDraft, unit: SpanUnit | 'date'): Partial<HoldDraft> => {
    if (d.unit !== 'date') return unit === 'date' ? { unit, of: d.unit as SpanUnit } : { unit };
    const x = parseHoldHours(d.text);
    if (unit === 'date' || !d.of || unit === d.of || typeof x !== 'number') return { unit };
    const n = spanToHours(x, d.of) / SPAN_HOURS[unit];
    return { unit, text: unit === 'hour' || Number.isInteger(n) ? String(n) : '' };
};
export const sameDraft = (a: HoldDraft, b: HoldDraft): boolean =>
    a.unit === b.unit && (a.unit === 'date' ? a.date === b.date && a.time === b.time : a.text === b.text);

/** بوحدة القاعدة. و`null` فارغ، و`undefined` غيرُ مقروء، كما يقولها القارئ. */
export const draftCount = (d: HoldDraft): number | null | undefined => {
    const x = parseHoldHours(d.text);
    return typeof x !== 'number' || d.unit === 'min' || d.unit === 'date' ? x : spanToHours(x, d.unit);
};
export const draftMoment = (d: HoldDraft): number | null => (d.unit === 'date' ? riyadhMoment(d.date, d.time) : null);

const UNITS: ReadonlyArray<readonly [HoldUnit, string]> = [['hour', 'ساعة'], ['day', 'يوم'], ['month', 'شهر'], ['year', 'سنة'], ['date', 'تاريخ']];

const input: React.CSSProperties = {
    padding: '9px 11px', fontSize: '.85rem', borderRadius: 'var(--adm-r-sm)', border: '1px solid var(--adm-border)',
    background: 'var(--adm-surface)', color: 'var(--adm-fg)', minHeight: 44, fontWeight: 800, fontFamily: 'inherit',
};
const says: React.CSSProperties = { fontSize: '.76rem', lineHeight: 1.7, fontWeight: 800, color: 'var(--adm-fg)', marginTop: 8 };

export const HoldSpanField: React.FC<{
    icon: string; label: string; hint: string;
    draft: HoldDraft;
    onChange: (part: Partial<HoldDraft>) => void;
    /** «تاريخ» لخانتَي الاستلام، ولخادمٍ يعرفه. `day`: يومٌ بلا وقت، ينتهي بنهايته. */
    dates?: 'moment' | 'day' | null;
    onPickDate: () => void;
    /** المدّةُ التي تسري بعد التاريخ. */
    after: number;
    /** ما كُتب داخل المدى والخطوة: لا يُقال تاريخٌ لِما سيُرفض. */
    valid: boolean;
    /** محفوظٌ يخالف القاعدةَ ولم يُمسّ. */
    note: string | null;
}> = ({ icon, label, hint, draft: d, onChange, dates = null, onPickDate, after, valid, note }) => {
    // ويومٌ اختير يبقى مكتوباً ولو مُسح وقتُه
    const count = draftCount(d), at = draftMoment(d), day = d.unit === 'date' ? riyadhMoment(d.date, DAY_END) : null, left = at === null ? 0 : at - Date.now();
    const spoken = d.unit !== 'date' && d.unit !== 'min' && valid && typeof count === 'number' && (d.unit !== 'hour' || count >= 48);
    return (
        <div style={{ padding: 12, borderRadius: 'var(--adm-r-sm)', border: '1px solid var(--adm-border)', background: 'var(--adm-surface-2)' }}>
            <div style={{ fontSize: '.84rem', fontWeight: 800, color: 'var(--adm-fg)', marginBottom: 7 }}>{icon} {label}</div>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                {d.unit !== 'date' && (
                    // 🔴 v17.26 — نصٌّ لا `number`: حقلُ الأرقام يُسقط الفاصلةَ قبل أن يقرأ الكودُ شيئاً. والدقائقُ بلا زرّ كسر.
                    <input type="text" inputMode={d.unit === 'min' ? 'numeric' : 'decimal'} dir="ltr" autoComplete="off" aria-label={label} className="adm-focusable"
                        value={d.text} onChange={(e) => onChange({ text: e.target.value })} style={{ ...input, flex: '1 1 82px', minWidth: 0, maxWidth: d.unit === 'min' ? 82 : undefined, textAlign: 'center' }} />
                )}
                {d.unit === 'min' ? <span style={{ fontSize: '.76rem', fontWeight: 800, color: 'var(--adm-fg-2)' }}>دقيقة</span> : (
                    <div role="group" aria-label={`وحدة «${label}»`} style={{
                        // خمسةُ أزرارٍ لا يسعها سطرُ الحقل على جوّالٍ ضيّق: تنزل تحته بعرض البطاقة
                        display: 'flex', flex: dates ? '6 1 240px' : '3 1 196px', minWidth: 0, gap: 3, padding: 3, borderRadius: 'var(--adm-r-sm)', background: 'var(--adm-surface)', border: '1px solid var(--adm-border)',
                    }}>
                        {UNITS.filter(([id]) => id !== 'date' || dates).map(([id, name]) => {
                            const on = d.unit === id;
                            return (
                                <button key={id} type="button" aria-pressed={on} onClick={() => onChange(withUnit(d, id as SpanUnit | 'date'))} className="adm-focusable tap-target"
                                    style={{
                                        flex: 1, minWidth: 0, minHeight: 36, padding: '4px 2px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: '.76rem', fontWeight: 800,
                                        background: on ? 'var(--adm-accent)' : 'transparent', color: on ? '#ffffff' : 'var(--adm-fg-2)',
                                    }}>
                                    {name}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
            {d.unit === 'date' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                    <button type="button" onClick={onPickDate} aria-label={`تاريخ «${label}»${day === null ? '' : `: ${dayLabel(day, true)}`}`} className="adm-focusable"
                        style={{ ...input, flex: '2 1 170px', cursor: 'pointer', textAlign: 'right', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        {day === null ? 'اضغط لاختيار التاريخ' : <span>{dayLabel(day, true)}<span style={{ display: 'block', fontSize: '.7rem', color: 'var(--adm-fg-2)' }}>{hijriLabel(day, true)}</span></span>}
                        <span aria-hidden="true">📅</span>
                    </button>
                    {dates === 'moment' && (
                        <input type="time" aria-label={`وقت «${label}»`} value={d.time} onChange={(e) => onChange({ time: e.target.value })} className="adm-focusable"
                            style={{ ...input, flex: '1 1 96px', textAlign: 'center' }} />
                    )}
                </div>
            )}
            {spoken && <div style={says}>= {windowLabel(count as number, true)}، من اليوم حتى {dayLabel(Date.now() + (count as number) * HOUR_MS, true)}</div>}
            {at !== null && (
                <div style={says}>
                    {left <= 0 ? 'هذا الموعد مضى. اختر موعداً قادماً.'
                        : <>حتى {momentLabel(at, true)}. وبعده تعود إلى {windowLabel(after, true, true)}.</>}
                </div>
            )}
            {note && <div role="note" style={{ fontSize: '.7rem', lineHeight: 1.8, fontWeight: 800, color: 'var(--adm-warn-fg)', marginTop: 8 }}>{note}</div>}
            <div style={{ fontSize: '.7rem', lineHeight: 1.8, color: 'var(--adm-fg-3)', marginTop: 8 }}>{hint}</div>
        </div>
    );
};

export default HoldSpanField;
