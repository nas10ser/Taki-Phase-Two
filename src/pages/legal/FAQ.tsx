/**
 * FAQ — الأسئلة الشائعة / Frequently Asked Questions. Bilingual (v11.9).
 *
 * مبنيّة على نموذج accordion بسيط (details/summary) لأنها تعمل بدون JS إضافي،
 * متوافقة مع قارئات الشاشة، وتدعم البحث داخل المتصفّح (Ctrl+F) دون مفاجآت.
 */

import ChatWindowHours from '../../components/ChatWindowHours';
import React from 'react';
import { Link } from 'react-router-dom';
import { LEGAL_UPDATED } from '../../data/legalVersion';
import { sendComplaintPlace } from '../../data/complaints';
import { LegalLayout, Section } from './LegalLayout';
import { useApp } from '../../context/AppContext';
import HoldHours from '../../components/HoldHours';
import OperatorIdentityBlock from '../../components/OperatorIdentityBlock';
import { useOperatorIdentity } from '../../data/operatorIdentity';
import { isNative } from '../../native/capacitor';

interface QA {
    q: string;
    a: React.ReactNode;
}

/**
 * v17.38 — جملةٌ عن التوصيل: تظهر ما دامت الخدمةُ مشغَّلةً على المنصّة وحدها.
 * 🪤 والجوابُ يُكتب **تامّاً بدونها**: مخطّطُ الأسئلة لمحرّكات البحث يُبنى بلا
 *    إعداداتٍ حيّة، فيُسقط ما بين وسميها كلَّه (`scripts/build-faq-schema.js`).
 */
const IfDelivery: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { platformSettings } = useApp();
    return platformSettings?.deliveryEnabled === true ? <>{children}</> : null;
};

/** v17.40 — طريقٌ يختلف بين موقع تاكي وتطبيقه: يُكتب لكلٍّ ما يراه أمامه. ومحرّكاتُ البحث تأخذ نصَّ الموقع. */
const OnSite: React.FC<{ children: React.ReactNode }> = ({ children }) => (isNative() ? null : <>{children}</>);
const InApp: React.FC<{ children: React.ReactNode }> = ({ children }) => (isNative() ? <>{children}</> : null);

const Item: React.FC<QA> = ({ q, a }) => (
    <details className="group bg-[var(--card-bg)] border border-[var(--border-color)] rounded-2xl overflow-hidden transition-shadow open:shadow-md">
        <summary className="cursor-pointer list-none px-4 py-3.5 flex items-start gap-3 font-extrabold text-[var(--text-primary)] text-sm leading-relaxed hover:bg-[var(--gray-50)]">
            <span className="text-emerald-600 text-base mt-0.5 transition-transform group-open:rotate-90 select-none">▸</span>
            <span className="flex-1">{q}</span>
        </summary>
        <div className="px-4 pb-4 pt-1 text-sm leading-relaxed text-[var(--text-secondary)] space-y-2">
            {a}
        </div>
    </details>
);

const Group: React.FC<{ title: string; emoji: string; items: QA[] }> = ({ title, emoji, items }) => (
    <Section title={`${emoji} ${title}`}>
        <div className="space-y-2.5">
            {items.map((it, i) => <Item key={i} q={it.q} a={it.a} />)}
        </div>
    </Section>
);

// ============================================================
// كيف تتم الخدمة / How the service works
// ============================================================
const howItWorksAR: QA[] = [
    {
        q: 'ما هي منصّة TAKI باختصار؟',
        a: <p>TAKI منصّة سعودية رقمية لحجز عروض اليوم من التجار المحلّيين، تعمل عبر الموقع وتطبيق الهاتف. مهمّتنا أن نَربط المشتري الباحث عن صفقة بالتاجر الذي يريد تصريف مخزون أو زيادة الإقبال — بضغطة واحدة. والتصفّح والحجز مجانيان للمشتري.<IfDelivery> وإن أتاح التاجر التوصيل فرسومه يحدّدها هو وتظهر قبل التأكيد.</IfDelivery></p>,
    },
    {
        q: 'هل TAKI تبيع المنتجات بنفسها؟',
        a: <p><strong>لا</strong>. TAKI <strong>منصّة وسيطة فقط</strong>. لا تشتري، ولا تبيع، ولا تخزّن، ولا تشحن. التجار يَنشرون عروضهم بأنفسهم، والمشترون يحجزون ويذهبون لاستلام البضاعة/الخدمة من التاجر مباشرة.</p>,
    },
    {
        q: 'ما الفرق بين TAKI والمتاجر الإلكترونية التقليدية؟',
        a: <p>في المتجر الإلكتروني التقليدي تشتري المنتج، يُحجَز ثمنه، ويُشحَن إليك. في TAKI أنت <strong>تَحجِز عرضاً</strong>، تذهب إلى موقع التاجر في المدّة المحدّدة، تتفقّد البضاعة بنفسك وتدفع ثمنها مباشرةً للتاجر. وتستلم من المتجر: لا انتظار شحن ولا حجز مال على بطاقتك.<IfDelivery> وبعض التجار يتيح أيضاً التوصيل إلى عنوانك برسوم يحدّدها هو وتظهر لك قبل التأكيد.</IfDelivery> وقد تختار الدفع الإلكتروني إن أتاحه التاجر، فيُخصم المبلغ لحسابه مباشرة.</p>,
    },
    {
        q: 'كيف تَكسِب TAKI من المنصّة إذاً؟',
        a: <p>التصفّح والحجز مجانيان للمشتري: لا اشتراك ولا عمولة ولا رسوم خفية من المنصّة. مصدر الدخل (حالياً أو مستقبلاً) قد يكون اشتراكات التجار مقابل خدمات النشر والظهور، أو شراكات مع علامات تجارية.<IfDelivery> والمبلغ الوحيد الذي قد يدفعه المشتري فوق ثمن البضاعة هو <strong>رسوم التوصيل</strong> إن اختاره، ويحدّدها التاجر وتظهر قبل التأكيد.</IfDelivery></p>,
    },
    {
        q: 'هل TAKI متوفّرة في كل مدن السعودية؟',
        a: <p>نعم، المنصّة تغطّي جغرافياً كل مناطق المملكة. نشاط التجار يتركّز حالياً في المدن الكبرى، ويتوسّع تدريجياً بحسب انضمام التجار في كل منطقة.</p>,
    },
    {
        q: 'هل بياناتي محميّة؟',
        a: <p>نعم. نَلتزم بنظام حماية البيانات الشخصية السعودي ولوائحه التنفيذية، ونطبّق إجراءات وقائية فنّية وإدارية معقولة تجارياً لحماية بياناتك. للتفاصيل، راجع <a href="/privacy" className="text-emerald-600 font-bold underline">سياسة الخصوصية</a>.</p>,
    },
    {
        q: 'ما الذي يَحدث عند تَلقّي بَلاغ من مُستخدم؟',
        a: <p>تَستقبل الإدارة البلاغ وتُراجعه بحسب أولويّاتها وسلطتها التَقديرية. ولها — وَحدها — صلاحية اتّخاذ ما تَراه مناسباً (تَحذير، تَعليق، حذف، تَجميد) دون التزام بمدّة زمنية محدَّدة ودون شرح أسباب القرار. آليّات الكشف والعَتبات الداخلية تُعتبر أسراراً تَشغيلية لا يَحقّ لأيّ مستخدم الاطّلاع عليها.</p>,
    },
    {
        q: 'ما الذي يحدث عند نشوء خلاف بين المشتري والتاجر؟',
        a: <p>الخلاف يُحَلّ بين الطرفين مباشرة وفقاً لسياسة التاجر المُعلَنة والأنظمة السعودية لحماية المستهلك. تتدخّل TAKI كميسِّر للتواصل فقط عبر {sendComplaintPlace(true)}. للنزاعات التي لا تُحلّ ودّياً، يحقّ للطرف غير الراضي اللجوء إلى وزارة التجارة، منصّة معروف، أو المحاكم السعودية المختصّة.</p>,
    },
];

const howItWorksEN: QA[] = [
    {
        q: 'What is TAKI, in short?',
        a: <p>TAKI is a Saudi digital platform for booking daily offers from local merchants, available through the website and mobile app. Our mission is to connect shoppers searching for a deal with merchants who want to clear stock or drive footfall — in a single tap, and at no cost to the buyer.</p>,
    },
    {
        q: 'Does TAKI sell products itself?',
        a: <p><strong>No.</strong> TAKI is an <strong>intermediary platform only</strong>. It does not buy, sell, store or ship. Merchants publish their own offers, and buyers book and then collect the goods/service from the merchant directly.</p>,
    },
    {
        q: 'How does TAKI differ from a traditional online store?',
        a: <p>In a traditional online store you buy the product, the price is charged, and it is shipped to you. On TAKI you <strong>book an offer</strong>, go to the merchant's location within the pickup window, inspect the goods yourself, and pay for them directly to the merchant. You collect from the store: no shipping wait and no hold on your card.<IfDelivery> Some merchants also offer delivery to your address for a fee they set, shown before you confirm.</IfDelivery> You may choose to pay online where the merchant offers it, and the amount goes straight to the merchant.</p>,
    },
    {
        q: 'So how does TAKI earn from the platform?',
        a: <p>The platform is entirely free for buyers. The revenue source — now or in the future — may include merchant subscriptions in return for listing and visibility services, or partnerships with brands. Hidden fees will never be imposed on buyers.</p>,
    },
    {
        q: 'Is TAKI available in every Saudi city?',
        a: <p>Yes — the platform geographically covers every region of the Kingdom. Merchant activity is currently concentrated in the larger cities and expands gradually as merchants join in each region.</p>,
    },
    {
        q: 'Is my data protected?',
        a: <p>Yes. We comply with the Saudi Personal Data Protection Law and its implementing regulations, and apply commercially reasonable technical and administrative safeguards to protect your data. For details, see the <a href="/privacy" className="text-emerald-600 font-bold underline">Privacy Policy</a>.</p>,
    },
    {
        q: 'What happens when a report is received from a user?',
        a: <p>The administration receives the report and reviews it according to its priorities and discretionary authority. The administration alone has the authority to take whatever action it deems appropriate (warning, suspension, deletion, freezing) without being bound to a specific timeframe and without explaining the reasons for the decision. Detection mechanisms and internal thresholds are considered operational secrets that no user is entitled to inspect.</p>,
    },
    {
        q: 'What happens if a dispute arises between buyer and merchant?',
        a: <p>The dispute is resolved between the two parties directly under the merchant's published policy and Saudi consumer-protection laws. TAKI intervenes only as a facilitator of communication, through {sendComplaintPlace(false)}. For disputes that cannot be settled amicably, the dissatisfied party may approach the Ministry of Commerce, the Maroof Platform, or the competent Saudi courts.</p>,
    },
];

