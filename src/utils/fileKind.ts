/**
 * نوعُ الملفّ من أوّل بايتاته، لا من اسمه ولا ممّا يقوله المتصفّح (v17.55).
 *
 * 🪤 المتصفّحُ يترك النوعَ فارغاً لما لا يعرف امتدادَه، فكان ملفٌّ بلا نوعٍ يمرّ من كلّ فحصٍ ويُخزَّن باسم صورة: صورةُ آيفون خامٌ،
 *    أو صفحةُ ويب سُمّيت `.jpg` — ثمّ يفتحها المراجعُ مربّعاً مكسوراً (وقع بالدوالّ نفسِها).
 */
export type FileKind = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';

const ascii = (b: Uint8Array, from: number, text: string) => [...text].every((c, i) => b[from + i] === c.charCodeAt(0));

export const fileKind = async (file: Blob): Promise<FileKind | null> => {
    const b = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
    if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
    if (b[0] === 0x89 && ascii(b, 1, 'PNG')) return 'image/png';
    if (ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP')) return 'image/webp';
    // ملفّاتُ PDF السليمةُ قد يسبق رأسَها ما ليس منها (علامةُ ترميزٍ أو سطر): القارئُ يقبله في أوّل كيلوبايت.
    for (let i = 0; i + 5 <= b.length; i++) if (ascii(b, i, '%PDF-')) return 'application/pdf';
    return null;
};

/** ما يقوله رأسُ الصورة عنها بلا فكّها. 🪤 ملفٌّ من خمسين كيلوبايتاً قد يُفكّ إلى غيغابايت، والمتحرّكةُ يُقرأ منها غيرُ ما يُرى. */
export interface PictureFacts { w: number; h: number; moving: boolean }
export const pictureFacts = async (file: Blob): Promise<PictureFacts | null> => {
    const kind = await fileKind(file), b = new Uint8Array(await file.arrayBuffer()), v = new DataView(b.buffer);
    try {
        if (kind === 'image/png') {
            let moving = false;
            for (let at = 8; at + 8 <= b.length && !ascii(b, at + 4, 'IDAT'); at += 12 + v.getUint32(at)) moving ||= ascii(b, at + 4, 'acTL');
            return { w: v.getUint32(16), h: v.getUint32(20), moving };
        }
        if (kind === 'image/webp') {
            const three = (at: number) => v.getUint16(at, true) + (v.getUint8(at + 2) << 16);
            if (ascii(b, 12, 'VP8X')) return { w: 1 + three(24), h: 1 + three(27), moving: (b[20] & 2) > 0 };
            if (ascii(b, 12, 'VP8L')) { const n = v.getUint32(21, true); return { w: 1 + (n & 0x3FFF), h: 1 + ((n >>> 14) & 0x3FFF), moving: false }; }
            return { w: v.getUint16(26, true) & 0x3FFF, h: v.getUint16(28, true) & 0x3FFF, moving: false };
        }
        if (kind === 'image/jpeg') for (let at = 2; at + 9 <= b.length;) {
            const mark = b[at + 1];
            if (b[at] !== 0xFF || mark === 0xFF) { at++; continue; }
            if (mark >= 0xC0 && mark <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(mark)) return { w: v.getUint16(at + 7), h: v.getUint16(at + 5), moving: false };
            at += mark === 0x01 || (mark >= 0xD0 && mark <= 0xD8) ? 2 : 2 + v.getUint16(at + 2);
        }
    } catch { /* رأسٌ مقطوع */ }
    return null;
};
