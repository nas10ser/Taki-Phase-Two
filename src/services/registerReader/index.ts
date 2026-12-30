import { blank, crop, decodePicture, enlarge, evenLight, greyOf, lightRows, paperOf, pictureUrl, pixels, slopeOf } from './picture';
import type { Box, Grey, Picture, Point } from './picture';
import { parseNet } from './digits';
import type { DigitNet } from './digits';
import { betterName, codeTarget, fieldsOf, findClaim, headingBand, headline, nameBand } from './certificate';
import type { Certificate, Claim, CodeTarget, Field } from './certificate';
import { findNumbers, recheck } from './numbers';
import type { ReadNumber } from './numbers';
import { cellsOf } from './cells';
import { roundName, unreadBeside } from './ink';
import { openEngine } from './engine';
import { DOWNLOAD, READER_FILES, within } from './files';
export { canRead } from './engine';

/**
 * قراءةُ صورة السجل على جهاز المراجع (v17.55): الرقمُ واسمُ المنشأة ومالكُها ورمزُ الورقة، لتُقارَن بما كتبه التاجر.
 *
 * خطوتان: `quickLook` رمزُ الورقة وأرقامُها بلا محرّك، تظهر أوّلاً وتعمل على كلّ جهاز. ثمّ `readNames` بمحرّك القراءة: الأسماءُ وشاهدٌ ثانٍ للأرقام.
 * فإن تعذّرت الثانيةُ بقيت الأولى على الشاشة.
 */
export interface Page {
    im: Grey;
    code: CodeTarget | null;
    /** لم يصل ملفُّ قراءة الرمز: لا يُقال «لا رمزَ في الصورة»، ولم تُعرف وقفةُ الورقة منه. */
    codeLost: boolean;
}
interface Code { target: CodeTarget; corners: Point[]; angle: number }

/** تتنفّس الشاشةُ بين عملين ثقيلين. */
const pause = () => new Promise<void>((r) => { setTimeout(r); });

const findCode = async (jsQR: typeof import('jsqr').default, pic: Picture): Promise<Code | null> => {
    for (const side of [900, 1600, 600]) {
        await pause();
        const k = Math.min(1, side / Math.max(pic.w, pic.h)), p = pixels(pic, k);
        const hit = jsQR(p.data, p.w, p.h, { inversionAttempts: 'dontInvert' });
        if (hit?.data) {
            const { topLeftCorner: a, topRightCorner: b, bottomRightCorner: c, bottomLeftCorner: d } = hit.location;
            return {
                target: codeTarget(hit.data), angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
                corners: [a, b, c, d].map(({ x, y }) => ({ x: x / k, y: y / k })),
            };
        }
        if (k === 1 && side >= 900) break;
    }
    return null;
};

/** يفتح الصورةَ ورقةً مستقيمةً مستوية الإضاءة، ومعها ما في رمزها. */
export const openPage = async (blob: Blob): Promise<Page> => {
    const pic = await decodePicture(blob);
    try {
        await pause();
        // 🪤 والحزمةُ التي تعذّر تنزيلُها مرّةً يحفظ المجمِّعُ تعذّرَها ما عاشت الصفحة: لا ينفع فيها إلّا تحديثُها
        const reader = await within(import('jsqr'), DOWNLOAD, 'QR_FILE').catch(() => null), code = reader && await findCode(reader.default, pic).catch(() => null);
        await pause();
        // ورقةٌ صُوّرت على جنبها أو مقلوبة: رمزُها يدلّ على وقفتها. ثمّ الميلُ اليسيرُ من سطورها.
        const turned = code ? Math.round(code.angle / 90) * 90 : 0;
        const small = greyOf(pixels(pic, Math.min(1, 900 / Math.max(pic.w, pic.h)), turned)), paper = paperOf(small), screen = paper.flat > 0.35;
        const angle = turned + (screen ? 0 : slopeOf(evenLight(small, paper)));
        await pause();
        const px = pixels(pic, Math.min(3, 2200 / Math.max(pic.w, pic.h)), Math.abs(angle) >= 0.5 ? angle : 0);
        let im = greyOf(px);
        await pause();
        if (!screen) im = evenLight(im, paperOf(im));
        if (code) {
            const at = code.corners.map((p) => px.map(p.x, p.y)), xs = at.map((p) => p.x), ys = at.map((p) => p.y);
            const edge = (Math.max(...xs) - Math.min(...xs)) * 0.08;
            blank(im, { x0: Math.min(...xs) - edge, x1: Math.max(...xs) + edge, y0: Math.min(...ys) - edge, y1: Math.max(...ys) + edge });
        }
        if (screen && lightRows(im)) im = evenLight(im, paperOf(im));
        return { im, code: code?.target ?? null, codeLost: !reader };
    } finally { pic.close(); }
};

