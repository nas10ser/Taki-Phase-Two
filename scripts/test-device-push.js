#!/usr/bin/env node
/**
 * «اشعارات التطبيق لا تعمل» · «المفروض تتفعل تلقائيا في التطبيق» (ناصر، ١٩ و٢١ ديسمبر ٢٠٢٦) — v17.40
 * ═════════════════════════════════════════════════════════════════
 * تسجيلُ الجوّال للإشعارات داخل تطبيقَي المتجرين: `native/devicePush.ts` ومن يناديها (`pushService`)
 * وما يراه من أغلقها (`PushOptIn`). تُشغَّل كما تُشحن على جوّالٍ وخادمٍ وهميّين بصرامة الحقيقيّين
 * (قُرئ سلوكُ الإضافة من مصدرها 8.1.3، وجرّبت الدالّتان على PostgreSQL 17.6):
 *   · رمزُ آيفون حدثٌ لا يُحفظ لمن لم يستمع بعد، ولمسةُ الإشعار تُحفظ حتى يستمع أحد.
 *   · أندرويد بلا Firebase: التسجيلُ وإلغاؤه يُسقطان التطبيقَ كلَّه، ولا يبلغ ذلك أيَّ `try` في الصفحة.
 *   · آيفون: `createChannel` غيرُ منفَّذة، ومسحُ ما عُرض يُرفض قبل أوّل تسجيل.
 *   · `device_push_claim` تردّ الزائرَ (42501) والرمزَ بغير صيغته (22023)، وتنقل الرمزَ إلى من دخل.
 *
 *   ① الجهاز: يُسأل مرّةً، ويبقى باسم من دخل وحده، ولا يصله شيءٌ بعد خروجه — ولو انقطعت الشبكة.
 *   ② الواجهة: من رفض يُقال له أين يفتحها، وتختفي البطاقةُ حين يفعل.
 *   ③ نسخةُ أندرويد: وسمُ Firebase حين تُضمّ وحدَه — يُشغَّل سكربتُ النقل نفسُه.
 * 🪤 ولكلّ فحصٍ كسرتُه في آخر الملفّ.
 */
process.exitCode = 1;
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { ROOT, read, makeLoader, live } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
const { makeClock, hold } = require('./lib/fakeClock');

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };
const said = (o) => 'سقط: ' + Object.entries(o).filter(([, v]) => v !== true).map(([k]) => k).join(' · ');

const DEV = 'src/native/devicePush.ts', PUSH = 'src/services/pushService.ts', OPT = 'src/components/PushOptIn.tsx', SYNC = 'scripts/native-sync.js';
const IOS = 'AB12'.repeat(16), IOS2 = 'CD34'.repeat(16), DROID = `eXaMple_1:APA91b${'Zz-9'.repeat(30)}`;

