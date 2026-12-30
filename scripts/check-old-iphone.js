#!/usr/bin/env node
/**
 * check-old-iphone.js — ملفٌّ لا يقرؤه آيفون القديم شاشةٌ بيضاء (v17.54)
 * ══════════════════════════════════════════════════════════════════
 * سفاري يقرأ الملفَّ كلَّه قبل أن يشغّل منه سطراً، فصياغةٌ واحدةٌ لا يعرفها تردّه كاملاً: لا صفحةَ ولا رسالة. وقد وقع بنظرةٍ
 * خلفيّةٍ واحدة في كاشف ادّعاء السعر، وهي من iOS 16.4 والتطبيقُ معروضٌ من iOS 15.
 *
 * 🪤 Parcel لا يبدّل التعابيرَ النمطيّة مهما كانت `browserslist` ⇒ يُفحص ما يُشحن لا المصدر، وتدخل فيه مكتباتُ غيرنا.
 * 🪤 ويُنادى بعد `copy-static.js` فيشمل `sw.js`. ومجلّدُ `models/` خارجه: يُنزَّل عند الحاجة، وتعذّرُه مكتوبٌ في موضعه.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { walk } = require('./lib/walk');

const dist = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist'));
const TOO_NEW = [
    ['نظرةٌ خلفيّة في تعبيرٍ نمطيّ (iOS 16.4)', /\(\?<[=!]/],
    ['كتلةُ static في صنف (iOS 16.4)', /\bstatic\s*\{/],
];
if (!['/(?<!a)b/', 'x("(?<=a)b")', 'class A{static{f()}}'].every((s) => TOO_NEW.some(([, re]) => re.test(s))) || TOO_NEW.some(([, re]) => re.test('/(?<name>a)(?!b)/;class A{static f(){}}'))) {
    console.error('✗ الحارسُ نفسُه معطوب: لا يميّز ما يبحث عنه.');
    process.exit(1);
}
if (!fs.existsSync(path.join(dist, 'index.html'))) {
    console.error('✗ لا يوجد dist — يُنادى هذا الفحص بعد البناء.');
    process.exit(1);
}

const files = walk(dist, ['.'], /\.(js|mjs|html)$/).map((f) => path.normalize(f)).filter((f) => !f.startsWith('models' + path.sep));
const found = [];
for (const file of files) {
    const text = fs.readFileSync(path.join(dist, file), 'utf8');
    for (const [what, re] of TOO_NEW) {
        const at = text.search(re);
        if (at >= 0) found.push(`${file}: ${what} — …${text.slice(Math.max(0, at - 30), at + 40).replace(/\s+/g, ' ')}…`);
    }
}
if (found.length) {
    console.error('❌ في الموقع ما لا يقرؤه آيفون أقدم من iOS 16.4، فتبقى شاشتُه بيضاء:');
    found.forEach((f) => console.error('   ' + f));
    process.exit(1);
}
if (files.length < 50) { console.error(`✗ لم أجد إلّا ${files.length} ملفّاً: البناءُ ناقص.`); process.exit(1); }
console.log(`✅ ${files.length} ملفّاً يقرؤها آيفون القديم`);
