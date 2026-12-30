#!/usr/bin/env node
/**
 * test-keep-deal-expiry.js — تعديلُ عرضٍ سارٍ لا يمسّ موعدَ انتهائه (v17.47)
 *
 * بلاغُ ناصر (٢٥ ديسمبر ٢٠٢٦): «عند تعديل منتج متاح لا يحتفظ بنفس التعديلات وانما يريد
 * ان اعيد تحديد المده … وانما في حال … انتهاء العرض … او انتهاء كميته هنا يجب التعديل».
 *
 * تُنفَّذ دالّتا الفتح والحفظ من `SellerDashboard.tsx` بنصّهما الذي يُشحن (`lib/screenFns`)
 * على ساعةٍ يملكها الاختبار، ويُقرأ ما سيُكتب في القاعدة وما قيل للتاجر. ثمّ تُكسر كلُّ
 * قاعدةٍ وحدها ويُرى أن الساقطَ فحصُها هي.
 */
'use strict';
process.exitCode = 1;
const React = require('react');
const { read, makeLoader, live } = require('./lib/realModules');
const { screenFns } = require('./lib/screenFns');

const SCREEN = 'src/pages/SellerDashboard.tsx';
const RULES = 'src/utils/dealExpiryEdit.ts';
const LINES = 'src/components/seller/ExpiryKept.tsx';
const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;

/** ساعةٌ يملكها الاختبار — «الآن» ٢٥ ديسمبر ٢٠٢٦ ١٢:٠٠:٣٠ بتوقيت الجهاز. */
const START = new Date(2026, 11, 25, 12, 0, 30).getTime();
const clock = { now: START };
class FakeDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(clock.now); }
    static now() { return clock.now; }
}

const base = {
    id: 'd1', storeId: 'me', shopName: 'متجر', itemName: 'قهوة', category: 'food', gender: 'all', description: 'وصف',
    originalPrice: 10, discountedPrice: 10, quantity: 'unlimited', initialQuantity: 'unlimited', images: ['قديمة'], status: 'active',
};
/** «بالتاريخ»: كُتب قبل ساعتين لينتهي غداً ٩:٠٠ م — والحفظُ أنزل كسرَ الدقيقة كما يفعل. */
const endDate = new Date(2026, 11, 26, 21, 0, 0).getTime();
const byDate = { ...base, createdAt: START - 2 * HOUR, expiryType: 'date', expiryDate: '2026-12-26', expiresInMinutes: Math.floor((endDate - (START - 2 * HOUR)) / MIN) };
const byHours = { ...base, createdAt: START - HOUR, expiryType: 'hours', expiresInMinutes: 180 };
const byDays = { ...base, createdAt: START - DAY, expiryType: 'duration', expiresInMinutes: 3 * 1440 };
const byStock = { ...base, createdAt: START - 9 * DAY, expiryType: 'stock', expiresInMinutes: 525600, quantity: 7, onHand: 10, initialQuantity: 20 };
const endOf = (d) => Math.max(d.startsAt ?? 0, d.createdAt) + d.expiresInMinutes * MIN;

const { changedColumns } = makeLoader({})('src/repositories/dealRow');
/** مراجعُ الشاشة كما تبدأ. */
const refs = () => Object.fromEntries(['opened', 'asOpened', 'typedThen', 'unsure', 'reading', 'leaving', 'linkAt', 'pinAt', '_skipTrimNoticeRef', '_trimNoticeRef', 'didAutoLocateRef'].map((k) => [k, { current: null }])
    .concat(['formTurn', 'placeTurn', 'linkTurn', 'stamp'].map((k) => [k, { current: 0 }]), [['placeChosen', { current: false }], ['linkTyped', { current: false }], ['picked', { current: '' }], ['linkNow', { current: '' }], ['knownAt', { current: null }]]));

