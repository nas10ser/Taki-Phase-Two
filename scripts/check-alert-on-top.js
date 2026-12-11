#!/usr/bin/env node
/**
 * نافذةُ التنبيه فوق كلّ طبقةِ صفحة (v16.91)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر: «زرُّ إبلاغ لا ينقر مباشرة بل يعلق الضغط، وبعد عدّة نقرات
 *    يختفي وتظهر جميع النقرات».
 *    السببُ مقيس: `ReportDialog` طبقتُه `100000` ونافذةُ التنبيه العامّة
 *    `99999` — فالتنبيهُ الذي **ترفعه الورقةُ نفسُها** («اكتب سبب البلاغ»)
 *    يُرسم **خلفها** ويُحجب عن النقر. والتنبيهاتُ تُصفّ في طابور
 *    (`dialogQueue`) فكلُّ نقرةٍ تُضيف تنبيهاً مخفيّاً — ثمّ تظهر كلُّها
 *    دفعةً واحدة لحظةَ إغلاق الورقة. هذا نصُّ بلاغه حرفاً بحرف.
 *
 * ⇒ العقد: **التنبيهُ آخرُ ما تفاعل معه المستخدم، فهو الأعلى دائماً.**
 *    ويشمل ذلك `customConfirm` — الكتلةُ نفسُها تخدم الاثنين.
 *
 * 🪤 ولا يُفحص برقمٍ مكتوب: يُقاس **أعلى طبقةِ صفحة موجودة فعلاً** في
 *    `src/` ويُشترط أن تعلوها نافذةُ التنبيه. فورقةٌ جديدة بطبقةٍ أعلى
 *    تُسقط هذا الفحص بدل أن تُعيد العيبَ بصمت.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const strip = (t) => t
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '');

let pass = 0, fail = 0;
const ck = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };

console.log('\nنافذةُ التنبيه فوق كلّ طبقة');

const walk = (dir, out = []) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p, out); }
        else if (/\.(tsx|ts)$/.test(e.name)) out.push(p);
    }
    return out;
};

const ctxPath = path.join(root, 'src/context/AppContext.tsx');
const ctx = strip(fs.readFileSync(ctxPath, 'utf8'));

// طبقةُ نافذة التنبيه/التأكيد — تُقرأ من موضعها لا من رقمٍ مكتوبٍ هنا
const m = /\{dialogConfig && \([\s\S]{0,400}?zIndex:\s*(\d+)/.exec(ctx);
ck('قُرئت طبقةُ نافذة التنبيه', !!m, 'ضاعت المرساةُ — الفحصُ أعمى، أوقِف');
const alertZ = m ? Number(m[1]) : -1;

// أعلى طبقةِ صفحةٍ موجودة فعلاً (ما عدا نافذة التنبيه نفسَها)
let top = { z: -1, where: '' };
for (const f of walk(path.join(root, 'src'))) {
    const s = strip(fs.readFileSync(f, 'utf8'));
    for (const mm of s.matchAll(/zIndex:\s*(\d{5,})/g)) {
        const z = Number(mm[1]);
        if (f === ctxPath && z === alertZ) continue;      // لا تُقارَن بنفسها
        if (z > top.z) top = { z, where: `${path.relative(root, f)} (${z})` };
    }
}

ck(`نافذةُ التنبيه (${alertZ}) أعلى من أعلى طبقةِ صفحة ${top.where}`,
    alertZ > top.z,
    'تنبيهٌ تحت ورقةٍ = نقرةٌ لا تفعل شيئاً، ثمّ تنبيهاتٌ متراكمةٌ تظهر دفعةً واحدة');
ck('وهي نفسُها لـ`customConfirm` (كتلةٌ واحدة)',
    /dialogConfig\.type === 'confirm'/.test(ctx),
    'لو انفصلا لاحتاج كلٌّ منهما إصلاحاً');

console.log(`\n${fail ? '❌' : '✅'} طبقةُ التنبيه: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
