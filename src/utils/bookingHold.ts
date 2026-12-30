/**
 * bookingHold.ts — صياغة مهلة الحجز بالكلمات (v14.12)
 *
 * الرقم مصدره واحد: `platform_settings.booking_holds` على القاعدة، يقرؤه
 * `AppContext` ويضبطه ناصر من لوحة المدير. وهذا الملف هو **المكان الوحيد**
 * الذي يتحوّل فيه ذلك الرقم إلى نصّ معروض — فلا تُكتب «ساعتان» حرفياً في صفحة
 * أو شرط أو سؤال شائع، ثم يُغيَّر الرقم فتكذب الصفحة على المشتري.
 *
 * 🪤 الدرس الذي بُني عليه: v14.10 نقلت المهلة إلى صفّ إعدادات واحد، لكن ثلاث
 *    صفحات قانونية وبوتين بقيت تقول «ساعتان» و«ست ساعات» نصّاً جامداً. أي ضبط
 *    من اللوحة كان سيجعل الوعد المكتوب مخالفاً لما تفرضه القاعدة فعلاً.
 */

// v14.93 — محرّك الجمع العربي خرج إلى `arPlural.ts` ليستعمله هذا الملفّ
// والرسائلُ معاً. 🪤 وصُحِّح عيبٌ صامت كان هنا: `n <= 10` تشمل **الكسور**
// وما دون الواحد، فـ«٠٫٥ ساعات» و«٢٫٥ ساعات» كانتا تُكتبان جمعَ قلّة —
// ومهلة الحجز تقبل كسوراً فوق أرضيّتها (١٫٥). `arCount` تعامل الكسر معاملة المفرد.
import { arCount, HOURS, MINUTES, DAYS, enCount } from './arPlural';
import { spanLabel } from './holdSpan';
import { HOUR_MS, windowLabel } from './pickupWindow';

const arHours = (n: number): string => arCount(n, HOURS);
const arHoursGen = (n: number): string => arCount(n, HOURS, true);
const enHours = (n: number): string => enCount(n, 'hour', 'hours');

/** نصّ المهلة كما يُقرأ في جملة: «ساعتان» / «two hours». */
export const holdLabel = (n: number, isRTL: boolean): string =>
    isRTL ? arHours(n) : enHours(n);

/** نصّ المهلة بعد حرف جرّ: «خلال ساعتين» / «within two hours». */
export const holdLabelGen = (n: number, isRTL: boolean): string =>
    isRTL ? arHoursGen(n) : enHours(n);

/**
 * مدى المهلة: «بين ساعة واحدة وساعتين» / "between one hour and two hours" (v17.25).
 * 🪤 «بين» ظرفٌ يُضاف إلى ما بعده ⇒ مجرورٌ (`holdLabelGen`): «بين ساعتين» لا
 *    «بين ساعتان». وكان مكتوباً في موضعين من البطاقة ثمّ صُحِّح في أحدهما —
 *    فصار دالّةً واحدة، واختبارُها على المثنّى (حيث تفترق الصيغتان).
 * وسقفٌ وضعه المديرُ تاريخاً يصل ساعاتٍ وكسوراً: فوق شهرٍ يُقال بالأيّام التامّة («182 يوماً» لا «و4.25 ساعة»).
 */
export const holdRangeLabel = (lo: number, hi: number, isRTL: boolean): string => {
    const top = hi > 720 ? Math.floor(hi / 24) * 24 : hi;
    return isRTL ? `بين ${windowLabel(lo, true, true)} و${spanLabel(top, true, true)}`
                 : `between ${windowLabel(lo, false)} and ${spanLabel(top, false)}`;
};