// ── الجوّالُ والخادم ─────────────────────────────────────────────────────
function makeWorld({ platform = 'ios', perm = 'prompt', answer = 'granted', fcm = true, token = platform === 'ios' ? IOS : DROID, native = { ios: true, android: true }, session = 'A', store = new Map(), rows = new Map(), lang = 'ar' } = {}) {
    const w = { platform, perm, answer, fcm, token, native, session, store, rows, lang, net: 'up', fails: '', takes: {}, asked: 0, calls: [], crashed: false, silent: false, shown: [], tapped: null, opened: [], arrived: [], app: null };
    const to = { registration: [], registrationError: [], pushNotificationActionPerformed: [], pushNotificationReceived: [] };
    const clock = makeClock(), { later } = clock;
    let registered = false;
    const crash = () => { w.crashed = true; return new Promise(() => {}); };
    const did = (name) => { w.calls.push(name); };
    w.plugin = {
        checkPermissions: async () => { await later(5); return { receive: w.perm }; },
        requestPermissions: async () => { w.asked++; await later(3000); w.perm = w.answer; return { receive: w.perm }; },
        addListener: async (event, fn) => {
            if (!to[event]) throw new Error(`حدثٌ لا تعرفه الإضافة: ${event}`);
            to[event].push(fn); did(`on:${event}`);
            if (event === 'pushNotificationActionPerformed' && w.tapped) { const t = w.tapped; w.tapped = null; fn(t); }
            await later(5); return { remove: async () => {} };
        },
        createChannel: async (c) => { did(`channel:${c.id}`); w.channel = c; if (platform === 'ios') throw new Error('Not available on iOS'); await later(5); },
        register: async () => {
            did('register'); if (platform === 'android' && !fcm) return crash();
            w.silent = false; clock.set(() => { registered = true; to.registration.forEach((fn) => fn({ value: w.token })); }, 200);
        },
        unregister: async () => { did('unregister'); if (platform === 'android' && !fcm) return crash(); await later(20); w.silent = true; },
        removeAllDeliveredNotifications: async () => { await later(5); if (platform === 'ios' && !registered) throw new Error('event capacitorDidRegisterForRemoteNotifications not called'); w.shown = []; },
    };
    /** وصل والتطبيقُ مفتوح: يبلغ من يستمع لحظتَها وحده (آيفون لا يحفظه لمن يأتي بعد). */
    w.arrive = (notifId) => to.pushNotificationReceived.forEach((fn) => fn({ id: 'x', title: 't', body: 'b', data: notifId === undefined ? {} : { notifId } }));
    w.tap = (notifId) => { const e = { actionId: 'tap', notification: { data: notifId === undefined ? {} : { notifId } } }; if (to.pushNotificationActionPerformed.length) to.pushNotificationActionPerformed.forEach((fn) => fn(e)); else w.tapped = e; };
    const SHAPE = { ios: /^[0-9a-f]{64,200}$/, android: /^[A-Za-z0-9_:.=-]{20,2048}$/ };
    const failed = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
    w.supabase = {
        from: (table) => {
            if (table !== 'platform_settings') throw new Error(`جدولٌ لا يخصّ الجهاز: ${table}`);
            return { select: () => ({ eq: (_c, key) => ({ maybeSingle: async () => { await later(40); return w.net === 'down' ? failed : { data: key === 'native_push' && w.native ? { value: w.native } : null, error: null }; } }) }) };
        },
        rpc: async (fn, args) => {
            const who = w.session;                       // الجلسةُ لحظةَ خروج الطلب
            did(fn); await later(w.takes[fn] ?? 60);
            if (w.net === 'hang') return new Promise(() => {});
            if (w.fails === fn) return failed;
            if (w.net === 'down') return failed;
            const refuse = (code, message) => ({ data: null, error: { code, message } });
            if (fn === 'device_push_claim') {
                if (Object.keys(args).some((k) => !['p_token', 'p_platform', 'p_app_version'].includes(k))) return refuse('PGRST202', 'function not found');
                if (!who) return refuse('42501', 'AUTH_REQUIRED');
                if (!SHAPE[args.p_platform]?.test(args.p_token)) return refuse('22023', 'BAD_TOKEN');
                rows.set(args.p_token, { user: who, platform: args.p_platform, version: args.p_app_version });
                if (w.loseAnswer) return failed;         // كُتب الصفُّ وضاع الجواب
            } else if (fn === 'device_push_release') rows.delete(args.p_token);
            else return refuse('PGRST202', 'function not found');
            return { data: null, error: null };
        },
    };
    const meta = { 'meta[name="taki-version"]': '17.40', ...(fcm && platform === 'android' ? { 'meta[name="taki-fcm"]': '1' } : {}) };
    const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
    const seen = {};
    const document = { documentElement: { get lang() { return w.lang; } }, visibilityState: 'visible', querySelector: (s) => (meta[s] ? { getAttribute: () => meta[s] } : null),
        addEventListener: (t, fn) => { (seen[t] ||= new Set()).add(fn); }, removeEventListener: (t, fn) => { seen[t]?.delete(fn); } };
    w.comeBack = () => { (seen.visibilitychange || new Set()).forEach((fn) => fn()); };
    w.globals = {
        document, localStorage, navigator: { userAgent: 'app' }, window: { localStorage, dispatchEvent: (e) => { w.arrived.push(`${e.type}=${e.detail}`); } },
        globalThis: Object.create(globalThis, { localStorage: { value: localStorage }, Capacitor: { value: { isNativePlatform: () => true, getPlatform: () => platform } } }),
        setTimeout: clock.set, clearTimeout: clock.clear,
    };
    /** أُغلق التطبيقُ وفُتح: مستمعوه يضيعون، والجوّالُ وخزنتُه والخادمُ يبقون. */
    w.reopen = () => { registered = false; Object.values(to).forEach((l) => l.splice(0)); };
    w.ask = clock.ask; w.run = clock.run;
    w.rest = () => clock.run(2000);
    return w;
}
const logger = { logger: { warn() {}, error() {}, info() {}, debug() {} } };
const app = (o, patched = {}) => {
    const w = o.plugin ? o : makeWorld(o);
    w.reopen();
    const client = { supabase: w.supabase, storedTokens: () => (w.session ? { uid: w.session } : null) };
    w.load = makeLoader({ stubs: { '@capacitor/push-notifications': { PushNotifications: w.plugin }, supabaseClient: client, 'services/supabaseClient': client, 'utils/logger': logger, 'context/AppContext': { useApp: () => w.app } }, globals: w.globals, patched });
    w.dev = w.load(DEV);
    w.ensure = (id = 'A') => w.ask(w.dev.ensure(id));
    w.leave = () => w.ask(w.dev.leave());
    return w;
};
const owner = (w, token = w.token) => w.rows.get(w.platform === 'ios' ? token.toLowerCase() : token)?.user ?? null;
const count = (w, name) => w.calls.filter((c) => c === name).length;

