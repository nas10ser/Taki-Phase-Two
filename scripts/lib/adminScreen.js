'use strict';
/**
 * adminScreen.js — شاشةُ إدارةٍ حقيقيّةٌ لمسؤولٍ واحدٍ فوق خادمٍ بديل.
 *
 * الشاشةُ وخدماتُها كما تُشحن، والخادمُ يرفض بخريطة الهجرة `v17_52b` لا بقائمةٍ كُتبت هنا. يستعملها
 * `test-helper-screens.js` (من لا يملك إلّا بعضَ الصلاحيّات) و`test-admin-outage.js` (خادمٌ لا يجيب).
 */
const React = require('react');
// لا أثرَ لـ`memo` في السؤال، و`mountScreen` تُشغّل المكوّناتِ عاريةً.
React.memo = (C) => C;
const { makeLoader, read } = require('./realModules');
const { mountScreen } = require('./liveScreen');

const MAP = read('supabase/migrations/v17_52b_helper_permissions.sql').split('CREATE TEMP TABLE v1752_map')[1].split(') x(perm, fns)')[0];
/** الدالّةُ ⇒ ما تكفي واحدةٌ منه. وما قبل السطر من هجراتٍ أسبق: حارسُها في متنها. */
const NEED = {
    admin_update_user: ['action_manage_users'], admin_stuck_refunds: ['action_view_finance', 'tab_launch'],
    admin_set_wathq_key: ['tab_tools'], admin_set_wathq_options: ['tab_tools'],
};
for (const [, perm, fns] of MAP.matchAll(/\('([a-z_*]+)',\s*'([^']+)'\)/g)) for (const f of fns.trim().split(/\s+/)) (NEED[f] ||= []).push(perm);

const e = React.createElement;
const mark = (name) => ({ __esModule: true, default: () => e('i', null, `«${name}»`), [name]: () => e('i', null, `«${name}»`) });
const kit = makeLoader()('src/components/admin/ui/index.ts');
/** الأقسامُ كلُّها مفتوحة: المطويُّ تفتحه ضغطة. */
const UI = { ...kit, AdmSection: ({ title, desc, badge, action, children }) => e('section', null, e('h2', null, title), e('p', null, desc), badge && e('u', null, badge.text), action, children) };

const PERSON = { id: 'u1', name: 'سالم', phone: '0551112233', email: 's@example.com', address: 'جدة', user_type: 'buyer', is_suspended: true, total_bookings: 3, total_spent: 0, created_at: '2026-01-02T00:00:00Z', last_active_at: null };
const SHOP = { ...PERSON, id: 's1', name: 'خالد', shop: 'متجر الورد', user_type: 'seller', is_suspended: false, sub_state: 'paid', sub_ends_at: null };
/** جوابٌ بهذه القيمة = نداءٌ تعذّر، بحسب ما سُئل عنه (`answers: { fn: (args) => … DOWN }`). */
const DOWN = Symbol('تعذّر');
/** دوالُّ `RETURNS TABLE`: بلا صفوفٍ تجيب `[]` لا `null` — و`null` عندنا نداءٌ تعذّر. */
const TABLES = ['admin_revenue_forecast', 'admin_subscription_growth', 'admin_subscription_lifecycle', 'admin_booking_funnel', 'admin_daily_metrics', 'admin_category_funnel', 'admin_user_cohorts',
    'admin_retention_curve', 'admin_subscription_timeline', 'admin_churned_subscribers', 'admin_browse_no_book', 'admin_lookup_by_date', 'admin_lookup_by_month', 'admin_lookup_by_year', 'admin_list_payment_attempts'];
const ANSWERS = {
    ...Object.fromEntries(TABLES.map((fn) => [fn, []])),
    admin_search_users: ({ p_user_type: t }) => (t === 'seller' ? [SHOP] : [PERSON]), admin_store_list: [{ id: 's1', shop: 'متجر الورد', name: 'خالد', is_suspended: false }],
    admin_suspended_accounts: [{ user_id: 'u9', name: 'ماجد', user_type: 'buyer', warnings: [], recent_flags: [] }],
    admin_list_warned_users: [{ user_id: 'u8', name: 'فهد', user_type: 'buyer', warn_count: 3, is_suspended: false, last_warned_at: '2026-01-02T00:00:00Z' }],
    admin_list_reports: [{ id: 'r1', reporter_id: 'u1', reporter_name: 'سالم', reporter_role: 'buyer', reported_id: 's1', reported_name: 'متجر الورد', reported_role: 'seller', status: 'open', type: 'other', created_at: '2026-01-02T00:00:00Z' }],
    admin_list_sponsors: [], admin_list_complaints: [], admin_list_store_name_requests: [], admin_list_gateways: [], admin_payment_log: [], admin_mrr_monthly: [], admin_gmv_monthly: [],
    admin_investor_kpis: { period_days: 30, gmv: 5 }, admin_health_check: { admin_user_id: 'abcdefgh' }, get_live_stats: { mrr: 0 }, get_bookings_timeline: [], get_recent_activity: [],
    admin_ai_analyst: { sellers: [{ id: 's1', shop: 'متجر الورد', city: 'جدة', plan: 'paid', bookings_30: 1, bookings_prev: 5, active_deals: 1, views_30: 3, days_since_deal: 40 }], peak_hours: [], cities: [], categories: [], monthly: [], seasonal: [], content: [] },
    admin_ai_seller_report: { top_category: 'food', cat_city_hours: [] },
    admin_broadcast_notification: { success: true, notified: 3 },
    admin_payment_log_stats: { count: 0, total: 0, vat_total: 0 }, admin_vat_status_summary: null,
};

/**
 * شاشةٌ واحدةٌ لمسؤولٍ واحد. `who`: قائمةُ صلاحيّاته، أو 'super'. `down`: دوالُّ وجداولُ ومفاتيحُ إعدادٍ متعطّلةٌ لا مرفوضة. `slow`: جوابٌ يتأخّر هذه المدّة. `answers`: جوابٌ غيرُ المعتاد. `as`: اسمُ المكوّن إن خالف اسمَ ملفّه.
 * `refused` ما نودي ورُفض، و`asked` كلُّ ما نودي، و`wrote` ما كُتب في الجداول مباشرةً، و`told` ما قالته نوافذُ التنبيه.
 */
const open = async (file, who, { down = [], slow = {}, answers = {}, as = null, language = 'ar', patched = {}, props = {}, stubs = {}, tables = {} } = {}) => {
    const may = (p) => who === 'super' || who.includes(p);
    const refused = [], asked = [], wrote = [], told = [];
    const rpc = async (fn, args = {}) => {
        asked.push(fn);
        if (NEED[fn] && !NEED[fn].includes('*') && !NEED[fn].some(may)) { refused.push(fn); return { data: null, error: { code: '42501', message: 'forbidden' } }; }
        if (slow[fn]) await new Promise((r) => setTimeout(r, slow[fn]));
        if (down.includes(fn)) return { data: null, error: { message: 'x' } };
        const a = answers[fn] ?? ANSWERS[fn], data = await (typeof a === 'function' ? a(args) : a);
        return data === DOWN ? { data: null, error: { message: 'x' } } : { data: data ?? null, error: null };
    };
    /** الجداولُ: ما تحجبه سياسةُ القراءة يعود صفرَ صفوفٍ بلا خطأ. */
    const from = (table) => {
        const hidden = ['subscription_payments', 'order_invoices'].includes(table) && !may('action_view_finance');
        const rows = hidden ? [] : tables[table] ?? [];
        let key = null, one = false;
        const q = new Proxy({}, { get: (_, k) => {
            if (k === 'then') return (ok, no) => Promise.resolve(down.includes(table) || down.includes(key) ? { data: null, error: { message: 'x' } } : { data: !one ? rows : table !== 'platform_settings' ? rows[0] ?? null : tables[key] ? { value: tables[key] } : null, count: rows.length, error: null }).then(ok, no);
            return (...a) => { if (['upsert', 'insert', 'update', 'delete'].includes(k)) wrote.push({ table, row: a[0] }); if (k === 'eq' && a[0] === 'key') key = a[1]; if (k === 'maybeSingle' || k === 'single') one = true; return q; };
        } });
        return q;
    };
    /** القنواتُ الحيّة: `hear(جدول، حدث)` يُسمعها ما يصل من القاعدة لحظيّاً، وقناةٌ أُزيلت لا تسمع. */
    const live = new Set();
    const channel = () => { const c = { heard: [], on: (_, f, fn) => { c.heard.push([f?.table, fn]); return c; }, subscribe: (f) => { live.add(c); f?.('SUBSCRIBED'); return c; }, unsubscribe() { live.delete(c); } }; return c; };
    const supabase = {
        rpc, from, channel, removeChannel: async (c) => { live.delete(c); }, storage: { from: () => ({ list: async () => ({ error: null }) }) },
        auth: { getSession: async () => ({ data: { session: { expires_at: 2000000000 } }, error: null }) },
    };
    const app = { hasPermission: may, isSuperAdmin: who === 'super', user: { id: 'me', name: 'مسؤول' }, language, customAlert: async (text) => { told.push(String(text)); }, customConfirm: async () => true, customPrompt: async () => null, startImpersonating: async () => {} };
    /** ما يُسأل كلَّ مدّة: لا يدور وحده، ويُنادى بـ`tick()`. */
    const ticks = [];
    const window = { setTimeout: (f) => setTimeout(f, 0), clearTimeout, setInterval: (f) => ticks.push(f), clearInterval(n) { ticks[n - 1] = () => {}; }, addEventListener() {}, removeEventListener() {}, isSecureContext: true, crypto: {} };
    const load = makeLoader({
        patched,
        globals: {
            window, setTimeout: (f, ms) => setTimeout(f, ms > 1000 ? ms : 0), setInterval: () => 0, clearInterval() {}, fetch: async () => ({ ok: true, status: 200, text: async () => '<html>' }),
            navigator: { onLine: true, clipboard: {} }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
            console: { ...console, warn() {}, error() {}, info() {} },
        },
        stubs: {
            'services/supabaseClient': { supabase }, supabaseClient: { supabase }, 'context/AppContext': { useApp: () => app },
            'react-router-dom': { useHistory: () => ({ push() {} }), useLocation: () => ({ search: '', pathname: '/admin' }) },
            'hooks/useEscClose': { useEscClose() {} }, 'hooks/useBackClose': { useBackClose() {} }, 'hooks/useAdminRecents': { useAdminRecents: () => ({ recents: [], push() {} }) },
            'components/admin/ui': UI, 'components/admin/ui/AdminKit': UI, ui: UI,
            ...Object.fromEntries(['CopyButton', 'ExportButton', 'PinButton', 'Tooltip'].flatMap((n) => { const s = { [n]: ({ children }) => children ?? null }; return [[`components/admin/${n}`, s], [n, s]]; })),
            ...stubs,
        },
    });
    const m = load(file);
    const ui = mountScreen(m.default ?? m[as ?? file.split('/').pop().replace('.tsx', '')], props);
    await ui.settle(40);
    return Object.assign(ui, { refused, asked, wrote, told, tick: async () => { [...ticks].forEach((f) => f()); await ui.settle(40); }, hear: async (table, event) => { [...live].forEach((c) => c.heard.forEach(([t, f]) => { if (t === table) f(event); })); await ui.settle(40); }, clean: () => refused.length === 0, says: (...t) => t.every((x) => ui.has(x)), silent: (...t) => t.every((x) => !ui.has(x)) });
};

const cards = (...names) => Object.fromEntries(names.map((n) => [`components/admin/${n}`, mark(n)]));

module.exports = { open, NEED, ANSWERS, DOWN, mark, cards, e };
