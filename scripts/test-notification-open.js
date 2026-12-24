#!/usr/bin/env node
/**
 * إشعارٌ وصل، وإشعارٌ ضُغط (v17.40)
 * ══════════════════════════════════════════════════════════════════════════════
 * كان إشعارُ الطلب على الجوّال يفتح صفحةَ العرض أو «حسابي» لا الطلب، والطلبُ الثاني على العرض نفسِه يحلّ
 * محلَّ الأوّل. ومن فعّل إشعاراتِه وتاكي مفتوحٌ أمامه لم يسمع نغمةً ولم يرَ شريطاً: `new Notification()`
 * من الصفحة يرمي على الجوّال فيأخذ معه ما بعده.
 *
 *   ① الوجهة: جدولٌ واحد، تتبعه القائمةُ والشريطُ وضغطةُ الجوّال — ثلاثتُها تُشغَّل وتُقارَن به.
 *   ② ضغطةُ الجوّال: يُقرأ الإشعارُ بمعرّفه، ويُعلَّم مقروءاً، وتُفتح وجهتُه. وما لم يُقرأ ⇐ القائمة.
 *   ③ الوصولُ والتطبيقُ مفتوح: نغمةٌ وشريطٌ مرّةً واحدة، من القناة أو من إشعار الجوّال — أيُّهما سبق.
 *      وما قُرئ أو حُذف على جهازٍ آخر يتبعه الصفُّ وعدّادُ الجرس معاً (v17.41).
 *   ④ عاملُ الخدمة: يُشغَّل `sw.js` نفسُه؛ يحمل المعرّفَ وحده، ووسمٌ لكلّ إشعار.
 * 🪤 ولكلّ فحصٍ كسرتُه في آخر الملفّ.
 */
/* global Response, EventTarget, CustomEvent */
process.exitCode = 1;
const vm = require('vm');
const { ROOT, read, makeLoader, live, settle } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
const { makeClock } = require('./lib/fakeClock');
const { walk } = require('./lib/walk');

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };
const said = (o) => 'سقط: ' + Object.entries(o).filter(([, v]) => v !== true).map(([k]) => k).join(' · ');

const PATHS = 'src/utils/notificationPath.ts', OPEN = 'src/hooks/useOpenNotification.ts', PAGE = 'src/pages/Notifications.tsx';
const BANNER = 'src/components/InAppBanner.tsx', ARRIVE = 'src/hooks/useNotificationArrival.ts', REPO = 'src/repositories/notificationRepository.ts', SW = 'sw.js';
const SITE = 'https://www.takisa.net';

/** صفٌّ كما هو في القاعدة. */
const row = (id, type, meta, over = {}) => ({ id, user_id: 'me', title_ar: `عنوان ${id}`, title_en: `Title ${id}`, body_ar: 'نصّ', body_en: 'Body', type, is_read: false, created_at: '2026-12-24T09:00:00+00:00', meta_data: meta, ...over });

/** ما يجب أن يُفتح — من المقصود لا من الكود. و`null`: يُقرأ في القائمة ولا ينقل. */
const TABLE = [
    ['طلبٌ جديدٌ للتاجر ⇐ بطاقةُ الطلب عنده', 'booking', { audience: 'seller', barcode: '123456', dealId: 'd1', storeId: 'me' }, '/seller?tab=orders&barcode=123456'],
    ['جوابُ طلبٍ للمشتري ⇐ الطلبُ نفسُه', 'booking', { audience: 'buyer', barcode: '123456', dealId: 'd1' }, '/bookings?barcode=123456'],
    ['وما يحمل وجهةً غيرَ الطلب لا يخرج عنه', 'booking', { audience: 'buyer', barcode: '123456', actionUrl: '/deals' }, '/bookings?barcode=123456'],
    ['طلبٌ في متجر المدير نفسِه ⇐ بطاقتُه عنده', 'booking', { audience: 'admin', barcode: '123456', storeId: 'me' }, '/seller?tab=orders&barcode=123456'],
    ['وفي متجر غيره ⇐ الإيصال', 'booking', { audience: 'admin', barcode: '123456', storeId: 'other' }, '/booking/123456'],
    ['إشعارُ طلباتٍ للإدارة بلا رقم', 'booking', { audience: 'admin' }, '/admin?tab=overview'],
    ['طلبٌ قديمٌ بلا جمهور ⇐ الإيصال', 'booking', { barcode: '123456', dealId: 'd1' }, '/booking/123456'],
    ['عرضٌ جديد', 'deal', { dealId: 'd1' }, '/deal/d1'],
    ['طلبُ تقييمٍ بعد استلام', 'rating', { dealId: 'd1', barcode: '123456' }, '/deal/d1?barcode=123456'],
    ['متابعٌ جديد', 'follow', { followerId: 'f1' }, '/profile'],
    ['حملةٌ بوجهة', 'marketing', { actionUrl: '/contests' }, '/contests'],
    ['حملةٌ بلا وجهة', 'marketing', {}, '/'],
    ['🔴 ووجهةٌ خارج الموقع لا تُفتح', 'marketing', { actionUrl: 'https://evil.example/x' }, '/'],
    ['🔴 ولا بصيغةٍ تُخفيها', 'marketing', { actionUrl: '//evil.example/x' }, '/'],
    ['نتيجةُ التوثيق ⇐ شاشتُها', 'system', { actionUrl: '/seller?tab=verify' }, '/seller?tab=verify'],
    ['بلاغاتٌ للإدارة', 'report', {}, '/admin?tab=reports'],
    ['إشعارٌ للعلم', 'system', {}, null],
];

