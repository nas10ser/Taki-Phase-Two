#!/usr/bin/env node
/**
 * test-print-overlay.js — طبقةُ المستند داخل التطبيق، **بتنفيذٍ حقيقيّ** (v17.31)
 * ═══════════════════════════════════════════════════════════════════════════
 * فواتيرُ الاشتراك («🧾 فواتيري») وطباعاتُ «الزكاة والضريبة» و«سند دفع PPL-…»
 * كانت تُفتح بـ`window.open('')` — وفي تطبيق آيفون لا نافذةَ أبداً
 * (`createWebViewWith` يُعيد `nil`)، فكان يُقال «اسمح بالنوافذ المنبثقة». صارت
 * كلُّها تمرّ بطبقةٍ واحدة (`src/utils/printOverlay.ts`) مع فاتورة الطلب.
 *
 * يُحمَّل الكودُ نفسُه (`printOverlay.ts` · `printSheet.ts` · `invoice.ts` ·
 * `printInvoice.ts`) فوق مستندٍ وهميٍّ وساعةٍ وهميّة، ويُستبدل ثلاثةٌ وحدها:
 * عميلُ سوبابيس · كشفُ تيليجرام · ملحقُ الطابعة الأصليّ. ويُقاس:
 *   Ⓐ الفتح: طبقةٌ واحدةٌ فوق كلّ شيء · زرّان بلغة الواجهة · الإطارُ يقول «جارٍ
 *      التجهيز» · نقرةٌ ثانيةٌ لا تبني طبقةً ثانية.
 *   Ⓑ قبل التجهيز: النقرةُ لا تطبع ورقةَ الانتظار، وتقول ذلك بلغة الواجهة.
 *   Ⓒ الرسم: الجذرُ والإطارُ يحملان المستندَ نفسَه · سطرُ الانتظار يُمحى · النقرةُ
 *      تطبع مرّةً واحدة (ويب) أو تنادي الطابعَ الأصليَّ باسم المهمّة (تطبيق).
 *   Ⓓ الإغلاق: «عودة» وEsc يُزيلان الطبقةَ والجذرَ والمستمعين ويُعيدان التمرير ·
 *      رسمٌ بعد الإغلاق (جوابُ تجهيزٍ متأخّر) لا يُحيي شيئاً · وتُفتح الطبقةُ بعده.
 *   Ⓔ `prepared`: الجوابُ يمرّ · الرفضُ بديلٌ فوراً · التعلّقُ بديلٌ عند السقف بالضبط ·
 *      وجوابٌ متأخّرٌ لا يُبدّل ما رُسم.
 *   Ⓕ مستندُ الصفحة (`invoiceDocument` + `buildInvoiceHtml` الحقيقيّان): بلا ٨٠ملم ·
 *      الإطارُ يسقط على الورق · من اليمين بواجهةٍ إنجليزيّة · العنوانُ مُهرَّب ·
 *      ولا سكربتَ ولا `on…=` في المستند (السياسةُ تمنعهما).
 *   Ⓖ فاتورةُ الطلب عبر الطبقة نفسِها: تُرسم قبل جواب القاعدة ثمّ تُثرى · إيصالٌ
 *      بعرض ٨٠ملم · وتيليجرام يُحيل إلى زرّ البوت لهذا المستند وحده.
 *   Ⓗ لوحُ شريط الحالة (`statusBand.ts` الحقيقيّ): الطبقةُ تطالب به فوق مطالبة
 *      الصفحة وبطلاء شريطها · لا تسرقه منها مطالبةٌ جديدةٌ للصفحة · نقرةُ فتحٍ ثانية
 *      لا تُضيف مطالبة · «عودة» وEsc يُحرّرانه ويُعيدان ما تحته · مقبضٌ قديمٌ لا يمسّ
 *      طبقةً أحدث · ولا مطالبةَ تبقى بعد أيّ قسم (كلُّ مسار إغلاقٍ في الملفّ).
 *
 * 🪤 الإطارُ لا `contentWindow` له قبل أن يُلحق بالمستند — كالمتصفّح. فكتابةٌ
 *    قبل الإلحاق تضيع هنا كما تضيع هناك، ولا يُبرّئها الوهميّ.
 * 🪤 والمستندُ الوهميُّ يحمل `#taki-band` كما يحمله `index.html`، ويحلّ
 *    `var(--header-gradient)` من متغيّرات الجذر كما يحلّها المتصفّح — ومتغيّرٌ لا
 *    يعرفه **يرمي**، فلا يمرّ فحصُ الطلاء على قيمةٍ فارغة. وعنصرٌ لم يُلحق بالمستند
 *    لا يُقاس (`isConnected`) — فمطالبةٌ قبل الإلحاق لا تُرسم هنا كما لا تُرسم هناك.
 * 🪤 وحارسُ الاكتمال: وعدٌ لا يُحسم يُفرغ حلقةَ الأحداث فيخرج Node بصفرٍ بلا ملخّص.
 */
