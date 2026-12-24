#!/usr/bin/env node
/**
 * printprobe/android.js — الطباعةُ من داخل تطبيق أندرويد كما يفعلها الإنسان (v17.41)
 * ══════════════════════════════════════════════════════════════════════════════
 * يعمل على محاكٍ يحمل نسخةَ التجربة (المسبارُ `app.ts` محقونٌ فيها، والمحقونُ لا يدخل المتجر):
 *   ① يضغط «🖨 اطبع الآن» بنقرةٍ على الشاشة، وينتظر نافذةَ طباعة النظام.
 *   ② في الأولى يحفظ الورقةَ PDF بيده («حفظ كملفّ PDF» ثمّ «حفظ») ويسحبها — الورقةُ نفسُها لا وصفُها.
 *   ③ ثمّ يُغلق ويُعيد الضغط: الثانيةُ والثالثة تفتحان كالأولى.
 * ولا يستعمل شيئاً من عندنا في الجهاز: `adb` و`uiautomator` من أدوات أندرويد.
 *
 *   node printprobe/android.js <مجلّدُ المخرَج>
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const OUT = process.argv[2];
if (!OUT) { console.error('الاستعمال: node printprobe/android.js <مجلّد>'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

const adb = (args, opt = {}) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1 << 27, timeout: 60_000, ...opt });
const sh = (cmd) => adb(['shell', cmd]);
const sleep = (ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };
const say = (s) => console.log(`TAKI_UI ${s}`);

const shot = (name) => fs.writeFileSync(path.join(OUT, `${name}.png`), adb(['exec-out', 'screencap', '-p'], { encoding: 'buffer' }));

/** شجرةُ الشاشة — وتتعذّر أحياناً والشاشةُ تتحرّك، فتُعاد. */
const tree = (tries = 6) => {
    for (let i = 0; i < tries; i++) {
        try {
            sh('rm -f /sdcard/taki-ui.xml; uiautomator dump /sdcard/taki-ui.xml >/dev/null 2>&1');
            const xml = sh('cat /sdcard/taki-ui.xml 2>/dev/null');
            if (xml.includes('<hierarchy')) return xml;
        } catch { /* تُعاد */ }
        sleep(1500);
    }
    return '';
};

const nodes = (xml) => [...xml.matchAll(/<node\b([^>]*)>/g)].map(([, a]) => {
    const at = (k) => (new RegExp(`\\b${k}="([^"]*)"`).exec(a) || [])[1] || '';
    const b = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(at('bounds'));
    return { text: at('text'), desc: at('content-desc'), id: at('resource-id'), pkg: at('package'),
        x: b ? (Number(b[1]) + Number(b[3])) >> 1 : 0, y: b ? (Number(b[2]) + Number(b[4])) >> 1 : 0 };
});
const find = (re, ms = 20_000) => {
    const end = Date.now() + ms;
    for (;;) {
        const n = nodes(tree()).find((x) => re.test(x.text) || re.test(x.desc) || re.test(x.id));
        if (n || Date.now() > end) return n;
        sleep(1200);
    }
};
const tap = (n) => sh(`input tap ${n.x} ${n.y}`);
const top = () => (/(?:topResumedActivity|mResumedActivity)[^\n]*?\s([\w.]+\/[\w.$]+)/.exec(sh('dumpsys activity activities')) || [])[1] || '';
const waitTop = (re, ms) => {
    const end = Date.now() + ms;
    let t = top();
    while (!re.test(t) && Date.now() < end) { sleep(700); t = top(); }
    return t;
};
const pageLog = () => (nodes(tree()).find((n) => /TAKI_PRINT/.test(n.text + n.desc)) || { text: '(لا سجلَّ)' }).text;

/** رقمُ آخر نداءِ طباعةٍ خرج من الصفحة (`#3 Printer.printWebView`) — فلا تُحسب نافذةٌ بقيت مفتوحةً من ضغطةٍ سابقة. */
const lastCall = (log) => Math.max(0, ...[...log.matchAll(/#(\d+) /g)].map((m) => Number(m[1])));

const SPOOLER = /printspooler/;
const bad = [];
const check = (name, ok, detail = '') => { say(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`); if (!ok) bad.push(name); };

sh('am force-stop net.takisa.app');
sh('monkey -p net.takisa.app -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1');
let printNow = find(/اطبع الآن/, 120_000);
shot('0-layer');
if (!printNow) { fs.writeFileSync(path.join(OUT, '0-layer.xml'), tree()); check('زرُّ الطباعة ظهر', false, top()); process.exit(1); }

let calls = lastCall(pageLog());
for (let n = 1; n <= 3; n++) {
    tap(printNow);
    const t = waitTop(SPOOLER, 20_000);
    check(`الضغطةُ ${n}: ظهرت نافذةُ طباعة النظام`, SPOOLER.test(t), t);
    sleep(6000);
    shot(`${n}-open`);
    fs.writeFileSync(path.join(OUT, `${n}-open.xml`), tree());
    if (n === 1 && SPOOLER.test(t)) {
        // جهازٌ بلا طابعةٍ يعرض «اختر طابعة»: تُفتح القائمةُ ويُختار «حفظ كملفّ PDF»، ثمّ يظهر زرُّ الحفظ.
        const printers = find(/destination_spinner/, 10_000);
        if (printers) tap(printers);
        const asPdf = find(/^(Save as PDF|حفظ (كملف|بتنسيق|بصيغة) PDF)$/, 10_000);
        shot('1-printers');
        if (asPdf) tap(asPdf);
        const save = find(/print_button/, 15_000);
        if (save) tap(save);
        const doc = waitTop(/documentsui/i, 15_000);
        sleep(2500);
        shot('1-save');
        const ok = find(/^(SAVE|Save|حفظ)$/, 10_000);
        if (ok) tap(ok);
        sleep(6000);
        shot('1-saved');
        const files = sh('ls -1 /sdcard/Download 2>/dev/null').split('\n').filter((f) => /\.pdf$/i.test(f.trim()));
        check('الورقةُ حُفظت PDF', files.length > 0, `${doc} · ${files.join(' ')}`);
        if (files.length) adb(['pull', `/sdcard/Download/${files[0].trim()}`, path.join(OUT, 'paper.pdf')]);
    } else {
        sh('input keyevent KEYCODE_BACK');
    }
    let back = waitTop(/net\.takisa\.app/, 12_000);
    // تعذّرُ الحفظ يترك نافذةً مفتوحة: تُغلق، وإلّا ضغطت الجولةُ التالية فوقها.
    for (let i = 0; i < 3 && !/net\.takisa\.app/.test(back); i++) { sh('input keyevent KEYCODE_BACK'); back = waitTop(/net\.takisa\.app/, 5000); }
    check(`الضغطةُ ${n}: عاد إلى التطبيق`, /net\.takisa\.app/.test(back), back);
    sleep(1500);
    const log = pageLog();
    say(`الضغطةُ ${n}: ${log}`);
    check(`الضغطةُ ${n}: خرج منها نداءُ طباعةٍ جديد`, lastCall(log) > calls, `#${calls} ⇐ #${lastCall(log)}`);
    calls = lastCall(log);
    shot(`${n}-closed`);
    printNow = find(/اطبع الآن/, 15_000) || printNow;
}
if (bad.length) { console.error(`✗ ${bad.length} لم يصحّ: ${bad.join(' · ')}`); process.exit(1); }
say('كلُّها ✓');
