#!/usr/bin/env node
/**
 * test-subscription-list.js — قائمةُ التجّار وما بقي من مدّة كلٍّ منهم (v17.45)
 *
 * الأيّامُ بيوم الرياض كما تعدّها القاعدةُ في رسائلها (`days_until`)، وحالةُ الخادم فوق التاريخ. ولوحةُ «باقة
 * أو أيام مجانية لعدة متاجر» لا تُرسم لمن يرفضه الخادم: المنحُ يلزمه «التجّار» و«تعديل حسابات المستخدمين» معاً.
 * والرسالةُ الجاهزة «اختر باقتك» في شاشة المحلّل لا تُعرض حين لا يلزم الاشتراك أو حين لم يُقرأ مفتاحُه.
 * الشاشتان نفسُهما تُشغَّلان، والبطاقاتُ حولهما بدائلُ بلا خطّافات.
 */
process.exitCode = 1;
const React = require('react');
const { makeLoader, live, read } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

const PAGE = 'src/pages/admin/AdminSellers.tsx';
const LIST = 'src/components/admin/analystSeller.ts';
const GRANT = 'src/utils/subscriptionGrant.ts';
const ANALYST = 'src/pages/admin/AdminAnalyst.tsx';
const MINE = 'src/repositories/subscriptionRepository.ts';
const SQL = read('supabase/migrations/v17_45_subscription.sql');

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };

/** ساعةٌ مثبَّتة. 🪤 كان الحكمُ يتبع ساعةَ التشغيل: كسرةٌ تحسب الأيّامَ بأربعٍ وعشرين ساعة تُسقط قبل الظهر ما لا تُسقطه بعده،
    فسقطت البوّابةُ ونشرةُ الموقع معاً في أوّل دقائق اليوم والكودُ سليم. */
const RealDate = Date;
const setClock = (iso) => {
    const fixed = RealDate.parse(iso);
    globalThis.Date = class extends RealDate {
        constructor(...a) { super(...(a.length ? a : [fixed])); }
        static now() { return fixed; }
    };
};
/** اليومُ من طرفيه ووسطه بتوقيت الرياض: ما يصحّ في ساعةٍ يصحّ في كلّها. */
const HOURS = ['00:00:30', '06:10:00', '11:59:00', '12:01:00', '20:30:00', '23:59:30'];
const riyadh = (hour) => `2026-12-26T${hour}+03:00`;

const DAY = 86400000;
/** لحظةٌ في يوم الرياض بعد `n` من الأيّام، عند الساعة `hour`. */
const at = (n, hour) => new Date(Math.floor((Date.now() + 3 * 3600000) / DAY) * DAY - 3 * 3600000 + n * DAY + hour * 3600000).toISOString();
const END = 23.999;

const row = (id, state, ends) => ({ id, name: `صاحب ${id}`, shop: `متجر ${id}`, phone: null, sub_state: state, sub_ends_at: ends, subscription_amount: null, is_suspended: false, created_at: at(-90, 9), user_type: 'seller' });
const mark = (name) => ({ __esModule: true, default: () => React.createElement('i', null, `«${name}»`), [name]: () => React.createElement('i', null, `«${name}»`) });

