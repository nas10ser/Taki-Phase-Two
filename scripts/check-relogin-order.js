#!/usr/bin/env node
/**
 * check-relogin-order.js — **الدخولُ الثاني** (v17.20)
 * ═══════════════════════════════════════════════════════════════════════════
 * بلاغُ ناصر (١٧ ديسمبر): «خروجٌ ثمّ دخولٌ بحسابٍ آخر — الدخولُ ممتاز، لكن
 * بعده لا تُجلب البياناتُ سريعاً ويتعذّر بضعف الإنترنت».
 *
 * والسببُ انقلابُ ترتيبٍ أتاحه سقفُ قفل المصادقة الذي أضفتُه في v17.11:
 * `signOut` تمسح الجلسةَ وتبثّ `SIGNED_OUT` **بعد** نداء الشبكة، فإن بدأ
 * الدخولُ قبل انتهائها مُسحت الجلسةُ الجديدة ووصل `SIGNED_OUT` بعد
 * `SIGNED_IN`. العقودُ المحروسة:
 *  ① الدخولُ ينتظر خروجاً جارياً — بسقفٍ لا إلى الأبد.
 *  ② والخروجُ يُسجَّل نفسَه، فلا ينتظر الدخولُ شيئاً لا يعرفه.
 *  ③ و`SIGNED_OUT` المتأخّرُ يُهمَل إن سبقه دخولٌ أحدث.
 *  ④ وانتهاءُ الجلسة من تلقائه **لا يُهمَل** (وإلّا بقي حسابٌ ميّتٌ ظاهراً).
 *  ⑤ ولا يُقال «الشبكة بطيئة» لمستخدمٍ ثبتت هويّتُه.
 */
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, '..', ...p);
const strip = (s) => (s || '')
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/^[ \t]*\*[^\n]*$/gm, '');
const read = (f) => (fs.existsSync(R(f)) ? strip(fs.readFileSync(R(f), 'utf8')) : null);

const ok = [], bad = [];
const check = (l, pass, hint) => (pass ? ok : bad).push(pass ? l : `${l}${hint ? ' — ' + hint : ''}`);

const gate = read('src/services/authGate.ts');
check('حاجزُ الترتيب موجود', gate !== null);
if (gate) {
    check('① والانتظارُ مسقوفٌ لا أبديّ',
        /setTimeout\(res, cap\)/.test(gate),
        'انتظارٌ بلا سقفٍ يُعيد التعليقَ الذي أصلحناه في v17.11');
    check('①ب ولا يرمي عند فشل الخروج',
        /p\.then\(\(\) => undefined, \(\) => undefined\)/.test(gate),
        'خروجٌ فشل يمنع الدخولَ — وهو أسوأُ من الخروج الفاشل نفسِه');
}

const svc = read('src/services/authService.ts');
check('خدمةُ المصادقة موجودة', svc !== null);
if (svc) {
    const iIn = svc.indexOf('signInWithPassword: async');
    const iWait = svc.indexOf('await awaitPendingLogout()');
    const iOpts = svc.indexOf('const opts = captchaToken', iIn);
    check('① الدخولُ ينتظر الخروجَ **قبل** أيّ عمل',
        iIn > 0 && iWait > iIn && iWait < iOpts,
        'انتظارٌ بعد بدء العمل لا يمنع انقلابَ الترتيب');
    check('② والخروجُ يُسجّل نفسَه',
        /markLogoutStarted\(out\)/.test(svc),
        'بلا تسجيلٍ لا يعرف الدخولُ ما ينتظره');
    check('②ب ويُوسَم طلبُ الخروج للحارس',
        /markLogoutAsked\(\)/.test(svc),
        'بلا وسمٍ لا يُميَّز الخروجُ المتأخّرُ من الحقيقيّ');
}

const ctx = read('src/context/AppContext.tsx');
check('سياقُ التطبيق موجود', ctx !== null);
if (ctx) {
    const iOut = ctx.indexOf("if (event === 'SIGNED_OUT'");
    const iStale = ctx.indexOf('isStaleSignOut()');
    const iWipe = ctx.indexOf('setUser(null)', iOut);
    check('③ والخروجُ المتأخّرُ يُهمَل قبل أيّ مسح',
        iOut > 0 && iStale > iOut && iStale < iWipe,
        'فحصٌ بعد المسح لا يُعيد ما مُسح');
    check('③ب ولحظةُ الدخول تُوسَم',
        /markSignedIn\(\)/.test(ctx),
        'بلا وسمِ الدخول لا يُعرف أيُّ خروجٍ متأخّر');
}

const stale = read('src/context/staleSignOut.ts');
check('حارسُ الخروج المتأخّر موجود', stale !== null);
if (stale) {
    check('④ وانتهاءُ الجلسة بلا نقرٍ لا يُهمَل',
        /askedAt > 0 && signedInAt > askedAt/.test(stale),
        'إهمالُ كلّ خروجٍ يُبقي حساباً منتهياً ظاهراً — ثغرةُ خصوصيّة');
    check('④ب والطلبُ يُستهلك مرّةً واحدة',
        /askedAt = 0;\s*\n\s*return stale;/.test(stale),
        'طلبٌ لا يُستهلك يُهمل خروجاً ثانياً حقيقيّاً');
}

const reg = read('src/pages/Register.tsx');
check('شاشةُ الدخول موجودة', reg !== null);
if (reg) {
    check('⑤ ولا «شبكةٌ بطيئة» لمن ثبتت هويّتُه',
        /if \(authService\.isAuthenticated\(\)\) \{ timedOut = true; setLoading\(false\); return; \}/.test(reg),
        'تنبيهٌ فوق لوحةِ تاجرٍ داخلٍ — لقطةُ ناصر');
}

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) {
    console.error(`\n✗ الدخولُ الثاني: ${bad.length} إخفاقاً — البناء متوقّف.`);
    process.exit(1);
}
console.log(`\n✅ الدخولُ الثاني بعد الخروج: ${ok.length} فحوص · صفرُ إخفاق`);
