/**
 * test-booked-item.js — الطلبُ يقول ما حُجز، ولو عدّل التاجرُ عرضَه بعده (v17.59)
 * ═══════════════════════════════════════════════════════════════════════════
 * صار الطلبُ يبقى شهراً وأكثر، والتاجرُ يعدّل عرضَه خلالها. وكانت كلُّ شاشةٍ وورقةٍ تقرأ العرضَ كما صار: اسماً آخر وصورةً
 * أخرى وسعراً آخر، بلا نوعٍ ولا فرع. فهنا العرضُ عُدّل بعد الحجز كلُّه، والشاشاتُ الحقيقيّة تُركَّب فوقه.
 * والساعةُ ساعةُ نيويورك: المواعيدُ بتوقيت الرياض أينما فُتحت الصفحة.
 */
'use strict';
process.exitCode = 1;
process.env.TZ = 'America/New_York';
const { openApp, person, row, NOW } = require('./lib/appWorld');
const { makeLoader } = require('./lib/realModules');
const { suite } = require('./lib/dealFormKit');
const { mountScreen } = require('./lib/liveScreen');
const { open: shop, PAGE: SHOP } = require('./lib/dealFormWorld');

const REPO = 'src/repositories/bookingRepository.ts', APP = 'src/context/AppContext.tsx', ITEM = 'src/utils/bookedItem.ts', NOTES = 'src/utils/buyerNote.ts', PAPER = 'src/utils/printInvoice.ts',
    PAGE = 'src/pages/Bookings.tsx', RECEIPT = 'src/pages/BookingReceipt.tsx', SCAN = 'src/components/BarcodeScanner.tsx', STRIP = 'src/components/seller/OrderFulfillmentStrip.tsx', ZZ = 'src/pages/ZzItem.tsx';
const HOUR = 3600e3, DAY = 24 * HOUR;
/** ما يكتبه الموقعُ في الملاحظات يوم الحجز، بلغة المشتري. */
const NOTE = '📦 Order details:\n• كيلو ×2 (80 SAR)\n   ↳ (1) الطحن: ناعم (+5 SAR)\n\n📝 معي 50 SAR\n💰 Total: 85 SAR (80 + 5 extras)';
const users = [{ id: 'S', name: 'ت', shop: 'متجر', user_type: 'seller' }, { id: 'B', name: 'م', user_type: 'buyer' }];
/** ما كتبته القاعدةُ لحظةَ الحجز: ما اختاره المشتري وحدَه. */
const COPY = { item_name: 'بنٌّ يمنيّ', name_norm: 'بن يمني', shop: 'الاسمُ القديم', discounted_price: 40, images: ['https://img.test/old.jpg'], pos_sku: 'M1', city: 'riyadh', region: 'riyadh',
    variants: [{ id: 'v1', label: 'كيلو', price: 40, posSku: 'K1' }], options: [{ id: 'g1', title: 'الطحن', choices: [{ id: 'c1', label: 'ناعم', price: 5 }] }],
    locations: [{ id: 'L1', name: 'فرعُ العليا', nameEn: 'Olaya branch', lat: 24.7, lng: 46.7 }] };
/** العرضُ اليوم: كلُّ ما فيه تغيّر، ومكانُه أيضاً. */
const edited = (id = 'n1') => row({ id, store_id: 'S', shop_name: 'الاسمُ الجديد', item_name: 'عطرُ وردٍ جديد', discounted_price: 99, images: ['https://img.test/new.jpg'], variants: null, options: null, rating_avg: 4.5, rating_count: 2, locations: [{ id: 'L9', name: 'فرعُ جدّة', lat: 21.5, lng: 39.1 }] });
const order = (barcode, o = {}) => ({ barcode, backup_code: 'K' + barcode, deal_id: 'n1', store_id: 'S', user_id: 'B', user_name: 'مشترٍ', booked_quantity: 2, status: 'pending', booked_at: NOW, expiry_time: NOW + 40 * DAY, created_at: new Date(NOW).toISOString(),
    prep_time: '15min', notes: null, fulfillment: 'pickup', location_id: 'L1', selected_options: [{ g: '__variant__', c: 'v1', qty: 2 }, { g: 'g1', c: 'c1', qty: 1 }], total_amount: 85, booked_item: COPY, ...o });
