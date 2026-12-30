/**
 * صورةُ السجل ⇒ صفحةٌ رماديّةٌ مستقيمةٌ متساويةُ الإضاءة (v17.55). كلُّه على جهاز المراجع: لا يخرج من الصورة شيء.
 *
 * 🪤 التسويةُ والتعديلُ ينفعان معاً لا منفردين، والتحويلُ إلى أبيضَ وأسودَ صريحين يُضعف القراءة (قِيس على ستّين صورة).
 */

/** صورةٌ بدرجات الرماديّ: بايتٌ لكلّ نقطة، صفّاً صفّاً. */
export interface Grey { g: Uint8Array; w: number; h: number }
export interface Box { x0: number; y0: number; x1: number; y1: number }
export interface Point { x: number; y: number }
/** المستطيلُ الذي يحويها كلَّها. */
export const boxOf = (list: Box[]): Box => ({
    x0: Math.min(...list.map((b) => b.x0)), y0: Math.min(...list.map((b) => b.y0)),
    x1: Math.max(...list.map((b) => b.x1)), y1: Math.max(...list.map((b) => b.y1)),
});
export interface Picture { draw: CanvasImageSource; w: number; h: number; close: () => void }
interface Pixels { data: Uint8ClampedArray; w: number; h: number; map: (x: number, y: number) => Point }
/** سطوعُ الورق في كلّ مربّع، و`flat` نصيبُ أكثر سطوعٍ تكراراً: عالٍ في لقطة الشاشة، منخفضٌ في صورة الكاميرا. */
interface Paper { bg: Float32Array; nx: number; ny: number; t: number; flat: number }

/** يفكّ الصورةَ واقفةً كما التُقطت. ما لا يعرفه `createImageBitmap` يُجرَّب بوسم صورة. */
export const decodePicture = async (blob: Blob): Promise<Picture> => {
    try {
        const b = await createImageBitmap(blob, { imageOrientation: 'from-image' });
        return { draw: b, w: b.width, h: b.height, close: () => b.close() };
    } catch { /* الطريقُ الثاني */ }
    const url = URL.createObjectURL(blob);
    try {
        const img = await new Promise<HTMLImageElement>((ok, no) => {
            const e = new Image();
            e.onload = () => ok(e);
            e.onerror = () => no(new Error('DECODE_FAILED'));
            e.src = url;
        });
        return { draw: img, w: img.naturalWidth, h: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
    } catch (e) { URL.revokeObjectURL(url); throw e; }
};

/** يرسمها بمقاسٍ وميلٍ على ورقةٍ بيضاء. 🪤 تُفرَّغ اللوحةُ بعد القراءة: آيفون يعدّ ذاكرةَ اللوحات على الصفحة كلّها. */
export const pixels = (pic: Picture, scale: number, angle = 0): Pixels => {
    const a = (-angle * Math.PI) / 180, w0 = pic.w * scale, h0 = pic.h * scale;
    const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    const w = Math.max(1, Math.round(w0 * c + h0 * s)), h = Math.max(1, Math.round(w0 * s + h0 * c));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const x = canvas.getContext('2d', { willReadFrequently: true });
    if (!x) throw new Error('NO_CANVAS');
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
    x.translate(w / 2, h / 2); x.rotate(a);
    x.drawImage(pic.draw, -w0 / 2, -h0 / 2, w0, h0);
    const { data } = x.getImageData(0, 0, w, h);
    canvas.width = 0; canvas.height = 0;
    const ca = Math.cos(a), sa = Math.sin(a);
    return {
        data, w, h,
        map: (px, py) => {
            const u = px * scale - w0 / 2, v = py * scale - h0 / 2;
            return { x: u * ca - v * sa + w / 2, y: u * sa + v * ca + h / 2 };
        },
    };
};

export const greyOf = ({ data, w, h }: { data: Uint8ClampedArray; w: number; h: number }): Grey => {
    const g = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (data[j] * 77 + data[j + 1] * 151 + data[j + 2] * 28) >> 8;
    return { g, w, h };
};

/** سطوعُ الورق نفسِه في كلّ مربّع (المئينُ الخامس والثمانون): الحبرُ لا يخفضه. */
export const paperOf = ({ g, w, h }: Grey, tiles = 48): Paper => {
    const t = Math.max(8, Math.round(Math.max(w, h) / tiles)), nx = Math.ceil(w / t), ny = Math.ceil(h / t);
    const bg = new Float32Array(nx * ny), hist = new Uint32Array(256);
    for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
        hist.fill(0);
        let n = 0;
        for (let y = ty * t; y < Math.min(h, ty * t + t); y += 2) {
            for (let x = tx * t; x < Math.min(w, tx * t + t); x += 2) { hist[g[y * w + x]]++; n++; }
        }
        let v = 255;
        for (let left = n * 0.15 - hist[255]; v > 0 && left > 0; left -= hist[v]) v--;
        bg[ty * nx + tx] = v;
    }
    const count = new Map<number, number>();
    for (const v of bg) count.set(v, (count.get(v) || 0) + 1);
    return { bg, nx, ny, t, flat: Math.max(...count.values()) / bg.length };
};

