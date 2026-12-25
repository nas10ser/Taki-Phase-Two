/**
 * test-lost-viewport.js — ما يلتصق بأسفل الشاشة يبقى ظاهراً لمن فتح تاكي من أيقونة Safari (v17.47).
 *
 * ① الحكمُ (`lostBelow`) على أرقامٍ مقيسة: محاكي iOS 26.3 وآيفون القابلُ للطيّ على 27.2، ولقطةُ ناصر.
 * ② `watchLostViewport` نفسُها على صفحةٍ وهميّة: تكتب ما ضاع، وتمحوه حين يعود النظامُ إلى رشده والصفحةُ مفتوحة.
 * ③ الربط: قبل الرسم، وكلُّ ما يلتصق بالأسفل يقرأ الحافّةَ من مصدرٍ واحد.
 * ثمّ يُكسر كلُّ حكمٍ وحده ويُرى سقوطُه هو.
 */
'use strict';
process.exitCode = 1;
const { makeLoader, read, ROOT } = require('./lib/realModules');
const { walk } = require('./lib/walk');

const FILE = 'src/utils/lostViewport.ts';
const SRC = read(FILE), CSS = read('src/styles.css'), INDEX = read('src/index.tsx');
let ok = 0, bad = 0;
const check = (name, pass, why = '') => { if (pass) ok++; else { bad++; console.log(`  ✗ ${name}${why ? ` — ${why}` : ''}`); } };

const PHONE = { standalone: true, screenW: 428, screenH: 926, pageW: 428, pageH: 926, top: 47, bottom: 34 };
const FACTS = {
    'لقطةُ ناصر: تحت الشريط بارتفاع الشاشة كاملاً': [{ ...PHONE, top: 0 }, 47],
    'ملءُ الشاشة (iOS 26.3)': [PHONE, 0],
    'تحت الشريط بارتفاعٍ صحيح (iOS 26.3)': [{ ...PHONE, pageH: 879, top: 0 }, 0],
    'المتصفّحُ نفسُه': [{ ...PHONE, standalone: false, top: 0 }, 0],
    'القابلُ للطيّ: الشريطُ على جانبه (27.2)': [{ standalone: true, screenW: 466, screenH: 678, pageW: 382, pageH: 678, top: 0, bottom: 34 }, 0],
    'عرضيّ بلا شريط': [{ ...PHONE, pageW: 926, pageH: 428, top: 0 }, 0],
    'شاشةٌ عرضُها أكبرُ من طولها': [{ ...PHONE, screenW: 926, screenH: 428, pageW: 926, pageH: 428, top: 0 }, 0],
    'طولٌ لا نعرفه وله خطُّ المنزل': [{ ...PHONE, screenH: 990, pageH: 990, top: 0 }, 68],
    'جوّالٌ بزرّ المنزل': [{ standalone: true, screenW: 375, screenH: 667, pageW: 375, pageH: 667, top: 0, bottom: 0 }, 20],
};

/** صفحةٌ وهميّة: الحافّتان والارتفاعُ يتغيّران كما يغيّرهما النظام، ومن يراقب يُنادى. */
const page = ({ standalone = true, native = false } = {}) => {
    const now = { h: 926, top: 0, bottom: 34 };
    const vars = {}, probes = [], watchers = [], on = {};
    const listen = (name, fn) => { (on[name] ||= []).push(fn); };
    const globals = {
        navigator: { standalone },
        window: { innerWidth: 428, screen: { width: 428, height: 926 }, addEventListener: listen },
        document: {
            createElement: () => ({ style: {}, setAttribute() {}, getBoundingClientRect: () => ({ height: now.h }) }),
            body: { appendChild: (el) => probes.push(el) },
            documentElement: { style: { setProperty: (k, v) => { vars[k] = v; } } },
            addEventListener: listen,
        },
        getComputedStyle: (el) => (el === probes[0] ? { paddingTop: `${now.top}px`, paddingBottom: `${now.bottom}px` } : {}),
        ResizeObserver: class { constructor(fn) { this.fn = fn; } observe(el) { if (el === probes[0]) watchers.push(this.fn); } },
    };
    return { now, vars, probes, globals, native, resize: () => watchers.forEach((f) => f()), fire: (name) => (on[name] || []).forEach((f) => f()) };
};

const cases = (src) => {
    const got = {};
    const open = (p) => makeLoader({ globals: p.globals, patched: { [FILE]: src }, stubs: { 'native/capacitor': { isNative: () => p.native } } })(FILE.slice(0, -3));
    const { lostBelow } = open(page());
    for (const [name, [facts, want]] of Object.entries(FACTS)) got[name] = lostBelow(facts) === want;

    const p = page(); open(p).watchLostViewport();
    got['يُكتب ما ضاع عند الفتح'] = p.vars['--taki-lost'] === '47px';
    p.now.top = 47; p.resize();
    got['ويُمحى حين يملأ الشاشة'] = p.vars['--taki-lost'] === '0px';
    p.now.top = 0; p.fire('visibilitychange');
    got['ويعود عند العودة إلى التطبيق'] = p.vars['--taki-lost'] === '47px';
    p.now.h = 879; p.fire('resize');
    got['ويُمحى حين يخصم النظامُ الشريط'] = p.vars['--taki-lost'] === '0px';
    const web = page({ standalone: false }); open(web).watchLostViewport();
    got['ولا شيءَ في المتصفّح'] = web.probes.length === 0 && !('--taki-lost' in web.vars);
    const app = page({ native: true }); open(app).watchLostViewport();
    got['ولا شيءَ في تطبيق المتجر'] = app.probes.length === 0 && !('--taki-lost' in app.vars);
    return got;
};

