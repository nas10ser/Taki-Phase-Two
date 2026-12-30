#!/usr/bin/env node
/**
 * عرضٌ منشورٌ في عدّة مواقع يُعدَّل: لا يسقط منه موقعٌ لم يمسّه التاجر (v17.45 ثمّ v17.54).
 * ══════════════════════════════════════════════════════════════════
 * كان الحفظُ يبني مواقعَ العرض من فروع المتجر المحمَّلة وحدها. فإن لم تصل القائمةُ (قِيس في المتصفّح بحجب قراءتها)
 * حُفظ عرضٌ بستّة مواقعَ بموقعٍ واحد، بلا كلمة. هنا لوحةُ التاجر الحقيقيّة: يُفتح عرضٌ بأربعة مواقع، وتُغيَّر كمّيةُ
 * واحدٍ منها، ويُقرأ ما كُتب في الجدول — وقارئُ الفروع نفسُه، والخادمُ وحده وهميّ.
 */
'use strict';
const { makeLoader, read } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
const { open, row } = require('./lib/dealFormWorld');

process.exitCode = 1;
let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const DASH = 'src/pages/SellerDashboard.tsx', PLACES = 'src/utils/dealPlaces.ts', BRANCHES = 'src/repositories/branchRepository.ts';

const at = (n) => ({ lat: 24 + n / 10, lng: 46 + n / 10 });
const place = (n, over = {}) => ({ id: `b${n}`, name: `فرع ${n}`, ...at(n), region: 'riyadh', city: 'riyadh_city', quantity: n, onHand: n, initialQuantity: n, ...over });
const branch = (n, over = {}) => ({ id: `b${n}`, merchantId: 'S1', isActive: true, nameAr: `فرع ${n}`, locationId: null, regionId: 'riyadh', cityId: 'riyadh_city', mapLat: at(n).lat, mapLng: at(n).lng, googleMapsLink: null, ...over });
const LINK3 = 'https://maps.app.goo.gl/B3';
/** أربعةُ مواقع، كمّيةُ كلٍّ منها رقمُه: الأساسيُّ وفرعٌ برابطه وفرعٌ في مولّ. */
const deal = (over = {}) => row({
    map_lat: at(1).lat, map_lng: at(1).lng, location_id: 'custom_1', google_maps_link: null, loc_qty_mode: 'per_location', quantity: 10, on_hand: 10, initial_quantity: 10,
    locations: [place(1, { id: 'primary', name: 'الأساسي' }), place(2), place(3, { googleMapsLink: LINK3 }), place(4, { locationId: 'mall-4' })], ...over,
});
const all = [branch(2), branch(3), branch(4, { locationId: 'mall-4' })];

/** يفتح العرضَ، ويفعل `touch`، وينشر: ما عُرض من مواقعه، وما كُتب منها. */
const edit = async (o, { branches = all, touch = async () => {}, late, over } = {}) => {
    const w = open({ cap: 6, branches: late ? [] : branches, rows: [deal(over)], search: '?edit=D1', ...o });
    await w.go(2500);
    if (late) { w.app.branches = branches; await w.arrive(); }
    const listed = () => {
        const lines = w.ui.lines(), a = lines.findIndex((l) => l.startsWith('مواقع هذا العرض:')), z = lines.findIndex((l) => l.includes('الكمية لكل موقع'));
        return a < 0 ? [] : lines.slice(a, z < 0 ? undefined : z).filter((l) => /^(✅|➕) فرع/.test(l));
    };
    const drawn = listed();
    // خانةٌ اختفت مع موقعها: لا يُغيَّر شيء، ويسقط الفحصُ بما كُتب
    await touch(w, listed).catch((e) => { if (!/لا خانةَ/.test(e.message)) throw e; });
    await w.press(w.PUBLISH);
    const wrote = w.log.writes[0]?.value || {};
    return { w, drawn, wrote, columns: Object.keys(wrote).sort().join(), ids: (wrote.locations || []).map((l) => `${l.id}=${l.quantity}`).join(' '), of: (id) => (wrote.locations || []).find((l) => l.id === id) };
};
/** كمّيةُ الفرع الثاني تصير سبعاً. */
const seven = async (w) => w.fill('2', '7');
/** ضغطةٌ على فرعٍ في «مواقع هذا العرض». */
const tap = async (w, name) => { w.ui.tap(w.ui.buttons(name)[0]); await w.go(50); };
const FULL = 'primary=1 b2=7 b3=3 b4=4', CHOSEN = '✅ فرع 2،✅ فرع 3،✅ فرع 4';

