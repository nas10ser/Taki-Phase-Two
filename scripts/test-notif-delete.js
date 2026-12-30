#!/usr/bin/env node
/**
 * ما حُذف من الإشعارات يذهب ولا يعود (v17.54)
 * ═════════════════════════════════════════════════
 * الشاشةُ نفسُها (`Notifications.tsx`) فوق خطّافيها ومستودعها، أمام خادمٍ مصغّرٍ يجيب كما يجيب PostgREST:
 * كلٌّ يرى صفوفَه ويحذف صفوفَه، وحذفُ ما لا وجود له «صفرُ صفوفٍ بلا خطأ»، والعددُ في رأس الجواب.
 *
 *   ① واحد: يخرج من القاعدة والشاشة والجرس والنسخة المحفوظة، بطلبٍ واحد، ولا يعود حين تُفتح الصفحة ثانيةً
 *   ② المقروءُ جملةً، والكلُّ جملةً: ما بعد أوّل صفحةٍ معها، وما وصل أثناء السؤال يبقى، وصفوفُ غيره لا تُمسّ
 *   ③ تعذُّرُ الخادم يُقال: لا «لا يوجد ما يُحذف» ولا «لا توجد إشعارات»
 *   ④ قائمةُ التطبيق: جوابٌ قديمٌ لا يعيد محذوفاً، وتعذُّرٌ لا يُفرغها، وألفُ حدثٍ لا يرسمها ألفَ مرّة
 *   ⑤ القاعدة: مدّةُ الإشعار في الهجرة هي ما تقوله صفحةُ الخصوصيّة
 * 🪤 ولكلّ فحصٍ كسرتُه في آخر الملفّ.
 */
/* global setImmediate */
process.exitCode = 1;
const React = require('react');
const { read, makeLoader } = require('./lib/realModules');
const { mountScreen } = require('./lib/liveScreen');
const { makeBreakOf } = require('./lib/breakOf');
const { makeClock } = require('./lib/fakeClock');

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };
const said = (o) => 'سقط: ' + Object.entries(o).filter(([, v]) => v !== true).map(([k]) => k).join(' · ');

const PAGE = 'src/pages/Notifications.tsx', BROWSE = 'src/hooks/useNotifBrowse.ts', LIST = 'src/hooks/useNotifList.ts';
const STATE = 'src/utils/notifState.ts', REPO = 'src/repositories/notificationRepository.ts', TURN = 'src/utils/weeklyTurn.ts';
const APP = 'src/context/AppContext.tsx', MIG = 'supabase/migrations/v17_54_deleted_notifications.sql', LEGAL = 'src/pages/legal/Privacy.tsx', CONTEST = 'src/repositories/contestRepository.ts', TOOLS = 'src/pages/admin/AdminTools.tsx';
const ME = 'me', T0 = Date.parse('2026-12-20T00:00:00Z');
const stamp = (k) => new Date(T0 + k * 60_000).toISOString().replace('Z', '456+00:00');          // كما يكتبها الخادم: بأجزاء المليون

/** أجزاءُ المليون كما تقارنها القاعدة: `Date` يقصّها. */
const us = (t) => Math.floor(Date.parse(t) / 1000) * 1e6 + Number(((/\.(\d{1,6})/.exec(t) || [])[1] || '0').padEnd(6, '0'));
const tick = () => new Promise((r) => { setImmediate(r); });
const row = (k, more = {}) => ({
    id: `n${k}`, user_id: ME, title_ar: `عنوان ${k}.`, title_en: `Title ${k}.`, body_ar: '-', body_en: '-', type: 'system', is_read: false, meta_data: {}, created_at: stamp(k), ...more,
});
/** ١٢٠ إشعاراً لصاحبه (كلُّ ثالثٍ لم يُقرأ)، وثلاثةٌ لغيره. */
const full = () => [
    ...Array.from({ length: 120 }, (_, i) => row(i + 1, { is_read: (i + 1) % 3 !== 0 })),
    ...[1, 2, 3].map((k) => row(500 + k, { user_id: 'other', is_read: true, created_at: stamp(k) })),
];

function world({ rows = [], patched = {}, lang = 'ar', kept } = {}) {
    const w = { db: new Map(rows.map((r) => [r.id, r])), net: 'up', asked: [], alerts: [], confirms: [], yes: true, snap: new Map(), draws: 0, gate: null, me: ME, clock: makeClock(), on: {} };
    if (kept) w.snap.set('notif_' + ME, kept);
    const reply = async (what, body) => {
        w.asked.push(what); const down = w.net !== 'up';
        if (w.held?.what === what && w.held.asking) { const { gate } = w.held; w.held = null; await gate; }      // `asking`: السؤالُ نفسُه تأخّر، فجوابُه ممّا بعده
        const out = down ? { data: null, count: null, error: { message: 'offline' } } : body();   // يُحسب لحظةَ وصوله إلى الخادم، ويصل متى شاءت الشبكة
        const held = w.held?.what === what && w.held; if (held) { w.held = null; await held.gate; } else if (w.gate) await w.gate; else await tick();     // `held`: طلبٌ بعينه
        return out;
    };
    const mine = () => [...w.db.values()].filter((r) => r.user_id === w.me);
    const table = (verb, opts = {}) => {
        const tests = []; let returns = verb === 'GET', one = false;
        const q = {
            eq(c, v) { tests.push((r) => r[c] === v); return q; }, lte(c, v) { if (c !== 'created_at') throw new Error(c); tests.push((r) => us(r[c]) <= us(v)); return q; },
            select() { returns = true; return q; }, maybeSingle() { one = true; return q; },
            then: (ok, no) => reply(verb, () => {
                const hit = mine().filter((r) => tests.every((t) => t(r)) && !(verb === 'DELETE' && r.locked));
                if (verb === 'DELETE') hit.forEach((r) => w.db.delete(r.id));
                if (verb === 'PATCH') hit.forEach((r) => Object.assign(r, opts));
                const data = returns ? hit.map((r) => ({ ...r })) : null;
                return { data: one ? data[0] ?? null : data, count: opts.count === 'exact' ? hit.length : null, error: null };
            }).then(ok, no),
        };
        return q;
    };
    const supabase = {
        from: (t) => { if (t !== 'notifications') throw new Error(`جدولٌ غيرُ متوقَّع: ${t}`); return { select: () => table('GET'), delete: (o) => table('DELETE', o), update: (o) => table('PATCH', o) }; },
        rpc: (fn, p) => {
            if (fn !== 'browse_notifications') throw new Error(`دالّةٌ غيرُ متوقَّعة: ${fn}`);
            return reply('BROWSE', () => {
                const all = mine().sort((a, b) => (a.created_at < b.created_at ? 1 : -1)), hit = all.filter((r) => !p.p_q || r.title_ar.includes(p.p_q));
                const from = p.p_cursor_at ? hit.filter((r) => r.created_at < p.p_cursor_at) : hit, page = from.slice(0, p.p_limit).map((r) => ({ ...r }));
                return { data: { ok: true, rows: page, has_more: from.length > page.length, total: all.length, unread_total: all.filter((r) => !r.is_read).length, matched: hit.length }, error: null };
            });
        },
    };
    const quiet = () => null;
    const load = makeLoader({ patched, globals: { setTimeout: w.clock.set, clearTimeout: w.clock.clear, window: { addEventListener: (k, f) => { (w.on[k] ||= new Set()).add(f); }, removeEventListener: (k, f) => { w.on[k]?.delete(f); } } }, stubs: {
        'react-router-dom': { useHistory: () => ({ push() {}, replace() {} }), useLocation: () => ({ search: '' }) },
        'services/supabaseClient': { supabase }, 'context/AppContext': { useApp: () => w.app }, 'hooks/useOpenNotification': { useOpenNotification: () => false },
        'utils/snapshotCache': { readSnapshot: (k) => w.snap.get(k) ?? null, writeSnapshot: (k, v) => { w.snap.set(k, v); }, clearSnapshots: () => w.snap.clear() },
        'components/Navbar': quiet, 'components/BottomNav': quiet, 'components/PushOptIn': quiet,
        'components/SearchInput': (p) => React.createElement('input', { placeholder: 'بحث', value: p.value, onChange: (e) => p.onChange(e.target.value) }),
    } });
    // التطبيقُ حول الصفحة: القائمةُ تبقى فيه حين تُغلق الصفحةُ وتُفتح، والجرسُ يقرأ كما يقرأ الشريطُ السفليّ.
    const App = () => {
        const { rows: list, unread, acts } = load(LIST).useNotifList();
        const [open, setOpen] = React.useState(true);
        w.draws++;
        Object.assign(w, { acts, list, setOpen, bell: Math.max(unread, list.filter((n) => !n.isRead && n.userId === w.me).length) });
        w.app = {
            notifications: list, notifUnread: unread, notifList: acts, markNotifRead: acts.markRead, markAllNotifsRead: () => acts.markAllRead(w.me), language: lang, user: { id: w.me }, loading: false, isAuthReady: true,
            customConfirm: async (t) => { w.confirms.push(t); if (w.during) w.during(); return w.yes; }, customAlert: async (t) => { w.alerts.push(t); },
        };
        return open ? React.createElement(load(PAGE).default) : React.createElement('i', null, 'صفحةٌ أخرى');
    };
    w.boot = () => { w.ui = mountScreen(App); return w; };
    w.start = async () => { w.boot(); await w.acts.load(ME); await w.ui.settle(); return w; };
    w.reopen = async () => { w.setOpen(false); await w.ui.settle(); w.setOpen(true); await w.ui.settle(); };
    /** زرّا سطر الإشعار: فتحُه وحذفُه. */
    const line = (k) => {
        const title = lang === 'ar' ? `عنوان ${k}.` : `Title ${k}.`;
        const found = w.ui.all((h) => h.type === 'div' && h.kids.length === 2 && h.kids.every((x) => x.type === 'button') && w.ui.words(h.kids[0]).split(' -')[0].trim() === title);
        if (found.length !== 1) throw new Error(`${title} وُجد ${found.length}`);
        return found[0].kids;
    };
    w.trash = async (k) => { w.ui.tap(line(k)[1]); await w.ui.settle(); };
    w.open = async (k) => { w.ui.tap(line(k)[0]); await w.ui.settle(); };
    w.wait = async (ms) => { await w.clock.run(ms); await w.ui.settle(); };
    w.fire = async (k) => { [...(w.on[k] || [])].forEach((f) => f()); await w.ui.settle(); };
    /** وصل إشعارٌ: في القاعدة، وفي قائمة التطبيق من القناة اللحظيّة. */
    w.push = async (k, more = {}) => {
        const n = row(k, { user_id: w.me, ...more }); w.db.set(n.id, n);
        w.acts.add({ id: n.id, userId: w.me, title: { ar: n.title_ar, en: n.title_en }, body: { ar: '-', en: '-' }, type: 'system', isRead: n.is_read, createdAt: Date.parse(n.created_at) });
        await w.ui.settle();
    };
    /** ما يقوله رأسُ الصفحة: العددُ بجانب العنوان، ورقمُ «قراءة الكل» (صفرٌ: لا زرّ)، وهل يُعرض الحذف. */
    w.head = () => { const l = w.ui.lines(), num = (x) => Number((String(x || '').match(/\d+/) || [-1])[0]); return [num(l.find((x) => x.includes('📬'))), Math.max(0, num(l.find((x) => x.includes('قراءة الكل')))), w.ui.buttons('حذف الكل').length].join(); };
    w.shown = () => w.ui.lines().filter((l) => /^(عنوان|Title) /.test(l)).length;
    /** ضغطةٌ على زرٍّ إن كان على الشاشة: كسرةٌ قد تُخفيه، وذلك فشلُ حالتها لا توقّفُ الباقي. */
    w.hit = async (label) => (w.ui.buttons(label).length === 1 ? w.ui.press(label) : false);
    w.sees = (k) => w.ui.lines().some((l) => l.trim() === (lang === 'ar' ? `عنوان ${k}.` : `Title ${k}.`));
    w.keptIds = () => (w.snap.get('notif_' + ME) || []).map((n) => n.id);
    w.mine = () => mine().length;
    return w;
}
const late = () => { let open; const gate = new Promise((r) => { open = r; }); return { gate, open }; };