/** فتحُ النموذج على `deal` (أو نموذجٌ جديد)، و`touch` ما يغيّره التاجر، ثمّ «حفظ». */
const save = async (patched, deal, touch = () => {}, { stay = false, arabic = true, yes = true, season } = {}) => {
    clock.now = START;
    const said = [], asked = [], sent = [], wrote = [], order = [], later = [];
    const deals = deal ? [deal] : [];
    const known = {
        user: { id: 'me' }, isRTL: arabic, language: arabic ? 'ar' : 'en', isSaving: false, platformSettings: { seasonCampaign: season },
        MAX_LOCATIONS: 3, maxLocations: 3, mergedLocationChips: [], completeVariants: [], currentCandidateKey: 'loc:x', cellFromGroups: () => undefined,
        changedColumns, cheapest: null, variantQtySum: null, variantsDriving: false, get placeKept() { return !!known.opened.current; }, ...refs(),
        get scheduledAt() { const s = form.state; return s.scheduledEnabled && s.startDateG && s.startTimeStr ? `${s.startDateG}T${s.startTimeStr}` : ''; },
        otherLocationKeys: new Set(), setMapPos() {}, setView() {}, dropFarLink() {},
        get editingDeal() { return deals.find((d) => d.id === form.state.editingDealId); }, deals, branches: [],
        customAlert: async (t) => { said.push(t); }, customConfirm: async (t) => { asked.push(t); return yes; },
        updateDeal: async (d, was) => { sent.push(d); wrote.push(changedColumns(was, d)); order.push('حفظ'); return true; }, addDeal: async (d) => { sent.push(d); return true; },
        clearSoldOut: async () => { order.push('إعادة'); return true; }, dealRepository: { heldIfOut: async () => undefined },
        storageService: { uploadInlineImages: async (x) => x }, validationService: { sanitizeText: (x) => x },
        notifySetupGapsChanged() {}, saveBranch: async () => {}, locNameOf: () => 'موقع', history: { goBack() {} },
        window: { scrollTo() {} }, setTimeout: (f) => { later.push(f); }, clearTimeout() {},
    };
    const form = screenFns({ file: SCREEN, patched, globals: { Date: FakeDate }, known, state: { variantLocGroups: {}, mapPos: [24.7, 46.6], selectedCity: 'riyadh_city', selectedRegion: 'riyadh' }, fns: ['openExpiry', 'openPlace', 'begin', 'resetForm', 'closeForm', 'handleEdit', 'showCity', 'putLink', 'typedNumbers', 'compose', 'typedNow', 'submitAction'] });
    if (deal) {
        form.handleEdit(deal);
        // كما في أثر `formNo`: ما يكتبه حفظُه لو لم يُمسّ. (الأثرُ نفسُه في `test-edit-save.js` على الشاشة الحقيقيّة.)
        known.asOpened.current = form.compose({ startsAt: form.state.scheduledEnabled ? new Date(known.scheduledAt).getTime() : undefined });
        known.typedThen.current = form.typedNow();
    }
    else Object.assign(form.state, { itemName: 'شاي', shopName: 'متجر', originalPrice: '5', discountedPrice: '5', category: 'food', images: ['جديدة'] });
    const opened = { ...form.state };
    await touch(form.state, { deals, form, known });
    await form.submitAction(stay);
    const atSave = { ...form.state };
    later.forEach((f) => f());
    return { wrote: sent[0], columns: Object.keys(wrote[0] || {}).sort().join(), row: wrote[0], again: wrote[1], count: sent.length, said, asked, order, opened, atSave, now: clock.now };
};
const newPicture = (s) => { s.images = ['جديدة']; };
const silent = (r) => r.said.length === 0 && r.asked.length === 0;
/** كُتبت الصورةُ الجديدة وحدها، والعمرُ في يد التاجر حرفاً بحرف (ومنه يُقاس الموسم). */
const untouched = (r, d, columns = 'images') => r.count === 1 && silent(r) && r.wrote.images[0] === 'جديدة' && r.columns === columns
    && ['createdAt', 'startsAt', 'expiresInMinutes', 'expiryType', 'expiryDate'].every((k) => r.wrote[k] === d[k]);
