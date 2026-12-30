/**
 * عُدّةُ `scripts/test-store-editor.js` (v17.32): العالَمُ — خادمٌ مزيَّف · حسابان · `StoreDetails.tsx` الحقيقيّ مترجماً بـ`transpileModule`
 * ومرسوماً بـReact المصغَّر — وقراءةُ الشجرة والضغطُ عليها. ما يُشغَّل حقيقياً وما يُزيَّف مكتوبٌ في رأس الاختبار.
 * خرجت منه حين بلغ حدَّ الطول (`check-file-size.js`)، كما خرجت `profileHarness.js` من `test-profile-writes.js`.
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { makeReact } = require('./miniReact');
const { ROOT, ts, settle, clone, makeServer, mount } = require('./profileHarness');

const SD = 'src/pages/StoreDetails.tsx';
const PW = 'src/repositories/profileWrite.ts';
const PWS = 'src/context/profileWrites.ts';
const ACC = 'src/utils/accountEdit.ts';
const HELPERS = 'src/utils/helpers.ts';
const PC = 'src/utils/priceClaim.ts';
/** المصادرُ التي تُشغَّل كما تُشحن — وأيُّ مصدرٍ غيرُها يُطلب يُوقف الفحص (لا يدخل مكوّنٌ ثقيلٌ خفيةً). */
const SP = 'src/hooks/useStorePage.ts';
const HK = 'src/hooks/useStoreCardFields.ts';
const ROW = 'src/components/store/StoreBranchRow.tsx';
const REAL = new Set([SD, PW, PWS, ACC, 'src/utils/phoneNotVerified.ts', HELPERS, PC, 'src/data/mock.ts', 'src/utils/tgLocation.ts', 'src/utils/geoLabel.ts',
    'src/utils/arPlural.ts', 'src/utils/locationCapText.ts', 'src/utils/pageLang.ts', 'src/utils/telHref.ts', 'src/utils/saudiVat.ts', 'src/hooks/useStoreTaxFields.ts', 'src/hooks/useStoreDealActions.ts', 'src/utils/askDealDelete.ts', 'src/components/LoadFailed.tsx', SP, HK, ROW]);

const OLD_BIO = 'متجرٌ للقهوة المختصّة في الخبر.';
const OLD_ADDRESS = 'الخبر — حي العليا';
/** v17.32 (AUD-STORECARD-2) — حقلُ العنوان: مثالُه حين يُعرف المحفوظ · وما لم يُعرف (يُحمَّل · تعذّر) بالعربيّة والإنجليزيّة. */
const ADDR_EXAMPLE = 'مثال: الخبر — حي العليا';
const ADDR_LOADING = ['جارٍ تحميل عنوانك المحفوظ…', 'Loading your saved address…'];
const ADDR_FAILED = ['تعذّر تحميل عنوانك المحفوظ — أعد فتح الصفحة لتغييره.', 'Your saved address could not be loaded — reopen the page to change it.'];
/** STORE-ADDR-PLACEHOLDER-TRUNCATED — السببُ سطرٌ ظاهرٌ تحت الحقل مربوطٌ به (`aria-describedby`)، لا مثالُه (يُقصّ في عرض الجوّال). */
const ADDR_REASON_ID = 'store-address-reason';
const B_ADDRESS = 'جدة — حي الروضة';           // عنوانُ المتجر الآخر
/** CONTACT-1 — رقمٌ موحّدٌ محفوظٌ لفرع: لا يقبله فحصُ `branchRepository.setCard` اليوم. وبأرقامٍ عربيّة (STORE-BRANCH-MIRROR):
 *  مشغّلُ التطبيع (v16.53) بلا ردم، فصفٌّ لم يُكتب رقمُه بعده يبقى كما كُتب — ومرآةٌ تُطبّع رقماً لم يُرسل تُرى هنا. */
const BRANCH_800 = '٨٠٠١٢٣٤٥٦٧';
const BRANCHES = [
    { id: 'b1', merchant_id: 'A', name_ar: 'فرع الخبر', name_en: null, address: 'طريق الملك فهد', map_lat: null, map_lng: null, google_maps_link: null,
        phone: BRANCH_800, is_primary: true, is_active: true, show_on_store_page: true, created_at: '2026-01-01T00:00:00Z' },
    { id: 'b2', merchant_id: 'A', name_ar: 'فرع الدمام', name_en: null, address: null, map_lat: null, map_lng: null, google_maps_link: null,
        phone: null, is_primary: false, is_active: true, show_on_store_page: false, created_at: '2026-02-01T00:00:00Z' },
];
const phoneLib = require(path.join(ROOT, 'shared/phone.js'));

