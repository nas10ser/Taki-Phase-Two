#!/usr/bin/env node
/**
 * test-register-update.js — «تحديث السجل التجاري» لمتجرٍ موثّق: من ضغطة التاجر إلى قرار المدير وعودته (v17.56)
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر (٣٠ ديسمبر ٢٠٢٦): «اضف زر تحديث السجل التجاري عند التاجر في خانة السجل في حالة التوثيق ثم اراد ان يحدث
 * فيحدثها بنفسه، وعند التحديث يرفعلي طلب واراجعه للتأكد منه كانه تم ارسال سجل تجاري جديد».
 *
 * بطاقةُ التاجر وطابورُ المدير الحقيقيّان على خادمٍ واحدٍ بديلٍ يتبع دوالَّ القاعدة الحيّة: طلبٌ مفتوحٌ واحدٌ لكلّ متجر ·
 * المفتوحُ يسبق المعتمدَ في حالة التاجر · الاعتمادُ يستبدل المعتمدَ والرفضُ يُبقيه · و`dup_number` لا تستثني المتجرَ نفسَه.
 */
'use strict';
process.exitCode = 1;
/* global Blob */
const React = require('react');
const { webcrypto } = require('crypto');
const { makeLoader, read } = require('./lib/realModules');
const { mountScreen } = require('./lib/liveScreen');
const adminScreen = require('./lib/adminScreen');
const { suite } = require('./lib/dealFormKit');
const editor = require('./lib/storeEditorHarness');

const STACK = 'src/components/seller/SellerSetupStack.tsx', CARD = 'src/components/seller/VerificationCard.tsx', LOCK = 'src/components/seller/VerifyLock.tsx', REPO = 'src/repositories/verificationRepository.ts', NEWS = 'src/hooks/useVerificationNews.ts', LED = '#taki-verification';
const QUEUE = 'src/pages/admin/AdminVerification.tsx', REVIEW = 'src/components/admin/verification/VerificationReview.tsx', LATE = 'src/hooks/useLateRegisterDoc.ts';
const BUTTON = { ar: 'تحديث السجل التجاري', en: 'Update commercial registration' }, PILL = 'تحديث سجل متجر موثّق', DUP = 'نفس الرقم في طلبٍ آخر';
const UNSURE = 'لم نتأكد هل هذا المتجر موثّق';

class FakeFile extends Blob { constructor(parts, name, opts) { super(parts, opts); this.name = name; } }
const photo = (kb) => { const b = Buffer.alloc(kb * 1024); Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]).copy(b); return new FakeFile([b], 'cr.jpg', { type: 'image/jpeg' }); };
const say = (...list) => list.filter(([, ok]) => !ok).map(([name]) => name).join(' · ');

const SHOPS = { S1: 'متجر الورد', S2: 'متجر الثوب', S3: 'متجر جديد', S4: 'متجر الركن', S5: 'متجر الزاوية' };
const V = (id, store_id, status, day, over = {}) => ({ id, store_id, status, submitted_at: `2026-12-${day}T09:00:00Z`, doc_kind: 'cr', doc_number: '1010000001', claimed_name: 'الورد', legal_name: null, doc_expiry: null, doc_path: null, reject_code: null, admin_note: null, decided_at: null, ...over });
const APPROVED = V('v-ok', 'S1', 'approved', '01', { legal_name: 'مؤسسة الورد', decided_at: '2026-12-02T09:00:00Z' });
const PENDING = V('v-new', 'S1', 'submitted', '20', { claimed_name: 'مؤسسة الورد' });

/** الخادمُ: قواعدُه منقولةٌ من متون الدوالّ الحيّة (`v17_35`، `v17_45b`). */
const makeServer = (rows, { kinds = { cr: true, freelance: false, business_sa: false } } = {}) => {
    const s = { rows: rows.map((r) => ({ ...r })), files: new Map(), calls: [], down: new Set(), lost: new Set(), late: new Map(), upload: null, blind: false, n: 0, now: Date.parse('2026-12-30T10:00:00Z') };
    const at = () => new Date(s.now += 60000).toISOString();
    const of = (uid, ...st) => s.rows.filter((r) => r.store_id === uid && (!st.length || st.includes(r.status))).sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
    const twin = (a, b) => a.doc_kind === b.doc_kind && a.doc_number.trim().toLowerCase() === b.doc_number.trim().toLowerCase();
    const no = (error) => ({ ok: false, error });
    const FN = {
        my_verification_state: (uid) => {
            const r = of(uid, 'submitted')[0] ?? of(uid, 'approved')[0] ?? of(uid)[0] ?? {};
            return { mode: 'required', sla_hours: 240, verified: of(uid, 'approved').length > 0, grace_until: null, status: r.status ?? 'none', doc_kind: r.doc_kind, doc_number: r.doc_number, legal_name: r.legal_name, claimed_name: r.claimed_name,
                doc_expiry: r.doc_expiry, reject_code: r.reject_code, admin_note: r.admin_note, submitted_at: r.submitted_at, decided_at: r.decided_at, kinds, has_open: of(uid, 'submitted').length > 0 };
        },
        merchant_submit_verification: (uid, a) => {
            const r = V(`n${++s.n}`, uid, 'submitted', '30', { submitted_at: at(), doc_kind: a.p_kind, doc_number: a.p_number, claimed_name: a.p_legal_name, doc_expiry: a.p_expiry });
            if (of(uid, 'submitted').length) return no('ALREADY_PENDING');
            if (s.rows.some((x) => x.store_id !== uid && ['submitted', 'approved'].includes(x.status) && twin(x, r))) return no('NUMBER_TAKEN');
            s.rows.push(r); return { ok: true, id: r.id };
        },
        merchant_set_verification_doc: (uid, a) => { const r = of(uid)[0]; if (r?.status !== 'submitted') return no('NOT_OPEN'); r.doc_path = a.p_doc_path; return { ok: true, id: r.id }; },
        merchant_withdraw_verification: (uid) => { const r = of(uid, 'submitted')[0]; if (!r) return no('NO_OPEN_REQUEST'); Object.assign(r, { status: 'withdrawn', decided_at: at() }); return { ok: true }; },
        admin_list_verifications: (_, a) => ({ ok: true, rows: s.rows.filter((r) => !a.p_status || r.status === a.p_status).sort((x, y) => y.submitted_at.localeCompare(x.submitted_at)).slice(0, a.p_limit).map((r) => ({
            ...r, shop: SHOPS[r.store_id], owner_name: 'سالم', name_matches: true, dup_number: s.rows.some((x) => x.id !== r.id && ['submitted', 'approved'].includes(x.status) && twin(x, r)) })) }),
        admin_resolve_verification: (_, a) => {
            const r = s.rows.find((x) => x.id === a.p_id && x.status === 'submitted'); if (!r) return no('NOT_OPEN');
            if (!a.p_approve) { Object.assign(r, { status: 'rejected', reject_code: a.p_reject_code, admin_note: a.p_note, decided_at: at() }); return { ok: true, approved: false }; }
            of(r.store_id, 'approved').forEach((x) => { x.status = 'superseded'; });
            Object.assign(r, { status: 'approved', legal_name: a.p_legal_name, decided_at: at() }); return { ok: true, approved: true };
        },
        admin_verification_stats: () => ({ ok: true }),
    };
    /** قراءةٌ مباشرةٌ بسياسة `ver_select_own`: المديرُ يقرأ الكلّ وصاحبُ المتجر صفوفَه — وما حُجب يعود صفراً بلا خطأ. */
    const from = (uid, admin) => (table) => {
        const tests = []; let cut = Infinity, sort = null;
        const q = {
            select: () => q, eq: (c, v) => { tests.push((r) => r[c] === v); return q; }, in: (c, l) => { tests.push((r) => l.includes(r[c])); return q; },
            order: (c, o) => { sort = [c, o?.ascending ? 1 : -1]; return q; }, limit: (n) => { cut = n; return q; },
            then: (ok, bad) => {
                s.calls.push(`read ${table}`);
                if (s.down.has(table)) return Promise.resolve({ data: null, error: { message: 'x' } }).then(ok, bad);
                const seen = s.rows.filter((r) => (admin && !s.blind) || r.store_id === uid).filter((r) => tests.every((t) => t(r)));
                if (sort) seen.sort((a, b) => String(a[sort[0]] ?? '~').localeCompare(String(b[sort[0]] ?? '~')) * sort[1]);
                return Promise.resolve({ data: seen.slice(0, cut), error: null }).then(ok, bad);
            },
        };
        return q;
    };
    s.client = (uid, admin = false) => ({
        rpc: async (fn, args = {}) => { s.calls.push(fn); const f = FN[fn]; if (s.down.has(fn) || !f) return { data: null, error: { message: fn } }; const data = JSON.parse(JSON.stringify(f(uid, args))), held = s.late.get(fn); s.late.delete(fn); if (held) await held; return s.lost.has(fn) ? { data: null, error: { message: 'Failed to fetch' } } : { data, error: null }; },
        from: from(uid, admin), storage: { from: () => ({ upload: async (path, f) => { if (s.upload) await s.upload; if (s.down.has('upload')) return { data: null, error: { message: 'x' } }; s.files.set(path, f.size); return { data: {}, error: null }; } }) },
    });
    s.one = (id) => s.rows.find((r) => r.id === id);
    s.live = (uid = 'S1') => of(uid, 'approved').map((r) => `${r.id}:${r.doc_number}`).join();
    s.count = (tag) => s.calls.filter((x) => x === tag).length;
    return s;
};
const quiet = { logger: { info() {}, warn() {}, error() {}, debug() {} } };

/** ما أُجّل من إعادةِ سؤال: `go()` يحين موعدُه. و`utils/retryWhenSeen` نفسُها في `test-open-orders.js`. */
const laterOnes = () => {
    const due = new Set();
    return { stub: { retryWhenSeen: (run, ms) => { const x = { run, ms }; due.add(x); return () => due.delete(x); } }, waits: () => [...due].map((x) => x.ms), go: () => [...due].forEach((x) => { due.delete(x); x.run(); }) };
};
const BARE = { ar: 'لم تصلنا صورة السجل مع طلبك.', en: 'We did not receive the register image with your request.' };

