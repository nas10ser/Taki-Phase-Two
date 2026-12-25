/**
 * lostViewport — صفحةٌ مدفوعةٌ إلى الأسفل خلف حافّة الشاشة (v17.47).
 * ══════════════════════════════════════════════════════════════
 * «اللوحةُ السفليّةُ في التطبيق تنزل قليلاً» (ناصر، ٢٥ ديسمبر ٢٠٢٦). وقِيست لقطتُه: أيقونةُ تاكي المضافةُ من Safari على
 * شاشة ٤٢٨×٩٢٦ — شريطُ الحالة فوق الصفحة (٤٧)، والصفحةُ تحته بارتفاع الشاشة **كاملةً** والحافّةُ العلويّةُ صفر. فآخرُ ٤٧
 * نقطةً من الصفحة تحت حافّة الجوّال: الشريطُ السفليُّ وكلُّ ما يلتصق بالأسفل.
 *
 * والحالُ التي يعلنها النظام في غير هذا العطل واحدةٌ من اثنتين (قِيستا على محاكي iOS 26.3 بالأيقونة نفسِها):
 *   ملءُ الشاشة: الارتفاعُ ٩٢٦ والحافّةُ العلويّةُ ٤٧ · أو تحت الشريط: الارتفاعُ ٨٧٩ والحافّةُ العلويّةُ صفر.
 * فاجتماعُ «ارتفاعِ الشاشة كاملاً» و«حافّةٍ علويّةٍ صفر» في الوضع الطوليّ هو العطلُ بعينه، وعلاجُه أن يُحسب ما ضاع حافّةً
 * سفليّة: `--taki-lost` يدخل في `--taki-safe-bottom` (`styles.css`)، ومنها يقرأ كلُّ ما يلتصق بالأسفل.
 *
 * 🪤 العطلُ من WebKit (‏301994)، وقد يأتي ويذهب والصفحةُ مفتوحة ⇒ يُقاس عند كلّ تغيّرٍ لا عند الفتح وحده.
 * 🪤 وتطبيقُ أبل لا يمرّ من هنا إطلاقاً: `navigator.standalone` صحيحةٌ لأيقونة Safari وحدها.
 */
import { isNative } from '../native/capacitor';

export interface ViewportFacts {
    /** أيقونةٌ مضافةٌ إلى الشاشة الرئيسيّة. */
    standalone: boolean;
    screenW: number;
    screenH: number;
    /** ارتفاعُ ما يلتصق به العنصرُ الثابت، وعرضُ الصفحة. */
    pageW: number;
    pageH: number;
    top: number;
    bottom: number;
}

/** ارتفاعُ شريط الحالة لطول الشاشة. وطولٌ لا نعرفه يأخذ أكبرَها: زيادةٌ ترفع الشريطَ قليلاً، والنقصُ يُخفيه. */
const STRIP: Readonly<Record<number, number>> = { 812: 50, 844: 47, 926: 47, 852: 59, 932: 59, 874: 62, 956: 62 };
const TALLEST = 68;
const HOME_BUTTON = 20;

/** كم نقطةً من أسفل الصفحة تحت حافّة الشاشة. */
export const lostBelow = (f: ViewportFacts): number => {
    if (!f.standalone || f.top > 0) return 0;
    // أقصرُ من الشاشة: النظامُ خصم الشريطَ أصلاً · أضيقُ منها: الشريطُ على الجانب · والعرضيُّ بلا شريط.
    if (f.pageH < f.screenH - 1 || f.pageW < f.screenW - 1 || f.pageW > f.pageH) return 0;
    return STRIP[Math.round(f.screenH)] ?? (f.bottom > 0 ? TALLEST : HOME_BUTTON);
};

const px = (v: string): number => parseFloat(v) || 0;

/** يُنادى مرّةً قبل الرسم. لا يفعل شيئاً في متصفّحٍ ولا في تطبيقٍ من المتجر. */
export const watchLostViewport = (): void => {
    if (isNative() || (navigator as Navigator & { standalone?: boolean }).standalone !== true) return;
    const probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:fixed;top:0;bottom:0;left:0;width:0;visibility:hidden;pointer-events:none;'
        + 'padding-top:var(--taki-safe-top);padding-bottom:env(safe-area-inset-bottom,0px)';
    document.body.appendChild(probe);
    const measure = () => {
        const edge = getComputedStyle(probe);
        const lost = lostBelow({
            standalone: true, screenW: window.screen.width, screenH: window.screen.height,
            pageW: window.innerWidth, pageH: probe.getBoundingClientRect().height,
            top: px(edge.paddingTop), bottom: px(edge.paddingBottom),
        });
        document.documentElement.style.setProperty('--taki-lost', `${lost}px`);
    };
    measure();
    // الحافّتان في حشوة المسبار، فتغيّرُ أيٍّ منهما أو تغيّرُ الارتفاع يغيّر ما بينهما.
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(measure).observe(probe);
    for (const name of ['resize', 'orientationchange', 'pageshow']) window.addEventListener(name, measure);
    document.addEventListener('visibilitychange', measure);
};