// ============================================================
// للمشتري / For buyers
// ============================================================
const buyerFAQ_AR: QA[] = [
    {
        q: 'هل يحقّ لي إلغاء الطلب خلال سبعة أيام واسترداد مالي؟',
        a: <>
            <p>تنصّ <strong>المادة الثالثة عشرة من نظام التجارة الإلكترونية السعودي</strong> على حقّك في فسخ العقد خلال <strong>الأيام السبعة</strong> التالية لتسلّمك المنتج أو للتعاقد على الخدمة — <strong>ما دمتَ لم تستخدم المنتج ولم تستفد من الخدمة</strong>.</p>
            <p className="mt-2">وللنظام استثناءاتٌ لا يسري فيها هذا الحقّ، أهمُّها هنا: <strong>خدماتُ الإيواء والنقل والإطعام</strong> (أي عروضُ المطاعم والمقاهي ودورِ الضيافة)، والمنتجاتُ المصنوعةُ حسب طلبك، والصحفُ والكتب، والبرامجُ المستعملة أو المحمّلة، والعيبُ الناتج عن سوء حيازتك للمنتج. وفي هذه الحالات تحكمُ <strong>سياسةُ التاجر المعلَنة</strong> وحدها — تقرؤها في صفحة العرض قبل أن تحجز.</p>
            <p className="mt-2">وسياسةُ التاجر قد تكون <strong>أكرمَ</strong> من هذا الحدّ فتُعمل، ولا يجوز أن تكون أضيقَ منه. <strong>وإن أخلّ التاجر بموعده</strong> أو لم يأتِ العرضُ بالوصف المعلن، استحققتَ كاملَ المبلغ بلا رسوم مهما قالت سياستُه.</p>
            <p className="mt-2">والتنفيذُ على التاجر: تاكي لا تحتفظ بمالك في أيّ لحظة، والردُّ يأمر به التاجر بوّابتَه. وإن لم يتجاوب، ارفع شكوى من <a href="/complaints" className="text-emerald-600 font-bold underline">«شكواي»</a> وتتابعها الإدارة.</p>
        </>,
    },
    {
        q: 'هل التسجيل والاستخدام مجاني للمشتري؟',
        a: <p>نعم — التصفّح والحجز مجانيان. لا اشتراك، ولا عمولة، ولا رسوم خفية من المنصّة.<IfDelivery> المبلغ الوحيد الذي قد تدفعه فوق ثمن البضاعة هو <strong>رسوم التوصيل</strong> إن اخترته، ويحدّدها التاجر لا المنصّة وتظهر لك كاملةً قبل تأكيد الطلب.</IfDelivery></p>,
    },
    {
        q: 'كيف أحجز عرضاً؟',
        a: <ol className="list-decimal ps-5 space-y-1">
            <li>تتصفّح العروض في الصفحة الرئيسية أو من قسم «حولي» لرؤية القريب من موقعك.</li>
            <li>تختار العرض وتقرأ تفاصيله، شروطه، ومدّة صلاحيّته.</li>
            <li>إذا كان للعرض <strong>نسخ</strong> (مقاسات أو أحجام بأسعار مختلفة) أو <strong>اختيارات</strong> (إضافات قد يكون لها سعر إضافي)، تحدّدها أثناء الحجز — <strong>ولكلّ قطعة اختياراتها الخاصّة</strong> (برغر بدون جبنة وآخر بجبنة في نفس الحجز)، ويظهر لك الإجمالي كاملاً قبل التأكيد.</li>
            <li>تضغط زرّ «احجز» — يصلك إشعار بتأكيد الحجز ويصل التاجر إشعار آخر.</li>
            <li>تذهب إلى موقع التاجر خلال المدّة، تستلم البضاعة/الخدمة، وتدفع له مباشرة.</li>
        </ol>,
    },
    {
        q: 'هل يتم سحب أي مبلغ من بطاقتي عند الحجز؟',
        a: <>
            <p><strong>لا شيء يُسحب بمجرّد الحجز</strong>. الحجز التزام مبدئيّ فقط — لا يحجز أيّ مبلغ على بطاقتك، ولا يستلم منك أيّ شيء تلقائياً، والدفع الافتراضي يتمّ بينك وبين التاجر في موقعه عند الاستلام.</p>
            <p><strong>لكن إن اخترتَ بنفسك «ادفع الآن»</strong> (بطاقة أو Apple Pay) عبر بوابة الدفع المرخصة الخاصّة بالتاجر، فالمبلغ <strong>يُخصم فوراً ويذهب إلى حساب التاجر مباشرةً</strong> — لا إلى تاكي. واسترجاعه بعد ذلك يخضع <strong>لسياسة ذلك التاجر المُعلَنة وحدها، وقد تكون «لا استرداد»</strong>. فاقرأ سياسة التاجر المعروضة في صفحة العرض قبل أن تدفع.</p>
        </>,
    },
    // v12.81 — أسئلة الدفع الإلكتروني المباشر المعتمدة (الدرع القانوني)
    {
        q: 'لمن أدفع عند اختيار «الدفع الإلكتروني»؟',
        a: <p><strong>للتاجر مباشرة</strong> عبر بوابة دفع مرخصة من البنك المركزي السعودي خاصّة بحسابه هو — تاكي لا تستلم أموالك، ولا يمرّ أيّ ريال بحسابها. ولهذا تظهر لك صفحة الدفع باسم بوابة التاجر (ميسر، تاب، بيتابس، بيفورت، هايبر باي، أو Checkout.com).</p>,
    },
    {
        q: 'هل تحفظ تاكي بيانات بطاقتي؟',
        a: <p><strong>لا</strong>. إدخال بيانات البطاقة يتمّ على صفحة بوابة الدفع المرخصة نفسها، وتاكي لا ترى ولا تخزّن رقم بطاقتك إطلاقاً — ما تحتفظ به المنصّة هو سجلّ مرجعيّ للعملية (رقمها ومبلغها وحالتها) ليظهر لك وللتاجر.</p>,
    },
    {
        q: 'دفعت إلكترونياً — ممن أطلب الاسترداد؟',
        a: <p><strong>من التاجر مباشرة</strong> عبر بوابة الدفع الخاصّة به ووفق سياسته المُعلَنة — المنصّة لا تملك الوصول للأموال ولا صلاحية ردّها. وتواصُلك معه يكون من <strong>محادثة الطلب نفسها</strong>، وهي تبقى مفتوحةً للكتابة <ChatWindowHours /> <strong>بعد إغلاق الطلب</strong> حتى تستطيع طلبَ الاسترداد بعد الاستلام. وبعد انتهاء المهلة تبقى المحادثة محفوظةً للقراءة، ويكون طريقُك <strong>{sendComplaintPlace(true)}</strong>.</p>,
    },
    {
        q: 'كم مدّة صلاحية الحجز؟',
        a: <p><strong>المهلة يحدّدها المتجر</strong>، وتظهر لك على صفحة العرض وفي ورقة الحجز قبل التأكيد. وافتراض تاكي لمتجرٍ لم يحدّدها: <strong><HoldHours kind="pickup" /><IfDelivery> لطلب الاستلام من المتجر، و<HoldHours kind="delivery" /> لطلب التوصيل</IfDelivery></strong>. والمدّةُ تُحسب من لحظة التأكيد. وعروضُ المواسم (كرمضان والعيد) لا يبقى حجزُ استلامها بعد آخر يومٍ في الموسم، وتظهر لك المهلة أو آخر موعدٍ قبل التأكيد. وتغييرُ المتجر لمهلته لا يمسّ حجزاً قائماً. وإن انتهت المهلة دون استلام يُلغى الحجز تلقائياً وتعود الكمّية للبيع، دون أيّ التزام عليك. <strong>والطلب المدفوع إلكترونياً لا يُلغى تلقائياً أبداً</strong>. تظهر لك المهلة المتبقّية في صفحة «حجوزاتي».</p>,
    },
    {
        q: 'ماذا لو عدّل المتجر عرضه بعد أن حجزت؟',
        a: <p>طلبك يبقى <strong>كما حجزته</strong>: المنتج والنوع والسعر والفرع كما كانت يوم الحجز، وكذلك إيصالك وفاتورتك. والتعديل يسري على من يحجز بعده.</p>,
    },
    {
        q: 'لماذا لا أستطيع الحجز أحياناً؟',
        a: <ul className="list-disc ps-5 space-y-1">
            <li><strong>المحلّ مغلق</strong>: الحجز يتقيّد بساعات عمل المتجر المُعلَنة، ويفتح تلقائياً فور فتح المحلّ (يظهر لك موعد الفتح).</li>
            <li><strong>العرض لم يبدأ بعد</strong>: العروض «القريبة» تعرض عدّاداً تنازلياً ويُفتح حجزها لحظة البداية.</li>
            <li><strong>حدود يضبطها التاجر</strong>: حدّ أقصى للكمّية في الحجز الواحد، حدّ أقصى لعدد حجوزاتك من نفس العرض، أو مدّة انتظار بين الحجوزات.</li>
            <li><strong>نفدت الكمّية</strong> أو نفدت كمّية النسخة (المقاس) التي تريدها.</li>
        </ul>,
    },
    {
        q: 'هل يمكنني إلغاء الحجز؟',
        a: <>
            <p><strong>إن كان الدفع عند الاستلام</strong> فنعم — في أيّ وقت قبل انتهاء صلاحيّة الحجز، من صفحة «حجوزاتي» بضغطة واحدة، بدون أيّ غرامة من المنصّة.</p>
            <p><strong>أمّا إن كنتَ قد دفعتَ إلكترونياً</strong> فالإلغاء وحده لا يُعيد المال: يتحوّل طلبك إلى <strong>طلب استرداد</strong> يبتّ فيه التاجر <strong>وفق سياسته المُعلَنة</strong> — لأن المبلغ في حسابه هو لا في حساب تاكي.</p>
            <p>ولتجنّب الحجز المتكرّر بدون نيّة الحضور — قد يُقيَّد حسابك إن أُسيء الاستخدام.</p>
        </>,
    },
    {
        q: 'ماذا لو لم أحضر في الوقت المحدّد؟',
        a: <p>يحقّ للتاجر إلغاء الحجز من جانبه، وقد يَفقد العرض. إن كان العرض لا يزال متوفّراً يمكنك إعادة الحجز. تكرار التغيّب قد يؤدّي إلى تقييد حسابك لأنّه يُضرّ بثقة التجار.</p>,
    },
    {
        q: 'هل التاجر يَرى رقم جوّالي؟',
        a: <p>نعم، عند الحجز يَرى التاجر اسمك ورقم جوّالك وعدد الحجز لكي يتواصل معك ويسلّمك العرض. لا نُشارك بريدك الإلكتروني ولا بياناتك المالية معه. ولا يَحقّ للتاجر استخدام رقمك لأيّ غرض خارج هذا الحجز تحديداً.</p>,
    },
    {
        q: 'كيف أحصل على استرداد إذا كان المنتج تالفاً أو لم يطابق الوصف؟',
        a: <p>الاسترداد يتمّ <strong>عبر التاجر مباشرةً</strong> وفق سياسته المُعلَنة (كل تاجر له سياسته). تواصَل معه أوّلاً من <strong>محادثة الطلب</strong> — وهي تبقى مفتوحةً للكتابة <ChatWindowHours /> بعد إغلاق الطلب، فلا تُقفل في وجهك لحظةَ الاستلام. إن لم يستجب أو رفض الالتزام بسياسته، ارفع شكوى عبر {sendComplaintPlace(true)}. للنزاعات التي لا تُحلّ، يحقّ لك التقدّم إلى <a href="https://mc.gov.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">وزارة التجارة</a> أو <a href="https://maroof.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">منصّة معروف</a>.</p>,
    },
    {
        q: 'كيف أقيّم تجربتي مع متجر؟',
        a: <p>بعد إتمام الحجز، يظهر لك خيار تقييم المتجر بنجوم وإضافة تعليق. لك <strong>تقييم واحد لكلّ متجر</strong>، ويمكنك <strong>تعديله أو حذفه</strong> في أيّ وقت، وللتاجر حقّ الردّ عليه. التقييم الصادق يُساعد المشترين الآخرين ويُحفّز التجار على تحسين خدماتهم. تجنّب التقييمات الكيدية أو غير الصادقة لأنّها قد تتعرّض للحذف.</p>,
    },
    {
        q: 'ما سؤال «هل أعجبك العرض؟» وما شارة «مفضّل المشترين»؟',
        a: <p>بعد استلام طلبك فعلياً نسألك سؤالاً واحداً: 💙 <strong>أعجبني</strong> (أنصح غيري به) أو 💛 <strong>لم يعجبني</strong>. وإن لم يعجبك نسألك سببه <strong>بنقرة واحدة</strong>. والسؤال متاح <strong>فقط لمن أتمّ حجزاً حقيقياً</strong>، و<strong>لا يُتاح لصاحب المتجر على عروضه</strong> — فلا يستطيع أحد التلاعب به.<br /><strong>و«لم يعجبني» لا يظهر لأحد</strong>: يَصِل صاحبَ المتجر وحده ليُحسّن عرضه. أمّا العروض التي يُعجب بها المشترون فتظهر عليها شارة <strong>💚 مفضّل المشترين</strong> — <strong>على المنتج نفسه لا على المتجر</strong>، لأن المتجر قد يُنزل عرضاً جيّداً وآخر أقلّ منه. ولا نعرض معها أيّ نسبة أو عدد، ومن لم يبلغ الشارة لا تظهر عليه أيّ علامة سالبة. ويمكنك تغيير رأيك لاحقاً.</p>,
    },
    {
        q: 'ما المسابقات والسحوبات في TAKI؟',
        a: <p>من صفحة «المسابقات» تُشارك مجاناً في مسابقات واستبيانات بجوائز تُعلنها المنصّة. التصحيح تلقائي، ونتائج السحب تُعرض <strong>بهوية مموّهة</strong> حفاظاً على الخصوصية، وإجاباتك لا يطّلع عليها غير الإدارة. المشاركة اختيارية بالكامل، ولكلّ مسابقة شروطها المُعلَنة وقتها.</p>,
    },
    {
        q: 'ما رمز الإحالة وكيف أستخدمه؟',
        a: <p>من صفحة «حسابي» تجد <strong>رمز إحالة</strong> خاصّاً بك مع رابط جاهز للمشاركة. عند تسجيل أصدقائك عبر رابطك تُحسب الإحالة لك، وقد تدخل بها في ترتيب النشاط أو سحوبات تُعلنها المنصّة من وقت لآخر.</p>,
    },
    {
        q: 'لاحظت عرضاً مخالفاً أو متجراً مشبوهاً، ماذا أفعل؟',
        a: <p>اضغط زرّ «🚩 إبلاغ» في صفحة العرض أو المتجر، اختر سبب البلاغ، واكتب التفاصيل. تُراجَع البلاغات يدوياً ولا تُكشف هويّتك للمُبلَّغ عنه. إذا كان البلاغ يخصّ جريمة (احتيال، تهديد، إلخ.)، أبلِغ الجهات الأمنية أيضاً بشكل مستقلّ.</p>,
    },
    {
        q: 'كيف أَحمي نفسي من الاحتيال؟',
        a: <ul className="list-disc ps-5 space-y-1">
            <li>تَأكّد من هوية التاجر قَبل أيّ تَعامل، وفَحص العرض/البضاعة عند الاستلام.</li>
            <li>تَعامل في مكان عامّ وآمن، وفي ساعات معروفة.</li>
            <li>لا تُشارك مع أحد بياناتك الشخصية أو رموز التحقّق أو كلمات المرور — مهما كان السبب.</li>
            <li>لا تَفتح روابط مَشبوهة تَصلك خارج المنصّة، حتى لو ادّعى المُرسِل أنّها آمنة.</li>
            <li>لا تَدفع لشخص لا تَعرفه بناءً على وَعد بوظيفة أو عمولة أو استثمار.</li>
            <li>لا تَنقل التعامل خارج المنصّة بطلب من التاجر — هذا غالباً مؤشّر احتيال.</li>
        </ul>,
    },
    {
        q: 'تَعرّضت لاحتيال أو إساءة من تاجر، ماذا أفعل؟',
        a: <ol className="list-decimal ps-5 space-y-1">
            <li>ارفع بَلاغاً فوريّاً عبر زرّ «🚩 إبلاغ» على المتجر أو العرض.</li>
            <li>راسل الإدارة عبر {sendComplaintPlace(true)} مع كلّ التفاصيل والأدلّة.</li>
            <li>تَوجّه إلى أقرب مَركز شرطة وارفع شكوى رسمية ضدّ المُحتال.</li>
            <li>TAKI ليست طرفاً في النزاع، لكنّها تَتعاون مع الجهات الأمنية وتُقدّم البيانات المُتاحة عند ورود طلب رسميّ. وتُوقف الحسابات المُتورّطة لحماية المستخدمين الآخرين.</li>
        </ol>,
    },
    {
        q: 'تَعرّضت لمُضايقة أو تَهديد، ماذا أفعل؟',
        a: <>
            <p>تَلتزم TAKI بتَوفير بيئة آمنة. عند التَعرّض لأيّ مُضايقة أو تَهديد أو تَنمّر أو تَمييز:</p>
            <ul className="list-disc ps-5 space-y-1 mt-2">
                <li>احظر المُستخدم فوراً من خلال أدوات الحظر في الشات.</li>
                <li>ارفع بلاغاً عَلى الحساب المُسيء.</li>
                <li>راسل الإدارة عبر {sendComplaintPlace(true)}.</li>
                <li>عند وقوع ضرر، ارفع شكوى لدى الجهات الأمنية، أو هيئة حقوق الإنسان (<a href="https://www.hrc.gov.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">hrc.gov.sa</a>) عند الحاجة.</li>
            </ul>
        </>,
    },
    {
        q: 'هل تُرسلون لي إعلاناتٍ على جوّالي؟',
        a: <p>لا — إلّا إن وافقتَ على ذلك بنفسك. نسألك سؤالاً اختياريّاً عند التسجيل أو عند قبول الوثائق، وهو <strong>غير مؤشَّرٍ عليه</strong>، فلا يصل جوّالَك إعلانٌ ولا حملةٌ ترويجيّة ما لم توافق. وتُغيّر اختيارك في أيّ وقت من مفتاح <strong>«عروض وإعلانات تاكي على جوّالك»</strong> في <Link to="/privacy#choices" className="text-emerald-600 font-bold underline">سياسة الخصوصية — القسم ٩</Link>. وإشعاراتُ طلبك والتنبيهاتُ التي تُنشئها بنفسك <strong>لا تتأثّر</strong> بهذا الاختيار. وتظهر الحملاتُ داخل صندوق الإشعارات في التطبيق على كلّ حال.</p>,
    },
    {
        q: 'كيف أستقبل إشعارات طلبي على جوّالي، وكيف أوقفها؟',
        a: <><OnSite><p>من موقع تاكي: اضغط «🔔 تفعيل الإشعارات» في صفحة «حجوزاتي» أو «الإشعارات» (وللتاجر في «الطلبات») ثمّ وافق حين يسألك جهازك — <strong>مرّةً واحدة</strong>. وبعدها تبقى مفعّلةً تلقائيّاً على ذلك الجهاز كلّما دخلت إلى حسابك منه. وعلى الآيفون: أضف تاكي إلى الشاشة الرئيسية أوّلاً ثمّ افتحه من أيقونته. ولإيقافها في أيّ وقت: من إعدادات الإشعارات في جهازك أو متصفّحك.</p></OnSite><InApp><p>حين تدخل إلى حسابك يسألك جوّالك عن الإشعارات <strong>مرّةً واحدة</strong>: وافق، ولا يلزمك غيرُ ذلك — فتبقى مفعّلةً تلقائيّاً على هذا الجوّال كلّما دخلت إلى حسابك منه. وإن رفضتَها يومَها أو أردتَ إيقافها: افتح إعدادات جوّالك ← الإشعارات ← تاكي.</p></InApp></>,
    },
    {
        q: 'كيف أحصل على تنبيهات للعروض المهمّة؟',
        a: <p>من صفحة «حسابي» يمكنك ضبط <strong>التنبيهات الذكية</strong>: حدّد فئات تهمّك، تجاراً تَتبَعهم، أو كلمات مفتاحية، وستصلك إشعارات فور نزول عرض يطابق تفضيلاتك. وتابع صفحة <strong>«العروض الموسمية»</strong> لعروض المواسم والحملات (رمضان، العيد، الجمعة البيضاء…) مع تذكيرات قبل انطلاقها. الكلّ اختياري ويمكنك تعطيله متى تشاء.</p>,
    },
    {
        q: 'هل يمكنني حذف حسابي نهائياً؟',
        a: <p>نعم، وبنفسك بلا طلبٍ منّا. ثلاثةُ مسارات: صفحةُ <Link to="/delete-account" className="underline font-bold">حذف الحساب</Link> المستقلّة، أو «حسابي» أسفل الصفحة، أو القائمة الجانبية (☰). والأثرُ واحد: <strong>تعطيلٌ فوريّ</strong> وتسجيلُ خروجٍ من كل الأجهزة، ثمّ مهلةُ تراجعٍ تستعيد فيها الحساب بتسجيل الدخول، وبعدها محوٌ نهائيّ للبيانات الشخصية. وتبقى الطلباتُ والفواتيرُ في دفاتر التاجر <strong>بلا هويّتك</strong> لأن النظام يُلزمه بحفظها. والمدّةُ والتفاصيلُ في <Link to="/privacy" className="underline font-bold">سياسة الخصوصية</Link> (القسم ٧).</p>,
    },
];

