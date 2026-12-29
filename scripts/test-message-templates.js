#!/usr/bin/env node
'use strict';
/**
 * test-message-templates.js — نصوصُ الرسائل التلقائيّة وشاشتُها في لوحة المدير (v17.45).
 * ═══════════════════════════════════════════════════════════════════════════════════
 * النصُّ الأصليُّ مكتوبٌ مرّتين بالضرورة: في القاعدة (`taki_msg_defaults`) وفي الشاشة (`MESSAGE_DEFAULTS`)، والشاشةُ
 * تحفظ **الفرقَ** عن نسختها. فإن اختلفتا في حرفٍ حُفظ فرقٌ لم يكتبه أحد، أو ضاع ما كُتب.
 *
 *  ① النسختان حرفاً بحرف، والرموزُ التي تعرضها كلُّ بطاقةٍ تملؤها القاعدةُ في تلك الرسالة، وتشمل ما في نصّها الأصليّ
 *    (وإلّا رُفض حفظُ رسالةٍ لم يلمسها أحد).
 *  ② ما يُحفظ: الفرقُ وحده، ومعه ما لا تعرفه الشاشة، والنصُّ الفارغُ رجوعٌ إلى الأصل.
 *  ③ الشاشةُ نفسُها تُشغَّل: كتابةٌ ثمّ حفظ · رمزٌ لا يُستبدل · رجوعٌ إلى الأصل · تجربةٌ قبل الحفظ وعلى قاعدةٍ أقدم.
 *  ④ وما تعذّرت قراءتُه لا يُعرض أصلاً يُحفظ فوقه — هنا وفي شاشة الضريبة.
 *  🔨 وكلُّ فحصٍ تُسقطه كسرةٌ تخصّه.
 */
process.exitCode = 1;

const React = require('react');
const { read, makeLoader, live, textOf } = require('./lib/realModules');
const { sqlCode } = require('./lib/migrationText');
const { makeBreakOf } = require('./lib/breakOf');

const DATA = 'src/data/messageTemplates.ts';
const SCREEN = 'src/pages/admin/AdminMessaging.tsx';
const TAX = 'src/pages/admin/AdminTax.tsx';
const SERVICE = 'src/services/adminService.ts';
const SQL = 'supabase/migrations/v17_45_subscription.sql';
const h = React.createElement;

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

/** قيمةُ `jsonb_build_object(…)` كما تُنتجها القاعدة: سلاسلُ وأعدادٌ ومنطقيّاتٌ ومتداخلاتُها، وغيرُ ذلك خطأ. */
const jsonbOf = (src) => {
    let i = 0;
    const gap = () => { while (/\s/.test(src[i] ?? '')) i++; };
    const value = () => {
        gap();
        if (src.startsWith('jsonb_build_object(', i)) {
            i += 'jsonb_build_object('.length;
            const out = {};
            for (gap(); src[i] !== ')'; gap()) {
                const key = value(); gap();
                if (src[i++] !== ',') throw new Error(`بعد «${key}» لا فاصلة`);
                out[key] = value(); gap();
                if (src[i] === ',') i++;
            }
            i++;
            return out;
        }
        if (src[i] === "'") {
            let s = '';
            for (i++; ; i++) { if (src[i] === "'") { if (src[i + 1] !== "'") { i++; return s; } i++; } s += src[i]; }
        }
        const m = /^(?:true|false|-?\d+(?:\.\d+)?)/.exec(src.slice(i, i + 30));
        if (!m) throw new Error(`لا يُقرأ عند «${src.slice(i, i + 40)}»`);
        i += m[0].length;
        return m[0] === 'true' ? true : m[0] === 'false' ? false : Number(m[0]);
    };
    return value();
};
const bodyOf = (sql, name) => (new RegExp(`CREATE OR REPLACE FUNCTION (?:public|taki_internal)\\.${name}\\([\\s\\S]*?AS \\$function\\$([\\s\\S]*?)\\$function\\$`).exec(sql) || [])[1] || '';
const migration = sqlCode(read(SQL));
/** ما تملؤه القاعدة: ثمانيةُ رموزٍ لرسائل الاشتراك، وما يُبنى لتذكير الحجز. */
const FILLED = {
    sub: [...bodyOf(migration, 'sub_vars').matchAll(/^\s*'([a-z_]+)',/gm)].map((m) => `{${m[1]}}`),
    booking: [...new Set([...bodyOf(migration, 'warn_expiring_bookings').matchAll(/'(minutes|item|minutes_text|next)',/g)].map((m) => `{${m[1]}}`))],
};

