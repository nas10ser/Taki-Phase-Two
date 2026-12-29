#!/usr/bin/env node
/**
 * test-admin-outage.js — خادمٌ لا يجيب ليس «لا شيء» (v17.52)
 *
 * كانت قوائمُ الإدارة تقرأ التعذّرَ فراغاً: «لا توجد بلاغات حالياً» و«المنصّةُ نظيفة» و«لا شيء ينتظرك الآن» والخادمُ متوقّف.
 * وبطاقاتُ الإعدادات تعرض الافتراضَ وتحفظه فوق المحفوظ. الآن: الشاشةُ تقول ما تعذّر ومعها إعادةُ المحاولة، والمحاولةُ تعمل.
 *
 * الشاشاتُ نفسُها بخدماتها الحقيقيّة فوق خادمٍ بديل (`lib/adminScreen.js`).
 */
process.exitCode = 1;
const { read } = require('./lib/realModules');
const { open, cards, mark } = require('./lib/adminScreen');
const { makeBreakOf } = require('./lib/breakOf');

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };

const PAGES = 'src/pages/admin', RETRY = 'إعادة المحاولة';
const REPORTS = { stubs: { ...cards('ComplaintSlaCard'), 'components/admin/useHideDeal': { __esModule: true, default: () => () => {} } } };
/** بطاقاتُ التحليلات الأخرى بأسمائها وحدها: لكلٍّ منها خادمُها وسؤالُها. */
const PANELS = { stubs: cards(...[...read(`${PAGES}/AdminAnalytics.tsx`).matchAll(/from '\.\.\/\.\.\/components\/admin\/([A-Za-z]+)'/g)].map((m) => m[1]).filter((n) => !['ui', 'ExportButton'].includes(n))) };
const SELLERS = { stubs: cards('StoreNameRequests', 'PackagePricingPanel', 'SubscriptionModeCard', 'SubscriptionPayCard', 'SponsorLayoutPanel', 'SellerSubscriptionModal') };

const THREADS = [['101', 'سالم'], ['102', 'نورة']].map(([barcode, buyer_name], i) => ({ barcode, deal_id: 'd1', buyer_id: `b${i}`, buyer_name, buyer_phone: '', store_id: 's1', store_name: 'متجر الورد', message_count: 1, last_body: 'مرحباً', last_at: '2026-01-02T00:00:00Z' }));
const SAID = (barcode, body) => [{ id: `m${barcode}`, barcode, sender_id: 'b0', sender_role: 'buyer', sender_name: 'مشترٍ', body, created_at: '2026-01-02T00:00:00Z', read_at: null }];
const TALK = { answers: { admin_list_message_threads: THREADS, admin_get_thread_messages: ({ p_barcode: b }) => SAID(b, 'هل المقاس متوفّر') } };
const DRAWS = { tables: { contests: [{ id: 'c1', title: 'سحبُ العيد', description: '', prize: 'جائزة', status: 'active', audience: 'all', questions: [], created_at: '2026-01-02T00:00:00Z' }] } };
/** بطاقتان تحفظان الإعدادَ كلَّه بضغطةٍ واحدة: ما لم يُقرأ لا يُعرض ولا يُكتب. */
const ENTRANT = [{ id: 'e1', contest_id: 'c1', name: 'هند', phone: '', qualified: true, is_winner: false, answers: [], score: 1, max_score: 1, created_at: '2026-01-02T00:00:00Z' }];
const PAY = { stubs: cards('RefundWindowCard'), tables: { enabled_pay_providers: { moyasar: true, paytabs: true }, direct_pay_enabled: true } };
const LAYOUT = 'src/components/admin/SponsorLayoutPanel.tsx', ORDERED = { tables: { sponsor_layout: { every_n: 7, lead: false, tier_order: ['star', 'ad', 'sponsor', 'none'], rotation: 'fixed', store_order: ['s9'] } } };
const COMPLAINT = { id: 'k1', user_id: 'u1', user_name: 'سالم', category: 'other', subject: 'تأخّر الردّ', body: 'x', status: 'open', created_at: '2026-01-02T00:00:00Z', attachments: [] };
const TOOLS = { stubs: { ...cards('CampaignModal', 'BannerModal', 'ImageOptimizer', 'StockLinkSwitch', 'BookingHoldsCard', 'CapacityCard'), 'components/BannerImageEditor': mark('BannerImageEditor'), 'sw-cleanup': { applySwUpdate() {} } }, tables: { season_event_dates: { dates: { ramadan: '2027-02-10' }, notified: ['ramadan:2027-02-10:30'] } } };
const written = (ui, key) => ui.wrote.filter((w) => w.table === 'platform_settings' && w.row.key === key).map((w) => w.row.value);