'use strict';
/* global setImmediate */
const fs = require('fs');
const path = require('path');
const Module = require('module');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

console.log('\nطبقةُ المستند داخل التطبيق (تنفيذٌ حقيقيّ لـprintOverlay.ts)');
const realSetTimeout = setTimeout;
let finished = false;
process.on('beforeExit', () => {
    if (!finished) { console.log('  ✗ الاختبارُ لم يكتمل — وعدٌ لم يُحسم فخرج Node قبل الملخّص'); process.exit(1); }
});
realSetTimeout(() => { console.log('  ✗ الاختبارُ تجاوز مهلتَه (٦٠ ثانية)'); process.exit(1); }, 60_000).unref();

let ts;
try { ts = require(path.join(ROOT, 'node_modules', 'typescript')); }
catch (e) { console.log('  ✗ لا مترجم TypeScript — ' + e.message); process.exit(1); }

// ── الساعةُ الوهميّة ─────────────────────────────────────────────────────────
let clock = 0;
let timers = [];
let timerSeq = 0;
const fakeSetTimeout = (fn, ms) => { const id = ++timerSeq; timers.push({ id, at: clock + Math.max(0, ms || 0), fn }); return id; };
const fakeClearTimeout = (id) => { timers = timers.filter(t => t.id !== id); };
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); };
const advance = async (ms) => {
    const target = clock + ms;
    await flush();
    for (;;) {
        timers.sort((a, b) => a.at - b.at || a.id - b.id);
        const next = timers[0];
        if (!next || next.at > target) break;
        timers.shift();
        clock = next.at;
        next.fn();
        await flush();
    }
    clock = target;
    await flush();
};

// ── المستندُ الوهميّ ──────────────────────────────────────────────────────────
let frameWrites = 0;
/** نمطٌ مضمَّن: خصائصُ اللوح الأربع ومتغيّراتُه (`setProperty`) كما في `CSSStyleDeclaration`. */
const mkStyle = () => {
    const vars = new Map();
    return {
        cssText: '', overflow: '',
        backgroundColor: '', backgroundImage: '', backgroundSize: '', backgroundPosition: '',
        setProperty(n, v) { vars.set(n, String(v)); },
        removeProperty(n) { vars.delete(n); },
        getPropertyValue(n) { return vars.get(n) || ''; },
    };
};
class El {
    constructor(tag) {
        this.tagName = tag.toUpperCase(); this.id = ''; this.dir = ''; this.type = '';
        this.parent = null; this.children = []; this.attrs = {};
        this.textContent = ''; this._html = ''; this.onclick = null;
        this.style = mkStyle();
        if (this.tagName === 'IFRAME') {
            const self = this;
            const fdoc = { html: '', open() { this.html = ''; }, write(h) { this.html += h; frameWrites++; }, close() {} };
            const fwin = { document: fdoc, prints: 0, focus() {}, print() { this.prints++; } };
            Object.defineProperty(this, 'contentWindow', { get: () => (self.isConnected ? fwin : null) });
            this._frame = fwin;
        }
    }
    get isConnected() { let n = this; while (n) { if (n === body) return true; n = n.parent; } return false; }
    set innerHTML(v) { this._html = String(v); } get innerHTML() { return this._html; }
    appendChild(el) { el.remove(); el.parent = this; this.children.push(el); return el; }
    get firstChild() { return this.children[0] || null; }
    insertBefore(el, ref) {
        if (ref && ref.parent !== this) throw new Error('NotFoundError: ref not a child');
        el.remove(); const i = ref ? this.children.indexOf(ref) : this.children.length;
        this.children.splice(i, 0, el); el.parent = this; return el;
    }
    getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0, ...(this._rect || {}) }; }
    removeChild(el) {
        if (el.parent !== this) throw new Error('NotFoundError: not a child');
        this.children = this.children.filter(c => c !== el); el.parent = null; return el;
    }
    remove() { if (this.parent) this.parent.removeChild(this); }
    insertAdjacentElement(where, el) {
        if (where !== 'afterend' || !this.parent) throw new Error('unsupported ' + where);
        el.remove(); const p = this.parent; const i = p.children.indexOf(this);
        p.children.splice(i + 1, 0, el); el.parent = p; return el;
    }
    replaceChildren(...els) { this.children.forEach(c => { c.parent = null; }); this.children = []; els.forEach(e => this.appendChild(e)); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    get text() { return this.textContent + this.children.map(c => c.text).join(''); }
}
const body = new El('body');
const docListeners = new Map();
const doc = {
    body, visibilityState: 'visible',
    createElement: (t) => new El(t),
    getElementById: (id) => { const walk = (n) => { if (n.id === id) return n; for (const c of n.children) { const r = walk(c); if (r) return r; } return null; }; return walk(body); },
    addEventListener: (t, f) => { if (!docListeners.has(t)) docListeners.set(t, new Set()); docListeners.get(t).add(f); },
    removeEventListener: (t, f) => { docListeners.get(t)?.delete(f); },
};
const winListeners = new Map();
let webPrints = 0;
/** متصفّحٌ يفتح نافذةَ الطباعة (`beforeprint`) — أو غلافٌ يتجاهلها كتيليجرام. */
let printOpensDialog = true;
/** متغيّراتُ الجذر المحسوبة (`styles.css` :root) — ما يقرؤه `var(--…)` في نمطٍ مضمَّن. */
const HEADER_GRADIENT = 'linear-gradient(135deg, rgb(5, 150, 105) 0%, rgb(16, 185, 129) 100%)';
const rootVars = new Map([['--header-gradient', HEADER_GRADIENT]]);
/**
 * خلفيّةُ عنصرٍ محسوبة: `_cs` لعنصرٍ يصنعه الاختبار، وإلّا تُقرأ `background:` من
 * نمطه المضمَّن ويُحلّ `var(--x, …)` من متغيّرات الجذر. 🪤 ومتغيّرٌ غيرُ معروف يرمي:
 * تغييرُ خلفيّة الشريط إلى متغيّرٍ آخر يُسقط الاختبارَ صراحةً لا يمرّ على فراغ.
 */
