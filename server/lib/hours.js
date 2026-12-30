/**
 * lib/hours.js — ساعات عمل المحل في البوتين: التنسيق، وقراءةُ ما يكتبه التاجر. v11.77
 * حالةُ الفتح تأتي محسوبةً من القاعدة (store_is_open / open_status)، وحسابُ الأيّام والليالي
 * في `shared/storeHours.js` — نفسُه في الموقع (v17.44).
 * كل النصوص بلا رموز MarkdownV2 محجوزة (تُهرَّب عند الإدراج عبر md()).
 */
const { tr, lang } = require('./i18n');   // request-scoped translation (ar/en) — v11.85
const { arCount } = require('../../shared/arPlural');
const { DAY, foldView, hasHours, opensAgainWithin, parseDayText, riyadhNow, timeToMin, viewOf, weekView } = require('../../shared/storeHours');
const CLOSING_SOON_MIN = 60;   // «يغلق قريباً» = خلال ساعة

/** v17.57 — «استلم قبل الإغلاق» لمن تنتهي مهلتُه قبل أن يفتح المتجرُ ثانيةً وحده: توأمُ `closesOnPickup` في الموقع. */
const closesOnPickup = (wh, os, hold, now = Date.now()) => !!(os && os.configured && os.open) && os.closes_in_min != null && os.closes_in_min <= CLOSING_SOON_MIN
    && !opensAgainWithin(wh, riyadhNow(new Date(now)), ((hold.until || now + hold.pickup * 3600000) - now) / 60000);

/**
 * مدّة بشرية: «ساعتين و٢٠ دقيقة» · «٤٠ دقيقة» · «11 ساعة».
 *
 * 🔴 v14.93 — كانت العربية تُبنى من سلاسل i18n، وفيها عيبان يراهما المستخدم:
 *    `hrs_hours_many` = «{0} ساعات» لكل h ≥ ٣ ⇒ «يغلق بعد 24 ساعات»،
 *    و`hrs_h_and_m` = «{0} و{1} دقيقة» لكل m ⇒ «و3 دقيقة».
 *    جمعُ القلّة لا يتجاوز العشرة، وما دونها لا يُفرد. العربية تُصاغ الآن من
 *    `shared/arPlural.js` — نفس قاعدة الموقع والقاعدة، ويحرسها `npm test`.
 *    والإنجليزية بسيطة فتُبنى هنا مباشرةً بلا سلاسل تُوهم أنها مترجَمة.
 */
function fmtMins(min) {
    if (min == null) return '';
    const h = Math.floor(min / 60), m = min % 60;
    if (lang() === 'en') {
        const hh = h === 1 ? '1 hr' : `${h} hrs`;
        if (h <= 0) return `${m} min`;
        return m ? `${hh} ${m} min` : hh;
    }
    if (h <= 0) return arCount(m, 'minutes', true);
    const hh = arCount(h, 'hours', true);
    return m ? `${hh} و${arCount(m, 'minutes', true)}` : hh;
}
// ساعة 12 بصيغة "7:00 ص" — ومنتصفُ الليل «12:00 ص» كُتب `00:00` أو `24:00`.
function fmtClock(hhmm) {
    const min = (timeToMin(hhmm) ?? 0) % DAY;
    const h = Math.floor(min / 60);
    return `${h % 12 || 12}:${String(min % 60).padStart(2, '0')} ${tr(h < 12 ? 'clock_am' : 'clock_pm')}`;
}
// يومٌ كاملاً: "مغلق" · "على مدار الساعة" · "7:00 ص – 10:00 م" · "8:30 ص – 12:30 م، 4:00 م – 2:00 ص".
function dayText({ mode, periods }) {
    if (mode !== 'hours') return tr(mode === 'all' ? 'day_all' : 'day_closed');
    return periods.map(p => `${fmtClock(p.from)} – ${fmtClock(p.to)}`).join(tr('cm_sep'));
}
// سطر الحالة المختصر للعرض: "🟢 مفتوح الآن" / "🟠 يغلق بعد ٤٠ دقيقة" / "🔴 مغلق · يفتح بعد ساعتين" / "🟢 متاح على مدار الساعة".
function statusText(os) {
    if (!os || !os.configured) return '';
    if (os.open) {
        const c = os.closes_in_min;
        if (c == null) return tr('hrs_always_open');           // v17.44 — القاعدةُ لا تقول موعداً لمن لا يُغلق
        return c <= CLOSING_SOON_MIN ? tr('hrs_closing_in', fmtMins(c)) : tr('hrs_open_now');
    }
    return os.opens_in_min != null ? tr('hrs_closed_opens', fmtMins(os.opens_in_min)) : tr('hrs_closed_now');
}
// سطر «اليوم: …» — والواحدةُ فجراً من ليلةٍ بدأت أمس هي من أمس (v17.44).
function todayLine(wh) {
    const week = weekView(wh, riyadhNow());
    return week ? tr('hrs_today', dayText(week.days[week.today])) : '';
}
// أسطر الأسبوع كاملاً (الأحد→السبت) مع تمييز اليوم.
function weekLines(wh) {
    const week = weekView(wh, riyadhNow());
    return week ? week.days.map((day, d) => `${tr('day_' + d)}${d === week.today ? tr('hrs_today_tag') : ''}: ${dayText(day)}`) : [];
}

