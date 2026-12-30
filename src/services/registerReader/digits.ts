import type { Box, Grey } from './picture';

/**
 * قارئُ الأرقام المنفصلة (0-9 و٠-٩) بلا محرّك قراءة (v17.55).
 *
 * تُقطَّع القصاصةُ إلى أشكالٍ متّصلة، ويُردّ كلُّ شكلٍ إلى ستّ عشرة نقطةً في مثلها، وتسمّيه شبكةٌ صغيرةٌ (`digits.bin`).
 * 🪤 لماذا شبكةٌ خاصّة؟ محرّكُ القراءة لا يعرف الأرقامَ العربيّة إطلاقاً (صفرٌ من ثلاثةٍ وعشرين رقماً)، وهي قرأت اثنين وسبعين من ثلاثةٍ وسبعين.
 */
const N = 16, INPUTS = N * N + 4, OUTPUTS = 20;

/** شكلٌ متّصلٌ من الحبر، و`n` عددُ نقاطه. */
export interface Shape extends Box { n: number }
interface Glyph extends Shape { lo: number; hi: number }
interface Line { y: number; h: number }
export interface DigitNet { hidden: number; w1: Float32Array; w2: Float32Array; b1: Float32Array; b2: Float32Array }
export interface DigitRun {
    value: string;
    /** ثقةُ أضعف رقمٍ فيه (من صفرٍ إلى واحد). */
    weakest: number;
    /** جيرانُه أرقامٌ أيضاً: قطعةٌ من رقمٍ أطول. */
    longer: boolean;
    sum: number;
}

/** الأشكالُ المتّصلةُ التي أغمقُ من `threshold`. */
export const shapesOf = ({ g, w, h }: Grey, threshold: number): Shape[] => {
    const seen = new Uint8Array(w * h), stack: number[] = [], out: Shape[] = [];
    for (let start = 0; start < g.length; start++) {
        if (seen[start] || g[start] >= threshold) continue;
        let x0 = w, x1 = 0, y0 = h, y1 = 0, n = 0;
        stack.push(start);
        seen[start] = 1;
        while (stack.length) {
            const p = stack.pop()!, x = p % w, y = (p / w) | 0;
            n++;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
            for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
                const u = x + i, v = y + j;
                if (u < 0 || v < 0 || u >= w || v >= h) continue;
                const q = v * w + u;
                if (!seen[q] && g[q] < threshold) { seen[q] = 1; stack.push(q); }
            }
        }
        out.push({ x0, x1: x1 + 1, y0, y1: y1 + 1, n });
    }
    return out;
};

const width = (b: Box) => b.x1 - b.x0;
const height = (b: Box) => b.y1 - b.y0;

/** أشكالُ سطرٍ واحدٍ من اليسار، بلا نقاطٍ شاردةٍ ولا خطوطٍ طويلة. وما تراكب عموديّاً شكلٌ واحد. */
const segment = (im: Grey, level: number): Glyph[] => {
    const hist = new Uint32Array(256);
    for (const v of im.g) hist[v]++;
    let lo = 0, hi = 255;
    for (let n = hist[0]; lo < 255 && n < im.g.length * 0.01; n += hist[lo]) lo++;
    for (let n = hist[255]; hi > 0 && n < im.g.length * 0.5; n += hist[hi]) hi--;
    if (hi - lo < 40) return [];
    const all = shapesOf(im, lo + (hi - lo) * level).filter((s) => width(s) < im.w * 0.4);
    if (!all.length) return [];
    const tall = Math.max(...all.filter((s) => s.y0 > 0 && s.y1 < im.h).map(height), 0);
    const kept = all.filter((s) => s.n >= Math.max(3, tall * tall * 0.008) && height(s) <= tall * 1.05).sort((p, q) => p.x0 - q.x0);
    const out: Shape[] = [];
    for (const s of kept) {
        const last = out[out.length - 1];
        if (last && Math.min(last.x1, s.x1) - Math.max(last.x0, s.x0) > 0.5 * Math.min(width(last), width(s))) {
            last.x0 = Math.min(last.x0, s.x0); last.x1 = Math.max(last.x1, s.x1);
            last.y0 = Math.min(last.y0, s.y0); last.y1 = Math.max(last.y1, s.y1);
            last.n += s.n;
        } else out.push({ ...s });
    }
    return out.map((s) => ({ ...s, lo, hi }));
};

const lineOf = (c: Box[]): Line => {
    const y0 = Math.min(...c.map((s) => s.y0)), y1 = Math.max(...c.map((s) => s.y1));
    return { y: y0, h: Math.max(1, y1 - y0) };
};