const computedBackground = (el) => {
    if (el._cs) return el._cs;
    const m = /(?:^|;)\s*background\s*:\s*([^;]+)/.exec(el.style.cssText);
    if (!m) return { backgroundImage: 'none', backgroundColor: 'rgba(0, 0, 0, 0)' };
    let v = m[1].trim();
    const vm = /^var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)$/.exec(v);
    if (vm) {
        if (!rootVars.has(vm[1])) throw new Error(`المستندُ الوهميّ لا يعرف ${vm[1]} — أضِفه إلى rootVars بقيمته في styles.css`);
        v = rootVars.get(vm[1]);
    }
    if (!/gradient\(/.test(v)) throw new Error(`خلفيّةٌ لا يحسبها المستندُ الوهميّ: ${v}`);
    return { backgroundImage: v, backgroundColor: 'rgba(0, 0, 0, 0)' };
};
let rafQ = new Map();
let rafSeq = 0;
const win = {
    addEventListener: (t, f) => { if (!winListeners.has(t)) winListeners.set(t, new Set()); winListeners.get(t).add(f); },
    removeEventListener: (t, f) => { winListeners.get(t)?.delete(f); },
    print: () => {
        webPrints++;
        if (printOpensDialog) for (const f of [...(winListeners.get('beforeprint') || [])]) f({ type: 'beforeprint' });
    },
    getComputedStyle: (el) => ({
        borderLeftWidth: '0px', borderTopWidth: '0px', borderRightWidth: '0px', borderBottomWidth: '0px',
        ...computedBackground(el),
    }),
    requestAnimationFrame: (cb) => { rafQ.set(++rafSeq, cb); return rafSeq; },
    cancelAnimationFrame: (id) => { rafQ.delete(id); },
};
const set = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
set('window', win); set('document', doc);
set('setTimeout', fakeSetTimeout); set('clearTimeout', fakeClearTimeout);
set('performance', { now: () => clock });

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0 Safari/537.36';
const setShell = ({ cap, ua }) => {
    set('Capacitor', cap ? { isNativePlatform: () => true, getPlatform: () => cap } : undefined);
    set('navigator', { userAgent: ua, standalone: false, maxTouchPoints: 0 });
    set('matchMedia', () => ({ matches: false }));
};

// ── البدائلُ الثلاثة ───────────────────────────────────────────────────────────
let telegram = false;
let rpcImpl = async () => ({ data: null });
let printerCalls = [];
const STUBS = {
    telegramMiniApp: { isTelegramMiniApp: () => telegram },
    supabaseClient: { supabase: { rpc: (...a) => rpcImpl(...a) } },
};
const printerStub = { Printer: { printWebView: (o) => { printerCalls.push(o); return new Promise(() => {}); } } };

