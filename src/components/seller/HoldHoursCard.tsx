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
 * 🪤 و**الحفظُ يُرسل الحقلين دائماً** (`saveBookingHolds(p, d)` تأخذهما معاً):
 *    النسخةُ المعروضة تُرسل قيمتَها، والأخرى تُرسل **آخرَ قيمةٍ محفوظة**.
 *    ولولا ذلك لمحا حفظُ أحدِ النصفين اختيارَ النصف الآخر بصمت — وهو درسُ
 *    v14.71 بعينه («حقلٌ يُهيَّأ بافتراضٍ يدهس بيانات المستخدم»).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { refundRepository } from '../../repositories/refundRepository';
import { holdLabel } from '../../utils/bookingHold';

/** نصُّ الحقل ⇒ رقمٌ أو `null` («اتبع المنصّة») أو `undefined` (غير صالح). */
const parseHours = (raw: string): number | null | undefined => {
    const t = (raw || '').trim();
    if (!t) return null;
    const n = parseFloat(t.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
    return Number.isFinite(n) ? n : undefined;
};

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

    const save = async () => {
        // المخفيُّ يُرسل **آخرَ محفوظ** لا قيمةَ الحقل: فلا يمحو نصفٌ نصفاً.
        const p = parseHours(showP ? pickup : saved.p);
        const d = parseHours(showD ? delivery : saved.d);
        if (p === undefined || d === undefined) {
            await customAlert(isRTL ? 'اكتب رقم ساعات صحيحاً، أو اترك الحقل فارغاً لتتبع افتراضي تاكي.'
                                   : 'Enter a valid number of hours, or leave it empty to follow the TAKI default.');
            return;
        }
        setBusy(true);
        try {
            const r = await refundRepository.saveBookingHolds(p, d);
            if (!r.ok) {
                const lo = r.min ?? min;
                const hi = r.max ?? max;
                // 🪤 v15.50 — كانت `${lo} و${hi} ساعة` عبارةً مصنوعةً بيدها:
                //    «0.25 و72 ساعة» عشريّاً عارياً، و«1 ساعة» مكان «ساعة».
                //    والمحرّكُ واحدٌ (قاعدةُ v14.92)، والأرضيّةُ من القاعدة.
                await customAlert(
                    r.error === 'PICKUP_OUT_OF_RANGE' || r.error === 'DELIVERY_OUT_OF_RANGE'
                        ? (isRTL ? `المهلة يجب أن تكون بين ${holdLabel(lo, true)} و${holdLabel(hi, true)}.`
                                 : `The window must be between ${holdLabel(lo, false)} and ${holdLabel(hi, false)}.`)
                        : (isRTL ? 'تعذّر الحفظ — حاول مرة أخرى.' : 'Could not save — please try again.'));
                return;
            }
            setSaved({ p: showP ? pickup : saved.p, d: showD ? delivery : saved.d });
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

    // 🔴 أمرُ ناصر (١٧ ديسمبر): «كم تنتظر مشتري الاستلام؟» غيرُ سليمةٍ لغويّاً
    //    — «مشتري» مضافٌ بلا وجهٍ صحيح، والسؤالُ يقرأ كأن المتجرَ ينتظر شخصاً
    //    اسمُه «مشتري الاستلام». والصيغةُ الصحيحة تسأل عن **مدّة الحجز**.
    const title = only === 'delivery'
        ? (isRTL ? '⏳ كم مدّة الحجز لمشتري التوصيل؟' : '⏳ How long is the hold for a delivery buyer?')
        : only === 'pickup'
            ? (isRTL ? '⏳ كم مدّة الحجز لمشتري الاستلام؟' : '⏳ How long is the hold for a pickup buyer?')
            : (isRTL ? '⏳ كم مدّة الحجز للمشتري؟' : '⏳ How long is the hold for the buyer?');

    if (failed) {
        return (
            <div style={box}>
                <div style={{ fontWeight: 900, fontSize: '0.9rem', marginBottom: 6 }}>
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
            <div style={{ fontWeight: 900, fontSize: '0.9rem', marginBottom: 4 }}>
                {title}
            </div>
            {/* شرحٌ لتاجرٍ يسجّل أوّل مرّة (أمرُ ناصر): ماذا يفعل الرقمُ في يومه،
                ومثالٌ يعرفه، وماذا يخسر إن قصّر أو أطال، ومعنى الفراغ.
                🪤 والمثالُ بلا أرقام عمداً: «نصف ساعة/يومان» تصير كذباً لو خفّض
                   المديرُ السقفَ تحتها، والسطرُ الذي يذكر المدى تحته مباشرة. */}
            <div style={hint}>
                {isRTL
                    ? 'عند حجز المشتري لمنتج تُحجز الكمّية باسمه ولا يشتريها غيره. وفي حال عدم حضوره خلال المدّة التي تحدّدها هنا، يُلغى الحجز تلقائياً وتعود لك الكمّية مرّةً أخرى.'
                    : 'When a buyer books a product the quantity is held in their name and nobody else can buy it. If they do not show up within the window you set here, the hold is cancelled automatically and the quantity returns to you.'}
            </div>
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
                    ? `بين ${holdLabel(min, true)} و${holdLabel(max, true)}. والمعمول به الآن: ${[
                        showP ? `الاستلام ${holdLabel(saved.p ? Number(saved.p) : platP, true)}` : '',
                        showD ? `التوصيل ${holdLabel(saved.d ? Number(saved.d) : platD, true)}` : '',
                      ].filter(Boolean).join(' و')}.`
                    : `Between ${holdLabel(min, false)} and ${holdLabel(max, false)}. In effect now: ${[
                        showP ? `pickup ${holdLabel(saved.p ? Number(saved.p) : platP, false)}` : '',
                        showD ? `delivery ${holdLabel(saved.d ? Number(saved.d) : platD, false)}` : '',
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
