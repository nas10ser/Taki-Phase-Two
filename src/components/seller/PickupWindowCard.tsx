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
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { refundRepository } from '../../repositories/refundRepository';
import { holdRangeLabel, holdStepReason, HOLD_HOUR_STEP, onHoldStep, parseHoldHours } from '../../utils/bookingHold';
import {
    dayLabel, hijriLabel, HOUR_MS, lastPickupMoment, liveMoment, momentLabel, riyadhMoment, riyadhParts, windowLabel,
} from '../../utils/pickupWindow';
import { spanName } from '../../utils/holdSpan';
import { lazyBoundary } from '../../utils/lazyBoundary';
import { useNowTick } from '../../utils/useNowTick';
import { holdCard, saveButton } from './holdCard';

const DualCalendarPicker = lazyBoundary(() => import('../DualCalendarPicker'));

type Mode = 'hours' | 'days' | 'until';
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
}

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

export const PickupWindowCard: React.FC = () => {
    const { user, language, platformSettings, customAlert } = useApp();
    const isRTL = language === 'ar';
    const taki = platformSettings.bookingHolds, usualTaki = taki.pickupHours;
    const uid = user?.id;
    const [known, setKnown] = useState<Known | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [failed, setFailed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [calendar, setCalendar] = useState(false);
    useNowTick(30_000);      // «لو حجز مشترٍ الآن» تمشي مع الساعة

    const load = useCallback(async (sent?: Draft) => {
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
        setFailed(false); setKnown(k);
        // وما كتبه بعد أن ضغط «حفظ» يبقى تحت يده
        setDraft((cur) => (!cur || !sent || same(cur, sent) ? { ...draftOf(k), ...(sent ? { mode: sent.mode } : {}) } : cur));
    }, [uid]);
    useEffect(() => { void load(); }, [load]);

    if (!uid) return null;

    const title = isRTL
        ? '⏳ كم من الوقت سيبقى الطلب محجوزاً للمشتري؟ وفي حال عدم حضوره خلال المدّة التي تضعها، سيُلغى طلبه.'
        : '⏳ How long will the order stay held for the buyer? If they do not show up within the window you set, their order will be cancelled.';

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

    const now = Date.now();
    const range = holdRangeLabel(known.min, known.max, isRTL);
    const first = now + known.min * HOUR_MS;
    // سقفٌ وضعه المديرُ تاريخاً: لا موعدَ بعده، ومدّةٌ تتجاوزه تنتهي عنده
    const capAt = liveMoment(taki.capUntil, taki.minHours, now), last = capAt ?? known.last;
    const cut = capAt !== null && known.hours !== null && now + known.hours * HOUR_MS > capAt;
    // موعدٌ بقي عليه أقلُّ من الأرضيّة لا يسري: هكذا يقرؤه الخادم
    const live = known.until !== null && known.until >= first ? known.until : null;
    const usual = cut && known.usual > 48 ? Math.floor(known.usual / 24) * 24 : known.usual;
    const takiUntil = liveMoment(taki.pickupUntil, taki.minHours, now);
    const takiWindow = takiUntil === null ? windowLabel(usualTaki, isRTL) : `${isRTL ? 'حتى' : 'until'} ${momentLabel(takiUntil, isRTL)}`;
    const followsDate = known.hours === null && takiUntil !== null;

    /** ما يُطلب حفظُه، أو جملةٌ تقول ما ينقص. */
    const wish = (d: Draft): Wish | string => {
        if (d.mode === 'until') {
            const at = riyadhMoment(d.date, d.time);
            if (at === null) return isRTL ? 'اختر التاريخ والوقت.' : 'Pick a date and a time.';
            if (at < first) return isRTL ? `اختر موعداً بعد ${windowLabel(known.min, true, true)} من الآن على الأقل.` : `Pick a time at least ${windowLabel(known.min, false)} from now.`;
            if (at > last) return isRTL ? `أبعد موعد تختاره ${momentLabel(last, true)}.` : `The latest time you can pick is ${momentLabel(last, false)}.`;
            return { hours: known.hours === null ? null : Math.max(known.min, Math.min(known.max, known.hours)), until: at };
        }
        const days = d.mode === 'days', x = parseHoldHours(days ? d.days : d.hours);
        if (x === undefined || (days && x === null)) {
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
        if (hours !== known.hours && (hours < known.min || hours > known.max)) return isRTL ? `المهلة يجب أن تكون ${range}.` : `The window must be ${range}.`;
        return { hours, until: null };
    };
    const asked = wish(draft);
    const dirty = typeof asked === 'string' ? !same(draft, draftOf(known)) : asked.until !== live || (asked.until === null && asked.hours !== known.hours);

    const save = async () => {
        if (typeof asked === 'string') { await customAlert(asked); return; }
        const sent = draft;
        setBusy(true);
        try {
            const r = await refundRepository.saveHold(uid, 'pickup', asked.hours, asked.until);
            if (!r.ok) {
                const between = holdRangeLabel(r.min ?? known.min, r.max ?? known.max, isRTL);
                await customAlert(
                    r.error === 'OUT_OF_RANGE' ? (isRTL ? `المهلة يجب أن تكون ${between}.` : `The window must be ${between}.`)
                    : r.error === 'UNTIL_OUT_OF_RANGE' ? (isRTL ? `الموعد خارج المدى المسموح. أبعد موعد تختاره ${momentLabel(r.last ?? last, true)}.` : `That time is outside the allowed range. The latest is ${momentLabel(r.last ?? last, false)}.`)
                    : (isRTL ? 'تعذّر الحفظ — حاول مرة أخرى.' : 'Could not save — please try again.'));
                return;
            }
            await load(sent);
            await customAlert(isRTL
                ? '✅ حُفظت. تسري على الحجوزات الجديدة، والحجوزات القائمة تبقى على مهلتها التي وُعد بها المشتري.'
                : '✅ Saved. It applies to new bookings; existing ones keep the window the buyer was promised.');
        } finally { setBusy(false); }
    };

    const put = (part: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...part } : d));
    /** والمكتوبُ ينتقل مع الوحدة: ثمانٍ وأربعون ساعةً تصير يومين. */
    const go = (mode: Mode) => {
        const x = draft.mode === 'until' ? null : parseHoldHours(draft.mode === 'days' ? draft.days : draft.hours);
        const h = typeof x === 'number' ? (draft.mode === 'days' ? x * 24 : x) : null;
        put({ mode, ...(h !== null && mode === 'hours' ? { hours: String(h) } : {}), ...(h !== null && mode === 'days' ? { days: inDaysText(h) } : {}) });
    };
    const inDays = draft.mode === 'days';
    const typed = inDays ? draft.days : draft.hours;
    const unit = inDays ? 24 : 1;
    const step = (by: number) => {
        const x = parseHoldHours(typed), from = typeof x === 'number' ? x : inDays ? 0 : usual;
        const to = Math.max(Math.ceil(known.min / unit), Math.min(Math.floor(known.max / unit), by > 0 ? Math.floor(from) + 1 : Math.ceil(from) - 1));
        put(inDays ? { days: String(to) } : { hours: String(to) });
    };

    const topDays = Math.floor(known.max / 24);
    const quick: Array<{ value: string; text: string }> = inDays
        // وزرّان باسمٍ واحد لا يُعرضان معاً: ثلاثون يوماً وسقفُ واحدٍ وثلاثين كلاهما «شهر»
        ? [...QUICK_DAYS.filter((n) => n * 24 >= known.min && n < topDays && spanName(n, isRTL) !== spanName(topDays, isRTL)), ...(topDays > 0 ? [topDays] : [])]
            .map((n) => ({ value: String(n), text: spanName(n, isRTL) }))
        : [{ value: '', text: isRTL ? `مهلة تاكي (${takiWindow})` : `TAKI default (${takiWindow})` },
            ...QUICK_HOURS.filter((n) => n >= known.min && n <= known.max).map((n) => ({ value: String(n), text: windowLabel(n, isRTL) }))];

    const pill = (on: boolean): React.CSSProperties => ({
        padding: '9px 13px', minHeight: 40, borderRadius: 12, fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer',
        border: `1px solid ${on ? '#047857' : 'var(--border-color)'}`,
        background: on ? '#047857' : 'var(--body-bg)', color: on ? '#fff' : 'var(--text-primary)',
    });
    const modes: Array<[Mode, string]> = isRTL
        ? [['hours', 'بالساعات'], ['days', 'بالأيام'], ['until', 'بتاريخ ووقت']]
        : [['hours', 'Hours'], ['days', 'Days'], ['until', 'Date and time']];
    const day = riyadhMoment(draft.date, '12:00');
    const upTo = typeof asked === 'string' ? null : asked.until ?? (asked.hours === null ? takiUntil ?? now + usualTaki * HOUR_MS
        : Math.min(capAt ?? Infinity, now + Math.max(known.min, capAt === null ? Math.min(known.max, asked.hours) : asked.hours) * HOUR_MS));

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

            <div role="group" aria-label={isRTL ? 'كيف تحدّد المهلة' : 'How you set the window'}
                style={{ display: 'flex', gap: 4, marginTop: 14, padding: 4, borderRadius: 14, background: 'var(--gray-100)' }}>
                {modes.filter(([id]) => id !== 'until' || known.dates).map(([id, text]) => {
                    const on = draft.mode === id;
                    return (
                        <button key={id} type="button" aria-pressed={on} onClick={() => go(id)}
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
                            placeholder={inDays ? '' : (isRTL ? `فارغ = ${takiUntil === null ? takiWindow : 'مهلة تاكي'}` : `empty = ${takiUntil === null ? takiWindow : 'TAKI default'}`)} />
                        <button type="button" onClick={() => step(1)} aria-label={isRTL ? 'أكثر' : 'More'} style={{ ...pill(false), width: 48, fontSize: '1.1rem' }}>+</button>
                    </div>
                </>
            )}

            <div role="status" aria-live={dirty ? 'polite' : 'off'}  /* الوقتُ يمشي وحده: لا يُقرأ إلّا لمن يغيّر */
                style={{ marginTop: 12, padding: '11px 13px', borderRadius: 14, background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.35)', fontSize: '0.8rem', fontWeight: 800, lineHeight: 1.7, color: 'var(--text-primary)' }}>
                {upTo === null ? <>👉 {asked as string}</> : (
                    <>
                        {isRTL ? 'لو حجز مشترٍ الآن للاستلام من متجرك، يبقى طلبه محجوزاً له حتى ' : 'If a buyer books now to pick up from your store, their order stays held until '}
                        <span style={{ fontWeight: 900 }}>{momentLabel(upTo, isRTL)}</span>.
                    </>
                )}
            </div>
            {draft.mode === 'until' && (
                <div style={holdCard.hint}>
                    {isRTL
                        ? `كل طلب استلام جديد يبقى محجوزاً حتى هذا الموعد. وإن بقي عليه أقل من ${windowLabel(known.min, true, true)} أو مضى، تعود مهلة الطلبات الجديدة إلى ${followsDate ? 'مهلة تاكي' : windowLabel(usual, true, true)}.`
                        : `Every new pickup order stays held until that time. Once less than ${windowLabel(known.min, false)} remains, or it has passed, new orders go back to ${followsDate ? 'the TAKI default' : windowLabel(usual, false)}.`}
                </div>
            )}
            {known.passed !== null && draft.mode !== 'until' && (
                <div style={holdCard.hint}>
                    {known.passed > now
                        ? (isRTL ? `اقترب الموعد الذي حدّدته (${momentLabel(known.passed, true)})، فعادت مهلة الطلبات الجديدة إلى ${followsDate ? 'مهلة تاكي' : windowLabel(usual, true, true)}.`
                            : `The time you had set (${momentLabel(known.passed, false)}) is close, so new orders are back to ${followsDate ? 'the TAKI default' : windowLabel(usual, false)}.`)
                        : (isRTL ? `انتهى الموعد الذي حدّدته من قبل (${momentLabel(known.passed, true)}).` : `The time you had set (${momentLabel(known.passed, false)}) has passed.`)}
                </div>
            )}

            <div style={holdCard.hint}>
                {isRTL
                    ? `مهلة الاستلام ${range}. والمعمول به الآن: ${live !== null ? `حتى ${momentLabel(live, true)}` : followsDate ? takiWindow : cut ? `حتى ${momentLabel(capAt, true)}` : windowLabel(usual, true)}.`
                    : `The pickup window is ${range}. In effect now: ${live !== null ? `until ${momentLabel(live, false)}` : followsDate ? takiWindow : cut ? `until ${momentLabel(capAt, false)}` : windowLabel(usual, false)}.`}
            </div>
            <div style={holdCard.hint}>
                {isRTL
                    ? 'ملاحظة: التعديل يسري على الحجوزات الجديدة فقط — والحجوزات القائمة تبقى على المهلة التي وُعد بها المشتري.'
                    : 'Note: changes apply to new bookings only — existing ones keep the window the buyer was promised.'}
            </div>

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
                    rangeNote={isRTL ? `من ${dayLabel(first, true)} إلى ${dayLabel(last, true)}` : `From ${dayLabel(first, false)} to ${dayLabel(last, false)}`}
                    minDate={riyadhParts(first).date} maxDate={riyadhParts(last).date} />
            )}
        </div>
    );
};

export default PickupWindowCard;
