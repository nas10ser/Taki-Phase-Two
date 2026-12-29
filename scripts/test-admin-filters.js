/**
 * test-admin-filters.js — ما تحت المرشِّح يخصّه: في شاشات الإدارة ذاتِ المرشِّحات (v17.53).
 *
 * يُضغط مرشِّحٌ ثمّ آخر، ويصل جوابُ الأوّل متأخّراً: لا يُكتب فوق الثاني. ومرشِّحٌ تعذّر جوابُه يقول ذلك، ولا يترك صفوفَ ما قبله
 * تحت اسمه ولا يقول «لا نشاط».
 */
'use strict';
process.exitCode = 1;
const fs = require('fs');
const path = require('path');
const { open, DOWN } = require('./lib/adminScreen');
const { makeBreakOf } = require('./lib/breakOf');

let pass = 0; let fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const AT = '2026-12-20T00:00:00Z';
const PAGES = 'src/pages/admin'; const CARDS = 'src/components/admin';

/** الشاشةُ ⇒ ملفُّها · دالّتُها · جوابٌ يحمل العلامة · زرّا مرشِّحَين · وما تحتاجه غيرَها. */
const SCREENS = {
    moderation: [`${PAGES}/AdminModeration.tsx`, 'admin_moderation_flags', (m) => [{ id: 1, kind: 'message', content: m, offender_name: m, offender_id: 'u1', store_id: 's1', ref_id: 'r', matched: [], status: 'open', created_at: AT }], ['المفتوحة', 'المُراجَعة'], { admin_moderation_overview: { total_open: 1, stores: [] } }],
    operations: [`${PAGES}/AdminOperations.tsx`, 'admin_operations_log', (m) => ({ ok: true, rows: [{ id: 1, action: 'booking_created', at: AT, code: '101', store_name: m, buyer_name: m }], stats: { total: 9, actions: [{ action: 'booking_created', n: 5 }, { action: 'booking_cancelled', n: 4 }] } }), ['طلب جديد', 'أُلغي الطلب'], {}],
    verification: [`${PAGES}/AdminVerification.tsx`, 'admin_list_verifications', (m) => ({ ok: true, rows: [{ id: '1', store_id: 's1', shop: m, claimed_name: m, doc_kind: 'cr', doc_number: '1', status: 'submitted', submitted_at: AT }] }), null, {}],
    dup: [`${CARDS}/verification/DupAttemptsCard.tsx`, 'admin_list_dup_attempts', (m) => ({ ok: true, rows: [{ id: '1', status: 'open', doc_kind: 'cr', doc_number: '1', shop: m, claimed_name: m, created_at: AT, last_at: AT }], open: 1 }), ['راجعتها', 'مستبعَدة'], {}],
    top: [`${CARDS}/TopActivityPanel.tsx`, 'admin_top_activity', (m) => [{ id: '1', label: m, phone: null, bookings: 1, completed: 1, qty: 1, revenue: 1 }], ['المشترون', 'المتاجر'], {}],
    first: [`${CARDS}/FirstMembersPanel.tsx`, 'admin_first_members', (m) => [{ id: '1', name: m, shop: null, phone: null, user_type: 'buyer', created_at: AT }], ['مشترون', 'تجار'], {}],
    votes: [`${CARDS}/AuthenticityPanel.tsx`, 'admin_authenticity_stats', (m) => ({ total: 1, real: 1, fake: 0, deals: [{ deal_id: 'd', store_id: 's1', shop: m, item_name: m, votes: 1, real: 1, fake: 0 }], stores: [] }), ['٧ أيام', '٩٠ يوماً'], {}],
    referral: [`${CARDS}/ReferralPanel.tsx`, 'admin_referral_stats', (m) => ({ total_referred: 1, sources: [{ source: m, count: 1 }], stores: [] }), ['٧ أيام', '٩٠ يوماً'], {}],
    advanced: [`${CARDS}/AdvancedAnalytics.tsx`, 'admin_category_funnel', (m) => [{ category: m, views: 10, bookings: 1, conversion_pct: 10 }], ['٧ أيام', '٩٠ يوماً'], {}],
    investor: [`${CARDS}/InvestorPack.tsx`, 'admin_gmv_monthly', (m) => [{ month_key: '2026-12', month_label: m, gmv: 5, completed_gmv: 5, bookings_count: 1, completed_count: 1, avg_order_value: 5, savings_delivered: 0, unique_buyers: 1 }], ['٧ أيام', '٩٠ يوماً'], {}],
};
const buttons = (u) => u.all((h) => h.type === 'button' && h.props.onClick && !h.props.disabled);
const label = (u, h) => u.words(h).replace(/\s+/g, ' ').trim();

