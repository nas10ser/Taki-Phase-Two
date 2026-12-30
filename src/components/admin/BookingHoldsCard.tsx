/**
 * BookingHoldsCard — بطاقةُ «⏳ مهلة الحجز» (v15.43، خرجت من `AdminTools`)
 * ═══════════════════════════════════════════════════════════════════════════
 * كانت داخل `AdminTools.tsx` وهو عند سقفه بالضبط، فلمّا احتاجت البطاقةُ حقلين
 * جديدين كان الصواب **تقليصاً حقيقياً** لا رفعَ السقف: خرجت البطاقةُ بكاملها
 * — حالتُها وجلبُها وحفظُها — فصار لها ملفٌّ يُقرأ في جلسةٍ واحدة.
 *
 * والحقولُ كلُّها في مفتاحٍ واحد (`platform_settings.booking_holds`):
 *   • استلام · توصيل — افتراضُ المنصّة، **ويجوز للتاجر تجاوزُه** (v15.43).
 *   • شبكةُ أمانِ الطلب المنطلق — سقفٌ لطلبٍ انطلق مندوبه ولم يُختم.
 *   • أقصى مهلة الاستلام · أقصى مهلة التوصيل — سقفُ المنصّة على اختيار التاجر (v15.43)، وصارا اثنين في v17.57:
 *     الاستلامُ يبلغ شهراً بأمر ناصر، ومخزونُ التوصيل لا يُحبس مثلَه.
 *   • مهلةُ الختم بلا كود — بالدقائق (v15.42).
 *
 * 🪤 والوحدةُ ليست واحدة: مهلةُ الختم **بالدقائق**، فلو ورث كلمةَ «ساعة» من
 *    البطاقة لقال المديرُ ١٠ وقصد دقائق فكُتبت ساعات — وهو خطأٌ لا يظهر إلا
 *    على طلبٍ حقيقيّ. فلكلّ حقلٍ وحدتُه ومداه نصّاً.
 * 🪤 ولا تُرسم الحقولُ قبل وصول قيمها: افتراضٌ معروضٌ ثمّ حفظٌ = كتابةُ رقمٍ
 *    افتراضيّ فوق رقمٍ حقيقيّ (درسُ لوحة الأدوات نفسِها).
 *
 * 🔴 v17.26 — **«1,5» كانت تُحفظ ١٥ ساعة.** الحقلُ كان `type="number"`، والمتصفّحُ
 *    يُرشّح ما يُكتب **قبل** أن يصل الكود (قِيس في v17.25، Chromium 158 بثلاث لغات
 *    وبلوحة جوّال): الفاصلةُ تسقط فـ«1,5» ⇒ «15»، والأرقامُ الهنديّة و«٫» لا تدخل
 *    أصلاً. فتغييرُ القارئ وحده لا يُصلح شيئاً — العلاجُ **نوعُ الحقل**: نصٌّ بلوحة
 *    أرقام (`inputMode="decimal"`) يقرؤه `parseHoldHours`، القارئُ الصارمُ نفسُه الذي
 *    تستعمله بطاقةُ التاجر: رقمٌ نظيفٌ أو رفضٌ برسالة، لا تخمين.
 * 🪤 وسماتُ `min`/`max`/`step` **لم تفرض شيئاً قطّ** على ما يُكتب: خارج نموذجٍ يُرسَل
 *    تُقيّد أزرارَ الزيادة وحدها وتضبط أعلامَ الصلاحية (قِيس v17.26، Chrome 158:
 *    «99999» تحت سقفٍ ٨٧٦٠ تصل كما هي، و«1.3» بخطوةِ واحدٍ كذلك). والمدى كان فحصاً
 *    صريحاً قبل v17.26 وبقي؛ **الجديدُ فحصُ الخطوة**: أرباعُ الساعة (`HOLD_HOUR_STEP`،
 *    والسببُ عنده) — والدقائقُ أعدادٌ صحيحة. ولكلّ رفضٍ رسالةٌ تقول السبب.
 * 🔴 v17.26 (المراجعة) — **ما لم يُمسّ يُكتب كما قُرئ، بلا فحص.** الحفظُ يكتب الحقولَ
 *    الستّة معاً، فقيمةٌ محفوظةٌ خارج قاعدة الحقل — ربعٌ لم يُفرض قبل اليوم، أو مدىً
 *    تقبله القاعدةُ أوسعَ من البطاقة (أرضيّةٌ حتى ربع ساعة · ختمٌ حتى يوم) — كانت إمّا
 *    تقفل حفظَ **أيّ** حقلٍ آخر برسالةٍ تلوم ما لم يكتبه المدير، وإمّا (عيبٌ أقدم)
 *    تُستبدل بالافتراض عند التحميل فيُكتب الافتراضُ فوقها — وهو بعينه «افتراضٌ فوق رقمٍ
 *    حقيقيّ» الذي تمنعه هذه الترويسة. ⇒ الفحصُ لما كُتب وحده، والشاذُّ يُعرض كما هو
 *    ومعه سطرٌ يقول لماذا، والغائبُ وحده افتراض.
 * 🔴 v17.58 (أمرُ ناصر) — **المدّةُ بالساعة أو اليوم أو الشهر أو السنة، ولا سقفَ على المدير**: «سواء شهر أو شهرين أو
 *    سنة أو إلى ما أريد». فالحقلُ رقمٌ ووحدة (`HoldSpanField`)، وصفّا الاستلام يقبلان تاريخاً أيضاً: «إلى وقتٍ أريده».
 *    🪤 وما يقبله الخادم يقوله هو (`taki_hold_limit`): القاعدةُ قبل هجرة v17.58 تقصّ ما فوق السنة بصمت ولا تعرف
 *    التاريخ. ولا علامةَ لذلك في الصفّ: صفحةٌ فُتحت قبل الهجرة تكتبه بلاها فتمحوها.
 *    🪤 ويُقرأ الصفُّ قبل كتابته: الهجرةُ تضيف سقفَ الاستلام والبطاقةُ مفتوحة، فحفظٌ من صورةٍ أقدم كان يمحوه.
 *    🪤 والسؤالُ قبل الحفظ عمّا تغيّر وحده، وأسئلةُ التوصيل حين يعمل التوصيل: كان من رفع سقفَ الاستلام يُسأل عن مندوب.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../services/supabaseClient';
import { writePlatformSetting } from '../../services/platformSettingWrite';
import { useApp } from '../../context/AppContext';
// v15.50 — كلُّ عبارةِ ساعاتٍ أو دقائقَ من هنا وحده (قاعدةُ v14.92).
// v17.26 — وقراءةُ الحقل كذلك: قارئٌ واحدٌ للبطاقتين (التاجر · المدير).
import {
    holdRangeLabel, minutesLabel, minutesLabelGen,
    HOLD_HOUR_STEP, onHoldStep, holdStepReason,
} from '../../utils/bookingHold';
import { HOUR_MS, momentLabel, riyadhParts, windowLabel } from '../../utils/pickupWindow';
import { SPAN_HOURS } from '../../utils/holdSpan';
import { lazyBoundary } from '../../utils/lazyBoundary';
import { DAY_END, draftCount, draftMoment, holdDraft, HoldSpanField, sameDraft, type HoldDraft, type HoldSaved, type HoldUnit } from './HoldSpanField';
import { AdmSection, AdmSkeleton, AdmError, AdmButton } from './ui';

const DualCalendarPicker = lazyBoundary(() => import('../DualCalendarPicker'));

type Key = 'minHold' | 'pickup' | 'delivery' | 'safety' | 'maxPickup' | 'maxHold' | 'selfClose';

interface FieldDef {
    key: Key;
    icon: string;
    label: string;
    unit: 'h' | 'min';
    min: number;
    /** للدقائق وحدها: حدُّ الساعات من الخادم. */
    max?: number;
    /** v17.26 — تُفحص بعد القراءة (`onHoldStep`)، ولا يفرضها المتصفّح: الحقلُ نصّيّ. */
    step: number;
    /** يقبل تاريخاً: بوقته، أو يوماً ينتهي بنهايته. */
    dates?: 'moment' | 'day';
    hint: string;
}

