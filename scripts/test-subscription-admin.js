#!/usr/bin/env node
'use strict';
/**
 * test-subscription-admin.js — «باقات المواقع والأسعار» و«نظام الاشتراك» في لوحة المدير، وما يُكتب بهما (v17.45).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *  ① القراءةُ التي تعذّرت ليست قائمةً فارغة، والسعرُ بهللاته.
 *  ② الباقاتُ وباقةُ السقف الافتراضيّ تُكتبان معاً، وما لم يُكتب يُقال.
 *  ③ بطاقةُ الباقات تُشغَّل: ما لم يتغيّر «محفوظ» · لا حفظَ بلا قراءة · لا باقاتِ مخفيّةً كلَّها · وما بعد الحفظ يُقال كما وقع.
 *  ④ بطاقةُ النظام: السؤالُ قبل البدء يقول ما سيقع بأرقامه، ومن أبى لا يُكتب له شيء، والرفضُ بكلمةٍ مفهومة.
 *  ⑤ والمديرُ الفرعيُّ يرى ولا يكتب، والقاعدةُ التي لم يصلها التحديث يُقال عنها ذلك.
 *  🔨 وكلُّ فحصٍ تُسقطه كسرةٌ تخصّه.
 */
process.exitCode = 1;

const React = require('react');
const { read, makeLoader, live, textOf } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

const REPO = 'src/repositories/packageRepository.ts';
const ADMIN = 'src/repositories/subscriptionAdminRepository.ts';
const PANEL = 'src/components/admin/PackagePricingPanel.tsx';
const CARD = 'src/components/admin/SubscriptionModeCard.tsx';
const h = React.createElement;

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const one = makeLoader();
const kit = one('src/components/admin/ui/index.ts');
const { admNumSanitize, admNumCommit } = one('src/components/admin/ui/AdmNumber.tsx');
/** القسمُ يفتح ويطوي بحالته، وحقلُ الرقم اختبارُه وحده (`test-adm-number.js`): هنا يُبلّغ بما يُبلّغ به عند الخروج منه. */
const ui = {
    ...kit, AdmSection: ({ title, children }) => h('section', null, h('h2', null, title), children),
    AdmSwitch: ({ on, onToggle, label, disabled }) => h('button', { type: 'button', role: 'switch', 'aria-checked': on, 'aria-label': label, disabled, onClick: onToggle }),
    AdmNumber: ({ value, onChange, min, max, fallback, decimals, style }) => h('input', { value, style, onChange() {}, onBlur: (e) => onChange(admNumCommit(admNumSanitize(e.target.value), { min, max, fallback, decimals })) }),
};
const PACKS = [{ id: 1, max: 3, price: 199.99, discount: 0, durationDays: 30, ar: 'الأساسية', en: 'Basic', active: true }, { id: 2, max: 10, price: 400, discount: 0, durationDays: 30, ar: 'النمو', en: 'Growth', active: true }];
const MODE = { required: false, free_days: 30, can_edit: true, stores: 12, exempt: 1, paid: 2, free_period: 0, ended: 0, unverified: 11, to_start: 0, next_end: null, app_store: 0 };
const PAY = { is_open: false, env: null, key_tail: null, checked_at: null, proved_at: null, problem: null, can_edit: true, required: false, review: 0 };
const SYNC = { success: true, stores_updated: 3, default_updated: 1, more: false, stores_unbound: 0, unbound: [] };

