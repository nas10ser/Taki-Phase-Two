/**
 * subscriptionHarness.js — صفحةُ «اشتراك متجرك» حيّةً بلا متصفّحٍ ولا خادم (v17.45).
 *
 * الصفحةُ والخطّافُ والبطاقةُ والباقاتُ والفواتيرُ تُشغَّل كما تُشحن، والخادمُ وحده وهميّ: صفوفُه بأسماء
 * `my_subscription` نفسِها. ونداءٌ لا يُتوقَّع يُرمى باسمه — لا جوابَ أرحمَ من القاعدة.
 *
 *   const w = await page({ mine: ROWS.ended });   // الصفحةُ بعد أن أجاب الخادم
 *   w.ui.text()                                   // ما يقرؤه صاحبُها
 *   const { p } = await packs({ … });             // الباقاتُ وحدها، تُضغط
 */
'use strict';
const React = require('react');
const { makeLoader, live, read } = require('./realModules');

// المنفذُ الحقيقيُّ يُجيب عن مفاتيح الدفعة وحدها، وعن غيرها `null` بلا خطأ — فالوهميُّ مثلُه
const BATCH = new Set([...read('src/context/platformSettings.ts').match(/PLATFORM_SETTING_KEYS = \[([\s\S]*?)\n\];/)[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]));

const PAGE = 'src/pages/Subscription.tsx';
const CARD = 'src/components/SubscriptionStatusCard.tsx';
const PACKS = 'src/components/SubscriptionPackages.tsx';
const HOOK = 'src/hooks/useMySubscription.ts';
const BILLS = 'src/components/MySubscriptionInvoices.tsx';

const CATALOGUE = [
    { id: 1, max: 3, price: 199.99, discount: 0, durationDays: 30, ar: 'الأساسية', en: 'Basic', active: true },
    { id: 2, max: 10, price: 400, discount: 25, durationDays: 30, ar: 'النمو', en: 'Growth', active: true },
    { id: 3, max: 2, price: 0, discount: 0, durationDays: 30, ar: 'الشركاء', en: 'Partners', active: true },
    { id: 4, max: 9, price: 77, discount: 0, durationDays: 30, ar: 'القديمة', en: 'Old', active: false },
];
const pkg = (id) => { const p = CATALOGUE.find((x) => x.id === id); return { id, ar: p.ar, en: p.en, max: p.max }; };
/** صفٌّ كما تعيده `my_subscription`. */
const row = (state, over = {}) => ({
    // ما لا يجري معه غيرُه: موعدُه موعدُ ما له، وتجديدُه تجديدُه
    paid_until: state === 'paid' && !over.app_store ? over.ends_at ?? null : null, renews_at: over.app_renews ? over.ends_at ?? null : null, ends_renews: over.renews === true, payment_failed: false,
    required: true, state, free_days: 30, free_left: null, ends_at: null, days_left: null, package: null, max_locations: 3,
    locations_after: null, app_store: null, app_renews: false, renews: false, free_renewal: null, needs_verification: false, can_pay: false, pay_why: 'closed', next_package: null, ...over,
});
const END = '2026-12-31T20:59:59Z';                      // آخرُ لحظةٍ من ٣١ ديسمبر بتوقيت الرياض
const ROWS = {
    free: row('free_all', { required: false }),
    exempt: row('exempt'),
    waiting: row('waiting', { needs_verification: true }),
    period: row('free_period', { ends_at: END, days_left: 20 }),
    ended: row('ended', { package: pkg(2) }),
    paid: row('paid', { package: pkg(2), ends_at: END, days_left: 20, max_locations: 10 }),
    gift: row('paid', { package: pkg(3), ends_at: END, days_left: 20, max_locations: 2, renews: true, free_renewal: true }),
    app: row('paid', { package: pkg(1), ends_at: END, days_left: 20, app_store: 'apple', app_renews: true, renews: true }),
};

