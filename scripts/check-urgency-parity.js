#!/usr/bin/env node
/**
 * عتبتا الإلحاح لا تنحرفان بين القاعدة والواجهة (v16.86)
 * ═══════════════════════════════════════════════════════════════════════════
 * العتبتان موجودتان مرّتين **بالضرورة**: القاعدةُ تُرشّح بهما رفَّ «ينتهي
 * قريباً» (`taki_low_stock_at` · `taki_ending_soon_ms`)، والواجهةُ تُوسم بهما
 * البطاقةَ (`LOW_STOCK_AT` · `ENDING_SOON_MS`).
 *
 * 🔴 وانحرافُهما عيبٌ صامتٌ خبيث: لو رشّحت القاعدةُ بـ«أقلّ من يوم» ووسمت
 *    الواجهةُ بـ«أقلّ من ١٢ ساعة»، ظهرت في الرفّ بطاقةٌ **بلا أيّ شارة** —
 *    فيرى المشتري عرضاً تحت عنوان «ينتهي قريباً» ولا شيءَ يقول لماذا.
 *    ولا خطأَ في أيّ سجلّ، ولا typecheck يمسكه: رقمان صحيحان مختلفان.
 */
const fs = require('fs');
const path = require('path');
const R = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

let pass = 0, fail = 0;
const ck = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };

console.log('\nعتبتا الإلحاح — القاعدة مقابل الواجهة');

const ts  = R('src/utils/dealBadges.ts');
const sql = R('supabase/migrations/v16_86_ending_soon_rail.sql');

const num = (re, hay, what) => {
    const m = hay.match(re);
    if (!m) { ck(`قراءةُ ${what}`, false, 'لم تُطابق المرساة — تغيّر النصّ فالفحصُ أعمى'); return null; }
    return Number(m[1]);
};

const tsStock = num(/export const LOW_STOCK_AT\s*=\s*(\d+)/, ts, 'LOW_STOCK_AT');
const tsMs    = num(/export const ENDING_SOON_MS\s*=\s*(\d+)/, ts, 'ENDING_SOON_MS');
const sqlStock = num(/taki_low_stock_at\(\)[\s\S]{0,120}?SELECT\s+(\d+)/, sql, 'taki_low_stock_at');
const sqlMs    = num(/taki_ending_soon_ms\(\)[\s\S]{0,140}?SELECT\s+(\d+)/, sql, 'taki_ending_soon_ms');

ck('عتبةُ الكمّية واحدةٌ في الجهتين',
    tsStock !== null && tsStock === sqlStock,
    `الواجهة ${tsStock} · القاعدة ${sqlStock}`);
ck('وعتبةُ المدّة واحدةٌ في الجهتين',
    tsMs !== null && tsMs === sqlMs,
    `الواجهة ${tsMs} · القاعدة ${sqlMs}`);
ck('وعتبةُ المدّة يومٌ كامل (قرارُ ناصر: «بقي أقلّ من يوم»)',
    tsMs === 86400000,
    `المقروء ${tsMs} مللي ثانية`);
ck('والقاعدةُ ترشّح بالدالّتين لا برقمٍ مكتوبٍ في الاستعلام',
    /public\.taki_low_stock_at\(\), v_now, public\.taki_ending_soon_ms\(\)/.test(sql),
    'رقمٌ مكتوبٌ داخل browse_deals يُعيد فتح الانحراف من بابٍ ثالث');

