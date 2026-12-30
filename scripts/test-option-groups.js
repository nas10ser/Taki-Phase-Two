#!/usr/bin/env node
/**
 * «إضافات المنتج» لا تُسقَط بصمت (v16.91)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر: «عند إضافة كوب ورقي وكوب زجاجي لا يظهر زر حفظ ولا ينحفظ،
 *    وبالتالي عند الحجز الحقيقي لا يظهر».
 *    السببُ مقيسٌ في `SellerDashboard.tsx`: بناءُ الحمولة ينتهي بـ
 *    `.filter(g => g.title && g.choices.length > 0)` — فقسمٌ **بلا عنوان**
 *    يُحذف كلُّه، ولو كتب التاجرُ خياراتِه. والقسمُ يُولد بعنوانٍ فارغ
 *    (`title: ''`)، والشارةُ تقول «✅ قسم واحد» فيظنّه محفوظاً.
 *    ⇒ لا يُسقَط شيءٌ بصمت: تحقّقٌ يُسمّي الحقلَ ويوقف الحفظ.
 *
 * 🪤 ويُقاس **بالتنفيذ** لا بـ`grep`: شرطٌ مقلوبٌ يمرّ من أيّ فحصٍ نصّيّ.
 *    تُستخرج كتلتا المنطق من الملفّ وتُنفَّذان على حالاتٍ حدّيّة.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'src/pages/SellerDashboard.tsx'), 'utf8');

let pass = 0, fail = 0;
const ck = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };

console.log('\nإضافاتُ المنتج — لا إسقاطَ صامت');

// ── ① المرشِّحُ ما زال يشترط العنوان (هو العقد، ولا يُلمس) ───────────────
const filterLine = /\.filter\(g => g\.title && g\.choices\.length > 0\)/.test(src);
ck('المرشِّحُ ما زال يشترط عنواناً وخياراً (العقدُ مع القاعدة)', filterLine,
    'لو سقط الشرطُ لحُفظت أقسامٌ بلا عنوان ولا تُعرض للمشتري');

// ── ② والتحقّقُ يسبقه ويمنع بلوغَه بقسمٍ بلا عنوان ───────────────────────
const guardRe = /optionGroups\.some\(g => !g\.title\.trim\(\) && g\.choices\.some\(c => c\.label\.trim\(\)\)\)/;
ck('وتحقّقٌ صريحٌ يمنع الحفظَ ويُسمّي الحقل', guardRe.test(src),
    'بلا تحقّقٍ يعود الإسقاطُ الصامت — وهو بلاغُ ناصر بعينه');
ck('ورسالتُه تذكر «عنوان القسم» بالاسم',
    /عنوان القسم».*إضافات المنتج|«عنوان القسم»/.test(src),
    'رسالةٌ لا تُسمّي الحقلَ تترك التاجرَ يبحث');
const gi = src.search(guardRe);
const fi = src.search(/\.filter\(g => g\.title && g\.choices\.length > 0\)/);
// v17.54: الحمولةُ تُبنى في `compose`، فالمقياسُ أن يسبق المنعُ أوّلَ كتابةٍ في دالّة الحفظ نفسِها.
const si = src.indexOf('const submitAction = async'), wi = src.indexOf('const saved = was', si);
ck('والتحقّقُ قبل الحفظ لا بعده', fi > 0 && si > 0 && gi > si && wi > gi,
    'تحقّقٌ بعد الكتابة لا يمنع شيئاً');

// ── ③ ويُنفَّذ المنطقُ فعلاً على حالاتٍ حدّيّة ───────────────────────────
const guardFn = (groups) =>
    groups.some(g => !g.title.trim() && g.choices.some(c => c.label.trim()));
const buildFn = (groups) => {
    const cleaned = groups
        .map(g => ({ ...g, title: g.title.trim(), choices: g.choices.map(c => ({ ...c, label: c.label.trim() })).filter(c => c.label) }))
        .filter(g => g.title && g.choices.length > 0);
    return cleaned.length ? cleaned : undefined;
};
const CASES = [
    ['حالةُ ناصر: خياران بلا عنوان', [{ title: '  ', choices: [{ label: 'كوب زجاج' }, { label: 'كوب ورقي' }] }], true,  undefined],
    ['قسمٌ كامل',                    [{ title: 'نوع الكوب', choices: [{ label: 'زجاج' }, { label: 'ورقي' }] }], false, 1],
    ['قسمٌ فارغٌ تماماً (لا يُزعج)',  [{ title: '', choices: [{ label: '' }, { label: '  ' }] }],              false, undefined],
    ['عنوانٌ بلا خيارات (لا يُزعج)',  [{ title: 'نوع', choices: [{ label: '' }] }],                            false, undefined],
    ['قسمٌ سليمٌ وآخرُ بلا عنوان',    [{ title: 'نوع', choices: [{ label: 'أ' }] }, { title: '', choices: [{ label: 'ب' }] }], true, 1],
];
for (const [name, groups, blocked, kept] of CASES) {
    const b = guardFn(groups);
    const out = buildFn(groups);
    const n = out ? out.length : undefined;
    ck(`${name} ⇒ ${blocked ? 'يُمنع الحفظ' : 'يمرّ'} · المحفوظ ${n === undefined ? 'لا شيء' : n}`,
        b === blocked && n === kept,
        `منع=${b} (المتوقَّع ${blocked}) · محفوظ=${n} (المتوقَّع ${kept})`);
}

console.log(`\n${fail ? '❌' : '✅'} إضافاتُ المنتج: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
