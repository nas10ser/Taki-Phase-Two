/**
 * server/lib/subscriptionScreen.js — اشتراكُ المتجر وباقاته في البوتين (v17.45)
 * ════════════════════════════════════════════════════════════════════════
 * شاشةٌ واحدةٌ للقناتين، وجملُها جملُ لوحة التاجر نفسُها (`shared/subscriptionText.js`): فلا يقرأ التاجرُ في
 * بوته حالةً غيرَ التي في الموقع. وكانت الحالةُ تُستنتج هنا من اسم الباقة وتاريخها.
 *
 * والباقةُ المدفوعةُ تُختار من صفحة الاشتراك في الموقع — هناك الدفعُ وشروطُه. والتي بلا مقابلٍ تُفعَّل من هنا.
 *
 * كلُّ شاشةٍ `{ title, lines, actions }` بنصٍّ خامّ؛ والقناةُ ترسمها بـ`telegram()` أو `whatsapp()`.
 */
const {
    parseSubscription, freeForAll, describeSubscription, subscriptionLine, daysText, locationsText, fewerText, subDay,
} = require('../../shared/subscriptionText');
const { splitVat, netPrice, packageDays } = require('../../shared/vatMath');
const { md, DIV } = require('./format');

const HOLDS_ARABIC = /[\u0600-\u06FF]/;
/** رمزٌ للكود لا جملةٌ لإنسان: `LOCATION_LIMIT_EXCEEDED: …` */
const IS_CODE = /^[A-Z][A-Z0-9_]{4,}\b/;
// جملُنا الإنجليزيّةُ للتاجر تبدأ برمزها («🚫 TAKI hid…»)؛ وما عداها خطأُ قاعدةٍ خامّ («new row violates…»).
const OUR_ENGLISH = /^[^ -~]/;

const locationsOf = (p) => Math.max(1, Number(p.max) || 1);
const daysOf = (p) => packageDays(p.durationDays);
const sar = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

