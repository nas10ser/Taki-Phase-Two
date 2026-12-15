#!/usr/bin/env node
/**
 * check-native-auth.js — **الدخولُ ممكنٌ داخل التطبيق** (v17.06)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **العيبُ المقيس الذي وُلد منه هذا الحارس: لا دخولَ ولا تسجيلَ في التطبيق.**
 *    Cloudflare Turnstile يرفض مفتاحَ الإنتاج على أيّ مضيفٍ غيرِ مُدرَج،
 *    وصفحةُ التطبيق مضيفُها `localhost` (`capacitor://localhost` آيفون ·
 *    `https://localhost` أندرويد). قِيس بمتصفّحٍ حقيقيّ على `http://localhost`:
 *    مفتاحُ الإنتاج ⇒ **`110200` وصفرُ رمز**، ومفتاحُ الاختبار الرسميّ على
 *    **نفس** المضيف ⇒ **رمزٌ صدر**. وGoTrue على جدة يرفض كلَّ مسارِ مصادقةٍ
 *    بلا رمز (`token` · `signup` · `recover` · `resend` · `otp` · `magiclink`).
 *    ⇒ المستخدمُ يقرأ «انتهت صلاحية التحقّق… أعد المحاولة» وإعادةُ المحاولة
 *    **لا تنجح أبداً**. والمزوّدُ الوحيدُ المفعَّل هو البريد — فلا مخرجَ بآبل.
 *
 * ── والإصلاحُ المقيس ───────────────────────────────────────────────────────
 *    إطارٌ إلى `https://www.takisa.net/turnstile-bridge.html` — مضيفٌ مُدرَج.
 *    وأُثبت من الطرف إلى الطرف بأبٍ على `localhost`: رمزٌ ٧٧٣ محرفاً، وردُّ
 *    القاعدة تحوّل من `captcha_failed` إلى `invalid_credentials` — أي أن
 *    البوّابة **عبرت**.
 *
 * العقودُ المحروسة:
 *  ① ملفّا الجسر موجودان ومسجَّلان في `copy-static.js` (وإلّا لم يُنشرا).
 *  ② و`TurnstileWidget` يتفرّع على `isNativePlatform` إلى الجسر.
 *  ③ والجسرُ يفحص `ev.origin` بدقّة — لا يقبل رمزاً من أيّ أصل.
 *  ④ وصفحةُ الجسر تُحمَّل من **نطاقنا** لا من `localhost`.
 *  ⑤ و`native-sync.js` يفتح `frame-src` للجسر في نسخة التطبيق.
 *  ⑥ وعنوانُ عودةِ المصادقة الخارجيّة ليس `window.location.origin` في التطبيق.
 *
 * 🪤 وتُجرَّد التعليقاتُ قبل كلّ فحصٍ نصّيّ: تعليقاتُ v17.06 نفسُها تذكر
 *    `localhost` و`window.location.origin` حرفياً وهي تشرح العيب.
 */
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, '..', ...p);
const read = (f) => (fs.existsSync(R(f)) ? fs.readFileSync(R(f), 'utf8') : null);
const strip = (s) => (s || '')
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/^[ \t]*\*[^\n]*$/gm, '')
    .replace(/<!--[\s\S]*?-->/g, '');

const ok = [], bad = [];
const check = (l, pass, hint) => (pass ? ok : bad).push(pass ? l : `${l}${hint ? ' — ' + hint : ''}`);

// ① ملفّا الجسر + تسجيلُهما للنسخ
const bridgeHtml = read('turnstile-bridge.html');
const bridgeJs = read('turnstile-bridge.js');
check('الجسر: صفحةُ التحقّق موجودة', bridgeHtml !== null);
check('الجسر: سكربتُه ملفٌّ مستقلّ', bridgeJs !== null,
    'سكربتٌ مضمّنٌ تحجبه `script-src self` صامتاً');
const copyStatic = strip(read('scripts/copy-static.js'));
for (const f of ['turnstile-bridge.html', 'turnstile-bridge.js']) {
    check(`الجسر: «${f}» مسجَّلٌ في copy-static`, copyStatic.includes(`'${f}'`),
        'ملفٌّ غيرُ مسجَّلٍ لا يصل dist — فيعود 404 ويبقى الدخولُ معطّلاً');
}

// ② تفرُّعُ الودجت
const widget = strip(read('src/components/TurnstileWidget.tsx'));
/**
 * 🪤 وأوّلُ صيغةٍ لهذين الفحصين **مرّت كاذبة**: كانت `/isNativePlatform/` على
 *    الملفّ كلِّه، فحين كُسر الشرطُ إلى `if (false)` بقيت الكلمةُ في تعريف
 *    `isNativeApp` ومرّ الفحص. المقيسُ الصحيحُ **بنيةُ الفرع** لا وجودُ كلمة.
 */
