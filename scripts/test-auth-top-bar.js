#!/usr/bin/env node
/**
 * شريطُ شاشات الدخول العلويّ (رجوع · اللغة) — **تنفيذيّ** (v17.32)
 * ════════════════════════════════════════════════════════════════════════
 * كان `TopHeader` مكوّناً يُعرَّف داخل `Register` فيُعاد تركيبُه مع كلّ رسم، وخرج إلى
 * `src/components/auth/AuthTopBar.tsx`. يُشغَّل هنا **المكوّنُ نفسُه** (مترجماً بـ`transpileModule`، ولا خطّافَ
 * فيه فيُنادى دالّةً ويُمشى على شجرته) ويُضغط زرّاه في كلّ شاشة:
 *   ① «رجوع» لا يظهر في البداية، ويعيد كلَّ شاشةٍ إلى سابقتها كما كان (النموذجُ ⇐ نوعُ الحساب، وغيرُه ⇐ البداية).
 *   ② زرُّ اللغة يكتب اللغةَ الأخرى ويبدّل إليها، و`letterSpacing` للاتينيّة وحدها — التباعدُ يفكّ وصلَ «عربي».
 *   ③ وصفحةُ الدخول تستعمله في كلّ شاشاتها بالحالة نفسِها، ولا تعرّف نسخةً داخلها.
 * ── واختبارُ الاختبار مُدمَج: كسراتٌ بمرساةٍ فريدة، ويجب أن يسقط كلٌّ منها لسببه.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const ts = require(path.join(ROOT, 'node_modules/typescript'));
const FILE = 'src/components/auth/AuthTopBar.tsx';

const h = (type, props, ...children) => ({ type, props: { ...(props || {}), children: children.flat() } });
const load = (mutations = []) => {
    let code = fs.readFileSync(path.join(ROOT, FILE), 'utf8');
    for (const { anchor, to } of mutations) {
        if (code.split(anchor).length - 1 !== 1) throw new Error(`مرساةُ الكسرة ليست فريدة: ${anchor.slice(0, 40)}`);
        code = code.replace(anchor, () => to);
    }
    const js = ts.transpileModule(code, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true, jsx: ts.JsxEmit.React },
    }).outputText;
    const mod = { exports: {} };
    new Function('module', 'exports', 'require', js)(mod, mod.exports, (id) => {
        if (id === 'react') return { createElement: h, default: { createElement: h } };
        throw new Error(`استيرادٌ غيرُ متوقَّع: ${id}`);
    });
    return mod.exports.default;
};
const buttons = (node, out = []) => {
    if (!node || typeof node !== 'object') return out;
    if (node.type === 'button') out.push(node);
    for (const c of node.props?.children || []) buttons(c, out);
    return out;
};
const text = (node) => (typeof node === 'string' ? node : (node?.props?.children || []).map(text).join(''));

const verify = (mutations) => {
    const bad = [];
    const need = (n, ok, got) => { if (!ok) bad.push(`${n} — ${got}`); };
    const Bar = load(mutations);
    const BACK = { login: 'landing', type: 'landing', form: 'type', verify: 'landing', reset: 'landing' };
    for (const language of ['ar', 'en']) {
        const land = buttons(Bar({ mode: 'landing', setMode: () => {}, language, setLanguage: () => {} }));
        need(`① لا «رجوع» في البداية (${language})`, land.length === 1, `أزرار=${land.length}`);
        for (const [mode, to] of Object.entries(BACK)) {
            let went = null;
            const bs = buttons(Bar({ mode, setMode: (m) => { went = m; }, language, setLanguage: () => {} }));
            const back = bs.find((b) => b.props['aria-label']);
            back?.props.onClick();
            need(`① «رجوع» من ${mode} ⇐ ${to} (${language})`, went === to && back.props['aria-label'] === (language === 'ar' ? 'رجوع' : 'Back'),
                `إلى=${went} · وصف=${back?.props['aria-label']}`);
        }
        let lang = null;
        const bs = buttons(Bar({ mode: 'login', setMode: () => {}, language, setLanguage: (l) => { lang = l; } }));
        const toggle = bs.find((b) => !b.props['aria-label']);
        toggle.props.onClick();
        const other = language === 'ar' ? 'en' : 'ar';
        need(`② زرُّ اللغة يبدّل إلى ${other}`, lang === other, `بدّل إلى ${lang}`);
        need(`② ويكتب اسمَها (${language})`, text(toggle) === (language === 'ar' ? 'English' : 'عربي'), `كتب «${text(toggle)}»`);
        need(`② وتباعدُ الحروف للاتينيّة وحدها (${language})`, toggle.props.style.letterSpacing === (language === 'ar' ? 0.5 : 0),
            `letterSpacing=${toggle.props.style.letterSpacing}`);
    }
    return bad;
};

let pass = 0, fail = 0;
const ok = (n, c, d) => { console.log(`${c ? '  ✓' : '  ✗'} ${n}`); if (!c && d) console.log('      ' + d); c ? pass++ : fail++; };

const bad = verify([]);
ok('المكوّنُ الحقيقيّ: «رجوع» في كلّ شاشة · اللغة · التباعد', bad.length === 0, bad.join(' ؛ '));

const reg = fs.readFileSync(path.join(ROOT, 'src/pages/Register.tsx'), 'utf8');
const uses = reg.split('<AuthTopBar ').length - 1;
const full = reg.split('<AuthTopBar mode={mode} setMode={setMode} language={language} setLanguage={setLanguage} />').length - 1;
ok('③ صفحةُ الدخول تستعمله في شاشاتها الأربع بالحالة نفسِها ولا تعرّف نسخةً داخلها',
    uses >= 4 && full === uses && !/const\s+TopHeader\s*=/.test(reg) && !/<TopHeader\b/.test(reg), `استعمال=${uses} · كامل=${full}`);

for (const b of [
    { name: 'النموذجُ يرجع إلى البداية', expect: '① «رجوع» من form', mutations: [{ anchor: "(mode === 'login' ? 'landing' : 'type')", to: "'landing'" }] },
    { name: 'التباعدُ للّغتين', expect: '② وتباعدُ', mutations: [{ anchor: 'letterSpacing: isRTL ? 0.5 : 0', to: 'letterSpacing: 0.5' }] },
    { name: 'الزرُّ يكتب لغتَه هو', expect: '② ويكتب', mutations: [{ anchor: "{isRTL ? 'English' : 'عربي'}", to: "{isRTL ? 'عربي' : 'English'}" }] },
    { name: '«رجوع» في البداية', expect: '① لا «رجوع»', mutations: [{ anchor: "{mode !== 'landing' ? (", to: '{true ? (' }] },
]) {
    let got;
    try { got = verify(b.mutations); } catch (e) { got = [`انهيار: ${e.message}`]; }
    ok(`الكسرة «${b.name}» تُسقط ${b.expect}`, got.some((x) => x.startsWith(b.expect)), got.join(' ؛ ') || 'مرّ كلُّ شيء');
}

console.log(`\n${fail ? '❌' : '✅'} شريطُ شاشات الدخول: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