const screen = async (rows, perms, patched) => {
    const load = makeLoader({
        patched, globals: { console: { ...console, warn() {}, error() {} }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } },
        stubs: {
            'context/AppContext': { useApp: () => ({ hasPermission: (p) => perms.includes(p), customAlert: async () => {}, language: 'ar' }) },
            'services/adminService': { adminService: { searchUsers: async () => rows } },
            'repositories/sponsorRepository': { sponsorRepository: { listAll: async () => [], adminList: async () => [] } },
            'hooks/useLocalStringList': { useLocalStringList: () => ({ list: [], has: () => false, toggle() {}, items: [] }) },
            'hooks/useAdminRecents': { useAdminRecents: () => ({ push() {} }) },
            'components/admin/StoreNameRequests': mark('StoreNameRequests'), 'components/admin/CopyButton': mark('CopyButton'), 'components/admin/PinButton': mark('PinButton'),
            // ما يخرج في الملفّ: صفٌّ لكلّ متجر بأعمدته كما كُتبت
            'components/admin/ExportButton': { ExportButton: ({ rows: all, columns }) => React.createElement('i', null, all.map((r) => `csv[${columns.map((c) => `${c.header}=${c.accessor(r)}`).join('|')}]`).join('')) }, 'components/admin/PackagePricingPanel': mark('PackagePricingPanel'), 'components/admin/SubscriptionModeCard': mark('SubscriptionModeCard'),
            'components/admin/SubscriptionBulkPanel': mark('SubscriptionBulkPanel'), 'components/admin/SubscriptionPayCard': mark('SubscriptionPayCard'), 'components/admin/SponsorLayoutPanel': mark('SponsorLayoutPanel'), 'components/admin/SellerSubscriptionModal': { SubscriptionModal: () => null },
        },
    });
    const ui = live(load(PAGE).default.type, {});
    await ui.settle(); await ui.settle();
    return ui;
};

/** شاشةُ المحلّل بلا تجّار، ومفتاحُ الاشتراك كما تُعيده القاعدة. */
const kit = makeLoader()('src/components/admin/ui/index.ts');
const analyst = async (answer, patched) => {
    const supabase = { from: () => ({ select: () => ({ eq: (_, key) => ({ maybeSingle: async () => (key === 'payment_gateway_enabled' ? answer : { data: null, error: null }) }) }) }), rpc: async () => ({ data: null, error: { message: 'x' } }) };
    const load = makeLoader({
        patched, globals: { console: { ...console, warn() {}, error() {} } },
        stubs: {
            'services/supabaseClient': { supabase }, supabaseClient: { supabase }, 'context/AppContext': { useApp: () => ({ hasPermission: () => true, customAlert: async () => {}, customConfirm: async () => true, language: 'ar' }) },
            'services/adminService': { adminService: new Proxy({ getAiAnalyst: async () => ({ sellers: [], peak_hours: [], cities: [], categories: [], monthly: [], seasonal: [], content: [] }) }, { get: (t, k) => t[k] ?? (async () => null) }) },
            'components/admin/ui': { ...kit, AdmSection: ({ title, children }) => React.createElement('section', null, React.createElement('h2', null, title), children) },
        },
    });
    const page = load(ANALYST).default;
    const ui = live(page.type ?? page, {});
    await ui.settle(); await ui.settle();
    return ui.text();
};

