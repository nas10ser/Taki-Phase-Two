#!/usr/bin/env node
/**
 * «احذف عروض واعلانات تاكي على جوالك واحذف قياس الاستخدام واجعلها اوتوماتيكيه
 *  وتاكد من اضافتها … في سياسة الاستخدام» (ناصر، ٢١ ديسمبر ٢٠٢٦) — v17.39
 * ═════════════════════════════════════════════════════════════════════════
 * خرجت البطاقاتُ من «حسابي»، فصار الاختيارُ في ثلاثة مواضع تُشغَّل هنا كما تُشحن:
 *   ① بوّابةُ الموافقة: لا تغطّي ما تطلب قراءتَه · وسؤالُ العروض اختياريٌّ فيها، يُكتب ما اختاره
 *      صاحبُ الحساب **وحده**، ولا يُكتب لمن لم يُجب ولا لمن حلّ محلّه.
 *   ② التسجيل: يُكتب إن أُشِّر عليه، وما تعذّر حفظُه يُقال.
 *   ③ سياسةُ الخصوصية (القسم ٩): المفتاحان يعملان، والرابطُ إليهما يصل، و«رجوع» لا يُضيع موضعَ القراءة.
 * الخادمُ وهميٌّ يحفظ صفّاً لكلّ حساب ولا يُجيب إلّا عن صاحب الجلسة. و`authService` و`promoPushConsent`
 * و`analyticsConsent` حقيقيّة. 🪤 ولكلّ فحصٍ كسرتُه في آخر الملفّ.
 */
process.exitCode = 1;
const React = require('react');
const { read, makeLoader, live, hostNodes, textOf } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };
const said = (o) => 'سقط: ' + Object.entries(o).filter(([, v]) => v !== true).map(([k]) => k).join(' · ');

const GATE = 'src/components/ConsentGate.tsx', REG = 'src/pages/Register.tsx', LAYOUT = 'src/pages/legal/LegalLayout.tsx';
const PROMO = 'src/components/PromoPushToggleRow.tsx', ANALYTICS = 'src/components/AnalyticsToggleRow.tsx', APP = 'src/App.tsx';
const later = (n = 1) => new Promise((r) => { const go = (k) => (k ? setTimeout(go, 0, k - 1) : r()); go(n); });

// ── الخادم ───────────────────────────────────────────────────────────────────────────
const makeServer = (o = {}) => {
    const s = { session: 'A', wrote: [], down: {}, gateOff: false, afterRead: null, ...o };
    s.rows = Object.fromEntries(['A', 'B'].map((id) => [id, { consent_terms_version: 'قديم', consent_age_confirmed: false, promo: false, analyticsOff: false, ...(o.rows || {})[id] }]));
    const lost = { data: null, error: { message: 'TypeError: Failed to fetch' } };
    const RPC = {
        record_user_consent: [['p_terms_version', 'p_ip', 'p_user_agent', 'p_kind', 'p_min_age'], (me, a) => {
            if (s.down.consent) return lost;
            Object.assign(me, { consent_terms_version: a.p_terms_version, consent_age_confirmed: true }); s.wrote.push(`${s.session}: الشروط`);
            return { data: { changed: true }, error: null };
        }],
        get_promo_push_opt_in: [[], (me) => (s.down.read ? lost : { data: me ? me.promo : null, error: null })],
        set_promo_push_opt_in: [['p_on'], (me, a) => { if (s.down.write) return lost; me.promo = a.p_on; s.wrote.push(`${s.session}: العروض ${a.p_on}`); return { data: null, error: null }; }],
        set_analytics_opt_out: [['p_off'], (me, a) => { if (s.down.write) return lost; me.analyticsOff = a.p_off; s.wrote.push(`${s.session}: القياس ${!a.p_off}`); return { data: null, error: null }; }],
    };
    s.supabase = {
        auth: { getSession: async () => ({ data: { session: s.session ? { user: { id: s.session } } : null } }) },
        rpc: async (fn, args = {}) => {
            await later(fn === 'get_promo_push_opt_in' ? 3 : 1);            // الجوابُ المحفوظ أبطأُ ما يُسأل عنه
            if (!RPC[fn]) throw new Error(`دالّةٌ لا تخصّ الموافقة: ${fn}`);
            const [names, run] = RPC[fn];
            if (Object.keys(args).sort().join() !== [...names].sort().join()) return { data: null, error: { code: 'PGRST202', message: `no function ${fn}(${Object.keys(args)})` } };
            return run(s.rows[s.session], args);
        },
        from: (table) => ({ select: () => ({ eq: (_c, v) => ({ maybeSingle: async () => {
            if (table === 'platform_settings') { await later(1); return { data: v === 'consent_gate_enabled' && s.gateOff ? { value: false } : null, error: null }; }
            if (table !== 'users') throw new Error(`جدولٌ لا يخصّ الموافقة: ${table}`);
            const row = v === s.session ? { ...s.rows[v] } : null;           // الطلبُ خرج برمز صاحبه
            await later(1); s.afterRead?.(row); return { data: row, error: null };
        } }) }) }),
    };
    return s;
};
const logger = { logger: { warn() {}, error() {}, info() {}, debug() {} } };
const silent = { warn() {}, error() {}, log() {} };

