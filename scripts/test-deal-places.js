#!/usr/bin/env node
/**
 * عرضٌ منشورٌ في عدّة مواقع يُعدَّل: لا يسقط منه موقعٌ لم يمسّه التاجر (v17.45).
 * ══════════════════════════════════════════════════════════════════
 * كان الحفظُ يبني مواقعَ العرض من فروع المتجر المحمَّلة وحدها. فإن لم تصل القائمةُ (قِيس في المتصفّح بحجب قراءتها)
 * حُفظ عرضٌ بستّة مواقعَ بموقعٍ واحد، بلا كلمة. تُشغَّل هنا قطعُ `SellerDashboard.tsx` كما تُشحن: فتحُ العرض للتعديل،
 * وقائمةُ المواقع، وبناءُ ما يُحفظ — وقارئُ الفروع نفسُه، والخادمُ وحده وهميّ.
 */
'use strict';
const { makeLoader, read } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

process.exitCode = 1;
let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const DASH = 'src/pages/SellerDashboard.tsx', PLACES = 'src/utils/dealPlaces.ts', BRANCHES = 'src/repositories/branchRepository.ts', FORM = 'src/pages/__dealPlacesForm.tsx';

/** القطعُ الأربعُ من اللوحة بنصّها، في دالّةٍ تأخذ ما حولها. */
const formOf = (source) => {
    const cut = (from, to, keep = false) => {
        const a = source.indexOf(from), z = source.indexOf(to, a);
        if (a < 0 || z < a) throw new Error(`لم تُوجد القطعة: ${from.slice(0, 60)}`);
        return source.slice(a, keep ? z + to.length : z);
    };
    return `import { qtyGiven } from '../utils/locationQty';
import { chipId, withDealPlaces, type LocationChip } from '../utils/dealPlaces';
import { locKey } from '../utils/dealRenewal';
const LOCATIONS: any[] = [], CITIES: any[] = [];
export const edit = ({ deal, branches, activeLocationsList = [], primaryKey, unpick = [] }: any) => {
    const React = { useMemo: (fn: any) => fn() }, user = { id: 's1' }, isRTL = true, locNameOf = (d: any) => d.name;
    const locKeyOf = (d: any) => locKey(d.locationId, d.mapLocation?.lat, d.mapLocation?.lng);
    let extraLocKeys: string[] = [], dealPlaces: any[] = [], variantLocGroups: any = {};
    const setExtraLocKeys = (v: any) => { extraLocKeys = v; }, setDealPlaces = (v: any) => { dealPlaces = v; }, setVariantLocGroups = (v: any) => { variantLocGroups = v; };
${cut('        if (deal.locations && deal.locations.length > 1) {', '        openedStock.current = fullStock(deal);')}
${cut('    const storeLocationChips: LocationChip[] = React.useMemo(() => {', '    const currentCandidateKey = locKeyOf({')}
    const currentCandidateKey = primaryKey, listed = mergedLocationChips.map((c: any) => c.label), topCard = storeLocationChips.length;
    extraLocKeys = extraLocKeys.filter((k) => !unpick.includes(k));
${cut('    const cellFromGroups = (vId: string, branchKey: string)', '    const locationIsExisting = ')}
    const _droppedLocKeys = new Set<string>(), completeVariants: any[] = deal.variants || [];
    const locationId = null, selectedCity = '', finalLat = deal.mapLocation.lat, finalLng = deal.mapLocation.lng, derivedGeo: any = {}, googleMapsLink = '';
${cut('        const multiOthers = mergedLocationChips.filter(', 'dealLocations = [primaryLoc, ...rest];\n        }', true)}
    return { saved: dealLocations, listed, topCard };
};
`;
};

