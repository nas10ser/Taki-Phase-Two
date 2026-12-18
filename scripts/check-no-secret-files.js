/**
 * check-no-secret-files.js — لا مفتاحَ ولا وثيقةَ في المستودع العامّ (v17.30)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 الدرس: ورقةُ حفظ مفتاح النسخ الاحتياطية — يُخرجها `escrow-backup-key.sh`
 *    لتُطبع ثمّ تُحذف — حُفظت PDF في جذر المشروع على ماك ناصر، فدخلت المستودعَ
 *    العامّ مع إيداعٍ لا علاقة له بها (v15.96، ١٢ نوفمبر ٢٠٢٦) وفيها المفتاحُ
 *    الحيُّ بأربع مجموعات (قِيس: المجموعاتُ موصولةً بصمتُها بصمةُ مفتاح الخادم).
 *    ولم يمسكها `.gitignore`: نمطُه `*مفاتيح*` (جمع) والاسمُ «مفتاح» (مفرد).
 *    وبقيت خمسةَ أسابيع حتى رُئيت صدفةً.
 * ⇒ يرفض هذا الحارس ثلاثة أشياء في الشجرة:
 *    ① اسماً يحمل «مفتاح» أو «مفاتيح» أو passphrase.
 *    ② امتدادَ مفتاحٍ أو شهادةٍ أو نسخةٍ أو وثيقة (`.pem` · `.p8` · `.pdf` · …):
 *       ولا PDF في هذا المستودع أصلاً (صفرٌ مقيس)، فوثيقةٌ تظهر فيه دخلت بالخطأ.
 *    ③ نصّاً فيه مفتاحٌ خاصّ (`-----BEGIN … PRIVATE KEY-----`).
 *    وأنماطُ `.gitignore` التي تمنع `git add` من حملها أصلاً (④).
 * 🪤 بلا git (درس v14.80): يمشي الشجرةَ كما هي. على Vercel الشجرةُ هي المستودع،
 *    وعلى جهاز التطوير يمسك الملفَّ **قبل** أن يُودَع — وهناك وقع العيب.
 *    و`محلّي/` و`نسخ-احتياطية/` وحدهما مستثنيان: مكانُ أسرار ناصر المقصود،
 *    والاستثناءُ لا يصحّ إلّا ما دام `.gitignore` يحرسهما (④ يتحقّق من ذلك).
 *    فالعلاجُ عند الرفض نقلُ الملفّ إلى `محلّي/` لا إضافتُه هنا.
 */
const fs = require('fs');
const path = require('path');
const { walk } = require('./lib/walk');

const root = path.join(__dirname, '..');

// مجلّداتٌ لا تُودَع: أسرارُ ناصر (يحرسها `.gitignore`، ④) ومخرجاتُ البناء الأصليّ.
const SKIP_DIRS = [
    'محلّي', 'نسخ-احتياطية',
    'ios/App/Pods', 'ios/App/build', 'ios/DerivedData', 'ios/App/App/public',
    'android/build', 'android/app/build', 'android/.gradle', 'android/app/src/main/assets/public',
];
const skipped = (rel) => SKIP_DIRS.some((d) => rel === d || rel.startsWith(d + path.sep));

const SECRET_NAME = /مفتاح|مفاتيح|passphrase/i;
const SECRET_EXT = /\.(pdf|pem|key|p8|p12|pfx|jks|keystore|mobileprovision|gpg|asc|kdbx|dump)$/i;
const PRIVATE_KEY = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/;
const TEXT_MAX = 2 * 1024 * 1024;

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}`);
    if (!ok && detail) console.log(`      ${detail}`);
    if (ok) pass++; else fail++;
};

console.log('\nلا مفتاحَ ولا وثيقةَ في المستودع العامّ');

const files = walk(root, ['.']).filter((rel) => !skipped(rel));
check(`الشجرةُ مقروءة (${files.length} ملفّاً)`, files.length > 100, 'عددٌ صغيرٌ هكذا يعني أن المشيَ لم يبلغ المستودع');

const MOVE = 'انقله إلى `محلّي/` (لا يُرفع) — وإن كان قد أُودع فهو منشورٌ في تاريخ مستودعٍ عامّ: بدّل السرَّ نفسَه';
const byName = files.filter((rel) => SECRET_NAME.test(path.basename(rel)));
check('① لا اسمَ يحمل «مفتاح» أو «مفاتيح» أو passphrase', byName.length === 0, `${byName.join(' · ')} — ${MOVE}`);
const byExt = files.filter((rel) => SECRET_EXT.test(rel));
check('② ولا مفتاحَ ولا شهادةَ ولا نسخةَ ولا وثيقةَ PDF', byExt.length === 0, `${byExt.join(' · ')} — ${MOVE}`);

const byText = [];
for (const rel of files) {
    const abs = path.join(root, rel);
    let st;
    try { st = fs.statSync(abs); } catch { continue; }
    if (st.size === 0 || st.size > TEXT_MAX) continue;
    const buf = fs.readFileSync(abs);
    if (buf.subarray(0, 8192).includes(0)) continue;   // ثنائيّ: صورةٌ أو خطّ
    if (PRIVATE_KEY.test(buf.toString('utf8'))) byText.push(rel);
}
check('③ ولا نصَّ فيه مفتاحٌ خاصّ', byText.length === 0, `${byText.join(' · ')} — ${MOVE}`);

// ④ الحزامُ الأوّل: `git add` لا يحمل ما يستثنيه `.gitignore` أصلاً.
const ignore = new Set(fs.readFileSync(path.join(root, '.gitignore'), 'utf8')
    .split('\n').map((l) => l.replace(/\s+#.*$/, '').trim()).filter((l) => l && !l.startsWith('#')));
const NEED = ['محلّي/', 'نسخ-احتياطية/', '*مفتاح*', '*مفاتيح*', '*passphrase*', '*.pdf', '*.pem', '*.key', '*.p8', '*.p12', '*.mobileprovision', '*.keystore', '*.jks', '*.gpg', '*.dump'];
const missing = NEED.filter((p) => !ignore.has(p));
check('④ و`.gitignore` يستثنيها قبل أن يبلغها `git add`', missing.length === 0,
    `ناقص: ${missing.join(' · ')} — بلاها يحمل \`git add -A\` الملفَّ صامتاً`);

console.log(`\n${fail ? '❌' : '✅'} المستودعُ العامّ: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
