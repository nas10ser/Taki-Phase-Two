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
 */
import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../services/supabaseClient';
import { writePlatformSetting } from '../../services/platformSettingWrite';
import { useApp } from '../../context/AppContext';
// v15.50 — كلُّ عبارةِ ساعاتٍ أو دقائقَ من هنا وحده (قاعدةُ v14.92).
// v17.26 — وقراءةُ الحقل كذلك: قارئٌ واحدٌ للبطاقتين (التاجر · المدير).
import {
    holdLabel, holdRangeLabel, minutesLabel, minutesLabelGen, parseHoldHours,
    HOLD_HOUR_STEP, onHoldStep, holdStepReason,
} from '../../utils/bookingHold';
import { windowLabel } from '../../utils/pickupWindow';
import { AdmSection, AdmSkeleton, AdmError, AdmButton } from './ui';

type Key = 'minHold' | 'pickup' | 'delivery' | 'safety' | 'maxPickup' | 'maxHold' | 'selfClose';

interface FieldDef {
    key: Key;
    icon: string;
    label: string;
    unit: 'h' | 'min';
    min: number;
    max: number;
    /** v17.26 — تُفحص بعد القراءة (`onHoldStep`)، ولا يفرضها المتصفّح: الحقلُ نصّيّ. */
    step: number;
    hint: string;
}

const FIELDS: readonly FieldDef[] = [
    // 🔴 v15.50 (أمرُ ناصر) — «أقلّ مدّةٍ يضعها التاجر ساعة»، وقابلةً لضبطه.
    //    وكانت ٠٫٢٥ مكتوبةً في خمسة أجسامٍ على القاعدة وأربعةِ مواضعَ هنا.
    { key: 'minHold', icon: '⏱', label: 'أقلّ ما يختاره التاجر', unit: 'h', min: 1, max: 8760, step: HOLD_HOUR_STEP,
      hint: 'أرضيّتُك على اختيار التاجر. مهلةٌ أقصر من ساعةٍ تُلغي طلبات عملاءٍ في الطريق إلى المتجر، فهذا هو الحدُّ الذي لا ينزل تحته. والقاعدةُ تفرضه، فلا يُكتب رقمُه في أيّ نصّ.' },
    { key: 'pickup', icon: '🏪', label: 'استلام من المتجر', unit: 'h', min: 1, max: 8760, step: HOLD_HOUR_STEP,
      hint: 'افتراضُ المنصّة. المخزون محبوس طوال المهلة، فالإطالة تعني بيعاً أقلّ. ويجوز للتاجر اختيار مهلةٍ أخرى من لوحته.' },
    { key: 'delivery', icon: '🚚', label: 'توصيل إلى العنوان', unit: 'h', min: 1, max: 8760, step: HOLD_HOUR_STEP,
      hint: 'افتراضُ المنصّة. التجهيز والطريق، وتتوقّف المهلة بمجرّد انطلاق المندوب. ويجوز للتاجر تغييرها.' },
    { key: 'safety', icon: '🛟', label: 'شبكة أمان الطلب المنطلق', unit: 'h', min: 1, max: 8760, step: HOLD_HOUR_STEP,
      hint: 'حدٌّ أقصى لطلبٍ انطلق مندوبه ولم يُغلقه التاجر — كي لا يُحبس المخزون للأبد. لا يملك التاجر تغييرها.' },
    { key: 'maxPickup', icon: '📅', label: 'أقصى مهلة الاستلام', unit: 'h', min: 1, max: 8760, step: HOLD_HOUR_STEP,
      hint: 'سقفُك على مهلة الاستلام التي يختارها التاجر بالساعات أو بالأيام أو بتاريخٍ ووقت. وتُكتب هنا بالساعات.' },
    { key: 'maxHold', icon: '🚧', label: 'أقصى مهلة التوصيل', unit: 'h', min: 1, max: 8760, step: HOLD_HOUR_STEP,
      hint: 'سقفُك على مهلة التوصيل التي يختارها التاجر. المشتري ينتظر طلباً لم يخرج بعد، والكمّية محبوسةٌ باسمه طوالها.' },
    // 🪤 والسقفُ ١٢٠ لا ١٤٤٠: مهلةُ الحجز نفسُها ساعتان افتراضاً، فرقمٌ أكبر
    //    منها يُقفل الميزةَ على المنصّة كلّها بلا أن يقول أحدٌ شيئاً.
    // 🪤 v17.26 — وكانت «**تأكيد التاجر**» في التلميح نجمتين حرفيّتين على الشاشة:
    //    التلميحُ نصٌّ خامّ لا Markdown.
    { key: 'selfClose', icon: '✅', label: 'قبل الختم بلا كود', unit: 'min', min: 0, max: 120, step: 1,
      hint: 'بالدقائق، ويجب أن تبقى أقصرَ من أقصر مهلةِ حجزٍ يستطيع التاجرُ اختيارها (الصفُّ الأوّل أعلاه). و٠ تعني بلا مهلة: الزرُّ يُفتح فوراً. كم بعد تأكيد التاجر لاستلام الطلب قبل أن يظهر «استلمت طلبي» للمشتري و«تم التسليم بدون كود» للتاجر. وإن لم يؤكّد التاجر، يُفتح الزرّ في آخر هذه المدّة من المهلة كي لا يبقى المشتري بلا مخرج. ومسحُ الكود فوريٌّ دائماً. و٠ تُعطّل المهلة.' },
];

