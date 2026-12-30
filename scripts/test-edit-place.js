#!/usr/bin/env node
/**
 * test-edit-place.js — موقعُ العرض الذي يُعدَّل، وزرُّ حفظه (v17.54)
 *
 * بلاغُ ناصر (٢٩ ديسمبر ٢٠٢٦): «اعدل عرض متاح وساري حاليا يختفي زر حفظ التعديلات والنشر». وقِيس في المتصفّح:
 *   · لمسةٌ على الخريطة أثناء النزول في الصفحة تنقل دبّوسَ العرض، فيُعدّ «موقعاً جديداً» ويتعطّل الزرّان بلا كلمةٍ قربهما.
 *   · وجوابُ رابط المتجر المتأخّر، ورابطُ المتجر المكتوبُ في عرضٍ بلا رابط، ينقلانه بلا لمسةٍ أصلاً — وحفظُه يكتب ذلك.
 *   · والنموذجُ يعدّ العرضَ الذي يُعدَّل مع غيره، والقاعدةُ لا تعدّه.
 * الشاشةُ الحقيقيّة (`lib/dealFormWorld`)، وحسابُ السقف وشريطُ الحفظ وحدهما، ثمّ تُكسر كلُّ قاعدةٍ وحدها.
 * وما يُكتب في الصفّ عند الحفظ في `test-edit-save.js`.
 */
'use strict';
process.exitCode = 1;
const { open: openWorld, row, store, STORE, PAGE } = require('./lib/dealFormWorld');
const { read, makeLoader } = require('./lib/realModules');
const { mountScreen } = require('./lib/liveScreen');
const { makeBreakOf } = require('./lib/breakOf');

const BAR = 'src/components/seller/DealSaveBar.tsx', KEPT = 'src/components/seller/PlaceKept.tsx';
const CAP = 'src/utils/locationCap.ts', KEYS = 'src/utils/dealRenewal.ts', LINK = 'src/utils/mapLink.ts', STOPS = 'src/utils/dealSaveStops.ts', PLACES = 'src/utils/dealPlaces.ts';
let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const idle = () => new Promise((r) => { setTimeout(r, 0); });

const KHOBAR = [26.3237638, 50.2260334], DAMMAM = [26.372921, 50.085827], RIYADH = [24.7136, 46.6753];
const at = ([lat, lng]) => ({ lat, lng });
const pin = ([map_lat, map_lng], city, region) => ({ map_lat, map_lng, city, region });
const SHOP_LINK = 'https://maps.app.goo.gl/STORE', NEW_LINK = 'https://maps.app.goo.gl/NEW', LINKS = { [SHOP_LINK]: DAMMAM, [NEW_LINK]: DAMMAM };
/** عرضٌ في الخبر لمتجرٍ في الدمام، وباقتُه موقعٌ واحد. */
const MINE = pin(KHOBAR, 'khobar', 'eastern'), HERE = '26.3237638,50.2260334';

const screen = async (patched, { rows = [], over = {}, wait = 3000, ...o } = {}) => {
    const w = openWorld({ rows: [row({ ...MINE, ...over }), ...rows], user: store({ ...at(DAMMAM), cityId: 'dammam', googleMapsLink: SHOP_LINK, ...o.shop }), links: LINKS, cap: 1, patched, ...o });
    await w.go(o.before ?? 2500);
    await w.edit('D1'); await w.go(wait);
    return w;
};
const spot = (w) => { const r = w.rows.get('D1'); return `${r.map_lat},${r.map_lng}`; };
/** زرُّ الرابط «تحديد» — ومثلُه «تحديد موقعي». */
const setLink = (w) => w.ui.tap(w.ui.buttons('تحديد').find((b) => w.ui.words(b).trim().endsWith('تحديد')));
const change = (w) => w.ui.press('تغيير الموقع');