/** عدٌّ جديدٌ من لحظة الحفظ. */
const fresh = (r, minutes) => r.count === 1 && r.wrote.createdAt === r.now && r.wrote.startsAt === undefined && r.wrote.expiresInMinutes === minutes;
const refused = (r, re) => r.count === 0 && r.said.length === 1 && re.test(r.said[0]);
const arabicIn = (t) => /[\u0600-\u06FF]/.test(t);

const NAMES = {
    date: '«بالتاريخ» سارٍ: تُبدَّل الصورةُ فتُحفظ، ولا يُسأل عن التاريخ ولا يتغيّر',
    hours: '«بالساعات» سارٍ: الموعدُ كما هو',
    days: '«بالأيام» سارٍ: الموعدُ كما هو',
    stock: '«بالكمية» سارٍ: الموعدُ والكمّيةُ الأولى كما هما',
    limit: 'وحدُّ الطلب يتغيّر وحده',
    typed: 'كتابةُ كمّيةٍ لعرضٍ سارٍ تكتبها وحدها، والموعدُ باقٍ',
    sold: 'ما بيع والنموذجُ مفتوحٌ لا يُعيده حفظُ الصورة',
    legacy: 'وعرضٌ قديمٌ بلا نوعٍ لا يُكتب له نوعٌ ولا مدّة',
    launched: 'عرضٌ مجدولٌ انطلق: موعدُ انطلاقه باقٍ فلا ينتهي قبل وقته',
    near: 'وما اقترب موعدُ بدئه لا يُردّ حفظُه لأنه اقترب',
    sooner: 'أُطفئت الجدولةُ: المدّةُ بطولها من الآن',
    later: 'أُخّر البدءُ: «بالساعات» بطولها منه، و«بالتاريخ» على تاريخه',
    beyond: 'بدءٌ بعد التاريخ يُردّ بسببه',
    change: '«تغيير المدة» يجد التاريخَ والساعةَ كما حُفظا، والعدُّ من الآن',
    changeH: '«تغيير المدة» لِـ«بالساعات»: المدّةُ المكتوبة من لحظة الحفظ',
    over: 'انتهى التاريخُ: يُفتح فارغاً ويُطلب تاريخ',
    overH: 'انتهت الساعاتُ: الحقلُ فارغٌ ولا يُحفظ بلا مدّةٍ جديدة، وما كُتب يبدأ من الآن',
    overD: 'وانتهت الأيامُ: لا تُعاد المدّةُ القديمةُ بضغطة «حفظ»',
    midway: 'انتهى والنموذجُ مفتوح: يُقال ذلك ولا يُحفظ شيء',
    gone: 'نفدت الكمّية: يُطلب غيرُها ولا تصير «لامحدود»',
    refill: 'وكمّيةٌ جديدة تكفي، والموعدُ الباقي باقٍ',
    held: 'وما كلُّه محجوزٌ يُطلب أكثرُ من المحجوز',
    zero: 'صفرٌ في عرضٍ جديدٍ يُردّ ولا يُنشر «لامحدود»',
    flag: 'موسومٌ «نفد»: يُسأل، و«موافق» يُعيده مع الحفظ (وبعده في المستودع — `test-edit-edges.js`)',
    flagNo: 'و«إلغاء» يحفظ ويُبقيه «نفد»',
    flagQty: 'وكمّيةٌ أكبر تُعيده بلا سؤال',
    flagLess: 'وكمّيةٌ أقلُّ يُسأل عنها',
    season: 'وعرضُ الموسم يُقاس على موعده الباقي',
    fresh: 'عرضٌ جديدٌ بلا مدّةٍ يُردّ، وبمدّةٍ يبدأ من الآن',
    english: 'والإنجليزيُّ يُقال له كلُّه بالإنجليزيّة',
    line: 'السطرُ يقول الدقيقةَ التي اختارها التاجر، وزرُّه يفتح المدّة',
    lineMove: 'ويتبع موعدَ البدء كما سيُحفظ',
    note: 'والمنتهي يقول إنه انتهى، والسارِي يعرض الرجوعَ إلى موعده',
    goneLine: 'والنافدُ يقول إنه نفد، وغيرُه لا يُقال له شيء',
};

