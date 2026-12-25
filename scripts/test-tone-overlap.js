#!/usr/bin/env node
/**
 * النغمة — نغمةٌ واحدةٌ في اللحظة الواحدة، ولا تُعزف فوق الإنذار (v16.63)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر: «ألاحظ تداخلاً وتكراراً في أصوات النغمة».
 *    وكان عيباً مقيساً له **مصدران**، وكلاهما يُنتج نفسَ الأثر:
 *
 *    ① ملفُّ الإنذار `order-alarm.mp3` هو **نفسُ** `notify.mp3` مكرّرةً
 *       بفسحة — يبنيه `scripts/build-alarm-tone.js` منها (٢٬٥٧٧ بايت ⇐
 *       ٣٦٬٢٧٦). فطلبٌ جديد يُطلق الاثنين معاً: إشعارُ الريل‑تايم يعزف
 *       النغمةَ المفردة، و`useOrderAlertTone` يبدأ الإنذارَ الملفوف ⇒
 *       **نسختان من النغمة نفسِها بفارق أجزاءٍ من الثانية**.
 *
 *    ② ورسائلُ المحادثة كانت تنادي `playSound` **مباشرةً**، بينما المهلةُ
 *       كانت في `AppContext` تحرس الإشعاراتِ وحدها ⇒ إشعارٌ ورسالةٌ في نفس
 *       الثانية = نغمتان متراكبتان.
 *
 * 🪤 ويُقاس بالتنفيذ لا بالقراءة: تُركَّب `Audio` وهميّةٌ تَعُدّ نداءات
 *    `play()` الفعليّة، فيصير «تراكبٌ» رقماً لا انطباعاً.
 * 🪤 والمهمُّ أن الإنذارَ **ما زال يرنّ**: إسكاتُ التداخل بإسكات كلّ شيء
 *    يُصلح الشكوى ويكسر الميزة. فحصٌ صريحٌ لذلك أدناه.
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
const strip = (s) => s.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/^[ \t]*\/\/.*$/gm, '');

console.log('\nالنغمة — لا تراكبَ ولا تكرار');

// ── Audio وهميّةٌ تَعُدّ ما يُعزف فعلاً ────────────────────────────────────
const plays = [];
class FakeAudio {
    constructor(src) { this.src = src; this.paused = true; this.currentTime = 0; this.volume = 1; this.loop = false; this.dataset = {}; }
    play() { this.paused = false; plays.push(this.src); return Promise.resolve(); }
    pause() { this.paused = true; }
    addEventListener() { /* لا حاجة */ }
}
globalThis.Audio = FakeAudio;
globalThis.window = { addEventListener() { /* لا لمسةَ هنا */ } };
globalThis.document = { addEventListener() {} };

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-tone-'));
let S;
try {
    cp.execFileSync('npx', ['tsc', path.join(root, 'src/services/notificationSound.ts'),
        '--outDir', out, '--module', 'commonjs', '--target', 'es2020',
        '--skipLibCheck', '--esModuleInterop', '--lib', 'es2020,dom'], { cwd: root, stdio: 'pipe' });
    S = require(path.join(out, 'notificationSound.js'));
} catch (e) {
    check('ترجمةُ `notificationSound.ts`', false, String(e.stdout || e.message).slice(0, 400));
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const main = async () => {
    if (!S || typeof S.playSound !== 'function') {
        check('تحميلُ الخدمة', false, 'لم تُحمَّل.');
        return;
    }

    // ── ١) الحالةُ العاديّة: النغمةُ تُعزف ───────────────────────────────
    plays.length = 0;
    S.playSound();
    check('نغمةٌ مفردةٌ تُعزف حين لا إنذار', plays.length === 1 && plays[0] === '/notify.mp3',
        JSON.stringify(plays));

    // ── ٢) ② حدثان متقاربان ⇒ نغمةٌ واحدة لا نغمتان ──────────────────────
    plays.length = 0;
    S.playSound(); S.playSound(); S.playSound();
    check('ثلاثةُ أحداثٍ في نفس اللحظة ⇒ صفرُ نغماتٍ إضافيّة (المهلةُ سارية)',
        plays.length === 0, `عُزفت ${plays.length} — تراكبٌ`);

    // ── ٣) 🔴 ① لا نغمةَ فوق الإنذار ─────────────────────────────────────
    // 🪤 وتُنتظر المهلةُ أوّلاً عمداً: بدونها يحجب **المُهِلُ** النغمةَ فيمرّ
    //    هذا الفحصُ وإن حُذف حارسُ الإنذار — وهو ما وقع فعلاً في أوّل كسرة،
    //    فأمسكه الفحصُ البنيويُّ وحده. فحصٌ يمرّ بسببِ حارسٍ آخر ليس فحصاً.
    await sleep(1600);
    S.syncOrderAlarm(['order:A']);
    check('الإنذارُ يرنّ بعد وصول طلب', S.isAlarmRinging() === true);
    plays.length = 0;
    S.playSound();
    check('🔴 لا نغمةَ مفردةٌ فوق الإنذار (جوهرُ البلاغ)', plays.length === 0,
        `عُزفت ${JSON.stringify(plays)} فوق إنذارٍ يرنّ = نسختان من النغمة نفسِها`);

    // ── ٤) والإنذارُ ما زال يعمل: طلبٌ ثانٍ لا يُعيده من الصفر ───────────
    const before = plays.length;
    S.syncOrderAlarm(['order:A', 'order:B']);
    check('طلبٌ ثانٍ لا يُعيد تشغيلَ الإنذار من البداية', plays.length === before);
    check('والإنذارُ ما زال يرنّ', S.isAlarmRinging() === true);
    check('وعددُ المنتظرين اثنان', S.waitingCount() === 2, String(S.waitingCount()));

    // ── ٥) تفرغُ القائمة ⇒ يسكت، وتعود النغمةُ المفردة ممكنة ────────────
    S.syncOrderAlarm([]);
    check('تفرغُ القائمة ⇒ الإنذارُ يسكت', S.isAlarmRinging() === false);
    await sleep(1600);          // تمضي المهلة
    plays.length = 0;
    S.playSound();
    check('وبعد سكوت الإنذار تعود النغمةُ المفردة', plays.length === 1,
        `عُزفت ${plays.length}`);
};

// ── ٦) والمصدران فعلاً نفسُ النغمة — وهو سببُ التكرار، لا تخمينٌ ─────────
const checkFiles = () => {
    const n = path.join(root, 'notify.mp3'), a = path.join(root, 'order-alarm.mp3');
    const okn = fs.existsSync(n), oka = fs.existsSync(a);
    check('ملفّا النغمة والإنذار موجودان', okn && oka);
    if (okn && oka) {
        const sn = fs.statSync(n).size, sa = fs.statSync(a).size;
        check('الإنذارُ أطولُ من النغمة بعدّة أضعاف (دوراتٌ متكرّرة)', sa > sn * 3,
            `notify=${sn} alarm=${sa}`);
        // 🔴 v16.64 — والأهمّ: **ليسا نفسَ الصوت**. كان الإنذارُ يُبنى من
        //    `notify.mp3` حرفاً بحرف، فلم يستطع التاجرُ التفريقَ بين «وصلك
        //    إشعار» و«طلبٌ ينتظرك» — فعَدَّ رنّاتِ الإنذار إشعاراتٍ مكرّرة
        //    (بلاغُ ناصر: «٣ إشعارات والنغمة تكرّرت ٥ مرّات»).
        // 🪤 ولا تُقارَن البايتات: جُرِّب فمرّ — إعادةُ بناءِ الإنذار من
        //    `notify.mp3` تُعيد ترميزَه فتتغيّر بايتاتُه **ويبقى الصوتُ
        //    نفسَه**. فالمقياسُ **نَسَبٌ لا شَبَه**: بصمةُ القفل تُثبت أن
        //    المشحونَ هو ناتجُ المولّد، والمولّدُ يُولّد نَبرتين (أدناه).
        let lock = null;
        try { lock = JSON.parse(fs.readFileSync(path.join(root, 'scripts/alarm-tone.lock.json'), 'utf8')); } catch { /* يسقط */ }
        const sha = require('crypto').createHash('sha256').update(fs.readFileSync(a)).digest('hex');
        check('🔴 الإنذارُ المشحونُ هو ناتجُ المولّد (بصمةٌ مقفلة)',
            !!lock && lock.sha256 === sha,
            'بصمةٌ مختلفة — قد يكون أُعيد بناؤه من نغمة الإشعار فيصير الصوتان واحداً.');
        check('ونَبرتاه مختلفتان (وإلّا لم يُفرَّق عن الإشعار)',
            !!lock && lock.f1 !== lock.f2, JSON.stringify(lock && { f1: lock.f1, f2: lock.f2 }));
        // والمولّدُ نفسُه لا يعود يلصق النغمة.
        let gen = '';
        try { gen = strip(fs.readFileSync(path.join(root, 'scripts/build-alarm-tone.js'), 'utf8')); } catch { /* يسقط */ }
        check('ومولّدُ الإنذار يُولّد نَبرتين ولا ينسخ `notify.mp3`',
            /sine=frequency=\$\{F1\}/.test(gen) && /sine=frequency=\$\{F2\}/.test(gen)
            && !/-i', SRC/.test(gen),
            'عاد المولّدُ يبني الإنذارَ من نغمة الإشعار.');
    }
    // ولا يعود مُنادٍ يتجاوز المختنق.
    let ctx = '';
    try { ctx = strip(fs.readFileSync(path.join(root, 'src/context/AppContext.tsx'), 'utf8')); } catch { /* يسقط */ }
    check('لا مهلةَ ثانيةٌ في `AppContext` (مختنقٌ واحد)',
        !/lastSoundAtRef/.test(ctx), 'عادت مهلةٌ موازيةٌ — مصدرانِ لقاعدةٍ واحدة.');
    let svc = '';
    try { svc = strip(fs.readFileSync(path.join(root, 'src/services/notificationSound.ts'), 'utf8')); } catch { /* يسقط */ }
    const body = svc.slice(svc.indexOf('export const playSound'));
    check('حارسُ «لا نغمةَ فوق الإنذار» داخل `playSound` نفسِها',
        /^export const playSound = \(\): void => \{\s*if \(isAlarmRinging\(\)\) return;/.test(body),
        'الحارسُ غائبٌ أو خارج الدالّة.');
};

main().then(checkFiles).then(() => {
    console.log(`\n${fail === 0 ? '✅' : '❌'} ناجح ${pass} · فاشل ${fail}\n`);
    process.exit(fail === 0 ? 0 : 1);
});
