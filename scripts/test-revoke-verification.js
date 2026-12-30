#!/usr/bin/env node
'use strict';
/**
 * test-revoke-verification.js — سحبُ توثيقٍ معتمد (v17.35 · أمرُ ناصر ٢١ ديسمبر: «اعطني خانة الغاء التوثيق لأيّ سبب»)
 * ═══════════════════════════════════════════════════════════════════════════
 * يُشغَّل المكوّنُ الحقيقيُّ وطبقةُ بياناته الحقيقيّة (`ts.transpileModule` + `lib/miniReact`)، والمُستبدَلُ حدودٌ
 * ثلاثة: سياقُ التطبيق · عميلُ القاعدة · وطقمُ اللوحة (عرضٌ محض). وعميلُ القاعدة الوهميُّ يُرشّح الصفوف ويرتّبها
 * كما يفعل PostgREST، ويُصفّرها **بلا خطأ** حين تمنع RLS — كما تفعل القاعدة.
 *
 *  ① السببُ إلزاميّ: بلا سببٍ لا سؤالَ ولا نداء. وسببٌ من نقاطٍ وحدها يردّه الخادمُ فتُقال الجملةُ نفسُها لا رمزُه.
 *  ② سؤالُ التأكيد يقول الأثرَ والسببَ كما سيصل التاجر، والتراجعُ لا يُنادي شيئاً.
 *  ③ السحبُ نداءٌ واحدٌ بمعرّف المتجر والسبب مقلَّماً — ونقرتان سريعتان نداءٌ واحد.
 *  ④ النجاحُ يقول عددَ ما أُوقف كما أعادته القاعدة، ويُعاد جلبُ الطابور.
 *  ⑤ و«هل يستطيع النشر؟» جوابُ الخادم: لا يستطيع ⇐ يُقال · يستطيع ⇐ يُحذَّر وتُسمّى البطاقةُ والوضع · وخادمٌ لم
 *     تصله الهجرةُ (الحقلُ غائب) ⇐ لا يُقال شيء.
 *  ⑥ «لم يعد موثّقاً» ليست عطلاً: يُقال ذلك ويُحدَّث الطابور. وفشلٌ غيرُه يظهر في مكانه ولا يُعلَن نجاحٌ، والزرُّ يعود.
 *  ⑦ الزرُّ على المعتمد وحده.
 *  ⑧ طلبٌ جديدٌ من متجرٍ سُحب توثيقُه يُقال للمراجع بسببه وتاريخه (الأحدثُ لا الأقدم، ومتجرُه هو) · ومتجرٌ نظيفٌ لا
 *     يُقال عنه شيء · وقراءةٌ عادت بلا الطلب نفسِه (RLS) أو بخطأ ⇐ «تعذّر التحقّق» لا «نظيف».
 *  ⑨ بطاقةُ التاجر بعد السحب: السببُ يُقرأ، وله طريقان بلغتيه — طلبٌ جديدٌ يفتح النموذج، ومراسلةُ الإدارة.
 *  🔨 وكلُّ حارسٍ يُنزع وحده فيسقط فحصُه هو.
 */
process.exitCode = 1;

const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const { makeReact } = require('./lib/miniReact');

const ROOT = path.join(__dirname, '..');
let passed = 0;
let failed = 0;
let done = false;
const check = (name, ok, detail) => {
    if (ok) passed++; else failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};
process.on('beforeExit', () => {
    if (!done) { console.error('❌ test-revoke-verification: لم يكتمل (وعدٌ لم يُحسم)'); process.exit(1); }
});

