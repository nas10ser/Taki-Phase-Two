/**
 * appWorld.js — السياقُ الحقيقيّ كلُّه فوق خادمٍ مصغّرٍ وساعةٍ بيد الاختبار (v17.54)
 * ═══════════════════════════════════════════════════════════════════════════
 * كلُّ قطعةٍ كانت تنجح وحدها في اختبارها، والعيبُ في وصلها: من يُخبر المفضّلةَ أنّ الحساب تغيّر، وما يبقى من تقييمات
 * العرض بعد حفظه. فهنا `AppProvider` نفسُه ومستمعُ الدخول والخطّافاتُ والمستودعات، ولا يُستبدل إلّا غلافُ الشاشة.
 *
 *   const w = await openApp({ session: person('A'), page: 'src/pages/Favorites.tsx', tables: { favorites: [...], deals: [...] } });
 *   await w.wait(3000);  w.text();  w.app.toggleFavorite('n5');  w.db('A');
 *
 *   net: 'down'   الشبكةُ منقطعة (`w.net` تُغيَّر أثناءه، و`w.fire('online')` خبرُ عودتها)
 *   expired       جلستُه محفوظةٌ وانتهى رمزُها: تُجدَّد عند أوّل سؤالٍ والشبكةُ موصولة · slow: ويطول تجديدُها (م.ث)
 *   held: [tag]   يُحجز جوابُه من لحظة الفتح، ويُطلق بـ`w.go[tag]()`
 *   whole: true   ومعه نوافذُ السياق (كنافذة التقييم)
 *   w.hold(tag, true)   الجوابُ كُتب لحظةَ السؤال وتأخّر وصولُه (بلا `true`: السؤالُ نفسُه تأخّر)
 *   w.hold(tag)   يحجز جوابَ سؤالٍ واحد: `favorites/read` · `users/read` · `rpc/اسم` — ويعيد دالّةَ إطلاقه
 *   w.auth(e, s)  حدثُ المصادقة، و`person(id, type)` جلستُه
 *   flaky(جدول، فعل، مرشّحات)   سؤالٌ بعينه ينقطع دون غيره
 *   rpc: { اسم: (a, w, who) => … }   وما ترميه دالّةٌ منها رفضٌ من الخادم
 *   w.live('bookings', 'UPDATE', row)   ما يبثّه الخادمُ لمن اشترك فيه · `w.sever()` ثم `w.rejoin()` انقطاعُ البثّ وعودةُ المكتبة وحدها
 *   w.away() · w.back()   خرج من التطبيق ثم عاد إليه · w.cut()   سقط المقبسُ والصفحةُ مخفيّة: لا يُوصل غيرُه حتى يُترك الساقط
 *   w.feed('error') ثم w.feed('ok')   سقط سمعُ الخادم والمقبسُ حيّ · `wordless: true` خادمٌ لا يقول «أسمع» أبداً
 *   w.beat() · w.pulse()   نبضةٌ من المكتبة، ونبضُها المنتظم · `w.killed` كم مقبساً أُعلن ميّتاً
 */
'use strict';
const React = require('react');
const { read, makeLoader } = require('./realModules');
const { mountScreen } = require('./liveScreen');
const { makeClock } = require('./fakeClock');
const { row, NOW } = require('./storeWorld');

const APP = 'src/context/AppContext.tsx', OPEN = '<AppContext.Provider value={contextValue}>', SHUT = '</AppContext.Provider>';
const person = (id, type = 'buyer') => ({ user: { id, email: `${id}@example.com`, user_metadata: { name: `صاحب ${id}`, user_type: type } }, access_token: 't' + id, refresh_token: 'r' + id });
const quiet = () => null, nothing = new Proxy({}, { get: () => async () => null }), silent = new Proxy({}, { get: () => quiet });
const LOST = { data: null, count: null, error: { message: 'TypeError: Failed to fetch', code: '' } };

