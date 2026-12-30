#!/usr/bin/env node
/**
 * نجمتا Markdown لا تصلان الشاشة — **تصييرٌ وتفاعلٌ حقيقيّان** (v17.27)
 * ═══════════════════════════════════════════════════════════════════════════
 * العيبُ (مقيسٌ في v17.26): نافذةُ التنبيه والتأكيد في التطبيق تعرض النصَّ **حرفياً**
 * (`{dialogConfig.message}` بـ`pre-line` في `AppContext.tsx`)، وكذلك كلُّ تلميحٍ وبطاقة —
 * فلا شيء في الواجهة يُحوّل `**نصّ**` إلى خطٍّ عريض. فكانت «**نعم**» و«**لم يخرج**»
 * و«**لم يُحفظ الموقع**» تُرسم بنجومها أمام التاجر والمدير (اثنتان وعشرون جملة).
 * وبطاقةُ سياسة التوثيق وحدها كانت تُخفيها بمُجرِّدٍ خاصّ (`replace(/\*\*‌/g, '')`)
 * على تلميحات الأوضاع — ونصُّ نوع «العمل الحرّ» في البطاقة نفسِها يمرّ بنجومه.
 *
 * ⇒ العلاجُ نزعُ العلامات من المصدر لا مُجرِّدٌ ثانٍ، والحارسُ البنيويُّ
 *   `check-no-markdown-bold.js` يمنع عودتها في أيّ نصّ. وهذا الملفُّ يقيس ما **يُعرض**:
 *   ① زرُّ «ردّ المبلغ للمشتري» (لوحة التاجر) بالعربيّة والإنجليزيّة: تُقرأ كلُّ رسالةٍ
 *      تصل نافذةَ التأكيد والتنبيه في ثلاثة مسارات (نتيجةٌ مجهولة · تسويةٌ متعثّرة ·
 *      انقطاعُ الشبكة) — بلا `**`. وسؤالُ «رجعت البضاعة؟» يُسمّي **زرَّي النافذة كما
 *      تُرسمهما** (`موافق`/`إلغاء` · `OK`/`Cancel` — يُقرآن من `AppContext.tsx` نفسِه)،
 *      لا «نعم/لا» اللتين لا وجودَ لهما على الشاشة.
 *   ② بطاقةُ «سياسة التوثيق» (لوحة المدير): تلميحاتُ الأوضاع الثلاثة ونصوصُ أنواع
 *      الوثيقة الثلاثة **تُرسم أوّلاً** (الحضورُ قبل الغياب) ثمّ تُفحص بلا `**`.
 *
 * 🪤 ولماذا `transpileModule`: البطاقتان تستوردان `AppContext`، والمترجمُ الكامل يتبع
 *    الاستيرادَ فيُترجم التطبيقَ كلَّه. المُستبدَلُ ما لا نصَّ فيه يُختبر هنا: سياقُ
 *    التطبيق · عميلُ القاعدة · الكاتبُ · المُسجِّل · طقمُ اللوحة (يرسم نصوصَ خصائصه كما هي).
 * 🪤 وحارسُ الاكتمال: وعدٌ لا يُحسم يُفرغ حلقةَ الأحداث فيخرج Node بصفرٍ بلا ملخّص.
 * 🪤 وكُسر قبل اعتماده (التفصيلُ في `progress.md`).
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

console.log('\nنجمتا Markdown لا تصلان الشاشة (تصييرٌ حقيقيّ)');
let finished = false;
process.on('beforeExit', () => {
    if (!finished) { console.log('  ✗ الاختبارُ لم يكتمل — وعدٌ لم يُحسم فخرج Node قبل الملخّص'); process.exit(1); }
});
setTimeout(() => { console.log('  ✗ الاختبارُ تجاوز مهلتَه (٦٠ ثانية)'); process.exit(1); }, 60_000).unref();

let ts;
try { ts = require(path.join(root, 'node_modules', 'typescript')); }
catch (e) { console.log('  ✗ لا مترجم TypeScript — ' + e.message); process.exit(1); }

// المخرَجُ داخل المشروع: المكوّنُ ينادي `require('react')` وحلُّ الوحدات يصعد من موضعه.
const out = fs.mkdtempSync(path.join(root, 'node_modules', '.cache-taki-nomd-'));
process.on('exit', () => { try { fs.rmSync(out, { recursive: true, force: true }); } catch { /* مخزنٌ مؤقّت */ } });
const emit = (rel, js) => {
    const p = path.join(out, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, js);
};
for (const rel of [
    'components/seller/RefundButton.tsx', 'data/refundReasons.ts', 'data/complaints.ts', 'utils/publishError.ts', 'utils/locationCapText.ts',
    'components/admin/verification/VerificationPolicyCard.tsx', 'components/admin/verification/verificationStatus.ts',
    'repositories/verificationRepository.ts', 'utils/newId.ts', 'utils/memoAsync.ts', 'utils/attachments.ts', 'utils/bookingHold.ts', 'utils/holdSpan.ts', 'utils/pickupWindow.ts', 'utils/arPlural.ts',
    'components/admin/ui/adminForms.ts',
]) {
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
emit('context/AppContext.js', 'exports.useApp = () => globalThis.__takiNoMdApp;');
emit('services/supabaseClient.js', `exports.supabase = {
    from: (t) => globalThis.__takiNoMdFrom(t),
    rpc: async (fn, args) => globalThis.__takiNoMdRpc(fn, args),
};`);
emit('services/platformSettingWrite.js', 'exports.writePlatformSetting = async () => ({ ok: true });');
emit('utils/helpers.js', 'exports.normalizeArabicNumerals = (s) => s;');
// `adminForms` (حقيقيّ) يستورد مُنسّقَ الأرقام وحده من الطقم — نسختُه الحرفيّة سطرٌ واحد.
emit('components/admin/ui/AdminKit.js', "exports.admNum = (n) => Number(n == null ? 0 : n).toLocaleString('ar-SA-u-nu-latn');");
emit('utils/logger.js', 'const n = () => {}; exports.logger = { warn: n, error: n, info: n, log: n, debug: n };');
emit('repositories/refundRepository.js', `exports.refundRepository = {
    execState: async () => null,
    refundPaid: async (...a) => globalThis.__takiNoMdRefund(...a),
};`);
// طقمُ اللوحة عرضٌ محض: يرسم نصوصَ خصائصه وأبناءه كما هي (فتُقرأ كما يقرؤها المدير).
emit('components/admin/ui/index.js', `
const React = require('react');
const el = (tag) => (p) => React.createElement(tag, null, p.icon, p.title, p.label, p.value, p.scope, p.desc, p.note, p.right, p.children);
exports.AdmSection = el('section');
exports.AdmButton = (p) => React.createElement('button', { onClick: p.onClick, disabled: p.disabled }, p.children);
exports.AdmStat = el('div');
exports.AdmStatGrid = el('div');
exports.AdmSettingRow = el('div');
exports.AdmSwitch = (p) => React.createElement('button', { onClick: p.onToggle, 'aria-label': p.label }, p.label);
`);

const React = require(path.join(root, 'node_modules', 'react'));
const { RefundButton } = require(path.join(out, 'components', 'seller', 'RefundButton.js'));
const { VerificationPolicyCard } = require(path.join(out, 'components', 'admin', 'verification', 'VerificationPolicyCard.js'));
const { REFUND_REASONS } = require(path.join(out, 'data', 'refundReasons.js'));

// ── زرّا نافذة التأكيد كما تُرسم فعلاً — من مصدرها لا من ذاكرة الاختبار ─────────────
const appSrc = fs.readFileSync(path.join(root, 'src', 'context', 'AppContext.tsx'), 'utf8');
const label = (en) => {
    const m = new RegExp(`language === 'ar' \\? '([^']+)' : '${en}'`).exec(appSrc);
    return m ? m[1] : null;
};
const BTN = { ar: { ok: label('OK'), cancel: label('Cancel') }, en: { ok: 'OK', cancel: 'Cancel' } };
check('زرّا نافذة التأكيد مقروءان من `AppContext.tsx` (موافق · إلغاء)',
    BTN.ar.ok === 'موافق' && BTN.ar.cancel === 'إلغاء', JSON.stringify(BTN.ar));

const STARS = /\*\*/;
const kids = (e) => { const c = e && e.props && e.props.children; return c == null ? [] : Array.isArray(c) ? c.flat(Infinity) : [c]; };
const findAll = (e, pred, acc = []) => {
    if (!e || typeof e !== 'object') return acc;
    if (Array.isArray(e)) { e.forEach((x) => findAll(x, pred, acc)); return acc; }
    if (pred(e)) acc.push(e);
    for (const k of kids(e)) findAll(k, pred, acc);
    return acc;
};
const textsOf = (e) => {
    const all = [];
    const collect = (x) => {
        if (x == null || typeof x === 'boolean') return;
        if (typeof x === 'string' || typeof x === 'number') { all.push(String(x)); return; }
        if (Array.isArray(x)) { x.forEach(collect); return; }
        if (typeof x.type === 'function') { collect(x.type(x.props)); return; }   // مكوّنُ الطقم يُرسم
        kids(x).forEach(collect);
    };
    collect(e);
    return all;
};
const tick = () => new Promise((r) => setTimeout(r, 0));

/** خطّافاتٌ مصغّرة على دالّة المكوّن نفسِها (لا DOM) — نمطُ test-admin-hold-card. */
function mount(Component, props, app) {
    const states = []; let idx = 0; let effects = [];
    const shim = {
        useState: (init) => {
            const k = idx++;
            if (!(k in states)) states[k] = typeof init === 'function' ? init() : init;
            return [states[k], (v) => { states[k] = typeof v === 'function' ? v(states[k]) : v; }];
        },
        useRef: (init) => { const k = idx++; if (!(k in states)) states[k] = { current: init }; return states[k]; },
        useCallback: (fn) => fn,
        useEffect: (fn) => { effects.push(fn); },
    };
    const render = () => {
        const real = { useState: React.useState, useEffect: React.useEffect, useCallback: React.useCallback, useRef: React.useRef };
        Object.assign(React, shim);
        globalThis.__takiNoMdApp = app;
        try { idx = 0; effects = []; return Component(props); }
        finally { Object.assign(React, real); }
    };
    return {
        render,
        texts: () => textsOf(render()),
        load: async () => { render(); for (const fn of effects) fn(); await tick(); await tick(); await tick(); },
    };
}

// ── ① زرُّ ردّ المبلغ ───────────────────────────────────────────────────────────
const ORDER = { barcode: '4865677105', paidAt: '2026-12-18T10:26:00Z', paidAmount: 33, totalAmount: 33, status: 'completed' };
const SCENARIOS = {
    unknown: () => ({ ok: false, error: 'REFUND_OUTCOME_UNKNOWN' }),
    settleFailed: () => ({ ok: true, settleFailed: true, ref: 'R-1' }),
    network: () => ({ ok: false, error: 'NETWORK' }),
};

async function runRefund(isRTL, scenario, restockAnswer) {
    const dialogs = [];
    globalThis.__takiNoMdRefund = async () => SCENARIOS[scenario]();
    const app = {
        customPrompt: async (m) => { dialogs.push({ kind: 'prompt', m }); return ''; },
        customConfirm: async (m) => { dialogs.push({ kind: 'confirm', m }); return dialogs.filter((d) => d.kind === 'confirm').length === 1 ? restockAnswer : true; },
        customAlert: async (m) => { dialogs.push({ kind: 'alert', m }); },
        // مفتاحُ ناصر لزرّ التاجر (`refundWindow.merchantButton`) مفتوح — وإلّا لا زرّ أصلاً.
        platformSettings: { refundWindow: { hours: 2, merchantButton: true } }, platformSettingsReady: true,
    };
    const c = mount(RefundButton, { order: ORDER, isRTL, onChanged: async () => {} }, app);
    await c.load();
    const tree = c.render();
    const btn = findAll(tree, (e) => e.type === 'button' && typeof e.props.onClick === 'function')[0];
    if (!btn) return { dialogs, err: 'لا زرَّ «ردّ المبلغ»' };
    // البطاقةُ نفسُها (عنوانُها وشرحُها وزرُّها) نصٌّ معروضٌ أيضاً.
    dialogs.push({ kind: 'card', m: textsOf(tree).join(' ') });
    await btn.props.onClick();
    await tick();
    return { dialogs };
}

(async () => {
    for (const isRTL of [true, false]) {
        const lang = isRTL ? 'العربيّة' : 'الإنجليزيّة';
        const b = isRTL ? BTN.ar : BTN.en;
        const all = [];
        for (const sc of Object.keys(SCENARIOS)) {
            const r = await runRefund(isRTL, sc, sc !== 'network');
            if (r.err) { check(`① ${lang}: ${sc}`, false, r.err); continue; }
            all.push(...r.dialogs.map((d) => ({ ...d, sc })));
        }
        const restock = all.find((d) => d.kind === 'confirm' && /📦/.test(d.m));
        const final = all.find((d) => d.kind === 'confirm' && /⚠️/.test(d.m));
        const alerts = all.filter((d) => d.kind === 'alert');
        // الحضورُ أوّلاً: لو لم تصل الرسائلُ لمرّ فحصُ «بلا نجوم» على لا شيء.
        check(`① ${lang}: وصلت النافذةَ رسائلُ المسار كلُّها (سؤالُ البضاعة · التأكيدُ الأخير · ثلاثةُ تنبيهات)`,
            !!restock && !!final && alerts.length === 3,
            `سؤال: ${!!restock} · تأكيد: ${!!final} · تنبيهات: ${alerts.length}`);
        const starred = all.filter((d) => STARS.test(d.m));
        check(`① ${lang}: لا «**» في أيّ رسالةٍ تصل نافذةَ التأكيد أو التنبيه`,
            all.length >= 5 && starred.length === 0,
            starred.map((d) => `[${d.sc}/${d.kind}] ${d.m.slice(0, 120)}`).join(' | '));
        check(`① ${lang}: سؤالُ «رجعت البضاعة؟» يُسمّي زرَّي النافذة كما تُرسمهما («${b.ok}» · «${b.cancel}»)`,
            !!restock && restock.m.includes(isRTL ? `«${b.ok}»` : `${b.ok}:`) && restock.m.includes(isRTL ? `«${b.cancel}»` : `${b.cancel}:`)
                && !/«نعم»|«لا»|\bYes\b|\bNo\b —/.test(restock.m),
            restock ? restock.m : 'لم يصل');
        const net = alerts.find((d) => d.sc === 'network');
        check(`① ${lang}: تنبيهُ انقطاع الشبكة هو نصُّ الكتالوج نفسُه (REFUND_REASONS.NETWORK) بلا نجوم`,
            !!net && net.m.includes(isRTL ? REFUND_REASONS.NETWORK.ar : REFUND_REASONS.NETWORK.en) && !STARS.test(net.m),
            net ? net.m : 'لم يصل');
    }

    // ── ② بطاقةُ سياسة التوثيق ─────────────────────────────────────────────────
    const POLICY = { mode: 'advisory', sla_hours: 72, vacation: false, show_badge: true,
        kinds: { cr: true, business_sa: true, freelance: true } };
    globalThis.__takiNoMdFrom = (t) => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => (t === 'platform_settings'
            ? { data: { value: JSON.parse(JSON.stringify(POLICY)) }, error: null }
            : { data: null, error: { message: 'جدولٌ غيرُ متوقَّع: ' + t } }) }) }),
    });
    globalThis.__takiNoMdRpc = async () => ({ data: null, error: null });
    const adminApp = { customAlert: async () => {}, customConfirm: async () => true };
    const card = mount(VerificationPolicyCard, {}, adminApp);
    await card.load();
    const texts = card.texts();
    const joined = texts.join('\n');
    const HINTS = ['لا شيء يظهر للتاجر', 'تظهر بطاقة التوثيق ويصلك الطلب', 'لا يُنشر عرضٌ'];
    const NOTES = ['الأشهرُ بين المحلّات', 'منشأةٌ مسجّلةٌ في المركز السعودي للأعمال', 'البائعُ الفردُ بائعٌ نظاميّ'];
    const shownHints = HINTS.map((h) => texts.find((s) => s.includes(h)) || null);
    const shownNotes = NOTES.map((h) => texts.find((s) => s.includes(h)) || null);
    check('② البطاقةُ تُرسم بعد التحميل وفيها تلميحاتُ الأوضاع الثلاثة (الحضورُ قبل الغياب)',
        shownHints.every(Boolean), HINTS.filter((_, i) => !shownHints[i]).join(' · ') || joined.slice(0, 200));
    check('② ونصوصُ أنواع الوثيقة الثلاثة (منها «العمل الحرّ» الذي كان يمرّ بنجومه)',
        shownNotes.every(Boolean), NOTES.filter((_, i) => !shownNotes[i]).join(' · '));
    const starredTexts = texts.filter((s) => STARS.test(s));
    check('② ولا «**» في أيّ نصٍّ تعرضه البطاقة',
        texts.length > 20 && starredTexts.length === 0, starredTexts.join(' | ') || `نصوص: ${texts.length}`);
    check('② والتلميحُ يُرسم كما كُتب — لا مُجرِّدَ نجومٍ ثانٍ في مصدر البطاقة',
        !/hint\.replace\(/.test(fs.readFileSync(path.join(root, 'src/components/admin/verification/VerificationPolicyCard.tsx'), 'utf8')));

    finished = true;
    console.log(`\n${fail ? '❌' : '✅'} نجمتا Markdown: ${pass} ناجحاً · ${fail} فاشلاً`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('  ✗ انهار الاختبار: ' + (e && e.stack || e)); process.exit(1); });