const F = {
    revoke: 'src/components/admin/verification/RevokeVerification.tsx',
    review: 'src/components/admin/verification/VerificationReview.tsx',
    status: 'src/components/admin/verification/verificationStatus.ts',
    card: 'src/components/seller/VerificationCard.tsx',
    repo: 'src/repositories/verificationRepository.ts',
    plural: 'src/utils/arPlural.ts',
    forms: 'src/components/admin/ui/adminForms.ts',
    hold: 'src/utils/bookingHold.ts',
    window: 'src/utils/pickupWindow.ts',
    span: 'src/utils/holdSpan.ts',
    memo: 'src/utils/memoAsync.ts',
    attach: 'src/utils/attachments.ts',
    newid: 'src/utils/newId.ts',
    news: 'src/hooks/useVerificationNews.ts',
};
const text = {};
for (const [k, rel] of Object.entries(F)) text[k] = fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** يُترجم ملفّاً ويُشغّله؛ واستيرادٌ لم يُحسب له حسابٌ يرمي باسمه — فلا يمرّ اختبارٌ على وحدةٍ ناقصة. */
const jsCache = new Map();
const run = (name, src, deps) => {
    if (!jsCache.has(src)) {
        const out = ts.transpileModule(src, {
            fileName: F[name], reportDiagnostics: true,
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true },
        });
        if (out.diagnostics.length) throw new Error(`${F[name]}: ${ts.flattenDiagnosticMessageText(out.diagnostics[0].messageText, ' ')}`);
        jsCache.set(src, out.outputText);
    }
    const mod = { exports: {} };
    const req = (id) => {
        const key = Object.keys(deps).find((k) => id === k || id.endsWith(`/${k}`));
        if (!key) throw new Error(`استيرادٌ غيرُ متوقَّع في ${F[name]}: ${id}`);
        return deps[key];
    };
    new Function('module', 'exports', 'require', jsCache.get(src))(mod, mod.exports, req);
    return mod.exports;
};

// ── React: خطّافاتُ `miniReact`، والشجرةُ كائناتٌ تُمشى ─────────────────────────
const makeReactModule = () => {
    const R = makeReact();
    const el = (type, props, ...kids) => ({ type, props: { ...(props || {}), children: kids } });
    const api = { createElement: el, Fragment: 'fragment', useState: R.useState, useRef: R.useRef, useEffect: R.useEffect, useCallback: R.useCallback };
    return { R, mod: { __esModule: true, default: api, ...api } };
};
/** يفرد المكوّنات (بلا خطّافات) حتى تصير الشجرةُ عناصرَ مضيفةً ونصوصاً. */
const expand = (n) => {
    if (n === null || n === undefined || typeof n === 'boolean') return null;
    if (Array.isArray(n)) return n.map(expand);
    if (typeof n !== 'object') return String(n);
    const kids = n.props.children;
    if (typeof n.type === 'function') return expand(n.type({ ...n.props, children: kids }));
    return { type: n.type, props: n.props, kids: (kids || []).map(expand) };
};
const walk = (n, f) => {
    if (Array.isArray(n)) { n.forEach((x) => walk(x, f)); return; }
    if (n && typeof n === 'object') { f(n); walk(n.kids, f); }
};
const textOf = (n) => (Array.isArray(n) ? n.map(textOf).join('') : n === null ? '' : typeof n === 'string' ? n : textOf(n.kids));
const all = (tree, pred) => { const hit = []; walk(tree, (n) => { if (pred(n)) hit.push(n); }); return hit; };
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };

// ── القاعدةُ الوهميّة: `store_verifications` بترشيح PostgREST وترتيبه، و`rpc` بردودٍ تُحدَّد لكلّ مشهد ──
const makeDb = (o = {}) => {
    const calls = [];
    const wire = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v));
    const from = (table) => {
        if (table !== 'store_verifications') throw new Error(`جدولٌ غيرُ متوقَّع: ${table}`);
        const q = { cols: '*', where: [], order: null, limit: Infinity };
        const b = {
            select: (c) => { q.cols = c; return b; },
            eq: (c, v) => { q.where.push((r) => r[c] === v); return b; },
            in: (c, vs) => { q.where.push((r) => vs.includes(r[c])); return b; },
            order: (c, opt = {}) => { q.order = { c, asc: opt.ascending !== false, nf: opt.nullsFirst }; return b; },
            limit: (n) => { q.limit = n; return b; },
            then: (ok, bad) => Promise.resolve().then(() => {
                if (o.readError) return { data: null, error: { message: 'offline' } };
                let rows = o.rls === 'none' ? [] : (o.rows || []).filter((r) => q.where.every((w) => w(r)));
                if (q.order) {
                    const { c, asc, nf } = q.order;
                    const nullsFirst = nf === undefined ? !asc : nf;      // PostgreSQL: DESC ⇒ NULLS FIRST
                    rows = [...rows].sort((x, y) => {
                        if (x[c] === null || y[c] === null) return x[c] === y[c] ? 0 : (x[c] === null) === nullsFirst ? -1 : 1;
                        return (x[c] < y[c] ? -1 : x[c] > y[c] ? 1 : 0) * (asc ? 1 : -1);
                    });
                }
                const cols = q.cols === '*' ? null : q.cols.split(',');
                return { data: wire(rows.slice(0, q.limit).map((r) => (cols ? Object.fromEntries(cols.map((c) => [c, r[c]])) : r))), error: null };
            }).then(ok, bad),
        };
        return b;
    };
    return {
        calls,
        client: {
            from,
            rpc: async (fn, args) => {
                calls.push({ fn, args: wire(args) });
                if (o.hold) await o.hold;
                const r = o.rpc && o.rpc[fn];
                if (r === undefined) throw new Error(`دالّةٌ غيرُ متوقَّعة: ${fn}`);
                return typeof r === 'function' ? wire(r(args)) : wire(r);
            },
        },
    };
};
const plural = run('plural', text.plural, {});
const loadRepo = (db, src = text.repo) => run('repo', src, {
    memoAsync: run('memo', text.memo, {}), attachments: run('attach', text.attach, {}), newId: run('newid', text.newid, {}),
    supabaseClient: { supabase: db.client },
    logger: { logger: { warn: () => {}, error: () => {} } },
});

