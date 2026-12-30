#!/usr/bin/env node
/**
 * test-register-files.js — ملفّاتُ قارئ السجل: ما يُشحن هو ما جُرِّب، وتغييرُه يغيّر عنوانَه (v17.55)
 *
 * المتصفّحُ يحفظها سنةً ولا يسأل عنها. فترقيةُ حزمةٍ بالعنوان نفسِه تجمع عند من زار اللوحةَ من قبلُ بين محرّكٍ قديمٍ
 * وملفٍّ جديد، فتقف القراءةُ عنده وحده ولا يُعرف السبب. ⇒ اسمُ مجلّدها بصمةُ محتواها كلِّه، فلا يُنسى رفعُ رقم.
 */
/* global Response, Headers */
process.exitCode = 1;
const fs = require('fs'), path = require('path'), crypto = require('crypto'), vm = require('vm');
const { makeBreakOf } = require('./lib/breakOf');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const { READER_DIR, READER_FILES } = require('./copy-static');

let pass = 0, fail = 0;
const check = (name, ok, why = '') => { if (ok) pass += 1; else fail += 1; console.log(`  ${ok ? '✓' : '✗'} ${name}${ok ? '' : ` ${why}`}`); };
const CODE = 'src/services/registerReader/files.ts', sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const own = path.join(ROOT, READER_DIR);
/** ما يصل المتصفّحَ: ما في المجلّد، وما ينسخه البناءُ من الحزم. */
const SHIPPED = Object.fromEntries([...fs.readdirSync(own).filter((f) => f !== 'README.md' && f[0] !== '.').map((f) => [f, path.join(own, f)]), ...Object.entries(READER_FILES).map(([f, from]) => [f, path.join(ROOT, 'node_modules', from)])]);
const printOf = (of) => sha(Object.keys(SHIPPED).sort().map((f) => `${f} ${of(f)}\n`).join('')).slice(0, 10);
const hash = (f) => sha(fs.readFileSync(SHIPPED[f]));

/** عاملُ الخدمة نفسُه: أيترك هذا الطلبَ للمتصفّح، أم يأخذه إلى مخزنه؟ */
const passes = (sw, address) => {
    const on = {}, site = 'https://www.example.test', caches = { open: async () => ({ put: async () => {}, match: async () => undefined }), keys: async () => [], delete: async () => true, match: async () => undefined };
    const self = { location: new URL(site), addEventListener: (t, f) => { on[t] = f; }, skipWaiting() {}, registration: {}, clients: { claim: async () => {}, matchAll: async () => [] } };
    vm.runInNewContext(sw, { self, caches, fetch: async () => new Response(''), Response, URL, Request: class {}, console, setTimeout, clearTimeout, Promise }, { filename: 'sw.js' });
    let taken = false; on.fetch({ request: { url: site + address, method: 'GET', mode: 'cors', destination: 'script', headers: new Headers() }, respondWith: (p) => { taken = true; Promise.resolve(p).catch(() => {}); }, waitUntil() {} });
    return !taken;
};

const cases = ({ code = read(CODE), vercel = read('vercel.json'), sw = read('sw.js'), of = hash } = {}) => {
    const rule = JSON.parse(vercel).headers.find((h) => h.source === '/models/ocr/(.*)'), head = Object.fromEntries((rule?.headers || []).map((h) => [h.key.toLowerCase(), h.value]));
    const csp = head['content-security-policy'] || '', name = printOf(of);
    return {
        named: path.basename(READER_DIR) === name && fs.readdirSync(path.join(ROOT, 'models/ocr')).filter((f) => f[0] !== '.').length === 1,
        folder: code.includes(`'/${READER_DIR}'`),
        kept: /max-age=31536000/.test(head['cache-control'] || '') && /immutable/.test(head['cache-control'] || ''),
        fenced: /default-src 'none'/.test(csp) && /script-src 'self' 'wasm-unsafe-eval'/.test(csp) && /connect-src 'self'(;|$)/.test(csp) && !/unsafe-inline|https?:|\*/.test(csp),
        outside: Object.keys(SHIPPED).every((f) => passes(sw, `/${READER_DIR}/${f}`)) && !passes(sw, '/index.0a1b2c3d.js'),
    };
};
const SAYS = {
    named: 'اسمُ المجلّد بصمةُ ما يُشحن فيه', folder: 'والقارئُ يسأل عنه بهذا الاسم', kept: 'ويبقى في المتصفّح سنةً بلا سؤال',
    fenced: 'وتشغيلُ المحرّك مسموحٌ في هذا المجلّد وحده، ولا يتّصل بغير موقعنا', outside: 'وعاملُ الخدمة لا يخزّنه مع صفحات الموقع',
};

(async () => {
    console.log('\n📦 ملفّاتُ قارئ السجل\n');
    const got = cases();
    for (const [k, name] of Object.entries(SAYS)) check(name, got[k] === true, k === 'named' ? `— تغيّر ملفٌّ منها. جرّب القراءةَ في المتصفّح، ثمّ سمِّ المجلّدَ ${printOf(hash)} واكتبه في ${CODE}` : '');

    console.log('\n🔨 كسراتٌ متعمَّدة');
    const brk = makeBreakOf(check);
    for (const run of [
        ...['worker.min.js', 'pdf.min.js', 'pdf.renderer.min.js', 'digits.bin'].map((f) => brk(`${f} تغيّر والاسمُ كما هو`, hash(f), hash(f), '0', (h) => cases({ of: (x) => (x === f ? h : hash(x)) }), ['named'], ['folder', 'fenced'])),
        brk('القارئُ يسأل مجلّداً آخر', read(CODE), `'/${READER_DIR}'`, "'/models/ocr/v0'", (code) => cases({ code }), ['folder'], ['named', 'kept']),
        brk('والمحرّكُ يتّصل بموقعٍ آخر', read('vercel.json'), "script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'", "script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://example.com", (vercel) => cases({ vercel }), ['fenced'], ['named', 'kept']),
        brk('ويُخزَّن مع صفحات الموقع', read('sw.js'), "startsWith('/models/ocr/')) return;", "startsWith('/models/none/')) return;", (sw) => cases({ sw }), ['outside'], ['named', 'folder']),
    ]) await run();
    console.log(`\n${fail ? '❌' : '✅'} ملفّاتُ القارئ: ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ ' + (e.stack || e)); process.exitCode = 1; });
