#!/usr/bin/env node
/**
 * اشتراكُ التاجر داخل تطبيقَي المتجرين كما يراه ويضغطه (v17.45).
 * ═══════════════════════════════════════════════════════════════════════════
 * الشاشةُ وطبقةُ الشراء (`src/native/iap.ts`) تُشغَّلان كما تُشحنان؛ وإضافةُ الجوّال ودالّةُ التحقّق وحدهما وهميّتان،
 * وتجيبان بأشكال أجوبتهما الحقيقيّة. والمُثبَت:
 *   · لا يُباع اشتراكٌ لمن لا ينتفع به (غيرُ موثَّق) ولا لمن له اشتراكٌ جارٍ لا يستطيع هذا الجهازُ تبديلَه (خصمان).
 *   · الترتيب: شراءٌ ⇐ تحقّقُ خادمنا ⇐ إقرارٌ عند المتجر ⇐ قراءةُ الحالة. ولا «فعّالة» قبل جواب الخادم.
 *   · لكلّ نتيجةٍ جملة، والمنقطعُ لا يُقال عنه «لم نجهّزها».
 *   · سعرُ المتجر حرفياً، ولا كلمةَ عن شراءٍ من خارج التطبيق، والاستعادةُ والشروطُ حاضرتان (بنود أبل ٣٫١٫١ و٣٫١٫٢).
 * ولا يُثبت هذا الملفُّ شراءً حقيقيّاً: ذاك من بيئة اختبار المتجر على جهازٍ وحدها.
 */
'use strict';
const React = require('react');
const { makeLoader, live, read } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
const { ROWS, CATALOGUE, row, pkg, END } = require('./lib/subscriptionHarness');

process.exitCode = 1;
let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const SCREEN = 'src/components/seller/StoreSubscription.tsx';
const IAP = 'src/native/iap.ts';
const AR = /[؀-ۿ]/;
const h = React.createElement;

const GOODS = [
    { productId: 'taki.basic', title: 'Basic', description: 'Up to 3 locations', priceLabel: 'SAR 249.99' },
    { productId: 'taki.growth', title: 'Growth', description: 'Up to 10 locations', priceLabel: 'SAR 379.99' },
];
const DONE = { data: { success: true, expires_at: END, max_branches: 10 }, error: null };
/** ردٌّ غيرُ ٢xx كما تُسلّمه مكتبةُ الدوالّ: بياناتٌ فارغةٌ والجسمُ في `context`. */
const refusal = (body) => ({ data: null, error: { message: 'Edge Function returned a non-2xx status code', context: { json: async () => body } } });

const open = async (o = {}, patched = {}) => {
    const w = {
        os: 'ios', isRTL: true, sub: ROWS.period, answer: true, goods: GOODS, bought: { transactionId: 'T1' }, kept: { transactionId: 'T0' }, verify: DONE,
        settings: { data: { value: { 'taki.basic': { package_id: 1 }, 'taki.growth': { package_id: 2 } } }, error: null }, finish: null,
        log: [], asked: [], went: [], ...o,
    };
    const say = async (name, arg, v) => { w.log.push([name, arg]); if (v instanceof Error) throw v; return typeof v === 'function' ? v() : v; };
    const plugin = {
        products: ({ productIds }) => say('products', productIds, w.goods instanceof Error ? w.goods : { products: w.goods.filter((g) => productIds.includes(g.productId)) }),
        purchase: ({ productId }) => say('purchase', productId, w.bought),
        restore: () => say('restore', null, w.kept),
        finalizePurchase: (ref) => say('finalize', ref.transactionId || ref.purchaseToken, w.finish),
    };
    const device = { isNative: () => true, nativePlatform: () => w.os };
    const load = makeLoader({
        stubs: {
            '@capacitor/core': { registerPlugin: (name) => { if (name !== 'TakiIap') throw new Error(name); return plugin; } },
            'native/capacitor': device, capacitor: device,      // الشاشةُ تستورده باسم المجلّد، وطبقةُ الشراء بجوارها
            'context/AppContext': { useApp: () => ({ customConfirm: async (m) => { w.asked.push(m); return w.answer; } }) },
            'react-router-dom': { useHistory: () => ({ push: (p) => w.went.push(p) }), Link: ({ to, children, className }) => h('a', { href: to, className }, children) },
            'services/supabaseClient': { supabase: {
                from: (t) => ({ select: () => ({ eq: (_c, key) => ({ maybeSingle: async () => {
                    if (t !== 'platform_settings' || key !== 'iap_products') throw new Error(`قراءةٌ لا تُتوقَّع: ${t}.${key}`);
                    w.log.push(['settings', key]); return w.settings;
                } }) }) }),
                functions: { invoke: (fn, { body }) => { if (fn !== 'iap-verify') throw new Error(fn); return say('verify', JSON.stringify(body), w.verify); } },
            } },
        },
        patched,
    });
    w.ui = live(load(SCREEN).default, { sub: load('src/utils/subscription').parseSubscription(w.sub), isRTL: w.isRTL, onActivated: async () => { w.log.push(['reload', null]); } });
    await w.ui.settle();
    w.did = () => w.log.filter(([n]) => !/^settings$|^products$/.test(n)).map(([n, a]) => (a === null ? n : `${n} ${a}`)).join(' | ');
    w.links = () => w.ui.all((e) => e.type === 'a').map((e) => e.props.href).join();
    return w;
};
const tap = async (w, label) => { if (w.ui.buttons(label).length) await w.ui.press(label); return w; };
const google = (k, over = {}) => row('paid', { package: pkg(1), ends_at: END, days_left: 20, app_store: k, app_renews: true, renews: true, ...over });

