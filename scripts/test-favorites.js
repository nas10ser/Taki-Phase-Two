#!/usr/bin/env node
/**
 * المفضّلة: ما حفظه الناسُ لا يضيع ولا ينتقل إلى غيرهم (v17.54)
 * ═════════════════════════════════════════════════════════════
 * الصفحةُ نفسُها فوق خطّافها (`useFavorites`) ومستودعها ونسختيها على الجهاز، أمام خادمٍ مصغّر: كلٌّ يرى صفوفَه ويكتبها،
 * والشبكةُ والحسابُ وترتيبُ الأجوبة بيد الاختبار. وما تقوله `w.see()`: الشاشة | نسختُها على الجهاز | القاعدة | ما بقي للزائر | ما لم يصل بعد.
 */
/* global setImmediate */
'use strict';
const React = require('react');
const { read, makeLoader } = require('./lib/realModules');
const { mountScreen } = require('./lib/liveScreen');
const { makeBreakOf } = require('./lib/breakOf');

process.exitCode = 1;
let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const HOOK = 'src/hooks/useFavorites.ts', USERS = 'src/repositories/userRepository.ts', KEPT = 'src/utils/favoritesStore.ts', PAGE = 'src/pages/Favorites.tsx';
const tick = () => new Promise((r) => setImmediate(r));