/** يقسم كلَّ نقطةٍ على سطوع ورقها، فلا يبقى الظلُّ حبراً. */
export const evenLight = ({ g, w, h }: Grey, { bg, nx, ny, t }: Paper): Grey => {
    const soft = new Float32Array(bg.length), out = new Uint8Array(g.length);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
        let s = 0, n = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
            const u = x + i, v = y + j;
            if (u >= 0 && v >= 0 && u < nx && v < ny) { s += bg[v * nx + u]; n++; }
        }
        soft[y * nx + x] = Math.max(24, s / n);
    }
    for (let y = 0; y < h; y++) {
        const fy = Math.min(ny - 1, Math.max(0, (y + 0.5) / t - 0.5)), y0 = fy | 0, y1 = Math.min(ny - 1, y0 + 1), dy = fy - y0;
        for (let x = 0; x < w; x++) {
            const fx = Math.min(nx - 1, Math.max(0, (x + 0.5) / t - 0.5)), x0 = fx | 0, x1 = Math.min(nx - 1, x0 + 1), dx = fx - x0;
            const paper = (soft[y0 * nx + x0] * (1 - dx) + soft[y0 * nx + x1] * dx) * (1 - dy)
                + (soft[y1 * nx + x0] * (1 - dx) + soft[y1 * nx + x1] * dx) * dy;
            const q = (g[y * w + x] * 250) / paper;
            out[y * w + x] = q > 255 ? 255 : q;
        }
    }
    return { g: out, w, h };
};

/** ميلُ السطور بالدرجات. موجبٌ = الورقةُ مائلةٌ مع عقارب الساعة. يُقاس على نسخةٍ صغيرةٍ متساوية الإضاءة. */
export const slopeOf = ({ g, w, h }: Grey, max = 16): number => {
    const xs: number[] = [], ys: number[] = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const v = g[y * w + x];
        if (v < 150 && g[(y - 1) * w + x] - v + (g[(y + 1) * w + x] - v) > 30) { xs.push(x); ys.push(y); }
    }
    const step = Math.max(1, Math.floor(xs.length / 60000));
    /** كلّما اصطفّت السطورُ اشتدّ الفرقُ بين صفٍّ والذي يليه. */
    const score = (deg: number) => {
        const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), off = Math.ceil(w * Math.abs(s)) + 2;
        const row = new Float32Array(h + off * 2 + 4);
        for (let i = 0; i < xs.length; i += step) row[Math.round(ys[i] * c - xs[i] * s) + off]++;
        let q = 0;
        for (let i = 1; i < row.length; i++) { const d = row[i] - row[i - 1]; q += d * d; }
        return q;
    };
    let best = 0, top = -1;
    const look = (from: number, to: number, by: number) => {
        for (let d = from; d <= to; d += by) { const s = score(d); if (s > top) { top = s; best = d; } }
    };
    look(-max, max, 1);
    look(best - 0.75, best + 0.75, 0.25);
    return best;
};

