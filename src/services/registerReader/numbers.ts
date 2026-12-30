import { boxOf, crop, enlarge } from './picture';
import type { Box, Grey } from './picture';
import { shapesOf, readRun } from './digits';
import type { DigitNet, Shape } from './digits';
import { checkDigitFits, digitsOf, isLabelRow, numberLabel, tenDigits } from './certificate';
import type { Row, Word } from './certificate';

/**
 * أرقامُ السجل في الصورة، ومقارنتُها بما كتبه التاجر (v17.55).
 *
 * قارئان مستقلّان: شبكةُ الأرقام تمسح الصفحةَ كلَّها بلا محرّك (`findNumbers`)، ومحرّكُ القراءة يقرأ الصفوفَ وتعيد الشبكةُ قراءةَ كلّ رقمٍ وحده (`recheck`).
 * ولا يُقال «مؤكّد» إلّا باتّفاقهما، أو بثقة الشبكة وحدها في رقمٍ موحّدٍ تصحّ خانةُ تحقّقه.
 */
export interface ReadNumber {
    value: string | null;
    sure: boolean;
    /** قد يكون رقمَ سجل: له عنوانُه في الورقة، أو يشبهه. الهاتفُ والتاريخُ لا. */
    candidate: boolean;
    /** خانتُه في الورقة لغير السجل: هويّةٌ أو هاتفٌ أو نحوُهما. */
    other?: boolean;
    /** كلُّ ما قُرئ في هذا الموضع. */
    reads: string[];
    box: Box;
}

const isUnified = (n: string) => n[0] === '7';
/** رقمٌ موحّدٌ لا تصحّ خانةُ تحقّقه قراءةٌ مشكوكٌ فيها. */
const fits = (n: string) => !isUnified(n) || checkDigitFits(n);
const pause = () => new Promise<void>((r) => { setTimeout(r); });
/** صورةٌ ملأها صاحبُها أرقاماً لا تحبس الشاشة: يُكتفى بما قُرئ حتى الآن (السجلُّ العاديُّ عُشرُ هذه المدّة). */
const ENOUGH = 15000;

interface Mark extends Shape { h: number; w: number; m: number }

/** سلاسلُ أشكالٍ متجاورة: ارتفاعٌ متقاربٌ وسطرٌ واحدٌ وفراغٌ ضيّق. 🪤 النقطةُ (الصفرُ العربيّ) تدخل سلسلةً ولا تبدؤها. */
const chainsOf = (im: Grey, threshold: number, least: number): { marks: Mark[]; tall: number }[] => {
    const all: Mark[] = shapesOf(im, threshold)
        .map((s) => ({ ...s, h: s.y1 - s.y0, w: s.x1 - s.x0, m: (s.y0 + s.y1) / 2 }))
        .filter((s) => s.n >= 6 && s.h <= 150 && s.w <= 420).sort((a, b) => a.x0 - b.x0);
    const CELL = 64, grid = new Map<number, number[]>(), key = (x: number, y: number) => y * 4096 + x;
    all.forEach((s, i) => {
        const k = key(Math.floor(s.x0 / CELL), Math.floor(s.m / CELL)), cell = grid.get(k);
        if (cell) cell.push(i); else grid.set(k, [i]);
    });
    const used = new Uint8Array(all.length), out: { marks: Mark[]; tall: number }[] = [];
    const next = (from: Mark, tall: number, mid: number): number => {
        const gx = Math.floor(from.x0 / CELL), gy = Math.floor(mid / CELL), far = Math.ceil((from.w + tall) / CELL) + 1;
        let best = -1;
        for (let y = gy - 2; y <= gy + 2; y++) for (let x = gx; x <= gx + far; x++) for (const i of grid.get(key(x, y)) || []) {
            const s = all[i], gap = s.x0 - from.x1;
            if (s === from || s.x0 <= from.x0 || used[i]) continue;
            if (gap > tall * 0.62 || gap < -tall * 0.35 || Math.abs(s.m - mid) > tall * 0.45 || s.h > tall * 1.35) continue;
            if (best < 0 || s.x0 < all[best].x0) best = i;
        }
        return best;
    };
    for (let i = 0; i < all.length; i++) {
        if (used[i] || all[i].h < 11) continue;
        const taken = [i];
        let last = all[i], tall = last.h, mid = last.m;
        for (let j = next(last, tall, mid); j >= 0; j = next(last, tall, mid)) {
            last = all[j];
            taken.push(j);
            if (last.h > tall * 0.7) { tall = tall * 0.6 + last.h * 0.4; mid = mid * 0.6 + last.m * 0.4; }
        }
        if (taken.length < least) continue;
        taken.forEach((q) => { used[q] = 1; });
        const marks = taken.map((q) => all[q]);
        out.push({ marks, tall: marks.map((q) => q.h).sort((a, b) => b - a)[Math.floor(marks.length / 4)] });
    }
    return out;
};

