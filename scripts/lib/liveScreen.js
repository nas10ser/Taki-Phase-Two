/**
 * liveScreen.js — شاشةٌ كاملةٌ حيّةٌ بلا متصفّح (v17.47)
 *
 * `live` في `realModules.js` تُشغّل مكوّناً واحداً بخطّافاته، وأبناؤه ذوو الخطّافات يُشغَّل كلٌّ وحده. وهنا الشجرةُ كلُّها كما في
 * React: لكلّ مكوّنٍ خطّافاتُه تبقى ما بقي في موضعه وتُفكّ حين يغيب · والآثارُ بعد ربط المراجع، الأبناءُ قبل الآباء ·
 * وتغيُّرُ الحالة يُعيد الرسم · وعنصرُ الصفحة هو نفسُه بين الرسمات ما بقي موضعُه، فيُعرف إن نُزع التركيزُ من حقل.
 *
 *   const ui = mountScreen(Screen, props);
 *   ui.type(ui.input('05xxxxxxxx'), '0551234567');   كتابةٌ كما يُسلّمها المتصفّح: لا شيءَ لحقلٍ معطَّلٍ أو للقراءة فقط
 *   await ui.press('إرسال رمز التحقق');              ضغطةٌ وما يتبعها — `false` لزرٍّ معطَّل
 *   ui.text() · ui.html() · ui.focused()             ما يُقرأ · ما يُرسم · أين المؤشّر
 */
'use strict';
/* global setImmediate, queueMicrotask */
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { textOf } = require('./realModules');

const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
const idle = () => new Promise((r) => { setImmediate(r); });

