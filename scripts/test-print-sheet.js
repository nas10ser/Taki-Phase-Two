#!/usr/bin/env node
/**
 * test-print-sheet.js — زرُّ «اطبع الآن» في كلّ غلاف، **بتنفيذٍ حقيقيّ** (v17.29)
 * ═══════════════════════════════════════════════════════════════════════════
 * بلاغُ ناصر السادس (١٨ ديسمبر ٢٠٢٦): «عند النقر طباعه الان لا يعمل مرة اخرى».
 *
 * يُترجَم `src/utils/printSheet.ts` نفسُه (لا نسخةٌ منه) ويُشغَّل فوق مستندٍ
 * وهميٍّ وساعةٍ وهميّة، ويُستبدل ملحقُ الطابعة الأصليّ وحده. ويُقاس:
 *   Ⓐ الجذرُ يُحقن مرّةً ويعيش حتى `destroy` — لا تُزيله طباعةٌ ولا `afterprint`
 *      ولا وعدٌ ولا مؤقّت، وبقايا طبقةٍ سابقةٍ تُزال.
 *   Ⓑ الأنماط: الإخفاءُ كلُّه داخل `@media print` · لا `size` في `@page` ·
 *      كلُّ قاعدةٍ من أنماط الفاتورة الحقيقيّة معشَّشةٌ تحت الجذر · ولا `@media`
 *      مُعشَّشة.
 *   Ⓒ الغلاف: تطبيقُ آيفون/أندرويد · تيليجرام · أيقونةُ الشاشة الرئيسيّة (ومعها
 *      آيباد المتنكّر «Macintosh») · WebView أندرويد · المتصفّح.
 *   Ⓓ الويب: `beforeprint` ⇒ لا سطر · لا تمريرة ⇒ سطرٌ ببديل الغلاف ورمز ·
 *      `beforeprint` المتأخّر يمحوه · الخفاءُ لا سطر · الاستثناءُ سطرٌ فوريّ.
 *   Ⓔ الأصليّ: طُبع · رفضٌ سريعٌ بلا تمريرة ⇒ محاولةٌ ثانيةٌ واحدة ثمّ سطر ·
 *      إغلاقٌ بشريّ (بعد تمريرة) ⇒ صمت · رفضٌ بطيءٌ بلا تمريرة ⇒ سطرٌ بلا إعادة ·
 *      نداءٌ لا يُجيب ⇒ سطرٌ ويُفكّ القفل · خطأٌ ⇒ سطرٌ بنصّه · ملحقٌ غائب ⇒ سطر ·
 *      نقرةٌ ثانيةٌ والنداءُ في الطريق تُهمل · الإغلاقُ يُسكت كلَّ ما بعده.
 *   Ⓕ الشاشة لا تُمسّ: لا نمطَ مضمَّن ولا صنفَ على أيّ عنصرٍ غيرِ الجذر.
 *   Ⓖ نصوصُ البديل: عربيٌّ للعربيّة · لا حرفَ عربيّاً في الإنجليزيّة · واسمُ زرّ
 *      البوت كما يرسمه البوتان حرفاً بحرف (`inv_btn`).
 *   Ⓗ v17.31 — مستندُ الصفحة الكاملة (`paper: 'page'`): لا ٨٠ملم ولا `@page` منّا ·
 *      `@media print` في المستند تُفكّ وغيرُها يسقط (وأنماطُ `invoice.ts` الحقيقيّة
 *      تُخرج `.inv{border:none}`) · والإيصالُ لا يتغيّر بالفكّ · واتّجاهُ الجذر من
 *      `<html dir>` · وتيليجرام لا يُحيل إلى زرّ البوت إلّا لمستندٍ يُرسله البوت.
 *
 * 🪤 لماذا `transpileModule` (الدرسُ في `test-hold-card-render.js`): يُترجَم الملفّ
 *    وحده، ومخرجُه داخل المشروع (`node_modules/.cache-…`) ويُمسح عند كلّ خروج.
 * 🪤 وحارسُ الاكتمال: وعدٌ لا يُحسم يُفرغ حلقةَ الأحداث فيخرج Node بصفرٍ بلا ملخّص.
 * 🪤 والساعةُ وهميّةٌ كلُّها (المؤقّتات و`performance.now`)، والوعودُ تُفرَّغ بين
 *    كلّ مؤقّتٍ وآخر — وإلّا قِيس ترتيبٌ لا يقع في المتصفّح.
 */
'use strict';
/* global setImmediate */
const fs = require('fs');
const path = require('path');
const Module = require('module');

const root = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

console.log('\nزرُّ «اطبع الآن» في كلّ غلاف (تنفيذٌ حقيقيّ لـprintSheet.ts)');
const realSetTimeout = setTimeout;
let finished = false;
process.on('beforeExit', () => {
    if (!finished) { console.log('  ✗ الاختبارُ لم يكتمل — وعدٌ لم يُحسم فخرج Node قبل الملخّص'); process.exit(1); }
});
realSetTimeout(() => { console.log('  ✗ الاختبارُ تجاوز مهلتَه (٦٠ ثانية)'); process.exit(1); }, 60_000).unref();