/** الشكلُ أرقاماً من ٠ إلى ٢٥٥: صورةٌ تحفظ نسبتَه، ثمّ مقاسُه وموضعُه من السطر (به تتميّز النقطةُ من الدائرة). */
const feature = (im: Grey, s: Glyph, line: Line): Uint8Array => {
    const f = new Uint8Array(INPUTS), W = width(s), H = height(s), k = Math.max(W, H) / N;
    const ox = (N - W / k) / 2, oy = (N - H / k) / 2, r = 255 / Math.max(1, s.hi - s.lo);
    const at = (a: number, b: number) => im.g[Math.min(im.h - 1, Math.max(0, b)) * im.w + Math.min(im.w - 1, Math.max(0, a))];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        let sum = 0;
        for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
            const u = s.x0 + (x + (i + 0.5) / 3 - ox) * k - 0.5, v = s.y0 + (y + (j + 0.5) / 3 - oy) * k - 0.5;
            if (u < s.x0 - 1 || v < s.y0 - 1 || u > s.x1 || v > s.y1) continue;
            const u0 = Math.floor(u), v0 = Math.floor(v), du = u - u0, dv = v - v0;
            const p = (at(u0, v0) * (1 - du) + at(u0 + 1, v0) * du) * (1 - dv) + (at(u0, v0 + 1) * (1 - du) + at(u0 + 1, v0 + 1) * du) * dv;
            sum += Math.min(255, Math.max(0, (s.hi - p) * r));
        }
        f[y * N + x] = sum / 9;
    }
    const clip = (v: number) => Math.min(255, Math.max(0, Math.round(v * 255)));
    f[N * N] = clip(H / line.h);
    f[N * N + 1] = clip(W / line.h);
    f[N * N + 2] = clip(((s.y0 + s.y1) / 2 - line.y) / line.h);
    f[N * N + 3] = clip(s.n / (W * H));
    return f;
};

/** أوزانُ الشبكة كما كتبها التدريب: عددُ الوسطى، ثمّ مقياسان، ثمّ أوزانٌ في بايتٍ لكلٍّ منها. */
export const parseNet = (file: ArrayBuffer): DigitNet => {
    const b = new DataView(file), hidden = b.getUint16(0, true);
    let at = 12;
    if (file.byteLength !== at + INPUTS * hidden + hidden * OUTPUTS + (hidden + OUTPUTS) * 4) throw new Error('DIGITS_FILE');
    const bytes = (n: number, scale: number) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = b.getInt8(at++) * scale; return a; };
    const floats = (n: number) => { const a = new Float32Array(n); for (let i = 0; i < n; i++, at += 4) a[i] = b.getFloat32(at, true); return a; };
    const w1 = bytes(INPUTS * hidden, b.getFloat32(4, true)), w2 = bytes(hidden * OUTPUTS, b.getFloat32(8, true));
    return { hidden, w1, w2, b1: floats(hidden), b2: floats(OUTPUTS) };
};

/** احتمالُ كلّ رقم: عشرةٌ غربيّةٌ ثمّ عشرةٌ عربيّة. */
const classify = (f: Uint8Array, { hidden, w1, w2, b1, b2 }: DigitNet): Float32Array => {
    const h = new Float32Array(hidden), z = new Float32Array(OUTPUTS);
    for (let j = 0; j < hidden; j++) {
        let s = b1[j];
        for (let i = 0; i < INPUTS; i++) s += (f[i] / 255) * w1[i * hidden + j];
        h[j] = s > 0 ? s : 0;
    }
    let most = -1e9, total = 0;
    for (let c = 0; c < OUTPUTS; c++) {
        let s = b2[c];
        for (let j = 0; j < hidden; j++) s += h[j] * w2[j * OUTPUTS + c];
        z[c] = s;
        if (s > most) most = s;
    }
    for (let c = 0; c < OUTPUTS; c++) total += z[c] = Math.exp(z[c] - most);
    for (let c = 0; c < OUTPUTS; c++) z[c] /= total;
    return z;
};

