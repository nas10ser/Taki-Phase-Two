#!/usr/bin/env node
/**
 * archive-progress.js — سجلّ الإصدارات لا يكبر بلا حدّ (v14.84 · أُعيد بناؤه v17.25)
 * ═══════════════════════════════════════════════════════════════════════════
 * يُبقي أحدث `KEEP` إصداراً في `progress.md`، ويُرحّل ما قبلها إلى `progress/` —
 * ملفٌّ لكلّ نصفِ إصدارٍ رئيسيّ (`archive-v16.0-v16.49.md` · `archive-v16.50-v16.99.md`)
 * — ويكتب في **ذيل** `progress.md` فهرساً بكلّ ملفّات الأرشيف.
 *
 * 🪤 لماذا أُعيد بناؤه (v17.25) — خمسةُ عيوبٍ مقيسة، وكلُّها صامتة:
 *  ① `band()` كان يقرأ الرقمَ الفرعيّ وحده، فدخل كلُّ ما بعد v14 ملفّين اسمُهما
 *     v14: ٦٢ إصداراً من v15 و٣١ من v16 في `archive-v14.*` قبل هذا الإصلاح.
 *  ② فحصُ «لا يضيع بايت» الموعودُ في هذا الرأس **لم يكن في الكود**: `movedBytes`
 *     يُجمع ولا يُقارَن بشيء.
 *  ③ رأسُ ملفّ الأرشيف يُمحى عند ثاني ترحيلٍ إليه (يُنزع رأسُ الموجود ولا يُكتب
 *     غيرُه) — فملفّا v14 كانا بلا رأسٍ أصلاً.
 *  ④ الفهرسُ كان يُكتب تحت المقدّمة، والإصداراتُ الجديدة تُضاف فوقه، فانجرف إلى
 *     وسط الملفّ (وُجد بعد ٢٧ إصداراً) — ثمّ رُحِّل **داخل جسم إصدار**: فهرسان
 *     قديمان كانا مدفونين في v15.83. ولم يكن يُدرج إلّا ملفّاتِ الجولة نفسِها.
 *  ⑤ أيُّ قسمٍ `## ` ليس إصداراً يُرحَّل ملتصقاً بالإصدار الذي فوقه، بلا إنذار
 *     (هكذا دخل «سجلُّ v10–v11» كاملاً إلى `archive-v13.md`).
 *
 * ما يفعله الآن، بهذا الترتيب:
 *  · يقرأ كلَّ الإصدارات — الحيَّ والأرشيفَ معاً — ويوزّعها بالرقمين الرئيسيّ
 *    والفرعيّ، فتشغيلٌ واحدٌ **يُصلح** ما رحّله خطأٌ قبله. والترتيبُ كما كان:
 *    المُرحَّلُ من الملفّ الحيّ أوّلاً (هو الأحدث)، ثمّ ما في الأرشيف بترتيبه.
 *  · **يرفض بلا أيّ كتابة** ما كان سيُمحى أو يُلصق: قسماً ليس إصداراً في
 *    `progress.md` · رأساً غيرَ قياسيّ في أرشيف · كتلةَ فهرسٍ فيها ما ليس فهرساً ·
 *    عنواناً بلا رقم إصدار.
 *  · **يتحقّق قبل أن يكتب**: أجسامُ الإصدارات بعد = قبل، جسماً جسماً (أقوى من
 *    جمع البايتات)، وكلُّ إصدارٍ في ملفّ نطاقه، والترتيبُ والمقدّمةُ كما هما.
 *  · يكتب كلَّ ملفٍّ بملفٍّ مؤقّتٍ ثمّ إعادةِ تسمية، ويحذف البائدَ **بعدها**، ثمّ
 *    **يُعيد القراءة من القرص** ويُعيد التحقّق كلَّه.
 *  · **خاملُ التكرار**: تشغيلٌ ثانٍ لا يغيّر بايتاً.
 *
 * التشغيل:  node scripts/archive-progress.js [--keep=12] [--check] [--root=DIR]
 *   --check  يقرأ فقط (وهو في سلسلة البناء)، ويُفشل إن: تجاوز `progress.md` السقف ·
 *            أو فيه قسمٌ ليس إصداراً · أو لم يكن الأرشيفُ على صورته (إصدارٌ في غير
 *            ملفّه · رأسٌ ناقص · فهرسٌ مدفون · ملفٌّ بائد) · أو لم يطابق الفهرسُ
 *            ملفّاتِ الأرشيف. والعلاجُ واحد: `node scripts/archive-progress.js`.
 *   --root   للاختبار وحده (`scripts/test-archive-progress.js`).
 */

