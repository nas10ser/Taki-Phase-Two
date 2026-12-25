#!/usr/bin/env node
'use strict';
/**
 * test-subscription-grant.js — ما يمنحه المديرُ لمتجرٍ أو لعدّة متاجر، وما يُقال له بعده (v17.45).
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * هنا يُعطى المالُ والوقت: فالسؤالُ قبل الحفظ يقول لمن وماذا وإلى متى، وما يصل القاعدةَ هو ما في السؤال، والجوابُ يقول
 * ما وقع فعلاً — أُرسلت رسالةٌ أو لم تُرسل، توقّفت عروضٌ أو تتوقّف صباحاً.
 *
 *  ① حالُ المتجر كما في القاعدة، وما تعذّر لا يُخمَّن. ② المنح: السؤال · ما يُكتب · ما يُقال بعده.
 *  ③ السقفُ الخاصّ وإعادتُه إلى سقف الباقة. ④ عدّةُ متاجر: لا موقوفَ بينها، ومن تعذّر عليه يبقى مختاراً بسببه.
 *  🔨 وكلُّ فحصٍ تُسقطه كسرةٌ تخصّه.
 */
process.exitCode = 1;

const React = require('react');
const { read, makeLoader, live, textOf } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

const PANEL = 'src/components/admin/StoreSubscriptionPanel.tsx';
const BULK = 'src/components/admin/SubscriptionBulkPanel.tsx';
const FORM = 'src/components/admin/SubscriptionGrantForm.tsx';
const GRANT = 'src/utils/subscriptionGrant.ts';
const ADMIN = 'src/repositories/subscriptionAdminRepository.ts';
const h = React.createElement;

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const one = makeLoader();
const kit = one('src/components/admin/ui/index.ts');
const { admNumSanitize, admNumCommit } = one('src/components/admin/ui/AdmNumber.tsx');
const ui = {
    ...kit, AdmSection: ({ title, children }) => h('section', null, h('h2', null, title), children),
    AdmSwitch: ({ on, onToggle, label, disabled }) => h('button', { type: 'button', role: 'switch', 'aria-checked': on, 'aria-label': label, disabled, onClick: onToggle }),
    AdmNumber: ({ value, onChange, min, max, fallback, decimals, style }) => h('input', { value, style, onChange() {}, onBlur: (e) => onChange(admNumCommit(admNumSanitize(e.target.value), { min, max, fallback, decimals })) }),
};
const PACKS = [{ id: 1, max: 3, price: 199.99, discount: 0, durationDays: 30, ar: 'الأساسية', en: 'Basic', active: true }, { id: 2, max: 10, price: 400, discount: 10, durationDays: 30, ar: 'النمو', en: 'Growth', active: true }];
const STATE = { required: true, state: 'paid', free_days: 30, free_left: null, ends_at: '2027-01-10T20:59:59Z', paid_until: '2027-01-10T20:59:59Z', days_left: 16, package: { id: 2, ar: 'النمو', en: 'Growth', max: 10 }, max_locations: 10, renews: false, package_id: 2, monthly_amount: 250, discount: 0, notes: 'اتفاق هاتفي', custom_locations: null };
const DONE = { success: true, told: true, paused: 0, at_morning: false, subscription: STATE };
/** اليومُ في الرياض بعد ثلاثين يوماً، كما يكتبه حقلُ التاريخ. */
const inDays = (n) => new Date(Date.now() + 3 * 3600000 + n * 86400000).toISOString().slice(0, 10);

const world = async (o = {}, patched = {}, page = PANEL, props = {}) => {
    const w = { said: [], asked: [], calls: [], yes: true, state: STATE, done: DONE, packs: { value: PACKS }, packError: null, live: 0, most: 0, changed: 0, ...o };
    const supabase = {
        from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => (w.packError ? { data: null, error: w.packError } : { data: w.packs, error: null }) }) }) }),
        rpc: async (fn, args) => {
            w.calls.push([fn, args]);
            const a = fn === 'admin_store_subscription' ? w.state : typeof w.done === 'function' ? w.done(args) : w.done;
            if (fn === 'admin_apply_subscription' && w.gate) await w.gate;
            w.live++; w.most = Math.max(w.most, w.live); await null; await null; w.live--;
            if (a === 'cut') throw new TypeError('Failed to fetch');
            return a?.error?.message !== undefined ? { data: null, error: a.error } : { data: a, error: null };
        },
    };
    const useApp = () => ({ customAlert: async (m) => { w.said.push(m); }, customConfirm: async (m) => { w.asked.push(m); return w.yes; }, language: 'ar' });
    const files = page === BULK ? { ...patched, [BULK]: `${patched[BULK] ?? read(BULK)}\nexport { Body };\n` } : patched;
    w.load = makeLoader({ patched: files, globals: { console: { ...console, warn() {}, error() {} } }, stubs: { 'services/supabaseClient': { supabase }, supabaseClient: { supabase }, 'services/adminService': { clearAdminCache() {} }, 'context/AppContext': { useApp }, ui, 'components/admin/ui': ui } });
    const mod = w.load(page);
    w.ui = live(page === BULK ? mod.Body : mod.default, { storeId: 's1', storeName: 'متجر الورد', canEdit: true, showMoney: true, onSaved: () => { w.changed++; }, onApplied: () => { w.changed++; }, ...props });
    await w.ui.settle(); await w.ui.settle();
    /** «احفظ» غيرُ «احفظ سقفاً خاصاً»: الاسمُ بتمامه أوّلاً، ثمّ ما يحمله وحده. */
    w.hit = (name) => { const some = w.ui.buttons(name); const exact = some.filter((e) => textOf(e).join(' ').trim() === name || e.props['aria-label'] === name); return exact.length === 1 ? exact[0] : some.length === 1 ? some[0] : null; };
    w.tap = (name) => { const b = w.hit(name); return b && !b.props.disabled ? b.props.onClick({ preventDefault() {}, stopPropagation() {} }) : false; };
    w.go = async (name) => { const b = w.hit(name); if (!b || b.props.disabled) return false; await w.tap(name); await w.ui.settle(); return true; };
    w.field = async (find, value, how = 'onChange') => { const f = w.ui.all((e) => (e.type === 'input' || e.type === 'textarea') && find(e.props))[0]; if (!f) return false; f.props[how]({ target: { value } }); await w.ui.settle(); return true; };
    w.sent = () => w.calls.filter(([fn]) => fn === 'admin_apply_subscription').map(([, a]) => a);
    w.last = () => w.said[w.said.length - 1] ?? '';
    return w;
};