const cases = async (patched = {}) => {
    const got = {};
    const at = (h, m = 0, day = 25) => new Date(2026, 11, day, h, m, 0).getTime();
    /** موعدُ البدء كما يكتبه التاجر: يومٌ في التقويم وساعة. */
    const starts = (s, ts) => { const d = new Date(ts), p = (n) => String(n).padStart(2, '0'); Object.assign(s, { scheduledEnabled: true, startDateG: `2026-12-${p(d.getDate())}`, startTimeStr: `${p(d.getHours())}:${p(d.getMinutes())}` }); };
    const run = (...a) => save(patched, ...a);
    let r;

    got.date = untouched(await run(byDate, newPicture), byDate);
    got.hours = untouched(await run(byHours, newPicture), byHours);
    got.days = untouched(await run(byDays, newPicture), byDays);
    r = await run(byStock, newPicture);
    got.stock = untouched(r, byStock) && r.wrote.quantity === 10 && r.wrote.initialQuantity === 20;
    r = await run(byDate, (s) => { s.images = ['جديدة']; s.maxPerBooking = '2'; });
    got.limit = untouched(r, byDate, 'images,max_per_booking') && r.wrote.maxPerBooking === 2;
    const capped = { ...byHours, quantity: 7, onHand: 10, initialQuantity: 20 };
    r = await run(capped, (s) => { s.quantity = 30; });
    got.typed = r.count === 1 && silent(r) && r.wrote.quantity === 30 && r.wrote.initialQuantity === 30
        && r.wrote.createdAt === capped.createdAt && r.wrote.expiresInMinutes === 180;
    r = await run(capped, (s, { deals }) => { newPicture(s); deals[0] = { ...capped, quantity: 6, onHand: 9 }; });
    got.sold = untouched(r, capped);
    const legacy = { ...byHours, expiryType: undefined, expiresInMinutes: undefined };
    r = await run(legacy, newPicture);
    got.legacy = r.count === 1 && silent(r) && r.wrote.expiryType === undefined && r.wrote.expiresInMinutes === 120 && r.wrote.createdAt === legacy.createdAt;

    const launched = { ...byHours, createdAt: START - 9 * DAY, startsAt: at(11), expiresInMinutes: 180 };
    r = await run(launched, newPicture);
    got.launched = untouched(r, launched) && endOf(r.wrote) === at(14);
    const soon = { ...byHours, createdAt: START - DAY, startsAt: at(12, 5) };
    r = await run(soon, newPicture);
    const passed = await run(soon, (s) => { newPicture(s); clock.now = at(12, 7); });
    got.near = untouched(r, soon) && untouched(passed, soon);
    const planned = { ...byHours, createdAt: START - DAY, startsAt: at(18) };
    const plannedDate = { ...byDate, createdAt: START - DAY, startsAt: at(18), expiresInMinutes: Math.floor((endDate - at(18)) / MIN) };
    r = await run(planned, (s) => { s.scheduledEnabled = false; });
    const offDate = await run(plannedDate, (s) => { s.scheduledEnabled = false; });
    got.sooner = fresh(r, 180) && silent(r) && offDate.count === 1 && offDate.wrote.startsAt === undefined
        && endOf(offDate.wrote) <= endDate && endOf(offDate.wrote) > endDate - MIN;
    r = await run(planned, (s) => starts(s, at(20)));
    const laterDate = await run(byDate, (s) => starts(s, at(20)));
    got.later = silent(r) && r.wrote.startsAt === at(20) && r.wrote.expiresInMinutes === 180
        && silent(laterDate) && laterDate.wrote.startsAt === at(20) && Math.abs(endOf(laterDate.wrote) - endDate) < MIN && laterDate.wrote.expiryDate === '2026-12-26';
    got.beyond = refused(await run(byDate, (s) => starts(s, at(9, 0, 27))), /لا يمكن أن ينتهي العرض قبل أن يبدأ/);

    r = await run(byDate, (s) => { s.expiryKept = false; });
    got.change = r.opened.expiryGregorian === '2026-12-26' && r.opened.expiryTimeStr === '21:00' && /^14\d\d-\d\d-\d\d$/.test(r.opened.expiryHijriDisplay)
        && silent(r) && r.count === 1 && r.wrote.createdAt === r.now && Math.abs(endOf(r.wrote) - endDate) < MIN;
    r = await run(byHours, (s) => { s.expiryKept = false; s.expiryHours = '٥'; });
    got.changeH = r.opened.expiryHours === '3' && silent(r) && fresh(r, 300);

    const overDate = { ...byDate, createdAt: START - 5 * DAY, expiryDate: '2026-12-22', expiresInMinutes: 2 * 1440 };
    r = await run(overDate, newPicture);
    got.over = r.opened.expiryKept === false && r.opened.expiryGregorian === '' && refused(r, /حدّد متى ينتهي العرض/);
    const overHours = { ...byHours, createdAt: START - 9 * HOUR };
    r = await run(overHours, newPicture);
    got.overH = r.opened.expiryKept === false && r.opened.expiryHours === '' && refused(r, /حدّد متى ينتهي العرض|تحديد تاريخ انتهاء أو مدة/);
    r = await run(overHours, (s) => { s.expiryHours = '٥'; });
    got.overH = got.overH && silent(r) && fresh(r, 300);
    const overDays = { ...byDays, createdAt: START - 40 * DAY };
    r = await run(overDays, newPicture);
    got.overD = r.opened.expiryKept === false && r.opened.days === '' && refused(r, /حدّد متى ينتهي العرض|تحديد تاريخ انتهاء أو مدة/);
    r = await run(byHours, () => { clock.now = START + 3 * HOUR; });
    got.midway = refused(r, /انتهت مدة العرض وأنت تعدّله/) && r.atSave.expiryKept === false;

    const gone = { ...byDays, quantity: 0, onHand: 0, initialQuantity: 20 };
    got.gone = refused(await run(gone, newPicture), /نفدت كمية هذا العرض/);
    r = await run(gone, (s) => { s.quantity = 8; });
    got.refill = silent(r) && r.count === 1 && r.wrote.quantity === 8 && r.wrote.initialQuantity === 8 && r.wrote.createdAt === gone.createdAt;
    const held = { ...byDays, quantity: 0, onHand: 3, initialQuantity: 20 };
    r = await run(held, (s) => { s.quantity = 5; });
    got.held = refused(await run(held, newPicture), /محجوز \(3\)/) && silent(r) && r.wrote.quantity === 5;
    got.zero = refused(await run(null, (s) => { s.quantity = 0; s.expiryType = 'duration'; s.days = '2'; }), /الكمية صفر/);
    const flagged = { ...byDays, quantity: 7, onHand: 7, initialQuantity: 7, soldOut: true };
    r = await run(flagged, newPicture);
    got.flag = r.asked.length === 1 && /موسوم «نفد»/.test(r.asked[0]) && r.order.join() === 'حفظ' && r.wrote.soldOut === false && r.wrote.createdAt === flagged.createdAt;
    r = await run(flagged, newPicture, { yes: false });
    got.flagNo = r.asked.length === 1 && r.order.join() === 'حفظ' && r.wrote.soldOut !== false;
    r = await run(flagged, (s) => { s.quantity = 9; });
    got.flagQty = r.asked.length === 0 && r.order.join() === 'حفظ' && r.wrote.soldOut === false;
    r = await run(flagged, (s) => { s.quantity = 3; });
    got.flagLess = r.asked.length === 1 && r.wrote.quantity === 3;

    const campaign = { seasonId: 's', publicFrom: '2026-12-01', publicTo: '2026-12-26' };
    const seasonal = { ...byDate, seasonId: 's' };
    const lastHours = { ...byHours, createdAt: START - 2 * HOUR, expiresInMinutes: 13 * 60, seasonId: 's' };   // ينتهي قبل منتصف الليل، ولو عُدّ من الآن تجاوزه
    r = await run(seasonal, newPicture, { season: campaign });
    got.season = untouched(r, seasonal) && r.wrote.seasonId === 's'
        && untouched(await run(lastHours, newPicture, { season: { ...campaign, publicTo: '2026-12-25' } }), lastHours)
        && untouched(await run(seasonal, newPicture, { season: { ...campaign, publicTo: '2026-12-25' } }), seasonal)   // قُدّمت نهايةُ الموسم بعد نشره، ولم يمسّ مدّتَه
        && refused(await run(seasonal, (s) => { s.expiryKept = false; }, { season: { ...campaign, publicTo: '2026-12-25' } }), /نهاية الموسم/);
    r = await run(null, (s) => { s.expiryType = 'duration'; s.days = '2'; });
    got.fresh = (await run(null)).count === 0 && silent(r) && fresh(r, 2880) && r.wrote.initialQuantity === 'unlimited';

    const english = [
        (await run(byHours, () => { clock.now = START + 3 * HOUR; }, { arabic: false })).said,
        (await run(gone, newPicture, { arabic: false })).said, (await run(held, newPicture, { arabic: false })).said,
        (await run(null, (s) => { s.quantity = 0; s.expiryType = 'duration'; s.days = '2'; }, { arabic: false })).said,
        (await run(flagged, newPicture, { arabic: false })).asked,
    ].flat();

    // السطورُ كما تُرسم
    clock.now = START;
    const { ExpiryKept, ExpiryNote, StockGone } = makeLoader({ patched, globals: { Date: FakeDate }, stubs: { 'repositories/dealRepository': { dealRepository: { openHolds: async () => [] } } } })('src/components/seller/ExpiryKept');
    let opened = 0;
    const kept = (deal, more = {}) => live(ExpiryKept, { deal, isRTL: true, onChange: () => { opened++; }, ...more });
    const ui = kept(byDate);
    await ui.press('تغيير المدة');
    got.line = /٢٦ ديسمبر ٢٠٢٦/.test(ui.text()) && /٩:٠٠/.test(ui.text()) && opened === 1
        && /حين تنفد كميته/.test(kept(byStock).text()) && /9:00/.test(kept(byDate, { isRTL: false }).text());
    got.lineMove = /١١:٠٠/.test(kept(planned, { start: at(20) }).text()) && /٩:٠٠/.test(kept(planned, { start: at(18) }).text());
    let back = 0;
    const note = (deal, more = {}) => live(ExpiryNote, { deal, type: 'hours', scheduled: false, isRTL: true, onKeep: () => { back++; }, ...more });
    const running = note(byHours);
    await running.press('إبقاء الموعد الحالي');
    got.note = /انتهت مدة هذا العرض/.test(note(overHours).text()) && !/إبقاء الموعد/.test(note(overHours).text()) && back === 1
        && /من لحظة الحفظ/.test(running.text()) && /من موعد البدء/.test(note(byHours, { scheduled: true }).text())
        && !/المدة الجديدة/.test(note(byDate, { type: 'date' }).text()) && note(undefined).text() === '';
    const goneLine = (deal, isRTL = true) => live(StockGone, { deal, isRTL }).text();
    got.goneLine = /نفدت كمية هذا العرض/.test(goneLine(gone)) && /محجوز \(3\)/.test(goneLine(held)) && goneLine(byStock) === '' && goneLine(undefined) === '';
    const drawn = [kept(byDate, { isRTL: false }), kept(byStock, { isRTL: false }), note(overHours, { isRTL: false }), note(byHours, { isRTL: false }),
        note(byHours, { isRTL: false, scheduled: true })].map((x) => x.text()).concat(goneLine(gone, false), goneLine(held, false));
    got.english = english.length === 5 && [...english, ...drawn].every((t) => t.length > 8 && !arabicIn(t));
    return got;
};

