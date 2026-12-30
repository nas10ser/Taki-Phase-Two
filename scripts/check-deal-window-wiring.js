#!/usr/bin/env node
/**
 * نافذةُ العرض موصولةٌ من الحقل إلى الحارس (v16.83)
 * ═══════════════════════════════════════════════════════════════════════════
 * `test-deal-window-parity.js` يحرس **المنطق**؛ وهذا يحرس **الوصل** — وكلُّ
 * بندٍ هنا عيبٌ يَصمت تماماً لو وقع:
 *   ① الحقلُ خارجَ `DEAL_SELECT` ⇒ صفحةُ العرض تقرأ `undefined` فتبدو الميزةُ
 *      غيرَ مضبوطةٍ أبداً — وقد وقع هذا الصنفُ في `bundle_items` من قبل.
 *   ② بلا كتابةٍ في مسارَي الإنشاء والتعديل ⇒ التاجرُ يضبط ولا يُحفظ.
 *   ③ بلا بوّابةٍ في صفحة العرض ⇒ يَحجز فيُرفض من القاعدة برسالةٍ غامضة.
 *   ④ بلا مشغّلٍ على `bookings` ⇒ **بابٌ خلفيّ**: الواجهةُ وحدها لا تَمنع.
 *   ⑤ الحقلُ لا يُصفَّر لعرضٍ جديد ⇒ يرث نوافذَ العرض السابق.
 *   ⑥ `00:00` نهايةً مقبولةٌ في أيّ طبقة ⇒ عرضٌ لا يُحجز أبداً بلا خطأ.
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const R = p => fs.readFileSync(path.join(root, p), 'utf8');

let pass = 0, fail = 0;
const ck = (name, ok, why) => {
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}`);
    if (!ok && why) console.log('      ' + why);
    ok ? pass++ : fail++;
};

console.log('\nنافذةُ إتاحةِ العرض — الوصل');

const repo = R('src/repositories/dealRepository.ts');
const dash = R('src/pages/SellerDashboard.tsx');
const det  = R('src/pages/DealDetails.tsx');
// 🔴 يُجرَّد تعليقُ SQL **قبل** أيّ مطابقة: كسرةُ الاختبار أثبتت أن تعطيلَ
//    `CREATE TRIGGER` بـ«--» يُبقي النصَّ فيمرّ الفحصُ كاذباً. (نفسُ صنفِ
//    «حارسٌ يقرأ تعليقَه» الموثَّق في v14.96 و v15.00.)
const mig  = R('supabase/migrations/v16_83_deal_daily_windows.sql')
    .replace(/^[ \t]*--[^\n]*$/gm, '')
    .replace(/([^'\n])--[^\n]*$/gm, '$1');
const hrs  = R('server/lib/hours.js');

// ① القراءة
ck('`daily_windows` داخل DEAL_SELECT',
    /'daily_windows'/.test(repo),
    'بلا هذا تقرأ الصفحةُ undefined فتبدو الميزةُ غيرَ مضبوطةٍ أبداً');
ck('ويُحوَّل إلى `dailyWindows` عند القراءة',
    /dailyWindows:\s*d\.daily_windows/.test(repo));

// ② الكتابة: صفٌّ واحدٌ للإنشاء والتعديل منذ v17.54
ck('يُكتب في الإنشاء **والتعديل**، وصفُّهما واحد',
    /daily_windows:\s*deal\.dailyWindows \?\? null/.test(R('src/repositories/dealRow.ts'))
        && /= dealRow\(deal\);/.test(repo) && /= changedColumns\(was, next\)[,;]/.test(repo) && !/daily_windows:\s*deal\./.test(repo),
    'صفٌّ يُبنى خارج `dealRow.ts` قد يُسقط الضبطَ بصمت');

// ③ لوحةُ التاجر
ck('الحقلُ مُصيَّرٌ في نموذج المنتج',
    /<DailyWindowsField/.test(dash));
// v16.85 ثمّ v17.25 — الشرطُ قائمةُ سماح: «بالأيام» و«بالتاريخ» وحدهما (أمرُ ناصر)
ck('ويُرسَل مع الحفظ — مع «بالأيام» و«بالتاريخ» وحدهما',
    /dailyWindows:\s*windowsOn && windowsAllowed\(expiryType\)\s*\?\s*buildDailyWindows\(winShifts\)\s*:\s*null/.test(dash),
    '«بالساعات» تموت قبل أن تتكرّر، و«بالكمية» لا تاريخَ لها يُقال للتاجر «إلى متى؟»');
ck('ويُصفَّر لعرضٍ جديد',
    /setWindowsOn\(false\)/.test(dash),
    'بلا تصفيرٍ يرث النموذجُ نوافذَ العرض السابق');
ck('ويُرفض الشكلُ الفاسد قبل الإرسال',
    /windowsError\(winShifts,\s*isRTL\)/.test(dash));

// ④ صفحةُ العرض
ck('بوّابةُ الحجز تقرأ النافذة',
    /dealWin\.gated\s*&&\s*!dealWin\.open/.test(det),
    'بلا بوّابةٍ يُرفض الحجزُ من القاعدة برسالةٍ غامضة');
ck('والأوقاتُ معروضةٌ للمشتري',
    /<DealWindowNote/.test(det));

// ⑤ الحارسُ الحقيقيُّ في القاعدة — لا الواجهةُ وحدها
ck('مشغّلٌ على `bookings` يَمنع خارجَ النافذة',
    /CREATE TRIGGER tr_abz_guard_booking_deal_window[\s\S]{0,120}ON public\.bookings/.test(mig),
    'الواجهةُ وحدها بابٌ خلفيّ: البوتان وأيُّ طريقٍ قادمٍ يلتفّان عليها');
ck('ويسبق حجزَ المخزون (الاسمُ يُرتّبه قبل tr_booking_stock_reserve)',
    'tr_abz_guard_booking_deal_window' < 'tr_booking_stock_reserve',
    'لولا الترتيبُ لاستُهلكت وحدةٌ ثمّ رُفض الطلب');
ck('وحارسٌ على `deals` يرفض الشكلَ الفاسد',
    /CREATE TRIGGER tr_guard_deal_daily_windows[\s\S]{0,120}ON public\.deals/.test(mig));

// ⑥ الفخُّ المقيس — `00:00` مرفوضةٌ في القاعدة والواجهة معاً
ck('القاعدةُ ترفض نهايةً ليست بعد البداية',
    /IF v_close <= v_open THEN/.test(mig),
    'ومنتصفُ الليل 24:00: «19:00→00:00» لا تفتح أبداً (مقيس)');
ck('والواجهةُ ترفضها بنفس القاعدة',
    /if \(c <= o\)/.test(R('src/utils/dealWindow.ts')));
ck('والبوتُ يقول عن 24:00 «منتصف الليل» لا «الظهر»',
    require('../server/lib/hours').fmtClock('24:00') === '12:00 ص');

// ⑦ ولا مُقيِّمَ وقتٍ رابعٌ في البوت (التقييمُ في القاعدة وحدها)
ck('البوتُ لا يُقيّم وقتاً (لا نسخةَ رابعةً من المنطق)',
    !/opensInMin|opens_in_min\s*=\s*null/.test(hrs) || !/function windowStatus/.test(hrs),
    'نسخةٌ رابعةٌ بلا مُنادٍ دينٌ صامت');

// ── نافذةٌ مغلقة تُقفل الزرَّ ولا تناقض نفسَها (v16.90) ──────────────────
// 🔴 كان `canBook` يسقط `dealWin` كلَّه: المحلُّ مفتوح والنافذةُ مغلقة ⇒ زرٌّ
//    أخضرُ كامل، والمشتري يعرف بعد الضغط برسالةٍ منبثقة. والمنعُ في القاعدة
//    قائم — لكنّ «العرضُ يتوقّف» يُقرأ من الشاشة لا من رسالة خطأ.
// 🔴 وأسوأُ منه: الصفحةُ كانت تقول «🔒 المحل مغلق» و«🕒 متاح الآن» **معاً**
//    حين تجتمع نافذةٌ مفتوحةٌ ومحلٌّ مغلق — ادّعاءان متضادّان على شاشةٍ واحدة.
const hours = R('src/components/DealHours.tsx');
ck('نافذةٌ مغلقة تمنع الزرَّ كما يمنعه إغلاقُ المحل',
    /winClosed = dealWin\.gated && !dealWin\.open/.test(det)
    && /canBook = [^;]*!shopClosed && !winClosed/.test(det),
    'زرٌّ أخضرُ ثمّ رفضٌ بعد الضغط ليس «توقُّفاً»');
ck('والفرعُ المقفل يغطّي السببين',
    /\(shopClosed \|\| winClosed\) && !booked && !offMarket \?/.test(det),
    'بلا ذلك يبقى الزرُّ الأخضرُ مُصيَّراً');
ck('والسببُ المعلن المحلُّ أوّلاً (أمرُ ناصر)',
    /shopClosed \? \(isRTL \? 'المحل مغلق الآن'/.test(det),
    'حين يجتمعان يُقال «المحل» لا «العرض»');
ck('ولا تقول بطاقةُ النافذة «متاح الآن» والمحلُّ مغلق',
    /shopClosed\?: boolean/.test(hours) && /const open = win\.open && !shopClosed;/.test(hours),
    'ادّعاءان متضادّان على شاشةٍ واحدة');
ck('ويُمرَّر إليها حالُ المحل فعلاً',
    /<DealWindowNote win=\{dealWin\} isRTL=\{isRTL\} shopClosed=\{shopClosed\} \/>/.test(det),
    'خاصّيّةٌ معرَّفةٌ ولا تُمرَّر = إصلاحٌ ميّت');

console.log(`\n${fail ? '❌' : '✅'} نافذةُ العرض — الوصل: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