/* ══ ① من يُعرض عليه الشراء ══════════════════════════════════════════════ */
const who = async (patched = {}) => {
    const at = (sub, o = {}) => open({ sub, ...o }, patched);
    const verify = await at(ROWS.waiting); const words = verify.ui.text(); await tap(verify, 'وثّق متجرك');
    const [gOnIos, aOnAndroid, gOnAndroid, own] = [await at(google('google')), await at(google('apple'), { os: 'android' }), await at(google('google'), { os: 'android' }), await at(google('apple'))];
    const sells = (w) => w.ui.buttons('اشترك الآن').length + w.ui.buttons('غيّر إلى هذه الباقة').length;
    const fresh = await Promise.all(['period', 'ended', 'paid', 'gift'].map((k) => at(ROWS[k])));
    return {
        verify: /وثّق متجرك أولاً/.test(words) && sells(verify) === 0 && verify.went.join() === '/seller?tab=form' && !/249|379/.test(words) && !verify.log.length,
        other: sells(gOnIos) === 0 && sells(aOnAndroid) === 0 && /تطبيق Google Play ← صورة حسابك/.test(gOnIos.ui.text()) && /الإعدادات ← اسمك ← الاشتراكات/.test(aOnAndroid.ui.text()) && /خصمين/.test(gOnIos.ui.text()),
        google: sells(gOnAndroid) === 0 && /ثم اختر غيرها من هنا حين تنتهي/.test(gOnAndroid.ui.text()),
        apple: own.ui.buttons('غيّر إلى هذه الباقة').length === 1 && (own.ui.text().match(/✓ باقتك الحالية/g) || []).length === 1 && own.ui.buttons('اشترك الآن').length === 0,
        sells: fresh.every((w) => w.ui.buttons('اشترك الآن').length === 2),
        restore: [verify, gOnIos, aOnAndroid, gOnAndroid, own, ...fresh].every((w) => w.ui.ready('استعادة المشتريات')),
    };
};
const WHO = {
    verify: 'غيرُ موثَّق: لا سعرَ ولا زرَّ شراء، وطريقُه «وثّق متجرك»', other: 'اشتراكُه من المتجر الآخر: لا شراءَ من هنا، ويُقال أين يُدار',
    google: 'وعلى أندرويد لا يُشترى فوق اشتراكٍ جارٍ', apple: 'وعلى آيفون تُبدَّل الباقةُ من المجموعة نفسِها، والحاليّةُ مُعلَّمة',
    sells: 'ومن يحتاج باقةً يشتريها', restore: '«استعادة المشتريات» حاضرةٌ في كلّ حال',
};