/** موقعٌ مفتوح: تنقّلُه وقاعدتُه ونغمتُه تُكتب، ومصنعُ إشعارات المتصفّح يرمي كما على الجوّال. */
function site({ rows = [], search = '', user = { id: 'me' }, lang = 'ar', state = {}, patched = {} } = {}) {
    const clock = makeClock();
    const w = { log: [], marked: [], tones: 0, page: [], net: 'up', asked: 0, dismissed: 0, banner: null, user, clock };
    const go = (p) => { const [at, q] = p.split('?'); w.search = at === '/notifications' && q ? `?${q}` : ''; };
    const history = { push: (p) => { w.log.push(p); go(p); }, replace: (p) => { w.log.push(`=${p}`); go(p); } };
    w.markRead = (id) => { w.marked.push(id); };
    const db = new Map(rows.map((r) => [r.id, r]));
    w.db = db;
    const supabase = { from: (t) => {
        if (t !== 'notifications') throw new Error(`جدولٌ غيرُ متوقَّع: ${t}`);
        return { select: () => ({ eq: (col, id) => ({ maybeSingle: async () => {
            if (col !== 'id') throw new Error(`عمودٌ غيرُ متوقَّع: ${col}`);
            w.asked++; await settle();
            if (w.net === 'throws') throw new TypeError('Failed to fetch');
            return w.net === 'up' ? { data: db.get(id) ?? null, error: null } : { data: null, error: { message: 'offline' } };
        } }) }) };
    } };
    const window = new EventTarget();
    window.location = new URL(SITE);
    window.Notification = function Illegal() { throw new TypeError("Failed to construct 'Notification': Illegal constructor."); };
    const quiet = () => null;
    const useApp = () => ({
        notifications: [], markNotifRead: w.markRead, markAllNotifsRead() {}, language: lang, user: w.user, loading: false, isAuthReady: true,
        customConfirm: async () => true, customAlert: async () => {}, inAppBanner: w.banner, dismissInAppBanner: () => { w.dismissed++; w.banner = null; }, ...state,
    });
    const feed = { rows: [], unread: 0, total: 0, matched: 0, searching: false, hasMore: false, busy: false, ready: true, loadMore() {}, remove: async () => true, removeRead: async () => 0 };
    w.feed = feed;
    w.load = makeLoader({
        patched,
        globals: { window, Notification: window.Notification, setTimeout: clock.set, clearTimeout: clock.clear },
        stubs: {
            'react-router-dom': { useHistory: () => history, useLocation: () => ({ search: w.search }) },
            'services/supabaseClient': { supabase }, 'context/AppContext': { useApp }, 'services/notificationSound': { playSound: () => { w.tones++; } },
            'hooks/useNotifBrowse': { useNotifBrowse: () => feed }, 'components/Navbar': quiet, 'components/BottomNav': quiet, 'components/SearchInput': quiet, 'components/PushOptIn': quiet,
        },
    });
    w.search = search;
    w.window = window;
    return w;
}
/** مكوّنٌ يحمل خطّافاً ولا يرسم شيئاً: يُقرأ ما أعاده الخطّافُ في `got`. */
const probe = (hook) => { const got = {}; const ui = live(() => { got.now = hook(); return null; }); return { ui, got }; };
const visible = (r) => ({ id: r.id, userId: r.user_id, title: { ar: r.title_ar, en: r.title_en }, body: { ar: r.body_ar, en: r.body_en }, type: r.type, isRead: r.is_read, createdAt: Date.parse(r.created_at), metadata: r.meta_data });

