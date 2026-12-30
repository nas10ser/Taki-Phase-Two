#!/usr/bin/env node
/**
 * test-review-answers.js — ما يُقال فوق البحث والتقييمات والجوابُ في الطريق أو متعذّر (v17.54)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * «لا نتيجة تطابق بحثك» فوق عروضٍ لم تصل، و«(2)» بجانب تقييمات متجرٍ له أربعون، و«ظهر 0 من 12» تحت «تعذّر التحميل»:
 * كلُّها جوابٌ عن سؤالٍ لم يُجب (فحصٌ مستقلٌّ خامس). الصفحتان كما تُشحنان، والخادمُ وحده وهميّ، ويُرقّم التعليقاتِ كما
 * ترقّمها `browse_store_ratings`.
 */
'use strict';
const React = require('react');
const { openStore, row, NOW } = require('./lib/storeWorld');
const { suite, done } = require('./lib/dealFormKit');

const DEAL = 'src/pages/DealDetails.tsx', STORE = 'src/pages/StoreDetails.tsx', LIST = 'src/components/ReviewList.tsx', FEED = 'src/hooks/useStoreReviews.ts', LOST = 'src/components/LoadFailed.tsx', OWN = 'src/hooks/useStoreDeals.ts';
const BROWSE = 'rpc/browse_store_ratings', BUYER = { id: 'u1', userType: 'buyer', name: 'سعد' }, CARD = { id: 'A', shop: 'متجر A', name: 'فلان', created_at: '2024-05-03T00:00:00Z', user_type: 'seller' };
const reviews = (n) => Array.from({ length: n }, (_, i) => ({ id: `r${i + 1}`, deal_id: 'a1', store_id: 'A', score: (i % 5) + 1, user_id: 'x' + i, user_name: 'مشترٍ', comment: `رأي r${i + 1}.`, created_at: new Date(NOW - 36e5 * (i + 1)).toISOString(), liked_by: [], like_count: 0, deleted_at: null, reply: null }));
const browse = (db) => (a) => {
    const hit = db.filter((r) => (a.p_min_score == null || r.score >= a.p_min_score) && (a.p_max_score == null || r.score <= a.p_max_score)).sort((x, y) => (x.created_at < y.created_at ? 1 : -1));
    const rest = a.p_cursor_at ? hit.filter((r) => r.created_at < a.p_cursor_at) : hit, page = rest.slice(0, a.p_limit);
    return { ok: true, rows: page.map((r) => ({ ...r, item_name: 'قهوة', is_mine: r.user_id === 'u1', liked_by_me: false })), has_more: rest.length > page.length, total: hit.length, total_all: db.length };
};
/** صفحةُ العرض: `local` ما جاء مع العرض من تعليقات، و`db` تعليقاتُ المتجر كلُّها. */
const deal = async (o, db, local, more = {}, ms = 1500) => {
    const w = await openStore({ ...o, screen: DEAL, sid: 'a1', me: BUYER, late: 100, deals: [row({ id: 'a1' })], tables: { ratings: local }, rpc: { browse_store_ratings: browse(db) }, ...more });
    await w.wait(ms); return w;
};
const lines = (w, want) => w.ui.lines().filter((l) => want.test(l));
/** [العنوان · كم تعليقاً · رسائلُ التعذّر · زرُّ المزيد] */
const box = (w) => [lines(w, /التعليقات والآراء/)[0].replace('التعليقات والآراء', '').trim(), lines(w, /^رأي /).length, (w.ui.text().match(/تعذّر تحميل التقييمات/g) || []).length, lines(w, /عرض المزيد|تحميل المزيد|جارٍ التحميل/).join()].join('|');
const tap = async (w, label, ms = 1500) => { const b = w.ui.buttons(label)[0]; if (b) { w.ui.tap(b); await w.wait(ms); } return !!b; };

const SearchField = (p) => React.createElement('input', { placeholder: 'بحث', value: p.value, onChange: (e) => p.onChange(e.target.value) });
const shop = async (o, more, ms = 9000) => {
    const w = await openStore({ ...o, me: BUYER, late: 200, page: () => ({ is_owner: false, owner: null, store: CARD, verified: true, policies: null, followers: 7, max_branches: 3, branches: [] }), deals: [row({ id: 'a1', rating_avg: 5, rating_count: 3 })], tables: { ratings: reviews(3) }, stubs: { 'components/SearchField': { __esModule: true, default: SearchField } }, ...more });
    await w.wait(ms); return w;
};
const find = async (w, q) => { w.ui.type(w.ui.input('بحث'), q); await w.wait(1000); };
const NOTHING = 'لا نتيجة تطابق بحثك', says = (w, ...t) => t.map((x) => w.ui.has(x)).join();