const ROW = {
    id: 'v-open', storeId: 'S1', shop: 'متجر الورد', ownerName: 'سالم', ownerPhone: null, docKind: 'cr', docNumber: '1010000001',
    claimedName: 'متجر الورد', legalName: 'مؤسسة الورد', nameMatches: true, dupNumber: false, docExpiry: null, docPath: null,
    decidedAt: null, rejectCode: null, adminNote: null,
};
const APPROVED = { ...ROW, id: 'v-ok', status: 'approved' };
const OK = (extra) => ({ data: { ok: true, paused_deals: 3, ...extra }, error: null });

// ── شاشةُ السحب ───────────────────────────────────────────────────────────
const openRevoke = (o = {}) => {
    const db = makeDb(o);
    const said = [];
    const asked = [];
    let refetched = 0;
    const { R, mod } = makeReactModule();
    const ui = run('revoke', o.src || text.revoke, {
        react: mod,
        AppContext: { useApp: () => ({
            customAlert: async (m) => { said.push(m); },
            customConfirm: async (m) => { asked.push(m); return o.answer !== false; },
        }) },
        ui: { toneBg: () => '', toneFg: () => '' },
        arPlural: plural,
        verificationRepository: loadRepo(db, o.repoSrc),
    });
    const draw = () => expand(R.render(() => ui.RevokeVerification({ row: APPROVED, onDone: () => { refetched++; } })));
    const s = {
        db, said, asked, ui, draw, get refetched() { return refetched; },
        type: (v) => all(draw(), (n) => n.type === 'textarea')[0].props.onChange({ target: { value: v } }),
        button: () => all(draw(), (n) => n.type === 'button')[0],
        alertText: () => all(draw(), (n) => n.props.role === 'alert').map(textOf).join(''),
        press: async () => { const b = s.button(); const p = b.props.onClick(); await p; await settle(); },
    };
    draw();
    return s;
};

