/**
 * test-edit-holds.js — ما يبقى للبيع في كلّ مكانٍ ونوع حين يُبدَّل المكانُ الرئيسيّ أو يُضاف فرعٌ أو يُزال وللعرض حجوزاتٌ لم تُسلَّم (v17.54)
 *
 * الكمّيةُ تتبع مكانَها لا موضعَها في القائمة، والقطعةُ المحجوزةُ تُطرح مرّةً واحدةً من رفّها. والقاعدةُ هنا نسخةُ `tr_stock_declare`
 * في `dealFormWorld`، وقيست الأعدادُ نفسُها على قاعدةٍ حقيقيّة. (فحصٌ مستقلٌّ رابع، ومشيٌ عشوائيٌّ في النموذج نفسِه.)
 */
'use strict';
const { PAGE } = require('./lib/dealFormWorld');
const fs = require('fs'), path = require('path');
const { row, branch, SAVED, OWN, HOME, B2, B3, spot, TYPES, TYPED, words, tap, type, typeQty, placeQty, hints, start, done, suite, NOW, DAY } = require('./lib/dealFormKit');

const LINES = 'src/components/seller/ExpiryKept.tsx', LIVE = 'src/utils/dealLiveStock.ts', REPO = 'src/repositories/dealRepository.ts', V = ['v1', 'v2'], IDS = ['primary', 'b2', 'b3'], SPOTS = [HOME, B2, B3];
const ALL = { branches: SPOTS, holds: [{ n: 6, loc: 'primary', v: 'v1' }, { n: 4, loc: 'b2', v: 'v2' }] };      // كلُّ العشر محجوزة
const three = { branches: SPOTS }, sum = (list) => list.reduce((a, b) => a + b, 0);
/** عرضٌ لكلّ موقعٍ فيه كمّيتُه: `[الكامل، المحجوز منه]`. */
const plain = (...list) => {
    const all = sum(list.map(([n]) => n)), held = sum(list.map(([, h = 0]) => h));
    return { loc_qty_mode: 'per_location', quantity: all - held, on_hand: all, initial_quantity: all, is_unlimited: false,
        locations: list.map(([n, h = 0], i) => spot(IDS[i], SPOTS[i], { quantity: n - h, onHand: n, initialQuantity: n, ...(i ? {} : { googleMapsLink: OWN }) })) };
};
/** ولكلّ نوعٍ في كلّ موقعٍ كمّيتُه. */
const grid = (...cells) => {
    const full = (c, v) => c[v][0], free = (c, v) => c[v][0] - (c[v][1] || 0), all = (f) => sum(cells.map((c) => sum(V.map((v) => f(c, v)))));
    return { ...TYPED, loc_qty_mode: 'per_location', quantity: all(free), on_hand: all(full), initial_quantity: all(full),
        variants: TYPES.map((t) => ({ ...t, qty: sum(cells.map((c) => free(c, t.id))), onHand: sum(cells.map((c) => full(c, t.id))) })),
        locations: cells.map((c, i) => spot(IDS[i], SPOTS[i], { quantity: sum(V.map((v) => free(c, v))), onHand: sum(V.map((v) => full(c, v))),
            variantQtys: Object.fromEntries(V.map((v) => [v, free(c, v)])), variantOnHand: Object.fromEntries(V.map((v) => [v, full(c, v)])), ...(i ? {} : { googleMapsLink: OWN }) })) };
};
const NONE = { ...TYPED, quantity: 0, on_hand: 9, initial_quantity: 9, variants: [{ ...TYPES[0], qty: 0, onHand: 4 }, { ...TYPES[1], qty: 0, onHand: 5 }] };   // كلُّ نوعٍ محجوزٌ كلُّه
const ONE = { ...TYPED, quantity: 8, variants: [{ ...TYPES[0], qty: 3 }, TYPES[1]] }, SMALL = { holds: [{ v: 'v1', n: 1 }] };   // مكانٌ واحد، وحُجزت واحدةٌ من «صغير»
/** كمّيةٌ واحدةٌ (كاملُها عشر) لكلّ الأنواع في الموقعين. */
const ONCE = (quantity) => ({ ...TYPED, loc_qty_mode: 'per_location', quantity, on_hand: 10, initial_quantity: 10, variants: TYPES.map(({ qty, onHand, ...t }) => (void qty, void onHand, t)), locations: [spot('primary', HOME, { googleMapsLink: OWN }), spot('b2', B2)] });
/** عرضٌ مفتوحٌ في موقعيه، و`first` كمّيةُ أوّلهما إن كانت له: `[الكامل، المحجوز]`، و`more` مواقعُ بعدهما. */
const wide = (first, ...more) => ({ loc_qty_mode: 'per_location', quantity: null, on_hand: null, initial_quantity: null, is_unlimited: true, locations: [spot('primary', HOME, { googleMapsLink: OWN, ...(first && { quantity: first[0] - first[1], onHand: first[0], initialQuantity: first[0] }) }), spot('b2', B2), ...more] });
/** أوّلُ حفظٍ يصل ويضيع جوابُه. */
const unheard = () => { let n = 0; return { lose: (v, op) => op === 'update' && !n++ }; };
const twice = async (w) => { const first = await sale(w); return [first.startsWith('لم يُحفظ'), await sale(w)].join(' ثمّ '); };
const AWAY = (n) => `في الموقع الذي أزلته كمية محجوزة لم تُسلَّم بعد (${n})، وتُطرح من كمية هذا العرض.`;
/** «➕ إضافة نوع» بسعره وكمّيته. */
const addType = async (w, label, price, qty) => {
    const blank = (hint) => w.ui.all((n) => n.type === 'input' && hint.test(n.props.placeholder || '') && !n.props.value);
    w.ui.tap(w.ui.all((n) => n.type === 'button' && words(w, n).startsWith('➕ إضافة نوع'))[0]); await w.go(60);
    await type(w, blank(/^النوع \d/).at(-1), label); const cells = blank(/^مثال: 15$/); await type(w, cells[0], price); if (qty) await type(w, blank(/^مثال: 15$/).at(-1), qty);
};
const edit = async (o, over) => { const w = await start(o, [row(over)]); await w.edit('D1'); await w.go(1500); return w; };
const chip = async (w, ...labels) => { for (const label of labels) { const at = w.ui.all((n) => n.type === 'button' && !n.props.disabled && words(w, n).startsWith(label)); if (!at.length) throw new Error(`لا زرَّ «${label}»`); w.ui.tap(at[0]); await w.go(200); } };
/** يجعل فرعَ `b` المكانَ الرئيسيّ: من «مواقعك» وقد يكون من مواقع العرض أو لا. */
const lead = async (w, b) => { if (w.ui.buttons('تغيير الموقع').length) await tap(w, 'تغيير الموقع'); const at = w.ui.all((n) => n.type === 'button' && !n.props.disabled && new RegExp(`^(🔒|📍) فرع ${b}`).test(words(w, n))); if (!at.length) throw new Error(`لا مكانَ «${b}»`); w.ui.tap(at[0]); await w.go(200); };
/** «➕ أضف كمية» لمكانٍ أُضيف، للنوع رقم `nth`، و`k` موضعُ زرّه بين المجموعات. */
const give = async (w, nth, place, n, k = 1) => {
    w.ui.tap(w.ui.buttons('أضف كمية')[nth]); await w.go(60);
    w.ui.tap(w.ui.all((b) => b.type === 'button' && !b.props.disabled && words(w, b) === `➕ ${place}`)[k]); await w.go(60);
    await type(w, w.ui.inputs('الكمية').find((x) => x.props.value === ''), n);
};
const both = async (w) => { await tap(w, 'فرع b2'); for (const i of [0, 1]) await give(w, i, 'فرع b2', 2); };
/** ما يراه المشتري بعد الحفظ: للعرض، ثمّ لكلّ مكان، ثمّ لكلّ نوع. */
const sale = async (w) => {
    await w.press(w.PUBLISH, 1000); if (!w.ui.has(SAVED)) return `لم يُحفظ: ${w.log.said.at(-1)}`;
    const r = w.rows.get('D1'), of = (n) => n ?? 'مفتوح';
    return [r.is_unlimited ? 'بلا حدّ' : r.quantity, ...(r.locations || []).map((l) => `${l.name.replace('فرع ', '')} ${l.variantQtys ? V.map((v) => of(l.variantQtys[v])).join('/') : of(l.quantity)}`), ...(r.variants ? [`الأنواع ${r.variants.map((v) => of(v.qty)).join('/')}`] : [])].join(' · ');
};
const saveAgain = async (w) => { const got = await sale(w); await w.go(3000); await w.edit('D1'); await w.go(1500); return got; };
/** كلُّ سطر: اسمُه، ثمّ العرضُ قبل التعديل، ثمّ ما يُفعل، ثمّ ما يُنتظر للبيع. */
const each = async (o, ...list) => { const out = []; let w; for (const [name, opt, over, act, want] of list) { w?.ui.close(); w = await edit({ ...o, ...opt }, over); const seen = await act(w); out.push([name, seen ?? await sale(w), want]); } return done(w, ...out); };

