#!/usr/bin/env node
'use strict';
/**
 * test-damaged-deal.js — عرضٌ واحدٌ ببيانٍ تالفٍ لا يُسقط الصفحةَ لكلّ زائر (v17.44).
 * ═══════════════════════════════════════════════════════════════════════════
 * قِيس قبله: صنفٌ فارغٌ في عرضٍ واحد أبدل الرئيسيةَ وقائمةَ العروض بشاشة الخطأ عند الجميع.
 *  ① قارئُ العروض (`mapRowToDeal`) يُسقط من القوائم ما ليس كائناً، والبطاقةُ الحقيقيّة تُرسم.
 *  ② وبطاقةٌ تعذّر رسمُها لأيّ سببٍ تغيب وحدها، وتعود حين يصل تحديثُ عرضها.
 *  🔨 وكلُّ واحدةٍ تُكسر فيسقط فحصُها.
 */
process.exitCode = 1;

const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { read, makeLoader } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

const REPO = 'src/repositories/dealRepository.ts';
const CARD = 'src/components/DealCard.tsx';

let passed = 0;
let failed = 0;
const check = (name, ok, detail) => {
    if (ok) passed++; else failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};
const breakOf = makeBreakOf(check);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const reported = [];
const app = { language: 'ar', followedMerchants: [], favorites: [], storeProfiles: {}, setFollowMerchant() {}, toggleFavorite() {}, incrementDealClick() {} };
const stubs = {
    'services/supabaseClient': { supabase: {} },
    'supabaseClient': { supabase: {} },
    'services/sentry': { captureError: (e, about) => reported.push(about.dealId) },
    'context/AppContext': { useApp: () => app },
};
const load = (patched) => makeLoader({ stubs, patched });

const row = (more) => ({ id: 'd1', store_id: 's1', shop_name: 'متجر', item_name: 'خبز', category: 'food', original_price: 10, discounted_price: 8, images: [], quantity: 5, status: 'active', created_at: Date.now(), expires_in_minutes: 600, ...more });
const A = { id: 'a', label: 'كبير', price: 5, qty: 2 };
const G = { id: 'g', title: 'اللون', mode: 'single', choices: [{ id: 'c', label: 'أحمر' }] };

function reader(src) {
    const { mapRowToDeal } = load({ [REPO]: src })(REPO).dealRepository;
    /** ما قرأه من صفٍّ تالف — والرميُ جوابٌ أيضاً: القائمةُ كلُّها لا تصل. */
    const deal = (more) => { try { return mapRowToDeal(row(more)); } catch (e) { return { variants: e.message, options: e.message, locations: e.message }; } };
    const lists = deal({ variants: [null, 'x', A, 5], locations: [null, { id: 'b1' }, { id: 'b2' }] });
    return {
        rows: same(lists.variants, [A]) && same(lists.locations, [{ id: 'b1' }, { id: 'b2' }]),
        choices: same(deal({ options: [null, G, { id: 'h', choices: null }, { id: 'k', choices: [null, G.choices[0]] }] }).options, [G, { id: 'h', choices: [] }, { id: 'k', choices: G.choices }]),
        notLists: ['x', 5, {}, null, true].every((v) => { const d = deal({ variants: v, options: v, locations: v }); return d.variants === undefined && d.options === undefined && d.locations === undefined; }),
        // تحديثٌ لحظيٌّ لا يحمل العمودَ لا يمحوه
        absent: !['variants', 'options', 'locations'].some((k) => k in mapRowToDeal(row())),
    };
}

/** دورةُ حدّ الخطأ كما ينادي بها React: `getDerivedStateFromProps` قبل كلّ رسم، و`getDerivedStateFromError` بعد سقوط ابن. */
const boundary = (C, props) => {
    const it = new C(props);
    const draw = (state) => { it.state = { ...it.state, ...state }; it.state = { ...it.state, ...C.getDerivedStateFromProps(it.props, it.state) }; return it.render(); };
    return {
        draw,
        fails: (e) => { const shown = draw(C.getDerivedStateFromError(e)); it.componentDidCatch(e, { componentStack: '' }); return shown; },
        gets: (next) => { it.props = next; return draw({}); },
    };
};

