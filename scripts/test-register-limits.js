#!/usr/bin/env node
/**
 * test-register-limits.js — قارئُ السجل أمام ملفٍّ صُنع للأذى، أو شبكةٍ تنقطع، أو بطاقةٍ تُغلق (v17.55)
 *
 * الملفُّ يرفعه غريبٌ ويفتحه المدير: تدرّجٌ شبكيٌّ من سبعمئة بايتٍ كان يجمّد اللوحة، وستّون طبقةً تملأ الذاكرة. ومحرّكُ
 * القراءة خيطٌ مستقلّ: ما لم يُنهَ بقي حيّاً بعد إغلاق البطاقة. فهنا مكتبةُ PDF نفسُها فوق ملفّاتٍ تُكتب في الاختبار،
 * والمحرّكُ فوق خيطٍ بديلٍ يُصمت ويُعثر ويُطال.
 */
/* global Blob, Response, setImmediate */
process.exitCode = 1;
const fs = require('fs'), path = require('path');
const { read, makeLoader } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
const { makeClock } = require('./lib/fakeClock');
const { READER_DIR } = require('./copy-static');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
const check = (name, ok, why = '') => { if (ok) pass += 1; else fail += 1; console.log(`  ${ok ? '✓' : '✗'} ${name}${ok ? '' : ` ${why}`}`); };
const at = (f) => `src/services/registerReader/${f}.ts`, KIND = 'src/utils/fileKind.ts', WATCH = 'src/services/sentry.ts';
const rest = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => { setImmediate(r); }); };

// ─── ① المحرّك ─────────────────────────────────────────────────────────
/** خيطٌ بديل: `plan[action]` جوابُه، أو `'silent'` لا يجيب، أو `'busy'` يخبر بتقدّمه كلَّ ثلاثين ثانيةً ولا ينتهي، أو `'no'` يرفض. */
const engine = (patched, { plan = {}, validate = () => true } = {}) => {
    const clock = makeClock(), threads = [];
    class Worker {
        constructor(from) { this.from = from; this.over = false; this.asked = {}; threads.push(this); }
        postMessage({ jobId, action, payload }) {
            this.asked[action] = payload;
            const say = (status, data) => { if (!this.over) this.onmessage({ data: { jobId, status, data } }); }, how = plan[action];
            if (how === 'silent') return;
            if (how === 'crash') { clock.set(() => this.onerror({}), 5); return; }
            if (how === 'busy') { const tick = () => { say('progress', {}); if (!this.over) clock.set(tick, 30000); }; clock.set(tick, 1); return; }
            clock.set(() => say(how === 'no' ? 'reject' : 'resolve', action === 'recognize' ? { blocks: [{ paragraphs: [{ lines: [{ words: [{ text: 'مؤسسة', confidence: 91, bbox: { x0: 50, y0: 10, x1: 90, y1: 30 } }, { text: 'النور', confidence: 90, bbox: { x0: 10, y0: 10, x1: 45, y1: 30 } }] }] }] }] } : how === 'no' ? 'Error: NetworkError' : null), 5);
        }
        terminate() { this.over = true; }
    }
    const { openEngine, canRead } = makeLoader({ patched, globals: { Worker, setTimeout: clock.set, clearTimeout: clock.clear, WebAssembly: { validate } } })(at('engine'));
    return { openEngine, canRead, clock, threads };
};
const im = { w: 100, h: 40, g: new Uint8Array(4000).fill(255) };
const engineCases = async (patched) => {
    const got = {}, all = (e) => e.threads.length > 0 && e.threads.every((t) => t.over);
    let e = engine(patched), one = await e.clock.ask(e.openEngine());
    const rows = one.read && await e.clock.ask(one.read(im)); one.close?.();
    got.reads = Array.isArray(rows) && rows[0]?.text === 'مؤسسة النور' && all(e) && e.threads.length === 1 && e.threads[0].from === `/${READER_DIR}/worker.min.js`;
    // 🪤 بلا عنوانٍ منّا تسأل المكتبةُ موقعاً آخر عن محرّكها ولغته، وتكتبهما في مخزنٍ لا يُمسح
    const { load, loadLanguage, initialize } = e.threads[0].asked;
    got.home = load?.options.corePath === `/${READER_DIR}/tesseract-core-simd-lstm.js` && loadLanguage?.options.langPath === `/${READER_DIR}` && loadLanguage.options.cacheMethod === 'none' && loadLanguage.options.gzip === true && fs.existsSync(path.join(ROOT, READER_DIR, `${loadLanguage.langs[0]}.traineddata.gz`)) && initialize?.langs.join() === loadLanguage.langs.join();
    const start = async (plan, within = 60000) => { const x = engine(patched, { plan }), said = await x.clock.ask(x.openEngine(), 200000); return typeof said === 'string' && said.startsWith('رمى') && all(x) && x.clock.now() <= within; };
    got.language = await start({ loadLanguage: 'no' }, 1000);
    got.silent = await start({ load: 'silent' }) && await start({ initialize: 'silent' });
    got.crash = await start({ load: 'crash' }, 1000);
    e = engine(patched, { plan: { recognize: 'busy' } }); one = await e.clock.ask(e.openEngine());
    got.endless = one.read ? /^رمى/.test(await e.clock.ask(one.read(im), 200000)) && all(e) && e.clock.now() < 90000 : false;
    // البطاقةُ تُغلق: قبل أن يبدأ، وهو يقرأ
    const off = new AbortController(); e = engine(patched, { plan: { recognize: 'silent' } }); one = await e.clock.ask(e.openEngine(off.signal));
    const reading = one.read ? one.read(im).catch((x) => x.message) : null; await rest(); await e.clock.run(20); off.abort(); await rest();
    const before = engine(patched), refused = await before.clock.ask(before.openEngine(off.signal));
    got.closed = all(e) && await Promise.race([reading, rest(20).then(() => 'معلّق')]) === 'OCR_CLOSED' && /^رمى/.test(refused) && before.threads.length === 0;
    // جهازٌ لا يشغّله: لا خيطَ أصلاً. وسؤالٌ منعته سياسةُ الأمان: يُجرَّب
    const dated = engine(patched, { validate: () => false }), shy = engine(patched, { validate: () => { throw new Error('EvalError'); } });
    got.dated = !dated.canRead() && /NO_WASM/.test(await dated.clock.ask(dated.openEngine())) && dated.threads.length === 0 && shy.canRead() && typeof (await shy.clock.ask(shy.openEngine())).read === 'function';
    return got;
};

