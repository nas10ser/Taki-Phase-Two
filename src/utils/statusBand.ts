/**
 * statusBand.ts — شريطُ الحالة يتبع سطحَ الصفحة العلويّ (v17.30)
 * ═══════════════════════════════════════════════════════════════════════════
 * حيث تمتدّ الصفحةُ تحت شريط حالة الجوّال — تطبيقُ آيفون، وتطبيقُ الشاشة الرئيسيّة
 * في آيفون، وتطبيقُ أندرويد بـWebView ‏١٤٠+ (يُمرّر Capacitor الحوافَّ) — يرسم `#taki-band` (في `index.html`، ونمطُه في
 * `styles.css`) لوحاً بارتفاع `--taki-safe-top` فوق كلّ شيء، كي لا يمرّ المحتوى
 * تحت الساعة وأيقوناتها البيضاء. وارتفاعُه صفرٌ حيث لا شريطَ فوق الصفحة.
 *
 * وما يرسمه اللوحُ تقرّره «مطالبةٌ» من الشاشة المعروضة:
 *   • `surface` — سطحٌ ملوَّنٌ في أعلى الصفحة (رأسٌ متدرّج): يرسم اللوحُ **طلاءَ
 *     السطح نفسَه** — يُقرأ من نمطه المحسوب — بمقاس صندوقه وفي موضعه لحظةً
 *     بلحظة، فشريحتُه هي شريحةُ الرأس التي تحته بكسلاً ببكسل، ولا حدَّ بينهما.
 *     وحين يبتعد الرأسُ بالتمرير يبقى لونُ اللوح الافتراضيّ.
 *   • `page` — رأسٌ بلون البطاقة: يتبعه اللوحُ **ليلاً وحده**. نهاراً يبقى
 *     داكناً، لأن أيقونات الشريط بيضاءُ دائماً (`black-translucent` في الويب،
 *     و`Style.Dark` في التطبيق) ولوحٌ أبيضُ تحتها يُخفيها.
 *   • `black` — طبقةٌ سوداءُ بملء الشاشة (عارضُ الصور · المحرّران · الكاميرا):
 *     يُرسم اللوحُ أسودَ فيمتدّ سوادُها تحت الشريط. ولا يُخفى: صورةٌ مكبَّرةٌ
 *     فاتحة أو بثُّ كاميرا ساطعٌ يمرّ تحت الساعة فلا تُقرأ أيقوناتُها البيضاء.
 * وبلا مطالبة: لونُ الشريط نهاراً (`--taki-statusbar-bg`) ولونُ الصفحة ليلاً.
 *
 * 🔴 لماذا مطالبةٌ لا لونٌ واحد: كان اللوحُ يرسم `--header-gradient` بمقاسٍ
 *    مخمَّن (١٨٠ بكسل إلّا حيث يُقاس الرأس) فوق كلّ شاشة — فظهر حدٌّ فوق رأس
 *    «حجوزاتي» (تدرّجُه من `--primary` لا `--header-gradient`) وفوق رأس الموسم
 *    وشاشة الدخول، وشريحةٌ رماديّةٌ فوق عارض الصور الأسود، وشريحةٌ أفتحُ من
 *    الصفحة ليلاً. (قِيس بالبكسل في مراجعة v17.30.)
 * 🪤 **الطلاءُ يُقرأ من العنصر لا من ثابتٍ يُنسخ**: `getComputedStyle` يُعيد
 *    التدرّجَ بعد حلّ متغيّراته في سياق العنصر نفسِه — فلا نسختان تنحرفان، ولا
 *    متغيّرٌ يُعرَّف على حاويةٍ وسيطة يُحَلّ خطأً في اللوح (وهو ابنُ `body`).
 *    ويُعاد قراءتُه حين يتبدّل الثيمُ أو الموسم أو نمطُ العنصر.
 * 🪤 **وعنصرٌ مستقلٌّ لا `body::before`**: موضعُ الشريحة يتغيّر مع كلّ إطار
 *    تمرير حين يبتعد رأسٌ غيرُ لاصق، ومتغيّرٌ يُكتب على `body` أو `<html>` يُعيد
 *    حسابَ أنماط الصفحة كلّها في كلّ إطار. على عنصرٍ واحدٍ صغير: لا شيء غيرُه.
 * 🪤 والطبقاتُ (`overlay`) تعلو الصفحات مهما تأخّرت مطالبةُ الصفحة: رأسٌ يُعاد
 *    تركيبُه تحت عارضٍ مفتوح لا يُظهر اللوحَ فوق العارض.
 */
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