const FIELDS: readonly FieldDef[] = [
    // 🔴 v15.50 (أمرُ ناصر) — «أقلّ مدّةٍ يضعها التاجر ساعة»، وقابلةً لضبطه.
    //    وكانت ٠٫٢٥ مكتوبةً في خمسة أجسامٍ على القاعدة وأربعةِ مواضعَ هنا.
    { key: 'minHold', icon: '⏱', label: 'أقلّ ما يختاره التاجر', unit: 'h', min: 1, step: HOLD_HOUR_STEP,
      hint: 'أرضيّتُك على اختيار التاجر. مهلةٌ أقصر من ساعةٍ تُلغي طلبات عملاءٍ في الطريق إلى المتجر، فهذا هو الحدُّ الذي لا ينزل تحته. والقاعدةُ تفرضه، فلا يُكتب رقمُه في أيّ نصّ.' },
    { key: 'pickup', icon: '🏪', label: 'استلام من المتجر', unit: 'h', min: 1, step: HOLD_HOUR_STEP, dates: 'moment',
      hint: 'افتراضُ المنصّة. المخزون محبوس طوال المهلة، فالإطالة تعني بيعاً أقلّ. ويجوز للتاجر اختيار مهلةٍ أخرى من لوحته.' },
    { key: 'delivery', icon: '🚚', label: 'توصيل إلى العنوان', unit: 'h', min: 1, step: HOLD_HOUR_STEP,
      hint: 'افتراضُ المنصّة. التجهيز والطريق، وتتوقّف المهلة بمجرّد انطلاق المندوب. ويجوز للتاجر تغييرها.' },
    { key: 'safety', icon: '🛟', label: 'شبكة أمان الطلب المنطلق', unit: 'h', min: 1, step: HOLD_HOUR_STEP,
      hint: 'حدٌّ أقصى لطلبٍ انطلق مندوبه ولم يُغلقه التاجر — كي لا يُحبس المخزون للأبد. لا يملك التاجر تغييرها.' },
    { key: 'maxPickup', icon: '📅', label: 'أقصى مهلة الاستلام', unit: 'h', min: 1, step: HOLD_HOUR_STEP, dates: 'day',
      hint: 'سقفُك على مهلة الاستلام التي يختارها التاجر بالساعات أو بالأيام أو بتاريخٍ ووقت. اجعله ما تشاء: شهراً أو شهرين أو سنة. وعروض الموسم الجاري لا يبقى حجزها بعد آخر يومٍ فيه مهما طال السقف.' },
    { key: 'maxHold', icon: '🚧', label: 'أقصى مهلة التوصيل', unit: 'h', min: 1, step: HOLD_HOUR_STEP,
      hint: 'سقفُك على مهلة التوصيل التي يختارها التاجر. المشتري ينتظر طلباً لم يخرج بعد، والكمّية محبوسةٌ باسمه طوالها.' },
    // 🪤 والسقفُ ١٢٠ لا ١٤٤٠: مهلةُ الحجز نفسُها ساعتان افتراضاً، فرقمٌ أكبر
    //    منها يُقفل الميزةَ على المنصّة كلّها بلا أن يقول أحدٌ شيئاً.
    // 🪤 v17.26 — وكانت «**تأكيد التاجر**» في التلميح نجمتين حرفيّتين على الشاشة:
    //    التلميحُ نصٌّ خامّ لا Markdown.
    { key: 'selfClose', icon: '✅', label: 'قبل الختم بلا كود', unit: 'min', min: 0, max: 120, step: 1,
      hint: 'كم دقيقةً بعد تأكيد التاجر للطلب يظهر زرُّ «استلمت طلبي» للمشتري و«تم التسليم (بدون كود)» للتاجر، وصفرٌ يعني فوراً. وإن لم يؤكّد التاجر ظهر الزرّ في آخر هذه المدّة من المهلة، أو بعد ثلاثة أيامٍ من الحجز إن طالت المهلة، كي لا يبقى المشتري بلا مخرج. ومسحُ الكود فوريٌّ دائماً. ويجب أن تبقى هذه المدّة أقصرَ من «أقلّ ما يختاره التاجر».' },
];

