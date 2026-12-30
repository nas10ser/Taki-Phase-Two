import { digitsOf, fieldAt, tokensOf } from './certificate';
import type { Row, Word } from './certificate';
import { boxOf } from './picture';

/**
 * خاناتُ الورقة (v17.55). المحرّكُ يقرأ السطرَ من حافّةٍ إلى حافّة، وفي السطر خانتان لكلٍّ تسميتُها، أو تسمياتٌ جنباً إلى جنبٍ وقيمُها تحتها.
 * هنا يُردّ كلُّ ذلك إلى صفوفٍ في كلٍّ منها خانةٌ واحدة، والتسميةُ تليها قيمتُها، وعليها تُطبَّق القواعدُ (`certificate.ts` و`numbers.ts`).
 *
 * 🪤 كان رقمُ الهويّة يُحسب رقمَ السجل متى وقفت التسميتان في سطرٍ واحد، والرقمان تحتهما في سطر.
 */
export const rowOf = (words: Word[]): Row => ({ words, text: words.map((w) => w.text).join(' '), conf: words.reduce((s, w) => s + w.conf, 0) / words.length, box: boxOf(words) });

const said = (w: Word): boolean => /[\p{L}\p{N}]/u.test(w.text);
const highOf = (words: Word[]): number => words.map((w) => w.y1 - w.y0).sort((a, b) => a - b)[words.length >> 1];
/** يقصّ السطرَ عند فراغٍ أوسعَ ممّا بين الكلمات. 🪤 من مواضعها في الورقة لا من ترتيبها: المحرّكُ يبدّل ترتيبَ سطرٍ فيه لغتان. */
const groupsOf = (words: Word[]): Word[][] => {
    const high = highOf(words), at = new Map<Word, number>();
    let last = -1, edge = Infinity;
    for (const w of [...words].sort((a, b) => b.x1 - a.x1)) {
        if (last < 0 || edge - w.x1 > high * 1.5) last++;
        at.set(w, last);
        edge = Math.min(edge, w.x0);
    }
    return Array.from({ length: last + 1 }, (_, k) => words.filter((w) => at.get(w) === k));
};

/** «التجاري:مؤسسة» كلمةٌ عند المحرّك، وهي تسميةٌ وقيمتُها. موضعُ كلٍّ منهما بقدر حروفها، والرقمُ أعرضُ من الحرف. */
const unglue = (w: Word): Word[] => {
    const at = w.text.search(/[:：]/) + 1, head = w.text.slice(0, at), tail = w.text.slice(at);
    if (!/\p{L}/u.test(head) || !/[\p{L}\p{N}]/u.test(tail)) return [w];
    const wide = (t: string) => [...digitsOf(t)].reduce((n, c) => n + (/\d/.test(c) ? 1.5 : /\p{L}/u.test(c) ? 1 : 0.5), 0);
    const share = (w.x1 - w.x0) * (wide(head) / (wide(head) + wide(tail)));
    const [first, second] = /[\u0621-\u064A]/.test(head) ? [{ x0: w.x1 - share, x1: w.x1 }, { x0: w.x0, x1: w.x1 - share }] : [{ x0: w.x0, x1: w.x0 + share }, { x0: w.x0 + share, x1: w.x1 }];
    return [{ ...w, ...first, text: head }, { ...w, ...second, text: tail }];
};

/** قطعةٌ من سطر: كم كلمةً في أوّلها تسمية، وأخانةُ اسمٍ هي؟ */
interface Part { words: Word[]; label: number; named: boolean }

