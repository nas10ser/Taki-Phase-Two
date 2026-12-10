/**
 * BundleItemsField — «ماذا يشمل العرض» في نموذج التاجر (v16.79)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 هذا ما حلّ محلّ النسبة المئويّة في صناعة الإحساس بالقيمة. حين يقرأ
 *    المشتري «قهوتان · كرواسان · عصير بـ٢٩» فهو من يحسب القيمة — ونحن لا
 *    نقارن بشيء، فلا ادّعاءَ تخفيضٍ ولا سؤالَ ترخيص.
 *
 * 🪤 وهو **ثالثُ شيءٍ يشبه اثنين قائمين**، والفرقُ مكتوبٌ في `mock.ts`:
 *    · ماذا يشمل (هنا)   — وصفٌ بلا سعرٍ ولا مخزون، كلُّه يأتي المشتري.
 *    · أنواع المنتج       — يختار واحداً، ولكلّ نوعٍ سعرُه وكمّيتُه.
 *    · إضافات وتفضيلات    — يضيفها فوق اختياره، وقد ترفع المبلغ.
 *    ولذلك يُعرض الفرقُ **مثالاً واحداً يمرّ على الثلاثة** لا شرحاً مطوّلاً.
 *
 * 🪤 والعددُ بلا حدّ (قرارُ ناصر ٩ ديسمبر): يكتب أربعاً أو عشراً، والبطاقةُ
 *    تعرض ما تسعه المساحةُ وحدها وصفحةُ العرض تعرضها كلَّها.
 */
import React from 'react';
import { hasPriceClaim } from '../../utils/priceClaim';

interface Props {
    isRTL: boolean;
    items: string[];
    setItems: (next: string[]) => void;
    labelStyle: React.CSSProperties;
    fieldInputStyle: React.CSSProperties;
}

const MAX_LEN = 60;

export const BundleItemsField: React.FC<Props> = ({
    isRTL, items, setItems, labelStyle, fieldInputStyle,
}) => {
    const rows = items.length ? items : [''];

    const setAt = (i: number, v: string) => {
        const next = [...rows];
        next[i] = v.slice(0, MAX_LEN);
        setItems(next);
    };

    return (
        <div style={{ marginBottom: 15 }}>
            <label style={labelStyle}>
                🧺 {isRTL ? 'ماذا يشمل العرض (اختياري)' : "What's included (optional)"}
            </label>

            <div style={{
                margin: '0 0 10px', padding: '10px 14px', borderRadius: 12,
                background: 'rgba(13, 148, 136, 0.08)', border: '1px solid rgba(13, 148, 136, 0.3)',
                fontSize: '0.74rem', fontWeight: 700, lineHeight: 1.9, color: 'var(--text-primary)',
            }}>
                {isRTL ? (
                    <>
                        مثالٌ واحدٌ يوضّح الفرق بين الثلاثة — <b>فطور الصباح ٢٩ ر.س</b>:<br />
                        <b>ماذا يشمل</b>: قهوتان · كرواسان · عصير ← يأتيه كلُّه، ولا يختار.<br />
                        <b>أنواع المنتج</b>: لشخصين ٢٩ · لأربعة ٥٢ ← يختار واحداً، ولكلٍّ كمّيتُه.<br />
                        <b>إضافات وتفضيلات</b>: حليب لوز ‎+٣ · بدون سكّر ‎+٠ ← يضيفها فوق اختياره.
                    </>
                ) : (
                    <>
                        One example for all three — <b>Breakfast, SAR 29</b>:<br />
                        <b>Included</b>: 2 coffees · croissant · juice ← all of it comes, no choosing.<br />
                        <b>Versions</b>: for two 29 · for four 52 ← pick one, each has its own stock.<br />
                        <b>Add-ons</b>: almond milk +3 · no sugar +0 ← added on top of the pick.
                    </>
                )}
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
                {rows.map((line, i) => {
                    const bad = hasPriceClaim(line);
                    return (
                        <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <span style={{ fontWeight: 900, color: 'var(--text-muted)', minWidth: 14 }}>·</span>
                            <input
                                type="text"
                                value={line}
                                onChange={e => setAt(i, e.target.value)}
                                maxLength={MAX_LEN}
                                placeholder={isRTL ? `العنصر ${i + 1} (مثال: قهوتان مختصّتان)` : `Item ${i + 1} (e.g. 2 specialty coffees)`}
                                style={{
                                    ...fieldInputStyle,
                                    flex: 1, minWidth: 0,
                                    borderColor: bad ? 'var(--danger)' : (fieldInputStyle as any).borderColor,
                                }}
                            />
                            {rows.length > 1 && (
                                <button
                                    type="button"
                                    onClick={() => setItems(rows.filter((_, k) => k !== i))}
                                    aria-label={isRTL ? 'حذف العنصر' : 'Remove item'}
                                    style={{
                                        background: 'var(--danger-light)', color: 'var(--danger)',
                                        border: 'none', borderRadius: 10, padding: '8px 12px',
                                        fontWeight: 900, cursor: 'pointer', flexShrink: 0,
                                    }}
                                >✕</button>
                            )}
                        </div>
                    );
                })}
            </div>

            {rows.some(l => hasPriceClaim(l)) && (
                <div role="alert" style={{ marginTop: 8, fontSize: '0.75rem', fontWeight: 800, color: 'var(--danger)', lineHeight: 1.7 }}>
                    {isRTL
                        ? '⚠️ لا تُكتب نسبةُ خصمٍ ولا سعرٌ سابق هنا — اكتب العنصرَ نفسه.'
                        : '⚠️ No percentages or previous prices here — just name the item.'}
                </div>
            )}

            <button
                type="button"
                onClick={() => setItems([...rows, ''])}
                style={{
                    marginTop: 10, background: 'var(--gray-100)', border: 'none',
                    borderRadius: 10, padding: '9px 14px', fontWeight: 900,
                    color: 'var(--text-primary)', cursor: 'pointer', fontSize: '0.82rem',
                }}
            >
                ➕ {isRTL ? 'إضافة عنصر' : 'Add item'}
            </button>
        </div>
    );
};

export default BundleItemsField;
