/**
 * عُدّةُ اختبار كتّاب الملفّ الشخصيّ (v17.32): الخادمُ المزيَّف الذي يحاكي `public.users` الحيّ، ومُحمِّلُ الوحدات
 * الحقيقيّة بـ`transpileModule` (مع الكسرات)، و«التطبيقُ» الصغير الذي يرسم `useProfileWrites`. يستعملها
 * `test-profile-writes.js` و`test-account-screens.js` فلا تنحرف نسختان من الخادم المزيَّف (خرجت من الأوّل حين
 * تجاوز حدَّ الطول).
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { makeReact } = require('./miniReact');
const ROOT = path.join(__dirname, '..', '..');
const ts = require(path.join(ROOT, 'node_modules/typescript'));
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 24; i++) await tick(); };
const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** ترتيبُ مفاتيح `jsonb`: الأقصرُ أوّلاً ثمّ بايتاً ببايت — لا ترتيبُ من كتب. */
const jsonb = (v) => (Array.isArray(v) ? v.map(jsonb)
    : v && typeof v === 'object'
        ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)).map((k) => [k, jsonb(v[k])]))
        : v);

/* ═════════════════════════ الخادمُ المزيَّف ═════════════════════════ */
const PRICE_CLAIM = /خصم|تخفيض|٪|%|\bsale\b|\boff\b/i;   // تقريبُ `taki_has_price_claim` لهذا الاختبار وحده
/**
 * `taki_norm` كما في لقطة العقل الحيّ (`supabase/schema/10-live-db-logic.sql`): يُحذف التشكيلُ والتطويل · `lower` ·
 * أ إ آ ٱ ← ا · ى ئ ← ي · ؤ ← و · ة ← ه · الأرقامُ العربيّة والفارسيّة لاتينيّة · وما ليس حرفاً أو رقماً مسافةٌ واحدة
 * · يُقصّ · والفارغُ `null`.
 */
const ARABIC_MARK = (c) => (c >= 0x610 && c <= 0x61A) || (c >= 0x64B && c <= 0x65F) || c === 0x640 || c === 0x670 || (c >= 0x6D6 && c <= 0x6ED);
const takiNorm = (txt) => {
    const s = [...String(txt ?? '')].filter((ch) => !ARABIC_MARK(ch.codePointAt(0))).join('')
        .toLowerCase()
        .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627').replace(/[\u0649\u0626]/g, '\u064A')
        .replace(/\u0624/g, '\u0648').replace(/\u0629/g, '\u0647')
        .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
        .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x6F0))
        .replace(/[^0-9a-z\u00E0-\u00FF\u0621-\u064A]+/g, ' ')
        .replace(/^ +| +$/g, '');
    return s === '' ? null : s;
};
/**
 * v17.32 — نصوصُ رفض الاسم الأوّل كما يرفعها `taki_assert_store_name` (HINT `P0034`، والسببُ في DETAIL).
 * تقريبٌ للهجرة `v17_32_store_first_name_phone_login.sql` — والواجهةُ تقرأ السببَ من DETAIL لا من النصّ.
 */
