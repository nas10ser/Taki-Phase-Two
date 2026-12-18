/**
 * dealWindow.ts — نوافذُ إتاحةٍ يوميّةٌ متكرّرة للعرض (v16.83)
 * ═══════════════════════════════════════════════════════════════════════════
 * طلبُ ناصر: «خيار تكرار يوميا في ساعات محدده … من ٩ صباحا للساعه ٢ مساء …
 * وبعدها فتره ثانيه من الساعه ٧ مساء الى ١٢ صباحا — فترتين او فتره واحده».
 *
 * 🟢 صفرُ مُقيِّمٍ جديد: الشكلُ **نفسُ** `users.working_hours`، فيُقيَّم بـ
 *    `getShopStatus` في الواجهة وبـ`store_is_open` في القاعدة — وكلتاهما
 *    قائمةٌ ومتطابقةٌ ١:١ منذ v11.77. ونسخةٌ ثالثةٌ من منطقِ وقتٍ = انحرافٌ
 *    مؤكّد.
 *
 * 🔴 ومنتصفُ الليل يُكتب `24:00` لا `00:00` — مقيسٌ على الدالّة الحيّة:
 *    `["19:00","00:00"]` الساعةَ ٩ مساءً ⇒ open=false (لا تفتح أبداً)،
 *    و`["19:00","24:00"]` ⇒ open=true. والقاعدةُ ترفض الأولى الآن.
 */
import { WorkingHours, Shift, getShopStatus, fmtClock, fmtDuration } from './workingHours';

export type DailyWindows = WorkingHours;
export const MAX_WINDOWS = 2;          // «فترتين او فتره واحده» — طلبُه حرفياً
export const MIDNIGHT = '24:00';

/**
 * أيُّ أنظمةِ الانتهاء تقبل التكرارَ اليوميّ؟ «بالأيام» و«بالتاريخ» وحدهما (v17.24).
 *
 * أمرُ ناصر (١٧ ديسمبر ٢٠٢٦): «اذا حدد بالكمية ووضع تكرار يومي كم يوم راح يتكرر
 * والى متى … الغها من الكمية واجعلها بالايام والتاريخ فقط». والجوابُ مقيس: عرضُ
 * «بالكمية» عمرُه سنةٌ لا يراها التاجر (`calcExpiryMinutes` ⇒ ٥٢٥٦٠٠ دقيقة)
 * وتُعاد من أوّلها مع كلّ حفظ — فتكرارُه بلا نهايةٍ معلومة. و«بالساعات» يموت
 * قبل أن تتكرّر فترتُه (v16.85). أمّا الأيّامُ والتاريخ فنهايتُهما يكتبها التاجر.
 * 🪤 قائمةُ سماحٍ لا منع: نوعٌ يُضاف يوماً ما يبقى خارجها حتى يُقرَّر له. وهي
 *    نفسُها في حارس القاعدة (`tr_guard_deal_daily_windows` · هجرة v17.24).
 */
export const windowsAllowed = (expiryType?: string | null): boolean =>
    expiryType === 'duration' || expiryType === 'date';

/** هل مضبوطةٌ ومُفعَّلة؟ (NULL أو مطفأة ⇒ العرضُ متاحٌ طولَ مدّته) */
export const hasWindows = (dw: any): dw is DailyWindows =>
    !!dw && typeof dw === 'object' && dw.enabled === true
    && !!dw.days && typeof dw.days === 'object'
    && Object.values(dw.days as Record<string, Shift[]>).some(s => Array.isArray(s) && s.length > 0);

/** الفتراتُ كما تُعرض للتاجر: مأخوذةٌ من أوّل يومٍ فيه فترات (التكرارُ يوميّ). */
export const windowsOf = (dw: any): Shift[] => {
    if (!hasWindows(dw)) return [];
    for (let d = 0; d < 7; d++) {
        const s = (dw.days as Record<string, Shift[]>)[String(d)];
        if (Array.isArray(s) && s.length) return s;
    }
    return [];
};

/** يبني الشكلَ المحفوظ: نفسُ الفترات على الأيّام السبعة («تكرار يوميّ»). */
export const buildDailyWindows = (shifts: Shift[]): DailyWindows | null => {
    const clean = shifts.filter(s => Array.isArray(s) && s[0] && s[1]).slice(0, MAX_WINDOWS);
    if (!clean.length) return null;
    const days: Record<string, Shift[]> = {};
    for (let d = 0; d < 7; d++) days[String(d)] = clean.map(s => [s[0], s[1]] as Shift);
    return { enabled: true, days };
};

