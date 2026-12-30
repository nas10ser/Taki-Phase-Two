import { shapesOf } from './digits';
import type { Field, Row } from './certificate';
import { crop } from './picture';
import type { Box, Grey } from './picture';

/** سطوعُ الورق في القصاصة: ما يفوقه ثُلثُها. */
const paperIn = (im: Grey): number => {
    const count = new Uint32Array(256);
    for (const v of im.g) count[v]++;
    let level = 255, left = im.g.length * 0.3 - count[255];
    while (level > 0 && left > 0) left -= count[--level];
    return level;
};

/** موضعُ الاسم وما فوقه وما تحته بسطرٍ ونصف: تراه العينُ كاملاً، وفيه يُبحث عمّا فات المحرّك. */
export const roundName = (name: Field, w: number, h: number): Box => {
    const { box, high } = name;
    return { x0: Math.max(0, box.x0 - 2 * high), x1: Math.min(w, box.x1 + high), y0: Math.max(0, box.y0 - 2.4 * high), y1: Math.min(h, box.y1 + 2.4 * high) };
};

/**
 * أبقيت فوق الاسم أو تحته كتابةٌ لم تُقرأ؟ 🪤 المحرّكُ يُسقط سطراً كاملاً ولا يقول: قُرئ سطرٌ من اسمٍ في سطرين فقيل «الاسم نفسه» لمن كتب نصفَه.
 * يُنظر بين الاسم وأقرب صفٍّ مقروء، عن أشكالٍ بحجم حروفه. وقِيس على ٢٥٢ صورة، وعليها معتمةً إلى النصف: كشف كلَّ سطرٍ أُسقط، ولم يُنذر في اسمٍ قُرئ كاملاً.
 */
export const unreadBeside = (im: Grey, rows: Row[], name: Field): boolean => {
    const { box, high } = name, area = roundName(name, im.w, im.h);
    // وما قُرئ في عمودٍ آخر لا يقول عمّا تحته شيئاً
    const known = rows.filter((r) => r.conf >= 35 && r.box.x0 < area.x1 && r.box.x1 > area.x0 && Math.min(r.box.y1, box.y1) - Math.max(r.box.y0, box.y0) <= (r.box.y1 - r.box.y0) / 2);
    const below = Math.min(area.y1, ...known.filter((r) => r.box.y0 >= box.y1 - high * 0.4).map((r) => r.box.y0));
    const above = Math.max(area.y0, ...known.filter((r) => r.box.y1 <= box.y0 + high * 0.4).map((r) => r.box.y1));
    return [[box.y1 + 1, below], [above, box.y0 - 1]].some(([y0, y1], over) => {
        if (y1 - y0 < high * 0.5) return false;
        const part = crop(im, { ...area, y0, y1 }), paper = paperIn(part);
        const letters = shapesOf(part, paper * 0.72).filter((s) => {
            const w = s.x1 - s.x0, h = s.y1 - s.y0;
            if (h < high * 0.3 || h > high * 1.6 || w > high * 9 || s.y0 === 0 || s.y1 >= part.h) return false;
            // وما بدأ أبعدَ من ذلك ليس سطراً من الاسم
            if ((over ? part.h - s.y1 : s.y0) > high * 1.5) return false;
            // شارةٌ ملوّنةٌ («نشط») مستطيلٌ ممتلئ، والكلمةُ خطوط
            return w < high * 1.2 || s.n < w * h * 0.7;
        });
        return letters.reduce((sum, s) => sum + s.x1 - s.x0, 0) >= high * 1.1;
    });
};
