/**
 * test-pull-refresh.js — «اسحب إلى أسفل لتحديث الصفحة» لا يُعطّل ما تحت الإصبع (v17.56)
 *
 * بلاغُ ناصر: «أيُّ لمسةٍ للأسفل ولو بسيطةٍ جداً تحدّث الصفحة، فيعلق تحريكُ التصنيفات».
 * يُشغَّل `PullToRefresh` الحقيقيُّ بصفحةٍ وأصابعَ وساعةٍ مصنوعة: ما يُمنع عن المتصفّح، وما يُرسم، ومتى يُحدَّث.
 */
'use strict';
const React = require('react');
const { makeLoader, read } = require('./lib/realModules');
const { mountScreen } = require('./lib/liveScreen');
const { makeClock } = require('./lib/fakeClock');
const { suite } = require('./lib/dealFormKit');

const SCREEN = 'src/components/PullToRefresh.tsx', RULE = 'src/utils/pullGesture.ts', STYLE = 'src/styles.css';
const first = (got, want) => (got === want ? '' : got);

/** عنصرٌ في الصفحة: مقاسُه وتمريرُه وما يقوله CSS عنه. */
class Element {
    constructor(more = {}) { Object.assign(this, { scrollWidth: 390, clientWidth: 390, scrollHeight: 60, clientHeight: 60, scrollTop: 0, css: {}, is: [], parentElement: null }, more); }
    addEventListener(k, f) { (this.heard ||= {})[k] = f; }
    closest(selectors) { for (let e = this; e; e = e.parentElement) if (e.is.some((s) => selectors.split(',').map((x) => x.trim()).includes(s))) return e; return null; }
}
const inside = (parent, more) => new Element({ parentElement: parent, ...more });

const page = async (o = {}) => {
    const clock = makeClock(), heard = {};
    const w = { clock, y: 0, open: false, asked: 0, draws: 0, looks: [], answer: null, heard };
    const on = (where) => ({
        addEventListener: (k, f, opt) => { (heard[`${where}/${k}`] ||= []).push({ f, passive: opt?.passive }); },
        removeEventListener: (k, f) => { heard[`${where}/${k}`] = (heard[`${where}/${k}`] || []).filter((h) => h.f !== f); },
    });
    const body = new Element(), root = inside(body);
    const document = { ...on('page'), body, documentElement: new Element(), scrollingElement: { get scrollTop() { return w.y; } } };
    const window = { ...on('window'), get scrollY() { return w.y; } };
    const load = makeLoader({
        patched: o.patched,
        stubs: { 'utils/overlay': { overlayOpen: () => w.open } },
        globals: { window, document, Element, getComputedStyle: (e) => ({ overflowX: 'visible', overflowY: 'visible', ...e.css }), setTimeout: clock.set, clearTimeout: clock.clear, Date: { now: clock.now } },
    });
    const Pull = load(SCREEN).default;
    const Inside = () => { w.draws++; return React.createElement('main', null, 'المحتوى'); };
    const onRefresh = () => { w.asked++; return new Promise((r) => { w.answer = r; }); };
    const ui = w.ui = mountScreen(Pull, { onRefresh, isRTL: !o.english, children: React.createElement(Inside) });
    const dot = w.dot = ui.all((h) => h.type === 'div' && /taki-pull/.test(h.props.className || ''))[0];
    const marks = new Set();
    Object.assign(dot, { style: { setProperty: (k, v) => { if (k === '--pull') w.looks.push(+v); } }, setAttribute: (k) => marks.add(k), removeAttribute: (k) => marks.delete(k) });
    w.ready = () => marks.has('data-ready');
    w.spins = () => /is-refreshing/.test(ui.all((h) => h === dot)[0].props.className);
    w.scroll = (y) => { w.y = y; (heard['window/scroll'] || []).forEach((h) => h.f({})); };

    // ── أشرطةُ الصفحة كما في الرئيسيّة: تصنيفاتٌ قصيرة · بطاقاتٌ طويلة · خريطة · قائمةٌ داخليّة
    const wide = { scrollWidth: 4600, css: { overflowX: 'auto', overflowY: 'auto' } };
    w.on = {
        page: inside(root),
        chip: inside(inside(root, { ...wide, clientHeight: 44, scrollHeight: 44 })),
        card: inside(inside(root, { ...wide, clientHeight: 390, scrollHeight: 390 })),
        map: inside(inside(root, { is: ['.leaflet-container'] })),
        read: inside(inside(root, { scrollHeight: 900, clientHeight: 300, scrollTop: 120, css: { overflowY: 'auto' } })),
        unread: inside(inside(root, { scrollHeight: 900, clientHeight: 300, scrollTop: 0, css: { overflowY: 'auto' } })),
    };
    const send = (kind, fingers, target) => {
        const e = { touches: fingers.map(([clientX, clientY]) => ({ clientX, clientY })), target, cancelable: !w.native, prevented: false, preventDefault() { e.prevented = true; } };
        const own = target?.heard?.[kind]; if (own) { delete target.heard[kind]; own(e); }
        if (!w.removed) (heard[`page/${kind}`] || []).forEach((h) => h.f(e));
        return e.prevented;
    };
    w.touch = (target, x = 200, y = 400) => { w.at = [x, y]; w.from = [x, y]; w.held = 0; send('touchstart', [w.at], target); w.target = target; };
    /** يتحرّك الإصبعُ إلى (dx · dy) من موضع اللمس خلال `ms`. */
    w.move = async (dx, dy, ms, steps = 12) => {
        const [x, y] = w.at;
        for (let i = 1; i <= steps; i++) {
            await clock.run(ms / steps);
            w.at = [x + ((w.from[0] + dx - x) * i) / steps, y + ((w.from[1] + dy - y) * i) / steps];
            if (send('touchmove', [w.at], w.target)) w.held++;
        }
    };
    w.two = () => { send('touchstart', [w.at, [50, 50]], w.target); send('touchmove', [[w.at[0], w.at[1] + 5], [50, 90]], w.target); };
    w.lift = async (kind = 'touchend') => { send(kind, [], w.target); await ui.settle(); };
    w.peak = () => Math.max(0, ...w.looks);
    return w;
};
const pull = async (w, on, dx, dy, ms) => { w.touch(on); await w.move(dx, dy, ms); await w.lift(); };
const quiet = (w, what) => (w.asked ? `${what}: حُدّثت الصفحة` : w.held ? `${what}: مُنع تمريرُ المتصفّح ${w.held} مرّة` : w.peak() ? `${what}: ظهرت الدائرة (${w.peak()})` : '');

