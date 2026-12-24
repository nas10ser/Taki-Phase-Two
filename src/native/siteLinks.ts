/**
 * siteLinks.ts — صفحةٌ من صفحاتنا بـ«تبويبٍ جديد» داخل تطبيقَي المتجرين (v17.39)
 * ═══════════════════════════════════════════════════════════════════════════
 * لا تبويبَ في التطبيق. فـ`<a href="/terms" target="_blank">` يسلك طريقين كلاهما
 * عيب (قُرئ في مصدر Capacitor 8، ولم يُجرَّب على جهاز):
 *  • آيفون: `createWebViewWith` تُسلّم النظامَ `capacitor://localhost/terms` —
 *    عنوانٌ لا يفتحه أحد ⇒ لا يحدث شيء.
 *  • وأندرويد: لا نافذةَ ثانية ⇒ تحلّ الوثيقةُ محلَّ الصفحة ويضيع ما كُتب فيها.
 * فتُفتح نسختُها العامّة في متصفّحٍ فوق التطبيق، بلغة صاحبها (`?lang=`): ذاك
 * المتصفّحُ لا يعرف ما اختاره في التطبيق. وروابطُ الخارج (خرائط · واتساب) تعمل
 * كما هي فلا تُمسّ.
 * 🪤 ويُنصت في مرحلة الالتقاط: روابطُ شاشة التسجيل توقف صعودَ النقرة.
 */
import { SITE_ORIGIN } from '../data/siteOrigin';

/** عنوانُ النسخة العامّة لرابطٍ كهذا — أو `null` لما لا يخصّنا. */
export const publicPageUrl = (target: EventTarget | null): string | null => {
    const a = (target as Element | null)?.closest?.('a[target="_blank"]') as HTMLAnchorElement | null;
    if (!a || a.protocol !== window.location.protocol || a.host !== window.location.host) return null;
    const lang = document.documentElement.lang === 'en' ? 'en' : 'ar';
    return `${SITE_ORIGIN}${a.pathname}${a.search ? `${a.search}&` : '?'}lang=${lang}${a.hash}`;
};

/** يُركَّب مرّةً عند إقلاع التطبيق. `open` يُجيب: هل فُتحت؟ وإن لم تُفتح حلّت محلَّ الصفحة ولم يضع الرابط. */
export const openSiteLinksAbove = (open: (url: string) => Promise<boolean>): void => {
    document.addEventListener('click', (e) => {
        const url = publicPageUrl(e.target);
        if (!url) return;
        e.preventDefault();
        const path = url.slice(SITE_ORIGIN.length);
        void open(url).then((ok) => { if (!ok) window.location.assign(path); });
    }, true);
};