/** ما يُسأل عنه الشاشةَ كاملةً: كلٌّ يعود بصحّته. */
const SCENES = {
    async late(p) {   // رابطُ المتجر يُسأل عنه بعد ثانيةٍ ونصف، ويجيب بعدها بأربعة أعشار: العرضُ يُفتح بينهما
        const w = await screen(p, { before: 1700, wait: 100 }), free = !w.ui.has('جاري..') && !w.ui.has('نقرأ رابط الموقع');
        await w.go(4000);
        const kept = w.ui.has('موقع هذا العرض:'); await w.press(w.PUBLISH, 500);
        return free && kept && w.log.links.length === 1 && w.log.writes.length === 0 && spot(w) === HERE;
    },
    async once(p) {
        const w = await screen(p); await change(w); await w.fill('https://maps.app.goo.gl/OWN', NEW_LINK);
        const before = w.log.links.length; setLink(w); await w.go(100);
        const busy = w.ui.buttons('جاري..')[0]?.props.disabled === true; await w.press(w.PUBLISH, 1000);
        return busy && w.log.links.length === before + 1 && spot(w) === DAMMAM.join() && w.log.said.length === 1 && /تم تحديد الموقع/.test(w.log.said[0]);
    },
    async bad(p) {    // يُقال لمن ضغط «تحديد» وحده، ولا يمنع الحفظ
        const w = await screen(p); await change(w); await w.fill('https://maps.app.goo.gl/OWN', 'https://maps.app.goo.gl/BAD'); await w.go(4000);
        const quiet = w.log.said.length === 0; setLink(w); await w.go(1000);
        const told = w.log.said.length === 1 && /تعذّر فتح الرابط/.test(w.log.said[0]); await w.press(w.PUBLISH, 1000);
        return quiet && told && spot(w) === HERE && w.rows.get('D1').google_maps_link === 'https://maps.app.goo.gl/BAD';
    },
    async only(p) { const w = await screen(p); await change(w); await w.tapMap(...RIYADH); const calm = !w.ui.has('أبقِ موقعه كما كان'); await w.press(w.PUBLISH, 500); return calm && spot(w) === RIYADH.join() && w.log.said.length === 0; },
    async full(p) {   // له عرضٌ آخر في المكان الأوّل: السببُ فوق الزرّين وهما يعملان، والضغطةُ تقوله، و«أبقِ موقعه» يُصلحه
        const w = await screen(p, { rows: [row({ ...MINE, id: 'D2' })] }); await change(w); await w.tapMap(...RIYADH);
        const why = w.ui.has('أبقِ موقعه كما كان') && w.both() === 'true true'; await w.press(w.PUBLISH, 500);
        const no = w.log.writes.length === 0 && w.log.said.length === 1 && /موقع واحد/.test(w.log.said[0]);
        w.ui.tap(w.ui.buttons('إبقاء موقع العرض كما كان').pop()); await w.go(100); await w.fill('وصف', 'وصف جديد'); await w.press(w.PUBLISH, 500);
        return why && no && spot(w) === HERE && w.rows.get('D1').description === 'وصف جديد';
    },
    async admin(p) { const w = await screen(p, { rows: [row({ ...MINE, id: 'D2' })], shop: { userType: 'admin' } }); await change(w); await w.tapMap(...RIYADH); await w.press(w.PUBLISH, 500); return spot(w) === RIYADH.join(); },
    async closed(p) {
        const w = await screen(p); await w.press(w.PUBLISH, 500); const still = w.ui.has('تم الحفظ بنجاح') && w.both() === 'false false'; await w.go(2000);
        return still && !w.ui.has('تعديل العرض الحالي') && w.ui.has('عروضي') && w.ui.buttons('إيقاف').length > 0;
    },
    async left(p) {   // من غادره قبل أن يُغلق فُرِّغ له، ولا يُسحب من حيث ذهب
        const w = await screen(p); await w.press(w.PUBLISH, 300); w.ui.tap(w.ui.buttons('الطلبات')[0]); await w.go(3000);
        const stayed = w.ui.buttons('إيقاف').length === 0 && !w.ui.has('تعديل العرض الحالي'); w.ui.tap(w.ui.buttons('إضافة')[0]); await w.go(300);
        return stayed && w.ui.buttons('حفظ وإضافة العرض').length === 1 && !w.ui.has('تم الحفظ بنجاح');
    },
};

