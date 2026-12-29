#!/usr/bin/env node
/**
 * test-store-analytics.js — أرقامُ المتجر الذي اختاره المدير، لا أرقامُ المدير (v17.52)
 *
 * شاشةُ «تحليلات متجر» تعرض مكوّنَ التاجر نفسَه، والمكوّنُ كان يسأل الخادمَ عن صاحب الجلسة: فقرأ المديرُ أرقامَ
 * حسابه تحت اسم كلّ متجر. هنا المكوّناتُ نفسُها تُشغَّل فوق خادمٍ بديلٍ يعرف متجرين وصاحبَ جلسة، لكلٍّ رقمُه.
 */
process.exitCode = 1;
const React = require('react');
const { makeLoader, read } = require('./lib/realModules');
const { mountScreen } = require('./lib/liveScreen');
const { makeBreakOf } = require('./lib/breakOf');
const { sqlCode } = require('./lib/migrationText');

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };

const DASH = 'src/pages/SellerDashboard.tsx', VIEW = 'src/components/seller/SellerAnalytics.tsx', CARD = 'src/components/seller/FeedbackCard.tsx', PAGE = 'src/pages/admin/AdminSellerAnalytics.tsx', SQL = 'supabase/migrations/v17_52b_helper_permissions.sql';
const FEED = (liked) => ({ ok: true, liked, total: 100, platform_liked: 50, platform_total: 100, reasons: [], weak: [], min_votes: 1, min_pct: 10 });
/** لكلٍّ رقمُ مشاهداتٍ لا يشبه غيرَه، ولا تكتبه تواريخُ الرسم («30/11» ثمّ «15/12» فيها «111»). */
const VIEWS = { me: 770, s1: 880, s2: 990 }, LIKED = { me: 71, s1: 72, s2: 73 };
const numbers = (who, more = {}) => ({ lifetime: { orders: 4, all_orders: 4, revenue: 40, completed: 2 }, deals: { views: VIEWS[who], active: 1, total: 1 }, trend: [], hours: [], ...more });
const NOTHING = { lifetime: { orders: 0, all_orders: 0 }, deals: { total: 0, views: 0 } };

/** `throws`: النداءُ يرمي. `stores`: قائمةُ المتاجر كما تُجيب. `down`: النداءُ يعود بخطأ. `hold`: لا يعود حتى `release()`. `answer`: جوابٌ بعينه بدل الأرقام. */
const mount = async (file, props, { patched = {}, down = false, hold = false, throws = false, stores = async () => [{ id: 's1', shop: 'Rose' }, { id: 's2', shop: 'Palm' }], answer, language = 'en' } = {}) => {
    const asked = [], waiting = [], state = { down, hold };
    const reply = (fn, args) => {
        if (state.down) return { data: null, error: { code: 'PGRST202', message: 'x' } };
        if (fn === 'merchant_feedback_summary') return { data: FEED(LIKED.me), error: null };
        if (answer) return { data: typeof answer === 'function' ? answer(args) : answer, error: null };
        if (fn === 'seller_order_stats') return { data: numbers('me'), error: null };
        if (fn === 'admin_store_order_stats') return { data: { ...numbers(args.p_store_id), feedback: FEED(LIKED[args.p_store_id]) }, error: null };
        return { data: null, error: { message: `لا جوابَ لـ${fn}` } };
    };
    const rpc = async (fn, args = {}) => {
        asked.push([fn, args]);
        if (throws) throw new Error('انقطاع');
        if (state.hold) await new Promise((r) => { waiting.push(r); });
        return reply(fn, args);
    };
    const tables = [];
    const supabase = { rpc, from: (t) => { tables.push(t); throw new Error(`قُرئ جدولُ ${t}`); } };
    const load = makeLoader({ patched, globals: { window: { setTimeout: (f) => setTimeout(f, 0), clearTimeout }, setTimeout: (f) => setTimeout(f, 0) }, stubs: {
        supabaseClient: { supabase }, 'services/supabaseClient': { supabase }, 'context/AppContext': { useApp: () => ({ language }) },
        'services/adminService': { adminService: { listStores: stores } },
        'utils/lazyBoundary': { lazyBoundary: () => load(VIEW).default },
        'components/admin/ui/AdminKit': { AdmSection: ({ title, desc, children }) => React.createElement('section', null, title, desc, children), AdmSkeleton: () => null, AdmError: ({ message, onRetry }) => React.createElement('p', null, message, React.createElement('button', { onClick: onRetry }, 'again')) },
    } });
    const ui = mountScreen(load(file).default, props);
    const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => { setTimeout(r, 1); }); };
    const press = async (label) => { const ok = await ui.press(label).then(() => true, () => false); await settle(); return ok; };
    /** يصل جوابٌ واحدٌ بعينه من المعلّقة: الأحدثُ قبل الأقدم. */
    const free = async (i) => { waiting.splice(i, 1)[0](); await settle(); };
    const type = async (s) => { ui.type(ui.all((h) => h.type === 'input')[0], s); await settle(); };
    const release = async () => { state.hold = false; waiting.splice(0).forEach((r) => r()); await settle(); };
    await settle();
    return { ui, asked, tables, state, settle, press, release, free, type, says: (s) => ui.text().includes(s), names: () => asked.map(([fn]) => fn).join(' '), days: () => asked.filter(([fn]) => fn !== 'merchant_feedback_summary').map(([, a]) => a.p_days).join(' ') };
};
/** أرقامٌ تُعرض: عناوينُ البطاقات مرسومة. وقبل الجواب وعند التعذّر لا تُرسم. */
const drawn = (m) => /Revenue|Views/.test(m.ui.text());

