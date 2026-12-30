/**
 * dealFormWorld.js — شاشةُ التاجر الحقيقيّةُ كاملةً، ومن ورائها جدولُ عروضٍ صغير (v17.54)
 *
 *   const w = open({ rows: [row()], search: '?edit=D1' });   // «تعديل» من صفحة المتجر: العروضُ في الذاكرة قبل الشاشة
 *   await w.go(5000);                                         // خمسُ ثوانٍ بساعةٍ يملكها الاختبار
 *   await w.press(w.PUBLISH);
 *   w.log.writes                                              // ما وصل الجدولَ: { op, id, value }
 *
 * لماذا الشاشةُ كلُّها؟ عيبُ v17.54 كان بين أثرين في رسمةٍ واحدة: الأوّلُ يفتح العرض، والثاني — وما زال يرى النموذجَ
 * فارغاً — يكتب فيه مكانَ المتجر. ومن يقصّ الدوالَّ ويُشغّلها (`screenFns`) يقرأ الحالةَ لحظةَ الاستعمال فلا يراه.
 */
'use strict';
const React = require('react');
const { read, makeLoader } = require('./realModules');
const { mountScreen } = require('./liveScreen');
const { makeClock } = require('./fakeClock');

const PAGE = 'src/pages/SellerDashboard.tsx', NOW = Date.UTC(2026, 11, 29, 12, 0, 0);
const nothing = () => null, blank = { __esModule: true, default: nothing };
const copy = (v) => JSON.parse(JSON.stringify(v));

/** صفُّ عرضٍ كما هو في الجدول. دبّوسُه دبّوسُ المتجر، وليس على بُعدِ مولٍ مسجَّل. */
const STORE = { lat: 24.774265, lng: 46.738586 };
const row = (over = {}) => ({
    id: 'D1', store_id: 'S1', shop_name: 'متجر', item_name: 'قهوة اليوم', category: 'Cafe', gender: 'all', size: null, original_price: 20, discounted_price: 20,
    discount_percentage: 0, images: ['https://img.example/x.jpg'], description: 'وصف', daily_windows: null, location_id: 'custom_1700000000000', google_maps_link: 'https://maps.app.goo.gl/OWN',
    map_lat: STORE.lat, map_lng: STORE.lng, region: 'riyadh', city: 'riyadh_city', reliability_score: 100, expires_in_minutes: 2880, expiry_type: 'duration', expiry_date: null,
    quantity: 10, on_hand: 10, is_unlimited: false, initial_quantity: 10, status: 'active', created_at: NOW - 3600e3, starts_at: null, max_per_booking: null, max_bookings_per_buyer: null,
    rebook_cooldown_minutes: null, season_id: null, options: null, variants: null, pos_sku: null, locations: null, loc_qty_mode: null, sold_out: false, ...over,
});
const store = (over = {}) => ({ id: 'S1', userType: 'seller', shop: 'متجر', ...STORE, googleMapsLink: '', cityId: 'riyadh_city', ...over });

