import React, { useEffect, useState } from 'react';
import { fetchPlatformSetting } from '../context/platformSettings';
import useListSearch from '../hooks/useListSearch';
import { supabase } from '../services/supabaseClient';
import { arCount, LOCATIONS } from '../utils/arPlural';
import { createT } from '../utils/helpers';
import { buildInvoiceHtml, invoiceDocument, invoiceDisplayNo, invoiceIsPaid, invoiceAmounts, InvoicePayment, InvoiceTaxSettings, InvoiceCustomer } from '../utils/invoice';
import { openPrintOverlay, prepared } from '../utils/printOverlay';
import { subDay } from '../utils/subscription';
import { invoiceQrForPayment } from '../utils/zatcaQr';
import { fmtSAR } from '../utils/vat';
import ListSearchRow from './ListSearchRow';

/**
 * v13.37 — بيانات العميل الضريبية للفاتورة القياسية. Supabase builder كائن
 * thenable لا Promise حقيقي، فلا يملك .catch — نلفّه بـPromise.resolve.
 */
const fetchInvoiceCustomer = async (merchantId: string): Promise<InvoiceCustomer | null> => {
    try {
        const { data } = await supabase.rpc('invoice_customer_details', { p_merchant_id: merchantId });
        return (data as InvoiceCustomer) || null;
    } catch { return null; }
};

/** حالةُ الدفعة كما تُقال لصاحبها — لا كلمةُ القاعدة (`gifted` · `refunded`). */
export const paymentLabel = (p: InvoicePayment, isRTL: boolean): { text: string; done: boolean } => {
    const L = (ar: string, en: string) => (isRTL ? ar : en);
    switch (String(p.status || '').toLowerCase()) {
        case 'gifted':   return { text: L('🎁 بلا مقابل', '🎁 Free of charge'), done: true };
        case 'refunded': return { text: L('↩️ أُعيد مبلغها', '↩️ Refunded'), done: false };
        case 'failed':   return { text: L('✕ لم تتم', '✕ Not completed'), done: false };
        default:         return invoiceIsPaid(p) ? { text: L('✅ مدفوعة', '✅ Paid'), done: true } : { text: L('⏳ معلّقة', '⏳ Pending'), done: false };
    }
};

/**
 * «🧾 فواتيري» (v12.17): فواتير اشتراكات التاجر نفسه — تُنشأ تلقائياً بعد كل
 * دفعة (تريغر يرسل إشعاراً أيضاً)، وتُطبع/تُحفظ PDF بنفس مولّد فواتير الأدمن.
 */