/**
 * v17.26 — خطوةُ مهلة الحجز: **ربعُ ساعة**، في بطاقة المدير وبطاقة التاجر معاً.
 * لماذا خطوةٌ أصلاً وكلُّ كسرٍ تقبله القاعدة؟
 * 🪤 لأن لوحةَ الأرقام (`inputMode="decimal"`) **بلا نقطتين رأسيّتين**، فمن أراد
 *    «ساعةً ونصفاً» قد يكتبها كالساعة الحائطيّة «1.30» ⇒ ١٫٣ ساعة (ساعةٌ وثماني عشرةَ
 *    دقيقة) بصمت، و«2.45» ⇒ ساعتان وسبعٌ وعشرون دقيقة. وأرباعُ الساعة تردّ صيغَ
 *    الدقائق الشائعة (.15 · .30 · .45) برسالةٍ تشرحها، وتقبل .25 · .5 · .75.
 * 🪤 ولا تردّ كلَّ قراءةٍ حائطيّة: «1.50» كسرٌ صحيحٌ (ساعةٌ ونصف) ولا قاعدةَ خطوةٍ
 *    تفرّقه عن «ساعةٍ وخمسين دقيقة». فالخطوةُ تُغلق الصيغَ التي لا يقصدها أحدٌ كسراً.
 * 🔴 ورسالةُ الرفض (`holdStepReason`) تقول «ربعٌ أو نصفٌ أو ثلاثةُ أرباع» — فتغييرُ
 *    هذا الرقم يُغيّرها، وإلّا كذبت. و`scripts/test-admin-hold-card.js` يُسقط البناءَ
 *    إن افترقا.
 */
export const HOLD_HOUR_STEP = 0.25;

/**
 * هل `x` مضاعفٌ **تامٌّ** للخطوة؟ (v17.26)
 * 🔴 بلا تسامح: كان `|q − round(q)| < 1e-9`، والقسمةُ على ربعٍ أو واحدٍ **تامّةٌ** لكلّ
 *    مضاعفٍ (قوّةُ اثنين: الضربُ في أربعة لا يُقرِّب) — قِيس على ٣٥٬٠٤١ ربعاً حتى
 *    ٨٧٦٠ فلم تشذّ قسمةٌ واحدة. فالتسامحُ لا يمتصّ خطأً، بل يُمرّر ما يقارب الخطوةَ
 *    («1.2500000001») ثمّ يُكتب غيرَ مقرَّب.
 * 🪤 وهي تامّةٌ لخطواتٍ هي قوى اثنين وحدها (ربع · نصف · واحد): «عُشرٌ» لا يُمثَّل
 *    عشرياً في الحاسوب، فلا تُمرَّر خطوتُه هنا.
 */
export const onHoldStep = (x: number, step: number): boolean => Number.isInteger(x / step);

/**
 * لماذا رُفض كسرٌ ليس ربعاً — **نصٌّ واحدٌ للبطاقتين** (v17.26)، يُكمل «… تُضبط» / «… is set».
 * ولا رقمَ مدّةٍ فيه: «خمسة» و«ثلاثين» رقمان **بعد الفاصلة** يشرحان الكتابةَ، لا مهلةٌ تُوعَد.
 */
export const holdStepReason = (isRTL: boolean): string => (isRTL
    ? 'بالساعة وأرباعها: الكسرُ ربعٌ أو نصفٌ أو ثلاثةُ أرباع. والدقائقُ لا تُكتب بعد الفاصلة — نصفُ الساعة يُكتب خمسةً بعدها لا ثلاثين.'
    : 'in hours and quarter hours: the fraction is a quarter, a half or three quarters. Minutes do not go after the decimal point — for half an hour, write five after it, not thirty.');