/** `ids`: عروضٌ في المنصّة (الحالُ بجانب الرقم إن لم يكن قائماً). */
const world = ({ patched = {}, guest = [], db = [], snap = null, status = {}, lang = 'ar' } = {}) => {
    const w = { rows: new Set(db), net: 'up', session: null, gates: [], refuse: '', asked: [], disk: new Map() };
    const localStorage = { getItem: (k) => w.disk.get(k) ?? null, setItem: (k, v) => { if (w.full && String(v).length > (w.disk.get(k) || '').length) throw new Error('QuotaExceededError'); w.disk.set(k, String(v)); }, removeItem: (k) => { w.disk.delete(k); }, key: (i) => [...w.disk.keys()][i] ?? null, get length() { return w.disk.size; } };
    if (guest.length) localStorage.setItem('taki_favorites', JSON.stringify(guest));
    const from = (name) => {
        const eq = {}; let verb = 'read', sent = [];
        const run = async () => {
            if (name !== 'favorites') return { data: [], error: null };
            w.asked.push(verb);
            const lost = { data: null, error: { message: 'Failed to fetch', code: '' } }, down = () => w.net === 'down' || w.net === verb;
            if (down()) return lost;
            const early = w.gates.find((g) => g.verb === 'early ' + verb && !g.used);
            if (early) { early.used = true; await early.wait; if (early.lost) return lost; }
            // `hold(verb)`: عملت القاعدةُ وتأخّر الجوابُ في الطريق · `hold('early ' + verb, true)`: تأخّر السؤالُ نفسُه، ثمّ ضاع
            const mine = (r) => r.startsWith(w.session + ':'), all = [...w.rows].filter((r) => mine(r) && (!eq.user_id || r.startsWith(eq.user_id + ':')) && (!eq.deal_id || r.endsWith(':' + eq.deal_id)));
            let out;
            if (verb === 'read') out = { data: all.map((r) => ({ deal_id: r.split(':')[1] })), error: null };
            else if (verb === 'drop') { const hit = w.locked ? [] : all; hit.forEach((r) => w.rows.delete(r)); out = { data: hit.map((r) => ({ deal_id: r.split(':')[1] })), error: null }; }
            else if (sent.some((r) => r.deal_id === w.refuse)) out = { data: null, error: { message: 'fk', code: '23503' } };
            else if (sent.some((r) => !mine(r.user_id + ':'))) out = { data: null, error: { message: 'rls', code: '42501' } };
            else { sent.forEach((r) => w.rows.add(r.user_id + ':' + r.deal_id)); out = { data: sent.map((r) => ({ deal_id: r.deal_id })), error: null }; }
            const gate = w.gates.find((g) => g.verb === verb && !g.used);
            if (gate) { gate.used = true; await gate.wait; }
            return w.net === 'dies' ? lost : out;
        };
        const q = { select: () => q, abortSignal: () => q, eq: (c, v) => { eq[c] = v; return q; }, insert: (r) => { verb = 'add'; sent = [].concat(r); return q; }, upsert: (r) => { verb = 'merge'; sent = [].concat(r); return q; }, delete: () => { verb = 'drop'; return q; },
            then: (ok, no) => run().then(ok, no) };
        return q;
    };
    const client = { hasStoredSession: () => !!w.session, supabase: { from, auth: { getSession: async () => ({ data: { session: w.session ? { user: { id: w.session } } : null } }) } } }, quiet = () => null;
    const load = makeLoader({ patched, globals: { localStorage, window: { addEventListener() {}, removeEventListener() {} }, document: {}, console: { ...console, warn() {}, error() {}, log() {} } }, stubs: {
        'services/supabaseClient': client, supabaseClient: client, 'react-router-dom': { useHistory: () => ({ push() {} }) }, 'context/AppContext': { useApp: () => w.app },
        'components/BottomNav': quiet, 'utils/statusBand': { useBandSurface: () => ({ current: null }) }, 'components/SearchField': quiet, 'components/DealCard': (p) => React.createElement('b', null, `بطاقة ${p.deal.id}`),
        'repositories/dealRepository': { dealRepository: { getByIds: async (ids) => ({ ok: w.net !== 'down', deals: [], asked: 0, hasMore: false, ids }) } },
    } });
    const shops = ['x', 'y', 'z', 'a', 'b', 'c'].map((id) => ({ id, itemName: id, storeId: 's', status: status[id] || 'active', createdAt: Date.now() - 1000, expiresInMinutes: 600 }));
    if (snap) load('src/utils/snapshotCache.ts').writeSnapshot('fav_A', snap);
    const App = () => {
        const [me, setMe] = React.useState(null), { favorites, favoritesState, saved } = load(HOOK).useFavorites(me || undefined);
        Object.assign(w, { setMe, saved, list: favorites, state: favoritesState });
        w.app = { favorites, favoritesState, retryFavorites: saved.refresh, deals: shops, takeDeals: quiet, language: lang, user: me ? { id: me } : null, isAuthReady: true };
        return React.createElement(load(PAGE).default);
    };
    w.ui = mountScreen(App);
    const settle = async () => { for (let i = 0; i < 6; i++) await tick(); await w.ui.settle(); };
    w.settle = settle;
    /** يدخل بحسابه: القائمةُ تتبعه من نفسها. */
    w.in = async (uid) => { w.session = uid; w.setMe(uid); await settle(); };
    w.out = async () => { w.session = null; w.setMe(null); w.saved.clear(); await settle(); };
    w.sync = async () => { void w.saved.refresh(); await settle(); };
    w.tap = async (id) => { void w.saved.toggle(id); await settle(); };
    w.hold = (verb, lost) => { let go; w.gates.push({ verb, lost, wait: new Promise((r) => { go = r; }) }); return async () => { go(); await settle(); }; };
    w.kept = (uid) => (load('src/utils/snapshotCache.ts').readSnapshot('fav_' + uid) || []).join('+');
    w.guest = () => JSON.parse(w.disk.get('taki_favorites') || '[]').join('+');
    w.owed = (uid) => (JSON.parse(w.disk.get('taki_favorites_owed') || '{}')[uid] || []).join('+');
    w.see = (uid = 'A') => [w.list.join('+'), w.kept(uid), [...w.rows].filter((r) => r.startsWith(uid + ':')).map((r) => r.slice(2)).join('+'), w.guest(), w.owed(uid)].join('|');
    return w;
};

