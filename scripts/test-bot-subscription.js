/**
 * test-bot-subscription.js — اشتراكُ المتجر وباقاتُه في البوتين (v17.45)
 * ═══════════════════════════════════════════════════════════════════
 * يُشغّل `server/lib/subscriptionScreen.js` بنصوصه الحقيقيّة وباللغتين، ويحرس ما وقع قبلها: حالةٌ تُستنتج من
 * اسم الباقة وتاريخها · «رقِّ باقتك» وتاكي مجّانيّةٌ للجميع · باقةٌ مدفوعةٌ يعِد البوتُ بتفعيلها وهو لا يقبض ·
 * ورفضٌ قالت القاعدةُ سببَه للتاجر فأخفاه البوتُ خلف «تعذّر التفعيل».
 *
 *   node scripts/test-bot-subscription.js
 */
process.exitCode = 1;
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { makeBreakOf } = require('./lib/breakOf');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const I18N = require('../server/lib/i18n');
const TEXTS = require('../server/lib/i18n-data.json');
const { describeSubscription, parseSubscription } = require('../shared/subscriptionText');

let failed = 0, passed = 0;
const check = (name, ok, detail = '') => {
    if (ok) { passed += 1; return; }
    failed += 1;
    console.log(`  ✗ ${name}${detail ? `  —  ${detail}` : ''}`);
};
const breakOf = makeBreakOf(check);

/** يُحمَّل من نصٍّ (سليمٍ أو مكسور) بموضعه الحقيقيّ، فتُحلّ وحداتُه كما في الخادم. */
const loadFrom = (rel, src) => {
    const file = path.join(ROOT, rel);
    const m = new Module(file, module);
    m.filename = file;
    m.paths = Module._nodeModulePaths(path.dirname(file));
    m._compile(src, file);
    return m.exports;
};

const SCREEN = 'server/lib/subscriptionScreen.js';
const STATE = {
    success: true, required: true, state: 'free_period', free_days: 10, free_left: null, ends_at: null, days_left: null,
    package: null, max_locations: 3, locations_after: null, app_store: null, app_renews: false, renews: false,
    free_renewal: null, needs_verification: false, can_pay: false, auto_renew: true, active: true,
    paid_until: null, renews_at: null, ends_renews: false, payment_failed: false,
};
const PACKS = [
    { id: 1, ar: 'الأساسية', en: 'Basic', max: 3, price: 250, discount: 20, durationDays: 30, active: true },
    { id: 2, ar: 'النمو', en: 'Growth', max: 12, price: 400, durationDays: 2, active: true },
    { id: 3, ar: 'الشركاء', en: 'Partners', max: 1, price: 0, durationDays: 30, active: true },
    { id: 4, ar: 'قديمة', en: 'Old', max: 2, price: 99, durationDays: 30, active: false },
];
const BASIC = { id: 1, ar: 'الأساسية', en: 'Basic', max: 3 };
const ENDS = '2027-01-24T20:59:59Z';
const VAT = { enabled: true, add_on_top: true, rate: 15 };
const IDS = { p_telegram_id: 7 };

/** خادمٌ وهميّ: `sub` جوابُ الحالة (أو قائمةُ أجوبةٍ بالترتيب)، ويُسجَّل كلُّ نداء. */
const server = ({ sub, packs = PACKS, vat = VAT, payments = false, subscribe = null }) => {
    const calls = [];
    const answers = Array.isArray(sub) ? [...sub] : null;
    return {
        calls,
        rpc: async (fn, args) => {
            calls.push([fn, args]);
            if (fn === 'bot_get_subscription') return answers ? (answers.length > 1 ? answers.shift() : answers[0]) : sub;
            if (fn === 'bot_list_packages') return packs;
            if (fn === 'bot_vat_mode') return vat;
            if (fn === 'bot_payments_enabled') return payments;
            if (fn === 'bot_subscribe_plan') return subscribe;
            throw new Error(`نداءٌ لم يُتوقَّع: ${fn}`);
        },
    };
};

const ARABIC = /[\u0600-\u06FF]/;
const web = (p) => `https://www.takisa.net${p}`;
const flat = (v) => [v.title, ...v.lines.map((l) => (typeof l === 'string' ? l : `${l.label}: ${l.value}`))].join('\n');
const goes = (v) => v.actions.map((a) => a.path || a.tg);

