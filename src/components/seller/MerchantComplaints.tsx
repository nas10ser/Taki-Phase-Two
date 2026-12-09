/**
 * MerchantComplaints — «شكاوى عملائي» في لوحة التاجر (v16.81)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 ما بُني وما أُعيد استعمالُه: نظامُ الشكاوى قائمٌ منذ v14.92 بخيطه وردوده
 *    وحدِّ معدّله وإخفاءِ هويّة الإدارة. والناقصُ كان محورَ التاجر وحده —
 *    `complaints.target_id` كان **صفراً من خمس شكاوى**. فلا جدولَ جديد ولا
 *    خيطَ ثانٍ: نفسُ `complaint_thread` ونفسُ `complaint_reply`.
 *
 * 🔴 ولا تجميدَ لنشر عروضه (أمرُ ناصر صراحةً): التجميدُ يعاقب المشترين قبل
 *    التاجر — تختفي عروضُه فلا يجد المشتري ما يحجزه. والضغطُ يكون بالنصّ
 *    الصادق وبتنبيهٍ للإدارة عند تجاوز العتبة، لا بإيقاف بيعه.
 *
 * 🪤 والمدّةُ لا تُكتب رقماً نصّاً: تُقرأ من `complaints_sla_hours` الحيّ
 *    وتُصاغ بـ`hoursOrDaysGen` — أوّلُ ضبطٍ يجعل الرقمَ المكتوب كذباً.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { complaintRepository, MerchantComplaint, ComplaintReply } from '../../repositories/complaintRepository';
import { useApp } from '../../context/AppContext';
import { arCount, COMPLAINTS } from '../../utils/arPlural';

const CAT_AR: Record<string, string> = {
    app_issue: 'مشكلة في التطبيق', store_issue: 'مشكلة مع متجر',
    payment: 'دفع / سعر', suggestion: 'اقتراح', other: 'أخرى',
};

/** العدُّ التنازليّ — يُصاغ لحظياً فلا رقمَ مثبَّتٌ في نصّ. */
const countdown = (due: string | null, isRTL: boolean): { text: string; late: boolean } | null => {
    if (!due) return null;
    const ms = new Date(due).getTime() - Date.now();
    if (!Number.isFinite(ms)) return null;
    const late = ms <= 0;
    const abs = Math.abs(ms);
    const h = Math.floor(abs / 3600000);
    const m = Math.floor((abs % 3600000) / 60000);
    const span = h > 0 ? `${h}:${String(m).padStart(2, '0')}` : `0:${String(m).padStart(2, '0')}`;
    if (isRTL) return { text: late ? `تأخّر ${span}` : `يتبقّى ${span}`, late };
    return { text: late ? `${span} late` : `${span} left`, late };
};

interface Props { isRTL: boolean }

