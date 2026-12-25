#!/usr/bin/env node
'use strict';
/**
 * test-store-hours.js — ساعاتُ عمل المتجر: ٢٤ ساعة، وما بعد منتصف الليل، ومن لم يضبطها (v17.44).
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر: «لا تفرض ساعات عمل المحلات قد تكون بعض المحلات تعمل ٢٤ ساعه».
 *
 *  ① حالُ المتجر هنا حالُه في القاعدة: حالاتُ هجرة v17.42 نفسِها، ثمّ أسابيعُ عشوائيّةٌ أمام عدٍّ دقيقةً دقيقة.
 *  ② وما يُحرَّر يُحفظ ثمّ يُقرأ كما كُتب، وما لا يصحّ يُرفض بسببه ويومه.
 *     وآخرُ اليوم يُكتب 23:59 لا 24:00: التطبيقُ المثبَّت قبل v17.44 يعرض 24:00 «12:00 م».
 *  ③ وما يقرؤه الناس بلغتين: الواحدةُ فجراً من ليلة أمس، ولا وقتَ في صندوقٍ من اليسار إلى اليمين.
 *  ④ والمحرّر: من لم يختر لا يُختار له، وما لم يُقرأ بعد لا يُكتب فوقه، ويومٌ لم يُمسّ لا يُكتب فوقه.
 *     والمسارُ المرشد لا يعدّ الساعاتِ خطوةً ناقصة.
 *  ⑤ والبوتان: يومٌ واحدٌ لا يُغلق الستّة ولا يمحو جدولاً موقوفاً، وقراءةٌ تعذّرت لا يُكتب فوقها ولا تُعرض «بلا ساعات».
 *  🔨 وكلُّ قاعدةٍ تُكسر فيسقط فحصُها.
 */
process.exitCode = 1;

const path = require('path');
const Module = require('module');
const { ROOT, read, makeLoader, live } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
const { walk } = require('./lib/walk');
const { withLang } = require('../server/lib/i18n');

const SHARED = 'shared/storeHours.js';
const BOTS = 'server/lib/hours.js';
const WORDS = 'src/utils/workingHours.ts';
const EDITOR = 'src/components/WorkingHoursEditor.tsx';
const CARDS = 'src/components/DealHours.tsx';
const SETUP = 'src/components/seller/SetupPath.tsx';
const MIGRATION = 'supabase/migrations/v17_42_stored_values_checked.sql';
const AR = /[\u0600-\u06FF]/;

let passed = 0;
let failed = 0;
const check = (name, ok, detail) => {
    if (ok) passed++; else failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};
const breakOf = makeBreakOf(check);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** ملفُّ `.js` بنصٍّ آخر في مكانه نفسِه: استيراداتُه كما هي. */
const jsModule = (rel, text) => {
    const m = { exports: {} };
    new Function('exports', 'require', 'module', text)(m.exports, Module.createRequire(path.join(ROOT, rel)), m);
    return m.exports;
};

const ALL_DAY = [['00:00', '23:59']];
const everyDay = (shifts) => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, shifts]));
const on = (days) => ({ enabled: true, days });
/** الأحد ٤ م – ٢ ص، والإثنين ٩ ص – ١٠ م. */
const NIGHT = { 0: [['16:00', '23:59']], 1: [['00:00', '02:00'], ['09:00', '22:00']], 2: [], 3: [], 4: [], 5: [], 6: [] };
const hours = (from, to) => ({ mode: 'hours', periods: [{ from, to }] });
const CLOSED = { mode: 'closed', periods: [] };
const WHOLE = { mode: 'all', periods: [] };

// ═══ ①② الحساب ═══
/** أسبوعٌ بالدقائق، بلا شيءٍ من الوحدة المختبَرة. */
const minutesOf = (days) => {
    const week = new Uint8Array(7 * 1440);
    const at = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    for (let d = 0; d < 7; d++) {
        for (const [a, b] of days[d] || []) week.fill(1, d * 1440 + at(a), d * 1440 + (b === '23:59' ? 1440 : at(b)));
    }
    return week;
};
/** بذرةٌ ثابتة: ما يسقط اليومَ يسقط غداً بالحالة نفسِها. */
const dice = (seed) => (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const randomWeek = (rnd) => {
    const days = {};
    for (let d = 0; d < 7; d++) {
        const kind = rnd(8);
        if (kind === 0) continue;                                                   // يومٌ لم يُكتب
        if (kind < 3) { days[d] = kind === 1 ? null : [['00:00', rnd(2) ? '24:00' : '23:59']]; continue; }
        const step = [1, 15, 30, 60][rnd(4)];
        const cuts = new Set();
        for (const n = rnd(4) * 2; cuts.size < n;) cuts.add(rnd(1440 / step + 1) * step);
        const sorted = [...cuts].sort((a, b) => a - b);
        days[d] = [];
        for (let i = 0; i < sorted.length; i += 2) days[d].push([clock(sorted[i]), clock(sorted[i + 1])]);
        if (rnd(3) === 0) days[d].reverse();
    }
    return days;
};
const WEEKS = (() => { const rnd = dice(7); return Array.from({ length: 400 }, () => ({ days: randomWeek(rnd), at: Array.from({ length: 6 }, () => rnd(7 * 1440)) })); })();
/** الجوابُ بالعدّ: مفتوحٌ أم لا، وبعد كم دقيقةٍ ينقلب — ولا موعدَ لمن لا ينقلب أبداً. */
const counted = (week, at) => {
    let n = 1;
    while (n < week.length && week[(at + n) % week.length] === week[at]) n++;
    const flips = n < week.length ? n : undefined;
    return week[at] ? { configured: true, open: true, closesInMin: flips } : { configured: true, open: false, opensInMin: flips };
};
/**
 * أسابيعُ كما يكتبها إنسان: بدايةٌ عند ربعٍ ونهايةٌ عند نصفٍ أو منتصف الليل، فلا تلتقي نهايةٌ ببداية
 * — وحيث تلتقيان («إلى ١٢ ص» وغدٌ يبدأ ١٢ ص) تُقرأ ليلةً واحدة: الدقائقُ نفسُها بصورةٍ أخرى.
 */
const VIEWS = (() => {
    const rnd = dice(11);
    const day = () => {
        const kind = rnd(6);
        if (kind < 2) return kind ? CLOSED : WHOLE;
        const from = 15 + rnd(47) * 30;
        const to = rnd(48) * 30;
        if (kind < 5 || to <= from) return hours(clock(from), clock(to));
        const again = to + 15 + rnd(4) * 30;
        return again >= 1440 ? hours(clock(from), clock(to)) : { mode: 'hours', periods: [{ from: clock(from), to: clock(to) }, { from: clock(again), to: clock(rnd(48) * 30) }] };
    };
    return Array.from({ length: 3000 }, () => [0, 1, 2, 3, 4, 5, 6].map(day));
})();
/** دقائقُ ما كُتب في المحرّر، بلا شيءٍ من الوحدة المختبَرة: نهايةٌ لا تتجاوز بدايتها في اليوم التالي. */
const minutesOfView = (view) => {
    const week = new Uint8Array(7 * 1440);
    const at = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    view.forEach(({ mode, periods }, d) => {
        const shifts = mode === 'all' ? [[0, 1440]] : periods.map((p) => [at(p.from), at(p.to) > at(p.from) ? at(p.to) : at(p.to) + 1440]);
        for (const [a, b] of shifts) for (let m = a; m < b; m++) week[(d * 1440 + m) % week.length] = 1;
    });
    return week;
};
const MIGRATION_CASES = [...read(MIGRATION).matchAll(/^\s*\('([^']+)',\s*(NULL|'[^']*'),\s*(\d+),\s*'([^']*)'\),?$/gm)];

