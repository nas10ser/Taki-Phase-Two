#!/usr/bin/env node
/**
 * test-subscription-pay-page.js — «ادفع» في صفحة الاشتراك، وما يُقال بعد العودة من صفحة البوّابة (v17.46).
 *
 * الصفحةُ تُشغَّل كما تُشحن (`lib/subscriptionHarness.js`) وتُضغط أزرارُها، والعرضُ بالمفاتيح التي تكتبها
 * الهجرةُ نفسُها. ولا يُحسب مبلغٌ في المتصفّح ولا يُقال «وصل دفعك» إلّا بجواب الخادم.
 */
'use strict';
const { packs, page, pkg, row, CATALOGUE, END } = require('./lib/subscriptionHarness');
const { makeLoader, read, settle, live } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

process.exitCode = 1;
let pass = 0; let fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); } };
const AR = /[؀-ۿ]/;
const BOX = 'src/components/SubscriptionPay.tsx';
const PAGE = 'src/pages/Subscription.tsx';
const TEXT = 'src/utils/subscriptionPay.ts';
const REPO = 'src/repositories/subscriptionPayRepository.ts';
const READER = 'shared/subscriptionText.js';
const SAY = 'src/utils/subscribeError.ts';
const ID = 'c0000000-0000-4000-8000-000000000009';
/** شاشاتٌ بخطّافاتها تُختبر وحدها. */
const APART = ['PayBox', 'PayReturn', 'Packages', 'SubscriptionStatusCard', 'MySubscriptionInvoices'];
const URL_ = 'https://checkout.moyasar.com/invoices/inv-1';

const offer = (over = {}) => ({ id: 1, vat_on: true, rate: 15, net: 199.99, vat: 30, total: 229.99, halalas: 22999, price: 199.99,
    how: 'new', starts_at: '2026-12-25T10:00:00Z', ends_at: '2027-01-24T10:00:00Z', until: '2027-01-24T10:00:00Z', ...over });
const open = (state, offers, over = {}) => row(state, { can_pay: true, pay_why: null, offers, ...over });
const look = (status, over = {}) => ({ status: 200, body: { id: ID, kind: 'package', status, total: 229.99, url: status === 'open' ? URL_ : null, package: { id: 1, ar: 'الأساسية', en: 'Basic', max: 3 }, starts_at: null, ends_at: null, ...over } });
const applied = look('applied', { starts_at: '2026-12-25T10:00:00Z', ends_at: '2027-01-24T10:00:00Z' });

/** مكوّنٌ قد لا يُرسم: غيابُه `null`، وتكرارُه خطأ. */
const maybe = (ui, name, bag) => { try { return ui.child(name, bag); } catch (e) { if (/وُجد 0/.test(e.message)) return null; throw e; } };

/** لا شيءَ مرسوم: كسرةٌ تُخفي اللوحةَ تُسقط فحصاً ولا ترمي. */
const nothing = () => live(() => null);
const tapIf = async (ui, label) => (ui.buttons(label).length === 1 ? ui.press(label) : false);

