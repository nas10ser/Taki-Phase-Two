#!/usr/bin/env node
/**
 * test-subscription-pay-admin.js — بطاقةُ «الدفع من الموقع» في لوحة المدير، وما ينتظر قرارَه من الدفعات (v17.46).
 *
 * البطاقةُ تُشغَّل كما تُشحن وتُضغط، والقاعدةُ ودالّةُ الدفع وهميّتان بصيغة ما تكتبانه — ومفاتيحُ الصيغة ورموزُ
 * الرفض تُقرأ من الهجرة نفسِها، فلا تنحرف إحداهما عن الأخرى بصمت.
 */
'use strict';
/** يُركَّب هنا فلا يقرؤه ماسحُ الأسرار مفتاحاً حقيقيّاً. */
const FAKE_KEY = `sk_live_${'abcdef'.repeat(3)}`;
const React = require('react');
const { read, makeLoader, live, settle } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

process.exitCode = 1;
let pass = 0; let fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const h = React.createElement;
const CARD = 'src/components/admin/SubscriptionPayCard.tsx';
const TRIES = 'src/components/admin/SubscriptionPayTries.tsx';
const REPO = 'src/repositories/subscriptionPayAdminRepository.ts';
const RETURN = 'src/components/SubscriptionPay.tsx';
const SQL = read('supabase/migrations/v17_46_subscription_pay.sql');
const ID = 'c0000000-0000-4000-8000-000000000009';
const URL_ = 'https://checkout.moyasar.com/invoices/inv-1';

const kit = makeLoader()('src/components/admin/ui/index.ts');
const ui = { ...kit, AdmSection: ({ title, badge, defaultOpen, children }) => h('section', { 'data-open': String(defaultOpen) }, h('h2', null, title), badge && h('mark', null, `${badge.text}/${badge.tone}`), children) };

const GATE = { is_open: false, env: null, key_tail: null, saved_at: null, checked_at: null, proved_at: null, problem: null, problem_at: null, can_edit: true, required: true, review: 0 };
const DAY = '2026-12-25T10:00:00Z';
const KEYED = { ...GATE, env: 'live', key_tail: '4F2A', saved_at: DAY };
const PROVED = { ...KEYED, checked_at: DAY, proved_at: DAY };
const row = (n, over = {}) => ({ id: `t${n}`, kind: 'package', env: 'live', status: 'review', problem: 'two_packages', seen: 'paid', total: 229.99, created_at: `2026-12-${String(25 - n).padStart(2, '0')}T10:00:00Z`,
    paid_at: DAY, ref: `inv-${n}`, note: null, store_id: 's1', store: 'متجر الورد', package: 'الأساسية', max: 3, days: 30, ...over });

const world = async (o = {}, patched = {}) => {
    const w = { calls: [], said: [], asked: [], prompted: [], went: [], left: [], jumps: [], timers: [], on: {}, yes: true, note: 'رد-77', app: false, search: '?tab=sellers', gate: GATE, tries: [], write: { success: true }, pay: null, ...o };
    const reply = async (v) => { const r = typeof v === 'function' ? await v() : v; return JSON.parse(JSON.stringify(r)); };
    const answer = async (v) => { const r = await reply(v); return r && r.fail ? { data: null, error: r.fail } : { data: r, error: null }; };
    const supabase = {
        rpc: (fn, args) => {
            w.calls.push([fn, args]);
            if (fn === 'admin_sub_pay') return answer(w.gate);
            if (fn === 'admin_sub_checkouts') return answer(typeof w.tries === 'function' ? () => w.tries(args) : w.tries);
            if (['admin_sub_pay_key', 'admin_sub_pay_open', 'admin_sub_checkout_do'].includes(fn)) return answer(w.write);
            throw new Error(`نداءٌ لا يُتوقَّع: ${fn}`);
        },
        functions: { invoke: async (name, { body }) => {
            w.calls.push([name, body]);
            const a = await reply(() => w.pay(body));
            return a.status ? { data: null, error: { context: { json: async () => a.body } } } : { data: a.body, error: null };
        } },
    };
    const load = makeLoader({
        patched,
        globals: { window: { location: { assign: (u) => w.left.push(u) }, addEventListener: (n, f) => { (w.on[n] = w.on[n] || new Set()).add(f); }, removeEventListener: (n, f) => { if (w.on[n]) w.on[n].delete(f); } }, setTimeout: (fn) => w.timers.push(fn), clearTimeout() {} },
        stubs: {
            'services/supabaseClient': { supabase }, './ui': ui, 'admin/ui': ui,
            'context/AppContext': { useApp: () => ({
                customAlert: async (m) => { w.said.push(m); }, customConfirm: async (m) => { w.asked.push(m); return w.yes; }, customPrompt: async (m) => { w.prompted.push(m); return w.note; },
            }) },
            'react-router-dom': { useLocation: () => ({ search: w.search }), useHistory: () => ({ replace: (p) => w.went.push(p), push: (p) => w.went.push(p) }) },
            'native/iap': { iapIsStoreFlow: () => w.app },
            'utils/anchorJump': { jumpToAnchor: (id) => { w.jumps.push(id); return () => undefined; } },
        },
    });
    w.load = load;
    w.ui = live(load('src/components/admin/SubscriptionPayCard').default, {}, { apart: ['SubscriptionPayTries', 'PayReturn'] });
    await w.ui.settle();
    w.list = async () => { const l = w.ui.child('SubscriptionPayTries'); await l.settle(); return l; };
    w.type = (v) => { w.ui.all((e) => e.type === 'input')[0].props.onChange({ target: { value: v } }); w.ui.draw(); };
    w.wrote = () => w.calls.filter(([n]) => !['admin_sub_pay', 'admin_sub_checkouts'].includes(n));
    w.reads = () => w.calls.filter(([n]) => n === 'admin_sub_pay').length;
    return w;
};