const shared = (a: Box, b: Box) => ({ x: Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), y: Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) });

/** كلُّ رقمٍ من عشر خاناتٍ في أيّ موضعٍ من الصفحة، بلا محرّك قراءة. ويتنفّس بين قطعةٍ وأخرى فلا تتجمّد الشاشة. */
export const findNumbers = async (im: Grey, net: DigitNet, signal?: AbortSignal): Promise<ReadNumber[]> => {
    const found: { value: string; weakest: number; box: Box }[] = [];
    const began = performance.now();
    let rested = 0;
    const enough = () => signal?.aborted || performance.now() - began > ENOUGH;
    const rest = async (ms: number) => { if (performance.now() - rested > ms) { await pause(); rested = performance.now(); } };
    for (const threshold of [210, 185, 160]) {
        await rest(0);
        if (enough()) break;
        for (const { marks, tall } of chainsOf(im, threshold, 3)) {
            await rest(30);
            if (enough()) break;
            const x0 = Math.min(...marks.map((s) => s.x0)), x1 = Math.max(...marks.map((s) => s.x1));
            const y0 = Math.min(...marks.map((s) => s.y0)), y1 = Math.max(...marks.map((s) => s.y1)), wide = (x1 - x0) / tall;
            if (wide < 4 || wide > 24 || y1 - y0 > tall * 2) continue;
            const edge = tall * 0.35, box = { x0: x0 - edge, x1: x1 + edge, y0: y0 - edge, y1: y1 + edge };
            if (found.some((f) => { const c = shared(f.box, box); return c.x > tall * 3 && c.y > tall * 0.5 && f.weakest > 0.9; })) continue;
            const run = readRun(enlarge(crop(im, box), Math.min(3, Math.max(0.4, 44 / tall))), net, 0.6);
            if (run && !run.longer && run.weakest >= 0.6) found.push({ value: run.value, weakest: run.weakest, box });
        }
    }
    const best = new Map<string, (typeof found)[number]>();
    for (const f of found) if (f.weakest > (best.get(f.value)?.weakest ?? 0)) best.set(f.value, f);
    const clear = (f: { value: string; weakest: number }) => +(f.weakest >= 0.9 && fits(f.value));
    return [...best.values()].sort((a, b) => clear(b) - clear(a) || b.weakest - a.weakest).map(({ value, weakest, box }) => ({
        value, box, reads: [value], candidate: isUnified(value),
        // هنا شاهدٌ واحد ⇒ لا يؤكَّد إلّا رقمٌ موحّدٌ تصحّ خانةُ تحقّقه.
        sure: weakest >= 0.9 && isUnified(value) && checkDigitFits(value),
    }));
};

const textOf = (words: Word[]): string => words.map((w) => w.text).join(' ');
const hasNumber = (w: Word): boolean => /\d{3,}/.test(digitsOf(w.text));
/** كلمةٌ من حرفين فأكثر، لا خربشةٌ بجوار الرقم. */
const spoken = (text: string): boolean => /\p{L}{2,}/u.test(text);

/** أرقامُ الخانة رقماً رقماً: ينتهي كلٌّ منها عند أوّل كلمةٍ بعده، ومتى تمّت خاناتُه العشر. */
const numbersIn = (words: Word[]): Word[][] => {
    const out: Word[][] = [[]];
    let read = false, count = 0;
    for (const w of words) {
        const own = digitsOf(w.text).replace(/\D/g, '').length;
        if ((read && spoken(w.text)) || (count >= 10 && own)) { out.push([]); read = false; count = 0; }
        out[out.length - 1].push(w);
        read = read || hasNumber(w);
        count += own;
    }
    return out;
};