const at = (n) => ({ lat: 24.7 + n / 100, lng: 46.7 + n / 100 });
const branch = (n, over = {}) => ({ id: `b${n}`, merchantId: 's1', isActive: true, nameAr: `فرع ${n}`, mapLat: at(n).lat, mapLng: at(n).lng, ...over });
const place = (n, over = {}) => ({ id: `b${n}`, locationId: null, name: `فرع ${n}`, ...at(n), region: 'riyadh', city: 'riyadh_city', quantity: n, onHand: n, ...over });
const DEAL = {
    mapLocation: at(1), locQtyMode: 'per_location',
    locations: [{ id: 'primary', name: 'الأساسي', ...at(1), quantity: 1, onHand: 1 }, place(2), place(3), place(4, { locationId: 'mall-4' })],
};
const PRIMARY = 'geo:24.71,46.71';
const idsOf = (r) => (r.saved || []).map((l) => `${l.id}=${l.quantity}`).join(' ');

const cases = async (patched = {}) => {
    const { [DASH]: dash, ...rest } = patched;
    const answers = { data: [], error: null };
    const chain = new Proxy({}, { get: (_t, k) => (k === 'then' ? (ok) => ok(answers) : () => chain) });
    const load = makeLoader({
        stubs: { 'services/supabaseClient': { supabase: { from: () => chain } } },
        globals: { console: { ...console, error() {} } },
        patched: { ...rest, [FORM]: formOf(dash || read(DASH)) },
    });
    const { edit } = load(FORM), { withDealPlaces, chipId } = load(PLACES), { branchRepository } = load(BRANCHES);
    const open = (o) => edit({ deal: DEAL, branches: [], primaryKey: PRIMARY, ...o });
    const all = [2, 3, 4].map((n) => branch(n, n === 4 ? { locationId: 'mall-4' } : {}));
    const FULL = 'primary=1 b2=2 b3=3 b4=4';

    const here = open({ branches: all }), gone = open({}), late = open({ branches: all.slice(0, 1) });
    const renamed = open({ branches: [branch(2, { nameAr: 'فرع الواجهة' }), ...all.slice(1)] });
    const again = open({ branches: [branch(2, { id: 'new-id' }), ...all.slice(1)] });
    const less = open({ unpick: ['b3'] });
    const single = edit({ deal: { mapLocation: at(1), locations: null }, branches: all, primaryKey: PRIMARY });
    const chips = [{ key: 'geo:1,1', label: 'أ', branchId: 'x' }], before = JSON.stringify(chips), merged = withDealPlaces(chips, [{ id: 'z', lat: 1, lng: 1 }]);

    let threw = false, kept = null;
    answers.data = null; answers.error = { message: 'down' };
    try { kept = await branchRepository.listByMerchant('s1'); } catch { threw = true; }
    answers.data = [{ id: 'b9', merchant_id: 's1', name_ar: 'ت', is_active: true }]; answers.error = null;
    const read1 = await branchRepository.listByMerchant('s1');

    return {
        arrived: idsOf(here) === FULL && here.listed.length === 3 && here.topCard === 3,
        missing: idsOf(gone) === FULL && gone.listed.join('،') === 'فرع 2،فرع 3،فرع 4',
        whole: JSON.stringify((gone.saved || [])[3]) === JSON.stringify({ id: 'b4', locationId: 'mall-4', name: 'فرع 4', ...at(4), region: 'riyadh', city: 'riyadh_city', quantity: 4, initialQuantity: 4 }),
        partial: idsOf(late) === FULL && late.listed.length === 3,
        topCard: gone.topCard === 0 && late.topCard === 1,
        renamed: renamed.saved?.[1].name === 'فرع الواجهة' && idsOf(renamed) === FULL,
        sameSpot: idsOf(again) === FULL && again.listed.length === 3,
        removed: idsOf(less) === 'primary=1 b2=2 b4=4' && less.listed.length === 3,
        single: single.saved === undefined && single.listed.length === 3,
        pure: JSON.stringify(chips) === before && merged.length === 1 && chipId(merged[0]) === 'z' && withDealPlaces(chips, []) === chips,
        throws: threw && kept === null,
        reads: read1.length === 1 && read1[0].id === 'b9',
    };
};

