import { boxOf } from './picture';
import type { Box } from './picture';

/**
 * قواعدُ شهادة السجل: ما المكتوبُ فيها، وأين يقف الرقمُ والاسم (v17.55). نصٌّ خالصٌ بلا شاشةٍ ولا محرّك.
 *
 * 🪤 الشهادةُ الجديدة (منذ ٣ أبريل ٢٠٢٥) صفحةٌ واحدة: الاسمُ التجاريُّ عنوانٌ **بلا** تسميةٍ قبله، ثمّ «الرقم الوطني الموحد» ويبدأ بـ٧،
 *    والباقي وراء رمز الاستجابة. والقديمةُ جدولٌ بأسماء الحقول ورقمِ سجلٍّ لا يبدأ بـ٧. وكلاهما يُرفع.
 * 🪤 وما يُقرأ تلميحٌ لا حُكم: القرارُ للمراجع، والصورةُ المزوّرةُ النظيفةُ تُقرأ كالصحيحة.
 */

export interface Word extends Box { text: string; conf: number }
/** صفٌّ من الورقة: كلماتُه بترتيب المحرّك نفسِه، ونصُّه وثقتُه وموضعُه. */
export interface Row { words: Word[]; text: string; conf: number; box: Box }
export interface Field {
    value: string; conf: number; box: Box;
    /** ارتفاعُ حروفه. */
    high: number;
    /** عنوانٌ بلا تسميةٍ قبله. */
    heading?: boolean;
    /** كلماتُه كما قرأها المحرّك، وثقتُه في كلٍّ منها. */
    tokens?: Token[];
    /** قد تكون له بقيّة: بجواره كتابةٌ لم تُقرأ (`ink.ts`)، أو تحته سطرٌ (`tail`) لم يُعرف أهو منه. */
    torn?: boolean;
    tail?: string;
    /** لاصقَ تسميتَه بلا نقطتين ولا فراغ: لا يُعرف أين تنتهي. */
    glued?: boolean;
}
/** `other` خانةُ رقمٍ ليس للسجل: هويّةٌ أو هاتفٌ أو نحوُهما. */
export type NumberKind = 'unified' | 'cr' | 'other';

/** أرقامٌ غربيّةٌ بلا علامات اتّجاه. */
export const digitsOf = (s: string | null | undefined): string => String(s || '')
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x6F0))
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '');

/** كلمةٌ كما كُتبت، ومفتاحُها للمقارنة، وثقةُ المحرّك فيها إن قرأها هو. */
export interface Token { as: string; key: string; conf?: number }
/** الحرفُ الواحدُ بصوره: همزاتُه، وأشكالُه في لوحات مفاتيحَ أخرى (والمحرّكُ يكتب بها أحياناً: «همقھي» و«رڪن»). */
const FORMS: [RegExp, string][] = [[/[أإآٱ]/g, 'ا'], [/[ىیېۍێئ]/g, 'ي'], [/[کڪ]/g, 'ك'], [/[ةھہۀەۃ]/g, 'ه'], [/[ؤۆۇۈۋ]/g, 'و']];
export const tokensOf = (s: string | null | undefined): Token[] => (digitsOf(String(s || '').normalize('NFKC'))
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u0640]/g, '').match(/[\p{L}\p{N}]+/gu) || [])
    .map((as) => ({ as, key: FORMS.reduce((k, [from, to]) => k.replace(from, to), as).toLowerCase() }));
/** مفتاحُ المقارنة: بلا تشكيلٍ ولا تطويلٍ ولا همزاتٍ ولا ترقيم. */
export const nameKey = (s: string | null | undefined): string => tokensOf(s).map((w) => w.key).join(' ');