/** صفحةُ التاجر: بطاقتُه (أو ما يُقفَل قبل التوثيق)، وإشعارٌ يصل وهي مفتوحة. */
const merchant = async (o, s, { language = 'ar', url = '', admin = false, show = CARD, mode = 'required', near = true } = {}) => {
    const retry = laterOnes(); let ui; const went = [], router = { location: { search: url }, push: (p) => went.push(p), replace: (p) => { went.push(`=${p}`); router.location = { search: '' }; } };
    const app = { user: { id: 'S1', userType: 'seller' }, language, platformSettings: { verification: { mode } }, platformSettingsReady: true, notifications: [{ id: 'old', type: 'booking' }] };
    const load = makeLoader({ patched: o.patched, globals: { File: FakeFile, crypto: webcrypto, }, stubs: {
        // القفزةُ نفسُها في `test-anchor-jump.js`؛ وهنا: متى تُطلب، وهل تجد البطاقةَ بعد الرسم (`there`)
        'utils/anchorJump': { jumpToAnchor: (id) => { went.push(`#${id}`); return () => {}; }, isAnchorOnScreen: () => near }, 'utils/retryWhenSeen': retry.stub,
        'services/supabaseClient': { supabase: s.client('S1', admin) }, 'utils/logger': quiet, 'react-router-dom': { useHistory: () => router }, 'utils/helpers': { normalizeArabicNumerals: (x) => x },
        imageCompression: { compressImage: async () => photo(300) }, 'context/AppContext': { useApp: () => app },
    } });
    const Card = load(CARD).default, { useVerifyLock } = load(LOCK), Lock = () => React.createElement('b', null, useVerifyLock().locked ? 'مقفل' : 'مفتوح');
    const Child = show === CARD ? Card : show === LOCK ? Lock : () => React.createElement(React.Fragment, null, React.createElement(Lock), React.createElement(Card));
    let hear;
    const Host = () => { const [list, set] = React.useState(app.notifications); app.notifications = list; hear = (n) => set((l) => [n, ...l]); return React.createElement(Child); };
    ui = mountScreen(Host); await ui.settle();
    const field = (label) => ui.all((h) => h.type === 'input' && h.props['aria-label'] === label)[0];
    if (url === null) { ui.close(); return { retry, again: async (search) => { router.location = { search }; ui = mountScreen(Host); await ui.settle(); return Object.assign(ui, { went, retry, field }); } }; }
    return Object.assign(ui, { went, field, retry, there: () => ui.all((h) => `#${h.props.id}` === LED).length === 1, hear: async (id, type = 'system', metadata = { audience: 'seller', actionUrl: '/seller' }) => { hear({ id, type, metadata }); await ui.settle(); },
        attach: async () => { await field(language === 'ar' ? 'صورة السجل' : 'Register image').props.onChange({ target: { files: [photo(9000)] } }); await ui.settle(); } });
};
const update = async (ui, number) => { await ui.press(BUTTON.ar); if (number) ui.type(ui.field('رقم الوثيقة'), number); await ui.attach(); await ui.press('أرسل التحديث'); };

/** طابورُ المدير كما يفتحه: القائمةُ وبطاقةُ القرار الحقيقيّتان. */
const RegisterDoc = ({ path }) => React.createElement('i', null, `صورة ${path}`), NONE = Object.fromEntries(['VerificationPolicyCard', 'DupAttemptsCard', 'WathqCard', 'RegistryPanel', 'RegisterDoc', 'RevokeVerification', 'RegisterReading'].flatMap((n) => { const x = { [n]: () => null, default: () => null }; return [[n, x], [`components/admin/verification/${n}`, x]]; }));
const boss = async (o, s, open = 'متجر الورد') => {
    const retry = laterOnes(), said = [], asked = [], app = { user: { id: 'A' }, language: 'ar', hasPermission: () => true, isSuperAdmin: true, customAlert: async (x) => { said.push(x); }, customConfirm: async (x) => { asked.push(x); return true; } };
    const ui = await adminScreen.open(QUEUE, 'super', { patched: o.patched, stubs: { ...NONE, RegisterDoc: { RegisterDoc }, 'components/admin/verification/RegisterDoc': { RegisterDoc }, 'utils/retryWhenSeen': retry.stub, 'services/supabaseClient': { supabase: s.client('A', true) }, 'utils/logger': quiet, 'context/AppContext': { useApp: () => app } } });
    const card = (shop) => ui.all((h) => h.type === 'button' && ui.words(h).includes(shop) && /افتح للمراجعة|إخفاء/.test(ui.words(h)))[0];
    if (open) { ui.tap(card(open)); await ui.settle(); }
    return Object.assign(ui, { said, asked, retry, card: (shop) => (card(shop) ? ui.words(card(shop)) : ''), name: (x) => ui.type(ui.input('انسخه من صفحة السجل حرفاً بحرف'), x) });
};

