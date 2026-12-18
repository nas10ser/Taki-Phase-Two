#!/usr/bin/env node
/**
 * حارسُ حمولة الرئيسية (v16.16) — node scripts/check-home-payload.js
 *
 * ── العيبُ الذي يحرسه ───────────────────────────────────────────────────
 * الرئيسيةُ كانت تُطلق **ستّةَ نداءاتٍ** فوق الشبكة (أربعةُ أشرطةٍ + بنرات
 * + مسابقات)، وكلُّ شريطٍ يوسّع نطاقَه **متتابعاً** ⇒ حتّى اثنتا عشرةَ جولةَ
 * شبكةٍ قبل أن تكتمل الصفحة. صارت نداءً واحداً (`taki_home_payload`).
 *
 * وما يُكسر بصمت بعد ذلك ثلاثةُ أشياء، وكلُّها هنا:
 *   ① **عودةُ نداءٍ ثانٍ**: أيُّ `useDealRail` أو جلبٍ مباشرٍ للبنرات/المسابقات
 *      داخل `Home.tsx` يُعيد العيبَ وهو يبدو سليماً تماماً.
 *   ② **سقوطُ شرائح المسابقات**: الدمجُ كان داخل `loadBanners`؛ ولمّا نُقل
 *      الجلبُ إلى الخطّاف سقط الدمجُ سهواً (وقع فعلاً أثناء كتابة v16.16).
 *   ③ **انحرافُ العقد**: الفرزُ والسقوفُ مثبَّتةٌ في دالّة القاعدة. فلو
 *      ظنّ أحدٌ أن `limit` يُمرَّر من الواجهة لصار يُغيّره هنا بلا أثر.
 *
 * 🪤 ويُجرَّد التعليقُ قبل أيّ فحصِ نصّ — هذا الملفُّ يذكر كلَّ اسمٍ يبحث عنه.
 *
 * 🔴 v17.30 — رقاقتا الرئيسية صارتا تسريان على «وصل حديثاً» و«ينتهي قريباً»
 *    (بلاغُ ناصر ١٨ ديسمبر) عبر نداءٍ ثانٍ **حين تُختار رقاقةٌ وحدها**
 *    (`taki_home_rails`). فالعقدُ ③ صار **لكلّ نداءٍ دالّتُه**: كان يجمع كلَّ
 *    `p_…` في الخطّاف ويقيسها على الحمولة وحدها، فسقط على `p_category` وهو
 *    سليم. والسلوكُ نفسُه (متى يُنادى · الجوابُ القديم · التعذّر) يُشغَّل في
 *    `scripts/test-home-rails.js`؛ وهنا ما لا يراه ذاك: توصيلُ الصفحة.
 */
const fs = require('fs');
const path = require('path');