function calculation(src) {
    const H = jsModule(SHARED, src);
    const say = (s) => [s.open ? 't' : 'f', s.closesInMin ?? '', s.opensInMin ?? '', s.configured ? 't' : 'f'].join();
    const refusal = (days) => { const f = H.foldView([0, 1, 2, 3, 4, 5, 6].map((d) => days[d] || CLOSED)); return `${f.error}@${f.day}`; };
    const typed = (text) => { const p = H.parseDayText(text); return p.error || (p.mode === 'all' ? 'all' : p.periods.map((x) => `${x.from}>${x.to}`).join(' ')); };
    const monday1am = { dow: 1, min: 60 };
    const damaged = [{ 0: [['', '22:00']] }, { 0: 'x' }, { 0: [['09:00']] }, { 0: [null] }, { 0: [['22:00', '09:00']] }, { 0: [['09:00', '25:00']] }, 'x', null, []];
    return {
        migration: MIGRATION_CASES.length === 14
            && MIGRATION_CASES.every(([, , wh, min, want]) => say(H.hoursStatus(wh === 'NULL' ? null : JSON.parse(wh.slice(1, -1)), { dow: 0, min: Number(min) })) === want),
        random: WEEKS.every(({ days, at }) => {
            const week = minutesOf(days);
            return at.every((m) => same(H.hoursStatus(on(days), { dow: Math.floor(m / 1440), min: m % 1440 }), counted(week, m)));
        }),
        // وفترتان تلتقيان عند منتصف الليل ولا تُكتبان ليلةً («8:00 ص – 9:00 ص» تُقرأ ساعةً واحدة) في أوّلها
        round: [{ days: { 0: [['08:00', '24:00']], 1: [['00:00', '09:00']] } }, ...WEEKS].every(({ days }) => {
            const back = H.foldView(H.viewOf(days));
            return !back.error && H.hasHours(on(back.days)) && Buffer.compare(minutesOf(back.days), minutesOf(days)) === 0;
        }),
        kept: (() => {
            const taken = VIEWS.map((view) => [view, H.foldView(view)]).filter(([, f]) => !f.error);
            const beforeWhole = taken.filter(([view]) => view.some((d, i) => d.mode === 'hours' && d.periods.some((p) => p.to < p.from && p.to !== '00:00') && view[(i + 1) % 7].mode === 'all'));
            return taken.length > 1000 && beforeWhole.length > 300
                && taken.every(([view, f]) => same(H.viewOf(f.days), view) && Buffer.compare(minutesOf(f.days), minutesOfView(view)) === 0);
        })(),
        endOfDay: [...WEEKS.map(({ days }) => H.viewOf(days)), ...VIEWS, [hours('23:59', '00:00'), hours('23:59', '02:00'), ...Array(5).fill(WHOLE)]].every((view) => {
            const f = H.foldView(view);
            return f.error || (!JSON.stringify(f.days).includes('24:') && Buffer.compare(minutesOf(f.days), minutesOfView(view)) === 0);
        }) && same(H.viewOf(everyDay([['00:00', '24:00']])), Array(7).fill(WHOLE)) && same(H.viewOf({ 0: [['16:00', '24:00']] })[0], hours('16:00', '00:00')),
        night: same(H.foldView([hours('16:00', '02:00'), hours('09:00', '22:00'), CLOSED, CLOSED, CLOSED, CLOSED, CLOSED]).days, NIGHT)
            && same(H.foldView([CLOSED, CLOSED, CLOSED, CLOSED, CLOSED, CLOSED, hours('18:00', '03:00')]).days, { 0: [['00:00', '03:00']], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [['18:00', '23:59']] })
            && same(H.foldView([hours('16:00', '00:00'), ...Array(6).fill(CLOSED)]).days[0], [['16:00', '23:59']]),
        refusals: same([
            refusal({ 2: hours('', '22:00') }), refusal({ 2: hours('09:00', '') }), refusal({ 3: hours('09:00', '09:00') }),
            refusal({ 4: { mode: 'hours', periods: [{ from: '22:00', to: '02:00' }, { from: '23:00', to: '23:30' }] } }),
            refusal({ 5: { mode: 'hours', periods: [{ from: '09:00', to: '17:00' }, { from: '16:00', to: '23:00' }] } }),
            refusal({ 6: hours('16:00', '10:00'), 0: hours('09:00', '22:00') }),
        ], ['empty@2', 'empty@2', 'same@3', 'order@4', 'overlap@5', 'night@6'])
            && !H.foldView([hours('16:00', '10:00'), WHOLE, ...Array(5).fill(CLOSED)]).error,
        shown: same(H.viewOf(NIGHT).slice(0, 3), [hours('16:00', '02:00'), hours('09:00', '22:00'), CLOSED])
            && H.weekView(on(NIGHT), monday1am).today === 0 && H.weekView(on(NIGHT), { dow: 1, min: 120 }).today === 1
            && H.viewOf(everyDay(ALL_DAY)).every((d) => d.mode === 'all') && H.viewOf(everyDay([['00:00', '24:00']])).every((d) => d.mode === 'all')
            // وفجرُ يومٍ مفتوحٍ كلِّه يومُه هو، ولو امتدّت إليه ليلةُ أمس
            && H.weekView(on(H.foldView([hours('16:00', '02:00'), WHOLE, ...Array(5).fill(CLOSED)]).days), monday1am).today === 1,
        damaged: damaged.every((days) => same(H.hoursStatus(on(days), monday1am), { configured: false, open: true }) && H.weekView(on(days), monday1am) === null)
            && same(H.viewOf({ 0: [['', '22:00']], 1: [['09:00', '24:00']] }).slice(0, 2), [hours('', '22:00'), hours('09:00', '00:00')])
            && H.viewOf('x').every((d) => d.mode === 'closed'),
        riyadh: same(H.riyadhNow(new Date('2027-01-02T21:30:00Z')), { dow: 0, min: 30 }) && same(H.riyadhNow(new Date('2027-07-04T20:59:00Z')), { dow: 0, min: 1439 }),
        typed: same(['09:00 22:00', '08:30-12:30, 16:00-02:00', '٠٩:٠٠ ٢٢:٠٠', '16:00 24:00', 'من 09:00 إلى 22:00', 'from 9:00 to 22:00', '08:30 12:30 و16:00 23:00', '24 ساعة', '24/7', 'على مدار الساعة', 'Open 24 hours'].map(typed),
            ['09:00>22:00', '08:30>12:30 16:00>02:00', '09:00>22:00', '16:00>00:00', '09:00>22:00', '09:00>22:00', '08:30>12:30 16:00>23:00', 'all', 'all', 'all', 'all']),
        unread: ['9:00 ص – 10:00 م', '9:00am 5:00pm', 'الجمعة 16:00 23:00', '09:00 22:00 ما عدا الجمعة', '24', 'مغلق', '09:00', '09:00 25:00', '9 ص 10 م', '09:00 22:00 23:00', ''].every((x) => typed(x) === 'format'),
    };
}