export const crop = ({ g, w, h }: Grey, b: Box): Grey => {
    const x0 = Math.max(0, Math.floor(b.x0)), y0 = Math.max(0, Math.floor(b.y0));
    const W = Math.max(1, Math.min(w, Math.ceil(b.x1)) - x0), H = Math.max(1, Math.min(h, Math.ceil(b.y1)) - y0);
    const out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) out.set(g.subarray((y0 + y) * w + x0, (y0 + y) * w + x0 + W), y * W);
    return { g: out, w: W, h: H };
};

/** يكبّر القصاصةَ ويحيطها ببياض، لتبلغ الأرقامُ الارتفاعَ الذي تعلّمت عليه الشبكة. */
export const enlarge = ({ g, w, h }: Grey, k: number, pad = 12): Grey => {
    const W = Math.round(w * k), H = Math.round(h * k), PW = W + pad * 2, PH = H + pad * 2;
    const out = new Uint8Array(PW * PH).fill(255);
    for (let y = 0; y < H; y++) {
        const fy = Math.min(h - 1, Math.max(0, (y + 0.5) / k - 0.5)), y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), dy = fy - y0;
        for (let x = 0; x < W; x++) {
            const fx = Math.min(w - 1, Math.max(0, (x + 0.5) / k - 0.5)), x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), dx = fx - x0;
            out[(y + pad) * PW + x + pad] = (g[y0 * w + x0] * (1 - dx) + g[y0 * w + x1] * dx) * (1 - dy)
                + (g[y1 * w + x0] * (1 - dx) + g[y1 * w + x1] * dx) * dy;
        }
    }
    return { g: out, w: PW, h: PH };
};

/** يبيّض مربّعاً: رمزُ الاستجابة يقف بجوار الاسم التجاريّ فيُسقط محرّكُ القراءة سطرَه (قِيس). */
export const blank = (im: Grey, b: Box): void => {
    const x0 = Math.max(0, Math.floor(b.x0)), x1 = Math.min(im.w, Math.ceil(b.x1));
    for (let y = Math.max(0, Math.floor(b.y0)); y < Math.min(im.h, b.y1); y++) im.g.fill(255, y * im.w + x0, y * im.w + x1);
};

/**
 * يقلب الأشرطةَ الداكنة (رأسُ صفحةٍ ملوّن في جوّال) فيصير النصُّ كلُّه داكناً على فاتح، ويعيد هل قلب شيئاً.
 * 🪤 شريطٌ كاملٌ لا صفٌّ واحد: على قاعدة الحروف العربيّة صفٌّ أكثرُه فاتح، فلو تُرك وحده لرُسم خطٌّ أسودُ في الاسم (قِيس).
 */
export const lightRows = ({ g, w, h }: Grey): boolean => {
    const step = Math.max(1, w >> 8), least = Math.round(h * 0.03), dark = new Uint8Array(h);
    for (let y = 0; y < h; y++) {
        let d = 0, all = 0;
        for (let x = 0; x < w; x += step) { all++; if (g[y * w + x] < 128) d++; }
        dark[y] = d > all * 0.6 ? 1 : 0;
    }
    const close = (v: 0 | 1, edge: boolean) => {
        for (let y = 0; y < h;) {
            let e = y;
            while (e < h && dark[e] === dark[y]) e++;
            if (dark[y] === v && e - y < least && (edge || (y > 0 && e < h))) dark.fill(1 - v, y, e);
            y = e;
        }
    };
    close(0, false);
    close(1, true);
    let turned = false;
    for (let y = 0; y < h; y++) if (dark[y]) { turned = true; for (let i = y * w; i < (y + 1) * w; i++) g[i] = 255 - g[i]; }
    return turned;
};

/** القصاصةُ رابطَ صورةٍ للشاشة: المراجعُ يقارن بعينه ولو عجزت القراءة. */
export const pictureUrl = ({ g, w, h }: Grey): string => {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const x = canvas.getContext('2d');
    if (!x) return '';
    const d = x.createImageData(w, h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) { d.data[j] = d.data[j + 1] = d.data[j + 2] = g[i]; d.data[j + 3] = 255; }
    x.putImageData(d, 0, 0);
    const url = canvas.toDataURL('image/png');
    canvas.width = 0; canvas.height = 0;
    return url;
};