const CASES = {
    back: ['من بدّل المكانَ الرئيسيّ ثمّ رجع عنه بقيت لكلّ فرعٍ كمّيتُه', (o) => each(o,
        ['«إبقاء موقع العرض كما كان»', {}, plain([5], [4]), async (w) => { await lead(w, 'b2'); await tap(w, 'إبقاء موقع العرض كما كان'); }, '9 · b1 5 · b2 4'],
        ['ضغط مكانه الأوّل', three, plain([5], [4], [3]), async (w) => { await lead(w, 'b2'); await lead(w, 'b1'); }, '12 · b1 5 · b2 4 · b3 3'],
        ['وبأنواع', {}, grid({ v1: [4], v2: [5] }, { v1: [2], v2: [3] }), async (w) => { await lead(w, 'b2'); await lead(w, 'b1'); }, '14 · b1 4/5 · b2 2/3 · الأنواع 6/8'],
        ['واختار ثالثاً: كمّيةُ الأوّل معه', three, plain([5], [4]), async (w) => { await lead(w, 'b2'); await lead(w, 'b3'); }, '9 · b3 5 · b2 4'])],
    seat: ['ومن كان الرئيسيَّ ثمّ اختير بين البقيّة عاد ومعه كمّيتُه', (o) => each(o,
        ['صار فرعاً', three, plain([5], [4], [3]), async (w) => { await lead(w, 'b2'); await chip(w, '➕ فرع b1'); }, '12 · b2 4 · b3 3 · b1 5'],
        ['ثمّ أُزيل ثمّ عاد رئيسيّاً', three, plain([5], [4], [3]), async (w) => { await lead(w, 'b2'); await chip(w, '➕ فرع b1', '✅ فرع b1'); await lead(w, 'b1'); }, '12 · b1 5 · b2 4 · b3 3'],
        ['ثمّ إلى مكانٍ جديد', three, plain([5], [4]), async (w) => { await lead(w, 'b2'); await chip(w, '➕ فرع b1', '✅ فرع b1'); await lead(w, 'b1'); await lead(w, 'b3'); }, '9 · b3 5 · b2 4'])],
    typed: ['وما كُتب والعرضُ في مكانٍ واحد كمّيةُ ذلك المكان', (o) => each(o,
        ['فرعٌ بقي وحده', {}, plain([5], [4]), async (w) => { await lead(w, 'b2'); await type(w, w.ui.input('مثال: 50'), 7); await lead(w, 'b1'); }, '12 · b1 5 · b2 7'])],
    bare: ['وفرعٌ اختير بلا كمّيةٍ ثمّ صار الرئيسيَّ تنتقل إليه كمّيتُه، وتبقى له حين يصير غيرُه الرئيسيّ', (o) => each(o,
        ['صار الرئيسيّ', three, plain([5], [4]), async (w) => { await chip(w, '➕ فرع b3'); await lead(w, 'b3'); }, '9 · b3 5 · b2 4'],
        ['ثمّ صار فرعاً', three, plain([5], [4]), async (w) => { await chip(w, '➕ فرع b3'); await lead(w, 'b3'); await lead(w, 'b2'); }, '9 · b2 4 · b3 5'])],
    wiped: ['ومكانٌ بقي وحده وقد مُسح عددُه خانتُه فارغة، لا مجموعُ ما كان', (o) => each(o,
        ['بلا أنواع', {}, plain([28], [29]), async (w) => { await type(w, w.ui.inputs('الكمية')[0], ''); await tap(w, 'فرع b2'); return String(w.ui.input('مثال: 50')?.props.value); }, ''],
        ['وبأنواع', {}, grid({ v1: [4], v2: [5] }, { v1: [2], v2: [3] }), async (w) => { await type(w, w.ui.inputs('الكمية')[0], ''); await tap(w, 'فرع b2'); return [0, 1].map((i) => String(typeQty(w, i).props.value ?? '')).join('/'); }, '/5'])],
    moved: ['ومحجوزٌ على الرئيسيّ لا يُطرح من الفرع الذي حلّ محلّه', (o) => each(o,
        ['خرج الأوّل', { ...three, holds: [{ n: 1, loc: 'primary' }] }, plain([5, 1], [4], [3]), (w) => lead(w, 'b2'), '7 · b2 4 · b3 3'],
        ['وبقي فرعاً', { ...three, holds: [{ n: 1, loc: 'primary' }] }, plain([5, 1], [4], [3]), async (w) => { await lead(w, 'b2'); await chip(w, '➕ فرع b1'); }, '11 · b2 4 · b3 3 · b1 4'])],
    fresh: ['ومكانٌ جديدٌ صار الرئيسيَّ والأوّلُ باقٍ فرعاً: المحجوزُ على الأوّل وحده', (o) => each(o,
        ['كُتب للأوّل كاملُه', { ...three, holds: [{ n: 1, loc: 'primary' }] }, plain([5, 1], [4]), async (w) => { await lead(w, 'b3'); await chip(w, '➕ فرع b1'); await give(w, 0, 'فرع b1', 5, 2); }, '13 · b3 5 · b2 4 · b1 4'])],
    near: ['وفرعٌ صحّح التاجرُ دبّوسَه بعد النشر هو المكانُ نفسُه', (o) => each(o,
        ['بأمتار', { branches: [branch('b1', { nameAr: 'فرع b9', isPrimary: true, mapLat: Math.round(HOME.mapLat * 1000) / 1000 + 0.0003, mapLng: HOME.mapLng }), B2, B3], holds: [{ n: 1, loc: 'primary' }] }, plain([5, 1], [4], [3]), async (w) => { await lead(w, 'b2'); await chip(w, '➕ فرع b9'); }, '11 · b2 4 · b3 3 · b9 4'],
        ['وبأكثر', { branches: [HOME, branch('b2', { mapLat: B2.mapLat + 0.02, mapLng: B2.mapLng }), B3], holds: [{ n: 2, loc: 'b2' }] }, plain([5], [4, 2], [3]), async (w) => { await lead(w, 'b2'); await chip(w, '➕ فرع b1'); }, '10 · b2 2 · b3 3 · b1 5'])],
    shared: ['وكمّيةٌ واحدةٌ لكلّ المواقع لا تزيد بإزالة فرعٍ محجوزٍ منه', (o) => each(o,
        ['ولم يلمسها', { holds: [{ v: 'v1', n: 3, loc: 'b2' }] }, ONCE(7), (w) => tap(w, 'فرع b2'), '7 · الأنواع مفتوح/مفتوح'],
        ['وكتب غيرَها', { holds: [{ v: 'v1', n: 3, loc: 'b2' }] }, ONCE(7), async (w) => { await tap(w, 'فرع b2'); await type(w, w.ui.input('مثال: 50'), 12); }, '9 · الأنواع مفتوح/مفتوح'],
        ((holds) => ['وسُلّمت قطعةٌ أثناء التعديل', { holds }, ONCE(7), async (w) => { await tap(w, 'فرع b2'); holds.pop(); w.rows.set('D1', { ...w.rows.get('D1'), on_hand: 9 }); }, '7 · الأنواع مفتوح/مفتوح'])([{ v: 'v1', n: 2, loc: 'b2' }, { v: 'v1', n: 1, loc: 'b2' }]))],
    opened: ['ونوعٌ كان مفتوحاً وكُتب له عددٌ بعد إزالة فرع: يُطرح منه محجوزُه كلُّه', (o) => each(o,
        ['في مكانين', { holds: [{ v: 'v1', n: 3, loc: 'primary' }, { v: 'v1', n: 2, loc: 'b2' }] }, { ...ONCE(null), is_unlimited: true, on_hand: null, initial_quantity: null }, async (w) => { await tap(w, 'فرع b2'); await type(w, typeQty(w, 0), 7); await type(w, typeQty(w, 1), 5); }, '7 · الأنواع 2/5'])],
    below: ['ومن كتب أقلَّ من المحجوز يجد ما كتب', (o) => each(o,
        ['في خانة نوعٍ وموقع', { holds: [{ n: 3, v: 'v1', loc: 'primary' }] }, grid({ v1: [4, 3], v2: [5] }, { v1: [2], v2: [3] }), async (w) => { await type(w, w.ui.inputs('الكمية')[0], 2); const got = await saveAgain(w); return [got, w.ui.inputs('الكمية')[0].props.value].join(' ثمّ '); }, '10 · b1 0/5 · b2 2/3 · الأنواع 2/8 ثمّ 2'])],
    gone: ['وحجزٌ على فرعٍ أُزيل: يُطرح ممّا بقي إن بقي مكانٌ واحد، ولا ينقص أماكنَ لكلٍّ منها كمّيتُه', (o) => each(o,
        ['بقي مكانٌ واحد', { holds: [{ n: 1, loc: 'b2' }] }, plain([3], [4, 1]), (w) => tap(w, 'فرع b2'), '2'],
        ['وبقي مكانان', { ...three, holds: [{ n: 1, loc: 'b3' }] }, plain([5], [4], [3, 1]), (w) => tap(w, 'فرع b3'), '9 · b1 5 · b2 4'],
        ['وأُضيف فرعٌ ثمّ أُزيل', SMALL, ONE, async (w) => { await both(w); await saveAgain(w); await tap(w, 'فرع b2'); }, '8 · الأنواع 3/5'])],
    readd: ['وفرعٌ أُزيل وعليه حجزٌ ثمّ أُعيد: محجوزُه منه', (o) => each(o,
        ['بعددٍ كتبه', { ...three, holds: [{ n: 1, loc: 'b3' }] }, plain([5], [4], [3, 1]), async (w) => { await tap(w, 'فرع b3'); await saveAgain(w); await tap(w, 'فرع b3'); await give(w, 0, 'فرع b3', 3, 2); }, '11 · b1 5 · b2 4 · b3 2'],
        ['وكان الأوّلُ قد بقي وحده', { holds: [{ n: 1, loc: 'primary' }, { n: 2, loc: 'b2' }] }, plain([10, 1], [5, 2]), async (w) => { await tap(w, 'فرع b2'); await saveAgain(w); await chip(w, '➕ فرع b2'); await give(w, 0, 'الرياض', 10, 0); await give(w, 0, 'فرع b2', 5); }, '12 · b1 9 · b2 3'])],
    more: ['ومن أضاف فرعاً ثمّ كتب كاملَ ما في مكانه الأوّل لم يبع المحجوزَ مرّتين', (o) => each(o,
        ['وصلت عشر', SMALL, ONE, async (w) => { await both(w); await saveAgain(w); await type(w, w.ui.inputs('الكمية')[0], 14); }, '22 · b1 13/5 · b2 2/2 · الأنواع 15/7'])],
    limits: ['ومحجوزٌ في عرضٍ بلا حدٍّ لا يُطرح مرّتين، ويُرى الكاملُ في خانته', (o) => each(o,
        ['صار مفتوحاً ثمّ محدوداً', SMALL, ONE, async (w) => { await type(w, typeQty(w, 1), ''); await saveAgain(w); await type(w, typeQty(w, 1), 5); }, '8 · الأنواع 3/5'],
        ['وكُتب كاملُه وهو مفتوح', SMALL, ONE, async (w) => { await type(w, typeQty(w, 1), ''); await saveAgain(w); w.seen = String(typeQty(w, 0).props.value); await type(w, typeQty(w, 0), 14); const got = await saveAgain(w); return [w.seen, got, typeQty(w, 0).props.value].join(' ثمّ '); }, '4 ثمّ بلا حدّ · الأنواع 13/مفتوح ثمّ 14'],
        ['وفي المواقع', { ...three, holds: [{ n: 1, loc: 'primary' }] }, plain([5, 1], [4]), async (w) => { await tap(w, 'فرع b3'); const got = await saveAgain(w); return [got, placeQty(w).join('+')].join(' ثمّ '); }, 'بلا حدّ · b1 4 · b2 4 · b3 مفتوح ثمّ 5+4'])],
    typeGone: ['وحذفُ نوعٍ محجوزٍ منه لا ينقص غيرَه', (o) => each(o,
        ['في مكانٍ واحد', SMALL, ONE, (w) => tap(w, 'حذف النوع'), '5 · الأنواع 5'],
        ['وفي المواقع', { holds: [{ v: 'v1', loc: 'primary', n: 1 }] }, grid({ v1: [4, 1], v2: [5] }, { v1: [2], v2: [3] }), async (w) => { await tap(w, 'حذف النوع'); await sale(w); const r = w.rows.get('D1'); return JSON.stringify([r.quantity, r.variants[0].qty, r.locations.map((l) => l.quantity)]); }, '[8,8,[5,3]]'])],
    device: ['وفرعٌ أُضيف من جهازٍ آخر أثناء الكتابة لا تنقص الأنواعُ إلى ما في المكان الأوّل', (o) => each(o,
        ['غيّر هنا سعراً', {}, TYPED, async (w) => { w.rows.set('D1', { ...w.rows.get('D1'), ...grid({ v1: [4], v2: [5] }, { v1: [2], v2: [2] }) }); await w.fill('15', '16'); }, '13 · b1 4/5 · b2 2/2 · الأنواع 6/7'])],
    noFull: ['ونوعٌ حُفظ بلا كاملٍ لا ينقص بتغيير سعر غيره', (o) => each(o,
        ['قبل هجرة v17_54b', SMALL, { ...ONE, variants: ONE.variants.map(({ onHand, ...v }) => (void onHand, v)) }, async (w) => { await type(w, hints(w, 'مثال: 15')[2], '16'); }, '8 · الأنواع 3/5'])],
    later: ['ومن غيّر المدّةَ وحدها بقي ما يُباع كما هو، ولو أُخذ حجزٌ قبل أن يُضاف الفرع', (o) => each(o,
        ['بكمّيةٍ لكلّ موقع', { holds: [{ n: 6 }] }, { quantity: 4, on_hand: 10, initial_quantity: 10, is_unlimited: false }, async (w) => { await tap(w, 'فرع b2'); await give(w, 0, 'الرياض', 10, 0); await give(w, 0, 'فرع b2', 2); const first = await saveAgain(w); await tap(w, 'تغيير المدة'); await type(w, w.ui.input('مثال: 30 يوماً'), 7); return [first, await sale(w)].join(' ثمّ '); }, '6 · b1 4 · b2 2 ثمّ 6 · b1 4 · b2 2'])],
    unanswered: ['وحفظٌ وصل وضاع جوابُه ثمّ أُعيد: يُباع ما كان سيُباع لو وصل الجواب', (o) => each(o,
        ['بُدّل الرئيسيُّ وكُتبت كمّيتُه', { holds: [{ n: 3, loc: 'b2' }], ...unheard() }, plain([5], [6, 3]), async (w) => { await lead(w, 'b2'); await chip(w, '➕ فرع b1'); await type(w, w.ui.inputs('الكمية').find((x) => String(x.props.value) === '6'), 8); return twice(w); }, 'true ثمّ 10 · b2 5 · b1 5'],
        ['وأُزيل فرعٌ محجوزٌ منه', { holds: [{ n: 2, loc: 'b2' }], ...unheard() }, plain([3], [3, 2]), async (w) => { await type(w, w.ui.inputs('الكمية')[0], 6); await tap(w, 'فرع b2'); return twice(w); }, 'true ثمّ 4'],
        ['ولم يُكتب شيء', { holds: [{ n: 3, loc: 'b2' }], ...unheard() }, plain([5], [6, 3]), async (w) => { await tap(w, 'فرع b2'); return twice(w); }, 'true ثمّ 2'])],
    heir: ['وفرعٌ محفوظٌ بلا كمّيةٍ حلّ محلَّ الرئيسيّ: كمّيتُه تنتقل إليه ناقصةَ المحجوز منها', (o) => each(o,
        ['وبقي وحده', { holds: [{ n: 1, loc: 'primary' }] }, wide([5, 1]), (w) => lead(w, 'b2'), '4'],
        ['وعليه محجوزُه هو أيضاً', { ...three, holds: [{ n: 1, loc: 'primary' }, { n: 2, loc: 'b2' }] }, wide([6, 1], spot('b3', B3, { quantity: 3, onHand: 3, initialQuantity: 3 })), (w) => lead(w, 'b2'), '6 · b2 3 · b3 3'],
        ['وبقي معه ثالث', { ...three, holds: [{ n: 1, loc: 'primary' }] }, wide([5, 1], spot('b3', B3, { quantity: 3, onHand: 3, initialQuantity: 3 })), (w) => lead(w, 'b2'), '7 · b2 4 · b3 3'])],
    capped: ['وعرضٌ مفتوحٌ في موقعين حُدَّ بعد إزالة أحدهما: يُطرح منه محجوزُه كلُّه', (o) => each(o,
        ['بلا كمّيةٍ لموقع', { holds: [{ n: 5, loc: 'b2' }] }, { ...wide(), loc_qty_mode: null }, async (w) => { await tap(w, 'فرع b2'); const c = w.ui.all((n) => n.type === 'input' && n.props.type === 'checkbox' && n.props.checked)[0]; c.props.onChange({ target: { checked: false } }); await w.go(60); await type(w, w.ui.input('مثال: 50'), 12); }, '7'])],
    renewal: ['وما يُجدَّد به العرضُ لاحقاً ما كتبه التاجر', (o) => each(o,
        ['بقي مكانان', { ...three, holds: [{ n: 1, loc: 'b3' }] }, plain([5], [4], [3, 1]), async (w) => { await tap(w, 'فرع b3'); const got = await sale(w); return `${got} · الأولى ${w.rows.get('D1').initial_quantity}`; }, '9 · b1 5 · b2 4 · الأولى 9'],
        ['بقي مكانٌ واحد', { holds: [{ n: 3, loc: 'b2' }] }, plain([5], [6, 3]), async (w) => { await tap(w, 'فرع b2'); const got = await sale(w); return `${got} · الأولى ${w.rows.get('D1').initial_quantity}`; }, '2 · الأولى 5'])],
    away: ['ومن أزال فرعاً فيه محجوزٌ وبقي له مكانٌ واحد يُقال له قبل الحفظ إن المحجوز يُطرح ممّا بقي', (o) => each(o,
        ['كلُّ ما بقي محجوزٌ في الفرع', { holds: [{ n: 6, loc: 'b2' }] }, plain([0], [6, 6]), async (w) => { const said = [w.ui.has(AWAY(6))]; await type(w, w.ui.inputs('الكمية')[0], 3); await tap(w, 'فرع b2'); said.push(w.ui.has(AWAY(6))); const no = await sale(w); await type(w, w.ui.input('مثال: 50'), 9); return [said, no.includes('محجوز (6)'), await sale(w)].join(' · '); }, 'false,true · true · 3'],
        ['ومن أعاده لا يُقال له', { holds: [{ n: 3, loc: 'b2' }] }, plain([5], [6, 3]), async (w) => { await tap(w, 'فرع b2'); const said = w.ui.has(AWAY(3)); await chip(w, '➕ فرع b2'); return `${said},${w.ui.has(AWAY(3))}`; }, 'true,false'],
        ['ولا إن بقي مكانان', { ...three, holds: [{ n: 1, loc: 'b3' }] }, plain([5], [4], [3, 1]), async (w) => { await tap(w, 'فرع b3'); return String(w.ui.has('في الموقع الذي أزلته')); }, 'false'],
        ['ومحجوزُ نوعٍ في فرعٍ بعضُه مفتوح', { holds: [{ n: 2, v: 'v1', loc: 'b2' }] }, { ...TYPED, loc_qty_mode: 'per_location', is_unlimited: true, quantity: null, on_hand: null, initial_quantity: null, variants: TYPES.map(({ qty, onHand, ...t }) => (void qty, void onHand, t)), locations: [spot('primary', HOME, { googleMapsLink: OWN }), spot('b2', B2, { variantQtys: { v1: 2 }, variantOnHand: { v1: 4 } })] }, async (w) => { await tap(w, 'فرع b2'); const open = w.ui.has('في الموقع الذي أزلته'); await type(w, typeQty(w, 0), 7); await type(w, typeQty(w, 1), 5); return `${open},${w.ui.has(AWAY(2))} · ${await sale(w)}`; }, 'false,true · 10 · الأنواع 5/5'],
        ['وفرعٌ بلا كمّيةٍ يُسأل عن محجوزه', { holds: [{ n: 3, loc: 'b2' }] }, wide([10, 0]), async (w) => { await tap(w, 'فرع b2'); await w.go(300); return `${w.ui.has(AWAY(3))} · ${await sale(w)}`; }, 'true · 7'],
        ['ومن مسح الكمّيةَ صار بلا حدّ فلا يُطرح شيء', { holds: [{ n: 3, loc: 'b2' }] }, plain([5], [6, 3]), async (w) => { await tap(w, 'فرع b2'); const said = [w.ui.has(AWAY(3))]; w.ui.type(w.ui.input('مثال: 50'), ''); await w.go(300); said.push(w.ui.has('في الموقع الذي أزلته')); return String(said); }, 'true,false'],
        ['ومحجوزُ نوعٍ حُذف مع فرعه ليس ممّا بقي', { holds: [{ n: 2, v: 'v2', loc: 'b2' }] }, grid({ v1: [4], v2: [5] }, { v1: [5], v2: [3, 2] }), async (w) => { await tap(w, 'فرع b2'); const said = [w.ui.has(AWAY(2))]; await tap(w, 'حذف النوع', 1); await w.go(300); said.push(w.ui.has('في الموقع الذي أزلته')); return `${said} · ${await sale(w)}`; }, 'true,false · 4 · الأنواع 4'],
        ['وما أُزيل من قبلُ مثلُه', { holds: [{ n: 1, loc: 'primary' }, { n: 2, loc: 'b3' }] }, { ...plain([10, 1], [4]), on_hand: 16 }, async (w) => { await tap(w, 'فرع b2'); await w.go(300); return `${w.ui.has(AWAY(2))} · ${await sale(w)}`; }, 'true · 7'])],
    allHeld: ['وعرضٌ كلُّ ما بقي منه محجوز: يُحفظ بما كُتب لما بقي منه، ومحجوزُ فرعٍ أو نوعٍ أُزيل لا يمنعه', (o) => each(o,
        ['أُزيل فرع', { ...three, holds: [{ n: 3, loc: 'primary' }, { n: 2, loc: 'b2' }, { n: 4, loc: 'b3' }] }, plain([3, 3], [2, 2], [4, 4]), async (w) => { await tap(w, 'فرع b3'); await type(w, w.ui.inputs('الكمية')[0], 5); }, '2 · b1 2 · b2 0'],
        ['أُزيل من قبل', { ...three, holds: [{ n: 3, loc: 'primary' }, { n: 2, loc: 'b2' }, { n: 2, loc: 'b3' }] }, { ...plain([3, 3], [2, 2]), on_hand: 7 }, (w) => type(w, w.ui.inputs('الكمية')[0], 5), '2 · b1 2 · b2 0'],
        ['حُذف نوع', { holds: [{ n: 4, v: 'v1' }, { n: 5, v: 'v2' }] }, NONE, async (w) => { await tap(w, 'حذف النوع', 1); await type(w, typeQty(w, 0), 4); const no = await sale(w); await type(w, typeQty(w, 0), 8); return `${no.includes('محجوز (4)')} · ${await sale(w)}`; }, 'true · 4 · الأنواع 4'],
        ['ولم يُزَل شيء', { holds: [{ n: 4, v: 'v1' }, { n: 5, v: 'v2' }] }, NONE, async (w) => { await type(w, typeQty(w, 0), 3); return String((await sale(w)).includes('محجوز (9)')); }, 'true'])],
    flagged: ['وموعدٌ جديدٌ وحده لا يرفع «نفد» الذي وضعه بيده، ولو بقي محجوزٌ في فرعٍ أُزيل من قبل', async (o) => {
        const w = await edit({ ...o, answer: false, holds: [{ n: 2, loc: 'b3' }] }, { ...plain([10], [5]), on_hand: 17, sold_out: true, created_at: NOW - 9 * DAY });
        await type(w, w.ui.input('مثال: 30 يوماً'), 5); const got = await sale(w);
        return done(w, ['سُئل', w.log.asked.length, 1], ['وبقي «نفد»', w.rows.get('D1').sold_out, true], ['وحُفظ', got.startsWith('15'), true]);
    }],
    unflagged: ['ولا يرفعها فرعٌ أو نوعٌ أُضيف أو أُزيل بلا كمّية: يُسأل. وما كُتب له عددٌ بعد أن نفد جوابٌ', async (o) => {
        const got = [], [small, { qty: _q, onHand: _o, ...open }] = TYPES; let w;
        for (const [over, act] of [[wide([10, 0]), (x) => chip(x, '✅ فرع b2')], [{ ...wide(), ...TYPED, variants: [small, open], locations: null, quantity: null, on_hand: null, initial_quantity: null, is_unlimited: true }, (x) => tap(x, 'حذف النوع', 1)],
            [TYPED, (x) => chip(x, '➕ فرع b2')], [TYPED, (x) => addType(x, 'وسط', 12)], [{ quantity: 0, on_hand: 0, initial_quantity: 10 }, (x) => type(x, x.ui.input('مثال: 50'), 5)]]) {
            w?.ui.close(); w = await edit({ ...o, ...three, answer: false }, { ...over, sold_out: true }); await act(w); await w.press(w.PUBLISH, 1000); got.push([w.log.asked.length, w.rows.get('D1').sold_out, w.ui.has(SAVED)].join());
        }
        return done(w, ['سُئل · وبقي «نفد» · وحُفظ', got, [...Array(4).fill('1,true,true'), '0,false,true']]);
    }],
    once: ['وعرضٌ له كمّيةٌ واحدةٌ لفروعه كلِّها نفدت بالحجز: لا يُقال «تم الحفظ» وهو باقٍ نافداً', (o) => each(o,
        ['بلا تغييرٍ في الكمّية', ALL, ONCE(0), async (w) => { await w.fill('وصف', 'وصف جديد'); return String((await sale(w)).includes('محجوز (10)')); }, 'true'],
        ['وكُتب أقلُّ من المحجوز', ALL, ONCE(0), async (w) => { await type(w, w.ui.input('مثال: 50'), 8); return String((await sale(w)).includes('محجوز (10)')); }, 'true'],
        ['ولأحد خاناته وحدها عدد', ALL, { ...ONCE(0), locations: ONCE(0).locations.map((l, i) => (i ? l : { ...l, variantQtys: { v1: 0 }, variantOnHand: { v1: 6 } })) }, async (w) => { await w.fill('وصف', 'وصف جديد'); return String((await sale(w)).includes('محجوز (10)')); }, 'true'],
        ['وتعذّرت قراءةُ الحجوزات', { ...ALL, lostHolds: true }, ONCE(0), async (w) => { await w.fill('وصف', 'وصف جديد'); return String((await sale(w)).includes('محجوز (10)')); }, 'true'],
        ['وبعضُه لفرعٍ أُزيل من قبل', { ...three, holds: [...ALL.holds.slice(0, 1), { n: 3, loc: 'b2', v: 'v2' }, { n: 1, loc: 'b3', v: 'v2' }] }, ONCE(0), async (w) => { await w.fill('وصف', 'وصف جديد'); return String((await sale(w)).includes('محجوز (10)')); }, 'true'],
        ['وكُتب أكثرُ منه', ALL, ONCE(0), async (w) => { await type(w, w.ui.input('مثال: 50'), 12); return (await sale(w)).split(' · ')[0]; }, '2'])],
    under: ['وعرضٌ نفد وقد كُتب فيه من قبل أقلُّ من المحجوز: يُقال المحجوزُ كلُّه، فوق الخانة وعند الحفظ', (o) => each(o,
        ['كاملُه 3 والمحجوز 5، وكُتب 4', { holds: [{ n: 5 }] }, { quantity: 0, on_hand: 3, initial_quantity: 3 }, async (w) => { const above = w.ui.has('محجوز (5)'); await type(w, w.ui.input('مثال: 50'), 4); return `${above} ${(await sale(w)).includes('محجوز (5)')}`; }, 'true true'],
        ['وكُتب 7', { holds: [{ n: 5 }] }, { quantity: 0, on_hand: 3, initial_quantity: 3 }, (w) => type(w, w.ui.input('مثال: 50'), 7), '2'],
        ['ومجموعُه صفرٌ وأماكنُه تقول غيرَه', { ...three, holds: [{ n: 5 }] }, { ...plain([3], [2]), quantity: 0, on_hand: 5 }, async (w) => { await w.fill('وصف', 'وصف جديد'); return String((await sale(w)).includes('محجوز (5)')); }, 'true'],
        ['ثمّ زاد فرعاً', { ...three, holds: [{ n: 5 }] }, { ...plain([3], [2]), quantity: 0, on_hand: 5 }, (w) => type(w, w.ui.inputs('الكمية')[1], 4), '7 · b1 3 · b2 4'])],
    dropped: ['و«أحذفه من هذا العرض؟» يقول ما فيه من محجوزٍ سيُطرح', async (o) => {
        const w = await edit({ ...o, ...three, holds: [{ n: 1, loc: 'primary' }, { n: 2, loc: 'b2' }] }, { ...plain([10, 1], [5, 2]), expiry_type: 'stock', expires_in_minutes: 525600 }); w.ui.type(w.ui.all((n) => n.type === 'input' && /^الكمية/.test(n.props.placeholder || '') && String(n.props.value) === '5')[0], ''); await w.go(60);
        const got = await sale(w); return done(w, ['يُباع', got, '7'], ['وقيل', w.log.asked.map((x) => /وفيه كمية محجوزة لم تُسلَّم بعد \((\d+)\)/.exec(x)?.[1]), ['2']]);
    }],
    again: ['و«تجديد» عرضٍ كلُّ ما يُستعاد منه محجوز، وله كمّيةٌ واحدةٌ لفروعه: يُقال، ويُفتح نموذجُه، ولا يُكتب شيء', async (o) => {
        const src = (o.patched?.[PAGE] ?? fs.readFileSync(path.join(__dirname, '..', PAGE), 'utf8')), TAB = /(setProductsTab\] = useState<[^>]*>\()'active'\)/; if (!TAB.test(src)) throw new Error('تبدّل سطرُ التبويب');
        const w = await start({ ...o, ...ALL, patched: { ...o.patched, [PAGE]: src.replace(TAB, "$1'expired')") } }, [row({ ...ONCE(0), created_at: NOW - 40 * DAY, expires_in_minutes: 1440, expiry_type: 'duration' })]);
        const hit = async (label) => { w.ui.tap(w.ui.all((n) => n.type === 'button' && label.test(words(w, n)))[0]); await w.go(2500); }; await hit(/عروضي/); await hit(/🔄 تجديد/);
        return done(w, ['قيل', /محجوز \(10\)/.test(w.log.said.join()), true], ['وفُتح', w.ui.has(w.PUBLISH), true], ['ولم يُكتب', w.log.writes.length, 0]);
    }],
    before: ['وما حُجز قبل أن يصير للعرض أنواعٌ يُطرح من مجموعها', (o) => each(o,
        ['في مكانٍ واحد', { holds: [{ n: 3 }] }, { quantity: 7, on_hand: 10, initial_quantity: 10 }, async (w) => { await addType(w, 'صغير', 10, 4); await addType(w, 'كبير', 15, 6); return (await sale(w)).split(' · ')[0]; }, '7'],
        ['ثمّ زاد نوعاً', { holds: [{ n: 3 }] }, { ...TYPED, quantity: 7, on_hand: 10, initial_quantity: 10, variants: [{ ...TYPES[0], qty: 4, onHand: 4 }, { ...TYPES[1], qty: 6, onHand: 6 }] }, (w) => type(w, typeQty(w, 0), 5), '8 · الأنواع 5/6'],
        ['وفي فرعين', { holds: [{ n: 3, loc: 'primary' }] }, { ...grid({ v1: [4], v2: [6] }, { v1: [2], v2: [3] }), quantity: 12 }, (w) => type(w, w.ui.inputs('الكمية')[0], 5), '13 · b1 5/6 · b2 2/3 · الأنواع 7/9'])],
    unread: ['وإن تعذّرت قراءةُ الحجوزات لم يُكتب شيء', async (o) => {
        const w = await edit({ ...o, ...SMALL, lostHolds: true }, ONE); await type(w, hints(w, 'مثال: 15')[2], '16'); await w.press(w.PUBLISH, 1500);
        return done(w, ['حُفظ', [w.ui.has(SAVED), w.log.writes.length], [false, 0]], ['وقيل له', w.log.said.length > 0]);
    }],
};

