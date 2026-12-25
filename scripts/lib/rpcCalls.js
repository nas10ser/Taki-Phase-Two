/**
 * نداءاتُ `rpc` في الكود وتوقيعاتُ دوالّها في هجرة — يُقارَنان بلا تشغيل.
 * معاملٌ تغيّر اسمُه في أحد الطرفين لا يُخطئ في الترجمة: يردّ PostgREST «لا دالّةَ بهذا الشكل» أمام المستخدم وحده.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const { walk } = require('./walk');

const ROOT = path.join(__dirname, '..', '..');

/** توقيعاتُ الدوالّ العامّة: `{ الاسم: { all: [...], must: [...] } }` — الأقواسُ المتداخلة (`now()`) تُعدّ. */
const signatures = (sql) => {
    const out = {};
    for (const m of sql.matchAll(/CREATE (?:OR REPLACE )?FUNCTION public\.([a-z_0-9]+)\(/g)) {
        let i = m.index + m[0].length, deep = 1, part = '';
        const parts = [];
        for (; deep > 0; i++) {
            const c = sql[i];
            if (c === '(') deep++; else if (c === ')') deep--;
            if ((c === ',' && deep === 1) || deep === 0) { parts.push(part.trim()); part = ''; } else part += c;
        }
        const args = parts.filter(Boolean);
        out[m[1]] = { all: args.map((a) => a.split(/\s+/)[0]), must: args.filter((a) => !/\sDEFAULT\s|\s=\s/i.test(a)).map((a) => a.split(/\s+/)[0]) };
    }
    return out;
};

/** كلُّ ملفٍّ في الموقع ينادي القاعدة: `[مسار, نصّ]`. */
const sources = () => walk(ROOT, ['src', 'shared', 'api'], /\.(tsx?|m?js)$/).map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]).filter(([, s]) => s.includes('rpc('));

/** نداءاتُ `….rpc('اسم', { … })` بأسماء معاملاتها (أو غلافٌ باسمه: `subDb('اسم', { … })`)؛ وما بُني خارج النداء (`args`) يُعرف اسمُه وحده. */
const callsIn = (file, source, wrapper = '') => {
    const out = [];
    const see = (node) => {
        if (ts.isCallExpression(node) && ((ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'rpc') || (wrapper && ts.isIdentifier(node.expression) && node.expression.text === wrapper)) && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
            const o = node.arguments[1];
            const plain = !o || (ts.isObjectLiteralExpression(o) && o.properties.every((p) => p.name));
            out.push({ file, fn: node.arguments[0].text, args: plain ? (o ? o.properties.map((p) => p.name.text) : []) : null });
        }
        ts.forEachChild(node, see);
    };
    see(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
    return out;
};
const mismatches = (sigs, calls) => calls.filter((c) => sigs[c.fn] && c.args).filter((c) => {
    const { all, must } = sigs[c.fn];
    return c.args.some((a) => !all.includes(a)) || must.some((a) => !c.args.includes(a));
}).map((c) => `${c.fn} (${path.basename(c.file)})`);

/** جسمُ دالّةٍ من نصّ هجرة، أو فراغ. */
const bodyOf = (sql, name) => (new RegExp(`CREATE OR REPLACE FUNCTION (?:public|taki_internal)\\.${name}\\([\\s\\S]*?AS \\$function\\$([\\s\\S]*?)\\$function\\$`).exec(sql) || [])[1] || '';

module.exports = { signatures, sources, callsIn, mismatches, bodyOf };