/**
 * v17.26 — بماذا يخالف `x` قاعدةَ الحقل: المدى ثمّ الخطوة، أو `null`. مصدرٌ واحدٌ لرسالة
 * الحفظ ولسطر «المحفوظُ الآن…» تحت الحقل، فلا يحكمان بقاعدتين.
 */
type RuleBreak = 'range' | 'step' | null;
const ruleBreak = (f: FieldDef, x: number, top: number): RuleBreak =>
    x < f.min || x > top ? 'range' : onHoldStep(x, f.step) ? null : 'step';

/**
 * v17.26 — رسائلُ الرفض: تقول السببَ لا الحكمَ وحده، **وبوحدة الحقل** — كانت رسالةُ ما لا
 * يُقرأ واحدةً للستّة، فتنصح حقلَ الدقائق بكتابة الكسر ثمّ يرفضه فحصُ الخطوة بعدها.
 * 🪤 و«بين» تجرّ (درسُ v17.25): `holdRangeLabel` و`minutesLabelGen` لا الصيغتان المرفوعتان.
 */
const unreadableMessage = (f: FieldDef): string => (f.unit === 'h'
    ? `⚠️ «${f.label}»: اكتب رقماً واضحاً — الكسرُ بنقطةٍ أو فاصلة، وبلا فاصلةٍ للآلاف.`
    : `⚠️ «${f.label}»: اكتب عدداً صحيحاً من الدقائق.`);
const breakMessage = (f: FieldDef, why: Exclude<RuleBreak, null>, top: number, unit: HoldUnit): string => (why === 'range'
    ? `⚠️ «${f.label}» يجب أن تكون ${f.unit === 'h' ? holdRangeLabel(f.min, top, true)
        : `بين ${minutesLabelGen(f.min, true)} و${minutesLabelGen(top, true)}`}.`
    : f.unit !== 'h' ? `⚠️ «${f.label}» عددٌ صحيحٌ من الدقائق، بلا كسر.`
        : unit === 'hour' ? `⚠️ «${f.label}» تُضبط ${holdStepReason(true)}`
            : `⚠️ «${f.label}»: اكتب العددَ كاملاً أو بنصف، ولمدّةٍ أدقّ اختر وحدةً أصغر.`);