const cases = async (patched = {}) => {
    const load = makeLoader({ patched });
    const list = load(LIST), { daysUntil } = load(GRANT);
    const left = (plan, ends) => list.leftText({ plan, expires_at: ends });
    const soon = (plan, ends) => list.endsSoon({ plan, expires_at: ends });
    const word = (plan, ends) => list.endWord({ plan, expires_at: ends });
    const ROWS = [row('أ', 'paid', at(0, END)), row('ب', 'free_period', at(2, 1)), row('ج', 'ended', at(-3, 12)), row('د', 'exempt', null), row('هـ', 'paid', at(-1, 23))];
    const both = await screen(ROWS, ['tab_sellers', 'action_manage_users'], patched);
    const tabOnly = await screen(ROWS, ['tab_sellers', 'action_view_finance'], patched);
    const text = both.text().replace(/csv\[[^\]]*\]/g, ''); // الصفوفُ كما تُرى، لا ما في الملفّ
    const [paid, free, unread, unset] = [await analyst({ data: { value: true }, error: null }, patched), await analyst({ data: { value: false }, error: null }, patched), await analyst({ data: null, error: { message: 'x' } }, patched), await analyst({ data: null, error: null }, patched)];
    const PAID = [{ ...row('و', 'paid', at(20, 9)), subscription_amount: 437, discount_percentage: 35 }, row('ز', 'free_period', at(20, 9))];
    const [money, blind] = [(await screen(PAID, ['tab_sellers', 'action_view_finance'], patched)).text(), (await screen(PAID, ['tab_sellers', 'action_manage_users'], patched)).text()];
    const of = (id) => (text.split(`متجر ${id}`)[1] ?? '').split('متجر ')[0];
    return {
        riyadh: daysUntil(at(0, END)) === 0 && daysUntil(at(1, 0.01)) === 1 && daysUntil(at(-1, 23)) === -1 && daysUntil(null) === null && daysUntil('x') === null
            && daysUntil('2026-12-25T21:30:00Z', Date.parse('2026-12-25T20:30:00Z')) === 1 && daysUntil('2026-12-25T20:59:59Z', Date.parse('2026-12-25T00:00:00Z')) === 0,
        db: /FUNCTION taki_internal\.days_between[\s\S]{0,400}\(p_to AT TIME ZONE 'Asia\/Riyadh'\)::date - \(p_from AT TIME ZONE 'Asia\/Riyadh'\)::date/.test(SQL),
        left: left('paid', at(0, END)) === '⏳ تنتهي مدته اليوم' && left('paid', at(1, 1)) === '⏳ يتبقّى يوم واحد' && left('free_period', at(2, 1)) === '⏳ يتبقّى يومان' && left('exempt', null) === 'معفى دائماً' && left(null, null) === 'بلا اشتراك',
        ended: left('ended', at(-3, 12)) === '⛔ انتهت مدته منذ 3 أيام' && left('ended', new Date(Date.now() - 1000).toISOString()).startsWith('⛔ انتهت مدته') && list.isEnded({ plan: 'ended', expires_at: null })
            && left('trial', at(-2, 12)) === '⛔ انتهت مدته منذ يومين' && list.isEnded({ plan: 'premium', expires_at: new Date(Date.now() - 1000).toISOString() }),
        renewing: left('paid', at(-1, 23.999)) === 'باقة سارية' && !list.isEnded({ plan: 'paid', expires_at: at(-1, 23.999) }) && word('paid', at(-1, 23.999)) === '',
        soon: soon('paid', at(0, END)) && soon('paid', at(7, END)) && !soon('paid', at(8, 1)) && !soon('ended', at(3, 9)) && !soon('exempt', null) && !soon('paid', at(-1, 23)) && !soon('waiting', at(-30, 9)),
        rows: of('أ').includes('ينتهي اليوم · ') && of('ب').includes('ينتهي خلال يومين · ') && of('ج').includes('منتهي · ') && of('د').length > 5 && !/نتهي/.test(of('د')) && /\d{4}/.test(of('هـ')) && !/نتهي/.test(of('هـ')),
        money: money.includes('437') && money.includes('خصم 35%') && money.includes('خصم ≥ 30%') && money.includes('المبلغ الشهري=437|الخصم %=35') && money.includes('المبلغ الشهري=|الخصم %=|')
            && blind.includes('متجر و') && !/437|35%|خصم ≥|الخصم %=35/.test(blind) && blind.split('المبلغ الشهري=|الخصم %=|').length === 3,
        analyst: paid.includes('تشجيع الاشتراك') && [free, unread, unset].every((t) => t.includes('تنشيط متجر خامل') && !t.includes('تشجيع الاشتراك')),
        panel: text.includes('«SubscriptionBulkPanel»') && !tabOnly.text().includes('«SubscriptionBulkPanel»') && tabOnly.text().includes('متجر أ') && tabOnly.text().includes('«SubscriptionModeCard»'),
    };
};
const NAMES = {
    riyadh: '① الأيّامُ بيوم الرياض: آخرُ اليوم صفر، وأوّلُ دقيقةٍ من الغد واحد', db: '① وهي قاعدةُ `days_until` في الهجرة نفسُها', left: '② وما بقي في سطرٍ بصيغة العدد',
    ended: '② ومن انتهى يُقال منذ متى، والخادمُ القديم بتاريخه', renewing: '② ومشترك التطبيق ينتظر تجديدَه ليس منتهياً', soon: '② و«تنتهي خلال أسبوع» بالأيّام نفسِها',
    money: '③ والمبلغُ والخصمُ لمن له «الأمور المالية» وحده، في الصفّ والملفّ، وما لا نعرفه فراغٌ لا صفر',
    rows: '③ وصفُّ المتجر يقول «ينتهي اليوم» في آخر أيّامه، لا «خلال يوم»', analyst: '⑤ والرسالةُ الجاهزة «اختر باقتك» حين يلزم الاشتراكُ وحده', panel: '④ ولوحةُ المنح لعدّة متاجر لا تُرسم لمن سيرفضه الخادم',
};

