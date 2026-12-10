#!/usr/bin/env node
/**
 * صيغةُ انتهاء العرض لا تنحرف بين الواجهة والقاعدة (v16.89)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 أمرُ ناصر: «تأكد من أن العرض يتقفل عند انتهاء الوقت» — حتى مع التكرار
 *    اليوميّ. وقِيس قبل v16.89 أن **لا مشغّلَ واحداً** على `bookings` يقرأ
 *    `expires_in_minutes` (صفرٌ من ١٦)، و**لا كرونَ** يُغلق المنتهي (صفرٌ من
 *    خمس وظائف). فالعرضُ يبقى `status='active'` بعد انتهاء وقته، والقوائمُ
 *    تُخفيه بينما الإدراجُ المباشر يُقبل.
 *
 * ⇒ صار المشغّلُ يرفض، والصيغةُ في `taki_deal_expiry_ms`. وهذا الحارسُ يمنع
 *   أن تنحرف تلك الصيغةُ عن `helpers.ts` — فانحرافُها يعني شاشةً تقول
 *   «انتهى» وقاعدةً تقبل الحجز، أو العكس: بطاقةٌ حيّةٌ ترفض كلَّ حجز.
 *
 * 🪤 والصيغةُ موجودةٌ **ثلاثَ مرّاتٍ بالضرورة**: الواجهة (TS) · الدالّةُ
 *    الجديدة · ومرشِّحُ `browse_deals` المبنيُّ نصّاً داخل الاستعلام. فيُقارَن
 *    **شكلُها** لا نصُّها: `GREATEST(starts, created) + (minutes || 120)*60000`.
 * 🪤 ويُجرَّد التعليقُ قبل كلّ فحص — هذا الملفُّ يذكر كلَّ اسمٍ يبحث عنه.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const R = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stripJs = (t) => t
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '');
const stripSql = (t) => t.replace(/^[ \t]*--[^\n]*$/gm, '').replace(/([^'\n])--[^\n]*$/gm, '$1');

let pass = 0, fail = 0;
const ck = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };

console.log('\nانتهاءُ العرض — الواجهةُ والقاعدة');

const ts  = stripJs(R('src/utils/helpers.ts'));
const mig = stripSql(R('supabase/migrations/v16_89_store_hours_guard.sql'));

// ── ① الواجهة: البدايةُ أكبرُ الاثنين، والافتراضُ ١٢٠ دقيقة ───────────────
ck('الواجهةُ تبدأ العمرَ من الأكبر بين البداية والإنشاء',
    /dealLifespanStart[\s\S]{0,220}?Math\.max\(\s*deal\.startsAt\s*,\s*deal\.createdAt\s*\|\|\s*0\s*\)/.test(ts),
    'بدايةٌ أخرى تُنهي عرضاً قادماً قبل أن يبدأ');
ck('وافتراضُها ١٢٠ دقيقةً حين لا مدّة',
    /isDealExpiredByTime[\s\S]{0,200}?expiresInMinutes \|\| 120/.test(ts),
    'صفرٌ بدل ١٢٠ يجعل كلَّ عرضٍ بلا مدّةٍ منتهياً لحظةَ إنشائه');

// ── ② القاعدة: نفسُ الشكل حرفاً بحرف ─────────────────────────────────────
ck('ودالّةُ القاعدة تبدأ من `GREATEST` لا من `COALESCE`',
    /taki_deal_expiry_ms[\s\S]{0,700}?GREATEST\(COALESCE\(p_starts_at, 0\), COALESCE\(p_created_at, 0\)\)/.test(mig),
    '`COALESCE` تأخذ البدايةَ ولو كانت أقدمَ من الإنشاء — وهو انحرافٌ عن الواجهة');
ck('وتستعمل نفسَ افتراض ١٢٠ دقيقة',
    /taki_deal_expiry_ms[\s\S]{0,800}?CASE WHEN COALESCE\(p_expires_in_minutes, 0\) = 0 THEN 120/.test(mig),
    'افتراضان مختلفان = شاشةٌ تقول «انتهى» وقاعدةٌ تقبل');
ck('وتضرب في ٦٠٠٠٠ (دقائقُ لا ثوانٍ)',
    /taki_deal_expiry_ms[\s\S]{0,900}?\* 60000/.test(mig),
    'خطأُ وحدةٍ هنا يُنهي العروضَ بعد ثوانٍ أو بعد شهور');

// ── ③ الحارسُ يستعمل الدالّةَ لا نسخةً رابعة ─────────────────────────────
ck('والمشغّلُ يستدعي الدالّةَ ولا يُعيد كتابة الصيغة',
    /tr_guard_booking_deal_window[\s\S]*?taki_deal_expiry_ms\(v_d\.starts_at, v_d\.created_at, v_d\.expires_in_minutes\)/.test(mig),
    'نسخةٌ رابعةٌ من صيغةِ وقتٍ = انحرافٌ مؤكّد');
ck('ولا يُستعمل `taki_deal_urgency_ms` للانتهاء',
    !/tr_guard_booking_deal_window[\s\S]*?taki_deal_urgency_ms/.test(mig),
    'تلك تخلط الكمّيةَ بالوقت فتُنهي عرضاً شحيحَ الكمّية ووقتُه باقٍ');

// ── ④ الترتيبُ الذي طلبه ناصر: المتجرُ قبل النافذة ───────────────────────
const g = /CREATE OR REPLACE FUNCTION public\.tr_guard_booking_deal_window[\s\S]*?\$function\$;/.exec(mig);
const body = g ? g[0] : '';
ck('وفحصُ ساعات المتجر يسبق فحصَ النافذة اليوميّة',
    body !== ''
    && body.indexOf('taki_store_window') > 0
    && body.indexOf('taki_store_window') < body.indexOf('taki_deal_window'),
    'طلبُ ناصر: «اجعل العرض مغلقاً بسبب إغلاق المحل» — فالسببُ المعلن يتبع الترتيب');
ck('وكلُّ رفضٍ يرفع P0001 (وهي وحدَها تعبر PostgREST)',
    (body.match(/ERRCODE = 'P0001'/g) || []).length === 3,
    `وجدتُ ${(body.match(/ERRCODE = 'P0001'/g) || []).length} من ثلاثة — وأيُّ رمزٍ آخر يصير ٥٠٠ ونصّاً عامّاً`);

// ── ⑤ والبوتان يترجمان الرمزَ الجديد (لا رسالةً عمياء) ───────────────────
const tg = stripJs(R('server/bot.js'));
const wa = stripJs(R('server/flows/whatsapp.js'));
ck('تيليجرام يترجم `deal_expired`', /deal_expired[^\n]{0,80}\? tr\(/.test(tg) || /'deal_expired'\)\s*\?/.test(tg),
    'رمزٌ لا يعرفه البوتُ يسقط إلى رسالةٍ عامّة — عيبٌ تكرّر من v12.22');
ck('وواتساب كذلك (البوتان يُعدَّلان معاً)', /deal_expired[^\n]{0,80}\? tr\(/.test(wa) || /'deal_expired'\)\s*\?/.test(wa),
    'قاعدةُ المشروع: لا يُعدَّل بوتٌ وحده');

console.log(`\n${fail ? '❌' : '✅'} انتهاءُ العرض: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