/** وما يُحسب ويُرسم وحده. */
const PARTS = async (patched) => {
    const got = {}, load = makeLoader({ patched });
    const { exceedsCap, otherPlaceKeys, placeState } = load(CAP), { dealPlaceKeys } = load(KEYS), { saveStops, PLACE_ID, PRICE_ID } = load(STOPS);
    const offer = (over = {}) => ({ id: 'd1', storeId: 'me', status: 'active', locationId: 'custom_1', mapLocation: at(KHOBAR), ...over });

    // ── قارئُ الرابط: ما كُتب إحداثيّاتٍ أو رابطاً طويلاً يُقرأ هنا، والمختصرُ عند خادمنا وحده وبجلسة التاجر
    const calls = [];
    const reader = (reply) => makeLoader({
        patched, stubs: { 'services/supabaseClient': { supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'جلسة' } } }) } } } },
        globals: { fetch: async (url, o) => { calls.push([url, o.headers?.Authorization]); if (reply instanceof Error) throw reply; return { ok: reply !== null, json: async () => reply }; } },
    })(LINK).readMapLink;
    const long = await reader(null)('https://www.google.com/maps/@26.3237638,50.2260334,17z'), typed = await reader(null)('٢٦٫٣٢٣٧, 50.226'.replace('٫', '.')), turned = await reader(null)('50.226, 26.3237');
    const none = calls.length;
    const short = await reader({ lat: KHOBAR[0], lng: KHOBAR[1] })(NEW_LINK), via = await reader({ url: 'https://maps.google.com/?q=26.372921,50.085827' })(NEW_LINK);
    const failed = [await reader(null)(NEW_LINK), await reader(new Error('انقطع'))(NEW_LINK).catch(() => 'رمى'), await reader(null)('كلام')];
    got.reader = none === 0 && long[0] === KHOBAR[0] && typed[0] === 26.3237 && turned.join() === '26.3237,50.226' && short[1] === KHOBAR[1] && via[0] === DAMMAM[0] && failed.every((x) => x === null)
        && calls.every(([url, who]) => url.startsWith('/api/resolve-map?url=https%3A%2F%2Fmaps.app.goo.gl') && who === 'Bearer جلسة');

    // ── السقفُ بعدّ القاعدة: العرضُ الذي يُعدَّل لا يُحسب مع غيره، وفروعُ غيره تُحسب، والموقوفُ وعرضُ غيره لا
    const wide = offer({ id: 'd3', locations: [{ id: 'primary', ...at(KHOBAR) }, { id: 'b1', locationId: null, ...at(DAMMAM) }] });
    const over = (others, to, cap) => exceedsCap(otherPlaceKeys([offer(), ...others], 'me', 'd1'), dealPlaceKeys(offer({ locationId: null, mapLocation: at(to) })), cap);
    got.self = !over([], RIYADH, 1) && over([offer({ id: 'd2' })], RIYADH, 1);
    got.wide = over([wide], RIYADH, 2) && !over([wide], DAMMAM, 2);
    got.idle = !over([offer({ id: 'd2', status: 'paused' }), offer({ id: 'x', storeId: 'غيره' })], RIYADH, 1);

    // ── حالُ الموقع وما يُكتب فوق الأزرار
    const K = dealPlaceKeys(offer()), others = otherPlaceKeys([offer(), offer({ id: 'd2' })], 'me', 'd1'), base = { others, saved: K, cap: 1, admin: false, kept: true };
    const calm = placeState({ ...base, mine: K }), gone = placeState({ ...base, mine: ['geo:1,1'] }), lost = placeState({ ...base, others: new Set(['geo:9,9']), mine: K });
    const went = [], tell = (place, more = {}) => saveStops({ isRTL: true, priceInvalid: false, place, cap: 1, goTo: (id) => went.push(id), keepPlace: () => went.push('أُعيد'), ...more });
    got.state = calm.shut && !calm.full && !gone.shut && gone.full && gone.canKeep && lost.full && !lost.canKeep && !lost.shut
        && placeState({ ...base, saved: null, mine: ['geo:1,1'] }).canKeep === false && !placeState({ ...base, admin: true, mine: ['geo:1,1'] }).full && !exceedsCap(new Set(), ['a'], 1);
    const [back] = tell(gone), [pickOne] = tell(lost), [price] = tell(calm, { priceInvalid: true });
    back?.onFix(); pickOne?.onFix(); price?.onFix();
    got.stops = tell(calm).length === 0 && /أبقِ موقعه كما كان/.test(back?.text) && /إبقاء موقع العرض كما كان/.test(back?.fix) && /ليس منها/.test(pickOne?.text)
        && went.join() === ['أُعيد', PLACE_ID, PRICE_ID].join();
    got.english = tell(gone, { isRTL: false, priceInvalid: true }).concat(tell(lost, { isRTL: false })).every((x) => !/[\u0600-\u06FF]/.test(x.text + x.fix));

    // ── الشريطُ والسطرُ كما يُرسمان
    const { DealSaveBar } = load(BAR), { PlaceKept, PlaceBack } = load(KEPT);
    const bar = async (o = {}) => {
        const clicks = [], ui = mountScreen(DealSaveBar, { isRTL: true, editing: true, saving: null, saved: false, reading: false, stops: [], onSave: (m) => clicks.push(m), onCancel: () => clicks.push('إلغاء'), ...o });
        await idle();
        return { ui, clicks };
    };
    let b = await bar({ stops: tell(gone), reading: true });
    const drawn = b.ui.text(), pressed = [await b.ui.press('حفظ التعديلات والنشر'), await b.ui.press('💾 حفظ التعديل فقط')];
    went.length = 0;
    await b.ui.press('↩️ إبقاء موقع العرض كما كان');
    got.bar = pressed.every((x) => x !== false) && b.clicks.join() === 'publish,saveOnly' && went.join() === 'أُعيد' && /نقرأ رابط الموقع/.test(drawn)
        && drawn.indexOf('أبقِ موقعه كما كان') < drawn.indexOf('حفظ التعديلات والنشر');
    b = await bar({ saving: 'publish' });
    got.saving = (await b.ui.press('💾 حفظ التعديل فقط')) === false && b.clicks.length === 0 && /نحفظ/.test(b.ui.text());
    b = await bar({ saved: true, stops: tell(gone) });
    got.saved = (await b.ui.press('حفظ التعديلات والنشر')) === false && (await b.ui.press('❌ إلغاء التعديل والعودة')) === false && b.clicks.length === 0
        && /تم الحفظ بنجاح/.test(b.ui.text()) && !/أبقِ موقعه/.test(b.ui.text());
    b = await bar({ editing: false });
    await b.ui.press('حفظ وإضافة العرض'); await b.ui.press('إضافة وتكرار');
    got.newOffer = b.clicks.join() === 'publish,addAnother' && !/التعديل/.test(b.ui.text());
    let changed = 0;
    const kept = mountScreen(PlaceKept, { name: 'الخبر', isRTL: true, onChange: () => { changed++; } }), again = mountScreen(PlaceBack, { isRTL: true, onBack: () => { changed += 10; } });
    await idle();
    const line = kept.text().replace(/\s+/g, ' ');
    await kept.press('تغيير الموقع'); await again.press('↩️ إبقاء موقع العرض كما كان');
    got.line = /موقع هذا العرض: الخبر/.test(line) && changed === 11;

    // ── مدينةُ الدبّوس: التي اختارها صاحبُها ما دام قريباً منها، وإلّا فالأقرب؛ ومن أين يبدأ عرضٌ جديد
    const { cityFor, storeStart, isNearCity } = load(PLACES), { CITIES } = load('src/data/mock'), city = (id) => CITIES.find((c) => c.id === id);
    got.city = cityFor(24.85, 46.62, 'riyadh_city').id === 'riyadh_city' && cityFor(24.85, 46.62, 'jeddah').id !== 'jeddah' && cityFor(24.85, 46.62).id !== 'jeddah'
        && cityFor(...KHOBAR, 'dammam').id === 'dammam' && cityFor(...KHOBAR).id === 'khobar' && isNearCity(city('riyadh_city'), ...RIYADH) && !isNearCity(city('jeddah'), ...RIYADH);
    const starts = [{ lat: KHOBAR[0], lng: KHOBAR[1], cityId: 'dammam' }, { cityId: 'jeddah' }, {}, null].map((s) => storeStart(s)).map((s) => `${s.at.map((x) => x.toFixed(2))} ${s.city?.id}`);
    got.from = starts.join(' · ') === `26.32,50.23 dammam · ${city('jeddah').lat.toFixed(2)},${city('jeddah').lng.toFixed(2)} jeddah · 24.71,46.68 riyadh_city · 24.71,46.68 riyadh_city` || starts.join(' · ');
    return got;
};

