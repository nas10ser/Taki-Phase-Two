#!/usr/bin/env node
/**
 * «احذف اشعارات الجوال المفروض تتفعل تلقائيا في التطبيق» (ناصر، ٢١ ديسمبر ٢٠٢٦) — v17.39
 * ═════════════════════════════════════════════════════════════════════════════════════
 * تُشغَّل الوحداتُ كما تُشحن على متصفّحٍ وخادمٍ وهميّين صرامتُهما صرامةُ الحقيقيّين:
 *   · `subscribe` بلا إذنٍ ممنوحٍ يُرفض، وسؤالُ الإذن بلا ضغطةٍ يُعدّ مخالفة.
 *   · `serviceWorker.ready` لا تُحسم أبداً حين لا عاملَ مفعَّل.
 *   · الجدولُ يردّ `42501` حين يكون عنوانُ الجهاز لحسابٍ آخر، ولا يحذف إلّا صفوفَ صاحب الجلسة —
 *     قِيس على PostgREST وPostgreSQL حقيقيّين (٢٤ ديسمبر ٢٠٢٦): ‎403 برمز 42501، وصفُّ الأوّل باقٍ.
 *
 *   ① الخدمة: من أذِن مرّةً يبقى مشتركاً باسم الداخل — بعد خروجٍ ودخول، وعلى جهازٍ تداوله حسابان.
 *   ② الدعوة: ضغطةٌ واحدةٌ ثمّ تختفي، ولا تُعرض لمن لا تنفعه.
 *   ③ تطبيقُ المتجر: لا دعوةَ إلى «ثبّت تاكي» لمن يستعمل تاكي المثبَّت، وروابطُ الوثائق تفتح.
 * 🪤 ولكلّ فحصٍ كسرتُه في آخر الملفّ — تُعيد العيبَ نفسَه فيسقط هو.
 */
process.exitCode = 1;
const { read, makeLoader, live } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };
const all = (o) => Object.values(o).every((v) => v === true);
const said = (o) => 'سقط: ' + Object.entries(o).filter(([, v]) => v !== true).map(([k]) => k).join(' · ');
const code = (src) => src.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');

const PUSH = 'src/services/pushService.ts', OPT = 'src/components/PushOptIn.tsx', INSTALL = 'src/components/InstallPrompt.tsx';
const LINKS = 'src/native/siteLinks.ts', APP = 'src/context/AppContext.tsx', CAP = 'src/native/capacitor.ts';

// ── المتصفّحُ والخادم ────────────────────────────────────────────────────────────────
const DEVICES = {
    desktop: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0', platform: 'Linux x86_64', maxTouchPoints: 0 },
    android: { userAgent: `Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile ${'x'.repeat(300)}`, platform: 'Linux armv81', maxTouchPoints: 5 },
    iphone: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) Version/18.5 Safari', platform: 'iPhone', maxTouchPoints: 5 },
    ipad: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.5 Safari', platform: 'MacIntel', maxTouchPoints: 5 },
};
const FAST = 1000;                                       // عشرُ ثوانٍ في الكود = عشرةُ أجزاءٍ من الألف هنا
const later = () => new Promise((r) => setTimeout(r, 1));
const within = (p, ms = 400) => Promise.race([p, new Promise((r) => setTimeout(() => r('لم يُجب'), ms))]);

