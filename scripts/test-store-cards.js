#!/usr/bin/env node
/**
 * بطاقاتُ تهيئة المتجر: ساعاتُ العمل والوضعُ الضريبيّ — **بالتنفيذ** (v17.32 · TST-1 · TST-3)
 * ═══════════════════════════════════════════════════════════════════════════
 * أثبتت المراجعةُ الثالثة بالكسر أن عيوباً أصلحها v17.32 تعود والسلسلةُ خضراء، لأن لا شيء يشغّل ما أُصلح:
 *   TST-1 · ساعاتُ العمل: كان كاتبُ اللوحة لا يُنتظر («✅» لكلّ تاجرٍ وإن رفضت القاعدة)، والمحرّرُ يُطوى قبل
 *          الجواب فيُرى ما لم يُحفظ كأنه حُفظ. ودبّوسُ الخريطة كان فشلُه يُقال «فشل حفظ الموقع» والموقعُ محفوظ.
 *   TST-3 · الوضعُ الضريبيّ: قراءةٌ فاشلةٌ كانت تُحسب «لم يُجب» فيُسأل المسجَّلُ ثانيةً، وحفظٌ فاشلٌ يُقال «✅»
 *          ويُخزَّن «مسجّل» في الجهاز والقاعدةُ بلا رقم.
 * فيُشغَّل هنا المصدرُ الحقيقيّ مترجماً (`transpileModule`) فوق الخادم المزيَّف في `lib/profileHarness.js`،
 * والـJSX كائناتٌ تُرسم بـ`lib/miniReact.js`:
 *   ① `WorkingHoursEditor.tsx`: لا يُطوى والحفظُ في الطريق · `false` يُبقيه مفتوحاً على ما كُتب · النجاحُ يطويه.
 *   ② `handleSaveHours` و③ دبّوسُ الخريطة من `SellerDashboard.tsx` — الملفُّ أكبرُ من أن يُرسم، فتُقتطع القطعةُ
 *      نفسُها من شجرة TypeScript (تصريحٌ واحد · شرطٌ واحد · عنصرٌ واحد، وإلّا يتوقّف الفحص) وتُنفَّذ بما يمرّره
 *      `useApp()` — و`updateProfile` الحقيقيّ (`profileWrites.ts` ⇐ `profileWrite.ts`) يكتب في الخادم المزيَّف.
 *      وكلُّ كسرةٍ في اللوحة يجب أن تقع **داخل** قطعةٍ منفَّذة، وإلّا فهي لا تُختبر هنا.
 *   ④ السلسلةُ كاملة: عنصرُ اللوحة ⇐ `SellerSetupCards.tsx` ⇐ محمِّلُها الكسول ⇐ المحرّرُ ⇐ `handleSaveHours` ⇐ القاعدة.
 *   ⑤–⑦ `VatStatusCard.tsx` مرسوماً، و`saveStoreVat` الحقيقيّ يكتب صفَّ المتجر. والقراءةُ من بديلٍ هنا فوق
 *      `srv.stores`: قراءةُ الخادم المزيَّف لا تنظر في اسم الجدول (تقرأ صفَّ `users` دائماً).
 *   ⑧ وحرّاسُ هذا الملفّ نفسِه: مرساةٌ غيرُ فريدة · كسرةٌ لم تُحقن · كسرةٌ خارج القطعة — كلٌّ يوقف الفحص.
 *   ⑨–⑪ تبدّلُ الحساب في مكانه — v17.32 (AUD-TQ-4) · v17.32 (AUD-TQ-9): تبويبٌ آخر يدخل بتاجرٍ ثانٍ واللوحةُ مفتوحة.
 *      ⑨ البطاقاتُ مرسومة: `key={userId}` يُعيد تركيبَ المحرّر فيعرض ساعاتِ الثاني لا ساعاتِ الأوّل ولا مسوّدتَه، ولا يكتب
 *         «حفظ وتصغير» ما للأوّل في صفّ الثاني — و`miniReact` لا يعرف المفاتيح، فيُرسم المحرّرُ بمفتاحه كما يرسمه React.
 *      ⑩ حفظُ الساعات يبدأ للأوّل والحسابُ يتبدّل — زرٌّ من رسمه بعد التبدّل · رمزُ الثاني في التخزين قبل أن يبلغ خبرُه
 *         التبويب · والطلبُ في الطريق (VB-4): لا يُكتب للأوّل شيءٌ في الثاني، لا صفّاً ولا مرآةً ولا حساباً مرسوماً، ويُقال
 *         ما وقع — وجوابٌ يصل بعد التبدّل يُقال للحاضر إنه للحساب السابق لا «✅» (VB4-N1). ⑪ الدبّوسُ يُكتب بعد أن تبدّل الحسابُ وحفظُ الموقع في الطريق: لا كتابةَ في صفّ أحد، ويُقال السبب،
 *         ولا «✅». ومع كلٍّ ضابطٌ: كاتبُ الحاضر يصل صفَّه.
 *      وكسراتُها تُشغَّل على كلّ فحصٍ في الجدول: يسقط ما سُمّي وحده ولسببه (وما لا يقرأ الملفَّ المكسورَ لا تبلغه) —
 *      ومنها كسراتٌ في كاتبَي الحساب يحقنها محمِّلُ الخادم المزيَّف (`splitMut`).
 * ولكلّ فحصٍ كسرةٌ تُحقن في المصدر الحقيقيّ (مرساةٌ فريدةٌ وحقنٌ مؤكَّد) ويجب أن يسقط لسببه هو.
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { ROOT, ts, settle, clone, same, makeServer, load, mount } = require('./lib/profileHarness');
const { makeReact } = require('./lib/miniReact');

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };
let stage = 'البدء';
process.on('beforeExit', () => {
    console.log(`  ✗ تعلّق عند «${stage}»: وعدٌ لم يُحسم — والتعلّقُ فشلٌ لا نجاح`);
    process.exit(1);
});
// رفضٌ لا يمسكه أحد يُعدّ ولا يُسقط العمليّة: كاتبٌ لا يُنتظر يتركه هكذا (كسرةُ ②).
const unhandled = [];
process.on('unhandledRejection', (r) => { unhandled.push(r); });
const attempt = async (label, fn, mutations) => {
    stage = label;
    try { return await fn(mutations); } catch (e) { return { error: String(e && e.message || e) }; }
};
const holds = (pred, o, T) => { try { return !o.error && !!pred(o, T); } catch (_e) { return false; } };

/* ═════════════════════════ رسمٌ بلا DOM ═════════════════════════ */
const createElement = (t, p, ...c) => ({ t, p: p || {}, c: c.flat(Infinity) });
const text = (n) => (n == null || n === false || n === true ? '' : typeof n !== 'object' ? String(n)
    : Array.isArray(n) ? n.map(text).join('') : (n.c || []).map(text).join(''));
const findAll = (n, pred, out = []) => {
    if (n && typeof n === 'object') {
        if (Array.isArray(n)) n.forEach((x) => findAll(x, pred, out));
        else { if (pred(n)) out.push(n); (n.c || []).forEach((x) => findAll(x, pred, out)); }
    }
    return out;
};
/** ضغطٌ كما يضغط إنسان: زرٌّ واحدٌ بعينه، والمعطَّلُ لا يستجيب. وما لم يُضغط يُسجَّل لا يُسكَت. */
const presser = () => {
    const misses = [];
    const press = (tree, pick) => {
        const named = typeof pick === 'string';
        const hits = named ? findAll(tree, (n) => n.t === 'button' && text(n).includes(pick)) : [pick(tree)].filter(Boolean);
        const tag = named ? pick : 'زرّ';
        if (hits.length !== 1) { misses.push(`${tag}×${hits.length}`); return undefined; }
        if (hits[0].p.disabled) { misses.push(`${tag}: معطّل`); return undefined; }
        return hits[0].p.onClick();
    };
    return { misses, press };
};
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

/* ═════════════════════════ مُحمِّلُ المصدر الحقيقيّ (مع الكسرات) ═════════════════════════ */
const E_UNIQUE = 'مرساةُ الكسرة ليست فريدة';
const E_UNUSED = 'كسرةٌ لم تُحقن';
const E_OUTSIDE = 'كسرةٌ في اللوحة خارج القطعة المنفَّذة';
const TS_OPTS = { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true, jsx: ts.JsxEmit.React };
const makeLoader = (mutations = {}, stubs = {}) => {
    const R = makeReact();
    const React = { ...R, createElement, Fragment: 'frag' };
    const cache = new Map();
    const used = new Set();
    const lazies = [];
    const at = {};
    /** نصُّ الملفّ بكسراته: كلُّ مرساةٍ فريدة، ويُحفظ موضعُ كلّ حقنٍ في النصّ الناتج. */
    const source = (rel) => {
        let code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        const pos = [];
        for (const m of mutations[rel] || []) {
            const n = code.split(m.anchor).length - 1;
            if (n !== 1) throw new Error(`${E_UNIQUE} في ${rel} (${n}) — الكسرةُ غيرُ موثوقة`);
            const p = code.indexOf(m.anchor);
            code = code.slice(0, p) + m.to + code.slice(p + m.anchor.length);
            const d = m.to.length - m.anchor.length;
            for (let i = 0; i < pos.length; i++) if (pos[i] > p) pos[i] += d;
            pos.push(p);
            used.add(m);
        }
        at[rel] = pos;
        return code;
    };
    // المكوّنُ الكسول كما يُعرَّف (`lazyBoundary`): يُحفظ محمِّلُه ليُنادى، فيُعرف أيُّ وحدةٍ خلفه.
    const all = { 'src/utils/lazyBoundary': { lazyBoundary: (loader) => { const C = () => null; C.loader = loader; lazies.push(C); return C; } }, ...stubs };
    const loadFile = (rel) => {
        if (cache.has(rel)) return cache.get(rel).exports;
        const abs = path.join(ROOT, rel);
        const js = ts.transpileModule(source(rel), { compilerOptions: TS_OPTS, fileName: abs }).outputText;
        const mod = { exports: {} };
        cache.set(rel, mod);
        const req = (id) => {
            if (id === 'react') return React;
            if (!id.startsWith('.')) throw new Error(`استيرادٌ غيرُ متوقَّع في ${rel}: ${id}`);
            const target = path.relative(ROOT, path.join(path.dirname(abs), id));
            if (target in all) return all[target];
            for (const ext of ['.ts', '.tsx']) if (fs.existsSync(path.join(ROOT, target + ext))) return loadFile(target + ext);
            if (fs.existsSync(path.join(ROOT, target + '.js'))) return Module.createRequire(abs)(id);
            throw new Error(`استيرادٌ لا يُحلّ في ${rel}: ${id}`);
        };
        new Function('module', 'exports', 'require', js)(mod, mod.exports, req);
        return mod.exports;
    };
    const piece = (code) => {
        const js = ts.transpileModule(code, { compilerOptions: TS_OPTS, fileName: 'piece.tsx' }).outputText;
        const mod = { exports: {} };
        new Function('module', 'exports', 'require', js)(mod, mod.exports, (id) => { throw new Error('قطعةٌ تستورد: ' + id); });
        return mod.exports;
    };
    const done = () => {
        const miss = Object.values(mutations).flat().filter((m) => !used.has(m));
        if (miss.length) throw new Error(`${E_UNUSED} — الفحصُ غيرُ موثوق: ` + miss.map((m) => m.anchor.trim().slice(0, 50)).join(' ، '));
    };
    return { R, React, lazies, at, source, load: loadFile, piece, done };
};

