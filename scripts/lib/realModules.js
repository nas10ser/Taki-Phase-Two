/**
 * realModules.js — وحداتُ الموقع (TS/TSX) تُشغَّل في الاختبار كما تُشحن (v17.39)
 *
 *   const load = makeLoader({ stubs, globals, patched });
 *   const { pushService } = load('src/services/pushService');
 *
 * `stubs`   بدائلُ ما لا يخصّ السؤال، بآخر المسار (`'context/AppContext'`): الاستيرادُ يُكتب بأعماقٍ مختلفة.
 * `globals` ما يراه الكودُ من المتصفّح (`window` · `navigator` · `localStorage` …) — يُحقن لا يُوضع على العمليّة.
 * `patched` مصادرُ مكسورةٌ عمداً بمساراتها. وخطأُ نحوٍ فيها يُرمى باسمه، فلا يُحسب سقوطاً للسبب المقصود.
 *
 * ولكلّ مُحمِّلٍ ذاكرتُه وحده: مُحمِّلٌ جديد = صفحةٌ فُتحت من جديد.
 *
 *   const ui = live(PushOptIn, { place: 'orders' });     // يُرسم وتجري آثارُه
 *   ui.text()                     ما يقرؤه الإنسان
 *   await ui.press('تفعيل')       ضغطةٌ على الزرّ الذي يحمل هذا النصّ — `false` إن كان معطَّلاً
 *   ui.all((el) => …)             عناصرُ الشاشة، ومعها ما ترسمه المكوّناتُ الصغيرة التي بلا خطّافات
 *   ui.child('Packages')          شاشةٌ داخل الشاشة: مكوّنٌ بخطّافاته كما ناداه أبوه، يُشغَّل وحده حيّاً
 */
'use strict';
const fs = require('fs');
const path = require('path');
const Module = require('module');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { makeReact } = require('./miniReact');

const ROOT = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const compiled = new Map();
const compile = (file, src) => {
    const key = `${file}\n${src}`;
    if (!compiled.has(key)) {
        const out = ts.transpileModule(src.replace(/import\.meta\.url/g, '"file:///x"'), {
            fileName: file, reportDiagnostics: true,
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true },
        });
        const bad = (out.diagnostics || []).find((d) => d.category === ts.DiagnosticCategory.Error);
        if (bad) throw new Error(`${file}: ${ts.flattenDiagnosticMessageText(bad.messageText, ' ')}`);
        compiled.set(key, out.outputText);
    }
    return compiled.get(key);
};

const makeLoader = ({ stubs = {}, globals = {}, patched = {} } = {}) => {
    const cache = new Map();
    const names = Object.keys(globals);
    const stubOf = (id) => {
        const bare = id.replace(/^(\.\.?\/)+/, '');
        const k = Object.keys(stubs).find((s) => id === s || bare === s);
        return k ? stubs[k] : null;
    };
    const load = (rel) => {
        const file = ['', '.tsx', '.ts', '.js', '/index.ts', '/index.tsx'].map((e) => rel + e)
            .find((f) => f in patched || (fs.existsSync(path.join(ROOT, f)) && fs.statSync(path.join(ROOT, f)).isFile()));
        if (!file) throw new Error(`ملفٌّ غيرُ موجود: ${rel}`);
        const js = file.endsWith('.js');   // `shared/` كما يقرؤها البوت — إلّا المكسورُ منها عمداً
        if (js && !(file in patched)) return require(path.join(ROOT, file));
        if (cache.has(file)) return cache.get(file).exports;
        const m = new Module(path.join(ROOT, file), null);
        cache.set(file, m);
        const req = (id) => stubOf(id)
            || (id.startsWith('.') ? load(path.posix.join(path.posix.dirname(file), id)) : require(path.join(ROOT, 'node_modules', id)));
        try { new Function('exports', 'require', 'module', ...names, js ? patched[file] : compile(file, patched[file] ?? read(file)))(m.exports, req, m, ...names.map((n) => globals[n])); }
        catch (e) { cache.delete(file); throw e; }   // وحدةٌ لم تكتمل لا تُحفظ: من يطلبها بعدها يرى السببَ نفسَه
        return m.exports;
    };
    return load;
};

/** ما يقرؤه الإنسان: نصُّ الصفحة وعناوينُ الأزرار، وسطرٌ لكلّ كتلة. */
const textOf = (el) => {
    const html = renderToStaticMarkup(el);
    const attrs = [...html.matchAll(/\s(?:aria-label|title|placeholder|alt)="([^"]*)"/g)].map((m) => m[1]);
    return [html.replace(/<\/?(?:strong|em|b|i|a|code|span)\b[^>]*>/g, '').replace(/<[^>]+>/g, '\n'), ...attrs].join('\n')
        .replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
        .split('\n').map((x) => x.trim()).filter(Boolean);
};

const HOOKS = ['useState', 'useRef', 'useCallback', 'useEffect', 'useLayoutEffect', 'useMemo', 'useDeferredValue'];
/** ينفّذ `fn` وخطّافاتُ React مستبدَلةٌ بهذه — وتُعاد مهما وقع. */
const withHooks = (hooks, fn) => {
    const real = Object.fromEntries(HOOKS.map((k) => [k, React[k]]));
    // القيمةُ المؤجَّلةُ هنا قيمتُها: لا رسمَ متزامناً يُؤجَّل عنه شيء.
    Object.assign(React, { useDeferredValue: (v) => v }, hooks);
    try { return fn(); } finally { Object.assign(React, real); }
};
const noHooks = Object.fromEntries(HOOKS.map((k) => [k, () => { throw new Error(`مكوّنٌ ابنٌ بخطّاف (${k}): ضع له بديلاً أو اختبره وحده`); }]));