const R = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const strip = (src) => src
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/([^:])\/\/[^\n'"`]*$/gm, '$1')
    .replace(/^\s*--[^\n]*$/gm, '');

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}`);
    if (!ok && detail) console.log(`      ${detail}`);
    ok ? pass++ : fail++;
};

console.log('\nحمولةُ الرئيسية — نداءٌ واحد');

const home = strip(R('src/pages/Home.tsx'));
const hook = strip(R('src/hooks/useHomePayload.ts'));
const sql  = strip(R('supabase/JEDDAH_v16_16_home_payload.sql'));

// ① لا نداءَ ثانياً فوق الشبكة من الصفحة نفسِها
check('Home يستعمل الحمولةَ الواحدة', /useHomePayload\s*\(/.test(home));
for (const [name, re] of [
    ['لا useDealRail في الرئيسية', /useDealRail\s*\(/],
    ['لا جلبَ بنراتٍ مباشرٍ منها', /bannerRepository\s*\.\s*getActive/],
    ['لا جلبَ مسابقاتٍ مباشرٍ منها', /contestRepository\s*\.\s*list/],
]) check(name, !re.test(home), 'عاد نداءٌ ثانٍ إلى الرئيسية — والعقدُ نداءٌ واحد');

// ② شرائحُ المسابقات ما زالت تُدمج في نفس الكاروسيل
// 🪤 v16.49 — **وُسّعت المرساةُ لا الشرط.** كانت تشترط `...home.banners`
//    حرفياً، فلمّا صار مصدرُ البنرات `liveBanners` (المُرشَّحة بمدّتها)
//    سقط الحارسُ بلا أن يتغيّر سلوكٌ واحد. المقصودُ أن يُدمج **مصدرُ
//    البنرات أيّاً كان اسمُه**، والشرطُ الحقيقيُّ أن تتقدّمه الشرائح.
check('شرائحُ المسابقات تُدمج مع البنرات',
    /home\.contests[\s\S]{0,400}?isContestLive[\s\S]{0,400}?contestMatchesAudience/.test(home)
    && /\.\.\.contestSlides\s*,\s*\.\.\.(home\.banners|liveBanners)\b/.test(home),
    'سقطت شرائحُ المسابقات من الكاروسيل — وهي عيبٌ لا يظهر إلّا لمن عنده مسابقةٌ حيّة');

// ③ 🔴 v16.49 — والبنراتُ تُرشَّح بمدّتها قبل الدمج: سياسةُ RLS تُعفي الأدمن،
//    فبلا هذا يرى ناصرُ وحدَه بانراً انتهى وقتُه على رئيسيّته (بلاغُ ١٩ نوفمبر).
check('والبنراتُ تمرّ بمرشِّح المدّة قبل الدمج',
    /useVisibleBanners\s*\(\s*home\.banners\s*\)/.test(home),
    'مُرِّرت البنراتُ خاماً — فبانرٌ منتهٍ يبقى معروضاً للأدمن وحتى نهاية الجلبة التالية');

// ③ العقدُ بين الخطّاف ودوالّ القاعدة — **لكلّ نداءٍ دالّتُه** (v17.30: نداءان)
const railsSql = strip(R('supabase/migrations/v17_30_home_rail_filters.sql'));
const declOf = (src, fn) => {
    const m = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\(([\\s\\S]*?)\\)\\s*RETURNS`).exec(src);
    return m ? [...m[1].matchAll(/\b(p_[a-z_]+)\s+\w/g)].map(x => x[1]) : [];
};
const CONTRACT = {
    taki_home_payload: declOf(sql, 'taki_home_payload'),
    taki_home_rails:   declOf(railsSql, 'taki_home_rails'),
};
const keysIn = (txt) => [...txt.matchAll(/\bp_[a-z_]+\s*:/g)].map(m => m[0].replace(/\s*:$/, ''));
const rpcCalls = [...hook.matchAll(/supabase\.rpc\(\s*'([a-z_]+)'\s*,\s*\{([^{}]*)\}\s*\)/g)]
    .map(m => ({ fn: m[1], sent: keysIn(m[2]) }));
check('الخطّافُ ينادي الدالّتين، كلٌّ مرّةً واحدة',
    rpcCalls.map(c => c.fn).sort().join(',') === 'taki_home_payload,taki_home_rails',
    `وجدتُ [${rpcCalls.map(c => c.fn).join(', ')}]`);
// 🪤 ومعاملٌ خارج كلّ نداءٍ قرأتُه = كائنٌ لم يُلتقط كاملاً (قوسٌ داخله مثلاً) فلم يُفحص.
check('وكلُّ معاملٍ في الخطّاف داخلَ نداءٍ مفحوص',
    keysIn(hook).length === rpcCalls.reduce((n, c) => n + c.sent.length, 0),
    `في الخطّاف ${keysIn(hook).length} معاملاً · في النداءات المقروءة ${rpcCalls.reduce((n, c) => n + c.sent.length, 0)}`);