/* ══ ② القائمة ═══════════════════════════════════════════════════════════ */
const list = async (patched = {}) => {
    const at = (o = {}) => open(o, patched);
    const w = await at(); const x = w.ui.text();
    const lost = await at({ settings: { data: null, error: { message: 'TypeError: Failed to fetch' } } }); const lostText = lost.ui.text();
    lost.settings = w.settings; await tap(lost, 'إعادة المحاولة');
    const store = await at({ goods: new Error('query_failed') });
    const none = await at({ settings: { data: null, error: null } });
    const empty = await at({ goods: [] });
    const en = [];
    for (const os of ['ios', 'android']) for (const sub of [ROWS.waiting, ROWS.period, ROWS.paid, google('apple'), google('google')]) en.push((await at({ os, sub, isRTL: false })).ui.text());
    for (const o of [{ goods: [] }, { goods: new Error('x') }, { settings: { data: null, error: null } }]) en.push((await at({ ...o, isRTL: false })).ui.text());
    return {
        price: /SAR 249\.99/.test(x) && /SAR 379\.99/.test(x) && !CATALOGUE.some((p) => x.includes(String(p.price)) && p.price > 0) && !/ر\.س|ضريبة/.test(x),
        silent: ![x, ...en].some((s) => /موقعنا|من الموقع|المتصفح|takisa|website|browser/i.test(s)),
        terms: w.links() === '/terms,/privacy' && /يتجدد وحده بالسعر نفسه حتى تلغيه/.test(x) && /للإلغاء: الإعدادات ← اسمك ← الاشتراكات/.test(x),
        lost: /تعذّر جلب الباقات من المتجر/.test(lostText) && !/نجهّزها/.test(lostText) && lost.ui.buttons('اشترك الآن').length === 2,
        store: /تعذّر جلب الباقات من المتجر/.test(store.ui.text()) && !/query_failed/.test(store.ui.text()),
        none: /الباقات غير متاحة للشراء الآن/.test(none.ui.text()), empty: /لا باقات متاحة في المتجر الآن/.test(empty.ui.text()),
        english: en.every((s) => s.length > 20 && !AR.test(s)),
    };
};
const LIST = {
    price: 'السعرُ كما كتبه المتجر: لا سعرَ من عندنا ولا ضريبةَ فوقه', silent: 'ولا كلمةَ عن شراءٍ من خارج التطبيق',
    terms: 'والإفصاحُ والشروطُ والخصوصيةُ وطريقُ الإلغاء مكتوبة', lost: 'وانقطاعُ الشبكة يُقال كما هو (لا «نجهّزها»)، والإعادةُ تجلب',
    store: 'وتعذّرُ المتجر كذلك، بلا رمز', none: 'وما لم يُربط بعد يُقال', empty: 'وما لم يعتمده المتجرُ يُقال', english: 'وبالإنجليزيّة لا حرفَ عربيّ في أيّ حال',
};

/* ══ ③ الشراء والاستعادة ═════════════════════════════════════════════════ */
const pay = async (patched = {}) => {
    const at = (o = {}) => open(o, patched);
    const one = { goods: [GOODS[0]] };
    const buy = async (o) => tap(await at({ ...one, ...o }), 'اشترك الآن');
    const ios = await buy({}), android = await buy({ os: 'android', bought: { purchaseToken: 'P1' } });
    const over = await buy({ sub: ROWS.gift }), no = await buy({ sub: ROWS.gift, answer: false });
    const unfinished = await buy({ finish: new Error('ack failed') });
    const back = await tap(await at({ sub: ROWS.waiting }), 'استعادة المشتريات');
    let gate; const slow = await at({ goods: GOODS, bought: () => new Promise((r) => { gate = r; }) });
    const cards = slow.ui.buttons('اشترك الآن'); cards[0].props.onClick(); await slow.ui.settle();
    const locked = slow.ui.buttons('جاري الشراء').length === 1 && slow.ui.all((e) => e.type === 'button').every((b) => b.props.disabled === true);
    gate({ transactionId: 'T1' }); await slow.ui.settle(8);
    return {
        order: ios.did() === 'purchase taki.basic | verify {"platform":"apple","transactionId":"T1"} | finalize T1 | reload' && /✅ باقتك فعّالة\./.test(ios.ui.text()) && ios.asked.length === 0,
        android: android.did() === 'purchase taki.basic | verify {"platform":"google","purchaseToken":"P1"} | finalize P1 | reload',
        ask: /سارية حتى 31 ديسمبر 2026\. الشراء الآن يُحصَّل اليوم/.test(over.asked[0] || '') && /^purchase/.test(over.did()) && no.asked.length === 1 && no.did() === '',
        ack: /✅ باقتك فعّالة\./.test(unfinished.ui.text()) && /reload$/.test(unfinished.did()),
        restore: back.did() === 'restore | verify {"platform":"apple","transactionId":"T0"} | finalize T0 | reload' && /✅ باقتك فعّالة\./.test(back.ui.text()),
        locked: locked && /reload$/.test(slow.did()),
    };
};
const PAY = {
    order: 'شراءٌ ⇐ تحقّقُ خادمنا ⇐ إقرارٌ عند المتجر ⇐ قراءةُ الحالة، ثمّ «فعّالة»', android: 'وعلى أندرويد بتوكن الشراء',
    ask: 'ومن له باقةٌ منّا سارية يُسأل بتاريخها قبل الخصم، ومن تراجع لا يُشترى له', ack: 'وإقرارٌ تعذّر لا يُنكر اشتراكاً فُعّل',
    restore: 'والاستعادةُ تمرّ بالخادم نفسِه — ولغير الموثَّق أيضاً', locked: 'وأثناء الشراء كلُّ زرٍّ مقفل',
};