const CASES = {
    mine: ['تعليقاتُ العرض أمامه وبقيّةُ المتجر لم تصل: لا عددَ بجانب العنوان، ويُقال إن تعذّرت', async (o) => {
        const db = reviews(40); let cut = true;
        const w = await deal(o, db, db.slice(0, 2), { hold: (k) => k === BROWSE }), way = box(w); w.ui.close();
        const x = await deal(o, db, db.slice(0, 2), { lose: (k) => cut && k === BROWSE }), lost = box(x), told = x.ui.buttons('إعادة المحاولة').length; cut = false; await tap(x, 'إعادة المحاولة');
        return done(x, ['في الطريق', way.split('|').slice(0, 3).join('|'), '|2|0'], ['تعذّرت', [lost, told], ['|2|1|', 1]], ['وأُعيدت', box(x), '(40)|5|0|عرض المزيد — ظهر 5 من 40']);
    }],
    stars: ['وترشيحٌ لم يُجب عنه: لا «عرض المزيد — ظهر 0 من 12» تحت رسالة التعذّر', async (o) => {
        let cut = false; const w = await deal(o, reviews(12), [], { lose: (k) => cut && k === BROWSE }), all = box(w); cut = true; await tap(w, '٥ ★'); const lost = box(w); cut = false; await tap(w, 'إعادة المحاولة');
        return done(w, ['كلُّها', all, '(12)|5|0|عرض المزيد — ظهر 5 من 12'], ['تعذّر', lost, '(12)|0|1|'], ['وأُعيد', box(w), '(12)|2|0|']);
    }],
    more: ['وصفحةٌ تاليةٌ تعذّرت: يقولها الزرُّ نفسُه، وما ظهر يبقى', async (o) => {
        let cut = false; const w = await deal(o, reviews(40), [], { lose: (k) => cut && k === BROWSE }); await tap(w, 'عرض المزيد'); cut = true; await tap(w, 'عرض المزيد'); const lost = box(w); cut = false; await tap(w, 'تعذّر تحميل المزيد');
        return done(w, ['تعذّرت', lost, '(40)|20|0|تعذّر تحميل المزيد — اضغط للمحاولة مرة أخرى'], ['وأُعيدت', box(w), '(40)|30|0|عرض المزيد — ظهر 30 من 40']);
    }],
    removed: ['ومن حذف تعليقَه والقائمةُ في الطريق لا يعود إليه ولا يُعدّ', async (o) => {
        const db = reviews(6); db[1].user_id = 'u1'; const before = browse(db.slice()), after = browse(db); let first = true;      // أوّلُ جوابٍ كُتب قبل الحذف
        const w = await deal(o, db, db.slice(), { rpc: { browse_store_ratings: (...a) => { const say = first ? before : after; first = false; return say(...a); } }, hold: (k) => k === BROWSE, acts: (x) => ({ removeRating: async (id, r) => { db.splice(db.findIndex((q) => q.id === r), 1); x.setDeals((p) => p.map((d) => (d.id === id ? { ...d, ratings: d.ratings.filter((q) => q.id !== r) } : d))); return true; } }) });
        const pressed = await tap(w, 'حذف التعليق', 300); for (const go of w.held.splice(0)) go(); await w.wait(1500);
        return done(w, ['ضُغط', pressed, true], ['بعد الجواب', [box(w), w.ui.has('رأي r2.')], ['(5)|5|0|', false]]);
    }],
    typed: ['وبحثٌ في متجرٍ لم تصل عروضُه: لا «لا نتيجة»، بل ما يحدث', async (o) => {
        const a = await shop(o, { hold: (k) => k === 'deals[store]' }, 1500); await find(a, 'قهوة'); const way = says(a, NOTHING); a.ui.close();
        const b = await shop(o, { lose: (k) => k === 'deals[store]' }); await find(b, 'قهوة'); const lost = says(b, NOTHING, 'تعذّر تحميل عروض المتجر'); b.ui.close();
        const c = await shop(o, { lose: (k) => k === 'ratings' }); await tap(c, 'آراء المشترين'); await find(c, 'رأي'); const unrated = says(c, NOTHING, 'تعذّر تحميل التقييمات'); c.ui.close();
        const w = await shop(o, {}); await find(w, 'زعفران');
        return done(w, ['في الطريق', way, 'false'], ['تعذّرت', lost, 'false,true'], ['وتقييماتُها', unrated, 'false,true'], ['وبعد الجواب', says(w, NOTHING), 'true']);
    }],
    some: ['وبعضُ تقييمات المتجر أمامه (فُتح من عرضه) وبقيّتُها لم تصل: يُقال تحتها', async (o) => {
        let cut = true; const own = { ...reviews(1)[0], id: 'q1', deal_id: 'a2', comment: 'رأي q1.' };
        const w = await shop(o, { deals: [row({ id: 'a1', rating_avg: 5, rating_count: 3 }), row({ id: 'a2', item_name: 'شاي', rating_avg: 5, rating_count: 1 })], lose: (k) => cut && k === 'ratings' });
        w.setDeals((list) => list.map((d) => (d.id === 'a2' ? { ...d, ratings: [{ id: 'q1', userId: 'x', userName: 'مشترٍ', score: 5, comment: own.comment, date: '2026-12-01', likedBy: [], likeCount: 0 }] } : d))); await w.wait(500);
        await tap(w, 'آراء المشترين'); const some = says(w, 'رأي q1.', 'تعذّر تحميل التقييمات'); cut = false; await tap(w, 'إعادة المحاولة');
        return done(w, ['بعضُها', some, 'true,true'], ['ثمّ', says(w, 'رأي r1.', 'تعذّر تحميل'), 'true,false']);
    }],
    trying: ['وضغطةُ «إعادة المحاولة» تقول إنها تحاول حتى يُجاب', async (o) => {
        let cut = true, held = false; const w = await shop(o, { lose: (k) => cut && k === 'ratings', hold: (k) => held && k === 'ratings' }); await tap(w, 'آراء المشترين');
        cut = false; held = true; await tap(w, 'إعادة المحاولة', 1500); const way = says(w, 'جارٍ المحاولة', 'إعادة المحاولة'); held = false; for (const go of w.held.splice(0)) go(); await w.wait(1500);
        return done(w, ['في الطريق', way, 'true,false'], ['ثمّ', says(w, 'رأي r1.', 'جارٍ المحاولة', 'تعذّر تحميل'), 'true,false,false']);
    }],
};

