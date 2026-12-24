/**
 * RefundPanel — قرار التاجر في طلب إلغاء واسترداد (v14.18)
 * ═══════════════════════════════════════════════════════════════════════════
 * القرار للتاجر وحده وفق سياسته المعلنة — تاكي لا تبتّ ولا تحتفظ بالمال.
 * ودور هذه البطاقة أن تجعل القرار **موثّقاً**: مبلغ ومرجع وتاريخ، وإشعارٌ
 * دائن على الفاتورة، وإشعارٌ للمشتري بكل خطوة.
 *
 * تحلّ محلّ زرّ «❌ إلغاء الطلب» على الطلبات المدفوعة: إلغاءٌ صامت لطلبٍ دفع
 * صاحبه كان يُعيد الكمّية للتاجر ويترك المشتري بلا بضاعة ولا مال ولا أثر.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { refundRepository, mapRefundRow, BookingRefund } from '../../repositories/refundRepository';
import RefundButton from './RefundButton';
import { reasonText } from '../../data/refundReasons';
import { approveCancelLabels } from '../../utils/confirmLabels';

const money = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);

type RefundPanelProps = {
    order: any;
    isRTL: boolean;
    onChanged?: () => void | Promise<void>;
};

/** طلبُ الاسترداد اليدويّ (v14.18) — تسجيلُ ردٍّ أجراه التاجر بيده. */
const RefundRequestPanel: React.FC<RefundPanelProps> = ({ order, isRTL, onChanged }) => {
    const { customAlert, customConfirm, customPrompt } = useApp();
    const paid = !!order?.paidAt;
    const amount = Number(order?.paidAmount) > 0
        ? Number(order.paidAmount)
        : (Number(order?.totalAmount) > 0 ? Number(order.totalAmount) : 0);

    const [refund, setRefund] = useState<BookingRefund | null>(null);
    const [busy, setBusy] = useState(false);
    const [ready, setReady] = useState(false);

    // `force` بعد أي إجراء: الصفّ الممرَّر صار قديماً لحظتها، فلا يُقرأ منه.
    const reload = useCallback(async (force = false) => {
        if (!paid || !order?.barcode) { setReady(true); return; }
        // v14.24 — الصفّ يحمل الحالة أصلاً (browse_bookings): نداءٌ لكل بطاقة
        // كان يعني عشرين نداءً في صفحة واحدة، أغلبها يعود فارغاً.
        if (!force && order.refund !== undefined) {
            setRefund(order.refund ? mapRefundRow(order.refund) : null);
            setReady(true);
            return;
        }
        setRefund(await refundRepository.get(order.barcode));
        setReady(true);
    }, [paid, order?.barcode]);
    useEffect(() => { reload(); }, [reload]);

    if (!paid || !ready) return null;

    const wrap: React.CSSProperties = {
        marginTop: 10, padding: '12px 14px', borderRadius: 16,
        background: 'rgba(245,158,11,0.10)', border: '1px solid rgba(245,158,11,0.4)',
        fontSize: '0.78rem', fontWeight: 700, lineHeight: 1.8, color: 'var(--text-primary)',
    };
    const btn = (bg: string): React.CSSProperties => ({
        flex: 1, minWidth: 120, padding: '10px 12px', borderRadius: 12, border: 'none',
        background: bg, color: '#fff', fontWeight: 900, fontSize: '0.78rem',
        cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1,
    });

    const doRefund = async (r: BookingRefund | null) => {
        const due = Number(r?.amount ?? amount);
        // v14.21 — الطلبُ المكتمل لا يُلغى (الفاتورة الضريبية المجمّدة تتّكئ
        // على نهائيّة حالته). و v15.06/09 بدّلت النصف الثاني: كمّيتُه **تعود**
        // إن أجاب التاجر بنعم على سؤال «رجعت البضاعة؟» أدناه.
        const stillOpen = order.status === 'pending' || order.status === 'acknowledged';
        // v15.09 (طلب ناصر) — «رجعت البضاعة؟» يُسأل عند كلّ ردّ لطلبٍ مكتمل:
        // بعضُ التجار يترك القطعة المعيبة للمشتري **ويردّ المال**، فالجوابُ
        // واقعةُ طلبٍ لا سياسةُ متجر. ولا يُسأل عن طلبٍ لم يُستلم: كمّيتُه
        // تعود دائماً لأن البضاعة لم تخرج، وسؤالٌ جوابُه واحدٌ ليس سؤالاً.
        let restock: boolean | undefined;
        if (!stillOpen) {
            restock = await customConfirm(isRTL
                ? '📦 رجعت البضاعة إلى مخزونك؟ (أي: هل تعود الكمّية أم تبقى ناقصة؟)\n\n• نعم — استعدتَ القطعة فتعود إلى مخزونك.\n• لا — تركتَها للمشتري (هديةً أو لعيبٍ) وردَدتَ المال فقط.\n\nجوابُك يخصّ هذا الطلب وحده.'
                : '📦 Did the goods come back to your stock?\n\n• Yes — you got the item back, so it returns to your stock.\n• No — you left it with the buyer (a gift, or faulty) and refunded the money only.\n\nThis answer applies to this order only.');
        }
        const ok = await customConfirm(isRTL
            ? `تأكيد ردّ المبلغ\n\nالمبلغ: ${money(due)} ر.س\n\nأكّد هذا فقط بعد أن ترسل المبلغ فعلاً من بوابتك أو حسابك. سيُسجَّل إشعار دائن على الفاتورة ويصل المشتري إشعار.\n\n${stillOpen ? 'وسيُلغى الطلب وتعود الكمّية للبيع.' : restock ? 'والطلب مكتملٌ ويبقى كذلك، وستعود كمّيته إلى مخزونك كما أجبت.' : 'والطلب مكتملٌ ويبقى كذلك، ولن تعود كمّيته إلى المخزون كما أجبت.'}`
            : `Confirm refund\n\nAmount: ${money(due)} SAR\n\nConfirm only after you actually sent the money. A credit note is recorded and the buyer is notified.\n\n${stillOpen ? 'The order will be cancelled and the stock returned.' : restock ? 'The order stays completed, and its stock returns to you as you answered.' : 'The order stays completed, and its stock will NOT return as you answered.'}`);
        if (!ok) return;
        const ref = await customPrompt(isRTL
            ? 'رقم مرجع التحويل (من بوابتك أو بنكك) — يُطبع على الفاتورة:'
            : 'Transfer reference (from your gateway or bank) — printed on the invoice:');
        // 🔴 v14.24 — ضغطُ «إلغاء» على هذه النافذة كان يمضي في التسجيل: يُختم
        // الاسترداد ويُحرق رقمٌ من سلسلة الإشعارات الدائنة ويُلغى الطلب ويصل
        // المشتري إشعار «أكّد التاجر ردّ المبلغ» — وهو لم يحوّل شيئاً بعد.
        // خطوة لا رجعة فيها تُبنى على ضغطةِ تراجع.
        if (ref == null) return;
        if (!String(ref).trim()) {
            await customAlert(isRTL
                ? '⚠️ رقم المرجع مطلوب: هو إثبات التحويل ويُطبع على فاتورة المشتري.'
                : '⚠️ A reference is required — it is the proof of transfer printed on the buyer\'s invoice.');
            return;
        }
        setBusy(true);
        const res = await refundRepository.resolve(order.barcode, 'refund', {
            amount: due, ref: String(ref || ''), method: isRTL ? 'بوابة الدفع' : 'gateway',
            ...(typeof restock === 'boolean' ? { restock } : {}),
        });
        setBusy(false);
        if (!res.ok) { await customAlert('⚠️ ' + reasonText(res.error, isRTL)); return; }
        await reload(true); await onChanged?.();
        await customAlert(isRTL
            ? `✅ سُجِّل الردّ. إشعار دائن: ${res.creditNoteNo}${res.orderCancelled ? '\nوأُلغي الطلب وعادت الكمّية للبيع.' : (restock ? '\nوعادت كمّيته إلى مخزونك كما أجبت.' : '\nولم تعُد كمّيته إلى المخزون كما أجبت.')}`
            : `✅ Refund recorded. Credit note: ${res.creditNoteNo}${res.orderCancelled ? '\nThe order was cancelled and the stock returned.' : (restock ? '\nIts stock returned to you as you answered.' : '\nIts stock did not return, as you answered.')}`);
    };

    // ── لا طلب بعد: التاجر يملك إلغاءً يُسجّل الدَّين عليه ─────────────────
    if (!refund || refund.status === 'withdrawn' || refund.status === 'declined') {
        // طلبٌ مغلق بلا طلب استرداد قائم: لا شيء يُعرض. أمّا الطلب المفتوح
        // فيُعرض له زرّ «أقرّ الإلغاء».
        if (!(order.status === 'pending' || order.status === 'acknowledged')) return null;
        return (
            <div style={wrap}>
                <div style={{ fontWeight: 900 }}>
                    💳 {isRTL ? `طلب مدفوع إلكترونياً — ${money(amount)} ر.س` : `Paid online — ${money(amount)} SAR`}
                </div>
                <div style={{ marginTop: 4, color: 'var(--text-secondary)' }}>
                    {isRTL
                        ? 'لا يُلغى هذا الطلب بضغطة: المال في حسابك أنت، فإلغاؤه يترك المشتري بلا بضاعة ولا مال. إن اضطررت للإلغاء (نفاد البضاعة مثلاً) يُسجَّل المبلغ ديناً عليك ويبقى الطلب قائماً حتى تؤكّد ردّه.'
                        : 'This order cannot be cancelled with one tap: the money is in your account. If you must cancel (out of stock), the amount is recorded as owed to the buyer until you confirm the refund.'}
                </div>
                {refund?.status === 'declined' && (
                    <div style={{ marginTop: 6, color: 'var(--text-secondary)' }}>
                        {isRTL ? 'سبق أن رفضتَ طلب استرداد على هذا الطلب.' : 'You previously declined a refund request on this order.'}
                    </div>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                    <button disabled={busy} style={btn('linear-gradient(135deg,#f59e0b,#d97706)')}
                        onClick={async () => {
                            // v14.21 — الصياغة تطابق ما يحدث: هذا **إقرار** بالإلغاء
                            // ويُسجّل الدَّين؛ والطلب لا يُغلق إلا عند تأكيد التحويل.
                            const ok = await customConfirm(isRTL
                                ? `⚠️ إقرار إلغاء طلب مدفوع\n\nالمبلغ ${money(amount)} ر.س يُسجَّل ديناً عليك للمشتري ويصله إشعار بذلك.\n\nالطلب يبقى قائماً حتى تؤكّد التحويل من نفس البطاقة — وعندها يُغلق وتعود الكمّية للبيع.\n\nهل تريد المتابعة؟`
                                : `⚠️ Approve cancelling a paid order\n\n${money(amount)} SAR is recorded as owed to the buyer and they are notified.\n\nThe order stays open until you confirm the transfer from this card — only then is it closed and the stock returned.\n\nContinue?`, approveCancelLabels(isRTL));
                            if (!ok) return;
                            const note = await customPrompt(isRTL ? 'سبب الإلغاء (يصل المشتري):' : 'Cancellation reason (sent to the buyer):');
                            if (note == null) return;   // «إلغاء» يعني تراجُعاً لا متابعة
                            setBusy(true);
                            const res = await refundRepository.resolve(order.barcode, 'open', { note: String(note || '') });
                            setBusy(false);
                            if (!res.ok) { await customAlert('⚠️ ' + reasonText(res.error, isRTL)); return; }
                            await reload(true); await onChanged?.();
                        }}>
                        {isRTL ? '❌ أقرّ الإلغاء وسجّل الدَّين' : '❌ Approve cancelling & record the debt'}
                    </button>
                </div>
            </div>
        );
    }

    // ── طلب المشتري قيد المراجعة ───────────────────────────────────────────
    if (refund.status === 'requested') {
        return (
            <div style={{ ...wrap, background: 'rgba(239,68,68,0.10)', borderColor: 'rgba(239,68,68,0.4)' }}>
                <div style={{ fontWeight: 900 }}>
                    ↩️ {isRTL ? `طلب إلغاء واسترداد — ${money(refund.amount)} ر.س` : `Cancellation & refund request — ${money(refund.amount)} SAR`}
                </div>
                {refund.reason && (
                    <div style={{ marginTop: 4, color: 'var(--text-secondary)' }}>
                        {isRTL ? 'سبب المشتري: ' : 'Buyer reason: '}{refund.reason}
                    </div>
                )}
                <div style={{ marginTop: 6, color: 'var(--text-secondary)' }}>
                    {isRTL
                        ? 'القرار لك وفق سياسة متجرك المعلنة. تاكي تُسجّل وتُبلّغ ولا تبتّ.'
                        : 'The decision is yours under your published policy. TAKI records and notifies; it does not adjudicate.'}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                    <button disabled={busy} style={btn('linear-gradient(135deg,#10b981,#059669)')}
                        onClick={() => doRefund(refund)}>
                        {isRTL ? '✅ أكّدت ردّ المبلغ' : '✅ I refunded it'}
                    </button>
                    <button disabled={busy} style={btn('linear-gradient(135deg,#64748b,#475569)')}
                        onClick={async () => {
                            const note = await customPrompt(isRTL
                                ? 'سبب الرفض وفق سياستك المعلنة (يصل المشتري):'
                                : 'Reason for declining, per your published policy (sent to the buyer):');
                            if (note == null) return;
                            setBusy(true);
                            const res = await refundRepository.resolve(order.barcode, 'decline', { note: String(note || '') });
                            setBusy(false);
                            if (!res.ok) { await customAlert('⚠️ ' + reasonText(res.error, isRTL)); return; }
                            await reload(true); await onChanged?.();
                        }}>
                        {isRTL ? '↩️ اعتذار وفق السياسة' : '↩️ Decline per policy'}
                    </button>
                </div>
            </div>
        );
    }

    // ── أقررتَ الاسترداد ولم تؤكّد التحويل بعد ──────────────────────────────
    if (refund.status === 'approved') {
        return (
            <div style={wrap}>
                <div style={{ fontWeight: 900 }}>
                    💛 {isRTL ? `مبلغ مستحقّ للمشتري — ${money(refund.amount)} ر.س` : `Owed to the buyer — ${money(refund.amount)} SAR`}
                </div>
                <div style={{ marginTop: 4, color: 'var(--text-secondary)' }}>
                    {isRTL
                        ? `${(order.status === 'pending' || order.status === 'acknowledged') ? 'الطلب ما زال قائماً. ' : ''}حوِّل المبلغ من بوابتك ثم أكّده هنا ليُسجَّل إشعار دائن على الفاتورة.`
                        : 'Transfer it from your gateway, then confirm here so a credit note is recorded on the invoice.'}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button disabled={busy} style={btn('linear-gradient(135deg,#10b981,#059669)')}
                        onClick={() => doRefund(refund)}>
                        {isRTL ? '✅ أكّدت ردّ المبلغ' : '✅ I refunded it'}
                    </button>
                </div>
            </div>
        );
    }

    // ── تمّ ────────────────────────────────────────────────────────────────
    return (
        <div style={{ ...wrap, background: 'rgba(16,185,129,0.10)', borderColor: 'rgba(16,185,129,0.4)' }}>
            <div style={{ fontWeight: 900 }}>
                ✅ {isRTL ? `رُدّ المبلغ — ${money(Number(refund.refundAmount ?? refund.amount))} ر.س` : `Refunded — ${money(Number(refund.refundAmount ?? refund.amount))} SAR`}
            </div>
            <div style={{ marginTop: 4, color: 'var(--text-secondary)' }}>
                {refund.creditNoteNo ? `${isRTL ? 'إشعار دائن' : 'Credit note'}: ${refund.creditNoteNo}` : ''}
                {refund.refundRef ? ` · ${isRTL ? 'المرجع' : 'Ref'}: ${refund.refundRef}` : ''}
            </div>
        </div>
    );
};

/**
 * v14.97 — نقطةُ التركيب الوحيدة للمسارين معاً.
 * ═══════════════════════════════════════════════════════════════════════════
 * `SellerDashboard.tsx` مُسقَّفٌ بعدد أسطره (ratchet) فلا يُضاف إليه سطر،
 * وهو ينادي `RefundPanel` وحدها — فتُركَّب بطاقةُ الردّ الفوريّ من هنا.
 *
 * 🪤 وهما بطاقتان لا واحدة، ولا يُدمجان: `RefundRequestPanel` **يُسجّل** ردّاً
 *    أجراه التاجر بيده خارج المنصّة، و`RefundButton` **يُجريه** عبر بوّابته.
 *    ولكلٍّ فروعُ عرضٍ مختلفة — أهمُّها أنّ الأولى تُخفي نفسها على طلبٍ مغلق
 *    بلا طلب استرداد، وهي بالضبط الحالةُ التي يجب أن يظهر فيها زرُّ الردّ.
 *    ولذلك تُصيَّران جنباً إلى جنب، وكلٌّ تحرس ظهورها بنفسها.
 */
export const RefundPanel: React.FC<RefundPanelProps> = (props) => (
    <>
        <RefundRequestPanel {...props} />
        <RefundButton {...props} />
    </>
);

export default RefundPanel;