const CASES = {
    button: ['زرُّ «تحديث السجل التجاري» في بطاقة الموثّق بلغتيه، ونموذجُه مملوءٌ بالمعتمد، ولا يُرسل بلا صورة', async (o) => {
        const out = [];
        for (const [language, send, ask] of [['ar', 'أرسل التحديث', 'أرفق صورةً واضحةً من السجل التجاريّ.'], ['en', 'Send update', 'Attach a clear photo of the commercial register.']]) {
            const s = makeServer([APPROVED]), ui = await merchant(o, s, { language });
            out.push([`${language} زرٌّ واحد`, ui.buttons(BUTTON[language]).length === 1 && ui.all((h) => h.type === 'input').length === 0]);
            await ui.press(BUTTON[language]);
            const f = (ar, en) => ui.field(language === 'ar' ? ar : en)?.props;
            out.push([`${language} المعتمد`, f('رقم الوثيقة', 'Document number')?.value === '1010000001' && f('الاسم النظامي', 'Legal name')?.value === 'مؤسسة الورد' && f('صورة السجل', 'Register image')?.type === 'file']);
            await ui.press(send);
            out.push([`${language} بلا صورة`, ui.has(ask) && s.count('merchant_submit_verification') === 0]); ui.close();
        }
        return say(...out);
    }],
    sent: ['وبعد الإرسال: المتجرُ موثّقٌ كما هو، والتحديثُ قيد المراجعة، والصورةُ مع الطلب', async (o) => {
        const s = makeServer([APPROVED]), ui = await merchant(o, s); await update(ui, '7001234567');
        const r = s.one('n1');
        return say(['المعتمد باقٍ', s.live() === 'v-ok:1010000001'], ['الطلب', r?.status === 'submitted' && r.doc_number === '7001234567'], ['الصورة', !!r?.doc_path && s.files.get(r.doc_path) === 300 * 1024],
            ['موثّق', ui.has('متجرك موثّق')], ['قيد المراجعة', ui.has('تحديث السجل التجاري قيد المراجعة') && ui.has('4567') && !ui.has('7001234567')], ['لا «طلبك قيد المراجعة»', !ui.has('طلبك قيد المراجعة')], ['وصلنا', ui.has('وصلنا طلبك.')],
            ['بلا نموذج', ui.all((h) => h.type === 'input').length === 0]);
    }],
    first: ['ومن لم يُوثَّق بعد يبقى يقرأ «طلبك قيد المراجعة» لا «موثّق»', async (o) => {
        const ui = await merchant(o, makeServer([PENDING])); return say(['أوّل طلب', ui.has('طلبك قيد المراجعة') && !ui.has('متجرك موثّق')]);
    }],
    seen: ['والنموذجُ أطولُ من الشاشة: فإذا طُوي عادت البطاقةُ أمام التاجر — بعد الإرسال، وبلا الصورة، وبعد الإلغاء', async (o) => {
        const out = [], s = makeServer([APPROVED]), ui = await merchant(o, s); await ui.press(BUTTON.ar); out.push(['الفتحُ لا يحرّكها', ui.went.length === 0]); await ui.press('إلغاء'); out.push(['الإلغاء', ui.went.join() === LED && ui.there()]);
        const lost = makeServer([APPROVED]); lost.down.add('upload'); const bare = await merchant(o, lost); await update(bare); out.push(['بلا الصورة', bare.has('وصل طلبُك، لكن تعذّر إرسال صورة السجل. أرسلها من جديد.') && bare.has(BARE.ar) && bare.went.join() === LED && bare.there()]);
        const fresh = await merchant(o, makeServer([])); fresh.type(fresh.field('رقم الوثيقة'), '1010000001'); fresh.type(fresh.field('الاسم النظامي'), 'الورد'); await fresh.attach(); await fresh.press('أرسل للتوثيق');
        out.push(['أوّل طلب', fresh.has('طلبك قيد المراجعة') && fresh.has('وصلنا طلبك.') && fresh.went.join() === LED && fresh.there()]);
        await fresh.press('اسحب الطلب'); out.push(['سُحب أوّلُ طلب', fresh.has('وثّق متجرك') && fresh.there()]);
        for (const status of ['rejected', 'expired', 'revoked']) { const ui2 = await merchant(o, makeServer([V('v1', 'S1', status, '10', { decided_at: '2026-12-11T09:00:00Z' })])); out.push([status, ui2.there()]); }
        return say(...out);
    }],
    withdraw: ['وسحبُ التحديث يُعيد البطاقةَ موثّقةً بزرّها، ويُقال إنه سُحب', async (o) => {
        const s = makeServer([APPROVED, PENDING]), ui = await merchant(o, s); await ui.press('اسحب الطلب');
        return say(['سُحب', s.one('v-new').status === 'withdrawn' && s.live() === 'v-ok:1010000001'], ['يُقال', ui.has('سُحب طلبك.')], ['الزرّ', ui.buttons(BUTTON.ar).length === 1 && ui.has('متجرك موثّق')]);
    }],
    refused: ['وتحديثٌ لم يُقبل يُقال سببُه وملاحظتُه بلغتيه، والمتجرُ ما زال موثّقاً', async (o) => {
        const out = [], no = V('v-no', 'S1', 'rejected', '20', { reject_code: 'not_found', admin_note: 'راجع آخر رقمين' });
        for (const [language, list] of [['ar', ['لم يُقبل التحديث الذي أرسلته في', 'الرقم غير موجود في السجل الرسمي.', 'راجع آخر رقمين', 'ومتجرك ما زال موثّقا كما هو.', 'متجرك موثّق']], ['en', ['The update you sent on 20 Dec 2026 was not accepted.', 'The number is not in the official register.', 'راجع آخر رقمين', 'Your store is still verified as it was.']]]) {
            const ui = await merchant(o, makeServer([APPROVED, no]), { language });
            out.push(...list.map((x) => [`${language} ${x}`, ui.has(x)]), [`${language} الزرّ`, ui.buttons(BUTTON[language]).length === 1]);
            await ui.press(BUTTON[language]); out.push([`${language} ومعه النموذج`, ui.has(list[0]) && ui.has(language === 'ar' ? 'ويبقى متجرك موثّقا كما هو حتى نعتمد الجديد.' : 'Your store stays verified as it is until the new one is approved.')]);
        }
        return say(...out);
    }],
    past: ['ورفضٌ سبق الاعتمادَ، أو يخصّ متجراً آخر، لا يُقال', async (o) => {
        const ui = await merchant(o, makeServer([V('v-no', 'S1', 'rejected', '01', { submitted_at: '2026-11-20T09:00:00Z', reject_code: 'not_found' }), APPROVED, V('x', 'S2', 'rejected', '29', { reject_code: 'not_owner' })]), { admin: true });
        return say(['صامت', !ui.has('لم يُقبل') && ui.buttons(BUTTON.ar).length === 1]);
    }],
    unread: ['وإن تعذّرت قراءةُ ذلك فلا كلمةَ، والزرُّ باقٍ', async (o) => {
        const s = makeServer([APPROVED]); s.down.add('store_verifications'); const ui = await merchant(o, s);
        // ومن قرأه ثمّ تعذّرت قراءةٌ بعده: يبقى ما قيل
        const r = makeServer([APPROVED, V('v-no', 'S1', 'rejected', '20', { reject_code: 'not_found' })]), told = await merchant(o, r), before = told.has('لم يُقبل التحديث');
        r.down.add('store_verifications'); await told.hear('n9');
        return say(['صامت', !ui.has('لم يُقبل') && ui.buttons(BUTTON.ar).length === 1], ['ويبقى المقروء', before && told.has('لم يُقبل التحديث')]);
    }],
    decision: ['والقرارُ يصل إشعاراً فتتبدّل البطاقةُ وهي مفتوحة، ولا سؤالَ مع إشعار حجز', async (o) => {
        const s = makeServer([APPROVED, { ...PENDING, doc_number: '7001234567' }]), ui = await merchant(o, s), asked = s.count('my_verification_state');
        s.client('A', true).rpc('admin_resolve_verification', { p_id: 'v-new', p_approve: true, p_legal_name: 'شركة الورد' });
        await ui.hear('b9', 'booking'); const calm = s.count('my_verification_state') === asked && ui.has('قيد المراجعة');
        await ui.hear('n9', 'system'); const fresh = ui.has('شركة الورد') && ui.has('4567') && !ui.has('قيد المراجعة') && ui.buttons(BUTTON.ar).length === 1;
        const r = makeServer([APPROVED, PENDING]), other = await merchant(o, r);
        r.client('A', true).rpc('admin_resolve_verification', { p_id: 'v-new', p_approve: false, p_reject_code: 'other', p_note: 'الصورة غير واضحة' });
        await other.hear('n9', 'system');
        // أُرسل من جهازٍ آخر ورُدّ وبطاقةُ هذا الجهاز مفتوحةٌ على «موثّق»
        const far = makeServer([APPROVED]), here = await merchant(o, far); far.rows.push(V('v2', 'S1', 'rejected', '29', { reject_code: 'not_found' })); await here.hear('n9');
        return say(['إشعار حجز', calm], ['اعتُمد', fresh], ['رُفض', other.has('لم يُقبل التحديث') && other.has('الصورة غير واضحة') && other.has('متجرك موثّق')], ['ومن جهازٍ آخر', here.has('لم يُقبل التحديث')]);
    }],
    calm: ['ورسالةٌ عامّةٌ لكلّ التجّار لا تسأل الخادم، ولا إشعارُ الإدارة لمديرٍ هو صاحبُ المتجر', async (o) => {
        const s = makeServer([APPROVED]), ui = await merchant(o, s), n = s.calls.length;
        await ui.hear('m1', 'system', { audience: 'seller', broadcast: true, actionUrl: '/seller' }); await ui.hear('m2', 'system', { audience: 'admin', actionUrl: '/admin?tab=verification' }); await ui.hear('m3', 'system', { audience: 'seller', actionUrl: '/deals' }); await ui.hear('m4', 'system', null);
        const silent = s.calls.length === n; await ui.hear('m5', 'system', { audience: 'seller', actionUrl: '/subscription' });
        return say(['لا سؤال', silent], ['وقرارٌ يفتح الباقات يُسأل عنه', s.calls.length > n]);
    }],
    once: ['والبطاقةُ والقفلُ معاً يسألان مرّةً واحدة — عند الفتح ومع كلّ قرار', async (o) => {
        const s = makeServer([PENDING]), ui = await merchant(o, s, { show: 'both' }), opened = s.count('my_verification_state');
        s.client('A', true).rpc('admin_resolve_verification', { p_id: 'v-new', p_approve: true, p_legal_name: 'الورد' }); await ui.hear('n9');
        return say([`عند الفتح ${opened}`, opened === 1], [`ومع القرار ${s.count('my_verification_state')}`, s.count('my_verification_state') === 2], ['وكلاهما تبدّل', ui.has('مفتوح') && ui.has('متجرك موثّق')]);
    }],
    after: ['وما قيل عن الطلب لا يبقى بجانب قراره: «وصلنا طلبك» و«اسحبه وأرسله»', async (o) => {
        const out = [];
        for (const [how, said] of [['وصل كاملاً', 'وصلنا طلبك.'], ['بلا صورة', 'لكن تعذّر إرسال صورة السجل']]) for (const ok of [true, false]) {
            const s = makeServer([APPROVED]); if (how === 'بلا صورة') s.down.add('upload'); const ui = await merchant(o, s); await update(ui, '7001234567'); const before = ui.has(said);
            await ui.hear('m1', 'system', { audience: 'seller', actionUrl: '/seller' }); const still = ui.has(said);   // إشعارٌ لم يغيّر حالَ الطلب
            s.client('A', true).rpc('admin_resolve_verification', { p_id: 'n1', p_approve: ok, p_legal_name: 'الورد', p_reject_code: 'other' }); await ui.hear('n9');
            out.push([`${how} · ${ok ? 'قُبل' : 'رُفض'}`, before && still && !ui.has(said) && ui.has('متجرك موثّق')]);
        }
        return say(...out);
    }],
    during: ['وإشعارٌ يصل والصورةُ تُرفع لا يقلب النموذجَ إلى «جارٍ السحب»', async (o) => {
        const s = makeServer([APPROVED]), ui = await merchant(o, s); let go; s.upload = new Promise((r) => { go = r; });
        await update(ui); await ui.hear('n9'); const mid = ui.has('جارٍ الإرسال…') && !ui.has('جارٍ السحب…') && !ui.has('اسحب الطلب'); go(); await ui.settle(40);
        const end = ui.has('وصلنا طلبك.') && ui.buttons('اسحب الطلب').length === 1; await ui.press('اسحب الطلب');
        // وقراءةٌ خرجت قبل السحب وعاد جوابُها بعده
        const o2 = makeServer([APPROVED, PENDING]), ui2 = await merchant(o, o2); let back; o2.late.set('my_verification_state', new Promise((r) => { back = r; }));
        await ui2.hear('n9'); await ui2.press('اسحب الطلب'); const done = ui2.has('سُحب طلبك.'); back(); await ui2.settle(40);
        return say(['أثناء الرفع', mid], ['وبعده', end], ['والسحب', ui.has('سُحب طلبك.')], ['وجوابٌ قديم', done && ui2.has('سُحب طلبك.') && !ui2.has('قيد المراجعة')]);
    }],
    lost: ['وجوابٌ ضاع وقد وصل الطلب: تُكمَّل صورتُه، ومن أرسل من جهازٍ آخر يجد زرَّ السحب', async (o) => {
        const s = makeServer([APPROVED]), ui = await merchant(o, s); s.lost.add('merchant_submit_verification'); await update(ui, '7001234567'); const r = s.one('n1');
        const w = makeServer([APPROVED, PENDING]), back = await merchant(o, w); w.lost.add('merchant_withdraw_verification'); await back.press('اسحب الطلب');
        const two = makeServer([APPROVED]), far = await merchant(o, two); two.rows.push({ ...PENDING, doc_number: '7009999999', doc_path: 'S1/x' }); await update(far, '7001234567');
        const off = makeServer([APPROVED]), none = await merchant(o, off); off.down.add('merchant_submit_verification'); await update(none, '7001234567');
        const gone = makeServer([APPROVED, PENDING]), late = await merchant(o, gone); gone.one('v-new').status = 'rejected'; await late.press('اسحب الطلب');
        return say(['وصل بصورته', !!r?.doc_path && ui.has('وصلنا طلبك.') && !ui.has('تعذّر إرسال') && s.rows.length === 2], ['والسحبُ تمّ', back.has('متجرك موثّق') && !back.has('قيد المراجعة') && !back.has('تعذّر') && !back.has('سُحب طلبك.')],
            ['من جهازٍ آخر', far.has('لديك طلبٌ قيد المراجعة') && far.buttons('اسحب الطلب').length === 1 && !two.rows.some((x) => x.id === 'n1') && two.one('v-new').doc_path === 'S1/x' && !far.has('وصلنا')],
            ['لم يصل', none.has('تعذّر إرسال الطلب') && none.field('رقم الوثيقة')?.props.value === '7001234567'], ['بُتّ فيه قبل السحب', late.has('متجرك موثّق') && late.has('لا يوجد طلبٌ مفتوح لسحبه.')]);
    }],
    attach: ['وصورةٌ لم تصل: يُقال ذلك كلّما فُتحت البطاقة، وتُرفَق بالطلب نفسِه بلا سحبه — موثّقاً كان أو أوّلَ طلب', async (o) => {
        const out = [], boxes = (ui) => ui.all((h) => h.type === 'input').length;
        for (const [how, rows, who] of [['تحديث', [APPROVED, { ...PENDING, doc_number: '7001234567' }], 'متجرك موثّق'], ['أوّل طلب', [PENDING], 'طلبك قيد المراجعة']]) {
            const s = makeServer(rows), ui = await merchant(o, s); out.push([`${how}: يُقال`, ui.has(who) && ui.has(BARE.ar) && boxes(ui) === 1]);
            await ui.press('أرسل الصورة'); out.push([`${how}: بلا ملفّ`, ui.has('أرفق صورةً واضحةً') && !s.count('merchant_set_verification_doc')]);
            s.down.add('upload'); await ui.attach(); await ui.press('أرسل الصورة'); out.push([`${how}: سقط الرفع`, ui.has('لكن تعذّر إرسال صورة السجل') && ui.has(BARE.ar) && boxes(ui) === 1]);
            s.down.clear(); await ui.press('أرسل الصورة'); const r = s.one('v-new');
            out.push([`${how}: وصلت`, r.status === 'submitted' && s.files.get(r.doc_path) === 300 * 1024 && ui.has('وصلتنا صورة السجل.') && !ui.has(BARE.ar) && !ui.has('تعذّر') && boxes(ui) === 0 && s.rows.length === rows.length && ui.has(who)]);
        }
        const en = await merchant(o, makeServer([PENDING]), { language: 'en' }), free = await merchant(o, makeServer([{ ...PENDING, doc_kind: 'freelance', doc_number: 'FL-1' }])), full = await merchant(o, makeServer([{ ...PENDING, doc_path: 'S1/v/x.jpg' }]));
        // بُتَّ فيه والصورةُ تُرفع، أو رُبطت وضاع الجواب
        const s = makeServer([APPROVED, PENDING]), cut = await merchant(o, s); let go; s.upload = new Promise((r) => { go = r; }); await cut.attach(); await cut.press('أرسل الصورة'); s.client('A', true).rpc('admin_resolve_verification', { p_id: 'v-new', p_approve: false, p_reject_code: 'other' }); go(); await cut.settle(40);
        const l = makeServer([PENDING]), lost = await merchant(o, l); l.lost.add('merchant_set_verification_doc'); await lost.attach(); await lost.press('أرسل الصورة');
        return say(...out, ['بالإنجليزية', en.has(BARE.en) && en.buttons('Send the image').length === 1], ['العمل الحر لا صورةَ له', !free.has(BARE.ar)], ['وصلت من قبل', !full.has(BARE.ar)],
            ['بُتّ فيه', cut.has('لم يُقبل التحديث') && !cut.has('تعذّر') && !cut.has('وصلتنا')], ['ضاع الجواب', lost.has('وصلتنا صورة السجل.') && !lost.has('تعذّر')]);
    }],
    cut: ['وانقطعت الشبكةُ والصورةُ تُرفع: يُقال إن الصورة لم تصل، ثم تلحق البطاقةُ وحدها', async (o) => {
        const s = makeServer([APPROVED]), ui = await merchant(o, s); s.down.add('upload'); const real = s.client; let go; s.upload = new Promise((r) => { go = r; });
        await update(ui, '7001234567'); for (const x of ['my_verification_state', 'store_verifications']) s.down.add(x); go(); await ui.settle(40);
        const told = ui.has('لكن تعذّر إرسال صورة السجل') && !ui.has('حدّث الصفحة لتراه') && !ui.has('وصلنا'), wait = ui.retry.waits().join(); ui.retry.go(); await ui.settle(40); const next = ui.retry.waits().join();
        s.down.clear(); ui.retry.go(); await ui.settle(40); const see = ui.has('تحديث السجل التجاري قيد المراجعة') && ui.has(BARE.ar) && ui.retry.waits().length === 0;
        s.client('A', true).rpc('admin_resolve_verification', { p_id: 'n1', p_approve: true, p_legal_name: 'الورد' }); await ui.hear('n9'); const shut = ui.all((h) => h.type === 'input').length === 0;
        // ومن أغلق البطاقة لا يُسأل عنه بعدها
        const g = makeServer([APPROVED]); g.down.add('my_verification_state'); const gone = await merchant(o, g, { url: null });
        void real; return say(['يُقال', told], [`ويُعاد السؤال ${wait}`, wait === '5000'], [`ويتباعد ${next}`, next === '10000'], ['ثم تلحق', see], ['ولا يعود النموذجُ بعد القرار', shut], ['ومن غادر', gone.retry.waits().length === 0]);
    }],
    decided: ['والمديرُ بتَّ في الطلب وصورتُه تُرفع: البطاقةُ تعرض القرار، لا «تعذّر تحديث هذه الشاشة»', async (o) => {
        const out = [];
        for (const ok of [true, false]) {
            const s = makeServer([APPROVED]), ui = await merchant(o, s); let go; s.upload = new Promise((r) => { go = r; }); await update(ui, '7001234567');
            s.client('A', true).rpc('admin_resolve_verification', { p_id: 'n1', p_approve: ok, p_legal_name: 'شركة الورد', p_reject_code: 'other' }); go(); await ui.settle(40);
            out.push([ok ? 'قُبل' : 'رُدّ', !ui.has('تعذّر') && !ui.has('وصلنا') && ui.all((h) => h.type === 'input').length === 0 && ui.has('متجرك موثّق') && (ok ? ui.has('شركة الورد') : ui.has('لم يُقبل التحديث'))]);
        }
        return say(...out);
    }],
    renew: ['ومن سُحب توثيقُه أو انتهى يجد في النموذج وثيقتَه الأخيرة، لا ما رُفض قبلها ولا رفضَه', async (o) => {
        const out = [];
        for (const status of ['revoked', 'expired']) {
            const ui = await merchant(o, makeServer([V('v1', 'S1', 'rejected', '05', { doc_number: '1010999999', claimed_name: 'اسمٌ مرفوض', reject_code: 'not_found', decided_at: '2026-12-06T09:00:00Z' }),
                V('v2', 'S1', status, '10', { legal_name: 'مؤسسة الورد', decided_at: '2026-12-11T09:00:00Z' })]));
            const button = ['أرسل طلب توثيق جديد', 'جدّد التوثيق'].find((b) => ui.buttons(b).length === 1); if (!button) { out.push([`${status}: لا زرّ — ${ui.text().slice(0, 120)}`, false]); continue; }
            await ui.press(button); const got = `${ui.field('رقم الوثيقة')?.props.value}/${ui.field('الاسم النظامي')?.props.value}`; ui.close();
            out.push([`${status} ⇐ ${got}`, got === '1010000001/الورد']);
        }
        return say(...out);
    }],
    typed: ['ومن رُدّ تحديثُه أو سحبه يجد في النموذج ما كتبه هو، لا سجلَّه القديم', async (o) => {
        const out = [], sent = { doc_number: '7001234567', claimed_name: 'شركة الورد', decided_at: '2026-12-21T09:00:00Z' }, held = (ui) => `${ui.field('رقم الوثيقة')?.props.value}/${ui.field('الاسم النظامي')?.props.value}`;
        for (const [how, rows, want] of [['رُدّ', [APPROVED, V('v2', 'S1', 'rejected', '20', { ...sent, reject_code: 'other' })], '7001234567/شركة الورد'], ['سُحب', [APPROVED, V('v2', 'S1', 'withdrawn', '20', sent)], '7001234567/شركة الورد'],
            ['وما سبق الاعتماد لا', [V('v2', 'S1', 'withdrawn', '01', { ...sent, submitted_at: '2026-11-20T09:00:00Z' }), APPROVED], '1010000001/مؤسسة الورد']]) {
            const ui = await merchant(o, makeServer(rows)); await ui.press(BUTTON.ar); out.push([`${how} ⇐ ${held(ui)}`, held(ui) === want]);
            const link = await merchant(o, makeServer(rows), { url: '?register=update' }); out.push([`${how} من المحرّر ⇐ ${held(link)}`, held(link) === want]);
        }
        const s = makeServer([APPROVED]), ui = await merchant(o, s); await update(ui, '7001234567'); await ui.press('اسحب الطلب'); await ui.press(BUTTON.ar); out.push([`سحبه الآن ⇐ ${held(ui)}`, held(ui) === '7001234567/مؤسسة الورد']);
        return say(...out);
    }],
    another: ['واسمٌ صحّحه أو تاريخٌ بدّله لا يُقال عنه «وصلنا» والمفتوحُ يحمل القديم، ولا يضيع بعد السحب', async (o) => {
        const s = makeServer([APPROVED]), ui = await merchant(o, s), name = () => ui.field('الاسم النظامي'); s.lost.add('merchant_submit_verification'); for (const x of ['my_verification_state', 'store_verifications']) s.down.add(x);
        await ui.press(BUTTON.ar); ui.type(ui.field('رقم الوثيقة'), '7001234567'); ui.type(name(), 'شركة الورد للتجارت'); await ui.attach(); await ui.press('أرسل التحديث'); const failed = ui.has('تعذّر إرسال الطلب');
        s.down.clear(); ui.type(name(), 'شركة الورد للتجارة'); await ui.press('أرسل التحديث'); const told = ui.has('لديك طلبٌ قيد المراجعة') && !ui.has('وصلنا') && !s.one('n1').doc_path;
        await ui.press('اسحب الطلب'); await ui.press(BUTTON.ar); const kept = name()?.props.value; await ui.attach(); await ui.press('أرسل التحديث'); const r = s.rows.find((x) => x.status === 'submitted');
        const f = { doc_kind: 'freelance', doc_number: 'FL77', claimed_name: 'سالم الورد' }, w = makeServer([], { kinds: { cr: false, freelance: true, business_sa: false } }), free = await merchant(o, w);
        w.rows.push({ ...PENDING, ...f, doc_expiry: '2027-05-01' }); free.type(free.field('رقم الوثيقة'), 'FL77'); free.type(free.field('الاسم النظامي'), 'سالم الورد'); free.type(free.field('تاريخ انتهاء الوثيقة'), '2028-05-01'); await free.press('أرسل للتوثيق');
        return say(['لم يصل جوابُه', failed], ['الاسم', told], [`وما كتبه باقٍ ⇐ ${kept}`, kept === 'شركة الورد للتجارة'], ['ويُرسَل', r?.claimed_name === 'شركة الورد للتجارة' && !!r.doc_path && ui.has('وصلنا طلبك.')], ['التاريخ', free.has('لديك طلبٌ قيد المراجعة') && !free.has('وصلنا')]);
    }],
    unknown: ['وضاع الجوابُ ولم يُعرف ما وصل: لا يُقال «وصلنا طلبك» والصورةُ لم تخرج، ولا «سُحب» وقد اعتُمد', async (o) => {
        const s = makeServer([APPROVED]), ui = await merchant(o, s); s.lost.add('merchant_submit_verification'); s.down.add('store_verifications'); await update(ui, '7001234567'); const quiet1 = !ui.has('وصلنا') && ui.has('قيد المراجعة');
        s.down.clear(); await ui.hear('n9'); const told = ui.has(BARE.ar);
        const w = makeServer([APPROVED, { ...PENDING, doc_number: '7001234567' }]), back = await merchant(o, w); w.client('A', true).rpc('admin_resolve_verification', { p_id: 'v-new', p_approve: true, p_legal_name: 'شركة الورد' }); w.down.add('merchant_withdraw_verification'); await back.press('اسحب الطلب');
        return say(['بلا بشرى', quiet1], ['ثم تُطلب الصورة', told], ['ولا «سُحب»', !back.has('سُحب') && back.has('شركة الورد') && !back.has('قيد المراجعة')]);
    }],
    left: ['ومن غادر البطاقةَ والصورةُ تُرفع لا تُرمى صفحتُه إلى أعلاها', async (o) => {
        const s = makeServer([APPROVED]), ui = await merchant(o, s, { near: false }); await update(ui, '7001234567'); return say(['وصل', ui.has('وصلنا طلبك.')], [`لا قفزة ${ui.went.join()}`, ui.went.length === 0]);
    }],
    typing: ['ومن فتح النموذجَ بنفسه وكتب قبل أن يُجيب الخادمُ لا يُمحى ما كتبه', async (o) => {
        const s = makeServer([APPROVED]), first = await merchant(o, s, { url: null }); let go; s.late.set('my_verification_state', new Promise((r) => { go = r; })); const ui = await first.again('?register=update');
        await ui.press(BUTTON.ar); ui.type(ui.field('رقم الوثيقة'), '7001234567'); go(); await ui.settle(40);
        return say([`ما كتبه ⇐ ${ui.field('رقم الوثيقة')?.props.value}`, ui.field('رقم الوثيقة')?.props.value === '7001234567'], [`ولا تتحرّك صفحتُه ${ui.went.join()}`, ui.went.join() === '=/seller']);
    }],
    swap: ['ودخل حسابٌ آخر والبطاقةُ مفتوحة: لا يبقى فيها ما كتبه من قبله، ولا في بطاقات المتجر', async (o) => {
        const s = makeServer([APPROVED]), who = { S1: { id: 'S1', userType: 'seller' }, S2: { id: 'S2', userType: 'seller' } }, router = { location: { search: '' }, push() {}, replace() {} };
        const app = { user: who.S1, language: 'ar', platformSettings: { verification: { mode: 'required' } }, platformSettingsReady: true, notifications: [] };
        const load = makeLoader({ patched: o.patched, globals: { File: FakeFile, crypto: webcrypto }, stubs: {
            'utils/anchorJump': { jumpToAnchor: () => () => {}, isAnchorOnScreen: () => true }, 'utils/retryWhenSeen': laterOnes().stub, 'services/supabaseClient': { supabase: s.client('S1', false) }, 'utils/logger': quiet,
            'react-router-dom': { useHistory: () => router }, 'utils/helpers': { normalizeArabicNumerals: (x) => x }, imageCompression: { compressImage: async () => photo(300) },
            'context/AppContext': { useApp: () => app }, SetupPath: { __esModule: true, default: () => null } } });
        const Stack = load(STACK).default; let swap;
        const Host = () => { const [id, set] = React.useState('S1'); swap = set; app.user = who[id]; return React.createElement(Stack, { userId: id, isRTL: true, onGo() {}, showVerification: true }); };
        const ui = mountScreen(Host); await ui.settle(); await ui.press(BUTTON.ar);
        const typed = () => ui.all((h) => h.type === 'input' && h.props.value === '7009998887').length;
        ui.type(ui.all((h) => h.type === 'input' && h.props['aria-label'] === 'رقم الوثيقة')[0], '7009998887'); await ui.settle(); const before = typed();
        swap('S2'); await ui.settle(); const after = typed(), open = ui.buttons('أرسل التحديث').length; ui.close();
        const one = () => null, names = ['PaymentDeclarationCard', 'WorkingHoursEditor', 'StorePoliciesCard', 'VatStatusCard', 'GatewayCard', 'StockLinkCard', 'ReferralCard', 'VerifyLock'];
        const Cards = makeLoader({ patched: o.patched, stubs: { ...Object.fromEntries(names.map((n) => [n, { __esModule: true, [n]: one, default: one }])), 'utils/anchorJump': { jumpToAnchor() {} } } })('src/components/seller/SellerSetupCards.tsx').default;
        const root = Cards({ userId: 'S2', isRTL: true }).key;
        return before === 1 && after === 0 && open === 0 && root === 'S2' ? '' : `كُتب ${before} · بعد التبديل ${after} · النموذج ${open} · مفتاح البطاقات ${root}`;
    }],
    lateDoc: ['والمديرُ يفتح الطلبَ من إشعاره قبل أن تصل صورتُه: تظهر وحدها حين تصل، وطلبٌ قديمٌ بلا صورةٍ لا يُسأل عنه بلا نهاية', async (o) => {
        const now = { ...PENDING, submitted_at: new Date(Date.now() - 5000).toISOString() }, s = makeServer([APPROVED, now]), ui = await boss(o, s), WAY = 'وقد تكون في الطريق', NO = 'لا صورة للسجل مع هذا الطلب.';
        const soon = ui.has(WAY) && !ui.has(NO); ui.retry.go(); await ui.settle(40); const still = ui.has(WAY) && ui.retry.waits().join() === '5000'; s.one('v-new').doc_path = 'S1/v/x.jpg'; ui.retry.go(); await ui.settle(40); const came = ui.has('صورة S1/v/x.jpg') && !ui.has(WAY) && !ui.has(NO) && ui.retry.waits().length === 0;
        const old = await boss(o, makeServer([APPROVED, PENDING])), blind = makeServer([APPROVED, PENDING]), arrived = await boss(o, blind, null); blind.one('v-new').doc_path = 'S1/v/y.jpg'; arrived.tap(arrived.all((h) => h.type === 'button' && arrived.words(h).includes('متجر الورد'))[0]); await arrived.settle(40);
        return say(['في الطريق', soon], ['ويُعاد السؤال', still], ['وصلت', came], ['قديمٌ بلا صورة', old.has(NO) && old.retry.waits().length === 0], ['ووصلت بعد جلب الطابور', arrived.has('صورة S1/v/y.jpg') && !arrived.has(NO)]);
    }],
    lock: ['وما كان مقفلاً قبل التوثيق ينفتح مع إشعار القبول', async (o) => {
        const s = makeServer([PENDING]), ui = await merchant(o, s, { show: LOCK }), before = ui.text();
        s.client('A', true).rpc('admin_resolve_verification', { p_id: 'v-new', p_approve: true, p_legal_name: 'الورد' }); await ui.hear('n9', 'system');
        return say(['مقفل ثم مفتوح', before === 'مقفل' && ui.text() === 'مفتوح']);
    }],
    kinds: ['واسمُ الزرّ بما سيُرسله: سجلٌّ تجاريٌّ إن كان وحده المفتوح، وتجديدٌ لوثيقةٍ لها تاريخ', async (o) => {
        const free = { ...APPROVED, doc_kind: 'freelance', doc_number: 'FL-9981' }, all = { cr: true, freelance: true, business_sa: true };
        const label = async (row, kinds) => { const ui = await merchant(o, makeServer([row], kinds && { kinds })); return ui.all((h) => h.type === 'button').map(ui.words).join(); };
        return say(['وحده', await label(free) === BUTTON.ar], ['الكلّ', await label(free, all) === 'تحديث وثيقة التوثيق'], ['بتاريخ', await label({ ...free, doc_expiry: '2027-06-01' }, all) === 'جدّد التوثيق'], ['سجلّ', await label(APPROVED, all) === BUTTON.ar], ['سجلٌّ بتاريخ', await label({ ...APPROVED, doc_expiry: '2027-06-01' }, all) === BUTTON.ar],
            ['ونوعٌ أُغلق', await label(APPROVED, { ...all, cr: false }) === 'تحديث وثيقة التوثيق'], ['ولا نوعَ مفتوح', await label(APPROVED, { cr: false, freelance: false, business_sa: false }) === '']);
    }],
    editor: ['وتحت رقم السجل في محرّر المتجر زرٌّ يذهب إليه بلغتيه، ولا زرَّ لمن لا سجلَّ له', async (o) => {
        const PAGE = editor.SD, M = o.patched?.[PAGE] ? { [PAGE]: [{ anchor: read(PAGE), to: o.patched[PAGE] }] } : {}, out = [];
        for (const cr of ['1010123456', null]) {
            const w = editor.makeWorld(M); w.srv.stores.A.cr_number = cr; await editor.openEditor(w);
            const find = (lang) => editor.inLang(w, lang, () => editor.nodes(w.tree).filter((n) => n.type === 'button' && editor.textOf(n) === BUTTON[lang]));
            const [ar, en] = [find('ar'), find('en')]; ar.forEach(editor.click);
            out.push([cr ? 'له سجلّ' : 'بلا سجلّ', cr ? ar.length === 1 && en.length === 1 && w.went.join() === '/seller?register=update' && !w.confirms.length : !ar.length && !en.length]);
        }
        const w = editor.makeWorld(M), tick = () => new Promise((r) => { setTimeout(r, 0); }); w.srv.stores.A.cr_number = '1010123456'; await editor.openEditor(w);
        const find = () => editor.nodes(w.tree).filter((n) => n.type === 'button' && editor.textOf(n) === BUTTON.ar)[0];
        editor.typeIn(w, editor.bioInput, 'نبذةٌ لم تُحفظ'); editor.click(find()); await tick();
        const asked = w.confirms.length === 1 && /وسيضيع إن انتقلت الآن/.test(w.confirms[0]) && !w.went.length; w.answer(false); await tick(); const stayed = !w.went.length;
        editor.click(find()); await tick(); w.answer(true); await tick();
        out.push(['كتب ولم يحفظ: يُسأل', asked], ['ويبقى', stayed], ['وينتقل إن أراد', w.went.join() === '/seller?register=update']);
        w.ctx.platformSettings = { ...w.ctx.platformSettings, verification: { mode: 'off' } }; w.render(); out.push(['والتوثيقُ مُطفأ: بلا زرّ', !find()]);
        return say(...out);
    }],
    link: ['ومن جاء من محرّر المتجر يجد النموذجَ مفتوحاً أمامه، مرّةً واحدة', async (o) => {
        const url = '?register=update', form = (ui) => ui.all((h) => h.type === 'input').length > 0;
        const ui = await merchant(o, makeServer([APPROVED]), { url }), wait = await merchant(o, makeServer([APPROVED, { ...PENDING, doc_path: 'S1/v/x.jpg' }]), { url }), plain = await merchant(o, makeServer([APPROVED]), { url: '?tab=insights' });
        const opened = form(ui) && ui.went.join() === `=/seller,${LED}`; await ui.press('إلغاء'); await ui.hear('n9', 'system');
        // لقطةُ الجهاز تقول «قيد المراجعة» وقد اعتُمد: يُنتظر الخادمُ ثمّ يُفتح
        const s = makeServer([PENDING]), left = await merchant(o, s, { url: null }); s.client('A', true).rpc('admin_resolve_verification', { p_id: 'v-new', p_approve: true, p_legal_name: 'الورد' }); const back = await left.again(url);
        return say(['مفتوح', opened], ['لا يعود', !form(ui)], ['قيد المراجعة', !form(wait) && wait.went.join() === `=/seller,${LED}`], ['بلا طلب', !form(plain) && plain.went.length === 0], ['لقطةٌ قديمة', form(back)]);
    }],
    queue: ['والطابورُ يُعلّم التحديثَ، ولا يُنذر برقم المتجر نفسِه، ويبقى الإنذارُ على رقم غيره', async (o) => {
        const s = makeServer([APPROVED, PENDING, V('v3', 'S3', 'submitted', '21', { doc_number: '1010000003' }), V('v4', 'S4', 'submitted', '22', { doc_number: '1010000005' }), V('v5', 'S5', 'approved', '05', { doc_number: '1010000005' })]);
        const ui = await boss(o, s, null), [a, b, c] = ['متجر الورد', 'متجر جديد', 'متجر الركن'].map(ui.card);
        const f = { doc_kind: 'freelance' }, letters = await boss(o, makeServer([{ ...APPROVED, ...f, doc_number: 'FL-77a' }, { ...PENDING, ...f, doc_number: 'fl-77A' }]), null);
        return say(['بحروفٍ أخرى', letters.card('متجر الورد').includes('تحديث وثيقة متجر موثّق') && !letters.card('متجر الورد').includes(DUP)], ['تحديث', a.includes(PILL) && !a.includes(DUP)], ['أوّل طلب', !!b && !b.includes(PILL) && !b.includes(DUP)], ['رقمُ غيره', c.includes(DUP) && !c.includes(PILL)]);
    }],
    beside: ['وبطاقةُ القرار تضع المعتمدَ بجانب الجديد وتقول ما الذي تغيّر', async (o) => {
        const see = async (over) => { const ui = await boss(o, makeServer([APPROVED, { ...PENDING, ...over }])); const t = ui.text().replace(/\s+/g, ' '); return t.includes('المعتمد الآن') && t.includes('1010000001') && t.includes('مؤسسة الورد') ? (/ما الذي تغيّر؟ (.*?) نوع الوثيقة/.exec(t) || [])[1] : 'بلا معتمد'; };
        const pic = { doc_path: 'S1/v/x.jpg' }, got = [await see(pic), await see({}), await see({ ...pic, doc_number: '7001234567' }), await see({ claimed_name: 'شركة الورد' }), await see({ doc_number: '7001234567', claimed_name: 'شركة الورد' }), await see({ doc_kind: 'freelance', doc_number: 'FL-1' })];
        const want = ['الرقم والاسم كما هما، والصورة جديدة', 'الرقم والاسم كما هما', 'الرقم وحده، والاسم نفسه', 'الاسم وحده، والرقم نفسه', 'الرقم والاسم'], BARE = 'لا صورة للسجل مع هذا الطلب.';
        const bare = await boss(o, makeServer([APPROVED, PENDING])), full = await boss(o, makeServer([APPROVED, { ...PENDING, ...pic }])), f = { doc_kind: 'freelance', doc_number: 'FL-1' }, free = await boss(o, makeServer([{ ...APPROVED, ...f, doc_expiry: '2027-01-15' }, { ...PENDING, ...f, doc_expiry: '2028-01-15' }]));
        return say(...want.map((x, i) => [`${x} ⇐ ${got[i]}`, got[i] === x]), [`النوع ⇐ ${got[5]}`, /^نوع الوثيقة: صار /.test(got[5])], ['بلا صورةٍ يُقال', bare.has(BARE)], ['وبها لا', !full.has(BARE)],
            ['التجديد', free.has('الرقم والاسم كما هما، تاريخ الانتهاء: كان 2027-01-15 وصار 2028-01-15') && free.has('ينتهي 2027-01-15') && !free.has(BARE) && !free.has('والصورة جديدة')]);
    }],
    approve: ['والاعتمادُ يقول إنه يستبدل المعتمد، ويستبدله', async (o) => {
        const s = makeServer([APPROVED, { ...PENDING, doc_number: '7001234567' }]), ui = await boss(o, s); ui.name('متجر الورد'); await ui.press('✅ اعتماد السجل الجديد'); await ui.settle(40);
        const [q = ''] = ui.asked;
        return say(['السؤال', q.includes('اعتماد السجل الجديد لمتجر «متجر الورد»') && q.includes('يحلّ محلّ المعتمد الآن: 1010000001 · مؤسسة الورد') && q.includes('يبقى المتجر موثّقاً') && !q.includes('سيصبح')], ['القول', (ui.said[0] || '').startsWith('✅ اعتُمد السجل الجديد')], ['الخادم', s.live() === 'v-new:7001234567' && s.one('v-ok').status === 'superseded']);
    }],
    worded: ['وما يُحدَّث يُسمّى باسمه: سجلٌّ أو وثيقة، وكذلك المعتمدُ الآن', async (o) => {
        const F1 = { doc_kind: 'freelance', doc_number: 'FL-1' }, got = [];
        for (const [was, to] of [[{}, F1], [F1, {}], [F1, { ...F1, doc_number: 'FL-2' }]]) {
            const s = makeServer([{ ...APPROVED, ...was }, { ...PENDING, doc_number: '7001234567', ...to }]), ui = await boss(o, s), t = ui.text(); ui.name('متجر الورد');
            const both = [/🔄 تحديث (\S+) متجر/.exec(t), /موثّقا (\S+) المعتمدة? حتى/.exec(t), /✅ اعتماد (\S+) الجديدة?/.exec(t)].map((x) => x?.[1]);
            await ui.press('✅ اعتماد ' + both[2]); await ui.settle(40); got.push([...both, /اعتماد (\S+) الجديدة? لمتجر/.exec(ui.asked[0] || '')?.[1], /✅ (\S+ \S+) الجديدة? /.exec(ui.said[0] || '')?.[1]].join('/'));
        }
        const want = ['وثيقة/بسجله/الوثيقة/الوثيقة/اعتُمدت الوثيقة', 'سجل/بوثيقته/السجل/السجل/اعتُمد السجل', 'وثيقة/بوثيقته/الوثيقة/الوثيقة/اعتُمدت الوثيقة'];
        const no = makeServer([{ ...APPROVED, ...F1 }, PENDING]), ui = await boss(o, no); ui.type(ui.all((h) => h.type === 'select').pop(), 'not_found'); await ui.press('❌ رفض الطلب'); await ui.settle(40);
        return got.join() === want.join() ? say(['والرفض', (ui.asked[0] || '').includes('ويبقى المتجر موثّقاً بوثيقته المعتمدة، وله') && (ui.said[0] || '').includes('ومتجره ما زال موثّقاً بوثيقته المعتمدة.')]) : got.join(' · ');
    }],
    reject: ['والرفضُ يقول إن المتجر يبقى موثّقاً، ويبقى', async (o) => {
        const s = makeServer([APPROVED, PENDING]), ui = await boss(o, s);
        ui.type(ui.all((h) => h.type === 'select').pop(), 'not_found'); await ui.press('❌ رفض الطلب'); await ui.settle(40);
        return say(['السؤال', (ui.asked[0] || '').includes('ويبقى المتجر موثّقاً بسجله المعتمد')], ['القول', (ui.said[0] || '').includes('ومتجره ما زال موثّقاً بسجله المعتمد.')], ['الخادم', s.live() === 'v-ok:1010000001' && s.one('v-new').status === 'rejected']);
    }],
    fresh: ['وأوّلُ توثيقٍ كما كان: «اعتماد التوثيق» و«سيصبح موثّقاً»، بلا كلمةٍ عن معتمد', async (o) => {
        const s = makeServer([PENDING]), ui = await boss(o, s), calm = !ui.has('المعتمد الآن') && !ui.has(UNSURE) && !ui.has(PILL); ui.name('متجر الورد'); await ui.press('✅ اعتماد التوثيق'); await ui.settle(40);
        return say(['صامت', calm], ['السؤال', (ui.asked[0] || '').includes('سيصبح المتجر موثّقاً')], ['القول', (ui.said[0] || '').startsWith('✅ اعتُمد التوثيق')], ['الخادم', s.live().startsWith('v-new')]);
    }],
    unsure: ['وما لم يُقرأ لا يُقال عنه «ليس موثّقاً»: خطأٌ، أو قراءةٌ صفّرتها RLS بلا خطأ', async (o) => {
        const out = [];
        for (const how of ['خطأ', 'RLS']) { const s = makeServer([APPROVED, PENDING]); if (how === 'RLS') s.blind = true; else s.down.add('store_verifications'); const ui = await boss(o, s); out.push([how, ui.has(UNSURE) && !ui.has(PILL) && ui.buttons('✅ اعتماد التوثيق').length === 1]); }
        const old = await boss(o, makeServer([APPROVED]), null); await old.press('موثّق'); await old.settle(40); old.tap(old.all((h) => h.type === 'button' && old.words(h).includes('متجر الورد'))[0]); await old.settle();
        return say(...out, ['ومعتمدٌ يُفتح للنظر', old.has('الاسم النظاميّ المعتمد') && !old.has(UNSURE)]);
    }],
};