/* ═════════════════════════ قطعُ اللوحة (`SellerDashboard.tsx`) ═════════════════════════ */
const SD = 'src/pages/SellerDashboard.tsx';
const sdPieces = (L) => {
    const code = L.source(SD);
    const sf = ts.createSourceFile(SD, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const declares = (n, name) => ts.isVariableStatement(n)
        && n.declarationList.declarations.some((d) => ts.isIdentifier(d.name) && d.name.text === name);
    const hit = { hours: [], myHours: [], pin: [], cards: [] };
    const visit = (n) => {
        if (declares(n, 'handleSaveHours')) hit.hours.push(n);
        if (declares(n, 'myWorkingHours')) hit.myHours.push(n);
        if (ts.isIfStatement(n) && n.expression.getText(sf) === "branchOutcome === 'added' || branchOutcome === 'updated'") hit.pin.push(n);
        if (ts.isJsxSelfClosingElement(n) && n.tagName.getText(sf) === 'SellerSetupCards') hit.cards.push(n);
        ts.forEachChild(n, visit);
    };
    visit(sf);
    for (const [k, v] of Object.entries(hit)) if (v.length !== 1) throw new Error(`قطعةُ اللوحة «${k}» ليست واحدة (${v.length}) — لا يُعرف ما يُنفَّذ`);
    // الدبّوسُ وما بعده: «✅ حُفظ» أو «تعذّر» يُقال في الشرط التالي — فيُنفَّذان معاً ليُرى أيقف الدبّوسُ قبله.
    const pin = hit.pin[0];
    const sibs = ts.isBlock(pin.parent) ? pin.parent.statements : [];
    const next = sibs[sibs.indexOf(pin) + 1];
    if (!next || !ts.isIfStatement(next) || next.expression.getText(sf) !== "branchOutcome === 'cap'") {
        throw new Error('ما بعد الدبّوس ليس شرطَ «cap» — تغيّرت بنيةُ الحفظ');
    }
    const span = {
        hours: [hit.hours[0].getStart(sf), hit.hours[0].end],
        myHours: [hit.myHours[0].getStart(sf), hit.myHours[0].end],
        pin: [pin.getStart(sf), next.end],
        cards: [hit.cards[0].getStart(sf), hit.cards[0].end],
    };
    if ((L.at[SD] || []).some((p) => !Object.values(span).some(([a, b]) => p >= a && p <= b))) throw new Error(E_OUTSIDE);
    const cut = (k) => code.slice(span[k][0], span[k][1]);
    return {
        // `authService`: ذاكرةُ الجلسة كما تستوردها اللوحة — يقرؤها كاتبُ الساعات بعد الجواب (VB4-N1)، وكسرتا «الحاضر لا الملتقَط» — v17.32 (AUD-TQ-9).
        hours: L.piece(`module.exports = function (__s) {
            const { useCallback, user, setHoursSaving, updateProfile, updateStoreProfile, notifySetupGapsChanged, customAlert, isRTL, authService } = __s;
            ${cut('hours')}
            return handleSaveHours;
        };`),
        myHours: L.piece(`module.exports = function (__s) {
            const { storeProfiles, user } = __s;   // الدليلُ هنا لكسرته وحدها — اللوحةُ لم تعد تقرؤه (v17.44)
            ${cut('myHours')}
            return myWorkingHours;
        };`),
        pin: L.piece(`module.exports = async function (__s) {
            const { branchOutcome, updateProfile, user, lat, lng, googleMapsLink, customAlert, customConfirm, isRTL, maxLocations, history, authService, askMoreOnSaveText } = __s;
            ${cut('pin')}
        };`),
        cards: L.piece(`module.exports = function (__s) {
            const { React, SellerSetupCards, user, isRTL, customAlert, myWorkingHours, hoursSaving, handleSaveHours, verifyLocked, seasonTag = false, myDeals = [], platformSettings = {} } = __s;
            return (${cut('cards')});
        };`),
    };
};

/* ═════════════════════════ الحساب والنصوص ═════════════════════════ */
const SELLER = { id: 'seller', name: 'تاجر', userType: 'seller', phone: '0500000002', contactPhone: '0500000002' };
/**
 * v17.32 (VB-4) — كسراتُ كاتبَي الحساب (`profileWrite.ts` · `profileWrites.ts`) يحقنها محمِّلُ الخادم المزيَّف (`load`)، فهو وحده
 * يترجمهما؛ وما سواهما لمحمِّل اللوحة. وفحصٌ لا يُحمِّلهما يبقى يقول «لم تُحقن» (`E_UNUSED`) فلا تبلغه الكسرة.
 */
const HARNESS_FILES = ['src/repositories/profileWrite.ts', 'src/context/profileWrites.ts'];
const splitMut = (m) => {
    const all = Object.entries(m || {});
    const pick = (inHarness) => Object.fromEntries(all.filter(([rel]) => HARNESS_FILES.includes(rel) === inHarness));
    return [pick(true), pick(false)];
};
const sellerEnv = (m, stubs) => {
    const [hm, lm] = splitMut(m);
    const srv = makeServer();
    srv.session = 'seller';
    // أعمدةُ الدبّوس في صفّ الحيّ — والخادمُ المزيَّف يرفض عموداً لا يعرفه صفُّه (PGRST204).
    Object.assign(srv.rows.seller, { lat: null, lng: null, google_maps_link: null });
    const env = load(srv, hm);
    env.setMem({ ...SELLER });
    const { app, W } = mount(env, { ...SELLER });
    // v17.32 (AUD-TQ-9) — ذاكرةُ الجلسة نفسُها التي يسألها حارسُ `updateProfile`، تمرّ إلى القطع في كلّ فحص.
    return { srv, app, W, L: makeLoader(lm, stubs), env, auth: { getUser: () => env.mem() } };
};
const texts = () => {
    const { W } = load(makeServer(), {});
    return { offline: new W.ProfileWriteError('offline').message, notSaved: new W.ProfileWriteError('not_saved').message,
        changed: new W.ProfileWriteError('account_changed').message };
};
const WARN = '\u26a0\ufe0f ';
const HOURS_OK = '✅ تم حفظ ساعات العمل';
const HOURS_OK_EN = '✅ Working hours saved';
// v17.32 (VB4-N1) — جوابُ حفظٍ يصل وقد تبدّل الحساب: حُفظت ساعاتُ الأوّل، والثاني لم يتغيّر فيه شيء.
const HOURS_ELSEWHERE = '⚠️ تبدّل الحسابُ المسجَّل في هذا المتصفّح أثناء الحفظ: حُفظت ساعاتُ العمل للحساب السابق، ولم تتغيّر ساعاتُ هذا الحساب.';
const HOURS_ELSEWHERE_EN = "⚠️ The signed-in account changed in this browser while saving: the working hours were saved to the previous account, and this account's hours did not change.";
const day = (a, b) => [[a, b]];
const VALID = { enabled: true, days: { 0: day('09:00', '22:00'), 1: day('09:00', '22:00'), 2: day('09:00', '22:00'),
    3: day('09:00', '22:00'), 4: day('09:00', '22:00'), 5: [], 6: day('09:00', '22:00') } };
const HOURS = clone({ ...VALID, days: { ...VALID.days, 0: day('09:00', '23:30') } });

/* ═════════════════════════ ① المحرّر ═════════════════════════ */
const EDITOR = 'src/components/WorkingHoursEditor.tsx';
const timeInputs = (tree) => findAll(tree, (n) => n.t === 'input' && n.p.type === 'time');
const isOpen = (tree) => timeInputs(tree).length > 0;
const isFolded = (tree) => !isOpen(tree) && findAll(tree, (n) => n.t === 'button' && text(n).includes('تعديل')).length === 1;
const sundayTo = (tree) => (timeInputs(tree)[1] || { p: {} }).p.value;
const editorFlow = async (m) => {
    const L = makeLoader(m);
    const Editor = L.load(EDITOR).default;
    L.done();
    const { misses, press } = presser();
    const calls = [];
    let reply = () => undefined;
    const props = { value: clone(VALID), isRTL: true, saving: false, onSave: (wh) => { calls.push(clone(wh)); return reply(); } };
    /** v17.44 — بعد حفظٍ ناجحٍ تصل المحرّرَ ساعاتُه المحفوظة من اللوحة (`myWorkingHours`)، والمسوّدةُ تُترك. */
    const landed = () => { props.value = clone(calls[calls.length - 1]); };
    const draw = () => L.R.render(() => Editor(props));
    const out = { misses };
    let tree = draw();
    out.folded0 = isFolded(tree);
    press(tree, 'تعديل'); tree = draw();
    out.opened = isOpen(tree);
    timeInputs(tree)[1].p.onChange({ target: { value: '23:30' } }); tree = draw();
    out.typed = sundayTo(tree);
    // ١) الحفظُ في الطريق، ثمّ «لم يُحفظ»
    let d = deferred(); reply = () => d.promise;
    press(tree, 'حفظ وتصغير'); tree = draw();
    out.openWhilePending = isOpen(tree);
    d.resolve(false); await settle(); tree = draw();
    out.openAfterFalse = isOpen(tree);
    out.keptAfterFalse = sundayTo(tree);
    // ٢) «حُفظ»
    d = deferred(); reply = () => d.promise;
    press(tree, 'حفظ وتصغير'); landed(); d.resolve(true); await settle(); tree = draw();
    out.foldedAfterTrue = isFolded(tree);
    // ٣) منادٍ لا يُعيد شيئاً (العقدُ المُعلَن: `Promise<boolean> | void`) — يُطوى كما كان
    press(tree, 'تعديل'); tree = draw();
    out.reopened = sundayTo(tree);
    reply = () => undefined;
    press(tree, 'حفظ وتصغير'); await settle(); tree = draw();
    out.foldedAfterVoid = isFolded(tree);
    out.calls = calls.map((c) => c.days['0'][0][1]);
    return out;
};
const editorOk = (o) => o.folded0 && o.opened && o.typed === '23:30' && o.openWhilePending && o.openAfterFalse
    && o.keptAfterFalse === '23:30' && o.foldedAfterTrue && o.reopened === '23:30' && o.foldedAfterVoid && same(o.calls, ['23:30', '23:30', '23:30'])
    && o.misses.length === 0;

/* ═════════════════════════ ② `handleSaveHours` ═════════════════════════ */
const hoursFlow = async (m) => {
    const { srv, app, W, L, auth, env } = sellerEnv(m);
    const P = sdPieces(L);
    L.done();
    const db = () => clone(srv.rows.seller.working_hours);
    // `during`: ما يقع والطلبُ قد خرج ولم يُجَب — ويُعيد ما يُسجَّل معه (VB4-N1).
    const runOnce = async (user, before, wh = HOURS, during = null) => {
        const rec = { alerts: [], mirror: [], notify: 0, saving: [] };
        const save = P.hours({
            useCallback: (fn) => fn, user, isRTL: true, updateProfile: W.updateProfile, authService: auth,
            setHoursSaving: (v) => { rec.saving.push(v); },
            updateStoreProfile: (uid, patch) => { rec.mirror.push([uid, clone(patch), db()]); },   // ومعها القاعدةُ لحظتَها
            notifySetupGapsChanged: () => { rec.notify++; },
            customAlert: async (msg) => { rec.alerts.push([msg, db()]); },
        });
        const w0 = srv.writes().length, u0 = unhandled.length;
        if (before) before();
        const answered = save(clone(wh)).then((v) => v, (e) => 'رمى: ' + (e && e.message));
        const extra = during ? await during() : {};
        const ret = await answered;
        await settle();
        return { ret, ...rec, ...extra, db: db(), writes: srv.writes().length - w0, unhandled: unhandled.length - u0 };
    };
    const out = {};
    out.off = await runOnce(app.user, () => srv.next.push({ on: 'update', kind: 'offline' }));
    srv.session = 'viewer';                     // RLS: الجلسةُ لغير صاحب الصفّ ⇒ صفرُ صفوفٍ بلا خطأ
    out.rls = await runOnce(app.user);
    srv.session = 'seller';
    out.ok = await runOnce(app.user);
    // VB4-N1 — خرج الطلبُ ثمّ فرغت ذاكرةُ الجلسة وجوابُه في الطريق (خروجٌ في تبويبٍ آخر): لم يحضر حسابٌ غيرُه ⇒ «✅» عمّا حُفظ له.
    srv.hold = true;
    out.gone = await runOnce(app.user, null, VALID, async () => {
        await settle();
        const held = srv.held.length;                    // خرج برمزه، وجوابُه ممسَك
        env.setMem(null);
        srv.hold = false; srv.release();
        return { held };
    });
    env.setMem({ ...SELLER });
    out.noUser = await runOnce(null);
    return out;
};
const hoursOk = (o, T) => o.off.ret === false && same(o.off.alerts, [[WARN + T.offline, null]]) && same(o.off.mirror, [])
    && o.off.notify === 0 && same(o.off.saving, [true, false]) && o.off.db === null && o.off.writes === 1
    && o.rls.ret === false && same(o.rls.alerts, [[WARN + T.notSaved, null]]) && same(o.rls.mirror, []) && o.rls.db === null
    && o.ok.ret === true && same(o.ok.db, HOURS) && same(o.ok.mirror, [['seller', { workingHours: HOURS }, HOURS]])
    && o.ok.notify === 1 && same(o.ok.alerts, [[HOURS_OK, HOURS]]) && same(o.ok.saving, [true, false]) && o.ok.writes === 1
    && o.gone.held === 1 && o.gone.ret === true && same(o.gone.db, VALID) && same(o.gone.alerts, [[HOURS_OK, VALID]]) && o.gone.notify === 1
    && same(o.gone.mirror, [['seller', { workingHours: VALID }, VALID]]) && o.gone.writes === 1
    && o.noUser.ret === false && o.noUser.writes === 0 && same(o.noUser.alerts, []) && same(o.noUser.saving, [])
    && [o.off, o.rls, o.ok, o.gone, o.noUser].every((r) => r.unhandled === 0);

/* ═════════════════════════ ③ دبّوسُ الخريطة ═════════════════════════ */
const PIN = { lat: 24.7136, lng: 46.6753, googleMapsLink: 'https://maps.google.com/?q=24.7136,46.6753' };
const pinFlow = async (m) => {
    const { srv, app, W, L, auth } = sellerEnv(m);
    const P = sdPieces(L);
    L.done();
    const runOnce = async (branchOutcome, before) => {
        const rec = { alerts: [], confirms: 0 };
        const w0 = srv.writes().length, u0 = unhandled.length;
        if (before) before();
        let threw = null;
        try {
            await P.pin({ branchOutcome, updateProfile: W.updateProfile, user: app.user, authService: auth, ...PIN, isRTL: true, maxLocations: 3, askMoreOnSaveText: L.load('src/utils/locationCapText.ts').askMoreOnSaveText,
                customAlert: async (msg) => { rec.alerts.push(msg); },
                customConfirm: async () => { rec.confirms++; return false; },
                history: { push: () => {} } });
        } catch (e) { threw = String(e && e.message || e); }
        await settle();
        const r = srv.rows.seller;
        return { ...rec, pin: { lat: r.lat, lng: r.lng, link: r.google_maps_link }, writes: srv.writes().length - w0, threw, unhandled: unhandled.length - u0 };
    };
    const out = {};
    out.off = await runOnce('added', () => srv.next.push({ on: 'update', kind: 'offline' }));
    out.ok = await runOnce('updated');
    out.cap = await runOnce('cap');
    return out;
};
const pinOk = (o, T) => o.off.alerts.length === 1 && o.off.alerts[0].startsWith('📍 ') && o.off.alerts[0].endsWith(T.offline)
    && same(o.off.pin, { lat: null, lng: null, link: null }) && o.off.writes === 1
    && o.ok.alerts.length === 1 && o.ok.alerts[0].startsWith('✅ ') && same(o.ok.pin, { lat: PIN.lat, lng: PIN.lng, link: PIN.googleMapsLink })
    && o.ok.writes === 1 && o.cap.writes === 0 && o.cap.confirms === 1 && o.cap.alerts.length === 0
    && [o.off, o.ok, o.cap].every((r) => r.threw === null && r.unhandled === 0);

/* ═════════════════════════ ④ السلسلةُ كاملة ═════════════════════════ */
const CARDS = 'src/components/seller/SellerSetupCards.tsx';
const esm = (o) => ({ __esModule: true, ...o });
const chainStubs = (jumps = []) => ({
    'src/components/seller/PaymentDeclarationCard': esm({ default: () => null }),
    'src/components/seller/VatStatusCard': esm({ default: () => null }),
    'src/components/seller/VerifyLock': esm({ VerifyLock: () => null }),
    'src/utils/anchorJump': esm({ jumpToAnchor: (id) => { jumps.push(id); return () => {}; } }),   // المتصفّحُ وحده يعرف التمرير
    'src/components/seller/ReferralCard': esm({ default: () => null }),
    'src/components/seller/GatewayCard': esm({ default: () => null }),
    'src/components/seller/StockLinkCard': esm({ default: () => null }),
    'src/components/seller/StorePoliciesCard': esm({ default: () => null }),
});
const chainFlow = async (m) => {
    const jumps = [], u0 = unhandled.length;
    const { srv, app, W, L, auth } = sellerEnv(m, chainStubs(jumps));
    const P = sdPieces(L);
    const { SellerSetupCards } = L.load(CARDS);
    const Editor = L.load(EDITOR).default;
    L.done();
    const st = { saving: false, alerts: [], storeProfiles: {} };
    const customAlert = async (msg) => { st.alerts.push(msg); };
    const handleSaveHours = P.hours({ useCallback: (fn) => fn, user: app.user, isRTL: true, updateProfile: W.updateProfile, authService: auth,
        setHoursSaving: (v) => { st.saving = v; },
        updateStoreProfile: (uid, patch) => { st.storeProfiles = { ...st.storeProfiles, [uid]: { ...st.storeProfiles[uid], ...clone(patch) } }; },
        notifySetupGapsChanged: () => {}, customAlert });
    // رسمُ اللوحة لهذا الجزء: عنصرُها ⇐ البطاقاتُ الحقيقيّة (بلا خطّافات: نداءٌ مباشر) ⇐ العنصرُ الكسول للمحرّر.
    const dash = () => P.cards({ React: L.React, SellerSetupCards, user: app.user, isRTL: true, customAlert,
        myWorkingHours: P.myHours({ storeProfiles: st.storeProfiles, user: app.user }), hoursSaving: st.saving,
        handleSaveHours, verifyLocked: false });
    const el = dash();
    const lazyEls = findAll(el.t(el.p), (n) => typeof n.t === 'function' && typeof n.t.loader === 'function');
    const mods = await Promise.all(lazyEls.map((n) => n.t.loader()));
    const mine = lazyEls.filter((_, i) => mods[i] && mods[i].default === Editor);
    const { misses, press } = presser();
    const out = { found: mine.length, misses };
    if (mine.length !== 1) return out;
    const Lazy = mine[0].t;
    const editorProps = () => { const e = dash(); const w = findAll(e.t(e.p), (n) => n.t === Lazy); return w.length === 1 ? w[0].p : null; };
    const draw = () => { const p = editorProps(); return L.R.render(() => Editor(p)); };
    let tree = draw();
    // صفُّه بلا ساعات ⇒ أوّلُ زيارة: البطاقةُ مفتوحةٌ على الخيارين، ولا ساعاتِ ولا حفظَ قبل أن يختار (v17.44).
    out.asked = !isOpen(tree) && !isFolded(tree) && findAll(tree, (n) => n.t === 'button').map((n) => n.p['aria-pressed']).join() === 'false,false';
    press(tree, 'ساعات لكلّ يوم'); tree = draw();
    out.startOpen = isOpen(tree);
    timeInputs(tree)[1].p.onChange({ target: { value: '23:30' } }); tree = draw();
    srv.next.push({ on: 'update', kind: 'offline' });
    press(tree, 'حفظ وتصغير');
    await settle(); tree = draw();
    out.fail = { open: isOpen(tree), typed: sundayTo(tree), alerts: st.alerts.splice(0), db: clone(srv.rows.seller.working_hours), saving: st.saving };
    if (!out.fail.open) { press(tree, 'تعديل'); tree = draw(); }   // (في الكسرات: طُوي على الفشل — يُفتح ليُكمَل)
    press(tree, 'حفظ وتصغير');
    await settle(); tree = draw();
    out.ok = { open: isOpen(tree), alerts: st.alerts.splice(0), db: clone(srv.rows.seller.working_hours), value: clone((editorProps() || {}).value) };
    // الزيارةُ التالية: محرّرٌ يُركَّب من جديد بما تمرّره البطاقاتُ الآن — مطويٌّ على ما حُفظ لا على الافتراضيّ.
    const L2 = makeLoader(m && m[EDITOR] ? { [EDITOR]: m[EDITOR] } : {});
    const Fresh = L2.load(EDITOR).default;
    L2.done();
    const p2 = editorProps();
    let t2 = L2.R.render(() => Fresh(p2));
    const folded = isFolded(t2);
    if (folded) { press(t2, 'تعديل'); t2 = L2.R.render(() => Fresh(p2)); }
    out.next = { folded, sunday: sundayTo(t2) };
    Object.assign(out, { jumps, unhandled: unhandled.length - u0 });
    return out;
};
const chainOk = (o, T) => o.found === 1 && o.asked && o.startOpen && o.misses.length === 0
    && o.fail.open && o.fail.typed === '23:30' && same(o.fail.alerts, [WARN + T.offline]) && o.fail.db === null && o.fail.saving === false
    && !o.ok.open && same(o.ok.alerts, [HOURS_OK]) && !!o.ok.db && o.ok.db.days['0'][0][1] === '23:30' && same(o.ok.value, o.ok.db)
    && o.next.folded && o.next.sunday === '23:30'
    && same(o.jumps, ['setup-hours']) && o.unhandled === 0;         // انطوى مرّةً واحدة ⇒ تُعاد إليه الصفحةُ مرّةً واحدة

/* ═════════════════════════ ⑨–⑪ تبدّلُ الحساب في مكانه — v17.32 (AUD-TQ-4) · v17.32 (AUD-TQ-9) ═════════════════════════ */
// تاجران لكلٍّ ساعاتُه المحفوظة، والثاني يدخل في تبويبٍ آخر واللوحةُ مفتوحةٌ للأوّل. صفُّ الثاني نسخةُ صفّ الأوّل بأعمدته
// (ومنها أعمدةُ الدبّوس): الخادمُ المزيَّف يرفض عموداً لا يعرفه صفُّه، والحيُّ يعرفها لكلّ حساب — فلا يكون أرحمَ ولا أقسى.
const SELLER_B = { id: 'seller2', name: 'تاجرٌ ثانٍ', userType: 'seller', phone: '0500000003', contactPhone: '0500000003' };
const HOURS_A = HOURS;                                                                // الأحدُ حتى ٢٣:٣٠
const HOURS_B = clone({ ...VALID, days: { ...VALID.days, 0: day('09:00', '21:00') } });
const HOURS_OLD = clone({ ...VALID, days: { ...VALID.days, 0: day('07:00', '13:00') } });     // ما بقي في الجهاز من قبل
const DRAFT_A = clone({ ...HOURS_A, days: { ...HOURS_A.days, 0: day('09:00', '20:15') } });   // مسوّدةُ الأوّل
const DRAFT_B = clone({ ...HOURS_B, days: { ...HOURS_B.days, 0: day('10:00', '21:00') } });
const switchEnv = (m, stubs) => {
    const w = sellerEnv(m, stubs);
    w.srv.rows.seller.working_hours = clone(HOURS_A);
    w.srv.rows[SELLER_B.id] = { ...clone(w.srv.rows.seller), id: SELLER_B.id, name: SELLER_B.name, shop: 'متجرٌ ثانٍ',
        phone: SELLER_B.phone, contact_phone: SELLER_B.contactPhone, followed_merchants: [], working_hours: clone(HOURS_B) };
    // تبدّلُ الحساب كما في `test-account-card.js`: جلسةُ الطلبات ⇐ ذاكرةُ المصادقة ⇐ مرجعُ React والرسم.
    w.switchTo = (u) => { w.srv.session = u.id; w.env.setMem({ ...u }); w.app.switchTo({ ...u }); };
    return w;
};
const wtag = (x) => `${x.table}:${x.uid}@${x.sess}`;                                  // كتابةٌ: الجدول · الصفّ · جلسةُ إرسالها

/**
 * ⑨ v17.32 (AUD-TQ-4) — React يُبقي العنصرَ ما بقي نوعُه ومفتاحُه، ويُعيد تركيبَه بخاناتٍ فارغةٍ حين يتبدّل المفتاح؛ و`miniReact` لا يعرف
 * المفاتيح. فيُرسم المحرّرُ بمفتاحه كما يرسمه React: مفتاحٌ آخرُ ⇒ تركيبٌ جديد (محمِّلٌ جديدٌ بكسرات المحرّر وحدها).
 */
const keyedEditor = (m) => {
    let inst = null, key;
    const mounts = [];
    const draw = (p) => {
        if (!inst || !Object.is(p.key, key)) {
            const Lx = makeLoader(m && m[EDITOR] ? { [EDITOR]: m[EDITOR] } : {});
            inst = { R: Lx.R, C: Lx.load(EDITOR).default };
            Lx.done();
            key = p.key;
            mounts.push(String(p.key));
        }
        return inst.R.render(() => inst.C(p));
    };
    return { draw, mounts };
};
const switchCardsFlow = async (m) => {
    const out = {};
    for (const draft of [null, '20:15']) {             // ساعاتُ الأوّل المحفوظة · ثمّ مسوّدتُه والمحرّرُ مفتوح
        const w = switchEnv(m, chainStubs());
        const P = sdPieces(w.L);
        const { SellerSetupCards } = w.L.load(CARDS);
        const Editor = w.L.load(EDITOR).default;
        w.L.done();
        // دليلُ المتاجر يبدأ بلقطةٍ من الجهاز قد تكون أقدمَ من الصفّ — واللوحةُ تعرض صفَّ الحساب وتكتب فوقه (v17.44).
        const st = { saving: false, alerts: [],
            storeProfiles: { seller: { workingHours: clone(HOURS_OLD) }, [SELLER_B.id]: { workingHours: clone(HOURS_OLD) } } };
        w.switchTo({ ...SELLER, workingHours: clone(HOURS_A) });
        const customAlert = async (msg) => { st.alerts.push(msg); };
        // اللوحةُ تُرسم لحسابها الحاضر، وكاتبُ الساعات يُبنى بحساب رسمه (`useCallback` تبعيّتُه `user`).
        const dash = () => {
            const user = w.app.user;
            const handleSaveHours = P.hours({ useCallback: (fn) => fn, user, isRTL: true, updateProfile: w.W.updateProfile, authService: w.auth,
                setHoursSaving: (v) => { st.saving = v; },
                updateStoreProfile: (uid, patch) => { st.storeProfiles = { ...st.storeProfiles, [uid]: { ...st.storeProfiles[uid], ...clone(patch) } }; },
                notifySetupGapsChanged: () => {}, customAlert });
            return P.cards({ React: w.L.React, SellerSetupCards, user, isRTL: true, customAlert,
                myWorkingHours: P.myHours({ storeProfiles: st.storeProfiles, user }), hoursSaving: st.saving, handleSaveHours, verifyLocked: false });
        };
        const el = dash();
        const lazyEls = findAll(el.t(el.p), (n) => typeof n.t === 'function' && typeof n.t.loader === 'function');
        const mods = await Promise.all(lazyEls.map((n) => n.t.loader()));
        const mine = lazyEls.filter((_, i) => mods[i] && mods[i].default === Editor);
        if (mine.length !== 1) return { found: mine.length };
        const Lazy = mine[0].t;
        const editorProps = () => { const e = dash(); const f = findAll(e.t(e.p), (n) => n.t === Lazy); return f.length === 1 ? f[0].p : null; };
        const ke = keyedEditor(m);
        const draw = () => ke.draw(editorProps());
        const { misses, press } = presser();
        const u0 = unhandled.length;
        let tree = draw();
        const r = { misses, foldedA: isFolded(tree) };
        press(tree, 'تعديل'); tree = draw();
        r.shownA = sundayTo(tree);                     // الحضورُ أوّلاً: ساعاتُ الأوّل على الشاشة قبل التبدّل
        if (draft) {
            timeInputs(tree)[1].p.onChange({ target: { value: draft } }); tree = draw();
            r.typed = sundayTo(tree);
        } else {
            press(tree, '▲ تصغير'); tree = draw();     // يُطوى بلا مسوّدة: المحفوظُ وحده في خاناته
            r.refolded = isFolded(tree);
        }
        w.switchTo({ ...SELLER_B, workingHours: clone(HOURS_B) });
        tree = draw();
        r.foldedB = isFolded(tree);
        if (!isOpen(tree)) { press(tree, 'تعديل'); tree = draw(); }
        r.shownB = sundayTo(tree);                     // ما يراه الثاني حين يفتح المحرّر
        const w0 = w.srv.writes().length;
        press(tree, 'حفظ وتصغير');
        await settle();
        Object.assign(r, { rowA: clone(w.srv.rows.seller.working_hours), rowB: clone(w.srv.rows[SELLER_B.id].working_hours),
            writes: w.srv.writes().slice(w0).map(wtag), alerts: st.alerts, mounts: ke.mounts, unhandled: unhandled.length - u0 });
        out[draft ? 'draft' : 'saved'] = r;
    }
    return out;
};
const switchCardsOk = (o) => ['saved', 'draft'].every((k) => {
    const r = o[k];
    return !!r && r.misses.length === 0 && r.foldedA && r.shownA === '23:30' && r.foldedB && r.shownB === '21:00'
        && same(r.rowB, HOURS_B) && same(r.rowA, HOURS_A) && same(r.writes, ['users:seller2@seller2'])
        && same(r.alerts, [HOURS_OK]) && same(r.mounts, ['seller', 'seller2']) && r.unhandled === 0;
}) && o.saved.refolded && o.draft.typed === '20:15';

/**
 * ⑩ v17.32 (AUD-TQ-9 · VB-4) — حفظُ الساعات يبدأ للأوّل والحسابُ يتبدّل، في كلّ موضعٍ يقع فيه التبدّلُ فعلاً نسبةً إلى الكتابة:
 *   `stale` · زرٌّ من رسمٍ للأوّل يُضغط بعد التبدّل (كالزرّ القديم في ③ من `test-account-card.js`) ⇒ يردّه الحارسُ (`expectId`)
 *     قبل أن يُرسَل شيء: «⚠️ تبدّل الحساب».
 *   `token` · دخل تبويبٌ آخرُ بالثاني فصار رمزُه في التخزين المشترك، ولم يبلغ الخبرُ هذا التبويبَ بعد (الحسابُ في الذاكرة وفي
 *     الرسم ما زال الأوّل). والطلبُ يأخذ رمزَه من التخزين لحظةَ إرساله (`fetchWithAuth` ⇐ `getSession()` ⇐ `__loadSession` في
 *     supabase-js وauth-js 2.105.1، قُرئ)، والخبرُ يصل بعده بـ`BroadcastChannel` ⇒ يجتاز الحارسَ ويخرج برمز الثاني على صفّ الأوّل
 *     ⇒ صفرُ صفوفٍ (RLS) ⇒ «⚠️ لم يُحفظ» بلا مرآة.
 *   `flight` · خرج الطلبُ برمز الأوّل ثمّ تبدّل الحسابُ وجوابُه في الطريق (يُمسكه الخادمُ المزيَّف) ⇒ يُكتب صفُّ الأوّل وحده،
 *     والمرآةُ لملفّه — ولا يمسّ شيءٌ الثانيَ: لا صفُّه في القاعدة، ولا حسابُه في الرسم ولا في ذاكرة الجلسة. والرسالةُ على شاشة
 *     الثاني: حُفظت للحساب السابق ولم تتغيّر ساعاتُه — لا «✅» عن ساعاتٍ ليست له، ولا إعادةَ قراءةٍ لمساره (VB4-N1).
 *     و`flightEn` الموضعُ نفسُه بالواجهة الإنجليزيّة: الرسالةُ بالإنجليزيّة بلا حرفٍ عربيّ.
 *   ولا موضعَ بين `setHoursSaving(true)` والكاتب: لا انتظارَ بينهما، فتبدّلٌ هناك هو `stale` بعينه عند الحارس. (VB-4: كان هنا
 *   `mid` يُبدّل داخل `setHoursSaving` فلا يختلف عن `stale` في شيء، وغاب الطلبُ الذي في الطريق.)
 * ولكلٍّ ضابطٌ في بيئته بعد التبدّل: كاتبُ الحاضر يصل صفَّه.
 */
const hoursSwitchFlow = async (m) => {
    const out = {};
    for (const when of ['stale', 'token', 'flight', 'flightEn']) {
        const w = switchEnv(m);
        const P = sdPieces(w.L);
        w.L.done();
        const toB = () => w.switchTo({ ...SELLER_B });
        const flight = when.startsWith('flight');
        const piece = (user) => {
            const rec = { alerts: [], mirror: [], notify: 0, saving: [] };
            const save = P.hours({ useCallback: (fn) => fn, user, isRTL: when !== 'flightEn', updateProfile: w.W.updateProfile, authService: w.auth,
                setHoursSaving: (v) => { rec.saving.push(v); },
                updateStoreProfile: (uid, patch) => { rec.mirror.push([uid, clone(patch)]); },
                notifySetupGapsChanged: () => { rec.notify++; },
                customAlert: async (msg) => { rec.alerts.push(msg); } });
            return { rec, save };
        };
        // `during`: ما يقع والحفظُ قد بدأ ولم يُجَب بعد — ويُعيد ما يُسجَّل معه. و`ui0`/`mem0`: الحسابُ في الرسم وفي ذاكرة
        //    الجلسة قبل أن يصل الجواب (والرسمُ يحمل قوائمَ يضيفها `useProfileWrites`، فيُقارَن بنفسه لا بثابت).
        const call = async ({ rec, save }, wh, during) => {
            const w0 = w.srv.writes().length, u0 = unhandled.length;
            const before = { ui0: clone(w.app.user), mem0: clone(w.env.mem()) };
            const answered = save(clone(wh)).then((v) => v, (e) => 'رمى: ' + (e && e.message));
            const extra = during ? await during() : {};
            const ret = await answered;
            await settle();
            return { ret, ...rec, ...before, ...extra, writes: w.srv.writes().slice(w0).map(wtag), rowA: clone(w.srv.rows.seller.working_hours),
                rowB: clone(w.srv.rows[SELLER_B.id].working_hours), ui: clone(w.app.user), mem: clone(w.env.mem()),
                unhandled: unhandled.length - u0 };
        };
        const first = piece(w.app.user);                                  // كاتبُ الأوّل: من رسمه
        if (when === 'stale') toB();
        if (when === 'token') w.srv.session = SELLER_B.id;                // رمزُ الثاني في التخزين، والخبرُ لم يبلغ هذا التبويب
        if (flight) w.srv.hold = true;
        out[when] = await call(first, DRAFT_A, !flight ? null : async () => {
            await settle();
            const held = w.srv.held.length;                               // خرج برمز الأوّل، وجوابُه ممسَك
            toB();
            const after = { ui0: clone(w.app.user), mem0: clone(w.env.mem()) };
            w.srv.hold = false; w.srv.release();
            return { held, ...after };
        });
        if (when === 'token') toB();                                      // ثمّ يبلغه الخبر
        out[when + 'Own'] = await call(piece(w.app.user), DRAFT_B);       // الضابط: فما أعلاه للتبدّل لا للبيئة
    }
    return out;
};
const hoursSwitchOk = (o, T) => {
    const { stale: s, token: t, flight: f } = o;
    const refused = (r, msg, writes) => r.ret === false && same(r.alerts, [WARN + msg]) && same(r.writes, writes) && same(r.mirror, [])
        && r.notify === 0 && same(r.saving, [true, false]) && same(r.rowA, HOURS_A) && same(r.rowB, HOURS_B);
    // الحسابُ في الرسم وفي ذاكرة الجلسة: صاحبُه المنتظَر، وكما كان قبل الجواب — لم يُدمج فيه شيء.
    const kept = (r, who) => r.ui.id === who.id && r.mem.id === who.id && same(r.ui, r.ui0) && same(r.mem, r.mem0) && same(r.mem, who);
    const own = (c, rowA, ok = HOURS_OK) => c.ret === true && same(c.writes, ['users:seller2@seller2']) && same(c.rowB, DRAFT_B)
        && same(c.rowA, rowA) && same(c.mirror, [[SELLER_B.id, { workingHours: DRAFT_B }]]) && same(c.alerts, [ok]);
    // خرج برمز الأوّل قبل التبدّل: صفُّه وحده والمرآةُ لملفّه، ويُقال للحاضر إنها حُفظت للحساب السابق (لا «✅» ولا إعادةَ قراءةٍ
    //    لمساره) — والثاني كما هو في القاعدة والرسم والذاكرة.
    const landedA = (r, msg) => r.held === 1 && r.ret === true && same(r.writes, ['users:seller@seller']) && same(r.rowA, DRAFT_A)
        && same(r.rowB, HOURS_B) && same(r.mirror, [['seller', { workingHours: DRAFT_A }]]) && r.notify === 0 && same(r.alerts, [msg])
        && same(r.saving, [true, false]) && kept(r, SELLER_B);
    return refused(s, T.changed, []) && kept(s, SELLER_B)
        // يجتاز الحارسَ (الحسابُ هنا ما زال الأوّل)، ويخرج برمز الثاني على صفّ الأوّل فتردّه RLS — ولا يُدمج شيءٌ في الأوّل
        && refused(t, T.notSaved, ['users:seller@seller2']) && kept(t, SELLER)
        && landedA(f, HOURS_ELSEWHERE) && landedA(o.flightEn, HOURS_ELSEWHERE_EN) && !/[\u0600-\u06FF]/.test(o.flightEn.alerts.join(''))
        && own(o.staleOwn, HOURS_A) && own(o.tokenOwn, HOURS_A) && own(o.flightOwn, DRAFT_A) && own(o.flightEnOwn, DRAFT_A, HOURS_OK_EN)
        && [s, t, f, o.flightEn, o.staleOwn, o.tokenOwn, o.flightOwn, o.flightEnOwn].every((r) => r.unhandled === 0);
};

/** ⑪ v17.32 (AUD-TQ-9) — حفظُ الموقع في «مواقعي المحفوظة» يُنتظر قبل الدبّوس (خارج القطعة: وعدٌ مؤجَّل)، ويتبدّل الحسابُ وهو في الطريق. */
const PIN_B = { lat: 21.4858, lng: 39.1925, googleMapsLink: 'https://maps.google.com/?q=21.4858,39.1925' };
const NO_PIN = { lat: null, lng: null, link: null };
const pinOf = (p) => ({ lat: p.lat, lng: p.lng, link: p.googleMapsLink });
const pinSwitchFlow = async (m) => {
    const w = switchEnv(m);
    const P = sdPieces(w.L);
    w.L.done();
    const pins = () => Object.fromEntries(['seller', SELLER_B.id].map((id) => {
        const r = w.srv.rows[id];
        return [id, { lat: r.lat, lng: r.lng, link: r.google_maps_link }];
    }));
    const save = async (user, pin, during) => {
        const rec = { alerts: [], confirms: 0 };
        const w0 = w.srv.writes().length, u0 = unhandled.length;
        const branch = deferred();
        const run = (async () => {
            const branchOutcome = await branch.promise;
            await P.pin({ branchOutcome, updateProfile: w.W.updateProfile, user, authService: w.auth, ...pin, isRTL: true, maxLocations: 3, askMoreOnSaveText: w.L.load('src/utils/locationCapText.ts').askMoreOnSaveText,
                customAlert: async (msg) => { rec.alerts.push(msg); },
                customConfirm: async () => { rec.confirms++; return false; },
                history: { push: () => {} } });
        })();
        if (during) during();
        branch.resolve('added');
        let threw = null;
        try { await run; } catch (e) { threw = String(e && e.message || e); }
        await settle();
        return { ...rec, pins: pins(), writes: w.srv.writes().slice(w0).map(wtag), threw, unhandled: unhandled.length - u0 };
    };
    const out = { stale: await save(w.app.user, PIN, () => w.switchTo({ ...SELLER_B })) };   // `user` = من ضغط «حفظ الموقع»
    out.own = await save(w.app.user, PIN_B);           // الضابط: الحاضرُ يحفظ دبّوسَه فيصل صفَّه
    return out;
};
const pinSwitchOk = (o, T) => o.stale.alerts.length === 1 && o.stale.alerts[0].startsWith('📍 ') && o.stale.alerts[0].endsWith(T.changed)
    && same(o.stale.writes, []) && same(o.stale.pins, { seller: NO_PIN, seller2: NO_PIN }) && o.stale.confirms === 0
    && o.own.alerts.length === 1 && o.own.alerts[0].startsWith('✅ ') && same(o.own.writes, ['users:seller2@seller2'])
    && same(o.own.pins, { seller: NO_PIN, seller2: pinOf(PIN_B) })
    && [o.stale, o.own].every((r) => r.threw === null && r.unhandled === 0);

/* ═════════════════════════ ⑤–⑦ الوضعُ الضريبيّ ═════════════════════════ */
const VAT = 'src/components/seller/VatStatusCard.tsx';
const LS = new Map();
const VAT_KEY = 'taki_vat_seller';
const cacheStatus = () => (LS.has(VAT_KEY) ? JSON.parse(LS.get(VAT_KEY)).status : null);
const VAT_NO = '3' + '0'.repeat(13) + '3';
const VAT_NO_AR = '٣' + '٠'.repeat(13) + '٣';
// ردُّ postgrest-js على انقطاع الشبكة: لا يرمي — `error` وحالةُ صفر.
const OFFLINE_READ = { error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' }, data: null, count: null, status: 0, statusText: '', success: false };
const vatMount = (m) => {
    const [hm, lm] = splitMut(m);
    const srv = makeServer();
    srv.session = 'seller';
    const env = load(srv, hm);
    const rd = { fail: false, asked: [] };
    // قراءةُ البطاقة كما يُرسلها supabase-js، فوق صفّ المتجر في الخادم المزيَّف (RLS: صاحبُه وحده).
    const reader = { from: (table) => ({ select: (cols) => ({ eq: (col, val) => ({ maybeSingle: () => {
        rd.asked.push([table, cols, col, val]);
        const row = table === 'store_profiles' && col === 'store_id' && val === srv.session ? srv.stores[val] : null;
        const out = rd.fail ? OFFLINE_READ
            : { error: null, data: row ? { vat_number: row.vat_number, vat_status: row.vat_status } : null, count: null, status: 200, statusText: 'OK' };
        return new Promise((resolve) => setTimeout(() => resolve(clone(out)), 0));
    } }) }) }) };
    const rec = { alerts: [], notify: 0 };
    const L = makeLoader(lm, {
        'src/services/supabaseClient': { supabase: reader },
        'src/repositories/profileWrite': env.W,                       // `saveStoreVat` الحقيقيّ فوق الخادم المزيَّف
        'src/hooks/useVatMode': { useVatMode: () => ({ enabled: false, rate: 15 }) },
        'src/components/seller/SetupPath': { notifySetupGapsChanged: () => { rec.notify++; } },
    });
    const Card = L.load(VAT).default;
    L.done();
    const props = { userId: 'seller', isRTL: true, onAlert: (msg) => { rec.alerts.push(msg); } };
    return { srv, rd, rec, draw: () => L.R.render(() => Card(props)) };
};
/** أيُّ وجهٍ مرسوم — علامةٌ واحدةٌ بعينها، وإلّا «غامض». */
const vatView = (tree) => {
    const s = text(tree);
    const on = [
        ['skeleton', findAll(tree, (n) => n.p.className === 'taki-skeleton').length > 0],
        ['question', s.includes('هل أنت')],
        ['registered', s.includes('فواتير طلباتك تصدر')],
        ['not_registered', s.includes('أضف رقمك')],
    ].filter(([, x]) => x).map(([k]) => k);
    return on.length === 1 ? on[0] : 'غامض: ' + on.join('+');
};
const qButtons = (tree) => (vatView(tree) === 'question' ? findAll(tree, (n) => n.t === 'button') : []);
const yesBtn = (tree) => qButtons(tree)[0];
const noBtn = (tree) => qButtons(tree)[1];
const vatSnap = (v, tree) => {
    const yes = yesBtn(tree), no = noBtn(tree), input = findAll(tree, (n) => n.t === 'input')[0];
    const snap = { view: vatView(tree), draft: input ? input.p.value : null,
        yes: yes ? { label: text(yes), disabled: !!yes.p.disabled } : null, no: no ? { label: text(no), disabled: !!no.p.disabled } : null,
        alerts: v.rec.alerts.splice(0), notify: v.rec.notify, cache: cacheStatus(),
        db: { vat_number: v.srv.stores.seller.vat_number, vat_status: v.srv.stores.seller.vat_status },
        updates: v.srv.writes().filter((w) => w.table === 'store_profiles').length };
    v.rec.notify = 0;
    return snap;
};
const vatReadFlow = async (m) => {
    const out = {};
    // A — مسجّلٌ من زيارةٍ سابقة على هذا الجهاز، والقراءةُ في الخلفية تنقطع.
    LS.clear(); LS.set(VAT_KEY, JSON.stringify({ status: 'registered', vatNumber: VAT_NO }));
    let v = vatMount(m);
    Object.assign(v.srv.stores.seller, { vat_number: VAT_NO, vat_status: 'registered' });
    v.rd.fail = true;
    let before = vatView(v.draw());
    await settle();
    out.A = { before, after: vatView(v.draw()), cache: cacheStatus(), asked: v.rd.asked, alerts: v.rec.alerts, writes: v.srv.writes().length };
    // A2 — أوّلُ زيارةٍ على الجهاز (بلا لقطة) والقراءةُ تنقطع: يُرسم السؤالُ لا الهيكلُ أبداً، ولا يُخزَّن شيء.
    LS.clear();
    v = vatMount(m); v.rd.fail = true;
    before = vatView(v.draw());
    await settle();
    out.A2 = { before, after: vatView(v.draw()), stored: LS.has(VAT_KEY), asked: v.rd.asked.length };
    // A3 — الضابط: الزيارةُ نفسُها والقراءةُ تنجح ⇒ «مسجّل» (فبديلُ القراءة يبلغ الصفَّ فعلاً).
    LS.clear();
    v = vatMount(m);
    Object.assign(v.srv.stores.seller, { vat_number: VAT_NO, vat_status: 'registered' });
    before = vatView(v.draw());
    await settle();
    out.A3 = { before, after: vatView(v.draw()), cache: cacheStatus() };
    return out;
};
const vatReadOk = (o) => o.A.before === 'registered' && o.A.after === 'registered' && o.A.cache === 'registered'
    && same(o.A.asked, [['store_profiles', 'vat_number, vat_status', 'store_id', 'seller']]) && same(o.A.alerts, []) && o.A.writes === 0
    && o.A2.before === 'skeleton' && o.A2.after === 'question' && o.A2.stored === false && o.A2.asked === 1
    && o.A3.before === 'skeleton' && o.A3.after === 'registered' && o.A3.cache === 'registered';
/** «نعم» أو «لا» يفشل أوّلاً (انقطاع) ثمّ يُعاد. */
const vatSaveFlow = (pick, typed) => async (m) => {
    LS.clear();
    const v = vatMount(m);
    const { misses, press } = presser();
    v.draw(); await settle();
    let tree = v.draw();
    const out = { start: vatView(tree), misses };
    if (typed) {
        findAll(tree, (n) => n.t === 'input')[0].p.onChange({ target: { value: typed } });
        tree = v.draw();
        out.draft = findAll(tree, (n) => n.t === 'input')[0].p.value;
    }
    v.srv.next.push({ on: 'update', kind: 'offline' });
    await press(tree, pick); await settle(); tree = v.draw();
    out.fail = vatSnap(v, tree);
    await press(tree, pick); await settle(); tree = v.draw();
    out.ok = vatSnap(v, tree);
    return out;
};
const vatYesFlow = vatSaveFlow(yesBtn, VAT_NO_AR);
const vatNoFlow = vatSaveFlow(noBtn, null);
const failText = (a, T) => typeof a === 'string' && a.startsWith('\u274c ') && a.endsWith(': ' + T.offline);
const UNTOUCHED = { vat_number: null, vat_status: null };
const vatFailOk = (f, T) => f.view === 'question' && f.alerts.length === 1 && failText(f.alerts[0], T)
    && same(f.db, UNTOUCHED) && f.cache === 'unknown' && f.notify === 0 && f.updates === 1
    && !!f.yes && !!f.no && !f.no.disabled && f.yes.label.includes('نعم');
const vatYesOk = (o, T) => o.start === 'question' && o.draft === VAT_NO && o.misses.length === 0
    && vatFailOk(o.fail, T) && o.fail.draft === VAT_NO && !o.fail.yes.disabled
    && o.ok.view === 'registered' && o.ok.alerts.length === 1 && o.ok.alerts[0].startsWith('✅ ')
    && same(o.ok.db, { vat_number: VAT_NO, vat_status: 'registered' }) && o.ok.cache === 'registered' && o.ok.notify === 1 && o.ok.updates === 2;
const vatNoOk = (o, T) => o.start === 'question' && o.misses.length === 0 && vatFailOk(o.fail, T)
    && o.ok.view === 'not_registered' && same(o.ok.alerts, []) && same(o.ok.db, { vat_number: null, vat_status: 'not_registered' })
    && o.ok.cache === 'not_registered' && o.ok.notify === 1 && o.ok.updates === 2;

/* ═════════════════════════ ⑧ حرّاسُ المحمِّل ═════════════════════════ */
const guardFlow = async () => {
    const thrown = (fn) => { try { fn(); return null; } catch (e) { return String(e && e.message || e); } };
    return {
        notUnique: thrown(() => makeLoader({ [EDITOR]: [{ anchor: 'setExpanded(false)', to: 'void 0' }] }).load(EDITOR)),
        notInjected: thrown(() => { const L = makeLoader({ 'src/pages/Profile.tsx': [{ anchor: 'x', to: 'y' }] }); L.load(EDITOR); L.done(); }),
        outside: thrown(() => sdPieces(makeLoader({ [SD]: [{
            anchor: 'const [hoursSaving, setHoursSaving] = useState(false);', to: 'const [hoursSaving, setHoursSaving] = useState(true);' }] }))),
    };
};
const guardOk = (o) => String(o.notUnique).includes(E_UNIQUE) && String(o.notInjected).includes(E_UNUSED) && String(o.outside).includes(E_OUTSIDE);

/* ═════════════════════════ الكسرات ═════════════════════════ */
const mut = (rel, anchor, to) => ({ [rel]: [{ anchor, to }] });
const K = {
    whIgnore: mut(EDITOR, '.then((ok) => { if (ok !== false) { setDraft(null); fold(); } });', '.then(() => { setDraft(null); fold(); });'),
    whEarly: mut(EDITOR, 'void Promise.resolve(onSave({ enabled: kind === \'days\', days: folded.days })).then((ok) => { if (ok !== false) { setDraft(null); fold(); } });',
        'onSave({ enabled: kind === \'days\', days: folded.days }); setDraft(null); fold();'),
    whTrueOnly: mut(EDITOR, 'if (ok !== false)', 'if (ok === true)'),
    sdVoid: mut(SD, 'await updateProfile({ workingHours: wh }, user.id);', 'void updateProfile({ workingHours: wh }, user.id);'),
    sdNoWrite: mut(SD, '            await updateProfile({ workingHours: wh }, user.id);\n', ''),
    sdMirrorFirst: mut(SD, '            await updateProfile({ workingHours: wh }, user.id);\n            updateStoreProfile(user.id, { workingHours: wh } as any);\n',
        '            updateStoreProfile(user.id, { workingHours: wh } as any);\n            await updateProfile({ workingHours: wh }, user.id);\n'),
    sdCatchTrue: mut(SD, "'Could not save the working hours.'))); return false; }", "'Could not save the working hours.'))); return true; }"),
    sdSpinner: mut(SD, '        finally { setHoursSaving(false); }\n', ''),
    sdNoUser: mut(SD, '        if (!user) return false;\n        setHoursSaving(true);\n', '        if (!user) return true;\n        setHoursSaving(true);\n'),
    sdPinSwallow: mut(SD, '.then(() => null, (e) => e);', '.then(() => null, () => null);'),
    sdPinOn: mut(SD, "(pinErr?.message || '')); return; }", "(pinErr?.message || '')); }"),
    sdWrap: mut(SD, 'onSaveHours={handleSaveHours}', 'onSaveHours={(wh: any) => { void handleSaveHours(wh); }}'),
    cardsWrap: mut(CARDS, 'onSave={onSaveHours as never}', 'onSave={((v: unknown) => { void onSaveHours(v); }) as never}'),
    cardsNoValue: mut(CARDS, 'value={workingHours as never}', 'value={null as never}'),
    vatNoGuard: mut(VAT, '                if (error) { setSettled(true); return; }\n', ''),
    vatGuardUnsettled: mut(VAT, '{ setSettled(true); return; }', '{ return; }'),
    vatYesIgnored: mut(VAT, 'if (!(await save(n))) return;', 'await save(n);'),
    vatNoIgnored: mut(VAT, 'if (!(await save(null))) return;', 'await save(null);'),
    vatSpinner: mut(VAT, '            setSaving(false);\n', ''),
    vatSilent: mut(VAT, "onAlert((isRTL ? '\u274c", "void ((isRTL ? '\u274c"),
};
/**
 * v17.32 (AUD-TQ-4) · v17.32 (AUD-TQ-9) — كسراتُ تبدّل الحساب. «الحاضر»: الحسابُ المسجَّلُ لحظةَ الكتابة (ذاكرةُ الجلسة، كما تقرؤها
 * صفحةُ المتجر في `ownerNow`) لا صاحبُ الرسم الذي ضُغط زرُّه — وبه يجتاز الحارسُ كلَّ تبدّل.
 */
const NOW = "authService.getUser()?.id ?? ''";
const PW = 'src/repositories/profileWrite.ts';
const PWS = 'src/context/profileWrites.ts';
const KX = {
    hoursFromDirectory: mut(SD, '= (user as any)?.synthetic ? undefined : (user as any)?.workingHours ?? null;',
        "= (storeProfiles[user?.id || ''] as any)?.workingHours ?? ((user as any)?.synthetic ? undefined : (user as any)?.workingHours ?? null);"),
    cardsNoKey: mut(CARDS, '<WorkingHoursEditor key={userId} value=', '<WorkingHoursEditor value='),
    hoursNoExpect: mut(SD, 'updateProfile({ workingHours: wh }, user.id)', 'updateProfile({ workingHours: wh })'),
    hoursExpectNow: mut(SD, 'updateProfile({ workingHours: wh }, user.id)', `updateProfile({ workingHours: wh }, ${NOW})`),
    pinNoExpect: mut(SD, "updateProfile({ lat, lng, googleMapsLink }, user?.id ?? '')", 'updateProfile({ lat, lng, googleMapsLink })'),
    pinExpectNow: mut(SD, "updateProfile({ lat, lng, googleMapsLink }, user?.id ?? '')", `updateProfile({ lat, lng, googleMapsLink }, ${NOW})`),
    // v17.32 (VB-4) — الطلبُ الذي في الطريق (`flight`) ورمزُ الثاني قبل خبره (`token`):
    hoursMirrorNow: mut(SD, 'updateStoreProfile(user.id, { workingHours: wh } as any);', `updateStoreProfile(${NOW}, { workingHours: wh } as any);`),
    zeroRowsSaved: mut(PW, "    if (!Array.isArray(res.data) || res.data.length !== 1) throw new ProfileWriteError('not_saved', res.data);\n", ''),
    uiAnyAccount: mut(PWS, 'setUser((prev: any) => (prev && prev.id === uid ? { ...prev, ...defined } : prev));',
        'setUser((prev: any) => (prev ? { ...prev, ...defined } : prev));'),
    memAnyAccount: mut(PWS, 'if (mem && mem.id === uid) authService.setUser(', 'if (mem) authService.setUser('),
    // v17.32 (VB4-N1) — الجوابُ بعد التبدّل: حارسُ «الحاضرُ غيرُ صاحب الحفظ» · وغيابُ ذاكرة الجلسة ليس حساباً آخر ·
    //    وما حُفظ حُفظ (`true`) · ولا إعادةَ قراءةٍ لمسار الحاضر قبل الرسالة.
    hoursNoElsewhere: mut(SD, 'if ((authService.getUser()?.id ?? user.id) !== user.id) { await customAlert(', 'if (false) { await customAlert('),
    hoursGoneIsElsewhere: mut(SD, '(authService.getUser()?.id ?? user.id) !== user.id', 'authService.getUser()?.id !== user.id'),
    hoursElsewhereFalse: mut(SD, 'hours did not change."); return true; }', 'hours did not change."); return false; }'),
    hoursElsewhereNotify: mut(SD, '!== user.id) { await customAlert(', '!== user.id) { notifySetupGapsChanged(); await customAlert('),
};
// أسبابُ السقوط: ما للأوّل يصل صفَّ الثاني — ويُقال إنه حُفظ للحساب السابق (VB4-N1) وهو في صفّ الحاضر.
const hoursLanded = (r) => r.ret === true && same(r.rowB, DRAFT_A) && same(r.writes, ['users:seller2@seller2'])
    && same(r.alerts, [HOURS_ELSEWHERE]);
const pinLanded = (r) => same(r.pins.seller2, pinOf(PIN)) && same(r.writes, ['users:seller2@seller2'])
    && r.alerts.length === 1 && r.alerts[0].startsWith('✅ ');

(async () => {
    console.log('\n🕐 بطاقاتُ تهيئة المتجر: ساعاتُ العمل والوضعُ الضريبيّ — بالتنفيذ');
    global.document = { documentElement: { lang: 'ar' }, getElementById: (id) => (id === 'setup-hours' ? {} : null) };
    global.localStorage = { getItem: (k) => (LS.has(k) ? LS.get(k) : null), setItem: (k, v) => { LS.set(k, String(v)); }, removeItem: (k) => { LS.delete(k); } };
    const T = texts();
    const SUITE = [
        ['①', editorFlow, editorOk, 'المحرّر: لا يُطوى والحفظُ في الطريق · «لم يُحفظ» يُبقيه مفتوحاً على ما كُتب · والنجاحُ يطويه'],
        ['②', hoursFlow, hoursOk, '`handleSaveHours`: «✅» بعد أن تكتب القاعدةُ ثمّ المرآة · والانقطاعُ والرفضُ «⚠️» بسببهما و`false` بلا مرآة · وذاكرةُ جلسةٍ فارغةٌ ليست حساباً آخر'],
        ['③', pinFlow, pinOk, 'دبّوسُ الخريطة: فشلُه يُقال بسببه ويقف قبل «✅» · ونجاحُه يكتب ثمّ «✅» · و«cap» لا يكتب'],
        ['④', chainFlow, chainOk, 'السلسلة: عنصرُ اللوحة ⇐ البطاقات ⇐ المحمِّلُ الكسول ⇐ المحرّر ⇐ القاعدة — الفشلُ يُبقيه مفتوحاً والنجاحُ يطويه ويصله'],
        ['⑤', vatReadFlow, vatReadOk, 'الضريبةُ — قراءةٌ تنقطع: «مسجّل» يبقى ولا يُسأل ثانيةً · وبلا لقطةٍ يُرسم السؤالُ لا الهيكلُ أبداً'],
        ['⑥', vatYesFlow, vatYesOk, '«نعم» يفشل: «❌» وحدها · والسؤالُ باقٍ بالرقم · والقاعدةُ والجهازُ كما كانا · ثمّ الإعادةُ تحفظ'],
        ['⑦', vatNoFlow, vatNoOk, '«لا، لست مسجّلاً» يفشل: «❌» وحدها · والسؤالُ باقٍ · والقاعدةُ كما كانت · ثمّ الإعادةُ تحفظ بلا رسالة'],
        ['⑨', switchCardsFlow, switchCardsOk, 'تبدّلُ الحساب والبطاقاتُ مرسومة: يُعاد تركيبُ المحرّر بساعات الثاني لا ساعاتِ الأوّل ولا مسوّدتِه · و«حفظ وتصغير» يكتب للثاني ما رآه'],
        ['⑩', hoursSwitchFlow, hoursSwitchOk, 'حفظُ الساعات يبدأ للأوّل والحسابُ يتبدّل: زرٌّ قديم ⇒ «⚠️ تبدّل الحساب» بلا إرسال · رمزُ الثاني قبل خبره ⇒ ترفضه RLS و«⚠️ لم يُحفظ» · والطلبُ في الطريق ⇒ صفُّ الأوّل وحده ومرآتُه، والثاني لا يُمسّ، ويُقال له «حُفظت للحساب السابق» لا «✅» (وبالإنجليزيّة) · وكاتبُ الحاضر يصل صفَّه'],
        ['⑪', pinSwitchFlow, pinSwitchOk, 'الدبّوسُ والحسابُ يتبدّل وحفظُ الموقع في الطريق: لا كتابةَ في صفّ أحد · «📍…تبدّل الحساب» بلا «✅» · والحاضرُ يحفظ دبّوسَه'],
    ];
    const flows = Object.fromEntries(SUITE.map(([n, flow, ok]) => [n, { flow, ok }]));
    for (const [n, flow, ok, label] of SUITE) {
        const out = await attempt(n, flow);
        check(`${n} ${label}`, holds(ok, out, T), JSON.stringify(out).slice(0, 1200));
    }
    const g = await attempt('⑧', guardFlow);
    check('⑧ حرّاسُ المحمِّل: مرساةٌ غيرُ فريدة · كسرةٌ لم تُحقن · كسرةٌ خارج قطع اللوحة — كلٌّ يوقف الفحصَ بسببه', holds(guardOk, g), JSON.stringify(g));

    console.log('\n🔨 كسراتٌ مقصودة — كلٌّ يُسقط فحصَه لسببه');
    const k = async (n, label, mutation, reason, why) => {
        const { flow, ok } = flows[n];
        const out = await attempt(`🔨 ${label}`, flow, mutation);
        check(`${label} ⇒ ${why} فيسقط ${n}`, holds((o) => !ok(o, T) && reason(o), out, T), JSON.stringify(out).slice(0, 900));
    };
    await k('①', 'المحرّرُ يتجاهل الجواب', K.whIgnore, (o) => o.openWhilePending && !o.openAfterFalse,
        'يُطوى على «لم يُحفظ» فيُرى ما لم يُحفظ ملخّصاً كأنه حُفظ');
    await k('①', 'المحرّرُ يُطوى قبل الجواب (ما قبل v17.32)', K.whEarly, (o) => o.openWhilePending === false,
        'يُطوى والحفظُ في الطريق');
    await k('①', 'المحرّرُ لا يُطوى إلّا على `true`', K.whTrueOnly, (o) => o.foldedAfterTrue && o.foldedAfterVoid === false,
        'منادٍ لا يُعيد شيئاً (العقدُ المُعلَن) يبقى محرّرُه مفتوحاً بعد الحفظ');
    await k('②', 'الكاتبُ لا يُنتظر (`void updateProfile`)', K.sdVoid,
        (o) => o.off.ret === true && same(o.off.alerts[0], [HOURS_OK, null]) && o.off.unhandled >= 1,
        'يُقال «✅» والقاعدةُ لم تُكتب، ويبقى رفضُها بلا ممسك');
    await k('②', 'بلا كتابة', K.sdNoWrite, (o) => o.ok.ret === true && o.ok.db === null && o.ok.writes === 0 && same(o.ok.alerts[0], [HOURS_OK, null]),
        'يُقال «✅» ولا شيء يصل القاعدة');
    await k('②', 'المرآةُ قبل الكتابة', K.sdMirrorFirst, (o) => o.off.ret === false && o.off.mirror.length === 1,
        'تَعرض صفحةُ المتجر ساعاتٍ رفضتها القاعدة');
    await k('②', 'الفشلُ يُعيد `true`', K.sdCatchTrue, (o) => o.off.ret === true && o.off.alerts[0][0].startsWith(WARN),
        'يطوي المحرّرُ ساعاتٍ لم تُحفظ مع رسالة الفشل');
    await k('②', 'بلا `setHoursSaving(false)`', K.sdSpinner, (o) => same(o.off.saving, [true]),
        'يبقى زرُّ الحفظ «جارٍ الحفظ…» بعد الفشل');
    await k('②', 'بلا حساب ⇒ `true`', K.sdNoUser, (o) => o.noUser.ret === true && o.noUser.writes === 0,
        'يُطوى المحرّرُ قبل أن يُعرف الحساب ولم يُكتب شيء');
    await k('③', 'رفضُ الدبّوس يُبتلع', K.sdPinSwallow, (o) => o.off.alerts.length === 1 && o.off.alerts[0].startsWith('✅ ') && o.off.pin.lat === null,
        'يُقال «✅ حُفظ» والدبّوسُ لم يتحرّك');
    await k('③', 'الدبّوسُ لا يقف بعد فشله', K.sdPinOn, (o) => o.off.alerts.length === 2 && o.off.alerts[0].endsWith(T.offline) && o.off.alerts[1].startsWith('✅ '),
        'تتبع رسالةَ الفشل «✅ حُفظ» متناقضةً معها');
    await k('④', 'اللوحةُ تلفّ الكاتبَ فتُسقط جوابه', K.sdWrap, (o) => o.fail.open === false && same(o.fail.alerts, [WARN + T.offline]),
        'يُطوى المحرّرُ على فشلٍ قالته رسالتُه');
    await k('④', 'البطاقاتُ تلفّ الكاتبَ فتُسقط جوابه', K.cardsWrap, (o) => o.fail.open === false && same(o.fail.alerts, [WARN + T.offline]),
        'يُطوى المحرّرُ على فشلٍ قالته رسالتُه');
    await k('④', 'البطاقاتُ لا تمرّر الساعاتِ المحفوظة', K.cardsNoValue,
        (o) => !!o.ok.db && o.ok.db.days['0'][0][1] === '23:30' && o.next.folded === false && o.next.sunday === undefined,
        'تُفتح الزيارةُ التالية كأنه لم يُجب قطّ، وما حُفظ لا يُرى');
    await k('⑤', 'بلا حارس القراءة الفاشلة', K.vatNoGuard, (o) => o.A.after === 'question' && o.A.cache === 'unknown',
        'يُسأل المسجَّلُ ثانيةً ويُمحى «مسجّل» من الجهاز');
    await k('⑤', 'الحارسُ لا يحسم', K.vatGuardUnsettled, (o) => o.A2.after === 'skeleton',
        'يبقى الهيكلُ الشبحيّ إلى الأبد في أوّل زيارة');
    await k('⑥', 'جوابُ «نعم» يُتجاهل', K.vatYesIgnored,
        (o) => o.fail.alerts.length === 2 && o.fail.view === 'registered' && o.fail.cache === 'registered' && same(o.fail.db, UNTOUCHED),
        'يُقال «❌» ثمّ «✅» ويُخزَّن «مسجّل» والقاعدةُ بلا رقم');
    await k('⑥', 'بلا `setSaving(false)`', K.vatSpinner, (o) => o.fail.yes && o.fail.yes.disabled === true,
        'يبقى «نعم» معطّلاً على «جاري الحفظ…» بعد الفشل');
    await k('⑥', 'الفشلُ صامت', K.vatSilent, (o) => o.fail.alerts.length === 0 && o.fail.view === 'question',
        'لا يُقال للتاجر إن رقمه لم يُحفظ');
    await k('⑦', 'جوابُ «لا» يُتجاهل', K.vatNoIgnored,
        (o) => o.fail.view === 'not_registered' && o.fail.cache === 'not_registered' && same(o.fail.db, UNTOUCHED),
        'يُعرض «غير مسجّل» ويُخزَّن والقاعدةُ كما كانت');
    await k('⑦', 'الفشلُ صامت', K.vatSilent, (o) => o.fail.alerts.length === 0 && o.fail.view === 'question',
        'لا يُقال للتاجر إن جوابه لم يُحفظ');

    // v17.32 (AUD-TQ-4) · v17.32 (AUD-TQ-9) — كسرةٌ تُشغَّل على كلّ فحصٍ في الجدول: يسقط ما سُمّي وحده ولسببه، وما سواه أخضر.
    //    وفحصٌ لا يقرأ الملفَّ المكسور (`E_UNUSED`) لا تبلغه الكسرةُ أصلاً — كأنها على القرص لا في الذاكرة.
    console.log('\n🔨 كسراتُ تبدّل الحساب — كلٌّ يُسقط فحصَه وحده لسببه');
    // `expect`: فحصٌ أو أكثرُ بترتيب الجدول، و`reason` دالّةٌ واحدة أو سببٌ لكلّ فحص — v17.32 (VB-4).
    const kx = async (expect, label, mutation, reason, why) => {
        const want = [].concat(expect);
        const fell = [], reached = [], outs = {};
        for (const [n, { flow, ok }] of Object.entries(flows)) {
            const out = await attempt(`🔨 ${label} · ${n}`, flow, mutation);
            if (out.error && out.error.startsWith(E_UNUSED)) continue;
            reached.push(n);
            outs[n] = out;
            if (!holds(ok, out, T)) fell.push(n);
        }
        const because = (n) => holds(typeof reason === 'function' ? reason : reason[n], outs[n], T);
        const alone = ['وحده', 'وحدهما'][want.length - 1] || 'وحدها';
        check(`${label} ⇒ ${why} فيسقط ${want.join(' و')} ${alone} (بلغت: ${reached.join(' ') || 'لا شيء'})`,
            same(fell, want) && want.every(because),
            `سقط: ${fell.join(' ') || 'لا شيء'} — ` + fell.map((n) => n + ' ' + JSON.stringify(outs[n]).slice(0, 700)).join(' ‖ '));
    };
    await kx('⑨', 'المحرّرُ بلا `key={userId}`', KX.cardsNoKey,
        (o) => o.draft.rowB.days['0'][0][1] === '20:15' && o.draft.shownB === '20:15' && same(o.draft.writes, ['users:seller2@seller2']),
        'تبقى مسوّدةُ الأوّل في المحرّر بعد التبدّل، و«حفظ وتصغير» يكتبها في صفّ الثاني');
    await kx('⑨', 'اللوحةُ تقرأ الساعاتِ من دليل المتاجر', KX.hoursFromDirectory,
        (o) => o.saved.shownA === '13:00' && o.saved.shownB === '13:00' && o.saved.rowB.days['0'][0][0] === '07:00',
        'يُعرض للتاجر ما بقي في جهازه من قبل، ويكتبه «حفظ وتصغير» فوق صفّه');
    await kx('⑩', 'الساعاتُ بلا `expectId`', KX.hoursNoExpect, (o) => hoursLanded(o.stale),
        'تُكتب مسوّدةُ الأوّل في صفّ الثاني، ويُقال إنها حُفظت للحساب السابق');
    await kx('⑩', 'الساعاتُ بمعرّف الحاضر لا الملتقَط', KX.hoursExpectNow, (o) => hoursLanded(o.stale),
        'يجتاز الحارسُ التبدّل فتُكتب مسوّدةُ الأوّل في صفّ الثاني، ويُقال إنها حُفظت للحساب السابق');
    await kx(['②', '⑩'], 'المرآةُ للحاضر لا لصاحب الحفظ', KX.hoursMirrorNow, {
        // VB4-N1 — وذاكرةُ جلسةٍ فرغت والجوابُ في الطريق: تذهب المرآةُ إلى لا أحد، وصاحبُ الحفظ لا يراها
        '②': (o) => same(o.gone.mirror, [['', { workingHours: VALID }, VALID]]) && same(o.gone.db, VALID),
        '⑩': (o) => same(o.flight.mirror, [[SELLER_B.id, { workingHours: DRAFT_A }]]) && same(o.flight.rowB, HOURS_B) && same(o.flight.rowA, DRAFT_A),
    }, 'يُكتب صفُّ الأوّل وتذهب مسوّدتُه إلى ملفّ متجر الثاني في الذاكرة (صفحتُه تعرضها حتى يُعاد التحميل)');
    await kx(['②', '⑩'], 'صفرُ صفوفٍ يُحسب حفظاً', KX.zeroRowsSaved, {
        '②': (o) => o.rls.ret === true && same(o.rls.alerts, [[HOURS_OK, null]]) && o.rls.db === null,
        '⑩': (o) => o.token.ret === true && same(o.token.alerts, [HOURS_OK]) && same(o.token.rowA, HOURS_A) && same(o.token.rowB, HOURS_B)
            && same(o.token.writes, ['users:seller@seller2']),
    }, 'تردّ RLS الطلبَ بصفر صفوفٍ ويُقال «✅» والقاعدةُ كما كانت');
    await kx('⑩', 'الحسابُ في الرسم يأخذ ما حُفظ لغيره', KX.uiAnyAccount,
        (o) => o.flight.ui.id === SELLER_B.id && same(o.flight.ui, { ...o.flight.ui0, workingHours: DRAFT_A })
            && same(o.flight.mem, SELLER_B) && same(o.flight.rowB, HOURS_B),
        'يُدمج ما حُفظ للأوّل في حساب الثاني المرسوم فتعرض لوحتُه ساعاتِ الأوّل');
    await kx('⑩', 'ذاكرةُ الجلسة تأخذ ما حُفظ لغيره', KX.memAnyAccount,
        (o) => same(o.flight.mem, { ...SELLER_B, workingHours: DRAFT_A }) && same(o.flight.ui, o.flight.ui0) && o.flight.ui.id === SELLER_B.id
            && same(o.flight.rowB, HOURS_B),
        'يُدمج ما حُفظ للأوّل في جلسة الثاني المخزّنة');
    await kx('⑩', 'جوابُ الساعات بعد التبدّل يُقال «✅»', KX.hoursNoElsewhere,
        (o) => same(o.flight.alerts, [HOURS_OK]) && same(o.flightEn.alerts, [HOURS_OK_EN]) && o.flight.notify === 1
            && same(o.flight.rowA, DRAFT_A) && same(o.flight.rowB, HOURS_B) && o.flight.ui.id === SELLER_B.id,
        'تقول شاشةُ الثاني «✅ تم حفظ ساعات العمل» عن ساعاتٍ حُفظت للأوّل وساعاتُه كما هي، ويُعاد مسارُه');
    await kx('②', 'ذاكرةُ جلسةٍ فارغةٌ تُعدّ حساباً آخر', KX.hoursGoneIsElsewhere,
        (o) => same(o.gone.alerts, [[HOURS_ELSEWHERE, VALID]]) && o.gone.notify === 0 && same(o.gone.db, VALID),
        'يُقال لصاحب الحفظ وحده إن ساعاته حُفظت «للحساب السابق»');
    await kx('⑩', 'ما حُفظ للأوّل يُعاد `false`', KX.hoursElsewhereFalse,
        (o) => o.flight.ret === false && o.flightEn.ret === false && same(o.flight.alerts, [HOURS_ELSEWHERE]) && same(o.flight.rowA, DRAFT_A),
        'يبقى محرّرُ الأوّل مفتوحاً على ساعاتٍ حُفظت كأنها لم تُحفظ');
    await kx('⑩', 'مسارُ الحاضر يُعاد قبل الرسالة', KX.hoursElsewhereNotify,
        (o) => o.flight.notify === 1 && o.flightEn.notify === 1 && same(o.flight.alerts, [HOURS_ELSEWHERE]),
        'يُعاد مسارُ الثاني المرشد عن ساعاتٍ لم تتغيّر له');
    await kx('⑪', 'الدبّوسُ بلا `expectId`', KX.pinNoExpect, (o) => pinLanded(o.stale),
        'يتحرّك دبّوسُ الثاني إلى موقع الأوّل ويُقال «✅ حُفظ»');
    await kx('⑪', 'الدبّوسُ بمعرّف الحاضر لا الملتقَط', KX.pinExpectNow, (o) => pinLanded(o.stale),
        'يجتاز الحارسُ التبدّل فيتحرّك دبّوسُ الثاني إلى موقع الأوّل ويُقال «✅ حُفظ»');

    console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} ناجح · ${fail} فاشل`);
    stage = 'انتهى';
    process.exitCode = fail === 0 ? 0 : 1;
    process.removeAllListeners('beforeExit');
})().catch((e) => { console.log('✗ تعذّر التشغيل: ' + (e && e.stack || e)); process.exit(1); });