const fs = require('fs');
const path = require('path');
const { arCount } = require('../shared/arPlural');

const MAX_KB = 300;                 // سقفُ الملفّ الحيّ — تجاوزُه يُفشل --check
const MAIN = 'progress.md';
const DIR = 'progress';
const VERSION_LINE = /^## v\d/;
const INDEX_HEADING = '## 🗂 الأرشيف';
const VERSIONS = { one: 'إصدار واحد', two: 'إصداران', twoGen: 'إصدارين', few: 'إصدارات', many: 'إصداراً' };
const nVersions = (n) => arCount(n, VERSIONS);

let wrote = false;
function fail(msg) {
    console.error(`\n❌ ${msg}\n`);
    console.error(wrote
        ? '   ⚠️ كُتبت ملفّاتٌ قبل هذا الخطأ — أعِدها بـ`git checkout -- progress.md progress/`.\n'
        : '   لم يُكتب شيء.\n');
    process.exit(1);
}

// ── القراءة ─────────────────────────────────────────────────────────────────

/** رأسٌ + إصدارات؛ كلُّ إصدارٍ من سطر `## vN` إلى ما قبل التالي، بلا أسطرٍ فارغةٍ في ذيله. */
function split(text) {
    const lines = text.split('\n');
    const at = [];
    lines.forEach((l, i) => { if (VERSION_LINE.test(l)) at.push(i); });
    const head = lines.slice(0, at.length ? at[0] : lines.length).join('\n').replace(/\n+$/, '');
    const entries = at.map((start, k) => ({
        title: lines[start],
        body: lines.slice(start, k + 1 < at.length ? at[k + 1] : lines.length).join('\n').replace(/\n+$/, ''),
    }));
    return { head, entries };
}

/** `## v15.96–v16.00 — …` ⇒ { major: 15, minor: 96, label: 'v15.96' } — بالحشو كما كُتب. */
function versionOf(title) {
    const m = /^## v(\d+)\.(\d+)/.exec(title);
    if (!m || +m[2] > 99) fail(`عنوانٌ بلا رقم إصدارٍ صالح: «${title.slice(0, 70)}» — لا أعرف ملفَّ نطاقه.`);
    return { major: +m[1], minor: +m[2], label: `v${m[1]}.${m[2]}` };
}

/** ملفُّ النطاق: نصفُ إصدارٍ رئيسيّ لكلّ ملفّ (وما قبل v14 كما كان). */
function bandOf(title) {
    const { major, minor } = versionOf(title);
    if (major < 13) return 'archive-v10-v12.md';
    if (major === 13) return 'archive-v13.md';
    return minor < 50 ? `archive-v${major}.0-v${major}.49.md` : `archive-v${major}.50-v${major}.99.md`;
}

/** الأحدثُ أوّلاً: `archive-v16.50-…` قبل `archive-v16.0-…` قبل `archive-v15.50-…`. */
function bandRank(file) {
    const m = /^archive-v(\d+)(?:\.(\d+))?/.exec(file);
    return m ? Number(m[1]) * 1000 + Number(m[2] || 0) : -1;
}

/** الرأسُ القياسيّ — نصُّه كما كتبته النسخةُ الأولى حرفاً بحرف (رأسُ `archive-v13.md` يطابقه). */
function archiveHeader(file) {
    return `# أرشيف سجلّ الإصدارات — ${file.replace(/^archive-/, '').replace(/\.md$/, '')}\n\n` +
        '> رُحِّلت من `progress.md` ليبقى الملفّ الحيّ قابلاً للقراءة في جلسة\n' +
        '> واحدة. الأحدث في الأعلى، والمحتوى كما هو حرفاً بحرف.\n\n---';
}

/**
 * ينزع كتلَ الفهرس أينما وقعت ويُعيدها. الكتلة: سطرُ العنوان ⇐ أسطرٌ فارغة أو `> …` أو
 * `- [\`progress/…` ⇐ سطرُ `---` (وسطرٌ فارغٌ بعده). أيُّ سطرٍ آخر داخلها يُوقف كلَّ شيء:
 * حذفُها كان سيمحو ما ليس فهرساً.
 */
