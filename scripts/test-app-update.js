/**
 * test-app-update.js — تحديثُ الصفحة وهي مفتوحة، وفتحُها بلا شبكة (v17.37).
 *
 * قِيس في v17.36 بمتصفّحٍ حقيقيّ: الزيارةُ الأولى تُحمَّل مرّتين، وكذلك أوّلُ فتحٍ بعد كلّ نشرة · ونشرةٌ وصاحبُ الصفحة يكتب
 * تُعيد تحميلَها فيضيع ما كتب · وشريطُ «تحديث جديد» يظهر بلا تحديث · ومخزونُ الجهاز يُمحى عند كلّ فتح · وشاشةُ «لا يوجد
 * اتصال» زرُّها ميّت · وانقطاعُ الشبكة والتطبيقُ مفتوحٌ ثمّ فتحُ شاشةٍ لم تُحمَّل صفحةٌ بيضاء.
 *
 * يُشغَّل هنا ما يُشحن نفسُه: `src/sw-cleanup.ts` · `UpdateBanner.tsx` · `ErrorBoundary.tsx` · `sw.js` · `offline.js` ·
 * `inject-version.js`.
 */
'use strict';
process.exitCode = 1;   // لا نجاحَ إلّا بحكمٍ في آخر الملفّ
/* global setImmediate, Response */
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
const ts = require('typescript');
const { makeReact } = require('./lib/miniReact');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const SRC = Object.fromEntries(['src/sw-cleanup.ts', 'src/utils/overlay.ts', 'src/components/UpdateBanner.tsx', 'src/components/ErrorBoundary.tsx', 'sw.js',
    'offline.js', 'offline.html', 'scripts/inject-version.js', 'src/pages/Register.tsx', 'index.html', 'package.json'].map((p) => [p, read(p)]));
const SITE = 'https://www.takisa.net';
const rest = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

const compiled = new Map();
const compile = (text) => {
    if (!compiled.has(text)) {
        const out = ts.transpileModule(text.replace(/import\.meta\.url/g, `'${SITE}/x.js'`), { reportDiagnostics: true,
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } });
        if (out.diagnostics.length) throw new Error('ترجمة: ' + ts.flattenDiagnosticMessageText(out.diagnostics[0].messageText, ' '));
        compiled.set(text, out.outputText);
    }
    return compiled.get(text);
};
const load = (text, scope, need) => {
    const mod = { exports: {} };
    new vm.Script(`(function (require, module, exports, ${Object.keys(scope).join(', ')}) {${compile(text)}\n})`)
        .runInThisContext()(need, mod, mod.exports, ...Object.values(scope));
    return mod.exports;
};

/** حقلٌ في الصفحة. */
const field = (tag, type = 'text', value = '') => ({
    tag, type, value, isConnected: true,
    matches(sel) { return sel.split(',').map((x) => x.trim()).some((x) => (x.startsWith('[') ? x === `[type="${this.type}"]` : x === this.tag)); },
});

/** صفحةٌ بإصدارٍ، وخادمٌ بإصدار. */
function visit(src, { page = '17.37', server = page, href = `${SITE}/deals?x=1#h`, delay = 0, legacy = [], caches: cacheMode } = {}) {
    const on = {};
    const listen = (t) => (type, fn) => { (on[`${t}:${type}`] ||= []).push(fn); };
    const st = { now: 1e6, server, delay, online: true, href, replaced: [], reloads: 0, asked: [], updates: 0, registered: [], gone: [], events: 0,
        cache: new Set([`taki-cache-v${page}`, 'taki-cache-v17.20']), windows: [], focus: null, keep: false, posted: [], ticks: [] };
    const document = {
        visibilityState: 'visible', body: { style: { overflow: '' } },
        get activeElement() { return st.focus; },
        addEventListener: listen('document'),
        querySelector(sel) {
            if (sel === 'meta[name="taki-version"]') return page ? { getAttribute: () => page } : null;
            if (sel === '[data-keep-page]') return st.keep ? {} : null;
            const parts = sel.split(',').map((x) => x.trim());
            return st.windows.find((w) => parts.some((p) => (p === '.taki-overlay' ? w.overlay
                : p.startsWith('[aria-modal="true"]') && w.modal && !(p.includes(':not([aria-hidden="true"])') && w.hidden)))) || null;
        },
    };
    const reg = { update: async () => { st.updates++; }, waiting: { postMessage: (m) => st.posted.push(m) } };
    const window = {
        location: { get href() { return st.href; }, replace: (u) => { st.replaced.push(u); }, reload: () => { st.reloads++; } },
        history: { state: { key: 'k' }, replaceState: (s, _t, u) => { st.href = u; st.kept = s; } },
        addEventListener: listen('window'), removeEventListener: () => {},
        dispatchEvent: (e) => { if (e.type === 'taki:sw-update-available') st.events++; (on[`window:${e.type}`] || []).forEach((f) => f(e)); },
    };
    const navigator = { serviceWorker: {
        getRegistration: async () => (st.registered.length ? reg : undefined),
        register: async (u, o) => { st.registered.push([String(u), o]); return reg; },
        addEventListener: listen('worker'),
        getRegistrations: async () => ['/sw.js', '/sw.0a1b2c3d.js', ...legacy].map((u) => ({ active: { scriptURL: SITE + u }, unregister: async () => { st.gone.push(u); return true; } })),
    } };
    const caches = { keys: async () => { if (cacheMode === 'throws') throw new Error('SecurityError'); return [...st.cache]; }, delete: async (k) => st.cache.delete(k) };
    window.caches = caches;
    const fetch = async (u) => {
        st.asked.push(u); st.now += st.delay;
        if (!st.online) throw new TypeError('Failed to fetch');
        return { ok: true, text: async () => src['sw.js'].replace(/taki-cache-v[\d.]+/g, `taki-cache-v${st.server}`) };
    };
    const scope = { window, document, navigator, caches, fetch, Date: { now: () => st.now }, setInterval: (f, ms) => { st.ticks.push([f, ms]); return 1; } };
    const overlay = load(src['src/utils/overlay.ts'], { document }, () => ({}));
    const api = load(src['src/sw-cleanup.ts'], scope, (id) => { if (id === './utils/overlay') return overlay; throw new Error('استيرادٌ لا أعرفه: ' + id); });
    const fire = (key, ev = {}) => (on[key] || []).forEach((f) => f(ev));
    return { st, api, window, document,
        type: (el, text) => { el.value = text; fire('document:input', { type: 'input', target: el }); return el; },
        click: (el) => fire('document:click', { type: 'click', target: el }),
        worker: (v) => fire('worker:message', { data: { type: 'TAKI_SW_UPDATED', version: `taki-cache-v${v}` } }),
        async leaveAndReturn(ms = 60_000) {
            document.visibilityState = 'hidden'; fire('document:visibilitychange'); await rest();
            st.now += ms; document.visibilityState = 'visible';
            fire('document:visibilitychange'); fire('window:pageshow'); fire('window:focus'); await rest();
        } };
}
const quiet = (p) => p.st.replaced.length === 0 && p.st.reloads === 0 && p.st.events === 0 && !p.api.updateWaiting();
const swapped = (p, v) => p.st.replaced.length === 1 && new URL(p.st.replaced[0]).searchParams.get('_taki_r')?.startsWith(`${v}-`) && p.st.events === 0;
const offered = (p) => p.st.replaced.length === 0 && p.st.reloads === 0 && p.st.events >= 1 && p.api.updateWaiting() === true;

