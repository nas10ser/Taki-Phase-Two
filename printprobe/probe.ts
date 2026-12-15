import { printOrderInvoice } from '../src/utils/printInvoice';

// 🔬 مسبارُ تجربةٍ يدويّة — يُشغّل الكودَ الحقيقيّ في متصفّحٍ حقيقيّ.
(window as any).__printCalls = [];
(window as any).openInvoice = () => {
    void printOrderInvoice({
        shopName: 'متجر تجريبي', itemName: 'قهوة مختصة', barcode: '1234567890',
        quantity: 2, unitPrice: 15, totalAmount: 30, isRTL: true,
        // vatAmount مُمرَّرٌ فيُتخطّى نداءُ القاعدة (لا شبكةَ في التجربة)
        vatAmount: 0, vatRate: 0, vatBase: 30, invoiceNo: 'TK-000001',
        createdAt: 1700000000000,
    } as any);
};

/**
 * 🔬 كيف يُشغَّل (أمرُ ناصر: «جرّب بنفسك ونقرت»):
 *   npx parcel build printprobe/index.html --dist-dir printprobe/dist --public-url ./
 *   ثمّ اخدم `printprobe/dist` واضغط «افتح الفاتورة» ثمّ «🖨 اطبع الآن».
 *   ويُرصد النداءُ باعتراض `window.print` و`iframe.contentWindow.print`.
 *
 * 🪤 **وأوّلُ قياسٍ لي هنا كان كاذباً**: لوحةُ المعاينة كانت ٠×٠ فظهر الإطارُ
 *    بعرضِ صفر، فظننتُ العطبَ فيه. القياسُ لا يصحّ قبل ضبط مقاسِ منفذ العرض.
 */
