/**
 * storeHours.js — ساعاتُ عمل المتجر: حسابٌ **واحد** للموقع والتطبيق والبوتين (v17.44)
 * ═══════════════════════════════════════════════════════════════════════════
 * المحفوظُ في `users.working_hours`:
 *   { enabled: true, days: { "0": [["07:00","22:00"]], … "6": [] } }        0 = الأحد
 *
 * والفترةُ داخل يومها دائماً، ومنتصفُ الليل آخرَ اليوم يُكتب `23:59`:
 *   • على مدار الساعة = [["00:00","23:59"]]
 *   • ٤ م – ٢ ص       = [["16:00","23:59"]] وفي اليوم التالي [["00:00","02:00"], …]
 * فلا القاعدةُ ولا النسخُ الأقدم من التطبيق تحتاج أن تعرف «بعد منتصف الليل»: كلُّ يومٍ
 * يُقرأ وحده. وضمُّ الليلة إلى يومها الذي بدأت فيه للعرض والتحرير وحدهما
 * (`viewOf` يقرأ · `foldView` يكتب).
 *
 * 🪤 و`hoursStatus` مرآةُ `public.store_is_open` (هجرة v17.42) حرفاً بحرف: ما يتغيّر هنا
 *    يتغيّر هناك معه. و`scripts/test-store-hours.js` يُجيب عن حالاتِ الهجرة نفسِها.
 * 🪤 ولا تُكتب `24:00` في الساعات: تُقرأ هنا وفي القاعدة، لكنّ التطبيقَ المثبَّت (قبل v17.44)
 *    يعرضها «12:00 م» — فيقرأ المشتري أن المحلّ يُغلق ظهراً. (ونوافذُ العروض تكتبها `MIDNIGHT`.)
 * 🔴 وساعاتٌ لا تُقرأ لا تُغلق متجراً: حالُه كمن لم يضبط ساعاته.
 */

const { toLatinDigits } = require('./phone');

const DAY = 1440;                          // دقائقُ اليوم
const MIDNIGHT = '24:00';                  // آخرُ اليوم في نوافذ العروض
const END_OF_DAY = '23:59';                // وآخرُه في ساعات المتجر
const MAX_PERIODS = 2;                     // في اليوم الواحد: صباحيّةٌ ومسائيّة
const TIME = /^[0-9]{1,2}:[0-5][0-9]$/;
const RIYADH_MS = 3 * 60 * 60 * 1000;      // ‎+03:00 طوالَ السنة: لا توقيتَ صيفيّاً في السعوديّة

/**
 * دقائقُ اليوم لوقتٍ مكتوب، أو `null` لما لا يُقرأ.
 * @param {unknown} hhmm
 * @returns {number | null}
 */
function timeToMin(hhmm) {
    if (typeof hhmm !== 'string' || !TIME.test(hhmm)) return null;
    const [h, m] = hhmm.split(':');
    return Number(h) * 60 + Number(m);
}

const two = (n) => String(n).padStart(2, '0');

/**
 * @param {number} min
 * @returns {string}
 */
const minToTime = (min) => `${two(Math.floor(min / 60))}:${two(min % 60)}`;

/**
 * اليومُ (٠ = الأحد) ودقيقتُه بتوقيت الرياض، أيّاً كان توقيتُ الجهاز.
 * @param {Date} [now]
 * @returns {{ dow: number, min: number }}
 */
function riyadhNow(now) {
    const t = new Date((now || new Date()).getTime() + RIYADH_MS);
    return { dow: t.getUTCDay(), min: t.getUTCHours() * 60 + t.getUTCMinutes() };
}

/** فترةٌ محفوظة ⇐ [من، إلى) بالدقائق، أو `null` لما لا يُقرأ. */
function spanOf(shift) {
    if (!Array.isArray(shift)) return null;
    const from = timeToMin(shift[0]);
    const end = timeToMin(shift[1]);
    if (from === null || end === null) return null;
    const to = end === DAY - 1 ? DAY : end;
    return from < to && to <= DAY ? [from, to] : null;
}