// ── ① الجهاز ───────────────────────────────────────────────────────────
const deviceCases = async (src = read(DEV)) => {
    const at = (o) => app(o, { [DEV]: src });
    const out = {};

    let w = at({}); const first = await w.ensure(); await w.rest();
    const row = w.rows.get(IOS.toLowerCase());
    out.registers = first === 'on' && w.asked === 1 && w.rows.size === 1 && row?.user === 'A' && row.version === '17.40' && row.platform === 'ios';
    w.rows.clear(); const second = await w.ensure(); await w.rest();
    out.everyOpen = second === 'on' && w.asked === 1 && owner(w) === 'A' && count(w, 'on:registration') === 1;

    w = at({ platform: 'android' }); await w.ensure(); await w.rest();
    out.android = owner(w) === 'A' && w.rows.has(DROID) && w.calls.indexOf('channel:taki') >= 0 && w.calls.indexOf('channel:taki') < w.calls.indexOf('register') && w.channel?.importance === 4 && /[\u0600-\u06FF]/.test(w.channel.name);
    w = at({ platform: 'android', lang: 'en' }); await w.ensure(); await w.rest();
    out.channelName = !!w.channel?.name && !/[\u0600-\u06FF]/.test(w.channel.name);

    w = at({ answer: 'denied' }); const no = await w.ensure(), again = await w.ensure();
    const maybe = at({ platform: 'android', perm: 'prompt-with-rationale' });
    out.refusedOnce = no === 'denied' && again === 'denied' && w.asked === 1 && !w.calls.includes('register') && (await maybe.ensure()) === 'denied' && maybe.asked === 0;

    // خادمٌ لا يُرسل بعد، أو لا يُرسل إلى هذه المنصّة، أو لم يُقرأ جوابُه: لا يُسأل أحدٌ عن إذنٍ لا يصل به شيء
    const quiet = await Promise.all([{ native: null }, { native: {} }, { native: { android: true } }, { native: { ios: 'true' } }, { net: 'down' }].map(async (o) => {
        const v = at(o); if (o.net) v.net = o.net;
        return (await v.ensure()) === 'off' && v.asked === 0 && !v.calls.length;
    }));
    out.asksOnlyWhenItSends = quiet.every(Boolean);

    // أندرويد بُني بلا Firebase
    w = at({ platform: 'android', fcm: false, perm: 'granted', store: new Map([['taki_push_token', DROID]]) });
    const off = await w.ensure(); w.net = 'down'; await w.leave();
    out.noFirebaseNoCrash = off === 'off' && !w.crashed;

    // خروجٌ ثمّ دخولٌ بحسابٍ آخر
    w = at({}); await w.ensure(); await w.rest(); w.shown = ['طلبك جاهز'];
    await w.leave(); w.session = null;
    out.leaves = w.rows.size === 0 && w.shown.length === 0 && !w.store.has('taki_push_token') && !w.silent;
    w.session = 'B'; await w.ensure('B'); await w.rest();
    out.nextAccount = owner(w) === 'B' && w.rows.size === 1 && w.asked === 1;

    // خروجٌ قبل أن يُسجَّل الجهازُ في هذه الفتحة (أُوقف الإرسالُ من الخادم): آيفون يرفض مسحَ المعروض، والصفُّ يُمحى
    w = at({ native: null, store: new Map([['taki_push_token', 'ab'.repeat(32)]]), rows: new Map([['ab'.repeat(32), { user: 'A' }]]) });
    await w.ensure(); const left = await w.leave();
    out.leavesUnregistered = left === undefined && w.rows.size === 0 && !w.store.has('taki_push_token');

    // دخل الثاني ولم يمرّ خروجُ الأوّل بنا (جلسةٌ انتهت): الرمزُ لحسابٍ واحد
    w = at({}); await w.ensure(); await w.rest(); w.session = 'B'; await w.ensure('B'); await w.rest();
    out.handedOver = owner(w) === 'B' && w.rows.size === 1;

    // رمزٌ يصل بعد أن تبدّلت الجلسة (المديرُ صار يتصفّح كحسابٍ آخر): لا يُسجَّل جهازُه لغيره
    w = at({}); const on = hold(w.dev.ensure('A')); await w.run(3100); w.session = 'X'; await w.ask(on); await w.rest();
    out.neverForAnother = w.rows.size === 0;

    // خرج وهو يُجيب عن السؤال
    w = at({}); const asking = hold(w.dev.ensure('A')); await w.run(1000); const gone = hold(w.dev.leave()); w.session = null; await w.ask(Promise.all([asking, gone])); await w.rest();
    out.leftWhileAsking = w.rows.size === 0 && !w.calls.includes('register');

    // خروجٌ والتسجيلُ في الطريق: المحوُ لا يسبقه
    w = at({}); w.takes.device_push_claim = 400; await w.ensure(); await w.run(250); await w.leave(); await w.rest();
    out.leaveWaitsClaim = count(w, 'device_push_claim') === 1 && w.rows.size === 0 && !w.store.has('taki_push_token');

    // تسجيلٌ كُتب وضاع جوابُه: له ما يمحوه
    w = at({}); w.loseAnswer = true; await w.ensure(); await w.rest(); w.loseAnswer = false; await w.leave();
    out.lostAnswer = count(w, 'device_push_claim') === 1 && w.rows.size === 0;

    // بدّلت أبل رمزَ الجهاز
    w = at({}); await w.ensure(); await w.rest(); w.token = IOS2; await w.ensure(); await w.rest();
    out.newToken = owner(w) === 'A' && !w.rows.has(IOS.toLowerCase()) && w.rows.size === 1;

    // خروجٌ بلا شبكة: يصمت الجهازُ نفسُه، ويُكمَل المحوُ عند أوّل فتحٍ بعده
    w = at({}); await w.ensure(); await w.rest(); w.net = 'down'; await w.leave(); w.session = null;
    const mute = w.silent && w.rows.size === 1; w.net = 'up';
    app(w, { [DEV]: src }).dev.start(() => {}); await w.rest();
    out.offlineLeave = mute && w.rows.size === 0 && !w.store.has('taki_push_token');
    // وخادمٌ لا يُجيب لا يحبس الخروج
    w = at({}); await w.ensure(); await w.rest(); w.net = 'hang';
    out.hangingServer = (await w.leave()) === undefined && w.silent;
    // ومن له حسابٌ على الجهاز لا يُمحى رمزُه عند الإقلاع
    w = at({}); await w.ensure(); await w.rest(); w.dev.start(() => {}); await w.rest();
    out.bootKeeps = owner(w) === 'A' && !w.silent;

    // اللمس
    w = at({}); w.dev.start((p) => w.opened.push(p)); w.tap('n1 &?'); w.tap('n1 &?'); w.tap('n2'); w.tap(undefined);
    out.tap = w.opened.join(' ') === '/notifications?open=n1%20%26%3F /notifications?open=n2 /notifications';
    w = at({}); w.tap('n3'); w.dev.start((p) => w.opened.push(p));
    out.coldTap = w.opened.join() === '/notifications?open=n3';
    // وصل والتطبيقُ مفتوح: يُبلَّغ به الموقعُ ليعرضه (والرسالةُ بلا معرّفٍ لا تعني إشعاراً عنده)
    w = at({}); w.dev.start(() => {}); w.arrive('n4'); w.arrive(undefined);
    out.arrives = w.arrived.join() === 'taki:push-arrived=n4';
    return out;
};