for (const [name, pass] of Object.entries(cases(SRC))) check(name, pass);

// ③ الربط
const bare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1');
const wired = (css, index, raw) => ({
    'الحافّةُ السفليّةُ تجمع ما ضاع': /--taki-safe-bottom:\s*calc\(env\(safe-area-inset-bottom, 0px\) \+ var\(--taki-lost, 0px\)\);/.test(bare(css)),
    'والشريطُ السفليُّ يقرؤها': /\.bottom-nav \{[^}]*padding: 6px 0 var\(--taki-safe-bottom\);/.test(bare(css)),
    'ويُقاس قبل الرسم، وتعذُّرُه لا يمنعه': /try \{ watchLostViewport\(\); \} catch \{[^}]*\}\s*const renderApp = /.test(index.replace(/\/\/[^\n]*/g, '')),
    'ولا حافّةَ سفليّةً تُقرأ من غيرها': raw.length === 0,
});
const RAW = walk(ROOT, ['src'], /\.(css|tsx?)$/).filter((f) => !f.endsWith('lostViewport.ts')).flatMap((f) => bare(read(f)).split('\n')
    .filter((l) => l.includes('env(safe-area-inset-bottom') && !l.includes('--taki-safe-bottom:') && !l.includes('@supports')).map(() => f));
for (const [name, pass] of Object.entries(wired(CSS, INDEX, RAW))) check(name, pass, name.startsWith('ولا حافّةَ') ? RAW.join(' · ') : '');

// الكسرات
const breaks = [
    ['يُحكم بلا سؤالٍ عن الحافّة العلويّة', ' || f.top > 0', '', ['ملءُ الشاشة (iOS 26.3)', 'ويُمحى حين يملأ الشاشة']],
    ['الارتفاعُ لا يُسأل', 'f.pageH < f.screenH - 1 || ', '', ['تحت الشريط بارتفاعٍ صحيح (iOS 26.3)', 'ويُمحى حين يخصم النظامُ الشريط']],
    ['العرضُ لا يُسأل', ' || f.pageW < f.screenW - 1', '', ['القابلُ للطيّ: الشريطُ على جانبه (27.2)']],
    ['العرضيُّ لا يُستثنى', ' || f.pageW > f.pageH', '', ['شاشةٌ عرضُها أكبرُ من طولها']],
    ['المتصفّحُ يُحسب أيقونة', '!f.standalone || ', '', ['المتصفّحُ نفسُه']],
    ['المجهولُ صفر', '?? (f.bottom > 0 ? TALLEST : HOME_BUTTON)', '?? 0', ['طولٌ لا نعرفه وله خطُّ المنزل', 'جوّالٌ بزرّ المنزل']],
    ['لا يُراقَب المسبار', "if (typeof ResizeObserver !== 'undefined') new ResizeObserver(measure).observe(probe);", '', ['ويُمحى حين يملأ الشاشة']],
    ['لا يُقاس عند العودة', "document.addEventListener('visibilitychange', measure);", '', ['ويعود عند العودة إلى التطبيق']],
    ['لا يُقاس عند تغيّر الحجم', "['resize', 'orientationchange', 'pageshow']", "['orientationchange']", ['ويُمحى حين يخصم النظامُ الشريط']],
    ['لا يُقاس عند الفتح', '    measure();\n    //', '    //', ['يُكتب ما ضاع عند الفتح']],
    ['يعمل في تطبيق المتجر', 'isNative() || ', '', ['ولا شيءَ في تطبيق المتجر']],
    ['يعمل في المتصفّح', ' || (navigator as Navigator & { standalone?: boolean }).standalone !== true', '', ['ولا شيءَ في المتصفّح']],
];
for (const [name, from, to, mustFail] of breaks) {
    if (SRC.split(from).length !== 2) { check(`🔨 ${name}`, false, 'مرساةُ الكسرة ليست فريدة'); continue; }
    const got = cases(SRC.replace(from, () => to));
    const fell = Object.keys(got).filter((k) => !got[k]);
    check(`🔨 ${name}`, mustFail.every((k) => fell.includes(k)), `سقط: ${fell.join(' · ') || 'لا شيء'}`);
}
const wiring = [
    ['ما ضاع لا يدخل في الحافّة', [CSS.replace(' + var(--taki-lost, 0px)', ''), INDEX, []], 'الحافّةُ السفليّةُ تجمع ما ضاع'],
    ['الشريطُ يقرأ حافّةَ النظام وحدها', [CSS.replace('padding: 6px 0 var(--taki-safe-bottom);', 'padding: 6px 0 env(safe-area-inset-bottom, 8px);'), INDEX, []], 'والشريطُ السفليُّ يقرؤها'],
    ['لا يُنادى', [CSS, INDEX.replace('try { watchLostViewport(); }', 'try { }'), []], 'ويُقاس قبل الرسم، وتعذُّرُه لا يمنعه'],
];
for (const [name, args, must] of wiring) {
    check(`🔨 ${name}`, (args[0] !== CSS || args[1] !== INDEX) && wired(...args)[must] === false, 'لم تُسقط شيئاً');
}

console.log(`${bad ? '❌' : '✅'} أسفلُ الشاشة في أيقونة Safari: ${ok} نجح · ${bad} فشل`);
process.exitCode = bad ? 1 : 0;
