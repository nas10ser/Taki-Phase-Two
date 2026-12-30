#!/usr/bin/env node
/**
 * inject.js — يبني مسبارَ الطباعة ويحقنه في نسخة التطبيق المنقولة إلى المحاكي وحده (v17.41)
 *
 *   node touchprobe/inject-reader.js ios/App/App/public
 *   node touchprobe/inject-reader.js android/app/src/main/assets/public
 *
 * 🪤 المدخلُ صفحةٌ (`app.html`) لا ملفُّ كود: من ملفّ كودٍ يُخرج Parcel نصّاً تقليديّاً يبحث عن عنوانه بنمط
 *    `https?|file|ftp`، و`capacitor://localhost` ليس منها — فطُلبت ملفّاتُه من جذر التطبيق وسقط كلُّ نداءِ طباعةٍ على
 *    آيفون **قبل أن يبلغ الملحق** (قِيس ٢٤ ديسمبر على آيفون وآيباد: العيبُ في المسبار لا في التطبيق). والتطبيقُ
 *    المشحون وحداتٌ بـ`import()` المتصفّح نفسِه، فيُشترط ذلك هنا قبل أن يُبنى شيء.
 */
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const stop = (why) => { console.error(`❌ ${why}`); process.exit(1); };

const pub = process.argv[2] ? path.resolve(process.argv[2]) : '';
const page = path.join(pub, 'index.html');
if (!pub || !fs.existsSync(page)) stop('الاستعمال: node touchprobe/inject-reader.js <مجلّدُ الواجهة داخل التطبيق> (وفيه index.html)');

const out = path.join(pub, 'reader-probe');
execFileSync('npx', ['parcel', 'build', 'touchprobe/reader.html', '--dist-dir', out, '--public-url', '/reader-probe/', '--no-source-maps'],
    { cwd: ROOT, stdio: 'inherit' });

const entry = (/<script[^>]*\bsrc=["']?(\/reader-probe\/[^"'\s>]+\.js)/.exec(fs.readFileSync(path.join(out, 'reader.html'), 'utf8')) || [])[1];
if (!entry) stop('لا وسمَ سكربتٍ في صفحة المسبار المبنيّة');
const code = fs.readdirSync(out).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(out, f), 'utf8'));
if (code.some((s) => s.includes('Failed to fetch dynamically imported module'))) stop('المسبارُ بُني بمُحمِّلٍ تقليديّ — لن يجد ملفّاته داخل تطبيق آيفون');
if (!code.some((s) => /\bimport\(/.test(s))) stop('لا `import()` في المسبار: لم يعد يشبه ما يُشحن');

const html = fs.readFileSync(page, 'utf8');
if (!/<body[\s>]/i.test(html)) stop(`لا <body> في ${page}`);
const tag = `<script type="module" src="${entry}"></script>`;
// المُصغِّرُ يحذف `</body>` (وسمٌ اختياريّ) — فإن غاب أُلحق بآخر الصفحة.
fs.writeFileSync(page, html.includes('</body>') ? html.replace('</body>', () => `${tag}</body>`) : `${html.trimEnd()}\n${tag}\n`);
console.log(`✓ حُقن المسبار: ${entry}`);