const run = async (patched = {}) => {
    const R = {};
    const at = async (mine, o = {}) => { const w = await packs({ mine, apart: APART, ...o }, patched); w.box = () => w.p.child('PayBox'); return w; };
    const text = (w) => { const b = maybe(w.p, 'PayBox'); return w.p.text() + ' ' + (b ? b.text() : ''); };
    // ① ما يُعرض قبل الدفع
    let w = await at(open('ended', { 1: offer() })); let b = w.box().text();
    R.bill = /المبلغ قبل الضريبة\s*199\.99 ر\.س/.test(b) && /ضريبة القيمة المضافة 15٪\s*30\.00 ر\.س/.test(b) && /المجموع\s*229\.99 ر\.س/.test(b) && /ادفع 229\.99 ر\.س/.test(b);
    R.once_ = /لا تتجدد وحدها/.test(b) && /تنتهي في 24 يناير 2027/.test(b);
    w = await at(open('ended', { 1: offer({ vat_on: false, vat: 0, total: 199.99, halalas: 19999 }) }), { settings: { tax_settings: { vat_enabled: false } } }); b = w.box().text();
    R.noVat = !/ضريبة/.test(b) && /ادفع 199\.99 ر\.س/.test(b) && /لا تُحصَّل ضريبة/.test(w.p.text());
    // الجاريةُ تُمدَّد بضغطةٍ يقصدها، وغيرُها تُختار من القائمة
    const how = async (over, mine = 2) => { const x = await at(open('paid', { 1: offer(over) }, { package: pkg(mine), ends_at: END, days_left: 20, max_locations: 10 })); await tapIf(x.p, mine === 1 ? 'مدّد' : 'الأساسية'); return x.box().text(); };
    const [more, first2, first, after] = [await how({ how: 'more' }, 1), await how({ how: 'more_first', until: '2027-03-24T10:00:00Z' }, 1), await how({ how: 'first', until: '2027-03-24T10:00:00Z' }), await how({ how: 'after', starts_at: END, ends_at: '2027-01-30T20:59:59Z' })];
    R.how = /تُضاف أيامها إلى باقتك، فتنتهي في 24 يناير 2027/.test(more) && /ثم تبدأ باقتك التالية وتنتهي في 24 مارس 2027/.test(first2) && /ثم تُكمل باقتك الحالية ما بقي منها حتى 24 مارس 2027/.test(first) && /تبدأ في 31 ديسمبر 2026 .* وتنتهي في 30 يناير 2027/.test(after);
    const mineNow = open('paid', { 1: offer({ how: 'more' }) }, { package: pkg(1), ends_at: END, days_left: 20, max_locations: 3 });
    w = await at(mineNow); const quietText = text(w); await tapIf(w.p, 'مدّد «الأساسية»'); const asksText = text(w);
    R.extend = /هذه باقتك الجارية/.test(quietText) && !/ادفع/.test(quietText) && /ادفع 229\.99/.test(asksText);
    // وصل دفعُه وهو في الصفحة: ما اختاره قبله لا يبقى معروضاً للدفع مرّةً ثانية
    const bag = {}; const p2 = w.ui.child('Packages', bag); await p2.settle(); await tapIf(p2, 'مدّد'); const had = !!maybe(p2, 'PayBox'); bag.sub = { ...bag.sub, endsAt: '2027-01-30T20:59:59Z' }; await p2.settle();
    R.unpicked = had && !maybe(p2, 'PayBox') && /هذه باقتك الجارية/.test(p2.text());
    w = await at(open('paid', { 2: { error: 'covered', cap: 10 } }, { package: pkg(3), renews: true, free_renewal: true, ends_at: END, days_left: 20 })); await w.p.press('النمو');
    R.covered = /باقتك تكفي هذا العدد/.test(w.p.text()) && !/ادفع|لم يُفتح بعد/.test(text(w));
    const period = await at(open('free_period', { 1: offer() }, { ends_at: END, days_left: 20, max_locations: 5 }));
    R.fewer = /⚠️ وحين تبدأ يصير لمتجرك حتى 3 مواقع/.test(period.box().text()) && /⚠️/.test(after) && ![more, first2, first].some((x) => /⚠️/.test(x));
    R.saved = /مدتك المجانية محفوظ/.test(period.box().text()) && !/مدتك المجانية/.test((await at(open('ended', { 1: offer() }))).box().text());
    const bad = [offer({ halalas: 22998 }), offer({ halalas: undefined }), offer({ total: '229.99' }), offer({ how: 'zzz' }), offer({ ends_at: null }), offer({ until: null }), null, { error: 'no_price' }];
    R.broken = (await Promise.all(bad.map(async (o) => { const x = await at(open('ended', { 1: o })); return /تعذّر حساب مبلغ هذه الباقة/.test(x.p.text()) && !/ادفع/.test(text(x)); }))).every(Boolean);
    w = await at(open('paid', { 1: { error: 'two_packages', after: END } }, { package: pkg(2), ends_at: END, days_left: 20 })); await w.p.press('الأساسية');
    R.two = /لك باقتان الآن/.test(w.p.text()) && /بعد 31 ديسمبر 2026/.test(w.p.text()) && !/ادفع/.test(text(w));
    w = await at(open('paid', { 1: { error: 'two_packages', after: END } }, { package: pkg(2), ends_at: '2027-01-30T20:59:59Z', days_left: 50, next_package: { ...pkg(3), cap: 2, starts_at: END, starts_in: 20, renews: true } })); await w.p.press('الأساسية');
    R.twoFree = /تمدّد الجارية الآن/.test(w.p.text()) && !/إحداهما/.test(w.p.text());
    w = await at(row('ended', { pay_why: 'suspended' })); R.suspended = /حسابك موقوف/.test(w.p.text()) && !/لم يُفتح بعد/.test(w.p.text());
    w = await at(row('ended', { pay_why: 'closed', offers: { 1: offer() } })); R.closed = /الدفع من الموقع لم يُفتح بعد/.test(w.p.text()) && !/ادفع/.test(text(w));
    w = await at(open('ended', { 1: offer(), 3: { error: 'no_price' } })); await w.p.press('الشركاء'); R.zero = /هذه الباقة بلا مقابل/.test(w.p.text()) && !/ادفع/.test(text(w));
    // ② الضغط
    const pay = async (answer, press = 'ادفع') => { const x = await at(open('ended', { 1: offer() }), { pay: typeof answer === 'function' ? answer : () => answer }); x.b = x.box(); await x.b.press(press); return x; };
    w = await pay({ body: { id: ID, url: URL_ } });
    R.pays = JSON.stringify(w.calls.filter(([n]) => n === 'merchant-pay')) === JSON.stringify([['merchant-pay', { op: 'sub_create', package_id: 1, halalas: 22999, max: 3, days: 30, lang: 'ar' }]]) && w.left.join() === URL_ && w.said.length === 0;
    let free; const gate = new Promise((r) => { free = r; });
    w = await at(open('ended', { 1: offer() }), { pay: async () => { await gate; return { body: { id: ID, url: URL_ } }; } }); const d = w.box(); d.tap('ادفع'); d.draw(); const waits = d.text(); d.tap('لحظة'); free(); await d.settle();
    R.once = w.calls.filter(([n]) => n === 'merchant-pay').length === 1 && /لحظة…/.test(waits) && w.left.length === 1;
    w.fire('pageshow'); await d.settle(); R.back = /ادفع 229\.99/.test(d.text());
    // ترك الصفحةَ أو اختار باقةً أخرى قبل الجواب: لا يُساق إلى الدفع، ولا يُقال له رفضٌ لا يخصّ ما أمامه
    const quits = async (answer) => { let go; const slow = new Promise((r) => { go = r; }); const x = await at(open('ended', { 1: offer() }), { pay: async () => { await slow; return answer; } }); const y = x.box(); y.tap('ادفع'); y.close(); go(); for (let i = 0; i < 6; i++) await settle(); return x.calls.filter(([c]) => c === 'merchant-pay').length === 1 && x.left.length === 0 && x.said.length === 0; };
    R.quits = await quits({ body: { id: ID, url: URL_ } }) && await quits({ body: { error: 'busy' } });
    // دُفعت من قبل ولم يصله خبرُها: تُعرض نتيجتُها، ولا تُفتح صفحةُ دفعٍ ثانية
    w = await pay((q) => (q.op === 'sub_create' ? { body: { id: ID, paid: true } } : applied)); const got = maybe(w.ui.draw(), 'PayReturn'); if (got) await got.settle();
    R.already = !!got && /وصل دفعك/.test(got.text()) && w.left.length === 0 && w.said.length === 0;
    const reads = (x) => x.calls.filter(([n]) => n === 'my_subscription').length;
    let lists = 0; w = await at(open('ended', { 1: offer() }), { list: () => { lists += 1; return CATALOGUE; }, pay: () => ({ body: { error: 'price_changed' } }) }); const [r0, l0] = [reads(w), lists]; const e = w.box(); await e.press('ادفع');
    R.changed = /تغيّرت هذه الباقة قبل أن تدفع/.test(w.said.join()) && w.left.length === 0 && reads(w) > r0 && lists > l0 && /ادفع 229\.99/.test(e.text());
    const said = async (a) => { const x = await pay(a); return x.left.length === 0 && x.said.length === 1 ? x.said[0] : 'خرج'; };
    R.refusals = /محاولات كثيرة/.test(await said({ status: 429, body: { error: 'RATE_LIMITED' } })) && /مغلق الآن/.test(await said({ status: 503, body: { error: 'NOT_READY' } }))
        && /لم يصلنا جواب الخادم/.test(await said({ offline: true })) && /انتهت جلست/.test(await said({ status: 401, body: { error: 'AUTH_REQUIRED' } })) && /متعطل الآن من جهتنا/.test(await said({ body: { error: 'gateway_refused' } }));
    R.badUrl = /فلم تُفتح صفحة الدفع/.test(await said({ body: { id: ID, url: 'javascript:alert(1)' } })) && /فلم تُفتح صفحة الدفع/.test(await said({ body: { id: ID } }));
    // ③ العودة
    const ret = async (answer, o = {}) => { const x = await page({ mine: open('ended', { 1: offer() }), search: `?pay=${ID}`, clock: true, apart: APART, pay: answer, ...o }, patched); x.r = maybe(x.ui, 'PayReturn'); if (x.r) await x.r.settle(); return x; };
    const next = async (x) => { const t = x.timers.filter((k) => k.fn).pop(); if (!t) return false; const fn = t.fn; t.fn = null; fn(); await x.r.settle(); return true; };
    /** يُطلق كلَّ مؤقّتٍ حتى يسكت — وبسقف: كسرةُ «سؤالٌ بلا نهاية» تسقط فحصاً ولا تُعلّق الاختبار. */
    const drain = async (x) => { for (let i = 0; i < 30 && await next(x); i++) { /* التالي */ } };
    w = await ret(() => applied); const s0 = reads(w);
    R.arrived = JSON.stringify(w.calls.find(([n]) => n === 'merchant-pay')) === JSON.stringify(['merchant-pay', { op: 'sub_status', id: ID }]) && /وصل دفعك/.test(w.r.text()) && /«الأساسية» سارية حتى 24 يناير 2027/.test(w.r.text()) && s0 >= 2 && w.timers.length === 0;
    await w.r.press('حسناً'); R.closes = w.went.join() === 'بدّل /subscription';
    w = await ret(() => look('applied', { starts_at: '2099-01-01T10:00:00Z', ends_at: '2099-02-01T10:00:00Z' })); R.later = /تبدأ في 1 يناير 2099 وتنتهي في 1 فبراير 2099/.test(w.r.text()) && !/سارية/.test(w.r.text());
    const tells = async (over) => (await ret(() => look('applied', { starts_at: '2026-12-25T10:00:00Z', ends_at: '2099-01-24T10:00:00Z', ...over }))).r.text();
    const [added, revived, over_] = [await tells({ how: 'more' }), await tells({ how: 'new', was_ended: true }), await tells({ ends_at: '2020-01-24T10:00:00Z', was_ended: true })];
    R.tells = /أُضيفت أيامها إلى باقتك «الأساسية»، فتنتهي في 24 يناير 2099/.test(added) && !/عروضك التي توقفت/.test(added) && /سارية حتى 24 يناير 2099/.test(revived) && /أعد تفعيل كل عرض من «عروضي»/.test(revived) && /وانتهت باقته «الأساسية» في 24 يناير 2020/.test(over_) && !/سارية|عروضي/.test(over_);
    const ids = async (search) => { const x = await ret(() => applied, { search }); return x.r ? x.calls.find(([n]) => n === 'merchant-pay')[1].id : null; };
    R.urls = (await ids(`?pay=${ID}?id=inv_1&status=paid`)) === ID && (await ids(`?x=1&pay=${ID}&id=inv_1`)) === ID && (await ids(`?pay=${ID.toUpperCase()}`)) === ID && (await ids('?pay=1')) === null && (await ids(`?pay=${ID}0`)) === null && (await ids('')) === null && (await ids(`?xpay=${ID}`)) === null;
    let n = 0; w = await ret(() => (++n < 3 ? look('open') : applied)); const early = w.r.text(); await next(w); await next(w);
    R.waits = /لم يصلنا تأكيد الدفع بعد/.test(early) && !/وصل دفعك/.test(early) && /وصل دفعك/.test(w.r.text()) && n === 3 && !(await next(w));
    w = await ret(() => look('open')); await w.r.press('أكمل الدفع'); R.resume = w.left.join() === URL_;
    // رُفضت بطاقتُه، أو أغلقنا صفحتَه بعد أن فتح غيرَها: محسومٌ لا يُسأل عنه بلا نهاية، ولا زرَّ يعود إليها
    const [lost, closed_] = [await ret(() => look('open', { url: null, failed: true })), await ret(() => look('open', { url: null, replaced: true }))];
    R.failed = /لم تنجح عملية الدفع/.test(lost.r.text()) && /أُغلقت صفحة الدفع هذه/.test(closed_.r.text()) && /لا تدفع مرة ثانية/.test(closed_.r.text()) && lost.r.buttons('اتصل بنا').length === 1
        && [lost, closed_].every((x) => x.timers.length === 0 && x.r.buttons('حسناً').length === 1 && x.r.buttons('أكمل الدفع').length + x.r.buttons('اسأل من جديد').length === 0);
    // عاد بغير رابط البوّابة: محاولتُه المفتوحة يُسأل عنها مرّةً، ويُغلق خبرَها متى شاء
    const found = async (answer, o = {}) => { const x = await ret(answer, { search: '', mine: open('ended', { 1: offer() }, { open_pay: ID }), ...o }); x.drawn = !!x.r; x.r = x.r || nothing(); return x; };
    let f = 0; w = await found(() => { f += 1; return look('open'); }); const onceText = w.r.text(); const closes = w.r.buttons('إغلاق').length; await tapIf(w.r, 'إغلاق');
    R.found = f === 1 && w.timers.length === 0 && /لا تدفع مرة ثانية: نتابعه/.test(onceText) && closes === 1 && !maybe(w.ui.draw(), 'PayReturn') && w.went.join() === 'بدّل /subscription';
    const none = await found(() => look('open'), { mine: open('ended', { 1: offer() }) }), inApp = await found(() => look('open'), { store: true }); w = await found(() => applied);
    R.foundOnly = !none.drawn && !inApp.drawn && ![none, inApp].some((x) => x.calls.some(([c]) => c === 'merchant-pay')) && /وصل دفعك/.test(w.r.text()) && w.r.buttons('إغلاق').length === 0;
    // تبدّلت حالُه بعد أن سكت السؤال: يُسأل من جديد وحده
    let u = 0; w = await found(() => (++u === 1 ? look('open') : applied)); const bagR = {}; u = 0; const live_ = maybe(w.ui, 'PayReturn', bagR) || nothing(); await live_.settle(); const still = live_.text(); bagR.pulse = 'paid 2027'; await live_.settle();
    R.pulse = /لم يصلنا تأكيد/.test(still) && /وصل دفعك/.test(live_.text()) && u === 2;
    // انتهت جلستُه أثناء الدفع
    w = await ret(() => ({ status: 401, body: { error: 'AUTH_REQUIRED' } })); const noSession = w.r.text(); const signs = w.r.buttons('تسجيل الدخول').length; const outs = await Promise.all([`?pay=${ID}`, ''].map((search) => ret(() => applied, { user: null, search })));
    R.signedOut = /سجّل الدخول لترى نتيجة دفعك/.test(noSession) && /لا تدفع مرة ثانية/.test(noSession) && signs === 1 && w.timers.length === 0 && w.r.buttons('اسأل من جديد').length === 0
        && /لترى نتيجة دفعك\. ولا تدفع مرة ثانية/.test(outs[0].ui.text()) && !/دفع/.test(outs[1].ui.text()) && outs.every((x) => x.ui.buttons('تسجيل الدخول').length === 1);
    // «رجوع» لا يُعيده إلى صفحة البوّابة
    w = await ret(() => applied); await w.ui.press('رجوع'); const plainBack = await ret(() => applied, { search: '' }); await plainBack.ui.press('رجوع');
    R.goBack = w.went.join() === '/seller' && plainBack.went.join() === 'رجوع';
    let g = 0; w = await ret(() => { g += 1; return look('open'); }); await drain(w);
    const stopped = g; const idle = w.r.text(); if (w.r.buttons('اسأل من جديد').length) { await w.r.press('اسأل من جديد'); await w.r.settle(); }
    R.finite = stopped === 9 && /اسأل من جديد/.test(idle) && g === 10 && w.timers.filter((k) => k.fn).length === 1;
    w = await ret(() => look('review')); R.review = /لا تدفع مرة ثانية/.test(w.r.text()) && w.timers.length === 0 && w.r.buttons('أكمل الدفع').length === 0;
    w = await ret(() => look('returned')); const w2 = await ret(() => look('closed')); await w2.r.press('اتصل بنا'); R.ended = /رُدّ إليك/.test(w.r.text()) && /لم يكتمل هذا الدفع/.test(w2.r.text()) && w2.went.join() === '/contact';
    w = await ret(() => ({ status: 404, body: { error: 'NOT_FOUND' } })); R.notMine = /لم نجد هذا الدفع في حسابك/.test(w.r.text()) && w.timers.length === 0;
    let k = 0; w = await ret(() => (++k === 1 ? { offline: true } : applied)); const blind = w.r.text(); await next(w); R.offline = /نسأل بوابة الدفع/.test(blind) && !/لم يكتمل|وصل دفعك/.test(blind) && /وصل دفعك/.test(w.r.text());
    w = await ret(() => ({ offline: true })); await drain(w); R.dark = /تعذّر سؤال بوابة الدفع/.test(w.r.text()) && /لا تدفع مرة ثانية/.test(w.r.text()) && w.r.buttons('اسأل من جديد').length === 1;
    let m = 0; w = await ret(() => { m += 1; return look('open'); }); w.r.close(); await next(w); R.leaves = m === 1;
    w = await ret(() => applied, { store: true }); R.app = !w.r && !w.calls.some(([x]) => x === 'merchant-pay') && !/ادفع/.test(w.ui.text());
    w = await ret(() => applied, { user: null, ready: false }); const buyer = await ret(() => applied, { user: { id: 'b', userType: 'buyer' } });
    R.boot = !/لأصحاب المتاجر|سجّل الدخول/.test(w.ui.text()) && /لأصحاب المتاجر/.test(buyer.ui.text()) && !buyer.calls.some(([x]) => x === 'merchant-pay');
    w = await ret(() => applied, { bills: { data: [], error: null } }); await w.ui.settle(); R.invoices = w.ui.keyOf('MySubscriptionInvoices') === '1';
    // ④ الإنجليزيّة بلا حرفٍ عربيّ
    const en = { language: 'en' }; const shown = [];
    for (const h of ['new', 'more', 'more_first', 'first', 'after']) shown.push((await at(open('free_period', { 1: offer({ how: h }) }, { max_locations: 9 }), en)).box().text());
    for (const s of ['open', 'applied', 'review', 'returned', 'closed']) shown.push((await ret(() => look(s, { starts_at: END, ends_at: END }), en)).r.text());
    for (const o of [{ failed: true }, { replaced: true }]) shown.push((await ret(() => look('open', { url: null, ...o }), en)).r.text());
    for (const o of [{ how: 'more' }, { was_ended: true, ends_at: '2099-01-24T10:00:00Z' }, { ends_at: '2020-01-24T10:00:00Z' }]) shown.push((await ret(() => look('applied', { starts_at: '2019-01-01T10:00:00Z', ends_at: END, ...o }), en)).r.text());
    shown.push((await ret(() => ({ status: 401, body: { error: 'AUTH_REQUIRED' } }), en)).r.text(), (await ret(() => applied, { ...en, user: null })).ui.text(), (await found(() => look('open'), en)).r.text());
    shown.push((await ret(() => ({ status: 404, body: { error: 'NOT_FOUND' } }), en)).r.text(), (await ret(() => ({ offline: true }), en)).r.text());
    R.english = shown.length === 20 && shown.every((x) => x.length > 20 && !AR.test(x));
    const next_ = open('paid', { 1: offer() }, { package: pkg(2), next_package: { ...pkg(1), cap: 3, starts_at: END, starts_in: 20, renews: false }, ends_at: '2027-01-30T20:59:59Z', days_left: 35, max_locations: 10 });
    const card = (await page({ mine: next_ }, patched)).ui.text();
    R.next = /النمو\nتنتهي في\n31 ديسمبر 2026 — بقي 20 يوماً\nوبعدها\n«الأساسية» حتى 30 يناير 2027/.test(card) && /يصير لمتجرك حتى 3 مواقع/.test(card);
    return R;
};

