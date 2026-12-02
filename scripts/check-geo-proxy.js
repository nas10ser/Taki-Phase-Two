#!/usr/bin/env node
/**
 * check-geo-proxy — الترميزُ العكسيُّ لا يخرج من جهاز المستخدم (v16.65)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 العيبُ المقيس (٢ ديسمبر ٢٠٢٦): `BuyerAddressCard` و`DealDetails` كانتا
 *    تناديان مزوّدَ بيانات الخرائط **من جهاز المشتري** بإحداثيّاتٍ كاملة (ستُّ
 *    خانات)، وأحدُ المسارين **تلقائيٌّ** (فتحُ محرّر عنوانٍ جديد على تثبيتٍ
 *    حيّ) — فالإحداثيُّ الدقيق يخرج بلا ضغطةٍ واحدة. وذلك يفرض «نعم، يُشارَك
 *    الموقعُ الدقيق مع أطرافٍ ثالثة» في استمارة Google Play.
 *
 * 🪤 **والسياسةُ وحدها ليست حارساً كافياً.** إسقاطُ المضيف من `connect-src`
 *    يجعل أيَّ عودةٍ تفشل **بصمت**: `fetch` يُحجب، و`reverseGeocode` تُعيد
 *    `null`، والواجهةُ تقول «تعذّر» — فيبدو عطلَ شبكةٍ لا خطأً برمجياً.
 *    فيلزم فحصٌ بنيويٌّ يُسمّي الملفَّ عند أوّل عودة.
 *
 * 🪤 ويُستثنى `src/pages/legal/` عمداً: **الإفصاحُ** يُسمّي المزوّدَ نصّاً،
 *    وحارسٌ يتّهم النصَّ الذي يحرسه فخٌّ دُفع ثمنُه أربعَ مرّاتٍ هنا.
 */
const fs = require('fs');
const path = require('path');
const { walk } = require('./lib/walk');

const ROOT = path.join(__dirname, '..');
const read = (rel) => { try { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); } catch { return null; } };

let pass = 0; const errors = [];
const check = (n, ok, why) => { if (ok) pass++; else errors.push(`${n}${why ? ' — ' + why : ''}`); };

// ── ① لا مضيفَ ترميزٍ خارجيّ في أيّ كودٍ يعمل في المتصفّح ─────────────────
const HOST = /nominatim(\.openstreetmap)?\.org/i;
const files = walk(ROOT, ['src'], /\.(tsx?|js)$/).concat(['sw.js']);
check('مدى الفحص غيرُ فارغ', files.length > 5, `مُسح ${files.length} ملفّاً`);
for (const rel of files) {
    if (rel.startsWith('src/pages/legal/')) continue;      // الإفصاحُ يُسمّيه نصّاً
    const src = read(rel);
    if (src && HOST.test(src)) {
        errors.push(`${rel} — يُنادي مزوّدَ الترميز من جهاز المستخدم؛ البابُ الوحيد \`src/utils/reverseGeocode.ts\``);
    }
}

// ── ② والبابُ الوحيدُ يذهب إلى دالّتنا الحافّة لا إلى مضيفٍ خارجيّ ─────────
const door = read('src/utils/reverseGeocode.ts');
check('البابُ الوحيد موجود', door !== null);
check('ويذهب إلى دالّتنا الحافّة', !!door && /functions\.invoke\('geo-reverse'/.test(door),
    'لم يعد ينادي `geo-reverse`');

// ── ③ والمنادِيان يمرّان به ────────────────────────────────────────────────
for (const rel of ['src/components/BuyerAddressCard.tsx', 'src/pages/DealDetails.tsx']) {
    const src = read(rel);
    check(`${path.basename(rel)} يمرّ بالباب`, !!src && /reverseGeocode\(/.test(src),
        'لا ينادي `reverseGeocode` — فقد يكون عاد ينادي المزوّدَ مباشرةً');
}

// ── ④ والسياسةُ أسقطت المضيف (مصدرٌ واحد: vercel.json) ─────────────────────
const vj = read('vercel.json') || '';
const connect = (vj.match(/connect-src[^;"]*/) || [''])[0];
check('`connect-src` بلا مضيفِ الترميز', connect !== '' && !HOST.test(connect), connect.slice(0, 160));
// 🪤 و`img-src` **لا تُمسّ**: بلاطاتُ الخريطة ما زالت تُجلب من الجهاز.
check('`img-src` ما زالت تسمح ببلاطات الخريطة',
    /img-src[^;"]*server\.arcgisonline\.com/.test(vj),
    'سقطت البلاطاتُ مع المضيف — الخريطةُ تصير فارغة');

// ── ⑤ والدالّةُ الحافّة تتحقّق من التوكن بنفسها (الخادمُ لا يتحقّق) ────────
const fn = read('supabase/functions/geo-reverse/index.ts');
check('الدالّةُ الحافّةُ موجودة', fn !== null);
check('وتتحقّق من التوكن بنفسها',
    !!fn && /auth\.getUser\(\)/.test(fn) && /token === ANON/.test(fn),
    '`VERIFY_JWT=false` عامٌّ على الخادم — فالتحقّقُ هنا أو لا تحقّقَ أصلاً');
check('ولا يخرج من شبكتنا إلّا خليّةٌ مقرَّبة',
    !!fn && /Math\.round\(lat \* 1e4\) \/ 1e4/.test(fn) && !/lat\.toFixed\(6\)/.test(fn),
    'عاد الإحداثيُّ الدقيق يخرج');

console.log(`${errors.length === 0 ? '✅' : '❌'} check-geo-proxy: ${pass} نجح · ${errors.length} فشل`);
for (const e of errors) console.error('   • ' + e);
process.exit(errors.length === 0 ? 0 : 1);
