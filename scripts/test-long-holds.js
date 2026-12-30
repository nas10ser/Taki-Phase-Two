/**
 * test-long-holds.js — المهلةُ الطويلةُ بعد يوم الحجز (v17.58)
 *
 * صار المديرُ يضع مهلةً من أشهرٍ أو سنين، فيبقى طلبٌ قائمٌ خلف مئات الطلبات الأحدث منه. وقِيس أن كلَّ ما حول الطلب كان يفترض أنه
 * من أمس: الذاكرةُ أحدثُ مئتين، والأزرارُ لا تفعل شيئاً لما ليس فيها ولا تقول، والمحادثةُ أقدمُ مئتين، وإشعارُه يفتح قائمةً ليس
 * فيها، ورمزُه يُسقط شاشةَ الماسح. فهنا متجرٌ عنده طلباتٌ كثيرةٌ وآخرُ قديم، على السياق الحقيقيّ كلِّه.
 */
'use strict';
const React = require('react');
const { openApp, person, row, NOW } = require('./lib/appWorld');
const { suite } = require('./lib/dealFormKit');
const { open: shop, PAGE: SHOP } = require('./lib/dealFormWorld');
const { makeLoader, read } = require('./lib/realModules');
const { mountScreen } = require('./lib/liveScreen');

const REPO = 'src/repositories/bookingRepository.ts', APP = 'src/context/AppContext.tsx', PAGE = 'src/pages/ZzLong.tsx', LINK = 'src/hooks/useLinkedOrder.ts',
    SCAN = 'src/components/BarcodeScanner.tsx', STRIP = 'src/components/seller/OrderFulfillmentStrip.tsx', BANNER = 'src/components/seller/PendingOrdersBanners.tsx',
    ASK = 'src/utils/askDealDelete.ts', PRINT = 'src/utils/printInvoice.ts', WA = 'server/flows/whatsapp.js';
const HOUR = 3600e3, DAY = 24 * HOUR;
/** ما لا يسأل الخادمَ شيئاً: مكوّنٌ أو أداةٌ وحدَها. */
const alone = (o, stubs = {}) => makeLoader({ patched: o.patched || {}, stubs: { 'services/supabaseClient': { supabase: {} }, supabaseClient: { supabase: {} }, ...stubs } });
const users = [{ id: 'S', name: 'ت', shop: 'متجر', user_type: 'seller' }, { id: 'S2', name: 'ث', shop: 'متجرٌ آخر', user_type: 'seller' }, { id: 'B', name: 'م', user_type: 'buyer' }];
const order = (barcode, o = {}) => ({ barcode, backup_code: 'K' + barcode, deal_id: 'n1', store_id: 'S', user_id: 'B', user_name: 'مشترٍ', booked_quantity: 1, status: 'pending', booked_at: NOW, expiry_time: NOW + 60 * DAY, created_at: new Date(NOW - (o.age || 0) * 1000).toISOString(), ...o });
const many = (n, o = {}, name = 'P', from = 1) => Array.from({ length: n }, (_, i) => order(`${name}${String(i).padStart(3, '0')}`, { age: from + i, ...o }));
const past = (b) => ['completed', 'cancelled'].includes(b.status);
const browse = (a, w, me) => {
    const all = w.tables.bookings.filter((b) => (a.p_scope === 'seller' ? b.store_id : b.user_id) === me && (a.p_state === 'all' || past(b) === (a.p_state === 'past'))).sort((x, y) => (x.created_at < y.created_at ? 1 : -1));
    const rows = all.slice(0, a.p_limit);
    return { rows: rows.map((b) => ({ ...b, deal: w.tables.deals[0] })), total: all.length, has_more: all.length > rows.length, next_ts: null, next_id: null };
};
const asked = [];
const turn = (status) => (a, w) => {
    const b = w.tables.bookings.find((x) => x.barcode === a.p_barcode); asked.push(a.p_barcode);
    if (!b || past(b)) throw new Error('لا طلبَ قائماً بهذا الرقم');
    Object.assign(b, { status }); return { ...b };
};
const rpc = { browse_bookings: browse, acknowledge_booking: turn('acknowledged'), cancel_booking: turn('cancelled'), complete_booking: turn('completed'),
    lookup_booking_by_code: (a, w, me) => { const b = w.tables.bookings.find((x) => [x.barcode, x.backup_code].includes(a.p_code) && x.store_id === me); return b ? { found: true, booking: { barcode: b.barcode, backup_code: b.backup_code, status: b.status, quantity: 1, deal_name: 'اسمٌ مختصر' } } : { found: false }; } };
