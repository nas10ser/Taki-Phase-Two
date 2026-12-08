#!/usr/bin/env node
/**
 * check-splash-failopen.js — شاشةُ البدء تفشل مفتوحةً لا مغلقة (v16.78)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **وُلد من رفضِ أبل، ٧ ديسمبر ٢٠٢٦ — البند 2.1(a):**
 *    «We were unable to access the app because your app launched into a
 *     non-interactive splash screen.»
 *    (iPad Air 11″ M3 · iPhone 17 Pro Max · iPadOS 27.2.1 · iOS 27.3)
 *
 *    السبب: `launchAutoHide: false` جعل ظهورَ التطبيق **مشروطاً** بتنفيذ سطرٍ
 *    من جافاسكربت. وفي `initNative` سبق الإخفاءَ `await` على إضافةٍ أخرى —
 *    و`try/catch` يمسك الخطأ لا التعلّق، فنداءٌ بلا جوابٍ يوقف السطر ويبقى
 *    المستخدم أمام صورةٍ جامدة.
 *
 * العقدُ المحروس هنا:
 *  ① `launchAutoHide` ليست `false` — فالنظامُ يُخفيها ولو لم يعمل أيُّ كود.
 *  ② وفي `initNative` يقع إخفاءُ الشاشة **قبل** أيّ استيرادِ إضافةٍ أخرى.
 *  ③ ولا `await` عارٍ على إضافةٍ قبل الإخفاء.
 */
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, '..', ...p);
const read = (f) => (fs.existsSync(R(f)) ? fs.readFileSync(R(f), 'utf8') : null);
/** يُجرّد التعليقات فلا يتّهم الحارسُ النصَّ الذي يحرسه (درس v15.00). */
const strip = (s) => s
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/^[ \t]*\*[^\n]*$/gm, '');

const ok = [], bad = [];
const check = (label, pass, hint) => (pass ? ok : bad).push(pass ? label : `${label}${hint ? ' — ' + hint : ''}`);

const cfg = strip(read('capacitor.config.ts') || '');
check('الإعداد: launchAutoHide ليست false',
    !/launchAutoHide\s*:\s*false/.test(cfg),
    'بـfalse يصير ظهورُ التطبيق مشروطاً بتنفيذ جافاسكربت — وهذا نصُّ رفضِ أبل');
check('الإعداد: launchAutoHide مُعلَنةٌ true صراحةً',
    /launchAutoHide\s*:\s*true/.test(cfg),
    'الافتراضُ الضمنيُّ لا يُعتمد — يُكتب صراحةً فيُقرأ');

const nat = strip(read('src/native/capacitor.ts') || '');
const iSplash = nat.indexOf("@capacitor/splash-screen");
const iStatus = nat.indexOf("@capacitor/status-bar");
check('الكود: إخفاءُ الشاشة مكتوب', iSplash !== -1);
check('الكود: الإخفاءُ يسبق أيَّ إضافةٍ أخرى',
    iSplash !== -1 && (iStatus === -1 || iSplash < iStatus),
    'إضافةٌ تتعلّق قبل الإخفاء تترك المستخدمَ أمام شاشةٍ جامدة');

/**
 * أوّلُ إضافةٍ تُنتظر داخل `initNative` يجب أن تكون شاشةَ البدء نفسَها.
 * 🪤 وفحصي الأوّلُ كان «لا `await import(` قبل الإخفاء» — فأمسك **نداءَ
 *    الإخفاء نفسَه**، لأنه هو أيضاً `await import(`. فحصٌ فظٌّ يتّهم ما يحرسه.
 *    المقيسُ الصحيح: **ترتيبُ الإضافات**، لا وجودُ الكلمة.
 */
const iInit = nat.indexOf('export async function initNative');
if (iInit !== -1) {
    const body = nat.slice(iInit);
    const first = [...body.matchAll(/await\s+import\(\s*['"]@capacitor\/([a-z-]+)['"]/g)][0];
    check('الكود: أوّلُ إضافةٍ تُنتظر هي شاشةُ البدء',
        !!first && first[1] === 'splash-screen',
        first ? `أوّلُها «${first[1]}» — وتعلّقُها يحبس المستخدمَ أمام شاشةٍ جامدة`
              : 'لم أجد أيَّ انتظارِ إضافةٍ — تغيّرت البنية، يُراجَع الحارس');
}

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) {
    console.error(`\n✗ شاشةُ البدء: ${bad.length} إخفاقاً — البناء متوقّف.`);
    process.exit(1);
}
console.log(`\n✅ شاشةُ البدء تفشل مفتوحة: ${ok.length} فحوص · صفرُ إخفاق`);