function create({ rpc, tr, lang }) {
    const rtl = () => lang() !== 'en';

    // وضعُ ضريبة الاشتراكات من لوحة المدير، بذاكرة خمس دقائق. وما لم يُقرأ لا يُخزَّن.
    let vatAt = 0, vatMode = null;
    async function vat() {
        if (vatMode && Date.now() - vatAt < 300_000) return vatMode;
        const m = await rpc('bot_vat_mode', {});
        if (m && typeof m === 'object') { vatMode = m; vatAt = Date.now(); }
        return vatMode;
    }

    // ── الأزرار: وجهتُها في القناتين، أو صفحةٌ في الموقع
    const PACKAGES = () => ({ text: tr('subs_btn_packages'), tg: 'seller:packages', wa: 'wa:subpk' });
    const STATUS = () => ({ text: tr('subs_btn_status'), tg: 'seller:sub', wa: 'wa:s:sub' });
    const DEALS = () => ({ text: tr('subs_btn_deals'), tg: 'seller:deals', wa: 'wa:s:deals' });
    const LOCATIONS = () => ({ text: tr('subs_btn_locations'), tg: 'seller:branches', wa: 'wa:s:branches' });
    const OPEN = (id) => ({ text: tr('subs_btn_choose'), tg: `subpkg:${id}`, wa: `wa:subgo:${id}` });
    const ACTIVATE = (id) => ({ text: tr('subs_btn_activate'), tg: `subgo:${id}`, wa: `wa:subok:${id}` });
    const SITE = () => ({ text: tr('subs_btn_site'), path: '/subscription' });
    const VERIFY = () => ({ text: tr('subs_btn_verify'), path: '/seller' });

    /** حالةُ الاشتراك كما في الموقع، أو `null` إن لم تُعرف. */
    async function load(ids) {
        const raw = await rpc('bot_get_subscription', ids);
        const sub = parseSubscription(raw);
        if (sub) return sub;
        // خادمٌ لم تبلغه هجرةُ v17.45: يُعرف منه وحده أن تاكي مجّانيّةٌ للجميع.
        const cap = Number(raw && raw.max_branches);
        if (raw && raw.success === true && cap >= 1 && (await rpc('bot_payments_enabled', {})) === false) return freeForAll(cap);
        return null;
    }

    const unknown = () => ({ title: tr('subs_unknown_title'), lines: [tr('subs_unknown_body')], actions: [SITE()] });

    function status(sub, first) {
        const v = describeSubscription(sub, rtl(), { deals: tr('subs_deals_place') });
        const offers = sub.required && sub.state !== 'exempt';
        const lines = [...(first || []), ...v.facts, ...v.body];
        if (!offers) lines.push(tr('subs_more_locations'));
        return {
            title: `${v.icon} ${v.title}`, lines,
            actions: [...(v.next === 'verify' ? [VERIFY()] : []), ...(offers ? [PACKAGES()] : [])],
        };
    }

    /** شاشةُ «الاشتراك». */
    async function main(ids) {
        const sub = await load(ids);
        return sub ? status(sub) : unknown();
    }

    const nameOf = (p) => (rtl() ? p.ar || p.en : p.en || p.ar) || tr('subs_pkg_name', p.id);

    /** أسطرُ الباقة: مواقعُها، وسعرُها عن مدّتها كلِّها، وضريبتُها إن كانت تُحصَّل. */
    function packageLines(p, tax) {
        const net = netPrice(p);
        const lines = [{ label: tr('subs_locations'), value: tr('subs_up_to', locationsText(locationsOf(p), rtl())) }];
        if (net === 0) return [...lines, { label: tr('subs_price'), value: tr('subs_price_none', daysText(daysOf(p), rtl())) }];
        lines.push({ label: tr('subs_price'), value: tr('subs_price_for', sar(net), daysText(daysOf(p), rtl(), true)) });
        const rate = Number(tax && tax.rate) || 15;
        if (tax && tax.enabled && tax.add_on_top) {
            const { vat, total } = splitVat(net, rate, false);
            lines.push(tr('subs_vat_added', sar(rate), sar(vat), sar(total)));
        } else if (tax && tax.enabled) lines.push(tr('subs_vat_inside', sar(rate)));
        return lines;
    }

    async function catalogue() {
        const raw = await rpc('bot_list_packages', {});
        return Array.isArray(raw) ? raw.filter((p) => p && Number.isInteger(p.id)) : null;
    }
    const shown = (list) => list.filter((p) => p.active !== false);

    /** «الباقات»: مقدّمةٌ، ثمّ بطاقةٌ لكلّ باقة (`id` و`name` لقائمة واتساب). */
    async function packages(ids) {
        const [sub, list, tax] = await Promise.all([load(ids), catalogue(), vat()]);
        if (!sub || !list) return { intro: unknown(), cards: [] };
        if (!sub.required || sub.state === 'exempt') return { intro: status(sub), cards: [] };
        if (!shown(list).length) return { intro: { title: tr('subs_pkgs_none'), lines: [], actions: [STATUS()] }, cards: [] };
        const lines = [tr('subs_pkgs_note')];
        const closed = sub.needsVerification || !!sub.appStore;   // يُطَّلع عليها ولا تُختار الآن
        if (sub.needsVerification) lines.push(tr('subs_verify_first'));
        else if (sub.appStore) lines.push(tr('subs_app_store'));
        // القاعدةُ لا تُبدّل باقةً سارية لها ثمن (أو لا يُعرف ثمنُها) بباقةٍ بلا مقابل ⇒ لا زرَّ يُرفض. وباقتُه تُعرف ولو أُخفيت.
        const current = sub.pkg && list.find((p) => p.id === sub.pkg.id);
        const priced = sub.state === 'paid' && !(current && netPrice(current) === 0);
        return {
            intro: { title: tr('subs_pkgs_title'), lines, actions: sub.needsVerification ? [VERIFY()] : [] },
            cards: shown(list).map((p) => {
                const mine = !!sub.pkg && sub.pkg.id === p.id;
                const running = mine && sub.state === 'paid';
                const free = netPrice(p) === 0;
                const next = free && sub.nextPkg && sub.nextPkg.id === p.id ? sub.nextPkg : null;   // تبدأ وحدها: لا زرَّ لها
                const later = free && priced && !running && !next && !closed;
                return {
                    id: p.id, name: nameOf(p),
                    title: `📦 ${nameOf(p)}`,
                    lines: [...(mine ? [tr(running ? 'subs_pkg_current' : 'subs_pkg_last')] : []), ...(next ? [tr('subs_pkg_next', subDay(next.startsAt, rtl()))] : []), ...packageLines(p, tax), ...(later ? [tr('subs_running')] : [])],
                    // والساريةُ بلا مقابلٍ لا تُفعَّل ثانيةً: القاعدةُ تردّها.
                    actions: closed || later || next || (running && (free || sub.renews)) ? [] : [free ? OPEN(p.id) : SITE()],
                };
            }),
        };
    }

    /** باقةٌ واحدة قبل تفعيلها: ما تعطيه، وما يتغيّر على متجره بها. */
    async function one(ids, id) {
        const { intro, cards } = await packages(ids);
        const card = cards.find((c) => String(c.id) === String(id));
        if (!cards.length) return intro;
        if (!card) return { title: tr('subs_pkg_gone'), lines: [], actions: [PACKAGES()] };
        const mayActivate = card.actions.some((a) => a.tg === `subpkg:${card.id}`);
        if (!mayActivate) return { ...card, lines: [...card.lines, ...intro.lines.slice(1)], actions: [...card.actions, ...intro.actions, PACKAGES()] };
        const [sub, list] = await Promise.all([load(ids), catalogue()]);
        const p = (list || []).find((x) => x.id === card.id);
        const fewer = sub && p && Math.max(locationsOf(p), sub.ownCap || 0) < sub.maxLocations;
        return {
            ...card,
            lines: [...card.lines, tr('subs_free_terms'),
                ...(fewer ? [fewerText(sub.maxLocations, rtl())] : [])],
            actions: [ACTIVATE(card.id), PACKAGES()],
        };
    }

    /** تفعيلُ باقةٍ بلا مقابل. */
    async function activate(ids, id) {
        const r = await rpc('bot_subscribe_plan', { ...ids, p_package_id: Number(id) });
        if (r && r.success) {
            const done = [tr('subs_done'), tr('subs_done_deals')];
            const sub = await load(ids);
            const v = sub ? status(sub, done) : { title: tr('subs_btn_status'), lines: done, actions: [] };
            return { ...v, actions: [DEALS(), ...v.actions] };
        }
        const code = (r && r.error) || '';
        if (code === 'free_mode' || code === 'exempt') return main(ids);
        const why = {
            not_seller: 'subs_not_store', verify_first: 'subs_verify_first', package_running: 'subs_running',
            bad_package: 'subs_pkg_gone', payment_not_confirmed: 'subs_not_free',
        }[code] || 'subs_failed';
        return {
            title: tr('subs_failed_title'), lines: [tr(why)],
            actions: code === 'verify_first' ? [VERIFY()] : code === 'payment_not_confirmed' ? [SITE()] : [PACKAGES()],
        };
    }

    /** الجملةُ التي كتبتها القاعدةُ للتاجر، بلغته — أو فراغٌ إن كانت رمزاً أو بلغةٍ أخرى. */
    const sentence = (detail) => {
        const s = String(detail || '').trim();
        return s && !IS_CODE.test(s) && HOLDS_ARABIC.test(s) === rtl() && (rtl() || OUR_ENGLISH.test(s)) ? s : '';
    };

    /** رفضُ القاعدة نشرَ عرضٍ أو تفعيلَه ⇐ شاشةٌ تقول سببَه، أو `null` إن لم تقله. */
    function refusal(r) {
        const code = (r && r.error) || '';
        const detail = String((r && r.detail) || '');
        if (code === 'no_subscription' || /SUBSCRIPTION_REQUIRED/.test(detail)) {
            return { title: tr('subs_need_title'), lines: [tr('subs_need_body'), tr('subs_need_after')], actions: [PACKAGES(), DEALS()] };
        }
        if (code === 'location_limit' || code === 'location_cap' || /LOCATION_LIMIT/i.test(detail)) {
            return { title: tr('subs_cap_title'), lines: [tr('subs_cap_body'), tr('subs_cap_more')], actions: [LOCATIONS(), STATUS()] };
        }
        const said = code === 'blocked' ? sentence(detail) : '';
        return said ? { title: '', lines: [said], actions: [DEALS()] } : null;
    }

    /** سطرُ الاشتراك في شاشةٍ أخرى (الأرقام · حساب المتجر)، أو فراغٌ حين لا يُعرف. */
    const line = (stats) => {
        const s = subscriptionLine(stats && stats.subscription_state, stats && stats.subscription_ends_at, rtl());
        return s ? tr('subs_line', s) : '';
    };

    return { load, main, packages, one, activate, refusal, line };
}