let net: Promise<DigitNet> | null = null;
/** شبكةُ الأرقام تُجلب مرّةً. 🪤 وتعذّرُها لا يُحفظ: يُعاد السؤالُ مع الصورة التالية. */
const digitNet = (): Promise<DigitNet> => {
    net ??= (async () => {
        // 🪤 ما فاتت مهلتُه يُلغى طلبُه: المتصفّحُ يحبس السؤالَ التالي عن الملفّ نفسِه خلفه عشرين ثانية
        const line = new AbortController(), file = fetch(`${READER_FILES}/digits.bin`, { signal: line.signal }).then((res) => { if (!res.ok) throw new Error('DIGITS_FILE'); return res.arrayBuffer(); });
        return parseNet(await within(file, DOWNLOAD, 'DIGITS_FILE').catch((e) => { line.abort(); throw e; }));
    })().catch((e) => { net = null; throw e; });
    return net;
};

export const quickLook = async (page: Page, signal?: AbortSignal): Promise<ReadNumber[]> => findNumbers(page.im, await digitNet(), signal);

export interface Reading extends Certificate {
    /** `null`: لم تُنزَّل شبكةُ الأرقام. */
    numbers: ReadNumber[] | null;
    /** أقربُ ما في الصورة إلى الاسم الذي كتبه التاجر. */
    claim: Claim | null;
    /** وأقربُ ما فيها إلى اسم صاحب الحساب. */
    person: Claim | null;
}

/** القراءةُ الكاملة. المحرّكُ يُغلق بعدها، ومتى أُغلقت البطاقةُ قبلها (`signal`): ذاكرتُه تثقل على الجوّال. */
export const readNames = async (page: Page, typed: { name?: string | null; owner?: string | null }, signal?: AbortSignal): Promise<Reading> => {
    const engine = await openEngine(signal);
    try {
        const { im } = page, rows = cellsOf(await engine.read(im)), found = fieldsOf(rows);
        let again: typeof rows = [];
        // الاسمُ في الشهادة الجديدة عنوانٌ بلا تسمية، وقد يُسقط المحرّكُ سطرَه (أو قيمةَ خانته) ⇒ يُعاد شريطُه وحده.
        const band = !found.named ? headingBand(rows) : found.name ? null : nameBand(rows);
        if (band) {
            const box = { x0: 0, x1: im.w, ...band };
            const down = Math.max(0, Math.floor(band.y0));   // مواضعُ الشريط تُردّ إلى الورقة: بها يُعرف أهما سطرٌ واحد
            const lower = <T extends { y0: number; y1: number }>(b: T): T => ({ ...b, y0: b.y0 + down, y1: b.y1 + down });
            again = cellsOf((await engine.read(crop(im, box), true)).map((r) => ({ ...r, box: lower(r.box), words: r.words.map(lower) })));
            const title = found.named ? fieldsOf(again).name : headline(again);
            if (title) found.name = betterName(found.name, title);
        }
        // خربشةٌ قُرئت بلا ثقة ليست اسماً: لا تُعرض للمراجع كأنها في الورقة.
        for (const k of ['name', 'owner', 'manager'] as const) if (found[k] && found[k].conf < 35) found[k] = null;
        for (const field of [found.name, found.owner, found.manager]) if (field) field.torn ||= unreadBeside(im, rows, field);
        return { ...found, numbers: await digitNet().then((net) => recheck(im, rows, net), () => null), claim: findClaim([...rows, ...again], typed.name), person: findClaim(rows, typed.owner) };
    } finally { engine.close(); }
};

/** قصاصةُ الموضع مكبّرةً، للعين. */
export const cropUrl = (page: Page, box: Box, line = box.y1 - box.y0): string => pictureUrl(enlarge(crop(page.im, box), Math.min(3, Math.max(0.5, 75 / Math.max(1, line)))));
/** وموضعُ الاسم كلُّه: كلُّ سطوره، وما فوقها وما تحتها. و`tall` كم حرفاً ارتفاعُها: به تُعرض بحجمٍ يُقرأ، قصُر الاسمُ أو طال. */
export const nameShot = (page: Page, name: Field): { src: string; tall: number } => {
    const box = roundName(name, page.im.w, page.im.h);
    return { src: cropUrl(page, box, 1.8 * name.high), tall: (box.y1 - box.y0) / name.high };
};
