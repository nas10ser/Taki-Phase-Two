/**
 * test-edit-stock.js — كمّياتُ الأنواع والفروع حين يتغيّر العرض: لا تُباع قطعةٌ محجوزةٌ مرّتين، ولا يضيع ما كتبه التاجر (v17.54)
 *
 * الخادمُ يحسب المحجوزَ لكلّ نوعٍ وكلّ مكان، والحجزُ على عرضٍ في مكانٍ واحدٍ لا مكانَ له. فمن أضاف فرعاً أو بدّل المكانَ
 * الرئيسيّ نقل الكمّيةَ إلى مكانٍ لا يعرف الخادمُ ما حُجز منه. (فحصٌ مستقلٌّ ثالث، وقيست الأعدادُ نفسُها على قاعدةٍ حقيقيّة.)
 */
'use strict';
const { PAGE } = require('./lib/dealFormWorld');
const { OWN, HOME, B2, B3, spot, TYPES, TYPED, words, tap, type, typeQty, placeQty, start, after, done, blankForm, titled, hints, suite } = require('./lib/dealFormKit');

const LIVE = 'src/utils/dealLiveStock.ts';
const SMALL = { holds: [{ v: 'v1', loc: null, n: 1 }] };                                     // حُجزت واحدةٌ من «صغير»، وللعرض مكانٌ واحد
const HELD = { ...TYPED, quantity: 8, variants: [{ ...TYPES[0], qty: 3 }, TYPES[1]] };
const qtyOf = (list) => list?.map((v) => [v.qty ?? v.quantity ?? null, v.onHand ?? null]), cells = (w) => w.now.locations?.map((l) => l.variantQtys || null);
const each = (...n) => ({ loc_qty_mode: 'per_location', quantity: n.reduce((a, b) => a + b), on_hand: n.reduce((a, b) => a + b), initial_quantity: n.reduce((a, b) => a + b), is_unlimited: false,
    locations: n.map((q, i) => spot(['primary', 'b2', 'b3'][i], [HOME, B2, B3][i], { quantity: q, onHand: q, initialQuantity: q, ...(i ? {} : { googleMapsLink: OWN }) })) });
const chip = async (w, label) => { const at = w.ui.all((n) => n.type === 'button' && !n.props.disabled && words(w, n).startsWith(label)); if (!at.length) throw new Error(`لا زرَّ «${label}»`); w.ui.tap(at[0]); await w.go(200); };
/** «➕ أضف كمية» للنوع رقم `nth`، ثمّ مكانُها، ثمّ عددُها. */
const give = async (w, nth, place, n) => {
    w.ui.tap(w.ui.buttons('أضف كمية')[nth]); await w.go(60);
    w.ui.tap(w.ui.all((b) => b.type === 'button' && !b.props.disabled && words(w, b) === `➕ ${place}`)[1]); await w.go(60);   // [0] في مجموعته الأولى
    await type(w, w.ui.inputs('الكمية').find((x) => x.props.value === ''), n);
};
const places = (w) => w.now.locations?.map((l) => `${l.name} ${l.quantity ?? '-'}`).join(' · ');