/** نصُّ تيليجرام (MarkdownV2). */
const telegram = (v) => [
    ...(v.title ? [`*${md(v.title)}*`, DIV] : []),
    ...v.lines.map((l) => (typeof l === 'string' ? md(l) : `${md(l.label)}: *${md(l.value)}*`)),
].join('\n');

/** أزرارُ تيليجرام: صفٌّ لكلّ زرّ. `web(path)` يبني عنوانَ الموقع. */
const telegramRows = (v, button, web) => v.actions.map((a) => [a.path ? button.webApp(a.text, web(a.path)) : button.callback(a.text, a.tg)]);

const bold = (s) => `*${String(s).replace(/\*/g, '')}*`;
/** رسالةُ واتساب: زرُّه لا يفتح رابطاً، فصفحةُ الموقع تُكتب في المتن. */
const whatsapp = (v, web) => ({
    body: [
        ...(v.title ? [bold(v.title), ''] : []),
        ...v.lines.map((l) => (typeof l === 'string' ? l : `${l.label}: ${bold(l.value)}`)),
        ...v.actions.filter((a) => a.path).map((a) => `\n${a.text}: ${web(a.path)}`),
    ].join('\n'),
    buttons: v.actions.filter((a) => !a.path).map((a) => ({ id: a.wa, title: a.text })),
});

/** الباقةُ في سطرٍ واحد: وصفُ صفّها في قائمة واتساب. */
const brief = (card) => card.lines.map((l) => (typeof l === 'string' ? '' : l.value)).filter(Boolean).join(' • ');

module.exports = { create, telegram, telegramRows, whatsapp, brief, netPrice };
