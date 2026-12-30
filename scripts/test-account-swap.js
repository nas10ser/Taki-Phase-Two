#!/usr/bin/env node
/**
 * test-account-swap.js — تبدّلُ الحساب على الجهاز نفسِه، والجوابُ الذي يصل متأخّراً (v17.54)
 * ══════════════════════════════════════════════════════════════════════════════
 * في السياق الحقيقيّ (`lib/appWorld`). أمسكه فحصٌ مستقلٌّ سادس:
 *   · صفحةُ «حجوزاتي» المتروكة مفتوحةً أبقت طلبَ من خرج ورقمَ استلامه أمام من دخل بعده.
 *   · وجوابُ طلباته أو فروعه يصل بعد خروجه فيُكتب لغيره، ونافذةُ تقييمه تنتقل إليه، و«أعجبني» كذلك.
 *   · ومن فتح بلا إنترنت بقي باسمٍ مؤقّتٍ وبلا متابعاتٍ الزيارةَ كلَّها، ولو عاد الإنترنت.
 *   · وعرضٌ حُذف، وردٌّ كُتب، وتقييمٌ وصل: يمحوه من الشاشة جوابٌ سُئل قبله.
 */
'use strict';
const fs = require('fs'), path = require('path');
const { openApp, person, row, NOW, APP } = require('./lib/appWorld');
const { suite, done } = require('./lib/dealFormKit');

const BROWSE = 'src/hooks/useBookingBrowse.ts', RATED = 'src/repositories/ratingsHydrator.ts', OWN = 'src/hooks/useOwnRow.ts', REVIEWS = 'src/hooks/useStoreReviews.ts', PAGE = 'src/pages/ZzReviews.tsx';
const iso = (t) => new Date(t).toISOString();
const users = [{ id: 'A', name: 'أ', user_type: 'buyer' }, { id: 'B', name: 'ب', user_type: 'buyer' }, { id: 'S', name: 'ت', shop: 'متجر', user_type: 'seller' }];
const many = () => Array.from({ length: 40 }, (_, i) => row({ id: 'n' + i, created_at: NOW - 1000 * i }));
const order = (o) => ({ barcode: 'CODE-' + o.user_id, backup_code: 'CODE-' + o.user_id, deal_id: 'n1', store_id: 'S', booked_quantity: 1, status: 'pending', booked_at: NOW, expiry_time: NOW + 7200e3, created_at: iso(NOW), user_name: o.user_id, ...o });
const branch = (id, of) => ({ id, is_active: true, merchant_id: of, name_ar: 'فرع ' + of, lat: 24, lng: 46, created_at: iso(NOW) });
const rate = (id, uid, o = {}) => ({ id, deal_id: 'mine', user_id: uid, user_name: uid, score: 4, comment: id, created_at: iso(NOW - 864e5), reply: null, liked_by: [], like_count: 0, deleted_at: null, ...o });
const mine = (o = {}) => row({ id: 'mine', store_id: 'S', created_at: NOW + 5, ...o });
/** بثُّ القاعدة كما يصل. */
const echo = async (w, table, e) => { for (const c of [...w.chans]) for (const [f, h] of c.hs) if (f.table === table && (!f.event || f.event === '*' || f.event === e.eventType)) h(e); await w.wait(20); };
/** خرج من لسانٍ آخر ودخل غيرُه، أو دخل غيرُه وحده (لسانٌ كان نائماً). */
const swap = async (w, to, through = true) => { if (through) { await w.auth('SIGNED_OUT', null); await w.wait(100); } const at = w.frames.length; await w.auth('SIGNED_IN', to); return w.frames.slice(at).join(); };
const none = { __esModule: true, default: () => null }, pass = { __esModule: true, default: (p) => p.children };
const any = new Proxy(function () {}, { get: (t, k) => (k === '__esModule' ? false : k === Symbol.toPrimitive ? () => '' : any), apply: () => any, construct: () => any });
const PARTS = { leaflet: any, 'react-leaflet': any, 'components/PullToRefresh': pass, 'utils/printInvoice': { printOrderInvoice() {}, buildBookingInvoice: () => ({}) }, ...Object.fromEntries(['DeliveryTrackMap', 'QrImage', 'BranchContactRow', 'PushOptIn', 'RefundAction', 'SelfCloseNotice', 'InfiniteScrollSentinel', 'BookingThread', 'Sidebar', 'ReportDialog', 'Navbar'].map((n) => ['components/' + n, none])) };
const codes = (text) => [...new Set(text.match(/CODE-\w|ITEM-\w/g) || [])].sort().join();
const shown = (w) => (w.app.deals.find((d) => d.id === 'mine')?.ratings || []).map((r) => r.id + (r.reply ? '+رد' : '') + (r.likedBy?.length ? '+أعجبه' : '')).sort().join();

