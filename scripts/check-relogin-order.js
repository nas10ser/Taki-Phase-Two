#!/usr/bin/env node
/**
 * check-relogin-order.js — **الدخولُ الثاني** (v17.20 · أُعيد بناؤه v17.25)
 * ═══════════════════════════════════════════════════════════════════════════
 * بلاغُ ناصر: «خروجٌ ثمّ دخولٌ بحسابٍ آخر ثمّ خروجٌ ثمّ دخولٌ بالحساب الأوّل
 * ⇒ يعلّق الموقع». الجذرُ قفلُ مصادقةٍ ميّت (`src/context/authListener.ts`)،
 * والتنفيذُ يُقاس في `test-auth-listener.js`. وهذا الحارسُ البنيويّ يمسك ما
 * لا يراه التنفيذ: **أنّ `AppContext` نفسَه** يمرّ بالمستمع المتزامن ويسأل
 * `isCurrent()` قبل كلّ كتابة — فالتنفيذُ يُشغّل نسخةً من مصبّه لا المصبَّ.
 *
 *  ① الدخولُ ينتظر خروجاً جارياً — بسقفٍ لا إلى الأبد (`authGate.ts`).
 *  ② والخروجُ يُسجّل نفسَه، ويُبطل جلسةَ هذا الجهاز على الخادم بنطاق `local`.
 *  ③ ولا مستمعَ مصادقةٍ `async` في أيّ ملفّ — المكتبةُ تنتظره ممسكةً بالقفل.
 *  ④ و`AppContext` يمرّ بـ`createAuthListener`، وتحميلُه يسأل `isCurrent()`
 *     بعد كلّ انتظارٍ وقبل كلّ كتابة.
 *  ⑤ و`SIGNED_OUT` يُحترم دائماً: لا حدسَ «خروجٍ متأخّر» (أُثبت أنه يُنتج دخولاً شبحاً).
 *  ⑥ ولا يُقال «الشبكة بطيئة» لمستخدمٍ ثبتت هويّتُه.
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

// ① ─────────────────────────────────────────────────────────────────────────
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

// ② ─────────────────────────────────────────────────────────────────────────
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
    const iOut = svc.indexOf('logout: async');
    const iTok = svc.indexOf('const tokens = storedTokens()', iOut);
    const iWipe = svc.indexOf('lsKeys().forEach', iOut);
    check('②ب والرمزُ يُقرأ **قبل** مسح التخزين',
        iOut > 0 && iTok > iOut && iTok < iWipe,
        'بعد المسح لا رمزَ يُبطَل — فتبقى الجلسةُ حيّةً على الخادم');
    check('②ج ويُبطَل على الخادم بلا انتظار',
        /\n\s*void revokeSessions\(\[tokens, adminBackup\]\);/.test(svc),
        'بلا إبطالٍ يبقى رمزُ التحديث صالحاً بعد الخروج · والانتظارُ يؤخّر الدخولَ التالي');
    // v17.25 — ونسخةُ جلسة المدير (التنكّر) تُقرأ قبل المسح وتُبطَل معها.
    const iBak = svc.indexOf('const adminBackup = takeImpersonationBackup()', iOut);
    check('②ج١ ونسخةُ المدير تُقرأ قبل المسح وتُبطَل معه',
        iBak > iOut && iBak < iWipe,
        'خروجٌ أثناء «الدخول كحسابٍ آخر» يترك جلسةَ المدير حيّةً على الخادم بلا حامل');
    const iRv = svc.indexOf('const revokeDeviceSession = async');
    const rv = iRv > 0 ? svc.slice(iRv, svc.indexOf('\n};', iRv)) : '';
    check('②ج٢ وبنطاق local وحده — بالرمز المخزَّن ثمّ بالمجدَّد',
        (rv.match(/admin\.signOut\((access|fresh), 'local'\)/g) || []).length === 2 && !/'global'/.test(rv),
        '`global` يُخرج كلَّ أجهزة الحساب');
    check('②ج٣ ورمزٌ مرفوض (`bad_jwt` وغيرُه) يُجدَّد تجديداً خامّاً ثمّ يُبطَل',
        /if \(!error \|\| isAuthSessionMissingError\(error\)\) return;/.test(rv)
            && !/error\.code !== 'bad_jwt'/.test(rv)
            && /refreshAccessTokenRaw\(refresh\)/.test(rv) && !/refreshSession\(/.test(rv),
        'جهازٌ نام حتى انتهى رمزُه يُرفض إبطالُه فتبقى جلستُه حيّة · واشتراطُ `bad_jwt` يتوقّف بصمت إن حُجبت ترويسةُ الإصدار · و`refreshSession()` تُعيد الجلسةَ إلى التخزين');
    check('②د و`signOut` نفسُها بنطاق local',
        /await supabase\.auth\.signOut\(\{ scope: 'local' \}\)/.test(svc.slice(iOut, svc.indexOf('deleteAccount:', iOut))),
        'إن تأخّرت ووجدت جلسةً أحدث أبطلت معها كلَّ أجهزة الحساب');
}

// ③ ─────────────────────────────────────────────────────────────────────────
const walk = (dir) => fs.readdirSync(R(dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : /\.(tsx?|jsx?)$/.test(e.name) ? [path.join(dir, e.name)] : []);
const asyncListeners = walk('src').filter((f) => /onAuthStateChange\(\s*async\b/.test(read(f)));
check('③ ولا مستمعَ مصادقةٍ async في أيّ ملفّ', asyncListeners.length === 0,
    `في: ${asyncListeners.join(' · ')} — المكتبةُ تنتظره ممسكةً بالقفل`);
// ②هـ v17.25 — كلُّ `auth.signOut(` يكتب نطاقَه: افتراضُ auth-js `global` فيُخرج صاحبَ
//    الجلسة من **كلّ أجهزته** — ووقع مرّةً فعلاً (العودةُ الفاشلة من التنكّر أخرجت التاجر).
const scopeless = walk('src').flatMap((f) =>
    (read(f).match(/\.auth\.signOut\((?!\s*\{\s*scope:\s*'(?:local|global|others)'\s*\}\s*\))[^)]*\)/g) || [])
        .map((m) => `${f}: ${m}`));
check('②هـ وكلُّ `auth.signOut(` يكتب نطاقَه صراحةً', scopeless.length === 0,
    `${scopeless.join(' · ')} — بلا نطاقٍ يُخرج صاحبَ الجلسة من كلّ أجهزته (افتراضُ المكتبة global)`);

const lis = read('src/context/authListener.ts');
check('المستمعُ المتزامن موجود', lis !== null);
if (lis) {
    check('③ب والمستمعُ نفسُه ليس async',
        /return \(event, session\) => \{/.test(lis) && !/return async \(event/.test(lis),
        'مستمعٌ async يُرجع وعداً تنتظره المكتبةُ وهي ممسكةٌ بالقفل');
    check('③ج والتحميلُ داخل `defer` لا في الحدث',
        /defer\(\(\) => \{[\s\S]{0,160}sink\.hydrate\(user, isCurrent\)/.test(lis)
            && (lis.match(/sink\.hydrate\(/g) || []).length === 1,
        'تحميلٌ يُنادى داخل الحدث يطلب القفلَ المحجوز');
    // ⑤
    const iSO = lis.indexOf("if (event === 'SIGNED_OUT'");
    const iCall = lis.indexOf('sink.onSignedOut()', iSO);
    const between = iSO > 0 && iCall > iSO ? lis.slice(iSO, iCall) : 'return';
    check('⑤ و`SIGNED_OUT` يُحترم دائماً (لا رجوعَ قبل المسح)',
        iSO > 0 && iCall > iSO && !/return/.test(between),
        'إهمالُ الخروج يُبقي حساباً في الشاشة بلا جلسة — «دخولٌ شبح»');
}
check('⑤ب ولا حدسَ «خروجٍ متأخّر» في أيّ ملفّ',
    !fs.existsSync(R('src/context/staleSignOut.ts'))
        && walk('src').every((f) => !/isStaleSignOut|markLogoutAsked/.test(read(f))),
    'أُثبت بالتنفيذ أنه يُنتج «دخولاً شبحاً» (v17.25)');

// ④ ─────────────────────────────────────────────────────────────────────────
const ctx = read('src/context/AppContext.tsx');
check('سياقُ التطبيق موجود', ctx !== null);
if (ctx) {
    check('④ و`AppContext` يمرّ بالمستمع المتزامن',
        /onAuthStateChange\(createAuthListener\(\{/.test(ctx),
        'مستمعٌ مكتوبٌ يدوياً يُعيد خطرَ القفل الميّت');
    const iH = ctx.indexOf('hydrate: async (spUser, isCurrent) => {');
    const iE = ctx.indexOf('onError:', iH);
    const h = iH > 0 && iE > iH ? ctx.slice(iH, iE) : '';
    check('④ب والتحميلُ موجودٌ بين المرساتين', h.length > 500, 'تغيّرت المرساة — حدِّث الحارسَ لا تُسكته');
    if (h) {
        const at = (needle, from = 0) => h.indexOf(needle, from);
        const G = 'if (!isCurrent()) return;';
        const iFind = at('findById(uid)');
        check('④ج بعد صفّ الحساب يُسأل `isCurrent()` قبل الكتابة',
            iFind > 0 && at(G, iFind) > iFind && at(G, iFind) < at('setUser(existingProfile)'),
            'صفٌّ متأخّرٌ يُرجع حساباً خرج إلى الشاشة');
        const iAsk = at('customConfirmRef.current(');
        check('④د وبعد نافذة الاسترجاع (قد تبقى مفتوحةً دقائق)',
            iAsk > 0 && at(G, iAsk) > iAsk && at(G, iAsk) < at("rpc('restore_my_account')"),
            'جوابٌ متأخّرٌ يستعيد حساباً بعد أن خرج صاحبُه');
        const iStatus = at("rpc('get_my_account_status')");
        check('④هـ والنافذةُ لا تُفتح لحسابٍ خرج',
            iStatus > 0 && /if \(isCurrent\(\) && row\?\.deleted_at\)/.test(h.slice(iStatus, iAsk)),
            'نافذةُ «استرجاع الحساب» تظهر فوق شاشة حسابٍ آخر');
        const thenLines = h.split('\n').filter((l) => /\.then\(/.test(l) && /\bset[A-Z]\w*\(|writeSnapshot\(/.test(l));
        const unguarded = thenLines.filter((l) => !/isCurrent\(\)/.test(l));
        check('④و وكلُّ جلبٍ في الخلفية يسأل `isCurrent()` قبل أن يكتب',
            thenLines.length >= 4 && unguarded.length === 0,
            unguarded.length ? `بلا سؤال: ${unguarded.map((l) => l.trim().slice(0, 70)).join(' | ')}` : `وُجد ${thenLines.length} فقط`);
        check('④ز والمفضلةُ تأخذ `isCurrent`', /hydrateFavorites\(uid, isCurrent\)/.test(h),
            'مفضلةُ حسابٍ خرج تُرسم بعد خروجه');
    }
    check('④ح و`hydrateFavorites` تسأل قبل أن تكتب',
        /const f = await userRepository\.getFavorites\(\);\s*\n\s*if \(!isCurrent\(\)\) return;/.test(ctx),
        'المعاملُ مُمرَّرٌ ولا يُستعمل');
}

// ⑥ ─────────────────────────────────────────────────────────────────────────
const reg = read('src/pages/Register.tsx');
check('شاشةُ الدخول موجودة', reg !== null);
if (reg) {
    check('⑥ ولا «شبكةٌ بطيئة» لمن ثبتت هويّتُه',
        /if \(authService\.isAuthenticated\(\)\) \{ timedOut = true; setLoading\(false\); return; \}/.test(reg),
        'تنبيهٌ فوق لوحةِ تاجرٍ داخلٍ — لقطةُ ناصر');
}

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) {
    console.error(`\n✗ الدخولُ الثاني: ${bad.length} إخفاقاً — البناء متوقّف.`);
    process.exit(1);
}
console.log(`\n✅ الدخولُ الثاني بعد الخروج: ${ok.length} فحصاً بنيويّاً · صفرُ إخفاق`);