/** موقعٌ مفتوحٌ لحسابٍ واحد. `patched` مصادرُ مكسورةٌ عمداً. */
const open = (o = {}, patched = {}) => {
    const w = {
        calls: [], went: [], said: [], asked: [], answer: true, grants: [],
        language: 'ar', store: false, mine: ROWS.free, cap: 3, list: CATALOGUE, bills: { data: [], error: null },
        user: { id: 'u1', userType: 'seller', shop: 'متجر', name: 'صاحبه' },
        settings: {}, subscribe: { data: { success: true }, error: null }, renew: { data: null, error: null }, grant: { ok: true },
        listeners: {}, channels: [], removed: 0, ready: true, search: '', left: [], timers: [], pay: null, ...o,
    };
    const hear = (name, fn) => { (w.listeners[name] = w.listeners[name] || []).push(fn); };
    const mute = (name, fn) => { w.listeners[name] = (w.listeners[name] || []).filter((x) => x !== fn); };
    const target = { addEventListener: hear, removeEventListener: mute, location: { assign: (u) => { w.left.push(u); } } };
    w.document = { ...target, visibilityState: 'visible' };
    w.fire = (name) => (w.listeners[name] || []).forEach((fn) => fn());
    const reply = async (v) => { const r = typeof v === 'function' ? await v() : v; return JSON.parse(JSON.stringify(r)); };
    const supabase = {
        rpc: (fn, args) => {
            w.calls.push([fn, args]);
            if (fn === 'my_subscription') return reply(typeof w.mine === 'function' ? w.mine : { data: w.mine, error: w.mine ? null : { message: 'PGRST202' } });
            if (fn === 'subscribe_self_to_package') return reply(w.subscribe);
            if (fn === 'merchant_set_subscription_renew') return reply(w.renew);
            throw new Error(`نداءٌ لا يُتوقَّع: ${fn}`);
        },
        from: (table) => {
            let key = null;
            const setting = () => (w.settings[key] instanceof Error ? { data: null, error: { message: 'offline' } } : { data: key in w.settings ? { value: w.settings[key] } : null, error: null });
            const q = { select: () => q, eq: (_, v) => { key = v; return q; }, order: () => q, limit: () => reply(w.bills), maybeSingle: () => reply(table === 'platform_settings' ? setting() : w.cap === null ? { data: null, error: { message: 'x' } } : { data: { max_branches: w.cap }, error: null }) };
            w.calls.push([`from ${table}`]);
            return q;
        },
        channel: (topic) => {
            const c = { topic, on(_k, filter, fn) { c.filter = filter.filter; c.fire = fn; return c; }, subscribe() { return c; } };
            w.channels.push(c);
            return c;
        },
        removeChannel: async () => { w.removed += 1; },
        // دالّةُ الدفع: جوابٌ بحالته كما تراه المكتبة — غيرُ ٢٠٠ يصل في `error.context` لا في `data`
        functions: {
            invoke: async (name, { body }) => {
                w.calls.push([name, body]);
                if (name !== 'merchant-pay' || typeof w.pay !== 'function') throw new Error(`نداءٌ لا يُتوقَّع: ${name} ${body.op}`);
                const a = JSON.parse(JSON.stringify(await w.pay(body)));
                if (a.offline) return { data: null, error: { message: 'Failed to send a request to the Edge Function' } };
                return a.status && a.status !== 200 ? { data: null, error: { message: 'non-2xx', context: { json: async () => a.body } } } : { data: a.body, error: null };
            },
        },
    };
    const h = React.createElement;
    w.load = makeLoader({
        stubs: {
            'services/supabaseClient': { supabase },
            'services/authService': { authService: { getUser: () => w.user } },
            'context/AppContext': { useApp: () => ({ user: w.user, isAuthReady: w.ready, language: w.language, customAlert: async (m) => { w.said.push(m); }, customConfirm: async (m) => { w.asked.push(m); return w.answer; } }) },
            'context/platformSettings': { fetchPlatformSetting: async (k) => { if (!BATCH.has(k)) return null; if (w.settings[k] instanceof Error) throw w.settings[k]; return w.settings[k]; } },
            'repositories/packageRepository': { packageRepository: { load: async () => (typeof w.list === 'function' ? w.list() : w.list) } },
            'repositories/subscriptionAdminRepository': { subscriptionAdminRepository: { grant: async (...a) => { w.grants.push(a); return w.grant; } } },
            'native/iap': { iapIsStoreFlow: () => w.store },
            'components/seller/StoreSubscription': { __esModule: true, default: function StoreSubscription() { return h('p', null, '◻'); } },
            'react-router-dom': { useLocation: () => ({ search: w.search }), useHistory: () => ({ push: (p) => w.went.push(p), replace: (p) => w.went.push('بدّل ' + p), goBack: () => w.went.push('رجوع') }) },
            'utils/printOverlay': { openPrintOverlay: () => null, prepared: async (_p, d) => d },
            'utils/zatcaQr': { invoiceQrForPayment: async () => '' },
            ...(o.stubs || {}),
        },
        // مؤقّتٌ بيد الاختبار حين يطلبه: السؤالُ التالي يقع حين يُطلق لا بعد ثوانٍ
        globals: { window: target, document: w.document, ...(o.clock ? { setTimeout: (fn, ms) => w.timers.push({ fn, ms }), clearTimeout: (n) => { if (w.timers[n - 1]) w.timers[n - 1].fn = null; } } : {}) },
        patched,
    });
    return w;
};
/** الصفحةُ بعد أن أجاب الخادم. */
const page = async (o, patched) => {
    const w = open(o, patched);
    w.ui = live(w.load('src/pages/Subscription').default, {}, { apart: o.apart });
    await w.ui.settle();
    return w;
};
/** الباقاتُ التي ترسمها الصفحة، حيّةً. */
const packs = async (o, patched) => {
    const w = await page(o, patched);
    w.p = w.ui.child('Packages');
    await w.p.settle();
    return w;
};
/** ما كُتب على الخادم — لا ما قُرئ منه. */
const wrote = (w) => w.calls.filter(([fn]) => !/^from |^my_subscription$/.test(fn));

module.exports = { open, page, packs, wrote, row, pkg, ROWS, CATALOGUE, END, PAGE, CARD, PACKS, HOOK, BILLS };
