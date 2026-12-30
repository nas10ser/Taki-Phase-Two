/**
 * PickupWindowCard — كم يبقى طلبُ الاستلام محجوزاً: بالساعات، أو الأيّام، أو حتى تاريخٍ ووقت (v17.57)
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر (٣٠ ديسمبر ٢٠٢٦): «ارفع سقف الاستلام واجعله يحدد بالساعات أو الأيام أو بالتاريخ والوقت، بحيث يصل
 * أقصى حد للاستلام لمدة شهر، حيث يكون فيه مرونة جدا عالية». وقبله (v15.43): «اجعل التاجر هو من يحدّد مدّة الحجز».
 *
 * والعلّةُ عمليّة: مخبزٌ يريد ساعة (الخبزُ يبرد)، ومعرضُ أثاثٍ يريد أيّاماً (العميلُ يأتي بسيّارة نقل)، ومتجرٌ يسلّم
 * الطلبات كلَّها يومَ الافتتاح يريد موعداً واحداً.
 *
 * 🪤 «اتبع مهلة تاكي» حالةٌ لا صفر: حقلٌ فارغ ⇒ `null` في القاعدة ⇒ يتحرّك المتجرُ مع ضبط ناصر.
 * 🪤 والأيّامُ تُحفظ ساعات (أربعٌ وعشرون لليوم)؛ والموعدُ وحده تاريخ. والموعدُ يحمل معه المدّةَ المعتادة: إليها تعود
 *    الطلباتُ الجديدة حين يقترب أو يمضي، فلا يقف متجرٌ نسي موعدَه.
 * 🪤 والقاعدة **ترفض** ما خرج عن المدى ولا تقصّه بصمت، والسقفُ والأرضيّةُ منها.
 * 🔴 والحجوزاتُ القائمة تبقى على مهلتها المَوعودة: مشغّلُ القاعدة `BEFORE INSERT` وحده. وهذا مكتوبٌ للتاجر هنا.
 * 🔴 v17.26 — «1.30» كانت تُحفظ ١٫٣ ساعة: الساعاتُ بأرباعها (`HOLD_HOUR_STEP`)، وما لم يُمسّ يمرّ كما حُفظ.
 *
 * 🔴 v17.61 — أمرُ ناصر: «أريد بطاقات المواسم متسقة مع مهلة الحجز، بحيث ما يكون هناك حجز من مشترٍ إلى ما بعد الموسم…
 *    عرض في موسم رمضان وحط مدة الحجز بالتاريخ إلى ما بعد الموسم هنا لا يقبل… أما خارج المواسم فأبقها مثل ما هي الآن».
 *    فمن شارك في الموسم الجاري يجد قسمين: عروضُ الموسم (لا موعدَ بعد آخر يومٍ فيه)، وبقيّةُ عروضه كما كانت. وما لم
 *    يختر للأولى شيئاً فهي على مهلة بقيّة عروضه، ويقصّها الخادمُ عند آخر الموسم.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { refundRepository } from '../../repositories/refundRepository';
import { holdRangeLabel, holdStepReason, HOLD_HOUR_STEP, onHoldStep, parseHoldHours } from '../../utils/bookingHold';
import {
    dayLabel, hijriLabel, HOUR_MS, lastPickupMoment, liveMoment, momentLabel, riyadhMoment, riyadhParts, windowLabel,
} from '../../utils/pickupWindow';
import { spanName } from '../../utils/holdSpan';
import { getSeasonById } from '../../data/seasons';
import { lazyBoundary } from '../../utils/lazyBoundary';
import { useNowTick } from '../../utils/useNowTick';
import { holdCard, saveButton } from './holdCard';

const DualCalendarPicker = lazyBoundary(() => import('../DualCalendarPicker'));

type Mode = 'hours' | 'days' | 'until';
/** لأيّ العروض: عروضُ الموسم الجاري، أو ما سواها. */
type Scope = 'season' | 'all';
interface Draft { mode: Mode; hours: string; days: string; date: string; time: string }
/** ما على الخادم: المدّةُ (`null` = مهلةُ تاكي) والموعدُ الساري. */
interface Wish { hours: number | null; until: number | null }
interface Known extends Wish {
    min: number; max: number;
    /** أبعدُ موعدٍ يُختار، كما كان لحظةَ القراءة: سقفٌ بتاريخٍ لا يتقدّم مع الساعة والبطاقةُ مفتوحة. */
    last: number;
    /** المدّةُ التي تسري بلا موعد: ما حُفظ بعد حدَّي المدير، أو مهلةُ تاكي. */
    usual: number;
    /** موعدٌ حُفظ ومضى. */
    passed: number | null;
    /** الخادمُ يقبل موعداً: لا يعرفه قبل هجرة v17.57، فلا يُعرض اختيارٌ لا يُحفظ. */
    dates: boolean;
    /** في قسم الموسم وحده: الموسمُ وآخرُ لحظةٍ فيه، وما عليه بقيّةُ العروض الآن. */
    season?: { id: string; ends: number; others: { until: number | null; hours: number } };
}
interface Page { known: Known; draft: Draft }