/** صفحةٌ واحدة: خادمٌ وتخزينٌ وعنوان. */
const world = ({ path = '/', hash = '', key = 'k1', lang = 'ar', guest = false, ...server } = {}, patched = {}) => {
    const w = { s: makeServer(guest ? { ...server, session: null } : server), where: { pathname: path, hash, key }, alerts: [], jumps: [], left: 0, store: new Map() };
    const on = {};
    const storage = { getItem: (k) => (w.store.has(k) ? w.store.get(k) : null), setItem: (k, v) => { w.store.set(k, String(v)); }, removeItem: (k) => { w.store.delete(k); } };
    const window = { addEventListener: (t, f) => { (on[t] ||= new Set()).add(f); }, removeEventListener: (t, f) => { on[t]?.delete(f); }, dispatchEvent: (e) => { [...(on[e.type] || [])].forEach((f) => f(e)); return true; } };
    w.body = { style: { overflow: '' } };
    w.app = { user: guest ? null : { id: 'A' }, isAuthReady: true, impersonating: null, language: lang, platformSettings: { deliveryEnabled: false }, logout() {}, customAlert: async (t) => { w.alerts.push(t); } };
    const db = { supabase: w.s.supabase, storedTokens: () => null, revokeSessions: async () => {}, takeImpersonationBackup: () => null, hasStoredSession: () => false };
    const link = (p) => React.createElement('a', { href: p.to }, p.children);
    w.load = makeLoader({ patched, stubs: {
        'services/supabaseClient': db, 'supabaseClient': db, 'utils/logger': logger, 'context/AppContext': { useApp: () => w.app },
        'react-router-dom': { useLocation: () => w.where, useHistory: () => ({ length: 2, goBack() {}, push() {} }), Link: link, NavLink: link },
        'utils/passwordRecovery': { isPasswordRecovery: () => !!w.recovering }, 'utils/statusBand': { useBandPage: () => ({ current: null }) },
        'utils/anchorJump': { jumpToAnchor: (id) => { w.jumps.push(id); return () => { w.left++; }; } },
        'components/OperatorIdentityBlock': { __esModule: true, default: () => null },
        'data/operatorIdentity': { useOperatorIdentity: () => ({ legalName: '', vatNumber: '', crNumber: '', emails: {} }) },
    }, globals: { window, document: { body: w.body }, localStorage: storage, sessionStorage: storage, console: silent } });
    return w;
};
/** مربّعُ السؤال الذي يحمل هذا النصّ — أو `null` إن لم يُعرض. */
const box = (ui, words) => {
    const labels = ui.all((e) => e.type === 'label').filter((l) => textOf(l).join(' ').includes(words));
    if (labels.length > 1) throw new Error(`سؤالُ «${words}» معروضٌ ${labels.length} مرّات`);
    return labels.length ? hostNodes(labels[0]).find((e) => e.type === 'input') : null;
};
const tick = (ui, words, on) => { box(ui, words).props.onChange({ target: { checked: on } }); ui.draw(); };

