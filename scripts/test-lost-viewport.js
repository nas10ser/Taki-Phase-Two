/**
 * test-lost-viewport.js — ما يلتصق بأسفل الشاشة يبقى ظاهراً لمن فتح تاكي من أيقونة Safari (v17.47).
 *
 * ① الحكمُ (`lostBelow`) على أرقامٍ مقيسة: محاكي iOS 26.3 وآيفون القابلُ للطيّ على 27.2، ولقطةُ ناصر.
 * ② `watchLostViewport` نفسُها على صفحةٍ وهميّة: تكتب ما ضاع، وتمحوه حين يعود النظامُ إلى رشده والصفحةُ مفتوحة.
 *    وصفحةٌ واقفةٌ فوق أوّلها (محاكي iOS 27) تُعاد إليه حين تسكن، ولا يُقطع إصبعٌ ولا ارتداد، ونظامٌ يأبى يُرفع له الشريط.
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

/**
 * صفحةٌ وهميّة: الحافّتان والارتفاعُ وموضعُ التمرير يتغيّرون كما يغيّرهم النظام، ومن يراقب يُنادى، والساعةُ بيدنا.
 * `mood`: ‏`good` يقبل العودةَ إلى الأوّل · `refuse` لا يتحرّك · `push` يقبلها ثمّ يردّها.
 */