// ══ ① واحد ═══════════════════════════════════════════════════════
async function oneCases(patched = {}) {
    const out = {};
    let w = await world({ rows: full(), patched }).start();
    const bell = w.bell; w.asked = [];
    await w.trash(120);                                     // ١٢٠ لم يُقرأ
    out.gone = !w.db.has('n120') && !w.sees(120) && w.bell === bell - 1 && !w.alerts.length;
    out.oneRequest = w.asked.join() === 'DELETE';
    out.kept = !w.keptIds().includes('n120') && w.keptIds().length === 99;
    await w.reopen();
    out.reopen = !w.sees(120) && w.sees(119) && w.bell === bell - 1;
    w.acts.change({ eventType: 'DELETE', old: { id: 'n120' } }); await w.ui.settle();
    out.echo = w.bell === bell - 1;                          // الحدثُ بعد الجواب
    w = await world({ rows: full(), patched }).start();
    const g = late(); w.gate = g.gate;
    const press = w.trash(120); await tick();
    w.acts.change({ eventType: 'DELETE', old: { id: 'n120' } }); g.open(); w.gate = null; await press; await w.ui.settle();
    out.eventFirst = w.bell === bell - 1 && !w.sees(120);    // والحدثُ قبل الجواب
    w = await world({ rows: full(), patched }).start();
    await w.trash(119);
    out.readOne = !w.db.has('n119') && w.bell === bell;      // ما قُرئ لا ينقص الجرس
    w = await world({ rows: full(), patched }).start(); w.db.delete('n119');
    await w.trash(119);
    out.already = !w.sees(119) && !w.alerts.length;          // حُذف من جهازٍ آخر: المطلوبُ وقع
    w = await world({ rows: [row(1, { locked: true }), row(2)], patched }).start();
    await w.trash(1);
    out.refused = w.sees(1) && w.db.has('n1') && w.alerts.length === 1 && w.bell === 2;
    w = await world({ rows: full(), patched }).start(); w.net = 'down';
    await w.trash(120);
    out.offline = w.sees(120) && w.bell === bell && w.alerts.join().includes('تعذّر حذف الإشعار');
    return out;
}

// ══ ② جملةً ══════════════════════════════════════════════════════
async function manyCases(patched = {}, lang = 'ar') {
    const out = {}, L = lang === 'ar' ? { read: 'حذف المقروء', all: 'حذف الكل' } : { read: 'Delete read', all: 'Delete all' };
    const said1 = (w) => w.alerts.join(' | ');
    let w = await world({ rows: full(), patched, lang }).start();
    w.asked = []; await w.hit(L.read);
    out.read = w.mine() === 40 && [...w.db.values()].every((r) => r.user_id !== ME || !r.is_read) && w.bell === 40 && said1(w).includes(lang === 'ar' ? 'حُذف 80 إشعاراً' : 'Deleted 80 notifications');
    out.readOnce = w.asked.filter((a) => a === 'DELETE').length === 1 && !w.asked.includes('PATCH');
    out.readList = w.list.length === 40 && w.list.every((n) => !n.isRead) && w.keptIds().length === 40;
    await w.hit(L.read);
    out.readNone = w.alerts[1] === (lang === 'ar' ? 'لا يوجد إشعارٌ مقروء ليُحذف.' : 'There is nothing read to delete.');

    w = await world({ rows: full(), patched, lang }).start();
    w.asked = []; w.during = () => { w.during = null; w.db.set('n900', row(900)); };
    await w.hit(L.all);
    out.asks = w.confirms.length === 1 && w.confirms[0].includes('(120)') && w.confirms[0].includes('(40)');
    out.all = w.mine() === 1 && w.asked.filter((a) => a === 'DELETE').length === 1 && !w.asked.includes('PATCH') && said1(w).includes(lang === 'ar' ? 'حُذف 120 إشعاراً' : 'Deleted 120 notifications');
    out.arrivedStays = w.db.has('n900') && w.sees(900) && w.bell === 1 && w.keptIds().join() === 'n900';
    out.others = [...w.db.values()].filter((r) => r.user_id === 'other').length === 3;
    await w.reopen();
    out.allReopen = w.sees(900) && !w.sees(120) && !w.sees(1);

    w = await world({ rows: full(), patched, lang }).start(); w.yes = false;
    await w.hit(L.all); await w.hit(L.read);
    out.no = w.mine() === 120 && !w.alerts.length && w.confirms.length === 2;
    w = await world({ rows: [row(1, { is_read: true })], patched, lang }).start();
    await w.hit(L.all);
    out.single = w.mine() === 0 && !w.confirms[0].includes('(0)') && said1(w).includes(lang === 'ar' ? 'حُذف إشعار واحد' : 'Deleted one notification') && w.ui.has(lang === 'ar' ? 'لا توجد إشعارات حالياً' : 'No notifications yet');
    w = await world({ rows: full(), patched, lang }).start();
    w.ui.type(w.ui.input('بحث'), 'عنوان 7'); await w.ui.settle();
    out.search = w.ui.buttons(L.read).length === 1 && w.ui.buttons(L.all).length === 0;
    // ساعةُ الجوّال متأخّرة: إشعارٌ كتبه المتصفّح بوقته لا بوقت الخادم
    w = await world({ rows: [row(5), row(6)], patched, lang }).start();
    w.db.set('own', row(-3000, { id: 'own', title_ar: 'عنوان own.' })); w.acts.add({ id: 'own', userId: ME, title: { ar: 'عنوان own.', en: 'Title own.' }, body: { ar: '-', en: '-' }, type: 'marketing', isRead: false, createdAt: T0 - 3000 * 60_000 });
    await w.ui.settle(); await w.hit(L.all);
    out.slowClock = w.mine() === 0 && w.bell === 0 && !w.sees('own');
    out.words = lang === 'ar' || !/[\u0600-\u06FF]/.test([...w.alerts, ...w.confirms].join());
    return out;
}