async function pageCases(src) {
    const out = {};
    const back = async (before, opt) => { const p = visit(src, opt); await rest(); p.st.server = '17.38'; if (before) before(p); await p.leaveAndReturn(); return p; };

    let p = visit(src); await rest(); p.worker('17.37'); await rest();
    out.first = quiet(p) && p.st.registered.length === 1 && p.st.registered[0][0] === `${SITE}/sw.js` && p.st.updates === 1;
    out.cacheKept = p.st.cache.size === 2;
    out.untagged = quiet(await back(null, { page: '' }));

    p = visit(src, { server: '17.38' }); await rest();
    out.openOld = swapped(p, '17.38') && p.st.cache.size === 0 && /\/deals\?x=1&_taki_r=17\.38-\d+#h$/.test(p.st.replaced[0]);

    p = visit(src, { server: '17.38', href: `${SITE}/deals?x=1&_taki_r=17.38-5#h` }); await rest();
    out.noLoop = offered(p);
    out.cleanAddress = p.st.href === `${SITE}/deals?x=1#h` && p.st.kept?.key === 'k';
    p = visit(src, { server: '17.39', href: `${SITE}/deals?_taki_r=17.38-5` }); await rest();
    out.newerAgain = swapped(p, '17.39');

    p = visit(src); await rest(); p.worker('17.38'); await rest();
    out.whileUsing = offered(p);

    p = await back();
    out.back = swapped(p, '17.38') && p.st.cache.size === 0;
    out.backOlder = swapped(await (async () => { const q = visit(src); await rest(); q.st.server = '17.36'; await q.leaveAndReturn(); return q; })(), '17.36');
    out.typed = offered(await back((q) => q.type(field('input'), 'مقهى الحي')));
    out.emptied = swapped(await back((q) => { const el = field('input'); q.type(el, 'مقهى'); q.type(el, ''); }), '17.38');
    out.left = swapped(await back((q) => { q.type(field('textarea', 'textarea'), 'نصّ').isConnected = false; }), '17.38');
    out.chosen = swapped(await back((q) => { q.type(field('select', 'select-one'), 'الرياض'); q.type(field('input', 'checkbox'), 'on'); }), '17.38');
    out.photo = offered(await back((q) => q.click(field('input', 'file'))));
    out.tapped = swapped(await back((q) => q.click(field('button', 'button', 'x'))), '17.38');
    out.focused = offered(await back((q) => { q.st.focus = field('textarea'); }));
    out.windowOpen = offered(await back((q) => q.st.windows.push({ overlay: true })));
    out.menuShut = swapped(await back((q) => q.st.windows.push({ modal: true, hidden: true })), '17.38');
    out.menuOpen = offered(await back((q) => q.st.windows.push({ modal: true, hidden: false })));
    out.scrollLocked = offered(await back((q) => { q.document.body.style.overflow = 'hidden'; }));
    out.awaitsMail = offered(await back((q) => { q.st.keep = true; }));
    out.lateAnswer = offered(await back((q) => { q.st.delay = 5000; }));

    p = visit(src); await rest(); await p.leaveAndReturn(5000); await p.leaveAndReturn(20_000);
    out.asksSparingly = p.st.asked.length === 2 && new Set(p.st.asked).size === 2;
    p = visit(src); await rest(); p.st.online = false; p.st.server = '17.38'; await p.leaveAndReturn();
    const silent = quiet(p); p.st.online = true; await p.leaveAndReturn();
    out.noNetwork = silent && swapped(p, '17.38');
    p = visit(src); await rest(); p.document.visibilityState = 'hidden'; p.st.ticks.forEach(([f]) => f());
    out.workerAsked = p.st.updates === 1 && p.st.ticks.length === 1 && p.st.ticks[0][1] === 60_000;

    p = visit(src, { legacy: ['/firebase-messaging-sw.js'] }); await rest();
    out.legacyGone = p.st.gone.join() === '/firebase-messaging-sw.js';
    p = visit(src, { caches: 'throws' }); await rest(); await p.api.applySwUpdate().catch(() => {});
    out.applyAlways = p.st.replaced.length === 1 && p.st.posted[0]?.type === 'SKIP_WAITING';
    return out;
}