const toMin = (hhmm: string): number => {
    const [h, m] = String(hhmm).split(':');
    return (parseInt(h, 10) || 0) * 60 + (parseInt(m, 10) || 0);
};

/**
 * نفسُ قواعدِ رفضِ القاعدة حرفاً بحرف — فلا يرى التاجرُ حقلاً أخضرَ ثمّ يُرفض
 * حفظُه برسالةٍ لا يفهم سببها. تُعيد نصَّ الخطأ أو `null`.
 */
export const windowsError = (shifts: Shift[], isRTL = true): string | null => {
    const clean = shifts.filter(s => s && s[0] && s[1]);
    if (!clean.length) return isRTL ? 'حدِّد فترةً واحدة على الأقل.' : 'Set at least one window.';
    if (clean.length > MAX_WINDOWS) return isRTL ? 'فترتان كحدٍّ أقصى.' : 'Two windows at most.';
    let prev: number | null = null;
    for (const s of clean) {
        const okFmt = (v: string, allowMidnight: boolean) =>
            /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v) || (allowMidnight && v === MIDNIGHT);
        if (!okFmt(s[0], false) || !okFmt(s[1], true)) {
            return isRTL ? 'صيغةُ الوقت يجب أن تكون ساعة:دقيقة.' : 'Time must be HH:MM.';
        }
        const o = toMin(s[0]), c = toMin(s[1]);
        if (c <= o) {
            return isRTL
                ? 'وقتُ النهاية يجب أن يكون بعد البداية — ومنتصفُ الليل يُختار ١٢:٠٠ ص.'
                : 'End must be after start — pick 12:00 AM for midnight.';
        }
        if (prev !== null && o < prev) {
            return isRTL ? 'الفترةُ الثانية تبدأ بعد انتهاء الأولى.' : 'The second window starts after the first ends.';
        }
        prev = c;
    }
    return null;
};

/** «١٢:٠٠ ص» لمنتصف الليل — `fmtClock('24:00')` وحدها تقول «١٢:٠٠ م». */
export const fmtWindowClock = (hhmm: string, isRTL = true): string =>
    hhmm === MIDNIGHT ? (isRTL ? '12:00 ص' : '12:00 AM') : fmtClock(hhmm, isRTL);

/** «٩:٠٠ ص – ٢:٠٠ م · ٧:٠٠ م – ١٢:٠٠ ص» — للبطاقة وصفحة العرض. */
export const windowsLabel = (dw: any, isRTL = true): string =>
    windowsOf(dw).map(s => `${fmtWindowClock(s[0], isRTL)} – ${fmtWindowClock(s[1], isRTL)}`)
                 .join(isRTL ? ' · ' : ' · ');

export interface DealWindowState {
    gated: boolean;      // للعرضِ نوافذُ مُفعَّلة
    open: boolean;       // متاحٌ للحجز الآن
    label: string;       // الفتراتُ نصّاً
    note: string;        // سطرُ الحالة للمشتري
}

/** الحالةُ الكاملة — تُقرأ في البطاقة وصفحة العرض وزرِّ الحجز. */
export const dealWindowState = (dw: any, isRTL = true, now: Date = new Date()): DealWindowState => {
    if (!hasWindows(dw)) return { gated: false, open: true, label: '', note: '' };
    const st = getShopStatus(dw, now);
    const label = windowsLabel(dw, isRTL);
    if (st.open) {
        const left = st.closesInMin;
        return {
            gated: true, open: true, label,
            note: isRTL
                ? (left != null ? `متاح الآن · ينتهي بعد ${fmtDuration(left, true)}` : 'متاح الآن')
                : (left != null ? `Available now · ends in ${fmtDuration(left, false)}` : 'Available now'),
        };
    }
    const soon = st.opensInMin;
    return {
        gated: true, open: false, label,
        note: isRTL
            ? (soon != null ? `يُتاح بعد ${fmtDuration(soon, true)} · ${label}` : `متاح في أوقات محدّدة · ${label}`)
            : (soon != null ? `Available in ${fmtDuration(soon, false)} · ${label}` : `Available at set times · ${label}`),
    };
};