const mountScreen = (Root, props = {}) => {
    let cur = null, queue = [], refs = [], dirty = false, asked = false, tree = [], focus = null, seen = 0;
    const redraw = () => {
        dirty = true;
        if (asked) return;
        asked = true;
        queueMicrotask(() => { asked = false; if (dirty) draw(); });
    };
    const slot = (make) => { const at = cur, k = at.i++; return at.slots[k] || (at.slots[k] = make(at)); };
    const effect = (fn, deps) => {
        const s = slot(() => ({ effect: true }));
        if (s.ran && same(s.deps, deps)) return;
        Object.assign(s, { ran: true, deps });
        queue.push(() => { if (typeof s.stop === 'function') s.stop(); s.stop = fn(); });
    };
    const memo = (make, deps) => { const s = slot(() => ({})); if (!same(s.deps, deps)) { s.v = make(); s.deps = deps; } return s.v; };
    const HOOKS = {
        useState(init) {
            const s = slot((owner) => {
                const cell = { v: typeof init === 'function' ? init() : init };
                cell.set = (x) => {
                    const next = typeof x === 'function' ? x(cell.v) : x;
                    if (owner.gone || Object.is(next, cell.v)) return;
                    cell.v = next;
                    redraw();
                };
                return cell;
            });
            return [s.v, s.set];
        },
        useRef: (init) => slot(() => ({ current: init })),
        useCallback: (fn, deps) => memo(() => fn, deps),
        useMemo: memo, useDeferredValue: (v) => v, useEffect: effect, useLayoutEffect: effect,
    };
    const born = (type) => ({ type, slots: [], i: 0, kids: new Map(), hosts: new Map(), gone: false });
    const root = born(null);
    const drop = (at) => {
        at.kids.forEach(drop);
        at.gone = true;
        at.slots.forEach((s) => { if (s.effect && typeof s.stop === 'function') s.stop(); });
        at.hosts.forEach((h) => { if (h.ref) h.ref.current = null; if (focus === h) focus = null; });
    };
    const kindOf = (type) => (type && typeof type === 'object' && type.$$typeof ? Symbol.keyFor(type.$$typeof) : '');
    /** ما ترسمه `el` من عناصر الصفحة. `where` موضعُها داخل مكوّنها، وفيه أنواعُ ما فوقها: تبدّلُ أحدها يُعيد التركيبَ تحته. */
    const expand = (el, at, where) => {
        if (el === null || el === undefined || typeof el === 'boolean') return [];
        if (Array.isArray(el)) return el.flatMap((c, i) => expand(c, at, `${where}/${c && c.key !== null && c.key !== undefined ? `k${c.key}` : i}`));
        if (!React.isValidElement(el)) return [String(el)];
        let { type } = el;
        if (el.key !== null) where += `#${el.key}`;
        // أغلفةُ React تُرسم بما في داخلها، والمؤجَّلُ (`lazy`) لا يُنتظر
        while (kindOf(type) === 'react.memo') type = type.type;
        if (kindOf(type) === 'react.forward_ref') { const { render } = type; type = render.plain || (render.plain = (p) => render(p, null)); }
        if (kindOf(type) === 'react.lazy') return [];
        if (type === React.Suspense) return expand([].concat(el.props.children), at, `${where}<…>`);
        if (type === React.Fragment) return expand([].concat(el.props.children), at, `${where}<>`);
        if (typeof type === 'function') {
            let inst = at.kids.get(where);
            if (inst && inst.type !== type) { drop(inst); inst = null; }
            if (!inst) at.kids.set(where, inst = born(type));
            inst.seen = seen; inst.i = 0;
            const before = cur;
            cur = inst;
            let out;
            try { out = type(el.props); } finally { cur = before; }
            const nodes = expand(out, inst, '');
            sweep(inst);
            return nodes;
        }
        if (typeof type !== 'string') throw new Error(`عنصرٌ لا تعرفه الأداة: ${String(type && type.$$typeof)}`);
        const here = `${where}<${type}>`;
        let host = at.hosts.get(here);
        if (!host) at.hosts.set(here, host = { focus() { focus = host; }, scrollIntoView() {}, contains: (h) => h === host || host.kids.some((k) => typeof k === 'object' && k.contains(h)) });
        host.seen = seen; host.type = type; host.props = el.props;
        host.kids = expand([].concat(el.props.children), at, here);
        if (host.ref && host.ref !== el.ref) host.ref.current = null;
        host.ref = el.ref && typeof el.ref === 'object' ? el.ref : null;
        if (host.ref) refs.push(host);
        return [host];
    };
    /** ما لم يُرسم في هذه الدورة يُفكّ. */
    const sweep = (at) => {
        at.kids.forEach((inst, k) => { if (inst.seen !== seen) { at.kids.delete(k); drop(inst); } });
        at.hosts.forEach((h, k) => {
            if (h.seen === seen) return;
            at.hosts.delete(k);
            if (h.ref) h.ref.current = null;
            if (focus === h) focus = null;
        });
    };
    const draw = () => {
        for (let n = 0; n === 0 || dirty; n++) {
            if (n > 40) throw new Error('رسمٌ لا ينتهي');
            dirty = false; queue = []; refs = []; seen++;
            const real = Object.fromEntries(Object.keys(HOOKS).map((k) => [k, React[k]]));
            Object.assign(React, HOOKS);
            try { tree = expand(React.createElement(Root, props), root, ''); sweep(root); } finally { Object.assign(React, real); }
            refs.forEach((h) => { h.ref.current = h; });
            queue.forEach((run) => run());
        }
    };
    const all = (pred = () => true, from = tree, out = []) => {
        from.forEach((h) => { if (typeof h === 'object') { if (pred(h)) out.push(h); all(pred, h.kids, out); } });
        return out;
    };
    const element = (h) => (typeof h === 'string' ? h : React.createElement(h.type, { ...h.props, children: undefined }, ...h.kids.map(element)));
    const page = (nodes) => React.createElement(React.Fragment, null, ...nodes.map(element));
    const words = (h) => textOf(page([h])).join(' ');
    const one = (what, hits) => { if (hits.length !== 1) throw new Error(`${what}: وُجد ${hits.length}`); return hits[0]; };
    const event = (more) => ({ preventDefault() {}, stopPropagation() {}, ...more });
    const flush = (out) => { if (dirty) draw(); return out; };

    const ui = {
        all,
        /** يمضي ما ينتظر دورَه ويُرسم ما تغيّر. */
        async settle(rounds = 12) { for (let i = 0; i < rounds; i++) await idle(); return ui; },
        lines: () => textOf(page(tree)),
        text: () => ui.lines().join('\n'),
        html: () => renderToStaticMarkup(page(tree)),
        buttons: (label) => all((h) => h.type === 'button' && (words(h).includes(label) || h.props['aria-label'] === label)),
        button: (label) => one(`زرُّ «${label}»`, ui.buttons(label)),
        ready: (label) => { const hits = ui.buttons(label); return hits.length === 1 && !hits[0].props.disabled; },
        has: (text) => ui.text().includes(text),
        inputs: (placeholder) => all((h) => h.type === 'input' && h.props.placeholder === placeholder),
        input: (placeholder) => one(`حقلُ «${placeholder}»`, ui.inputs(placeholder)),
        focused: () => focus,
        words,
        /** ضغطةٌ تُطلَق ولا تُنتظر — والمتصفّحُ لا يُسلّمها لزرٍّ معطَّل. */
        tap(label) {
            const b = typeof label === 'string' ? ui.button(label) : label;
            if (b.props.disabled) return false;
            focus = b;
            return flush(b.props.onClick(event())) ?? null;
        },
        async press(label) { const done = ui.tap(label); if (done === false) return false; await ui.settle(); return true; },
        /** كتابةٌ أو لصقٌ في الحقل: قيمتُه كلُّها بعدها. */
        type(field, value) {
            if (field.props.disabled || field.props.readOnly) return false;
            focus = field;
            flush(field.props.onChange(event({ target: { value } })));
            return true;
        },
        key(field, key) { flush(field.props.onKeyDown && field.props.onKeyDown(event({ key }))); },
        leave(field) { focus = null; flush(field.props.onBlur && field.props.onBlur(event())); },
        close: () => { drop(root); root.kids.clear(); },
    };
    draw();
    return ui;
};

module.exports = { mountScreen };