const element = (type, props, ...kids) => ({ type, props: { ...props, children: kids.flat() } });
const kidsOf = (t) => (t && typeof t === 'object' && t.type !== 'style' ? t.props?.children || [] : []);
const buttonsIn = (t) => [...(t?.type === 'button' ? [t] : []), ...kidsOf(t).flatMap(buttonsIn)];
const textIn = (t) => (typeof t === 'string' ? t : kidsOf(t).map(textIn).join(' '));
const ARABIC = /[\u0600-\u06FF]/;

/** الشريطُ نفسُه: يظهر وإن سبقه الحدث، ويُخفى، ويعود. */
async function bannerCases(src) {
    const out = {};
    const mount = (p, language) => {
        const R = makeReact();
        R.createElement = element;
        const { default: Banner } = load(src['src/components/UpdateBanner.tsx'], { window: p.window }, (id) => (id === 'react' ? { __esModule: true, default: R, ...R }
            : id.endsWith('sw-cleanup') ? p.api : { useApp: () => ({ language }) }));
        const draw = () => { R.render(() => Banner({})); return R.render(() => Banner({})); };
        return { draw, buttons: () => buttonsIn(draw()), text: () => textIn(draw()) };
    };
    const p = visit(src); await rest();
    const before = mount(p, 'ar').draw() === null;
    p.worker('17.38'); await rest();
    const ar = mount(p, 'ar'), en = mount(p, 'en');
    out.bannerLate = before && /تحديث جديد جاهز/.test(ar.text());
    out.bannerWords = /أكمل ما بيدك/.test(ar.text()) && !ARABIC.test(en.text() + en.buttons().map((b) => b.props['aria-label'] || '').join('')) && /Update now/.test(en.text());
    const [, later] = ar.buttons();
    if (later) later.props.onClick();
    const hidden = ar.draw() === null; p.worker('17.38');
    out.bannerLater = !!later && later.props['aria-label'] === 'لاحقاً' && hidden && ar.draw() !== null;
    const [go] = ar.buttons(); if (go) go.props.onClick(); await rest();
    out.bannerApplies = swapped({ st: { ...p.st, events: 0 } }, '17.38') && ar.buttons().length === 1 && ar.buttons()[0].props.disabled === true;
    return out;
}

/** شاشةُ الخطأ: شاشةٌ لم تُحمَّل — لنشرةٍ أو لانقطاع. */
async function failedCases(src) {
    const out = {};
    const chunk = new TypeError('Failed to fetch dynamically imported module: https://www.takisa.net/Contests.0a1b2c3d.js');
    const make = ({ net = true, worker = true, lang = 'ar' } = {}) => {
        const st = { now: 5e6, net, reloads: 0, unregistered: 0, sent: [], cache: new Set(['a', 'b']), timers: [], tab: new Map() };
        const reg = { unregister: async () => { st.unregistered++; return true; } };
        const navigator = { serviceWorker: { controller: worker ? {} : null, getRegistrations: async () => [reg], getRegistration: async () => reg } };
        const caches = { keys: async () => [...st.cache], delete: async (k) => st.cache.delete(k) };
        const window = { caches, location: { reload: () => { st.reloads++; } } };
        const Component = class { constructor(props) { this.props = props; } setState(x) { this.state = { ...this.state, ...x }; } };
        const { default: Boundary } = load(src['src/components/ErrorBoundary.tsx'], { window, navigator, caches, document: { documentElement: { lang } },
            sessionStorage: { getItem: (k) => st.tab.get(k) ?? null, setItem: (k, v) => st.tab.set(k, v) }, console: { error() {} }, Date: { now: () => st.now }, setTimeout: (f, ms) => st.timers.push([f, ms]),
            fetch: () => (st.net === 'hangs' ? new Promise(() => {}) : st.net ? Promise.resolve({ ok: true }) : Promise.reject(new TypeError('Failed to fetch'))) },
        (id) => (id === 'react' ? { __esModule: true, default: { createElement: element }, Component } : { captureError: (e) => st.sent.push(e) }));
        const it = new Boundary({ children: 'الشاشة' });
        const crash = async (error) => { it.setState(Boundary.getDerivedStateFromError(error)); const first = textIn(it.render()); it.componentDidCatch(error, { componentStack: '' }); await rest(); return first; };
        return { st, it, crash, text: () => textIn(it.render()), buttons: () => buttonsIn(it.render()) };
    };
    let s = make(); const splash = await s.crash(chunk);
    out.ebRelease = s.st.reloads === 1 && s.st.cache.size === 0 && s.st.sent.length === 0 && /نعيد تحميل/.test(splash);
    out.ebKeepsWorker = s.st.unregistered === 0;
    s = make({ net: false }); await s.crash(chunk);
    out.ebOffline = s.st.reloads === 1 && s.st.cache.size === 2 && s.st.unregistered === 0;
    s = make({ net: 'hangs' }); await s.crash(chunk); const waits = s.st.reloads === 0 && s.buttons().length === 0;
    s.st.timers.forEach(([f]) => f()); await rest();
    out.ebHangs = waits && s.st.timers.length === 1 && s.st.timers[0][1] >= 2000 && s.st.timers[0][1] <= 8000 && s.st.reloads === 1 && s.st.cache.size === 2;
    s = make({ net: false, worker: false }); await s.crash(chunk); const stays = s.st.reloads === 0 && s.buttons().length === 1;
    s.st.net = true; if (s.buttons()[0]) s.buttons()[0].props.onClick(); const busy = s.buttons().length === 0; await rest();
    out.ebNoWorker = stays && busy && s.st.reloads === 1;
    s = make(); await s.crash(chunk); s.st.now += 20_000; await s.crash(chunk); const once = s.st.reloads === 1 && s.buttons().length === 1;
    s.st.now += 30_000; await s.crash(chunk);
    out.ebOnce = once && s.st.reloads === 2;
    s = make(); await s.crash(new TypeError('x is not a function')); const both = s.buttons();
    const kept = s.st.reloads === 0 && s.st.sent.length === 1 && both.length === 2; both[0]?.props.onClick();
    out.ebRealError = kept && s.it.render() === 'الشاشة';
    out.ebWords = ['ar', 'en'].every((lang) => [chunk, new Error('x')].every((e) => { const q = make({ lang }); q.st.tab.set('TAKI_CHUNK_AUTO_RECOVER_AT', String(q.st.now)); q.crash(e);
        const all = q.text(), named = [...all.matchAll(/[«“]([^»”]+)[»”]/g)].map((m) => m[1]), drawn = q.buttons().map(textIn).join(' | ');
        return named.length > 0 && named.length === q.buttons().length && named.every((n) => drawn.includes(n)) && (lang === 'ar' || !ARABIC.test(all)); }));
    return out;
}