const world = async (o = {}, patched = {}, page = null) => {
    const w = { said: [], asked: [], calls: [], yes: true, top: true, rows: [{ key: 'location_packages', value: PACKS }, { key: 'default_package_id', value: 1 }], readError: null, writeError: null, written: 2,
        rpc: { admin_sync_package_limits: SYNC, admin_subscription_mode: MODE, admin_sub_pay: PAY }, ...o };
    const answer = (rows) => Promise.resolve(w.readError === 'cut' ? Promise.reject(new TypeError('Failed to fetch')) : w.readError ? { data: null, error: w.readError } : { data: rows, error: null });
    const supabase = {
        from: () => ({
            select: () => ({ in: (_, keys) => answer(w.rows.filter((r) => keys.includes(r.key))), eq: (_, k) => ({ maybeSingle: () => answer(w.rows.find((r) => r.key === k) ?? null) }) }),
            upsert: (rows, how) => ({ select: async () => { w.calls.push(['upsert', rows.map(({ key, value }) => ({ key, value })), how]); if (w.writeError === 'cut') throw new TypeError('Failed to fetch'); return w.writeError ? { data: null, error: w.writeError } : (w.rows = rows, { data: rows.slice(0, w.written).map(({ key }) => ({ key })), error: null }); } }),
        }),
        rpc: async (fn, args) => {
            w.calls.push([fn, args]);
            const a = w.rpc[fn];
            if (a === undefined) throw new Error(`نداءٌ لا يُتوقَّع: ${fn}`);
            if (a === 'cut') throw new TypeError('Failed to fetch');
            return a.error?.message !== undefined ? { data: null, error: a.error } : { data: a, error: null };
        },
    };
    const useApp = () => ({ customAlert: async (m) => { w.said.push(m); }, customConfirm: async (m) => { w.asked.push(m); return w.yes; }, isSuperAdmin: w.top, language: 'ar' });
    w.load = makeLoader({ patched, globals: { console: { ...console, warn() {}, error() {} } }, stubs: { 'services/supabaseClient': { supabase }, supabaseClient: { supabase }, 'services/adminService': { clearAdminCache() {} }, 'context/AppContext': { useApp }, ui, 'components/admin/ui': ui } });
    if (page) {
        w.changed = 0;
        w.ui = live(w.load(page).default, { onSaved: () => { w.changed++; }, onChanged: () => { w.changed++; } });
        await w.ui.settle();
        const label = (e, name) => e.type === 'label' && textOf(e).join(' ').startsWith(name);
        const inputs = (node, out = []) => { if (Array.isArray(node)) node.forEach((n) => inputs(n, out)); else if (node?.props) { if (node.type === 'input' || typeof node.type === 'function') out.push(node); inputs(node.props.children, out); } return out; };
        w.set = async (name, nth, value) => {
            const field = w.ui.all((e) => label(e, name))[nth]; if (!field) return false;
            const box = inputs(field.props.children)[0]; const e = { target: { value } };
            const host = typeof box.type === 'function' ? box.type(box.props) : box;
            (host.props.onBlur ?? host.props.onChange)(e); await w.ui.settle(); return true;
        };
        w.go = async (name) => (w.ui.buttons(name).length === 1 ? w.ui.press(name) : false);
        w.wrote = () => w.calls.filter(([fn]) => !['admin_subscription_mode', 'admin_sub_pay'].includes(fn));
    }
    return w;
};
const locked = (e) => e.type === 'fieldset' && e.props.disabled === true;

