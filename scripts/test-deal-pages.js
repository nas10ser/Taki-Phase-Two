#!/usr/bin/env node
/**
 * «لا توجد عروض» جوابٌ من الخادم، لا صمتُه (v17.54)
 * ═════════════════════════════════════════════════
 * صفحةُ المتجر ولوحةُ التاجر والمفضّلةُ كانت تسأل عن عروضها مرّةً وتبتلع الفشل. فمن فتح متجراً والشبكةُ منقطعةٌ قيل له
 * «لا توجد عروض حالياً»، ومن فتح محفوظاته قيل له «لم تحفظ أي عرض بعد»، ولا شيءَ يُسأل ثانيةً حين يعود الإنترنت.
 * وصفحةُ العرض لا تسأل عن عرضٍ خرج من القائمة بعد أن عُرض، وقد يكون لصاحب الجوّال طلبٌ عليه.
 *
 * يُشغَّل الخطّافُ الحقيقيُّ وصفحةُ المفضّلة الحقيقيّةُ على `dealRepository` و`dealAnswers` الحقيقيَّين، وتحتها جدولٌ صغير.
 */
'use strict';
const React = require('react');
const { makeLoader, read } = require('./lib/realModules');
const { mountScreen } = require('./lib/liveScreen');
const { makeBreakOf } = require('./lib/breakOf');
const { makeClock } = require('./lib/fakeClock');
const { row, NOW } = require('./lib/dealFormWorld');

process.exitCode = 1;
let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const HOOK = 'src/hooks/useStoreDeals.ts', FAV = 'src/pages/Favorites.tsx', FAILED = 'src/components/LoadFailed.tsx', MISSING = 'src/hooks/useMissingDeal.ts', REPO = 'src/repositories/dealRepository.ts', STORE = 'src/pages/StoreDetails.tsx', CARD = 'src/hooks/useStorePage.ts', DASH = 'src/pages/SellerDashboard.tsx', DEAL = 'src/pages/DealDetails.tsx';
const MIN = 60e3;

const world = ({ rows, favorites = [], lang = 'ar', patched = {} }) => {
    const w = { rows: new Map(rows.map((r) => [r.id, r])), down: false, slow: false, held: [], asked: 0, on: {}, clock: makeClock(), deals: [] };
    class Now extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW + w.clock.now()); } static now() { return NOW + w.clock.now(); } }
    const target = { addEventListener: (k, f) => { (w.on[k] ||= new Set()).add(f); }, removeEventListener: (k, f) => { w.on[k]?.delete(f); } };
    const document = { ...target, visibilityState: 'visible' }, window = { ...target };
    const from = (name) => {
        const keep = []; const add = (f) => { keep.push(f); return q; };
        const run = () => {
            if (name !== 'deals') return { data: [], error: null };
            w.asked += 1;
            return w.down ? { data: null, error: { message: 'Failed to fetch' } } : { data: [...w.rows.values()].filter((r) => keep.every((f) => f(r))).sort((a, b) => b.created_at - a.created_at), error: null };
        };
        const q = { select: () => q, order: () => q, limit: () => q, is: () => q, eq: (c, v) => add((r) => r[c] === v), neq: (c, v) => add((r) => r[c] !== v), in: (c, l) => add((r) => l.includes(r[c])),
            then: (ok, no) => Promise.resolve().then(run).then((a) => (w.slow && name === 'deals' ? new Promise((done) => w.held.push(() => done(a))) : a)).then(ok, no) };
        return q;
    };
    const quiet = () => null, supabase = { from, rpc: async () => ({ data: null, error: null }) };
    const load = makeLoader({ patched, globals: { Date: Now, document, window, setTimeout: w.clock.set, clearTimeout: w.clock.clear, console: { ...console, error() {}, warn() {}, log() {} } }, stubs: {
        'services/supabaseClient': { supabase, hasStoredSession: () => false }, supabaseClient: { supabase }, 'react-router-dom': { useHistory: () => ({ push() {} }) }, 'context/AppContext': { useApp: () => w.app },
        'components/BottomNav': quiet, 'utils/statusBand': { useBandSurface: () => ({ current: null }) },
        'components/SearchField': quiet, 'components/DealCard': (p) => React.createElement('b', null, `بطاقة ${p.deal.id}`),
    } });
    const answers = load('src/utils/dealAnswers.ts');
    w.load = load; w.document = document;
    w.fire = async (k) => { [...(w.on[k] || [])].forEach((f) => f()); await w.ui.settle(); };
    w.wait = async (ms) => { await w.clock.run(ms); await w.ui.settle(); };
    w.free = async () => { w.slow = false; w.held.splice(0).forEach((f) => f()); await w.ui.settle(); };
    w.mount = (Screen) => {
        const App = () => {
            const [deals, setDeals] = React.useState([]), [view, setView] = React.useState({ store: 'A', open: true });
            const takeDeals = React.useCallback((a, covers) => setDeals(answers.settle(a, covers)), []);
            w.deals = deals; w.view = (v) => setView((x) => ({ ...x, ...v }));
            w.app = { deals, takeDeals, favorites, language: lang, user: null, isAuthReady: true };
            return view.open ? React.createElement(Screen, { store: view.store }) : null;
        };
        w.ui = mountScreen(App);
        return w.ui.settle();
    };
    return w;
};
const shops = () => [row({ id: 'a1', store_id: 'A', created_at: NOW - 1 }), row({ id: 'a2', store_id: 'A', created_at: NOW - 2 }), row({ id: 'b1', store_id: 'B', created_at: NOW - 3 })];