// ══ ③ تعذُّرُ الخادم ═══════════════════════════════════════════════
async function downCases(patched = {}) {
    const out = {};
    let w = await world({ rows: full(), patched }).start(); w.net = 'down';
    await w.hit('حذف المقروء'); await w.hit('حذف الكل');
    out.bulk = w.mine() === 120 && w.alerts.length === 2 && w.alerts.every((a) => a.includes('تعذّر الحذف')) && w.sees(120) && w.bell === 40;
    w = world({ rows: full(), patched }); w.net = 'down'; await w.start();
    out.page = w.ui.has('تعذّر تحميل إشعاراتك') && !w.ui.has('لا توجد إشعارات') && !w.ui.has('جارٍ تحميل');
    w.net = 'up'; await w.hit('إعادة المحاولة');
    out.retry = w.sees(120) && !w.ui.has('تعذّر تحميل');
    w = await world({ rows: Array.from({ length: 260 }, (_, i) => row(i + 1)), patched }).start();
    await w.hit('عرض المزيد'); w.net = 'down';                                              // ٢٠٠ على الشاشة، وقائمةُ التطبيق مئةٌ وحدها
    await w.hit('عرض المزيد');
    out.more = w.ui.has('تعذّر تحميل إشعاراتك') && w.sees(260) && w.sees(61);
    w.net = 'up'; await w.hit('عرض المزيد');
    out.moreAgain = w.sees(1) && w.sees(61) && !w.ui.has('تعذّر تحميل');
    w = await world({ rows: [], patched }).start();
    out.empty = w.ui.has('لا توجد إشعارات حالياً') && !w.ui.has('تعذّر') && w.ui.buttons('حذف الكل').length === 0;
    return out;
}

// ══ ④ قائمةُ التطبيق ══════════════════════════════════════════════
async function listCases(patched = {}) {
    const out = {};
    let w = await world({ rows: full(), patched }).start();
    w.net = 'down'; await w.acts.load(ME); await w.ui.settle();
    out.keeps = w.list.length === 100 && w.bell === 40 && w.keptIds().length === 100;
    w = await world({ rows: full(), patched }).start();
    let g = late(); w.gate = g.gate; const slow = w.acts.load(ME); w.gate = null;       // سُئل قبل الحذف ووصل بعده
    await w.trash(120); g.open(); await slow; await w.ui.settle();
    out.lateList = !w.list.some((n) => n.id === 'n120') && w.bell === 39 && !w.sees(120);
    w = await world({ rows: full(), patched }).start();
    g = late(); w.gate = g.gate; const after = w.acts.load(ME); w.gate = null;
    w.acts.clear(); g.open(); await after; await w.ui.settle();
    out.leftAccount = w.list.length === 0 && w.bell === 0;                             // خرج صاحبُه قبل أن يصل الجواب
    w = await world({ rows: full(), patched }).start(); let drawn = w.draws;
    for (let k = 1000; k < 2200; k++) w.acts.change({ eventType: 'DELETE', old: { id: 'n' + k } });
    await w.ui.settle();
    out.quiet = w.draws === drawn && w.list.length === 100;
    const see = (c) => { w.acts.change(c); return w.ui.settle(); };
    await see({ eventType: 'UPDATE', new: { id: 'n120', is_read: true } }); const once = w.bell; await see({ eventType: 'UPDATE', new: { id: 'n120', is_read: true } });
    out.readThere = once === 39 && w.bell === 39 && w.list.find((n) => n.id === 'n120').isRead === true;
    await see({ eventType: 'DELETE', old: { id: 'n117' } }); await see({ eventType: 'DELETE', old: { id: 'n116' } });
    out.goneThere = w.bell === 38 && w.list.length === 98 && !w.keptIds().includes('n117');
    w.acts.add({ ...w.list[0], id: 'new1', isRead: false }); w.acts.add({ ...w.list[0], id: 'new1', isRead: false }); await w.ui.settle();
    out.arrives = w.bell === 39 && w.list[0].id === 'new1' && w.list.length === 99;
    w.acts.markRead('new1'); w.acts.markRead('new1'); await w.ui.settle();
    out.readHere = w.bell === 38;
    w.acts.markAllRead(ME); await w.ui.settle();
    out.allRead = w.bell === 0 && w.list.every((n) => n.isRead) && [...w.db.values()].every((r) => r.is_read);
    w = world({ patched, kept: [{ id: 'k1', userId: ME, isRead: false, title: { ar: 'محفوظ', en: 'Kept' }, body: { ar: '-', en: '-' }, type: 'system', createdAt: 1 }] }); w.net = 'down';
    w.boot(); w.acts.restore(ME); await w.ui.settle();
    out.fromDevice = w.list.length === 1 && w.bell === 1 && w.ui.has('محفوظ');         // ما حُفظ يُرسم قبل جواب الخادم
    return out;
}

// ══ ⑥ ما يتغيّر والصفحةُ مفتوحة ══════════════════════════════════════
async function openCases(patched = {}) {
    const out = {}, unread = (n) => Array.from({ length: n }, (_, i) => row(i + 1));
    let w = await world({ rows: full(), patched }).start(); await w.hit('عرض المزيد');
    w.asked = []; for (const r of [...w.db.values()].filter((x) => x.user_id === ME)) { w.db.delete(r.id); w.acts.change({ eventType: 'DELETE', old: { id: r.id } }); }
    await w.ui.settle(); await w.wait(5000);
    out.elsewhere = w.shown() === 0 && w.bell === 0 && w.head() === '0,0,0' && w.asked.length <= 3;   // حُذف كلُّه من جهازٍ آخر
    w = await world({ rows: full(), patched }).start(); await w.hit('عرض المزيد'); await w.hit('عرض المزيد'); const all = w.shown();
    for (const k of [1, 2, 4, 5, 7]) { w.db.delete('n' + k); w.acts.change({ eventType: 'DELETE', old: { id: 'n' + k } }); }      // مقروءةٌ كلُّها: عددُ ما لم يُقرأ لا يفضحها
    await w.ui.settle(); await w.wait(5000);
    out.elsewhereOld = all === 120 && !w.sees(4) && w.head().startsWith('115,');                      // ومنه ما هو أقدمُ من المئة
    w = await world({ rows: [row(1, { is_read: true }), row(2)], patched }).start(); await w.push(900); const three = w.head(); await w.trash(900);
    const two = three === '3,2,1' && w.head() === '2,1,1';
    w = await world({ rows: full(), patched }).start(); await w.hit('حذف الكل'); await w.push(900); await w.push(901); await w.push(902);
    out.counted = w.shown() === 3 && w.head() === '3,3,1' && w.bell === 3;
    await w.trash(902);
    out.countedGone = two && w.shown() === 2 && w.head() === '2,2,1' && w.bell === 2;
    await w.hit('حذف الكل');
    out.againAll = w.mine() === 0 && w.shown() === 0 && w.head() === '0,0,0';
    w = await world({ rows: full(), patched }).start(); w.net = 'down'; await w.hit('قراءة الكل'); w.net = 'up'; await w.hit('حذف المقروء');
    out.lostRead = w.mine() === 40 && w.shown() === 40 && w.bell === 40 && w.head() === '40,40,1';     // قراءةٌ لم تصل: ما لم يُحذف لا يختفي
    w = await world({ rows: full(), patched }).start(); const g = late(); let opened = false;
    w.gate = null; const real = w.acts.dropMany; w.acts.dropMany = (...a) => { w.gate = g.gate; const p = real(...a); return p; };
    const press = w.hit('حذف المقروء'); for (let i = 0; i < 40; i++) await tick(); await w.push(900); w.gate = null; g.open(); opened = true; await press; await w.ui.settle();
    out.during = opened && w.sees(900) && w.bell === 41 && w.keptIds().includes('n900');              // طلبٌ وصل والقائمةُ تُقرأ من جديد
    w = world({ rows: full(), patched }).boot(); await w.acts.load(ME, () => false); await w.ui.settle();
    out.notHis = w.list.length === 0 && w.bell === 0;
    w = await world({ rows: [...full(), ...[1, 2, 3].map((k) => row(700 + k, { user_id: 'second' }))], patched }).start(); w.snap.set('notif_' + ME, w.list);
    w.me = 'second'; w.acts.clear(); await w.acts.load('second'); await w.ui.settle(); await w.acts.dropMany(ME, () => true, true); await w.ui.settle();
    out.switched = w.list.length === 3 && w.bell === 3 && w.keptIds().length === 0;                    // تبدّل الحسابُ والحذفُ في الطريق
    w = await world({ rows: full(), patched }).start(); const many = w.acts.dropMany; w.acts.dropMany = (...a) => { w.net = 'down'; return many(...a); };
    await w.hit('حذف الكل');
    out.netDies = w.mine() === 0 && w.shown() === 0 && w.bell === 0 && w.head().endsWith(',0,0');
    w = await world({ rows: unread(160), patched }).start(); await w.hit('عرض المزيد'); await w.hit('قراءة الكل');
    out.allSeen = w.bell === 0 && w.head() === '160,0,1' && [...w.db.values()].every((x) => x.is_read);
    w = await world({ rows: Array.from({ length: 160 }, (_, i) => row(i + 1, { is_read: i > 9 })), patched }).start(); for (let i = 0; i < 3; i++) await w.hit('عرض المزيد');
    await w.open(5); await w.wait(2000);
    out.oldOpened = w.db.get('n5').is_read && w.bell === 9 && w.head() === '160,9,1';                  // أقدمُ من المئة
    w = await world({ rows: full(), patched }).start(); w.ui.type(w.ui.input('بحث'), 'عنوان 3'); await w.wait(1000); const asked = w.ui.lines().find((l) => / من 120/.test(l)); await w.push(900);
    out.search = !!asked && w.ui.lines().some((l) => / من 120/.test(l)) && !w.sees(900);
    return out;
}

