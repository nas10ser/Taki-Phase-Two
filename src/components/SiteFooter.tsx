import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import OperatorIdentityBlock from './OperatorIdentityBlock';
import { lazyBoundary } from '../utils/lazyBoundary';

// التذييلُ في كلّ صفحة، ونافذةُ الشكوى تُفتح بضغطة: لا يحملها من لم يطلبها.
const ComplaintDialog = lazyBoundary(() => import('./ComplaintDialog'));

/**
 * SiteFooter — تذييلُ الموقع (v15.74)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 لم يكن للموقع تذييلٌ إطلاقاً، فلم يكن للوثائق القانونيّة طريقٌ ثابتٌ من
 *    أيّ صفحة — ومراجعُ متجرِ التطبيقات وجهةٌ رقابيّةٌ كلاهما يبحث عن ذلك
 *    أوّلاً. (ويُلزم قوقل بلاي برابط سياسةِ خصوصيّةٍ ظاهر.)
 *
 * 🪤 و**`info@` وحده** هنا — بأمر ناصر: «ضع فقط info في الفوتر، والشكوى
 *    خلّها لما يرفع شكوى». والسببُ سليمٌ تماماً: عنوانُ شكاوى في تذييل كلّ
 *    صفحةٍ يُحوِّل الشكاوى من قناةٍ لها سجلٌّ ومهلةُ ردٍّ وإشعارٌ، إلى بريدٍ
 *    بلا تتبُّعٍ ولا مهلة. فعنوانُ الشكاوى يُعرض **في لحظة رفع الشكوى** وحدها.
 *
 * 🪤 ولا يُعرض في مساحات العمل (`/admin` و`/seller`): تلك شاشاتُ عملٍ لا
 *    صفحاتٌ عامّة، وتذييلٌ قانونيٌّ فيها ضجيج. (نفسُ ما يفعله `SeasonFX`.)
 * 🪤 وفسحةٌ سفليّةٌ تُجنّب الشريطَ السفليّ: `.bottom-nav` ثابتٌ عند الأسفل
 *    (`position: fixed`)، فتذييلٌ بلا فسحةٍ يختفي نصفُه تحته.
 * 🪤 ولا يُعرض بريدٌ لم يُؤكَّد صندوقُه: `contactEmails.info` فارغٌ افتراضاً
 *    فتُخفى الخانة. عنوانٌ بلا صندوقٍ أسوأُ من غيابه.
 *
 * 🔴 v16.74 (أمرُ ناصر): **مدخلا الشكاوى انتقلا إلى هنا من القائمة الجانبيّة**
 *    — «لأن هذا يجعل الشكوى كثيرة، وأيُّ أحدٍ يفتحها ويراها سيشتكي بسبب أو
 *    بدون سبب». والقائمةُ تُفتح في كلّ جلسةٍ تقريباً فيصير البندُ دعوةً؛
 *    والتذييلُ خلف تمريرِ الصفحة كلِّها فيصله من يبحث عنه وحده.
 * 🪤 **ولا يظهران لزائرٍ بلا حساب**: الشكوى تحتاج هويّةً لتُردَّ، و«شكواي»
 *    شاشةٌ محميّة — فرابطٌ يقود إلى جدار دخولٍ إحباطٌ لا خدمة.
 * 🪤 ولا يتعارضُ هذا مع أمرِه السابق «ضع فقط info في الفوتر، والشكوى خلّها
 *    لما يرفع شكوى»: ذاك كان عن **عنوان بريدٍ** يحوّل الشكوى إلى رسالةٍ بلا
 *    سجلٍّ ولا مهلةِ ردّ. وهذان **مدخلان إلى القناة المتتبَّعة نفسِها**.
 */
