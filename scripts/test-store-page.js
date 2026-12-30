#!/usr/bin/env node
/**
 * صفحةُ المتجر وصفحةُ العرض كما يقرؤهما من فتحهما (v17.54)
 * ════════════════════════════════════════════════════════
 * ما أمسكته المراجعةُ قبل النشر: متجرٌ موقوفٌ يُركَّب من عروضه فيبقى مفتوحاً للمشترين بشارة «متجر موثّق»، وعرضٌ أوقفه
 * صاحبُه («ولن يراه المشترون») في تبويب «عروض سابقة» وزرُّ «احجز الآن» يعمل، ومن انقطع عنه الإنترنت عند الفتح لا
 * تعود إليه المواقعُ ولا عددُ المتابعين ويقرأ «لم يحدّد المتجر ساعات عمل» لمن حدّدها. (والمفضّلة في `test-favorites.js`.)
 *
 * الصفحتان الحقيقيّتان كاملتين (`lib/storeWorld.js`) فوق خادمٍ وهميّ وساعةٍ يملكها الاختبار.
 */
'use strict';
const React = require('react');
const { openStore, row, NOW } = require('./lib/storeWorld');
const { makeLoader, read } = require('./lib/realModules');
const { mountScreen } = require('./lib/liveScreen');
const { makeBreakOf } = require('./lib/breakOf');

process.exitCode = 1;
let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const LIST = 'src/components/ReviewList.tsx', FEED = 'src/hooks/useStoreReviews.ts';
const STORE = 'src/pages/StoreDetails.tsx', DEAL = 'src/pages/DealDetails.tsx', HOOK = 'src/hooks/useStorePage.ts', USERS = 'src/repositories/userRepository.ts', DEALS = 'src/repositories/dealRepository.ts', APP = 'src/context/AppContext.tsx', MISSING = 'src/hooks/useMissingDeal.ts';
const BUYER = { id: 'u1', userType: 'buyer', name: 'سعد' }, OWNER = { id: 'A', userType: 'seller', shop: 'متجر A', name: 'فلان' }, ADMIN = { id: 'adm', userType: 'admin', name: 'مدير' };
const HOURS = { sat: { open: '09:00', close: '22:00' }, sun: { open: '09:00', close: '22:00' }, mon: { open: '09:00', close: '22:00' }, tue: { open: '09:00', close: '22:00' }, wed: { open: '09:00', close: '22:00' }, thu: { open: '09:00', close: '22:00' }, fri: { open: '09:00', close: '22:00' } };
const CARD = { id: 'A', shop: 'متجر A', name: 'فلان', created_at: '2024-05-03T00:00:00Z', avatar_url: 'https://api.takisa.net/a.png', user_type: 'seller', working_hours: HOURS };
const BRANCH = { id: 'b1', merchant_id: 'A', name_ar: 'فرع الخبر', address: 'طريق', is_primary: true, is_active: true, show_on_store_page: true, created_at: '2026-01-01' };
const answer = (me, card = CARD) => ({ is_owner: me === OWNER, owner: me === OWNER || me === ADMIN ? { id: 'A', name: 'فلان', shop: 'متجر A', lat: 26, lng: 50, address: 'العليا' } : null, store: card, verified: true, policies: null, followers: 7, max_branches: 3, branches: [BRANCH] });
const RATED = [row({ id: 'a1', rating_avg: 5, rating_count: 1 }), row({ id: 'a2', item_name: 'شاي', rating_avg: 4, rating_count: 2 })];
const REVIEWS = [['r1', 'a1', 5], ['r2', 'a2', 4], ['r3', 'a2', 4]].map(([id, deal_id, score]) => ({ id, deal_id, score, user_id: 'x' + id, user_name: 'مشترٍ', comment: `رأي ${id}`, created_at: '2026-12-01T00:00:00Z', liked_by: [], like_count: 0, deleted_at: null, store_id: 'A' }));
const tab = async (w, label) => { const b = w.ui.all((h) => h.type === 'button' && w.ui.words(h).includes(label))[0]; if (b) { b.props.onClick({}); await w.settle(); } return !!b; };
const home = async (w) => { try { await w.press('العودة للرئيسية'); } catch { return false; } return (w.pushed || []).join() === '/'; };
const each = async (list, run) => { const out = []; for (const x of list) out.push(await run(x)); return out; };