const open = (opt = {}) => {
    const clock = makeClock();
    class Clock extends Date {
        constructor(...a) { if (a.length) super(...a); else super(NOW + clock.now()); }
        static now() { return NOW + clock.now(); }
    }
    const log = { writes: [], said: [], asked: [], branches: [], links: [], went: [] };
    const rows = new Map((opt.rows || []).map((r) => [r.id, copy(r)]));

    // ── المخزونُ كما تحسبه القاعدة (`tr_stock_declare` بعد v17.54): ما كُتب هو الكامل، ويبقى للبيع منه ما ليس محجوزاً ──
    // `holds`: ما حُجز ولم يُسلَّم `[{ n, v?: النوع, loc?: المكان }]`، و`held: 3` ثلاثُ قطعٍ من العرض كلِّه.
    const holds = opt.holds || (opt.held ? [{ n: opt.held }] : []), given = (x) => x !== undefined && x !== null && x !== '';
    const heldOf = (v, loc) => holds.reduce((a, h) => a + ((v === undefined || h.v === v) && (loc === undefined || h.loc === loc) ? h.n : 0), 0);
    const sorted = (x) => (Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x ?? null);
    const moved = (a, b) => JSON.stringify(sorted(a)) !== JSON.stringify(sorted(b)), least = (n) => Math.max(0, n);
    const declare = (old, now, fresh) => {
        if (now.is_unlimited) return { ...now, on_hand: null };
        const out = { ...now }, minus = (v, loc) => (fresh ? 0 : heldOf(v, loc));   // الإدراجُ يكتب الكاملَ بلا طرح
        if (fresh || now.quantity !== old.quantity) { out.on_hand = least(now.quantity || 0); if (!fresh) out.quantity = least(out.on_hand - minus()); }
        const typeOf = ({ onHand, ...e }) => (void onHand, given(e.qty) ? { ...e, onHand: least(e.qty), qty: least(e.qty - minus(e.id)) } : e);
        const placeOf = (e) => {
            const o = { ...e }, cells = e.variantQtys && Object.entries(e.variantQtys).filter(([, n]) => given(n));
            if (fresh) { delete o.onHand; delete o.variantOnHand; }
            if (given(e.quantity)) Object.assign(o, { onHand: least(e.quantity), quantity: least(e.quantity - minus(undefined, e.id)) });
            if (cells) Object.assign(o, { variantOnHand: { ...o.variantOnHand, ...Object.fromEntries(cells.map(([k, n]) => [k, least(n)])) }, variantQtys: { ...e.variantQtys, ...Object.fromEntries(cells.map(([k, n]) => [k, least(n - minus(k, e.id))])) } });
            return o;
        };
        if (Array.isArray(now.variants) && (fresh || moved(now.variants, old.variants))) out.variants = now.variants.map(typeOf);
        if (Array.isArray(now.locations) && (fresh || moved(now.locations, old.locations))) out.locations = now.locations.map(placeOf);
        return out;
    };

    // ── الجدول: قراءةٌ وإدراجٌ وتحديثٌ بمرشّحاته ─────────────────────────────
    const table = (name) => {
        const q = { op: 'select', filters: [] };
        const fits = (r) => q.filters.every((f) => f(r));
        const run = async () => {
            // الحجوزاتُ المفتوحة كما يقرؤها صاحبُ المتجر: بمكانها ونوعها
            if (name === 'bookings') return opt.lostHolds ? { data: null, error: { message: 'TypeError: Failed to fetch' } }
                : { data: [...holds.map((h) => ({ ...h, status: 'pending' })), { v: 'v1', loc: 'primary', n: 50, status: 'completed' }]     // وما سُلّم لا يُعدّ
                    .map((h, i) => ({ barcode: String(i), deal_id: h.deal ?? [...rows.keys()][0], status: h.status, location_id: h.loc ?? null, booked_quantity: h.n, selected_options: h.v ? [{ g: '__variant__', c: h.v, qty: h.n }] : null })).filter(fits), error: null };
            if (name !== 'deals') return { data: null, error: null };
            if (q.op === 'select') {
                if (opt.slowRead && q.one) await new Promise((done) => { clock.set(done, opt.slowRead); });
                const found = [...rows.values()].filter(fits).map(copy);
                return { data: q.one ? found[0] || null : found, error: null };
            }
            if (opt.slow) await new Promise((done) => { clock.set(done, opt.slow); });   // شبكةٌ بطيئة: الجوابُ بعد هذا
            const error = opt.refuse?.(q.value, q.op) || null;
            if (error) return { data: null, error };
            const hit = q.op === 'upsert' ? [rows.get(q.value.id) || {}] : [...rows.values()].filter(fits);
            for (const old of hit) {
                rows.set(q.value.id ?? old.id, declare(old, { ...old, ...copy(q.value) }, q.op !== 'update'));
                log.writes.push({ op: q.op, id: q.value.id ?? old.id, value: copy(q.value) });
            }
            if (opt.lose?.(q.value, q.op)) return { data: null, error: { message: 'TypeError: Failed to fetch' } };   // كُتب وضاع جوابُه
            return { data: hit.map((r) => copy(rows.get(q.value.id ?? r.id))), error: null };
        };
        const b = {
            select: () => b, order: () => b, limit: () => b, is: () => b, range: () => b,
            eq: (k, v) => { q.filters.push((r) => r[k] === v); return b; },
            neq: (k, v) => { q.filters.push((r) => r[k] !== v); return b; },
            in: (k, list) => { q.filters.push((r) => list.includes(r[k])); return b; },
            maybeSingle: () => { q.one = true; return b; }, single: () => { q.one = true; return b; },
            upsert: (v) => { q.op = 'upsert'; q.value = v; return b; }, update: (v) => { q.op = 'update'; q.value = v; return b; },
            then: (yes, no) => run().then(yes, no),
        };
        return b;
    };
    const supabase = {
        from: table, rpc: async (fn, a) => {
            if (fn === 'merchant_set_stock') {
                if (opt.refuse?.(a, fn)) return { data: { ok: false }, error: null };
                const old = rows.get(a.p_deal_id); if (!old.is_unlimited) rows.set(old.id, { ...old, on_hand: a.p_on_hand, quantity: least(a.p_on_hand - heldOf()) }); log.writes.push({ op: fn, id: old.id, value: { on_hand: a.p_on_hand } });
                return { data: { ok: true }, error: null };
            }
            if (fn !== 'merchant_set_sold_out') return { data: { ok: true }, error: null };
            if (opt.refuse?.(a, fn)) return { data: { ok: false }, error: null };
            rows.set(a.p_deal_id, { ...rows.get(a.p_deal_id), sold_out: a.p_on }); log.writes.push({ op: fn, id: a.p_deal_id, value: { sold_out: a.p_on } });
            return { data: { ok: true }, error: null };
        },
        auth: { getSession: async () => ({ data: { session: { access_token: 't' } }, error: null }), getUser: async () => ({ data: { user: null }, error: null }) },
        channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {},
    };
    /** قارئُ الروابط عندنا: `links` = { الرابط: [خطُّ العرض، الطول] }، يجيب بعد 400 جزءٍ من الثانية. */
    const fetchLink = async (url) => {
        const link = decodeURIComponent(String(url).split('url=')[1] || ''), at = opt.links?.[link];
        log.links.push(link);
        await new Promise((done) => clock.set(done, opt.linkMs || 400));
        return at ? { ok: true, status: 200, json: async () => ({ lat: at[0], lng: at[1] }) } : { ok: false, status: 404, json: async () => ({}) };
    };

    // ── المتصفّح ─────────────────────────────────────────────────────────────
    const box = new Map(), storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };
    const timers = { setTimeout: clock.set, clearTimeout: clock.clear, setInterval: () => 0, clearInterval() {} };
    const document = { getElementById: nothing, querySelector: nothing, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }), body: { style: {} }, documentElement: { style: {} } };
    const window = {
        ...timers, document, localStorage: storage, sessionStorage: storage, scrollTo() {}, innerWidth: 390, innerHeight: 800,
        location: { protocol: 'https:', hostname: 'localhost', search: '', href: 'https://localhost/seller' },
        addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    };

    // ── التطبيقُ حول الشاشة ──────────────────────────────────────────────────
    const seen = new Set(), draw = () => seen.forEach((f) => f((n) => n + 1));
    const useDraw = () => { const [, set] = React.useState(0); React.useEffect(() => { seen.add(set); return () => { seen.delete(set); }; }, []); };
    const page = { search: opt.search || '', pathname: '/seller' }; let here = { ...page };
    const goTo = (url) => { const i = String(url).indexOf('?'); here = { ...page, search: i < 0 ? '' : url.slice(i) }; draw(); };
    const history = { replace: goTo, push: (u) => { log.went.push(u); }, goBack: () => { log.went.push('رجوع'); } };
    const app = {
        language: opt.language || 'ar', user: opt.user || store(), loading: false, notifications: [], bookings: opt.bookings || [], darkMode: false, deals: [], branches: opt.branches || [],
        platformSettings: { seasonCampaign: null, verification: { mode: 'off' }, ...opt.settings },
    };
    const lazy = {};
    const stubs = {
        'react-router-dom': { useHistory: () => history, useLocation: () => { useDraw(); return here; } },
        'context/AppContext': { useApp: () => { useDraw(); return app; } }, 'services/supabaseClient': { supabase }, supabaseClient: { supabase },
        'services/authService': { authService: { getUser: () => app.user } },
        'services/storageService': {
            storageService: { uploadInlineImages: async (x) => x, lastBlockReason: null }, uploadFailureMessage: () => 'تعذّر',
            uploadPhotoAsking: () => new Promise((done) => { clock.set(() => done('https://img.example/new.jpg'), opt.photoMs || 10); }),
        },
        ratingsHydrator: { hydrateRatingsFor: async () => ({}), RATINGS_HYDRATE_CAP: 0 },
        'hooks/useMySubscription': { __esModule: true, default: () => ({ sub: opt.sub || null, maxLocations: opt.cap ?? 3, reload: async () => {} }) },
        'hooks/useBooking': { useBooking: () => ({ completeBooking: async () => true, cancelBooking: async () => true }) },
        'hooks/useBookingBrowse': { useBookingBrowse: (a) => ({ rows: [], bookings: opt.browse?.(a) || [], items: [], total: 0, loading: false, hasMore: false, loadMore() {}, reload() {} }) },
        'utils/statusBand': { useBandSurface: () => ({ current: null }) }, 'utils/printInvoice': { printOrderInvoice() {}, buildBookingInvoice() {} },
        'utils/lazyBoundary': { lazyBoundary: (get) => { const name = (/require\('([^']+)'\)/.exec(String(get)) || [])[1]?.split('/').pop(); return (props) => { lazy[name] = props; return null; }; } },
        'components/seller/SellerSetupStack': { __esModule: true, default: nothing, notifySetupGapsChanged() {}, showsTopCards: () => false },
        'components/seller/sellerViews': { useComplaintsBadge: () => 0, SELLER_VIEWS: ['form', 'products', 'orders', 'scanner', 'reviews', 'analytics', 'complaints'] },
        'components/seller/SoldOutButton': { SoldOutButton: nothing }, 'components/seller/OrdersToolbar': { __esModule: true, default: (p) => { lazy.OrdersToolbar = p; return null; }, emptyOrdersLabel: () => '' },
        'components/seller/VerifyLock': { useVerifyLock: () => ({ locked: false, state: null }), VerifyLock: ({ children }) => children },
        ...Object.fromEntries(['BottomNav', 'OrderChatPanel', 'SubscriptionStatusCard', 'ListSearchRow', 'PushOptIn', 'seller/PendingOrdersBanners', 'seller/RefundPanel', 'seller/SellerSetupCards', 'seller/OrderCloseActions', 'seller/DealsToolbar'].map((c) => [`components/${c}`, blank])),
    };
    const quiet = { log() {}, warn() {}, error() {}, info() {}, debug() {} };
    const globals = {
        ...timers, window, document, localStorage: storage, sessionStorage: storage, Date: Clock, fetch: fetchLink, console: quiet,
        navigator: {
            onLine: true, userAgent: 'x', language: 'ar',
            geolocation: { getCurrentPosition: (ok) => { clock.set(() => ok({ coords: { latitude: opt.gps[0], longitude: opt.gps[1], accuracy: 10 } }), 6000); } },
        }, requestAnimationFrame: (f) => clock.set(f, 16), cancelAnimationFrame: clock.clear,
    };
    // الاستيرادُ يُنفَّذ أوّلاً في وحدةٍ حقيقيّة، والمحمِّلُ يُبقيه حيث كُتب: ما يُستعمل فوق سطره يُرفع إلى أعلى.
    const early = "import { lazyBoundary } from '../utils/lazyBoundary';", source = opt.patched?.[PAGE] ?? read(PAGE);
    if (source.split(early).length !== 2) throw new Error('تغيّر سطرُ استيراد lazyBoundary في لوحة التاجر');
    const load = makeLoader({ stubs: { ...stubs, ...opt.stubs }, globals, patched: { ...opt.patched, [PAGE]: `${early}\n${source.replace(early, '')}` } });
    const { dealRepository } = load('src/repositories/dealRepository'), { saveErrorMessage } = load('src/utils/publishError');
    const setDeals = (f) => { app.deals = f(app.deals); draw(); };
    const fromTable = () => [...rows.values()].map((r) => dealRepository.mapRowToDeal(copy(r)));
    if (!opt.late) app.deals = fromTable();
    /** كما في `AppContext`: يُكتب أوّلاً، ثمّ يُقرأ الصفُّ من الخادم. */
    const written = async (write, id) => {
        try { await write(); } catch (e) { log.said.push(saveErrorMessage(e, app.language === 'ar')); return false; }
        const fresh = await dealRepository.getById(id);
        setDeals((all) => [...all.filter((d) => d.id !== id), ...(fresh ? [fresh] : [])]);
        return true;
    };
    Object.assign(app, {
        customAlert: async (t) => { log.said.push(t); }, customPrompt: async () => null, customConfirm: async (t) => { log.asked.push(t); return opt.answer ?? true; },
        ingestDeals() {}, takeDeals() {}, deleteDeal: async () => {}, markNotifRead() {}, addNotification() {}, addReply: async () => {}, acknowledgeBooking: async () => true,
        updateDeal: (deal, was, status, tried) => written(() => dealRepository.update(deal, was, status, tried), deal.id), addDeal: (deal) => written(() => dealRepository.save(deal), deal.id),
        updateProfile: async () => {}, updateStoreProfile() {}, saveBranch: async (b) => { log.branches.push(b); return b; }, updateBranchCard: async () => {}, removeBranch: async () => {},
    });

    const ui = mountScreen(load(PAGE).default, {});
    const go = async (ms) => { await clock.run(ms); await ui.settle(3); };
    const alive = (label) => ui.buttons(label).map((b) => !b.props.disabled)[0] ?? null;
    return {
        ui, log, rows, app, lazy, go, to: goTo, setDeals, clock, load, dealRepository, NOW,
        PUBLISH: 'حفظ التعديلات والنشر', ONLY: 'حفظ التعديل فقط', NEW: 'حفظ وإضافة العرض',
        /** العروضُ وصلت من الخادم بعد الشاشة، أو تغيّر صفٌّ فيه من جهازٍ آخر. */
        arrive: async (id, change) => { if (id) rows.set(id, { ...rows.get(id), ...change }); setDeals(() => fromTable()); await ui.settle(3); },
        /** «تعديل» من «عروضي»: الشاشةُ مفتوحةٌ من قبل. */
        edit: async (id) => { goTo(`/seller?edit=${id}`); await ui.settle(3); },
        both: () => `${alive('حفظ التعديلات والنشر')} ${alive('حفظ التعديل فقط')}`,
        press: async (label, wait = 3000) => { const b = ui.buttons(label)[0]; if (!b || b.props.disabled) return false; ui.tap(b); await go(wait); return true; },
        /** قائمةٌ منسدلةٌ بأوّل خياراتها («المنطقة»، «المدينة»، «اختر المكان...»). */
        pick: async (first, value) => {
            const box2 = ui.all((n) => n.type === 'select').find((n) => JSON.stringify(n).includes(first));
            box2.props.onChange({ target: { value } }); await ui.settle(3);
        },
        /** يكتب في الخانة التي فيها الآن `was`. */
        fill: async (was, now) => {
            const field = ui.all((n) => ['input', 'textarea'].includes(n.type) && String(n.props.value ?? '') === String(was) && !n.props.disabled)[0];
            if (!field) throw new Error(`لا خانةَ فيها «${was}»`);
            ui.type(field, now); await ui.settle(3);
        },
        /** نقرةٌ على الخريطة المفتوحة. */
        tapMap: async (lat, lng) => { lazy.StoreLocationPicker.onPick(lat, lng, true); await ui.settle(3); },
        /** صورةٌ من الجوّال: لا متصفّحَ هنا يقصّها، فتُرفع كما هي. */
        photo: async () => {
            const box2 = ui.all((n) => n.type === 'input' && n.props.type === 'file')[0];
            box2.props.onChange({ target: { files: [{ type: 'image/jpeg', size: 1000, name: 'a.jpg' }], value: '' } }); await ui.settle(3);
        },
    };
};

module.exports = { open, row, store, STORE, NOW, PAGE };
