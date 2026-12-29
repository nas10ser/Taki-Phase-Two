#!/usr/bin/env node
/**
 * الشكوى تصل التاجرَ المقصود — عقدٌ لا يسقط بصمت (v16.81)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 ما يحرسه، وكلُّه عيوبٌ **وقعت فعلاً أثناء البناء** لا احتمالاتٌ متخيَّلة:
 *
 *   ① **شارةٌ لا يُكتب عدُّها حقلٌ ميّت.** ركّبتُ `complaintsPending` وعرضتُها
 *      في شريط التبويبات ولم أُنادِ `setComplaintsPending` إطلاقاً — فكان
 *      العدُّ صفراً أبداً والتاجرُ لا يعرف أن شكوى تنتظره. يُفحص أن الشارةَ
 *      تُغذّى من خطّافٍ يقرأ الصندوق.
 *   ② **قيدُ القاعدة والكودُ ينحرفان.** `author_role` كان يسمح بـ`admin`
 *      و`user` فقط؛ وأوّلُ ردِّ تاجرٍ كان سيُرفض بقيدٍ لا برسالةٍ مفهومة.
 *   ③ **إضافةُ دورٍ تكسر عدّاداً قائماً.** `my_complaints` كانت تحسب ردَّ
 *      الإدارة وحده، فردُّ التاجر **لا يُعلَّم «جديداً»** عند المشتري — عيبٌ
 *      وُلد من التغيير نفسِه.
 *   ④ **لا تجميدَ لنشر التاجر** (أمرُ ناصر صراحةً): التجميدُ يعاقب المشترين
 *      قبل التاجر. يُفحص أن لا مسارَ يُعلّق عروضَه بسبب شكوى.
 *
 * 🪤 والفحصُ بنيويٌّ على المصدر: الهجرةُ مطبَّقةٌ على جدة ولا تصلها Vercel.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const R = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}`);
    if (!ok && detail) console.log('      ' + detail);
    ok ? pass++ : fail++;
};

console.log('\nالشكوى تصل التاجرَ المقصود');

const mig = R('supabase/migrations/v16_81_complaints_to_merchant.sql');

// ── ① القيدُ يقبل دورَ التاجر ─────────────────────────────────────────────
check('قيدُ `author_role` يقبل `seller`',
    /author_role = ANY \(ARRAY\[[^\]]*'seller'/.test(mig),
    'بلا هذا يُرفض أوّلُ ردِّ تاجرٍ بقيدٍ لا برسالة');

// ── ② «جديد» عند المشتري تشمل ردَّ التاجر ────────────────────────────────
check('«ردٌّ جديد» عند المشتري تشمل ردَّ التاجر لا الإدارة وحدها',
    /author_role <> 'user'/.test(mig),
    "my_complaints ما زالت ترشّح author_role = 'admin'");

// ── ③ المهلةُ من الإعداد الحيّ لا من رقمٍ في الكود ───────────────────────
check('المهلةُ تُقرأ من `complaints_sla_hours`',
    /complaints_sla_hours/.test(mig) && /taki_complaint_sla_hours/.test(mig));
check('ولا مهلةَ مكتوبةٌ رقماً في منطق العدّاد',
    !/make_interval\(\s*hours\s*=>\s*\d+\s*\)/.test(mig),
    'رقمُ ساعاتٍ مثبَّتٌ يجعل إعدادَ ناصر كذباً');

// ── ④ لا تجميدَ لنشر التاجر ───────────────────────────────────────────────
const freeze = /UPDATE\s+public\.deals[\s\S]{0,200}?(status\s*=\s*'paused'|subscription_frozen)/i.test(mig)
    || /is_suspended\s*=\s*true/i.test(mig);
check('ولا مسارَ يجمّد نشرَ التاجر بسبب شكوى (أمرُ ناصر)',
    !freeze, 'التجميدُ يعاقب المشترين قبل التاجر');

// ── ⑤ التصعيد مجدولٌ ويُكبَح تكرارُه ──────────────────────────────────────
check('التصعيدُ مجدولٌ بـcron',
    /cron\.schedule\('taki-complaint-escalation'/.test(mig));
check('ولا يتكرّر التنبيهُ كلَّ ساعة',
    /escalatedStore/.test(mig) && /interval '24 hours'/.test(mig),
    'إنذارٌ يُكرَّر يُدرَّب على تجاهله');

// ── ⑥ الشارةُ عند التاجر حيّةٌ لا حقلٌ ميّت ───────────────────────────────
const dash = R('src/pages/SellerDashboard.tsx');
const feat = R('src/components/seller/MerchantComplaints.tsx');
const views = R('src/components/seller/sellerViews.ts');
check('شارةُ التاجر تُغذّى من خطّافٍ يقرأ الصندوق',
    /useComplaintsBadge\(/.test(dash) && /merchantInbox\(/.test(views),
    'شارةٌ بلا مصدرٍ تبقى صفراً أبداً — وقعت فعلاً');
check('والشارةُ معروضةٌ على تبويب الشكاوى',
    /tab === 'complaints' \? complaintsPending/.test(dash));
check('وتبويبُ الشكاوى مُصيَّرٌ فعلاً',
    /view === 'complaints' \?/.test(dash) && /<MerchantComplaints/.test(dash));

// ── ⑦ المشتري يرى أن شكواه وصلت متجراً ───────────────────────────────────
const mine = R('src/pages/MyComplaints.tsx');
check('«شكواي» تُظهر المتجرَ المقصود وحالةَ مهلته',
    /c\.target_name/.test(mine) && /c\.merchant_due_at/.test(mine));

// ── ⑧ علامةُ الفوتر بلا نداءِ شبكة ───────────────────────────────────────
const footer = R('src/components/SiteFooter.tsx');
check('علامةُ «شكواي» في الفوتر مشتقّةٌ من الإشعارات المحمَّلة',
    /complaintDot/.test(footer) && /type === 'complaint'/.test(footer),
    'نداءُ شبكةٍ في الفوتر يقع في كلّ صفحة');

// ── ⑨ الأدمن يرى العدّاد ويضبطه ──────────────────────────────────────────
const admin = R('src/pages/admin/AdminReports.tsx');
const svc   = R('src/services/adminService.ts');
check('الأدمن يضبط عدّاد التاجر',
    /setComplaintDue/.test(svc) && /setComplaintDue\(/.test(admin));
check('ويرى حالةَ العدّاد على الصفّ',
    /merchant_due_at/.test(admin));

// ── ⑩ المنتقي يقيّد الاختيار بمتاجرَ تعامل معها ──────────────────────────
const dlg = R('src/components/ComplaintDialog.tsx');
check('منتقي المتجر من تعاملات المشتري وحدها',
    /myStores/.test(dlg) && /bookings/.test(dlg),
    'قائمةٌ مفتوحة تفتح قناةَ إزعاجٍ لتاجرٍ لم يتعامل معه أحد');
check('ولا يُرسَل هدفٌ إلّا في «مشكلة مع متجر»',
    /cat === 'store_issue' \? \(targetStore \|\| null\) : null/.test(dlg));

// ── ⑪ مهلةُ الردّ العامّة: إعدادٌ حيٌّ يجب أن تكون له شاشة (v16.85) ──────
// 🔴 أُسقطت البطاقةُ في v15.94 حين كان المفتاحُ بلا قارئ — ثمّ جعلته v16.81
//    يقود عدّادَ التاجر وتصعيدَ الإدارة. فإعادتُها ليست تجميلاً: إعدادٌ حيٌّ
//    بلا شاشةٍ يُعيد ناصراً إلى هنا ليغيّر وعداً يُقال لتجّاره (سأل فعلاً).
const sla = R('src/components/admin/ComplaintSlaCard.tsx');
check('بطاقةُ المهلة العامّة مُصيَّرةٌ في شاشة الشكاوى',
    /<ComplaintSlaCard \/>/.test(admin) && /import ComplaintSlaCard/.test(admin),
    'ملفٌّ غيرُ مُصيَّرٍ ميّت');
check('وتكتب المفتاحَ الذي تقرؤه القاعدة',
    /const KEY = 'complaints_sla_hours'/.test(sla) && /writePlatformSetting\(KEY/.test(sla),
    'مفتاحٌ مختلفٌ يعني مقبضاً لا يُحرّك شيئاً');
check('وتُثبت الكتابةَ بقراءةٍ بعدها',
    /await load\(\);/.test(sla),
    'كتابةٌ بلا قراءةٍ بعدها وهمٌ (قاعدةُ الخزنة)');
check('ولا تُصاغ المدّةُ رقماً نصّاً',
    /hoursOrDaysGen/.test(sla) && !/24 ساعة|٢٤ ساعة/.test(sla),
    'أوّلُ ضبطٍ يجعل الرقمَ المكتوب كذباً');
check('وتقول إن الشكاوى المفتوحة تحتفظ بمهلتها',
    /المفتوحة الآن/.test(sla),
    'المهلةُ تُختم مرّةً عند التوجيه — وبلا قولِ ذلك يظنّ المديرُ أن ضبطَه لم يُحفظ');

// ── ⑫ البطاقةُ تُرى عند الدخول، لا خلف تبويبٍ ثانٍ (v16.87) ─────────────
// 🔴 بلاغُ ناصر: «عند الدخول الى الشكاوي لا يوجد مهلة التجار». وقِيس أنها
//    حيّةٌ في الإنتاج والمفتاحُ `= 24` على جدة وداخلَ سماح RLS — العيبُ أنها
//    كانت **داخل `view === 'complaints'`** والشاشةُ تفتح على `'reports'`.
// 🪤 ووجودُ `<ComplaintSlaCard />` لا يُثبت أنها تُرى: يُشترط أن يسبق
//    موضعُها `{stats}` (أي أعلى الشاشة) وأن لا يسبقها فرعُ التبويب.
const slaAt   = admin.indexOf('<ComplaintSlaCard />');
const statsAt = admin.search(/\{(!failed && )?stats\}/);
// 🪤 **ولا يُرسى على أوّل `view === 'complaints'`.** جرّبتُه فمرّ الفحصُ
//    على كسرةٍ حقيقيّة (أعدتُ البطاقةَ إلى الفرع فلم يصرخ): أوّلُ مطابقةٍ
//    للنصّ داخل `load()` عند السطر ٢٦٠ — قبل الـJSX كلِّه — ومعها
//    `'suspended'` التاليةُ لها، فكانت الشريحةُ المقطوعة ستّةَ أسطرٍ من
//    دالّةِ الجلب لا جسمَ التصيير. المرساةُ الصحيحة تبدأ من إعلان `body`.
//    وإن ضاعت المرساةُ **يسقط الفحصُ صراخاً** لا صمتاً.
const bodyDecl  = admin.indexOf('let body: React.ReactNode;');
const region    = bodyDecl > 0 ? admin.slice(bodyDecl) : '';
const bodyStart = region.indexOf("} else if (view === 'complaints') {");
const bodyEnd   = region.indexOf("} else if (view === 'suspended') {");
const complaintsBranch = bodyStart > 0 && bodyEnd > bodyStart
    ? region.slice(bodyStart, bodyEnd) : '';
check('بطاقةُ المهلة فوق بطاقات الأرقام — أوّلُ ما يُرى بعد المنتقي',
    slaAt > 0 && statsAt > 0 && slaAt < statsAt,
    'تحت المرشِّحات = تحت الطيّة على الجوّال');
check('وليست داخل فرع تبويب «شكاوى للإدارة»',
    complaintsBranch !== '' && !/<ComplaintSlaCard/.test(complaintsBranch),
    'الشاشةُ تفتح على «بلاغات المستخدمين» — فتبقى البطاقةُ غيرَ مرئيّة');
check('وتُطوى فلا تزاحم القوائم، وعنوانُها يبقى ظاهراً',
    /collapsible/.test(sla) && /defaultOpen/.test(sla),
    'بطاقةٌ ثابتةٌ فوق كلّ تبويب تدفع القوائمَ تحت الطيّة');

// ── ⑬ تبويباتُ التاجر لا تتداخل (v16.87) ────────────────────────────────
// 🔴 بلاغُ ناصر: «شكاوي العملاء متداخله في لوحتي». `flex: 1` تعني `1 1 0%`
//    فتنكمش الشرائحُ إلى `minWidth` ويخرج نصُّ «شكاوي عملائي» فوق جارَيه.
//    قِيس بمتصفّحٍ بلا رأسٍ بخطّ Tajawal الحقيقيّ: ١٦٫٥ بكسلاً من كلّ جانب
//    على ٣٢٠ و٣٧٥ و٣٩٠ و٤٣٠ — وصفراً بعد `1 0 auto`.
const bar = R('src/components/SellerTopBar.tsx');
check('شرائحُ لوحة التاجر لا تنكمش دون محتواها',
    /flex: '1 0 auto', minWidth: 85/.test(dash),
    '`flex: 1` تسمح بالانكماش فيخرج النصُّ فوق الجار');
check('وكذلك شريطُ صفحة المتجر (نفسُ الصنف)',
    /flex: '1 0 auto', minWidth: 76/.test(bar),
    'أطولُ تسمياته تلامس الحدَّ أصلاً');
check('والصفُّ يزحف حين يفيض بدل أن يتداخل',
    /overflowX: 'auto'/.test(dash) && /overflowX: 'auto'/.test(bar),
    'بلا الزحف يُقَصّ ما يزيد');

console.log(`\n${fail ? '❌' : '✅'} شكاوى التاجر: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
