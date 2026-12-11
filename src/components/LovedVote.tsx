/**
 * LovedVote — «هل أعجبك العرض؟» (v16.93)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 أمرُ ناصر حرفياً: «أعجبني باللون الأزرق، لم يعجبني باللون الأصفر —
 *    أظهِر عدد الإعجاب في بايو التاجر، وفي حال عدم الإعجاب لا تظهره إلّا
 *    للتاجر نفسه ليقيّم عرضه».
 *
 * وما سبقه كان سؤالاً لا يُقاس: «هل العرضُ مطابقٌ لما وُصف؟». ولاحظ ناصر
 * عيبَه بنفسه: من يعرف السعرَ سابقاً يحكم على السعر، ومن لا يعرفه لا يعنيه
 * «المطابقة» أصلاً — فيبقى السؤالُ يُقرأ بثلاثة معانٍ. و«هل أعجبك؟» يُقاس.
 *
 * 🔴 **والسلبيُّ خاصّ، وهذا ليس تجميلاً**: يوتيوب أخفى عدّادَ الكره في ٢٠٢١
 *    **حمايةً لصغار الناشرين** من حملات الكره، وأبقى الزرَّ والعدَّ لصاحب
 *    القناة. وتجّارُنا صغار: متجرٌ جديدٌ بصوتٍ سلبيٍّ واحدٍ يموت قبل أن يبدأ.
 *
 * 🪤 ولا أخضرَ ولا أحمرَ هنا: قاعدةُ v11.98 تحفظهما لحالة المحلّ (مفتوح/مغلق)،
 *    والأزرقُ/الأصفرُ هما ما اختاره ناصر — فاتّفقا.
 * 🪤 وخرج إلى ملفّه لأن `AppContext` عند سقف السقّافة بالضبط: والفصلُ هو
 *    الصحيح أصلاً — هنا شكلٌ وحالةٌ محلّيّة، وهناك تنسيقٌ وآثارٌ جانبيّة.
 */
import React, { useState } from 'react';
import { DISLIKE_REASONS } from '../utils/helpers';

export interface LovedVoteProps {
    storeName: string;
    /** تصويتُ المستخدم الحاليّ: true أعجبه · false لم يعجبه · null لم يصوّت. */
    myVote: boolean | null;
    voting: boolean;
    isRTL: boolean;
    /** يُرجع true عند النجاح. السببُ للسلبيّ وحده. */
    onVote: (isReal: boolean, reason: string | null) => Promise<boolean>;
    /** متابعةٌ إلى خطوة النجوم بلا تغيير التصويت. */
    onProceed: () => void;
    onDismiss: () => void;
}

const BTN: React.CSSProperties = {
    width: '100%', padding: 16, borderRadius: 16, fontWeight: 900, fontSize: '1rem', border: 'none',
};