export const BAND_ID = 'taki-band';
/** متغيّرٌ على اللوح وحده: لونُ رأسِ `page` (يستعمله نمطُ الليل في `styles.css`). */
export const BAND_PAGE_VAR = '--taki-band-page';

export type BandLayer = 'page' | 'overlay';
export type BandKind = 'surface' | 'page' | 'black';

interface Claim {
    seq: number;
    layer: number;           // 0 صفحة · 1 طبقة
    kind: BandKind;
    el: HTMLElement | null;  // null لـ black
}

const claims: Claim[] = [];
let seq = 0;

const hasDom = (): boolean => typeof document !== 'undefined' && typeof window !== 'undefined';

const bandEl = (): HTMLElement | null => {
    if (!hasDom()) return null;
    const found = document.getElementById(BAND_ID);
    if (found) return found;
    // 🪤 شبكةُ أمان: `index.html` يحمل اللوح (فيُرسم قبل تحميل الحزمة)، و
    //    `check-safe-top.js` يحرسه. فإن غاب لم تسقط المطالبات بصمت.
    if (!document.body) return null;
    const el = document.createElement('div');
    el.id = BAND_ID;
    el.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(el, document.body.firstChild);
    return el;
};

const winner = (): Claim | null => {
    let best: Claim | null = null;
    for (const c of claims) {
        if (!best || c.layer > best.layer || (c.layer === best.layer && c.seq > best.seq)) best = c;
    }
    return best;
};

/** عددُ طبقات خلفيّةٍ محسوبة (فواصلُ المستوى الأعلى خارج الأقواس). */
export const backgroundLayerCount = (image: string): number => {
    let depth = 0;
    let n = 1;
    for (const ch of image) {
        if (ch === '(') depth++;
        else if (ch === ')') depth = Math.max(0, depth - 1);
        else if (ch === ',' && depth === 0) n++;
    }
    return n;
};

const TRANSPARENT = /^(transparent|rgba\([^)]*,\s*0(\.0+)?\))$/i;

/**
 * لونٌ معتم؟ (`rgb(...)` أو `rgba(..., 1)`). لونُ `page` يملأ اللوحَ وحده،
 * ولونٌ شفّافٌ هناك يُظهر ما يمرّ تحت الساعة — فيُترك الافتراضيّ.
 */
export const isOpaqueColor = (color: string): boolean => {
    const c = color.trim().toLowerCase();
    if (!c || TRANSPARENT.test(c)) return false;
    const m = c.match(/^rgba\(([^)]*)\)$/);
    if (!m) return /^rgb\(/.test(c) || /^#[0-9a-f]{3}([0-9a-f]{3})?$/.test(c);
    const parts = m[1].split(',').map(s => s.trim());
    const a = Number(parts[3]);
    return parts.length === 4 && Number.isFinite(a) && a >= 1;
};

/**
 * طلاءُ السطح كما يرسمه المتصفّح: الصورةُ (تدرّجاتٌ) ثمّ لونُ الخلفيّة طبقةً
 * أخيرة — فتدرّجٌ شفّافُ الأطراف يُرى فوق لونه كما في العنصر.
 * 🪤 `url(...)` يُرفض: صورةٌ بمقاسٍ أو موضعٍ غير افتراضيّ لا تُطابَق بموضع
 *    الصندوق وحده — فسطحٌ يحملها يُرسم لونُه وحده (يحرسه `scripts/test-status-band.js`).
 */