const press = async (u, name) => {
    const b = buttons(u).find((h) => label(u, h).includes(name));
    if (!b) throw new Error(`لا زرَّ «${name}»: ${buttons(u).map((h) => label(u, h)).join(' / ').slice(0, 200)}`);
    await b.props.onClick({});
};

/** مرشِّحٌ ثمّ آخر، وجوابُ الأوّل يصل آخراً. */
const order = async (patched, only = Object.keys(SCREENS)) => Object.fromEntries(await Promise.all(only.map(async (key) => {
    const [file, fn, row, names, extra] = SCREENS[key];
    let asked = null;
    const u = await open(file, 'super', { patched, answers: { ...extra, [fn]: () => {
        if (asked === null) return row('قبل');
        return ++asked === 1 ? wait(90).then(() => row('جوابٌ-١')) : row('جوابٌ-٢');
    } } });
    await u.settle(3);
    const [one, two] = names || buttons(u).filter((h) => h.props['aria-pressed'] === false).slice(0, 2).map((h) => label(u, h));
    const before = u.text().includes('قبل');
    asked = 0;
    await press(u, one); await u.settle(2); await press(u, two); await u.settle(4);
    const mid = u.text();
    await wait(130); await u.settle(4);
    const end = u.text();
    return [key, before && asked === 2 && mid.includes('جوابٌ-٢') && end.includes('جوابٌ-٢') && !end.includes('جوابٌ-١')];
})));

/** مرشِّحٌ تعذّر جوابُه: يقولها، ولا صفَّ ممّا قبله، ولا «لا شيء». ثمّ «إعادة المحاولة» تأتي به. */
const SAYS = { top: 'تعذّر تحميل قائمة الأعلى مبيعاً.', first: 'تعذّر تحميل أوائل المشتركين.', votes: 'تعذّر تحميل رأي المشترين.', referral: 'تعذّر تحميل الإحالات.' };
const NOTHING = ['لا يوجد نشاط', 'لا مسجّلين', 'لا توجد تصويتات', 'لا توجد إجابات', 'لا مشاهدات لأي تصنيف', 'لا حجوزات في آخر اثني عشر شهراً'];
const fails = async (patched, only = Object.keys(SAYS)) => Object.fromEntries(await Promise.all(only.map(async (key) => {
    const [file, fn, row, [name], extra] = SCREENS[key];
    let state = 'before';
    const u = await open(file, 'super', { patched, answers: { ...extra, [fn]: () => (state === 'down' ? DOWN : row(state === 'before' ? 'قبل' : 'بعد')) } });
    await u.settle(3);
    const before = u.text().includes('قبل');
    state = 'down'; await press(u, name); await u.settle(4);
    const t = u.text();
    const said = t.includes(SAYS[key]) && !t.includes('قبل') && !NOTHING.some((x) => t.includes(x));
    state = 'after'; if (said) { await press(u, 'إعادة المحاولة'); await u.settle(4); }
    return [key, before && said && u.text().includes('بعد')];
})));

/** «المزيد» المتأخّرُ من مرشِّحٍ تُرك لا يُلحَق بالذي بعده. */
const more = async (patched, only = ['operations', 'verification']) => Object.fromEntries(await Promise.all(only.map(async (key) => {
    const [file, fn, row, names] = SCREENS[key];
    let stage = 0;
    // السجلُّ يُعيد مؤشّرَه، والطابورُ يستنتجه من صفحةٍ ممتلئة.
    const page = (m, next, limit) => {
        const r = row(m); const [one] = r.rows; const from = m === 'التالي' ? 1000 : 1;
        r.rows = Array.from({ length: next ? limit : 1 }, (_, i) => ({ ...one, id: key === 'operations' ? from + i : String(from + i) }));
        return { ...r, next_cursor: next ? AT : null, next_cursor_id: next ? 7 : null };
    };
    const u = await open(file, 'super', { patched, answers: { [fn]: (a) => (a.p_cursor ? wait(90).then(() => page('التالي', false)) : page(stage ? 'الجديد' : 'قبل', !stage, a.p_limit)) } });
    await u.settle(3);
    const other = names ? names[0] : label(u, buttons(u).find((h) => h.props['aria-pressed'] === false));
    const before = u.text().includes('قبل');
    const slow = press(u, names ? 'عرض المزيد' : 'المعروض الآن'); await u.settle(2);
    stage = 1; await press(u, other); await u.settle(4);
    await slow; await u.settle(4);
    const t = u.text();
    return [key, before && t.includes('الجديد') && !t.includes('التالي')];
})));

