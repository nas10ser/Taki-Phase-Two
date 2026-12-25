#!/usr/bin/env node
/**
 * حقلُ الرقم في اللوحة — اختبارٌ **تنفيذيّ** على الدالّتين اللتين يناديهما.
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 العيبان (بلاغُ ناصر بلقطةٍ مُعلَّمة، ١٧ نوفمبر ٢٠٢٦):
 *    ① «عند محاوله مسح عدد الايام ... يجبرني ان يكون رقم واحد» — النمطُ
 *       `Number(e.target.value) || 1` يحوّل الفراغَ إلى ١، فيستحيل المسح.
 *    ② «اريد الادخال يدعم اللغة العربيه كسائر الموقع» — `type="number"`
 *       يرفض «٣٠» في سفاري iOS فتعود القيمةُ فارغة.
 *
 * 🪤 ولا تُعاد كتابةُ المنطق هنا: تُترجَم الوحدةُ الحقيقيّة وتُشغَّل دالّتاها
 *    نفسُهما — وهما اللتان يناديهما `AdmNumber` في `onChange` و`onBlur`.
 *    (درسُ v15.81: حارسٌ يقارن **إعادةَ تنفيذٍ مكتوبةً فيه** يمرّ أخضرَ
 *     بينما الكودُ الحقيقيُّ مكسور.)
 *
 * 🪤 و`shared/` يُنسخ إلى مخرَج الترجمة: `helpers.ts` يستورد `shared/phone`
 *    وهو JavaScript لا يُصدره `tsc`، فبلا النسخ يفشل التحميلُ بـ
 *    «Cannot find module '../../shared/phone'» — وهو فشلُ أداةٍ لا فشلُ كود.
 */
process.exitCode = 1;

const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { read, makeLoader, live } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