// ── ① البوّابة ───────────────────────────────────────────────────────────────────────
const TERMS = { ar: 'أُقرّ بأنني قرأت ووافقت على', en: 'I have read and agree to the' };
const ASK = { ar: 'أرسلوا لي عروض تاكي', en: 'Send me TAKI offers' };
const GO = { ar: 'أوافق وأتابع', en: 'I agree — continue' };
const gateCases = async (src = read(GATE)) => {
    const out = {};
    const open = async (o = {}) => {
        const w = world(o, { [GATE]: src });
        w.lang = o.lang || 'ar'; w.recovering = o.recovering;
        if (o.impersonating) w.app.impersonating = { id: 'A' };
        w.auth = w.load('src/services/authService').authService; w.auth.setUser({ id: 'A' });
        w.ui = live(w.load(GATE).default);
        w.frames = [w.ui.text()];
        for (let i = 0; i < 12; i++) { await w.ui.settle(1); w.frames.push(w.ui.text()); }
        w.up = () => w.ui.draw().text() !== '';
        w.agree = async (promo) => { tick(w.ui, TERMS[w.lang], true); if (promo !== undefined) tick(w.ui, ASK[w.lang], promo); await w.ui.press(GO[w.lang]); await w.ui.settle(8); };
        return w;
    };
    // تُقرأ الوثيقةُ التي يُطلب قبولُها، وتعود البوّابةُ في غيرها
    let w = await open();
    out.asks = w.up() && w.body.style.overflow === 'hidden' && !!box(w.ui, TERMS.ar);
    const doc = await Promise.all(['/terms', '/privacy', '/refund', '/terms/', '/delete-account', '/contact'].map((path) => open({ path })));
    out.readable = doc.every((d) => !d.up() && d.body.style.overflow === '');
    w = doc[0]; w.where = { ...w.where, pathname: '/deals' };
    const back = w.up() && w.body.style.overflow === 'hidden';
    w.where = { ...w.where, pathname: '/privacy' };
    out.comesBack = back && !w.up() && w.body.style.overflow === '';

    // السؤالُ كما حُفظ، ويصل معها لا بعدها، ولا يُسأل عمّا لم يُقرأ
    const no = await open(), yes = await open({ rows: { A: { promo: true } } }), unread = await open({ down: { read: true } });
    out.asSaved = box(no.ui, ASK.ar)?.props.checked === false && box(yes.ui, ASK.ar)?.props.checked === true;
    out.arrivesWithIt = no.frames.find((f) => f !== '')?.includes(ASK.ar) === true;
    await unread.agree();
    out.unreadNotAsked = unread.frames.every((f) => !f.includes(ASK.ar)) && unread.s.wrote.join() === 'A: الشروط' && !unread.up();

    // ما اختاره يُكتب بعد الشروط، وما لم يلمسه لا يُكتب
    await no.agree(); await yes.agree();
    out.untouched = no.s.wrote.join() === 'A: الشروط' && yes.s.wrote.join() === 'A: الشروط' && !no.up() && yes.s.rows.A.promo === true && !no.alerts.length;
    w = await open(); await w.agree(true);
    const stop = await open({ rows: { A: { promo: true } } }); await stop.agree(false);
    out.chosen = w.s.wrote.join() === 'A: الشروط,A: العروض true' && !w.up() && !w.alerts.length && stop.s.wrote.join() === 'A: الشروط,A: العروض false';
    w = await open(); tick(w.ui, ASK.ar, true); await w.agree(false);
    out.changedMind = w.s.wrote.join() === 'A: الشروط';

    // اختياريّ: لا يفتح الزرَّ ولا يُقفله
    w = await open(); tick(w.ui, ASK.ar, true);
    const promoAlone = w.ui.ready(GO.ar) === false && (await w.ui.press(GO.ar)) === false && !w.s.wrote.length;
    tick(w.ui, ASK.ar, false); tick(w.ui, TERMS.ar, true);
    out.optional = promoAlone && w.ui.ready(GO.ar);

    // تعذّرُ حفظه يُقال ولا يحبس صاحبَه؛ وتعذّرُ الموافقة يُبقي البوّابةَ واختيارَه
    const saidIt = async (lang) => { const v = await open({ lang, down: { write: true } }); await v.agree(true); return !v.up() && v.alerts.length === 1 && v.alerts[0]; };
    out.failureIsSaid = String(await saidIt('ar')).includes('لم يُحفظ اختيارُك') && /was not saved/.test(await saidIt('en')) && !/[\u0600-\u06FF]/.test(await saidIt('en'));
    w = await open({ down: { consent: true } }); await w.agree(true);
    const held = w.up() && !w.s.wrote.length && w.ui.text().includes('تعذّر حفظ موافقتك') && box(w.ui, ASK.ar).props.checked && box(w.ui, TERMS.ar).props.checked;
    w.s.down = {}; await w.ui.press(GO.ar); await w.ui.settle(8);
    out.consentFirst = held && w.s.wrote.join() === 'A: الشروط,A: العروض true' && !w.up();

    // حسابٌ آخر حلّ محلّه: لا يرث إجاباتِه، ولا يُكتب له ما اختاره غيرُه
    const become = (v, id) => { v.s.session = id; v.auth.setUser({ id }); v.app.user = { id }; };
    w = await open({ rows: { B: { promo: true } } }); tick(w.ui, TERMS.ar, true); tick(w.ui, ASK.ar, true); tick(w.ui, ASK.ar, false);
    become(w, 'B'); await w.ui.settle(12);
    out.startsFresh = w.up() && box(w.ui, TERMS.ar).props.checked === false && box(w.ui, ASK.ar).props.checked === true;
    w = await open(); w.s.afterRead = () => { if (w.s.wrote.length) become(w, 'B'); };
    await w.agree(true);
    out.notForAnother = w.s.wrote.join() === 'A: الشروط' && w.s.rows.B.promo === false;

    // وما كان صحيحاً قبلها: لا تُعرض لزائر · لمديرٍ يتصفّح بحساب غيره · في استعادة كلمة المرور · حين أُطفئت
    const quiet = await Promise.all([open({ impersonating: true }), open({ recovering: true }), open({ gateOff: true }), open({ guest: true })]);
    out.quiet = quiet.every((v) => !v.up() && v.body.style.overflow === '');
    // تطبيقُ الجوّال يحمل رقمَ الوثائق في حزمته ويتأخّر عن الموقع: موافقةٌ على نصٍّ أحدثَ تشمل الأقدم، والأقدمُ لا يشمل الأحدث.
    const now = quiet[0].load('src/data/legalVersion').LEGAL_VERSION, [day, nth = '0'] = now.split('.');
    const asksFor = (v, age = true) => open({ rows: { A: { consent_terms_version: v, consent_age_confirmed: age } } }).then((x) => x.up());
    const has = await Promise.all([now, `${Number(day.slice(0, 4)) + 1}-01-01`, `${day}.${Number(nth) + 10}`].map((v) => asksFor(v)));
    const asked = await Promise.all([asksFor('2026-05-20'), asksFor(`${Number(day.slice(0, 4)) - 1}-12-31.99`), asksFor(null), asksFor(now, false), nth === '0' || asksFor(day)]);
    out.newerCovers = has.every((up) => up === false); out.olderAsks = asked.every((up) => up === true);
    w = await open({ lang: 'en' });
    out.english = w.up() && !/[\u0600-\u06FF]/.test(w.ui.text().replace(/المادة 7/g, '')) && w.ui.text().includes(ASK.en);
    return out;
};

