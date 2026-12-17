#!/usr/bin/env node
/**
 * test-geo-label.js — **الاسمُ يُترجَم بالتنفيذ لا بالنظر** (v17.22)
 * ═══════════════════════════════════════════════════════════════════════════
 * يُشغّل `locLabel` الحقيقيّة على لقطاتٍ **بشكلِ ما تخزّنه القاعدة فعلاً**،
 * ويُثبت: السوقُ يُترجَم · والفرعُ المسمّى باسم مدينته يُترجَم · واسمٌ من
 * عند التاجر يبقى كما كتبه · والعربيّةُ لا تتغيّر أبداً.
 */
process.exitCode = 1;
const { execFileSync } = require('child_process');
const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'node_modules', '.cache-geolabel');
fs.rmSync(OUT, { recursive: true, force: true });
execFileSync('npx', ['tsc', 'src/utils/geoLabel.ts', '--outDir', OUT,
    '--module', 'commonjs', '--target', 'es2020', '--skipLibCheck'], { cwd: ROOT, stdio: 'pipe' });

const { locLabel } = require(path.join(OUT, 'utils/geoLabel.js'));
const { CITIES, LOCATIONS } = require(path.join(OUT, 'data/mock.js'));

const ok = [], bad = [];
const check = (l, pass, hint) => (pass ? ok : bad).push(pass ? l : `${l} — ${hint}`);

// ① سوقٌ من الكتالوج (كما في لقطة عرضِ ناصر)
const mall = LOCATIONS.find(x => x.id === 'baha_mall');
check('① السوقُ يُترجَم من الكتالوج',
    !!mall && locLabel({ name: mall.name, locationId: 'baha_mall' }, false) === mall.nameEn,
    `خرج «${mall ? locLabel({ name: mall.name, locationId: 'baha_mall' }, false) : '؟'}» والمتوقَّع «${mall?.nameEn}»`);

// ② فرعٌ اسمُه اسمُ مدينته — بلا locationId (هكذا تُخزَّن الفروع)
const dammam = CITIES.find(c => c.nameEn === 'Dammam');
check('② والفرعُ المسمّى باسم مدينته يُترجَم',
    !!dammam && locLabel({ name: dammam.name, locationId: null, city: dammam.id }, false) === 'Dammam',
    `خرج «${dammam ? locLabel({ name: dammam.name, locationId: null, city: dammam.id }, false) : '؟'}»`);

// ③ وبـ«ال» أو بدونها سواء
check('②ب ولا يُخطئها فرقُ التعريف',
    !!dammam && locLabel({ name: 'الدمام', city: dammam.id }, false) === 'Dammam'
             && locLabel({ name: 'دمام', city: dammam.id }, false) === 'Dammam',
    'تجريدُ «ال» لا يعمل');

// ④ اسمٌ من عند التاجر لا يُخترَع له مقابل
check('③ واسمٌ كتبه التاجرُ يبقى كما هو',
    locLabel({ name: 'فرع الملك فهد الرئيسي', city: dammam && dammam.id }, false) === 'فرع الملك فهد الرئيسي',
    'تُرجم ما لا نملك له مقابلاً موثّقاً');

// ⑤ وإنجليزيّةٌ محفوظةٌ مع اللقطة تُحترَم
check('④ وإنجليزيّةُ اللقطة تُحترَم',
    locLabel({ name: 'فرعنا', nameEn: 'Our Branch' }, false) === 'Our Branch',
    'تجاهلَ ما كتبه التاجرُ بالإنجليزيّة');

// ⑥ والعربيّةُ لا تتغيّر أبداً
check('⑤ والعربيّةُ تبقى كما خُزّنت',
    locLabel({ name: 'الباحة مول', locationId: 'baha_mall' }, true) === 'الباحة مول'
    && locLabel({ name: 'الدمام', city: dammam && dammam.id }, true) === 'الدمام',
    'تغيّرت الواجهةُ العربيّة — وهي ليست محلَّ الشكوى');

// ⑦ ولا ينهار على لقطةٍ ناقصة
check('⑥ ولا ينهار على لقطةٍ ناقصة',
    locLabel(null, false) === '' && locLabel({}, false) === '' && locLabel({ name: '' }, false) === '',
    'انهيارٌ على بياناتٍ قديمة');

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) { console.error(`\n✗ ترجمةُ أسماء المواقع: ${bad.length} إخفاقاً.`); process.exit(1); }
console.log(`\n✅ ترجمةُ أسماء المواقع: ${ok.length} فحوص بالتنفيذ · صفرُ إخفاق`);
process.exitCode = 0;