const EMPTY = 'import React from \'react\';\nexport default function ZzNone() { return <i />; }';
const open = async (o, bookings, more = {}) => {
    asked.length = 0;
    const w = await openApp({ ...o, ...more, patched: { [PAGE]: more.text || EMPTY, ...o.patched }, page: PAGE, session: person('S', 'seller'), rpc: { ...rpc, ...more.rpc }, tables: { users, ratings: [], deals: [row({ id: 'n1', store_id: 'S' }), row({ id: 'n2', store_id: 'S2' })], bookings, ...more.tables } });
    await w.wait(6000);
    w.has = (code) => (w.app.bookings || []).filter((b) => b.barcode === code).map((b) => b.status).join('+') || '-';
    return w;
};
const first = (got, want) => (got === want ? '' : got);
/** طلبٌ حُجز من أربعين يوماً وبعده `n` طلباً أُكملت: خارجَ قائمة البوت، وعلى الخادم. */
const oldOne = (n, over) => { const at0 = Date.now(); return [{ barcode: '9000001', sort_at: at0 - 40 * DAY, ...over }, ...Array.from({ length: n }, (_, i) => ({ barcode: String(9100000 + i), status: 'completed', sort_at: at0 - i * HOUR }))].map((b) => ({ user_name: 'مشترٍ', user_phone: '05', deal_name: 'خبز', shop_name: 'متجر', quantity: 1, prep_time: '', fulfillment: 'pickup', expiry_time: at0 + 50 * DAY, ...b })); };
/** بوتُ واتساب الحقيقيُّ فوق قاعدةٍ من طلباتٍ: يُضغط زرٌّ فيعود نصُّ ما أُرسل. قوائمُه تحمل أحدثَ عشرين (أو ثلاثين) كما على الخادم. */
let phones = 0;      // جلساتُ البوت في وحدةٍ مشتركة: لكلّ بوتٍ هنا رقمٌ لا يعرفه غيرُه
const whatsapp = (o, who, db) => {
    const sent = [], from = String(966500000000 + ++phones), w = { down: false, asks: [] }; Object.assign(process.env, { WHATSAPP_PHONE_NUMBER_ID: '1', WHATSAPP_ACCESS_TOKEN: 'x' });
    const list = (a, n) => (w.down ? null : db.filter((b) => a.p_scope !== 'current' || !past(b)).map((b) => ({ ...b, booked_at_ms: b.sort_at, ack_at_ms: null, hold_running: !past(b) })).sort((x, y) => y.sort_at - x.sort_at).slice(0, n));
    const rpcs = { wa_bot_is_enabled: () => true, bot_get_user: () => ({ id: 'u1', user_type: who, name: 'اسم', shop: 'متجر', is_suspended: false }), bot_get_my_bookings: (a) => list(a, 20), bot_get_seller_bookings: (a) => list(a, 30), bot_lookup_booking: (a) => (w.down ? null : { success: true, booking: { ...db.find((b) => b.barcode === a.p_code) } }), bot_verify_booking: (a) => { const { barcode, deal_name, user_name, user_phone, quantity, status } = db.find((b) => b.barcode === a.p_barcode); return { success: true, barcode, deal_name, user_name, user_phone, quantity, status }; } };
    // مكتبةُ تيليجرام اعتمادُ مجلّد الخادم وحدَه، ولا يستعملها واتساب
    const load = makeLoader({ patched: { ...Object.fromEntries([WA, 'server/lib/catalog.js', 'server/lib/httpDeadline.js'].map((f) => [f, read(f)])), ...o.patched }, stubs: { telegraf: { Markup: {} }, 'lib/geoNames.json': JSON.parse(read('server/lib/geoNames.json')) }, globals: { fetch: async (_, x) => { sent.push(JSON.parse(x?.body || '{}')); return new globalThis.Response('{"ok":true}', { status: 200 }); } } });
    const bot = load(WA).create({ rpc: async (fn, a) => { w.asks.push(fn); return rpcs[fn] ? rpcs[fn](a) : null; }, APP_URL: 'https://x', botBookedBarcodes: new Set(), SEASON: { active: async () => null, current: () => null } });
    w.tap = async (id, text) => { sent.length = 0; w.asks.length = 0; await bot.handleMessage(from, text ? { type: 'text', text: { body: text } } : { type: 'interactive', interactive: { button_reply: { id } } }); return sent.map((m) => m.interactive?.body?.text || m.text?.body || '').join(' ').replace(/\s+/g, ' '); };
    return w;
};

/** صفحةُ الطلبات كما تبنيها لوحةُ التاجر: القائمتان، ورابطُ الإشعار. */
const LINKED = `import React from 'react'; import { useApp } from '../context/AppContext'; import { useBookingBrowse } from '../hooks/useBookingBrowse'; import { isOpenOrder, useLinkedOrder } from '../hooks/useLinkedOrder';
export default function ZzLinked() {
  const { bookings, user } = useApp() as any, a = useBookingBrowse({ scope: 'seller', state: 'active' }), p = useBookingBrowse({ scope: 'seller', state: 'past' });
  const [search, go] = React.useState(''), [said, say] = React.useState(''); (globalThis as any).zzGo = (code: string) => go('?tab=orders&barcode=' + code);
  const { glow, withLinked } = useLinkedOrder({ search, enabled: true, ready: !a.loading && !p.loading, loaded: a.bookings.concat(p.bookings), known: bookings, mine: b => b.deal?.storeId === user?.id, anchor: c => 'order-' + c,
    consume: () => go(''), found: b => say((isOpenOrder(b) ? 'قائم ' : 'مضى ') + b.barcode), lost: () => say('لم يوجد') });
  return <b>{[said, glow || 'لا', withLinked(a.bookings, true).slice(0, 2).map(b => b.barcode).join('+'), withLinked(p.bookings, false).slice(0, 2).map(b => b.barcode).join('+')].join(' | ')}</b>;
}`;
const jumps = [];
const JUMP = { 'utils/anchorJump': { __esModule: true, jumpToAnchor: (id) => { jumps.push(id); return () => {}; }, isAnchorOnScreen: () => false, anchorJumpLive: () => false } };
const linked = async (o, bookings, more = {}) => { jumps.length = 0; return open(o, bookings, { text: LINKED, stubs: JUMP, ...more }); };
const go = async (w, code) => { globalThis.zzGo(code); await w.settle(); await w.wait(1500); return w.text().trim(); };

