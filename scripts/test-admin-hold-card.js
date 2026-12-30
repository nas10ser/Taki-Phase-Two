#!/usr/bin/env node
/**
 * مرآةُ بطاقة «⏳ مهلة الحجز» في لوحة المدير — **تصييرٌ وتفاعلٌ حقيقيّان** (v17.26)
 * ═══════════════════════════════════════════════════════════════════════════
 * العيبُ (مقيسٌ في v17.25): الحقلُ كان `type="number"`، والمتصفّحُ يُرشّح ما يُكتب
 * **قبل** أن يصل الكود — الفاصلةُ تسقط فـ«1,5» تُحفظ **١٥ ساعة**، و«١٫٥» لا تدخل
 * أصلاً. فالعلاجُ نوعُ الحقل (نصٌّ بلوحة أرقام) وقارئُ بطاقة التاجر الصارم
 * (`parseHoldHours`)، والمدى والخطوةُ تحقّقٌ صريحٌ بعد القراءة.
 *
 * ما يحرسه هذا الملفّ — بما يصل «الخادم» فعلاً لا بقراءة الكود:
 *   ① الكسرُ يُحفظ كما كُتب: «1,5» و«1٫5» و«١٫٥» و«1.5» و«1،5» ⇒ ١٫٥ (لا ١٥ ولا ١).
 *   ② وما لا يُقرأ يُرفض برسالةٍ تقول السبب **بوحدة الحقل** ولا يُكتب شيء: فارغ ·
 *      «8,760» (آلافٌ أم كسر؟) · «2-3» · «1e2» — والدقائقُ لا تُنصح بكتابة الكسر.
 *   ③ والحدودُ تبقى: ما دون الأرضيّة أو فوق السقف يُرفض برسالة المدى (مجرورةً بعد «بين»).
 *   ④ والخطوةُ تُفرض **على الحقول الخمسة**: أرباعُ الساعة تُقبل (.25 · .5 · .75)،
 *      وصيغةُ الدقائق («1.30» قصدُها ساعةٌ ونصف) تُرفض برسالتها — والقسمةُ تامّة: ما
 *      يقارب الربعَ («1.2500000001») يُرفض لا يُكتب غيرَ مقرَّب. ودقائقُ الختم أعدادٌ صحيحة.
 *   ⑤ والحقلُ نصّيٌّ بلوحة أرقامٍ بوحدته (`decimal` للساعات · `numeric` للدقائق)، بلا
 *      سماتِ `number` (`min`/`max`/`step`).
 *   ⑥ ومفاتيحُ الصفّ التي لا تعرضها البطاقةُ تبقى بعد الحفظ (الحفظُ يستبدل الكائن).
 *   ⑦ والتلميحُ بلا نجمتَي Markdown حرفيّتين (كانت «**تأكيد التاجر**» تُرسم كما هي).
 *   ⑧ (المراجعة) **ما لم يُمسّ يُكتب كما قُرئ**: محفوظٌ خارج الأرباع أو خارج مدى البطاقة
 *      لا يقفل حفظَ حقلٍ آخر، ولا يُستبدل بالافتراض فيُكتب فوقه، ويُقال تحت حقله لماذا ·
 *      وما كُتب يُفحص ولو كان المحفوظُ شاذّاً · وبعد الحفظ يُقاس «لم يُمسّ» على المكتوب.
 *
 * 🪤 **والمتصفّحُ يُحاكى بما قِيس لا بما يُظنّ**: حين تكون سمةُ الحقل `number` يمرّ
 *    ما كُتب بمرشّح Chromium 158 المقيس في v17.25 (يسقط كلُّ محرفٍ خارج
 *    `0-9 . e E + -`، وما لا يصير رقماً صالحاً يصير فراغاً). فإعادةُ الحقل إلى
 *    `number` تُسقط ① **سلوكيّاً** («1,5» ⇒ ١٥) لا بفحصٍ نصّيٍّ وحده.
 * 🪤 والخادمُ أمينٌ للسلك: القراءةُ والكتابةُ تعبران `JSON` كما تعبران الشبكة،
 *    والكتابةُ تمرّ بالكاتب الحقيقيّ (`writePlatformSetting`) لا بنسخةٍ منه.
 * 🪤 ولماذا `transpileModule` لا `tsc`: البطاقة تستورد `AppContext`، و`tsc` يتبع
 *    الاستيرادَ فيُترجم التطبيقَ كلَّه. المُستبدَلُ ثلاثةٌ صغيرة: سياقُ التطبيق ·
 *    عميلُ القاعدة · وطقمُ اللوحة (عرضٌ محض، لا منطقَ فيه يُختبر هنا).
 * 🪤 وحارسُ الاكتمال: وعدٌ لا يُحسم يُفرغ حلقةَ الأحداث فيخرج Node بصفرٍ بلا ملخّص.
 * 🪤 والمخرَجُ المؤقّت يُمسح عند **كلّ** خروج (`process.on('exit')`): خروجُ المهلة أو
 *    حارسِ الاكتمال لا يمرّ بـ`finally`، فبقي مجلّدٌ يتيمٌ في `node_modules` (وُجد).
 * 🪤 وكُسر قبل اعتماده (التفصيلُ في `progress.md`): الحقلُ `number` ⇒ ① و⑤ ·
 *    `parseFloat` القديم ⇒ ① و② · بلا فحص الخطوة ⇒ ④ · خطوةُ ساعةٍ كاملة ⇒ ① و④ ·
 *    وفي المراجعة: بلا تمريرِ ما لم يُمسّ ⇒ ⑧ · استبدالُ الشاذّ بالافتراض ⇒ ⑧ · بلا
 *    تحديثِ المحفوظ بعد الحفظ ⇒ ⑧ · تسامحُ ‎1e-9‎ ⇒ ④ · رسالةٌ واحدةٌ للوحدتين ⇒ ② ·
 *    لوحةُ `decimal` للدقائق ⇒ ⑤ · بلا «،» ⇒ ① · بلا سطر المحفوظ ⇒ ⑧ · «بين» مرفوعةً ⇒ ⑧.
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

console.log('\nمرآةُ بطاقة مهلة الحجز في لوحة المدير (تصييرٌ حقيقيّ)');
let finished = false;
process.on('beforeExit', () => {
    if (!finished) { console.log('  ✗ الاختبارُ لم يكتمل — وعدٌ لم يُحسم فخرج Node قبل الملخّص'); process.exit(1); }
});
setTimeout(() => { console.log('  ✗ الاختبارُ تجاوز مهلتَه (٦٠ ثانية)'); process.exit(1); }, 60_000).unref();

let ts;
try { ts = require(path.join(root, 'node_modules', 'typescript')); }
catch (e) { console.log('  ✗ لا مترجم TypeScript — ' + e.message); process.exit(1); }

// المخرَجُ داخل المشروع: المكوّنُ ينادي `require('react')` وحلُّ الوحدات يصعد من موضعه.
const out = fs.mkdtempSync(path.join(root, 'node_modules', '.cache-taki-adminhold-'));
// 🪤 يُمسح عند كلّ خروج (السببُ في الترويسة) — `rmSync` متزامنٌ فيعمل داخل `exit`.
process.on('exit', () => { try { fs.rmSync(out, { recursive: true, force: true }); } catch { /* مخزنٌ مؤقّت */ } });
const emit = (rel, js) => {
    const p = path.join(out, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, js);
};
// `TAKI_BREAK` ([ملفّ، من، إلى]) كسرةٌ يطلبها آخرُ هذا الملفّ من نفسه: المشاهدُ نفسُها على كودٍ مكسور.
const BREAK = process.env.TAKI_BREAK ? JSON.parse(process.env.TAKI_BREAK) : null;
for (const rel of ['components/admin/BookingHoldsCard.tsx', 'components/admin/HoldSpanField.tsx', 'utils/bookingHold.ts', 'utils/pickupWindow.ts',
    'utils/holdSpan.ts', 'utils/arPlural.ts', 'services/platformSettingWrite.ts']) {
    let src = fs.readFileSync(path.join(root, 'src', rel), 'utf8');
    if (BREAK && BREAK[0] === rel) {
        if (src.split(BREAK[1]).length !== 2) { console.log(`  ✗ مرساةُ الكسرة ليست واحدة: ${BREAK[1].slice(0, 60)}`); process.exit(3); }
        src = src.replace(BREAK[1], () => BREAK[2]);
    }
    const r = ts.transpileModule(src, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019,
            jsx: ts.JsxEmit.React, esModuleInterop: true,
        },
        fileName: rel,
    });
    emit(rel.replace(/\.tsx?$/, '.js'), r.outputText);
}
emit('context/AppContext.js', 'exports.useApp = () => globalThis.__takiAdminHoldApp;');
emit('services/supabaseClient.js', 'exports.supabase = { from: (t) => globalThis.__takiFrom(t), rpc: async (f) => globalThis.__takiRpc(f) };');
emit('utils/lazyBoundary.js', 'exports.lazyBoundary = () => "calendar";');
// طقمُ اللوحة عرضٌ محض: يُصيِّر أبناءه كما هم (والتفاعلُ أدناه لا يُشغّله أصلاً).
emit('components/admin/ui/index.js', `
const React = require('react');
exports.AdmSection = (p) => React.createElement('section', null, p.title, p.desc, p.children);
exports.AdmSkeleton = () => React.createElement('div', null, '…');
exports.AdmError = (p) => React.createElement('div', null, p.message);
exports.AdmButton = (p) => React.createElement('button', { onClick: p.onClick, disabled: p.disabled }, p.children);
`);