/**
 * v17.44 — ما كتبه التاجر («09:00 22:00» · «16:00 02:00» · «24 ساعة») ليومٍ واحد أو لكلّ الأيّام:
 *   ⇐ `{ hours, note }` ما يُحفظ، وتنبيهُ من يُغلق بعد منتصف الليل · أو `{ error }` جملةً تقول ما يُصحَّح.
 * والأيّامُ تُقرأ وتُكتب بلياليها: إغلاقُ الإثنين لا يقطع ليلةَ الأحد التي تمتدّ إليه.
 * 🔴 ومتجرٌ بلا ساعاتٍ مفتوحٌ كلَّ يوم: فضبطُ يومٍ واحدٍ فيه لا يُغلق الستّةَ الأخرى (كان يفعل).
 *    ومن أوقف ساعاتِه وله جدولٌ محفوظ يعود جدولُه، ولا يُكتب فوقه إلّا اليومُ الذي غيّره.
 * @param {unknown} wh المحفوظُ الآن
 * @param {string | null} text ما كُتب، و`null` يومٌ مغلق
 * @param {number} [day] ٠ الأحد … ٦ السبت، وبلا يومٍ كلُّ الأيّام
 */
function setHours(wh, text, day) {
    const typed = text === null ? { mode: 'closed', periods: [] } : parseDayText(text);
    if (typed.error) return { error: tr('hrs_err_format') };
    const now = hasHours(wh) || hasSchedule(wh) ? viewOf(wh.days) : Array(7).fill({ mode: 'all', periods: [] });
    const week = now.map((d, i) => (day === undefined || i === day ? typed : d));
    const folded = foldView(week);
    if (folded.error) return { error: tr('hrs_err_' + folded.error, tr('day_' + folded.day), tr('day_' + ((folded.day + 1) % 7))) };
    const last = typed.periods[typed.periods.length - 1];
    const late = last && last.to !== '00:00' && timeToMin(last.to) < timeToMin(last.from);
    return { hours: { enabled: true, days: folded.days }, note: late ? tr('hrs_night_note', fmtClock(last.to)) : '' };
}

/** أفي المحفوظ يومٌ له ساعاتٌ تُقرأ؟ (يُستعاد بعد الإيقاف — وجدولٌ كلُّه مغلقٌ أو تالفٌ لا يُستعاد) */
const hasSchedule = wh => !!wh && hasHours({ enabled: true, days: wh.days }) && viewOf(wh.days).some(d => d.mode !== 'closed');
/** الإيقافُ يُبقي الأيّامَ لتُستعاد، والاستعادةُ تُعيد تشغيلَها. */
const hoursOff = wh => ({ hours: { enabled: false, days: (wh && wh.days) || {} } });
const hoursBack = wh => (hasSchedule(wh) ? { hours: { enabled: true, days: wh.days } } : { failed: true });

/**
 * المحفوظُ على الخادم `{ hours }`، وساعاتُ من لم يختر `null` — أو لا شيء لقراءةٍ تعذّرت.
 * 🔴 وقراءةٌ تعذّرت ليست «بلا ساعات»: لا تُعرض كذلك ولا يُكتب فوقها — كان ضبطُ يومٍ يومها يمحو
 *    بقيّةَ الأسبوع (v17.44).
 */
async function savedHours(rpc, who) {
    const r = await rpc('bot_get_store_hours', who);
    return r && r.success ? { hours: r.working_hours || null } : null;
}

/** شاشةُ الساعات: أسطرُ الأسبوع، وأتُوقَف الساعاتُ أم تُستعاد — أو لا شيء لقراءةٍ تعذّرت. */
async function hoursScreen(rpc, who) {
    const saved = await savedHours(rpc, who);
    if (!saved) return null;
    const enabled = !!saved.hours && saved.hours.enabled === true;
    return { lines: weekLines(saved.hours), enabled, canRestore: !enabled && hasSchedule(saved.hours) };
}

/**
 * يقرأ المحفوظَ ثمّ يكتب ما اشتُقّ منه (`setHours` · `hoursOff` · `hoursBack`).
 * @returns {Promise<{ hours?: object, note?: string, error?: string, failed?: boolean }>}
 */
async function changeHours(rpc, who, change) {
    const now = await savedHours(rpc, who);
    if (!now) return { failed: true };
    const next = change(now.hours);
    if (!next.hours) return next;
    const saved = await rpc('bot_set_store_hours', { ...who, p_hours: next.hours });
    return saved && saved.success ? next : { failed: true };
}

