#!/usr/bin/env node
/**
 * test-app-wiring.js — وصلُ المفضّلة والتقييمات بالحساب والعروض، في السياق الحقيقيّ (v17.54)
 * ═══════════════════════════════════════════════════════════════════════════
 * اختباراتُ القطع كانت خضراءَ والعيبُ بينها (فحصٌ مستقلٌّ رابع):
 *   · من حفظ عرضاً لحظةَ دخوله كُتب للزائر، فرآه من دخل بعده على الجهاز نفسِه.
 *   · وجلسةٌ تجدّدت بعد انقطاعٍ لا تمرّ بالمسار الذي يحمّل المفضّلة.
 *   · وتعديلُ عرضٍ أو إيقافُه كان يُخفي تقييماتِه من لوحة صاحبه.
 */
'use strict';
const { openApp, person, row, NOW, APP } = require('./lib/appWorld');
const { suite, done } = require('./lib/dealFormKit');

const FAV = 'src/pages/Favorites.tsx', HOOK = 'src/hooks/useFavorites.ts', FEED = 'src/context/dealMerge.ts', DEALS = 'src/repositories/dealRepository.ts';
const users = [{ id: 'A', name: 'أ', user_type: 'buyer' }, { id: 'B', name: 'ب', user_type: 'buyer' }, { id: 'S', name: 'ت', shop: 'متجر', user_type: 'seller' }];
const many = () => Array.from({ length: 40 }, (_, i) => row({ id: 'n' + i, created_at: NOW - 1000 * i }));
const mine = (o = {}) => ({ favorites: [{ user_id: 'A', deal_id: 'n1' }], deals: many(), users, ...o });
const see = (w) => [w.app.user?.id ?? null, w.app.favorites.join('+'), w.app.favoritesState];
const heart = async (w, id) => { void w.app.toggleFavorite(id); await w.wait(20); };
const leave = async (w) => { void w.app.logout(); await w.wait(50); return w.app.favorites.join('+'); };
const NONE = 'لم تحفظ أي عرض بعد', LOST = 'تعذّر تحميل ما حفظته من عروض', GONE = 'حذفه أصحابه';

/** بثُّ القاعدة لصفٍّ تغيّر، كما يصل: الصفُّ وحده، بلا تقييماته. */
const echo = async (w, id) => { const now = { ...w.tables.deals.find((r) => r.id === id) }; for (const c of w.chans) for (const [f, h] of c.hs) if (f.table === 'deals') h({ eventType: 'UPDATE', new: now, old: now }); await w.wait(20); };