const cases = async (patched = {}) => {
    const o = { patched };
    const answers = { data: [], error: null };
    const chain = new Proxy({}, { get: (_, k) => (k === 'then' ? (ok) => ok(answers) : () => chain) });
    const load = makeLoader({ patched, stubs: { 'services/supabaseClient': { supabase: { from: () => chain } } }, globals: { console: { ...console, error() {} } } });
    const { withDealPlaces, chipId } = load(PLACES), { branchRepository } = load(BRANCHES);

    const here = await edit(o, { touch: seven }), gone = await edit(o, { branches: [], touch: seven }), some = await edit(o, { branches: all.slice(0, 1), touch: seven });
    const quiet = await edit(o, {}), named = [branch(2, { nameAr: 'فرع الواجهة' }), ...all.slice(1)], moved = [branch(2, { mapLat: 25.5, mapLng: 47.5 }), ...all.slice(1)];
    const renamed = await edit(o, { branches: named }), renamedLate = await edit(o, { branches: named, late: true }), shifted = await edit(o, { branches: moved });
    const again = await edit(o, { branches: [branch(2, { id: 'new-id' }), ...all.slice(1)], touch: seven });
    let after = [];
    const less = await edit(o, { touch: async (w, listed) => { await tap(w, 'فرع 3'); after = listed(); } });
    const single = await edit(o, { over: { locations: null, loc_qty_mode: null }, touch: async (w) => w.fill('10', '12') });
    const english = await edit({ ...o, language: 'en' }, { branches: [] });
    const chips = [{ key: 'geo:1,1', label: 'أ', branchId: 'x' }], before = JSON.stringify(chips), merged = withDealPlaces(chips, [{ id: 'z', lat: 1, lng: 1 }]);

    let threw = false, kept = null;
    answers.data = null; answers.error = { message: 'down' };
    try { kept = await branchRepository.listByMerchant('s1'); } catch { threw = true; }
    answers.data = [{ id: 'b9', merchant_id: 's1', name_ar: 'ت', is_active: true }]; answers.error = null;
    const read1 = await branchRepository.listByMerchant('s1');

    return {
        arrived: here.ids === FULL && here.drawn.join('،') === CHOSEN && here.columns === 'initial_quantity,locations,quantity' && here.wrote.quantity === 15,
        missing: gone.ids === FULL && gone.drawn.join('،') === CHOSEN,
        whole: JSON.stringify(gone.of('b4')) === JSON.stringify({ id: 'b4', locationId: 'mall-4', name: 'فرع 4', ...at(4), region: 'riyadh', city: 'riyadh_city', quantity: 4, initialQuantity: 4 }),
        link: here.of('b3')?.googleMapsLink === LINK3 && gone.of('b3')?.googleMapsLink === LINK3 && here.of('b2')?.googleMapsLink === undefined,
        partial: some.ids === FULL && some.drawn.join('،') === CHOSEN,
        quiet: quiet.w.log.writes.length === 0 && english.w.log.writes.length === 0,
        renamed: [renamed, renamedLate].every((r) => r.columns === 'locations' && r.of('b2').name === 'فرع الواجهة' && r.ids === 'primary=1 b2=2 b3=3 b4=4'),
        moved: shifted.columns === 'locations' && shifted.of('b2').lat === 25.5 && shifted.of('b3').lat === at(3).lat,
        sameSpot: again.ids === FULL && again.drawn.length === 3,
        removed: less.ids === 'primary=1 b2=2 b4=4' && after.join('،') === '✅ فرع 2،➕ فرع 3،✅ فرع 4',
        single: single.columns === 'initial_quantity,quantity' && single.wrote.quantity === 12,
        pure: JSON.stringify(chips) === before && merged.length === 1 && chipId(merged[0]) === 'z' && withDealPlaces(chips, []) === chips,
        throws: threw && kept === null,
        reads: read1.length === 1 && read1[0].id === 'b9',
    };
};