// ══ ① الجدولُ في مواضعه الثلاثة ══════════════════════════════════════════════
async function tableCases(patched = {}) {
    const out = { list: true, banner: true, phone: true };
    const bad = [];
    for (const [name, type, meta, want] of TABLE) {
        const r = row('n1', type, meta);
        const miss = (where, got) => { out[where] = false; bad.push(`${name} (${where}): ${got}`); };

        const a = site({ patched }); a.feed.rows = [visible(r)];
        const list = live(a.load(PAGE).default);
        await list.press('عنوان n1');
        if (a.log.join() !== (want ?? '') || a.marked.join() !== 'n1') miss('list', a.log.join() || 'لا شيء');

        const b = site({ patched }); b.banner = visible(r);
        const bar = live(b.load(BANNER).default);
        bar.all((e) => e.props.role === 'button')[0].props.onClick();
        if (b.log.join() !== (want ?? '/notifications') || b.marked.join() !== 'n1' || b.dismissed !== 1) miss('banner', b.log.join());

        const c = site({ patched, rows: [r], search: '?open=n1' });
        const page = live(c.load(PAGE).default); await page.settle(6);
        if (c.log.join() !== `=${want ?? '/notifications'}` || c.marked.join() !== 'n1') miss('phone', c.log.join() || 'لا شيء');
    }
    out.bad = bad.slice(0, 3).join(' · ') || true;
    return out;
}

// ══ ② ضغطةُ الجوّال ══════════════════════════════════════════════════════════
async function openCases(patched = {}) {
    const out = {};
    const at = (o) => { const w = site({ patched, search: '?open=n1', ...o }); w.ui = live(w.load(PAGE).default); return w; };
    const order = row('n1', 'booking', { audience: 'buyer', barcode: '7' });

    let w = at({ rows: [order] });
    const waiting = w.ui.text().includes('جاري التحميل');
    await w.ui.settle(6);
    out.waits = waiting && w.log.join() === '=/bookings?barcode=7';
    w = at({ rows: [{ ...order, is_read: true }] }); await w.ui.settle(6);
    out.readStays = w.log.join() === '=/bookings?barcode=7' && w.marked.length === 0;
    // وكائنُ الحساب يُستبدل مرّاتٍ أثناء الدخول، ومعه الدالّة: يُفتح مرّةً واحدة
    w = at({ rows: [order] }); for (let i = 0; i < 3; i++) { const { markRead } = w; w.markRead = (id) => markRead(id); w.ui.draw(); } await w.ui.settle(6);
    out.once = w.log.join() === '=/bookings?barcode=7' && w.marked.join() === 'n1';

    // محذوفٌ · لحسابٍ آخر (سياسةُ القراءة تُعيد لا شيء) · بلا شبكة — كلُّها إلى القائمة، ولا يُعلَّم شيء
    const back = [];
    for (const o of [{}, { net: 'down' }, { net: 'throws' }]) {
        w = site({ patched, search: '?open=n1', rows: o.net ? [order] : [] }); w.net = o.net ?? 'up';
        w.ui = live(w.load(PAGE).default); await w.ui.settle(6);
        back.push(w.log.join() === '=/notifications' && w.marked.length === 0);
    }
    out.unreadable = back.every(Boolean);

    // خرج من حسابه: يُطلب منه الدخول ولا يُسأل الخادم — ثمّ يُفتح إشعارُه حين يدخل
    w = at({ rows: [order], user: null });
    await w.ui.settle(4);
    const asksLogin = w.ui.text().includes('يرجى تسجيل الدخول') && w.asked === 0 && w.log.length === 0;
    w.user = { id: 'me' }; await w.ui.settle(6);
    out.afterLogin = asksLogin && w.log.join() === '=/bookings?barcode=7';

    // إشعارٌ ثانٍ ضُغط قبل أن يُقرأ الأوّل، وصفحةٌ غودرت: لا يُنقل أحدٌ إلى ما لم يعد يريده
    w = at({ rows: [order, row('n2', 'deal', { dealId: 'd2' })] });
    w.search = '?open=n2'; w.ui.draw(); await w.ui.settle(8);
    const latest = w.log.join() === '=/deal/d2' && w.marked.join() === 'n2';
    w = at({ rows: [order] }); w.ui.close(); await settle(); await settle(); await settle();
    out.leftAlone = latest && w.log.length === 0 && w.marked.length === 0;

    w = at({ search: '', rows: [order] }); await w.ui.settle(4);
    out.plainList = w.log.length === 0 && w.asked === 0 && !w.ui.text().includes('جاري التحميل');
    return out;
}

