#!/usr/bin/env node
/**
 * test-helper-screens.js — شاشاتُ الإدارة كما يراها مسؤولٌ لا يملك إلّا بعضَ الصلاحيّات (v17.52)
 *
 * الخادمُ يرفض لمساعد المدير كلَّ دالّةٍ لا يملك صلاحيّتَها. فلا تعرض له الشاشةُ زرّاً سيُرفض، ولا تقول عن قراءةٍ رُفضت
 * «لا يوجد بعد» أو «نجح الفحص» أو إنذاراً أحمر. والمديرُ الأعلى يرى كلَّ ما كان يراه.
 *
 * الشاشاتُ نفسُها تُشغَّل بخدماتها الحقيقيّة فوق خادمٍ بديل، وهذا الخادمُ يرفض بخريطة الهجرة `v17_52b` لا بقائمةٍ كُتبت هنا:
 * فالسؤالُ الأوّلُ في كلّ شاشةٍ هو «هل نودي ما يُرفض؟»، والثاني ما يقرؤه المساعد.
 */
process.exitCode = 1;
const { read, makeLoader } = require('./lib/realModules');
const { mountScreen } = require('./lib/liveScreen');
const { open, NEED, ANSWERS, DOWN, mark, cards, e } = require('./lib/adminScreen');
const { makeBreakOf } = require('./lib/breakOf');

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };

const PAGES = 'src/pages/admin', CARDS = 'src/components/admin';
const SELLER_CARDS = cards('StoreNameRequests', 'PackagePricingPanel', 'SubscriptionModeCard', 'SubscriptionPayCard', 'SubscriptionBulkPanel', 'SponsorLayoutPanel', 'SellerSubscriptionModal');
const TOOL_CARDS = { ...cards('CampaignModal', 'BannerModal', 'ImageOptimizer', 'StockLinkSwitch', 'BookingHoldsCard', 'CapacityCard'), 'components/BannerImageEditor': mark('BannerImageEditor'), 'sw-cleanup': { applySwUpdate() {} } };
const POLICY = { verification: { mode: 'required', sla_hours: 24, vacation: false, show_badge: true } };
const verify = {
    'repositories/verificationRepository': {
        DOC_KINDS: [{ kind: 'cr', ar: 'سجل تجاري' }],
        verificationRepository: { adminStats: async () => ({ ok: true, stats: { mode: 'required', pending: 0, policy: {} } }) },
        wathqRepository: { state: async () => ({ ok: true, state: { subscribed: false, env: 'production', convertCr: true, checkOwners: false, monthlyCapSar: 50, spentThisMonthSar: 0, queue: {} } }) },
    },
};