(async () => {
    console.log('\n📍 تعديلُ عرضٍ منشورٍ في عدّة مواقع\n');
    const NAMES = {
        arrived: 'الفروعُ محمَّلة: تغيّرت كمّيةُ واحدٍ، وبقي غيرُه بكمّيته',
        missing: 'لم تصل الفروع: كلُّ موقعٍ للعرض يبقى معروضاً ومختاراً ويُحفظ',
        whole: 'والموقعُ يُحفظ كاملاً: الاسمُ والدبّوسُ والمولُ والمنطقةُ والمدينةُ والكمّية',
        link: 'ورابطُ خريطة الفرع يبقى معه',
        partial: 'وصل بعضُها: لا يسقط الباقي ولا يتكرّر الموجود',
        quiet: 'من لم يغيّر شيئاً لا يُكتب له شيء — وبالإنجليزيّة كذلك',
        renamed: 'اسمُ الفرع الجديدُ يُكتب مع الحفظ، وصلت الفروعُ قبل فتحه أو بعده',
        moved: 'وفرعٌ نقله التاجرُ يتبعه العرضُ مع الحفظ، وغيرُه في مكانه',
        sameSpot: 'فرعٌ حُذف وأُعيد حفظُه في الموضع نفسِه: موقعٌ واحدٌ بمعرّفه في العرض',
        removed: 'وما ألغى التاجرُ اختيارَه يخرج وحده، ويبقى معروضاً ليُعيده',
        single: 'عرضٌ بموقعٍ واحدٍ لا يكتسب مواقع',
        pure: 'قائمةُ مواقع المتجر لا تُمسّ',
        throws: 'قراءةُ الفروع إن تعذّرت لا تُجيب بقائمةٍ فارغة',
        reads: 'وقراءتُها الناجحةُ كما هي',
    };
    const got = await cases();
    for (const [k, name] of Object.entries(NAMES)) check(name, got[k] === true, `${k} = ${got[k]}`);

    const B = makeBreakOf(check);
    const br = (name, file, from, to, mustFail, mustPass) => B(name, read(file), from, to, (src) => cases({ [file]: src }), mustFail, mustPass);
    console.log('\n🔨 كسراتٌ متعمَّدة');
    for (const run of [
        br('المواقعُ من فروع المتجر وحدها (العيبُ نفسُه)', DASH, 'withDealPlaces(storeLocationChips, dealPlaces)', 'storeLocationChips', ['missing', 'partial', 'sameSpot'], ['arrived', 'moved', 'throws']),
        br('مواقعُ العرض لا تُحفظ عند فتحه', DASH, 'setExtraLocKeys(extras.map(l => l.id)); setDealPlaces(extras);', 'setExtraLocKeys(extras.map(l => l.id));', ['missing', 'partial', 'sameSpot'], ['arrived', 'throws']),
        br('المعرّفُ في القائمة غيرُ المحفوظ في العرض', PLACES, 'c.placeId || c.branchId || c.key', 'c.branchId || c.key', ['missing', 'sameSpot', 'pure'], ['arrived', 'moved', 'throws']),
        br('الموقعُ يُضاف ولو كان فرعُه معروضاً', PLACES, 'if (same) { same.placeId = same.placeId || p.id; continue; }', '', ['arrived', 'partial', 'sameSpot'], ['missing', 'throws']),
        br('الموضعُ نفسُه لا يُعرف إلّا بمعرّف الفرع', PLACES, ' || out.find(c => c.key === key)', '', ['sameSpot', 'pure'], ['arrived', 'missing']),
        br('الموقعُ المضافُ بلا دبّوسه', PLACES, 'cityId: p.city, lat: p.lat, lng: p.lng,', 'cityId: p.city,', ['whole'], ['throws', 'single']),
        br('القائمةُ الأصليّةُ تُعدَّل في مكانها', PLACES, 'chips.map(c => ({ ...c }))', 'chips', ['pure'], ['arrived', 'missing']),
        br('رابطُ خريطة الفرع يسقط', DASH, '...(before?.googleMapsLink && ', '...(null && before?.googleMapsLink && ', ['link'], ['arrived', 'renamed']),
        br('اسمُ الفرع الجديدُ يُنسى إن وصل قبل فتح النموذج', DASH, 'locations: placesAsStored(drawn.locations, deal!.locations)', 'locations: drawn.locations', ['renamed', 'moved'], ['arrived', 'quiet', 'missing']),
        br('والمكانُ الجديدُ يُنسى', PLACES, 'lat: s.lat ?? l.lat, lng: s.lng ?? l.lng', 'lat: l.lat, lng: l.lng', ['moved'], ['renamed', 'quiet']),
        br('اسمُ الموقع الأساسيّ يتبدّل بلغة الشاشة', DASH, "|| (placeKept && was?.locations?.find(l => l.id === 'primary')?.name)", '', ['quiet'], ['renamed', 'link']),
        br('قراءةٌ متعذّرةٌ تُجيب بقائمةٍ فارغة', BRANCHES, "console.error('branches list error', error);\n            throw error;", "console.error('branches list error', error);\n            return [];", ['throws'], ['reads', 'arrived']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ ' + (e.stack || e)); process.exitCode = 1; });