const past = (b) => ['completed', 'cancelled'].includes(b.status);
/** القائمةُ كما يردّها خادمٌ لم يُدمج النسخةَ في عرضه: الشاشةُ وحدَها تكفي. */
const browse = (a, w, me) => {
    const all = w.tables.bookings.filter((b) => (a.p_scope === 'seller' ? b.store_id : b.user_id) === me && (a.p_state === 'all' || past(b) === (a.p_state === 'past')));
    return { rows: all.slice(0, a.p_limit).map((b) => ({ ...b, deal: w.tables.deals.find((d) => d.id === b.deal_id) })), total: all.length, has_more: false, next_ts: null, next_id: null };
};
const EMPTY = 'import React from \'react\';\nexport default function ZzNone() { return <i />; }';
const open = async (o, who, bookings, more = {}) => {
    const w = await openApp({ ...o, ...more, patched: { [ZZ]: more.text || EMPTY, ...o.patched }, page: ZZ, session: who === 'S' ? person('S', 'seller') : person('B', 'buyer'),
        rpc: { browse_bookings: browse, lookup_booking_by_code: (a, x, me) => { const b = x.tables.bookings.find((y) => y.barcode === a.p_code && y.store_id === me); return b ? { found: true, booking: { barcode: b.barcode, backup_code: b.backup_code, status: b.status, quantity: b.booked_quantity } } : { found: false }; }, ...more.rpc },
        tables: { users, ratings: [], deals: more.deals || [edited()], bookings } });
    await w.wait(6000);
    w.of = (code) => w.app.bookings.find((b) => b.barcode === code);
    return w;
};
/** ما لا يسأل الخادمَ شيئاً: أداةٌ أو مكوّنٌ وحدَه. */
const alone = (o, stubs = {}) => makeLoader({ patched: o.patched || {}, stubs: { 'services/supabaseClient': { supabase: {} }, supabaseClient: { supabase: {} }, ...stubs } });
const quiet = { __esModule: true, default: () => null };
const around = Object.fromEntries(['PushOptIn', 'RefundAction', 'Sidebar', 'BookingThread', 'BranchContactRow', 'ReportDialog', 'DeliveryTrackMap', 'QrImage', 'SelfCloseNotice', 'InfiniteScrollSentinel'].map((n) => [`components/${n}`, quiet]));
const router = (path, params = {}, went = []) => { const h = { push: (u) => { went.push(u); }, replace() {}, goBack() {}, listen: () => () => {} }, at = { pathname: path, search: '' }; return { 'react-router-dom': { useHistory: () => h, useLocation: () => at, useParams: () => params, Link: (p) => p.children } }; };
/** صفحةُ «حجوزاتي» نفسُها، وبطاقةُ طلبٍ مفتوحة. */
const mine = async (o, bookings, code, more = {}) => {
    const went = [], w = await open(o, 'B', bookings, { ...more, text: "import Bookings from '../pages/Bookings';\nexport default Bookings;", stubs: { ...router('/bookings', {}, went), ...around, 'components/PullToRefresh': { __esModule: true, default: (p) => p.children }, 'hooks/useHeaderHeightRef': { useHeaderHeightRef: () => () => {} } } });
    w.went = went;      // لكلّ صفحةٍ سجلُّها: الحالاتُ تعمل معاً
    const card = w.ui.all((n) => n.props?.id === 'booking-' + code)[0]; if (card && !card.props['aria-expanded']) { await card.props.onClick({ stopPropagation() {}, target: {}, currentTarget: {} }); await w.wait(1500); }
    return w;
};
const maps = (w) => w.ui.all((n) => n.type === 'a' && /google\.com\/maps/.test(n.props.href || '')).map((n) => n.props.href.replace(/^.*destination=|&.*$/g, ''));
const pictures = (w) => w.ui.all((n) => n.type === 'img').map((n) => String(n.props.src)).join(' ');
/** الإيصالُ العامّ `/booking/…` فوق جواب `get_booking_card`. */
const receipt = async (o, language, data) => {
    const user = { id: 'B' }, app = { language, user, isAuthReady: true }, rpc = async () => ({ data, error: null });
    const load = makeLoader({ patched: o.patched || {}, stubs: { 'context/AppContext': { useApp: () => app }, 'services/supabaseClient': { supabase: { rpc } }, supabaseClient: { supabase: { rpc } }, 'components/Navbar': quiet, 'components/BottomNav': quiet, ...router('/booking/7', { barcode: '7' }) } });
    const ui = mountScreen(load(RECEIPT).default, {}); await ui.settle(); return ui;
};
const CARD = { ...order('7', { status: 'acknowledged', notes: '📦 تفاصيل الطلب:\nكيلو ×2\nالإجمالي: 85 ر.س' }), viewer_is_buyer: true, deal_exists: true, item_name: COPY.item_name, shop_name: 'الاسمُ الجديد', discounted_price: 40, image: COPY.images[0] };
const missing = (t, want, never = []) => [...want.filter((x) => !t.includes(x)).map((x) => 'ناقص: ' + x), ...never.filter((x) => t.includes(x)).map((x) => 'لا يجب: ' + x)].join(' · ');
const letters = (t) => (t.match(/[ء-ي]{2,}[^A-Za-z0-9]{0,40}/) || [''])[0];