check('الودجت: المصدرُ الحقيقيُّ للشرط هو Capacitor',
    /isNativeApp\s*=\s*\(\)[\s\S]{0,160}?Capacitor\?\.isNativePlatform/.test(widget),
    'شرطٌ لا يقرأ الجسرَ الأصليَّ يمكن قلبُه من المتصفّح');
check('الودجت: الفرعُ الأصليُّ يُصيّر الجسر',
    /if\s*\(\s*isNativeApp\(\)\s*\)\s*\{\s*return\s*<NativeBridge/.test(widget),
    'بلا الفرع تبقى الودجت على `localhost` ويعود 110200');
check('الودجت: الجسرُ مستورَدٌ كسولاً',
    /lazyBoundary[\s\S]{0,120}?TurnstileBridge/.test(widget),
    'استيرادٌ ساكنٌ يُدخل الجسرَ في حزمة دخولِ كلّ زائرٍ على الويب');

// ③ + ④ عقدُ الجسر
const comp = strip(read('src/components/TurnstileBridge.tsx'));
check('الجسر: يفحص ev.origin بدقّة',
    /ev\.origin\s*!==\s*TURNSTILE_BRIDGE_ORIGIN/.test(comp),
    'بلا فحصِ الأصل يُقبل رمزٌ من أيّ إطار');
check('الجسر: يُحمَّل من نطاقنا لا من أصل الصفحة',
    /TURNSTILE_BRIDGE_ORIGIN/.test(comp) && !/window\.location\.origin/.test(comp),
    'أصلُ الصفحة داخل التطبيق هو `localhost` — وهو عينُ العيب');
const origin = strip(read('src/data/siteOrigin.ts'));
check('الجسر: الأصلُ المُعلَن هو نطاقُ الإنتاج',
    /https:\/\/www\.takisa\.net/.test(origin) && !/localhost/.test(origin));

// ⑤ سياسةُ التطبيق تسمح بالإطار
const nsync = strip(read('scripts/native-sync.js'));
/**
 * 🪤 وهذا الفحصُ أيضاً مرّ كاذباً أوّلَ مرّة: النمطُ `frame-src…BRIDGE_ORIGIN`
 *    خلالَ ثمانين محرفاً طابق **كتلةَ التحقّق** في نهاية `native-sync.js`
 *    (وفيها الاسمان متجاوران) لا سطرَ الترقيع. المرساةُ الآن نداءُ `replace`
 *    بعينه. (درسُ «التعبيرُ النمطيّ يمتدّ عبر الملفّ»، v15.xx.)
 */
check('المزامنة: تفتح frame-src للجسر في نسخة التطبيق',
    /\.replace\(\s*\/frame-src[^\n]*BRIDGE_ORIGIN/.test(nsync),
    'بلا ذلك تحجب سياسةُ التطبيق الإطارَ فلا يصل رمزٌ أبداً');

// ⑥ عنوانُ عودةِ المصادقة
const auth = strip(read('src/services/authService.ts'));
const iOauth = auth.indexOf('signInWithOAuth');
if (iOauth !== -1) {
    const region = auth.slice(Math.max(0, iOauth - 400));
    check('المصادقة الخارجيّة: لا redirectTo بأصل الصفحة',
        !/redirectTo:\s*window\.location\.origin/.test(region),
        'داخل التطبيق هو عنوانٌ محلّيٌّ لا يقبله GoTrue فتضيع العودة');
    check('المصادقة الخارجيّة: تمرّ بـoauthRedirectTo', /oauthRedirectTo\(\)/.test(region));
}
check('المصادقة الخارجيّة: NATIVE_AUTH_REDIRECT مستعمَلٌ فعلاً',
    /NATIVE_AUTH_REDIRECT/.test(auth),
    'كان مُعرَّفاً بصفر مرجعٍ خارج تعريفه — ثابتٌ ميّت');

// ⑦ وسياسةُ مسارِ الجسر تسمح بالتأطير من أصل التطبيق
const vj = JSON.parse(read('vercel.json'));
const rule = (vj.headers || []).find(h => h.source === '/turnstile-bridge.html');
check('الترويسات: للجسر قاعدتُه الخاصّة', !!rule,
    'القاعدةُ العامّة `X-Frame-Options: DENY` تمنع التأطير');
if (rule) {
    const csp = (rule.headers || []).find(h => h.key === 'Content-Security-Policy');
    const fa = csp ? (csp.value.match(/frame-ancestors[^;]*/) || [''])[0] : '';
    check('الترويسات: frame-ancestors يسمح بأصل آيفون', /capacitor:/.test(fa),
        `الحالي «${fa}» — ومخطَّطُ آيفون هو capacitor:`);
    check('الترويسات: ويسمح بأصل أندرويد', /https:\/\/localhost/.test(fa));
}

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) {
    console.error(`\n✗ الدخولُ في التطبيق: ${bad.length} إخفاقاً — البناء متوقّف.`);
    process.exit(1);
}
console.log(`\n✅ الدخولُ ممكنٌ داخل التطبيق: ${ok.length} فحوص · صفرُ إخفاق`);