const tokensOf = (s) => s.match(/\{[^{}\s]*\}/g) ?? [];
const AR = /[\u0600-\u06FF]/;
const TEXTS = ['title_ar', 'body_ar', 'title_en', 'body_en'];

/** شاشةُ الرسائل كما تُشحن، فوق خادمٍ يحفظ ما يُكتب فيه. */
const kit = makeLoader()('src/components/admin/ui/index.ts');
const ui = {
    ...kit, AdmSection: ({ title, children }) => h('section', null, h('h2', null, title), children),
    AdmSwitch: ({ on, onToggle, label, disabled }) => h('button', { type: 'button', 'aria-pressed': on, 'aria-label': label, disabled, onClick: onToggle }),
    AdmNumber: ({ value, onChange, 'aria-label': label }) => h('input', { 'data-num': label, value, onChange: (e) => onChange(Number(e.target.value)) }),
};
/** في شاشة الضريبة بطاقتان لكلٍّ منهما قراءتُها: تُسكتان فيها، وتُسأل بطاقةُ النسبة وحدها (`RATE`). */
const RATE = `${TAX}#rate`;
const aside = (src) => ['VatStatusPanel', 'MerchantVatCard'].reduce((s, name) => {
    if (s.split(`const ${name}: React.FC`).length !== 2) throw new Error(`‹${name}› لم تُوجد في شاشة الضريبة`);
    return s.replace(`const ${name}: React.FC`, `const ${name} = () => null;\nexport const Real${name}: React.FC`);
}, src);
const world = async (o = {}, broken = {}, page = SCREEN) => {
    const taxes = page === TAX || page === RATE;
    const patched = taxes ? { ...broken, [TAX]: aside(broken[TAX] ?? read(TAX)) } : broken;
    const w = { said: [], wrote: [], tested: [], rows: { message_settings: null, email_sender_status: { configured: true, from: 'x@y.z' }, tax_settings: null }, down: [], mail: [], testing: { data: {}, error: null }, mode: { data: null, error: { code: '42501', message: 'denied' } }, ...o };
    const answer = (table, key) => (w.down.includes(key ?? table) ? { data: null, error: { message: 'down' } } : null);
    const from = (table) => {
        let key = null, body = null;
        const q = {
            select: () => q, order: () => q, limit: () => q, in: () => q, not: () => q, update: (v) => { body = v; return q; }, eq: (_, v) => { key = v; return q; },
            maybeSingle: async () => answer(table, key) ?? { data: w.rows[key] === null ? null : { value: w.rows[key] }, error: null },
            then: (ok, no) => Promise.resolve(answer(table, key) ?? (body ? w.refuse ? { data: null, error: { code: '42501', message: 'new row violates row-level security policy' } } : (w.wrote.push([key, body.value]), w.rows[key] = body.value, { data: [{ key }], error: null }) : { data: table === 'email_outbox' ? w.mail : [], count: 4, error: null })).then(ok, no),
        };
        return q;
    };
    const supabase = { from, rpc: async (fn, args) => { if (fn === 'admin_subscription_mode') return w.mode; w.tested.push([fn, args]); return w.testing; } };
    const load = makeLoader({ patched, globals: { console: { ...console, warn() {}, error() {} } }, stubs: {
        'services/supabaseClient': { supabase }, supabaseClient: { supabase }, 'context/AppContext': { useApp: () => ({ customAlert: async (m) => { w.said.push(m); }, customConfirm: async () => true, language: 'ar', hasPermission: () => true, isSuperAdmin: true }) },
        'components/admin/ui': ui, 'components/admin/ExportButton': { ExportButton: () => null },
    } });
    w.ui = live(page === RATE ? load(TAX).RealMerchantVatCard : load(page).default);
    await w.ui.settle();
    w.type = async (find, value) => { const hit = w.ui.all((e) => (e.type === 'input' || e.type === 'textarea') && find(e.props)); if (!hit.length) return false; hit[0].props.onChange({ target: { value } }); await w.ui.settle(); return true; };
    w.write = (was, value) => w.type((p) => p.value === was, value);
    w.go = async (label) => (w.ui.buttons(label).length ? w.ui.press(label) : false);
    /** الزرُّ داخل بطاقةِ رسالةٍ بعينها: الاسمُ واحدٌ في كلّ البطاقات. */
    w.inCard = async (name, label) => {
        const card = w.ui.all((e) => e.type === 'section' && textOf(e).includes(name))[0];
        const b = card && w.ui.buttons(label).find((x) => hosts(card).includes(x));
        if (!b) return false;
        await b.props.onClick(); await w.ui.settle(); return true;
    };
    return w;
};
const { hostNodes: hosts } = require('./lib/realModules');

