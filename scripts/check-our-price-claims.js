#!/usr/bin/env node
/**
 * نصُّنا نحن لا يحمل ادّعاءً سعريّاً (v16.91)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر: «الإشعار مكتوبٌ فيه خصم — ونحن اتفقنا أن كلمة خصم تُحذف،
 *    فكيف تظهرها في الإشعارات؟». ورآها حرفياً: «شاي عالجمر — **خصم ٠٪**».
 *
 * 🪤 **ولماذا مرّت**: حارسُ `taki_has_price_claim` يفحص ما يكتبه **التاجر**
 *    (اسمُ العرض · وصفُه · بنودُه) — ولا يفحص **نصَّنا نحن**. فجولةُ
 *    v16.79–v16.86 نظّفت الموقعَ وتركت: تنبيهَ المشتري · تذييلَ كلّ بريد
 *    («منصة حجز التخفيضات») · قوالبَ بريد الحساب · رسالةَ ترحيب البوتين ·
 *    الكلماتِ المفتاحيّة · سطرَ «وفّرت» في الإيصال.
 *    ⇒ هذا الحارسُ يفحص **سطحَنا**، لا سطحَ التاجر.
 *
 * 🪤 **وإيجابيّاتٌ كاذبةٌ بطبعها** تُستثنى بالاسم لا بالإهمال:
 *    · «متوفّر / المتوفّرة / يوفّر» تحوي «وفّر».
 *    · «يُخصم / تُخصم / خَصْم من الحساب» = حَسْمُ مبلغ لا تخفيضُ سعر
 *      (محاكاةُ دفع · ضريبةُ مدخلات · ردُّ مبلغ).
 *    · والصفحاتُ القانونيّة تناقش **ترخيصَ التخفيضات** عمداً.
 *    · ولوحةُ الإدارة تضبط **خصمَ اشتراك التاجر** في تاكي — وهو تسعيرٌ
 *      بيننا وبينه لا إعلانٌ للمشتري.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ck = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };

console.log('\nنصُّنا نحن — بلا ادّعاءٍ سعريّ');

/** المدى: ما يراه المشتري أو التاجر من **كلامنا**. */
const ROOTS = ['src', 'server', 'supabase/email-templates', 'index.html'];
/** يُستثنى: سطحُ الإدارة (تسعيرُ الاشتراك) والصفحاتُ القانونيّة والكاشفُ نفسُه. */
const SKIP = [
    'node_modules', 'dist', '.parcel-cache',
    path.join('src', 'pages', 'legal'),
    path.join('src', 'pages', 'admin'),
    path.join('src', 'components', 'admin'),
    path.join('src', 'utils', 'priceClaim.ts'),
    path.join('src', 'data', 'packages.ts'),
    path.join('src', 'data', 'legalVersion.ts'),
    path.join('src', 'components', 'seller', 'VatStatusCard.tsx'),
];
/**
 * ادّعاءُ تخفيضٍ فعليّ — لا «متوفّر» ولا «يُخصم مبلغ».
 * 🪤 v17.32 — وادّعاءُ **تفوّقٍ سعريّ** بلا كلمة خصم: مرّ من هذا الحارس «وبأسعار مجنونة» في
 *    النبذة الافتراضيّة لكلّ متجر، و«بأقل الأسعار» و"for less" في موسم المدارس (الموقع
 *    والبوت)، و"biggest sale" في البوت. والأنماطُ ضيّقةٌ عمداً: «الأرخص» و"Lowest price"
 *    (مفردة) أسماءُ ترتيب، و"on sale" تعني «معروضٌ للبيع» لا تخفيضاً.
 *    v17.41 — و«توفيرك (ر.س)» في بطاقة «حسابي»: فرقُ سعرين باسمٍ آخر.
 */
const CLAIM = /(خصم\s|خصماً|خصومات|تخفيض|التخفيضات|وفّر\s*\*|وفّر\s+\d|وفّرت|وفر أكثر|توفيرك|\b[Tt]otal [Ss]avings\b|%\s*off|\bdiscounts\b|أسعار مجنونة|أقل الأسعار|أرخص الأسعار|أفضل الأسعار|\bfor less\b|\bbiggest sale\b|\blowest prices\b|\bbest prices?\b|\bcrazy prices?\b)/u;
/** إيجابيّاتٌ كاذبةٌ معروفة. */
// 🪤 وتُستثنى بالاسم: «يُخصم» حَسْمُ مبلغ · «متوفّر» تحوي «وفّر» · أسماءُ
//    الحقول البرمجيّة · واسمُ مولٍّ حقيقيّ لا نملك تغييره.
const FALSE_POS = /(يُخصم|تُخصم|يخصم|تخصم|وخصم |للخصم|متوفّر|متوفر|المتوفّرة|يوفّر|لا يوفّر|discountedPrice|discounted_price|discount_percentage|p\.discount|r\.discount|\bdiscount:|'high_discount'|sort_t_discount|sort_s_d|al_wisam_discount|Discount Center|بعد الخصم — يحل محل|نسبة خصم تجلب|discount band)/u;

