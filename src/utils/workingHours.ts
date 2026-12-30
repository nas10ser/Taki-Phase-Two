/**
 * workingHours.ts — ساعاتُ عمل المتجر كما يقرؤها الناس (v11.77 · v17.44)
 *
 * الحسابُ كلُّه في `shared/storeHours.js` — واحدٌ للموقع والتطبيق والبوتين، ومرآةُ `store_is_open`
 * في القاعدة. وهذا الملفُّ يصوغه كلاماً بلغتي الواجهة، ولا يحسب وقتاً.
 */
import { arCount, HOURS, MINUTES } from './arPlural';
import { DAY, hoursStatus, opensAgainWithin, riyadhNow, timeToMin, viewOf, weekView } from '../../shared/storeHours';

export type Shift = [string, string];
export interface WorkingHours {
    enabled: boolean;
    days: Record<string, Shift[]>;
}
/** `configured: false` = بلا ساعات: مفتوحٌ دائماً. و`closesInMin` غائبٌ عمّن لا يُغلق. */
export type ShopStatus = ReturnType<typeof hoursStatus>;
/** يومٌ كما يعيشه المتجر: ليلتُه الممتدّة إلى ما بعد منتصف الليل فيه، لا في اليوم التالي. */
export type DayView = ReturnType<typeof viewOf>[number];

// «يغلق قريباً» = خلال هذا العدد من الدقائق (ساعة). يُحذّر المشتري عند الحجز. v11.77
export const CLOSING_SOON_MIN = 60;
export const DAY_NAMES_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const DAY_NAMES_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** مفتوحٌ أم مغلقٌ الآن بتوقيت الرياض. */
export const getShopStatus = (wh: unknown, now = new Date()): ShopStatus => hoursStatus(wh, riyadhNow(now));

/** v17.57 — «يغلق قريباً، استلم قبله»: لمن تنتهي مهلةُ طلبه (`until`) قبل أن يفتح المحلُّ ثانيةً، لا لمن يبقى طلبُه أيّاماً. */
export const closesOnPickup = (wh: unknown, until: number, now = new Date()): boolean => {
    const at = riyadhNow(now), s = hoursStatus(wh, at);
    return s.configured && s.open && (s.closesInMin ?? Infinity) <= CLOSING_SOON_MIN && !opensAgainWithin(wh, at, (until - now.getTime()) / 60000);
};

/** «7:00 ص» — ومنتصفُ الليل «12:00 ص» كُتب `00:00` أو `24:00`. */
export function fmtClock(hhmm: string, isRTL = true): string {
    const min = (timeToMin(hhmm) ?? 0) % DAY;
    const h = Math.floor(min / 60);
    const suffix = isRTL ? (h < 12 ? 'ص' : 'م') : (h < 12 ? 'AM' : 'PM');
    return `${h % 12 || 12}:${String(min % 60).padStart(2, '0')} ${suffix}`;
}

/** "ساعة واحدة و20 دقيقة" / "40 دقيقة" / "1h 20m" — والصيغُ من `arPlural`، مجرورةً: كلُّ من يناديها يقول «بعد …». */
export function fmtDuration(min: number, isRTL = true): string {
    const h = Math.floor(min / 60); const m = min % 60;
    if (isRTL) {
        if (h <= 0) return arCount(m, MINUTES, true);
        if (m === 0) return arCount(h, HOURS, true);
        return `${arCount(h, HOURS, true)} و${arCount(m, MINUTES, true)}`;
    }
    if (h <= 0) return `${m}m`;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** «مغلق» · «على مدار الساعة» · «7:00 ص – 10:00 م» · «8:30 ص – 12:30 م،  4:00 م – 2:00 ص». */
function dayLabel(day: DayView, isRTL: boolean): string {
    if (day.mode === 'closed') return isRTL ? 'مغلق' : 'Closed';
    if (day.mode === 'all') return isRTL ? 'على مدار الساعة' : 'Open 24 hours';
    return day.periods.map(p => `${fmtClock(p.from, isRTL)} – ${fmtClock(p.to, isRTL)}`).join(isRTL ? '،  ' : ',  ');
}

/** ساعاتُ اليوم الذي يعيشه المتجر — والواحدةُ فجراً من ليلة أمس هي من أمس. */
export function todayHoursLabel(wh: unknown, isRTL = true, now?: Date): string {
    const week = weekView(wh, riyadhNow(now));
    return week ? dayLabel(week.days[week.today], isRTL) : '';
}

/** الأسبوعُ كاملاً (الأحد→السبت) واليومُ مُعلَّم. */
export function weekHoursLines(wh: unknown, isRTL = true, now?: Date): Array<{ day: string; label: string; today: boolean }> {
    const week = weekView(wh, riyadhNow(now));
    if (!week) return [];
    const names = isRTL ? DAY_NAMES_AR : DAY_NAMES_EN;
    return week.days.map((day, i) => ({ day: names[i], label: dayLabel(day, isRTL), today: i === week.today }));
}

/** الشارةُ القصيرة ولونُها: «مفتوح الآن» · «يغلق بعد 40 دقيقة» · «مغلق · يفتح بعد ساعتين» · «مفتوح على مدار الساعة». */
export function statusPill(wh: unknown, isRTL = true, now?: Date): { tone: 'open' | 'soon' | 'closed' | 'none'; text: string } {
    const { configured, open, closesInMin, opensInMin } = getShopStatus(wh, now);
    if (!configured) return { tone: 'none', text: '' };
    if (open) {
        if (closesInMin == null) return { tone: 'open', text: isRTL ? 'مفتوح على مدار الساعة' : 'Open 24 hours' };
        if (closesInMin <= CLOSING_SOON_MIN) return { tone: 'soon', text: isRTL ? `يغلق بعد ${fmtDuration(closesInMin, true)}` : `Closes in ${fmtDuration(closesInMin, false)}` };
        return { tone: 'open', text: isRTL ? 'مفتوح الآن' : 'Open now' };
    }
    if (opensInMin != null) return { tone: 'closed', text: isRTL ? `مغلق · يفتح بعد ${fmtDuration(opensInMin, true)}` : `Closed · opens in ${fmtDuration(opensInMin, false)}` };
    return { tone: 'closed', text: isRTL ? 'مغلق' : 'Closed' };
}
