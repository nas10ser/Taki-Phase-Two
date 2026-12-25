#!/usr/bin/env node
/**
 * صفحةُ «اشتراك متجرك» كما يراها صاحبُها ويضغطها — كلُّ حالةٍ يقولها الخادم، باللغتين (v17.45).
 * ═══════════════════════════════════════════════════════════════════════════
 * ما يُثبَّت:
 *   · تاكي مجّانيّةٌ للجميع ⇒ لا باقةَ ولا دفع، وسقفُ المواقع يُقال (قرارُ ناصر: الباقةُ تحكم المواقعَ دائماً).
 *   · لا يُطالَب بباقةٍ من لم يوثَّق بعد (قرارُه ١٩ نوفمبر ٢٠٢٦)، ويرى الباقاتِ كلُّ تاجرٍ يلزمه اشتراك.
 *   · داخل التطبيق لا يُعرض سعرٌ من الموقع (البنيةُ يحرسها `check-iap-compliance.js`، وهنا المعروض).
 *   · ما لم يُعرف لا يُخمَّن: خادمٌ لم تبلغه الهجرة، أو قراءةٌ تعذّرت.
 *   · لا سعرَ قديمٌ ولا نسبةُ حسم: رقمٌ واحد، ومعه ضريبتُه إن كانت تُحصَّل.
 */
'use strict';
const { live, read, settle } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
const { open, page, packs, wrote, row, pkg, ROWS, CATALOGUE, END, PAGE, CARD, PACKS, HOOK, BILLS } = require('./lib/subscriptionHarness');

process.exitCode = 1;
let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const AR = /[؀-ۿ]/;
const LATIN = /[A-Za-z]{3,}/;
/** يضغط الزرَّ إن وُجد — وغيابُه يُسقط الفحصَ باسمه بدل أن يوقف الاختبار. */
const tap = async (ui, label) => { if (ui.buttons(label).length) await ui.press(label); };
const reads = (w) => w.calls.filter(([fn]) => fn === 'my_subscription').length;
const noBills = { stubs: { 'components/MySubscriptionInvoices': { __esModule: true, default: () => null } } };

/* ══ ① ما يُعرض ══════════════════════════════════════════════════════════ */
const views = async (patched = {}) => {
    const at = (mine, o = {}) => page({ mine, ...o }, patched);
    const shown = (w) => `${w.ui.count('Packages')}${w.ui.count('StoreSubscription')}`;
    const t = {};
    for (const [k, mine] of Object.entries(ROWS)) t[k] = { web: await at(mine), app: await at(mine, { store: true }), en: await at(mine, { language: 'en' }) };
    const buying = ['waiting', 'period', 'ended', 'paid', 'gift', 'app'];
    const buyer = await at(ROWS.free, { user: { id: 'b1', userType: 'buyer' } });
    const guest = await at(ROWS.free, { user: null });
    const slow = await at(() => new Promise(() => {}));
    const boss = { user: { id: 'a1', userType: 'admin', shop: 'متجر' } };
    const adminWeb = await at(ROWS.exempt, boss), adminApp = await at(ROWS.exempt, { ...boss, store: true });
    const asks = await at(ROWS.free, { stubs: { ...noBills.stubs, 'components/SubscriptionStatusCard': { __esModule: true, default: () => null } } }); await tap(asks.ui, 'اتصل بنا').catch(() => undefined);
    const english = [];
    for (const [k, mine] of Object.entries(ROWS)) {
        english.push(t[k].en.ui.text());
        if (t[k].en.ui.count('Packages')) english.push((await packs({ mine, language: 'en' }, patched)).p.text());
    }
    return {
        free: shown(t.free.web) === '00' && shown(t.free.app) === '00' && /مجانية للجميع الآن/.test(t.free.web.ui.text()) && /حتى 3 مواقع/.test(t.free.web.ui.text()),
        more: ['free', 'exempt'].every((k) => [t[k].web, t[k].app].every((w) => /تحتاج مواقع أكثر؟/.test(w.ui.text()))) && asks.went.join() === '/contact'
            && buying.every((k) => [t[k].web, t[k].app].every((w) => !/تحتاج مواقع أكثر/.test(w.ui.text()))) && [adminWeb, adminApp, slow].every((w) => !/تحتاج مواقع أكثر/.test(w.ui.text())),
        exempt: shown(t.exempt.web) === '00' && /معفى من الاشتراك/.test(t.exempt.web.ui.text()),
        packages: buying.every((k) => shown(t[k].web) === '10'),
        inApp: buying.every((k) => shown(t[k].app) === '01'),
        heading: /\nالباقات\n/.test(t.waiting.web.ui.text()) && /اختر باقتك/.test(t.period.web.ui.text()) && /اختر باقتك/.test(t.ended.web.ui.text()) && /\nالباقات\n/.test(t.paid.web.ui.text()),
        buyers: /هذه الصفحة لأصحاب المتاجر/.test(buyer.ui.text()) && /سجّل الدخول بحساب متجرك لترى اشتراكه/.test(guest.ui.text()) && guest.ui.buttons('تسجيل الدخول').length === 1 && ![buyer, guest].some((w) => /باقة/.test(w.ui.text())),
        waits: shown(slow) === '00' && !/تعذّر|مجانية|انتهت/.test(slow.ui.text()) && /اشتراك متجرك/.test(slow.ui.text()),
        admin: shown(adminWeb) === '10' && /عدد مواقع متجرك/.test(adminWeb.ui.text()) && shown(adminApp) === '00',
        english: english.length >= 13 && english.every((x) => !AR.test(x)),
        arabic: Object.values(t).every(({ web, app }) => !LATIN.test(web.ui.text()) && !LATIN.test(app.ui.text())),
    };
};
const VIEWS = {
    free: 'مجّانيّةٌ للجميع: لا باقاتَ على الموقع ولا في التطبيق، وسقفُ المواقع مكتوب',
    exempt: 'والمتجرُ المعفى لا يُعرض عليه اختيارُ باقة',
    more: 'ومن لا تُعرض له الباقات (مجّانيّةٌ للجميع · معفى) يجد كيف يطلب مواقعَ أكثر: شاشةُ النشر ترسله إلى هنا',
    packages: 'وكلُّ من يلزمه اشتراكٌ يرى الباقات — حتى من باقتُه سارية (قرارُ ناصر: قد يريد الترقية)',
    inApp: 'وداخل التطبيق: باقاتُ المتجر وحدها في كلّ حالة، ولا شيءَ من أسعار الموقع',
    heading: 'والعنوانُ يتبع حالَه: «الباقات» لمن له باقةٌ أو لم يوثَّق · «اختر باقتك» لغيرهما',
    buyers: 'والمشتري يُقال له إن الصفحةَ لأصحاب المتاجر، ومن خرج من حسابه يُدعى إلى الدخول (قد يكون تاجراً)',
    waits: 'وقبل أن يجيب الخادم: لا يُقال شيءٌ عن الاشتراك',
    admin: 'ومتجرُ الإدارة يختار عددَ مواقعه من الموقع وحده',
    english: 'وبالإنجليزيّة لا حرفَ عربيّ في أيّ حالة (بطاقةً وباقاتٍ)',
    arabic: 'وبالعربيّة لا كلمةَ إنجليزيّة',
};

