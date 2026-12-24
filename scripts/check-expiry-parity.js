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
// 🪤 جسمُ المشغّل أُعيد بناؤه في v16.90 — فحصُ ترتيبِه ورفوضِه يقرأ **أحدثَ
//    تعريف**، وإلّا قاس ملفّاً لم يعد هو الحيَّ على الخادم.
const hard = stripSql(R('supabase/migrations/v16_90_guard_hardening.sql'));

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
    /tr_guard_booking_deal_window[\s\S]*?taki_deal_expiry_ms\(v_d\.starts_at, v_d\.created_at, v_d\.expires_in_minutes\)/.test(hard),
    'نسخةٌ رابعةٌ من صيغةِ وقتٍ = انحرافٌ مؤكّد');
ck('ولا يُستعمل `taki_deal_urgency_ms` للانتهاء',
    !/tr_guard_booking_deal_window[\s\S]*?taki_deal_urgency_ms/.test(hard),
    'تلك تخلط الكمّيةَ بالوقت فتُنهي عرضاً شحيحَ الكمّية ووقتُه باقٍ');

// ── ④ الترتيبُ الذي طلبه ناصر: المتجرُ قبل النافذة ───────────────────────
const g = /CREATE OR REPLACE FUNCTION public\.tr_guard_booking_deal_window[\s\S]*?\$function\$;/.exec(hard);
const body = g ? g[0] : '';
// 🔴 v16.90 — وُحِّد الترتيبُ مع `bot_book_deal`: الانتهاءُ أوّلاً (عرضٌ ماتَ
//    لا معنى لقول «المحل مغلق» عنه)، ثمّ المحلُّ قبل النافذة كما أمر ناصر.
ck('والانتهاءُ يسبق ساعاتِ المحلّ (توحيدٌ مع البوت)',
    body !== '' && body.indexOf('taki_deal_expiry_ms') < body.indexOf('taki_store_window'),
    'سببان مختلفان لنفس الحالة باختلاف الطريق');
// 🔴 وساعةٌ مشوّهةٌ واحدةٌ كانت تُوقف كلَّ بيع ذلك المتجر بـ22P02 (قِيس على
//    الإنتاج قبل الإصلاح): `split_part(...)::int` على نصٍّ فارغ تنفجر.
ck('وقراءةُ الساعات والنافذة محميّةٌ من التشوّه (فشلٌ مفتوح)',
    (body.match(/EXCEPTION WHEN others THEN/g) || []).length === 2,
    'بياناتٌ فاسدةٌ عندنا تُوقف بيعَ التاجر وتُظهر خطأً خاماً');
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

// ── ⑥ الحارسُ يرى ما يحرسه (v16.89c) ────────────────────────────────────
// 🔴 شُحنت v16.89 والفحصُ **ميّت**: `taki_store_window` كانت INVOKER، وسياسةُ
//    `users` تُخفي صفَّ المتجر عن المشتري ⇒ NULL ⇒ تخطّي الفحص. ومرّت
//    تجربتي ٦/٦ لأنها شُغّلت بدور `supabase_admin` الذي يتجاوز RLS.
//    قِيس بعد الشحن بدور `authenticated`: صفرُ صفوفٍ من `users`.
// ⇒ القاعدةُ الدائمة: **أيُّ حارسٍ يقرأ جدولاً عليه RLS يكون DEFINER،
//    ويُختبر بدورِ من يحرسه** — لا بدور النظام.
const fix = stripSql(R('supabase/migrations/v16_89c_guard_sees_store.sql'));
ck('ودالّةُ ساعات المتجر `SECURITY DEFINER` (وإلّا أعمتها RLS)',
    /ALTER FUNCTION public\.taki_store_window\(text, timestamptz\) SECURITY DEFINER/.test(fix),
    'INVOKER ⇒ المشتري لا يرى صفَّ المتجر ⇒ NULL ⇒ الحارسُ يتخطّى بصمت');
ck('والمشغّلُ كذلك',
    /ALTER FUNCTION public\.tr_guard_booking_deal_window\(\) SECURITY DEFINER/.test(fix)
    || /CREATE OR REPLACE FUNCTION public\.tr_guard_booking_deal_window[\s\S]{0,260}?SECURITY DEFINER/.test(hard),
    'حارسٌ يعتمد على بقاء RLS متساهلةً ليس حارساً');
ck('ومعهما `search_path` مثبَّت (DEFINER بلا مسارٍ ثغرة)',
    /proconfig[\s\S]{0,200}?search_path=/.test(fix),
    'DEFINER بمسارٍ حرّ = اختطافُ مسار');
ck('وللحارس تجربةٌ بدور المشتري لا بدور النظام',
    /SET LOCAL ROLE authenticated/.test(stripSql(R('supabase/tests/v16_89c_buyer_role.test.sql'))),
    'تجربةٌ بدور النظام تُثبت ما لا يقع للمستخدمين — وقعت فعلاً اليوم');

// ── ⑦ والسببُ يصل المشتري كما هو (v16.90) ───────────────────────────────
// 🔴 القاعدةُ ترفع نصّاً عربياً واضحاً، لكنّ `AppContext` كان يلفّ كلَّ رفضٍ
//    غيرِ معروفٍ بـ«⚠️ تحقق من اتصالك» — فيُتّهم إنترنتُ المشتري بينما
//    السببُ أن المحلَّ مغلق. نفسُ علاج v14.32 للحسابات الموقوفة.
//    (v17.41 — صار المترجمُ في `utils/serverRefusal.ts`، فيُشغَّل هنا بنصوص القاعدة نفسِها.)
const { bookingRefusalText } = require('./lib/realModules').makeLoader()('src/utils/serverRefusal');
const closed = [
    ['المحل مغلق الآن — لا يمكن الحجز إلا بعد أن يفتح.', 'shop_closed:1', /المحل مغلق الآن/, /The store is closed now/],
    ['انتهى وقت هذا العرض.', 'deal_expired:1', /انتهى وقت هذا العرض/, /This deal has ended/],
    ['هذا العرض متاح في أوقاتٍ محدّدة من اليوم، وهو مغلقٌ الآن.', 'deal_window_closed:1', /أوقاتٍ محدّدة/, /certain times of the day/],
];
ck('وسببُ الرفض يصل المشتري بنصّه لا بـ«تحقق من اتصالك»',
    closed.every(([message, hint, ar, en]) => {
        const [a, e] = [true, false].map((rtl) => bookingRefusalText({ code: 'P0010', message, hint }, rtl));
        return ar.test(a) && en.test(e) && !/اتصال|connection/i.test(a + e);
    }) && /reject\(bookingRefusalText\(e,/.test(stripJs(R('src/context/AppContext.tsx'))),
    'المشتري يقرأ أن شبكتَه معطّلة والمحلُّ مغلق — فيعيد المحاولة ويشكو');

console.log(`\n${fail ? '❌' : '✅'} انتهاءُ العرض: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
