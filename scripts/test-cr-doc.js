#!/usr/bin/env node
/**
 * check-cr-owner-doc.js — **هويّةُ المالك وصورةُ السجل** (v17.18)
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر: «أضِف رقمَ السجل المدنيّ للتحقّق من السجل التجاريّ عند تسجيله،
 * بالإضافة إلى صورةٍ من السجل تُحفظ في لوحة الأدمن — **والصورةُ صغيرة** فلا
 * تأكل مساحةَ الخادم».
 *
 * العقودُ المحروسة:
 *  ① الحقلان مطلوبان **للسجل التجاريّ وحده**، ويُفحصان قبل النداء.
 *  ② والصورةُ تُضغط **قبل** الرفع — والسقفُ يُقاس **بعد** الضغط لا قبله.
 *  ③ وهويّةُ المالك ليست `cr_national`: نمطُها `^[12][0-9]{9}$` في الواجهة
 *    **وفي القاعدة** — مصدران يتفقان لا واحدٌ يُصدَّق.
 *  ④ والمستودعُ **خاصٌّ** وسقفُه لا يتجاوز ٢ م.ب.
 *  ⑤ ولا يُمسّ `merchant_submit_verification` بمعاملٍ جديد (حِملٌ ثانٍ يُسكت
 *    المنادي — درس v14.25): الربطُ بدالّةٍ صغيرةٍ مستقلّة.
 *  ⑥ والأدمنُ يرى الهويّةَ والصورة.
 *
 * 🪤 وتُجرَّد التعليقاتُ أوّلاً — ملفّاتُ v17.18 تذكر كلَّ هذه الأسماء شرحاً.
 */
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, '..', ...p);
const strip = (s) => (s || '')
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/^[ \t]*\*[^\n]*$/gm, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/^\s*--[^\n]*$/gm, '');
const read = (f) => (fs.existsSync(R(f)) ? strip(fs.readFileSync(R(f), 'utf8')) : null);

const ok = [], bad = [];
const check = (l, pass, hint) => (pass ? ok : bad).push(pass ? l : `${l}${hint ? ' — ' + hint : ''}`);