// ── نوافذُ إتاحةِ العرض (v16.83) — تنسيقٌ فقط، والتقييمُ في القاعدة ──
const hasWindows = dw => !!(dw && dw.enabled === true && dw.days
    && Object.keys(dw.days).some(k => Array.isArray(dw.days[k]) && dw.days[k].length));

/** فتراتُ أوّلِ يومٍ فيه فترات — التكرارُ يوميّ فكلُّها متطابقة. */
function windowShifts(dw) {
    if (!hasWindows(dw)) return [];
    for (let d = 0; d < 7; d++) {
        const s = dw.days[String(d)];
        if (Array.isArray(s) && s.length) return s;
    }
    return [];
}

/** «9:00 ص – 2:00 م · 7:00 م – 12:00 ص» — نفسُ مخرَج `windowsLabel` في الموقع. */
function windowLabel(dw) {
    return windowShifts(dw).map(s => `${fmtClock(s[0])} – ${fmtClock(s[1])}`).join(' · ');
}

/**
 * سطرُ «يُحجز في …» جاهزاً، أو لا شيء — فيُدمج في أيّ قائمةِ أسطرٍ بلا شرطٍ
 * عند المنادي (ولا ينمو ملفُّ البوت الضخم بسببه).
 * `esc` مُهرِّبُ MarkdownV2 لتيليجرام، ويُترك فارغاً لواتساب (نصٌّ عاديّ).
 */
/**
 * هل نافذةُ العرض مفتوحةٌ الآن؟ (v16.98)
 * 🪤 و`24:00` نهايةُ اليوم لا منتصفُه: `timeToMin` تُعيد ١٤٤٠ وهو الصحيح.
 */
function windowOpenNow(dw) {
    if (!hasWindows(dw)) return true;
    const now = riyadhNow().min;
    return windowShifts(dw).some(sh => {
        const a = timeToMin(sh[0]); const b = timeToMin(sh[1]);
        return b > a ? (now >= a && now < b) : (now >= a || now < b);   // نافذةٌ تعبر منتصفَ الليل
    });
}

/**
 * 🔴 v16.98 (بلاغُ ناصر) — الجدولُ وحده لا يكفي: المشتري يقرأ «٧:٠٠ ص – ١٢:٠٠ م»
 *    ولا يعرف أنّ الساعة الآن خارجَها، فيحاول الحجزَ ثمّ يُرفض. فالسطرُ يقول
 *    **الحالة** أوّلاً ثمّ الجدول — كما صارت بطاقةُ الموقع تفعل في نفس الإصدار.
 */
function windowLines(dw, esc, key) {
    if (!hasWindows(dw)) return [];
    const lbl = windowLabel(dw);
    const line = tr(key || 'q470_deal_window', esc ? esc(lbl) : lbl);
    if (windowOpenNow(dw)) return [line];
    const shut = tr('deal_window_closed_now');
    return [esc ? esc(shut) : shut, line];
}

/**
 * «مغلقٌ الآن ويفتح بعد …» — حالتان بنفسِ البنية فمكانُهما واحد:
 *   `shop`   = ساعاتُ عملِ المحل (v11.77)
 *   `window` = نافذةُ إتاحةِ العرض (v16.83)
 * 🪤 ولا تُجمَع رسالتان في نصٍّ واحد: التاجرُ قد يكون مفتوحاً وعرضُه مغلقاً،
 *    والمشتري يستحقّ أن يعرف أيَّهما منعه.
 */
const CLOSED_KEYS = {
    tg: { shopMsg: 'b1135_shop_closed', shopIn: 'b1135_opens_in',
          winMsg:  'b1141_window_closed', winIn: 'b1141_window_opens_in' },
    wa: { shopMsg: 'wa_book_err_closed', shopIn: 'wa_book_err_opensin',
          winMsg:  'wa_book_err_window', winIn: 'wa_book_err_window_in' },
};

function closedMsg(kind, result, esc, ch) {
    const K = CLOSED_KEYS[ch || 'tg'];
    const E = v => (esc ? esc(v) : v);
    const mins = result && result.opens_in_min != null ? E(fmtMins(result.opens_in_min)) : null;
    if (kind === 'shop') return tr(K.shopMsg, mins != null ? tr(K.shopIn, mins) : '');
    return tr(K.winMsg, mins != null ? tr(K.winIn, mins) : '', E(windowLabel(result && result.windows)));
}

module.exports = { fmtMins, fmtClock, statusText, todayLine, weekLines, setHours, hoursOff, hoursBack, savedHours, hoursScreen, changeHours, CLOSING_SOON_MIN, closesOnPickup, hasWindows, windowShifts, windowLabel, windowLines, windowOpenNow, closedMsg };
