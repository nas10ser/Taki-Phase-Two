import React from 'react';
import { createRoot } from 'react-dom/client';
import { AppProvider } from './context/AppContext';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { initSentry } from './services/sentry';
import { looksLikeTelegram, ensureTelegramSdk, initTelegramMiniApp } from './services/telegramMiniApp';
import { watchLostViewport } from './utils/lostViewport';

// Error monitoring — no-op until SENTRY_DSN is configured (see services/sentry.ts).
initSentry();

// ═══════════════════════════════════════════════════════════════════════════
// التهيئةُ لمرّةٍ واحدة — **محروسةٌ، ورميتُها لا تمنع التصيير** (v17.06)
// 🔴 **هنا كان سببُ رفضِ أبل الثاني** (٨ ديسمبر ٢٠٢٦، البند 2.1(a):
//    «the activity indicator spun indefinitely and content was not loaded»).
//    كانت هذه الكتلةُ عاريةً من `try`، وتقع **قبل `createRoot` بسطرين**.
//    و`localStorage` يرمي `SecurityError` **عند القراءة نفسِها** حين يُحجب
//    التخزين — فتتوقّف الوحدةُ هنا، ولا يُنادى `root.render` أبداً، ويبقى
//    هيكلُ الإقلاع `#taki-boot` (وهو **داخل `#root`**) إلى الأبد.
//    `ErrorBoundary` لا يمسك هذا: هو يحرس ما **بعد** التركيب لا ما قبله.
// ── والقياس الذي أثبته ────────────────────────────────────────────────────
//    شُغِّلت حزمةُ التطبيق (`ios/App/App/public`) على خادمٍ ثابت وعُطِّل
//    التخزين، فتجمّدت على `#taki-boot` بالضبط، وأثرُ الخطأ أشار إلى
//    `TAKI.0b3b3b51.js:47:118558` = هذا السطرُ حرفياً. وشجرةُ الاستيراد
//    كلُّها نجت — فكان هذا الموضعَ الوحيد.
// 🪤 ولا يُحوَّل الحرسُ إلى «تخطَّ التهيئة»: الغرضُ أن تُنفَّذ **إن أمكن**
//    وأن يمضيَ الإقلاعُ **إن تعذّرت**.
// ═══════════════════════════════════════════════════════════════════════════
const INIT_KEY = 'taki_initialized_v8';
try {
    if (!localStorage.getItem(INIT_KEY)) {
        localStorage.clear();
        localStorage.setItem(INIT_KEY, 'true');
    }
} catch { /* تخزينٌ محجوبٌ أو ممتلئ — التطبيق يعمل بلا تهيئةٍ لمرّةٍ واحدة */ }

const container = document.getElementById('root');
const root = createRoot(container!);

// ═══════════════════════════════════════════════════════════════════════════
// تطبيقا المتجرين (v15.58): الجسرُ الأصليّ يُحمَّل **ديناميكياً وبشرط**.
// 🪤 ولا يُستورد ساكناً: الموقعُ يُحمَّل في متصفّحٍ لا يعرف Capacitor، وحزمةُ
//    الدخول عند ٦٣٧ ك.ب من سقف ٧٦٠ — فاستيرادٌ ساكنٌ يُدخل إضافاتِ المنصّتين
//    في حزمة **كل زائر**. والشرطُ `window.Capacitor` يحقنه الجسرُ الأصليّ وحده.
// ═══════════════════════════════════════════════════════════════════════════
if ((globalThis as any).Capacitor?.isNativePlatform?.()) {
    void import('./native/capacitor').then(n => n.initNative({
        // رابطٌ عميق: يُفتح داخل التطبيق بالتوجيه لا بإعادة تحميل الصفحة
        // (إعادةُ التحميل تُفقد الحالةَ وتُظهر وميضَ شاشةِ بدءٍ ثانية).
        onDeepLink: (path) => { window.history.pushState({}, '', path);
                                window.dispatchEvent(new PopStateEvent('popstate')); },
        // زرُّ الرجوع: تبتلعه أيُّ نافذةٍ مفتوحة أوّلاً (نفسُ عقد `useBackClose`).
        onBack: () => {
            const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
            document.dispatchEvent(esc);
            return document.querySelector('[data-taki-modal="open"]') !== null;
        },
        // عودةُ المصادقة على المخطَّط المخصَّص (`net.takisa.app://auth/callback`).
        // 🪤 وتُحمَّل الوحدةُ **عند الحاجة** لا ساكنةً: الويبُ لا يحتاجها إطلاقاً.
        onAuthReturn: (frag) => {
            void import('./services/nativeAuthReturn')
                .then(m => m.consumeNativeAuthReturn(frag));
        },
    }));
}