const cases = async (patched = {}) => {
    const at = (o, page) => world(o, patched, page);
    const data = makeLoader({ patched })(DATA);
    const D = data.MESSAGE_DEFAULTS;
    const source = patched[SCREEN] ?? read(SCREEN);
    const { EVENT_META, PLACEHOLDER_HELP } = makeLoader({ patched: { ...patched, [SCREEN]: `${source}\nexport { EVENT_META, PLACEHOLDER_HELP };\n` }, stubs: { 'services/supabaseClient': { supabase: {} }, supabaseClient: { supabase: {} }, 'context/AppContext': { useApp: () => ({}) } } })(SCREEN);
    const db = jsonbOf((patched.SQL ?? bodyOf(migration, 'taki_msg_defaults')).replace(/^\s*SELECT\s+/, ''));

    const mine = { ...D, sub_cap: { ...D.sub_cap, title_ar: 'عنواني' }, sub_free: { ...D.sub_free, body_en: '   ' }, sub_warning: { ...D.sub_warning, days_before: 5, channels: { inapp: true, email: !D.sub_warning.channels.email } } };
    const diff = data.changedOnly(mine, { older_event: { enabled: false }, sub_new: { title_ar: D.sub_new.title_ar } });
    const wanted = { older_event: { enabled: false }, sub_cap: { title_ar: 'عنواني' }, sub_warning: { days_before: 5, channels: { inapp: true, email: !D.sub_warning.channels.email } } };

    const saved = { older_event: { enabled: false }, sub_cap: { body_ar: 'سقفي {next}' } };
    const edit = await at({ rows: { message_settings: saved, email_sender_status: { configured: true, from: 'x@y.z' } } });
    const quiet = !edit.ui.text().includes('لديك تعديلات غير محفوظة') && edit.ui.all((e) => e.props.value === 'سقفي {next}').length === 1;
    await edit.write(D.sub_started.title_ar, 'أهلاً بك'); await edit.go('حفظ الإعدادات');
    const back = await at({ rows: { message_settings: saved, email_sender_status: null } });
    const offered = back.ui.buttons('رجوع إلى النص الأصلي').length; await back.inCard(EVENT_META.find((m) => m.key === 'sub_cap').name, 'رجوع إلى النص الأصلي'); await back.go('حفظ الإعدادات');
    const odd = await at(); await odd.write(D.sub_started.body_ar, 'أهلاً {name}'); await odd.go('حفظ الإعدادات');
    const early = await at(); await early.write(D.sub_started.title_ar, 'أهلاً'); await early.inCard(EVENT_META[0].name, 'أرسل لي تجربة');
    const old = await at({ mode: { data: null, error: { code: 'PGRST202', message: 'x' } } }); const gates = (w) => w.ui.all((e) => e.type === 'fieldset').map((e) => e.props.disabled);
    await old.write(D.sub_started.title_ar, 'أهلاً'); await old.go('حفظ الإعدادات');
    const trial = await at(); await trial.inCard(EVENT_META[1].name, 'أرسل لي تجربة');
    const older = await at({ testing: { data: null, error: { message: 'unknown event: sub_cap' } } }); await older.inCard(EVENT_META[1].name, 'أرسل لي تجربة');
    const days = EVENT_META.find((m) => m.numberField); const same_ = await at(); await same_.type((p) => p['data-num'] === days.numberField.label, D[days.key][days.numberField.field]);
    const still = !same_.ui.text().includes('لديك تعديلات غير محفوظة'); await same_.type((p) => p['data-num'] === days.numberField.label, 9); await same_.go('حفظ الإعدادات');

    const cut = await at({ rows: { message_settings: saved, email_sender_status: null }, down: ['message_settings'] });
    const blind = cut.ui.all((e) => e.type === 'input' || e.type === 'textarea').length === 0 && cut.ui.text().includes('تعذّر تحميل نصوص الرسائل المحفوظة');
    cut.down = []; await cut.go('إعادة المحاولة'); const seen = cut.ui.all((e) => e.props.value === 'سقفي {next}').length === 1;
    const part = await at({ down: ['email_sender_status', 'email_outbox'] }); const unset = await at({ rows: { message_settings: null, email_sender_status: null } });
    const tax = await at({ rows: { message_settings: null, tax_settings: { vat_enabled: true, vat_number: '311111111100003' } }, down: ['tax_settings'] }, TAX);
    const taxBlind = tax.ui.all((e) => e.type === 'input').length === 0 && tax.ui.text().includes('تعذّر تحميل إعدادات الضريبة'); tax.down = []; await tax.go('إعادة المحاولة');
    const money = await at({ rows: { message_settings: null, tax_settings: null }, down: ['subscription_payments'] }, TAX); const spent = await at({ rows: { message_settings: null, tax_settings: null }, down: ['expense_invoices'] }, TAX);
    const rate = await at({ rows: { merchant_vat: { rate: 5 } }, down: ['merchant_vat', 'order_invoices'] }, RATE); const claim = rate.ui.text();
    rate.down = []; await rate.go('إعادة المحاولة');
    const uncounted = await at({ rows: { merchant_vat: { rate: 5 } }, down: ['order_invoices'] }, RATE);

    const no = await at({ refuse: true, testing: { data: null, error: { message: 'internal error' } } }); await no.inCard(EVENT_META[1].name, 'أرسل لي تجربة'); await no.write(D.sub_started.title_ar, 'أهلاً'); await no.go('حفظ الإعدادات');

    return {
        raw: no.said.length === 2 && no.said.every((m) => AR.test(m) && !/[a-z]{3}/i.test(m)) && no.ui.text().includes('لديك تعديلات غير محفوظة'),
        mirror: same(D, db) && Object.keys(db).length === 12,
        offered: EVENT_META.length === 12 && EVENT_META.every((m) => m.placeholders.every((t) => (m.key === 'booking_reminder' ? FILLED.booking : FILLED.sub).includes(t) && !!PLACEHOLDER_HELP[t])),
        inText: EVENT_META.every((m) => TEXTS.flatMap((f) => tokensOf(D[m.key][f])).every((t) => m.placeholders.includes(t))),
        // «{next}» وحدها نصٌّ كاملٌ تكتبه القاعدةُ بلغة القارئ (رسالةُ سقف المواقع).
        english: Object.values(D).every((t) => !AR.test(t.title_en + t.body_en) && AR.test(t.title_ar) && (AR.test(t.body_ar) || (t.body_ar === '{next}' && t.body_en === '{next}'))),
        merge: same(data.mergeTemplates(null), D) && data.mergeTemplates({ sub_cap: { channels: { email: true } } }).sub_cap.channels.inapp === D.sub_cap.channels.inapp && data.mergeTemplates({ sub_cap: { enabled: false } }).sub_cap.title_ar === D.sub_cap.title_ar,
        diff: same(diff, wanted) && same(data.changedOnly(D, null), {}),
        tokens: data.unknownTokens({ ...D.sub_cap, body_en: 'a {x} {next}' }, ['{next}', '{store}']).join() === '{x}',
        edit: quiet && same(edit.wrote, [['message_settings', { older_event: { enabled: false }, sub_cap: { body_ar: 'سقفي {next}' }, sub_started: { title_ar: 'أهلاً بك' } }]]) && !edit.ui.text().includes('لديك تعديلات غير محفوظة'),
        back: offered === 1 && same(back.wrote, [['message_settings', { older_event: { enabled: false } }]]),
        odd: odd.wrote.length === 0 && odd.said.length === 1 && odd.said[0].includes('{name}') && odd.said[0].includes(EVENT_META.find((m) => m.key === 'sub_started').name),
        locked: old.ui.text().includes('بعد تشغيل أمر تحديث خادم جدة') && same(gates(old), [true]) && old.wrote.length === 0 && same(gates(early), [false]) && !early.ui.text().includes('خادم جدة'),
        early: early.tested.length === 0 && early.said.some((m) => m.includes('احفظ الإعدادات أولاً')),
        trial: same(trial.tested, [['admin_test_message_event', { p_event: EVENT_META[1].key }]]) && older.said.some((m) => m.includes('بعد تحديث قاعدة البيانات')) && !older.said.join().includes('unknown'),
        number: still && same(same_.wrote, [['message_settings', { [days.key]: { [days.numberField.field]: 9 } }]]),
        blind: blind && seen && cut.wrote.length === 0,
        part: part.ui.text().includes('تعذّر تحميل صندوق الإيميل الصادر') && !part.ui.text().includes('غير مهيأ') && part.ui.all((e) => e.type === 'textarea').length > 10 && unset.ui.text().includes('غير مهيأ'),
        rate: claim.includes('تعذّر تحميل النسبة المحفوظة') && !claim.includes('✓') && rate.ui.text().includes('الفواتير:') && !uncounted.ui.text().includes('الفواتير:') && uncounted.ui.text().includes('✓') && rate.ui.all((e) => e.type === 'input' && e.props.value === '5').length === 1 && rate.ui.text().includes('✓'),
        tax: taxBlind && tax.ui.all((e) => e.type === 'input' && e.props.value === '311111111100003').length === 1 && [money, spent].every((x) => x.ui.text().includes('تعذّر تحميل إعدادات الضريبة')),
    };
};
const NAMES = {
    mirror: '① نصوصُ الشاشة نصوصُ القاعدة (اثنتا عشرة رسالة)', offered: '① كلُّ رمزٍ تعرضه بطاقةٌ تملؤه القاعدةُ وله شرحُه', inText: '① وما في النصّ الأصليّ من رموزٍ معروضٌ في بطاقته', english: '① والإنجليزيّةُ بلا حرفٍ عربيّ',
    merge: '② المحفوظُ فوق الأصل حقلاً حقلاً', diff: '② يُحفظ الفرقُ وحده، وما لا تعرفه الشاشةُ يبقى، والفارغُ رجوع', tokens: '② والرمزُ الغريبُ يُعرف من أيّ خانة',
    edit: '③ كتابةٌ ثمّ حفظ: ما كُتب وحده فوق ما كان', back: '③ الرجوعُ إلى الأصل يمحو التغييرَ من المحفوظ', odd: '③ رمزٌ لا يُستبدل يُقال باسم رسالته ولا يُحفظ', locked: '③ وقاعدةٌ أقدم: النصوصُ للقراءة ويُقال متى تُعدَّل، ومن لا يملك شاشةَ التجّار يُعدّل كعادته', early: '③ لا تجربةَ على نصٍّ لم يُحفظ',
    trial: '③ والتجربةُ لرسالتها، وعلى قاعدةٍ أقدم تُقال بالعربيّة', number: '③ حقلُ الأيّام: لا يُوسَم ما لم يتغيّر، ويُحفظ ما تغيّر',
    blind: '④ ما تعذّرت قراءتُه لا يُعرض ولا يُحفظ فوقه، والإعادةُ تقرأ', part: '④ وتعذّرُ البريد يُقال في موضعه، ولا يُتّهم المرسلُ بأنه غيرُ مهيّأ', tax: '④ وشاشةُ الضريبة كذلك: الإعداداتُ والفواتيرُ والمشتريات',
    rate: '④ وبطاقةُ نسبة الطلبات لا تقول «محفوظة» عمّا لم تقرأه', raw: '③ والرفضُ يُقال بالعربيّة ويبقى ما كُتب',
};