/** شاشةٌ ذاتُ أقسام: القسمُ ⇒ دوالُّه · وما يقوله حين يجيب الخادمُ بلا صفوف. */
const PARTS = {
    advanced: [`${CARDS}/AdvancedAnalytics.tsx`, {
        'اشتراكات التجّار في تاكي': [['admin_revenue_forecast', 'admin_mrr_monthly', 'admin_subscription_growth', 'admin_subscription_lifecycle'], 'لا دفعات اشتراكٍ مسجّلة بعد'],
        'قمع التحويل': [['admin_booking_funnel'], 'لا مشاهدات في الفترة المختارة'], 'الحركة اليومية': [['admin_daily_metrics'], 'لا حركة في الفترة المختارة'],
        'أداء التصنيفات': [['admin_category_funnel'], 'لا مشاهدات لأي تصنيف'], 'الأفواج والاستبقاء': [['admin_user_cohorts', 'admin_retention_curve'], ''],
        'جدول الاشتراكات': [['admin_subscription_timeline'], 'يظهر هنا كل متجرٍ'], 'المتاجر التي انتهت مدتها': [['admin_churned_subscribers'], 'لم تنتهِ مدة أي تاجر'],
        'من شاهدوا ولم يحجزوا': [['admin_browse_no_book'], 'لا أحد شاهد بلا حجز'],
    }],
    investor: [`${CARDS}/InvestorPack.tsx`, {
        'أرقام المبيعات والناس': [['admin_investor_kpis'], 'لا أرقام في الفترة المختارة'], 'قيمة مبيعات التجّار بالشهر': [['admin_gmv_monthly'], 'لا حجوزات في آخر اثني عشر شهراً'],
        'أرقام هذه الفترة': [['admin_lookup_by_date'], 'لا أرقام لهذه الفترة'],
    }],
    payments: [`${CARDS}/PreLaunchSuite.tsx`, { 'محاولات الدفع': [['admin_list_payment_attempts'], 'لم تُسجَّل أي محاولة دفع بعد'] }],
};
const parts = async (patched, only = Object.keys(PARTS)) => Object.fromEntries(await Promise.all(only.map(async (key) => {
    const [file, all] = PARTS[key]; const names = Object.keys(all);
    const see = async (down) => { const u = await open(file, 'super', { patched, down, answers: { admin_investor_kpis: [] } }); await u.settle(5); return u.text(); };
    const bad = [];
    const up = await see([]);
    if (up.includes('تعذّر تحميل') || !names.every((n) => up.includes(all[n][1]))) bad.push('والخادمُ يجيب');
    await Promise.all(names.flatMap((n) => all[n][0].map(async (fn) => {
        const t = await see([fn]);
        const said = t.split('تعذّر تحميل').length === 2 && t.includes(`تعذّر تحميل ${n}.`) && (!all[n][1] || !t.includes(all[n][1]));
        if (!said || !names.every((o) => o === n || t.includes(all[o][1]))) bad.push(fn);
    })));
    if (bad.length && !patched) console.log(`    ${key}: ${bad.join(' · ')}`);
    return [key, !bad.length];
})));

/** «استعلام بتاريخ محدّد»: جوابُ الشهر المتأخّرُ لا يحلّ محلَّ السنة التي اختيرت بعده. */
const lookup = async (patched) => {
    const row = (label) => [{ label, views_count: 1, bookings_count: 1, completed_bookings: 1, gmv: 1, savings_delivered: 0, new_buyers: 1, new_sellers: 1, active_users: 1, daily_breakdown: [], monthly_breakdown: [] }];
    const u = await open(`${CARDS}/InvestorPack.tsx`, 'super', { patched, answers: { admin_lookup_by_month: () => wait(90).then(() => row('جوابٌ-١')), admin_lookup_by_year: row('جوابٌ-٢') } });
    await u.settle(4);
    await press(u, 'شهر'); await u.settle(2); await press(u, 'سنة'); await u.settle(4);
    const mid = u.text().includes('جوابٌ-٢');
    await wait(130); await u.settle(4);
    return { lookup: mid && u.text().includes('جوابٌ-٢') && !u.text().includes('جوابٌ-١') };
};

/** السحبُ من قاعدةٍ مختارة: سؤالٌ تعذّر ليس «لا أحدَ في هذه الفترة». */
const draw = async (patched) => {
    const said = async (answer) => {
        const u = await open(`${PAGES}/AdminContests.tsx`, 'super', { patched, answers: { admin_list_contests: [], admin_custom_draw_preview: () => answer } });
        await u.settle(3);
        await press(u, 'سحب مخصص'); await u.settle(3);
        await press(u, 'اسحب الفائزين الآن'); await u.settle(4);
        return u.told.join(' | ');
    };
    const [down, none] = await Promise.all([said(DOWN), said({ pool: 0, sample: [] })]);
    return { draw: down === '❌ تعذّر تحميل المشاركين. أعد المحاولة.' && none === '⚠️ لا يوجد أي مشارك مطابق في هذه الفترة.' };
};

