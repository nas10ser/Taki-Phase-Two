#!/usr/bin/env node
/**
 * لا نجمتا Markdown في أيّ نصٍّ يصل المستخدم (v17.27)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 العيبُ، مقيساً: لا شيء في الواجهة يُحوّل `**نصّ**` إلى خطٍّ عريض — نافذةُ
 *    التأكيد والتنبيه (`AppContext.tsx`) والتلميحاتُ والبطاقاتُ والإشعاراتُ كلُّها
 *    نصٌّ حرفيّ. فكانت اثنتان وعشرون جملةً تُرسم بنجومها أمام التاجر والمدير
 *    («• **نعم**: …» في سؤال «رجعت البضاعة؟»، و«📍 **لم يُحفظ الموقع**»…)،
 *    وإشعارُ «التأكيد السنويّ للسجلّ» يُكتب من القاعدة بنجومه. وبطاقةٌ واحدة كانت
 *    تُخفيها بمُجرِّدٍ خاصّ — ونصُّ نوعٍ آخر في البطاقة نفسِها يمرّ بنجومه.
 *    ⇒ العلاجُ نزعُها من المصدر، وهذا الحارسُ يمنع عودتها **في أيّ سطح**.
 *
 * ما يُفحص — **ما يُكتب نصّاً لا ما يُعلَّق عليه** (التعليقاتُ لا تُرى أبداً):
 *   ① مصدرُ الموقع والبوتين والدوالّ والخدمة العاملة (`.ts/.tsx/.js/…`) بمحلّل
 *      TypeScript نفسِه: كلُّ سلسلةٍ نصّيّة · وكلُّ قطعةِ قالب · وكلُّ نصِّ JSX.
 *   ② كتالوجُ البوت وكلُّ ملفِّ JSON تحت تلك المجلّدات (قيمُ السلاسل).
 *      🪤 تيليجرام بصيغة MarkdownV2: العريضُ فيها **نجمةٌ واحدة** (`*نصّ*`)، فـ`**`
 *         ليست عريضاً هناك أيضاً — كانت تُسقط الإبرازَ من رسالة «طلبٌ مدفوع».
 *   ③ صفحاتُ HTML المشحونة وقوالبُ البريد — بعد حذف تعليقات `<!-- -->` و`/* *\/`.
 *   ④ دوالُّ القاعدة: لقطةُ العقل الحيّ (`supabase/schema/10-live-db-logic.sql`)
 *      وكلُّ هجرةٍ من v17.27 فصاعداً — بمُقطِّع SQL يتخطّى التعليقات ويقرأ
 *      السلاسلَ داخل أجسام الدوالّ (`AS $tag$ … $tag$` و`DO $tag$ … $tag$`)
 *      ويعدّ أيَّ علامةِ دولارٍ أخرى سلسلةً حرفيّة (`$re$'…'$re$` كانت تُضلّه).
 *      🪤 الهجراتُ الأقدم لا تُفحص: تعريفاتٌ تاريخيّةٌ نُسخت بعدها، والحيُّ منها
 *         في اللقطة. واللقطةُ يكتبها `export-db-logic.sh` من جهاز ناصر، فإصلاحٌ
 *         في هجرةٍ لم تُعَد اللقطةُ بعدها يُسجَّل في `PENDING_LIVE` باسم الدالّة
 *         والهجرةِ التي تُصلحها — ويُنبَّه حين يصير التسجيلُ زائداً.
 *
 * والقاعدةُ ما يعدّه CommonMark علامةَ إبراز: **نجمتان بالضبط** يلاصقهما محرفٌ غيرُ
 * فراغٍ من جهةٍ واحدةٍ على الأقلّ. وحدودُ القالب (`${…}`) محرفٌ غيرُ فراغ — فـ
 * `` `**${x}**` `` تُمسك. ⇒ يمرّ القناعُ (`******` · `*** 4567` — ثلاثُ نجومٍ فأكثر)
 * والأُسُّ المفصول (`a ** b`). 🪤 ولا يُمسك `***نصّ***` (عريضٌ مائل) — حدٌّ معلن.
 *
 * 🪤 ولا استثناءَ بالاسم ولا بالسطر: نصٌّ يحتاج نجمتين ملتصقتين يُعاد صوغُه.
 * 🪤 والمُعدِّدُ `lib/walk.js` لا git (Vercel تبني بلا `.git`).
 * 🪤 والمحلّلُ يُختبر قبل أن يُصدَّق: أمثلةٌ تُمسك وأمثلةٌ تمرّ تجري أوّلاً،
 *    وعددُ الملفّات والسلاسل المفحوصة له أرضيّة — فمسحٌ على مجلّدٍ خاطئ لا يمرّ أخضر.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { walk } = require('./lib/walk');

const root = path.resolve(__dirname, '..');
let ts;
try { ts = require(path.join(root, 'node_modules', 'typescript')); }
catch (e) { console.error('❌ لا مترجم TypeScript — ' + e.message); process.exit(1); }

// ── القاعدة ──────────────────────────────────────────────────────────────────
/** نجمتان بالضبط، ومحرفٌ غيرُ فراغٍ يلاصقهما من جهة. `B` = حدُّ قالبٍ أو تعبير. */
const B = '\u0000';
/** موضعُ أوّل علامةٍ أو ‎-1. */
function delimiterAt(text) {
    const re = /(?<!\*)\*\*(?!\*)/g;
    let m;
    while ((m = re.exec(text))) {
        const before = text[m.index - 1], after = text[m.index + 2];
        if ((before !== undefined && !/\s/.test(before)) || (after !== undefined && !/\s/.test(after))) return m.index;
    }
    return -1;
}
const hasDelimiter = (text) => delimiterAt(text) >= 0;
/** مقتطفٌ حول العلامة نفسِها — لا أوّلُ السطر (كانت تُقصّ قبل أن تظهر). */
const show = (t) => {
    const at = Math.max(0, delimiterAt(t));
    const from = Math.max(0, at - 45);
    return (from ? '…' : '') + t.slice(from, at + 65).split(B).join('${…}').replace(/\s+/g, ' ').trim() + (at + 65 < t.length ? '…' : '');
};