export const LovedVote: React.FC<LovedVoteProps> = ({
    storeName, myVote, voting, isRTL, onVote, onProceed, onDismiss,
}) => {
    // 🪤 «لم يعجبني» لا يُسجَّل بالنقرة الأولى: تُفتح الأسبابُ أوّلاً. وبلا هذا
    //    يصير السببُ شاشةً ثانيةً يتخطّاها الناس، فنخسر الشيءَ الوحيد المفيد.
    const [askReason, setAskReason] = useState(false);
    const hasVote = myVote === true || myVote === false;

    const save = async (isReal: boolean, reason: string | null) => {
        if (voting) return;
        const ok = await onVote(isReal, reason);
        if (ok) setAskReason(false);
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{
                fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', lineHeight: 1.7,
                background: 'var(--gray-100)', borderRadius: 12, padding: '10px 12px',
                textAlign: isRTL ? 'right' : 'left',
            }}>
                {isRTL
                    ? <>💙 <b>أعجبني</b>: أنصح غيري به.<br />💛 <b>لم يعجبني</b>: لا أنصح به.<br /><span style={{ opacity: 0.85 }}>«لم يعجبني» <b>لا يظهر لأحد</b> — يصل التاجرَ وحده ليُحسّن عرضه.</span></>
                    : <>💙 <b>Liked it</b>: I'd recommend it.<br />💛 <b>Didn't like it</b>: I wouldn't.<br /><span style={{ opacity: 0.85 }}>“Didn't like it” is <b>never shown publicly</b> — only the merchant sees it, to improve.</span></>}
            </div>

            {hasVote && !askReason && (
                <div style={{
                    fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.7,
                    background: myVote ? 'rgba(29,78,216,0.10)' : 'rgba(234,179,8,0.14)',
                    border: `1.5px solid ${myVote ? 'rgba(29,78,216,0.35)' : 'rgba(202,138,4,0.4)'}`,
                    borderRadius: 12, padding: '10px 12px', textAlign: 'center',
                }}>
                    {isRTL
                        ? <>رأيُك السابق: <b>{myVote ? '💙 أعجبني' : '💛 لم يعجبني'}</b><br /><span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>يمكنك تغييره الآن أو الإبقاء عليه.</span></>
                        : <>Your previous answer: <b>{myVote ? '💙 Liked it' : "💛 Didn't like it"}</b><br /><span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>You can change it now or keep it.</span></>}
                </div>
            )}

            {askReason ? (
                <>
                    <div style={{ fontSize: '0.86rem', fontWeight: 900, color: 'var(--text-primary)', textAlign: 'center' }}>
                        {isRTL ? `ما الذي لم يعجبك في عرض «${storeName}»؟` : `What didn't you like about “${storeName}”?`}
                    </div>
                    <div style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary)', textAlign: 'center', marginTop: -6 }}>
                        {isRTL ? 'نقرةٌ واحدة — ويصل التاجرَ وحده.' : 'One tap — and only the merchant sees it.'}
                    </div>
                    {DISLIKE_REASONS.map(r => (
                        <button
                            key={r.code}
                            type="button"
                            disabled={voting}
                            onClick={() => void save(false, r.code)}
                            style={{
                                ...BTN, padding: 13, fontSize: '0.92rem', fontWeight: 800,
                                background: 'rgba(234,179,8,0.14)', color: '#713f12',
                                border: '1.5px solid rgba(202,138,4,0.4)',
                                cursor: voting ? 'default' : 'pointer', opacity: voting ? 0.7 : 1,
                            }}
                        >{isRTL ? r.ar : r.en}</button>
                    ))}
                    <button
                        type="button"
                        onClick={() => setAskReason(false)}
                        style={{
                            width: '100%', padding: 10, background: 'none', border: 'none',
                            color: 'var(--text-secondary)', fontWeight: 700, fontSize: '0.8rem',
                            cursor: 'pointer', textDecoration: 'underline',
                        }}
                    >{isRTL ? '↩️ رجوع' : '↩️ Back'}</button>
                </>
            ) : (
                <>
                    <button
                        type="button"
                        disabled={voting}
                        onClick={() => void save(true, null)}
                        style={{
                            ...BTN,
                            border: myVote === true ? '2.5px solid #10b981' : 'none',
                            background: 'linear-gradient(135deg, #1d4ed8, #2563eb)', color: '#fff',
                            cursor: voting ? 'default' : 'pointer', opacity: voting ? 0.7 : 1,
                        }}
                    >
                        {isRTL ? '💙 أعجبني' : '💙 Liked it'}
                        {myVote === true ? (isRTL ? ' ✓ (رأيُك الحالي)' : ' ✓ (current)') : ''}
                    </button>
                    <button
                        type="button"
                        disabled={voting}
                        onClick={() => setAskReason(true)}
                        style={{
                            ...BTN,
                            border: myVote === false ? '2.5px solid #10b981' : 'none',
                            background: 'linear-gradient(135deg, #facc15, #eab308)', color: '#713f12',
                            cursor: voting ? 'default' : 'pointer', opacity: voting ? 0.7 : 1,
                        }}
                    >
                        {isRTL ? '💛 لم يعجبني' : "💛 Didn't like it"}
                        {myVote === false ? (isRTL ? ' ✓ (رأيُك الحالي)' : ' ✓ (current)') : ''}
                    </button>
                    {hasVote && (
                        <button
                            type="button"
                            onClick={onProceed}
                            style={{
                                width: '100%', padding: 13, borderRadius: 14,
                                border: '1.5px solid var(--border-color)', background: 'var(--body-bg)',
                                color: 'var(--text-primary)', fontWeight: 800, fontSize: '0.9rem', cursor: 'pointer',
                            }}
                        >{isRTL ? '↩️ متابعة بدون تغيير رأيي' : '↩️ Continue without changing'}</button>
                    )}
                    <button
                        type="button"
                        onClick={onDismiss}
                        style={{
                            width: '100%', padding: 10, marginTop: 2, background: 'none',
                            border: 'none', color: 'var(--text-secondary)', fontWeight: 700,
                            fontSize: '0.8rem', cursor: 'pointer', textDecoration: 'underline',
                        }}
                    >{isRTL ? 'لاحقاً' : 'Later'}</button>
                </>
            )}
        </div>
    );
};