const CASES = {
    mine: ['بطاقةُ المشتري: الاسمُ والصورةُ والإجماليُّ والفرعُ كما حُجزت، والاتجاهاتُ إلى الفرع نفسِه', async (o) => {
        const w = await mine(o, [order('7')], '7'), t = w.text(), got = missing(t + pictures(w), ['بنٌّ يمنيّ', 'الاسمُ الجديد', '85 ر.س', 'استلام من المتجر — فرعُ العليا', 'أظهر رمز الطلب للبائع', 'old.jpg', '★ 4.5'], ['عطرُ وردٍ', '99 ر.س', 'new.jpg', 'فرعُ جدّة']) || (maps(w).join() === '24.7,46.7' ? '' : 'خريطة ' + maps(w)); w.ui.close(); return got;
    }],
    rate: ['والمكتملُ فيه زرُّ التقييم، ولا اتجاهاتِ لما استُلم ولا «أظهر رمزه»', async (o) => {
        const w = await mine(o, [order('7', { status: 'completed', completed_at: new Date(NOW).toISOString() })], '7'); await w.ui.press('قيّم المنتج والمتجر'); const got = [w.went.join(), maps(w).length, /أظهر رمز الطلب/.test(w.text())].join(' '); w.ui.close(); return got === '/deal/n1 0 false' ? '' : got;
    }],
    memory: ['والذاكرةُ العامّة (الماسحُ والنغمة) تحمل ما حُجز، واسمُ المتجر الحيّ إن كان عرضُه في اليد', async (o) => {
        const w = await open(o, 'S', [order('7')]), b = w.of('7'), got = [b.deal.itemName, b.deal.shopName, b.deal.discountedPrice, b.deal.variants?.length, b.locationId, b.deal.id, b.deal.storeId].join(' '); w.ui.close();
        return got === 'بنٌّ يمنيّ الاسمُ الجديد 40 1 L1 n1 S' ? '' : got;
    }],
    reads: ['ومئةٌ وخمسون طلباً على مئةٍ وخمسين عرضاً لا يُسأل عن عروضها، ومن خادمٍ أقدمَ تُسأل مئةً مئة', async (o) => {
        const rows = (more) => Array.from({ length: 150 }, (_, i) => order('Z' + i, { deal_id: 'q' + i, ...more })), count = async (more) => {
            const w = await open(o, 'B', rows(more), { deals: Array.from({ length: 150 }, (_, i) => edited('q' + i)), rpc: { browse_deals: () => ({ rows: [], total: 0, has_more: false }) } }); const n = w.sent ? w.sent.length : 0, names = new Set(w.app.bookings.map((b) => b.deal.itemName)), deals = w.asks.filter((x) => x === 'deals/read').length; w.ui.close(); return [deals, [...names].join('+'), n * 0];
        }, a = await count({}), b = await count({ booked_item: undefined });
        return a[1] === 'بنٌّ يمنيّ' && b[1] === 'عطرُ وردٍ جديد' && b[0] - a[0] === 2 ? '' : JSON.stringify([a, b]);
    }],
    arrives: ['وطلبٌ وصل لحظتَها فيه نوعُه وفرعُه وإجماليُّه وطريقةُ استلامه', async (o) => {
        const w = await open(o, 'S', []); await w.live('bookings', 'INSERT', order('8', { fulfillment: 'delivery', delivery_fee: 10, total_amount: 95 })); await w.wait(500); const b = w.of('8');
        const got = b ? [b.deal.itemName, b.selectedOptions?.length, b.locationId, b.totalAmount, b.fulfillment, b.deliveryFee].join(' ') : 'لم يصل'; w.ui.close(); return got === 'بنٌّ يمنيّ 2 L1 95 delivery 10' ? '' : got;
    }],
    grows: ['وكميّةٌ عُدّلت من البوت تصل بإجماليّها إلى الذاكرة، ولا يضيع ما لم يُرسَل', async (o) => {
        const w = await open(o, 'S', [order('7', { notes: 'بلا كيس' })]); await w.live('bookings', 'UPDATE', { ...order('7'), booked_quantity: 5, total_amount: 205, notes: null, booked_item: undefined }); await w.wait(500); const b = w.of('7');
        const got = [b.bookedQuantity, b.totalAmount, b.notes, b.deal.itemName, b.status].join(' '); w.ui.close(); return got === '5 205 بلا كيس بنٌّ يمنيّ pending' ? '' : got;
    }],
    scan: ['والماسحُ يقول الاسمَ المحجوز والإجماليَّ، لا سعرَ اليوم، ولو كان الطلبُ خارج الذاكرة', async (o) => {
        const w = await open(o, 'S', [order('7')], { text: `import React from 'react'; import BarcodeScanner from '../components/BarcodeScanner';\nexport default function ZzScan() { return <BarcodeScanner isOpen onClose={() => {}} />; }`, stubs: { jsqr: { __esModule: true, default: () => null } } });
        w.app.bookings.length = 0; w.ui.type(w.ui.input('أدخل رقم الطلب أو الرمز الاحتياطي'), '7'); await w.ui.press('بحث عن الحجز'); await w.wait(1500);
        const got = missing(w.text() + pictures(w), ['بنٌّ يمنيّ', 'الإجمالي: 85 ر.س', 'old.jpg'], ['عطرُ وردٍ', '99 ر.س']); w.ui.close(); return got;
    }],
    single: ['وطلبٌ قديمٌ يُفتح من إشعارٍ يُقرأ بنوعه وفرعه بسؤالٍ واحد', async (o) => {
        const asked = [], one = (t, d) => { const q = { select: () => q, or: () => q, eq: () => q, abortSignal: () => q, maybeSingle: async () => (asked.push(t), { data: d, error: null }), single: async () => (asked.push(t), { data: d, error: null }), then: (f) => { asked.push(t); return Promise.resolve({ data: [d], error: null }).then(f); } }; return q; };
        const db = { from: (t) => one(t, t === 'bookings' ? order('7') : edited()), rpc: async () => ({ data: null, error: null }) }, b = await makeLoader({ patched: o.patched || {}, stubs: { 'services/supabaseClient': { supabase: db }, supabaseClient: { supabase: db } } })(REPO).bookingRepository.getByBarcode('7');
        const got = [asked.join(), b?.selectedOptions?.length, b?.locationId, b?.deal.itemName, b?.deal.shopName].join(' '); return got === 'bookings 2 L1 بنٌّ يمنيّ الاسمُ القديم' ? '' : got;
    }],
    paper: ['والورقةُ: النوعُ والإضافةُ بسعريهما والفرعُ والإجماليُّ ووقتُ الوصول، بالعربيّة والإنجليزيّة وبتوقيت الرياض', (o) => {
        const load = alone(o), { mapBookingRow } = load(REPO), { buildBookingInvoice, buildHtml } = load(PAPER), b = mapBookingRow(order('7', { expiry_time: Date.now() + 40 * DAY, booked_at: Date.UTC(2026, 11, 24, 22, 30) }), load('src/repositories/dealRepository.ts').dealRepository.mapRowToDeal(edited()));
        const [ar, en] = [true, false].map((rtl) => buildHtml(buildBookingInvoice(b, rtl)).replace(/<(style|svg)[\s\S]*?<\/\1>/g, ''));
        return missing(ar, ['كيلو', 'ناعم', 'فرعُ العليا', '85', '15 دقيقة', '25'], ['عطرُ وردٍ', '99', 'NaN']) || missing(en, ['Olaya branch', '15 min', '12/25/2026, 01:30'], ['فرعُ العليا', 'NaN']);
    }],
    notes: ['وتفاصيلُ طلبٍ حُجز بالإنجليزيّة تُقرأ بالعربيّة عند المشتري والتاجر وفي الإيصال، وكلامُ المشتري كما كتبه', async (o) => {
        const ar = ['📦 تفاصيل الطلب:', '(80 ر.س)', '(+5 ر.س)', '📝 معي 50 SAR', '💰 الإجمالي: 85 ر.س (80 + 5 إضافات)'], no = ['Order details', 'Total', 'extras', '80 SAR'];
        const w = await mine(o, [order('7', { notes: NOTE })], '7'), a = missing(w.text(), ar, no); w.ui.close();
        const see = async (status) => { const b = { id: 'P1', barcode: 'P1', status, bookedAt: NOW - DAY, expiryTime: NOW + DAY, bookedQuantity: 2, userId: 'B', userName: 'مشترٍ', notes: NOTE, deal: { id: 'n1', storeId: 'S1', itemName: 'خبز', discountedPrice: 5 } }, state = past(b) ? 'past' : 'active';
            const s = shop({ patched: o.patched, search: '?tab=orders&barcode=P1', bookings: [b], browse: (q) => (q.state === state && !q.query ? [b] : []) }); await s.ui.settle(6); const t = s.ui.text(); s.ui.close(); return missing(t, ar, no); };
        const ui = await receipt(o, 'ar', { ...CARD, notes: NOTE }), r = missing(ui.text(), ar, no); ui.close();
        const b = await see('pending'), c = await see('completed'); return a && 'المشتري: ' + a || b && 'التاجر: ' + b || c && 'سجلُّه: ' + c || r && 'الإيصال: ' + r;
    }],
    strip: ['وبطاقةُ التاجر تقول من أيّ فرعٍ يستلم، ولا تسمّي فرعاً لمن لا فروعَ له', async (o) => {
        const load = alone(o), { mapBookingRow } = load(REPO), Strip = load(STRIP).default, said = async (r, isRTL) => { const ui = mountScreen(Strip, { order: mapBookingRow(r), isRTL }), t = ui.text(); ui.close(); return t; };
        const a = await said(order('7'), true), b = await said(order('7'), false), c = await said(order('7', { location_id: null, booked_item: { ...COPY, locations: [{ ...COPY.locations[0], id: 'primary' }] } }), true);
        return missing(a, ['استلام من المتجر — فرعُ العليا']) || missing(b, ['Pickup at store — Olaya branch']) || missing(c, ['استلام من المتجر'], ['العليا', '—']);
    }],
    prep: ['ووقتُ الوصول رقمٌ مرّةً واحدة كيفما كُتب', (o) => {
        const { prepText } = alone(o)(ITEM), got = ['arrival', '15min', '20', 3, null, 'x'].map((v) => prepText(v, true) || '-').concat(prepText('15min', false), prepText('arrival', false)).join('|');
        return got === 'عند الوصول|15 دقيقة|20 دقيقة|3 دقائق|-|-|15 min|On arrival' ? '' : got;
    }],
    receipt: ['والإيصالُ يقول ما تقوله الورقة: النوعُ والإجماليُّ المكتوب والفرعُ، وبتوقيت الرياض', async (o) => {
        const ui = await receipt(o, 'ar', { ...CARD, booked_at: Date.UTC(2026, 11, 24, 22, 30) }), t = ui.text(); ui.close();
        return missing(t, ['بنٌّ يمنيّ', 'كيلو', '×2 · 40 ر.س', 'الطحن: ناعم', '85 ر.س', 'استلام من المتجر — فرعُ العليا', '25 ديسمبر', '1:30', '16 رجب 1448', '15 دقيقة'], ['سعر القطعة', '80 ر.س', 'تفاصيل الطلب']);
    }],
    english: ['وبالإنجليزيّة لا حرفَ عربيّاً إلا ما كتبه التاجر', async (o) => {
        const latin = { ...COPY, item_name: 'Yemeni coffee', shop: 'Shop', variants: [{ id: 'v1', label: 'Kilo', price: 40 }], options: [{ id: 'g1', title: 'Grind', choices: [{ id: 'c1', label: 'Fine', price: 5 }] }] };
        const ui = await receipt(o, 'en', { ...CARD, status: 'completed', completed_at: new Date(NOW).toISOString(), booked_item: latin, item_name: 'Yemeni coffee', shop_name: 'Shop', notes: null, city: null, region: null }), t = ui.text(); ui.close();
        return missing(t, ['Olaya branch', 'Rajab', 'Kilo', '85 SAR']) || letters(t);
    }],
    older: ['وخادمٌ لم تصله النسخةُ: كلُّ شاشةٍ كما كانت، من العرض الحيّ', async (o) => {
        const plain = { booked_item: undefined, selected_options: null, location_id: null }, w = await mine(o, [order('7', { ...plain, total_amount: null })], '7'), a = missing(w.text(), ['عطرُ وردٍ جديد', '99 ر.س'], ['undefined', 'NaN', ' — ']); w.ui.close();
        const { barcode, status, booked_quantity } = CARD, ui = await receipt(o, 'ar', { barcode, status, booked_quantity, booked_at: NOW, deal_id: 'n1', item_name: 'عطر', shop_name: 'متجر', discounted_price: 99, notes: 'نصٌّ كما هو' }), b = missing(ui.text(), ['عطر', '99 ر.س', '198 ر.س', 'نصٌّ كما هو'], ['NaN', 'undefined']); ui.close();
        return a || b;
    }],
    hollow: ['ونسخةٌ فارغةٌ أو مشوّهةٌ لا تُسقط صفحةً ولا تمحو الاسم', async (o) => {
        const w = await mine(o, [order('7', { booked_item: {} }), order('8', { booked_item: 'نصّ' }), order('9', { booked_item: { item_name: 'اسمٌ', images: null, variants: 5, options: {}, locations: 'x' } })], '9'), t = w.text(); w.ui.close();
        return missing(t, ['عطرُ وردٍ جديد', 'اسمٌ'], ['undefined', 'NaN']);
    }],
};

