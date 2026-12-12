#!/usr/bin/env node
/**
 * شارةُ «💚 مفضّل المشترين» — عتبةٌ واحدة، وبلا رقمٍ ظاهر (v16.93)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 أمرُ ناصر الحرفيّ: «إذا قلتَ إن الإعجاب ٩ من ١٠ فأنت كأنّك تقول إن
 *    واحداً لم يعجبه». ⇒ **لا نسبةَ ولا عدّادَ أصواتٍ في أيّ موضعٍ ظاهر**،
 *    ولا شارةَ سلبيّةً لمن لم يبلغ العتبة. وهذا الحارسُ يمنع عودتَهما —
 *    وعودتُهما سهلةٌ جدّاً: الشارةُ القديمة كانت تطبع «٨٣٪ (٢٤ صوت)».
 *
 * 🔴 **والعتبةُ مكتوبةٌ مرّتين بالضرورة** (الواجهةُ TypeScript والقاعدةُ SQL)،
 *    وانحرافُها يُنتج عرضاً عليه الشارةُ في البطاقة وبلاها في لوحة التاجر —
 *    أو العكس. والمقارنةُ **تقاطعُ ضربٍ صحيح** في الموضعين: قسمةٌ عشريّةٌ
 *    في أحدهما تُزحزح الحدَّ عند ٤ من ٥ بالضبط.
 *
 * 🪤 ويُجرَّد التعليقُ قبل كلّ فحص — هذا الملفُّ يذكر كلَّ ما يبحث عنه.
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const R = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stripJs = (t) => t
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '');
const stripSql = (t) => t.replace(/^[ \t]*--[^\n]*$/gm, '');

let pass = 0, fail = 0;
const ck = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };

console.log('\nشارةُ «مفضّل المشترين»');

const ts  = stripJs(R('src/utils/helpers.ts'));
const sql = stripSql(R('supabase/migrations/v16_93_loved_badge.sql'));

// ① العتبتان متطابقتان
const tsVotes = (ts.match(/LOVED_MIN_VOTES\s*=\s*(\d+)/) || [])[1];
const tsPct   = (ts.match(/LOVED_MIN_PCT\s*=\s*(\d+)/) || [])[1];
const sqlVotes = (sql.match(/taki_loved_min_votes\(\)[\s\S]*?SELECT\s+(\d+)/) || [])[1];
const sqlPct   = (sql.match(/taki_loved_min_pct\(\)[\s\S]*?SELECT\s+(\d+)/) || [])[1];
ck('العتبتان مقروءتان', !!(tsVotes && tsPct && sqlVotes && sqlPct),
    `ts=${tsVotes}/${tsPct} sql=${sqlVotes}/${sqlPct}`);
ck('عددُ الأصوات متطابق', tsVotes === sqlVotes, `الواجهة ${tsVotes} · القاعدة ${sqlVotes}`);
ck('والنسبةُ متطابقة', tsPct === sqlPct, `الواجهة ${tsPct} · القاعدة ${sqlPct}`);

// ② المقارنةُ تقاطعُ ضربٍ صحيح في الموضعين (لا قسمةٌ عشريّة)
ck('الواجهةُ تقارن بضربٍ صحيح',
    /r\s*\*\s*100\s*>=\s*LOVED_MIN_PCT\s*\*\s*total/.test(ts),
    'المتوقَّع `r * 100 >= LOVED_MIN_PCT * total`');
ck('والقاعدةُ كذلك',
    /p_real,\s*0\)\s*\*\s*100[\s\S]{0,120}taki_loved_min_pct\(\)\s*\*/.test(sql),
    'المتوقَّع ضربٌ صحيحٌ في `taki_deal_loved`');

// ③ الدالّةُ لا تُخرج رقماً إطلاقاً
const body = (ts.match(/getLovedBadge[\s\S]*?\n};/) || [''])[0];
ck('`getLovedBadge` لا تُرجع نسبةً ولا عدّاداً',
    !!body && !/\bpct\b/.test(body) && !/\btotal:/.test(body),
    'ظهر `pct` أو `total:` في المُرجَع');