// ── ② الواجهة ──────────────────────────────────────────────────────────
const screenCases = async (src = {}) => {
    const out = {};
    const show = (o, place = 'orders', lang = 'ar') => {
        const w = app(o, src);
        w.app = { user: { id: 'A' }, language: lang, impersonating: null, platformSettings: { deliveryEnabled: false }, customAlert: async () => {} };
        w.push = w.load(PUSH).pushService;
        w.ui = live(w.load(OPT).default, { place });
        return w;
    };
    const TITLE = { ar: 'إشعارات تاكي مغلقة في جوالك', en: 'TAKI notifications are off on your phone' };

    // يُسأل من تلقاء نفسه بعد الدخول، ولا بطاقةَ لمن أذِن
    let w = show({}); const on = await w.ask(w.push.ensure('A')); await w.rest(); w.ui.draw();
    out.automatic = on === true && owner(w) === 'A' && w.asked === 1 && w.push.status() === 'unsupported' && w.ui.text() === '';

    // رفض وصفحتُه مفتوحة: البطاقةُ تظهر وحدها، بلا زرٍّ لا يعمل، وفيها أين تُفتح
    const seen = [];
    for (const lang of ['ar', 'en']) for (const place of ['orders', 'store', 'inbox']) {
        w = show({ answer: 'denied' }, place, lang); const before = w.ui.text();
        const said1 = await w.ask(w.push.ensure('A')); w.ui.draw(); const t = w.ui.text();
        seen.push(before === '' && said1 === false && w.push.status() === 'app-denied' && t.includes(TITLE[lang])
            && (lang === 'ar' ? /الإشعارات ← تاكي/.test(t) && /والتطبيق مغلق/.test(t) && !/الموقع/.test(t) : /Notifications → TAKI/.test(t) && /app closed/.test(t) && !/site/.test(t) && !/[\u0600-\u06FF]/.test(t))
            && w.ui.buttons(lang === 'ar' ? 'تفعيل الإشعارات' : 'Enable notifications').length === 0);
    }
    out.refusedIsTold = seen.length === 6 && seen.every(Boolean);

    // فتحها في إعدادات الجوّال وعاد
    w = show({ answer: 'denied' }); await w.ask(w.push.ensure('A')); w.ui.draw(); w.perm = 'granted';
    w.comeBack(); await w.rest(); w.ui.draw();
    out.comesBack = w.ui.text() === '' && owner(w) === 'A' && w.asked === 1 && w.push.status() === 'unsupported';

    // من أغلق الصفحةَ لا يُنادى بعدها
    w = show({}); let told = 0; const stop = w.push.watch(() => { told++; });
    await w.ask(w.push.ensure('A')); const once = told; stop(); await w.ask(w.push.ensure('A'));
    const page = app({}, src); let open = 0;
    page.app = w.app; page.push = page.load(PUSH).pushService;
    const watch = page.push.watch; page.push.watch = (f) => { const end = watch(f); open++; return () => { open--; end(); }; };
    const seenOpen = live(page.load(OPT).default, { place: 'orders' }); const during = open; seenOpen.close();
    out.stopsWatching = once === 1 && told === 1 && during === 1 && open === 0;

    // الخروجُ والدخولُ يمرّان بها: لا يسبق تسجيلُ الداخل محوَ الخارج
    w = show({}); await w.ask(w.push.ensure('A')); await w.rest();
    const leaving = w.push.unsubscribe(); w.session = 'B'; const back = w.push.ensure('B'); await w.ask(Promise.all([leaving, back])); await w.rest();
    out.quickSwitch = owner(w) === 'B' && w.rows.size === 1 && !w.silent;
    // وخروجٌ لم يبلغ الخادمَ يُصمت الجهاز: لا يُصمته بعد أن سُجّل للداخل
    w = show({}); await w.ask(w.push.ensure('A')); await w.rest(); w.fails = 'device_push_release'; w.takes.device_push_release = 1500;
    const slow = w.push.unsubscribe(); w.session = 'B'; const next = w.push.ensure('B'); await w.ask(Promise.all([slow, next])); await w.rest();
    out.lateSilence = owner(w) === 'B' && w.rows.size === 1 && !w.silent;
    w = show({}); await w.ask(w.push.ensure('A')); await w.rest(); await w.ask(w.push.unsubscribe());
    out.logoutReaches = w.rows.size === 0 && w.push.status() === 'unsupported';
    // وما يرمي داخل الإضافة لا يصل من نادى
    w = show({}); w.plugin.checkPermissions = async () => { throw new Error('الإضافةُ غيرُ مركَّبة'); };
    out.neverThrows = (await w.ask(w.push.ensure('A'))) === false;
    // ولا يُسأل المتصفّحُ عن شيءٍ داخل التطبيق
    out.webUntouched = (await w.ask(w.push.enable('A'))) === 'unsupported';
    return out;
};