const BREAKS = [
    ['ومن انتهى توثيقُه يجد المرفوضَ قبله', REPO, "!['submitted', ...but].includes(r.status)", "!['submitted', 'expired', 'revoked', ...but].includes(r.status)", ['renew'], ['button', 'typed']],
    ['والبطاقةُ تبقى لمن قبله', STACK, '<React.Fragment key={props.userId}>', '<React.Fragment>', ['swap'], ['button']],
    ['وبطاقاتُ المتجر كذلك', 'src/components/seller/SellerSetupCards.tsx', '<div key={userId} style={{ marginBottom: 16', '<div style={{ marginBottom: 16', ['swap'], ['button']],
    ['بلا زرٍّ في بطاقة الموثّق (كما كان)', CARD, "t('جدّد التوثيق', 'Renew verification') : UPDATE}</button>", "t('جدّد التوثيق', 'Renew verification') : ''}</button>", ['button', 'sent', 'withdraw', 'kinds'], ['first']],
    ['والنموذجُ بما كتبه التاجرُ قبل التصحيح', CARD, "(from.status === 'approved' && from.legalName) || ", '', ['button'], ['sent']],
    ['والموثّقُ يقرأ «طلبك قيد المراجعة» (كما كان)', CARD, "if (s && status === 'submitted' && s.verified) {", 'if (false) {', ['sent'], ['first', 'withdraw']],
    ['ومن لم يُوثَّق يقرأ «موثّق»', CARD, "if (s && status === 'submitted' && s.verified) {", "if (s && status === 'submitted') {", ['first'], ['sent']],
    ['والسحبُ بلا كلمة', CARD, "                        {feedback}\n                        {!noKinds && ", "                        {!noKinds && ", ['withdraw'], ['button', 'refused']],
    ['وسببُ الرفض لا يُقرأ (كما كان)', CARD, 'if (alive) setSends((was) => r ?? was ?? NOTHING_SENT);', '', ['refused', 'decision', 'attach'], ['button', 'past']],
    ['ورفضٌ قديمٌ يُقال', REPO, "judged = past('withdrawn')", "judged = past('withdrawn', 'approved')", ['past'], ['refused']],
    ['ورفضُ متجرٍ آخر', REPO, ".eq('store_id', storeId).order('submitted_at', { ascending: false, nullsFirst: false })", ".order('submitted_at', { ascending: false, nullsFirst: false })", ['past'], ['refused']],
    ['وأقدمُ صفٍّ بدل أحدثه', REPO, ".order('submitted_at', { ascending: false, nullsFirst: false }).limit(10);", ".order('submitted_at', { ascending: true, nullsFirst: false }).limit(10);", ['refused', 'past', 'typed'], ['button']],
    ['والبطاقةُ لا تسمع القرار (كما كان)', CARD, '[shouldLoad, load, news]', '[shouldLoad, load]', ['decision'], ['refused']],
    ['وكلُّ إشعارٍ يسأل الخادم', NEWS, '?.find(concerns)', '?.[0]', ['decision', 'calm'], ['lock']],
    ['والرسالةُ العامّةُ تسأله', NEWS, ' && m?.broadcast !== true', '', ['calm'], ['decision']],
    ['وكلُّ إشعارٍ له رابط', NEWS, '(seller|subscription)', '', ['calm'], ['decision']],
    ['وقرارُ من انتهت مدّتُه لا يُسمع', NEWS, '(seller|subscription)', '(seller)', ['calm'], ['decision']],
    ['ولكلٍّ سؤالُه', NEWS, 'if (!together) {', 'if (!together || true) {', ['once'], ['decision', 'lock']],
    ['وسؤالٌ واحدٌ إلى الأبد', NEWS, 'together = null; });', '});', ['once', 'decision'], ['button']],
    ['وما قيل قبل القرار يبقى', CARD, "{ setErr(''); setNote(''); if (now.hasOpen) setOpen(false); }", '{ if (now.hasOpen) setOpen(false); }', ['after'], ['decision', 'sent']],
    ['ويُمحى مع كلّ قراءة', CARD, 'if (was && (was.status !== now.status || was.decidedAt !== now.decidedAt))', 'if (was)', ['after'], ['decision']],
    ['والقراءةُ لا تنتظر الإرسال', CARD, 'if (writing.current) return;               //', '//', ['during'], ['sent']],
    ['والجوابُ القديمُ يُعيد الشاشة', CARD, 'if (mine !== turn.current) return;         //', '//', ['during'], ['sent']],
    ['وكلُّ عملٍ «جارٍ السحب»', CARD, "{doing === 'withdraw' ? t('جارٍ السحب…'", "{busy ? t('جارٍ السحب…'", [], ['during', 'withdraw']],
    ['والجوابُ الضائعُ فشل (كما كان)', CARD, "if (!res.ok && (!res.error || res.error === 'ALREADY_PENDING')) {", 'if (false) {', ['lost'], ['sent']],
    ['والسحبُ الضائعُ جوابُه فشل', CARD, 'const done = !!now && (res.ok || want(now));', 'const done = !!now && res.ok;', ['lost'], ['withdraw']],
    ['ورفضُ الخادم يُعدّ نجاحاً', CARD, 'if (!done || res.error) setErr(', 'if (!done) setErr(', ['lost'], ['withdraw']],
    ['وتُكمَّل صورةُ طلبٍ آخر', CARD, 'if (there) res = !there.hasDoc && sameRegister(there, entry) ?', 'if (there) res = true ?', ['lost', 'another'], ['sent']],
    ['والرابطُ يكتفي بلقطة الجهاز', CARD, '|| !st || !asked || (', '|| !st || (', ['link'], ['button']],
    ['ونوعٌ مغلقٌ يُعرض تحديثُه', CARD, 'availableKinds.find(k => k.kind === s?.docKind)?.kind;', 's?.docKind;', ['kinds'], ['button']],
    ['وزرٌّ ولا نوعَ مفتوح', CARD, '{!noKinds && <div style={{ marginTop: 14 }}>', '{<div style={{ marginTop: 14 }}>', ['kinds'], ['button']],
    ['وسجلٌّ بتاريخٍ «جدّد»', CARD, "s.docExpiry && updates !== 'cr' ? t(", 's.docExpiry ? t(', ['kinds'], ['button']],
    ['وبلا «يبقى موثّقاً» فوق النموذج', CARD, "{t('ويبقى متجرك موثّقا كما هو حتى نعتمد الجديد.', 'Your store stays verified as it is until the new one is approved.')}", '', ['refused'], ['button']],
    ['وبطاقةُ الرفض بلا مرساها', CARD, "<section id={CARD_ID} style={box('#dc2626')}>\n                <div style={H}>❌", "<section style={box('#dc2626')}>\n                <div style={H}>❌", ['seen'], ['refused']],
    ['وبطاقةُ أوّل توثيقٍ كذلك', CARD, "<section id={CARD_ID} style={box('#f59e0b')}>\n            <div", "<section style={box('#f59e0b')}>\n            <div", ['seen'], ['first']],
    ['والمرفوضُ من جهازٍ آخر لا يُقرأ', CARD, '[userId, known, news, writes]', '[userId, known, writes]', ['decision'], ['refused']],
    ['وقراءةٌ تعذّرت تمحو ما قيل', REPO, "logger.warn('store_verifications (own):', error.message); return undefined; }", "logger.warn('store_verifications (own):', error.message); return { open: null, refused: null, typed: null }; }", ['unread'], ['refused']],
    ['والحروفُ تُفرّق الرقم', REPO, 'a.trim().toLowerCase() === b.trim().toLowerCase()', 'a.trim() === b.trim()', ['queue'], ['beside']],
    ['والصورةُ جديدةٌ ولم تصل (كما كُتبت أوّلاً)', REVIEW, "row.docKind === 'cr' && row.docPath && !number && !name", '!number && !name', ['beside'], ['approve']],
    ['وتاريخٌ تبدّل بلا كلمة', REVIEW, "if ((was.docExpiry || '') !== (row.docExpiry || ''))", 'if (false)', ['beside'], ['approve']],
    ['ولا يُقال إن الصورةَ لم تصل', REVIEW, "{row.docKind === 'cr' && !row.docPath && (", '{false && (', ['beside'], ['approve']],
    ['وطلبٌ بلا صورته لا يُقال عنه شيء (كما كان)', CARD, "const lackingDoc = sends?.open?.docKind === 'cr' && !sends.open.hasDoc && (", 'const lackingDoc = false && (', ['attach', 'seen', 'cut', 'unknown'], ['sent', 'withdraw']],
    ['وتُطلب ممّن لا سجلَّ له', CARD, "sends?.open?.docKind === 'cr' && !sends.open.hasDoc && (", '!!sends?.open && !sends.open.hasDoc && (', ['attach'], ['sent']],
    ['والقرارُ أثناء الإرفاق «تعذّر»', CARD, 'if (now && !now.hasOpen) return;           //', '//', ['attach'], ['decided', 'sent']],
    ['ورُبطت وضاع الجواب: «تعذّر»', CARD, "(await verificationRepository.mySends(userId))?.open?.hasDoc ? '' : failed;", 'failed;', ['attach'], ['sent']],
    ['والبطاقةُ لا تلحق وحدها (كما كانت)', CARD, 'if (now) show(now); else void load();', 'if (now) show(now);', ['cut'], ['sent']],
    ['ولا يُعاد السؤال', CARD, 'if (here.current) { r.stop = retryWhenSeen(() => { void read(); }, r.ms); r.ms = Math.min(60_000, r.ms * 2); }', '', ['cut'], ['sent']],
    ['ولا يتباعد', CARD, 'r.ms = Math.min(60_000, r.ms * 2);', '', ['cut'], ['sent']],
    ['ويُسأل عمّن غادر', CARD, 'here.current = false; retry.current.stop(); };', 'here.current = false; };', ['cut'], ['sent']],
    ['وتحذيرُ الصورة يضيع مع الشبكة (كما كان)', CARD, 'if (!res.ok || (now && !now.hasOpen)) return;', 'if (!res.ok || !now || !now.hasOpen) return;', ['cut'], ['sent']],
    ['والنموذجُ يعود مفتوحاً بعد القرار', CARD, 'if (now.hasOpen) setOpen(false); }', '}', ['cut'], ['sent']],
    ['وقرارٌ أثناء الرفع «حدّث الصفحة» (كما كان)', CARD, 'const done = !!now && (res.ok || want(now));', 'const done = !!now && want(now);', ['decided'], ['sent', 'lost']],
    ['ولا تُقرأ طلباتُه بعد ما كتب', CARD, '[userId, known, news, writes]', '[userId, known, news]', ['decided'], ['sent']],
    ['والمرفوضُ يُعاد بسجلّه القديم (كما كان)', CARD, 'const last = kept.current ?? sends?.typed, prev', 'const last = kept.current, prev', ['typed'], ['button']],
    ['وما كتبه قبل الاعتماد يُملأ به', REPO, "typed: ['rejected', 'withdrawn'].includes(closed?.status) ? sent(closed) : null,", 'typed: closed ? sent(closed) : null,', ['button', 'typed'], ['attach']],
    ['وما سحبه لا يُذكر', REPO, 'closed = past();', "closed = past('withdrawn');", ['typed'], ['button']],
    ['والرابطُ لا ينتظر طلباته', CARD, " || (st.status === 'approved' && !sends)) return;", ') return;', ['typed'], ['link']],
    ['واسمٌ صُحّح يُقال عنه «وصلنا» (كما كان)', REPO, ' && a.name.trim() === b.name.trim()', '', ['another'], ['lost']],
    ['وتاريخٌ تبدّل كذلك', REPO, " && (a.docExpiry || '') === (b.docExpiry || '')", '', ['another'], ['lost']],
    ['والاسمُ المصحّحُ يضيع بعد السحب', CARD, 'kept.current = res.ok ? null : entry;', '', ['another'], ['typed']],
    ['وبشرى لم يقلها الخادم (كما كانت)', CARD, 'if (!res.ok || (now && !now.hasOpen)) return;', 'if ((!res.ok && res.error) || (now && !now.hasOpen)) return;', ['unknown'], ['sent']],
    ['و«سُحب» وقد اعتُمد', CARD, 'if (res.ok && now && !now.hasOpen) setNote(', 'if (now && !now.hasOpen) setNote(', ['unknown'], ['withdraw']],
    ['وصفحةُ من غادر تُرمى إلى أعلاها (كما كان)', CARD, 'if (near) lead(); }', 'lead(); }', ['left'], ['seen', 'sent']],
    ['وما كتبه يُمحى مع جواب الخادم (كما كان)', CARD, 'if (open) return;                          //', '//', ['typing'], ['link']],
    ['والمديرُ يبقى على «لا صورة» (كما كان)', LATE, 'void ask();\n        return', 'return', ['lateDoc'], ['beside']],
    ['ولا يُعاد السؤالُ عنها', LATE, 'if (awaited) stop = retryWhenSeen(', 'if (awaited && false) stop = retryWhenSeen(', ['lateDoc'], ['beside']],
    ['ويُسأل عن القديم بلا نهاية', LATE, ' < ON_ITS_WAY;', ' < Infinity;', ['lateDoc'], ['approve']],
    ['ومحرّرُ المتجر يضيّع ما كُتب', editor.SD, 'if (unsaved && !(await customConfirm(', 'if (false && !(await customConfirm(', ['editor'], ['link']],
    ['وزرُّه والتوثيقُ مُطفأ', editor.SD, " && platformSettings?.verification?.mode !== 'off' && (", ' && (', ['editor'], ['link']],
    ['والقفلُ لا يسمعه (كما كان)', LOCK, 'platformSettings?.verification?.mode, news]', 'platformSettings?.verification?.mode]', ['lock'], ['decision']],
    ['والبطاقةُ تبقى فوق الشاشة بعد الطيّ (كما كان)', CARD, 'if (done) { setOpen(false); if (near) lead(); }', 'if (done) { setOpen(false); }', ['seen'], ['link', 'sent']],
    ['وبعد الإلغاء', CARD, "setErr(''); lead(); }}", "setErr(''); }}", ['seen'], ['link', 'sent']],
    ['والرابطُ لا يقف عندها', CARD, 'if (st.status === \'approved\') openForm(st);\n        lead();', 'if (st.status === \'approved\') openForm(st);', ['link'], ['seen']],
    ['وأوّلُ طلبٍ لا يُعاد إليه', CARD, "<section id={CARD_ID} style={box('#3b82f6')}>", "<section style={box('#3b82f6')}>", ['seen'], ['link', 'first']],
    ['والرابطُ لا يفتح النموذج', CARD, "if (st.status === 'approved') openForm(st);", '', ['link'], ['button']],
    ['ويفتحه كلّما قُرئت الحال', CARD, 'wanted.current = false;', '', ['link'], ['button']],
    ['ومحرّرُ المتجر بلا زرّ (كما كان)', editor.SD, "history.push('/seller?register=update')", "history.push('/seller')", ['editor'], ['link']],
    ['وزرُّه لمن لا سجلَّ له', editor.SD, "tax.state === 'ready' && !!tax.cr && platform", "tax.state === 'ready' && platform", ['editor'], ['link']],
    ['وكلُّ تحديثٍ «سجل»', 'src/components/admin/verification/verificationStatus.ts', "k === 'cr' ? '🔄", "k ? '🔄", ['worded'], ['beside', 'approve']],
    ['والمعتمدُ يُسمّى بنوع الجديد', REVIEW, "held = now?.docKind === 'cr'", 'held = isCr', ['worded'], ['approve', 'reject']],
    ['والطابورُ بلا علامة', QUEUE, '{r.current && <AdmPill tone="info">{updateLabel(r.docKind)}</AdmPill>}', '', ['queue'], ['beside']],
    ['ورقمُ المتجر نفسِه إنذار (كما كان)', REPO, 'dupNumber: r.dupNumber && !own', 'dupNumber: r.dupNumber', ['queue'], ['beside']],
    ['ورقمُ غيره بلا إنذار', REPO, 'dupNumber: r.dup_number === true', 'dupNumber: false', ['queue'], ['beside']],
    ['والمعتمدُ لا يُعرض', REVIEW, 'const now = decided ? null : row.current;', 'const now = null as CurrentRegister | null;', ['beside', 'approve', 'reject'], ['fresh', 'queue']],
    ['وما تغيّر مقلوب', REVIEW, "[number && name ? 'الرقم والاسم' : number ?", "[number && name ? 'الرقم والاسم' : name ?", ['beside'], ['approve']],
    ['وتعذّرُ القراءة يُقرأ «ليس موثّقاً»', REVIEW, '{!decided && row.current === undefined && (', '{false && (', ['unsure'], ['fresh']],
    ['وبلا الشاهد', REPO, "if (r.status !== 'submitted' || !read.some((x) => x.id === r.id)) return r;", "if (r.status !== 'submitted') return r;", ['unsure'], ['fresh', 'queue']],
    ['ويُقال عن المعتمد إنه لم يُقرأ', REVIEW, '{!decided && row.current === undefined && (', '{row.current === undefined && (', ['unsure'], ['fresh']],
];

if (require.main === module) suite('تحديثُ السجل التجاري لمتجرٍ موثّق', CASES, BREAKS);