/** يُحمّل ملفَّ TypeScript وما يستورده من جيرانه، بلا خطوة بناء (نمطُ `test-invoice-lines.js`). */
const cache = new Map();
const loadTs = (abs) => {
    if (cache.has(abs)) return cache.get(abs);
    const file = [abs, abs + '.ts', abs + '.tsx', abs + '.js']
        .find(f => { try { return fs.statSync(f).isFile(); } catch { return false; } });
    if (!file) throw new Error('تعذّر حلُّ الوحدة: ' + abs);
    const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
        fileName: file,   // الامتدادُ يختار القواعد (TS أو TSX) — `test-invoice-lines.js`
    }).outputText;
    const mod = { exports: {} };
    cache.set(abs, mod.exports);
    const req = (id) => {
        if (/services\/telegramMiniApp$/.test(id)) return STUBS.telegramMiniApp;
        if (/services\/supabaseClient$/.test(id)) return STUBS.supabaseClient;
        if (id === '@rdlabo/capacitor-printer') return printerStub;
        return id.startsWith('.') ? loadTs(path.resolve(path.dirname(file), id)) : Module.createRequire(file)(id);
    };
    new Function('module', 'exports', 'require', js)(mod, mod.exports, req);
    cache.set(abs, mod.exports);
    return mod.exports;
};
// 🪤 `printSheet` يستورد الملحقَ ديناميكيّاً (`await import`) — والمترجَمُ إلى CommonJS
//    يصير `Promise.resolve().then(() => require(...))` فيمرّ بالبديل نفسه.
const O = loadTs(path.join(ROOT, 'src/utils/printOverlay'));
const S = loadTs(path.join(ROOT, 'src/utils/printSheet'));
const INV = loadTs(path.join(ROOT, 'src/utils/invoice'));
const PI = loadTs(path.join(ROOT, 'src/utils/printInvoice'));
// الوحدةُ نفسُها التي استوردتها الطبقة (المفتاحُ في `cache` المسارُ المطلق) — لا نسخةٌ ثانية.
const SB = loadTs(path.join(ROOT, 'src/utils/statusBand'));

const AR = /[\u0600-\u06FF]/;
const overlays = () => body.children.filter(c => c.tagName === 'DIV' && /position:fixed/.test(c.style.cssText));
const parts = (ov) => {
    const bar = ov.children[0];
    const iframe = ov.children.find(c => c.tagName === 'IFRAME');
    const hint = ov.children.find(c => c.getAttribute('role') === 'alert') || null;
    const buttons = bar.children.filter(c => c.tagName === 'BUTTON');
    return { bar, iframe, hint, buttons, print: buttons[0], back: buttons[1] };
};
const rootEl = () => doc.getElementById(S.PRINT_ROOT_ID);
const styleEl = () => doc.getElementById(S.PRINT_ROOT_ID + '-css');
/**
 * كلُّ قسمٍ يبدأ نظيفاً: طبقةٌ بقيت مفتوحةً (قسمٌ سقط في منتصفه) تُغلق من زرّها
 * الحقيقيّ قبل المسح — وإلّا بقي قفلُ الطبقة الواحدة مشغولاً فسقطت الأقسامُ بعده
 * باستثناءٍ لا يُسمّي العيب.
 */
/**
 * مطالبةٌ باقيةٌ بعد إغلاق كلّ طبقة = تسرّب: يبقى اللوحُ بطلاء شريط الطباعة فوق
 * الشاشة التالية. يُسجَّل عند كلّ `reset` باسم القسم ويُفحص في Ⓗ٩.
 */
const bandLeaks = [];
let resets = 0;
const reset = (shell = { ua: DESKTOP }) => {
    for (const ov of overlays()) { try { parts(ov).back?.onclick?.(); } catch { /* يُقاس في Ⓓ */ } }
    resets++;
    if (SB.bandState().claims) bandLeaks.push(`قبل التهيئة ${resets}: ${JSON.stringify(SB.bandState())}`);
    body.children = []; body.style.overflow = ''; docListeners.clear(); winListeners.clear();
    timers = []; clock = 0; frameWrites = 0; webPrints = 0; printerCalls = []; telegram = false; printOpensDialog = true;
    rpcImpl = async () => ({ data: null });
    rafQ = new Map();
    // اللوحُ أوّلُ ما في الجسم، كما في `index.html` (يحرسه `check-safe-top.js`).
    const band = new El('div');
    band.id = SB.BAND_ID;
    band.setAttribute('aria-hidden', 'true');
    body.insertBefore(band, body.firstChild);
    setShell(shell);
};
const bandEl = () => doc.getElementById(SB.BAND_ID);
const keydown = (key) => { for (const f of [...(docListeners.get('keydown') || [])]) f({ key }); };
const DOC = '<!DOCTYPE html>\n<html dir="rtl" lang="ar">\n<head>\n<style>\n.inv{color:red}\n</style>\n</head>\n<body>\n<div class="inv">DOC-1</div>\n</body>\n</html>';
const OPTS = { rtl: true, title: 'فاتورة الاشتراك', jobName: 'TAKI-INV-000007', paper: 'page' };