// ══ ⑦ الصفحةُ وقائمةُ التطبيق لا تختلفان (بلاغُ المراجعة قبل النشر) ═════════
async function samePage(patched = {}) {
    const out = {}, many = (n, more) => Array.from({ length: n }, (_, i) => row(i + 1, more)), button = (w) => w.ui.buttons('عرض المزيد').length;
    // كانت أربعين تُدمج بمئة القائمة: ضغطةٌ لا تضيف شيئاً، وزرٌّ يبقى وكلُّ ما في الصندوق على الشاشة
    out.first = true;
    for (const n of [60, 100, 101]) { const w = await world({ rows: many(n), patched }).start(); out.first = out.first && w.shown() === Math.min(n, 100) && button(w) === (n > 100 ? 1 : 0); }
    let w = await world({ rows: many(250), patched }).start(); const steps = [w.shown()];
    for (let i = 0; i < 2; i++) { await w.hit('عرض المزيد'); steps.push(w.shown()); }
    out.adds = steps.join() === '100,200,250' && button(w) === 0;
    w = await world({ rows: many(250), patched }).start(); await w.push(900); await w.hit('عرض المزيد');
    out.cameThenMore = w.head() === '251,251,1' && w.bell === 251;                                   // وصل واحدٌ ثمّ ضُغط: يُعدّ مرّةً
    // قُرئت كلُّها على جهازٍ آخر
    w = await world({ rows: many(250), patched }).start(); await w.hit('عرض المزيد'); w.asked = [];
    for (const r of w.db.values()) { r.is_read = true; w.acts.change({ eventType: 'UPDATE', new: { id: r.id, is_read: true } }); }
    await w.ui.settle(); await w.wait(5000);
    out.readElsewhere = w.bell === 0 && w.head() === '250,0,1' && w.asked.length <= 3;
    // الجوّالُ نائمٌ والصفحةُ مفتوحة: حُذف على جهازٍ آخر ولم يصل خبر، ثمّ عاد فقُرئت القائمةُ وحدها
    const slept = async (n, gone) => {
        const x = await world({ rows: many(n, { is_read: true }), patched }).start();
        gone.forEach((k) => x.db.delete('n' + k)); x.asked = []; await x.acts.load(ME); await x.ui.settle(); await x.wait(5000); return x;
    };
    w = await slept(10, [1, 2, 3, 4]); const some = [w.shown(), w.head(), w.bell].join('|') === '6|6,0,1|0' && w.asked.length === 2;
    w = await slept(10, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); const none = [w.shown(), w.head(), w.bell].join('|') === '0|0,0,0|0';
    w = await slept(250, [200, 249]); const inside = [w.shown(), w.head(), w.sees(200)].join('|') === '100|248,0,1|false';
    out.asleep = some && none && inside;
    // ومن حمّل المزيد ثمّ حذف بيده لا تعود صفحتُه إلى أوّلها
    w = await world({ rows: many(250), patched }).start(); await w.hit('عرض المزيد'); w.asked = []; for (const k of [250, 100]) if (w.sees(k)) await w.trash(k); await w.wait(5000);
    out.stays = w.shown() === 198 && w.head() === '248,248,1' && !w.asked.includes('BROWSE');
    // حُذف ما على الشاشة واحداً واحداً وبقي غيرُه
    const small = { ...patched, [BROWSE]: (patched[BROWSE] ?? read(BROWSE)).replace('const PAGE = 100;', 'const PAGE = 3;') };
    w = await world({ rows: many(8), patched: small }).start(); w.ui.type(w.ui.input('بحث'), 'عنوان'); await w.wait(1000); const had = w.shown();
    for (const k of [8, 7, 6]) await w.trash(k); await w.ui.settle(); await w.wait(1000);
    out.oneByOne = had === 3 && w.shown() === 3 && w.sees(5) && !w.ui.has('لا يوجد إشعار');
    // سؤالان في الطريق: الأوّلُ بطيءٌ ونجح، والثاني تعذّر
    w = world({ rows: many(10), patched }).boot(); const g = late(); w.gate = g.gate; const slow = w.acts.load(ME); w.gate = null; w.net = 'down'; await w.acts.load(ME); g.open(); await slow; await w.ui.settle();
    const kept = w.bell === 10 && w.list.length === 10; w.net = 'up';
    const h = late(); w.gate = h.gate; const old = w.acts.load(ME); w.gate = null; w.db.delete('n1'); await w.acts.load(ME); h.open(); await old; await w.ui.settle();
    out.twoAsks = kept && w.bell === 9 && w.list.length === 9;                                       // وجوابُ الأقدم بعد الأحدث لا يُرسم
    return out;
}

// ══ ⑧ قبل أوّل جوابٍ وبعد الانقطاع (المراجعةُ الثالثة قبل النشر) ═════════════
async function edgeCases(patched = {}) {
    const out = {}, many = (n, more = () => ({})) => Array.from({ length: n }, (_, i) => row(i + 1, more(i)));
    const foot = (w) => w.ui.lines().some((l) => l.includes('هذه كل إشعاراتك')), count = (w) => Number(w.head().split(',')[0]);     // -1: لا عددَ بجانب العنوان
    const device = (src) => src.slice(-100).reverse().map((x) => ({ id: x.id, userId: ME, isRead: x.is_read, title: { ar: x.title_ar, en: x.title_en }, body: { ar: '-', en: '-' }, type: 'system', createdAt: Date.parse(x.created_at) }));
    const opened = async (n, net) => { const x = world({ rows: many(n), patched, kept: device(many(n)) }), g = late(); x.net = net; if (net === 'up') x.gate = g.gate; x.boot(); x.gate = null; x.acts.restore(ME); await x.ui.settle(); return [x, g]; };
    let [w, g] = await opened(250, 'up'); const early = [w.shown(), count(w), foot(w)].join();
    g.open(); await w.ui.settle();
    out.waits = early === '100,-1,false' && count(w) === 250 && !foot(w);
    [w] = await opened(250, 'down'); await w.wait(5000); const off = [w.shown(), count(w), foot(w), w.ui.has('تعذّر تحميل')].join();
    w.net = 'up'; await w.fire('online');
    out.online = off === '100,-1,false,true' && !w.ui.has('تعذّر تحميل') && count(w) === 250;
    // وتعذّر «عرض المزيد» ثمّ عاد الإنترنت: ما حمّله يبقى
    w = await world({ rows: many(350), patched }).start(); await w.hit('عرض المزيد'); const had = w.shown(); w.net = 'down'; await w.hit('عرض المزيد'); w.net = 'up'; await w.fire('online'); await w.wait(50);
    out.keepsDepth = had === 200 && w.shown() === 200 && !w.ui.has('تعذّر تحميل');
    // والعددُ حول البحث: عددُ البحث لبحثه وحده، وما في الصندوق لا يُعدّ مرّتين
    const title = (x) => (x.ui.text().match(/الإشعارات\s*(\d+(?: من \d+)?)/) || [])[1] ?? '-', find = async (x, q) => { x.ui.type(x.ui.input('بحث'), q); await x.wait(1000); };
    w = await world({ rows: many(120), patched }).start(); g = late(); w.gate = g.gate; await find(w, 'عنوان 11'); const line = [title(w)]; g.open(); w.gate = null; await w.wait(50); line.push(title(w)); w.net = 'down'; await find(w, 'عنوان 7'); line.push(title(w));
    out.heads = line.join() === '120,11 من 120,120';
    w = world({ rows: many(3), patched }); w.net = 'down'; await w.start(); w.net = 'up'; await w.acts.load(ME); await find(w, 'عنوان 1'); const found1 = title(w); w.net = 'down'; await find(w, ''); const clear = title(w); w.net = 'up'; await w.fire('online'); await w.wait(50);
    out.cleared = [found1, clear, title(w)].join() === '1 من 3,3,3';
    const fifth = (i) => ({ is_read: i % 5 === 0 }), tail = (x) => [title(x), x.shown(), foot(x), /null|undefined/.test(x.ui.text())].join();
    w = await world({ rows: many(250), patched }).start(); await find(w, 'عنوان 24'); g = late(); w.gate = g.gate; await find(w, ''); const way = [foot(w), w.ui.has('عرض المزيد — ظهر')].join(); g.open(); w.gate = null; await w.wait(50);
    out.wayBack = way === 'false,false' && tail(w) === '250,100,false,false';
    // وحذفٌ في الطريق حين يُفتح البحثُ أو يُغلق: يُسأل بعده عمّا على الشاشة الآن
    const during = async (first, then) => { const x = await world({ rows: many(250, fifth), patched }).start(); await find(x, first); const h = late(); x.held = { what: 'DELETE', gate: h.gate }; const press = x.hit('حذف المقروء'); await x.ui.settle(); await find(x, then); h.open(); await press; await x.wait(50); const soon = tail(x); await x.wait(5000); return [soon, tail(x), x.mine()].join('|'); };
    out.closed = await during('عنوان 24', '') === '200,100,false,false|200,100,false,false|200';
    out.typedThen = await during('', 'عنوان 13') === '9 من 200,9,false,false|9 من 200,9,false,false|200';
    w = await world({ rows: many(250, fifth), patched }).start(); await find(w, 'عنوان 24'); const drop = w.acts.dropMany; w.acts.dropMany = (...a) => { w.net = 'down'; return drop(...a); }; await w.hit('حذف المقروء'); await w.wait(3000);
    out.unsure = /^\d+$/.test(title(w));                                                              // تعذّر السؤالُ بعد الحذف: لا «0 من …»
    [w, g] = await opened(60, 'up'); await w.trash(60); g.open(); await w.ui.settle();
    const own = w.shown() === 59 && count(w) === 59 && w.mine() === 59;
    [w, g] = await opened(60, 'up'); w.db.delete('n60'); w.acts.change({ eventType: 'DELETE', old: { id: 'n60' } }); g.open(); await w.ui.settle();       // ومن جهازٍ آخر
    out.flight = own && w.shown() === 59 && count(w) === 59;
    // سُئل عن العدد أثناء الحذف: بعده على الخادم وقبل جوابه، أو قبله وتأخّر السؤالُ في الطريق. وحذفُ واحدٍ بضغطتين
    const counted = [];
    w = await world({ rows: many(60), patched }).start(); g = late(); w.held = { what: 'DELETE', gate: g.gate }; await w.trash(60); w.db.delete('n59'); w.acts.change({ eventType: 'DELETE', old: { id: 'n59' } }); await w.wait(1500); g.open(); await w.wait(50); counted.push(count(w), w.shown());
    w = await world({ rows: many(60), patched }).start(); g = late(); w.db.delete('n59'); w.acts.change({ eventType: 'DELETE', old: { id: 'n59' } }); w.held = { what: 'BROWSE', gate: g.gate, asking: true }; await w.wait(1500); const h2 = late(); w.gate = h2.gate; await w.trash(60); w.gate = null; g.open(); await w.wait(50); h2.open(); await w.wait(50); counted.push(count(w), w.shown());
    w = await world({ rows: many(60), patched }).start(); g = late(); w.held = { what: 'DELETE', gate: g.gate }; await w.trash(60); await w.trash(59); await w.trash(60); g.open(); await w.wait(50); counted.push(count(w), w.shown());
    out.recount = counted.join() === '58,58,58,58,58,58';
    // وخبرُ حذفه بالبثّ وصل قبل جوابه
    w = await world({ rows: many(60), patched }).start(); g = late(); w.held = { what: 'DELETE', gate: g.gate }; await w.trash(60); w.db.delete('n60'); w.acts.change({ eventType: 'DELETE', old: { id: 'n60' } }); await w.wait(100); g.open(); await w.wait(50); const soonest = [count(w), w.shown()]; await w.wait(5000);
    out.toldFirst = [...soonest, count(w), w.shown()].join() === '59,59,59,59';
    w = await world({ rows: many(320), patched }).start(); for (let i = 0; i < 2; i++) await w.hit('عرض المزيد'); const deep = w.shown();
    w.db.delete('n310'); w.acts.change({ eventType: 'DELETE', old: { id: 'n310' } }); await w.ui.settle(); await w.wait(5000);
    out.deep = deep === 300 && w.shown() === 300 && count(w) === 319 && !w.sees(310);
    w = await world({ rows: many(260, (i) => ({ is_read: i % 2 === 0 })), patched }).start(); for (let i = 0; i < 2; i++) await w.hit('عرض المزيد');
    for (const k of ['n2', 'n10']) w.db.get(k).is_read = true;
    for (const k of [900, 901]) w.db.set('n' + k, row(k));
    await w.acts.load(ME); await w.ui.settle(); await w.wait(5000);
    out.covered = w.bell === 130 && w.head() === '262,130,1';                                        // قُرئ قديمان ووصل جديدان والجوّالُ نائم
    w = await world({ rows: many(130), patched }).start(); await w.hit('عرض المزيد'); const whole = foot(w); w.ui.type(w.ui.input('بحث'), 'عنوان 13'); await w.wait(1000);
    out.found = whole && w.shown() === 2 && !foot(w);
    return out;
}

