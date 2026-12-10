#!/usr/bin/env node
/**
 * test-deal-window-parity.js — نافذةُ العرض: نسختان لا ثلاث (v16.83)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🟢 **التقييمُ في مكانٍ واحد**: `public.store_is_open` في القاعدة. المشغّلُ
 *    على `bookings` يَمنع، و`bot_book_deal` تُرجع `deal_window_closed`. والبوتُ
 *    لا يُقيّم وقتاً إطلاقاً — كان سيصير نسخةً رابعةً بلا مُنادٍ، فحُذفت.
 *    (قِيس: `server/lib/hours.js` كلُّه مُنسّقات، و`statusText(os)` تستقبل
 *     حالةً حسبتها القاعدة.)
 *
 * فالمكرَّرُ شيئان فقط، وهذا الفحصُ يَحرسهما:
 *   ① **التسمية** — «9:00 ص – 2:00 م · 7:00 م – 12:00 ص» في الموقع والبوت.
 *   ② **المُقيِّمُ في الواجهة** (`getShopStatus`) مقابلَ القاعدة — ويُقاس بمقارنة
 *      قرارِ الموقع بقرارِ `store_is_open` على نفس اللحظات (في فحصٍ منفصلٍ على
 *      الخادم؛ هنا نحرس حدودَ الدقيقة والفخَّ المقيس).
 *
 * 🪤 ولا يُقاس بـ`grep`: منطقُ وقتٍ لا يُفحص بالنظر — يُترجَم ثمّ **يُنفَّذ**.
 */
const { execFileSync } = require('child_process');
const fs   = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT  = path.join(ROOT, 'node_modules', '.cache-deal-window');
const SRC  = path.join(ROOT, 'src', 'utils', 'dealWindow.ts');

const mk = (shifts) => {
    const days = {};
    for (let d = 0; d < 7; d++) days[String(d)] = shifts.map(s => [s[0], s[1]]);
    return { enabled: true, days };
};

const SHAPES = [
    ['مثالُ ناصر: ٩ص–٢م و٧م–١٢ص', mk([['09:00', '14:00'], ['19:00', '24:00']])],
    ['فترةٌ واحدة: ٩ص–٢م',          mk([['09:00', '14:00']])],
    ['منتصفُ الليل وحده: ٢٢–٢٤',    mk([['22:00', '24:00']])],
    ['الظهرُ لا منتصفُ الليل',       mk([['06:00', '12:00']])],
    ['يومٌ واحدٌ فقط (الثلاثاء)',   { enabled: true, days: { '2': [['08:00', '12:00']] } }],
    ['مطفأة',                        { enabled: false, days: { '0': [['09:00', '14:00']] } }],
    ['فارغة',                        null],
];

function build() {
    fs.rmSync(OUT, { recursive: true, force: true });
    execFileSync('npx', ['tsc', SRC, '--outDir', OUT, '--module', 'commonjs',
        '--target', 'es2022', '--lib', 'es2022', '--skipLibCheck'], { cwd: ROOT, stdio: 'pipe' });
    for (const p of [path.join(OUT, 'utils', 'dealWindow.js'), path.join(OUT, 'dealWindow.js')]) {
        if (fs.existsSync(p)) return p;
    }
    throw new Error('لم يُعثر على مخرَج الترجمة');
}

let web;
try { web = require(build()); }
catch (e) {
    console.error('❌ تعذّرت ترجمةُ dealWindow.ts:\n' + ((e.stdout || e.stderr || e.message || '').toString().slice(0, 900)));
    process.exit(1);
}
const H = require(path.join(ROOT, 'server', 'lib', 'hours.js'));

let bad = 0, checked = 0;

// ① التسميةُ متطابقةٌ حرفاً — وهي الشيءُ الوحيدُ المكرَّر
for (const [name, dw] of SHAPES) {
    const a = web.windowsLabel(dw, true);
    const b = H.windowLabel(dw);
    checked++;
    if (a !== b) { console.error(`❌ [${name}] التسمية: الموقع «${a}» ≠ البوت «${b}»`); bad++; }
    if (web.hasWindows(dw) !== H.hasWindows(dw)) {
        console.error(`❌ [${name}] «مضبوطة؟» تختلف: ${web.hasWindows(dw)} ≠ ${H.hasWindows(dw)}`);
        bad++;
    }
}

// ② منتصفُ الليل لا يُقال ظهراً — الفخُّ الذي يَقلب المعنى بلا أن يكسر شيئاً
if (H.fmtClock('24:00') !== '12:00 ص') { console.error(`❌ البوت يقول عن 24:00 «${H.fmtClock('24:00')}»`); bad++; }
if (H.fmtClock('12:00') !== '12:00 م') { console.error(`❌ البوت يقول عن 12:00 «${H.fmtClock('12:00')}»`); bad++; }
if (web.fmtWindowClock('24:00', true) !== '12:00 ص') { console.error('❌ الموقع يُخطئ منتصفَ الليل'); bad++; }

// ③ حدودُ الدقيقة في مُقيِّم الواجهة: مفتوحٌ عند البداية، مغلقٌ عند النهاية
const DW = mk([['09:00', '14:00'], ['19:00', '24:00']]);
const at = (h, m) => new Date(Date.UTC(2026, 11, 10, h - 3, m, 0)); // بتوقيت الرياض
for (const [h, m, want, why] of [
    [9, 0, true,  'لحظةَ البداية مفتوح'],
    [8, 59, false, 'قبلَ البداية بدقيقة مغلق'],
    [13, 59, true, 'قبلَ النهاية بدقيقة مفتوح'],
    [14, 0, false, 'لحظةَ النهاية مغلق'],
    [19, 0, true,  'الفترةُ الثانية تفتح'],
    [23, 59, true, 'قبلَ منتصف الليل بدقيقة مفتوح'],
    [16, 0, false, 'بين الفترتين مغلق'],
]) {
    const st = web.dealWindowState(DW, true, at(h, m));
    checked++;
    if (st.open !== want) { console.error(`❌ ${why} (${h}:${String(m).padStart(2,'0')}) ⇒ ${st.open}`); bad++; }
}

// ④ المدقّقُ يرفض ما يُنتج عرضاً لا يُحجز أبداً — نفسُ قواعدِ القاعدة
for (const [shifts, shouldFail, why] of [
    [[['19:00', '00:00']], true,  'نهايةٌ 00:00 (الفخُّ المقيس: لا تفتح أبداً)'],
    [[['19:00', '24:00']], false, '24:00 صحيحة'],
    [[['09:00', '14:00'], ['10:00', '12:00']], true, 'فترتان متداخلتان'],
    [[['09:00', '14:00'], ['19:00', '24:00']], false, 'مثالُ ناصر الكامل'],
    [[], true, 'صفرُ فترات'],
    [[['14:00', '09:00']], true, 'نهايةٌ قبل البداية'],
]) {
    const err = web.windowsError(shifts, true);
    checked++;
    if (!!err !== shouldFail) { console.error(`❌ المدقّق: «${why}» ⇒ ${err || 'مقبول'}`); bad++; }
}

fs.rmSync(OUT, { recursive: true, force: true });

if (bad) { console.error(`\n❌ نافذةُ العرض: ${bad} انحرافاً.`); process.exit(1); }
console.log(`✅ نافذةُ العرض: ${checked} تحقّقاً — التسميةُ متطابقة، منتصفُ الليل صحيحٌ في الطرفين، حدودُ الدقيقة مضبوطة، والفخُّ مرفوض.`);