/** ما في الشاشة ولا تبلغه الدالّتان: وصلُ السطور بالحالة، والحقلان اللذان يقلبان المدّة. */
const wired = (src) => [
    "{expiryKept && editingDeal ? (",
    "<ExpiryKept deal={editingDeal} isRTL={isRTL} onChange={() => setExpiryKept(false)}",
    "start={scheduledEnabled ? (new Date(scheduledAt).getTime() || editingDeal.startsAt) : undefined} />",
    "<ExpiryNote deal={editingDeal} type={expiryType} scheduled={scheduledEnabled} isRTL={isRTL} onKeep={() => editingDeal && openExpiry(editingDeal)} />",
    "<StockGone deal={editingDeal} isRTL={isRTL} />",
    "<AwayHeld deal={editingDeal} now={compose} isRTL={isRTL} />",
    "if (e.target.checked && expiryType === 'stock') { setExpiryType('hours'); setExpiryKept(false); }",
    "if (!expiryKept && !isUnlimited && val && expiryType === 'hours' && !expiryHours) setExpiryType('stock');",
].filter((x) => src.split(x).length !== 2);

const BREAKS = [
    ['الحفظُ يُعيد العدَّ دائماً (العيبُ القديم)', SCREEN, 'const keepEnd = expiryKept && !!was;', 'const keepEnd = false && !!was;',
        'date hours days stock limit typed sold legacy launched near refill flag season'],
    ['التاريخُ لا يُستعاد (العيبُ القديم)', RULES, 'fields.date = deal.expiryDate;', '', 'change season'],
    ['والمنتهي يُفتح بمدّته القديمة', RULES, 'if (!isSpanRunning(deal)) return fields;', '', 'over overH overD'],
    ['والساعاتُ لا تُستعاد', RULES, 'fields.hours = String(minutes / 60);', '', 'changeH'],
    ['والمنتهي يُفتح كأنه سارٍ', SCREEN, 'setExpiryKept(isSpanRunning(deal))', 'setExpiryKept(true)', 'over overH overD midway'],
    ['والجديدُ يبدأ من غير الآن', SCREEN, 'createdAt: Date.now(),\n                startsAt', 'createdAt: 1,\n                startsAt', 'change changeH overH season fresh'],
    ['والساعةُ لا تُستعاد', RULES, 'fields.time = `', 'const lost = `', 'change'],
    ['موعدُ الانطلاق يُمحى عند التعديل', RULES, 'startsAt: deal.startsAt,\n', 'startsAt: undefined,\n', 'launched near sooner lineMove'],
    ['مدّةٌ تُقصّ حين تُطفأ الجدولة', RULES, 'createdAt: start === undefined ? now : deal.createdAt,', 'createdAt: deal.createdAt,', 'sooner'],
    ['تأخيرُ البدء يؤخّر التاريخ', RULES, "expiresInMinutes: deal.expiryType === 'date'\n", "expiresInMinutes: deal.expiryType === 'x' as string\n", 'sooner later'],
    ['موعدُ البدء يُقارن بما هو أدقّ من الدقيقة', RULES, 'if (start === undefined) return (deal.startsAt ?? 0) > now;', 'if (start === undefined) return deal.startsAt !== undefined;', 'launched'],
    ['ما اقترب يُردّ', SCREEN, 'if (startMs < minMs && !(keepEnd && !startChanged(existingDeal!, startMs))) {', 'if (startMs < minMs) {', 'near'],
    ['بدءٌ بعد التاريخ يمرّ', SCREEN, 'keptEndTs(existingDeal!, existingDeal!.startsAt)', 'keptEndTs(existingDeal!, startMs)', 'beyond'],
    ['انتهى وهو يُعدَّل فيُحفظ ميتاً', SCREEN, 'if (keepEnd && !isSpanRunning(existingDeal!)) {', 'if (keepEnd && !existingDeal) {', 'midway english'],
    ['الصفرُ يصير «لامحدود» (العيبُ القديم)', SCREEN, 'if (_typedZero) {', 'if (_typedZero && deals.length > 9) {', 'gone zero english'],
    ['وما لا يزيد على المحجوز يُنشر', SCREEN, 'if (held !== null) { await say(stockGapText(held, isRTL)); return; }', '', 'held english'],
    ['الأساسُ العرضُ كما هو الآن لا كما فُتح', SCREEN, 'opening = opened.current,', 'opening = opened.current && (deals.find(d => d.id === opened.current!.id) ?? opened.current),', 'sold'],
    ['الكمّيةُ الأولى تُنسى', RULES, 'next === fullStock(deal) ? deal.initialQuantity ?? next : next', 'next', 'stock'],
    ['صفٌّ قديمٌ يصير سنة', RULES, 'expiresInMinutes: deal.expiresInMinutes || NO_SPAN_MINUTES,', 'expiresInMinutes: deal.expiresInMinutes,', 'legacy'],
    ['«نفد» يبقى بعد كمّيةٍ جديدة', SCREEN, "((typeof _nextQty === 'number' && _nextQty > shown) || await customConfirm(backOnSaleAsk(isRTL)))", '(await customConfirm(backOnSaleAsk(isRTL)))', 'flagQty'],
    ['وأيُّ عددٍ غيرِ ما كان جواب', SCREEN, "_nextQty > shown)", '_nextQty !== shown)', 'flagLess'],
    ['«نفد» يُطفأ بلا سؤال', SCREEN, "((typeof _nextQty === 'number' && _nextQty > shown) || await customConfirm(backOnSaleAsk(isRTL)))", 'true', 'flag flagNo flagLess english'],
    ['الموسمُ يُقاس على حقولٍ مطويّة', SCREEN, "if (seasonTag && touched(draft, 'season_id',", "if (seasonTag && (draft, true || 'season_id',", 'season'],
    ['والسطرُ يقول الدقيقةَ التي قبلها', RULES, 'Math.ceil((ts - 2000) / MINUTE) * MINUTE', 'Math.floor(ts / MINUTE) * MINUTE', 'later change line'],
    ['والسطرُ لا يتبع البدء', LINES, 'keptEndTs(deal, start)', 'keptEndTs(deal, deal.startsAt)', 'lineMove'],
    ['والمنتهي لا يقول إنه انتهى', LINES, 'if (!isSpanRunning(deal)) {', 'if (!deal) {', 'note'],
    ['والنافدُ لا يقول إنه نفد', LINES, 'stockGap(deal, 0, undefined,', 'stockGap(undefined, 0, undefined,', 'goneLine english'],
];