const CASES = {
    orders: ['«حجوزاتي» المفتوحة لمن دخل: لا طلبَ لمن قبله ولا رقمَ استلامه، ولا رسمةً واحدة، وطلباتُه هو تأتي', async (o) => {
        const got = [];
        for (const through of [true, false]) {
            const list = [order({ user_id: 'A' }), order({ user_id: 'B' })], who = [];
            const w = await openApp({ ...o, stubs: PARTS, page: 'src/pages/Bookings.tsx', session: person('A'), tables: { users, ratings: [], deals: many(), bookings: list },
                rpc: { browse_bookings: (a, x, me) => { who.push(me ?? null); const rows = list.filter((b) => b.user_id === me && a.p_state !== 'past').map((b) => ({ ...b, deal: { ...x.tables.deals[1], item_name: 'ITEM-' + me } })); return { rows, total: rows.length, has_more: false }; } } });
            await w.wait(3000); const line = [codes(w.text())], first = await swap(w, person('B'), through); line.push(/CODE-A|ITEM-A/.test(first));
            await w.wait(3000); line.push(codes(w.text()), who.includes(null)); got.push(line.join('|')); w.ui.close();
        }
        return got.every((x) => x === 'CODE-A,ITEM-A|false|ITEM-B|false') ? '' : got.join(' · ');
    }],
    lists: ['وجوابُ طلباته وفروعه يصل بعد خروجه: لا يُكتب لمن دخل بعده، ولا على الجهاز', async (o) => {
        const got = [], two = [{ id: 'S1', name: 'واحد', shop: 'أ', user_type: 'seller' }, { id: 'S2', name: 'اثنان', shop: 'ب', user_type: 'seller' }];
        const tables = () => ({ users: two, ratings: [], deals: many(), bookings: [order({ user_id: 'x', store_id: 'S1' }), order({ user_id: 'y', store_id: 'S2' })], store_branches: [branch('b1', 'S1'), branch('b2', 'S2')] });
        const see = (w) => `${w.app.user?.id} ${(w.app.bookings || []).map((b) => b.barcode).join('+')} ${(w.app.branches || []).map((b) => b.nameAr).join('+')} ${[...w.disk.keys()].filter((k) => /bk_/.test(k)).join()}`;
        // عند الفتح · «تحديث» من صفحة · عودةُ الإنترنت. (وأوّلُ قراءةٍ للطلبات في الأولى والثالثة لنغمة الطلب، لا لقائمتها)
        for (const ask of [null, (w) => { void w.app.refreshBookings(); }, async (w) => { w.net = 'down'; await w.fire('offline'); await w.wait(8000); w.net = 'up'; await w.fire('online'); }]) {
            const w = await openApp({ ...o, session: person('S1', 'seller'), tables: tables(), held: ask ? [] : ['bookings/read', 'bookings/read', 'store_branches/read'] });
            await w.wait(3000); const late = ask ? [w.hold('bookings/read'), w.hold('bookings/read')] : Object.values(w.go); if (ask) { await ask(w); await w.wait(2500); }
            await swap(w, person('S2', 'seller')); await w.wait(2000); for (const go of late) await go(); await w.wait(50); got.push(see(w)); w.ui.close();
        }
        return got.every((x) => x === 'S2 CODE-y فرع S2 taki_snap_bk_S2') ? '' : got.join(' · ');
    }],
    rating: ['ونافذةُ «كيف كانت تجربتك» لصاحبها: لا تنتقل إلى الزائر ولا إلى من دخل، وإن وصل سؤالُها بعد خروجه', async (o) => {
        const open = (held) => openApp({ ...o, whole: true, session: person('A'), held, tables: { users, ratings: [], deals: many() }, rpc: { pending_rating_prompts: (a, w, me) => (me === 'A' ? [{ barcode: 'CODE-A', deal_id: 'n1', store_id: 'S', shop_name: 'متجرُ من خرج', has_vote: true, my_vote: true, prev_rating: { id: 'r9', deal_id: 'n1', score: 2, comment: 'خاصّ' } }] : []) } });
        const there = (w) => w.text().includes('متجرُ من خرج'), got = [];
        for (const through of [true, false]) { const w = await open([]); await w.wait(5000); got.push(there(w)); await swap(w, person('B'), through); got.push(there(w)); await w.wait(5000); got.push(there(w)); w.ui.close(); }
        const w = await open(['rpc/pending_rating_prompts']); await w.wait(4000); void w.app.logout(); await w.wait(500); await w.go['rpc/pending_rating_prompts'](); await w.wait(500); got.push(there(w));
        return done(w, ['تُرى لصاحبها وحده', got, [true, false, false, true, false, false, false]]);
    }],
    vote: ['و«أعجبني» لمن قالها: من دخل بعده يُسأل، ورأيُه يصل الخادمَ ولو كان مثلَه', async (o) => {
        const votes = []; let box = null;
        const w = await openApp({ ...o, whole: true, session: person('A'), stubs: { 'components/LovedVote': { LovedVote: (p) => { box = p; return null; } } }, tables: { users, ratings: [], deals: many() }, rpc: { cast_authenticity_vote: (a, x, me) => { votes.push(me); return true; },
            pending_rating_prompts: (a, x, me) => (me && !votes.includes(me) ? [{ barcode: 'CODE-' + me, deal_id: 'n1', store_id: 'S', shop_name: 'متجر', has_vote: false, my_vote: null, prev_rating: null }] : []) } });
        const his = () => w.app.deals.find((d) => d.id === 'n1').myAuthVote ?? null, say = async () => { void box?.onVote(true); await w.wait(500); };
        await w.wait(5000); await say(); const first = his(); box = null; await swap(w, person('B')); await w.wait(300); const next = his(); await w.fire('focus'); await w.wait(5000); await echo(w, 'bookings', { eventType: 'UPDATE', new: { ...order({ user_id: 'B' }), status: 'completed' }, old: { barcode: 'CODE-B' } }); await w.wait(5000); await say();
        return done(w, ['بعد قوله', first, true], ['وأمام من دخل', next, null], ['والخادم', votes.join(), 'A,B']);
    }],
    own: ['من فتح بلا إنترنت: اسمُه ومتابعاتُه ومحظوروه وفروعُه ولغتُه تصل بعودته، ومن ضاع صفُّه وحده كذلك', async (o) => {
        const got = [], me = { id: 'A', name: 'الاسمُ الحقيقيّ', shop: 'م', user_type: 'seller', followed_merchants: ['S7'], blocked_merchants: ['S8'], preferred_lang: 'en' };
        const see = (w) => [w.app.user?.name, w.app.followedMerchants.join(), w.app.blockedMerchants.join(), (w.app.branches || []).length, w.app.language].join('|');
        for (const x of [{ net: 'down' }, { lost: ['users/read'] }]) {
            const lost = [...(x.lost || [])], w = await openApp({ ...o, ...x, lost, session: person('A', 'seller'), tables: { users: [me], ratings: [], deals: many(), store_branches: [branch('b1', 'A')] } });
            await w.wait(x.net ? 90_000 : 3000); const before = see(w); lost.length = 0; if (x.net) { w.net = 'up'; await w.fire('online'); } await w.wait(6000); got.push(before.startsWith('صاحب') && !before.includes('S7') ? see(w) : before); w.ui.close();
        }
        return got.every((x) => x === 'الاسمُ الحقيقيّ|S7|S8|1|en') ? '' : got.join(' · ');
    }],
    picked: ['وما اختاره بيده قبل أن يصل صفُّه أو بعده يبقى: لغتُه، واسمُه الذي غيّره، ولو وصل جوابٌ قُرئ قبل ذلك', async (o) => {
        const me = () => ({ id: 'A', name: 'القديم', shop: '', user_type: 'buyer', preferred_lang: 'ar' }), see = (w) => [w.app.user?.name, w.app.language, w.load('src/services/authService.ts').authService.getUser()?.name].join('|');
        const a = await openApp({ ...o, net: 'down', session: person('A'), tables: { users: [me()], ratings: [], deals: many() } }); await a.wait(5000); a.app.setLanguage('en'); await a.wait(100); a.net = 'up'; await a.fire('online'); await a.wait(6000); const offline = see(a); a.ui.close();
        const b = await openApp({ ...o, held: ['users/read'], session: person('A'), tables: { users: [me()], ratings: [], deals: many() } }); await b.wait(3500); const late = b.hold('users/read', true); await b.wait(1500); const waiting = !!b.app.user?.synthetic;
        await b.go['users/read'](); await b.wait(200); const came = b.app.user?.name; b.app.setLanguage('en'); void b.app.updateProfile({ name: 'الجديد' }, 'A'); await b.wait(1500); await late(); await b.wait(1500);
        return done(b, ['بلا إنترنت', offline, 'القديم|en|القديم'], ['فُتح باسمٍ مؤقّت', waiting, true], ['ثمّ وصل', came, 'القديم'], ['ثمّ غيّره', see(b), 'الجديد|en|الجديد']);
    }],
    address: ['ومن حفظ عنوانَه وصفُّه في الطريق إليه: يبقى ما حفظ، ويصل بقيّةُ صفّه', async (o) => {
        const me = { id: 'A', name: 'الاسمُ الحقيقيّ', shop: '', user_type: 'buyer', preferred_lang: 'ar', followed_merchants: ['S7'], delivery_address: { text: 'العنوانُ القديم' } }, lost = ['users/read'];
        const w = await openApp({ ...o, lost, session: person('A'), tables: { users: [me], ratings: [], deals: many() } }); await w.wait(3000); const early = !!w.app.user?.synthetic; lost.length = 0;
        const late = w.hold('users/read', true); await w.wait(2000); await w.app.updateProfile({ deliveryAddress: { text: 'العنوانُ الجديد' } }, 'A'); await w.wait(200); await late(); await w.wait(1500);
        return done(w, ['قبل أن يصل', early, true], ['وعنوانُه', w.app.user?.deliveryAddress?.text, 'العنوانُ الجديد'], ['وبقيّةُ صفّه', [w.app.user?.name, w.app.followedMerchants.join()], ['الاسمُ الحقيقيّ', 'S7']]);
    }],
    opening: ['و«حجوزاتي» تُفتح من رابطها والدخولُ لم يكتمل: تحميلٌ، لا «لا توجد حجوزات»', async (o) => {
        const list = [order({ user_id: 'A' })], w = await openApp({ ...o, stubs: PARTS, page: 'src/pages/Bookings.tsx', session: person('A'), expired: true, slow: 1500, tables: { users, ratings: [], deals: many(), bookings: list },
            rpc: { browse_bookings: (a, x, me) => { const rows = list.filter((b) => b.user_id === me && a.p_state !== 'past').map((b) => ({ ...b, deal: { ...x.tables.deals[1], item_name: 'ITEM-' + me } })); return { rows, total: rows.length, has_more: false }; } } });
        const said = []; for (let i = 0; i < 12; i++) { said.push(/لا توجد حجوزات/.test(w.text())); await w.wait(120); } await w.wait(4000);
        return done(w, ['قيل', said.includes(true), false], ['ثمّ', codes(w.text()), 'CODE-A,ITEM-A']);
    }],
    absent: ['وحسابٌ لا صفَّ له لا يُسأل عنه بلا نهاية، ومن خرج لا يعيده صفٌّ وصل بعده', async (o) => {
        const w = await openApp({ ...o, session: person('A'), tables: { users: [], ratings: [], deals: many() } }); await w.wait(120_000); const n = () => w.asks.filter((x) => x === 'users/read').length, at = n(); await w.wait(1_800_000); const later = n() - at; w.ui.close();
        const lost = ['users/read'], x = await openApp({ ...o, patched: { ...o.patched, [APP]: (o.patched?.[APP] ?? fs.readFileSync(path.join(__dirname, '..', APP), 'utf8')).replace('useOwnRow(user, (row) => {', 'useOwnRow(user, globalThis.__arrived = (row) => {') }, lost, session: person('A'), tables: { users: [{ ...users[0], preferred_lang: 'en' }], ratings: [], deals: many() } }); await x.wait(3000); lost.length = 0; const go = x.hold('users/read'); await x.wait(3000);
        const out = x.auth('SIGNED_OUT', null); globalThis.__arrived({ ...x.app.user, id: 'A', name: 'أ', synthetic: undefined, preferredLang: 'en' }); await out; await go(); await x.wait(100); const mem = x.load('src/services/authService.ts').authService.getUser()?.id ?? null;     // في اللحظة نفسِها، قبل أن تُرسم الشاشة
        return done(x, ['بعد الدقيقة الثانية', later, 0], ['ومن خرج', [x.app.user, x.app.language, mem], [null, 'ar', null]]);
    }],
    erased: ['وعرضٌ حُذف لا يعيده جوابٌ سُئل قبل حذفه: حُذف من جهازٍ آخر، أو حذفه صاحبُه هنا', async (o) => {
        const got = [], has = (w) => w.app.deals.some((d) => d.id === 'mine');
        let w = await openApp({ ...o, session: person('A'), tables: { users, ratings: [], deals: [...many(), mine()] } }); await w.wait(3000); got.push(has(w));
        let go = w.hold('deals/read', true); void w.app.refreshDeals(); await w.wait(200); w.tables.deals.find((d) => d.id === 'mine').status = 'deleted'; await echo(w, 'deals', { eventType: 'UPDATE', new: { ...mine(), status: 'deleted' }, old: { id: 'mine' } }); got.push(has(w)); await go(); await w.wait(50); got.push(has(w)); w.ui.close();
        w = await openApp({ ...o, session: person('S', 'seller'), tables: { users, ratings: [], deals: [...many(), mine()] } }); await w.wait(3000);
        go = w.hold('deals/read', true); void w.app.refreshDeals(); await w.wait(200); const drop = w.hold('deals/update');
        void w.app.deleteDeal('mine'); await w.wait(50); got.push(has(w)); await go(); await w.wait(50); await drop(); await w.wait(300); got.push(has(w));
        return done(w, ['هل يُرى', got, [true, false, false, false, false]]);
    }],
    live: ['وتقييمٌ وصل حيّاً، أو ردٌّ عليه، أو حذفُه: يبقى كذلك بعد العودة إلى التطبيق في الدقيقة نفسِها', async (o) => {
        const got = [], ways = [['INSERT', (l) => { const r = rate('r3', 'E'); l.push(r); return r; }], ['UPDATE', (l) => Object.assign(l[0], { reply: 'شكراً' })], ['UPDATE', (l) => Object.assign(l.shift(), { deleted_at: iso(NOW) })]];
        for (const [eventType, change] of ways) {
            const w = await openApp({ ...o, session: person('A'), tables: { users, ratings: [rate('r1', 'C'), rate('r2', 'D')], deals: [...many(), mine()] } }); await w.wait(65_000); void w.app.refreshDeals(); await w.wait(5000);
            const r = change(w.tables.ratings); await echo(w, 'ratings', { eventType, new: { ...r }, old: { id: r.id } }); const line = [shown(w)]; await w.wait(5000); void w.app.refreshDeals(); await w.wait(500); line.push(shown(w)); got.push(line.join(' ⇒ ')); w.ui.close();
        }
        const want = ['r1,r2,r3', 'r1+رد,r2', 'r2'].map((x) => `${x} ⇒ ${x}`);
        return got.join() === want.join() ? '' : got.join(' · ');
    }],
    saved: ['وما كتبه هو (ردٌّ، أو إعجاب، أو حذفٌ) لا يمحوه من شاشته جوابٌ سُئل قبل كتابته، ولا يدور السؤال', async (o) => {
        const got = [], ways = [[person('S', 'seller'), (w) => w.app.addReply('mine', 'r1', 'شكراً')], [person('A'), (w) => w.app.toggleRatingLike('mine', 'r1')], [person('A'), (w) => w.app.removeRating('mine', 'r1')]];
        const of = (a, w) => w.tables.ratings.find((r) => r.id === a.p_rating_id), drop = (a, w) => { w.tables.ratings = w.tables.ratings.filter((r) => r.id !== a.p_rating_id); return true; };
        for (const [who, act] of ways) {
            const w = await openApp({ ...o, session: who, tables: { users, ratings: [rate('r1', 'C'), rate('r2', 'D')], deals: [...many(), mine()] },
                rpc: { set_rating_reply: (a, x) => { Object.assign(of(a, x), { reply: a.p_reply }); return true; }, toggle_rating_like: (a, x) => { Object.assign(of(a, x), { liked_by: ['A'], like_count: 1 }); return { liked: true, like_count: 1 }; }, delete_rating: drop, remove_rating: drop } });
            await w.wait(70_000); const go = w.hold('ratings/read', true); void w.app.refreshDeals(); await w.wait(300);
            void act(w); await w.wait(400); const line = [shown(w)], n = w.asks.length; await go(); await w.wait(3000); line.push(shown(w), w.asks.slice(n).filter((x) => x === 'ratings/read').length < 4); got.push(line.join('|')); w.ui.close();
        }
        const want = ['r1+رد,r2', 'r1+أعجبه,r2', 'r2'].map((x) => `${x}|${x}|true`);
        return got.join() === want.join() ? '' : got.join(' · ');
    }],
    first: ['وتقييمٌ وصل حيّاً قبل أن يصل أوّلُ جواب: تُرى التقييماتُ كلُّها، لا الجديدُ وحده', async (o) => {
        const w = await openApp({ ...o, session: person('A'), held: ['ratings/read'], tables: { users, ratings: [rate('r1', 'C'), rate('r2', 'D')], deals: [...many(), mine()] } }); await w.wait(1500);
        const r = rate('r3', 'E'); w.tables.ratings.push(r); await echo(w, 'ratings', { eventType: 'INSERT', new: { ...r }, old: {} }); await w.go['ratings/read'](); await w.wait(1000);
        return done(w, ['تُرى', shown(w), 'r1,r2,r3']);
    }],
    count: ['وعددُ تقييمات المتجر بعد حذف أحدها هو ما في الخادم: ولو حُذف مرّتين، أو سُئل عنه أثناء الحذف', async (o) => {
        const page = `import React from 'react'; import { useStoreReviews } from '../hooks/useStoreReviews'; const T = () => { globalThis.__feed = useStoreReviews('S', true); return null; }; export default T;`, got = [];
        for (const how of ['plain', 'twice', 'during', 'before']) {
            const list = Array.from({ length: 6 }, (_, i) => ({ ...rate('r' + i, 'C'), id: 'r' + i })), w = await openApp({ ...o, patched: { ...o.patched, [PAGE]: page }, page: PAGE, session: person('A'), tables: { users, ratings: [], deals: [], all: list }, rpc: { browse_store_ratings: (a, x) => ({ ok: true, rows: x.tables.all.map((r) => ({ ...r })), has_more: false, total: x.tables.all.length, total_all: x.tables.all.length }) } });
            await w.wait(300); let end; const wait = new Promise((r) => { end = r; }), feed = () => globalThis.__feed;
            const acts = { removeRating: async (d, id) => { w.tables.all = w.tables.all.filter((r) => r.id !== id); await wait; return true; } };
            const go = how === 'before' && w.hold('rpc/browse_store_ratings'); if (go) { feed().reload(); await w.wait(50); }       // سُئل قبله، ووصل السؤالُ بعده
            void feed().mirror(acts).removeRating('d', 'r1'); if (go) await go(); if (how === 'twice') void feed().mirror(acts).removeRating('d', 'r1'); if (how === 'during') { feed().reload(); await w.wait(100); }
            end(); await w.wait(300); got.push([how, feed().rows.length, feed().total, feed().totalAll].join('|')); w.ui.close();
        }
        return got.join() === 'plain|5|5|5,twice|5|5|5,during|5|5|5,before|5|5|5' ? '' : got.join(' · ');
    }],
    kept: ['ومن حذف تقييماً و«المزيد» في الطريق: ما حمّله يبقى أمامه، والعددُ ما في الخادم أيُّهما وصل أوّلاً', async (o) => {
        const page = `import React from 'react'; import { useStoreReviews } from '../hooks/useStoreReviews'; const T = () => { globalThis.__feed = useStoreReviews('S', true); return null; }; export default T;`, got = [], feed = () => globalThis.__feed;
        for (const first of ['page', 'number']) {
            const list = Array.from({ length: 40 }, (_, i) => ({ ...rate('r' + i, 'C'), id: 'r' + i }));
            const w = await openApp({ ...o, patched: { ...o.patched, [PAGE]: page }, page: PAGE, session: person('A'), tables: { users, ratings: [], deals: [], all: list }, rpc: { browse_store_ratings: (a, x) => { const l = x.tables.all, at = a.p_cursor_id ? list.findIndex((r) => r.id === a.p_cursor_id) + 1 : 0, rows = list.slice(at).filter((r) => l.includes(r)).slice(0, a.p_limit); return { ok: true, rows, total: l.length, total_all: l.length, has_more: true }; } } });
            await w.wait(300); void feed().loadMore(); await w.wait(300);
            const acts = { removeRating: async (d, id) => { w.tables.all = w.tables.all.filter((r) => r.id !== id); return true; } }, more = w.hold('rpc/browse_store_ratings', true); void feed().loadMore(); await w.wait(50);
            const number = w.hold('rpc/browse_store_ratings', true); void feed().mirror(acts).removeRating('d', 'r1'); await w.wait(100);
            if (first === 'page') { await more(); await w.wait(100); await number(); } else { await number(); await w.wait(100); await more(); } await w.wait(300);
            got.push([first, feed().rows.length, feed().total, feed().totalAll, feed().busy].join('|')); w.ui.close();
        }
        return got.join() === 'page|29|39|39|false,number|29|39|39|false' ? '' : got.join(' · ');
    }],
};