/** MarkdownV2 صالحة: كلُّ محرفٍ محجوزٍ مهروب، عدا زوجَي `*` العريض. */
const validMd = (s) => {
    let open = false;
    for (let i = 0; i < s.length; i += 1) {
        const ch = s[i];
        if (ch === '\\') { i += 1; continue; }
        if (ch === '*') { open = !open; continue; }
        if (ch === '\n' && open) return false;
        if ('_[]()~`>#+-=|{}.!'.includes(ch)) return false;
    }
    return !open;
};

/** رموزُ الرفض التي تكتبها القاعدةُ لهذا المسار، من نصّ الدوالّ في المستودع. */
const REFUSALS = ['not_seller', 'verify_first', 'package_running', 'bad_package', 'payment_not_confirmed'];

const cases = async (src) => {
    const S = loadFrom(SCREEN, src);
    const make = (o) => { const db = server(o); return { ...S.create({ rpc: db.rpc, tr: I18N.tr, lang: I18N.lang }), calls: db.calls }; };
    const got = {};
    const both = async (fn) => {
        const out = [];
        for (const lang of ['ar', 'en']) out.push(await I18N.withLang(lang, () => fn(lang === 'ar', lang)));
        return out.every(Boolean);
    };
    const seen = [];
    const keep = (v) => { seen.push({ lang: I18N.lang(), v }); return v; };

    got.sameAsSite = await both(async (ar) => {
        const app = { package: BASIC, app_store: 'google', renews: true, app_renews: true, ends_at: ENDS, days_left: 30 };
        const ways = [['exempt'], ['paid'], ['free_all'], ['waiting'], ['free_period'], ['ended'],
            ['paid', { ...app, ends_renews: true, renews_at: ENDS }], ['paid', { ...app, renews_at: '2026-12-20T09:00:00Z', paid_until: ENDS }], ['paid', { ...app, payment_failed: true }]];
        for (const [state, over] of ways) {
            const raw = { ...STATE, state, required: state !== 'free_all', package: state === 'paid' ? BASIC : null, ends_at: state === 'paid' ? ENDS : null, days_left: state === 'paid' ? 30 : null, ...over };
            const v = keep(await make({ sub: raw }).main(IDS));
            const site = describeSubscription(parseSubscription(raw), ar, { deals: ar ? '«عروضي»' : '“My deals”' });
            if (v.title !== `${site.icon} ${site.title}`) return false;
            if (!site.body.every((b) => v.lines.includes(b))) return false;
            if (!site.facts.every((f) => v.lines.some((l) => l.label === f.label && l.value === f.value))) return false;
            const offers = state !== 'free_all' && state !== 'exempt';
            if (goes(v).includes('seller:packages') !== offers) return false;
            if (v.lines.includes(I18N.tr('subs_more_locations')) !== !offers) return false;
        }
        return true;
    });
    got.verifyDoor = await both(async () => goes(keep(await make({ sub: { ...STATE, needs_verification: true } }).main(IDS)))[0] === '/seller');
    got.oldServer = await both(async () => {
        const free = keep(await make({ sub: { success: true, plan: 'trial', active: true, max_branches: 3 } }).main(IDS));
        const paid = keep(await make({ sub: { success: true, plan: 'free', active: true, max_branches: 3 }, payments: true }).main(IDS));
        const lost = await make({ sub: null }).main(IDS);
        return free.title.startsWith('🎉') && paid.title === I18N.tr('subs_unknown_title') && lost.title === paid.title;
    });

    const hub = (o) => make({ sub: STATE, ...o }).packages(IDS);
    got.catalogue = await both(async (ar) => {
        const { intro, cards } = await hub({ sub: { ...STATE, state: 'ended', package: BASIC } });
        [intro, ...cards].forEach(keep);
        const [basic, growth, partners] = cards;
        return cards.length === 3
            && basic.lines[0] === I18N.tr('subs_pkg_last')
            && flat(basic).includes(ar ? '200 ر.س لمدة 30 يوماً' : '200 SAR for 30 days')
            && flat(basic).includes(ar ? '30 ر.س، والإجمالي 230 ر.س' : '30 SAR, for a total of 230 SAR')
            && flat(growth).includes(ar ? '400 ر.س لمدة يومين' : '400 SAR for 2 days')
            && flat(growth).includes(ar ? 'حتى 12 موقعاً' : 'up to 12 locations')
            && flat(partners).includes(ar ? 'بلا مقابل' : 'free of charge');
    });
    got.paidOnSite = await both(async () => {
        const { cards } = await hub({});
        return goes(cards[0]).join() === '/subscription' && goes(cards[2]).join() === 'subpkg:3';
    });
    // السعرُ قبل التخفيض لا يُكتب، ولا كلمةٌ عنه: القاعدةُ ١١.
    got.noOldPrice = await both(async () => {
        const { cards } = await hub({});
        return !/250|خصم|تخفيض|وفّر|بدلاً|discount|save|instead/i.test(cards.map(flat).join('\n'));
    });
    got.vatInside = await both(async () => {
        const { cards } = await hub({ vat: { enabled: true, add_on_top: false, rate: 15 } });
        const off = await hub({ vat: { enabled: false, add_on_top: true, rate: 15 } });
        return cards[0].lines.includes(I18N.tr('subs_vat_inside', '15')) && !/ضريبة|VAT/.test(off.cards.map(flat).join('\n'));
    });
    got.closedHub = await both(async () => {
        const verify = await hub({ sub: { ...STATE, needs_verification: true } });
        const app = await hub({ sub: { ...STATE, state: 'paid', package: BASIC, app_store: 'apple', renews: true, app_renews: true, ends_renews: true, renews_at: ENDS, ends_at: ENDS, days_left: 30 } });
        const own = await hub({ sub: { ...STATE, state: 'paid', package: { ...BASIC, id: 3 }, renews: true, free_renewal: true, ends_renews: true, paid_until: ENDS, ends_at: ENDS, days_left: 30 } });
        [verify.intro, app.intro].forEach(keep);
        return verify.cards.every((c) => !c.actions.length) && goes(verify.intro).join() === '/seller' && verify.intro.lines.includes(I18N.tr('subs_verify_first'))
            && app.cards.every((c) => !c.actions.length) && app.intro.lines.includes(I18N.tr('subs_app_store'))
            && !own.cards[2].actions.length && own.cards[0].actions.length === 1;
    });
    // باقةٌ سارية لها ثمن (أو لا يُعرف ثمنُها) لا تُبدَّل بباقةٍ بلا مقابل: القاعدةُ ترفضها، فلا زرَّ لها ويُقال متى تُختار.
    got.runningKept = await both(async () => {
        const paid = (pack) => ({ ...STATE, state: 'paid', package: pack, ends_at: ENDS, days_left: 30 });
        const priced = await hub({ sub: paid(BASIC) });
        const [hidden, none] = [await hub({ sub: paid({ ...BASIC, id: 4 }) }), await hub({ sub: paid(null) })];
        const costless = await hub({ sub: paid({ ...BASIC, id: 5 }), packs: [...PACKS, { ...PACKS.find((p) => p.id === 3), id: 5 }] });
        // باقتُه بلا مقابل ثمّ أُخفيت من القائمة: لا بطاقةَ لها، وما زالت تُبدَّل
        const retired = await hub({ sub: paid({ ...BASIC, id: 5 }), packs: [...PACKS, { ...PACKS.find((p) => p.id === 3), id: 5, active: false }] });
        const bare = await hub({ sub: paid({ ...BASIC, id: 5 }), packs: PACKS.map((p) => ({ ...p, active: false })) });
        const zero = (h) => h.cards.find((c) => c.id === 3);
        const one = keep(await make({ sub: paid(BASIC) }).one(IDS, '3'));
        return [priced, hidden, none].every((h) => !zero(h).actions.length && zero(h).lines.includes(I18N.tr('subs_running')))
            && goes(priced.cards[1]).join() === '/subscription' && goes(zero(costless)).join() === 'subpkg:3' && !zero(costless).lines.includes(I18N.tr('subs_running'))
            && goes(zero(retired)).join() === 'subpkg:3' && retired.cards.length === 3 && !bare.cards.length && bare.intro.title === I18N.tr('subs_pkgs_none')
            && goes(one).join() === 'seller:packages' && one.lines.includes(I18N.tr('subs_running'));
    });
    // والساريةُ بلا مقابلٍ لا تُفعَّل ثانيةً ولو أُوقف تجديدُها: القاعدةُ تردّها، ويُعيد التجديدَ زرُّه في صفحة الاشتراك.
    got.freeRunning = await both(async () => {
        const at = (renews) => hub({ sub: { ...STATE, state: 'paid', package: { ...BASIC, id: 3 }, renews, free_renewal: renews, ends_at: ENDS, days_left: 30 } });
        return [await at(true), await at(false)].every((h) => !h.cards[2].actions.length && h.cards[2].lines.includes(I18N.tr('subs_pkg_current')) && h.cards[0].actions.length === 1);
    });
    // وباقةٌ بلا مقابلٍ تبدأ وحدها بعد الجارية: موعدُها بلا زرٍّ ولا «تُختار بعد انتهاء باقتك».
    got.nextFree = await both(async (ar) => {
        const h = await hub({ sub: { ...STATE, state: 'paid', package: BASIC, ends_at: ENDS, days_left: 60, next_package: { ...BASIC, id: 3, cap: 1, starts_at: '2027-01-09T20:59:59Z', starts_in: 15, renews: true } } });
        const zero = h.cards.find((c) => c.id === 3);
        return !zero.actions.length && zero.lines.some((l) => typeof l === 'string' && l.includes(ar ? 'تبدأ وحدها في 9 يناير 2027' : 'starts by itself on 9 January 2027')) && !zero.lines.includes(I18N.tr('subs_running'));
    });
    got.freeHidesPackages = await both(async () => {
        const free = await hub({ sub: { ...STATE, state: 'free_all', required: false } });
        const exempt = await hub({ sub: { ...STATE, state: 'exempt' } });
        const none = await hub({ packs: [] });
        const down = await hub({ packs: null });
        return !free.cards.length && free.intro.title.startsWith('🎉') && !exempt.cards.length && exempt.intro.title.startsWith('⭐')
            && none.intro.title === I18N.tr('subs_pkgs_none') && down.intro.title === I18N.tr('subs_unknown_title');
    });

    got.warnsFewer = await both(async (ar) => {
        const less = keep(await make({ sub: STATE }).one(IDS, '3'));
        const same = keep(await make({ sub: { ...STATE, max_locations: 1 } }).one(IDS, '3'));
        const own = keep(await make({ sub: { ...STATE, own_cap: 3 } }).one(IDS, '3'));   // سقفٌ خصّته به الإدارة لا تُنزله باقة
        const says = (v) => flat(v).includes(ar ? 'فتتوقف العروض الزائدة' : 'will be paused');
        return says(less) && !says(own) && flat(less).includes(ar ? 'في 3 مواقع' : 'at 3 locations') && !says(same)
            && goes(less).join() === 'subgo:3,seller:packages';
    });
    got.oneRefuses = await both(async () => {
        const gone = keep(await make({ sub: STATE }).one(IDS, '4'));
        const paid = keep(await make({ sub: STATE }).one(IDS, '1'));
        const verify = keep(await make({ sub: { ...STATE, needs_verification: true } }).one(IDS, '3'));
        return gone.title === I18N.tr('subs_pkg_gone') && goes(paid).join() === '/subscription,seller:packages'
            && goes(verify).join() === '/seller,seller:packages' && verify.lines.includes(I18N.tr('subs_verify_first'));
    });

    got.activates = await both(async () => {
        const after = { ...STATE, state: 'paid', package: { ...BASIC, id: 3, ar: 'الشركاء', en: 'Partners' }, renews: true, free_renewal: true, ends_renews: true, paid_until: ENDS, ends_at: ENDS, days_left: 30 };
        const s = make({ sub: after, subscribe: { success: true } });
        const v = keep(await s.activate(IDS, '3'));
        const [, args] = s.calls.find(([fn]) => fn === 'bot_subscribe_plan');
        return JSON.stringify(args) === JSON.stringify({ p_telegram_id: 7, p_package_id: 3 })
            && v.lines[0] === I18N.tr('subs_done') && v.lines[1] === I18N.tr('subs_done_deals') && goes(v)[0] === 'seller:deals';
    });
    got.everyRefusalSaid = await both(async () => {
        const said = new Set();
        for (const error of REFUSALS) {
            const v = keep(await make({ sub: STATE, subscribe: { success: false, error } }).activate(IDS, '3'));
            if (v.title !== I18N.tr('subs_failed_title') || v.lines[0] === I18N.tr('subs_failed')) return false;
            said.add(v.lines[0]);
        }
        const lost = await make({ sub: STATE, subscribe: null }).activate(IDS, '3');
        const free = await make({ sub: { ...STATE, state: 'free_all', required: false }, subscribe: { success: false, error: 'free_mode' } }).activate(IDS, '3');
        return said.size === REFUSALS.length && lost.lines[0] === I18N.tr('subs_failed') && free.title.startsWith('🎉');
    });

    const { refusal, line } = make({ sub: STATE });
    got.refusals = await both(async (ar) => {
        const need = keep(refusal({ error: 'no_subscription' }));
        const raised = refusal({ error: 'blocked', detail: 'SUBSCRIPTION_REQUIRED: Merchant subscription is not active.' });
        const caps = [{ error: 'location_limit' }, { error: 'location_cap', max: 3 }, { error: 'blocked', detail: 'LOCATION_LIMIT_EXCEEDED: 3' }].map(refusal);
        keep(caps[0]);
        return need.title === I18N.tr('subs_need_title') && raised.title === need.title
            && caps.every((v) => v && v.title === I18N.tr('subs_cap_title') && goes(v).join() === 'seller:branches,seller:sub')
            && refusal({ error: 'not_found' }) === null && refusal(null) === null
            && !(ar ? /باقتك.*رقّ|رقِّ/ : /upgrade/i).test(flat(caps[0]));
    });
    got.databaseSentence = await both(async (ar) => {
        const arabic = '🚫 أخفت إدارة تاكي هذا العرض، والسبب في إشعاراتك.';
        const english = '🚫 TAKI hid this deal. The reason is in your notifications.';
        const mine = refusal({ error: 'blocked', detail: ar ? arabic : english });
        const other = refusal({ error: 'blocked', detail: ar ? english : arabic });
        const code = refusal({ error: 'blocked', detail: 'NOT_ALLOWED_HERE: لا يُنشر الآن' }) || refusal({ error: 'blocked', detail: 'NOT_ALLOWED_HERE: x' });
        const raw = ['new row for relation "deals" violates check constraint', 'forbidden: pickup hold outside the allowed range']
            .map((detail) => refusal({ error: 'blocked', detail }));
        return !!mine && mine.lines[0] === (ar ? arabic : english) && other === null && code === null && raw.every((v) => v === null);
    });
    got.line = await both(async (ar) => line({ subscription_state: 'paid', subscription_ends_at: ENDS })
        === (ar ? '💳 الاشتراك: باقة سارية حتى 24 يناير 2027' : '💳 Subscription: active package until 24 January 2027')
        && line({}) === '' && line(null) === '');

    got.telegramValid = seen.length > 30 && seen.every(({ v }) => validMd(S.telegram(v)));
    got.whatsappFits = seen.every(({ v }) => {
        const m = S.whatsapp(v, web);
        return m.body.length <= 1024 && m.buttons.every((b) => b.title.length <= 20 && b.id.startsWith('wa:'))
            && v.actions.filter((a) => a.path).every((a) => m.body.includes(web(a.path)));
    });
    got.oneLanguage = seen.every(({ lang, v }) => (lang === 'en') !== ARABIC.test(flat(v) + v.actions.map((a) => a.text).join(' ')));
    const rows = S.telegramRows({ actions: [{ text: 'أ', path: '/x' }, { text: 'ب', tg: 'seller:sub' }] }, { webApp: (t, u) => ['web', t, u], callback: (t, d) => ['cb', t, d] }, web);
    got.telegramRows = JSON.stringify(rows) === JSON.stringify([[['web', 'أ', web('/x')]], [['cb', 'ب', 'seller:sub']]]);
    return got;
};