const CASES = {
    strip: ['تحريكُ شريط التصنيفات لا يمسّه السحبُ بأيّ ميل — ولو كان نزولاً خالصاً', async (o) => {
        for (const [dx, dy, ms] of [[180, 0, 260], [-180, 14, 260], [170, 60, 280], [90, 90, 300], [40, 150, 300], [0, 220, 700]]) {
            const w = await page(o); await pull(w, w.on.chip, dx, dy, ms);
            const bad = quiet(w, `(${dx} · ${dy})`); if (bad) return bad;
        }
        return '';
    }],
    cards: ['وبطاقاتُ العروض تُقلَّب ولو مالت اليد', async (o) => {
        for (const [dx, dy] of [[190, 0], [-170, 60], [120, 90], [60, 100]]) {
            const w = await page(o); await pull(w, w.on.card, dx, dy, 500);
            const bad = quiet(w, `(${dx} · ${dy})`); if (bad) return bad;
        }
        return '';
    }],
    above: ['ومن فوقها يُسحب للتحديث إن كان النزولُ واضحاً', async (o) => { const w = await page(o); await pull(w, w.on.card, 15, 210, 700); return w.asked === 1 ? '' : `حُدّثت ${w.asked}`; }],
    small: ['لمسةٌ بسيطةٌ إلى أسفل لا يظهر لها شيء', async (o) => { const w = await page(o); await pull(w, w.on.page, 2, 38, 900); return w.asked ? 'حُدّثت' : w.peak() > 0 ? `ظهرت ${w.peak()}` : ''; }],
    half: ['ونزولٌ لم يكتمل يُظهر الدائرةَ ولا يُحدّث', async (o) => { const w = await page(o); await pull(w, w.on.page, 0, 120, 900); return w.asked ? 'حُدّثت' : !(w.peak() > 0.4 && w.peak() < 0.8) ? `بلغت ${w.peak()}` : w.looks[w.looks.length - 1] !== 0 ? 'بقيت الدائرة' : ''; }],
    flick: ['والنقرةُ السريعةُ إلى أسفل (العودةُ إلى أعلى الصفحة) لا تُحدّث', async (o) => { const w = await page(o); await pull(w, w.on.page, 6, 260, 140); return w.asked ? 'حُدّثت' : ''; }],
    long: ['سحبةٌ طويلةٌ متعمَّدة تُحدّث مرّةً واحدة، والدائرةُ تدور حتى يصل الجواب', async (o) => {
        const w = await page(o); w.touch(w.on.page); await w.move(5, 215, 700);
        if (!w.ready()) return 'لم تقل إنها مستعدّة';
        await w.lift();
        if (w.asked !== 1 || !w.spins()) return `طلب ${w.asked} · تدور ${w.spins()}`;
        await w.clock.run(2000); await w.ui.settle();
        if (!w.spins()) return 'توقّفت قبل أن يصل الجواب';
        w.answer(); await w.ui.settle(); await w.clock.run(1); await w.ui.settle();
        return w.spins() ? 'بقيت تدور بعد الجواب' : w.asked !== 1 ? `طلب ${w.asked}` : '';
    }],
    rest: ['إصبعٌ وصل ثمّ سكن: تصير مستعدّةً حين يكتمل الوقت بلا حركةٍ أخرى', async (o) => {
        const w = await page(o); w.touch(w.on.page); await w.move(0, 200, 150);
        if (w.ready()) return 'استعدّت قبل وقتها';
        await w.clock.run(400);
        if (!w.ready()) return 'لم تستعدّ والإصبعُ ضاغط';
        await w.lift(); return w.asked === 1 ? '' : `طلب ${w.asked}`;
    }],
    soon: ['ومن تركها قبل اكتمال الوقت لا يُحدّث له', async (o) => { const w = await page(o); w.touch(w.on.page); await w.move(0, 200, 150); await w.clock.run(100); await w.lift(); await w.clock.run(1000); return w.asked ? 'حُدّثت' : w.ready() ? 'بقيت مستعدّة' : ''; }],
    back: ['ومن رجع بإصبعه عدل عن التحديث', async (o) => { const w = await page(o); w.touch(w.on.page); await w.move(0, 210, 600); await w.move(0, 60, 200); if (w.ready()) return 'بقيت مستعدّة'; await w.lift(); return w.asked ? 'حُدّثت' : ''; }],
    turn: ['ومن انحرف جانباً خرج من السحب إلى آخر لمسته', async (o) => { const w = await page(o); w.touch(w.on.page); await w.move(0, 60, 200); await w.move(150, 60, 200); const before = w.held; await w.move(150, 260, 700); await w.lift(); return w.asked ? 'حُدّثت' : w.held !== before ? 'عاد يمنع المتصفّح' : w.looks[w.looks.length - 1] ? 'بقيت الدائرة' : ''; }],
    cut: ['ولمسةٌ قطعها الجهازُ لا تُحدّث', async (o) => { const w = await page(o); w.touch(w.on.page); await w.move(0, 220, 800); await w.lift('touchcancel'); return w.asked ? 'حُدّثت' : w.ready() ? 'بقيت مستعدّة' : ''; }],
    two: ['وإصبعان (تكبير) ليستا سحبة', async (o) => { const w = await page(o); w.touch(w.on.page); await w.move(0, 200, 600); w.two(); await w.lift(); return w.asked ? 'حُدّثت' : ''; }],
    up: ['والحركةُ إلى أعلى للمتصفّح وحده', async (o) => { const w = await page(o); w.touch(w.on.page); await w.move(0, -40, 100); await w.move(0, 240, 800); await w.lift(); return quiet(w, 'صعودٌ ثمّ نزول'); }],
    below: ['وفي وسط الصفحة لا ينتظر المتصفّحُ أحداً قبل أن يمرّر، وحين يعود إلى أعلاها يعمل السحب', async (o) => {
        const w = await page(o); const waits = () => (w.heard['page/touchmove'] || []).length;
        if (waits() !== 1) return `في أعلاها ${waits()} مستمعاً`;
        w.scroll(300); if (waits()) return 'بقي مستمعٌ يُنتظر جوابُه';
        await pull(w, w.on.page, 0, 230, 800); if (w.asked) return 'حُدّثت من وسط الصفحة';
        w.scroll(0); if (waits() !== 1) return 'لم يعد المستمع';
        await pull(w, w.on.page, 0, 230, 800); return w.asked === 1 ? '' : `طلب ${w.asked}`;
    }],
    left: ['وصفحةٌ نزلت أثناء السحب تُلغيه', async (o) => { const w = await page(o); w.touch(w.on.page); await w.move(0, 210, 700); w.scroll(40); w.scroll(0); await w.lift(); return w.asked ? 'حُدّثت' : ''; }],
    over: ['ونافذةٌ فوق الصفحة لا يُسحب ما خلفها — ولو فُتحت في منتصف السحب', async (o) => {
        const a = await page(o); a.open = true; await pull(a, a.on.page, 0, 220, 800); const bad = quiet(a, 'مفتوحةٌ من قبل'); if (bad) return bad;
        const b = await page(o); b.touch(b.on.page); await b.move(0, 100, 300); b.open = true; const h = b.held; await b.move(0, 230, 500); if (b.held !== h || b.ready()) return 'منعت تمريرَ النافذة'; await b.lift(); if (b.asked) return 'حُدّثت والنافذةُ مفتوحة';
        const c = await page(o); c.touch(c.on.page); await c.move(0, 230, 800); c.open = true; await c.lift(); return c.asked ? 'فُتحت والإصبعُ ساكنٌ فحُدّثت' : '';
    }],
    updown: ['ومن نزل قليلاً ثمّ صعد في اللمسة نفسها تُمرَّر له الصفحة', async (o) => {
        for (const first of [22, 80]) { const w = await page(o); w.touch(w.on.page); await w.move(0, first, 150); if (!w.held) return 'لم يُمنع النزول'; await w.move(0, 0, 80); const h = w.held; await w.move(0, -300, 400); await w.lift(); if (w.held !== h || w.asked) return `بعد ${first}: مُنع ${w.held - h} مرّة`; }
        return '';
    }],
    judge: ['والحكمُ على الاتّجاه بعد عشرة بكسلات: لا قبلها فتُظلم حركةُ الشريط، ولا بعدها فيبدأ آيفون ارتدادَه', async (o) => { const w = await page(o); w.touch(w.on.page); await w.move(0, 8, 40, 1); const soon = w.held; await w.move(0, 12, 20, 1); return first([soon, w.held].join(), '0,1'); }],
    linger: ['وإصبعٌ استراح ثمّ نقر سريعاً إلى أسفل ليس ضاغطاً', async (o) => { const w = await page(o); w.touch(w.on.page); await w.clock.run(700); await w.move(0, 220, 90); await w.lift(); return w.asked ? 'حُدّثت' : ''; }],
    native: ['وما بدأه المتصفّحُ لا يُطلب منعُه، والسحبةُ تكتمل معه', async (o) => { const w = await page(o); w.native = true; await pull(w, w.on.page, 0, 220, 800); return first([w.held, w.asked].join(), '0,1'); }],
    vanished: ['وما تحت الإصبع حُذف والسحبُ جارٍ (وصلت العروضُ مكان هيكلها): لا تبقى الدائرةُ مرسومة', async (o) => {
        const out = []; for (const how of ['touchend', 'touchcancel']) { const w = await page(o); w.touch(w.on.page); await w.move(0, 90, 300); const drawn = w.looks[w.looks.length - 1] > 0; w.removed = true; await w.lift(how); const left = w.looks[w.looks.length - 1]; if (!drawn || left !== 0 || w.asked) out.push(`${how}: ${drawn} ${left} ${w.asked}`); }
        return out.join(' · ');
    }],
    // قِيس على محاكي آيفون (`app-touch.yml`): ارتدادُ الصفحة يبدأ قبل المنع، فيصل من ٢٦٠ نقطةً نزلها الإصبعُ ١٠٨ ولا تُحدّث سحبةٌ مقصودة
    bounce: ['ولا ترتدّ الصفحةُ ولا يُعيد متصفّحٌ تحميلَها من عنده: آيفون وأندرويد معاً', async (o) => (/^html \{ overscroll-behavior-y: none; \}$/m.test(o.patched?.[STYLE] || read(STYLE)) ? '' : 'القاعدةُ ليست على html لكلّ المتصفّحات')],
    busy: ['وسحبةٌ ثانيةٌ أثناء التحديث لا تُرسل طلباً آخر، وبعده تعمل', async (o) => {
        const w = await page(o); await pull(w, w.on.page, 0, 220, 800); await pull(w, w.on.page, 0, 220, 800); if (w.asked !== 1) return `طلب ${w.asked}`;
        w.answer(); await w.clock.run(600); await w.ui.settle(); await pull(w, w.on.page, 0, 220, 800); return w.asked === 2 ? '' : `ثمّ ${w.asked}`;
    }],
    fast: ['وجوابٌ فوريٌّ لا يومض: تبقى الدائرةُ نصفَ ثانية', async (o) => { const w = await page(o); await pull(w, w.on.page, 0, 220, 800); w.answer(); await w.clock.run(300); await w.ui.settle(); if (!w.spins()) return 'اختفت فوراً'; await w.clock.run(300); await w.ui.settle(); return w.spins() ? 'بقيت' : ''; }],
    dead: ['وشبكةٌ لا تُجيب لا تُبقيها تدور إلى الأبد', async (o) => { const w = await page(o); await pull(w, w.on.page, 0, 220, 800); await w.clock.run(6000); await w.ui.settle(); if (!w.spins()) return 'توقّفت مبكّراً'; await w.clock.run(1500); await w.ui.settle(); return w.spins() ? 'بقيت تدور' : ''; }],
    owns: ['والخريطةُ والقائمةُ التي نُزل فيها لهما إصبعُهما، والقائمةُ في أوّلها لا تمنع', async (o) => {
        for (const k of ['map', 'read']) { const w = await page(o); await pull(w, w.on[k], 0, 220, 800); const bad = quiet(w, k); if (bad) return bad; }
        for (const is of ['textarea', 'input[type="range"]', '[data-no-pull]']) { const w = await page(o); await pull(w, inside(w.on.page, { is: [is] }), 0, 220, 800); const bad = quiet(w, is); if (bad) return bad; }
        const w = await page(o); await pull(w, w.on.unread, 0, 220, 800); return w.asked === 1 ? '' : 'قائمةٌ في أوّلها منعت التحديث';
    }],
    still: ['والصفحةُ نفسُها لا تتحرّك ولا يُعاد رسمُها مع الإصبع', async (o) => {
        const w = await page(o), draws = w.draws; w.touch(w.on.page); await w.move(0, 215, 700, 60);
        if (w.draws !== draws) return `رُسمت ${w.draws - draws} مرّة`;
        const html = w.ui.html(); return /translate/.test(html) ? 'غلافٌ يحرّك الصفحة' : !/<\/span><main>/.test(html) ? `المحتوى داخل غلاف: ${html.slice(-80)}` : '';
    }],
    gone: ['ومن غادر الصفحةَ لا يبقى بعده مستمعٌ ولا ساعة', async (o) => {
        const w = await page(o); w.touch(w.on.page); await w.move(0, 200, 150); w.ui.close(); await w.clock.run(2000);
        const left = Object.entries(w.heard).filter(([, v]) => v.length).map(([k]) => k); return left.length ? `بقي ${left}` : w.asked ? 'حُدّثت بعد المغادرة' : w.ready() ? 'كُتب بعد المغادرة' : '';
    }],
    kind: ['ولا ينتظر المتصفّحُ إلا مستمعَ الحركة', async (o) => { const w = await page(o); const p = Object.fromEntries(Object.entries(w.heard).map(([k, v]) => [k, v.map((h) => h.passive)])); return p['page/touchmove'][0] !== false ? 'الحركةُ لا تُمنع' : Object.entries(p).some(([k, v]) => k !== 'page/touchmove' && v.some((x) => x !== true)) ? JSON.stringify(p) : ''; }],
    words: ['وقارئُ الشاشة يسمع بلغته', async (o) => {
        for (const [english, text] of [[false, 'جارٍ تحديث الصفحة'], [true, 'Refreshing the page']]) { const w = await page({ ...o, english }); if (w.ui.has(text)) return 'قيلت قبل التحديث'; await pull(w, w.on.page, 0, 220, 800); if (!w.ui.has(text)) return `لم تُقَل: ${text}`; }
        return '';
    }],
};