const hookCases = async (patched = {}) => {
    const got = {};
    const start = async (prepare = () => {}) => {
        const w = world({ rows: shops(), patched }); prepare(w);
        const { useStoreDeals } = w.load(HOOK);
        w.states = [];
        await w.mount(({ store }) => { const { state, retry } = useStoreDeals(store); w.retry = retry; if (w.states[w.states.length - 1] !== state) w.states.push(state); return React.createElement('p', null, state); });
        w.ids = () => w.deals.map((d) => d.id).join();
        return w;
    };
    let w = await start();
    got.comes = w.states.join() === 'loading,ready' && w.ids() === 'a1,a2' && w.asked === 1;

    w = await start((x) => { x.down = true; });
    got.fails = w.states.join() === 'loading,failed' && w.ids() === '';
    w.down = false; w.retry(); await w.ui.settle();
    got.retry = w.states.join() === 'loading,failed,loading,ready' && w.ids() === 'a1,a2';

    w = await start((x) => { x.down = true; }); w.down = false; await w.fire('online');
    got.online = w.states.join() === 'loading,failed,loading,ready' && w.ids() === 'a1,a2';

    w = await start(); w.rows.delete('a2');
    await w.wait(30e3); await w.fire('visibilitychange'); const early = w.asked;
    w.document.visibilityState = 'hidden'; await w.wait(5 * MIN); await w.fire('visibilitychange'); const asleep = w.asked;
    w.document.visibilityState = 'visible'; await w.fire('visibilitychange');
    got.returns = early === 1 && asleep === 1 && w.asked === 2 && w.ids() === 'a1' && w.states.join() === 'loading,ready';
    w.down = true; await w.wait(5 * MIN); await w.fire('visibilitychange');
    got.keeps = w.asked === 3 && w.ids() === 'a1' && w.states.join() === 'loading,ready';

    w = await start((x) => { x.slow = true; }); w.retry(); w.retry(); await w.ui.settle();
    const once = w.held.length; await w.free();
    got.once = once === 1 && w.asked === 1 && w.states.join() === 'loading,ready';

    w = await start((x) => { x.slow = true; }); w.view({ store: 'B' }); await w.ui.settle();
    const late = w.held.splice(0, 1); await w.free(); late.forEach((f) => f()); await w.ui.settle();
    got.moves = w.ids() === 'b1' && w.states.join() === 'loading,ready';

    w = await start(); w.view({ open: false }); await w.ui.settle();
    got.leaves = Object.values(w.on).every((s) => s.size === 0);
    return got;
};