const savedCases = async (patched = {}) => {
    const got = {}, open = (o) => world({ patched, ...o });
    let w = open({ guest: ['x', 'y'], db: ['A:a'] }); await w.in('A');
    got.merged = w.see() === 'a+x+y|a+x+y|a+x+y||';
    w = open({ db: ['A:a'], snap: ['a'] }); let go = w.hold('early read', true); await w.in('A'); const early = w.list.join() === 'a'; await go();
    got.cut = early && w.see() === 'a|a|a||';                                                          // انقطاعٌ لا يمحوها من الشاشة ولا من الجهاز
    w = open({ snap: ['a'] }); await w.in('A');
    got.last = w.see() === '||||';                                                                     // أزال آخرَ ما فيها من جهازٍ آخر
    w = open({ guest: ['x'], db: ['A:a'] }); w.net = 'merge'; await w.in('A'); const near = w.see() === 'a+x|a+x|a||x'; w.net = 'up'; await w.sync('A');
    got.owed = near && w.see() === 'a+x|a+x|a+x||';
    w = open({ guest: ['x', 'z'] }); w.refuse = 'z'; await w.in('A');
    got.refused = w.see() === 'x|x|x||';                                                               // عرضٌ حُذف: لا يُعاد إرسالُه أبداً
    // وذاكرةُ الجهاز ممتلئة: ما حفظه زائراً يصل حسابَه، ولا يراه من بعده
    w = open({ guest: ['x', 'y'], db: ['A:a'] }); w.full = true; w.net = 'merge'; await w.in('A'); const held = w.list.join('+'); w.net = 'up'; await w.sync('A'); w.full = false;
    got.full = held === 'a+x+y' && [w.list.join('+'), [...w.rows].join(), w.guest(), w.owed('A')].join('|') === 'a+x+y|A:a,A:x,A:y||';
    // دخل والإرسالُ متعذّر، ثمّ خرج ودخل غيرُه على الجهاز نفسه
    w = open({ guest: ['x'] }); w.net = 'down'; await w.in('A'); await w.out(); const door = w.list.length === 0; w.net = 'up'; await w.in('B'); const other = w.see('B') === '||||'; await w.out(); await w.in('A');
    got.his = door && other && w.see() === 'x|x|x||';
    w = open({ guest: ['x'] }); w.net = 'merge'; await w.in('A'); w.net = 'up'; await w.tap('x'); const off = w.list.length === 0; await w.sync('A');
    got.byHand = off && w.see() === '||||';                                                            // أزاله قبل أن يصل: لا يعود
    w = open({ guest: ['x'] }); go = w.hold('early merge'); await w.in('A'); await w.tap('x'); await go(); await w.sync('A');
    got.meanwhile = w.see() === '||||';                                                                // وأزاله وهو في الطريق
    // والإرسالُ الأوّلُ معلّق، وسُئل عن القائمة ثانيةً، ثمّ أزال ما أُرسل، ثمّ ضاع الأوّل: لا يُرسل بعد إزالته
    w = open({ guest: ['x', 'y'] }); go = w.hold('early merge', true); await w.in('A'); await w.sync('A'); const once = w.asked.filter((v) => v === 'merge').length; await w.tap('x'); await go(); await w.sync('A');
    got.twice = once === 1 && w.see() === 'y|y|y||';
    // ودفعةٌ رُفضت فتُرسل واحداً واحداً: ما أزاله أثناءها لا يُرسل
    w = open({ guest: ['z', 'x', 'y'] }); w.refuse = 'z'; go = w.hold('merge'); await w.in('A'); await w.tap('x'); await go();
    got.oneByOne = w.see() === 'y|y|y||' && w.asked.filter((v) => v === 'merge').length === 3;            // الدفعةُ ثمّ z ثمّ y
    // ومن دخل بعده لا ينتظر ما عَلِق لغيره
    w = open({ guest: ['x'] }); go = w.hold('early merge'); await w.in('A'); await w.out(); await w.in('B'); await w.tap('y'); const hers = w.see('B') === 'y|y|y||'; await go();
    got.apart = hers && w.see('B') === 'y|y|y||' && !w.rows.has('B:x');
    w = open(); await w.tap('x'); await w.tap('y'); await w.tap('x');
    got.visitor = w.list.join() === 'y' && w.guest() === 'y' && w.asked.length === 0;
    return got;
};