const openApp = async (o = {}) => {
    const w = {
        clock: makeClock(), seen: 'visible', deaf: false, beats: [], unanswered: false, killed: 0, wordless: !!o.wordless, session: o.session || null, expired: !!o.expired, net: o.net || 'up', on: {}, asks: [], heard: [], frames: [], holds: [], chans: [],
        tables: { favorites: [], deals: [], users: [], ratings: [], notifications: [], ...o.tables }, disk: new Map(Object.entries(o.disk || {})),
    };
    const now = () => NOW + w.clock.now();
    class Now extends Date { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } }

    // ── المتصفّح
    const target = { addEventListener: (k, f) => { (w.on[k] ||= new Set()).add(f); }, removeEventListener: (k, f) => { w.on[k]?.delete(f); } };
    const localStorage = { getItem: (k) => w.disk.get(k) ?? null, setItem: (k, v) => { w.disk.set(k, String(v)); }, removeItem: (k) => { w.disk.delete(k); }, key: (i) => [...w.disk.keys()][i] ?? null, get length() { return w.disk.size; } };
    const node = () => ({ style: { setProperty() {}, removeProperty() {} }, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, dataset: {}, setAttribute() {}, removeAttribute() {}, getAttribute: quiet, appendChild() {}, remove() {}, removeChild() {}, querySelector: quiet, querySelectorAll: () => [], ...target });
    const document = Object.defineProperty({ ...node(), body: node(), head: node(), documentElement: node(), title: '', createElement: node, getElementById: quiet }, 'visibilityState', { get: () => w.seen });
    const navigator = { get onLine() { return w.net !== 'down'; }, userAgent: 'node', language: 'ar' };
    const every = (f, ms) => { const h = { on: true }, go = () => { h.t = w.clock.set(() => { if (h.on) { f(); go(); } }, ms); }; go(); return h; };
    const stop = (h) => { if (h) { h.on = false; w.clock.clear(h.t); } };
    const window = { ...target, document, localStorage, sessionStorage: localStorage, navigator, location: { origin: 'https://x', pathname: '/', search: '', href: 'https://x/', assign() {}, reload() {} }, scrollTo() {}, open() {}, matchMedia: () => ({ matches: false, ...target }), setTimeout: w.clock.set, clearTimeout: w.clock.clear };

    // ── الخادم: كلٌّ يرى مفضّلتَه ويكتبها وحده، والباقي جداولُ يقرؤها الجميع
    const tell = (event) => w.heard.forEach((f) => f(event, w.session));
    const auth = {
        getSession: async () => {
            if (o.slow && w.clock.now() < o.slow) await new Promise((done) => { w.clock.set(done, o.slow - w.clock.now()); });
            if (w.expired) {
                if (w.net === 'down' || w.locked) return { data: { session: null }, error: { message: 'offline' } };
                w.expired = false; w.renewed = (w.renewed || 0) + 1; tell('TOKEN_REFRESHED');
            }
            return { data: { session: w.session }, error: null };
        },
        onAuthStateChange: (f) => { w.heard.push(f); void auth.getSession().then((x) => f('INITIAL_SESSION', x.data.session)); return { data: { subscription: { unsubscribe() {} } } }; },
        signOut: async () => { w.session = null; tell('SIGNED_OUT'); return { error: null }; },
    };
    const ask = async (tag, answer) => {
        const who = (await auth.getSession()).data?.session?.user?.id; w.asks.push(tag);        // الجوابُ لمن سأل، ولو دخل غيرُه قبل وصوله
        if (w.net === 'down') return LOST;
        const held = w.holds.find((h) => !h.used && h.tag === tag);
        const then = held?.early && answer(who);
        if (held) { held.used = true; await held.wait; }
        return w.net === 'down' || (o.lost || []).includes(tag) ? LOST : then || answer(who);
    };
    const from = (name) => {
        const tests = [], by = [], did = [], q = {}; let verb = 'read', body = null, one = false, cap = 0, long = false;
        for (const k of ['order', 'is', 'or', 'not', 'range', 'overlaps', 'contains', 'abortSignal', 'gt', 'lt', 'gte', 'lte', 'filter', 'ilike', 'match']) q[k] = () => q;
        // الطلباتُ ورسائلُها تُرتَّب وتُقصّ وتُرشَّح كما على الخادم: نافذتُها هي ما يُختبر
        if (name === 'bookings' || name === 'booking_messages') {
            q.order = (c, x) => { by.push([c, x?.ascending === false ? -1 : 1]); return q; };
            q.lte = (c, v) => { did.push('lte'); tests.push((r) => r[c] <= v); return q; }; q.lt = (c, v) => { did.push('lt'); tests.push((r) => r[c] < v); return q; };
            q.or = (s) => { const any = s.split(',').map((x) => x.split('.eq.')); if (any.every((x) => x.length === 2)) tests.push((r) => any.some(([c, v]) => String(r[c]) === v)); return q; };
        }
        q.select = (c, x) => { if (x?.head && verb === 'read') verb = 'count'; return q; };       // العدُّ وحده: `bookings/count`
        const doing = (v) => (b) => { verb = v; body = v === 'update' ? b : [].concat(b); return q; };
        Object.assign(q, {
            limit: (n) => { cap = n; return q; }, single: () => { one = true; return q; }, maybeSingle: () => { one = true; return q; },
            eq: (c, v) => { tests.push((r) => r[c] === v); return q; }, neq: (c, v) => { tests.push((r) => r[c] !== v); return q; }, in: (c, list) => { long = long || list.join(',').length > 7800; tests.push((r) => list.includes(r[c])); return q; },      // `.in()` في سطر العنوان، وله حدّ
            insert: doing('insert'), upsert: doing('upsert'), update: doing('update'), delete: () => { verb = 'delete'; return q; },
            then: (ok, no) => (long ? Promise.resolve({ data: null, error: { code: '414', message: 'Request-URI Too Large' } }) : o.flaky?.(name, verb, did) ? Promise.resolve(LOST) : ask(`${name}/${verb}`, (who) => {
                const rows = (w.tables[name] ||= []), hit = rows.filter((r) => tests.every((t) => t(r)) && (name !== 'favorites' || r.user_id === who) && (name !== 'bookings' || r.user_id === who || r.store_id === who));
                if (verb === 'insert' || verb === 'upsert') {
                    if (name === 'favorites') {
                        if (body.some((b) => b.user_id !== who)) return { data: null, error: { code: '42501', message: 'rls' } };
                        for (const b of body) if (!rows.some((r) => r.user_id === b.user_id && r.deal_id === b.deal_id)) rows.push({ ...b });
                    }
                    const wrote = o.wrote?.[name] ? body.map((b) => { const r = o.wrote[name]({ ...b }, w, who); w.tables[name] = [...rows.filter((x) => x.barcode !== r.barcode), r]; return r; }) : body;
                    return { data: one ? wrote[0] ?? null : wrote, error: null };
                }
                if (verb === 'update') hit.forEach((r) => Object.assign(r, body));
                if (verb === 'delete') w.tables[name] = rows.filter((r) => !hit.includes(r));
                let out = hit.map((r) => ({ ...r }));
                if (name === 'deals') out.sort((a, b) => b.created_at - a.created_at);
                if (by.length) out.sort((a, b) => { for (const [c, way] of by) if (a[c] !== b[c]) return (a[c] < b[c] ? -1 : 1) * way; return 0; });
                if (cap) out = out.slice(0, cap);
                return { data: one ? out[0] ?? null : out, error: null, count: out.length };
            })).then(ok, no),
        });
        return q;
    };
    const hears = (c, status = 'ok') => { for (const [, h, k] of c.hs) if (k === 'system') h({ extension: 'postgres_changes', status }); };      // «أسمع الجداول»
    /** نبضةٌ كما تصنعها المكتبة: تُجاب إن كان المقبسُ حيّاً، ونبضةٌ فوق أخرى لم تُجَب تُعلنه ميّتاً وتُغلقه. ونبضُها هي كلَّ ٢٥ ثانية: `w.pulse()`. */
    w.beat = () => {
        w.beats.push(w.clock.now());
        if (w.unanswered) { w.unanswered = false; w.killed++; w.hears?.('timeout'); return; }
        w.unanswered = true; w.hears?.('sent');
        w.clock.set(() => { if (w.unanswered && !w.deaf && w.net !== 'down') { w.unanswered = false; w.hears?.('ok'); } }, 120);
    };
    w.pulse = () => { w.clock.set(() => { w.beat(); w.pulse(); }, 25_000); };
    const rpcs = { browse_notifications: () => ({ ok: true, rows: [], has_more: false, unread_total: 0, total: 0 }), ...o.rpc };
    /** المكتبةُ تحفظ ما كُتب والمقبسُ ساقط، وتُرسله كلَّه حين يُفتح. */
    w.sends = []; w.joins = w.refused = 0; const later = () => { if (w.net === 'down' || w.sock) w.sends.push(1); };
    const channel = (name) => {
        const c = { topic: 'realtime:' + name, state: 'joined', hs: [], on: (k, f, h) => { c.hs.push([f, h, k]); return c; }, subscribe: (f) => { c.say = f; later(); w.joins++; if (w.net !== 'down' && w.sock !== 'held' && (w.expired || w.refuse?.(name))) { if (w.sock) { w.sock = ''; w.deaf = false; } w.refused++; c.state = 'errored'; w.clock.set(() => f?.('CHANNEL_ERROR'), 5); return c; } if (w.sock === 'held') { c.state = 'joining'; w.clock.set(() => { c.state = 'errored'; f?.('TIMED_OUT'); }, 10_000); return c; } if (w.sock && w.net !== 'down') { w.sock = ''; w.deaf = false; } w.clock.set(() => f && f(w.net === 'down' ? 'CHANNEL_ERROR' : 'SUBSCRIBED'), 5); w.clock.set(() => { if (w.net !== 'down' && !w.wordless) hears(c); }, 305); return c; }, unsubscribe() {}, send() {}, track() {}, presenceState: () => ({}) };
        w.chans.push(c); return c;
    };
    const supabase = {
        auth, from, channel, getChannels: () => w.chans, removeChannel: (c) => { later(); w.chans = w.chans.filter((x) => x !== c); }, removeAllChannels: () => { w.chans = []; },
        rpc: (fn, a) => { const p = ask('rpc/' + fn, (who) => { try { return { data: rpcs[fn] ? rpcs[fn](a, w, who) : null, error: null }; } catch (e) { return { data: null, error: { message: e.message, code: e.code || 'P0001' } }; } }); p.abortSignal = () => p; return p; },
        realtime: { sendBuffer: w.sends, isConnected: () => w.net !== 'down' && !w.sock, connect() {}, disconnect: async () => { if (w.sock) w.sock = 'left'; }, setAuth() {}, onHeartbeat: (f) => { w.hears = f; }, sendHeartbeat: async () => { w.beat(); } },
    };
    const client = { supabase, storedTokens: quiet, takeImpersonationBackup: quiet, revokeSessions: async () => {}, hasStoredSession: () => !!w.session, supabaseConfig: { url: 'https://x', anonKey: 'k' }, refreshAccessTokenRaw: async () => null };

    // ── غلافُ الشاشة وحده يُستبدل: ما يُسلّمه السياقُ يصل الاختبارَ والصفحةَ كما هو
    const text = o.patched?.[APP] || read(APP), a = text.indexOf(OPEN), b = text.indexOf(SHUT);
    if (a < 0 || b < a) throw new Error('غلافُ السياق تغيّر: حدّث appWorld.js');
    const Shell = ({ value, children }) => { w.app = value; return children || null; };
    const page = (d) => ({ __esModule: true, default: d });
    const load = makeLoader({
        patched: { ...o.patched, [APP]: `${text.slice(0, a)}<AppWorldShell value={contextValue}>${o.whole ? text.slice(a + OPEN.length, b) : '{children}'}</AppWorldShell>${text.slice(b + SHUT.length)}` },
        globals: { AppWorldShell: Shell, Date: Now, document, window, localStorage, sessionStorage: localStorage, navigator, location: window.location, setTimeout: w.clock.set, clearTimeout: w.clock.clear, setInterval: every, clearInterval: stop, requestAnimationFrame: (f) => w.clock.set(f, 16), cancelAnimationFrame: w.clock.clear, console: { ...console, log() {}, info() {}, debug() {}, warn() {}, error() {} } },
        stubs: {
            'services/supabaseClient': client, supabaseClient: client, 'react-dom': { createPortal: (x) => x, flushSync: (f) => f() },
            'react-router-dom': { useHistory: () => ({ push() {}, replace() {}, goBack() {}, listen: () => quiet, location: { pathname: '/', search: '' } }), useParams: () => ({ id: o.param }), useLocation: () => ({ search: '', pathname: '/' }), Link: (p) => p.children },
            'services/pushService': { pushService: nothing }, 'services/notificationSound': silent, 'services/analyticsConsent': { analyticsAllowed: () => false, syncAnalyticsConsentFromAccount: async () => {}, forgetDeviceConsent() {} },
            'context/AppContext': { useApp: () => w.app }, 'components/LovedVote': { LovedVote: quiet }, 'components/SearchField': page(quiet), 'utils/statusBand': { useMergedRef: () => () => {}, useBandSurface: () => ({ current: null }) },
            'components/BottomNav': page(() => { React.useEffect(() => { if (w.ui) w.frames.push(w.text()); }); return null; }),      // كلُّ رسمةٍ وقعت
            'components/DealCard': page((p) => React.createElement('b', null, `[بطاقة ${p.deal.id}]`)), ...o.stubs,
        },
    });
    w.hold = (tag, early = false) => { let go; w.holds.push({ tag, early, wait: new Promise((r) => { go = r; }) }); return async () => { go(); await w.settle(); }; };
    w.go = Object.fromEntries((o.held || []).map((tag) => [tag, w.hold(tag)]));
    const { AppProvider } = load(APP), Page = o.page ? load(o.page).default : quiet;
    w.load = load;
    w.ui = mountScreen(() => React.createElement(AppProvider, null, React.createElement(Page)));
    w.settle = () => w.ui.settle(20);
    w.wait = async (ms) => { await w.clock.run(ms); await w.settle(); };
    w.fire = async (k) => { [...(w.on[k] || [])].forEach((f) => f({ persisted: false })); await w.settle(); };
    w.auth = async (event, session) => { w.session = session; tell(event); await w.settle(); await w.wait(5); };
    // ما كُتب والبثُّ مقطوعٌ لا يُعاد؛ والعودةُ خطوتان كما يفعلها الخادم: «انضممت»، ثم «أسمع الجداول»
    w.live = async (table, eventType, row, old = {}) => {
        if (!w.deaf && !w.mute) for (const c of [...w.chans]) for (const [f, h, k] of c.hs) {
            const [, col, val] = /^(\w+)=eq\.(.*)$/.exec(f.filter || '') || [];
            if (k === 'postgres_changes' && f.table === table && ['*', eventType].includes(f.event) && (!col || String((row || old)[col]) === val)) h({ eventType, new: row || {}, old });
        }
        await w.settle();
    };
    w.sever = () => { w.deaf = true; };
    /** انتهى رمزُ الدخول: يُغلق الخادمُ كلَّ القنوات، وما يُطلب بعده بالرمز نفسِه يُرفض (`w.refused`). */
    w.lapse = async () => { w.expired = true; for (const c of w.chans.splice(0)) c.say?.('CLOSED'); await w.settle(); };
    w.cut = async () => { w.sock = 'held'; w.deaf = true; for (const c of [...w.chans]) { c.state = 'errored'; c.say?.('CHANNEL_ERROR'); } await w.settle(); };
    /** ما يقوله الخادمُ عن سمعه بلا انضمامٍ جديد: سقط سمعُه (`error`) ثم عاد (`ok`). */
    w.feed = async (status) => { w.mute = status !== 'ok'; [...w.chans].forEach((c) => hears(c, status)); await w.settle(); };
    w.rejoin = async (after = 300) => {
        for (const c of [...w.chans]) c.say?.('SUBSCRIBED');
        if (after === null) { w.deaf = false; return; }
        await w.wait(after); w.deaf = false;
        [...w.chans].forEach((c) => hears(c));
        await w.settle();
    };
    w.away = async () => { w.seen = 'hidden'; await w.fire('visibilitychange'); };
    w.back = async () => { w.seen = 'visible'; await w.fire('visibilitychange'); await w.fire('focus'); };
    w.db = (uid) => w.tables.favorites.filter((r) => r.user_id === uid).map((r) => r.deal_id).join('+');
    w.guest = () => JSON.parse(w.disk.get('taki_favorites') || '[]').join('+');
    w.text = () => w.ui.text().replace(/\s*\n\s*/g, ' ¦ ');
    await w.settle();
    return w;
};

module.exports = { openApp, person, row, NOW, React, APP };