const cases = async (t) => {
    const patched = { [VIEW]: t.view, [CARD]: t.card, [PAGE]: t.page };
    const view = (props, more) => mount(VIEW, { isRTL: false, ...props }, { patched, ...more });
    const S1 = { storeId: 's1' };
    const own = await view({}), store = await view(S1);

    // قبل الجواب · تعذّرٌ · إعادةٌ معلّقة · ثمّ جواب
    const first = await view(S1, { hold: true }), waits = first.says('Loading') && !drawn(first), firstAr = await view({ isRTL: true }, { hold: true });
    const off = await view(S1, { down: true }), offAr = await view({ isRTL: true }, { down: true });
    const said = off.says('Could not load the numbers.') && !drawn(off) && !off.says('Loading');
    off.state.hold = true; const pressed = await off.press('Try again');
    const again = pressed && off.asked.length === 2 && off.says('Loading') && !drawn(off) && !off.says('Could not');
    off.state.down = false; await off.release();
    const back = off.says('880') && !off.says('Could not') && !off.says('Loading');

    // مدّةٌ أخرى: معلّقةٌ ثمّ متعذّرة، ثمّ العودةُ إلى الأولى
    const r = await view(S1); r.state.hold = true; await r.press('90d');
    const busy = /aria-busy="true"/.test(r.ui.html()) && r.says('880') && !r.says('Loading');
    r.state.down = true; await r.release();
    const kept = r.says('Could not load the numbers.') && r.says('880') && r.says('7d') && r.says('30d');
    r.state.down = false; await r.press('30d');
    const home = !r.says('Could not') && r.says('880') && /aria-busy="false"/.test(r.ui.html()) && r.days() === '30 90 30';

    // مدّتان ضُغطتا متتاليتين: جوابُ الأولى يصل بعد جواب الثانية
    const two7 = await view(S1, { answer: (a) => numbers('s1', { deals: { views: 5000 + a.p_days, active: 1, total: 1 } }) });
    two7.state.hold = true; await two7.press('7d'); await two7.press('90d'); await two7.free(1); const latest = two7.says('5,090') || two7.says('5090'); await two7.free(0);
    const raced = latest && (two7.says('5,090') || two7.says('5090')) && !/5,?007/.test(two7.ui.text()) && /aria-busy="false"/.test(two7.ui.html());
    const thrown = await view(S1, { throws: true });

    // قائمةُ المتاجر: تعذّرت ثمّ عادت بضغطة · وبحثٌ أقدمُ يصل متأخّراً
    let up = false; const list = await mount(PAGE, {}, { patched, stores: async () => (up ? [{ id: 's1', shop: 'Rose' }] : null) });
    await list.settle(); const lost = list.says('Could not load the merchants.') && !list.says('No merchants yet'); up = true; await list.press('again');
    const found = lost && list.says('Rose') && !list.says('Could not');
    const held = []; const typed = await mount(PAGE, {}, { patched, stores: (q) => (q === 'ro' ? new Promise((r) => { held.push(() => r([{ id: 's1', shop: 'Rose' }])); }) : Promise.resolve([{ id: 's2', shop: 'Palm' }])) });
    await typed.type('ro'); await typed.type('pa'); const shown = held.length === 1 && typed.says('Palm'); held.forEach((f) => f()); await typed.settle();
    const lateList = shown && typed.says('Palm') && !typed.says('Rose');

    const gone = await view({}, { answer: {} });
    // متجرٌ بلا اسمِ متجر يُسمّى بصاحبه، ورأيٌ رُدّ لا يُرسم
    const nameless = await mount(PAGE, {}, { patched, stores: async () => [{ id: 's1', shop: null, name: 'Salem' }] }); await nameless.press('Salem');
    const noFeed = await view(S1, { answer: { ...numbers('s1'), feedback: { ok: false } } });
    const empty = await view(S1, { answer: NOTHING }), emptyOwn = await view({}, { answer: NOTHING }), sold = await view(S1, { answer: numbers('s1', { deals: { views: 5, total: 0 } }) });

    const page = await mount(PAGE, {}, { patched });
    await page.settle(); await page.press('Rose'); const one = page.ui.text();
    page.state.hold = true; await page.press('Palm'); const between = page.ui.text(); await page.release(); const two = page.ui.text();

    const fn = (/CREATE OR REPLACE FUNCTION public\.admin_store_order_stats\(([\s\S]*?)\n\$fn\$;/.exec(sqlCode(t.sql)) || [])[1] || '';
    const at = (s) => fn.indexOf(s);
    return {
        own: own.names() === 'seller_order_stats merchant_feedback_summary' && own.says('770') && own.says('71%'),
        store: store.names() === 'admin_store_order_stats' && store.asked[0][1].p_store_id === 's1' && store.asked[0][1].p_days === 30 && store.says('880') && !store.says('770'),
        feed: store.says('72%') && !store.says('71%'),
        waits: waits && firstAr.says('جاري التحميل') && !/[A-Za-z]{4,}/.test(firstAr.ui.text()),
        failed: said && offAr.says('تعذّر تحميل الأرقام.') && offAr.says('إعادة المحاولة') && !/[A-Za-z]{4,}/.test(offAr.ui.text()),
        gone: gone.says('Could not load the numbers.') && !drawn(gone),
        retry: again && back,
        raced, thrown: thrown.says('Could not load the numbers.') && !thrown.says('Loading') && !drawn(thrown),
        list: found, lateList,
        range: busy && kept && home,
        empty: empty.says('This store has no deals yet') && !empty.says('Add your first deal') && emptyOwn.says('Add your first deal') && sold.says('Revenue') && !sold.says('no deals yet'),
        named: nameless.says('📊 Salem') && !nameless.says('📊 undefined') && !nameless.says('📊 null'), refused: noFeed.says('Revenue') && !noFeed.says('NaN') && !noFeed.says('undefined'),
        page: one.includes('880') && !one.includes('990') && two.includes('990') && !two.includes('880') && page.tables.length === 0 && page.names() === 'admin_store_order_stats admin_store_order_stats',
        fresh: between.includes('Loading') && !between.includes('880'),
        dash: ['SellerAnalytics', 'MerchantComplaints'].every((c) => t.dash.includes(`<${c} key={user?.id} isRTL={isRTL} />`)),
        gate: at('PERFORM public._admin_require_ctx();') > 0 && at('PERFORM public._admin_require_ctx();') < at("set_config('request.jwt.claims', jsonb_build_object('sub', p_store_id")
            && /IF auth\.uid\(\)::text IS DISTINCT FROM p_store_id THEN RAISE EXCEPTION/.test(fn) && at('public.seller_order_stats(p_days)') < at("PERFORM set_config('request.jwt.claims', v_mine, true);")
            && /v_out := public\.seller_order_stats\(p_days\) \|\| jsonb_build_object\('feedback', public\.merchant_feedback_summary\(\)\);/.test(fn)
            && /SECURITY DEFINER/.test(fn) && /REVOKE ALL ON FUNCTION public\.admin_store_order_stats\(text, integer\) FROM PUBLIC, anon;/.test(sqlCode(t.sql)),
        order: t.sql.indexOf('FUNCTION public.admin_store_order_stats(') < t.sql.indexOf('CREATE TEMP TABLE v1752_map') && /\('tab_analytics',\s*'[^']*\badmin_store_list admin_store_order_stats\b[^']*'\)/.test(t.sql),
    };
};
const NAMES = {
    dash: 'لوحةُ التاجر: حسابٌ تبدّل في مكانه يُعيد تركيبَ أرقامه وشكاواه',
    own: 'التاجرُ في لوحته يسأل عن نفسه، ويقرأ رأيَ مشتريه', store: 'والمديرُ يسأل عن المتجر الذي اختاره ويقرأ أرقامَه', feed: 'ورأيُ مشتري ذلك المتجر لا رأيَ مشتري المدير',
    waits: 'وقبل وصول الجواب «جاري التحميل» لا أصفار', failed: 'نداءٌ تعذّر يُقال بلغة الشاشة، لا «صفر مبيعات»', gone: 'وجوابٌ بلا أرقامٍ (جلسةٌ انتهت) تعذّرٌ لا صفر',
    retry: 'والإعادةُ بضغطة، ولا أصفارَ أثناءها', range: 'ومدّةٌ تعذّرت لا تُخفي أزرارَ المدّة ولا ما وصل قبلها، والعودةُ إلى الأولى تعمل',
    raced: 'ومدّتان متتاليتان: الباقي جوابُ الأخيرة ولو وصلت الأولى بعدها', thrown: 'ونداءٌ يرمي تعذّرٌ يُقال، لا تحميلٌ لا ينتهي',
    list: 'وقائمةُ المتاجر إن تعذّرت تُقال وتعود بضغطة', lateList: 'وبحثٌ أقدمُ يصل متأخّراً لا يحلّ محلّ الأحدث',
    empty: 'متجرٌ بلا عروضٍ ولا طلبات: جملةٌ للمدير وأخرى للتاجر، ومن حذف عروضَه تبقى أرقامُه',
    named: 'ومتجرٌ بلا اسمِ متجرٍ يُسمّى بصاحبه', refused: 'ورأيٌ ردّه الخادمُ لا يُرسم',
    page: 'الشاشةُ كاملةً: متجرٌ ثمّ آخر، ولكلٍّ أرقامُه، ولا يُقرأ جدول', fresh: 'وبين متجرين لا يبقى رقمُ الأوّل تحت اسم الثاني',
    gate: 'والدالّةُ تسأل الصلاحيّةَ أوّلاً، وتتأكّد من الهويّة، وتجمع الأرقامَ ورأيَ المشترين، ثمّ تُعيدها', order: 'وصفُّ صلاحيّتها يُكتب بعد إنشائها',
};

(async () => {
    const text = { view: read(VIEW), card: read(CARD), page: read(PAGE), sql: read(SQL), dash: read(DASH) };
    const now = await cases(text);
    console.log('\nأرقامُ المتجر عند المدير');
    for (const k of Object.keys(NAMES)) check(NAMES[k], now[k] === true);

    console.log('\n🔨 كسرات');
    const brk = makeBreakOf(check);
    const on = (key) => (src) => cases({ ...text, [key]: src });
    const others = (...ks) => Object.keys(NAMES).filter((k) => !ks.includes(k));
    const b = (name, key, from, to, ...must) => brk(name, text[key], from, to, on(key), must, others(...must))();
    await b('المكوّنُ يسأل عن صاحب الجلسة دائماً', 'view', '(storeId\n                ? supabase', '(false\n                ? supabase', 'store', 'feed', 'retry', 'range', 'page');
    await b('ورأيُ المشترين لصاحب الجلسة', 'view', 'given={storeId ? stats.feedback ?? null : undefined}', '', 'store', 'feed', 'page');
    await b('ورأيٌ مردودٌ يُرسم', 'card', 'given?.ok === true ? given : null', 'given ?? null', 'refused');
    await b('والعنوانُ باسم المتجر وحده', 'page', '`📊 ${picked.shop || picked.name}`', '`📊 ${picked.shop}`', 'named');
    await b('والتاجرُ لا يقرأ رأيَ مشتريه', 'card', 'const ask = given === undefined;', 'const ask = false;', 'own');
    await b('أصفارٌ قبل الجواب', 'view', "{t('⏳ جاري التحميل…', '⏳ Loading…')}", "{t('المشاهدات 0', 'Views 0')}", 'waits', 'retry', 'fresh');
    await b('الخطأُ صفرُ مبيعات', 'view', 'if (error || !data?.lifetime) setFailed(true);', "if (error || !data?.lifetime) setGot({ range, stats: { deals: { total: 1 } } });", 'failed', 'gone', 'retry', 'range');
    await b('وجوابٌ بلا أرقامٍ يُقبل', 'view', 'if (error || !data?.lifetime) setFailed(true);', 'if (error || !data) setFailed(true);', 'gone');
    await b('والإعادةُ لا تسأل', 'view', '[range, storeId, retry]', '[range, storeId]', 'retry');
    await b('والتعذّرُ يبقى مرسوماً أثناء الإعادة', 'view', "        let alive = true;\n        setFailed(false);\n", "        let alive = true;\n", 'retry', 'range');
    await b('ومدّةٌ تعذّرت تُخفي كلَّ شيء', 'view', '    if (!got) {\n        return failed', '    if (!got || failed) {\n        return failed', 'range');
    await b('وجوابُ مدّةٍ تُركت يحلّ محلّ الأخيرة', 'view', '                if (!alive) return;\n', '', 'raced');
    await b('ونداءٌ يرمي لا يمسكه أحد', 'view', '.catch(() => { if (alive) setFailed(true); })', '.catch(() => {})', 'thrown');
    await b('وقائمةُ المتاجر لا تعود بضغطة', 'page', '[debounced, retry]', '[debounced]', 'list');
    await b('وبحثٌ متأخّرٌ يُكتب فوق الأحدث', 'page', 'if (alive) { setRows(data ?? []); setFailed(!data); }', 'setRows(data ?? []); setFailed(!data);', 'lateList');
    await b('والرسمُ بمدّةٍ لم يصل جوابُها', 'view', 'aria-busy={shownRange !== range}', 'aria-busy={false}', 'range');
    await b('«أضف أوّل عرض» للمدير', 'view', "storeId ? t('لا عروض", "false ? t('لا عروض", 'empty');
    await b('ومن حذف عروضَه لا يرى أرقامَه', 'view', "if (!Number(stats.deals?.total) && !Number(life.all_orders)) {", "if (!Number(stats.deals?.total)) {", 'empty');
    await b('الشاشةُ لا تُسمّي المتجر', 'page', 'storeId={picked.id} ', '', 'page');
    await b('والمتجرُ الثاني يرث أرقامَ الأوّل', 'page', 'key={picked.id} ', '', 'fresh');
    await b('وحسابٌ حلّ محلّ غيره يرى أرقامَه', 'dash', '<SellerAnalytics key={user?.id} ', '<SellerAnalytics ', 'dash');
    await b('أو شكاواه', 'dash', '<MerchantComplaints key={user?.id} ', '<MerchantComplaints ', 'dash');
    await b('الدالّةُ بلا سؤال الصلاحيّة', 'sql', "BEGIN\n  PERFORM public._admin_require_ctx();\n  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_store_id", "BEGIN\n  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_store_id", 'gate');
    await b('والهويّةُ لا تعود', 'sql', "  PERFORM set_config('request.jwt.claims', v_mine, true);\n", '', 'gate');
    await b('والأرقامُ بلا رأي المشترين', 'sql', " || jsonb_build_object('feedback', public.merchant_feedback_summary())", '', 'gate');
    await b('وبلا صفّ صلاحيّة', 'sql', ' admin_store_list admin_store_order_stats ', ' ', 'order');

    console.log(`\n${fail === 0 ? '✅' : '❌'} أرقامُ المتجر عند المدير: ${pass} نجح · ${fail} فشل`);
    process.exitCode = fail === 0 ? 0 : 1;
})().catch((err) => { console.error('❌', err); process.exitCode = 1; });