// ══ ③ الوصولُ والتطبيقُ مفتوح ════════════════════════════════════════════════
async function arriveCases(patched = {}) {
    const out = {};
    const at = (o = {}) => {
        const w = site({ patched, ...o });
        const { useNotificationArrival } = w.load(ARRIVE), { notificationFromRow } = w.load(REPO), { PUSH_ARRIVED_EVENT } = w.load('src/native/capacitor');
        const add = (n) => { w.page.push(n.id); };
        const { ui, got } = probe(() => useNotificationArrival(w.user?.id, add));
        w.ui = ui;
        w.now = () => { ui.draw(); return got.now; };
        /** حدثُ القناة اللحظيّة: ما يرميه المستمعُ يضيع معه ما بعده ولا يوقف الصفحة. */
        w.channel = (r) => { try { got.now.arrive(notificationFromRow(r)); } catch { /* يُقاس ما ظهر */ } };
        w.push = async (id) => { w.window.dispatchEvent(new CustomEvent(PUSH_ARRIVED_EVENT, { detail: id })); await settle(); await settle(); await settle(); };
        w.shows = () => w.now().inAppBanner?.id ?? '';
        return w;
    };
    const one = row('n1', 'booking', { audience: 'seller', barcode: '7' });

    let w = at(); w.channel(one);
    out.channel = w.shows() === 'n1' && w.tones === 1 && w.page.join() === 'n1' && w.now().inAppBanner.title.ar === 'عنوان n1' && w.now().inAppBanner.isRead === false;
    w.channel(row('n2', 'system', {}, { is_read: null }));
    out.second = w.shows() === 'n2' && w.tones === 2 && w.now().inAppBanner.isRead === false;

    // القناةُ مقطوعةٌ لحظتَها: إشعارُ الجوّال وحده يكفي، وما يعود من القناة بعده لا يُكرَّر — ولو أغلق الشريطَ
    w = at({ rows: [one] }); await w.push('n1');
    const alone = w.shows() === 'n1' && w.tones === 1 && w.page.join() === 'n1';
    w.now().dismissInAppBanner(); w.channel(one);
    out.pushAlone = alone && w.shows() === '' && w.tones === 1;
    w = at({ rows: [one] }); w.channel(one); w.now().dismissInAppBanner(); await w.push('n1');
    out.channelFirst = w.shows() === '' && w.tones === 1;

    // إشعارٌ كتبته هذه الشاشة: نغمتُه لحظتَها، وشريطُه حين يعود — بلا نغمةٍ ثانية
    w = at(); w.now().soundNotification('n1'); const early = w.tones === 1 && w.shows() === '';
    w.channel(one); out.ownEcho = early && w.shows() === 'n1' && w.tones === 1;

    // حسابٌ آخر دخل في مكانه أثناء القراءة: لا شيءَ من إشعارات الأوّل
    w = at({ rows: [one] });
    const reading = w.push('n1'); w.user = { id: 'other' }; w.ui.draw(); await reading;
    out.otherAccount = w.shows() === '' && w.tones === 0 && w.page.length === 0;
    // وما لم يُقرأ لا يُسقط شيئاً
    w = at({ rows: [one] }); w.net = 'throws'; await w.push('n1');
    out.unreadable = w.shows() === '' && w.tones === 0;
    // وصفحةٌ أُغلقت لا تستمع
    w = at({ rows: [one] }); w.ui.close(); await w.push('n1');
    out.closed = w.asked === 0;

    // الشريط: يختفي وحده، وزرُّ إغلاقه لا يفتح شيئاً، ولوحةُ المفاتيح تفتحه، وبلغة صاحبه
    w = site({ patched }); w.banner = visible(one);
    let bar = live(w.load(BANNER).default);
    await w.clock.run(4000); const stays = w.dismissed === 0; await w.clock.run(2000);
    out.fades = stays && w.dismissed === 1;
    w = site({ patched }); w.banner = visible(one); bar = live(w.load(BANNER).default);
    await bar.press('إغلاق');
    out.dismiss = w.dismissed === 1 && w.log.length === 0 && w.marked.length === 0;
    w = site({ patched, lang: 'en' }); w.banner = visible(one); bar = live(w.load(BANNER).default);
    const english = bar.text().includes('Title n1') && !/[\u0600-\u06FF]/.test(bar.text());
    bar.all((e) => e.props.role === 'button')[0].props.onKeyDown({ key: 'Enter', preventDefault() {} });
    out.keyboard = english && w.log.join() === '/seller?tab=orders&barcode=7';
    return out;
}