(async () => {
    console.log('\nقائمةُ التجّار: كم بقي، ومن يمنح');
    const seen = {};
    for (const h of HOURS) { setClock(riyadh(h)); seen[h] = await cases(); }
    for (const k of Object.keys(NAMES)) check(NAMES[k], HOURS.every((h) => seen[h][k] === true), HOURS.filter((h) => seen[h][k] !== true).join(' · '));
    check('وكلُّ حالةٍ لها اسمُها', HOURS.every((h) => Object.keys(seen[h]).sort().join() === Object.keys(NAMES).sort().join()));
    setClock(riyadh('20:30:00')); // الكسراتُ كلُّها على ساعةٍ واحدة: ما تُسقطه كسرةُ «أربعٍ وعشرين ساعة» يتبع الساعة.

    console.log('\n🔨 كسرات');
    const breakOf = makeBreakOf(check);
    const src = Object.fromEntries([PAGE, LIST, GRANT, ANALYST, MINE].map((f) => [f, read(f)]));
    const on = (file, name, from, to, fell) => breakOf(name, src[file], from, to, (s) => cases({ [file]: s }), fell, Object.keys(NAMES).filter((k) => !fell.includes(k)));
    for (const run of [
        on(GRANT, 'الأيّامُ كلُّ أربعٍ وعشرين ساعة (كما كانت)', 'Math.floor((at + RIYADH_MS) / 86400000) - Math.floor((now + RIYADH_MS) / 86400000)', 'Math.ceil((at - now) / 86400000)', ['riyadh', 'left', 'renewing', 'soon', 'rows']),
        on(LIST, 'التاريخُ يحكم على من نعرف حالتَه', "stateLabel(s.plan) ? s.plan === 'ended' : ", '', ['ended', 'renewing', 'soon', 'rows']),
        on(LIST, 'من انتهى اليومَ في خادمٍ قديمٍ ما زال «ينتهي اليوم»', 'Date.parse(s.expires_at) < Date.now()', '(daysLeft(s.expires_at) ?? 0) < 0', ['ended']),
        on(LIST, 'آخرُ يومٍ «منتهي» (كما كان)', ": 'ينتهي اليوم'", ": 'منتهي'", ['rows']),
        on(LIST, 'من مضى موعدُه يُعدّ «ينتهي خلال أسبوع» (كما كان)', 'dl !== null && dl >= 0 && dl <= 7', 'dl !== null && dl <= 7', ['soon']),
        on(PAGE, 'المبلغُ يصل من لا يراه', 'canSeeFinanceMain ? data : data.map(withoutMoney)', 'data', ['money']),
        on(PAGE, 'ومبلغٌ لا نعرفه يُكتب صفراً في الملفّ', "s.subscription_amount ?? ''", 's.subscription_amount ?? 0', ['money']),
        on(PAGE, 'ومرشِّحُ الخصم يُعرض لمن لا يراه', "{canSeeFinanceMain && <SmartChip active={smartFilter === 'high_discount'}", "{true && <SmartChip active={smartFilter === 'high_discount'}", ['money']),
        on(ANALYST, '«اختر باقتك» تُعرض دائماً (كما كانت)', 'topH ? fmtHour(topH.h) : null, required)', 'topH ? fmtHour(topH.h) : null, true)', ['analyst']),
        on(MINE, 'مفتاحٌ لم يُقرأ يُعدّ «يلزم»', 'return (await gate()) === true;', 'return (await gate()) !== false;', ['analyst']),
        on(PAGE, 'لوحةُ المنح تُرسم لمن لا صلاحيةَ له (كما كانت)', "{hasPerm('action_manage_users') && (", '{true && (', ['panel']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} قائمةُ التجّار: ${pass} نجح · ${fail} فشل`);
    process.exitCode = fail ? 1 : 0;
})();