const strip = (t, f) => (/\.(ts|tsx|js|mjs)$/.test(f)
    ? t.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    : t);

const walk = (dir, out = []) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (SKIP.some((s) => p.includes(s))) continue;
        if (e.isDirectory()) walk(p, out);
        else if (/\.(tsx|ts|js|json|html)$/.test(e.name)) out.push(p);
    }
    return out;
};

const files = [];
for (const r of ROOTS) {
    const p = path.join(root, r);
    if (!fs.existsSync(p)) continue;
    if (fs.statSync(p).isFile()) files.push(p); else walk(p, files);
}
ck(`وُجدت ملفّاتٌ لتُفحص (${files.length})`, files.length >= 50, 'مدىً فارغٌ = فحصٌ لا يفحص');

const hits = [];
for (const f of files) {
    const body = strip(fs.readFileSync(f, 'utf8'), f);
    body.split('\n').forEach((line, i) => {
        if (!CLAIM.test(line)) return;
        if (FALSE_POS.test(line)) return;
        // 🪤 وقائمةُ كلماتٍ **يكتبها المستخدم** ليُفتح له التصفّح ليست ادّعاءً:
        //    `['عروض','تخفيضات'].some(k => lc.includes(k))` استماعٌ لا قول.
        if (/\.(some|includes)\s*\(/.test(line) && /\[\s*'/.test(line)) return;
        hits.push(`${path.relative(root, f)}:${i + 1}  ${line.trim().slice(0, 90)}`);
    });
}
ck('صفرُ ادّعاءٍ سعريّ في نصّنا الظاهر', hits.length === 0,
    hits.length ? hits.slice(0, 12).join('\n      ') + (hits.length > 12 ? `\n      … و${hits.length - 12} غيرها` : '') : '');

// والأسطحُ التي نُظّفت فعلاً تبقى نظيفة — مرساةٌ لكلّ واحد
const must = [
    ['قوالبُ بريد الحساب', 'supabase/email-templates/confirmation.html', /عروضٌ تستحق الحجز/],
    ['رسالةُ ترحيب تيليجرام', 'server/lib/i18n-data.json', /منصّة حجز العروض في السعودية/],
    ['الكلماتُ المفتاحيّة', 'index.html', /name="keywords"/],
];
for (const [name, file, re] of must) {
    ck(`${name} نُظّف ويبقى`, re.test(fs.readFileSync(path.join(root, file), 'utf8')),
        'ضاع النصُّ المنظَّف — راجع');
}

// ── وما يكتبه **التاجر** يُفحص قبل أن ترفضه القاعدة (v16.92) ────────────
// 🔴 طلبُ ناصر: «ألّا يذكر التاجر الكلماتِ المتعلّقة بالتخفيض فأخالف وزارة
//    التجارة». والمانعُ الحقيقيُّ مشغّلاتُ القاعدة — وهذه الطبقةُ تقول له
//    **أيَّ حقلٍ** قبل أن يُرفض حفظُه برسالةٍ لا يعرف مصدرَها.
// 🪤 وقِيس على الإنتاج أن أربعةَ حقولٍ كانت تمرّ بلا منع: نبذةُ المتجر ·
//    اسمُ المتجر · أسماءُ الأنواع · أقسامُ الإضافات وخياراتُها.
const dash = fs.readFileSync(path.join(root, 'src/pages/SellerDashboard.tsx'), 'utf8');
const pol  = fs.readFileSync(path.join(root, 'src/components/seller/StorePoliciesCard.tsx'), 'utf8');
ck('نموذجُ العرض يفحص الاسمَ والوصفَ والأنواع',
    /priceClaimGuard\(\[[\s\S]{0,400}?completeVariants\.map/.test(dash)
    && /value: description/.test(dash),
    'سطحُ التاجر الأوسع');
ck('ويفحص إضافاتِ المنتج (أقسامَها وخياراتِها)',
    /optionGroups\.flatMap\(g => \[g\.title, \.\.\.g\.choices\.map\(c => c\.label\)\]\)/.test(dash),
    'كان التاجرُ يكتب «خصم ٥٠٪» عنواناً لقسمٍ فيمرّ');
ck('وبطاقةُ السياسات تفحص سياسةَ الاستبدال والشروط',
    /سياسة الاستبدال/.test(pol) && /priceClaimGuard/.test(pol),
    'أوّلُ ما سمّاه ناصر');

// 🔴 v16.98 — **والقالبُ الذي نبذره نحن يُفحص كما يُفحص ما يكتبه التاجر.**
//    كان هذا الحارسُ يتحقّق أن المدخلاتِ محروسة، ولا يتحقّق أن **نصَّنا نحن**
//    نظيف — فشُحن `TEMPLATE_AR` بعبارة «المنتجات المخفَّضة تخفيضاً نهائياً»،
//    وبُذرت في سياسة متجرٍ حقيقيّ، وظهرت لناصر على الشاشة. وأسوأُ من ظهورها:
//    حارسُ v16.92 كان يجعل صاحبَها **سجيناً** — كلُّ حفظٍ لسياسته يُرفض بسبب
//    نصٍّ كتبناه له نحن. (صُحِّح الصفُّ في `v16_98_our_own_policy_text.sql`.)
// 🪤 ويُقرأ النصُّ الحرفيُّ للقالبين فقط — لا الملفُّ كلُّه: تعليقاتُه تشرح
//    القاعدةَ وتذكر الكلماتِ عمداً، وحارسٌ يقرأ تعليقَه يتّهم البريء.
const TEMPLATE_WORDS = /مخفّض|مخفض|تخفيض|خصم|وفّر|وفر|بدلاً من|discount|save \d|was \d/i;
for (const name of ['TEMPLATE_AR', 'TEMPLATE_EN']) {
    const m = pol.match(new RegExp(`const ${name} = \`([\\s\\S]*?)\`;`));
    ck(`قالبُ السياسة ${name} بلا ادّعاءِ سعر`,
        !!m && !TEMPLATE_WORDS.test(m[1]),
        m ? `وُجدت: «${(m[1].match(TEMPLATE_WORDS) || [''])[0]}»` : `لم يُعثر على ${name}`);
}

// 🔴 v17.05 (بلاغُ ناصر) — **والشطبُ ادّعاءُ سعرٍ بلا كلمة.**
//    «لا زال التخفيض يظهر في صفحة حولي، وقد اتفقنا أن يُحذف أيُّ شيءٍ يتعلّق
//    بالتخفيض من كامل الموقع — **يشمل الشطب**». وكان في ثلاثة مواضع:
//    بطاقةُ «حولي» (سعرٌ سابقٌ مشطوبٌ على كلّ عرض) · صفحةُ الاشتراك (مشطوبٌ
//    **وشارةُ «وفّر N٪»** حمراء يراها كلُّ تاجر) · ولوحةُ الأدمن (تكرارٌ).
// 🪤 **ومداه `src` كلُّه، لا مدى الفحص أعلاه**: ذاك يستثني `pages/admin`
//    و`components/admin` و`Subscription.tsx` عمداً (تسعيرُ اشتراكنا لا
//    ادّعاءُ سعرِ منتج) — ولذلك لم يُمسك «وفّر N٪» سنةً كاملة. وأمرُ ناصر
//    هنا **كامل الموقع** بلا استثناء.
// 🪤 و`DealCard` أسقطت الشطبَ في v16.79 ولم تُمسّ «حولي» لأنها تبني بطاقتها
//    بنفسها — وهذا سببُ وجود هذا الفحص: **الصنفُ يُمسح لا الموضع**.
{
    const { walk: walkAll } = require('./lib/walk');
    const offenders = [];
    for (const rel of walkAll(root, ['src'], /\.(ts|tsx)$/)) {
        if (rel.includes('node_modules')) continue;
        const t = strip(fs.readFileSync(path.join(root, rel), 'utf8'), rel);
        if (/line-through|lineThrough/.test(t)) offenders.push(rel);
    }
    ck('لا سعرَ مشطوبٍ في أيّ شاشة', offenders.length === 0, `في: ${offenders.join(' · ')}`);

    // v17.45: الباقاتُ ترسمها `SubscriptionPackages` للموقع و`StoreSubscription` للتطبيق — وكلاهما يقرأ السعرَ النهائيَّ وحده.
    const PLANS = ['src/pages/Subscription.tsx', 'src/components/SubscriptionPackages.tsx', 'src/components/seller/StoreSubscription.tsx'];
    const badge = (src) => /وفّر \$\{|Save \$\{|\.discount\b/.test(src);
    const loud = PLANS.filter((rel) => badge(strip(fs.readFileSync(path.join(root, rel), 'utf8'), 'x.tsx')));
    ck('ولا شارةَ «وفّر N٪» ولا نسبةَ حسمٍ على شاشات الباقات', loud.length === 0,
        `كانت على الصفحة التي يراها كلُّ تاجرٍ قبل الاشتراك — في: ${loud.join(' · ')}`);
    ck('🔨 وشارةٌ تعود ⇒ تُمسك', badge('<span>{t(`وفّر ${p.discount}٪`)}</span>') && badge('p.discount > 0 && x') && !badge('effectivePrice(p)'));
}

console.log(`\n${fail ? '❌' : '✅'} نصُّنا: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