/**
 * v17.26 — بماذا يخالف `x` قاعدةَ الحقل: المدى ثمّ الخطوة، أو `null`. مصدرٌ واحدٌ لرسالة
 * الحفظ ولسطر «المحفوظُ الآن…» تحت الحقل، فلا يحكمان بقاعدتين.
 */
type RuleBreak = 'range' | 'step' | null;
const ruleBreak = (f: FieldDef, x: number): RuleBreak =>
    x < f.min || x > f.max ? 'range' : onHoldStep(x, f.step) ? null : 'step';

/**
 * v17.26 — رسائلُ الرفض: تقول السببَ لا الحكمَ وحده، **وبوحدة الحقل** — كانت رسالةُ ما لا
 * يُقرأ واحدةً للستّة، فتنصح حقلَ الدقائق بكتابة الكسر ثمّ يرفضه فحصُ الخطوة بعدها.
 * 🪤 و«بين» تجرّ (درسُ v17.25): `holdRangeLabel` و`minutesLabelGen` لا الصيغتان المرفوعتان.
 */
const unreadableMessage = (f: FieldDef): string => (f.unit === 'h'
    ? `⚠️ «${f.label}»: اكتب رقماً واضحاً — الكسرُ بنقطةٍ أو فاصلة، وبلا فاصلةٍ للآلاف.`
    : `⚠️ «${f.label}»: اكتب عدداً صحيحاً من الدقائق.`);
const breakMessage = (f: FieldDef, why: Exclude<RuleBreak, null>): string => (why === 'range'
    ? `⚠️ «${f.label}» يجب أن تكون ${f.unit === 'h' ? holdRangeLabel(f.min, f.max, true)
        : `بين ${minutesLabelGen(f.min, true)} و${minutesLabelGen(f.max, true)}`}.`
    : f.unit === 'h' ? `⚠️ «${f.label}» تُضبط ${holdStepReason(true)}`
        : `⚠️ «${f.label}» عددٌ صحيحٌ من الدقائق، بلا كسر.`);
/** v17.26 — سطرُ القيمة المحفوظة التي تخالف القاعدة ولم تُمسّ: لا رقمَ فيه، والقيمةُ في الحقل. */
const storedNote = (f: FieldDef, why: Exclude<RuleBreak, null>): string =>
    `⚠️ المحفوظُ الآن ${why === 'range' ? 'خارج مدى هذا الحقل'
        : f.unit === 'h' ? 'ليس بالساعة وأرباعها' : 'ليس عدداً صحيحاً من الدقائق'}، ويبقى كما هو ما لم تكتب غيره.`;

const DEFAULTS: Record<Key, number> = { minHold: 1, pickup: 2, delivery: 6, safety: 72, maxPickup: 744, maxHold: 72, selfClose: 10 };
const JSON_KEY: Record<Key, string> = {
    minHold: 'min_hold_hours',
    pickup: 'pickup_hours', delivery: 'delivery_hours', safety: 'in_progress_hours',
    maxPickup: 'max_pickup_hours', maxHold: 'max_hold_hours', selfClose: 'self_close_minutes',
};