/** الخدمةُ العاملة نفسُها بمخزونٍ وشبكةٍ في الذاكرة. */
async function workerCases(src) {
    const out = {};
    const make = ({ stored = {} } = {}) => {
        const on = {}, boxes = new Map(Object.entries(stored).map(([k, v]) => [k, new Map(Object.entries(v))]));
        const net = { up: true, status: 200, asked: [] };
        const key = (r) => (typeof r === 'string' ? r : new URL(r.url).pathname + new URL(r.url).search);
        const reply = (u) => new Response(`جسم ${u}`, { status: net.status });
        const fetch = async (r) => { const u = key(r); net.asked.push(u); if (!net.up) throw new TypeError('Failed to fetch'); return reply(u); };
        const box = (m) => ({ match: async (r) => { const v = m.get(key(r)); return v === undefined ? undefined : new Response(v); },
            put: async (r, res) => { m.set(key(r), await res.text()); }, add: async (u) => { const r = await fetch(u); if (!r.ok) throw new TypeError('bad'); m.set(u, await r.text()); } });
        const caches = { open: async (n) => { if (!boxes.has(n)) boxes.set(n, new Map()); return box(boxes.get(n)); }, keys: async () => [...boxes.keys()], delete: async (n) => boxes.delete(n),
            match: async (r) => { for (const m of boxes.values()) if (m.has(key(r))) return new Response(m.get(key(r))); return undefined; } };
        const self = { location: new URL(SITE), addEventListener: (t, f) => { on[t] = f; }, skipWaiting() {}, clients: { claim: async () => {}, matchAll: async () => [] }, registration: {} };
        vm.runInNewContext(src['sw.js'], { self, caches, fetch, Response, URL, Request: class {}, console, setTimeout, clearTimeout, Promise }, { filename: 'sw.js' });
        const get = async (p, mode = 'navigate') => {
            let answer, waited = [];
            on.fetch({ request: { url: SITE + p, method: 'GET', mode, destination: mode === 'navigate' ? 'document' : '', headers: { get: () => '' } }, respondWith: (x) => { answer = x; }, waitUntil: (x) => { waited.push(x); } });
            const r = answer && await answer; await Promise.all(waited); await rest();
            return r ? { status: r.status, body: await r.text() } : null;
        };
        return { get, net, boxes };
    };
    const NOW = `taki-cache-v${/taki-cache-v([\d.]+)/.exec(src['sw.js'])[1]}`;
    let w = make();
    out.swAsk = await w.get('/sw.js?_v=5', 'cors') === null && w.boxes.size === 0;
    let r = await w.get('/deals');
    out.swOnline = r.body === 'جسم /deals' && w.boxes.get(NOW)?.get('/index.html') === 'جسم /deals';
    out.swKeepsScreen = w.boxes.get(NOW)?.has('/offline.html') === true && w.boxes.get(NOW).has('/offline.js');
    const again = w.net.asked.length; await w.get('/deals');
    out.swKeepsOnce = w.net.asked.length === again + 1;
    r = await w.get('/turnstile-bridge.html');
    out.swBridge = r.body === 'جسم /turnstile-bridge.html' && w.boxes.get(NOW).get('/index.html') === 'جسم /deals';
    w.net.status = 500; r = await w.get('/deals?y=1'); w.net.status = 200;
    out.swServerError = r.status === 500 && w.boxes.get(NOW).get('/index.html') === 'جسم /deals';
    w.net.up = false;
    out.swOffline = (await w.get('/deal/7')).body === 'جسم /offline.html';
    w = make({ stored: { [NOW]: { '/index.html': 'الصفحة' }, 'taki-cache-v17.30': { '/offline.html': 'شاشةٌ أقدم' } } }); w.net.up = false;
    out.swOlderScreen = (await w.get('/')).body === 'شاشةٌ أقدم';
    w = make({ stored: { 'taki-cache-v17.30': { '/index.html': 'الصفحة' } } }); w.net.up = false;
    out.swShellLast = (await w.get('/')).body === 'الصفحة';
    w = make(); w.net.up = false; r = await w.get('/');
    out.swBare = r.status === 503 && /لا يوجد اتصال/.test(r.body) && /No internet connection/.test(r.body) && /<a href="">/.test(r.body);
    return out;
}