/** صفحةُ «حجوزاتي» نفسُها (`pages/Bookings.tsx`)، وما حولها صامت: من رابط إشعارٍ إلى البطاقات المرسومة. */
const quiet = { __esModule: true, default: () => null };
const around = Object.fromEntries(['PushOptIn', 'RefundAction', 'Sidebar', 'BookingThread', 'BranchContactRow', 'ReportDialog', 'DeliveryTrackMap', 'QrImage', 'SelfCloseNotice', 'InfiniteScrollSentinel'].map((n) => [`components/${n}`, quiet]));
const books = async (o, bookings, search, rpc) => {
    let here = { pathname: '/bookings', search }; const seen = new Set();
    const to = (u) => { const i = String(u).indexOf('?'); here = { pathname: '/bookings', search: i < 0 ? '' : u.slice(i) }; seen.forEach((f) => f((n) => n + 1)); };
    const history = { replace: to, push: to, goBack() {}, listen: () => () => {} };
    const useLocation = () => { const [, f] = React.useState(0); React.useEffect(() => { seen.add(f); return () => { seen.delete(f); }; }, []); return here; };
    jumps.length = 0;
    return open(o, bookings, { rpc, text: "import Bookings from '../pages/Bookings';\nexport default Bookings;", stubs: { ...JUMP, ...around, 'components/PullToRefresh': { __esModule: true, default: (p) => p.children },
        'hooks/useHeaderHeightRef': { useHeaderHeightRef: () => () => {} }, 'react-router-dom': { useHistory: () => history, useLocation, useParams: () => ({}), Link: (p) => p.children } } });
};
/** البطاقاتُ كما رُسمت: رقمُها، وأمفتوحةٌ هي. */
const cards = (w) => w.ui.all((n) => String(n.props?.id || '').startsWith('booking-')).map((n) => n.props.id.slice(8) + (n.props['aria-expanded'] ? '+' : ''));

/** الماسحُ وحده فوق السياق، يُكتب فيه الرمز. */
const SCANNER = `import React from 'react'; import BarcodeScanner from '../components/BarcodeScanner';\nexport default function ZzScan() { return <BarcodeScanner isOpen onClose={() => {}} />; }`;
const scan = async (o, bookings, code, more = {}) => {
    const w = await open(o, bookings, { text: SCANNER, stubs: { jsqr: { __esModule: true, default: () => null } }, ...more });
    w.ui.type(w.ui.input('أدخل رقم الطلب أو الرمز الاحتياطي'), code); await w.ui.press('بحث عن الحجز'); await w.wait(1500);
    return w;
};