const raceCases = async (patched = {}) => {
    const got = {}, open = (o) => world({ patched, ...o });
    let w = open({ db: ['A:a'] }); await w.in('A'); let go = w.hold('read'); await w.sync('A'); await w.tap('b'); await w.tap('a'); await go(); const tapped = w.see() === 'b|b|b||'; await w.sync('A');
    got.tapped = tapped && w.see() === 'b|b|b||';
    w.rows.delete('A:b'); w.rows.add('A:c'); await w.sync('A');
    got.later = w.see() === 'c|c|c||';                                                                 // وما أزاله من جهازٍ آخر بعدها: جوابٌ أحدثُ من ضغطته
    w = open({ db: ['A:a'] }); await w.in('A'); go = w.hold('read'); await w.sync('A'); await w.out(); await go();
    got.left = w.list.length === 0 && w.guest() === '';
    w = open({ db: ['A:a', 'B:b'] }); go = w.hold('read'); await w.in('A'); await w.out(); await w.in('B'); await go();
    got.crossed = w.see('B') === 'b|b|b||' && w.kept('A') === '';                                      // جوابُه وصل وغيرُه على الجهاز
    w = open({ db: ['A:a', 'B:b'] }); await w.in('A'); await w.out(); await w.in('B');
    got.next = w.see('B') === 'b|b|b||';
    w = open({ db: ['A:a'] }); await w.in('A'); go = w.hold('read'); await w.sync('A'); w.rows.add('A:b'); await w.sync('A'); await go();
    got.older = w.list.join() === 'a,b';                                                               // جوابُ سؤالٍ أقدمَ وصل أخيراً
    w = open({ db: ['A:a'] }); await w.in('A'); w.net = 'down'; await w.tap('b'); await w.tap('a'); const kept = [...w.list].sort().join() === 'a'; w.net = 'up';
    w.locked = true; await w.tap('a'); const locked = w.list.join() === 'a'; w.locked = false; w.rows.delete('A:a'); await w.tap('a');
    got.refusal = kept && locked && w.list.length === 0;                                               // تعذّر أو رفضته القاعدةُ ⇒ يرجع، وما أُزيل من قبلُ يُزال
    w = open({ db: ['A:a'] }); await w.in('A'); go = w.hold('drop'); await w.tap('a'); await w.out(); w.net = 'dies'; await go();
    got.gone = w.list.length === 0 && w.guest() === '';
    w = open({ db: ['A:a'] }); await w.in('A'); w.saved.change({ eventType: 'INSERT', new: { deal_id: 'c' } }); w.saved.change({ eventType: 'DELETE', old: { deal_id: 'a' } }); w.saved.change({ eventType: 'UPDATE', old: { deal_id: 'c' }, new: { deal_id: 'c' } }); await w.settle();
    got.elsewhere = w.list.join() === 'c' && w.kept('A') === 'c';
    w = open({ db: ['A:a'] }); await w.in('A'); go = w.hold('read'); await w.sync('A'); w.rows.add('A:c'); w.saved.change({ eventType: 'INSERT', new: { deal_id: 'c' } }); await go();
    got.news = w.list.join() === 'a,c';                                                                // خبرٌ وصل والسؤالُ في الطريق
    return got;
};

const pageCases = async (patched = {}) => {
    const got = {}, open = (o) => world({ patched, ...o }), NONE = 'لم تحفظ أي عرض بعد', LOST = 'تعذّر تحميل ما حفظته من عروض';
    let w = open({ db: ['A:a'] }), go = w.hold('read'); await w.in('A'); const during = w.ui.has(NONE); await go();
    got.waits = !during && w.ui.has('بطاقة a');
    w = open({ db: ['A:a'] }); w.net = 'down'; await w.in('A'); const lost = w.ui.has(LOST) && !w.ui.has(NONE); w.net = 'up'; if (w.ui.buttons('🔄 إعادة المحاولة').length) await w.ui.press('🔄 إعادة المحاولة'); await w.settle();
    got.lost = lost && w.ui.has('بطاقة a') && !w.ui.has(LOST);
    // ما حفظه زائراً أمامه، وبقيّةُ قائمته تعذّرت: تُقال، ولا يُعدّ ما على الشاشة كأنه كلُّها
    w = open({ guest: ['x'], db: ['A:a', 'A:b'] }); go = w.hold('early read', true); await w.in('A'); await go(); const some = w.ui.has('بطاقة x') && w.ui.has(LOST) && !w.ui.has('(1)') && w.ui.buttons('🔄 إعادة المحاولة').length === 1;
    if (w.ui.buttons('🔄 إعادة المحاولة').length) await w.ui.press('🔄 إعادة المحاولة'); await w.settle();
    got.some = some && w.ui.has('(3)') && !w.ui.has(LOST);
    w = open({ db: ['A:a', 'A:b'] }); go = w.hold('early read', true); await w.in('A'); await w.tap('x'); await go();
    got.someTapped = w.ui.has('بطاقة x') && w.ui.has(LOST) && !w.ui.has('(1)');
    w = open(); await w.in('A'); const none = w.ui.has(NONE); await w.out();
    got.none = none && w.ui.has(NONE);
    w = open({ db: ['A:a', 'A:b', 'A:c'], status: { b: 'paused', c: 'expired' } }); await w.in('A'); const lines = w.ui.text(), at = lines.indexOf('غير متاحة الآن (2)');
    got.paused = at > lines.indexOf('بطاقة a') && lines.indexOf('بطاقة b') > at && lines.indexOf('بطاقة c') > at;
    return got;
};