const storeCases = async (patched = {}) => {
    const got = {}, open = async (me, o = {}, ms = 1500) => { const w = await openStore({ patched, me, late: 200, followers: 7, verified: true, page: () => answer(me, o.card === undefined ? CARD : o.card), deals: RATED, tables: { ratings: REVIEWS }, ...o }); await w.wait(ms); return w; };
    // موقوفٌ أو حذف صاحبُه حسابَه: يجيب الخادم «لا متجر» وعروضُه باقيةٌ في الجدول
    const shut = await each([null, BUYER], (me) => open(me, { card: null })), kept = await each([OWNER, ADMIN], (me) => open(me, { card: null }));
    got.shut = shut.every((w) => w.ui.has('المتجر غير موجود') && !w.ui.has('متجر موثّق') && !w.ui.has('بطاقة a1'));
    got.owner = kept.every((w) => w.ui.has('متجر A') && w.ui.has('بطاقة a1'));
    // بياناتُ المتجر وتقييماتُه معاً: رسالةٌ واحدةٌ وزرٌّ واحدٌ يعيدهما
    const pair = await open(BUYER, { lose: (k, x) => !x.back && (k === 'rpc/taki_store_page' || k === 'ratings') }, 15000); await tab(pair, 'آراء المشترين'); const twice = [(pair.text().match(/تعذّر تحميل/g) || []).length, pair.ui.buttons('إعادة المحاولة').length].join();
    pair.back = true; for (const b of pair.ui.buttons('إعادة المحاولة').slice(0, 1)) pair.ui.tap(b); await pair.wait(1500);
    got.both = twice === '1,1' && pair.ui.has('رأي r1') && !pair.ui.has('تعذّر تحميل');
    let w = await open(BUYER);
    got.whole = ['متجر A', 'متجر موثّق', 'فرع الخبر', 'بطاقة a1', '📅 تاريخ الانضمام: 2024/05'].every((x) => w.ui.has(x)) && /👥 [7٧]/.test(w.text()) && !w.ui.has('لم يحدّد المتجر ساعات عمل');
    got.round = /★ 4\.3 ¦/.test(w.text());
    got.share = w.seo.length > 0 && w.seo[w.seo.length - 1].image === CARD.avatar_url;
    got.unnamed = (await open(BUYER, { card: { ...CARD, shop: null } })).ui.has('فلان');                    // كما يسمّيه الخادمُ على عروضه
    // انقطع الإنترنت عند الفتح ثمّ عاد: البطاقةُ والمواقعُ والعددُ والساعاتُ تعود معه، وبزرّ الإعادة
    const after = (x) => ['متجر A', 'متجر موثّق', 'فرع الخبر', 'بطاقة a1', 'سياسة الاسترداد'].every((t) => x.ui.has(t)) && /👥 [7٧]/.test(x.text()) && !x.ui.has('لم يحدّد المتجر ساعات عمل') && !x.ui.has('تعذّر');
    const back = await each([BUYER, OWNER], async (me) => { const x = await open(me, { down: true }, 9000), lost = x.ui.has('تعذّر تحميل') && !x.ui.has('غير موجود') && !/👥 [0٠]/.test(x.text()); x.down = false; await x.fire('online'); await x.wait(1500); return lost && after(x); });
    const pressed = await each([BUYER, OWNER], async (me) => { const x = await open(me, { down: true }, 9000); x.down = false; if (x.ui.buttons('🔄 إعادة المحاولة').length === 1) await x.press('🔄 إعادة المحاولة'); await x.wait(1500); return after(x); });
    got.back = back.every(Boolean); got.pressed = pressed.every(Boolean);
    // وصلت عروضُه وتعذّرت بطاقتُه: يُفتح باسمه منها، ولا يُقال عن ساعاته شيء
    w = await open(BUYER, { lose: (k) => k === 'rpc/taki_store_page' }, 9000);
    got.partly = w.ui.has('بطاقة a1') && !w.ui.has('لم يحدّد المتجر ساعات عمل') && !w.ui.has('غير موجود');
    // ويُقال إنّ بياناتِه لم تصل، وزرُّها يأتي بها
    w = await open(BUYER, { lose: (k, x) => !x.up && k === 'rpc/taki_store_page' }, 9000); const unknown = w.ui.has('تعذّر تحميل بيانات المتجر') && !w.ui.has('فرع الخبر');
    w.up = true; if (w.ui.buttons('🔄 إعادة المحاولة').length) await w.press('🔄 إعادة المحاولة'); await w.wait(1500);
    got.card = unknown && after(w) && !w.ui.has('تعذّر');
    // ضغط «متابعة» والإنترنتُ منقطع: يبقى العددُ الذي عُرف، ويُسأل حين يعود
    const count = { followers: 7 }; w = await openStore({ patched, me: BUYER, late: 200, verified: true, page: () => answer(BUYER), deals: RATED, tables: { ratings: REVIEWS }, ...count, get followers() { return count.followers; } }); await w.wait(1500);
    w.down = true; const pressedIt = await tab(w, 'متابعة'); await w.wait(9000); const held = pressedIt && /👥 [7٧]/.test(w.text()); w.down = false; count.followers = 8; await w.fire('online'); await w.wait(1500);
    got.follow = held && /👥 [8٨]/.test(w.text());
    // وصلت عروضُه وتعذّرت تقييماتُها: ليست «لا توجد تقييمات بعد»
    const reviews = await each(['press', 'online'], async (how) => {
        const x = await open(BUYER, { lose: (k, y) => !y.up && k === 'ratings' }, 9000), opened = await tab(x, 'آراء المشترين'), said = x.ui.has('تعذّر تحميل التقييمات') && !x.ui.has('لا توجد تقييمات بعد');
        x.up = true; if (how === 'online') await x.fire('online'); else if (x.ui.buttons('🔄 إعادة المحاولة').length) await x.press('🔄 إعادة المحاولة');
        await x.wait(1500); return opened && said && x.ui.has('رأي r1') && !x.ui.has('تعذّر');
    });
    got.reviews = reviews.every(Boolean);
    // ووصلت بطاقتُه وتعذّرت عروضُه: ليس «جديداً» ولا «بلا تقييمات»
    w = await open(BUYER, { lose: (k) => k === 'deals[store]' }, 9000); const head = w.ui.has('★ …') && !w.ui.has('★ جديد');
    got.unread = head && await tab(w, 'آراء المشترين') && !w.ui.has('لا توجد تقييمات بعد') && w.ui.has('تعذّر تحميل عروض المتجر');
    w = await open(BUYER, { deals: [row({ id: 'a3' })], tables: {} });
    got.fresh = w.ui.has('★ جديد') && await tab(w, 'آراء المشترين') && w.ui.has('لا توجد تقييمات بعد');
    // «سينتقل للعروض السابقة ولن يراه المشترون»
    const past = await each([null, BUYER, OWNER, ADMIN], async (me) => { const x = await open(me, { deals: [row({ id: 'a1', status: 'paused' }), row({ id: 'a2', status: 'expired' })] }); await tab(x, 'عروض سابقة'); return ['a1', 'a2'].filter((k) => x.ui.has('بطاقة ' + k)).join('+'); });
    got.paused = past.join() === 'a2,a2,a1+a2,a1+a2';
    w = await open(BUYER, { down: true }, 9000);
    got.home = await home(w);
    return got;
};