let ts;
try { ts = require(path.join(root, 'node_modules', 'typescript')); }
catch (e) { console.log('  ✗ لا مترجم TypeScript — ' + e.message); process.exit(1); }

const out = fs.mkdtempSync(path.join(root, 'node_modules', '.cache-taki-printsheet-'));
process.on('exit', () => { try { fs.rmSync(out, { recursive: true, force: true }); } catch { /* مخزنٌ مؤقّت */ } });

const srcPath = path.join(root, 'src', 'utils', 'printSheet.ts');
const js = ts.transpileModule(fs.readFileSync(srcPath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    fileName: srcPath,
}).outputText;
const modPath = path.join(out, 'printSheet.js');
fs.writeFileSync(modPath, js);

// ── الساعةُ الوهميّة ─────────────────────────────────────────────────────────
let clock = 0;
let timers = [];
let timerSeq = 0;
const fakeSetTimeout = (fn, ms) => { const id = ++timerSeq; timers.push({ id, at: clock + Math.max(0, ms || 0), fn }); return id; };
const fakeClearTimeout = (id) => { timers = timers.filter(t => t.id !== id); };
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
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
let mutations = [];   // أيُّ لمسٍ لنمطٍ أو صنفٍ على غير الجذر
class El {
    constructor(tag) {
        this.tagName = tag.toUpperCase(); this.id = ''; this.dir = ''; this.parent = null;
        this.textContent = ''; this._html = '';
        const self = this;
        this.style = new Proxy({}, { set(t, k, v) { mutations.push(`${self.tagName}#${self.id}.style.${String(k)}`); t[k] = v; return true; },
            get(t, k) { if (k === 'setProperty') return (p) => mutations.push(`${self.tagName}#${self.id}.setProperty(${p})`); return t[k]; } });
        this.classList = { add: (c) => mutations.push(`${self.tagName}#${self.id}.class+${c}`), remove: () => {} };
    }
    set innerHTML(v) { this._html = String(v); } get innerHTML() { return this._html; }
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null; } }
    setAttribute(k) { if (k === 'style' || k === 'class') mutations.push(`${this.tagName}#${this.id}.attr.${k}`); }
}
const body = { children: [], appendChild(el) { el.remove(); el.parent = this; this.children.push(el); return el; } };
const documentElement = new El('html');
const doc = {
    body, documentElement, visibilityState: 'visible',
    createElement: (t) => new El(t),
    getElementById: (id) => body.children.find(c => c.id === id) || null,
};
const listeners = new Map();
const win = {
    addEventListener: (t, f) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t).add(f); },
    removeEventListener: (t, f) => { listeners.get(t)?.delete(f); },
    print: () => {},
};
const dispatch = (t) => { for (const f of [...(listeners.get(t) || [])]) f({ type: t }); };
const set = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
set('window', win); set('document', doc);
set('setTimeout', fakeSetTimeout); set('clearTimeout', fakeClearTimeout);
set('performance', { now: () => clock });

// ── ملحقُ الطابعة الوهميّ ─────────────────────────────────────────────────────
let printerCalls = 0;
let printerScript = [];   // سلوكُ كلّ نداءٍ بالترتيب
let printerMissing = false;
const origLoad = Module._load;
Module._load = function (request, ...rest) {
    if (request === '@rdlabo/capacitor-printer') {
        if (printerMissing) throw new Error('"Printer" plugin is not implemented on ios');
        return {
            Printer: {
                printWebView: () => {
                    printerCalls++;
                    const step = printerScript.shift() || { never: true };
                    return new Promise((res, rej) => {
                        if (step.bpAt != null) fakeSetTimeout(() => dispatch('beforeprint'), step.bpAt);
                        if (step.never) return;
                        fakeSetTimeout(() => (step.reject ? rej(new Error(step.reject)) : res(undefined)), step.at || 0);
                    });
                },
            },
        };
    }
    return origLoad.call(this, request, ...rest);
};

const M = require(modPath);
const inv = JSON.parse(fs.readFileSync(path.join(root, 'server', 'lib', 'i18n-data.json'), 'utf8')).inv_btn;

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const ANDROID_WV = 'Mozilla/5.0 (Linux; Android 15; SM-S921B Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0 Mobile Safari/537.36';
const IPAD_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.1 Safari/605.1.15';
const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0 Safari/537.36';

const shells = {
    'ios-app': { cap: 'ios', ua: IPHONE },
    'android-app': { cap: 'android', ua: ANDROID_WV },
    telegram: { tg: true, ua: IPHONE },
    'ios-home': { ua: IPHONE, standalone: true },
    'android-webview': { ua: ANDROID_WV },
    browser: { ua: DESKTOP },
};
const setShell = (s) => {
    set('Capacitor', s.cap ? { isNativePlatform: () => true, getPlatform: () => s.cap } : undefined);
    set('navigator', { userAgent: s.ua, standalone: !!s.standalone, maxTouchPoints: s.touch || 0 });
    set('matchMedia', (q) => ({ matches: !!s.displayStandalone && q === '(display-mode: standalone)' }));
};