const LATE = 'if (mine !== turn.current) return;\n';
/** في الملفّ حارسان: لكلٍّ ما بعده. */
const AFTER = { investor: '        setKpis(k);\n' };
const brk = makeBreakOf(check);

(async () => {
    const [o, f, m, d, p, l] = await Promise.all([order(), fails(), more(), draw(), parts(), lookup()]);
    for (const [k, v] of Object.entries(o)) check(`${k}: جوابٌ متأخّرٌ لمرشِّحٍ تُرك لا يُكتب فوق الذي بعده`, v);
    for (const [k, v] of Object.entries(f)) check(`${k}: مرشِّحٌ تعذّر يقولها بلا صفوفٍ قديمةٍ ولا «لا شيء»، ويُعاد`, v);
    for (const [k, v] of Object.entries(m)) check(`${k}: «المزيد» المتأخّرُ لا يُلحَق بمرشِّحٍ آخر`, v);
    check('السحبُ العشوائيّ: التعذّرُ يُقال، والفارغُ وحده «لا يوجد»', d.draw);

    for (const [k, v] of Object.entries(p)) check(`${k}: كلُّ قسمٍ تعذّر جلبُه يقول ذلك باسمه، والبقيّةُ كما هي`, v);
    check('استعلامُ التاريخ: جوابُ شهرٍ تُرك لا يحلّ محلَّ السنة', l.lookup);

    // ── الكسر: كلُّ حارسٍ يُنزع وحده ⇒ يسقط ما يخصّه.
    const file = (k) => SCREENS[k][0]; const src = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
    for (const k of Object.keys(SCREENS)) {
        await brk(`${k}: بلا حارسِ الترتيب (كما كان)`, src(file(k)), LATE + (AFTER[k] ?? ''), '\n' + (AFTER[k] ?? ''), async (x) => order({ [file(k)]: x }, [k]), [k])();
    }
    const PACK = file('investor');
    await brk('استعلامُ التاريخ: بلا حارسِ الترتيب (كما كان)', src(PACK), `${LATE}        setDay(d);`, 'setDay(d);', async (x) => lookup({ [PACK]: x }), ['lookup'])();
    for (const [k, from, to] of [
        ['top', 'setFailed(!!error);', ''], ['first', 'setFailed(!!error);', ''], ['votes', 'setFailed(!!error);', ''],
        ['referral', 'setStats(error ? null : (data as unknown as Stats | null) ?? null);', 'if (!error && data) setStats(data as unknown as Stats);'],
    ]) await brk(`${k}: والتعذّرُ يُبتلع (كما كان)`, src(file(k)), from, to, async (x) => fails({ [file(k)]: x }, [k]), [k])();
    for (const k of ['operations', 'verification']) {
        await brk(`${k}: و«المزيد» بلا حارس`, src(file(k)), `setMore(false);\n        ${LATE}`, 'setMore(false);\n', async (x) => more({ [file(k)]: x }, [k]), [k])();
    }
    const SVC = 'src/services/adminService.ts';
    for (const [k, fn] of [['advanced', 'getDailyMetrics'], ['advanced', 'getMrrMonthly'], ['advanced', 'getRetentionCurve'], ['investor', 'getGmvMonthly'], ['payments', 'listPaymentAttempts']]) {
        await brk(`${k}: و${fn} تُعيد التعذّرَ فراغاً (كما كانت)`, src(SVC), `[adminService.${fn}]', error); return null;`, `[adminService.${fn}]', error); return [];`, async (x) => parts({ [SVC]: x }, [k]), [k])();
    }
    for (const [name, k, from, to] of [
        ['والاستعلامُ لا يقول «تعذّر»', 'investor', "=== null);\n        setLoading(false);", "=== undefined);\n        setLoading(false);"],
        ['ويقولها ويقول «لا أرقام» معها', 'investor', '{!loading && !failed && !day', '{!loading && !day'],
        ['وقمعُ التحويل يقول «لا مشاهدات»', 'advanced', "part(funnel, 'قمع التحويل', (d) => <FunnelSection data={d} period={period} />)", '<FunnelSection data={funnel} period={period} />'],
    ]) await brk(`${k}: ${name}`, src(file(k)), from, to, async (x) => parts({ [file(k)]: x }, [k]), [k])();
    const REPO = 'src/repositories/contestRepository.ts';
    await brk('السحب: والتعذّرُ يصير صفراً (كما كان)', src(REPO), 'if (error) return null;   // تعذّر السؤال', 'if (error) return { pool: 0, sample: [] };   // تعذّر السؤال', async (x) => draw({ [REPO]: x }), ['draw'])();

    check('عددُ الفحوص', pass + fail === 47, String(pass + fail));
    console.log(`مرشِّحاتُ الإدارة: نجح ${pass} · فشل ${fail}`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.log('❌ رمى الاختبار:', e.stack); process.exitCode = 1; });
