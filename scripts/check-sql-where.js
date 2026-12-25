#!/usr/bin/env node
/**
 * لا تعديلَ ولا حذفَ بلا شرط في هجرةٍ جديدة (v17.46)
 * ═══════════════════════════════════════════════════
 *  خادمُ الإنتاج يحمّل `safeupdate` لكلّ ما يصل من المتصفّح والبوتين ودوالّ الحافة (دورُ `authenticator`): كلُّ `UPDATE`
 *  أو `DELETE` بلا `WHERE` يُرفض هناك (٢١٠٠٠) — ولو كان داخل دالّةٍ مالكة. وقاعدةُ التجربة لا تحمّلها، فتنجح الهجرةُ
 *  واختباراتُها كلُّها ثمّ يسقط الزرُّ الذي يناديها في الإنتاج وحده. ومن أراد الصفوفَ كلَّها كتب `WHERE true` فقالها.
 *
 *  الحكمُ حكمُها هي: شرطُ الجملة نفسِها لا شرطُ استعلامٍ داخلها · وما في `WITH` جملةٌ وحدها · و`ON CONFLICT DO UPDATE`
 *  و`FOR UPDATE` و`MERGE` ليست تعديلاً. وما يُكتب نصّاً لـ`EXECUTE` يُقرأ كذلك.
 */
'use strict';
process.exitCode = 1;

const fs = require('fs');
const path = require('path');
const { walk } = require('./lib/walk');

const ROOT = path.join(__dirname, '..');
const SINCE = [17, 46];