(async () => {
    console.log('\nنصوصُ الرسائل التلقائيّة وشاشتُها');
    const now = await cases();
    for (const k of Object.keys(NAMES)) check(NAMES[k], now[k] === true);
    check('وكلُّ حالةٍ لها اسمُها', Object.keys(now).sort().join() === Object.keys(NAMES).sort().join());

    console.log('\n🔨 كسرات');
    const breakOf = makeBreakOf(check);
    const src = { [DATA]: read(DATA), [SCREEN]: read(SCREEN), [TAX]: read(TAX), [SERVICE]: read(SERVICE) };
    const on = (file, name, from, to, fell) => breakOf(name, src[file], from, to, (s) => cases({ [file]: s }), fell, Object.keys(NAMES).filter((k) => !fell.includes(k)));
    const defaults = bodyOf(migration, 'taki_msg_defaults');
    for (const run of [
        breakOf('كلمةٌ تغيّرت في القاعدة وحدها', defaults, 'بدأت فترتك المجانية', 'بدأت مدتك المجانية', (s) => cases({ SQL: s }), ['mirror'], Object.keys(NAMES).filter((k) => k !== 'mirror')),
        on(SCREEN, 'بطاقةٌ تعرض رمزاً لا يُملأ', "placeholders: ['{store}', '{next}'],", "placeholders: ['{store}', '{next}', '{city}'],", ['offered']),
        on(DATA, 'عنوانٌ إنجليزيٌّ بالعربيّة', '⏳ {what} ends soon', '⏳ {what} تنتهي قريباً', ['mirror', 'english']),
        on(DATA, 'النصُّ الفارغُ يُحفظ فتصل رسالةٌ بلا نصّ', 'if (now[field].trim() && now[field] !== base[field])', 'if (now[field] !== base[field])', ['diff']),
        on(DATA, 'ما لا تعرفه الشاشةُ يُمحى', 'if (!(key in MESSAGE_DEFAULTS)) out[key] = value;', 'if (false) out[key] = value;', ['diff', 'edit', 'back']),
        on(DATA, 'القناةُ تُستبدل كلَّها', 'channels: { ...base.channels, ...(own.channels ?? {}) }', 'channels: own.channels ?? base.channels', ['merge']),
        on(DATA, 'الرمزُ الغريبُ في الإنجليزيّة لا يُرى', "[...new Set(TEXTS.flatMap((field)", "[...new Set(TEXTS.slice(0, 2).flatMap((field)", ['tokens']),
        on(SCREEN, 'تُحفظ النصوصُ كلُّها (كما كان)', 'const next = changedOnly(settings, saved);', 'const next = settings as MessageOverrides;', ['edit', 'back', 'number']),
        on(SCREEN, 'رمزٌ غريبٌ يُحفظ', '        if (wrong) {', '        if (wrong && !saving && testing) {', ['odd']),
        on(SCREEN, 'تجربةٌ قبل الحفظ', 'if (dirty) { await customAlert', 'if (dirty && testing) { await customAlert', ['early']),
        on(SCREEN, 'رسالةُ القاعدة الإنجليزيّة تصل المدير', '/unknown event/i.test(error.message)', '/unknown_event/i.test(error.message)', ['trial']),
        on(SCREEN, 'حقلٌ لم يتغيّر يُوسَم', 'if (n !== cfg[meta.numberField!.field]) patch(', 'patch(', ['number']),
        on(SCREEN, 'تعذّرُ القراءة يُعرض أصلاً (كما كان)', 'if (!stored.ok) { setFailed(true); return; }', 'if (!stored.ok) { setSettings(MESSAGE_DEFAULTS); return; }', ['blind']),
        on(SCREEN, 'تعذّرُ حال المرسل «غيرُ مهيّأ» (كما كان)', "setEmailStatus(status.ok ? status.value ?? { configured: false, from: '' } : null);", "setEmailStatus(status.ok && status.value ? status.value : { configured: false, from: '' });", ['part']),
        on(SERVICE, 'رفضُ الحفظ بنصّ القاعدة (كما كان)', 'error: saveErrorMessage(error, true)', 'error: error.message', ['raw']),
        on(SCREEN, 'تعذّرُ التجربة بنصّ القاعدة (كما كان)', "'لم تُرسل التجربة. أعد المحاولة بعد قليل.'", 'error.message', ['raw']),
        on(TAX, 'الضريبةُ تُعرض أصلاً فوق ما لم يُقرأ (كما كان)', 'if (!s.ok || payErr || expErr) { setFailed(true); setLoading(false); return; }', 'if (!s.ok || payErr || expErr) { setLoading(false); return; }', ['tax']),
        on(SCREEN, 'القاعدةُ القديمة تُعدَّل نصوصُها (كما كانت)', "setLocked(mode.kind === 'old');", '', ['locked']),
        on(SCREEN, 'الحقولُ مقفلةٌ والحفظُ يمرّ', 'if (saving || locked) return;', 'if (saving) return;', ['locked']),
        on(SCREEN, 'الحفظُ مقفلٌ والحقولُ تُكتب فيُظنّ أنها حُفظت', '<fieldset disabled={locked}', '<fieldset disabled={false}', ['locked']),
        on(TAX, 'مشترياتٌ لم تُقرأ تُحسب صفراً', 'if (!s.ok || payErr || expErr)', 'if (!s.ok || payErr)', ['tax']),
        on(SERVICE, 'القارئُ يقول «لم يُحفظ» عن قراءةٍ تعذّرت', '            return { ok: false };\n        }\n        return { ok: true, value:', '            return { ok: true, value: null };\n        }\n        return { ok: true, value:', ['blind', 'part', 'tax', 'rate']),
        on(TAX, 'النسبةُ ١٥ «محفوظة» وهي لم تُقرأ (كما كان)', 'setFailed(!read.ok);', 'setFailed(false);', ['rate']),
        on(TAX, 'فواتيرُ لم تُعدّ تُعرض صفراً', 'if (!all.error && !taxed.error) setStats(', 'setStats(', ['rate']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} نصوصُ الرسائل: ${pass} نجح · ${fail} فشل`);
    process.exitCode = fail ? 1 : 0;
})();