const revokeCases = async (src, repoSrc) => {
    const out = {};
    const M = { src, repoSrc };
    // ①
    let s = openRevoke({ ...M, rpc: { admin_revoke_verification: OK() } });
    s.type('   ');
    await s.press();
    out.reasonNeeded = s.db.calls.length === 0 && s.asked.length === 0 && s.alertText().includes('اكتب سبب السحب');
    s = openRevoke({ ...M, rpc: { admin_revoke_verification: { data: { ok: false, error: 'REASON_REQUIRED' }, error: null } } });
    s.type('...');
    await s.press();
    out.dotsReason = s.db.calls.length === 1 && s.said.length === 0 && s.refetched === 0
        && s.alertText().includes('اكتب سبب السحب') && !s.alertText().includes('REASON_REQUIRED');
    // ②
    s = openRevoke({ ...M, answer: false, rpc: { admin_revoke_verification: OK() } });
    s.type('السجلّ ليس باسمه');
    await s.press();
    out.saysEffect = s.asked.length === 1 && ['متجر الورد', 'السجلّ ليس باسمه', 'علامة «موثّق»', 'تُوقَف عروضه المنشورة', 'طلباته القائمة تكمل', 'طلب توثيقٍ جديداً']
        .every((x) => s.asked[0].includes(x));
    out.declineStops = s.db.calls.length === 0 && s.said.length === 0 && s.refetched === 0;
    // ③ ④ ⑤
    s = openRevoke({ ...M, rpc: { admin_revoke_verification: OK({ can_publish: false }) } });
    s.type('  السجلّ ليس باسمه  ');
    await s.press();
    out.oneCall = JSON.stringify(s.db.calls) === JSON.stringify([{ fn: 'admin_revoke_verification', args: { p_store_id: 'S1', p_reason: 'السجلّ ليس باسمه' } }]);
    out.saysCount = s.said.length === 1 && s.said[0].includes('3 عروض') && s.refetched === 1;
    out.blocked = s.said[0].includes('ولا يستطيع النشر حتى تعتمد له طلبَ توثيقٍ جديداً') && !s.said[0].includes('⚠️');
    s = openRevoke({ ...M, rpc: { admin_revoke_verification: OK({ can_publish: true, paused_deals: 0 }) } });
    s.type('سبب');
    await s.press();
    out.open = s.said[0].includes('لا يمنع النشر') && s.said[0].includes('«إلزام»') && s.said[0].includes('«سياسة التوثيق»')
        && !s.said[0].includes('ولا يستطيع النشر');
    out.noneLive = s.said[0].includes('لم يكن له عرضٌ منشورٌ');
    s = openRevoke({ ...M, rpc: { admin_revoke_verification: OK() } });
    s.type('سبب');
    await s.press();
    out.oldServer = s.said.length === 1 && !/النشر/.test(s.said[0].replace('عروضه المنشورة', ''));
    // ③ نقرتان والنداءُ الأوّلُ في الطريق
    let open;
    s = openRevoke({ ...M, hold: new Promise((r) => { open = r; }), rpc: { admin_revoke_verification: OK() } });
    s.type('سبب');
    const btn = s.button();
    const first = btn.props.onClick();
    const second = btn.props.onClick();
    await settle();
    out.lockedWhileBusy = s.button().props.disabled === true && textOf(s.button()).includes('جارٍ السحب');
    open();
    await first; await second; await settle();
    out.doubleTap = s.db.calls.length === 1 && s.asked.length === 1 && s.refetched === 1;
    // ⑥
    s = openRevoke({ ...M, rpc: { admin_revoke_verification: { data: { ok: false, error: 'NOT_VERIFIED' }, error: null } } });
    s.type('سبب');
    await s.press();
    out.stale = s.said.length === 1 && s.said[0].includes('لم يعد موثّقاً') && !s.said[0].includes('سُحب التوثيق ووصل') && s.refetched === 1;
    let n = 0;
    s = openRevoke({ ...M, rpc: { admin_revoke_verification: () => (n++ ? OK() : { data: { ok: false, error: 'BUSY' }, error: null }) } });
    s.type('سبب');
    await s.press();
    out.failShown = s.said.length === 0 && s.refetched === 0 && s.alertText().includes('BUSY') && s.button().props.disabled === false;
    await s.press();
    out.retry = s.db.calls.length === 2 && s.said.length === 1 && s.refetched === 1;
    s = openRevoke({ ...M, rpc: { admin_revoke_verification: { data: null, error: { message: 'غير مصرّح' } } } });
    s.type('سبب');
    await s.press();
    out.denied = s.said.length === 0 && s.refetched === 0 && s.alertText().includes('غير مصرّح');
    return out;
};