const React = require(path.join(root, 'node_modules', 'react'));
const Card = require(path.join(out, 'components', 'admin', 'BookingHoldsCard.js')).default;
const hold = require(path.join(out, 'utils', 'bookingHold.js'));

// ── الخادمُ الوهميّ: صفُّ `booking_holds` كما على جدّة (قِيس ١٨ ديسمبر ٢٠٢٦)، وكلُّ
//    ما يعبر بينه وبين البطاقة يعبر `JSON` — كما يعبر الشبكة. ──────────────────────
const LIVE = { pickup_hours: 2, delivery_hours: 6, max_hold_hours: 72, max_pickup_hours: 744, min_hold_hours: 1,
    in_progress_hours: 72, self_close_minutes: 10 };
const LIMIT = 876000;   // `taki_hold_limit()`: مئةُ سنة
let server;
/** `limit: null` = خادمٌ لم تصله هجرةُ v17.58: لا دالّةَ فيه. */
const resetServer = (row = LIVE, limit = LIMIT) => { server = { row: JSON.parse(JSON.stringify(row)), limit, writes: [], reads: 0 }; };
globalThis.__takiRpc = (f) => (f !== 'taki_hold_limit' ? { data: null, error: { code: 'X', message: f } }
    : server.broken ? { data: null, error: { code: '', message: 'انقطع الاتّصال' } }
        : server.limit === null ? { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } } : { data: server.limit, error: null });
globalThis.__takiFrom = (table) => {
    if (table !== 'platform_settings') throw new Error(`جدولٌ غيرُ متوقَّع: ${table}`);
    return {
        select: (cols) => ({
            eq: (col, val) => ({
                maybeSingle: async () => {
                    server.reads++;
                    if (cols !== 'value' || col !== 'key' || val !== 'booking_holds') {
                        return { data: null, error: { message: `قراءةٌ غيرُ متوقَّعة: ${cols} ${col}=${val}` } };
                    }
                    return { data: JSON.parse(JSON.stringify({ value: server.row })), error: null };
                },
            }),
        }),
        upsert: (row) => ({
            select: async (cols) => {
                const wire = JSON.parse(JSON.stringify(row));
                server.writes.push(wire);
                server.row = wire.value;
                return { data: cols === 'key' ? [{ key: wire.key }] : [], error: null };
            },
        }),
    };
};