/* ══ ② خادمٌ لم تبلغه الهجرة، أو قراءةٌ تعذّرت ══════════════════════════ */
const unknown = async (patched = {}) => {
    const at = (o) => page({ mine: null, ...noBills, ...o }, patched);
    const free = await at({ settings: { payment_gateway_enabled: false } });
    const paid = await at({ settings: { payment_gateway_enabled: true } });
    const silent = await at({ settings: {} });
    const lost = await at({ settings: { payment_gateway_enabled: new Error('offline') } });
    const capless = await at({ settings: { payment_gateway_enabled: false }, cap: null });
    const boss = await at({ settings: { payment_gateway_enabled: false }, user: { id: 'a1', userType: 'admin' } });
    const before = paid.ui.text();
    paid.mine = ROWS.paid;
    await paid.ui.press('إعادة المحاولة');
    const back = await at({ settings: { payment_gateway_enabled: new Error('offline') } });
    const down = back.ui.text();
    back.settings.payment_gateway_enabled = false;
    await tap(back.ui, 'إعادة المحاولة').catch(() => undefined);
    const sorry = (x) => /تعذّر تحميل حالة اشتراكك/.test(x) && !/مجانية للجميع|انتهت/.test(x);
    return {
        free: /مجانية للجميع الآن/.test(free.ui.text()) && /حتى 3 مواقع/.test(free.ui.text()) && free.ui.count('Packages') === 0,
        noGuess: [before, silent.ui.text(), lost.ui.text(), capless.ui.text()].every(sorry),
        retry: /اشتراكك سارٍ/.test(paid.ui.text()) && !/تعذّر/.test(paid.ui.text()),
        again: sorry(down) && /مجانية للجميع الآن/.test(back.ui.text()) && !/تعذّر/.test(back.ui.text()),
        boss: boss.ui.count('Packages') === 0,
    };
};
const UNKNOWN = {
    free: 'خادمٌ لم تبلغه الهجرة ومفتاحُ المنصّة يقول «لا دفع» ⇒ مجّانيّةٌ للجميع بسقفها',
    noGuess: 'والمفتاحُ مفتوحٌ أو غائبٌ أو تعذّرت قراءتُه، أو سقفٌ مجهول ⇒ «تعذّر التحميل» بلا تخمين',
    retry: 'و«إعادة المحاولة» تقرأ من جديدٍ وتعرض الحقيقة',
    again: 'وانقطاعٌ عابرٌ يُعاد بعده سؤالُ مفتاح المنصّة نفسِه — لا الحالةُ وحدها',
    boss: 'ومنحُ الإدارة لا يُعرض على خادمٍ لا يعرفه',
};

