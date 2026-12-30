/**
 * test-edit-edges.js — أطرافُ نموذج العرض: ما يقع بين ضغطة الحفظ وجوابها، وما يسقط بصمت (v17.54)
 *
 * «تمّ الحفظ بنجاح» لا تُقال فوق ما لم يُحفظ: صورةٍ ما زالت تُرفع، ونوعٍ بلا سعر، ووصفٍ قُطع عند «<».
 * وجوابُ عرضٍ لا يلحق بعرضٍ فُتح بعده، ولا يسحب من ترك النموذج. (فحصٌ مستقلٌّ ثانٍ، قبل النشر.)
 */
'use strict';
const { open, row, store, STORE, NOW, PAGE } = require('./lib/dealFormWorld');
const { read, makeLoader } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
process.exitCode = 1;

let pass = 0, fail = 0;
const check = (name, ok, more = '') => { if (ok) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}${more ? ` — ${more}` : ''}`); } };

const DAY = 864e5, VALID = 'src/services/validationService.ts', REPO = 'src/repositories/dealRepository.ts', ROW = 'src/repositories/dealRow.ts', LIVE = 'src/utils/dealLiveStock.ts', CAP = 'src/utils/locationCap.ts', SAVED = 'تم الحفظ بنجاح';
const OWN = 'https://maps.app.goo.gl/OWN', LINKS = { [OWN]: [24.7743, 46.7386] };
const branch = (id, over = {}) => ({ id, merchantId: 'S1', isActive: true, nameAr: `فرع ${id}`, locationId: null, regionId: 'riyadh', cityId: 'riyadh_city', mapLat: STORE.lat, mapLng: STORE.lng, googleMapsLink: null, ...over });
const HOME = branch('b1', { isPrimary: true }), B2 = branch('b2', { mapLat: 24.9, mapLng: 46.6 }), B3 = branch('b3', { mapLat: 24.6, mapLng: 46.8 });
const spot = (id, b, over = {}) => ({ id, locationId: null, name: b.nameAr, lat: b.mapLat, lng: b.mapLng, region: 'riyadh', city: 'riyadh_city', ...over });
const WINDOWS = { enabled: true, days: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [['09:00', '12:00']]])) };
const SEASON = { seasonCampaign: { seasonId: 'founding', publicFrom: '2026-12-20', publicTo: '2027-02-28', sellerFrom: '2026-12-01', sellerTo: '2027-02-25' } };
const TYPES = [{ id: 'v1', label: 'صغير', price: 10, originalPrice: 10, qty: 4, onHand: 4 }, { id: 'v2', label: 'كبير', price: 15, originalPrice: 15, qty: 5, onHand: 5 }];
const TYPED = { variants: TYPES, original_price: 10, discounted_price: 10, quantity: 9, on_hand: 9, initial_quantity: 9, is_unlimited: false };

const wrong = (...list) => list.filter(([, got, want = true]) => JSON.stringify(got) !== JSON.stringify(want)).map(([name, got]) => `${name}: ${JSON.stringify(got)}`).join(' · ');
const words = (w, n) => w.ui.words(n).replace(/\s+/g, ' ').trim();
const tap = async (w, label, nth = 0) => {
    const found = w.ui.all((n) => n.type === 'button' && !n.props.disabled && words(w, n).replace(/^[^\u0600-\u06FFA-Za-z]+/, '') === label);
    if (!found.length) throw new Error(`لا زرَّ «${label}»`);
    w.ui.tap(found.at(nth)); await w.go(60);
};
const hints = (w, hint) => w.ui.all((n) => n.type === 'input' && (n.props.placeholder || '').startsWith(hint));
const start = async (o, rows = [row()], over = {}) => { const w = open({ user: store(), links: LINKS, branches: [HOME, B2], cap: 3, rows, ...over, ...o }); await w.go(2500); return w; };
/** «تعديل» من «عروضي»، ثمّ ما يفعله التاجر، ثمّ الحفظ. */
const after = async (o, over, act, more = {}) => {
    const w = await start(o, [row(over)], more);
    await w.edit('D1'); await w.go(1500); await act(w); await w.press(w.PUBLISH, 1000);
    w.saved = w.ui.has(SAVED); w.now = w.rows.get('D1');
    return w;
};
const done = (w, ...list) => { const text = wrong(...list); w.ui.close(); return text; };
const columns = (w, id = 'D1') => w.log.writes.filter((x) => x.id === id).map((x) => Object.keys(x.value).sort().join()).join(' | ');

const A = () => row(), B = () => row({ id: 'D2', item_name: 'عرضٌ آخر', description: 'وصفُ الآخر', created_at: NOW - DAY });
/** يُحفظ الأوّلُ والشبكةُ بطيئة، ويُفتح الثاني ويُكتب فيه قبل أن يعود الجواب. */
const slowly = async (o, more) => {
    const w = await start(o, [A(), B()], { slow: 4000, ...more });
    await w.edit('D1'); await w.go(1000); await w.fill('وصف', 'وصف جديد'); await w.press(w.PUBLISH, 1000);
    await tap(w, 'عروضي'); await w.edit('D2'); await w.go(500); await w.fill('وصفُ الآخر', 'كتبتُ هذا في الثاني');
    w.free = w.both(); await w.go(6000);
    return w;
};
/** عرضٌ جديدٌ بنوعين. */
const fresh = async (o, first, types, more = {}) => {
    const w = await start(o, [], more), add = w.ui.buttons('إضافة').find((b) => words(w, b).startsWith('➕'));
    if (add) { w.ui.tap(add); await w.go(300); }
    w.ui.type(w.ui.inputs(undefined).filter((n) => !['file', 'checkbox'].includes(n.props.type))[0], 'عرضٌ جديد'); await w.pick('Cafe', 'Cafe');
    if (first) { w.ui.type(w.ui.input('مثال: 50'), String(first)); await w.go(60); }
    for (const [label, price, qty] of types) {
        w.ui.tap(w.ui.all((n) => n.type === 'button' && /إضافة نوع/.test(words(w, n)))[0]); await w.go(60);
        w.ui.type(hints(w, 'النوع').at(-1), label); await w.go(60);
        if (price) { w.ui.type(hints(w, 'مثال: 15').at(-2), String(price)); await w.go(60); }
        if (qty !== undefined) { w.ui.type(hints(w, 'مثال: 15').at(-1), String(qty)); await w.go(60); }
    }
    return w;
};
const send = async (w) => { await w.photo(); await w.go(200); await w.press(w.NEW, 1000); w.now = [...w.rows.values()][0]; return w; };
const publish = async (w) => { await tap(w, 'بالساعات').catch(() => {}); w.ui.type(w.ui.input('مثال: ساعتان'), '5'); return send(w); };
const season = (w) => w.ui.all((n) => n.props?.role === 'button' && /شارك في عروض/.test(words(w, n)))[0];
const lit = (w) => season(w).props.style.border.includes('primary');

const CASES = {
    windows: ['فتراتُ العمل اليوميّةُ تبقى لمن جرّب «بالساعات» ثمّ أبقى الموعد', async (o) => {
        const text = [];
        for (const way of ['بالساعات', 'بالكمية']) {
            const w = await after(o, { daily_windows: WINDOWS }, async (x) => { await tap(x, 'تغيير المدة'); await tap(x, way); await tap(x, 'إبقاء الموعد الحالي'); });
            text.push(done(w, [`حُفظ بعد «${way}»`, w.saved], ['ما كُتب', columns(w), ''], ['الفترات', w.now.daily_windows, WINDOWS]));
        }
        return text.filter(Boolean).join(' · ');
    }],
    hours: ['ومن اختار «بالساعات» وحفظ فلا فتراتِ له', async (o) => {
        const w = await after(o, { daily_windows: WINDOWS }, async (x) => { await tap(x, 'تغيير المدة'); await tap(x, 'بالساعات'); x.ui.type(x.ui.input('مثال: ساعتان'), '5'); await x.go(60); });
        return done(w, ['حُفظ', w.saved], ['الفترات', w.now.daily_windows, null], ['النوع', w.now.expiry_type, 'hours']);
    }],
    other: ['حفظٌ بطيءٌ لا يمسّ العرضَ الذي فُتح بعده', async (o) => {
        const w = await slowly(o), said = w.ui.has(SAVED); await w.go(2000);
        const typed = w.ui.inputs(undefined).concat(w.ui.all((n) => n.type === 'textarea')).some((n) => n.props.value === 'كتبتُ هذا في الثاني');
        const a = [w.free, w.rows.get('D1').description, said, typed]; await w.press(w.PUBLISH, 6000);
        return done(w, ['الزرّان وقت الانتظار · الأوّلُ كُتب · قيل «حُفظ» فوق الثاني · ما كُتب في الثاني باقٍ', a, ['true true', 'وصف جديد', false, true]],
            ['وحُفظ الثاني', [w.rows.get('D2').description, columns(w, 'D2')], ['كتبتُ هذا في الثاني', 'description']]);
    }],
    named: ['وإن لم يُحفظ الأوّلُ قيل باسمه، ولم يُكتب شيءٌ منه في الثاني', async (o) => {
        const w = await slowly(o, { refuse: (v) => (v.description === 'وصف جديد' ? { message: 'TypeError: Failed to fetch' } : null) });
        const told = w.log.said.some((t) => t.includes(`«${A().item_name}»`) && t.includes('وأعد الحفظ')); await w.press(w.PUBLISH, 6000);
        return done(w, ['قيل باسمه', told], ['ما كُتب في الثاني', columns(w, 'D2'), 'description']);
    }],
    left: ['ومن ذهب إلى «الطلبات» والحفظُ جارٍ يبقى فيها', async (o) => {
        const w = await start(o, [A()], { slow: 4000, search: '?edit=D1&source=store&origin=active' });
        await w.fill('وصف', 'وصف جديد'); await w.press(w.PUBLISH, 1000); await tap(w, 'الطلبات'); await w.go(8000);
        return done(w, ['كُتب', w.rows.get('D1').description, 'وصف جديد'], ['لم يُرجَع', w.log.went.includes('رجوع'), false], ['ولا نموذجَ أمامه', w.ui.buttons(w.PUBLISH).length, 0]);
    }],
    openType: ['نوعٌ بكمّيةٍ ونوعٌ بلا كمّية ⇒ لا سقفَ خفيّاً على العرض كلِّه', async (o) => {
        const w = await publish(await fresh(o, null, [['صغير', 10, 4], ['كبير', 15]]));
        return done(w, ['قيل', w.log.said, []], ['الكمّية', [w.now?.is_unlimited, w.now?.quantity, w.now?.variants.map((v) => v.qty ?? null)], [true, null, [4, null]]]);
    }],
    cleared: ['ومن أفرغ كمّياتِ الأنواع صار عرضُه مفتوحاً، لا بمجموعها القديم', async (o) => {
        const w = await after(o, TYPED, async (x) => { for (const i of [1, 3]) { x.ui.type(hints(x, 'مثال: 15')[i], ''); await x.go(60); } });
        return done(w, ['حُفظ', w.saved], ['الكمّية', [w.now.is_unlimited, w.now.quantity], [true, null]]);
    }],
    summed: ['وكمّياتُ الأنواع كلِّها مجموعُها كمّيةُ العرض', async (o) => {
        const w = await after(o, TYPED, async (x) => { x.ui.type(hints(x, 'مثال: 15')[1], '7'); await x.go(60); });
        return done(w, ['حُفظ', w.saved], ['الكمّية', [w.now.is_unlimited, w.now.quantity], [false, 12]]);
    }],
    typed: ['وكمّيةٌ كتبها قبل الأنواع تبقى أمامه وتُحفظ', async (o) => {
        const w = await fresh(o, 50, [['صغير', 10], ['كبير', 15]]), seen = [w.ui.has('كمّية واحدة لكل الأنواع'), w.ui.input('مثال: 50')?.props.value];
        w.ui.type(w.ui.input('مثال: 50'), ''); await w.go(60); const stays = !!w.ui.inputs('مثال: 50').length; w.ui.type(w.ui.input('مثال: 50'), '60'); await w.go(60);
        await publish(w);
        return done(w, ['ظاهرة', seen, [true, 50]], ['وتبقى وهو يمسحها', stays], ['الكمّية', [w.now?.is_unlimited, w.now?.quantity], [false, 60]]);
    }],
    half: ['ونوعٌ بلا سعرٍ أو بلا اسمٍ يُقال ولا يُحفظ العرضُ بدونه', async (o) => {
        const w = await after(o, TYPED, async (x) => { for (const i of [0]) { x.ui.type(hints(x, 'مثال: 15')[i], ''); await x.go(60); } }), first = [w.saved, w.log.writes.length, w.log.said.join().includes('«صغير»')];
        w.ui.type(hints(w, 'مثال: 15')[0], '10'); w.ui.type(hints(w, 'النوع')[1], ''); await w.go(60); await w.press(w.PUBLISH, 1000);
        const second = [w.ui.has(SAVED), w.log.writes.length, w.log.said.at(-1).includes('بلا اسم')];
        return done(w, ['بلا سعر', first, [false, 0, true]], ['بلا اسم', second, [false, 0, true]]);
    }],
    photo: ['وصورةٌ ما زالت تُرفع يُنتظر لها، ثمّ تُحفظ', async (o) => {
        const w = await start(o, [row()], { photoMs: 5000 }); await w.edit('D1'); await w.go(1500); await w.photo(); await w.press(w.PUBLISH, 1000);
        const early = [w.ui.has(SAVED), w.log.writes.length, w.log.said.join().includes('ما زالت تُرفع')]; await w.go(5000); await w.press(w.PUBLISH, 1000);
        return done(w, ['قبل أن تصل', early, [false, 0, true]], ['وبعدها', [w.ui.has(SAVED), columns(w), w.rows.get('D1').images.at(-1)], [true, 'images', 'https://img.example/new.jpg']]);
    }],
    branches: ['وتغييرُ كمّية فرعٍ لا يزيد فروعَ التاجر', async (o) => {
        const places = [spot('primary', HOME, { quantity: 5, onHand: 5 }), spot('b2', B2, { quantity: 6, onHand: 6 })];
        const w = await after({ ...o, branches: [B2] }, { locations: places, loc_qty_mode: 'per_location', quantity: 11, on_hand: 11, initial_quantity: 11, is_unlimited: false }, async (x) => { x.ui.type(x.ui.inputs('الكمية')[0], '8'); await x.go(60); });
        return done(w, ['حُفظ', w.saved], ['الفرعُ كُتب', w.now.locations?.map((l) => l.quantity).sort().join() !== '5,6'], ['فروعٌ زيدت', w.log.branches.length, 0]);
    }],
    zero: ['والصفرُ صفرٌ في الخانة المشتركة وفي الأنواع كلِّها، لا «لامحدود»', async (o) => {
        const places = [spot('primary', HOME, { googleMapsLink: OWN }), spot('b2', B2)], shared = { locations: places, loc_qty_mode: 'shared', quantity: 7, on_hand: 7, initial_quantity: 7, is_unlimited: false };
        let w = await after(o, shared, async (x) => { x.ui.type(x.ui.input('مثال: 50'), '0'); await x.go(60); }); const a = [w.saved, w.log.writes.length, w.log.said.join().includes('الكمية صفر')]; w.ui.close();
        w = await after(o, TYPED, async (x) => { for (const i of [1, 3]) { x.ui.type(hints(x, 'مثال: 15')[i], '0'); await x.go(60); } });
        return done(w, ['المشتركة', a, [false, 0, true]], ['الأنواع', [w.saved, w.log.writes.length, w.log.said.join().includes('كل الأنواع كميتها صفر')], [false, 0, true]]);
    }],
    unheard: ['وبيعٌ لم تسمع به الصفحةُ لا يعود بتغيير سعر نوعٍ آخر', async (o) => {
        const w = await after(o, TYPED, async (x) => {
            const r = x.rows.get('D1'); x.rows.set('D1', { ...r, quantity: 7, on_hand: 7, variants: [{ ...r.variants[0], qty: 2, onHand: 2 }, r.variants[1]] });   // بيعت قطعتان والاتّصالُ مقطوع
            x.ui.type(hints(x, 'مثال: 15')[2], '16'); await x.go(60);
        });
        return done(w, ['حُفظ', w.saved], ['السعر', w.now.variants.map((v) => v.price), [10, 16]], ['وما بقي', [w.now.quantity, w.now.variants.map((v) => v.qty)], [7, [2, 5]]]);
    }],
    whole: ['ومحجوزٌ في عرضٍ بقي محدوداً يُكتب كاملاً، والقاعدةُ تطرحه', async (o) => {
        const w = await after({ ...o, holds: [{ v: 'v1', n: 1 }] }, { ...TYPED, quantity: 8, variants: [{ ...TYPES[0], qty: 3 }, TYPES[1]] }, async (x) => { x.ui.type(hints(x, 'مثال: 15')[2], '16'); await x.go(60); });
        return done(w, ['حُفظ', w.saved], ['الأنواع', w.now.variants.map((v) => [v.qty, v.onHand]), [[3, 4], [5, 5]]]);
    }],
    left1: ['ومن أزال فرعاً بقيت لعرضه كمّيةُ الفرع الباقي، لا المجموع', async (o) => {
        const each = { loc_qty_mode: 'per_location', quantity: 7, on_hand: 7, initial_quantity: 7, is_unlimited: false, locations: [spot('primary', HOME, { googleMapsLink: OWN, quantity: 3, onHand: 3 }), spot('b2', B2, { quantity: 4, onHand: 4 })] };
        const w = await after(o, each, async (x) => { x.ui.tap(x.ui.all((n) => n.type === 'button' && /^✅ فرع b2$/.test(words(x, n)))[0]); await x.go(60); x.seen = x.ui.input('مثال: 50')?.props.value; });
        const back = await after(o, each, async (x) => { for (const mark of ['✅', '➕']) { x.ui.tap(x.ui.all((n) => n.type === 'button' && words(x, n) === `${mark} فرع b2`)[0]); await x.go(60); } });
        const same = [back.saved, columns(back)]; back.ui.close();
        return done(w, ['الخانة', w.seen, 3], ['حُفظ', w.saved], ['الكمّية', [w.now.quantity, w.now.locations], [3, null]], ['ومن أزاله ثمّ أعاده', same, [true, '']]);
    }],
    added: ['ومن أضاف فرعاً لعرضٍ له أنواعٌ بكمّياتها بقيت لموقعه الأوّل', async (o) => {
        const w = await after(o, TYPED, async (x) => { await tap(x, 'فرع b2'); x.said = x.ui.has('مواقع مفتوحة (بلا حد): فرع b2'); });
        return done(w, ['حُفظ', w.saved], ['قيل عن الجديد', w.said], ['المواقع', w.now.locations?.map((l) => l.variantQtys || null), [{ v1: 4, v2: 5 }, null]], ['والعرضُ مفتوحٌ في الجديد', w.now.is_unlimited]);
    }],
    held: ['والمحجوزُ يُطرح حين يصير العرضُ مفتوحاً: لا تُباع قطعتُه مرّتين', async (o) => {
        const each = { loc_qty_mode: 'per_location', quantity: 6, on_hand: 7, initial_quantity: 7, is_unlimited: false, locations: [spot('primary', HOME, { googleMapsLink: OWN, quantity: 2, onHand: 3 }), spot('b2', B2, { quantity: 4, onHand: 4 })] };
        let w = await after({ ...o, branches: [HOME, B2, B3], cap: 4, holds: [{ loc: 'primary', n: 1 }] }, each, async (x) => { await tap(x, 'فرع b3'); });
        const three = [w.saved, w.now.is_unlimited, w.now.locations.map((l) => l.quantity ?? null)]; w.ui.close();
        w = await after({ ...o, holds: [{ v: 'v1', n: 1 }] }, { ...TYPED, quantity: 8, variants: [{ ...TYPES[0], qty: 3 }, TYPES[1]] }, async (x) => { x.ui.type(hints(x, 'مثال: 15')[3], ''); await x.go(60); });
        return done(w, ['فرعٌ بلا عدد', three, [true, true, [2, 4, null]]], ['ونوعٌ بلا عدد', [w.saved, w.now.is_unlimited, w.now.variants.map((v) => v.qty ?? null)], [true, true, [3, null]]]);
    }],
    nowhere: ['وصفرٌ في كلّ المواقع «نفد»، لا «بلا كمّية»', async (o) => {
        const each = { loc_qty_mode: 'per_location', quantity: 7, on_hand: 7, initial_quantity: 7, is_unlimited: false, locations: [spot('primary', HOME, { googleMapsLink: OWN, quantity: 3, onHand: 3 }), spot('b2', B2, { quantity: 4, onHand: 4 })] };
        const w = await after(o, each, async (x) => { for (const i of [0, 1]) { x.ui.type(x.ui.inputs('الكمية')[i], '0'); await x.go(60); } });
        const { isDealSoldOut } = w.load('src/utils/dealAvailability.ts'), seen = isDealSoldOut(w.dealRepository.mapRowToDeal(w.now));
        return done(w, ['حُفظ', w.saved], ['الكمّية', [w.now.is_unlimited, w.now.quantity, w.now.initial_quantity], [false, 0, 1]], ['والبطاقة', seen]);
    }],
    mark: ['و«نفد» لا تُرفع إلّا بعد أن يُقبل التعديل', async (o) => {
        let no = true; const flagged = { sold_out: true, is_unlimited: false, quantity: 7, on_hand: 7, initial_quantity: 7 };
        const w = await after({ ...o, refuse: (v, op) => (no && op === 'update' ? { code: '23514', message: 'مرفوض' } : null) }, flagged, async (x) => { await x.fill('وصف', 'وصف جديد'); });
        const kept = [w.saved, w.now.sold_out, w.log.writes.length]; no = false; await w.press(w.PUBLISH, 1000);
        const end = [w.ui.has(SAVED), w.rows.get('D1').sold_out, w.log.writes.map((x) => x.op)]; w.ui.close();
        const x = await after({ ...o, refuse: (v, op) => op === 'merchant_set_sold_out' }, flagged, async (y) => { await y.fill('وصف', 'وصف جديد'); });
        return done(x, ['رُفض', kept, [false, true, 0]], ['قُبل', end, [true, false, ['update', 'merchant_set_sold_out']]], ['بقيت العلامة', [x.saved, x.log.said.at(-1)?.includes('ما زال موسوماً «نفد»')], [false, true]]);
    }],
    oneStock: ['وكمّيةٌ واحدةٌ لكلّ المواقع لا يُقال معها «بلا حدّ»', async (o) => {
        const places = [spot('primary', HOME, { googleMapsLink: OWN }), spot('b2', B2)], shared = { locations: places, loc_qty_mode: 'shared', quantity: 7, on_hand: 7, initial_quantity: 7, is_unlimited: false }, seen = [];
        const look = (x) => seen.push([x.ui.has('مواقع مفتوحة (بلا حد)'), x.ui.has('تبيع الآن من الكمية الواحدة')]);
        const w = await after(o, shared, async (x) => { look(x); x.ui.type(x.ui.input('مثال: 50'), ''); await x.go(60); look(x); });
        return done(w, ['قيل', seen, [[false, true], [true, false]]]);
    }],
    boss: ['والمديرُ يضيف فروعاً فوق السقف كما يحفظ', async (o) => {
        const two = { locations: [spot('primary', HOME), spot('b2', B2)], loc_qty_mode: null }, seen = [];
        for (const userType of ['seller', 'admin']) { const w = await start({ ...o, user: { ...store(), userType }, cap: 1, branches: [HOME, B2, B3] }, [row(two)]); await w.edit('D1'); await w.go(1500); seen.push(w.ui.all((n) => n.type === 'button' && /^🔒 فرع/.test(words(w, n))).length > 0); w.ui.close(); }
        return wrong(['مقفل', seen, [true, false]]);
    }],
    typedHours: ['وساعاتٌ كُتبت تبقى حين تُكتب الكمّيةُ بعدها', async (o) => {
        const w = await fresh(o, null, []), type = async (n, x) => { w.ui.type(n, x); await w.go(60); };
        await type(w.ui.input('مثال: 29'), '20'); await tap(w, 'بالساعات'); await type(w.ui.input('مثال: ساعتان'), '5'); await type(w.ui.input('مثال: 50'), '25'); await send(w);
        const kept = [w.now?.expiry_type, w.now?.expires_in_minutes, w.now?.quantity]; w.ui.close();
        const x = await fresh(o, 25, []); x.ui.type(x.ui.input('مثال: 29'), '20'); await x.go(60); await send(x);
        return done(x, ['كُتبت الساعات', kept, ['hours', 300, 25]], ['ومن لم يكتبها', [x.now?.expiry_type, x.now?.quantity], ['stock', 25]]);
    }],
    equal: ['وعددٌ كتبه يساوي المتاحَ الآن يصير هو الكامل', async (o) => {
        const w = await after({ ...o, held: 3 }, { is_unlimited: false, quantity: 7, on_hand: 10, initial_quantity: 10 }, async (x) => { x.ui.type(x.ui.input('مثال: 50'), '7'); await x.go(60); });
        const all = [w.saved, w.now.on_hand, w.now.quantity]; w.ui.close();
        const n = await after({ ...o, held: 3 }, { is_unlimited: false, quantity: 7, on_hand: 10, initial_quantity: 10 }, async (x) => { x.ui.type(x.ui.input('مثال: 50'), '8'); await x.go(60); });
        const other = [n.saved, n.now.on_hand, n.now.quantity, n.log.writes.map((x) => x.op)]; n.ui.close();
        const bad = await after({ ...o, held: 3, refuse: (v, op) => op === 'merchant_set_stock' }, { is_unlimited: false, quantity: 7, on_hand: 10, initial_quantity: 10 }, async (x) => { x.ui.type(x.ui.input('مثال: 50'), '7'); await x.go(60); });
        const no = [bad.saved, bad.log.said.at(-1)?.includes('حُفظ التعديل إلا الكمية')]; bad.ui.close();
        const t = await after(o, { ...TYPED, quantity: 8, variants: [{ ...TYPES[0], qty: 3 }, TYPES[1]] }, async (x) => { x.ui.type(hints(x, 'مثال: 15')[1], '3'); await x.go(60); });
        return done(t, ['الكمّية', all, [true, 7, 4]], ['وعددٌ آخر', other, [true, 8, 5, ['update']]], ['وإن رُفضت', no, [false, true]], ['والنوع', t.log.writes.find((x) => x.op === 'update').value.variants?.map((v) => [v.qty, 'onHand' in v]), [[3, false], [5, false]]]);
    }],
    option: ['وخيارٌ له سعرٌ بلا اسمٍ يُقال', async (o) => {
        const w = await after(o, { options: [{ id: 'g1', title: 'الإضافات', maxSelect: null, choices: [{ id: 'c1', label: 'جبن', price: 3 }, { id: 'c2', label: 'صوص', price: 2 }] }] }, async (x) => { const n = x.ui.all((e) => e.type === 'input' && e.props.value === 'صوص')[0]; x.ui.type(n, ''); await x.go(60); });
        return done(w, ['لم يُحفظ', [w.saved, w.log.writes.length, w.log.said.join().includes('خيارٌ له سعر')], [false, 0, true]]);
    }],
    unread: ['ورابطٌ لم يُقرأ لا يُحفظ معه المكانُ القديم بلا سؤال، والبطيءُ يُنتظر', async (o) => {
        const DEAD = 'https://maps.app.goo.gl/DEAD', NEW = 'https://maps.app.goo.gl/NEW', JED = [21.5433, 39.1728];
        const paste = (link, then = async () => {}) => async (x) => { await tap(x, 'تغيير الموقع'); await x.fill(OWN, link); await then(x); };
        let w = await after({ ...o, answer: false }, { google_maps_link: OWN }, paste(DEAD)); const no = [w.saved, w.log.writes.length, w.log.asked.filter((q) => q.includes('لم نستطع قراءة رابط الخريطة')).length]; w.ui.close();
        w = await after(o, { google_maps_link: OWN }, paste(DEAD)); const yes = [w.saved, columns(w), w.log.asked.length]; w.ui.close();
        w = await after({ ...o, linkMs: 3000 }, { google_maps_link: OWN }, paste(NEW), { links: { ...LINKS, [NEW]: JED } }); await w.go(4000); const slow = [w.log.writes.length, w.rows.get('D1').map_lat, w.rows.get('D1').city, w.log.asked.length];
        return done(w, ['إلغاء', no, [false, 0, 1]], ['موافق', yes, [true, 'google_maps_link', 1]], ['البطيء', slow, [1, JED[0], 'jeddah', 0]]);
    }],
    above: ['ومتجرٌ فوق سقفه لا يُقال له إن مكانَ عرضه القائم ليس من مواقعه', async (o) => {
        const seen = []; for (const status of ['active', 'paused']) { const w = await start({ ...o, cap: 1 }, [row({ status }), row({ id: 'D2', map_lat: B2.mapLat, map_lng: B2.mapLng })]); await w.edit('D1'); await w.go(1500); seen.push(w.ui.has('والموقع المختار ليس منها')); w.ui.close(); }
        return wrong(['قيل', seen, [false, true]]);
    }],
    season: ['وموسمٌ مضى لا يُظهر المشاركةَ في الموسم المفتوح، وتشغيلُها يكتبه', async (o) => {
        const was = { season_id: 'ramadan' }, more = { settings: SEASON }, seen = [];
        let w = await after(o, was, async (x) => { seen.push(lit(x)); await x.fill('وصف', 'وصف جديد'); }, more); const quiet = [columns(w), w.now.season_id]; w.ui.close();
        w = await after(o, was, async (x) => { x.ui.tap(season(x)); await x.go(60); seen.push(lit(x)); }, more); const joined = [w.saved, w.now.season_id]; w.ui.close();
        w = await after(o, { season_id: 'founding' }, async (x) => { seen.push(lit(x)); x.ui.tap(season(x)); await x.go(60); }, more);
        return done(w, ['المفتاح', seen, [false, true, true]], ['لم يُمسّ', quiet, ['description', 'ramadan']], ['شُغّل', joined, [true, 'founding']], ['أُطفئ', [w.saved, w.now.season_id], [true, null]]);
    }],
    english: ['ومكانُ العرض بلغة القارئ', async (o) => {
        const w = await start({ ...o, language: 'en' }, [row({ location_id: 'hayat_mall', map_lat: 24.7631, map_lng: 46.7384 })], {}); await w.edit('D1'); await w.go(1500);
        const text = w.ui.text(); return done(w, ['بالإنجليزيّة', [text.includes('Hayat Mall'), text.includes('حياة مول')], [true, false]]);
    }],
    less: ['و«<» في الوصف لا تقطع ما بعدها', async (o) => {
        const text = 'مناسب للأعمار < 12 سنة، والتوصيل مجاني', w = await after(o, {}, async (x) => { await x.fill('وصف', text); });
        const { validationService: v } = makeLoader({ patched: o.patched || {} })(VALID);
        return done(w, ['حُفظ', [w.saved, w.now.description], [true, text]], ['والوسمُ يُنزع', v.sanitizeText('نصٌّ <b>عريض</b> <img src=x onerror=alert(1)>', 100), 'نصٌّ عريض'], ['والقلبُ يبقى', v.sanitizeText('نحبّكم <3', 100), 'نحبّكم <3']);
    }],
};

const verdicts = async (o = {}, names = Object.keys(CASES)) => {
    const out = {};
    for (const n of names) { try { const text = await CASES[n][1](o); out[n] = !text; out[`${n}·`] = text; } catch (e) { out[n] = false; out[`${n}·`] = e.message.split('\n')[0]; } }
    return out;
};

(async () => {
    console.log('\n✂️ أطرافُ نموذج العرض\n');
    const got = await verdicts();
    for (const [n, [title]] of Object.entries(CASES)) check(title, got[n], got[`${n}·`]);

    console.log('\n🔨 كسراتٌ متعمَّدة');
    const brk = makeBreakOf(check), page = read(PAGE), valid = read(VALID);
    const on = (file, names) => (src) => verdicts({ patched: { [file]: src } }, names);
    for (const run of [
        brk('«بالساعات» تُطفئ الفترات', page, "onClick={() => setExpiryType('hours')}", "onClick={() => { setExpiryType('hours'); setWindowsOn(false); }}", on(PAGE, ['windows', 'hours']), ['windows'], ['hours']),
        brk('جوابُ الأوّل يُقال فوق الثاني', page, 'if (here()) setSubmitted(true);', 'setSubmitted(true);', on(PAGE, ['other', 'photo']), ['other'], ['photo']),
        brk('وإغلاقُه يُغلق الثاني', page, 'if (here()) leaving.current = setTimeout(', 'leaving.current = setTimeout(', on(PAGE, ['other', 'photo']), ['other'], ['photo']),
        brk('الزرُّ يبقى مقفلاً على حفظ الأوّل', page, 'setResolvingLink(false); setIsSaving(false); setSubmitMode(null);', 'setResolvingLink(false);', on(PAGE, ['other', 'photo']), ['other'], ['photo']),
        brk('ما لم يُحفظ من الأوّل يُكتب في الثاني', page, "if (here()) unsure.current = newDeal; else await", "unsure.current = newDeal; if (!here()) await", on(PAGE, ['named', 'other']), ['named'], ['other']),
        brk('ولا يُقال إنه لم يُحفظ', page, 'else await customAlert(unheardText(', 'else if (!newDeal) await customAlert(unheardText(', on(PAGE, ['named', 'other']), ['named'], ['other']),
        brk('من ترك النموذجَ يُرجَع عن صفحته', page, 'React.useEffect(leftAlready, [view, submitted]);', 'React.useEffect(leftAlready, [view]);', on(PAGE, ['left', 'other']), ['left'], ['other']),
        brk('آخرُ مجموعٍ يبقى سقفاً', page, "variantQtySum ?? (isUnlimited || (variantsDriving && quantitySummed) ? 'unlimited' : (", "variantQtySum ?? (isUnlimited ? 'unlimited' : (", on(PAGE, ['openType', 'cleared', 'summed', 'typed']), ['openType', 'cleared'], ['summed', 'typed']),
        brk('وما كتبه التاجر يُنسى كأنه مجموع', page, "setQuantity(val === '' ? '' : Number(val)); setQuantitySummed(false);", "setQuantity(val === '' ? '' : Number(val)); setQuantitySummed(true);", on(PAGE, ['typed', 'summed']), ['typed'], ['summed']),
        brk('وخانتُه تختفي مع الأنواع', page, '(variants.length ? stockOfTypes : !isMultiLocSel || sharedStock)', '(!variants.length && (!isMultiLocSel || sharedStock))', on(PAGE, ['typed', 'summed']), ['typed'], ['summed']),
        brk('النوعُ الناقصُ يسقط بصمت', page, 'if (half) {', 'if (half && !half) {', on(PAGE, ['half', 'summed']), ['half'], ['summed']),
        brk('الحفظُ لا ينتظر الصورة', page, 'if (uploadingImages) {   //', 'if (uploadingImages && !images) {   //', on(PAGE, ['photo', 'summed']), ['photo'], ['summed']),
        brk('الكمّيةُ تُعدّ انتقالاً', page, "touched(draft, 'location_id', 'map_lat', 'map_lng')) {", "touched(draft, 'location_id', 'map_lat', 'map_lng', 'locations')) {", on(PAGE, ['branches', 'summed']), ['branches'], ['summed']),
        brk('الصفرُ المشتركُ يصير «لامحدود»', page, '!isUnlimited && !(_matrixEarly && !stockOfTypes) && !_baseEarly && (', '!isUnlimited && !_isMultiLocEarly && (', on(PAGE, ['zero', 'summed']), ['zero'], ['summed']),
        brk('والأرقامُ من ذاكرة الصفحة', read(REPO), '[next, was] = [withLiveStock(next, was, from.live, from.holds), withLiveStock(was, was, from.live, from.holds)];', 'void from;', on(REPO, ['unheard', 'summed']), ['unheard'], ['summed']),
        brk('الكمّيةُ تلغي الساعات', page, "expiryType === 'hours' && !expiryHours) setExpiryType('stock');", "expiryType === 'hours') setExpiryType('stock');", on(PAGE, ['typedHours', 'summed']), ['typedHours'], ['summed']),
        brk('عددٌ يساوي المتاح يضيع', read(REPO), 'data[0].on_hand !== changes.quantity)', 'false)', on(REPO, ['equal', 'summed']), ['equal'], ['summed']),
        brk('والنوعُ كذلك', read(LIVE), 'const { onHand: _old, ...row } = v;', 'const row = v;', on(LIVE, ['equal', 'summed']), ['equal'], ['summed']),
        brk('خيارٌ بلا اسمٍ يختفي بصمت', page, 'g.choices.some(c => !c.label.trim() && Number(c.price) > 0)', 'false', on(PAGE, ['option', 'summed']), ['option'], ['summed']),
        brk('الرابطُ الذي لم يُقرأ يُحفظ بلا سؤال', page, '&& !(await customConfirm(unreadLinkAsk(isRTL)))) return;', '&& false) return;', on(PAGE, ['unread', 'summed']), ['unread'], ['summed']),
        brk('مكانُ العرض القائم «ليس منها»', read(CAP), '!(live && kept) && ', '', on(CAP, ['above', 'summed']), ['above'], ['summed']),
        brk('كمّياتُ الأنواع تختفي مع الفرع الثاني', page, 'if (!last.many && isMultiLocSel) { keepFirstPlace(last.name); return; }', '', on(PAGE, ['added', 'summed']), ['added'], ['summed']),
        brk('والمحجوزُ لا يُطرح', read(LIVE), "const open = deal.quantity === 'unlimited';", 'const open = false;', on(LIVE, ['held', 'unheard', 'summed']), ['held'], ['unheard', 'summed']),
        brk('ويُطرح من كلّ عرض', read(LIVE), "const open = deal.quantity === 'unlimited';", 'const open = true;', on(LIVE, ['whole', 'summed']), ['whole'], ['summed']),
        brk('الكمّيةُ الأولى صفر', read(ROW), "n === 'unlimited' ? null : n === 0 ? 1 : n", "n === 'unlimited' ? null : n", on(ROW, ['nowhere', 'summed']), ['nowhere'], ['summed']),
        brk('«نفد» لا تُرفع', read(REPO), "if (was.soldOut && next.soldOut === false && !(await clearSoldOut(was)))", 'if (false)', on(REPO, ['mark', 'summed']), ['mark'], ['summed']),
        brk('وتُرفع قبل الحفظ', read(REPO), "        await writeChanged(next, was, status, tried);\n", "        if (was.soldOut && next.soldOut === false) await clearSoldOut(was);\n        await writeChanged(next, was, status, tried);\n", on(REPO, ['mark', 'summed']), ['mark'], ['summed']),
        brk('«بلا حدّ» فوق كمّيةٍ مشتركة', page, 'shared={sharedNow} ', '', on(PAGE, ['oneStock', 'summed']), ['oneStock'], ['summed']),
        brk('والمديرُ يُقفل عليه', page, "const full = user?.userType !== 'admin' && usedNow >= MAX_LOCATIONS;", 'const full = usedNow >= MAX_LOCATIONS;', on(PAGE, ['boss', 'summed']), ['boss'], ['summed']),
        brk('ومجموعُ الفروع يصير كمّيةَ الباقي', page, 'if (all !== undefined) { setQuantity(all); setIsUnlimited(false); } else if', 'if', on(PAGE, ['left1', 'summed']), ['left1'], ['summed']),
        brk('موسمٌ مضى يُظهر المفتاحَ مشغّلاً', page, '!!deal.seasonId && deal.seasonId === platformSettings.seasonCampaign?.seasonId', '!!deal.seasonId', on(PAGE, ['season', 'summed']), ['season'], ['summed']),
        brk('المكانُ بالعربيّة للقارئ بالإنجليزيّة', page, 'geoName(_primaryPlace, language)', "geoName(_primaryPlace, 'ar')", on(PAGE, ['english', 'summed']), ['english'], ['summed']),
        brk('«<» تقطع الوصف', valid, "/<\\/?[a-z][^<>]*>/gi", '/<[^>]*>?/gm', on(VALID, ['less']), ['less'], []),
        brk('والوسمُ يبقى', valid, "/<\\/?[a-z][^<>]*>/gi", '/<\\/?zz>/gi', on(VALID, ['less']), ['less'], []),
    ]) await run();
    console.log(`\n${fail ? '❌' : '✅'} أطرافُ نموذج العرض: ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ ' + (e.stack || e)); process.exitCode = 1; });