const BREAKS = [
    ['الاتّجاهُ لا يُسأل عنه', RULE, 'if (dy < dx * 2 || w.owned(target)) { leave(); return false; }', 'if (dy <= 0) { leave(); return false; }', ['strip', 'cards'], ['long']],
    ['والميلُ يُحسب نزولاً', RULE, 'if (dy < dx * 2 || w.owned(target))', 'if (dy < dx * 0.5 || w.owned(target))', ['cards'], ['strip', 'long']],
    ['الشريطُ القصيرُ يُسحب منه', SCREEN, 'if (wide && /auto|scroll/.test(css.overflowX) && el.clientHeight <= STRIP_MAX_HEIGHT) return true;', '', ['strip'], ['cards', 'long']],
    ['والشريطُ الطويلُ يمنع التحديث', SCREEN, 'const STRIP_MAX_HEIGHT = 120;', 'const STRIP_MAX_HEIGHT = 9999;', ['above'], ['strip', 'long']],
    ['يظهر من أوّل بكسل', RULE, 'decide: 10, quiet: 40, full: 170, hold: 450', 'decide: 10, quiet: 0, full: 170, hold: 450', ['small'], ['long', 'strip']],
    ['يكتفي بالمسافة', RULE, 'ready: progress >= 1 && w.now() - t0 >= PULL.hold', 'ready: progress >= 1', ['flick', 'soon', 'rest'], ['long', 'half']],
    ['ويكتفي بالوقت', RULE, 'ready: progress >= 1 && w.now() - t0 >= PULL.hold', 'ready: w.now() - t0 >= PULL.hold', ['half', 'back'], ['long', 'flick']],
    ['لا ساعةَ لإصبعٍ سكن', RULE, 'if (down >= PULL.full && left > 0) timer = w.later(() => { timer = null; if (phase === \'pulling\') paint(look()); }, left);', '', ['rest'], ['long', 'soon']],
    ['الانحرافُ لا يُخرج من السحب', RULE, 'dy <= 0 || dx > Math.max(dy, PULL.decide)) {', 'dy <= 0) {', ['turn'], ['long', 'back']],
    ['لمسةٌ مقطوعةٌ تُحدّث', RULE, 'cancel(): void { leave(); },', "cancel(): void { const go = phase === 'pulling' && look().ready; leave(); if (go) w.refresh(); },", ['cut', 'left'], ['long', 'flick']],
    ['ولمسُ الثانية لا يُلغي', RULE, 'start(x: number, y: number, fingers: number, on: EventTarget | null): void {\n            leave();\n            if (fingers !== 1 || !w.free()) return;', "start(x: number, y: number, fingers: number, on: EventTarget | null): void {\n            if (fingers !== 1 && phase === 'pulling') return;\n            leave();\n            if (fingers !== 1 || !w.free()) return;", ['two'], ['long', 'cut']],
    ['والإصبعان معاً لا يُسأل عنهما', SCREEN, 'pull.start(t?.clientX ?? 0, t?.clientY ?? 0, e.touches.length, e.target);', 'if (e.touches.length === 1) pull.start(t?.clientX ?? 0, t?.clientY ?? 0, 1, e.target);', ['two'], ['long', 'cut']],
    ['المستمعُ المنتظَر يبقى في وسط الصفحة', SCREEN, 'const want = atTop();', 'const want = true;', ['below', 'left'], ['long', 'strip']],
    ['ولا يعود حين يعود إلى أعلاها', SCREEN, "document.removeEventListener('touchmove', onMove); pull.cancel(); }", "document.removeEventListener('touchmove', onMove); pull.cancel(); window.removeEventListener('scroll', follow); }", ['below'], ['long', 'left']],
    ['والصاعدُ بعد نزولٍ تبقى صفحتُه واقفة', RULE, 'dy <= 0 || dx > Math.max(', 'dx > Math.max(', ['updown'], ['turn', 'long']],
    ['والصعودُ يُحسب نزولاً', RULE, 'if (dy < dx * 2 ||', 'if (Math.abs(dy) < dx * 2 ||', ['up'], ['strip', 'long']],
    ['والوقتُ من أوّل اللمس', RULE, "phase = 'pulling'; t0 = w.now();", "phase = 'pulling';", ['linger'], ['long', 'soon']],
    ['ويحكم قبل أوانه', RULE, 'decide: 10,', 'decide: 6,', ['judge'], ['long']],
    ['ويتأخّر حكمُه', RULE, 'decide: 10,', 'decide: 20,', ['judge'], ['long']],
    ['والنافذةُ في منتصف السحب لا تُسأل', RULE, 'if (!w.free()) { leave(); return false; }', '', ['over'], ['long']],
    ['ولا حين يُترك الإصبع', RULE, 'look().ready && w.free();', 'look().ready;', ['over'], ['long']],
    ['والكتابةُ تُسحب منها الصفحة', SCREEN, 'textarea, ', '', ['owns'], ['long']],
    ['والمِزلاجُ كذلك', SCREEN, 'input[type="range"], ', '', ['owns'], ['long']],
    ['وما قيل عنه «لا يُسحب»', SCREEN, ', [data-no-pull]', '', ['owns'], ['long']],
    ['ويُطلب منعُ ما لا يُمنع', SCREEN, ' && e.cancelable) e.preventDefault();', ') e.preventDefault();', ['native'], ['long']],
    ['وما لا يُمنع يُسقط السحبة', SCREEN, 'if (t && pull.move(', 'if (!e.cancelable) pull.cancel(); if (t && pull.move(', ['native'], ['long']],
    ['ونهايةُ لمسةٍ حُذف ما تحتها تضيع (كما كانت)', SCREEN, "e.target?.addEventListener('touchend', onEnd, ONCE); e.target?.addEventListener('touchcancel', onCancel, ONCE);", '', ['vanished'], ['long']],
    ['والمنعُ على `body` وحده', STYLE, '\nhtml { overscroll-behavior-y: none; }', '\nbody { overscroll-behavior-y: none; }', ['bounce'], ['long']],
    ['وآيفون خارجه (كما كان)', STYLE, '\nhtml { overscroll-behavior-y: none; }', '\n@supports not (-webkit-touch-callout: none) {\n  html { overscroll-behavior-y: none; }\n}', ['bounce'], ['long']],
    ['نافذةٌ مفتوحةٌ لا تمنع', SCREEN, '!busy.current && !overlayOpen() && atTop()', '!busy.current && atTop()', ['over'], ['long', 'busy']],
    ['التحديثُ الجاري لا يمنع ثانياً', SCREEN, 'free: () => !busy.current && ', 'free: () => ', ['busy'], ['over', 'strip']],
    ['الجوابُ لا يُنتظر', SCREEN, 'await Promise.race([Promise.all([done, pause(SPIN_MIN_MS)]), pause(SPIN_MAX_MS)]);', 'await pause(SPIN_MIN_MS);', ['long', 'dead'], ['fast']],
    ['والدائرةُ تختفي مع الجواب الفوريّ', SCREEN, 'Promise.all([done, pause(SPIN_MIN_MS)])', 'done', ['fast'], ['long', 'dead']],
    ['وتدور إلى الأبد', SCREEN, 'await Promise.race([Promise.all([done, pause(SPIN_MIN_MS)]), pause(SPIN_MAX_MS)]);', 'await Promise.all([done, pause(SPIN_MIN_MS)]);', ['dead'], ['long', 'fast']],
    ['الخريطةُ تُسحب منها الصفحة', SCREEN, "if (el?.closest('.leaflet-container, input[type=\"range\"], textarea, [data-no-pull]')) return true;", '', ['owns'], ['long', 'strip']],
    ['والقائمةُ التي نُزل فيها', SCREEN, 'if (tall && el.scrollTop > 0 && /auto|scroll/.test(css.overflowY)) return true;', '', ['owns'], ['long', 'strip']],
    ['وحالةٌ تُكتب مع كلّ حركة', SCREEN, 'if (!el) return;', 'if (!el) return;\n            setRefreshing((r) => !r);', ['still'], ['strip', 'small']],
    ['غلافٌ يعود حول الصفحة', SCREEN, '            {children}\n', '            <div>{children}</div>\n', ['still'], ['long', 'words']],
    ['لا يُفكّ المستمعُ عند المغادرة', SCREEN, "            window.removeEventListener('scroll', follow);\n            document.removeEventListener('touchmove', onMove);", "            window.removeEventListener('scroll', follow);", ['gone'], ['long']],
    ['الحركةُ مستمعٌ لا يَمنع', SCREEN, "document.addEventListener('touchmove', onMove, { passive: false });", "document.addEventListener('touchmove', onMove, { passive: true });", ['kind'], ['long']],
    ['والإنجليزيُّ يسمع العربيّة', SCREEN, "(isRTL ? 'جارٍ تحديث الصفحة' : 'Refreshing the page')", "'جارٍ تحديث الصفحة'", ['words'], ['long']],
];

if (require.main === module) suite('السحبُ للتحديث لا يُعطّل ما تحت الإصبع', CASES, BREAKS);
module.exports = { CASES };