/**
 * نصُّ حقل المهلة ⇒ رقمٌ، أو `null` («اتبع افتراضي تاكي»)، أو `undefined` (غيرُ صالح).
 * 🔴 v17.25 — **لا يُحفظ غيرُ ما كتبه التاجر.** كان `parseFloat` بعد تحويل الأرقام
 *    وحدها: لوحةُ الجوّال العربيّة تكتب «١٫٥» بالفاصلة العربيّة `٫` فيقف عندها
 *    ⇒ **١** بصمتٍ وتقول البطاقةُ «حُفظت» (قِيس). ومثلُها «1,5» و«2-3» و«1.5.2».
 *    ⇒ الأرقامُ (الهنديّةُ والفارسيّة) والفاصلتان تُوحَّد، ثمّ **رقمٌ نظيفٌ أو رفض**.
 * 🪤 وفاصلةُ آلافٍ **ملتبسة**: «8,760» ثمانيةُ آلافٍ أم ٨٫٧٦؟ (وكانت تُقرأ ٨ —
 *    `parseFloat` يقف عند الفاصلة — و«1,000» واحداً.) فما يصحّ قراءتُه آلافاً
 *    يُرفض ويُطلب رقمٌ واضح، ولا يُخمَّن؛ و«0,250» و«12,25» لا تصحّان آلافاً
 *    فهما كسران. (وفاصلةُ الآلاف العربيّة «٬» مرفوضةٌ أصلاً: ليست من الفواصل.)
 * 🔴 v17.26 — **والفاصلةُ العربيّة «،» كسرٌ كذلك** (وتلتبس بالآلاف مثلَ «,»): رسالةُ
 *    الرفض تقول «الكسرُ بنقطةٍ أو فاصلة»، و«،» هي ما يكتبه زرُّ الفاصلة في لوحة
 *    المفاتيح العربيّة — فكانت الرسالةُ تأمر المديرَ بما فعله للتوّ (أمسكته المراجعة).
 */
export const parseHoldHours = (raw: string): number | null | undefined => {
    const t = (raw || '').trim()
        .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))   // ٠-٩
        .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06F0));  // ۰-۹
    if (!t) return null;
    if (/^[1-9]\d{0,2}[,\u060C]\d{3}$/.test(t)) return undefined;               // 8,760 · 8،760
    const d = t.replace(/[\u066B\u060C,]/g, '.');                               // ٫ ، ,
    return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(d) ? parseFloat(d) : undefined;
};

/**
 * مدّةٌ بالساعات تُصاغ **أياماً حين تستحقّ ذلك** (v16.23).
 *
 * 🔴 سببُها مقيس (سؤالُ ناصر ١٣ نوفمبر): مهلةُ مراجعة التوثيق إعدادٌ بالساعات
 *    (١–٧٢٠)، وأراد أن يجعلها عشرة أيام. فلو كتب ٢٤٠ لقال النصُّ للتاجر
 *    «نراجع الطلب خلال ٢٤٠ ساعة» — رقمٌ صحيحٌ وصياغةٌ لا يقولها بشر.
 * ⇒ مضاعفُ اليوم الكامل من يومين فأكثر يُصاغ أياماً، وما دونه يبقى ساعات.
 * 🪤 ولا يُمسّ `holdLabelGen`: مهلُ الحجز ساعاتٌ قليلةٌ (٢ · ٦) وتغييرُ
 *    صياغتها يمسّ نصوصاً قانونيّةً لا علاقة لها بهذا السؤال.
 * 🪤 و«٢٤ ساعة» تبقى ساعاتٍ عمداً: هي الوعدُ القائم اليوم، وتحويلُها إلى
 *    «يوم واحد» تغييرُ نصٍّ ظاهرٍ لم يطلبه أحد.
 */
export const hoursOrDaysGen = (n: number, isRTL: boolean): string => {
    const days = n / 24;
    if (n >= 48 && Number.isInteger(days)) {
        return isRTL ? arCount(days, DAYS, true) : enCount(days, 'day', 'days');
    }
    return holdLabelGen(n, isRTL);
};

// ── v15.42 — مهلةُ الختم بلا كود، بالدقائق ─────────────────────────────────
// 🪤 ولماذا دالّةٌ هنا لا نصٌّ في الشاشة: العربيّةُ تحتاج خمسَ صيغٍ للمعدود،
//    و«١٠ دقيقة» و«1 minutes» كلاهما خطأ — وهو نفسُ العيب الذي صُحّح في
//    الساعات مرّتين (v14.12 · v14.92). ومحرّكُه `arPlural` وحده.
const arMinutes = (n: number): string => arCount(n, MINUTES);
const arMinutesGen = (n: number): string => arCount(n, MINUTES, true);
const enMinutes = (n: number): string => enCount(n, 'minute', 'minutes');