const CASES = {
    held: ['المحجوزُ من نوعٍ يبقى محجوزاً حين يُضاف فرع', async (o) => {
        const w = await after({ ...o, ...SMALL }, HELD, (x) => tap(x, 'فرع b2')), typed = [w.saved, cells(w), w.now.is_unlimited]; w.ui.close();
        const x = await after({ ...o, holds: [{ loc: null, n: 1 }] }, { quantity: 4, on_hand: 5, initial_quantity: 5, is_unlimited: false }, (y) => tap(y, 'فرع b2'));
        return done(x, ['بأنواع', typed, [true, [{ v1: 3, v2: 5 }, null], true]], ['وبلا أنواع: كمّيتُه لكلّ مواقعه', [x.saved, x.now.locations.length, x.now.is_unlimited, x.now.quantity, x.now.on_hand], [true, 2, false, 4, 5]]);
    }],
    counted: ['وإن كُتبت كمّيةُ الفرع بقي العرضُ محدوداً: ما في مواقعه للبيع، والمحجوزُ فوقه', async (o) => {
        const w = await after({ ...o, ...SMALL }, HELD, async (x) => { await tap(x, 'فرع b2'); for (const i of [0, 1]) await give(x, i, 'فرع b2', 2); });
        return done(w, ['حُفظ', [w.saved, w.now.is_unlimited], [true, false]], ['للبيع في المواقع', cells(w), [{ v1: 3, v2: 5 }, { v1: 2, v2: 2 }]], ['وللنوع: للبيع · الكامل', qtyOf(w.now.variants), [[5, 6], [7, 7]]], ['وللعرض', [w.now.quantity, w.now.on_hand], [12, 13]]);
    }],
    sold: ['وما سُلّم أثناء الكتابة لا يعود مع الفرع المضاف', async (o) => {
        const w = await after(o, TYPED, async (x) => { const r = x.rows.get('D1'); x.rows.set('D1', { ...r, quantity: 7, on_hand: 7, variants: [{ ...TYPES[0], qty: 2, onHand: 2 }, TYPES[1]] }); await tap(x, 'فرع b2'); });
        return done(w, ['حُفظ', w.saved], ['المواقع', cells(w), [{ v1: 2, v2: 5 }, null]]);
    }],
    price: ['وتعديلُ سعر نوعٍ لا ينقص نوعاً محجوزاً منه، ولو نُشر العرضُ من هنا', async (o) => {
        const holds = [], w = await start({ ...o, holds }, []); await blankForm(w); await titled(w, 'عرضٌ بأنواع');
        for (const [label, cost, n] of [['صغير', 10, 4], ['كبير', 15, 5]]) {
            await chip(w, '➕ إضافة نوع'); await type(w, hints(w, 'النوع').at(-1), label); await type(w, hints(w, 'مثال: 15').at(-2), cost); await type(w, hints(w, 'مثال: 15').at(-1), n);
        }
        await tap(w, 'بالساعات'); await type(w, w.ui.input('مثال: ساعتان'), 5); await w.photo(); await w.go(200); await w.press(w.NEW, 1500); await w.go(3000);
        const [id, r] = [...w.rows.entries()][0], born = [qtyOf(r.variants), r.on_hand];
        const booked = { quantity: 8, variants: r.variants.map((v, i) => (i ? v : { ...v, qty: v.qty - 1 })) }; holds.push({ v: r.variants[0].id, loc: null, n: 1 });
        w.rows.set(id, { ...r, ...booked }); w.arrive(id, booked);                                                                  // حُجزت واحدة
        await w.edit(id); await w.go(1500); await type(w, hints(w, 'مثال: 15')[2], '16'); await w.press(w.PUBLISH, 1500);
        const now = w.rows.get(id);
        return done(w, ['نُشر بكامله', born, [[[4, 4], [5, 5]], 9]], ['وبعد تغيير السعر', [now.variants.map((v) => v.price), qtyOf(now.variants), now.quantity], [[10, 16], [[3, 4], [5, 5]], 8]]);
    }],
    again: ['ومن أزال الفرعَ وكتب كمّيةً ثمّ أعاده بقي ما كتبه', async (o) => {
        const w = await after(o, TYPED, async (x) => { await tap(x, 'فرع b2'); await tap(x, 'فرع b2'); await type(x, typeQty(x, 0), 10); await tap(x, 'فرع b2'); x.seen = placeQty(x); });
        const typed = [w.saved, w.seen.slice(0, 1), cells(w)?.[0]]; w.ui.close();
        const x = await after(o, each(5, 4), async (y) => { await tap(y, 'فرع b2'); await y.fill('5', '12'); await tap(y, 'فرع b2'); y.seen = placeQty(y); });
        return done(x, ['كمّيةُ نوع', typed, [true, ['10'], { v1: 10, v2: 5 }]], ['وكمّيةُ موقع', [x.saved, x.seen, places(x), x.now.quantity], [true, ['12', '4'], 'فرع b1 12 · فرع b2 4', 16]]);
    }],
    whole: ['وكمّيةٌ واحدةٌ لكلّ الأنواع تبقى حين يُضاف فرع', async (o) => {
        const all = { ...TYPED, quantity: 50, on_hand: 50, initial_quantity: 50, variants: TYPES.map(({ qty, onHand, ...v }) => (void qty, void onHand, v)) };
        const w = await after(o, all, async (x) => { await tap(x, 'فرع b2'); x.said = x.ui.has('كمّية واحدة لكل الأنواع والمواقع'); x.seen = x.ui.input('مثال: 50')?.props.value; });
        return done(w, ['حُفظ', w.saved], ['الخانة', [w.said, String(w.seen)], [true, '50']], ['الكمّية', [w.now.is_unlimited, w.now.quantity, w.now.locations?.length], [false, 50, 2]]);
    }],
    main: ['وفرعٌ صار المكانَ الرئيسيّ معه كمّيتُه', async (o) => {
        const w = await after({ ...o, branches: [HOME, B2, B3] }, each(5, 4, 3), async (x) => { await tap(x, 'تغيير الموقع'); await chip(x, '🔒 فرع b2'); x.seen = placeQty(x); });
        const three = [w.saved, w.seen, places(w), w.now.quantity]; w.ui.close();
        const x = await after(o, each(5, 4), async (y) => { await tap(y, 'تغيير الموقع'); await chip(y, '🔒 فرع b2'); });
        return done(x, ['ثلاثةُ مواقع', three, [true, ['4', '3'], 'فرع b2 4 · فرع b3 3', 7]], ['وموقعان: يبقى واحد', [x.saved, x.now.quantity, x.now.locations], [true, 4, null]]);
    }],
    open: ['ونوعٌ بلا عددٍ يبقى مفتوحاً، ولو بقي معه كاملٌ قديم', async (o) => {
        const old = { is_unlimited: true, quantity: null, on_hand: null, initial_quantity: null, original_price: 10, discounted_price: 10, variants: [{ ...TYPES[0], qty: 3 }, { id: 'v2', label: 'كبير', price: 15, originalPrice: 15, onHand: 5 }] };
        const w = await after({ ...o, ...SMALL }, old, async (x) => { x.seen = [0, 1].map((i) => String(typeQty(x, i).props.value ?? '')); await x.fill('15', '16'); });
        return done(w, ['الخانتان', w.seen, ['4', '']], ['حُفظ', [w.saved, w.now.is_unlimited], [true, true]], ['الكمّية', w.now.variants.map((v) => v.qty ?? null), [3, null]]);
    }],
    stored: ['ونوعٌ محفوظٌ بلا سعرٍ لا يمنع تعديلَ غيره، والجديدُ يُطلب سعرُه', async (o) => {
        const free = { ...TYPED, variants: [TYPES[0], { ...TYPES[1], price: 0, originalPrice: 0 }] }, w = await after(o, free, (x) => x.fill('وصف', 'وصف جديد')), kept = [w.saved, w.now.description, w.now.variants.length]; w.ui.close();
        const x = await after(o, free, async (y) => { await y.fill('كبير', 'كبير جداً'); });
        return done(x, ['لم يلمسه', kept, [true, 'وصف جديد', 2]], ['ولمسه', [x.saved, x.log.writes.length], [false, 0]]);
    }],
};