const QUICK_HOURS = [1, 2, 4, 8, 12, 24];
/** إلى سنة، ويُعرض منها ما دون السقف؛ والسقفُ نفسُه زرٌّ في آخرها. */
const QUICK_DAYS = [1, 2, 3, 7, 14, 30, 60, 90, 180, 365];
const DAY_STEP = 0.5;

const wholeDays = (h: number): boolean => h % 24 === 0 || (h > 48 && h % 12 === 0);
/** ما يُكتب في خانة الأيّام، ونصفُ اليوم منها («1.5»)؛ وما لا يُقال بها يبقى فارغاً. */
const inDaysText = (h: number | null): string => (h !== null && h > 0 && h % (24 * DAY_STEP) === 0 ? String(h / 24) : '');
const draftOf = ({ hours, until }: Wish): Draft => {
    const days = hours !== null && hours > 0 && wholeDays(hours);
    const at = until === null ? { date: '', time: '23:59' } : riyadhParts(until);
    return { mode: until !== null ? 'until' : days ? 'days' : 'hours', hours: hours === null ? '' : String(hours), days: inDaysText(hours), ...at };
};
const same = (a: Draft, b: Draft): boolean => JSON.stringify(a) === JSON.stringify(b);
/** ما تعنيه المسوّدةُ كيفما كُتبت: «يومان» و«48 ساعة» واحد، وتبديلُ الوحدة وحدَه ليس كتابة. */
const meaning = (d: Draft): string => {
    if (d.mode === 'until') return d.date && `${d.date} ${d.time}`;
    const text = d.mode === 'days' ? d.days : d.hours, x = parseHoldHours(text);
    return typeof x === 'number' ? String(d.mode === 'days' ? x * 24 : x) : text.trim();
};

/** أزرارٌ متجاورةٌ يُختار منها واحد. */
const Segments = <T extends string>({ label, options, value, onPick }: { label: string; options: Array<[T, string]>; value: T; onPick: (id: T) => void }) => (
    <div role="group" aria-label={label} style={{ display: 'flex', gap: 4, marginTop: 14, padding: 4, borderRadius: 14, background: 'var(--gray-100)' }}>
        {options.map(([id, text]) => {
            const on = value === id;
            return (
                <button key={id} type="button" aria-pressed={on} onClick={() => onPick(id)}
                    style={{
                        flex: 1, minHeight: 42, padding: '8px 4px', borderRadius: 11, border: 'none', cursor: 'pointer',
                        fontWeight: 900, fontSize: '0.78rem', background: on ? 'var(--card-bg)' : 'transparent',
                        color: on ? 'var(--text-primary)' : 'var(--text-secondary)', boxShadow: on ? '0 1px 6px rgba(0,0,0,0.14)' : 'none',
                    }}>
                    {text}
                </button>
            );
        })}
    </div>
);

