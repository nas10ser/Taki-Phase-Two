#!/usr/bin/env node
/**
 * قائمةُ العروض: ما يدخلها وما يخرج منها، وإنهاءُ ما انتهى وقتُه، وما يُرى بعد حفظ عرض (v17.54)
 * ══════════════════════════════════════════════════════════════════
 * كانت الصفحةُ الأولى عند الإقلاع تحلّ محلَّ القائمة: فعرضٌ فُتح من رابطٍ مشارَكٍ ووصل قبلها يُرمى وتقول صفحتُه «العرض غير
 * موجود»، وعروضُ متجرٍ فُتح من رابطه تختفي. وما عداها كان يُدمج ولا يَنسى: عرضٌ حُذف والجوّالُ نائمٌ يبقى معروضاً. وإن
 * تعذّرت أجابت بقائمةٍ فارغة فأُفرغت الشاشةُ وما حُفظ لها. وكان مؤقّتُ النصف دقيقة على جهاز التاجر يحسب عمرَ العرض المجدول
 * من يوم كتابته، فيُنهيه على الخادم قبل موعده — ويكتب معه نسخةَ هذا الجهاز من العرض كاملةً فوق ما تغيّر بعدها.
 *
 * تُقصّ الدوالُّ من `AppContext.tsx` بنصّها وتُشغَّل على `dealRepository` و`dealAnswers` الحقيقيَّين، وتحتها جدولُ عروضٍ صغير.
 */
'use strict';
const ts = require('typescript');
const { makeLoader, read } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
const { makeClock } = require('./lib/fakeClock');
const { row, NOW } = require('./lib/dealFormWorld');

process.exitCode = 1;
let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const CTX = 'src/context/AppContext.tsx', REPO = 'src/repositories/dealRepository.ts', HELPERS = 'src/utils/helpers.ts', ANSWERS = 'src/utils/dealAnswers.ts';
const MIN = 60e3, HOUR = 60 * MIN;

const between = (src, from, to, shift = 0) => {
    const a = src.indexOf(from), z = src.indexOf(to, a);
    if (a < 0 || z < 0) throw new Error(`لم تُوجد القطعة: ${from.slice(0, 50)}`);
    return src.slice(a, z + shift);
};
const callback = (src, name) => `const ${name} = ${between(src, `    const ${name} = useCallback(`, '\n    }, [').slice(`    const ${name} = useCallback(`.length)}\n};`;
const parts = (src) => [
    callback(src, 'refreshDeals'), callback(src, 'ingestDeals'), callback(src, 'updateDeal'), callback(src, 'deleteDeal'),
    `const takeDeals = ${between(src, 'const takeDeals = useCallback(', ', []);').slice('const takeDeals = useCallback('.length)};`,
    `const poll = () => { ${between(src, 'let lastFeedPullAt = 0;', 'return () => clearInterval(interval);')} };`,
    `const timer = () => { ${between(src, 'const interval = setInterval(() => {\n            setDeals(prevDeals', 'return () => clearInterval(interval);')} };`,
].join('\n');

/** جدولُ العروض على الخادم، بما يفهمه من الأسئلة. */
const server = (w) => ({
    rpc: async () => ({ data: null, error: null }),
    from: (table) => {
        const keep = []; let value = null, gone = false, max = Infinity, one = false;
        const add = (f) => { keep.push(f); return q; };
        const run = () => {
            if (w.down || (w.noRead && !value)) return { data: null, error: { message: 'Failed to fetch' } };
            if (table !== 'deals') return { data: [], error: null };
            if (!value) w.reads += 1;
            if (w.tornAfter != null && !value && w.tornAfter-- <= 0) return { data: null, error: { message: 'Failed to fetch' } };
            const rows = [...w.rows.values()].filter((r) => keep.every((f) => f(r))).sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? 1 : -1));
            if (gone) rows.forEach((r) => w.rows.delete(r.id));
            if (value) { rows.forEach((r) => w.rows.set(r.id, { ...r, ...value })); w.writes.push({ value, ids: rows.map((r) => r.id) }); }
            return { data: one ? rows[0] || null : rows.slice(0, Math.min(max, w.cap || Infinity)), error: null };
        };
        const q = {
            select: () => q, order: () => q, update: (v) => { value = v; return q; }, delete: () => { gone = true; return q; }, limit: (n) => { max = n; return q; }, maybeSingle: () => { one = true; return q; },
            eq: (c, v) => add((r) => r[c] === v), neq: (c, v) => add((r) => r[c] !== v), in: (c, list) => add((r) => list.includes(r[c])),
            then: (ok, no) => Promise.resolve().then(run).then((a) => (w.slow ? new Promise((done) => w.held.push(() => done(a))) : a)).then(ok, no),
        };
        return q;
    },
});

