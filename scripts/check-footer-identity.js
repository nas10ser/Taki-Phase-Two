#!/usr/bin/env node
/**
 * التذييل: هويّةُ المنشأة تظهر، و«شكواي» لا تنكسر (v17.05)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 أمرُ ناصر: «في الفوتر شكواي عدّل التنسيق حقّها · وأضف رقم وثيقة العمل في
 *    الفوتر مثل المواقع العالميّة FL-306963628».
 *
 * ① **رقمُ الوثيقة**: البنيةُ كانت موجودةً (`OperatorIdentityBlock`) لكنها
 *    تُصيَّر `null` إلّا باكتمال **ثلاث** قيم — والاسمُ النظاميُّ والعنوانُ
 *    الوطنيُّ لم يُدخلا بعد، فلم يظهر شيء. وقاعدةُ v15.81 كانت تمنع **لافتةً
 *    فارغة** («السجل التجاري: » بلا قيمة) — وذاك يُمنع بترشيح الصفوف لا بكتم
 *    البيان كلِّه. فصارت **سطرُ التذييل تعرض ما وُجد**، والبطاقةُ الكاملة
 *    والبياناتُ المنظّمة تبقيان على الاكتمال (هويّةٌ ناقصةٌ تصل محرّكاتِ
 *    البحث وتبقى فيها).
 *
 * ② **التسميةُ تتبع شكلَ الرقم**: «السجل التجاري / وثيقة العمل الحر» معاً
 *    تُجبر القارئَ أن يحزر أيَّهما نحن، وهما نظامان مختلفان.
 *
 * ③ **«شكواي»**: الغلافُ أُضيف في v16.81 ليمنعها أن تقع وحدَها في سطر، لكنه
 *    كان `flexWrap: 'wrap'` فينكسر الزوجُ **داخلياً** إلى سطرين مزاحَين.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const R = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const strip = (t) => t
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '');

let pass = 0, fail = 0;
const ck = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };

console.log('\nالتذييل: الهويّة و«شكواي»');

// ── ① التسميةُ بحسب الشكل — تُشغَّل فعلاً لا تُقرأ ──────────────────────
const { operatorRegistryLabel } = require(path.join(ROOT, 'shared/operatorIdentity.js'));
ck('«FL-306963628» ⇒ وثيقة العمل الحر',
    operatorRegistryLabel({ registryNumber: 'FL-306963628' }, 'ar') === 'وثيقة العمل الحر',
    operatorRegistryLabel({ registryNumber: 'FL-306963628' }, 'ar'));
ck('وبالإنجليزية Freelance document',
    operatorRegistryLabel({ registryNumber: 'FL-306963628' }, 'en') === 'Freelance document');
ck('وسجلٌّ تجاريٌّ عشرةُ أرقام ⇒ السجل التجاري',
    operatorRegistryLabel({ registryNumber: '1010101010' }, 'ar') === 'السجل التجاري');
ck('وما لا يُعرف شكلُه يبقى بالتسمية الجامعة',
    /\//.test(operatorRegistryLabel({ registryNumber: 'X9' }, 'ar')),
    'لا نُسمّي ما لا نعرف');

// ── ② سطرُ التذييل يعرض ما وُجد · والبطاقةُ على الاكتمال ───────────────
const blk = strip(R('src/components/OperatorIdentityBlock.tsx'));
ck('سطرُ التذييل غيرُ مشروطٍ باكتمال الثلاثة',
    /if \(variant === 'line'\)[\s\S]{0,160}?if \(!shown\.length\) return null;/.test(blk),
    'كان `if (!id.complete) return null` قبله فلا يظهر رقمٌ أُدخل وحده');
ck('ويعرض الصفوفَ ذاتَ القيمة وحدها (لا لافتةَ فارغة)',
    /const shown = all\.filter\(\(\[, v\]\) => String\(v \|\| ''\)\.trim\(\)\)/.test(blk)
    && /shown\.map\(/.test(blk));
ck('والبطاقةُ الكاملة ما زالت على الاكتمال',
    /if \(!id\.complete\) return null;[\s\S]{0,80}?const rows = all;/.test(blk),
    'بطاقةُ هويّةٍ ناقصةٍ على صفحةٍ قانونيّة أسوأُ من غيابها');
ck('والبياناتُ المنظّمة كذلك',
    /if \(st\.complete\) applyOperatorIdentityToJsonLd/.test(strip(R('src/data/operatorIdentity.ts'))),
    'هويّةٌ ناقصةٌ في Organization تصل محرّكاتِ البحث وتبقى فيها');
ck('والتسميةُ تُقرأ من المصدر الواحد',
    /registryLabel\(id,/.test(blk) && /operatorRegistryLabel/.test(strip(R('src/data/operatorIdentity.ts'))));

// ── ③ «شكواي» وحدةٌ لا تنكسر ────────────────────────────────────────────
const ft = strip(R('src/components/SiteFooter.tsx'));
ck('زوجُ الشكوى لا يلتفّ داخلياً (nowrap)',
    /flexWrap: 'nowrap'/.test(ft),
    'بـwrap ينكسر الزوجُ إلى سطرين مزاحَين — وهو ما رآه ناصر');
ck('ومحاذاةٌ واحدةٌ للزرّ والرابط',
    (ft.match(/alignItems: 'center'/g) || []).length >= 2,
    '`<button>` و`<a>` محاذاتُهما الافتراضيّةُ تختلف');
ck('والزوجُ ما زال وحدةً واحدة (لا يعود «شكواي» وحدَه في سطر)',
    /<span style=\{\{ display: 'flex', flexWrap: 'nowrap'[\s\S]{0,700}?شكواي/.test(ft));

console.log(`\n${fail ? '❌' : '✅'} ${pass} ناجحاً · ${fail} فاشلاً\n`);
process.exit(fail ? 1 : 0);
