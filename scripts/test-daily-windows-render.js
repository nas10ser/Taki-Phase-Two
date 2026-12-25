#!/usr/bin/env node
/**
 * حقلُ «التكرار اليوميّ» — **تصييرٌ حقيقيّ** لا بحثٌ نصّيّ (v17.25)
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر (١٧ ديسمبر ٢٠٢٦): «اذا حدد بالكميه ووضع تكرار يومي كم يوم راح
 * يتكرر والى متى وبعدها يتوقف لذلك الغها من الكميه واجعلها بالايام والتاريخ فقط».
 *
 * وكان الحقلُ مع «بالكمية» و«بالساعات» **يختفي بلا كلمة** — فالتاجرُ الذي ضبط
 * التكرارَ ثمّ بدّل النظام لا يعرف أين ذهب المفتاح. الآن يبقى مكانَه سطرُ القاعدة.
 *
 * ما يحرسه هذا الملفّ — بقراءة ما يُصيَّر فعلاً للتاجر:
 *   ① مع نظامٍ لا يقبل التكرار: سطرُ القاعدة **وحده** — بلا مفتاحٍ ولا حقلِ وقت،
 *      ولو وصل `enabled` صادقاً (عرضٌ قديمٌ حُمّل بتكرارٍ مضبوط).
 *   ② والسطرُ هو أوّلُ سطرٍ في رسالة رفض الحفظ نفسِها (`publishErrorMessage`) —
 *      فلا يقول الحقلُ شيئاً وتقول الرسالةُ غيرَه.
 *   ③ مع «بالأيام» و«بالتاريخ»: المفتاحُ يظهر، والسطرُ لا يتكرّر تحته.
 *   ④ والنظامُ يُقرأ بقائمة السماح نفسِها (`windowsAllowed`) لكلّ نوعٍ في النموذج.
 *   ⑤ **تفاعلٌ حقيقيّ**: الضغطُ على المفتاح يُنادي `onToggle(true)`، ومنتصفُ الليل
 *      يُعرض «00:00» ويُحفظ «24:00».
 *
 * 🪤 لماذا يُنادى المكوّنُ دالّةً مباشرةً في ⑤: لا خطّافَ فيه، فشجرةُ العناصر التي
 *    يُرجعها هي ما يراه React — ومعالجاتُها هي المعالجاتُ الحقيقيّة.
 * 🪤 والمخرَجُ داخل المشروع (`node_modules/.cache-…`) لا في /tmp: المكوّن
 *    يُنادي `require('react')`، وحلُّ الوحدات يصعد من موضع الملفّ.
 * 🪤 وكُسر قبل اعتماده (التفصيلُ في `progress.md`): حذفُ الرجوعِ المبكّر ⇒ ①④ ·
 *    عكسُ الشرط ⇒ ①③④ · جملةٌ مكتوبةٌ في المكوّن تختلف عن الرسالة ⇒ ② ·
 *    إخفاءُ الحقل بشرطٍ في اللوحة ⇒ `check-variant-name.js`.
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

console.log('\nحقلُ التكرار اليوميّ (تصييرٌ حقيقيّ)');

let ts;
try { ts = require(path.join(root, 'node_modules', 'typescript')); }
catch (e) { console.log('  ✗ لا مترجم TypeScript — ' + e.message); process.exit(1); }

const out = fs.mkdtempSync(path.join(root, 'node_modules', '.cache-taki-dailywin-'));
try {
    for (const rel of ['components/seller/DailyWindowsField.tsx', 'utils/dealWindow.ts',
                       'utils/workingHours.ts', 'utils/arPlural.ts', 'utils/locationCapText.ts', 'utils/publishError.ts']) {
        const src = fs.readFileSync(path.join(root, 'src', rel), 'utf8');
        const r = ts.transpileModule(src, {
            compilerOptions: {
                module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019,
                jsx: ts.JsxEmit.React, esModuleInterop: true,
            },
            fileName: rel,
        });
        const p = path.join(out, 'src', rel.replace(/\.tsx?$/, '.js'));
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, r.outputText);
    }
    // v17.44 — حسابُ الأوقات واحدٌ للموقع والبوتين (`shared/`)، ويُحمَّل هنا بمصدره كما هو
    fs.mkdirSync(path.join(out, 'shared'));
    for (const f of ['storeHours.js', 'phone.js']) fs.copyFileSync(path.join(root, 'shared', f), path.join(out, 'shared', f));

    const React = require(path.join(root, 'node_modules', 'react'));
    const { renderToStaticMarkup } = require(path.join(root, 'node_modules', 'react-dom', 'server'));
    const Field = require(path.join(out, 'src', 'components', 'seller', 'DailyWindowsField.js')).default;
    const dw = require(path.join(out, 'src', 'utils', 'dealWindow.js'));
    const pe = require(path.join(out, 'src', 'utils', 'publishError.js'));

    const RULE_AR = '🔁 التكرار اليوميّ يعمل مع الانتهاء «بالأيام» أو «بالتاريخ» فقط.';
    const RULE_EN = '🔁 Daily repeat works only with “By Days” or “By Date” expiry.';
    const TOGGLE_AR = '🔁 تكرار يوميّ في أوقات محدّدة';

    const noop = () => {};
    const props = (o) => ({ isRTL: true, allowed: true, enabled: false, shifts: [], onToggle: noop, onChange: noop, ...o });
    const html = (o) => renderToStaticMarkup(React.createElement(Field, props(o)));
    // النصُّ كما يقرؤه الإنسان: بلا وسوم، وبفكّ ترميز HTML.
    const text = (h) => h.replace(/<[^>]+>/g, '\n')
        .replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&')
        .split('\n').map(s => s.trim()).filter(Boolean);
    const inputs = (h, type) => (h.match(new RegExp(`<input[^>]*type="${type}"`, 'g')) || []).length;

    // ① نظامٌ لا يقبل التكرار ⇒ سطرُ القاعدة وحده
    for (const [why, o, want] of [
        ['عربياً', { allowed: false }, RULE_AR],
        ['إنجليزياً', { allowed: false, isRTL: false }, RULE_EN],
        ['ولو وصل التكرارُ مُفعَّلاً (عرضٌ قديم)', { allowed: false, enabled: true, shifts: [['09:00', '14:00']] }, RULE_AR],
    ]) {
        const h = html(o);
        const t = text(h);
        check(`${why}: سطرُ القاعدة بنصّه، ولا شيء غيره`, t.length === 1 && t[0] === want, `المُصيَّر: ${JSON.stringify(t)}`);
        check(`${why}: بلا مفتاحٍ ولا حقلِ وقت`, inputs(h, 'checkbox') === 0 && inputs(h, 'time') === 0,
            `مفاتيح ${inputs(h, 'checkbox')} · أوقات ${inputs(h, 'time')}`);
    }

    // ② السطرُ = أوّلُ سطرٍ في رسالة رفض الحفظ — بالتشغيل لا بالنسخ
    for (const [rtl, want] of [[true, RULE_AR], [false, RULE_EN]]) {
        const msg = pe.publishErrorMessage('P0001 windows_need_days_or_date', rtl) || '';
        check(`رسالةُ الرفض تبدأ بالسطر نفسِه (${rtl ? 'عربي' : 'إنجليزي'})`,
            msg.split('\n\n')[0] === want && pe.windowsRuleLabel(rtl) === want,
            `الرسالة: «${msg.slice(0, 80)}»`);
    }
    const fieldSrc = fs.readFileSync(path.join(root, 'src', 'components', 'seller', 'DailyWindowsField.tsx'), 'utf8');
    check('والحقلُ يقرأ الجملةَ من مصدرها لا من نسخةٍ فيه',
        /windowsRuleLabel\(isRTL\)/.test(fieldSrc) && !/يعمل مع الانتهاء|works only with/.test(fieldSrc),
        'نسخةٌ ثانيةٌ تنحرف عن رسالة الرفض عند أوّل تعديل');

    // ③ «بالأيام»/«بالتاريخ» ⇒ المفتاح، والسطرُ لا يتكرّر تحته
    {
        const h = html({ allowed: true });
        const t = text(h);
        check('النوعان: المفتاحُ ظاهرٌ وعنوانُه', inputs(h, 'checkbox') === 1 && t[0] === TOGGLE_AR, `المُصيَّر: ${JSON.stringify(t.slice(0, 2))}`);
        check('ولا سطرَ قاعدةٍ تحته', !t.includes(RULE_AR));
        check('والمطفأُ بلا حقولِ وقت', inputs(h, 'time') === 0);
    }

    // ④ قائمةُ السماح نفسُها لكلّ نوعٍ في النموذج
    for (const t of ['hours', 'duration', 'date', 'stock']) {
        const h = html({ allowed: dw.windowsAllowed(t) });
        const want = t === 'duration' || t === 'date';
        check(`«${t}» ⇒ ${want ? 'مفتاح' : 'سطرُ القاعدة'}`, (inputs(h, 'checkbox') === 1) === want && text(h).includes(RULE_AR) === !want);
    }

    // ⑤ تفاعلٌ حقيقيّ على شجرة المكوّن
    const walk = (node, fn) => {
        if (node == null || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(n => walk(n, fn)); return; }
        fn(node);
        walk(node.props && node.props.children, fn);
    };
    const find = (tree, pred) => { const hits = []; walk(tree, n => { if (pred(n)) hits.push(n); }); return hits; };
    {
        const calls = [];
        const tree = Field(props({ allowed: true, onToggle: (on) => calls.push(on) }));
        const box = find(tree, n => n.type === 'input' && n.props.type === 'checkbox');
        if (box.length === 1) box[0].props.onChange({ target: { checked: true } });
        check('الضغطُ على المفتاح يُنادي onToggle(true)', calls.length === 1 && calls[0] === true, JSON.stringify(calls));

        const locked = Field(props({ allowed: false, enabled: true, onToggle: (on) => calls.push(on) }));
        const handlers = find(locked, n => n.props && (n.props.onChange || n.props.onClick));
        check('ومع غيرهما لا معالجَ يُضغط إطلاقاً', handlers.length === 0, `${handlers.length} معالج`);

        const changes = [];
        const on = Field(props({ allowed: true, enabled: true, shifts: [['09:00', '14:00'], ['19:00', dw.MIDNIGHT]], onChange: (s) => changes.push(s) }));
        const times = find(on, n => n.type === 'input' && n.props.type === 'time');
        check('فترتان ⇒ أربعةُ حقولِ وقت', times.length === 4, `${times.length}`);
        check('ومنتصفُ الليل يُعرض 00:00', times[3] && times[3].props.value === '00:00', times[3] && times[3].props.value);
        if (times[3]) times[3].props.onChange({ target: { value: '00:00' } });
        check('ويُحفظ 24:00', changes.length === 1 && changes[0][1][1] === dw.MIDNIGHT, JSON.stringify(changes));
    }
} catch (e) {
    check('التصييرُ نفسُه', false, (e && e.stack) || String(e));
} finally {
    fs.rmSync(out, { recursive: true, force: true });
}

console.log(`\n${fail ? '❌' : '✅'} حقلُ التكرار اليوميّ: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