/** «١٠ دقائق» / «10 minutes». */
export const minutesLabel = (n: number, isRTL: boolean): string =>
    isRTL ? arMinutes(n) : enMinutes(n);

/** «بعد ١٠ دقائق» / «after 10 minutes» — بعد حرف الجرّ. */
export const minutesLabelGen = (n: number, isRTL: boolean): string =>
    isRTL ? arMinutesGen(n) : enMinutes(n);

/**
 * ما بقي، كما يقوله بشرٌ بعد «بعد» (v17.57): دقائقُ دون الساعة، ثمّ ساعاتٌ ودقائق، ومن يومين بالأيّام والساعات.
 * كان يُقال بالدقائق وحدها، ومهلةُ شهرٍ تقول «44630 دقيقة». وتوأمُه `waitLabel` في `server/lib/holds.js`.
 */
export const waitLabelGen = (mins: number, isRTL: boolean): string => {
    if (mins < 60) return minutesLabelGen(mins, isRTL);
    if (mins >= 2880) return windowLabel(Math.ceil(mins / 60), isRTL, true);
    const rest = mins % 60;
    return windowLabel((mins - rest) / 60, isRTL, true) + (rest ? `${isRTL ? ' و' : ' and '}${minutesLabelGen(rest, isRTL)}` : '');
};

/**
 * مدّةٌ بالدقائق تُصاغ بأكبرِ وحدةٍ تنطبق تماماً (v16.60).
 *
 * 🔴 سببُها عيبٌ قائمٌ قِيس، لا ميزةٌ جديدة: مهلةُ «إعادة الحجز» تُخزَّن
 *    بالدقائق، ورسالةُ الرفض للمشتري كانت `arCount(n, MINUTES)` حرفياً —
 *    فمهلةُ أسبوعٍ (١٠٠٨٠) تقول له **«١٠٠٨٠ دقيقة»**، وثلاثةُ أيّام
 *    «٤٣٢٠ دقيقة». رقمٌ صحيحٌ وصياغةٌ لا يقولها بشر. وإضافةُ «شهر»
 *    (٤٣٢٠٠) كانت ستجعلها أفظع.
 * 🪤 ولا صيغَ جمعٍ جديدة عمداً: `WEEKS`/`MONTHS` كانت تستلزم نسخةً في
 *    `shared/arPlural.js` وثالثةً في `taki_ar_messages()` — ثلاثُ بيئاتٍ
 *    تنحرف. والأيّامُ تكفي: ٤٣٢٠٠ دقيقة = «٣٠ يوماً».
 * 🪤 والشرطُ `% == 0` لازم: ٩٠ دقيقة ليست «ساعة» — تبقى دقائق.
 */
export const minutesOrLongerGen = (n: number, isRTL: boolean): string => {
    if (Number.isInteger(n) && n >= 1440 && n % 1440 === 0) {
        const days = n / 1440;
        return isRTL ? arCount(days, DAYS, true) : enCount(days, 'day', 'days');
    }
    if (Number.isInteger(n) && n >= 60 && n % 60 === 0) {
        return holdLabelGen(n / 60, isRTL);
    }
    return minutesLabelGen(n, isRTL);
};

/**
 * حالةُ «الختم بلا كود» لطلبٍ (v15.44).
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر: الساعةُ تبدأ من **تأكيد التاجر** لا من لحظة الحجز.
 *
 * 🔴 ومعها فتحةٌ احتياطيّة، لأن «لا تأكيدَ ⇒ لا زرَّ أبداً» تُسقط المشتري في
 *    الهاوية — وقِيس على جدّة: **١٤٪ من الطلبات المكتملة لم تُؤكَّد قطّ**،
 *    وواحدٌ من الختمين الذاتيّين اللذين وقعا أصلاً كان على طلبٍ غير مؤكَّد.
 *    فالزرُّ يُفتح عند الأسبقِ المعقول: بعد المهلة من التأكيد، أو — إن لم
 *    يؤكّد — في آخر المهلة من عمر الحجز، ولا قبل المهلة من لحظة الحجز أبداً.
 * 🪤 والسببُ يُقال كما هو: المشتري ينتظر **شخصاً** لا **وقتاً**، ورسالةٌ
 *    واحدة لهما تكذب. ولذلك `acknowledged` في الحالة.
 * 🪤 ويطابق `taki_self_close_opens_at` على القاعدة حرفاً بحرف، وحارسُ البناء
 *    يقارن التنفيذين.
 */
