#!/usr/bin/env node
/**
 * test-status-band.js — لوحُ شريط الحالة يتبع الشاشةَ المعروضة (v17.30)
 * ═══════════════════════════════════════════════════════════════════════════
 * يُشغّل `src/utils/statusBand.ts` الحقيقيّ (يُترجَم بالمُصرِّف) فوق صفحةٍ مُحاكاة
 * صغيرة: عناصرُ بأنماطٍ محسوبة ومستطيلات، و`requestAnimationFrame` يُفرَّغ بيد
 * الاختبار، ومراقِبا المقاس والسمات بنداءٍ صريح. ويفحص ما لا يراه الحارسُ البنيويّ
 * (`check-safe-top.js` ⑤) لأنه سلوكٌ لا نصّ:
 *   ① عدُّ طبقات الخلفيّة بفواصل المستوى الأعلى وحدها.
 *   ② «لونٌ معتم؟» — لونُ `page` يملأ اللوحَ وحده، فالشفّافُ يُترك.
 *   ③ طلاءُ السطح: الصورةُ ثمّ اللون، و`url(…)` لا يُنسخ إلى اللوح أبداً.
 *   ④ المطالبات: الطبقةُ تعلو الصفحةَ مهما تأخّرت مطالبةُ الصفحة، والأحدثُ في
 *      الطبقة نفسِها يفوز، والتخلّي يُعيد ما قبله، والتخلّي مرّتين لا يمسّ غيرَه.
 *   ⑤ لونُ `page` يُكتب في `--taki-band-page` إن كان معتماً، ويُمحى عند تبدّل الفائز.
 *   ⑥ هندسةُ `surface`: مقاسُ صندوق الحشو وموضعُه، لكلّ طبقة، ويتبع التمرير.
 *   ⑦ تبدّلُ الثيم أو الموسم يُعيد قراءةَ الطلاء.
 *   ⑧ اللوحُ يُنشأ إن غاب عن الصفحة (شبكةُ أمان)، ومطالبةٌ بلا عنصرٍ لا تُسجَّل.
 *   ⑨ `useMergedRef` ينادي المرجعين كليهما.
 * ثمّ يكسر الملفَّ عشرَ مرّات ويتحقّق أن كلَّ كسرةٍ تُسقط فحصَها هي.
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const FILE = path.join(__dirname, '..', 'src/utils/statusBand.ts');
const SRC = fs.readFileSync(FILE, 'utf8');

// ── صفحةٌ مُحاكاة ───────────────────────────────────────────────────────────
function makeDom({ withBand = true } = {}) {
    const rafQ = new Map();
    let rafId = 0;
    const win = new Map();          // type → Set(fn)
    const observers = { mo: [], ro: [] };
    const mkStyle = () => {
        const vars = new Map();
        return {
            backgroundColor: '', backgroundImage: '', backgroundSize: '', backgroundPosition: '',
            setProperty(n, v) { vars.set(n, String(v)); },
            removeProperty(n) { vars.delete(n); },
            getPropertyValue(n) { return vars.get(n) || ''; },
        };
    };
    const nodes = [];
    const mkEl = (tag = 'div') => {
        const el = {
            tagName: tag.toUpperCase(), id: '', isConnected: false, style: mkStyle(), attrs: new Map(),
            _rect: { left: 0, top: 0, width: 0, height: 0 },
            _cs: {},
            setAttribute(n, v) { this.attrs.set(n, String(v)); },
            removeAttribute(n) { this.attrs.delete(n); },
            getAttribute(n) { return this.attrs.has(n) ? this.attrs.get(n) : null; },
            getBoundingClientRect() { return { ...this._rect }; },
        };
        nodes.push(el);
        return el;
    };
    const body = {
        children: [],
        get firstChild() { return this.children[0] || null; },
        insertBefore(el, ref) {
            const i = ref ? this.children.indexOf(ref) : -1;
            if (i < 0) this.children.push(el); else this.children.splice(i, 0, el);
            el.isConnected = true;
        },
    };
    const document = {
        body,
        documentElement: { tagName: 'HTML' },
        getElementById(id) { return nodes.find((n) => n.isConnected && n.id === id) || null; },
        createElement: (tag) => mkEl(tag),
    };
    const window = {
        getComputedStyle: (el) => ({
            backgroundImage: 'none', backgroundColor: 'rgba(0, 0, 0, 0)',
            borderLeftWidth: '0px', borderTopWidth: '0px', borderRightWidth: '0px', borderBottomWidth: '0px',
            ...el._cs,
        }),
        requestAnimationFrame(cb) { rafQ.set(++rafId, cb); return rafId; },
        cancelAnimationFrame(id) { rafQ.delete(id); },
        addEventListener(type, fn) { if (!win.has(type)) win.set(type, new Set()); win.get(type).add(fn); },
        removeEventListener(type, fn) { if (win.has(type)) win.get(type).delete(fn); },
    };
    class MO { constructor(cb) { this.cb = cb; this.live = true; observers.mo.push(this); } observe() {} disconnect() { this.live = false; } }
    class RO { constructor(cb) { this.cb = cb; this.live = true; observers.ro.push(this); } observe() {} disconnect() { this.live = false; } }
    const band = withBand ? (() => { const b = mkEl('div'); b.id = 'taki-band'; b.setAttribute('aria-hidden', 'true'); body.insertBefore(b, null); return b; })() : null;
    const flush = () => { for (let k = 0; k < 10 && rafQ.size; k++) { const q = [...rafQ.values()]; rafQ.clear(); q.forEach((cb) => cb()); } };
    const fire = (type) => { for (const fn of [...(win.get(type) || [])]) fn(); };
    const mutate = () => { for (const o of observers.mo) if (o.live) o.cb([]); };
    const listening = (type) => (win.get(type) || new Set()).size;
    const surface = (cs, rect) => { const el = mkEl('header'); el.isConnected = true; el._cs = cs; el._rect = rect; return el; };
    return { document, window, MO, RO, band, flush, fire, mutate, listening, surface, body };
}

function load(src, dom) {
    const tr = ts.transpileModule(src, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        reportDiagnostics: true,
    });
    // كسرةٌ تُفسد الصياغةَ لا تختبر شيئاً: تُرفض صراحةً بدل أن تسقط لسببٍ آخر.
    if (tr.diagnostics && tr.diagnostics.length) throw new Error('صياغة: ' + ts.flattenDiagnosticMessageText(tr.diagnostics[0].messageText, ' '));
    const js = tr.outputText;
    // خطّافاتُ رياكت بلا شجرة: يكفي هنا أن تُعيد ما يُعطى لها (\`useMergedRef\`).
    const react = {
        useCallback: (fn) => fn,
        useRef: (v) => ({ current: v }),
        useEffect: () => {}, useLayoutEffect: () => {},
    };
    const mod = { exports: {} };
    const g = { document: dom.document, window: dom.window, MutationObserver: dom.MO, ResizeObserver: dom.RO };
    new Function('exports', 'module', 'require', 'document', 'window', 'MutationObserver', 'ResizeObserver', js)(
        mod.exports, mod, (n) => (n === 'react' ? react : require(n)), g.document, g.window, g.MutationObserver, g.ResizeObserver);
    return mod.exports;
}

// ── الفحوص: تُعيد قائمةَ {name, ok, detail} ولا تطبع ──────────────────────────
function suite(src) {
    const out = [];
    const check = (name, ok, detail = '') => out.push({ name, ok: !!ok, detail });
    let dom = makeDom();
    let m = load(src, dom);

    // ① طبقاتُ الخلفيّة
    const L = m.backgroundLayerCount;
    check('① طبقة: none', L('none') === 1);
    check('① طبقة: تدرّجٌ فيه rgb()', L('linear-gradient(135deg, rgb(1, 2, 3), #fff)') === 1, String(L('linear-gradient(135deg, rgb(1, 2, 3), #fff)')));
    check('① طبقتان بأقواسٍ متداخلة', L('linear-gradient(rgba(0, 0, 0, 0.5), rgb(1, 2, 3)), linear-gradient(#000, #000)') === 2,
        String(L('linear-gradient(rgba(0, 0, 0, 0.5), rgb(1, 2, 3)), linear-gradient(#000, #000)')));

    // ② لونٌ معتم؟
    const O = m.isOpaqueColor;
    const opq = [['rgb(1, 2, 3)', true], ['rgba(1, 2, 3, 1)', true], ['#fff', true], ['#0f172a', true],
        ['rgba(1, 2, 3, 0.5)', false], ['rgba(0, 0, 0, 0)', false], ['transparent', false], ['', false]];
    const wrongO = opq.filter(([c, w]) => O(c) !== w);
    check('② «معتم؟» يقبل المعتمَ ويرفض الشفّافَ وشبهَه', wrongO.length === 0, wrongO.map(([c]) => c).join(' · '));

    // ③ طلاءُ السطح
    const P = m.surfacePaint;
    const p1 = P('linear-gradient(red, blue)', 'rgb(1, 2, 3)');
    check('③ الصورةُ ثمّ اللونُ طبقةً أخيرة', p1 === 'linear-gradient(red, blue), linear-gradient(rgb(1, 2, 3), rgb(1, 2, 3))', p1);
    const p2 = P('url("hero.png")', 'rgb(1, 2, 3)');
    check('③ `url(…)` لا يُنسخ إلى اللوح (يبقى لونُ السطح)', !/url\(/i.test(p2) && p2 === 'linear-gradient(rgb(1, 2, 3), rgb(1, 2, 3))', p2);
    const p3 = P('linear-gradient(red, blue), url(x.png)', 'transparent');
    check('③ ولا طبقةً منه ولو جاورت تدرّجاً', !/url\(/i.test(p3), p3);
    check('③ لا صورةَ ولا لون ⇒ فراغ', P('none', 'rgba(0, 0, 0, 0)') === '', P('none', 'rgba(0, 0, 0, 0)'));

    // ④ المطالبات
    const b = dom.band;
    const st = () => m.bandState();
    check('④ بلا مطالبة: لا فائز ولا وسم', st().kind === null && b.getAttribute('data-mode') === null);
    const hdr = dom.surface({ backgroundImage: 'linear-gradient(135deg, rgb(30, 41, 59), rgb(15, 23, 42))', backgroundColor: 'rgb(30, 41, 59)', borderTopWidth: '2px' },
        { left: 0, top: -30, width: 390, height: 120 });
    const relHdr = m.claimBand('surface', hdr);
    check('④ رأسٌ ملوّن ⇒ `surface`', st().kind === 'surface' && b.getAttribute('data-mode') === 'surface', JSON.stringify(st()));
    check('④ واللوحُ يرسم طلاءَ الرأس نفسَه', b.style.backgroundImage === P(hdr._cs.backgroundImage, hdr._cs.backgroundColor), b.style.backgroundImage);
    const card = dom.surface({ backgroundColor: 'rgb(30, 41, 59)' }, { left: 0, top: 0, width: 390, height: 60 });
    const relCard = m.claimBand('page', card);
    check('④ الأحدثُ في الطبقة نفسِها يفوز (`page`)', st().kind === 'page' && b.getAttribute('data-mode') === 'page', JSON.stringify(st()));
    check('④ وطلاءُ السطح السابق يُمحى', b.style.backgroundImage === '' && b.style.backgroundSize === '' && b.style.backgroundPosition === '',
        `${b.style.backgroundImage} | ${b.style.backgroundSize}`);
    const relBlack = m.claimBand('black', null, 'overlay');
    check('④ طبقةٌ سوداء ⇒ أسود', st().kind === 'black' && st().layer === 'overlay' && b.style.backgroundColor === '#000', `${st().kind} ${b.style.backgroundColor}`);
    const late = dom.surface({ backgroundImage: 'linear-gradient(red, blue)', backgroundColor: 'rgb(1, 2, 3)' }, { left: 0, top: 0, width: 390, height: 80 });
    const relLate = m.claimBand('surface', late);
    check('④ ومطالبةُ صفحةٍ أحدثُ لا تعلو الطبقة', st().kind === 'black' && b.style.backgroundColor === '#000', JSON.stringify(st()));
    relBlack();
    check('④ التخلّي عن الطبقة يُعيد أحدثَ مطالبات الصفحة', st().kind === 'surface' && b.style.backgroundColor === ''
        && b.style.backgroundImage === P(late._cs.backgroundImage, late._cs.backgroundColor), `${JSON.stringify(st())} ${b.style.backgroundColor} ${b.style.backgroundImage}`);
    relBlack();
    check('④ والتخلّي مرّتين لا يمسّ مطالبةً أخرى', st().claims === 3, String(st().claims));
    relLate(); relCard(); relHdr();
    check('④ وبعد التخلّي عن الكلّ: لا وسمَ ولا طلاء', st().kind === null && b.getAttribute('data-mode') === null
        && b.style.backgroundColor === '' && b.style.backgroundImage === '', `${JSON.stringify(st())} ${b.getAttribute('data-mode')}`);
    check('④ ولا مستمعَ تمريرٍ متروك', dom.listening('scroll') === 0, String(dom.listening('scroll')));

    // ⑤ لونُ `page`
    const rel5 = m.claimBand('page', card);
    check('⑤ رأسٌ معتم ⇒ `--taki-band-page` = لونُه', b.style.getPropertyValue('--taki-band-page') === 'rgb(30, 41, 59)', b.style.getPropertyValue('--taki-band-page'));
    rel5();
    check('⑤ ويُمحى حين يزول', b.style.getPropertyValue('--taki-band-page') === '', b.style.getPropertyValue('--taki-band-page'));
    const glass = dom.surface({ backgroundColor: 'rgba(255, 255, 255, 0.6)' }, { left: 0, top: 0, width: 390, height: 60 });
    const rel5b = m.claimBand('page', glass);
    check('⑤ رأسٌ شفّاف ⇒ لا لون (يبقى لونُ الصفحة ليلاً)', b.style.getPropertyValue('--taki-band-page') === '', b.style.getPropertyValue('--taki-band-page'));
    rel5b();

    // ⑥ الهندسة: صندوقُ الحشو (المستطيلُ ناقصاً الحدود)، لكلّ طبقة، ويتبع التمرير
    const rel6 = m.claimBand('surface', hdr);
    check('⑥ مقاسُ صندوق الحشو لكلّ طبقة', b.style.backgroundSize === '390px 118px, 390px 118px', b.style.backgroundSize);
    check('⑥ وموضعُه', b.style.backgroundPosition === '0px -28px, 0px -28px', b.style.backgroundPosition);
    hdr._rect = { left: 0, top: -90, width: 390, height: 120 };
    dom.fire('scroll');
    dom.flush();
    check('⑥ ويتبع التمرير', b.style.backgroundPosition === '0px -88px, 0px -88px', b.style.backgroundPosition);

    // ⑦ تبدّلُ الثيم أو الموسم
    hdr._cs = { ...hdr._cs, backgroundImage: 'linear-gradient(135deg, rgb(59, 29, 110), rgb(109, 40, 217))', backgroundColor: 'rgb(59, 29, 110)' };
    dom.mutate();
    dom.flush();
    check('⑦ تبدّلُ الموسم يُعيد قراءةَ الطلاء', b.style.backgroundImage === P(hdr._cs.backgroundImage, hdr._cs.backgroundColor), b.style.backgroundImage);
    rel6();

    // ⑧ شبكةُ الأمان: لوحٌ غائب يُنشأ، ومطالبةٌ بلا عنصرٍ لا تُسجَّل
    dom = makeDom({ withBand: false });
    m = load(src, dom);
    const none = m.claimBand('surface', null);
    check('⑧ مطالبةُ سطحٍ بلا عنصرٍ لا تُسجَّل', m.bandState().claims === 0, String(m.bandState().claims));
    none();
    const rel8 = m.claimBand('black', null, 'overlay');
    const made = dom.document.getElementById('taki-band');
    check('⑧ لوحٌ غائب يُنشأ أوّلَ \`body\` ومخفيّاً عن قارئ الشاشة', !!made && dom.body.firstChild === made && made.getAttribute('aria-hidden') === 'true'
        && made.style.backgroundColor === '#000', made ? `${made.getAttribute('aria-hidden')} ${made.style.backgroundColor}` : 'لا لوح');
    rel8();

    // ⑨ دمجُ المرجعين
    const seen = [];
    const merged = m.useMergedRef((el) => seen.push(['a', el]), (el) => seen.push(['b', el]));
    merged('X'); merged(null);
    check('⑨ `useMergedRef` ينادي المرجعين كليهما بالعنصر ثمّ بـnull', JSON.stringify(seen) === JSON.stringify([['a', 'X'], ['b', 'X'], ['a', null], ['b', null]]), JSON.stringify(seen));
    return out;
}

// ── التشغيل على الملفّ الحقيقيّ ──────────────────────────────────────────────
let fail = 0;
const real = suite(SRC);
console.log('\nلوحُ شريط الحالة — statusBand.ts');
for (const r of real) {
    console.log(`${r.ok ? '  ✓' : '  ✗'} ${r.name}`);
    if (!r.ok) { fail++; if (r.detail) console.log('      ' + r.detail); }
}

// ── اختبارُ الاختبار: كلُّ كسرةٍ تُسقط فحصَها هي ─────────────────────────────
const MUTATIONS = [
    { what: 'الفائزُ يتجاهل الطبقة', find: 'if (!best || c.layer > best.layer || (c.layer === best.layer && c.seq > best.seq)) best = c;',
        repl: 'if (!best || c.seq > best.seq) best = c;', breaks: '④ ومطالبةُ صفحةٍ أحدثُ لا تعلو الطبقة' },
    { what: 'التخلّي لا يُعيد الرسم', find: '        claims.splice(i, 1);\n        apply();', repl: '        claims.splice(i, 1);', breaks: '④ التخلّي عن الطبقة يُعيد أحدثَ مطالبات الصفحة' },
    { what: 'التخلّي الثاني يحذف بلا فحص', find: '        if (i < 0) return;', repl: '', breaks: '④ والتخلّي مرّتين لا يمسّ مطالبةً أخرى' },
    { what: 'لونُ الطبقة السوداء', find: "band.style.backgroundColor = w && w.kind === 'black' ? '#000' : '';", repl: "band.style.backgroundColor = w && w.kind === 'black' ? '#111' : '';", breaks: '④ طبقةٌ سوداء ⇒ أسود' },
    { what: '«معتم» يقبل نصفَ الشفافية', find: 'return parts.length === 4 && Number.isFinite(a) && a >= 1;', repl: 'return parts.length === 4 && Number.isFinite(a) && a > 0;', breaks: '② «معتم؟» يقبل المعتمَ ويرفض الشفّافَ وشبهَه' },
    { what: 'الطلاءُ ينسخ `url()`', find: "if (image && image !== 'none' && !/url\\(/i.test(image)) layers.push(image);", repl: "if (image && image !== 'none') layers.push(image);", breaks: '③ `url(…)` لا يُنسخ إلى اللوح (يبقى لونُ السطح)' },
    { what: 'العدُّ يتجاهل الأقواس', find: "else if (ch === ',' && depth === 0) n++;", repl: "else if (ch === ',') n++;", breaks: '① طبقتان بأقواسٍ متداخلة' },
    { what: 'الدمجُ ينادي الأوّلَ وحده', find: '=> useCallback((el: T | null) => { a(el); b(el); }, [a, b]);', repl: '=> useCallback((el: T | null) => { a(el); }, [a, b]);', breaks: '⑨ `useMergedRef` ينادي المرجعين كليهما بالعنصر ثمّ بـnull' },
    { what: 'المقاسُ يتجاهل الحدود', find: 'const size = `${px(Math.max(0, r.width - bl - br))} ${px(Math.max(0, r.height - bt - bb))}`;', repl: 'const size = `${px(r.width)} ${px(r.height)}`;', breaks: '⑥ مقاسُ صندوق الحشو لكلّ طبقة' },
    { what: 'لونُ `page` يُكتب ولو شفّافاً', find: 'if (isOpaqueColor(cs.backgroundColor)) band.style.setProperty(BAND_PAGE_VAR, cs.backgroundColor);\n            else band.style.removeProperty(BAND_PAGE_VAR);', repl: 'band.style.setProperty(BAND_PAGE_VAR, cs.backgroundColor);', breaks: '⑤ رأسٌ شفّاف ⇒ لا لون (يبقى لونُ الصفحة ليلاً)' },
    { what: 'تبدّلُ الفائز لا يمحو طلاءَ السطح', find: "    if (!w || w.kind !== 'surface') {\n        band.style.backgroundImage = '';", repl: "    if (!w || w.kind !== 'surface') {", breaks: '④ وطلاءُ السطح السابق يُمحى' },
    { what: 'التمريرُ لا يُعيد القياس', find: "        for (const [type, opts] of ON_WINDOW) window.addEventListener(type, schedule, opts);", repl: '', breaks: '⑥ ويتبع التمرير' },
];
console.log('\nاختبارُ الاختبار — كلُّ كسرةٍ تُسقط فحصَها');
for (const mu of MUTATIONS) {
    const n = SRC.split(mu.find).length - 1;
    if (n !== 1) { fail++; console.log(`  ✗ ${mu.what}: المرساةُ وُجدت ${n} مرّة — الكسرةُ لم تُحقن`); continue; }
    let res;
    try { res = suite(SRC.replace(mu.find, () => mu.repl)); } catch (e) { res = [{ name: '(انهيار)', ok: false, detail: e.message }]; }
    const failed = res.filter((r) => !r.ok).map((r) => r.name);
    const hit = failed.includes(mu.breaks);
    if (!hit) fail++;
    console.log(`${hit ? '  ✓' : '  ✗'} ${mu.what} ⇒ ${hit ? 'سقط' : 'لم يسقط'} «${mu.breaks}»${hit ? '' : ' — سقط: ' + (failed.join(' · ') || 'لا شيء')}`);
    if (process.env.TAKI_VERBOSE && hit) console.log('      سقط معه: ' + failed.join(' · '));
}

console.log(`\n${fail ? '❌' : '✅'} لوحُ شريط الحالة: ${real.length} فحصاً و${MUTATIONS.length} كسرة · ${fail} فشلاً`);
process.exit(fail ? 1 : 0);