export const BookingHoldsCard: React.FC = () => {
    const { customAlert, customConfirm } = useApp();
    const [vals, setVals] = useState<Record<Key, string> | null>(null);
    // 🔴 v17.26 (المراجعة) — المحفوظُ كما قُرئ: حقلٌ نصُّه نصُّ قيمته لم يُمسّ، فيُكتب كما هو.
    const [stored, setStored] = useState<Record<Key, number> | null>(null);
    // 🪤 ويُحتفظ بالصفّ كما هو: الحفظُ يستبدل الكائنَ كلَّه، فأيُّ مفتاحٍ
    //    يضيفه إصدارٌ لاحق كان يُمحى بصمت عند أوّل حفظٍ للمدير.
    const [rawValue, setRawValue] = useState<Record<string, unknown>>({});
    const [loading, setLoading] = useState(true);
    const [err, setErr] = useState('');
    const [saving, setSaving] = useState(false);
    // 🪤 v17.57 — سقفُ الاستلام تكتبه الهجرةُ في الصفّ: قبلها يحكم السقفُ الواحدُ المهلتين، فحقلٌ له يَعِد بما لا يُطبَّق.
    const twoTops = JSON_KEY.maxPickup in rawValue;
    const fields = FIELDS.filter((f) => f.key !== 'maxPickup' || twoTops);

    const load = useCallback(async () => {
        setLoading(true); setErr('');
        const { data, error } = await supabase
            .from('platform_settings').select('value').eq('key', 'booking_holds').maybeSingle();
        if (error) { setErr(error.message); setLoading(false); return; }
        const v = (data?.value ?? {}) as any;
        setRawValue(v && typeof v === 'object' ? v : {});
        const next = {} as Record<Key, string>;
        const nums = {} as Record<Key, number>;
        for (const f of FIELDS) {
            const raw = v[JSON_KEY[f.key]];
            const n = typeof raw === 'number' ? raw : parseFloat(String(raw ?? ''));
            // 🔴 v17.26 (المراجعة) — المحفوظُ يُعرض كما هو ولو خالف قاعدةَ الحقل (السببُ في
            //    الترويسة)، والغائبُ وحده يُعرض افتراضاً.
            nums[f.key] = Number.isFinite(n) ? n : DEFAULTS[f.key];
            next[f.key] = String(nums[f.key]);
        }
        setVals(next); setStored(nums); setLoading(false);
    }, []);
    useEffect(() => { load(); }, [load]);

    // v17.26 — يُحفظ ما كُتب كما هو («١٫٥» تبقى «١٫٥» تحت يد المدير)، والقراءةُ عند الحفظ.
    const set = (k: Key, raw: string) =>
        setVals(prev => (prev ? { ...prev, [k]: raw } : prev));

    // v17.26 (المراجعة) — حقلٌ لم يُمسّ: نصُّه نصُّ ما قُرئ (أو ما كُتب في آخر حفظ).
    const untouched = (k: Key): boolean => !!vals && !!stored && vals[k] === String(stored[k]);
    // ومحفوظٌ يخالف القاعدةَ ولم يُمسّ: سطرٌ تحت الحقل يقول لماذا — يُقال ولا يُستبدل.
    const noteFor = (f: FieldDef): string | null => {
        const why = stored && untouched(f.key) ? ruleBreak(f, stored[f.key]) : null;
        return why && storedNote(f, why);
    };

    const save = async () => {
        if (!vals || !stored) return;
        const n = {} as Record<Key, number>;
        for (const f of fields) {
            // 🔴 v17.26 (المراجعة) — ما لم يُمسّ يُكتب كما قُرئ، بلا فحص (السببُ في الترويسة).
            if (untouched(f.key)) { n[f.key] = stored[f.key]; continue; }
            // 🔴 v17.26 — رقمٌ نظيفٌ أو رفض (السببُ في الترويسة): كان `parseFloat` يقف عند
            //    «٫» و«,» فـ«١٫٥» ⇒ ١، والحقلُ نفسُه كان يُحوّل «1,5» إلى «15» قبله.
            const x = parseHoldHours(vals[f.key]);
            if (x == null) {   // فارغ (`null`) أو غيرُ مقروء (`undefined`)
                await customAlert(unreadableMessage(f));
                return;
            }
            const why = ruleBreak(f, x);
            if (why) {
                await customAlert(breakMessage(f, why));
                return;
            }
            n[f.key] = x;
        }
        // التوصيل أقصر من الاستلام وعدٌ أقلّ لطلبٍ طريقُه أطول — نسأل ولا نمنع.
        if (n.delivery < n.pickup && !(await customConfirm(
            `⚠️ مهلة التوصيل (${n.delivery}) أقصر من مهلة الاستلام (${n.pickup}).\nطلب التوصيل يحتاج تجهيزاً وطريقاً، فالأقصر يُلغي طلبات صحيحة.\n\nهل تريد الحفظ رغم ذلك؟`))) return;
        // 🔴 v15.49 — القياسُ على **أطولِ مهلةِ توصيلٍ ممكنة** لا على افتراضك: التاجر
        //    يختار حتى `maxHold`، فمقارنةٌ بـ`delivery` (٦) تسكت عن ضبطٍ (٧٢
        //    و٧٢) حمايتُه صفر. و«يساوي» مثلُ «أقصر» — الفرقُ هو الهامشُ نفسه.
        //    والقاعدةُ تضمن ساعةً بعد مهلة كلِّ طلبٍ على الأقلّ، فالتحذيرُ عن
        //    ضيق الهامش لا عن إلغاءٍ صار مستحيلاً.
        if (n.safety <= Math.max(n.delivery, n.maxHold) && !(await customConfirm(
            `⚠️ شبكة الأمان (${n.safety}) لا تتجاوز أطولَ مهلةِ توصيلٍ ممكنة (${Math.max(n.delivery, n.maxHold)}).\nفلن يبقى للطلب المنطلق إلا الحدُّ الأدنى الذي تضمنه القاعدة: ساعةٌ واحدة بعد انتهاء مهلته.\n\nهل تريد الحفظ رغم ذلك؟`))) return;
        // 🪤 وسقفُ التاجر أقصرُ من افتراضك يعني متجراً لا يستطيع أن يبلغ
        //    افتراضَك نفسَه — والقاعدة تقصّ اختيارَه عنده، فيبدو الافتراضُ كذباً.
        const topPickup = twoTops ? n.maxPickup : n.maxHold;
        for (const [name, top, usual] of [['الاستلام', topPickup, n.pickup], ['التوصيل', n.maxHold, n.delivery]] as const) {
            if (top < usual && !(await customConfirm(
                `⚠️ أقصى مهلة ${name} (${holdLabel(top, true)}) أقصر من افتراضك (${holdLabel(usual, true)}).\nالتاجر الذي يريد مهلةً كافتراضك لن يستطيع اختيارها.\n\nهل تريد الحفظ رغم ذلك؟`))) return;
        }

        // 🔴 v15.46 — مهلةُ الختم تُقاس بالدقائق والمهلةُ بالساعات. فكلُّ قيمةٍ
        //    تقترب من **أرضيّة** مهلة التاجر تُفرّغ نافذةَ المتاجر الواقفة عليها
        //    إلى الدقيقة الواحدة التي يضمنها السقف. نسأل ولا نمنع — القرارُ قرارُه.
        // 🔴 v15.50 — والعتبةُ تُحسب من الأرضيّة المضبوطة لا من رقمٍ جامد: كانت
        //    ١٤ دقيقةً مكتوبةً بحساب ربع ساعة، فبدّلها ناصرٌ إلى ساعةٍ فصار
        //    الإنذارُ يصرخ على قيمٍ آمنة ويسكت عمّا يجب.
        const floorMin = Math.round(n.minHold * 60);
        if (n.selfClose >= floorMin - 1 && !(await customConfirm(
            `⚠️ «قبل الختم بلا كود» = ${minutesLabel(n.selfClose, true)}، وأقصرُ مهلةٍ يملك التاجرُ اختيارها ${holdLabel(n.minHold, true)}.\n`
            + `في تلك المتاجر لن يبقى للمشتري إلا دقيقةٌ واحدة ليضغط «استلمت طلبي».\n\nهل تريد الحفظ رغم ذلك؟`))) return;
        // ومثلُها لو تجاوزت افتراضَ المنصّة نفسَه.
        if (n.selfClose >= n.pickup * 60 && !(await customConfirm(
            `⚠️ «قبل الختم بلا كود» (${minutesLabel(n.selfClose, true)}) أطولُ من مهلة الاستلام نفسِها (${holdLabel(n.pickup, true)}).\n`
            + `الزرُّ لن يُفتح إلا قبل انتهاء الطلب بدقيقة.\n\nهل تريد الحفظ رغم ذلك؟`))) return;
        // والأرضيّةُ فوق السقف تقلب المدى فيُرفض كلُّ رقمٍ يكتبه التاجر.
        if (n.minHold > Math.min(topPickup, n.maxHold)) {
            await customAlert(`⚠️ أقلُّ ما يختاره التاجر (${holdLabel(n.minHold, true)}) أطولُ من أقصاه (${holdLabel(Math.min(topPickup, n.maxHold), true)}) — فلا رقمَ يستطيع اختياره. صحّح أحدهما.`);
            return;
        }

        setSaving(true);
        const e = await writePlatformSetting('booking_holds', {
            ...rawValue,
            min_hold_hours: n.minHold,
            pickup_hours: n.pickup, delivery_hours: n.delivery, in_progress_hours: n.safety,
            ...(twoTops ? { [JSON_KEY.maxPickup]: n.maxPickup } : {}),
            max_hold_hours: n.maxHold, self_close_minutes: n.selfClose,
        }, 'مهلة الحجز: الاستلام · التوصيل · شبكة الأمان · أرضيّة وسقف اختيار التاجر · مهلة الختم بلا كود');
        setSaving(false);
        if (e) { await customAlert('❌ ' + e); return; }
        // 🔴 v17.26 (المراجعة) — المحفوظُ الآن ما كُتب: وإلّا عُدّ نصُّ القيمة **القديمة**
        //    «لم يُمسّ» فكُتب بلا فحص لو أعاده المديرُ بيده بعد الحفظ.
        setStored({ ...stored, ...n });
        // 🪤 v15.50 — كانت هذه السطورُ تصنع «${n} ساعة» بيدها، فتطبع «2 ساعة»
        //    مكان «ساعتان» و«6 ساعة» مكان «6 ساعات» و«10 دقيقة» مكان «10 دقائق»
        //    — ثلاثةُ أخطاءٍ نحويّة حيّة. والمحرّكُ واحدٌ (`arPlural`) بقاعدة v14.92.
        await customAlert(
            `✅ تم الحفظ — استلام ${holdLabel(n.pickup, true)} · توصيل ${holdLabel(n.delivery, true)} · شبكة أمان ${holdLabel(n.safety, true)}`
            // 🪤 v17.26 — و«بين» تجرّ (درسُ v17.25): كانت `holdLabel` فتقول «بين ساعتان» عند أرضيّةِ ساعتين.
            + `\nواختيارُ التاجر: الاستلام ${holdRangeLabel(n.minHold, topPickup, true)} · والتوصيل ${holdRangeLabel(n.minHold, n.maxHold, true)}`
            + `\nوالختم بلا كود بعد ${minutesLabelGen(n.selfClose, true)} من تأكيد التاجر.`
            + `\nيسري على الطلبات الجديدة فوراً.`);
    };

    return (
        <AdmSection
            title="مهلة الحجز"
            icon="⏳"
            desc="كم يبقى الطلب محجوزاً قبل أن يُلغى تلقائياً وتعود الكمّية للبيع. هذه افتراضات المنصّة — ولكلّ تاجرٍ أن يحدّد مهلته من لوحته (v15.43)."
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
                        {fields.map(f => { const note = noteFor(f), h = f.unit === 'h' ? parseHoldHours(vals[f.key]) : null; return (
                            <div key={f.key} style={{ padding: 12, borderRadius: 'var(--adm-r-sm)', border: '1px solid var(--adm-border)', background: 'var(--adm-surface-2)' }}>
                                <div style={{ fontSize: '.84rem', fontWeight: 800, color: 'var(--adm-fg)', marginBottom: 7 }}>{f.icon} {f.label}</div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    {/* 🔴 v17.26 — نصٌّ لا `number` (السببُ في الترويسة): حقلُ الأرقام
                                        يُسقط الفاصلةَ قبل أن يقرأ الكودُ شيئاً. والحدودُ تُفحص عند الحفظ. */}
                                    <input
                                        // v17.26 — الدقائقُ أعدادٌ صحيحة: لوحةٌ بلا زرّ كسر (`numeric`).
                                        type="text" inputMode={f.unit === 'h' ? 'decimal' : 'numeric'} dir="ltr" autoComplete="off"
                                        value={vals[f.key]}
                                        onChange={(e) => set(f.key, e.target.value)}
                                        aria-label={f.label}
                                        className="adm-focusable"
                                        style={{
                                            width: '100%', padding: '9px 11px', fontSize: '.85rem',
                                            borderRadius: 'var(--adm-r-sm)', border: '1px solid var(--adm-border)',
                                            background: 'var(--adm-surface)', color: 'var(--adm-fg)',
                                            maxWidth: 92, textAlign: 'center', fontWeight: 800,
                                        }}
                                    />
                                    <span style={{ fontSize: '.76rem', fontWeight: 800, color: 'var(--adm-fg-2)' }}>
                                        {f.unit === 'h' ? 'ساعة' : 'دقيقة'}
                                        {/* «744» لا يُقرأ شهراً */}
                                        {typeof h === 'number' && h >= 48 && ` = ${windowLabel(h, true)}`}
                                    </span>
                                </div>
                                {note && (
                                    <div role="note" style={{ fontSize: '.7rem', lineHeight: 1.8, fontWeight: 800, color: 'var(--adm-warn-fg)', marginTop: 8 }}>
                                        {note}
                                    </div>
                                )}
                                <div style={{ fontSize: '.7rem', lineHeight: 1.8, color: 'var(--adm-fg-3)', marginTop: 8 }}>{f.hint}</div>
                            </div>
                        ); })}
                    </div>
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