/** الضبابُ يلصق الأرقامَ ببعضها: يُقصّ أعرضُ الأشكال عند أنحف عمودٍ فيه حتى يصير العددُ `want`. */
const unglue = (im: Grey, c: Glyph[], want: number, level: number): Glyph[] | null => {
    if (!c.length || c.length >= want || c.length < want * 0.4) return null;
    const { lo, hi } = c[0], unit = (c[c.length - 1].x1 - c[0].x0) / want;
    const parts = c.map((s) => 1 + Math.max(0, Math.round(width(s) / unit) - 1));
    const share = (i: number) => width(c[i]) / parts[i];
    let sum = parts.reduce((x, y) => x + y, 0);
    for (; sum < want; sum++) {
        let b = 0;
        c.forEach((_, i) => { if (share(i) > share(b)) b = i; });
        parts[b]++;
    }
    for (; sum > want; sum--) {
        let b = -1;
        c.forEach((_, i) => { if (parts[i] > 1 && (b < 0 || share(i) < share(b))) b = i; });
        if (b < 0) return null;
        parts[b]--;
    }
    const threshold = lo + (hi - lo) * Math.min(0.75, level + 0.2), out: Glyph[] = [];
    c.forEach((s, i) => {
        const W = width(s), cuts = [s.x0];
        for (let k = 1; k < parts[i]; k++) {
            const at = s.x0 + (W * k) / parts[i], r = (W / parts[i]) * 0.3;
            let bx = Math.round(at), least = 1e9;
            for (let x = Math.ceil(at - r); x <= at + r; x++) {
                let ink = 0;
                for (let y = s.y0; y < s.y1; y++) ink += Math.max(0, hi - im.g[y * im.w + x]);
                ink *= 1 + 0.15 * Math.abs(x - at) / r;
                if (ink < least) { least = ink; bx = x; }
            }
            cuts.push(bx);
        }
        cuts.push(s.x1);
        for (let k = 0; k + 1 < cuts.length; k++) {
            let y0 = s.y1, y1 = s.y0, x0 = cuts[k + 1], x1 = cuts[k], n = 0;
            for (let y = s.y0; y < s.y1; y++) for (let x = cuts[k]; x < cuts[k + 1]; x++) {
                if (im.g[y * im.w + x] >= threshold) continue;
                n++;
                if (y < y0) y0 = y;
                if (y >= y1) y1 = y + 1;
                if (x < x0) x0 = x;
                if (x >= x1) x1 = x + 1;
            }
            if (n) out.push({ x0, x1, y0, y1, n, lo, hi });
        }
    });
    return out.length === want ? out : null;
};

/**
 * عشرةُ أرقامٍ أو لا شيء. 🪤 ويُقرأ الرقمُ كلُّه بنظامٍ واحد: الدائرةُ صفرٌ في الغربيّ وخمسةٌ في العربيّ.
 * `least`: يُترك الموضعُ عند أوّل شكلٍ ليس رقماً، فأكثرُ الصفحة حروف.
 */
export const readRun = (im: Grey, net: DigitNet, least = 0, want = 10): DigitRun | null => {
    let best: DigitRun | null = null;
    const score = (c: Glyph[], ends: (Glyph | undefined)[] = []) => {
        const line = lineOf(c), mid = c.map((s) => (s.x0 + s.x1) / 2), gap = mid.slice(1).map((m, i) => m - mid[i]);
        const usual = gap.slice().sort((p, q) => p - q)[gap.length >> 1];
        if (gap.some((g) => g > usual * 1.9)) return;
        const seen: Float32Array[] = [];
        for (const s of c) {
            const z = classify(feature(im, s, line), net);
            if (least && Math.max(...z) < least) return;
            seen.push(z);
        }
        /** رقمٌ يلاصق الطرفَ على البعد نفسِه. */
        const neighbour = (system: number) => ends.some((e, i) => {
            if (!e) return false;
            const at = (e.x0 + e.x1) / 2, far = i ? at - mid[mid.length - 1] : mid[0] - at;
            return far <= usual * 1.5 && Math.max(...classify(feature(im, e, line), net).slice(system, system + 10)) > 0.9;
        });
        for (const system of [0, 10]) {
            let value = '', weakest = 1, sum = 0;
            for (const z of seen) {
                let k = system;
                for (let i = system; i < system + 10; i++) if (z[i] > z[k]) k = i;
                value += k - system;
                weakest = Math.min(weakest, z[k]);
                sum += Math.log(z[k] + 1e-6);
            }
            if (!best || sum > best.sum) best = { value, sum, weakest, longer: neighbour(system) };
        }
    };
    const settled = () => (best as DigitRun | null) !== null && best!.weakest > 0.9;
    for (const level of [0.5, 0.4, 0.6, 0.3, 0.7]) {
        const all = segment(im, level);
        for (let a = 0; a + want <= all.length; a++) score(all.slice(a, a + want), [all[a - 1], all[a + want]]);
        if (settled()) return best;
    }
    for (const level of [0.3, 0.4, 0.5]) {
        const all = segment(im, level);
        for (const c of [all, all.slice(1), all.slice(0, -1)]) {
            const cut = unglue(im, c, want, level);
            if (cut) score(cut);
        }
    }
    return best;
};
