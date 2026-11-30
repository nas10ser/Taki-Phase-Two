#!/usr/bin/env node
/**
 * مهلةُ «إعادة الحجز» — الدرجُ واحدٌ في ثلاث بيئات، والرسالةُ تُقال بلغةِ بشر.
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 عيبان قِيسا قبل v16.60، كلاهما كان **واقعاً في الإنتاج**:
 *
 *   ① رسالةُ الرفض للمشتري كانت دقائقَ حرفيّة (`arCount(n, MINUTES)`):
 *      مهلةُ أسبوعٍ تُخزَّن ١٠٠٨٠ دقيقة ⇒ «لا يمكنك إعادة الحجز إلّا بعد
 *      **١٠٠٨٠ دقيقة**»، وثلاثةُ أيّام ⇒ «٤٣٢٠ دقيقة». رقمٌ صحيحٌ وصياغةٌ
 *      لا يقولها بشر. وأمرُ ناصر بإضافة «شهر» (٤٣٢٠٠) كان سيجعلها أفظع.
 *
 *   ② والدرجُ نفسُه مكتوبٌ **ثلاث مرّات** لا مرّة: الموقع (`SellerDashboard`)
 *      وتيليجرام (`sellerDeals.askRebook`) وواتساب (`whatsapp.askRebookStep`).
 *      فخيارٌ يُضاف في واحدٍ ويُنسى في الآخرين يُنتج تاجراً يرى في بوته قيمةً
 *      بلا اسم — وهو صنفُ الانحراف الصامت الذي كلّف هذا المشروع مراراً.
 *
 * 🪤 والمقياسُ **تنفيذٌ لا `grep`**: اسمُ الدالّة يختفي بالتصغير، وشرطٌ مكتوبٌ
 *    صحيحاً قد لا يُنادى. فالصياغةُ تُترجَم وتُشغَّل على كلّ قيمةٍ في الدرج.
 * 🪤 ولا يفترض git ولا `dist` — يعمل داخل سلسلة بناء Vercel (أرشيفٌ بلا `.git`).
 */
const cp = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path');
const root = path.join(__dirname, '..');

let pass = 0, fail = 0;
const check = (n, ok, d) => {
    console.log(`${ok ? '  ✓' : '  ✗'} ${n}`);
    if (!ok && d) console.log('      ' + d);
    ok ? pass++ : fail++;
};

console.log('\nمهلةُ إعادة الحجز — الصياغةُ والدرجُ في ثلاث بيئات');

/** 🪤 التعليقُ يُجرَّد قبل أيّ فحصٍ نصّيّ: حارسٌ قرأ تعليقَه هو وقع ٩ مرّات هنا.
 *  والنمطُ يشترط بدايةَ سطرٍ أو `{` قبل `/*` وإلّا ابتلع `accept="image/*"`
 *  وما بعده (عيبُ v16.30: ١٤٬٤٦٧ محرفاً في كتلة واحدة). */
const strip = (s) => s.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/^[ \t]*\/\/.*$/gm, '');

// ── ١) الصياغة: تُترجَم وتُشغَّل، ولا تُعاد كتابتها هنا ────────────────────
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-rbw-'));
let minutesOrLongerGen;
try {
    cp.execFileSync('npx', ['tsc',
        path.join(root, 'src/utils/bookingHold.ts'),
        '--outDir', out, '--module', 'commonjs', '--target', 'es2020',
        '--skipLibCheck', '--esModuleInterop'], { cwd: root, stdio: 'pipe' });
    ({ minutesOrLongerGen } = require(path.join(out, 'bookingHold.js')));
} catch (e) {
    check('ترجمةُ `bookingHold.ts`', false, String(e.stdout || e.message).slice(0, 400));
}