/** ما وراء `memo`: بلا هذا يُتخطّى المكوّنُ كلُّه بصمت، فيُقال «لا زرَّ» وزرُّه مرسوم. */
const bareType = (type) => (type && type.$$typeof === Symbol.for('react.memo') ? bareType(type.type) : type);

/** عناصرُ الشجرة كما تصل المتصفّح: مكوّنٌ صغيرٌ بلا خطّافات يُنادى، وغيرُه يُرفض — إلّا ما سُمّي في `apart`: يُختبر وحده بـ`child`. */
const hostNodes = (el, out = [], apart = []) => {
    if (Array.isArray(el)) { el.forEach((x) => hostNodes(x, out, apart)); return out; }
    if (!React.isValidElement(el)) return out;
    const type = bareType(el.type);
    if (typeof type === 'function') return apart.includes(type.name) ? out : hostNodes(withHooks(noHooks, () => type(el.props)), out, apart);
    if (typeof type === 'string') out.push(el);
    return hostNodes(el.props.children, out, apart);
};

/** المكوّناتُ المناداةُ بهذا الاسم في شجرة الأب — بلا مناداتها. */
const calledAs = (el, name, out = []) => {
    if (Array.isArray(el)) { el.forEach((x) => calledAs(x, name, out)); return out; }
    if (!React.isValidElement(el)) return out;
    if (typeof el.type === 'function' && el.type.name === name) out.push(el);
    return calledAs(el.props.children, name, out);
};

const settle = () => new Promise((r) => setTimeout(r, 0));
/** مكوّنٌ حيٌّ بلا متصفّح: `C` نفسُه بخطّافاتٍ من `miniReact`، وما تحته يرسمه React الحقيقيّ. */
const live = (C, props = {}, { apart = [] } = {}) => {
    const mini = makeReact();
    const hooks = { useState: mini.useState, useRef: mini.useRef, useCallback: mini.useCallback, useEffect: mini.useEffect, useLayoutEffect: mini.useEffect, useMemo: (fn) => fn() };
    let tree = null;
    const ui = {
        draw() { tree = withHooks(hooks, () => mini.render(() => C(props))); return ui; },
        async settle(rounds = 4) { for (let i = 0; i < rounds; i++) { await settle(); ui.draw(); } return ui; },
        lines: () => (tree ? textOf(tree) : []),
        text: () => ui.lines().join('\n'),
        all: (pred = () => true) => hostNodes(tree, [], apart).filter(pred),
        buttons: (label) => ui.all((e) => e.type === 'button' && (textOf(e).join(' ').includes(label) || e.props['aria-label'] === label)),
        /** أمامه زرٌّ واحدٌ بهذا النصّ ويقبل الضغط؟ */
        ready: (label) => { const hits = ui.buttons(label); return hits.length === 1 && !hits[0].props.disabled; },
        /** الزرُّ الوحيدُ الذي يحمل هذا النصَّ (أو اسمُه لقارئ الشاشة) — وغيابُه أو تكرارُه خطأٌ في الاختبار لا نتيجة. */
        button(label) {
            const hits = ui.buttons(label);
            if (hits.length !== 1) throw new Error(`زرُّ «${label}»: وُجد ${hits.length}`);
            return hits[0];
        },
        /** ضغطةٌ تُطلَق ولا تُنتظر: لمن يختبر ما يقع أثناءها. والمتصفّحُ لا يُسلّم ضغطةً لزرٍّ معطَّل. */
        tap(label) {
            const b = ui.button(label);
            if (b.props.disabled) return false;
            return b.props.onClick({ preventDefault() {}, stopPropagation() {} });
        },
        /** كم مرّةً يُنادى مكوّنٌ بهذا الاسم في الشاشة الآن؟ */
        count: (name) => calledAs(tree, name).length,
        /**
         * الابنُ الوحيدُ بهذا الاسم، حيّاً بما مرّره له أبوه — وغيابُه أو تكرارُه خطأٌ في الاختبار.
         * و`bag` كائنٌ فارغٌ يُملأ بما مرّره الأب ثمّ يُبدَّل من الاختبار: أبٌ أعاد الرسم بقيمٍ جديدة.
         */
        child(name, bag) {
            const hits = calledAs(tree, name);
            if (hits.length !== 1) throw new Error(`‹${name}›: وُجد ${hits.length}`);
            return live(hits[0].type, bag ? Object.assign(bag, hits[0].props) : hits[0].props, { apart });
        },
        /** مفتاحُ التركيب: يتغيّر فيُركَّب المكوّنُ من جديد. */
        keyOf: (name) => calledAs(tree, name).map((e) => e.key).join(),
        async press(label) { const done = ui.tap(label); if (done === false) return false; await done; await ui.settle(); return true; },
        close: mini.unmount,
    };
    return ui.draw();
};

module.exports = { ROOT, read, makeLoader, live, textOf, hostNodes, settle };