const open = (rows, { patched = {}, before = [], me = 'S1' } = {}) => {
    const w = { rows: new Map(rows.map((r) => [r.id, r])), writes: [], said: [], stored: null, ticks: [], held: [], reads: 0, down: false, noRead: false, slow: false, tornAfter: null, healthy: false, page: { visibilityState: 'visible' }, net: { onLine: true } };
    const clock = makeClock();
    class Now extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW + clock.now()); } static now() { return NOW + clock.now(); } }
    const quiet = { ...console, error() {}, warn() {}, log() {} };
    const load = makeLoader({ patched, stubs: { 'services/supabaseClient': { supabase: server(w) }, supabaseClient: { supabase: server(w) } }, globals: { console: quiet, Date: Now } });
    const { dealRepository, DEALS_PAGE_SIZE } = load(REPO), { isDealExpiredByTime } = load(HELPERS), { mergeDealPages } = load('src/context/dealMerge.ts'), answers = load(ANSWERS);
    const words = load('src/utils/publishError.ts'), { dealLocationCount } = load('src/utils/dealRenewal.ts');
    w.deals = before;
    const scope = {
        dealRepository, DEALS_PAGE_SIZE, isDealExpiredByTime, mergeDealPages, dealLocationCount, ...answers, ...words, console: quiet, Date: Now, language: 'ar',
        setDeals: (f) => { w.deals = typeof f === 'function' ? f(w.deals) : f; },
        writeSnapshot: (_k, v) => { w.stored = v; }, userRef: { current: { id: me } },
        customAlert: async (t) => { w.said.push(t); }, customConfirm: async () => false, window: { location: { assign() {} } }, document: w.page, navigator: w.net,
        realtimeService: { isHealthy: () => w.healthy }, setInterval: (f) => { w.ticks.push(f); return 1; }, setTimeout: clock.set, clearTimeout: clock.clear,
    };
    const js = ts.transpileModule(parts(patched[CTX] || read(CTX)), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
    w.app = new Function('scope', `with (scope) { ${js}\n return { refreshDeals, ingestDeals, takeDeals, updateDeal, deleteDeal, poll, timer }; }`)(scope);
    w.deal = (id) => dealRepository.mapRowToDeal(w.rows.get(id));
    w.size = DEALS_PAGE_SIZE; w.go = (ms) => clock.run(ms); w.repo = dealRepository;
    w.one = async (id) => w.app.ingestDeals([await dealRepository.getById(id)]);
    w.store = async (id) => { const a = await dealRepository.getByStore(id); w.app.takeDeals(a, (d) => d.storeId === id); return a.ok; };
    w.kept = async (list) => { const a = await dealRepository.getByIds(list); w.app.takeDeals(a, (d) => list.includes(d.id)); return a.ok; };
    w.tick = async (n = 0) => { w.ticks[n](); await clock.run(50); };
    return w;
};
const many = (n) => Array.from({ length: n }, (_, i) => row({ id: `D${String(i).padStart(3, '0')}`, created_at: NOW - i * MIN }));
const ids = (list) => list.map((d) => d.id);