/** لكلّ حالةٍ: ما يتعطّل ⇒ ما يُقال، وما لا يُقال. */
const CASES = {
    reports: { says: 'قائمةُ البلاغات', run: async (see) => { const ui = await see('AdminReports', ['admin_list_reports'], REPORTS); return ui.says('تعذّر تحميل القائمة.', RETRY) && ui.silent('لا توجد بلاغات'); } },
    complaints: { says: 'وقائمةُ الشكاوى', run: async (see) => { const ui = await see('AdminReports', ['admin_list_complaints'], REPORTS); await ui.press('شكاوى للإدارة'); await ui.settle(40); return ui.says('تعذّر تحميل القائمة.') && ui.silent('لا توجد شكاوى'); } },
    warned: { says: 'وحساباتُ الإنذارات: ولا أصفارَ فوقها', run: async (see) => { const ui = await see('AdminReports', ['admin_list_warned_users'], REPORTS); await ui.press('إنذارات المسؤولين'); await ui.settle(40); return ui.says('تعذّر تحميل القائمة.') && ui.silent('حسابات عليها إنذارات', 'إجمالي الإنذارات الصادرة'); } },
    suspended: { says: 'والحساباتُ الموقوفة', run: async (see) => { const ui = await see('AdminReports', ['admin_suspended_accounts'], REPORTS); await ui.press('حسابات أوقفتها الإدارة'); await ui.settle(40); return ui.says('تعذّر تحميل القائمة.') && ui.silent('لا حساب موقوف الآن', 'حسابات موقوفة الآن'); } },
    details: { says: 'وتفاصيلُ إنذارات حسابٍ: لا تبقى «جارٍ التحميل» أبداً', run: async (see) => { const ui = await see('AdminReports', ['admin_user_warnings'], REPORTS); await ui.press('إنذارات المسؤولين'); await ui.settle(40); await ui.press('اقرأ الإنذارات والرسائل'); await ui.settle(40); return ui.says('تعذّر تحميل تفاصيل الإنذارات.', RETRY) && ui.silent('لا تفاصيل محفوظة'); } },
    late: { says: 'وجوابٌ متأخّرٌ لقسمٍ تُرك لا يُكتب على الذي فُتح بعده', run: async (see) => { const ui = await see('AdminReports', ['admin_list_reports'], { ...REPORTS, slow: { admin_list_reports: 120 } }); await ui.press('إنذارات المسؤولين'); await ui.settle(40); const now = ui.has('فهد') && ui.silent('تعذّر'); await new Promise((r) => setTimeout(r, 150)); await ui.settle(); return now && ui.has('فهد') && ui.silent('تعذّر'); } },
    moderation: { says: 'المخالفاتُ المرصودة', run: async (see) => { const ui = await see('AdminModeration', ['admin_moderation_flags']); return ui.says('تعذّر تحميل المخالفات والإعدادات.', RETRY) && ui.silent('لا مخالفات مرصودة', 'مخالفات مفتوحة'); } },
    settings: { says: 'وإعدادٌ لم يُقرأ لا يُعرض افتراضُه للحفظ', run: async (see) => { const ui = await see('AdminModeration', ['platform_settings']); return ui.says('تعذّر تحميل المخالفات والإعدادات.') && !ui.buttons('حفظ').length && (await see('AdminModeration', [])).buttons('حفظ').length > 0; } },
    numbers: { says: 'أرقامُ الرئيسية', run: async (see) => { const ui = await see('AdminOverview', ['get_live_stats']); return ui.says('تعذّر تحميل الأرقام.', RETRY, 'تعذّر التحديث') && ui.silent('مستخدم نشط'); } },
    activity: { says: 'ونشاطُها', run: async (see) => { const ui = await see('AdminOverview', ['get_recent_activity']); return ui.says('تعذّر تحميل النشاط.', 'تعذّر التحديث', 'مستخدم نشط') && ui.silent('لا نشاط بعد', 'مباشر'); } },
    queue: { says: 'وما ينتظر قرارَ المدير', run: async (see) => { const [a, b] = [await see('AdminOverview', ['admin_list_reports']), await see('AdminOverview', ['admin_list_complaints'])]; return [a, b].every((ui) => ui.says('تعذّر الفحص') && ui.silent('لا شيء ينتظرك الآن', 'جارٍ الفحص')); } },
    curve: { says: 'منحنى الحجوزات', run: async (see) => { const ui = await see('AdminAnalytics', ['get_bookings_timeline'], PANELS); return ui.says('تعذّر تحميل المنحنى.', RETRY) && ui.silent('حجز في هذه الفترة'); } },
    log: { says: 'وسجلُّ تعديلات المسؤولين', run: async (see) => { const ui = await see('AdminAnalytics', ['get_recent_activity'], PANELS); return ui.says('تعذّر تحميل السجلّ.', RETRY) && ui.silent('لا تعديلات من المسؤولين'); } },
    bulk: { says: 'والباقةُ لعدّة متاجر', run: async (see) => { const ui = await see('AdminSellers', ['admin_search_users'], SELLERS); return ui.text().split('تعذّر تحميل قائمة المتاجر.').length === 3 && ui.silent('لا متجر بهذا البحث'); } },
    sponsor: { says: 'ورعايةُ متجرٍ لم تُقرأ: لا مفتاحَ يكتب الافتراضَ فوقها', run: async (see) => {
        const modal = (down, more = {}) => see('src/components/admin/SellerSubscriptionModal.tsx', down, { as: 'SubscriptionModal', props: { seller: { id: 's1', name: 'خالد', shop: 'متجر الورد', user_type: 'seller' }, onClose() {}, onSaved() {} }, ...more });
        const SWITCH = 'تفعيل الراعي الرسمي', [off, slow, on] = [await modal(['admin_list_sponsors']), await modal([], { slow: { admin_list_sponsors: 80 } }), await modal([])];
        const early = slow.has('جارٍ التحميل') && !slow.buttons(SWITCH).length;
        return off.says('تعذّر تحميل حالة الرعاية.', RETRY) && !off.buttons(SWITCH).length && early && on.buttons(SWITCH).length === 1 && on.silent('حالة الرعاية', 'جارٍ التحميل');
    } },
    after: { says: 'وحفظٌ تأخّر جوابُه يُعيد قراءةَ القسم المفتوح، لا الذي ضُغط فيه', run: async (see) => {
        const ui = await see('AdminReports', [], { ...REPORTS, slow: { admin_set_report_status: 40, admin_list_complaints: 90 }, answers: { admin_set_report_status: { success: true }, admin_list_complaints: [COMPLAINT] } });
        ui.buttons('تحت المراجعة').pop().props.onClick(); await ui.press('شكاوى للإدارة'); await new Promise((r) => setTimeout(r, 260)); await ui.settle(20);
        return ui.asked.includes('admin_set_report_status') && ui.has('تأخّر الردّ') && ui.silent('لا توجد شكاوى');
    } },
    threads: { says: 'المحادثات: تعذّرُها يُقال، ومعه الإعادة', run: async (see) => { const down = ['admin_list_message_threads']; const ui = await see('AdminMessages', down, TALK); if (!ui.has('تعذّر تحميل المحادثات.') || ui.has('لا محادثات بعد')) return false; down.length = 0; await ui.press(RETRY); await ui.settle(40); return ui.has('سالم') && ui.silent('تعذّر'); } },
    poll: { says: 'وتحديثٌ دوريٌّ تعذّر يُبقي ما وصل ويقول ذلك', run: async (see) => { const down = []; const ui = await see('AdminMessages', down, TALK); const before = ui.has('سالم') && ui.silent('تعذّر'); down.push('admin_list_message_threads'); await ui.tick(); return before && ui.says('سالم', 'تعذّر تحديث المحادثات، والمعروضُ آخرُ ما وصل.'); } },
    search: { says: 'وجوابُ بحثٍ تُرك لا يُكتب فوق ما بعده', run: async (see) => {
        const held = []; const ui = await see('AdminMessages', [], { ...TALK, answers: { ...TALK.answers, admin_list_message_threads: ({ p_search: q }) => (q === 'سا' ? new Promise((r) => { held.push(() => r([THREADS[0]])); }) : q === 'نو' ? [THREADS[1]] : THREADS) } });
        const field = () => ui.all((h) => h.type === 'input')[0];
        ui.type(field(), 'سا'); await ui.settle(20); ui.type(field(), 'نو'); await ui.settle(40);
        const now = held.length === 1 && ui.has('نورة') && ui.silent('سالم'); held.forEach((f) => f()); await ui.settle(40);
        return now && ui.has('نورة') && ui.silent('سالم');
    } },
    talk: { says: 'ورسائلُ محادثةٍ تعذّرت: لا يُقال «لا رسائل»', run: async (see) => { const down = ['admin_get_thread_messages']; const ui = await see('AdminMessages', down, TALK); await ui.press('سالم'); await ui.settle(40); if (!ui.has('تعذّر تحميل رسائل هذه المحادثة.') || ui.has('لا رسائل في هذه المحادثة')) return false; down.length = 0; await ui.press(RETRY); await ui.settle(40); return ui.has('هل المقاس متوفّر') && ui.silent('تعذّر'); } },
    other: { says: 'ورسائلُ محادثةٍ تُركت لا تظهر تحت اسم غيرها', run: async (see) => {
        const held = []; const ui = await see('AdminMessages', [], { ...TALK, answers: { ...TALK.answers, admin_get_thread_messages: ({ p_barcode: b }) => (b === '101' ? new Promise((r) => { held.push(() => r(SAID('101', 'هل المقاس متوفّر'))); }) : SAID('102', 'متى الاستلام')) } });
        await ui.press('سالم'); await ui.press('نورة'); await ui.settle(40);
        const now = held.length === 1 && ui.has('متى الاستلام'); held.forEach((f) => f()); await ui.settle(40);
        return now && ui.has('متى الاستلام') && ui.silent('هل المقاس متوفّر');
    } },
    keep: { says: 'ورسالةٌ جديدةٌ تعذّر جلبُها تُبقي ما وصل', run: async (see) => { const down = []; const ui = await see('AdminMessages', down, TALK); await ui.press('سالم'); await ui.settle(40); const before = ui.has('هل المقاس متوفّر') && ui.silent('تعذّر'); down.push('admin_get_thread_messages'); await ui.hear('booking_messages', { new: { barcode: '101' } }); return before && ui.says('هل المقاس متوفّر', 'تعذّر تحميل رسائل هذه المحادثة.'); } },
    moved: { says: 'ومحادثةٌ تعذّرت لا تُعرض تحتها رسائلُ التي قبلها', run: async (see) => { const down = []; const ui = await see('AdminMessages', down, TALK); await ui.press('سالم'); await ui.settle(40); const before = ui.has('هل المقاس متوفّر'); down.push('admin_get_thread_messages'); await ui.press('نورة'); await ui.settle(40); return before && ui.has('تعذّر تحميل رسائل هذه المحادثة.') && ui.silent('هل المقاس متوفّر'); } },
    sought: { says: 'وبحثٌ تعذّر لا تبقى تحته قائمةُ ما قبله', run: async (see) => { const down = []; const ui = await see('AdminMessages', down, TALK); const before = ui.says('سالم', 'نورة'); down.push('admin_list_message_threads'); ui.type(ui.all((h) => h.type === 'input')[0], 'نو'); await ui.settle(40); return before && ui.has('تعذّر تحميل المحادثات.') && ui.silent('سالم', 'نورة'); } },
    providers: { says: 'مفاتيحُ مزوّدي الدفع: ما لم يُقرأ لا يُعرض «موقوفاً» ولا يُكتب فوق المحفوظ', run: async (see) => {
        const down = ['enabled_pay_providers']; const ui = await see('AdminInvoices', down, PAY);
        if (!ui.has('تعذّرت قراءة مفاتيح المزودين.') || ui.buttons('Checkout.com').length || ui.wrote.length) return false;
        down.length = 0; await ui.press(RETRY); await ui.settle(40); if (ui.buttons('Checkout.com').length !== 1 || ui.has('تعذّر')) return false;
        await ui.press('Checkout.com'); await ui.settle(40); const [v, ...more] = written(ui, 'enabled_pay_providers');
        return !more.length && v?.checkout === true && v.moyasar === true && v.paytabs === true && v.tap === false;
    } },
    direct: { says: 'والدفعُ المباشر: حالةٌ لم تُقرأ لا تُبدَّل، والزرُّ يُعيد القراءة', run: async (see) => {
        const down = ['direct_pay_enabled'], LOST = 'تعذّرت قراءة حالة الدفع المباشر'; const ui = await see('AdminInvoices', down, PAY); if (!ui.has(LOST)) return false;
        await ui.press(LOST); await ui.settle(40); if (ui.wrote.length || !ui.has(LOST)) return false;
        down.length = 0; await ui.press(LOST); await ui.settle(40); return ui.has('الدفع المباشر: مفعّل') && ui.wrote.length === 0;
    } },
    gates: { says: 'وبوّاباتُ التجّار: لا يُقال «لم يربط أحد»', run: async (see) => { const NONE = 'لا يوجد تجار ربطوا بواباتهم بعد', down = ['admin_list_gateways']; const ui = await see('AdminInvoices', down, PAY); if (!ui.has('تعذّر تحميل بوّابات التجّار.') || ui.has(NONE)) return false; down.length = 0; await ui.press(RETRY); await ui.settle(40); return ui.has(NONE) && ui.silent('تعذّر'); } },
    totals: { says: 'ومجموعُ العمليّات: لا أصفارَ لما لم يُحسب', run: async (see) => {
        const at = async (down) => { const ui = await see('AdminInvoices', down, { ...PAY, answers: { admin_payment_log_stats: { count: 7, total: 350, vat_total: 0 } } }); return ['عدد العمليات', 'مالٌ انتقل للتجّار'].map((label) => ui.text().split(label)[1].trim().split('\n')[0]).join(' '); };
        return await at(['admin_payment_log_stats']) === '— —' && await at([]) === '7 350 ر.س';
    } },
    layout: { says: 'ونمطُ ظهور الرعاة: لا يُفتح على الافتراض، ويُحفظ على ما قُرئ', run: async (see) => {
        const down = ['sponsor_layout']; const ui = await see(LAYOUT, down, ORDERED); await ui.press('ترتيب ظهور الرعاة'); await ui.settle(40);
        if (!ui.has('تعذّرت قراءة النمط المحفوظ.') || ui.has('معاينة النمط') || ui.wrote.length) return false;
        down.length = 0; await ui.press(RETRY); await ui.settle(40); if (!ui.has('معاينة النمط') || ui.has('تعذّرت')) return false;
        await ui.press('8'); await ui.settle(40); const [v, ...more] = written(ui, 'sponsor_layout');
        return !more.length && v?.every_n === 8 && v.lead === false && v.store_order.join() === 's9' && v.tier_order[0] === 'star';
    } },
    dates: { says: 'وتواريخُ المواسم: ما أُرسل تذكيرُه لا يُنسى إن تعذّرت قراءتُه لحظةَ الحفظ', run: async (see) => {
        const SAVE = 'حفظ تواريخ التذكير', down = []; const ui = await see('AdminTools', down, TOOLS); if (ui.buttons(SAVE).length !== 1 || ui.has('تعذّر')) return false;
        down.push('season_event_dates'); await ui.press(SAVE); await ui.settle(40); if (written(ui, 'season_event_dates').length || !ui.told.some((x) => x.includes('فلم تُحفظ التواريخ'))) return false;
        down.length = 0; await ui.press(SAVE); await ui.settle(40); const [v, ...more] = written(ui, 'season_event_dates');
        return !more.length && v?.dates.ramadan === '2027-02-10' && v.notified.join() === 'ramadan:2027-02-10:30';
    } },
    names: { says: 'وطلباتُ تغيير اسم المتجر: لا تختفي بصمت', run: async (see) => { const down = ['admin_list_store_name_requests'], NAMES = { answers: { admin_list_store_name_requests: { rows: [{ id: 'n1', wanted_name: 'ورد الشمال', current_name: 'متجر الورد' }] } } }; const ui = await see('src/components/admin/StoreNameRequests.tsx', down, NAMES); if (!ui.has('تعذّر تحميل طلبات تغيير اسم المتجر.')) return false; down.length = 0; await ui.press(RETRY); await ui.settle(40); return ui.has('ورد الشمال') && ui.silent('تعذّر'); } },
    stock: { says: 'وبطاقةُ ربط المخزون: لا يُقال «مخفيّة» عمّا لم يُقرأ', run: async (see) => { const at = (down) => see('src/components/admin/StockLinkSwitch.tsx', down, { tables: { stock_link_enabled: true } }); const [off, on] = [await at(['stock_link_enabled']), await at([])]; return off.has('تعذّرت قراءة حالتها') && off.silent('مخفيّةٌ عن التجّار', 'ظاهرةٌ للتجّار') && on.has('ظاهرةٌ للتجّار') && on.silent('تعذّرت'); } },
    ledger: { says: 'وسجلُّ المدفوعات: تعذّرُه يُقال وحده، وما أجاب معه يُعرض', run: async (see) => {
        const down = ['admin_payment_log'], NONE = 'لا توجد عمليات دفع بعد'; const ui = await see('AdminInvoices', down, { ...PAY, answers: { admin_list_gateways: [{ merchant_id: 's1', store_name: 'متجر الورد', provider: 'moyasar', enabled: true, disabled_by_admin: false }] } });
        if (!ui.says('تعذّر تحميل السجل.', 'متجر الورد') || ui.has(NONE) || ui.buttons('Checkout.com').length !== 1) return false;
        down.length = 0; await ui.press(RETRY); await ui.settle(40); return ui.has(NONE) && ui.silent('تعذّر');
    } },
    entrants: { says: 'ومشاركاتُ مسابقةٍ لم تُقرأ: لا يُقال «لا مشاركات بعد» ولا يُسحب منها', run: async (see) => {
        const down = ['contest_entries'], NONE = 'لا مشاركات بعد'; const ui = await see('AdminContests', down, { tables: { ...DRAWS.tables, contest_entries: ENTRANT } });
        await ui.press('المشاركات والسحب'); await ui.settle(40); if (!ui.has('تعذّر تحميل المشاركات.') || ui.has(NONE)) return false;
        down.length = 0; await ui.press(RETRY); await ui.settle(40); return ui.has('هند') && ui.silent('تعذّر');
    } },
    counted: { says: 'وعددُ المشاركين: شرطةٌ لا صفر', run: async (see) => { const at = (down) => see('AdminContests', down, { ...DRAWS, answers: { contest_counts: { total: 3, qualified: 2 } } }); const [off, on] = [await at(['contest_counts']), await at([])]; return off.says('👥 — مشارك', '✅ — مؤهّل') && on.says('👥 3 مشارك', '✅ 2 مؤهّل'); } },
    typed: { says: 'وبحثُ المشترين والتجّار: جوابٌ أقدمُ لا يُكتب فوق الأحدث', run: async (see) => {
        const all = [];
        for (const [page, more] of [['AdminBuyers', {}], ['AdminSellers', SELLERS]]) {
            const held = [], who = (name) => [{ id: name, name, shop: name, phone: '', user_type: page === 'AdminBuyers' ? 'buyer' : 'seller', created_at: '2026-01-02T00:00:00Z' }];
            const ui = await see(page, [], { ...more, answers: { admin_search_users: ({ p_query: q }) => (q === 'سا' ? new Promise((r) => { held.push(() => r(who('سامر'))); }) : who(q === 'نو' ? 'نورة' : 'فهد')) } }), field = () => ui.all((h) => h.type === 'input' && /بحث|ابحث/.test(h.props.placeholder || '')).pop();
            const search = async (q) => { ui.type(field(), q); await ui.settle(10); await new Promise((r) => setTimeout(r, 330)); await ui.settle(40); };
            await search('سا'); await search('نو');
            const now = held.length > 0 && ui.has('نورة') && ui.silent('سامر'); held.forEach((f) => f()); await ui.settle(40); all.push(now && ui.has('نورة') && ui.silent('سامر'));
        }
        return all.every(Boolean);
    } },
    replied: { says: 'وردٌّ على شكوى تأخّر جوابُه لا يُفرغ القسمَ الذي فُتح بعده', run: async (see) => {
        const ui = await see('AdminReports', [], { ...REPORTS, slow: { admin_complaint_reply: 40, admin_suspended_accounts: 90 }, answers: { admin_complaint_reply: { ok: true, success: true }, admin_list_complaints: [COMPLAINT] } });
        await ui.press('شكاوى للإدارة'); await ui.settle(40); ui.buttons('المشتكي').pop().props.onClick({}); await ui.settle(15); ui.type(ui.all((h) => h.type === 'textarea').pop(), 'وصلتنا شكواك'); await ui.settle(10);
        ui.all((h) => h.type === 'button' && /أرسل|إرسال/.test(ui.words(h))).pop().props.onClick({}); await ui.press('حسابات أوقفتها الإدارة'); await new Promise((r) => setTimeout(r, 260)); await ui.settle(20);
        return ui.asked.includes('admin_complaint_reply') && ui.has('ماجد') && ui.silent('لا حساب موقوف');
    } },
    undone: { says: 'وحذفُ رسالةٍ رُفض: تعود إلى محادثتها، ولا تُكتب في التي فُتحت بعدها', run: async (see) => {
        const at = async (leave) => {
            const ui = await see('AdminMessages', ['admin_delete_message'], { ...TALK, slow: { admin_delete_message: 40 }, answers: { ...TALK.answers, admin_get_thread_messages: ({ p_barcode: b }) => (b === '101' ? SAID('101', 'هل المقاس متوفّر') : SAID('102', 'متى الاستلام')) } });
            await ui.press('سالم'); await ui.settle(40); ui.buttons('حذف').pop().props.onClick(); await ui.settle(10); const gone = ui.silent('هل المقاس متوفّر'); if (leave) { await ui.press('نورة'); await ui.settle(20); }
            await new Promise((r) => setTimeout(r, 80)); await ui.settle(20); return [ui, gone && ui.told.some((x) => x.startsWith('❌'))];
        };
        const [[left, a], [stay, b]] = [await at(true), await at(false)]; return a && b && left.has('متى الاستلام') && left.silent('هل المقاس متوفّر') && stay.has('هل المقاس متوفّر');
    } },
    switched: { says: 'ومفتاحُ مزوّدٍ حُفظ أثناء تحديثٍ بدأ قبله: يبقى كما حُفظ، والحفظُ بعده لا يمحو ما فُتح من جهازٍ آخر', run: async (see) => {
        const stored = { moyasar: true }, held = [], down = [], KEY = 'enabled_pay_providers'; let hold = false;
        const ui = await see('AdminInvoices', down, { ...PAY, tables: { ...PAY.tables, [KEY]: stored }, answers: { admin_payment_log: () => (hold ? new Promise((r) => { held.push(() => r([])); }) : []) } });
        const open = (name) => ui.buttons(name)[0].props.style.border.includes('#059669'), press = async (name) => { await ui.press(name); await ui.settle(40); return written(ui, KEY).pop(); };
        if (open('Checkout.com') || !open('ميسر')) return false;
        hold = true; ui.all((h) => h.type === 'select').pop().props.onChange({ target: { value: 'failed' } }); await ui.settle(10); if (held.length !== 1) return false;
        await press('Checkout.com'); stored.checkout = true; held[0](); await ui.settle(40); if (!open('Checkout.com')) return false;
        stored.payfort = true; const next = await press('هايبر باي'); if (!(next.checkout && next.payfort && next.hyperpay && next.moyasar) || !open('بيفورت')) return false;
        down.push(KEY); const before = ui.wrote.length; await press('بيتابس'); return ui.wrote.length === before && ui.told.some((x) => x.includes('فلم يتغيّر شيء'));
    } },
    filtered: { says: 'وسجلُّ المدفوعات: جوابُ مرشِّحٍ تُرك لا يُكتب تحت الذي بعده، ولا «المزيدُ» منه', run: async (see) => {
        const row = (id, name) => ({ id, booking_barcode: `10${id}`, merchant_id: 's1', merchant_name: name, buyer_id: 'b1', buyer_name: 'هند', amount: 10, vat_amount: 0, provider: 'moyasar', payment_ref: `r${id}`, status: 'paid', created_at: '2026-01-02T00:00:00Z' }), full = Array.from({ length: 50 }, (_, i) => row(i + 1, 'متجر الورد'));
        const all = [];
        for (const more of [false, true]) {
            const held = [], ui = await see('AdminInvoices', [], { ...PAY, answers: { admin_payment_log: ({ p_status: s, p_before_id: from }) => (s === 'paid' ? [row(90, 'متجر البحر')] : (more ? from : s === 'failed') ? new Promise((r) => { held.push(() => r([row(80, 'متجر قديم')])); }) : full) } });
            const pick = (value) => ui.all((h) => h.type === 'select').pop().props.onChange({ target: { value } });
            if (more) await ui.press('تحميل 50 عملية إضافية'); else pick('failed'); await ui.settle(10); pick('paid'); await ui.settle(40);
            const now = held.length === 1 && ui.has('متجر البحر'); held.forEach((f) => f()); await ui.settle(40); all.push(now && ui.has('متجر البحر') && ui.silent('متجر قديم'));
        }
        return all.every(Boolean);
    } },
    lost: { says: 'ومسابقةٌ لم تُقرأ هي نفسُها: يُقال ذلك، والسحبُ يقول لماذا لا يبدأ', run: async (see) => {
        const down = []; const ui = await see('AdminContests', down, { tables: { ...DRAWS.tables, contest_entries: ENTRANT } }); down.push('contests');
        await ui.press('المشاركات والسحب'); await ui.settle(40); if (!ui.says('تعذّر تحميل المسابقة.', 'هند')) return false;
        await ui.press('اسحب الآن'); await ui.settle(20); if (!ui.told.some((x) => x.startsWith('تعذّر تحميل المسابقة.'))) return false;
        down.length = 0; await ui.press(RETRY); await ui.settle(40); return ui.has('هند') && ui.silent('تعذّر');
    } },
    draws: { says: 'والمسابقاتُ عند المدير', run: async (see) => { const down = ['contests']; const ui = await see('AdminContests', down, DRAWS); if (!ui.has('تعذّر تحميل المسابقات.') || ui.has('لا توجد مسابقات بعد')) return false; down.length = 0; await ui.press(RETRY); await ui.settle(40); return ui.has('سحبُ العيد') && ui.silent('تعذّر'); } },
    visitor: { says: 'وعند الزائر بلغته', run: async (see) => {
        const all = [];
        for (const [language, lost, none, again] of [['ar', 'تعذّر تحميل المسابقات.', 'لا توجد مسابقات متاحة', RETRY], ['en', 'The contests could not be loaded.', 'No contests available', 'Try again']]) {
            const down = ['contests']; const ui = await see('src/pages/Contests.tsx', down, { ...DRAWS, language }); if (!ui.has(lost) || ui.has(none)) return false;
            down.length = 0; await ui.press(again); await ui.settle(40); all.push(ui.has('سحبُ العيد') && !ui.has(lost));
            const empty = await see('src/pages/Contests.tsx', [], { language, tables: { contests: [] } }); all.push(empty.has(none) && !empty.has(lost));
        }
        return all.every(Boolean);
    } },
    fine: { says: 'وخادمٌ يجيب: لا «تعذّر» في شاشةٍ منها', run: async (see) => { const all = []; for (const [f, more] of [['AdminReports', REPORTS], ['AdminModeration', {}], ['AdminOverview', {}], ['AdminAnalytics', PANELS], ['AdminSellers', SELLERS], ['AdminMessages', TALK], ['AdminContests', DRAWS], ['AdminInvoices', PAY]]) all.push((await see(f, [], more)).silent('تعذّر')); return all.every(Boolean); } },
    again: { says: 'وإعادةُ المحاولة تسأل ثانيةً وتعرض ما وصل', run: async (see) => { const down = ['admin_list_reports']; const ui = await see('AdminReports', down, REPORTS); if (!ui.has('تعذّر تحميل القائمة.')) return false; down.length = 0; await ui.press(RETRY); await ui.settle(40); return ui.has('متجر الورد') && ui.silent('تعذّر'); } },
};
const cases = (keys) => async (patched = {}) => {
    const see = (page, down, more = {}) => open(page.includes('/') ? page : `${PAGES}/${page}.tsx`, 'super', { ...more, down, patched });
    const out = {};
    for (const k of keys) out[k] = await CASES[k].run(see);
    return out;
};