// ═══ ③ ما يقرؤه الناس ═══
/** لحظةٌ من أسبوع ٣ يناير ٢٠٢٧ (أحدٌ) بتوقيت الرياض. */
const moment = (day, h, m = 0) => new Date(Date.UTC(2027, 0, 3 + day, h - 3, m));

function words(src) {
    const W = makeLoader({ patched: { [WORDS]: src } })(WORDS);
    const both = (f) => [f(true), f(false)];
    const whole = on(everyDay(ALL_DAY));
    const rows = (at) => W.weekHoursLines(on(NIGHT), true, at).map((r) => `${r.today ? '★' : ''}${r.day}: ${r.label}`).slice(0, 3);
    return {
        always: same(both((ar) => W.statusPill(whole, ar, moment(2, 23, 30))), [{ tone: 'open', text: 'مفتوح على مدار الساعة' }, { tone: 'open', text: 'Open 24 hours' }])
            && same(both((ar) => W.todayHoursLabel(whole, ar, moment(2, 23, 30))), ['على مدار الساعة', 'Open 24 hours'])
            && same(W.statusPill(on(everyDay([['00:00', '23:59']])), true, moment(2, 23, 59)).text, 'مفتوح على مدار الساعة'),
        tail: same(both((ar) => W.todayHoursLabel(on(NIGHT), ar, moment(1, 1))), ['4:00 م – 2:00 ص', '4:00 PM – 2:00 AM'])
            && same(rows(moment(1, 1)), ['★الأحد: 4:00 م – 2:00 ص', 'الإثنين: 9:00 ص – 10:00 م', 'الثلاثاء: مغلق'])
            && same(rows(moment(1, 2)), ['الأحد: 4:00 م – 2:00 ص', '★الإثنين: 9:00 ص – 10:00 م', 'الثلاثاء: مغلق'])
            && W.statusPill(on(NIGHT), true, moment(1, 1, 20)).tone === 'soon' && W.statusPill(on(NIGHT), true, moment(0, 23)).tone === 'open',
        none: W.statusPill(null).tone === 'none' && W.todayHoursLabel(undefined) === '' && same(W.weekHoursLines({ enabled: false, days: NIGHT }), [])
            && W.statusPill(on({ 0: [['', '22:00']] })).tone === 'none',
        midnight: W.fmtClock('24:00') === '12:00 ص' && W.fmtClock('00:00', false) === '12:00 AM' && W.fmtClock('12:00') === '12:00 م',
        after: same([1, 2, 5, 60, 62, 120, 121, 180].map((n) => W.fmtDuration(n)), ['دقيقة واحدة', 'دقيقتين', '5 دقائق', 'ساعة واحدة', 'ساعة واحدة ودقيقتين', 'ساعتين', 'ساعتين ودقيقة واحدة', '3 ساعات'])
            && W.statusPill(on({ 2: [['09:00', '22:00']] }), true, moment(2, 7)).text.includes('ساعتين') && W.fmtDuration(125, false) === '2h 5m',
    };
}

