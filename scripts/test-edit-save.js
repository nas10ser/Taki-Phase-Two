/**
 * test-edit-save.js — من فتح عرضاً وحفظه لم يغيّر فيه إلّا ما غيّره بيده (v17.54)
 *
 * شكوى ناصر: عرضٌ سارٍ يُفتح للتعديل فيتعطّل زرّا الحفظ. والسببُ أن النموذج كان يغيّر العرضَ من نفسه: رابطُ المتجر
 * يُكتب فيه فينتقل إلى مكانه، ومدينتُه تُحسب من جديد، وكمّياتُه تعود إلى ما كانت عند الفتح. ثمّ يكتب الحفظُ الصفَّ كلَّه.
 * ⇒ هنا تُفتح الشاشةُ الحقيقيّةُ على عروضٍ من كلّ نوع، من كلّ باب، ويُقاس ما وصل الجدولَ: لا شيء إن لم يُلمس شيء.
 */
'use strict';
const { open, row, store, STORE, NOW, PAGE } = require('./lib/dealFormWorld');
const { read } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
process.exitCode = 1;

let pass = 0, fail = 0;
const check = (name, ok, more = '') => { if (ok) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}${more ? ` — ${more}` : ''}`); } };

const DAY = 864e5, MIN = 6e4, SHOP_LINK = 'https://maps.app.goo.gl/STORE', NEW_LINK = 'https://maps.app.goo.gl/NEW';
const JEDDAH = [21.55, 39.17], NORTH = { map_lat: 24.85, map_lng: 46.62 }, LINKS = { [SHOP_LINK]: [26.42, 50.09], [NEW_LINK]: JEDDAH, 'https://maps.app.goo.gl/OWN': [24.7743, 46.7386] };
const branch = (id, over = {}) => ({ id, merchantId: 'S1', isActive: true, nameAr: `فرع ${id}`, locationId: null, regionId: 'riyadh', cityId: 'riyadh_city', mapLat: STORE.lat, mapLng: STORE.lng, googleMapsLink: null, ...over });
const HOME = branch('b1', { isPrimary: true }), hours = (from, to) => [[from, to]];

/** عروضٌ من كلّ ما قد يكون محفوظاً. */
const KINDS = {
    'برابطه': {}, 'بلا رابط': { google_maps_link: null }, 'في مول': { location_id: 'hayat_mall', map_lat: 24.7631, map_lng: 46.7384 },
    'من البوت بلا مكانٍ مسجَّل': { location_id: null, map_lat: JEDDAH[0], map_lng: JEDDAH[1], region: 'makkah', city: 'jeddah', google_maps_link: null },
    'من البوت بلا دبّوس': { location_id: null, map_lat: null, map_lng: null, region: 'eastern', city: 'dammam' },
    'بلا مكانٍ ولا مدينة': { location_id: null, map_lat: null, map_lng: null, region: null, city: null, google_maps_link: null },
    'مدينتُه صُحّحت بيد صاحبه': NORTH, 'في مدينةٍ لا مول فيها': { map_lat: 26.2333, map_lng: 36.4667, region: 'tabuk', city: 'wajh' },
    'مجدولٌ لم يبدأ': { starts_at: NOW + 2 * DAY + 17000 }, 'مجدولٌ بدأ': { starts_at: NOW - DAY / 24, created_at: NOW - 10 * DAY },
    'بالتاريخ': { expiry_type: 'date', expiry_date: '2027-01-05', expires_in_minutes: 10500 }, 'بالساعات': { expiry_type: 'hours', expires_in_minutes: 300 },
    'بالكمّية وبعضُها محجوز': { expiry_type: 'stock', expires_in_minutes: 525600, quantity: 5, on_hand: 7 }, 'بلا حدّ': { is_unlimited: true, quantity: null, on_hand: null, initial_quantity: null },
    'مدّتُه فارغة': { expires_in_minutes: null }, 'جنسُه فارغ': { gender: null },
    'ساعاتُه تختلف بين الأيّام': { daily_windows: { 0: hours('09:00', '12:00'), 1: hours('16:00', '22:00'), 5: hours('13:00', '23:00') } },
    'بأنواع': { variants: [{ id: 'v1', label: 'صغير', price: 10, originalPrice: 12, qty: 3, onHand: 4 }, { id: 'v2', label: 'كبير', price: 15, qty: 5, onHand: 5 }], original_price: 12, discounted_price: 10, quantity: 8, on_hand: 9 },
    'بأنواعٍ وكمّيةُ العرض نفسِه مفتوحة': { variants: [{ id: 'v1', label: 'صغير', price: 10, qty: 3, onHand: 3 }], original_price: 10, discounted_price: 10, is_unlimited: true, quantity: null, on_hand: null },
    'بأنواعٍ ينتهي بالكمّية ولا كمّيةَ لها': { expiry_type: 'stock', expires_in_minutes: 525600, variants: [{ id: 'v1', label: 'صغير', price: 10 }], original_price: 10, discounted_price: 10 },
    'بإضافاتٍ قسمُها بلا عنوان': { options: [{ id: 'g', title: '', choices: [{ id: 'c', label: 'جبن', price: 2 }] }] },
    'بفروعٍ لها أسماؤها وروابطُها': {
        loc_qty_mode: 'per_location', quantity: 5, on_hand: 6, initial_quantity: 6, locations: [
            { id: 'primary', name: 'فرع b1', ...STORE, region: 'riyadh', city: 'riyadh_city', googleMapsLink: 'https://maps.app.goo.gl/OWN', quantity: 2, onHand: 3 },
            { id: 'b2', name: 'فرع الواجهة', lat: 21.6, lng: 39.1, region: 'makkah', city: 'jeddah', googleMapsLink: 'https://maps.app.goo.gl/B2', quantity: 3, onHand: 3 }],
    },
    'كُتب قبل منع ألفاظ السعر': { item_name: 'خصم القهوة', description: 'قطن 100%' }, 'وصفُه فيه علامة': { description: 'مقاس < 40 سم' }, 'بلا صورة': { images: [] },
    'لموسمٍ انتهى': { season_id: 'ramadan' }, 'رمزُه وحدودُه': { pos_sku: 'A-1', max_per_booking: 2, max_bookings_per_buyer: 3, rebook_cooldown_minutes: 60 },
};
const SEASON = { seasonCampaign: { seasonId: 'ramadan', publicFrom: '2026-11-01', publicTo: '2026-12-20', sellerFrom: '2026-10-01', sellerTo: '2026-11-15' } };
const DOORS = {
    'من صفحة المتجر': async (o) => { const w = open({ ...o, search: '?edit=D1' }); await w.go(300); return w; },
    'من «عروضي»': async (o) => { const w = open(o); await w.go(2500); await w.edit('D1'); return w; },
    'قبل وصول العروض': async (o) => { const w = open({ ...o, search: '?edit=D1', late: true }); await w.go(300); await w.arrive(); return w; },
};
const [STORE_PAGE, MY_DEALS, FIRST_LOAD] = Object.values(DOORS);
/** متجرٌ له رابطٌ في مدينةٍ أخرى وباقتُه موقعٌ واحد: أشدُّ ما يكون على من يفتح عرضاً. */
const world = (over, o) => ({ user: store({ googleMapsLink: SHOP_LINK, ...o.shop }), links: LINKS, branches: [HOME], cap: 1, settings: SEASON, ...o, rows: [row(over), ...(o.others || [])] });
const values = (w) => w.log.writes.map((x) => x.value), one = (w) => values(w)[0] || {}, columns = (w) => w.log.writes.map((x) => Object.keys(x.value).sort().join()).join(' | ');
/** سقفُ موقعٍ واحد: العرضُ ذو الفرعين يُنزع زائدُه عند فتحه ويُقال ذلك — له فحصُه. */
const SINGLE = Object.keys(KINDS).filter((kind) => !kind.startsWith('بفروع'));

/** كلُّ شرطٍ [اسمُه، ما كان، ما يجب]: يعود بما خالف. */
const wrong = (...list) => list.filter(([, got, want = true]) => JSON.stringify(got) !== JSON.stringify(want)).map(([name, got]) => `${name}: ${JSON.stringify(got)}`).join(' · ');
const done = (w, text) => { w.ui.close(); return text; };
/** لم يُكتب شيء، ولم يُقل شيء، ولم يُضَف فرع، والزرّان يعملان. */
const untouched = async (door, kind, o, button = 'PUBLISH') => {
    const w = await door(world(KINDS[kind], o)); await w.go(5000);
    const both = w.both(), quiet = [...w.log.said]; await w.press(w[button], 1000);
    return done(w, wrong(['الزرّان', both, 'true true'], ['قيل', [...quiet, ...w.log.said], []], ['حُفظ', w.ui.has('تم الحفظ بنجاح')], ['كُتب', values(w), []], ['فروعٌ أُضيفت', w.log.branches.length, 0], ['سُئل', w.log.asked, []]));
};
const each = async (kinds, run) => { const bad = []; for (const kind of kinds) { const what = await run(kind); if (what) bad.push(`${kind}: ${what}`); } return bad.join('\n      '); };
/** يُفتح العرضُ، ويفعل التاجرُ ما يفعل، ويُحفظ: ثمّ ما الذي كُتب. */
const after = async (over, o, act, button = 'PUBLISH', door = STORE_PAGE) => {
    const w = await door(world(over, o)); await w.go(3000); await act(w);
    w.pressed = await w.press(w[button], 1000); w.saved = w.ui.has('تم الحفظ بنجاح');
    return w;
};
const describe = (w) => w.fill('وصف', 'وصف جديد'), openPlace = (w) => w.ui.press('تغيير الموقع'), save = (w) => [['حُفظ', w.saved], ['قيل', w.log.said, []]];
/** عرضٌ جديدٌ يُكتب كما يكتبه صاحبُه. */
const fillNew = async (w) => {
    const tab = w.ui.buttons('إضافة').find((b) => w.ui.words(b).startsWith('➕')); if (tab) { w.ui.tap(tab); await w.go(300); }
    w.ui.type(w.ui.inputs(undefined).filter((n) => n.props.type !== 'file' && n.props.type !== 'checkbox')[0], 'عرضٌ جديد');
    await w.pick('Cafe', 'Cafe'); w.ui.type(w.ui.input('مثال: 29'), '30'); w.ui.type(w.ui.input('مثال: ساعتان'), '5'); await w.photo(); await w.go(200);
};
const at = (v) => [v.map_lat, v.map_lng];
const OTHER = row({ id: 'D2', item_name: 'عرضٌ آخر', map_lat: 21.6, map_lng: 39.1, region: 'makkah', city: 'jeddah', location_id: 'custom_2', description: 'وصفُ الآخر' });

const CASES = {
    door1: ['من صفحة المتجر: خمسةٌ وعشرون نوعاً تُفتح وتُحفظ ولا يُكتب فيها شيء', (o) => each(SINGLE, (kind) => untouched(STORE_PAGE, kind, o))],
    door2: ['ومن «عروضي»', (o) => each(SINGLE, (kind) => untouched(MY_DEALS, kind, o))],
    door3: ['وعرضٌ فُتح قبل أن تصل العروض', (o) => each(SINGLE, (kind) => untouched(FIRST_LOAD, kind, o))],
    keep: ['و«حفظ التعديل فقط» كذلك', (o) => each(SINGLE, (kind) => untouched(MY_DEALS, kind, o, 'ONLY'))],
    room: ['وفي باقةٍ تسع ثلاثة مواقع، ومنها ذو الفروع', (o) => each(['بلا رابط', 'من البوت بلا دبّوس', 'بفروعٍ لها أسماؤها وروابطُها'], (kind) => untouched(STORE_PAGE, kind, { ...o, cap: 3 }))],
    trim: ['وفروعٌ فوق السقف تُنزع عند الفتح ويُقال ذلك، وللباقي كمّيتُه وحده لا مجموعُها', async (o) => {
        const w = await after(KINDS['بفروعٍ لها أسماؤها وروابطُها'], o, () => {});
        return done(w, wrong(['قيل', w.log.said.length === 1 && w.log.said[0].includes('أكثر من سقف متجرك')], ['كُتب', columns(w), 'initial_quantity,loc_qty_mode,locations,quantity'], ['المواقع', [one(w).locations, one(w).quantity], [null, 3]]));
    }],
    word: ['من غيّر الوصف كُتب الوصفُ وحده', (o) => each(['بلا رابط', 'من البوت بلا دبّوس', 'مجدولٌ لم يبدأ', 'بأنواع', 'رمزُه وحدودُه'], async (kind) => {
        const w = await after(KINDS[kind], o, describe);
        return done(w, wrong(...save(w), ['كُتب', values(w), [{ description: 'وصف جديد' }]]));
    })],
    photo: ['ومن أضاف صورةً كُتبت الصورُ وحدها', async (o) => {
        const w = await after({}, o, async (x) => { await x.photo(); await x.go(100); });
        return done(w, wrong(...save(w), ['كُتب', values(w), [{ images: ['https://img.example/x.jpg', 'https://img.example/new.jpg'] }]]));
    }],
    price: ['ومن غيّر السعر كُتب السعران معاً', async (o) => {
        const w = await after({}, o, (x) => x.fill('20', '25'));
        return done(w, wrong(...save(w), ['كُتب', values(w), [{ original_price: 25, discounted_price: 25 }]]));
    }],
    stock: ['ومن غيّر الكمّية كُتبت الكمّية، والوقتُ كما هو', async (o) => {
        const w = await after(KINDS['بالكمّية وبعضُها محجوز'], o, (x) => x.fill(7, '9'));
        return done(w, wrong(...save(w), ['كُتب', columns(w), 'initial_quantity,quantity'], ['الكمّية', one(w).quantity, 9]));
    }],
    old: ['ونصٌّ كُتب قبل منع ألفاظ السعر لا يمنع تعديلَ غيره، ويُمنع إن كُتب الآن', async (o) => {
        const a = await after(KINDS['كُتب قبل منع ألفاظ السعر'], o, async (x) => { await x.photo(); await x.go(100); });
        const b = await after({}, o, (x) => x.fill('وصف', 'خصم 50%'));
        return done(a, '') + done(b, wrong(...save(a), ['كُتب', columns(a), 'images'], ['منع', b.saved, false], ['قيل', b.log.said.length, 1], ['الثاني', values(b), []]));
    }],
    sold: ['طلبٌ وصل والنموذجُ مفتوح: كمّيتُه لا تعود', async (o) => {
        const w = await after(KINDS['بأنواع'], o, async (x) => {
            await x.arrive('D1', { quantity: 5, on_hand: 7, variants: [{ id: 'v1', label: 'صغير', price: 10, originalPrice: 12, qty: 1, onHand: 2 }, { id: 'v2', label: 'كبير', price: 15, qty: 4, onHand: 5 }] });   // سُلّم اثنان من الصغير
            await x.fill('كبير', 'كبير جداً');
        });
        const v = one(w).variants || [];
        return done(w, wrong(...save(w), ['كُتب', columns(w), 'variants'], ['الأسماء', v.map((x) => x.label), ['صغير', 'كبير جداً']], ['الكمّيات', v.map((x) => x.qty), [2, 5]]));
    }],
    branches: ['وعرضٌ بفروع: كمّيةُ فرعٍ تغيّرت تُكتب، وغيرُه كما هو على الخادم الآن', async (o) => {
        const kind = KINDS['بفروعٍ لها أسماؤها وروابطُها'], [a, b0] = kind.locations, b = { ...b0, quantity: 4, onHand: 4 };
        const w = await after({ ...kind, quantity: 6, on_hand: 7, initial_quantity: 7, locations: [a, b] }, { ...o, cap: 3 }, async (x) => {
            await x.arrive('D1', { quantity: 5, on_hand: 5, locations: [{ ...a, quantity: 1, onHand: 1 }, b] });   // سُلّم اثنان من الأوّل
            await x.fill('4', '9');
        });
        const v = one(w);
        return done(w, wrong(...save(w), ['كُتب', columns(w), 'initial_quantity,locations,quantity'], ['الفروع', (v.locations || []).map((l) => l.quantity), [1, 9]], ['المجموع', v.quantity, 10], ['رابطُ الفرع', v.locations?.[1].googleMapsLink, b.googleMapsLink]));
    }],
    look: ['من فتح الموقع ولم يغيّره لم يتغيّر', (o) => each(['برابطه', 'من البوت بلا مكانٍ مسجَّل', 'من البوت بلا دبّوس'], async (kind) => {
        const w = await after(KINDS[kind], o, openPlace);
        return done(w, wrong(...save(w), ['كُتب', values(w), []]));
    })],
    move: ['نقرةٌ على الخريطة تنقله، وتُفرّغ رابطَ مكانه القديم وتقول', async (o) => {
        let said = false;
        const w = await after({}, o, async (x) => { await openPlace(x); await x.tapMap(...JEDDAH); said = x.ui.has('أزلنا رابط الخريطة'); });
        const v = one(w);
        return done(w, wrong(...save(w), ['قيل عن الرابط', said], ['كُتب', columns(w), 'city,google_maps_link,location_id,map_lat,map_lng,region'], ['المكان', at(v), JEDDAH], ['المدينة', v.city, 'jeddah'], ['الرابط', v.google_maps_link, null]));
    }],
    nudge: ['وضبطُ الدبّوس في موضعه يُبقي الرابط', async (o) => {
        const w = await after({}, o, async (x) => { await openPlace(x); await x.tapMap(STORE.lat + 0.001, STORE.lng); });
        return done(w, wrong(...save(w), ['كُتب', columns(w), 'location_id,map_lat']));
    }],
    back: ['و«إبقاء موقع العرض كما كان» يعيده كلَّه', async (o) => {
        const w = await after(KINDS['من البوت بلا دبّوس'], o, async (x) => { await openPlace(x); await x.tapMap(...JEDDAH); await x.ui.press('إبقاء موقع العرض كما كان'); });
        return done(w, wrong(...save(w), ['كُتب', values(w), []], ['السطر', w.ui.has('موقع هذا العرض:')]));
    }],
    link: ['رابطٌ جديدٌ ينقله ويبقى معه، ولو ضُغط الحفظ قبل قراءته', (o) => each(['بعد قراءته', 'قبلها'], async (when) => {
        const w = await after({}, o, async (x) => { await openPlace(x); await x.fill('https://maps.app.goo.gl/OWN', NEW_LINK); if (when === 'بعد قراءته') await x.go(3000); });
        const v = one(w);
        return done(w, wrong(...save(w), ['المكان', at(v), JEDDAH], ['الرابط', v.google_maps_link, NEW_LINK], ['المدينة', v.city, 'jeddah']));
    })],
    tap: ['ومن نقل الدبّوسَ بعد كتابة الرابط فمكانُه ما اختار، والرابطُ البعيدُ يُفرَّغ', async (o) => {
        const w = await after({}, o, async (x) => { await openPlace(x); await x.fill('https://maps.app.goo.gl/OWN', NEW_LINK); await x.tapMap(24.7, 46.7); await x.go(3000); });
        return done(w, wrong(...save(w), ['المكان', at(one(w)), [24.7, 46.7]], ['الرابط', one(w).google_maps_link, null]));
    }],
    town: ['من صحّح المدينةَ بيده كُتبت وحدها، ولا ينتقل الدبّوس', async (o) => {
        const w = await after({ ...NORTH, city: 'diriyah' }, o, async (x) => { await openPlace(x); await x.pick('اختر المدينة', 'riyadh_city'); });
        return done(w, wrong(...save(w), ['كُتب', values(w), [{ city: 'riyadh_city' }]]));
    }],
    resume: ['عرضٌ موقوفٌ والمواقعُ مكتملة: لا يعود في مكانه، ويعود في مكانٍ مستعمل', async (o) => {
        const others = [OTHER], branches = [HOME, branch('b2', { nameAr: 'فرع جدة', mapLat: 21.6, mapLng: 39.1, regionId: 'makkah', cityId: 'jeddah' })];
        const w = await after({ status: 'paused' }, { ...o, others, branches }, () => {});
        const first = wrong(['لم يُكتب', values(w), []], ['قيل السبب', w.log.said.length, 1], ['الحقولُ مفتوحة', w.ui.has('موقع هذا العرض:'), false]);
        w.ui.tap(w.ui.buttons('فرع جدة')[0]); await w.go(500);
        const chosen = w.ui.has('موقع هذا العرض:'); await w.press(w.PUBLISH, 1000);
        const v = one(w);
        return done(w, first || wrong(['بقيت مفتوحة', chosen, false], ['المكان', at(v), [21.6, 39.1]], ['المدينة', v.city, 'jeddah'], ['عاد', v.status, 'active']));
    }],
    state: ['حالُ العرض: لا تُكتب إلّا بطلب «النشر»', async (o) => {
        const got = [];
        for (const [status, button, later] of [['paused', 'ONLY'], ['paused', 'PUBLISH'], ['expired', 'ONLY'], ['active', 'ONLY', 'paused'], ['active', 'PUBLISH', 'paused'], ['active', 'PUBLISH']]) {
            const w = await after({ status, expires_in_minutes: status === 'expired' ? 10 : 2880 }, o, async (x) => { if (later) await x.arrive('D1', { status: later }); if (status === 'expired') { await x.fill('', ''); } await describe(x); }, button);
            got.push(done(w, `${w.rows.get('D1').status}${'status' in one(w) ? '+' : ''}`));
        }
        return wrong(['الحالات', got, ['paused', 'active+', 'expired', 'paused', 'active+', 'active']]);
    }],
    gone: ['حُذف من جهازٍ آخر: يُقال، ولا يعود عرضاً', async (o) => {
        const w = await after({}, o, async (x) => { await x.arrive('D1', { status: 'deleted' }); await describe(x); });
        const silent = await after({}, o, (x) => x.arrive('D1', { status: 'deleted' })), only = await after({}, o, async (x) => { await x.arrive('D1', { status: 'deleted' }); await describe(x); }, 'ONLY');
        return done(w, '') + done(only, '') + done(silent, wrong(['حُفظ', w.saved, false], ['قيل', w.log.said.length === 1 && w.log.said[0].includes('حُذف')], ['كُتب', values(w), []], ['الصفّ', w.rows.get('D1').status, 'deleted'], ['وبلا تغييرٍ كذلك', [silent.saved, silent.log.said.length, silent.log.writes.length], [false, 1, 0]],
            ['و«حفظ التعديل فقط»', [only.saved, only.log.said.length, only.log.writes.length], [false, 1, 0]]));
    }],
    lost: ['غاب عن الذاكرة والنموذجُ مفتوح: يبقى هو، ولا يُنشر ثانيةً', async (o) => {
        const w = await after({}, o, async (x) => { x.setDeals(() => []); await x.go(300); await describe(x); });
        return done(w, wrong(...save(w), ['كُتب', w.log.writes, [{ op: 'update', id: 'D1', value: { description: 'وصف جديد' } }]], ['عددُ الصفوف', w.rows.size, 1], ['وعاد إلى القائمة', w.app.deals.map((d) => d.id), ['D1']]));
    }],
    twice: ['ضغطتان: حفظٌ واحد', async (o) => {
        const w = await STORE_PAGE(world({}, o)); await describe(w);
        const b = w.ui.buttons(w.PUBLISH)[0]; w.ui.tap(b); w.ui.tap(b); await w.go(3000);
        return done(w, wrong(['كُتب', w.log.writes.length, 1]));
    }],
    refused: ['ردَّه الخادم: يُقال سببُه، وما كُتب في النموذج باقٍ والزرّان يعملان', async (o) => {
        const w = await after({}, { ...o, refuse: () => ({ message: 'LOCATION_LIMIT_EXCEEDED: 1' }) }, describe);
        return done(w, wrong(['حُفظ', w.saved, false], ['قيل', w.log.said.length, 1], ['الوصف', w.ui.html().includes('وصف جديد')], ['الزرّان', w.both(), 'true true']));
    }],
    where: ['موقعُ الجوّال لعرضٍ أُغلق لا يُكتب في الذي بعده', async (o) => {
        const w = await MY_DEALS(world({}, { ...o, others: [OTHER], cap: 3, gps: JEDDAH })); await openPlace(w);
        w.ui.tap(w.ui.all((n) => n.type === 'button' && /موقعي/.test(w.ui.words(n)))[0]); await w.go(500);
        await w.ui.press('إلغاء التعديل والعودة'); await w.edit('D2'); await w.go(9000);
        const quiet = w.log.said.length; await w.press(w.PUBLISH, 1000);
        return done(w, wrong(['قيل', quiet, 0], ['حُفظ', w.ui.has('تم الحفظ بنجاح')], ['كُتب', values(w), []]));
    }],
    upload: ['وصورتُه كذلك', async (o) => {
        const w = await MY_DEALS(world({}, { ...o, others: [OTHER], cap: 3, photoMs: 5000 })); await w.photo(); await w.go(500);
        await w.ui.press('إلغاء التعديل والعودة'); await w.edit('D2'); await w.go(9000); await w.press(w.PUBLISH, 1000);
        return done(w, wrong(['حُفظ', w.ui.has('تم الحفظ بنجاح')], ['كُتب', values(w), []]));
    }],
    fresh: ['وبعد إغلاق التعديل يبدأ الجديدُ من المتجر فارغاً، ويُنشر صفّاً جديداً', async (o) => {
        const w = await MY_DEALS(world({ ...KINDS['رمزُه وحدودُه'], ...NORTH, gender: 'female' }, { ...o, cap: 3, shop: { googleMapsLink: '' } })); await w.go(500);
        await w.ui.press('إلغاء التعديل والعودة'); await w.go(300); await fillNew(w); await w.press(w.NEW, 1000);
        const v = one(w);
        return done(w, wrong(['قيل', w.log.said, []], ['كيف', w.log.writes.map((x) => x.op), ['upsert']], ['معرّفٌ جديد', v.id !== 'D1' && w.rows.size === 2], ['المكان', at(v), at(row())], ['المدينة', v.city, 'riyadh_city'],
            ['بلا بقايا', [v.gender, v.pos_sku, v.max_per_booking, v.rebook_cooldown_minutes, v.google_maps_link], ['all', null, null, null, null]], ['الاسم', v.item_name, 'عرضٌ جديد'], ['الحال', v.status, 'active']));
    }],
    start: ['ومكانُ العرض الجديد: الفرعُ الرئيسيّ، أو رابطُ متجرٍ بلا فروع؛ ومن اختار غيرَه لم يعد رابطُ المتجر فوقه', (o) => each(['الرئيسيّ', 'رابطُ المتجر', 'مدينةٌ أخرى', 'فرع'], async (how) => {
        const w = open({ ...world({}, { ...o, cap: 3 }), rows: [], branches: how !== 'الرئيسيّ' && how !== 'فرع' ? [] : [HOME, branch('b2', { nameAr: 'فرع جدة', mapLat: 21.6, mapLng: 39.1, regionId: 'makkah', cityId: 'jeddah' })] }); await w.go(200);
        if (how === 'مدينةٌ أخرى') { await w.pick('اختر المنطقة', 'makkah'); await w.pick('اختر المدينة', 'jeddah'); }
        if (how === 'فرع') { w.ui.tap(w.ui.buttons('فرع جدة')[0]); }
        await w.go(5000); await fillNew(w); await w.press(w.NEW, 1000);
        const v = one(w), want = { 'الرئيسيّ': ['riyadh_city', null, STORE.lat], 'رابطُ المتجر': ['dammam', SHOP_LINK, 26.42], 'مدينةٌ أخرى': ['jeddah', null, 21.4858], 'فرع': ['jeddah', null, 21.6] }[how];
        return done(w, wrong(['قيل', w.log.said, []], ['المكان', [v.city, v.google_maps_link, v.map_lat], want]));
    })],
    row: ['والمكانُ يُقرأ من الصفّ ويُكتب فيعود كما كان، وما لا دبّوسَ له يبقى بلا دبّوس', async (o) => {
        const w = open(world({}, o)), { dealRow } = w.load('src/repositories/dealRow'), place = (v) => ['location_id', 'map_lat', 'map_lng', 'region', 'city', 'google_maps_link'].map((k) => v[k] ?? null);
        return done(w, wrong(...Object.entries(KINDS).map(([kind, over]) => [kind, place(dealRow(w.dealRepository.mapRowToDeal(row(over)))), place(row(over))])));
    }],
    english: ['وبالإنجليزيّة', async (o) => {
        const w = await after({}, { ...o, language: 'en' }, async (x) => { await x.arrive('D1', { status: 'deleted' }); });
        return done(w, wrong(['حُفظ', w.saved, false]));
    }],
};
const NAMES = Object.fromEntries(Object.entries(CASES).map(([k, [name]]) => [k, name]));
const why = {};
/** يشغّل ما طُلب من المشاهد؛ وما رمى فهو سقوطٌ يُقال سببُه. */
const run = async (keys, o = {}) => {
    const got = {};
    for (const k of keys) { try { why[k] = await CASES[k][1](o); } catch (e) { why[k] = `رمى: ${String(e.stack).slice(0, 300)}`; } got[k] = !why[k]; }
    return got;
};

const REPO = 'src/repositories/dealRepository.ts', ROW = 'src/repositories/dealRow.ts';
/** [ما الذي انكسر، أين، من، إلى، ما يجب أن يسقط، ما يجب أن يبقى] */
const BREAKS = [
    ['أثرُ المتجر يكتب في عرضٍ فُتح في الرسمة نفسِها (شكوى v17.53)', PAGE, 'if (opened.current || placeChosen.current || picked.current) return;', 'if (editingDealId) return;', ['door1'], ['door2']],
    ['الفرقُ يُقاس عن العرض المحفوظ لا عمّا يكتبه حفظٌ بلا لمس', PAGE, 'existingDeal && (asOpened.current ? baselineOf(asOpened.current, opened.current ?? existingDeal, then, now, !keepEnd && (forcePublish || then.time !== now.time)) : existingDeal)', 'existingDeal', ['door2'], ['move']],
    ['بقاءُ الموقع لا يُقاس', PAGE, 'const placeKept = !!savedPlace &&', 'const placeKept = false &&', ['look'], ['price']],
    ['سعرُ العرض ذي الأنواع من خانته', PAGE, '(cheapest ?? originalPrice)', 'originalPrice', ['door2'], ['price']],
    ['وكمّيتُه من خانتها', PAGE, 'variantQtySum ?? (isUnlimited', '(isUnlimited', ['door2'], ['stock']],
    ['موعدُ البدء بلا حقليه', PAGE, 'compose({ startsAt: scheduledEnabled ? new Date(scheduledAt).getTime() : undefined })', 'compose({})', ['word'], ['price']],
    ['نقلُ الدبّوس لا ينظر في الرابط', PAGE, '        dropFarLink();\n    }, [dropFarLink]);', '    }, [dropFarLink]);', ['move'], ['nudge', 'link']],
    ['وأيُّ نقلٍ يُفرّغه', PAGE, 'pinAt.current[1]) <= 0.5) return;', 'pinAt.current[1]) <= 0) return;', ['nudge'], ['move']],
    ['رابطٌ قديمٌ يُقرأ فوق دبّوسٍ اختاره صاحبُه', PAGE, 'force ? placeTurn.current : linkTurn.current', 'placeTurn.current', ['tap', 'start'], ['link']],
    ['تصحيحُ المدينة ينقل الدبّوس', PAGE, 'if (!placeChosen.current || !isNearCity(city, mapPos[0], mapPos[1]))', 'if (city)', ['town'], ['start']],
    ['كمّياتُ الأنواع كما كانت عند الفتح', REPO, '[next, was] = [withLiveStock(next, was, from.live, from.holds), withLiveStock(was, was, from.live, from.holds)];', 'void from;', ['sold', 'branches'], ['word']],
    ['الحفظُ يعيد النشرَ دائماً', PAGE, "was, forcePublish ? 'active' : undefined, missed", "was, 'active', missed", ['state'], ['word']],
    ['الاسمُ القديم يُحاكَم ولو لم يُلمس', PAGE, "touched(typed, 'item_name', 'variants') && {", '{', ['old'], ['word']],
    ['سقفُ المواقع لا يُنظر فيه عند عودة الموقوف', PAGE, "(moved || existingDeal?.status !== 'active')", 'moved', ['resume'], ['move']],
    ['العرضُ الغائب عن الذاكرة يصير جديداً', PAGE, 'deals.find(d => d.id === editingDealId) ?? opened.current ?? undefined', 'deals.find(d => d.id === editingDealId)', ['lost'], ['word']],
    ['موقعُ الجوّال يلحق بالعرض التالي', PAGE, 'if (turn !== formTurn.current) return;   // أُغلق النموذجُ الذي سأل، أو فُتح غيرُه', '', ['where'], ['upload']],
    ['والصورةُ كذلك', PAGE, 'if (turn !== formTurn.current) return;   // الصورةُ لعرضٍ أُغلق نموذجُه', '', ['upload'], ['where']],
    ['يُكتب الصفُّ كلُّه', ROW, 'JSON.stringify(value) !== JSON.stringify(before[key])', 'true', ['word', 'photo'], ['gone']],
    ['الحالُ تُكتب ولو لم تتغيّر', REPO, 'if (status && data.status !== status)', 'if (status)', ['door1'], ['fresh']],
    ['صفرُ صفوفٍ يُعدّ نجاحاً', REPO, "if (!data?.length) throw new Error('DEAL_GONE');", '', ['gone'], ['word']],
    ['وما حُذف يُعاد', REPO, ".eq('id', next.id).neq('status', 'deleted').select('id, on_hand')", ".eq('id', next.id).select('id, on_hand')", ['gone'], ['word']],
    ['ما لا دبّوسَ له يُقرأ عند خطّ الاستواء', REPO, 'd.map_lat == null || d.map_lng == null ? undefined : {', '{', ['row'], ['word']],
];

(async () => {
    const pick = (process.argv[2] || '').split(',').filter(Boolean), keys = pick.length ? pick : Object.keys(CASES);
    if (!process.argv.includes('--breaks')) {
        const got = await run(keys);
        for (const k of keys) check(NAMES[k], got[k], why[k]);
    }
    const brk = makeBreakOf(check);
    if (!pick.length || process.argv.includes('--breaks')) for (const [name, file, from, to, mustFail, mustPass] of BREAKS) {
        await brk(name, read(file), from, to, (broken) => run([...mustFail, ...mustPass], { patched: { [file]: broken } }), mustFail, mustPass)();
    }
    console.log(`\n${fail ? '❌' : '✅'} حفظُ العرض المعدَّل: ${pass} ناجحاً · ${fail} فاشلاً`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
