/**
 * Privacy Policy — سياسة الخصوصية لـ TAKI / Privacy Policy for TAKI.
 * Bilingual (v11.9 — full EN support, retains the noon-style general tone).
 *
 * مرجعيّاً: نظام حماية البيانات الشخصية السعودي (PDPL) ولوائحه الصادرة عن
 * هيئة البيانات والذكاء الاصطناعي (SDAIA) — يكتفي بالعموميات ولا يلزم
 * بكشف الموردين أو المدد التفصيلية.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import AnalyticsToggleRow from '../../components/AnalyticsToggleRow';
import PromoPushToggleRow from '../../components/PromoPushToggleRow';
import { LEGAL_UPDATED } from '../../data/legalVersion';
import { sendComplaintPlace } from '../../data/complaints';
import { LegalLayout, Section, Paragraph, Bullets } from './LegalLayout';
import { useApp } from '../../context/AppContext';
import { PRIVACY_PAYMENT_CLAUSE } from '../../data/legalTexts';
import OperatorIdentityBlock from '../../components/OperatorIdentityBlock';
import { useOperatorIdentity } from '../../data/operatorIdentity';

const Privacy: React.FC = () => {
    const { language, platformSettings } = useApp();
    /**
     * 🔴 v16.57 (أمرُ ناصر ٢٤ نوفمبر): «أريد تفعيل سياسة الخصوصية عند تفعيل
     *    البوتين، وعند إغلاقها تُحذف — لأني لا أريدها مع الإطلاق».
     *
     *    فإفصاحُ قناتَي المراسلة **يتبع مفتاحَيهما آلياً**: يظهر لحظةَ تشغيل
     *    أيٍّ منهما، ويختفي لحظةَ إطفائهما معاً. فلا نصٌّ يَعِد بقناةٍ لا
     *    نُقدّمها، ولا معالجةٌ تقع بلا إفصاح — والاتجاهان خطأٌ واحدٌ معكوس
     *    (درسُ v15.80).
     *
     * 🪤 والافتراضُ عند غياب الإعدادات **إخفاء**: الإعداداتُ تصل بعد أوّل
     *    رسم، وإظهارُ فقرةٍ ثمّ سحبُها أمام القارئ أسوأُ من تأخّرها لحظة.
     *    والقناتان مُطفأتان اليوم، فالإخفاءُ هو الحقيقة لا تخميناً.
     */
    const botsOn = platformSettings?.telegramBotEnabled === true
                || platformSettings?.whatsappBotEnabled === true;
    /**
     * v17.38 — والتوصيلُ مثلُ القناتين: يُفصَح عنه خدمةً ما دام مشغَّلاً.
     * 🪤 لكنّه **لا يختفي كلُّه** عند الإيقاف: العناوينُ التي دخلت طلباتٍ سابقة
     *    والتي حفظها الناسُ في حساباتهم ما زالت محفوظةً عندنا، وإخفاءُ ذكرها
     *    احتفاظٌ بلا إفصاح. فيبقى سطرٌ محايدٌ يقول ما بقي محفوظاً ولماذا.
     */
    const deliveryOn = platformSettings?.deliveryEnabled === true;
    /**
     * 🔴 v15.81 — إشعارُ الخصوصيّة **لم يكن يسمّي جهةَ التحكّم** في أيّ موضع،
     *    وتسميتُها ووسيلةُ التواصل معها مطلوبةٌ في نظام حماية البيانات
     *    الشخصيّة ولوائحه التنفيذية (ولا يُنسخ رقمُ مادّةٍ من الذاكرة).
     * 🪤 ولا تُصاغ جهةُ تحكّمٍ مجهولةٌ بلافتةٍ فارغة: السطرُ كلُّه يختفي حتى
     *    تكتمل القيم، ويبقى النصُّ القائم صحيحاً كما هو.
     */
    const operator = useOperatorIdentity();
    const isRTL = language === 'ar';

    return (
        <LegalLayout
            title={isRTL ? 'سياسة الخصوصية' : 'Privacy Policy'}
            subtitle={isRTL ? 'Privacy Policy · TAKI' : 'Privacy Policy · TAKI'}
            lastUpdated={LEGAL_UPDATED}
        >
            <Paragraph>
                {isRTL ? (
                    <>
                        تَحترم <strong>TAKI</strong> خصوصية جميع مستخدميها وتلتزم بحماية
                        البيانات الشخصية التي تَجمعها من خلال الموقع وتطبيق الهاتف الجوّال،
                        وفقاً للأنظمة المعمول بها في المملكة العربية السعودية، وعلى رأسها
                        <strong> نظام حماية البيانات الشخصية</strong> ولوائحه التنفيذية.
                    </>
                ) : (
                    <>
                        <strong>TAKI</strong> respects the privacy of all its users and is
                        committed to protecting the personal data it collects through the
                        website and mobile application, in accordance with the laws in
                        force in the Kingdom of Saudi Arabia — in particular the{' '}
                        <strong>Personal Data Protection Law (PDPL)</strong> and its
                        implementing regulations.
                    </>
                )}
            </Paragraph>

            <Paragraph>
                {isRTL ? (
                    <>
                        تُبيّن هذه السياسة الأساس الذي نَعتمد عليه في جمع بياناتك الشخصية
                        ومعالجتها عند استخدامك للمنصّة. يُرجى قراءتها بعناية، فاستمرارك في
                        استخدام الخدمات يُعدّ موافقةً منك على ممارساتنا الموضّحة فيها.
                    </>
                ) : (
                    <>
                        This policy sets out the basis on which we collect and process
                        your personal data when you use the platform. Please read it
                        carefully — your continued use of the services constitutes your
                        acceptance of the practices described in it.
                    </>
                )}
            </Paragraph>

            <Section n={1} title={isRTL ? 'نطاق السياسة' : 'Scope of the policy'}>
                <Bullets items={isRTL ? [
                    botsOn
                        ? 'تنطبق هذه السياسة على كلّ من يصل إلى منصّة TAKI، سواء عبر الموقع أو تطبيق الهاتف الجوّال أو عبر بوت تاكي على تيليجرام وواتساب، وسواء كان مشترياً أو تاجراً أو زائراً غير مُسجَّل.'
                        : 'تنطبق هذه السياسة على كلّ من يصل إلى منصّة TAKI، سواء عبر الموقع أو تطبيق الهاتف الجوّال، وسواء كان مشترياً أو تاجراً أو زائراً غير مُسجَّل.',
                    'تُكمِّل هذه السياسة شروط الاستخدام وسياسة الاسترداد، وتُقرَأ معها كوثيقة واحدة متكاملة.',
                    'قد يَشتمل الموقع على روابط لمواقع أو خدمات الغير. لا نَتحكّم بسياسات الغير ولا نَتحمّل مسؤوليتها — يُرجى مراجعة سياسة الخصوصية الخاصّة بكلّ موقع تَزوره.',
                ] : [
                    botsOn
                        ? 'This policy applies to anyone who accesses the TAKI platform — whether through the website, the mobile app, or the TAKI bot on Telegram and WhatsApp — and whether buyer, merchant or unregistered visitor.'
                        : 'This policy applies to anyone who accesses the TAKI platform — whether through the website or mobile app, and whether buyer, merchant or unregistered visitor.',
                    'It complements the Terms of Service and the Refund Policy and is read together with them as a single integrated document.',
                    'The platform may contain links to third-party sites or services. We do not control third-party policies and bear no responsibility for them — please review the privacy policy of each site you visit.',
                ]} />
                {operator.complete && (
                    <Paragraph>
                        {isRTL ? (
                            <>
                                <strong>جهةُ التحكّم في البيانات</strong> هي {operator.legalName}،
                                وبياناتُها النظاميّة كاملةً في قسم «التواصل» آخرَ هذه السياسة.
                            </>
                        ) : (
                            <>
                                The <strong>data controller</strong> is {operator.legalName}; its
                                full statutory details appear in the «Contact» section at the end
                                of this policy.
                            </>
                        )}
                    </Paragraph>
                )}
            </Section>

            <Section n={2} title={isRTL ? 'البيانات التي نَجمعها' : 'The data we collect'}>
                <Paragraph>
                    {isRTL
                        ? 'قد نَجمع — وفقاً لطبيعة استخدامك — الفئات التالية من البيانات:'
                        : 'Depending on the nature of your use, we may collect the following categories of data:'}
                </Paragraph>
                <Bullets items={isRTL ? [
                    <><strong>بيانات الهوية والاتصال</strong>: الاسم، رقم الجوّال، البريد الإلكتروني، نوع الحساب (مشترٍ أو تاجر).</>,
                    <><strong>بيانات اختيارية تُسأل عند التسجيل</strong>: الجنس (ذكر/أنثى) و<strong>الفئة العمرية</strong> ضمن نطاقاتٍ واسعة (١٨–٢٤، ٢٥–٣٤، ٣٥–٤٤، ٤٥–٥٤، ٥٥–٦٤، ٦٥ فأكثر). <strong>لا نَطلب تاريخ ميلادك</strong>، والإجابة اختيارية تماماً ويمكنك تخطّيها والتسجيل كالمعتاد. نستعملها <strong>مجمّعةً في إحصاءٍ عددي</strong> لفهم جمهور المنصّة — تُعرض لإدارة تاكي وحدها كأعدادٍ ونِسَب، ولا تظهر لأي تاجر ولا لأي مستخدم آخر. <strong>ولا تُستعمل في تخصيص ما يُعرض لك</strong>: ترتيبُ العروض وتصفيتُها لا يعتمدان على جنسك ولا فئتك العمرية. وتُمحى مع بقيّة بياناتك عند حذف حسابك.</>,
                    <><strong>بيانات التاجر</strong>: اسم المتجر، فئة النشاط، الموقع، الفروع، الصور، وما يَلزم للتحقّق من النشاط التجاري كرقم السجل التجاري وصورته. ولا يطّلع على صورة السجل إلا صاحبها ومن يراجع طلب التوثيق في تاكي، وتُقرأ على جهاز المراجع نفسه لتُقارَن بما كتبه التاجر، فلا تُرسل إلى جهة أخرى لقراءتها.</>,
                    <><strong>بيانات المعاملات</strong>: تفاصيل الحجوزات والعروض والتفاعلات على المنصّة.</>,
                    <><strong>بيانات الاستخدام والبيانات الفنّية</strong>: الصفحات التي تَزورها، الأنشطة على المنصّة، نوع الجهاز ونظام التشغيل، إعدادات اللغة، عنوان بروتوكول الإنترنت (IP).</>,
                    <><strong>بيانات الموقع الجغرافي</strong>: عند تفعيلك خدمات الموقع لعرض العروض القريبة («حولي»)؛ وإن أبقيت خدمة الموقع مفعّلة فقد يُحدَّث موقعك أثناء استخدام التطبيق لتحسين النتائج القريبة — ويمكنك إيقافها من إعدادات جهازك في أيّ وقت. وحين نقرأ وصفَ عنوانك من الخريطة (الحيّ والشارع) <strong>فالقراءة تجري على خادمنا لا من جهازك</strong>، ولا يُرسل إلى مزوّد بيانات الخرائط إلّا <strong>نقطةٌ تقريبيّة مجرّدة من هويّتك</strong> — لا حسابك ولا جهازك ولا عنوانك الدقيق.</>,
                    <><strong>بيانات الاستخدام التحليلية</strong>: مشاهدات العروض، النقرات، عمليات البحث، وفترات فتح التطبيق — تُعالَج بشكل مجمّع لتحسين الخدمة، وتُعرض إحصاءات الجمهور على مستوى المدن والمناطق فقط دون كشف مواقع فردية.</>,
                    <><strong>اشتراك الإشعارات على جهازك</strong> (حين تأذن بها): في المتصفّح عنوان الاستلام الذي يُصدره ومفتاحا تشفيره ونوع المتصفّح؛ وفي تطبيق تاكي رمز الجهاز الذي تُصدره أبل أو جوجل ونوع نظامه وإصدار التطبيق — مربوطةً بحسابك، لتصل إشعاراتك إلى جهازك وحده.</>,
                    <><strong>مشاركات المسابقات والاستبيانات</strong>: إجاباتك تُحفظ للإدارة فقط ولا تُعرض للعموم، وتُعلَن نتائج السحوبات بهوية مموّهة.</>,
                    <><strong>محتوى التواصل</strong>: محادثاتك مع التجار/المشترين عبر شات الحجز، تقييماتك، شكاويك.</>,
                    ...(deliveryOn ? [<><strong>بيانات التوصيل</strong> (عند طلب التوصيل فقط): عنوان التسليم ووصفه ومدينته وجوّال التواصل وإحداثياته. يُحفظ داخل الطلب لأنّه جزء من مستنده وفاتورته. ويمكنك حفظ عناوين في حسابك لتسهيل الطلب التالي، وحذفها متى شئت.</>,
                    <><strong>موقع مندوب التوصيل اللحظي</strong>: يُبثّ من جهاز التاجر أو مندوبه بعد إعلان الانطلاق، ويُعرض <strong>لمشتري ذلك الطلب وحده</strong>. لا نحفظ مسار الرحلة — آخر نقطة فقط — وتُمحى فور إغلاق الطلب، ويُحذف سجلّ التتبّع بعد ساعة.</>] : [
                        <><strong>عناوين من طلباتٍ سابقة</strong>: إن كان لك طلبٌ سابقٌ يحمل عنوان تسليم، فالعنوان ووصفه ومدينته وجوّال التواصل وإحداثياته محفوظةٌ داخل ذلك الطلب لأنّها جزء من مستنده وفاتورته. وإن كان ذلك الطلب لم يُسلَّم بعد فموقعُ من يُسلّمه يظهر <strong>لك وحدك</strong> أثناء الطريق، ويُمحى فور إغلاق الطلب، ويُحذف سجلّه بعد ساعة. وإن كنت حفظت عناوين في حسابك فهي باقيةٌ فيه ولا تُستعمل في طلبٍ جديد، وتحذفها متى شئت من «حسابي».</>,
                    ]),
                    <><strong>بيانات الموافقات القانونية</strong>: تاريخ ووقت موافقتك على الشروط والسياسات، وإصدار الوثائق الذي وافقت عليه، وإقرارك بالسنّ، وعنوان الإنترنت ونوع المتصفّح وقت الموافقة — دليلاً على التوقيع الإلكتروني.</>,
                    ...(botsOn ? [<><strong>بيانات قنوات المراسلة</strong> (إن اخترت استخدام بوت تاكي على تيليجرام أو واتساب): مُعرِّفك ومُعرِّف محادثتك على تلك القناة — <strong>وهو رقم جوّالك في حالة واتساب</strong> — ولغتك المفضّلة فيها، ومحتوى رسائلك في المحادثة، وموقعك إن شاركته من داخلها لعرض العروض القريبة وكنت مشترياً (يُحفظ في حسابك كما لو شاركته من التطبيق). ويُربط حسابك بالقناة برمزٍ مؤقّت تُصدره أنت من التطبيق، ويُفصل في أيّ وقت بأمر «تسجيل الخروج» في البوت (<code>/logout</code> في تيليجرام، أو «تسجيل الخروج» من قائمة واتساب).</>] : []),
                ] : [
                    <><strong>Identity and contact data</strong>: name, mobile number, email, account type (buyer or merchant).</>,
                    <><strong>Optional data asked at sign-up</strong>: gender (male/female) and an <strong>age range</strong> in broad bands (18-24, 25-34, 35-44, 45-54, 55-64, 65+). <strong>We do not ask for your date of birth</strong>; answering is entirely optional and you can skip it and register as usual. We use it <strong>in aggregate, as counts only</strong>, to understand the platform's audience — shown to the TAKI administration alone as numbers and percentages, and never visible to any merchant or other user. <strong>It is not used to personalise what you are shown</strong>: the ordering and filtering of offers do not depend on your gender or age range. It is erased with the rest of your data when you delete your account.</>,
                    <><strong>Merchant data</strong>: store name, activity category, location, branches, images, and what is needed to verify the commercial activity, such as the commercial register number and its image. Only its owner and the TAKI reviewer of the verification request can see the register image. It is read on the reviewer’s own device and compared there with what the merchant entered; it is not sent to any other party to be read.</>,
                    <><strong>Transaction data</strong>: details of bookings, offers and interactions on the platform.</>,
                    <><strong>Usage and technical data</strong>: pages you visit, activity on the platform, device type and operating system, language settings, and IP address.</>,
                    <><strong>Geolocation data</strong>: where you enable location services to surface nearby offers («Nearby»); if you keep location services on, your position may be refreshed while using the app to improve nearby results — you can turn this off from your device settings at any time. When we read your address description from the map (district and street), <strong>that reading happens on our server, not from your device</strong>, and nothing reaches the map-data provider except an <strong>approximate point stripped of your identity</strong> — not your account, not your device, and not your exact address.</>,
                    <><strong>Analytics usage data</strong>: offer views, clicks, searches and app-open sessions — processed in aggregate to improve the service; audience statistics are presented at city and region level only, with no individual locations disclosed.</>,
                    <><strong>Your device’s notification subscription</strong> (when you allow notifications): in a browser, the push address it issues, its two encryption keys and the browser type; in the TAKI app, the device token issued by Apple or Google, the type of operating system and the app version — linked to your account so that your notifications reach your device only.</>,
                    <><strong>Contest and survey entries</strong>: your answers are kept for the administration only and are never displayed publicly, and draw results are announced with masked identities.</>,
                    <><strong>Communications content</strong>: your conversations with merchants/buyers via the booking chat, your reviews, and your complaints.</>,
                    ...(deliveryOn ? [<><strong>Delivery data</strong> (only when you request delivery): the delivery address, its description, city, contact mobile and coordinates. It is stored inside the order because it forms part of its record and invoice. You may also save addresses in your account for the next order and delete them whenever you wish.</>,
                    <><strong>Live courier location</strong>: broadcast from the merchant’s or courier’s device after departure is declared, and visible to <strong>that order’s buyer alone</strong>. We do not keep a route — only the last point — it is erased the moment the order closes, and the tracking record is deleted one hour later.</>] : [
                        <><strong>Addresses from earlier orders</strong>: if an earlier order of yours carries a handover address, that address, its description, city, contact mobile and coordinates are stored inside that order because they form part of its record and invoice. If that order has not been handed over yet, the position of the person bringing it is visible to <strong>you alone</strong> while it is on the way, is erased the moment the order closes, and its record is deleted one hour later. If you saved addresses in your account they are still there, are not used for any new order, and can be deleted whenever you wish from «Profile».</>,
                    ]),
                    <><strong>Consent records</strong>: the date and time of your acceptance, the document version you accepted, your age attestation, and the IP address and browser at the time of consent — as evidence of the electronic signature.</>,
                    ...(botsOn ? [<><strong>Messaging-channel data</strong> (only if you choose to use the TAKI bot on Telegram or WhatsApp): your identifier and your chat identifier on that channel — <strong>which is your mobile number in the case of WhatsApp</strong> — your preferred language there, the content of your messages in the chat, and your location if you share it from inside the chat to see nearby offers and you are a buyer (it is saved to your account exactly as if you had shared it from the app). Your account is linked to the channel by a short-lived code that you issue yourself from the app, and unlinked at any time with the bot&apos;s log-out command (<code>/logout</code> on Telegram, or «Log out» from the WhatsApp menu).</>] : []),
                ]} />
                <Paragraph>
                    {isRTL ? (
                        <>
                            لا نَجمع بيانات بطاقات الدفع، فهي تُمرَّر مباشرة إلى بوّابات
                            الدفع المرخّصة. كما لا نَجمع بياناتٍ حسّاسة بمفهوم النظام
                            السعودي إلا بموافقتك الصريحة ولغرضٍ مُعلَن.
                        </>
                    ) : (
                        <>
                            We do not collect payment-card data — that information is
                            passed directly to licensed payment gateways. Nor do we collect
                            sensitive data as defined under Saudi law, save with your
                            express consent and for a clearly stated purpose.
                        </>
                    )}
                </Paragraph>
            </Section>

            <Section n={3} title={isRTL ? 'كيف نَجمع البيانات' : 'How we collect data'}>
                <Bullets items={isRTL ? [
                    <><strong>مباشرة منك</strong>: عند التسجيل، الحجز، النشر، التقييم، الشكاوى، أو أيّ تفاعل تَختار القيام به على المنصّة.</>,
                    <><strong>تلقائياً</strong>: عند استخدامك للمنصّة، تَجمع الأنظمة لدينا — كحال أيّ منصّة رقمية — معلومات تقنية أساسية عن جلستك وجهازك لأغراض التشغيل والأمان.</>,
                    <><strong>من الغير</strong>: قد تَردنا بيانات محدّدة من بوّابات الدفع المرخّصة أو من مزوّدي خدمات تسجيل الدخول الموحَّد عند استخدامك لهم.</>,
                    ...(botsOn ? [<><strong>عبر قنوات المراسلة</strong>: ما تَكتبه أو تُشاركه داخل محادثتك مع بوت تاكي على تيليجرام أو واتساب.</>] : []),
                ] : [
                    <><strong>Directly from you</strong>: when you register, book, publish, rate, complain, or otherwise interact with the platform.</>,
                    <><strong>Automatically</strong>: when you use the platform, our systems — as on any digital platform — collect basic technical information about your session and device for operational and security purposes.</>,
                    <><strong>From third parties</strong>: we may receive specific data from licensed payment gateways or single-sign-on providers when you choose to use them.</>,
                    ...(botsOn ? [<><strong>Through messaging channels</strong>: whatever you write or share inside your chat with the TAKI bot on Telegram or WhatsApp.</>] : []),
                ]} />
            </Section>

            <Section n={4} title={isRTL ? 'أغراض جمع البيانات' : 'Purposes for collecting data'}>
                <Paragraph>
                    {isRTL
                        ? 'نَستخدم بياناتك للأغراض التالية، أو لأيّ غرض مماثل تَقتضيه طبيعة الخدمة:'
                        : 'We use your data for the following purposes, or any similar purpose required by the nature of the service:'}
                </Paragraph>
                <Bullets items={isRTL ? [
                    'تشغيل المنصّة وتمكينك من تَصفّح العروض والحجز والتواصل مع الطرف الآخر.',
                    'التحقّق من هويّتك ومن استيفاء شروط الأهلية.',
                    'إرسال إشعارات الخدمة والتنبيهات التي تُنشئها بنفسك، عبر القنوات التي تَختارها.',
                    'إرسال عروض تاكي وإعلاناتها إلى جوّالك — لمن وافق على ذلك صراحةً وحده (القسم ٩).',
                    'تخصيص تجربتك بناءً على اهتماماتك وتفاعلاتك.',
                    'تحسين الخدمات وقياس الأداء وتطوير الميزات.',
                    'الامتثال للأنظمة المعمول بها، ومعالجة البلاغات والشكاوى.',
                    'الكشف عن الاحتيال وسوء الاستخدام، وحماية المنصّة ومستخدميها.',
                    'أيّ غرض آخر تَقتضيه إدارة الخدمة أو تَسمح به الأنظمة.',
                ] : [
                    'Operating the platform and enabling you to browse offers, book, and communicate with the other party.',
                    'Verifying your identity and that you satisfy the eligibility conditions.',
                    'Sending service notifications, and the alerts you create yourself, on the channels you have chosen.',
                    'Sending TAKI offers and announcements to your phone — only if you have expressly agreed (section 9).',
                    'Personalising your experience based on your interests and interactions.',
                    'Improving the services, measuring performance, and developing new features.',
                    'Complying with applicable laws and processing reports and complaints.',
                    'Detecting fraud and misuse, and protecting the platform and its users.',
                    'Any other purpose required by service management or permitted by law.',
                ]} />
            </Section>

            <Section n={5} title={isRTL ? 'مع من نُشارك البيانات' : 'With whom we share data'}>
                <Paragraph>
                    {isRTL ? (
                        <>
                            نَلتزم بحماية بياناتك ولا نَبيعها ولا نُؤجّرها ولا نُفشيها لأيّ
                            طرف لأيّ غرض تسويقيّ. وقد تَجري المشاركة — بحدود ما يَلزم
                            ووفق الأنظمة المعمول بها — في الحالات العامّة التالية:
                        </>
                    ) : (
                        <>
                            We are committed to protecting your data and do not sell,
                            rent or disclose it to any party for any marketing purpose.
                            Sharing may take place — within the limits required and in
                            accordance with applicable laws — in the following general
                            cases:
                        </>
                    )}
                </Paragraph>
                <Bullets items={isRTL ? [
                    <><strong>الطرف الآخر في المعاملة</strong>: التاجر يَطّلع على ما يَلزم للاتصال بك وتسليم العرض، والمشتري يَطّلع على ما يَنشره التاجر من بيانات متجره وعروضه.</>,
                    <><strong>الشركاء التشغيليون والتقنيون والمالِيُّون</strong>: بقَدر ما يَلزم لتقديم الخدمات وتشغيلها (استضافة، معالجة بيانات، اتصالات، مدفوعات، تحليلات، مراقبة الأعطال التقنية، وغيرها)، مع التزام كلّ شريك بأنظمة حماية البيانات المعمول بها.</>,
                    <><strong>الجهات النظامية والأمنية والقضائية</strong>: عند ورود طلب رسميّ بموجب الأنظمة، أو عند الحاجة لحماية المنصّة أو مستخدميها أو الغير من ضرر محتمل.</>,
                    <><strong>مزوّد بيانات الخرائط</strong> (OpenStreetMap / Nominatim): لا يَصله منك حساب ولا جهاز ولا عنوان إنترنت — يَصله <strong>من خادمنا</strong> نقطةٌ جغرافيّةٌ تقريبيّةٌ وحدها حين تطلب وصفَ عنوانك من الخريطة، ويُحفظ الوصفُ عندنا فلا يُعاد سؤاله عن النقطة نفسها.</>,
                    <><strong>خدمات إيصال الإشعارات</strong> (أبل · جوجل · مُشغّل متصفّحك): حين تأذن بالإشعارات على جهازك يمرّ بها نصُّ الإشعار وعنوان جهازك لتُوصِله إليه. وفي المتصفّح يخرج النصُّ من خادمنا مشفَّراً لا يفكّه إلّا جهازك.</>,
                    <><strong>مزوّد الرسائل النصّية</strong>: حين نطلب من <strong>التاجر</strong> إثبات رقم جوّاله — عند إنشاء حسابه أو تغيير رقمه — يصله من خادمنا رقمُ الجوّال ورمزُ التحقّق وحدهما، ليُوصِل الرمز في رسالة نصّية لا لأيّ غرضٍ آخر. ولا يصله الاسمُ ولا البريدُ ولا شيءٌ آخر من الحساب، ولا يُطلب ذلك من المشترين.</>,
                    <><strong>الأغراض المشروعة الأخرى</strong>: كالتدقيق، حلّ النزاعات، عمليات إعادة الهيكلة أو التَنازل، أو أيّ غرض آخر تَسمح به الأنظمة.</>,
                ] : [
                    <><strong>The other party to the transaction</strong>: the merchant receives what is needed to contact you and hand over the offer, and the buyer sees what the merchant has published of their store and offer details.</>,
                    <><strong>Operational, technical and financial partners</strong>: to the extent required to provide and operate the services (hosting, data processing, communications, payments, analytics, technical error monitoring, and the like), with each partner committed to applicable data-protection laws.</>,
                    <><strong>Regulatory, security and judicial authorities</strong>: upon receipt of an official request under the law, or where necessary to protect the platform, its users or third parties from potential harm.</>,
                    <><strong>The map-data provider</strong> (OpenStreetMap / Nominatim): it receives no account, no device and no IP address from you — it receives, <strong>from our server</strong>, only an approximate geographic point when you ask for your address description from the map, and the description is stored with us so the same point is never queried again.</>,
                    <><strong>Push notification services</strong> (Apple, Google, your browser’s operator): once you allow notifications on your device, the text of the notification and your device’s address pass through them so that it reaches you. In a browser, the text leaves our server encrypted and only your device can decrypt it.</>,
                    <><strong>The text-message provider</strong>: when we ask a <strong>merchant</strong> to confirm a mobile number — on creating a merchant account or changing that number — it receives from our server only the mobile number and the verification code, solely to send that code by text message. It does not receive the name, the email or anything else from the account, and buyers are never asked for this.</>,
                    <><strong>Other legitimate purposes</strong>: such as auditing, dispute resolution, restructuring or assignment, or any other purpose permitted by law.</>,
                ]} />
                <Paragraph>
                    {isRTL ? (
                        <>
                            ولا تُستخدَم بياناتك في أيّ حال لأغراض خارجة عن الغرض الذي
                            جُمعت من أجله.
                        </>
                    ) : (
                        <>
                            In all cases, your data is not used for purposes outside the
                            purpose for which it was collected.
                        </>
                    )}
                </Paragraph>
            </Section>

            <Section n={6} title={isRTL ? 'حقوقك بموجب النظام' : 'Your rights under the law'}>
                <Paragraph>
                    {isRTL
                        ? 'يَكفل لك النظام السعودي مجموعة من الحقوق المتعلّقة ببياناتك، تَشمل بوجهٍ عامّ:'
                        : 'Saudi law guarantees you a set of rights relating to your data, including in general:'}
                </Paragraph>
                <Bullets items={isRTL ? [
                    'الاطّلاع على البيانات التي نَجمعها عنك والغرض من جمعها.',
                    'طلب تصحيح أيّ بيانات غير دقيقة.',
                    <>طلب إتلاف بياناتك إلى الحدّ الذي تَسمح به الأنظمة، مع احتفاظنا بما تَقتضيه التزاماتنا النظامية والمالية والأمنية. ولحذف حسابك وبياناتك الشخصية <strong>بنفسك وفوراً</strong> صفحةٌ مستقلّة: <Link to="/delete-account" className="underline font-bold">حذف الحساب</Link>.</>,
                    <>سحب موافقتك على المعالجة في الأغراض التي تَستند إليها (كالتسويق المباشر أو الموقع الجغرافي). ولقياس الاستخدام ولعروض تاكي على جوّالك مفتاحُ إيقافٍ مباشر في <Link to="/privacy#choices" className="underline font-bold">القسم ٩</Link> — يعمل فوراً بلا طلبٍ منّا. وعروضُ تاكي وإعلاناتها لا تصل جوّالَك أصلاً ما لم توافق عليها صراحةً.</>,
                    'الاعتراض على معالجة معيّنة لا تَستند إلى عقد أو نظام.',
                    'تقديم شكوى إلى الجهة المختصّة بحماية البيانات الشخصية في المملكة العربية السعودية.',
                ] : [
                    'Access to the data we collect about you and the purpose of collecting it.',
                    'Request correction of any inaccurate data.',
                    <>Request destruction of your data to the extent permitted by law, while we retain what is required by our regulatory, financial and security obligations. To delete your account and personal data <strong>yourself, immediately</strong>, there is a dedicated page: <Link to="/delete-account" className="underline font-bold">Delete account</Link>.</>,
                    <>Withdraw your consent to processing for the purposes that rely on it (such as direct marketing or geolocation). Usage measurement and TAKI offers on your phone each have a direct off switch in <Link to="/privacy#choices" className="underline font-bold">section 9</Link> — it takes effect immediately, with no request to us. TAKI offers and announcements do not reach your phone at all unless you expressly agree to them.</>,
                    'Object to a specific processing activity not based on contract or law.',
                    'File a complaint with the competent personal-data-protection authority in the Kingdom of Saudi Arabia.',
                ]} />
                <Paragraph>
                    {isRTL ? (
                        <>
                            لممارسة أيّ من هذه الحقوق، راسلنا من{' '}
                            {sendComplaintPlace(true)} أو من{' '}
                            <a href="/contact" className="text-emerald-600 font-bold underline">صفحة اتصل بنا</a>،
                            مع تقديم ما يُثبت هويّتك. سنَسعى للاستجابة <strong>ضمن المدد المنصوص عليها نظاماً</strong>،
                            وقد يَتعذّر الاستجابة في حالات يُحدّدها النظام (كالطلبات
                            المُتكرّرة، أو غير المعقولة، أو التي تَتعارض مع التزامات قانونية
                            أخرى)؛ وسنُخطرك حينئذٍ بالسبب.
                        </>
                    ) : (
                        <>
                            To exercise any of these rights, write to us from{' '}
                            {sendComplaintPlace(false)}, or through the{' '}
                            <a href="/contact" className="text-emerald-600 font-bold underline">Contact Us</a>{' '}
                            page, providing proof of identity. We will endeavour to respond{' '}
                            <strong>within the periods prescribed by law</strong>. A
                            response may be impossible in cases identified by law (such as
                            repeated, unreasonable, or requests in conflict with other legal
                            obligations) — in which case we will notify you of the reason.
                        </>
                    )}
                </Paragraph>
            </Section>

            <Section n={7} title={isRTL ? 'مدّة الاحتفاظ بالبيانات' : 'Data retention period'}>
                <Paragraph>
                    {isRTL ? (
                        <>
                            نَحتفظ بكلّ نوع من البيانات للحدّ الذي تَقتضيه طبيعة الخدمة أو
                            الأنظمة المعمول بها — أيّهما أطول. ونَأخذ في الاعتبار عند تَحديد
                            المدّة المناسبة:
                        </>
                    ) : (
                        <>
                            We retain each category of data for the period required by the
                            nature of the service or by applicable law — whichever is
                            longer. In setting the appropriate period we take into account:
                        </>
                    )}
                </Paragraph>
                <Bullets items={isRTL ? [
                    'الغرض الذي جُمعت من أجله البيانات وما إذا كان لا يَزال قائماً.',
                    'حساسية البيانات والمخاطر المحتملة من الاحتفاظ بها.',
                    'متطلّبات الأنظمة المحاسبية والضريبية والأمنية المعمول بها.',
                    'الحاجة إلى البيانات في النزاعات أو الادعاءات المحتملة.',
                ] : [
                    'The purpose for which the data was collected and whether it still applies.',
                    'The sensitivity of the data and the potential risks of retaining it.',
                    'The requirements of applicable accounting, tax and security laws.',
                    'The need for the data in potential disputes or claims.',
                ]} />
                <Paragraph>
                    {isRTL ? (
                        <>
                            بعد انتفاء المبرّر للاحتفاظ، تُحذف البيانات أو تُجهَّل بشكل لا
                            يُتيح الرجوع إلى صاحبها.
                        </>
                    ) : (
                        <>
                            Once the retention justification no longer applies, data is
                            deleted or anonymised in a form that does not allow tracing
                            back to its owner.
                        </>
                    )}
                </Paragraph>

                {/* v14.19 — مدد محدَّدة لا معايير عامّة. القسم كان يذكر «ما تقتضيه
                    الخدمة» بلا رقم واحد، وكُتب قبل إطلاق التوصيل فلم يذكر عنواناً
                    ولا تتبّعاً. هذه المدد مطبَّقة فعلاً بمهامّ مجدولة على الخادم. */}
                <Paragraph><strong>{isRTL ? 'المدد المطبَّقة فعلياً:' : 'The periods actually applied:'}</strong></Paragraph>
                <Bullets items={isRTL ? [
                    ...(deliveryOn ? [<><strong>تتبّع موقع مندوب التوصيل:</strong> يُعرض لمشتري الطلب وحده وأثناء الطريق فقط، ويُمحى موقعه فور إغلاق الطلب، ويُحذف سجلّ التتبّع كلّه بعد <strong>ساعة واحدة</strong> من إغلاقه.</>] : []),
                    <><strong>{deliveryOn ? 'عنوان التوصيل داخل الطلب:' : 'عنوان التسليم داخل طلبٍ سابق:'}</strong> يبقى ما بقي الطلب — لأنّه جزء من مستنده وفاتورته، ويحتاجه الطرفان عند أيّ خلاف، وتُلزم الأنظمة الضريبية بحفظ الفواتير.</>,
                    <><strong>عناوينك المحفوظة</strong> في حسابك: تبقى حتى تحذفها بنفسك أو تحذف حسابك.</>,
                    <><strong>الطلبات والفواتير:</strong> تبقى في سجلّ التاجر — هي دفاتره التي يُلزمه النظام بحفظها. وعند حذف حسابك تبقى <strong>بلا هويّتك</strong>.</>,
                    <><strong>سجلّ النشاط:</strong> ٩٠ يوماً · <strong>جلسات الدخول:</strong> ٣٠ يوماً · <strong>قياسات المتاجر:</strong> ٩٠ يوماً · <strong>أحداث فتح التطبيق:</strong> ١٨٠ يوماً · <strong>اشتراكات الإشعارات غير المستعملة:</strong> ٩٠ يوماً، وتبقى بعدها ما دام لصاحبها طلب قائم · <strong>سجلّ مصادقة الدخول:</strong> ٩٠ يوماً · <strong>الإشعارات:</strong> ٩٠ يوماً.</>,
                    <><strong>الحساب المحذوف:</strong> تعطيلٌ فوريّ وإمكانية تراجع خلال <strong>٣٠ يوماً</strong>، ثم محوٌ نهائي للبيانات الشخصية والملفّات المرفوعة وسجلّ الدخول. والنسخُ الاحتياطية تُستبدل تباعاً فتزول منها بعد ذلك. والطلبُ من <Link to="/delete-account" className="underline font-bold">صفحة حذف الحساب</Link>.</>,
                ] : [
                    ...(deliveryOn ? [<><strong>Courier location tracking:</strong> shown to that order’s buyer only and only while in transit; the position is erased the moment the order closes, and the whole tracking record is deleted <strong>one hour</strong> after closure.</>] : []),
                    <><strong>{deliveryOn ? 'The delivery address inside an order:' : 'A handover address inside an earlier order:'}</strong> kept for as long as the order exists — it is part of its record and its invoice, both parties need it in any dispute, and tax law requires invoices to be kept.</>,
                    <><strong>Addresses saved</strong> in your account: kept until you delete them or delete your account.</>,
                    <><strong>Orders and invoices:</strong> kept in the merchant’s records — they are the books the law requires them to keep. If you delete your account they remain <strong>without your identity</strong>.</>,
                    <><strong>Activity log:</strong> 90 days · <strong>sign-in sessions:</strong> 30 days · <strong>store analytics:</strong> 90 days · <strong>app-open events:</strong> 180 days · <strong>unused notification subscriptions:</strong> 90 days, kept longer only while their owner has an open order · <strong>sign-in audit log:</strong> 90 days · <strong>notifications:</strong> 90 days.</>,
                    <><strong>A deleted account:</strong> deactivated immediately with a <strong>30-day</strong> window to undo, then personal data, uploaded files and the sign-in audit log are permanently erased. Backups are replaced in rotation, so the data leaves them afterwards. Request it from the <Link to="/delete-account" className="underline font-bold">account deletion page</Link>.</>,
                ]} />
            </Section>

            <Section n={8} title={isRTL ? 'نقل البيانات' : 'Data transfer'}>
                <Paragraph>
                    {isRTL ? (
                        <>
                            قد يَستلزم تقديم الخدمات معالجة بعض البيانات لدى شركاء أو مزوّدي
                            خدمات قد تَكون مَواقعهم خارج المملكة. وفي جميع الأحوال، نَلتزم
                            بأن يَتمّ ذلك وفقاً لأحكام نظام حماية البيانات الشخصية ولوائحه،
                            ووفق الضمانات التي تَقتضيها الأنظمة المعمول بها.
                            {botsOn && (<>
                            {' '}ومن ذلك <strong>قناتا المراسلة</strong> إن استخدمتهما:
                            تيليجرام وواتساب (Meta) — تَمرّ بخوادمهما خارج المملكة رسائلُنا
                            إليك ومُعرِّفُ محادثتك وما يَلزم تنفيذَ طلبك من اسمٍ وجوّالٍ
                            وعنوانِ تسليمٍ وتفاصيلِ فاتورة، وتَخضع لسياسة خصوصية كلٍّ منهما.
                            </>)}
                        </>
                    ) : (
                        <>
                            Providing the services may require some data to be processed
                            by partners or service providers whose locations may be outside
                            the Kingdom. In all cases, we ensure that this takes place in
                            accordance with the Personal Data Protection Law and its
                            implementing regulations, and with the safeguards required by
                            applicable law.
                        </>
                    )}
                </Paragraph>
            </Section>

            <Section n={9} id="choices" title={isRTL ? 'ملفّات الارتباط وقياس الاستخدام والإشعارات والتسويق' : 'Cookies, usage measurement, notifications and marketing'}>
                <Paragraph>
                    {isRTL ? (
                        <>
                            نَستخدم تخزيناً محلّياً في متصفّحك لتشغيل الجلسة وحفظ تَفضيلاتك
                            وحماية المنصّة. ويُمكنك تَعديل إعدادات متصفّحك لرفضه أو حذفه،
                            علماً بأنّ ذلك قد يُؤثّر على بعض وظائف المنصّة.
                        </>
                    ) : (
                        <>
                            We use local browser storage to run the session, save your
                            preferences and protect the platform. You can adjust your
                            browser settings to reject or delete it, but this may affect
                            some platform functionality.
                        </>
                    )}
                </Paragraph>
                {/* v17.39 (أمرُ ناصر) — الثلاثةُ تعمل تلقائيّاً بلا بطاقاتٍ في «حسابي»، ومكانُ بيانها وخياراتها هنا.
                    والتسويقُ وحده لا يعمل بلا «نعم» صريحة: بندُ أبل ٤.٥.٤، ونظامُ حماية البيانات الشخصيّة. */}
                <Bullets items={isRTL ? [
                    <><strong>قياس الاستخدام</strong> يعمل تلقائيّاً لنعرف ما يُفيد المستخدمين والمتاجر: الصفحات ومصدر الزيارة والنقرات وعمليات البحث وفتح التطبيق — ومع الفتح موقعُك مقرَّباً إن كنت فعّلت خدمة الموقع — بلا اسمك ولا بريدك ولا رقم جوّالك. وإن كنت داخلاً إلى حسابك ارتبط بمعرّف الحساب. وهو <strong>لا يمرّ بملفّات تعريف الارتباط</strong>، فلا تُوقفه إعدادات المتصفّح؛ ولذلك له مفتاحُ إيقافٍ صريح بالأسفل، يعمل فوراً ولمن لا حساب له أيضاً.</>,
                    <><strong>الإشعارات على جهازك</strong> (طلباتك ورسائلها والتنبيهات التي تُنشئها بنفسك) يلزمها إذنٌ واحد يطلبه جهازك أو متصفّحك، ثمّ تبقى مفعّلةً تلقائيّاً على ذلك الجهاز كلّما دخلت إلى حسابك منه، وتتوقّف عليه بخروجك من الحساب. وتُوقفها متى شئت من إعدادات الإشعارات في جهازك أو متصفّحك.</>,
                    <><strong>عروض تاكي وإعلاناتها على جوّالك</strong> لا تُرسَل إلّا إن وافقت عليها صراحةً: نسألك عنها سؤالاً اختياريّاً غير مؤشَّرٍ عليه عند التسجيل أو عند قبول الوثائق. وهي موافقةٌ مستقلّةٌ عن إذن الإشعارات وعن قبول الشروط، ولا يتوقّف عليها استعمال المنصّة، وتُغيّرها في أيّ وقت من المفتاح بالأسفل بعد الدخول إلى حسابك. وتظهر الحملات داخل صندوق الإشعارات في المنصّة في الحالتين.</>,
                ] : [
                    <><strong>Usage measurement</strong> runs automatically so that we learn what helps users and stores: pages, where the visit came from, taps, searches and app opens — with your rounded position at the time of opening if you turned location services on — and without your name, email or mobile number. If you are signed in, it is linked to your account identifier. It <strong>does not go through cookies</strong>, so browser settings do not stop it — which is why it has an explicit off switch below that works immediately, including for visitors without an account.</>,
                    <><strong>Notifications on your device</strong> (your orders and their messages, and the alerts you create yourself) need one permission, asked by your device or browser; after that they stay on automatically on that device whenever you sign in to your account there, and they stop there when you sign out. You can turn them off at any time from the notification settings of your device or browser.</>,
                    <><strong>TAKI offers and announcements on your phone</strong> are sent only if you expressly agree: we ask an optional question, never ticked in advance, when you register or accept the documents. This consent is separate from the notification permission and from accepting the Terms, using the platform does not depend on it, and you can change it at any time with the switch below once you are signed in. Campaigns appear in the platform’s own notification inbox either way.</>,
                ]} />
                <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <AnalyticsToggleRow />
                    <PromoPushToggleRow />
                </div>
            </Section>

            <Section n={10} title={isRTL ? 'أمن البيانات' : 'Data security'}>
                <Paragraph>
                    {isRTL ? (
                        <>
                            نَحرص على تَصميم أنظمتنا مع وضع أمن المستخدم وخصوصيّته في
                            الاعتبار، ونَتّبع إجراءات وقائية فنّية وإدارية ومادّية معقولة
                            تجارياً لحماية البيانات من الوصول غير المصرَّح به أو التعديل أو
                            الإفصاح أو الإتلاف. ومن ذلك — على سبيل المثال لا الحصر — استخدام
                            تقنيات تَشفير في النقل والتخزين، وضوابط وصول صارمة لا تُتيح
                            البيانات إلا لمن يَلزمهم الاطّلاع عليها لأداء عملهم.
                        </>
                    ) : (
                        <>
                            We design our systems with user security and privacy in mind,
                            and apply commercially reasonable technical, administrative
                            and physical safeguards to protect data from unauthorised
                            access, alteration, disclosure or destruction. These include —
                            by way of example only — the use of encryption in transit and
                            at rest, and strict access controls that limit data to those
                            who require access in order to perform their duties.
                        </>
                    )}
                </Paragraph>
                <Paragraph>
                    {isRTL ? (
                        <>
                            مع ذلك، لا يُمكن لأيّ منصّة ضمان الأمان المطلق لنقل البيانات
                            عبر الإنترنت أو لتخزينها الإلكتروني. لذا تَقع عليك أيضاً
                            مسؤولية الحفاظ على سرّية كلمة المرور وعدم مشاركتها مع أحد،
                            وتسجيل الخروج عند استخدام أجهزة مُشترَكة، وإبلاغنا فوراً عند
                            الاشتباه بأيّ استخدام غير مصرَّح به لحسابك.
                        </>
                    ) : (
                        <>
                            Even so, no platform can guarantee absolute security for the
                            transmission of data over the internet or for its electronic
                            storage. You therefore share responsibility for keeping your
                            password confidential and not sharing it with anyone, logging
                            out from shared devices, and notifying us immediately if you
                            suspect any unauthorised use of your account.
                        </>
                    )}
                </Paragraph>
                {/* v12.81 — بند بيانات الدفع المعتمد (الدفع المباشر لحساب التاجر) */}
                <Paragraph>
                    {isRTL ? (
                        <>
                            <strong>بيانات الدفع:</strong> {PRIVACY_PAYMENT_CLAUSE}
                        </>
                    ) : (
                        <>
                            <strong>Payment data:</strong> the platform does not collect or
                            store card numbers or payment data; entry happens directly on
                            the pages of the licensed payment gateway, and what the
                            platform retains is a reference record of the transaction (its
                            number, amount and status) for display in both parties'
                            accounts.
                        </>
                    )}
                </Paragraph>
            </Section>

            <Section n={11} title={isRTL ? 'بيانات الأطفال' : 'Children\'s data'}>
                <Paragraph>
                    {isRTL ? (
                        <>
                            المنصّة ليست موجَّهة لمن لم يَبلغ سنّ الرشد النظامي. ولا نَجمع
                            — عن قصد — بياناتٍ من القاصرين. إذا اكتشفنا أنّ حساباً يَعود
                            لقاصر دون إذن وليّ الأمر، فإننا نَحذفه وننهي وصوله للخدمات. وإن
                            كنت وليّ أمر وتَعتقد أنّ طفلك سَجّل بيانات لدينا، تَواصل معنا
                            لحذفها.
                        </>
                    ) : (
                        <>
                            The platform is not directed at anyone below the legal age of
                            majority. We do not knowingly collect data from minors. If we
                            discover that an account belongs to a minor without parental
                            consent, we delete it and end its access to the services. If
                            you are a parent or guardian and believe that your child has
                            registered data with us, contact us so we can delete it.
                        </>
                    )}
                </Paragraph>
            </Section>

            <Section n={12} title={isRTL ? 'تعديل السياسة' : 'Policy updates'}>
                <Paragraph>
                    {isRTL ? (
                        <>
                            قد نُحدِّث هذه السياسة من حينٍ لآخر لمواكبة تَطوّر الخدمات أو
                            المتطلّبات النظامية. تُنشر النسخة الحالية على هذه الصفحة، ويُعرض
                            تاريخ آخر تحديث في الأعلى. ويَسري التغيير من تاريخ النشر — أو
                            من تاريخ السريان المُحدَّد فيه إن وُجد. ويَقع على عاتقك مراجعة
                            هذه الصفحة بشكل دوري؛ واستمرارك في استخدام المنصّة بعد التعديل
                            يُعدّ موافقة منك على النسخة المُعدَّلة.
                        </>
                    ) : (
                        <>
                            We may update this policy from time to time to keep pace with
                            service developments or regulatory requirements. The current
                            version is published on this page, with the last-updated date
                            shown at the top. Changes take effect from the date of
                            publication — or the specified effective date, if any. It is
                            your responsibility to review this page periodically; continued
                            use of the platform after an update constitutes your acceptance
                            of the revised version.
                        </>
                    )}
                </Paragraph>
            </Section>

            <Section n={13} title={isRTL ? 'التواصل' : 'Contact'}>
                <Paragraph>
                    {isRTL ? (
                        <>
                            لأيّ شأن يَتعلّق بهذه السياسة أو بمعالجة بياناتك الشخصية، يُمكنك
                            التواصل معنا من {sendComplaintPlace(true)}
                            أو عبر <a href="/contact" className="text-emerald-600 font-bold underline">صفحة اتصل بنا</a>.
                            ولأكثر الاستفسارات شيوعاً، يُرجى مراجعة <a href="/faq" className="text-emerald-600 font-bold underline">صفحة الأسئلة الشائعة</a>.
                        </>
                    ) : (
                        <>
                            For any matter relating to this policy or to the processing of
                            your personal data, you can write to us from{' '}
                            {sendComplaintPlace(false)}, or through the{' '}
                            <a href="/contact" className="text-emerald-600 font-bold underline">Contact Us</a>{' '}
                            page. For the most common questions, please consult the{' '}
                            <a href="/faq" className="text-emerald-600 font-bold underline">Frequently Asked Questions</a>.
                        </>
                    )}
                </Paragraph>
                {/* جهةُ التحكّم باسمها النظاميّ وسجلّها وعنوانها — أو لا شيء. */}
                <OperatorIdentityBlock />
            </Section>
        </LegalLayout>
    );
};

export default Privacy;