// ─── ② ملفُّ PDF ───────────────────────────────────────────────────────
/** ملفٌّ من مقاطعَ مكتوبةٍ هنا: `[قاموس، محتوى]` لكلّ كائن، وأوّلُها الفهرس. */
const makePdf = (objects) => {
    const parts = [Buffer.from('%PDF-1.7\n')], where = [];
    objects.forEach((o, i) => { where.push(parts.reduce((n, p) => n + p.length, 0)); const [dict, body] = Array.isArray(o) ? o : [o]; parts.push(Buffer.from(`${i + 1} 0 obj\n${body ? dict.replace(/>>$/, `/Length ${body.length} >>\nstream\n`) : dict}`), ...(body ? [Buffer.from(body), Buffer.from('\nendstream')] : []), Buffer.from('\nendobj\n')); });
    const xref = parts.reduce((n, p) => n + p.length, 0);
    parts.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${where.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`));
    return new Blob(parts, { type: 'application/pdf' });
};
const page = (resources, content, ...more) => makePdf(['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << ${resources} >> /Contents 4 0 R >>`, ['<< >>', content], ...more]);
const triangles = Buffer.concat(Array.from({ length: 4 }, () => Buffer.from([0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 255, 0, 0, 0, 255, 0, 0, 255])));
const MESH = ['<< /ShadingType 4 /ColorSpace /DeviceRGB /BitsPerCoordinate 8 /BitsPerComponent 8 /BitsPerFlag 8 /Decode [0 600 0 800 0 1 0 1 0 1] >>', triangles];
const FORM = '/Type /XObject /Subtype /Form /BBox [0 0 600 800] /Group << /S /Transparency /I true >>';
/** `n` طبقاتٍ شفّافةٍ بعضُها في بعض، من الكائن الخامس. والأخيرةُ مربّع. */
const nested = (n, from = 5) => Array.from({ length: n }, (_, i) => (i === n - 1 ? [`<< ${FORM} >>`, '0 0 9 9 re f'] : [`<< ${FORM} /Resources << /XObject << /X ${from + i + 1} 0 R >> >> >>`, '/X Do']));
const FILES = {
    poster: makePdf(['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 14400 7200] /Contents 4 0 R >>', ['<< >>', '0 0 900 900 re f']]),
    honest: page('/Font << /F << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> /XObject << /X 5 0 R >>', 'BT /F 20 Tf 50 700 Td (7000001235) Tj ET 10 10 90 90 re f /X Do', ...nested(3)),
    mesh: page('/Shading << /S 5 0 R >>', '/S sh', MESH),
    filled: page('/Pattern << /P << /PatternType 2 /Shading 5 0 R >> >>', '/Pattern cs /P scn 0 0 600 800 re f', MESH),
    layers: page('/XObject << /X 5 0 R >>', '/X Do', ...nested(20)),
    tiled: page('/Pattern << /P 5 0 R >>', '/Pattern cs /P scn 0 0 600 800 re f', ['<< /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 600 800] /XStep 600 /YStep 800 /Resources << /XObject << /X 6 0 R >> >> >>', '/X Do'], ...nested(20, 6)),
    glyph: page('/Font << /F 5 0 R >>', 'BT /F 20 Tf 50 700 Td (a) Tj ET', '<< /Type /Font /Subtype /Type3 /FontBBox [0 0 600 800] /FontMatrix [0.001 0 0 0.001 0 0] /FirstChar 97 /LastChar 97 /Widths [600] /Encoding << /Differences [97 /a] >> /CharProcs << /a 6 0 R >> /Resources << /XObject << /X 7 0 R >> >> >>', ['<< >>', '600 0 d0 /X Do'], ...nested(20, 7)),
};
/** تسعةُ نقوشٍ يذكر كلٌّ منها الذي يليه ثلاثين مرّة: ملفٌّ من أربعة كيلوبايتات. و`reads` كم قائمةً قُرئت. */
const knots = (reads) => {
    let list = { fnArray: [], argsArray: [] };
    for (let i = 0; i < 9; i++) { const inside = list; list = { get fnArray() { if (++reads.n > 9999) throw new Error('بلا نهاية'); return Array(30).fill(0); }, argsArray: Array(30).fill(['TilingPattern', null, inside]) }; }
    return list;
};
let real = null;
/**
 * `pdf.ts` فوق المكتبة نفسِها، وخيطين بديلين، ولوحةٍ لا ترسم. `library(n)` يُفشل تنزيلَها في المرّة `n`، و`threads` حالُ خيطيها:
 * `'ready'` · `'dead'` لا يبدآن · `'silent'` لم يصلا بعد. و`apart` أهي ترسم في خيطها أم عادت إلى خيط الصفحة.
 */