const CASES = {
    entering: ['من حفظ عرضاً وحسابُه يُفتح: كُتب له، ولا يراه من دخل بعده على الجهاز', async (o) => {
        const w = await openApp({ ...o, page: FAV, tables: mine() }); await w.wait(50);
        const go = w.hold('users/read'); await w.auth('SIGNED_IN', person('A')); await heart(w, 'n5');
        const next = await leave(w); await go(); await w.auth('SIGNED_IN', person('B')); await w.wait(50);
        return done(w, ['رآه الزائر', next, ''], ['القاعدة', [w.db('A'), w.db('B')], ['n1+n5', '']], ['والثاني', see(w), ['B', '', 'ready']]);
    }],
    renewed: ['ومن فتحه بلا إنترنت وجلستُه منتهية: مفضّلتُه تصل بعودته، وما يحفظه بعدها له', async (o) => {
        const w = await openApp({ ...o, page: FAV, session: person('A'), expired: true, net: 'down', tables: mine() }); await w.wait(3000);
        const off = [w.text().includes(NONE), w.text().includes(LOST), w.text().includes('سجّل دخولك')];
        w.net = 'up'; await w.fire('online'); await w.wait(1000); const back = [...see(w), w.text().includes('[بطاقة n1]')];
        await w.wait(60_000); await heart(w, 'n5'); const saved = [w.db('A'), w.guest()], next = await leave(w);
        await w.auth('SIGNED_IN', person('B')); await w.wait(50);
        return done(w, ['بلا إنترنت', off, [false, true, false]], ['بعودته', back, ['A', 'n1', 'ready', true]], ['ما حفظه', saved, ['n1+n5', '']], ['ومن بعده', [next, w.db('B')], ['', '']]);
    }],
    slow: ['وجلسةٌ يطول تجديدُها: لا يُقال «لم تحفظ» وهي في الطريق', async (o) => {
        const w = await openApp({ ...o, page: FAV, session: person('A'), slow: 6000, tables: mine() }); await w.wait(3000);
        const early = [w.text().includes(NONE), w.text().includes(LOST)]; await w.wait(5000); const then = w.text().includes('[بطاقة n1]'); w.ui.close();
        const x = await openApp({ ...o, page: FAV, tables: mine() }); await x.wait(3000);       // ومن لا جلسةَ له يُقال له
        return done(x, ['قبل', early, [false, false]], ['ثمّ', then], ['والزائر', x.text().includes(NONE)]);
    }],
    asked: ['ومحفوظٌ خارج النافذة لا يُقال «حذفه أصحابه» في رسمةٍ واحدة قبل الجواب، ويُقال عمّا حُذف', async (o) => {
        const far = row({ id: 'a', created_at: NOW - 9e8 }), kept = { favorites: [{ user_id: 'A', deal_id: 'a' }] };
        const w = await openApp({ ...o, page: FAV, session: person('A'), tables: mine({ ...kept, deals: [...many(), far] }) }); await w.wait(50);
        const seen = [w.frames.some((t) => t.includes(GONE)), w.text().includes('[بطاقة a]')]; w.ui.close();
        const x = await openApp({ ...o, page: FAV, session: person('A'), tables: mine(kept) }); await x.wait(50);
        return done(x, ['القائم', seen, [false, true]], ['والمحذوف', x.text().includes(GONE)]);
    }],
    device: ['وما حُفظ أو أُزيل على جهازٍ آخر يصل', async (o) => {
        const w = await openApp({ ...o, page: FAV, session: person('A'), tables: mine() }); await w.wait(50);
        const news = async (e) => { for (const c of w.chans) for (const [f, h] of c.hs) if (f.table === 'favorites') h(e); await w.settle(); };
        await news({ eventType: 'INSERT', new: { user_id: 'A', deal_id: 'n9' } }); const added = w.app.favorites.join('+'); await news({ eventType: 'DELETE', old: { user_id: 'A', deal_id: 'n1' } });
        return done(w, ['أُضيف', added, 'n1+n9'], ['وأُزيل', w.app.favorites.join('+'), 'n9']);
    }],
    ghost: ['ومن خرج قبل أن يصل صفُّ حسابه لا يعود إلى الشاشة، وما يحفظه الزائرُ بعده للزائر', async (o) => {
        const w = await openApp({ ...o, page: FAV, session: person('A'), held: ['users/read'], tables: mine() }); await w.wait(300);
        void w.app.logout(); await w.wait(50); await heart(w, 'n5'); await w.go['users/read'](); await w.wait(3000); const after = [w.app.user?.id ?? null, w.guest()];
        await w.auth('SIGNED_IN', person('B')); await w.wait(50); const next = [w.app.user.id, w.db('B')]; w.ui.close();
        const x = await openApp({ ...o, page: FAV, session: person('A'), held: ['users/read'], tables: mine() }); await x.wait(300); await x.go['users/read'](); await x.wait(50);   // ومن لم يخرج يدخل
        return done(x, ['بعد خروجه', after, [null, 'n5']], ['ومن دخل بعده', next, ['B', 'n5']], ['ومن لم يخرج', [x.app.user?.id, x.app.user?.name], ['A', 'أ']]);
    }],
    reviews: ['وتقييماتُ العرض تبقى بعد تعديله وبعد إيقافه، ولو مرّت دقائق', async (o) => {
        const ratings = ['r1', 'r2'].map((id, i) => ({ id, deal_id: 'mine', user_id: 'u' + i, user_name: 'سارة', score: 5, comment: 'ممتاز', created_at: new Date(NOW - 5e7).toISOString(), deleted_at: null }));
        const out = []; let w;
        for (const [at, change, status] of [[NOW - 10, { itemName: 'قهوة باردة' }], [NOW - 9e8, { itemName: 'قهوة باردة' }], [NOW - 9e8, { status: 'paused' }, 'paused']]) {
            w?.ui.close(); w = await openApp({ ...o, session: person('S', 'seller'), tables: { users, ratings: ratings.map((r) => ({ ...r })), deals: [...many(), row({ id: 'mine', store_id: 'S', created_at: at, rating_avg: 5, rating_count: 2, quantity: null, initial_quantity: null, on_hand: null })] } });
            await w.wait(50); w.app.takeDeals(await w.load(DEALS).dealRepository.getByStore('S'), (d) => d.storeId === 'S'); await w.wait(20);
            const it = () => w.app.deals.find((d) => d.id === 'mine'), n = () => it()?.ratings?.length, line = [n()]; let ok;
            void w.app.updateDeal({ ...it(), ...change }, it(), status).then((x) => { ok = x; }); await w.wait(200); line.push(ok, n(), it()?.[status ? 'status' : 'itemName']); await echo(w, 'mine'); line.push(n());
            for (const ms of [120_000, 600_000]) { await w.wait(ms); line.push(n()); }
            out.push(line);
        }
        return done(w, ['جديد', out[0], [2, true, 2, 'قهوة باردة', 2, 2, 2]], ['قديم', out[1], [2, true, 2, 'قهوة باردة', 2, 2, 2]], ['أُوقف', out[2], [2, true, 2, 'paused', 2, 2, 2]]);
    }],
    undated: ['وموعدُ بدءٍ أو انتهاءٍ أزاله صاحبُه لا يبقى في لوحته', async (o) => {
        const w = await openApp({ ...o, session: person('S', 'seller'), tables: { users, deals: [...many(), row({ id: 'mine', store_id: 'S', created_at: NOW - 1000, starts_at: NOW + 3 * 864e5, expiry_type: 'date', expiry_date: '2027-03-01' })] } });
        await w.wait(50); w.app.takeDeals(await w.load(DEALS).dealRepository.getByStore('S'), (d) => d.storeId === 'S'); await w.wait(20);
        const it = () => w.app.deals.find((d) => d.id === 'mine'), see = () => ['startsAt', 'expiryDate', 'expiryType'].map((k) => it()[k] ?? null), had = see().every(Boolean); let ok;
        void w.app.updateDeal({ ...it(), startsAt: undefined, expiryDate: undefined, expiryType: undefined }, it()).then((x) => { ok = x; }); await w.wait(200);
        const kept = w.tables.deals.find((r) => r.id === 'mine'), saved = see(); await echo(w, 'mine');
        return done(w, ['قبل', had, true], ['حُفظ', [ok, kept.starts_at, kept.expiry_date], [true, null, null]], ['وفي لوحته', saved, [null, null, null]], ['وبعد البثّ', see(), [null, null, null]]);
    }],
};