/** وقتٌ يُكتب في صندوقٍ `direction: 'ltr'` يُقرأ معكوساً بالعربيّة: «7:00 ص – 10:00 م» ⇒ «ص – 10:00 م 7:00». */
const TIME_TEXT = /HoursLabel\(|weekHoursLines\(|fmtClock\(|windowsLabel\(|\b(?:w|win|dealWin)\.label\b/;
const reversedTimes = (src) => [...src.matchAll(/direction:\s*'ltr'[^\n]*?>([^\n]*?)<\//g)].filter((m) => TIME_TEXT.test(m[1])).length;

function cards(src) {
    const { ShopHoursCard, DealWindowNote } = makeLoader({ patched: { [CARDS]: src } })(CARDS);
    const draw = (C, props) => live(C, props);
    const ltr = (ui) => ui.all((e) => (e.props.style || {}).direction === 'ltr' || e.props.dir === 'ltr').length;
    const note = (isRTL) => draw(DealWindowNote, { win: { gated: true, open: true, label: isRTL ? '9:00 ص – 2:00 م' : '9:00 AM – 2:00 PM', note: '' }, isRTL });
    const store = (shopWH, isRTL = true) => draw(ShopHoursCard, { shopWH, isRTL, whenAlways: true });
    return {
        direction: ltr(store(on(NIGHT))) === 0 && ltr(note(true)) === 0 && reversedTimes(src) === 0,
        open: store(null).text().includes('متاح على مدار الساعة') && store(null).text().includes('لم يحدّد المتجر ساعات عمل')
            && store({ enabled: false, days: {} }).text().includes('يُحجز في أيّ وقت') && !store({ enabled: false, days: {} }).text().includes('لم يحدّد')
            && store(on({ 0: 'x' })).text().includes('متاح على مدار الساعة') && draw(ShopHoursCard, { shopWH: null, isRTL: true }).text() === '',
        week: ['الأحد', '4:00 م – 2:00 ص', 'مغلق'].every((x) => store(on(NIGHT)).text().includes(x)),
        english: [store(null, false), store({ enabled: false, days: {} }, false), store(on(NIGHT), false), note(false)].every((ui) => ui.text() !== '' && !AR.test(ui.text())),
    };
}

// ═══ ④ المحرّر ═══
async function editor(src) {
    const Editor = makeLoader({ patched: { [EDITOR]: src } })(EDITOR).default;
    const shop = (value, isRTL = true) => {
        const saved = [];
        const folds = [];
        const props = { value, isRTL, onFold: () => folds.push(saved.length), onSave: (wh) => { saved.push(wh); return Promise.resolve(true); } };
        const ui = live(Editor, props);
        const boxes = () => ui.all((e) => e.type === 'input');
        return {
            ui, saved, folds, boxes,
            /** ما يصل المحرّرَ من فوقه وهو مفتوح: ساعاتٌ حُفظت من جهازٍ آخر، أو لغةٌ بُدّلت. */
            given: (next) => { Object.assign(props, next); ui.draw(); },
            text: () => ui.text(),
            pick: (label, day = 0) => { ui.buttons(label)[day].props.onClick(); ui.draw(); },
            type: (i, value2) => { boxes()[i].props.onChange({ target: { value: value2 } }); ui.draw(); },
            save: () => ui.press(isRTL ? 'حفظ وتصغير' : 'Save'),
        };
    };
    /** من لم يُجب بعد، وقد اختار «ساعات لكلّ يوم». */
    const days = (isRTL) => { const s = shop(null, isRTL); s.pick(isRTL === false ? 'Hours for each day' : 'ساعات لكلّ يوم'); return s; };
    const NINE = [['09:00', '22:00']];

    const first = shop(null);
    const early = shop(undefined);
    const always = shop(null); always.pick('مفتوح دائماً'); await always.save();
    const friday = days(); friday.pick('٢٤ ساعة', 5); await friday.save();
    const late = days(); late.type(1, '02:00'); const lateNote = late.text(); late.type(1, '00:00'); const midnightNote = late.text();
    late.type(1, '02:00'); await late.save();
    const back = shop(on(NIGHT)); back.pick('تعديل'); back.pick('مفتوح دائماً'); await back.save();
    const folded = shop(on(everyDay(NINE))); const before = folded.text(); folded.pick('تعديل'); folded.type(1, '23:30'); folded.pick('انسخ لكلّ الأيام'); folded.pick('▲ تصغير'); const after = folded.text();
    /** الفترةُ الثانية كما تُقترح، ثمّ تُحذف. */
    const suggested = (s) => { s.pick('فترة ثانية'); const at = s.boxes().slice(2, 4).map((e) => e.props.value); s.pick('🗑'); return at; };
    const second = days(); const crowded = suggested(second);
    second.type(1, '12:00'); const roomy = suggested(second);
    second.type(0, '16:00'); second.type(1, '02:00'); const afterNight = suggested(second);
    // جهازان: فُتح المحرّرُ هنا، وحُفظ الثلاثاءُ من هناك، ثمّ عُدّل الأحدُ هنا وحُفظ
    const meanwhile = shop(on(everyDay(NINE))); meanwhile.pick('تعديل'); meanwhile.type(1, '23:30');
    meanwhile.given({ value: on({ ...everyDay(NINE), 2: [] }) }); await meanwhile.save();
    const elsewhere = shop(on(everyDay(NINE))); elsewhere.pick('تعديل'); elsewhere.type(1, '23:30'); elsewhere.type(1, '22:00'); elsewhere.pick('▲ تصغير');
    elsewhere.given({ value: on({ ...everyDay(NINE), 2: [] }) });
    const translated = days(); translated.type(1, ''); await translated.save(); const arabic = translated.text(); translated.given({ isRTL: false });
    const spoken = (isRTL) => {
        const s = days(isRTL); s.type(1, '12:00'); s.pick(isRTL ? 'فترة ثانية' : 'Second period');
        const inDays = s.ui.all((e) => (e.type === 'input' || e.type === 'button') && e.props['aria-pressed'] === undefined && e.props['aria-label']);
        return inDays.map((e) => [e.props['aria-label'], e.type === 'button' ? live(() => e).lines()[0].replace(/^[^\p{L}]+/u, '') : '']);
    };
    const copied = days(); copied.pick('مغلق', 0); copied.pick('٢٤ ساعة', 1); copied.pick('انسخ لكلّ الأيام'); await copied.save();

    /** ما كُتب ⇐ الجملةُ التي مُنع بها الحفظ. */
    const refused = async (write, isRTL = true) => {
        const s = days(isRTL); write(s); await s.save();
        const alert = s.ui.all((e) => e.props.role === 'alert')[0];
        return s.saved.length === 0 && alert ? live(() => alert).text() : '';
    };
    const wrong = [
        [(s) => s.type(1, ''), 'اكتب وقت البداية', 'enter a start'],
        [(s) => s.type(1, '09:00'), 'وقتٌ واحد', 'the same time'],
        [(s) => { s.type(1, '12:00'); s.pick(s.ui.buttons('فترة ثانية').length ? 'فترة ثانية' : 'Second period'); s.type(2, '11:00'); }, 'بعد نهاية الأولى', 'after the first ends'],
        [(s) => { s.type(1, '02:00'); s.pick(s.ui.buttons('فترة ثانية').length ? 'فترة ثانية' : 'Second period'); s.type(2, '10:00'); s.type(3, '11:00'); }, 'تنتهي قبل بدايتها', 'ends before it starts'],
        [(s) => { s.type(0, '16:00'); s.type(1, '10:00'); }, 'بعد فتح يوم الإثنين', 'past the time Monday opens'],
    ];
    const said = [];
    for (const [write, ar, en] of wrong) {
        const [a, e] = [await refused(write), await refused(write, false)];
        said.push(a.includes('الأحد') && a.includes(ar) && e.includes('Sunday') && e.includes(en) && !AR.test(e));
    }
    const english = [shop(null, false), shop(undefined, false), days(false), shop(on(NIGHT), false), shop({ enabled: false, days: {} }, false)];
    english[2].type(1, '02:00');
    return {
        asks: first.boxes().length === 0 && same(first.ui.all((e) => e.type === 'button').map((b) => b.props['aria-pressed']), [false, false]) && !first.text().includes('حفظ'),
        waits: early.text().includes('جارٍ التحميل') && early.ui.all((e) => e.type === 'button' || e.type === 'input').length === 0,
        always: same(always.saved, [{ enabled: false, days: {} }]),
        allDay: same(friday.saved, [on({ ...everyDay(NINE), 5: ALL_DAY })]) && same(copied.saved, [on(everyDay(ALL_DAY))]),
        night: lateNote.includes('🌙 يغلق في اليوم التالي: الإثنين 2:00 ص') && midnightNote.includes('🌙 يغلق منتصف الليل')
            && same(late.saved, [on({ ...everyDay(NINE), 0: [['09:00', '23:59']], 1: [['00:00', '02:00'], ['09:00', '22:00']] })]),
        keeps: same(back.saved, [{ enabled: false, days: NIGHT }]),
        elsewhere: same(meanwhile.saved, [on({ ...everyDay(NINE), 0: [['09:00', '23:30']], 2: [] })]) && !elsewhere.text().includes('لم يُحفظ'),
        folded: before.includes('9:00 ص – 10:00 م') && !before.includes('لم يُحفظ') && after.includes('9:00 ص – 10:00 م') && !after.includes('11:30') && after.includes('لم يُحفظ'),
        returns: same(folded.folds, [0]) && same(late.folds, [1]) && same(first.folds, []),
        second: same(crowded, ['', '']) && same(roomy, ['16:00', '23:00']) && same(afterNight, ['', '']),
        refused: said.length === 5 && said.every(Boolean),
        translated: arabic.includes('يوم الأحد: اكتب وقت البداية') && translated.text().includes('Sunday: enter a start') && !AR.test(translated.text()),
        spoken: [true, false].every((ar) => {
            const names = spoken(ar);
            return names.length === 7 * 2 + 2 + 1 + 6 + 7 && new Set(names.map(([n]) => n)).size === names.length
                && names.every(([n, seen]) => (ar ? ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']).some((d) => n.includes(d)) && n.includes(seen) && (ar || !AR.test(n)));
        }),
        english: english.every((s) => s.text() !== '' && !AR.test(s.text())),
    };
}

/** المسارُ المرشد في لوحة التاجر — والخادمُ يقول ما بقي. */
async function setup(src) {
    const DONE = { pay_declared: true, profile_set: true, hours_set: true, refund_set: true, vat_answered: true, has_live_deal: true, bio_set: true, avatar_set: true };
    const path = async (gaps, isRTL = true) => {
        const load = makeLoader({
            patched: { [SETUP]: src },
            stubs: { 'services/supabaseClient': { supabase: { rpc: () => Promise.resolve({ data: { ...DONE, ...gaps }, error: null }) } } },
            globals: { localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, window: { addEventListener() {}, removeEventListener() {} } },
        });
        const ui = live(load(SETUP).default, { userId: 'u1', isRTL, onGo() {} });
        await ui.settle();
        return { text: ui.text(), bar: (ui.all((e) => e.props.role === 'progressbar')[0] || { props: {} }).props };
    };
    const noHours = await path({ hours_set: false });
    const two = await path({ hours_set: false, has_live_deal: false });
    const [ar, en] = [await path({ hours_set: false, vat_answered: false, has_live_deal: false }), await path({ hours_set: false, vat_answered: false }, false)];
    const half = await path({ avatar_set: false, profile_set: false });
    return {
        optional: noHours.text === '' && two.text.includes('أنجزتَ 4 من 5') && same([two.bar['aria-valuenow'], two.bar['aria-valuemax']], [4, 5]),
        offered: ar.text.includes('حدّد ساعات العمل (اختياري)') && en.text.includes('Set your opening hours (optional)') && en.text.includes('4 of 5 done') && !AR.test(en.text)
            && ar.text.includes('\n5\n') && !ar.text.includes('\n6\n'),
        half: half.text.includes('ينقصك الشعار وحده') && /\]\), \[isRTL, halves\]\);/.test(src),
    };
}

// ═══ ⑤ البوتان ═══
async function bots(src) {
    const B = jsModule(BOTS, src);
    const WHO = { p_telegram_id: 7 };
    /** خادمٌ يجيب بهذين، ويُحفظ ما نودي به. */
    const run = async (change, readBack, writeBack = { success: true }) => {
        const calls = [];
        const out = await B.changeHours((name, args) => { calls.push([name, args]); return Promise.resolve(name === 'bot_get_store_hours' ? readBack : writeBack); }, WHO, change);
        return { out, wrote: calls.filter(([n]) => n === 'bot_set_store_hours').map(([, a]) => a) };
    };
    const stored = (wh) => ({ success: true, working_hours: wh });
    const tuesday = (wh) => B.setHours(wh, '09:00 22:00', 2);
    const lost = [await run(tuesday, null), await run(tuesday, { success: false })];
    const done = await run(tuesday, stored(on(NIGHT)));
    const shut = [await run(tuesday, stored(null), null), await run(tuesday, stored(null), { success: false })];
    const bad = [['4:30', undefined], ['09:00 09:00', undefined], ['08:00 12:00 11:00 20:00', undefined], ['22:00 02:00 05:00 06:00', undefined], ['16:00 10:00', 0]];
    const refusals = (l) => withLang(l, () => bad.map(([text, day]) => B.setHours(on(everyDay([['09:00', '22:00']])), text, day).error || ''));
    const W = makeLoader()(WORDS);
    const flat = (s) => s.replace(/\s+/g, ' ');
    const byBot = (l, wh) => withLang(l, () => B.weekLines(wh)).map(flat);
    const bySite = (ar, wh) => W.weekHoursLines(wh, ar).map((r) => flat(`${r.day}${r.today ? (ar ? ' (اليوم)' : ' (today)') : ''}: ${r.label}`));
    const labelOnly = (x) => x.slice(x.indexOf(': '));
    /** شاشةُ الساعات في البوتين كما يجيب عنها الخادم. */
    const screen = (readBack) => withLang('ar', () => B.hoursScreen(() => Promise.resolve(readBack), WHO));
    const seen = [await screen(stored(on(NIGHT))), await screen(stored({ enabled: false, days: NIGHT })), await screen(stored(null)), await screen(null), await screen({ success: false })];
    return {
        oneDay: same(tuesday(null).hours, on({ ...everyDay(ALL_DAY), 2: [['09:00', '22:00']] })) && same(tuesday(on({ 0: 'x' })).hours.days[5], ALL_DAY),
        monday: same(B.setHours(on(NIGHT), null, 1).hours.days, { ...NIGHT, 1: [['00:00', '02:00']] }),
        paused: same(tuesday({ enabled: false, days: NIGHT }).hours, on({ ...NIGHT, 2: [['09:00', '22:00']] })) && same(tuesday({ enabled: false, days: {} }).hours.days[5], ALL_DAY),
        screen: same(seen.map((x) => x && [x.lines.length, x.enabled, x.canRestore]), [[7, true, false], [0, false, true], [0, false, false], null, null]),
        unread: lost.every((r) => r.out.failed === true && r.wrote.length === 0),
        written: same(done.wrote, [{ p_telegram_id: 7, p_hours: on({ ...NIGHT, 2: [['09:00', '22:00']] }) }]) && !done.out.failed && !done.out.error,
        unsaved: shut.every((r) => r.out.failed === true && r.wrote.length === 1),
        restore: same(B.hoursBack({ enabled: false, days: NIGHT }), { hours: on(NIGHT) })
            && [null, { enabled: false, days: {} }, { enabled: false, days: { 0: [['', '22:00']] } }].every((wh) => B.hoursBack(wh).failed)
            && same(B.hoursOff(on(NIGHT)).hours, { enabled: false, days: NIGHT }),
        said: refusals('ar').every((x) => AR.test(x)) && refusals('en').every((x) => x && !AR.test(x)) && new Set(refusals('ar')).size === 5
            && withLang('ar', () => B.setHours(null, '16:00 02:00').note).includes('2:00 ص') && B.setHours(null, '16:00 24:00').note === '',
        after: same(withLang('ar', () => [2, 62, 120, 180].map((n) => B.fmtMins(n))), ['دقيقتين', 'ساعة واحدة ودقيقتين', 'ساعتين', '3 ساعات']),
        lines: WEEKS.slice(0, 60).every(({ days }) => [['ar', true], ['en', false]].every(([l, ar]) => same(byBot(l, on(days)).map(labelOnly), bySite(ar, on(days)).map(labelOnly)))),
    };
}

const NAMES = {
    migration: `① الجوابُ هنا جوابُ القاعدة في حالات هجرة v17.42 نفسِها (${MIGRATION_CASES.length})`,
    random: '① و٢٤٠٠ لحظةٍ من ٤٠٠ أسبوعٍ عشوائيّ: كما يُعدّ دقيقةً دقيقة — مفتوحٌ أم لا، ومتى ينقلب',
    riyadh: '① واليومُ والدقيقةُ بتوقيت الرياض أيّاً كان توقيتُ الجهاز',
    damaged: '① وساعاتٌ لا تُقرأ لا تُغلق متجراً ولا توقف صفحة، وتظهر لصاحبها خانةً فارغة',
    round: '② وكلُّ أسبوعٍ يُعرض للتحرير ثمّ يُحفظ يبقى دقائقَه نفسَها، ويقبله الخادم',
    night: '② و«٤ م – ٢ ص» تُحفظ في يومين، وليلةُ السبت في الأحد، و«إلى ١٢ ص» إلى آخر اليوم',
    kept: '② وثلاثةُ آلاف أسبوعٍ كما يكتبها إنسان: ما قُبل منها يعود كما كُتب — ومنها ليلةٌ قبل يومٍ مفتوحٍ كلِّه',
    endOfDay: '② وآخرُ اليوم يُكتب 23:59 لا 24:00 (التطبيقُ المثبَّت يعرضها ظهراً)، ويُقرآن معاً',
    refusals: '② وما لا يصحّ يُرفض بسببه ويومه — ومن يفتح الغدَ كلَّه لا تُرفض ليلتُه',
    typed: '② وما يُكتب في المحادثة: فترةٌ أو فترتان، بأرقامٍ عربيّة، و«24 ساعة»',
    shown: '③ والليلةُ في يومها الذي بدأت فيه، و٢٤ ساعةً تُقال كذلك ولو كُتبت إلى 23:59',
    always: '③ متجرٌ لا يغلق: «مفتوح على مدار الساعة» بلا موعد إغلاق، بلغتين',
    tail: '③ والواحدةُ فجراً: «اليوم» ليلةُ أمس، وعند إغلاقها يصير اليومُ الجديد',
    none: '③ ومتجرٌ بلا ساعاتٍ لا شارةَ له ولا جدول',
    midnight: '③ ومنتصفُ الليل «12:00 ص» كُتب 00:00 أو 24:00، والظهرُ «12:00 م»',
    after: '③ و«بعد» تجرّ ما بعدها: «ساعتين» و«دقيقتين»',
    direction: '③ ولا وقتَ في صندوقٍ من اليسار إلى اليمين في بطاقتي الساعات',
    open: '③ وصفحةُ المتجر تقول «متاح على مدار الساعة» لمن لم يضبط، ولمن اختار «مفتوح دائماً»، ولمن تلفت ساعاتُه',
    week: '③ وجدولُ الأسبوع يقول الليلةَ في يومها',
    english: '③ والإنجليزيّةُ بلا حرفٍ عربيّ',
    asks: '④ من لم يُجب بعد: خياران بلا اختيارٍ مسبق، ولا ساعاتِ ولا زرَّ حفظ',
    waits: '④ وما لم يُقرأ بعد من حسابه: لا يُسأل عنه ولا يُكتب فوقه',
    keeps: '④ والعائدُ إلى «مفتوح دائماً» يبقى جدولُه محفوظاً',
    allDay: '④ ويومٌ «٢٤ ساعة»، ونسخُ يومٍ إلى كلّ الأيّام',
    elsewhere: '④ ويومٌ حُفظ من جهازٍ آخر والمحرّرُ مفتوحٌ يبقى كما حُفظ',
    folded: '④ والمطويّةُ تقول المحفوظَ لا ما في الحقول، وتقول إن بقي ما لم يُحفظ',
    returns: '④ وكلُّ طيٍّ — بحفظٍ أو بلا حفظ — يُعيد صاحبَه إلى البطاقة',
    second: '④ والفترةُ الثانية لا تُقترح قبل نهاية الأولى ولا بعد ليلةٍ تعبر منتصف الليل',
    refused: '④ وخمسةُ أسبابٍ تمنع الحفظ يُقال كلٌّ منها بيومه، بلغتين',
    translated: '④ وسببُ الرفض يتبع اللغةَ حين تُبدَّل',
    spoken: '④ ولكلّ خانةٍ وزرٍّ اسمٌ لا يتكرّر لقارئ الشاشة: يومُه وفترتُه، وفيه المكتوبُ على الزرّ',
    optional: '④ والمسارُ المرشد يكتمل بلا ساعات: خمسُ خطواتٍ لا ستّ',
    offered: '④ وتُعرض فيه الساعاتُ آخرَه «اختياريّةً» بلا رقم، بلغتين',
    half: '④ وتاجرٌ ينقصه شعارُه وحده يُقال له ذلك',
    oneDay: '⑤ متجرٌ بلا ساعاتٍ ضُبط له يومٌ واحد: الستّةُ الأخرى تبقى مفتوحة',
    monday: '⑤ وإغلاقُ الإثنين لا يقطع ليلةَ الأحد',
    paused: '⑤ ومن أوقف ساعاتِه ثمّ ضبط يوماً يعود جدولُه، ولا يُكتب فوقه إلّا ذلك اليوم',
    unread: '⑤ وقراءةٌ تعذّرت لا يُكتب فوقها',
    screen: '⑤ والشاشةُ تفرّق بين «بلا ساعات» و«موقوفة» و«تعذّرت القراءة»',
    written: '⑤ وما يُكتب هو الأسبوعُ كلُّه بهويّة صاحبه',
    unsaved: '⑤ وكتابةٌ رُفضت لا تُقال محفوظة',
    restore: '⑤ ولا يُستعاد إلّا جدولٌ يُقرأ وفيه يومٌ مفتوح',
    said: '⑤ وأسبابُ الرفض خمسةٌ بلغتين، ومن يغلق بعد منتصف الليل يُنبَّه إلى موعده',
    lines: '⑤ وجدولُ البوت هو جدولُ الموقع بلغتين',
};
/** اسمٌ واحدٌ لفحصين في موضعين: ما يُحفظ في المحرّر، وما يُكتب في المحادثة. */
const SHARED_NAMES = { unread: '② وما لا يُفهم منه يُرفض ولا يُهمَل: «9:00 ص»، و«الجمعة …»، و«24» وحدها' };
const BOT_NAMES = { after: '⑤ و«بعد» تجرّ ما بعدها: «ساعتين» و«دقيقتين»' };
const EDITOR_NAMES = { always: '④ و«مفتوح دائماً» تُحفظ بلا ساعات', night: '④ ونهايةٌ بعد منتصف الليل يقولها سطرٌ قبل الحفظ، ثمّ تُحفظ ليلةً', english: '④ والإنجليزيّةُ بلا حرفٍ عربيّ' };

async function main() {
    const SRC = Object.fromEntries([SHARED, WORDS, CARDS, EDITOR, SETUP, BOTS].map((f) => [f, read(f)]));
    const groups = [[calculation, SHARED, SHARED_NAMES], [words, WORDS], [cards, CARDS], [editor, EDITOR, EDITOR_NAMES], [setup, SETUP], [bots, BOTS, BOT_NAMES]];
    for (const [cases, file, names] of groups) {
        const got = await cases(SRC[file]);
        for (const [key, ok] of Object.entries(got)) check({ ...NAMES, ...names }[key] || key, ok === true);
    }

    // ═══ الوصل ═══
    const pages = walk(ROOT, ['src'], /\.tsx$/);
    const reversed = pages.filter((f) => reversedTimes(read(f)));
    check('③ ولا وقتَ في صندوقٍ من اليسار إلى اليمين في الموقع كلِّه', pages.length > 100 && reversed.length === 0, reversed.join(' · '));
    const writers = walk(ROOT, ['server'], /\.js$/).filter((f) => !f.includes('node_modules') && read(f).includes("'bot_set_store_hours'"));
    check('⑤ وبابُ الحفظ في البوتين واحد (`changeHours`)', same(writers, [BOTS]), writers.join(' · '));
    const readers = walk(ROOT, ['server'], /\.js$/).filter((f) => !f.includes('node_modules') && read(f).includes("'bot_get_store_hours'"));
    check('⑤ وبابُ القراءة واحدٌ يفرّق بين «بلا ساعات» و«تعذّرت القراءة»', same(readers, [BOTS]) && read(BOTS).split("'bot_get_store_hours'").length === 2, readers.join(' · '));
    const telegram = read('server/bot.js'), whatsapp = read('server/flows/whatsapp.js');
    check('⑤ وفتحُ شاشة الساعات أو أيّامها يُنهي سؤالاً معلَّقاً — وإلّا قُرئت رسالةٌ أخرى ساعاتٍ',
        /const endHoursQuestion = ctx => \{ if \(\/\^await_hours_\/\.test\(getSession\(tgId\(ctx\)\)\.step\)\) setStep\(tgId\(ctx\),'idle'\); \};/.test(telegram)
        && /async function showSellerHours\(ctx\)\{[\s\S]{0,260}?\n {4}endHoursQuestion\(ctx\);\n {4}const h = await HRS\.hoursScreen\(/.test(telegram)
        && /bot\.action\('sh:day', async ctx => \{\s*await ctx\.answerCbQuery\(\); endHoursQuestion\(ctx\);/.test(telegram)
        && /async function showHours\(from, s\) \{[\s\S]{0,120}?\n {8}if \(s\.step === 'await_hours_all'\) s\.step = 'idle';[^\n]*\n {8}const h = await HRS\.hoursScreen\(/.test(whatsapp));
    check('④ واللوحةُ تقول للمحرّر «لم يُقرأ بعد» ما دام صفُّ الحساب لم يصل، وتقرأ الساعاتِ من صفّه',
        /const myWorkingHours = \(user as any\)\?\.synthetic \? undefined : \(user as any\)\?\.workingHours \?\? null;/.test(read('src/pages/SellerDashboard.tsx')));
    check('④ وساعاتٌ حُفظت من جهازٍ آخر تصل اللوحةَ المفتوحة',
        /workingHours: newUser\.working_hours === undefined \? prev\.workingHours : newUser\.working_hours,/.test(read('src/context/AppContext.tsx')));
    check('④ والصفحةُ تقفز إلى بطاقة الساعات حين تنطوي — ما دامت فيها',
        /<div id="setup-hours">[\s\S]{0,400}onFold=\{\(\) => \{ if \(document\.getElementById\('setup-hours'\)\) jumpToAnchor\('setup-hours'\); \}\}/.test(read('src/components/seller/SellerSetupCards.tsx')));
    check('③ ومن لا موعدَ لفتحه لا يُوعَد بحجزٍ «فور فتح المحل»',
        /\{\(!shopClosed \|\| shopStatus\.opensInMin != null\) && <div [^\n]*يفتح الحجز فور فتح المحل/.test(read('src/pages/DealDetails.tsx')));
    check('③ وصفحةُ المتجر وصفحةُ العرض ترسمان البطاقةَ نفسَها',
        /<ShopHoursCard [^>]*whenAlways/.test(read('src/pages/StoreDetails.tsx')) && /<ShopHoursCard /.test(read('src/pages/DealDetails.tsx')));

    // ═══ الكسرات ═══
    const S = SRC[SHARED], C = SRC[CARDS], E = SRC[EDITOR], P = SRC[SETUP], B = SRC[BOTS];
    const breaks = [
        breakOf('23:59 ليست آخرَ اليوم', S, 'const to = end === DAY - 1 ? DAY : end;', 'const to = end;', calculation, ['migration', 'random', 'shown'], ['night', 'typed']),
        breakOf('فترتان متلاصقتان لا تُضمّان', S, 'if (last && from <= last[1])', 'if (last && from < last[1])', calculation, ['migration', 'random'], ['round', 'typed']),
        breakOf('الأسبوعُ يُعدّ ناقصاً يوماً', S, 'off <= 7', 'off < 7', calculation, ['migration', 'random'], ['round', 'typed']),
        breakOf('مفتاحٌ ليس `true` يُعدّ تفعيلاً', S, 'wh.enabled === true ? readDays', 'wh.enabled ? readDays', calculation, ['migration'], ['random', 'round']),
        breakOf('ساعاتٌ لا تُقرأ تُغلق المتجر', S, 'if (spans.includes(null)) return null;', 'if (spans.includes(null)) { week.push([]); continue; }', calculation, ['migration', 'damaged'], ['random', 'round']),
        breakOf('الليلةُ لا تُكتب في الغد', S, 'nights[day] = to;', '', calculation, ['night', 'round', 'refusals'], ['migration', 'random']),
        breakOf('ليلةٌ تصطدم بفتح الغد تُقبل', S, "return { error: 'night', day };", 'continue;', calculation, ['refusals', 'kept'], ['night', 'round']),
        breakOf('آخرُ اليوم يُكتب 24:00', S, 'min === DAY ? END_OF_DAY : minToTime(min)', 'minToTime(min)', calculation, ['endOfDay', 'night'], ['round', 'kept']),
        breakOf('ليلةٌ قبل يومٍ مفتوحٍ كلِّه تضيع نهايتُها', S, 'next.splice(0, next.length, dawn, [nights[day], DAY]);', '{ /* لا شيء */ }', calculation, ['kept'], ['round', 'night', 'endOfDay']),
        breakOf('يومٌ مفتوحٌ كلُّه في فترتين لا يُعرف', S, 'merge(spans).some(', 'spans.some(', calculation, ['kept'], ['migration', 'random']),
        breakOf('فجرُ يومٍ مفتوحٍ كلِّه يُنسب إلى أمس', S, ' && !isWhole(week[at.dow]);', ';', calculation, ['shown'], ['kept', 'random']),
        breakOf('ما لا يُفهم في المحادثة يُهمَل', S, "if (s.replace(/\\d+:\\d+/g, ' ').replace(BETWEEN, '')) return { error: 'format' };", '', calculation, ['unread'], ['typed', 'round']),
        breakOf('الليلةُ تُعرض مقطوعةً في يومين', S, 'const nights = nightEnds(week);', 'const nights = [0, 0, 0, 0, 0, 0, 0];', calculation, ['shown'], ['migration', 'random']),
        breakOf('الواحدةُ فجراً تُعدّ من اليوم الجديد', S, 'return { days: toView(week), today: lastNight ? yesterday : at.dow };', 'return { days: toView(week), today: at.dow };', calculation, ['shown'], ['round', 'random']),
        breakOf('ليلةٌ تنتهي بعد وقت بدايتها تُضمّ', S, '&& last[1] === DAY && dawn[0] === 0 && dawn[1] < last[0] ? dawn[1] : 0', '&& last[1] === DAY && dawn[0] === 0 ? dawn[1] : 0', calculation, ['round'], ['migration', 'random']),
        breakOf('الأرقامُ العربيّة لا تُقرأ في المحادثة', S, 'toLatinDigits(text).trim()', 'String(text).trim()', calculation, ['typed'], ['round']),
        breakOf('التوقيتُ توقيتُ غرينتش', S, 'const RIYADH_MS = 3 * 60 * 60 * 1000;', 'const RIYADH_MS = 0;', calculation, ['riyadh'], ['random']),
        breakOf('متجرٌ لا يغلق يُقال له «مفتوح الآن»', SRC[WORDS], 'if (closesInMin == null) return', 'if (false) return', words, ['always'], ['tail', 'none']),
        breakOf('«بعد ساعتان»', SRC[WORDS], 'if (m === 0) return arCount(h, HOURS, true);', 'if (m === 0) return arCount(h, HOURS);', words, ['after'], ['always', 'midnight']),
        breakOf('جدولُ الأسبوع في صندوقٍ من اليسار', C, "<span style={{ textAlign: 'end' }}>{w.label}</span>", "<span style={{ direction: 'ltr', textAlign: 'end' }}>{w.label}</span>", cards, ['direction'], ['open', 'week']),
        breakOf('متجرٌ بلا ساعاتٍ تغيب بطاقتُه', C, 'return whenAlways ? (', 'return !whenAlways ? (', cards, ['open'], ['direction', 'week']),
        breakOf('يُختار لمن لم يختر', E, 'return { kind, week: written', "return { kind: kind || 'days', week: written", editor, ['asks'], ['keeps', 'folded']),
        breakOf('يُسأل عمّا لم يُقرأ بعد', E, 'if (value === undefined) {', 'if (false) {', editor, ['waits'], ['asks', 'keeps']),
        breakOf('«مفتوح دائماً» تمحو الجدول', E, '{ days: value?.days || {} }', '{ days: {} }', editor, ['keeps'], ['always', 'night']),
        breakOf('المطويّةُ تقول ما في الحقول', E, 'todayHoursLabel(value, isRTL)', 'todayHoursLabel({ enabled: true, days: (foldView(week) as any).days }, isRTL)', editor, ['folded'], ['asks', 'night']),
        breakOf('الطيُّ يترك صاحبَه أمام بطاقةٍ أخرى', E, 'setOpen(false); onFold?.();', 'setOpen(false);', editor, ['returns'], ['folded', 'night']),
        breakOf('ما لم يُحفظ لا يُقال', E, '{draft && meaning(edited) !== meaning(saved) && (', '{false && (', editor, ['folded'], ['asks', 'night']),
        breakOf('الثانيةُ تُقترح قبل نهاية الأولى', E, "from < to && to <= '16:00'", 'to', editor, ['second'], ['night']),
        breakOf('الثانيةُ تُقترح بعد ليلةٍ تعبر منتصف الليل', E, "from < to && to <= '16:00'", "to !== '00:00' && to <= '16:00'", editor, ['second'], ['night']),
        breakOf('المسوّدةُ لقطةٌ من الأسبوع كلِّه', E, 'days.map((x, i) => (i === day ? change(x || saved.week[i]) : x))', 'days.map((x, i) => (i === day ? change(x || saved.week[i]) : x || saved.week[i]))', editor, ['elsewhere'], ['folded', 'night']),
        breakOf('خانتان في يومٍ باسمٍ واحد', E, 'periods.length > 1 ? t(', 'false ? t(', editor, ['spoken'], ['refused']),
        breakOf('سببُ الرفض لا يُقال', E, 'setProblem(folded); return;', 'return;', editor, ['refused', 'translated'], ['night', 'asks']),
        breakOf('الساعاتُ خطوةٌ ناقصة', P, 'const total = rows.filter(r => !r.optional).length;', 'const total = rows.length;', setup, ['optional'], ['half']),
        breakOf('المسارُ لا يقول إن الساعاتِ اختياريّة', P, "t('حدّد ساعات العمل (اختياري)', 'Set your opening hours (optional)')", "t('حدّد ساعات العمل', 'Set your opening hours')", setup, ['offered'], ['optional']),
        breakOf('يومٌ واحدٌ في البوت يُغلق الستّة', B, "Array(7).fill({ mode: 'all', periods: [] })", "Array(7).fill({ mode: 'closed', periods: [] })", bots, ['oneDay'], ['monday', 'unread']),
        breakOf('إغلاقُ الإثنين يقطع ليلةَ الأحد', B, 'const folded = foldView(week);', 'const folded = text === null ? { days: { ...wh.days, [day]: [] } } : foldView(week);', bots, ['monday'], ['oneDay', 'written']),
        breakOf('قراءةٌ تعذّرت = بلا ساعات', B, 'return r && r.success ? { hours: r.working_hours || null } : null;', 'return { hours: (r && r.working_hours) || null };', bots, ['unread', 'screen'], ['written', 'oneDay']),
        breakOf('ضبطُ يومٍ يمحو جدولاً موقوفاً', B, 'hasHours(wh) || hasSchedule(wh) ? viewOf', 'hasHours(wh) ? viewOf', bots, ['paused'], ['oneDay', 'monday']),
        breakOf('«بعد دقيقتان» في البوت', B, "if (h <= 0) return arCount(m, 'minutes', true);", "if (h <= 0) return arCount(m, 'minutes');", bots, ['after'], ['lines']),
        breakOf('كتابةٌ رُفضت تُقال محفوظة', B, 'return saved && saved.success ? next : { failed: true };', 'return saved ? next : next;', bots, ['unsaved'], ['written', 'unread']),
        breakOf('جدولٌ تالفٌ يُستعاد', B, '!!wh && hasHours({ enabled: true, days: wh.days }) && ', '!!wh && ', bots, ['restore'], ['written']),
    ];
    for (const run of breaks) await run();
    check('🔨 وصندوقٌ من اليسار في صفحةٍ أخرى يُرى', reversedTimes("<span style={{ direction: 'ltr', display: 'inline-block' }}>{dealWin.label}</span>") === 1
        && reversedTimes("<b style={{ direction: 'ltr' }}>{phone}</b>\n<span>{fmtClock(a)}</span>") === 0);

    console.log(`\n${failed ? '❌' : '✅'} ساعاتُ المتجر: ${passed} ناجح · ${failed} فاشل`);
    if (!failed) process.exitCode = 0;
}

main().catch((e) => { console.error('❌ توقّف الاختبار:', e); });
