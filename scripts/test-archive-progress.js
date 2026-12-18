#!/usr/bin/env node
/**
 * test-archive-progress.js — حارسُ أداة أرشفة سجلّ الإصدارات (v17.25)
 * ═══════════════════════════════════════════════════════════════════════════
 * `scripts/archive-progress.js` رحّلت ١٧٥ إصداراً — ٩٣ منها إلى ملفٍّ ليس لها — بخمسة عيوبٍ صامتة
 * (التفصيلُ في رأسها): إصداراتُ v15 وv16 في ملفّين اسمُهما v14 · فحصُ «لا يضيع
 * بايت» موعودٌ وغيرُ موجود · رأسٌ يُمحى · فهرسٌ ينجرف ثمّ يُدفن في جسم إصدار ·
 * وأقسامٌ ليست إصدارات تُرحَّل ملتصقة. ولم يُمسك أيٌّ منها شيء — فلا اختبار.
 *
 * يُشغّل الأداةَ الحقيقيّة (عمليّةً مستقلّة بـ`--root`) على شجراتٍ مؤقّتةٍ تحمل
 * كلَّ تلك الأشكال، ويقيس المخرَجَ **بحسابه هو** لا بتحقّق الأداة: كلُّ إصدارٍ
 * في ملفّه، والأجسامُ كما هي، والترتيبُ كما كان، والرفضُ لا يكتب بايتاً.
 *
 * 🪤 وكُسر قبل اعتماده (التفصيلُ في `progress.md`، v17.25).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const TOOL = path.join(__dirname, 'archive-progress.js');
const { archiveHeader, INDEX_HEADING } = require('./archive-progress.js');

let pass = 0;
let failed = 0;
function ok(cond, name, detail) {
    if (cond) { pass++; console.log(`  ✅ ${name}`); }
    else { failed++; console.log(`  ❌ ${name}${detail ? `\n       ${detail}` : ''}`); }
}

const temps = [];
function tree(files) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-arch-'));
    temps.push(dir);
    for (const [rel, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), text);
    }
    return dir;
}
function run(dir, ...args) {
    const r = spawnSync(process.execPath, [TOOL, `--root=${dir}`, ...args], { encoding: 'utf8' });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
}
/** كلُّ ملفّات الشجرة: المسارُ ⇐ النصّ. */
function snap(dir) {
    const out = {};
    const walk = (rel) => {
        for (const f of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
            const r = rel ? `${rel}/${f.name}` : f.name;
            if (f.isDirectory()) walk(r); else out[r] = fs.readFileSync(path.join(dir, r), 'utf8');
        }
    };
    walk('');
    return out;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** يقرأ ملفّاً من الشجرة، و'' إن غاب — فيُبلَّغ الغيابُ فشلاً لا انهياراً. */
const read = (dir, rel) => { try { return fs.readFileSync(path.join(dir, rel), 'utf8'); } catch { return ''; } };

/** يقسم كما تقسم الأداة: من سطر `## vN` إلى ما قبل التالي. */
function entries(text) {
    const lines = text.split('\n');
    const at = [];
    lines.forEach((l, i) => { if (/^## v\d/.test(l)) at.push(i); });
    return at.map((s, k) => lines.slice(s, k + 1 < at.length ? at[k + 1] : lines.length).join('\n').replace(/\n+$/, ''));
}
const titles = (text) => entries(text).map((b) => b.split('\n')[0].replace(/^## (v[^ ]+).*$/, '$1'));
const indexCount = (text) => text.split('\n').filter((l) => l === INDEX_HEADING).length;

// ── المُدخَل: كلُّ أشكال العيوب الخمسة ─────────────────────────────────────
const E = (v, extra = '') => `## v${v} — عنوانُ ${v}\n\nنصُّ ${v} بسطرين،\nوالثاني هنا.${extra}\n\n---`;
const HEAD = '# TAKI — سجل الإصدارات 📊\n\n> مقدّمةٌ تبقى كما هي.\n> سطرُها الثاني.';
const OLD_INDEX = (rows) => `${INDEX_HEADING}\n\n> أحدث 12 إصداراً هنا؛ وما قبلها مُرحَّل.\n\n${rows}\n\n---\n\n`;
const CODE = '\n\n```md\n## قسمٌ داخل سياج كود — ليس قسماً\n```';

const BASE = {
    // ④ الفهرسُ منجرفٌ إلى الوسط · وv17 جديد فوقه · وv16.51 تحته
    'progress.md': `${HEAD}\n\n${E('17.03')}\n\n${E('17.02', CODE)}\n\n${E('17.01')}\n\n` +
        OLD_INDEX('- [`progress/archive-v14.0-v14.49.md`](progress/archive-v14.0-v14.49.md) — v15.46 ← v16.45 (34 إصداراً)') +
        `${E('16.51')}\n\n${E('16.49')}\n\n${E('16.47')}\n`,
    // ① ③ ملفٌّ اسمُه v14 بلا رأس، فيه v16 وv15 وv14
    'progress/archive-v14.0-v14.49.md': `${E('16.45')}\n\n${E('15.10')}\n\n${E('14.20')}\n\n${E('14.00')}\n\n`,
    // ① ④ ⑤ ملفٌّ اسمُه v14.50-v14.69 بلا رأس، فيه فهرسان مدفونان وترتيبٌ مقلوبٌ أصيل
    'progress/archive-v14.50-v14.69.md': `## v15.96–v16.00 — مدى\n\nنصُّ المدى.\n\n## 📌 قواعد ثابتة\n\n- قاعدةٌ رُحِّلت قديماً.\n\n---\n\n` +
        OLD_INDEX('- [`progress/archive-v13.md`](progress/archive-v13.md) — v13.92 ← v13.99 (2 إصداراً)') +
        OLD_INDEX('- [`progress/archive-v14.50-v14.69.md`](progress/archive-v14.50-v14.69.md) — v14.73 ← v14.95 (24 إصداراً)') +
        `${E('15.58a–d')}\n\n${E('15.59–63')}\n\n${E('14.73')}\n`,
    'progress/archive-v13.md': `${archiveHeader('archive-v13.md')}\n\n${E('13.99')}\n\n${E('13.92')}\n\n`,
    'progress/archive-v12-old.md': `${E('12.40')}\n`,
};

const EXPECT = {
    'archive-v17.0-v17.49.md': ['v17.01'],
    'archive-v16.50-v16.99.md': ['v16.51'],
    'archive-v16.0-v16.49.md': ['v16.49', 'v16.47', 'v16.45'],
    'archive-v15.50-v15.99.md': ['v15.96–v16.00', 'v15.58a–d', 'v15.59–63'],
    'archive-v15.0-v15.49.md': ['v15.10'],
    'archive-v14.50-v14.99.md': ['v14.73'],
    'archive-v14.0-v14.49.md': ['v14.20', 'v14.00'],
    'archive-v13.md': ['v13.99', 'v13.92'],
    'archive-v10-v12.md': ['v12.40'],
};

/** كلُّ أجسام المُدخَل بعد نزع كتل الفهرس — ما يجب أن يبقى حرفاً بحرف. */
function bodiesOf(files) {
    const all = [];
    for (const text of Object.values(files)) {
        const lines = text.split('\n');
        const kept = [];
        for (let i = 0; i < lines.length; i++) {
            if (lines[i] !== INDEX_HEADING) { kept.push(lines[i]); continue; }
            while (lines[i] !== '---') i++;
            if (lines[i + 1] === '') i++;
        }
        all.push(...entries(kept.join('\n')));
    }
    return all.sort();
}

console.log('\n🗂 أداةُ أرشفة سجلّ الإصدارات\n');

// ① قبل الإصلاح: --check يرى العيوب كلَّها
{
    const dir = tree(BASE);
    const r = run(dir, '--check');
    ok(r.code === 1, 'ق١ --check يُفشل على أرشيفٍ في غير نطاقه', `الخروج ${r.code}`);
    ok(/archive-v14\.0-v14\.49\.md ليس على صورته \(خارج نطاقه: إصداران · بلا رأس\)/.test(r.out),
        'ق١ ويُسمّي الملفَّ وما فيه: خارج نطاقه · بلا رأس', r.out.split('\n').filter((l) => l.includes('v14.0-v14.49')).join(' | '));
    ok(/archive-v14\.50-v14\.69\.md ملفٌّ بائد/.test(r.out), 'ق١ ويُسمّي الملفَّ البائد');
    ok(/فهرسُ progress\.md لا يطابق/.test(r.out), 'ق١ ويرى أن الفهرس لا يطابق');
}

// ② التشغيل الحقيقيّ
{
    const dir = tree(BASE);
    const before = snap(dir);
    const r = run(dir, '--keep=2');
    const after = snap(dir);
    ok(r.code === 0, 'ق٢ الترحيلُ ينجح', r.out);

    const main = after['progress.md'] || '';
    ok(main.startsWith(`${HEAD}\n\n## v17.03`), 'ق٢ المقدّمةُ كما هي، وأحدثُ إصدارٍ تحتها مباشرةً');
    ok(same(titles(main), ['v17.03', 'v17.02']), 'ق٢ progress.md يحمل أحدثَ اثنين وحدهما', titles(main).join(' '));
    ok(indexCount(main) === 1 && /\n## 🗂 الأرشيف\n[^]*\n---\n$/.test(main) && !/\n## v/.test(main.slice(main.indexOf(INDEX_HEADING))),
        'ق٢ فهرسٌ واحدٌ في الذيل (لا ينجرف حين يُضاف إصدارٌ في الأعلى)');

    const archived = Object.keys(after).filter((f) => f.startsWith('progress/')).map((f) => f.slice(9)).sort();
    ok(same(archived, Object.keys(EXPECT).sort()), 'ق٢ ملفّاتُ الأرشيف بنطاقاتها — والبائدُ حُذف', archived.join(' '));
    for (const [file, list] of Object.entries(EXPECT)) {
        const text = after[`progress/${file}`] || '';
        ok(same(titles(text), list), `ق٢ ${file}: ${list.join(' · ')}`, titles(text).join(' · '));
        ok(text.startsWith(`${archiveHeader(file)}\n\n## v`) && indexCount(text) === 0, `ق٢ ${file}: رأسٌ قياسيّ ولا فهرسَ مدفون`);
    }
    ok(same(bodiesOf(before), bodiesOf(after)), 'ق٢ كلُّ جسمٍ كما كان حرفاً بحرف (بعد نزع الفهارس وحدها)');
    ok((after['progress/archive-v15.50-v15.99.md'] || '').includes('## 📌 قواعد ثابتة\n\n- قاعدةٌ رُحِّلت قديماً.'),
        'ق٢ القسمُ الملتصق قديماً في الأرشيف باقٍ في مكانه (لا يُحذف تاريخ)');
    const rows = main.split('\n').filter((l) => l.startsWith('- [`progress/'));
    ok(rows.length === Object.keys(EXPECT).length, 'ق٢ الفهرسُ يُدرج كلَّ ملفّات الأرشيف لا ملفّاتِ الجولة', `${rows.length} سطراً`);
    ok(rows.some((l) => l.includes('archive-v16.0-v16.49.md') && l.includes('من v16.45 إلى v16.49') && l.endsWith('· 3 إصدارات'))
        && rows.some((l) => l.includes('archive-v15.0-v15.49.md') && l.includes('— v15.10 ·') && l.endsWith('· إصدار واحد'))
        && rows.some((l) => l.includes('archive-v14.0-v14.49.md') && l.endsWith('· إصداران')),
        'ق٢ مدى كلّ ملفٍّ وعددُه مصوغاً بالعربية (١ · ٢ · ٣)', rows.join('\n       '));
    ok(rows[0].includes('v17.0-v17.49') && rows[rows.length - 1].includes('v10-v12'), 'ق٢ الفهرسُ الأحدثُ أوّلاً');

    // ③–⑤ مبنيّةٌ على نجاح ②: إن فشل لا تُبنى على شجرةٍ ناقصة (ولا تمرّ بصمت)
    if (r.code !== 0) ok(false, 'ق٣–ق٥ لم تُجرَ لأن ق٢ فشل');
    else {
    // ③ خمولُ التكرار — وأن --check يرضى بعده
    const r2 = run(dir, '--keep=2');
    ok(r2.code === 0 && same(snap(dir), after) && /لا تغيير/.test(r2.out), 'ق٣ تشغيلٌ ثانٍ لا يغيّر بايتاً');
    const c = run(dir, '--check');
    ok(c.code === 0, 'ق٣ --check يرضى بعد الترحيل', c.out);

    // ④ إصدارٌ جديد في الأعلى لا يُفسد الفهرس، وترحيلُه يذهب إلى رأس نطاقه
    fs.writeFileSync(path.join(dir, 'progress.md'), main.replace('\n\n## v17.03', `\n\n${E('17.04')}\n\n## v17.03`));
    ok(run(dir, '--check').code === 0, 'ق٤ إضافةُ إصدارٍ في الأعلى تُبقي --check راضياً');
    ok(run(dir, '--keep=2').code === 0 && same(titles(read(dir, 'progress/archive-v17.0-v17.49.md')), ['v17.02', 'v17.01']),
        'ق٤ والمُرحَّلُ الجديدُ في رأس ملفّه، فوق الأقدم');

    // ⑤ --check يمسك فهرساً يكذب وفهرساً غائباً
    const m2 = read(dir, 'progress.md');
    fs.writeFileSync(path.join(dir, 'progress.md'), m2.replace('· 3 إصدارات', '· 4 إصدارات'));
    const lie = run(dir, '--check');
    ok(lie.code === 1 && /فهرسُ progress\.md لا يطابق/.test(lie.out), 'ق٥ فهرسٌ لا يطابق الأرشيف ⇒ --check يُفشل');
    fs.writeFileSync(path.join(dir, 'progress.md'), m2.slice(0, m2.indexOf(`\n\n${INDEX_HEADING}`)) + '\n');
    const gone = run(dir, '--check');
    ok(gone.code === 1 && /لا فهرسَ في progress\.md/.test(gone.out), 'ق٥ فهرسٌ محذوف ⇒ --check يُفشل');
    fs.writeFileSync(path.join(dir, 'progress.md'), m2);
    const moved = read(dir, 'progress/archive-v15.0-v15.49.md');
    fs.writeFileSync(path.join(dir, 'progress/archive-v14.0-v14.49.md'),
        read(dir, 'progress/archive-v14.0-v14.49.md').replace(/\n$/, '') + '\n\n' + entries(moved)[0] + '\n');
    fs.writeFileSync(path.join(dir, 'progress/archive-v15.0-v15.49.md'), moved.replace(entries(moved)[0], E('15.11')));
    const stray = run(dir, '--check');
    ok(stray.code === 1 && /archive-v14\.0-v14\.49\.md ليس على صورته \(خارج نطاقه: إصدار واحد\)/.test(stray.out), 'ق٥ إصدارٌ نُقل باليد إلى غير ملفّه ⇒ --check يسمّيه');
    }
}

// ⑥ السقف
{
    // ٣٢٠ ك.ب في إصدارٍ واحد (لا يُرحَّل منه شيء) — والفهرسُ قانونيّ، فالسقفُ وحده يُفشل
    const dir = tree({ 'progress.md': `${HEAD}\n\n${E('17.01', `\n${'ن'.repeat(160 * 1024)}`)}\n` });
    const w = run(dir);
    ok(w.code === 1 && /ما زال \d+KB فوق السقف/.test(w.out), 'ق٦ ترحيلٌ لا يُنزل الملفَّ تحت السقف يقول ذلك ويُفشل');
    const big = run(dir, '--check');
    const bullets = big.out.split('\n').filter((l) => l.startsWith('   • '));
    ok(big.code === 1 && bullets.length === 1 && /تجاوز السقف 300KB/.test(bullets[0]), 'ق٦ ملفٌّ فوق ٣٠٠ ك.ب ⇒ --check يُفشل للسقف وحده', bullets.join(' | '));
    const small = tree({ 'progress.md': `${HEAD}\n\n${E('17.01')}\n` });
    run(small);
    const c = run(small, '--check');
    ok(c.code === 0 && /لا أرشيفَ بعد/.test(read(small, 'progress.md')), 'ق٦ وبلا أرشيفٍ إطلاقاً: فهرسٌ يقول ذلك، و--check راضٍ', c.out);
}

// ⑦ الرفضُ لا يكتب بايتاً
function refuses(name, files, args, pattern) {
    const dir = tree(files);
    const before = snap(dir);
    const r = run(dir, ...args);
    ok(r.code === 1 && pattern.test(r.out) && /لم يُكتب شيء/.test(r.out) && same(snap(dir), before), name, r.out.trim().split('\n').slice(0, 3).join(' | '));
}
refuses('ق٧ قسمٌ ليس إصداراً في progress.md ⇒ رفضٌ يسمّيه',
    { 'progress.md': `${HEAD}\n\n${E('17.02')}\n\n${E('17.01')}\n\n## 📌 ملاحظاتٌ ثابتة\n\n- لا تُرحَّل ملتصقة.\n` },
    ['--keep=1'], /«## 📌 ملاحظاتٌ ثابتة» داخل v17\.01/);
refuses('ق٧ رأسُ أرشيفٍ غيرُ قياسيّ ⇒ رفض (كان سيُمحى)',
    { 'progress.md': `${HEAD}\n\n${E('17.02')}\n\n${E('17.01')}\n`, 'progress/archive-v16.0-v16.49.md': `# ملاحظاتٌ يدويّة لا تُمحى\n\n${E('16.01')}\n` },
    ['--keep=1'], /رأسُه ليس الرأسَ القياسيّ/);
refuses('ق٧ كتلةُ فهرسٍ فيها ما ليس فهرساً ⇒ رفض',
    { 'progress.md': `${HEAD}\n\n${E('17.02')}\n\n${E('17.01')}\n\n${INDEX_HEADING}\n\n> فهرس.\n\nملاحظةٌ كُتبت تحت الفهرس باليد.\n\n---\n` },
    ['--keep=1'], /فيها ما ليس فهرساً/);
refuses('ق٧ عنوانٌ بلا رقمٍ فرعيّ ⇒ رفض (لا ملفَّ نطاقٍ له)',
    { 'progress.md': `${HEAD}\n\n${E('17.02')}\n\n## v17 — بلا رقمٍ فرعيّ\n\nنصّ.\n` },
    ['--keep=1'], /بلا رقم إصدارٍ صالح/);
{
    const dir = tree({ 'progress.md': `${HEAD}\n\n${E('17.02')}\n\n## v17 — بلا رقمٍ فرعيّ\n\nنصّ.\n` });
    const r = run(dir, '--check');
    ok(r.code === 1 && /عنوانٌ بلا رقم إصدارٍ صالح: «## v17 — بلا رقمٍ فرعيّ»/.test(r.out), 'ق٧ و--check يمسكه قبل أن يحين ترحيلُه', r.out);
}
refuses('ق٧ معاملٌ غيرُ معروف ⇒ رفض (لا يُتجاهَل بصمت)',
    { 'progress.md': `${HEAD}\n\n${E('17.02')}\n\n${E('17.01')}\n` },
    ['--keep', '1'], /معاملٌ غيرُ معروف/);

// ⑧ عنوانٌ داخل سياج كود ليس قسماً (لا رفضَ كاذب)
{
    const dir = tree({ 'progress.md': `${HEAD}\n\n${E('17.02')}\n\n${E('17.01', CODE)}\n` });
    const r = run(dir, '--keep=1');
    ok(r.code === 0 && titles(read(dir, 'progress/archive-v17.0-v17.49.md'))[0] === 'v17.01',
        'ق٨ «## …» داخل سياج كود لا يُعدّ قسماً غريباً', r.out.trim().split('\n')[0]);
}

// ⑨ الوصل: الفحصُ في سلسلة البناء، والاختبارُ في npm test
{
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts;
    ok(/(^|&& )node scripts\/archive-progress\.js --check &&/.test(pkg.build), 'ر١ `archive-progress.js --check` في سلسلة البناء');
    ok(/(^|&& )node scripts\/test-archive-progress\.js( &&|$)/.test(pkg.test), 'ر٢ هذا الاختبارُ في `npm test`');
}

for (const d of temps) fs.rmSync(d, { recursive: true, force: true });
console.log(`\n${failed ? '❌' : '✅'} ${pass} ناجحاً · ${failed} فاشلاً\n`);
process.exit(failed ? 1 : 0);