const STORE_NAME_MESSAGES = {
    BAD_NAME: 'اسم المتجر غيرُ صالح: اكتب اسماً بحروفٍ أو أرقام، لا قصيراً جداً ولا طويلاً جداً.',
    BAD_WORDS: 'اسم المتجر يحوي كلمةً غيرَ مسموحة — اختر اسماً غيره.',
    NAME_TAKEN: 'هذا الاسم مستعمَلٌ لمتجرٍ آخر — اختر اسماً غيره.',
};
const makeServer = () => {
    let clock = 0;
    const stamp = () => `2026-12-19T12:00:00.${String(++clock).padStart(6, '0')}+03:00`;
    const srv = {
        rows: {
            viewer: { id: 'viewer', user_type: 'buyer', phone: '0500000001', contact_phone: '0500000001', shop: null, name: 'مشترٍ',
                followed_merchants: ['A', 'B'], smart_alerts: [{ keywords: ['قهوة'] }], blocked_merchants: [],
                preferred_lang: 'ar', working_hours: null, updated_at: null },
            seller: { id: 'seller', user_type: 'seller', phone: '0500000002', contact_phone: '0500000002', shop: 'متجر قديم', name: 'تاجر',
                followed_merchants: ['S1'], smart_alerts: [], blocked_merchants: [],
                preferred_lang: 'ar', working_hours: null, updated_at: null },
        },
        // v17.32 — صفُّ المتجر (`store_profiles`): لا صفَّ للمشتري، والرقمُ الضريبيّ بلا قيدِ صيغةٍ في القاعدة (كالحيّ).
        stores: {
            seller: { store_id: 'seller', vat_number: null, vat_status: null, cr_number: '1010123456' },
        },
        session: 'viewer',  // صاحبُ الجلسة: RLS ترى صفَّه وحده (وتُقرأ لحظةَ إرسال الطلب)
        log: [],            // كلُّ طلبٍ وصل
        hold: false, held: [],             // كتاباتٌ تُمسك قبل أن تصل القاعدة
        holdReads: false, heldReads: [],   // قراءاتٌ نُفّذت وردُّها في الطريق
        next: [],           // أعطالٌ تُحقن بالترتيب: { on: 'update'|'select', kind }
        onUpdate: [],       // ما يكتبه «البوت» قبل الكتابة التالية (بين قراءة الموقع وكتابته)
        superAdmin: false,
        // `moderation_terms` بنمط `substr` (`taki_match_terms`: ILIKE على الاسم كما كُتب، لا على المطبَّع).
        moderationTerms: ['كلمةممنوعة'],
    };
    srv.rows.viewer.updated_at = stamp();
    srv.rows.seller.updated_at = stamp();
    /** كتابةٌ من غير الموقع (بوت · جهازٌ آخر · مشغّل): تُختم كأيّ تحديث. */
    srv.bot = (uid, patch) => {
        const cur = srv.rows[uid];
        Object.assign(cur, clone(patch));
        if ('smart_alerts' in patch) cur.smart_alerts = jsonb(cur.smart_alerts);
        cur.updated_at = stamp();
    };
    const res = (data, status = 200) => ({ data, error: null, status });
    // ردُّ PostgREST: `details` هو DETAIL الاستثناء (`null` بلا DETAIL)، و`hint` هو HINT.
    const err = (code, message, status, hint, details) => ({
        data: null, error: { code, message, details: details ?? null, hint: hint || null }, status,
    });
    /**
     * `taki_store_name_problem(p_name, p_self)` (v17.32): الفراغُ ليس اسماً · الطولُ (٢–٦٠) أوّلاً · بلا حرفٍ أو رقمٍ
     * (`taki_norm` فارغ) · كلمةٌ ممنوعة · اسمُ متجرٍ قائمٍ لحسابٍ آخر بعد التطبيع (غيرِ محذوف) — وإلّا `null`.
     */
    srv.storeNameProblem = (name, self) => {
        const v = String(name ?? '').replace(/^ +| +$/g, '');      // `btrim` يقصّ المسافات وحدها
        if (v === '') return null;
        const len = [...v].length;                                   // `length` في PostgreSQL محارفُ لا وحداتُ UTF-16
        if (len < 2 || len > 60 || takiNorm(v) === null) return 'BAD_NAME';
        if (srv.moderationTerms.some((t) => v.toLowerCase().includes(String(t).toLowerCase()))) return 'BAD_WORDS';
        const n = takiNorm(v);
        if (Object.values(srv.rows).some((r) => !r.deleted_at && r.shop != null && takiNorm(r.shop) === n && r.id !== self)) {
            return 'NAME_TAKEN';
        }
        return null;
    };
    const injected = (on) => {
        const i = srv.next.findIndex((x) => x.on === on);
        if (i < 0) return null;
        const [{ kind }] = srv.next.splice(i, 1);
        if (kind === 'offline') return { data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' }, status: 0 };
        if (kind === 'forbidden') return err('42501', 'permission denied', 403);
        if (kind === 'hang') return 'hang';
        if (kind === 'zero') return res([]);
        throw new Error('عطلٌ غير معروف: ' + kind);
    };
    const project = (cur, cols) => Object.fromEntries(String(cols).split(',').map((c) => [c, clone(cur[c])]));
    /**
     * صفُّ المتجر كما في الحيّ: RLS صاحبُه (صفرُ صفوفٍ بلا خطأ لغيره) · عمودٌ مجهولٌ PGRST204 ·
     * `store_profiles_vat_status_check` (23514). ولا قيدَ على صيغة الرقم الضريبيّ — فالصيغةُ على الكاتب.
     */
    const STORE_COLS = ['store_id', 'vat_number', 'vat_status', 'cr_number'];
    const applyStoreUpdate = (entry, row) => {
        const idf = entry.where.find(([k, c]) => k === 'eq' && c === 'store_id');
        if (!idf) return err('XX000', 'تحديثٌ بلا شرط store_id', 400);
        const cur = srv.stores[idf[2]];
        if (!cur || idf[2] !== entry.sess) return res([]);
        for (const col of Object.keys(row)) {
            if (!STORE_COLS.includes(col)) return err('PGRST204', `Could not find the '${col}' column of 'store_profiles'`, 400);
        }
        if ('vat_status' in row && ![null, 'registered', 'not_registered'].includes(row.vat_status)) {
            return err('23514', 'new row violates check constraint "store_profiles_vat_status_check"', 400);
        }
        Object.assign(cur, clone(row));
        return res([project(cur, entry.returning)]);
    };
    const applyUpdate = (entry, row) => {
        const fault = injected('update');
        if (fault) return fault;
        srv.onUpdate.splice(0, 1).forEach((f) => f());
        if (entry.table === 'store_profiles') return applyStoreUpdate(entry, row);
        if (entry.table !== 'users') return err('XX000', 'غير متوقّع', 400);
        const idf = entry.where.find(([k, c]) => k === 'eq' && c === 'id');
        if (!idf) return err('XX000', 'تحديثٌ بلا شرط id', 400);
        const uid = idf[2];
        const cur = srv.rows[uid];
        if (!cur || uid !== entry.sess) return res([]);              // RLS: صفرُ صفوفٍ بلا خطأ
        for (const col of Object.keys(row)) {
            if (!(col in cur)) return err('PGRST204', `Could not find the '${col}' column of 'users'`, 400);
        }
        for (const [kind, col, v] of entry.where) {                   // الشرطُ كما تُنفّذه PostgREST
            if (col === 'id') continue;
            if (kind === 'eq' && String(cur[col]) !== String(v)) return res([]);
            if (kind === 'is' && !(v === null && cur[col] === null)) return res([]);
        }
        // ترتيبُ المشغّلات كالحيّ: `tr_ab_guard_store_rename` ثمّ `tr_guard_shop_name_claim`.
        if ('shop' in row && row.shop !== cur.shop) {
            if (cur.shop && String(cur.shop).trim()) return err('P0001', 'تغيير اسم المتجر يمرّ بموافقة إدارة تاكي', 400, 'P0020');
            // v17.32 — الاسمُ الأوّل معفىً من الطابور لا من قواعده (`taki_assert_store_name`): السببُ في DETAIL.
            const why = srv.storeNameProblem(row.shop, uid);
            if (why) return err('P0001', STORE_NAME_MESSAGES[why], 400, 'P0034', why);
            if (PRICE_CLAIM.test(String(row.shop || ''))) return err('P0001', 'لا تُذكر نسبةُ خصم', 400, 'PRICE_CLAIM_NOT_ALLOWED');
        }
        if ('preferred_lang' in row && row.preferred_lang !== 'ar' && row.preferred_lang !== 'en') {
            return err('23514', 'new row violates check constraint "users_preferred_lang_check"', 400);
        }
        if ('phone' in row && Object.values(srv.rows).some((r) => r.id !== uid && r.phone === row.phone)) {
            return err('23505', 'duplicate key value violates unique constraint "users_phone_key"', 409);
        }
        Object.assign(cur, clone(row));                               // كما يمرّ بـJSON على السلك
        if ('smart_alerts' in row) cur.smart_alerts = jsonb(cur.smart_alerts);
        cur.updated_at = stamp();                                     // `set_updated_at_users`
        return res([project(cur, entry.returning)]);
    };
    const settleWith = (entry, out, resolve) => {
        if (out === 'hang') return;
        entry.rows = Array.isArray(out.data) ? out.data.length : (out.error ? 'error' : 'row');
        resolve(out);
    };
    srv.release = () => { const h = srv.held.splice(0); h.forEach((f) => setTimeout(f, 0)); };
    /** الطريقُ يقلب الترتيب: آخرُ كتابةٍ أُمسكت تصل القاعدةَ أوّلاً (طلبٌ أبطأ بتجديد توكن أو اتصالٍ بارد). */
    srv.releaseReversed = () => { const h = srv.held.splice(0).reverse(); h.forEach((f) => setTimeout(f, 0)); };
    srv.releaseReads = () => { const h = srv.heldReads.splice(0); h.forEach((f) => setTimeout(f, 0)); };
    srv.supabase = {
        from: (table) => ({
            // 🔴 كالإنتاج: `BEFORE INSERT` يرفض كلَّ إدراجٍ من غير الأدمن الأعلى — وupsert إدراج.
            //    وفي `store_profiles` حارسُ الاشتراك: القيمُ الافتراضيّة لأعمدة الفوترة تجعل كلَّ إدراجٍ «يمسّها» (42501).
            upsert: (row) => {
                srv.log.push({ op: 'upsert', table, cols: Object.keys(row).sort(), uid: row.id || row.store_id, sess: srv.session });
                const p = new Promise((resolve) => setTimeout(() => resolve(srv.superAdmin
                    ? res([{ id: row.id }]) : err('42501', 'forbidden: cannot create a privileged account', 403)), 0));
                const chain = Object.assign(p, { select: () => chain, eq: () => chain });
                return chain;
            },
            update: (row) => {
                const where = [];
                const b = {
                    eq: (col, v) => { where.push(['eq', col, v]); return b; },
                    is: (col, v) => { where.push(['is', col, v]); return b; },
                    select: (cols) => {
                        const entry = { op: 'update', table, cols: Object.keys(row).sort(), where, returning: cols,
                            uid: (where.find(([k, c]) => k === 'eq' && c === 'id') || [])[2], sess: srv.session };
                        srv.log.push(entry);
                        return new Promise((resolve) => {
                            const run = () => settleWith(entry, applyUpdate(entry, row), resolve);
                            if (srv.hold) srv.held.push(run); else setTimeout(run, 0);
                        });
                    },
                };
                return b;
            },
            select: (cols) => ({
                eq: (col, uid) => ({
                    maybeSingle: () => {
                        const entry = { op: 'select', table, cols: String(cols).split(',').sort(), uid, sess: srv.session };
                        srv.log.push(entry);
                        // القراءةُ تُنفَّذ لحظةَ وصولها، وردُّها قد يتأخّر في الطريق.
                        const fault = injected('select');
                        const r = srv.rows[uid];
                        const out = fault || res(r && uid === entry.sess ? project(r, cols) : null);
                        return new Promise((resolve) => {
                            const run = () => settleWith(entry, out, resolve);
                            if (srv.holdReads) srv.heldReads.push(run); else setTimeout(run, 0);
                        });
                    },
                }),
            }),
        }),
    };
    // v17.32 (SC-6) — `auth.updateUser` كما في auth-js: الرفضُ يعود `{ error }` ولا يرمي، والانقطاعُ قد يرمي.
    //    `srv.authFaults`: ما يقع بالترتيب في كلّ نداء ('error' | 'throw' | 'ok').
    srv.authFaults = []; srv.authCalls = []; srv.warns = [];
    srv.supabase.auth = {
        updateUser: async ({ data }) => {
            srv.authCalls.push(clone(data));
            const f = srv.authFaults.shift() || 'ok';
            if (f === 'throw') throw new TypeError('Failed to fetch');
            if (f === 'error') return { data: { user: null }, error: { message: 'over_request_rate_limit', status: 429 } };
            return { data: { user: { user_metadata: clone(data) } }, error: null };
        },
    };
    srv.writes = () => srv.log.filter((x) => x.op !== 'select');
    srv.reads = () => srv.log.filter((x) => x.op === 'select');
    return srv;
};

/* React المصغَّر مشترَكٌ مع test-follower-count.js (`scripts/lib/miniReact.js`). */

/* ═════════════════════════ تحميلُ الوحدات الحقيقيّة ═════════════════════════ */
const load = (srv, mutations = {}, opts = {}) => {
    const cache = new Map();
    let mem = null;
    const timeoutMs = opts.timeoutMs;
    const R = makeReact();
    const stubs = {
        'services/supabaseClient': { supabase: srv.supabase },
        'services/authService': { authService: { getUser: () => mem, setUser: (u) => { mem = u; } } },
        'utils/logger': { logger: { info() {}, log() {}, warn: (...a) => { srv.warns.push(a.map(String).join(' ')); }, error() {} } },
        // نفسُ منطق `withTimeout` في helpers.ts، بسقفٍ قصيرٍ يختاره الاختبار.
        'utils/helpers': { withTimeout: (p, ms) => new Promise((resolve, reject) => {
            const t = setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), timeoutMs || ms);
            Promise.resolve(p).then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
        }) },
    };
    const used = new Set();
    const loadFile = (abs) => {
        if (cache.has(abs)) return cache.get(abs).exports;
        const rel = path.relative(ROOT, abs);
        let code = fs.readFileSync(abs, 'utf8');
        for (const { anchor, to } of mutations[rel] || []) {
            if (code.split(anchor).length - 1 !== 1) throw new Error(`مرساةُ الكسرة ليست فريدة في ${rel} — الكسرةُ غيرُ موثوقة`);
            code = code.replace(anchor, () => to);
            used.add(anchor);
        }
        const js = ts.transpileModule(code, {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true },
        }).outputText;
        const mod = { exports: {} };
        cache.set(abs, mod);
        const req = (id) => {
            if (id === 'react') return R;
            for (const [k, v] of Object.entries(stubs)) if (id.endsWith('/' + k)) return v;
            if (id.startsWith('.')) {
                const base = path.join(path.dirname(abs), id);
                for (const ext of ['.ts', '.tsx']) if (fs.existsSync(base + ext)) return loadFile(base + ext);
            }
            return Module.createRequire(abs)(id);
        };
        // v17.32 (VB-6) — `opts.document`: `document` هذا العالَم وحده (`<html lang>` الذي يضبطه `AppContext` بلغة الواجهة،
        //    ويقرؤه `ProfileWriteError`) — فتجري عوالمُ بلغتين معاً. وبدونه يبقى `document` العامّ كما كان.
        const doc = opts.document ? [['document', opts.document]] : [];
        new Function('module', 'exports', 'require', ...doc.map(([k]) => k), js)(mod, mod.exports, req, ...doc.map(([, v]) => v));
        return mod.exports;
    };
    const W = loadFile(path.join(ROOT, 'src/repositories/profileWrite.ts'));
    const H = loadFile(path.join(ROOT, 'src/context/profileWrites.ts'));
    const X = Object.fromEntries((opts.extra || []).map((rel) => [rel, loadFile(path.join(ROOT, rel))]));
    const want = Object.values(mutations).flat().length;
    if (used.size !== want) throw new Error('كسرةٌ لم تُحقن — الفحصُ غيرُ موثوق');
    return { W, H, R, X, mem: () => mem, setMem: (u) => { mem = u; } };
};

