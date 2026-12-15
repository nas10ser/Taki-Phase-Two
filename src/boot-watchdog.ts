/**
 * boot-watchdog.ts — **شاشةُ الإقلاع تفشل مفتوحةً لا مغلقة** (v17.06)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **وُلد من رفضِ أبل الثاني، ٨ ديسمبر ٢٠٢٦ — البند 2.1(a):**
 *    «the activity indicator spun indefinitely and content was not loaded»
 *    (iPad Air 11″ M3 · iPadOS 27.2.1 · الحزمة 16.78.0)
 *
 *    والرفضُ الأوّل (٧ ديسمبر) كان شاشةَ البدء **الأصليّة** وأُصلح في v16.78
 *    (`launchAutoHide: true`). فلمّا اختفت الأصليّة ظهر ما خلفها: هيكلُ
 *    الإقلاع في `index.html` (`#taki-boot` — شريطٌ أخضرُ متحرّك) **وهو داخل
 *    `#root`**، فبقاؤه على الشاشة يعني شيئاً واحداً: **رياكت لم يُركَّب قطّ**.
 *
 * ── السببُ المقيس، لا المُستنتَج ───────────────────────────────────────────
 *    شُغِّلت حزمةُ التطبيق نفسُها (`ios/App/App/public`) على خادمٍ ثابت
 *    وعُطِّل `localStorage` بحيث **ترمي القراءةُ نفسُها** (نفسُ سلوك WebKit
 *    حين يُحجب التخزين). النتيجة: الصفحةُ تجمّدت على `#taki-boot` بالضبط،
 *    وأثرُ الخطأ أشار إلى `TAKI.0b3b3b51.js:47:118558` وهو حرفياً:
 *      `localStorage.getItem(ev)||(localStorage.clear(),…)`
 *    أي `src/index.tsx` **قبل `createRoot` بسطرين**. وشجرةُ الاستيراد كلُّها
 *    نجت بلا تخزين — فكان ذلك الموضعَ الوحيد.
 *
 * ── والقاعدةُ المستخلَصة ───────────────────────────────────────────────────
 * 🔴 **أيُّ رميةٍ قبل `root.render()` = شاشةُ انتظارٍ أبديّة**، ولا يمسكها
 *    `ErrorBoundary` (ذاك يحرس ما **بعد** التركيب لا ما قبله). فلا يكفي
 *    إصلاحُ السبب المعروف: يلزم **شبكةُ أمانٍ لا تعرف السبب**.
 *
 * ما يفعله هذا الملفّ:
 *  ① يلتقط أوّلَ خطأِ إقلاعٍ (بمرحلة الالتقاط، فيصل إليه حتى خطأُ تحميل وسم).
 *  ② وبعد `BOOT_TIMEOUT_MS`: إن كان `#taki-boot` ما زال في الصفحة، يستبدله
 *     بلوحةٍ **تفاعليّة** فيها شرحٌ وزرُّ إعادةِ محاولة ونصُّ الخطأ.
 *  ③ واللوحةُ **داخل `#root`** عمداً: فلو ركّب رياكت متأخّراً مسحها بنفسه —
 *     أي أن إنذاراً كاذباً يُشفى ذاتياً، فلا كلفةَ لتشديد المهلة.
 *
 * 🪤 ولا يُكتب سطرٌ مضمّنٌ في `index.html`: سياسةُ الأمان `script-src 'self'`
 *    بلا `'unsafe-inline'` — فسكربتٌ مضمّنٌ يُحجب صامتاً. وهذا الملفُّ يُحزَّم
 *    فيُخدَم من الأصل نفسِه.
 * 🪤 ولا يمسّ هذا الملفُّ التخزينَ إطلاقاً — حارسٌ يموت بنفس سبب من يحرسه.
 */

const BOOT_TIMEOUT_MS = 7000;

let firstError: string | null = null;

const note = (what: unknown): void => {
    if (firstError) return;
    try {
        const e = what as { message?: string; filename?: string; lineno?: number } | null;
        const msg = (e && e.message) || String(what ?? '');
        const at = e && e.filename ? ` @ ${String(e.filename).split('/').pop()}:${e.lineno ?? 0}` : '';
        firstError = (msg + at).slice(0, 300);
    } catch { firstError = 'unknown'; }
};

try {
    window.addEventListener('error', (e: ErrorEvent) => note(e), true);
    window.addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => note(e?.reason), true);
} catch { /* بيئةٌ بلا window */ }

/** لوحةٌ تفاعليّة تحلّ محلّ الشريط الدائم. بلا تخزينٍ وبلا شبكة. */
function showFailOpen(): void {
    const boot = document.getElementById('taki-boot');
    if (!boot) return;                       // رُكِّب رياكت — لا شيء هنا

    const wrap = document.createElement('div');
    wrap.setAttribute('dir', 'rtl');
    wrap.setAttribute('lang', 'ar');
    wrap.setAttribute('role', 'alert');
    wrap.setAttribute('data-taki-bootfail', '1');
    wrap.style.cssText =
        'position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;' +
        'justify-content:center;gap:14px;padding:24px;text-align:center;z-index:2;' +
        'font-family:system-ui,-apple-system,sans-serif;line-height:1.9';

    const h = document.createElement('b');
    h.textContent = 'تاكي';
    h.style.cssText = 'font-size:2.2rem;font-weight:900;color:#10b981;line-height:1';

    const p = document.createElement('p');
    p.textContent = 'تعذّر فتحُ التطبيق على هذا الجهاز. جرّب «إعادة المحاولة».';
    p.style.cssText = 'margin:0;font-size:1rem;font-weight:700;max-width:34ch';

    const pEn = document.createElement('p');
    pEn.setAttribute('dir', 'ltr');
    pEn.setAttribute('lang', 'en');
    pEn.textContent = 'The app could not start on this device. Please tap Retry.';
    pEn.style.cssText = 'margin:0;font-size:.9rem;opacity:.72;max-width:40ch';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'إعادة المحاولة · Retry';
    btn.style.cssText =
        'appearance:none;border:0;border-radius:14px;padding:14px 30px;cursor:pointer;' +
        'font-size:1rem;font-weight:800;color:#fff;background:#10b981;' +
        'min-height:48px;min-width:180px';
    btn.onclick = () => { try { window.location.reload(); } catch { /* تُتجاهل */ } };

    wrap.append(h, p, pEn, btn);

    if (firstError) {
        const code = document.createElement('small');
        code.setAttribute('dir', 'ltr');
        code.textContent = firstError;
        code.style.cssText =
            'display:block;max-width:90vw;overflow-wrap:anywhere;opacity:.55;' +
            'font-size:.72rem;font-family:ui-monospace,monospace';
        wrap.appendChild(code);
    }

    boot.replaceWith(wrap);
}

try {
    setTimeout(() => { try { showFailOpen(); } catch { /* لا شيء أسوأ من لا شيء */ } }, BOOT_TIMEOUT_MS);
} catch { /* لا مؤقّتات — لا شيء يمكن عمله */ }

export {};