(async () => {
    console.log('\n🔖 المفضّلة كما يراها صاحبُها\n');
    const say = async (names, got) => { for (const [k, name] of Object.entries(names)) check(name, got[k] === true, `${k} = ${got[k]}`); };
    await say({
        merged: 'ما حفظه الزائرُ يصير في حسابه حين يدخل', cut: 'وانقطاعُ الإنترنت لا يمحوها من الشاشة ولا من الجهاز', last: 'ومن أزال آخرَ ما فيها تبقى فارغة',
        owed: 'وما تعذّر إرسالُه يبقى أمامه ويُرسل في المرّة التالية', refused: 'وما رفضه الخادم (عرضٌ حُذف) لا يُعاد أبداً', full: 'وذاكرةُ الجهاز ممتلئة: يصل حسابَه ما حفظه زائراً', his: 'ولا يُكتب في حساب من يدخل بعده على الجهاز نفسه',
        byHand: 'وما أزاله بيده قبل أن يصل لا يعود', meanwhile: 'ولا وهو في الطريق', visitor: 'والزائرُ يحفظ على جهازه وحده',
        twice: 'وما حفظه زائراً يُرسل مرّةً واحدةً في الوقت نفسه، ولا بعد أن أزاله', oneByOne: 'ولا حين تُرفض الدفعةُ فتُرسل واحداً واحداً', apart: 'ومن دخل بعده لا ينتظر ما عَلِق لغيره',
    }, await savedCases());
    await say({
        tapped: 'ضغطةٌ والقائمةُ تُقرأ: لا يمحوها الجواب', left: 'ومن خرج والجوابُ في الطريق لا تُرسم مفضّلتُه للزائر', crossed: 'ولا لمن دخل بعده', later: 'وما أُزيل بعدها من جهازٍ آخر يزول', next: 'ومن دخل بعده يرى مفضّلتَه وحدها',
        older: 'وجوابُ سؤالٍ أقدمَ لا يُرسم بعد الأحدث', refusal: 'وما تعذّر حفظُه يرجع وحده، وما أُزيل من جهازٍ آخر يُزال', gone: 'وضغطةٌ رُفضت بعد خروج صاحبها لا تكتب لأحد', elsewhere: 'وما حُفظ أو أُزيل على جهازٍ آخر يصل',
        news: 'ولو وصل خبرُه والسؤالُ في الطريق',
    }, await raceCases());
    await say({ waits: 'الصفحة: قبل الجواب لا يُقال «لم تحفظ أي عرض»', lost: 'وعند تعذّره يُقال «تعذّر» وزرُّ الإعادة يعيده', some: 'وإن تعذّرت بقيّتُها يُقال، ولا يُعدّ ما على الشاشة كأنه كلُّها', someTapped: 'ولو كان ما عليها ضغطةً قبل قليل', none: 'وتُقال لمن لم يحفظ فعلاً', paused: 'وما أوقفه متجرُه أو انتهى تحت «غير متاحة الآن»' }, await pageCases());

    console.log('\n🔨 كسراتٌ متعمَّدة');
    const B = makeBreakOf(check), safe = (run) => async (p) => { try { return await run(p); } catch { return new Proxy({}, { get: () => false }); } };
    const br = (cases) => (name, file, from, to, mustFail, mustPass) => B(name, read(file), from, to, (src) => safe(cases)({ [file]: src }), mustFail, mustPass);
    const s = br(savedCases), r = br(raceCases), p = br(pageCases);
    const list = [
        s('ما تعذّر «لا مفضّلة»', USERS, "console.warn('Failed to fetch remote favorites:', error.message);", 'return [];', ['cut'], ['last', 'merged']),
        s('وما رُفض يُعاد أبداً', USERS, "/^(22|23|42|P0)/.test(error.code || '') ? 'refused' : 'later'", "'later'", ['refused'], ['merged', 'owed']),
        s('والإعادةُ ترسل ما أُزيل', USERS, 'if (owed().includes(id)) done[', 'if (id) done[', ['oneByOne'], ['merged', 'twice']),
        s('وما رُفض يبقى أمامه', HOOK, "if (refused.some(id => mine.includes(id) && now.current.ids.includes(id)))", 'if (false)', ['refused'], ['merged', 'owed']),
        s('نسخةُ الزائر لا تُنسب إلى حسابه', KEPT, 'if (mine.length) { keepOwed(uid, mine); guestFavorites.clear(); if (unsaved) keepOwed(uid, mine); }', '', ['his'], ['cut', 'visitor']),
        s('وذاكرةٌ ممتلئةٌ تضيّعها', KEPT, 'unsaved = null; } catch { unsaved = all; }', '} catch { /* تجاهل */ }', ['full'], ['merged', 'his']),
        s('وتُمحى قبل أن تصل', HOOK, 'guestFavorites.settled(uid, [...kept, ...refused]);', 'guestFavorites.settled(uid, mine);', ['owed', 'his'], ['merged', 'refused']),
        s('وما لم يصل لا يُعرض', HOOK, 'new Set([...ids, ...guestFavorites.owed(uid)])', 'new Set(ids)', ['owed'], ['merged', 'his']),
        s('وما أزاله بيده يُرسل', HOOK, 'if (!on) guestFavorites.settled(uid, [id]);', '', ['byHand'], ['owed', 'merged']),
        s('ولا يُنتظر ما في الطريق', HOOK, 'await trips.current.get(uid);', '', ['meanwhile'], ['byHand', 'merged']),
        s('ويُرسل مرّتين معاً', HOOK, 'if (going || !guestFavorites.owed(uid).length) return going ?? Promise.resolve();', 'if (!guestFavorites.owed(uid).length) return going ?? Promise.resolve();', ['twice'], ['byHand', 'merged']),
        s('ومن بعده ينتظر ما عَلِق له', HOOK, 'await trips.current.get(uid);', 'await Promise.all(trips.current.values());', ['apart'], ['meanwhile', 'merged']),
        r('الجوابُ يمحو الضغطة', HOOK, 'else if (on) all.add(id); else all.delete(id);', '', ['tapped', 'news'], ['next', 'elsewhere']),
        r('والضغطةُ تبقى فوق كلّ جواب', HOOK, 'if (sent && at < mine) heard.current.delete(id);', 'if (false) return;', ['later'], ['tapped']),
        r('والجوابُ يُرسم لمن خرج', HOOK, 'if (now.current.uid !== uid || mine < drawn.current) return true;', 'if (mine < 0) return true;', ['left', 'crossed', 'older'], ['next', 'elsewhere']),
        r('والأقدمُ فوق الأحدث', HOOK, ' || mine < drawn.current) return true;', ') return true;', ['older'], ['crossed', 'left']),
        r('وما رُفض يبقى', HOOK, 'keep(on ? without(id) : withIt(id));                         // رُفضت', '// رُفضت', ['refusal'], ['next', 'elsewhere']),
        r('والرفضُ يُكتب لمن بعده', HOOK, 'if (heard.current.get(id) !== tap) return;', '', ['gone'], ['next', 'elsewhere']),
        r('وحذفُ ما ذهب «رفض»', USERS, 'return !unread && !left?.length;', 'return false;', ['refusal'], ['tapped', 'next']),
        r('ورفضُ القاعدة «تمّ»', USERS, 'return !unread && !left?.length;', 'return true;', ['refusal'], ['tapped', 'next']),
        r('وخبرُ الجهاز الآخر لا يصل', HOOK, 'if (on !== now.current.ids.includes(id)) keep(on ? withIt(id) : without(id));', '', ['elsewhere'], ['next', 'older']),
        p('«لم تحفظ» قبل الجواب', PAGE, " || favoritesState === 'loading'\n", '\n', ['waits'], ['none', 'paused']),
        p('والسؤالُ «جاهزٌ» قبل جوابه', HOOK, "state: kept.length ? 'ready' : 'loading'", "state: 'ready'", ['waits'], ['none', 'paused']),
        p('وعند تعذّره', PAGE, "const unread = favoritesState === 'failed' || entering && late;", 'const unread = false;', ['lost', 'some'], ['none', 'paused']),
        p('وما على الشاشة «كلُّها»', PAGE, "const unread = favoritesState === 'failed' || entering && late;", "const unread = !favorites.length && favoritesState === 'failed';", ['some', 'someTapped'], ['lost', 'none']),
        p('والعددُ عددُ ما وصل', PAGE, 'failed || unread || waiting ? 0 : items.length', 'items.length', ['some', 'someTapped'], ['lost', 'none']),
        p('وزرُّ الإعادة لا يسأل', PAGE, 'else if (unread) retryFavorites(); ', '', ['lost', 'some'], ['none', 'waits']),
        p('والموقوفُ بين المتاح', PAGE, "d.status !== 'active' ? gone", "d.status === 'expired' ? gone", ['paused'], ['none', 'lost']),
    ];
    for (const run of list) await run();
    console.log(`\n${fail ? '❌' : '✅'} ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})();
