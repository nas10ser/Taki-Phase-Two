#!/usr/bin/env node
/**
 * inject-version.js — تعرف الصفحةُ أيَّ إصدارٍ هي (v17.37)
 *
 * تكتب في `dist/index.html` إصدارَ `CACHE_NAME` من `dist/sw.js` المبنيّة معها: `<meta name="taki-version">`.
 * وتقارنه `src/sw-cleanup.ts` بما على الخادم الآن، فتعرف أصدرت نسخةٌ أحدثُ أم لا.
 *
 * في الصفحة لا في الكود: الصفحةُ تُجلب من الشبكة عند كلّ فتح وهي التي تُسمّي حزمَها، فإصدارُها إصدارُهم. ويُقرأ من
 * `sw.js` المبنيّة فلا رقمَ ثالثَ يُكتب باليد مع كلّ نشرةٍ ويُنسى.
 *
 * الاستعمال: node scripts/inject-version.js [مجلّد البناء]   (الافتراضي dist)
 */
const fs = require('fs');
const path = require('path');

const DIST = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist'));
const page = path.join(DIST, 'index.html');
const stop = (why) => { console.error(`❌ inject-version: ${why}`); process.exit(1); };

for (const f of [page, path.join(DIST, 'sw.js')]) if (!fs.existsSync(f)) stop(`لم أجد ${f} — هل جرى البناء؟`);

const versions = new Set([...fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8').matchAll(/taki-cache-v(\d+\.\d+)/g)].map((m) => m[1]));
if (versions.size !== 1) stop(`في sw.js المبنيّة ${versions.size} إصدارات (${[...versions].join(' · ')}) — والمطلوبُ واحد.`);
const [version] = versions;

const TAG = /<meta name="?taki-version"?[^>]*>/gi;
const html = fs.readFileSync(page, 'utf8').replace(TAG, '');   // بناءٌ متكرّرٌ يُبقي وسمَ سابقه
if (html.split('</head>').length !== 2) stop('لا `</head>` واحدةً في الصفحة — تعمل هذه الخطوةُ بعد fix-head-tags.js.');
fs.writeFileSync(page, html.replace('</head>', () => `<meta name="taki-version" content="${version}"></head>`));

const written = fs.readFileSync(page, 'utf8').match(TAG) || [];
if (written.length !== 1 || !written[0].includes(`"${version}"`)) stop(`الوسمُ لم يُكتب كما يجب: ${written.join(' ')}`);
console.log(`✅ الصفحةُ تعرف إصدارَها: ${version}`);