const root = path.join(__dirname, '..');
const out = path.join(root, 'node_modules', '.cache-adm-number');

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}`);
    if (!ok && detail) console.log('      ' + detail);
    ok ? pass++ : fail++;
};

console.log('\nحقلُ الرقم في اللوحة — المسحُ والأرقامُ العربية');

fs.rmSync(out, { recursive: true, force: true });
let mod;
try {
    cp.execFileSync('npx', ['tsc', path.join(root, 'src/components/admin/ui/AdmNumber.tsx'),
        '--outDir', out, '--rootDir', root, '--module', 'commonjs', '--target', 'es2020',
        '--jsx', 'react', '--skipLibCheck', '--esModuleInterop'],
    { cwd: root, stdio: 'pipe' });
    fs.cpSync(path.join(root, 'shared'), path.join(out, 'shared'), { recursive: true });
    mod = require(path.join(out, 'src/components/admin/ui/AdmNumber.js'));
} catch (e) {
    check('ترجمةُ `AdmNumber.tsx`', false, String(e.stdout || e.message).slice(0, 400));
    console.log(`\n❌ حقلُ الرقم: ${pass} ناجحاً · ${fail} فاشلاً`);
    process.exit(1);
}

const { admNumSanitize: S, admNumRead: R, admNumCommit: C, AdmNumber } = mod;
check('الوحدةُ تُصدّر المكوّنَ ودالّتيه', typeof AdmNumber === 'function' && typeof S === 'function' && typeof C === 'function');

// ── ① العيبُ الأصليّ: المسح ───────────────────────────────────────────────
// هذا هو الاختبارُ الذي يسقط لو عاد النمطُ القديم.
check('مسحُ الخانة يُبقيها فارغةً — لا يرتدّ إلى «1»', S('') === '', JSON.stringify(S('')));
check('محوُ آخر رقمٍ من «30» يُعطي «3» لا «1»', S('3') === '3', JSON.stringify(S('3')));

// ── ② الأرقامُ العربية ────────────────────────────────────────────────────
check('«٣٠» تصير «30»', S('٣٠') === '30', JSON.stringify(S('٣٠')));
check('«٧» تصير «7»', S('٧') === '7', JSON.stringify(S('٧')));
check('«١٢٣٤٥٦٧٨٩٠» كاملةً', S('١٢٣٤٥٦٧٨٩٠') === '1234567890', JSON.stringify(S('١٢٣٤٥٦٧٨٩٠')));
check('خليطٌ «٣a٥» ⇒ «35»', S('٣a٥') === '35', JSON.stringify(S('٣a٥')));
check('الرموزُ تُطرح، والفاصلةُ تبقى كما كُتبت', S('-١٢.٥ ر.س') === '12.5.' && S('١٢٫٥') === '12٫5' && S('1,250') === '1,250', JSON.stringify([S('-١٢.٥ ر.س'), S('١٢٫٥'), S('1,250')]));
{
    const both = (v) => `${R(v)}|${R(v, true)}`;
    const table = { '12.5': '12|12.5', '12,5': '12|12.5', '١٢٫٥': '12|12.5', '١٢،٥': '12|12.5', '12.': '12|12', '1,250': '1250|1250', '1،250': '1250|1250', '١،٢٥٠': '1250|1250', '1,250.75': '1250|1250.75', '١٬٢٥٠': '1250|1250', '12,345,678': '12345678|12345678', '199.999': '199|199.99', '.5': '0|0.5', '1.2.3': '1|1.2', '': 'null|null', '.': 'null|null', abc: 'null|null' };
    const wrong = Object.entries(table).filter(([k, v]) => both(k) !== v).map(([k, v]) => `«${k}» ⇐ ${both(k)} لا ${v}`);
    check(`قراءةُ المكتوب: ${Object.keys(table).length} صيغة، في حقل أعدادٍ وحقل مبلغ`, wrong.length === 0, wrong.join(' · '));
}

// ── ③ القصُّ عند الخروج وحده ──────────────────────────────────────────────
check('فارغ + min=1 ⇒ 1', C('', { min: 1, max: 3650 }) === 1, String(C('', { min: 1, max: 3650 })));
check('فارغ + fallback=7 ⇒ 7', C('', { min: 1, max: 3650, fallback: 7 }) === 7, String(C('', { min: 1, max: 3650, fallback: 7 })));
check('«30» تمرّ كما هي', C('30', { min: 1, max: 3650 }) === 30, String(C('30', { min: 1, max: 3650 })));
check('«5000» تُقصّ إلى 3650', C('5000', { min: 1, max: 3650 }) === 3650, String(C('5000', { min: 1, max: 3650 })));
check('«0» تُرفع إلى min=1', C('0', { min: 1, max: 3650 }) === 1, String(C('0', { min: 1, max: 3650 })));
check('min=0 يقبل الصفر', C('0', { min: 0 }) === 0, String(C('0', { min: 0 })));
check('نصٌّ فاسد ⇒ الافتراض', C('abc', { min: 1 }) === 1, String(C('abc', { min: 1 })));

// ── ④ الفرقُ الجوهريّ: أثناء الكتابة لا قصّ، وعند الخروج يُقصّ ────────────
// من يكتب «٣٠» وحدُّه ٢٠ يجب أن يرى «30» وهو يكتب، ثمّ «20» عند الخروج.
check('أثناء الكتابة: «٣٠» تبقى «30» ولو تجاوزت الحدّ', S('٣٠') === '30');
check('عند الخروج: «30» تُقصّ إلى 20', C(S('٣٠'), { min: 1, max: 20 }) === 20, String(C(S('٣٠'), { min: 1, max: 20 })));

// ── ⑤ المبالغ (v17.45): الحقلُ نفسُه يُكتب فيه ويُخرج منه ─────────────────
// «٫» زرُّ الكسر في لوحة أرقام الجوّال العربيّة. كانت تُحذف، فتصير «١٩٩٫٩٩» 19999: سعرُ باقةٍ أو سعرُ عرض.
const FIELD = 'src/components/admin/ui/AdmNumber.tsx';
const HELPERS = 'src/utils/helpers.ts';
const cases = (patched = {}) => {
    const load = makeLoader({ patched });
    const { AdmNumber: Field } = load(FIELD);
    const { sanitizeDecimalInput: D, normalizeArabicNumerals: N } = load(HELPERS);
    const clean = (v) => D(N(v));
    /** يكتب ما في `typed` خانةً خانة ثمّ يخرج. ما رآه أثناءها، وما أُبلغ به الأب، وما بقي في الحقل. */
    const use = (typed, props = {}) => {
        const told = [];
        const ui = live(Field, { value: 7, onChange: (n) => told.push(n), ...props });
        const input = () => ui.all((e) => e.type === 'input')[0].props;
        const seen = typed.map((v) => { input().onChange({ target: { value: v } }); ui.draw(); return input().value; });
        const during = told.length;
        input().onBlur(); ui.draw();
        return { seen, during: told.slice(0, during), after: told[told.length - 1], left: input().value, mode: input().inputMode };
    };
    const money = use(['١', '١٩', '١٩٩', '١٩٩٫', '١٩٩٫٩', '١٩٩٫٩٩'], { decimals: true });
    const dot = use(['.'], { decimals: true, min: 1 });
    const open = use(['199.'], { decimals: true });
    const whole = use(['199.99']);
    /** خانةً خانة كما يكتب الإنسان: كلُّ ضغطةٍ تُضاف إلى **ما بقي في الحقل** لا إلى ما قصده. */
    const type = (text, props) => {
        const told = [];
        const ui = live(Field, { value: 0, onChange: (n) => told.push(n), ...props });
        const input = () => ui.all((e) => e.type === 'input')[0].props;
        let kept = '';
        for (const ch of text) { input().onChange({ target: { value: kept + ch } }); ui.draw(); kept = input().value; }
        input().onBlur(); ui.draw();
        return `${kept}⇒${told[told.length - 1]}⇒${input().value}`;
    };
    const percent = { min: 0, max: 100, fallback: 0 };
    const late = use(['3', '30'], { commitOnly: true });
    const over = use(['5000'], { decimals: true, max: 100 });
    return {
        arabic: clean('١٩٩٫٩٩') === '199.99' && clean('١،٢٥٠') === '1250' && clean('١٬٢٣٤٫٥٦') === '1234.56' && clean('٫٥') === '.5',
        halalas: clean('16.') === '16.' && clean('16.999') === '16.99' && clean('1.2.3') === '1.23' && clean('١٩٩ ر.س') === '199.',
        money: money.seen.join('|') === '1|19|199|199٫|199٫9|199٫99' && money.during.join() === '1,19,199,199,199.9,199.99' && money.after === 199.99 && money.left === '199.99' && money.mode === 'decimal',
        dot: dot.seen[0] === '.' && dot.during.length === 0 && dot.after === 1 && dot.left === '1' && open.after === 199 && open.left === '199',
        whole: whole.seen[0] === '199.99' && whole.during.join() === '199' && whole.left === '199' && whole.mode === 'numeric',
        typed: ['12.5', '12,5', '١٢٫٥', '١٢،٥'].every((v) => /⇒12⇒12$/.test(type(v, percent))) && type('1,250', { min: 0 }) === '1,250⇒1250⇒1250' && type('١،٢٥٠', { min: 0, decimals: true }) === '1،250⇒1250⇒1250' && type('125', percent) === '125⇒100⇒100',
        typedMoney: type('199.99', { decimals: true }) === '199.99⇒199.99⇒199.99' && type('199,99', { decimals: true }) === '199,99⇒199.99⇒199.99' && type('1,250.5', { decimals: true }) === '1,250.5⇒1250.5⇒1250.5',
        late: late.during.length === 0 && late.after === 30,
        over: over.seen[0] === '5000' && over.after === 100,
    };
};
const NAMES = {
    arabic: '⑤ «١٩٩٫٩٩» مئةٌ وتسعةٌ وتسعون وتسعٌ وتسعون هللة، وفاصلُ الآلاف يُطرح', halalas: '⑤ الهللاتُ خانتان، والنقطةُ واحدةٌ وتبقى أثناء الكتابة',
    money: '⑤ حقلُ المبلغ يُكتب فيه بالعربيّة خانةً خانة ويصل الأبَ رقمُه', dot: '⑤ نقطةٌ وحدها لا تُبلَّغ، وعند الخروج يعود الحدُّ الأدنى',
    whole: '⑤ وحقلُ الأعداد بلا كسور', typed: '⑤ «12.5» في حقل النسبة خانةً خانة: 12 لا 125 (بأيّ فاصلةٍ كُتبت)، و«1,250» آلاف', typedMoney: '⑤ والمبلغُ خانةً خانة بنقطةٍ أو بفاصلة', late: '⑤ و`commitOnly` لا يُبلّغ قبل الخروج', over: '⑤ والحدُّ الأعلى عند الخروج وحده',
};
(async () => {
    const now = cases();
    for (const k of Object.keys(NAMES)) check(NAMES[k], now[k] === true, JSON.stringify(now));

    console.log('\n🔨 كسرات');
    const breakOf = makeBreakOf(check);
    const src = { [FIELD]: read(FIELD), [HELPERS]: read(HELPERS) };
    const on = (file, name, from, to, fell) => breakOf(name, src[file], from, to, (b) => cases({ [file]: b }), fell, Object.keys(NAMES).filter((k) => !fell.includes(k)));
    for (const run of [
        on(HELPERS, '«٫» تُحذف فيصير السعرُ مئةَ ضعف (كما كان)', "raw.replace(/\\u066B/g, '.').replace(", 'raw.replace(', ['arabic']),
        on(HELPERS, 'فاصلُ الآلاف «،» يُقرأ كسراً في سعر العرض', "/\\u066B/g, '.'", "/[\\u066B\\u060C]/g, '.'", ['arabic']),
        on(HELPERS, 'ثلاثُ خاناتٍ بعد النقطة', 'm[2].length > 2', 'm[2].length > 3', ['halalas']),
        on(FIELD, 'الفاصلةُ تُحذف أثناء الكتابة فيُلصق ما بعدها (كما كان)', '/[^\\d.,٫،٬]/g', '/[^\\d]/g', ['money', 'dot', 'whole', 'typed', 'typedMoney']),
        on(FIELD, 'الكسرُ يبقى في حقل الأعداد', 'decimals ? `.${part.slice(0, 2)}` : \'\'', '`.${part.slice(0, 2)}`', ['whole', 'typed']),
        on(FIELD, 'المبلغُ أعدادٌ صحيحة (كما كان)', 'decimals ? `.${part.slice(0, 2)}` : \'\'', "''", ['money', 'typedMoney']),
        on(FIELD, '«١،٢٥٠» لا تُقرأ آلافاً', ".replace(/،/g, ',')", '', ['typed']),
        on(FIELD, 'الفاصلةُ آلافٌ دائماً', "v.replace(/[,٫]/g, '.')", "v.replace(/,/g, '').replace('٫', '.')", ['typed', 'typedMoney']),
        on(FIELD, 'الفاصلةُ كسرٌ دائماً', "/^\\d{1,3}(,\\d{3})+(\\.\\d*)?$/.test(v)", 'false', ['typed', 'typedMoney']),
        on(FIELD, 'النقطةُ وحدها تصل الأبَ صفراً', 'if (!whole && !part) return null;', '', ['dot']),
        on(FIELD, 'يُبلَّغ الأبُ مع كلّ خانة رغم `commitOnly`', 'if (commitOnly) return;', '', ['late']),
        on(FIELD, 'الحدُّ الأعلى لا يُطبَّق', 'if (o.max !== undefined && n > o.max) n = o.max;', '', ['over', 'typed']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} حقلُ الرقم في اللوحة: ${pass} ناجحاً · ${fail} فاشلاً`);
    process.exitCode = fail ? 1 : 0;
})();