function makeWorld({ device = 'desktop', permission = 'default', answer = 'granted', worker = true, push = true, native = false, installed = false, key = Buffer.alloc(65, 4).toString('base64url') } = {}) {
    const w = { permission, session: null, net: 'up', broken: false, tap: false, asked: 0, askedWithoutTap: 0, sub: null, made: 0, dead: [], rows: new Map(), waits: [], store: new Map(), listeners: [] };
    const makeSub = () => {
        const n = ++w.made, endpoint = `https://push.example/${n}`;
        const sub = {
            endpoint, toJSON: () => ({ endpoint, keys: { p256dh: `p${n}`, auth: `a${n}` } }),
            unsubscribe: async () => { await later(); if (w.sub !== sub) return false; w.sub = null; w.dead.push(endpoint); return true; },
        };
        return sub;
    };
    const reg = { pushManager: {
        getSubscription: async () => { await later(); if (w.broken) throw new Error('AbortError'); return w.sub; },
        subscribe: async (o) => {
            await later();
            if (w.permission !== 'granted') throw new Error('NotAllowedError');
            if (o.userVisibleOnly !== true || !(o.applicationServerKey instanceof Uint8Array) || o.applicationServerKey.length !== 65) throw new Error('InvalidAccessError');
            return w.sub || (w.sub = makeSub());
        },
    } };
    const failed = { message: 'TypeError: Failed to fetch', code: '' };
    w.supabase = { from: (table) => {
        if (table === 'platform_settings') return { select: () => ({ eq: (_c, k) => ({ maybeSingle: async () => { await later(); return w.net === 'down' ? { data: null, error: failed } : { data: k === 'vapid_public_key' ? { value: key } : null, error: null }; } }) }) };
        if (table !== 'push_subscriptions') throw new Error(`جدولٌ لا يخصّ الإشعارات: ${table}`);
        return {
            upsert: async (row, { onConflict }) => {
                await later();
                if (w.net === 'down') return { error: failed };
                const had = w.rows.get(row.endpoint);
                if (had && onConflict !== 'endpoint') return { error: { code: '23505', message: 'duplicate key' } };
                if (row.user_id !== w.session || (had && had.user_id !== w.session)) return { error: { code: '42501', message: 'new row violates row-level security policy (USING expression)' } };
                w.rows.set(row.endpoint, { ...row });
                return { error: null };
            },
            delete: () => ({ eq: async (_c, v) => { await later(); if (w.net === 'down') return { error: failed }; if (w.rows.get(v)?.user_id === w.session) w.rows.delete(v); return { error: null }; } }),
        };
    } };
    const navigator = { ...DEVICES[device], standalone: installed || undefined,
        serviceWorker: { ready: worker ? Promise.resolve(reg) : new Promise(() => {}), getRegistration: async () => (worker ? reg : undefined) } };
    const Notification = { get permission() { return w.permission; }, requestPermission: async () => { w.asked++; if (!w.tap) w.askedWithoutTap++; w.permission = answer; return answer; } };
    const storage = (m) => ({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); } });
    const listen = (type, fn) => { w.listeners.push(type); w[`on_${type}`] = fn; };
    // آيفون غيرُ المثبَّت وتطبيقُ المتجر لا يعرفان الإشعارَ ولا مديرَه أصلاً
    const knows = push && !native && !((device === 'iphone' || device === 'ipad') && !installed);
    const window = { navigator, matchMedia: () => ({ matches: installed }), addEventListener: listen, removeEventListener() {}, ...(knows ? { Notification, PushManager: class {} } : {}) };
    w.globals = {
        window, navigator, localStorage: storage(w.store), ...(knows ? { Notification } : { Notification: undefined }),
        globalThis: Object.create(globalThis, { Capacitor: { value: native ? { isNativePlatform: () => true, getPlatform: () => 'ios' } : undefined } }),
        setTimeout: (f, ms) => { w.waits.push(ms); return setTimeout(f, ms / FAST); },
    };
    /** من يصله إشعارُ هذا الجهاز الآن؟ */
    w.owner = () => (w.sub ? w.rows.get(w.sub.endpoint)?.user_id ?? null : null);
    return w;
}
const logger = { logger: { warn() {}, error() {}, info() {}, debug() {} } };
const page = (o, patched = {}) => {
    const w = makeWorld(o);
    w.load = makeLoader({ stubs: { supabaseClient: { supabase: w.supabase }, 'services/supabaseClient': { supabase: w.supabase }, 'utils/logger': logger, 'context/AppContext': { useApp: () => w.app } }, globals: w.globals, patched });
    w.push = w.load('src/services/pushService').pushService;
    return w;
};

