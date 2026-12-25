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
// v17.25 — ومُترجِمُ أخطاء الحفظ: يُقاس عقدُه مع رسالة حارس القاعدة بالتشغيل
const PE   = path.join(ROOT, 'src', 'utils', 'publishError.ts');
const MIG  = path.join(ROOT, 'supabase', 'migrations', 'v17_25_windows_days_or_date.sql');
const MIG85 = path.join(ROOT, 'supabase', 'migrations', 'v16_85_windows_not_with_hours.sql');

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
    execFileSync('npx', ['tsc', SRC, PE, '--outDir', OUT, '--module', 'commonjs',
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
if (web.windowsLabel(mk([['22:00', '24:00']]), true) !== '10:00 م – 12:00 ص') { console.error(`❌ الموقع يقول عن 22:00–24:00 «${web.windowsLabel(mk([['22:00', '24:00']]), true)}»`); bad++; }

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

// ⑤ التكرارُ مع «بالأيام» و«بالتاريخ» وحدهما (v17.25 · أمرُ ناصر) — يُنفَّذ لا يُقرأ.
//    🪤 قائمةُ سماح: أيُّ نوعٍ يُضاف لاحقاً يبقى بلا تكرارٍ حتى يُقرَّر عمداً.
for (const [t, want] of [
    ['duration', true], ['date', true],
    ['hours', false], ['stock', false],
    [null, false], [undefined, false], ['', false], ['Duration', false], [' date', false],
]) {
    checked++;
    const got = web.windowsAllowed(t);
    if (got !== want) { console.error(`❌ windowsAllowed(${JSON.stringify(t)}) ⇒ ${got} والمطلوب ${want}`); bad++; }
}

// ⑥ عقدُ الرسالة بين حارس القاعدة والموقع — بالتشغيل.
//    🪤 الرسالةُ تُقرأ من **جسم الدالّة** في الهجرة لا من نسخةٍ هنا: نسخةٌ هنا
//       تبقى خضراءَ وإن تغيّرت الرسالةُ الحقيقيّة.
let pe = null;
for (const p of [path.join(OUT, 'utils', 'publishError.js'), path.join(OUT, 'publishError.js')]) {
    if (fs.existsSync(p)) { pe = require(p); break; }
}
const guardMsg = (file, hint) => {
    const sql = fs.readFileSync(file, 'utf8');
    const fn = (sql.match(/CREATE OR REPLACE FUNCTION public\.tr_guard_deal_daily_windows\(\)[\s\S]*?\$fn\$;/) || [''])[0];
    const m = fn.match(new RegExp(`RAISE EXCEPTION '([^']+)'\\s*USING ERRCODE = 'P0001', HINT = '${hint}'`));
    return m ? m[1] : null;
};
const msg25 = guardMsg(MIG, 'windows_need_days_or_date');
const msg85 = guardMsg(MIG85, 'windows_vs_hours');
const WANT_AR = /التكرار اليوميّ يعمل مع الانتهاء «بالأيام» أو «بالتاريخ» فقط/;
const WANT_EN = /Daily repeat works only with “By Days” or “By Date”/;
if (!pe || typeof pe.publishErrorMessage !== 'function') {
    console.error('❌ publishError.ts لم يُترجَم — عقدُ الرسالة غيرُ مقيس'); bad++;
} else if (!msg25 || !msg85) {
    console.error(`❌ لم تُقرأ رسالةُ الحارس من الهجرة (v17.25: ${!!msg25} · v16.85: ${!!msg85})`); bad++;
} else {
    for (const [why, raw, rtl, want] of [
        ['رسالةُ v17.25 مع مفتاحها',             `P0001 ${msg25} windows_need_days_or_date`, true,  WANT_AR],
        ['رسالةُ v17.25 وحدها (ضاع المفتاح)',    `P0001 ${msg25} `,                         true,  WANT_AR],
        ['المفتاحُ وحده (نصٌّ لا يُعرف)',          'P0001 rejected windows_need_days_or_date', true,  WANT_AR],
        ['رسالةُ v17.25 بالإنجليزيّة',            `P0001 ${msg25} windows_need_days_or_date`, false, WANT_EN],
        ['خادمٌ على v16.85 بعدُ',                  `P0001 ${msg85} windows_vs_hours`,          true,  WANT_AR],
    ]) {
        checked++;
        const out = pe.publishErrorMessage(raw, rtl) || '';
        if (!want.test(out)) { console.error(`❌ ${why} ⇒ «${out.slice(0, 70) || 'null'}»`); bad++; }
    }
    // 🪤 ولا يبتلع الفرعُ الجديد رسائلَ الشكل: لكلٍّ منها جملتُه الصحيحة
    for (const shape of ['فعّلتَ التكرارَ اليوميَّ بلا أيّ فترة.',
                         'وقتُ نهاية الفترة يجب أن يكون بعد بدايتها — ومنتصفُ الليل يُكتب 24:00.']) {
        checked++;
        const out = pe.publishErrorMessage(`P0001 ${shape} bad_daily_windows`, true);
        if (out !== null) { console.error(`❌ رسالةُ شكلٍ ابتُلعت: «${shape}» ⇒ «${out.slice(0, 50)}»`); bad++; }
    }
    // 🪤 ورسالةُ الرفض لا تُطابق أنماطَ إعادة المحاولة في `dealRepository.save`:
    //    تلك تُعيد الحفظَ **بلا أعمدة** إن ذكر الخطأُ اسمَها — فيصير الرفضُ حفظاً ناقصاً.
    const repo = fs.readFileSync(path.join(ROOT, 'src', 'repositories', 'dealRepository.ts'), 'utf8');
    const retries = [...repo.matchAll(/if \(error && \/(.+?)\/([a-z]*)\.test\(error\.message/g)]
        .map(m => new RegExp(m[1], m[2]));
    checked++;
    if (retries.length < 3) { console.error(`❌ أنماطُ إعادة المحاولة: وُجد ${retries.length} والمعروف ٣ — المرساةُ ضاعت`); bad++; }
    for (const re of retries) {
        if (re.test(msg25)) { console.error(`❌ رسالةُ الحارس تُطلق إعادةَ المحاولة ${re} فيُحفظ العرضُ ناقصاً`); bad++; }
    }
}

fs.rmSync(OUT, { recursive: true, force: true });

if (bad) { console.error(`\n❌ نافذةُ العرض: ${bad} انحرافاً.`); process.exit(1); }
console.log(`✅ نافذةُ العرض: ${checked} تحقّقاً — التسميةُ متطابقة، منتصفُ الليل صحيحٌ في الطرفين، حدودُ الدقيقة مضبوطة، والفخُّ مرفوض، والتكرارُ مع «بالأيام»/«بالتاريخ» وحدهما، ورسالةُ القاعدة يعرفها الموقع.`);
