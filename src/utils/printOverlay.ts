/**
 * printOverlay.ts — طبقةُ المستند داخل التطبيق: عرضٌ وطباعةٌ في كلّ غلاف (v17.31)
 * ═══════════════════════════════════════════════════════════════════════════
 * كانت فاتورةُ الطلب وحدها تُعرض في طبقةٍ داخل التطبيق (v13.08)، وأربعةُ مستنداتٍ
 * أخرى تُفتح في نافذةٍ جديدة بـ`window.open('')`: «🧾 فواتيري» عند التاجر، وفي
 * «الزكاة والضريبة» الفاتورةُ والطباعةُ الجماعيّةُ والإقرار، و«سند دفع PPL-…».
 * 🔴 وداخل تطبيق آيفون **لا نافذةَ أبداً**: `createWebViewWith` في
 *    `WebViewDelegationHandler.swift` (Capacitor) يُسلّم العنوانَ للنظام ويُعيد
 *    `nil`، فيعود `window.open` بـ`null` في كلّ نقرة — وكان يُقال للتاجر «السماح
 *    بالنوافذ المنبثقة مطلوب» عن إعدادٍ لا وجود له في التطبيق.
 * ⇒ طبقةٌ واحدةٌ لكلّ المستندات، والطباعةُ عبر `createPrintSheet` (`printSheet.ts`)
 *    من المستند الرئيسيّ — الطريقُ الذي يعمل في كلّ غلاف. والإطارُ للعرض وحده:
 *    WKWebView لا يفتح ورقةَ الطباعة لإطارٍ داخليّ (v17.14).
 *
 * v13.08 — بلاغُ ناصر: التبويبُ الجديد على آيفون جعل «اطبع الآن» و«عودة للتطبيق»
 * لا يعملان. فالمستندُ فوق التطبيق، وأزرارُه يملكها التطبيق، و«عودة» تُزيل الطبقة.
 * v13.57 — «إن ضغطت مرّات دخلت الفاتورة واحتجت عودة ٣ مرّات»: كلُّ نقرةٍ كانت تبني
 * طبقةً فوق سابقتها. فطبقةٌ واحدةٌ في كلّ وقت، لأيّ مستند (`overlayOpen`).
 */

import { createPrintSheet, type PrintHint, type PrintPaper } from './printSheet';
import { claimBand } from './statusBand';
import { isTelegramMiniApp } from '../services/telegramMiniApp';

export interface PrintOverlayOptions {
    /** لغةُ الشريط والسطر الأحمر. واتّجاهُ المستند في `<html dir>` منه. */
    rtl: boolean;
    /** اسمُ الإطار لقارئ الشاشة. */
    title: string;
    /** اسمُ مهمّة الطباعة في الطابع الأصليّ. */
    jobName: string;
    paper: PrintPaper;
    /** البوتان يُرسلان هذا المستندَ نفسَه PDF — فاتورةُ الطلب وحدها. */
    botCopy?: boolean;
}

export interface PrintOverlay {
    /**
     * يرسم المستندَ في الإطار ويُزامن جذرَ الطباعة — ما يُطبع هو ما يُرى.
     * 🪤 وبعد الإغلاق لا يفعل شيئاً بلا حارسٍ هنا: الورقةُ المُغلقةُ ترفض التحديث
     *    (`update` بعد `destroy`)، والإطارُ المُزال بلا `contentWindow` — فجوابُ
     *    تجهيزٍ يصل بعد «عودة» لا يُحيي شيئاً (يقيسه `test-print-overlay.js` Ⓓ٥).
     */
    paint: (html: string) => void;
    close: () => void;
}

/**
 * سقفُ تجهيز المستند (بياناتُ العميل من القاعدة · رمزُ QR): بعده يُرسم بما وصل.
 * 🪤 فنداءٌ لا يعود على شبكةٍ ضعيفة كان سيترك الطبقةَ «قيد التجهيز» إلى الأبد —
 *    وهو صنفُ عطب v17.08 نفسُه (انتظارٌ بلا سقفٍ أمام زرّ الطباعة).
 */
export const PREPARE_CAP_MS = 10_000;

/** وعدٌ بسقف: الرفضُ والتعلّقُ كلاهما يُعيد البديل — فلا تجهيزَ أبديّ ولا استثناءٌ يُسقط الطبقة. */
export const prepared = <T>(p: Promise<T>, fallback: T): Promise<T> =>
    new Promise<T>((resolve) => {
        const t = setTimeout(() => resolve(fallback), PREPARE_CAP_MS);
        p.then(
            (v) => { clearTimeout(t); resolve(v); },
            () => { clearTimeout(t); resolve(fallback); },
        );
    });

