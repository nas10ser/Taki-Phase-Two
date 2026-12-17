#!/usr/bin/env node
/**
 * test-auth-gate.js — **الترتيبُ يُقاس بالتنفيذ** (v17.20)
 * ═══════════════════════════════════════════════════════════════════════════
 * يُشغّل `authGate.ts` الحقيقيَّ (مترجَماً) ويُثبت أربعةَ عقود:
 *  ① دخولٌ بعد خروجٍ جارٍ **لا يبدأ** قبل انتهائه.
 *  ② وخروجٌ يتعلّق لا يحبس الدخولَ إلى الأبد — يمضي عند السقف.
 *  ③ وخروجٌ فشل (رمى) لا يحبس ولا يرمي عند المنادي.
 *  ④ وبلا خروجٍ جارٍ لا انتظارَ إطلاقاً (صفرُ تأخير).
 * 🪤 والمقياسُ **زمنُ البدء** لا مجرّد النجاح: «نجح» لا يقول متى بدأ.
 */
const { execFileSync } = require('child_process');
const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'node_modules', '.cache-authgate');

fs.rmSync(OUT, { recursive: true, force: true });
execFileSync('npx', ['tsc', 'src/services/authGate.ts', 'src/context/staleSignOut.ts',
    '--outDir', OUT, '--module', 'commonjs', '--target', 'es2020'], { cwd: ROOT, stdio: 'pipe' });

// 🔴 **فشلٌ افتراضيّ**: وعدٌ لا ينتهي لا يُبقي حلقةَ الأحداث حيّة، فـNode
//    يستنزفها ويخرج **بصفر** بلا أن يطبع حرفاً — أي أن إزالةَ السقف كانت
//    تُنتج «اختباراً ناجحاً» صامتاً. قِيس (v17.20) فصُحّح الهيكلُ نفسُه:
//    الخروجُ يبدأ فاشلاً ولا يُصفَّر إلّا بعد طباعة النتيجة، وحارسُ تجمّدٍ
//    يصرخ إن تجاوزت المدّةُ الحدَّ.
process.exitCode = 1;
const WATCHDOG = setTimeout(() => {
    console.error('✗ ترتيبُ الخروج والدخول: تجمّد الاختبارُ — لم يكتمل خلال ٣٠ ثانية.');
    process.exit(1);
}, 30000);

const gate = require(path.join(OUT, 'services/authGate.js'));
const stale = require(path.join(OUT, 'context/staleSignOut.js'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = [], bad = [];
const check = (l, pass, hint) => (pass ? ok : bad).push(pass ? l : `${l} — ${hint}`);

(async () => {
    // ① الترتيب: الدخولُ لا يبدأ قبل انتهاء الخروج
    gate.__resetAuthGate();
    let outDone = 0;
    const slowOut = (async () => { await sleep(400); outDone = Date.now(); })();
    gate.markLogoutStarted(slowOut);
    await sleep(50);                       // المستخدمُ يضغط «دخول» بعد لحظة
    await gate.awaitPendingLogout();
    const inStart = Date.now();
    check('① الدخولُ ينتظر الخروجَ الجاري',
        outDone > 0 && inStart >= outDone,
        `بدأ الدخولُ قبل انتهاء الخروج بـ${outDone - inStart} م.ث`);

    // ② خروجٌ معلّقٌ لا يحبس إلى الأبد
    gate.__resetAuthGate();
    gate.markLogoutStarted(new Promise(() => {}));   // لا ينتهي أبداً
    const t0 = Date.now();
    await gate.awaitPendingLogout(300);
    const waited = Date.now() - t0;
    check('② وخروجٌ معلّقٌ يمضي عند السقف',
        waited >= 280 && waited < 1200,
        `انتظر ${waited} م.ث — والسقفُ ٣٠٠`);

    // ③ خروجٌ فشل: لا يحبس ولا يرمي
    gate.__resetAuthGate();
    const failed = Promise.reject(new Error('شبكة'));
    failed.catch(() => {});
    gate.markLogoutStarted(failed);
    let threw = false;
    const t1 = Date.now();
    try { await gate.awaitPendingLogout(2000); } catch { threw = true; }
    check('③ وخروجٌ فاشلٌ لا يحبس ولا يرمي',
        !threw && Date.now() - t1 < 300,
        threw ? 'رمى عند المنادي' : 'انتظر رغم الفشل');

    // ④ بلا خروج: صفرُ تأخير
    gate.__resetAuthGate();
    const t2 = Date.now();
    await gate.awaitPendingLogout(5000);
    check('④ وبلا خروجٍ جارٍ لا انتظارَ',
        Date.now() - t2 < 60,
        `انتظر ${Date.now() - t2} م.ث بلا سبب`);

    // 🪤 وكان هنا فحصٌ سادس «لا يُنتظر الخروجُ المنتهي ثانيةً» — **أُسقط**:
    //    انتظارُ وعدٍ **مستقرٍّ** فوريٌّ سواءٌ أنُسي أم بقي، فالفحصُ لا
    //    يستطيع السقوط. وفحصٌ لا يسقط أسوأُ من غيابه (قاعدةٌ قائمة عندنا).

    // ═══ شبكةُ الأمان: خروجٌ متأخّرٌ لا يمسح دخولاً أحدث ═══
    stale.__resetStaleSignOut();
    stale.markLogoutAsked(1000); stale.markSignedIn(2000);
    check('⑤ خروجٌ متأخّرٌ بعد دخولٍ أحدثَ ⇒ يُهمَل',
        stale.isStaleSignOut() === true, 'يمسح حساباً دخل للتوّ');

    stale.__resetStaleSignOut();
    stale.markSignedIn(1000); stale.markLogoutAsked(2000);
    check('⑥ وخروجٌ طُلب بعد الدخول ⇒ يُنفَّذ',
        stale.isStaleSignOut() === false, 'خروجٌ حقيقيٌّ لا يقع');

    // 🔴 انتهاءُ الجلسة من تلقائه (بلا نقرِ خروج) **لا يُهمَل أبداً**
    stale.__resetStaleSignOut();
    stale.markSignedIn(5000);
    check('⑦ وانتهاءُ الجلسة بلا نقرِ خروجٍ يُنفَّذ',
        stale.isStaleSignOut() === false, 'جلسةٌ منتهيةٌ تبقى ظاهرةً كأنها حيّة');

    stale.__resetStaleSignOut();
    stale.markLogoutAsked(1000); stale.markSignedIn(2000);
    stale.isStaleSignOut();
    check('⑧ والطلبُ يُستهلك فلا يُهمَل خروجٌ ثانٍ',
        stale.isStaleSignOut() === false, 'خروجٌ لاحقٌ يُهمَل بالخطأ فيبقى الحسابُ ظاهراً');

    for (const l of ok) console.log('✓ ' + l);
    for (const l of bad) console.log('✗ ' + l);
    if (bad.length) {
        console.error(`\n✗ ترتيبُ الخروج والدخول: ${bad.length} إخفاقاً.`);
        clearTimeout(WATCHDOG); process.exit(1);
    }
    console.log(`\n✅ ترتيبُ الخروج والدخول: ${ok.length} فحوص بالتنفيذ · صفرُ إخفاق`);
    clearTimeout(WATCHDOG);
    process.exitCode = 0;
})();
