/**
 * صفحةُ المتجر (أو العرض) الحقيقيّةُ كلُّها بخطّافاتها ومستودعاتها، فوق خادمٍ وهميٍّ وساعةٍ يملكها الاختبار (v17.54).
 *
 *   const w = await openStore({ me, sid, lang, page: (sid) => جوابُ taki_store_page, deals: [صفوف], tables, down, lose, late, patched, screen });
 *   rpc: { اسم: (args) => جوابُه }  ·  lose: (k, w) => أيضيع هذا السؤال؟  ·  hold: (k) => أيُحجز؟ (يُطلَق من `w.held`)
 *   acts: (w) => ({ removeRating: … })  أفعالُ السياق كما يريدها الاختبار
 *   w.text() · w.asks · w.wait(ms) · w.fire('online') · w.press('نص') · w.go('B') · w.down = true/false · w.pushed
 */
'use strict';
const React = require('react');
const { makeLoader } = require('./realModules');
const { mountScreen } = require('./liveScreen');
const { makeClock } = require('./fakeClock');
const NOW = Date.parse('2026-12-29T18:00:00+03:00');
const row = (o) => ({ id: 'd1', store_id: 'A', shop_name: 'متجر أ', item_name: 'قهوة', discounted_price: 10, original_price: 10, status: 'active', created_at: NOW - 3600e3, expires_in_minutes: 14400, images: ['/x.png'], is_unlimited: true, rating_avg: 0, rating_count: 0, city: 'khobar', category: 'food', ...o });