// ④ ولا موضعَ تصييرٍ يطبع عدداً مع الشارة
for (const f of ['src/components/DealCard.tsx', 'src/pages/DealDetails.tsx']) {
    const src = stripJs(R(f));
    const uses = /getLovedBadge\(/.test(src);
    ck(`${path.basename(f)} يستعمل الشارة الجديدة`, uses, 'لم يُستعمل `getLovedBadge`');
    ck(`${path.basename(f)} بلا «صوت/votes» بجانبها`,
        !/(loved|lv)\.(total|pct)/.test(src) && !/\{(loved|lv)\.label\}[\s\S]{0,160}(صوت|votes)/.test(src),
        'طُبع عددُ الأصوات أو النسبة مع الشارة');
    ck(`${path.basename(f)} بلا شارةٍ سلبيّة`,
        !/غير\s*مطابق|Not as described/.test(src),
        'بقيت الشارةُ السلبيّةُ القديمة');
}

// ⑤ والدالّةُ القديمة أُزيلت فعلاً من كلّ مكان
const stale = ['src/utils/helpers.ts', 'src/components/DealCard.tsx',
               'src/pages/DealDetails.tsx', 'src/pages/StoreDetails.tsx']
    // 🪤 ويُجرَّد التعليقُ هنا أيضاً: `helpers.ts` يذكر الاسمَ القديم في
    //    تعليقٍ يشرح ما حلَّ محلَّه — وقرأه هذا الحارسُ فاتّهم البريء.
    //    (ثالثُ مرّةٍ يقع هذا الصنفُ في المشروع، ومنعُه مكتوبٌ في أعلى الملفّ.)
    .filter(f => /getAuthenticityBadge/.test(stripJs(R(f))));
ck('`getAuthenticityBadge` لم يبقَ لها أثر', stale.length === 0, `باقيةٌ في: ${stale}`);

// ⑥ وفرزُ «الأوثق» الميّت سقط (reliability_score = ١٠٠ في كلّ صفّ — قِيس)
const lists = ['src/pages/DealsList.tsx', 'src/pages/Home.tsx', 'src/pages/SeasonalOffers.tsx']
    .filter(f => /'reliability'/.test(stripJs(R(f))));
ck('فرزُ «الأوثق» سقط من الشاشات الثلاث', lists.length === 0, `باقٍ في: ${lists}`);

// ⑦ ومرشِّحُ «عروض حقيقية» سقط (كان يحجب كلَّ عرضٍ بلا صوت)
const dl = stripJs(R('src/pages/DealsList.tsx'));
ck('مرشِّحُ «عروض حقيقية» سقط',
    !/verifiedOnly/.test(dl) && !/عروض حقيقية/.test(dl),
    'ما زال المرشِّحُ يحجب العروضَ الجديدة');

// ⑧ 🔴 v16.97 (أمرُ ناصر) — «احذف فلتر الأكثر إعجاباً من قائمة فلترة
//    المنتجات وأبقِ الباقي». فقائمةُ فرز المنتجات **أربعةٌ ولا خامس**،
//    والإعجابُ يظهر شارةً على المنتج لا فرزاً. وبلا هذا الحارس يُعيده
//    كاتبٌ لاحق: تعليقي أنا كان يَعِد بإضافته «يوم تبلغ العتبة».
const dlSrc = stripJs(R('src/pages/DealsList.tsx'));
const sortsBlock = (dlSrc.match(/const SORTS[\s\S]*?\n\];/) || [''])[0];
const sortKeys = [...sortsBlock.matchAll(/key:\s*'([a-z_]+)'/g)].map(m => m[1]);
ck('قائمةُ فرز المنتجات أربعةٌ بالضبط',
    sortKeys.length === 4 && ['demand', 'ending', 'price', 'new'].every(k => sortKeys.includes(k)),
    `وُجد ${sortKeys.length}: ${sortKeys}`);
ck('ولا فرزَ بالإعجاب فيها',
    !/إعجاب|liked|favourite|loved/i.test(sortsBlock),
    `ظهر فرزُ إعجابٍ في القائمة: ${sortsBlock.slice(0, 160)}`);
for (const f of ['src/pages/Home.tsx', 'src/pages/SeasonalOffers.tsx', 'src/pages/DealsList.tsx']) {
    const src = stripJs(R(f));
    ck(`${path.basename(f)}: نوعُ الفرز بلا إعجاب`,
        !/'(liked|loved|favourite|most_liked)'/.test(src),
        'أُضيف مفتاحُ فرزٍ بالإعجاب');
}

// ⑨ وضبطٌ موجب: «👍 الأكثر إفادة» على **التعليقات** يبقى — وهو أحدُ الثلاثة
//    التي طلبها ناصر نصّاً («سوِّ الفلتر الثلاثة كلها»). وحذفُه خطأٌ معاكس.
const rf = stripJs(R('src/components/ReviewFilters.tsx'));
const rfKeys = [...((rf.match(/const SORTS[\s\S]*?\n\];/) || [''])[0])
    .matchAll(/key:\s*'([a-z]+)'/g)].map(m => m[1]);
ck('ومرشِّحاتُ التعليقات ثلاثةٌ كما طلب',
    rfKeys.length === 3 && ['new', 'highest', 'helpful'].every(k => rfKeys.includes(k)),
    `وُجد ${rfKeys.length}: ${rfKeys}`);
ck('ومنها «الأكثر إفادة» (لا تُحذف مع فرزِ المنتجات)',
    /الأكثر إفادة/.test(rf) && /Most helpful/.test(rf),
    'ضاع مرشِّحُ التعليقات — وهو ليس فرزَ المنتجات');

console.log(`\n${fail ? '❌' : '✅'} ${pass} ناجحاً · ${fail} فاشلاً\n`);
process.exit(fail ? 1 : 0);