// ══ ④ عاملُ الخدمة ═══════════════════════════════════════════════════════════
async function workerCases(patched = {}) {
    const out = {};
    const make = (windows = []) => {
        const on = {}, w = { shown: [], opened: [], went: [], waits: [] };
        const self = { location: new URL(SITE), addEventListener: (t, f) => { on[t] = f; }, skipWaiting() {},
            registration: { showNotification: async (title, o) => { w.shown.push({ title, ...o }); } },
            clients: { claim: async () => {}, openWindow: async (u) => { w.opened.push(u); }, matchAll: async () => windows.map(() => ({ focus() { w.focused = true; }, navigate: async (u) => { w.went.push(u); } })) } };
        const caches = { open: async () => ({ put: async () => {}, match: async () => undefined }), keys: async () => [], delete: async () => true, match: async () => undefined };
        vm.runInNewContext(patched[SW] ?? read(SW), { self, caches, fetch: async () => new Response(''), Response, URL, Request: class {}, console, setTimeout, clearTimeout, Promise, encodeURIComponent }, { filename: SW });
        const fire = async (type, e) => { const waits = []; try { on[type]({ ...e, waitUntil: (p) => waits.push(p) }); await Promise.all(waits); } catch { /* يُقاس ما عُرض */ } };
        w.push = (payload) => fire('push', { data: payload === undefined ? null : { json: () => { if (payload === 'تالف') throw new SyntaxError('bad'); return payload; } } });
        w.click = async (n) => { let closed = false; await fire('notificationclick', { notification: { ...n, close() { closed = true; } } }); return closed; };
        return w;
    };
    // ما يُرسله `send-push` اليوم
    let w = make();
    await w.push({ title: 'طلب جديد', body: 'على عرضك', type: 'booking', notifId: 'n1 &?', data: { url: '/notifications?open=n1%20%26%3F' } });
    await w.push({ title: 'طلب جديد', body: 'على العرض نفسِه', type: 'booking', notifId: 'n2', data: {} });
    out.carriesId = w.shown[0].data.url === '/notifications?open=n1%20%26%3F' && w.shown[0].title === 'طلب جديد' && w.shown[0].body === 'على عرضك';
    out.oneEach = w.shown[0].tag === 'n1 &?' && w.shown[1].tag === 'n2';
    // وما كان يُرسله الخادمُ قبل النشر: فيه `dealId` ورابطٌ في `data` — الإشعارُ نفسُه يُفتح لا العرض
    w = make(); await w.push({ titleAr: 'قُبل طلبك', bodyAr: 'تفضّل', type: 'booking', notifId: 'n3', data: { dealId: 'd1', actionUrl: 'https://evil.example/', url: 'https://evil.example/' } });
    out.oldServer = w.shown[0].data.url === '/notifications?open=n3' && w.shown[0].tag === 'n3' && w.shown[0].title === 'قُبل طلبك';
    // ومتصفّحٌ وصلته رسالةٌ بلا معرّفٍ أو لا تُقرأ يعرض شيئاً (المتصفّحُ يُلغي إذنَ من يصمت)
    w = make(); await w.push(undefined); await w.push('تالف'); await w.push({ notifId: 7 });
    out.alwaysShows = w.shown.length === 3 && w.shown.every((n) => n.title === 'TAKI' && n.data.url === '/notifications' && n.tag === 'taki-generic');

    w = make(); const closed = await w.click({ data: { url: '/notifications?open=n1' } });
    const fresh = closed && w.opened.join() === '/notifications?open=n1';
    w = make([1]); await w.click({ data: { url: '/notifications?open=n1' } });
    out.click = fresh && w.focused === true && w.went.join() === '/notifications?open=n1' && w.opened.length === 0;
    w = make(); await w.click({ data: { url: 'https://evil.example/' } }); await w.click({ data: { url: '//evil.example/' } }); await w.click({});
    out.clickSafe = w.opened.join() === '/,/,/';
    return out;
}

/** قُرئ أو حُذف على جهازٍ آخر: الصفُّ وعدّادُ الجرس معاً — وما قرأته هذه الشاشةُ لا يُعدّ مرّتين. */
function elsewhereCases(patched = {}) {
    const { notificationChanged } = site({ patched }).load(ARRIVE);
    const rows = [{ id: 'a', isRead: false }, { id: 'b', isRead: true }, { id: 'c', isRead: false }];
    const see = (change) => { const r = notificationChanged(rows, change); return `${r.rows.map((n) => n.id + (n.isRead ? '✓' : '')).join(',')}${r.readElsewhere ? ' −١' : ''}`; };
    const read1 = (id, is_read = true) => ({ eventType: 'UPDATE', new: { id, is_read }, old: { id } });
    return {
        readThere: see(read1('a')) === 'a✓,b✓,c −١',
        echo: see(read1('b')) === 'a,b✓,c',
        deleted: see({ eventType: 'DELETE', old: { id: 'c' } }) === 'a,b✓ −١' && see({ eventType: 'DELETE', old: { id: 'b' } }) === 'a,c',
        other: see(read1('zz')) === 'a,b✓,c' && see(read1('a', false)) === 'a,b✓,c',
    };
}

