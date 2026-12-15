#!/usr/bin/env node
/**
 * check-built-env.js — **الحزمةُ المبنيّة تحمل عنوانَ القاعدة فعلاً** (v17.10)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **وُلد من رفضِ أبل 2.1(a)، والسببُ الحقيقيُّ الذي ظهر على جهاز ناصر:**
 *    `Error: [TAKI] Missing Supabase environment variables` — أي أن حزمة
 *    التطبيق بُنيت بـ`SUPABASE_URL = ""`، فيرمي `supabaseClient` **عند
 *    الاستيراد**، فلا يُركَّب رياكت، فيبقى «مؤشّرٌ يدور بلا نهاية».
 *
 *    والسلسلةُ كاملةً، مقيسةً بالتنفيذ:
 *    ① سيرُ GitHub يمرّر `SUPABASE_URL: ${{ vars.SUPABASE_URL }}` — ومتغيّرٌ
 *       غيرُ مضبوطٍ يُنتج **سلسلةً فارغة ويُنشئ المتغيّر**.
 *    ② `native-env.js` يراه falsy فيكتب القيمةَ في `.env` ويظنّ أنه عالجها.
 *    ③ `check-env.js` كان يقرأ `process.env[k] || fromDotenv[k]` — و`||`
 *       تتخطّى الفراغَ إلى `.env` ⇒ **أخضرُ كاذب**.
 *    ④ و**Parcel** يقرأ عبر `dotenv`، و`dotenv` **لا يدهس متغيّراً موجوداً
 *       ولو كان فارغاً** ⇒ يُدرج `const u = ""`.
 *    (قِيس ببناءٍ حقيقيّ: بالفارغ ⇒ `""`؛ وبلا المتغيّر ⇒ قيمةُ `.env`.)
 *
 * ── ولماذا هذا الحارسُ رغم إصلاح ①–③ ───────────────────────────────────────
 *    تلك إصلاحاتُ **نيّة**، وهذا فحصُ **مُخرَج**. أيُّ سببٍ جديدٍ يُفرغ العنوان
 *    (إعدادٌ، نسخةُ Parcel، متغيّرٌ يُدهس في مكانٍ آخر) يسقط هنا — ولا يصل
 *    جهازَ مستخدمٍ حزمةٌ بلا قاعدة. **اقرأ ما خرج، لا ما نويت.**
 *
 * 🪤 ويُقرأ **العقدُ الصريح** `dist/index.html` لا اصطلاحُ تسميةٍ: `dist`
 *    يحتفظ بحزمٍ قديمة، وفحصُ «أحدثِ ملفّ» يقيس بناءَ الأمس (درس v14.86).
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

// 🪤 ونسخةٌ ثانيةٌ من قارئِ الأسبقيّة تنحرف عند أوّل تعديل — فهو في
//    `scripts/lib/parcelEnv.js` وحده، ويستعمله `native-sync.js` أيضاً.
const { read: resolveVar } = require('./lib/parcelEnv');

const url = resolveVar('SUPABASE_URL').trim();
const key = resolveVar('SUPABASE_ANON_KEY').trim();
const fail = (msg, why) => {
    console.error(`\n❌ البناء متوقّف: الحزمةُ المبنيّة بلا قاعدة\n\n   • ${msg}`);
    if (why) console.error(`     ${why}`);
    console.error('\n   لماذا يوقف البناء: حزمةٌ بلا عنوانِ قاعدةٍ ترمي عند أوّل استيراد،');
    console.error('   فلا يُركَّب رياكت ويبقى المستخدمُ أمام مؤشّرٍ يدور — وهو نصُّ رفضِ أبل 2.1(a).\n');
    process.exit(1);
};

if (!url) fail('`SUPABASE_URL` فارغٌ وقت البناء.', 'متغيّرُ بيئةٍ موجودٌ وفارغٌ يغلب `.env` عند Parcel.');
if (!key) fail('`SUPABASE_ANON_KEY` فارغٌ وقت البناء.');

let host;
try { host = new URL(url).hostname; } catch { fail(`\`SUPABASE_URL\` ليس عنواناً صالحاً.`); }

const indexHtml = path.join(DIST, 'index.html');
if (!fs.existsSync(indexHtml)) fail('لا `dist/index.html` — لم يُبنَ شيء.');
const html = fs.readFileSync(indexHtml, 'utf8');

// العقدُ الصريح: حزمُ الدخول كما تُسمّيها الصفحةُ نفسُها.
const entries = [...html.matchAll(/<script[^>]+src=["']?\/?([A-Za-z0-9_.-]+\.[a-f0-9]{8}\.js)/g)].map(m => m[1]);
if (!entries.length) fail('لم أجد أيَّ حزمةِ دخولٍ في `dist/index.html`.');

const found = { host: null, key: null };
for (const e of entries) {
    const p = path.join(DIST, e);
    if (!fs.existsSync(p)) continue;
    const js = fs.readFileSync(p, 'utf8');
    if (!found.host && js.includes(host)) found.host = e;
    // المفتاحُ عامّ، ومع ذلك يُقاس بمقطعٍ منه لا بطبعه كاملاً.
    if (!found.key && js.includes(key.slice(0, 24))) found.key = e;
}

if (!found.host) fail(`حزمُ الدخول لا تحمل «${host}».`, `فُحصت: ${entries.join(' · ')}`);
if (!found.key) fail('حزمُ الدخول لا تحمل المفتاحَ العامّ.', `فُحصت: ${entries.join(' · ')}`);

console.log(`✅ الحزمةُ المبنيّة تحمل القاعدة: ${host} (في ${found.host}) · والمفتاحُ في ${found.key}`);
