/**
 * Refund Policy — سياسة الاسترداد لـ TAKI / Refund Policy for TAKI.
 * Bilingual (v11.9 — full EN support).
 *
 * النموذج المُعتمَد:
 *   • للمشتري: لا دفع للمنصّة أصلاً — سياسة استرداد ثمن المشتريات على عاتق
 *     التاجر وحده، تختلف من تاجر لآخر، وTAKI ليست طرفاً ولا تتدخّل.
 *   • للتاجر (في حال تفعيل الاشتراك المدفوع): «أوقف التجديد متى تشاء واستفد
 *     حتى نهاية المدّة»، مع تذكير قبل كلّ تجديد. ولا يُقال «يتجدّد» إطلاقاً:
 *     اشتراكُ التطبيق يتجدّد، وما تفعّله الإدارةُ ينتهي في تاريخه (v17.45).
 */

import React from 'react';
import { LEGAL_UPDATED } from '../../data/legalVersion';
import { sendComplaintPlace } from '../../data/complaints';
import { LegalLayout, Section, Paragraph, Bullets } from './LegalLayout';
import { useApp } from '../../context/AppContext';
import HoldHours from '../../components/HoldHours';
import { RefundWindowHours } from '../../components/RefundWindowHours';
import { REFUND_PAYMENT_CLAUSE } from '../../data/legalTexts';
import OperatorIdentityBlock from '../../components/OperatorIdentityBlock';

