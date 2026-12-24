/**
 * printSheet.ts — طباعةُ مستندٍ معزولٍ من النافذة نفسِها، في كلّ غلاف (v17.29)
 * ═══════════════════════════════════════════════════════════════════════════
 * بلاغُ ناصر السادس (١٨ ديسمبر ٢٠٢٦): «عند النقر طباعه الان لا يعمل مرة اخرى».
 *
 * ① **الجذرُ يعيش بعمر الطبقة، والإخفاءُ كلُّه داخل `@media print`.**
 *    كان جذرُ الطباعة يُحقن عند النقر ويُزال عند `afterprint` أو عند استقرار وعد
 *    الملحق أو بمؤقّت، وكانت أشقّاؤه تُخفى **على الشاشة** بنمطٍ مضمَّن. وكلُّ
 *    واحدةٍ من هذه عطبٌ مقيس:
 *      · WebKit يُطلق `afterprint` بعد **كلّ** تمريرة ترقيم (`WebPage::endPrinting`)
 *        — فالتنظيفُ عنده هو ما طبع الموقعَ كلَّه بعد تبديل الاتّجاه (v17.16–v17.19).
 *      · وعدٌ لا يستقرّ (iOS يقبل الطلب ولا يُجيب) كان يترك الشاشةَ بيضاءَ بلا زرّ.
 *      · أندرويد يُجيب **قبل** أن يرسم (`PrinterPlugin.java` يحلّ الوعد بعد
 *        `PrintManager.print` مباشرةً)، فيُطبع التطبيقُ لا الإيصال.
 *      · وكروم ١٥٠ فما دون يُطلق `afterprint` قبل الرسم أيضاً.
 *    والإخفاءُ بوسيط الطباعة يكفي في الطابع الأصليّ كذلك: كلُّ تمريرةٍ تمرّ
 *    بـ`PrintContext::begin` ⇐ `LocalFrame::setPrinting(true)` ⇐
 *    `adjustMediaTypeForPrinting` — قُرئ في مصدر WebKit لا افتُرض. فلا شيءَ
 *    يتغيّر على الشاشة، ولا شيءَ يحتاج تنظيفاً إلّا عند إغلاق الطبقة.
 *
 * ② **لا فشلَ صامت.** كلُّ ما ينتهي بلا نافذة طباعة يُقال في سطرٍ أحمر، ومعه
 *    بديلٌ يعمل في **هذا** الغلاف، ورمزُ تشخيصٍ يُقرأ في البلاغ التالي:
 *      · الطابعُ الأصليّ يُرجع «Print cancelled» حين يُغلق المستخدمُ الورقة
 *        **وحين لا تظهر أصلاً** (`completed=false` بلا خطأ — `PrinterPlugin.swift`
 *        لا يقرأ ما تُرجعه `present()`). والفارقُ `beforeprint`: لا تمريرةَ ترقيم
 *        بلا ورقةٍ تطلب معاينة. فإغلاقٌ بلا تمريرةٍ وفي أقلّ من `FAST_DECLINE_MS`
 *        ليس يداً بشريّة ⇒ محاولةٌ ثانيةٌ واحدة (وثيقةُ أبل لـ`present`: إن نودي
 *        والورقةُ تُعدّ ظاهرة **أخفاها**، «You must call the method again»)،
 *        ثمّ السطرُ الأحمر.
 *      · ونداءٌ لا يُجيب ولا تبدأ له تمريرةٌ حتى `NO_SHEET_MS` ⇒ السطرُ ويُفكّ
 *        القفل (عطلُ iOS 27 المبلَّغ: المتحكّمُ المشترك يقبل المهمّة ولا يُجيب).
 *      · و`window.print()` في غلافٍ يتجاهله (أيقونةُ الشاشة الرئيسيّة في آيفون ·
 *        تيليجرام · WebView أندرويد) لا يُطلق `beforeprint` ⇒ السطرُ نفسُه.
 *    و`beforeprint` المتأخّر يمحو السطر: النافذةُ فُتحت بعد كلّ شيء.
 *
 * ③ **`@page` بلا `size`.** «80mm auto» غيرُ صالحةٍ في نحو المواصفة فتُسقطها
 *    المحرّكات (قِيس في كروميوم: تخرج ورقة Letter)، و«80mm» وحدها مربّعٌ ٨٠×٨٠.
 *    فالورقةُ ورقةُ الطابعة، والإيصالُ عمودٌ بعرض ٨٠ملم في وسطها — وعلى طابعة
 *    إيصالات يملأ البَكَرة.
 *
 * 🪤 وما لا يُدّعى: سببُ رفض iOS على جهاز ناصر غيرُ مقيسٍ هنا (لا آيفون في
 *    الجلسة). فالرمزُ في السطر الأحمر هو أداةُ القياس التالية.
 *
 * ④ **v17.31 — مستندُ صفحةٍ كاملة، لا الإيصالُ وحده** (`paper: 'page'`). فواتيرُ
 *    الاشتراك وإقرارُ الضريبة وسندُ الدفع كانت تُفتح بـ`window.open('')` — وفي
 *    تطبيق آيفون لا نافذةَ أبداً (`createWebViewWith` يُعيد `nil` في
 *    `WebViewDelegationHandler.swift`). فصارت تمرّ من هنا بثلاثة فروق:
 *      · لا سقفَ ٨٠ملم ولا `@page` منّا: هوامشُ الصفحة هوامشُ النظام، كما كانت
 *        في النافذة.
 *      · كتلةُ `@media print` في المستند **تُفكّ** لا تسقط (`scopeCss`): هي ما
 *        يريده المستندُ على الورق (`.inv{border:none}`)، والورقةُ كلُّها داخل
 *        `@media print` أصلاً. وكلُّ كتلة `@` أخرى تسقط كما كانت.
 *      · واتّجاهُ الجذر من `<html dir>` في المستند لا من لغة الواجهة: الفاتورةُ
 *        الضريبيّةُ عربيّةٌ دائماً، وتاجرٌ بواجهةٍ إنجليزيّة كان سيطبعها من اليسار.
 *    و`botCopy` يُقرّر بديلَ تيليجرام: زرُّ «🧾 الفاتورة» في البوت يُرسل فاتورةَ
 *    **الطلب** وحدها — وقولُه لمستندٍ آخر يُرسل المستخدمَ إلى زرٍّ لا يُرسله.
 */

