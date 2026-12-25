#!/usr/bin/env node
'use strict';
/**
 * test-subscription-analytics.js — أرقامُ الاشتراك في تحليلات المدير بأسماء حالاتها الجديدة (v17.45).
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * القاعدةُ صارت تُعيد حالَ المتجر (`paid` · `free_period` · `waiting` · `ended` · `exempt` · `free_all`) بدل اسم الباقة،
 * والموقعُ يُنشر قبلها: فالشاشةُ تفهم الاثنين، ولا يصل المديرَ اسمٌ إنجليزيٌّ ولا كلمةُ «تجربة».
 *
 *  ① كلُّ حالٍ لها اسمُها ولونُها، من النظامين. ② جدولُ الاشتراكات: من انتهى ومن ينتهي قريباً ومن لا مدّةَ له.
 *  ③ من انتهت مدّتُهم: باقتُه أم أيامُه المجّانيّة. ④ النموّ والإجماليّات بأسمائها. 🔨 وكلُّ فحصٍ تُسقطه كسرة.
 */
process.exitCode = 1;

const React = require('react');
const { read, makeLoader, live } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

const PAGE = 'src/components/admin/AdvancedAnalytics.tsx';
const h = React.createElement;

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };

const kit = makeLoader()('src/components/admin/ui/index.ts');
const ui = { ...kit, AdmSection: ({ title, badge, action, children }) => h('section', null, h('h2', null, title), badge ? h('b', null, badge.text) : null, action, children) };
const INNER = ['SubscriptionsSection', 'SubscriptionTimelineSection', 'ChurnedSection', 'LIFECYCLE_META'];
const LATIN_WORD = /\b(paid|free_period|free_all|waiting|ended|exempt|trial|active|past_due|cancelled|gifted|frozen|premium|free)\b/i;

const cases = (src = read(PAGE)) => {
    let sheet = null;
    const load = makeLoader({
        patched: { [PAGE]: `${src}\nexport { ${INNER.join(', ')} };\n` },
        stubs: {
            ui, 'components/admin/ui': ui, 'components/admin/ExportButton': { default: (p) => { sheet = p; return null; }, ExportButton: (p) => { sheet = p; return null; } }, ExportButton: { default: (p) => { sheet = p; return null; }, ExportButton: (p) => { sheet = p; return null; } },
            'services/adminService': { adminService: {} }, 'context/AppContext': { useApp: () => ({}) }, 'react-router-dom': { useHistory: () => ({ push() {} }) },
        },
    });
    const mod = load(PAGE);
    const draw = (name, props) => { sheet = null; const text = live(mod[name].type, props).text(); const mine = sheet; return { text, cell: (header, row) => mine?.columns.find((c) => c.header === header)?.accessor(row) }; };
    const row = (o) => ({ store_id: 'x', name: 'اسم', shop: 'متجر', phone: null, plan: 'paid', started_at: null, expires_at: null, days_remaining: null, amount: 0, discount: 0, net_amount: 0, ...o });
    const time = (...rows) => draw('SubscriptionTimelineSection', { data: rows.map(row), onOpenSeller() {} });
    const states = ['paid', 'free_period', 'waiting', 'ended', 'exempt', 'free_all', 'trial', 'active', 'premium', 'past_due', 'cancelled', 'gifted', 'frozen'];
    const donut = draw('SubscriptionsSection', { forecast: { monthly_expected: 597, paying_sellers: 3, free_sellers: 2, trial_sellers: 4, expires_7d: 1, expires_30d: 2, avg_arpu: 199, growth_30d: 0 }, mrr: [{ month_key: '2026-12', month_label: 'ديسمبر', paid_amount: 100, paid_count: 1, refunded_amount: 0 }],
        growth: [{ month_key: '2026-12', month_label: 'ديسمبر', new_subs: 3, churned_subs: 1, net_change: 2 }], lifecycle: states.map((status) => ({ status, cnt: 1 })) });
    const mixed = time({ plan: 'ended', days_remaining: null }, { plan: 'trial', days_remaining: -3 }, { plan: 'paid', days_remaining: 5, net_amount: 200 }, { plan: 'free_period', days_remaining: 20 }, { plan: 'exempt' }, { plan: 'paid', days_remaining: 0, net_amount: 199.99 });
    const one = (o) => time(o).text.split('\n').slice(-3).join(' ');
    const gone = draw('ChurnedSection', { data: [{ store_id: 'x', name: 'أ', shop: null, phone: null, plan: 'free_period', ended_at: '2026-12-20T10:00:00Z', days_since_churn: 5, last_amount: 0 }], onOpenSeller() {} });
    const stat = (text, label) => { const all = text.split('\n'); return all[all.findIndex((l) => l.endsWith(label)) + 1]; };
    const label = (s) => mod.LIFECYCLE_META[s]?.label ?? '';
    return {
        names: states.every((s) => label(s) && !/[a-z]|تجريب|تجربة/i.test(label(s))) && !LATIN_WORD.test(donut.text) && donut.text.includes('13 متجراً') && !/ليس رقم|NaN|undefined/.test(donut.text) && !/تجرب|تجريب/.test(donut.text),
        same: ['paid', 'active', 'premium'].every((s) => label(s) === label('paid')) && label('trial') === label('free_period') && label('gifted') === label('exempt') && label('ended') !== label('cancelled'),
        counts: stat(mixed.text, 'انتهت مدته') === '2' && mixed.text.includes('قيمتها 399.99 ر.س') && mixed.text.includes('6 تجّار'),
        row: one({ plan: 'exempt' }).includes('معفى') && one({ plan: 'free_period', days_remaining: 20 }).includes('يتبقّى 20 يوماً') && one({ plan: 'paid', days_remaining: 0, net_amount: 199.99 }).includes('199.99 ر.سينتهي اليوم') && one({ plan: 'trial', days_remaining: -3 }).includes('منتهٍ منذ 3 أيام'),
        old: one({ plan: 'premium', net_amount: 199 }).includes('باقة سارية') && one({ plan: 'free' }).includes('بلا اشتراك') && !LATIN_WORD.test(time({ plan: 'free' }, { plan: 'premium', net_amount: 5 }).text),
        sheet: mixed.cell('الحالة', row({ plan: 'waiting' })) === label('waiting') && mixed.cell('الحالة', row({ plan: 'free' })) === 'بلا اشتراك' && gone.cell('ما انتهى', { plan: 'free_period' }) === 'أيامه المجانية' && gone.cell('ما انتهى', { plan: 'trial' }) === 'أيامه المجانية' && gone.cell('ما انتهى', { plan: 'paid' }) === 'باقته',
        growth: stat(donut.text, 'اشتركوا أول مرة') === '3' && stat(donut.text, 'انتهى اشتراكهم') === '1' && stat(donut.text, 'في أيامهم المجانية') === '4' && stat(donut.text, 'تنتهي مدتهم خلال أسبوع') === '1',
    };
};
const NAMES = {
    names: '① كلُّ حالٍ باسمها العربيّ، ولا كلمةَ «تجربة»', same: '① والاسمان من النظامين لحالٍ واحدةٍ اسمٌ واحد', counts: '② من انتهت مدّتُه يُعدّ ولو لم تصل أيّامُه، والمبالغُ بهللاتها', row: '② وكلُّ صفٍّ يقول حالَه وما بقي له', old: '② وصفوفُ النظام السابق مفهومة',
    sheet: '③ وملفُّ الجدول بالأسماء نفسِها، ومن انتهى: باقتُه أم أيامُه', growth: '④ النموُّ والإجماليّاتُ تحت أسمائها',
};