const CASES = {
    memory: ['طلبٌ قائمٌ خلف مئتين أحدث منه يبقى في الذاكرة، وما مضى منها لا يُجلب', async (o) => {
        const w = await open(o, [...many(205, { status: 'completed' }), order('OLD', { age: 9e6 }), order('ACK', { age: 9.1e6, status: 'acknowledged' }), order('GONE', { age: 9.2e6, status: 'cancelled' })]);
        const got = [w.app.bookings.length, w.has('OLD'), w.has('ACK'), w.has('GONE'), w.has('P204')].join(' '); w.ui.close();
        return first(got, '202 pending acknowledged - -');
    }],
    tie: ['وطلباتٌ كُتبت في لحظةٍ واحدةٍ عند حدّ النافذة لا يضيع منها شيءٌ ولا يتكرّر', async (o) => {
        const w = await open(o, [...many(199, { status: 'completed' }), ...['T1', 'T2', 'T3'].map((c) => order(c, { age: 5000 }))]);
        const got = [w.app.bookings.length, w.has('T1'), w.has('T2'), w.has('T3')].join(' '); w.ui.close();
        return first(got, '202 pending pending pending');
    }],
    few: ['ومن عنده أقلُّ من النافذة يُقرأ مرّةً واحدة', async (o) => {
        const w = await open(o, many(30)), n = w.asks.filter((t) => t === 'bookings/read').length; w.ui.close();
        const x = await open(o, [...many(200, { status: 'completed' }), order('OLD', { age: 9e6 })]), m = x.asks.filter((t) => t === 'bookings/read').length; x.ui.close();
        return first(`${m - n}`, `${n}`);
    }],
    cold: ['وبطاقاتٌ رُسمت قبل أن تصل الذاكرة: لا يُسأل عن كلِّ طلبٍ منها وحدَه', async (o) => {
        const page = `import React from 'react'; import { useApp } from '../context/AppContext';\nexport default function ZzCold() { const { fetchBookingMessages } = useApp() as any; React.useEffect(() => { ['P000', 'P001', 'P002'].forEach(c => { void fetchBookingMessages(c); }); }, []); return <i />; }`;
        const reads = async (text) => { const w = await open(o, many(30), { tables: { booking_messages: [], user_blocks: [] }, ...(text ? { text } : {}) }), n = ['bookings/read', 'deals/read'].map((x) => w.asks.filter((t) => t === x).length).join('+'); w.ui.close(); return n; };
        return first(await reads(page), await reads(''));
    }],
    names: ['ومن عنده مئاتُ الطلبات القائمة على عروضٍ مختلفة يرى أسماءها كلَّها', async (o) => {
        const id = (i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, n = 460;
        const w = await open(o, many(n).map((b, i) => ({ ...b, deal_id: id(i) })), { tables: { deals: Array.from({ length: n }, (_, i) => row({ id: id(i), store_id: 'S', item_name: 'سلعة' + i, status: 'expired' })) } });
        const named = w.app.bookings.filter((b) => /^سلعة/.test(b.deal?.itemName || '')).length, all = w.app.bookings.length; w.ui.close();
        return first(`${named} من ${all}`, `${n} من ${n}`);
    }],
    wa: ['وفي واتساب: طلبٌ أقدمُ من قائمته أُلغي بعد أن فُتح يُقال «ملغي» لا كما كان، وانقطاعُ الخادم لا يُخفيه', async (o) => {
        const see = async (who, id, n) => {
            const db = oldOne(n, { status: 'acknowledged' }), w = whatsapp(o, who, db); await w.tap(who === 'buyer' ? 'wa:bk:cur' : 'wa:so:cur'); const was = await w.tap(id);
            db[0].status = 'cancelled'; w.down = true; const off = await w.tap(id); w.down = false; const now = await w.tap(id);
            return [/مؤكد/.test(was), /مؤكد/.test(off), /ملغي/.test(now), w.asks.includes('bot_lookup_booking')].join('-');
        };
        return first([await see('buyer', 'wa:bk1:9000001', 25), await see('seller', 'wa:so1:9000001', 35)].join(' '), 'true-true-true-true true-true-true-true');
    }],
    waold: ['وطلبٌ قديمٌ لم يؤكّده المتجر: زرُّ «استلمت» فيه مفتوحٌ من أيّام، ولو لم تبقَ في البوت نسخةٌ منه', async (o) => {
        const w = whatsapp(o, 'buyer', oldOne(25, { status: 'pending' })), said = await w.tap('wa:bk1:9000001');
        return first([/هل تؤكّد أنك استلمت/.test(said), /يُفتح «استلمت طلبي» بعد/.test(said)].join('-'), 'true-false');
    }],
    wapaid: ['وتاجرٌ تحقّق من رمز طلبٍ مدفوعٍ ثمّ فتح تفاصيله: لا يُقال له «اقبض المبلغ»، والخادمُ يجيب أو لا يجيب', async (o) => {
        const w = whatsapp(o, 'seller', oldOne(35, { status: 'acknowledged', payment_method: 'online', paid: true })); await w.tap('wa:s:verify'); const ok = await w.tap('', '9000001');
        w.down = true; const off = await w.tap('wa:so1:9000001'); w.down = false; const now = await w.tap('wa:so1:9000001');
        return first([/9000001/.test(ok), /اقبض/.test(off), /مدفوع إلكترونياً/.test(now) && !/اقبض/.test(now)].join('-'), 'true-false-true');
    }],
    half: ['وقراءةُ القديم وحدَها انقطعت: لا يُعرض نصفُها، ويبقى ما كان ثم تُعاد', async (o) => {
        let cut = false;
        const w = await open(o, [...many(205, { status: 'completed' }), order('OLD', { age: 9e6 })], { flaky: (name, verb, did) => cut && name === 'bookings' && did.length > 0 }), a = w.has('OLD');
        cut = true; await w.app.refreshBookings().catch(() => {}); await w.wait(1500); const b = w.has('OLD');
        cut = false; await w.wait(400e3); const c = w.has('OLD'); w.ui.close();
        return first([a, b, c].join(' '), 'pending pending pending');
    }],
    act: ['وطلبٌ لم يصل الذاكرةَ يُؤكَّد ويُلغى ويُكمَل: يُسأل عنه الخادمُ ولا تموت الضغطة', async (o) => {
        const w = await open(o, [order('A'), order('B1'), order('C')], { flaky: (name, verb) => name === 'bookings' && verb === 'read' }), out = [w.app.bookings.length];
        out.push(await w.app.acknowledgeBooking('A') !== false, await w.app.cancelBooking('B1') !== false, await w.app.completeBooking('C') !== false, asked.join('+'), w.tables.bookings.map((b) => b.status).join('+'));
        w.ui.close();
        return first(out.join(' '), '0 true true true A+B1+C acknowledged+cancelled+completed');
    }],
    refuse: ['وما رفضه الخادمُ يعود جوابُه «لم يتمّ»', async (o) => {
        const w = await open(o, [], {}), out = [await w.app.acknowledgeBooking('ZZ'), await w.app.cancelBooking('ZZ')]; w.ui.close();
        return first(out.join(' '), 'false false');
    }],
    talk: ['ومحادثةٌ طويلةٌ تُعرض أحدثُها بترتيبها، ومحادثةُ طلبٍ مضى وخرج من النافذة تُقرأ وتبقى', async (o) => {
        const msg = Array.from({ length: 230 }, (_, i) => ({ id: `m${i}`, barcode: 'P204', sender_id: 'B', sender_role: 'buyer', body: `ر${i}`, created_at: new Date(NOW - (300 - i) * 1000).toISOString(), read_at: null }));
        const w = await open(o, many(205, { status: 'completed' }), { tables: { booking_messages: msg, user_blocks: [] } }), before = w.has('P204');
        await w.app.fetchBookingMessages('P204'); await w.wait(100);
        const seen = () => { const m = w.app.bookings.find((b) => b.barcode === 'P204')?.messages || []; return `${m.length}:${m[0]?.body}…${m[m.length - 1]?.body}`; }, now = seen();
        await w.app.refreshBookings(); await w.wait(1500);
        const later = seen(); w.ui.close();
        return first([before, now, later].join(' '), '- 200:ر30…ر229 200:ر30…ر229');
    }],
    link: ['إشعارُ طلبٍ قديمٍ يضعه أوّلَ قائمته ويقفز إليه ويُضيئه، ثمّ ينطفئ ويبقى مكانَه', async (o) => {
        const w = await linked(o, [...many(45), order('OLD', { age: 9e6 })]), a = await go(w, 'OLD'), n = jumps.join(); await w.wait(4000);
        const b = w.text().trim(); w.ui.close();
        return first([a, n, b].join(' ⇐ '), 'قائم OLD | OLD | OLD+P000 | ⇐ order-OLD ⇐ قائم OLD | لا | OLD+P000 |');
    }],
    linkpast: ['وما مضى يُقرأ برقمه ويُعرض في السجلّ، وما في الصفحة لا يُكرَّر', async (o) => {
        const w = await linked(o, [...many(230, { status: 'completed' }), order('A1')]), a = await go(w, 'P229'), b = await go(w, 'P001'); w.ui.close();
        return first([a, b].join(' ⇐ '), 'مضى P229 | P229 | A1 | P229+P000 ⇐ مضى P001 | P001 | A1 | P000+P001');
    }],
    linkmoves: ['وحين يُغلق ينتقل من القائمة إلى السجلّ أمامه', async (o) => {
        const w = await linked(o, [...many(45), order('OLD', { age: 9e6 })]); await go(w, 'OLD');
        await w.app.completeBooking('OLD'); await w.wait(1500); const got = w.text().trim(); w.ui.close();
        return /^قائم OLD \| \S+ \| P000\+P001 \| OLD$/.test(got) ? '' : got;
    }],
    books: ['وفي «حجوزاتي»: من جاء من إشعار طلبٍ مضى يُفتح له هو، لا طلبُه القائمُ الوحيد', async (o) => {
        const own = { store_id: 'S2', user_id: 'S', deal_id: 'n2' }, w = await books(o, [...many(3, { ...own, status: 'completed' }), order('A1', own)], '?barcode=P001'), got = [cards(w).join(' '), jumps.join()]; w.ui.close();
        const x = await books(o, [...many(3, { ...own, status: 'completed' }), order('A1', own)], ''), plain = cards(x).join(' '); x.ui.close();
        return first([...got, plain].join(' ⇐ '), 'A1 P000 P001+ P002 ⇐ booking-P001 ⇐ A1+ P000 P001 P002');
    }],
    half2: ['وقائمةٌ تعذّرت لا تحبس طلبَ الإشعار الذي في الأخرى، وما ليس فيها يُنتظر له الاثنتان', async (o) => {
        const own = { store_id: 'S2', user_id: 'S', deal_id: 'n2' }, rows = [...many(3, { ...own, status: 'completed' }), ...many(3, own, 'A')], run = async (down, code) => {
            const w = await books(o, rows, `?barcode=${code}`, { browse_bookings: (a, x, me) => { if (a.p_state === down) throw new Error('57014'); return browse(a, x, me); } }), got = cards(w).filter((c) => c.endsWith('+')).join(' ') || '-'; w.ui.close(); return got;
        };
        return first([await run('past', 'A001'), await run('active', 'P001'), await run('past', 'P001')].join(' '), 'A001+ P001+ -');
    }],
    ack: ['والتأكيدُ يُعرف وقتُه من لحظته: «بلا كود» يُحسب منه لا من وقت الحجز، وما رُدّ يعود كما كان', async (o) => {
        const find = (w) => w.app.bookings.find((b) => b.barcode === 'P001'), w = await open(o, many(3)); await w.app.acknowledgeBooking('P001'); await w.wait(50); const mine = find(w).acknowledgedAt;
        const x = await open(o, many(3), { rpc: { acknowledge_booking: () => { throw new Error('لا'); } } }); await x.app.acknowledgeBooking('P001'); await x.wait(50); const back = [find(x).status, find(x).acknowledgedAt].join();
        const y = await open(o, many(3)), at2 = new Date(NOW + 5000).toISOString(); await y.live('bookings', 'UPDATE', { ...y.tables.bookings.find((b) => b.barcode === 'P001'), status: 'acknowledged', acknowledged_at: at2 }); await y.wait(50); const theirs = find(y).acknowledgedAt; [w, x, y].forEach((v) => v.ui.close());
        return first([mine >= NOW, back, theirs === NOW + 5000].join(' '), 'true pending, true') && [mine, NOW, back, theirs].join(' | ');
    }],
    history: ['وعند التاجر: طلبٌ مضى منذ أشهرٍ جاء إشعارُه يُرسم أوّلَ السجلّ مضيئاً وله ما يُقفز إليه', async (o) => {
        const b = (barcode, days, status) => ({ id: barcode, barcode, status, bookedAt: NOW - days * DAY, bookedQuantity: 1, userId: 'B', userName: 'مشترٍ', deal: { id: 'n1', storeId: 'S1', itemName: 'خبز', discountedPrice: 5 } });
        const rows = [b('P1', 2, 'completed'), b('P0', 1, 'cancelled')], w = shop({ patched: o.patched, search: '?tab=orders&barcode=OLD', bookings: [...rows, b('OLD', 90, 'cancelled')], browse: (a) => (a.state === 'past' && !a.query ? rows : []) });
        const seen = () => w.ui.all((n) => String(n.props?.id || '').startsWith('order-')).map((n) => n.props.id.slice(6) + (/^2px/.test(n.props.style?.border || '') ? '*' : '')).join(' ');
        await w.ui.settle(6); const lit = seen(); await w.go(5000); const after = seen();
        // ومن كان يبحث حين ضغط إشعاراً آخر: البحثُ يُمسح، وإلّا خفي الطلبُ خلف نتائجه
        w.lazy.OrdersToolbar.onQuery('مشترٍ آخر'); await w.go(2000); const searching = seen(); w.to('/seller?tab=orders&barcode=P1'); await w.ui.settle(6); const found = seen(); w.ui.close();
        return first([lit, after, searching || 'لا نتائج', found].join(' ⇐ '), 'OLD* P0 P1 ⇐ OLD P0 P1 ⇐ لا نتائج ⇐ P0 P1*');
    }],
    linklost: ['وطلبُ غيره وما لا وجودَ له ورابطٌ مصنوعٌ: يُقال «لم يوجد» مرّةً', async (o) => {
        const w = await linked(o, [order('A1'), order('X9', { store_id: 'S2', user_id: 'S', deal_id: 'n2' })]), out = [];
        for (const code of ['X9', '404404', 'A1,status.eq.pending']) out.push((await go(w, code)).split(' | ').slice(0, 2).join('/'));
        w.ui.close();
        return first(out.join(' '), 'لم يوجد/لا لم يوجد/لا لم يوجد/لا');
    }],
    scan: ['رمزُ طلبٍ قديمٍ مضى يُقرأ كاملاً ويقال إنه سُلّم، بلا زرّ إتمام', async (o) => {
        const w = await scan(o, [...many(205, { status: 'completed' })], 'P204'), t = w.text(), b = [w.ui.buttons('إلغاء الطلب').length, w.ui.buttons('مسح رمز آخر').length, t.includes('اسمٌ مختصر')]; w.ui.close();
        return first([t.includes('سُلّم هذا الطلب من قبل'), t.includes('حجز صالح'), ...b].join(' '), 'true false 0 1 false');
    }],
    scanopen: ['وطلبٌ قائمٌ بمهلة أشهرٍ يُقال موعدُه، والملغى يُقال إنه ملغى', async (o) => {
        const w = await scan(o, [order('A1')], 'A1'), t = w.text(), n = w.ui.buttons('إلغاء الطلب').length; w.ui.close();
        const x = await scan(o, [order('C1', { status: 'cancelled' })], 'C1'), u = x.text(); x.ui.close();
        return first([t.includes('حجز صالح'), t.includes('59 يوماً'), /حتى \S+ \d+/.test(t), n, u.includes('هذا الطلب ملغى'), u.includes('حجز صالح')].join(' '), 'true true true 1 true false');
    }],
    scanhalf: ['وانقطعت قراءةُ الطلب كاملاً: يُعرض ما وصل ولا يُقال «منتهي» عن موعدٍ لم يصل', async (o) => {
        const w = await scan(o, [...many(230), order('OLD', { age: 9e6 })], 'OLD', { flaky: (name, verb) => name === 'bookings' && verb === 'read' }), t = w.text(); w.ui.close();
        return first([t.includes('OLD'), /منتهي|Expired/.test(t), t.includes('الوقت المتبقي')].join(' '), 'true false false');
    }],
    banner: ['شريطُ الانتظار يعدّ كلَّ ما ينتظر المتجرَ لا أوّلَ صفحة، ولا يعدّ ما اشتراه صاحبُه', async (o) => {
        const Banner = alone(o)(BANNER).default, mine = (status, n, storeId = 'S') => Array.from({ length: n }, () => ({ status, deal: { storeId } }));
        const say = (orders) => { const ui = mountScreen(Banner, { orders, storeId: 'S', isRTL: true, onGoToOrders() {} }), t = ui.text(); ui.close(); return t; };
        const t = say([...mine('pending', 25), ...mine('acknowledged', 2), ...mine('pending', 4, 'S2'), ...mine('completed', 9)]);
        return first([t.includes('لديك 25 طلباً جديداً بانتظار تأكيدك'), t.includes('لديك طلبان مؤكدان بانتظار الإتمام'), say(mine('pending', 4, 'S2')) === ''].join(' '), 'true true true');
    }],
    strip: ['بطاقةُ الطلب تقول متى حُجز وحتى متى يبقى، وتنبّه حين يقترب موعدُ مهلةٍ طويلة', async (o) => {
        const Strip = alone(o)(STRIP).default, now = Date.now();
        const say = (x, stage) => { const ui = mountScreen(Strip, { order: { status: 'pending', bookedAt: now - 40 * DAY, expiryTime: now + 20 * DAY, ...x }, stage, isRTL: true }), t = ui.text(); ui.close(); return [/حُجز/, /محجوز للعميل حتى/, /يقترب موعده/].map((r) => +r.test(t)).join(''); };
        return first([say({}), say({ expiryTime: now + DAY }), say({ bookedAt: now - HOUR, expiryTime: now + HOUR }), say({ paidAt: 'x' }), say({ fulfillment: 'delivery' }, 'on_the_way'), say({ status: 'completed' }), say({ expiryTime: now - HOUR }),
            say({ bookedAt: now - HOUR, expiryTime: now + 47 * HOUR }), say({ bookedAt: now - 3 * DAY, expiryTime: now + 23 * HOUR }),
            say({ bookedAt: now - 3.5 * HOUR, expiryTime: now + HOUR / 2 })].join(' '), '110 111 110 100 100 000 100 110 111 110');
    }],
    remove: ['حذفُ عرضٍ عليه طلباتٌ يقولها قبل الحذف، وانقطاعُ العدّ لا يمنع السؤالَ ولا يقول «لا طلبات»', async (o) => {
        const ask = async (holds, isRTL = true) => {
            let text = ''; const load = alone(o, { 'repositories/dealRepository': { dealRepository: { openHolds: async () => { if (!holds) throw new Error('شبكة'); return Array(holds.n).fill({}); } } } });
            const ok = await load(ASK).askDealDelete('n1', isRTL, async (m) => { text = m; return true; }); return `${ok}:${/طلب لم يُسلَّم|One order/.test(text) ? 'واحد' : /عددها 3|3 orders/.test(text) ? 'ثلاثة' : 'بلا'}:${/نهائياً؟|permanently\?/.test(text)}`;
        };
        return first([await ask({ n: 0 }), await ask({ n: 1 }), await ask({ n: 3 }), await ask({ n: 3 }, false), await ask(null)].join(' '), 'true:بلا:true true:واحد:true true:ثلاثة:true true:ثلاثة:true true:بلا:true');
    }],
    removed: ['وحذفٌ لم يتمّ يعود جوابُه «لم يُحذف» ويبقى العرض', async (o) => {
        let down = false; const w = await open(o, [], { flaky: (name, verb) => down && name === 'deals' && verb !== 'read' }), n = w.app.deals.length;
        down = true; const no = await w.app.deleteDeal('n1'), left = w.app.deals.length; down = false; const yes = await w.app.deleteDeal('n1'), end = w.app.deals.length; w.ui.close();
        return first([no, left - n, yes, end - n].join(' '), 'false 0 true -1');
    }],
    paper: ['والورقةُ تقول «محجوز حتى» لطلبٍ يُستلم ولم يُدفع، ولا تقولها لغيره', async (o) => {
        const { buildBookingInvoice: make, buildHtml } = alone(o)(PRINT), at = Date.now() + 60 * DAY;
        const say = (x, ar = true) => buildHtml(make({ barcode: '1', status: 'pending', bookedAt: Date.now(), expiryTime: at, bookedQuantity: 1, deal: { itemName: 'منتج', discountedPrice: 5 }, ...x }, ar)).includes(ar ? 'محجوز حتى' : 'Held until');
        return first([say({}), say({}, false), say({ status: 'acknowledged' }), say({ paidAt: 'x' }), say({ status: 'completed' }), say({ fulfillment: 'delivery' }), say({ expiryTime: Date.now() - 1 })].join(' '), 'true true true false false false false');
    }],
};

suite('المهلةُ الطويلةُ بعد يوم الحجز', CASES, [
    ['القديمُ القائمُ لا يُقرأ', REPO, 'if (newest.length >= BOOKINGS_WINDOW) {', 'if (newest.length > BOOKINGS_WINDOW) {', ['memory', 'tie', 'few'], ['scan']],
    ['والحدُّ يُسقط لحظتَه', REPO, ".lte('created_at'", ".lt('created_at'", ['tie'], ['memory']],
    ['والمكرَّرُ يبقى', REPO, 'filter(b => !got.has(b.barcode))', 'filter(() => true)', ['tie'], ['memory']],
    ['وما مضى يُجلب معه', REPO, "                        .in('status', ['pending', 'acknowledged'])\n", '', ['memory'], ['link']],
    ['وانقطاعُ القديم يُعرض نصفاً', REPO, 'if (older.error) throw older.error;', '', ['half'], ['memory']],
    ['التأكيدُ يموت لما ليس في الذاكرة', APP, "if (target && target.status !== 'pending') return false;", "if (!target || target.status !== 'pending') return false;", ['act'], ['refuse', 'linkmoves']],
    ['والإلغاء', APP, "if (target && (target.status === 'cancelled' || target.status === 'completed')) return false;", "if (!target || target.status === 'cancelled' || target.status === 'completed') return false;", ['act'], ['linkmoves']],
    ['والإكمال', APP, "if (target && (target.status === 'completed' || target.status === 'cancelled')) return false;", "if (!target || target.status === 'completed' || target.status === 'cancelled') return false;", ['act'], ['refuse']],
    ['المحادثةُ أقدمُها', REPO, ".order('created_at', { ascending: false })   // 🔴 v17.58 — الأحدثُ", ".order('created_at', { ascending: true })   // 🔴 v17.58 — الأحدثُ", ['talk'], ['memory']],
    ['ومقلوبة', REPO, '.map(mapMessage).reverse();', '.map(mapMessage);', ['talk'], ['memory']],
    ['ومحادثةُ ما خرج من النافذة لا تُقرأ', APP, ': ours ? [...prev, { ...old, messages, lookedUp: true }] : prev', ': prev', ['talk'], ['memory']],
    ['ويمحوها التحديث', APP, '(newer(b.barcode) || b.lookedUp)', 'newer(b.barcode)', ['talk'], ['memory']],
    ['الطلبُ المقصودُ لا يُضاف', LINK, '? [shown, ...list] : list', '? list : list', ['link', 'linkpast'], ['linklost']],
    ['ويُكرَّر', LINK, ' && !list.some(b => b.barcode === shown.barcode)', '', ['linkpast'], ['link']],
    ['ولا يُقفز إليه', LINK, 'jumpToAnchor(now.current.anchor(glow))', '() => {}', ['link'], ['linkpast']],
    ['ونسختُه القديمةُ تبقى بعد إغلاقه', LINK, 'known.find(b => b.barcode === row.barcode) ?? row', 'row', ['linkmoves'], ['link']],
    ['وإشعارُ طلبٍ مضى يفتح القائمَ الوحيد', 'src/pages/Bookings.tsx', 'setExpandedId(cur => cur ?? filteredActive[0].barcode);', 'setExpandedId(filteredActive[0].barcode);', ['books'], ['link']],
    ['وبطاقةُ السجلّ بلا معرّفٍ يُقفز إليه', SHOP, 'key={order.barcode} id={`order-${order.barcode}`}\n                                            className', 'key={order.barcode}\n                                            className', ['history'], ['books']],
    ['والترتيبُ يردّ المقصودَ إلى آخر السجلّ', SHOP, 'shownPastOrders.map(order => {', '[...shownPastOrders].sort((a, b) => (b.bookedAt || 0) - (a.bookedAt || 0)).map(order => {', ['history'], ['books']],
    ['والبحثُ يُخفي المقصود', SHOP, "found: b => { setOrderSearch(''); ", 'found: b => { ', ['history'], ['books']],
    ['والتنبيهُ من أوّل دقيقة', STRIP, 'left < Math.min(TWO_DAYS, (ends - booked) / 4)', 'left < TWO_DAYS', ['strip'], ['banner']],
    ['وموعدٌ لم يصل يُقال «منتهي»', SCAN, ' && (holdStopped || Number.isFinite(scanResult.expiryTime))', '', ['scanhalf'], ['scanopen']],
    ['ويُسأل عن كلِّ بطاقةٍ قبل وصول الذاكرة', APP, 'const missing = bookingReads.current.shown > 0 && !', 'const missing = !', ['cold'], ['memory']],
    ['والعروضُ تُسأل في سطرٍ واحد', REPO, 'Math.ceil(missingIds.length / 100) }, (_, i) => missingIds.slice(i * 100, i * 100 + 100)', '1 }, () => missingIds', ['names'], ['memory']],
    ['وطلبُ الإشعار ينتظر القائمتين معاً', LINK, 'const here = (ready ? [...loaded, ...known] : loaded).find(', 'const here = (ready ? [...loaded, ...known] : []).find(', ['half2'], ['books']],
    ['ويُقال «لم نجده» قبل وصول القائمة', LINK, '        if (!ready) return;\n', '', ['half2'], ['books']],
    ['ووقتُ التأكيد لا يُعرف حتى تُعاد القراءة', APP, 'acknowledgedAt: b.acknowledgedAt ?? Date.now(), ', '', ['ack'], ['memory']],
    ['ويبقى بعد أن يُردّ التأكيد', APP, 'acknowledgedAt: target?.acknowledgedAt, ', '', ['ack'], ['memory']],
    ['ولا يصل المشتريَ مع التحديث اللحظيّ', APP, 'acknowledgedAt: updated.acknowledged_at ? Date.parse(updated.acknowledged_at) : b.acknowledgedAt, ', '', ['ack'], ['memory']],
    ['وبطاقةُ المشتري في واتساب من الذاكرة', WA, "لا بعد أيّامٍ من الحجز.\n        let b = all ? all.find((x) => x.barcode === bc) || null : was;", "\n        let b = bkVal(s, bc);", ['wa'], ['waold']],
    ['وبطاقةُ المتجر كذلك', WA, "تعذّر الخادم (v17.58).\n        let b = all ? all.find((x) => x.barcode === bc) || null : was;", "\n        let b = soVal(s, bc);", ['wa'], ['wapaid']],
    ['وانقطاعُ الخادم يُخفي الطلب', WA, 'const was = bkVal(s, bc);', 'const was = null;', ['wa'], ['waold']],
    ['وطلبٌ قديمٌ يُفتح «استلمت» فيه بعد أشهر', WA, ', booked_at_ms: Number(one.booking.sort_at) }', ' }', ['waold'], ['wa']],
    ['ونسخةٌ ناقصةٌ من التحقّق', WA, "        // 🪤 ولا تُحفظ نسخةٌ ناقصة", "        (s.temp.soCache = s.temp.soCache || {})[r.barcode] = { ...r };\n        // 🪤 ولا تُحفظ نسخةٌ ناقصة", ['wapaid'], ['wa']],
    ['وطلبُ غيره يُعرض', LINK, 'if (b && now.current.mine(b)) { show(b); return; }', 'if (b) { show(b); return; }', ['linklost'], ['link']],
    ['وما لم يوجد لا يُقال', LINK, '            now.current.lost();\n', '', ['linklost'], ['link']],
    ['ورابطٌ مصنوعٌ يُسأل به', REPO, 'if (!/^[\\w-]{1,64}$/.test(barcode)) return undefined;', '', ['linklost'], ['linkpast']],
    ['الماسحُ يأخذ الجوابَ المصغّر', SCAN, 'if (whole) return whole as unknown as Booking;', '', ['scan'], ['scanopen']],
    ['والمكتملُ يُقال عنه صالح', SCAN, "scanResult?.status === 'completed' ? 'done'", "scanResult?.status === 'zz' ? 'done'", ['scan'], ['scanopen']],
    ['والملغى', SCAN, "scanResult?.status === 'cancelled' ? 'off'", "scanResult?.status === 'zz' ? 'off'", ['scanopen'], ['scan']],
    ['والموعدُ لا يُقال', SCAN, 'remaining >= 24 * HOUR_MS && ', 'false && ', ['scanopen'], ['scan']],
    ['الشريطُ يعدّ مشترياتِه', BANNER, ' && b.deal?.storeId === storeId', '', ['banner'], ['strip']],
    ['والمدفوعُ يُقال له موعد', STRIP, '!order.paidAt && ', '', ['strip'], ['banner']],
    ['وما خرج به المندوب', STRIP, " && !ON_ITS_WAY.includes(stage || '')", '', ['strip'], ['banner']],
    ['والقصيرةُ يُنبَّه عنها', STRIP, 'ends - booked >= TWO_DAYS && ', '', ['strip'], ['banner']],
    ['الحذفُ لا يقول ما على العرض', ASK, "const about = !open ? ''", "const about = open ? ''", ['remove'], ['removed']],
    ['ونجاحُ الحذف يُقال وقد فشل', APP, "customAlert(saveErrorMessage(error, language === 'ar')); return false;", "customAlert(saveErrorMessage(error, language === 'ar')); return true;", ['removed'], ['remove']],
    ['الورقةُ تَعِد بموعدٍ لمدفوع', PRINT, "fulfillment === 'pickup' && !order?.paidAt &&", "fulfillment === 'pickup' &&", ['paper'], ['remove']],
    ['ولمكتمل', PRINT, "['pending', 'acknowledged'].includes(order?.status) && Number(order?.expiryTime)", 'Number(order?.expiryTime)', ['paper'], ['remove']],
    ['ولا تقوله', PRINT, "heldStr ? `<div", "'' ? `<div", ['paper'], ['remove']],
]);