const favCases = async (patched = {}) => {
    const got = {};
    const open = async (o = {}, prepare = () => {}) => { const w = world({ rows: shops(), favorites: ['b1', 'a1'], patched, ...o }); prepare(w); await w.mount(w.load(FAV).default); return w; };
    const cards = (w) => (w.ui.text().match(/بطاقة \S+?(?=بطاقة|\s|$)/g) || []).map((x) => x.slice(6)).join();
    let w = await open(); await w.wait(1000);
    got.shown = cards(w) === 'b1,a1' && !w.ui.has('تعذّر');
    w = await open({}, (x) => { x.down = true; }); await w.wait(1000);
    got.lost = w.ui.has('تعذّر تحميل ما حفظته من عروض') && !w.ui.has('لم تحفظ أي عرض بعد') && !w.ui.has('لم يعد معروضاً');
    w.down = false; if (w.ui.buttons('🔄 إعادة المحاولة').length) await w.ui.press('🔄 إعادة المحاولة'); await w.wait(10);
    got.again = cards(w) === 'b1,a1' && !w.ui.has('تعذّر');
    w = await open({ favorites: ['x1', 'x2'] }); await w.wait(1000);
    got.erased = w.ui.has('ما حفظته لم يعد معروضاً: حذفه أصحابه') && !w.ui.has('لم تحفظ أي عرض بعد');
    w = await open({ favorites: [] }); await w.wait(1000);
    got.none = w.ui.has('لم تحفظ أي عرض بعد');
    w = await open({ lang: 'en' }, (x) => { x.down = true; }); await w.wait(1000);
    got.english = w.ui.has('Could not load your saved deals. Check your connection and try again.') && w.ui.has('🔄 Try again') && !/[\u0600-\u06ff]/.test(w.ui.text());
    return got;
};

