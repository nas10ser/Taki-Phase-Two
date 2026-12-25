import { invoiceAmounts, type InvoicePayment, type InvoiceTaxSettings } from './invoice';

/**
 * مبيعاتُ اشتراك تاكي مجموعةً (v17.46): كلُّ دفعةٍ بأرقام فاتورتها هي — وبإعداد ضريبتها يومَ دُفعت — ثمّ تُجمع
 * بالهللة، فيطابق الإقرارُ ما على وجه الفواتير ولا يغيّره إعدادٌ تبدّل بعدها.
 */
export interface SalesTotal { count: number; gross: number; vat: number; net: number }

const halalas = (n: number): number => Math.round(n * 100);

export const salesTotal = (rows: InvoicePayment[], today: InvoiceTaxSettings): SalesTotal => {
    let gross = 0; let vat = 0; let net = 0;
    for (const p of rows) {
        const a = invoiceAmounts(p, today);
        gross += halalas(a.total); vat += halalas(a.vat); net += halalas(a.net);
    }
    return { count: rows.length, gross: gross / 100, vat: vat / 100, net: net / 100 };
};