(async () => {
    console.log('\n📍 تعديلُ عرضٍ منشورٍ في عدّة مواقع\n');
    const NAMES = {
        arrived: 'الفروعُ محمَّلة: تُحفظ المواقعُ كما كانت، بكمّية كلٍّ منها',
        missing: 'لم تصل الفروع: كلُّ موقعٍ للعرض يبقى معروضاً ومختاراً ويُحفظ',
        whole: 'والموقعُ يُحفظ كاملاً: الاسمُ والدبّوسُ والمولُ والمنطقةُ والمدينةُ والكمّية',
        partial: 'وصل بعضُها: لا يسقط الباقي ولا يتكرّر الموجود',
        topCard: 'بطاقةُ «مواقعك» تبقى لمواقع المتجر وحدها',
        renamed: 'اسمُ الفرع الجديدُ يسبق الاسمَ المحفوظَ في العرض',
        sameSpot: 'فرعٌ حُذف وأُعيد حفظُه في الموضع نفسِه: موقعٌ واحدٌ بمعرّفه في العرض',
        removed: 'وما ألغى التاجرُ اختيارَه يخرج وحده، ويبقى معروضاً ليُعيده',
        single: 'عرضٌ بموقعٍ واحدٍ لا يكتسب مواقع',
        pure: 'قائمةُ مواقع المتجر لا تُمسّ',
        throws: 'قراءةُ الفروع إن تعذّرت لا تُجيب بقائمةٍ فارغة',
        reads: 'وقراءتُها الناجحةُ كما هي',
    };
    const got = await cases();
    for (const [k, name] of Object.entries(NAMES)) check(name, got[k] === true);

    const B = makeBreakOf(check);
    const br = (name, file, from, to, mustFail, mustPass) => B(name, read(file), from, to, (src) => cases({ [file]: src }), mustFail, mustPass);
    console.log('\n🔨 كسراتٌ متعمَّدة');
    for (const run of [
        br('المواقعُ من فروع المتجر وحدها (العيبُ نفسُه)', DASH, 'withDealPlaces(storeLocationChips, dealPlaces)', 'storeLocationChips', ['missing', 'partial', 'sameSpot'], ['arrived', 'renamed', 'single', 'throws']),
        br('مواقعُ العرض لا تُحفظ عند فتحه', DASH, 'setExtraLocKeys(extras.map(l => l.id)); setDealPlaces(extras);', 'setExtraLocKeys(extras.map(l => l.id));', ['missing', 'partial', 'sameSpot'], ['arrived', 'single']),
        br('المعرّفُ في القائمة غيرُ المحفوظ في العرض', PLACES, 'c.placeId || c.branchId || c.key', 'c.branchId || c.key', ['missing', 'sameSpot', 'pure'], ['arrived', 'renamed', 'throws']),
        br('الموقعُ يُضاف ولو كان فرعُه معروضاً', PLACES, 'if (same) { same.placeId = same.placeId || p.id; continue; }', '', ['arrived', 'partial', 'sameSpot'], ['missing', 'throws']),
        br('الموضعُ نفسُه لا يُعرف إلّا بمعرّف الفرع', PLACES, ' || out.find(c => c.key === key)', '', ['sameSpot', 'pure'], ['arrived', 'missing']),
        br('الموقعُ المضافُ بلا دبّوسه', PLACES, 'cityId: p.city, lat: p.lat, lng: p.lng,', 'cityId: p.city,', ['whole'], ['missing', 'arrived']),
        br('القائمةُ الأصليّةُ تُعدَّل في مكانها', PLACES, 'chips.map(c => ({ ...c }))', 'chips', ['pure', 'topCard'], ['arrived', 'missing']),
        br('قراءةٌ متعذّرةٌ تُجيب بقائمةٍ فارغة', BRANCHES, "console.error('branches list error', error);\n            throw error;", "console.error('branches list error', error);\n            return [];", ['throws'], ['reads', 'missing']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ ' + (e.stack || e)); process.exitCode = 1; });