const run = async (patched = {}) => {
    const R = {};
    const at = (o) => world(o, patched);
    const BTN = ['احفظ المفتاح', 'افحص المفتاح', 'ادفع ريالاً للتجربة', 'افتح الدفع للتجار'];
    const ready = (w) => BTN.map((b) => w.ui.ready(b));
    // ① الخطوات بترتيبها
    let w = await at({}); let t = w.ui.text();
    R.first = same(ready(w), [false, false, false, false]) && /207\.127\.99\.122/.test(t) && /لم يُحفظ بعد/.test(t) && /مغلق\/neutral/.test(t) && !/تعذّرت/.test(t);
    w = await at({ gate: KEYED }); R.keyed = same(ready(w), [false, true, true, false]) && /محفوظ، وآخره 4F2A/.test(w.ui.text()) && !/مفتاح تجربة/.test(w.ui.text());
    w = await at({ gate: { ...PROVED, env: 'test' } }); R.test = same(ready(w), [false, true, true, false]) && /مفتاح تجربة: لا يُفتح به الدفع/.test(w.ui.text());
    w = await at({ gate: PROVED }); R.proved = same(ready(w), [false, true, true, true]) && /نجحت في 25 ديسمبر/.test(w.ui.text()) && /قبلته ميسر في 25 ديسمبر/.test(w.ui.text());
    w = await at({ gate: { ...PROVED, can_edit: false } }); R.sub = ready(w).every((x) => x === false) && /للمدير الأعلى وحده/.test(w.ui.text());
    w = await at({ gate: { ...PROVED, app: 1 }, app: true }); R.app = [...BTN, 'المحاولات'].every((b) => w.ui.buttons(b).length === 0) && w.ui.all((e) => e.type === 'input').length === 0 && /من المتصفح/.test(w.ui.text()) && !/ميسر|ريال/.test(w.ui.text());
    // ② المفتاح
    w = await at({}); w.type(`  ${FAKE_KEY}  `); const typed = w.ui.ready('احفظ المفتاح'); await w.ui.press('احفظ المفتاح');
    R.save = typed && same(w.wrote(), [['admin_sub_pay_key', { p_key: FAKE_KEY }]]) && /حُفظ المفتاح/.test(w.said[0]) && w.asked.length === 0 && w.reads() === 2 && w.ui.all((e) => e.type === 'input')[0].props.value === '';
    R.hidden = w.ui.all((e) => e.type === 'input').every((e) => e.props.type === 'password' && e.props.autoComplete === 'off');
    w = await at({ write: { success: false, error: 'publishable' } }); w.type('pk_live_x'); await w.ui.press('احفظ المفتاح');
    R.wrong = /المفتاح المعلن/.test(w.said[0]) && !/publishable/.test(w.said[0]) && w.ui.all((e) => e.type === 'input')[0].props.value === 'pk_live_x';
    w = await at({ gate: { ...PROVED, is_open: true }, yes: false }); w.type('sk_live_x'); await w.ui.press('احفظ المفتاح'); const w1 = await at({ gate: PROVED, yes: false }); w1.type('sk_live_x'); await w1.ui.press('احفظ المفتاح');
    R.swap = w.wrote().length === 0 && /يُغلق الدفع عن التجار/.test(w.asked[0]) && w1.wrote().length === 0 && !/يُغلق الدفع/.test(w1.asked[0]) && w.said.length === 0;
    // ③ الفحصُ والتجربة
    w = await at({ gate: KEYED, pay: () => ({ body: { ok: true } }) }); await w.ui.press('افحص المفتاح'); R.check = same(w.wrote(), [['merchant-pay', { op: 'sub_check' }]]) && /قبلت ميسر/.test(w.said[0]) && w.reads() === 2;
    w = await at({ gate: KEYED, pay: () => ({ body: { ok: false, problem: 'refused' } }) }); await w.ui.press('افحص المفتاح'); R.refused = /207\.127\.99\.122/.test(w.said[0]) && /العناوين المسموحة/.test(w.said[0]) && w.said.length === 1;
    w = await at({ gate: { ...KEYED, checked_at: DAY, problem: 'refused' } }); R.problem = /⚠️ رفضت ميسر المفتاح/.test(w.ui.text()) && /المفتاح مرفوض\/warn/.test(w.ui.text()) && !/قبلته ميسر/.test(w.ui.text());
    const why = async (problem) => (await at({ gate: { ...PROVED, problem } })).ui.text(); const [mute, shut, other] = [await why('silent'), await why('rejected'), await why('zz')];
    R.kinds = /ميسر لا تجيب\/warn/.test(mute) && /لم تُجب ميسر الآن، والمفتاح محفوظ/.test(mute) && /لا تُفتح صفحة الدفع\/warn/.test(shut) && /حسابك مفعّل ويقبل الدفع/.test(shut) && /يحتاج نظرك\/warn/.test(other) && ![mute, shut, other].some((x) => /رفضت ميسر المفتاح|المفتاح مرفوض/.test(x));
    w = await at({ gate: KEYED, pay: () => ({ body: { id: ID, url: URL_ } }) }); w.ui.tap('ادفع ريالاً للتجربة'); await w.ui.settle();
    R.trial = same(w.wrote(), [['merchant-pay', { op: 'sub_trial' }]]) && w.left.join() === URL_ && w.said.length === 0 && w.ui.buttons('لحظة').length === 1;
    w = await at({ gate: KEYED, pay: () => ({ body: { error: 'gateway_refused' } }) }); await w.ui.press('ادفع ريالاً للتجربة'); const w3 = await at({ gate: KEYED, pay: () => ({ status: 429, body: { error: 'RATE_LIMITED' } }) }); await w3.ui.press('ادفع ريالاً للتجربة');
    R.trialNo = /لم تفتح ميسر صفحة الدفع/.test(w.said[0]) && !/رفضت ميسر المفتاح/.test(w.said[0]) && w.ui.text().includes(/خطوة «([^»]+)»/.exec(w.said[0])[1]) && w.left.length === 0 && w.ui.ready('ادفع ريالاً للتجربة') && /محاولات كثيرة/.test(w3.said[0]);
    // زرُّ «رجوع» في المتصفّح يُعيد الشاشةَ كما تُركت: لا يبقى زرُّها مشغولاً · ومن ترك الشاشةَ قبل الجواب لا يُساق إلى الدفع
    w = await at({ gate: KEYED, pay: () => ({ body: { id: ID, url: URL_ } }) }); w.ui.tap('ادفع ريالاً للتجربة'); await w.ui.settle(); const locked = !w.ui.ready('لحظة'); for (const f of w.on.pageshow || []) f(); await w.ui.settle();
    R.cameBack = locked && w.ui.ready('ادفع ريالاً للتجربة') && w.left.length === 1;
    let late; const slow = new Promise((r) => { late = r; });
    w = await at({ gate: KEYED, pay: async () => { await slow; return { body: { id: ID, url: URL_ } }; } }); w.ui.tap('ادفع ريالاً للتجربة'); w.ui.close(); late(); for (let i = 0; i < 6; i++) await settle();
    R.left = w.wrote().length === 1 && w.left.length === 0 && w.said.length === 0 && !(w.on.pageshow || new Set()).size;
    // ④ الفتحُ والإغلاق
    w = await at({ gate: PROVED }); await w.ui.press('افتح الدفع للتجار'); R.open = same(w.wrote(), [['admin_sub_pay_open', { p_open: true }]]) && /لا تتجدد وحدها/.test(w.asked[0]) && /فُتح الدفع/.test(w.said[0]);
    w = await at({ gate: { ...PROVED, is_open: true } }); const opened = /مفتوح\/ok/.test(w.ui.text()); await w.ui.press('أغلق الدفع'); R.close = opened && same(w.wrote(), [['admin_sub_pay_open', { p_open: false }]]) && /ثم دفع تصل دفعته وتُفعَّل باقته/.test(w.asked[0]) && /أُغلق/.test(w.said[0]);
    w = await at({ gate: PROVED, yes: false }); await w.ui.press('افتح الدفع للتجار'); R.no = w.wrote().length === 0 && w.said.length === 0;
    w = await at({ gate: PROVED, write: { success: false, error: 'not_proved' } }); await w.ui.press('افتح الدفع للتجار'); R.notProved = /لا يُفتح الدفع قبل أن تنجح/.test(w.said[0]);
    // ⑤ القراءةُ التي لم تصل
    w = await at({ gate: { fail: { code: '42501' } } }); const old = await at({ gate: { fail: { code: 'PGRST202' } } }); let broken = true; const bad = await at({ gate: () => (broken ? { fail: { message: 'x' } } : KEYED) });
    const badText = bad.ui.text(); broken = false; await bad.ui.press('إعادة'); R.reads = w.ui.text() === '' && /أمر تحديث خادم جدة/.test(old.ui.text()) && /تعذّرت قراءة/.test(badText) && /محفوظ، وآخره 4F2A/.test(bad.ui.text());
    // ⑥ العودةُ من صفحة البوّابة
    const back = async (status, more = {}) => { const x = await at({ gate: PROVED, search: `?tab=sellers&pay=${ID}`, pay: () => ({ body: { id: ID, kind: 'trial', status, total: 1, url: null, package: null, starts_at: null, ends_at: null, ...more } }) }); x.r = x.ui.child('PayReturn'); await x.r.settle(); return x; };
    w = await back('applied'); const n0 = w.reads(); t = w.r.text(); await w.r.press('حسناً');
    R.back = /نجحت التجربة/.test(t) && /وصل ريال التجربة/.test(t) && !/باقتك|فاتورتك/.test(t) && n0 === 2 && w.jumps.join() === 'website-payment' && /true/.test(String(w.ui.all((e) => e.type === 'section')[0].props['data-open'])) && w.went.join() === '/admin?tab=sellers';
    w = await back('closed'); R.backNo = /لم تكتمل التجربة/.test(w.r.text()) && w.r.buttons('اتصل بنا').length === 0;
    // مفتاحُ تجربةٍ لا مالَ وراءه: لا يُقال «وصل ريال» ولا «تابع الخطوة التالية» وهي مقفلة
    w = await back('applied', { env: 'test' }); t = w.r.text(); R.testKey = /بلا مال حقيقي/.test(t) && /sk_live/.test(t) && !/وصل ريال/.test(t);
    w = await back('open', { failed: true }); t = w.r.text(); R.trialFailed = /لم تنجح عملية الدفع/.test(t) && !/فانتظر/.test(t) && w.r.buttons('حسناً').length === 1 && w.timers.length === 0;
    w = await back('open', { url: URL_ }); t = w.r.text(); const x2 = await back('open'); R.trialOpen = /نسأل ميسر الآن/.test(t) && /فأكمله من هنا/.test(t) && w.r.buttons('أكمل الدفع').length === 1 && !/من هنا/.test(x2.r.text()) && x2.r.buttons('أكمل الدفع').length === 0;
    // ⑦ ما ينتظر قراراً
    w = await at({ gate: PROVED }); let l = await w.list(); const quiet = w.calls.some(([n]) => n === 'admin_sub_checkouts'); await l.press('كل المحاولات');
    R.quiet = !quiet && same(w.calls.filter(([n]) => n === 'admin_sub_checkouts').map(([, a]) => a), [{ p_review: false, p_before: null, p_limit: 20 }]) && /لم يدفع أحد من الموقع بعد/.test(l.text());
    const waiting = (rows, o = {}) => at({ gate: { ...PROVED, review: rows.length }, tries: rows, ...o });
    w = await waiting([row(1), row(2, { problem: 'amount' }), row(3, { problem: 'missing', paid_at: null })]); l = await w.list(); t = l.text();
    R.rows = /ينتظر قرارك: 3\/warn/.test(w.ui.text()) && same(w.calls.find(([n]) => n === 'admin_sub_checkouts')[1], { p_review: true, p_before: null, p_limit: 20 }) && /متجر الورد/.test(t) && /229\.99 ر\.س/.test(t) && /باقتان: الجارية والتي بعدها/.test(t)
        && /وصل مبلغ غير المبلغ المعروض/.test(t) && /لا نعرف هل وصل مالها/.test(t) && l.buttons('فعّل الباقة').length === 1 && l.buttons('رددت المبلغ').length === 2 && l.buttons('أنهها').length === 1 && /inv-1/.test(t);
    w = await waiting([row(1)]); l = await w.list(); await l.press('فعّل الباقة');
    R.apply = same(w.wrote(), [['admin_sub_checkout_do', { p_id: 't1', p_action: 'apply', p_note: null }]]) && /«الأساسية» لمتجر «متجر الورد» بمبلغ 229\.99 ر\.س/.test(w.asked[0]) && /فُعّلت الباقة/.test(w.said[0]) && w.reads() === 2 && w.calls.filter(([n]) => n === 'admin_sub_checkouts').length === 2;
    w = await waiting([row(1)], { write: { success: false, error: 'two_packages' } }); l = await w.list(); await l.press('فعّل الباقة'); R.applyNo = /لهذا المتجر باقتان/.test(w.said[0]) && !/✅/.test(w.said[0]);
    w = await waiting([row(1)]); l = await w.list(); await l.press('رددت المبلغ'); R.finish = same(w.wrote(), [['admin_sub_checkout_do', { p_id: 't1', p_action: 'returned', p_note: 'رد-77' }]]) && /لا يخرج مال من هنا/.test(w.prompted[0]) && /سُجّل/.test(w.said[0]);
    // قرارٌ طال جوابُه والمديرُ انتقل إلى التبويب الآخر: تُقرأ قائمةُ التبويب المفتوح، لا الذي ضغط منه
    let done; const long = new Promise((r) => { done = r; }); let asked = 0;
    w = await at({ gate: { ...PROVED, review: 1 }, tries: (a) => (a.p_review ? (asked++ ? [] : [row(1)]) : [row(7, { store: 'في السجلّ', status: 'applied', problem: null })]), write: async () => { await long; return { success: true }; } });
    l = await w.list(); if (l.buttons('فعّل الباقة').length) l.tap('فعّل الباقة'); await l.settle(); await l.press('كل المحاولات'); done(); await l.settle(8); R.tabs = w.wrote().length === 1 && /في السجلّ/.test(l.text()) && !/لم يدفع أحد/.test(l.text());
    // «لا تجدها ميسر»: تُسأل عنها من جديد، ولا يُعاد السؤالُ وهو قائم
    w = await waiting([row(3, { problem: 'missing', paid_at: null })]); l = await w.list(); await l.press('اسأل ميسر من جديد'); const w4 = await waiting([row(3, { problem: 'missing', paid_at: null, asking: true })]); const l4 = await w4.list(); const w5 = await waiting([row(1)]); const l5 = await w5.list();
    R.ask = same(w.wrote(), [['admin_sub_checkout_do', { p_id: 't3', p_action: 'ask', p_note: null }]]) && /نسأل ميسر عنها من جديد/.test(w.said[0]) && !/رسالة|فاتورة/.test(w.said[0]) && !l4.ready('نسأل ميسر عنها') && l5.buttons('اسأل ميسر').length === 0;
    // حسابٌ حُذف بعد أن دفع: لا زرَّ تفعيل · ودفعةُ التجربة ليست باقة، ولا رسالةَ لأحدٍ عنها
    w = await waiting([row(1, { problem: 'account_gone' }), row(2, { problem: 'covered' })]); l = await w.list(); R.gone = /بعد حذف حساب المتجر/.test(l.text()) && /باقة بلا مقابل تتجدد وحدها/.test(l.text()) && l.buttons('فعّل الباقة').length === 1;
    w = await waiting([row(1, { kind: 'trial', problem: 'amount', store: null, package: null }), row(2, { kind: 'trial', status: 'applied', problem: null, store: null, package: null })]); l = await w.list(); t = l.text(); await l.press('رددت المبلغ');
    R.trialRow = /دفعة تجربة/.test(t) && /وصل ريالها/.test(t) && !/فُعّلت بها الباقة/.test(t) && w.said[0] === '✅ سُجّل.';
    w = await waiting([row(1)], { note: null }); l = await w.list(); await l.press('رددت المبلغ'); R.cancel = w.wrote().length === 0 && w.said.length === 0;
    w = await waiting([row(1)], { note: '', write: { success: false, error: 'note_needed' } }); l = await w.list(); await l.press('رددت المبلغ'); R.note = w.wrote().length === 1 && /اكتب ملاحظة أولاً/.test(w.said[0]);
    w = await waiting([row(1)], { gate: { ...PROVED, review: 1, can_edit: false } }); l = await w.list(); R.readOnly = /ينتظر القرار: 1\/warn/.test(w.ui.text()) && /ينتظر قرار المدير الأعلى \(1\)/.test(l.text()) && !/قرارك/.test(l.text() + w.ui.text()) && /متجر الورد/.test(l.text()) && l.buttons('فعّل الباقة').length + l.buttons('رددت المبلغ').length === 0;
    w = await waiting([{ ...row(1), total: null, status: 'zz' }]); l = await w.list(); R.badRow = /تعذّرت قراءة المحاولات/.test(l.text()) && !/لا شيء ينتظر/.test(l.text());
    const twenty = Array.from({ length: 20 }, (_, i) => row(i, { status: 'applied', problem: null, store: `متجر ${i}` }));
    w = await at({ gate: PROVED, tries: (a) => (a.p_before ? [row(24, { status: 'closed', problem: null, store: 'الأخير' })] : twenty) }); l = await w.list(); await l.press('كل المحاولات'); await l.press('المزيد'); t = l.text();
    R.more = w.calls.filter(([n]) => n === 'admin_sub_checkouts')[1][1].p_before === twenty[19].created_at && /متجر 0/.test(t) && /الأخير/.test(t) && l.buttons('المزيد').length === 0 && l.buttons('فعّل الباقة').length === 0;
    let free; const gate = new Promise((r) => { free = r; });
    w = await at({ gate: { ...PROVED, review: 1 }, tries: async (a) => { if (a.p_review) { await gate; return [row(1, { store: 'القديم' })]; } return [row(2, { store: 'الجديد', status: 'applied', problem: null })]; } }); l = await w.list(); await l.press('كل المحاولات'); free(); await l.settle();
    R.race = /الجديد/.test(l.text()) && !/القديم/.test(l.text());
    return R;
};