// ── ③ نسخةُ أندرويد ─────────────────────────────────────────────────────
const PAGE = '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; connect-src \'self\'; frame-src \'self\'"><meta name="viewport" content="width=device-width"></head><body><script src="/TAKI.0a1b2c3d.js"></script></body></html>';
const syncCases = (src = read(SYNC)) => {
    const run = (withFirebase) => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-sync-'));
        const put = (f, body, mode) => { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body, { mode }); return p; };
        put('scripts/native-sync.js', src); put('scripts/lib/parcelEnv.js', read('scripts/lib/parcelEnv.js')); put('dist/index.html', PAGE);
        for (const at of ['ios/App/App/public', 'android/app/src/main/assets/public']) { put(`${at}/index.html`, PAGE); put(`${at}/TAKI.0a1b2c3d.js`, '"https://db.example"'); }
        put('bin/npx', '#!/bin/sh\nexit 0\n', 0o755);     // `cap sync` وحده: ينقل الحزمةَ، وقد نُقلت أعلاه
        if (withFirebase) put('android/app/google-services.json', '{}');
        const r = spawnSync(process.execPath, [path.join(dir, 'scripts/native-sync.js')], { env: { ...process.env, SUPABASE_URL: 'https://db.example', PATH: `${path.join(dir, 'bin')}:${process.env.PATH}` }, encoding: 'utf8' });
        const has = (f) => (fs.readFileSync(path.join(dir, f), 'utf8').match(/<meta name="taki-fcm" content="1">/g) || []).length;
        const got = { ok: r.status === 0, android: has('android/app/src/main/assets/public/index.html'), ios: has('ios/App/App/public/index.html') };
        fs.rmSync(dir, { recursive: true, force: true });
        return got;
    };
    const plain = run(false), fire = run(true);
    return { withoutFirebase: plain.ok && plain.android === 0 && plain.ios === 0, withFirebase: fire.ok && fire.android === 1 && fire.ios === 0 };
};
/** ملفُّ Firebase يُوضع قبل النقل، ومعرّفُ القناة واحدٌ في المواضع الثلاثة، والشاشةُ وحدها تُنبّه والتطبيقُ مفتوح. */
const YML = '.github/workflows/build-android.yml', MANIFEST = 'android/app/src/main/AndroidManifest.xml', CONFIG = 'capacitor.config.ts', SENDER = 'supabase/functions/send-push/index.ts', SCENE = 'ios/App/App/SceneDelegate.swift', CAP = 'src/native/capacitor.ts';
const packageCases = (src = {}) => {
    const at = (f) => src[f] ?? read(f);
    const yml = at(YML).replace(/^\s*#.*$/gm, ''), xml = at(MANIFEST).replace(/<!--[\s\S]*?-->/g, ''), swift = at(SCENE).replace(/^\s*\/\/.*$/gm, '');
    const metaOf = (name) => (xml.match(new RegExp(`com\\.google\\.firebase\\.messaging\\.${name}"\\s+android:(?:resource|value)="([^"]+)"`)) || [])[1];
    const fileOf = (ref) => (ref || '').startsWith('@drawable/') && fs.existsSync(path.join(ROOT, `android/app/src/main/res/drawable/${ref.slice(10)}.xml`));
    const boot = (at(CAP).match(/export async function initNative[\s\S]*?(?=\nexport )/) || [''])[0];
    return {
        firebaseFirst: yml.indexOf('google-services.json') > 0 && yml.indexOf('google-services.json') < yml.indexOf('node scripts/native-sync.js'),
        oneChannel: metaOf('default_notification_channel_id') === 'taki' && /id: 'taki',/.test(at(DEV)) && /channel_id: 'taki'/.test(at(SENDER)),
        androidLook: fileOf(metaOf('default_notification_icon')) && new RegExp(`name="${(metaOf('default_notification_color') || '').replace('@color/', '')}"`).test(read('android/app/src/main/res/values/colors.xml')),
        noDoubleBanner: /PushNotifications: \{\s*(?:\/\/[^\n]*\n\s*)*presentationOptions: \[\],/.test(at(CONFIG)),
        coldStart: swift.indexOf('SceneDelegateProxy.shared.scene(scene, willConnectTo') > 0
            && swift.indexOf('if let response = connectionOptions.notificationResponse {') > swift.indexOf('SceneDelegateProxy.shared.scene(scene, willConnectTo')
            && /pushNotificationHandler\?\.didReceive\(response: response\)/.test(swift),
        startsAtBoot: /void import\('\.\/devicePush'\)\.then\(\(m\) => m\.start\(opts\.onDeepLink\)\)/.test(boot),
        lazy: !/^import .*devicePush/m.test(at(PUSH) + at(CAP)) && !/^import .*@capacitor\/push-notifications/m.test(at(PUSH) + at(CAP)),
    };
};

let done = false;
process.on('beforeExit', () => { if (!done) { console.error('❌ توقّف الاختبارُ قبل آخره: وعدٌ لم يُحسم'); process.exit(1); } });
(async () => {
    const d = await deviceCases();
    console.log('① الجهاز');
    check('🔴 يُسأل من تلقاء نفسه مرّةً، ويُسجَّل باسم من دخل — وكلُّ فتحٍ يُبقيه حيّاً', d.registers && d.everyOpen, said(d));
    check('أندرويد: الرمزُ كما هو، والقناةُ قبل التسجيل وباسمٍ من لغة صاحبه', d.android && d.channelName, said(d));
    check('من رفض لا يُسأل ثانيةً ولا يُسجَّل', d.refusedOnce);
    check('🔴 ولا يُسأل أحدٌ قبل أن يستطيع الخادمُ الإرسال', d.asksOnlyWhenItSends);
    check('🔴 أندرويد بلا Firebase: لا نداءَ يُسقط التطبيق', d.noFirebaseNoCrash);
    check('🔴 الخروجُ يمحو تسجيلَ الجهاز وما عُرض عليه، ومن يدخل بعده يُسجَّل بلا سؤال', d.leaves && d.nextAccount && d.leavesUnregistered, said(d));
    check('🔴 والرمزُ لحسابٍ واحد: ينتقل إلى الداخل، ولا يُسجَّل لمن ليست الجلسةُ له', d.handedOver && d.neverForAnother, said(d));
    check('خروجٌ في منتصف السؤال أو التسجيل: لا يبقى صفّ', d.leftWhileAsking && d.leaveWaitsClaim && d.lostAnswer, said(d));
    check('رمزٌ بدّلته أبل: الجديدُ وحده', d.newToken);
    check('🔴 خروجٌ بلا شبكة: يصمت الجهازُ، ويُكمَل المحوُ عند أوّل فتح', d.offlineLeave && d.hangingServer, said(d));
    check('والإقلاعُ لا يمسّ جهازَ من هو داخلُ حسابه', d.bootKeeps);
    check('اللمسُ يفتح الإشعارَ نفسَه مرّةً واحدة — والتطبيقُ مفتوحٌ أو مغلق', d.tap && d.coldTap, said(d));
    check('🔴 وما وصل والتطبيقُ مفتوح يُبلَّغ به الموقع', d.arrives);

    const s = await screenCases();
    console.log('\n② الواجهة');
    check('🔴 من أذِن لا يرى شيئاً: التسجيلُ تلقائيّ', s.automatic, said(s));
    check('🔴 ومن رفض تظهر له في مكانها أين يفتحها، بلا زرٍّ لا يعمل — في المواضع الثلاثة بلغتين', s.refusedIsTold, said(s));
    check('ومن فتحها وعاد: تختفي البطاقةُ ويُسجَّل جهازُه', s.comesBack && s.stopsWatching, said(s));
    check('الخروجُ يبلغ الجهاز، وخروجٌ ودخولٌ متلاصقان: الجهازُ للداخل وحده ولا يصمت', s.logoutReaches && s.quickSwitch && s.lateSilence, said(s));
    check('ولا يرمي، ولا يُسأل المتصفّحُ عن شيءٍ داخل التطبيق', s.neverThrows && s.webUntouched, said(s));

    const y = syncCases(), k = packageCases();
    console.log('\n③ نسختا المتجرين');
    check('🔴 وسمُ Firebase في صفحة أندرويد حين يوجد ملفُّها وحده', y.withoutFirebase && y.withFirebase, said(y));
    check('ويُوضع ملفُّها قبل نقل الصفحة', k.firebaseFirst);
    check('القناةُ «taki» في التطبيق والبيان والمُرسِل، والأيقونةُ واللونُ موجودان', k.oneChannel && k.androidLook, said(k));
    check('والتطبيقُ مفتوحٌ لا يُنبّه النظامُ فوق شريط الموقع', k.noDoubleBanner);
    check('لمسةٌ أقلعت آيفون تصل الصفحة، والاستماعُ يبدأ عند الإقلاع', k.coldStart && k.startsAtBoot, said(k));
    check('ولا يُنزّل زائرُ الموقع شيئاً من هذا', k.lazy);

    const breakOf = makeBreakOf(check);
    const once = (file, from) => { const n = read(file).split(from).length - 1; if (n !== 1) check(`المرساةُ «${from.slice(0, 50)}» موجودةٌ مرّةً في ${file}`, false, `وُجدت ${n}`); };
    const dev = (name, from, to, mustFail, mustPass) => { once(DEV, from); return breakOf(name, read(DEV), from, to, deviceCases, mustFail, mustPass); };
    const scr = (file) => (name, from, to, mustFail, mustPass) => { once(file, from); return breakOf(name, read(file), from, to, (src) => screenCases({ [file]: src }), mustFail, mustPass); };
    const svc = scr(PUSH), opt = scr(OPT);
    const pack = (file) => (name, from, to, mustFail, mustPass) => { once(file, from); return breakOf(name, read(file), from, to, (src) => packageCases({ [file]: src }), mustFail, mustPass); };
    const REGISTER = '    await PushNotifications.register();\n', whole = read(DEV);
    const listen = whole.slice(whole.indexOf('    if (!listening) {'), whole.indexOf("    return 'on';\n", whole.indexOf(REGISTER)));
    const breaks = [
        dev('التسجيلُ قبل الاستماع', listen, `    await PushNotifications.register();\n    await new Promise((r) => { setTimeout(r, 500); });\n${listen.replace(REGISTER, '')}`, ['registers'], ['refusedOnce', 'tap']),
        dev('مستمعٌ جديدٌ في كلّ فتح', '    if (!listening) {', '    if (listening || !listening) {', ['everyOpen'], ['registers']),
        dev('رمزُ آيفون كما وصل', "platform === 'ios' ? value.toLowerCase() : value", 'value', ['registers'], ['android']),
        dev('ورمزُ أندرويد يُصغَّر', "platform === 'ios' ? value.toLowerCase() : value", 'value.toLowerCase()', ['android'], ['registers']),
        dev('القناةُ بعد التسجيل', "    if (nativePlatform() === 'android') {", "    await PushNotifications.register();\n    if (nativePlatform() === 'android') {", ['android'], ['refusedOnce']),
        dev('والقناةُ على آيفون', "    if (nativePlatform() === 'android') {", '    {', ['registers'], ['android']),
        dev('اسمُ القناة عربيٌّ للجميع', "name: en ? 'Orders and alerts' : ", "name: en ? 'الطلبات' : ", ['channelName'], ['android']),
        dev('يُعيد سؤالَ من رفض', "if (receive === 'prompt')", "if (receive !== 'granted')", ['refusedOnce'], ['registers']),
        dev('يُسجّل من رفض', "if (receive !== 'granted') return 'denied';", '', ['refusedOnce'], ['registers']),
        dev('يسأل والخادمُ لا يُرسل', '!canRegister() || !(await serverSends())', '!canRegister()', ['asksOnlyWhenItSends'], ['registers', 'noFirebaseNoCrash']),
        dev('أيُّ قيمةٍ تعني «يُرسل»', '?.[nativePlatform()] === true', '?.[nativePlatform()] != null', ['asksOnlyWhenItSends'], ['registers']),
        dev('أندرويد يُسجَّل بلا Firebase', '!canRegister() || !(await serverSends())', '!(await serverSends())', ['noFirebaseNoCrash'], ['registers']),
        dev('ويُلغى تسجيلُه بلا Firebase', 'else if (canRegister()) await', 'else await', ['noFirebaseNoCrash'], ['offlineLeave']),
        dev('المعروضُ يبقى بعد الخروج', '        await PushNotifications.removeAllDeliveredNotifications().catch(() => {});\n', '', ['leaves'], ['nextAccount']),
        dev('ورفضُ مسحِه يوقف المحو', 'removeAllDeliveredNotifications().catch(() => {});', 'removeAllDeliveredNotifications();', ['leavesUnregistered'], ['leaves']),
        dev('الخروجُ لا يمحو الصفّ', "if (await call('device_push_release', { p_token: token })) lsRemove(TOKEN_KEY);", 'if (token) lsRemove(TOKEN_KEY);', ['leaves', 'leaveWaitsClaim', 'offlineLeave'], ['registers']),
        dev('يُسجَّل لمن ليست الجلسةُ له', "if (!owner || storedTokens()?.uid !== owner) return;", 'if (!owner) return;', ['neverForAnother'], ['registers']),
        dev('يُسجَّل من خرج وهو يُجيب', "    if (owner !== userId) return 'off';   // خرج وهو يُجيب\n", '', ['leftWhileAsking'], ['registers']),
        dev('المحوُ يسبق التسجيل', '    const done = turn.then(job);', '    const done = Promise.resolve().then(job);', ['leaveWaitsClaim'], ['registers']),
        dev('الرمزُ يُحفظ بعد الجواب وحده', "    lsSet(TOKEN_KEY, token);   // قبل النداء: تسجيلٌ نجح وضاع جوابُه يبقى له ما يمحوه\n    await call(", "    if (await call('device_push_claim', { p_token: token, p_platform: platform, p_app_version: '17.40' })) lsSet(TOKEN_KEY, token);\n    if (!token) await call(", ['lostAnswer'], ['registers', 'leaves']),
        dev('الرمزُ القديم يبقى', "    if (before && before !== token) await call('device_push_release', { p_token: before });\n", '', ['newToken'], ['registers']),
        dev('والرمزُ نفسُه يُمحى بعد تسجيله', 'if (before && before !== token)', 'if (before)', ['everyOpen'], ['registers', 'newToken']),
        dev('خروجٌ بلا شبكةٍ ينسى الرمز', 'else if (canRegister()) await PushNotifications.unregister();   // يصمت الجهازُ نفسُه حتى يُمحى رمزُه', 'else lsRemove(TOKEN_KEY);', ['offlineLeave'], ['leaves']),
        dev('والإقلاعُ لا يُكمله', '    if (!storedTokens()) void leave();\n', '', ['offlineLeave'], ['leaves', 'bootKeeps']),
        dev('أو يمحو جهازَ من هو داخل', 'if (!storedTokens()) void leave();', 'void leave();', ['bootKeeps'], ['offlineLeave']),
        dev('نداءٌ بلا سقف', 'withTimeout(supabase.rpc(fn, args), CALL_CAP_MS)', 'supabase.rpc(fn, args)', ['hangingServer'], ['leaves']),
        dev('اللمسةُ تُفتح مرّتين', '        if (id && id === last) return;    // لمسةٌ أقلعت آيفون قد تصل من بابين (`SceneDelegate.swift`)\n', '', ['tap'], ['coldTap']),
        dev('المعرّفُ بلا ترميز', 'open=${encodeURIComponent(id)}', 'open=${id}', ['tap'], ['coldTap']),
        dev('ما وصل والتطبيقُ مفتوح يضيع', "if (id) window.dispatchEvent(new CustomEvent(PUSH_ARRIVED_EVENT, { detail: id }));", '', ['arrives'], ['tap']),

        svc('الرفضُ لا يُعرف', "appDenied = answer === 'denied';", 'appDenied = false;', ['refusedIsTold'], ['automatic']),
        svc('ويُعرف ولا تُخبَر الشاشة', '            watchers.forEach((tell) => tell());\n', '', ['refusedIsTold', 'comesBack'], ['automatic']),
        svc('ومن أغلق الصفحةَ يبقى مراقِباً', 'return () => { watchers.delete(tell); };', 'return () => {};', ['stopsWatching'], ['automatic', 'refusedIsTold']),
        opt('والشاشةُ لا توقف مراقبتَها', '        return pushService.watch(show);\n', '        pushService.watch(show);\n', ['stopsWatching'], ['automatic', 'refusedIsTold']),
        svc('الداخلُ لا ينتظر الخارج', "            if (leaving) await leaving;\n            const answer", '            const answer', ['lateSilence'], ['automatic']),
        svc('الخروجُ لا يصل القناة', 'if (isNative()) { await (await inApp()).leave(); return; }', 'if (isNative()) return;', ['logoutReaches'], ['automatic', 'refusedIsTold']),
        svc('ما يرمي يصل من نادى', '        } catch { return false; /* صامتة عمداً: لم يطلبها أحدٌ بضغطة */ }', '        } catch (e) { throw e; }', ['neverThrows'], ['automatic']),
        opt('بطاقةُ التطبيق تُعامَل كالمتصفّح', "const denied = state === 'denied' || inApp;", "const denied = state === 'denied';", ['refusedIsTold'], ['automatic']),
        opt('ولا تسمع الجواب', '        return pushService.watch(show);\n', '', ['refusedIsTold'], ['automatic']),
        opt('ولا تسأل عند العودة', "        document.addEventListener('visibilitychange', again);\n", '', ['comesBack'], ['refusedIsTold']),
        opt('وتقول «الموقع» داخل التطبيق', "(inApp ? 'والتطبيق مغلق' : 'والموقع مغلق')", "'والموقع مغلق'", ['refusedIsTold'], ['comesBack']),

        breakOf('أندرويد لا يُوسَم أبداً', read(SYNC), "fs.existsSync(path.join(ROOT, 'android/app/google-services.json')) && fs.existsSync(androidPage)", 'false', syncCases, ['withFirebase'], ['withoutFirebase']),
        breakOf('ويُوسَم دائماً', read(SYNC), "fs.existsSync(path.join(ROOT, 'android/app/google-services.json')) && fs.existsSync(androidPage)", 'fs.existsSync(androidPage)', syncCases, ['withoutFirebase'], ['withFirebase']),
        pack(CONFIG)('شريطان لإشعارٍ واحد', 'presentationOptions: [],', "presentationOptions: ['alert', 'sound'],", ['noDoubleBanner'], ['oneChannel']),
        pack(MANIFEST)('قناةٌ أخرى في البيان', 'default_notification_channel_id" android:value="taki"', 'default_notification_channel_id" android:value="orders"', ['oneChannel'], ['androidLook']),
        pack(MANIFEST)('أيقونةٌ غيرُ موجودة', '@drawable/ic_stat_taki', '@drawable/ic_none', ['androidLook'], ['oneChannel']),
        pack(SCENE)('لمسةُ الإقلاع تضيع', 'if let response = connectionOptions.notificationResponse {', 'if let response = Optional<UNNotificationResponse>.none {', ['coldStart'], ['startsAtBoot']),
        pack(CAP)('لا أحدَ يستمع للّمس', "void import('./devicePush').then((m) => m.start(opts.onDeepLink))", "void import('./devicePush').then(() => {})", ['startsAtBoot'], ['coldStart']),
    ];
    console.log('\n🔨 الكسرات');
    await Promise.all(breaks.map((run) => run()));       // كلُّ كسرةٍ في جوّالٍ وخادمٍ يخصّانها
    console.log(`\n${fail ? '❌' : '✅'} ${pass} نجح · ${fail} فشل\n`);
    done = true;
    process.exitCode = fail ? 1 : 0;
})();