const cases = async (patched = {}) => {
    const at = (o, page) => world(o, patched, page);
    const repo = async (o) => { const w = await at(o); return [w.load(REPO).packageRepository, w]; };
    const [plain] = await repo(); const catalogue = await plain.loadCatalogue();
    const lost = [await (await repo({ readError: { message: 'x' } }))[0].loadCatalogue(), await (await repo({ readError: { message: 'x' } }))[0].load()];
    const none = await (await repo({ rows: [] }))[0].loadCatalogue();
    const save = async (o) => { const [r, w] = await repo(o); w.out = await r.saveCatalogue({ packages: PACKS, defaultId: 2 }); return w; };
    const ok = await save(); const half = await save({ written: 1 }); const sub = await save({ writeError: { code: '42501', message: 'x' } }); const raw = await save({ writeError: { code: 'XX000', message: 'internal boom' } });
    const sync = async (a) => (await repo({ rpc: { admin_sync_package_limits: a } }))[0].syncCaps();

    const pack = (o) => at(o, PANEL);
    const calm = await pack(); await calm.set('عدد المواقع', 0, '3'); const calmText = calm.ui.text();
    await calm.set('سعر المدة كلها', 0, '٢٤٩٫٥٠'); const dirty = calm.ui.text().includes('احفظ الباقات') && calm.ui.text().includes('يدفع التاجر 249.5 ر.س'); await calm.go('احفظ الباقات');
    const off = await pack({ readError: { message: 'x' } }); const offText = off.ui.text(); const offButtons = off.ui.buttons('احفظ الباقات').length + off.ui.buttons('أضف باقة').length; off.readError = null; await off.go('إعادة المحاولة');
    const flip = async (w, name) => { w.ui.all((e) => e.props?.['aria-label'] === `إظهار ${name} للتجّار`)[0]?.props.onClick(); await w.ui.settle(); };
    const share = await pack(); await share.set('النسبة المخصومة', 0, '12.5'); await share.go('احفظ الباقات');
    const hide = await pack(); await flip(hide, 'الأساسية'); await flip(hide, 'النمو'); const hidden = hide.ui.text(); await hide.go('احفظ الباقات');
    const basic = await pack(); await flip(basic, 'الأساسية'); await basic.go('احفظ الباقات');
    // باقةٌ تصير بلا مقابل يفعّلها كلُّ تاجرٍ بنفسه: بالسعر · بالنسبة · أو بإظهار مخفيّةٍ سعرُها صفر. وما كان كذلك لا يُسأل عنه
    const writes = (w) => w.calls.filter(([f]) => f === 'upsert').length;
    const gift = (active) => ({ rows: [{ key: 'location_packages', value: [...PACKS, { id: 3, max: 5, price: 0, discount: 0, durationDays: 30, ar: 'الشركاء', en: 'Partners', active }] }, { key: 'default_package_id', value: 1 }] });
    const zero = await pack(); zero.yes = false; await zero.set('سعر المدة كلها', 0, '0'); await zero.go('احفظ الباقات'); const kept = [writes(zero), zero.said.length].join(); zero.yes = true; await zero.go('احفظ الباقات');
    const asked = zero.asked.length; await zero.set('عدد المواقع', 0, '4'); await zero.go('احفظ الباقات');
    const full = await pack(); full.yes = false; await full.set('النسبة المخصومة', 1, '100'); await full.go('احفظ الباقات');
    const open3 = await pack(gift(true)); await open3.set('سعر المدة كلها', 0, '150'); await open3.go('احفظ الباقات');
    const shown3 = await pack(gift(false)); shown3.yes = false; await flip(shown3, 'الشركاء'); await shown3.go('احفظ الباقات');
    const nameless = await pack(); await nameless.go('أضف باقة'); const added = nameless.ui.buttons('أزِلها').length; await nameless.go('احفظ الباقات');
    const later = await pack({ rpc: { admin_sync_package_limits: { success: false, error: 'busy' } } }); await later.set('عدد المواقع', 0, '5'); await later.go('احفظ الباقات');
    const named = await pack({ rpc: { admin_sync_package_limits: { ...SYNC, more: true, stores_unbound: 6, unbound: [1, 2, 3, 4, 5, 6].map((n) => ({ name: `متجر ${n}`, max_branches: 20 + n })) } } }); await named.set('عدد المواقع', 0, '5'); await named.go('احفظ الباقات');
    const special = { rpc: { admin_sync_package_limits: { ...SYNC, stores_updated: 0, default_updated: 0, stores_unbound: 2, unbound: [{ name: 'أ', max_branches: 9 }, { name: 'ب', max_branches: 9 }] } } };
    const priced = await pack(special); await priced.set('سعر المدة كلها', 0, '250'); await priced.go('احفظ الباقات');
    /** خادمٌ لم تبلغه الهجرة: `stores_unbound` عنده من لا باقةَ له، ولا `default_updated` في جوابه. */
    const before = await pack({ rpc: { admin_sync_package_limits: { success: true, stores_updated: 2, stores_unbound: 9, unbound: [{ name: 'بلا باقة', max_branches: 3 }] } } }); await before.set('عدد المواقع', 0, '5'); await before.go('احفظ الباقات');
    const capped = await pack(special); await capped.set('عدد المواقع', 0, '5'); await capped.go('احفظ الباقات');
    const gone = await pack({ writeError: 'cut' }); await gone.set('عدد المواقع', 0, '5'); await gone.go('احفظ الباقات');
    const viewer = await pack({ top: false });

    const card = (o = {}, mode = {}) => at({ ...o, rpc: { admin_subscription_mode: { ...MODE, ...mode }, admin_sub_pay: PAY, ...(o.rpc ?? {}) } }, CARD);
    const start = await card({ rpc: { admin_subscription_start: { success: true, mode: { ...MODE, required: true } } } }); await start.set('الأيام المجانية', 0, '٤٥'); await start.go('ابدأ الاشتراك');
    const shy = await card({ yes: false }); await shy.go('ابدأ الاشتراك');
    const asks = async (admin_sub_pay) => { const c = await card({ yes: false, rpc: { admin_sub_pay } }); await c.go('ابدأ الاشتراك'); return c.asked[0]; };
    const [payOpen, payOld, payLost] = [await asks({ ...PAY, is_open: true }), await asks({ error: { message: 'x', code: 'PGRST202' } }), await asks('cut')];
    const busy = await card({ rpc: { admin_subscription_start: { success: false, error: 'busy' } } }); await busy.go('ابدأ الاشتراك');
    const lostStart = await card({ rpc: { admin_subscription_start: 'cut' } }); await lostStart.go('ابدأ الاشتراك');
    const free = await card({ rpc: { admin_subscription_free: { success: true, mode: MODE } } }, { required: true, app_store: 2, free_period: 7, ended: 3, next_end: '2026-12-25T21:30:00Z' }); const paidText = free.ui.text(); await free.go('اجعلها مجانية للجميع');
    const days = await card({ rpc: { admin_subscription_days: { success: true, mode: { ...MODE, free_days: 60 } } } }); const still = !days.ui.ready('احفظ'); await days.set('الأيام المجانية', 0, '60'); await days.go('احفظ');
    const seen = await card({}, { can_edit: false }); const old = await card({ rpc: { admin_subscription_mode: { error: { code: 'PGRST202', message: 'x' } } } });
    const bad = await card({ rpc: { admin_subscription_mode: { error: { code: '57014', message: 'x' } } } }); const badText = bad.ui.text(); bad.rpc.admin_subscription_mode = MODE; await bad.go('إعادة المحاولة');

    return {
        read: catalogue.packages[0].price === 199.99 && catalogue.defaultId === 1 && lost.every((x) => x === null) && same(none, { packages: [], defaultId: null }),
        write: ok.out.success && ok.calls.length === 1 && same(ok.calls[0][1].map((r) => r.key), ['location_packages', 'default_package_id']) && ok.calls[0][1][1].value === 2 && ok.calls[0][2].onConflict === 'key' && ok.calls[0][1][0].value[0].descAr === 'حتى 3 مواقع' && ok.calls[0][1][0].value[0].descEn === 'up to 3 locations',
        refused: !half.out.success && half.out.error.includes('لم تُحفظ') && sub.out.error.includes('المدير الأعلى') && !raw.out.success && !/internal boom/.test(raw.out.error),
        sync: (await sync({ success: false, error: 'busy' })) === null && (await sync({ error: { message: 'x' } })) === null && same(await sync(SYNC), { updated: 3, more: false, specialCount: 0, special: [] }),
        calm: calmText.includes('✓ محفوظة') && !calmText.includes('احفظ الباقات'),
        share: share.calls.find(([f]) => f === 'upsert')[1][0].value[0].discount === 12,
        price: dirty && calm.calls.find(([f]) => f === 'upsert')[1][0].value[0].price === 249.5 && calm.said.join().includes('✅ حُفظت الباقات') && calm.said.join().includes('3 متاجر') && calm.changed === 1 && calm.ui.text().includes('✓ محفوظة'),
        off: offText.includes('ولا يُحفظ شيء قبل قراءتها') && offButtons === 0 && off.ui.text().includes('✓ محفوظة'),
        freed: zero.asked.length > 0 && zero.asked[0].startsWith('بلا مقابل بعد هذا الحفظ: «الأساسية».') && zero.asked[0].includes('يفعّل التاجر الباقة التي بلا مقابل بنفسه') && kept === '0,0' && asked === 2 && zero.asked.length === 2 && writes(zero) === 2
            && full.asked.length === 1 && full.asked[0]?.includes('«النمو»') && writes(full) === 0 && open3.asked.length === 0 && writes(open3) === 1 && shown3.asked.length === 1 && shown3.asked[0]?.includes('«الشركاء»') && writes(shown3) === 0,
        hide: hidden.split('مخفية عن التجّار').length === 3 && !hidden.includes('سقف المواقع لمتجر لا باقة له') && hide.said.join().includes('أبقِ باقة ظاهرة واحدة') && !hide.calls.some(([f]) => f === 'upsert'),
        base: basic.calls.find(([f]) => f === 'upsert')?.[1][1].value === 2,
        nameless: added === 1 && nameless.said.join().includes('اسم كل باقة') && !nameless.calls.some(([f]) => f === 'upsert'),
        later: later.said.join().includes('✅ حُفظت الباقات') && later.said.join().includes('اضغط «احفظ الباقات» مرة أخرى') && later.ui.ready('احفظ الباقات'),
        named: named.said.join().includes('«متجر 5» (25)، وغيرها') && !named.said.join().includes('متجر 6') && named.said.join().includes('تباعاً من الخادم'),
        unbound: before.said.join().includes('تغيّر سقف المواقع عند') && !/سقف خاص|بلا باقة/.test(before.said.join()),
        priced: priced.said.join() === '✅ حُفظت الباقات.' && capped.said.join().includes('سقف خاص وضعته الإدارة: «أ» (9)، «ب» (9)'),
        gone: gone.said.join().includes('لا نعرف هل حُفظت') && !gone.said.join().includes('✅') && gone.changed === 0 && gone.ui.text().includes('احفظ الباقات'),
        viewer: viewer.ui.all(locked).length === 3 && viewer.ui.buttons('احفظ الباقات').length === 0 && viewer.ui.buttons('أضف باقة').length === 0 && viewer.ui.text().includes('المدير الأعلى وحده'),
        start: start.asked[0].includes('والأيام المجانية 45 يوماً؟') && start.asked[0].includes('الدفع من الموقع لم يُفتح بعد') && start.asked[0].includes('11 متجراً') && same(start.wrote(), [['admin_subscription_start', { p_days: 45 }]]) && start.said.join().includes('✅') && start.changed === 1,
        howto: payOpen.includes('يدفع كل تاجر باقته من صفحة اشتراكه') && !/انتبه|تفعّلها له أنت/.test(payOpen) && payOld.includes('لم يُفتح بعد') && payLost.includes('تعذّرت معرفة هل الدفع من الموقع مفتوح') && [payOld, payLost].every((x) => x.includes('تفعّلها له أنت')),
        shy: shy.asked.length === 1 && shy.wrote().length === 0 && shy.said.length === 0,
        no: busy.said.join().includes('المهمة التلقائية تعمل') && lostStart.said.join().includes('لا نعرف هل وصل الطلب') && ![...busy.said, ...lostStart.said].join().includes('✅') && busy.changed + lostStart.changed === 0,
        free: free.asked[0].includes('سقف المواقع لا يرتفع') && free.asked[0].includes('متجران') && free.asked[0].includes('ويلغيه كل تاجر من جواله') && same(free.wrote(), [['admin_subscription_free', {}]]) && paidText.includes('الاشتراك ملزم') && paidText.includes('أقرب مدة تنتهي: 26 ديسمبر 2026') && free.ui.buttons('ابدأ الاشتراك').length === 0,
        days: still && same(days.wrote(), [['admin_subscription_days', { p_days: 60 }]]) && days.said.join().includes('60 يوماً'),
        seen: seen.ui.text().includes('للمدير الأعلى وحده') && !seen.ui.ready('ابدأ الاشتراك') && !seen.ui.ready('احفظ'),
        old: old.ui.text().includes('بعد تشغيل أمر تحديث خادم جدة') && old.ui.buttons('ابدأ الاشتراك').length === 0 && badText.includes('تعذّرت قراءة نظام الاشتراك') && bad.ui.ready('ابدأ الاشتراك'),
    };
};
const NAMES = {
    read: '① السعرُ بهللاته، والقراءةُ المتعذّرةُ ليست قائمةً فارغة', write: '② الباقاتُ وباقةُ السقف في كتابةٍ واحدة', refused: '② وما لم يُكتب يُقال بكلمةٍ مفهومة', sync: '② وتبليغُ السقف: رفضُه ليس نجاحاً',
    calm: '③ من خرج من حقلٍ لم يغيّره لا يُقال له «لم يُحفظ»', price: '③ سعرٌ بالأرقام العربيّة وهللاته يُحفظ كما كُتب', off: '③ ما لم يُقرأ لا يُحفظ فوقه، والإعادةُ تقرأ', freed: '① وباقةٌ تصير بلا مقابلٍ يُسأل عنها قبل الحفظ، مرّةً واحدة، ومن قال «رجوع» لا يُحفظ له شيء',
    hide: '③ إخفاءُ كلّ الباقات لا يُحفظ', base: '③ وباقةُ السقف إن أُخفيت حلّت محلَّها أوّلُ ظاهرة',
    unbound: '③ وقبل تحديث القاعدة لا يُقال «سقف خاص» عمّن لا باقةَ له', share: '③ والنسبةُ عددٌ صحيح كعمودها في القاعدة', nameless: '③ وباقةٌ بلا اسمٍ لا تُحفظ', later: '③ حُفظت ولم يصل السقفُ المشتركين: يُقال ويبقى الزرّ', named: '③ والمتاجرُ ذاتُ السقف الخاصّ تُسمّى', priced: '③ ومن غيّر السعرَ وحده لا يُحدَّث عن السقوف الخاصّة', gone: '③ وانقطاعٌ أثناء الحفظ لا يُقال عنه نجاح', viewer: '⑤ والمديرُ الفرعيُّ يرى الباقاتِ ولا يغيّرها',
    start: '④ سؤالُ البدء بأيّامه ومتاجره وأن الدفعَ من الموقع لم يُفتح', howto: '④ ويقول كيف يدفع التاجر كما هو الحالُ لحظتَها: مفتوحٌ · لم يُفتح · تعذّر السؤال', shy: '④ ومن أبى لا يُكتب له شيء', no: '④ والرفضُ والانقطاعُ يُقالان كما وقعا', free: '④ سؤالُ المجّانيّة: السقفُ لا يرتفع، ومن يخصم منه متجرُ التطبيقات', days: '④ الأيّامُ وحدها تُحفظ إن تغيّرت',
    seen: '⑤ والمديرُ الفرعيُّ يرى النظامَ ولا يغيّره', old: '⑤ وقاعدةٌ لم يصلها التحديثُ غيرُ قراءةٍ تعذّرت',
};