// ── بطاقةُ المراجعة ─────────────────────────────────────────────────────────
const pass = (p) => ({ type: 'x', props: { children: p.children } });
const openReview = async (row, o = {}) => {
    const db = makeDb(o);
    const { R, mod } = makeReactModule();
    const status = run('status', text.status, {
        verificationRepository: loadRepo(db), arPlural: plural, adminForms: run('forms', text.forms, { arPlural: plural, AdminKit: { admNum: String } }),
    });
    const Review = run('review', o.src || text.review, {
        react: mod,
        AppContext: { useApp: () => ({ customAlert: async () => {}, customConfirm: async () => true }) },
        CopyButton: { CopyButton: () => null }, ui: { AdmPill: pass, AdmButton: pass, toneBg: () => '', toneFg: () => '' },
        VerificationPill: { VerificationPill: () => null }, RegistryPanel: { RegistryPanel: () => null },
        RevokeVerification: { RevokeVerification: () => ({ type: 'revoke-here', props: { children: [] } }) },
        verificationStatus: status, RegisterDoc: { RegisterDoc: () => null }, useLateRegisterDoc: { useLateRegisterDoc: (r) => ({ row: r, awaited: false }) }, lazyBoundary: { lazyBoundary: () => () => null }, verificationRepository: loadRepo(db, o.repoSrc),
    }).VerificationReview;
    const draw = () => expand(R.render(() => Review({ row, onDone: () => {} })));
    const before = textOf(draw());
    await settle();
    const tree = draw();
    return { before, now: textOf(tree), canRevoke: all(tree, (n) => n.type === 'revoke-here').length === 1 };
};
const V = (id, store, status, at, note) => ({ id, store_id: store, status, decided_at: at, admin_note: note || null });
const OPEN = { ...ROW, status: 'submitted' };
const PRIOR = 'سبق سحبُ توثيق هذا المتجر';
const UNSURE = 'تعذّر التحقّق ممّا إذا كان توثيقُ هذا المتجر قد سُحب';
const reviewCases = async (src, repoSrc) => {
    const out = {};
    const M = { src, repoSrc };
    out.onlyApproved = (await openReview(APPROVED, M)).canRevoke;
    for (const st of ['submitted', 'rejected', 'revoked', 'expired', 'withdrawn']) {
        if ((await openReview({ ...ROW, status: st }, { ...M, rows: [V('v-open', 'S1', 'submitted', null)] })).canRevoke) out.onlyApproved = false;
    }
    let r = await openReview(OPEN, { ...M, rows: [
        V('r1', 'S1', 'revoked', '2026-10-01T10:00:00+03:00', 'سببٌ قديم'),
        V('v-open', 'S1', 'submitted', null),
        V('r2', 'S1', 'revoked', '2026-12-01T10:00:00+03:00', 'السجلّ ليس باسمه'),
        V('r3', 'S2', 'revoked', '2026-12-20T10:00:00+03:00', 'سببُ متجرٍ آخر'),
    ] });
    out.priorShown = r.now.includes(PRIOR) && r.now.includes('السجلّ ليس باسمه') && !r.now.includes('سببٌ قديم') && !r.now.includes('سببُ متجرٍ آخر');
    out.quietBefore = !r.before.includes(PRIOR) && !r.before.includes(UNSURE);
    r = await openReview(OPEN, { ...M, rows: [V('v-open', 'S1', 'submitted', null), V('r3', 'S2', 'revoked', '2026-12-20T10:00:00+03:00', 'x')] });
    out.cleanQuiet = !r.now.includes(PRIOR) && !r.now.includes(UNSURE);
    r = await openReview(OPEN, { ...M, rls: 'none', rows: [V('v-open', 'S1', 'submitted', null), V('r2', 'S1', 'revoked', '2026-12-01T10:00:00+03:00', 'x')] });
    out.rlsUnsure = r.now.includes(UNSURE) && !r.now.includes(PRIOR);
    r = await openReview(OPEN, { ...M, readError: true });
    out.errorUnsure = r.now.includes(UNSURE) && !r.now.includes(PRIOR);
    return out;
};