/** شاشةُ الانقطاع نفسُها. */
async function screenCases(src) {
    const out = {};
    const html = src['offline.html'];
    const make = ({ lang, pathname = '/deal/7', net = false } = {}) => {
        const on = {}, st = { reloads: 0, replaced: [], asked: 0, net, ticks: [] };
        const texts = [...html.matchAll(/data-en="([^"]*)"[^>]*>([^<]*)</g)].map(([, en, ar]) => ({ textContent: ar, getAttribute: () => en }));
        const el = { retry: { addEventListener: (_t, f) => { st.press = f; } }, state: { textContent: '' } };
        const document = { documentElement: { lang: 'ar', dir: 'rtl' }, visibilityState: 'visible', querySelectorAll: () => texts, getElementById: (id) => el[id], addEventListener: (t, f) => { on[t] = f; } };
        vm.runInNewContext(src['offline.js'], { document, window: { addEventListener: (t, f) => { on[t] = f; } }, localStorage: { getItem: () => lang || null },
            location: { pathname, reload: () => { st.reloads++; }, replace: (u) => st.replaced.push(u) }, Date, setTimeout: (f, ms) => st.ticks.push([f, ms]), setInterval: (f, ms) => st.ticks.push([f, ms]),
            fetch: async () => { st.asked++; if (!st.net) throw new TypeError('Failed to fetch'); return { ok: true }; } });
        return { st, el, document, texts, on, ask: async () => { st.ticks[0][0](); await rest(); } };
    };
    let s = make(); s.st.press();
    out.scRetry = s.st.reloads === 1 && s.el.retry.disabled === true && /جارٍ/.test(s.el.state.textContent);
    s = make({ pathname: '/offline.html' }); s.st.press();
    out.scRoot = s.st.replaced.join() === '/' && s.st.reloads === 0;
    s = make(); await s.ask(); const still = s.st.reloads === 0 && s.st.asked === 1; s.st.net = true; await s.ask(); await s.ask();
    out.scReturns = still && s.st.reloads === 1;
    s = make({ net: true }); s.document.visibilityState = 'hidden'; await s.ask();
    out.scHidden = s.st.asked === 0;
    s = make({ lang: 'en' }); s.st.press();
    out.scEnglish = s.document.documentElement.dir === 'ltr' && s.document.documentElement.lang === 'en' && s.texts.length >= 6
        && !ARABIC.test(s.texts.map((t) => t.textContent).join('') + s.el.state.textContent);
    const visible = html.slice(html.indexOf('<body>')).replace(/<[^>]*data-en="[^"]*"[^>]*>[^<]*</g, '<');
    out.scAllTranslated = !ARABIC.test(visible);
    out.scNoPromise = !/باركود|barcode/i.test(html);
    return out;
}