/** ما قرأه المحرّك في الصفوف، ومعه نظرةٌ ثانيةٌ مستقلّةٌ من الشبكة إلى كلّ رقمٍ وحده. */
export const recheck = (im: Grey, rows: Row[], net: DigitNet): ReadNumber[] => {
    const cells: { labelled: boolean; other: boolean; words: Word[] }[] = [], taken = new Set<Row>();
    const add = (labelled: boolean, other: boolean, words: Word[]) => { if (words.length) cells.push({ labelled, other, words }); };
    const labelOf = (row: Row | undefined) => row && numberLabel(row.words.map((w) => w.text)), digit = (w: Word) => /\d/.test(digitsOf(w.text));
    rows.forEach((row, i) => {
        if (taken.has(row)) return;
        numbersIn(row.words).forEach((words) => {
            const label = numberLabel(words.map((w) => w.text)), other = label?.kind === 'other', own = label ? words.slice(label.from).filter((w) => /[\p{L}\p{N}]/u.test(w.text)) : [];
            const loose = (list: Word[]) => { if (tenDigits(textOf(list)).length) add(false, false, list.filter(hasNumber)); };
            if (!label) { loose(words); return; }
            // 🪤 تسميةٌ لا رقمَ بعدها في صفّها قيمتُها تحتها. وصفٌّ له تسميتُه ليس قيمةَ غيره: كان رقمُ الهويّة يُحسب رقمَ السجل الذي لم تُقرأ أرقامُه
            const next = rows[i + 1], at = boxOf(words.slice(0, label.from)), away = (list: Word[]) => { const b = boxOf(list); return Math.max(b.x0 - at.x1, at.x0 - b.x1); };
            const groups = !next || isLabelRow(next.text) || labelOf(next) ? [] : numbersIn(next.words), nearest = groups.reduce<Word[] | null>((a, b) => (a && away(a) <= away(b) ? a : b), null);
            // «تحتها» بموضعه: يقف بعضُه تحتها قريباً منها، أو بجوارها في سطرها. ورقمٌ في الطرف الآخر من السطر التالي ليس لها
            const high = at.y1 - at.y0, y = nearest ? boxOf(nearest).y0 : 0, value = nearest && (y < at.y1 - high / 2 || (away(nearest) < 0 && y < at.y1 + high * 2)) ? nearest : null;
            // وما بعدها بلا أرقام: أرقامٌ عربيّةٌ لا يعرفها المحرّك، أو تسميةُ العمود المجاور إن وقف تحتها رقم
            if (own.length && (own.some(digit) || !value || !tenDigits(textOf(value)).length)) { add(!other, other, other ? own.filter(digit) : own); return; }
            if (!value || (other && spoken(textOf(value)))) return;
            taken.add(next);
            groups.forEach((group) => { if (group !== value) loose(group); else add(!other, other, other ? group.filter(digit) : group); });
        });
    });
    // ما له عنوانُ السجل أوّلاً، ثمّ ما قُرئ عشراً: ورقةٌ كثيرةُ الأرقام لا تُسقطه من الخمسة
    const rank = (c: (typeof cells)[number]) => +c.labelled * 2 + +(tenDigits(textOf(c.words)).length > 0);
    return cells.sort((a, b) => rank(b) - rank(a)).slice(0, 5).map(({ labelled, other, words }) => {
        const tall = Math.max(...words.map((w) => w.y1 - w.y0)), b = boxOf(words);
        const box = { x0: b.x0 - tall * 0.6, x1: b.x1 + tall * 0.6, y0: b.y0 - tall * 0.35, y1: b.y1 + tall * 0.35 };
        const net2 = readRun(enlarge(crop(im, box), Math.min(3, Math.max(0.5, 44 / tall))), net), alone = net2 ? Math.round(net2.weakest * 100) : 0;
        const votes = new Map<string, number>();
        const vote = (v: string) => votes.set(v, (votes.get(v) || 0) + 1);
        new Set(tenDigits(textOf(words))).forEach(vote);
        if (net2) vote(net2.value);
        const trust = (v: string) => (net2 && v === net2.value ? alone : 50), checked = (v: string) => (isUnified(v) && checkDigitFits(v) ? 1 : 0);
        const rank = [...votes].sort((p, q) => q[1] - p[1] || checked(q[0]) - checked(p[0]) || trust(q[0]) - trust(p[0]));
        if (!rank.length) return { value: null, sure: false, candidate: labelled, other, reads: [], box };
        const [value, count] = rank[0];
        return {
            value, box, reads: rank.map((r) => r[0]), candidate: labelled || (isUnified(value) && !other), other,
            sure: fits(value) && (count >= 2 || (isUnified(value) && value === net2?.value && alone >= 90)),
        };
    });
};