(async () => {
    console.log('\nشاشاتُ الإدارة وخادمٌ لا يجيب');
    const KEYS = Object.keys(CASES), got = await cases(KEYS)();
    for (const k of KEYS) check(CASES[k].says, got[k] === true, String(got[k]));

    console.log('\n🔨 كسرات');
    const breakOf = makeBreakOf(check), seen = new Set();
    const on = (file, name, from, to, fell, kept = []) => { fell.forEach((k) => seen.add(k)); return breakOf(name, read(file), from, to, (s) => cases([...fell, ...kept])({ [file]: s }), fell, kept); };
    const TALKS = 'src/repositories/adminMessageRepository.ts', SERVICE = 'src/services/adminService.ts', back = (fn) => [`console.error('[adminService.${fn}]', error);\n            return null;`, `console.error('[adminService.${fn}]', error);\n            return [];`];
    const line = (fn) => [`console.error('[adminService.${fn}]', error); return null; }`, `console.error('[adminService.${fn}]', error); return []; }`];
    for (const run of [
        on(SERVICE, 'البلاغاتُ تبلع الخطأ (كما كانت)', ...back('listReports'), ['reports', 'queue', 'again'], ['complaints', 'fine']),
        on(SERVICE, 'والشكاوى', ...back('listComplaints'), ['complaints', 'queue'], ['reports']),
        on(SERVICE, 'والحساباتُ المنذَرة', ...line('listWarnedUsers'), ['warned'], ['reports']),
        on(SERVICE, 'وتفاصيلُ الإنذارات', ...line('getUserWarnings'), ['details'], ['warned']),
        on(SERVICE, 'والنشاط', ...back('getRecentActivity'), ['activity', 'log'], ['numbers', 'curve']),
        on(SERVICE, 'والمنحنى', ...back('getBookingsTimeline'), ['curve'], ['log']),
        on(TALKS, 'والمحادثاتُ تبلع الخطأ (كما كانت)', "listThreads]', error);\n            return null;", "listThreads]', error);\n            return [];", ['threads', 'poll'], ['talk', 'search']),
        on(TALKS, 'ورسائلُها', "getMessages]', error);\n            return null;", "getMessages]', error);\n            return [];", ['talk'], ['threads', 'other']),
        on(`${PAGES}/AdminMessages.tsx`, 'وجوابُ بحثٍ تُرك يُكتب', '        if (asked.current.search !== search) return;\n', '', ['search'], ['threads', 'poll']),
        on(`${PAGES}/AdminMessages.tsx`, 'ورسائلُ محادثةٍ تُركت تُكتب', '        if (asked.current.barcode !== t.barcode) return;\n', '', ['other'], ['talk']),
        on(`${PAGES}/AdminMessages.tsx`, 'والتعذّرُ يمحو ما وصل', 'if (list) setThreads(list);', 'setThreads(list ?? []);', ['poll'], ['threads']),
        on(`${PAGES}/AdminMessages.tsx`, 'ورسالةٌ تعذّرت تمحو المحادثة', 'if (msgs) setMessages(msgs);', 'setMessages(msgs ?? []);', ['keep'], ['talk', 'moved']),
        on(`${PAGES}/AdminMessages.tsx`, 'ورسائلُ السابقة تبقى', 'setLoadingMsgs(true); setMessages([]); }', 'setLoadingMsgs(true); }', ['moved'], ['keep', 'talk']),
        on(`${PAGES}/AdminMessages.tsx`, 'وقائمةُ البحث السابق تبقى', '        setThreads([]);\n        loadThreads();', '        loadThreads();', ['sought'], ['threads', 'search']),
        on(`${PAGES}/AdminInvoices.tsx`, 'المزوّدون بلا سؤالٍ عن الخطأ (كما كانوا)', 'if (error) return null;\n    const saved', 'const saved', ['providers'], ['direct', 'fine']),
        on(`${PAGES}/AdminInvoices.tsx`, 'والدفعُ المباشر', 'setDirectPayOn(dpErr ? null : ', 'setDirectPayOn(', ['direct'], ['providers', 'fine']),
        on(`${PAGES}/AdminInvoices.tsx`, 'وحالتُه تُبدَّل ولم تُقرأ (كما كانت)', 'if (directPayOn === null) { refresh(); return; }', '', ['direct'], ['providers']),
        on(`${PAGES}/AdminInvoices.tsx`, 'والبوّابات', 'setGatewaysFailed(!!gwsErr);', '', ['gates'], ['providers', 'fine']),
        on(`${PAGES}/AdminInvoices.tsx`, 'ومجموعٌ صفرٌ لما لم يُحسب (كما كان)', "stats ? admMoney(stats.total) : '—'", 'admMoney(stats?.total ?? 0)', ['totals'], ['fine']),
        on(`${PAGES}/AdminInvoices.tsx`, 'وعددٌ صفر', "stats ? admNum(stats.count) : '—'", 'admNum(stats?.count ?? 0)', ['totals'], ['providers']),
        on(`${PAGES}/AdminTools.tsx`, 'والتواريخُ تُحفظ بلا ما أُرسل (كما كانت)', "if (error) { setSavingDates(false);", "if (false) { setSavingDates(false);", ['dates'], ['fine']),
        on('src/components/admin/StoreNameRequests.tsx', 'وطلباتُ الأسماء بلا سؤالٍ عن الخطأ (كما كانت)', 'setFailed(!!error);', '', ['names'], ['fine']),
        on('src/components/admin/StockLinkSwitch.tsx', 'وبطاقةُ الربط «مخفيّة» (كما كانت)', 'setFailed(!!error);\n        setOn(error ? null : ', 'setOn(', ['stock'], ['fine']),
        on(`${PAGES}/AdminInvoices.tsx`, 'وسجلٌّ تعذّر يُقال «لا توجد»', 'setLogFailed(!page);', '', ['ledger'], ['gates', 'providers']),
        on(`${PAGES}/AdminInvoices.tsx`, 'وتعذّرُ السجلّ يُسقط ما أجاب معه (كما كان)', 'loadPage(null).catch(() => null),', 'loadPage(null).catch(() => new Promise(() => {})),', ['ledger'], ['gates', 'providers']),
        on('src/repositories/contestRepository.ts', 'والمشاركاتُ تبلع الخطأ (كما كانت)', "if (error) { console.error('[contestRepository.entries]', error); return null; }", '', ['entrants'], ['draws']),
        on('src/repositories/contestRepository.ts', 'وعددُها صفر (كما كان)', "if (error) { console.error('[contestRepository.counts]', error); return null; }", '', ['counted'], ['draws', 'entrants']),
        on(`${PAGES}/AdminBuyers.tsx`, 'وبحثُ المشترين بلا ترتيب (كما كان)', 'if (mine !== turn.current) return;', '', ['typed'], ['fine']),
        on(`${PAGES}/AdminSellers.tsx`, 'وبحثُ التجّار', 'if (mine !== turn.current) return;', '', ['typed'], ['fine']),
        on(`${PAGES}/AdminReports.tsx`, 'والردُّ يُعيد قراءةَ قسمه هو (كما كان)', 'onReplied={refresh}', 'onReplied={load}', ['replied'], ['after']),
        on(`${PAGES}/AdminMessages.tsx`, 'والرسالةُ المرفوضُ حذفُها تُكتب في محادثةٍ أخرى (كما كانت)', 'if (asked.current.barcode === m.barcode) setMessages(prev);', 'setMessages(prev);', ['undone'], ['talk']),
        on(`${PAGES}/AdminMessages.tsx`, 'أو لا تعود أبداً', 'if (asked.current.barcode === m.barcode) setMessages(prev);', '', ['undone'], ['talk']),
        on(`${PAGES}/AdminInvoices.tsx`, 'وقراءةٌ أقدمُ من الحفظ تُعيد ما كان قبله (كما كانت)', 'if (before !== saves.current) return;', '', ['switched'], ['providers', 'direct']),
        on(`${PAGES}/AdminInvoices.tsx`, 'وجوابُ مرشِّحٍ تُرك يُكتب (كما كان)', 'if (mine !== turn.current) return;\n            setLogFailed', 'setLogFailed', ['filtered'], ['ledger']),
        on(`${PAGES}/AdminInvoices.tsx`, 'و«المزيدُ» منه', 'if (mine !== turn.current) return;\n            setRows(prev', 'setRows(prev', ['filtered'], ['ledger']),
        on(`${PAGES}/AdminInvoices.tsx`, 'والمفاتيحُ تُحفظ من لقطة الشاشة (كما كانت)', 'const next = { ...now, [pid]: wanted };', 'const next = { ...providerSwitches, [pid]: wanted };', ['switched'], ['providers']),
        on(`${PAGES}/AdminInvoices.tsx`, 'أو من قراءةٍ تعذّرت', 'if (!now) {', 'if (false) {', ['switched'], ['providers']),
        on(`${PAGES}/AdminContests.tsx`, 'ومسابقةٌ لم تُقرأ تمرّ بلا قول (كما كانت)', 'setFailed(!c || !e);', 'setFailed(!e);', ['lost'], ['entrants']),
        on(LAYOUT, 'ترتيبُ الرعاة يُفتح على الافتراض (كما كان)', 'if (error) { setFailed(true); return; }', '', ['layout'], ['providers']),
        on(LAYOUT, 'وإعادتُه لا تعيد', '[open, loaded, attempt]', '[open, loaded]', ['layout'], ['providers']),
        on('src/repositories/contestRepository.ts', 'والمسابقاتُ تبلع الخطأ (كما كانت)', "if (error) { console.error('[contestRepository.list]', error); return null; }", '', ['draws', 'visitor'], ['threads']),
        on('src/pages/Contests.tsx', 'والزائرُ لا يُعيد', '}, [attempt]);', '}, []);', ['visitor'], ['draws']),
        on(`${PAGES}/AdminReports.tsx`, 'الموقوفون بلا سؤالٍ عن الخطأ (كما كانوا)', 'if (!error) show = ', 'show = ', ['suspended'], ['reports']),
        on(`${PAGES}/AdminReports.tsx`, 'أصفارٌ فوق قائمةٍ لم تُقرأ (كما كانت)', '{!failed && stats}', '{stats}', ['warned'], ['reports']),
        on(`${PAGES}/AdminReports.tsx`, 'الجوابُ المتأخّر يُكتب (كما كان)', 'if (mine !== turn.current) return;', '', ['late'], ['reports', 'again']),
        on(`${PAGES}/AdminReports.tsx`, 'تفاصيلُ الإنذارات تنتظر إلى الأبد', 'setUnread(!rows);', '', ['details'], ['warned']),
        on(`${PAGES}/AdminReports.tsx`, 'الحفظُ يُعيد قراءةَ ما ضُغط فيه', 'const refresh = () => { open.current(); };', 'const refresh = () => { load(); };', ['after'], ['reports', 'late']),
        on('src/components/admin/SellerSubscriptionModal.tsx', 'المفتاحُ يُعرض قبل أن تُقرأ الرعاية (كما كان)', '{sponsorRead ? <AdmSwitch', '{true ? <AdmSwitch', ['sponsor'], ['fine']),
        on(`${PAGES}/AdminModeration.tsx`, 'المراقبةُ لا تسأل عن الخطأ (كما كانت)', '.some((r) => r.error);', '.some(() => false);', ['moderation', 'settings'], ['fine']),
        on(`${PAGES}/AdminModeration.tsx`, 'الإعدادُ خارج السؤال', '[ovRes, flRes, tRes, msRes, caRes].some(', '[ovRes, flRes, tRes].some(', ['settings'], ['moderation', 'fine']),
        on(`${PAGES}/AdminOverview.tsx`, 'أصفارٌ في الرئيسية (كما كانت)', ') : !stats ? (', ') : false ? (', ['numbers'], ['activity', 'fine']),
        on(`${PAGES}/AdminOverview.tsx`, '«مباشر» والخادمُ ساكت (كما كان)', 'setDown(!s || !a);', '', ['numbers', 'activity'], ['queue']),
        on(`${PAGES}/AdminOverview.tsx`, '«لا شيء ينتظرك» بلا جواب (كما كان)', ') : openReports === null || openComplaints === null ? (', ') : false ? (', ['queue'], ['fine']),
        on('src/components/admin/SubscriptionBulkPanel.tsx', '«لا متجر بهذا البحث» والقائمةُ لم تُقرأ (كما كانت)', '{shown.length === 0 && !failed && <AdmEmpty', '{shown.length === 0 && <AdmEmpty', ['bulk'], ['fine']),
        on(`${PAGES}/AdminReports.tsx`, 'زرُّ الإعادة لا يعيد', 'message="تعذّر تحميل القائمة." onRetry={load}', 'message="تعذّر تحميل القائمة." onRetry={() => {}}', ['again'], ['reports']),
        on(`${PAGES}/AdminReports.tsx`, '«تعذّر» والخادمُ يجيب', 'setFailed(!show);', 'setFailed(true);', ['fine'], ['reports']),
    ]) await run();
    check('ولكلّ حالةٍ كسرتُها', KEYS.every((k) => seen.has(k)), KEYS.filter((k) => !seen.has(k)).join(' '));

    console.log(`\n${fail ? '❌' : '✅'} خادمٌ لا يجيب: ${pass} نجح · ${fail} فشل`);
    process.exitCode = fail ? 1 : 0;
})();