/** «تطبيقٌ» صغير: الحسابُ ومرجعُه كما يمرّرهما `AppContext`، ورسمٌ ثانٍ عند كلّ قراءة. */
const mount = (env, profile, opts = {}) => {
    // `opts.mirror`: مرآةُ ملفّ المتجر كما يمرّرها AppContext (`mirrorStoreContact`).
    const app = { user: profile, ready: opts.ready !== false, lang: 'ar', shown: [] };
    const userRef = { current: app.user };
    const setUser = (v) => { app.user = typeof v === 'function' ? v(app.user) : v; userRef.current = app.user; };
    const alertRef = { current: (msg) => { app.shown.push(msg); } };
    const render = () => env.R.render(() => env.H.useProfileWrites({
        user: app.user, userRef, setUser, setLanguageState: (l) => { app.lang = l; }, isAuthReady: app.ready, alertRef,
        mirrorStoreContact: opts.mirror,
    }));
    let W = render();
    app.view = () => { W = render(); return { followed: W.followedMerchants, alerts: W.smartAlerts, blocked: W.blockedMerchants }; };
    /** تبدّلُ الحساب كما يرسمه React: الحسابُ الجديد ثمّ رسمٌ تجري بعده آثارُه. */
    app.switchTo = (p) => { setUser(p); W = render(); };
    return { app, W: new Proxy({}, { get: (_, k) => W[k] }), userRef };
};

/** هويّةٌ مصطنعةٌ كما يبنيها `optimisticProfileOf`: قائمتان فارغتان. */
const SYNTH = { id: 'viewer', name: 'مستخدم', userType: 'buyer', followedMerchants: [], smartAlerts: [], preferredLang: 'ar', synthetic: true };
const REAL = (srv, uid = 'viewer') => ({ id: uid, name: srv.rows[uid].name, userType: srv.rows[uid].user_type,
    followedMerchants: clone(srv.rows[uid].followed_merchants), smartAlerts: clone(srv.rows[uid].smart_alerts),
    blockedMerchants: clone(srv.rows[uid].blocked_merchants), preferredLang: 'ar' });
/** حسابٌ عُرضت قوائمُه كما يفعل الإقلاع: الرسمُ ثمّ `listsLoaded`. */
const mountLoaded = (env, srv) => {
    const m = mount(env, REAL(srv));
    m.W.listsLoaded('viewer', REAL(srv));
    return m;
};

module.exports = {
    ROOT, ts, tick, settle, clone, same, jsonb, PRICE_CLAIM, takiNorm, STORE_NAME_MESSAGES, makeServer, load, mount, SYNTH, REAL, mountLoaded,
};