// ── بطاقةُ التاجر ───────────────────────────────────────────────────────────
const openCard = async (language, o = {}) => {
    const db = makeDb({ rpc: { my_verification_state: { data: {
        ok: true, mode: 'required', sla_hours: 24, verified: false, has_open: false, status: 'revoked',
        doc_kind: 'cr', doc_number: '1010000001', claimed_name: 'متجر الورد', admin_note: 'السجلّ ليس باسمك', grace_until: null,
    }, error: null } } });
    const { R, mod } = makeReactModule();
    const went = [];
    const app = { useApp: () => ({ user: { id: 'S1' }, language, platformSettings: { verification: { mode: 'required' } }, platformSettingsReady: true }) };
    const repo = loadRepo(db), win = run('window', text.window, { arPlural: plural });
    const Card = run('card', o.src || text.card, { attachments: run('attach', text.attach, {}), useVerificationNews: run('news', text.news, { AppContext: app, verificationRepository: repo }), anchorJump: { jumpToAnchor: () => () => {}, isAnchorOnScreen: () => true }, retryWhenSeen: { retryWhenSeen: () => () => {} },
        react: mod, crDoc: { prepareCrDoc: async () => ({ ok: false }), CR_DOC_PICK: '' },
        'react-router-dom': { useHistory: () => ({ push: (p) => went.push(p) }) },
        AppContext: app, helpers: { normalizeArabicNumerals: (x) => x }, bookingHold: run('hold', text.hold, { arPlural: plural, pickupWindow: win, holdSpan: run('span', text.span, { arPlural: plural, pickupWindow: win }) }),
        verificationRepository: repo,
    }).default;
    const draw = () => expand(R.render(() => Card({})));
    draw(); await settle(); draw();
    const press = (label) => { const b = all(draw(), (n) => n.type === 'button' && textOf(n) === label)[0]; if (b) b.props.onClick(); return !!b; };
    return { draw, press, went };
};
const cardCases = async (src) => {
    const out = { newRequest: true, contact: true, reason: true };
    for (const [lang, again, talk] of [
        ['ar', 'أرسل طلب توثيق جديد', 'تواصل مع الإدارة'], ['en', 'Send a new verification request', 'Contact support']]) {
        const c = await openCard(lang, { src });
        const input = () => all(c.draw(), (n) => n.type === 'input').length;
        out.reason = out.reason && textOf(c.draw()).includes('السجلّ ليس باسمك');
        out.contact = out.contact && c.press(talk) && c.went.join() === '/complaints';
        const before = input();
        out.newRequest = out.newRequest && before === 0 && c.press(again) && input() > 0;
    }
    return out;
};

const NAMES = {
    reasonNeeded: '① بلا سببٍ لا سؤالَ ولا نداء', dotsReason: '① وردُّ الخادم على سببٍ بلا نصّ يُقال جملةً لا رمزاً', saysEffect: '② التأكيدُ يقول الأثرَ والسببَ', declineStops: '② والتراجعُ لا يُنادي شيئاً',
    oneCall: '③ نداءٌ واحدٌ بمعرّف المتجر والسبب مقلَّماً', doubleTap: '③ ونقرتان سريعتان نداءٌ واحد', lockedWhileBusy: '③ والزرُّ مقفلٌ أثناء النداء',
    saysCount: '④ يُقال عددُ ما أُوقف ويُحدَّث الطابور', noneLive: '④ ومن لا عرضَ له يُقال ذلك',
    blocked: '⑤ «لا يستطيع النشر» حين تقولها القاعدة', open: '⑤ وتحذيرٌ يسمّي البطاقةَ والوضعَ حين يستطيع', oldServer: '⑤ وخادمٌ بلا الحقل لا يُقال عنه شيء',
    stale: '⑥ «لم يعد موثّقاً» تُقال ويُحدَّث الطابور', failShown: '⑥ والفشلُ يظهر ولا يُعلَن نجاح', retry: '⑥ والمحاولةُ بعده تعمل', denied: '⑥ ورفضُ الصلاحيّة يظهر بنصّه',
    onlyApproved: '⑦ الزرُّ على المعتمد وحده', priorShown: '⑧ السحبُ السابقُ يُقال بأحدث أسبابه ولمتجره هو', quietBefore: '⑧ ولا يُقال شيءٌ قبل الجواب',
    cleanQuiet: '⑧ والنظيفُ لا يُقال عنه شيء', rlsUnsure: '⑧ وقراءةٌ صفّرتها RLS ليست «نظيفاً»', errorUnsure: '⑧ ولا قراءةٌ فشلت',
    reason: '⑨ التاجرُ يقرأ السبب', newRequest: '⑨ ويفتح طلباً جديداً بلغتيه', contact: '⑨ ويراسل الإدارة بلغتيه',
};
const report = (got) => { for (const k of Object.keys(got)) check(NAMES[k] || k, got[k] === true); };

/** كسرةٌ: المرساةُ فريدةٌ، والفحصُ المسمّى يسقط، وبقيّةُ القسم تبقى (إلّا ما سُمّي معه). */
const breakIt = async (name, key, from, to, cases, mustFail) => {
    if (text[key].split(from).length !== 2) { check(`🔨 ${name}`, false, 'المرساةُ ليست فريدة'); return; }
    let got;
    try { got = await cases(text[key].replace(from, () => to)); } catch (e) { check(`🔨 ${name}`, false, `ترمي: ${e.message}`); return; }
    const fell = Object.keys(got).filter((k) => got[k] !== true).sort().join(' ');
    check(`🔨 ${name}`, fell === [...mustFail].sort().join(' '), `سقط: «${fell}» والمقصود: «${mustFail.join(' ')}»`);
};