(async () => {
    // ما يقرؤه المتصفّح تكتبه الهجرةُ بالاسم نفسِه
    const sql = read('supabase/migrations/v17_46_subscription_pay.sql'); const reader = read(READER);
    const body = (/const parseOffer[\s\S]*?\n\};/.exec(reader) || [''])[0];
    const keys = [...new Set([...body.matchAll(/\bo\.([a-z_]+)/g)].map((x) => x[1]))];
    check('⓪ كلُّ مفتاحٍ يقرؤه العرضُ تكتبه الهجرة', keys.length >= 11 && keys.every((x) => sql.includes(`'${x}'`)), keys.join(' '));
    const R = await run();
    for (const [k, v] of Object.entries(R)) check(k, v === true);
    check('عددُ الحالات', Object.keys(R).length === 48, String(Object.keys(R).length));
    const say = makeLoader({})('src/utils/subscribeError').subscribeErrorMessage;
    // الرموزُ تُقرأ من أجسام الدوالّ نفسِها: رمزٌ جديدٌ بلا جملةٍ يُسقط الاختبار
    const bodyOf = (n) => (new RegExp('FUNCTION ' + n.replace('.', '\\.') + '\\([\\s\\S]*?\\$function\\$([\\s\\S]*?)\\$function\\$').exec(sql) || [])[1].replace(/--[^\n]*/g, '');
    const inSql = ['public.sub_pay_begin', 'taki_internal.package_offer', 'taki_internal.place_package'].flatMap((n) => [...bodyOf(n).matchAll(/'error', '([a-z_]+)'(?:\)|, 'after', l\.)/g)].map((m) => m[1]))
        .concat([...bodyOf('taki_internal.pay_refusal').matchAll(/RETURN '([a-z_]+)'/g)].map((m) => m[1]));
    const edge = read('supabase/functions/merchant-pay/index.ts'), inEdge = ['gateway_silent', 'gateway_refused', 'AUTH_REQUIRED', 'RATE_LIMITED', 'NOT_READY'];
    check('رموزُ الدالّة ما زالت كما هي', inEdge.every((c) => edge.includes(`'${c}'`)), inEdge.filter((c) => !edge.includes(`'${c}'`)).join(' · '));
    const codes = [...new Set([...inSql, ...inEdge, 'network'])];
    const plain = (ask) => (c) => { const ar = ask(c, true), en = ask(c, false); return AR.test(ar) && !AR.test(en) && !ar.includes(c) && !(/_|[A-Z]/.test(c) && en.includes(c)) && !/\(/.test(ar); };
    check('كلُّ رمزٍ تكتبه دالّةُ الدفع والقاعدةُ جملةٌ بلغتيها', codes.length === 21 && codes.every(plain(say)), codes.length + ': ' + codes.filter((c) => !plain(say)(c)).join(' · '));

    const br = makeBreakOf(check);
    const F = (file) => (src) => run({ [file]: src });
    const B = (name, file, from, to, must, keep) => br(name, read(file), from, to, F(file), must, keep);
    // معاً: كلُّ كسرةٍ عالمٌ وحده، وأكثرُ وقتها انتظار
    await Promise.all([
        B('المبلغُ يُحسب هنا', BOX, 'offer.halalas, isRTL', 'Math.round(pkg.price * 100), isRTL', ['pays'], ['bill']),
        B('زرٌّ يُرسل مرّتين', BOX, ' disabled={busy} aria-busy', ' aria-busy', ['once'], ['pays']),
        B('الزرُّ يعلق بعد الرجوع', BOX, "window.addEventListener('pageshow', back);", '', ['back'], ['pays']),
        B('الرفضُ لا يُعيد القراءة', BOX, '        await onRefused();\n', '', ['changed'], ['pays']),
        B('الضريبةُ تُخفى', BOX, "{offer.vatOn && <Row label={t(`ضريبة", "{false && <Row label={t(`ضريبة", ['bill'], ['noVat']),
        B('محفوظُه المجّانيُّ لا يُقال', BOX, "sub.state === 'free_period'", "sub.state === 'zz'", ['saved'], ['bill']),
        B('سؤالٌ بلا نهاية', BOX, 'if (n + 1 >= (once ? 1 : PAY_ASKS_MS.length)) { setAsking(false); return; }', '', ['finite', 'found', 'pulse'], ['arrived']),
        B('سؤالٌ بعد المغادرة', BOX, 'return () => { alive = false; clearTimeout(timer); };', 'return undefined;', ['leaves'], ['arrived']),
        B('المحسومُ يُسأل ثانيةً', BOX, 'setAsking(false); void onSettled(r.look); return; }', 'setAsking(false); void onSettled(r.look); }', ['arrived', 'review'], ['pays']),
        B('الانقطاعُ حكمٌ', BOX, "if (why === 'NOT_FOUND' || why === 'AUTH_REQUIRED') {", 'if (why) {', ['offline'], ['notMine']),
        B('دفعٌ ليس له يُسأل بلا توقّف', BOX, "if (why === 'NOT_FOUND' || why === 'AUTH_REQUIRED') { setAsking(false); return; }", '', ['notMine'], ['offline']),
        B('زرُّ الدفع لمن أُغلق عنه', PAGE, 'if (sub.canPay) {', 'if (sub.offers) {', ['closed'], ['bill']),
        B('العرضُ المعطوب يُدفع', READER, '|| Math.round(total * 100) !== o.halalas', '', ['broken'], ['bill']),
        B('باقتان بلا شرح', PAGE, "offer.error === 'two_packages'", "offer.error === 'zz'", ['two'], ['bill']),
        B('الموقوفُ «لم يُفتح بعد»', PAGE, "if (sub.payWhy === 'suspended') {", 'if (false) {', ['suspended'], ['closed']),
        B('الدفعُ داخل التطبيق', PAGE, '{!!watch && !store && (', '{!!watch && (', ['app', 'foundOnly'], ['arrived']),
        B('«لأصحاب المتاجر» قبل أن تعود الجلسة', PAGE, 'if (!user && !isAuthReady) return', 'if (false) return', ['boot'], ['arrived']),
        B('الفاتورةُ الجديدة لا تُقرأ', PAGE, "if (look.status === 'applied') setPaid((n) => n + 1);", '', ['invoices'], ['arrived']),
        B('الحالةُ لا تُقرأ بعد الدفع', PAGE, 'setPaid((n) => n + 1); await reload(); }}', 'setPaid((n) => n + 1); }}', ['arrived'], ['later']),
        B('الرقمُ يُقرأ بقارئ العناوين', TEXT, "UUID.exec(search || '')?.[1].toLowerCase() ?? null", "new URLSearchParams(search).get('pay')", ['urls'], ['arrived']),
        B('أيُّ رابطٍ يُفتح', REPO, "typeof r.value.url === 'string' && r.value.url.startsWith('https://')", 'r.value.url', ['badUrl'], ['pays']),
        B('جوابٌ بحالةٍ غير ٢٠٠ «انقطاع»', REPO, 'if (error) payload = await Promise.resolve((error as any)?.context?.json?.()).catch(() => null);', 'if (error) payload = null;', ['refusals', 'notMine'], ['pays']),
        B('التاليةُ لا تُذكر', READER, "const after = s.state === 'paid' && s.endsAt ? s.nextPkg : null;", 'const after = null;', ['next'], ['bill']),
        B('الباقةُ القادمةُ «سارية»', TEXT, 'Date.parse(look.startsAt) > Date.now() + 60_000', 'false', ['later'], ['arrived']),
        B('الأضيقُ بلا تنبيه', TEXT, "if (max >= now || (o.how !== 'new' && o.how !== 'after')) return null;", 'if (max >= 0) return null;', ['fewer'], ['how']),
        B('الأوسعُ يُنبَّه كذباً', TEXT, "|| (o.how !== 'new' && o.how !== 'after')", '', ['fewer'], ['how']),
        B('جوابٌ بعد المغادرة يسوقه إلى الدفع', BOX, '        if (!here.current) return;\n', '', ['quits'], ['pays']),
        B('المدفوعةُ تُدفع ثانيةً', BOX, "if ('paid' in r) { await onPaid(r.paid); return; }", '', ['already'], ['pays']),
        B('دفعٌ رُفض يُنتظر بلا نهاية', BOX, " || r.look.failed || r.look.replaced)", ')', ['failed'], ['arrived']),
        B('المحاولةُ المفتوحة لا يُسأل عنها', PAGE, 'known.openPay !== hidden ? known.openPay : null', 'false ? known.openPay : null', ['found', 'foundOnly', 'pulse', 'english'], ['arrived']),
        B('خبرٌ لا يُغلق', PAGE, 'setHidden(watch); setPayId(null);', 'setPayId(null);', ['found'], ['arrived']),
        B('حالٌ تبدّلت ولا يُسأل', BOX, "if (!asking && look?.status === 'open') again();", '', ['pulse'], ['arrived']),
        B('جلسةٌ انتهت «تعذّر السؤال»', BOX, "const out = !look && error === 'AUTH_REQUIRED';", 'const out = false;', ['signedOut'], ['notMine']),
        B('الزائرُ «لأصحاب المتاجر» ومالُه في الطريق', PAGE, ': payId ? t(', ': false ? t(', ['signedOut'], ['boot']),
        B('«رجوع» إلى صفحة البوّابة', PAGE, "fromGateway ? history.push('/seller') : history.goBack()", 'history.goBack()', ['goBack'], ['arrived']),
        B('الجاريةُ يُعرض دفعُها بلا طلب', PAGE, 'if (isMine && picked !== selected.id) {', 'if (false) {', ['extend', 'unpicked'], ['pays']),
        B('ما اختاره يبقى معروضاً بعد الدفع', PAGE, 'useEffect(() => { setPicked(null); }, [sub.state, sub.endsAt, sub.pkg?.id]);', '', ['unpicked'], ['extend']),
        B('ما تكفيه باقتُه «لم يُفتح بعد»', PAGE, "offer && offer.error === 'covered'", 'false', ['covered'], ['two']),
        B('«إحداهما» والثانيةُ لا تُمدَّد', PAGE, 'const both = !sub.nextPkg?.renews;', 'const both = true;', ['twoFree'], ['two']),
        B('التمديدُ «سارية حتى»', TEXT, "const more = look.how === 'more' || look.how === 'more_first';", 'const more = false;', ['tells'], ['arrived']),
        B('العروضُ التي توقفت لا تُذكر', TEXT, 'look.wasEnded && !over ?', 'false ?', ['tells'], ['arrived']),
        B('باقةٌ انتهت «سارية»', TEXT, '!!look.endsAt && Date.parse(look.endsAt) <= Date.now()', 'false', ['tells'], ['arrived']),
        B('الرفضُ الداخليُّ يصل رمزاً', SAY, "RATE_LIMITED: 'slow_down', ", '', ['refusals'], ['changed']),
    ].map((go) => go()));
    console.log(`الدفعُ في صفحة الاشتراك: نجح ${pass} · فشل ${fail}`);
    process.exit(fail ? 1 : 0);
})();