const Refund: React.FC = () => {
    const { language, platformSettings } = useApp();
    const isRTL = language === 'ar';
    // v14.97 — ٠ ساعة = لا نافذة ضمانٍ معلنة، فتُحذف جملةُ الوعد بدل أن تُكتب
    // «خلال ٠ ساعة». والزرّ نفسه يبقى قائماً في الحالتين.
    // v17.38 — وما يخصّ التوصيل يُنشر ما دامت الخدمةُ مشغَّلةً على المنصّة وحدها.
    const deliveryOn = platformSettings?.deliveryEnabled === true;

    return (
        <LegalLayout
            title={isRTL ? 'سياسة الاسترداد' : 'Refund Policy'}
            subtitle={isRTL ? 'Refund Policy · TAKI' : 'Refund Policy · TAKI'}
            lastUpdated={LEGAL_UPDATED}
        >
            <Paragraph>
                {isRTL ? (
                    <>
                        تُحدِّد هذه السياسة قواعد الإلغاء والاسترداد المتعلّقة باستخدام منصّة
                        <strong> TAKI</strong>، وفق <strong>نظام التجارة الإلكترونية السعودي</strong>،
                        <strong> ونظام حماية المستهلك</strong>، و<strong>نظام المعاملات المدنية</strong>.
                        تُقرَأ هذه السياسة مع شروط الاستخدام وسياسة الخصوصية كوثيقة واحدة
                        متكاملة، وتُعدّ موافقتك عليها شرطاً نظامياً لاستمرار استخدام المنصّة.
                    </>
                ) : (
                    <>
                        This policy sets out the cancellation and refund rules applicable to
                        the use of the <strong>TAKI</strong> platform, pursuant to the
                        <strong> Saudi E-Commerce Law</strong>, the <strong>Consumer
                        Protection Law</strong>, and the <strong>Civil Transactions Law</strong>.
                        It must be read together with the Terms of Service and Privacy
                        Policy as a single integrated document, and your acceptance of it
                        is a regulatory condition of continued use of the platform.
                    </>
                )}
            </Paragraph>

            <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-4 my-4">
                <div className="text-lg font-extrabold text-emerald-900 mb-2">
                    {isRTL ? '🔗 المبدأ الجوهري' : '🔗 The core principle'}
                </div>
                <p className="text-sm font-bold text-emerald-900 leading-relaxed">
                    {isRTL ? (
                        <>
                            TAKI <strong>منصّة وسيطة فقط</strong>. لا تَبيع منتجات ولا تَستلم ثمنها،
                            ولا تَتدخّل في طريقة الشراء ولا في آلية البيع.
                            <br />
                            <strong>ثمن المشتريات يَتمّ بين المشتري والتاجر مباشرة</strong>،
                            و<strong>سياسة الاسترجاع والاستبدال محصورة بينهما</strong> وفق
                            سياسة المتجر المُعلَنة. TAKI ليست طرفاً فيها ولا تَضمنها.
                            <br />
                            عند ورود شكوى، يَحقّ للموقع اتّخاذ ما يَراه مناسباً من إجراءات
                            دون التزام بمدّة محدَّدة ودون شرح أسباب القرار.
                        </>
                    ) : (
                        <>
                            TAKI is an <strong>intermediary platform only</strong>. It does
                            not sell products, does not collect their price, and does not
                            intervene in the method of purchase or sale.
                            <br />
                            <strong>The price of purchases is settled directly between
                            buyer and merchant</strong>, and the <strong>returns and
                            exchange policy is confined to those two parties</strong>{' '}
                            under the store's published policy. TAKI is neither a party
                            to it nor a guarantor of it.
                            <br />
                            When a complaint is received, the platform reserves the right
                            to take whatever measures it deems appropriate, without being
                            bound by a specific timeframe and without disclosing the
                            reasons for the decision.
                        </>
                    )}
                </p>
            </div>

            <Section n={1} title={isRTL ? 'طبيعة المعاملات على TAKI' : 'Nature of transactions on TAKI'}>
                <Bullets items={isRTL ? [
                    <><strong>للمشتري</strong>: التسجيل والتصفّح والحجز <strong>مجانيّ بالكامل</strong>. لا توجد أيّ مدفوعات أو اشتراكات على المشتري لصالح المنصّة، ولا تستلم TAKI أيّ ثمن نيابةً عن أيّ تاجر.</>,
                    <><strong>الثمن (إن وُجد)</strong> يدفعه المشتري مباشرةً للتاجر عند الاستلام، بالطريقة التي يتّفقان عليها (نقد / بطاقة / تحويل في موقع التاجر).</>,
                    <><strong>للتاجر</strong>: قد يلزمه اشتراكٌ مدفوع للمنصّة مقابل خدمات النشر والظهور. هذا الاشتراك هو الجزء الوحيد من سياسة الاسترداد الذي يتعلّق بـ TAKI مباشرة.</>,
                ] : [
                    <><strong>For buyers</strong>: registration, browsing and booking are <strong>entirely free</strong>. There are no payments or subscriptions owed by the buyer to the platform, and TAKI does not collect any price on behalf of any merchant.</>,
                    <><strong>The price (if any)</strong> is paid by the buyer directly to the merchant upon receipt, by whatever means they agree (cash / card / transfer at the merchant's location).</>,
                    <><strong>For merchants</strong>: the merchant may need a paid subscription to the platform in return for listing and visibility services. This subscription is the only part of the refund policy that relates directly to TAKI.</>,
                ]} />
            </Section>

            <Section n={2} title={isRTL ? '🛍️ استرداد ثمن المشتريات (للمشتري) — سياسة التاجر هي الحاكمة' : '🛍️ Refunds for purchases (buyers) — the merchant\'s policy governs'}>
                <Paragraph>
                    {isRTL ? (
                        <>
                            <strong>كلّ تاجر يضع سياسة استرداد خاصّة به</strong>، تختلف بحسب نوع
                            نشاطه (مطاعم، تجزئة، خدمات، ترفيه، إلخ.)، وبحسب طبيعة العرض،
                            وبحسب التزاماته النظامية. ولذلك:
                        </>
                    ) : (
                        <>
                            <strong>Each merchant sets its own refund policy</strong>, which
                            varies according to the nature of the business (restaurants,
                            retail, services, entertainment, and so on), the nature of the
                            offer, and the merchant's regulatory obligations. Accordingly:
                        </>
                    )}
                </Paragraph>
                {/* v12.81 — بند المدفوعات الإلكترونية المعتمد (الدفع المباشر لحساب التاجر) */}
                <Paragraph>
                    {isRTL ? (
                        <>
                            <strong>المدفوعات الإلكترونية:</strong> {REFUND_PAYMENT_CLAUSE}
                        </>
                    ) : (
                        <>
                            <strong>Online payments:</strong> online payments are refunded by
                            the merchant directly through their own payment gateway and under
                            their published policy — the platform has no access to the funds
                            and no authority to return them.
                        </>
                    )}
                </Paragraph>
                {/* v14.97 — «ردّ المبلغ بضغطة»: وعدٌ ينفّذه الكود، بصياغةٍ لا
                    توحي بأنّ المنصّة تمسك المال. الرقم من الإعداد لا نصّاً. */}
                <Paragraph>
                    {isRTL ? (
                        <>
                            <strong>الاسترداد بضغطة واحدة من التاجر:</strong> يستطيع التاجر — في أيّ وقت
                            ومن لوحته — أن يأمر بوّابة الدفع الخاصّة به بإعادة المبلغ إلى بطاقتك،
                            <strong> دون حاجة إلى موافقة TAKI ودون انتظار أيّ مدّة</strong>.
                            {' '}<strong>والحكمُ في الاسترداد سياسةُ المتجر المُعلَنة وحدها</strong> —
                            تقرأها في صفحة المتجر وفي صفحة العرض قبل أن تحجز، وهي المرجع بينك وبينه.
                            و<strong>TAKI لا تفرض مدّةً ولا تبتّ ولا تُلزم تاجراً بردّ</strong>: دورُها أن
                            تُتيح الأداة وتُسجّل ما جرى وتُبلّغ الطرفين. وبعض التجّار قد لا يُفعّلون
                            زرّ الردّ الفوريّ أصلاً، فيبقى طريقُك إليهم طلبَ الاسترداد المعتاد أدناه.
                            {' '}وهذا ضمانٌ <strong>إجرائيّ</strong> لا ماليّ: TAKI لا تحتفظ بمالك في أيّ لحظة —
                            المبلغ في حساب التاجر لدى مزوّد الدفع، <strong>والردّ ينفّذه ذلك المزوّد لا المنصّة</strong>.
                            ومدّة وصول المبلغ إلى بطاقتك تحدّدها جهة الدفع (بنكك أو بوّابة التاجر) لا TAKI.
                        </>
                    ) : (
                        <>
                            <strong>One-tap refund by the merchant:</strong> at any time, from their own
                            dashboard, the merchant can instruct their payment gateway to return the
                            amount to your card — <strong>with no approval from TAKI and no waiting
                            period</strong>.
                            {' '}<strong>The merchant's published policy is what governs a refund</strong> —
                            you can read it on the store page and on the deal page before you book, and it is
                            the reference between you and them. <strong>TAKI sets no time limit, makes no
                            ruling, and cannot compel a merchant to refund</strong>: its role is to provide the
                            tool, record what happened, and notify both sides. Some merchants may not enable
                            the one-tap refund at all, in which case the usual refund request below applies.
                            {' '}This is a <strong>procedural</strong> guarantee, not a financial one: TAKI never
                            holds your money — it sits in the merchant's account at their payment provider,
                            <strong> and the refund is executed by that provider, not by the platform</strong>.
                            The time it takes to reach your card is set by the payment provider (your bank or
                            the merchant's gateway), not TAKI.
                        </>
                    )}
                </Paragraph>
                <Bullets items={isRTL ? [
                    <><strong>TAKI ليست طرفاً في استرداد ثمن المشتريات بين المشتري والتاجر</strong> — لأنّ ثمن البضاعة لم يَمُرّ أصلاً عبر TAKI.</>,
                    <><strong>المُسائَل الأوّل والوحيد عن استرداد الثمن هو التاجر</strong> الذي تمّ الشراء منه؛ وكلّ ادعاء بشأن جودة، عيب، مطابقة وصف، أو عيب تصنيع يُرفَع للتاجر مباشرة.</>,
                    <>اطّلع — قبل الحجز — على سياسة الاسترداد المُعلَنة في صفحة المتجر أو العرض (إن أُتيحت)، وأسأل التاجر مباشرة عبر شات الحجز عن أيّ تفاصيل قبل تأكيد الاستلام.</>,
                    <>الفئات التي عادةً ما تكون <strong>غير قابلة للاسترداد</strong> بطبيعتها وفقاً للأنظمة السعودية ولسياسات معظم التجار: المواد الغذائية الطازجة بعد فتح/استهلاك، منتجات العناية الشخصية المفتوحة، الخدمات المُقدَّمة فعلاً (قصّ شعر، تدليك، إلخ.)، الخدمات الفورية المُستهلَكة.</>,
                    <>إذا فشل التواصل مع التاجر، أو رفض التاجر تطبيق سياسته المُعلَنة، أو نشأ خلاف، يمكنك رفع شكوى للإدارة عبر {sendComplaintPlace(true)}. تتدخّل TAKI <strong>كميسِّر للتواصل فقط</strong> دون أن تكون ملزَمة بنتيجة معيّنة.</>,
                    <>للنزاعات التي لا تُحلّ ودّياً، يحقّ للمشتري التقدّم للجهات الرقابية السعودية المذكورة في القسم 7.</>,
                ] : [
                    <><strong>TAKI is not a party to refunds between buyer and merchant</strong> — because the price of the goods never passed through TAKI in the first place.</>,
                    <><strong>The first and sole party answerable for a refund is the merchant</strong> from whom the purchase was made; any claim concerning quality, defect, fitness for description, or manufacturing fault must be raised with the merchant directly.</>,
                    <>Before booking, review the refund policy published on the store or offer page (where provided), and ask the merchant directly through the booking chat about any detail before confirming receipt.</>,
                    <>Categories typically <strong>not refundable</strong> by their nature under Saudi laws and most merchants' policies include: fresh food after opening or consumption, opened personal-care products, services already rendered (haircuts, massages, etc.), and immediately consumed services.</>,
                    <>If you cannot reach the merchant, the merchant refuses to honour its published policy, or a dispute arises, you may raise a complaint with the administration through {sendComplaintPlace(false)}. TAKI may intervene <strong>only as a facilitator of communication</strong> and is not bound to any specific outcome.</>,
                    <>For disputes that cannot be resolved amicably, the buyer may approach the Saudi regulatory authorities listed in Section 7.</>,
                ]} />
                <div className="bg-amber-50 border-2 border-amber-200 rounded-2xl p-4 my-3">
                    <p className="text-sm font-bold text-amber-900 leading-relaxed">
                        {isRTL ? (
                            <>
                                ⚠️ <strong>تنبيه مهم</strong>: عند الحجز، أنت تُبرم عقداً مباشرةً مع
                                التاجر — لا مع TAKI. أيّ مطالبة باسترداد الثمن المدفوع للتاجر،
                                أو تعويض، أو إصلاح، أو استبدال، تُوجَّه للتاجر مباشرةً وتسري بحسب
                                سياسته المُعلَنة وبحسب الأنظمة السعودية لحماية المستهلك.
                            </>
                        ) : (
                            <>
                                ⚠️ <strong>Important notice</strong>: when you book, you enter
                                into a contract directly with the merchant — not with TAKI.
                                Any claim for refund of the price paid to the merchant, or for
                                compensation, repair or exchange, must be addressed to the
                                merchant directly and is governed by its published policy and
                                by Saudi consumer-protection law.
                            </>
                        )}
                    </p>
                </div>

                {/* 🔴 v16.77 — الأرضيّةُ النظاميّة لحقّ العدول. كانت الوثيقةُ تقول
                    «سياسةُ التاجر هي الحاكمة» بلا ذكرِ الحدّ الذي لا تنزل تحته —
                    والمادةُ ١٣ من نظام التجارة الإلكترونيّة تضعه.
                    🪤 والاستثناءاتُ **بنصّ النظام لا بتلخيصه**: النظامُ يستثني
                       «خدماتِ إيواءٍ أو نقلٍ أو إطعام»، ولا يستثني «الحجوزات
                       المؤرّخة» ولا «الفعاليات» ولا «التذاكر» — وهي صياغاتٌ
                       شائعةٌ في المواقع تُوسّع الاستثناءَ على حساب المستهلك.
                    🪤 ولا يُكتب الرقمُ «سبعة» إلا لأن **نظاماً سعودياً يُسمّى في
                       نفس الجملة** يحدّده — وهو الاستثناءُ الوحيد من قاعدة
                       «لا تُكتب مدّةٌ برقم». */}
                <Paragraph>
                    {isRTL ? (
                        <>
                            <strong>والحدُّ الأدنى النظاميّ لا تنزل تحته سياسةُ أيّ تاجر:</strong>{' '}
                            تنصّ <strong>المادة الثالثة عشرة من نظام التجارة الإلكترونية
                            السعودي</strong> على أنّ «للمستهلك — في غير الحالات المنصوص
                            عليها في الفقرة (٢) من هذه المادة — فسخَ العقد خلال الأيام
                            السبعة التالية لتاريخ تسلّمه المنتج أو لتاريخ التعاقد على تقديم
                            الخدمة، ما دام أنه لم يستخدم منتجَ موفّر الخدمة أو لم يستفد من
                            خدمته». وسياسةُ التاجر المعلَنة قد تكون <strong>أكرمَ</strong> من
                            هذا الحدّ فتُعمل، ولا يجوز أن تكون <strong>أضيقَ</strong> منه.
                        </>
                    ) : (
                        <>
                            <strong>A statutory floor that no merchant policy may fall below:</strong>{' '}
                            <strong>Article 13 of the Saudi E-Commerce Law</strong> provides that
                            a consumer may — other than in the cases set out in paragraph (2) of
                            that Article — rescind the contract within the seven days following
                            the date they receive the product or the date of contracting for the
                            service, so long as they have not used the provider’s product or
                            benefited from its service. A merchant’s published policy may be
                            <strong> more</strong> generous than this floor and will then apply;
                            it may not be <strong>less</strong>.
                        </>
                    )}
                </Paragraph>
                <Bullets items={isRTL ? [
                    <><strong>والحالاتُ التي لا يسري فيها هذا الحقّ</strong> — بنصّ الفقرة (٢) من المادة نفسِها: منتجاتٌ مُصنَّعةٌ بناءً على طلب المستهلك أو وفقاً لمواصفاته · أشرطةُ فيديو أو أسطوانات أو أقراصٌ مدمجة أو برامجُ معلوماتيّة <strong>جرى استخدامها</strong> · شراءُ صحفٍ أو مجلّاتٍ أو منشوراتٍ أو كتب · عيبٌ ظهر في المنتج <strong>بسبب سوء حيازة المستهلك</strong> · خدماتُ <strong>إيواءٍ أو نقلٍ أو إطعام</strong> · منتجاتُ تحميل البرامج عبر الإنترنت.</>,
                    <><strong>وما يعني هذا عملياً على TAKI:</strong> عروضُ المطاعم والمقاهي ودورِ الضيافة والنقل تقع في الاستثناء النظاميّ، فالحكمُ فيها لسياسة التاجر المعلَنة وحدها. وما عداها — كالسلع والمنتجات — يبقى محكوماً بالحدّ الأعلاه ما لم تكن أكرمَ منه سياسةُ التاجر.</>,
                    <><strong>وإخلالُ التاجر يُسقط كلَّ قيد:</strong> إن لم يُنفّذ التاجرُ في الموعد المتّفق عليه، أو تعذّر تقديمُ الخدمة أو العرض بالوصف والشروط المعلنة على المنصّة، استحقّ المشتري كاملَ المبلغ دون رسومٍ ولا خصم — مهما قالت سياسةُ ذلك التاجر.</>,
                    <><strong>والتنفيذُ على التاجر لا على المنصّة:</strong> TAKI لا تحتفظ بمالك في أيّ لحظة، فالردُّ يأمر به التاجرُ بوّابتَه. ودورُ المنصّة أن تُسجّل وتُبلّغ وتُتابع، وأن تتّخذ بحقّ المتقاعس ما في «صلاحيّات الإدارة» من تعليقٍ وإيقاف.</>,
                ] : [
                    <><strong>The cases in which this right does not apply</strong> — by the text of paragraph (2) of the same Article: products manufactured at the consumer’s request or to their specifications · video tapes, discs, CDs or software <strong>that have been used</strong> · the purchase of newspapers, magazines, publications or books · a defect that appeared <strong>through the consumer’s mishandling</strong> · services of <strong>accommodation, transport or catering</strong> · products downloaded online.</>,
                    <><strong>What that means in practice on TAKI:</strong> restaurant, café, hospitality and transport offers fall within the statutory exception, so the merchant’s published policy alone governs them. Everything else — goods and products — remains governed by the floor above unless the merchant’s policy is more generous.</>,
                    <><strong>A merchant’s breach removes every restriction:</strong> if the merchant fails to perform on the agreed date, or the service or offer cannot be provided with the description and conditions published on the platform, the buyer is entitled to the full amount with no fee or deduction — whatever that merchant’s policy says.</>,
                    <><strong>And execution is on the merchant, not the platform:</strong> TAKI never holds your money, so the refund is ordered by the merchant through their own gateway. The platform’s role is to record, notify and follow up, and to apply the suspension powers in “Platform powers” against a merchant who fails to act.</>,
                ]} />
            </Section>

            <Section n={3} title={isRTL ? '📅 إلغاء الحجز (للمشتري)' : '📅 Cancelling a booking (buyers)'}>
                <Bullets items={isRTL ? [
                    'الحجز بالدفع عند الاستلام التزام مبدئيّ لا دفع — لا يُحجز أيّ مبلغ على بطاقتك ولا يلتزم أيّ مال للمنصّة. أمّا إن اخترت الدفع الإلكتروني فالمبلغ يُخصم فعلاً ويذهب إلى حساب التاجر مباشرةً، ولا يمرّ بـTAKI في أيّ لحظة.',
                    <>مدّة صلاحية الحجز <strong>يحدّدها المتجر</strong> وتظهر لك قبل التأكيد، وافتراض المنصّة — لمتجرٍ لم يحدّد — <HoldHours kind="pickup" />{deliveryOn && <> لطلب الاستلام و<HoldHours kind="delivery" /> لطلب التوصيل</>}: إن لم تستلم خلالها يُلغى الحجز تلقائياً وتعود الكمّية (بما فيها كمّيات النسخ المحجوزة) للعرض — دون أيّ التزام مالي عليك. {deliveryOn && 'وفي التوصيل تتوقّف المهلة بمجرّد انطلاق المندوب. '}والطلب المدفوع إلكترونياً لا يُلغى تلقائياً.</>,
                    'الإجمالي الظاهر عند الحجز (النسخ + الإضافات المختارة) يُدفع للتاجر مباشرةً عند الاستلام — لا تستلم TAKI أيّ جزء منه.',
                    <><strong>الطلب غير المدفوع</strong> (الدفع عند الاستلام): يحقّ لك إلغاؤه في أيّ وقت قبل انتهاء صلاحيّته من صفحة «حجوزاتي» بضغطة واحدة، دون أيّ رسوم أو غرامات — وتعود الكمّيات المحجوزة للعرض فوراً، ولا يترتّب عليه أيّ مبلغ لأنّه لا دفع تمّ أصلاً.</>,
                    <><strong>الطلب المدفوع إلكترونياً لا يُلغى بضغطة واحدة.</strong> المال في حساب التاجر لا عند TAKI، فالإلغاء وحده يتركك بلا بضاعة ولا مال. الزرّ في «حجوزاتي» يُرسل <strong>طلب إلغاء واسترداد</strong> يصل التاجر فوراً، ويبقى طلبك قائماً حتى يبتّ فيه.</>,
                    <>قرار الاسترداد وتنفيذه على <strong>التاجر</strong> وفق سياسته المُعلَنة في صفحة متجره وصفحة العرض. TAKI تُسجّل طلبك وتُبلّغ التاجر وتُثبت ما جرى بتاريخ ومرجع ومبلغ وتُظهره إشعاراً دائناً على فاتورتك — ولا تحتفظ بالمال ولا تردّه ولا تبتّ في الخلاف.</>,
                    'إن اضطرّ التاجر لإلغاء طلب مدفوع (نفاد البضاعة مثلاً) يُسجَّل المبلغ ديناً عليه لك ويصلك إشعار بذلك، ثم إشعارٌ ثانٍ عند تأكيده التحويل.',
                    `إذا رفض التاجر الاسترداد خلافاً لسياسته المُعلَنة، ارفع شكوى عبر ${sendComplaintPlace(true)}. تتدخّل TAKI ميسِّرةً للتواصل دون أن تكون ملزَمة بنتيجة معيّنة.`,
                    'مدّة وصول المبلغ المُعاد إلى حسابك تحدّدها جهة الدفع (بنكك أو بوابة التاجر) لا TAKI.',
                    'إذا لم تحضر خلال مدّة صلاحية الحجز، يحقّ للتاجر إلغاء الحجز من جانبه — وإن كان مدفوعاً سرى عليه مسار الاسترداد أعلاه.',
                    'الإكثار من الحجز دون نيّة الحضور قد يُعرّض حسابك لتقييد أو تعليق وفقاً لتقدير الإدارة (لأنّه يُضرّ بثقة التجار في المنصّة).',
                ] : [
                    'A cash-on-collection booking is a preliminary commitment, not a payment — no amount is held on your card and no money is owed to the platform. If you choose online payment, the amount is actually charged and goes straight to the merchant\'s account; it never passes through TAKI.',
                    <>The booking window is <strong>set by the store</strong> and shown to you before you confirm; the platform default — for a store that has not set its own — is <HoldHours kind="pickup" />{deliveryOn && <> for pickup and <HoldHours kind="delivery" /> for delivery</>}: if you do not collect within that window, it is cancelled automatically and the quantity (including reserved version quantities) returns to the offer — at no financial obligation on you. {deliveryOn && 'For delivery the clock stops once the courier departs. '}A card-paid order is never auto-cancelled.</>,
                    'The total shown at booking (versions + selected add-ons) is paid directly to the merchant on receipt — TAKI receives no part of it.',
                    <><strong>Unpaid orders</strong> (cash on collection): you may cancel at any time before expiry from «My Bookings» in a single tap, with no fees or penalties — the reserved quantities return immediately and no amount arises, because no payment was made.</>,
                    <><strong>A card-paid order cannot be cancelled with one tap.</strong> The money sits in the merchant's account, not with TAKI, so a bare cancellation would leave you with neither goods nor money. The button in «My Bookings» sends a <strong>cancellation and refund request</strong> to the merchant, and your order stands until they decide.</>,
                    <>The refund decision and its execution rest with the <strong>merchant</strong>, under the policy published on their store page and deal page. TAKI records your request, notifies the merchant, documents what happened with a date, a reference and an amount, and shows it as a credit note on your invoice — it never holds the money, cannot return it and does not adjudicate.</>,
                    'If the merchant must cancel a paid order (out of stock, say), the amount is recorded as owed to you and you are notified, then notified again when they confirm the transfer.',
                    `If a merchant refuses a refund contrary to their published policy, raise a complaint through ${sendComplaintPlace(false)}. TAKI intervenes as a facilitator without being bound to any particular outcome.`,
                    'The time for a refunded amount to reach your account is set by the payment provider (your bank or the merchant\'s gateway), not TAKI.',
                    'If you do not attend within the pickup window, the merchant may cancel the booking from their side — and if it was paid, the refund path above applies.',
                    'Frequent bookings without intention to attend may lead to your account being restricted or suspended at the administration\'s discretion (since this undermines merchants\' trust in the platform).',
                ]} />
            </Section>

            <Section n={4} title={isRTL ? '💳 اشتراك التاجر — اشترك، وأوقف التجديد متى تشاء' : '💳 Merchant subscription — subscribe, and stop renewal anytime'}>
                <Paragraph>
                    {isRTL ? (
                        <>
                            هذا القسم يَسري <strong>على التاجر</strong> فقط، عند تفعيل خدمة الاشتراك
                            المدفوع للتجار. لا علاقة له بالمشتري الذي يبقى استخدامه للمنصّة
                            مجاناً.
                        </>
                    ) : (
                        <>
                            This section applies <strong>to merchants only</strong>, where the
                            paid merchant-subscription service is enabled. It does not affect
                            buyers, whose use of the platform remains free.
                        </>
                    )}
                </Paragraph>
                <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-4 my-3">
                    <div className="text-base font-extrabold text-emerald-900 mb-2">
                        {isRTL ? 'كيف يعمل الاشتراك؟' : 'How does the subscription work?'}
                    </div>
                    <ol className="list-decimal ps-6 space-y-2 text-sm text-emerald-900 font-medium">
                        {isRTL ? (
                            <>
                                <li>إن مُنح التاجر مدةً مجانية <strong>فلا يُسحب منه شيء عند انتهائها</strong>: تتوقف عروضه عن الظهور حتى يختار باقة بنفسه.</li>
                                <li>يدفع التاجر مبلغ الباقة بالطريقة التي تعرضها له صفحة الاشتراك: بوّابة دفع مُرخَّصة، أو متجر التطبيقات إن كان الشراء من داخل التطبيق.</li>
                                <li>يُفعَّل الاشتراك عند تأكيد الدفع، ويبقى نافذاً <strong>للمدّة المحدَّدة في الباقة</strong>.</li>
                                <li>تبيّن صفحة الاشتراك متى تنتهي الباقة وهل <strong>تتجدَّد تلقائياً</strong>: فما اشتُري من داخل التطبيق يتجدَّد بنفس الباقة عند نهاية كلّ مدّة، وما دُفع مرة واحدة أو فعّلته الإدارة للتاجر ينتهي في تاريخه ولا يتجدَّد وحده. ويصل التاجر <strong>تذكير</strong> قبل أن يتجدَّد ما اشتراه من التطبيق، وقبل أن تنتهي باقته إن كانت عروضه ستتوقّف عن الظهور بعدها أو ينزل سقف مواقعه.</li>
                                <li>في أيّ لحظة، يحقّ للتاجر <strong>إيقاف التجديد التلقائي</strong> — من صفحة الاشتراك، أو من حساب متجر التطبيقات إن كان الشراء من داخل التطبيق. وعند الإيقاف: <strong>يبقى الاشتراك نافذاً حتى نهاية المدّة المدفوعة</strong>، ثم يتوقّف <strong>دون أيّ سحب إضافي</strong>.</li>
                                <li>بعد التوقّف يتوقّف ظهور العروض تلقائياً حتى يُجدِّد التاجر بنفسه، ويُعيد تفعيل عروضه بما يوافق سقف المواقع في باقته؛ والانتقال لباقة أدنى يسري بسقفها الجديد فور انتهاء الباقة الأعلى.</li>
                            </>
                        ) : (
                            <>
                                <li>If the merchant was given a free period, <strong>nothing is charged when it ends</strong>: their offers stop appearing until they choose a package themselves.</li>
                                <li>The merchant pays the package fee in the way the subscription page offers them: a licensed payment gateway, or the app store if the purchase is made inside the app.</li>
                                <li>The subscription is activated once the payment is confirmed and remains effective for <strong>the period specified in the package</strong>.</li>
                                <li>The subscription page shows when the package ends and whether it <strong>renews automatically</strong>: what was bought inside the app renews at the same package at the end of each period, and a package that is paid for once or activated by the administration for the merchant ends on its date and does not renew by itself. The merchant receives a <strong>reminder</strong> before what they bought in the app renews, and before their package ends if their offers will stop appearing afterwards or their location limit will go down.</li>
                                <li>At any moment, the merchant may <strong>turn off auto-renewal</strong> — from the subscription page, or from their app-store account if bought inside the app. On turning it off: <strong>the subscription remains effective until the end of the paid period</strong>, then stops <strong>with no further charge</strong>.</li>
                                <li>After it stops, the offers stop appearing automatically until the merchant renews themselves, re-activating them within the location cap of their package; a downgrade takes effect at the lower cap as soon as the higher package ends.</li>
                            </>
                        )}
                    </ol>
                </div>
                {/* 🔴 v15.67 — الشراءُ داخل تطبيق المتجرين: المالُ عند أبل أو قوقل
                    لا عندنا، فما نَعِد به هنا يجب أن يكون ما نملكه فعلاً. وبلا
                    هذا القسم كانت الوثيقةُ تَعِد بإيقافٍ «من صفحة الاشتراك»
                    وبردٍّ عند خطأٍ تقنيّ — ونحن لا نملك أيّاً منهما في هذا
                    المسار. (ووثيقةٌ تَعِد بما لا يُنفَّذ أسوأُ من وثيقةٍ لا تَعِد.) */}
                <div className="bg-amber-50 border-2 border-amber-200 rounded-2xl p-4 my-3">
                    <div className="text-base font-extrabold text-amber-900 mb-2">
                        {isRTL ? 'وإن كان الاشتراك قد شُري من داخل التطبيق'
                               : 'If the subscription was bought inside the app'}
                    </div>
                    <ul className="list-disc ps-6 space-y-2 text-sm text-amber-900 font-medium">
                        {isRTL ? (
                            <>
                                <li>تُلزم متاجرُ التطبيقات (App Store و Google Play) بأن يكون
                                    شراءُ الاشتراكات الرقميّة داخل التطبيق <strong>بنظام دفعها
                                    هي</strong>. وفي هذه الحالة <strong>يُحصَّل المبلغ لدى
                                    المتجر لا لدى TAKI</strong>، ولا يمرّ بحساباتنا في أيّ لحظة.</li>
                                <li>التجديدُ والإلغاءُ يُداران من <strong>حساب التاجر في
                                    المتجر</strong>، لا من صفحة الاشتراك عندنا — وصفحتُنا لا
                                    تستطيع إيقافَ تجديدٍ أنشأه المتجر. ومكانُ الإلغاء وشروطُه
                                    وتوقيتُه يُحدّدها المتجرُ ويُعلنها على شاشة الشراء.</li>
                                <li>وطلباتُ الاسترداد لهذا الاشتراك تَخضع
                                    <strong> لسياسة ذلك المتجر</strong> وتُقدَّم إليه مباشرةً.
                                    و<strong>TAKI لا تستطيع إصدار ردٍّ لمبلغ لم تستلمه</strong> —
                                    لكنّها تُسجّل طلبك وتُزوّدك بما يَلزم من إثباتٍ وتُعاونك عليه.</li>
                                <li>والردُّ عند خطأٍ تقنيّ منّا، كما تصفه هذه السياسة، يسري على ما
                                    دُفع<strong> عبر بوّابة الدفع لدينا</strong> وحده.</li>
                            </>
                        ) : (
                            <>
                                <li>App stores (the App Store and Google Play) require digital
                                    subscriptions bought inside an app to use
                                    <strong> their own payment system</strong>. In that case
                                    <strong> the money is collected by the store, not by TAKI</strong>,
                                    and never passes through our accounts.</li>
                                <li>Renewal and cancellation are managed from
                                    <strong> your store account</strong>, not from our subscription
                                    page — our page cannot stop a renewal the store created. Where
                                    and how to cancel, and by when, is set by the store and
                                    disclosed on its purchase screen.</li>
                                <li>Refund requests for such a subscription are governed by
                                    <strong> that store's policy</strong> and are submitted to it
                                    directly. <strong>TAKI cannot refund money it never
                                    received</strong> — but we will record your request, provide
                                    any evidence needed, and assist you with it.</li>
                                <li>Refunds for a technical error on our side, as described in this
                                    policy, apply only to what was paid <strong>through our own
                                    payment gateway</strong>.</li>
                            </>
                        )}
                    </ul>
                </div>
                <Paragraph>
                    {isRTL ? (
                        <>
                            هذا النموذج — «أوقف التجديد متى تشاء، واستفد حتى نهاية المدّة
                            المدفوعة» — مماثل لنماذج Netflix و Spotify
                            و iCloud المعتمَدة دولياً، مع تذكير مُسبق قبل كلّ تجديد
                            يُحصَّل فيه مبلغ. وهو متوافق
                            مع مبدأ «العقد شريعة المتعاقدين» المنصوص عليه في نظام المعاملات
                            المدنية السعودي.
                        </>
                    ) : (
                        <>
                            This model — «Turn off renewal anytime and benefit until the
                            end of the paid period» — mirrors
                            the internationally accepted models of Netflix, Spotify and
                            iCloud, with an advance reminder before every renewal that is
                            charged. It is
                            consistent with the principle that «the contract is the law of
                            the parties» as set out in the Saudi Civil Transactions Law.
                        </>
                    )}
                </Paragraph>
            </Section>

            <Section n={5} title={isRTL ? '❌ متى لا يحقّ استرداد اشتراك التاجر' : '❌ When merchant subscriptions are non-refundable'}>
                <Paragraph>
                    {isRTL
                        ? 'لا يحقّ للتاجر استرداد أيّ مبلغ من اشتراكه في الحالات التالية:'
                        : 'A merchant is not entitled to a refund of any subscription amount in the following cases:'}
                </Paragraph>
                <Bullets items={isRTL ? [
                    'بعد إتمام عملية الدفع — لأنّ الخدمة بدأت فوراً وبدأ ظهور التاجر على المنصّة.',
                    'بعد نشر أيّ عرض على المنصّة (ولو عرضاً واحداً، ولو لدقيقة) — لأنّه استفاد من الخدمة المدفوعة.',
                    'عند إيقاف التاجر للتجديد التلقائي في أيّ يوم خلال المدّة المدفوعة — يبقى الاشتراك نافذاً للنهاية ولا يُسترَدّ جزء منه.',
                    'عند تعليق حساب التاجر بسبب مخالفة شروط الاستخدام أو الأنظمة السعودية — لا يُسترَدّ المبلغ المتبقّي من الفترة المدفوعة.',
                    'بعد مرور 7 أيام على تاريخ المعاملة — حتى لو لم يستخدم التاجر الخدمة، تَسقط الفترة النظامية للمطالبة وفقاً لحقّ العدول المنصوص عليه في نظام التجارة الإلكترونية السعودي.',
                    'إذا كان السبب «غيّرت رأيي»، «وجدت بديلاً أرخص»، «النتائج لم ترقَ لتوقّعاتي»، «اكتسبت زبائن أقلّ من المتوقّع» — هذه ليست أسباباً موجبة للاسترداد بعد إتمام الدفع.',
                    'مبلغ التجديد التلقائي بعد وصول التذكير المُسبق دون إيقاف التجديد — لأنّ التاجر مُكِّن من الإيقاف قبل التجديد بعدّة أيام.',
                ] : [
                    'After payment has been completed — because the service starts immediately and the merchant\'s listing appears on the platform.',
                    'After publishing any offer on the platform (even one offer, even for one minute) — because the merchant has benefited from the paid service.',
                    'Where the merchant turns off auto-renewal on any day of the paid period — the subscription remains effective until the end and no part of it is refunded.',
                    'Where the merchant\'s account is suspended for breach of the Terms of Service or Saudi laws — no portion of the remaining paid period is refunded.',
                    'After 7 days have elapsed since the transaction date — even if the merchant has not used the service, the statutory window for claiming has expired, in line with the right of withdrawal under the Saudi E-Commerce Law.',
                    'Where the reason is «I changed my mind», «I found a cheaper alternative», «results fell short of expectations», or «I gained fewer customers than expected» — these are not valid grounds for refund after payment.',
                    'An auto-renewal charge made after the advance reminder reached the merchant and renewal was not turned off — because the merchant was enabled to stop it several days before the renewal.',
                ]} />
            </Section>

            <Section n={6} title={isRTL ? '✅ حالات استثنائية قد يُنظَر فيها بالاسترداد' : '✅ Exceptional cases where a refund may be considered'}>
                <Paragraph>
                    {isRTL ? (
                        <>
                            قد تَنظر الإدارة — وفق تَقديرها والأنظمة المعمول بها — في استرداد المبلغ
                            المدفوع للمنصّة (كلّياً أو جزئياً) في حالات استثنائية محدودة، مع تقديم
                            إثبات قاطع، ومن أمثلتها:
                        </>
                    ) : (
                        <>
                            The administration may consider — at its discretion and in
                            accordance with applicable law — refunding the amount paid to the
                            platform (in whole or in part) in limited exceptional cases, on
                            submission of conclusive evidence, such as:
                        </>
                    )}
                </Paragraph>
                <Bullets items={isRTL ? [
                    <><strong>خطأ تقنيّ من المنصّة</strong>: سحب المبلغ مرّتين عن نفس الفترة، أو خصم بدون تفعيل اشتراك — <strong>في الاشتراكات المدفوعة عبر بوّابتنا</strong>؛ أمّا ما شُري من داخل التطبيق فالردُّ يُطلب من المتجر لأن المبلغ لديه.</>,
                    <><strong>سحب بدون موافقة</strong>: استخدام طرف آخر بطاقة التاجر دون إذنه — مع تقديم بلاغ شرطة وتجميد البطاقة وإثبات بنكي.</>,
                    <><strong>انقطاع جوهريّ ومُطوَّل في الخدمة من جانب المنصّة</strong> يَحول دون الانتفاع بها — قد تَنظر الإدارة في تعويض مناسب وفق تقديرها.</>,
                    <><strong>إنهاء حساب التاجر من قِبَل الإدارة بدون مخالفة منه</strong> — قد يُنظَر في ردّ ما تبقّى من الفترة المدفوعة وفق تقدير الإدارة.</>,
                ] : [
                    <><strong>A technical error of the platform</strong>: charging the amount twice for the same period, or charging without activating a subscription — <strong>for subscriptions paid through our own gateway</strong>; for anything bought inside the app, the refund is requested from the store, because the store holds the money.</>,
                    <><strong>Unauthorised charge</strong>: a third party used the merchant's card without authorisation — supported by a police report, card freeze, and bank evidence.</>,
                    <><strong>A substantial and prolonged service outage on the platform's side</strong> that prevents use — the administration may consider appropriate compensation at its discretion.</>,
                    <><strong>Termination of the merchant's account by the administration without any breach on the merchant's part</strong> — the remaining portion of the paid period may be considered for refund at the administration's discretion.</>,
                ]} />
                <Paragraph>
                    {isRTL ? (
                        <>
                            تُقدَّم المطالبة بالاسترداد <strong>خلال مدّة معقولة</strong> من تاريخ الواقعة،
                            عبر {sendComplaintPlace(true)}، مع إرفاق ما يَلزم من إثباتات:
                        </>
                    ) : (
                        <>
                            The refund claim <strong>should be submitted within a reasonable
                            period</strong> of the incident, through {sendComplaintPlace(false)}, attaching:
                        </>
                    )}
                </Paragraph>
                <Bullets items={isRTL ? [
                    'رقم العملية وتاريخها.',
                    'لقطة شاشة لكشف البنك (مع إخفاء رقم البطاقة).',
                    'وصف مفصَّل للمشكلة.',
                    'أيّ إثبات إضافي (بلاغ شرطة، إيميل تأكيد، إلخ.).',
                ] : [
                    'The transaction number and date.',
                    'A screenshot of the bank statement (with the card number masked).',
                    'A detailed description of the problem.',
                    'Any further evidence (police report, confirmation email, etc.).',
                ]} />
            </Section>

            <Section n={7} title={isRTL ? '⏱️ مدّة معالجة طلبات الاسترداد المقبولة' : '⏱️ Processing time for approved refund requests'}>
                <Bullets items={isRTL ? [
                    'تُراجَع طلبات الاسترداد المقبولة خلال مدّة معقولة من استلامها كاملةً مع كامل المستندات.',
                    'في حال قبول الطلب، يُحوَّل المبلغ خلال مدّة معقولة إلى وسيلة الدفع الأصلية، وفق الأنظمة المعمول بها ولوائح البنك المركزي السعودي.',
                    'قد تَستغرق الإجراءات البنكية أو شبكات البطاقات (مدى / Visa / Mastercard) مدّة إضافية خارجة عن سيطرة المنصّة.',
                    'لا تتحمّل TAKI أيّ تأخير من الجهة البنكية بعد إتمام التحويل من جانبها.',
                ] : [
                    'Approved requests are reviewed within a reasonable period of being received complete with all supporting documents.',
                    'If accepted, the amount is transferred within a reasonable period to the original payment method, in accordance with applicable regulations and the Saudi Central Bank rules.',
                    'Banking procedures or card networks (mada / Visa / Mastercard) may take additional time beyond the platform\'s control.',
                    'TAKI bears no responsibility for any delay caused by the banking side once the transfer has been completed on TAKI\'s end.',
                ]} />
            </Section>

            <Section n={8} title={isRTL ? '🚫 لا تنازل عن الحقوق النظامية' : '🚫 No waiver of statutory rights'}>
                <Paragraph>
                    {isRTL
                        ? 'لا تُلغي هذه السياسة الحقوق النظامية المكفولة للمستهلك في:'
                        : 'This policy does not waive any of the consumer\'s statutory rights under:'}
                </Paragraph>
                <Bullets items={isRTL ? [
                    'نظام التجارة الإلكترونية السعودي ولائحته التنفيذية.',
                    'نظام حماية المستهلك.',
                    'لوائح البنك المركزي السعودي للمدفوعات الإلكترونية.',
                    'نظام حماية البيانات الشخصية لأيّ شأن متعلّق بمعالجة بيانات الدفع.',
                ] : [
                    'The Saudi E-Commerce Law and its implementing regulations.',
                    'The Consumer Protection Law.',
                    'The Saudi Central Bank\'s regulations for electronic payments.',
                    'The Personal Data Protection Law in any matter relating to the processing of payment data.',
                ]} />
                <Paragraph>
                    {isRTL
                        ? 'إذا اعتقد المستخدم أنّ حقّاً من حقوقه النظامية انتُهك، يحقّ له التقدّم للجهات التالية حسب طبيعة الشكوى:'
                        : 'If a user believes that any of their statutory rights has been infringed, they may approach the following authorities depending on the nature of the complaint:'}
                </Paragraph>
                <Bullets items={isRTL ? [
                    <><strong>وزارة التجارة</strong> — <a href="https://mc.gov.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">mc.gov.sa</a> — لقضايا التجارة الإلكترونية وحماية المستهلك.</>,
                    <><strong>منصّة معروف</strong> — <a href="https://maroof.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">maroof.sa</a> — لتوثيق المتاجر الإلكترونية والشكاوى عليها.</>,
                    <><strong>البنك المركزي السعودي (SAMA)</strong> — <a href="https://sama.gov.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">sama.gov.sa</a> — للنزاعات المتعلّقة بالمدفوعات الإلكترونية.</>,
                    <><strong>هيئة البيانات والذكاء الاصطناعي (SDAIA)</strong> — <a href="https://sdaia.gov.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">sdaia.gov.sa</a> — للشكاوى المتعلّقة بالخصوصية.</>,
                    'المحاكم التجارية السعودية المختصّة داخل المملكة العربية السعودية.',
                ] : [
                    <><strong>Ministry of Commerce</strong> — <a href="https://mc.gov.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">mc.gov.sa</a> — for e-commerce and consumer-protection matters.</>,
                    <><strong>Maroof Platform</strong> — <a href="https://maroof.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">maroof.sa</a> — for the accreditation of online stores and complaints against them.</>,
                    <><strong>Saudi Central Bank (SAMA)</strong> — <a href="https://sama.gov.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">sama.gov.sa</a> — for disputes relating to electronic payments.</>,
                    <><strong>Saudi Data &amp; AI Authority (SDAIA)</strong> — <a href="https://sdaia.gov.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">sdaia.gov.sa</a> — for complaints relating to privacy.</>,
                    'The competent Saudi commercial courts within the Kingdom of Saudi Arabia.',
                ]} />
            </Section>

            <Section n={9} title={isRTL ? 'إقرار وقبول' : 'Acknowledgement and acceptance'}>
                <Paragraph>
                    {isRTL ? (
                        <>
                            إتمام أيّ عملية دفع على TAKI، أو الاستمرار في استخدام المنصّة بعد
                            نشر هذه السياسة، يُعدّ إقراراً صريحاً بأنّك قرأتها، فهمتها، ووافقت
                            عليها قانونياً. ولا يحقّ لاحقاً التذرّع بعدم العلم أو عدم الفهم.
                        </>
                    ) : (
                        <>
                            Completing any payment on TAKI, or continuing to use the platform
                            after this policy has been published, constitutes an express
                            acknowledgement that you have read, understood and legally
                            accepted it. You may not later rely on a lack of knowledge or
                            understanding.
                        </>
                    )}
                </Paragraph>
                <Paragraph>
                    {isRTL ? (
                        <>
                            للاستفسارات الشائعة عن آلية الحجز والاستخدام، راجع{' '}
                            <a href="/faq" className="text-emerald-600 font-bold underline">الأسئلة الشائعة</a>{' '}
                            أو راسلنا عبر <a href="/contact" className="text-emerald-600 font-bold underline">صفحة اتصل بنا</a>.
                        </>
                    ) : (
                        <>
                            For common questions about how booking and use of the platform
                            work, see the{' '}
                            <a href="/faq" className="text-emerald-600 font-bold underline">Frequently Asked Questions</a>{' '}
                            or contact us through the <a href="/contact" className="text-emerald-600 font-bold underline">Contact Us</a> page.
                        </>
                    )}
                </Paragraph>
                {/* 🪤 وفي سياسةِ الاسترداد بالذات: هذه الوثيقةُ وحدَها تقول
                    «تاكي لا تحتفظ بالمال» — فمن يقولها يجب أن يكون معلومَ
                    الهويّة، وإلّا كان إعفاءً من مسؤوليّةٍ بلا مسؤولٍ معلوم. */}
                <OperatorIdentityBlock />
            </Section>
        </LegalLayout>
    );
};

export default Refund;