/* ══ ③ الضغطات ═══════════════════════════════════════════════════════════ */
const FREE3 = [{ ...CATALOGUE[2], max: 3 }];
const acts = async (patched = {}) => {
    const at = (mine, o = {}) => packs({ mine, ...o }, patched);
    const verify = await at(ROWS.waiting); await tap(verify.p, 'وثّق متجرك');
    const priced = await at(ROWS.period); await priced.p.press('النمو');
    const pricedText = priced.p.text(); await priced.p.press('اتصل بنا');
    const zero = await at(ROWS.period); const quiet = zero.p.text(); await zero.p.press('الشركاء');
    const less = zero.p.text(); const was = reads(zero); await zero.p.press('فعّل «الشركاء»');
    const twice = await at(ROWS.period, { list: FREE3 }); const same = twice.p.text();
    twice.p.tap('فعّل'); twice.p.draw(); twice.p.tap('لحظة'); await twice.p.settle();
    const refused = await at(ROWS.period, { list: FREE3, subscribe: { data: { success: false, error: 'verify_first' }, error: null } }); await refused.p.press('فعّل');
    const lost = await at(ROWS.period, { list: FREE3, subscribe: { data: null, error: { message: 'TypeError: Failed to fetch' } } }); await lost.p.press('فعّل');
    const app = await at(ROWS.app); await app.p.press('الشركاء');
    const running = await at(ROWS.paid); await running.p.press('الشركاء'); const runningText = running.p.text();
    const hidden = await at(row('paid', { package: pkg(4), ends_at: END, days_left: 20 })); await hidden.p.press('الشركاء');
    const nameless = await at(row('paid', { package: null, ends_at: END, days_left: 20 })); await nameless.p.press('الشركاء');
    const gone = await at(row('paid', { package: { ...pkg(1), id: 9 }, ends_at: END, days_left: 20 })); await gone.p.press('الشركاء');
    const gift = await at(ROWS.gift);
    const stopped = await at(row('paid', { package: pkg(3), ends_at: END, days_left: 20, max_locations: 2, renews: false, free_renewal: false }));
    const held = await at({ ...ROWS.period, own_cap: 3 }); await held.p.press('الشركاء');
    const after = await at(row('paid', { package: pkg(2), ends_at: '2027-01-31T20:59:59Z', days_left: 51, max_locations: 10, next_package: { ...pkg(3), cap: 2, starts_at: END, starts_in: 20, renews: true } })); await after.p.press('الشركاء');
    const ended = await at(ROWS.ended);
    return {
        verify: verify.went.join() === '/seller?tab=form' && !/فعّل «|الدفع من الموقع/.test(verify.p.text()) && wrote(verify).length === 0,
        priced: /الدفع من الموقع لم يُفتح بعد/.test(pricedText) && /باسم الباقة «النمو»/.test(pricedText) && priced.went.join() === '/contact' && wrote(priced).length === 0,
        activate: JSON.stringify(wrote(zero)) === '[["subscribe_self_to_package",{"p_package_id":3}]]' && zero.said.join() === '✅ باقتك الآن «الشركاء».' && reads(zero) > was,
        fewer: !/⚠️/.test(quiet) && /⚠️ متجرك الآن يستطيع النشر في 3 مواقع/.test(less) && !/⚠️/.test(same),
        once: wrote(twice).length === 1,
        refused: /وثّق متجرك/.test(refused.said[0] || '') && !/verify_first/.test(refused.said[0] || ''),
        lost: /لم يصلنا جواب الخادم/.test(lost.said[0] || '') && lost.said.length === 1,
        store: /باقتك من متجر التطبيقات/.test(app.p.text()) && app.p.buttons('فعّل').length === 0,
        running: [runningText, hidden.p.text(), nameless.p.text(), gone.p.text()].every((x) => /ما زالت سارية/.test(x) && /تختار «الشركاء» بعد انتهائها/.test(x)) && [running, nameless, gone].every((w) => w.p.buttons('فعّل').length === 0),
        mine: /باقتك الحالية/.test(gift.p.text()) && gift.p.buttons('فعّل').length === 0 && gift.p.all((e) => e.props['aria-checked'] === true).length === 1,
        again: stopped.p.buttons('فعّل').length === 0 && /باقتك الحالية/.test(stopped.p.text()) && !/لا تتجدد|هذه الباقة بلا مقابل/.test(stopped.p.text()),
        held: !/⚠️/.test(held.p.text()) && held.p.buttons('فعّل «الشركاء»').length === 1,
        after: /هذه باقتك التالية/.test(after.p.text()) && /تبدأ وحدها في 31 ديسمبر 2026/.test(after.p.text()) && after.p.buttons('فعّل').length + after.p.buttons('اتصل بنا').length === 0,
        last: /آخر باقة لك/.test(ended.p.text()) && /باسم الباقة «النمو»/.test(ended.p.text()),
    };
};
const ACTS = {
    verify: 'غيرُ موثَّق: يرى الباقاتِ وزرُّه «وثّق متجرك» وحده — لا يُطلب منه دفع',
    priced: 'باقةٌ لها ثمن: يُقال إن الدفعَ من الموقع لم يُفتح، ومعه اسمُ الباقة والطريقُ إلينا، ولا شيءَ يُكتب',
    activate: 'باقةٌ بلا مقابل: ضغطةٌ واحدةٌ تُفعّلها برقمها وحده، وتُقرأ الحالةُ من جديد، ويُقال ما صار',
    fewer: 'ومن سيقلّ سقفُه يُنبَّه قبل الضغط، ومن لن يقلّ لا يُنبَّه',
    once: 'وضغطتان لا تُرسلان إلّا طلباً واحداً',
    refused: 'والرفضُ جملةٌ لا رمز', lost: 'وانقطاعُ الشبكة يُقال كما هو',
    store: 'ومن اشترك من متجر التطبيقات لا يُفعّل من الموقع',
    running: 'وباقةٌ لها ثمنٌ ما زالت سارية (ولو أُخفيت من القائمة): لا زرَّ يرفضه الخادم',
    mine: 'والتي تتجدّد وحدها مُعلَّمةٌ بلا زرّ', again: 'والتي أُوقف تجديدُها تسري بلا زرِّ تفعيلٍ تردّه القاعدة: يُعيدها زرُّ التجديد في البطاقة',
    held: 'ومن خصّته الإدارةُ بسقفٍ لا تُنزله باقةٌ لا يُخوَّف منها', after: 'والتي تبدأ وحدها بعد الجارية: موعدُها بلا زرّ',
    last: 'وبعد الانتهاء تُختار باقتُه الأخيرةُ وتُسمّى كذلك',
};

