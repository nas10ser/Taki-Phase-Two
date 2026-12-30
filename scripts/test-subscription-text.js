#!/usr/bin/env node
'use strict';
/**
 * test-subscription-text.js — ما يُقال للتاجر عن اشتراكه وسقف مواقعه، وما يُرسله المديرُ حين يمنح (v17.45).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * الجملةُ الواحدة تُكتب مرّةً (`shared/subscriptionText.js`) ويقولها الموقعُ والبوتان. فالاختبارُ هنا على القاعدة لا على
 * النصّ: كلُّ حالٍ ممكنةٍ في كلتا اللغتين، ولا جملةَ تُرسل التاجرَ إلى بابٍ مغلق.
 *
 *  ① ما تعذّر فهمُه من الخادم «لا نعرف» — لا حالٌ مُخمَّنة.
 *  ② كلُّ الأحوال: لغةٌ واحدة · بلا فراغٍ ولا سعر · وطريقٌ يصحّ (التوثيقُ قبل الباقات، ولا باقاتِ لمن لا يلزمه).
 *  ③ ومن يُخصم منه في متجر التطبيقات وهو لا يحتاج اشتراكاً يُقال له كيف يوقفه.
 *  ④ وصفحةُ الاشتراك ورسالةُ القاعدة تقولان الخطوةَ نفسَها.
 *  ⑤ سقفُ المواقع: صيغةُ العدد، والطريقُ الصحيح، بلا «رقِّ باقتك» لمن لا باقاتَ أمامه.
 *  ⑥ منحُ المدير: ما يُرسل للقاعدة هو ما على الشاشة، بآخر اليوم في الرياض.
 *  ⑦ وقائمةُ المتاجر في شاشة التحليل: متى انتهت مدّتُه ومتى توشك.
 *  🔨 وكلُّ فحصٍ تُسقطه كسرةٌ تخصّه.
 */
process.exitCode = 1;

const { read, makeLoader } = require('./lib/realModules');
const { sqlCode } = require('./lib/migrationText');
const { makeBreakOf } = require('./lib/breakOf');

