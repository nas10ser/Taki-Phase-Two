#!/usr/bin/env node
/**
 * check-shell-var-braces — `$VAR` يليه محرفٌ عربيٌّ = متغيّرٌ لا وجودَ له
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **العيبُ المقيس (٢ ديسمبر ٢٠٢٦)**: سقطت رفعةُ آيفون الأولى بـ
 *    `PNAME»: unbound variable` **بعد** أن رُكّبت الشهادةُ بنجاح، ثمّ سقطت
 *    الثانيةُ بـ`CONTRACT_ARTIFACT_GLOB»: unbound variable` **بعد** أن
 *    اكتمل رفعُ الحزمة إلى أبل فعلاً.
 *
 *    والسببُ واحد: `»` هو `0xC2 0xBB` في UTF-8، وفي محليّةِ منصّة GitHub
 *    يَعُدّ bash البايتَ `0xC2` (Â في لاتينيّ-١) **حرفاً صالحاً في اسمِ
 *    متغيّر**، فيبتلعه في الاسم: `$PNAME»` لا وجودَ له، و`set -u` يقتل
 *    الخطوة. والرسالةُ تظهر في آخرِ سطرٍ من سجلٍّ طويل، بعد نجاحِ كلّ شيء.
 *
 * 🪤 **ومدى الفحص هو الفحص.** أوّلُ مسحٍ لي غطّى `.github/workflows/*.yml`
 *    وحدها فأصلح موضعين — وبقي `release-contract.sh` فسقط البناءُ ثانيةً
 *    في نفس المكان من الرحلة. الآن يُمسح كلُّ `.sh` و`.yml` في المستودع.
 *
 * 🪤 ولا يُفحص داخل التعليقات: شرحُ العيب نفسُه يحوي النمط (فخُّ «حارسٌ
 *    يتّهم النصَّ الذي يحرسه» — دُفع ثمنُه في v14.97 وv15.22 وv16.00).
 */
const fs = require('fs');
const path = require('path');
const { walk } = require('./lib/walk');
const ROOT = path.join(__dirname, '..');

const PAT = /\$([A-Za-z_][A-Za-z0-9_]*)(?=[^\x00-\x7F])/;
const files = walk(ROOT, ['.github', 'scripts', 'supabase'], /\.(sh|ya?ml|bash)$/);
const bad = [];
for (const rel of files) {
    const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n');
    lines.forEach((l, i) => {
        if (l.trim().startsWith('#')) return;        // التعليقُ يشرح ولا يُنفَّذ
        const m = PAT.exec(l);
        if (m) bad.push(`${rel}:${i + 1}  $${m[1]} ⇐ اكتبها \${${m[1]}}`);
    });
}
// 🪤 والمدى يُثبَت غيرُ فارغ: فحصٌ على صفر ملفٍّ يمرّ أخضرَ أبداً.
if (files.length === 0) {
    console.error('❌ لم يُمسح أيُّ ملفّ — تغيّرت البنيةُ فالفحصُ لا يحرس شيئاً.');
    process.exit(1);
}
if (bad.length) {
    console.error(`❌ ${bad.length} موضعاً: متغيّرٌ بلا قوسين يليه محرفٌ غيرُ ASCII`);
    for (const b of bad) console.error('   • ' + b);
    console.error('   السبب: bash يبتلع البايتَ الأوّلَ من المحرف في اسم المتغيّر ⇒ unbound variable.');
    process.exit(1);
}
console.log(`✅ أقواسُ المتغيّرات: ${files.length} ملفّاً · صفرُ متغيّرٍ معرَّضٍ للابتلاع`);