const NAMES = {
    late: 'جوابُ رابط المتجر بعد فتح العرض لا ينقله ولا يُبقي «جاري»', once: 'والرابطُ المكتوب يُسأل عنه مرّةً ولو طُلب مرّتين، وينتظره الحفظ', bad: 'رابطٌ لا يُقرأ: يُقال لمن ضغط «تحديد» وحده، ولا يمنع الحفظ',
    only: 'سقفُ موقعٍ واحدٍ وعرضٌ واحد: يُنقل', full: 'ومعه عرضٌ آخر في المكان الأوّل: السببُ فوق الزرّين، ويُردّ، و«أبقِ موقعه» يُصلحه', admin: 'والإدارةُ خارج السقف',
    closed: 'بعد الحفظ يُغلق النموذجُ إلى «عروضي»', left: 'ومن غادره قبلها فُرِّغ له ولم يُسحب',
    reader: 'الرابطُ الطويلُ يُقرأ هنا، والمختصرُ عند خادمنا وحده، وما تعذّر لا يُوقف شيئاً', self: 'العرضُ الذي يُعدَّل لا يُحسب مع غيره', wide: 'وفروعُ العروض الأخرى تُحسب', idle: 'والموقوفُ وعرضُ غيره لا يُحسبان',
    state: 'حالُ الموقع: باقٍ · نُقل فامتلأ · لم يعد له مكان', stops: 'لكلّ مانعٍ جملتُه وضغطةٌ تُصلحه', english: 'وبالإنجليزيّة', bar: 'الزرّان يعملان والسببُ فوقهما وإصلاحُه يعمل', saving: 'وأثناء الحفظ مقفلان',
    saved: 'وبعده «تم الحفظ بنجاح» وهما مقفلان', newOffer: 'والعرضُ الجديد بزرّيه', line: 'سطرُ الموقع وزرّاه', city: 'المدينةُ التي اختارها صاحبُها تبقى ما دام الدبّوسُ قريباً منها', from: 'والجديدُ يبدأ من دبّوس المتجر أو وسط مدينته',
};
const PURE = Object.keys(NAMES).filter((k) => !SCENES[k]);
/** ما طُلب وحده: كسرةٌ في حسابٍ لا تحتاج الشاشة. */
const cases = async (patched, keys) => {
    const got = keys.some((k) => !SCENES[k]) ? await PARTS(patched) : {};
    for (const k of keys.filter((x) => SCENES[x])) { try { got[k] = await SCENES[k](patched); } catch (e) { got[k] = String(e.stack).slice(0, 300); } }
    return got;
};