// ── ② التسجيل ────────────────────────────────────────────────────────────────────────
const AsyncFunction = (async () => {}).constructor;
const registerCases = async (src = read(REG)) => {
    // الجملةُ التي تلي حفظَ الموافقة بعد التحقّق من البريد — تُشغَّل بنصّها
    const after = (src.match(/const rec = await authService\.recordConsent\(TERMS_VERSION\);\s*if \(!rec\.ok\) await customAlert\([\s\S]*?\)\);\s*([^\n]+)\n/g) || [])
        .map((m) => m.trim().split('\n').pop().trim()).filter((l) => l.includes('setPromoPushOptIn'));
    const run = async (promoPush, saves, isRTL = true) => {
        const wrote = [], alerts = [];
        const { promoNotSavedText } = world().load('src/services/promoPushConsent');
        await new AsyncFunction('promoPush', 'setPromoPushOptIn', 'customAlert', 'promoNotSavedText', 'isRTL', after[0] || 'throw new Error("لا جملة")')(
            promoPush, async (on) => { wrote.push(on); return saves; }, async (t) => { alerts.push(t); }, promoNotSavedText, isRTL);
        return { wrote, alerts };
    };
    const no = await run(false, true).catch(() => ({ wrote: ['خطأ'], alerts: [] })), yes = await run(true, true).catch(() => no), lost = await run(true, false, false).catch(() => no);
    return {
        startsNo: /const \[promoPush, setPromoPush\] = useState\(false\);/.test(src),
        oneAnswer: after.length === 1 && !no.wrote.length && yes.wrote.join() === 'true' && !yes.alerts.length,
        lossIsSaid: lost.alerts.length === 1 && /was not saved/.test(lost.alerts[0]),
        rendered: src.includes('<PromoConsentCheck checked={promoPush} onChange={setPromoPush} isRTL={isRTL} />'),
    };
};

