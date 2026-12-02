#!/usr/bin/env node
/**
 * check-demographics-claim — الجنسُ والفئةُ العمريّة: الوثيقةُ تقول ما يفعله الكود
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 العيبُ المقيس (٢ ديسمبر ٢٠٢٦): سياسةُ الخصوصية كانت تَعِد بأن الجنسَ
 *    والفئةَ العمريّة يُستعملان في «تحسين ما يُعرض عليك» — و**صفرُ موضعٍ**
 *    يقرؤهما لذلك. قِيس على جدة: ثلاثُ دوالٍّ وحدها تلمس `age_band`
 *    (`admin_demographics` تقرأ مجمّعاً · `handle_new_user` تكتب ·
 *    `purge_expired_accounts` تمحو)، و`browse_deals` تُرشّح `deals.gender`
 *    (الفئةَ المستهدفةَ التي يختارها التاجر) لا `users.gender`.
 *    ⇒ «وثيقةٌ تَعِد بما لا يُنفَّذ أسوأ من وثيقةٍ لا تَعِد» (درس v14.82).
 *
 * 🪤 ويُحرَس **الاتّجاهان**: أن الوعدَ الكاذب لم يرجع، وأن الإفصاحَ نفسَه لم
 *    يختفِ — فجمعٌ بلا إفصاحٍ أسوأ من إفصاحٍ بلا دقّة.
 *
 * 🪤 والنصُّ الجديد يحمل **نفياً صريحاً** («الترتيبُ والتصفية لا يعتمدان على
 *    جنسك ولا فئتك العمرية») — والنفيُ التزامٌ مستقبليّ. فالفحصُ ٤ يحرس
 *    **شطرَي** النفي معاً: `users.gender` و`age_band`. وكُتب أوّلاً على
 *    `age_band` وحده، فجُرِّب بحقن تخصيصٍ **بالجنس** في `Home.tsx` فمرّ
 *    أخضرَ — أي أنّ الحارسَ كان يحرس نصفَ الجملة. (وُسّعت الإبرة وقِيست:
 *    صفرُ إيجابيّةٍ كاذبة على نفس الملفّات، وتُسمّي الملفَّ عند الحقن.)
 * 🪤 ولا تُستعمل إبرةُ `gender` العارية: `deals.gender` تملأ لوحةَ التاجر
 *    ومستودعَ العروض وخدمةَ البوت — فتصرخ كذباً في عشرات المواضع.
 */
const fs = require('fs');
const path = require('path');
const { walk } = require('./lib/walk');   // 🪤 لا git: Vercel تبني من أرشيف

const ROOT = path.join(__dirname, '..');
const read = (rel) => { try { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); } catch { return null; } };

let pass = 0; const errors = [];
const check = (name, ok, why) => { if (ok) pass++; else errors.push(`${name}${why ? ' — ' + why : ''}`); };

const PRIV = read('src/pages/legal/Privacy.tsx');
if (PRIV == null) { console.error('❌ src/pages/legal/Privacy.tsx غير موجود'); process.exit(1); }

// ── ١) الوعدُ الكاذب غائب ──────────────────────────────────────────────────
check('لا وعدَ بتخصيصٍ بالجنس/العمر (عربي)',
    !/وتحسين\s+ما\s+يُعرض\s+عليك/.test(PRIV),
    'النصّ يَعِد بتحسين ما يُعرض على المستخدم — ولا كودَ ينفّذه');
check('لا وعدَ بتخصيصٍ بالجنس/العمر (إنجليزي)',
    !/improve\s+what\s+you\s+are\s+shown/i.test(PRIV),
    'the English text still promises personalisation');

// ── ٢) الإفصاحُ عن الجمع باقٍ (الاتّجاه الثاني) ────────────────────────────
check('الإفصاحُ عن سؤالَي التسجيل باقٍ (عربي)', /الفئة العمرية/.test(PRIV),
    'جمعٌ بلا إفصاح');
check('الإفصاحُ عن سؤالَي التسجيل باقٍ (إنجليزي)', /age range/i.test(PRIV),
    'collection without disclosure');

// ── ٣) الغرضُ الحقيقيُّ مكتوبٌ صراحةً ──────────────────────────────────────
check('النصُّ ينفي التخصيصَ صراحةً (عربي)',
    /لا\s+تُستعمل\s+في\s+تخصيص\s+ما\s+يُعرض\s+لك/.test(PRIV));
check('النصُّ ينفي التخصيصَ صراحةً (إنجليزي)',
    /not\s+used\s+to\s+personalise\s+what\s+you\s+are\s+shown/i.test(PRIV));

// ── ٤) ولا قارئَ لجنسِ الحساب ولا فئتِه خارج أسطح الجمع والإدارة ───────────
// 🪤 المدى يُثبَت غيرَ فارغ: فحصٌ على صفر ملفٍّ يمرّ أخضرَ دائماً.
const ALLOW = new Set(['src/pages/Register.tsx']);
const ACCOUNT_FIELD = /\buser\??\.gender\b|\busers\.gender\b|\buser\??\.age_band\b|\bage_band\b/;
const files = walk(ROOT, ['src'], /\.tsx?$/);
check('مدى الفحص غيرُ فارغ', files.length > 0, 'لم يُمسح أيُّ ملفّ');
for (const rel of files) {
    if (ALLOW.has(rel) || /(^|\/)admin\//.test(rel)) continue;
    const src = read(rel);
    if (src && ACCOUNT_FIELD.test(src)) {
        errors.push(`${rel} — يقرأ جنسَ الحساب أو فئتَه العمريّة خارج أسطح الجمع والإدارة؛ إن صار يُخصّص فالوثيقةُ تُعدَّل أوّلاً`);
    }
}

console.log(`${errors.length === 0 ? '✅' : '❌'} check-demographics-claim: ${pass} نجح · ${errors.length} فشل`);
for (const e of errors) console.error('   • ' + e);
process.exit(errors.length === 0 ? 0 : 1);