export const surfacePaint = (image: string, color: string): string => {
    const layers: string[] = [];
    if (image && image !== 'none' && !/url\(/i.test(image)) layers.push(image);
    if (color && !TRANSPARENT.test(color.trim())) layers.push(`linear-gradient(${color}, ${color})`);
    return layers.join(', ');
};

// ── التتبّع: سطحٌ واحدٌ في كلّ لحظة ───────────────────────────────────────
let tracked: HTMLElement | null = null;
let trackedKind: BandKind | null = null;
let ro: ResizeObserver | null = null;
let mo: MutationObserver | null = null;
let raf = 0;
let paintDirty = true;
let lastGeom = '';

const schedule = (): void => {
    if (!raf && hasDom()) raf = window.requestAnimationFrame(() => { raf = 0; measure(); });
};
const repaint = (): void => { paintDirty = true; schedule(); };

const px = (v: number): string => `${Math.round(v * 100) / 100}px`;

function measure(): void {
    const band = bandEl();
    const el = tracked;
    if (!band || !el || !el.isConnected) return;
    const cs = window.getComputedStyle(el);
    if (trackedKind === 'page') {
        if (paintDirty) {
            paintDirty = false;
            if (isOpaqueColor(cs.backgroundColor)) band.style.setProperty(BAND_PAGE_VAR, cs.backgroundColor);
            else band.style.removeProperty(BAND_PAGE_VAR);
        }
        return;
    }
    // surface
    if (paintDirty) {
        paintDirty = false;
        const paint = surfacePaint(cs.backgroundImage, cs.backgroundColor);
        band.style.backgroundImage = paint || 'none';
        lastGeom = '';
    }
    const r = el.getBoundingClientRect();
    const bl = parseFloat(cs.borderLeftWidth) || 0;
    const bt = parseFloat(cs.borderTopWidth) || 0;
    const br = parseFloat(cs.borderRightWidth) || 0;
    const bb = parseFloat(cs.borderBottomWidth) || 0;
    // صندوقُ الحشو هو مساحةُ تموضع الخلفيّة الافتراضيّة (`background-origin`).
    const size = `${px(Math.max(0, r.width - bl - br))} ${px(Math.max(0, r.height - bt - bb))}`;
    const pos = `${px(r.left + bl)} ${px(r.top + bt)}`;
    const geom = `${pos}|${size}`;
    if (geom === lastGeom) return;
    lastGeom = geom;
    const n = backgroundLayerCount(band.style.backgroundImage || 'none');
    band.style.backgroundSize = Array(n).fill(size).join(', ');
    band.style.backgroundPosition = Array(n).fill(pos).join(', ');
}

const ON_WINDOW: Array<[string, AddEventListenerOptions]> = [
    ['scroll', { capture: true, passive: true }],
    ['resize', { passive: true }],
    ['transitionend', { capture: true, passive: true }],
    ['animationend', { capture: true, passive: true }],
];

function stopTracking(): void {
    if (!tracked) return;
    ro?.disconnect(); ro = null;
    mo?.disconnect(); mo = null;
    if (raf) { window.cancelAnimationFrame(raf); raf = 0; }
    for (const [type, opts] of ON_WINDOW) window.removeEventListener(type, schedule, opts);
    tracked = null;
    trackedKind = null;
    lastGeom = '';
}

function startTracking(el: HTMLElement, kind: BandKind): void {
    if (tracked === el && trackedKind === kind) return;
    stopTracking();
    tracked = el;
    trackedKind = kind;
    paintDirty = true;
    try {
        ro = new ResizeObserver(schedule);
        ro.observe(el, { box: 'border-box' });
    } catch { ro = null; /* بلا مراقب: التمريرُ وتغيّرُ المقاس يكفيان */ }
    try {
        // الثيمُ (`class`) والموسم (`data-season`) ومتغيّراتُ الجذر (`style`)، ونمطُ
        // العنصر نفسِه (عرضُ الموسم يتبدّل بلا تبديل عنصر).
        mo = new MutationObserver(repaint);
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-season', 'style'] });
        mo.observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
    } catch { mo = null; }
    if (kind === 'surface') {
        for (const [type, opts] of ON_WINDOW) window.addEventListener(type, schedule, opts);
    }
}

function apply(): void {
    const band = bandEl();
    if (!band) return;
    const w = winner();
    if (w) band.setAttribute('data-mode', w.kind);
    else band.removeAttribute('data-mode');
    if (!w || w.kind !== 'page') band.style.removeProperty(BAND_PAGE_VAR);
    // نمطٌ مضمَّنٌ لا قاعدة: يعلو قاعدةَ الليل (`html.dark-mode #taki-band`) بلا سباقِ تحديد.
    band.style.backgroundColor = w && w.kind === 'black' ? '#000' : '';
    if (!w || w.kind !== 'surface') {
        band.style.backgroundImage = '';
        band.style.backgroundSize = '';
        band.style.backgroundPosition = '';
    }
    if (w && w.el && (w.kind === 'surface' || w.kind === 'page')) {
        startTracking(w.el, w.kind);
        // قياسٌ فوريّ: المطالبةُ تُقدَّم أثناء الالتزام وقبل الرسم، فلا إطارَ
        // يُرسم فيه اللوحُ بطلاء الشاشة السابقة.
        paintDirty = true;
        lastGeom = '';
        measure();
    } else {
        stopTracking();
    }
}

/**
 * يطالب باللوح ويُعيد دالّةَ التخلّي (آمنةُ التكرار). للطبقات المبنيّة بلا رياكت
 * (نافذةُ الطباعة) — والمكوّناتُ تستعمل الخطّافات أدناه.
 */
export function claimBand(kind: BandKind, el: HTMLElement | null, layer: BandLayer = 'page'): () => void {
    if ((kind === 'surface' || kind === 'page') && !el) return () => {};
    const c: Claim = { seq: ++seq, layer: layer === 'overlay' ? 1 : 0, kind, el };
    claims.push(c);
    apply();
    return () => {
        const i = claims.indexOf(c);
        if (i < 0) return;   // تخلٍّ ثانٍ: لا شيء — و`splice(-1, 1)` كان سيحذف آخرَ مطالبةٍ لغيره
        claims.splice(i, 1);
        apply();
    };
}

/** للفحوص: ما يرسمه اللوحُ الآن. */
export const bandState = (): { kind: BandKind | null; layer: BandLayer | null; claims: number } => {
    const w = winner();
    return { kind: w?.kind ?? null, layer: w ? (w.layer ? 'overlay' : 'page') : null, claims: claims.length };
};

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const useElementClaim = (kind: 'surface' | 'page', layer: BandLayer): ((el: HTMLElement | null) => void) => {
    const release = useRef<(() => void) | null>(null);
    return useCallback((el: HTMLElement | null) => {
        release.current?.();
        release.current = el ? claimBand(kind, el, layer) : null;
    }, [kind, layer]);
};

/**
 * `ref` يوضع على الرأس الملوَّن في أعلى الشاشة: يرسم اللوحُ طلاءَه.
 * 🪤 `ref` بدالّة لا أثر: الدالّةُ تُنادى حين يُركَّب العنصرُ نفسُه وحين يزول —
 *    وقبل الرسم — حتى لو ظهر الرأسُ بعد شاشة انتظار.
 */
export const useBandSurface = (layer: BandLayer = 'page'): ((el: HTMLElement | null) => void) =>
    useElementClaim('surface', layer);

/** `ref` لرأسٍ بلون البطاقة: يتبعه اللوحُ ليلاً وحده. */
export const useBandPage = (): ((el: HTMLElement | null) => void) => useElementClaim('page', 'page');

/** طبقةٌ سوداءُ بملء الشاشة ما دامت `active`: يُرسم اللوحُ أسود. */
export const useBandBlack = (active = true): void => {
    useIsoLayoutEffect(() => (active ? claimBand('black', null, 'overlay') : undefined), [active]);
};

/** يدمج `ref`ين بدالّةٍ ثابتة (رأسٌ يقيس ارتفاعَه ويطالب باللوح معاً). */
export const useMergedRef = <T,>(
    a: (el: T | null) => void,
    b: (el: T | null) => void,
): ((el: T | null) => void) => useCallback((el: T | null) => { a(el); b(el); }, [a, b]);