/** يقصّ السطرَ عند كلّ تسمية. 🪤 «المدينة» و«هاتف» كلمتان في أسماء متاجر أيضا: لا تُعدّ الكلمةُ الواحدةُ في وسط السطر تسميةً إلّا بنقطتين بعدها أو فراغٍ قبلها. */
const partsOf = (row: Row): Part[] => {
    const words = row.words.flatMap(unglue), apart = new Set(groupsOf(words).map((g) => g[0])), parts: Part[] = [];
    const map = words.flatMap((w, at) => tokensOf(w.text).map(({ key }) => ({ key, at })));
    let from = 0, label = 0, named = false;
    for (let i = 0; i < map.length; i++) {
        const { count, name } = fieldAt(map.slice(i, i + 6).map((m) => m.key)), first = map[i].at;
        if (!count || (i && map[i - 1].at === first)) continue;
        const last = map[i + count - 1].at, colon = /[:：]\s*$/.test(words[last].text) || /^\s*[:：]/.test(words[last + 1]?.text || '');
        // 🪤 و«رأس المال» في اسم شركةٍ كذلك: لا يُقصّ كلامٌ متّصلٌ لا رقمَ فيه
        if (first && !colon && !apart.has(words[first]) && (count < 2 || !words.slice(from + label, first).some((w) => /\d/.test(digitsOf(w.text))))) continue;
        // كلمةٌ وحيدةٌ قبل التسمية منها («رقم هوية المالك»)
        if (first > from && (label || first - from > 1 || /\d/.test(digitsOf(words[from].text)))) { parts.push({ words: words.slice(from, first), label, named }); from = first; }
        label = last + 1 - from;
        named = name;
        i += count - 1;
    }
    parts.push({ words: words.slice(from), label, named });
    // 🪤 ما كُتب بحروفٍ لاتينيّةٍ (والأرقامُ العربيّةُ يقرؤها المحرّكُ كذلك) يقدّمه على تسميته، وهو يسارَها في الورقة
    const [value, title, ...more] = parts;
    if (title && !value.label && !title.words.slice(title.label).some(said) && boxOf(value.words).x1 < boxOf(title.words).x0 + highOf(title.words)) return [{ ...title, words: [...title.words, ...value.words] }, ...more];
    return parts;
};

/** تسميةٌ بلا قيمة؟ وقد تتبعها كلمةٌ تصفها («هاتف المنشأة»)، إلّا في الأسماء: الكلمةُ بعدها اسم. */
const bare = ({ words, label, named }: Part): boolean => {
    const rest = words.slice(label).filter(said);
    return label > 0 && rest.length <= (named || /[:：]\s*$/.test(words[label - 1].text) ? 0 : 1) && !rest.some((w) => /\d/.test(digitsOf(w.text)));
};

export const cellsOf = (page: Row[]): Row[] => {
    const lines = page.map(partsOf), out: Row[] = [];
    for (let i = 0; i < lines.length; i++) {
        const heads = lines[i];
        if (heads.length > 1 && heads.every(bare)) {
            // أعمدة: كلُّ قيمةٍ تحت أقرب تسميةٍ إليها. وما امتدّ تحت تسميتين ليس من هذا الجدول
            const spans = heads.map((p) => boxOf(p.words)), high = highOf(page[i].words), columns: Row[][] = heads.map(() => []);
            let last = i;
            while (last + 1 < lines.length && last < i + 4 && lines[last + 1].every((p) => !p.label) && page[last + 1].box.y0 - page[last].box.y1 < high * 3) {
                const groups = groupsOf(lines[last + 1][0].words).map((words) => {
                    const box = boxOf(words), far = spans.map((s) => Math.max(s.x0 - box.x1, box.x0 - s.x1));
                    return { words, crowd: spans.filter((s) => (s.x0 + s.x1) / 2 > box.x0 && (s.x0 + s.x1) / 2 < box.x1).length, column: far.indexOf(Math.min(...far)) };
                });
                if (groups.some((g) => g.crowd > 1)) break;
                groups.forEach((g) => columns[g.column].push(rowOf(g.words)));
                last++;
            }
            if (last > i) {
                heads.forEach((p, k) => out.push(rowOf(p.words), ...columns[k]));
                i = last;
                continue;
            }
        }
        heads.forEach((p) => out.push(rowOf(p.words)));
    }
    return out;
};