const buyerFAQ_EN: QA[] = [
    {
        q: 'Can I cancel within seven days and get my money back?',
        a: <>
            <p><strong>Article 13 of the Saudi E-Commerce Law</strong> gives you the right to rescind the contract within the <strong>seven days</strong> following receipt of the product or the date of contracting for the service — <strong>so long as you have not used the product or benefited from the service</strong>.</p>
            <p className="mt-2">The law sets out exceptions where this right does not apply; the ones that matter here are <strong>accommodation, transport and catering services</strong> (restaurant, café and hospitality offers), products made to your specification, newspapers and books, used or downloaded software, and a defect caused by your own mishandling. In those cases the <strong>merchant’s published policy</strong> alone governs — read it on the offer page before you book.</p>
            <p className="mt-2">A merchant’s policy may be <strong>more</strong> generous than this floor and will then apply; it may not be less. <strong>If the merchant fails to perform</strong> on time, or the offer does not match what was published, you are owed the full amount with no fee, whatever their policy says.</p>
            <p className="mt-2">Execution is on the merchant: TAKI never holds your money, and the refund is ordered by the merchant through their own gateway. If they do not respond, raise a complaint from <a href="/complaints" className="text-emerald-600 font-bold underline">“My complaints”</a> and the admin team will follow it up.</p>
        </>,
    },
    {
        q: 'Is registration and use free for buyers?',
        a: <p>Yes — browsing and booking are free. No subscription, no commission and no hidden platform fees.<IfDelivery> The only amount you may pay beyond the goods is a delivery fee, set by the merchant and shown before you confirm.</IfDelivery> All you need is a quick account using your mobile number or email, and you can browse every offer around you.</p>,
    },
    {
        q: 'How do I book an offer?',
        a: <ol className="list-decimal ps-5 space-y-1">
            <li>Browse offers on the home page or in the «Nearby» section to see what is close to you.</li>
            <li>Choose an offer and read its details, conditions and validity window.</li>
            <li>If the offer has <strong>versions</strong> (sizes at different prices) or <strong>options</strong> (add-ons that may carry an extra price), pick them while booking — <strong>each item gets its own choices</strong> (one burger without cheese and another with cheese in the same booking), and the full total is shown before you confirm.</li>
            <li>Tap «Book» — you receive a booking confirmation and the merchant receives a notification.</li>
            <li>Visit the merchant's location within the window, collect the goods or service, and pay them directly.</li>
        </ol>,
    },
    {
        q: 'Is any amount charged to my card on booking?',
        a: <>
            <p><strong>Nothing is charged by booking alone.</strong> The booking is a preliminary commitment only — no amount is held on your card, and nothing is collected from you automatically; by default you pay the merchant at their location on receipt.</p>
            <p><strong>But if you yourself choose «Pay now»</strong> (card or Apple Pay) through the merchant's own licensed gateway, the amount is <strong>charged immediately and goes straight to the merchant's account</strong> — not to TAKI. Getting it back is then governed <strong>solely by that merchant's published policy, which may be «no refunds»</strong>. Read the merchant's policy shown on the offer page before you pay.</p>
        </>,
    },
    {
        q: 'Who am I paying when I choose «online payment»?',
        a: <p><strong>The merchant, directly</strong> — through a payment gateway licensed by the Saudi Central Bank and belonging to the merchant's own account. TAKI never receives your money; not a single riyal passes through its account. That is why the payment page carries the merchant's gateway branding (Moyasar, Tap, PayTabs, PayFort, HyperPay or Checkout.com).</p>,
    },
    {
        q: 'Does TAKI store my card details?',
        a: <p><strong>No.</strong> Card details are entered on the licensed gateway's own page; TAKI never sees or stores your card number. What the platform keeps is a reference record of the transaction (its number, amount and status) shown to you and the merchant.</p>,
    },
    {
        q: 'I paid online — who do I ask for a refund?',
        a: <p><strong>The merchant, directly</strong>, through their own payment gateway and under their published policy — the platform has no access to the funds and no authority to return them. Contact the merchant via the booking chat.</p>,
    },
    {
        q: 'How long does a booking stay valid?',
        a: <p><strong>The window is set by the store</strong> and is shown on the offer page and in the booking sheet before you confirm. The TAKI default, for a store that has not set one: <strong><HoldHours kind="pickup" /><IfDelivery> for store pickup, <HoldHours kind="delivery" /> for delivery</IfDelivery></strong>. A length of time is counted from the moment of confirmation. A pickup booking on a seasonal offer (such as Ramadan or Eid) is not held past the last day of the season, and the window or the last pickup time is shown before you confirm. A store changing its window never affects an existing booking. If the window passes without pickup, the booking is cancelled automatically and the quantity returns to sale, at no obligation to you. <strong>A card-paid order is never auto-cancelled.</strong> The remaining time is shown on your «My Bookings» page.</p>,
    },
    {
        q: 'What if the store edits its offer after I book?',
        a: <p>Your order stays <strong>as you booked it</strong>: the item, option, price and branch are the ones shown on the day you booked, and so are your receipt and invoice. The edit applies to whoever books after it.</p>,
    },
    {
        q: 'Why am I sometimes unable to book?',
        a: <ul className="list-disc ps-5 space-y-1">
            <li><strong>The shop is closed</strong>: booking follows the store's published working hours and re-opens automatically the moment the shop opens (the opening time is shown to you).</li>
            <li><strong>The offer has not started yet</strong>: «coming soon» offers show a countdown and become bookable the moment they start.</li>
            <li><strong>Merchant-set limits</strong>: a cap per single booking, a cap on your total bookings of the same offer, or a waiting period between bookings.</li>
            <li><strong>Sold out</strong> — either the whole offer or the specific version (size) you want.</li>
        </ul>,
    },
    {
        q: 'Can I cancel a booking?',
        a: <>
            <p><strong>If you pay on receipt</strong>, yes — at any time before the booking expires, from the «My Bookings» page in a single tap, with no penalty from the platform.</p>
            <p><strong>If you already paid online</strong>, cancelling alone does not return the money: your order becomes a <strong>refund request</strong> decided by the merchant <strong>under their published policy</strong> — because the amount sits in their account, not TAKI's.</p>
            <p>Avoid repeated bookings without intent to attend — your account may be restricted if the feature is misused.</p>
        </>,
    },
    {
        q: 'What if I do not attend on time?',
        a: <p>The merchant may cancel the booking from their side, and you may lose the offer. If the offer is still available you can re-book. Repeated no-shows may result in restrictions on your account, since they damage merchant trust.</p>,
    },
    {
        q: 'Does the merchant see my mobile number?',
        a: <p>Yes — on booking, the merchant sees your name, mobile number and booking quantity in order to contact you and hand over the offer. We do not share your email address or financial data with them. The merchant is not permitted to use your number for any purpose outside that booking.</p>,
    },
    {
        q: 'How do I obtain a refund if a product is faulty or does not match the description?',
        a: <p>The refund is processed <strong>directly through the merchant</strong> under their published policy (every merchant has its own). Contact them first via the booking chat. If they do not respond or refuse to honour their policy, raise a complaint through {sendComplaintPlace(false)}. For unresolved disputes you may approach the <a href="https://mc.gov.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">Ministry of Commerce</a> or the <a href="https://maroof.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">Maroof Platform</a>.</p>,
    },
    {
        q: 'How do I rate my experience with a store?',
        a: <p>After completing a booking, you will see an option to rate the store in stars and add a comment. You have <strong>one rating per store</strong>, which you can <strong>edit or delete</strong> at any time, and the merchant may reply to it. An honest review helps other buyers and motivates merchants to improve. Avoid malicious or untruthful ratings — they may be removed.</p>,
    },
    {
        q: 'What is the «as described / not as described» vote?',
        a: <p>After actually collecting your order we ask one question: 💙 <strong>Liked it</strong> (I'd recommend it) or 💛 <strong>Didn't like it</strong>. If you didn't, we ask why with <strong>a single tap</strong>. It is available <strong>only to buyers who completed a real booking</strong>, and <strong>never to the store owner on their own offers</strong> — so it cannot be gamed.<br /><strong>“Didn't like it” is never shown publicly</strong>: only the merchant sees it, to improve. Offers buyers like earn a <strong>💚 Buyer favourite</strong> badge — <strong>on the product itself, not the store</strong>, since one store may list a great offer and a weaker one. No percentage or count is ever shown with it, and offers below the bar carry no negative mark. You can change your answer later.</p>,
    },
    {
        q: 'What are TAKI contests and draws?',
        a: <p>From the «Contests» page you can enter free contests and surveys with prizes announced by the platform. Grading is automatic, draw results are displayed with <strong>masked identities</strong> to protect privacy, and your answers are visible to the administration only. Participation is entirely optional, and each contest has its own rules announced at the time.</p>,
    },
    {
        q: 'What is the referral code and how do I use it?',
        a: <p>On the «Profile» page you will find your personal <strong>referral code</strong> with a ready-to-share link. When friends register through your link, the referral is credited to you, and it may count towards activity rankings or draws announced by the platform from time to time.</p>,
    },
    {
        q: 'I have noticed a non-compliant offer or a suspicious store — what do I do?',
        a: <p>Tap the «🚩 Report» button on the offer or store page, choose a reason and add details. Reports are reviewed manually and your identity is not disclosed to the reported party. If the matter concerns a crime (fraud, threats, etc.), also report it independently to the security authorities.</p>,
    },
    {
        q: 'How do I protect myself from fraud?',
        a: <ul className="list-disc ps-5 space-y-1">
            <li>Verify the merchant's identity before any interaction, and inspect the offer/goods on receipt.</li>
            <li>Meet in a safe public place during reasonable hours.</li>
            <li>Never share your personal data, verification codes or passwords with anyone, whatever the reason.</li>
            <li>Do not open suspicious links sent from outside the platform, even if the sender claims they are safe.</li>
            <li>Do not pay a person you do not know on the promise of a job, commission or investment.</li>
            <li>Do not take the dealing off-platform at the merchant's request — that is often a fraud signal.</li>
        </ul>,
    },
    {
        q: 'I have been defrauded or mistreated by a merchant — what do I do?',
        a: <ol className="list-decimal ps-5 space-y-1">
            <li>Raise an immediate report via the «🚩 Report» button on the store or offer.</li>
            <li>Message the administration through {sendComplaintPlace(false)} with all the details and evidence.</li>
            <li>Visit the nearest police station and lodge a formal complaint against the offender.</li>
            <li>TAKI is not a party to the dispute, but it cooperates with the security authorities and provides available data on receipt of an official request. It also suspends the accounts involved to protect other users.</li>
        </ol>,
    },
    {
        q: 'I have been harassed or threatened — what do I do?',
        a: <>
            <p>TAKI is committed to providing a safe environment. If you are harassed, threatened, bullied or discriminated against:</p>
            <ul className="list-disc ps-5 space-y-1 mt-2">
                <li>Block the user immediately using the blocking tools in the chat.</li>
                <li>Report the offending account.</li>
                <li>Message the administration through {sendComplaintPlace(false)}.</li>
                <li>If harm has been done, lodge a complaint with the security authorities, or with the Human Rights Commission (<a href="https://www.hrc.gov.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">hrc.gov.sa</a>) where needed.</li>
            </ul>
        </>,
    },
    {
        q: 'Do you send ads to my phone?',
        a: <p>No — not unless you agree to it yourself. We ask an optional question when you register or accept the documents, and it is <strong>never ticked in advance</strong>, so no ad or promotional campaign reaches your phone unless you agree. You can change your choice at any time with the <strong>«TAKI offers and announcements on your phone»</strong> switch in the <Link to="/privacy#choices" className="text-emerald-600 font-bold underline">Privacy Policy — section 9</Link>. Your order alerts and the alerts you create yourself are <strong>unaffected</strong> by this choice. Campaigns still appear in the in-app notification inbox either way.</p>,
    },
    {
        q: 'How do I receive my order notifications on my phone, and how do I stop them?',
        a: <><OnSite><p>On the TAKI website: press «🔔 Enable notifications» on the «My Bookings» or «Notifications» page (merchants: in «Orders»), then agree when your device asks — <strong>once</strong>. After that they stay on automatically on that device whenever you sign in to your account there. On an iPhone: add TAKI to your Home Screen first, then open it from its icon. To stop them at any time, use the notification settings of your device or browser.</p></OnSite><InApp><p>When you sign in, your phone asks about notifications <strong>once</strong>: agree, and nothing else is needed — they then stay on automatically on this phone whenever you sign in to your account on it. If you declined at the time, or want to turn them off: open your phone’s Settings → Notifications → TAKI.</p></InApp></>,
    },
    {
        q: 'How do I get alerts for offers that matter to me?',
        a: <p>From the «Profile» page you can configure <strong>Smart Alerts</strong>: pick categories of interest, merchants to follow, or keywords, and you will be notified whenever an offer matches your preferences. Also check the <strong>«Seasonal Offers»</strong> page for seasons and campaigns (Ramadan, Eid, seasonal sales…) with reminders before they launch. It is all optional and you can disable it at any time.</p>,
    },
    {
        q: 'Can I permanently delete my account?',
        a: <p>Yes, and you do it yourself with no request to us. Three routes: the dedicated <Link to="/delete-account" className="underline font-bold">Delete account</Link> page, “Profile” at the bottom of the page, or the side menu (☰). The effect is the same: <strong>immediate deactivation</strong> and sign-out from every device, then an undo window during which signing in restores the account, after which personal data is permanently erased. Orders and invoices remain in the merchant's books <strong>stripped of your identity</strong>, because the law requires the merchant to keep them. The window and the details are in the <Link to="/privacy" className="underline font-bold">Privacy Policy</Link> (section 7).</p>,
    },
];

// ============================================================
// للتاجر / For merchants
// ============================================================
const merchantFAQ_AR: QA[] = [
    {
        q: 'هل أحتاج ترخيص تخفيضات من وزارة التجارة قبل أن أنشر خصماً؟',
        a: <>
            <p><strong>نعم — قبل النشر لا بعده.</strong> لا يجوز إجراء تخفيضٍ على الأسعار ولا الإعلانُ عنه ولا وسمُ عرضك بكلمة «تخفيض» أو «خصم» إلا بعد حصولك مسبقاً على ترخيصٍ ساري المفعول من وزارة التجارة عبر منصّتها <a href="https://sales.mc.gov.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">sales.mc.gov.sa</a>. والالتزامُ يشمل المتاجر الإلكترونيّة كما يشمل المحلّات، بنصّ الوزارة.</p>
            <p className="mt-2">ونشرُك عبر منصّةٍ وسيطةٍ <strong>لا يُعفيك</strong>: المخالفةُ تقع على صاحب النشاط والمنتج والسعر — وهو أنت. وTAKI لا تقترح نسبةَ خصمٍ ولا تفرضها ولا تدفع فرقَ سعر.</p>
            <p className="mt-2">وإن كان ما تقدّمه ميزةً أو باقةً أو كوبوناً <strong>دون مساسٍ بالسعر الأصلي</strong>، فالأدقّ أن تسمّيه «عرضاً» أو «باقة» لا «تخفيضاً»، ومراجعةُ الوزارة هي المرجع عند الشكّ.</p>
        </>,
    },
    {
        q: 'كيف أُسجِّل كتاجر؟',
        a: <ol className="list-decimal ps-5 space-y-1">
            <li>ادخل صفحة التسجيل واختر «تاجر».</li>
            <li>أَدخِل بيانات متجرك: الاسم، الفئة، الموقع، الفروع، صور تعريفية. وقد يُطلب منك إثبات رقم جوّالك برمزٍ يصلك في رسالة نصّية.</li>
            <li>تَوافق على الشروط القانونية الإلزامية.</li>
            <li>يُفعَّل الحساب فوراً بعد الإكمال، وتَبدأ باستخدام لوحة التاجر مباشرةً. وللإدارة الحقّ في طَلب أيّ وثائق نظامية لاحقاً عند الحاجة.</li>
        </ol>,
    },
    {
        q: 'هل التسجيل كتاجر مدفوع؟',
        a: <p><strong>التسجيل مجاني.</strong> وحين يلزم الاشتراك لنشر العروض ترى في لوحتك حالة اشتراكك: متى تنتهي مدتك المجانية إن كانت لك، وزرّ «الباقات» الذي يعرض الباقات وأسعارها. وتختلف الباقات <strong>بعدد مواقع متجرك</strong>، ولا حدّ لعدد منتجاتك في أيّ باقة. وحين تنتهي مدتك تتوقف عروضك عن الظهور حتى تختار باقة، ثم تعيد تفعيلها من «عروضي». وتقول لك صفحة الاشتراك متى تنتهي باقتك وهل تتجدّد وحدها، وإن أوقفت التجديد بقيت سارية حتى نهاية مدّتها (راجع <a href="/refund" className="text-emerald-600 font-bold underline">سياسة الاسترداد</a>).</p>,
    },
    {
        q: 'كم سعر الاشتراك؟ وهل هو ثابت؟',
        a: <p>لا يوجد سعر واحد ثابت. هناك <strong>عدّة باقات تختلف بحسب عدد المواقع (اللوكيشنات)</strong> التي يَسري عليها نشاطك — كلّما زادت المواقع المطلوبة ارتفعت الباقة. تُعرض أسعار الباقات وتفاصيلها <strong>داخل التطبيق عند الاشتراك</strong>، وقد تُحدِّث الإدارة الأسعار أو الباقات من وقت لآخر، ويسري عليك السعر المُعلَن وقت اشتراكك.</p>,
    },
    {
        q: 'كيف أُضيف عرضاً جديداً؟',
        a: <ol className="list-decimal ps-5 space-y-1">
            <li>من «لوحة التاجر» اضغط «➕ إضافة عرض».</li>
            <li>اكتب عنوان العرض، وصفه، السعر قبل وبعد الخصم.</li>
            <li>حدّد الكمّيّة المتاحة ومدّة صلاحيّة العرض (تاريخ بداية ونهاية).</li>
            <li>عند الحاجة، أضف <strong>نسخ المنتج</strong> (مقاسات/أحجام لكلّ منها سعرها وخصمها وكمّيتها وصورتها) و<strong>اختيارات المنتج</strong> (أقسام إضافات قد تحمل سعراً إضافياً يدخل تلقائياً في إجمالي الحجز — والمشتري يحدّد اختيارات كلّ قطعة على حدة).</li>
            <li>اضبط <strong>حدود الحجز</strong> إن أردت: حدّ أقصى للحجز الواحد، حدّ لكلّ مشترٍ، ومدّة انتظار بين الحجوزات.</li>
            <li>ارفع صوراً واضحة (يَدعم محرّر القصّ الذكيّ لتعديل النسبة).</li>
            <li>اختر الفرع أو الفروع التي يَسري عليها العرض، واربطه بموسم أو حملة عند توفّرها. وطلبات الاستلام على عروض الموسم لا يبقى حجزها بعد آخر يومٍ فيه، ولك أن تختار لها مهلةً غير مهلة بقية عروضك.</li>
            <li>اضغط «انشر» — يَظهر العرض فوراً للمشترين.</li>
        </ol>,
    },
    {
        q: 'هل يمكنني تحديد ساعات عمل محلّي؟',
        a: <p>نعم، وهي اختياريّة. من إعدادات المتجر افتح <strong>ساعات العمل</strong> واختر «مفتوح دائماً» فيُحجز من متجرك في أيّ وقت، أو «ساعات لكلّ يوم»: فاليوم مغلق، أو على مدار الساعة، أو بفترةٍ أو فترتين ولو امتدّت إلى ما بعد منتصف الليل. خارج ساعاتك يُقفل زرّ الحجز تلقائياً ويظهر للمشتري موعد الفتح، ويستأنف الحجز فور فتح المحلّ — كما يستفيد متجرك من فلتر «مفتوح الآن» في التصفّح.</p>,
    },
    {
        q: 'اشتركت من داخل التطبيق — من يأخذ المبلغ؟ وكيف ألغي؟',
        a: <p>متاجرُ التطبيقات (App Store و Google Play) تُلزم بأن يكون شراءُ الاشتراكات
            الرقميّة داخل التطبيق <strong>بنظام دفعها هي</strong>. فإن اشتركت من داخل
            التطبيق فـ<strong>المبلغ يُحصَّل لدى المتجر لا لدى المنصّة</strong>، ولا يمرّ
            بحساباتنا. والإلغاءُ والتجديدُ يُداران من <strong>حساب التاجر في المتجر</strong>،
            وصفحةُ الاشتراك عندنا لا تستطيع إيقافَ تجديدٍ أنشأه المتجر — ومكانُ الإلغاء
            معروضٌ على شاشة الشراء نفسها. وطلبُ الاسترداد يُقدَّم للمتجر وفق سياسته، ونحن
            نُسجّل طلبك ونُعاونك عليه، لكننا <strong>لا نستطيع ردَّ مبلغٍ لم نستلمه</strong>
            (راجع <a href="/refund" className="text-emerald-600 font-bold underline">سياسة الاسترداد</a>).
            أمّا الاشتراكُ من موقع تاكي على المتصفّح فيمرّ ببوّابة الدفع لدينا، وتسري عليه
            أحكامُ سياستنا كاملةً.</p>,
    },
    {
        q: 'هل يتجدّد اشتراكي تلقائياً؟',
        a: <p>ما تشتريه من داخل التطبيق (App Store أو Google Play) <strong>يتجدّد تلقائياً بنفس الباقة</strong> عند نهاية كلّ مدّة، فالمبلغ يُحصَّل لدى المتجر لا لدى المنصّة، وتوقف تجديده من حسابك هناك. والباقة التي تُدفع مرة واحدة أو تفعّلها لك إدارة المنصّة <strong>تنتهي في تاريخها</strong> ولا تتجدّد وحدها. وإن دفعت وباقتك سارية لم يضع من أيامها شيء: الباقة نفسها تُمدَّد، والأوسع تبدأ من حينها ثم تكمل السابقة أيامها، وغيرهما يبدأ بعد انتهاء الجارية. ولك باقتان في وقت واحد على الأكثر: الجارية والتي بعدها. وتقول لك <strong>صفحة الاشتراك</strong> متى تنتهي باقتك وهل تتجدّد، ومنها توقف تجديد ما لم تشتره من التطبيق. ويصلك <strong>تذكير</strong> قبل أن يتجدّد ما اشتريته من التطبيق، وقبل أن تنتهي باقتك إن كانت عروضك ستتوقّف عن الظهور بعدها أو ينزل سقف مواقعك. وحين توقف التجديد يبقى اشتراكك نافذاً حتى نهاية مدّته ثم يتوقّف دون أيّ سحب إضافي، وتتوقّف عروضك عن الظهور حتى تختار باقة بنفسك (وتُعيد تفعيلها بما يوافق سقف مواقعها).</p>,
    },
    {
        q: 'كيف أستقبل الحجوزات؟',
        a: <p>تَصِلك إشعارات فورية داخل التطبيق عند كلّ حجز جديد. من «لوحة التاجر» ← «الطلبات» تَرى كل الحجوزات الواردة مع بيانات المشتري الأساسية (الاسم ورقم الجوّال) ووقت الحجز. يمكنك التواصل مع المشتري من محادثة الطلب لتأكيد التفاصيل — وتبقى مفتوحةً للكتابة <ChatWindowHours /> بعد إغلاق الطلب، فتستطيع أن تردّ على استفساره بعد التسليم.</p>,
    },
    {
        q: 'إذا عدّلت عرضي، ماذا يحدث للطلبات المفتوحة عليه؟',
        a: <p>تبقى <strong>كما حجزها أصحابها</strong>: المنتج والنوع والسعر والفرع. والتعديل يظهر لمن يحجز بعده.</p>,
    },
    {
        q: 'ماذا أفعل عند حضور المشتري لاستلام العرض؟',
        a: <p>تحقّق من رقم الحجز من تطبيق المشتري (يَظهر في «حجوزاتي» عنده)، سلّمه البضاعة أو قدّم له الخدمة، استلم الثمن بالطريقة المناسبة (نقد / بطاقة / تحويل)، ثم اضغط «✓ إكمال الحجز» من لوحتك. هذا يُحدِّث الكمّيّة المتبقّية تلقائياً.</p>,
    },
    {
        q: 'ماذا أفعل إذا لم يحضر المشتري؟',
        a: <>
            <p>لا يلزمك شيء: الطلب غير المدفوع يُلغى تلقائياً عند انتهاء مدّة صلاحيّته دون استلام، وتعود الكمّية للعرض. وإن احتجت إلى إلغائه قبل ذلك فألغِه من «لوحة التاجر»، ويصل المشتري إشعار بالإلغاء. لا توجد عقوبة عليك من المنصّة. تكرار عدم الحضور من نفس المشتري يُسجَّل تلقائياً في النظام وقد يؤدّي إلى تقييد حسابه.</p>
            <p><strong>وإن كان الطلب مدفوعاً إلكترونياً</strong> فالإلغاء لا يَردّ المال من تلقاء نفسه: المبلغ وصل <strong>حسابك أنت</strong> عبر بوابتك، ويتحوّل الطلب إلى <strong>طلب استرداد</strong> تبتّ فيه <strong>وفق سياستك المُعلَنة</strong> — فاحرص أن تكون سياسة الاسترداد في ملفّ متجرك واضحة قبل أن تقبل الدفع الإلكتروني.</p>
        </>,
    },
    {
        q: 'هل يمكنني إدارة فروع متعدّدة؟',
        a: <p>نعم. من إعدادات المتجر تَستطيع إضافة مواقع متعدّدة وربط كلّ عرض بالموقع/المواقع التي يَسري عليها. <strong>عدد المواقع المسموح يعتمد على باقتك</strong>، والباقات الأعلى فيها مواقع أكثر. أما عدد المنتجات فلا حدّ له.</p>,
    },
    {
        q: 'هل يمكنني الردّ على تقييمات المشترين؟',
        a: <p>نعم. من «لوحة التاجر» ← <strong>تَبويب «⭐ التقييمات»</strong> تَجد كلّ التَقييمات على عُروضك في مكان واحد، وتحت كلّ تَقييم زرّ <strong>«💬 الردّ على هذا التعليق»</strong> — اكتب ردّك واضغط «إرسال» فيَظهر تحت التَعليق مباشرةً. الردّ الهادئ والمهنيّ على التقييمات السلبية يَبني الثقة. لا تُجادل ولا تُهدِّد — أيّ ردّ غير لائق قد يُحذَف.</p>,
    },
    {
        q: 'هل يمكنني نَشر منتجات محظورة؟',
        a: <p>لا. نَشر أيّ منتج يخالف الأنظمة السعودية (مخدّرات، خمر، أدويةٌ ومستحضراتٌ صيدلانيّةٌ غيرُ مُسجَّلة أو تُتداول بلا تَرخيص، مكمّلاتٌ وأجهزةٌ طبّيّةٌ خارج رقابة الهيئة العامة للغذاء والدواء، خدماتٌ صحّيّةٌ أو علاجيّةٌ بلا تَرخيصِ وزارة الصحة ومزاولةِ المهنة، أسلحة، تَسويق شبكيّ، أوراق مالية، أجهزة تَجسّس، منتجات مقلَّدة، تَبغ، تَقسيط ومنتجات بنكية، وكلُّ ما يَشترط نظامٌ سعوديّ لتَداوله تَرخيصاً أو تَصريحاً حكومياً لا يَحوزه التاجر، إلخ.) يُؤدّي فوراً إلى حذف العرض، تعليق الحساب، وإحالة الواقعة للجهات الأمنية. القائمة الكاملة في <a href="/terms" className="text-emerald-600 font-bold underline">شروط الاستخدام (القسم 7)</a>.</p>,
    },
    {
        q: 'تَعرّضت لمُشتري احتياليّ، ماذا أفعل؟',
        a: <ol className="list-decimal ps-5 space-y-1">
            <li>ارفع بَلاغاً على المشتري عبر «🚩 إبلاغ» في صفحة الحجز مع وصف الواقعة.</li>
            <li>راسل الإدارة عبر {sendComplaintPlace(true)} مع الأدلّة المتوفّرة.</li>
            <li>تَوجّه للجهات الأمنية لرفع شكوى رسمية إن وَقع ضرر فعليّ.</li>
            <li>TAKI تَتعاون مع الجهات الأمنية وتَستجيب لطلباتها الرسمية، وتُوقف الحسابات المُتورّطة لحماية باقي التجار.</li>
        </ol>,
    },
    {
        q: 'هل التاجر مسؤول عن سياسة الاسترجاع والاستبدال؟',
        a: <p><strong>نعم بشكل كامل</strong>. سياسة الاسترجاع والاستبدال محصورة بينك وبين المشتري، وتَخضع لِما تُعلِنه أنت في متجرك أو ما تَنصّ عليه الأنظمة السعودية لحماية المستهلك. TAKI ليست طرفاً في الاسترجاع، ولا تَضمنه، ولا تُنفِّذه. يُنصح بأن تَنشر سياستك بوضوح في صفحة متجرك لتجنّب الخلافات.</p>,
    },
    {
        q: 'هل TAKI تَستلم ثمن مبيعاتي؟',
        a: <p>لا. كلّ ثمن البضاعة/الخدمة يستلمه التاجر مباشرةً من المشتري عند الاستلام في الموقع. TAKI لا تتدخّل في تحويل الأموال بين الطرفين، ولا تستلم نيابةً عن أيّ تاجر، ولا تَحتفظ ببيانات بطاقة المشتري.</p>,
    },
    {
        q: 'ما المسؤوليات النظامية على عاتقي كتاجر؟',
        a: <ul className="list-disc ps-5 space-y-1">
            <li>حِيازَة سجلّ تجاري ساري أو وثيقة عمل حرّ، وأيّ ترخيص نظامي يَلزم نشاطك.</li>
            <li>توثيق المتجر عند طلبه — ولا تُنشر العروض قبله. يُرسل رقم السجلّ التجاري أو وثيقة العمل الحرّ من بطاقة التوثيق في أعلى «لوحتي»، وفيها مدّة المراجعة المعلنة. وإن تغيّر سجلك بعد التوثيق فاضغط «تحديث السجل التجاري» في البطاقة نفسها وأرسل الجديد، ويبقى متجرك موثّقا حتى نراجعه.</li>
            <li>إصدار فواتير ضريبية للمشتري إن انطبق عليك ذلك بحسب أنظمة هيئة الزكاة والضريبة.</li>
            <li>الالتزام بسياسة استرداد واضحة ومُعلَنة للمشتري، وفقاً لنظام حماية المستهلك.</li>
            <li>دقّة وصف العروض — لا «طُعم وتبديل» (bait-and-switch) ولا تسعير مُضلِّل.</li>
            <li>تنفيذ كلّ حجز صحيح ما لم يقع سبب نظاميّ يمنع ذلك.</li>
            <li>عدم استخدام بيانات اتصال المشتري لأيّ غرض خارج تنفيذ الحجز نفسه.</li>
        </ul>,
    },
    {
        q: 'كيف أقفل حسابي كتاجر؟',
        a: <p>من «حذف الحساب» أسفل صفحة «حسابي». الحجوزات الجارية يجب تنفيذها أو إلغاؤها أوّلاً. وعند تفعيل الاشتراك المدفوع، أوقف <strong>التجديد التلقائي</strong> أوّلاً — من صفحة الاشتراك، أو من حساب متجر التطبيقات إن كان شراؤك من داخل التطبيق؛ يبقى الاشتراك نافذاً حتى نهاية المدّة المدفوعة دون استرداد جزئي (راجع <a href="/refund" className="text-emerald-600 font-bold underline">سياسة الاسترداد</a>).</p>,
    },
];

const merchantFAQ_EN: QA[] = [
    {
        q: 'Do I need a Ministry of Commerce discount licence before publishing a discount?',
        a: <>
            <p><strong>Yes — before publishing, not after.</strong> You may not apply a price discount, advertise one, or label your offer “discount” or “sale” unless you have first obtained a valid licence from the Ministry of Commerce through <a href="https://sales.mc.gov.sa" target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-bold underline">sales.mc.gov.sa</a>. By the Ministry’s own text this duty covers e-commerce stores as it covers physical shops.</p>
            <p className="mt-2">Publishing through an intermediary platform <strong>does not exempt you</strong>: the violation attaches to the owner of the activity, the product and the price — you. TAKI neither proposes nor imposes a discount rate and does not fund a price difference.</p>
            <p className="mt-2">If what you offer is a perk, bundle or coupon that <strong>does not touch the original price</strong>, it is more accurate to call it an “offer” or “bundle” rather than a “discount”; when in doubt, the Ministry is the reference.</p>
        </>,
    },
    {
        q: 'How do I register as a merchant?',
        a: <ol className="list-decimal ps-5 space-y-1">
            <li>Open the registration page and choose «Merchant».</li>
            <li>Enter your store details: name, category, location, branches, and introductory images. You may be asked to confirm your mobile number with a code sent to you by text message.</li>
            <li>Accept the binding legal terms.</li>
            <li>The account is activated immediately on completion and you can start using the merchant dashboard right away. The administration retains the right to request regulatory documents at any later point if needed.</li>
        </ol>,
    },
    {
        q: 'Is merchant registration paid?',
        a: <p><strong>Registration is free.</strong> When a subscription is required to publish offers, your dashboard shows your subscription: when your free period ends, if you have one, and a “Packages” button that shows the packages and their prices. Packages differ by <strong>the number of locations of your store</strong>, and no package limits how many products you add. When your period ends, your offers stop appearing until you choose a package; then you re-activate them from “Deals”. The subscription page tells you when your package ends and whether it renews by itself, and if you stop renewal it stays active until the end of its period (see the <a href="/refund" className="text-emerald-600 font-bold underline">Refund Policy</a>).</p>,
    },
    {
        q: 'How much is the subscription? Is it fixed?',
        a: <p>There is no single fixed price. There are <strong>several packages that differ by the number of locations</strong> your activity covers — the more locations required, the higher the package. Package prices and details are shown <strong>inside the app at the time of subscription</strong>, and the administration may update prices or packages from time to time; the price that applies to you is the one shown when you subscribe.</p>,
    },
    {
        q: 'How do I add a new offer?',
        a: <ol className="list-decimal ps-5 space-y-1">
            <li>From the «Merchant Dashboard» tap «➕ Add offer».</li>
            <li>Enter the title, description, and price before and after discount.</li>
            <li>Set the available quantity and offer window (start and end date).</li>
            <li>Where needed, add <strong>product versions</strong> (sizes, each with its own price, discount, quantity and image) and <strong>product options</strong> (add-on groups that may carry an extra price which joins the booking total automatically — the buyer picks options for each item separately).</li>
            <li>Set <strong>booking limits</strong> if you wish: a cap per single booking, a cap per buyer, and a waiting period between bookings.</li>
            <li>Upload clear images (the smart crop editor lets you adjust the ratio).</li>
            <li>Select the branch or branches to which the offer applies, and link it to a season or campaign where available. Pickup orders on seasonal offers are not held past the last day of the season, and you may set them a window of their own.</li>
            <li>Tap «Publish» — the offer appears to buyers immediately.</li>
        </ol>,
    },
    {
        q: 'Can I set my shop\'s working hours?',
        a: <p>Yes, and they are optional. In the store settings, open <strong>Working Hours</strong> and choose «Always open», so customers can book at any time, or «Hours for each day»: a day can be closed, open around the clock, or have one or two periods, even past midnight. Outside your hours the booking button locks automatically and buyers see the opening time; booking resumes the moment the shop opens — and your store benefits from the «Open now» browsing filter.</p>,
    },
    {
        q: 'I subscribed inside the app — who takes the money, and how do I cancel?',
        a: <p>App stores (the App Store and Google Play) require digital subscriptions bought
            inside an app to use <strong>their own payment system</strong>. If you subscribed
            inside the app, <strong>the money is collected by the store, not by the
            platform</strong>, and never passes through our accounts. Renewal and cancellation
            are managed from <strong>your store account</strong> — our subscription page cannot
            stop a renewal the store created, and where to cancel is shown on the purchase screen
            itself. Refund requests go to the store under its policy; we record your request and
            assist you, but <strong>we cannot refund money we never received</strong> (see the
            <a href="/refund" className="text-emerald-600 font-bold underline">Refund Policy</a>).
            Subscribing from the TAKI website in a browser goes through our own payment gateway,
            and our policy applies to it in full.</p>,
    },
    {
        q: 'Does my subscription auto-renew?',
        a: <p>What you buy inside the app (App Store or Google Play) <strong>auto-renews at the same package</strong> at the end of each period: the store collects the money, not the platform, and you turn its renewal off from your account there. A package that is paid for once, or that the platform's administration activates for you, <strong>ends on its date</strong> and does not renew by itself. If you pay while a package is running, you lose none of its days: the same package is extended, a package with more locations starts right away and the previous one then completes its days, and any other package starts after the running one ends. You can have two packages at most at the same time: the running one and the one after it. The <strong>subscription page</strong> tells you when your package ends and whether it renews, and that is where you stop the renewal of anything you did not buy in the app. You receive a <strong>reminder</strong> before what you bought in the app renews, and before your package ends if your offers will stop appearing afterwards or your location limit will go down. When you stop renewal, your subscription stays effective until the end of its period and stops with no further charge, and your offers stop appearing until you choose a package yourself (re-activating them within its location limit).</p>,
    },
    {
        q: 'How do I receive bookings?',
        a: <p>You receive instant in-app notifications for every new booking. From the «Merchant Dashboard» → «Orders» you can see all incoming bookings with basic buyer details (name and mobile number) and booking time. You can communicate with the buyer through the booking chat to confirm details.</p>,
    },
    {
        q: 'If I edit my offer, what happens to its open orders?',
        a: <p>They stay <strong>as their buyers booked them</strong>: item, option, price and branch. The edit applies to whoever books after it.</p>,
    },
    {
        q: 'What do I do when the buyer arrives to collect the offer?',
        a: <p>Verify the booking number from the buyer's app (it appears in their «My Bookings»), hand over the goods or provide the service, take payment by the appropriate means (cash / card / transfer), then tap «✓ Complete booking» from your dashboard. This automatically updates the remaining quantity.</p>,
    },
    {
        q: 'What do I do if the buyer does not attend?',
        a: <>
            <p>Nothing is required of you: an unpaid order is cancelled automatically when its window ends without pickup, and the quantity returns to the offer. If you need to cancel it earlier, do so from the «Merchant Dashboard», and the buyer is notified. There is no penalty from the platform. Repeated no-shows from the same buyer are recorded automatically by the system and may result in restrictions on their account.</p>
            <p><strong>If the order was paid online</strong>, cancelling does not return the money by itself: the amount reached <strong>your own account</strong> through your gateway, and the order becomes a <strong>refund request</strong> you decide <strong>under your published policy</strong> — so make sure your store's refund policy is clear before you accept online payment.</p>
        </>,
    },
    {
        q: 'Can I manage multiple branches?',
        a: <p>Yes. From the store settings you can add multiple locations and link each offer to the location(s) on which it applies. <strong>The number of locations allowed depends on your package</strong>, and higher packages allow more. There is no limit on the number of products.</p>,
    },
    {
        q: 'Can I reply to buyers\' ratings?',
        a: <p>Yes. From the «Merchant Dashboard» → the <strong>«⭐ Reviews» tab</strong>, you can see every rating on your deals in one place, with a <strong>«💬 Reply to this review»</strong> button under each one. Type your reply and tap «Send» — it appears directly under the review. A calm, professional reply to negative ratings builds trust. Do not argue or threaten — any inappropriate reply may be removed.</p>,
    },
    {
        q: 'Can I publish prohibited products?',
        a: <p>No. Publishing any product that contravenes Saudi laws (drugs, alcohol, medicines and pharmaceutical preparations that are unregistered or traded without a licence, supplements and medical devices outside Saudi Food and Drug Authority supervision, health or therapeutic services without a Ministry of Health facility licence and a professional practice licence, weapons, network/pyramid marketing, securities, surveillance devices, counterfeit goods, tobacco, instalment or banking products, and anything a Saudi law conditions upon a government licence or permit the merchant does not hold, etc.) leads immediately to removal of the offer, suspension of the account, and referral of the matter to the security authorities. The full list is in the <a href="/terms" className="text-emerald-600 font-bold underline">Terms of Service (Section 7)</a>.</p>,
    },
    {
        q: 'I have been targeted by a fraudulent buyer — what do I do?',
        a: <ol className="list-decimal ps-5 space-y-1">
            <li>Report the buyer via «🚩 Report» on the booking page with a description of the incident.</li>
            <li>Message the administration through {sendComplaintPlace(false)} with whatever evidence you have.</li>
            <li>Approach the security authorities to lodge a formal complaint if actual harm has occurred.</li>
            <li>TAKI cooperates with the security authorities and responds to their official requests, and suspends accounts involved to protect other merchants.</li>
        </ol>,
    },
    {
        q: 'Is the merchant responsible for returns and exchange policy?',
        a: <p><strong>Yes, in full.</strong> The returns and exchange policy is confined to you and the buyer, and is governed by what you publish at your store or by the Saudi consumer-protection laws. TAKI is not a party to returns, does not guarantee them, and does not implement them. We recommend that you publish your policy clearly on your store page to avoid disputes.</p>,
    },
    {
        q: 'Does TAKI collect the price of my sales?',
        a: <p>No. All proceeds from the goods or services are received by the merchant directly from the buyer on receipt at the merchant's location. TAKI does not intervene in transferring funds between the parties, does not collect on behalf of any merchant, and does not retain the buyer's card data.</p>,
    },
    {
        q: 'What regulatory obligations do I bear as a merchant?',
        a: <ul className="list-disc ps-5 space-y-1">
            <li>Hold a valid commercial register or freelance permit, and any regulatory licence required by your activity.</li>
            <li>Store verification when it is required — offers are not published before it. Submit the commercial-register number or the freelance document from the verification card at the top of «Dashboard», where the published review time is shown. If your registration changes later, press «Update commercial registration» on the same card and send the new one; your store stays verified while we review it.</li>
            <li>Issue tax invoices to the buyer where this applies to you under the Zakat, Tax and Customs Authority rules.</li>
            <li>Maintain a clear, published refund policy for the buyer, in line with the Consumer Protection Law.</li>
            <li>Accuracy of offer descriptions — no «bait-and-switch» and no misleading pricing.</li>
            <li>Honour every valid booking unless a regulatory reason prevents it.</li>
            <li>Do not use the buyer's contact details for any purpose outside performing the booking itself.</li>
        </ul>,
    },
    {
        q: 'How do I close my merchant account?',
        a: <p>Use “Delete Account” at the bottom of “Profile”. Ongoing bookings must be fulfilled or cancelled first. Where a paid subscription is enabled, turn off <strong>auto-renewal</strong> first — from the subscription page, or from your app-store account if you bought inside the app; the subscription remains effective until the end of the paid period with no partial refund (see the <a href="/refund" className="text-emerald-600 font-bold underline">Refund Policy</a>).</p>,
    },
];

const FAQ: React.FC = () => {
    const { language } = useApp();
    const operator = useOperatorIdentity();
    const isRTL = language === 'ar';

    /**
     * 🔴 v15.81 — «من يُشغّل تاكي؟» سؤالٌ لم يكن له جوابٌ في الصفحة كلّها،
     *    مع أن نفسَ الصفحة **تُطالب التاجر** بسجلٍّ تجاريٍّ ساري (المجموعةُ
     *    الثالثة: «ما الالتزامات النظامية عليّ كتاجر؟»).
     * 🪤 ويُضاف السؤالُ **فقط** عند اكتمال الهويّة: سؤالٌ بجوابٍ فارغ أسوأُ
     *    من غيابه — وهو عينُ فخّ اللافتة المعلّقة في بطاقةٍ أخرى.
     */
    const operatorQA = {
        q: isRTL ? 'من يُشغّل منصّة تاكي؟' : 'Who operates the TAKI platform?',
        a: (
            <>
                <p>
                    {isRTL
                        ? <>تُشغّل المنصّةَ {operator.legalName}، وهذه بياناتُها النظاميّة المنشورة:</>
                        : <>The platform is operated by {operator.legalName}. Its published statutory details are:</>}
                </p>
                <OperatorIdentityBlock />
            </>
        ),
    };
    const howItWorks = (isRTL ? howItWorksAR : howItWorksEN)
        .concat(operator.complete ? [operatorQA] : []);

    return (
        <LegalLayout
            title={isRTL ? 'الأسئلة الشائعة' : 'Frequently Asked Questions'}
            subtitle={isRTL ? 'Frequently Asked Questions · TAKI' : 'الأسئلة الشائعة · TAKI'}
            lastUpdated={LEGAL_UPDATED}
            draftNotice={false}
        >
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {isRTL ? (
                    <>
                        في هذه الصفحة تجد أكثر الاستفسارات شيوعاً عن طريقة عمل المنصّة،
                        وما يَخصّ المشتري، وما يَخصّ التاجر. للاستفسارات التي لا تجد جوابها هنا،
                        استخدم <strong>{sendComplaintPlace(true)}</strong>.
                    </>
                ) : (
                    <>
                        On this page you will find the most common queries about how the
                        platform works, what concerns buyers, and what concerns merchants.
                        For queries whose answers you cannot find here, use the{' '}
                        <strong>{sendComplaintPlace(false)}</strong>.
                    </>
                )}
            </p>

            <Group
                title={isRTL ? 'كيف تتم الخدمة' : 'How the service works'}
                emoji="🔄"
                items={howItWorks}
            />
            <Group
                title={isRTL ? 'للمشتري' : 'For buyers'}
                emoji="🛒"
                items={isRTL ? buyerFAQ_AR : buyerFAQ_EN}
            />
            <Group
                title={isRTL ? 'للتاجر' : 'For merchants'}
                emoji="🏪"
                items={isRTL ? merchantFAQ_AR : merchantFAQ_EN}
            />

            <div className="mt-8 p-4 bg-emerald-50 border-2 border-emerald-200 rounded-2xl text-center">
                <div className="text-2xl mb-2">💬</div>
                <p className="text-sm font-extrabold text-emerald-900">
                    {isRTL ? 'لم تجد جواباً لسؤالك؟' : 'Did not find an answer to your question?'}
                </p>
                <p className="text-xs text-emerald-800 mt-1 font-medium">
                    {isRTL ? (
                        <>
                            راسلنا من {sendComplaintPlace(true)}، أو زُر{' '}
                            <a href="/contact" className="font-bold underline">صفحة اتصل بنا</a>.
                        </>
                    ) : (
                        <>
                            Message us through {sendComplaintPlace(false)}, or visit the{' '}
                            <a href="/contact" className="font-bold underline">Contact Us</a> page.
                        </>
                    )}
                </p>
            </div>
        </LegalLayout>
    );
};

export default FAQ;