// ── ① المصدر بمحلّل TypeScript ───────────────────────────────────────────────
function scanCode(file, src) {
    const kind = /\.tsx$/.test(file) ? ts.ScriptKind.TSX : /\.jsx$/.test(file) ? ts.ScriptKind.JSX
        : /\.(ts|mts|cts)$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.JS;
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, kind);
    const hits = []; let strings = 0;
    const visit = (n) => {
        let text = null;
        if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) text = n.text;
        else if (ts.isTemplateHead(n)) text = n.text + B;
        else if (ts.isTemplateMiddle(n)) text = B + n.text + B;
        else if (ts.isTemplateTail(n)) text = B + n.text;
        else if (ts.isJsxText(n)) {
            const sibs = n.parent && n.parent.children ? Array.from(n.parent.children) : [];
            const i = sibs.indexOf(n);
            const pre = i > 0 && !ts.isJsxText(sibs[i - 1]) ? B : '';
            const post = i >= 0 && i < sibs.length - 1 && !ts.isJsxText(sibs[i + 1]) ? B : '';
            text = pre + n.text + post;
        }
        if (text != null) {
            strings++;
            if (hasDelimiter(text)) {
                const { line } = sf.getLineAndCharacterOfPosition(n.getStart(sf));
                hits.push({ line: line + 1, text: show(text) });
            }
        }
        ts.forEachChild(n, visit);
    };
    visit(sf);
    return { hits, strings };
}

// ── ② JSON: قيمُ السلاسل وحدها ───────────────────────────────────────────────
function scanJson(file, src) {
    const hits = []; let strings = 0;
    const visit = (v, key) => {
        if (typeof v === 'string') { strings++; if (hasDelimiter(v)) hits.push({ line: key, text: show(v) }); }
        else if (Array.isArray(v)) v.forEach((x, i) => visit(x, `${key}[${i}]`));
        else if (v && typeof v === 'object') for (const k of Object.keys(v)) visit(v[k], key ? `${key}.${k}` : k);
    };
    visit(JSON.parse(src), '');
    return { hits, strings };
}