// ── ① الخدمة ─────────────────────────────────────────────────────────────────────────
const serviceCases = async (src = read(PUSH)) => {
    const at = (o) => page(o, { [PUSH]: src });
    const out = {};
    const state = (o) => at(o).push.status();
    out.status = [
        [{ }, 'off'], [{ permission: 'granted' }, 'on'], [{ permission: 'denied' }, 'denied'], [{ push: false }, 'unsupported'], [{ device: 'android' }, 'off'],
        [{ device: 'iphone' }, 'ios-needs-install'], [{ device: 'ipad' }, 'ios-needs-install'], [{ device: 'iphone', installed: true }, 'off'],
    ].every(([o, want]) => state(o) === want);
    out.storeApp = state({ device: 'iphone', native: true }) === 'unsupported' && state({ device: 'android', native: true }) === 'unsupported';

    // من لم يُسأل لا يُسأل بلا ضغطة، ولا يُشترك له
    let w = at({}); w.session = 'A';
    out.neverAsksAlone = (await w.push.ensure('A')) === false && w.asked === 0 && w.made === 0;

    // الضغطةُ الأولى
    w = at({ device: 'android' }); w.session = 'A'; w.tap = true;
    const row = (await w.push.enable('A')) === 'on' && w.rows.get(w.sub?.endpoint);
    out.oneTap = !!row && w.asked === 1 && w.owner() === 'A' && !!row.p256dh && !!row.auth && row.user_agent.length === 240 && !Number.isNaN(Date.parse(row.last_used_at));
    out.keepsRowAlive = (await w.push.ensure('A')) === true && w.made === 1 && w.asked === 1;
    w = at({ answer: 'denied' }); w.session = 'A'; w.tap = true;
    const refused = await w.push.enable('A');
    const w2 = at({ answer: 'default' }); w2.session = 'A'; w2.tap = true;
    out.refusal = refused === 'denied' && w.made === 0 && (await w2.push.enable('A')) === 'off' && w2.made === 0;

    // خروجٌ ثمّ دخولٌ بحسابٍ آخر على الجهاز نفسِه
    w = at({ permission: 'granted' }); w.session = 'A'; await w.push.ensure('A');
    const first = w.sub?.endpoint;
    await w.push.unsubscribe();
    const left = !!first && !w.sub && w.rows.size === 0;
    w.session = 'B';
    out.relogin = left && (await w.push.ensure('B')) === true && w.owner() === 'B' && w.sub.endpoint !== first && w.asked === 0;

    // والخروجُ الحقيقيُّ يمسح الجلسةَ قبل أن يُحذف الصفّ: يبقى الصفُّ وعنوانُه ميّت
    w = at({ permission: 'granted' }); w.session = 'A'; await w.push.ensure('A');
    const old = w.sub?.endpoint;
    const leaving = w.push.unsubscribe(); w.session = null; await leaving;
    w.session = 'B';
    out.lateDelete = w.dead.includes(old) && (await w.push.ensure('B')) === true && w.owner() === 'B';

    // دخولٌ قبل أن يكتمل الخروج: إلغاءٌ متأخّرٌ لا يُسقط اشتراكَ الداخل
    w = at({ permission: 'granted' }); w.session = 'A'; await w.push.ensure('A');
    const still = w.push.unsubscribe();
    const back = await w.push.ensure('A'); await still; await later(); await later();
    out.quickReturn = back === true && !!w.sub && w.owner() === 'A';

    // خروجٌ لم يمرّ بنا (جلسةٌ انتهت): العنوانُ ما زال لحسابٍ آخر ⇒ عنوانٌ جديد، والقديمُ يموت
    w = at({ permission: 'granted' }); w.session = 'A'; await w.push.ensure('A');
    const his = w.sub?.endpoint; w.session = 'B';
    out.handedOver = (await w.push.ensure('B')) === true && w.dead.includes(his) && w.owner() === 'B' && w.rows.get(his)?.user_id === 'A';

    // انقطاعُ الشبكة ليس «عنوانَ حسابٍ آخر»: لا يُلغى اشتراكٌ قائم
    w = at({ permission: 'granted' }); w.session = 'A'; await w.push.ensure('A');
    const kept = w.sub; w.net = 'down';
    out.offline = !!kept && (await w.push.ensure('A')) === false && w.sub === kept && w.dead.length === 0;

    // انقطعت لحظةَ الضغطة: الضغطةُ التالية تنجح، ولا يبقى الفشلُ جواباً حتى يُغلق الموقع
    w = at({}); w.session = 'A'; w.tap = true; w.net = 'down';
    const lost = await w.push.enable('A'); w.net = 'up';
    out.secondTry = lost === 'off' && !w.rows.size && (await w.push.enable('A')) === 'on' && w.owner() === 'A';

    // خطأٌ من المتصفّح يُجاب عنه ولا يُرمى
    w = at({ permission: 'granted' }); w.session = 'A'; w.broken = true; w.tap = true;
    const enableSaid = await w.push.enable('A').catch(() => 'رمى');
    out.neverThrows = enableSaid === 'off' && (await w.push.ensure('A').catch(() => 'رمى')) === false;

    // بلا عاملٍ مفعَّل: يُجيب بعد مهلةٍ تكفي تركيبَ العامل في أوّل زيارة
    w = at({ permission: 'granted', worker: false }); w.session = 'A'; w.tap = true;
    const noWorker = await within(w.push.enable('A'));
    out.noWorker = noWorker === 'off' && Math.max(...w.waits) >= 5000 && Math.max(...w.waits) <= 30000;
    w = at({ permission: 'granted', key: '' }); w.session = 'A'; w.tap = true;
    out.noKey = (await w.push.enable('A')) === 'off' && w.made === 0;
    return out;
};

