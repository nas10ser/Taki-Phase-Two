import { printOrderInvoice } from '../src/utils/printInvoice';
import { openPrintOverlay } from '../src/utils/printOverlay';
import { buildInvoiceHtml, invoiceDocument } from '../src/utils/invoice';

/**
 * 🔬 مسبارُ الطباعة **داخل التطبيق** (v17.41) — يحقنه سيرُ `app-print.yml` في نسخة المحاكي وحدها.
 * ══════════════════════════════════════════════════════════════════════════════
 * 🪤 لا يدخل الإنتاجَ ولا حزمةَ المتجر: لا يستورده شيءٌ في `src`، ولا يُبنى إلّا في السير.
 *
 * يفتح طبقةَ الفاتورة **بالكود المشحون نفسِه** (`printOrderInvoice`) — فالزرُّ الذي يضغطه
 * اختبارُ الواجهة (`ios/PrintUITests`) هو زرُّ «🖨 اطبع الآن» الحقيقيّ — ويكتب على الشاشة ما
 * جرى بين الصفحة والطابع الأصليّ: كلُّ نداءٍ وجوابُه ومدّتُه، وكلُّ تمريرةِ ترقيم (`beforeprint`).
 *
 * ومستندان لأن الورقةَ ورقتان (`PrintPaper`): إيصالُ الطلب عمودٌ في وسطها، وحين تُغلق طبقتُه تُفتح
 * فاتورةُ الاشتراك وتملؤها. وفي متصفّحٍ على الحاسوب يُختار المستندُ واللغةُ من العنوان: `?doc=page&lang=en`.
 */
type Bridge = { nativePromise?: (plugin: string, method: string, options?: unknown) => Promise<unknown> };

const t0 = Date.now();
const lines: string[] = [];
const box = document.createElement('pre');
box.id = 'taki-print-log';
box.dir = 'ltr';
box.style.cssText = 'position:fixed;left:0;right:0;bottom:0;margin:0;padding:6px 8px;z-index:2147483646;'
    + 'background:#000;color:#3f3;font:11px/1.35 Menlo,monospace;white-space:pre-wrap;word-break:break-all;'
    + 'text-align:left;pointer-events:none';

const say = (s: string): void => {
    lines.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);
    box.textContent = 'TAKI_PRINT | ' + lines.slice(-14).join(' | ');
    console.log('TAKI_PRINT ' + s);
};

const watchBridge = (): void => {
    const cap = (window as unknown as { Capacitor?: Bridge }).Capacitor;
    const real = cap?.nativePromise;
    if (!cap || !real) { say('لا جسرَ أصليّاً'); return; }
    let n = 0;
    cap.nativePromise = (plugin, method, options) => {
        const answer = real(plugin, method, options);
        if (!/print/i.test(plugin)) return answer;
        const id = ++n, at = Date.now();
        say(`#${id} ${plugin}.${method}`);
        answer.then(
            (r) => say(`#${id} resolved ${Date.now() - at}ms ${JSON.stringify(r ?? null)}`),
            (e) => say(`#${id} rejected ${Date.now() - at}ms ${String((e as Error)?.message ?? e)}`),
        );
        return answer;
    };
};

const ask = new URLSearchParams(window.location.search);
const isRTL = ask.get('lang') !== 'en';

/** الورقةُ الكاملة كما تفتحها صفحةُ الاشتراك (`Subscription.tsx`): الطبقةُ نفسُها والمستندُ نفسُه. */
const openSubscriptionInvoice = (): void => {
    const layer = openPrintOverlay({ rtl: isRTL, title: isRTL ? 'فاتورة الاشتراك' : 'Subscription invoice', jobName: 'TAKI-1', paper: 'page' });
    layer?.paint(invoiceDocument('فاتورة 1', buildInvoiceHtml(
        { id: 'p1', amount: 115, status: 'paid', paid_at: '2026-12-20T09:00:00Z', created_at: '2026-12-20T09:00:00Z', branches_count: 3, invoice_no: 1 },
        { entity_name: 'مؤسسة الاختبار', cr_number: '1010000000', vat_enabled: false }, 'محمصة الاختبار', false, {},
    )));
    say('المستندُ الثاني');
};

/** حين يضغط «عودة للتطبيق» — لا قبلها: الطبقةُ واحدةٌ في الوقت الواحد. */
const thenSecond = (): void => {
    const wait = window.setInterval(() => {
        if (document.getElementById('taki-print-root')) return;
        window.clearInterval(wait);
        openSubscriptionInvoice();
    }, 500);
};

const open = (): void => {
    document.body.appendChild(box);
    watchBridge();
    window.addEventListener('beforeprint', () => say('beforeprint'));
    window.addEventListener('afterprint', () => say('afterprint'));
    if (ask.get('doc') === 'page') { openSubscriptionInvoice(); return; }
    void printOrderInvoice({
        shopName: 'محمصة الاختبار', itemName: 'قهوة مختصة إثيوبية', barcode: '1234567890', backupCode: '4821',
        quantity: 2, unitPrice: 34.5, totalAmount: 69, buyerName: 'عميل الاختبار', branchName: 'فرع حي النرجس',
        fulfillment: 'pickup', isRTL, createdAt: 1798000000000, invoiceNo: 'TK-000001',
        items: [{ kind: 'main', label: 'قهوة مختصة إثيوبية', qty: 2, sku: '6281234567890' }],
        // المُمرَّرُ هنا يُغني عن نداء القاعدة: لا شبكةَ ولا بياناتِ أحدٍ في التجربة.
        vatAmount: 0, vatRate: 0, vatBase: 69, creditNoteNo: null, sellerVatNumber: null, zatcaTlv: null,
    });
    say('الطبقةُ مفتوحة');
    thenSecond();
};

// بعد أن يستقرّ التطبيقُ تحتها: الطبقةُ فوق صفحةٍ حقيقيّةٍ مركَّبة كما يراها المستخدم.
window.addEventListener('load', () => { window.setTimeout(open, 9000); });
