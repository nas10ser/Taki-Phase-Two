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
 * والصورةُ الثانيةُ من العطل (قِيست على محاكي iOS 27 بالأيقونة نفسِها): الحافّةُ العلويّةُ صحيحة، والصفحةُ واقفةٌ **فوق أوّلها**
 * بطول شريط الحالة (`scrollY` ‏= ‎-٤٧)، فينزل ما يلتصق بالأسفل بمثله حتّى يمرّر المستخدم. فتُعاد إلى أوّلها حين تسكن؛
 * وإن أبى النظامُ رُفع ما في الأسفل بقدر ما نزل.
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

/** سكونٌ بلا تمريرٍ هذه المدّةَ يعني أنّ ارتدادَ السحب انتهى. */
const REST_MS = 120;
/** محاولاتٌ لا تتكرّر بلا حدّ: نظامٌ يردّ الصفحةَ كلَّ مرّةٍ يُترك، ويُرفع الشريطُ بدلاً منها. */
const TRIES = 3;

/** يُنادى مرّةً قبل الرسم. لا يفعل شيئاً في متصفّحٍ ولا في تطبيقٍ من المتجر. */
export const watchLostViewport = (): void => {
    if (isNative() || (navigator as Navigator & { standalone?: boolean }).standalone !== true) return;
    const probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:fixed;top:0;bottom:0;left:0;width:0;visibility:hidden;pointer-events:none;'
        + 'padding-top:var(--taki-safe-top);padding-bottom:env(safe-area-inset-bottom,0px)';
    document.body.appendChild(probe);
    let timer = 0, held = false, tries = 0, sunk = 0;
    const measure = () => {
        const edge = getComputedStyle(probe);
        const top = px(edge.paddingTop);
        const lost = lostBelow({
            standalone: true, screenW: window.screen.width, screenH: window.screen.height,
            pageW: window.innerWidth, pageH: probe.getBoundingClientRect().height,
            top, bottom: px(edge.paddingBottom),
        });
        document.documentElement.style.setProperty('--taki-lost', `${Math.max(lost, sunk)}px`);
        return top;
    };
    const settle = () => {
        if (held) return;
        const above = Math.max(0, -window.scrollY);
        // حافّةٌ علويّةٌ صفرٌ: رأسُ الصفحة لم يحجز لشريط الحالة مكاناً، فإعادتُها تضعه تحت الساعة.
        if (above > 0 && tries < TRIES && measure() > 0) {
            tries += 1;
            window.scrollTo(0, 0);
            later();
            return;
        }
        sunk = above;
        measure();
    };
    const later = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(settle, REST_MS);
    };
    const touch = (e: TouchEvent) => {
        held = e.touches.length > 0;
        tries = 0;
        later();
    };
    const look = () => {
        measure();
        tries = 0;
        later();
    };
    look();
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(look);
    // الحافّتان في حشوة المسبار، فتغيّرُ أيٍّ منهما أو تغيّرُ الارتفاع يغيّر ما بينهما.
    watch?.observe(probe);
    // وصفحةٌ أقصرُ من الشاشة لا تتحرّك من موضعها ⇒ يُعاد السؤالُ حين يصل محتواها.
    watch?.observe(document.body);
    for (const name of ['resize', 'orientationchange', 'pageshow', 'load']) window.addEventListener(name, look);
    document.addEventListener('visibilitychange', look);
    window.addEventListener('scroll', later, { passive: true });
    for (const name of ['touchstart', 'touchend', 'touchcancel'] as const) window.addEventListener(name, touch, { passive: true, capture: true });
};