const byStart = (a, b) => a[0] - b[0];

/** المتداخلُ والمتلاصقُ فترةٌ واحدة. */
function merge(spans) {
    const out = [];
    for (const [from, to] of spans.slice().sort(byStart)) {
        const last = out[out.length - 1];
        if (last && from <= last[1]) last[1] = Math.max(last[1], to);
        else out.push([from, to]);
    }
    return out;
}

/** فتراتُ الأيّام السبعة بالدقائق مرتّبةً، أو `null` إن كان فيها ما لا يُقرأ. */
function readDays(days) {
    if (!days || typeof days !== 'object' || Array.isArray(days)) return null;
    const week = [];
    for (let d = 0; d < 7; d++) {
        const day = days[d];
        if (day === undefined || day === null) { week.push([]); continue; }        // يومٌ لم يُكتب = مغلق
        if (!Array.isArray(day)) return null;
        const spans = day.map(spanOf);
        if (spans.includes(null)) return null;
        week.push(spans.sort(byStart));
    }
    return week;
}

/** متجرٌ فعّل ساعاتِه وهي تُقرأ — وإلّا `null`: متاحٌ في كلّ وقت. */
const weekOf = (wh) => (wh && typeof wh === 'object' && wh.enabled === true ? readDays(wh.days) : null);

/**
 * هل ضبط المتجرُ ساعاتٍ تُقرأ؟
 * @param {unknown} wh
 * @returns {boolean}
 */
const hasHours = (wh) => weekOf(wh) !== null;

/**
 * مفتوحٌ أم مغلق في لحظةٍ معلومة. و`closesInMin` لا يُقال عمّن لا يُغلق أبداً.
 * @param {unknown} wh
 * @param {{ dow: number, min: number }} at
 * @returns {{ configured: boolean, open: boolean, closesInMin?: number, opensInMin?: number }}
 */
function hoursStatus(wh, at) {
    const week = weekOf(wh);
    if (!week) return { configured: false, open: true };
    const spans = [];
    for (let off = 0; off <= 7; off++) {
        for (const [from, to] of week[(at.dow + off) % 7]) spans.push([off * DAY + from, off * DAY + to]);
    }
    for (const [from, to] of merge(spans)) {
        if (to <= at.min) continue;
        if (from > at.min) return { configured: true, open: false, opensInMin: from - at.min };
        // سبعةُ أيّامٍ متّصلة = لا يغلق
        return to - at.min < 7 * DAY
            ? { configured: true, open: true, closesInMin: to - at.min }
            : { configured: true, open: true };
    }
    return { configured: true, open: false };
}

/**
 * محلٌّ مفتوحٌ يوشك أن يُغلق: أيفتح ثانيةً ويبقى بعد فتحه ساعةٌ من مهلة الطلب؟ من كان كذلك لا يُستعجل إلى الإغلاق.
 * 🪤 قاعدةُ `notify_shops_closing_soon` نفسُها (هجرة v17.57): ما يتغيّر هنا يتغيّر هناك.
 * @param {unknown} wh
 * @param {{ dow: number, min: number }} at
 * @param {number} leftMin ما بقي من المهلة بالدقائق
 * @returns {boolean}
 */
function opensAgainWithin(wh, at, leftMin) {
    const now = hoursStatus(wh, at);
    if (!now.open || now.closesInMin === undefined) return now.open;
    const gap = now.closesInMin + 1, min = at.min + gap;
    const next = hoursStatus(wh, { dow: (at.dow + Math.floor(min / DAY)) % 7, min: min % DAY });
    return next.open || (next.opensInMin !== undefined && gap + next.opensInMin + 60 < leftMin);
}

/** يومٌ مفتوحٌ من أوّله إلى آخره — ولو كُتب فترتين متلاصقتين: فجرُه من ليلة أمس، وبقيّتُه منه. */
const isWhole = (spans) => merge(spans).some((s) => s[0] === 0 && s[1] === DAY);