suite('السياقُ الحقيقيّ: تبدّلُ الحساب والجوابُ المتأخّر', CASES, [
    ['القائمةُ لا تتبع الحساب', BROWSE, 'const sig = [me, enabled,', 'const sig = [enabled,', ['orders'], []],
    ['ورسمةٌ واحدةٌ من طلبات من قبله', BROWSE, 'if (!mine) return { bookings: [],', 'if (false) return { bookings: [],', ['orders'], []],
    ['ويُسأل عن طلباتِ لا أحد', BROWSE, 'if (!enabled || !me) {', 'if (!enabled) {', ['orders'], []],
    ['طلباتُ الفتح تُكتب لمن دخل بعده', APP, 'if (!still(uid)) return; setBookings(b);', 'setBookings(b);', ['lists'], ['orders']],
    ['وفروعُه كذلك', APP, 'if (still(uid)) setBranches(b);', 'setBranches(b);', ['lists'], ['orders']],
    ['و«تحديث» الصفحة', APP, 'if (!still(user.id)) return;', '', ['lists'], ['orders']],
    ['وعودةُ الإنترنت', APP, 'if (!still(ruid)) return;', '', ['lists'], ['orders']],
    ['النافذةُ لا تُغلق بتبدّل الحساب', APP, "        setRatingPrompt(null);\n        setDeals(prev => (prev.some(", '        setDeals(prev => (prev.some(', ['rating'], ['orders']],
    ['وتُفتح لمن لم يُسأل عنها', APP, 'if (!pick || userIdRef.current !== me) return;', 'if (!pick) return;', ['rating'], ['vote']],
    ['و«أعجبني» يبقى لمن بعده', APP, 'prev.map(d => ({ ...d, myAuthVote: null }))', 'prev', ['vote'], ['rating']],
    ['صفُّه لا يُسأل عنه ثانيةً', OWN, 'plan(AFTER_OPENING);', '', ['own'], ['absent']],
    ['وعودةُ الإنترنت لا تسأل عنه', OWN, "window.addEventListener('online', again);", '', ['own'], ['absent']],
    ['ومن لا صفَّ له يُسأل عنه بلا نهاية', OWN, 'asking = false;\n', 'asking = false; if (shown.current?.synthetic) timers.push(setTimeout(() => { void ask(); }, 30_000));\n', ['absent'], ['own']],
    ['ومن خرج يبقى حسابُه في الذاكرة بعده', APP, "        if (!still(row.id)) return;\n        setUser((prev: any)", '        setUser((prev: any)', ['absent'], ['own', 'picked']],
    ['وصفٌّ قُرئ قبل تغييره يُرجع اسمَه', OWN, 'if (shown.current === at) {', 'if (row) {', ['picked', 'address'], ['own', 'absent']],
    ['ومن حفظ والسؤالُ في الطريق لا يُسأل عن صفّه ثانيةً', OWN, 'turn < 3', 'turn < 1', ['address'], ['own', 'absent', 'picked']],
    ['ولغةٌ اختارها بيده يُرجعها وصولُ صفّه', APP, 'if (!langPicked.current && (row', 'if ((row', ['picked'], ['own', 'absent']],
    ['و«لا توجد حجوزات» والدخولُ لم يكتمل', BROWSE, 'setLoading(enabled); return; }', 'setLoading(false); return; }', ['opening'], []],
    ['المحذوفُ من جهازٍ آخر يعود', APP, '                            heardOf([mapped]);\n', '', ['erased'], ['live']],
    ['والمحذوفُ هنا كذلك', APP, 'setDeals(prev => prev.filter(d => d.id !== id));   // وقائمةٌ', '// وقائمةٌ', ['erased'], ['live']],
    ['ذاكرةُ الدقيقة تمحو ما وصل حيّاً', APP, 'invalidateRatings(dealId);', '', ['live'], ['saved']],
    ['وجوابٌ سُئل قبل الكتابة يُخزَّن', RATED, 'const old = ids.filter(id => writtenSince(id, asked));', 'const old: string[] = [];', ['saved'], ['live']],
    ['وما أُسقط لا يُسأل عنه ثانيةً', RATED, 'if (old.length && turn < 3) await', 'if (turn > 9) await', ['first'], ['live']],
    ['والحذفُ مرّتين يُعدّ مرّتين', REVIEWS, 'if (deleted && !gone.current.has(id)) {', 'if (deleted) {', ['count'], []],
    ['وما سُئل عنه أثناء الحذف يُعدّ مرّتين', REVIEWS, 'if (open || asks.current.sent !== sent) void', 'if (open) void', ['count'], ['kept']],
    ['وما سُئل عنه قبله كذلك', REVIEWS, 'if (open || asks.current.sent !== sent) void', 'if (asks.current.sent !== sent) void', ['count', 'kept'], []],
    ['ومن حذف واحداً عاد إلى أوّل القائمة', REVIEWS, 'void recount.current?.();', 'reload();', ['kept'], ['count']],
    ['وآخرُ الجوابين وصولاً يغلب', REVIEWS, 'if (nth < asks.current.told) return;', '', ['kept'], ['count']],
]);