const SUSPEND = '⛔ إيقاف الحساب', LIFT = '✅ رفع الإيقاف', BAN = '⏸️ تعليق الحجز', UNBAN = '▶️ رفع تعليق الحجز';
const cases = async (patched = {}) => {
    const see = (file, who, more = {}) => open(file, who, { ...more, patched });
    const out = {};

    // ── البلاغات ──
    const reports = async (who) => {
        const ui = await see(`${PAGES}/AdminReports.tsx`, who, { stubs: { ...cards('ComplaintSlaCard'), 'components/admin/useHideDeal': { __esModule: true, default: () => () => {} } } });
        const first = { party: ui.ready('سالم'), shop: ui.ready('متجر الورد') };
        await ui.press('إنذارات المسؤولين'); await ui.settle(40);
        const warned = [SUSPEND, BAN, UNBAN].map((b) => ui.buttons(b).length), warnText = ui.text();
        await ui.press('حسابات أوقفتها الإدارة'); await ui.settle(40);
        return { ui, first, warned, warnText, lift: ui.buttons(LIFT).length, both: warnText.includes('فهد') && ui.has('ماجد') };
    };
    const [rBoss, rHelp, rFull] = [await reports('super'), await reports(['tab_reports']), await reports(['tab_reports', 'tab_buyers', 'action_manage_users'])];
    out.reports = rHelp.both && rHelp.warned.join() === '0,0,0' && rHelp.lift === 0 && rHelp.warnText.includes('إيقاف الحساب يحتاج صلاحية «✏️ تعديل حسابات المستخدمين»') && !rHelp.first.party && rHelp.first.shop && rHelp.ui.clean();
    out.reportsBoss = [rBoss, rFull].every((r) => r.both && r.warned.join() === '1,1,1' && r.lift === 1 && r.warnText.includes('يُنصح باتخاذ إجراء (إيقاف الحساب)') && r.first.party);

    // ── المشترون ──
    const buyers = async (who, more) => { const ui = await see(`${PAGES}/AdminBuyers.tsx`, who, more); const row = ui.all((h) => h.props.onClick && ui.words(h).includes('سالم') && h.type !== 'button')[0] ?? ui.buttons('سالم')[0]; if (row) { ui.tap(row); await ui.settle(); } return ui; };
    const edits = (ui) => ui.buttons('تعليق الحساب').length === 1 && ui.buttons('لا تغييرات').length === 1 && ui.all((h) => h.type === 'input' && h.props.value === 'سالم').length === 1;
    const [bBoss, bHelp, bFull] = [await buyers('super'), await buyers(['tab_buyers']), await buyers(['tab_buyers', 'action_manage_users'])];
    out.buyers = bHelp.says('0551112233', 'تعديل البيانات وتعليق الحساب يحتاجان صلاحية «✏️ تعديل حسابات المستخدمين»', 'إغلاق') && bHelp.silent('تعليق الحساب\n', 'حفظ', 'لا تغييرات', 'تحديد متعدد', 'وتعديل بياناته') && !bHelp.all((h) => h.type === 'input' && h.props.value === 'سالم').length && bHelp.clean();
    out.buyersBoss = [bBoss, bFull].every((ui) => edits(ui) && ui.says('تحديد متعدد', 'وتعديل بياناته') && ui.silent('يحتاجان صلاحية'));

    // ── قائمةٌ لم تُقرأ ليست فارغة ──
    const OFF = { down: ['admin_search_users'] };
    const sellers = (who, more = {}) => see(`${PAGES}/AdminSellers.tsx`, who, { stubs: SELLER_CARDS, ...more });
    const stats = (who, more = {}) => see(`${PAGES}/AdminSellerAnalytics.tsx`, who, { ...more, stubs: { 'utils/lazyBoundary': { lazyBoundary: () => () => null } } });
    const [offB, offS, offA] = [await buyers('super', OFF), await sellers('super', OFF), await stats('super', { down: ['admin_store_list'] })];
    out.unread = offB.says('تعذّر تحميل قائمة المشترين.', 'إعادة المحاولة') && offB.silent('لا مشترين بعد', 'لا نتائج') && offS.says('تعذّر تحميل قائمة المتاجر.', 'إعادة المحاولة') && offS.silent('لا متجر يطابق') && offA.says('تعذّر تحميل قائمة التجّار.') && offA.silent('لا تجّار بعد');
    out.read = bBoss.silent('تعذّر') && (await stats('super')).says('متجر الورد');

    // ── التجّار والرعاة ──
    const [sBoss, sHelp, sSpons, sDown] = [await sellers('super'), await sellers(['tab_sellers']), await sellers(['tab_sellers', 'action_manage_sponsors']), await sellers('super', { down: ['admin_list_sponsors'] })];
    out.sponsors = sHelp.silent('الرعاة', '«SponsorLayoutPanel»') && sHelp.says('متجر الورد') && sHelp.clean() && sSpons.says('الرعاة') && sSpons.silent('«SponsorLayoutPanel»');
    out.sponsorsBoss = sBoss.says('الرعاة', '«SponsorLayoutPanel»', 'متجر الورد') && sBoss.silent('تعذّر');
    const none = sBoss.lines().find((l) => /لا (?:يوجد )?رعاة/.test(l));
    out.sponsorsDown = !!none && sDown.says('تعذّر تحميل قائمة الرعاة.') && sDown.silent(none);

    // ── الرئيسية وسجلّ العمليات ──
    const over = (who) => see(`${PAGES}/AdminOverview.tsx`, who, { props: { onNavigate() {} }, stubs: { ...cards('SystemHealthCard', 'VisitorOverviewCard'), 'hooks/useKpiSnapshot': { useKpiSnapshot: () => ({ deltas: {} }) } } });
    const [oBoss, oHelp, oFull] = [await over('super'), await over(['tab_overview']), await over(['tab_overview', 'tab_launch', 'tab_analytics'])];
    out.overview = oHelp.silent('«SystemHealthCard»', 'التحليلات الكاملة') && oHelp.says('«VisitorOverviewCard»') && oHelp.clean() && [oBoss, oFull].every((u) => u.says('«SystemHealthCard»', 'التحليلات الكاملة'));
    const ops = (who) => see(`${PAGES}/AdminOperations.tsx`, who, { stubs: cards('StuckRefunds') });
    out.refunds = (await ops(['tab_tools'])).silent('«StuckRefunds»') && (await ops(['tab_tools', 'action_view_finance'])).says('«StuckRefunds»') && (await ops(['tab_tools', 'tab_launch'])).says('«StuckRefunds»') && (await ops('super')).says('«StuckRefunds»');

    // ── ما قبل الإطلاق ──
    const launch = async (who, more) => {
        const ui = await see(`${CARDS}/PreLaunchSuite.tsx`, who, more);
        await ui.press(ui.all((h) => h.type === 'button' && /فحص/.test(ui.words(h)) && !/الصفحات/.test(ui.words(h)))[0]); await ui.settle(60);
        const lines = ui.lines(), after = (label) => lines.slice(lines.indexOf(label), lines.indexOf(label) + 3).join(' '), tile = (t) => lines[lines.indexOf(t) - 1] + '|' + lines[lines.indexOf(t) + 1];
        return Object.assign(ui, { after, tile });
    };
    const [lBoss, lHelp, lDown] = [await launch('super'), await launch(['tab_launch']), await launch('super', OFF)];
    const [SEARCH, KPIS] = ['RPC: بحث المستخدمين', 'RPC: مقاييس المستثمر'];
    const lOwners = await launch(['tab_launch', 'tab_admins']);
    out.launchAny = /\d+ms/.test(lOwners.after(SEARCH)) && lOwners.clean();
    out.launch = lHelp.after(KPIS).includes('لم يُفحص: يحتاج صلاحية «💰 الأمور المالية»') && lHelp.after(SEARCH).includes('لم يُفحص: يحتاج صلاحية «🛒 المشترون» أو «🏪 التجّار» أو «') && /(^|\|)2(\||$)/.test(lHelp.tile('لم يُفحص')) && lHelp.clean();
    out.launchBoss = lBoss.silent('لم يُفحص') && /\d+ms/.test(lBoss.after(KPIS)) && /\d+ms/.test(lBoss.after(SEARCH));
    out.launchDown = lDown.after(SEARCH).includes('فشل');

    // ── التحليلات ──
    const BLOCKS = ['قيمة مبيعات التجّار (GMV) والطلبات', 'الناس والتفاعل', 'قيمة مبيعات التجّار (GMV) — آخر ١٢ شهراً'];
    const pack = (who) => see(`${CARDS}/InvestorPack.tsx`, who), deep = (who) => see(`${CARDS}/AdvancedAnalytics.tsx`, who);
    const [pBoss, pHelp, dBoss, dHelp] = [await pack('super'), await pack(['tab_analytics']), await deep('super'), await deep(['tab_analytics'])];
    out.money = pHelp.says('في لمحة الأعمال تحتاج صلاحية «💰 الأمور المالية»') && pHelp.silent('تنزيل الأرقام', ...BLOCKS) && pHelp.clean() && dHelp.says('عرض المحصّل يحتاج صلاحية «💰 الأمور المالية»') && dHelp.silent('لا دفعات اشتراكٍ مسجّلة بعد') && dHelp.clean();
    out.moneyBoss = pBoss.says('تنزيل الأرقام', ...BLOCKS) && pBoss.silent('تحتاج صلاحية') && dBoss.says('لا دفعات اشتراكٍ مسجّلة بعد') && dBoss.silent('يحتاج صلاحية');

    // ── المحلّل الذكي ──
    const analyst = async (who) => { const ui = await see(`${PAGES}/AdminAnalyst.tsx`, who); await ui.press(ui.buttons('متجر الورد')[0]); await ui.settle(40); return ui; };
    const [aBoss, aHelp] = [await analyst('super'), await analyst(['tab_analytics'])];
    const SENDS = ['التوصية المقترحة', 'إرسال مستهدف للتجار', 'إرسال لكل التجار', 'والذي يبقى بيدك وحدك'];
    out.analyst = aHelp.says('أفضل ساعة لتصنيفه', 'من هذه الشاشة يحتاج صلاحية «📣 الحملات الترويجية»') && aHelp.silent(...SENDS) && aHelp.clean();
    out.analystBoss = aBoss.says('أفضل ساعة لتصنيفه', ...SENDS) && aBoss.silent('يحتاج صلاحية');

    // ── البحث السريع ──
    // تمريرُ الصفّ المحدَّد إلى الظاهر يلزمه متصفّح، ولا شأنَ له بالسؤال.
    const PAL = `${CARDS}/CommandPalette.tsx`, still = { ...patched, [PAL]: (patched[PAL] ?? read(PAL)).replace('if (!open || !listRef.current) return;', 'return;') };
    const palette = async (who, text, more = {}) => { const ui = await open(PAL, who, { patched: still, ...more, props: { open: true, onClose() {}, onNavigate() {} } }); if (text) { ui.type(ui.all((h) => h.type === 'input')[0], text); await new Promise((r) => { setTimeout(r, 5); }); await ui.settle(40); } return ui; };
    const ACTS = ['إضافة بانر إعلاني', 'إنشاء حملة ترويجية', 'البلاغات المفتوحة', 'الإحصائيات اللحظية'];
    const [qHelp, qBoss, qDown] = [await palette(['tab_overview'], 'سالم'), await palette('super', 'سالم'), await palette('super', 'سالم', OFF)];
    const half = await palette('super', 'سالم', { answers: { admin_search_users: (a) => (a.p_user_type === 'buyer' ? DOWN : ANSWERS.admin_search_users(a)) } });
    out.half = half.says('تعذّر البحث في بعض الحسابات', 'متجر الورد') && half.silent('لا نتائج') && qBoss.silent('تعذّر البحث') && qDown.silent('بعض الحسابات');
    out.palette = (await palette(['tab_overview'])).silent(...ACTS) && (await palette(['tab_tools'])).silent(...ACTS) && qHelp.asked.length === 0 && qHelp.silent('مشتري') && qDown.says('تعذّر البحث في الحسابات') && qDown.silent('لا نتائج')
        && (await palette(['tab_sellers'], 'سالم')).says('متجر الورد') && (await palette('super')).says(...ACTS) && qBoss.says('0551112233', 'متجر الورد');

    // ── البانرات والحملات ──
    const tools = (who) => see(`${PAGES}/AdminTools.tsx`, who, { stubs: TOOL_CARDS });
    const [tBoss, tHelp] = [await tools('super'), await tools(['tab_tools'])];
    out.tools = tHelp.says('لا توجد بانرات بعد') && !tHelp.buttons('افتح').length && tBoss.says('لا توجد بانرات بعد') && tBoss.buttons('افتح').length === 1;

    // ── التوثيق ──
    const LOCKED = 'تغيير السياسة يحتاج إحدى هذه الصلاحيات: «🛠️ البانرات والحملات» أو «🚀 جاهزية الإطلاق» أو «🚩 البلاغات والشكاوى».';
    const card = (name, who, props = {}) => see(`${CARDS}/verification/${name}.tsx`, who, { stubs: verify, tables: POLICY, props });
    const [vBoss, vHelp, wBoss, wHelp] = [await card('VerificationPolicyCard', 'super'), await card('VerificationPolicyCard', ['tab_verification'], { locked: LOCKED }), await card('WathqCard', 'super'), await card('WathqCard', ['tab_verification'], { canSet: false })];
    const switches = (ui) => ui.buttons('سجل تجاري: متاح').length + ui.buttons('تحويل رقم السجل').length + ui.buttons('فحص المُلّاك').length, fields = (ui) => ui.all((h) => h.type === 'input').length;
    out.verification = vHelp.says('إلزام — الحالي', LOCKED, 'سجل تجاري', 'المهلة الانتقالية') && vHelp.silent('نصيحة\n', 'فعّل وضع السفر', 'حفظ') && vHelp.says('ظاهرة الآن') && !vHelp.buttons('شارة «متجر موثّق»').length && switches(vHelp) + fields(vHelp) === 0
        && wHelp.says('ضبط واثق يحتاج صلاحية «🛠️ البانرات والحملات»', 'مفعّل', 'مطفأ') && wHelp.silent('احفظ المفتاح') && switches(wHelp) + fields(wHelp) === 0;
    out.verificationBoss = vBoss.says('فعّل وضع السفر', 'حفظ', 'ظاهرة الآن', 'مُطفأ', 'نصيحة') && vBoss.buttons('شارة «متجر موثّق»').length === 1 && switches(vBoss) === 1 && vBoss.silent('يحتاج إحدى') && wBoss.says('احفظ المفتاح') && switches(wBoss) === 2 && wBoss.silent('يحتاج صلاحية');
    const page = (who) => see(`${PAGES}/AdminVerification.tsx`, who, { stubs: { ...verify, ...Object.fromEntries(['VerificationPill', 'DupAttemptsCard', 'VerificationReview'].map((n) => [`components/admin/verification/${n}`, mark(n)])),
        'components/admin/verification/VerificationPolicyCard': { VerificationPolicyCard: ({ locked }) => e('i', null, `السياسة:${locked ?? 'مفتوحة'}`) }, 'components/admin/verification/WathqCard': { WathqCard: ({ canSet }) => e('i', null, `واثق:${canSet}`) },
        'repositories/verificationRepository': { verificationRepository: { ...verify['repositories/verificationRepository'].verificationRepository, adminList: async () => ({ ok: true, rows: [] }) } } } });
    out.verificationPage = (await page(['tab_verification'])).says(`السياسة:${LOCKED}`, 'واثق:false') && (await page(['tab_verification', 'tab_launch'])).says('السياسة:مفتوحة', 'واثق:false') && (await page('super')).says('السياسة:مفتوحة', 'واثق:true');

    // ── المدفوعات والضريبة ──
    const pay = (who) => see(`${PAGES}/AdminInvoices.tsx`, who, { stubs: cards('RefundWindowCard'), tables: { direct_pay_enabled: true } });
    const [iBoss, iHelp] = [await pay('super'), await pay(['tab_launch'])];
    out.payments = iHelp.says('الدفع المباشر: مفعّل', 'التغيير هنا للمدير الأعلى وحده.') && iHelp.silent('اضغط للإيقاف') && !iHelp.ready('ميسر') && iHelp.clean() && iBoss.says('اضغط للإيقاف', 'افتحهم خدمة خدمة') && iBoss.ready('ميسر') && iBoss.silent('للمدير الأعلى');
    const tax = (who) => see(`${PAGES}/AdminTax.tsx`, who);
    const [xBoss, xHelp, xMoney] = [await tax('super'), await tax(['tab_launch']), await tax(['tab_launch', 'action_view_finance'])];
    const SUMS = ['لا يلزمك تسجيل حالياً', 'توليد تقرير الإقرار', 'لا توجد مدفوعات مسجلة بعد', 'وللمقارنة السريعة', 'لا توجد مدفوعات بعد', 'الفواتير:'], SAVES = ['محفوظة'];
    out.tax = xHelp.says('تحتاج صلاحية «💰 الأمور المالية»', 'فواتير مشترياتك', 'تغيير النسبة للمدير الأعلى وحده.', 'التغيير هنا للمدير الأعلى وحده.', 'حاسبة الوعاء') && xHelp.silent(...SUMS, ...SAVES) && xHelp.clean() && xHelp.all((h) => h.type === 'fieldset')[0]?.props.disabled === true
        && xMoney.says(...SUMS) && xMoney.silent('تحتاج صلاحية', ...SAVES);
    out.taxBoss = xBoss.says(...SUMS, ...SAVES) && xBoss.silent('تحتاج صلاحية', 'للمدير الأعلى') && xBoss.all((h) => h.type === 'fieldset')[0]?.props.disabled === false;
    // ⑭ المسابقات: الإرسالُ للجميع صلاحيّةٌ وحدها، ومن لا يملكها يُنشئ ويفعّل.
    const contests = (who, status) => see(`${PAGES}/AdminContests.tsx`, who, { tables: { contests: [{ id: 'c1', title: 'مسابقة العيد', status, audience: 'all', notify_inapp: true, announced_at: null, questions: [], social_tasks: [] }] } });
    const activate = async (who) => { const ui = await contests(who, 'draft'); await ui.press('تفعيل'); await ui.settle(20); return ui; };
    const [cHelp, cBoss, cLive, cLiveBoss] = [await activate(['tab_contests']), await activate('super'), await contests(['tab_contests'], 'active'), await contests('super', 'active')];
    await cHelp.press('تعديل');
    out.contests = cHelp.clean() && !cHelp.asked.includes('admin_broadcast_notification') && cHelp.says('إرساله يحتاج صلاحية «📣 الحملات الترويجية»') && !cLive.buttons('إرسال إشعار').length && cLive.buttons('إغلاق').length === 1;
    out.contestsBoss = cBoss.asked.includes('admin_broadcast_notification') && cLiveBoss.buttons('إرسال إشعار').length === 1;

    // ⑮ نافذةُ اشتراك المتجر: لا يُسأل عن الرعاة من لا يديرهم.
    const modal = (who) => see(`${CARDS}/SellerSubscriptionModal.tsx`, who, { as: 'SubscriptionModal', props: { seller: { id: 's1', name: 'خالد', shop: 'متجر الورد', user_type: 'seller', is_suspended: false }, onClose() {}, onSaved() {} } });
    const [mHelp, mBoss] = [await modal(['tab_sellers', 'action_manage_users']), await modal(['tab_sellers', 'action_manage_users', 'action_manage_sponsors'])];
    out.modal = mHelp.clean() && !mHelp.asked.includes('admin_list_sponsors') && mHelp.silent('راعٍ رسمي (إعلان ذهبي)');
    out.modalBoss = mBoss.clean() && mBoss.asked.includes('admin_list_sponsors') && mBoss.says('راعٍ رسمي (إعلان ذهبي)') && mBoss.buttons('تفعيل الراعي الرسمي').length === 1 && mBoss.silent('حالة الرعاية');

    // ⑯ أمس المقارنة: زيارةُ من لا يرى المال ليست «أمس كان صفراً».
    const store = {}, DAY = 86400000, T0 = Date.UTC(2026, 11, 20, 9);
    const visit = async (day, mrr) => {
        const now = T0 + day * DAY;
        const Clock = class extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } };
        const { useKpiSnapshot } = makeLoader({ patched, globals: { Date: Clock, window: { localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } } } })('src/hooks/useKpiSnapshot.ts');
        const ui = mountScreen(() => e('p', null, JSON.stringify(useKpiSnapshot({ bookings_today: 4 + day, new_users_today: 1, mrr, paying_sellers: 1, active_users: 9 }).deltas)), {});
        await ui.settle(6);
        return JSON.parse(ui.text());
    };
    await visit(0, null);
    const [second, third] = [await visit(1, 500), await visit(2, 600)];
    out.baseline = second.mrr.pct === null && second.mrr.yesterday === null && second.bookings.yesterday === 4 && third.mrr.yesterday === 500 && third.mrr.pct === 20;
    return out;
};

