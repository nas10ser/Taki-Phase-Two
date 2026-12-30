/**
 * screenFns.js — دوالُّ شاشةٍ كبيرةٍ تُشغَّل بنصّها الذي يُشحن (v17.47)
 *
 *   const form = screenFns({ file, fns: ['handleEdit', 'submitAction'], known, state, patched, globals });
 *   form.handleEdit(deal);              // تكتب في `form.state` كما تكتب في React
 *   await form.submitAction(false);
 *
 * شاشةُ التاجر آلافُ الأسطر وعشراتُ الشاشات الصغيرة، فتصييرُها كاملةً لاختبار الحفظ
 * اختبارٌ لغير السؤال. وفحصُ نصّها لا يقول ماذا تكتب. فتُقصّ الدالّةُ من المصدر وتُنفَّذ:
 *   · كلُّ `const [x, setX] = useState(v)` في الملفّ حالةٌ هنا باسمها وقيمتها الأولى.
 *   · وكلُّ اسمٍ مستوردٍ من `utils/` أو `data/` أو `shared/` هو الوحدةُ الحقيقيّة.
 *   · وما سواهما يُعطيه الاختبارُ في `known` — واسمٌ لم يُعطَ يُرمى باسمه، ولا يصير فراغاً.
 * 🪤 القراءةُ من الحالة لحظةَ الاستعمال لا لحظةَ الرسم: لا يُختبر بها إغلاقٌ قديم.
 */
'use strict';
const path = require('path');
const ts = require('typescript');
const { read, makeLoader } = require('./realModules');

/** جسمُ `const name = …` في الشاشة: من أوّل سطره إلى إغلاقه بإزاحته هو. */
const cutFn = (src, name) => {
    const at = src.search(new RegExp(`^    const ${name} = `, 'm'));
    if (at < 0) throw new Error(`لا دالّةَ باسم ${name}`);
    // دالّةٌ تردّ كائناً (`=> ({ … });`) تنتهي بقوسها
    const close = src.slice(at, src.indexOf('\n', at)).endsWith('=> ({') ? '\n    });\n' : '\n    };\n';
    return src.slice(at, src.indexOf(close, at) + close.length);
};

const NEEDED = Symbol('تُحسب عند الفتح');
const literal = (text) => {
    if (/^(''|""|null|true|false|\d+|\[\])$/.test(text) || /^'[^'\\]*'$/.test(text)) return JSON.parse(text.replace(/'/g, '"'));
    return NEEDED;   // ما يُحسب عند الفتح يُعطيه الاختبارُ في `state`
};

/** ما يُقرأ من المصدر مرّةً واحدة لكلّ نصّ: الحالاتُ والاستيرادُ والدوالُّ مترجمةً. */
const parsed = new Map();
const parse = (file, src, fns) => {
    const key = `${file}\n${fns}\n${src}`;
    if (parsed.has(key)) return parsed.get(key);
    const first = {};
    for (const m of src.matchAll(/^ {4}const \[(\w+), (?:set\w+)\] = useState(?:<[^\n]*?>)?\((.*?)\);/gm)) first[m[1]] = literal(m[2].trim());

    const from = {};
    for (const m of src.matchAll(/(?:^|(?<=;))\s*import\s+(?:type\s+)?(\w+)?,?\s*(?:\{([^}]*)\})?\s*from '([^']+)';/gm)) {
        if (m[1]) from[m[1]] = [m[3], 'default'];
        for (const n of (m[2] || '').split(',').map((x) => x.trim()).filter(Boolean)) {
            const [real, as] = n.replace(/^type\s+/, '').split(/\s+as\s+/);
            from[as || real] = [m[3], real];
        }
    }
    const js = ts.transpileModule(fns.map((f) => cutFn(src, f)).join('\n'), {
        reportDiagnostics: true,
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
    });
    const bad = (js.diagnostics || [])[0];
    if (bad) throw new Error(`${file}: ${ts.flattenDiagnosticMessageText(bad.messageText, ' ')}`);
    const code = js.outputText.replace(/^\s*"use strict";/, '').replace(/^export \{\};\s*$/m, '');
    const make = new Function('scope', `with (scope) { ${code}\n return { ${fns.join(', ')} }; }`);
    parsed.set(key, { first, from, make });
    return parsed.get(key);
};

const screenFns = ({ file, fns, known = {}, state = {}, patched = {}, globals = {}, stubs = {} }) => {
    const { first, from, make } = parse(file, patched[file] ?? read(file), fns);
    const live = { ...first, ...state };
    const load = makeLoader({ patched, globals, stubs });
    const scope = new Proxy(live, {
        has: (_, k) => typeof k === 'string' && !(k in globalThis && !(k in globals) && !(k in known) && !(k in live) && !from[k]) && !fns.includes(k),
        get: (_, k) => {
            if (typeof k !== 'string') return undefined;
            if (k in known) return known[k];
            if (k in globals) return globals[k];
            const setter = /^set([A-Z]\w*)$/.exec(k);
            const name = setter && setter[1][0].toLowerCase() + setter[1].slice(1);
            if (setter && name in live) return (v) => { live[name] = typeof v === 'function' ? v(live[name]) : v; };
            if (k in live) {
                if (live[k] === NEEDED) throw new Error(`حالةٌ لم تُعطَ للاختبار: ${k}`);
                return live[k];
            }
            if (from[k] && /\/(utils|data|shared)\//.test(from[k][0].replace(/^(\.\.\/)+/, '/'))) {
                return load(path.posix.join(path.posix.dirname(file), from[k][0]))[from[k][1]];
            }
            throw new Error(`اسمٌ لم يُعطَ للاختبار: ${k}`);
        },
    });
    return { ...make(scope), state: live };
};

module.exports = { screenFns, cutFn };