export type PrintShell = 'ios-app' | 'android-app' | 'telegram' | 'ios-home' | 'android-webview' | 'browser';
/** `receipt` عمودٌ بعرض ٨٠ملم (فاتورةُ الطلب) · `page` ورقةٌ كاملة بهوامش النظام. */
export type PrintPaper = 'receipt' | 'page';
export type PrintFailure = 'declined' | 'stuck' | 'error' | 'no-dialog';

export const PRINT_ROOT_ID = 'taki-print-root';
const STYLE_ID = PRINT_ROOT_ID + '-css';

/** إغلاقٌ قبل هذا — ولم تبدأ تمريرةُ طباعة — ليس يداً بشريّة: الورقةُ لم تظهر. */
export const FAST_DECLINE_MS = 1500;
/** بلا جوابٍ ولا تمريرةِ طباعةٍ حتى هذا: النافذةُ لم تظهر. */
export const NO_SHEET_MS = 4000;
/** مهلةُ إخفاء الورقة في UIKit قبل النداء الثاني (حركةُ الإغلاق القياسيّة). */
export const RETRY_PAUSE_MS = 350;

export interface PrintHint { message: string; code: string }

export interface PrintSheetOptions {
    rtl: boolean;
    jobName: string;
    /** يُعرض السطرُ أو يُمحى (`null`). */
    onHint: (hint: PrintHint | null) => void;
    /** داخل تيليجرام؟ يُمرَّر من خارج الوحدة فلا تستورد خدماتِ التطبيق. */
    isTelegram?: () => boolean;
    /** الافتراضُ `receipt` — نفسُ ما كانت تُخرجه فاتورةُ الطلب قبل الخيار. */
    paper?: PrintPaper;
    /** البوتان يُرسلان هذا المستندَ نفسَه PDF (فاتورةُ الطلب وحدها) — فيُقال ذلك في تيليجرام. */
    botCopy?: boolean;
}

export interface PrintSheet {
    readonly shell: PrintShell;
    /** يُزامن جذرَ الطباعة مع آخر نسخةٍ من المستند. */
    update: (html: string) => boolean;
    /** نداءُ الزرّ. `false` = لا شيءَ يُطبع من هنا (فيرتدّ المنادي). */
    print: () => boolean;
    /** يُزيل الجذرَ والأنماطَ والمستمعَ والمؤقّتات — عند إغلاق الطبقة وحده. */
    destroy: () => void;
}

type CapLike = { isNativePlatform?: () => boolean; getPlatform?: () => string };