/** بين متجرين: ما تقوله البطاقةُ في كلّ رسمة. */
const moveCases = async (patched = {}) => {
    const names = { A: 'متجر A', B: 'متجر B' }, rpc = async (fn, a) => (fn === 'taki_store_page' ? { data: { store: { id: a.p_store_id, shop: names[a.p_store_id] }, branches: [] }, error: null } : { data: null, error: null });
    const window = { addEventListener() {}, removeEventListener() {} }, client = { supabase: { rpc } };
    const { useStorePage, storeOf, storeDoor } = makeLoader({ patched, globals: { window }, stubs: { 'services/supabaseClient': client, supabaseClient: client } })(HOOK), seen = []; let go;
    const ui = mountScreen(() => { const [id, setId] = React.useState('A'); go = setId; const page = useStorePage(id), said = storeOf(page, id, true)?.name || storeDoor(page, 'ready'); if (seen[seen.length - 1] !== said) seen.push(said); return React.createElement('p', null, said); });
    await ui.settle(4); go('B'); await ui.settle(4); go(''); await ui.settle(4);
    return { moves: seen.join() === 'wait,متجر A,wait,متجر B,none' };
};

const dealCases = async (patched = {}) => {
    const got = {}, open = async (more, o = {}) => { const w = await openStore({ patched, screen: DEAL, sid: 'a1', me: BUYER, late: 100, deals: more ? [row({ id: 'a1', ...more })] : [], ...o }); await w.wait(1500); return w; };
    const button = (w) => { const b = w.ui.all((h) => h.type === 'button' && /احجز الآن|لم يعد متاحاً|نفذت الكمية|Book|no longer/.test(w.ui.words(h)))[0]; return b ? `${/احجز|Book/.test(w.ui.words(b)) ? 'يُحجز' : /نفذت/.test(w.ui.words(b)) ? 'نفد' : 'خرج'}${b.props.disabled ? '' : ' ويُضغط'}` : 'لا زرّ'; };
    const old = { created_at: NOW - 5 * 86400e3, expires_in_minutes: 60 };
    got.open = button(await open({})) === 'يُحجز ويُضغط';
    got.off = (await each([{ status: 'paused' }, { status: 'deleted' }, { status: 'expired' }, old], async (x) => button(await open(x)))).join() === 'خرج,خرج,خرج,خرج';
    // وقوقل يُقال له ما يُقال للمشتري
    const told = async (x, o) => { const w = await open(x, o), ld = w.ld.filter(([k]) => k === 'deal').pop(); return `${w.hidden}|${ld ? /InStock/.test(ld[1].offers.availability) : '-'}`; };
    got.google = [await told({}), await told({ status: 'paused' }), await told({ status: 'deleted' }), await told(null)].join() === 'false|true,true|false,true|false,true|-';
    got.sold = button(await open({ is_unlimited: false, quantity: 0, initial_quantity: 5 })) === 'نفد';
    const mine = [{ ...REVIEWS[0], id: 'm1', user_id: 'u1', user_name: 'سعد', score: 2, comment: 'وصل بارداً' }, { ...REVIEWS[0], id: 'm2', score: 4 }];
    const w = await open({ rating_avg: 3, rating_count: 2 }, { tables: { ratings: mine }, search: '?review=1' });
    got.reviews = w.ui.all((h) => h.type === 'textarea').some((h) => h.props.value === 'وصل بارداً');       // «✏️ تعديل» يفتح تقييمي أنا، والعرضُ خارج القائمة
    const slow = await open({ rating_avg: 3, rating_count: 2 }, { tables: { ratings: mine }, search: '?review=1', hold: (k) => k === 'ratings' }), first = button(slow);
    for (const go of slow.held || []) go();
    await slow.wait(300);
    got.quick = first === 'يُحجز ويُضغط' && slow.ui.all((h) => h.type === 'textarea').some((h) => h.props.value === 'وصل بارداً');   // العرضُ أوّلاً، ثمّ تلحق به تقييماتُه
    const shutNow = { enabled: true, days: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((n) => [n, [['03:00', '03:30']]])) };
    got.stopped = (await each([{ status: 'paused', starts_at: NOW + 86400e3 }, { status: 'paused', daily_windows: shutNow }], async (x) => button(await open(x)))).join() === 'خرج,خرج'
        && (await each([{ starts_at: NOW + 86400e3 }, { daily_windows: shutNow }], async (x) => button(await open(x)))).every((x) => x !== 'خرج' && x !== 'يُحجز ويُضغط');
    // «لا توجد تقييمات بعد - كن أول من يقيّم!» جوابٌ من الخادم، لا صمتُه
    const FIRST = 'كن أول من يقيّم', FAILED = 'تعذّر تحميل التقييمات', asks = (k) => k === 'rpc/browse_store_ratings' || k === 'ratings';
    const feed = (rows) => ({ tables: { ratings: rows }, rpc: { browse_store_ratings: () => ({ ok: true, rows, has_more: false, total: rows.length, total_all: rows.length }) } });
    const look = (w) => [FIRST, '(0)', FAILED].map((x) => w.ui.has(x)).join(), rated = { rating_avg: 3, rating_count: 2 }, off = { ...feed(mine), lose: (k, w) => !w.back && asks(k) };
    const wait = await open(rated, { ...feed(mine), hold: asks }), early = look(wait);
    for (const go of wait.held || []) go();
    await wait.wait(300);
    got.first = early === 'false,false,false' && wait.ui.has('التعليقات والآراء (2)') && wait.ui.has('وصل بارداً');
    const cut = await each([(w) => w.press('إعادة المحاولة'), (w) => w.fire('online')], async (again) => {
        const w = await open(rated, off); await w.wait(9000); const said = look(w), one = w.ui.buttons('إعادة المحاولة').length;
        w.back = true; if (one) await again(w); await w.wait(300);
        return said === 'false,false,true' && one === 1 && w.ui.has('وصل بارداً') && !w.ui.has(FAILED);
    });
    got.firstLost = cut.join() === 'true,true';
    got.firstNone = look(await open({}, feed([]))) === 'true,true,false';
    const lost = await open({}, { down: true }); await lost.wait(9000);
    got.home = lost.ui.has('تعذّر تحميل العرض') && await home(lost);
    return got;
};