const TEXT = 'shared/subscriptionText.js';
const CAP = 'src/utils/locationCapText.ts';
const GRANT = 'src/utils/subscriptionGrant.ts';
const DASH = 'src/pages/SellerDashboard.tsx';
const [FAQ, TERMS, REFUND] = ['FAQ', 'Terms', 'Refund'].map((f) => `src/pages/legal/${f}.tsx`);
const SQL = sqlCode(read('supabase/migrations/v17_45_subscription.sql'));

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };
const AR = /[\u0600-\u06FF]/;
const BROKEN = /undefined|null|NaN|\[object|\{|\}|\*\*/;
const PRICE = /خصم|تخفيض|وفّر|بدلاً من|٪|%|\bsave \d|discount|تجرب|\btrial\b/i;

/** يُترجَم ملفُّ JavaScript المشترك من نصٍّ، ليُكسر كما يُكسر غيرُه. */
const plain = (src) => { const m = { exports: {} }; new Function('module', 'exports', 'require', src)(m, m.exports, (id) => require(id === './arPlural' ? '../shared/arPlural' : id)); return m.exports; };
/** كلُّ حالٍ يمكن أن يعيدها الخادم: الحالُ × التاريخ × المتجر × التجديد × التوثيق × السقف بعدها × ما بقي. */
const every = () => {
    const out = [];
    const pkg = { id: 2, ar: 'باقة النمو', en: 'Growth', max: 10 };
    for (const required of [true, false]) for (const state of ['exempt', 'paid', 'free_all', 'waiting', 'free_period', 'ended'])
        for (const daysLeft of [null, 0, 1, 2, 5, 11, 45]) for (const [appStore, appRenews] of [[null, false], ['apple', true], ['google', false]])
            for (const renews of [true, false]) for (const needsVerification of [true, false]) for (const locationsAfter of [null, 1, 10]) for (const freeLeft of [null, 0, 1, 2, 30]) {
                if ((state === 'free_all') === required && state !== 'exempt' && state !== 'paid') continue;
                if (state === 'paid' && appRenews && !renews) continue; // شراءٌ يتجدّد «يتجدّد شيءٌ ممّا له» دائماً
                const endsAt = daysLeft === null ? null : '2026-12-25T20:59:59Z';
                // شراءٌ يتجدّد: وحده · أو باقةٌ منّا أطولُ منه · أو تعذّر تحصيلُه (وحده، ومعه باقةٌ منّا أطول)
                const ways = state !== 'paid' || !appRenews ? [{ endsRenews: renews && state === 'paid', renewsAt: null, paymentFailed: false, paidUntil: appStore ? null : endsAt }]
                    : [{ endsRenews: true, renewsAt: endsAt, paymentFailed: false, paidUntil: null }, { endsRenews: false, renewsAt: '2026-12-20T09:00:00Z', paymentFailed: false, paidUntil: endsAt },
                        { endsRenews: false, renewsAt: null, paymentFailed: true, paidUntil: null }, { endsRenews: false, renewsAt: null, paymentFailed: true, paidUntil: endsAt }];
                // وباقةٌ تبدأ بعد الجارية: أضيقُ منها · وأوسع · وبلا مقابلٍ تتجدّد وحدها، ولمتجرها سقفٌ أوسعُ من مواقعها
                const nexts = state === 'paid' && endsAt && !appStore && freeLeft === null
                    ? [null, { id: 1, ar: 'باقة البداية', en: 'Starter', max: 3, cap: 3, startsAt: '2026-12-20T20:59:59Z', startsIn: 12, renews: false }, { id: 5, ar: 'باقة التوسع', en: 'Scale', max: 25, cap: 25, startsAt: '2026-12-20T20:59:59Z', startsIn: 1, renews: false },
                        { id: 3, ar: 'باقة الشركاء', en: 'Partners', max: 3, cap: 12, startsAt: '2026-12-20T20:59:59Z', startsIn: 0, renews: true }] : [null];
                for (const way of ways) for (const nextPkg of nexts) out.push({ required, state, freeDays: 30, freeLeft, endsAt, ...way, nextPkg, daysLeft, pkg: state === 'free_period' ? null : pkg, maxLocations: 10, locationsAfter,
                    appStore, appRenews, renews: nextPkg ? nextPkg.renews : renews && state === 'paid', freeRenewal: nextPkg ? null : renews && !appStore, needsVerification, canPay: true });
            }
    return out;
};
const ALL = every();
/** الاشتراكُ أو الباقةُ «تتجدّد» بلا قيد: يصحّ لاشتراك التطبيق وحده، وما تفعّله الإدارةُ ينتهي في تاريخه. */
const ALL_RENEW = /(?:الاشتراك|الباقة)(?: المدفوعة?)? *و?(?:يتجد|تتجد)|(?:subscription|package) (?:auto-?renews|renews (?:by itself|automatically))/i;

const cases = (patched = {}) => {
    const T = plain(patched[TEXT] ?? read(TEXT));
    const load = makeLoader({ patched, stubs: { '../../../shared/subscriptionText': T } });
    const cap = load(CAP), grant = load(GRANT);
    const raw = (o) => ({ required: true, state: 'paid', free_days: 30, max_locations: 3, ...o });
    const read_ = (o) => T.parseSubscription(raw(o));
    const say = (s, ar) => { const d = T.describeSubscription(s, ar); return { ...d, all: [d.title, ...d.body, ...d.facts.flatMap((f) => [f.label, f.value]), d.when?.label ?? '', d.when?.value ?? ''].join('\n') }; };
    const both = ALL.map((s) => [s, say(s, true), say(s, false)]);
    const NEXT = { id: 2, ar: 'أ', en: 'A', max: 5 }, withNext = both.filter(([s]) => s.nextPkg);
    const leads = (s, d) => (d.next === 'packages' ? s.required && !s.needsVerification && s.state !== 'exempt' && s.state !== 'waiting' : d.next === 'verify' ? s.needsVerification && s.required : d.next === null);
    const stays = (s) => s.state === 'exempt' || (s.state === 'paid' && !s.required);
    const next = (code, lang) => (new RegExp(`WHEN '${code}'\\s+THEN '([^'\\n]*${lang === 'ar' ? '[\\u0600-\\u06FF]' : '[a-z]'}[^'\\n]*)'`, 'g').exec(SQL) ?? [])[1];
    const texts = (code) => [...SQL.matchAll(new RegExp(`WHEN '${code}'\\s+THEN '([^'\\n]+)'`, 'g'))].map((m) => m[1]).map((t) => t.replace(' من صفحة الاشتراك', '').replace(' on the subscription page', ''));
    const ended = (needsVerification) => ALL.find((s) => s.state === 'ended' && s.needsVerification === needsVerification);
    const says = (s, code) => texts(code).length === 2 && [true, false].every((ar) => texts(code).some((t) => T.describeSubscription(s, ar).body.includes(t)));
    const one = (o) => ({ ...ALL.find((s) => s.state === 'paid' && s.required && !s.appStore), renews: false, freeRenewal: null, needsVerification: false, daysLeft: 5, freeLeft: 0, locationsAfter: null, ...o });

    const P = [{ id: 1, max: 3, price: 199.99, discount: 0, durationDays: 30, active: true, ar: 'أ', en: 'A' }, { id: 2, max: 10, price: 100, discount: 25, durationDays: 7, active: true, ar: 'ب', en: 'B' }, { id: 4, max: 2, price: 9, discount: 0, durationDays: 30, active: false, ar: 'ج', en: 'C' }];
    const late = Date.parse('2026-12-24T22:30:00Z'); // الواحدةُ والنصفُ فجرَ الخامس والعشرين في الرياض
    const d = grant.newDraft(P, late, { packageId: 2, price: null, discount: 0, until: null });
    const agreed = grant.newDraft(P, late, { packageId: 1, price: 150, discount: 12.5, until: '2027-03-01' });
    const wrong = (o) => grant.draftProblem({ ...d, ...o }, P, late) ?? '';
    const sent = (o) => grant.grantParams({ ...d, ...o });

    const docs = [FAQ, TERMS, REFUND].map((f) => (patched[f] ?? read(f)).replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/<\/?(?:strong|a|p|li|br)\b[^>]*>/g, '').replace(/\s+/g, ' ')); // وسومُ التنسيق وحدها: `<Bullets items={[…]} />` يحمل النصَّ داخله.
    const apply = SQL.slice(SQL.indexOf('FUNCTION public.admin_apply_subscription(')).split(/CREATE OR REPLACE FUNCTION/)[0];

    const caps = [1, 2, 3, 11, 100].flatMap((n) => [true, false].flatMap((ar) => [cap.capText(n, ar), cap.capFullText(n, ar), cap.trimmedToCapText(n, ar), cap.askMoreInFormText(n, ar), cap.askMoreOnSaveText(n, ar), cap.displayCapText(n, ar),
        ...['form', 'opening', 'elsewhere'].map((w) => cap.dealOverCapText(n + 1, n, w, ar))].map((t) => [ar, t])));

    // السقفُ الذي لم يصل: أثرُ القصّ يُستخرج من اللوحة كما هو ويُشغَّل على عرضٍ في ستّة مواقع (الأساسيُّ وخمسةٌ معه).
    const dash = patched[DASH] ?? read(DASH);
    const capOf = (server) => new Function('serverCap', 'CAP_UNKNOWN', `return ${/const maxLocations = ([^;\n]+);/.exec(dash)[1]};`)(server, cap.CAP_UNKNOWN);
    const spot = dash.indexOf('const allowedExtras = Math.max(0, MAX_LOCATIONS - 1);');
    const effect = dash.slice(dash.lastIndexOf('useEffect(() => {', spot) + 'useEffect(() => {'.length, dash.indexOf('}, [view, MAX_LOCATIONS', spot));
    const trim = (server, user = { userType: 'seller' }) => {
        const out = { kept: 5, said: 0 }, chips = [1, 2, 3, 4, 5].map((n) => ({ key: `k${n}`, branchId: `b${n}` }));
        new Function('view', 'MAX_LOCATIONS', 'extraLocKeys', 'mergedLocationChips', 'currentCandidateKey', 'mainName', 'setExtraLocKeys', '_skipTrimNoticeRef', '_trimNoticeRef', 'editingDealId', 'customAlert', 'trimmedToCapText', 'isRTL', 'chipId', 'user', effect)(
            'form', capOf(server), chips.map((c) => c.branchId), chips, 'main', 'primary', (v) => { out.kept = v.length; }, { current: null }, { current: null }, 'd1', () => { out.said++; }, cap.trimmedToCapText, true, (c) => c.branchId, user);
        return `${out.kept}|${out.said}`;
    };
    const unknown = [true, false].flatMap((ar) => [cap.outOf(2, cap.CAP_UNKNOWN, ar), cap.inUseText(2, cap.CAP_UNKNOWN, ar), cap.askMoreOnSaveText(cap.CAP_UNKNOWN, ar)].map((t) => [ar, t]));

    return {
        trim: trim(null) === '5|0' && trim(10) === '5|0' && trim(6) === '5|0' && trim(3) === '2|1' && trim(3, { userType: 'admin' }) === '5|0',
        capUnknown: unknown.every(([ar, t]) => !/Infinity|∞|[013-9]/.test(t) && !BROKEN.test(t) && (ar || !AR.test(t))) && unknown[2][1].includes('اكتملت مواقع متجرك.') && unknown[5][1].includes('has reached its location limit.')
            && cap.outOf(2, 3, true) === '2 من 3' && cap.outOf(2, 3, false) === '2 of 3' && cap.inUseText(2, 3, true) === 'سقف متجرك 3 مواقع • المستعمل الآن 2' && cap.inUseText(1, 3, false) === 'Your store can use 3 locations • 1 in use now',
        parse: read_({}).maxLocations === 3 && [null, 'x', raw({ state: 'trial' }), raw({ required: 'true' }), raw({ max_locations: null }), raw({ max_locations: 0 })].every((r) => T.parseSubscription(r) === null)
            && read_({ package: { id: 1, ar: '', en: 'Basic', max: 3 } }).pkg.ar === 'Basic' && read_({ package: { ar: 'x' } }).pkg === null && read_({ app_store: 'huawei' }).appStore === null && read_({ can_pay: 1 }).canPay === false
            && JSON.stringify(read_({ next_package: { ...NEXT, starts_at: 'd', starts_in: 4, cap: 9, renews: true } }).nextPkg) === JSON.stringify({ ...NEXT, cap: 9, startsAt: 'd', startsIn: 4, renews: true }) && read_({ next_package: { ...NEXT, starts_at: 'd' } }).nextPkg.cap === 5 && read_({ open_pay: 'c1' }).openPay === 'c1' && read_({}).openPay === null && read_({ next_package: NEXT }).nextPkg === null && read_({}).nextPkg === null && read_({ pay_why: 'closed' }).payWhy === 'closed'
            && ['paidUntil', 'renewsAt', 'endsRenews', 'paymentFailed'].every((k) => { const f = read_({ paid_until: 'p', renews_at: 'r', ends_renews: true, payment_failed: true }); return f[k] === { paidUntil: 'p', renewsAt: 'r', endsRenews: true, paymentFailed: true }[k] && !read_({})[k]; }),
        clean: ALL.length > 5000 && both.every(([, ar, en]) => !BROKEN.test(ar.all + en.all) && !PRICE.test(ar.all + en.all) && !AR.test(en.all) && !/[A-Za-z]/.test(ar.all)),
        leads: both.every(([s, ar, en]) => leads(s, ar) && ar.next === en.next && ar.body.length > 0 && en.body.length === ar.body.length),
        ended: both.filter(([s]) => s.state === 'ended').every(([, ar, en]) => ar.next !== null && ar.all.includes('ولم يُحذف منها شيء') && en.all.includes('Nothing was deleted') && !/بلا حد|حتى \d+ مواقع/.test(ar.all) && !/unlimited|up to/.test(en.all))
            && both.filter(([s]) => s.state === 'free_period').every(([, ar, en]) => ar.all.includes('بلا حد') && en.all.includes('unlimited')),
        // «تتجدّد في» لما يتجدّد وحده، وموعدُ تجديدٍ آخرُ يُقال بيومه، وما تعذّر تحصيلُه لا يُقال عنه «سارٍ» وهو كلُّ ما له
        renewal: both.filter(([s]) => s.state === 'paid' && s.endsAt).every(([s, ar, en]) => ar.when.label === (s.endsRenews && !s.nextPkg ? 'تتجدد في' : 'تنتهي في') && en.when.label === (s.endsRenews && !s.nextPkg ? 'Renews on' : 'Ends on')
            && (!(s.required && s.renewsAt && !s.endsRenews) || (ar.all.includes('يتجدد في 20 ديسمبر 2026') && en.all.includes('renews on 20 December 2026')))),
        failed: [true, false].every((alone) => both.filter(([s]) => s.paymentFailed && s.required && s.endsAt && (s.paidUntil === null) === alone).every(([, ar, en]) => (ar.title === 'تعذّر تجديد اشتراكك') === alone && (en.title === 'Your renewal payment did not go through') === alone
            && (ar.tone === 'soon') === alone && ar.all.includes('حدّث وسيلة الدفع هناك') && en.all.includes('Update your payment method there') && !/يتجدد في|وتجديده/.test(ar.all)))
            && both.some(([s]) => s.paymentFailed && s.required && s.endsAt) && both.filter(([s]) => s.paymentFailed && !s.required).every(([, ar]) => !ar.all.includes('تعذّر')),
        // أبل لا تقول إنه أوقف تجديده، فيُقال له الحالان؛ وجوجل تقول
        stopped: ['apple', 'google'].every((k) => [true, false].every((isRTL) => T.describeSubscription({ ...one({ appStore: k, appRenews: true, renews: true, endsRenews: true }) }, isRTL).body.join(' ').includes(isRTL ? 'وإن كنت أوقفته' : 'If you have already turned renewal off') === (k === 'apple'))),
        appStore: both.filter(([s]) => s.appStore && s.appRenews && stays(s)).every(([, ar, en]) => ar.all.includes('أوقف تجديده من إعدادات جوالك') && /stop/i.test(en.all)),
        after: T.describeSubscription(one({ locationsAfter: 1, freeLeft: 7 }), true).body.join(' ').includes('سقف مواقعك إلى موقع واحد') && !T.describeSubscription(one({ locationsAfter: 10, freeLeft: 7 }), true).body.join(' ').includes('سقف مواقعك'),
        // في البطاقة تاريخان: «تنتهي في» للجارية، وما بعدها باسمه حتى آخره — ولا يُقال «هذا التاريخ» عن أيّهما
        nextSaid: withNext.length > 50 && withNext.every(([s, ar, en]) => {
            const n = s.nextPkg, left = { 12: ['بقي 12 يوماً', '12 days left'], 1: ['تنتهي غداً', 'ends tomorrow'], 0: ['تنتهي اليوم', 'ends today'] }[n.startsIn], fact = (d, l) => d.facts.find((f) => f.label === l)?.value;
            const less = n.cap < s.maxLocations, last = !n.renews && s.required;
            return ar.when.value === `20 ديسمبر 2026 — ${left[0]}` && en.when.value === `20 December 2026 — ${left[1]}` && fact(ar, 'تنتهي في') === ar.when.value && fact(en, 'Ends on') === en.when.value
                && fact(ar, 'وبعدها') === (n.renews ? `«${n.ar}» بلا مقابل، وتتجدد وحدها` : `«${n.ar}» حتى ${T.subDay(s.endsAt, true)}`) && fact(en, 'Then') === (n.renews ? `"${n.en}" at no charge, and it renews by itself` : `"${n.en}" until ${T.subDay(s.endsAt, false)}`)
                && ar.all.includes(`في 20 ديسمبر 2026 يصير لمتجرك حتى ${T.locationsText(n.cap, true)}`) === less && en.all.includes(`On 20 December 2026 your store goes to up to ${T.locationsText(n.cap, false)}`) === less
                && ar.all.includes(`باقتك قبل ${T.subDay(s.endsAt, true)} لتبقى`) === last && en.all.includes(`package before ${T.subDay(s.endsAt, false)} to keep`) === last && !/هذا التاريخ|that date/.test(ar.all + en.all) && (ar.next === null) === !last
                && ar.all.includes('باقتك التالية تبدأ وحدها') === n.renews && en.all.includes('your next package starts by itself') === n.renews;
        }),
        // وحين ينتهيان معاً يُقاس النزولُ من سقف الأخيرة لا من سقف الجارية
        afterBoth: [[3, 3, false], [3, 2, true], [25, 10, true]].every(([cap, to, said]) => {
            const d = T.describeSubscription(one({ endsAt: '2026-12-31T20:59:59Z', freeLeft: 7, locationsAfter: to, nextPkg: { id: 1, ar: 'أ', en: 'A', max: cap, cap, startsAt: '2026-12-20T20:59:59Z', startsIn: 3, renews: false } }), true).body.join(' ');
            return d.includes(`وحين تنتهي باقتاك يعود سقف مواقعك إلى ${T.locationsText(to, true)}`) === said && d.includes('وبعدهما لك مدة مجانية محفوظة') && !/باقتك يعود|وبعدها لك/.test(d);
        }),
        saved: T.describeSubscription(one({ freeLeft: 2 }), true).body.join(' ').includes('مدة مجانية محفوظة: يومان') || T.describeSubscription(one({ freeLeft: 2 }), true).body.join(' ').includes('يومين'),
        soon: T.describeSubscription(one({}), true).tone === 'soon' && T.describeSubscription(one({ daysLeft: 8 }), true).tone === 'ok' && T.describeSubscription(one({ freeLeft: 9 }), true).tone === 'ok',
        day: T.subDay('2026-12-25T21:30:00Z', true) === '26 ديسمبر 2026' && T.subDay('2026-12-25T20:30:00Z', false) === '25 December 2026' && T.leftText(0, true) === 'تنتهي اليوم' && T.leftText(1, true) === 'تنتهي غداً',
        lines: ['exempt', 'free_all', 'waiting', 'paid', 'free_period', 'ended'].every((s) => T.subscriptionLine(s, null, true) && !AR.test(T.subscriptionLine(s, '2026-12-25T00:00:00Z', false))) && T.subscriptionLine('trial', null, true) === '',
        db: says(ended(false), 'choose_then') && says(ended(true), 'verify_then') && !!next('choose_then', 'ar'),
        caps: caps.every(([ar, t]) => !BROKEN.test(t) && !PRICE.test(t) && (ar ? AR.test(t) : !AR.test(t))) && cap.capText(1, true) === 'سقف متجرك موقع واحد' && cap.capText(2, true) === 'سقف متجرك موقعان' && cap.capText(3, true) === 'سقف متجرك 3 مواقع' && cap.capText(11, true) === 'سقف متجرك 11 موقعاً' && cap.capText(100, true) === 'سقف متجرك 100 موقع',
        capWay: caps.every(([, t]) => !/رقِّ|ترقية|upgrade/i.test(t)) && cap.dealOverCapText(2, 1, 'elsewhere', true).includes('منشور في موقعين') && cap.dealOverCapText(3, 1, 'form', false).includes('3 locations') && cap.capFullText(1, true).includes('الموقع نفسه') && !cap.capFullText(3, true).includes('الموقع نفسه'),
        draft: d.packageId === 2 && d.price === 428.57 && d.discount === 25 && d.until === '2027-01-24' && grant.newDraft(P, late, { packageId: 9, price: 7, discount: 7, until: null }).packageId === null && grant.newDraft(P, late, { packageId: null, price: 7, discount: 7, until: null }).price === 199.99 && agreed.price === 150 && agreed.discount === 12.5 && agreed.until === '2027-03-01' && !grant.atCataloguePrice(agreed, P) && grant.atCataloguePrice(d, P) && grant.newDraft(P, late).packageId === 1 && grant.newDraft([], late).packageId === null && grant.netPrice({ price: 199.99, discount: 25 }) === 149.99,
        wrong: wrong({}) === '' && wrong({ until: '2026-12-25' }) === '' && wrong({ until: '2026-12-24' }).includes('مضى') && wrong({ until: '2026-02-30' }) === 'اختر التاريخ.' && wrong({ packageId: 9 }).includes('الباقة') && wrong({ discount: 101 }).includes('النسبة') && wrong({ kind: 'end', until: '' }) === '' && wrong({ kind: 'free', packageId: null }) === '',
        sent: JSON.stringify(sent({ notes: '  ' })) === JSON.stringify({ p_plan: 'premium', p_expires_at: '2027-01-24T23:59:59+03:00', p_package_id: 2, p_amount: 428.57, p_discount: 25, p_notes: null, p_send_notification: true, p_max_branches: null })
            && sent({ kind: 'free' }).p_plan === 'trial' && sent({ kind: 'free' }).p_amount === 0 && sent({ kind: 'free' }).p_package_id === null && sent({ kind: 'exempt' }).p_expires_at === null && sent({ kind: 'exempt' }).p_plan === 'premium' && sent({ kind: 'exempt' }).p_package_id === null
            && sent({ kind: 'end' }).p_plan === 'free' && sent({ kind: 'end' }).p_send_notification === false && grant.ownStorePackage(3).p_package_id === 3 && grant.ownStorePackage(3).p_amount === 0,
        legal: /auto_renew = false, subscription_canceled_at = NULL/.test(apply) && docs.every((d) => !ALL_RENEW.test(d) && /ينتهي في تاريخه|تنتهي في تاريخها/.test(d) && d.includes('ends on its date') && /من داخل التطبيق[^.]{0,40}يتجد/.test(d) && /inside the app[^.]{0,40}renews/.test(d)),
        // «تذكير» لما تُرسله القاعدةُ وحده: تجديدُ ما اشتُري من التطبيق، ونهايةٌ يتوقّف بعدها شيء — وصفحتُنا توقف ما يتجدّد عندنا
        remind: [docs[0], docs[2]].every((d) => /تذكير قبل أن يتجد[^.]{0,40}من التطبيق، وقبل أن تنتهي باقت[^.]{0,20}إن كانت عروض[^.]{0,60}أو ينزل سقف مواقع/.test(d)
            && /reminder before what (?:you|they) bought in the app renews, and before (?:your|their) package ends if (?:your|their) offers will stop appearing afterwards or (?:your|their) location limit will go down\./.test(d)
            && !/تذكير[^.]{0,20}التجديد أو|before a renewal or|قبل كلّ تجديد(?! يُحصَّل)|every renewal(?! that is charged)/.test(d))
            && !/الإيقاف من صفحتنا، والرد|turning renewal off from our/.test(docs[2]) && /خطأٍ تقنيّ منّا[^.]{0,60}عبر بوّابة الدفع لدينا وحده/.test(docs[2]) && /technical error on our side[^.]{0,70}only to what was paid through our own payment gateway/.test(docs[2]),
        states: ['exempt', 'paid', 'free_all', 'waiting', 'free_period', 'ended'].every((s) => AR.test(grant.stateLabel(s).label)) && grant.stateLabel('toString') === null && grant.stateLabel(null) === null,
    };
};
const NAMES = {
    remind: '⑦ ولا يُوعَد بتذكيرٍ لا يُرسَل، ولا يُنفى إيقافُ التجديد من صفحتنا', legal: '⑦ والوثائقُ الثلاث: يتجدّد ما اشتُري من التطبيق، وما تفعّله الإدارةُ ينتهي في تاريخه',
    renewal: '② «تتجدّد في» لما يتجدّد وحده، وموعدُ تجديدٍ غيرُه يُقال بيومه', failed: '② وما تعذّر تحصيلُه وهو كلُّ ما له لا يُقال عنه «سارٍ»', stopped: '② ومشتركُ أبل يُقال له الحالان: إن تجدّد وإن كان أوقفه',
    trim: '⑤ وعرضٌ في ستّة مواقعَ لا يُنزع منه شيءٌ قبل أن يصل السقف، ويُنزع ما زاد عليه حين يصل', capUnknown: '⑤ وسقفٌ لم يصل لا يُكتب له رقم',
    parse: '① ما لا يُفهم «لا نعرف»، والناقصُ لا يُخمَّن', clean: `② ${ALL.length} حالاً بلغتين: لغةٌ واحدة، بلا فراغٍ ولا سعر`, leads: '② والطريقُ يصحّ لكلّ حال: التوثيقُ أوّلاً، ولا باقاتِ لمن لا يلزمه', ended: '② ومن انتهت مدّتُه يعرف أن شيئاً لم يُحذف وأين يذهب',
    appStore: '③ ومن يُخصم منه في متجر التطبيقات بلا حاجة يُقال له كيف يوقفه', after: '② ومن ينزل سقفُه بعدها يُقال له إلى كم — ومن لا ينزل لا يُخوَّف', nextSaid: '② ومن دفع باقةً تبدأ بعد الجارية يُقال له متى تبدأ، والأضيقُ وحدها يُقال معها إلى كم ينزل', afterBoth: '② وحين تنتهيان معاً يُقال ما ينزل عن سقف الأخيرة', saved: '② والأيّامُ المحفوظةُ بعد الباقة تُذكر', soon: '② والتنبيهُ لمن عليه أن يختار قريباً وحده',
    day: '② والتاريخُ بيوم الرياض', lines: '② والسطرُ المختصر لكلّ حال', db: '④ والخطوةُ في الرسالة هي الخطوةُ في الصفحة', caps: '⑤ سقفُ المواقع بصيغة عدده، بلغتين', capWay: '⑤ ولا يُنصح بترقيةٍ قد لا تكون، ولكلّ موضعٍ خطوتُه',
    draft: '⑥ النموذجُ يبدأ بباقة المتجر وسعرِها الشهريّ وتاريخ الرياض', wrong: '⑥ ويومٌ مضى أو تاريخٌ لا وجودَ له يُرفض قبل الإرسال', sent: '⑥ وما يُرسل هو ما على الشاشة، إلى آخر اليوم', states: '⑥ ولكلّ حالٍ اسمُها، والمجهولُ بلا اسم',
};