if (typeof minutesOrLongerGen !== 'function') {
    check('`minutesOrLongerGen` مُصدَّرة', false, 'لم تُحمَّل — الصياغةُ غيرُ قابلةٍ للقياس.');
} else {
    // كلُّ قيمةٍ في الدرج، ومعها كاسراتُ الحالات بين الوحدات.
    const EXPECT = [
        [30, '30 دقيقة', '30 minutes'],
        [60, 'ساعة واحدة', 'one hour'],
        [180, '3 ساعات', '3 hours'],
        [360, '6 ساعات', '6 hours'],
        [720, '12 ساعة', '12 hours'],
        [1440, 'يوم واحد', 'one day'],
        [4320, '3 أيام', '3 days'],
        [10080, '7 أيام', '7 days'],      // ① كانت «١٠٠٨٠ دقيقة»
        [43200, '30 يوماً', '30 days'],   // ① «شهر» — كانت ستقول «٤٣٢٠٠ دقيقة»
        // 🪤 وما ليس مضاعفاً تامّاً لا يُرقَّى: «٩٠ دقيقة» ليست «ساعةً ونصفاً»،
        //    و«٢٥ ساعة» ليست «يوماً». بلا هذين يمرّ قاسمٌ كسريّ بلا أن يُرى.
        [90, '90 دقيقة', '90 minutes'],
        [1500, '25 ساعة', '25 hours'],
    ];
    for (const [n, ar, en] of EXPECT) {
        const gotAr = minutesOrLongerGen(n, true);
        const gotEn = minutesOrLongerGen(n, false);
        check(`${n} د ⇐ «${ar}» / «${en}»`,
            gotAr === ar && gotEn === en,
            `المقروء: ar=«${gotAr}» en=«${gotEn}»`);
    }
    // ولا تُنطق دقائقُ خامٌ لأيّ قيمةٍ في الدرج فوق الساعة — جوهرُ العيب ①.
    const raw = [60, 180, 360, 720, 1440, 4320, 10080, 43200]
        .filter(n => /دقيقة|دقائق|minute/.test(minutesOrLongerGen(n, true) + minutesOrLongerGen(n, false)));
    check('لا قيمةَ درجٍ فوق الساعة تُنطق دقائقَ خاماً', raw.length === 0, `تنطقها: ${raw.join(', ')}`);
}

// ── ٢) الدرجُ نفسُه: ٤٣٢٠٠ موجودةٌ في البيئات الثلاث ───────────────────────
const SURFACES = [
    ['الموقع · درجُ لوحة التاجر', 'src/pages/SellerDashboard.tsx', /<option value=\{43200\}>/],
    ['الموقع · اسمُ المختصَر cdLabel', 'src/pages/SellerDashboard.tsx', /m >= 43200 \?/],
    ['تيليجرام · زرُّ الاختيار', 'server/flows/sellerDeals.js', /'xr:m43200'/],
    ['تيليجرام · اسمُ القيمة', 'server/flows/sellerDeals.js', /m === 43200 \? tr\('sd906_rb_1mo'\)/],
    ['واتساب · صفُّ الاختيار', 'server/flows/whatsapp.js', /'wa:adrb:m43200'/],
    ['واتساب · اسمُ القيمة', 'server/flows/whatsapp.js', /rebookCooldown === 43200 \?/],
];
for (const [label, rel, re] of SURFACES) {
    let src = '';
    try { src = strip(fs.readFileSync(path.join(root, rel), 'utf8')); } catch { /* يسقط أدناه */ }
    check(label, re.test(src), `لم يطابق ${re} في ${rel}`);
}

// ومفتاحُ الاسم موجودٌ باللغتين، وإلّا ظهر المفتاحُ نفسُه للتاجر.
try {
    const i18n = JSON.parse(fs.readFileSync(path.join(root, 'server/lib/i18n-data.json'), 'utf8'));
    const k = i18n.sd906_rb_1mo;
    check('مفتاحُ `sd906_rb_1mo` عربيٌّ وإنجليزيّ', !!(k && k.ar && k.en), JSON.stringify(k));
} catch (e) {
    check('قراءةُ i18n-data.json', false, e.message);
}

// 🪤 وسقفُ قائمة واتساب ١٠ صفوفٍ و`sendList` **يقتطع بصمت**: ٨ خيارات +
//    «رجوع» + «إلغاء» = ١٠ بالضبط. صفٌّ تاسعٌ يبتلع «إلغاء» بلا أيّ خطأ.
try {
    const wa = strip(fs.readFileSync(path.join(root, 'server/flows/whatsapp.js'), 'utf8'));
    const body = wa.slice(wa.indexOf('async function askRebookStep'));
    const n = (body.slice(0, body.indexOf('await sendList')).match(/row\('wa:adrb:/g) || []).length;
    check('خياراتُ واتساب ≤ ٨ (وإلّا اقتُطع «إلغاء» بصمت)', n <= 8, `العدد المقروء: ${n}`);
} catch (e) {
    check('قياسُ صفوف واتساب', false, e.message);
}

console.log(`\n${fail === 0 ? '✅' : '❌'} ناجح ${pass} · فاشل ${fail}\n`);
process.exit(fail === 0 ? 0 : 1);