/* ══ ④ كلُّ نتيجةٍ جملة ══════════════════════════════════════════════════ */
const RESULTS = [
    ['أغلق ورقةَ المتجر', { bought: { state: 'cancelled' } }, /أُلغيت العملية/, 0], ['ألغى (استثناء)', { bought: new Error('USER_CANCELLED') }, /أُلغيت العملية/, 0],
    ['المتجرُ لا يجيب', { bought: new Error('billing_unavailable') }, /متجر التطبيقات غير متاح الآن/, 0], ['بلا مرجع', { bought: {} }, /متجر التطبيقات غير متاح الآن/, 0],
    ['معلَّق عند المتجر', { bought: { state: 'pending', transactionId: 'T9' }, verify: { data: { error: 'not_active', status: 'pending' }, error: null } }, /قيد المعالجة عند المتجر/, 1],
    ['معلَّقٌ بلا مرجع', { bought: { state: 'pending' } }, /قيد المعالجة عند المتجر/, 0],
    ['منتجٌ لم يُربط', { verify: refusal({ error: 'unmapped_product' }) }, /غير مربوطة بعد/, 1], ['مفاتيحُ المتجر ناقصة', { verify: refusal({ error: 'APPLE_NOT_CONFIGURED' }) }, /غير متاح الآن، ولم يُخصم شيء/, 1],
    ['حسابٌ آخر', { verify: { data: { error: 'owned_by_another_account' }, error: null } }, /مسجّل لحساب آخر/, 1], ['مبلغٌ أُعيد', { verify: { data: { error: 'revoked' }, error: null } }, /أعاد إليك المتجر/, 1],
    ['انتهى عند المتجر', { verify: { data: { error: 'expiry_in_past' }, error: null } }, /لا اشتراك سارياً/, 1], ['خطأٌ لا نعرفه', { verify: { data: { error: 'boom_code' }, error: null } }, /تعذّر التحقق من الشراء/, 1],
    ['انقطع قبل التحقّق', { verify: { data: null, error: { message: 'Failed to send a request to the Edge Function' } } }, /ولا تشترِ مرة ثانية/, 1],
];
const results = async (patched = {}) => {
    const out = { sentence: [], silent: [], english: [] };
    for (const [name, o, want, verified] of RESULTS) {
        const w = await tap(await open({ goods: [GOODS[0]], ...o }, patched), 'اشترك الآن'); const x = w.ui.text();
        if (!want.test(x)) out.sentence.push(name);
        if (/فعّالة/.test(x) || /reload|finalize/.test(w.did()) || w.log.filter(([n]) => n === 'verify').length !== verified || /[a-z]+_[a-z]+|non-2xx|Edge Function/i.test(x)) out.silent.push(name);
        const en = await tap(await open({ goods: [GOODS[0]], ...o, isRTL: false }, patched), 'Subscribe');
        const note = en.ui.all((e) => e.props.role === 'status').length;
        if (note !== 1 || AR.test(en.ui.text())) out.english.push(name);
    }
    const nothing = await tap(await open({ kept: {} }, patched), 'استعادة المشتريات');
    return {
        sentence: out.sentence.length === 0, silent: out.silent.length === 0, english: out.english.length === 0,
        nothing: /لا اشتراك سارياً على حسابك في المتجر/.test(nothing.ui.text()) && nothing.did() === 'restore', names: out,
    };
};
const RESULT = {
    sentence: `${RESULTS.length} نتيجةً: لكلٍّ جملتُها`, silent: 'ولا رمزَ خامّاً، ولا «فعّالة»، ولا إقرارَ عند المتجر لشراءٍ لم يُفعَّل',
    english: 'وبالإنجليزيّة كذلك', nothing: 'واستعادةٌ لم تجد شيئاً تقول ذلك ولا تسأل الخادم',
};