// v17.47 — ومن فتحها من أيقونة Safari: ما يلتصق بأسفل الشاشة يبقى ظاهراً. وتعذُّرُه لا يمنع التصيير.
try { watchLostViewport(); } catch { /* الصفحةُ كما كانت */ }

const renderApp = () => root.render(
    <ErrorBoundary>
        <AppProvider>
            <App />
        </AppProvider>
    </ErrorBoundary>
);

// Inside Telegram: auto-login first (with a safety timeout) so the app opens
// already signed in. EXCEPT on the explicit link entry (/profile?tglink=1) —
// there we must NOT auto-create a Telegram buyer session, otherwise an existing
// account (seller/admin) could never be the one that gets linked. On that path
// we render immediately and let the profile page link the chosen/existing
// account (or offer to create one). Everywhere else: render immediately.
const wantsTgLink = (() => {
    try { return new URLSearchParams(window.location.search).get('tglink') === '1'; } catch { return false; }
})();
// Remember the link intent so that AFTER the user signs in (inside Telegram)
// the auth redirector sends them to /profile?tglink=1 to finish linking,
// instead of the normal home/dashboard landing.
if (wantsTgLink) { try { sessionStorage.setItem('taki_tglink', '1'); } catch { /* ignore */ } }
// 🪤 والانتظارُ يقع في **الفرعين** داخل تيليجرام، لا في فرع الدخول وحده:
//    مسارُ الربط (`?tglink=1`) يُصيّر فوراً ثمّ تقرأ صفحةُ «حسابي»
//    `isTelegramMiniApp()` **متزامنةً** — فلو لم يُنتظر السكربتُ هنا لقرأت
//    `undefined` على جهازٍ هو داخل تيليجرام فعلاً، فيصمت زرُّ الربط بلا خطأ.
// 🔴 v17.06 — **التصييرُ يقع مرّةً واحدةً ولا يُلغى أبداً.** كان فرعُ
//    تيليجرام يعلّق `renderApp` على `Promise.race(...).finally(...)`، فأيُّ
//    رميةٍ **متزامنة** داخل `ensureTelegramSdk()` (قبل أن يُبنى الوعد) تمنع
//    التصييرَ كلَّه — وهي نفسُ عائلةِ العطب الذي رفضت أبل من أجله.
//    اليوم: التصييرُ مضمونٌ بمؤقّتٍ ثانٍ مستقلّ، وكلُّ نداءٍ تالٍ لا أثرَ له.
let rendered = false;
const renderOnce = () => {
    if (rendered) return;
    rendered = true;
    try { renderApp(); } catch (e) { console.error('render failed', e); }
};
// شبكةُ أمانٍ مطلقة: مهما جرى في السطور التالية، تُركَّب الشجرةُ خلال ثانيتين.
setTimeout(renderOnce, 2000);
try {
    if (looksLikeTelegram()) {
        const safety = new Promise((res) => setTimeout(res, 4000));
        const boot = ensureTelegramSdk().then(() => (wantsTgLink ? null : initTelegramMiniApp()));
        Promise.race([boot, safety]).finally(renderOnce);
    } else {
        renderOnce();
    }
} catch { renderOnce(); }