(async () => {
    const R = await run();
    for (const [k, v] of Object.entries(R)) check(k, v === true);
    check('عددُ الحالات', Object.keys(R).length === 43, String(Object.keys(R).length));
    // ⓪ ما تقرؤه البطاقةُ تكتبه الهجرةُ بالاسم نفسِه، وكلُّ رفضٍ فيها له جملة
    const fn = (name) => { const m = new RegExp(`FUNCTION ${name.replace('.', '\\.')}\\([\\s\\S]*?\\$function\\$([\\s\\S]*?)\\$function\\$`).exec(SQL); if (!m) throw new Error(`دالّةٌ غائبة: ${name}`); return m[1]; };
    const table = (/CREATE TABLE IF NOT EXISTS taki_internal\.sub_pay \(([\s\S]*?)\n\);/.exec(SQL) || /CREATE TABLE taki_internal\.sub_pay \(([\s\S]*?)\n\);/.exec(SQL) || ['', ''])[1];
    const src = read(REPO); const part = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
    const keys = (s) => [...new Set([...s.matchAll(/raw\??\.([a-z_]+)/g)].map((m) => m[1]))];
    const gateKeys = keys(part('export const parseGate', '/** صفٌّ لا يُقرأ')); const tryKeys = keys(part('export const parseTry', '/** ما ترفضه'));
    const inGate = (k) => new RegExp(`\\n\\s+${k}\\s`).test(table) || fn('public.admin_sub_pay').includes(`'${k}'`);
    const list = fn('public.admin_sub_checkouts');
    check('مفاتيحُ الحال من الهجرة', gateKeys.length === 8 && gateKeys.every(inGate), gateKeys.filter((k) => !inGate(k)).join());
    check('ومفاتيحُ المحاولات', tryKeys.length === 14 && tryKeys.every((k) => new RegExp(`(c\\.|AS )${k}\\b`).test(list)), tryKeys.filter((k) => !new RegExp(`(c\\.|AS )${k}\\b`).test(list)).join());
    const { payRefusal } = makeLoader({ stubs: { 'services/supabaseClient': { supabase: {} } } })('src/repositories/subscriptionPayAdminRepository');
    const codes = [...new Set(['public.admin_sub_pay_key', 'public.admin_sub_pay_open', 'public.admin_sub_checkout_do', 'taki_internal.place_package'].flatMap((f) => [...fn(f).matchAll(/'error', '([a-z_]+)'/g)].map((m) => m[1])))].filter((c) => c !== 'bad_value');
    const all = [...codes, 'amount', 'missing', 'test_money'];
    check('وكلُّ رفضٍ له جملةٌ تخصّه', codes.length >= 6 && all.every((c) => payRefusal(c) !== payRefusal('zz')) && new Set(all.map(payRefusal)).size === all.length, codes.join());
    // تنبيهُ القاعدة يُسمّي البطاقةَ والزرَّ والشاشةَ كما تُرسم
    const nav = /id: 'sellers', label: '([^']+)'/.exec(read('src/data/adminNav.ts'))[1]; const card = read(CARD);
    const alerts = [...SQL.matchAll(/بطاقة «([^»]+)» في شاشة ([^\s:.]+)/g)];
    check('والتنبيهُ يُسمّي ما يُرى', alerts.length === 4 && alerts.every((m) => card.includes(`title="${m[1]}"`) && m[2] === nav) && SQL.includes('واضغط «افحص المفتاح»') && card.includes("'افحص المفتاح'"), alerts.map((m) => m[2]).join());

    const br = makeBreakOf(check);
    const B = (name, file, from, to, must, keep) => br(name, read(file), from, to, (s) => run({ [file]: s }), must, keep);
    await Promise.all([
        B('المفتاحُ يبقى في الصفحة', CARD, "setKey('');", 'return;', ['save'], ['check']),
        B('المفتاحُ مكشوف', CARD, 'type="password"', 'type="text"', ['hidden'], ['save']),
        B('فتحٌ بمفتاح تجربة', CARD, '!(live && g.provedAt)', '!g.provedAt', ['test'], ['proved']),
        B('فتحٌ بلا تجربة', CARD, '!(live && g.provedAt)', '!live', ['keyed'], ['proved']),
        B('مفتاحٌ يُبدَّل بلا سؤال', CARD, 'if (g.env && !(await', 'if (!g.env && !(await', ['swap'], ['proved']),
        B('الفرعيُّ يكتب', CARD, 'busy !== null || !g.canEdit;', 'busy !== null;', ['sub'], ['proved']),
        B('بطاقةُ الدفع داخل التطبيق', CARD, 'const inApp = iapIsStoreFlow();', 'const inApp = false;', ['app'], ['open']),
        B('الشاشةُ تعود وزرُّها مقفل', CARD, "window.addEventListener('pageshow', back);", '', ['cameBack'], ['trial']),
        B('من ترك الشاشةَ يُساق إلى الدفع', CARD, '        if (!alive.current) return;   // ترك', '        // ترك', ['left'], ['trial']),
        B('كلُّ تعذّرٍ «المفتاح مرفوض»', CARD, "PROBLEM[gate.problem] ?? 'يحتاج نظرك'", "'المفتاح مرفوض'", ['kinds'], ['problem']),
        B('صمتُ البوّابة بلا جملة', CARD, "case 'gateway_silent': case 'silent': return", "case 'gateway_silent': return", ['kinds'], ['problem']),
        B('رفضُ الفتح يُتَّهم به المفتاح', CARD, "        case 'refused':\n", "        case 'refused': case 'gateway_refused':\n", ['trialNo'], ['refused']),
        B('ريالٌ لم يصل يُقال إنه وصل', CARD, 'return look.test ? {', 'return false ? {', ['testKey'], ['back']),
        B('دفعٌ فشل يُنتظر', CARD, 'if (look.failed) return', 'if (false) return', ['trialFailed'], ['back']),
        B('«من هنا» بلا زرّ', CARD, "(look.url ? ' وإن لم تُكمله فأكمله من هنا.' : '')", "' وإن لم تُكمله فأكمله من هنا.'", ['trialOpen'], ['back']),
        B('قائمةُ التبويب الذي ضُغط منه', TRIES, 'load(whole.current, null), onChanged()', 'load(all, null), onChanged()', ['tabs'], ['apply']),
        B('السؤالُ من جديدٍ لكلّ صفّ', TRIES, "{row.problem === 'missing' && <AdmButton", '{true && <AdmButton', ['ask'], ['apply']),
        B('سؤالٌ فوق سؤال', TRIES, 'busy !== null || row.asking', 'busy !== null', ['ask'], ['apply']),
        B('تفعيلٌ لحسابٍ محذوف', TRIES, "'test_money', 'account_gone']", "'test_money']", ['gone'], ['rows']),
        B('باقةٌ بريال التجربة', TRIES, "row.kind === 'trial' && row.status === 'applied' ?", 'false ?', ['trialRow'], ['rows']),
        B('رسالةٌ لا تصل أحداً', TRIES, "row.kind === 'trial' ? '✅ سُجّل.' :", '', ['trialRow'], ['finish']),
        B('الفرعيُّ يُقال له «قرارك»', TRIES, 'canEdit ? `ينتظر قرارك (${waiting})` :', 'true ? `ينتظر قرارك (${waiting})` :', ['readOnly'], ['rows']),
        B('الحالُ لا تُقرأ بعد الضغط', CARD, "        await load();\n        if (alive.current) setBusy(null);\n        await customAlert(failure ?? done);", "        if (alive.current) setBusy(null);\n        await customAlert(failure ?? done);", ['save', 'check'], ['open']),
        B('العائدُ لا يرى الجواب', CARD, 'payId ? jumpToAnchor(CARD_ID)', 'false ? jumpToAnchor(CARD_ID)', ['back'], ['open']),
        B('التجربةُ «باقتك»', CARD, ' outcome={trialOutcome}', '', ['back', 'backNo'], ['open']),
        B('الرفضُ لا يُعرض', CARD, '{g.problem && <p', '{false && <p', ['problem'], ['open']),
        B('مبالغُ لمن لا يراها', CARD, "if (read?.kind === 'denied') return null;", '', ['reads'], ['open']),
        B('الزرُّ يبقى مشغولاً بعد الرفض', CARD, "if (!('url' in r)) { setBusy(null);", "if (!('url' in r)) {", ['trialNo'], ['trial']),
        B('ما لا يُفعَّل له زرُّ تفعيل', TRIES, "!DEAD.has(row.problem || '') && ", '', ['rows'], ['apply']),
        B('«إلغاء» يُسجَّل', TRIES, 'if (note !== null) await decide', 'await decide', ['cancel'], ['finish']),
        B('القائمةُ لا تُقرأ بعد القرار', TRIES, 'await Promise.all([load(whole.current, null), onChanged()]);', '', ['apply'], ['cancel']),
        B('الرفضُ «✅»', TRIES, "r.ok === false ? r.error : action === 'apply'", "action === 'apply'", ['applyNo'], ['apply']),
        B('جوابٌ قديمٌ يكتب فوق الجديد', TRIES, '        if (mine !== turn.current) return;\n', '', ['race'], ['rows']),
        B('«المزيد» يمحو ما قبله', TRIES, 'before && old ? [...old, ...r.rows] : r.rows', 'r.rows', ['more'], ['rows']),
        B('الفرعيُّ يقرّر', TRIES, '{canEdit && (', '{true && (', ['readOnly'], ['rows']),
        B('سؤالٌ بلا حاجة', TRIES, 'if (show) void load(all, null);', 'void load(all, null);', ['quiet'], ['rows']),
        B('صفٌّ معطوبٌ يختفي', REPO, 'catch { return { ok: false }; }', 'catch { return { ok: true, rows: [], more: false }; }', ['badRow'], ['save']),
        B('الاتجاهُ معكوس', REPO, 'p_review: waiting', 'p_review: !waiting', ['rows', 'quiet', 'tabs'], ['save']),
        B('العائدُ لا يُسأل عن غير الباقة', RETURN, " && look.kind === 'package' && (\n", ' && (\n', ['backNo'], ['back']),
    ].map((go) => go()));
    console.log(`بطاقةُ «الدفع من الموقع»: نجح ${pass} · فشل ${fail}`);
    process.exit(fail ? 1 : 0);
})();