function card(src) {
    const get = load({ [CARD]: src });
    const Card = get(CARD).default;
    const { mapRowToDeal } = get(REPO).dealRepository;
    const html = (deal) => { try { return renderToStaticMarkup(React.createElement(Card, { deal, onClick() {} })); } catch (e) { return `سقطت: ${e.message}`; } };
    const deal = mapRowToDeal(row({ variants: [null, A] }));
    const shell = Card.type({ deal, onClick() {}, isSponsored: true });
    const guard = typeof shell.type.getDerivedStateFromError === 'function' ? boundary(shell.type, shell.props) : null;
    reported.length = 0;
    const [first, gone, still, back] = guard ? [guard.draw({}), guard.fails(new Error('x')), guard.gets({ ...shell.props }), guard.gets({ ...shell.props, deal: { ...deal } })] : [];
    return {
        // وبلا القارئ تسقط البطاقةُ نفسُها: الحالةُ حقيقيّة
        drawn: html(deal).includes('يبدأ من 5 ر.س') && html({ ...deal, variants: [null, A] }).startsWith('سقطت'),
        whole: !!guard && first === shell.props.children && first.props.deal === deal && first.props.isSponsored === true,
        alone: !!guard && gone === null && still === null && same(reported, ['d1']),
        returns: !!guard && back === shell.props.children,
        memo: Card.compare({ deal }, { deal, onClick() {} }) === true && Card.compare({ deal }, { deal: { ...deal } }) === false,
    };
}

const NAMES = {
    rows: '① ما ليس كائناً يُسقط من الأصناف والمواقع',
    choices: '① ومجموعةُ خياراتٍ بلا قائمةٍ تصير فارغة، وما فيها من فراغٍ يُسقط',
    notLists: '① وما ليس قائمةً أصلاً كأنه لم يُكتب',
    absent: '① وعمودٌ لم يصل لا يُكتب',
    drawn: '① والبطاقةُ الحقيقيّةُ تُرسم بعد القارئ، وتسقط بدونه',
    whole: '② والبطاقةُ داخل حدّها بكلّ خصائصها',
    alone: '② وما تعذّر رسمُه يغيب وحده، ويُبلَّغ باسم عرضه، ولا يُعاد ما لم يتغيّر',
    returns: '② وعرضٌ وصل تحديثُه يُرسم من جديد',
    memo: '② وما لم يتغيّر عرضُه لا يُعاد رسمُه',
};

async function main() {
    const [R, C] = [read(REPO), read(CARD)];
    for (const got of [reader(R), card(C)]) for (const [key, ok] of Object.entries(got)) check(NAMES[key], ok === true);
    const breaks = [
        breakOf('الفارغُ يبقى في القائمة', R, "v.filter((x) => x && typeof x === 'object')", 'v', reader, ['rows', 'choices'], ['notLists', 'absent']),
        breakOf('ما ليس قائمةً يُعامَل قائمةً', R, "Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') as T[] : undefined", "(v as any)?.filter ? (v as any).filter((x: any) => x && typeof x === 'object') as T[] : (v as any)", reader, ['notLists'], ['rows', 'absent']),
        breakOf('خياراتٌ بلا قائمةٍ تبقى كما هي', R, 'choices: rowsOf(g.choices) || []', 'choices: g.choices', reader, ['choices'], ['rows']),
        breakOf('البطاقةُ بلا حدّ', C, 'React.memo(GuardedCard, sameCard)', 'React.memo(DealCard, sameCard)', (src) => { try { return card(src); } catch { return {}; } }, ['whole', 'alone', 'returns']),
        breakOf('السقوطُ لا يُحفظ', C, 'return { broken: true };', 'return { broken: false };', card, ['alone'], ['drawn', 'whole']),
        breakOf('والعرضُ الذي أُصلح يبقى غائباً', C, 'now.deal === was.deal ? null : { deal: now.deal, broken: false }', 'null', card, ['returns'], ['alone', 'whole']),
        breakOf('وما لم يتغيّر يُعاد رسمُه بلا نهاية', C, 'now.deal === was.deal ? null : { deal: now.deal, broken: false }', '({ deal: now.deal, broken: false })', card, ['alone'], ['whole', 'returns']),
    ];
    for (const run of breaks) await run();
    console.log(`\n${failed ? '❌' : '✅'} عرضٌ ببيانٍ تالف: ${passed} ناجح · ${failed} فاشل`);
    if (!failed) process.exitCode = 0;
}

main().catch((e) => { console.error('❌ توقّف الاختبار:', e); });
