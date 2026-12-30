/**
 * HoldHoursCard — التاجر يحدّد مهلة **التوصيل** (v15.43)
 * ═════════════════════════════════════════════════
 * أمرُ ناصر: «اجعل التاجر هو من يحدّد مدّة الحجز في النظام وليس أنا». وموضعُها بطاقةُ «خدمة التوصيل» (v16.73): القرارُ
 * بجوار النطاق والرسوم. ومهلةُ الاستلام بطاقةٌ وحدَها منذ v17.57 (`PickupWindowCard`): سقفُها شهرٌ وتقبل موعداً.
 *
 * 🪤 و«اتبع افتراضي المنصّة» حالةٌ ثالثة لا صفر: حقلٌ فارغ ⇒ `null` في القاعدة ⇒ يتحرّك المتجرُ مع ضبط ناصر.
 * 🪤 والقاعدة **ترفض** ما خرج عن المدى ولا تقصّه بصمت، فالرسالةُ تقول الحدّ.
 * 🔴 والحجوزاتُ القائمة تبقى على مهلتها المَوعودة: مشغّلُ القاعدة `BEFORE INSERT` وحده. وهذا مكتوبٌ للتاجر هنا.
 * 🔴 v17.26 — «1.30» كانت تُحفظ ١٫٣ ساعة (ساعةٌ وثماني عشرةَ دقيقة): فالحفظُ بأرباع الساعة كبطاقة المدير
 *    (`HOLD_HOUR_STEP`)، وما لم يُمسّ يمرّ كما حُفظ.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { refundRepository } from '../../repositories/refundRepository';
import {
    holdLabel, holdRangeLabel, parseHoldHours, HOLD_HOUR_STEP, onHoldStep, holdStepReason,
} from '../../utils/bookingHold';
import { windowLabel } from '../../utils/pickupWindow';
import { holdCard, saveButton } from './holdCard';

/** القيمةُ المقروءة نصّاً للحقل والمحفوظ: `null` ⇒ فارغ («اتبع افتراضي تاكي»). */
const asField = (v: number | null): string => (v == null ? '' : String(v));

