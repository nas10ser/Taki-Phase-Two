/**
 * openPayment.ts — **صفحةُ الدفع تُفتح حيث يعمل آبل باي** (v17.21)
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر (١٧ ديسمبر): «أريد إضافة آبل وسامسونج باي في حال إضافة أكواد
 * ميسر، وليس البطاقات فقط — لأن الآن جميع الناس يدفعون آبل وسامسونج باي».
 *
 * 🔴 **وما كان يمنعها ليس كوداً ناقصاً عندنا بل مكانَ الفتح.** صفحةُ ميسر
 *    المستضافة تدعم `creditcard · applepay · samsungpay · stcpay · sadadbill`
 *    (قيمُ `source` في وثيقة ميسر نفسِها)، **ولا معاملَ في واجهتهم يختار
 *    الطرقَ** — تُفعَّل من لوحة التاجر عند ميسر. فلا شيءَ نُرسله ليُظهرها.
 *    لكنّنا كنّا نفتحها بـ`window.location.href` أي **داخل WKWebView
 *    التطبيقِ نفسِه**، و«آبل باي على الويب» موثَّقٌ عند أبل في **Safari
 *    وSFSafariViewController** — لا في عارضِ تطبيقٍ ثالث. فالزرُّ لا يظهر.
 * ⇒ على الأجهزة نفتحها في متصفّح النظام (`@capacitor/browser` ⇐
 *   SFSafariViewController على آيفون و Custom Tabs على أندرويد، وهو ما
 *   يُفيد سامسونج/قوقل باي كذلك).
 *
 * 🪤 **والعودةُ لا تُترك للرابط**: صفحةُ النجاح تُعيد إلى موقعنا، فتبقى داخل
 *    الورقة لا في التطبيق. فنقيس الحقيقةَ من القاعدة — `paid_at` على الحجز —
 *    ونغلق الورقةَ بأنفسنا. (وهذا أصدقُ أيضاً: الدفعُ يُثبته الخادمُ لا رابطُ عودة.)
 * 🪤 ويُستمع لإغلاق المستخدم الورقةَ بنفسه فيتوقّف الاستطلاع فوراً.
 * 🪤 وعلى الويب لا يتغيّر شيء: انتقالٌ عاديّ كما كان.
 */
import { bookingRepository } from '../repositories/bookingRepository';

const POLL_MS = 2500;
/** سقفُ المتابعة — بعده نكتفي ولا نستهلك بطاريةً ولا شبكةً بلا نهاية. */
const MAX_MS = 10 * 60 * 1000;

const isNative = (): boolean => {
    try {
        return !!(globalThis as { Capacitor?: { isNativePlatform?: () => boolean } })
            .Capacitor?.isNativePlatform?.();
    } catch { return false; }
};

/** هل خُتم الحجزُ مدفوعاً؟ أيُّ عطلٍ يُقرأ «لا نعرف بعد» لا «لم يُدفع». */
const isPaid = async (barcode: string): Promise<boolean> => {
    try { return !!(await bookingRepository.getByBarcode(barcode))?.paidAt; }
    catch { return false; }
};

/**
 * يفتح صفحةَ الدفع ويتابع نتيجتَها.
 * @returns `true` إن ثبت الدفعُ قبل الإغلاق — و`false` فيما عدا ذلك.
 */
export async function openPaymentUrl(url: string, barcode: string): Promise<boolean> {
    if (!isNative()) { window.location.href = url; return false; }

    const { openExternal, closeExternal, onExternalClosed } = await import('../native/capacitor');
    if (!(await openExternal(url))) { window.location.href = url; return false; }

    let closed = false;
    const stop = await onExternalClosed(() => { closed = true; });
    try {
        const until = Date.now() + MAX_MS;
        while (!closed && Date.now() < until) {
            await new Promise((r) => setTimeout(r, POLL_MS));
            if (closed) break;
            if (await isPaid(barcode)) { await closeExternal(); return true; }
        }
        // أغلقها بنفسه: قد يكون دفع ثمّ أغلق قبل أن نقرأ — نسأل مرّةً أخيرة.
        return closed ? await isPaid(barcode) : false;
    } finally { stop(); }
}