const SiteFooter: React.FC = () => {
    const { language, platformSettings, user, isAuthReady, notifications } = useApp();

    /**
     * v16.81 — علامةٌ على «شكواي» حين ينتظره ردّ.
     * 🪤 بلا نداءِ شبكةٍ إطلاقاً: الإشعاراتُ محمَّلةٌ في السياق أصلاً، وردُّ
     *    التاجر أو الإدارة يُنشئ إشعاراً من نوع `complaint`. فالعلامةُ
     *    مشتقّةٌ من بياناتٍ في الذاكرة — والفوترُ يُصيَّر في كلّ صفحة.
     * 🪤 وهي ليست الطريقَ الوحيد: الإشعارُ نفسُه يصل المشتري وينقله للشكوى،
     *    فلا يعتمد على نزوله إلى أسفل صفحةٍ طويلة.
     */
    const complaintDot = React.useMemo(
        () => (notifications || []).some(
            (n: any) => n?.userId === user?.id && !n?.isRead && n?.type === 'complaint'),
        [notifications, user?.id]);
    const location = useLocation();
    const [showComplaint, setShowComplaint] = React.useState(false);
    const isRTL = language === 'ar';
    const t = (ar: string, en: string) => (isRTL ? ar : en);

    // 🪤 والحدُّ صريحٌ لا `startsWith` عارياً: `startsWith('/seller')` يُطابق
    //    **`/sellers`** أيضاً (قِيس بالتجربة على المنطق نفسِه)، و`sellers_public`
    //    موجودٌ كعرضٍ عامٍّ فدليلُ تجّارٍ محتمل — فكان التذييلُ سيختفي منه
    //    صامتاً يومَ يُضاف. ولا مسارَ كذلك اليوم، فالخللُ كامنٌ لا حيّ،
    //    وتصحيحُه حرفان.
    const WORKSPACES = ['/admin', '/seller'];
    const p = location.pathname;
    if (WORKSPACES.some((w) => p === w || p.startsWith(w + '/'))) return null;

    const info = platformSettings.contactEmails.info;
    const year = new Date().getFullYear();
    const links: Array<[string, string, string]> = [
        ['/terms', 'الشروط والأحكام', 'Terms of Use'],
        ['/privacy', 'سياسة الخصوصية', 'Privacy Policy'],
        ['/refund', 'سياسة الاسترداد', 'Refund Policy'],
        ['/faq', 'الأسئلة الشائعة', 'FAQ'],
        ['/contact', 'اتصل بنا', 'Contact us'],
        ['/about', 'عن تاكي', 'About TAKI'],
        // 🔴 أمرُ ناصر (١١ نوفمبر ٢٠٢٦): **لا رابطَ حذفٍ في تذييل كلّ صفحة** —
        //    زرٌّ مدمِّرٌ على مرمى إصبعٍ من كلّ زائر. والمسارُ `/delete-account`
        //    **باقٍ كما هو** (شرطُ قوقل بلاي عنوانٌ عامّ يُعلَن في «أمان
        //    البيانات»، لا رابطٌ في التذييل)، ويصل إليه المستخدم من ثلاثة
        //    مواضع: سؤالُ «هل يمكنني حذف حسابي؟» في الأسئلة الشائعة، و«حسابي»
        //    أسفلَ الصفحة، والقائمةُ الجانبية (☰) — وهي الثلاثةُ التي تَعِد
        //    بها الأسئلةُ الشائعة نصّاً، فلم يَنكسر وعد.
    ];

    /**
     * نمطٌ واحدٌ لكلّ عناصر القائمة — رابطاً كان أو زرّاً.
     *
     * 🔴 **v17.08 — ثالثُ بلاغٍ من ناصر عن نفس السطر، والسببُ أخيراً مقيس.**
     *    «شكواي» و«أرسل شكوى للإدارة» كانا على ارتفاعين مختلفين، ومحاولتان
     *    سابقتان (`nowrap` في v16.81 و`alignItems:'center'` في v17.05) **لم
     *    تستطيعا الإصلاح — لأنهما تعالجان الصناديق، والعيبُ داخلها**.
     *
     *    القياس (مسبارٌ بنفس CSS الحقيقيّ، ثلاثةُ عروض):
     *      الصندوقان متطابقان تماماً — `top:101` وارتفاعُ `44` لكليهما —
     *      **لكنّ النصّ يختلف ١١ بكسلاً**: الزرُّ عند ١١٦ والرابطُ عند ١٠٥.
     *
     *    السبب: `styles.css` يعطي **`button` و`a` معاً** `min-height: 44px`
     *    (هدفُ لمسٍ ٤٤ بكسلاً — Apple HIG). وكلاهما عنصرُ `flex` فيُحوَّل إلى
     *    كتلة فيسري عليه السقف. لكنّ `<button>` **يُوسّط محتواه رأسياً بحكم
     *    نمط المتصفّح**، و`<a>` ككتلةٍ عاديّةٍ يضع نصَّه في **أعلى** الصندوق.
     *    فالفرقُ `(44 − 20.48) / 2 ≈ ١١` بكسلاً — وهو ما تراه العين بالضبط.
     *
     *    ⇒ العلاج: كلُّ عنصرٍ يُوسّط نصَّه داخل صندوقه صراحةً. وبذلك لا يبقى
     *    للسلوك الافتراضيّ للمتصفّح أثرٌ في المحاذاة. قِيس بعده: **صفر** على
     *    ٣٤٤ و٦٢٦ و١٣٦٦ بكسلاً، والسطرُ الأوّلُ لم ينكسر ولا الالتفافُ تغيّر.
     * 🪤 ولا يُلمس `min-height`: هو هدفُ اللمس الذي تشترطه أبل والـWCAG،
     *    وإنقاصُه لأجل محاذاةٍ يُسقط حقّاً للوصول.
     */
    const itemStyle: React.CSSProperties = {
        color: 'var(--text-secondary)', fontSize: '0.8rem',
        fontWeight: 700, textDecoration: 'none',
        display: 'flex', alignItems: 'center',
    };

    return (
        <footer dir={isRTL ? 'rtl' : 'ltr'}
            style={{
                marginTop: 28,
                padding: '20px 16px calc(var(--taki-safe-bottom) + 104px)',
                background: 'var(--card-bg)',
                borderTop: '1px solid var(--border-color)',
                fontFamily: 'inherit',
            }}>
            {/* 🔴 v16.75 (بلاغُ ناصر: «شكلها غير متناسق») — مدخلا الشكاوى كانا
                صفّاً ثانياً برموزٍ تعبيريّة بين روابطَ نصّيّةٍ خالصة: خطٌّ مختلفٌ
                وفجوةٌ زائدة ووزنٌ بصريٌّ أعلى من جيرانه. صارا **عنصرين في نفس
                القائمة بنفس النمط** — آخرَ الثمانية، فلا يبرزان ولا ينشزان.
                🪤 والنمطُ ثابتٌ واحدٌ (`itemStyle`) لا منسوخٌ ثلاثاً: نسخةٌ ثالثة
                   تنحرف عن أختيها عند أوّل تعديل، وهذا بعينه ما وقع. */}
            <nav aria-label={t('روابط الموقع', 'Site links')}
                style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center',
                         gap: '8px 18px', justifyContent: 'center' }}>
                {links.map(([to, ar, en]) => (
                    <Link key={to} to={to} style={itemStyle}>{t(ar, en)}</Link>
                ))}
                {isAuthReady && user && (
                    /* 🪤 وحدةٌ واحدةٌ لا عنصران: قِيس الالتفافُ على عرض جوّالٍ ٣٩٠px
                       فخرج **٣ / ٤ / ١** — و«شكواي» وحدها في سطرٍ تبدو خطأً لا
                       تصميماً. وبوضعهما في غلافٍ واحد يضعهما المتصفّحُ معاً حيث
                       يتّسعان ⇒ **٣ / ٣ / ٢**. والفجوةُ داخل الغلاف هي الفجوةُ
                       نفسُها (18px) فلا يُرى الغلافُ إطلاقاً. */
                    /* 🔴 v17.05 (بلاغُ ناصر: «عدّل التنسيق حقّها») — `nowrap` لا
                       `wrap`: الغلافُ أُضيف في v16.81 ليمنع «شكواي» أن تقع
                       وحدَها في سطر، لكنه كان يلتفّ **داخلياً** فينكسر الزوجُ
                       إلى سطرين مزاحَين داخل سطر التذييل — وهو ما يُرى خطأً
                       في التنسيق. وبـ`nowrap` يبقيان وحدةً واحدةً ينقلها
                       المتصفّحُ كاملةً حيث تتّسع.
                       🪤 و`alignItems: center` هنا تحاذي **الصندوقين** — وهي
                          لم تكن العلاج: القياسُ أثبت أن الصندوقين كانا
                          متطابقين أصلاً والفرقَ كان **داخلهما** (١١ بكسلاً).
                          العلاجُ في `itemStyle` أعلاه، وشرحُه هناك. */
                    <span style={{ display: 'flex', flexWrap: 'nowrap', alignItems: 'center', gap: '8px 18px' }}>
                        <button type="button" onClick={() => setShowComplaint(true)}
                            style={{ ...itemStyle, background: 'none', border: 'none', padding: 0,
                                     cursor: 'pointer', fontFamily: 'inherit', lineHeight: 'inherit' }}>
                            {t('أرسل شكوى للإدارة', 'Send a complaint')}
                        </button>
                        <Link to="/complaints" style={itemStyle}>
                            {t('شكواي', 'My complaints')}
                            {complaintDot && (
                                <span aria-label={t('ردٌّ جديد', 'New reply')} style={{
                                    display: 'inline-block', width: 8, height: 8, borderRadius: '50%',
                                    background: '#ef4444', marginInlineStart: 6, verticalAlign: 'middle',
                                }} />
                            )}
                        </Link>
                    </span>
                )}
            </nav>

            {showComplaint && (
                <ComplaintDialog isRTL={isRTL} onClose={() => setShowComplaint(false)} />
            )}

            {info && (
                <p style={{ textAlign: 'center', marginTop: 14, fontSize: '0.8rem',
                            color: 'var(--text-secondary)' }}>
                    {t('للاستفسارات: ', 'Enquiries: ')}
                    <a href={`mailto:${info}`}
                        style={{ color: 'var(--primary)', fontWeight: 800 }}>{info}</a>
                </p>
            )}

            {/* 🔴 v15.81 — هويّةُ المُشغِّل. كان التذييلُ يحمل شعاراً تجارياً
                وحده، والمنصّةُ تُلزم تجّارها بسجلٍّ تجاريٍّ موثَّقٍ ولا تُفصح
                عن سجلّها — فالزائرُ بلا حسابٍ **لا خصمَ معلومَ الهويّة له**.
                🪤 ويُصيَّر `null` ما لم تكتمل القيمُ الثلاث، فلا تظهر لافتةٌ
                   فارغة: التذييلُ اليومَ يطابق سابقَه بايتاً ببايت. */}
            <OperatorIdentityBlock variant="line" />

            <p style={{ textAlign: 'center', marginTop: 12, fontSize: '0.72rem',
                        color: 'var(--text-secondary)', opacity: 0.8 }}>
                {t(`تاكي — منصّة حجز العروض في السعودية · ${year}`,
                   `TAKI — deal booking platform in Saudi Arabia · ${year}`)}
            </p>
        </footer>
    );
};

export default SiteFooter;