(async () => {
    console.log('\nباقاتُ المواقع ونظامُ الاشتراك في لوحة المدير');
    const now = await cases();
    for (const k of Object.keys(NAMES)) check(NAMES[k], now[k] === true);
    check('وكلُّ حالةٍ لها اسمُها', Object.keys(now).sort().join() === Object.keys(NAMES).sort().join());

    console.log('\n🔨 كسرات');
    const breakOf = makeBreakOf(check);
    const src = Object.fromEntries([REPO, ADMIN, PANEL, CARD].map((f) => [f, read(f)]));
    const on = (file, name, from, to, fell) => breakOf(name, src[file], from, to, (s) => cases({ [file]: s }), fell, Object.keys(NAMES).filter((k) => !fell.includes(k)));
    for (const run of [
        on(REPO, 'السعرُ يُقرَّب إلى ريالٍ صحيح', 'Math.round((Number(p?.price) || 0) * 100) / 100', 'Math.round(Number(p?.price) || 0)', ['read', 'price']),
        on(REPO, 'قراءةٌ تعذّرت قائمةٌ فارغة', 'if (error || !data) return null;', 'if (!data) return { packages: [], defaultId: null };', ['read', 'off']),
        on(REPO, 'كُتب نصفُها وقيل حُفظت', 'if ((data?.length ?? 0) < 2)', 'if ((data?.length ?? 0) < 1)', ['refused']),
        on(REPO, 'رفضُ التبليغ يُعدّ نجاحاً', 'if (error || data?.success !== true) return null;', 'if (error) return null;', ['sync', 'later']),
        on(PANEL, 'كلُّ خروجٍ من حقلٍ «تغيير» (كما كان)', 'if (!same) change(', 'change(', ['calm']),
        on(PANEL, 'نسبةُ الباقة تُكتب بكسرها وتحفظها القاعدةُ على المتجر مقرَّبة', 'value: p.discount, min: 0, max: 100, fallback: 0, set:', 'value: p.discount, min: 0, max: 100, fallback: 0, decimals: true, set:', ['share']),
        on(REPO, 'من لا باقةَ له يُعدّ صاحبَ سقفٍ خاصّ (كما كان)', 'const old = data.default_updated === undefined;', 'const old = false;', ['unbound']),
        on(PANEL, 'السقوفُ الخاصّةُ تُذكر مع كلّ حفظ', 'if (capsChanged && r.specialCount > 0)', 'if (r.specialCount > 0)', ['priced']),
        on(PANEL, 'السقفُ المتغيّرُ لا يُقارن بالمحفوظ', "savedCaps.current = c ? capsOf(c.packages, c.defaultId) : '';", 'savedCaps.current = capsOf(list, defaultId);', ['priced']),
        on(PANEL, 'إخفاءُ الكلّ زرٌّ صامت (كما كان)', 'if (saving) return;\n        const problem', 'if (saving || !base) return;\n        const problem', ['hide']),
        on(PANEL, 'باقةٌ تصير بلا مقابلٍ بلا سؤال (كما كانت)', 'if (freed && !(await', 'if (false && !(await', ['freed']),
        on(PANEL, 'والجوابُ لا يُقرأ', "{ yes: 'احفظها بلا مقابل', no: 'رجوع' }))) return;", "{ yes: 'احفظها بلا مقابل', no: 'رجوع' })) && false) return;", ['freed']),
        on(PANEL, 'ويُسأل عمّا كان بلا مقابلٍ أصلاً', 'isFree(p) && !savedFree.current.has(p.id)', 'isFree(p)', ['freed']),
        on(PANEL, 'والمخفيّةُ إذا ظهرت لا يُسأل عنها', '=> p.active && effectivePrice(p) <= 0;', '=> effectivePrice(p) <= 0;', ['freed']),
        on(PANEL, 'والخصمُ الكامل لا يُعدّ «بلا مقابل»', '=> p.active && effectivePrice(p) <= 0;', '=> p.active && p.price <= 0;', ['freed']),
        on(PANEL, 'باقةٌ بلا اسمٍ تمرّ', '!p.ar.trim() || !p.en.trim()', 'false', ['nameless']),
        on(PANEL, 'باقةُ السقف المخفيّةُ تبقى', "const shown = list.filter((p) => p.active);", 'const shown = list;', ['hide', 'base']),
        on(PANEL, 'لم يصل السقفُ ولا يُقال', "if (!r) return ['لكن", "if (!r) return []; if (!r) return ['لكن", ['later']),
        on(PANEL, 'الفرعيُّ يكتب', '{isSuperAdmin && (\n                        <div', '{(\n                        <div', ['viewer']),
        on(CARD, 'يبدأ الاشتراكُ بلا سؤال', 'if (!(await customConfirm(startText(days, m, open), { yes: \'ابدأ الاشتراك\', no: \'إلغاء\' }))) return;', 'await customConfirm(startText(days, m, open));', ['shy']),
        on(CARD, 'انقطاعٌ يُقال عنه نجاح', "ok: false, error: 'انقطع الاتصال", "ok: true, mode: null, error: 'انقطع الاتصال", ['no']),
        on(CARD, 'لا يُقال إن متجر التطبيقات يخصم', '...(m.appStore > 0 ?', '...(m.appStore < 0 ?', ['free']),
        on(CARD, 'مفتوحٌ يُقال عنه مغلق', 'pay.gate.open : pay', 'false : pay', ['howto']),
        on(CARD, 'تعذّرٌ يُقال عنه مغلق', "pay?.kind === 'old' ? false : null", 'false', ['howto']),
        on(CARD, 'الفرعيُّ يضغط', 'const locked = busy !== null || !m.canEdit;', 'const locked = busy !== null;', ['seen']),
        on(ADMIN, 'قاعدةٌ أقدمُ «تعذّرت القراءة»', "const { data, error } = await supabase.rpc('admin_subscription_mode');\n        if (error) return { kind: error.code === 'PGRST202' ? 'old' : 'failed' };", "const { data, error } = await supabase.rpc('admin_subscription_mode');\n        if (error) return { kind: 'failed' };", ['old']),
        on(ADMIN, 'الرمزُ يصل المديرَ كما هو', "case 'busy': return", "case 'busy_': return", ['no']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} باقاتُ المواقع ونظامُ الاشتراك: ${pass} نجح · ${fail} فشل`);
    process.exitCode = fail ? 1 : 0;
})();