const shown = 'const first = (id: string, qty: unknown) => ({';
suite('كمّياتُ العرض حين تتغيّر أنواعُه وفروعُه', CASES, [
    ['المحجوزُ يُزاد على عرضٍ مفتوح', LIVE, 'free + (open ? 0 : held(place, type))', 'free + held(place, type)', ['open'], ['sold', 'price']],
    ['والمحجوزُ بمعرّف المكان الجديد', LIVE, "!deal.locations!.some((l) => l.id !== 'primary' && l.id !== to && l.id === h.place)", 'h.place === to', ['counted', 'held'], ['price', 'again']],
    ['ويُطرح من كلّ عرض', LIVE, "const open = deal.quantity === 'unlimited';", 'const open = true;', ['price'], ['again', 'whole']],
    ['المجموعُ ينسى المحجوز', LIVE, 'write(byParts ??', 'Math.max(0, byParts ??', ['counted'], ['held', 'again']],
    ['عرضُ المكان الواحد لا يُقارَن بما على الخادم', LIVE, 'if (!places) return at(deal.mapLocation, spot)', 'if (!places) return !spot && at(deal.mapLocation, spot)', ['held', 'sold'], ['price']],
    ['ما كُتب بين إزالة الفرع وإعادته يضيع', PAGE, shown, `if (variants.length ? variants.some(v => (g[v.id] || []).length) : (g['__base__'] || []).length) return g;\n        ${shown}`, ['again'], ['held', 'whole']],
    ['كمّيةُ كلّ الأنواع تصير «بلا حدّ»', PAGE, 'const stockOfTypes = variantsDriving && !allCounted && ', 'const stockOfTypes = variantsDriving && !isMultiLocSel && ', ['whole'], ['held', 'again']],
    ['الكمّيةُ تبقى لمن كان الرئيسيّ', PAGE, 'const mainName = _mainId && hasQty(_mainId) && (', "const mainName = _mainId && _mainId === '' && (", ['main'], ['held', 'again']],
    ['النوعُ المفتوحُ يأخذ الكاملَ القديم', PAGE, 'qty: qtyGiven(v.qty) ? v.onHand ?? v.qty : undefined', 'qty: v.onHand ?? v.qty', ['open'], ['held', 'price']],
    ['نوعٌ محفوظٌ بلا سعرٍ يمنع كلَّ تعديل', PAGE, "const stored = (v: DealVariant) => !touched(typed, 'variants') && ", 'const stored = (v: DealVariant) => false && ', ['stored'], ['held', 'price']],
]);