// ── ③ سياسةُ الخصوصية ────────────────────────────────────────────────────────────────
const jumpCases = async (src = read(LAYOUT)) => {
    const open = ({ saved, ...o }) => {
        const w = world({ path: '/privacy', ...o }, { [LAYOUT]: src });
        for (const [k, v] of saved || []) w.load('src/utils/navHistory').scrollPositions.set(k, v);
        w.ui = live(w.load(LAYOUT).LegalLayout, { title: 'x', lastUpdated: '2026-12-24', children: null });
        return w;
    };
    const first = open({ hash: '#choices' });
    const jumped = first.jumps.join() === 'choices'; first.ui.close();
    const again = open({}); again.where = { ...again.where, hash: '#choices', key: 'k2' }; again.ui.draw();
    return {
        jumps: jumped && first.left === 1,
        samePage: again.jumps.join() === 'choices',
        plain: open({}).jumps.length === 0,
        backKeepsPlace: open({ hash: '#choices', saved: [['k1', 640]] }).jumps.length === 0 && open({ hash: '#choices', key: null, saved: [['root', 640]] }).jumps.length === 0,
        othersDoNot: open({ hash: '#choices', saved: [['k0', 640]] }).jumps.join() === 'choices',
    };
};
/** من يحفظ الموضعَ ومن يقرؤه يُسمّيان إدخالَ السجلّ بالاسم نفسِه. */
const keyCases = (src = read(APP)) => ({
    sameName: src.includes("scrollPositions.set(prevKeyRef.current,") && src.includes("const key = location.key || 'root';") && src.includes("React.useRef<string>(location.key || 'root')") && read(LAYOUT).includes("scrollPositions.has(key || 'root')"),
});
const pageCases = () => {
    const html = (lang) => {
        const w = world({ path: '/privacy', lang });
        const { renderToStaticMarkup } = require('react-dom/server');
        return renderToStaticMarkup(React.createElement(w.load('src/pages/legal/Privacy').default));
    };
    const section = (h) => (h.match(/<section id="choices"[\s\S]*?<\/section>/) || [''])[0];
    const ar = section(html('ar')), en = section(html('en'));
    return { target: (html('ar').match(/id="choices"/g) || []).length === 1, measured: ar.includes('قياس الاستخدام') && en.includes('Usage analytics') };
};
const NAME = 'عروض وإعلانات تاكي على جوّالك';
const promoSwitchCases = async (src = read(PROMO)) => {
    const open = async (o) => { const w = world(o, { [PROMO]: src }); w.ui = live(w.load(PROMO).default); await w.ui.settle(8); w.press = async () => { await w.ui.press(NAME); await w.ui.settle(8); }; w.state = () => w.ui.button(NAME).props['aria-pressed']; return w; };
    const out = {};
    let w = await open({}); const off = w.state(); await w.press();
    out.on = off === false && w.state() === true && w.s.rows.A.promo === true;
    await w.press(); out.off = w.state() === false && w.s.wrote.join() === 'A: العروض true,A: العروض false';
    w = await open({ rows: { A: { promo: true } }, down: { write: true } }); await w.press();
    out.keepsTruth = w.state() === true && w.alerts.length === 1 && /لم يُحفظ/.test(w.alerts[0]);
    w = await open({ rows: { A: { promo: true } }, down: { read: true } });
    const claims = w.state() === undefined && !/مفعّل —|موقوف —/.test(w.ui.text()); w.s.down = {}; await w.press();
    out.unknownClaimsNothing = claims && w.state() === true && !w.s.wrote.length;
    out.guest = (await open({ guest: true })).ui.text() === '';
    return out;
};
const analyticsCases = async (src = read(ANALYTICS)) => {
    const open = async (o) => { const w = world(o, { [ANALYTICS]: src }); w.ac = w.load('src/services/analyticsConsent'); w.ui = live(w.load(ANALYTICS).default); await w.ui.settle(2); w.press = async () => { await w.ui.press('قياس الاستخدام'); await w.ui.settle(8); }; return w; };
    const out = {};
    let w = await open({ guest: true }); const auto = w.ac.analyticsAllowed();
    w.store.set('taki_an_sid', 'x'); await w.press();
    out.guest = auto === true && w.ac.analyticsAllowed() === false && !w.store.has('taki_an_sid') && w.store.get('taki_analytics_off') === '1' && !w.s.wrote.length;
    w = await open({}); await w.press(); const stopped = w.s.rows.A.analyticsOff; await w.press();
    out.account = stopped === true && w.s.rows.A.analyticsOff === false && w.ac.analyticsAllowed() === true;
    w = await open({ down: { write: true } }); await w.press();
    out.appliesHere = w.ac.analyticsAllowed() === false && w.alerts.length === 1 && w.ui.button('قياس الاستخدام').props['aria-pressed'] === false;
    return out;
};