function stripIndex(text, where) {
    const lines = text.split('\n');
    const kept = [];
    const blocks = [];
    for (let i = 0; i < lines.length; i++) {
        if (lines[i] !== INDEX_HEADING) { kept.push(lines[i]); continue; }
        let j = i + 1;
        for (; j < lines.length && lines[j] !== '---'; j++) {
            const l = lines[j];
            if (l !== '' && !l.startsWith('> ') && !l.startsWith('- [`progress/')) {
                fail(`${where}: كتلةُ الفهرس (سطر ${i + 1}) فيها ما ليس فهرساً في سطر ${j + 1}: «${l.slice(0, 60)}» — حذفُها كان سيمحوه.`);
            }
        }
        if (j === lines.length) fail(`${where}: كتلةُ الفهرس (سطر ${i + 1}) بلا خطّ ختامٍ \`---\`.`);
        blocks.push(lines.slice(i, j + 1).join('\n') + '\n');
        i = j;
        if (lines[i + 1] === '') i++;
    }
    return { text: kept.join('\n'), blocks };
}

/** أقسامُ `## ` التي ليست إصداراً — كانت تُرحَّل ملتصقةً بالإصدار الذي فوقها. (ما داخل سياجِ كودٍ ليس قسماً.) */
function foreignSections(entries) {
    const found = [];
    for (const e of entries) {
        let fence = null;
        e.body.split('\n').forEach((l, k) => {
            const f = /^ {0,3}(`{3,}|~{3,})/.exec(l);
            if (fence) {
                if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
                return;
            }
            if (f) { fence = f[1]; return; }
            if (k > 0 && /^## /.test(l)) found.push(`«${l.slice(0, 50)}» داخل ${versionOf(e.title).label}`);
        });
    }
    return found;
}

function load(root) {
    const mainPath = path.join(root, MAIN);
    if (!fs.existsSync(mainPath)) fail(`لا أجد ${mainPath}`);
    const mainRaw = fs.readFileSync(mainPath, 'utf8');
    const mi = stripIndex(mainRaw, MAIN);
    const main = split(mi.text);
    if (!main.entries.length) fail('لم أجد أيَّ إصدارٍ بصيغة «## vXX.YY» في progress.md.');

    const dir = path.join(root, DIR);
    const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^archive-.+\.md$/.test(f)).sort() : [];
    const archives = names.map((file) => {
        const raw = fs.readFileSync(path.join(dir, file), 'utf8');
        const s = stripIndex(raw, `${DIR}/${file}`);
        const parsed = split(s.text);
        if (parsed.head !== '' && parsed.head !== archiveHeader(file)) {
            fail(`${DIR}/${file}: رأسُه ليس الرأسَ القياسيّ، وإعادةُ كتابته كانت ستمحو ما فيه:\n   «${parsed.head.slice(0, 160)}»`);
        }
        return { file, raw, entries: parsed.entries, buried: s.blocks.length, headed: parsed.head !== '' };
    });
    return { mainRaw, main, mainIndex: mi.blocks, archives };
}

const allBodies = (state) => [...state.main.entries, ...state.archives.flatMap((a) => a.entries)].map((e) => e.body);

/** null إن تساوت المجموعتان عنصراً عنصراً (بالتكرار)، وإلّا وصفُ أوّل فرق. */
function multisetDiff(before, after) {
    const n = new Map();
    for (const x of before) n.set(x, (n.get(x) || 0) + 1);
    for (const x of after) n.set(x, (n.get(x) || 0) - 1);
    for (const [x, c] of n) if (c !== 0) return `${c > 0 ? 'ضاع' : 'زاد'}: «${x.split('\n')[0].slice(0, 70)}»`;
    return null;
}

// ── الصورة القانونيّة ───────────────────────────────────────────────────────

function indexBlock(list) {
    const key = (v) => v.major * 100 + v.minor;
    const rows = list.map(([file, entries]) => {
        const vs = entries.map((e) => versionOf(e.title));
        const lo = vs.reduce((a, b) => (key(b) < key(a) ? b : a));
        const hi = vs.reduce((a, b) => (key(b) > key(a) ? b : a));
        const span = lo.label === hi.label ? hi.label : `من ${lo.label} إلى ${hi.label}`;
        return `- [\`${DIR}/${file}\`](${DIR}/${file}) — ${span} · ${nVersions(entries.length)}`;
    });
    return [
        INDEX_HEADING,
        '',
        '> ما قبل الإصدارات أعلاه مُرحَّلٌ إلى `progress/` حرفاً بحرف، ليبقى هذا الملفّ',
        '> قابلاً للقراءة في جلسةٍ واحدة — والأحدثُ في أعلى كلّ ملفّ. يكتب هذا الفهرسَ',
        '> `node scripts/archive-progress.js`، ويحرسه `--check` في البناء: لا يُحرَّر باليد.',
        '',
        ...(rows.length ? rows : ['> لا أرشيفَ بعد.']),
        '',
        '---',
        '',
    ].join('\n');
}

/** يُبقي أوّلَ `keepN` إصداراً، ويوزّع الباقي والأرشيفَ كلَّه على ملفّات النطاق. */
function layout(state, keepN) {
    const keep = state.main.entries.slice(0, keepN);
    const move = state.main.entries.slice(keepN);
    const bands = new Map();
    const put = (e) => {
        const f = bandOf(e.title);
        if (!bands.has(f)) bands.set(f, []);
        bands.get(f).push(e);
    };
    move.forEach(put);                                       // الأحدث: من الملفّ الحيّ أوّلاً
    state.archives.forEach((a) => a.entries.forEach(put));   // ثمّ الأرشيف بترتيبه (الملفّاتُ بأسمائها)
    const files = [...bands.keys()].sort((a, b) => bandRank(b) - bandRank(a));
    const archives = new Map(files.map((f) => [f, `${archiveHeader(f)}\n\n${bands.get(f).map((e) => e.body).join('\n\n')}\n`]));
    const index = indexBlock(files.map((f) => [f, bands.get(f)]));
    const main = `${state.main.head}\n\n${keep.map((e) => e.body).join('\n\n')}\n\n${index}`;
    return { keep, move, bands, archives, index, main };
}

/** يفحص المُخرَجَ المُولَّد قبل أن يُكتب. */
function verify(state, L) {
    const problems = [];
    const after = [];

    const m = stripIndex(L.main, `${MAIN} (المُولَّد)`);
    if (m.blocks.length !== 1 || m.blocks[0] !== L.index || !L.main.endsWith(L.index)) {
        problems.push('progress.md المُولَّد: الفهرسُ ليس كتلةً واحدةً في ذيله');
    }
    const ms = split(m.text);
    if (ms.head !== state.main.head) problems.push('progress.md المُولَّد: المقدّمةُ تغيّرت');
    if (ms.entries.map((e) => e.body).join('\0') !== L.keep.map((e) => e.body).join('\0')) {
        problems.push('progress.md المُولَّد: الإصداراتُ الباقية ليست هي أو ليست بترتيبها');
    }
    after.push(...ms.entries.map((e) => e.body));

    const sources = [L.move, ...state.archives.map((a) => a.entries)];
    for (const [file, text] of L.archives) {
        const s = stripIndex(text, `${DIR}/${file} (المُولَّد)`);
        if (s.blocks.length) problems.push(`${file}: فهرسٌ داخل الأرشيف`);
        const p = split(s.text);
        if (p.head !== archiveHeader(file)) problems.push(`${file}: الرأسُ ليس قياسياً`);
        for (const e of p.entries) {
            if (bandOf(e.title) !== file) problems.push(`${file}: «${e.title.slice(0, 50)}» في غير ملفّ نطاقه`);
        }
        after.push(...p.entries.map((e) => e.body));
        // ما جاء من مصدرٍ واحدٍ يبقى بترتيبه (يُتخطّى إن تكرّر جسمٌ بعينه — لا يقع عملياً)
        const pos = new Map(p.entries.map((e, i) => [e.body, i]));
        if (pos.size !== p.entries.length) continue;
        for (const src of sources) {
            let last = -1;
            for (const e of src) {
                if (!pos.has(e.body)) continue;
                if (pos.get(e.body) < last) { problems.push(`${file}: تبدّل ترتيبُ «${e.title.slice(0, 40)}»`); break; }
                last = pos.get(e.body);
            }
        }
    }
    const diff = multisetDiff(allBodies(state), after);
    if (diff) problems.push(`المحتوى لم يُحفظ كاملاً — ${diff}`);
    return problems;
}

/** ما يجعل الحالةَ على القرص غيرَ قانونيّة — بلا ترحيل. (السقفُ يُحسب منفصلاً.) */
function structureProblems(state) {
    const problems = foreignSections(state.main.entries)
        .map((f) => `قسمٌ ليس إصداراً سيُرحَّل ملتصقاً بإصدار: ${f}`);
    // عنوانٌ معطوبٌ في الملفّ الحيّ يمرّ حتى يحين ترحيلُه — فيُمسك هنا قبل ذلك
    for (const e of state.main.entries) {
        const m = /^## v(\d+)\.(\d+)/.exec(e.title);
        if (!m || +m[2] > 99) problems.push(`عنوانٌ بلا رقم إصدارٍ صالح: «${e.title.slice(0, 70)}»`);
    }
    const L = layout(state, state.main.entries.length);
    for (const [file, text] of L.archives) {
        const a = state.archives.find((x) => x.file === file);
        if (!a) { problems.push(`${DIR}/${file} غيرُ موجود — و${nVersions(L.bands.get(file).length)} من نطاقه في ملفٍّ آخر`); continue; }
        if (a.raw === text) continue;
        const why = [];
        const stray = a.entries.filter((e) => bandOf(e.title) !== file).length;
        if (stray) why.push(`خارج نطاقه: ${nVersions(stray)}`);
        if (!a.headed) why.push('بلا رأس');
        if (a.buried) why.push(`فهرسٌ مدفون ×${a.buried}`);
        problems.push(`${DIR}/${file} ليس على صورته${why.length ? ` (${why.join(' · ')})` : ''}`);
    }
    for (const a of state.archives) {
        if (!L.archives.has(a.file)) problems.push(`${DIR}/${a.file} ملفٌّ بائد — اسمُه ليس نطاقاً، أو فرغ`);
    }
    if (state.mainIndex.length === 0) problems.push('لا فهرسَ في progress.md');
    else if (state.mainIndex.length > 1) problems.push(`كتلُ الفهرس في progress.md: ${state.mainIndex.length} — والمتوقَّع واحدة`);
    else if (state.mainIndex[0] !== L.index) problems.push('فهرسُ progress.md لا يطابق ملفّات الأرشيف');
    return problems;
}

const kbOf = (text) => Buffer.byteLength(text, 'utf8') / 1024;

// ── التشغيل ─────────────────────────────────────────────────────────────────

function main(argv) {
    const unknown = argv.filter((a) => a !== '--check' && !/^--(keep|root)=./.test(a));
    if (unknown.length) fail(`معاملٌ غيرُ معروف: ${unknown.join(' ')} — المعروف: --check · --keep=N · --root=DIR`);
    const value = (name) => {
        const a = argv.find((x) => x.startsWith(`--${name}=`));
        return a === undefined ? undefined : a.slice(name.length + 3);
    };
    const root = path.resolve(value('root') ?? path.join(__dirname, '..'));
    const keepN = Number(value('keep') ?? 12);
    if (!Number.isInteger(keepN) || keepN < 1) fail(`--keep عددٌ صحيحٌ موجب (وصل «${value('keep')}»)`);

    const state = load(root);
    const kb = kbOf(state.mainRaw);

    if (argv.includes('--check')) {
        const problems = structureProblems(state);
        if (kb > MAX_KB) problems.unshift(`progress.md ${kb.toFixed(0)}KB تجاوز السقف ${MAX_KB}KB`);
        console.log(`ℹ️ progress.md: ${kb.toFixed(0)}KB · ${nVersions(state.main.entries.length)} (السقف ${MAX_KB}KB)` +
            (state.archives.length
                ? ` · ملفّاتُ الأرشيف: ${state.archives.length} وفيها ${nVersions(state.archives.reduce((s, a) => s + a.entries.length, 0))}`
                : ' · لا أرشيفَ بعد'));
        if (problems.length) {
            console.error(`\n❌ سجلُّ الإصدارات ليس على صورته:\n${problems.map((p) => `   • ${p}`).join('\n')}\n\n   العلاج: node scripts/archive-progress.js\n`);
            process.exit(1);
        }
        console.log('✅ السجلُّ ضمن الحدّ، والأرشيفُ على صورته، والفهرسُ مطابق');
        return;
    }

    const foreign = foreignSections(state.main.entries);
    if (foreign.length) {
        fail(`في progress.md قسمٌ ليس إصداراً، وكان سيُرحَّل ملتصقاً بالإصدار الذي فوقه:\n${foreign.map((f) => `   • ${f}`).join('\n')}\n   انقله إلى CLAUDE.md أو اجعله إصداراً «## vXX.YY»، ثمّ أعِد التشغيل.`);
    }

    const L = layout(state, keepN);
    const problems = verify(state, L);
    if (problems.length) fail(`التحقّقُ قبل الكتابة رفض المُخرَج:\n${problems.map((p) => `   • ${p}`).join('\n')}`);

    const current = new Map(state.archives.map((a) => [a.file, a.raw]));
    const writes = [];
    if (L.main !== state.mainRaw) writes.push([MAIN, L.main]);
    for (const [file, text] of L.archives) if (current.get(file) !== text) writes.push([`${DIR}/${file}`, text]);
    const removals = state.archives.filter((a) => !L.archives.has(a.file)).map((a) => `${DIR}/${a.file}`);
    if (!writes.length && !removals.length) {
        console.log(`ℹ️ كلُّ شيءٍ على صورته — لا تغيير (${nVersions(state.main.entries.length)} في progress.md).`);
        return;
    }

    fs.mkdirSync(path.join(root, DIR), { recursive: true });
    for (const [rel, text] of writes) {
        const abs = path.join(root, rel);
        const tmp = `${abs}.tmp-${process.pid}`;
        wrote = true;
        fs.writeFileSync(tmp, text);
        fs.renameSync(tmp, abs);
    }
    for (const rel of removals) fs.unlinkSync(path.join(root, rel));

    // ── يُعاد التحقّق من القرص لا من الذاكرة ─────────────────────────────────
    const again = load(root);
    const post = [
        ...writes.filter(([rel, text]) => fs.readFileSync(path.join(root, rel), 'utf8') !== text).map(([rel]) => `${rel} على القرص غيرُ ما كُتب`),
        ...removals.filter((rel) => fs.existsSync(path.join(root, rel))).map((rel) => `${rel} لم يُحذف`),
        ...structureProblems(again),
    ];
    const diff = multisetDiff(allBodies(state), allBodies(again));
    if (diff) post.push(`المحتوى على القرص لا يطابق الأصل — ${diff}`);
    if (post.length) fail(`التحقّقُ بعد الكتابة فشل:\n${post.map((p) => `   • ${p}`).join('\n')}`);

    const rebanded = state.archives.reduce((s, a) => s + a.entries.filter((e) => bandOf(e.title) !== a.file).length, 0);
    const buried = state.archives.reduce((s, a) => s + a.buried, 0) + Math.max(0, state.mainIndex.length - 1);
    const bytes = allBodies(state).reduce((s, b) => s + Buffer.byteLength(b, 'utf8'), 0);
    const after = kbOf(L.main);
    console.log(`✅ رُحِّل ${nVersions(L.move.length)}` +
        (rebanded ? ` · وصُحّح موضعُ ${nVersions(rebanded)}` : '') +
        (buried ? ` · ونُزعت كتلُ فهرسٍ قديمةٌ مدفونة: ${buried}` : ''));
    console.log(`   progress.md: ${kb.toFixed(0)}KB ⇐ ${after.toFixed(0)}KB · ${nVersions(L.keep.length)}`);
    console.log(`   ملفّاتُ الأرشيف: ${L.archives.size} (كُتب ${writes.length} · حُذف ${removals.length})`);
    console.log(`   التحقّق: ${nVersions(allBodies(again).length)} قبل وبعد، جسماً جسماً (البايتات: ${bytes}) — وأُعيد من القرص`);
    if (after > MAX_KB) fail(`progress.md ما زال ${after.toFixed(0)}KB فوق السقف ${MAX_KB}KB — أعِد بـ--keep أصغر.`);
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { archiveHeader, bandOf, INDEX_HEADING };