/** v17.26 — سطرُ القيمة المحفوظة التي تخالف القاعدة ولم تُمسّ: لا رقمَ فيه، والقيمةُ في الحقل. */
const storedNote = (f: FieldDef, why: Exclude<RuleBreak, null>): string =>
    `⚠️ المحفوظُ الآن ${why === 'range' ? 'خارج مدى هذا الحقل'
        : f.unit === 'h' ? 'ليس بالساعة وأرباعها' : 'ليس عدداً صحيحاً من الدقائق'}، ويبقى كما هو ما لم تكتب غيره.`;

/** ما تحمله القاعدةُ من السقف قبل هجرة v17.58: سنة. */
const YEAR_LIMIT = SPAN_HOURS.year;
/** افتراضٌ أطولُ من شهرٍ يُسأل عنه مرّةً بتاريخه: ما يُحجز به يحتفظ بموعده، فلا يُسترجع. */
const LONG_DEFAULT = 31 * SPAN_HOURS.day;
/** خادمُ v17.58 يعدّ شبكةَ الأمان من انطلاق المندوب، وما قبله من موعد الطلب. */
const SAFETY_HINT = 'تُعدّ من انطلاق المندوب: حدٌّ أقصى لطلبٍ خرج للتوصيل ولم يُغلقه التاجر، كي لا يُحبس المخزون للأبد. لا يملك التاجر تغييرها.';

const DEFAULTS: Record<Key, number> = { minHold: 1, pickup: 2, delivery: 6, safety: 72, maxPickup: 744, maxHold: 72, selfClose: 10 };
const JSON_KEY: Record<Key, string> = {
    minHold: 'min_hold_hours',
    pickup: 'pickup_hours', delivery: 'delivery_hours', safety: 'in_progress_hours',
    maxPickup: 'max_pickup_hours', maxHold: 'max_hold_hours', selfClose: 'self_close_minutes',
};
const UNTIL_KEY: Partial<Record<Key, string>> = { pickup: 'pickup_until', maxPickup: 'max_pickup_until' };

type Row = Record<string, unknown>;
/** ما على الخادم: الصفُّ كما هو، وما يعنيه لكلّ خانة، وأطولُ ما يقبله (`null` لخادمٍ قبل v17.58). */
interface Server { raw: Row; saved: Record<Key, HoldSaved>; limit: number | null }

const num = (x: unknown): number | null => {
    const n = typeof x === 'number' ? x : parseFloat(String(x ?? ''));
    return Number.isFinite(n) ? n : null;
};
const readServer = async (): Promise<Server | string> => {
    const [row, top] = await Promise.all([
        supabase.from('platform_settings').select('value').eq('key', 'booking_holds').maybeSingle(),
        supabase.rpc('taki_hold_limit'),
    ]);
    if (row.error) return row.error.message;
    // دالّةٌ غيرُ موجودة خادمٌ لم تصله الهجرة؛ وما عداها تعذُّرٌ يُقال
    if (top.error && top.error.code !== 'PGRST202') return top.error.message;
    const v: unknown = row.data?.value, raw = (v && typeof v === 'object' ? v : {}) as Row, saved = {} as Record<Key, HoldSaved>;
    for (const f of FIELDS) {
        // 🔴 v17.26 (المراجعة) — المحفوظُ يُعرض كما هو ولو خالف قاعدةَ الحقل (السببُ في الترويسة)، والغائبُ وحده افتراض.
        saved[f.key] = { n: num(raw[JSON_KEY[f.key]]) ?? DEFAULTS[f.key], until: null };
        const until = num(raw[UNTIL_KEY[f.key] ?? '']);
        // وموعدٌ بقي عليه أقلُّ من الأرضيّة لا يسري: هكذا تقرؤه القاعدة
        if (until !== null && until >= Date.now() + saved.minHold.n * HOUR_MS) saved[f.key].until = until;
    }
    return { raw, saved, limit: top.error ? null : num(top.data) };
};
/** والمفاتيحُ مرتّبة: القاعدةُ تعيدها بغير ترتيب ما كُتب. */
const print = (raw: Row): string => JSON.stringify(Object.keys(raw).sort().map((k) => [k, raw[k]]));
const draftsOf = (saved: Record<Key, HoldSaved>): Record<Key, HoldDraft> => {
    const next = {} as Record<Key, HoldDraft>;
    for (const f of FIELDS) next[f.key] = holdDraft(saved[f.key], f.unit === 'min');
    return next;
};