/** لا أحدَ في الواجهة يصنع إشعارَ متصفّحٍ من الصفحة، والقناةُ اللحظيّة تمرّ بالطريق نفسِه. */
function sourceCases(patched = {}) {
    const code = (f) => (patched[f] ?? read(f)).replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
    const files = walk(ROOT, ['src'], /\.tsx?$/);
    const ctx = code('src/context/AppContext.tsx');
    return {
        noPageNotification: files.length > 200 && !files.some((f) => /new\s+(?:window\.|globalThis\.)?Notification\s*\(/.test(code(f))),
        wired: ctx.includes('onNotificationInsert: (payload) => arrive(notificationFromRow(payload.new)),') && ctx.includes('= useNotificationArrival(user?.id, listNotification);')
            && /<InAppBanner\s*\/>/.test(code('src/App.tsx')),
        badge: /onNotificationUpdate: \(payload\) => setNotifications\(prev => \{\s*const next = notificationChanged\(prev, payload\);\s*if \(next\.readElsewhere\) setNotifUnread\(c => Math\.max\(0, c - 1\)\);\s*return next\.rows;\s*\}\),/.test(ctx),
    };
}

// وعدٌ يسقط في الصفحة يُكتب في سجلّها ولا يوقفها — وفي المشاهد السليمة لا يسقط شيء (⑤).
const pageErrors = [];
process.on('unhandledRejection', (e) => { pageErrors.push(String((e && e.message) || e)); });
let done = false;
process.on('beforeExit', () => { if (!done) { console.log('\n❌ توقّف الاختبارُ قبل أن يكتمل (وعدٌ لم يُحسم)'); process.exit(1); } });
(async () => {
    const t = await tableCases();
    console.log(`① الوجهة (${TABLE.length} حالةً في كلّ موضع)`);
    check('القائمةُ تفتح ما يخصّ الإشعارَ وتُعلّمه مقروءاً', t.list, t.bad);
    check('والشريطُ أعلى الشاشة كذلك', t.banner, t.bad);
    check('🔴 وضغطةُ الجوّال كذلك — الطلبُ نفسُه لا العرض', t.phone, t.bad);

    const o = await openCases();
    console.log('\n② ضغطةُ الجوّال');
    check('ينتظر قليلاً ثمّ يفتح مرّةً واحدة، والمقروءُ لا يُعلَّم ثانيةً', o.waits && o.once && o.readStays, said(o));
    check('🔴 محذوفٌ أو لحسابٍ آخر أو بلا شبكة ⇐ القائمةُ لا شاشةٌ عالقة', o.unreadable);
    check('خرج من حسابه: يُطلب منه الدخول، ثمّ يُفتح إشعارُه', o.afterLogin);
    check('ومن سبق إلى غيره لا يُنقل', o.leftAlone && o.plainList, said(o));

    const a = await arriveCases();
    console.log('\n③ الوصولُ والتطبيقُ مفتوح');
    check('🔴 نغمةٌ وشريطٌ وسطرٌ في القائمة', a.channel && a.second, said(a));
    check('🔴 والقناةُ مقطوعة: إشعارُ الجوّال وحده يكفي', a.pushAlone, said(a));
    check('مرّةً واحدة: أيُّهما سبق، وما كتبته هذه الشاشة', a.channelFirst && a.ownEcho, said(a));
    check('🔴 ولا يظهر إشعارُ حسابٍ لمن حلّ محلّه', a.otherAccount);
    check('وما لم يُقرأ لا يُسقط شيئاً، والمغلقةُ لا تستمع', a.unreadable && a.closed, said(a));
    check('الشريطُ يختفي وحده، ويُغلق بلا فتح، ويُفتح من اللوحة، وبلغة صاحبه', a.fades && a.dismiss && a.keyboard, said(a));

    const e = elsewhereCases();
    check('🔴 ما قُرئ أو حُذف على جهازٍ آخر يُنقص عدّادَ الجرس مرّةً، وما قرأته هذه الشاشةُ لا يُعدّ ثانيةً', e.readThere && e.echo && e.deleted && e.other, said(e));

    const s = await workerCases();
    console.log('\n④ عاملُ الخدمة');
    check('🔴 يحمل المعرّفَ وحده، ولو أرسل الخادمُ غيرَه', s.carriesId && s.oldServer, said(s));
    check('🔴 طلبان على عرضٍ واحد = إشعاران', s.oneEach);
    check('ورسالةٌ فارغةٌ أو تالفة تُعرض أيضاً', s.alwaysShows);
    check('الضغطةُ تفتح الإشعار في النافذة المفتوحة أو في جديدة، ولا تخرج من الموقع', s.click && s.clickSafe, said(s));

    const c = sourceCases();
    console.log('\n⑤ المصدر');
    check('🔴 لا `new Notification()` من الصفحة في الواجهة كلّها', c.noPageNotification);
    check('والقناةُ اللحظيّة تمرّ بالطريق نفسِه', c.wired);
    check('وعدّادُ الجرس يتبع ما يُقرأ على جهازٍ آخر', c.badge);
    check('ولم يسقط وعدٌ في مشهدٍ سليم', pageErrors.length === 0, pageErrors.join(' · '));

    const breakOf = makeBreakOf(check);
    const make = (file, cases) => (name, from, to, mustFail, mustPass) => {
        if (read(file).split(from).length !== 2) throw new Error(`مرساةٌ غيرُ فريدة في ${file}: ${from}`);
        return breakOf(name, read(file), from, to, (src) => cases({ [file]: src }), mustFail, mustPass);
    };
    const paths = make(PATHS, tableCases), page = make(PAGE, tableCases), strip = make(BANNER, tableCases), openT = make(OPEN, tableCases);
    const open = make(OPEN, openCases), pageO = make(PAGE, openCases), repoO = make(REPO, openCases);
    const arr = make(ARRIVE, arriveCases), repoA = make(REPO, arriveCases), bar = make(BANNER, arriveCases), sw = make(SW, workerCases), src = make('src/context/AppContext.tsx', sourceCases);
    const there = make(ARRIVE, async (p) => elsewhereCases(p));
    const ALL = ['list', 'banner', 'phone'];
    const breaks = [
        paths('إشعارُ التاجر يفتح طلباته مشترياً', "if (audience === 'seller' || (", 'if ((', ALL),
        paths('ومتجرُ المدير نفسِه كغيره', "(audience === 'admin' && storeId === userId)", 'false', ALL),
        paths('الطلبُ يفتح ما في `actionUrl`', "    if (n.type === 'booking') {", "    const early = safeInternalPath(typeof actionUrl === 'string' ? actionUrl : null); if (early) return early;\n    if (n.type === 'booking') {", ALL),
        paths('وجهةٌ خارجيّةٌ تُفتح', "safeInternalPath(typeof actionUrl === 'string' ? actionUrl : null)", 'actionUrl', ALL),
        paths('التقييمُ بلا رقم طلبه', '${barcode ? `?barcode=${barcode}` : \'\'}', '', ALL),
        page('القائمةُ لا تُعلّم مقروءاً', 'markNotifRead(n.id);\n                                            if (dest) history.push(dest);', 'void 0;\n                                            if (dest) history.push(dest);', ['list'], ['banner', 'phone']),
        strip('الشريطُ لا يُعلّم مقروءاً', '        markNotifRead(inAppBanner.id);\n', '', ['banner'], ['list', 'phone']),
        strip('والشريطُ يبقى بعد فتحه', '    const open = () => {\n        dismissInAppBanner();\n', '    const open = () => {\n', ['banner'], ['list', 'phone']),
        openT('الجوّالُ يفتح القائمةَ دائماً', "(n && notificationPath(n, userId)) || '/notifications'", "'/notifications'", ['phone'], ['list', 'banner']),
        open('المقروءُ يُعلَّم ثانيةً', 'if (n && !n.isRead) markRead(n.id);', 'if (n) markRead(n.id);', ['readStays'], ['waits', 'unreadable']),
        open('ما لم يُقرأ يُبقي الشاشةَ عالقة', '            if (!live) return;\n', '            if (!live || !n) return;\n', ['unreadable'], ['waits']),
        open('صفحةٌ غودرت تنقل صاحبَها', 'return () => { live = false; };', '', ['leftAlone', 'once'], ['waits', 'afterLogin']),
        open('يُسأل الخادمُ بلا دخول', 'if (!id || !userId) return;', 'if (!id) return;', ['afterLogin'], ['waits', 'plainList']),
        pageO('القائمةُ تومض قبل الفتح', '|| (opening && user)) {', ') {', ['waits'], ['afterLogin']),
        pageO('ومن خرج يبقى على «جاري التحميل»', '(opening && user)', 'opening', ['afterLogin'], ['waits']),
        repoO('انقطاعُ الشبكة لا جوابَ له', '        } catch { return null; }\n    },\n\n    ', '        } catch { return new Promise(() => {}); }\n    },\n\n    ', ['unreadable'], ['waits']),
        arr('إشعارُ الجوّال لا يُسمع له', 'window.addEventListener(PUSH_ARRIVED_EVENT, onPush);', '', ['pushAlone'], ['channel', 'channelFirst']),
        arr('شريطٌ يعود بعد إغلاقه', 'if (firstBanner(n.id)) setInAppBanner(n);', 'setInAppBanner(n);', ['pushAlone', 'channelFirst'], ['channel']),
        arr('نغمتان لإشعارٍ واحد', 'if (firstTone(id)) playSound();', 'playSound();', ['pushAlone', 'channelFirst', 'ownEcho'], ['channel']),
        arr('عدّادٌ واحدٌ للاثنين', 'if (firstBanner(n.id)) setInAppBanner(n);', 'if (firstTone(n.id)) setInAppBanner(n);', ['ownEcho'], ['otherAccount']),
        arr('إشعارُ الأوّل يظهر للثاني', '        if (n.userId !== me.current) return;\n', '', ['otherAccount'], ['channel', 'pushAlone']),
        arr('والهويّةُ لحظةَ فتح الصفحة', '    useEffect(() => { me.current = userId; }, [userId]);\n', '', ['otherAccount'], ['channel', 'pushAlone']),
        arr('صفحةٌ أُغلقت تبقى تستمع', '        return () => window.removeEventListener(PUSH_ARRIVED_EVENT, onPush);\n', '', ['closed'], ['pushAlone']),
        arr('إشعارُ الصفحة قبل النغمة', '        soundNotification(n.id);\n    }, [add', "        new Notification('x'); soundNotification(n.id);\n    }, [add", ['channel', 'pushAlone'], ['otherAccount']),
        there('الصدى يُنقص العدّادَ ثانيةً', 'n.id === id && !n.isRead)', 'n.id === id)', ['echo', 'deleted'], ['readThere']),
        there('والمحذوفُ لا يُنقصه', 'const isRead = gone || ', 'const isRead = ', ['deleted'], ['readThere', 'echo']),
        there('الصفُّ يبقى غيرَ مقروء', '{ ...n, isRead }', '{ ...n }', ['readThere'], ['echo', 'other']),
        src('عدّادُ الجرس لا يعلم', 'if (next.readElsewhere) setNotifUnread(c => Math.max(0, c - 1));', '', ['badge'], ['wired', 'noPageNotification']),
        repoA('المقروءُ الفارغُ ليس «غيرَ مقروء»', 'isRead: !!n.is_read,', 'isRead: n.is_read,', ['second'], ['channel']),
        bar('شريطٌ لا يختفي', 'const t = setTimeout(() => dismissInAppBanner(), AUTO_DISMISS_MS);', 'const t = 0;', ['fades'], ['dismiss']),
        bar('الإغلاقُ يفتح', 'onClick={(e) => { e.stopPropagation(); dismissInAppBanner(); }}', 'onClick={open}', ['dismiss'], ['fades']),
        bar('عربيٌّ للإنجليزيّ', 'const title = isRTL ? inAppBanner.title.ar : inAppBanner.title.en;', 'const title = inAppBanner.title.ar;', ['keyboard'], ['fades']),
        sw('الوجهةُ من بيانات الخادم', "const url = id ? `/notifications?open=${encodeURIComponent(id)}` : '/notifications';", "const url = (payload.data && payload.data.url) || '/notifications';", ['oldServer'], ['alwaysShows']),
        sw('المعرّفُ بلا ترميز', '${encodeURIComponent(id)}', '${id}', ['carriesId'], ['oldServer']),
        sw('وسمٌ واحدٌ للجميع', "tag: id || 'taki-generic',", "tag: 'taki-generic',", ['oneEach'], ['carriesId']),
        sw('رسالةٌ تالفةٌ تُسقط العامل', 'try { payload = event.data ? event.data.json() : {}; } catch { payload = {}; }', 'payload = event.data ? event.data.json() : {};', ['alwaysShows'], ['carriesId']),
        sw('الضغطةُ تخرج من الموقع', "const url = safePath(event.notification.data && event.notification.data.url) || '/';", "const url = (event.notification.data && event.notification.data.url) || '/';", ['clickSafe'], ['click']),
        src('القناةُ تعود إلى القديم', 'onNotificationInsert: (payload) => arrive(notificationFromRow(payload.new)),', "onNotificationInsert: (payload) => { new Notification('x'); },", ['wired', 'noPageNotification']),
    ];
    console.log('\n🔨 الكسرات');
    await Promise.all(breaks.map((run) => run()));
    console.log(`\n${fail ? '❌' : '✅'} ${pass} نجح · ${fail} فشل\n`);
    done = true;
    process.exitCode = fail ? 1 : 0;
})();