/** صفحةُ العرض: السؤالُ عن عرضٍ ليس في القائمة، بأداته الحقيقيّة فوق خادمٍ وهميّ. */
const dealCases = async (patched = {}) => {
    const run = async (server, act = () => {}, down = false) => {
        const w = { list: [], asked: 0, seen: [], server, down, heard: [] };
        const q = { select: () => q, eq: () => q, maybeSingle: async () => { w.asked++; return w.down ? { data: null, error: { message: 'Failed to fetch' } } : { data: w.server ?? null, error: null }; } };
        const supabase = { from: () => q }, client = { supabase };
        const window = { addEventListener: (_, f) => { w.heard.push(f); }, removeEventListener: (_, f) => { w.heard = w.heard.filter((g) => g !== f); } };
        const { useMissingDeal } = makeLoader({ patched, globals: { window }, stubs: { 'services/supabaseClient': client, supabaseClient: client } })(MISSING);
        const Page = () => {
            const [, draw] = React.useState(0); w.draw = () => draw((n) => n + 1);
            const deal = w.list.find((d) => d.id === 'x');
            const take = React.useCallback((l) => { w.list = [...w.list, ...l]; w.draw(); }, []);
            w.now = useMissingDeal('x', !!deal, take);
            const said = deal ? deal.status : { wait: 'يُحمَّل', none: 'غير موجود', lost: 'تعذّر' }[w.now.answer];
            if (w.seen[w.seen.length - 1] !== said) w.seen.push(said);
            return React.createElement('p', null, said);
        };
        w.go = async () => { w.draw(); await w.ui.settle(4); };
        w.ui = mountScreen(Page); await w.ui.settle(4); await act(w);
        return w;
    };
    const row = (status) => ({ id: 'x', store_id: 's', item_name: 'عرض', status, images: [], created_at: 1, expires_in_minutes: 60 }), got = {};
    let w = await run(row('active'));
    got.asks = w.seen.join() === 'يُحمَّل,active' && w.asked === 1;
    w = await run(row('active'), async (v) => { v.server = row('deleted'); v.list = []; await v.go(); });
    got.again = w.seen.join() === 'يُحمَّل,active,يُحمَّل,deleted' && w.asked === 2;
    // سُئل عنه فلم يوجد، ثمّ وصل مع القائمة، ثمّ خرج منها
    w = await run(null, async (v) => { v.list = [{ id: 'x', status: 'active' }]; await v.go(); v.server = row('deleted'); v.list = []; await v.go(); });
    got.again = got.again && w.seen.join() === 'يُحمَّل,غير موجود,active,يُحمَّل,deleted';
    w = await run(null, async (v) => { await v.go(); await v.go(); });
    got.never = w.seen.join() === 'يُحمَّل,غير موجود' && w.asked === 1;
    // انقطع الإنترنت: «تعذّر» لا «غير موجود»، ويُعاد بزرّه أو بعودته، ولا يبقى مستمع
    w = await run(row('active'), async (v) => { v.down = false; v.now.retry(); await v.ui.settle(4); }, true);
    got.lost = w.seen.join() === 'يُحمَّل,تعذّر,يُحمَّل,active';
    w = await run(row('active'), async (v) => { v.down = false; v.heard.forEach((f) => f()); await v.ui.settle(4); }, true);
    got.back = w.seen.join() === 'يُحمَّل,تعذّر,يُحمَّل,active' && w.heard.length === 0;
    const s = patched[DEAL] ?? read(DEAL);
    got.page = /const missing = useMissingDeal\(id, !!deal, ingestDeals\);/.test(s) && /useNoIndex\(!deal \|\| deal\.status !== 'active', !!deal \|\| missing\.answer === 'none'\);/.test(s) && /if \(!deal && missing\.answer === 'wait'\) \{/.test(s)
        && /if \(missing\.answer === 'lost'\) return [^\n]*<LoadFailed [^\n]*onRetry=\{missing\.retry\}/.test(s);
    return got;
};

/** وبطاقةُ المتجر: اسمُه لمن يفتح رابطَه، وما يُقال إن لم يُعرف بعد. */
const cardCases = async (patched = {}) => {
    const open = async ({ card = null, owner = null, down = false, deals = 'ready' } = {}) => {
        const w = { asked: 0, card, owner, down, page: null };
        const rpc = async (fn) => {
            if (fn !== 'taki_store_page') return { data: null, error: null };
            w.asked++;
            return w.down ? { data: null, error: { message: 'Failed to fetch' } } : { data: { store: w.card, owner: w.owner, branches: [] }, error: null };
        };
        const window = { addEventListener() {}, removeEventListener() {} };
        const { useStorePage, storeOf, storeDoor } = makeLoader({ patched, globals: { window }, stubs: { 'services/supabaseClient': { supabase: { rpc } }, supabaseClient: { supabase: { rpc } } } })(CARD);
        w.seen = [];
        w.ui = mountScreen(() => {
            w.page = useStorePage('s1'); w.store = storeOf(w.page, 's1', true);
            const said = w.store ? w.store.name : storeDoor(w.page, deals);
            if (w.seen[w.seen.length - 1] !== said) w.seen.push(said);
            return React.createElement('p', null, said);
        });
        await w.ui.settle(4);
        return w;
    };
    const FRESH = { id: 's1', shop: 'متجر جديد', name: 'اسم صاحبه', lat: 24, lng: 46 }, got = {};
    let w = await open({ card: FRESH });
    got.fresh = w.seen.join() === 'wait,متجر جديد' && w.store.lat === 0 && w.store.googleMapsLink === '';
    got.nameless = (await open({ card: { ...FRESH, shop: '' } })).seen.join() === 'wait,اسم صاحبه';
    got.none = (await open()).seen.join() === 'wait,none' && (await open({ card: { ...FRESH, id: 's2' } })).seen.join() === 'wait,none';
    got.waits = (await open({ deals: 'loading' })).seen.join() === 'wait';
    got.dealsDown = (await open({ deals: 'failed' })).seen.join() === 'wait,retry';
    w = await open({ card: FRESH, down: true });
    got.down = w.seen.join() === 'wait,retry';
    w.down = false; w.page.retry(); await w.ui.settle(4);
    got.again = w.seen.join() === 'wait,retry,wait,متجر جديد' && w.asked === 2;
    w = await open({ card: FRESH, owner: { id: 's1', shop: 'متجري', lat: 21.5, lng: 39.1, google_maps_link: 'https://maps.app.goo.gl/x', address: 'حي' } });
    got.mine = w.store.name === 'متجري' && w.store.lat === 21.5 && w.store.address === 'حي';
    return got;
};

/** والصفحتان الكبيرتان تقرآن حالَ السؤال قبل أن تقولا «لا توجد». */
const wired = (patched = {}) => {
    const s = patched[STORE] ?? read(STORE), d = patched[DASH] ?? read(DASH);
    return {
        store: (s.match(/\)\) : dealsGap \?\? \(\w+\.active \? null :|\}\) : dealsGap \?\? \(unrated \|\| \w+\.active \? null :/g) || []).length === 3 && /const loaded = useStoreDeals\(id\);/.test(s) && /\{lost && <div[^\n]*<LoadFailed [^\n]*what=\{lost\} onRetry=\{again\}/.test(s) && (s.match(/<LoadFailed /g) || []).length === 3 && s.indexOf('const dealsGap') < s.indexOf("if (door === 'wait')")
            && /const door = store \? 'open' : storeDoor\(page, loaded\.state\);/.test(s) && /if \(door === 'retry'\) return [^\n]*<LoadFailed [^\n]*page\.retry\(\); loaded\.retry\(\);/.test(s),
        dash: /const ownDeals = useStoreDeals\(user\?\.id\);/.test(d) && /\{ownDeals\.state === 'failed' && <LoadFailed /.test(d),
    };
};

(async () => {
    console.log('\n🗂️  عروضُ المتجر والمحفوظات: ما وصل، وما تعذّر، وما حُذف\n');
    const say = async (names, got) => { for (const [k, name] of Object.entries(names)) check(name, got[k] === true, `${k} = ${got[k]}`); };
    await say({
        comes: 'سؤالٌ واحد، ثمّ عروضُ المتجر', fails: 'انقطع الإنترنت: تعذّر، لا «لا توجد عروض»', retry: 'وزرُّ الإعادة يُكملها',
        online: 'وعودةُ الإنترنت تُكملها بلا ضغطة', returns: 'العائدُ بعد غيابٍ يُسأل له من جديد: ما حُذف يخرج، والغيابُ القصيرُ لا يسأل',
        keeps: 'وإن تعذّر التجديدُ بقي ما عُرض', once: 'والضغطُ المتكرّر سؤالٌ واحد', moves: 'ومن انتقل إلى متجرٍ آخر لا يصله جوابُ الأوّل', leaves: 'ومن غادر لا يبقى خلفه مستمع',
    }, await hookCases());
    await say({
        shown: 'المفضّلة: المحفوظاتُ بترتيب حفظها', lost: 'وإن تعذّرت قيل إنها تعذّرت، لا «لم تحفظ أي عرض بعد»', again: 'وزرُّ الإعادة يُكملها',
        erased: 'وما حذفه أصحابُه يُقال فيه ذلك', none: 'ومن لم يحفظ شيئاً يُقال له ذلك', english: 'وكلُّها بالإنجليزيّة لمن اختارها',
    }, await favCases());
    await say({
        fresh: 'متجرٌ بلا عروضٍ بعدُ يُفتح باسمه للمشتري', nameless: 'ومن لم يُسمِّ متجرَه يُسمّى كما يسمّيه الخادمُ على عروضه', none: 'وما لا وجودَ له يُقال فيه ذلك بعد الجوابين', waits: 'ولا يُقال قبل أن تُجيب عروضُه',
        dealsDown: 'وإن تعذّرت عروضُه يُقال «تعذّر» لا «غير موجود»', down: 'وإن تعذّرت بطاقتُه كذلك', again: 'وزرُّ الإعادة يسأل عنها من جديد', mine: 'وصاحبُه يقرأ صفَّه هو بمكانه',
    }, await cardCases());
    await say({
        asks: 'صفحةُ العرض تسأل عمّا ليس في القائمة', again: 'وإن خرج منها بعد أن عُرض سألت من جديد، ولا تقول «غير موجود» قبل الجواب', never: 'وما ليس له وجودٌ يُسأل عنه مرّةً ويُقال فيه ذلك',
        lost: 'انقطع الإنترنت: تعذّر، لا «غير موجود»، وزرُّ الإعادة يفتحه', back: 'وعودةُ الإنترنت تفتحه بلا ضغطة', page: 'والصفحةُ تقول ما تقوله الأداة، ولا تُخرج من قوقل عرضاً تعذّر تحميلُه',
    }, await dealCases());
    await say({ store: 'صفحةُ المتجر تقرأ حالَ السؤال في تبويباتها الثلاثة', dash: 'ولوحةُ التاجر كذلك' }, wired());

    console.log('\n🔨 كسراتٌ متعمَّدة');
    const B = makeBreakOf(check), br = (cases) => (name, file, from, to, mustFail, mustPass) => B(name, read(file), from, to, (src) => cases({ [file]: src }), mustFail, mustPass);
    const h = br(hookCases), f = br(favCases), d = br(dealCases), c = br(cardCases), x = br(async (p) => wired(p));
    for (const run of [
        h('التعذّرُ يُقال «جاهز» (العيبُ نفسُه)', HOOK, "answer.ok || s === 'ready' ? 'ready' : 'failed'", "'ready'", ['fails'], ['comes', 'leaves']),
        h('والتجديدُ المتعذّرُ يمحو ما عُرض', HOOK, "answer.ok || s === 'ready' ? 'ready' : 'failed'", "answer.ok ? 'ready' : 'failed'", ['keeps'], ['comes', 'fails', 'retry']),
        h('وعودةُ الإنترنت لا تُسمع', HOOK, "window.addEventListener('online', back);", '', ['online'], ['comes', 'retry']),
        h('والعائدُ لا يُسأل له', HOOK, "document.addEventListener('visibilitychange', back);", '', ['returns'], ['comes', 'online']),
        h('وكلُّ التفاتةٍ سؤال', HOOK, ' && Date.now() - at > FRESH_MS', '', ['returns'], ['comes', 'online']),
        h('والصفحةُ المخفيّةُ تسأل', HOOK, "document.visibilityState === 'visible' && ", '', ['returns'], ['comes', 'online']),
        h('وكلُّ ضغطةٍ سؤال', HOOK, 'if (busy) return;', '', ['once'], ['comes', 'retry']),
        h('وجوابُ المتجر الأوّل يصل إلى الثاني', HOOK, 'if (!alive) return;', '', ['moves'], ['comes', 'retry']),
        h('والمستمعُ يبقى بعد المغادرة', HOOK, "window.removeEventListener('online', back);", '', ['leaves'], ['comes', 'online']),
        f('المفضّلةُ تبتلع الفشل (العيبُ نفسُه)', FAV, 'failed: !answer.ok', 'failed: false', ['lost', 'again', 'english'], ['shown', 'erased', 'none']),
        f('وتقول «لم تحفظ» لمن حُذف ما حفظه', FAV, '{favorites.length\n', '{false\n', ['erased'], ['shown', 'none', 'lost']),
        f('والزرُّ لا يسأل', FAV, 'setAsked({ ids: [], failed: false }); setAgain(n => n + 1);', 'setAsked({ ids: [], failed: false });', ['again'], ['lost', 'shown']),
        f('والجملةُ عربيّةٌ لمن اختار الإنجليزيّة', FAILED, 'isRTL ? `تعذّر', 'true ? `تعذّر', ['english'], ['lost', 'shown']),
        d('عرضٌ خرج من القائمة لا يُسأل عنه (العيبُ نفسُه)', MISSING, 'if (known) { asked.current = null; return; }', 'if (known) return;', ['again'], ['asks', 'never']),
        d('ويُقال «غير موجود» قبل الجواب', MISSING, "asked.current === id ? answer : 'wait' as const", 'answer', ['again'], ['asks', 'never']),
        d('والمستودعُ يبتلع الفشل (العيبُ نفسُه)', REPO, "eq('id', id).maybeSingle();\n        if (error) throw error;", "eq('id', id).maybeSingle();", ['lost', 'back'], ['asks', 'never']),
        d('والأداةُ تبتلعه', MISSING, "setAnswer('lost')", "setAnswer('none')", ['lost', 'back'], ['asks', 'again']),
        d('وعودةُ الإنترنت لا تُسمع', MISSING, "window.addEventListener('online', retry);", '', ['back'], ['lost', 'asks']),
        d('والإعادةُ لا تسأل', MISSING, 'asked.current = null; setTurn', 'setTurn', ['lost', 'back'], ['asks', 'never']),
        d('وما تعذّر يُخرَج من قوقل', DEAL, "!!deal || missing.answer === 'none');", "!!deal || missing.answer !== 'wait');", ['page'], ['asks', 'lost']),
        c('اسمُ المتجر من عروضه وحدها (العيبُ نفسُه)', CARD, 'return card && card.id === id ?', 'return false ?', ['fresh', 'again'], ['mine', 'none']),
        c('وبطاقةُ متجرٍ آخر تُقرأ', CARD, 'card && card.id === id ?', 'card ?', ['none'], ['fresh', 'mine']),
        c('متجرٌ لم يُسمَّ يُدعى «متجر» وعروضُه باسم صاحبه', CARD, 'card.shop || card.name ||', 'card.shop ||', ['nameless'], ['fresh', 'mine']),
        c('وصمتُ الخادم يُقال عنه «غير موجود»', CARD, 'ready: true, failed: true', 'ready: true, failed: false', ['down', 'again'], ['fresh', 'dealsDown']),
        c('وعروضٌ تعذّرت كذلك', CARD, "page.failed || deals === 'failed' ?", 'page.failed ?', ['dealsDown'], ['down', 'fresh']),
        c('ويُقال قبل أن تصل', CARD, "!page.ready || deals === 'loading' ?", '!page.ready ?', ['waits'], ['fresh', 'none']),
        c('والإعادةُ لا تسأل', CARD, '[storeId, turn]', '[storeId]', ['again'], ['fresh', 'down']),
        x('والصفحةُ لا تفرّق بينهما', STORE, "if (door === 'retry') return", 'if (false) return', ['store'], ['dash']),
        x('تبويبٌ في صفحة المتجر يقول «لا توجد» قبل الجواب', STORE, 'dealsGap ?? (pastSearch.active ? null :', '(pastSearch.active ? null :', ['store'], ['dash']),
        x('ولوحةُ التاجر لا تقول إنها تعذّرت', DASH, "{ownDeals.state === 'failed' && <LoadFailed ", "{false && <LoadFailed ", ['dash'], ['store']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} صفحاتُ العروض: ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ ' + (e.stack || e)); process.exitCode = 1; });
