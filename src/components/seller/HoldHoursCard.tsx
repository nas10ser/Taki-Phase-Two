/**
 * HoldHoursCard — التاجر يحدّد مهلة حجزه (v15.43)
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر: «اجعل التاجر هو من يحدّد مدّة الحجز في النظام وليس أنا».
 *
 * والعلّةُ عمليّة: مخبزٌ يريد نصفَ ساعة (الخبزُ يبرد)، ومعرضُ أثاثٍ يريد
 * يومين (العميلُ يأتي بسيّارة نقل). ورقمٌ واحدٌ للمنصّة يُظلم الاثنين، وناصرٌ
 * ليس طرفاً في تلك المفاضلة — صاحبُ البضاعة هو من يعرف.
 *
 * 🪤 و«اتبع افتراضي المنصّة» حالةٌ ثالثة لا صفر: حقلٌ فارغ ⇒ `null` في القاعدة
 *    ⇒ يتحرّك المتجرُ مع ضبط ناصر. والصفرُ قيمةٌ أخرى تماماً (وهو مرفوض:
 *    الأرضيّة ربعُ ساعة). خلطُهما هو بالضبط عيبُ v15.33 في الكمّيات.
 * 🪤 والقاعدة **ترفض** ما خرج عن المدى ولا تقصّه بصمت — فالرسالةُ تقول الحدّ.
 * 🔴 والحجوزاتُ القائمة تبقى على مهلتها المَوعودة: مشغّلُ القاعدة
 *    `BEFORE INSERT` وحده، فلا يُعاد حسابُ حجزٍ قائم. وهذا مكتوبٌ للتاجر
 *    في البطاقة نفسها — وعدٌ لا يُقال في كودٍ وحده.
 *
 * 🔴 v16.73 (أمرُ ناصر): «انقل ساعات التوصيل من لوحتي إلى إدارة التوصيل».
 *    والبطاقةُ صارت تقبل `only`: الاستلامُ يبقى في سياسات المتجر، والتوصيلُ
 *    ينتقل إلى بطاقة التوصيل حيث يرسم التاجرُ نطاقَه ويحدّد رسومه — فالقرارُ
 *    بجوار ما يحكمه.
 * 🪤 و**الحفظُ يُرسل الحقلين دائماً** (`saveBookingHolds` تأخذهما معاً):
 *    النسخةُ المعروضة تُرسل قيمتَها، والأخرى تُرسل **ما على الخادم الآن**.
 *    ولولا ذلك لمحا حفظُ أحدِ النصفين اختيارَ النصف الآخر بصمت — وهو درسُ
 *    v14.71 بعينه («حقلٌ يُهيَّأ بافتراضٍ يدهس بيانات المستخدم»).
 * 🔴 v17.25 — و«آخرُ محفوظ» **في هذه النسخة** لم يكن كافياً: البطاقتان تُفتحان
 *    معاً، فتحفظ الأولى ثمّ تُرسل الثانيةُ قيمةَ الأولى **من لحظة التحميل** ⇒
 *    يرتدّ اختيارُ التاجر وكلتاهما تقول «حُفظت» (أمسكته المراجعة وأعادت
 *    إنتاجه؛ وذاكرةُ الدقيقة في `storePolicies` تُكرّره حتى بلا فتحٍ متزامن).
 *    ⇒ النصفُ المخفيّ يُقرأ من الخادم **لحظةَ الحفظ**، والحفظُ يُبطل الذاكرة.
 * 🔴 v17.26 — **و«1.30» كانت تُحفظ ١٫٣ ساعة** (ساعةٌ وثماني عشرةَ دقيقة) و«2.45» ساعتين
 *    وسبعاً وعشرين دقيقة، بلا كلمة (أمسكته المراجعة): لوحةُ الأرقام بلا نقطتين رأسيّتين،
 *    فمن قصد ساعةً ونصفاً كتبها كالساعة الحائطيّة — والقاعدةُ تفحص المدى وحده. فالحقلان
 *    بأرباع الساعة كبطاقة المدير (`HOLD_HOUR_STEP` · السببُ عنده)، والرسالةُ نصٌّ واحدٌ
 *    للبطاقتين (`holdStepReason`). وما لم يُمسّ يمرّ كما حُفظ، والنصفُ المخفيُّ كذلك:
 *    مهلةٌ قديمةٌ خارج الأرباع لا تقفل حفظَ غيرها.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { refundRepository } from '../../repositories/refundRepository';
// v17.25 — المدى («بين ساعة واحدة وساعتين») وقراءةُ الحقل صارتا دالّتين مختبَرتين:
// كان «بين» يُصاغ في موضعين ويُصحَّح في أحدهما، و«١٫٥» يُحفظ **١** بصمت.
// v17.26 — والخطوةُ ورسالتُها من هناك أيضاً: نصٌّ واحدٌ لبطاقة المدير وهذه.
import {
    holdLabel, holdRangeLabel, parseHoldHours, HOLD_HOUR_STEP, onHoldStep, holdStepReason,
} from '../../utils/bookingHold';

/** القيمةُ المقروءة نصّاً للحقل والمحفوظ: `null` ⇒ فارغ («اتبع افتراضي تاكي»). */
const asField = (v: number | null): string => (v == null ? '' : String(v));