export const BookingHoldsCard: React.FC = () => {
    const { customAlert, customConfirm, platformSettings } = useApp();
    const deliveryOn = platformSettings.deliveryEnabled;
    const [vals, setVals] = useState<Record<Key, HoldDraft> | null>(null);
    const [server, setServer] = useState<Server | null>(null);
    const [loading, setLoading] = useState(true);
    const [err, setErr] = useState('');
    const [saving, setSaving] = useState(false);
    const [picking, setPicking] = useState<Key | null>(null);

    const show = (s: Server) => { setServer(s); setVals(draftsOf(s.saved)); };
    const load = useCallback(async () => {
        setLoading(true); setErr('');
        const s = await readServer();
        if (typeof s === 'string') setErr(s); else show(s);
        setLoading(false);
    }, []);
    useEffect(() => { void load(); }, [load]);

    const knowsDates = !!server && server.limit !== null, limit = server?.limit || YEAR_LIMIT;
    // 🪤 v17.57 — قبل هجرته يحكم السقفُ الواحدُ المهلتين، فخانةٌ لسقف الاستلام تَعِد بما لا يُطبَّق. والواحدُ يحمل اسمَ ما يفعله.
    const twoTops = !!server && (knowsDates || JSON_KEY.maxPickup in server.raw);
    const fields = FIELDS.filter((f) => f.key !== 'maxPickup' || twoTops).map((f) => (f.key === 'safety' && knowsDates ? { ...f, hint: SAFETY_HINT } : f.key !== 'maxHold' || twoTops ? f : {
        ...f, label: 'أقصى ما يختاره التاجر',
        hint: 'سقفُك على المهلة التي يختارها التاجر، للاستلام والتوصيل معاً. اجعله ما تشاء: شهراً أو شهرين أو سنة. والكمّية محبوسةٌ باسم المشتري طوالها.',
    }));
    const topOf = (f: FieldDef): number => f.max ?? limit;

    // v17.26 — يُحفظ ما كُتب كما هو («١٫٥» تبقى «١٫٥» تحت يد المدير)، والقراءةُ عند الحفظ.
    const set = (k: Key, part: Partial<HoldDraft>) =>
        setVals(prev => (prev ? { ...prev, [k]: { ...prev[k], ...part } } : prev));

    // v17.26 (المراجعة) — حقلٌ لم يُمسّ: هو نفسُه ما قُرئ (أو ما كُتب في آخر حفظ).
    const untouched = (f: FieldDef): boolean => !!vals && !!server && sameDraft(vals[f.key], holdDraft(server.saved[f.key], f.unit === 'min'));
    // ومحفوظٌ يخالف القاعدةَ ولم يُمسّ: سطرٌ تحت الحقل يقول لماذا — يُقال ولا يُستبدل.
    const noteFor = (f: FieldDef): string | null => {
        const was = server?.saved[f.key], why = was && was.until === null && untouched(f) ? ruleBreak(f, was.n, topOf(f)) : null;
        return why && storedNote(f, why);
    };

    /** ما على الخادم الآن. و`null` وقد قيل لماذا: لم يُقرأ، أو غيّره أحدٌ بعد أن فُتحت الصفحة. */
    const unchanged = async (was: Server): Promise<Server | null> => {
        const fresh = await readServer();
        if (typeof fresh === 'string') { await customAlert('❌ ' + fresh); return null; }
        if (fresh.limit === was.limit && print(fresh.raw) === print(was.raw)) return fresh;
        show(fresh);
        await customAlert('تغيّرت هذه المهل على الخادم بعد أن فتحت الصفحة، فعُرضت لك كما هي الآن ولم يُحفظ شيء. راجعها ثم احفظ.');
        return null;
    };

    const attempt = async () => {
        if (!vals || !server || !(await unchanged(server))) return;
        const now = Date.now(), want = {} as Record<Key, HoldSaved>;
        for (const f of fields) {
            const d = vals[f.key], was = server.saved[f.key];
            // 🔴 v17.26 (المراجعة) — ما لم يُمسّ يُكتب كما قُرئ، بلا فحص (السببُ في الترويسة).
            if (untouched(f)) { want[f.key] = was; continue; }
            if (d.unit === 'date') {
                const at = draftMoment(d);
                if (at === null) { await customAlert(`⚠️ «${f.label}»: اختر التاريخ${f.dates === 'moment' ? ' والوقت' : ''}.`); return; }
                if (at < now + want.minHold.n * HOUR_MS) {
                    await customAlert(`⚠️ «${f.label}»: اختر موعداً بعد ${windowLabel(want.minHold.n, true, true)} من الآن على الأقل.`);
                    return;
                }
                want[f.key] = { n: was.n, until: at };
                continue;
            }
            // 🔴 v17.26 — رقمٌ نظيفٌ أو رفض (السببُ في الترويسة): كان `parseFloat` يقف عند
            //    «٫» و«,» فـ«١٫٥» ⇒ ١، والحقلُ نفسُه كان يُحوّل «1,5» إلى «15» قبله.
            const x = draftCount(d);
            if (x == null) {   // فارغ (`null`) أو غيرُ مقروء (`undefined`)
                await customAlert(unreadableMessage(f));
                return;
            }
            const why = ruleBreak(f, x, topOf(f));
            if (why) {
                await customAlert(breakMessage(f, why, topOf(f), d.unit));
                return;
            }
            want[f.key] = { n: x, until: null };
        }
        if (!twoTops) want.maxPickup = want.maxHold;
        const changed = (...keys: Key[]): boolean => fields.some((f) => keys.includes(f.key) && !untouched(f));
        /** كم ساعةً تعنيه الخانةُ من الآن، وكيف تُقال. */
        const reach = (k: Key): number => { const { n, until } = want[k]; return until === null ? n : (until - now) / HOUR_MS; };
        const say = (k: Key): string => { const { n, until } = want[k]; return until === null ? windowLabel(n, true) : `حتى ${momentLabel(until, true)}`; };
        // التوصيل أقصر من الاستلام وعدٌ أقلّ لطلبٍ طريقُه أطول — نسأل ولا نمنع. ومهلةُ استلامٍ تزيد على يومٍ راحةٌ للمشتري لا قياسٌ لطريق المندوب.
        if (deliveryOn && changed('delivery', 'pickup') && reach('pickup') <= 24 && want.delivery.n < reach('pickup') && !(await customConfirm(
            `⚠️ مهلة التوصيل (${say('delivery')}) أقصر من مهلة الاستلام (${say('pickup')}).\nطلب التوصيل يحتاج تجهيزاً وطريقاً، فالأقصر يُلغي طلبات صحيحة.\n\nهل تريد الحفظ رغم ذلك؟`))) return;
        // 🔴 v15.49 — القياسُ على **أطولِ مهلةِ توصيلٍ ممكنة** لا على افتراضك: التاجر
        //    يختار حتى `maxHold`، فمقارنةٌ بـ`delivery` (٦) تسكت عن ضبطٍ (٧٢
        //    و٧٢) حمايتُه صفر. و«يساوي» مثلُ «أقصر» — الفرقُ هو الهامشُ نفسه.
        //    والقاعدةُ تضمن ساعةً بعد مهلة كلِّ طلبٍ على الأقلّ، فالتحذيرُ عن
        //    ضيق الهامش لا عن إلغاءٍ صار مستحيلاً.
        const longest: Key = want.delivery.n > want.maxHold.n ? 'delivery' : 'maxHold';
        if (deliveryOn && !knowsDates && changed('safety', 'delivery', 'maxHold') && want.safety.n <= want[longest].n && !(await customConfirm(
            `⚠️ شبكة الأمان (${say('safety')}) لا تتجاوز أطولَ مهلةِ توصيلٍ ممكنة (${say(longest)}).\nفلن يبقى للطلب المنطلق إلا الحدُّ الأدنى الذي تضمنه القاعدة: ساعةٌ واحدة بعد انتهاء مهلته.\n\nهل تريد الحفظ رغم ذلك؟`))) return;
        // 🪤 وسقفُ التاجر أقصرُ من افتراضك يعني متجراً لا يستطيع أن يبلغ
        //    افتراضَك نفسَه — والقاعدة تقصّ اختيارَه عنده، فيبدو الافتراضُ كذباً.
        for (const [name, top, usual, mine] of [
            ['الاستلام', 'maxPickup', 'pickup', changed('pickup', twoTops ? 'maxPickup' : 'maxHold')], ['التوصيل', 'maxHold', 'delivery', deliveryOn && changed('delivery', 'maxHold')],
        ] as const) {
            if (mine && reach(top) < reach(usual) && !(await customConfirm(
                `⚠️ ${twoTops ? `أقصى مهلة ${name}` : '«أقصى ما يختاره التاجر»'} (${say(top)}) أقصر من افتراضك (${say(usual)}).\nالتاجر الذي يريد مهلةً كافتراضك لن يستطيع اختيارها.\n\nهل تريد الحفظ رغم ذلك؟`))) return;
        }

        for (const [k, kind] of [['pickup', 'استلام'], ...(deliveryOn ? [['delivery', 'توصيل']] : [])] as Array<[Key, string]>) {
            // 🪤 وافتراضٌ دون الأرضيّة لا يُطبَّق: ترفعه القاعدةُ إليها، فيُقال له ما سيسري
            if (changed(k, 'minHold') && reach(k) < want.minHold.n && !(await customConfirm(
                `⚠️ مهلة ال${kind} (${say(k)}) أقصر من أقل ما يختاره التاجر (${say('minHold')}).\nفالمتجر الذي لم يحدد مهلته يُطبَّق عليه الأقل: ${say('minHold')}.\n\nهل تريد الحفظ؟`))) return;
            if (changed(k) && reach(k) > LONG_DEFAULT && !(await customConfirm(
                `كل طلب ${kind} يؤخذ الآن من متجر لم يحدد مهلته يبقى محجوزاً حتى ${momentLabel(now + reach(k) * HOUR_MS, true)}، وكميته خارج البيع طوال ذلك.\nولو قصّرت المهلة لاحقاً بقيت تلك الطلبات على موعدها.\n\nهل تريد الحفظ؟`))) return;
        }

        // 🔴 v15.46 — مهلةُ الختم تُقاس بالدقائق والمهلةُ بالساعات. فكلُّ قيمةٍ
        //    تقترب من **أرضيّة** مهلة التاجر تُفرّغ نافذةَ المتاجر الواقفة عليها
        //    إلى الدقيقة الواحدة التي يضمنها السقف. نسأل ولا نمنع — القرارُ قرارُه.
        // 🔴 v15.50 — والعتبةُ تُحسب من الأرضيّة المضبوطة لا من رقمٍ جامد: كانت
        //    ١٤ دقيقةً مكتوبةً بحساب ربع ساعة، فبدّلها ناصرٌ إلى ساعةٍ فصار
        //    الإنذارُ يصرخ على قيمٍ آمنة ويسكت عمّا يجب.
        const seal = want.selfClose.n;
        if (changed('selfClose', 'minHold') && seal >= Math.round(want.minHold.n * 60) - 1 && !(await customConfirm(
            `⚠️ «قبل الختم بلا كود» = ${minutesLabel(seal, true)}، وأقصرُ مهلةٍ يملك التاجرُ اختيارها ${say('minHold')}.\n`
            + `في تلك المتاجر لن يبقى للمشتري إلا دقيقةٌ واحدة ليضغط «استلمت طلبي».\n\nهل تريد الحفظ رغم ذلك؟`))) return;
        // ومثلُها لو تجاوزت افتراضَ المنصّة نفسَه.
        if (changed('selfClose', 'pickup') && seal >= reach('pickup') * 60 && !(await customConfirm(
            `⚠️ «قبل الختم بلا كود» (${minutesLabel(seal, true)}) أطولُ من مهلة الاستلام نفسِها (${say('pickup')}).\n`
            + `الزرُّ لن يُفتح إلا قبل انتهاء الطلب بدقيقة.\n\nهل تريد الحفظ رغم ذلك؟`))) return;
        // والأرضيّةُ فوق السقف تقلب المدى فيُرفض كلُّ رقمٍ يكتبه التاجر.
        const lower: Key = reach('maxPickup') < want.maxHold.n ? 'maxPickup' : 'maxHold';
        if (want.minHold.n > reach(lower)) {
            await customAlert(`⚠️ أقلُّ ما يختاره التاجر (${say('minHold')}) أطولُ من أقصاه (${say(lower)}) — فلا رقمَ يستطيع اختياره. صحّح أحدهما.`);
            return;
        }

        // 🪤 والصفُّ يُكتب فوق ما قُرئ الآن: الحفظُ يستبدل الكائنَ كلَّه، فأيُّ مفتاحٍ يضيفه إصدارٌ لاحق كان يُمحى بصمت.
        //    والقراءةُ هنا لا قبل الأسئلة: قد تبقى نافذةُ السؤال مفتوحةً دقائق ويحفظ مديرٌ آخر أثناءها.
        const fresh = await unchanged(server);
        if (!fresh) return;
        const raw: Row = { ...fresh.raw };
        for (const f of fields) {
            raw[JSON_KEY[f.key]] = want[f.key].n;
            const until = UNTIL_KEY[f.key];
            if (until && knowsDates) raw[until] = want[f.key].until;
        }
        const e = await writePlatformSetting('booking_holds', raw, 'مهلة الحجز: الاستلام · التوصيل · شبكة الأمان · أرضيّة وسقف اختيار التاجر · مهلة الختم بلا كود');
        if (e) { await customAlert('❌ ' + e); return; }
        // 🔴 v17.26 (المراجعة) — المحفوظُ الآن ما كُتب: وإلّا عُدّ نصُّ القيمة **القديمة**
        //    «لم يُمسّ» فكُتب بلا فحص لو أعاده المديرُ بيده بعد الحفظ.
        const saved = { ...server.saved, ...want };
        setServer({ ...server, raw, saved });
        // والخاناتُ بالصيغة التي تُفتح بها غداً (30 يوماً تصير شهراً)، وما كتبه وهي تُحفظ يبقى تحت يده.
        setVals((cur) => {
            const next = { ...(cur ?? vals) };
            for (const f of fields) if (sameDraft(next[f.key], vals[f.key])) next[f.key] = holdDraft(saved[f.key], f.unit === 'min');
            return next;
        });
        // 🪤 v15.50 — كانت هذه السطورُ تصنع «${n} ساعة» بيدها، فتطبع «2 ساعة»
        //    مكان «ساعتان» و«6 ساعة» مكان «6 ساعات» و«10 دقيقة» مكان «10 دقائق»
        //    — ثلاثةُ أخطاءٍ نحويّة حيّة. والمحرّكُ واحدٌ (`arPlural`) بقاعدة v14.92.
        await customAlert(
            `✅ تم الحفظ — استلام ${say('pickup')} · توصيل ${say('delivery')} · شبكة أمان ${say('safety')}`
            // 🪤 v17.26 — و«بين» تجرّ (درسُ v17.25): كانت `holdLabel` فتقول «بين ساعتان» عند أرضيّةِ ساعتين.
            + `\nواختيارُ التاجر: الاستلام ${want.maxPickup.until === null ? holdRangeLabel(want.minHold.n, want.maxPickup.n, true) : say('maxPickup')} · والتوصيل ${holdRangeLabel(want.minHold.n, want.maxHold.n, true)}`
            + `\nوالختم بلا كود بعد ${minutesLabelGen(seal, true)} من تأكيد التاجر.`
            + `\nيسري على الطلبات الجديدة فوراً.`);
    };
    const save = async () => {
        setSaving(true);
        try { await attempt(); } finally { setSaving(false); }
    };

    return (
        <AdmSection
            title="مهلة الحجز"
            icon="⏳"
            desc="كم يبقى الطلب محجوزاً قبل أن يُلغى تلقائياً وتعود الكمّية للبيع. هذه افتراضات المنصّة — ولكلّ تاجرٍ أن يحدّد مهلته من لوحته."
            collapsible
            defaultOpen={false}
        >
            {loading ? <AdmSkeleton rows={3} height={92} /> : err || !vals ? (
                <AdmError message="لم تصل المهل الحالية — لا تُعرض الحقول حتى لا تُحفظ أرقامٌ افتراضية فوق الحقيقية." onRetry={load} />
            ) : (
                <>
                    <p style={{ fontSize: '.78rem', lineHeight: 1.85, color: 'var(--adm-fg-2)', margin: '0 0 12px' }}>
                        يسري فوراً على الطلبات الجديدة، ويتغيّر معه نصّ ورقة الحجز وصفحات الشروط والاسترداد والأسئلة الشائعة والبوتان في اللحظة نفسها.
                        <br />
                        <strong style={{ color: 'var(--adm-fg)' }}>ولا يمسّ الطلبات القائمة</strong> — كل طلبٍ يحتفظ بالمهلة التي وُعد بها وقت حجزه.
                        <br />
                        <strong style={{ color: 'var(--adm-fg)' }}>والتاجر يملك تجاوز الاستلام والتوصيل</strong> من «سياسة الاسترداد والاستبدال وشروط متجرك» و«خدمة التوصيل» — وما تضبطه هنا هو ما يسري على كل متجر لم يختر.
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
                        {fields.map((f) => {
                            const d = vals[f.key], x = draftCount(d);
                            return (
                                <HoldSpanField key={f.key} icon={f.icon} label={f.label} hint={f.hint} draft={d} note={noteFor(f)}
                                    after={server?.saved[f.key].n ?? DEFAULTS[f.key]} valid={typeof x === 'number' && ruleBreak(f, x, topOf(f)) === null}
                                    dates={knowsDates ? f.dates : null} onPickDate={() => setPicking(f.key)}
                                    onChange={(part) => set(f.key, f.dates === 'day' ? { ...part, time: DAY_END } : part)} />
                            );
                        })}
                    </div>
                    {picking && (
                        <DualCalendarPicker isOpen isRTL onClose={() => setPicking(null)} onSelect={({ gregorian }) => set(picking, { date: gregorian })}
                            currentGregorian={vals[picking].date || undefined} heading={picking === 'pickup' ? 'اختر آخر يوم للاستلام' : 'اختر آخر يوم يبلغه التاجر'}
                            rangeNote="" minDate={riyadhParts(Date.now()).date} maxDate={riyadhParts(Date.now() + limit * HOUR_MS).date} />
                    )}
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                        <AdmButton variant="primary" onClick={save} disabled={saving}>
                            {saving ? 'جاري الحفظ...' : '💾 حفظ المهل'}
                        </AdmButton>
                    </div>
                </>
            )}
        </AdmSection>
    );
};

export default BookingHoldsCard;
