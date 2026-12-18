/**
 * DailyWindowsField — «تكرارٌ يوميّ في أوقاتٍ محدّدة» (v16.83)
 * ═══════════════════════════════════════════════════════════════════════════
 * طلبُ ناصر: «قد يكون يريد مثلا في الفتره الصباحية من ٩ صباحا للساعه ٢ مساء
 * عرض في وقت قلة الشراء وبعدها فتره ثانيه من الساعه ٧ مساء الى ١٢ صباحا
 * فترتين او فتره واحد اعطه الخيار وايضا اعطه خيار يبقيها كما هي من تاريخ
 * الى تاريخ فقط.»
 *
 * 🔴 منتصفُ الليل: `<input type="time">` لا يُنتج `24:00` إطلاقاً — أقصاه
 *    `23:59`، و«١٢:٠٠ ص» فيه تعني `00:00`. و`00:00` نهايةً **لا تفتح أبداً**
 *    (مقيسٌ على الدالّة الحيّة). فتُترجَم عند الحفظ `00:00` ⇐ `24:00`،
 *    وتُعاد ترجمتُها عند العرض. وبلا هذه الترجمة يصير اختيارُ «١٢:٠٠ ص»
 *    عرضاً ميّتاً بصمت.
 *
 * v17.25 (أمرُ ناصر) — التكرارُ مع «بالأيام» و«بالتاريخ» وحدهما. ومع غيرهما
 * لا يختفي القسمُ بصمت: يبقى سطرُ القاعدة مكانَه، فيعرف التاجرُ لماذا اختفى
 * المفتاح وأين يجده. (`allowed` يحسبه المنادي بـ`windowsAllowed` — قائمةُ سماح.)
 */
import React from 'react';
import { Shift } from '../../utils/workingHours';
import { MAX_WINDOWS, MIDNIGHT, windowsError } from '../../utils/dealWindow';
import { windowsRuleLabel } from '../../utils/publishError';

interface Props {
    isRTL: boolean;
    /** نظامُ الانتهاء المختار يقبل التكرار؟ لا ⇒ سطرُ القاعدة وحده، بلا مفتاح. */
    allowed: boolean;
    enabled: boolean;
    shifts: Shift[];
    onToggle: (on: boolean) => void;
    onChange: (shifts: Shift[]) => void;
}

/** ما يُعرض في الحقل ⇐ ما يُحفظ. `24:00` لا يقبله الحقلُ أصلاً. */
const toInput = (v: string): string => (v === MIDNIGHT ? '00:00' : v || '');
/** ما يُحفظ ⇐ ما اختاره: «١٢:٠٠ ص» نهايةً = منتصفُ الليل التالي. */
const fromInput = (v: string, isEnd: boolean): string => (isEnd && v === '00:00' ? MIDNIGHT : v);

const lbl: React.CSSProperties = { fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)' };
const inp: React.CSSProperties = {
    padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border-color)',
    background: 'var(--card-bg)', color: 'var(--text-primary)', fontSize: '0.82rem',
    fontWeight: 700, fontFamily: 'inherit', minWidth: 0, flex: 1,
};

export const DailyWindowsField: React.FC<Props> = ({ isRTL, allowed, enabled, shifts, onToggle, onChange }) => {
    // 🪤 لا خطّافَ في هذا المكوّن، فالرجوعُ المبكّر آمن — ومن يُضيف خطّافاً يضعه فوقه.
    if (!allowed) return (
        <div style={{ marginTop: 12, ...lbl, lineHeight: 1.7 }}>{windowsRuleLabel(isRTL)}</div>
    );

    const rows: Shift[] = enabled && shifts.length ? shifts : [['09:00', '14:00']];
    const err = enabled ? windowsError(rows, isRTL) : null;

    const setCell = (i: number, j: 0 | 1, v: string) => {
        const next = rows.map(s => [s[0], s[1]] as Shift);
        next[i][j] = fromInput(v, j === 1);
        onChange(next);
    };

    return (
        <div style={{ marginTop: 12 }}>
            <label style={{ display: 'flex', gap: 9, alignItems: 'flex-start', cursor: 'pointer' }}>
                <input
                    type="checkbox"
                    checked={enabled}
                    onChange={e => onToggle(e.target.checked)}
                    style={{ width: 18, height: 18, marginTop: 2, accentColor: 'var(--primary)', flexShrink: 0 }}
                />
                <span>
                    <span style={{ fontWeight: 900, fontSize: '0.82rem', color: 'var(--text-primary)' }}>
                        {isRTL ? '🔁 تكرار يوميّ في أوقات محدّدة' : '🔁 Repeat daily at set times'}
                    </span>
                    <span style={{ display: 'block', ...lbl, marginTop: 3, lineHeight: 1.7 }}>
                        {isRTL
                            ? 'لتنشيط أوقات الهدوء: يُحجز العرض في هذه الأوقات فقط، ويبقى ظاهراً بقيّة اليوم مع وقت إتاحته. واتركه مطفأً ليكون متاحاً من تاريخ إلى تاريخ كما هو.'
                            : 'For slow hours: bookable only inside these windows, still listed the rest of the day with its times. Leave off to keep it available date-to-date.'}
                    </span>
                </span>
            </label>

            {enabled && (
                <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
                    {rows.map((s, i) => (
                        <div key={i} style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
                            <span style={{ ...lbl, minWidth: 54 }}>
                                {i === 0 ? (isRTL ? 'الفترة ١' : 'Window 1') : (isRTL ? 'الفترة ٢' : 'Window 2')}
                            </span>
                            <input type="time" value={toInput(s[0])} style={inp}
                                   onChange={e => setCell(i, 0, e.target.value)} />
                            <span style={{ ...lbl, flexShrink: 0 }}>{isRTL ? 'إلى' : 'to'}</span>
                            <input type="time" value={toInput(s[1])} style={inp}
                                   onChange={e => setCell(i, 1, e.target.value)} />
                            {i === 1 && (
                                <button type="button" aria-label={isRTL ? 'حذف الفترة الثانية' : 'Remove second window'}
                                    onClick={() => onChange([rows[0]])}
                                    style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1rem', color: 'var(--danger)', flexShrink: 0 }}>✕</button>
                            )}
                        </div>
                    ))}

                    {rows.length < MAX_WINDOWS && (
                        <button type="button" onClick={() => onChange([...rows, ['19:00', MIDNIGHT] as Shift])}
                            style={{
                                justifySelf: 'start', background: 'var(--gray-100)', border: 'none',
                                borderRadius: 10, padding: '7px 13px', fontWeight: 900, fontSize: '0.74rem',
                                cursor: 'pointer', color: 'var(--text-primary)',
                            }}>
                            {isRTL ? '+ فترة ثانية' : '+ Second window'}
                        </button>
                    )}

                    {err && (
                        <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--danger)', lineHeight: 1.7 }}>
                            ⚠️ {err}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default DailyWindowsField;