(async () => {
    const part = async (title, cases, names) => {
        console.log(`\n${title}`); const got = await cases();
        for (const [k, name] of Object.entries(names)) check(name, got[k], got.names && JSON.stringify(got.names));
    };
    await part('① من يُعرض عليه الشراء', who, WHO);
    await part('② القائمة', list, LIST);
    await part('③ الشراء والاستعادة', pay, PAY);
    await part('④ كلُّ نتيجةٍ جملة', results, RESULT);

    console.log('\n🔨 كلُّ وعدٍ يُكسر وحده فيسقط');
    const breakOf = makeBreakOf(check);
    const broken = (name, file, from, to, cases, mustFail, mustPass) => breakOf(name, read(file), from, to, (s) => cases({ [file]: s }), mustFail, mustPass)();
    await broken('غيرُ الموثَّق يدفع ولا ينشر', SCREEN, "    sub.needsVerification ? 'verify'\n    : sub.appStore", '    sub.appStore', who, ['verify'], ['other', 'google', 'apple', 'sells']);
    await broken('اشتراكٌ ثانٍ من متجرٍ آخر', SCREEN, "sub.appStore && sub.appStore !== (ios ? 'apple' : 'google') ? 'other_store'", "false ? 'other_store'", who, ['other'], ['verify', 'google', 'sells']);
    await broken('اشتراكان على أندرويد', SCREEN, "sub.appStore === 'google' ? 'google_running'", "false ? 'google_running'", who, ['google'], ['other', 'apple']);
    await broken('الاستعادةُ تختفي حيث يُمنع الشراء', SCREEN, '                )}\n                {restoreButton}', '                )}', who, ['restore'], ['verify', 'sells']);
    await broken('انقطاعٌ يُقرأ «لم تُربط»', IAP, '    if (error) throw new Error(error.message);\n', '', list, ['lost'], ['none', 'store']);
    await broken('سعرٌ يُصاغ عندنا', SCREEN, '{p.priceLabel}</div>', "{p.priceLabel.replace('SAR', 'ر.س')}</div>", list, ['price', 'english'], ['terms', 'lost']);
    await broken('الشروطُ والخصوصيةُ تسقطان', SCREEN, '<Link to="/privacy"', '<Link to="/"', list, ['terms'], ['price']);
    await broken('خصمٌ بلا سؤالِ من له باقة', SCREEN, "!sub.appStore && sub.endsAt) {", "!sub.appStore && !sub.endsAt) {", pay, ['ask'], ['order', 'android']);
    await broken('التراجعُ يشتري', SCREEN, 'Continue?`))) return;', 'Continue?`))) { /* */ }', pay, ['ask'], ['order']);
    await broken('الحالةُ لا تُقرأ بعد الشراء', SCREEN, 'if (r.ok) await onActivated();', '', pay, ['order', 'restore'], ['ask']);
    await broken('زرٌّ حيٌّ أثناء الشراء', SCREEN, 'setNote(null); setBusy(key);', 'setNote(null); void key;', pay, ['locked'], ['order', 'restore']);
    await broken('إقرارٌ عند المتجر لشراءٍ رفضه الخادم', IAP, "    if (code === 'unmapped_product')", "    await (await plugin())?.finalizePurchase(ref);\n    if (code === 'unmapped_product')", results, ['silent'], ['sentence']);
    await broken('رمزُ الخادم يضيع', IAP, "if (res && typeof res.json === 'function') payload = await res.json();", '', results, ['sentence'], ['nothing']);
    await broken('«فعّالة» قبل أن يُفعَّل', SCREEN, "const text = r.ok ? [", "const text = r.ok || r.code === 'pending' ? [", results, ['sentence', 'silent'], ['nothing']);
    console.log(`\n${fail ? '❌' : '✅'} الاشتراكُ داخل التطبيق: ${pass} ناجحاً · ${fail} فاشلاً`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ تعذّر التشغيل:', e); process.exitCode = 1; });