(async () => {
    const src = read(SCREEN);
    const real = await cases(src);
    for (const [k, ok] of Object.entries(real)) check(k, ok === true);
    check('عددُ الفحوص', Object.keys(real).length === 23, String(Object.keys(real).length));

    // ما تُوجَّه إليه الأزرارُ موجودٌ في القناتين.
    const bot = read('server/bot.js');
    const wa = read('server/flows/whatsapp.js');
    const deals = read('server/flows/sellerDeals.js');
    for (const t of ["subAction('seller:sub'", "subAction('seller:packages'", 'subAction(/^subpkg:(\\d+)$/', 'subAction(/^subgo:(\\d+)$/']) check(`تيليجرام: ${t}`, bot.includes(t));
    for (const t of ["id === 'wa:s:sub'", "id === 'wa:subpk'", "k === 'subgo'", "k === 'subok'", "id === 'wa:s:deals'", "id === 'wa:s:branches'"]) check(`واتساب: ${t}`, wa.includes(t));
    // كلُّ رفضٍ لنشرٍ أو تفعيلٍ يمرّ بها، ولا قناةَ تستنتج الحالةَ من اسم الباقة.
    check('ثلاثةُ مواضع الرفض في مسار العروض', deals.split('await subRefused(ctx, r)').length === 4);
    check('موضعا الرفض في واتساب', wa.split('SUB.refusal(r)').length === 3);
    check('أداةُ الرفض تصل مسارَ العروض', /SEASON, subRefused \}\);/.test(bot) && /SEASON, subRefused \} = deps\);/.test(deals));
    const left = [bot, wa, deals].join('\n').match(/subscription_plan|subscription_expires_at|\.plan\b|sub\.expires_at/g);
    check('لا قناةَ تقرأ اسمَ الخطّة', !left, String(left));
    // ونصٌّ يأمر بالترقية كذبٌ حين تكون تاكي مجّانيّة.
    const upgrade = Object.entries(TEXTS).filter(([, v]) => /رقِّ|رقّ باق|ترقية|تجريبي/.test(v.ar) || /\bupgrade\b|\btrial\b/i.test(v.en)).map(([k]) => k);
    check('لا نصَّ يأمر بالترقية ولا يذكر تجربة', upgrade.length === 0, upgrade.join(' '));

    for (const run of [
        breakOf('الحالةُ لا تُقرأ من القاعدة', src, 'if (sub) return sub;', "if (sub) return { ...sub, state: 'waiting' };", cases, ['sameAsSite', 'closedHub'], ['oldServer', 'refusals', 'catalogue']),
        breakOf('الباقاتُ تُعرض وتاكي مجّانيّة', src, "const offers = sub.required && sub.state !== 'exempt';", 'const offers = true;', cases, ['sameAsSite'], ['catalogue']),
        breakOf('خادمٌ قديم يُقال عنه مجهول', src, "=== false) return freeForAll(cap);", '=== null) return freeForAll(cap);', cases, ['oldServer'], ['sameAsSite']),
        breakOf('الباقةُ الموقوفة تُعرض', src, 'cards: shown(list).map(', 'cards: list.map(', cases, ['catalogue', 'oneRefuses', 'runningKept'], ['paidOnSite']),
        breakOf('باقتُه المخفيّةُ تُجهل فلا تُبدَّل (كما كانت)', src, 'raw.filter((p) => p && Number', 'raw.filter((p) => p && p.active !== false && Number', cases, ['runningKept'], ['catalogue', 'oneRefuses']),
        breakOf('والقائمةُ كلُّها مخفيّةٌ ولا يُقال', src, 'if (!shown(list).length)', 'if (!list.length)', cases, ['runningKept'], ['oneRefuses']),
        breakOf('المدفوعةُ تُفعَّل من البوت', src, '[free ? OPEN(p.id) : SITE()]', '[OPEN(p.id)]', cases, ['paidOnSite'], ['catalogue']),
        breakOf('السعرُ بلا خصمه', src, 'const net = netPrice(p);', 'const net = Number(p.price);', cases, ['noOldPrice', 'catalogue'], ['paidOnSite']),
        breakOf('الضريبةُ لا تُضاف', src, 'tax.enabled && tax.add_on_top', 'tax.enabled && !tax.add_on_top', cases, ['catalogue', 'vatInside'], ['paidOnSite']),
        breakOf('ضريبةٌ مطفأةٌ تُعرض', src, 'if (tax && tax.enabled && tax.add_on_top)', 'if (tax && tax.add_on_top)', cases, ['vatInside'], ['catalogue']),
        breakOf('تُختار باقةٌ قبل التوثيق', src, 'const closed = sub.needsVerification || !!sub.appStore;', 'const closed = !!sub.appStore;', cases, ['closedHub', 'oneRefuses'], ['catalogue']),
        breakOf('ومن اشترك من المتجر', src, 'const closed = sub.needsVerification || !!sub.appStore;', 'const closed = sub.needsVerification;', cases, ['closedHub'], ['oneRefuses']),
        breakOf('الباقةُ السارية تُختار ثانيةً', src, 'next || (running && (free || sub.renews))', 'next', cases, ['closedHub', 'freeRunning'], ['catalogue']),
        breakOf('زرٌّ لباقةٍ ساريةٍ بلا مقابلٍ أُوقف تجديدُها', src, 'running && (free || sub.renews)', 'running && sub.renews', cases, ['freeRunning'], ['closedHub', 'runningKept']),
        breakOf('والتي تبدأ وحدها يُقال عنها «بعد انتهاء باقتك»', src, 'free && sub.nextPkg && sub.nextPkg.id === p.id ? sub.nextPkg : null', 'null', cases, ['nextFree'], ['runningKept']),
        breakOf('زرٌّ لباقةٍ بلا مقابل والقاعدةُ ترفضها', src, 'closed || later || next || (running', 'closed || next || (running', cases, ['runningKept'], ['closedHub']),
        breakOf('باقةٌ لا يُعرف ثمنُها تُعدّ بلا ثمن', src, '!(current && netPrice(current) === 0)', '!!current && netPrice(current) > 0', cases, ['runningKept'], ['closedHub']),
        breakOf('المجّانيّةُ تعرض الباقات', src, "if (!sub.required || sub.state === 'exempt') return { intro: status(sub), cards: [] };", '', cases, ['freeHidesPackages'], ['catalogue']),
        breakOf('لا يُنبَّه إلى مواقعَ أقلّ', src, 'Math.max(locationsOf(p), sub.ownCap || 0) < sub.maxLocations', 'false', cases, ['warnsFewer'], ['oneRefuses']),
        breakOf('ويُنبَّه بلا داعٍ', src, 'Math.max(locationsOf(p), sub.ownCap || 0) < sub.maxLocations', 'true', cases, ['warnsFewer'], ['oneRefuses']),
        breakOf('ومن خصّته الإدارةُ بسقفٍ يُخوَّف منها', src, 'sub.ownCap || 0', '0', cases, ['warnsFewer'], ['oneRefuses']),
        breakOf('رقمُ الباقة نصّاً', src, 'p_package_id: Number(id)', 'p_package_id: id', cases, ['activates'], ['everyRefusalSaid']),
        breakOf('سببٌ يسقط إلى «تعذّر»', src, "package_running: 'subs_running',", '', cases, ['everyRefusalSaid'], ['activates']),
        breakOf('سقفٌ بلا اسمه الثاني', src, "|| code === 'location_cap' ", '', cases, ['refusals'], ['databaseSentence']),
        breakOf('جملةُ القاعدة تُخفى', src, "code === 'blocked' ? sentence(detail) : ''", "''", cases, ['databaseSentence'], ['refusals']),
        breakOf('جملةٌ بغير لغة القارئ', src, ' && HOLDS_ARABIC.test(s) === rtl()', '', cases, ['databaseSentence'], ['refusals']),
        breakOf('خطأُ القاعدة الخامُّ يُعرض للإنجليزيّ', src, ' && (rtl() || OUR_ENGLISH.test(s))', '', cases, ['databaseSentence'], ['refusals']),
        breakOf('رمزٌ يُعرض للناس', src, '!IS_CODE.test(s) && ', '', cases, ['databaseSentence'], ['refusals']),
        breakOf('نصٌّ غيرُ مهروب', src, "(typeof l === 'string' ? md(l) :", "(typeof l === 'string' ? l :", cases, ['telegramValid'], ['whatsappFits']),
        breakOf('رابطُ الموقع لا يصل واتساب', src, ".map((a) => `\\n${a.text}: ${web(a.path)}`)", ".map((a) => `\\n${a.text}`)", cases, ['whatsappFits'], ['telegramValid']),
        breakOf('صفحةُ الموقع زرُّ نداء', src, 'a.path ? button.webApp(a.text, web(a.path)) : ', '', cases, ['telegramRows'], ['telegramValid']),
    ]) await run();

    console.log(`${failed ? '❌' : '✅'} اشتراكُ المتجر في البوتين: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed ? 1 : 0;
})();