const NAMES = {
    reports: '① البلاغات: لا إيقافَ ولا تعليقَ حجزٍ لمن لا يعدّل الحسابات، والجملةُ تسمّي الصلاحية', reportsBoss: '① والمديرُ الأعلى ومن يملكها يريان الأزرارَ كلَّها',
    buyers: '② بطاقةُ المشتري للقراءة: لا حقلَ ولا تعليقَ ولا حفظ', buyersBoss: '② ومن يملكها يعدّل ويعلّق كما كان',
    unread: '③ قائمةٌ لم تُقرأ تقول «تعذّر» ومعها إعادةُ المحاولة، لا «لا يوجد بعد»', read: '③ والقائمةُ التي قُرئت بلا إنذار',
    sponsors: '④ صندوقُ الرعاة وترتيبُهم لمن يملكه وحده', sponsorsBoss: '④ والمديرُ الأعلى يراهما', sponsorsDown: '④ وقائمةُ رعاةٍ لم تُقرأ ليست «لا رعاة»',
    overview: '⑤ الرئيسية: صحّةُ النظام لصاحب «جاهزية الإطلاق»', refunds: '⑤ والاستردادُ العالق لصاحب «الأمور المالية» أو «جاهزية الإطلاق»، كما تأذن دالّتُه',
    launch: '⑥ فحصٌ لا تسمح به الصلاحية: «لم يُفحص»، لا نجح ولا فشل', launchBoss: '⑥ والمديرُ الأعلى تُفحص له كلُّها', launchDown: '⑥ وبحثٌ تعطّل يُقال «فشل»',
    money: '⑦ أرقامُ المال المحجوبة تُسمّى صلاحيتُها، لا «لا دفعات»', moneyBoss: '⑦ والمديرُ الأعلى كما كان',
    analyst: '⑧ المحلّل: لا مسوّدةَ ولا زرَّ إرسالٍ لمن لا يرسل', analystBoss: '⑧ والمديرُ الأعلى يرسل',
    half: '⑨ ونصفُ بحثٍ تعذّر يُقال فوق ما وُجد', launchAny: '⑨ ومن يملك صلاحيّةً تقبلها الدالّةُ يُفحص له',
    palette: '⑨ البحثُ السريع: لا إجراءَ يفتح ما لا يُفتح، ولا بحثَ يُرفض', tools: '⑩ البانرات والحملات: لا زرَّ إلى شاشةٍ مغلقة',
    verification: '⑪ سياسةُ التوثيق وواثق للقراءة لمن لا يضبطهما', verificationBoss: '⑪ ومن يضبطهما كما كان', verificationPage: '⑪ والشاشةُ تعطي كلَّ بطاقةٍ صلاحيتَها',
    contests: '⑭ المسابقات: لا زرَّ إرسالٍ لمن لا يرسل، والتفعيلُ لا ينادي ما يُرفض', contestsBoss: '⑭ ومن يملكها يرسل كما كان',
    modal: '⑮ نافذةُ الاشتراك: لا يُسأل عن الرعاة من لا يديرهم', modalBoss: '⑮ ومن يديرهم يرى حالَ المتجر',
    baseline: '⑯ ومقارنةُ أمس: زيارةُ من لا يرى المال ليست صفراً',
    payments: '⑫ مفاتيحُ الدفع للمدير الأعلى، وغيرُه يرى الحالة', tax: '⑬ الضريبة: لا يُحسب شيءٌ من دفعاتٍ محجوبة، ولا يُحفظ ما يُرفض', taxBoss: '⑬ والمديرُ الأعلى كما كان',
};