/** كم حرفاً يُبدَّل أو يُزاد أو يُنقص ليصير هذا ذاك. */
export const distance = (a: string, b: string): number => {
    if (a === b) return 0;
    if (!a.length || !b.length) return a.length + b.length;
    let above = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const row = [i];
        for (let j = 1; j <= b.length; j++) row[j] = Math.min(above[j] + 1, row[j - 1] + 1, above[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        above = row;
    }
    return above[b.length];
};

/** خانةُ التحقّق في الرقم الموحّد. 🪤 معرفةٌ شائعةٌ لا قاعدةٌ رسميّة ⇒ تُشكّك في القراءة وحدها، ولا يُردّ بها رقمُ تاجر. */
export const checkDigitFits = (n: string): boolean => {
    let sum = 0;
    for (let i = 0; i < n.length; i++) {
        let v = +n[n.length - 1 - i];
        if (i % 2) { v *= 2; if (v > 9) v -= 9; }
        sum += v;
    }
    return sum % 10 === 0;
};

const keys = (...names: string[]) => names.map(nameKey);
const UNIFIED = keys('الرقم الوطني الموحد للمنشأة', 'الرقم الوطني الموحد', 'الرقم الموحد للمنشأة', 'الرقم الموحد', 'رقم المنشأة');
const CR = keys('رقم السجل التجاري', 'رقم السجل', 'السجل التجاري رقم');
/** 🪤 لا تزد «الاسم التجاري للشركة»: خطأُ حرفٍ محتمَلٌ في التسمية، فتأكل «شركة» من أوّل الاسم، ويُقال «نفسه» لمن كتب بقيّتَه. */
const NAME = keys('الاسم التجاري', 'الاسم التجاري للمنشأة', 'اسم المنشأة', 'اسم الشركة', 'اسم المؤسسة', 'اسم المتجر', 'اسم الكيان');
const OWNER = keys('اسم المالك', 'اسم التاجر', 'اسم صاحب المؤسسة', 'المالك', 'مالك المؤسسة');
const MANAGER = keys('قائمة المديرين', 'اسم المدير', 'المديرون', 'المديرين', 'المدير');
/** خانةٌ لأكثر من شخص: سطرُها الثاني قد يكون بقيّةَ الاسم وقد يكون اسمَ غيره. */
const MANAGERS = keys('قائمة المديرين', 'المديرون', 'المديرين');
/** التسميةُ نفسُها بالإنجليزيّة في ورقةٍ بلغتين: بجوار العربيّة أو في الطرف الآخر من الصفّ. */
const LATIN = keys('Trade Name', 'Commercial Name', 'Company Name', 'Establishment Name', 'Entity Name', 'Owner Name', 'Owner', 'Manager Name', 'Managers', 'Manager');
/** وصفٌ يلي التسمية: «الاسم التجاري (عربي)»، «اسم المنشأة التجاري». */
const QUALIFIER = keys('عربي', 'العربي', 'بالعربي', 'العربية', 'بالعربية', 'باللغة', 'التجاري', 'النظامي', 'المسجل');
/** ما يُكتب في رأس الورقة. وبلدُ المنشأة يُكتب في آخر أسمائها أيضا. */
const COUNTRY = keys('المملكة العربية السعودية', 'Kingdom of Saudi Arabia');
const HEADS = keys('شهادة السجل التجاري', 'شهادة تسجيل في السجل التجاري', 'بيانات السجل التجاري', 'وزارة التجارة', 'Commercial Registration', 'Commercial Register', 'Ministry of Commerce',
    // 🪤 وعناوينُ الأقسام في صفحة الجوّال: كان «بيانات المنشأة» يُؤخذ اسماً لها فيُقال «غيرُ الذي كتبه التاجر»
    'بيانات المنشأة', 'معلومات المنشأة', 'تفاصيل المنشأة', 'بيانات السجل', 'معلومات السجل', 'تفاصيل السجل', 'بيانات المالك', 'معلومات المالك', 'بيانات الملاك', 'بيانات المدير', 'بيانات المديرين', 'بيانات التواصل', 'معلومات التواصل');
/** تسمياتُ حقولٍ أخرى: سطرٌ يبدأ بأحدها ليس قيمةَ غيره. */
const DETAILS = keys('نوع الكيان', 'نوع المنشأة', 'نوع السجل', 'حالة السجل', 'الحالة', 'تاريخ الإصدار', 'تاريخ الانتهاء', 'تاريخ قيد السجل', 'تاريخ التأكيد السنوي', 'المدينة',
    'رأس المال', 'هاتف', 'الرمز البريدي', 'العنوان', 'النشاط', 'الجنسية', 'الصفة');
const OTHER = [...HEADS, ...COUNTRY, ...DETAILS];
/** أرقامٌ في الورقة ليست رقمَ السجل، ولو كانت عشرَ خانات. 🪤 «السجل المدني» رقمُ هويّةٍ لا سجلٌّ تجاريّ. */
const NOT_REGISTER = keys('رقم الهوية', 'رقم الهوية الوطنية', 'الهوية الوطنية', 'هوية المالك', 'هوية المدير', 'رقم الإقامة', 'السجل المدني', 'رقم السجل المدني', 'رقم الهاتف', 'رقم الجوال', 'هاتف', 'الهاتف', 'جوال', 'الجوال',
    'فاكس', 'الفاكس', 'ص ب', 'صندوق البريد', 'الرمز البريدي', 'الرقم الضريبي', 'رقم العضوية', 'رقم الطلب', 'رقم الترخيص', 'رقم الرخصة');
const REGISTER = keys('السجل التجاري');
/** عباراتُ الشهادة، كلٌّ وحدها. 🪤 «رقم السجل التجاري» مكتوبٌ في كلّ فاتورة: كان يُعدّ عبارتين، فتمرّ الفاتورةُ سجلاً. */
const SIGNS = [REGISTER, UNIFIED, ...['وزارة التجارة', 'نوع الكيان', 'نوع المنشأة', 'حالة السجل', 'الاسم التجاري', 'رأس المال', 'اسم المالك', 'المدير', 'قائمة المديرين',
    'تاريخ قيد السجل', 'تاريخ التأكيد السنوي'].map((name) => keys(name))];
/** وثائقُ أخرى تحمل رقمَ السجل واسمَ المنشأة. */
const NOT_CERTIFICATE = keys('فاتورة', 'الرقم الضريبي', 'ضريبة القيمة المضافة', 'عرض سعر', 'رخصة نشاط تجاري', 'رخصة بلدي', 'عقد إيجار', 'وثيقة عمل حر');

const wordsOf = (text: string) => nameKey(text).split(' ').filter(Boolean);
/** كم كلمةً يشغلها العنوانُ في أوّل السطر (صفرٌ = ليس فيه)، بخطأِ قراءةٍ واحدٍ في كلّ سبعة أحرف. */
const startsWith = (words: string[], label: string): number => {
    const n = label.split(' ').length, own = words.slice(0, n).join(' '), slips = Math.floor(label.length / 7);
    return words.length >= n && Math.abs(own.length - label.length) <= slips && distance(own, label) <= slips ? n : 0;
};
const labelOf = (words: string[], list: string[]) => list.reduce((most, l) => Math.max(most, startsWith(words, l)), 0);
const holds = (words: string[], list: string[]) => list.some((l) => words.some((_, i) => startsWith(words.slice(i), l) > 0));
const isLabel = (words: string[]) => [OTHER, UNIFIED, CR, NAME, OWNER, MANAGER].some((list) => labelOf(words, list) > 0);
export const isLabelRow = (text: string): boolean => isLabel(wordsOf(text));

/** أتبدأ هنا تسميةُ حقل؟ كم كلمةً هي (صفرٌ = لا)، وأحقلُ اسمٍ هو؟ */
export const fieldAt = (words: string[]): { count: number; name: boolean } => {
    const name = Math.max(...[NAME, OWNER, MANAGER].map((list) => labelOf(words, list))), count = Math.max(name, ...[UNIFIED, CR, NOT_REGISTER, DETAILS].map((list) => labelOf(words, list)));
    return { count, name: name > 0 && name === count };
};

/** كلُّ عشرة أرقامٍ قائمةٍ بنفسها، ويُحتمل بينها فراغٌ أو نقطةٌ أو شرطة. 🪤 بلا نظرةٍ خلفيّة (`check-old-iphone.js`). */
export const tenDigits = (text: string): string[] => {
    const out: string[] = [], bare = (s: string) => s.replace(/\D/g, '');
    for (const m of digitsOf(text).matchAll(/(^|[^\p{L}\d])(\d(?:[ .-]?\d)*)(?![\p{L}\d])/gu)) {
        for (const part of bare(m[2]).length === 10 ? [m[2]] : m[2].split(/ +/)) if (bare(part).length === 10) out.push(bare(part));
    }
    return out;
};

/** أيَّ رقمٍ تُعلن هذه الكلمات، ومن أيّ كلمةٍ تبدأ قيمتُه؟ 🪤 أطولُ التسميات: «رقم السجل المدني» رقمُ هويّة، وأوّلُها «رقم السجل». */
export const numberLabel = (raw: string[]): { kind: NumberKind; from: number } | null => {
    const map = raw.flatMap((w, at) => wordsOf(w).map((key) => ({ key, at })));
    for (let i = 0; i < map.length; i++) {
        const left = map.slice(i).map((m) => m.key), found = ([['other', NOT_REGISTER], ['unified', UNIFIED], ['cr', CR]] as const).map(([kind, list]) => ({ kind, n: labelOf(left, list) }));
        const { kind, n } = found.reduce((a, b) => (b.n > a.n ? b : a));
        // «رقم السجل الرئيسي» و«رقم السجل السابق»: سجلٌّ لا نعرف لمن هو
        if (n && !(kind === 'cr' && n === 2 && /^ال\p{L}{3,}$/u.test(left[2] || ''))) return { kind, from: map[i + n - 1].at + 1 };
    }
    return null;
};

export const cleanName = (t: string): string => digitsOf(t).replace(/^[\s:：\-–—|.,،]+|[\s:：\-–—|.,،]+$/g, '').replace(/\s+/g, ' ');
/** 🪤 «نوفا» و«سما» اسمان: في خانةٍ سُمّيت يكفي حرفان (`least`)، وبلا تسميةٍ قد يكونان من شعار. */
export const looksName = (t: string, least = 5): boolean => {
    const k = nameKey(t), letters = (k.match(/\p{L}/gu) || []).length, digits = (k.match(/\d/g) || []).length;
    return letters >= least && letters > digits * 2 && k.split(' ').length <= 12;
};

interface Keyed extends Row { tokens: Token[]; keys: string[] }
const spoken = (words: Word[]): Token[] => words.flatMap((w) => tokensOf(w.text).map((t) => ({ ...t, conf: w.conf })));
const keyed = (page: Row[]): Keyed[] => page.map((r) => { const tokens = spoken(r.words); return { ...r, tokens, keys: tokens.map((w) => w.key) }; }).filter((r) => r.keys.length);
/** ارتفاعُ حروف الصفّ: وسيطُ كلماته، فلا ترفعه كلمةٌ ولا رسمة. */
const tall = (r: Row): number => { const h = r.words.map((w) => w.y1 - w.y0).sort((a, b) => a - b); return h[h.length >> 1] || r.box.y1 - r.box.y0; };
const ARABIC = /[\u0621-\u064A]/;
/** أبحروفٍ عربيّةٍ كُتب أم بغيرها؟ فراغٌ = لا حروفَ فيه. */
const scriptOf = (keyList: string[]): 'ar' | 'other' | '' => (keyList.some((k) => ARABIC.test(k)) ? 'ar' : keyList.some((k) => /\p{L}/u.test(k)) ? 'other' : '');
/** حالةُ السجل تُكتب تحت الاسم في صفحة الجوّال، وليست منه. */
const STATUS = keys('نشط', 'نشطة', 'ساري', 'سارية', 'منتهي', 'معلق', 'موقوف', 'مشطوب');

/** أقربُ خانةٍ تحت هذه، في عمودها: ما وقف بجوارها ليس تحتها. */
const beneath = (rows: Keyed[], { box }: Keyed): Keyed | null => rows.reduce<Keyed | null>((near, r) => {
    const below = r.box.y0 + r.box.y1 > box.y0 + box.y1 && r.box.y0 > box.y0 + (box.y1 - box.y0) / 2 && r.box.x0 < box.x1 && r.box.x1 > box.x0;
    return below && (!near || r.box.y0 < near.box.y0) ? r : near;
}, null);
/** ليس فيه حرفٌ يعلو السطر: «محمد» و«سمو» أقصرُ ممّا فوقهما وهما بحجمه. */
const LOW = /^[^\u0621-\u0627\u0637\u0638\u0643\u0644\u06A9]+$/;
/** تسميةٌ حقّاً، لا كلمةٌ في اسم: «المدينة المنورة» آخرُ أسماءٍ كثيرة، و«المدينة: الرياض» حقل. */
const isField = (r: Keyed): boolean => {
    const { count } = fieldAt(r.keys);
    return count > 1 || labelOf(r.keys, HEADS) > 0 || (count > 0 && (/^\s*[^\s:：]+\s*[:：]/.test(r.text) || (r.words.length > 1 && r.words[0].x0 - r.words[1].x1 > tall(r) * 1.5)));
};

/**
 * الصفوفُ التي التفّ إليها الاسمُ تحت صفّه. 🪤 آخرُه قد يكون كلمةً قصيرة («فرع 2»، «جدة»): كان ما بعد السطر الأوّل يسقط، فيُقال «الاسم نفسه» لمن كتب نصفَه.
 * ملتصقٌ به وبحجم حروفه ولغته، وليس عنوانَ حقلٍ ولا رقماً. قِيس على اثنتين وسبعين صورة: بين سطري الاسم حتى ٠٫٦٧ من ارتفاع حروفه، وبينه وبين الحقل التالي ٠٫٧٨ فأكثر —
 * إلّا في جدولٍ لا يمتدّ صفُّه تحت التسمية (`side`: يسارُها)، فهناك مكانُه شاهدٌ له ويُحتمل أبعدُ من ذلك.
 * 🪤 وما وقف أبعدَ من ذلك بلا تسميةٍ لا يُجمع إليه ولا يُسكت عنه (`tail`): قد يكون بقيّتَه في ورقةٍ أسطرُها متباعدة، وقد يكون اسمَ المدير تحت اسم المالك ولم تُقرأ تسميتُه.
 */
const under = (rows: Keyed[], n: number, side = 0, person = false, many = false): { own: Keyed[]; tail: Keyed | null } => {
    const own: Keyed[] = [], high = tall(rows[n]), script = scriptOf(rows[n].keys);
    for (let last = rows[n], r = beneath(rows, last); r && own.length < 3; last = r, r = beneath(rows, last)) {
        const low = LOW.test(r.keys.join('')), gap = r.box.y0 - last.box.y1 - (low ? high * 0.35 : 0), inside = side && r.box.x1 < side + high / 2, near = inside && !person ? 1.5 : 0.75;
        // وفي الجدول: ما امتدّ إلى تحت التسمية وبَعُد حقلٌ آخر لم تُقرأ تسميتُه
        if (gap > high * (side && !inside ? 0.75 : 1.5) || gap < -high || tall(r) < high * (low ? 0.3 : 0.55) || r.conf < 35) break;
        if (isField(r) || STATUS.includes(r.keys.join(' '))) break;
        // 🪤 «المالك» و«المدني» اسما عائلتين أيضا: كلمةٌ تشبه التسمية تحت اسم شخصٍ قريباً منه لا يُعرف أهي منه
        if (person && isLabel(r.keys)) return { own, tail: side || gap <= high * near ? r : null };
        if ((digitsOf(r.text).match(/\d/g) || []).length > 4 || (scriptOf(r.keys) || script) !== script) break;
        if (many || gap > high * near) return { own, tail: r };
        own.push(r);
    }
    return { own, tail: null };
};
/** الاسمُ من صفّه (أو ممّا بقي منه بعد التسمية) وممّا التفّ تحته. */
const nameAt = (rows: Keyed[], n: number, first = cleanName(rows[n].text), label: { side: number; words?: Word[]; cell?: boolean } = { side: 0 }, person = false, many = false): Field => {
    // وتسميتُه في صفّه ليست منه: قصاصتُه تبدأ عند أوّل كلمةٍ منه
    const { side, words, cell } = label, { own: more, tail } = under(rows, n, cell ? side : 0, person, many), all = [rows[n], ...more], own = (words || rows[n].words).filter((w) => w.x0 < side), boxes = all.map((r, i) => (own.length && !i ? { ...r.box, x0: Math.min(...own.map((w) => w.x0)), x1: Math.max(...own.map((w) => w.x1)) } : r.box));
    return {
        value: cleanName([first, ...all.slice(1).map((r) => cleanName(r.text))].join(' ')), conf: Math.min(...all.map((r) => r.conf)), high: tall(rows[n]),
        box: boxOf(boxes), tokens: all.flatMap((r, i) => (words && !i ? spoken(words) : r.tokens)), torn: !!tail, glued: cell === false || undefined, tail: tail ? cleanName(tail.text) : undefined,
    };
};
/** الاسمُ بلا تسمية: أوّلُ صفٍّ يصلح اسماً وما التفّ تحته. 🪤 وسطرٌ بغير العربيّة لا يتقدّم على سطرٍ بها. */
const headlineOf = (rows: Keyed[]): Field | null => {
    const able = (least: number, sure: number) => rows.flatMap((r, n) => (!isLabel(r.keys) && !STATUS.includes(r.keys.join(' ')) && r.conf >= sure && looksName(r.text, least) ? [n] : [])), arabic = (i: number) => scriptOf(rows[i].keys) === 'ar';
    const fit = able(5, 0), n = fit.find(arabic) ?? fit[0] ?? able(2, CLEAR).find(arabic);
    return n === undefined ? null : { ...nameAt(rows, n), heading: true };
};
export const headline = (page: Row[]): Field | null => headlineOf(keyed(page));

/** `named`: في الورقة خانةٌ سُمّيت للاسم، قُرئت قيمتُها أم لا. */
const translated = (words: Word[]): boolean => LATIN.includes(words.flatMap((w) => wordsOf(w.text)).join(' '));
/** بينهما فراغُ خانتين، والثانيةُ عن يسار الأولى. */
const apart = (a: Word[], b: Word[], high: number): boolean => a.length > 0 && b.length > 0 && Math.min(...a.map((w) => w.x0)) - Math.max(...b.map((w) => w.x1)) > high * 1.5;
const COLON = /[:：]\s*$/;
/**
 * ما بعد التسمية بلا بقيّتها: وصفٍ لها («بالعربي»)، وترجمتِها، في أوّل القيمة كانت أو في الطرف الآخر من الصفّ.
 * 🪤 ولا تُحذف إلّا وبينها وبين القيمة نقطتان أو فراغُ خانتين: «Event Manager» اسمُ متجر، و«بالعربي للنشر» كذلك، و«العربية» في خانة القيمة أوّلُ سطرٍ من اسمٍ التفّ.
 */
const valueOf = (words: Word[], from: number, high: number): Word[] => {
    let start = from;
    if (!COLON.test(words[from - 1]?.text || '')) {
        let to = from;
        while (to < from + 2 && words[to] && wordsOf(words[to].text).length && wordsOf(words[to].text).every((k) => QUALIFIER.includes(k))) to++;
        const mark = words.slice(from, to), rest = words.slice(to);
        if (mark.length && !apart(words.slice(0, from), mark, high) && (COLON.test(words[to - 1].text) || /^\(.*\)[:：]?$/.test(mark.map((w) => w.text).join(' ')) || !rest.length || apart(mark, rest, high))) start = to;
    }
    let own = words.slice(start);
    const lead = [2, 1].find((n) => own.length >= n && translated(own.slice(0, n)));
    if (lead && (lead > 1 || COLON.test(own[0].text) || own.length === 1 || apart(own.slice(0, 1), own.slice(1), high))) own = own.slice(lead);
    const last = [2, 1].find((n) => own.length > n && translated(own.slice(-n)) && apart(own.slice(0, -n), own.slice(-n), high));
    return last ? own.slice(0, -last) : own;
};

export interface Certificate { name: Field | null; owner: Field | null; manager: Field | null; isRegister: boolean; named: boolean }

/** الحقولُ المسمّاة: ما بعد العنوان في سطره، وإلّا فالسطرُ الذي يليه. ثمّ الاسمُ بلا عنوانٍ في الشهادة الجديدة. */
export const fieldsOf = (page: Row[]): Certificate => {
    const rows = keyed(page);
    const field = (list: string[]): Field | null => {
        for (let n = 0; n < rows.length; n++) {
            const r = rows[n], taken = labelOf(r.keys, list);
            if (!taken) continue;
            // 🪤 شائبةٌ قبل التسمية («_») كلمةٌ عند المحرّك: كانت آخرُ كلمةٍ من التسمية تبقى في الاسم
            const title = r.words.slice(0, r.words.findIndex((_, i) => tokensOf(r.words.slice(0, i + 1).map((w) => w.text).join(' ')).length >= taken) + 1), bare = valueOf(r.words, title.length, tall(r)), rest = cleanName(bare.map((w) => w.text).join(' '));
            // وقيمةٌ قصيرةٌ تُقبل متى وقفت تحت تسميتها، لا في سطرٍ بعيدٍ أسقط المحرّكُ ما بينهما
            const next = rows[n + 1], close = next && next.box.y0 - r.box.y1 <= tall(r) * 1.5 && next.box.x0 < r.box.x1 && next.box.x1 > r.box.x0;
            const at = looksName(rest, 2) ? n : !rest && next && !isLabel(next.keys) && looksName(next.text, close ? 2 : 5) ? n + 1 : -1, value = at === n ? rest : cleanName(rows[at]?.text || '');
            if (at < 0) continue;
            // `cell`: القيمةُ في خانةٍ بجوار تسميتها. وما لاصقها قد يكون أوّلُه من التسمية («الاسم التجاري الحالي»، «اسم الشركة أو المؤسسة») ⇒ لا يُسكت عمّا تحته، ولا يُقال عنه «غيرُ الاسم» (`glued`)
            // 🪤 واسمُ صاحب السجل يلتفّ أيضا: قُرئ أوّلُه وحده فقيل «هو اسم صاحب الحساب» لمن يشاركه فيه
            return nameAt(rows, at, value, at === n ? { side: Math.min(...title.map((w) => w.x0)), words: bare, cell: COLON.test(title[title.length - 1].text) || apart(title, bare, tall(r)) } : undefined, list !== NAME, labelOf(r.keys, MANAGERS) === taken);
        }
        return null;
    };
    const named = rows.some((r) => labelOf(r.keys, NAME) > 0);
    let name = field(NAME);
    // 🪤 خانةٌ سُمّيت ولم تُقرأ قيمتُها: لا يُؤخذ عنوانٌ فوقها مكانَها
    if (!named) {
        const title = rows.findIndex((r) => r.keys.length <= 6 && holds(r.keys, REGISTER));
        const number = rows.findIndex((r, n) => n > title && labelOf(r.keys, UNIFIED) > 0);
        if (title >= 0) name = headlineOf(rows.slice(title + 1, number > title ? number : title + 3));
    }
    const marks = SIGNS.filter((list) => rows.some((r) => holds(r.keys, list))).length;
    return { name, named, owner: field(OWNER), manager: field(MANAGER), isRegister: marks >= 2 && !rows.some((r) => holds(r.keys, NOT_CERTIFICATE)) };
};

/** أين يقف الاسمُ التجاريُّ بلا عنوان: بين عنوان الورقة وصفّ الرقم الموحّد. `null` = لا متّسعَ له. */
export const headingBand = (page: Row[]): { y0: number; y1: number } | null => {
    const words = page.map((r) => wordsOf(r.text));
    const title = page.findIndex((r, i) => words[i].length <= 6 && holds(words[i], REGISTER) && !tenDigits(r.text).length);
    if (title < 0) return null;
    const number = page.findIndex((r, i) => i > title && (labelOf(words[i], UNIFIED) > 0 || tenDigits(r.text).some((d) => d[0] === '7')));
    if (number < 0) return null;
    const a = page[title].box, b = page[number].box, line = b.y1 - b.y0, tall = Math.min(a.y1 - a.y0, 1.6 * line);
    const y0 = a.y1 + tall * 0.1, y1 = b.y0 - line * 0.1;
    return y1 - y0 > tall * 0.8 ? { y0, y1 } : null;
};

/** خانةُ الاسم متى قُرئت تسميتُها ولم تُقرأ قيمتُها: من سطر التسمية إلى الحقل الذي يليها، فتُعاد وحدها. */
export const nameBand = (page: Row[]): { y0: number; y1: number } | null => {
    const rows = keyed(page), r = rows.find((x) => labelOf(x.keys, NAME) > 0);
    if (!r) return null;
    const high = tall(r), next = rows.filter((x) => x.box.y0 > r.box.y1 && isLabel(x.keys)).sort((a, b) => a.box.y0 - b.box.y0)[0];
    return { y0: Math.max(0, r.box.y0 - high * 0.4), y1: Math.min(next ? next.box.y0 - high * 0.1 : Infinity, r.box.y1 + high * 4) };
};

/** أيُّ القراءتين للاسم أوثق: الثقةُ في طول ما قُرئ. 🪤 وما حوى الأخرى وزاد عليها كلمةً سبقها: السطرُ الذي سقط من إحداهما مكتوبٌ في الورقة. (وحرفٌ أو رقمٌ في الطرف زخرفةٌ لا كلمة.) */
export const betterName = (page: Field | null, again: Field): Field => {
    if (!page) return again;
    const worth = (f: Field) => f.conf * Math.sqrt((nameKey(f.value).match(/\p{L}/gu) || []).length), bare = (f: Field) => solid(tokensOf(f.value));
    const holdsMore = (long: Field, short: Field) => {
        const [before, after, ...more] = bare(long).split(bare(short));
        return after !== undefined && !more.length && [before, after].some((part) => /\p{L}{3,}/u.test(part));
    };
    const best = holdsMore(page, again) ? page : holdsMore(again, page) || worth(again) > worth(page) ? again : page, other = best === page ? again : page;
    // الأطولُ إن لم يُقرأ بوضوحٍ يُعرض الأوضحُ مكانَه، ويُقال إنّ له بقيّة. وما رأته إحداهما تحت الاسم لا يُنسى إن اختيرت الأخرى
    if (holdsMore(best, other) && best.conf < 50) return best.conf < 35 ? other : { ...other, torn: true };
    return best.torn || !other.tail || nameKey(best.value).includes(nameKey(other.tail)) ? best : { ...best, torn: true, tail: other.tail };
};

export interface Claim {
    /** تشابهُ الاسم كلِّه مع أقرب موضعٍ في الورقة، من صفرٍ إلى واحد. */
    score: number;
    /** كلماتُ ذلك الموضع وما يقف بجوارها في الاسم نفسِه: قد يكون المكتوبُ نصفَ الاسم. */
    words: Token[];
    /** وسطرُه كما قُرئ، للعرض، وموضعُه. */
    line: string;
    box: Box;
}

/** 🪤 «آل» كلمةٌ قائمةٌ بنفسها: ما لم تُعلَّم صارت «آل سالم» هي «السالم»، وهما عائلتان. */
const solid = (words: Token[]): string => words.map((w) => (w.key === 'ال' ? 'ال·' : w.key)).join('');
const spelt = (words: Token[]): string => words.map((w) => w.as).join(' ');

/** تشابهُ كلمتين. 🪤 «ال» فيهما معاً لا تُحسب: بها كانت «البدر» قريبةً من «النور». */
const alike = (a: string, b: string): number => {
    const from = [a, b].every((w) => w.length > 4 && w.startsWith('ال')) ? 2 : 0;
    return 1 - distance(a.slice(from), b.slice(from)) / (Math.max(a.length, b.length) - from);
};

/** يبحث عمّا كتبه فيما قُرئ: أقربُ كلماتٍ متتاليةٍ في صفٍّ وما التفّ تحته. */
export const findClaim = (page: Row[], typed: string | null | undefined): Claim | null => {
    const want = tokensOf(typed), letters = solid(want), count = want.length;
    if (letters.length < 3) return null;
    interface Hit { score: number; row: number; from: number; to: number; words: Token[] }
    const rows = keyed(page), blocks = rows.map((r, n) => { const more = under(rows, n).own, next = beneath(rows, r); return [r, ...(more.length || !next || isLabel(next.keys) ? more : [next])]; });
    let best: Hit | null = null;
    rows.forEach((own, row) => {
        const line = blocks[row].flatMap((r) => r.tokens);
        for (let from = 0; from < own.tokens.length; from++) for (let n = Math.max(1, count - 2); n <= count + 2 && from + n <= line.length; n++) {
            const words = line.slice(from, from + n), got = solid(words);
            const score = 1 - distance(got, letters) / Math.max(got.length, letters.length);
            if (!best || score > best.score) best = { score, row, from, to: from + n, words };
        }
    });
    const hit = best as Hit | null;
    if (!hit) return null;
    const own = rows[hit.row], before = own.tokens.slice(0, hit.from), label = solid(before), real = [own, ...under(rows, hit.row).own], name = real.flatMap((r) => r.tokens);
    const named = !label || NAME.some((x) => distance(label, x.replace(/ /g, '')) <= Math.ceil(label.length / 7));
    // ما وقف عنده في صفٍّ لا يتمّم صفَّه يُعرض معه ولا يُزاد عليه
    const shown = hit.to > name.length ? blocks[hit.row] : real;
    return { score: hit.score, words: [...(named ? [] : before), ...hit.words, ...name.slice(hit.to)], line: cleanName(shown.map((r) => cleanName(r.text)).join(' ')), box: own.box };
};

/** ما كتبه وما يقابله في الصورة. فراغُ أحدهما: لا مقابلَ له. */
interface Pair { mine: Token[]; read: Token[]; score: number }
/** دونه ليستا كلمةً واحدةً زلّت حروفُها، بل كلمتان. */
const KIN = 0.6;

/** يصفّ كلماتِ الاسمين بترتيبها بأقلّ كلفةٍ من الحروف. وما التصق في القراءة («مخبزسنابل») أو انشقّ («ال ختبار») يُقابَل مجموعاً متى كاد يطابق. */
const lineUp = (mine: Token[], read: Token[]): Pair[] => {
    interface Way { cost: number; pair: Pair | null; next: Way | null }
    const ways: Way[][] = Array.from({ length: mine.length + 1 }, () => []);
    for (let i = mine.length; i >= 0; i--) for (let j = read.length; j >= 0; j--) {
        const open: Way[] = [];
        const add = (own: number, pair: Pair, next: Way) => open.push({ cost: own + next.cost, pair, next });
        for (const [a, b] of [[1, 1], [1, 2], [2, 1], [1, 3], [3, 1]]) {
            if (i + a > mine.length || j + b > read.length) continue;
            const left = mine.slice(i, i + a), right = read.slice(j, j + b), one = solid(left), two = solid(right), score = alike(one, two), alone = a + b === 2;
            if (!alone && score < 0.8) continue;
            // كلمةٌ حلّت محلَّ كلمة: تُسمّيان معاً ولو لم تتشابها.
            add(score < KIN ? one.length + two.length - 0.1 : distance(one, two) + (alone ? 0 : 0.5), { mine: left, read: right, score }, ways[i + a][j + b]);
        }
        if (i < mine.length) add(mine[i].key.length, { mine: [mine[i]], read: [], score: 0 }, ways[i + 1][j]);
        if (j < read.length) add(read[j].key.length, { mine: [], read: [read[j]], score: 0 }, ways[i][j + 1]);
        ways[i][j] = open.reduce((x, y) => (y.cost < x.cost ? y : x), open[0] || { cost: 0, pair: null, next: null });
    }
    const pairs: Pair[] = [];
    for (let at: Way | null = ways[0][0]; at?.pair; at = at.next) pairs.push(at.pair);
    return pairs;
};

export interface NameVerdict {
    /** `same` حروفُه كلُّها بترتيبها ولا كلمةَ زائدة · `near` قريبٌ ويُسمّى كلُّ ما يفرّق · `other` قُرئ اسمٌ غيرُه بوضوح · `unclear` لم يُقرأ: لا يعني أنه مختلف. */
    is: 'same' | 'near' | 'other' | 'unclear';
    look: { word: string; near: string }[];
    /** كلماتٌ في الصورة لم يكتبها. */
    more: string[];
    /** كلماتٌ في الاسمين بترتيبٍ مختلف: «أحمد محمد» غيرُ «محمد أحمد». */
    moved: string[];
    /** الاسمُ كما قُرئ، للعرض. */
    read: string;
    /** ما كتبه وُجد في غير موضع الاسم من الورقة. */
    also: string;
    /** وُجد في الورقة ولم يُعرف أهو في موضع الاسم. */
    loose?: boolean;
    /** أحدُهما بالعربيّة والآخرُ بغيرها: لا يُقارَنان حرفاً بحرف. */
    script?: boolean;
    /** ما قُرئ من الاسم قد لا يكون كلَّه (`Field.torn`). */
    torn?: boolean;
}

/** 🪤 لا «غيره» إلّا لاسمٍ قُرئ بوضوح (`CLEAR`، قِيس: ما قُرئ به صحيحاً لم ينزل عن ٠٫٩٦ من المكتوب): ما لم يُقرأ لا يُثبت شيئاً. */
const CLEAR = 75;
/** يقابل اسمين كلمةً كلمة. 🪤 ولا «نفسه» وبينهما كلمةٌ زائدةٌ أو ناقصةٌ أو في غير موضعها: «مؤسسة سما النور» غيرُ «مؤسسة النور». */
const judge = (mine: Token[], read: Token[], sure: boolean, person = false): Pick<NameVerdict, 'is' | 'look' | 'more' | 'moved'> => {
    if (solid(mine) === solid(read)) return { is: 'same', look: [], more: [], moved: [] };
    const pairs = lineUp(mine, read), odd = pairs.filter((p) => p.mine.length && p.score < 1), extra = pairs.filter((p) => !p.mine.length);
    const spare = [...odd, ...extra].map((p) => solid(p.read)).filter(Boolean);
    const moved = odd.filter((p) => { const at = spare.indexOf(solid(p.mine)); if (at >= 0) spare.splice(at, 1); return at >= 0; });
    const look = odd.filter((p) => !moved.includes(p)), names = moved.map((p) => solid(p.mine));
    // ما قابل كلمةً تبيّن أنها في موضعٍ آخر: زائدٌ على الاسم
    const more = [...moved, ...extra].filter((p) => p.read.length && !names.includes(solid(p.read)));
    const lost = look.filter((p) => p.score < KIN), slips = look.filter((p) => p.score >= KIN), kept = pairs.filter((p) => p.mine.length && p.score >= KIN);
    const all = solid(mine).length, wrong = slips.reduce((n, p) => n + distance(solid(p.mine), solid(p.read)), 0), missing = lost.reduce((n, p) => n + solid(p.mine).length, 0);
    // كلماتٌ لم تُقرأ من اسمٍ أكثرُه مقروء: قد تكون في سطرٍ لم يُقرأ، وقد يكون التاجرُ زادها ⇒ تُسمَّى. وكلمةٌ حلّت محلَّ كلمةٍ اسمٌ آخر.
    // 🪤 «غيره» بكلمةٍ أخرى قُرئت بوضوح: خطٌّ مزخرفٌ جعل «الخبر» «اللحبر» في اسمٍ واضح، و«الد» بقيّةُ «السريعة» لا كلمةٌ غيرُها، والمحرّكُ العربيُّ يقرأ «NOVA» أرقاما
    const others = lost.filter((p) => p.read.length), clear = sure && (!(others.length + slips.length) || others.some((p) => p.read.every((w) => (w.conf ?? 100) >= CLEAR) && solid(p.read).length * 2 >= solid(p.mine).length && !p.mine.some((w) => /[a-z]/.test(w.key))));
    const near = wrong <= all * 0.15 && (!lost.length || (lost.every((p) => !p.read.length) && (person || !more.length) && kept.length > 1 && missing <= all / 2));
    return {
        is: near ? 'near' : clear ? 'other' : 'unclear',
        look: look.map((p) => ({ word: spelt(p.mine), near: spelt(p.read) })), more: more.map((p) => spelt(p.read)), moved: moved.map((p) => spelt(p.mine)),
    };
};

const BLANK: NameVerdict = { is: 'unclear', look: [], more: [], moved: [], read: '', also: '' };
const compare = (mine: Token[], tidy: (words: Token[]) => Token[], claim: Claim | null, field: Field | null, person: boolean): NameVerdict => {
    if (!mine.length) return { ...BLANK, read: field?.value || '' };
    const found = claim && judge(mine, tidy(claim.words), false, person), seen = claim && found && found.is !== 'unclear' ? { ...BLANK, ...found, read: claim.line } : null;
    // 🪤 لم يُعرف موضعُ الاسم: ما كتبه مقروءٌ في الورقة، وقد يكون اسمَ المالك
    if (!field) return seen ? { ...seen, loose: true } : BLANK;
    const read = tidy(field.tokens ?? tokensOf(field.value)), scripts = [mine, read].map((words) => scriptOf(words.map((w) => w.key)));
    const apart = !!scripts[0] && !!scripts[1] && scripts[0] !== scripts[1];
    const own: NameVerdict = apart ? { ...BLANK, script: true, read: field.value } : { ...BLANK, ...judge(mine, read, field.conf >= CLEAR && !field.glued, person), read: field.value };
    // كتب الاسمَ وما تحته معاً: فهو بقيّتُه
    if (field.tail && own.is !== 'same' && judge(mine, [...read, ...tidy(tokensOf(field.tail))], false).is === 'same') return { ...BLANK, is: 'same', read: `${field.value} ${field.tail}` };
    // 🪤 اسمٌ لم يُقرأ كلُّه: لا يُقال «نفسه» ولا «غيره»
    const whole = (v: NameVerdict): NameVerdict => (!field.torn ? v : { ...v, is: v.is === 'other' ? 'unclear' : v.is, torn: true });
    if (own.is === 'same' || !claim || !seen) return whole(own);
    // قراءتان للسطر نفسِه: زلّةُ حرفٍ في إحداهما لا تنفي الأخرى، والكلمةُ الزائدةُ في أيّهما تبقى.
    // 🪤 السطرُ وحده لا يكفي: بجوار اسم المالك في سطره اسمُ المدير، وكان من كتب اسمَ المدير يُقال إنه المالك
    const a = field.box, b = claim.box, twice = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > Math.min(a.y1 - a.y0, b.y1 - b.y0) / 2 && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > Math.min(a.x1 - a.x0, b.x1 - b.x0) / 2;
    if (!twice) return whole(own.is === 'near' ? own : { ...BLANK, is: 'near', read: field.value, also: claim.line });
    if (seen.is === 'same' && !own.more.length && !own.moved.length && own.look.every((w) => w.near)) return whole(seen);
    // 🪤 ولا «قريبٌ» بلا فرقٍ يُسمّى: إن لم يكن في الثانية فرقٌ فهو في الأولى
    return whole(own.is === 'near' ? own : seen.is === 'same' ? { ...own, is: 'near' } : seen);
};
/** اسمٌ كتبه التاجر بما في الورقة: موضعُ الاسم فيها (`field`)، ثمّ أقربُ ما في الورقة كلِّها إلى المكتوب (`claim`). */
export const compareName = (typed: string | null | undefined, claim: Claim | null, field: Field | null): NameVerdict => compare(tokensOf(typed), (words) => words, claim, field, false);

/** ما ليس من اسم الشخص: وصلةُ النسب حيث كانت، واللقبُ في أوّله. */
const LINKS = keys('بن', 'ابن', 'بنت', 'ابنة');
const TITLES = keys('د', 'م', 'أ', 'دكتور', 'الدكتور', 'الدكتورة', 'مهندس', 'المهندس', 'المهندسة', 'أستاذ', 'الأستاذ', 'الأستاذة', 'الشيخ', 'الشيخة', 'السيد', 'السيدة');
const personOf = (words: Token[]): Token[] => {
    const from = words.findIndex((w) => !TITLES.includes(w.key));
    return words.slice(Math.max(0, from)).filter((w) => !LINKS.includes(w.key));
};
export interface PersonVerdict extends NameVerdict { role: 'owner' | 'manager' | null }
/** صاحبُ الحساب بمن في السجل: المالكُ متى قُرئ، إلّا أن يكون هو المدير. 🪤 كان المديرُ يُعرض «صاحبَ السجل» متى لم يُقرأ المالك، فيُقال عن مالكٍ صادق «غير اسم صاحب الحساب». */
export const comparePerson = (account: string | null | undefined, claim: Claim | null, page: Pick<Certificate, 'owner' | 'manager'>): PersonVerdict => {
    const mine = personOf(tokensOf(account)), ask = (field: Field | null) => compare(mine, personOf, claim, field, true), known = (v: NameVerdict) => !v.also && (v.is === 'same' || v.is === 'near');
    const owner = page.owner && ask(page.owner), manager = page.manager && ask(page.manager);
    if (owner && !(manager && known(manager) && !known(owner))) return { ...owner, role: 'owner' };
    return manager ? { ...manager, role: 'manager' } : { ...ask(null), role: null };
};

export interface CodeTarget {
    /** `official` صفحةُ بيانات السجل · `gov` موقعٌ حكوميٌّ آخر · `other` أيُّ عنوانٍ غيرهما · `text` ليس عنواناً. */
    kind: 'official' | 'gov' | 'other' | 'text';
    host: string | null;
    /** لا يُعطى رابطٌ يُفتح إلّا للأوّلين، وبـhttps دائماً. */
    url: string | null;
}

/** إلى أين يقود رمزُ الورقة. 🪤 الورقةُ المزوّرةُ تحمل أيَّ رمز ⇒ المضيفُ الرسميُّ يُطابَق حرفاً، و`.gov.sa` للجهات الحكوميّة وحدها. */
export const codeTarget = (text: string): CodeTarget => {
    let u: URL;
    try { u = new URL(text); } catch { return { kind: 'text', host: null, url: null }; }
    if (!/^https?:$/.test(u.protocol)) return { kind: 'text', host: null, url: null };
    const host = u.hostname, clean = !u.username && !u.password && !u.port;
    const kind = !clean ? 'other' : host === 'qr.saudibusiness.gov.sa' ? 'official' : /\.gov\.sa$/.test(host) || /^(www\.)?business\.sa$/.test(host) ? 'gov' : 'other';
    u.protocol = 'https:';
    return { kind, host, url: kind === 'other' ? null : u.href };
};