export const detectPrintShell = (isTelegram?: () => boolean): PrintShell => {
    try {
        const cap = (globalThis as { Capacitor?: CapLike }).Capacitor;
        if (cap?.isNativePlatform?.()) return cap.getPlatform?.() === 'android' ? 'android-app' : 'ios-app';
    } catch { /* جسرٌ مكسور ⇒ نكمل بالويب */ }
    try { if (isTelegram?.()) return 'telegram'; } catch { /* ignore */ }
    const nav = (globalThis.navigator || {}) as Navigator & { standalone?: boolean };
    const ua = String(nav.userAgent || '');
    // آيباد ١٣+ يتنكّر «Macintosh» — واللمسُ يفضحه.
    const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && Number(nav.maxTouchPoints) > 1);
    let standalone = nav.standalone === true;
    if (!standalone) {
        try { standalone = !!globalThis.matchMedia?.('(display-mode: standalone)')?.matches; } catch { /* ignore */ }
    }
    if (ios && standalone) return 'ios-home';
    if (/; wv\)/.test(ua)) return 'android-webview';
    return 'browser';
};

const iosVersion = (): string => {
    const m = /(?:iPhone OS|CPU OS|Version\/) ?(\d+)[._](\d+)/.exec(String(globalThis.navigator?.userAgent || ''));
    return m ? `${m[1]}.${m[2]}` : '';
};

const R = '#' + PRINT_ROOT_ID;

/**
 * يُعشِّش أنماطَ المستند تحت الجذر. `@media` داخل `@media` غيرُ صالحةٍ في محرّكاتٍ
 * كثيرة فتسقط الكتلةُ بصمت، و`@page` هنا واحدةٌ نكتبها نحن — فتسقط كتلُ `@`،
 * **إلّا `@media print` وحدها فتُفكّ** (v17.31): قواعدُها ما يريده المستندُ على
 * الورق، وهذه الأنماطُ كلُّها تُكتب داخل `@media print` أصلاً.
 */
export const scopeCss = (css: string): string =>
    css
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/@([a-z-]+)([^{;]*)\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/gi, (_m, at: string, prelude: string, inner: string) =>
            (at.toLowerCase() === 'media' && /^\s*print\s*$/i.test(prelude) ? inner : ''))
        .replace(/([^{}]+)\{([^{}]*)\}/g, (_m, sel: string, decl: string) => {
            const list = sel.split(',').map(s => s.trim()).filter(Boolean)
                .map(s => (s === 'html' || s === 'body') ? R : s === '*' ? `${R} *` : `${R} ${s}`);
            return list.length ? `${list.join(',')}{${decl}}` : '';
        });

/**
 * ورقةُ أنماط الجذر: مخفيٌّ على الشاشة دائماً، ووحيدٌ في الطباعة دائماً.
 * 🪤 والصفحةُ بلا `@page` منّا: النافذةُ القديمة لم تكتب واحدةً، فهوامشُها هوامشُ
 *    النظام — ولا يُغيَّر ما يخرج على الورق بلا طلب.
 * 🔴 v17.41 — وعرضُ الشاشة لا يحكم الورق. أنماطُ الموقع تقول `body{max-width:100vw}`، و`vw` في WebKit تبقى عرضَ
 *    الشاشة أثناء الطباعة: ٤٠٢ بكسلاً على آيفون والورقةُ أعرض — فخرج الإيصالُ من آيفون عند حافّة الورقة (اليمنى
 *    بالعربيّة واليسرى بالإنجليزيّة) وحُشرت فاتورةُ الاشتراك في نصفها. وآيباد والحاسوبُ أعرضُ من الورقة فلا يظهر.
 */
export const printCss = (docCss: string, paper: PrintPaper = 'receipt'): string =>
    `${R}{display:none}`
    + (paper === 'receipt' ? '@page{margin:4mm}' : '')
    + '@media print{'
    + 'html,body{background:#fff!important;margin:0!important;padding:0!important;height:auto!important;'
    + 'min-height:0!important;max-height:none!important;overflow:visible!important;position:static!important;'
    + 'width:auto!important;min-width:0!important;max-width:none!important}'
    + 'body>*{display:none!important}'
    + `${R}{display:block!important;width:auto!important;max-width:${paper === 'receipt' ? '80mm' : 'none'}!important;margin:0 auto!important;padding:0!important}`
    + scopeCss(docCss)
    + (paper === 'receipt' ? `${R} .invoice{max-width:100%!important;margin:0!important}` : '')
    + '}';