const preparingHtml = (rtl: boolean, text: string): string =>
    `<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><style>`
    + "body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:-apple-system,'Segoe UI',Tahoma,Arial,sans-serif;"
    + 'color:#475569;font-size:15px;font-weight:700;background:#fff}'
    + `</style></head><body>⏳ ${text}</body></html>`;

let overlayOpen = false;

/** يفتح الطبقة — أو `null` إن كانت مفتوحةً (نقرةٌ ثانية لا تبني طبقةً ثانية). */
export const openPrintOverlay = (o: PrintOverlayOptions): PrintOverlay | null => {
    if (overlayOpen) return null;
    overlayOpen = true;

    const L = (ar: string, en: string) => (o.rtl ? ar : en);

    const overlay = document.createElement('div');
    overlay.dir = o.rtl ? 'rtl' : 'ltr';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#f8fafc;display:flex;flex-direction:column;';

    const bar = document.createElement('div');
    // v17.30 — تدرّجُ الرأس لا `#0f172a`: شريطٌ بلون الرأس يقرأ كالرأس، ولوحُ
    // شريط الحالة يرسم طلاءَه بموضعه (المطالبةُ بعد التركيب أدناه).
    bar.style.cssText = 'display:flex;gap:10px;justify-content:center;padding:calc(var(--taki-safe-top) + 12px) 12px 12px;background:var(--header-gradient, #1e293b);flex-shrink:0;';
    /**
     * 🔴 **v17.08 — زرٌّ واحدٌ، مُفعَّلٌ من اللحظة الأولى.** بلاغُ ناصر:
     *    «لماذا أضفتَ سطر «افتح للطباعة»؟ أوّلاً كان مكتوباً «طباعة» ويطبع،
     *     الآن الزرُّ لا يعمل».
     *    ① الزرُّ المعطّلُ والكتابةُ بعد الانتظار قديمان منذ v13.57 (قِيس بـ`git show`:
     *       `printBtn.disabled = true` في v13.57 وv17.04 وv17.05)، و`try/catch`
     *       يمسك **الخطأ** لا **التعلّق** — فنداءٌ لا يعود يترك الزرَّ معطّلاً
     *       والإطارَ فارغاً إلى الأبد.
     *    ② والمُضافُ في v17.05 زرٌّ ثانٍ («📤 فتح للطباعة») و`execCommand('print')`
     *       قبل `print()` — وهي تعود `true` في WKWebView بلا أن تطبع.
     * 🪤 والدرس: «أنا من كسره» ليست اعترافاً أدقَّ من «لم أكسره» — كلاهما ادّعاءٌ
     *    تاريخيّ يُقاس بـ`git` أو لا يُقال.
     * ⇒ زرّان لا ثلاثة، ولا يُنشأ الزرُّ معطّلاً، ومعالجُه يُسنَد قبل أيّ انتظار.
     */
    /**
     * رسالةُ فشلٍ **عند الفشل وحده** — لا سطرَ دائمٌ في الشريط. والصمتُ هو ما جعل
     * بلاغَ الطباعة يتكرّر أربعَ مرّات، فلا يُترك الفشلُ بلا كلمة.
     * v17.29 — ومعه **بديلٌ يعمل في هذا الغلاف** ورمزُ تشخيصٍ (`printSheet.ts`)،
     * ويُمحى السطرُ إن فُتحت النافذةُ بعده.
     */
    let hintEl: HTMLDivElement | null = null;
    const showHint = (hint: PrintHint | null) => {
        if (!hint) { hintEl?.remove(); hintEl = null; return; }
        if (!hintEl) {
            hintEl = document.createElement('div');
            hintEl.setAttribute('role', 'alert');
            hintEl.style.cssText = 'padding:10px 14px;background:#7f1d1d;color:#fff;font-size:13px;font-weight:800;text-align:center;line-height:1.6;';
            bar.insertAdjacentElement('afterend', hintEl);
        }
        const msg = document.createElement('div');
        msg.textContent = hint.message;
        if (!hint.code) { hintEl.replaceChildren(msg); return; }
        // الرمزُ لاتينيٌّ دائماً، فيُكتب من اليسار ولو كانت الطبقةُ عربيّة.
        const code = document.createElement('div');
        code.dir = 'ltr';
        code.textContent = hint.code;
        code.style.cssText = 'margin-top:4px;font-size:11px;font-weight:600;opacity:.85;font-family:ui-monospace,Menlo,Consolas,monospace;';
        hintEl.replaceChildren(msg, code);
    };

    const printBtn = document.createElement('button');
    printBtn.type = 'button';
    printBtn.textContent = L('🖨 اطبع الآن', '🖨 Print now');
    printBtn.style.cssText = 'font-size:15px;font-weight:800;padding:12px 22px;border-radius:12px;border:none;background:#10b981;color:#fff;cursor:pointer;';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.textContent = L('← عودة للتطبيق', '← Back to app');
    backBtn.style.cssText = 'font-size:15px;font-weight:800;padding:12px 22px;border-radius:12px;border:1px solid #cbd5e1;background:#f1f5f9;color:#0f172a;cursor:pointer;';
    bar.appendChild(printBtn);
    bar.appendChild(backBtn);

    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'flex:1;width:100%;border:0;background:#fff;';
    iframe.setAttribute('title', o.title);

    overlay.appendChild(bar);
    overlay.appendChild(iframe);
    document.body.appendChild(overlay);
    // v17.30 — لوحُ شريط الحالة (`#taki-band`، `statusBand.ts`) يرسم طلاءَ هذا
    // الشريط ما دامت الطبقةُ مفتوحة: طبقةٌ تعلو مطالبةَ الصفحة تحتها، ويُحرَّر عند الإغلاق.
    const releaseBand = claimBand('surface', bar, 'overlay');
    // امنع تمرير التطبيق خلف الطبقة
    const prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    /**
     * 🔴 **v17.29 — جذرُ الطباعة يعيش بعمر الطبقة** (`printSheet.ts`، والسببُ في
     *    ترويسته): يُحقن الآن ويُزال عند الإغلاق وحده، والإخفاءُ كلُّه داخل
     *    `@media print`. فلا شيءَ يتغيّر على الشاشة عند النقر، ولا تنظيفَ على
     *    `afterprint` ولا على وعد الملحق ولا بمؤقّت — كلٌّ منها عطبٌ مقيس.
     */
    const sheet = createPrintSheet({
        rtl: o.rtl,
        jobName: o.jobName,
        paper: o.paper,
        botCopy: o.botCopy,
        onHint: showHint,
        isTelegram: isTelegramMiniApp,
    });

    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        overlayOpen = false;
        sheet.destroy();
        releaseBand();
        document.removeEventListener('keydown', onKey);
        document.body.style.overflow = prevBodyOverflow;
        try { document.body.removeChild(overlay); } catch { /* ignore */ }
    };
    // Esc يُغلق أيضاً (ديسكتوب). لا نلمس سجل المتصفح حتى لا نتضارب مع الراوتر.
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    backBtn.onclick = close;

    const write = (html: string) => {
        const doc = iframe.contentWindow?.document;
        if (!doc) return;
        try { doc.open(); doc.write(html); doc.close(); } catch { /* الإطارُ أُزيل */ }
    };

    /**
     * 🔴 **الورقةُ تُرسم حين تجهز، والرسمةُ تُزامن الجذرَ قبل الإطار** (v17.08 · v17.29).
     * 🪤 و`doc.write` الثانية تستبدل المستند كاملاً — وهو المقصود عند الإثراء.
     */
    let painted = false;
    let waitHint = false;
    const paint = (html: string) => {
        sheet.update(html);
        painted = true;
        if (waitHint) { waitHint = false; showHint(null); }
        write(html);
    };
    write(preparingHtml(o.rtl, L('جارٍ تجهيز المستند…', 'Preparing the document…')));

    /**
     * والزرُّ يعمل من اللحظة الأولى، ولا شيءَ يسبقه ولا يشترطه.
     * 🪤 لا `execCommand('print')` ولا نداءَ طباعةٍ ثانٍ في نفس الإيماءة: قد يُلغي
     *    ورقةَ النظام على iOS. والمحاولةُ الثانيةُ الوحيدة في `printSheet.ts`.
     *    والقاعدةُ المدفوعُ ثمنُها مرّتين: **لا يُحاط مسارٌ يعمل بمسارٍ مظنون.**
     * 🪤 وقبل أن يجهز المستند: سطرٌ يقول ذلك — لا طباعةَ لورقة «جارٍ التجهيز»
     *    (الإطارُ يحملها وقتَها)، ولا صمت.
     */
    printBtn.onclick = () => {
        // المسارُ الأوّل يعمل في كلّ مكان؛ والإطارُ ارتدادٌ لا أكثر.
        if (sheet.print()) return;
        if (!painted) {
            waitHint = true;
            showHint({
                message: L('لحظة — المستندُ قيد التجهيز، ثمّ اضغط «اطبع الآن».',
                           'One moment — the document is being prepared; then tap “Print now”.'),
                code: '',
            });
            return;
        }
        try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
        } catch { /* لا تُعطَّل الطبقة بفشل طباعة */ }
    };

    return { paint, close };
};