export const HoldHoursCard: React.FC = () => {
    const { user, language, platformSettings, customAlert } = useApp();
    const isRTL = language === 'ar';
    const uid = user?.id;
    const platform = platformSettings.bookingHolds.deliveryHours;
    const [typed, setTyped] = useState('');
    // المحفوظُ ومداه كما على الخادم، و`null` قبل أن يصلا.
    const [saved, setSaved] = useState<{ text: string; min: number; max: number; now?: number } | null>(null);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);

    const load = useCallback(async () => {
        if (!uid) return;
        const r = await refundRepository.storePolicies(uid);
        // تعذّرت القراءة ⇒ لا تُفرَّغ الحقول: فراغٌ هنا يعني «اتبع المنصّة»، فحفظٌ بعده يمحو اختيارَ التاجر بلا
        // أن يقصد (v14.71). وتُقال ومعها إعادةُ المحاولة: كان الزرُّ يبقى معطَّلاً بلا سببٍ ظاهر (v15.47).
        if (!r.ok || r.holdMinHours == null || r.holdMaxHours == null) { setFailed(true); return; }
        const text = asField(r.holdDeliveryCustom ?? null);
        setFailed(false); setTyped(text); setSaved({ text, min: r.holdMinHours, max: r.holdMaxHours, now: r.holdDeliveryHours });
    }, [uid]);
    useEffect(() => { void load(); }, [load]);

    if (!uid) return null;
    const dirty = !!saved && typed !== saved.text;
    // المعمولُ به ما يقوله الخادم: ما حُفظ بعد حدَّي المدير، أو افتراضُ المنصّة.
    const kept = parseHoldHours(saved?.text ?? '');
    const inEffect = saved?.now ?? (typeof kept === 'number' ? kept : platform);

    const save = async () => {
        if (!saved) return;
        const hours = parseHoldHours(typed);
        if (hours === undefined) {
            await customAlert(isRTL ? 'اكتب رقم ساعات صحيحاً، أو اترك الحقل فارغاً لتتبع افتراضي تاكي.'
                                   : 'Enter a valid number of hours, or leave it empty to follow the TAKI default.');
            return;
        }
        if (hours !== null && !onHoldStep(hours, HOLD_HOUR_STEP)) {
            await customAlert(isRTL ? `المهلة تُضبط ${holdStepReason(true)}` : `The window is set ${holdStepReason(false)}`);
            return;
        }
        setBusy(true);
        try {
            const r = await refundRepository.saveHold(uid, 'delivery', hours);
            if (!r.ok) {
                const range = holdRangeLabel(r.min ?? saved.min, r.max ?? saved.max, isRTL);
                await customAlert(r.error === 'OUT_OF_RANGE'
                    ? (isRTL ? `المهلة يجب أن تكون ${range}.` : `The window must be ${range}.`)
                    : (isRTL ? 'تعذّر الحفظ — حاول مرة أخرى.' : 'Could not save — please try again.'));
                return;
            }
            // 🔴 v17.25 — يُعرض **الرقمُ المقروء** لا النصُّ كما كُتب («٣» كان يصير NaN). وما كتبه التاجرُ بعد
            //    الضغط يبقى: يُستبدل بالمحفوظ إن بقي على ما أُرسل وحده.
            const text = asField(hours);
            setTyped((cur) => (cur === typed ? text : cur));
            setSaved({ ...saved, text, now: undefined });      // والمعمولُ به صار ما حُفظ، لا ما قُرئ قبله
            await customAlert(isRTL
                ? '✅ حُفظت. تسري على الحجوزات الجديدة، والحجوزات القائمة تبقى على مهلتها التي وُعد بها المشتري.'
                : '✅ Saved. It applies to new bookings; existing ones keep the window the buyer was promised.');
        } finally { setBusy(false); }
    };

    // 🔴 جملةُ ناصر (v17.25) كاملةً بنصّها، إلّا أن نسخةَ التوصيل لا تقول «عدم حضوره»: مشتري التوصيل لا يحضر أصلاً،
    //    والمهلةُ تتوقّف حين يبدأ التاجرُ التوصيل (`taki_delivery_hold_stopped`).
    // 🪤 و«في حال» ليست أداةَ شرطٍ فلا فاءَ بعدها؛ و«إنْ» كان يلزمها «فسيُلغى».
    const title = isRTL
        ? '⏳ كم من الوقت سيبقى طلب التوصيل محجوزاً للمشتري؟ وفي حال عدم بدء توصيله خلال المدّة التي تضعها، سيُلغى طلبه.'
        : '⏳ How long will a delivery order stay held for the buyer? If you do not start delivering it within the window you set, the order will be cancelled.';

    if (failed) {
        return (
            <div style={holdCard.box}>
                <div style={holdCard.title}>{title}</div>
                <div style={holdCard.hint}>
                    {isRTL
                        ? 'تعذّر جلب مهلتك الحالية — لا نعرضها حتى لا نُريك رقماً ليس رقمك. تحقّق من اتصالك ثم أعد المحاولة.'
                        : 'Could not load your current window — we will not show a number that may not be yours. Check your connection and retry.'}
                </div>
                <button type="button" onClick={() => { setFailed(false); void load(); }} style={saveButton(true)}>
                    {isRTL ? '↻ إعادة المحاولة' : '↻ Retry'}
                </button>
            </div>
        );
    }

    return (
        <div style={holdCard.box}>
            <div style={holdCard.title}>{title}</div>
            {/* شرحٌ لتاجرٍ يسجّل أوّل مرّة (أمرُ ناصر): ماذا يفعل الرقمُ في يومه، وماذا يخسر إن قصّر أو أطال.
                🪤 والمدفوعُ استثناءٌ يقوله النصّ لأن العنوانَ لا يقوله (`taki_autocancel_blocked`). */}
            <div style={holdCard.hint}>
                {isRTL
                    ? 'عند حجز المشتري لمنتج تُحجز الكمّية باسمه ولا يشتريها غيره، وعند إلغاء الطلب تلقائياً تعود لك الكمّية مرّةً أخرى. والطلب المدفوع إلكترونياً لا يُلغى تلقائياً.'
                    : 'When a buyer books a product, the quantity is held in their name and nobody else can buy it; when an order is cancelled automatically, the quantity returns to you. An order paid online is never cancelled automatically.'}
            </div>
            <div style={holdCard.hint}>
                {isRTL
                    ? 'تتوقّف المهلة بمجرّد أن تضغط «🚚 بدء التوصيل»، ويظهر هذا الزرّ بعد «تأكيد استلام الطلب».'
                    : 'The clock stops the moment you press “🚚 Start delivery”; that button appears after “Confirm Receipt of Order”.'}
            </div>
            {/* 🔴 v17.25 — و«تتوقّف» وحدها وعدٌ أوسعُ من القاعدة: `taki_autocancel_blocked` تحمي الطلبَ المنطلق إلى
                مهلةِ أمانٍ (`booking_grace_hours`) لا إلى الأبد. و«تمّ التسليم» تُنهي التتبّعَ وحده ولا تُتمّ الطلب.
                والمهلةُ بلا رقم: إعدادٌ يضبطه ناصر، ورقمٌ في نصٍّ يكذب عند أوّل تعديل. */}
            <div style={holdCard.hint}>
                {isRTL
                    ? 'وبعد التسليم امسح رمز المشتري لإتمام الطلب؛ فالطلب الذي انطلق ولم يُتمَّ يُلغى تلقائياً بعد مهلة أمانٍ تحدّدها المنصّة.'
                    : 'After handing it over, scan the buyer’s code to complete the order — an order that left but was never completed is still cancelled automatically after a safety period set by the platform.'}
            </div>
            <div style={holdCard.hint}>
                {isRTL
                    ? 'القصيرة تُلغي طلباتٍ قبل أن تجهّزها وتنطلق بها، والطويلة تُبقي المشتري ينتظر طلباً لم يخرج بعد.'
                    : 'Too short cancels orders before you can prepare and send them; too long keeps the buyer waiting for an order that has not left yet.'}
            </div>

            <label style={{ display: 'block', marginTop: 12 }}>
                <span style={holdCard.label}>{isRTL ? 'التوصيل (ساعات)' : 'Delivery (hours)'}</span>
                <input style={holdCard.input} value={typed} inputMode="decimal"
                    onChange={(e) => setTyped(e.target.value)}
                    placeholder={isRTL ? `فارغ = ${holdLabel(platform, true)}` : `empty = ${holdLabel(platform, false)}`} />
            </label>

            {saved && (
                <div style={holdCard.hint}>
                    {isRTL
                        ? `المهلة ${holdRangeLabel(saved.min, saved.max, true)}. والمعمول به الآن: ${windowLabel(inEffect, true)}.`
                        : `The window is ${holdRangeLabel(saved.min, saved.max, false)}. In effect now: ${windowLabel(inEffect, false)}.`}
                </div>
            )}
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
        </div>
    );
};

export default HoldHoursCard;