/** البديلُ الذي يعمل في كلّ غلاف — يُقال مع السطر الأحمر. */
const ALT: Record<PrintShell, [string, string]> = {
    'ios-app': [
        'أغلق التطبيق تماماً ثمّ افتحه وجرّب، أو اطبع من www.takisa.net في Safari.',
        'Close the app completely, reopen it and try again, or print from www.takisa.net in Safari.',
    ],
    'android-app': [
        'أغلق التطبيق تماماً ثمّ افتحه وجرّب، أو اطبع من www.takisa.net في Chrome.',
        'Close the app completely, reopen it and try again, or print from www.takisa.net in Chrome.',
    ],
    // 🪤 اسمُ الزرّ كما يرسمه البوتان (`inv_btn` في server/lib/i18n-data.json) —
    //    و`test-print-sheet.js` يقارنهما حرفاً بحرف.
    telegram: [
        'تيليجرام لا يفتح الطباعة من داخله: افتح الطلب في محادثة البوت واضغط «🧾 الفاتورة» فتصلك PDF تطبعها.',
        'Telegram cannot open printing from inside: open the order in the bot chat and tap “🧾 Invoice” to get a PDF you can print.',
    ],
    'ios-home': [
        'الطباعة لا تُفتح من أيقونة الشاشة الرئيسيّة في آيفون: افتح www.takisa.net في Safari واطبع منه.',
        'Printing does not open from the iPhone Home Screen icon: open www.takisa.net in Safari and print from there.',
    ],
    'android-webview': [
        'افتح www.takisa.net في Chrome واطبع منه.',
        'Open www.takisa.net in Chrome and print from there.',
    ],
    browser: [
        'جرّب مرّةً أخرى، أو افتح www.takisa.net في متصفّحٍ آخر واطبع منه.',
        'Try again, or open www.takisa.net in another browser and print from there.',
    ],
};

/** تيليجرام لمستندٍ لا يُرسله البوت (`botCopy` غائب): المتصفّحُ هو الطريق. */
const TELEGRAM_BROWSER: [string, string] = [
    'تيليجرام لا يفتح الطباعة من داخله: افتح www.takisa.net في متصفّحك واطبع منه.',
    'Telegram cannot open printing from inside: open www.takisa.net in your browser and print from there.',
];

