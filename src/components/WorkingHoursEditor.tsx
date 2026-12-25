import React, { useState } from 'react';
import { DayView, WorkingHours, DAY_NAMES_AR, DAY_NAMES_EN, fmtClock, getShopStatus, statusPill, todayHoursLabel } from '../utils/workingHours';
import { MAX_PERIODS, foldView, timeToMin, viewOf } from '../../shared/storeHours';

/**
 * WorkingHoursEditor — متى يُحجز من المتجر: دائماً، أو بساعاتٍ لكلّ يوم (v11.77 · v17.44)
 *
 * واليومُ مغلق · أو بساعاتٍ محدّدة (فترةٌ أو فترتان) · أو ٢٤ ساعة. ونهايةٌ قبل البداية إغلاقٌ في
 * اليوم التالي، ويقوله سطرٌ تحت الفترة. والتحويلُ بين ما يُكتب هنا وما يُحفظ في `shared/storeHours.js`.
 *
 * 🔴 لا ساعاتِ مفروضة: من لم يختر لا يُحفظ له شيء، ومتجرٌ بلا ساعاتٍ يُحجز منه في أيّ وقت.
 * 🔴 والمسوّدةُ تحمل ما لُمس وحده: يومٌ حُفظ من جهازٍ آخر والمحرّرُ مفتوحٌ هنا يبقى كما حُفظ.
 * 🔴 والبطاقةُ المطويّة تقول المحفوظَ على الخادم لا ما في الحقول، وما لم يُحفظ يقوله سطرُه (v17.38).
 */
interface Props {
    /** المحفوظُ — و`null` بلا ساعات، و`undefined` لم يُقرأ بعد: لا يُسأل عنه ولا يُكتب فوقه. */
    value: WorkingHours | null | undefined;
    isRTL: boolean;
    saving?: boolean;
    /** v17.32 — `false` = لم يُحفظ: يبقى المحرّرُ مفتوحاً على ما كُتب فيه. */
    onSave: (wh: WorkingHours) => Promise<boolean> | void;
    /** انطوت بعد أيّامٍ سبعة: الصفحةُ تُعيد صاحبَها إليها، وإلّا بقي أمام بطاقةٍ أخرى. */
    onFold?: () => void;
}

type Kind = 'always' | 'days';
interface Hours { kind: Kind | null; week: DayView[] }
/** ما لُمس ولم يُحفظ — و`undefined` يومٌ لم يُمسّ: يبقى على المحفوظ. */
interface Draft { kind: Kind; days: (DayView | undefined)[] }
type Period = DayView['periods'][number];

const WEEK = [0, 1, 2, 3, 4, 5, 6];
const UNTOUCHED: Draft['days'] = WEEK.map(() => undefined);
const FIRST: Period = { from: '09:00', to: '22:00' };
/** اقتراحُ الفترة الثانية — وفارغةٌ إن كانت الأولى لا تنتهي قبلها أو تعبر منتصف الليل: لا يُقترح ما يُرفض عند الحفظ. */
const secondAfter = ({ from, to }: Period): Period => (from < to && to <= '16:00' ? { from: '16:00', to: '23:00' } : { from: '', to: '' });
const MODES = [['closed', 'مغلق', 'Closed'], ['hours', 'ساعات محدّدة', 'Set hours'], ['all', '٢٤ ساعة', '24 hours']] as const;

/** المحفوظُ كما يُحرَّر — ومن لم يكتب ساعاتٍ قطّ يبدأ من اقتراحٍ لا يُحفظ إلّا باختياره. */
const savedHours = (value: Props['value']): Hours => {
    const week = viewOf(value?.days);
    const kind = !value ? null : value.enabled === true ? 'days' : 'always';
    const written = kind === 'days' || week.some(d => d.mode !== 'closed');
    return { kind, week: written ? week : WEEK.map(() => ({ mode: 'hours', periods: [FIRST] })) };
};
const meaning = (h: Hours): string => (h.kind === 'days' ? JSON.stringify(foldView(h.week)) : String(h.kind));