for (const c of rpcCalls) {
    const accepted = CONTRACT[c.fn] || [];
    check(`كلُّ معاملٍ يرسله الخطّاف إلى ${c.fn} تقبله الدالّة`,
        accepted.length > 0 && c.sent.length > 0 && c.sent.every(k => accepted.includes(k)),
        `يرسل [${c.sent.join(', ')}] · تقبل [${accepted.join(', ')}] — وPostgREST يردّ PGRST202 على أيّ اسمٍ لا تعرفه`);
}
// 🔴 و«الأكثر تداولاً» لا يُرشَّح (أمرُ ناصر): الحمولةُ لا تحمل رقاقةً، فلا تُصيب رفّاً سواهما.
check('الحمولةُ لا تحمل رقاقةً («الأكثر تداولاً» يبقى كما هو)',
    rpcCalls.some(c => c.fn === 'taki_home_payload')
    && !rpcCalls.find(c => c.fn === 'taki_home_payload').sent.some(k => /p_(category|gender)/.test(k)),
    'رقاقةٌ في نداء الحمولة تُرشّح «الأكثر تداولاً» والموسمَ والقادمة معه');

for (const k of ['trending', 'discount', 'season', 'coming', 'banners', 'contests']) {
    check(`المفتاح «${k}» يُبنى في القاعدة ويُقرأ في الخطّاف`,
        new RegExp(`'${k}'\\s*,`).test(sql) && new RegExp(`\\b${k}\\b`).test(hook));
}

// ④ الأمان: الدالّتان INVOKER في المصدر كما على الخادم
// 🪤 ويُطابَق **إعلانٌ في أوّل سطر** لا ورودُ النصّ: أوّلُ صيغةٍ كتبتُها
//    عدّت أربعاً — تعليقاً في الرأس، والإعلانين، **ورسالةَ الخطأ التي
//    تحذّر من DEFINER**. أي أن الحارسَ أمسك نصَّه هو (ثامنُ مرّةٍ في هذا
//    المشروع)، فسقط على كودٍ سليم.
check('المصدرُ يعلن SECURITY INVOKER للاثنتين',
    (sql.match(/^SECURITY INVOKER$/gm) || []).length === 2,
    `وجدتُ ${(sql.match(/^SECURITY INVOKER$/gm) || []).length} إعلاناً — وDEFINER يتجاوز RLS للمنادي`);

// ⑤ الموسمُ لا يُستعلَم عنه بلا حملةٍ حيّة (استعلامٌ موفَّر لكلّ زائر)
check('شريطُ الموسم مشروطٌ بوجود موسم',
    /COALESCE\(p_season_id, ''\)\s*=\s*''\s*THEN\s*'\[\]'::jsonb/.test(sql)
    && /seasonCampaign\s*&&\s*seasonLive/.test(home));

// ⑥ 🔴 **كابحٌ على إعادة الجلب** — قِيس أنها خرجت ستَّ مرّاتٍ في فتحةٍ
//    واحدة لأن `visibilitychange` و`focus` و`pageshow` تقع متتابعةً عند كلّ
//    عودة، وهي أثقلُ نداءٍ في الصفحة.
check('إعادةُ الجلب مكبوحةٌ بمهلة',
    /REFETCH_MIN_MS/.test(hook) && /throttled:\s*true/.test(hook),
    'بلا كابحٍ تُعيد كلُّ عودةٍ للتطبيق جلبَ الأشرطة الأربعة والبنرات والمسابقات');
check('والجلبةُ الأولى وتغيّرُ النطاق يتجاوزانه',
    /lastAtRef\.current = 0;/.test(hook),
    'وإلّا بقيت الصفحةُ على نطاقٍ تركه المستخدم');