export const HoldHoursCard: React.FC<{ only?: 'pickup' | 'delivery' }> = ({ only }) => {
    const showP = only !== 'delivery';
    const showD = only !== 'pickup';
    const { user, language, platformSettings, customAlert } = useApp();
    const isRTL = language === 'ar';
    const [pickup, setPickup] = useState('');
    const [delivery, setDelivery] = useState('');
    const [saved, setSaved] = useState({ p: '', d: '' });
    const [max, setMax] = useState(72);
    // v15.50 — أرضيّةُ الاختيار. تُقرأ من `store_policies` كما يُقرأ السقف،
    // والقيمةُ هنا ارتدادٌ قبل وصول الجواب لا رقمٌ مُعتمَد.
    const [min, setMin] = useState(1);
    const [busy, setBusy] = useState(false);
    const [ready, setReady] = useState(false);
    const [failed, setFailed] = useState(false);

    const load = useCallback(async () => {
        if (!user?.id) return;
        const r = await refundRepository.storePolicies(user.id);
        // تعذّرت القراءة ⇒ لا تُفرَّغ الحقول: فراغٌ هنا يعني «اتبع المنصّة»،
        // فحفظٌ بعده يمحو اختيارَ التاجر بلا أن يقصد (درس v14.71).
        // 🔴 v15.47 — وكان ذلك يصنع طريقاً مسدوداً: البطاقةُ تعرض افتراضَ
        //    المنصّة كأنّه مهلتُه، والزرُّ يبقى معطَّلاً إلى الأبد بلا سبب
        //    ظاهر. فالآن تقول ما جرى وتعرض إعادةَ المحاولة.
        if (!r.ok) { setFailed(true); return; }
        setFailed(false);
        const p = r.holdPickupCustom != null ? String(r.holdPickupCustom) : '';
        const d = r.holdDeliveryCustom != null ? String(r.holdDeliveryCustom) : '';
        setPickup(p); setDelivery(d); setSaved({ p, d });
        if (r.holdMaxHours != null) setMax(r.holdMaxHours);
        // v15.50 — الأرضيّةُ تأتي من القاعدة كما يأتي السقف، فلا تُكتب هنا.
        if (r.holdMinHours != null) setMin(r.holdMinHours);
        setReady(true);
    }, [user?.id]);
    useEffect(() => { load(); }, [load]);

    if (!user?.id) return null;
    // 🪤 يُقاس على **المعروض** وحده: نسخةٌ تعرض الاستلامَ لا تُفعّل زرَّها
    //    لأن نسخةً أخرى غيّرت التوصيل.
    const dirty = (showP && pickup !== saved.p) || (showD && delivery !== saved.d);
    const platP = platformSettings.bookingHolds.pickupHours;
    const platD = platformSettings.bookingHolds.deliveryHours;
    // المعمولُ به: ما حُفظ إن كان رقماً، وإلّا افتراضُ المنصّة — ولا `NaN` بالبناء.
    const inEffect = (v: string, plat: number): number => {
        const n = parseHoldHours(v);
        return typeof n === 'number' ? n : plat;
    };
    const capFirst = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

    const save = async () => {
        const uid = user?.id;
        if (!uid) return;
        // المعروضُ يُقرأ أوّلاً: مُدخلٌ غيرُ صالحٍ لا يستحقّ نداءَ شبكة.
        const p0 = showP ? parseHoldHours(pickup) : null;
        const d0 = showD ? parseHoldHours(delivery) : null;
        if (p0 === undefined || d0 === undefined) {
            await customAlert(isRTL ? 'اكتب رقم ساعات صحيحاً، أو اترك الحقل فارغاً لتتبع افتراضي تاكي.'
                                   : 'Enter a valid number of hours, or leave it empty to follow the TAKI default.');
            return;
        }
        // 🔴 v17.26 — أرباعُ الساعة (السببُ في الترويسة)، لما كُتب وحده: حقلٌ نصُّه نصُّ المحفوظ لم يُمسّ.
        const offStep = (x: number | null, typed: string, was: string): boolean =>
            x != null && typed !== was && !onHoldStep(x, HOLD_HOUR_STEP);
        if (offStep(p0, pickup, saved.p) || offStep(d0, delivery, saved.d)) {
            await customAlert(isRTL ? `المهلة تُضبط ${holdStepReason(true)}` : `The window is set ${holdStepReason(false)}`);
            return;
        }
        setBusy(true);
        try {
            // 🔴 v17.25 — المخفيُّ **من الخادم لحظةَ الحفظ** (السببُ في الترويسة)،
            //    وتعذُّرُ قراءته يوقف الحفظ: إرسالُ لقطةٍ قديمةٍ هو العيبُ نفسُه.
            let p = p0, d = d0;
            if (!showP || !showD) {
                const f = await refundRepository.storePolicies(uid, { fresh: true });
                if (!f.ok) {
                    await customAlert(isRTL ? 'تعذّر الحفظ — حاول مرة أخرى.' : 'Could not save — please try again.');
                    return;
                }
                if (!showP) p = f.holdPickupCustom ?? null;
                if (!showD) d = f.holdDeliveryCustom ?? null;
                // 🔴 v17.38 — والتوصيلُ موقوفٌ على المنصّة فبطاقتُه لا تُرسم: مهلةُ توصيلٍ
                //    محفوظةٌ خارج المدى كانت سترفض حفظَ **الاستلام** وتُحيل إلى بطاقةٍ لا
                //    يجدها. فتُرسل بقيمتها المعمول بها — وهي ما تقرؤه القاعدةُ أصلاً
                //    (`taki_booking_hold_hours` تقصّها بين الأرضيّة والسقف)، فلا يتغيّر وعد.
                if (!showD && d != null && !platformSettings.deliveryEnabled) {
                    d = Math.max(f.holdMinHours ?? min, Math.min(f.holdMaxHours ?? max, d));
                }
            }
            const r = await refundRepository.saveBookingHolds(uid, p, d);
            if (!r.ok) {
                // 🪤 v15.50 — كانت `${lo} و${hi} ساعة` عبارةً مصنوعةً بيدها:
                //    «0.25 و72 ساعة» عشريّاً عارياً، و«1 ساعة» مكان «ساعة».
                //    والمحرّكُ واحدٌ (قاعدةُ v14.92)، والأرضيّةُ من القاعدة.
                const range = holdRangeLabel(r.min ?? min, r.max ?? max, isRTL);
                // 🔴 v17.25 — والقاعدةُ تفحص **النصفين** (الاستلامُ أوّلاً)، والمخفيُّ يُرسَل
                //    كما على الخادم: إن ضيّق المديرُ المدى بعد حفظه صار خارجه، فكان
                //    التنبيهُ يلوم الحقلَ المعروضَ وهو سليم. فيُسمّى النصفُ الآخرُ وبطاقتُه.
                const other = only === 'pickup' && r.error === 'DELIVERY_OUT_OF_RANGE'
                    ? (isRTL ? ['مهلة التوصيل', '«🚚 خدمة التوصيل»'] : ['delivery', '“🚚 Delivery service”'])
                    : only === 'delivery' && r.error === 'PICKUP_OUT_OF_RANGE'
                        ? (isRTL ? ['مهلة الاستلام', '«سياسة الاسترداد والاستبدال وشروط متجرك»']
                                 : ['pickup', '“Your refund, exchange and store terms”'])
                        : null;
                await customAlert(
                    other
                        ? (isRTL ? `${other[0]} المحفوظة لمتجرك يجب أن تكون ${range} — عدّلها أوّلاً من بطاقة ${other[1]} ثمّ احفظ هنا.`
                                 : `Your saved ${other[0]} window must be ${range} — change it first in the ${other[1]} card, then save here.`)
                        : r.error === 'PICKUP_OUT_OF_RANGE' || r.error === 'DELIVERY_OUT_OF_RANGE'
                            ? (isRTL ? `المهلة يجب أن تكون ${range}.` : `The window must be ${range}.`)
                            : (isRTL ? 'تعذّر الحفظ — حاول مرة أخرى.' : 'Could not save — please try again.'));
                return;
            }
            // 🔴 v17.25 — يُحفظ **الرقمُ المقروء** لا النصُّ كما كُتب: «٣» نصّاً كان
            //    يصير `Number('٣')` = NaN ⇒ «المعمول به الآن: الاستلام NaN ساعة».
            //    والحقلُ يعرض ما حُفظ فعلاً («١٫٥» ⇒ «1.5»)، فلا يبقى زرُّ الحفظ نشطاً.
            const np = asField(p);
            const nd = asField(d);
            // 🔴 v17.25 — والحقلُ لا يُقفل أثناء الحفظ (وهو نداءان الآن)، فما كتبه التاجرُ
            //    بعد الضغط **يبقى**: يُستبدل بالمحفوظ إن بقي على ما أُرسل وحده، وإلّا
            //    بقي زرُّ الحفظ نشطاً لما كتبه بعده.
            if (showP) setPickup((cur) => (cur === pickup ? np : cur));
            if (showD) setDelivery((cur) => (cur === delivery ? nd : cur));
            setSaved({ p: np, d: nd });
            await customAlert(isRTL
                ? `✅ حُفظت. تسري على الحجوزات الجديدة، والحجوزات القائمة تبقى على مهلتها التي وُعد بها المشتري.`
                : '✅ Saved. It applies to new bookings; existing ones keep the window the buyer was promised.');
        } finally { setBusy(false); }
    };

    const box: React.CSSProperties = {
        marginTop: 12, padding: '14px 15px', borderRadius: 18,
        background: 'var(--card-bg)', border: '1px solid var(--border-color)',
    };
    const input: React.CSSProperties = {
        width: '100%', padding: '11px 13px', borderRadius: 14,
        border: '1px solid var(--border-color)', background: 'var(--body-bg)',
        color: 'var(--text-primary)', fontSize: '0.85rem', fontWeight: 800, outline: 'none',
    };
    const label: React.CSSProperties = {
        display: 'block', fontSize: '0.78rem', fontWeight: 900,
        color: 'var(--text-primary)', marginBottom: 6,
    };
    const hint: React.CSSProperties = {
        fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)',
        marginTop: 4, lineHeight: 1.7,
    };

    // 🔴 أمرُ ناصر (١٧ ديسمبر ٢٠٢٦، مرّتان): أسقطت الأولى «كم تنتظر مشتري
    //    الاستلام؟» لأنها غيرُ سليمةٍ لغويّاً، وطلبت الثانية (v17.25) الجملةَ
    //    **كاملةً بنصّها**: «كم من الوقت سيبقى الطلب محجوزاً للمشتري، وفي حال
    //    عدم حضوره خلال المدّة التي تضعها سيُلغى طلبه».
    // 🪤 ونسخةُ التوصيل لا تقول «عدم حضوره»: مشتري التوصيل لا يحضر أصلاً،
    //    والمهلةُ تتوقّف حين يبدأ التاجرُ التوصيل (`taki_delivery_hold_stopped`
    //    · وبنصّ الشروط وسياسة الاسترداد). فجملةُ الاستلام هناك وعدٌ كاذب.
    // 🪤 وبنيةُ جملة ناصر نفسُها («وفي حال عدم…، سيُلغى»): كانت «وإن لم تبدأ…،
    //    سيُلغى» — و«إنْ» أداةُ شرطٍ جوابُها المبدوءُ بالسين **يلزمه الفاء**
    //    («فسيُلغى»). و«في حال» ليست أداةَ شرطٍ فلا فاءَ بعدها.
    const title = only === 'delivery'
        ? (isRTL ? '⏳ كم من الوقت سيبقى طلب التوصيل محجوزاً للمشتري؟ وفي حال عدم بدء توصيله خلال المدّة التي تضعها، سيُلغى طلبه.'
                 : '⏳ How long will a delivery order stay held for the buyer? If you do not start delivering it within the window you set, the order will be cancelled.')
        : only === 'pickup'
            ? (isRTL ? '⏳ كم من الوقت سيبقى الطلب محجوزاً للمشتري؟ وفي حال عدم حضوره خلال المدّة التي تضعها، سيُلغى طلبه.'
                     : '⏳ How long will the order stay held for the buyer? If they do not show up within the window you set, their order will be cancelled.')
            : (isRTL ? '⏳ كم من الوقت سيبقى الطلب محجوزاً للمشتري؟' : '⏳ How long will the order stay held for the buyer?');
    // العنوانُ صار جملتين، فيلتفّ على الجوّال سطرين أو ثلاثة.
    const titleStyle: React.CSSProperties = { fontWeight: 900, fontSize: '0.9rem', lineHeight: 1.6 };

    if (failed) {
        return (
            <div style={box}>
                <div style={{ ...titleStyle, marginBottom: 6 }}>
                    {title}
                </div>
                <div style={hint}>
                    {isRTL
                        ? 'تعذّر جلب مهلتك الحالية — لا نعرضها حتى لا نُريك رقماً ليس رقمك. تحقّق من اتصالك ثم أعد المحاولة.'
                        : 'Could not load your current window — we will not show a number that may not be yours. Check your connection and retry.'}
                </div>
                <button onClick={() => { setFailed(false); void load(); }}
                    style={{
                        marginTop: 10, width: '100%', padding: '11px', borderRadius: 14, border: 'none',
                        background: 'linear-gradient(135deg,#10b981,#059669)', color: '#fff',
                        fontWeight: 900, fontSize: '0.8rem', cursor: 'pointer',
                    }}>
                    {isRTL ? '↻ إعادة المحاولة' : '↻ Retry'}
                </button>
            </div>
        );
    }

    return (
        <div style={box}>
            <div style={{ ...titleStyle, marginBottom: 4 }}>
                {title}
            </div>
            {/* شرحٌ لتاجرٍ يسجّل أوّل مرّة (أمرُ ناصر): ماذا يفعل الرقمُ في يومه،
                ومثالٌ يعرفه، وماذا يخسر إن قصّر أو أطال، ومعنى الفراغ.
                🪤 والمثالُ بلا أرقام عمداً: «نصف ساعة/يومان» تصير كذباً لو خفّض
                   المديرُ السقفَ تحتها، والسطرُ الذي يذكر المدى تحته مباشرة.
                🪤 v17.25 — شرطُ الإلغاء صار في العنوان، فلا يُكرَّر هنا. والمدفوعُ
                   استثناءٌ يقوله النصّ لأن العنوانَ لا يقوله: `taki_autocancel_blocked`
                   تحمي كلَّ طلبٍ مدفوعٍ من الإلغاء التلقائيّ، استلاماً كان أو توصيلاً.
                🔴 وأمثلةُ الاستلام (المخبز · «في طريقهم إليك») كانت تظهر في بطاقة
                   التوصيل أيضاً — ومشتري التوصيل لا يأتي، فلها هناك شرحُها الصادق. */}
            <div style={hint}>
                {isRTL
                    ? 'عند حجز المشتري لمنتج تُحجز الكمّية باسمه ولا يشتريها غيره، وعند إلغاء الطلب تلقائياً تعود لك الكمّية مرّةً أخرى. والطلب المدفوع إلكترونياً لا يُلغى تلقائياً.'
                    : 'When a buyer books a product, the quantity is held in their name and nobody else can buy it; when an order is cancelled automatically, the quantity returns to you. An order paid online is never cancelled automatically.'}
            </div>
            {showP && <>
                <div style={hint}>
                    {isRTL
                        ? 'المخبز يكتب مدّة قصيرة لأن الخبز يبرد، ومعرض الأثاث مدّة أطول لأن المشتري يجيب سيّارة نقل.'
                        : 'A bakery sets a short window because bread goes cold; a furniture shop sets a longer one because the buyer brings a truck.'}
                </div>
                <div style={hint}>
                    {isRTL
                        ? 'القصيرة تُلغي طلبات مشترين هم في طريقهم إليك، والطويلة تحبس بضاعتك عند من قد لا يأتي.'
                        : 'Too short cancels on buyers who are on their way; too long locks your stock up for someone who may never come.'}
                </div>
            </>}
            {showD && <>
                <div style={hint}>
                    {isRTL
                        ? 'تتوقّف المهلة بمجرّد أن تضغط «🚚 بدء التوصيل»، ويظهر هذا الزرّ بعد «تأكيد استلام الطلب».'
                        : 'The clock stops the moment you press “🚚 Start delivery”; that button appears after “Confirm Receipt of Order”.'}
                </div>
                {/* 🔴 v17.25 — و«تتوقّف» وحدها وعدٌ أوسعُ من القاعدة: `taki_autocancel_blocked`
                    تحمي الطلبَ المنطلق إلى مهلةِ أمانٍ (`booking_grace_hours`) لا إلى الأبد،
                    ثمّ يُلغيه `expire_due_bookings` وتعود كمّيتُه للبيع وهو «في الطريق».
                    و«تمّ التسليم» تُنهي التتبّعَ وحده ولا تُتمّ الطلب. والمهلةُ بلا رقم:
                    إعدادٌ يضبطه ناصر، ورقمٌ في نصٍّ يكذب عند أوّل تعديل. */}
                <div style={hint}>
                    {isRTL
                        ? 'وبعد التسليم امسح رمز المشتري لإتمام الطلب؛ فالطلب الذي انطلق ولم يُتمَّ يُلغى تلقائياً بعد مهلة أمانٍ تحدّدها المنصّة.'
                        : 'After handing it over, scan the buyer’s code to complete the order — an order that left but was never completed is still cancelled automatically after a safety period set by the platform.'}
                </div>
                <div style={hint}>
                    {isRTL
                        ? 'القصيرة تُلغي طلباتٍ قبل أن تجهّزها وتنطلق بها، والطويلة تُبقي المشتري ينتظر طلباً لم يخرج بعد.'
                        : 'Too short cancels orders before you can prepare and send them; too long keeps the buyer waiting for an order that has not left yet.'}
                </div>
            </>}

            {/* 🪤 `alignItems:'flex-end'` ليست تجميلاً. العنوان «الاستلام من المتجر
                (ساعات)» يحتاج ١٦٥٫٥px بخطّ Tajawal عند 0.78rem/900 والحقلُ ١٤٠–١٦٥٫٥px
                في نطاق العرض ٣٨٩–٤٣٩pt — وجهازُ ناصر داخله (١٢٨٤/٣ = ٤٢٨pt) — فينكسر
                إلى سطرين بينما «التوصيل (ساعات)» (١٠٤٫٧px) يبقى سطراً، و`stretch`
                الافتراضيّة تُسوّي **الغلافين** لا الحقلين ⇒ فارقٌ ١٩٫٩٧px.
                والمحاذاةُ على المحور المتقاطع (الرأسيّ) لا تنعكس مع RTL — ينعكس
                `justify-content` وحده — فسطرٌ واحد يكفي اللغتين، ويبقى صحيحاً عند
                ثلاثة أسطر، ولا أثر له حين يتكدّس الحقلان (قِيس: نفسُ الارتفاع).
                🔴 وأوّلُ قياسين عندي **برّآ الكودَ كذباً** (١٣٦٫٦px، بلا كسر) لأن خطّ
                   التطبيق لم يكن محمّلاً والاحتياطيُّ أضيقُ ٢١٪. أيُّ إعادة قياسٍ
                   لهذه البطاقة تشترط `document.fonts.check(...)` قبل تصديق أيّ عرض. */}
            <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                {showP && <div style={{ flex: 1, minWidth: 140 }}>
                    <span style={label}>{isRTL ? 'الاستلام (ساعات)' : 'Pickup (hours)'}</span>
                    <input style={input} value={pickup} inputMode="decimal"
                        onChange={e => setPickup(e.target.value)}
                        placeholder={isRTL ? `فارغ = ${holdLabel(platP, true)}` : `empty = ${holdLabel(platP, false)}`} />
                </div>}
                {showD && <div style={{ flex: 1, minWidth: 140 }}>
                    <span style={label}>{isRTL ? 'التوصيل (ساعات)' : 'Delivery (hours)'}</span>
                    <input style={input} value={delivery} inputMode="decimal"
                        onChange={e => setDelivery(e.target.value)}
                        placeholder={isRTL ? `فارغ = ${holdLabel(platD, true)}` : `empty = ${holdLabel(platD, false)}`} />
                </div>}
            </div>

            <div style={hint}>
                {isRTL
                    ? `${holdRangeLabel(min, max, true)}. والمعمول به الآن: ${[
                        showP ? `الاستلام ${holdLabel(inEffect(saved.p, platP), true)}` : '',
                        showD ? `التوصيل ${holdLabel(inEffect(saved.d, platD), true)}` : '',
                      ].filter(Boolean).join(' و')}.`
                    : `${capFirst(holdRangeLabel(min, max, false))}. In effect now: ${[
                        showP ? `pickup ${holdLabel(inEffect(saved.p, platP), false)}` : '',
                        showD ? `delivery ${holdLabel(inEffect(saved.d, platD), false)}` : '',
                      ].filter(Boolean).join(', ')}.`}
            </div>
            <div style={hint}>
                {isRTL
                    ? 'ملاحظة: التعديل يسري على الحجوزات الجديدة فقط — والحجوزات القائمة تبقى على المهلة التي وُعد بها المشتري.'
                    : 'Note: changes apply to new bookings only — existing ones keep the window the buyer was promised.'}
            </div>

            <button onClick={save} disabled={busy || !dirty || !ready}
                style={{
                    marginTop: 12, width: '100%', padding: '11px', borderRadius: 14, border: 'none',
                    background: (busy || !dirty || !ready) ? 'var(--gray-400)' : 'linear-gradient(135deg,#10b981,#059669)',
                    color: '#fff', fontWeight: 900, fontSize: '0.8rem',
                    cursor: (busy || !dirty || !ready) ? 'default' : 'pointer',
                }}>
                {busy ? (isRTL ? 'جارٍ الحفظ…' : 'Saving…')
                      : dirty ? (isRTL ? '💾 حفظ المهلة' : '💾 Save window')
                              : (isRTL ? '✓ محفوظة' : '✓ Saved')}
            </button>
        </div>
    );
};

export default HoldHoursCard;