/** وما يدخل القائمةَ من غير سؤالٍ (نشرُ التاجر، والبثُّ الحيّ) يُسجَّل أنه سُمع عنه، والإقلاعُ يسأل السؤالَ نفسَه. */
const wired = (patched = {}) => {
    const src = patched[CTX] ?? read(CTX);
    return {
        boot: /Promise\.allSettled\(\[\s*refreshDeals\(\),/.test(src) && (src.match(/getFeedPage/g) || []).length === 1,
        published: /heardOf\(\[dealWithTime\]\);\s*setDeals\(/.test(src),
        live: src.split(/heardOf\(\[mapped\]\);\s*setDeals\(/).length === 3,        // ما تغيّر، وما حُذف
        edited: /heardOf\(\[now\]\);\s*setDeals\(/.test(src),
    };
};

const cases = async (patched = {}) => {
    const got = {}, o = { patched };
    const size = open([], o).size, all = many(size + 5), wanted = ids(all);

    let w = open(all, o);
    await w.app.refreshDeals();
    got.first = ids(w.deals).join() === wanted.slice(0, size).join() && w.stored.length === size;

    const old = open(all, o); await old.app.refreshDeals();
    w = open(all, { ...o, before: old.deals }); w.down = true;
    await w.app.refreshDeals();
    got.offline = w.deals.length === size && w.stored === null;
    w.app.poll(); w.down = false; await w.tick();
    got.back = ids(w.deals).join() === wanted.slice(0, size).join() && w.stored.length === size;

    // رابطٌ مشارَك: العرضُ أقدمُ من الصفحة الأولى، وجوابُه يصل قبلها
    const far = wanted[size + 2];
    w = open(all, o); w.slow = true;
    const page = w.app.refreshDeals(); await w.go(1); w.slow = false;
    await w.one(far); const seen = ids(w.deals).join() === far;
    w.held.forEach((f) => f()); await page;
    got.shared = seen && w.deals.length === size + 1 && w.deals.some((d) => d.id === far);
    await w.app.refreshDeals();
    got.shared = got.shared && w.deals.some((d) => d.id === far);
    w = open([...all, row({ id: 'S2-old', store_id: 'S2', created_at: NOW - 90 * HOUR })], o);
    await w.store('S2'); await w.app.refreshDeals();
    got.fromStore = w.deals.some((d) => d.id === 'S2-old') && w.deals.length === size + 1;

    // ما بقي من الزيارة السابقة: يُرى حتى يصل الجواب، ثمّ يخرج ما لم يذكره — ومعه تصويتُ من كان داخلاً
    w = open(all, { ...o, before: [{ ...old.deals[0], myAuthVote: true }, { ...old.deals[1], id: 'gone-before', createdAt: NOW - 99 * HOUR }] });
    await w.app.refreshDeals();
    got.leftover = ids(w.deals).join() === wanted.slice(0, size).join() && w.deals[0].myAuthVote !== true;

    // حُذف والجوّالُ نائم
    w = open(all, o); await w.app.refreshDeals(); await w.one(far);
    w.rows.set('D003', { ...w.rows.get('D003'), status: 'deleted' }); w.rows.delete('D004'); w.rows.set(far, { ...w.rows.get(far), status: 'deleted' });
    await w.app.refreshDeals();
    got.asleep = !w.deals.some((d) => d.id === 'D003' || d.id === 'D004') && w.deals.length === size + 1 && w.stored.every((d) => d.id !== 'D003');
    got.beyond = w.deals.some((d) => d.id === far);   // أقدمُ من آخر صفٍّ في الجواب: لا حكمَ عليه
    w = open(many(3), o); await w.app.refreshDeals(); w.rows.delete('D002'); await w.app.refreshDeals();
    got.whole = ids(w.deals).join() === 'D000,D001';   // المنصّةُ كلُّها في صفحة: الغائبُ محذوفٌ ولو كان الأقدم

    // مشترٍ يفتح طلبَه على عرضٍ حذفه متجرُه: يصل بسؤالٍ عن رقمه، ولا تُسقطه أحدثُ صفحة
    w = open(many(3), o); w.rows.set('D001', { ...w.rows.get('D001'), status: 'deleted' }); await w.app.refreshDeals(); await w.one('D001'); await w.app.refreshDeals();
    got.ordered = w.deals.some((d) => d.id === 'D001' && d.status === 'deleted');

    // نُشر أو وصل بالبثّ بعد أن أُرسل السؤال
    w = open(many(3), o); await w.app.refreshDeals(); w.slow = true;
    const late = w.app.refreshDeals(); await w.go(1); w.slow = false;
    w.app.ingestDeals([w.repo.mapRowToDeal(row({ id: 'new', created_at: NOW + 1 }))]);
    w.held.forEach((f) => f()); await late;
    got.born = ids(w.deals).join() === 'new,D000,D001,D002';
    await w.app.refreshDeals();
    got.born = got.born && ids(w.deals).join() === 'D000,D001,D002';   // والسؤالُ الذي بعده يَحكم: ليس على الخادم

    // طُلبت القائمةُ ثمّ حفظ التاجرُ وأوقف وحذف، ثمّ وصل جوابُها: يحمل ما كان قبلها
    w = open(many(4), o); await w.app.refreshDeals(); w.slow = true;
    const past = w.app.refreshDeals(); await w.go(1); w.slow = false;
    const [d0, d1] = w.deals; await w.app.updateDeal({ ...d0, discountedPrice: 7 }, d0); await w.app.updateDeal({ ...d1, status: 'paused' }, d1, 'paused'); await w.app.deleteDeal('D002');
    w.held.splice(0).forEach((f) => f()); await past;
    const told = (id) => w.deals.find((d) => d.id === id);
    got.outdated = told('D000').discountedPrice === 7 && told('D001').status === 'paused' && !told('D002') && !!told('D003');
    // وسؤالان طائران معاً، تغيّر السعرُ بينهما: أحدثُهما طلباً يغلب، سبق جوابُه أو لحق
    for (const order of [[0, 1], [1, 0]]) {
        w = open(many(3), o); await w.app.refreshDeals(); w.slow = true;
        const flying = [w.app.refreshDeals()]; await w.go(1); w.rows.set('D000', { ...w.rows.get('D000'), discounted_price: 5 }); flying.push(w.store('S1')); await w.go(1); w.slow = false;
        const [first, second] = w.held.splice(0); for (const i of order) { [first, second][i](); await flying[i]; }
        got.outdated = got.outdated && w.deals.find((d) => d.id === 'D000').discountedPrice === 5;
    }

    // متجرٌ بعينه
    const shops = [row({ id: 'a1', store_id: 'A', created_at: NOW - 1 }), row({ id: 'b1', store_id: 'B', created_at: NOW - 2 }), row({ id: 'a2', store_id: 'A', created_at: NOW - 3 })];
    w = open(shops, o); await w.store('A'); await w.store('B'); w.rows.delete('a2'); w.rows.delete('b1');
    await w.store('A');
    got.store = ids(w.deals).join() === 'a1,b1';
    w.rows.delete('a1'); await w.store('A');
    got.emptied = ids(w.deals).join() === 'b1';
    w.down = true; const failedStore = await w.store('B');
    got.storeLost = failedStore === false && ids(w.deals).join() === 'b1';

    // متجرٌ كبير: جوابُ الخادم مقصوصٌ عند ألف صفّ، فما هو أقدمُ من آخر صفٍّ لا يُعدّ محذوفاً
    const big = Array.from({ length: 1002 }, (_, i) => row({ id: `B${String(i).padStart(4, '0')}`, store_id: 'B', created_at: NOW - i * MIN }));
    w = open(big, o); await w.one('B1001'); w.cap = 1000; await w.store('B');
    got.capped = w.deals.length === 1001 && w.deals.some((d) => d.id === 'B1001');

    // المحفوظات على دفعتين، والثانيةُ تنقطع
    const saved = ids(Array.from({ length: 120 }, (_, i) => ({ id: `D${String(i).padStart(3, '0')}` })));
    w = open(many(120), o); const all120 = await w.kept(saved);
    got.saved120 = all120 === true && w.deals.length === 120;
    w.rows.delete('D005'); w.rows.delete('D110'); w.tornAfter = 1;
    const part = await w.kept(saved); w.tornAfter = null;
    got.partial = part === false && w.deals.length === 120;
    await w.kept(saved);
    got.savedGone = w.deals.length === 118;

    w = open(all, o); await w.app.refreshDeals(); w.down = true; await w.app.refreshDeals();
    got.refresh = w.deals.length === size && w.stored.length === size;

    // تعذّر الحذفُ والقائمةُ تجدّدت أثناءه: يعود مرّةً واحدةً وفي مكانه
    w = open(many(3), o); await w.app.refreshDeals();
    w.repo.remove = async () => { await w.app.refreshDeals(); throw new Error('x'); };
    await w.app.deleteDeal('D001');
    got.undeleted = ids(w.deals).join() === 'D000,D001,D002' && w.said.length === 1;

    // الاستطلاع: نصفُ دقيقةٍ حين تنقطع القناة، وخمسُ دقائق حين تكون سليمة، ولا شيء لصفحةٍ مخفيّةٍ أو جوّالٍ بلا إنترنت
    const asks = async (set, steps) => { w = open(many(3), o); set(w); w.app.poll(); const n = []; for (const ms of steps) { await w.go(ms); await w.tick(); n.push(w.reads); } return n.join(); };
    got.calm = await asks((x) => { x.healthy = true; }, [0, 30e3, 200e3, 300e3]) === '1,1,1,2';
    got.eager = await asks(() => {}, [0, 30e3, 30e3]) === '1,2,3';
    got.hidden = await asks((x) => { x.page.visibilityState = 'hidden'; }, [0, 400e3]) === '0,0';
    got.noNet = await asks((x) => { x.net.onLine = false; }, [0, 400e3]) === '0,0';

    const time = [
        row({ id: 'mine', created_at: NOW - 3 * HOUR, expires_in_minutes: 120 }), row({ id: 'theirs', store_id: 'S2', created_at: NOW - 3 * HOUR, expires_in_minutes: 120 }),
        row({ id: 'soon', created_at: NOW - 72 * HOUR, starts_at: NOW + HOUR, expires_in_minutes: 120 }), row({ id: 'begun', created_at: NOW - 72 * HOUR, starts_at: NOW - HOUR, expires_in_minutes: 120 }),
        row({ id: 'live', created_at: NOW - HOUR }), row({ id: 'gone', created_at: NOW - 90 * HOUR, expires_in_minutes: 120, status: 'expired' }),
    ];
    w = open(time, o); await w.app.refreshDeals();
    w.rows.set('mine', { ...w.rows.get('mine'), item_name: 'اسمٌ من جهازٍ آخر' });
    w.app.timer(); await w.tick();
    const states = () => ['mine', 'theirs', 'soon', 'begun', 'live', 'gone'].map((id) => w.deals.find((d) => d.id === id).status).join();
    got.scheduled = states() === 'expired,expired,active,active,active,expired';
    got.own = w.writes.length === 1 && w.writes[0].ids.join() === 'mine' && w.rows.get('theirs').status === 'active';
    got.alone = Object.keys(w.writes[0]?.value || {}).join() === 'status' && w.rows.get('mine').item_name === 'اسمٌ من جهازٍ آخر' && w.rows.get('mine').status === 'expired';
    await w.tick();
    got.once = w.writes.length === 1;
    w = open([row({ id: 'mine', created_at: NOW - 3 * HOUR, expires_in_minutes: 120 })], o); await w.app.refreshDeals();
    w.rows.set('mine', { ...w.rows.get('mine'), status: 'deleted' }); w.app.timer(); await w.tick();
    got.deleted = w.rows.get('mine').status === 'deleted';
    // جهازٌ كان نائماً، والعرضُ جُدِّد أو مُدِّد من جهازٍ آخر
    const slept = async (change) => {
        w = open([row({ id: 'mine', created_at: NOW - 3 * HOUR, expires_in_minutes: 120 })], o); await w.app.refreshDeals();
        w.rows.set('mine', { ...w.rows.get('mine'), ...change }); w.app.timer(); await w.tick();
        return w.rows.get('mine').status;
    };
    got.renewed = await slept({ created_at: NOW - MIN }) === 'active' && await slept({ expires_in_minutes: 600 }) === 'active' && await slept({}) === 'expired';

    const edit = async (before, prepare = () => {}) => {
        w = open(many(3), o); await w.app.refreshDeals();
        const was = w.deal('D001'); w.deals = before(w.deals); prepare(w);
        const ok = await w.app.updateDeal({ ...was, itemName: 'شاي' }, was);
        return { ok, name: w.deals.find((d) => d.id === 'D001')?.itemName, list: ids(w.deals).join() };
    };
    let r = await edit((x) => x, (x) => { x.rows.set('D001', { ...x.rows.get('D001'), description: 'كتبه الخادم' }); });
    got.saved = r.ok === true && r.name === 'شاي' && r.list === 'D000,D001,D002' && w.deals[1].description === 'كتبه الخادم';
    r = await edit((x) => x.filter((d) => d.id !== 'D001'));
    got.missing = r.ok === true && r.name === 'شاي' && r.list === 'D000,D001,D002';
    r = await edit((x) => x, (x) => { x.noRead = true; });
    got.unread = r.ok === true && r.name === 'شاي' && r.list === 'D000,D001,D002';
    r = await edit((x) => x, (x) => { x.down = true; });
    got.refused = r.ok === false && r.name === 'قهوة اليوم' && w.said.length === 1;
    r = await edit((x) => x, (x) => { x.rows.set('D001', { ...x.rows.get('D001'), status: 'deleted' }); });
    got.erased = r.ok === false && w.said.length === 1 && /حُذف/.test(w.said[0]) && w.rows.get('D001').item_name === 'قهوة اليوم';
    return got;
};

(async () => {
    console.log('\n🧺 قائمةُ العروض: الانقطاعُ والوقتُ والحفظ\n');
    const NAMES = {
        first: 'أحدثُ صفحةٍ عند الإقلاع، وتُحفظ للزيارة القادمة',
        offline: 'أقلع بلا إنترنت: يبقى ما حُفظ من الزيارة السابقة، ولا يُمحى المحفوظ',
        back: 'وعاد الإنترنت: تأتي الصفحةُ الأولى وحدها بعد نصف دقيقة',
        shared: 'عرضٌ فُتح من رابطٍ مشارَكٍ يبقى حين تصل الصفحةُ الأولى بعده، وحين تتجدّد',
        fromStore: 'وعروضُ متجرٍ فُتح من رابطه كذلك',
        leftover: 'وما بقي من الزيارة السابقة ولم يذكره الخادمُ يخرج، ولا يُنسب تصويتُ من سبق لمن دخل بعده',
        asleep: 'عرضٌ حُذف والجوّالُ نائمٌ يخرج عند العودة، ومن المحفوظ',
        beyond: 'وما هو أقدمُ من آخر صفٍّ في الجواب لا يُعدّ محذوفاً',
        whole: 'وإن كانت المنصّةُ كلُّها في صفحةٍ واحدة خرج الغائبُ ولو كان الأقدم',
        ordered: 'ومن له طلبٌ على عرضٍ حذفه متجرُه يبقى العرضُ أمامه',
        born: 'وعرضٌ نُشر بعد إرسال السؤال لا يُسقطه جوابُه، ويُسقطه ما بعده إن لم يكن على الخادم',
        outdated: 'وقائمةٌ طُلبت قبل الحفظ ووصلت بعده لا تعيد السعرَ القديم ولا ما أُوقف أو حُذف، والأحدثُ طلباً يغلب',
        store: 'سؤالُ متجرٍ يُخرج ما حُذف منه وحده',
        emptied: 'ومتجرٌ لم يبقَ له عرضٌ تخلو قائمتُه',
        storeLost: 'وإن تعذّر السؤالُ بقي ما عُرض، وقيل إنه تعذّر',
        capped: 'ومتجرٌ له أكثرُ من ألف عرض: ما قصّه الخادمُ لا يُعدّ محذوفاً',
        saved120: 'المحفوظاتُ كلُّها، ولو كانت على دفعتين',
        partial: 'وإن انقطعت الثانيةُ عُرض ما وصل ولم يُحذف شيء',
        savedGone: 'وما حُذف من المحفوظات يخرج',
        refresh: 'والتحديثُ المتعذّرُ لا يغيّر شيئاً',
        undeleted: 'وعرضٌ تعذّر حذفُه يعود مرّةً واحدةً وفي مكانه',
        calm: 'القناةُ سليمة: سؤالٌ كلَّ خمس دقائق لا كلَّ نصف دقيقة',
        eager: 'والقناةُ مقطوعة: كلَّ نصف دقيقة',
        hidden: 'والصفحةُ المخفيّةُ لا تسأل',
        noNet: 'ولا جوّالٌ بلا إنترنت',
        scheduled: 'العرضُ المجدولُ لا ينتهي قبل موعد بدئه ولا قبل تمام مدّته، والمنتهي ينتهي',
        own: 'وجهازُ التاجر يكتب نهايةَ عروضه وحدها',
        alone: 'ويكتب الحالَ وحدها: ما تغيّر من جهازٍ آخر باقٍ',
        once: 'ومرّةً واحدة',
        deleted: 'وعرضٌ حُذف من جهازٍ آخر لا يعود «منتهياً»',
        renewed: 'وعرضٌ جُدِّد أو مُدِّد من جهازٍ آخر لا يُنهيه جهازٌ كان نائماً',
        saved: 'بعد الحفظ يُعرض ما في القاعدة لا ما كُتب',
        missing: 'وعرضٌ خرج من القائمة والنموذجُ مفتوحٌ يعود إليها في مكانه',
        unread: 'وإن تعذّرت قراءتُه عُرض ما كُتب',
        refused: 'وما رُفض حفظُه: يُقال سببُه، ولا يتغيّر في القائمة شيء',
        erased: 'وما حُذف قبل حفظه: يُقال إنه حُذف',
    };
    const got = await cases();
    for (const [k, name] of Object.entries(NAMES)) check(name, got[k] === true, `${k} = ${got[k]}`);
    const WIRED = { boot: 'والإقلاعُ يسأل السؤالَ نفسَه الذي يسأله الاستطلاع', published: 'ما نشره التاجرُ يُسجَّل أنه سُمع عنه', live: 'وما وصل بالبثّ', edited: 'وما عُدِّل' };
    for (const [k, name] of Object.entries(WIRED)) check(name, wired()[k] === true, k);

    const B = makeBreakOf(check);
    const br = (name, file, from, to, mustFail, mustPass) => B(name, read(file), from, to, (src) => cases({ [file]: src }), mustFail, mustPass);
    console.log('\n🔨 كسراتٌ متعمَّدة');
    const wi = (name, from, to, mustFail, mustPass) => B(name, read(CTX), from, to, (src) => wired({ [CTX]: src }), mustFail, mustPass);
    for (const run of [
        wi('الإقلاعُ يضع الصفحةَ بيده', '                    refreshDeals(),', '                    dealRepository.getFeedPage().then(p => setDeals(p.deals)),', ['boot'], ['published', 'live']),
        wi('والمنشورُ لا يُسجَّل', '        heardOf([dealWithTime]);\n', '', ['published'], ['boot', 'live']),
        wi('ولا ما وصل بالبثّ', '\n\n                        heardOf([mapped]);\n', '\n\n', ['live'], ['boot', 'published']),
        wi('ولا ما عُدِّل', 'heardOf([now]); ', '', ['edited'], ['boot', 'published']),
        br('تعذّرت الأولى فأُفرغت القائمة (العيبُ نفسُه)', CTX, 'if (!page.ok) return false;', '', ['offline'], ['first', 'saved']),
        br('والخادمُ يُخفي أنها تعذّرت', REPO, "console.error('❌ Deal feed page fetch failed:', e);\n            return { ok: false,", "console.error('❌ Deal feed page fetch failed:', e);\n            return { ok: true,", ['offline', 'refresh'], ['first', 'saved']),
        br('الأولى تحلّ محلَّ القائمة (العيبُ نفسُه)', CTX, 'const list = next(prev);', 'next(prev); const list = page.deals;', ['shared', 'fromStore', 'beyond'], ['first', 'leftover']),
        br('ولا تَنسى ما حُذف (العيبُ نفسُه)', ANSWERS, 'answer.ok ? prev.filter(d => !gone(d)) : prev', 'prev', ['asleep', 'whole', 'store', 'emptied', 'savedGone'], ['first', 'shared']),
        br('والمتعذّرُ يُخرج ما لم يصل', ANSWERS, 'answer.ok ? prev.filter(d => !gone(d)) : prev', 'prev.filter(d => !gone(d))', ['storeLost', 'partial'], ['store', 'asleep']),
        br('وما بعد آخر صفٍّ يُعدّ محذوفاً', ANSWERS, "const oldest = answer.hasMore ? Number(answer.deals[answer.deals.length - 1]?.createdAt) : -Infinity;", 'const oldest = -Infinity;', ['shared', 'fromStore', 'beyond', 'capped'], ['whole', 'store']),
        br('والمتجرُ الكبيرُ يفقد ما قصّه الخادم', REPO, 'hasMore: list.length >= ROWS_PER_ANSWER', 'hasMore: false', ['capped'], ['store', 'shared']),
        br('والمحذوفُ يخرج من أمام صاحب الطلب', ANSWERS, "&& d.status !== 'deleted' && covers(d)", '&& covers(d)', ['ordered'], ['asleep', 'store']),
        br('وجوابٌ أقدمُ من الحفظ يغلبه', ANSWERS, 'if (!late.size) return list;', 'return list;', ['outdated'], ['asleep', 'store']),
        br('وما حُذف يعود به', ANSWERS, 'list.filter(d => !late.has(d.id) || mine.has(d.id))', 'list', ['outdated'], ['asleep', 'store']),
        br('والحذفُ لا يُسمع عنه', CTX, '            heardOf([{ id }]);\n', '', ['outdated'], ['asleep', 'store']),
        br('وآخرُ الجوابين وصولاً يُردّ', ANSWERS, 'told.set(d.id, answer.asked);', 'told.set(d.id, step);', ['outdated'], ['asleep', 'store']),
        br('وأقدمُهما يغلب إن لحق', ANSWERS, ' if (!late.has(d.id)) told.set(d.id, answer.asked);', '', ['outdated'], ['asleep', 'store']),
        br('والمنشورُ الآن يُسقطه جوابٌ سُئل قبله', ANSWERS, '&& (heard.get(d.id) ?? 0) <= answer.asked', '', ['born'], ['asleep', 'store']),
        br('ورقمُ السؤال من وقت الجواب', REPO, "        const asked = askedNow();\n        try {\n            const { data, error } = await supabase.from('deals').select(DEAL_SELECT).neq('status', 'deleted')\n                .order", "        let asked = 0;\n        try {\n            const { data, error } = await supabase.from('deals').select(DEAL_SELECT).neq('status', 'deleted')\n                .order", ['asleep', 'whole'], ['first', 'store']),
        br('وما وصل بالبثّ لا يُسمع عنه', CTX, '        if (!under) heardOf(incoming);\n', '', ['shared', 'born'], ['first', 'store']),
        br('ويبقى ما في ذاكرة الزيارة السابقة', ANSWERS, 'next(prev.filter(d => known.has(d.id)))', 'next(prev)', ['leftover'], ['first', 'shared']),
        br('وسؤالُ متجرٍ يَحكم على غيره', ANSWERS, "&& d.status !== 'deleted' && covers(d)", "&& d.status !== 'deleted'", ['store'], ['asleep', 'whole']),
        br('والمتعذّرُ حذفُه يتكرّر (العيبُ نفسُه)', CTX, 'setDeals(prev => mergeDealPages(prev, [removedDeal!]));', 'setDeals(prev => [removedDeal!, ...prev]);', ['undeleted'], ['saved', 'missing']),
        br('الاستطلاعُ كلَّ نصف دقيقة والقناةُ سليمة', CTX, 'if (healthy && Date.now() - lastFeedPullAt < HEALTHY_INTERVAL) return;', '', ['calm'], ['eager', 'hidden', 'noNet']),
        br('والصفحةُ المخفيّةُ تسأل', CTX, "            if (document.visibilityState !== 'visible') return;\n            if (typeof navigator !== 'undefined' && navigator.onLine === false) return;\n            let healthy", "            if (typeof navigator !== 'undefined' && navigator.onLine === false) return;\n            let healthy", ['hidden'], ['calm', 'noNet']),
        br('وجوّالٌ بلا إنترنت يسأل', CTX, "            if (typeof navigator !== 'undefined' && navigator.onLine === false) return;\n            let healthy", '            let healthy', ['noNet'], ['calm', 'hidden']),
        br('عمرُ المجدول من يوم كتابته (العيبُ نفسُه)', CTX, "d.status !== 'expired' && isDealExpiredByTime(d)", "d.status !== 'expired' && Date.now() > d.createdAt + (d.expiresInMinutes || 120) * 60000", ['scheduled'], ['first', 'alone']),
        br('كلُّ زائرٍ يكتب نهايةَ عروض غيره', CTX, '&& d.storeId === userRef.current?.id', '', ['own'], ['scheduled']),
        br('والنهايةُ تكتب نسخةَ الجهاز كاملة (العيبُ نفسُه)', REPO, "update({ status: 'expired' })", "update({ status: 'expired', item_name: 'قهوة اليوم' })", ['alone'], ['scheduled', 'own']),
        br('والمحذوفُ يصير «منتهياً»', REPO, ".in('status', ['active', 'paused'])", '', ['deleted'], ['own', 'alone']),
        br('وجهازٌ نائمٌ يُنهي ما جُدِّد (العيبُ نفسُه)', REPO, ".eq('created_at', deal.createdAt)", '', ['renewed'], ['scheduled', 'deleted']),
        br('أو ما مُدِّد', REPO, ".eq('expires_in_minutes', deal.expiresInMinutes)", '', ['renewed'], ['scheduled', 'deleted']),
        br('والمنتهي يُكتب كلَّ نصف دقيقة', CTX, "d.status !== 'expired' && isDealExpiredByTime(d)", 'isDealExpiredByTime(d)', ['once'], ['scheduled', 'deleted']),
        br('والغائبُ لا يعود بعد حفظه', CTX, 'setDeals(prev => mergeDealPages([now], prev));', 'setDeals(prev => prev.map(x => (x.id === now.id ? now : x)));', ['missing'], ['saved', 'unread']),
        br('وما تعذّرت قراءتُه يبقى قديماً', CTX, '.catch(() => null) ?? deal;', '.catch(() => null); if (!now) return true;', ['unread'], ['saved', 'missing']),
        br('ويُعرض ما كُتب لا ما في القاعدة', CTX, 'const now = await dealRepository.getById(deal.id).catch(() => null) ?? deal;', 'const now = deal;', ['saved'], ['unread', 'missing']),
        br('والمرفوضُ يُعرض كأنه حُفظ', CTX, "saveErrorMessage(error, language === 'ar')\n            );\n            return false;", "saveErrorMessage(error, language === 'ar')\n            );", ['refused', 'erased'], ['saved']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} قائمةُ العروض: ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ ' + (e.stack || e)); process.exitCode = 1; });