const pdf = async (patched, blob, { library = () => true, draw = async () => {}, threads = 'ready', apart = true, ink = 0, orders, signal } = {}) => {
    real ||= await import('pdfjs-dist/legacy/build/pdf.mjs');
    const log = { asked: [], drawn: 0, opened: 0, threads: [], options: null }, clock = makeClock(), fonts = new Set(['خطُّ الموقع']);
    const lib = { __esModule: true, OPS: real.OPS, GlobalWorkerOptions: {}, PDFWorker: { create: ({ port }) => port }, getDocument: (o) => {
        log.opened++; log.options = { ...o, ports: [o.worker, ...lib.GlobalWorkerOptions.rendererPorts] }; const task = real.getDocument({ ...o, worker: undefined, wasmUrl: undefined, verbosity: 0 });
        const render = (o) => {
            log.shown = `${o.canvas.width}×${o.canvas.height} ${o.annotationMode}`;
            let end, stop; const it = { isWorkerRendering: apart, onContinue: null, cancel: () => stop(new Error('أُلغي')), promise: new Promise((ok, no) => { end = ok; stop = no; }) }, go = () => { log.drawn++; fonts.add('خطُّ الملفّ'); draw().then(end); };
            setImmediate(() => (it.onContinue ? it.onContinue(go) : go())); return it;
        };
        return { destroy: () => task.destroy(), promise: task.promise.then((doc) => ({ numPages: doc.numPages, getPage: async (n) => { const p = await doc.getPage(n); return { objs: p.objs, commonObjs: p.commonObjs, getViewport: (v) => p.getViewport(v), getOperatorList: async (v) => { log.listed = v.annotationMode; return orders || p.getOperatorList(v); }, render }; } })) };
    } };
    class Worker {
        constructor(url, o) { this.url = url; this.on = {}; this.over = false; this.type = o?.type; log.threads.push(this); setImmediate(() => { if (threads !== 'silent') this.on[threads === 'dead' ? 'error' : 'message']?.({}); }); }
        addEventListener(name, f) { this.on[name] = f; }
        terminate() { this.over = true; }
    }
    const stubs = {}; for (const q of ['', '?again=1', '?again=2']) Object.defineProperty(stubs, `/${READER_DIR}/pdf.min.js${q}`, { enumerable: true, get: () => { log.asked.push(q); if (!library(log.asked.length)) throw new Error('Failed to fetch dynamically imported module'); return lib; } });
    const canvas = () => ({ width: 0, height: 0, getContext: () => ({ getImageData: () => ({ data: [255, 255, 255, 255, ink, ink, ink, 255] }) }), toBlob: (ok) => ok(new Blob(['صورة'])) });
    const { pdfPicture } = makeLoader({ patched, stubs, globals: { Worker, setTimeout: clock.set, clearTimeout: clock.clear, document: { createElement: canvas, fonts } } })(at('pdf'));
    const go = () => pdfPicture(blob, signal).then((r) => r.pages, (e) => e.message);
    log.fonts = () => [...fonts].join();
    const ended = () => log.threads.length === 2 && log.threads.every((x) => x.over && x.type === 'module' && x.url.startsWith(`/${READER_DIR}/pdf.`));
    return { log, clock, go, ended };
};
/** جوابُه إن جاء قريباً، بلا انتظار المهلة. */
const soon = (answer) => Promise.race([answer, rest(40).then(() => 'معلّق')]);
const pdfCases = async (patched) => {
    const got = {}, FOREVER = () => new Promise(() => {}), say = async (name, o) => { const x = await pdf(patched, FILES[name], o), said = await soon(x.go()); return `${said} ${x.log.drawn} ${x.ended()}`; };
    const until = async (x, ok) => { for (let i = 0; i < 200 && !ok(x.log); i++) await rest(3); };
    got.honest = await say('honest') === '1 1 true';
    { const x = await pdf(patched, FILES.honest), said = await soon(x.go()); got.fonts = said === 1 && x.log.fonts() === 'خطُّ الموقع'; }
    got.mesh = await say('mesh') === '1 1 true' && await say('filled') === '1 1 true';
    for (const name of ['layers', 'tiled', 'glyph']) got[name] = await say(name) === 'PDF_TRAP 0 true';
    const reads = { n: 0 }; got.knots = await say('honest', { orders: knots(reads) }) === '1 1 true' && reads.n < 20;
    got.apart = /^أُلغي 0 true/.test(await say('honest', { apart: false }));
    got.dead = await say('honest', { threads: 'dead' }) === 'PDF_THREAD 0 true';
    got.blank = await say('honest', { ink: 255 }) === 'PDF_BLANK 1 true';
    const wait = await pdf(patched, FILES.honest, { threads: 'silent' }), waited = wait.go(); await rest(20);
    const early = wait.log.opened; await wait.clock.run(44000); await rest(); const still = !wait.ended(); await wait.clock.run(2000); got.slow = early === 0 && still && await soon(waited) === 'PDF_THREAD' && wait.ended();
    const x = await pdf(patched, FILES.honest, { library: (n) => n > 1 }), first = await x.go();
    got.again = /Failed to fetch/.test(first) && x.log.threads.length === 0 && await x.go() === 1 && x.log.asked.join() === ',?again=1';
    got.size = x.log.options?.maxImageSize === 5e7 && x.log.options.canvasMaxAreaInBytes === 48e6 && x.log.options.wasmUrl === `/${READER_DIR}/` && x.log.options.isEvalSupported === false && x.log.options.enableXfa === false && x.log.options.ports.every((p, i) => p === x.log.threads[i]);
    // مقاسُ الرسم محدودٌ مهما قال الملفُّ عن ورقته، وما كُتب في خانات النموذج يُرسم ويُحسب معها
    const big = await pdf(patched, FILES.poster); await big.go();
    got.shape = x.log.shown === '1650×2200 1' && x.log.listed === 1 && big.log.shown === '2200×1100 1';
    // الرسمُ لا ينتهي ⇒ عشرون ثانية. والبطاقةُ تُغلق ⇒ الآن، ولا يبدأ بعدها
    const slow = await pdf(patched, FILES.honest, { draw: FOREVER }), late = slow.go(); await until(slow, (l) => l.drawn);
    const alive = !slow.ended(); await slow.clock.run(21000); got.late = alive && await soon(late) === 'PDF_TIMEOUT' && slow.ended();
    const off = new AbortController(), shut = await pdf(patched, FILES.honest, { draw: FOREVER, signal: off.signal }), left = shut.go(); await until(shut, (l) => l.drawn);
    const during = !shut.ended(); off.abort(); got.closed = during && await soon(left) === 'PDF_LEFT' && shut.ended(); await shut.clock.run(21000);
    const gone = await pdf(patched, FILES.honest, { signal: off.signal }); got.before = await soon(gone.go()) === 'PDF_LEFT' && gone.log.asked.length === 0 && gone.log.threads.length === 0;
    return got;
};