const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

/* ═════════════════════════ الترجمة · الساعة · React ═════════════════════════ */
const jsCache = new Map();
const transpile = (code, abs) => {
    const key = abs + '\0' + code;
    if (!jsCache.has(key)) {
        jsCache.set(key, ts.transpileModule(code, {
            fileName: path.basename(abs),
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true, jsx: ts.JsxEmit.React },
        }).outputText);
    }
    return jsCache.get(key);
};

/** ساعةٌ يُقدّمها الاختبار: تُمرَّر إلى `helpers.ts` وحده، فـ`withTimeout` الحقيقيّة تعمل عليها ولا يُنتظر شيء. */
const makeClock = () => {
    let now = 0, seq = 0;
    const timers = new Map();
    return {
        setTimeout: (fn, ms, ...args) => { const id = ++seq; timers.set(id, { at: now + Math.max(0, Number(ms) || 0), ms, fn, args }); return id; },
        clearTimeout: (id) => { timers.delete(id); },
        pending: () => [...timers.values()].map((t) => t.ms),
        advance: async (ms) => {
            const end = now + ms;
            for (;;) {
                let next = null;
                for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
                if (!next) break;
                timers.delete(next[0]);
                now = next[1].at;
                next[1].fn(...next[1].args);
                await settle();
            }
            now = end;
        },
    };
};

/** React المصغَّر + ما تحتاجه شاشةٌ بـJSX: `createElement` يُنتج شجرةً تُقرأ، و`useMemo` بخانةٍ كباقي الخطّافات. */
const withJsx = (R) => {
    const sameDeps = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
    // ونقضُ الأثر قبل إعادته كما في React: `useStorePage` يُسقط به جوابَ متجرٍ سابق (`alive = false`) — وبدونه أرحمُ من React.
    const effect = R.useEffect;
    R.useEffect = (fn, deps) => {
        const box = R.useRef(null);
        effect(() => { if (typeof box.current === 'function') box.current(); box.current = fn(); }, deps);
    };
    R.useMemo = (fn, deps) => {
        const s = R.useRef(null);
        if (!s.current || !sameDeps(s.current.deps, deps)) s.current = { v: fn(), deps };
        return s.current.v;
    };
    R.useLayoutEffect = R.useEffect;
    R.Fragment = 'Fragment';
    R.createElement = (type, props, ...children) => ({ type, props: { ...(props || {}), children } });
    R.default = R;
    R.__esModule = true;
    return R;
};

/* ═════════════════════════ العالَم: خادمٌ · حسابان · الشاشة ═════════════════════════ */
const sellerRow = (id, n, phone, contact, bio) => ({
    id, user_type: 'seller', phone, contact_phone: contact, shop: 'متجر ' + n, name: 'تاجر ' + n,
    followed_merchants: [], smart_alerts: [], blocked_merchants: [], preferred_lang: 'ar', working_hours: null,
    updated_at: null, bio, address: '', avatar_url: null,
});

/**
 * عالَمٌ جديدٌ لكلّ سيناريو: صفحةُ المتجر `A` يفتحها صاحبُها، و`B` تاجرٌ آخر يدخل في تبويبٍ آخر.
 * `mutations`: { 'src/…': [{ anchor, to }] } — تُحقن في المصدر قبل الترجمة.
 * `opts`: bio · contact · address (`null`: لا عنوانَ محفوظ) · vat · admin (صاحبُ «أ» أدمن) · search · pageModes · branches.
 */