(async () => {
    // ═══ Ⓐ الفتح ══════════════════════════════════════════════════════════════
    {
        reset();
        body.style.overflow = 'auto';
        const ov = O.openPrintOverlay(OPTS);
        const list = overlays();
        check('Ⓐ١ تُفتح طبقةٌ واحدةٌ ثابتةٌ فوق كلّ شيء', !!ov && list.length === 1 && /z-index:2147483000/.test(list[0].style.cssText));
        const p = parts(list[0]);
        check('Ⓐ٢ وشريطٌ بزرّين لا ثلاثة: «اطبع الآن» و«عودة»',
            p.buttons.length === 2 && p.print.textContent === '🖨 اطبع الآن' && p.back.textContent === '← عودة للتطبيق',
            p.buttons.map(b => b.textContent).join(' | '));
        check('Ⓐ٣ والإطارُ يحمل اسمَه لقارئ الشاشة', p.iframe.getAttribute('title') === OPTS.title);
        check('Ⓐ٤ والإطارُ يقول «جارٍ التجهيز» قبل أن يجهز المستند', /جارٍ تجهيز المستند/.test(p.iframe._frame.document.html), p.iframe._frame.document.html.slice(0, 120));
        check('Ⓐ٥ والتطبيقُ خلفها لا يتمرّر', body.style.overflow === 'hidden');
        check('Ⓐ٦ والجذرُ حاضرٌ فارغاً: لا شيءَ يُطبع قبل المستند', !!rootEl() && rootEl().innerHTML === '');
        const again = O.openPrintOverlay(OPTS);
        check('Ⓐ٧ ونقرةٌ ثانيةٌ والطبقةُ مفتوحة لا تبني ثانية', again === null && overlays().length === 1);
        ov.close();
        const reopened = O.openPrintOverlay(OPTS);
        check('Ⓐ٨ والإغلاقُ يُحرّر القفل: تُفتح الطبقةُ بعده', !!reopened && overlays().length === 1);
        reopened?.close();

        reset();
        const en = O.openPrintOverlay({ ...OPTS, rtl: false });
        const pe = en ? parts(overlays()[0]) : null;
        check('Ⓐ٩ وبالإنجليزيّة: الزرّان والإطارُ بلا حرفٍ عربيّ',
            !!pe && pe.print.textContent === '🖨 Print now' && pe.back.textContent === '← Back to app'
            && !AR.test(pe.iframe._frame.document.html), pe ? pe.iframe._frame.document.html.slice(0, 160) : 'لم تُفتح');
        en?.close();
    }

    // ═══ Ⓑ قبل التجهيز ═════════════════════════════════════════════════════════
    {
        for (const rtl of [true, false]) {
            reset();
            const ov = O.openPrintOverlay({ ...OPTS, rtl });
            const p = parts(overlays()[0]);
            p.print.onclick();
            await advance(S.NO_SHEET_MS + 100);
            const h = parts(overlays()[0]).hint;
            check(`Ⓑ١ (${rtl ? 'ع' : 'en'}) النقرةُ قبل التجهيز لا تطبع ورقةَ الانتظار`, webPrints === 0 && p.iframe._frame.prints === 0);
            check(`Ⓑ٢ (${rtl ? 'ع' : 'en'}) وتقول ذلك بلغة الواجهة، بلا رمز تشخيص`,
                !!h && h.children.length === 1 && (rtl ? /قيد التجهيز/.test(h.text) : (/being prepared/.test(h.text) && !AR.test(h.text))),
                h ? h.text : 'لا سطر');
            ov.close();
        }
    }

    // ═══ Ⓒ الرسم والطباعة ═════════════════════════════════════════════════════
    {
        reset();
        const ov = O.openPrintOverlay(OPTS);
        const p = parts(overlays()[0]);
        p.print.onclick();                       // سطرُ الانتظار
        ov.paint(DOC);
        check('Ⓒ١ الرسمُ يملأ الجذرَ بجسم المستند', rootEl()?.innerHTML === '\n<div class="inv">DOC-1</div>\n', JSON.stringify(rootEl()?.innerHTML));
        check('Ⓒ٢ والإطارُ يعرض المستندَ نفسَه', p.iframe._frame.document.html === DOC);
        check('Ⓒ٣ وسطرُ الانتظار يُمحى حين يجهز', parts(overlays()[0]).hint === null);
        p.print.onclick();
        await advance(S.NO_SHEET_MS + 100);
        check('Ⓒ٤ والنقرةُ بعده تطبع مرّةً واحدةً من المستند الرئيسيّ لا من الإطار',
            webPrints === 1 && p.iframe._frame.prints === 0 && parts(overlays()[0]).hint === null);
        ov.paint(DOC.replace('DOC-1', 'DOC-2'));
        check('Ⓒ٥ وإعادةُ الرسم تُبدّل المحتوى ولا تُضاعف الجذر',
            body.children.filter(c => c.id === S.PRINT_ROOT_ID).length === 1 && rootEl().innerHTML.includes('DOC-2'));
        ov.close();

        reset({ cap: 'ios', ua: IPHONE });
        const nv = O.openPrintOverlay(OPTS);
        nv.paint(DOC);
        parts(overlays()[0]).print.onclick();
        await advance(10);
        check('Ⓒ٦ تطبيقُ آيفون: الطابعُ الأصليُّ يُنادى مرّةً باسم المهمّة',
            printerCalls.length === 1 && printerCalls[0].name === OPTS.jobName && webPrints === 0, JSON.stringify(printerCalls));
        nv.close();
    }

    // ═══ Ⓓ الإغلاق ═════════════════════════════════════════════════════════════
    {
        reset();
        body.style.overflow = 'auto';
        const ov = O.openPrintOverlay(OPTS);
        ov.paint(DOC);
        const p = parts(overlays()[0]);
        p.back.onclick();
        check('Ⓓ١ «عودة» تُزيل الطبقةَ والجذرَ وأنماطَه', overlays().length === 0 && !rootEl() && !styleEl());
        check('Ⓓ٢ وتُعيد تمريرَ التطبيق كما كان', body.style.overflow === 'auto', body.style.overflow);
        check('Ⓓ٣ ولا مستمعَ باقٍ (لوحةُ المفاتيح · الطباعة)',
            (docListeners.get('keydown')?.size || 0) === 0 && (winListeners.get('beforeprint')?.size || 0) === 0);
        // جوابُ تجهيزٍ يصل بعد «عودة» (الفاتورةُ والرمزُ من القاعدة) — يُحاكى هنا.
        const writes = frameWrites;
        ov.paint(DOC);
        check('Ⓓ٤ ورسمٌ بعد الإغلاق لا يُحيي جذراً ولا يكتب في إطار', !rootEl() && !styleEl() && frameWrites === writes);
        p.back.onclick(); ov.close();
        check('Ⓓ٥ وإغلاقٌ ثانٍ لا يرمي ولا يُغيّر شيئاً', body.style.overflow === 'auto' && overlays().length === 0);
        const next = O.openPrintOverlay(OPTS);
        const pn = next ? parts(overlays()[0]) : null;
        next?.paint(DOC);
        check('Ⓓ٦ وتُفتح الطبقةُ بعده من جديد، وإطارُها الجديد يعرض المستند',
            !!next && overlays().length === 1 && pn?.iframe._frame.document.html === DOC,
            pn ? pn.iframe._frame.document.html.slice(0, 80) : 'لم تُفتح');
        keydown('Enter');
        check('Ⓓ٧ مفتاحٌ آخر لا يُغلق', overlays().length === 1 && !!rootEl());
        keydown('Escape');
        check('Ⓓ٨ وEsc يُغلق', overlays().length === 0 && !rootEl() && (docListeners.get('keydown')?.size || 0) === 0);
    }

    // ═══ Ⓔ التجهيزُ المسقوف ════════════════════════════════════════════════════
    {
        reset();
        let r = 'unset';
        O.prepared(Promise.resolve(7), 0).then(v => { r = v; });
        await advance(1);
        check('Ⓔ١ الجوابُ يمرّ كما هو', r === 7);
        r = 'unset';
        O.prepared(Promise.reject(new Error('net')), 'fb').then(v => { r = v; });
        await advance(1);
        check('Ⓔ٢ والرفضُ بديلٌ فوراً — لا ينتظر السقف', r === 'fb');
        r = 'unset';
        let late;
        O.prepared(new Promise(res => { late = res; }), 'fb').then(v => { r = v; });
        await advance(O.PREPARE_CAP_MS - 1);
        check('Ⓔ٣ والتعلّقُ لا يُستبدل قبل السقف', r === 'unset');
        await advance(1);
        check('Ⓔ٣ب ويُستبدل عنده بالضبط', r === 'fb');
        late('late');
        await advance(1);
        check('Ⓔ٤ وجوابٌ متأخّرٌ لا يُبدّل ما حُسم', r === 'fb');
        check('Ⓔ٥ والسقفُ لا يزيد على عشر ثوانٍ (لا تجهيزَ أبديٌّ أمام زرّ الطباعة)', O.PREPARE_CAP_MS > 0 && O.PREPARE_CAP_MS <= 10_000);
    }

    // ═══ Ⓕ مستندُ الصفحة الحقيقيّ ═════════════════════════════════════════════
    {
        reset();
        const s = { entity_name: 'TAKI — تاكي', vat_enabled: true, vat_number: '300000000000003', vat_rate: 15, prices_include_vat: true };
        const pay = { id: 'p1', amount: 115, status: 'paid', paid_at: '2026-12-01T10:00:00Z', created_at: '2026-12-01T10:00:00Z', invoice_no: 7 };
        const title = 'فاتورة <img src=x onerror=alert(1)>';
        const html = INV.invoiceDocument(title, INV.buildInvoiceHtml(pay, s, 'متجر <b>س</b>', false, { customer: { name: 'م', vat: '311111111111113' } }));
        const ov = O.openPrintOverlay({ ...OPTS, rtl: false });   // واجهةٌ إنجليزيّة
        ov.paint(html);
        const st = styleEl()?.textContent || '';
        check('Ⓕ١ المستندُ الحقيقيّ يصل الجذر', /class="inv"/.test(rootEl()?.innerHTML || '') && /INV-000007/.test(rootEl().innerHTML));
        check('Ⓕ٢ ويُطبع من اليمين بواجهةٍ إنجليزيّة', rootEl().dir === 'rtl', rootEl().dir);
        check('Ⓕ٣ صفحةٌ لا إيصال: لا ٨٠ملم ولا @page منّا', /max-width:none!important/.test(st) && !/80mm|@page/.test(st));
        check('Ⓕ٤ وإطارُ الفاتورة يسقط على الورق كما في النافذة', st.includes(`#${S.PRINT_ROOT_ID} .inv{border:none}`));
        check('Ⓕ٥ والعنوانُ مُهرَّب في المستند', /<title>فاتورة &lt;img src=x onerror=alert\(1\)&gt;<\/title>/.test(html) && !/<img src=x/.test(html));
        check('Ⓕ٦ ولا سكربتَ ولا `on…=` في المستند (السياسةُ تمنعهما فيصيران زرّاً ميّتاً)',
            !/<script/i.test(html) && !/\son[a-z]+\s*=\s*["']?[a-z]/i.test(html.replace(/&lt;[\s\S]*?&gt;/g, '')));
        check('Ⓕ٧ ووسما `<style>` و`<body>` عاريان — ما يقرؤه الجذر',
            (html.match(/^<style>$/gm) || []).length === 1 && (html.match(/^<body>$/gm) || []).length === 1);
        ov.close();
    }

    // ═══ Ⓖ فاتورةُ الطلب عبر الطبقة نفسِها ═════════════════════════════════════
    {
        reset();
        let answer;
        rpcImpl = (name) => (name === 'get_order_invoice'
            ? new Promise(res => { answer = () => res({ data: { invoice_no: 'TK-000099', total: 15, vat_rate: 15, vat_base: 13.04, vat_amount: 1.96, seller: { name: 'تاكي' } } }); })
            : Promise.resolve({ data: null }));
        const DATA = { isRTL: true, shopName: 'تاكي', barcode: '9395449333', itemName: 'قهوة', quantity: 1, totalAmount: 15, totalText: '15.00 ر.س' };
        const done = PI.printOrderInvoice({ ...DATA });
        await advance(1);
        const st = styleEl()?.textContent || '';
        check('Ⓖ١ الإيصالُ يُرسم قبل جواب القاعدة', /class="invoice"/.test(rootEl()?.innerHTML || '') && !/TK-000099/.test(rootEl().innerHTML));
        check('Ⓖ٢ بعرض الإيصال (٨٠ملم)', /max-width:80mm!important/.test(st));
        const second = PI.printOrderInvoice({ ...DATA });
        await advance(1);
        check('Ⓖ٣ ونقرةٌ ثانيةٌ والطبقةُ مفتوحة لا تبني ثانية', overlays().length === 1);
        await second;
        answer();
        await advance(1);
        await done;
        check('Ⓖ٤ ثمّ يُثرى برقم الفاتورة من اللقطة', /TK-000099/.test(rootEl()?.innerHTML || ''));
        parts(overlays()[0]).back.onclick();

        // الغلافُ يُكشف عند فتح الطبقة، فيُضبط تيليجرام قبلها — وطباعتُه لا تفتح نافذة.
        reset();
        telegram = true; printOpensDialog = false;
        const tg = PI.printOrderInvoice({ ...DATA });
        await advance(1);
        parts(overlays()[0]).print.onclick();
        await advance(S.NO_SHEET_MS);
        const h = parts(overlays()[0]).hint;
        const inv = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'lib', 'i18n-data.json'), 'utf8')).inv_btn;
        check('Ⓖ٥ وتيليجرام يُحيل إلى زرّ البوت لفاتورة الطلب وحدها', !!h && h.text.includes(`«${inv.ar}»`), h ? h.text : 'لا سطر');
        parts(overlays()[0]).back.onclick();
        await tg;

        reset();
        telegram = true; printOpensDialog = false;
        const pv = O.openPrintOverlay(OPTS);
        pv.paint(DOC);
        parts(overlays()[0]).print.onclick();
        await advance(S.NO_SHEET_MS);
        const h2 = parts(overlays()[0]).hint;
        check('Ⓖ٦ ومستندٌ لا يُرسله البوت: المتصفّحُ لا زرُّ البوت', !!h2 && h2.text.includes('www.takisa.net') && !h2.text.includes(inv.ar), h2 ? h2.text : 'لا سطر');
        pv.close();
    }

    // ═══ Ⓗ لوحُ شريط الحالة ═══════════════════════════════════════════════════
    {
        reset();
        const is = (kind, layer, claims) => { const s = SB.bandState(); return s.kind === kind && s.layer === layer && s.claims === claims; };
        const now = () => `${JSON.stringify(SB.bandState())} · ${bandEl().style.backgroundImage || '(فارغ)'}`;
        // رأسُ الصفحة تحت الطبقة يطالب باللوح كما يطالب `useBandSurface` (طبقةُ الصفحة).
        const PAGE_PAINT = 'linear-gradient(rgb(1, 2, 3), rgb(4, 5, 6))';
        const hdr = new El('header');
        hdr._cs = { backgroundImage: PAGE_PAINT, backgroundColor: 'rgba(0, 0, 0, 0)' };
        body.appendChild(hdr);
        let relHdr = SB.claimBand('surface', hdr, 'page');
        const band = bandEl();
        check('Ⓗ٠ قبل الفتح: اللوحُ لرأس الصفحة وبطلائه', is('surface', 'page', 1) && band.style.backgroundImage === PAGE_PAINT, now());

        const ov = O.openPrintOverlay(OPTS);
        check('Ⓗ١ الطبقةُ تطالب باللوح سطحاً في طبقة الطبقات، فوق مطالبة الصفحة', !!ov && is('surface', 'overlay', 2), now());
        check('Ⓗ٢ واللوحُ يرسم طلاءَ شريطها (`--header-gradient` محسوباً) لا طلاءَ الصفحة',
            band.style.backgroundImage === HEADER_GRADIENT && band.getAttribute('data-mode') === 'surface', now());
        // رأسُ الصفحة يُعاد تركيبُه خلف الطبقة (تحديثٌ حيّ · تبديلُ مسار) فيطالب من جديد.
        relHdr(); relHdr = SB.claimBand('surface', hdr, 'page');
        check('Ⓗ٣ ومطالبةٌ جديدةٌ من الصفحة خلفها لا تسرق اللوحَ منها',
            is('surface', 'overlay', 2) && band.style.backgroundImage === HEADER_GRADIENT, now());
        const again = O.openPrintOverlay(OPTS);
        check('Ⓗ٤ ونقرةُ فتحٍ ثانية لا تُضيف مطالبة', again === null && SB.bandState().claims === 2, now());

        parts(overlays()[0]).back.onclick();
        check('Ⓗ٥ «عودة» تُحرّر اللوح فيعود لرأس الصفحة بطلائه', is('surface', 'page', 1) && band.style.backgroundImage === PAGE_PAINT, now());

        // المقبضُ مُصدَّر (`close`): إغلاقٌ متأخّرٌ من مقبض طبقةٍ أُغلقت، بعد أن فُتحت غيرُها،
        // لا يمسّ الأحدث. 🪤 يحرسه قفلُ `closed` في الطبقة — وتخلّي اللوح الآمنُ التكرار
        // طبقةٌ ثانيةٌ تحته يقيسها `test-status-band.js` ④ (كسرُها وحدها لا يُسقط هذا، قِيس).
        const ov2 = O.openPrintOverlay(OPTS);
        ov.close();
        const third = O.openPrintOverlay(OPTS);
        check('Ⓗ٦ وإغلاقٌ متأخّرٌ من مقبضٍ قديم لا يمسّ الطبقةَ الأحدث: قفلَها وتمريرَها ولوحَها',
            !!ov2 && third === null && overlays().length === 1 && body.style.overflow === 'hidden' && is('surface', 'overlay', 2),
            `${third === null} · ${overlays().length} · ${body.style.overflow} · ${now()}`);
        if (third) third.close();
        const held = is('surface', 'overlay', 2);
        keydown('Escape');
        check('Ⓗ٧ وEsc يُحرّره كذلك', !!ov2 && held && is('surface', 'page', 1) && band.style.backgroundImage === PAGE_PAINT, `${held} · ${now()}`);

        relHdr();
        const ov3 = O.openPrintOverlay(OPTS);
        ov3?.close();
        const BAND_EVENTS = ['scroll', 'resize', 'transitionend', 'animationend'];
        check('Ⓗ٨ وبلا صفحةٍ تحتها: الإغلاقُ يُفرغ اللوحَ ولا يُبقي له مستمعاً',
            !!ov3 && SB.bandState().claims === 0 && band.getAttribute('data-mode') === null && band.style.backgroundImage === ''
            && BAND_EVENTS.every(t => (winListeners.get(t)?.size || 0) === 0),
            `${now()} · ${band.getAttribute('data-mode')} · ${BAND_EVENTS.map(t => winListeners.get(t)?.size || 0).join('/')}`);
        check('Ⓗ٩ ولا مطالبةَ لوحٍ بقيت بعد أيّ قسم — كلُّ مسار إغلاقٍ في Ⓐ–Ⓖ يُحرّره',
            bandLeaks.length === 0, bandLeaks.join(' · '));
    }

    finished = true;
    console.log(`\n${fail ? '✗' : '✅'} طبقةُ المستند داخل التطبيق: ${pass} فحصاً · ${fail ? fail + ' إخفاق' : 'صفرُ إخفاق'}`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { finished = true; console.log('  ✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