/* ══ ④ السعر والقائمة ════════════════════════════════════════════════════ */
const prices = async (patched = {}) => {
    const at = async (tax, o = {}) => { const w = await packs({ mine: ROWS.period, settings: tax ? { tax_settings: tax } : {}, ...o }, patched); return w; };
    const plain = await at(null); const x = plain.p.text();
    const out = await at({ vat_enabled: false }); await out.p.press('النمو');
    const over = await at({ vat_enabled: true, vat_number: '310123456700003', vat_rate: 15, prices_include_vat: false }); await over.p.press('النمو');
    const inside = await at({ vat_enabled: true, vat_number: '310123456700003', vat_rate: 15, prices_include_vat: true }); await inside.p.press('النمو');
    const unset = await at({ vat_enabled: true, vat_number: '31012345670000', vat_rate: 15, prices_include_vat: false }); await unset.p.press('النمو');
    const weekly = await at(null, { list: [{ ...CATALOGUE[0], durationDays: 7, max: 1 }] });
    const none = await at(null, { list: null }); const sorry = none.p.text(); none.list = CATALOGUE; await none.p.press('إعادة المحاولة');
    const thrown = await at(null, { list: () => { throw new Error('x'); } });
    const empty = await at(null, { list: [CATALOGUE[3]] });
    return {
        final: /199\.99/.test(x) && /ر\.س لمدة 30 يوماً/.test(x) && !/شهري|كل /.test(x) && /(^|\D)300ر\.س/.test(x) && !/400|٪|%|25/.test(x),
        hidden: !/القديمة/.test(x) && !/77/.test(x) && plain.p.all((e) => e.props.role === 'radio').length === 3,
        places: /حتى 3 مواقع على الخريطة/.test(x) && /حتى موقعين على الخريطة/.test(x) && /موقع واحد على الخريطة/.test(weekly.p.text()),
        weekly: /ر\.س لمدة 7 أيام/.test(weekly.p.text()),
        noVat: [out, unset].every((w) => /لا تُحصَّل ضريبة/.test(w.p.text()) && !/الإجمالي|45\.00/.test(w.p.text())),
        vatOver: /300\.00 ر\.س \+ ضريبة القيمة المضافة 15٪ \(45\.00/.test(over.p.text()) && /الإجمالي: 345\.00/.test(over.p.text()),
        vatIn: /260\.87 ر\.س \+ 39\.13/.test(inside.p.text()) && /الإجمالي: 300\.00/.test(inside.p.text()),
        failed: /تعذّر تحميل الباقات/.test(sorry) && /الأساسية/.test(none.p.text()) && /تعذّر تحميل الباقات/.test(thrown.p.text()),
        empty: /لا باقات متاحة الآن/.test(empty.p.text()),
    };
};
const PRICES = {
    final: 'رقمٌ واحدٌ هو ما يُدفع لمدّته: لا سعرَ قبله ولا نسبة، ولا «شهرياً» لما لا يتجدّد', hidden: 'والباقةُ المخفيّةُ لا تظهر',
    places: 'وعددُ المواقع مصوغٌ (موقعٌ واحد · موقعين · 3 مواقع)', weekly: 'ومدّةٌ غيرُ الشهر تُقال بأيّامها',
    noVat: 'المنشأةُ غيرُ مسجّلة، أو رقمُها الضريبيُّ ناقص ⇒ يُقال إن الضريبةَ لا تُحصَّل ولا تُحسب', vatOver: 'والضريبةُ فوق السعر: 300 + 45 = 345', vatIn: 'والمضمَّنةُ تُفصَّل ولا تُزاد',
    failed: 'وتعذّرُ التحميل يُقال وتُعاد المحاولة', empty: 'والقائمةُ الفارغةُ تُقال',
};

/* ══ ⑤ متجرُ الإدارة ═════════════════════════════════════════════════════ */
const boss = async (patched = {}) => {
    const user = { id: 'a1', userType: 'admin', shop: 'متجر' };
    const w = await packs({ mine: ROWS.exempt, user }, patched); await w.p.press('النمو'); const was = reads(w); await tap(w.p, 'طبّق «النمو» على متجري');
    const no = await packs({ mine: ROWS.exempt, user, grant: { ok: false, message: 'permission denied for x' } }, patched); await tap(no.p, 'طبّق');
    const { ownStorePackage } = w.load('src/utils/subscriptionGrant');
    return {
        grant: JSON.stringify(w.grants) === JSON.stringify([['a1', ownStorePackage(2)]]) && wrote(w).length === 0 && reads(w) > was,
        says: w.said.join() === '✅ باقتك الآن «النمو».' && !/ر\.س \+|الدفع من الموقع/.test(w.p.text()),
        refused: no.said.length === 1 && !/permission|failed/.test(no.said[0]) && /⚠️/.test(no.said[0]),
    };
};
const BOSS = {
    grant: 'الباقةُ تُطبَّق بنداء الإدارة لحسابها هي، لا بنداء التاجر، ثمّ تُقرأ الحالة',
    says: 'ويُقال ما صار بلا كلمةٍ عن دفع', refused: 'والرفضُ لا يعرض نصَّ القاعدة',
};

/* ══ ⑥ البطاقة ═══════════════════════════════════════════════════════════ */
const card = async (patched = {}) => {
    const at = async (mine, o = {}) => { const w = await page({ mine, ...o }, patched); w.c = w.ui.child('SubscriptionStatusCard'); return w; };
    const stop = await at(ROWS.gift); const was = reads(stop); await stop.c.press('أوقف التجديد');
    const kept = await at(ROWS.gift, { answer: false }); await kept.c.press('أوقف التجديد');
    const back = await at(row('paid', { ...ROWS.gift, renews: false, free_renewal: false })); await back.c.press('أعد تشغيل التجديد');
    const why = async (hint) => { const w = await at(ROWS.gift, { renew: { data: null, error: { message: 'boom_code', hint } } }); await w.c.press('أوقف التجديد'); return w.said.join(); };
    const [byStore, nothing, dead] = [await why('managed_by_store'), await why('nothing_to_renew'), await why(undefined)];
    const verify = await at(ROWS.waiting); await verify.c.press('وثّق متجرك');
    const plain = await Promise.all(['paid', 'app', 'period', 'ended', 'free'].map((k) => at(ROWS[k])));
    const strip = await at(ROWS.period);
    const Card = strip.load('src/components/SubscriptionStatusCard').default;
    const { parseSubscription } = strip.load('src/utils/subscription');
    const bar = live(Card, { sub: parseSubscription(ROWS.period), compact: true }); await bar.press('الباقات');
    const excused = live(Card, { sub: parseSubscription(ROWS.exempt), compact: true });
    return {
        stop: JSON.stringify(wrote(stop)) === '[["merchant_set_subscription_renew",{"p_on":false}]]' && /حتى 31 ديسمبر 2026، ولا تتجدد بعده/.test(stop.asked[0]) && stop.said.join() === '✅ أُوقف التجديد.' && reads(stop) > was,
        cancel: wrote(kept).length === 0 && kept.said.length === 0,
        back: JSON.stringify(wrote(back)) === '[["merchant_set_subscription_renew",{"p_on":true}]]' && back.said.join() === '✅ ستتجدد باقتك وحدها.',
        why: /يُدار من متجر التطبيقات/.test(byStore) && /لا تتجدد وحدها/.test(nothing) && /تعذّر الوصول إلى الخادم/.test(dead) && ![byStore, nothing, dead].some((x) => /boom_code|✅/.test(x)),
        verify: verify.went.join() === '/seller?tab=form',
        noRenew: plain.every((w) => w.c.buttons('التجديد').length === 0),
        strip: /أنت في مدتك المجانية/.test(bar.text()) && /تنتهي في 31 ديسمبر 2026 — بقي 20 يوماً/.test(bar.text()) && strip.went.join() === '/subscription'
            && /معفى من الاشتراك/.test(excused.text()) && excused.buttons('التفاصيل').length === 1 && excused.buttons('الباقات').length === 0,
    };
};
const CARDS = {
    stop: 'إيقافُ التجديد: سؤالٌ فيه تاريخُ بقاء الباقة، ثمّ نداءٌ واحد، ثمّ قراءةٌ جديدة',
    cancel: 'ومن تراجع لا يُكتب له شيء', back: 'وإعادتُه كذلك', why: 'والرفضُ يقول سببَه ولا يقول «تمّ»',
    verify: 'و«وثّق متجرك» تفتح بطاقةَ التوثيق', noRenew: 'ولا زرَّ تجديدٍ لباقةٍ لا يملك تجديدَها من هنا',
    strip: 'والشريطُ في لوحة التاجر يقول الحالةَ وتاريخَها ويقود إلى الباقات',
};

/* ══ ⑦ القراءةُ الحيّة ═══════════════════════════════════════════════════ */
const hook = async (patched = {}) => {
    /** مكوّنٌ لا يرسم شيئاً: يحفظ ما أعاده الخطّاف. */
    const mount = async (o = {}) => {
        const w = open(o, patched);
        const use = w.load('src/hooks/useMySubscription').default;
        w.uid = 'u1'; w.log = [];
        w.state = () => (w.got.sub ? w.got.sub.state : '-');
        w.probe = live(() => { w.got = use(w.uid); w.log.push(`${w.got.status}:${w.state()}`); return null; });
        w.twin = () => live(() => { use(w.uid); return null; });
        await w.probe.settle();
        return w;
    };
    const w = await mount({ mine: ROWS.period });
    const first = w.state();
    w.mine = ROWS.paid; w.channels[0].fire(); await w.probe.settle();
    const pushed = w.state();
    const settled = reads(w);
    w.mine = null; await w.got.reload(); await w.probe.settle();
    const kept = `${w.got.status}:${w.state()}`;
    // جوابان بترتيبٍ معكوس: الأقدمُ يصل أخيراً
    const gates = []; w.mine = () => new Promise((r) => { gates.push(r); });
    const a = w.got.reload(), b = w.got.reload();
    gates[1]({ data: ROWS.ended, error: null }); await b; gates[0]({ data: ROWS.period, error: null }); await a; await w.probe.settle();
    const order = w.state();
    // الحسابُ تبدّل في تبويبٍ آخر أثناء الانتظار
    const known = w.state();
    const c = w.got.reload(); w.user = { id: 'u2', userType: 'seller' }; gates[2]({ data: ROWS.exempt, error: null }); await c; await w.probe.settle();
    const stranger = w.state() === known;
    w.log.length = 0; w.uid = 'u2'; w.mine = ROWS.free; w.probe.draw(); const swapped = w.log[0]; await w.probe.settle(); const own = w.state();
    const pair = await mount({ mine: ROWS.period }); const other = pair.twin(); await other.settle();
    const topics = pair.channels.map((x) => x.topic);
    // العودةُ إلى الصفحة: حدثان معاً، قراءةٌ واحدة — ولا قراءةَ وهي مخفيّة
    const real = Date.now; let back, shut;
    try {
        const n = reads(w); Date.now = () => real() + 60000;
        w.document.visibilityState = 'hidden'; w.fire('visibilitychange'); shut = reads(w) - n;
        w.document.visibilityState = 'visible'; w.fire('focus'); w.fire('visibilitychange'); await w.probe.settle(); back = reads(w) - n;
    } finally { Date.now = real; }
    w.probe.close(); const gone = w.removed;
    const n = reads(w); w.fire('focus'); w.fire('visibilitychange'); await settle();
    other.close(); pair.probe.close();
    return {
        live: first === 'free_period' && pushed === 'paid' && w.channels[0].filter === 'store_id=eq.u1' && settled === 2,
        kept: kept === 'ready:paid', order: order === 'ended', stranger,
        swapped: swapped === 'loading:-' && own === 'free_all',
        topics: new Set(topics).size === topics.length && topics.length === 2,
        back: shut === 0 && back === 1,
        closed: gone === 2 && reads(w) === n && Object.values(w.listeners).every((l) => l.length === 0),
    };
};
const HOOKS = {
    live: 'ما تفعله الإدارةُ يصل بلا إعادة فتح: حدثُ صفّ المتجر نفسِه ⇒ قراءةٌ واحدة',
    kept: 'وقراءةٌ تعذّرت لا تُنسي ما عُرف', order: 'وجوابٌ قديمٌ يصل أخيراً لا يدهس الأحدث',
    stranger: 'وجوابٌ وصل بعد تبدّل الحساب لا يُكتب', swapped: 'والحسابُ الجديدُ لا يرى حالةَ من قبله ولا لحظة',
    topics: 'ولكلّ فتحٍ قناتُه: قناةٌ مشتركةٌ يرميها `on` بعد الاشتراك', back: 'والعودةُ إلى الصفحة قراءةٌ واحدةٌ لا اثنتان، ولا قراءةَ وهي مخفيّة',
    closed: 'والإغلاقُ يُزيل القناةَ والمستمعين',
};

/* ══ ⑧ الفواتير ══════════════════════════════════════════════════════════ */
const bill = (id, status, over = {}) => ({ id, status, amount: 229.99, created_at: '2026-12-01T10:00:00Z', paid_at: null, invoice_no: `INV-${id}`, branches_count: 3, ...over });
const bills = async (patched = {}) => {
    const at = async (rows, o = {}) => { const w = await page({ bills: rows, ...o }, patched); w.b = w.ui.child('MySubscriptionInvoices'); await w.b.settle(); return w; };
    const rows = { data: ['paid', 'gifted', 'refunded', 'failed', 'pending'].map((s, i) => bill(`${i}`, s, { gateway_provider: 'moyasar', gateway_reference: 'r', payment_method: 'card' })), error: null };
    const ar = (await at(rows)).b.text(), en = (await at(rows, { language: 'en' })).b.text();
    const none = await at({ data: [], error: null });
    const down = await at({ data: null, error: { message: 'boom_code' } }); const sorry = down.b.text(); down.bills = rows; await tap(down.b, 'إعادة المحاولة');
    return {
        rows: /1 ديسمبر 2026 — 229\.99 ر\.س/.test(ar) && /1 December 2026 — 229\.99 SAR/.test(en) && /3 مواقع/.test(ar) && /3 locations/.test(en),
        words: /بلا مقابل/.test(ar) && /أُعيد مبلغها/.test(ar) && /لم تتم/.test(ar) && /معلّقة/.test(ar) && !/gifted|refunded|failed|pending/.test(ar) && !AR.test(en),
        none: none.b.text() === '',
        down: /تعذّر تحميل فواتيرك/.test(sorry) && !/boom_code/.test(sorry) && /فواتيري/.test(down.b.text()),
    };
};
const BILL = {
    rows: 'اليومُ والمبلغُ وعددُ المواقع بأرقام بقيّة الصفحة', words: 'والحالةُ كلمةٌ تُفهم لا رمزُ القاعدة، وبالإنجليزيّة بلا حرفٍ عربيّ',
    none: 'ومن لا فاتورةَ له لا يرى القسم', down: 'وتعذّرُ التحميل ليس «لا فواتير»، ويُعاد',
};

(async () => {
    const part = async (title, cases, names) => { console.log(`\n${title}`); const got = await cases(); for (const [k, name] of Object.entries(names)) check(name, got[k]); };
    await part('① ما يُعرض', views, VIEWS);
    await part('② خادمٌ لا يعرف الحالة', unknown, UNKNOWN);
    await part('③ الضغطات', acts, ACTS);
    await part('④ السعر والقائمة', prices, PRICES);
    await part('⑤ متجرُ الإدارة', boss, BOSS);
    await part('⑥ البطاقة', card, CARDS);
    await part('⑦ القراءةُ الحيّة', hook, HOOKS);
    await part('⑧ الفواتير', bills, BILL);

    console.log('\n🔨 كلُّ وعدٍ يُكسر وحده فيسقط');
    const breakOf = makeBreakOf(check);
    const broken = (name, file, from, to, cases, mustFail, mustPass) => breakOf(name, read(file), from, to, (s) => cases({ [file]: s }), mustFail, mustPass)();
    await broken('الباقاتُ تُعرض والمنصّةُ مجّانيّة', PAGE, "sub.required && sub.state !== 'exempt'", "sub.state !== 'exempt'", views, ['free'], ['exempt', 'packages']);
    await broken('أسعارُ الموقع داخل التطبيق', PAGE, '{store ? <StoreSubscription', '{false ? <StoreSubscription', views, ['inApp'], ['packages', 'free']);
    await broken('مفتاحٌ غائبٌ يُقرأ «مجّانيّة»', 'src/repositories/subscriptionRepository.ts', "return !error && typeof data?.value === 'boolean' ? data.value : null;", 'return data?.value === true;', unknown, ['noGuess'], ['free', 'retry']);
    await broken('ويُسأل عنه منفذُ الدفعة وهو ليس فيها', 'src/repositories/subscriptionRepository.ts', "const { data, error } = await supabase.from('platform_settings').select('value').eq('key', 'payment_gateway_enabled').maybeSingle();", "const error = null; const data = { value: await require('../context/platformSettings').fetchPlatformSetting('payment_gateway_enabled') };", unknown, ['free'], ['noGuess', 'retry']);
    await broken('غيرُ الموثَّق يُطالَب بباقة', PAGE, '        if (sub.needsVerification) {', '        if (false) {', acts, ['verify'], ['activate', 'priced']);
    await broken('ضغطتان طلبان', PAGE, 'go: () => { if (!busy) void act(() => subscriptionRepository', 'go: () => { void act(() => subscriptionRepository', acts, ['once'], ['activate', 'refused']);
    await broken('زرٌّ يرفضه الخادمُ دائماً', PAGE, '=== 0 && priced) {', '=== 0 && false) {', acts, ['running'], ['activate', 'again']);
    await broken('باقةٌ لا يُعرف ثمنُها تُعدّ بلا ثمن (كما كان)', PAGE, '!(current && effectivePrice(current) === 0)', '!!current && effectivePrice(current) > 0', acts, ['running'], ['activate', 'again']);
    await broken('«إعادة المحاولة» لا تسأل عن المفتاح (كما كان)', PAGE, 'ask(); void reload();', 'void reload();', unknown, ['again'], ['retry', 'free']);
    await broken('شاشةُ النشر ترسله إلى صفحةٍ لا جوابَ فيها (كما كان)', PAGE, '!!sub && !shows && !isAdmin && (', 'false && (', views, ['more'], ['free', 'exempt']);
    await broken('ومن أمامه الباقاتُ يُقال له راسلنا', PAGE, '!!sub && !shows && !isAdmin && (', '!!sub && !isAdmin && (', views, ['more'], ['free', 'exempt']);
    await broken('زرُّ تفعيلٍ لباقةٍ ساريةٍ تردّه القاعدة (كما كان)', PAGE, 'if (isMine && (sub.renews || effectivePrice(selected) === 0)) return null;', 'if (isMine && sub.renews) return null;', acts, ['again'], ['activate', 'mine']);
    await broken('والتي تبدأ وحدها يُقال له راسلنا', PAGE, 'if (effectivePrice(selected) === 0 && sub.nextPkg?.id === selected.id) {', 'if (false) {', acts, ['after'], ['activate', 'running']);
    await broken('سقفٌ خصّته به الإدارةُ يُنسى', PAGE, 'isAdmin ? 0 : sub.ownCap || 0', '0', acts, ['held'], ['fewer', 'activate']);
    await broken('ضريبةٌ بلا رقمٍ ضريبيّ', 'shared/vatMath.js', " && /^3\\d{13}3$/.test(String(tax.vat_number || '').trim())", '', prices, ['noVat'], ['vatOver', 'final']);
    await broken('الحالةُ لا تُقرأ بعد التفعيل', PAGE, '        await onChanged();\n', '', acts, ['activate'], ['refused', 'once']);
    await broken('متجرُ الإدارة ينادي بابَ التاجر', PAGE, '        if (isAdmin) {', '        if (false) {', boss, ['grant'], []);
    await broken('السعرُ قبل الحسم', PACKS, 'const price = effectivePrice(p);', 'const price = p.price;', prices, ['final'], ['hidden', 'vatOver']);
    await broken('الضريبةُ تُزاد على سعرٍ يشملها', PACKS, 'tax.prices_include_vat === false', 'tax.prices_include_vat !== false', prices, ['vatOver', 'vatIn'], ['final', 'noVat']);
    await broken('التراجعُ يوقف التجديد', CARD, '        if (!sure) return;\n', '', card, ['cancel'], ['stop', 'back']);
    await broken('زرُّ المعفى يعده بباقاتٍ لا تُعرض له (كما كان)', CARD, "sub.state === 'exempt' ? t('التفاصيل', 'Details') : ", '', card, ['strip'], ['cancel', 'why']);
    await broken('البطاقةُ لا تُعيد القراءة', CARD, '        await onChanged?.();\n', '', card, ['stop'], ['cancel', 'why']);
    await broken('جوابٌ أقدمُ يدهس الأحدث', HOOK, 'mine !== seq.current || ', '', hook, ['order'], ['live', 'stranger']);
    await broken('جوابٌ لحسابٍ تبدّل', HOOK, ' || authService.getUser()?.id !== uid', '', hook, ['stranger'], ['live', 'order']);
    await broken('الحسابُ الجديدُ يرى حالةَ السابق', HOOK, 'known && known.uid === uid ? known : null', 'known', hook, ['swapped'], ['live', 'order']);
    await broken('قناةٌ واحدةٌ لكلّ الفتحات', HOOK, '-${channels}`', '`', hook, ['topics'], []);
    await broken('قراءتان لعودةٍ واحدة', HOOK, ' && Date.now() - startedAt.current > SAME_RETURN_MS', '', hook, ['back'], ['live', 'closed']);
    await broken('قراءةٌ تعذّرت تمحو ما عُرف', HOOK, 'return old?.sub ? old : ', 'return ', hook, ['kept'], ['live', 'order']);
    await broken('تعذّرُ الفواتير يُقرأ «لا فواتير»', BILLS, 'setFailed(!!error);', 'setFailed(false);', bills, ['down'], ['rows', 'none']);
    await broken('رمزُ القاعدة في الفاتورة', BILLS, "case 'refunded': return { text: L('↩️ أُعيد مبلغها', '↩️ Refunded')", "case 'refunded': return { text: L('refunded', 'refunded')", bills, ['words'], ['rows', 'down']);
    console.log(`\n${fail ? '❌' : '✅'} صفحةُ الاشتراك: ${pass} ناجحاً · ${fail} فاشلاً`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ تعذّر التشغيل:', e); process.exitCode = 1; });
