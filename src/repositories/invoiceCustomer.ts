import { supabase } from '../services/supabaseClient';
import type { InvoiceCustomer } from '../utils/invoice';

/**
 * بياناتُ العميل على فاتورة الاشتراك (اسمُه ورقمُه الضريبيُّ وسجلُّه وعنوانُه).
 * 🪤 `null` تعني «تعذّر الجلب» لا «بلا رقمٍ ضريبيّ»: الفاتورةُ تقول كلَّ واحدةٍ بجملتها (`buildInvoiceHtml`).
 */
export const fetchInvoiceCustomer = async (merchantId: string): Promise<InvoiceCustomer | null> => {
    try {
        const { data, error } = await supabase.rpc('invoice_customer_details', { p_merchant_id: merchantId });
        return error ? null : (data as InvoiceCustomer | null);
    } catch { return null; }
};
