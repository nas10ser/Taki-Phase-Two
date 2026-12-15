#!/usr/bin/env node
/**
 * check-no-owner-pii.js — **لا بياناتٍ شخصيّةً في مستودعٍ عامّ** (v17.13)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 سؤالُ ناصر «هل تُرفع جميعُ الملفّات لجيتهاب؟» كشف ما لم يكن يسأل عنه:
 *    **جوّالُه الشخصيُّ في ٣ ملفّات وبريدُه في ٣** داخل مستودعٍ عامّ. ولم
 *    يكن أيٌّ منها وظيفياً — فخمسةٌ في تعليقاتٍ تشرح بلاغاً، وواحدٌ قيمةُ
 *    اختبار. (والقاعدةُ في CLAUDE.md: «المستودعُ عامّ: لا سرَّ ولا بياناتِ
 *    عملاءَ فيه إطلاقاً» — وبيانُ المالك أولى.)
 *
 * ما يُحرَس: أيُّ جوّالٍ سعوديٍّ **حقيقيِّ الشكل** أو بريدٍ شخصيٍّ في ملفٍّ
 * متتبَّع. والقوالبُ مسموحة (`05XXXXXXXX` · `@example.com` · `@x.invalid`).
 *
 * 🪤 ولا تُكتب القيمةُ المحظورةُ في هذا الملفّ: حارسٌ يحمل السرَّ الذي يحرسه
 *    يُسرّبه بنفسه. تُقارَن **ببصمةٍ** (SHA-256 مقطوعة) لا بالنصّ.
 * 🪤 ويُقاس على `git ls-files` لا على القرص: ما لا يُتتبَّع لا يُرفع.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.join(__dirname, '..');

const h = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);
/** بصماتُ ما يجب ألّا يظهر. القيمُ نفسُها ليست هنا. */
const FORBIDDEN = new Set([
    // 🪤 وهاتان البصمتان كُتبتا أوّلَ مرّةٍ **مخترَعتين**، فمرّ الحارسُ
    //    كاذباً على ملفّاتٍ تحمل القيمَ فعلاً. تُولَّد من القيمة نفسِها:
    //    `sha256(القيمة).slice(0,12)`.
    '75bb1925f4b2', // جوّالُ المالك
    '1d105c1db3f0', // بريدُ المالك
]);

let files = [];
try {
    files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 })
        .split('\n').filter(Boolean);
} catch {
    // 🪤 Vercel تبني من أرشيفٍ بلا `.git` — الفحصُ يُتخطّى هناك ولا يُفشل.
    console.log('ℹ️ بيانات المالك: لا مستودعَ git هنا — يُتخطّى (درس v14.80).');
    process.exit(0);
}

const TEXT = /\.(ts|tsx|js|jsx|json|sql|md|html|css|yml|yaml|txt|sh)$/i;
const hits = [];
for (const f of files) {
    if (!TEXT.test(f)) continue;
    let t = '';
    try { t = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch { continue; }
    const cands = [
        ...(t.match(/(?<![0-9])05[0-9]{8}(?![0-9])/g) || []),
        ...(t.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-z]{2,}/g) || []).map((m) => m.toLowerCase()),
    ];
    for (const c of new Set(cands)) if (FORBIDDEN.has(h(c))) hits.push(f);
}

if (hits.length) {
    console.error('\n❌ بياناتُ المالك الشخصيّة في مستودعٍ عامّ');
    for (const f of new Set(hits)) console.error('   • ' + f);
    console.error('\n   استبدلها بقالبٍ (`05XXXXXXXX` · «بريدِ المالك») — فلا موضعَ منها وظيفيّ.\n');
    process.exit(1);
}
console.log(`✅ لا بياناتٍ شخصيّةً للمالك في ${files.length} ملفّاً متتبَّعاً`);