const card: React.CSSProperties = { background: 'var(--card-bg)', borderRadius: 16, padding: 14, border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' };
const small: React.CSSProperties = { fontSize: '0.75rem', color: 'var(--text-secondary, var(--gray-400))', fontWeight: 700, lineHeight: 1.6 };
const link: React.CSSProperties = { background: 'transparent', border: 'none', padding: '4px 0', color: 'var(--primary)', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer' };
/** الكلمةُ وخانتُها معاً: إن ضاق السطرُ نزلتا معاً، ولا تبقى «إلى» وحدها فوق خانتها. */
const pair: React.CSSProperties = { ...small, display: 'inline-flex', alignItems: 'center', gap: 6 };
const timeBox: React.CSSProperties = { padding: '5px 8px', borderRadius: 8, border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-primary)', fontWeight: 700, fontSize: '0.8rem' };
const note = (rgb: string): React.CSSProperties => ({ padding: '9px 12px', borderRadius: 10, background: `rgba(${rgb},0.12)`, color: 'var(--text-primary)', fontSize: '0.8rem', fontWeight: 700, lineHeight: 1.7 });

const WorkingHoursEditor: React.FC<Props> = ({ value, isRTL, saving, onSave, onFold }) => {
    const saved = savedHours(value);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [open, setOpen] = useState(false);                        // ومن لم يُجب بعد تُفتح له دائماً
    const [problem, setProblem] = useState<{ day: number; error: string } | null>(null);
    const edited: Hours = draft ? { kind: draft.kind, week: saved.week.map((day, i) => draft.days[i] || day) } : saved;
    const { kind, week } = edited;
    const answered = saved.kind === 'always' || getShopStatus(value).configured;
    const names = isRTL ? DAY_NAMES_AR : DAY_NAMES_EN;
    const t = (ar: string, en: string) => (isRTL ? ar : en);
    const title = t('ساعات عمل المحل', 'Working Hours');

    const fold = () => { setOpen(false); onFold?.(); };
    const edit = (change: (days: Draft['days']) => Draft) => { setDraft(d => change(d ? d.days : UNTOUCHED)); setOpen(true); setProblem(null); };
    const setDay = (day: number, change: (d: DayView) => DayView) =>
        edit(days => ({ kind: 'days', days: days.map((x, i) => (i === day ? change(x || saved.week[i]) : x)) }));
    const setMode = (day: number, mode: DayView['mode']) => setDay(day, d => ({ mode, periods: d.periods.length ? d.periods : [FIRST] }));
    const setTime = (day: number, at: number, side: keyof Period, time: string) =>
        setDay(day, d => ({ ...d, periods: d.periods.map((p, i) => (i === at ? { ...p, [side]: time } : p)) }));

    const why = (error: string, day: number): string => {
        const name = names[day], next = names[(day + 1) % 7];
        switch (error) {
            case 'same': return t(`يوم ${name}: البداية والنهاية وقتٌ واحد. إن كان مفتوحاً طوال اليوم فاختر «٢٤ ساعة».`, `${name}: the start and the end are the same time. If it is open all day, choose “24 hours”.`);
            case 'order': return t(`يوم ${name}: الفترة الأولى تنتهي قبل بدايتها. وما يمتدّ إلى ما بعد منتصف الليل يُكتب في الفترة الثانية.`, `${name}: the first period ends before it starts. Hours that run past midnight go in the second period.`);
            case 'overlap': return t(`يوم ${name}: الفترة الثانية يجب أن تبدأ بعد نهاية الأولى (مثلاً 7:00 ص ثم 4:30 م).`, `${name}: the second period must start after the first ends.`);
            case 'night': return t(`يوم ${name} يمتدّ إلى ما بعد فتح يوم ${next}. عدّل نهاية الأوّل أو بداية الثاني.`, `${name} runs past the time ${next} opens. Change where the first ends or where the second starts.`);
            default: return t(`يوم ${name}: اكتب وقت البداية ووقت النهاية لكلّ فترة.`, `${name}: enter a start and an end time for every period.`);
        }
    };
    /** فترةٌ لا تنتهي في يومها: متى تُغلق فعلاً — فيُرى «ص» مكان «م» قبل الحفظ. */
    const nightNote = (day: number, { from, to }: Period): string => {
        const a = timeToMin(from), b = timeToMin(to);
        if (a === null || b === null || (b >= a && b !== 0)) return '';
        return b === 0 ? t('🌙 يغلق منتصف الليل.', '🌙 Closes at midnight.')
            : t(`🌙 يغلق في اليوم التالي: ${names[(day + 1) % 7]} ${fmtClock(to, true)}.`, `🌙 Closes the next day: ${names[(day + 1) % 7]} ${fmtClock(to, false)}.`);
    };

    const save = () => {
        const folded = kind === 'days' ? foldView(week) : { days: value?.days || {} };       // «دائماً» يُبقي جدولَه لمن يعود إليه
        if ('error' in folded) { setProblem(folded); return; }
        setProblem(null);
        void Promise.resolve(onSave({ enabled: kind === 'days', days: folded.days })).then((ok) => { if (ok !== false) { setDraft(null); fold(); } });
    };

    if (value === undefined) {
        return <div style={{ ...card, display: 'flex', gap: 8, alignItems: 'center' }}><span style={{ fontSize: '1.2rem' }}>🕐</span><b style={{ fontSize: '0.9rem' }}>{title}</b><span style={small}>{t('جارٍ التحميل…', 'Loading…')}</span></div>;
    }
    if (answered && !open) {
        const pill = saved.kind === 'days' ? statusPill(value, isRTL) : { tone: 'open', text: t('مفتوح دائماً', 'Always open') };
        const [dot, rgb] = pill.tone === 'closed' ? ['🔴', '239,68,68'] : pill.tone === 'soon' ? ['🟠', '245,158,11'] : ['🟢', '16,185,129'];
        return (
            <div style={card}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span style={{ fontSize: '1.2rem' }}>🕐</span>
                        <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 900, color: 'var(--text-primary)', fontSize: '0.9rem' }}>{title}</div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3, flexWrap: 'wrap' }}>
                                <span style={{ background: `rgba(${rgb},0.14)`, color: `rgb(${rgb})`, fontWeight: 900, fontSize: '0.75rem', padding: '2px 9px', borderRadius: 999 }}>{dot} {pill.text}</span>
                                <span style={small}>{saved.kind === 'days' ? todayHoursLabel(value, isRTL) : t('يُحجز من متجرك في أيّ وقت', 'Customers can book at any time')}</span>
                            </div>
                        </div>
                    </div>
                    <button type="button" onClick={() => setOpen(true)}
                        style={{ flexShrink: 0, background: 'var(--gray-100)', color: 'var(--primary)', border: 'none', borderRadius: 10, padding: '8px 14px', fontWeight: 900, fontSize: '0.8rem', cursor: 'pointer' }}>
                        ✏️ {t('تعديل', 'Edit')}
                    </button>
                </div>
                {draft && meaning(edited) !== meaning(saved) && (
                    <div style={{ ...note('245,158,11'), marginTop: 10 }}>⚠️ {t('عندك تغييرٌ لم يُحفظ — وما يراه عملاؤك هو المكتوب أعلاه.', 'You have a change that is not saved — customers still see what is written above.')}</div>
                )}
            </div>
        );
    }

    return (
        <fieldset disabled={saving} style={{ ...card, margin: 0, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <span style={{ fontSize: '1.3rem' }}>🕐</span>
                <div>
                    <div style={{ fontWeight: 900, color: 'var(--text-primary)', fontSize: '0.95rem' }}>{title}</div>
                    <div style={small}>{t('اختياري — متى يستطيع العملاء الحجز من متجرك؟', 'Optional — when can customers book from your store?')}</div>
                </div>
            </div>

            <div role="group" aria-label={title} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {([
                    ['always', '🟢', t('مفتوح دائماً', 'Always open'), t('يُحجز في أيّ وقت، ليلاً ونهاراً.', 'Customers can book at any time, day or night.')],
                    ['days', '🗓', t('ساعات لكلّ يوم', 'Hours for each day'), t('يُقفل الحجز خارجها، ويرى العميل موعد الفتح.', 'Booking closes outside them, and customers see when you open.')],
                ] as const).map(([k, icon, label, text]) => (
                    <button key={k} type="button" aria-pressed={kind === k} onClick={() => edit(days => ({ kind: k, days }))}
                        style={{ textAlign: 'start', padding: '10px 12px', borderRadius: 12, cursor: 'pointer', background: 'var(--body-bg)', border: `2px solid ${kind === k ? 'var(--primary)' : 'transparent'}` }}>
                        <span style={{ display: 'block', fontWeight: 900, fontSize: '0.85rem', color: 'var(--text-primary)' }}>{icon} {label}</span>
                        <span style={{ ...small, display: 'block', marginTop: 3 }}>{text}</span>
                    </button>
                ))}
            </div>

            {kind === 'days' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                    {week.map(({ mode, periods }, d) => (
                        <div key={d} style={{ background: 'var(--body-bg)', borderRadius: 12, padding: '10px 12px', border: `1px solid ${problem?.day === d ? 'var(--danger)' : 'var(--border-color)'}` }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                                <span style={{ fontWeight: 800, color: 'var(--text-primary)', fontSize: '0.85rem' }}>{names[d]}</span>
                                <div role="group" aria-label={names[d]} style={{ display: 'flex', background: 'var(--gray-100)', borderRadius: 10, padding: 3 }}>
                                    {MODES.map(([m, ar, en]) => (
                                        <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(d, m)}
                                            style={{ border: 'none', borderRadius: 8, padding: '5px 9px', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap', background: mode === m ? 'var(--primary)' : 'transparent', color: mode === m ? 'white' : 'var(--text-secondary)' }}>
                                            {t(ar, en)}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            {mode === 'hours' && periods.map((p, i) => {
                                const which = periods.length > 1 ? t(`${names[d]}، الفترة ${i + 1}`, `${names[d]}, period ${i + 1}`) : names[d];
                                return <div key={i} style={{ marginTop: 8 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                        <span style={pair}>{t('من', 'From')}
                                            <input type="time" value={p.from} aria-label={t(`${which}: يفتح`, `${which}: opens`)} onChange={e => setTime(d, i, 'from', e.target.value)} style={timeBox} />
                                        </span>
                                        <span style={pair}>{t('إلى', 'to')}
                                            <input type="time" value={p.to} aria-label={t(`${which}: يغلق`, `${which}: closes`)} onChange={e => setTime(d, i, 'to', e.target.value)} style={timeBox} />
                                        </span>
                                        {i > 0 && (
                                            <button type="button" onClick={() => setDay(d, x => ({ ...x, periods: x.periods.filter((_, j) => j !== i) }))} aria-label={t(`حذف ${which}`, `Delete ${which}`)} style={{ background: 'transparent', border: 'none', color: 'var(--danger)', fontSize: '0.95rem', cursor: 'pointer' }}>🗑</button>
                                        )}
                                    </div>
                                    {nightNote(d, p) && <div style={{ ...small, marginTop: 4, color: 'var(--text-primary)' }}>{nightNote(d, p)}</div>}
                                </div>;
                            })}
                            {mode !== 'closed' && (
                                <div style={{ display: 'flex', gap: 16, marginTop: 6 }}>
                                    {mode === 'hours' && periods.length < MAX_PERIODS && (
                                        <button type="button" onClick={() => setDay(d, x => ({ ...x, periods: [...x.periods, secondAfter(x.periods[0])] }))} aria-label={t(`فترة ثانية: ${names[d]}`, `Second period: ${names[d]}`)} style={link}>+ {t('فترة ثانية', 'Second period')}</button>
                                    )}
                                    <button type="button" onClick={() => edit(() => ({ kind: 'days', days: WEEK.map(() => week[d]) }))} aria-label={t(`انسخ لكلّ الأيام: ${names[d]}`, `Copy to all days: ${names[d]}`)} style={link}>📋 {t('انسخ لكلّ الأيام', 'Copy to all days')}</button>
                                </div>
                            )}
                        </div>
                    ))}
                    {week.every(d => d.mode === 'closed') && (
                        <div style={note('245,158,11')}>⚠️ {t('كلُّ الأيّام مغلقة: لن يستطيع أحدٌ الحجز من متجرك حتى تفتح يوماً.', 'Every day is closed: nobody can book from your store until you open a day.')}</div>
                    )}
                </div>
            )}

            {problem && <div role="alert" style={{ ...note('239,68,68'), marginTop: 10 }}>❗ {why(problem.error, problem.day)}</div>}
            {(kind || answered) && (
                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                    {kind && (
                        <button type="button" onClick={save}
                            style={{ flex: 1, padding: '11px', borderRadius: 12, background: 'var(--primary)', color: 'white', border: 'none', fontWeight: 900, fontSize: '0.9rem', cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.7 : 1, boxShadow: '0 6px 16px var(--primary-glow)' }}>
                            {saving ? t('جارٍ الحفظ…', 'Saving…') : t('💾 حفظ وتصغير', '💾 Save')}
                        </button>
                    )}
                    {answered && (
                        <button type="button" onClick={fold}
                            style={{ flexShrink: 0, padding: '11px 16px', borderRadius: 12, background: 'var(--gray-100)', color: 'var(--text-primary)', border: 'none', fontWeight: 900, fontSize: '0.9rem', cursor: 'pointer' }}>
                            ▲ {t('تصغير', 'Collapse')}
                        </button>
                    )}
                </div>
            )}
        </fieldset>
    );
};

export default WorkingHoursEditor;