// ── ② الدعوة ─────────────────────────────────────────────────────────────────────────
const inviteCases = async (src = read(OPT)) => {
    const out = {};
    const show = (o, place, lang = 'ar', app = {}) => {
        const w = page(o, { [OPT]: src });
        w.session = 'A'; w.tap = true; w.alerts = [];
        w.app = { user: { id: 'A' }, language: lang, impersonating: null, platformSettings: { deliveryEnabled: false }, customAlert: async (t) => { w.alerts.push(t); }, ...app };
        w.ui = live(w.load(OPT).default, { place });
        return w;
    };
    const TITLE = { orders: ['تنبيه على جهازك عند تحديث طلبك', 'when your order changes'], store: ['عند كلّ طلبٍ جديد', 'for every new order'], inbox: ['استقبل هذه الإشعارات على جهازك', 'Receive these notifications'] };
    out.places = Object.entries(TITLE).every(([place, [ar, en]]) => show({}, place).ui.text().includes(ar) && show({}, place, 'en').ui.text().includes(en));
    out.english = Object.keys(TITLE).every((place) => ['default', 'denied'].every((permission) => !/[\u0600-\u06FF]/.test(show({ permission }, place, 'en').ui.text())));

    // ضغطةٌ واحدة ثمّ تختفي، ولا تعود عند الفتح التالي
    let w = show({}, 'orders');
    await w.ui.press('تفعيل الإشعارات');
    out.oneTapThenGone = w.owner() === 'A' && w.asked === 1 && w.askedWithoutTap === 0 && w.ui.text() === '' && w.alerts.length === 1 && /✅/.test(w.alerts[0]) && show({ permission: 'granted' }, 'orders').ui.text() === '';

    // ولمن لا تنفعه لا تُعرض: تطبيقُ المتجر · متصفّحٌ بلا إشعارات · زائرٌ · مديرٌ يتصفّح بحساب غيره
    out.hiddenWhereUseless = ['orders', 'store', 'inbox'].every((p) => show({ device: 'iphone', native: true }, p).ui.text() === '' && show({ push: false }, p).ui.text() === ''
        && show({}, p, 'ar', { user: null }).ui.text() === '' && show({}, p, 'ar', { impersonating: { id: 'A' } }).ui.text() === '');
    out.iphoneSafari = show({ device: 'iphone' }, 'orders').ui.text().includes('ثبّت تاكي أولاً') && !show({ device: 'iphone' }, 'orders').ui.text().includes('تفعيل الإشعارات');

    // ما تعذّر يُقال، والزرُّ يعود
    w = show({ worker: false }, 'orders');
    const running = w.ui.tap('تفعيل الإشعارات'); w.ui.draw();
    const busy = w.ui.button('جارٍ التفعيل…').props.disabled === true;
    await within(running); await w.ui.settle();
    out.failureIsSaid = busy && w.alerts.length === 1 && /تعذّر/.test(w.alerts[0]) && w.ui.ready('تفعيل الإشعارات');

    // «✕» تُخفيها في موضعها وحده، وصندوقُ الإشعارات لا يُخفى
    w = show({}, 'orders'); await w.ui.press('إخفاء');
    const reopen = (place) => { const v = show({}, place); return v; };
    const seen = w.ui.text() === '' && w.store.size === 1;
    const again = page({}, { [OPT]: src }); again.session = 'A'; again.app = w.app; for (const [k, v] of w.store) again.store.set(k, v);
    const Opt = again.load(OPT).default;
    out.dismissal = seen && live(Opt, { place: 'orders' }).text() === '' && live(Opt, { place: 'store' }).text() !== '' && live(Opt, { place: 'inbox' }).text() !== ''
        && reopen('inbox').ui.all((e) => e.type === 'button').length === 1;
    return out;
};
/** كلُّ دعوةٍ في موضعها، ولا بطاقةَ في «حسابي». والتجديدُ عند كلّ فتحٍ ودخول إلّا أثناء «التصفّح كحسابٍ آخر». */
const PLACES = { 'src/pages/Bookings.tsx': 'orders', 'src/pages/SellerDashboard.tsx': 'store', 'src/pages/Notifications.tsx': 'inbox' };
const placeCases = (src = {}) => {
    const at = (f) => code(src[f] ?? read(f));
    return {
        placed: Object.entries(PLACES).every(([f, p]) => (at(f).match(/<PushOptIn\b[^>]*>/g) || []).join() === `<PushOptIn place="${p}" />`),
        notInAccount: !/PushOptIn|pushService/.test(at('src/pages/Profile.tsx')),
        everyOpen: at(APP).replace(/\s+/g, ' ').includes('if (user?.id && !impersonating) pushService.ensure(user.id); }, [user?.id, impersonating]);'),
        stopsAtLogout: /const logout = useCallback\(async \(\) => \{[\s\S]*?pushService\.unsubscribe\(\)[\s\S]*?authService\.logout\(\)/.test(at(APP)),
    };
};

// ── ③ تطبيقُ المتجر ──────────────────────────────────────────────────────────────────
const installCases = async (src = read(INSTALL)) => {
    const banner = async (o) => {
        const w = page(o, { [INSTALL]: src });
        w.app = { language: 'ar' };
        const ui = live(w.load(INSTALL).default);
        await new Promise((r) => setTimeout(r, 12)); ui.draw();
        return { text: ui.text(), timers: w.waits.length };
    };
    const native = await banner({ device: 'iphone', native: true }), droid = await banner({ device: 'android', native: true }), web = await banner({ device: 'iphone' });
    return { inStoreApp: native.text === '' && droid.text === '' && native.timers + droid.timers === 0, onTheWeb: web.text.includes('ثبّت تطبيق تاكي') };
};
const linkCases = async (src = read(LINKS)) => {
    const click = async ({ here = 'capacitor://localhost', lang = 'ar', href, target = '_blank', opens = true }) => {
        const at = new URL(here), a = href && new URL(href, `${here}/register`);
        const got = { opened: [], left: null, stopped: false, capture: null };
        let handler;
        const window = { location: { protocol: at.protocol, host: at.host, assign: (p) => { got.left = p; } } };
        const document = { documentElement: { lang }, addEventListener: (type, fn, capture) => { if (type === 'click') { handler = fn; got.capture = capture; } } };
        const { openSiteLinksAbove } = makeLoader({ globals: { window, document }, patched: { [LINKS]: src } })('src/native/siteLinks');
        openSiteLinksAbove(async (u) => { got.opened.push(u); return opens; });
        const link = a && { protocol: a.protocol, host: a.host, pathname: a.pathname, search: a.search, hash: a.hash };
        handler({ target: { closest: (sel) => (link && target === '_blank' && sel === 'a[target="_blank"]' ? link : null) }, preventDefault: () => { got.stopped = true; } });
        await later();
        return got;
    };
    const ios = await click({ href: '/terms' }), droid = await click({ here: 'https://localhost', lang: 'en', href: '/privacy?from=a#choices' });
    const out = {
        ios: ios.stopped && ios.opened.join() === 'https://www.takisa.net/terms?lang=ar' && ios.left === null && ios.capture === true,
        android: droid.stopped && droid.opened.join() === 'https://www.takisa.net/privacy?from=a&lang=en#choices',
    };
    const others = await Promise.all([click({ href: 'https://wa.me/966500000000' }), click({ href: '/terms', target: '' }), click({})]);
    out.othersUntouched = others.every((g) => !g.stopped && !g.opened.length && g.left === null);
    const noSheet = await click({ href: '/refund', opens: false });
    out.fallsBack = noSheet.left === '/refund?lang=ar';
    return out;
};
const bootCases = (src = read(CAP)) => {
    const boot = (code(src).match(/export async function initNative[\s\S]*?(?=\nexport )/) || [''])[0];
    return { atBoot: /const \{ openSiteLinksAbove \} = await import\('\.\/siteLinks'\);\s*openSiteLinksAbove\(openExternal\);/.test(boot) };
};
/** `?lang=` — ما يفتحه المتصفّحُ فوق التطبيق لا يعرف لغةَ التطبيق. تُشغَّل دالّةُ اللغة الأولى بنصّها. */
const langCases = (src = read(APP)) => {
    const body = (src.match(/useState<[^>]*>\(\(\) => \{\s*(try \{ return \(new URLSearchParams\(window\.location\.search\)\.get\('lang'\)[^\n]*)\n/) || [])[1];
    const first = (search, saved) => (body ? new Function('window', 'localStorage', `${body}`)({ location: { search } }, { getItem: () => saved }) : null);
    return {
        fromLink: first('?lang=en', 'ar') === 'en' && first('?lang=ar', 'en') === 'ar',
        fromDevice: first('', 'en') === 'en' && first('', null) === 'ar' && first('?lang=fr', null) === 'ar',
    };
};

let done = false;
process.on('beforeExit', () => { if (!done) { console.error('❌ توقّف الاختبارُ قبل آخره: وعدٌ لم يُحسم'); process.exit(1); } });
(async () => {
    const s = await serviceCases();
    console.log('① الخدمة: من أذِن مرّةً يبقى مشتركاً');
    check('حالةُ كلّ جهازٍ كما هي: لم يُسأل · أذِن · رفض · آيفون يلزمه التثبيت · بلا دعم', s.status, said(s));
    check('وداخل تطبيق المتجر: لا شيءَ يُطلب من صاحبه', s.storeApp);
    check('لا سؤالَ عن الإذن بلا ضغطة', s.neverAsksAlone);
    check('ضغطةٌ واحدة: إذنٌ واشتراكٌ وصفٌّ باسم صاحب الجلسة، وكلُّ فتحٍ بعدها يُبقيه حيّاً', s.oneTap && s.keepsRowAlive, said(s));
    check('من رفض أو أغلق السؤال: لا اشتراكَ له، ويُقال ما وقع', s.refusal);
    check('🔴 خروجٌ ثمّ دخول ⇒ تعود الإشعاراتُ وحدها، باسم الداخل', s.relogin && s.lateDelete, said(s));
    check('🔴 ودخولٌ قبل أن يكتمل الخروج لا يفقد اشتراكَه', s.quickReturn);
    check('🔴 جهازٌ ما زال باسم حسابٍ آخر: عنوانٌ جديدٌ للداخل، والقديمُ لا يصله شيء', s.handedOver);
    check('انقطاعُ الشبكة لا يُلغي اشتراكاً قائماً', s.offline);
    check('🔴 ومن انقطعت شبكتُه لحظةَ الضغطة تنجح ضغطتُه التالية', s.secondTry);
    check('خطأُ المتصفّح · غيابُ العامل · غيابُ المفتاح: جوابٌ لا انتظارٌ بلا نهاية', s.neverThrows && s.noWorker && s.noKey, said(s));

    const v = await inviteCases();
    console.log('\n② الدعوة');
    check('لكلّ موضعٍ جملتُه، بالعربيّة والإنجليزيّة', v.places && v.english, said(v));
    check('ضغطةٌ واحدةٌ ثمّ تختفي ولا تعود', v.oneTapThenGone, said(v));
    check('ولا تُعرض: في تطبيق المتجر · بلا دعم · لزائر · لمديرٍ يتصفّح بحساب غيره', v.hiddenWhereUseless);
    check('وآيفون في سفاري: خطوةُ التثبيت لا زرٌّ لا يعمل', v.iphoneSafari);
    check('وما تعذّر يُقال والزرُّ يعود', v.failureIsSaid);
    check('و«✕» تُخفيها في موضعها، وصفحةُ الإشعارات تبقى طريقاً لمن أرادها لاحقاً', v.dismissal);
    const p = placeCases();
    check('المواضعُ الثلاثة، ولا بطاقةَ في «حسابي»', p.placed && p.notInAccount, said(p));
    check('والتجديدُ عند كلّ فتحٍ ودخول (لا أثناء المعاينة)، والإلغاءُ عند الخروج', p.everyOpen && p.stopsAtLogout, said(p));

    const n = await installCases(), l = await linkCases(), b = bootCases(), g = langCases();
    console.log('\n③ تطبيقُ المتجر');
    check('🔴 لا يُقال «ثبّت تاكي» لمن يستعمل تاكي المثبَّت — ويُقال في المتصفّح', all(n), said(n));
    check('🔴 روابطُ الوثائق تفتح فوق التطبيق (آيفون وأندرويد) بلغة صاحبها', l.ios && l.android, said(l));
    check('وروابطُ الخارج وسائرُ النقرات لا تُمسّ، وما تعذّر فتحُه يُفتح مكان الصفحة', l.othersUntouched && l.fallsBack, said(l));
    check('ويُركَّب ذلك عند إقلاع التطبيق', b.atBoot);
    check('و`?lang=` تختار لغةَ الوثيقة، وبدونها لغةُ الجهاز كما كانت', all(g), said(g));

    const breakOf = makeBreakOf(check);
    const svc = (name, from, to, mustFail, mustPass) => breakOf(name, read(PUSH), from, to, serviceCases, mustFail, mustPass);
    const inv = (name, from, to, mustFail, mustPass) => breakOf(name, read(OPT), from, to, inviteCases, mustFail, mustPass);
    const inPage = (f) => (src) => placeCases({ [f]: src });
    const breaks = [
        svc('تطبيقُ المتجر يُعامَل كسفاري', "        if (isNative()) return appDenied ? 'app-denied' : 'unsupported';\n", '', ['storeApp'], ['status', 'relogin']),
        svc('الدخولُ لا يُعيد الاشتراك (كما كان)', '    const key = await vapidKey();\n', '    return false;\n    const key = await vapidKey();\n', ['relogin', 'lateDelete', 'handedOver', 'oneTap'], ['status', 'refusal', 'neverAsksAlone']),
        svc('يسأل عن الإذن وحده', "return pushService.status() === 'on' && await connect(userId);", "return (await pushService.enable(userId)) === 'on';", ['neverAsksAlone'], ['relogin', 'oneTap']),
        svc('لا ينتظر الخروجَ الجاري', '    if (leaving) await leaving;\n', '', ['quickReturn'], ['relogin', 'handedOver']),
        svc('عنوانُ حسابٍ آخر يُترك كما هو', "if (saved !== 'taken') return saved === 'saved';", "return saved === 'saved';", ['handedOver'], ['relogin', 'offline']),
        svc('كلُّ خطأٍ يُقرأ «حسابٌ آخر»', "error.code === '42501' ? 'taken' : 'failed'", "'taken'", ['offline'], ['handedOver', 'relogin']),
        svc('خطأُ المتصفّح يُرمى', "try { return (await connect(userId)) ? 'on' : 'off'; } catch { return 'off'; }", "return (await connect(userId)) ? 'on' : 'off';", ['neverThrows'], ['oneTap', 'noWorker']),
        svc('انتظارُ العامل بلا سقف', 'setTimeout(() => resolve(null), READY_CAP_MS)', 'void READY_CAP_MS; void resolve', ['noWorker'], ['oneTap', 'noKey']),
        svc('سقفٌ لا يكفي تركيبَ العامل', 'READY_CAP_MS = 10_000', 'READY_CAP_MS = 500', ['noWorker'], ['oneTap']),
        svc('قراءةٌ فاشلة تُحفظ جواباً (كما كانت)', "if (typeof data?.value === 'string') _vapidCache = data.value;", "_vapidCache = typeof data?.value === 'string' ? data.value : '-';", ['secondTry'], ['oneTap', 'relogin']),
        svc('اشتراكٌ يُنشأ ولا يُحفظ', "return (await persist(sub, userId)) === 'saved';", 'return !!sub;', ['relogin', 'oneTap'], ['neverAsksAlone', 'offline']),
        inv('تُعرض لمن أذِن', "dismissed || state === 'on' || state === 'unsupported'", "dismissed || state === 'unsupported'", ['oneTapThenGone'], ['places']),
        inv('تُعرض في المعاينة', '!uid || impersonating || dismissed', '!uid || dismissed', ['hiddenWhereUseless'], ['places', 'oneTapThenGone']),
        inv('الزرُّ يبقى مشغولاً', '        setBusy(false);\n', '', ['failureIsSaid'], ['places']),
        inv('الفشلُ صامت', "        } else {\n            await customAlert(isRTL\n                ? '⚠️ تعذّر", "        } else if (next === 'unsupported') {\n            await customAlert(isRTL\n                ? '⚠️ تعذّر", ['failureIsSaid'], ['oneTapThenGone']),
        inv('إخفاءٌ واحدٌ يُخفيها في كلّ موضع', "store: 'TAKI_PUSH_OPTIN_DISMISSED_STORE'", "store: 'TAKI_PUSH_OPTIN_DISMISSED'", ['dismissal'], ['places']),
        inv('والإخفاءُ لا يبقى', "try { localStorage.setItem(DISMISS_KEY[place], '1'); } catch { /* private mode */ }", '', ['dismissal'], ['places']),
        inv('جملةٌ عربيّةٌ للإنجليزيّ', '`New orders and buyers’ messages reach you even with ${closed}.`', "'يصلك الطلبُ الجديد'", ['english'], ['oneTapThenGone']),
        breakOf('بطاقةُ «حسابي» تعود', read('src/pages/Profile.tsx'), 'export default Profile;', 'export const X = () => <PushOptIn place="inbox" />;\nexport default Profile;', inPage('src/pages/Profile.tsx'), ['notInAccount'], ['placed']),
        breakOf('دعوةُ التاجر تُحذف', read('src/pages/SellerDashboard.tsx'), '<PushOptIn place="store" />', '', inPage('src/pages/SellerDashboard.tsx'), ['placed'], ['notInAccount']),
        breakOf('المعاينةُ تربط الجهازَ بحساب غيره', read(APP), 'if (user?.id && !impersonating) pushService.ensure', 'if (user?.id) pushService.ensure', inPage(APP), ['everyOpen'], ['stopsAtLogout']),
        breakOf('الخروجُ لا يُلغي الاشتراك', read(APP), 'pushService.unsubscribe()', 'Promise.resolve()', inPage(APP), ['stopsAtLogout'], ['everyOpen']),
        breakOf('بطاقةُ التثبيت داخل التطبيق', read(INSTALL), 'if (isNative() || isStandalone()', 'if (isStandalone()', installCases, ['inStoreApp'], ['onTheWeb']),
        breakOf('الرابطُ يُترك للنظام', read(LINKS), '        e.preventDefault();\n', '', linkCases, ['ios', 'android'], ['othersUntouched']),
        breakOf('ويُفتح بعنوان التطبيق الداخليّ', read(LINKS), '`${SITE_ORIGIN}${a.pathname}', '`${window.location.protocol}//${a.host}${a.pathname}', linkCases, ['ios', 'android'], ['othersUntouched']),
        breakOf('وبلا لغة صاحبه', read(LINKS), "document.documentElement.lang === 'en' ? 'en' : 'ar'", "'ar'", linkCases, ['android'], ['ios', 'othersUntouched']),
        breakOf('ورابطُ الخارج يُخطف', read(LINKS), ' || a.protocol !== window.location.protocol || a.host !== window.location.host', '', linkCases, ['othersUntouched'], ['ios']),
        breakOf('وما تعذّر فتحُه يضيع', read(LINKS), 'if (!ok) window.location.assign(path);', '', linkCases, ['fallsBack'], ['ios']),
        breakOf('ولا يُركَّب عند الإقلاع', read(CAP), 'openSiteLinksAbove(openExternal);', '', bootCases, ['atBoot']),
        breakOf('`?lang=` لا تُقرأ', read(APP), "new URLSearchParams(window.location.search).get('lang') || ", '', langCases, ['fromLink']),
    ];
    console.log('\n🔨 الكسرات');
    await Promise.all(breaks.map((run) => run()));       // كلُّ كسرةٍ في صفحةٍ وخادمٍ يخصّانها
    console.log(`\n${fail ? '❌' : '✅'} ${pass} نجح · ${fail} فشل\n`);
    done = true;
    process.exitCode = fail ? 1 : 0;
})();