(async () => {
    console.log('\n🏪 صفحةُ المتجر والعرض كما يقرؤهما من فتحهما\n');
    const say = async (names, got) => { for (const [k, name] of Object.entries(names)) check(name, got[k] === true, `${k} = ${got[k]}`); };
    await say({
        whole: 'المتجرُ كاملاً: اسمُه وشارتُه ومواقعُه، وتاريخُ انضمامه من حسابه', round: 'ومتوسّطُ تقييمه برقمٍ عشريٍّ واحد', share: 'وصورتُه في بطاقة المشاركة', unnamed: 'ومن لم يُسمِّ متجرَه يُسمّى كما على عروضه',
        shut: 'والموقوفُ «غير موجود» للمشتري والزائر، ولو بقيت عروضُه في الجدول', owner: 'ويبقى لصاحبه والمدير',
        both: 'وتعذّرت بياناتُه وتقييماتُه معاً: رسالةٌ واحدةٌ وزرٌّ واحدٌ يعيدهما',
        back: 'انقطع الإنترنت عند الفتح ثمّ عاد: المواقعُ والعددُ والساعاتُ والشارةُ والسياسةُ معه', pressed: 'وبزرّ الإعادة كذلك', partly: 'وإن تعذّرت البطاقةُ وحدها لا يُقال عن ساعاته شيء', card: 'ويُقال إنّ بياناتِه لم تصل، وزرُّها يأتي بها', follow: 'والمتابعةُ والإنترنتُ منقطع: يبقى العددُ ثمّ يُسأل حين يعود', reviews: 'وإن تعذّرت التقييماتُ وحدها قيل ذلك، وتأتي بالزرّ وبعودة الإنترنت',
        unread: 'وإن تعذّرت العروضُ وحدها: لا «جديد» ولا «لا توجد تقييمات بعد»', fresh: 'وتُقالان لمن لا تقييمَ له فعلاً', paused: '«عروض سابقة»: ما أوقفه صاحبُه له وللمدير، والمنتهي للكلّ', home: 'وفي شاشة التعذّر زرُّ عودة',
    }, await storeCases());
    await say({ moves: 'ومن متجرٍ إلى آخر لا تومض «غير موجود»' }, await moveCases());
    await say({
        first: '«كن أول من يقيّم» و«(0)» لا يُقالان وتقييماتُه في الطريق', firstLost: 'وإن تعذّرت يُقال «تعذّر» مرّةً، ويُعاد بالزرّ وبعودة الإنترنت', firstNone: 'ويُقالان لمن لا تقييمَ له',
        open: 'العرضُ القائمُ يُحجز', off: 'والموقوفُ والمحذوفُ والمنتهي وما فات وقتُه: «لم يعد متاحاً» ولا يُضغط', sold: 'والنافدُ يُقال فيه «نفذت الكمية»', google: 'وقوقل لا يُفهرس ما خرج، ولا يُقال له إنه متاح', reviews: 'وما فُتح برابطه يحمل تقييماته: «تعديل» يفتح تقييمي', home: 'وفي شاشة تعذّره زرُّ عودة', quick: 'ويظهر قبل أن تصل تقييماتُه، ثمّ تلحق به', stopped: 'والموقوفُ «لم يعد متاحاً» ولو كان مؤجَّلاً أو خارج أوقاته',
    }, await dealCases());

    console.log('\n🔨 كسراتٌ متعمَّدة');
    const B = makeBreakOf(check), safe = (run) => async (p) => { try { return await run(p); } catch { return new Proxy({}, { get: () => false }); } };
    const br = (cases) => (name, file, from, to, mustFail, mustPass) => B(name, read(file), from, to, (src) => safe(cases)({ [file]: src }), mustFail, mustPass);
    const s = br(storeCases), m = br(moveCases), d = br(dealCases);
    const list = [
        s('المتجرُ يُركَّب من عروضه ولو أجاب الخادم «لا متجر»', STORE, 'if (inferDeal && (!page.ready || page.failed)) {', 'if (inferDeal) {', ['shut'], ['whole', 'partly']),
        s('ولا يُركَّب منها أبداً', STORE, 'if (inferDeal && (!page.ready || page.failed)) {', 'if (inferDeal && !page.ready) {', ['partly'], ['whole', 'shut']),
        s('عودةُ الإنترنت لا تسأل عن البطاقة', HOOK, "window.addEventListener('online', retry);", '', ['back'], ['whole', 'pressed']),
        s('وزرُّ العروض لا يسأل عنها', STORE, "if (page.failed) page.retry(); return loaded.state === 'failed' || loaded.unrated ? loaded.retry() : undefined;", 'return loaded.retry();', ['pressed', 'card'], ['whole', 'back']),
        s('العددُ الذي تعذّر صفر', USERS, "console.warn('Follower count fetch failed:', e);\n            return null;", "console.warn('Follower count fetch failed:', e);\n            return 0;", ['back'], ['whole']),
        s('ولا يُسأل عنه بعدها', STORE, '}, [id, followWrite, page.failed, countTurn]);', '}, [id, followWrite, countTurn]);', ['pressed'], ['whole', 'follow']),
        s('ولا حين يعود الإنترنت', STORE, "window.addEventListener('online', ask);", '', ['follow'], ['whole', 'pressed']),
        s('والعددُ الذي عُرف يختفي', STORE, 'n: c ?? (was.of === id ? was.n : null)', 'n: c', ['follow'], ['whole', 'back']),
        s('والبطاقةُ التي لم تصل لا يُقال عنها شيء', STORE, '{lost && <div', '{false && <div', ['card', 'unread'], ['whole', 'partly']),
        s('ورسالتان وزرّان في تبويب التقييمات', STORE, '{unrated && !lost && <LoadFailed', '{unrated && <LoadFailed', ['both'], ['whole', 'reviews']),
        s('وزرُّها لا يعيد التقييمات', STORE, "return loaded.state === 'failed' || loaded.unrated ? loaded.retry() : undefined;", "return loaded.state === 'failed' ? loaded.retry() : undefined;", ['both'], ['whole', 'reviews']),
        s('والتقييماتُ التي تعذّرت «لا توجد»', STORE, 'const unrated = loaded.unrated && storeRating.count > allStoreReviews.length;', 'const unrated = false;', ['reviews'], ['whole', 'fresh', 'unread']),
        s('ولا تُسأل حين يعود الإنترنت', 'src/hooks/useStoreDeals.ts', 'at = answer.unrated ? 0 : Date.now();', 'at = Date.now();', ['reviews'], ['whole', 'unread']),
        s('ولا تُعرف أنها تعذّرت', DEALS, '!ratingsHeld(d.id)', 'false', ['reviews'], ['whole', 'unread']),
        s('الشارةُ لا تسأل من جديد', STORE, '<VerifiedBadge key={`v${page.failed}`} ', '<VerifiedBadge ', ['back', 'pressed'], ['whole']),
        s('ولا سياستُه', STORE, '<StorePolicies key={`p${page.failed}`} ', '<StorePolicies ', ['back', 'pressed'], ['whole']),
        s('الساعاتُ من الدليل وحده', STORE, '(publicRow ? mapPublicSellerRow(publicRow) : {})', '({})', ['share'], ['shut']),
        s('والمجهولُ «متاحٌ دائماً»', STORE, '{profile.id && <ShopHoursCard', '{<ShopHoursCard', ['partly'], ['whole']),
        s('تاريخُ الانضمام سنةُ اليوم', STORE, 'String(publicRow.created_at).slice(0, 7)', "'2026-01'", ['whole'], ['shut']),
        s('المتوسّطُ بلا تقريب', STORE, 'average: Math.round((sum / count) * 10) / 10', 'average: sum / count', ['round'], ['shut', 'whole']),
        s('«جديد» لما لم تصل عروضُه', STORE, "loaded.state !== 'ready' ? '…' : ", '', ['unread'], ['fresh', 'whole']),
        s('و«لا توجد تقييمات بعد»', STORE, 'dealsGap ?? (unrated ||', '(unrated ||', ['unread'], ['fresh', 'whole']),
        s('الموقوفُ لكلّ أحد', STORE, "(seesPaused && d.status === 'paused')", "d.status === 'paused'", ['paused'], ['whole', 'shut']),
        s('شاشةُ التعذّر بلا عودة', STORE, " onHome={() => history.push('/')}", '', ['home'], ['whole', 'shut']),
        m('جوابُ المتجر السابق يبقى مرسوماً', HOOK, 'got.of === promise ? got.data : EMPTY', 'got.data', ['moves'], []),
        d('ما خرج من السوق يُحجز', DEAL, "const offMarket = deal.status !== 'active' || isDealExpiredByTime(deal);", 'const offMarket = false;', ['off'], ['open', 'sold']),
        d('وقوقل يفهرس ما خرج', DEAL, "useNoIndex(!deal || deal.status !== 'active', !!deal || missing.answer === 'none');", "useNoIndex(!deal, missing.answer === 'none');", ['google'], ['open', 'off']),
        d('ويُقال له إنه متاح', DEAL, "quantity: deal.status === 'active' ? deal.quantity : 0,", 'quantity: deal.quantity,', ['google'], ['open', 'off']),
        d('وما فات وقتُه وحده', DEAL, "const offMarket = deal.status !== 'active' || isDealExpiredByTime(deal);", "const offMarket = deal.status !== 'active';", ['off'], ['open', 'sold']),
        d('العرضُ برابطه بلا تقييمات', MISSING, 'void dealRepository.rated(deal).then((d) => take([d], true));', '', ['reviews'], ['open', 'off']),
        d('«كن أول من يقيّم» قبل الجواب', LIST, "state === 'loading' ? (", 'false ? (', ['first'], ['firstNone', 'open']),
        d('وعند تعذّره', LIST, "state === 'failed' ? null : state === 'loading' ? (", "state === 'loading' ? (", ['firstLost'], ['firstNone', 'first']),
        d('ولا تُقال رسالتُه', LIST, "{state === 'failed' && <LoadFailed", '{false && <LoadFailed', ['firstLost'], ['firstNone', 'first']),
        d('والعددُ صفرٌ قبله', DEAL, 'reviewsCounted = reviewFeed.totalAll !== null;', 'reviewsCounted = true;', ['first'], ['firstNone', 'open']),
        d('والتعذّرُ «جاهز»', FEED, "setState(s => (ok || s === 'ready' ? 'ready' : 'failed'));", "setState('ready');", ['firstLost'], ['firstNone', 'first']),
        d('وعودةُ الإنترنت لا تعيدها', FEED, "window.addEventListener('online', reload);", '', ['firstLost'], ['firstNone', 'first']),
        d('والعرضُ ينتظر تقييماتِه', DEALS, "        return dealRepository.rowById(id);\n", "        const deal = await dealRepository.rowById(id); if (deal) await hydrateRatings([deal]); return deal;\n", ['quick'], ['open', 'reviews']),
        d('والمؤجَّلُ الموقوفُ «قريباً»', DEAL, 'const isComingSoon = !offMarket && isDealComingSoon(deal);', 'const isComingSoon = isDealComingSoon(deal);', ['stopped'], ['open', 'off']),
        d('والموقوفُ «خارج أوقات العرض»', DEAL, '(shopClosed || winClosed) && !booked && !offMarket ?', '(shopClosed || winClosed) && !booked ?', ['stopped'], ['open', 'off']),
    ];
    for (const go of list) await go();
    console.log(`\n${fail ? '❌' : '✅'} صفحةُ المتجر والعرض: ${pass} ناجحاً · ${fail} فاشلاً`);
    if (!fail) process.exitCode = 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