(async () => {
    console.log('\n══ موقعُ العرض الذي يُعدَّل، وزرُّ حفظه ══');
    const got = await cases({}, Object.keys(NAMES));
    for (const [k, name] of Object.entries(NAMES)) check(name, got[k] === true, String(got[k]));
    const unnamed = Object.keys(got).filter((k) => !NAMES[k]);
    check('كلُّ حالةٍ لها اسم', unnamed.length === 0 && PURE.length + Object.keys(SCENES).length === Object.keys(NAMES).length, unnamed.join(' '));

    const brk = makeBreakOf(check);
    const breaks = [
        ['القراءةُ القديمة لا تُلغى عند الفتح', PAGE, "    const begin = (deal: Deal | null) => {\n", "    const begin = (deal: Deal | null) => {\n        const old = reading.current; setTimeout(() => { reading.current = old; }, 1);\n", ['late'], ['only']],
        ['يُسأل عن الرابط مرّتين', PAGE, 'if (reading.current?.link === link) return reading.current.done;', '', ['once'], ['bad']],
        ['يُقال التعذّرُ ولو لم يُطلب', PAGE, 'if (!at && force) {', 'if (!at) {', ['bad'], ['only']],
        ['وإحداثيّاتٌ معكوسةٌ تُرسل العرضَ إلى بلدٍ آخر', LINK, 'if (inSaudi(at[1], at[0])) return [at[1], at[0]];', '', ['reader'], ['line']],
        ['انقطاعٌ يرمي', LINK, '} catch { return null; } finally', '} catch (e) { throw e; } finally', ['reader'], ['line']],
        ['بلا فحص السقف عند الحفظ', PAGE, "if (user?.userType !== 'admin' && goesLive", "if (user?.userType === 'لا' && goesLive", ['full'], ['only']],
        ['والإدارةُ تحته', PAGE, "if (user?.userType !== 'admin' && goesLive", 'if (goesLive', ['admin'], ['only']],
        ['العرضُ نفسُه يُحسب مع غيره', CAP, " && d.id !== editingId", '', ['self', 'only'], ['wide']],
        ['والموقوفُ يُحسب', CAP, "d.status === 'active'", 'true', ['idle'], ['self']],
        ['وعرضُ غيره يُحسب', CAP, 'd.storeId === storeId', 'true', ['idle'], ['self']],
        ['وفروعُ العروض لا تُحسب', KEYS, "...extra.filter((l) => l && l.id !== 'primary').map((l) => locKey(l.locationId, l.lat, l.lng)),", '', ['wide'], ['self']],
        ['حالٌ لا يعرف السقف', CAP, 'shut: !!saved && kept && !full', 'shut: !!saved && kept', ['state'], ['stops']],
        ['الإصلاحُ لا يُعيد الموقع', STOPS, 'onFix: keepPlace', 'onFix: () => goTo(PLACE_ID)', ['stops', 'full'], ['english']],
        ['لا يُغلق النموذجُ بعد الحفظ', PAGE, 'if (stayOnForm) resetForm(); else closeForm();', '', ['closed'], ['only']],
        ['من غادر يُسحب', PAGE, '        clearTimeout(leaving.current);\n        setSubmitted(false); setResolvingLink(false);', '        setSubmitted(false); setResolvingLink(false);', ['left'], ['closed']],
        ['ولا يُفرَّغ له', PAGE, "if (view !== 'form' && submitted) resetForm();", '', ['left'], ['closed']],
        ['زرٌّ يُعطَّل لسببٍ غير الحفظ', BAR, 'const busy = saving !== null || saved;', 'const busy = saving !== null || saved || stops.length > 0;', ['bar', 'full'], ['saving', 'newOffer']],
        ['والزرُّ لا يُقفل بعد الحفظ', BAR, 'const busy = saving !== null || saved;', 'const busy = saving !== null;', ['saved', 'closed'], ['saving', 'bar']],
        ['المدينةُ بالأقرب ولو اختار صاحبُها غيرَها', PLACES, 'return mine && isNearCity(mine, lat, lng) ? mine :', 'return', ['city'], ['line']],
        ['أو بما اختار ولو ابتعد', PLACES, 'mine && isNearCity(mine, lat, lng)', 'mine', ['city'], ['line']],
        ['والمتجرُ بلا دبّوسٍ يبدأ من الرياض', PLACES, "home && home.id !== 'riyadh_city'", 'false', ['from'], ['city']],
    ];
    for (const [name, file, from, to, mustFail, mustPass] of breaks) await brk(name, read(file), from, to, async (broken) => { const r = await cases({ [file]: broken }, [...mustFail, ...mustPass]); return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === true])); }, mustFail, mustPass)();

    console.log(`\n${fail ? '❌' : '✅'} موقعُ العرض وحفظُه: ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌', e); process.exitCode = 1; });
