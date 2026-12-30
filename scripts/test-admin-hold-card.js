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
for (const rel of ['components/admin/BookingHoldsCard.tsx', 'utils/bookingHold.ts', 'utils/pickupWindow.ts', 'utils/arPlural.ts',
    'services/platformSettingWrite.ts']) {
    const src = fs.readFileSync(path.join(root, 'src', rel), 'utf8');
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
emit('services/supabaseClient.js', 'exports.supabase = { from: (t) => globalThis.__takiFrom(t) };');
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
let server;
const resetServer = (row = LIVE) => { server = { row: JSON.parse(JSON.stringify(row)), writes: [], reads: 0 }; };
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

function mount() {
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
            customConfirm: async (m) => { confirms.push(m); return true; },   // المديرُ يوافق على كلّ تحذير
        };
        try { idx = 0; effects = []; return Card({}); }
        finally { Object.assign(React, real); }
    };
    const inputs = () => findAll(render(), (e) => e.type === 'input');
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
        save: async () => {
            const btn = findAll(render(), (e) => e.props && typeof e.props.onClick === 'function'
                && /حفظ المهل/.test(JSON.stringify(e.props.children || '')))[0];
            if (!btn) throw new Error('لا زرَّ «حفظ المهل»');
            await btn.props.onClick();
        },
    };
}
async function attempt(label, typed, row = LIVE) {
    resetServer(row);
    const card = mount();
    await card.load();
    card.type(label, typed);
    await card.save();
    return { writes: server.writes, alerts: card.alerts, confirms: card.confirms, card };
}
const L = { minHold: 'أقلّ ما يختاره التاجر', pickup: 'استلام من المتجر', delivery: 'توصيل إلى العنوان',
    safety: 'شبكة أمان الطلب المنطلق', maxPickup: 'أقصى مهلة الاستلام', maxHold: 'أقصى مهلة التوصيل', selfClose: 'قبل الختم بلا كود' };
const HOUR_FIELDS = [['minHold', 'min_hold_hours'], ['pickup', 'pickup_hours'], ['delivery', 'delivery_hours'],
    ['safety', 'in_progress_hours'], ['maxPickup', 'max_pickup_hours'], ['maxHold', 'max_hold_hours']];
const STEP_MSG = (label) => `⚠️ «${label}» تُضبط ${hold.holdStepReason(true)}`;

(async () => {
    // ⑤ الحقلُ نفسُه كما يُرسم بعد التحميل
    resetServer();
    const c0 = mount(); await c0.load();
    const ins = c0.inputs();
    check('البطاقةُ ترسم الحقولَ السبعة بقيم الخادم بعد التحميل',
        ins.length === 7 && ins.map((e) => e.props.value).join(',') === '1,2,6,72,744,72,10',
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
    for (const [label, typed, field] of [[L.pickup, '0.5', 'h'], [L.safety, '9000', 'h'], [L.selfClose, '121', 'min']]) {
        const r = await attempt(label, typed);
        const range = field === 'h' ? hold.holdRangeLabel(1, 8760, true)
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
    for (const [typed, want] of [['1.25', 1.25], ['1,75', 1.75], ['٢٫٥', 2.5], ['8759.75', 8759.75], ['3.0', 3], ['4.', 4]]) {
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
    const hintShown = shown.some((s) => s.includes('تأكيد التاجر لاستلام الطلب'));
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
        check('⑨ والأرضيّةُ فوق أحد السقفين تُمنع', floor.writes.length === 0 && /أطولُ من أقصاه \(72 ساعة\)/.test(floor.alerts.at(-1) || ''), floor.alerts.join(' | '));
        resetServer(); const c = mount(); await c.load();
        check('⑨ و«744» يُقرأ معها 31 يوماً', c.text().includes(' = 31 يوماً'), '');
        const { max_pickup_hours: _gone, ...before } = LIVE; resetServer(before); const o = mount(); await o.load(); const n = o.inputs().length; o.type(L.pickup, '3'); await o.save();
        check('⑨ وقبل هجرة الخادم لا حقلَ له ولا يُكتب، والسقفُ الواحدُ للمهلتين', n === 6 && server.writes.length === 1 && !('max_pickup_hours' in server.writes[0].value) && (o.alerts.at(-1) || '').includes(`الاستلام ${hold.holdRangeLabel(1, 72, true)}`), `${n} ${JSON.stringify(server.writes)} ${o.alerts.at(-1)}`);
    }
})().catch((err) => check('التفاعلُ اكتمل بلا استثناء', false, String(err && err.stack || err)))
    .finally(() => {
        finished = true;
        if (fail) { console.log(`\n❌ ${pass} ناجح · ${fail} فاشل\n`); process.exit(1); }
        console.log(`\n✅ ${pass}/${pass} — بطاقةُ المدير تحفظ الكسرَ كما كُتب، وترفض ما لا يُقرأ برسالة، ولا تمسّ ما لم يُكتب\n`);
    });
