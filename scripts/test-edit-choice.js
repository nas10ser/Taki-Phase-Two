/**
 * test-edit-choice.js — ما اختاره التاجر بيده في نموذج العرض يُكتب، ولو ساوى ما يحسبه النموذجُ وحده (v17.54)
 *
 * النموذجُ يكتب ما تغيّر وحده، ويقيسه بما رُكِّب عند فتحه. وفي ذلك بابٌ: مدّةٌ فارغةٌ تُركَّب سنةً، وما نفد يُركَّب «بلا
 * حدّ»، وعرضٌ بلا مكانٍ يُركَّب في وسط الرياض. فمن اختار أحدَها بيده قيل له «حُفظ» ولم يُكتب. (فحصٌ مستقلّ، قبل النشر.)
 * ومعه: حفظٌ ضاع جوابُه · وصورُ الأنواع بعد حذف صورة · والكمّيةُ المشتركةُ بين الفروع · والمديرُ بلا سقف.
 */
'use strict';
const { open, row, store, STORE, NOW, PAGE } = require('./lib/dealFormWorld');
const { read } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
process.exitCode = 1;

let pass = 0, fail = 0;
const check = (name, ok, more = '') => { if (ok) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}${more ? ` — ${more}` : ''}`); } };

const DAY = 864e5, YEAR = 525600, TOUCHED = 'src/utils/dealTouched.ts', REPO = 'src/repositories/dealRepository.ts';
const OWN = 'https://maps.app.goo.gl/OWN', FAR = 'https://maps.app.goo.gl/NEW', LINKS = { [OWN]: [24.7743, 46.7386], [FAR]: [21.55, 39.17] };
const branch = (id, over = {}) => ({ id, merchantId: 'S1', isActive: true, nameAr: `فرع ${id}`, locationId: null, regionId: 'riyadh', cityId: 'riyadh_city', mapLat: STORE.lat, mapLng: STORE.lng, googleMapsLink: null, ...over });
const HOME = branch('b1', { isPrimary: true }), B2 = branch('b2', { mapLat: 24.9, mapLng: 46.6 }), B3 = branch('b3', { mapLat: 24.6, mapLng: 46.9 });
const spot = (id, b, over = {}) => ({ id, locationId: null, name: b.nameAr, lat: b.mapLat, lng: b.mapLng, region: 'riyadh', city: 'riyadh_city', ...over });
const MAIN = spot('primary', HOME, { googleMapsLink: OWN });
const ENDED = { created_at: NOW - 3 * DAY, status: 'expired' }, EMPTY = { quantity: 0, on_hand: 0 };
const TYPES = [{ id: 'v1', label: 'صغير', price: 10, qty: 0, onHand: 0 }, { id: 'v2', label: 'كبير', price: 15, qty: 0, onHand: 0 }];

const wrong = (...list) => list.filter(([, got, want = true]) => JSON.stringify(got) !== JSON.stringify(want)).map(([name, got]) => `${name}: ${JSON.stringify(got)}`).join(' · ');
/** زرٌّ نصُّه هذا وحده (بعد أيقونته)، يُضغط. */
const tap = async (w, label, nth = 0) => {
    const found = w.ui.all((n) => n.type === 'button' && !n.props.disabled && w.ui.words(n).trim().replace(/^[^\u0600-\u06FFA-Za-z]+/, '') === label);
    if (!found.length) throw new Error(`لا زرَّ «${label}»`);
    w.ui.tap(found.at(nth)); await w.go(60);
};
const type = async (w, hint, now) => { w.ui.type(w.ui.input(hint), now); await w.go(60); };
const unlimited = async (w) => {
    const label = w.ui.all((n) => n.type === 'label' && w.ui.words(n).trim() === 'لامحدود')[0], inside = [];
    const dig = (n) => { if (Array.isArray(n)) n.forEach(dig); else if (n && n.props) { if (n.props.type === 'checkbox') inside.push(n); dig(n.props.children); } };
    dig(label); inside[0].props.onChange({ target: { checked: true } }); await w.go(60);
};
/** يُفتح العرضُ من «عروضي»، ويفعل التاجرُ ما يفعل، ويُحفظ. */
const after = async (over, o, act, button = 'PUBLISH') => {
    const w = open({ user: store(), links: LINKS, branches: [HOME, B2, B3], cap: 3, ...o, rows: [row(over)] });
    await w.go(2500); await w.edit('D1'); await w.go(1500); await act(w);
    await w.press(w[button], 1000); w.saved = w.ui.has('تم الحفظ بنجاح'); w.now = w.rows.get('D1');
    return w;
};
const columns = (w) => w.log.writes.map((x) => Object.keys(x.value).sort().join()).join(' | ');
const done = (w, ...list) => { const text = wrong(['حُفظ', w.saved], ['قيل', w.log.said, []], ...list); w.ui.close(); return text; };
const life = (w) => [w.now.expiry_type, w.now.expires_in_minutes, w.now.created_at >= NOW, w.now.status];
const stock = (w) => [w.now.is_unlimited, w.now.quantity];
const totalLabel = 'كمّية واحدة لكل المواقع';

const CASES = {
    year: ['عرضٌ انتهى يُجدَّد «بالكمية»: مدّتُه سنةٌ من الآن، لا مدّتُه التي انتهت', async (o) => {
        const w = await after(ENDED, o, async (x) => { await tap(x, 'بالكمية'); });
        return done(w, ['العمر', life(w), ['stock', YEAR, true, 'active']]);
    }],
    days: ['ومن كتب ٣٦٥ يوماً كُتبت له', async (o) => {
        const w = await after(ENDED, o, async (x) => { await tap(x, 'بالأيام'); await type(x, 'مثال: 30 يوماً', '365'); });
        return done(w, ['العمر', life(w), ['duration', YEAR, true, 'active']]);
    }],
    left: ['وأيّامٌ كُتبت ثمّ اختير «بالكمية»: العمرُ للكمّية', async (o) => {
        const w = await after({}, o, async (x) => { await tap(x, 'تغيير المدة'); await tap(x, 'بالأيام'); await type(x, 'مثال: 30 يوماً', '3'); await tap(x, 'بالكمية'); });
        return done(w, ['العمر', life(w), ['stock', YEAR, true, 'active']]);
    }],
    open: ['ومن نفدت كمّيتُه وجعلها «لامحدود» صارت كذلك', async (o) => {
        const w = await after(EMPTY, o, unlimited);
        return done(w, ['الكمّية', stock(w), [true, null]]);
    }],
    types: ['وكذلك الأنواعُ التي نفدت وأُفرغت كمّياتُها', async (o) => {
        const w = await after({ ...EMPTY, variants: TYPES, original_price: 10, discounted_price: 10 }, o, async (x) => { await x.fill('0', ''); await x.fill('0', ''); });
        return done(w, ['الكمّية', stock(w), [true, null]], ['الأنواع', (w.now.variants || []).map((v) => v.qty ?? null), [null, null]]);
    }],
    town: ['وعرضٌ بلا مكانٍ اختير له الرياض: يُكتب', async (o) => {
        const w = await after({ location_id: null, map_lat: null, map_lng: null, region: null, city: null, google_maps_link: null }, o, async (x) => {
            if (x.ui.buttons('تغيير الموقع').length) await x.ui.press('تغيير الموقع'); await x.pick('اختر المنطقة', 'riyadh'); await x.pick('اختر المدينة', 'riyadh_city');
        });
        return done(w, ['المكان', [w.now.region, w.now.city, Math.round(w.now.map_lat)], ['riyadh', 'riyadh_city', 25]]);
    }],
    hurry: ['رابطٌ ثمّ دبّوسٌ ثمّ حفظٌ في الحال: مكانُه الدبّوس، والرابطُ البعيدُ لا يبقى', async (o) => {
        const w = await after({}, o, async (x) => { await x.ui.press('تغيير الموقع'); await x.fill(OWN, FAR); await x.tapMap(24.7, 46.7); });
        return done(w, ['المكان', [w.now.map_lat, w.now.map_lng, w.now.google_maps_link], [24.7, 46.7, null]]);
    }],
    lostAnswer: ['حفظٌ وصل وضاع جوابُه، ثمّ أعاد التاجرُ ما كان: يُكتب ما كان', async (o) => {
        let lost = true;
        const w = await after({}, { ...o, lose: () => lost }, async (x) => {
            await x.fill('وصف', 'وصف جديد'); await x.press(x.PUBLISH, 1000);
            x.half = [x.rows.get('D1').description, x.log.said.length]; x.log.said.length = 0; lost = false;
            await x.fill('وصف جديد', 'وصف');
        });
        return done(w, ['وصل الأوّل وقيل إنه تعذّر', w.half, ['وصف جديد', 1]], ['الوصف', w.now.description, 'وصف']);
    }],
    admin: ['المديرُ بلا سقف: عرضُه في خمسة مواقعَ يُفتح ويُحفظ كما هو', async (o) => {
        const five = [HOME, B2, B3, branch('b4', { mapLat: 24.5, mapLng: 46.5 }), branch('b5', { mapLat: 24.4, mapLng: 46.4 })];
        const over = { locations: [MAIN, ...five.slice(1).map((b) => spot(b.id, b))], loc_qty_mode: 'shared', quantity: 9, on_hand: 9, initial_quantity: 9 };
        const w = await after(over, { ...o, user: store({ userType: 'admin' }), branches: five }, async (x) => { await x.fill('وصف', 'وصف جديد'); });
        return done(w, ['كُتب', columns(w), 'description'], ['المواقع', w.now.locations.length, 5]);
    }],
    order: ['وفروعٌ وصلت بترتيبٍ آخر لا تُعدّ تعديلاً', async (o) => {
        const w = await after({ locations: [MAIN, spot('b3', B3), spot('b2', B2)], loc_qty_mode: 'shared', quantity: 9, on_hand: 9, initial_quantity: 9 }, o, async (x) => { await x.fill('وصف', 'وصف جديد'); });
        return done(w, ['كُتب', columns(w), 'description']);
    }],
    pictures: ['حُذفت صورة: كلُّ نوعٍ يبقى على صورته هو، ونوعُ المحذوفة بلا صورة', async (o) => {
        const variants = [0, 1, 2, undefined].map((imageIndex, i) => ({ id: `v${i}`, label: `نوع ${i}`, price: 10, imageIndex }));
        const w = await after({ images: ['a', 'b', 'c'], variants, original_price: 10, discounted_price: 10 }, o, async (x) => {
            x.ui.tap(x.ui.all((n) => n.props?.['aria-label'] === 'حذف الصورة')[1]); await x.go(60);
        });
        return done(w, ['كُتب', columns(w), 'images,variants'], ['الصور', [w.now.images, w.now.variants.map((v) => v.imageIndex ?? null)], [['a', 'c'], [0, null, 1, null]]]);
    }],
    shared: ['كمّيةٌ واحدةٌ لفرعين: خانتُها أمامه، وما يكتبه فيها يُحفظ', async (o) => {
        let seen = [];
        const over = { locations: [MAIN, spot('b2', B2)], loc_qty_mode: 'shared', quantity: 5, on_hand: 7, initial_quantity: 7 };
        const w = await after(over, o, async (x) => { seen = [x.ui.has(totalLabel)]; await x.fill('7', ''); seen.push(x.ui.has(totalLabel)); await type(x, 'مثال: 50', '20'); });
        return done(w, ['الخانة', seen, [true, true]], ['كُتب', columns(w), 'initial_quantity,quantity'], ['الكمّية', stock(w), [false, 20]]);
    }],
    sharedOut: ['ومن نفدت كمّيتُه المشتركةُ وينتهي بها يجد أين يكتب الجديدة', async (o) => {
        const w = await after({ ...ENDED, ...EMPTY, expiry_type: 'stock', expires_in_minutes: YEAR, created_at: NOW - DAY, status: 'active', locations: [MAIN, spot('b2', B2)], loc_qty_mode: 'shared' }, o, async (x) => { await type(x, 'مثال: 50', '8'); });
        return done(w, ['الكمّية', stock(w), [false, 8]]);
    }],
    leftover: ['ومن أزال فرعاً له كمّيةٌ ومسح كمّيةَ غيره: خانةُ العرض أمامه بما سيُحفظ', async (o) => {
        const of = (n) => ({ quantity: n, onHand: n, initialQuantity: n }), over = { locations: [{ ...MAIN, ...of(3) }, spot('b2', B2, of(6)), spot('b3', B3, of(3))], loc_qty_mode: 'per_location', quantity: 12, on_hand: 12, initial_quantity: 12 }; let seen = [];
        const w = await after(over, { ...o, branches: [HOME, B2, B3], cap: 3 }, async (x) => {
            await tap(x, 'فرع b2'); for (let i = 0; i < x.ui.inputs('الكمية').length; i++) { x.ui.type(x.ui.inputs('الكمية')[i], ''); await x.go(60); }
            seen = [x.ui.has(totalLabel), String(x.ui.input('مثال: 50')?.props.value)];
        });
        return done(w, ['الخانة', seen, [true, '12']], ['وحُفظ', w.now.quantity, 12]);
    }],
    apart: ['ومن كتب كمّيةً لفرعٍ بعينه، أو لم يكتب كمّيةً أصلاً، لا تُعرض له', async (o) => {
        const over = { locations: [MAIN, spot('b2', B2)], loc_qty_mode: 'shared', quantity: 5, on_hand: 5, initial_quantity: 5 }; let seen = [];
        const w = await after(over, o, async (x) => {
            await tap(x, 'أضف كمية'); await type(x, 'الكمية', '3'); await tap(x, 'فرع b2', -1); await x.go(60); seen = [x.ui.has(totalLabel)];
        });
        const free = open({ user: store(), links: LINKS, branches: [HOME, B2], cap: 3, ...o, rows: [row({ ...over, quantity: null, on_hand: null, initial_quantity: null, is_unlimited: true })] });
        await free.go(2500); await free.edit('D1'); await free.go(500); seen.push(free.ui.has(totalLabel)); free.ui.close();
        return done(w, ['الخانة', seen, [false, false]], ['الفرعان', w.now.locations.map((l) => l.quantity ?? null), [null, 3]]);
    }],
    words: ['وسعرٌ صفرٌ يُقال عنه بالإنجليزيّة ما يُقال بالعربيّة', async (o) => {
        const w = open({ user: store(), branches: [HOME], ...o, language: 'en', rows: [row()] }); await w.go(2500); await w.edit('D1'); await w.go(500); await w.fill('20', '0');
        const text = wrong(['النصّ', w.ui.has('The price must be greater than zero')], ['ولا «خصم»', w.ui.has('Discount price'), false]); w.ui.close(); return text;
    }],
};

const run = async (o = {}, only = Object.keys(CASES)) => {
    const got = {};
    for (const key of only) { try { got[key] = await CASES[key][1](o); } catch (e) { got[key] = `رمى: ${e.message}`; } }
    return got;
};

(async () => {
    console.log('\n✍️  ما اختاره التاجر بيده يُكتب\n');
    const real = await run();
    for (const [key, what] of Object.entries(real)) check(CASES[key][0], !what, what);

    console.log('\n🔨 كسراتٌ متعمَّدة');
    const brk = makeBreakOf(check);
    for (const [name, file, from, to, fall, stay] of [
        ['ما لُمس يُقاس بما رُكِّب: المدّة', TOUCHED, '    ...(renewed && {', '    ...(false && {', ['year', 'days'], ['open']],
        ['والكمّية', TOUCHED, '    ...((renewed || then.stock !== now.stock) && {', '    ...(false && {', ['open', 'types'], ['town']],
        ['والمكان', TOUCHED, '    ...(then.place !== now.place && {', '    ...(false && {', ['town'], ['open']],
        ['أيّامٌ متروكةٌ تُحسب مع «بالكمية»', PAGE, "return expiryType === 'stock' || !finalDays ? 525600 :", 'return !finalDays ? 525600 :', ['left'], ['year', 'days']],
        ['الرابطُ يُقرأ من رسمةٍ مضت', PAGE, 'link: here() ? linkNow.current : googleMapsLink,', 'link: googleMapsLink,', ['hurry'], ['town']],
        ['وما ضاع جوابُه لا يُعاد', PAGE, "forcePublish ? 'active' : undefined, missed ?? undefined)", "forcePublish ? 'active' : undefined)", ['lostAnswer'], ['open']],
        ['المديرُ يُنزع من عرضه', PAGE, "if (user?.userType === 'admin') return;", '', ['admin'], ['order']],
        ['والصورُ تتقدّم وحدها', PAGE, '{ ...v, imageIndex: v.imageIndex === idx ? undefined : v.imageIndex - 1 }', 'v', ['pictures'], ['shared']],
        ['الكمّيةُ المشتركةُ بلا خانة', PAGE, '!isMultiLocSel || sharedStock) && (', '!isMultiLocSel) && (', ['shared', 'sharedOut'], ['apart']],
        ['وتختفي وهو يمسحها', PAGE, 'const sharedStock = isMultiLocSel && sharedAt === formNo ', "const sharedStock = isMultiLocSel && quantity !== '' ", ['shared'], ['apart']],
        ['وتُعرض معها كمّيةُ كلّ فرع', PAGE, "&& !(variantLocGroups['__base__'] || []).some(g => qtyGiven(g.qty) && g.locs.some(k => selectedBranches.some(b => b.key === k)));", ';', ['apart'], ['shared']],
        ['وكمّيةُ فرعٍ أُزيل تُخفيها', PAGE, ' && g.locs.some(k => selectedBranches.some(b => b.key === k))', '', ['leftover'], ['shared', 'apart']],
    ]) {
        await brk(name, read(file), from, to, async (broken) => Object.fromEntries(Object.entries(await run({ patched: { [file]: broken } }, [...fall, ...stay])).map(([k, v]) => [k, !v])), fall, stay)();
    }
    check('كلُّ حالةٍ لها كسرة أو نصٌّ واحد', Object.keys(CASES).length === 16);
    console.log(`\n${fail ? '❌' : '✅'} اختيارُ التاجر: ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌', e); process.exitCode = 1; });