(async () => {
    console.log('\nسحبُ التوثيق — شاشةُ الأدمن');
    report(await revokeCases());
    console.log('\nبطاقةُ المراجعة');
    report(await reviewCases());
    console.log('\nبطاقةُ التاجر بعد السحب');
    report(await cardCases());

    console.log('\n🔨 كسرات');
    const inUi = (s) => revokeCases(s);
    const inRepo = (s) => revokeCases(undefined, s);
    const rvRepo = (s) => reviewCases(undefined, s);
    await breakIt('بلا فحص السبب', 'revoke', 'if (!why) {', 'if (false) {', inUi, ['reasonNeeded']);
    await breakIt('رمزُ «بلا سبب» يظهر كما هو', 'revoke', "r.error === 'REASON_REQUIRED' ? NEEDS_REASON\n                    : ", '', inUi, ['dotsReason']);
    await breakIt('التراجعُ يُهمَل', 'revoke', 'if (!ok) return;', '', inUi, ['declineStops']);
    await breakIt('بلا قفل النقرتين', 'revoke', 'if (inFlight.current) return;', '', inUi, ['doubleTap']);
    await breakIt('النجاحُ من غياب الخطأ وحده', 'repo', "if (!d.ok) return { ok: false, error: d.error || 'FAILED' };\n        return {\n            ok: true, pausedDeals", 'return {\n            ok: true, pausedDeals', inRepo, ['stale', 'failShown', 'retry', 'dotsReason']);
    await breakIt('«لم يعد موثّقاً» تُعامَل عطلاً', 'revoke', "if (r.error === 'NOT_VERIFIED') {", 'if (false) {', inUi, ['stale']);
    await breakIt('حكمُ النشر معكوس', 'revoke', 'canPublish === false ?', 'canPublish !== false ?', inUi, ['blocked', 'open', 'oldServer']);
    await breakIt('التحذيرُ لا يُقال', 'revoke', 'canPublish === true\n', 'canPublish === null\n', inUi, ['open']);
    await breakIt('الحقلُ لا يعبر طبقةَ البيانات', 'repo', "typeof d.can_publish === 'boolean'", 'false', inRepo, ['blocked', 'open']);
    await breakIt('الطابورُ لا يُحدَّث بعد السحب', 'revoke', 'r.canPublish));\n            onDone();', 'r.canPublish));', inUi, ['saysCount', 'doubleTap', 'retry']);
    await breakIt('الزرُّ على كلّ حالة', 'review', "row.status === 'approved' && <RevokeVerification", '<RevokeVerification', reviewCases, ['onlyApproved']);
    await breakIt('الشاهدُ محذوف', 'repo', 'if (!rows.some((x) => x.id === openId)) return { ok: false };', '', rvRepo, ['rlsUnsure']);
    await breakIt('أقدمُ سحبٍ بدل أحدثه', 'repo', "{ ascending: false, nullsFirst: true }).limit(20)", "{ ascending: true, nullsFirst: true }).limit(20)", rvRepo, ['priorShown']);
    await breakIt('بلا ترشيح المتجر', 'repo', ".eq('store_id', storeId).in('status', ['submitted', 'revoked'])", ".in('status', ['submitted', 'revoked'])", rvRepo, ['priorShown', 'cleanQuiet']);
    await breakIt('تعذّرُ القراءة يُقرأ «نظيفاً»', 'review', "!r.ok ? 'unknown'", '!r.ok ? null', reviewCases, ['rlsUnsure', 'errorUnsure']);
    await breakIt('زرُّ الطلب الجديد لا يفتح النموذج', 'card', "<button type=\"button\" onClick={() => openForm(s)} style={btn(GO)}>\n                            {t('أرسل طلب توثيق جديد'", "<button type=\"button\" onClick={() => {}} style={btn(GO)}>\n                            {t('أرسل طلب توثيق جديد'", cardCases, ['newRequest']);

    done = true;
    console.log(`\n${failed ? '❌' : '✅'} سحبُ التوثيق: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed ? 1 : 0;
})();