/** الكودُ بلا تعليقاته ولا سلاسله، وكلُّ سلسلةٍ وحدها: الفاصلةُ المنقوطةُ في رسالةٍ ليست نهايةَ جملة. */
const units = (sql) => {
    const out = [''];
    const re = /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|[^'\-/]+|[\s\S]/g;
    for (const [part] of sql.matchAll(re)) {
        if (part.startsWith('--') || part.startsWith('/*')) out[0] += ' ';
        else if (part.length > 1 && part.startsWith("'")) { out[0] += "''"; out.push(...units(part.slice(1, -1).replace(/''/g, "'"))); }
        else out[0] += part;
    }
    return out;
};

/** من بداية الجملة إلى نهايتها: فاصلتُها المنقوطة، أو القوسُ الذي يحويها. وما في قوسٍ داخلها ليس منها. */
const ownText = (code, from) => {
    let depth = 0, own = '';
    for (let i = from; i < code.length; i++) {
        const c = code[i];
        if (c === ')' && depth === 0) break;
        if (c === ';' && depth === 0) break;
        if (c === ')') depth--;
        if (depth === 0) own += c;
        if (c === '(') depth++;
    }
    return own;
};

const HEAD = /\b(?:UPDATE\s+(?:ONLY\s+)?[\w"%.]+(?:\s+(?:AS\s+)?\w+)?\s+SET\b|DELETE\s+FROM\b)/gi;
const bare = (sql) => units(sql).flatMap((code) => [...code.matchAll(HEAD)]
    .map((m) => ownText(code, m.index))
    .filter((s) => !/\bWHERE\b/i.test(s))
    .map((s) => s.replace(/\s+/g, ' ').trim().slice(0, 140)));

const versionOf = (file) => (/v(\d+)_(\d+)/.exec(path.basename(file)) || []).slice(1).map(Number);
const isNew = (file) => { const [a, b] = versionOf(file); return a > SINCE[0] || (a === SINCE[0] && b >= SINCE[1]); };

// ── ما يجب أن يُرفض وما يجب أن يمرّ ──
const REFUSED = {
    'تعديلٌ بلا شرط': 'UPDATE public.t SET a = 1;',
    'وحذفٌ بلا شرط': 'DELETE FROM public.t;',
    'وباسمٍ مستعار': 'UPDATE ONLY public."T" AS x SET a = 1;',
    'داخل دالّة': "CREATE FUNCTION f() RETURNS void AS $function$ BEGIN UPDATE t SET a = 1; END $function$;",
    'والشرطُ لاستعلامٍ داخله': 'UPDATE t SET a = (SELECT b FROM c WHERE c.id = 1);',
    'والشرطُ لما بعده في الجملة نفسِها': 'WITH u AS (UPDATE t SET a = 1 RETURNING id) SELECT * FROM u WHERE id > (SELECT 1 WHERE true);',
    'والشرطُ في تعليق': 'UPDATE t SET a = 1 -- WHERE id = 1\n;',
    'والشرطُ في رسالة': "UPDATE t SET a = 'WHERE';",
    'وفاصلةٌ في رسالةٍ قبلها شرط': "UPDATE t SET a = 'x; y'; DELETE FROM z WHERE id = 1;",
    'وفي نصٍّ يُنفَّذ': "EXECUTE 'DELETE FROM ' || t;",
    'والشرطُ رسالةٌ في نصٍّ يُنفَّذ': "EXECUTE 'UPDATE t SET a = ''WHERE''';",
    'وباسمٍ يُكتب لاحقاً': "EXECUTE format('UPDATE %I.%I SET a = ''x''', s, t);",
};
const ALLOWED = {
    'له شرطُه': 'UPDATE public.t x SET a = 1 WHERE x.id = 2;',
    'وله شرطٌ بعد استعلامٍ داخله': 'UPDATE t SET a = (SELECT b FROM c) WHERE id = 1;',
    'والكلُّ مقصوداً': 'DELETE FROM t WHERE true;',
    'وما في WITH بشرطه': 'WITH u AS (UPDATE t SET a = 1 WHERE b RETURNING id) SELECT * FROM u;',
    'وعند التعارض': 'INSERT INTO t (a) VALUES (1) ON CONFLICT (a) DO UPDATE SET a = 2;',
    'وقفلُ صفّ': 'SELECT * FROM t WHERE id = 1 FOR UPDATE;',
    'ودمجٌ': 'MERGE INTO t USING s ON t.id = s.id WHEN MATCHED THEN UPDATE SET a = 1;',
    'ومشغّلٌ على عمود': 'CREATE TRIGGER x BEFORE UPDATE OF a ON t FOR EACH ROW EXECUTE FUNCTION f();',
    'وفي نصٍّ يُنفَّذ بشرطه': "EXECUTE format('DELETE FROM %I WHERE id = $1', t);",
    'وفي تعليق': '-- UPDATE t SET a = 1;\nSELECT 1;',
};

const errors = [];
for (const [name, sql] of Object.entries(REFUSED)) if (bare(sql).length !== 1) errors.push(`الفحصُ نفسُه: «${name}» لا يُرفض.`);
for (const [name, sql] of Object.entries(ALLOWED)) if (bare(sql).length) errors.push(`الفحصُ نفسُه: «${name}» يُرفض وهو سليم.`);
if (isNew('v17_45_subscription.sql') || !isNew('v17_46_x.sql') || !isNew('v17_100_x.sql') || !isNew('v18_00_x.sql')) errors.push('الفحصُ نفسُه: لا يعرف الهجرةَ الجديدة من القديمة.');

const files = walk(ROOT, ['supabase/migrations'], /\.sql$/).filter(isNew);
if (!files.length) errors.push('لم تُقرأ هجرةٌ واحدة — الفحصُ لا يحرس شيئاً.');
let writes = 0;
for (const f of files) {
    const sql = fs.readFileSync(path.join(ROOT, f), 'utf8');
    writes += units(sql).reduce((n, code) => n + [...code.matchAll(HEAD)].length, 0);
    for (const s of bare(sql)) errors.push(`${f}: بلا شرطٍ فيرفضها خادمُ الإنتاج — ${s}`);
}
if (files.length && !writes) errors.push('لم يُرَ تعديلٌ ولا حذفٌ في الهجرات الجديدة — النمطُ لم يعد يطابق.');

if (errors.length) {
    console.error('❌ تعديلٌ أو حذفٌ بلا شرط:\n');
    errors.forEach((e) => console.error('  • ' + e));
    process.exit(1);
}
console.log(`✅ لا تعديلَ ولا حذفَ بلا شرط: ${files.length} هجرة · ${writes} جملة · ${Object.keys(REFUSED).length + Object.keys(ALLOWED).length} حالةً يعرفها الفحص`);
process.exitCode = 0;