/** يجمع القراءتين. 🪤 موضعٌ واحدٌ بقيمتين: شاهدان اختلفا، فلا تأكيد. */
export const joinNumbers = (quick: ReadNumber[], full: ReadNumber[]): ReadNumber[] => {
    const same = (a: Box, b: Box) => {
        const c = shared(a, b);
        return c.x > 0.4 * Math.min(a.x1 - a.x0, b.x1 - b.x0) && c.y > 0.4 * Math.min(a.y1 - a.y0, b.y1 - b.y0);
    };
    const out = full.map((x) => ({ ...x, reads: [...x.reads] }));
    for (const q of quick) {
        const equal = out.find((x) => x.value === q.value);
        if (equal) { equal.sure = equal.sure || q.sure; continue; }
        const place = out.find((x) => same(x.box, q.box));
        if (!place) out.push({ ...q, reads: [...q.reads] });
        else if (!place.value) Object.assign(place, { value: q.value, sure: q.sure, reads: [...q.reads], candidate: place.candidate || (q.candidate && !place.other) });
        else { place.sure = false; if (q.value && !place.reads.includes(q.value)) place.reads.push(q.value); }
    }
    return out;
};

/**
 * `same` قُرئ مؤكّداً وهو هو · `likely` قُرئ في موضعه وهو هو بلا تأكيد · `loose` مكتوبٌ في الصورة ولم تُعرف خانتُه (وقد تكون الهويّة) ·
 * `different` قُرئ مؤكّداً رقمٌ من نوعه وهو غيرُه · `other-sort` في الصورة النوعُ الآخر وحده · `unclear` لا شيء.
 */
export type NumberVerdict = 'same' | 'likely' | 'loose' | 'different' | 'other-sort' | 'unclear';

/**
 * ما يُقال عن الرقم الذي كتبه التاجر. لا اعتمادَ ولا رفض: أين ينظر المراجع.
 * 🪤 رقمٌ في خانة الهويّة أو الهاتف ليس رقمَ السجل ولو كتبه التاجر (وقع: قيل «الرقم نفسه» وبجانبه رقمٌ آخر). وما لم تُعرف خانتُه تحكم فيه العين.
 * 🪤 «من نوعه» شرط: رقمُ السجل القديم الذي لم يُقرأ لا يُقال إنه خطأ لأن الرقمَ الموحّد قُرئ جيّداً (وقع في أوّل نسخة).
 */
export const compareNumber = (typed: string, read: ReadNumber[]): NumberVerdict => {
    const t = digitsOf(typed).replace(/\D/g, '');
    if (t.length !== 10) return 'unclear';
    const hit = read.find((x) => x.value === t && !x.other);
    if (hit) return !hit.candidate ? 'loose' : hit.sure ? 'same' : 'likely';
    if (read.some((x) => !x.other && x.reads.includes(t))) return 'unclear';
    const real = read.filter((x) => x.value && x.candidate), sort = real.filter((x) => isUnified(x.value!) === isUnified(t));
    if (sort.length) return sort.every((x) => x.sure) ? 'different' : 'unclear';
    return real.length && real.every((x) => x.sure) ? 'other-sort' : 'unclear';
};

/** الرقمُ المكتوبُ في الصورة، لكن في خانة الهويّة أو الهاتف. */
export const inOtherCell = (typed: string, read: ReadNumber[]): boolean => {
    const t = digitsOf(typed).replace(/\D/g, '');
    return read.some((x) => x.other && x.value === t) && !read.some((x) => !x.other && x.value === t);
};

/** أقربُ ما في الصورة إلى الرقم المكتوب أوّلاً: هو الذي تقارنه العين. وما لم تُعرف خانتُه يُعرض إن كان هو المكتوب، أو لم يُعرف في الصورة رقمٌ غيرُه. */
export const nearestFirst = (typed: string, read: ReadNumber[]): ReadNumber[] => {
    const t = digitsOf(typed).replace(/\D/g, ''), near = (x: ReadNumber) => [...(x.value || '')].filter((d, i) => d === t[i]).length;
    const known = read.some((x) => x.candidate);
    const list = read.filter((x) => x.candidate || (!x.other && x.value && (x.value === t || (!known && x.value[0] !== '0'))));
    // 🪤 تاريخٌ أو عنوانٌ يُقرأ رقماً من عشر خانات: ما دام في الصورة رقمٌ مؤكَّدٌ لا يُعرض غيرُه إلّا إن كاد يكون المكتوب
    const sure = list.some((x) => x.sure);
    return list.filter((x) => x.sure || !sure || near(x) > 7).sort((a, b) => near(b) - near(a) || +b.sure - +a.sure);
};