(async () => {
    console.log('\nشاشاتُ الإدارة لمساعد المدير');
    check('الخريطةُ قُرئت من الهجرة', NEED.admin_suspend_account?.[0] === 'action_manage_users' && NEED.admin_search_users?.length === 3 && Object.keys(NEED).length > 90, String(Object.keys(NEED).length));
    const got = await cases();
    for (const k of Object.keys(NAMES)) check(NAMES[k], got[k] === true, String(got[k]));
    check('وكلُّ حالةٍ لها اسمُها', Object.keys(got).sort().join() === Object.keys(NAMES).sort().join());

    console.log('\n🔨 كسرات');
    const breakOf = makeBreakOf(check);
    const on = (file, name, from, to, fell) => breakOf(name, read(file), from, to, (s) => cases({ [file]: s }), fell, Object.keys(NAMES).filter((k) => !fell.includes(k)));
    for (const run of [
        on(`${PAGES}/AdminReports.tsx`, 'أزرارُ الإيقاف للجميع (كما كانت)', "const mayManage = hasPermission('action_manage_users');", 'const mayManage = true;', ['reports']),
        on(`${PAGES}/AdminBuyers.tsx`, 'نموذجُ التعديل للجميع (كما كان)', "const canEdit = hasPermission('action_manage_users');", 'const canEdit = true;', ['buyers']),
        on('src/services/adminService.ts', 'البحثُ يبلع الخطأ (كما كان)', "console.error('[adminService.searchUsers]', error);\n            return null;", "console.error('[adminService.searchUsers]', error);\n            return [];", ['unread', 'launchDown', 'palette', 'half']),
        on('src/repositories/sponsorRepository.ts', 'قائمةُ الرعاة تبلع الخطأ (كما كانت)', "console.error('[sponsorRepository.listAll]', error);\n            return null;", "console.error('[sponsorRepository.listAll]', error);\n            return [];", ['sponsorsDown']),
        on(`${PAGES}/AdminSellers.tsx`, 'صندوقُ الرعاة للجميع (كما كان)', '{canSponsor && <SponsorsBox', '{true && <SponsorsBox', ['sponsors']),
        on(`${PAGES}/AdminOverview.tsx`, 'صحّةُ النظام إنذارٌ لمن رُفض (كما كانت)', "{hasPermission('tab_launch') && <SystemHealthCard />}", '<SystemHealthCard />', ['overview']),
        on(`${PAGES}/AdminOperations.tsx`, 'الاستردادُ العالق للجميع (كما كان)', "{(hasPermission('action_view_finance') || hasPermission('tab_launch')) && <StuckRefunds />}", '<StuckRefunds />', ['refunds']),
        on(`${PAGES}/AdminOperations.tsx`, 'والاستردادُ العالق لصاحب المال وحده', " || hasPermission('tab_launch')) && <StuckRefunds />}", ') && <StuckRefunds />}', ['refunds']),
        on(`${PAGES}/AdminContests.tsx`, 'التفعيلُ ينادي ما يُرفض (كما كان)', 'if (!canAnnounce || (!force', 'if ((!force', ['contests']),
        on(`${PAGES}/AdminContests.tsx`, 'زرُّ الإرسال لمن لا يرسل (كما كان)', "{c.status === 'active' && canAnnounce && (", "{c.status === 'active' && (", ['contests']),
        on(`${CARDS}/SellerSubscriptionModal.tsx`, 'الرعاةُ يُسأل عنهم من لا يديرهم (كما كان)', 'if (!canManageSponsors) return;', '', ['modal']),
        on('src/hooks/useKpiSnapshot.ts', 'ما لا يُرى يُحفظ صفراً (كما كان)', 'mrr: stats.mrr ?? null,', 'mrr: stats.mrr ?? 0,', ['baseline']),
        on(`${CARDS}/PreLaunchSuite.tsx`, 'الفحصُ يجري ولو رُفض (كما كان)', 'if (d.needs && ', 'if (false && d.needs && ', ['launch', 'launchAny']),
        on(`${CARDS}/AdvancedAnalytics.tsx`, '«لا دفعات بعد» لمن حُجبت عنه (كما كانت)', "const canMoney = hasPermission('action_view_finance');", 'const canMoney = true;', ['money']),
        on(`${CARDS}/InvestorPack.tsx`, 'لمحةُ الأعمال فارغةٌ لمن رُفض (كما كانت)', "const canMoney = hasPermission('action_view_finance');", 'const canMoney = true;', ['money']),
        on(`${PAGES}/AdminAnalyst.tsx`, 'أزرارُ الإرسال للجميع (كما كانت)', "const canSend = hasPermission('action_manage_campaigns');", 'const canSend = true;', ['analyst']),
        on(`${CARDS}/CommandPalette.tsx`, 'ونصفُ بحثٍ تعذّر لا يُقال (كما كان)', '{q && searchFailed && items.length > 0 && (', '{false && (', ['half']),
        on(`${CARDS}/CommandPalette.tsx`, 'ولا يُبحث للمدير في المشترين', "const mayBuyers = hasPermission('tab_buyers');", 'const mayBuyers = false;', ['half']),
        on(`${CARDS}/CommandPalette.tsx`, 'ويُقال ولو نجح البحث', '{q && searchFailed && items.length > 0 && (', '{q && items.length > 0 && (', ['half']),
        on(`${CARDS}/PreLaunchSuite.tsx`, 'ويُطلب ما لا يلزم', "'tab_sellers', 'tab_admins'],", "'tab_sellers'],", ['launch', 'launchAny']),
        on(`${CARDS}/CommandPalette.tsx`, 'إجراءٌ يكفيه بعضُ ما يلزم', '[c.perm].flat().every(', '[c.perm].flat().some(', ['palette']),
        on(`${PAGES}/AdminTools.tsx`, 'زرٌّ إلى شاشة التجّار للجميع (كما كان)', "right={hasPerm('tab_sellers') && ", 'right={true && ', ['tools']),
        on(`${CARDS}/verification/VerificationPolicyCard.tsx`, 'أوضاعُ السياسة كلُّها لمن لا يضبط', 'MODES.filter(m => canSet || m.id === p.mode)', 'MODES', ['verification']),
        on(`${PAGES}/AdminVerification.tsx`, 'بطاقةُ واثق تُفتح لمن سيُرفض', "canSet={hasPermission('tab_tools')}", 'canSet={canSetPolicy}', ['verificationPage']),
        on(`${PAGES}/AdminInvoices.tsx`, 'مزوّدو الدفع يُضغطون (كما كانوا)', 'disabled={!isSuperAdmin || savingProvider === pid}', 'disabled={savingProvider === pid}', ['payments']),
        on(`${PAGES}/AdminTax.tsx`, 'الإقرارُ يُحسب من دفعاتٍ محجوبة (كما كان)', "const canMoney = hasPermission('action_view_finance');", 'const canMoney = true;', ['tax']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} شاشاتُ مساعد المدير: ${pass} نجح · ${fail} فشل`);
    process.exitCode = fail ? 1 : 0;
})();