/** خطوةُ البناء على مجلّدٍ حقيقيّ. */
function buildCases(src) {
    const out = {};
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-version-'));
    const tool = path.join(dir, 'inject.js');
    fs.writeFileSync(tool, src['scripts/inject-version.js']);
    const run = (html, sw) => { fs.writeFileSync(path.join(dir, 'index.html'), html); fs.writeFileSync(path.join(dir, 'sw.js'), sw);
        const r = spawnSync(process.execPath, [tool, dir], { encoding: 'utf8' }); return { rc: r.status, html: fs.readFileSync(path.join(dir, 'index.html'), 'utf8') }; };
    const page = '<html><head><meta charset=UTF-8></head><body></body></html>', sw = 'const a="taki-cache-v17.37"';
    try {
        const one = run(page, sw), two = run(one.html, 'const a="taki-cache-v17.38"');
        out.inWrites = one.rc === 0 && one.html.includes('<meta name="taki-version" content="17.37"></head>');
        out.inRepeats = two.rc === 0 && two.html === one.html.replace('17.37', '17.38');
        out.inMinified = run(page.replace('</head>', '<meta name=taki-version content=17.20></head>'), sw).html === one.html;
        out.inRefuses = run(page, 'const a="taki-cache-v17.37",b="taki-cache-v17.36"').rc === 1 && run(page, 'x').rc === 1 && run('<html><body></body></html>', sw).rc === 1;
    } finally { for (const f of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, f)); fs.rmdirSync(dir); }
    const steps = JSON.parse(src['package.json']).scripts.build.split(' && ');
    const at = (x) => steps.findIndex((s) => s.includes(x));
    out.inChain = at('inject-version.js') > at('fix-head-tags.js') && at('fix-head-tags.js') > at('parcel build') && at('parcel build') > 0;
    out.loaded = /<script type="module" src="\.\/src\/sw-cleanup\.ts"><\/script>/.test(src['index.html']);
    out.codeScreen = /if \(mode === 'verify'\) \{\s*return \([^<]*<div [^>]*data-keep-page=""/.test(src['src/pages/Register.tsx']);
    return out;
}

const cases = async (src) => ({ ...await pageCases(src), ...await bannerCases(src), ...await failedCases(src), ...await workerCases(src), ...await screenCases(src), ...buildCases(src) });

const NAMES = {
    first: 'أوّلُ زيارة: تُحمَّل مرّةً واحدة، ولا شريط، والعاملُ يُسجَّل', cacheKept: 'فتحُ الصفحة لا يمحو مخزونَ الجهاز', untagged: 'صفحةٌ بلا إصدارٍ (خادمُ التطوير) لا تُبدَّل',
    openOld: 'فُتحت وهي أقدمُ من الخادم ⇒ تُبدَّل مرّةً بعنوانها نفسِه', noLoop: 'عادت قديمةً بعد التبديل ⇒ شريطٌ لا حلقة', cleanAddress: 'علامةُ التبديل تُمحى من العنوان وما سواها يبقى',
    newerAgain: 'وصدرت أحدثُ منها ⇒ تُبدَّل لها', whileUsing: 'نشرةٌ وهو يستعملها ⇒ شريطٌ ولا تُبدَّل تحته', back: 'عاد بعد نشرة ⇒ تُبدَّل ويُمحى المخزونُ القديم',
    backOlder: 'أُعيد الخادمُ إلى إصدارٍ أقدم ⇒ تتبعه', typed: 'كتب ولم يُرسل ⇒ لا تُبدَّل', emptied: 'أفرغ ما كتب ⇒ تُبدَّل', left: 'أُرسل النموذجُ وغادر الشاشة ⇒ تُبدَّل',
    chosen: 'قائمةُ مدينةٍ أو مفتاحٌ ليسا كتابة ⇒ تُبدَّل', photo: 'فتح ألبومَ الصور ⇒ لا تُبدَّل حين يعود منه', tapped: 'ضغطةُ زرٍّ ليست كتابة', focused: 'المؤشّرُ في حقل ⇒ لا تُبدَّل',
    windowOpen: 'نافذةٌ مفتوحة ⇒ لا تُبدَّل', menuShut: 'القائمةُ الجانبيّةُ المغلقة ليست نافذةً مفتوحة', menuOpen: 'والمفتوحةُ نافذة', scrollLocked: 'محرّرُ الصورة (يقفل التمرير) ⇒ لا تُبدَّل',
    awaitsMail: 'شاشةٌ تنتظر رسالةَ بريد ⇒ لا تُبدَّل', lateAnswer: 'جوابٌ تأخّر ⇒ شريط', asksSparingly: 'أحداثُ العودة المتتالية سؤالٌ واحد، وكلُّ سؤالٍ بعنوانٍ جديد', noNetwork: 'بلا شبكة: صمت، ثمّ يُسأل عند العودة التالية',
    workerAsked: 'العاملُ يُسأل كلَّ دقيقةٍ والصفحةُ أمامه وحدها', legacyGone: 'عاملٌ من نسخةٍ قديمة يُلغى، وعاملُنا يبقى', applyAlways: 'التبديلُ يقع وإن مُنع المخزون',
    bannerLate: 'الشريطُ يظهر وإن سبق الحدثُ تحميلَه', bannerWords: 'كلماتُه باللغتين', bannerLater: '«لاحقاً» تُخفيه ويعود بعدها', bannerApplies: 'وزرُّه يُبدّل مرّةً واحدة',
    ebRelease: 'شاشةٌ بدّلت نشرةٌ ملفّاتها ⇒ يُمحى المخزونُ وتُعاد مرّةً', ebKeepsWorker: 'ولا يُلغى العامل (معه اشتراكُ الإشعارات)', ebOffline: 'وبلا شبكة ⇒ لا يُمسّ شيء، فتُقدَّم شاشةُ الانقطاع',
    ebHangs: 'وشبكةٌ معلَّقة ⇒ انتظارٌ بسقف', ebNoWorker: 'وبلا عاملٍ ولا شبكة ⇒ تبقى الشاشةُ وزرُّها، لا صفحةٌ بيضاء', ebOnce: 'ولا حلقةَ إعادة تحميل', ebRealError: 'وخطأُ الكود يُبلَّغ ولا يُعيد التحميل، و«متابعة» تعمل', ebWords: 'ونصُّها باللغتين يُسمّي زرَّها كما يُرسم',
    swAsk: 'سؤالُ الإصدار لا يمرّ بالمخزون', swOnline: 'بشبكة: من الخادم، وتُحفظ', swKeepsScreen: 'شاشةُ الانقطاع تُعاد إلى المخزون إن مُحي', swKeepsOnce: 'ومرّةً واحدة', swBridge: 'جسرُ التحقّق لا يُحفظ مكانَ التطبيق',
    swServerError: 'خطأُ الخادم يصل كما هو ولا يُحفظ', swOffline: 'بلا شبكة: شاشةُ الانقطاع لا متجرٌ فارغ', swOlderScreen: 'وتُقرأ من أيّ مخزون', swShellLast: 'وإن غابت فالصفحةُ المحفوظة', swBare: 'وإن غاب كلُّ شيء فسطرٌ باللغتين ورابطٌ يعمل',
    scRetry: 'زرُّ «إعادة المحاولة» يعمل', scRoot: 'والشاشةُ نفسُها لا تُعيد فتحَ نفسها', scReturns: 'وتفتح وحدها حين يعود الاتصال — مرّةً واحدة', scHidden: 'ولا تسأل وهي في الخلفيّة', scEnglish: 'وبالإنجليزيّة لمن اختارها',
    scAllTranslated: 'وكلُّ نصٍّ فيها له ترجمتُه', scNoPromise: 'ولا تَعِد بباركودٍ لا يُفتح بلا شبكة',
    inWrites: 'البناءُ يكتب إصدارَ الصفحة', inRepeats: 'وبناءٌ متكرّرٌ يستبدله', inMinified: 'ويعرف وسماً حذف المُصغِّرُ علاماته', inRefuses: 'ويرفض إصدارين أو غيابَهما أو صفحةً بلا ترويسة', inChain: 'والخطوةُ في سلسلة البناء بعد وسم الترويسة',
    loaded: 'والصفحةُ تُحمّل الوحدة', codeScreen: 'شاشةُ رمز التسجيل موسومةٌ بأنها تنتظر بريداً',
};

const A = 'src/sw-cleanup.ts', B = 'src/components/UpdateBanner.tsx', E = 'src/components/ErrorBoundary.tsx', W = 'sw.js', O = 'offline.js', H = 'offline.html', I = 'scripts/inject-version.js', V = 'src/utils/overlay.ts';
/** كلُّ كسرةٍ: الملفّ · الموضعُ (واحدٌ لا غير) · البديل · وما يسقط بها **بالضبط**. */
const BREAKS = [
    ['كلُّ عاملٍ يتسلّم الصفحةَ تحديث (العيبُ نفسُه)', A, '|| server === APP_VERSION', '', ['first', 'cacheKept', 'whileUsing', 'back', 'backOlder', 'typed', 'emptied', 'left', 'chosen', 'photo', 'tapped', 'focused', 'windowOpen', 'menuShut', 'menuOpen', 'scrollLocked', 'awaitsMail', 'lateAnswer', 'noNetwork', 'applyAlways', 'bannerApplies']],
    ['صفحةٌ بلا إصدارٍ تُقارَن', A, '!APP_VERSION || ', '', ['untagged']],
    ['لا ذاكرةَ لما أُعيد التحميلُ لأجله', A, ' && server !== arrivedFor', '', ['noLoop']],
    ['بعد تبديلٍ لا يُتبع إصدارٌ أحدث', A, 'server !== arrivedFor', '!arrivedFor', ['newerAgain']],
    ['العلامةُ تبقى في العنوان', A, 'u.searchParams.delete(MARK);', '', ['cleanAddress']],
    ['حالةُ التنقّل تضيع مع مسح العلامة', A, 'window.history.replaceState(window.history.state', 'window.history.replaceState(null', ['cleanAddress']],
    ['رسالةُ العامل تُبدّل الصفحةَ تحته', A, 'settle(versionIn(event.data.version), false)', 'settle(versionIn(event.data.version), true)', ['whileUsing', 'bannerLate', 'bannerWords', 'bannerLater', 'bannerApplies']],
    ['ما كُتب لا يُحسب', A, '|| [...touched].some(holdsWork)', '', ['typed', 'photo']],
    ['حقلٌ أُفرغ يبقى محسوباً', A, "(el.type === 'file' || !!el.value)", 'true', ['emptied']],
    ['حقلٌ غادر الشاشةَ يبقى محسوباً', A, 'el.isConnected && (el.type', '(el.type', ['left']],
    ['القوائمُ والمفاتيحُ كتابة', A, ' : el.matches(NOT_WRITING)', ' : false', ['chosen']],
    ['كلُّ ضغطةٍ كتابة', A, "e.type === 'click' ? el.type !== 'file' :", "e.type === 'click' ? false :", ['tapped']],
    ['التركيزُ لا يُحسب', A, "!!document.activeElement?.matches('input, textarea, iframe')", 'false', ['focused']],
    ['النوافذُ لا تُحسب', A, '|| overlayOpen()', '', ['windowOpen', 'menuOpen', 'scrollLocked']],
    ['شاشةُ البريد لا تُحسب', A, "|| !!document.querySelector('[data-keep-page]')", '', ['awaitsMail']],
    ['القائمةُ المغلقةُ نافذةٌ مفتوحة', V, ':not([aria-hidden="true"])', '', ['menuShut']],
    ['قفلُ التمرير لا يُقرأ', V, "document.body.style.overflow === 'hidden'", 'false', ['scrollLocked']],
    ['النافذةُ المركزيّةُ لا تُقرأ', V, '.taki-overlay, ', '', ['windowOpen']],
    ['جوابٌ متأخّرٌ يُبدّل', A, 'Date.now() - asked < FRESH_MS', 'true', ['lateAnswer']],
    ['كلُّ حدثِ عودةٍ سؤال', A, ' || asked - lastProbe < PROBE_GAP_MS', '', ['back', 'backOlder', 'emptied', 'left', 'chosen', 'tapped', 'menuShut', 'asksSparingly', 'noNetwork']],
    ['السؤالُ بعنوانٍ ثابت', A, '`/sw.js?_v=${asked}`', "'/sw.js'", ['asksSparingly']],
    ['العودةُ لا تُسأل', A, "document.addEventListener('visibilitychange', onForeground);\n    window.addEventListener('pageshow', onForeground);\n    window.addEventListener('focus', onForeground);", '', ['back', 'backOlder', 'typed', 'emptied', 'left', 'chosen', 'photo', 'tapped', 'focused', 'windowOpen', 'menuShut', 'menuOpen', 'scrollLocked', 'awaitsMail', 'lateAnswer', 'asksSparingly', 'noNetwork']],
    ['العاملُ يُسأل والصفحةُ في الخلفيّة', A, "if (document.visibilityState === 'visible') reg.update()", 'reg.update()', ['workerAsked']],
    ['التبديلُ لا يمحو المخزون', A, 'await caches.delete(key);', '{ /* */ }', ['openOld', 'back']],
    ['منعُ المخزون يوقف التبديل', A, "    try {\n        if ('caches' in window) for (const key of await caches.keys()) await caches.delete(key);\n    } catch { /* تخزينٌ ممنوع */ }", "    if ('caches' in window) for (const key of await caches.keys()) await caches.delete(key);", ['applyAlways']],
    ['العاملُ القديمُ يبقى', A, 'if (!isOurNewSW) {', 'if (false) {', ['legacyGone']],
    ['الشريطُ ينتظر حدثاً فاته', B, '        onAvail();', '        //', ['bannerLate', 'bannerWords', 'bannerLater']],
    ['«لاحقاً» لا تُخفي', B, 'onClick={() => setAvailable(false)}', 'onClick={() => {}}', ['bannerLater']],
    ['الشريطُ بالعربيّة للإنجليزيّ', B, "'Finish what you’re doing, then update'", "'أكمل ما بيدك'", ['bannerWords']],
    ['زرُّ التحديث يبقى قابلاً للضغط', B, 'setApplying(true); ', '', ['bannerApplies']],
    ['يُلغى العامل (العيبُ نفسُه)', E, "    try {\n      if (answered &&", "    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();\n    try {\n      if (answered &&", ['ebKeepsWorker', 'ebOffline']],
    ['المخزونُ يُمحى بلا شبكة', E, "if (answered && 'caches' in window)", "if ('caches' in window)", ['ebOffline', 'ebHangs']],
    ['المخزونُ لا يُمحى أبداً', E, "if (answered && 'caches' in window)", 'if (false)', ['ebRelease']],
    ['سؤالُ الخادم بلا سقف', E, 'setTimeout(() => done(false), ASK_MS);', 'void done;', ['ebHangs']],
    ['صفحةٌ بيضاء بلا عامل', E, 'if (!answered && !navigator.serviceWorker?.controller)', 'if (false)', ['ebNoWorker']],
    ['الزرُّ صامتٌ أثناء السؤال', E, "    this.setState({ reloading: true });\n", '', ['ebNoWorker']],
    ['حلقةُ إعادة تحميل', E, ' && !recentlyRecovered', '', ['ebOnce', 'ebWords']],
    ['كلُّ خطأٍ يُعيد التحميل', E, 'reloading: isChunkError(error) &&', 'reloading: true &&', ['ebRealError']],
    ['خطأُ الكود لا يُبلَّغ', E, 'if (!isChunkError(error)) {', 'if (false) {', ['ebRealError']],
    ['النصُّ يُسمّي زرّاً آخر', E, "{t('إعادة التحميل', 'Reload')}", "{t('إعادة تحميل كاملة', 'Full reload')}", ['ebWords']],
    ['شاشةُ الخطأ بالعربيّة للإنجليزيّ', E, "'This screen didn’t load'", "'لم تُفتح'", ['ebWords']],
    ['سؤالُ الإصدار يُخزَّن', W, "if (url.pathname === '/sw.js') return;", '', ['swAsk']],
    ['الجسرُ يُحفظ مكانَ التطبيق', W, ' && isAppShell(url)) {', ') {', ['swBridge', 'swServerError']],
    ['الصفحةُ لا تُحفظ', W, "cache.put('/index.html', fresh.clone()).catch(() => {});", '', ['swOnline', 'swBridge', 'swServerError']],
    ['الشاشةُ الأخيرةُ بلا رابطٍ يعمل', W, '<a href="">', '<a>', ['swBare']],
    ['خطأُ الخادم يُحفظ', W, 'fresh.status === 200 && isAppShell', 'isAppShell', ['swServerError']],
    ['شاشةُ الانقطاع لا تُعاد', W, 'event.waitUntil(keepOfflinePage(cache).catch(() => {}));', '', ['swKeepsScreen', 'swOffline']],
    ['وتُعاد كلَّ مرّة', W, 'if (!(await cache.match(p))) await cache.add(p)', 'await cache.add(p)', ['swKeepsOnce']],
    ['الصفحةُ الفارغةُ قبل شاشة الانقطاع', W, "(await inAnyCache('/offline.html')) || (await inAnyCache('/index.html', '/'))", "(await inAnyCache('/index.html', '/')) || (await inAnyCache('/offline.html'))", ['swOffline', 'swOlderScreen']],
    ['الصفحةُ المحفوظةُ لا تُقدَّم', W, " || (await inAnyCache('/index.html', '/'))", '', ['swShellLast']],
    ['الزرُّ ميّت', O, "button.addEventListener('click', function () { reopen(", "button.addEventListener('click', function () { void (", ['scRetry', 'scRoot']],
    ['شاشةُ الانقطاع تُعيد فتحَ نفسها', O, "if (location.pathname === '/offline.html') location.replace('/');\n        else ", '', ['scRoot']],
    ['تُعيد التحميلَ مرّتين', O, 'if (leaving) return;', '', ['scReturns']],
    ['لا تسأل الخادم', O, 'if (res.ok) reopen(', 'if (false) reopen(', ['scReturns']],
    ['تسأل وهي في الخلفيّة', O, " || document.visibilityState === 'hidden'", '', ['scHidden']],
    ['عربيّةٌ دائماً', O, "localStorage.getItem('taki_lang') === 'en'", 'false', ['scEnglish']],
    ['نصٌّ بلا ترجمة', H, '<p data-en="TAKI is open on your device, but it can’t reach the server right now.">', '<p>', ['scAllTranslated', 'scEnglish']],
    ['وعدُ الباركود يعود', H, '<li><span>✈️</span>', '<li data-en="Your barcode works offline">باركود حجزك يعمل</li><li><span>✈️</span>', ['scNoPromise']],
    ['وسمان بعد بناءٍ متكرّر', I, ".replace(TAG, '')", '', ['inRepeats', 'inMinified']],
    ['الوسمُ بلا إصدار', I, 'content="${version}"', 'content=""', ['inWrites', 'inRepeats']],
    ['وسمُ المُصغِّر لا يُعرف', I, 'name="?taki-version"?', 'name="taki-version"', ['inMinified']],
    ['إصداران يُقبلان', I, 'versions.size !== 1', 'versions.size < 1', ['inRefuses']],
    ['الخطوةُ خارج السلسلة', 'package.json', 'node scripts/inject-version.js && ', '', ['inChain']],
    ['الصفحةُ لا تُحمّل الوحدة', 'index.html', './src/sw-cleanup.ts', './src/other.ts', ['loaded']],
    ['شاشةُ الرمز بلا وسم', 'src/pages/Register.tsx', ' data-keep-page=""', '', ['codeScreen']],
];

let done = false;
process.on('beforeExit', () => { if (!done) { console.error('❌ لم يكتمل الاختبار: وعدٌ لا يُحسم.'); process.exit(1); } });
(async () => {
    let passed = 0, failed = 0;
    const check = (name, ok, note = '') => { if (ok) passed++; else { failed++; console.log(`  ✗ ${name}${note ? ` — ${note}` : ''}`); } };
    const good = await cases(SRC);
    for (const [k, name] of Object.entries(NAMES)) check(name, good[k] === true, `${k}=${good[k]}`);
    check('كلُّ حالةٍ لها اسمُها', Object.keys(good).sort().join() === Object.keys(NAMES).sort().join());
    const broken = new Set();
    await Promise.all(BREAKS.map(async ([name, file, from, to, mustFail]) => {
        if (SRC[file].split(from).length !== 2) { check(`🔨 ${name}`, false, `المرساةُ تطابق ${SRC[file].split(from).length - 1} مواضع`); return; }
        let got;
        try { got = await cases({ ...SRC, [file]: SRC[file].replace(from, () => to) }); } catch (e) { check(`🔨 ${name}`, false, 'ترمي: ' + e.message.slice(0, 120)); return; }
        const fell = Object.keys(NAMES).filter((k) => got[k] !== true);
        mustFail.forEach((k) => broken.add(k));
        check(`🔨 ${name}`, fell.slice().sort().join() === mustFail.slice().sort().join(), `سقط: ${fell.join(' ') || 'لا شيء'}`);
    }));
    const unbroken = Object.keys(NAMES).filter((k) => !broken.has(k));
    check('ولكلّ حالةٍ كسرةٌ تُسقطها', unbroken.length === 0, unbroken.join(' '));
    done = true;
    console.log(`${failed ? '❌' : '✅'} تحديثُ الصفحة وشاشةُ الانقطاع: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed ? 1 : 0;
})().catch((e) => { done = true; console.error('❌', e.stack.slice(0, 600)); process.exitCode = 1; });