export interface SelfCloseWaiting {
    kind: 'waiting';
    seconds: number;
    /** هل أكّد التاجرُ الاستلام؟ منه تُختار الجملة. */
    acknowledged: boolean;
    label: (isRTL: boolean) => string;
}
export type SelfCloseState = SelfCloseWaiting | null;

export interface SelfCloseInput {
    acknowledgedAt?: number | null;
    bookedAt?: number | null;
    expiryTime?: number | null;
    status?: string;
}

/** هل أكّد التاجر؟ (الصفُّ القديم المؤكَّد قبل v15.44 يُعدّ مؤكَّداً.) */
export const isAcknowledged = (b: SelfCloseInput): boolean =>
    b.acknowledgedAt != null || b.status === 'acknowledged';

/** أطولُ انتظارٍ لمن لم يؤكّد له المتجر، ولو بقي طلبُه محجوزاً شهراً. */
const UNCONFIRMED_WAIT_MS = 72 * HOUR_MS;

/**
 * لحظةُ فتح الزرّ بالمللي — توأمُ `taki_self_close_opens_at`، ولا تكون عدماً.
 * 🔴 والسقفُ (`expiry − دقيقة`) ليس تجميلاً: بدونه مهلةُ ١٥ دقيقة مع تأكيدٍ
 *    بعد ٦ تُنتج فتحةً عند +١٦ ومهلةً تنتهي عند +١٥ ⇒ **نافذةٌ خالية**.
 *    وقِيس أن ٩٫١٪ من التأكيدات تقع بعد خمس دقائق.
 */
export const selfCloseOpensAt = (b: SelfCloseInput, minutes: number): number => {
    const ms = minutes * 60000;
    const booked = Number(b.bookedAt ?? 0);
    const expiry = Number(b.expiryTime ?? 0);
    // 🔴 v15.46/47 — صفرٌ يعني «بلا مهلة»، واللحظةُ لا ترجع إلى الوراء:
    //    تأكيدٌ متأخّر كان يسحب زرّاً صار في يد المشتري.
    if (!(minutes > 0)) return booked;
    const ackAt = (b.acknowledgedAt != null && Number.isFinite(Number(b.acknowledgedAt)))
        ? Math.max(booked + ms, Number(b.acknowledgedAt) + ms)
        : b.status === 'acknowledged' ? booked + ms : Number.POSITIVE_INFINITY;
    const fallback = Math.max(booked + ms, Math.min((expiry > 0 ? expiry : Number.POSITIVE_INFINITY) - ms,
        booked > 0 ? booked + UNCONFIRMED_WAIT_MS : Number.POSITIVE_INFINITY));
    const raw = Math.min(ackAt, fallback);
    return expiry > 0 ? Math.min(raw, expiry - 60000) : raw;
};

export const selfCloseState = (
    b: SelfCloseInput, minutes: number, nowMs: number,
): SelfCloseState => {
    if (!Number.isFinite(minutes) || minutes <= 0) return null;
    const left = Math.round((selfCloseOpensAt(b, minutes) - nowMs) / 1000);
    if (!(left > 0)) return null;
    const mins = Math.max(1, Math.ceil(left / 60));
    return {
        kind: 'waiting',
        seconds: left,
        acknowledged: isAcknowledged(b),
        label: (isRTL: boolean) => waitLabelGen(mins, isRTL),
    };
};