/** `inSeason`: للمتجر عرضٌ في الموسم الجاري، أو يضيفه الآن. */
export const PickupWindowCard: React.FC<{ inSeason?: boolean }> = ({ inSeason = false }) => {
    const { user, language, platformSettings, customAlert } = useApp();
    const isRTL = language === 'ar';
    const taki = platformSettings.bookingHolds, usualTaki = taki.pickupHours;
    const uid = user?.id;
    const camp = platformSettings.seasonCampaign, campKey = `${camp?.seasonId} ${camp?.publicTo}`;
    const [pages, setPages] = useState<Partial<Record<Scope, Page>>>({});
    const [picked, setPicked] = useState<Scope>('season');
    const [failed, setFailed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [calendar, setCalendar] = useState(false);
    useNowTick(30_000);      // «لو حجز مشترٍ الآن» تمشي مع الساعة

    const load = useCallback(async (sent?: { scope: Scope; draft: Draft }) => {
        if (!uid) return;
        const r = await refundRepository.storePolicies(uid, { fresh: true });
        // تعذّرت القراءة ⇒ لا تُعرض الحقول: فراغٌ هنا يعني «اتبع تاكي»، فحفظٌ بعده يمحو
        // اختيارَ التاجر بلا أن يقصد (v14.71)، وزرٌّ معطَّلٌ بلا سببٍ طريقٌ مسدود (v15.47).
        const max = r.holdPickupMax ?? r.holdMaxHours;
        if (!r.ok || r.holdMinHours == null || max == null) { setFailed(true); return; }
        // من لم يختر يسري عليه موعدُ المنصّة إن وُجد: يُقال له، ولا يُفتح كأنه اختاره
        const until = r.holdPickupUntilOwn === false ? null : r.holdPickupUntil ?? null;
        const k: Known = {
            hours: r.holdPickupCustom ?? null, until, min: r.holdMinHours, max, last: lastPickupMoment(Date.now(), max), dates: r.holdPickupMax != null,
            passed: until === null ? r.holdPickupUntilSaved ?? null : null, usual: r.holdPickupUsual ?? r.holdPickupHours ?? r.holdMinHours,
        };
        const read: Array<[Scope, Known]> = [['all', k]];
        if (r.season) {
            const { id, ends, custom, untilSaved: at, hours } = r.season;
            // وما يسري منه ما قاله الخادم: سقفٌ أنزله المديرُ بعد الحفظ، أو موسمٌ قُصّر، يقرّبه
            const eff = r.season.until, own = at !== null && eff !== null && at >= Date.now() + k.min * HOUR_MS ? Math.floor(eff / 60_000) * 60_000 : null;
            read.push(['season', {
                ...k, hours: custom, until: own, last: Math.min(k.last, ends), passed: own === null ? at : null, usual: hours,
                season: { id, ends, others: { until: r.holdPickupUntil ?? null, hours: k.usual } },
            }]);
        }
        setFailed(false);
        // وما كتبه بعد أن ضغط «حفظ» يبقى تحت يده، وكذلك ما لم يحفظه في القسم الآخر
        setPages((cur) => Object.fromEntries(read.map(([s, now]) => {
            const was = cur[s], mine = sent?.scope === s ? sent.draft : undefined;
            const typing = was && !same(was.draft, mine ?? draftOf(was.known));
            return [s, { known: now, draft: typing ? was.draft : { ...draftOf(now), ...(mine ? { mode: mine.mode } : {}) } }];
        })));
    }, [uid]);
    useEffect(() => { void load(); }, [load, campKey]);      // والمديرُ بدّل الموسمَ أو آخرَ يومٍ فيه والبطاقةُ مفتوحة

    if (!uid) return null;

    const title = isRTL
        ? '⏳ كم من الوقت سيبقى الطلب محجوزاً للمشتري؟ وفي حال عدم حضوره خلال المدّة التي تضعها، سيُلغى طلبه.'
        : '⏳ How long will the order stay held for the buyer? If they do not show up within the window you set, their order will be cancelled.';

    const now = Date.now();
    // قسمُ الموسم لمن شارك فيه، وما بقي منه ما يتّسع لأقصر مهلة: بعدها لا شيءَ يُختار
    const running = pages.season?.known.season;
    const seasonOpen = inSeason && !!running && running.id === camp?.seasonId && running.ends - now >= pages.season!.known.min * HOUR_MS;
    const scope: Scope = seasonOpen ? picked : 'all';
    const { known, draft } = pages[scope] ?? {};

    if (failed || !known || !draft) {
        return (
            <div style={holdCard.box}>
                <div style={holdCard.title}>{title}</div>
                <div style={holdCard.hint}>
                    {!failed ? (isRTL ? 'جارٍ تحميل مهلتك…' : 'Loading your window…')
                        : isRTL
                            ? 'تعذّر جلب مهلتك الحالية — لا نعرضها حتى لا نُريك رقماً ليس رقمك. تحقّق من اتصالك ثم أعد المحاولة.'
                            : 'Could not load your current window — we will not show a number that may not be yours. Check your connection and retry.'}
                </div>
                {failed && (
                    <button type="button" onClick={() => { setFailed(false); void load(); }} style={saveButton(true)}>
                        {isRTL ? '↻ إعادة المحاولة' : '↻ Retry'}
                    </button>
                )}
            </div>
        );
    }

    const s = known.season, name = getSeasonById(running?.id), season = (isRTL ? name?.ar : name?.en) ?? '';
    const range = holdRangeLabel(known.min, known.max, isRTL);
    const first = now + known.min * HOUR_MS;
    // سقفٌ وضعه المديرُ تاريخاً: لا موعدَ بعده، ومدّةٌ تتجاوزه تنتهي عنده. وآخرُ الموسم لعروضه كذلك
    const roof = liveMoment(taki.capUntil, taki.minHours, now);
    const capAt = s ? Math.min(roof ?? Infinity, s.ends) : roof, last = Math.min(roof ?? known.last, s?.ends ?? Infinity);
    const max = s ? Math.max(known.min, Math.min(known.max, Math.floor((s.ends - now) * 4 / HOUR_MS) / 4)) : known.max;
    const seasonLast = !!s && last === s.ends;
    /** ما يعمل به الخادمُ من مدّةٍ اختارها: سقفُ الساعات يقصّها أوّلاً، وسقفُ التاريخ يُقال بتاريخه. */
    const inForce = (h: number): number => Math.max(known.min, roof === null ? Math.min(known.max, h) : h);
    const cut = capAt !== null && known.hours !== null && now + inForce(known.hours) * HOUR_MS > capAt;
    // موعدٌ بقي عليه أقلُّ من الأرضيّة لا يسري: هكذا يقرؤه الخادم
    const live = known.until !== null && known.until >= first ? known.until : null;
    const usual = cut && known.usual > 48 ? Math.floor(known.usual / 24) * 24 : known.usual;
    const takiUntil = liveMoment(taki.pickupUntil, taki.minHours, now);
    const takiWindow = takiUntil === null ? windowLabel(usualTaki, isRTL) : `${isRTL ? 'حتى' : 'until'} ${momentLabel(takiUntil, isRTL)}`;
    const followsDate = known.hours === null && takiUntil !== null;
    // وما ترجع إليه عروضُ الموسم حين لا اختيارَ لها: مهلةُ بقيّة عروضه، إلى آخر الموسم
    const others = s ? { ...s.others, until: s.others.until !== null && s.others.until >= first ? s.others.until : null } : null;
    const othersEnd = others ? others.until ?? now + others.hours * HOUR_MS : 0;
    const lastDayText = isRTL ? 'حتى آخر يوم في الموسم' : 'until the last day of the season';
    const othersWindow = !s || !others ? '' : othersEnd >= s.ends ? lastDayText
        : others.until !== null ? `${isRTL ? 'حتى' : 'until'} ${momentLabel(others.until, isRTL)}` : windowLabel(others.hours, isRTL);
    const capText = capAt === null || (s && capAt === s.ends) ? lastDayText : `${isRTL ? 'حتى' : 'until'} ${momentLabel(capAt, isRTL)}`;
    // ومدّةُ عروض الموسم تُقصّ عند آخره: لا يُقال «عشرون يوماً» وقد بقي عليه عشرة
    const toLastDay = !!s && Math.max(now, riyadhMoment(draft.date, draft.time) ?? live ?? now) + known.usual * HOUR_MS >= s.ends;
    /** إلى أيّ مهلةٍ تعود الطلباتُ الجديدة حين يمضي الموعد. */
    const backTo = s ? (known.hours === null ? (isRTL ? 'مهلة بقية عروضك' : 'the window of your other deals') : toLastDay ? (isRTL ? 'آخر يوم في الموسم' : 'the last day of the season') : windowLabel(usual, isRTL, true))
        : followsDate ? (isRTL ? 'مهلة تاكي' : 'the TAKI default') : windowLabel(usual, isRTL, true);
    const tooSoon = (min: number): string => (isRTL ? `اختر موعداً بعد ${windowLabel(min, true, true)} من الآن على الأقل.` : `Pick a time at least ${windowLabel(min, false)} from now.`);
    const tooFar = (at: number): string => (seasonLast
        ? (isRTL ? `عروض ${season} لا يبقى حجزها بعد آخر يوم في الموسم. أبعد موعد تختاره ${momentLabel(at, true)}.` : `${season} deals are not held past the last day of the season. The latest time you can pick is ${momentLabel(at, false)}.`)
        : (isRTL ? `أبعد موعد تختاره ${momentLabel(at, true)}.` : `The latest time you can pick is ${momentLabel(at, false)}.`));
    const tooLong = (most: number): string => {
        const m = Math.floor(most) || most;
        return isRTL ? `عروض ${season} لا يبقى حجزها بعد آخر يوم في الموسم. أطول مدة لها الآن ${windowLabel(m, true)}.` : `${season} deals are not held past the last day of the season. The longest window now is ${windowLabel(m, false)}.`;
    };

    /** ما يُطلب حفظُه، أو جملةٌ تقول ما ينقص. */
    const wish = (d: Draft): Wish | string => {
        if (d.mode === 'until') {
            const at = riyadhMoment(d.date, d.time);
            if (at === null) return isRTL ? 'اختر التاريخ والوقت.' : 'Pick a date and a time.';
            if (at < first) return tooSoon(known.min);
            if (at > last) return tooFar(last);
            return { hours: known.hours === null ? null : Math.max(known.min, Math.min(known.max, known.hours)), until: at };
        }
        const days = d.mode === 'days', x = parseHoldHours(days ? d.days : d.hours);
        if (x === undefined || (days && x === null && !s)) {
            return days ? (isRTL ? 'اكتب عدد الأيام، أو اختر من الأزرار.' : 'Enter the number of days, or pick one of the buttons.')
                : (isRTL ? 'اكتب رقم ساعات صحيحاً، أو اختر من الأزرار.' : 'Enter a valid number of hours, or pick one of the buttons.');
        }
        if (x === null) return { hours: null, until: null };
        const hours = days ? x * 24 : x;
        if (hours !== known.hours && !onHoldStep(x, days ? DAY_STEP : HOLD_HOUR_STEP)) {
            return days
                ? (isRTL ? 'الأيام تُكتب كاملة أو بنصف يوم. ولمدّة أدقّ اختر «بالساعات».' : 'Days are whole or half days. For a finer window choose “Hours”.')
                : (isRTL ? `المهلة تُضبط ${holdStepReason(true)}` : `The window is set ${holdStepReason(false)}`);
        }
        if (s && (hours !== known.hours || live !== null)) {
            if (hours > max && max < known.max) return tooLong(max);
            if (hours < known.min) return isRTL ? `أقصر مهلة ${windowLabel(known.min, true)}.` : `The shortest window is ${windowLabel(known.min, false)}.`;
        }
        if (hours !== known.hours && (hours < known.min || hours > known.max)) return isRTL ? `المهلة يجب أن تكون ${range}.` : `The window must be ${range}.`;
        return { hours, until: null };
    };
    const asked = wish(draft);
    const dirty = typeof asked === 'string' ? !same(draft, draftOf(known)) : asked.until !== live || (asked.until === null && asked.hours !== known.hours);

    const save = async () => {
        if (typeof asked === 'string') { await customAlert(asked); return; }
        const sent = { scope, draft };
        setBusy(true);
        try {
            const r = await refundRepository.saveHold(uid, s ? `season:${s.id}` : 'pickup', asked.hours, asked.until);
            if (r.error === 'NO_SEASON') {
                await customAlert(isRTL ? 'انتهى الموسم، وعروضه على مهلة بقية عروضك.' : 'The season is over, and its deals follow the window of your other deals.');
                await load();
                return;
            }
            if (!r.ok) {
                const between = holdRangeLabel(r.min ?? known.min, r.max ?? known.max, isRTL);
                await customAlert(
                    r.error === 'OUT_OF_RANGE' && s && r.max != null && r.max < known.max && asked.hours !== null && asked.hours > r.max ? tooLong(r.max)
                    // ردَّه الخادمُ وليس أبعدَ من آخر موعد ⇐ أقربُ من أقصر مهلة: ساعةُ الجهاز متأخّرة، أو رفعها المديرُ الآن
                    : r.error === 'UNTIL_OUT_OF_RANGE' && asked.until !== null && r.last != null && asked.until <= r.last ? tooSoon(r.min ?? known.min)
                    : r.error === 'UNTIL_OUT_OF_RANGE' && seasonLast && r.last === s.ends ? tooFar(r.last)
                    : r.error === 'OUT_OF_RANGE' ? (isRTL ? `المهلة يجب أن تكون ${between}.` : `The window must be ${between}.`)
                    : r.error === 'UNTIL_OUT_OF_RANGE' ? (isRTL ? `الموعد خارج المدى المسموح. أبعد موعد تختاره ${momentLabel(r.last ?? last, true)}.` : `That time is outside the allowed range. The latest is ${momentLabel(r.last ?? last, false)}.`)
                    : (isRTL ? 'تعذّر الحفظ — حاول مرة أخرى.' : 'Could not save — please try again.'));
                return;
            }
            await load(sent);
            await customAlert(isRTL
                ? `✅ حُفظت${s ? ` لعروض ${season}` : ''}. تسري على الحجوزات الجديدة، والحجوزات القائمة تبقى على مهلتها التي وُعد بها المشتري.`
                : `✅ Saved${s ? ` for ${season} deals` : ''}. It applies to new bookings; existing ones keep the window the buyer was promised.`);
        } finally { setBusy(false); }
    };

    const put = (part: Partial<Draft>) => {
        setPicked(scope);      // وضمَّ عرضَه إلى الموسم بعد أن كتب: لا يُنقل عمّا تحت يده إلى قسمٍ يقول «محفوظة»
        setPages((all) => {
            const page = all[scope];
            return page ? { ...all, [scope]: { ...page, draft: { ...page.draft, ...part } } } : all;
        });
    };
    /** والمكتوبُ ينتقل مع الوحدة: ثمانٍ وأربعون ساعةً تصير يومين. */
    const go = (mode: Mode) => {
        const x = draft.mode === 'until' ? null : parseHoldHours(draft.mode === 'days' ? draft.days : draft.hours);
        const h = typeof x === 'number' ? (draft.mode === 'days' ? x * 24 : x) : null;
        put({ mode, ...(h !== null && mode === 'hours' ? { hours: String(h) } : {}), ...(h !== null && mode === 'days' ? { days: inDaysText(h) } : {}) });
    };
    // والقسمُ الآخر فيه ما لم يُحفظ: «محفوظة» هنا لا تعنيه
    const other = seasonOpen ? pages[s ? 'all' : 'season'] : undefined, left = !!other && meaning(other.draft) !== meaning(draftOf(other.known));
    const seasonTab = isRTL ? `عروض ${season}` : `${season} deals`, othersTab = isRTL ? 'بقية عروضي' : 'My other deals', otherTab = s ? othersTab : seasonTab;
    const inDays = draft.mode === 'days';
    const typed = inDays ? draft.days : draft.hours;
    const unit = inDays ? 24 : 1;
    const step = (by: number) => {
        const x = parseHoldHours(typed), from = typeof x === 'number' ? x : inDays ? 0 : usual;
        const to = Math.max(Math.ceil(known.min / unit), Math.min(Math.floor(max / unit), by > 0 ? Math.floor(from) + 1 : Math.ceil(from) - 1));
        put(inDays ? { days: String(to) } : { hours: String(to) });
    };

    const topDays = Math.floor(max / 24);
    const follow = !s ? null : { value: '', text: `${isRTL ? 'مثل بقية عروضي' : 'Same as my other deals'} (${othersWindow})` };
    // وزرّان باسمٍ واحد لا يُعرضان معاً: ثلاثون يوماً وسقفُ واحدٍ وثلاثين كلاهما «شهر»
    const dayCounts = [...QUICK_DAYS.filter((n) => n * 24 >= known.min && n < topDays && spanName(n, isRTL) !== spanName(topDays, isRTL)), ...(topDays > 0 ? [topDays] : [])];
    const quick: Array<{ value: string; text: string }> = inDays
        ? [...(follow ? [follow] : []), ...dayCounts.map((n) => ({ value: String(n), text: spanName(n, isRTL) }))]
        : [follow ?? { value: '', text: isRTL ? `مهلة تاكي (${takiWindow})` : `TAKI default (${takiWindow})` },
            ...QUICK_HOURS.filter((n) => n >= known.min && n <= max).map((n) => ({ value: String(n), text: windowLabel(n, isRTL) }))];

    const pill = (on: boolean): React.CSSProperties => ({
        padding: '9px 13px', minHeight: 40, borderRadius: 12, fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer',
        border: `1px solid ${on ? '#047857' : 'var(--border-color)'}`,
        background: on ? '#047857' : 'var(--body-bg)', color: on ? '#fff' : 'var(--text-primary)',
    });
    const modes: Array<[Mode, string]> = isRTL
        ? [['hours', 'بالساعات'], ['days', 'بالأيام'], ['until', 'بتاريخ ووقت']]
        : [['hours', 'Hours'], ['days', 'Days'], ['until', 'Date and time']];
    const day = riyadhMoment(draft.date, '12:00');
    const onLastDay = !!s && `${draft.date} ${draft.time}` === Object.values(riyadhParts(s.ends)).join(' ');
    const upTo = typeof asked === 'string' ? null : asked.until ?? (asked.hours === null ? (s ? Math.min(othersEnd, s.ends) : takiUntil ?? now + usualTaki * HOUR_MS)
        : Math.min(capAt ?? Infinity, now + inForce(asked.hours) * HOUR_MS));

    return (
        <div style={holdCard.box}>
            <div style={holdCard.title}>{title}</div>
            {/* شرحٌ لتاجرٍ يسجّل أوّل مرّة (أمرُ ناصر): ماذا يفعل الرقمُ في يومه، ومثالٌ يعرفه، وماذا يخسر إن
                قصّر أو أطال. 🪤 والمثالُ بلا أرقام: يكذب لو غيّر المديرُ الحدود. والمدفوعُ استثناءٌ لا يقوله العنوان. */}
            <div style={holdCard.hint}>
                {isRTL
                    ? 'عند حجز المشتري لمنتج تُحجز الكمّية باسمه ولا يشتريها غيره، وعند إلغاء الطلب تلقائياً تعود لك الكمّية مرّةً أخرى. والطلب المدفوع إلكترونياً لا يُلغى تلقائياً.'
                    : 'When a buyer books a product, the quantity is held in their name and nobody else can buy it; when an order is cancelled automatically, the quantity returns to you. An order paid online is never cancelled automatically.'}
            </div>
            <div style={holdCard.hint}>
                {isRTL
                    ? 'المخبز يكتب مدّة قصيرة لأن الخبز يبرد، ومعرض الأثاث مدّة أطول لأن المشتري يجيب سيّارة نقل.'
                    : 'A bakery sets a short window because bread goes cold; a furniture shop sets a longer one because the buyer brings a truck.'}
            </div>
            <div style={holdCard.hint}>
                {isRTL
                    ? 'القصيرة تُلغي طلبات مشترين هم في طريقهم إليك، والطويلة تحبس بضاعتك عند من قد لا يأتي.'
                    : 'Too short cancels on buyers who are on their way; too long locks your stock up for someone who may never come.'}
            </div>

            {seasonOpen && (
                <>
                    <Segments<Scope> label={isRTL ? 'لأي العروض' : 'Which deals'} value={scope} onPick={setPicked}
                        options={[['season', `${name?.emoji} ${seasonTab}`], ['all', othersTab]]} />
                    <div style={holdCard.hint}>
                        {s ? (isRTL
                            ? `لا يبقى حجز الاستلام على عروض ${season} بعد آخر يوم في الموسم: ${dayLabel(s.ends, true)} (${hijriLabel(s.ends, true)}).`
                            : `No pickup booking on ${season} deals is held past the last day of the season: ${dayLabel(s.ends, false)} (${hijriLabel(s.ends, false)}).`)
                            : (isRTL
                                ? `هذه المهلة لعروضك خارج الموسم. وما لم تختر مهلة لعروض ${season} فهي مثلها، إلى آخر يوم في الموسم.`
                                : `This window is for your deals outside the season. Unless you set one for ${season} deals, they follow it, up to the last day of the season.`)}
                    </div>
                </>
            )}

            <Segments<Mode> label={isRTL ? 'كيف تحدّد المهلة' : 'How you set the window'} value={draft.mode} onPick={go}
                options={modes.filter(([id]) => id !== 'until' || known.dates)} />

            {draft.mode === 'until' && seasonLast && (
                <div style={{ display: 'flex', marginTop: 14 }}>
                    <button type="button" aria-pressed={onLastDay} onClick={() => put(riyadhParts(s.ends))} style={pill(onLastDay)}>
                        {isRTL ? 'آخر يوم في الموسم' : 'Last day of the season'}
                    </button>
                </div>
            )}
            {draft.mode === 'until' ? (
                <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <div style={{ flex: '2 1 190px' }}>
                        <span id="taki-pickup-date" style={holdCard.label}>{isRTL ? 'التاريخ' : 'Date'}</span>
                        <button type="button" onClick={() => setCalendar(true)} aria-labelledby="taki-pickup-date taki-pickup-day"
                            style={{ ...holdCard.input, minHeight: 48, cursor: 'pointer', textAlign: isRTL ? 'right' : 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            {day === null ? <span id="taki-pickup-day" style={{ color: 'var(--text-secondary)' }}>{isRTL ? 'اضغط لاختيار التاريخ' : 'Tap to pick a date'}</span> : (
                                <span id="taki-pickup-day">
                                    {dayLabel(day, isRTL)}
                                    <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{hijriLabel(day, isRTL)}</span>
                                </span>
                            )}
                            <span aria-hidden="true">📅</span>
                        </button>
                    </div>
                    <label style={{ flex: '1 1 110px' }}>
                        <span style={holdCard.label}>{isRTL ? 'الوقت' : 'Time'}</span>
                        <input type="time" value={draft.time} onChange={(e) => put({ time: e.target.value })}
                            style={{ ...holdCard.input, minHeight: 48, textAlign: 'center' }} />
                    </label>
                </div>
            ) : (
                <>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
                        {quick.map((q) => (
                            <button key={q.value || 'taki'} type="button" aria-pressed={typed === q.value}
                                onClick={() => put(inDays ? { days: q.value } : { hours: q.value })} style={pill(typed === q.value)}>
                                {q.text}
                            </button>
                        ))}
                    </div>
                    <label style={{ ...holdCard.label, marginTop: 12 }} htmlFor="taki-pickup-count">
                        {inDays ? (isRTL ? 'أو اكتب عدد الأيام' : 'Or type the number of days') : (isRTL ? 'أو اكتب عدد الساعات' : 'Or type the number of hours')}
                    </label>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" onClick={() => step(-1)} aria-label={isRTL ? 'أقل' : 'Less'} style={{ ...pill(false), width: 48, fontSize: '1.1rem' }}>−</button>
                        <input id="taki-pickup-count" style={{ ...holdCard.input, flex: 1, minWidth: 0, textAlign: 'center' }} value={typed} inputMode="decimal"
                            onChange={(e) => put(inDays ? { days: e.target.value } : { hours: e.target.value })}
                            placeholder={inDays ? '' : s ? (isRTL ? 'مثل البقية' : 'same as others') : (isRTL ? `فارغ = ${takiUntil === null ? takiWindow : 'مهلة تاكي'}` : `empty = ${takiUntil === null ? takiWindow : 'TAKI default'}`)} />
                        <button type="button" onClick={() => step(1)} aria-label={isRTL ? 'أكثر' : 'More'} style={{ ...pill(false), width: 48, fontSize: '1.1rem' }}>+</button>
                    </div>
                </>
            )}

            <div role="status" aria-live={dirty ? 'polite' : 'off'}  /* الوقتُ يمشي وحده: لا يُقرأ إلّا لمن يغيّر */
                style={{ marginTop: 12, padding: '11px 13px', borderRadius: 14, background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.35)', fontSize: '0.8rem', fontWeight: 800, lineHeight: 1.7, color: 'var(--text-primary)' }}>
                {upTo === null ? <>👉 {asked as string}</> : (
                    <>
                        {isRTL ? `لو حجز مشترٍ الآن${s ? ` من عروض ${season}` : ''} للاستلام من متجرك، يبقى طلبه محجوزاً له حتى `
                            : `If a buyer books${s ? ` one of your ${season} deals` : ''} now to pick up from your store, their order stays held until `}
                        <span style={{ fontWeight: 900 }}>{momentLabel(upTo, isRTL)}</span>{s && riyadhParts(upTo).date === riyadhParts(s.ends).date
                            ? (isRTL ? '، وهو آخر يوم في الموسم' : ', the last day of the season') : ''}.
                    </>
                )}
            </div>
            {draft.mode === 'until' && (
                <div style={holdCard.hint}>
                    {isRTL
                        ? `كل طلب استلام جديد${s ? ` على عروض ${season}` : ''} يبقى محجوزاً حتى هذا الموعد. وإن بقي عليه أقل من ${windowLabel(known.min, true, true)} أو مضى، تعود مهلة الطلبات الجديدة إلى ${backTo}.`
                        : `Every new pickup order${s ? ` on ${season} deals` : ''} stays held until that time. Once less than ${windowLabel(known.min, false)} remains, or it has passed, new orders go back to ${backTo}.`}
                </div>
            )}
            {known.passed !== null && draft.mode !== 'until' && (
                <div style={holdCard.hint}>
                    {known.passed > now
                        ? (isRTL ? `اقترب الموعد الذي حدّدته (${momentLabel(known.passed, true)})، فعادت مهلة الطلبات الجديدة إلى ${backTo}.`
                            : `The time you had set (${momentLabel(known.passed, false)}) is close, so new orders are back to ${backTo}.`)
                        : (isRTL ? `انتهى الموعد الذي حدّدته من قبل (${momentLabel(known.passed, true)}).` : `The time you had set (${momentLabel(known.passed, false)}) has passed.`)}
                </div>
            )}

            <div style={holdCard.hint}>
                {s ? (isRTL
                    ? `المعمول به الآن لعروض ${season}: ${live !== null ? `حتى ${momentLabel(live, true)}` : known.hours === null ? othersWindow : cut ? capText : windowLabel(usual, true)}.`
                    : `In effect now for ${season} deals: ${live !== null ? `until ${momentLabel(live, false)}` : known.hours === null ? othersWindow : cut ? capText : windowLabel(usual, false)}.`)
                    : isRTL
                    ? `مهلة الاستلام ${range}. والمعمول به الآن: ${live !== null ? `حتى ${momentLabel(live, true)}` : followsDate ? takiWindow : cut ? `حتى ${momentLabel(capAt, true)}` : windowLabel(usual, true)}.`
                    : `The pickup window is ${range}. In effect now: ${live !== null ? `until ${momentLabel(live, false)}` : followsDate ? takiWindow : cut ? `until ${momentLabel(capAt, false)}` : windowLabel(usual, false)}.`}
            </div>
            <div style={holdCard.hint}>
                {isRTL
                    ? 'ملاحظة: التعديل يسري على الحجوزات الجديدة فقط — والحجوزات القائمة تبقى على المهلة التي وُعد بها المشتري.'
                    : 'Note: changes apply to new bookings only — existing ones keep the window the buyer was promised.'}
            </div>

            {left && (
                <div style={{ ...holdCard.hint, fontWeight: 900, color: 'var(--text-primary)' }}>
                    {isRTL ? `⚠️ ما كتبته في «${otherTab}» لم يُحفظ بعد.` : `⚠️ What you entered under “${otherTab}” is not saved yet.`}
                </div>
            )}
            <button type="button" onClick={() => { void save(); }} disabled={busy || !dirty} style={saveButton(!busy && dirty)}>
                {busy ? (isRTL ? 'جارٍ الحفظ…' : 'Saving…')
                    : dirty ? (isRTL ? '💾 حفظ المهلة' : '💾 Save window')
                        : (isRTL ? '✓ محفوظة' : '✓ Saved')}
            </button>

            {calendar && (
                <DualCalendarPicker isOpen onClose={() => setCalendar(false)} isRTL={isRTL}
                    onSelect={({ gregorian }) => put({ date: gregorian })}
                    currentGregorian={draft.date || undefined}
                    heading={isRTL ? 'اختر آخر يوم للاستلام' : 'Pick the last pickup day'}
                    rangeNote={(isRTL ? `من ${dayLabel(first, true)} إلى ${dayLabel(last, true)}` : `From ${dayLabel(first, false)} to ${dayLabel(last, false)}`)
                        + (seasonLast ? (isRTL ? '، آخر يوم في الموسم' : ', the last day of the season') : '')}
                    minDate={riyadhParts(first).date} maxDate={riyadhParts(last).date} />
            )}
        </div>
    );
};

export default PickupWindowCard;
