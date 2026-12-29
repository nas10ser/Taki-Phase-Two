/**
 * orderTax.js — ما تقوله ورقةُ الطلب عن الضريبة: نسخةٌ واحدةٌ للموقع والبوتين (v17.53).
 *
 * 🔴 كانت كلُّ ورقةٍ بلا رقم فاتورةٍ تقول «المتجر غير مسجّل في ضريبة القيمة المضافة». والرقمُ لا يصدر إلّا بدفع الطلب
 *    أو اكتماله، فمتجرٌ مسجَّلٌ يطبع طلباً قائماً تخرج ورقتُه بذلك وهو غيرُ صحيح. ومثلُها ورقةٌ لم يصل جوابُ الخادم عنها.
 *    ⇒ «غير مسجّل» تُقال حين تقولها لقطةُ الطلب وحدها.
 */

/**
 * @param {{ known?: boolean, failed?: boolean, registered?: boolean, invoiceNo?: string | null,
 *           vatBase?: number | null, vatAmount?: number | null, status?: string | null }} f
 *   `known` وصلت لقطةُ الطلب · `failed` تعذّر جلبُها · `registered` رقمٌ ضريبيٌّ صحيحٌ في اللقطة.
 * @returns {'invoice' | 'pending' | 'void' | 'none' | 'failed' | 'unknown'}
 *   invoice صدر رقمُها · pending تصدر بعد الدفع أو الاكتمال · void طلبٌ ملغي فلا تصدر · none المتجرُ غيرُ مسجَّل.
 */
function orderTaxState(f) {
    if (f.failed) return 'failed';
    if (!f.known) return 'unknown';
    if (!f.registered) return 'none';
    if (f.vatBase == null || f.vatAmount == null) return 'unknown';
    if (f.invoiceNo) return 'invoice';
    return f.status === 'cancelled' ? 'void' : 'pending';
}

const NOTE = {
    pending: ['الإجمالي شامل ضريبة القيمة المضافة.', 'The total includes VAT.'],
    none: ['المتجر غير مسجّل في ضريبة القيمة المضافة — لم تُحصَّل ضريبة على هذا الطلب.', 'Store not VAT-registered — no VAT was charged.'],
    failed: ['تعذّر جلب بيانات الضريبة لهذا الطلب. أغلق الورقة وافتحها من جديد قبل طباعتها.', 'The tax details of this order could not be loaded. Close this paper and open it again before printing.'],
};
const FOOT = {
    invoice: ['فاتورة ضريبية مبسطة صادرة إلكترونياً عبر منصة تاكي نيابةً عن المتجر (المرحلة الأولى من الفوترة الإلكترونية).', 'Simplified tax invoice issued electronically via TAKI on behalf of the store.'],
    pending: ['سند طلب صادر عبر منصة تاكي. الفاتورة الضريبية تصدر برقمها بعد دفع الطلب أو اكتماله.', 'Order receipt issued via TAKI. The numbered tax invoice is issued once the order is paid or completed.'],
};
const RECEIPT = ['سند طلب صادر عبر منصة تاكي، وليس فاتورة ضريبية.', 'Order receipt issued via TAKI — not a tax invoice.'];

/**
 * @param {string} state ما أعادته `orderTaxState`
 * @param {boolean} rtl
 * @returns {{ note: string, foot: string }} سطرٌ تحت الإجمالي (وقد يكون فارغاً)، وتذييلُ الورقة.
 */
function orderTaxText(state, rtl) {
    const pick = (pair) => (pair ? pair[rtl ? 0 : 1] : '');
    return { note: pick(NOTE[state]), foot: pick(FOOT[state] || RECEIPT) };
}

module.exports = { orderTaxState, orderTaxText };
