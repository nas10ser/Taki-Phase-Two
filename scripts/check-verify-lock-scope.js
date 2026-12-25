#!/usr/bin/env node
/**
 * نطاقُ قفل التوثيق — **ما الذي يُرمَّد فعلاً** قبل توثيق المتجر.
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 العيبُ الذي يحرسه، وقد وقع فعلاً (بلاغُ ناصر ١٩ نوفمبر ٢٠٢٦):
 *    «عند إلزامية التوثيق ممتاز، جميعها تحوّلت للرمادي **ما عدا إدارة
 *     التوصيل بالأسفل** لا زال كما هو».
 *    والسببُ أن `DeliveryCard` تُركَّب في كتلةٍ مستقلّةٍ آخر التبويب (موضعُها
 *    هناك منذ v14.08 عمداً) — فلم يشملها الغلافُ حين لُفّت بقيّةُ البطاقات.
 *    أي أن القفلَ كان **ناقصاً بصمت**: لا خطأ، ولا شيء يصرخ، وبطاقةٌ واحدةٌ
 *    تبقى عاملةً بينما أخواتُها رمادية.
 *
 * ⇒ فالحارسُ يقرأ **نطاقَ الغلاف فعلاً** (بموازنة الوسوم) لا بمجرّد وجود
 *   الاسم في الملفّ: كلُّ مرساةٍ مطلوبةٍ يجب أن تقع **داخل** `<VerifyLock>`.
 *
 * 🪤 و`setup-pay` يجب أن يبقى **خارجَه**: إقرارُ طريقة الحساب أوّلُ ما يُسأل
 *    عنه التاجر، وبلا جوابه ترفض القاعدةُ كلَّ حجزٍ على المتجر أصلاً —
 *    وناصرٌ بدأ قائمةَ الترميد من «ساعات العمل» لا من قبلها. فلو رُمِّد
 *    لصار التاجرُ محبوساً: لا يُقرّ، ولا يُوثَّق، ولا يبيع.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const R = (f) => fs.readFileSync(path.join(root, f), 'utf8');

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}`);
    if (!ok && detail) console.log('      ' + detail);
    ok ? pass++ : fail++;
};

console.log('\nنطاقُ قفل التوثيق — ما الذي يُرمَّد قبل التوثيق');

/**
 * يُرجع نصَّ كلّ كتلة `<VerifyLock …> … </VerifyLock>` في الملفّ، بموازنةِ
 * الوسوم لا بأوّل إغلاقٍ يصادفه (الكتلُ قد تتداخل مستقبلاً).
 * 🪤 ويتجاهل `<VerifyLock ... />` ذاتيَّ الإغلاق: لا محتوى له فلا نطاق.
 */
const lockedRegions = (src) => {
    const out = [];
    const open = /<VerifyLock(\s|>)/g;
    let m;
    while ((m = open.exec(src)) !== null) {
        // نهايةُ وسم الفتح
        let i = src.indexOf('>', m.index);
        if (i === -1) continue;
        if (src[i - 1] === '/') continue;            // ذاتيُّ الإغلاق
        let depth = 1, j = i + 1;
        while (j < src.length && depth > 0) {
            const nextOpen = src.indexOf('<VerifyLock', j);
            const nextClose = src.indexOf('</VerifyLock>', j);
            if (nextClose === -1) break;
            if (nextOpen !== -1 && nextOpen < nextClose) { depth++; j = nextOpen + 11; }
            else { depth--; j = nextClose + 13; }
        }
        if (depth === 0) out.push(src.slice(i + 1, j - 13));
    }
    return out;
};

const dash = R('src/pages/SellerDashboard.tsx');
const cards = R('src/components/seller/SellerSetupCards.tsx');
const regions = [...lockedRegions(dash), ...lockedRegions(cards)];
const insideLock = regions.join('\n');

check('توجد كتلُ قفلٍ فعلاً (لا اسمٌ بلا نطاق)', regions.length >= 3,
    `وُجد ${regions.length} كتلةً — المتوقَّع ٣ على الأقل (البطاقات · النموذج · التوصيل)`);