// ② + ③ أداةُ المستند
const doc = read('src/utils/crDoc.ts');
check('أداةُ المستند موجودة', doc !== null);
if (doc) {
    check('③ نمطُ الهويّة في الواجهة',
        /\^\[12\]\[0-9\]\{9\}\$/.test(doc),
        'هويّةٌ وطنيّة (١…) أو إقامة (٢…) — عشرةُ أرقام');
    check('② الصورةُ تُضغط قبل الرفع',
        /compressImage\(/.test(doc),
        'رفعُ الخام يأكل مساحةَ الخادم — وهو نصُّ أمرِ ناصر');
    check('② والضغطُ عريضٌ ليبقى المستندُ مقروءاً',
        /maxDim:\s*1[2-9]\d\d/.test(doc),
        'مستندٌ يُقرأ لا صورةٌ تُزيَّن — المقاسُ الصغير يُفقد النصّ');
    // 🪤 والسقفُ يُقاس **بعد** الضغط: التحقّقُ يقع على المخرَج لا على الملفّ الخام.
    const i = doc.indexOf('compressImage(');
    const j = doc.indexOf('CR_DOC_MAX_BYTES', i);
    check('② والسقفُ يُقاس بعد الضغط لا قبله',
        i > 0 && j > i,
        'قياسُ الخام يرفض صورةَ هاتفٍ عاديّة (درس v14.72)');
}

// ① الواجهة
const card = read('src/components/seller/VerificationCard.tsx');
check('بطاقةُ التوثيق موجودة', card !== null);
if (card) {
    check('① الحقلان للسجل التجاريّ وحده',
        /const needsDoc = kind === 'cr'/.test(card),
        'بقيّةُ الوثائق لا تطلب صورةَ سجلّ');
    check('① ويُفحصان قبل النداء',
        /needsDoc && !isValidSaudiNid\(nid\)/.test(card) && /needsDoc && !docFile/.test(card),
        'بلا فحصٍ محلّيٍّ يصل التاجرُ إلى رفضٍ من الخادم بلا سبب');
    check('① وفشلُ المرفق يُبلَّغ ولا يُبتلع',
        /uploadDoc\([\s\S]{0,400}?setErr\(/.test(card),
        'طلبٌ بلا مستندٍ يُرفض ولا يفهم التاجرُ لماذا');
    // 🔴 ولا تُعرض البشرى فوق التحذير: كلاهما مُصيَّرٌ في آنٍ واحد، فيقرأ
    //    التاجرُ الأخضرَ ويمضي بطلبٍ بلا مستند. (عيبٌ وقع فعلاً في v17.18.)
    check('①ب ولا بشرى نجاحٍ مع فشلِ المرفق',
        /if \(ok && !docFailed\) setNote\(/.test(card),
        'الأخضرُ فوق الأحمر يُقرأ نجاحاً — والطلبُ يبقى بلا صورة');
    // 🪤 ويُقال له ما تملكه الشاشة: حالةُ «قيد المراجعة» لا تعرض النموذج.
    check('①ج والمخرجُ المذكور موجودٌ في الشاشة',
        !/تعذّر رفعُ الصورة — افتح الطلب/.test(card)
        && /تعذّر رفعُ الصورة — اسحب الطلب/.test(card),
        'توجيهٌ إلى نموذجٍ لا يُعرض في تلك الحالة وعدٌ لا يُنفَّذ');
    // 🔴 والنصُّ يتبع الكود: وعدُ «لا نطلب صورة» صار كذباً على السجل التجاريّ.
    check('①د ولا يَعِد بعدم طلب الصورة حيث يطلبها',
        /needsDoc\s*\n?\s*\?\s*t\(`⏳/.test(card),
        'وعدٌ ينقضه الكودُ في نفس الشاشة');
}

// ⑤ طبقةُ البيانات
const repo = read('src/repositories/verificationRepository.ts');
check('مستودعُ البيانات موجود', repo !== null);
if (repo) {
    check('⑤ الربطُ بدالّةٍ مستقلّة لا بمعاملٍ جديد',
        /merchant_set_verification_doc/.test(repo)
        && !/merchant_submit_verification[\s\S]{0,200}?p_owner_nid/.test(repo),
        'معاملٌ جديدٌ على دالّةٍ حيّةٍ يُنشئ حِملاً ثانياً فيصمت المنادي');
    check('⑤ب والمسارُ يبدأ بهويّة الحساب',
        /\$\{ownerUid\}\/\$\{verId\}\//.test(repo),
        'السياسةُ تقارن أوّلَ مقطعٍ بـauth.uid() — فالمسارُ جزءٌ من الحماية');
    check('⑥ ورابطُ العرض موقَّتٌ لا دائم',
        /createSignedUrl\([^)]*,\s*3600\s*\)/.test(repo),
        'مستندُ هويّةٍ لا يُعطى رابطاً دائماً');
}

// ④ الهجرة
const mig = fs.existsSync(R('supabase/migrations/v17_18_cr_owner_nid_and_doc.sql'))
    ? fs.readFileSync(R('supabase/migrations/v17_18_cr_owner_nid_and_doc.sql'), 'utf8') : null;
check('④ هجرةُ القاعدة موجودة', mig !== null);
if (mig) {
    check('③ب ونمطُ الهويّة في القاعدة أيضاً',
        /owner_nid ~ '\^\[12\]\[0-9\]\{9\}\$'/.test(mig),
        'الواجهةُ تُرشد والقاعدةُ تحكم — ومصدرٌ واحدٌ لا يكفي');
    check('④ المستودعُ خاصٌّ لا عامّ',
        /'verifications'[\s\S]{0,120}?false/.test(mig) && !/'verifications',\s*true/.test(mig),
        'مستنداتُ هويّةٍ في مستودعٍ عامٍّ تُقرأ بلا إذن');
    check('④ب وسقفُه ٢ م.ب فأقلّ',
        /2097152/.test(mig),
        'سقفٌ أكبر يسمح بمستنداتٍ تأكل المساحة');
    check('④ج وثلاثُ سياساتٍ على التخزين',
        /verif_docs_write/.test(mig) && /verif_docs_read/.test(mig) && /verif_docs_del/.test(mig),
        'بلا سياسةٍ لا يكتب أحدٌ — أو يكتب الجميع');
    check('④د والقراءةُ للمالك أو الأدمن وحدهما',
        /taki_admin_perm\('tab_verification'\)/.test(mig),
        'قراءةٌ مفتوحةٌ تُسرّب هويّاتٍ');
}

// ⑥ شاشةُ الأدمن
const rev = read('src/components/admin/verification/VerificationReview.tsx');
check('شاشةُ المراجعة موجودة', rev !== null);
if (rev) {
    check('⑥ الأدمنُ يرى الهويّة', /row\.ownerNid/.test(rev));
    check('⑥ب ويفتح الصورة', /row\.docPath/.test(rev) && /docUrl\(/.test(rev));
    // 🔴 والتطبيقُ المثبَّت يحجب `window.open` **بصمت** — فالزرُّ يبدو ميّتاً
    //    على جهاز ناصر وهو المراجِع. `openExternalUrl` هي الطريقةُ المعتمدة.
    check('⑥ج والفتحُ يعمل داخل التطبيق المثبَّت',
        /openExternalUrl\(url\)/.test(rev) && !/window\.open\(url/.test(rev),
        'window.open محجوبةٌ بصمتٍ في PWA/Capacitor — لا خطأ ولا نافذة');
}

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) {
    console.error(`\n✗ هويّةُ المالك وصورةُ السجل: ${bad.length} إخفاقاً — البناء متوقّف.`);
    process.exit(1);
}
console.log(`\n✅ هويّةُ المالك وصورةُ السجل: ${ok.length} فحوص · صفرُ إخفاق`);