// ── وصلُ الرفّ: قاعدةٌ ⇒ خطّافٌ ⇒ صفحة ───────────────────────────────────
// 🪤 `check-home-payload.js` يقرأ لقطةَ `JEDDAH_v16_16_home_payload.sql` وهي
//    سابقةٌ لهذا الرفّ، فلا تراه. فحارسُه هنا — وإلّا سقطت أيُّ حلقةٍ بصمت.
const hook = R('src/hooks/useHomePayload.ts');
const home = R('src/pages/Home.tsx');
// 🪤 والسطرُ داخل سلسلةٍ نصّيّةٍ في SQL، فاقتباساتُه **مضاعفة**
//    (`''ending''`). أوّلُ صياغةٍ لهذا الفحص طلبت اقتباساً مفرداً فسقطت على
//    كودٍ سليم — والنمطُ يقبل الصيغتين.
ck('القاعدةُ تبني رفَّ `ending` في حمولة الرئيسية',
    /'{1,2}ending'{1,2},\s*public\.taki_home_rail\('{1,2}ending'{1,2},\s*'{1,2}ending'{1,2}/.test(sql),
    'الفرزُ والوضعُ معاً: يُرتَّب بالإلحاح ويُرشَّح به');
ck('والخطّافُ يقرؤه',
    /ending: Deal\[\]/.test(hook) && /ending:\s+toDeals\(\(data as any\)\.ending\)/.test(hook),
    'مفتاحٌ يُبنى ولا يُقرأ = رفٌّ فارغٌ أبداً');
ck('والرئيسيةُ تُصيّره',
    /<EndingSoonRail/.test(home) && /deals=\{home\.ending\}/.test(home),
    'مكوّنٌ غيرُ مُصيَّرٍ ميّت — وهذا بالضبط ما بلّغ عنه ناصر');
ck('وله وجهةٌ عند «عرض المزيد»',
    /\/deals\?type=ending/.test(home),
    'زرٌّ بلا وجهةٍ يُحبط');

// ── لونُ الإلحاح: مصدرٌ واحد، وتعبئةٌ صلبة (v16.87) ─────────────────────
// 🔴 أمرُ ناصر ١٠ ديسمبر: «عدّادٌ تنازليٌّ لونُه أحمر · والكمّيةُ بارزةٌ
//    وبالأحمر إذا كانت أقلَّ من ١٠». وكانت الشارتان كهرمانيّتين/حمراوين
//    باهتتين على وشاحٍ شفّاف فوق سطحٍ يتبع الثيم — تباينٌ مقيس ٢٫١٨ داكناً.
// 🪤 والفحصُ لا يكتفي بوجود `URGENT_PILL`: يرفض عودةَ أيٍّ من اللونين
//    القديمين إلى مواضع الإلحاح الثلاثة، وإلّا أُضيف المصدرُ الجديد وبقي
//    القديمُ يُلوّن (نفسُ فخّ «إضافةُ قناةٍ صحيحة لا تُغلق الخاطئة»).
const rail = R('src/components/EndingSoonRail.tsx');
const card = R('src/components/DealCard.tsx');
const det  = R('src/pages/DealDetails.tsx');

ck('لونُ الإلحاح مصدرٌ واحدٌ معرَّفٌ مرّةً',
    /export const URGENT_PILL/.test(ts)
    && (ts.match(/export const URGENT_PILL/g) || []).length === 1,
    'لونان لمعنىً واحد ينحرفان — وقد انحرفا فعلاً');
ck('وهو تعبئةٌ صلبةٌ بنصٍّ أبيض (يعبُر الثيمين)',
    /background: '#dc2626'/.test(ts) && /color: '#ffffff'/.test(ts),
    'أحمرُ نصٍّ على وشاحٍ شفّاف يبهت ليلاً — لا لونَ نصٍّ واحدٌ يعبُر الثيمين');
ck('وعدّادُ الرفّ يستعمله',
    /\{ \.\.\.URGENT_PILL[^}]*\}\}>\s*\n?\s*⏰/.test(rail),
    'العدّادُ هو ما طلبه ناصر أحمرَ صراحةً');
ck('وكمّيةُ الرفّ تستعمله',
    /\{ \.\.\.URGENT_PILL[^}]*\}\}>\s*\n?\s*📦/.test(rail),
    'شارةُ «بقي N» في الرفّ');
ck('وكمّيةُ البطاقة تستعمله',
    /\{ \.\.\.URGENT_PILL[^}]*\}\}>\s*\n?\s*🔥/.test(card),
    'البطاقةُ هي ما يراه المشتري في كلّ رفّ');
// 🪤 ولا يُرسى على مجرّد ذكرِ الاسمين في الملفّ: `R` هنا **لا تُجرّد
//    التعليقات**، فتعليقٌ يذكرهما كان يُمرّر الفحصَ على صفحةٍ رماديّة.
//    المرساةُ بنيويّة: الشارةُ تُصيَّر بالدالّة، والدالّةُ تقرّر بالعتبة.
ck('وصفحةُ العرض تُحمّر الكمّيةَ تحت العتبة نفسِها',
    /style=\{qtyPillStyle\(/.test(det)
    && /export const qtyPillStyle[\s\S]{0,400}?LOW_STOCK_AT[\s\S]{0,200}?URGENT_PILL/.test(ts),
    'رماديٌّ في موضع القرار وأحمرُ في التصفّح = عتبتان ظاهرتان');
ck('ولا يبقى الكهرمانيُّ القديم في أيّ موضع إلحاح',
    !/#b45309/.test(rail) && !/#b45309/.test(card),
    'لونٌ قديمٌ باقٍ يعني أن المصدرَ الجديد أُضيف ولم يُستبدل');
ck('ولا الأحمرُ الباهت على وشاحٍ شفّاف',
    !/rgba\(239,68,68,0\.14\)/.test(rail),
    'هو اللونُ الذي قِيس ٢٫١٨ داكناً');

console.log(`\n${fail ? '❌' : '✅'} عتبتا الإلحاح: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