const NAME = "const mainName = _mainId && hasQty(_mainId) && (extraLocKeys.includes(_mainId) || !hasQty('primary')) ? _mainId : 'primary';";
suite('ما يبقى للبيع حين تتبدّل الأماكنُ وفيها محجوز', CASES, [
    ['كمّيةُ الرئيسيّ لمن حلّ محلّه', PAGE, NAME, "const mainName = 'primary';", ['seat', 'moved'], ['back', 'device']],
    ['ومن رجع ثمّ انتقل تركها خلفه', PAGE, "if (mainName !== 'primary' && !extraLocKeys.includes(mainName)) renamePlace(mainName, 'primary');", "if (mainName !== 'primary' && !extraLocKeys.includes(mainName)) return;", ['seat'], ['back', 'moved']],
    ['ومن اختير بين البقيّة بلا كمّيته', PAGE, "if (mainName !== 'primary' && lead.current.seat === c.key) renamePlace('primary', chipId(c));", '', ['seat', 'moved'], ['back', 'typed']],
    ['وما كُتب للمكان الواحد يضيع', PAGE, 'if (!last.many && isMultiLocSel) { keepFirstPlace(last.name); return; }', 'if (!last.many && isMultiLocSel) return;', ['typed', 'more'], ['back', 'moved']],
    ['وفرعٌ بلا كمّيةٍ يبقى بلا كمّية', PAGE, 'const mainName = _mainId && hasQty(_mainId) && (', 'const mainName = _mainId && (', ['bare'], ['back', 'seat']],
    ['ومن أخذ كمّيتَه يفقدها', PAGE, "else if (mainName !== 'primary' && last.name === 'primary' && extraLocKeys.includes(last.id)) renamePlace('primary', last.id);", '', ['bare'], ['back', 'seat']],
    ['ومن مُسح عددُه يأخذ المجموع', PAGE, "else if (perPlace('__base__')) setQuantity('');", '', ['wiped'], ['back', 'gone']],
    ['ونوعُه كذلك', PAGE, 'return n === undefined && !perPlace(v.id) ? v : { ...v, qty: n };', 'return n === undefined ? v : { ...v, qty: n };', ['wiped'], ['back', 'gone']],
    ['المكانُ بمعرّفه قبل موضعه', LIVE, "there = at(same, spot) ? same : places.find((l) => at(l, spot)) ?? left.find((l) => !!spot.name && l.name === spot.name) ?? left.find((l) => l === same);", 'there = same;', ['moved', 'near'], ['back', 'gone']],
    ['ومكانٌ جديدٌ يرث والأوّلُ باقٍ', LIVE, '?? left.find((l) => l === same);', '?? same;', ['fresh'], ['moved', 'gone']],
    ['والدبّوسُ حرفاً بحرف', LIVE, 'locKey(null, a.lat, a.lng) === locKey(null, b.lat, b.lng)', 'a.lat === b.lat && a.lng === b.lng', ['near'], ['moved', 'gone']],
    ['وفرعٌ تحرّك دبّوسُه مكانٌ آخر', LIVE, 'left.find((l) => !!spot.name && l.name === spot.name) ?? ', '', ['near'], ['moved', 'gone']],
    ['والمشتركةُ كمّيةُ مكانٍ منها', LIVE, 'return before && count(before) !== undefined ?', 'return before ?', ['shared'], ['moved', 'gone', 'opened']],
    ['وما كُتب أقلَّ من المحجوز يُرفع إليه', LIVE, '[id, free(n, before?.variantQtys?.[id], from, l.id, id, own)]', '[id, Math.max(0, free(n, before?.variantQtys?.[id], from, l.id, id, own))]', ['below'], ['moved', 'gone']],
    ['ما تطرحه القاعدةُ يُنسى', LIVE, 'Math.max(0, free + (open ? 0 : held(place, type)))', 'Math.max(0, free)', ['moved', 'gone', 'typeGone'], ['back', 'device']],
    ['والمفتوحُ يُزاد فيه', LIVE, 'Math.max(0, free + (open ? 0 : held(place, type)))', 'Math.max(0, free + held(place, type))', ['limits'], ['gone', 'moved']],
    ['ومحجوزُ المكان الواحد لا مكانَ له', LIVE, " || (h.place === null && from.place === 'primary')", '', ['more'], ['gone', 'moved']],
    ['وفرعٌ أُعيد يبيع محجوزَه', LIVE, "!from ? to !== 'primary' && h.place === to", '!from ? false', ['readd'], ['gone', 'moved', 'fresh']],
    ['ومحجوزُ الرئيسيّ القديم على الجديد', LIVE, "!from ? to !== 'primary' && h.place === to", '!from ? h.place === to', ['fresh'], ['readd', 'moved']],
    ['وما بقي من نوعٍ كاملُه', LIVE, 'return full === undefined ? rest! : full - taken', 'return (full ?? rest!) - taken', ['noFull'], ['gone', 'moved']],
    ['وأنواعُ العرض من مكانه الأوّل', LIVE, "alone = !severalOf(deal) && severalOf(was) && was.locQtyMode === 'per_location';", 'alone = !severalOf(deal);', ['device'], ['gone', 'moved']],
    ['وما بقي في مكانٍ واحد يُطرح منه محجوزُه وحده', LIVE, 'to === undefined ? holds : holds.filter', 'to === undefined && !from?.place ? holds : holds.filter', ['gone', 'unanswered', 'renewal'], ['moved', 'seat', 'opened', 'capped']],
    ['وما لفرعٍ عاد يُطرح من الأوّل أيضاً', LIVE, "!deal.locations!.some((l) => l.id !== 'primary' && l.id !== to && l.id === h.place)", 'true', ['readd'], ['gone', 'moved', 'more']],
    ['وما حُجز بلا نوعٍ يُنسى', LIVE, 'sum(left) - untyped(holds)', 'sum(left)', ['before'], ['gone', 'moved']],
    ['ويُنسى في الفروع', LIVE, ' - untyped(onShelf(from, l.id, own))', '', ['before'], ['gone', 'moved']],
    ['ومحجوزُ ما أُزيل يمنع غيرَه', LIVE, '(made > all && made !==', '((next.quantity as number) > all && made !==', ['allHeld'], ['gone', 'away']],
    ['وما لن يُكتب يُعدّ مكتوباً', LIVE, 'made > all && made !== withLiveStock(before, before, deal, holds).quantity', 'made > all', ['under'], ['allHeld', 'once']],
    ['والمحجوزُ ما يقوله الصفُّ وحده', PAGE, 'draft, was, await dealRepository.heldIfOut(existingDeal))', 'draft, was)', ['under'], ['allHeld', 'gone']],
    ['ولا يُعدّ ما لا يقوله مكانٌ فيه', LIVE, 'hidden > 0 ? [', 'hidden > 1e9 ? [', ['once'], ['allHeld', 'gone']],
    ['ورقمُه ما في فروعٍ بلا عدد', LIVE, '!apart || !h.place ||', '!h.place ||', ['once'], ['allHeld']],
    ['وما فوق الخانة ما يقوله الصفّ', LINES, 'useHolds(deal && ranOut(deal) ? deal.id : undefined)', 'undefined', ['under'], ['allHeld']],
    ['والتجديدُ كذلك', PAGE, 'renewalStop(deal, isRTL, await dealRepository.heldIfOut(deal))', 'null', ['again'], ['once']],
    ['و«أحذفه» بلا ما فيه', PAGE, 'dropAskText(_plan.names, isRTL, there)', 'dropAskText(_plan.names, isRTL)', ['dropped'], ['away']],
    ['وفرعٌ أُضيف بلا كمّيةٍ يرفع «نفد»', PAGE, "(typeof _nextQty === 'number' && _nextQty > shown)", "(_nextQty === 'unlimited' || _nextQty > shown)", ['unflagged'], ['flagged']],
    ['ومن كتب بعد أن نفد يُسأل', PAGE, "existingDeal?.quantity === 'unlimited' ? Infinity : 0", 'Infinity', ['unflagged'], ['flagged']],
    ['ويُقال بعددٍ فيه ما أُزيل', LIVE, 'holds.filter(stays).map((h) => owed(next, h))', 'holds.map((h) => h.n)', ['allHeld'], ['gone', 'away']],
    ['والموقعُ بلا كمّيةٍ لا يُسأل عن محجوزه', LINES, 'if (id) dealRepository', 'if (!id) dealRepository', ['away'], ['gone', 'allHeld']],
    ['ويُقال ولا كمّيةَ للعرض', LIVE, "&& !severalOf(deal) && deal.quantity !== 'unlimited'", '&& !severalOf(deal)', ['away'], ['gone', 'allHeld']],
    ['ويُعدّ فيه نوعٌ حُذف', LIVE, "(h.place === null && kept === 'primary')).map((h) => owed(deal, h))", "(h.place === null && kept === 'primary')).map((h) => h.n)", ['away'], ['gone', 'allHeld']],
    ['ولا يُقال له إن المحجوز يُطرح', PAGE, '<AwayHeld deal={editingDeal} now={compose} isRTL={isRTL} />', '', ['away'], ['gone', 'moved']],
    ['أو يُقال وقد بقي مكانان', LIVE, "was.locQtyMode === 'per_location' && !severalOf(deal)", "was.locQtyMode === 'per_location'", ['away'], ['gone', 'moved']],
    ['ويُقاس العددُ بكاملٍ فيه ما أُزيل', PAGE, "(typeof _nextQty === 'number' && _nextQty > shown)", '_nextQty !== existingDeal?.onHand', ['flagged'], ['gone', 'moved']],
    ['ومن ورث بلا محجوزه هو', LIVE, ' || h.place === own', '', ['heir'], ['gone', 'moved']],
    ['والأولى معها المحجوز', LIVE, 'return { ...deal, locations, variants, quantity };', 'return { ...deal, locations, variants, quantity, initialQuantity: quantity };', ['renewal'], ['gone', 'moved']],
    ['ومن ورث بلا محجوزه', LIVE, 'lead && count(lead) !== undefined ? [lead, leftLead(live, spots), own[0].place] : own', 'false ? [lead, lead] : own', ['heir'], ['gone', 'moved']],
    ['ومجموعُ الأجزاء يُكتب وحده', REPO, "('quantity' in parts && (inParts(was) || inParts(next)))", 'false', ['later'], ['gone', 'moved']],
    ['وإعادةُ حفظٍ وصل من الصفّ الجديد', REPO, 'first && shelvesOf(first.live) !== shelvesOf(live) ? first : { live, holds }', '{ live, holds }', ['unanswered'], ['gone', 'moved']],
    ['والكاملُ لا يُحفظ مع المفتوح', LIVE, '(open ? { [name]: Math.max(0, n) + held(place, type) } : {})', '({})', ['limits'], ['gone', 'moved']],
    ['وحجزٌ سُلّم يُطرح', REPO, ".in('status', ['pending', 'acknowledged'])", '', ['moved', 'gone'], ['unread']],
    ['وقراءةٌ تعذّرت تُحسب «لا حجوزات»', REPO, "        if (error) throw error;\n        for (const b of data || []) {", '        for (const b of data || []) {', ['unread'], ['gone', 'moved']],
]);