const cases = async (patched = {}) => {
    const at = (o, props) => world(o, patched, PANEL, props);
    const plain = await at(); const box = plain.ui.text();
    /** حالُ المتجر وحدها: ما فوق نموذج المنح. */
    const state = async (s) => (await at({ state: { ...STATE, ...s } })).ui.text().split('ماذا تمنح؟')[0];
    const apple = await state({ app_store: 'apple', app_renews: true, renews: true, free_left: 5 }); const goog = await state({ app_store: 'google', app_renews: true, renews: true }); const held = await state({ state: 'waiting', package: null, ends_at: null, days_left: null, needs_verification: true, free_left: 12 });
    const over = await state({ state: 'ended', custom_locations: 25, max_locations: 25 });
    const old = await at({ state: { error: { code: 'PGRST202', message: 'x' } } }); const oldText = old.ui.text();
    const off = await at({ state: { error: { code: '57014', message: 'x' } } }); const offText = off.ui.text(); off.state = STATE; await off.go('إعادة المحاولة');
    const viewer = await at({}, { canEdit: false });
    // باقتان: لكلٍّ موعدُها، ولا تُنسب نهايةُ الثانية إلى الأولى
    const pair = async (over) => (await at({ state: { ...STATE, ends_at: '2027-03-10T20:59:59Z', days_left: 75, next_package: { id: 1, ar: 'الأساسية', en: 'Basic', max: 3, cap: 3, starts_at: '2027-01-10T20:59:59Z', starts_in: 16, renews: false, ...over } } })).ui.text();
    const [paidNext, freeNext, lastDay] = [await pair({}), await pair({ renews: true }), await pair({ starts_in: 0 })];

    const give = async (o, kind, props, before) => { const w = await at(o, props); if (kind) await w.go(kind); if (before) await before(w); await w.go('احفظ'); return w; };
    const pack = await give({}, null, {}, (w) => w.field((p) => p.id === 'grant-notes', '  عميل قديم '));
    const poor = await give({}, null, { showMoney: false }); const poorOld = await give({ state: { error: { code: 'PGRST202', message: 'x' } } }, null, { showMoney: false });
    // سعرٌ اتُّفق عليه مع هذا المتجر: يبقى ما دامت باقتُه، ويتبدّل حين تُختار غيرُها، ويعود حين يُرجَع إليها.
    const other = await give({}, null, {}, (w) => w.go('الأساسية')); const again = await give({}, null, {}, async (w) => { await w.go('الأساسية'); await w.go('النمو'); });
    const lapsed = await give({ state: { ...STATE, state: 'ended', days_left: null, monthly_amount: 120 } });
    // باقتُنا انتهت، والذي يجري شراءٌ من التطبيق: لا سعرَ متّفقاً عليه سارياً، ولا يُستعار موعدُ الشراء. وإن جرت الاثنتان فباقتُنا بسعرها وموعدها.
    const app = { ...STATE, app_store: 'apple', app_renews: true, ends_at: '2027-03-01T20:59:59Z' };
    const viaApp = await give({ state: { ...app, paid_until: '2026-12-01T20:59:59Z', monthly_amount: 120, discount: 5 } }); const both = await give({ state: app });
    // باقةٌ لم تعد في القائمة لا تُبدَّل بأولى القائمة من عندنا، ومن لم تكن له باقةٌ يبدأ بأولاها.
    const gone = await give({ state: { ...STATE, package_id: 9 } }); const goneSent = gone.sent().length; await gone.go('الأساسية'); await gone.go('احفظ');
    const never = await give({ state: { ...STATE, state: 'ended', package: null, package_id: null, paid_until: null, monthly_amount: null } });
    // «آخر يوم» لكلّ نوعٍ من يومه: بعد نهاية باقته، أو من نهاية أيّامه هو — وما كتبه المديرُ يبقى.
    const FREE = 'أيام مجانية حتى تاريخ', PACK = 'باقة حتى تاريخ'; const dayOf = (w) => w.ui.all((e) => e.type === 'input' && e.props.id === 'grant-until')[0]?.props.value;
    const kinds = async (o, ...go) => { const w = await at(o); const out = []; for (const k of go) { if (/^\d/.test(k)) await w.field((p) => p.id === 'grant-until', k); else { await w.go(k); out.push(dayOf(w)); } } return out.join(' '); };
    const days1 = await kinds({}, FREE, PACK, 'معفى دائماً', FREE); const days2 = await kinds({ state: { ...STATE, state: 'free_period', package: null, package_id: null, paid_until: null, ends_at: '2027-02-20T20:59:59Z' } }, PACK, FREE);
    const days3 = await kinds({}, '2027-05-05', FREE, PACK); const days4 = await kinds({ state: app }, FREE);
    const agreedApp = (await at({ state: { ...STATE, app_store: 'apple', app_renews: true } })).ui.text(); const wider = (await at({ state: { ...STATE, app_store: 'apple', app_renews: true, package: { id: 7, ar: 'الأوسع', en: 'Wider', max: 50 } } })).ui.text(); const freePack = (await at({ state: { ...STATE, monthly_amount: 0 } })).ui.text();
    const half = await give({}, null, {}, async (w) => { const f = w.ui.all((e) => e.type === 'input' && typeof e.props.onBlur === 'function')[1]; f.props.onBlur({ target: { value: '12.5' } }); await w.ui.settle(); });
    const none = await give({ done: { ...DONE, told: false, ended: false } }, 'إنهاء الباقة الآن');
    const no = await give({ yes: false }); const past = await give({}, null, {}, (w) => w.field((p) => p.id === 'grant-until', '2026-01-01'));
    const free = await give({ done: { ...DONE, told: false, subscription: { ...STATE, free_left: 30 } } }, 'أيام مجانية حتى تاريخ');
    const older = await give({ done: { success: true } }, 'معفى دائماً');
    const exempt = await give({}, 'معفى دائماً', {}, (w) => w.go('أرسل للتاجر رسالة بما حصل عليه')); const quiet = await give({ done: { ...DONE, told: false } }, 'معفى دائماً');
    const end = await give({ done: { ...DONE, told: false, paused: 3, subscription: { ...STATE, app_store: 'google' } } }, 'إنهاء الباقة الآن'); const night = await give({ done: { ...DONE, told: false, at_morning: true } }, 'إنهاء الباقة الآن');
    const covered = await give({ done: { error: { code: 'P0001', hint: 'covered', message: 'covered' } } }, 'أيام مجانية حتى تاريخ'); const cut = await give({ done: 'cut' });
    const nopacks = await at({ packError: { message: 'x' } }); const missing = nopacks.ui.text(); await nopacks.go('احفظ'); nopacks.packError = null; await nopacks.go('إعادة المحاولة'); await nopacks.go('النمو'); await nopacks.go('احفظ');
    let open; const twice = await at({ gate: new Promise((r) => { open = r; }) }); const first = twice.tap('احفظ'); await twice.ui.settle(); const held2 = twice.ui.ready('جارٍ الحفظ…'); open(); await first; await twice.ui.settle();

    const cap = async (o, value, props) => { const w = await at(o, props); if (value) { w.ui.all((e) => e.type === 'input' && typeof e.props.onBlur === 'function').pop().props.onBlur({ target: { value } }); await w.ui.settle(); } return w; };
    const own = await cap({ done: { ...DONE, paused: 2, subscription: { ...STATE, max_locations: 7, custom_locations: 7 } } }, '٧'); await own.go('احفظ سقفاً خاصاً');
    const back = await cap({ state: { ...STATE, custom_locations: 25, max_locations: 25 }, done: { ...DONE, at_morning: true } }); await back.go('أعِده إلى سقف باقته');
    const idle = !(await at()).ui.ready('احفظ سقفاً خاصاً');

    const sellers = [...Array(11)].map((_, i) => ({ id: `m${i}`, shop: `متجر ${i}`, name: 'x', phone: `05${i}`, email: null, sub_state: 'ended', is_suspended: i === 10 }));
    const many = (o) => world(o, patched, BULK, { sellers });
    const all = await many({ done: (a) => (a.p_store_id === 'm3' ? { error: { code: 'P0001', hint: 'busy', message: 'busy' } } : DONE) }); const listed = all.ui.all((e) => e.type === 'input' && e.props.type === 'checkbox').length;
    await all.go('اختر كل المعروض'); await all.go('احفظ على المختار'); const left = all.ui.all((e) => e.type === 'input' && e.props.checked).length;
    const nobody = await many(); await nobody.go('احفظ على المختار');
    const found = await many(); await found.field((p) => p.type === 'search', 'متجر 4'); await found.ui.settle(); const hits = found.ui.all((e) => e.type === 'label' && textOf(e).join(' ').includes('متجر')).length; await found.go('اختر كل المعروض'); await found.go('احفظ على المختار');

    // من لا يكتب سعراً لا يُدهس ما اتُّفق عليه مع أحد: الخادمُ يقرّر (`null`). ومن كتب سعراً يُسجَّل على الجميع.
    const typed = await many(); await typed.go('اختر كل المعروض'); const note1 = typed.ui.text(); { const f = typed.ui.all((e) => e.type === 'input' && typeof e.props.onBlur === 'function')[0]; f.props.onBlur({ target: { value: '90' } }); } await typed.ui.settle(); const note2 = typed.ui.text(); await typed.go('احفظ على المختار');
    const before = await world({}, patched, BULK, { sellers: sellers.map(({ sub_state, ...s }) => s) }); await before.go('اختر كل المعروض'); await before.go('احفظ على المختار');
    const stop = await many({ done: (a) => ({ ...DONE, ended: a.p_store_id !== 'm1' && a.p_store_id !== 'm2', at_morning: a.p_store_id === 'm5' }) }); await stop.go('إنهاء الباقة الآن'); await stop.go('اختر كل المعروض'); await stop.go('احفظ على المختار');
    const idleAll = await many({ done: { ...DONE, ended: false } }); await idleAll.go('إنهاء الباقة الآن'); await idleAll.go('اختر كل المعروض'); await idleAll.go('احفظ على المختار');
    // حُفظ سعرٌ آخرُ من بطاقة الباقات بعد أن فُتحت هذه اللوحة: يُسأل عن السعر كما هو الآن، وما كتبه المديرُ بيده يبقى.
    const dearer = { value: PACKS.map((p) => (p.id === 1 ? { ...p, price: 249.99 } : p)) };
    const moved = await many(); await moved.go('اختر كل المعروض'); moved.packs = dearer; await moved.go('احفظ على المختار');
    const kept = await many(); await kept.go('اختر كل المعروض'); { const f = kept.ui.all((e) => e.type === 'input' && typeof e.props.onBlur === 'function')[0]; f.props.onBlur({ target: { value: '90' } }); } await kept.ui.settle(); kept.packs = dearer; await kept.go('احفظ على المختار');
    const cutOff = await many(); await cutOff.go('اختر كل المعروض'); cutOff.packError = { message: 'x' }; await cutOff.go('احفظ على المختار'); const cutShown = cutOff.ui.text(); cutOff.packError = null; await cutOff.go('احفظ على المختار');

    const month = inDays(30); const until = `${month}T23:59:59+03:00`; const till = '2027-01-10T23:59:59+03:00';
    return {
        box: ['الباقة: النمو', 'تنتهي: 10 يناير 2027 (بقي 16 يوماً)', 'لا تُجدَّد وحدها', 'سقف المواقع: 10 مواقع', 'ملاحظتك: اتفاق هاتفي', 'باقة سارية'].every((t) => box.includes(t)),
        states: apple.includes('App Store، ويُجدَّد له من هناك، ما لم يكن أوقفه') && goog.includes('Google Play، ويُجدَّد له من هناك') && !goog.includes('أوقف') && !apple.includes('تُجدَّد وحدها') && held.includes('لا تجري أيامه حتى يُوثَّق') && held.includes('أيام مجانية محفوظة له: 12 يوماً') && apple.includes('أيام مجانية محفوظة له بعد باقته: 5 أيام') && over.includes('انتهت: 10 يناير 2027') && !over.includes('بقي') && over.includes('25 موقعاً (سقف خاص بهذا المتجر)'),
        unread: oldText.includes('بعد تشغيل أمر تحديث خادم جدة') && offText.includes('تعذّرت قراءة اشتراك هذا المتجر') && off.ui.text().includes('الباقة: النمو'),
        two: ['الباقة: النمو', 'تنتهي: 10 يناير 2027 (بقي 16 يوماً)', 'وبعدها: الأساسية حتى 10 مارس 2027'].every((t) => paidNext.includes(t)) && !paidNext.includes('بقي 75') && !paidNext.split('\n').includes('لا تُجدَّد وحدها')
            && freeNext.includes('وبعدها: الأساسية، بلا مقابل وتتجدد وحدها') && !freeNext.includes('مارس') && lastDay.includes('تنتهي اليوم: 10 يناير 2027') && !lastDay.includes('بقي'),
        viewer: viewer.ui.text().includes('ليس ضمن صلاحياتك') && !viewer.hit('احفظ') && viewer.ui.buttons('احفظ').length === 0,
        pack: ['متجر الورد', 'النمو إلى آخر يوم', 'بسعر 250 ر.س شهرياً', 'ولا تُجدَّد وحدها'].every((t) => pack.asked[0].includes(t)) && pack.last() === '✅ حُفظ.\nوأُرسلت له رسالة.' && pack.changed === 1
            && same(pack.sent(), [{ p_store_id: 's1', p_plan: 'premium', p_expires_at: till, p_package_id: 2, p_amount: 250, p_discount: 0, p_notes: 'عميل قديم', p_send_notification: true, p_max_branches: null }]),
        poor: !poor.ui.text().includes('ر.س') && !poor.asked[0].includes('ر.س') && poor.sent()[0].p_amount === null && poor.sent()[0].p_discount === null && poor.sent()[0].p_expires_at === till && poorOld.sent()[0].p_amount === 199.99 && poorOld.sent()[0].p_expires_at === until,
        agreed: box.includes('سعرها عليه: 250 ر.س شهرياً قبل الضريبة') && other.sent()[0].p_amount === 199.99 && other.sent()[0].p_package_id === 1 && again.sent()[0].p_amount === 250 && again.sent()[0].p_discount === 0
            && lapsed.sent()[0].p_amount === 400 && lapsed.sent()[0].p_expires_at === until && !lapsed.ui.text().includes('سعرها عليه') && viaApp.sent()[0]?.p_amount === 400 && viaApp.sent()[0]?.p_discount === 10 && viaApp.sent()[0]?.p_expires_at === until && !viaApp.ui.text().includes('سعرها عليه')
            && both.sent()[0]?.p_amount === 250 && both.sent()[0]?.p_expires_at === till && agreedApp.includes('سعرها عليه: 250 ر.س')
            && wider.includes('الباقة: الأوسع') && !wider.includes('سعرها عليه') && freePack.includes('باقته بلا مقابل'),
        percent: half.sent()[0].p_discount === 12 && half.asked[0].includes('بسعر 220 ر.س شهرياً'),
        nothing: none.last() === 'ليست له باقة منا سارية، فلم يتغيّر في اشتراكه شيء.' && end.last().startsWith('✅ حُفظ.'),
        no: no.sent().length === 0 && no.said.length === 0 && past.sent().length === 0 && past.last().includes('مضى') && past.asked.length === 0,
        free: free.sent()[0].p_plan === 'trial' && free.sent()[0].p_amount === 0 && free.last().includes('فحُفظت له 30 يوماً تبدأ بعد نهايتها') && !free.last().includes('ولم تُرسل'),
        exempt: exempt.sent()[0].p_send_notification === false && exempt.sent()[0].p_expires_at === null && quiet.last().includes('ولم تُرسل له رسالة') && older.last() === '✅ حُفظ.',
        end: end.sent()[0].p_plan === 'free' && end.last().includes('وتوقّف من عروضه 3 عروض') && end.last().includes('ويلغيه هو من جواله') && night.last().includes('وتتوقّف عروضه وتصله الرسالة صباحاً') && !night.last().includes('ولم تُرسل'),
        refused: !covered.last().includes('✅') && !/covered/.test(covered.last()) && covered.changed === 0 && cut.last().includes('لا نعرف هل حُفظ') && cut.changed === 0,
        gone: gone.said[0] === 'اختر الباقة أولاً.' && goneSent === 0 && gone.sent().length === 1 && gone.sent()[0].p_package_id === 1 && gone.sent()[0].p_amount === 199.99 && never.sent()[0].p_package_id === 1,
        days: days1 === '2027-01-11 2027-01-10  2027-01-11' && days2 === `${month} 2027-02-20` && days3 === '2027-05-05 2027-05-05' && days4 === '2027-03-02',
        moved: moved.asked.length === 1 && moved.asked[0].includes('249.99 ر.س') && moved.asked[0].includes('تغيّر سعر هذه الباقة بعد أن فتحت الشاشة، وهذا سعرها الآن.') && moved.sent().length === 10 && moved.sent()[0].p_amount === null
            && kept.asked[0].includes('90 ر.س') && !kept.asked[0].includes('تغيّر سعر') && kept.sent()[0].p_amount === 90 && !all.asked[0].includes('تغيّر سعر'),
        cutOff: cutOff.said[0].startsWith('تعذّرت قراءة أسعار الباقات، فلم يُحفظ شيء.') && cutShown.includes('الأساسية') && !cutShown.includes('تعذّرت قراءة الباقات') && cutOff.asked.length === 1 && cutOff.sent().length === 10,
        nopacks: missing.includes('تعذّرت قراءة الباقات') && nopacks.said[0] === 'اختر الباقة أولاً.' && nopacks.sent().length === 1 && nopacks.sent()[0].p_package_id === 2 && nopacks.sent()[0].p_amount === 250,
        twice: held2 === false && twice.ui.buttons('جارٍ الحفظ…').length === 0 && twice.sent().length === 1 && twice.changed === 1 && Boolean(twice.hit('احفظ')),
        cap: idle && same(own.sent(), [{ p_store_id: 's1', p_plan: 'keep', p_max_branches: 7, p_send_notification: false }]) && own.asked[0].includes('7 مواقع') && own.asked[0].includes('توقّف ما زاد') && own.last().includes('سقف المواقع الآن: 7 مواقع') && own.last().includes('عرضان'),
        back: back.sent()[0].p_max_branches === 0 && back.asked[0].includes('يعود سقف مواقعه إلى سقف باقته') && back.last().includes('ينزل سقف مواقعه صباحاً'),
        many: listed === 10 && all.sent().length === 10 && !all.sent().some((a) => a.p_store_id === 'm10') && all.asked[0].includes('على 10 متاجر') && all.asked[0].includes('، وغيرها') && all.most <= 8 && all.most > 1,
        failed: left === 1 && all.last().includes('حُفظ على 9 متاجر') && all.last().includes('• متجر 3: ') && !/busy/.test(all.last()) && all.changed === 1,
        keep: all.sent().every((a) => a.p_amount === null && a.p_discount === null && a.p_package_id === 1) && all.asked[0].includes('ومن كانت باقته هذه سارية يبقى على سعره المتفق عليه') && note1.includes('ما لم تكتب هنا سعراً آخر') && note2.includes('يُسجَّل هذا السعر على كل متجر اخترته') && !typed.asked[0].includes('يبقى على سعره')
            && typed.sent().every((a) => a.p_amount === 90 && a.p_discount === 0) && before.sent().length === 10 && before.sent().every((a) => a.p_amount === 199.99) && !before.asked[0].includes('يبقى على سعره'),
        ended: stop.last().startsWith('✅ حُفظ على 8 متاجر.') && stop.last().includes('فلم يتغيّر في اشتراكها شيء: متجران.') && stop.last().includes('يتوقّف صباحاً') && stop.changed === 1 && idleAll.last() === 'ليست لها باقة منا سارية، فلم يتغيّر في اشتراكها شيء: 10 متاجر.' && idleAll.changed === 0,
        nobody: nobody.last() === 'اختر متجراً واحداً على الأقل.' && nobody.sent().length === 0,
        found: hits === 1 && same(found.sent().map((a) => a.p_store_id), ['m4']) && found.last() === '✅ حُفظ على متجر واحد.',
    };
};
const NAMES = {
    box: '① حالُ المتجر: باقتُه ونهايتُها وسقفُه وملاحظةُ المدير', states: '① ومن متجر التطبيقات، ومن ينتظر التوثيق، ومن انتهت مدّتُه', unread: '① وما تعذّرت قراءتُه يُقال، والإعادةُ تقرأ', viewer: '① ومن لا يملك التعديل يرى ولا يكتب',
    pack: '② الباقة: السؤالُ يقول لمن وماذا وبكم، وما يُكتب هو ما في السؤال', poor: '② ومن لا يرى المال لا يراه في السؤال ولا في النموذج', no: '② ومن أبى أو كتب يوماً مضى لا يُكتب له شيء', free: '② الأيّامُ المجّانيّة لمن له باقةٌ تُحفظ بعدها ويُقال ذلك', exempt: '② الإعفاء بلا تاريخٍ ولا رسالةٍ إن أُطفئت', end: '② الإنهاء: ما توقّف الآن وما يتوقّف صباحاً وما يبقى في متجر التطبيقات',
    two: '① وباقتان: لكلٍّ موعدُها، والتي بعدها باسمها',
    agreed: '② والسعرُ المتّفقُ عليه مع المتجر لا يُبدَّل بسعر الكتالوج ما دامت باقتُه سارية', percent: '② والنسبةُ عددٌ صحيح كعمودها في القاعدة: السعرُ الذي يُسأل عنه هو الذي يُحفظ', nothing: '② وإنهاءُ باقةٍ لا وجودَ لها لا يُقال عنه «حُفظ»',
    refused: '② والرفضُ والانقطاعُ لا يُقال عنهما نجاح', gone: '② وباقةٌ لم تعد في القائمة لا تُبدَّل بغيرها: يختار المدير', days: '② و«آخر يوم» لكلّ نوعٍ من يومه، وما كتبه المديرُ يبقى',
    moved: '④ وسعرٌ تغيّر بعد فتح اللوحة يُسأل عنه كما هو الآن', cutOff: '④ وإن تعذّرت قراءتُه لا يُحفظ شيء، ثمّ يُعاد', nopacks: '② وباقاتٌ لم تُقرأ لا يُمنح منها شيء حتى تُقرأ', twice: '② وأثناء الحفظ لا يُضغط ثانيةً', cap: '③ سقفٌ خاصٌّ يُكتب وحده بلا مساسٍ بالباقة', back: '③ وإعادتُه إلى سقف الباقة، وليلاً تنزل صباحاً',
    many: '④ عدّةُ متاجر: لا موقوفَ بينها، على دفعات', failed: '④ ومن تعذّر عليه يبقى مختاراً بسببه', nobody: '④ ولا حفظَ بلا اختيار', keep: '④ ومن اتُّفق معه على سعرٍ يبقى عليه ما لم يكتب المديرُ غيرَه', ended: '④ ومن لا باقةَ له يُقال إنه لم يتغيّر', found: '④ والبحثُ يختار ما يُعرض وحده',
};