let done = false;
process.on('beforeExit', () => { if (!done) { console.error('❌ توقّف الاختبارُ قبل آخره: وعدٌ لم يُحسم'); process.exit(1); } });
(async () => {
    const g = await gateCases();
    console.log('① بوّابةُ الموافقة');
    check('تُعرض لمن لم يوافق، وتُقفل ما تحتها', g.asks, said(g));
    check('🔴 ولا تغطّي الوثائقَ التي تطلب قراءتَها، ولا بابَي من لا يوافق', g.readable && g.comesBack, said(g));
    check('سؤالُ العروض كما حفظه صاحبُه، ويصل مع البوّابة لا بعدها', g.asSaved && g.arrivesWithIt, said(g));
    check('وما لم يُقرأ جوابُه لا يُسأل عنه ولا يُكتب', g.unreadNotAsked);
    check('لم يلمسه ⇒ لا يُكتب شيء · اختاره ⇒ يُكتب بعد الشروط · عاد عنه ⇒ لا يُكتب', g.untouched && g.chosen && g.changedMind, said(g));
    check('وهو اختياريّ: لا يفتح زرَّ المتابعة ولا يُقفله', g.optional);
    check('تعذّر حفظُه: يُقال (عربي/إنجليزي) ولا يُحبس صاحبُه', g.failureIsSaid);
    check('تعذّرت الموافقةُ نفسُها: لا يُكتب شيءٌ وتبقى إجاباتُه', g.consentFirst);
    check('🔴 حسابٌ آخر حلّ محلّه: يبدأ من جديد ولا يُكتب له اختيارُ غيره', g.startsFresh && g.notForAnother, said(g));
    check('ولا تُعرض لزائر · لمديرٍ يتصفّح بحساب غيره · أثناء استعادة كلمة المرور · حين تُطفأ', g.quiet);
    check('وبالإنجليزيّة كلُّها إنجليزيّة', g.english);
    check('🔴 من وافق على نصٍّ أحدثَ في الموقع لا يُسأل في تطبيقٍ أقدم، ومن وافق على الأقدم يُسأل', g.newerCovers && g.olderAsks, said(g));

    const r = await registerCases();
    console.log('\n② التسجيل');
    check('السؤالُ فارغٌ عند الفتح، وجوابُه يُكتب مرّةً بعد الموافقة إن أُشِّر عليه', r.startsNo && r.rendered && r.oneAnswer, said(r));
    check('وما تعذّر حفظُه يُقال بلغته', r.lossIsSaid);

    const j = await jumpCases(), k = keyCases(), p = pageCases(), ps = await promoSwitchCases(), an = await analyticsCases();
    console.log('\n③ سياسةُ الخصوصية');
    check('`#choices` يصل إلى القسم — من صفحةٍ أخرى ومن الصفحة نفسِها', j.jumps && j.samePage && j.plain && j.othersDoNot && p.target, said({ ...j, ...p }));
    check('🔴 و«رجوع» يُبقي القارئَ حيث كان', j.backKeepsPlace && k.sameName, said({ ...j, ...k }));
    check('القياسُ يعمل تلقائيّاً، ومفتاحُه في القسم للزائر أيضاً، ويمحو ما خلّفه', p.measured && an.guest, said({ ...p, ...an }));
    check('ويتبع الحسابَ، وما تعذّر حفظُه يسري على الجهاز ويُقال', an.account && an.appliesHere, said(an));
    check('مفتاحُ العروض يُشغَّل ويُوقَف ويُكتب', ps.on && ps.off, said(ps));
    check('ولا يدّعي ما لم يُحفظ ولا ما لم يُقرأ', ps.keepsTruth && ps.unknownClaimsNothing && ps.guest, said(ps));

    const breakOf = makeBreakOf(check);
    const LOCK = (read(GATE).match(/ {8}if \(!shown\) return;\n {8}const prev[\s\S]*?\}, \[shown\]\);/) || ['لا مرساة'])[0];
    const gate = (name, from, to, mustFail, mustPass = ['asks']) => breakOf(name, read(GATE), from, to, gateCases, mustFail, mustPass);
    const breaks = [
        gate('البوّابةُ تغطّي الوثائق (كما كانت)', "const shown = needed && !READ_FIRST.includes(pathname.replace(/\\/+$/, ''));", 'const shown = needed;', ['readable', 'comesBack'], ['asks', 'chosen']),
        gate('وتنسى عنواناً بشرطةٍ في آخره', "pathname.replace(/\\/+$/, '')", 'pathname', ['readable'], ['asks', 'comesBack']),
        gate('والصفحةُ تبقى مقفلةً تحت وثيقةٍ ظاهرة', LOCK, LOCK.replace('!shown', '!needed').replace('[shown]', '[needed]'), ['readable'], ['asks', 'chosen']),
        gate('يُسأل عمّا لم يُقرأ', '{savedPromo !== null && (', '{(', ['unreadNotAsked'], ['asks', 'chosen']),
        gate('والسؤالُ يصل بعد ظهورها', '            setSavedPromo(promoOn);\n            setNeeded(!off);', '            setNeeded(!off); setTimeout(() => setSavedPromo(promoOn), 0);', ['arrivesWithIt'], ['asks', 'asSaved', 'chosen']),
        gate('ومربّعُ الموافِق سابقاً يُعرض فارغاً', 'checked={promo ?? savedPromo}', 'checked={promo ?? false}', ['asSaved'], ['chosen', 'untouched']),
        gate('جوابُ من لم يُجب يُكتب', 'const changed = promo !== null && promo !== savedPromo', 'const changed = true', ['untouched', 'unreadNotAsked'], ['asks', 'readable']),
        gate('ويُكتب ما لم يتغيّر', 'promo !== null && promo !== savedPromo', 'promo !== null', ['changedMind'], ['untouched', 'chosen']),
        gate('العروضُ شرطٌ للمتابعة', 'disabled={!checked || saving}', 'disabled={!checked || !promo || saving}', ['optional'], ['asks', 'readable']),
        gate('الفشلُ صامت', 'if (!kept) await customAlert(promoNotSavedText(isRTL));', '', ['failureIsSaid'], ['chosen', 'untouched']),
        gate('وتعذّرُ حفظه يحبس صاحبَه', '            setSaving(false);\n            setNeeded(false);\n            if (!kept)', '            setSaving(false);\n            setNeeded(!kept);\n            if (!kept)', ['failureIsSaid'], ['chosen', 'untouched']),
        gate('العروضُ تُكتب قبل الشروط', "        const r = await authService.recordConsent(LEGAL_VERSION);", "        if (promo !== null) await setPromoPushOptIn(promo);\n        const r = await authService.recordConsent(LEGAL_VERSION);", ['consentFirst', 'chosen'], ['untouched', 'readable']),
        gate('اختيارُه يُكتب لمن حلّ محلّه', ' && authService.getUser()?.id === uid', '', ['notForAnother'], ['chosen', 'startsFresh']),
        gate('والثاني يرث إجاباته', "useEffect(() => { setChecked(false); setErr(''); setPromo(null); }, [needed, uid]);", '', ['startsFresh'], ['chosen', 'untouched']),
        gate('التطبيقُ والموقعُ يتناوبان السؤال', 'consentCovers(data.consent_terms_version)', 'data.consent_terms_version === LEGAL_VERSION', ['newerCovers'], ['asks', 'olderAsks']),
        gate('والموافقةُ القديمةُ تكفي', 'consentCovers(data.consent_terms_version)', 'data.consent_terms_version', ['olderAsks'], ['newerCovers']),
        gate('وتظهر في استعادة كلمة المرور', ' || isPasswordRecovery()', '', ['quiet'], ['asks', 'chosen']),
        breakOf('التسجيلُ يبدأ والمربّعُ مؤشَّر', read(REG), 'const [promoPush, setPromoPush] = useState(false);', 'const [promoPush, setPromoPush] = useState(true);', registerCases, ['startsNo'], ['oneAnswer']),
        breakOf('ويُكتب لمن لم يؤشّر', read(REG), 'if (promoPush && !(await setPromoPushOptIn(true)))', 'if (!(await setPromoPushOptIn(promoPush)))', registerCases, ['oneAnswer'], ['startsNo', 'rendered']),
        breakOf('وفشلُه صامت', read(REG), 'if (promoPush && !(await setPromoPushOptIn(true))) await customAlert(promoNotSavedText(isRTL));', 'if (promoPush) await setPromoPushOptIn(true);', registerCases, ['lossIsSaid'], ['oneAnswer']),
        breakOf('الرابطُ يفتح أوّلَ الوثيقة', read(LAYOUT), 'jumpToAnchor(hash.slice(1))', 'undefined', jumpCases, ['jumps', 'samePage'], ['plain', 'backKeepsPlace']),
        breakOf('و«رجوع» يقفز من جديد', read(LAYOUT), "hash.length > 1 && !scrollPositions.has(key || 'root')", 'hash.length > 1', jumpCases, ['backKeepsPlace'], ['jumps', 'samePage']),
        breakOf('ولا يقفز من غادر صفحةً أخرى', read(LAYOUT), "!scrollPositions.has(key || 'root')", '!scrollPositions.size', jumpCases, ['othersDoNot'], ['jumps', 'backKeepsPlace']),
        breakOf('والموضعُ يُحفظ باسمٍ ويُقرأ بآخر', read(APP), "const key = location.key || 'root';", "const key = location.key || 'start';", keyCases, ['sameName']),
        breakOf('مفتاحُ العروض يتحرّك بلا حفظ', read(PROMO), 'if (saved) { setOn(next); return; }', 'setOn(next); if (saved) return;', promoSwitchCases, ['keepsTruth'], ['on', 'off']),
        breakOf('والمجهولُ يُعرض «موقوفاً»', read(PROMO), 'const unknown = on === null;', 'const unknown = false;', promoSwitchCases, ['unknownClaimsNothing'], ['on', 'off']),
        breakOf('القياسُ يُوقَف على الشاشة وحدها', read(ANALYTICS), 'await setAnalyticsAllowed(next)', 'true', analyticsCases, ['guest', 'account']),
        breakOf('وتعذّرُ حفظه صامت', read(ANALYTICS), 'if (!synced) {', 'if (false) {', analyticsCases, ['appliesHere'], ['guest', 'account']),
    ];
    console.log('\n🔨 الكسرات');
    await Promise.all(breaks.map((run) => run()));       // كلُّ كسرةٍ في صفحةٍ وخادمٍ يخصّانها
    console.log(`\n${fail ? '❌' : '✅'} ${pass} نجح · ${fail} فشل\n`);
    done = true;
    process.exitCode = fail ? 1 : 0;
})();