/** لكلّ يومٍ: دقيقةُ انتهاء ليلتِه في اليوم الذي يليه، أو صفرٌ لمن لا تمتدّ ليلتُه. */
const nightEnds = (week) => week.map((spans, d) => {
    const last = spans[spans.length - 1];
    const dawn = week[(d + 1) % 7][0];
    return last && dawn && !isWhole(spans)
        && last[1] === DAY && dawn[0] === 0 && dawn[1] < last[0] ? dawn[1] : 0;
});

/** أسبوعٌ مقروء ⇐ أيّامُه كما يراها صاحبُها، والليلةُ في يومها الذي بدأت فيه. */
function toView(week) {
    const nights = nightEnds(week);
    return week.map((spans, d) => {
        if (isWhole(spans)) return { mode: 'all', periods: [] };
        const own = nights[(d + 6) % 7] ? spans.slice(1) : spans;                  // فجرُه من ليلة أمس
        return {
            mode: own.length ? 'hours' : 'closed',
            periods: own.map(([from, to], i) => ({
                from: minToTime(from),
                to: minToTime((i === own.length - 1 && nights[d]) || to % DAY),
            })),
        };
    });
}

/** وقتٌ محفوظ كما تعرضه خانةُ الوقت: منتصفُ الليل `00:00`، وما لا يُقرأ خانةٌ فارغة. */
const inBox = (hhmm) => {
    const min = timeToMin(hhmm);
    return min === null || min > DAY ? '' : minToTime(min % DAY);
};

/**
 * ما في الأيّام السبعة كما يُحرَّر. ونهايةٌ `00:00` منتصفُ الليل، ونهايةٌ قبل بدايتها في
 * اليوم التالي. وما لا يُقرأ من محفوظٍ قديم يظهر خانةً فارغة ليكملها صاحبُها.
 * @param {unknown} days
 * @returns {Array<{ mode: 'closed' | 'hours' | 'all', periods: Array<{ from: string, to: string }> }>}
 */
function viewOf(days) {
    const week = readDays(days);
    if (week) return toView(week);
    const at = days && typeof days === 'object' && !Array.isArray(days) ? days : {};
    return [0, 1, 2, 3, 4, 5, 6].map((d) => {
        const periods = (Array.isArray(at[d]) ? at[d] : []).filter(Array.isArray)
            .map((s) => ({ from: inBox(s[0]), to: inBox(s[1]) }));
        return { mode: periods.length ? 'hours' : 'closed', periods };
    });
}

/**
 * الأسبوعُ كما يُعرض للناس، و`today` اليومُ الذي يعيشه المتجر: الواحدةُ فجراً من ليلةٍ
 * بدأت أمس هي من أمس — إلّا في يومٍ مفتوحٍ كلِّه، فهو يومُها. أو `null` لمن لم يضبط ساعاته.
 * @param {unknown} wh
 * @param {{ dow: number, min: number }} at
 * @returns {{ days: ReturnType<typeof viewOf>, today: number } | null}
 */
function weekView(wh, at) {
    const week = weekOf(wh);
    if (!week) return null;
    const yesterday = (at.dow + 6) % 7;
    const lastNight = at.min < nightEnds(week)[yesterday] && !isWhole(week[at.dow]);
    return { days: toView(week), today: lastNight ? yesterday : at.dow };
}

/**
 * ما حرّره التاجر ⇐ الأيّامُ كما تُحفظ، أو أوّلُ ما يمنع حفظَها ويومُه:
 *   `empty`   وقتٌ لم يُكتب
 *   `same`    بدايةُ الفترة نهايتُها
 *   `order`   فترةٌ — ليست الأخيرة — نهايتُها قبل بدايتها
 *   `overlap` فترةٌ تبدأ قبل نهاية التي قبلها
 *   `night`   ليلةٌ تمتدّ إلى ما بعد فتح اليوم التالي
 * @param {Array<{ mode: string, periods: Array<{ from: string, to: string }> }>} view
 * @returns {{ days: Record<string, Array<[string, string]>> } | { error: 'empty' | 'same' | 'order' | 'overlap' | 'night', day: number }}
 */
