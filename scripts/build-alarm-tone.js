#!/usr/bin/env node
/**
 * build-alarm-tone.js — إنذارُ الطلب الجديد: نغمةٌ **مختلفة** لا تكرارٌ لنغمة الإشعار
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 أمرُ ناصر (٣٠ نوفمبر ٢٠٢٦): «أريد نظامَ إشعارٍ طبيعيّ كجميع التطبيقات
 *    العالمية — عدا وقتَ التأكيد والإتمام أو الإلغاء، النغمةُ تتكرّر فقط».
 *    وقبلَه: «رغم وجود ٣ إشعارات إلّا أن صوت النغمة تكرّر ٥ مرّات».
 *
 * 🔴 والسببُ مقيس، وهو **خطأُ تصميمٍ منّي في v16.58**: كان هذا السكربت يبني
 *    الإنذارَ من `notify.mp3` نفسِها (رنّة + فسحة × ٥). أي أن صوتَ «طلبٌ
 *    ينتظرك» وصوتَ «وصلك إشعار» **متطابقان حرفاً بحرف**. فالتاجرُ لا يستطيع
 *    التفريق، ويَعُدّ رنّاتِ الإنذار المتكرّرةَ على أنها «نغمةُ الإشعار
 *    تكرّرت» — وهو بالضبط ما بلّغ عنه. ولا يُصلح ذلك ضبطُ عدّادٍ ولا مهلة:
 *    ما دام الصوتان واحداً فالعدُّ سيبقى ملتبساً أبداً.
 *
 * ⇒ الإشعارُ يبقى كما هو: **رنّةٌ واحدةٌ قصيرة** كأيّ تطبيق.
 *   والإنذارُ يصير **نغمةً صاعدةً من نَبرتين** (لا إلى ... لا تشبه الإشعارَ في
 *   شيء)، فتُقرأ بالأذن فوراً: «هذا ليس إشعاراً — شيءٌ ينتظرك».
 *
 * 🪤 ولا يُبنى بنغمةٍ متّصلةٍ بلا فسحة: الناتجُ أزيزٌ لا تنبيه.
 * 🪤 ويُطابَق الترميزُ ترميزَ `notify.mp3` حرفياً (mp3 · أحاديّ · ٤٤٫١ ك.هرتز)
 *    وتُضبط الذروةُ على مستواها المقيس (‎-6.1 dB) فلا يكون أعلى منها فيُفزع،
 *    ولا أخفتَ فيضيع.
 * 🪤 ولماذا ملفٌّ يُلفّ بذاته لا `setInterval`: كروم **يُبطّئ المؤقّتاتِ في
 *    التاب الخلفيّ** إلى نحو واحدةٍ في الدقيقة — أي يخنق الإنذارَ في اللحظة
 *    التي يكون التاجرُ فيها مشغولاً بشاشةٍ أخرى. وتشغيلُ الوسائط لا يُبطّأ.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..');
// 🪤 `notify.mp3` لم تَعُد مصدرَ الإنذار (v16.64) — الإنذارُ يُولَّد نغمةً
//    مستقلّة. ويبقى مرجعاً للترميز والذروة وحدهما.
const SRC = path.join(root, 'notify.mp3');
const OUT = path.join(root, 'order-alarm.mp3');

/** فسحةُ الصمت بين دورتين — محسوسةٌ كإيقاعٍ ولا تُسمع سكوتاً. */
const GAP_S = 0.8;
/** دوراتٌ في الملفّ — وأيُّ أقصرَ يُسمع حدُّ اللفّ. */
const CYCLES = 5;
/** نَبرتان صاعدتان: لا (٨٨٠) ثمّ ري (١١٧٥) — بُعدٌ صاعدٌ يُقرأ «انتبه». */
const F1 = 880, F2 = 1175;
/** طولُ كلّ نَبرة — مجموعُهما ≈ طولُ رنّة الإشعار، فلا يطول الإنذار فيُزعج. */
const NOTE_S = 0.18;
/** ذروةُ `notify.mp3` المقيسة — يُطابَق فلا يعلو الإنذارُ على الإشعار. */
const PEAK_DB = -6.1;

const check = process.argv.includes('--check');