suite('السياقُ الحقيقيّ: المفضّلةُ والتقييمات', CASES, [
    ['القائمةُ لا تتبع الحساب', HOOK, 'useLayoutEffect(() => { saved.follow(me ?? null); });', '', ['entering', 'renewed'], []],
    ['وتتبعه بعد أن يصل صفُّه', APP, 'useFavorites(user?.id)', 'useFavorites(user?.name?.startsWith("صاحب") ? undefined : user?.id)', ['entering'], ['slow', 'device']],      // الاسمُ من الجلسة، قبل صفّه
    ['جلسةٌ لم تتجدّد «زائر»', FAV, 'const entering = !user && hasStoredSession();', 'const entering = false;', ['renewed', 'slow'], ['asked', 'device']],
    ['وعودةُ الإنترنت لا تُجدّدها', FAV, "window.addEventListener('online', enter);", '', ['renewed'], ['slow', 'asked']],
    ['وبلا إنترنت ينتظر بلا كلمة', FAV, 'navigator.onLine === false ? 2_500 : 15_000', '15_000', ['renewed'], ['slow', 'asked']],
    ['ما لم يُسأل عنه «حذفه أصحابه»', FAV, '|| favorites.some(id => !asked.ids.includes(id) && !deals.some(d => d.id === id));', ';', ['asked'], ['device', 'renewed']],
    ['وخبرُ الجهاز الآخر لا يصل', HOOK, 'if (on !== now.current.ids.includes(id)) keep(on ? withIt(id) : without(id));', '', ['device'], ['asked', 'renewed']],
    ['صفٌّ بلا تقييماتٍ يحلّ محلَّ ما فيه', FEED, '((old.ratings && old.ratings.length) ? old.ratings : (d.ratings || []))', '(d.ratings || [])', ['reviews'], ['device']],
    ['ومن خرج يعود صفُّه إلى الشاشة', APP, 'if (currentUser && still(currentUser.id)) {', 'if (currentUser) {', ['ghost'], ['entering', 'slow']],
    ['ومن لم يخرج لا يصل صفُّه', APP, 'if (currentUser && still(currentUser.id)) {', 'if (!currentUser) {', ['ghost'], ['entering']],
    ['والبثُّ يُخفي التقييمات', APP, 'ratings: mapped.ratings?.length ? mapped.ratings : d.ratings,', 'ratings: mapped.ratings,', ['reviews'], ['undated']],
    ['وموعدُ بدءٍ أُلغي يبقى', DEALS, "if ('starts_at' in d) {", 'if (d.starts_at != null) {', ['undated'], ['reviews']],
    ['وموعدُ انتهائه كذلك', DEALS, "if ('expiry_date' in d) deal", 'if (d.expiry_date) deal', ['undated'], ['reviews']],
]);