function foldView(view) {
    const week = [[], [], [], [], [], [], []];
    const nights = [0, 0, 0, 0, 0, 0, 0];
    for (let day = 0; day < 7; day++) {
        const { mode, periods } = view[day];
        if (mode === 'all') { week[day].push([0, DAY]); continue; }
        if (mode !== 'hours') continue;
        for (let i = 0; i < periods.length; i++) {
            const from = timeToMin(periods[i].from);
            const written = timeToMin(periods[i].to);
            if (from === null || written === null || from >= DAY) return { error: 'empty', day };
            const to = written === 0 ? DAY : written;
            if (to === from) return { error: 'same', day };
            if (i > 0 && from < week[day][i - 1][1]) return { error: 'overlap', day };
            if (to > from) { week[day].push([from, to]); continue; }
            if (i < periods.length - 1) return { error: 'order', day };
            week[day].push([from, DAY]);
            nights[day] = to;
        }
    }
    for (let day = 0; day < 7; day++) {
        const next = week[(day + 1) % 7];
        if (!nights[day]) continue;
        const dawn = [0, nights[day]];
        // غدٌ مفتوحٌ كلُّه: تُكتب نهايةُ الليلة فيه فاصلةً بين فترتين متلاصقتين، وإلّا ضاعت.
        if (isWhole(next)) next.splice(0, next.length, dawn, [nights[day], DAY]);
        else if (next.length && next[0][0] < nights[day]) return { error: 'night', day };
        else next.unshift(dawn);
    }
    const written = (min) => (min === DAY ? END_OF_DAY : minToTime(min));
    const days = {};
    week.forEach((spans, d) => { days[d] = spans.map(([from, to]) => [minToTime(from), written(to)]); });
    return { days };
}

const ALL_DAY = /^(?:(?:مفتوح|open)\s+)?(?:24\s*\/\s*7|24\s*(?:ساع[ةه]|hours?|hrs?|h)|على مدار الساع[ةه])$/i;
/** ما يُكتب بين الأوقات ولا يغيّر معناها: فواصلُ وحروفُ وصل. */
const BETWEEN = /[\s\-–—ـ,،.;؛&+/|()\u200e\u200f]+|[إا]ل[ىي]|حت[ىي]|الساع[ةه]|من|ثم|و|from|until|till|to|then|and/gi;

/**
 * ساعاتُ يومٍ مكتوبةٌ في محادثة: «09:00 22:00» · «08:30-12:30, 16:00-02:00» · «24 ساعة».
 * 🔴 وما لا يُفهم لا يُهمَل: «9:00 م» ليست 09:00، و«الجمعة 16:00 23:00» ليست لكلّ الأيّام.
 * @param {unknown} text
 * @returns {{ mode: 'hours' | 'all', periods: Array<{ from: string, to: string }> } | { error: 'format' }}
 */
function parseDayText(text) {
    const s = toLatinDigits(text).trim();
    if (ALL_DAY.test(s)) return { mode: 'all', periods: [] };
    if (s.replace(/\d+:\d+/g, ' ').replace(BETWEEN, '')) return { error: 'format' };
    const times = s.match(/\d+:\d+/g) || [];
    const mins = times.map(timeToMin);
    if (times.length !== 2 && times.length !== 2 * MAX_PERIODS) return { error: 'format' };
    if (mins.some((m, i) => m === null || m > (i % 2 ? DAY : DAY - 1))) return { error: 'format' };
    const periods = [];
    for (let i = 0; i < mins.length; i += 2) periods.push({ from: minToTime(mins[i]), to: minToTime(mins[i + 1] % DAY) });
    return { mode: 'hours', periods };
}

module.exports = {
    DAY, MIDNIGHT, MAX_PERIODS, timeToMin, minToTime, riyadhNow, hasHours, hoursStatus, opensAgainWithin, viewOf, weekView, foldView, parseDayText,
};