const BREAKS = [
    ['المحوّلُ لا يقرأ النسخة', REPO, "    if (!copy?.item_name) return live ||", "    if (true) return live ||", ['mine', 'memory', 'arrives', 'scan', 'paper', 'strip', 'receipt'], ['older', 'prep']],
    ['واسمُ المتجر من النسخة أوّلاً', REPO, "shop_name: live?.shopName || copy.shop", "shop_name: copy.shop || live?.shopName", ['mine', 'memory'], ['single']],
    ['وصورةُ العرض اليوم', REPO, "images: was.images.length ? was.images : live.images", "images: live.images", ['mine'], ['memory']],
    ['وأنواعُ العرض اليوم', REPO, "'posSku', 'variants', 'options',", "'posSku', 'options',", ['memory', 'paper'], ['prep']],
    ['ويُسأل عن عرض كلّ طلب', REPO, "data.filter(b => !b.booked_item?.item_name).map(b => b.deal_id)", "data.map(b => b.deal_id)", ['reads'], ['mine']],
    ['وفي الطلب الواحد أيضاً', REPO, "data.booked_item?.item_name ? undefined : await", "false ? undefined : await", ['single'], ['mine']],
    ['والواصلُ لحظتَها بلا عرضه', APP, "mapBookingRow(n, dealsRef.current.find(d => d.id === n.deal_id))", "({ barcode: n.barcode, deal: {}, status: n.status })", ['arrives'], ['grows']],
    ['وتعديلُ الكميّة لا يصل الذاكرة', APP, "...Object.fromEntries(Object.entries(mapBookingRow(updated, b.deal)).filter(([, v]) => v != null)),", "", ['grows'], ['arrives']],
    ['والفارغُ في البثّ يمحو ما عندنا', APP, ".filter(([, v]) => v != null)", "", ['grows'], ['arrives']],
    ['والبطاقةُ بسعر القطعة', PAGE, "{booking.totalAmount ?? booking.deal?.discountedPrice}", "{booking.deal?.discountedPrice}", ['mine'], ['rate', 'older']],
    ['وبلا اسم الفرع', PAGE, "+ (place.name ? ` — ${place.name}` : '')", "", ['mine'], ['rate']],
    ['والاتجاهاتُ لما استُلم أيضاً', PAGE, "!delivery && open && place.map && (", "!delivery && place.map && (", ['rate'], ['mine']],
    ['و«أظهر رمزه» لما استُلم (كما كان)', PAGE, '{(delivery || open) && <div', '{<div', ['rate'], ['mine']],
    ['وزرُّ التقييم لا يظهر', PAGE, "booking.status === 'completed' && booking.deal?.id && (", "booking.status === 'completed' && booking.dealId && (", ['rate'], ['mine']],
    ['والماسحُ بسعر القطعة', SCAN, "{scanResult.totalAmount ?? scanResult.deal.discountedPrice}", "{scanResult.deal.discountedPrice}", ['scan'], ['mine']],
    ['وشريطُ التاجر بلا فرعه', STRIP, "{branch && ` — ${branch}`}", "", ['strip'], ['mine']],
    ['واسمُ المكان الواحد يُقال فرعاً', ITEM, "order?.locationId ? locLabel(at, isRTL) : ''", "locLabel(at, isRTL)", ['strip'], ['mine']],
    ['والفرعُ بالعربيّة في الإنجليزيّة', ITEM, "locLabel(at, isRTL)", "(at?.name || '')", ['strip', 'paper', 'english'], ['mine']],
    ['والدقائقُ كما كُتبت', ITEM, "Number(String(value ?? '').replace(/[^\\d]/g, ''))", "Number(value)", ['prep', 'paper', 'receipt'], ['mine']],
    ['والتفاصيلُ عند المشتري بلغةِ يوم الحجز (كما كان)', PAGE, "{orderNotes(booking.notes, isRTL)}", "{booking.notes}", ['notes'], ['mine']],
    ['وعند التاجر', SHOP, "\n                                            {orderNotes(order.notes, isRTL)}", "\n                                            {order.notes}", ['notes'], ['strip']],
    ['وفي سجلّ طلباته', SHOP, "📝 {orderNotes(order.notes, isRTL)}", "📝 {order.notes}", ['notes'], ['strip']],
    ['وكلامُ المشتري يُترجَم معها', NOTES, "if (line.startsWith('📝')) mine = true;", "if (false) mine = true;", ['notes'], ['mine']],
    ['والورقةُ بتوقيت الجهاز', PAPER, ", timeZone: 'Asia/Riyadh',", ",", ['paper'], ['receipt']],
    ['والإيصالُ يعيد نصَّ الملاحظات كلَّه', RECEIPT, "data.booked_item ? receiptNote(", "false ? receiptNote(", ['receipt'], ['older']],
    ['وبلا أنواعه', RECEIPT, "l.kind !== 'main'", "false", ['receipt', 'english'], ['older']],
    ['وبإجماليِّ سعر اليوم', RECEIPT, "{money(paper.totalAmount)}", "{money(Number(data.discounted_price) * qty)}", ['receipt', 'english'], ['older']],
];

suite('ما حُجز كما كان يوم الحجز', CASES, BREAKS);