(async () => {
    console.log('\nأرقامُ الاشتراك في تحليلات المدير');
    const now = cases();
    for (const k of Object.keys(NAMES)) check(NAMES[k], now[k] === true);
    check('وكلُّ حالةٍ لها اسمُها', Object.keys(now).sort().join() === Object.keys(NAMES).sort().join());

    console.log('\n🔨 كسرات');
    const breakOf = makeBreakOf(check);
    const src = read(PAGE);
    const on = (name, from, to, fell) => breakOf(name, src, from, to, cases, fell, Object.keys(NAMES).filter((k) => !fell.includes(k)));
    for (const run of [
        on('حالٌ جديدةٌ بلا اسم', "    waiting: { label: SUB_STATE_AR.waiting.label, color: '#94a3b8' },\n", '', ['names', 'sheet']),
        on('«تجريبي» تعود', 'trial: { label: SUB_STATE_AR.free_period.label', "trial: { label: 'تجريبي'", ['names', 'same']),
        on('المنتهي يُعدّ بأيّامه وحدها (كما كان)', "r.plan === 'ended' || (r.days_remaining", '(r.days_remaining', ['counts']),
        on('باقةُ النظام السابق «بلا اشتراك»', "    premium: { label: SUB_STATE_AR.paid.label, color: '#059669' },\n", '', ['names', 'same', 'old']),
        on('الصفُّ يعرض صفرَ ريالٍ بدل حاله', '{row.net_amount > 0 ? fmtMoney(row.net_amount) : state}', '{fmtMoney(row.net_amount)}', ['row', 'old']),
        on('ملفُّ الجدول يكتب الاسمَ الإنجليزيّ', "header: 'الحالة', accessor: (r) => stateName(r.plan)", "header: 'الحالة', accessor: (r) => r.plan", ['sheet']),
        on('أيامُه المجّانيّة تُسمّى باقة', "r.plan === 'free_period' || r.plan === 'trial'", "r.plan === 'trial'", ['sheet']),
        on('المنتهون يُعرضون مشتركين', 'label="انتهى اشتراكهم" value={fmtNum(totalChurn)}', 'label="انتهى اشتراكهم" value={fmtNum(totalNew)}', ['growth']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} أرقامُ الاشتراك في التحليلات: ${pass} نجح · ${fail} فشل`);
    process.exitCode = fail ? 1 : 0;
})();