// ⑦ «وصل حديثاً» = الأحدثُ أوّلاً على اليمين (أمرُ ناصر ١٠ ديسمبر ٢٠٢٦)
// 🔴 ثلاثُ حلقاتٍ أيُّها انكسرت قلبت الترتيبَ بلا أيّ خطأ:
//    ① فرزُ القاعدة: الرفُّ يُبنى بـ`taki_home_rail('new')`، و`browse_deals`
//       تفرز غيرَ المعروف بـ`d.created_at` تنازلياً. قِيس على جدة: أوّلُ
//       صفٍّ ١٠-١٢ ١٩:١٧ ثمّ ٠٦-١٢ ١٧:٢٩ — تنازليٌّ صحيح.
//    ② لا يُعاد ترتيبُه في المتصفّح: `freshDeals` ترشّح وتقطع فقط.
//    ③ والاتجاه: الصفُّ `display:flex` داخل `dir=rtl` بلا `row-reverse`،
//       فالفهرسُ صفر أقصى اليمين. قِيس بمتصفّحٍ حقيقيّ: الفهرس ٠ يمينه ٨٨٤
//       والفهرس ٣ يمينه ٢٣٩ — أي أن الأوّل هو الأيمن فعلاً.
// 🪤 والراعي يتصدّر الرفَّ عمداً (v11.25) — فحين يُفعَّل راعٍ لا يكون
//    الأحدثُ أوّلاً، وهذا تصميمٌ لا عيب.
// 🔴 v17.30 — والرفُّ صار يُبنى في `taki_home_rails` (والحمولةُ تضمّه منها)،
//    فالمرساةُ هناك لا في هجرة v16.79c التي حُلّ نصُّها.
check('رفُّ «وصل حديثاً» يُبنى بفرز الأحدث في القاعدة',
    /'fresh',\s*public\.taki_home_rail\('new',\s*'live',/.test(railsSql),
    'أيُّ فرزٍ آخر يجعل عنوانَ الرفّ كذباً');
check('ولا يُعاد ترتيبُه في المتصفّح',
    /const freshDeals[\s\S]{0,260}?interleaveSponsored\(freshBase/.test(home)
    && !/freshBase[\s\S]{0,160}?\.(sort|reverse)\(/.test(home),
    'فرزٌ ثانٍ في الواجهة يدهس فرزَ القاعدة');
// 🪤 **ولا يكفي فحصُ الاشتقاق**: قلبُ الترتيب عند **التصيير**
//    (`[...freshDeals].reverse().map`) يُبقي كلَّ ما سبق أخضرَ ويقلب الشاشة.
//    يُشترط أن يُصيَّر الرفُّ من المصفوفة كما هي.
check('ويُصيَّر الرفُّ من المصفوفة كما هي (لا قلبَ عند التصيير)',
    /\{freshDeals\.map\(/.test(home),
    'قلبُ الترتيب عند التصيير يجعل الأحدثَ أقصى اليسار بلا أن يتغيّر شيءٌ قبله');
check('وصفُّ البطاقات بلا `row-reverse` (الفهرسُ صفر أقصى اليمين)',
    !/flexDirection:\s*'row-reverse'/.test(home),
    'بلا هذا ينقلب الاتجاه فيصير الأحدثُ أقصى اليسار');

// ⑧ 🔴 v17.30 — الرقاقتان على «وصل حديثاً» و«ينتهي قريباً» و«كل العروض» (بلاغُ ناصر ١٨ ديسمبر)
console.log('\nالرقاقتان على الرفّين (v17.30)');
// القاعدة: الرفّان يأخذان القسمَ والفئة، والحمولةُ تضمّهما بلا مرشِّح — فما يُعرض بلا رقاقةٍ لم يتغيّر.
check('«وصل حديثاً» و«ينتهي قريباً» في taki_home_rails يمرّران القسمَ والفئة',
    /'fresh',\s*public\.taki_home_rail\('new',\s*'live',[^;]*?p_category,\s*p_gender\)/.test(railsSql)
    && /'ending',\s*public\.taki_home_rail\('ending',\s*'ending',[^;]*?p_category,\s*p_gender\)/.test(railsSql),
    'رفٌّ لا يمرّرهما يتجاهل الرقاقةَ بلا أيّ خطأ');
check('وtaki_home_rails تُعلن SECURITY INVOKER (RLS على الزائر كما في الحمولة)',
    (railsSql.match(/^SECURITY INVOKER$/gm) || []).length === 1,
    'DEFINER يتجاوز RLS للمنادي — فيرى الزائرُ ما لا تُريه إيّاه الشبكة');
check('والحمولةُ تضمّ الرفّين من taki_home_rails بلا مرشِّح',
    /v_call\s+text\s*:=\s*'public\.taki_home_rails\(NULL, NULL, p_city, p_region, p_expand, p_mall, p_blocked, v_rail_limit\)'/.test(railsSql)
    && /\|\| ' \|\| v_call/.test(railsSql),
    'نسختان من الرفّين (في الحمولة وفي الدالّة) تنحرفان؛ وهنا نسخةٌ واحدة');
// الصفحة: الرقاقتان تصلان الخطّاف، ويُرى أنها تحمّل، و«عرض المزيد» يحملهما — إلّا «الأكثر تداولاً».
check('الرئيسيةُ تمرّر الرقاقتين إلى الخطّاف',
    /useHomePayload\(\{[^}]*\bcategory:\s*activeCategory\s*,\s*gender:\s*activeGender\b[^}]*\}\)/.test(home),
    'بلا هذا لا يُسأل الخادمُ عن الرفّين أبداً — وهو العيبُ الذي بلّغ عنه ناصر');
check('وشريطُ التحميل يظهر أثناء جلب الرفّين',
    /\(gridLoading \|\| railsLoading\) &&/.test(home),
    'يُبدَّل الرفّان بصمتٍ بعد لحظة — بلا إشارةٍ أن شيئاً يتغيّر');
// 🪤 v17.30 — «يظهر» يُقاس بالطبقة لا بالشرط: كان الشرطُ هنا والشريطُ تحت الرأس (طبقتُه
// نفسُها وقبله في الشجرة) فلم يُرَ قطّ — قِيس بـ`elementFromPoint` على v17.29 وv17.30.
{
    const css = R('src/styles.css');
    const headerZ = Number((css.match(/^\.premium-bar\s*\{[^}]*?\bz-index:\s*(\d+)/m) || [])[1]);
    const bar = (home.match(/\(gridLoading \|\| railsLoading\) &&\s*\(\s*<div\b[\s\S]*?\/>/) || [''])[0];
    const zs = [...bar.matchAll(/\bzIndex:\s*([^,}\s]+)/g)].map((m) => Number(m[1]));
    const barZ = zs.length === 1 ? zs[0] : NaN;   // طبقةٌ واحدةٌ رقميّة: ثانيةٌ بعدها تغلب الأولى
    check(`وطبقتُه فوق الرأس (${zs.join('،') || 'لا طبقة'} > ${headerZ})`,
        Number.isFinite(headerZ) && Number.isFinite(barZ) && barZ > headerZ,
        'بطبقة الرأس أو دونها يرسمه الرأسُ فوقه (`.premium-bar` في `src/styles.css`) — والشريطُ قبله في الشجرة');
    check('ولونُه أبيضُ شفّاف لا `--primary`',
        /background:\s*'linear-gradient\([^']*rgba\(255,\s*255,\s*255,/.test(bar) && !/var\(--primary\)/.test(bar),
        '`--primary` في الوضع الفاتح هو لونُ الرأس نفسُه — فوقه لا يُرى');
}
for (const [type, label] of [['fresh', 'وصل حديثاً'], ['ending', 'ينتهي قريباً'], ['all', 'كل العروض']]) {
    check(`«عرض المزيد» في «${label}» يحمل الرقاقتين`,
        new RegExp(`withRailFilter\\('/deals\\?type=${type}',\\s*activeCategory,\\s*activeGender\\)`).test(home),
        'تفتح القائمةُ على «الكل» بعد أن رأى المستخدمُ الرفَّ مرشَّحاً');
}
check('و«الأكثر تداولاً» كما هو: رفُّه من الحمولة و«عرض المزيد» فيه بلا رقاقة',
    /const trendingBase = home\.trending;/.test(home)
    && /history\.push\('\/deals\?type=trending'\)/.test(home)
    && !/withRailFilter\('\/deals\?type=trending'/.test(home),
    'أمرُ ناصر: «أمّا الأكثر تداولاً فأبقِه»');
check('و«وصل حديثاً» يختفي تحت رقاقةٍ لا عرضَ لها (كأخيه «ينتهي قريباً»)',
    /\{\(freshDeals\.length > 0 \|\| !railFilter\) && \(/.test(home),
    'عنوانٌ فوق فراغ — والرفُّ بلا رقاقةٍ يبقى ظاهراً كما كان');

console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} ناجح · ${fail} فاشل\n`);
process.exit(fail === 0 ? 0 : 1);