// ── المتصفّح كما قِيس (v17.25، Chromium 158): حقلُ `number` يُسقط كلَّ محرفٍ خارج
//    مجموعته أثناء الكتابة، وما لا يصير رقماً صالحاً تصير قيمتُه فراغاً. ────────────
const browserValue = (inputProps, typed) => {
    if (inputProps.type !== 'number') return typed;
    const kept = typed.replace(/[^0-9.eE+-]/g, '');
    return /^[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(kept) ? kept : '';
};

// ── خطّافاتٌ مصغّرة على دالّة المكوّن نفسِها (لا DOM هنا) — نمطُ test-hold-card-render ──
const kids = (e) => { const c = e && e.props && e.props.children; return c == null ? [] : Array.isArray(c) ? c.flat(Infinity) : [c]; };
const findAll = (e, pred, acc = []) => {
    if (!e || typeof e !== 'object') return acc;
    if (Array.isArray(e)) { e.forEach((x) => findAll(x, pred, acc)); return acc; }
    if (pred(e)) acc.push(e);
    for (const k of kids(e)) findAll(k, pred, acc);
    return acc;
};
// كلُّ نصٍّ تحت عنصرٍ كما يُرسم (العناوينُ والتلميحاتُ وسطورُ المحفوظ ونصُّ الزرّ)
const textsOf = (e) => {
    const all = [];
    const collect = (x) => {
        if (x == null || typeof x === 'boolean') return;
        if (typeof x === 'string' || typeof x === 'number') { all.push(String(x)); return; }
        if (Array.isArray(x)) { x.forEach(collect); return; }
        kids(x).forEach(collect);
    };
    collect(e);
    return all;
};
const tick = () => new Promise((r) => setTimeout(r, 0));
const NOTE = '⚠️ المحفوظُ الآن';

/** الخانةُ مكوّنٌ بلا حالة: تُرسم في موضعها، ومفتاحُها يبقى عليها. */
const unfold = (e) => {
    if (Array.isArray(e)) return e.map(unfold);
    if (!e || typeof e !== 'object') return e;
    if (typeof e.type === 'function' && e.type.name === 'HoldSpanField') return { ...unfold(e.type(e.props)), key: e.key };
    return e.props && e.props.children !== undefined ? { ...e, props: { ...e.props, children: unfold(e.props.children) } } : e;
};
function mount(agree = () => true) {
    const states = []; let idx = 0; let effects = [];
    const alerts = [], confirms = [];
    const shim = {
        useState: (init) => {
            const k = idx++;
            if (!(k in states)) states[k] = typeof init === 'function' ? init() : init;
            return [states[k], (v) => { states[k] = typeof v === 'function' ? v(states[k]) : v; }];
        },
        useCallback: (fn) => fn,
        useEffect: (fn) => { effects.push(fn); },
    };
    const render = () => {
        const real = { useState: React.useState, useEffect: React.useEffect, useCallback: React.useCallback };
        Object.assign(React, shim);
        globalThis.__takiAdminHoldApp = {
            customAlert: async (m) => { alerts.push(m); },
            customConfirm: async (m) => { confirms.push(m); return agree(m); },
            platformSettings: { deliveryEnabled: server.delivery !== false },
        };
        try { idx = 0; effects = []; return unfold(Card({})); }
        finally { Object.assign(React, real); }
    };
    const inputs = () => findAll(render(), (e) => e.type === 'input' && e.props.type === 'text');
    const field = (key) => findAll(render(), (e) => e.key === key)[0];
    return {
        alerts, confirms,
        texts: () => textsOf(render()),
        load: async () => { render(); for (const fn of effects) fn(); await tick(); await tick(); },
        inputs,
        value: (label) => { const i = inputs().find((e) => e.props['aria-label'] === label); return i ? i.props.value : null; },
        // سطرُ «المحفوظُ الآن…» داخل صندوق الحقل نفسِه (العنصرُ مفتاحُه مفتاحُ الحقل)
        note: (key) => { const f = field(key); return f ? (textsOf(f).find((s) => s.startsWith(NOTE)) || null) : 'لا حقل'; },
        type: (label, typed) => {
            const inp = inputs().find((e) => e.props['aria-label'] === label);
            if (!inp) throw new Error(`لا حقلَ باسم «${label}»`);
            inp.props.onChange({ target: { value: browserValue(inp.props, typed) } });
        },
        text: () => JSON.stringify(render()),
        /** الوحداتُ المعروضةُ لخانة، والمضغوطُ منها. */
        units: (label) => findAll(render(), (e) => e.props && e.props['aria-label'] === `وحدة «${label}»`).flatMap(kids).map((b) => [textsOf(b).join(''), !!b.props['aria-pressed'], b.props.onClick]),
        unit(label, name) { const u = this.units(label).find(([n]) => n === name); if (!u) throw new Error(`لا وحدةَ «${name}» في «${label}»`); u[2](); },
        says: (key) => textsOf(field(key)),
        /** ما يسمعه قارئُ الشاشة عن زرّ التاريخ. */
        dateName: (label) => findAll(render(), (e) => e.type === 'button' && String(e.props['aria-label']).startsWith(`تاريخ «${label}»`))[0].props['aria-label'],
        /** اختيارُ يومٍ من التقويم، ثمّ الوقت. */
        day(label, date, time) {
            this.unit(label, 'تاريخ');
            findAll(render(), (e) => e.type === 'button' && String(e.props['aria-label']).startsWith(`تاريخ «${label}»`))[0].props.onClick();
            const cal = findAll(render(), (e) => e.type === 'calendar')[0];
            if (!cal) throw new Error('لم يُفتح التقويم');
            cal.props.onSelect({ gregorian: date }); cal.props.onClose();
            if (time) findAll(render(), (e) => e.type === 'input' && e.props.type === 'time' && e.props['aria-label'] === `وقت «${label}»`)[0].props.onChange({ target: { value: time } });
            return cal.props;
        },
        time: (label, value) => findAll(render(), (e) => e.type === 'input' && e.props.type === 'time' && e.props['aria-label'] === `وقت «${label}»`)[0].props.onChange({ target: { value } }),
        save: async () => {
            const btn = findAll(render(), (e) => e.props && typeof e.props.onClick === 'function'
                && /حفظ المهل/.test(JSON.stringify(e.props.children || '')))[0];
            if (!btn) throw new Error('لا زرَّ «حفظ المهل»');
            await btn.props.onClick();
        },
    };
}
/** يكتب `typed` في الخانة بوحدة `unit` ويحفظ. */
async function attempt(label, typed, row = LIVE, { unit = 'ساعة', limit = LIMIT, agree, delivery = true } = {}) {
    resetServer(row, limit); server.delivery = delivery;
    const card = mount(agree);
    await card.load();
    if (label !== L.selfClose) card.unit(label, unit);
    card.type(label, typed);
    await card.save();
    return { writes: server.writes, alerts: card.alerts, confirms: card.confirms, card };
}
const L = { minHold: 'أقلّ ما يختاره التاجر', pickup: 'استلام من المتجر', delivery: 'توصيل إلى العنوان',
    safety: 'شبكة أمان الطلب المنطلق', maxPickup: 'أقصى مهلة الاستلام', maxHold: 'أقصى مهلة التوصيل', selfClose: 'قبل الختم بلا كود' };
const HOUR_FIELDS = [['minHold', 'min_hold_hours'], ['pickup', 'pickup_hours'], ['delivery', 'delivery_hours'],
    ['safety', 'in_progress_hours'], ['maxPickup', 'max_pickup_hours'], ['maxHold', 'max_hold_hours']];
const STEP_MSG = (label) => `⚠️ «${label}» تُضبط ${hold.holdStepReason(true)}`;

/** كسراتٌ مقصودة: كلُّ واحدةٍ تُعيد هذا الملفَّ على كودٍ مكسور، ويجب أن يسقط المشهدُ المسمّى — وتنجح بقيّةُ الأقسام. */
const CARD = 'components/admin/BookingHoldsCard.tsx', FIELD = 'components/admin/HoldSpanField.tsx', SPAN = 'utils/holdSpan.ts';
const BREAKS = [
    ['اليومُ يُحسب ساعة', SPAN, 'day: 24', 'day: 1', '⑩ «3 يوم»'],
    ['السقفُ يعود سنةً مكتوبة', CARD, 'limit = server?.limit || YEAR_LIMIT', 'limit = YEAR_LIMIT', '⑩ «100 سنة»'],
    ['الوحدةُ تبدّل الرقم', FIELD, "if (d.unit !== 'date') return unit === 'date' ? { unit, of: d.unit as SpanUnit } : { unit };", "if (d.unit !== 'date') return { unit, text: '1' };", '⑩ والرقمُ يبقى'],
    ['تاريخٌ لما سيُرفض', FIELD, "d.unit !== 'min' && valid && typeof count", "d.unit !== 'min' && typeof count", '⑩ وما سيُرفض'],
    ['لا سؤالَ عن المدّة الطويلة', CARD, 'if (changed(k) && reach(k) > LONG_DEFAULT', 'if (false && changed(k) && reach(k) > LONG_DEFAULT', '⑪ شهران'],
    ['ومن لم يوافق كُتب له', CARD, 'وكميته خارج البيع طوال ذلك.\\nولو قصّرت المهلة لاحقاً بقيت تلك الطلبات على موعدها.\\n\\nهل تريد الحفظ؟`))) return;', 'وكميته خارج البيع طوال ذلك.\\nولو قصّرت المهلة لاحقاً بقيت تلك الطلبات على موعدها.\\n\\nهل تريد الحفظ؟`))) void 0;', '⑪ ومن لم يوافق'],
    ['التوصيلُ يُسأل عنه مطفأً', CARD, "deliveryOn && changed('delivery', 'maxHold')]", "changed('delivery', 'maxHold')]", '⑫ والتوصيلُ'],
    ['وشبكةُ الأمان على الخادم الجديد', CARD, 'if (deliveryOn && !knowsDates &&', 'if (deliveryOn &&', '⑫ وشبكةُ الأمان'],
    ['الموعدُ لا يُكتب', CARD, 'if (until && knowsDates) raw[until] = want[f.key].until;', '', '⑬ والموعدُ'],
    ['يومُ السقف بلا نهايته', CARD, "f.dates === 'day' ? { ...part, time: DAY_END } : part", "f.dates === 'day' ? { ...part, time: '00:00' } : part", '⑬ وسقفُ التاجر'],
    ['موعدٌ دون الأرضيّة يُقبل', CARD, 'if (at < now + want.minHold.n * HOUR_MS)', 'if (at < 0)', '⑬ وبلا تاريخ'],
    ['موعدٌ لا يسري يُعرض', CARD, 'until >= Date.now() + saved.minHold.n * HOUR_MS', 'until >= Date.now()', '⑬ وموعدٌ بقي'],
    ['ومسحُ الوقت يُخفي اليوم', FIELD, 'day = d.unit === \'date\' ? riyadhMoment(d.date, DAY_END) : null', 'day = at', '⑬ واليومُ المختار'],
    ['التاريخُ على خادمٍ لا يعرفه', CARD, 'dates={knowsDates ? f.dates : null}', 'dates={f.dates}', '⑭ قبل الهجرة'],
    ['السؤالُ يسمّي صفّاً غيرَ مرسوم', CARD, "${twoTops ? `أقصى مهلة ${name}` : '«أقصى ما يختاره التاجر»'}", '${`أقصى مهلة ${name}`}', '⑭ وقبل سقف'],
    ['قراءةٌ تعذّرت تُعدّ خادماً قديماً', CARD, "if (top.error && top.error.code !== 'PGRST202') return", "if (top.error && top.error.code === 'X') return", '⑭ وقراءةٌ'],
    ['يُكتب فوق ما تغيّر', CARD, 'if (fresh.limit === was.limit && print(fresh.raw) === print(was.raw)) return fresh;', 'if (fresh.limit === was.limit) return fresh;', '⑮ صفٌّ'],
    ['وما تغيّر أثناء السؤال', CARD, 'const fresh = await unchanged(server);\n        if (!fresh) return;', 'const fresh = server;', '⑮ وحفظُ مديرٍ آخر'],
    ['وأرضيّةٌ فوق الافتراض بلا سؤال', CARD, "if (changed(k, 'minHold') && reach(k) < want.minHold.n &&", 'if (false &&', '⑯ أرضيّةٌ'],
    ['ويُسأل عمّن يساويها', CARD, 'reach(k) < want.minHold.n &&', 'reach(k) <= want.minHold.n &&', '⑯ وأرضيّةٌ'],
    ['ورقمُ التاريخ بلا وحدته', FIELD, "onChange(withUnit(d, id as SpanUnit | 'date'))", 'onChange({ unit: id })', '⑰ من'],
    ['واسمُ الزرّ بلا يومه', FIELD, "${day === null ? '' : `: ${dayLabel(day, true)}`}", '', '⑰ وقارئُ'],
    ['والترتيبُ يُعدّ تغيّراً', CARD, 'JSON.stringify(Object.keys(raw).sort().map((k) => [k, raw[k]]))', 'JSON.stringify(raw)', '⑮ وترتيبُ'],
];
async function breaks() {
    const { spawn } = require('child_process'), queue = [...BREAKS];
    await Promise.all([0, 1, 2, 3].map(async () => {
        for (let b = queue.shift(); b; b = queue.shift()) {
            const [name, file, from, to, scene] = b;
            const text = await new Promise((done) => {
                let all = ''; const p = spawn(process.execPath, [__filename], { env: { ...process.env, TAKI_BREAK: JSON.stringify([file, from, to]) } });
                p.stdout.on('data', (x) => { all += x; }); p.on('close', () => done(all));
            });
            const down = text.split('\n').filter((l) => l.startsWith('  ✗')).map((l) => l.slice(4));
            check(`كسرة «${name}» ⇒ يسقط «${scene}»`, down.some((l) => l.startsWith(scene)), down.length ? down.map((l) => l.slice(0, 60)).join(' | ') : text.slice(-200));
        }
    }));
}
(async () => {
    // ⑤ الحقلُ نفسُه كما يُرسم بعد التحميل
    resetServer();
    const c0 = mount(); await c0.load();
    const ins = c0.inputs();
    check('البطاقةُ ترسم الحقولَ السبعة بقيم الخادم بعد التحميل',
        ins.length === 7 && ins.map((e) => e.props.value).join(',') === '1,2,6,3,31,3,10'
            && [L.minHold, L.pickup, L.delivery, L.safety, L.maxPickup, L.maxHold].map((l) => c0.units(l).find((u) => u[1])[0]).join(',') === 'ساعة,ساعة,ساعة,يوم,يوم,يوم',
        `الحقول: ${ins.length} · القيم: ${ins.map((e) => e.props.value).join(',')}`);
    check('⑤ الحقلُ نصّيٌّ بلوحةٍ بوحدته (`decimal` للساعات · `numeric` للدقائق) — لا `number` ولا سماتُه',
        ins.every((e) => e.props.type === 'text'
            && e.props.inputMode === (e.props['aria-label'] === L.selfClose ? 'numeric' : 'decimal')
            && !('min' in e.props) && !('max' in e.props) && !('step' in e.props)),
        ins.map((e) => `${e.props['aria-label']}: type=${e.props.type} inputMode=${e.props.inputMode} step=${e.props.step}`).join(' · '));
    check('⑧ وصفُّ الإنتاج (كلُّه أرباعٌ داخل المدى) بلا سطر «المحفوظُ الآن…» تحت أيّ حقل',
        !c0.texts().some((s) => s.startsWith(NOTE)), c0.texts().filter((s) => s.startsWith(NOTE)).join(' | '));

    // ① الكسرُ يصل الخادمَ كما كُتب — بكلّ صيغة فاصلة وبالأرقام الهنديّة
    for (const typed of ['1,5', '1٫5', '١٫٥', '1.5', '١,٥', '1،5', '١،٥']) {
        const r = await attempt(L.pickup, typed);
        const got = r.writes.length ? r.writes[0].value.pickup_hours : '(لم يُكتب)';
        check(`① «${typed}» في «${L.pickup}» ⇒ ١٫٥ ساعة على الخادم`, r.writes.length === 1 && got === 1.5,
            `على الخادم: ${got} · التنبيهات: ${r.alerts.join(' | ')}`);
    }
    // والتنبيهُ بعد الحفظ يقول المحفوظَ بالكلمات (قِيس على أوّل صيغة)
    {
        const r = await attempt(L.pickup, '1,5');
        const ok = r.alerts.at(-1) || '';
        check('ورسالةُ «تم الحفظ» تقول المحفوظ: «استلام ١٫٥ ساعة» لا «١٥ ساعة»',
            ok.startsWith('✅ تم الحفظ') && ok.includes(`استلام ${hold.holdLabel(1.5, true)}`)
                && !ok.includes(hold.holdLabel(15, true)),
            `الرسالة: «${ok}»`);
        // ⑥ ومفاتيحُ لا تعرضها البطاقةُ تبقى، والقيمُ الأخرى كما كانت
        const keep = await attempt(L.delivery, '2.25', { ...LIVE, future_key: 'يبقى' });
        const v = keep.writes[0] && keep.writes[0].value;
        check('⑥ والحفظُ لا يمحو مفتاحاً لا تعرضه البطاقة، ولا يمسّ حقلاً لم يُكتب فيه',
            !!v && v.future_key === 'يبقى' && v.delivery_hours === 2.25 && v.pickup_hours === 2
                && v.self_close_minutes === 10 && v.in_progress_hours === 72,
            `المكتوب: ${JSON.stringify(v)}`);
    }

    // ② ما لا يُقرأ يُرفض برسالةٍ تقول السبب، ولا يُكتب شيء
    const UNREADABLE = ['', '   ', '8,760', '1,000', '8،760', '2-3', '1e2', 'abc', '1.5.2', '-1', '٣ ساعات'];
    for (const typed of UNREADABLE) {
        const r = await attempt(L.maxHold, typed);
        check(`② «${typed}» ⇒ رفضٌ برسالة «اكتب رقماً واضحاً» ولا كتابة`,
            r.writes.length === 0 && r.alerts[0] === `⚠️ «${L.maxHold}»: اكتب رقماً واضحاً — الكسرُ بنقطةٍ أو فاصلة، وبلا فاصلةٍ للآلاف.`,
            `كُتب: ${JSON.stringify(r.writes.map((w) => w.value.max_hold_hours))} · التنبيه: «${r.alerts[0]}»`);
    }
    // والدقائقُ لا تُنصح بكتابة الكسر: فحصُ الخطوة بعدها يرفضه (كانت رسالةً واحدةً للوحدتين)
    for (const typed of ['', 'x', '10 د', '١٠ دقائق']) {
        const r = await attempt(L.selfClose, typed);
        check(`② «${typed}» في الدقائق ⇒ «اكتب عدداً صحيحاً من الدقائق» بلا نصيحةِ كسر`,
            r.writes.length === 0 && r.alerts[0] === `⚠️ «${L.selfClose}»: اكتب عدداً صحيحاً من الدقائق.`,
            `كُتب: ${r.writes.length} · التنبيه: «${r.alerts[0]}»`);
    }

    // ③ الحدودُ تبقى، برسالة المدى (مصوغةً بمحرّك الجمع لا باليد، ومجرورةً بعد «بين»)
    for (const [label, typed, field] of [[L.pickup, '0.5', 'h'], [L.safety, '876001', 'h'], [L.selfClose, '121', 'min']]) {
        const r = await attempt(label, typed);
        const range = field === 'h' ? hold.holdRangeLabel(1, LIMIT, true)
            : `بين ${hold.minutesLabelGen(0, true)} و${hold.minutesLabelGen(120, true)}`;
        check(`③ «${typed}» في «${label}» ⇒ رفضُ المدى «${range}» ولا كتابة`,
            r.writes.length === 0 && r.alerts[0] === `⚠️ «${label}» يجب أن تكون ${range}.`,
            `كُتب: ${r.writes.length} · التنبيه: «${r.alerts[0]}»`);
    }

    // ④ الخطوة — على كلّ حقلٍ من الستّة: الربعُ يُكتب في مفتاحه، و«1.30» تُرفض برسالتها
    for (const [k, json] of HOUR_FIELDS) {
        const ok = await attempt(L[k], '1.25');
        const bad = await attempt(L[k], '1.30');
        check(`④ «${L[k]}»: «1.25» ⇒ ١٫٢٥ في \`${json}\` · «1.30» ⇒ رفضٌ برسالة الأرباع`,
            ok.writes.length === 1 && ok.writes[0].value[json] === 1.25
                && bad.writes.length === 0 && bad.alerts[0] === STEP_MSG(L[k]),
            `«1.25» ⇒ ${ok.writes.length ? ok.writes[0].value[json] : '(لم يُكتب)'} · «1.30» ⇒ «${bad.alerts[0]}»`);
    }
    for (const [typed, want] of [['1.25', 1.25], ['1,75', 1.75], ['٢٫٥', 2.5], ['8759.75', 8759.75], ['875999.75', 875999.75], ['3.0', 3], ['4.', 4]]) {
        const r = await attempt(L.safety, typed);
        const got = r.writes.length ? r.writes[0].value.in_progress_hours : '(لم يُكتب)';
        check(`④ «${typed}» ربعُ ساعةٍ أو مضاعفُه ⇒ يُقبل (${want})`, got === want, `على الخادم: ${got} · ${r.alerts.join(' | ')}`);
    }
    // «1.125» ثُمنٌ لا ربع · و«1.2500000001» تقارب الربعَ ولا تساويه (كان التسامحُ يكتبها كما هي)
    for (const typed of ['1.30', '1.15', '1,45', '2.1', '1.3333', '1.125', '1.2500000001']) {
        const r = await attempt(L.pickup, typed);
        check(`④ «${typed}» ليس ربعاً ⇒ رفضٌ برسالة الأرباع ولا كتابة`,
            r.writes.length === 0 && r.alerts[0] === STEP_MSG(L.pickup),
            `كُتب: ${JSON.stringify(r.writes.map((w) => w.value.pickup_hours))} · التنبيه: «${r.alerts[0]}»`);
    }
    {
        const ok0 = await attempt(L.selfClose, '0');
        const okA = await attempt(L.selfClose, '١٥');
        const bad = await attempt(L.selfClose, '1,5');
        const near = await attempt(L.selfClose, '10.0000000001');
        const want = `⚠️ «${L.selfClose}» عددٌ صحيحٌ من الدقائق، بلا كسر.`;
        check('④ ودقائقُ الختم أعدادٌ صحيحة: «٠» و«١٥» تُقبلان، و«1,5» و«10.0000000001» تُرفضان برسالتهما',
            ok0.writes[0]?.value.self_close_minutes === 0 && okA.writes[0]?.value.self_close_minutes === 15
                && bad.writes.length === 0 && bad.alerts[0] === want
                && near.writes.length === 0 && near.alerts[0] === want,
            `٠ ⇒ ${ok0.writes[0]?.value.self_close_minutes} · ١٥ ⇒ ${okA.writes[0]?.value.self_close_minutes} · 1,5 ⇒ «${bad.alerts[0]}» · 10.0000000001 ⇒ ${JSON.stringify(near.writes.map((w) => w.value.self_close_minutes))}`);
    }

    // والخطوةُ ربعٌ بعينه، ورسالتُها تقول «أرباع» (الرقمُ والنصُّ لا يفترقان)، والحقولُ الستّة مربوطةٌ بها
    const cardSrc = fs.readFileSync(path.join(root, 'src/components/admin/BookingHoldsCard.tsx'), 'utf8');
    check('والخطوةُ ربعُ ساعة، ورسالتُها تقول «أرباعها» و«ربعٌ أو نصفٌ أو ثلاثةُ أرباع»، والحقولُ الستّة مربوطةٌ بها',
        hold.HOLD_HOUR_STEP === 0.25 && /بالساعة وأرباعها/.test(hold.holdStepReason(true))
            && /ربعٌ أو نصفٌ أو ثلاثةُ أرباع/.test(hold.holdStepReason(true))
            && /quarter hours/.test(hold.holdStepReason(false))
            && (cardSrc.match(/step: HOLD_HOUR_STEP/g) || []).length === 6,
        `HOLD_HOUR_STEP = ${hold.HOLD_HOUR_STEP} · حقولُ الساعات المربوطة: ${(cardSrc.match(/step: HOLD_HOUR_STEP/g) || []).length}`);
    check('ولا رقمَ مدّةٍ في رسالة الخطوة (عربيّاً وإنجليزيّاً)',
        ![hold.holdStepReason(true), hold.holdStepReason(false)].some((t) => /[0-9٠-٩]/.test(t)));
    // والقسمةُ تامّة: كلُّ ربعٍ حتى السقف يُقبل بصيغتيه، وما بين الأرباع يُرفض (بلا تسامح)
    {
        let bad = 0, first = '';
        for (let k = 0; k <= 8760 * 4; k++) {
            const x = k / 4;
            for (const s of [String(x), x.toFixed(2)]) {
                const p = hold.parseHoldHours(s);
                if (p !== x || !hold.onHoldStep(p, hold.HOLD_HOUR_STEP)) { bad++; first = first || `«${s}» ⇒ ${p}`; }
            }
        }
        for (let k = 0; k <= 8760 * 100; k += 7) {   // مئويّاتٌ بخطوةٍ أوّليّة: كلُّ بقايا القسمة على ٢٥
            if (k % 25 === 0) continue;
            const p = hold.parseHoldHours((k / 100).toFixed(2));
            if (hold.onHoldStep(p, hold.HOLD_HOUR_STEP)) { bad++; first = first || `«${(k / 100).toFixed(2)}» قُبل`; }
        }
        check('④ والقسمةُ على الربع تامّة: ٣٥٬٠٤١ ربعاً تُقبل بصيغتيها، وكلُّ مئويٍّ ليس ربعاً يُرفض', bad === 0,
            `شذّ: ${bad} — أوّلُها ${first}`);
    }

    // ⑦ التلميحُ نصٌّ خامّ: لا نجمتَي Markdown فيما يُرسم بعد التحميل
    resetServer();
    const c7 = mount(); await c7.load();
    const shown = c7.texts();
    const hintShown = shown.some((s) => s.includes('تأكيد التاجر للطلب'));
    check('⑦ والتلميحُ يُرسم بلا نجمتَي Markdown حرفيّتين («تأكيد التاجر» نصّاً)',
        hintShown && !shown.some((s) => s.includes('**')),
        hintShown ? shown.filter((s) => s.includes('**')).join(' | ') : 'لم يُعثر على تلميح الختم في الشجرة');

    // ⑧ (المراجعة) ما لم يُمسّ يُكتب كما قُرئ — قيمٌ تقبلها القاعدةُ وتخالف قاعدةَ البطاقة
    //    (السقفُ الحيّ: أرضيّةٌ حتى ربع ساعة · ختمٌ حتى ١٤٤٠ دقيقة · وكلُّها `::numeric`).
    const ODD = [
        // [وصف, الصفّ, مفتاحُ الحقل الشاذّ, عمودُه, النصُّ المعروض, سببُ السطر]
        ['ربعٌ لم يُفرض قبل اليوم', { ...LIVE, pickup_hours: 1.3 }, 'pickup', 'pickup_hours', '1.3', 'ليس بالساعة وأرباعها'],
        ['دقائقُ بكسر', { ...LIVE, self_close_minutes: 2.5 }, 'selfClose', 'self_close_minutes', '2.5', 'ليس عدداً صحيحاً من الدقائق'],
        ['أرضيّةٌ تحت مدى البطاقة', { ...LIVE, min_hold_hours: 0.5 }, 'minHold', 'min_hold_hours', '0.5', 'خارج مدى هذا الحقل'],
        ['ختمٌ فوق مدى البطاقة', { ...LIVE, self_close_minutes: 180 }, 'selfClose', 'self_close_minutes', '180', 'خارج مدى هذا الحقل'],
        ['ختمٌ بأسٍّ عشريّ', { ...LIVE, self_close_minutes: 1e-7 }, 'selfClose', 'self_close_minutes', '1e-7', 'ليس عدداً صحيحاً من الدقائق'],
    ];
    for (const [what, row, key, json, shownText, why] of ODD) {
        resetServer(row);
        const c = mount(); await c.load();
        const v0 = c.value(L[key]);
        const note = c.note(key);
        const other = key === 'pickup' ? L.delivery : L.pickup;
        const otherJson = key === 'pickup' ? 'delivery_hours' : 'pickup_hours';
        c.type(other, '3'); await c.save();
        const w = server.writes[0] && server.writes[0].value;
        check(`⑧ ${what}: يُعرض «${shownText}» ومعه سببُه، وحفظُ «${other}» وحده يكتب الشاذَّ كما هو`,
            v0 === shownText && note === `⚠️ المحفوظُ الآن ${why}، ويبقى كما هو ما لم تكتب غيره.`
                && server.writes.length === 1 && w[json] === row[json] && w[otherJson] === 3
                && c.alerts.at(-1).startsWith('✅ تم الحفظ'),
            `المعروض: «${v0}» · السطر: «${note}» · كُتب: ${JSON.stringify(w)} · التنبيه: «${c.alerts[0]}»`);
    }
    // ⑧ ومخزّنٌ نصّاً («1.3» كسلسلة) يُقرأ ويمرّ رقماً — قرّاؤه الثلاثة يقرؤونه رقماً أصلاً
    {
        resetServer({ ...LIVE, pickup_hours: '1.3' });
        const c = mount(); await c.load();
        c.type(L.delivery, '3'); await c.save();
        const w = server.writes[0] && server.writes[0].value;
        check('⑧ ومحفوظٌ نصّاً («1.3») يُعرض ويمرّ كما هو (رقماً)', c.value(L.pickup) === '1.3' && w && w.pickup_hours === 1.3,
            `المعروض: «${c.value(L.pickup)}» · كُتب: ${JSON.stringify(w && w.pickup_hours)}`);
    }
    // ⑧ وما كُتب يُفحص ولو كان المحفوظُ شاذّاً: «1.30» فوق «1.3» المحفوظة تُرفض
    {
        const r = await attempt(L.pickup, '1.30', { ...LIVE, pickup_hours: 1.3 });
        check('⑧ وما كُتب يُفحص ولو كان المحفوظُ شاذّاً («1.30» فوق «1.3» ⇒ رفض)',
            r.writes.length === 0 && r.alerts[0] === STEP_MSG(L.pickup), `كُتب: ${r.writes.length} · «${r.alerts[0]}»`);
        // ويختفي السطرُ لحظةَ الكتابة في الحقل (القيمةُ لم تعد «المحفوظ»)
        // 🪤 والاختفاءُ يُقاس بعد الحضور: فحصُ «لا سطر» وحده مرّ والسطرُ لا يُرسم أصلاً (كسرةٌ أمسكته).
        resetServer({ ...LIVE, pickup_hours: 1.3 });
        const c = mount(); await c.load();
        const before = c.note('pickup');
        c.type(L.pickup, '1.5');
        check('⑧ والسطرُ يختفي حين يكتب المديرُ في الحقل (وكان ظاهراً قبلها)',
            before !== null && c.note('pickup') === null, `قبل: «${before}» · بعد: «${c.note('pickup')}»`);
    }
    // ⑧ وبعد الحفظ يُقاس «لم يُمسّ» على المكتوب: إعادةُ نصِّ القيمة القديمة بيده تُفحص
    {
        resetServer({ ...LIVE, pickup_hours: 1.3 });
        const c = mount(); await c.load();
        const noteBefore = c.note('pickup');
        c.type(L.pickup, '1.5'); await c.save();
        const first = server.writes.length;
        const noteAfter = c.note('pickup');
        c.type(L.pickup, '1.3'); await c.save();
        check('⑧ وبعد الحفظ: «1.3» المكتوبةُ بيده تُفحص فتُرفض (لا تمرّ «لم تُمسّ»)، والسطرُ زال',
            first === 1 && server.writes.length === 1 && server.row.pickup_hours === 1.5
                && c.alerts.at(-1) === STEP_MSG(L.pickup) && noteBefore !== null && noteAfter === null,
            `كتاباتٌ: ${server.writes.length} · على الخادم: ${server.row.pickup_hours} · السطرُ قبل الحفظ: «${noteBefore}» · وبعده: «${noteAfter}» · آخرُ تنبيه: «${c.alerts.at(-1)}»`);
    }
    // ⑧ والغائبُ وحده افتراض: صفٌّ بلا الأرضيّة يُعرض ١ ويُكتب ١ (ما يقرؤه كلُّ قارئٍ عند الغياب)
    {
        const noFloor = { ...LIVE };
        delete noFloor.min_hold_hours;
        resetServer(noFloor);
        const c = mount(); await c.load();
        const v0 = c.value(L.minHold);
        const note0 = c.note('minHold');
        c.type(L.pickup, '3'); await c.save();
        const w = server.writes[0] && server.writes[0].value;
        check('⑧ والمفتاحُ الغائبُ وحده يُعرض افتراضاً ويُكتب افتراضاً، بلا سطرٍ تحته',
            v0 === '1' && note0 === null && !!w && w.min_hold_hours === 1,
            `المعروض: «${v0}» · السطر: «${note0}» · كُتب: ${JSON.stringify(w && w.min_hold_hours)}`);
    }
    // ⑧ و«بين» تجرّ في رسالة الحفظ: أرضيّةُ ساعتين ⇒ «بين ساعتين» لا «بين ساعتان»
    {
        const r = await attempt(L.pickup, '3', { ...LIVE, min_hold_hours: 2 });
        const ok = r.alerts.at(-1) || '';
        check('⑧ ورسالةُ الحفظ تجرّ بعد «بين»: «اختيارُ التاجر بين ساعتين و…»',
            ok.includes(`واختيارُ التاجر: الاستلام ${hold.holdRangeLabel(2, 744, true)} · والتوصيل ${hold.holdRangeLabel(2, 72, true)}`) && ok.includes('بين ساعتين') && !ok.includes('بين ساعتان'),
            `الرسالة: «${ok}»`);
    }
    // ⑨ v17.57 — سقفان: الاستلامُ حتى شهر، والتوصيلُ سقفُه
    {
        const up = await attempt(L.maxPickup, '1000');
        check('⑨ سقفُ الاستلام يُكتب وحدَه ولا يمسّ سقفَ التوصيل، ولا يُسأل المديرُ شيئاً',
            up.writes[0]?.value.max_pickup_hours === 1000 && up.writes[0].value.max_hold_hours === 72 && !up.confirms.some((m) => /أقصى مهلة/.test(m)), JSON.stringify([up.writes, up.confirms]));
        const low = await attempt(L.pickup, '100');
        check('⑨ وافتراضُ استلامٍ فوق سقف التوصيل ودون سقف الاستلام ⇒ لا سؤالَ عن السقف',
            low.writes.length === 1 && !low.confirms.some((m) => /أقصى مهلة/.test(m)), low.confirms.join(' | '));
        const tight = await attempt(L.maxPickup, '1');
        check('⑨ وسقفُ استلامٍ دون افتراضه ⇒ سؤالٌ يسمّيه بصيغته', tight.confirms.some((m) => m.startsWith('⚠️ أقصى مهلة الاستلام (ساعة واحدة) أقصر من افتراضك (ساعتان).')), tight.confirms.join(' | '));
        const send = await attempt(L.maxHold, '3');
        check('⑨ وكذلك التوصيل', send.confirms.some((m) => m.startsWith('⚠️ أقصى مهلة التوصيل (3 ساعات) أقصر من افتراضك (6 ساعات).')), send.confirms.join(' | '));
        const floor = await attempt(L.minHold, '100');
        check('⑨ والأرضيّةُ فوق أحد السقفين تُمنع', floor.writes.length === 0 && /أطولُ من أقصاه \(3 أيام\)/.test(floor.alerts.at(-1) || ''), floor.alerts.join(' | '));
        resetServer(); const c = mount(); await c.load();
        check('⑨ و«31 يوماً» تُقرأ بتاريخ نهايتها', c.says('maxPickup').join('').includes('= 31 يوماً، من اليوم حتى '), c.says('maxPickup').join(' | '));
        const { max_pickup_hours: _gone, ...before } = LIVE; resetServer(before, null); const o = mount(); await o.load(); const n = o.inputs().length; o.type(L.pickup, '3'); await o.save();
        check('⑨ وقبل هجرة الخادم لا حقلَ له ولا يُكتب، والسقفُ الواحدُ للمهلتين', n === 6 && server.writes.length === 1 && !('max_pickup_hours' in server.writes[0].value) && (o.alerts.at(-1) || '').includes(`الاستلام ${hold.holdRangeLabel(1, 72, true)}`), `${n} ${JSON.stringify(server.writes)} ${o.alerts.at(-1)}`);
    }
    // ⑩ v17.58 — بلا سقف: كلُّ وحدةٍ تُكتب ساعاتٍ، ومئةُ سنةٍ تُقبل
    const HOUR = 3600000, win = require(path.join(out, 'utils', 'pickupWindow.js'));
    const at = (ms) => win.riyadhParts(ms), read = (o) => JSON.stringify(o);
    for (const [typed, unit, want] of [['3', 'يوم', 72], ['1', 'شهر', 720], ['2', 'شهر', 1440], ['1', 'سنة', 8760], ['100', 'سنة', 876000], ['1.5', 'يوم', 36], ['٢', 'شهر', 1440]]) {
        const r = await attempt(L.maxPickup, typed, LIVE, { unit });
        check(`⑩ «${typed} ${unit}» ⇒ ${want} ساعة على الخادم`, r.writes.length === 1 && r.writes[0].value.max_pickup_hours === want, read([r.writes, r.alerts]));
    }
    {
        const over = await attempt(L.maxPickup, '101', LIVE, { unit: 'سنة' }), part = await attempt(L.maxPickup, '1.3', LIVE, { unit: 'يوم' });
        check('⑩ وما فوق مئة سنةٍ يُرفض بمداه، و«1.3 يوم» بسببٍ يخصّ وحدتَه', !over.writes.length && /يجب أن تكون/.test(over.alerts[0]) && !part.writes.length && /اكتب العددَ كاملاً أو بنصف/.test(part.alerts[0]), read([over.alerts, part.alerts]));
        resetServer(); const c = mount(); await c.load(); c.unit(L.pickup, 'يوم'); c.type(L.pickup, '60');
        const until = win.dayLabel(Date.now() + 60 * 24 * HOUR, true);
        check('⑩ وتحت الخانة ما تعنيه وتاريخُ نهايتها', c.says('pickup').join('').includes(`= 60 يوماً، من اليوم حتى ${until}`), c.says('pickup').join(' | '));
        c.unit(L.pickup, 'شهر');
        check('⑩ والرقمُ يبقى حين تتبدّل الوحدة', c.value(L.pickup) === '60' && c.units(L.pickup).find((u) => u[1])[0] === 'شهر', '');
        c.type(L.pickup, '900000');
        check('⑩ وما سيُرفض لا يُقال له تاريخ', !c.says('pickup').join('').includes('من اليوم حتى'), c.says('pickup').join(' | '));
    }
    // ⑪ افتراضٌ أطولُ من شهر: سؤالٌ واحدٌ بتاريخه، والرفضُ لا يكتب شيئاً
    {
        const two = await attempt(L.pickup, '2', { ...LIVE, max_pickup_hours: 8760 }, { unit: 'شهر' }), asks = two.confirms.filter((m) => m.startsWith('كل طلب استلام يؤخذ الآن'));
        check('⑪ شهران: سؤالٌ واحدٌ يقول التاريخَ وأن ما يُحجز يبقى على موعده', two.writes.length === 1 && two.writes[0].value.pickup_hours === 1440 && two.confirms.length === 1 && asks.length === 1
            && asks[0].includes(win.dayLabel(Date.now() + 1440 * HOUR, true)) && asks[0].includes('بقيت تلك الطلبات على موعدها'), read(two.confirms));
        const no = await attempt(L.pickup, '2', { ...LIVE, max_pickup_hours: 8760 }, { unit: 'شهر', agree: () => false });
        const month = await attempt(L.pickup, '1', LIVE, { unit: 'شهر' });
        check('⑪ ومن لم يوافق لم يُكتب له شيء، والشهرُ بلا سؤال', !no.writes.length && !no.alerts.length && month.writes.length === 1 && !month.confirms.length, read([no.writes, no.alerts, month.confirms]));
        const high = await attempt(L.pickup, '2', LIVE, { unit: 'شهر' });
        check('⑪ وافتراضٌ فوق سقف التاجر يُسأل عنه بمدّته', high.confirms.some((m) => m.includes('أقصى مهلة الاستلام (31 يوماً) أقصر من افتراضك (60 يوماً)')), read(high.confirms));
    }
    // ⑫ أسئلةُ التوصيل حين يعمل التوصيل، وعمّا تغيّر وحده
    {
        const off = await attempt(L.maxHold, '3', LIVE, { delivery: false }), other = await attempt(L.maxPickup, '2', { ...LIVE, delivery_hours: 100 }, { unit: 'سنة' });
        check('⑫ والتوصيلُ مطفأٌ أو لم يُمسّ ⇒ لا يُسأل عنه', off.writes.length === 1 && !off.confirms.length && other.writes.length === 1 && !other.confirms.length, read([off.confirms, other.confirms]));
        const old = await attempt(L.safety, '5', LIVE, { limit: null }), now = await attempt(L.safety, '5', LIVE);
        check('⑫ وشبكةُ الأمان: ضيقُها يُسأل عنه على خادمٍ يعدّها من موعد الطلب، لا على ما يعدّها من انطلاق المندوب', old.confirms.length === 1 && /شبكة الأمان/.test(old.confirms[0]) && !now.confirms.length
            && now.card.text().includes('تُعدّ من انطلاق المندوب') && !old.card.text().includes('تُعدّ من انطلاق المندوب'), read([old.confirms, now.confirms]));
    }
    // ⑬ إلى وقتٍ يريده: تاريخٌ ووقتٌ للاستلام، ويومٌ لسقفه
    {
        resetServer(); let c = mount(); await c.load();
        const d = at(Date.now() + 90 * 24 * HOUR), cal = c.day(L.pickup, d.date, '16:30'), when = win.riyadhMoment(d.date, '16:30');
        check('⑬ التقويمُ يبدأ من اليوم وينتهي بما يقبله الخادم', cal.minDate === at(Date.now()).date && cal.maxDate === at(Date.now() + LIMIT * HOUR).date, read([cal.minDate, cal.maxDate]));
        const said = c.says('pickup').join('');
        await c.save();
        check('⑬ والموعدُ يُكتب لحظةً بتوقيت السعودية، والمدّةُ المعتادةُ تبقى معه', server.writes.length === 1 && server.writes[0].value.pickup_until === when && server.writes[0].value.pickup_hours === 2, read(server.writes));
        check('⑬ ويُقال تحت الخانة: حتى متى، وإلى ماذا تعود بعده', said.includes(`حتى ${win.momentLabel(when, true)}. وبعده تعود إلى ساعتين.`), said);
        c = mount(); await c.load();
        check('⑬ ويُفتح غداً على موعده', c.units(L.pickup).find((u) => u[1])[0] === 'تاريخ' && c.says('pickup').join('').includes(win.momentLabel(when, true)), c.says('pickup').join(' | '));
        c.unit(L.pickup, 'ساعة'); c.type(L.pickup, '4'); await c.save();
        check('⑬ والعودةُ إلى المدّة تمحو الموعد', server.row.pickup_until === null && server.row.pickup_hours === 4, read(server.row));
        c.day(L.maxPickup, d.date); await c.save();
        check('⑬ وسقفُ التاجر يومٌ ينتهي بنهايته', server.row.max_pickup_until === win.riyadhMoment(d.date, '23:59') && server.row.max_pickup_hours === 744, read(server.row));
        resetServer(); c = mount(); await c.load(); c.unit(L.pickup, 'تاريخ'); await c.save();
        const empty = c.alerts.at(-1), soon = at(Date.now() + 20 * 60000); c.day(L.pickup, soon.date, soon.time); await c.save();
        check('⑬ وبلا تاريخٍ أو بموعدٍ دون أرضيّتك ⇒ رفضٌ يقول السبب', !server.writes.length && /اختر التاريخ والوقت/.test(empty) && /اختر موعداً بعد ساعة واحدة من الآن على الأقل/.test(c.alerts.at(-1)), read(c.alerts));
        resetServer({ ...LIVE, pickup_until: Date.now() + 30 * 60000 }); c = mount(); await c.load();
        check('⑬ وموعدٌ بقي عليه أقلُّ من الأرضيّة لا يسري: تُعرض المدّة', c.value(L.pickup) === '2', c.says('pickup').join(' | '));
    }
    // ⑭ خادمٌ لم تصله الهجرة: سنةٌ لا أكثر، ولا تاريخ — ولا مفتاحَ جديدٌ يُكتب
    {
        resetServer(LIVE, null); const c = mount(); await c.load();
        const names = c.units(L.pickup).map((u) => u[0]).join(','); c.type(L.pickup, '3'); await c.save();
        const over = await attempt(L.maxPickup, '2', LIVE, { unit: 'سنة', limit: null });
        check('⑭ قبل الهجرة لا يُعرض «تاريخ» ولا يُكتب، وفوق السنة يُرفض', names === 'ساعة,يوم,شهر,سنة' && !('pickup_until' in server.row) && !over.writes.length && /يجب أن تكون/.test(over.alerts[0]), read([names, over.alerts]));
        const { max_pickup_hours: _gone, ...older } = LIVE, one = await attempt(L.pickup, '2', older, { unit: 'شهر', limit: null });
        check('⑭ وقبل سقف الاستلام يسمّي السؤالُ الصفَّ المرسوم', one.confirms.some((m) => m.startsWith('⚠️ «أقصى ما يختاره التاجر» (3 أيام) أقصر من افتراضك (60 يوماً)')) && one.writes.length === 1 && !('max_pickup_hours' in one.writes[0].value), read(one.confirms));
        resetServer(); server.broken = true; const b = mount(); await b.load();
        check('⑭ وقراءةٌ تعذّرت لا تُعرض معها حقول', b.inputs().length === 0 && b.text().includes('لم تصل المهل الحالية'), '');
    }
    {
        resetServer(); const c = mount(); await c.load(); const d = at(Date.now() + 90 * 24 * HOUR); c.day(L.pickup, d.date, '16:30'); c.time(L.pickup, ''); const said = c.says('pickup').join(' '); await c.save();
        check('⑬ واليومُ المختارُ يبقى مكتوباً ولو مُسح وقتُه', said.includes(win.dayLabel(win.riyadhMoment(d.date, '23:59'), true)) && !said.includes('اضغط لاختيار التاريخ') && !server.writes.length && /اختر التاريخ والوقت/.test(c.alerts.at(-1)), read([said, c.alerts]));
    }
    {
        // «أقلّ ما يختاره التاجر» فوق الافتراض: القاعدةُ تطبّق الأقلّ، فيُقال قبل الحفظ
        const asked = []; resetServer(); const c = mount((m) => { asked.push(m); return false; }); await c.load(); c.type(L.minHold, '1'); c.unit(L.minHold, 'يوم'); await c.save();
        check('⑯ أرضيّةٌ فوق الافتراض: يُقال ما سيسري، و«لا» لا تحفظ', !server.writes.length && asked.length === 1 && /مهلة الاستلام \(ساعتان\) أقصر من أقل ما يختاره التاجر \(24 ساعة\)/.test(asked[0]), read(asked));
        resetServer(); asked.length = 0; const d = mount((m) => { asked.push(m); return true; }); await d.load(); d.type(L.minHold, '2'); await d.save();
        check('⑯ وأرضيّةٌ تساوي الافتراض بلا سؤال', server.writes.length === 1 && !asked.length, read(asked));
    }
    {
        // ترك «تاريخ» إلى وحدة: المدّةُ التي خلفه بوحدتها، لا رقمُها وحدَه
        const until = Date.now() + 60 * 24 * HOUR, open = async (units, first) => { resetServer({ ...LIVE, max_pickup_hours: 744, max_pickup_until: until }); const c = mount(); await c.load(); if (first) c.type(L.pickup, first); units.forEach((u) => c.unit(first ? L.pickup : L.maxPickup, u)); return c.value(first ? L.pickup : L.maxPickup); };
        const got = [await open(['ساعة']), await open(['يوم']), await open(['شهر']), await open(['شهر', 'تاريخ', 'شهر'], '3')];
        check('⑰ من «تاريخ» إلى وحدة: 31 يوماً هي 744 ساعة، و«شهر» فارغٌ يُكتب، وما كتبه يعود', got.join() === '744,31,,3', read(got));
        resetServer(); const c = mount(); await c.load(); const name = () => c.dateName(L.pickup);
        c.unit(L.pickup, 'تاريخ'); const before = name(), d = at(Date.now() + 90 * 24 * HOUR); c.day(L.pickup, d.date, '16:30');
        check('⑰ وقارئُ الشاشة يسمع اليومَ المختار', before === `تاريخ «${L.pickup}»` && name() === `تاريخ «${L.pickup}»: ${win.dayLabel(win.riyadhMoment(d.date, '16:30'), true)}`, read([before, name()]));
    }
    // ⑮ تغيّر الصفُّ والبطاقةُ مفتوحة: لا يُكتب فوقه، ويُعرض كما صار
    {
        resetServer(); const c = mount(); await c.load(); c.type(L.pickup, '3');
        server.row = { ...server.row, max_pickup_hours: 2000 }; await c.save();
        check('⑮ صفٌّ تغيّر بعد الفتح لا يُكتب فوقه، ويُقال ويُعرض', !server.writes.length && /تغيّرت هذه المهل على الخادم/.test(c.alerts.at(-1)) && c.value(L.pickup) === '2' && server.row.max_pickup_hours === 2000, read([server.writes, c.alerts]));
        c.type(L.pickup, '3'); await c.save();
        check('⑮ ثمّ يُحفظ فوق الجديد', server.writes.length === 1 && server.row.pickup_hours === 3 && server.row.max_pickup_hours === 2000, read(server.row));
        resetServer({ self_close_minutes: 10, pickup_hours: 2, min_hold_hours: 1, max_pickup_hours: 744, delivery_hours: 6, max_hold_hours: 72, in_progress_hours: 72 }); const o = mount(); await o.load();
        server.row = { ...LIVE }; o.type(L.pickup, '3'); await o.save();
        check('⑮ وترتيبُ المفاتيح ليس تغيّراً', server.writes.length === 1, read(o.alerts));
    }
    {
        // «2 شهر» تسأل قبل الحفظ، ومديرٌ آخر يحفظ والنافذةُ مفتوحة
        resetServer(); let other = false; const c = mount(() => { if (!other) { other = true; server.row = { ...server.row, self_close_minutes: 25 }; } return true; }); await c.load();
        c.type(L.maxPickup, '1'); c.unit(L.maxPickup, 'سنة'); c.type(L.pickup, '2'); c.unit(L.pickup, 'شهر'); await c.save();
        check('⑮ وحفظُ مديرٍ آخر أثناء السؤال لا يُمحى', other && !server.writes.length && server.row.self_close_minutes === 25 && /تغيّرت هذه المهل على الخادم/.test(c.alerts.at(-1)), read([other, server.writes, c.alerts]));
    }
    if (!BREAK && !fail) await breaks();
})().catch((err) => check('التفاعلُ اكتمل بلا استثناء', false, String(err && err.stack || err)))
    .finally(() => {
        finished = true;
        if (fail) { console.log(`\n❌ ${pass} ناجح · ${fail} فاشل\n`); process.exit(1); }
        console.log(`\n✅ ${pass}/${pass} — بطاقةُ المدير تحفظ الكسرَ كما كُتب، وترفض ما لا يُقرأ برسالة، ولا تمسّ ما لم يُكتب\n`);
    });