// ─── ③ مقاسُ الصورة من رأسها، والمهلُ، وسجلُّ الأخطاء ───────────────────
const bytes = (...list) => new Blob([Buffer.concat(list.map((x) => (typeof x === 'string' ? Buffer.from(x, 'latin1') : Buffer.from(x))))]);
const be = (n, k = 4) => Array.from({ length: k }, (_, i) => Math.floor(n / 256 ** (k - 1 - i)) % 256), le = (n, k = 4) => be(n, k).reverse();
const SIG = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], ihdr = (w, h) => [...be(13), ...Buffer.from('IHDR'), ...be(w), ...be(h), 8, 2, 0, 0, 0, 0, 0, 0, 0];
const factCases = async (patched) => {
    const { pictureFacts } = makeLoader({ patched })(KIND), say = async (...b) => { const f = await pictureFacts(bytes(...b)); return f ? `${f.w}×${f.h}${f.moving ? ' متحرّكة' : ''}` : 'لا'; };
    const sof = (mark, w, h) => [0xFF, mark, ...be(17, 2), 8, ...be(h, 2), ...be(w, 2), 3, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    return {
        png: await say(SIG, ihdr(16000, 9000), be(5), 'IDAT') === '16000×9000' && await say(SIG, ihdr(800, 600), be(8), 'acTL', be(0), be(0), be(0), be(5), 'IDAT') === '800×600 متحرّكة',
        // في الصورة مصغَّرةٌ بمقاسها داخل رأسها (EXIF): لا يُؤخذ مقاسُها
        jpeg: await say([0xFF, 0xD8, 0xFF, 0xE1, ...be(23, 2)], sof(0xC0, 160, 120), [0, 0], sof(0xC2, 4000, 3000)) === '4000×3000' && await say([0xFF, 0xD8, 0xFF, 0xC4, ...be(4, 2), 0, 0], sof(0xC0, 1200, 1600)) === '1200×1600',
        webp: await say('RIFF', le(0), 'WEBPVP8X', le(10), [2, 0, 0, 0], le(799, 3), le(599, 3)) === '800×600 متحرّكة' && await say('RIFF', le(0), 'WEBPVP8L', le(9), [0x2F], le(1199 + 1599 * 16384)) === '1200×1600'
            && await say('RIFF', le(0), 'WEBPVP8 ', le(9), [0, 0, 0, 0x9D, 1, 0x2A], le(640, 2), le(480, 2)) === '640×480',
        cut: await say([0xFF, 0xD8, 0xFF, 0xC0]) === 'لا' && await say(SIG) === 'لا' && await say('RIFF0000WEBPVP8X') === 'لا' && await say('نصّ') === 'لا',
    };
};
const waitCases = async (patched) => {
    const clock = makeClock(), { within } = makeLoader({ patched, globals: { setTimeout: clock.set, clearTimeout: clock.clear } })(at('files'));
    const never = clock.ask(within(new Promise(() => {}), 45000, 'ملفّ'), 60000), quick = clock.ask(within(Promise.resolve(7), 45000, 'ملفّ'));
    const index = patched?.[at('index')] || read(at('index'));
    return { wait: await quick === 7 && /ملفّ/.test(await never) && clock.now() === 45000, every: !/await (fetch|import)\(/.test(index) && (index.match(/within\(/g) || []).length === 2 };
};
// ─── ④ المدخل: ما يُسلَّم للمحرّك، وما يُحفظ وما لا يُحفظ ─────────────────
const indexCases = async (patched) => {
    const file = fs.readFileSync(path.join(ROOT, READER_DIR, 'digits.bin')), got = {}, off = new AbortController(), typed = { name: 'مؤسسة النور للتجارة', owner: 'سالم أحمد الفلاني' };
    const row = (text, y, conf = 90) => { const words = text.split(' ').map((w, j) => ({ text: w, conf, x0: 360 - j * 40, x1: 395 - j * 40, y0: y, y1: y + 20 })); return { text, conf, words, box: { x0: words[words.length - 1].x0, x1: 395, y0: y, y1: y + 20 } }; };
    /** ورقةٌ بيضاء، وتحت الاسم كلمةٌ من خطوطٍ إن طُلبت. */
    const paper = (under) => { const w = 600, g = new Uint8Array(w * 400).fill(250); if (under) for (let j = 0; j < 16; j++) for (let i = 0; i < 50; i++) if (j < 3 || i < 3) g[(130 + j) * w + 300 + i] = 20; return { im: { w, h: 400, g }, code: null }; };
    const world = ({ rows = [row('الاسم التجاري مؤسسة النور للتجارة', 100)], strip = [], broken = false, answer = () => true } = {}) => {
        const log = { opened: [], closed: 0, asked: [], quick: [], read: [] }, clock = makeClock();
        const load = makeLoader({ patched, globals: { setTimeout: clock.set, clearTimeout: clock.clear, fetch: (url, o) => { log.asked.push({ url, signal: o?.signal }); const a = answer(log.asked.length); return a === 'never' ? new Promise(() => {}) : Promise.resolve(a ? new Response(file) : new Response('', { status: 404 })); } }, stubs: {
            './engine': { canRead: () => true, openEngine: async (signal) => { log.opened.push(signal); return { read: async (_, block) => { log.read.push(!!block); if (broken) throw new Error('OCR_TIMEOUT'); return block ? strip : rows; }, close: () => { log.closed++; } }; } },
            './numbers': { findNumbers: async (_, net, signal) => { log.quick.push(signal); return net ? [] : null; }, recheck: () => [] },
        } });
        return { ...load(at('index')), log, clock };
    };
    let w = world(); const read = await w.readNames(paper(), typed, off.signal); await w.quickLook(paper(), off.signal);
    got.hand = w.log.opened[0] === off.signal && w.log.quick[0] === off.signal && read.name?.value === typed.name;
    const sick = world({ broken: true }), said = await sick.readNames(paper(), typed).then(() => 'قرأ', (x) => x.message);
    got.shut = w.log.closed === 1 && said === 'OCR_TIMEOUT' && sick.log.closed === 1;
    // الشبكةُ تُجلب مرّة، وتعذّرُها لا يُحفظ
    w = world({ answer: (n) => n > 1 }); const first = await w.quickLook(paper()).then(() => 'قرأ', (x) => x.message); const second = await w.quickLook(paper()).then(() => 'قرأ', (x) => x.message); await w.quickLook(paper()).catch(() => {});
    got.net = first === 'DIGITS_FILE' && second === 'قرأ' && w.log.asked.length === 2 && w.log.asked[0].url === `/${READER_DIR}/digits.bin`;
    w = world({ answer: () => 'never' }); const waiting = w.quickLook(paper()).then(() => 'قرأ', (x) => x.message); await rest(); await w.clock.run(44000); await rest(); const patient = w.log.asked[0].signal?.aborted === false; await w.clock.run(2000);
    got.cut = patient && await Promise.race([waiting, rest(20).then(() => 'معلّق')]) === 'DIGITS_FILE' && w.log.asked[0].signal.aborted === true;
    // سطرٌ تحت الاسم رُسم ولم يُقرأ
    got.torn = read.name?.torn === false && (await world().readNames(paper(true), typed)).name?.torn === true;
    // اسمٌ بلا تسميةٍ أسقط المحرّكُ سطرَه: يُعاد شريطُه، ومواضعُه تُردّ إلى الورقة. وخربشةٌ لا تُعرض اسماً
    w = world({ rows: [row('شهادة السجل التجاري', 60), row('الرقم الوطني الموحد 7000001235', 260)], strip: [row(typed.name, 40)] }); const again = await w.readNames(paper(), typed);
    got.band = w.log.read.join() === 'false,true' && again.name?.value === typed.name && again.name.box.y0 > 60 && again.claim?.box.y0 === again.name.box.y0;
    w = world({ rows: [row('الاسم التجاري', 100), row('الرقم الوطني الموحد 7000001235', 260)], strip: [row('الاسم التجاري', 8), row(typed.name, 38)] }); const filled = await w.readNames(paper(), typed);
    got.filled = w.log.read.join() === 'false,true' && filled.name?.value === typed.name && !filled.name.heading && filled.name.box.y0 > 100 && filled.claim?.box.y0 === filled.name.box.y0;
    got.weak = (await world({ rows: [row('الاسم التجاري مؤسسة النور للتجارة', 100, 20)] }).readNames(paper(), typed)).name === null;
    return got;
};
const watchCases = async (patched) => {
    let options = null; const was = process.env.SENTRY_DSN; process.env.SENTRY_DSN = 'https://k@example.com/1';
    const { captureError } = makeLoader({ patched, stubs: { '@sentry/react': { __esModule: true, init: (o) => { options = o; }, captureException() {} } } })(WATCH);
    captureError(new Error('تجربة')); await rest();   // الحزمةُ لا تُطلب إلّا عند أوّل خطأ
    if (was === undefined) delete process.env.SENTRY_DSN; else process.env.SENTRY_DSN = was;
    const LINK = 'https://api.example/storage/v1/object/sign/verifications/S1/r.jpg?token=SECRET', crumb = options?.beforeBreadcrumb?.({ category: 'fetch', data: { url: LINK, method: 'GET' } }), move = options?.beforeBreadcrumb?.({ category: 'navigation', data: { from: '/a?x=SECRET', to: '/b#access_token=SECRET' } });
    const event = options?.beforeSend?.({ request: { url: 'https://www.example/reset#access_token=SECRET' } });
    return { crumbs: !!crumb && crumb.data.url === LINK.split('?')[0] && crumb.data.method === 'GET' && !!move && !/SECRET/.test(JSON.stringify([crumb, move])) && options.beforeBreadcrumb({ category: 'ui.click' }).category === 'ui.click', event: !!event && event.request.url === 'https://www.example/reset' && !!options.beforeSend({}) };
};

(async () => {
    console.log('\n🧱 حدودُ قارئ السجل\n');
    const E = { reads: 'المحرّكُ يقرأ من موقعنا، ويُنهى بإغلاقه', language: 'وملفُّ اللغة لم يصل: يُقال، ولا يبقى خيطُه', silent: 'وصمتُه له مهلة', crash: 'وسقوطُه يُقال', endless: 'وتقدّمٌ لا ينتهي له سقف', closed: 'وإغلاقُ البطاقة ينهيه، ولا يبدأ بعدها', dated: 'وجهازٌ لا يشغّله لا يُفتح له خيط' };
    const P = { honest: 'ملفٌّ سليمٌ (وفيه طبقاتٌ معقولة) يُرسم، ويُنهى خيطاه', fonts: 'وخطوطُه تخرج من الصفحة معه، وتبقى خطوطُ الموقع', mesh: 'وتدرّجٌ شبكيٌّ كغيره: المتصفّحُ يطبع به كلَّ لونٍ شفّاف', layers: 'وعشرون طبقةً بعضُها في بعض لا تُرسم', tiled: 'ولو خُبّئت في نقشٍ يُكرَّر', glyph: 'أو في حرف', knots: 'ونقوشٌ يذكر بعضُها بعضاً تُفحص مرّةً لا إلى ما لا نهاية', apart: 'ولا يُرسم في خيط الصفحة أبداً', dead: 'وخيطٌ لم يبدأ يُقال فوراً', slow: 'والمكتبةُ لا تُعطى خيطاً لم يصل، وله مهلة', blank: 'وصفحةٌ خرجت فارغةً لا تُعرض كأنها السجل', size: 'وصورةٌ هائلةٌ داخله لا تُفكّ، وبلا نماذجَ ولا تنفيذ', again: 'ومكتبةٌ لم تصل تُطلب بعدها بعنوانٍ آخر', late: 'وما لم يُرسم في عشرين ثانيةً يُقال وينتهي خيطاه', closed: 'وإغلاقُ البطاقة ينهيهما الآن', before: 'ولا يبدأ شيءٌ بعد إغلاقها' };
    Object.assign(E, { home: 'ومحرّكُه ولغتُه من موقعنا، ولا يُخزَّنان خارج مخزن المتصفّح' }); Object.assign(P, { shape: 'ومقاسُ الرسم محدود، وخاناتُ النموذج تُرسم معه' });
    const I = { hand: 'وإغلاقُ البطاقة يصل المحرّكَ وشبكةَ الأرقام', shut: 'والمحرّكُ يُغلق بعد القراءة وبعد تعثّرها', net: 'وشبكةُ الأرقام تُجلب مرّة، وتعذّرُها لا يُحفظ', cut: 'وما فاتت مهلتُه يُلغى طلبُه', torn: 'وسطرٌ تحت الاسم لم يُقرأ يُعلَّم', filled: 'وخانةُ الاسم متى سقطت قيمتُها تُعاد وحدها', band: 'واسمٌ سقط سطرُه يُعاد شريطُه، ومواضعُه من الورقة', weak: 'وخربشةٌ لا تُعرض اسماً' };
    const F = { png: 'مقاسُ PNG وحركتُها من رأسها', jpeg: 'ومقاسُ JPEG لا مقاسُ مصغَّرته', webp: 'وWebP بأنواعها الثلاثة', cut: 'ورأسٌ مقطوعٌ لا يُحكم به' };
    const W = { wait: 'وما لم يصل في مهلته تعذّر', every: 'ولا تنزيلَ في القارئ بلا مهلة' }, L = { crumbs: 'ومفتاحُ رابط السجل لا يُكتب في سجلّ الأخطاء', event: 'ولا عنوانُ الصفحة بما بعد «#»' };
    const eng = (b) => engineCases({ [at('engine')]: b }), draw = (b) => pdfCases({ [at('pdf')]: b }), fact = (b) => factCases({ [KIND]: b }), entry = (b) => indexCases({ [at('index')]: b }), log = (b) => watchCases({ [WATCH]: b });
    for (const [got, says] of [[await engineCases(), E], [await pdfCases(), P], [await factCases(), F], [await waitCases(), W], [await indexCases(), I], [await watchCases(), L]]) for (const [k, name] of Object.entries(says)) check(name, got[k] === true);

    console.log('\n🔨 كسراتٌ متعمَّدة');
    const brk = makeBreakOf(check), G = read(at('engine')), D = read(at('pdf')), K = read(KIND), X = read(WATCH);
    for (const run of [
        brk('الخيطُ لا يُنهى (كما كان في المكتبة)', G, 'thread.terminate();', '', eng, ['reads', 'language', 'silent', 'crash', 'closed'], ['dated']),
        brk('وتعثّرُ اللغة يتركه حيّاً', G, 'catch (e) { end(e as Error); throw e; }\n    return {', 'catch (e) { throw e; }\n    return {', eng, ['language'], ['reads', 'silent']),
        brk('وبلا مهلة', G, "timer = setTimeout(() => end(new Error('OCR_TIMEOUT')), PATIENCE)", 'timer = undefined', eng, ['silent'], ['reads', 'language']),
        brk('وسقوطُه بلا جواب', G, "thread.onerror = () => end(new Error('OCR_WORKER'));", 'thread.onerror = () => {};', eng, ['crash'], ['reads', 'silent']),
        brk('وتقدّمُه يجدّد المهلةَ إلى ما لا نهاية', G, ", LONGEST, 'OCR_TIMEOUT')", ", 9e9, 'OCR_TIMEOUT')", eng, ['endless'], ['reads', 'silent']),
        brk('وإغلاقُ البطاقة لا يصله', G, "signal?.addEventListener('abort', close);", '', eng, ['closed'], ['reads']),
        brk('ومحرّكُه من موقعٍ آخر', G, 'corePath: `${READER_FILES}/tesseract-core-simd-lstm.js`, ', '', eng, ['home'], ['reads']),
        brk('ولغتُه كذلك', G, 'langPath: READER_FILES, ', '', eng, ['home'], ['reads']),
        brk('وتُخزَّن في مخزنٍ لا يُمسح', G, "cacheMethod: 'none'", "cacheMethod: 'write'", eng, ['home'], ['reads']),
        brk('والطبقاتُ لا تُعدّ', D, 'if (fn === OPS.beginGroup) deep++;', 'if (fn === -1) deep++;', draw, ['layers', 'tiled', 'glyph'], ['honest', 'mesh']),
        brk('وما خُبّئ في نقشٍ لا يُنظر فيه', D, "args[0] === 'TilingPattern' ?", "args[0] === '' ?", draw, ['tiled'], ['honest', 'layers', 'glyph']),
        brk('ولا ما في الحروف', D, 'if (glyphs) for', 'if (false) for', draw, ['glyph'], ['honest', 'layers', 'tiled']),
        brk('ويُرفض كلُّ ملفٍّ فيه طبقة', D, 'return most > 12;', 'return most > 0;', draw, ['honest'], ['mesh', 'layers']),
        brk('والقائمةُ تُحسب كلّما ذُكرت (كما كان)', D, 'known.set(list, most);', '', draw, ['knots'], ['honest', 'tiled']),
        brk('ويُرسم حيث أرادت المكتبة', D, 'drawing.onContinue = (go) => { if (drawing.isWorkerRendering) go(); else drawing.cancel(); };', '', draw, ['apart'], ['honest', 'mesh']),
        brk('والخيطان لا يُنهيان', D, 'for (const thread of threads) thread.terminate();', '', draw, ['honest', 'late', 'closed', 'dead'], ['size']),
        brk('وخطوطُ كلِّ ملفٍّ تبقى في الصفحة (كما كانت)', D, 'for (const face of [...document.fonts]) if (!fonts.has(face)) document.fonts.delete(face);', '', draw, ['fonts'], ['honest', 'mesh']),
        brk('وتُحذف معها خطوطُ الموقع', D, 'if (!fonts.has(face)) document', 'document', draw, ['fonts'], ['honest', 'mesh']),
        brk('وسقوطُ الخيط لا يُسمع', D, "thread.addEventListener('error', () => stop(new Error('PDF_THREAD')));", '', draw, ['dead'], ['honest', 'closed']),
        brk('والمكتبةُ تُعطى الخيطَ قبل أن يصل', D, "thread.addEventListener('message', () => ok(), { once: true });", 'ok();', draw, ['slow'], ['honest', 'late']),
        brk('وانتظارُه بلا مهلة', D, ", stopped]), DOWNLOAD, 'PDF_THREAD')", ", stopped]), 9e9, 'PDF_THREAD')", draw, ['slow'], ['honest', 'late']),
        brk('والبيضاءُ تُعرض', D, "if (blank(canvas)) throw new Error('PDF_BLANK');", '', draw, ['blank'], ['honest']),
        brk('والمكتبةُ تُطلب بالعنوان الذي تعذّر', D, "(again ? `?again=${again}` : '')", "''", draw, ['again'], ['honest']),
        brk('والرسمُ بلا مهلة', D, "PATIENCE, 'PDF_TIMEOUT')", "9e9, 'PDF_TIMEOUT')", draw, ['late'], ['honest', 'closed']),
        brk('ولا ينتهي بإغلاق البطاقة', D, "signal?.addEventListener('abort', leave);", '', draw, ['closed'], ['honest', 'late']),
        brk('ويبدأ بعد إغلاقها', D, "if (signal?.aborted) throw new Error('PDF_LEFT');", '', draw, ['before'], ['honest', 'closed']),
        brk('وصورةٌ هائلةٌ داخله تُفكّ', D, 'maxImageSize: 5e7,', '', draw, ['size'], ['honest']),
        brk('ولا تُصغَّر قبل أن تُسلَّم', D, 'canvasMaxAreaInBytes: 48e6,', '', draw, ['size'], ['honest', 'shape']),
        brk('ومفكّكُ صورها من موقعٍ آخر', D, "wasmUrl: file(''),", '', draw, ['size'], ['honest', 'shape']),
        brk('والصفحةُ تُرسم بمقاسها مهما كبر', D, 'LONG / Math.max(size.width, size.height)', '3', draw, ['shape'], ['honest', 'size']),
        brk('وخاناتُ النموذج فارغة (كما كان)', D, 'const ALL = 1;', 'const ALL = 0;', draw, ['shape'], ['honest', 'size']),
        brk('والمحرّكُ لا يعلم بإغلاق البطاقة', read(at('index')), 'openEngine(signal)', 'openEngine()', entry, ['hand'], ['shut', 'net']),
        brk('ولا شبكةُ الأرقام', read(at('index')), 'await digitNet(), signal)', 'await digitNet())', entry, ['hand'], ['shut', 'net']),
        brk('ويبقى المحرّكُ بعد القراءة', read(at('index')), 'finally { engine.close(); }', 'finally { /* */ }', entry, ['shut'], ['hand', 'net']),
        brk('وتعذّرُ الشبكة يُحفظ', read(at('index')), '.catch((e) => { net = null; throw e; });', ';', entry, ['net'], ['hand', 'shut']),
        brk('وتُجلب مع كلّ صورة', read(at('index')), 'net ??= (async', 'net = (async', entry, ['net'], ['hand', 'shut']),
        brk('والطلبُ يبقى معلّقاً بعد مهلته (كما كان)', read(at('index')), 'line.abort(); throw e;', 'throw e;', entry, ['cut'], ['net', 'hand']),
        brk('ومهلتُه بلا نهاية', read(at('index')), "await within(file, DOWNLOAD, 'DIGITS_FILE')", "await within(file, 9e9, 'DIGITS_FILE')", entry, ['cut'], ['net', 'hand']),
        brk('والسطرُ الساقطُ لا يُعلَّم (كما كان)', read(at('index')), 'if (field) field.torn ||= unreadBeside(im, rows, field);', ';', entry, ['torn'], ['hand', 'band']),
        brk('وخانةٌ سقطت قيمتُها لا تُعاد (كما كان)', read(at('index')), 'found.name ? null : nameBand(rows);', 'null;', entry, ['filled'], ['band', 'hand', 'torn']),
        brk('والشريطُ لا يُعاد', read(at('index')), 'const band = !found.named ? headingBand(rows) : found.name ? null : nameBand(rows);', 'const band = null as ReturnType<typeof headingBand>;', entry, ['band', 'filled'], ['hand', 'torn']),
        brk('ومواضعُه من الشريط لا من الورقة', read(at('index')), 'const down = Math.max(0, Math.floor(band.y0));', 'const down = 0;', entry, ['band'], ['hand', 'torn']),
        brk('والخربشةُ تُعرض', read(at('index')), 'found[k].conf < 35', 'found[k].conf < 5', entry, ['weak'], ['hand', 'band']),
        brk('والمتحرّكةُ تُحسب ثابتة', K, 'moving: (b[20] & 2) > 0', 'moving: false', fact, ['webp'], ['png', 'jpeg']),
        brk('ومقاسُ المصغَّرة يُؤخذ', K, '2 + v.getUint16(at + 2);', '2;', fact, ['jpeg'], ['png', 'webp']),
        brk('ومفتاحُ الرابط يُكتب', X, 'crumb.data[k] = bareUrl(crumb.data[k]);', '', log, ['crumbs'], ['event']),
        brk('وعنوانُ الصفحة كاملاً', X, 'event.request.url = bareUrl(event.request.url);', '', log, ['event'], ['crumbs']),
        brk('وتنزيلٌ بلا مهلة', read(at('index')), "within(import('jsqr'), DOWNLOAD, 'QR_FILE')", "import('jsqr')", (b) => waitCases({ [at('index')]: b }), ['every'], ['wait']),
    ]) await run();
    console.log(`\n${fail ? '❌' : '✅'} حدودُ القارئ: ${pass} نجح · ${fail} فشل\n`);
    process.exit(fail ? 1 : 0);   // مكتبةُ PDF تُبقي خيطاً في Node
})().catch((e) => { console.error('❌ ' + (e.stack || e)); process.exit(1); });