const openStore = async (o = {}) => {
  const w = { down: !!o.down, asks: {}, clock: makeClock(), on: {}, rows: o.deals || [], page: o.page || (() => ({})), late: o.late || 0, seo: [], ld: [], alerts: [], warns: [], hold: o.hold || null };
  class Now extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW + w.clock.now()); } static now() { return NOW + w.clock.now(); } }
  const target = { addEventListener: (k, f) => { (w.on[k] ||= new Set()).add(f); }, removeEventListener: (k, f) => { w.on[k]?.delete(f); } };
  const store = new Map(), ls = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: () => null, get length() { return store.size; } };
  const node = () => ({ style: {}, setAttribute() {}, getAttribute: () => null, appendChild() {}, remove() {}, removeChild() {}, querySelector: () => null, querySelectorAll: () => [], ...target });
  const document = { ...node(), visibilityState: 'visible', body: node(), head: node(), documentElement: node(), title: '', createElement: node, getElementById: () => null };
  const window = { ...target, document, localStorage: ls, sessionStorage: ls, location: { origin: 'https://x', pathname: '/', search: '', href: 'https://x/' }, scrollTo() {}, matchMedia: () => ({ matches: false, ...target }), open() {}, navigator: { onLine: true } };
  const tick = (k) => { w.asks[k] = (w.asks[k] || 0) + 1; };
  const only = (k) => o.lose && o.lose(k, w);
  const lost = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
  const answer = (k, make) => new Promise((done) => { const fly = () => { const off = w.down || only(k); const a = off ? lost : make(); if (w.hold && w.hold(k)) { (w.held ||= []).push(() => done(a)); return; } w.clock.set(() => done(a), off ? (k.startsWith('rpc/') ? 60 : (o.lostAfter ?? 7000)) : w.late); }; fly(); });
  const from = (name) => {
    const keep = [], add = (f) => { keep.push(f); return q; }; let kind = 'rows', one = false, tag = name;
    const run = () => { tick(tag); return answer(tag, () => { let r = name === 'deals' ? w.rows.filter((x) => keep.every((f) => f(x))).sort((a, b) => b.created_at - a.created_at) : ((o.tables || {})[name] || []).filter((x) => keep.every((f) => f(x))); return { data: one ? (r[0] ?? null) : r, error: null, count: r.length }; }); };
    const q = { select: () => q, order: () => q, limit: () => q, is: () => q, or: () => q, gt: () => q, lt: () => q, gte: () => q, not: () => q, range: () => q, overlaps: () => q, contains: () => q,
      eq: (c, v) => { if (name === 'deals') tag = c === 'store_id' ? 'deals[store]' : c === 'id' ? 'deals[id]' : tag; return add((r) => !(c in r) || r[c] === v); }, neq: (c, v) => add((r) => r[c] !== v), in: (c, l) => add((r) => l.includes(r[c])),
      single: () => { one = true; return q; }, maybeSingle: () => { one = true; return q; }, update: () => q, insert: () => q, upsert: () => q, delete: () => q, abortSignal: () => q, then: (ok, no) => run().then(ok, no) };
    return q;
  };
  const rpc = (fn, args) => { tick('rpc/' + fn); return answer('rpc/' + fn, () => ({ data: fn === 'taki_store_page' ? w.page(args.p_store_id, w) : fn === 'store_follower_count' ? (o.followers ?? 0) : fn === 'store_is_verified' ? !!o.verified : o.rpc?.[fn] ? o.rpc[fn](args) : null, error: null })); };
  const supabase = { from, rpc, auth: { getSession: async () => ({ data: { session: o.me ? { user: { id: o.me.id } } : null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} };
  const HIST = { push(x) { (w.pushed ||= []).push(x); }, goBack() {}, replace() {}, listen: () => () => {}, location: { pathname: '/', search: '' } };
  const quiet = () => null, sid = { v: o.sid || 'A' };
  const patched = o.patched || {};
  const load = makeLoader({ patched, globals: { Date: Now, document, window, localStorage: ls, sessionStorage: ls, navigator: { onLine: true, userAgent: 'node', language: 'ar' }, location: window.location, setTimeout: w.clock.set, clearTimeout: w.clock.clear, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: (f) => w.clock.set(f, 16), console: { ...console, error: (...a) => w.warns.push(a.map((x) => (x && x.message) || x).join(' ')), warn: (...a) => w.warns.push(a.map((x) => (x && x.message) || x).join(' ')), log() {}, info() {}, debug() {} } }, stubs: {
    'services/supabaseClient': { supabase }, supabaseClient: { supabase },
    'react-router-dom': { useHistory: () => HIST, useParams: () => ({ id: sid.v }), useLocation: () => ({ search: o.search || '', pathname: '/store/' + sid.v }), Link: (p) => p.children },
    'context/AppContext': { useApp: () => w.app }, 'components/BottomNav': quiet, 'utils/statusBand': { useBandSurface: () => ({ current: null }) },
    'components/DealCard': (p) => React.createElement('b', null, `[بطاقة ${p.deal.id} ${p.deal.itemName}]`), 'utils/lazyBoundary': { lazyBoundary: () => quiet },
    'components/SellerTopBar': { SellerTopBar: quiet }, 'components/seller/SetupPath': { notifySetupGapsChanged() {} }, 'components/ReportDialog': quiet, 'components/MyStoreRatings': { MyStoreRatings: quiet },
    'services/storageService': { storageService: {}, uploadFailureMessage: () => '' }, 'services/analyticsTracker': { trackStoreView() {}, track() {} },
    'react-dom': { createPortal: (x) => x, flushSync: (f) => f() }, 'services/realtimeService': { realtimeService: { watchDeal: () => () => {}, watchBooking: () => () => {}, subscribeToDeal: () => () => {}, isHealthy: () => true, subscribe: () => () => {}, onMessage: () => () => {}, joinBookingChat: () => () => {} } },
    'components/ImageZoomViewer': quiet, 'components/BookingThread': quiet, 'utils/BarcodeVisual': quiet, 'components/BuyerAddressCard': quiet,
    ...(o.stubs || {}) } });
  const seo = load('src/utils/seo.ts'); const { applyPageSeo, applyJsonLd } = seo;
  seo.applyPageSeo = (x) => { w.seo.push(x); return applyPageSeo ? (() => {}) : undefined; }; seo.applyJsonLd = (k, x) => { w.ld.push([k, x]); return () => {}; }; seo.applyNoIndex = (hidden) => { w.hidden = hidden; return () => {}; };
  const answers = load('src/utils/dealAnswers.ts'), { mergeDealPages } = load('src/context/dealMerge.ts'), repo = load('src/repositories/dealRepository.ts').dealRepository;
  w.load = load; w.repo = repo;
  const Page = load(o.screen || 'src/pages/StoreDetails.tsx').default;
  const prof = o.profiles || {};
  const App = () => {
    const [deals, setDeals] = React.useState(o.memory || []), [, turn] = React.useState(0), [profiles, setProfiles] = React.useState(prof);
    const takeDeals = React.useCallback((a, covers) => setDeals(answers.settle(a, covers)), []);
    const ingestDeals = React.useCallback((l, under) => { if (!l?.length) return; if (!under) answers.heardOf(l); setDeals((p) => (under ? mergeDealPages(p, l.filter((d) => p.some((x) => x.id === d.id))) : mergeDealPages(l, p))); }, []);
    const same = React.useMemo(() => ({ setFollowMerchant: async () => true, setBlockMerchant: async () => {}, updateStoreProfile: (id, p) => setProfiles((x) => ({ ...x, [id]: { ...x[id], ...p } })), updateProfile: o.updateProfile || (async () => ({})), ensureStoreProfiles: (ids) => { w.wanted = ids; }, customAlert: async (m) => { w.alerts.push(m); }, customConfirm: async () => true, addReply: async () => true, addRating: async () => true, updateRating: async () => true, toggleRatingLike: async () => {}, removeRating: async () => {}, toggleFavorite: async () => {}, acknowledgeBooking: async () => {}, completeBooking: async () => {}, requestLiveLocation: async () => null, incrementDealView: async () => {}, bookDeal: async () => ({}), isBooked: (id) => (o.bookings || []).some((b) => b.dealId === id && b.status !== 'cancelled'), cancelBooking: async () => {}, sendBookingMessage: async () => {}, refreshDeals: async () => { const p = await repo.getFeedPage(); if (Array.isArray(p.deals) && p.ok !== false) ingestDeals(p.deals); }, ...(o.acts ? o.acts(w) : {}) }), [ingestDeals]);
    w.deals = deals; w.turn = () => turn((n) => n + 1); w.same = same; w.setDeals = setDeals;
    w.app = { deals, takeDeals, ingestDeals, language: o.lang || 'ar', user: o.me || null, effectiveUserType: o.me ? o.me.userType : null, followedMerchants: [], blockedMerchants: [], storeProfiles: profiles, platformSettings: { ...(w.defaults ||= load('src/context/platformSettings.ts').defaultPlatformSettings()), ...(o.settings || {}) }, favorites: o.favorites || [], isAuthReady: true, bookings: o.bookings || [], liveLocation: null, darkMode: false, homeCity: 'khobar', notifications: [], sponsors: {}, branches: [], ...same };
    return React.createElement(Page, null);
  };
  w.ui = mountScreen(App);
  w.settle = () => w.ui.settle(); w.text = () => w.ui.text().replace(/\s*\n\s*/g, ' ¦ ');
  w.wait = async (ms) => { await w.clock.run(ms); await w.settle(); };
  w.fire = async (k) => { [...(w.on[k] || [])].forEach((f) => f()); await w.settle(); };
  w.go = async (x) => { sid.v = x; w.turn(); await w.settle(); };
  w.press = (t) => w.ui.press(t);
  await w.settle();
  return w;
};
module.exports = { openStore, row, NOW };
