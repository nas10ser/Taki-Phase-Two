/**
 * FeedbackCard — رأيُ المشترين كما يراه التاجرُ وحده (v16.93)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 أمرُ ناصر: «في حال عدم الإعجاب لا تظهره إلّا للتاجر نفسه ليُقيّم عرضه».
 *    و«لم يعجبني» رقمٌ لا يُصلح شيئاً؛ ومعه **سببٌ** يصير قراراً: «٣ من ٤
 *    قالوا الكمّيّةُ أقلُّ ممّا توقّعوا» ⇒ يعرف ماذا يفعل غداً صباحاً.
 *
 * 🪤 **ونسبتُه مقرونةٌ بمتوسّط المنصّة، ولا لوحةَ صدارةٍ علنيّة**: تجربةٌ
 *    ميدانيّة (Journal of Accounting Research 2021) وجدت أن حصرَ القياس في
 *    صيغةٍ **نسبيّة** يرفع الأداء لأنه يزيد انخراطَ الشخص في مقارنة نفسِه
 *    بأقرانه؛ لكنّ بحثاً في Production & Operations Management (2025) يحذّر
 *    أن مقارنةَ البائعين **علناً** ليست دائماً محفّزة. ⇒ نسبيّةٌ، وخاصّة.
 *
 * 🪤 وموضعُه هذا الملفُّ لا `SellerDashboard`: تلك عند سقف السقّافة بالضبط،
 *    و«التحليلات» هي مكانُه الصحيح أصلاً — و`SellerAnalytics` محمَّلٌ كسولاً
 *    فلا يُثقل حزمةَ من لا يفتح التبويب.
 * 🪤 ولا يظهر بلا بيانات: «٠ من ٠» تُحبط التاجرَ الجديدَ بلا أن تُفيده.
 */
import React, { useEffect, useState } from 'react';
import { supabase } from '../../services/supabaseClient';
import { dislikeReasonLabel } from '../../utils/helpers';
import { arCount, POINTS, TIMES } from '../../utils/arPlural';

interface Summary {
    ok: boolean;
    liked: number; total: number;
    platform_liked: number; platform_total: number;
    reasons: { reason: string; n: number }[];
    weak: { deal_id: string; name: string; liked: number; total: number }[];
    min_votes: number; min_pct: number;
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

/** `given`: في لوحة المدير يصل رأيُ المتجر المختار مع أرقامه. وبدونه تسأل البطاقةُ عن صاحب الجلسة. */
export const FeedbackCard: React.FC<{ isRTL: boolean; given?: Summary | null }> = ({ isRTL, given }) => {
    const [own, setOwn] = useState<Summary | null>(null);
    const ask = given === undefined;
    useEffect(() => {
        if (!ask) return undefined;
        let alive = true;
        (async () => {
            const { data, error } = await supabase.rpc('merchant_feedback_summary');
            if (!alive || error || !data || (data as any).ok !== true) return;
            setOwn(data as Summary);
        })();
        return () => { alive = false; };
    }, [ask]);

    const d = ask ? own : given?.ok === true ? given : null;
    if (!d || d.total <= 0) return null;

    const mine = pct(d.liked, d.total);
    const plat = pct(d.platform_liked, d.platform_total);
    const ahead = mine - plat;
    const top = d.reasons && d.reasons.length ? d.reasons[0] : null;

    const box: React.CSSProperties = {
        background: 'var(--card-bg)', border: '1px solid var(--border-color)',
        borderRadius: 18, padding: 16, marginBottom: 14,
        direction: isRTL ? 'rtl' : 'ltr',
    };
    const label: React.CSSProperties = { fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' };

    return (
        <div style={box}>
            <div style={{ fontWeight: 900, fontSize: '0.95rem', marginBottom: 10, color: 'var(--text-primary)' }}>
                💚 {isRTL ? 'رأيُ المشترين — لك وحدك' : 'Buyer feedback — private to you'}
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
                <div style={{ flex: '1 1 110px' }}>
                    <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#047857' }}>{mine}%</div>
                    <div style={label}>{isRTL ? 'أعجبهم من عروضك' : 'liked your offers'}</div>
                </div>
                <div style={{ flex: '1 1 110px' }}>
                    <div style={{ fontSize: '1.5rem', fontWeight: 900, color: 'var(--text-secondary)' }}>{plat}%</div>
                    <div style={label}>{isRTL ? 'متوسّطُ تاكي' : 'TAKI average'}</div>
                </div>
            </div>

            <div style={{
                fontSize: '0.84rem', fontWeight: 800, lineHeight: 1.7,
                background: ahead >= 0 ? 'rgba(4,120,87,0.10)' : 'rgba(234,179,8,0.14)',
                border: `1.5px solid ${ahead >= 0 ? 'rgba(4,120,87,0.3)' : 'rgba(202,138,4,0.4)'}`,
                borderRadius: 12, padding: '10px 12px', color: 'var(--text-primary)',
            }}>
                {/* 🪤 والعددُ يُصاغ من المحرّك الواحد: «٢ نقطة» خطأٌ نحويّ
                    يمسكه `check-ar-plural` (وقد أمسكه فعلاً في أوّل كتابة). */}
                {ahead >= 0
                    ? (isRTL ? `أنت أعلى من متوسّط المنصّة بـ${arCount(ahead, POINTS, true)}. 👏` : `You are ${ahead} points above the platform average. 👏`)
                    : (isRTL ? `أنت أقلُّ من المتوسّط بـ${arCount(-ahead, POINTS, true)} — وأدناه ما قاله المشترون.` : `You are ${-ahead} points below average — their reasons are below.`)}
            </div>

            {top && (
                <div style={{ marginTop: 12 }}>
                    <div style={{ ...label, marginBottom: 6 }}>{isRTL ? 'أكثرُ سببٍ يتكرّر' : 'Most frequent reason'}</div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 900, color: 'var(--text-primary)' }}>
                        {dislikeReasonLabel(top.reason, isRTL)}
                        <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
                            {' · '}{isRTL ? arCount(top.n, TIMES) : `${top.n}×`}
                        </span>
                    </div>
                    {d.reasons.length > 1 && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                            {d.reasons.slice(1).map(r => (
                                <span key={r.reason} style={{
                                    fontSize: '0.74rem', fontWeight: 800, padding: '3px 9px', borderRadius: 999,
                                    background: 'var(--gray-100)', color: 'var(--text-secondary)',
                                }}>{dislikeReasonLabel(r.reason, isRTL)} · {r.n}</span>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {d.weak && d.weak.length > 0 && (
                <div style={{ marginTop: 12 }}>
                    <div style={{ ...label, marginBottom: 6 }}>
                        {isRTL ? 'ابدأ من هنا' : 'Start here'}
                    </div>
                    {d.weak.map(w => (
                        <div key={w.deal_id} style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', padding: '3px 0' }}>
                            🏷️ {w.name}
                        </div>
                    ))}
                </div>
            )}

            <div style={{ ...label, marginTop: 12, lineHeight: 1.7 }}>
                {isRTL
                    ? `لا يرى المشترون هذه الأرقام. وشارةُ «💚 مفضّل المشترين» تظهر على العرض عند ${d.min_votes} آراءٍ أو أكثر بنسبة ${d.min_pct}% إعجاب.`
                    : `Buyers never see these numbers. The «💚 Buyer favourite» badge appears on an offer at ${d.min_votes}+ answers with ${d.min_pct}% liked.`}
            </div>
        </div>
    );
};