const page = ({ standalone = true, native = false, mood = 'good', ...first } = {}) => {
    const now = { h: 926, top: 0, bottom: 34, y: 0, ...first };
    const vars = {}, probes = [], watchers = [], on = {}, timers = new Map(), jumps = [];
    let clock = 0, ids = 0;
    const listen = (name, fn) => { (on[name] ||= []).push(fn); };
    const fire = (name, e = {}) => (on[name] || []).forEach((f) => f(e));
    const move = (y) => { if (y !== now.y) { now.y = y; fire('scroll'); } };
    const body = { appendChild: (el) => probes.push(el) };
    const globals = {
        navigator: { standalone },
        window: {
            innerWidth: 428, screen: { width: 428, height: 926 }, addEventListener: listen,
            get scrollY() { return now.y; },
            scrollTo: (x, y) => { jumps.push([x, y, now.y]); const was = now.y; if (mood !== 'refuse') move(y); if (mood === 'push') move(was); },
            setTimeout: (fn, ms) => { ids += 1; timers.set(ids, { fn, at: clock + ms }); return ids; },
            clearTimeout: (id) => timers.delete(id),
        },
        document: {
            createElement: () => ({ style: {}, setAttribute() {}, getBoundingClientRect: () => ({ height: now.h }) }),
            body,
            documentElement: { style: { setProperty: (k, v) => { vars[k] = v; } } },
            addEventListener: listen,
        },
        getComputedStyle: (el) => (el === probes[0] ? { paddingTop: `${now.top}px`, paddingBottom: `${now.bottom}px` } : {}),
        ResizeObserver: class { constructor(fn) { this.fn = fn; } observe(el) { watchers.push([el, this.fn]); } },
    };
    const seen = (el) => watchers.filter(([w]) => w === el).forEach(([, f]) => f());
    return {
        now, vars, probes, globals, native, jumps, timers, on, fire, move,
        resize: () => seen(probes[0]), grow: () => seen(body),
        finger: (n) => fire(n ? 'touchstart' : 'touchend', { touches: Array(n).fill({}) }),
        wait: (ms) => {
            const until = clock + ms;
            for (;;) {
                const [id, t] = [...timers].sort((a, b) => a[1].at - b[1].at)[0] || [];
                if (!id || t.at > until) break;
                timers.delete(id); clock = t.at; t.fn();
            }
            clock = until;
        },
    };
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
    // iOS 27: الحافّةُ ٤٧ صحيحة، والصفحةُ واقفةٌ عند ‎-٤٧ (قِيس: الشريطُ ٨٦٥–٩٧٣ من ٩٢٦)
    const IOS27 = { top: 47, y: -47 };
    const lost = (q) => q.vars['--taki-lost'];
    const a = page(IOS27); open(a).watchLostViewport(); a.wait(1000);
    got['صفحةٌ فوق أوّلها تُعاد إليه'] = a.now.y === 0 && a.jumps.length === 1 && lost(a) === '0px';
    for (let n = 0; n < 6; n++) { a.finger(1); a.move(500); a.finger(0); a.move(-47); a.wait(1000); }
    got['وكلّما سكنت فوقه بعد لمسة'] = a.now.y === 0 && a.jumps.length === 7;
    a.move(-47); a.wait(1000);
    got['وبلا لمسةٍ كذلك'] = a.now.y === 0 && a.jumps.length === 8;
    a.finger(1); a.move(-90); a.wait(5000);
    got['ولا تُنتزع من تحت الإصبع'] = a.now.y === -90 && a.jumps.length === 8;
    a.finger(0); a.move(-47); a.wait(1000);
    got['وتُعاد حين يُرفع'] = a.now.y === 0 && a.jumps.length === 9;
    const b = page({ top: 47 }); open(b).watchLostViewport(); b.wait(1000);
    b.finger(1); b.move(-80); b.finger(0);
    for (const y of [-78, -60, -41, -25, -12, -5, -1, 0]) { b.move(y); b.wait(60); }
    b.wait(1000);
    got['وارتدادُ السحب لا يُقطع'] = b.jumps.length === 0 && lost(b) === '0px';
    const c = page({ ...IOS27, mood: 'refuse' }); open(c).watchLostViewport(); c.wait(60000);
    got['نظامٌ يأبى: يُرفع الشريطُ بقدر ما نزل، بلا حلقة'] = c.jumps.length === 3 && lost(c) === '47px' && c.timers.size === 0;
    c.move(300); c.wait(1000);
    got['ويعود الشريطُ حين يمرّر'] = lost(c) === '0px';
    const d = page({ ...IOS27, mood: 'push' }); open(d).watchLostViewport(); d.wait(60000);
    got['نظامٌ يردّها كلَّ مرّة: بلا حلقة'] = d.jumps.length === 3 && lost(d) === '47px' && d.timers.size === 0;
    const world = { ...IOS27, mood: 'refuse' }, e = page(world); open(e).watchLostViewport(); e.wait(5000); e.grow(); e.wait(5000);
    got['وحين يصل المحتوى يُعاد السؤال'] = e.jumps.length === 6;
    const f = page({ top: 0, y: -47 }); open(f).watchLostViewport(); f.wait(5000);
    got['حافّةٌ صفر: لا تُعاد تحت الساعة، ويُرفع الشريطُ مرّةً لا مرّتين'] = f.jumps.length === 0 && lost(f) === '47px';
    const web = page({ standalone: false }); open(web).watchLostViewport();
    got['ولا شيءَ في المتصفّح'] = web.probes.length === 0 && !('--taki-lost' in web.vars) && !Object.keys(web.on).length && !web.timers.size;
    const app = page({ native: true }); open(app).watchLostViewport();
    got['ولا شيءَ في تطبيق المتجر'] = app.probes.length === 0 && !('--taki-lost' in app.vars) && !Object.keys(app.on).length && !app.timers.size;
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
    ['لا يُراقَب المسبار', 'watch?.observe(probe);', '', ['ويُمحى حين يملأ الشاشة']],
    ['لا يُراقَب المحتوى', 'watch?.observe(document.body);', '', ['وحين يصل المحتوى يُعاد السؤال']],
    ['لا يُقاس عند العودة', "document.addEventListener('visibilitychange', look);", '', ['ويعود عند العودة إلى التطبيق']],
    ['لا يُقاس عند تغيّر الحجم', "['resize', 'orientationchange', 'pageshow', 'load']", "['orientationchange']", ['ويُمحى حين يخصم النظامُ الشريط']],
    ['لا يُقاس عند الفتح', '    look();\n    const watch', '    const watch', ['يُكتب ما ضاع عند الفتح', 'صفحةٌ فوق أوّلها تُعاد إليه']],
    ['لا تُعاد الصفحة', '            window.scrollTo(0, 0);\n', '', ['صفحةٌ فوق أوّلها تُعاد إليه', 'وكلّما سكنت فوقه بعد لمسة']],
    ['تُنتزع من تحت الإصبع', '        if (held) return;\n', '', ['ولا تُنتزع من تحت الإصبع']],
    ['رفعُ الإصبع لا يُسمع', "'touchstart', 'touchend', 'touchcancel'", "'touchstart'", ['وتُعاد حين يُرفع']],
    ['لا يُنتظر السكون', 'const REST_MS = 120;', 'const REST_MS = 0;', ['وارتدادُ السحب لا يُقطع']],
    ['مؤقّتٌ لا يُجدَّد', '        window.clearTimeout(timer);\n', '', ['وارتدادُ السحب لا يُقطع']],
    ['محاولاتٌ بلا حدّ', 'tries < TRIES && ', '', ['نظامٌ يأبى: يُرفع الشريطُ بقدر ما نزل، بلا حلقة', 'نظامٌ يردّها كلَّ مرّة: بلا حلقة']],
    ['اللمسةُ لا تُجدّد المحاولات', '= e.touches.length > 0;\n        tries = 0;', '= e.touches.length > 0;', ['وكلّما سكنت فوقه بعد لمسة']],
    ['لا يُسأل بعد المحاولة', '            later();\n            return;', '            return;', ['نظامٌ يأبى: يُرفع الشريطُ بقدر ما نزل، بلا حلقة']],
    ['ما نزل لا يُحفظ', '        sunk = above;\n', '', ['نظامٌ يأبى: يُرفع الشريطُ بقدر ما نزل، بلا حلقة']],
    ['التمريرُ لا يُسمع', "    window.addEventListener('scroll', later, { passive: true });\n", '', ['وبلا لمسةٍ كذلك', 'ويعود الشريطُ حين يمرّر']],
    ['الحافّةُ الصفرُ لا تُسأل', ' && measure() > 0', '', ['حافّةٌ صفر: لا تُعاد تحت الساعة، ويُرفع الشريطُ مرّةً لا مرّتين']],
    ['يُجمع المقداران', 'Math.max(lost, sunk)', 'lost + sunk', ['حافّةٌ صفر: لا تُعاد تحت الساعة، ويُرفع الشريطُ مرّةً لا مرّتين']],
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