const MySubscriptionInvoices: React.FC<{ userId: string; merchantName: string; isRTL: boolean }> = ({ userId, merchantName, isRTL }) => {
    const t = createT(isRTL);
    const [rows, setRows] = useState<InvoicePayment[]>([]);
    const [taxSettings, setTaxSettings] = useState<InvoiceTaxSettings>({ entity_name: 'TAKI — تاكي' });

    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let alive = true;
        setRows([]);
        setFailed(false);
        void supabase.from('subscription_payments').select('*')
            .eq('merchant_id', userId).order('created_at', { ascending: false }).limit(24)
            .then(({ data, error }) => {
                if (!alive) return;
                setFailed(!!error);
                if (data) setRows(data as unknown as InvoicePayment[]);
            });
        fetchPlatformSetting('tax_settings')
            .then((value) => { if (alive && value?.entity_name) setTaxSettings(value as InvoiceTaxSettings); })
            .catch(() => undefined);   // اسمُ البائع الافتراضيُّ يكفي للعرض
        return () => { alive = false; };
    }, [userId, attempt]);

    /**
     * 🔴 v17.31 — الفاتورةُ تُعرض وتُطبع **داخل التطبيق** (`printOverlay.ts`). كانت
     *    نافذةً جديدة (`window.open('')`)، وفي تطبيق آيفون لا تُفتح نافذةٌ أبداً،
     *    فكان يُقال للتاجر «اسمح بالنوافذ المنبثقة» عن إعدادٍ لا وجود له.
     *    والطبقةُ تُفتح قبل أيّ انتظار، والتجهيزُ مسقوف (`prepared`).
     * v13.37 — فاتورة قياسية (B2B): تُجلب بيانات العميل الضريبية كاملة، وبدونها
     * لا يخصم ضريبة مدخلاته.
     */
    const openInvoice = async (p: InvoicePayment) => {
        const ov = openPrintOverlay({
            rtl: isRTL,
            title: t('فاتورة الاشتراك', 'Subscription invoice'),
            jobName: `TAKI-${invoiceDisplayNo(p)}`,
            paper: 'page',
        });
        if (!ov) return;
        const [qr, cust] = await prepared(
            Promise.all([invoiceQrForPayment(p, taxSettings), fetchInvoiceCustomer(userId)]),
            ['', null],
        );
        ov.paint(invoiceDocument(t(`فاتورة ${p.id}`, `Invoice ${p.id}`),
            buildInvoiceHtml(p, taxSettings, merchantName, false, { qrDataUrl: qr, customer: cust })));
    };

    // v16.30 — بحثٌ في «فواتيري»: القائمةُ ٢٤ صفّاً تصل دفعةً واحدة.
    const search = useListSearch(rows, (p2: InvoicePayment) => [invoiceDisplayNo(p2), p2.invoice_no, paymentLabel(p2, isRTL).text, p2.amount,
        subDay(p2.paid_at || p2.created_at, isRTL), new Date(p2.paid_at || p2.created_at).toLocaleDateString('en-GB')]);

    if (failed) {
        return (
            <div className="mt-8 bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--border-color)] flex items-center gap-3 flex-wrap">
                <span className="flex-1 text-sm font-bold text-[var(--text-secondary)]">{t('تعذّر تحميل فواتيرك.', 'Your invoices could not be loaded.')}</span>
                <button type="button" onClick={() => setAttempt((n) => n + 1)}
                    className="px-4 py-2 rounded-xl text-sm font-extrabold border border-[var(--border-color)] text-[var(--text-primary)] active:scale-95">
                    {t('إعادة المحاولة', 'Try again')}
                </button>
            </div>
        );
    }
    if (rows.length === 0) return null;
    return (
        <div className="mt-8 bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--border-color)] shadow-sm">
            <h2 className="text-lg font-extrabold text-[var(--text-primary)] mb-1">🧾 {t('فواتيري', 'My invoices')}</h2>
            <p className="text-xs text-[var(--text-secondary)] font-bold mb-3">
                {t('كل اشتراك تدفعه تصدر فاتورته تلقائياً هنا — اطبعها أو احفظها PDF.',
                   'Every subscription you pay for is invoiced automatically here — print it or save it as a PDF.')}
            </p>
            <div className="space-y-2">
                <ListSearchRow search={search} isRTL={isRTL}
                    placeholder={t('ابحث برقم الفاتورة أو التاريخ أو الحالة…', 'Search by invoice no., date or status…')}
                    noMatch={t('لا فاتورة تطابق بحثك', 'No invoice matches your search')} />
                {search.rows.map(p => (
                    <div key={p.id} className="flex items-center gap-2 border border-[var(--border-color)] rounded-xl px-3 py-2">
                        <div className="flex-1 min-w-0">
                            <div className="text-xs font-extrabold text-[var(--text-primary)]">
                                {subDay(p.paid_at || p.created_at, isRTL)} — {fmtSAR(invoiceAmounts(p, taxSettings).total)} {t('ر.س', 'SAR')}
                            </div>
                            <div className="text-xs font-bold" style={{ color: paymentLabel(p, isRTL).done ? '#059669' : '#b45309' }}>
                                {paymentLabel(p, isRTL).text}
                                {p.branches_count ? ` • ${isRTL ? arCount(p.branches_count, LOCATIONS) : `${p.branches_count} ${p.branches_count === 1 ? 'location' : 'locations'}`}` : ''}
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => { void openInvoice(p); }}
                            className="px-3 py-1.5 rounded-lg text-xs font-extrabold bg-teal-50 text-teal-700 border border-teal-200 active:scale-95">
                            🖨 {t('فاتورة', 'Invoice')}
                        </button>
                    </div>
                ))}
            </div>
        </div>
    );
};

export default MySubscriptionInvoices;