(async () => {
    console.log('\nمنحُ الباقات والأيّام المجّانيّة من لوحة المدير');
    const now = await cases();
    for (const k of Object.keys(NAMES)) check(NAMES[k], now[k] === true);
    check('وكلُّ حالةٍ لها اسمُها', Object.keys(now).sort().join() === Object.keys(NAMES).sort().join());

    console.log('\n🔨 كسرات');
    const breakOf = makeBreakOf(check);
    const src = Object.fromEntries([PANEL, BULK, FORM, ADMIN, GRANT].map((f) => [f, read(f)]));
    const on = (file, name, from, to, fell) => breakOf(name, src[file], from, to, (s) => cases({ [file]: s }), fell, Object.keys(NAMES).filter((k) => !fell.includes(k)));
    for (const run of [
        on(PANEL, 'يُحفظ بلا جواب السؤال', 'تحفظ؟`))) return;\n        setBusy(\'grant\');', 'تحفظ؟`)) && false) return;\n        setBusy(\'grant\');', ['no']),
        on(PANEL, 'خادمٌ لا يقول هل أرسل يُقال عنه «لم تُرسل»', "draft.kind !== 'end' && res.told !== null", "draft.kind !== 'end'", ['exempt']),
        on(PANEL, 'السعرُ يظهر لمن لا يراه', "${showMoney ? `، بسعر", "${true ? `، بسعر", ['poor']),
        on(PANEL, 'توقّفٌ يقع صباحاً يُقال عنه «الآن» (كما كان)', 'if (res.atMorning) lines.push(', 'if (false) lines.push(', ['end']),
        on(PANEL, 'لا يُقال كم عرضاً توقّف', 'if (res.paused > 0) lines.push(', 'if (false) lines.push(', ['end']),
        on(PANEL, 'السقفُ الخاصُّ ينزل ليلاً ويُقال «الآن»', ': res.atMorning ? `✅ حُفظ. ينزل', ': false ? `✅ حُفظ. ينزل', ['back']),
        on(PANEL, 'الزرُّ يُضغط أثناء الحفظ', 'disabled={busy !== null} onClick={() => void save()}', 'disabled={false} onClick={() => void save()}', ['twice']),
        on(PANEL, 'وإيقافُه عند أبل لا يُقرأ بعد، ويُجزَم بتجديده', "s.appStore === 'apple' ? '، ما لم يكن أوقفه' : ''", "''", ['states']),
        on(PANEL, 'ويُشكَّك في جوجل وإيقافُه مقروء', "s.appStore === 'apple' ? '، ما لم يكن أوقفه' : ''", "'، ما لم يكن أوقفه'", ['states']),
        on(PANEL, 'أيّامٌ محفوظةٌ «بعد باقته» لمن لا باقةَ له (كما كان)', "s.state === 'paid' ? ' بعد باقته' : ''", "' بعد باقته'", ['states']),
        on(ADMIN, 'السقفُ الخاصُّ يمسّ الباقة', "p_plan: 'keep'", "p_plan: 'premium'", ['cap']),
        on(ADMIN, 'ما توقّف لا يُقرأ', 'paused: count(res.paused)', 'paused: 0', ['cap', 'end']),
        on(ADMIN, 'قراءةٌ تعذّرت «قاعدةٌ أقدم»', "supabase.rpc('admin_store_subscription', { p_store_id: storeId });\n        if (error) return { kind: error.code === 'PGRST202' ? 'old' : 'failed' };", "supabase.rpc('admin_store_subscription', { p_store_id: storeId });\n        if (error) return { kind: 'old' };", ['unread']),
        on(FORM, 'اختيارُ الباقة لا يأخذ سعرَها', 'onChange(withPackage(draft, p, current))', 'onChange({ ...draft, packageId: p.id })', ['nopacks', 'agreed', 'gone']),
        on(FORM, 'الرجوعُ إلى باقته يأخذ سعرَ الكتالوج', 'onChange(withPackage(draft, p, current))', 'onChange(withPackage(draft, p))', ['nopacks', 'agreed']),
        on(FORM, 'نسبةٌ بكسرها تُسأل بسعرٍ وتحفظها القاعدةُ مقرَّبةً بسعرٍ آخر', 'min={0} max={100} fallback={0} style=', 'min={0} max={100} fallback={0} decimals style=', ['percent']),
        on(GRANT, 'اشتراكٌ من التطبيق يُعدّ باقتَنا وهي منتهية (كما كان)', " && s.sub.paidUntil !== null && Date.parse(s.sub.paidUntil) > now;", ';', ['agreed']),
        on(GRANT, 'باقةٌ حُذفت تُبدَّل بأولى القائمة (كما كان)', "current && current.packageId !== null ? packages.find((x) => x.id === current.packageId) : packages.find((x) => x.active)", "packages.find((x) => x.id === current?.packageId) ?? packages.find((x) => x.active)", ['gone']),
        on(GRANT, 'الأيّامُ المجّانيّة تبدأ بيوم انتهاء الباقة فيرفضها الخادم (كما كان)', 'until: ownDay ? d.until : firstDay(kind, now, current) };', 'until: d.until };', ['days']),
        on(GRANT, 'ما كتبه المديرُ يُمحى بتبديل النوع', 'until: ownDay ? d.until : firstDay(kind, now, current) };', 'until: firstDay(kind, now, current) };', ['days']),
        on(GRANT, 'اليومُ يومُ نهاية الباقة لا الذي بعده', "day(s.sub.endsAt, 1)", "day(s.sub.endsAt)", ['days']),
        on(GRANT, 'أيّامُه الجارية لا يُبنى عليها', "s.sub.state === 'free_period' ? day(s.sub.endsAt) : ", '', ['days']),
        on(BULK, 'السعرُ يبقى كما قُرئ عند فتح الشاشة (كما كان)', 'withPackage(shownDraft, p) : shownDraft, list }', 'shownDraft : shownDraft, list }', ['moved']),
        on(BULK, 'ما كتبه المديرُ بيده يُبدَّل بسعر الكتالوج', 'p && atCataloguePrice(shownDraft, packages ?? []) ? withPackage', 'p ? withPackage', ['moved', 'keep']),
        on(BULK, 'لا يُقال إن السعر تغيّر', "${moved ? '", "${false ? '", ['moved']),
        on(BULK, 'قراءةٌ تعذّرت يُحفظ بعدها بسعرٍ قديم', 'if (!list) return null;', 'if (!list) return { draft: shownDraft, list: packages ?? [] };', ['cutOff']),
        on(FORM, 'وتختفي الباقاتُ من الشاشة', 'if (l) setPackages(l);', 'setPackages(l);', ['cutOff']),
        on(PANEL, 'باقتان ونهايةُ الثانية بجوار اسم الأولى (كما كان)', 'const next = last ? s.nextPkg : null;', 'const next: any = null;', ['two']),
        on(PANEL, 'التاليةُ المدفوعةُ «تتجدد وحدها»', "next.renews ? '، بلا مقابل", "true ? '، بلا مقابل", ['two']),
        on(PANEL, 'والجاريةُ «لا تُجدَّد» وبعدها ما يتجدّد', "else if (s.state === 'paid' && !next) out.push(", "else if (s.state === 'paid') out.push(", ['two']),
        on(PANEL, 'النموذجُ يبدأ بسعر الكتالوج فوق ما اتُّفق عليه (كما كان)', 'Date.now(), store && currentPackage(store))); }', 'Date.now(), store && { ...currentPackage(store), price: null })); }', ['pack', 'percent', 'agreed']),
        on(PANEL, 'والمدّةُ تُقصَّر إلى ثلاثين يوماً (كما كان)', 'Date.now(), store && currentPackage(store))); }', 'Date.now(), store && { ...currentPackage(store), until: null })); }', ['pack', 'poor', 'agreed', 'days']),
        on(PANEL, 'من لا يرى المال يكتب سعرَ الكتالوج فوق سعر المتجر (كما كان)', 'grantParams(draft, !showMoney && store !== null)', 'grantParams(draft)', ['poor']),
        on(PANEL, 'وعلى خادمٍ أقدمَ يُرسل بلا سعر', 'grantParams(draft, !showMoney && store !== null)', 'grantParams(draft, !showMoney)', ['poor']),
        on(PANEL, 'سعرُ باقتنا يُقال عن اشتراك متجر التطبيقات', ' && s.pkg?.id === agreed.packageId', '', ['agreed']),
        on(PANEL, 'والسعرُ في سطور الحالة لمن لا تُعرض له المبالغ', 'if (showMoney && agreed.price', 'if (agreed.price', ['poor']),
        on(PANEL, '«حُفظ» ولم يتغيّر شيء (كما كان)', "draft.kind === 'end' && res.ended === false", 'false', ['nothing']),
        on(BULK, 'اللوحةُ الجماعيّةُ تدهس الأسعار المتّفق عليها (كما كان)', 'grantParams(draft, keepPrice)', 'grantParams(draft)', ['keep', 'moved']),
        on(BULK, 'وتُرسل بلا سعرٍ إلى خادمٍ لا يفهمه', "const fresh = targets.length > 0 && targets.every((s) => typeof s.sub_state === 'string');", 'const fresh = true;', ['keep']),
        on(BULK, 'وما كتبه المديرُ يُهمَل', '(!showMoney || atCataloguePrice(d, list))', 'true', ['keep', 'moved']),
        on(BULK, 'ومن لم يتغيّر فيه شيءٌ يُعدّ محفوظاً', "draft.kind === 'end' && r.ended === false) nothing++", 'false) nothing++', ['ended']),
        on(BULK, 'المتجرُ الموقوفُ يُعرض', 'sellers.filter((s) => !s.is_suspended)', 'sellers.filter(() => true)', ['many', 'failed', 'keep', 'ended', 'moved', 'cutOff']),
        on(BULK, 'كلُّها دفعةً واحدة', 'const CHUNK = 8;', 'const CHUNK = 800;', ['many']),
        on(BULK, 'من تعذّر عليه يُنسى', 'setPicked(new Set(failed.map((f) => f.id)));', 'setPicked(new Set());', ['failed']),
        on(BULK, 'البحثُ يختار الكلّ', '...shown.map((s) => s.id)', '...open.map((s) => s.id)', ['found']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} منحُ الباقات: ${pass} نجح · ${fail} فشل`);
    process.exitCode = fail ? 1 : 0;
})();