(async () => {
    console.log('\nنصوصُ الاشتراك وسقفِ المواقع ومنحِ المدير');
    const now = cases();
    for (const k of Object.keys(NAMES)) check(NAMES[k], now[k] === true);
    check('وكلُّ حالةٍ لها اسمُها', Object.keys(now).sort().join() === Object.keys(NAMES).sort().join());

    console.log('\n🔨 كسرات');
    const breakOf = makeBreakOf(check);
    const src = Object.fromEntries([TEXT, CAP, GRANT, DASH, FAQ, TERMS, REFUND].map((f) => [f, read(f)]));
    const on = (file, name, from, to, fell) => breakOf(name, src[file], from, to, (s) => cases({ [file]: s }), fell, Object.keys(NAMES).filter((k) => !fell.includes(k)));
    for (const run of [
        on(TEXT, 'ما لا يتجدّد يُقال عنه «تتجدّد في» لأن غيرَه يتجدّد (كما كان)', "s.state === 'paid' && s.endsRenews;", "s.state === 'paid' && s.renews;", ['renewal']),
        on(TEXT, 'موعدُ تجديد مشتراه لا يُقال', 's.renewsAt && !s.endsRenews ? subDay', 'false ? subDay', ['renewal']),
        on(TEXT, 'ما تعذّر تحصيلُه يُقال عنه «سارٍ»', 'const failed = s.required && s.paymentFailed && s.endsAt !== s.paidUntil;', 'const failed = false;', ['failed']),
        on(TEXT, 'ومن له باقةٌ منّا أطولُ يُقال له «تعذّر»', ' && s.endsAt !== s.paidUntil;', ';', ['failed']),
        on(TEXT, 'ولا يُقال له ماذا يفعل', 'else if (s.paymentFailed)', 'else if (false)', ['failed']),
        on(TEXT, 'من أوقف تجديدَه في أبل يُقال له «تتجدّد» وحدها', "(s.appStore === 'apple' ? L(' وإن كنت", "(false ? L(' وإن كنت", ['stopped']),
        on(TEXT, 'مفتاحٌ لا يُقرأ', 'paymentFailed: r.payment_failed === true,', 'paymentFailed: false,', ['parse']),
        on(TEXT, 'سقفٌ لم يصل يُعدّ صفراً', 'if (max === null || max < 1) return null;', '', ['parse']),
        on(TEXT, 'من انتهت مدّتُه وهو غيرُ موثَّقٍ يُرسَل إلى الباقات', "body, facts, when, next: s.needsVerification ? 'verify' : 'packages' };\n    }", "body, facts, when, next: 'packages' };\n    }", ['leads']),
        on(TEXT, 'المعفى يُخصم منه ولا يُقال له', 'if (s.appStore && s.appRenews)', 'if (false)', ['appStore']),
        on(TEXT, '«العروض: بلا حد» لمن عروضُه متوقّفة', "if (s.state !== 'ended') facts.push({ label: L('العروض والحجوزات'", "facts.push({ label: L('العروض والحجوزات'", ['ended']),
        on(TEXT, 'التاريخُ بتوقيت لندن', "timeZone: 'Asia/Riyadh'", "timeZone: 'UTC'", ['day']),
        on(TEXT, 'سقفٌ لا ينزل يُقال إنه ينزل', 's.locationsAfter < lastCap', 's.locationsAfter <= lastCap', ['after', 'afterBoth']),
        on(TEXT, 'الباقةُ التاليةُ لا تُذكر', "const after = s.state === 'paid' && s.endsAt ? s.nextPkg : null;", 'const after = null;', ['nextSaid', 'renewal', 'leads', 'afterBoth']),
        on(TEXT, 'سقفُها الأوسعُ يُقال إنه نزول', 'after.cap < s.maxLocations)', 'after.cap !== s.maxLocations)', ['nextSaid']),
        on(TEXT, 'ومواقعُ الباقة تُقال مواقعَ المتجر', 'cap: num(r.next_package.cap) ?? next.max', 'cap: next.max', ['parse']),
        on(TEXT, 'وما يتجدّد وحده يُقال إنه ينتهي', 'value: after.renews ? L(', 'value: false ? L(', ['nextSaid']),
        on(TEXT, 'وصاحبُ ما يتجدّد يُطالَب بالاختيار', 'const renews = after ? after.renews : s.renews;', 'const renews = after ? false : s.renews;', ['nextSaid']),
        on(TEXT, 'و«هذا التاريخ» وفي البطاقة تاريخان', 'const by = after ? L(subDay(s.endsAt, true), subDay(s.endsAt, false)) : ', 'const by = ', ['nextSaid']),
        on(TEXT, 'ونهايةُ الاثنتين تُقاس بسقف الجارية', 'const lastCap = after ? after.cap ?? s.maxLocations : s.maxLocations;', 'const lastCap = s.maxLocations;', ['afterBoth']),
        on(TEXT, 'باقةٌ تاليةٌ بلا يومِ بدايةٍ تُعرض', 'next && str(r.next_package.starts_at)', 'next', ['parse']),
        on(TEXT, 'الأيّامُ المحفوظةُ لا تُذكر فيُستعجل بالاختيار', 'const kept = last && s.required ? s.freeLeft || 0 : 0;', 'const kept = 0;', ['after', 'saved', 'soon', 'afterBoth']),
        on(TEXT, 'الصفحةُ تقول غيرَ ما في الرسالة', 'بعد اختيار باقتك أعد تفعيل كل عرض من', 'بعد اختيار باقتك تعود عروضك من', ['db']),
        on(FAQ, 'الأسئلةُ تقول إن كلَّ اشتراكٍ يتجدّد (كما كان)', 'a: <p>ما تشتريه من داخل التطبيق (App Store أو Google Play) <strong>يتجدّد', 'a: <p>الاشتراك المدفوع <strong>يتجدّد', ['legal']),
        on(TERMS, 'والشروطُ الإنجليزيّة كذلك', 'what was bought inside the app renews unless', 'the subscription auto-renews unless', ['legal']),
        on(FAQ, 'تذكيرٌ قبل كلّ نهاية (كما كان)', 'قبل أن يتجدّد ما اشتريته من التطبيق، وقبل أن تنتهي باقتك إن كانت عروضك ستتوقّف عن الظهور بعدها أو ينزل سقف مواقعك.', 'قبل التجديد أو النهاية بعدّة أيام.', ['remind']),
        on(FAQ, 'وبالإنجليزيّة وحدها', ' before what you bought in the app renews, and before your package ends if your offers will stop appearing afterwards or your location limit will go down.', ' before a renewal or an end.', ['remind']),
        on(REFUND, 'وتذكيرٌ قبل كلّ تجديدٍ ولو بلا مقابل', 'every renewal that is\n                            charged.', 'every renewal.', ['remind']),
        on(REFUND, 'وصفحتُنا لا توقف إلّا ما دُفع عندنا (كما كان)', 'Refunds for a technical error', 'turning renewal off from our page, and refunds for a technical error', ['remind']),
        on(REFUND, 'وسياسةُ الاسترداد لا تقول إن ما فعّلته الإدارةُ ينتهي', '، وما دُفع مرة واحدة أو فعّلته الإدارة للتاجر ينتهي في تاريخه ولا يتجدَّد وحده', '', ['legal']),
        on(DASH, 'السقفُ يُخمَّن ثلاثةً حتى يصل', 'serverCap ?? CAP_UNKNOWN', 'serverCap ?? 3', ['trim']),
        on(DASH, 'ما زاد على السقف يبقى مختاراً والقاعدةُ سترفضه', 'setExtraLocKeys(extraLocKeys.includes(mainName) ? [mainName, ...trimmed] : trimmed);', '', ['trim']),
        on(CAP, 'السقفُ المجهولُ يُكتب «Infinity»', 'cap === CAP_UNKNOWN ? `${used}` : isRTL', 'isRTL', ['capUnknown']),
        on(CAP, 'المفردُ يُكتب رقماً', 'arCount(n, LOCATIONS, genitive)', '`${n} مواقع`', ['caps', 'capWay']),
        on(GRANT, 'اليومُ بتوقيت لندن: منحُ الليل ينقص يوماً', 'const RIYADH_MS = 3 * 60 * 60 * 1000;', 'const RIYADH_MS = 0;', ['draft', 'wrong', 'sent']),
        on(GRANT, 'المنحُ ينتهي أوّلَ اليوم لا آخرَه', 'T23:59:59+03:00', 'T00:00:00+03:00', ['sent']),
        on(GRANT, 'سعرُ الأسبوع يُسجَّل شهريّاً', '* 30 / Math.max(1, p.durationDays)', '', ['draft', 'sent']),
        on(GRANT, 'تاريخٌ لا وجودَ له يمرّ', ".toISOString().slice(0, 10) === d;", '.toISOString().slice(0, 10) !== null;', ['wrong']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} نصوصُ الاشتراك: ${pass} نجح · ${fail} فشل`);
    process.exitCode = fail ? 1 : 0;
})();