const makeWorld = (mutations = {}, opts = {}) => {
    const contact = opts.contact === undefined ? '0551112222' : opts.contact;
    const bio = opts.bio === undefined ? OLD_BIO : opts.bio;
    const srv = makeServer();
    srv.rows.A = sellerRow('A', 'أ', '0500000011', contact, bio);
    srv.rows.A.address = opts.address === undefined ? OLD_ADDRESS : opts.address;
    if (opts.admin) srv.rows.A.user_type = 'admin';
    srv.rows.B = sellerRow('B', 'ب', '0500000022', '0500000022', '');
    srv.rows.B.address = B_ADDRESS;
    srv.stores.A = { store_id: 'A', vat_number: opts.vat || null, vat_status: opts.vat ? 'registered' : null, cr_number: '1010123456' };
    srv.stores.B = { store_id: 'B', vat_number: null, vat_status: null, cr_number: '1010654321' };
    srv.session = 'A';
    const USERS = {
        A: { id: 'A', name: 'تاجر أ', shop: 'متجر أ', userType: 'seller', phone: '0500000011', contactPhone: contact,
            preferredLang: 'ar', followedMerchants: [], smartAlerts: [], blockedMerchants: [] },
        B: { id: 'B', name: 'تاجر ب', shop: 'متجر ب', userType: 'seller', phone: '0500000022', contactPhone: '0500000022',
            preferredLang: 'ar', followedMerchants: [], smartAlerts: [], blockedMerchants: [] },
    };
    const w = {
        srv, clock: makeClock(), mem: USERS.A, alerts: [], confirms: [], confirmWaiters: [], rpcLog: [], cardModes: [],
        heldCards: [], updCalls: [], vatCalls: [], storeUpdates: [], gaps: 0, warns: [], importHook: null, importHookFired: 0,
        injected: 0, went: [], bandRef: { current: null }, pageModes: [...(opts.pageModes || [])], heldPages: [], branchCalls: [],
        routeId: 'A', search: opts.search || '', branchRows: { A: opts.branches ? clone(BRANCHES) : [] },
    };
    w.storage = { lastBlockReason: null, uploads: [],
        uploadImage: (file, o) => new Promise((resolve) => { w.storage.uploads.push({ file, o, resolve }); }) };

    // القاعدةُ كما تراها الشاشة: `store_profiles` بـRLS صاحبها، والدالّتان تُحسبان بتوكن لحظة الإرسال وصفوفِ لحظة الوصول.
    const storeSelect = (cols) => ({
        eq: (col, sid) => ({
            maybeSingle: () => {
                srv.log.push({ op: 'select', table: 'store_profiles', cols: String(cols).split(',').map((c) => c.trim()).sort(), uid: sid, sess: srv.session });
                const row = srv.stores[sid];
                const data = row && col === 'store_id' && sid === srv.session ? { vat_number: row.vat_number, cr_number: row.cr_number } : null;
                return new Promise((resolve) => setTimeout(() => resolve({ data: clone(data), error: null }), 0));
            },
        }),
    });
    // `taki_store_page` (`JEDDAH_v16_20_store_page.sql`، SECURITY INVOKER): صفُّ المالك تحت RLS `users` (صفُّك أو الأدمن)،
    // والفروعُ كلُّ النشط للمالك بالأقدم، والمعروضُ لغيره بالرئيس ثمّ الأقدم.
    const storePage = (sid, sess) => {
        const me = !!sess && sess === sid;
        const u = srv.rows[sid];
        const sees = !!u && (me || (!!sess && srv.rows[sess] && srv.rows[sess].user_type === 'admin'));
        const branches = (w.branchRows[sid] || []).filter((b) => b.is_active && (me || b.show_on_store_page))
            .sort((a, b) => (me ? 0 : Number(b.is_primary) - Number(a.is_primary)) || a.created_at.localeCompare(b.created_at));
        return { is_owner: me, store: u ? { id: u.id, shop: u.shop } : null, verified: false, policies: null, followers: 0, branches, max_branches: 3,
            owner: sees ? { id: u.id, name: u.name, shop: u.shop, lat: u.lat ?? null, lng: u.lng ?? null,
                google_maps_link: u.google_maps_link ?? null, address: u.address ?? null } : null };
    };
    // `merchant_set_store_card` ⇐ `taki_set_store_card` كاللقطة الحيّة حرفاً (TQ-8): `btrim` تقلّم المسافةَ وحدها · `left` بالمحارف ·
    // الفراغُ NULL · الوسيطُ NULL (أو الغائبُ عن JSON) يُبقي عمودَه · الشعارُ بلا سقف · ويُعيد الصفَّ من `users`.
    const btrim = (v) => String(v).replace(/^ +| +$/g, '');
    const sqlText = (v, n) => { const t = [...btrim(v)].slice(0, n).join(''); return t === '' ? null : t; };
    const raise = (message) => ({ data: null, error: { code: 'P0001', message, details: null, hint: null } });
    const setStoreCard = (sess, a) => {
        if (!sess) return raise('AUTH_REQUIRED');
        const u = srv.rows[sess];
        if (!u || u.deleted_at || u.user_type == null || (!['seller', 'admin'].includes(u.user_type) && btrim(u.shop || '') === '')) return raise('SELLER_ONLY');
        if (a.p_avatar_url != null && btrim(a.p_avatar_url) !== ''
            && !/^https?:\/\/([A-Za-z0-9-]+\.)*(takisa\.net|sslip\.io|kbmqzxcjdankdgiovctm\.supabase\.co)(:[0-9]+)?\//.test(a.p_avatar_url)) {
            return raise('BAD_AVATAR_HOST');
        }
        const patch = {};
        if (a.p_bio != null) patch.bio = sqlText(a.p_bio, 500);
        if (a.p_address != null) patch.address = sqlText(a.p_address, 300);
        if (a.p_avatar_url != null) patch.avatar_url = btrim(a.p_avatar_url) === '' ? null : btrim(a.p_avatar_url);
        srv.bot(sess, patch);                                               // `UPDATE users …, updated_at = now()`
        if (srv.stores[sess]) Object.assign(srv.stores[sess], clone(patch));  // ونسختُه في `store_profiles`
        return { data: { bio: u.bio, avatar_url: u.avatar_url, address: u.address }, error: null };
    };
    const later = (f) => new Promise((resolve) => setTimeout(() => resolve(f()), 0));
    const sb = {
        from: (table) => (table === 'store_profiles'
            ? { update: (row) => srv.supabase.from('store_profiles').update(row), select: storeSelect }
            : srv.supabase.from(table)),
        rpc: (fn, args) => {
            const entry = { fn, args: clone(args), sess: srv.session };   // ما يصل القاعدةَ هو JSON: الغائبُ كـNULL
            w.rpcLog.push(entry);
            if (fn === 'taki_store_page') {
                const mode = w.pageModes.length ? w.pageModes.shift() : 'ok';
                const answer = () => (mode === 'fail' ? { data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' } }
                    : { data: clone(storePage(entry.args.p_store_id, entry.sess)), error: null });
                if (mode === 'hold') return new Promise((resolve) => { w.heldPages.push(() => resolve(answer())); });
                return later(answer);
            }
            if (fn !== 'merchant_set_store_card') return Promise.resolve({ data: null, error: null });
            const mode = w.cardModes.length ? w.cardModes.shift() : 'ok';
            if (mode === 'hang') return new Promise(() => {});
            if (mode && mode.error) return later(() => ({ data: null, error: clone(mode.error) }));
            // `nodata`: كُتب ولم يُعِد صفّاً.
            const answer = () => { const r = setStoreCard(entry.sess, entry.args); return clone(mode === 'nodata' && !r.error ? { data: null, error: null } : r); };
            if (mode === 'hold') return new Promise((resolve) => { w.heldCards.push(() => resolve(answer())); });
            return later(answer);
        },
        auth: srv.supabase.auth,
    };

    const Comp = (name) => Object.defineProperty(() => null, 'name', { value: name });
    const HISTORY = { push: (to) => { w.went.push(to); }, goBack() {}, replace() {} };
    const router = { useParams: () => ({ id: w.routeId }), useHistory: () => HISTORY, useLocation: () => ({ search: w.search }) };
    const stubs = {
        ...Object.fromEntries(['BottomNav', 'StorePolicies', 'DealCard', 'SearchField', 'ReportDialog', 'VerifiedBadge', 'BranchContactRow', 'StoreBranchesMap']
            .map((n) => ['src/components/' + n, { __esModule: true, default: Comp(n) }])),
        'src/components/MyStoreRatings': { __esModule: true, MyStoreRatings: Comp('MyStoreRatings') },
        'src/context/AppContext': { __esModule: true, useApp: () => w.ctx },
        'src/hooks/useStoreDeals': { __esModule: true, useStoreDeals: () => ({ state: 'ready', retry() {} }) },   // فحصُه في test-deal-pages.js
        'src/hooks/useListSearch': { __esModule: true, default: (rows) => ({ q: '', set() {}, active: false, rows }) },
        'src/components/SellerTopBar': { __esModule: true, SellerTopBar: Comp('SellerTopBar') },
        'src/repositories/userRepository': { __esModule: true, followerCountKey: (s) => 'store_follower_count:' + s, mapPublicSellerRow: () => ({}),      // ما في البطاقة العامّة تجرّبه test-store-page.js
            userRepository: { getFollowerCount: async () => 0, followerCountAfter: async () => 0 } },
        'src/repositories/refundRepository': { __esModule: true, storePoliciesKey: (s) => 'store_policies:' + s },
        'src/utils/memoAsync': { __esModule: true, reserveAsyncMemo: (k, p) => { void Promise.resolve(p).catch(() => {}); } },
        // `branchFromRow` كالمستودع، و`setCard` يُسجَّل بوسائطه ويفحص كفحصه (v16.52): الرقمُ لا يُفحص إلّا إن أُرسل.
        'src/repositories/branchRepository': { __esModule: true,
            branchFromRow: (r) => ({ id: r.id, merchantId: r.merchant_id, nameAr: r.name_ar, nameEn: r.name_en, address: r.address,
                mapLat: r.map_lat, mapLng: r.map_lng, googleMapsLink: r.google_maps_link, phone: r.phone, isPrimary: r.is_primary,
                isActive: r.is_active, showOnStorePage: r.show_on_store_page ?? false, createdAt: r.created_at }),
            branchRepository: {
                setDisplayed: async () => ({ ok: true }),
                setCard: async (bid, patch) => {
                    w.branchCalls.push([bid, Object.keys(patch).sort(), clone(patch)]);
                    if (patch.nameAr !== undefined && !String(patch.nameAr).trim()) return { ok: false, error: 'اسم الموقع لا يصحّ أن يكون فارغاً.' };
                    const raw = patch.phone === undefined ? '' : phoneLib.toLatinDigits(String(patch.phone ?? '')).trim();
                    const digits = raw.replace(/\D/g, '');
                    if (raw && !phoneLib.waNumber(raw) && !/^0?5\d{8}$/.test(digits) && !/^(011|012|013|014|016|017)\d{7}$/.test(digits)) {
                        return { ok: false, error: 'رقم الفرع غير صالح — اكتبه هكذا: 05XXXXXXXX أو 011XXXXXXX.' };
                    }
                    return { ok: true };
                },
            } },
        'src/services/dealService': { __esModule: true, dealService: { calculateRating: () => ({ average: 0, count: 0 }) } },
        'src/services/blockService': { __esModule: true, blockService: {} },
        'src/components/seller/SetupPath': { __esModule: true, notifySetupGapsChanged: () => { w.gaps++; } },
        'src/components/DealHours': { __esModule: true, ShopHoursCard: Comp('ShopHoursCard') },
        'src/utils/publishError': { __esModule: true, crByVerificationText: () => '' },
        'src/utils/dealRenewal': { __esModule: true, dealLocationCount: () => 0, refreshDealLifespan: (d) => d,
            needsLifespanRefresh: () => false, fetchStoreMaxBranches: async () => null, clearSoldOut: (d) => d },
        'src/utils/dealExpiryEdit': { __esModule: true, partsGoneText: () => '' },
        'src/utils/lazyBoundary': { __esModule: true, lazyBoundary: () => Comp('Lazy') },
        'src/utils/imageCompression': { __esModule: true, AVATAR: { maxWidth: 400 } },
        'src/utils/mapLinks': { __esModule: true, placeLink: () => '', directionsLink: () => '', coordsOf: () => null },
        'src/utils/seo': { __esModule: true, applyPageSeo: () => () => {}, storePageSeo: () => ({}), applyJsonLd: () => () => {}, storeJsonLd: () => ({}), breadcrumbJsonLd: () => ({}) },
        'src/utils/dealAvailability': { __esModule: true, isDealSoldOut: () => false },
        'src/utils/statusBand': { __esModule: true, useBandSurface: () => w.bandRef },
        'src/utils/logger': { __esModule: true, logger: { info() {}, log() {}, debug() {}, error() {},
            warn: (...a) => { w.warns.push(a.map(String).join(' ')); } } },
        // ذاكرةُ الجلسة: يكتبها مستمعُ الدخول لحظةَ الحدث (`switchAuth`)، وحالةُ الشاشة تتبعها بعد الرسم (`renderAs`).
        'src/services/authService': { __esModule: true, authService: { getUser: () => w.mem, setUser: (u) => { w.mem = u; } } },
        'src/services/supabaseClient': { __esModule: true, supabase: sb },
        'src/services/storageService': { __esModule: true, storageService: w.storage, uploadFailureMessage: () => 'تعذّر الاتصال.' },
        'src/repositories/dealRepository': { __esModule: true, dealRepository: { getByStore: async () => [] } },
    };

    const R1 = withJsx(makeReact());   // الشاشةُ وخطّافاتُها
    const R2 = makeReact();            // `useProfileWrites` — خاناتُه مستقلّةٌ كما في AppContext
    const cache = new Map();
    const reqFrom = (abs) => (id) => {
        const from = rel(abs);
        if (id === 'react') return from === PWS ? R2 : R1;
        if (id === 'react-router-dom') return router;
        if (!id.startsWith('.')) throw new Error(`وحدةٌ خارجيّةٌ غيرُ متوقّعة «${id}» من ${from}`);
        const target = rel(path.join(path.dirname(abs), id));
        if (Object.prototype.hasOwnProperty.call(stubs, target)) {
            // `import()` يُترجَم `require` في مهمّةٍ صغرى: موضعٌ لتبدّل الحساب «أثناء» التحميل.
            if (target === 'src/services/supabaseClient' && w.importHook) {
                const f = w.importHook;
                w.importHook = null;
                w.importHookFired++;
                f();
            }
            return stubs[target];
        }
        for (const ext of ['.ts', '.tsx']) {
            if (!fs.existsSync(path.join(ROOT, target + ext))) continue;
            if (!REAL.has(target + ext)) throw new Error(`مصدرٌ حقيقيٌّ خارج القائمة: ${target + ext} (من ${from})`);
            return loadFile(path.join(ROOT, target + ext));
        }
        if (target === 'shared/phone') return Module.createRequire(abs)(id);
        throw new Error(`وحدةٌ بلا بديلٍ ولا مصدر: ${target} (من ${from})`);
    };
    const loadFile = (abs) => {
        if (cache.has(abs)) return cache.get(abs).exports;
        const r = rel(abs);
        let code = fs.readFileSync(abs, 'utf8');
        for (const { anchor, to } of mutations[r] || []) {
            const n = code.split(anchor).length - 1;
            if (n !== 1) throw new Error(`مرساةُ الكسرة في ${r} تقع ${n} مرّة — والكسرةُ لا تُوثق إلّا بمرساةٍ فريدة: ${anchor.slice(0, 60)}`);
            code = code.replace(anchor, () => to);
            w.injected++;
        }
        const mod = { exports: {} };
        cache.set(abs, mod);
        const timers = r === HELPERS ? [w.clock.setTimeout, w.clock.clearTimeout] : [setTimeout, clearTimeout];
        const window = /^src\/(hooks|pages)\//.test(r) ? { addEventListener() {}, removeEventListener() {} } : undefined;      // «عاد الإنترنت»: يُسأل عنها ولا تقع هنا
        new Function('module', 'exports', 'require', 'setTimeout', 'clearTimeout', 'window', transpile(code, abs))(mod, mod.exports, reqFrom(abs), ...timers, window);
        return mod.exports;
    };
    w.mod = (r) => loadFile(path.join(ROOT, r));

    const H = w.mod(PWS);
    const Page = w.mod(SD).default;
    const want = Object.values(mutations).reduce((n, list) => n + list.length, 0);
    if (w.injected !== want) throw new Error(`حُقنت ${w.injected} من ${want} كسرة — الفحصُ غيرُ موثوق`);
    // `saveStoreVat` الحقيقيّةُ تُنادى كما هي، ويُعدّ نداؤها (الشاشةُ تقرأ الخاصّيةَ لحظةَ النداء).
    const PWmod = w.mod(PW);
    const realSaveVat = PWmod.saveStoreVat;
    PWmod.saveStoreVat = (...a) => { w.vatCalls.push(clone(a)); return realSaveVat(...a); };

    w.hook = mount({ R: R2, H }, USERS.A, {
        mirror: (uid, cp) => {
            const sp = w.ctx.storeProfiles;
            if (sp[uid]) w.ctx.storeProfiles = { ...sp, [uid]: { ...sp[uid], contactPhone: cp } };
        },
    });
    w.ctx = {
        deals: [], language: 'ar', user: USERS.A, effectiveUserType: 'seller', followedMerchants: [], blockedMerchants: [],
        setFollowMerchant: async () => true, setBlockMerchant: async () => true, deleteDeal: async () => {}, updateDeal: async () => {},
        // الدليلُ العامّ (`PUBLIC_SELLER_COLUMNS`) بلا عنوان: العنوانُ في حمولة الصفحة وحدها.
        storeProfiles: { A: { id: 'A', shop: 'متجر أ', name: 'تاجر أ', bio, contactPhone: contact, avatar_url: null },
            B: { id: 'B', shop: 'متجر ب', name: 'تاجر ب', bio: '', contactPhone: '0500000022', avatar_url: null } },
        updateStoreProfile: (sid, p) => {
            w.storeUpdates.push([sid, clone(p)]);
            const sp = w.ctx.storeProfiles;
            if (sp[sid]) w.ctx.storeProfiles = { ...sp, [sid]: { ...sp[sid], ...p } };
        },
        // `updateProfile` الحقيقيّ (`useProfileWrites`) بعدّاد: ما وصله وبكم وسيطاً.
        updateProfile: (...a) => { w.updCalls.push({ data: clone(a[0]), expectId: a[1], argc: a.length }); return w.hook.W.updateProfile(...a); },
        ensureStoreProfiles: () => {}, ingestDeals: () => {}, addReply: async () => {},
        customAlert: (m) => { w.alerts.push(m); return Promise.resolve(); },
        customConfirm: (m) => { w.confirms.push(m); return new Promise((resolve) => { w.confirmWaiters.push(resolve); }); },
    };
    // رسمتان: الثانيةُ تُظهر ما كتبته آثارُ الأولى (كما يُعيد React الرسمَ بعد حالةٍ يضبطها أثر).
    w.render = () => { R1.render(() => Page()); w.tree = R1.render(() => Page()); return w.tree; };
    w.switchAuth = (who) => { w.mem = USERS[who]; srv.session = who; };
    w.renderAs = (who) => { w.ctx.user = USERS[who]; w.hook.app.switchTo(USERS[who]); w.render(); };
    w.answer = (v) => { const r = w.confirmWaiters.shift(); if (r) r(v); };
    w.releaseCards = () => { w.heldCards.splice(0).forEach((f) => f()); };
    w.releasePages = () => { w.heldPages.splice(0).forEach((f) => f()); };
    return w;
};

/* ═════════════════════════ قراءةُ الشجرة والضغط ═════════════════════════ */
const nodes = (tree) => {
    const out = [];
    const rec = (x) => {
        if (x == null || typeof x === 'boolean') return;
        if (Array.isArray(x)) { x.forEach(rec); return; }
        if (typeof x !== 'object') return;
        out.push(x);
        if (x.props) rec(x.props.children);
    };
    rec(tree);
    return out;
};
const textOf = (n) => {
    let s = '';
    const rec = (x) => {
        if (x == null || typeof x === 'boolean') return;
        if (Array.isArray(x)) { x.forEach(rec); return; }
        if (typeof x === 'string' || typeof x === 'number') { s += String(x); return; }
        if (x.props) rec(x.props.children);
    };
    rec(n);
    return s.trim();
};
const only = (list, what) => {
    if (list.length > 1) throw new Error(`«${what}»: ${list.length} عناصر بدل واحد`);
    return list[0] || null;
};
const headerToggle = (t) => only(nodes(t).filter((n) => n.type === 'button' && ['تعديل البروفايل', 'إلغاء'].includes(textOf(n))), 'زرّ التعديل');
const saveBtn = (t) => only(nodes(t).filter((n) => n.type === 'button' && ['حفظ البيانات', 'جاري الحفظ…'].includes(textOf(n))), 'زرّ الحفظ');
const phoneInput = (t) => only(nodes(t).filter((n) => n.type === 'input' && n.props['aria-label'] === 'جوال المتجر'), 'حقل التواصل');
const bioInput = (t) => only(nodes(t).filter((n) => n.type === 'textarea' && n.props['aria-label'] === 'نبذة المتجر'), 'حقل النبذة');
// حقلُ العنوان باسمه (`aria-label`) — والصفحةُ قبل v17.32 بلا اسمٍ له فيُعرف بمثاله: لقياس سقوطها هي.
const addressInput = (t) => only(nodes(t).filter((n) => n.type === 'input' && (['عنوان المنشأة', 'Business address'].includes(n.props['aria-label'])
    || (n.props['aria-label'] === undefined && [ADDR_EXAMPLE, 'e.g. Khobar — Olaya'].includes(n.props.placeholder)))), 'حقل العنوان');
const vatInput = (t) => only(nodes(t).filter((n) => n.type === 'input' && n.props.inputMode === 'numeric'), 'حقل الرقم الضريبي');
const avatarInput = (t) => only(nodes(t).filter((n) => n.type === 'input' && n.props.id === 'store-avatar-upload'), 'حقل الشعار');
const overlay = (t) => nodes(t).some((n) => n.props && n.props.className === 'taki-overlay');
/** نقرةُ المتصفّح: زرٌّ معطَّلٌ لا يُطلق معالجَه. */
const click = (n) => {
    if (!n || n.props.disabled) return false;
    n.props.onClick({ preventDefault() {}, stopPropagation() {}, target: {} });
    return true;
};
const typeIn = (w, find, value) => {
    const n = find(w.tree);
    if (!n) throw new Error('حقلٌ غائبٌ عن المحرّر');
    if (n.props.disabled) return false;
    n.props.onChange({ target: { value } });
    w.render();
    return true;
};
const cardCalls = (w) => w.rpcLog.filter((c) => c.fn === 'merchant_set_store_card');
/** VS-REASON-STYLE-UNTESTED — ما يُخفي سطرَ السبب أو يقصّه في سطرٍ واحد (السببُ كان مثالَ الحقل فقُصّ في عرض الجوّال، وهذه تُعيده كذلك). */
const reasonFlaws = (n) => [...(n.props.hidden ? ['hidden'] : []), ...Object.entries(n.props.style || {}).filter(([k, v]) => (k === 'display' && v === 'none')
    || (k === 'visibility' && v === 'hidden') || (k === 'opacity' && Number(v) === 0) || (k === 'whiteSpace' && ['nowrap', 'pre'].includes(v))
    || (k === 'overflow' && v === 'hidden') || k === 'textOverflow').map(([k]) => k)].sort();
/** ما يراه التاجرُ في حقل العنوان: قيمتُه وإقفالُه ومثالُه وانشغالُه وخفوتُه — وسطرُ السبب تحته (`reason`: نصُّه أو null) وربطُه به وما يُخفيه (`flaws`). */
const addrState = (w) => {
    const f = addressInput(w.tree);
    const line = only(nodes(w.tree).filter((n) => n.props && n.props.id === ADDR_REASON_ID), 'سطر سبب العنوان');
    return f && { value: f.props.value, disabled: f.props.disabled === true, placeholder: f.props.placeholder, busy: f.props['aria-busy'],
        opacity: f.props.style ? f.props.style.opacity : undefined, describedBy: f.props['aria-describedby'], reason: line ? textOf(line) : null,
        flaws: line ? reasonFlaws(line) : null };
};
/** يُرسم بلغةٍ ويُقرأ ثمّ يعود إلى العربيّة. */
const inLang = (w, lang, read) => { w.ctx.language = lang; w.render(); const r = read(); w.ctx.language = 'ar'; w.render(); return r; };
/** الصفحةُ كما يراها من فتحها: رسمٌ ثمّ ما وصل (الحمولة) ثمّ رسم. */
const ready = async (w) => { w.render(); await settle(); w.render(); };
const openEditor = async (w) => {
    await ready(w);
    const t = headerToggle(w.tree);
    if (!t || textOf(t) !== 'تعديل البروفايل') throw new Error('زرّ «تعديل البروفايل» غائب');
    click(t);
    await settle();
    w.render();
    if (!saveBtn(w.tree)) throw new Error('المحرّرُ لم يُفتح');
    if (vatInput(w.tree).props.disabled) throw new Error('الرقمُ الضريبيُّ لم يُقرأ عند الفتح');
};
/** عالَمٌ ومحرّرُه مفتوح. */
const opened = async (M, opts) => { const w = makeWorld(M, opts); await openEditor(w); return w; };
const save = async (w) => {
    const b = saveBtn(w.tree);
    if (!b) throw new Error('زرّ «حفظ البيانات» غائب');
    const ran = click(b);
    await settle();
    w.render();
    return ran;
};
/** ما خرج إلى القاعدة: صفوفٌ (`users` · `store_profiles`) ونداءاتُ البطاقة ونداءاتُ `updateProfile` و`saveStoreVat`. */
const sent = (w) => ({ rows: w.srv.writes().length, cards: cardCalls(w).length, upd: w.updCalls.length, vat: w.vatCalls.length });
const none = (s) => s.rows === 0 && s.cards === 0 && s.upd === 0 && s.vat === 0;

module.exports = {
    SD, PW, PWS, ACC, HELPERS, PC, SP, HK, ROW, OLD_BIO, OLD_ADDRESS, B_ADDRESS, BRANCH_800, ADDR_EXAMPLE, ADDR_LOADING, ADDR_FAILED, ADDR_REASON_ID,
    makeWorld, nodes, textOf, headerToggle, saveBtn, phoneInput, bioInput, addressInput, vatInput, avatarInput, overlay, click, typeIn,
    cardCalls, addrState, inLang, ready, openEditor, opened, save, sent, none,
};