suite('ما يُقال قبل الجواب وعند تعذّره', CASES, [
    ['عددُ ما في الذاكرة عددُ المتجر', DEAL, 'reviewsCounted = reviewFeed.totalAll !== null;', 'reviewsCounted = reviewFeed.totalAll !== null || reviewHeaderCount > 0;', ['mine'], ['more']],
    ['وتعذّرٌ تحت تعليقاتٍ لا يُقال', LIST, "{state === 'failed' && <LoadFailed", "{state === 'failed' && !rows.length && <LoadFailed", ['mine'], ['stars']],
    ['وعددُ سؤالٍ مضى لسؤالٍ جديد', FEED, 'setHasMore(false); setTotal(0);', 'setHasMore(false);', ['stars'], ['mine']],
    ['وصفحةٌ تعذّرت بلا كلمة', FEED, 'setMoreFailed(!ok && !first);', '', ['more'], ['stars']],
    ['والمحذوفُ يعود مع الجواب', FEED, 'new Set<string>(gone.current)', 'new Set<string>()', ['removed'], ['more']],
    ['ويُعدّ معه', FEED, 'void recount.current?.();', ';', ['removed'], ['more']],
    ['«لا نتيجة» قبل الجواب', STORE, "&& loaded.state === 'ready' && !(viewTab === 'reviews' && unrated) && (", '&& (', ['typed'], ['trying']],
    ['وفوق تقييماتٍ لم تصل', STORE, " && !(viewTab === 'reviews' && unrated) && (", ' && (', ['typed'], ['trying']],
    ['والبحثُ يُخفي رسالةَ التعذّر', STORE, '{unrated && !lost && <LoadFailed', '{unrated && !lost && !reviewSearch.active && <LoadFailed', ['typed'], ['trying', 'some']],
    ['وبعضُها أمامه يُخفيها', STORE, '{unrated && !lost && <LoadFailed', '{unrated && !lost && !allStoreReviews.length && <LoadFailed', ['some'], ['typed', 'trying']],
    ['والضغطةُ بلا أثر', LOST, 'wait = busy || trying;', 'wait = busy;', ['trying'], ['typed']],
    ['وتنتهي قبل الجواب', OWN, 'ask.current = run;', 'ask.current = async () => { void run(); };', ['trying'], ['typed']],
]);