/** إعلانُ المدير يُرسل بلغتين: ما يحمله طلبُ المسابقة فعلاً. */
async function announced(patched = {}) {
    const sent = [], q = { update: () => q, eq: async () => ({ error: null }) };
    const client = { supabase: { rpc: async (name, args) => { sent.push([name, args]); return { data: { success: true, notified: 3 }, error: null }; }, from: () => q } };
    const { contestRepository } = makeLoader({ patched, stubs: { 'services/supabaseClient': client, supabaseClient: client } })(CONTEST);
    const got = await contestRepository.announce({ id: 'c1', title: 'Summer', prize: '100', description: '', audience: 'buyers' });
    const meta = sent[0]?.[1].p_meta ?? {}, arabic = /[\u0600-\u06ff]/;
    return got.notified === 3 && sent.length === 1 && arabic.test(sent[0][1].p_title_ar) && [meta.title_en, meta.body_en].every((s) => typeof s === 'string' && s.length > 10 && !arabic.test(s))
        && meta.title_en.includes('Summer') && meta.body_en.includes('Prize: 100');
}

// ══ ⑤ القاعدةُ والنصّ والربط ══════════════════════════════════════
async function textCases(patched = {}) {
    const src = (f) => patched[f] ?? read(f);
    const code = (f) => src(f).replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
    const sql = src(MIG).replace(/--[^\n]*/g, ''), app = code(APP), turn = makeLoader({ patched })(TURN).weeklyTurn;
    const fn = (name) => (sql.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\$function\\$([\\s\\S]*?)\\$function\\$`)) || [])[1] || '';
    const days = [...fn('taki_prune_notifications').matchAll(/created_at < now\(\) - interval '(\d+) days'/g)].map((m) => m[1]);
    const told = [...sql.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\(/g)].map((m) => m[1]).filter((f) => fn(f).includes('public.taki_tell_once('));
    const ids = Array.from({ length: 60 }, (_, i) => `a0000000-0000-4000-8000-0000000000${String(i + 10)}`), week = Array.from({ length: 7 }, (_, d) => T0 + d * 86_400_000);
    return {
        privacy: days.length === 1 && src(LEGAL).includes(`<strong>notifications:</strong> ${days[0]} days`) && src(LEGAL).includes('<strong>الإشعارات:</strong> ٩٠ يوماً') && days[0] === '90',
        stamp: !/notifications\s+\w+\s+WHERE[^;]*ratingReminder/i.test(fn('enqueue_rating_reminders').split('ins AS')[0]) && /b\.rating_reminded_at IS NULL/.test(fn('enqueue_rating_reminders')),
        frozen: /NEW\.rating_reminded_at := OLD\.rating_reminded_at;/.test(fn('tr_client_write_bookings')) && /NEW\.rating_reminded_at := NULL;/.test(fn('tr_client_write_bookings')),
        bookable: ['AND (coming_soon_notified_at IS NOT NULL OR COALESCE(starts_at, 0) <=', '<= public.taki_deal_expiry_ms(starts_at, created_at, expires_in_minutes)', 'AND NOT COALESCE(sold_out, false)', 'WHERE ub.blocker_id = deals.store_id AND ub.blocked_id = NEW.id'].every((x) => fn('handle_smart_alerts_backfill').includes(x)),
        newRuleOnly: /NEW\.id,\s+NULL,\s+added,/.test(fn('handle_smart_alerts_backfill')) && !/NEW\.followed_merchants/.test(fn('handle_smart_alerts_backfill')),
        queue: /DELETE FROM public\.pending_warnings/.test(fn('taki_deliver_warnings')) && !/sent_at = /.test(fn('taki_deliver_warnings')),
        mail: /o\.status IN \('sent', 'failed', 'expired'\)/.test(fn('taki_prune_email_outbox')) && /'taki-prune-email-outbox', '50 2 \* \* \*', 'taki_prune_email_outbox'/.test(sql) && /'taki-notifications-prune', '40 3 \* \* \*', 'taki_prune_notifications'/.test(sql),
        told: told.sort().join() === 'expire_due_bookings,taki_complaint_escalation,taki_merchant_setup_reminders,taki_subscription_maintenance,taki_verification_sla_alert,taki_wathq_collect'
            && told.every((f) => !/EXISTS\s*\(\s*SELECT[^;]*?FROM public\.notifications/i.test(fn(f))) && /ON CONFLICT \(what, about\) DO UPDATE SET at = now\(\) WHERE t\.at <= now\(\) - p_every;\s*RETURN FOUND;/.test(fn('taki_tell_once')),
        spoken: await announced(patched).catch(() => false) && /title_en: `[^`\u0600-\u06ff]*`,\s*body_en: `[^`\u0600-\u06ff]*`,/.test(code(TOOLS)) && /const lastEn = [^\n\u0600-\u06ff]+lastDay\(camp\.public_to, false\)[^\n\u0600-\u06ff]*;\n/.test(code(TOOLS))
            && fn('admin_broadcast_notification').includes("p_title_ar, COALESCE(NULLIF(btrim(p_meta->>'title_en'), ''), p_title_ar),") && fn('admin_broadcast_notification').includes("COALESCE(NULLIF(btrim(p_meta->>'body_en'), ''), p_body_ar, ''),"),
        oneTurn: ids.every((id) => week.filter((t) => turn(id, t)).length === 1 && turn(id, T0) === turn(id, T0 + 7 * 86_400_000)) && new Set(ids.map((id) => week.findIndex((t) => turn(id, t)))).size === 7,
        weekly: /if \(!weeklyTurn\(user\.id\)\) return;[\s\S]{0,900}عروض مذهلة حولك الآن[\s\S]{0,900}زد مبيعاتك الآن/.test(app),
        wired: app.includes('unread: notifUnread, acts: notifList } = useNotifList();') && app.includes('onNotificationUpdate: notifList.change,') && app.includes('useNotificationArrival(user?.id, notifList.add)')
            && (app.match(/notifList\.load\(/g) || []).length === 3 && (app.match(/notifList\.clear\(\)/g) || []).length === 4 && app.includes('notifList.restore(uid);') && !/browsePage/.test(app),
    };
}

let done = false;
process.on('beforeExit', () => { if (!done) { console.log('\n❌ توقّف الاختبارُ قبل أن يكتمل (وعدٌ لم يُحسم)'); process.exit(1); } });
module.exports = { world, full, row };

(async () => {
    const groups = [
        ['① واحد', oneCases, {
            gone: 'يخرج من القاعدة والشاشة وينقص الجرسُ واحداً', oneRequest: 'بطلبٍ واحد: لا يُعلَّم مقروءاً قبل حذفه', kept: 'ومن النسخة المحفوظة على الجهاز', echo: 'وحدثُه اللحظيُّ لا يُنقص الجرسَ ثانيةً',
            reopen: 'ولا يعود حين تُفتح الصفحةُ ثانيةً', eventFirst: 'وإن سبق الحدثُ الجوابَ فمرّةً واحدة', readOne: 'وما قُرئ لا ينقص الجرس', already: 'حُذف من جهازٍ آخر: يختفي بلا «تعذّر»', refused: 'منعته القاعدة: يبقى ويُقال', offline: 'بلا إنترنت: يبقى ويُقال' }],
        ['② جملةً', manyCases, {
            read: 'المقروءُ كلُّه، وما بعد أوّل صفحةٍ معه، والعددُ صحيح', readOnce: 'بطلبٍ واحد', readList: 'وقائمةُ التطبيق والنسخةُ معه', readNone: 'ولا مقروء: يُقال', asks: '«حذف الكل» يسأل بالعددين', all: 'ويحذف الكلَّ بطلبٍ واحد',
            arrivedStays: 'وما وصل أثناء السؤال يبقى', others: 'وصفوفُ غيره لا تُمسّ', allReopen: 'ولا يعود شيء', no: '«لا» لا تحذف', single: 'وواحدٌ يُقال «إشعار واحد»', search: 'وأثناء البحث لا يُعرض «حذف الكل»', slowClock: 'وما كتبه جوّالٌ ساعتُه متأخّرة يذهب معها', words: 'والنصُّ بلغة صاحبه' }],
        ['③ تعذُّرُ الخادم', downCases, {
            bulk: 'الحذفُ جملةً: «تعذّر» ولا يتغيّر شيء', page: 'الصفحة: «تعذّر» لا «لا توجد إشعارات»', retry: '«إعادة المحاولة» تعمل', more: 'و«عرض المزيد» يقول ويُبقي ما ظهر', moreAgain: 'ويُعاد', empty: 'ومن لا إشعارَ عنده يُقال له ذلك' }],
        ['④ قائمةُ التطبيق', listCases, {
            keeps: 'تعذُّرٌ لا يُفرغها ولا يُفرغ نسختَها', lateList: 'جوابٌ سُئل قبل الحذف لا يعيد المحذوف', leftAccount: 'ومن خرج لا تُرسم له قائمة', quiet: 'ألفُ حدثٍ لا يعنيها: لا رسمَ واحد', readThere: 'قُرئ على جهازٍ آخر: الصفُّ والجرسُ معاً ومرّةً',
            goneThere: 'وحُذف على جهازٍ آخر كذلك', arrives: 'وما وصل يزيد الجرسَ مرّةً', readHere: 'وضغطتان تُنقصانه مرّةً', allRead: '«قراءة الكل»', fromDevice: 'والمحفوظُ على الجهاز يُرسم أوّلاً' }],
        ['⑥ ما يتغيّر والصفحةُ مفتوحة', openCases, {
            elsewhere: 'حُذف كلُّه من جهازٍ آخر: تفرغ الشاشةُ والجرسُ والعددُ بلا سيلِ طلبات', elsewhereOld: 'ومنه القديمُ الذي ليس في قائمة التطبيق', counted: 'وما وصل بعد «حذف الكل» يُعدّ ويُحذف', countedGone: 'وحذفُ واحدٍ منه يُنقص العددَ واحداً', againAll: 'و«حذف الكل» يعمل ثانيةً',
            lostRead: 'قراءةٌ لم تصل إلى الخادم: ما لم يُحذف يبقى على الشاشة', during: 'وما وصل والقائمةُ تُقرأ يبقى', notHis: 'والسؤالُ «أما زال هو؟» يُسأل قبل الرسم', switched: 'حسابٌ آخر فُتح أثناء الحذف: قائمتُه لا تُمسّ',
            netDies: 'وانقطاعُ الشبكة بعد الحذف لا يُبقي العددَ القديم', allSeen: '«قراءة الكل» لأكثرَ ممّا ظهر: لا يبقى زرُّها', oldOpened: 'وفتحُ قديمٍ خارج المئة يُنقص الجرس', search: 'وأثناء البحث لا يتغيّر العددُ بما وصل' }],
        ['⑦ الصفحةُ وقائمةُ التطبيق', samePage, {
            first: 'ما في الصندوق كلُّه على الشاشة ⇒ لا زرَّ «عرض المزيد»', adds: 'وكلُّ ضغطةٍ عليه تضيف', cameThenMore: 'وما وصل قبل الضغطة يُعدّ مرّةً', readElsewhere: 'قُرئت كلُّها على جهازٍ آخر: الجرسُ والصفحةُ صفر، بلا سيلِ طلبات',
            asleep: 'وحُذف والجوّالُ نائم: تعرفه الصفحةُ حين يعود', stays: 'ومن حمّل المزيد وحذف بيده تبقى صفحتُه', oneByOne: 'وحذفُ ما على الشاشة واحداً واحداً يأتي بما بعده', twoAsks: 'وسؤالٌ تعذّر لا يُسقط جوابَ ما قبله' }],
        ['⑧ قبل أوّل جوابٍ وبعد الانقطاع', edgeCases, {
            waits: 'قبل أوّل جوابٍ لا عددَ يُقال، ولا «هذه كل إشعاراتك» فوق ما على الجهاز', online: 'وعودةُ الإنترنت تُكملها بلا ضغطة', flight: 'وحذفٌ والجوابُ في الطريق ليس في عدده', recount: 'وعددٌ سُئل عنه أثناء الحذف، أو حذفٌ بضغطتين: لا يُنقَص مرّتين', toldFirst: 'وحذفٌ وصل خبرُه بالبثّ قبل جوابه: العددُ ينقص', deep: 'ومن حمّل ثلاثمئةٍ لا يعود إلى مئةٍ لأنّ واحداً حُذف على جهازٍ آخر',
            keepsDepth: 'وتعذّر «عرض المزيد» ثمّ عاد الإنترنت: ما حمّله يبقى', heads: 'وبحثٌ لم يُجب عنه الخادمُ بلا عددٍ له', cleared: 'ومن مسح بحثَه وانقطع لا يُعدّ ما في صندوقه مرّتين', wayBack: 'ومن مسحه والجوابُ في الطريق لا يُقال له «هذه كلُّها»', closed: 'وحذفٌ في الطريق ومُسح البحث: القائمةُ كلُّها لا نتائجُه', typedThen: 'أو كُتب بحثٌ: نتائجُه وعددُها', unsure: 'وحذفٌ أثناء بحثٍ وتعذّر السؤالُ بعده: لا عددَ لنتائجه',
            covered: 'وجديدٌ وصل لا يستر قديماً قُرئ على جهازٍ آخر: الصفحةُ كالجرس', found: 'ونتائجُ البحث ليست «كلَّ إشعاراتك»' }],
        ['⑤ القاعدةُ والنصّ والربط', async (p) => textCases(p), {
            privacy: 'المدّةُ في الهجرة هي ما في صفحة الخصوصيّة', stamp: 'التذكيرُ يُعرف من ختم الطلب لا من وجود الإشعار', frozen: 'والختمُ لا يكتبه المتصفّح', newRuleOnly: 'القاعدةُ الجديدة وحدها', bookable: 'ومن العروض ما يُحجز الآن: لا منتهٍ ولا نافد، ولا قبل أن يعلنه «قريباً»، ولا من متجرٍ حظر المشتري', queue: 'الإنذارُ يخرج من صفّه', told: 'والرسالةُ التي تتكرّر يُعرف وقتُها من ختمها، ولو حذفها صاحبُها', mail: 'والبريدُ المنتهي يُحذف وحده',
            spoken: 'وإعلانُ المدير يصل بلغة قارئه', oneTurn: 'الرسالةُ الثابتة: يومٌ واحدٌ في الأسبوع لكلّ حساب', weekly: 'ولا تُكتب في غيره', wired: 'والسياقُ يقرأ من القائمة الواحدة' }],
    ];
    for (const [name, run, titles] of groups) {
        console.log(`\n${name}`);
        const got = await run();
        Object.keys(titles).forEach((k) => check(titles[k], got[k] === true, `${k}: ${JSON.stringify(got[k])}`));
        const extra = Object.keys(got).filter((k) => !(k in titles)); if (extra.length) check('كلُّ حالةٍ لها عنوان', false, extra.join());
    }
    const en = await manyCases({}, 'en'); check('② بالإنجليزيّة', Object.values(en).every((v) => v === true), said(en));

    console.log('\n🪤 الكسرات');
    const brk = makeBreakOf(check);
    const safe = (run) => async (p) => { try { return await run(p); } catch (e) { return new Proxy({}, { get: () => false, ownKeys: () => [], has: () => true }); } };
    const at = (file, run) => (name, from, to, must, may = []) => brk(name, read(file), from, to, (s) => safe(run)({ [file]: s }), must, may);
    const pageOne = at(PAGE, oneCases), pageMany = at(PAGE, manyCases), pageDown = at(PAGE, downCases), brOne = at(BROWSE, oneCases), brMany = at(BROWSE, manyCases), brDown = at(BROWSE, downCases);
    const reOne = at(REPO, oneCases), reMany = at(REPO, manyCases), reDown = at(REPO, downCases), liList = at(LIST, listCases), liOne = at(LIST, oneCases), stList = at(STATE, listCases), stOne = at(STATE, oneCases);
    const brEdge = at(BROWSE, edgeCases), stEdge = at(STATE, edgeCases), pgEdge = at(PAGE, edgeCases);
    const pageOpen = at(PAGE, openCases), brOpen = at(BROWSE, openCases), liOpen = at(LIST, openCases), stOpen = at(STATE, openCases);
    const brSame = at(BROWSE, samePage), liSame = at(LIST, samePage), stSame = at(STATE, samePage);
    const sq = at(MIG, async (p) => textCases(p)), tx = at(APP, async (p) => textCases(p)), tu = at(TURN, async (p) => textCases(p)), le = at(LEGAL, async (p) => textCases(p)), co = at(CONTEST, async (p) => textCases(p)), to = at(TOOLS, async (p) => textCases(p));
    const list = [
        brOne('القائمةُ لا تُخبَر بالحذف', '        list.drop(n);\n', '', ['gone', 'kept', 'reopen'], ['oneRequest', 'offline']),
        brOne('والصفحةُ تُبقيه', 'for (const n of withoutGone(pages)) if (n.userId === userId) map', 'for (const n of [...pages, ...(globalThis.__was = [...(globalThis.__was || []), ...pages])]) map', ['gone'], ['oneRequest']),
        pageOne('يُعلَّم مقروءاً قبل حذفه', 'const ok = await feed.remove(n);', 'if (!n.isRead) markNotifRead(n.id); const ok = await feed.remove(n);', ['oneRequest'], ['gone', 'reopen']),
        reOne('المحذوفُ من جهازٍ آخر «تعذّر»', 'return !left.error && !left.data;', 'return false;', ['already'], ['gone', 'refused']),
        reOne('والممنوعُ «حُذف»', 'return !left.error && !left.data;', 'return true;', ['refused'], ['gone', 'already']),
        stOne('الجرسُ ينقص مرّتين', '    if (gone.has(n.id)) return s;\n', '', ['eventFirst'], ['gone', 'echo']),
        stOne('ولا ينقص', '((here ?? n).isRead ? 0 : 1)', '0', ['gone', 'eventFirst'], ['kept']),
        stOne('أو ينقص لما قُرئ', '((here ?? n).isRead ? 0 : 1)', '1', ['readOne'], ['gone']),
        liOne('النسخةُ المحفوظة تبقى كما كانت', "if (next.uid && next.rows !== was.rows) writeSnapshot('notif_' + next.uid, next.rows);", '', ['kept'], ['gone', 'reopen']),
        reMany('المقروءُ وغيرُه', "mine.eq('is_read', true)", 'mine', ['read'], ['all']),
        reMany('الكلُّ بلا وقت', "mine.lte('created_at', what.upTo)", 'mine', ['arrivedStays'], ['read']),
        reMany('العددُ لا يُطلب', "delete({ count: 'exact' })", 'delete()', ['read', 'all'], ['no']),
        reMany('وصفرٌ «تعذّر»', 'return count ?? 0;', 'return count || null;', ['readNone'], ['read', 'all']),
        brMany('القائمةُ لا تُخبَر بالجملة', 'list.dropMany(userId, which, !!upTo), now.current.loadFirst(', 'now.current.loadFirst(', ['readList', 'arrivedStays'], ['no', 'others']),
        brMany('الوقتُ من الشاشة لا من الخادم', "upTo: p.cursor?.at || ''", "upTo: new Date(Date.parse(p.cursor?.at || '')).toISOString()", ['all'], ['read']),
        pageMany('يُحذف بلا سؤال', 'if (ok) await sayWiped(await wipe(() => feed.removeMany(now.upTo)), none);', 'await sayWiped(await wipe(() => feed.removeMany(now.upTo)), none);', ['no'], ['all']),
        pageMany('و«حذف الكل» أثناء البحث', '...(feed.searching ? [] : [', '...(false ? [] : [', ['search'], ['all', 'read']),
        pageMany('السؤالُ بلا عدد', '(${now.total})؟', '؟', ['asks'], ['all']),
        reDown('التعذّرُ «لا شيءَ ليُحذف»', "console.warn('notif bulk delete:', error.message); return null;", 'return 0;', ['bulk'], ['page']),
        reDown('والتعذّرُ قائمةٌ فارغة', 'const empty: NotifPage = { ok: false,', 'const empty: NotifPage = { ok: true,', ['page', 'bulk'], ['empty']),
        pageDown('الصفحةُ تقول «لا توجد إشعارات»', ') : feed.failed ? null : feed.busy ? (', ') : feed.busy ? (', ['page'], ['retry', 'empty']),
        pageDown('والتعذّرُ لا يُقال', '{feed.failed && <LoadFailed', '{false && <LoadFailed', ['page', 'more'], ['empty', 'bulk']),
        brDown('«عرض المزيد» يُفرغ ما ظهر', 'if (!p.ok) return;', 'if (!p.ok) { setPages([]); return; }', ['more'], ['empty', 'page']),
        liList('التعذّرُ يُفرغ القائمة', 'if (!p.ok) return false;', '', ['keeps'], ['quiet', 'arrives']),
        liList('قائمةٌ لمن خرج', 'clear: () => { answered.current = ++asked.current; put(NO_NOTIFS); }', 'clear: () => put(NO_NOTIFS)', ['leftAccount'], ['keeps']),
        stList('الجوابُ القديم يعيد المحذوف', 'const kept = withoutGone(rows, asked), came', 'const kept = rows, came', ['lateList'], ['keeps', 'quiet']),
        stList('ويعيد عددَه', 'unreadTotal - rows.filter(n => gone.has(n.id) && !n.isRead).length', 'unreadTotal', ['lateList'], ['keeps', 'quiet']),
        stList('رسمٌ لكلّ حدث', 'return row ? dropped(s, row) : s;', 'return row ? dropped(s, row) : { ...s };', ['quiet'], ['readThere']),
        stList('الصدى يُنقص ثانيةً', 'if (!row || row.isRead === isRead) return s;', 'if (!row) return s;', ['readThere', 'readHere'], ['quiet']),
        stList('الواصلُ مرّتين', 'gone.has(n.id) || s.rows.some(r => r.id === n.id) ? s', 'gone.has(n.id) ? s', ['arrives'], ['quiet']),
        stList('الجرسُ لا يعلم بالواصل', 'unread: s.unread + (n.isRead ? 0 : 1)', 'unread: s.unread', ['arrives'], ['quiet']),
        stList('«قراءة الكل» تُبقي العدد', 'isRead: true })), unread: 0 })', 'isRead: true })) })', ['allRead'], ['quiet', 'readHere']),
        stOpen('ما حُذف من جهازٍ آخر خارج المئة لا يُعرف', '    if (!row && c.old?.id && !gone.has(c.old.id)) gone.set(c.old.id, ++step);\n', '', ['elsewhereOld'], ['counted', 'search']),
        liOpen('وسؤالٌ لكلّ حدث', 'clearTimeout(soon.current); soon.current = setTimeout(() => { if (now.current.uid === uid) void load(uid); }, 800);', 'void load(uid);', ['elsewhere'], ['counted', 'search']),
        brOpen('وما وصل بعد الجواب لا يُعدّ', 'total: totals.total + came.length,', 'total: totals.total,', ['counted', 'countedGone'], ['allSeen', 'search']),
        brOpen('وحذفُه يُنقص ما لم يُعدّ', 'if (counted) setTotals', 'setTotals', ['countedGone'], ['counted', 'allSeen']),
        stOpen('المحذوفُ جملةً يُكتم ولو بقي في القاعدة', 'const rows = s.rows.filter(n => !which(n)),', 's.rows.filter(which).forEach(n => gone.set(n.id, Infinity)); const rows = s.rows.filter(n => !which(n)),', ['lostRead'], ['counted', 'elsewhere']),
        liOpen('الجوابُ يمحو ما وصل بعد سؤاله', 'now.current.rows.filter(n => n.userId === uid && !had.has(n.id))', '[]', ['during'], ['counted', 'elsewhere']),
        liOpen('ولا يُسأل «أما زال هو؟»', ' || !isCurrent()', '', ['notHis'], ['counted', 'elsewhere']),
        liOpen('والحذفُ يمسّ قائمةَ من فتح بعده', 'if (now.current.uid !== uid) {', 'if (!uid) {', ['switched'], ['counted', 'elsewhere']),
        brOpen('والعددُ القديم يبقى حين تنقطع الشبكة', 'setTotals(t => ({ ...t, total: Math.max(0, t.total - n), matched: t.q ? null : Math.max(0, t.total - n) }));', '', ['netDies'], ['counted', 'search']),
        pageOpen('وزرُّ «قراءة الكل» لا يعلم', 'markAllNotifsRead(); feed.seen();', 'markAllNotifsRead();', ['allSeen'], ['counted', 'search']),
        liOpen('والجرسُ لا يعلم بالقديم', 'if (beyond && uid && now.current.uid === uid) void load(uid);', '', ['oldOpened'], ['counted', 'search']),
        brOpen('والبحثُ يعدّ ما لا يخصّه', 'return last === null ? [] : live.filter(', 'return !live ? [] : live.filter(', ['search'], ['counted', 'allSeen']),
        brSame('صفحةٌ أصغرُ من القائمة (كما كانت)', 'const PAGE = 100;', 'const PAGE = 40;', ['first', 'adds'], ['twoAsks']),
        brSame('«عرض المزيد» يعدّ الواصلَ ثانيةً', 'if (!more) setTotals', 'setTotals', ['cameThenMore'], ['adds', 'asleep']),
        liSame('وما قُرئ خارج المئة لا يُسأل عنه', "c.eventType === 'DELETE' ? c.old?.id : c.new?.id, elsewhere", 'c.old?.id, elsewhere', ['readElsewhere'], ['asleep', 'adds']),
        brEdge('العددُ يُقال قبل أن يُعرف', 'useEffect(() => { setKnown(false); newest.current = null; }, [userId]);', 'useEffect(() => { setKnown(true); newest.current = null; }, [userId]);', ['waits', 'online'], ['deep', 'found']),
        brEdge('وعودةُ الإنترنت لا تُسمع', "window.addEventListener('online', reload);", '', ['online'], ['waits', 'deep']),
        brEdge('والحذفُ في الطريق يبقى في العدد', 'total: p.total - hidden', 'total: p.total', ['flight'], ['waits', 'deep']),
        brEdge('وما سُئل عنه أثناءه يُنقَص مرّتين', 'if (!quiet || guard.current !== run) void now', 'if (!quiet) void now', ['recount'], ['waits', 'deep']),
        brEdge('وما سُئل عنه قبله كذلك', 'if (!quiet || guard.current !== run) void now', 'if (guard.current !== run) void now', ['recount'], ['waits', 'deep']),
        brEdge('والضغطتان حذفان', '!lowered.current.has(n.id) && (', '(', ['recount'], ['toldFirst', 'deep']),
        brEdge('وما وصل خبرُه أوّلاً لا يُنقِص العدد', '!lowered.current.has(n.id) && (', 'withoutGone([n]).length > 0 && (', ['toldFirst'], ['waits', 'deep']),
        brEdge('والصفحةُ تعود إلى أوّلها', 't = setTimeout(() => { void loadFirst(depth.current); }, 900);', 't = setTimeout(() => { void loadFirst(); }, 900);', ['deep'], ['waits', 'covered']),
        brEdge('ومن عاد إنترنته كذلك', 'const reload = useCallback(() => { void loadFirst(depth.current); }, [loadFirst]);', 'const reload = useCallback(() => { void loadFirst(); }, [loadFirst]);', ['keepsDepth'], ['waits', 'deep']),
        brEdge('عددُ بحثٍ سابقٍ لبحثٍ جديد', 'matched: answered ? totals.matched : null', 'matched: totals.matched', ['heads'], ['waits', 'cleared']),
        brEdge('«هذه كلُّها» قبل جوابها', 'whole: known && answered && !hasMore', 'whole: known && !hasMore', ['wayBack'], ['waits', 'closed']),
        brEdge('والسؤالُ بعد الحذف سؤالُ ما قبله', 'now.current.loadFirst(now.current.pages.filter(x => !which(x)).length)]);\n        return n;\n    }, [userId, list]);', 'loadFirst(pages.filter(x => !which(x)).length)]);\n        return n;\n    }, [userId, list, loadFirst, pages]);', ['closed', 'typedThen'], ['waits', 'wayBack']),
        brEdge('وعددُ البحث يُطرح منه كلُّ ما حُذف', 'matched: t.q ? null : ', 'matched: t.q ? Math.max(0, (t.matched ?? 0) - n) : ', ['unsure'], ['waits', 'closed']),
        brEdge('وما في الصندوق «وصل بعده»', 'newest.current = q ? null : p.rows[0]?.createdAt ?? 0;', 'newest.current = q ? 0 : p.rows[0]?.createdAt ?? 0;', ['cleared', 'heads'], ['waits', 'deep']),
        stEdge('والجديدُ يستر القديم', ' + rows.filter(n => !n.isRead && !drawn.has(n.id)).length', '', ['covered'], ['waits', 'deep']),
        pgEdge('«هذه كل إشعاراتك» فوق نتائج البحث', 'feed.whole && !feed.searching && feed.total > 40', 'feed.whole && feed.total > 40', ['found'], ['waits', 'deep']),
        brSame('والصفحةُ لا تنظر إلى القائمة', 'const behind = list.against(pages);', 'const behind = 0;', ['asleep', 'readElsewhere'], ['adds', 'stays']),
        stSame('وأقدمُ من القائمة يُظنّ محذوفاً', 'n.createdAt <= oldest', 'false', ['stays'], ['asleep', 'adds']),
        stSame('وما لم يُقرأ لا يُقارَن', ' + Math.max(0, open - unread)', '', ['readElsewhere'], ['asleep', 'stays']),
        liSame('ولا يُعرف أنها كلُّ ما في الصندوق', ', !p.hasMore));', '));', ['asleep'], ['stays', 'adds']),
        brSame('«لا يوجد» وبقي غيرُه', 'if (bare) void loadFirst();', '', ['oneByOne'], ['adds', 'stays']),
        liSame('السؤالُ المتعذّرُ يُسقط ما قبله', 'mine < answered.current', 'mine !== asked.current', ['twoAsks'], ['asleep', 'adds']),
        liSame('أو الأقدمُ يكتب فوق الأحدث', 'mine < answered.current || ', '', ['twoAsks'], ['asleep', 'adds']),
        sq('غيرُ المقروء يُمهل', "WHERE created_at < now() - interval '90 days'\n     ORDER", "WHERE created_at < now() - interval '180 days'\n     ORDER", ['privacy'], ['mail', 'queue']),
        sq('التذكيرُ بلا ختم', '       AND b.rating_reminded_at IS NULL\n       AND NOT EXISTS', '       AND NOT EXISTS', ['stamp'], ['frozen']),
        sq('والمتصفّحُ يمحو الختم', '        NEW.rating_reminded_at := OLD.rating_reminded_at;\n', '', ['frozen'], ['stamp']),
        sq('تنبيهٌ بعرضٍ انتهى', '          AND (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT <= public.taki_deal_expiry_ms(starts_at, created_at, expires_in_minutes)\n', '', ['bookable'], ['newRuleOnly']),
        sq('وبعرضٍ نفد', '          AND NOT COALESCE(sold_out, false)\n', '', ['bookable'], ['newRuleOnly']),
        sq('ومن متجرٍ حظره', 'ub.blocker_id = deals.store_id AND ub.blocked_id = NEW.id', 'false', ['bookable'], ['newRuleOnly']),
        sq('القواعدُ القديمة تعود', '            added,\n', '            NEW.smart_alerts,\n', ['newRuleOnly'], ['queue']),
        sq('والمنتظرُ من البريد يُحذف', "WHERE o.status IN ('sent', 'failed', 'expired') AND", 'WHERE', ['mail'], ['queue']),
        sq('والإعلانُ عربيٌّ لمن اختار الإنجليزيّة (العيبُ نفسُه)', "COALESCE(NULLIF(btrim(p_meta->>'title_en'), ''), p_title_ar),", 'p_title_ar,', ['spoken'], ['told', 'mail']),
        co('وإعلانُ المسابقة بلا نصٍّ إنجليزيّ', "title_en: `🎁 New contest: ${c.title}`,", '', ['spoken'], ['told', 'mail']),
        co('أو بنصٍّ عربيٍّ في خانته', "body_en: lines('Prize', 'Enter now from the Contests page!'),", 'body_en: body,', ['spoken'], ['told', 'mail']),
        to('وآخرُ يومٍ فيها', 'lastDay(camp.public_to, false)}.`', 'lastDay(camp.public_to, true)}.`', ['spoken'], ['told', 'mail']),
        to('ودعوةُ الموسم كذلك', 'title_en: `${s.emoji} ${s.en} deals are open for your store!`,', 'title_en: `${s.emoji} ${s.ar}: عروض`,', ['spoken'], ['told', 'mail']),
        sq('تذكيرُ المتجر يُعرف من بقائه', "CONTINUE WHEN NOT public.taki_tell_once('setup_gap', r.id, interval '7 days');", "CONTINUE WHEN EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = r.id AND n.meta_data->>'kind' = 'setup_gap');", ['told'], ['stamp', 'mail']),
        sq('والختمُ لا يتجدّد بعد مدّته', 'DO UPDATE SET at = now() WHERE t.at <= now() - p_every;', 'DO NOTHING;', ['told'], ['stamp', 'mail']),
        le('الصفحةُ تَعِد بغير ما يُنفَّذ', '<strong>notifications:</strong> 90 days', '<strong>notifications:</strong> 60 days', ['privacy'], ['mail']),
        tx('الرسالةُ كلَّ يوم', 'if (!weeklyTurn(user.id)) return;', '', ['weekly'], ['wired']),
        tu('والدورُ واحدٌ للجميع', '% 7 === sum % 7', '% 7 === 0', ['oneTurn'], ['weekly']),
        tx('القناةُ لا تُخبِر القائمة', 'onNotificationUpdate: notifList.change,', 'onNotificationUpdate: () => {},', ['wired'], ['weekly']),
    ];
    for (const b of list) await b();
    done = true;
    console.log(`\n${fail ? '❌' : '✅'} ${pass} نجح · ${fail} فشل`);
    process.exitCode = fail ? 1 : 0;
})();
