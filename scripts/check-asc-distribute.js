#!/usr/bin/env node
/**
 * check-asc-distribute.js — **التوزيعُ للاختبار وحده، ولا يُهدم البناء** (v17.12)
 * ═══════════════════════════════════════════════════════════════════════════
 * العقودُ المحروسة:
 *  ① الخطوةُ تقع **بعد** الرفع وتشترط نجاحه.
 *  ② وهي `continue-on-error`، **والسكربتُ نفسُه لا يخرج بغير صفر إطلاقاً** —
 *    رفعةٌ نجحت لا تُهدم لأجل راحةٍ لم تتمّ.
 *  ③ ولا تمسّ نشرَ المتجر: لا `appStoreVersions` ولا `reviewSubmissions` ولا
 *    `betaAppReviewSubmissions`. الكتابةُ الوحيدةُ `betaGroups/…/builds`.
 *  ④ وتوقيعُ ES256 بصيغة JOSE (`ieee-p1363`) — وبالصيغة الافتراضيّة (DER)
 *    يردّ أبل **401 صامتاً**. قِيس بخادمِ محاكاةٍ يتحقّق من التوقيع فعلاً:
 *    بـDER ⇒ «تعذّر قراءةُ التطبيق (401)».
 *  ⑤ وعمرُ التوكن ≤ ٢٠ دقيقة — سقفُ أبل المنصوص عليه في وثيقتها.
 *  ⑥ ولا يُطبع سرٌّ: لا المفتاحُ ولا التوكن.
 *
 * 🪤 وتُجرَّد التعليقاتُ قبل كلّ فحص: ترويسةُ السكربت تذكر `appStoreVersions`
 *    لتقول إنها **ممنوعة** — وحارسٌ يقرأ تعليقَه يُفشل الكودَ السليم.
 */
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, '..', ...p);
const strip = (s) => (s || '')
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/^[ \t]*\*[^\n]*$/gm, '')
    .replace(/^\s*#[^\n]*$/gm, '');

const ok = [], bad = [];
const check = (l, pass, hint) => (pass ? ok : bad).push(pass ? l : `${l}${hint ? ' — ' + hint : ''}`);

const srcRaw = fs.existsSync(R('scripts/asc-distribute-build.js'))
    ? fs.readFileSync(R('scripts/asc-distribute-build.js'), 'utf8') : null;
check('السكربتُ موجود', srcRaw !== null);
if (srcRaw) {
    const src = strip(srcRaw);
    check('② لا خروجَ بغير صفر',
        !/process\.exit\(\s*[1-9]/.test(src),
        'خروجٌ بغير صفرٍ يهدم رفعةً نجحت');
    check('③ لا مساسَ بنشر المتجر',
        !/appStoreVersions|reviewSubmissions|betaAppReviewSubmissions/.test(src),
        'أمرُ ناصر: الاختبارُ فقط حالياً');
    const writes = [...src.matchAll(/call\(\s*'(POST|PATCH|DELETE)'\s*,\s*`([^`]+)`/g)].map((m) => `${m[1]} ${m[2]}`);
    check('③ب والكتابةُ الوحيدةُ إلى مجموعة الاختبار',
        writes.length === 1 && /betaGroups\/\$\{[^}]+\}\/relationships\/builds/.test(writes[0]),
        `الكتاباتُ الحاليّة: ${writes.join(' · ') || 'لا شيء'}`);
    check('④ توقيعُ JOSE لا DER',
        /dsaEncoding:\s*'ieee-p1363'/.test(src),
        'بالصيغة الافتراضيّة يردّ أبل 401 صامتاً — مقيسٌ بخادم محاكاة');
    const exp = /exp:\s*now\s*\+\s*(\d+)\s*\*\s*60/.exec(src);
    check('⑤ عمرُ التوكن ≤ ٢٠ دقيقة',
        !!exp && Number(exp[1]) <= 20,
        exp ? `الحالي ${exp[1]} دقيقة` : 'تعذّرت قراءةُ العمر');
    check('⑦ ونتيجتُه تُكتب تنويهاً مقروءاً بلا توكن',
        /GITHUB_ACTIONS/.test(src) && /::\$\{lvl\} title=|::notice title=|::warning title=/.test(src),
        'سجلُّ الخطوة يحتاج توكنَ إدارة — فبلا تنويهٍ تقول «نجحت» ولا نعرف ماذا فعلت');
    check('⑥ ولا يُطبع سرّ',
        !/console\.log\([^)]*\b(token|keyPem|ASC_KEY)\b/.test(src),
        'طباعةُ توكنٍ تُسرّب مفتاحَ حسابِ أبل');
}

const wfRaw = fs.existsSync(R('.github/workflows/build-ios.yml'))
    ? fs.readFileSync(R('.github/workflows/build-ios.yml'), 'utf8') : null;
check('سيرُ آيفون موجود', wfRaw !== null);
if (wfRaw) {
    const iUp = wfRaw.indexOf('- name: الرفعُ إلى App Store Connect');
    const iDi = wfRaw.indexOf('- name: إسنادُ النسخة إلى مختبِري TestFlight');
    check('① الخطوةُ مربوطةٌ بالسير', iDi !== -1, 'بلا ربطٍ لا يعمل السكربتُ أبداً');
    check('① وتقع بعد الرفع', iUp !== -1 && iDi > iUp, 'قبلَه لا توجد نسخةٌ تُسند');
    const block = iDi === -1 ? '' : wfRaw.slice(iDi, iDi + 700);
    check('① وتشترط نجاحَ الرفع',
        /if:\s*steps\.upload_asc\.outcome == 'success'/.test(block),
        'بلا شرطٍ تعمل على رفعةٍ فاشلة');
    check('② وهي continue-on-error',
        /continue-on-error:\s*true/.test(block),
        'طبقةُ أمانٍ ثانية فوق خروج السكربت بصفر');
    check('② ولها سقفٌ زمنيّ',
        /timeout-minutes:\s*\d+/.test(block),
        'انتظارُ معالجةِ أبل بلا سقفٍ يُعلّق الوظيفة');
}

// 🔴 والمجموعةُ الداخليّةُ لا تُسنَد إليها حزمة: أبل تردّ ٤٢٢ «Cannot add
//    internal group to a build»، ومختبِروها يستلمون كلَّ حزمةٍ تلقائياً.
//    (قِيس على تشغيلٍ حقيقيّ في v17.18، وأُثبت بأن ناصر استلم ١٧٫٠٦ قبل
//    وجود هذه الخطوة أصلاً.)
{
    const src = fs.readFileSync(R('scripts/asc-distribute-build.js'), 'utf8');
    const body = src.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/^[ \t]*\/\/[^\n]*$/gm, '');
    const iIn = body.indexOf("pick.attributes?.isInternalGroup === true");
    const iPost = body.indexOf("relationships/builds`,");
    check('③ والداخليّةُ لا تُسنَد — تُستثنى قبل النداء',
        iIn > 0 && iPost > iIn,
        'أبل تردّ 422 للمجموعة الداخليّة — والنداءُ زائدٌ أصلاً');
}

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) {
    console.error(`\n✗ توزيعُ الاختبار: ${bad.length} إخفاقاً — البناء متوقّف.`);
    process.exit(1);
}
console.log(`\n✅ التوزيعُ للاختبار وحده ولا يهدم البناء: ${ok.length} فحوص · صفرُ إخفاق`);
