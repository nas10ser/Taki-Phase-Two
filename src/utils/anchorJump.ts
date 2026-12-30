/**
 * القفزةُ إلى بطاقةٍ في الصفحة (v17.25): تنتظرها · تُظهر عنوانَها · تثبت عليها.
 *
 * قِيس في النسخة المبنيّة (Chromium · ٣٩٠×٨٤٤) أن «أكمِل: …» في المسار المرشد
 * كان يُخفق لثلاثة أسبابٍ مستقلّة، يكفي أيٌّ منها:
 *   ① تمريرةُ «إلى الأعلى» عند تبديل التبويب (v12.93) تقع بعد ٢٢٠ م.ث فتقطع
 *      القفزةَ الملساء ⇒ من تبويب «الطلبات» بقيت البطاقةُ خارج الشاشة كلُّها
 *      (صفرُ بكسلٍ ظاهر). وعلاجُه عند المنادي: التمريرةُ تسأل «هل قفزةٌ حيّة؟».
 *   ② `block: 'center'` على بطاقةٍ أطولَ من الشاشة (سياسةُ الاسترداد ١٦١٦ بكسلاً
 *      على ٨٤٤) رمى عنوانَها ٣٧٤ بكسلاً فوق الحافّة ⇒ هنا محاذاةُ الأعلى دائماً.
 *   ③ والترويسةُ اللاصقة تغطّي أعلى الشاشة (١٩٤ بكسلاً هناك) ⇒ يُقاس ما تغطّيه
 *      لحظةَ القفز ولا يُثبَّت رقماً: ارتفاعُها يتبع المقاسَ والنتوءَ ووضعَ التثبيت.
 * 🪤 وبطاقاتُ الإعداد كسولة: الغلافُ يوجد بارتفاعِ صفرٍ قبل وصول حزمته، وجاراتُه
 *    فوقه تصل بعده فتدفعه إلى الأسفل (وسفاري آيفون بلا «تثبيت التمرير» الذي
 *    يُخفي ذلك في كروم) ⇒ القفزةُ تُعيد التصويبَ كلّما تحرّك الهدف، حتى يلمس
 *    المستخدمُ الشاشة أو تنقضي نافذةُ المراقبة.
 * 🪤 ولا تُصوِّب لأن التمرير ابتعد عن الهدف — بل لأن **الهدفَ** تحرّك: تمريرٌ
 *    غريبٌ والهدفُ ثابت (قارئُ شاشة يتنقّل مثلاً) يُحترم ولا يُصارَع.
 * وللصفحة موضعُ تمريرٍ واحد ⇒ قفزةٌ واحدةٌ حيّةٌ في كلّ لحظة: الأحدثُ تُنهي ما قبلها.
 */

const FIRST_MS = 60;       // بعد أن يرسم المتصفّحُ التبويبَ المفتوح
const TICK_MS = 80;
const FIND_TRIES = 20;     // ≈ ١٫٦ ث للعثور على الهدف — ثمّ أعلى الصفحة كما كان (v14.69)
const WATCH_MS = 5000;     // نافذةُ الثبات على الهدف بعد العثور عليه
const GAP = 12;            // فسحةٌ بين الترويسة وأعلى البطاقة
const DRIFT = 4;           // تحرّكٌ أصغر من هذا لا يستحقّ تمريرةً (لا ارتعاش)
const USER_INPUT = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * ما تغطّيه العناصرُ الثابتة/اللاصقة من أعلى الشاشة، ويتراكم إن تكدّست شريطان.
 * عنصرٌ أطولُ من نصف الشاشة طبقةٌ (نافذةٌ منبثقة) لا ترويسة، فلا يُحسب.
 */
function coveredTop(): number {
    let edge = 0;
    for (let i = 0; i < 3; i++) {
        let bottom = edge;
        for (let n = document.elementFromPoint(window.innerWidth / 2, edge + 1);
            n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
            const pos = getComputedStyle(n).position;
            if (pos !== 'fixed' && pos !== 'sticky') continue;
            const r = n.getBoundingClientRect();
            if (r.height < window.innerHeight / 2) bottom = Math.max(edge, r.bottom);
            break;
        }
        if (bottom <= edge) break;
        edge = bottom;
    }
    return edge;
}

const behavior = (): ScrollBehavior =>
    (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

/** موضعُ التمرير الذي يضع أعلى الهدف تحت الترويسة، مقصوصاً إلى حدود الصفحة. */
function aimAt(el: Element): number {
    const want = window.scrollY + el.getBoundingClientRect().top - coveredTop() - GAP;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    return Math.round(Math.max(0, Math.min(max, want)));
}

let live: (() => void) | null = null;

/**
 * هل قفزةٌ تملك التمريرَ الآن؟ تسأله كلُّ تمريرةٍ آليّة قبل أن تقطعها — وأوّلُها
 * تمريرةُ «إلى الأعلى» عند تبديل تبويب لوحة التاجر (v12.93).
 */
export const anchorJumpLive = (): boolean => live !== null;

/** هل يظهر شيءٌ من العنصر على الشاشة الآن؟ من غادره (أو أغلق تبويبَه) لا تُنقَل صفحتُه إليه. */
export function isAnchorOnScreen(id: string): boolean {
    const r = document.getElementById(id)?.getBoundingClientRect();
    return !!r && r.bottom > 0 && r.top < window.innerHeight;
}

/**
 * يقفز إلى العنصر `id` ويُرجع دالّةَ إنهاء (تصلح تنظيفاً لـ`useEffect`). وتنتهي
 * القفزةُ وحدها بلمسة مستخدم · بانقضاء النافذة · باختفاء الهدف · بتعذّر العثور عليه.
 */
export function jumpToAnchor(id: string): () => void {
    live?.();                                                  // الأحدثُ تتسلّم التمرير
    let timer = 0;
    let tries = 0;
    let watchUntil = 0;    // صفرٌ = لم يُعثر على الهدف بعد
    let aimed = NaN;
    let over = false;
    const finish = () => {
        if (over) return;
        over = true;
        window.clearTimeout(timer);
        for (const type of USER_INPUT) window.removeEventListener(type, finish, true);
        if (live === finish) live = null;
    };
    const tick = () => {
        const el = document.getElementById(id);
        if (!el) {
            if (watchUntil) { finish(); return; }                  // اختفى (تبدّل التبويب)
            if (++tries < FIND_TRIES) { timer = window.setTimeout(tick, TICK_MS); return; }
            window.scrollTo({ top: 0, behavior: behavior() });     // لم يُرسم أبداً
            finish();
            return;
        }
        if (!watchUntil) watchUntil = performance.now() + WATCH_MS;
        const y = aimAt(el);
        if (!(Math.abs(y - aimed) <= DRIFT)) {                     // NaN أوّلَ مرّة ⇒ يقفز
            aimed = y;
            window.scrollTo({ top: y, behavior: behavior() });
        }
        if (performance.now() >= watchUntil) { finish(); return; }
        timer = window.setTimeout(tick, TICK_MS);
    };
    for (const type of USER_INPUT) window.addEventListener(type, finish, { capture: true, passive: true });
    timer = window.setTimeout(tick, FIRST_MS);
    live = finish;
    return finish;
}