// ── ③ HTML: بعد حذف التعليقات ────────────────────────────────────────────────
function scanHtml(file, src) {
    const blank = (s) => s.replace(/[^\n]/g, ' ');            // يحفظ أرقامَ الأسطر
    const body = src.replace(/<!--[\s\S]*?-->/g, blank).replace(/\/\*[\s\S]*?\*\//g, blank);
    const hits = [];
    body.split('\n').forEach((ln, i) => { if (hasDelimiter(ln)) hits.push({ line: i + 1, text: show(ln) }); });
    return { hits, strings: body.split('\n').length };
}

// ── ④ SQL: السلاسلُ الحرفيّة، داخل أجسام الدوالّ وخارجها ─────────────────────────
function scanSql(file, src) {
    const hits = []; let strings = 0; let line = 1; let fn = '';
    const bodies = [];                                        // أوسمةُ الأجسام المفتوحة
    const prevWord = (i) => { const m = /([A-Za-z_]+)\s*$/.exec(src.slice(Math.max(0, i - 40), i)); return m ? m[1].toUpperCase() : ''; };
    const literal = (text, l0) => { strings++; if (hasDelimiter(text)) hits.push({ line: l0, fn, text: show(text) }); };
    let i = 0;
    while (i < src.length) {
        const c = src[i], n = src[i + 1];
        if (c === '\n') { line++; i++; continue; }
        if (c === '-' && n === '-') { while (i < src.length && src[i] !== '\n') i++; continue; }
        if (c === '/' && n === '*') {
            const e = src.indexOf('*/', i + 2); const end = e < 0 ? src.length : e + 2;
            line += (src.slice(i, end).match(/\n/g) || []).length; i = end; continue;
        }
        if (c === '$') {
            const dm = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(src.slice(i, i + 80));
            if (dm) {
                const tag = dm[0];
                if (bodies.length && bodies[bodies.length - 1] === tag) { bodies.pop(); i += tag.length; continue; }
                const w = prevWord(i);
                if (w === 'AS' || w === 'DO') { bodies.push(tag); i += tag.length; continue; }   // جسمُ كود
                const e = src.indexOf(tag, i + tag.length); const end = e < 0 ? src.length : e;
                const text = src.slice(i + tag.length, end);
                literal(text, line);
                line += (text.match(/\n/g) || []).length; i = e < 0 ? src.length : e + tag.length; continue;
            }
        }
        if (c === "'") {
            const l0 = line;
            const eStr = /[eE]/.test(src[i - 1] || '') && !/[A-Za-z0-9_]/.test(src[i - 2] || '');
            let j = i + 1, text = '';
            while (j < src.length) {
                if (eStr && src[j] === '\\') { text += src[j + 1] || ''; j += 2; continue; }
                if (src[j] === "'") { if (src[j + 1] === "'") { text += "'"; j += 2; continue; } break; }
                if (src[j] === '\n') line++;
                text += src[j]; j++;
            }
            literal(text, l0);
            i = j + 1; continue;
        }
        if ((i === 0 || src[i - 1] === '\n') && (c === 'C' || c === 'c')) {
            const fm = /^CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?([A-Za-z0-9_]+)/i.exec(src.slice(i, i + 160));
            if (fm) fn = fm[1];
        }
        i++;
    }
    return { hits, strings, unbalanced: bodies.length };
}

// ── المحلّلُ يُختبر قبل أن يُصدَّق ──────────────────────────────────────────────
const SELF = [
    // [وصف، دالّة، نصّ، عددُ الإمساكات المتوقَّع]
    ['سلسلةٌ عربيّة فيها عريض', scanCode, 'a.ts', "const s = 'هذا **مهمّ** جداً';", 1],
    ['قالبٌ يلفّ تعبيراً بنجمتين', scanCode, 'a.ts', 'const s = `**${x}**`;', 2],
    ['نجمتان قبل تعبيرٍ في وسط القالب', scanCode, 'a.ts', 'const s = `أ ${x}**${y} ب`;', 1],
    ['نصُّ JSX', scanCode, 'a.tsx', 'const e = <p>نصٌّ **عريض** هنا</p>;', 1],
    ['نصُّ JSX ملاصقٌ لتعبير', scanCode, 'a.tsx', 'const e = <p>{x}** بعده</p>;', 1],
    ['خاصّيّةُ JSX نصّيّة', scanCode, 'a.tsx', 'const e = <input placeholder="**اكتب**" />;', 1],
    ['تعليقُ سطرٍ وكتلة', scanCode, 'a.ts', "// **تعليق**\n/* **كتلة** */\nconst s = 'سليم';", 0],
    ['قناعٌ وعلاماتُ نجومٍ متتالية', scanCode, 'a.ts', "const a = '******', b = '*** 4567', c = `*** ${n}`;", 0],
    ['أُسٌّ مفصولٌ وتعبيرٌ منتظم', scanCode, 'a.ts', "const s = 'a ** b'; const r = /\\*\\*/g; const q = 2 ** 3;", 0],
    ['JSON: قيمةٌ بعريض MarkdownV2 خاطئ', scanJson, 'a.json', '{"k":{"ar":"المسار **طلب**"}}', 1],
    ['JSON: عريضٌ صحيحٌ بنجمةٍ واحدة', scanJson, 'a.json', '{"k":{"ar":"*هذا الطلب مدفوع\\\\.*"}}', 0],
    ['HTML: نصٌّ ظاهر', scanHtml, 'a.html', '<p>اقرأ **هذا**</p>', 1],
    ['HTML: تعليقاتٌ وحدها', scanHtml, 'a.html', '<!-- **x** --><style>/* **y** */</style><p>سليم</p>', 0],
    ['SQL: سلسلةٌ داخل جسم دالّة', scanSql, 'a.sql', "CREATE FUNCTION f() RETURNS text AS $function$ BEGIN RETURN 'يستحقّ **التأكيد**'; END $function$;", 1],
    ['SQL: تعليقٌ داخل جسم DO', scanSql, 'a.sql', "DO $$ BEGIN -- **تعليق**\n /* **كتلة** */ PERFORM 1; END $$;", 0],
    ['SQL: علامةُ دولارٍ حرفيّة فيها فاصلةٌ عليا', scanSql, 'a.sql', "CREATE FUNCTION f() RETURNS text AS $f$ SELECT regexp_replace(x, $re$'([a-z])'$re$, 'g') || 'ثمّ **هذا**' $f$;", 1],
    ['SQL: فاصلةٌ عليا مضاعفة وسلسلةُ E', scanSql, 'a.sql', "SELECT 'it''s fine', E'a\\'b', 'سليم';", 0],
    ['SQL: علامةُ دولارٍ حرفيّة فيها عريض', scanSql, 'a.sql', "SELECT $msg$**نصّ**$msg$;", 1],
];
let selfFail = 0;
for (const [desc, fnScan, name, src, want] of SELF) {
    let got;
    try { got = fnScan(name, src).hits.length; } catch (e) { got = 'خطأ: ' + e.message; }
    if (got !== want) { selfFail++; console.error(`  ✗ اختبارُ المحلّل «${desc}»: أمسك ${got} والمتوقَّع ${want}`); }
}
if (selfFail) { console.error(`\n❌ المحلّلُ نفسُه لا يعمل كما يجب (${selfFail}) — لا يُصدَّق مسحُه.`); process.exit(1); }

// ── المسح ────────────────────────────────────────────────────────────────────
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;
const codeFiles = walk(root, ['src', 'shared', 'server', 'api', 'supabase/functions', 'sw.js'], CODE)
    .filter((f) => !/\.d\.ts$/.test(f));
const jsonFiles = walk(root, ['src', 'shared', 'server', 'api', 'supabase/functions'], /\.json$/)
    .filter((f) => !/(^|\/)package(-lock)?\.json$/.test(f));
const htmlFiles = [
    ...walk(root, ['supabase/email-templates'], /\.html$/),
    ...fs.readdirSync(root).filter((f) => /\.html$/.test(f)),
];

/** 🪤 هجرةٌ تُصلح الحيَّ ولم تُعَد اللقطةُ بعدها — يُنبَّه حين يصير السطرُ زائداً. */
const PENDING_LIVE = {
    taki_wathq_confirmation_sweep: 'supabase/migrations/v17_27_cr_confirmation_text.sql',
};
const LIVE = 'supabase/schema/10-live-db-logic.sql';
const migVer = (f) => { const m = /(?:^|\/)v(\d+)_(\d+)[a-z]?_[^/]*\.sql$/.exec(f); return m ? [Number(m[1]), Number(m[2])] : null; };
const newMigrations = walk(root, ['supabase/migrations'], /\.sql$/)
    .filter((f) => { const v = migVer(f); return v && (v[0] > 17 || (v[0] === 17 && v[1] >= 27)); });

const problems = []; const notes = [];
let files = 0, strings = 0;
const take = (f, r, label) => {
    files++; strings += r.strings;
    for (const h of r.hits) problems.push(`${f}:${h.line}${label ? ` (${label})` : ''} — ${h.text}`);
};
for (const f of codeFiles) take(f, scanCode(f, fs.readFileSync(path.join(root, f), 'utf8')));
for (const f of jsonFiles) take(f, scanJson(f, fs.readFileSync(path.join(root, f), 'utf8')), 'JSON');
for (const f of htmlFiles) take(f, scanHtml(f, fs.readFileSync(path.join(root, f), 'utf8')), 'HTML');
for (const f of newMigrations) {
    const r = scanSql(f, fs.readFileSync(path.join(root, f), 'utf8'));
    if (r.unbalanced) problems.push(`${f} — جسمُ دالّةٍ لم يُغلق (${r.unbalanced}) فلا يُصدَّق مسحُه`);
    take(f, r, 'SQL');
}
if (fs.existsSync(path.join(root, LIVE))) {
    const r = scanSql(LIVE, fs.readFileSync(path.join(root, LIVE), 'utf8'));
    files++; strings += r.strings;
    const hitFns = new Set(r.hits.map((h) => h.fn));
    for (const h of r.hits) {
        const fix = PENDING_LIVE[h.fn];
        if (fix) {
            const fixSrc = fs.existsSync(path.join(root, fix)) ? fs.readFileSync(path.join(root, fix), 'utf8') : null;
            const redefines = fixSrc && new RegExp(`CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${h.fn}\\s*\\(`).test(fixSrc);
            if (redefines) { notes.push(`${h.fn} — في اللقطة الحيّة، وإصلاحُه في ${fix} (يسري حين تُشغَّل على جدة)`); continue; }
            problems.push(`${LIVE}:${h.line} (دالّة ${h.fn}) — مسجَّلةٌ في PENDING_LIVE لكنّ ${fix} ${fixSrc ? 'لا يُعيد تعريفها' : 'غيرُ موجود'}`);
            continue;
        }
        problems.push(`${LIVE}:${h.line} (دالّة ${h.fn || '؟'}) — ${h.text}`);
    }
    for (const fnName of Object.keys(PENDING_LIVE)) {
        if (!hitFns.has(fnName)) notes.push(`⚠️ ${fnName} صارت نظيفةً في اللقطة — احذف سطرَها من PENDING_LIVE في هذا الملفّ`);
    }
} else {
    problems.push(`${LIVE} غيرُ موجود — لا يُفحص عقلُ القاعدة الحيّ`);
}

// أرضيّةُ ما فُحص: مسحٌ على مجلّدٍ خاطئ يمرّ أخضرَ وهو لم يقرأ شيئاً.
if (codeFiles.length < 300) problems.push(`فُحص ${codeFiles.length} ملفَّ مصدرٍ فقط (المتوقَّع ٣٠٠ فأكثر) — المسارُ خاطئ؟`);
if (!jsonFiles.some((f) => /i18n-data\.json$/.test(f))) problems.push('كتالوجُ البوت `server/lib/i18n-data.json` لم يُفحص');
if (!htmlFiles.includes('index.html')) problems.push('`index.html` لم يُفحص');
if (strings < 20000) problems.push(`فُحصت ${strings} سلسلةً فقط (المتوقَّع ٢٠٬٠٠٠ فأكثر)`);

for (const n of notes) console.log('   ℹ️ ' + n);
if (problems.length) {
    console.error(`\n❌ نجمتا Markdown في نصٍّ يصل المستخدم (${problems.length}):`);
    for (const p of problems) console.error('   • ' + p);
    console.error(`
   لا شيء في الواجهة ولا في الإشعارات يحوّل «**نصّ**» إلى عريض — تُرسم النجومُ كما هي.
   الإصلاح: احذف النجمتين (والإبرازُ إن لزم بعنصرٍ لا بعلامة). وفي تيليجرام العريضُ
   بنجمةٍ واحدة (MarkdownV2). والتعليقاتُ لا تُفحص: النجومُ فيها لا تصل أحداً.
`);
    process.exit(1);
}
console.log(`✅ لا نجمتا Markdown في نصٍّ يصل المستخدم (${files} ملفّاً · ${strings} سلسلةً · ومحلّلٌ اجتاز ${SELF.length} مثالاً)`);