/** نصُّ الرفض كما وصل، مقصوصاً ومنزوعاً منه ما ليس حرفاً — لرمز التشخيص وحده. */
const slug = (msg: string): string => msg.replace(/[^\w .:'"-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 48);

type Outcome = { kind: 'done' | 'cancel' | 'error'; ms: number; bp: number; msg: string };

export const createPrintSheet = (o: PrintSheetOptions): PrintSheet => {
    const L = (ar: string, en: string) => (o.rtl ? ar : en);
    const shell = detectPrintShell(o.isTelegram);
    const native = shell === 'ios-app' || shell === 'android-app';
    const now = (): number => (globalThis.performance?.now?.() ?? Date.now());

    // جذرٌ واحدٌ في المستند: بقايا طبقةٍ سابقةٍ لم تُغلق تُزال أوّلاً.
    document.getElementById(PRINT_ROOT_ID)?.remove();
    document.getElementById(STYLE_ID)?.remove();
    const style = document.createElement('style');
    style.id = STYLE_ID;
    const root = document.createElement('div');
    root.id = PRINT_ROOT_ID;
    root.dir = o.rtl ? 'rtl' : 'ltr';
    document.body.appendChild(style);
    document.body.appendChild(root);

    let ready = false;
    let destroyed = false;
    /** رقمُ المحاولة الحاليّة — جوابُ محاولةٍ أقدم يُهمل. */
    let seq = 0;
    /** تمريراتُ الطباعة (`beforeprint`) منذ فتح الطبقة. */
    let passes = 0;
    /** المحاولةُ صاحبةُ السطر المعروض (٠ = لا سطر). */
    let hintFor = 0;
    /**
     * بدايةُ آخر نداءٍ أصليٍّ لم يُحسم (−١ = لا نداء). النقرةُ تُهمل ما دام أحدثَ من
     * `NO_SHEET_MS` — وهي مهلةُ حارس العلوق نفسُها، فلا يُقفل الزرُّ على نداءٍ لن
     * يُجيب. ويُجدَّد مع المحاولة الثانية، ولا يمسّه جوابُ محاولةٍ تقادمت.
     */
    let busySince = -1;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (fn: () => void, ms: number) => {
        const t = setTimeout(() => { timers.delete(t); fn(); }, ms);
        timers.add(t);
        return t;
    };
    const cancel = (t: ReturnType<typeof setTimeout>) => { clearTimeout(t); timers.delete(t); };

    const clearHint = () => { if (hintFor) { hintFor = 0; o.onHint(null); } };
    const onBeforePrint = () => { passes++; clearHint(); };
    window.addEventListener('beforeprint', onBeforePrint);

    const show = (attempt: number, kind: PrintFailure, ms: number, bp: number, extra = '') => {
        if (destroyed || attempt !== seq) return;
        hintFor = attempt;
        const head = kind === 'no-dialog'
            ? L('لم تظهر نافذةُ الطباعة.', 'The print window did not appear.')
            : L('لم تُفتح نافذةُ الطباعة على هذا الجهاز.', 'The print window did not open on this device.');
        const [ar, en] = shell === 'telegram' && !o.botCopy ? TELEGRAM_BROWSER : ALT[shell];
        const os = shell === 'ios-app' || shell === 'ios-home' ? iosVersion() : '';
        const code = [shell, kind, `${Math.round(ms)}ms`, `bp${bp}`, os && `ios${os}`, extra]
            .filter(Boolean).join(' · ');
        o.onHint({ message: `${head} ${L(ar, en)}`, code });
    };

    const webPrint = () => {
        const attempt = ++seq;
        clearHint();
        const bp0 = passes, t0 = now();
        const t = later(() => {
            if (destroyed || attempt !== seq || passes > bp0) return;
            if (document.visibilityState === 'hidden') return;
            show(attempt, 'no-dialog', now() - t0, 0);
        }, NO_SHEET_MS);
        try {
            window.print();
        } catch (e) {
            cancel(t);
            show(attempt, 'error', now() - t0, passes - bp0, slug(String((e as Error)?.message ?? e)));
        }
    };

    const attemptNative = async (attempt: number): Promise<Outcome> => {
        const bp0 = passes, t0 = now();
        busySince = t0;
        const t = later(() => {
            if (destroyed || attempt !== seq || passes > bp0) return;
            show(attempt, 'stuck', now() - t0, 0);
        }, NO_SHEET_MS);
        try {
            const { Printer } = await import('@rdlabo/capacitor-printer');
            await Printer.printWebView({ name: o.jobName });
            return { kind: 'done', ms: now() - t0, bp: passes - bp0, msg: '' };
        } catch (e) {
            const msg = String((e as { message?: string })?.message ?? e ?? '');
            return { kind: /cancel/i.test(msg) ? 'cancel' : 'error', ms: now() - t0, bp: passes - bp0, msg };
        } finally {
            cancel(t);
        }
    };

    const nativePrint = async () => {
        if (busySince >= 0 && now() - busySince < NO_SHEET_MS) return;   // نقرةٌ ثانية والنداءُ في الطريق
        const attempt = ++seq;
        clearHint();
        let r = await attemptNative(attempt);
        // جوابُ محاولةٍ تقادمت (نقرةٌ أحدثُ بعد العلوق) لا يفكّ قفلَ الأحدث.
        if (destroyed || attempt !== seq) return;
        let retried = false;
        if (r.kind === 'cancel' && r.bp === 0 && r.ms < FAST_DECLINE_MS) {
            retried = true;
            await new Promise<void>(res => { later(() => res(), RETRY_PAUSE_MS); });
            if (destroyed || attempt !== seq) return;
            r = await attemptNative(attempt);
            if (destroyed || attempt !== seq) return;
        }
        busySince = -1;
        // طُبع، أو ظهرت الورقةُ وأغلقها صاحبُها: لا سطر.
        if (r.kind === 'done' || (r.kind === 'cancel' && r.bp > 0)) {
            if (hintFor === attempt) clearHint();
            return;
        }
        show(attempt, r.kind === 'error' ? 'error' : 'declined', r.ms, r.bp,
            [retried ? 'retry' : '', slug(r.msg)].filter(Boolean).join(' · '));
    };

    return {
        shell,
        update: (html: string): boolean => {
            if (destroyed) return false;
            const css = (/<style>([\s\S]*?)<\/style>/.exec(html) || [])[1] || '';
            const body = (/<body>([\s\S]*?)<\/body>/.exec(html) || [])[1] || '';
            if (!body.trim()) return ready;
            // اتّجاهُ المستند لا الواجهة: فاتورةٌ عربيّةٌ تُطبع من اليمين ولو كانت الواجهةُ إنجليزيّة.
            const dir = (/<html\b[^>]*\bdir="(rtl|ltr)"/i.exec(html) || [])[1];
            if (dir) root.dir = dir.toLowerCase();
            style.textContent = printCss(css, o.paper ?? 'receipt');
            root.innerHTML = body;
            ready = true;
            return true;
        },
        print: (): boolean => {
            if (destroyed || !ready) return false;
            if (native) void nativePrint(); else webPrint();
            return true;
        },
        destroy: () => {
            if (destroyed) return;
            destroyed = true;
            seq++;
            timers.forEach(t => clearTimeout(t));
            timers.clear();
            window.removeEventListener('beforeprint', onBeforePrint);
            style.remove();
            root.remove();
        },
    };
};