if (check) {
    if (!fs.existsSync(OUT)) {
        console.error('❌ `order-alarm.mp3` غيرُ موجود — شغّل: node scripts/build-alarm-tone.js');
        process.exit(1);
    }
    const size = fs.statSync(OUT).size;
    // 🪤 يُقاس **المحتوى** لا الوجود: ملفٌّ فارغٌ أو مقطوعٌ يمرّ من فحص الوجود.
    const head = fs.readFileSync(OUT).subarray(0, 4);
    const isMp3 = (head[0] === 0xFF && (head[1] & 0xE0) === 0xE0)
        || (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33);   // ID3
    if (!isMp3 || size < 8000) {
        console.error(`❌ \`order-alarm.mp3\` ليس mp3 سليماً (${size} بايت)`);
        process.exit(1);
    }
    const LOCKP = path.join(root, 'scripts', 'alarm-tone.lock.json');
    let lock = null;
    try { lock = JSON.parse(fs.readFileSync(LOCKP, 'utf8')); } catch { /* يسقط أدناه */ }
    if (!lock || !lock.sha256) {
        console.error('❌ قفلُ الإنذار مفقود — شغّل: node scripts/build-alarm-tone.js');
        process.exit(1);
    }
    const now = require('crypto').createHash('sha256').update(fs.readFileSync(OUT)).digest('hex');
    if (now !== lock.sha256) {
        console.error('❌ `order-alarm.mp3` ليس ناتجَ هذا المولّد (بصمةٌ مختلفة).');
        console.error('   وهذا بالضبط ما يمنع عودةَ العيب: إنذارٌ أُعيد بناؤه من `notify.mp3`');
        console.error('   يصير نفسَ صوتِ الإشعار، والبايتاتُ تختلف فلا تكشفه مقارنةٌ بايتيّة.');
        process.exit(1);
    }
    if (lock.f1 === lock.f2) {
        console.error('❌ نَبرتا الإنذار متساويتان — لا يُفرَّق بينه وبين الإشعار.');
        process.exit(1);
    }
    console.log(`✅ إنذارُ الطلب: ${(size / 1024).toFixed(1)} ك.ب · نَبرتان ${lock.f1}→${lock.f2} · بصمةٌ مطابقة`);
    process.exit(0);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-alarm-'));
const cycle = path.join(tmp, 'cycle.mp3');
try {
    // ① دورةٌ واحدة: نَبرةٌ صاعدةٌ من نغمتين + فسحة.
    //    🪤 `sine` تبدأ وتنتهي فجأةً فيُسمع «طقّ» — فتُلفّ كلُّ نَبرةٍ
    //       بـ`afade` دخولاً وخروجاً. وبلا ذلك يُسمع الإنذارُ معطوباً.
    const n = NOTE_S.toFixed(3);
    const fade = (d) => `afade=t=in:st=0:d=0.012,afade=t=out:st=${(d - 0.04).toFixed(3)}:d=0.04`;
    const buildCycle = (gainDb) => execFileSync('ffmpeg', ['-y',
        '-f', 'lavfi', '-i', `sine=frequency=${F1}:duration=${n}:sample_rate=44100`,
        '-f', 'lavfi', '-i', `sine=frequency=${F2}:duration=${n}:sample_rate=44100`,
        '-filter_complex',
        `[0:a]${fade(NOTE_S)}[a];[1:a]${fade(NOTE_S)}[b];`
        + `[a][b]concat=n=2:v=0:a=1[t];`
        + `[t]volume=${gainDb.toFixed(2)}dB,apad=pad_dur=${GAP_S}[out]`,
        '-map', '[out]',
        '-c:a', 'libmp3lame', '-b:a', '48k', '-ar', '44100', '-ac', '1', cycle],
        { stdio: 'pipe' });
    /** الذروةُ المقيسة لملفّ — بـffmpeg نفسِه، لا بتقدير. */
    const peakOf = (f) => {
        const out = String(execFileSync('ffmpeg',
            ['-i', f, '-af', 'volumedetect', '-f', 'null', '-'],
            { stdio: ['ignore', 'pipe', 'pipe'] , encoding: 'buffer'}).toString())
            + String(execFileSync('sh', ['-c',
                `ffmpeg -i "${f}" -af volumedetect -f null - 2>&1 | grep max_volume`],
                { encoding: 'utf8' }));
        const m = out.match(/max_volume:\s*(-?[\d.]+) dB/);
        if (!m) throw new Error('تعذّر قياسُ الذروة');
        return parseFloat(m[1]);
    };
    // 🔴 مصدرُ `sine` في ffmpeg سعتُه الافتراضيّة ٠٫١٢٥ — أي **‎-18 dB** قبل
    //    أيّ شيء (قِيس). فكتابةُ `volume=-6.1dB` كانت تُنقص من ناقصٍ فيخرج
    //    الإنذارُ شبهَ مكتوم. ⇒ يُبنى ثمّ **يُقاس ثمّ يُصحَّح** — فلا يعتمد
    //    الناتجُ على افتراضٍ في أداةٍ قد يتغيّر افتراضُها.
    buildCycle(0);
    const raw = peakOf(cycle);
    buildCycle(PEAK_DB - raw);
    // ② تُلصق الدوراتُ بلا إعادة ترميز (فلا تتراكم خسارةُ الضغط)
    execFileSync('ffmpeg', ['-y', '-stream_loop', String(CYCLES - 1), '-i', cycle,
        '-c', 'copy', OUT], { stdio: 'pipe' });
} catch (e) {
    console.error('❌ فشل البناء — يحتاج ffmpeg (على جهاز ناصر فقط؛ الملفُّ يُحفظ في المستودع)');
    console.error(String(e.stderr || e.stdout || e).slice(0, 600));
    process.exit(1);
} finally {
    fs.rmSync(tmp, { recursive: true, force: true });
}
const LOCK = path.join(root, 'scripts', 'alarm-tone.lock.json');
const sha = require('crypto').createHash('sha256').update(fs.readFileSync(OUT)).digest('hex');
fs.writeFileSync(LOCK, JSON.stringify({
    // 🔴 قفلٌ متعمَّد: يُثبت أن `order-alarm.mp3` المشحون هو **ناتجُ هذا
    //    المولّد** لا ملفّاً آخر. وبدونه كان يمكن إعادةُ بناء الإنذار من
    //    `notify.mp3` فيصير الصوتان واحداً من جديد — والبايتاتُ تختلف
    //    (إعادةُ الترميز تُغيّرها) فلا تكشفه مقارنةُ بايتات. قِيس: كسرةٌ
    //    أعادت بناءَه من النغمة **مرّت** من فحص البايتات.
    note: 'يُحدَّث بتشغيل: node scripts/build-alarm-tone.js',
    sha256: sha, bytes: fs.statSync(OUT).size,
    f1: F1, f2: F2, noteSeconds: NOTE_S, gapSeconds: GAP_S, cycles: CYCLES,
    peakDb: PEAK_DB,
}, null, 2) + '\n');

const size = fs.statSync(OUT).size;
console.log(`✅ بُني order-alarm.mp3 — ${(size / 1024).toFixed(1)} ك.ب · ${CYCLES} دورة × (نَبرتان ${F1}→${F2} + ${GAP_S} ث)`);