(async () => {
    let bad = 0;
    const say = (ok, name, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}${ok || !why ? '' : `\n      ${why}`}`); if (!ok) bad++; };
    console.log('\nتعديلُ عرضٍ سارٍ لا يمسّ موعدَ انتهائه');
    const got = await cases();
    for (const [k, name] of Object.entries(NAMES)) say(got[k] === true, name, `${k} = ${got[k]}`);
    const lost = wired(read(SCREEN));
    say(!lost.length, 'والسطورُ والحقولُ موصولةٌ بالحالة', lost[0]);

    console.log('🔨 كسرات');
    const fellOnce = new Set();
    for (const [name, file, from, to, want] of BREAKS) {   // واحدةً واحدة: الساعةُ مشتركة
        const src = read(file);
        if (src.split(from).length !== 2) { say(false, name, `المرساةُ ${src.split(from).length - 1} مرّة`); continue; }
        let fell;
        try { const g = await cases({ [file]: src.replace(from, () => to) }); fell = Object.keys(NAMES).filter((k) => g[k] !== true); } catch (e) { fell = [`رمت: ${e.message.slice(0, 120)}`]; }
        fell.forEach((k) => fellOnce.add(k));
        say(fell.join(' ') === want.split(' ').sort((a, b) => Object.keys(NAMES).indexOf(a) - Object.keys(NAMES).indexOf(b)).join(' '), name, `سقط: ${fell.join(' ') || 'لا شيء'} · المتوقَّع: ${want}`);
    }
    const never = Object.keys(NAMES).filter((k) => !fellOnce.has(k));
    say(!never.length, 'وكلُّ حالةٍ أسقطتها كسرة', never.join(' '));
    console.log(bad ? `\n❌ ${bad} فاشلاً\n` : `\n✅ ${Object.keys(NAMES).length} حالةً · ${BREAKS.length} كسرة\n`);
    process.exitCode = bad ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