export const MerchantComplaints: React.FC<Props> = ({ isRTL }) => {
    const { customAlert } = useApp();
    const [rows, setRows] = useState<MerchantComplaint[]>([]);
    const [loading, setLoading] = useState(true);
    const [openId, setOpenId] = useState<string | null>(null);
    const [thread, setThread] = useState<ComplaintReply[]>([]);
    const [draft, setDraft] = useState('');
    const [busy, setBusy] = useState(false);
    const [, setTick] = useState(0);

    const load = useCallback(async () => {
        setLoading(true);
        setRows(await complaintRepository.merchantInbox(50));
        setLoading(false);
    }, []);

    useEffect(() => { void load(); }, [load]);

    // العدّادُ يتحرّك أمام عينه: رقمٌ ثابتٌ لا يُشعر بمهلة.
    useEffect(() => {
        const t = setInterval(() => setTick(n => n + 1), 60000);
        return () => clearInterval(t);
    }, []);

    const open = async (id: string) => {
        setOpenId(id);
        setThread(await complaintRepository.thread(id));
    };

    const send = async (id: string) => {
        const body = draft.trim();
        if (body.length < 2 || busy) return;
        setBusy(true);
        const res = await complaintRepository.reply(id, body);
        setBusy(false);
        if (!res.ok) {
            customAlert(res.msg || (isRTL ? '❌ تعذّر إرسال الردّ.' : '❌ Could not send the reply.'));
            return;
        }
        setDraft('');
        setThread(await complaintRepository.thread(id));
        void load();
    };

    const pending = rows.filter(r => r.needs_reply).length;
    const late = rows.filter(r => r.overdue).length;

    if (loading) {
        return <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>…</div>;
    }

    return (
        <div style={{ display: 'grid', gap: 12 }}>
            {/* النصُّ الاحترافيُّ: يقول الأثرَ ولا يهدّد، ويظهر حين يصدق فقط. */}
            {late > 0 && (
                <div style={{
                    padding: '12px 14px', borderRadius: 14,
                    background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.4)',
                    fontSize: '0.8rem', fontWeight: 700, lineHeight: 1.8, color: 'var(--text-primary)',
                }}>
                    ⏳ {isRTL
                        ? `لديك ${arCount(late, COMPLAINTS)} تجاوزت مهلة الردّ. كثرةُ الشكاوى والتأخّر في الردّ عليها تظهر للإدارة وقد تؤثّر في ثقة المشترين بمتجرك — وردٌّ قصيرٌ صادقٌ يُغلق أكثرها.`
                        : `${late} complaint(s) are past the reply deadline. Slow replies are visible to support and can affect buyer trust — a short honest reply closes most of them.`}
                </div>
            )}

            {rows.length === 0 && (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontWeight: 700 }}>
                    {isRTL ? '✅ لا شكاوى على متجرك.' : '✅ No complaints for your store.'}
                </div>
            )}

            {rows.map(r => {
                const cd = countdown(r.merchant_due_at, isRTL);
                const isOpen = openId === r.id;
                return (
                    <div key={r.id} style={{
                        background: 'var(--card-bg)', borderRadius: 16, padding: 14,
                        border: r.overdue ? '1.5px solid rgba(239,68,68,0.5)' : '1px solid var(--border-color)',
                    }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                            <span style={{ fontWeight: 900, fontSize: '0.9rem' }}>
                                {r.subject || CAT_AR[r.category] || r.category}
                            </span>
                            {cd && (
                                <span style={{
                                    fontSize: '0.72rem', fontWeight: 900, borderRadius: 999, padding: '3px 9px',
                                    background: cd.late ? 'rgba(239,68,68,0.16)' : 'rgba(16,185,129,0.14)',
                                    color: cd.late ? '#b91c1c' : '#047857',
                                }}>⏳ {cd.text}</span>
                            )}
                            {r.merchant_replied_at && !cd && (
                                <span style={{ fontSize: '0.72rem', fontWeight: 900, color: '#047857' }}>
                                    ✅ {isRTL ? 'ردَدت' : 'Replied'}
                                </span>
                            )}
                            <span style={{ marginInlineStart: 'auto', fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                                {r.buyer_name}
                            </span>
                        </div>

                        <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600, lineHeight: 1.8 }}>
                            {r.message}
                        </div>

                        <button
                            type="button"
                            onClick={() => (isOpen ? setOpenId(null) : void open(r.id))}
                            style={{
                                marginTop: 10, background: 'var(--gray-100)', border: 'none', borderRadius: 10,
                                padding: '8px 14px', fontWeight: 900, fontSize: '0.8rem', cursor: 'pointer',
                                color: 'var(--text-primary)',
                            }}
                        >
                            {isOpen ? (isRTL ? 'إغلاق' : 'Close')
                                    : (isRTL ? `الردّ والمحادثة (${r.reply_count})` : `Reply & thread (${r.reply_count})`)}
                        </button>

                        {isOpen && (
                            <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
                                {thread.map(t => (
                                    <div key={t.id} style={{
                                        background: 'var(--gray-100)', borderRadius: 12, padding: '9px 12px',
                                        fontSize: '0.8rem', fontWeight: 600, lineHeight: 1.7,
                                    }}>
                                        <b>{t.author_name}</b>: {t.body}
                                    </div>
                                ))}
                                <textarea
                                    value={draft}
                                    onChange={e => setDraft(e.target.value)}
                                    placeholder={isRTL ? 'اكتب ردّك للمشتري…' : 'Write your reply…'}
                                    style={{
                                        width: '100%', minHeight: 72, padding: 12, borderRadius: 12,
                                        border: '1.5px solid var(--border-color)', background: 'var(--body-bg)',
                                        color: 'var(--text-primary)', fontFamily: 'inherit', fontSize: '0.85rem',
                                    }}
                                />
                                <button
                                    type="button"
                                    disabled={busy || draft.trim().length < 2}
                                    onClick={() => void send(r.id)}
                                    style={{
                                        background: 'var(--primary)', color: '#fff', border: 'none',
                                        borderRadius: 12, padding: '10px 16px', fontWeight: 900,
                                        cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1,
                                    }}
                                >
                                    {isRTL ? 'إرسال الردّ' : 'Send reply'}
                                </button>
                            </div>
                        )}
                    </div>
                );
            })}

            {pending > 0 && rows.length > 0 && (
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, textAlign: 'center' }}>
                    {isRTL ? `${arCount(pending, COMPLAINTS)} تنتظر ردّك` : `${pending} awaiting your reply`}
                </div>
            )}
        </div>
    );
};

export default MerchantComplaints;