// ── ما يجب أن يُرمَّد — وقائمتُه هي أمرُ ناصر حرفاً ───────────────────────
const MUST_LOCK = [
    ['ساعات العمل',        /id="setup-hours"/],
    ['سياسة الاسترداد',    /id="setup-refund"/],
    ['الوضع الضريبي',      /id="setup-vat"/],
    ['بوّابة الدفع',        /<GatewayCard[\s/>]/],
    ['ربط المخزون',        /<StockLinkCard[\s/>]/],
    ['رابط الدعوة',        /<ReferralCard[\s/>]/],
    ['نموذج العرض',        /id="setup-dealform"/],
    ['إدارة التوصيل',      /<DeliveryCard[\s/>]/],   // ← البلاغُ الذي وُلد له هذا الحارس
];
for (const [label, re] of MUST_LOCK) {
    check(`«${label}» داخل القفل`, re.test(insideLock),
        'غيرُ مشمولٍ بالغلاف — سيبقى عاملاً بينما أخواتُه رمادية');
}

// ── وما يجب أن يبقى مفتوحاً ──────────────────────────────────────────────
check('«إقرار طريقة الحساب» **خارج** القفل',
    !/id="setup-pay"/.test(insideLock),
    'رُمِّد الإقرار — فيُحبس التاجر: لا يُقرّ ولا يُوثَّق ولا يبيع');

// ── والقفلُ يُقرأ من المصدر الواحد لا يُعاد حسابه في الشاشة ───────────────
check('اللوحةُ تقرأ القفل من `useVerifyLock`', /useVerifyLock\(\)/.test(dash));
check('ولا تحسبه بنفسها', !/mode === 'required'/.test(dash),
    'الشاشةُ تُعيد حساب شرط القفل — مصدرٌ ثانٍ ينحرف عن `verifyLockRule`');

// ── تأجيلُ الدفع مربوطٌ بالقفل **وحده** ─────────────────────────────────
// 🔴 تأكيدُ ناصر (١٩ نوفمبر): «في حال التوثيق ليس إلزامياً وتم وضع إلزام
//    الدفع، فإنه **يلزم الدفع**». أي أن التأجيل مقصورٌ على من يمنعه التوثيقُ
//    من النشر — ومن يستطيع النشرَ يدفع.
// 🪤 والرابطُ سطرٌ واحد، وهو **منطقُ مال**: لو رُبط يوماً بشرطٍ أوسع (كأن
//    يُقال «غيرُ موثّق» بلا النظر إلى الوضع) لتوقّفت المطالبةُ بالدفع عن
//    كلّ من لم يُوثّق ولو كان التوثيقُ مُطفأً أصلاً — وهو تعطيلُ إيرادٍ صامت.
// v17.45 — حالةُ الاشتراك من الخادم (`useMySubscription`)، والمطالبةُ بباقةٍ سطرٌ واحد: انتهت مدّتُه **وليس** مقفلاً بالتوثيق.
const stripped = dash.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/\/\/[^\n]*/g, '');
const defers = (src) => ({
    line: /const subscriptionEnded = isEnded\(sub\) && !verifyLocked;/.test(src),
    once: (src.match(/isEnded\(/g) || []).length === 1 && !/state\s*[!=]==\s*'ended'/.test(src),
    used: /if \(isCurrentlyPaused && subscriptionEnded\)/.test(src) && /\{view === 'form' && !subscriptionEnded \?/.test(src),
});
const now = defers(stripped);
check('تأجيلُ الدفع مربوطٌ بـ`verifyLocked` حرفاً', now.line,
    'الرابطُ تغيّر — يُراجَع يدوياً: هذا منطقُ مالٍ لا تنسيق');
check('ولا يُعاد حسابُ «انتهت مدّتُه» في موضعٍ آخر من اللوحة', now.once,
    'حكمٌ ثانٍ في الشاشة نفسِها ينحرف عن الأوّل: أحدُهما يطالب غيرَ الموثَّق بباقة');
check('وبه وحدَه تُقفل «إضافة عرض» وإعادةُ التفعيل', now.used);
const broken = (from, to) => { const x = stripped.replace(from, to); return x === stripped ? null : defers(x); };
check('🔨 بلا `!verifyLocked` ⇒ يسقط الرابط', broken('isEnded(sub) && !verifyLocked', 'isEnded(sub)')?.line === false);
check('🔨 وحكمٌ ثانٍ في الشاشة ⇒ يسقط', broken("{view === 'form' && !subscriptionEnded ?", "{view === 'form' && !isEnded(sub) ?")?.once === false);

console.log(`\n${fail ? '❌' : '✅'} نطاقُ قفل التوثيق: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
