#!/usr/bin/env node
/**
 * check-geo-i18n.js — **أسماءُ المواقع بلغةِ الواجهة** (v17.22)
 * ═══════════════════════════════════════════════════════════════════════════
 * بلاغُ ناصر (١٧ ديسمبر): «أسماءُ المدن في اللغة الإنجليزيّة بالعربي».
 * العقود:
 *  ① الكتالوجُ المحزوم كاملٌ: كلُّ منطقةٍ ومدينةٍ وموقعٍ بإنجليزيّة.
 *  ② ودمجُ صفوف القاعدة **لا يمحو** إنجليزيّةً موجودةً بصفٍّ لا يحملها.
 *  ③ وشاشةُ العرض تُحلّ الاسمَ عبر `locLabel` لا تطبع اللقطةَ العربيّة.
 *  ④ و`locLabel` لا تخترع ما لا تملكه (ترتدّ إلى المخزَّن).
 */
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, '..', ...p);
const ok = [], bad = [];
const check = (l, pass, hint) => (pass ? ok : bad).push(pass ? l : `${l}${hint ? ' — ' + hint : ''}`);

const mock = fs.readFileSync(R('src/data/mock.ts'), 'utf8');
for (const [name, label] of [['REGIONS', 'المناطق'], ['CITIES', 'المدن'], ['LOCATIONS', 'المواقع']]) {
    const i = mock.indexOf(`export const ${name}:`);
    const block = i < 0 ? '' : mock.slice(i, mock.indexOf('\n];', i));
    const rows = block.split('\n').filter(l => /\{\s*id:/.test(l));
    const withEn = rows.filter(l => /nameEn:\s*["'][^"']+["']/.test(l));
    check(`① كلُّ ${label} بإنجليزيّة (${withEn.length}/${rows.length})`,
        rows.length > 0 && withEn.length === rows.length,
        `${rows.length - withEn.length} بلا اسمٍ إنجليزيّ — تظهر عربيّةً في واجهةٍ إنجليزيّة`);
}

check('② والدمجُ لا يمحو إنجليزيّةً موجودة',
    /const prevEn = new Map\(LOCATIONS\.map/.test(mock) && /prevEn\.get\(l\.id\)/.test(mock),
    'استبدالٌ أعمى يُعيد ٨٨ سوقاً إلى العربيّة عند أوّل مزامنة');

const geo = fs.existsSync(R('src/utils/geoLabel.ts')) ? fs.readFileSync(R('src/utils/geoLabel.ts'), 'utf8') : null;
check('أداةُ حلّ الاسم موجودة', geo !== null);
if (geo) {
    // 🪤 ويُقاس **الارتدادُ الأخير** لا أيُّ `return stored` — فالسطرُ
    //    `if (isRTL) return stored;` يحمل النصَّ نفسَه (كسرةٌ مرّت فثُبّتت).
    check('④ ولا تخترع ما لا تملك',
        /\n {4}return stored;\n\};/.test(geo),
        'ترجمةٌ مخترَعةٌ أسوأُ من عربيّةٍ صادقة');
    check('④ب والعربيّةُ تخرج كما خُزّنت',
        /if \(isRTL\) return stored;/.test(geo),
        'لا تُمسّ الواجهةُ العربيّة');
}

const dd = fs.readFileSync(R('src/pages/DealDetails.tsx'), 'utf8');
check('③ وشاشةُ العرض تُحلّ الاسم',
    /locLabel\(l, isRTL\)/.test(dd) && !/\{l\.name \|\| \(isRTL \? 'فرع'/.test(dd),
    'طباعةُ اللقطة العربيّة هي عينُ البلاغ');
check('③ب والتحذيراتُ كذلك',
    !/activeLoc\.name \|\|/.test(dd),
    'رسالةٌ إنجليزيّةٌ فيها اسمٌ عربيّ');

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) { console.error(`\n✗ أسماءُ المواقع: ${bad.length} إخفاقاً — البناء متوقّف.`); process.exit(1); }
console.log(`\n✅ أسماءُ المواقع بلغةِ الواجهة: ${ok.length} فحوص · صفرُ إخفاق`);