const DOC = '<!doctype html><html><head><style>body { padding: 18px; } .invoice { max-width: 384px; margin: 0 auto; } * { box-sizing: border-box; } @page { size: 80mm auto; margin: 4mm; } @media print { .btns { display: none; } body { padding: 0; } }</style></head><body><div class="invoice">INV-1</div></body></html>';

let hints = [];
const fresh = (shellName, { rtl = true, tg, botCopy = false, paper } = {}) => {
    body.children = []; listeners.clear(); timers = []; clock = 0; mutations = [];
    printerCalls = 0; printerScript = []; printerMissing = false; hints = [];
    doc.visibilityState = 'visible';
    const s = shells[shellName];
    setShell(s);
    const sheet = M.createPrintSheet({
        rtl, jobName: 'TAKI-1', onHint: (h) => hints.push(h), isTelegram: () => (tg ?? !!s.tg), botCopy, paper,
    });
    sheet.update(DOC);
    return sheet;
};
const lastHint = () => (hints.length ? hints[hints.length - 1] : null);
const rootEl = () => doc.getElementById(M.PRINT_ROOT_ID);
const AR = /[\u0600-\u06FF]/;

(async () => {
    // ═══ Ⓐ الجذر ═══════════════════════════════════════════════════════════════
    {
        const s = fresh('browser');
        check('Ⓐ١ الجذرُ والأنماطُ يُحقنان عند الإنشاء', !!rootEl() && !!doc.getElementById(M.PRINT_ROOT_ID + '-css'));
        check('Ⓐ٢ والجذرُ يحمل جسمَ المستند', rootEl()?.innerHTML === '<div class="invoice">INV-1</div>');
        s.update(DOC.replace('INV-1', 'INV-2'));
        check('Ⓐ٣ والتحديثُ يُبدّل المحتوى ولا يُضاعف الجذر',
            body.children.filter(c => c.id === M.PRINT_ROOT_ID).length === 1 && rootEl().innerHTML.includes('INV-2'));
        dispatch('beforeprint'); dispatch('afterprint');
        await advance(400_000);
        check('Ⓐ٤ ولا تُزيله تمريرةُ طباعة ولا afterprint ولا مؤقّت', !!rootEl() && !!doc.getElementById(M.PRINT_ROOT_ID + '-css'));
        const s2 = M.createPrintSheet({ rtl: true, jobName: 'x', onHint: () => {} });
        s2.update(DOC);
        check('Ⓐ٥ وبقايا طبقةٍ سابقةٍ تُزال: جذرٌ واحدٌ في المستند',
            body.children.filter(c => c.id === M.PRINT_ROOT_ID).length === 1
            && body.children.filter(c => c.id === M.PRINT_ROOT_ID + '-css').length === 1);
        s2.destroy();
        check('Ⓐ٦ والإغلاقُ يُزيلهما ويُزيل المستمع',
            !rootEl() && !doc.getElementById(M.PRINT_ROOT_ID + '-css') && (listeners.get('beforeprint')?.size || 0) === 1);
        // (المستمعُ الباقي للورقة الأولى s — لم تُغلق)
        s.destroy();
        check('Ⓐ٧ ولا مستمعَ بعد إغلاق الثانية', (listeners.get('beforeprint')?.size || 0) === 0);
        check('Ⓐ٨ والطباعةُ والتحديثُ بعد الإغلاق يُعيدان false ولا يُحييان جذراً (جوابُ تجهيزٍ متأخّر)',
            s.print() === false && s.update(DOC) === false && s.print() === false && !rootEl());
        body.children = [];
        const s3 = M.createPrintSheet({ rtl: true, jobName: 'x', onHint: () => {} });
        check('Ⓐ٩ وقبل أيّ مستندٍ تُعيد false كذلك', s3.print() === false);
        s3.update('<html><body>   </body></html>');
        check('Ⓐ١٠ وجسمٌ فارغٌ لا يجعلها جاهزة', s3.print() === false);
        s3.destroy();
    }

    // ═══ Ⓑ الأنماط ═════════════════════════════════════════════════════════════
    {
        const css = M.printCss('body { padding: 18px; } .a, .b > i { color: red; } * { margin: 0; } @page { size: 80mm auto; } @media print { .x { display: none; } }');
        const iM = css.indexOf('@media print{');
        const media = iM >= 0 ? css.slice(iM) : '';
        const screen = iM >= 0 ? css.slice(0, iM) : css;
        check('Ⓑ١ على الشاشة: الجذرُ وحده يُخفى ولا شيءَ غيره',
            screen === `#${M.PRINT_ROOT_ID}{display:none}@page{margin:4mm}`, screen);
        check('Ⓑ٢ ولا `size` في أيّ @page', !/@page\s*\{[^}]*\bsize\s*:/.test(css));
        check('Ⓑ٣ وفي الطباعة: كلُّ ما في الجسم مخفيّ والجذرُ ظاهرٌ بعرض الإيصال',
            media.includes('body>*{display:none!important}')
            && new RegExp(`#${M.PRINT_ROOT_ID}\\{display:block!important;[^}]*max-width:80mm!important`).test(media));
        // قوسُ إغلاق كتلة الطباعة يُعدّ عدّاً: آخرُ محرفٍ في الورقة، فلا قاعدةَ شاشةٍ بعدها.
        let depth = 0, close = -1;
        for (let i = iM; i < css.length; i++) {
            if (css[i] === '{') depth++;
            else if (css[i] === '}' && --depth === 0) { close = i; break; }
        }
        check('Ⓑ٤ وكتلةُ الطباعة تُغلق في آخر الورقة (لا قاعدةَ شاشةٍ بعدها)', iM > 0 && close === css.length - 1, `${close}/${css.length - 1}`);
        check('Ⓑ٥ ولا @media مُعشَّشة داخلها', (media.match(/@media/g) || []).length === 1);
        // أنماطُ الفاتورة الحقيقيّة من buildHtml (القيمةُ المحقونة الوحيدة تُستبدل بقيمتها)
        const invSrc = fs.readFileSync(path.join(root, 'src', 'utils', 'printInvoice.ts'), 'utf8');
        const real = ((/<style>([\s\S]*?)<\/style>/.exec(invSrc) || [])[1] || '').replace(/\$\{[^}]*\}/g, 'right');
        const scoped = M.scopeCss(real);
        const sels = [...scoped.matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap(m => m[1].split(',').map(x => x.trim()));
        check('Ⓑ٦ كلُّ قاعدةٍ من أنماط الفاتورة الحقيقيّة معشَّشةٌ تحت الجذر',
            real.length > 500 && sels.length > 20 && sels.every(x => x.startsWith(`#${M.PRINT_ROOT_ID}`)),
            sels.filter(x => !x.startsWith(`#${M.PRINT_ROOT_ID}`)).slice(0, 3).join(' | '));
        check('Ⓑ٧ ولا @page ولا @media منها تعبر', !/@page|@media/.test(scoped));
        check('Ⓑ٨ ومستندُ الفاتورة نفسُه بلا `size`', !/@page\s*\{[^}]*\bsize\s*:/.test(real));
        // 🔴 v17.41 — `body{max-width:100vw}` في أنماط الموقع = عرضُ **شاشة** آيفون أثناء الطباعة، فخرج المستندُ
        //    عند حافّة الورقة. القياسُ على المحرّك نفسِه في `printprobe/paper.py`؛ وهنا أن الحدَّ يُرفع في الورقتين.
        for (const paper of ['receipt', 'page']) {
            const reset = (/@media print\{html,body\{([^}]*)\}/.exec(M.printCss('.a{}', paper)) || [])[1] || '';
            check(`Ⓑ٩ وعرضُ الشاشة لا يحكم الورق (${paper}): عرضُ \`html,body\` محرَّرٌ من كلّ حدّ`,
                ['width:auto!important', 'min-width:0!important', 'max-width:none!important'].every(d => reset.split(';').includes(d)), reset);
        }
    }

    // ═══ Ⓒ الغلاف ═════════════════════════════════════════════════════════════
    {
        const det = (s, tg) => { setShell(s); return M.detectPrintShell(() => !!tg); };
        check('Ⓒ١ تطبيقُ آيفون', det({ cap: 'ios', ua: IPHONE }) === 'ios-app');
        check('Ⓒ٢ تطبيقُ أندرويد', det({ cap: 'android', ua: ANDROID_WV }) === 'android-app');
        check('Ⓒ٣ تيليجرام', det({ ua: IPHONE }, true) === 'telegram');
        check('Ⓒ٤ أيقونةُ الشاشة الرئيسيّة في آيفون', det({ ua: IPHONE, standalone: true }) === 'ios-home');
        check('Ⓒ٥ وآيبادٌ متنكّرٌ «Macintosh» مثبَّتاً', det({ ua: IPAD_MAC, touch: 5, displayStandalone: true }) === 'ios-home');
        check('Ⓒ٦ وماكٌ حقيقيٌّ ليس آيفون', det({ ua: IPAD_MAC, touch: 0, displayStandalone: true }) === 'browser');
        check('Ⓒ٧ WebView أندرويد', det({ ua: ANDROID_WV }) === 'android-webview');
        check('Ⓒ٨ تبويبُ Safari متصفّح', det({ ua: IPHONE }) === 'browser');
        set('Capacitor', { isNativePlatform: () => { throw new Error('bridge'); } });
        set('navigator', { userAgent: DESKTOP });
        check('Ⓒ٩ وجسرٌ مكسورٌ لا يُسقط الكشف', M.detectPrintShell() === 'browser');
    }

    // ═══ Ⓓ الويب ══════════════════════════════════════════════════════════════
    {
        let calls = 0;
        win.print = () => { calls++; dispatch('beforeprint'); };
        let s = fresh('browser');
        check('Ⓓ١ النقرةُ تُنادي window.print مرّةً', s.print() === true && calls === 1);
        await advance(M.NO_SHEET_MS + 500);
        check('Ⓓ٢ وتمريرةُ طباعة ⇒ لا سطر', hints.length === 0, JSON.stringify(hints));
        s.destroy();

        calls = 0;
        win.print = () => { calls++; };            // غلافٌ يتجاهل الطباعة
        s = fresh('ios-home');
        s.print();
        await advance(M.NO_SHEET_MS - 1);
        check('Ⓓ٣ لا سطرَ قبل المهلة', hints.length === 0);
        await advance(1);
        const h = lastHint();
        check('Ⓓ٤ وبعدها سطرٌ ببديل الغلاف', !!h && h.message.includes('Safari') && AR.test(h.message), h && h.message);
        check('Ⓓ٥ ورمزُ التشخيص', !!h && /^ios-home · no-dialog · \d+ms · bp0 · ios27\.1$/.test(h.code), h && h.code);
        dispatch('beforeprint');
        check('Ⓓ٦ و`beforeprint` المتأخّر يمحوه', lastHint() === null && hints.length === 2);
        s.print();
        await advance(M.NO_SHEET_MS);
        check('Ⓓ٧ ونقرةٌ ثانيةٌ بلا تمريرة ⇒ سطرٌ جديد', !!lastHint() && calls === 2);
        s.destroy();

        s = fresh('ios-home');
        doc.visibilityState = 'hidden';
        s.print();
        await advance(M.NO_SHEET_MS + 10);
        check('Ⓓ٨ والصفحةُ المخفيّة لا يُكتب لها سطر', hints.length === 0);
        s.destroy();

        win.print = () => { throw new Error('blocked'); };
        s = fresh('browser');
        s.print();
        check('Ⓓ٩ والاستثناءُ سطرٌ فوريّ بنصّه', !!lastHint() && /^browser · error · \d+ms · bp0 · blocked$/.test(lastHint().code), lastHint() && lastHint().code);
        await advance(M.NO_SHEET_MS + 10);
        check('Ⓓ١٠ ولا يُكرَّر بعد المهلة', hints.length === 1);
        s.destroy();

        win.print = () => {};
        s = fresh('telegram', { botCopy: true });
        s.print(); await advance(M.NO_SHEET_MS);
        check('Ⓓ١١ تيليجرام: البديلُ زرُّ البوت باسمه حرفاً', !!lastHint() && lastHint().message.includes(`«${inv.ar}»`), lastHint() && lastHint().message);
        s.destroy();
        s = fresh('telegram', { rtl: false, botCopy: true });
        s.print(); await advance(M.NO_SHEET_MS);
        check('Ⓓ١٢ وبالإنجليزيّة كذلك', !!lastHint() && lastHint().message.includes(`“${inv.en}”`), lastHint() && lastHint().message);
        s.destroy();
    }

    // ═══ Ⓔ الأصليّ ═════════════════════════════════════════════════════════════
    {
        const run = async (shell, script, opts = {}) => {
            const s = fresh(shell, opts);
            printerScript = script.slice();
            s.print();
            return s;
        };
        let s = await run('ios-app', [{ at: 3000, bpAt: 500 }]);
        await advance(10_000);
        check('Ⓔ١ طُبع ⇒ لا سطر · نداءٌ واحد', hints.length === 0 && printerCalls === 1);
        check('Ⓔ١ب والجذرُ باقٍ بعد الطباعة', !!rootEl());
        s.destroy();

        s = await run('ios-app', [{ at: 20, reject: 'Print cancelled' }, { at: 2000, bpAt: 300 }]);
        await advance(M.RETRY_PAUSE_MS - 1 + 20);
        check('Ⓔ٢ رفضٌ سريعٌ بلا تمريرة: لا إعادةَ قبل مهلة الإخفاء', printerCalls === 1);
        await advance(1);
        check('Ⓔ٢ب ثمّ محاولةٌ ثانية', printerCalls === 2);
        await advance(5000);
        check('Ⓔ٢ج نجحت الثانيةُ ⇒ لا سطر', hints.length === 0, JSON.stringify(hints));
        s.destroy();

        s = await run('ios-app', [{ at: 15, reject: 'Print cancelled' }, { at: 12, reject: 'Print cancelled' }]);
        await advance(2000);
        let h = lastHint();
        check('Ⓔ٣ رفضان سريعان ⇒ نداءان ثمّ سطر', printerCalls === 2 && !!h, `${printerCalls} ${JSON.stringify(hints)}`);
        check('Ⓔ٣ب برمزٍ يقول «أُعيد» ونصِّ الرفض',
            !!h && /^ios-app · declined · 12ms · bp0 · ios27\.1 · retry · Print cancelled$/.test(h.code), h && h.code);
        check('Ⓔ٣ج وبديلِ التطبيق', !!h && h.message.includes('أغلق التطبيق تماماً'), h && h.message);
        s.destroy();

        s = await run('ios-app', [{ at: 2500, bpAt: 400, reject: 'Print cancelled' }]);
        await advance(10_000);
        check('Ⓔ٤ إغلاقٌ بشريٌّ بعد تمريرة ⇒ صمتٌ ولا إعادة', hints.length === 0 && printerCalls === 1);
        s.destroy();

        s = await run('ios-app', [{ at: 2000, reject: 'Print cancelled' }]);
        await advance(10_000);
        h = lastHint();
        check('Ⓔ٥ رفضٌ بطيءٌ بلا تمريرة ⇒ سطرٌ بلا إعادة',
            printerCalls === 1 && !!h && /^ios-app · declined · 2000ms · bp0 · ios27\.1 · Print cancelled$/.test(h.code), h && h.code);
        s.destroy();

        s = await run('ios-app', [{ never: true }, { at: 10, bpAt: 5 }]);
        await advance(M.NO_SHEET_MS - 1);
        check('Ⓔ٦ نداءٌ لا يُجيب: لا سطرَ قبل المهلة', hints.length === 0);
        await advance(1);
        h = lastHint();
        check('Ⓔ٦ب ثمّ سطرُ «لم تُفتح»', !!h && /^ios-app · stuck · 4000ms · bp0/.test(h.code), h && h.code);
        s.print();
        await advance(100);
        check('Ⓔ٦ج والقفلُ فُكّ: نقرةٌ جديدةٌ تُنادي ثانيةً', printerCalls === 2);
        check('Ⓔ٦د والنقرةُ الجديدةُ تمحو السطرَ القديم', lastHint() === null);
        s.destroy();

        s = await run('ios-app', [{ never: true, bpAt: 300 }, { at: 10 }]);
        await advance(1000);
        s.print();
        await advance(10);
        check('Ⓔ٧ الورقةُ ظاهرة: نقرةٌ ثانيةٌ قريبة تُهمل', printerCalls === 1);
        await advance(M.NO_SHEET_MS);
        check('Ⓔ٧ب ولا سطرَ والورقةُ مفتوحة', hints.length === 0, JSON.stringify(hints));
        s.print();
        await advance(100);
        check('Ⓔ٧ج وبعد المهلة يُسمح بنداءٍ جديد (عطلُ iOS 27: لا جوابَ بعد الطباعة)', printerCalls === 2);
        s.destroy();

        s = await run('ios-app', [{ at: 50, reject: 'Print failed: printer offline' }]);
        await advance(1000);
        h = lastHint();
        check('Ⓔ٨ خطأٌ ⇒ سطرٌ بنصّه ولا إعادة',
            printerCalls === 1 && !!h && /^ios-app · error · 50ms · bp0 · ios27\.1 · Print failed: printer offline$/.test(h.code), h && h.code);
        s.destroy();

        s = fresh('ios-app');
        printerMissing = true;
        s.print();
        await advance(100);
        h = lastHint();
        check('Ⓔ٩ ملحقٌ غائب ⇒ سطر', !!h && /· error · .*plugin is not implemented on ios$/.test(h.code), h && h.code);
        s.destroy();

        s = await run('ios-app', [{ at: 500 }]);
        await advance(100);
        s.destroy();
        await advance(10_000);
        check('Ⓔ١٠ الإغلاقُ أثناء النداء يُسكت ما بعده', hints.length === 0);

        s = await run('ios-app', [{ at: 10, reject: 'Print cancelled' }, { at: 10 }]);
        await advance(20);
        s.destroy();
        await advance(5000);
        check('Ⓔ١١ والإغلاقُ في مهلة الإعادة يمنع النداءَ الثاني', printerCalls === 1 && hints.length === 0);

        s = await run('android-app', [{ at: 0 }]);
        await advance(5000);
        check('Ⓔ١٢ أندرويد يُجيب فوراً: لا سطرَ والجذرُ باقٍ للرسم اللاحق', hints.length === 0 && !!rootEl());
        s.destroy();

        // جوابُ محاولةٍ تقادمت لا يفكّ قفلَ الأحدث — وإلّا خرج نداءان وورقتان.
        s = await run('ios-app', [{ at: 5000, reject: 'Print cancelled' }, { never: true, bpAt: 50 }]);
        await advance(4100);
        s.print();                                   // ٤١٠٠: بعد العلوق ⇒ محاولةٌ ثانية
        await advance(1000);                         // ٥٠٠٠: الأولى تُجيب متأخّرة
        s.print();                                   // ٥١٠٠
        await advance(100);
        check('Ⓔ١٣ الجوابُ المتقادم لا يفكّ قفلَ المحاولة الأحدث', printerCalls === 2, `${printerCalls} نداءات`);
        s.destroy();

        s = await run('ios-app', [{ at: 100, reject: 'Print cancelled' }, { at: 5000, reject: 'Print cancelled' }, { never: true, bpAt: 50 }]);
        await advance(4500);                         // الثانيةُ بدأت ٤٥٠ وعلقت
        s.print();                                   // ٤٥٠٠ ⇒ ثالثة
        await advance(1000);                         // ٥٤٥٠: الثانيةُ تُجيب متأخّرة
        s.print();
        await advance(100);
        check('Ⓔ١٤ ولا جوابُ المحاولة الثانية المتقادمة', printerCalls === 3, `${printerCalls} نداءات`);
        s.destroy();

        s = await run('ios-app', [{ at: 6000 }]);
        await advance(M.NO_SHEET_MS);
        const stuck = lastHint();
        await advance(3000);
        check('Ⓔ١٥ علق ثمّ طُبع: يُمحى سطرُ العلوق', !!stuck && lastHint() === null, JSON.stringify(hints));
        s.destroy();

        // المحاولةُ الثانيةُ تُجدّد القفل: ورقتُها ظاهرة، والنقرةُ بعد ٤ ثوانٍ من الأولى تُهمل.
        s = await run('ios-app', [{ at: 1400, reject: 'Print cancelled' }, { never: true, bpAt: 100 }]);
        await advance(4500);
        s.print();
        await advance(10);
        check('Ⓔ١٦ المحاولةُ الثانيةُ تُجدّد قفلَ النقرة', printerCalls === 2, `${printerCalls} نداءات`);
        await advance(1300);                         // ٥٨١٠ > ١٧٥٠ + ٤٠٠٠
        s.print();
        await advance(10);
        check('Ⓔ١٦ب ثمّ يُفكّ بعد مهلتها (عطلُ iOS 27)', printerCalls === 3, `${printerCalls} نداءات`);
        s.destroy();
    }

    // ═══ Ⓕ الشاشة لا تُمسّ ═══════════════════════════════════════════════════
    {
        // `fresh` يُصفّر السجلّ، فيُجمع بعد كلّ تشغيلة — وإلّا مُحي ما سجّلته الأولى.
        const seen = [];
        const other = new El('div'); other.id = 'root';
        win.print = () => { dispatch('beforeprint'); dispatch('afterprint'); };
        let s = fresh('browser');
        body.appendChild(other);
        s.print(); await advance(M.NO_SHEET_MS + 10);
        s.destroy();
        seen.push(...mutations);
        s = fresh('ios-app');
        body.appendChild(other);
        printerScript = [{ at: 30, reject: 'Print cancelled' }, { at: 30, reject: 'Print cancelled' }];
        s.print(); await advance(5000);
        s.destroy();
        seen.push(...mutations);
        check('Ⓕ١ لا نمطَ مضمَّن ولا صنفَ على أيّ عنصر — في الويب والأصليّ', seen.length === 0, seen.join(', '));
    }

    // ═══ Ⓖ النصوص ═════════════════════════════════════════════════════════════
    {
        const bad = [];
        for (const name of Object.keys(shells)) {
            for (const rtl of [true, false]) {
                if (shells[name].cap) { const s = fresh(name, { rtl }); printerScript = [{ at: 5, reject: 'boom' }]; s.print(); await advance(100); s.destroy(); }
                else { win.print = () => {}; const s = fresh(name, { rtl }); s.print(); await advance(M.NO_SHEET_MS); s.destroy(); }
                const h = lastHint();
                if (!h) { bad.push(`${name}/${rtl ? 'ar' : 'en'}: لا سطر`); continue; }
                if (rtl && !AR.test(h.message)) bad.push(`${name}/ar: بلا عربيّة`);
                if (!rtl && AR.test(h.message)) bad.push(`${name}/en: فيه عربيّة`);
                if (AR.test(h.code)) bad.push(`${name}: الرمزُ فيه عربيّة`);
                if (/\*\*/.test(h.message)) bad.push(`${name}: نجمتان`);
            }
        }
        check('Ⓖ١ كلُّ غلافٍ بلغتين: عربيٌّ للعربيّة ولا عربيّةَ في الإنجليزيّة ولا في الرمز', bad.length === 0, bad.join(' · '));
    }

    // ═══ Ⓗ مستندُ الصفحة الكاملة (v17.31) ═════════════════════════════════════
    {
        const R = `#${M.PRINT_ROOT_ID}`;
        const docCss = 'body { padding: 32px; } .inv { border: 1px solid #ddd; max-width: 640px; } @media print { body { padding: 0; } .inv { border: none; } }';
        const page = M.printCss(docCss, 'page');
        const iM = page.indexOf('@media print{');
        check('Ⓗ١ الصفحة: على الشاشة الجذرُ يُخفى ولا @page منّا (هوامشُ النظام كما في النافذة)',
            iM > 0 && page.slice(0, iM) === `${R}{display:none}`, page.slice(0, iM));
        check('Ⓗ٢ ولا سقفَ ٨٠ملم ولا تجاوزَ للإيصال، والجذرُ بعرض الصفحة',
            !/80mm/.test(page) && !/\.invoice\{max-width:100%/.test(page)
            && new RegExp(`${R}\\{display:block!important;[^}]*max-width:none!important`).test(page), page);
        check('Ⓗ٣ والإيصالُ هو الافتراض: بلا خيارٍ = `receipt` حرفاً بحرف',
            M.printCss(docCss) === M.printCss(docCss, 'receipt') && /max-width:80mm!important/.test(M.printCss(docCss)));

        const sc = M.scopeCss('@media print { .x { display: none; } body { padding: 0; } } @media screen { .y { color: red; } } '
            + '@media print and (orientation: landscape) { .z { color: blue; } } @page { margin: 9mm; } .w { color: green; }');
        check('Ⓗ٤ `@media print` في المستند تُفكّ قواعدُها تحت الجذر',
            new RegExp(`${R} \\.x\\{\\s*display: none;\\s*\\}`).test(sc) && new RegExp(`${R}\\{\\s*padding: 0;\\s*\\}`).test(sc), sc);
        check('Ⓗ٥ وكلُّ كتلة @ أخرى تسقط (شاشة · طباعةٌ مشروطة · @page)',
            !/\.y|\.z|9mm|@/.test(sc) && new RegExp(`${R} \\.w\\{`).test(sc), sc);

        // أنماطُ `invoice.ts` الحقيقيّة: ما كانت النافذةُ تُخفيه على الورق يُخفى هنا.
        const invTs = fs.readFileSync(path.join(root, 'src', 'utils', 'invoice.ts'), 'utf8');
        const real = (/const PRINT_CSS = `([\s\S]*?)`;/.exec(invTs) || [])[1] || '';
        const out = M.scopeCss(real);
        const iBase = out.indexOf(`${R} .inv{max-width:640px`);
        const iNone = out.indexOf(`${R} .inv{border:none}`);
        check('Ⓗ٦ أنماطُ فواتير الصفحة الحقيقيّة: إطارُ `.inv` يسقط على الورق، وبعد قاعدته',
            real.length > 300 && iBase !== -1 && iNone > iBase && out.includes(`${R} .noprint{display:none}`), `${iBase}/${iNone}`);

        // الإيصال: الفكُّ لا يُغيّر ما يُطبع — تجاوزُ العرض آخرُ قواعد `.invoice`، ولا `.btns` في الجسم.
        const invSrc = fs.readFileSync(path.join(root, 'src', 'utils', 'printInvoice.ts'), 'utf8');
        const rcss = M.printCss(((/<style>([\s\S]*?)<\/style>/.exec(invSrc) || [])[1] || '').replace(/\$\{[^}]*\}/g, 'right'));
        const lastInvoice = rcss.lastIndexOf(`${R} .invoice{`);
        check('Ⓗ٧ الإيصال: تجاوزُ العرض يبقى آخرَ قواعد `.invoice` بعد الفكّ',
            lastInvoice !== -1 && rcss.slice(lastInvoice).startsWith(`${R} .invoice{max-width:100%!important`), rcss.slice(lastInvoice, lastInvoice + 60));
        check('Ⓗ٧ب ولا عنصرَ `.btns` في جسم الإيصال (فإخفاؤه بالفكّ لا يمسّ شيئاً)',
            !/class="btns"|class='btns'/.test(invSrc));

        const dirOf = (rtl, html) => {
            body.children = []; listeners.clear(); timers = []; setShell(shells.browser);
            const s = M.createPrintSheet({ rtl, jobName: 'x', onHint: () => {}, paper: 'page' });
            s.update(html);
            const d = rootEl()?.dir;
            s.destroy();
            return d;
        };
        check('Ⓗ٨ اتّجاهُ الجذر من المستند: فاتورةٌ عربيّةٌ بواجهةٍ إنجليزيّة تُطبع من اليمين',
            dirOf(false, '<!DOCTYPE html>\n<html dir="rtl" lang="ar">\n<head>\n<style>\n.a{}\n</style>\n</head>\n<body>\n<div class="inv">x</div>\n</body>\n</html>') === 'rtl');
        check('Ⓗ٨ب والعكس (`lang` قبل `dir`)', dirOf(true, '<html lang="en" dir="ltr"><head><style>.a{}</style></head><body><i>x</i></body></html>') === 'ltr');
        check('Ⓗ٨ج ومستندٌ بلا `dir` يُبقي اتّجاهَ الإنشاء', dirOf(false, '<html><body><i>x</i></body></html>') === 'ltr');

        body.children = []; listeners.clear(); timers = []; setShell(shells.browser);
        const ps = M.createPrintSheet({ rtl: true, jobName: 'x', onHint: () => {}, paper: 'page' });
        ps.update('<html dir="rtl"><head><style>.inv{color:red}</style></head><body><div class="inv">x</div></body></html>');
        const st = doc.getElementById(M.PRINT_ROOT_ID + '-css')?.textContent || '';
        check('Ⓗ٩ والورقةُ المنشأةُ بـ`paper: page` تكتب أنماطَ الصفحة فعلاً', /max-width:none!important/.test(st) && !/80mm|@page/.test(st), st.slice(0, 120));
        ps.destroy();

        win.print = () => {};
        for (const rtl of [true, false]) {
            const s = fresh('telegram', { rtl });                 // botCopy غائب
            s.print(); await advance(M.NO_SHEET_MS);
            const h = lastHint();
            check(`Ⓗ١٠ تيليجرام لمستندٍ لا يُرسله البوت (${rtl ? 'ع' : 'en'}): المتصفّحُ لا زرُّ البوت`,
                !!h && h.message.includes('www.takisa.net') && !h.message.includes(rtl ? inv.ar : inv.en)
                && (rtl ? AR.test(h.message) : !AR.test(h.message)), h && h.message);
            s.destroy();
        }
    }

    finished = true;
    console.log(`\n${fail ? '✗' : '✅'} زرُّ الطباعة في كلّ غلاف: ${pass} فحصاً · ${fail ? fail + ' إخفاق' : 'صفرُ إخفاق'}`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { finished = true; console.log('  ✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
