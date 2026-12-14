// v13.60 — أُزيلت كل مؤثرات backdrop-filter من هذه البطاقة: كانت أربعة لكل
// بطاقة، وبعشرين بطاقة على الشاشة تصير ثمانين طبقة ضباب يُعاد حسابها في كل
// إطار أثناء التمرير — وهذا سبب «الوميض» الذي أبلغ عنه ناصر. كلها كانت فوق
// خلفيات معتمة أصلاً فلا فرق بصري يُذكر (رُفعت العتامة قليلاً للتعويض).
//
// v13.61 — بقيّة الوميض: العدّاد كان يعيد رسم البطاقة **كاملة** كل ثانية
// (مؤقّت مستقلّ في كل بطاقة). انتقل إلى `DealCountdown` بنبضة مشتركة واحدة،
// والبطاقة صارت `React.memo` فلا تُعاد إلا حين تتغيّر بياناتها فعلاً.
import React from 'react';
import { Deal, getLocation , geoName } from '../data/mock';
import { useApp } from '../context/AppContext';
import { dealService } from '../services/dealService';
import { isDealComingSoon, sponsorLabelText, SponsorLabel, getLovedBadge } from '../utils/helpers';
// v16.93 — «حُجز N مرّة»: الصياغةُ من المحرّك الواحد، فـ«٢ مرّات» خطأٌ يمسكه `check-ar-plural`.
import { arCount, enCount, TIMES } from '../utils/arPlural';
import { getShopStatus } from '../utils/workingHours';
import { thumbUrl, thumbSrcSet, CARD_SIZES, imgFallback } from '../utils/thumb';
import DealCountdown from './DealCountdown';
import { dealWindowState } from '../utils/dealWindow';
import { bundleBadge, bundleLines, lowStockLabel, URGENT_PILL } from '../utils/dealBadges';

interface Props {
    deal: Deal;
    onClick: (id: string) => void;
    isSponsored?: boolean;
    sponsorLabel?: SponsorLabel;   // 'ad' | 'sponsor' | 'none' — controls the badge text
    /**
     * بطاقةٌ فوق الطيّة: تُحمَّل صورتُها **فوراً وبأولويّةٍ عالية**.
     *
     * 🔴 كانت **كلُّ** صورةٍ `loading="lazy"` بلا استثناء — ومنها أوّلُ بطاقةٍ
     *    يراها المستخدم. والمتصفّحُ لا يبدأ تحميلَ صورةٍ مؤجَّلةٍ حتى يكتمل
     *    التخطيط، فتأخّر أكبرُ عنصرٍ يُرسم (LCP) حتى **٤٦٧٦ م.ث** على جوّالٍ
     *    مخنوق، و**التقطه نصٌّ** لا صورة: قِيس عنصرُ LCP فكان كتلةَ نصٍّ
     *    متأخّرة لا بطاقةً. أي أن المقياسَ كان يقيس شيئاً لا يهمّ المستخدم،
     *    لأن ما يهمّه لم يُرسم بعد.
     * 🪤 وتُعطى للصفّ الأوّل وحده: تحميلٌ عاجلٌ لكلّ البطاقات يُزاحم حزمةَ
     *    جافاسكربت على نطاقٍ محدود فيُبطئ كلَّ شيء.
     */
    priority?: boolean;
}

const GENDER_EMOJI: { [key: string]: string } = {
    all: '👥',
    men: '👨',
    women: '👩',
    kids: '👶',
    other: '✨',
};

const DealCard: React.FC<Props> = ({ deal, onClick, isSponsored, sponsorLabel, priority }) => {
    const { toggleFollowMerchant, followedMerchants, language, storeProfiles, incrementDealClick, favorites, toggleFavorite } = useApp();
    const shopStatus = getShopStatus((storeProfiles[deal.storeId] as any)?.workingHours);
    // v13.24 — العدّاد المثبَّت على الصف (trigger في القاعدة) هو المصدر متى وُجد،
    // فتسقط عن كل صفحة عروض جولةُ جلب صفوف التقييمات لحساب المتوسط. المسارات
    // التي تجلب التقييمات كاملة (تفاصيل العرض) تُحسب كما كانت.
    const { average, count } = deal.ratingCount != null
        ? { average: deal.ratingAvg || 0, count: deal.ratingCount }
        : dealService.calculateRating(deal.ratings);
    const loved = getLovedBadge(deal.authReal, deal.authFake, language === 'ar');
    const loc = getLocation(deal.locationId);
    const isFollowed = followedMerchants.includes(deal.storeId);
    // v14.63 — «حفظ العرض» شيءٌ و«متابعة المتجر» شيءٌ آخر. القلب كان (ولا يزال)
    // متابعةَ التاجر، والمفضلة كانت خاصّيةً ميتة بلا زرٍّ واحد في المنصّة كلّها.
    const isSaved = favorites.includes(deal.id);

    const imageUrl = Array.isArray(deal.images) ? deal.images[0] : (deal as unknown as { image?: string }).image || '';
    const isRTL = language === 'ar';
    /**
     * 🔴 v16.98 (بلاغُ ناصر) — «في منتج شاي الجمر حاطّ ساعاتٍ محدّدة، ولكن في
     *    الصفحة الرئيسية لا يوجد علامةٌ أن العرض مغلق، فيضطرّ أن يدخل وعندما
     *    يريد الحجز يجد ساعاتِ الحجز».
     *    والأسوأُ أن البطاقة تعرض عدّاداً تنازلياً («٢٣ي ٩س») على عرضٍ لا
     *    يُحجز الآن — فالرقمُ يَعِد بما لا يُعطى.
     * 🪤 والبياناتُ كانت موجودةً أصلاً: `daily_windows` في `DEAL_SELECT` ومُسنَدٌ
     *    إلى النوع منذ شحن الميزة — والبطاقةُ وحدها لم تقرأه. بل إن تعليق
     *    `dealWindowState` يقول «تُقرأ في **البطاقة** وصفحة العرض»، ولم تكن.
     * 🪤 ودالّةٌ واحدة لا نسخةٌ ثانية: نفسُها التي تحكم زرَّ الحجز في صفحة
     *    العرض — فلا تقول البطاقةُ «مفتوح» ويقول الزرُّ «خارج وقت العرض».
     */
    const dealWin = dealWindowState(deal.dailyWindows, isRTL);
    // v16.79 — ما حلّ محلّ النسبة: شارةٌ مشتقّة، وندرةٌ صادقة، ونقاطُ المحتوى.
    const bundleTag = bundleBadge(deal, isRTL);
    const lowStock  = lowStockLabel(deal, isRTL);
    const incl      = bundleLines(deal);
    // 🪤 بعد `isRTL` لا قبله: أي قراءةٍ لمتغيّر `const` قبل تعريفه = TDZ
    // وسقوطٌ إلى ErrorBoundary عند أول رسم (فخّ موثَّق في CLAUDE.md).
    // الشريط الذهبي يحتلّ أعلى الصورة عند الإعلان (v11.27)، فيهبط الزرّان معاً.
    const actionTop = (isSponsored && sponsorLabelText(sponsorLabel, isRTL) !== '') ? 42 : 8;

    // v11.20 — Coming Soon overrides the live-countdown. We show the time
    // remaining UNTIL the deal opens instead of UNTIL it expires, with a
    // lock + dim overlay so the buyer instantly understands they can't book.
    const comingSoon = isDealComingSoon(deal);

    // v13.61 — العدّاد انتقل إلى `<DealCountdown/>`: ينبض من مؤقّت واحد مشترك
    // ولا يعيد رسم إلا نفسه. (v11.20 — العرض المجدول يُرسي عدّه على startsAt
    // لا createdAt، فـ«صالح ساعتين» تعني ساعتين من الإطلاق فعلاً.)

    const handleFollowClick = (e: React.MouseEvent) => {
        e.stopPropagation();
        toggleFollowMerchant(deal.storeId);
        import('../services/analyticsTracker')
            // 🪤 كان يُسجَّل `click_favorite` وهو في الحقيقة متابعةُ متجر —
            // فكل متابعةٍ كانت تلوّث قياسَ المفضلة. القيمتان مسموحتان في قيد
            // الجدول أصلاً، فالتصحيح سطرٌ واحد.
            .then(({ trackEvent }) => trackEvent('click_follow', deal.storeId, deal.id))
            .catch(() => { /* صامت */ });
    };

    const handleSaveClick = (e: React.MouseEvent) => {
        e.stopPropagation();
        e.preventDefault();      // جذر البطاقة رابطٌ حقيقي منذ v14.63
        toggleFavorite(deal.id);
        import('../services/analyticsTracker')
            .then(({ trackEvent }) => trackEvent('click_favorite', deal.storeId, deal.id))
            .catch(() => { /* صامت */ });
    };

    // v13.27 — عدّاد النقرات كان معرّفاً في السياق ولا يُنادى من أي مكان، فبقي
    // `deals.clicks` صفراً للأبد وأي مقياس «نقرة ← حجز» يقيس العدم. النقرة على
    // البطاقة هي الحدث الصحيح: fire-and-forget فلا تؤخّر فتح صفحة المنتج.
    const handleCardClick = () => {
        try {
            incrementDealClick(deal.id);
            // v13.29 — نفس النقرة تُغذّي التحليل القِمعي للتاجر (مشاهدة ← نقرة ← حجز)
            import('../services/analyticsTracker')
                .then(({ trackEvent }) => trackEvent('deal_click', deal.storeId, deal.id))
                .catch(() => { /* صامت */ });
        } catch { /* قياس فقط — لا يعطّل التنقّل */ }
        onClick(deal.id);
    };

    return (
        // v14.63 — جذر البطاقة كان `<div onClick>` بلا `role` ولا `tabIndex`:
        // لا يصله متصفّحٌ بلوحة مفاتيح، ولا يُعلنه قارئ الشاشة قابلاً للنقر —
        // وهي حركة التصفّح الأساسية في التطبيق كلّه. الحلّ رابطٌ حقيقي يغطّي
        // البطاقة (`.deal-card-link::after`) لا `role="button"` على الجذر:
        // دور الزرّ يُلغي إعلان الأبناء التفاعليين فيبتلع زرّ المتابعة.
        // وبالرابط تعمل أيضاً «فتح في تبويب جديد» والنقر الأوسط كأي موقع.
        <div
            className={`deal-card animate-fade-in ${isSponsored ? 'taki-sponsored' : ''}`}
            style={isSponsored ? {
                position: 'relative',
                // Premium double gold ring + warm glow. Works on both light and
                // dark themes (gradient border, not a theme-var color).
                border: '2px solid transparent',
                borderRadius: 24,
                // v12.54 — ذهبي فاخر (بدل البرتقالي) عبر متغيرات تعمل في الوضعين
                backgroundImage: 'linear-gradient(var(--card-bg), var(--card-bg)), var(--gold-grad)',
                backgroundOrigin: 'border-box',
                backgroundClip: 'padding-box, border-box',
                boxShadow: '0 6px 22px var(--gold-glow)'
            } : { position: 'relative' }}
        >
            {isSponsored && sponsorLabelText(sponsorLabel, isRTL) !== '' && (
                <div style={{
                    // v11.27 — the badge sits INSIDE the card's top edge. The old
                    // `top:-12` placed it above the card, but `.deal-card` has
                    // overflow:hidden so it was clipped (Nasser's screenshot:
                    // half-cut gold strip). Now it's a full-width gold ribbon
                    // pinned to the top of the image — impossible to clip, always
                    // sharp and readable.
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    pointerEvents: 'none',   // v14.63 — فوق رابط البطاقة، فلا يبتلع نقرته
                    background: 'var(--gold-grad)',
                    color: '#fff',
                    padding: '6px 10px',
                    fontSize: '0.82rem',
                    fontWeight: 900,
                    zIndex: 10,
                    boxShadow: '0 2px 8px var(--gold-glow)',
                    textShadow: '0 1px 2px rgba(0,0,0,0.4)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    letterSpacing: '0.5px',
                    whiteSpace: 'nowrap',
                    borderTopLeftRadius: 21,
                    borderTopRightRadius: 21
                }}>
                    <span style={{ fontSize: '0.9rem' }}>⭐</span>
                    {sponsorLabelText(sponsorLabel, isRTL)}
                </div>
            )}
            {/* v13.61 — خلفية محايدة تحت الصورة: الصورة الكسولة (lazy) تصل بعد
                لحظة عند أول ظهور للبطاقة، وبلا هذه الخلفية يظهر مكانها سوادُ
                جسم البطاقة فيُقرأ كوميض. الآن المكان محجوز بلون هادئ والصورة
                تحلّ محلّه بهدوء — كما تفعل التطبيقات الكبيرة. */}
            <div className="deal-card-media" style={{ position: 'relative', overflow: 'hidden', background: 'var(--gray-100)', borderTopLeftRadius: isSponsored ? 22 : 24, borderTopRightRadius: isSponsored ? 22 : 24 }}>
                <img
                    /* v13.32 — البطاقة تعرض النسخة المصغّرة (٦٠٠ بكسل ~٥٠ كيلوبايت
                       بدل ~٢٠٠): البطاقة تُرسم بعرض ~١٨٠ نقطة فأدق شاشة لا تُظهر
                       أكثر. الصور المرفوعة قبل v13.32 بلا مصغّرة، فـonError يرتدّ
                       للأصل ثم للصورة البديلة. */
                    src={thumbUrl(imageUrl)}
                    srcSet={thumbSrcSet(imageUrl) || undefined}
                    sizes={thumbSrcSet(imageUrl) ? CARD_SIZES : undefined}
                    loading={priority ? 'eager' : 'lazy'}
                    /* 🪤 و`fetchpriority` **بحروفٍ صغيرة**: React 18.2 لا تعرف
                       `fetchPriority` فتُسقطها بتحذير، أمّا الصيغةُ الصغيرة
                       فتُمرَّر إلى DOM كما هي. وأُثبت وصولُها إلى الحزمة. */
                    {...(priority ? { fetchpriority: 'high' } : {})}
                    decoding="async"
                    width={400}
                    height={400}
                    alt={deal.itemName}
                    /* Square 1:1 — Noon-style density. Shortest aspect that still
                       reads as a photo, keeps cards scannable on phone & desktop. */
                    style={{
                        width: '100%', aspectRatio: '1 / 1', height: 'auto', objectFit: 'cover', display: 'block', transition: 'transform 0.3s ease',
                        // v11.20 — Coming Soon dims the image the same way expired
                        // deals do (40% black overlay + 60% brightness). Reads
                        // instantly as "not bookable" without removing the photo.
                        filter: comingSoon ? 'brightness(0.6) saturate(0.85)' : undefined
                    }}
                    onError={imgFallback(imageUrl)}
                />
                {/* v11.20 — Coming Soon lock overlay. Sits above the image, below
                    the follow / discount / countdown chips so those remain
                    readable. Lock icon + Arabic/English "قريباً" label. */}
                {comingSoon && (
                    <div style={{
                        position: 'absolute', inset: 0,
                        background: 'linear-gradient(135deg, rgba(15,23,42,0.45) 0%, rgba(15,23,42,0.15) 50%, rgba(15,23,42,0.55) 100%)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        pointerEvents: 'none'
                    }}>
                        <div style={{
                            background: 'rgba(15,23,42,0.88)',
                            color: 'white',
                            padding: '10px 16px',
                            borderRadius: 14,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            fontSize: '0.78rem',
                            fontWeight: 900,
                            boxShadow: '0 6px 18px rgba(0,0,0,0.4)',
                            border: '1.5px solid rgba(255,255,255,0.18)'
                        }}>
                            <span style={{ fontSize: '1.15rem', lineHeight: 1 }}>🔒</span>
                            <span>{isRTL ? 'قريباً' : 'Coming soon'}</span>
                        </div>
                    </div>
                )}
                <button
                    onClick={handleFollowClick}
                    aria-label={isFollowed ? (isRTL ? 'إلغاء المتابعة' : 'Unfollow') : (isRTL ? 'متابعة' : 'Follow')}
                    style={{
                        position: 'absolute',
                        // When the gold sponsor ribbon is shown it occupies the
                        // top strip — drop the heart below it so neither is
                        // covered (v11.27).
                        top: actionTop,
                        [isRTL ? 'left' : 'right']: 8,
                        zIndex: 11,
                        background: 'rgba(255, 255, 255, 0.98)',
                        border: 'none',
                        /* 36×36 visible — keeps the deal card visually clean — but the global
                           `min-height: 44px` rule from styles.css gives it a real 44px hit area. */
                        width: 36,
                        height: 36,
                        minWidth: 0,
                        minHeight: 0,
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: '0 2px 10px rgba(0,0,0,0.12)',
                        color: isFollowed ? '#ef4444' : '#94a3b8',
                        fontSize: '0.95rem',
                        transition: 'all 0.2s ease'
                    }}
                >
                    {isFollowed ? '❤️' : '🤍'}
                </button>
                {/* حفظ العرض في «المفضلة» — إشارةٌ مرجعية لا قلب، فلا يلتبس بالمتابعة. */}
                <button
                    onClick={handleSaveClick}
                    aria-label={isSaved
                        ? (isRTL ? 'إزالة من المفضلة' : 'Remove from favorites')
                        : (isRTL ? 'حفظ في المفضلة' : 'Save to favorites')}
                    aria-pressed={isSaved}
                    style={{
                        position: 'absolute',
                        top: actionTop + 44,               // تحت زرّ المتابعة مباشرة
                        [isRTL ? 'left' : 'right']: 8,
                        zIndex: 11,                        // فوق رابط البطاقة (z-index:3)
                        background: isSaved ? 'var(--primary)' : 'rgba(255, 255, 255, 0.98)',
                        // 🪤 لا `var(--text-primary)`: في الوضع الليلي قيمتها
                        // **أبيض**، فتصير الإشارة بيضاء على دائرة بيضاء —
                        // مختفية تماماً (بلاغ ناصر). لونٌ ثابت داكن يعمل في
                        // الوضعين لأن الدائرة نفسها بيضاء في الوضعين.
                        color: isSaved ? '#fff' : '#334155',
                        border: 'none',
                        /* 🪤 `minWidth/minHeight: 0` إلزاميان: قاعدة عامة في
                           `styles.css` تفرض ٤٤×٤٤ على كل `button`، فبدونهما
                           يخرج هذا الزرّ ٤٤ بينما زرّ المتابعة فوقه ٣٦ —
                           دائرتان غير متساويتين على كل بطاقة. */
                        width: 36, height: 36, minWidth: 0, minHeight: 0, borderRadius: '50%',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,0.18)',
                        transition: 'all 0.2s ease',
                    }}
                >
                    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"
                        fill={isSaved ? 'currentColor' : 'none'} stroke="currentColor"
                        strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                    </svg>
                </button>
                {/* 'star' sponsor label: a small ⭐ at the gold frame's leading-top
                    corner (NOT a full ribbon) — sits opposite the heart. v11.34 */}
                {isSponsored && sponsorLabel === 'star' && (
                    <div
                        aria-hidden="true"
                        style={{
                            position: 'absolute',
                            top: 8,
                            [isRTL ? 'right' : 'left']: 8,
                            zIndex: 11,
                            pointerEvents: 'none',   // v14.63 — فوق رابط البطاقة، فلا يبتلع نقرته
                            width: 30, height: 30, borderRadius: '50%',
                            background: 'var(--gold-grad)',
                            border: '1.5px solid rgba(255,255,255,0.85)',
                            boxShadow: '0 2px 8px var(--gold-glow)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: '0.9rem',
                        }}
                    >⭐</div>
                )}
                {/* v16.79 — شارةُ الباقة بدل النسبة: تُشتقّ من عدد نقاط المحتوى
                    ولا يدّعيها التاجر، فتغيب عن المنتج المفرد بدل أن تكذب عليه. */}
                {bundleTag && (
                    <div style={{
                        position: 'absolute',
                        bottom: 10,
                        [isRTL ? 'right' : 'left']: 10,
                        background: 'linear-gradient(135deg, #0f766e, #0d9488)',
                        color: 'white',
                        padding: '4px 10px',
                        borderRadius: 8,
                        fontSize: '0.75rem',
                        fontWeight: 900,
                        boxShadow: '0 2px 8px rgba(13,148,136,0.35)'
                    }}>
                        🧺 {bundleTag}
                    </div>
                )}
                {/* Live countdown — pulses red in the final hour so urgency reads
                    at a glance. v11.20: for Coming Soon deals the countdown
                    counts DOWN to the launch (startsAt) and goes solid red
                    in the last 4 hours so the buyer knows it's about to open. */}
                <DealCountdown deal={deal} isRTL={isRTL} comingSoon={comingSoon} />
                {/* v16.98 — «مغلق الآن» يُغطّي الصورة كلَّها عمداً: شارةٌ صغيرةٌ
                    في زاويةٍ تضيع بين القلب والمرجعيّة والعدّاد والباقة.
                    و`pointerEvents: none` فلا تبتلع نقرةَ البطاقة. */}
                {dealWin.gated && !dealWin.open && (
                    <div aria-hidden style={{
                        position: 'absolute', inset: 0, zIndex: 12, pointerEvents: 'none',
                        background: 'rgba(15,23,42,0.58)',
                        display: 'flex', flexDirection: 'column',
                        alignItems: 'center', justifyContent: 'center',
                        gap: 5, padding: 8, textAlign: 'center',
                    }}>
                        <span style={{
                            background: '#b91c1c', color: '#fff', padding: '4px 13px',
                            borderRadius: 999, fontSize: '0.78rem', fontWeight: 900,
                            whiteSpace: 'nowrap', boxShadow: '0 4px 14px rgba(0,0,0,.35)',
                        }}>{isRTL ? '🔒 مغلق الآن' : '🔒 Closed now'}</span>
                        {dealWin.label && (
                            <span style={{
                                color: '#fff', fontSize: '0.66rem', fontWeight: 800,
                                lineHeight: 1.45, opacity: 0.95,
                            }}>{dealWin.label}</span>
                        )}
                    </div>
                )}
                {loc && (
                    <div style={{
                        position: 'absolute',
                        // Drop below the gold ribbon when sponsored (v11.27), or
                        // below the corner star badge when the label is 'star' (v11.34).
                        top: (isSponsored && sponsorLabelText(sponsorLabel, isRTL) !== '') ? 42
                            : (isSponsored && sponsorLabel === 'star') ? 44
                            : 10,
                        [isRTL ? 'right' : 'left']: 10,
                        background: 'rgba(0,0,0,0.45)',
                        color: 'white',
                        padding: '2px 8px',
                        borderRadius: 8,
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        maxWidth: 100,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap' as const
                    }}>
                        📍 {geoName(loc, language)}
                    </div>
                )}
            </div>

            <div style={{ padding: '12px 14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-primary)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{deal.shopName}</span>
                    {shopStatus.configured && (
                        <span style={{
                            marginInlineStart: 'auto', flexShrink: 0,
                            background: shopStatus.open ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)',
                            color: shopStatus.open ? '#10b981' : '#ef4444',
                            fontSize: '0.75rem', fontWeight: 900, padding: '2px 7px', borderRadius: 999, whiteSpace: 'nowrap'
                        }}>{shopStatus.open ? (isRTL ? '🟢 مفتوح' : '🟢 Open') : (isRTL ? '🔴 مغلق' : '🔴 Closed')}</span>
                    )}
                </div>
                <div style={{ fontSize: '1.05rem', fontWeight: 900, color: 'var(--text-primary)', marginBottom: 8, display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical' as any, overflow: 'hidden' }}>
                    <a
                        href={`/deal/${deal.id}`}
                        className="deal-card-link"
                        aria-label={`${deal.itemName} — ${deal.shopName}`}
                        onClick={(e) => {
                            // فتحٌ في تبويب جديد (Cmd/Ctrl/Shift أو زرّ أوسط) يبقى كما هو
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                            e.preventDefault();
                            handleCardClick();
                        }}
                    >{deal.itemName}</a>
                </div>

                {/* v12.61 — عرض له نسخ بأسعار مختلفة: «يبدأ من أقل سعر» + شارة
                    صغيرة توصل للمشتري أن فيه عدة خيارات — بدون أي ازدحام. */}
                {(() => {
                    const vs = deal.variants || [];
                    const fromPrice = vs.length ? Math.min(...vs.map(v => v.price)) : deal.discountedPrice;
                    return (
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '1.2rem', fontWeight: 950, color: 'var(--danger)' }}>
                                {vs.length ? (isRTL ? `يبدأ من ${fromPrice} ر.س` : `From ${fromPrice} SAR`) : `${deal.discountedPrice} ر.س`}
                            </span>
                            {/* v16.87 — الندرةُ أحمرُ بارزٌ لا كهرمانيّ باهت (أمرُ ناصر).
                                و`lowStockLabel` لا تُرجع شيئاً فوق العشرة أصلاً، فهذا
                                هو «أقلّ من ١٠» بعينه — بلا عتبةٍ ثانيةٍ تنحرف. */}
                            {lowStock && (
                                <span style={{ ...URGENT_PILL, fontSize: '0.78rem', padding: '3px 9px' }}>
                                    🔥 {lowStock}
                                </span>
                            )}
                            {vs.length > 0 && (
                                <span style={{
                                    fontSize: '0.75rem', fontWeight: 900, color: 'var(--primary)',
                                    background: 'var(--primary-light)', borderRadius: 999, padding: '3px 8px',
                                }}>
                                    🧬 {isRTL ? `${vs.length} خيارات` : `${vs.length} versions`}
                                </span>
                            )}
                            {/* v12.91 — عرض متوفر في عدة مواقع */}
                            {deal.locations && deal.locations.length > 1 && (
                                <span style={{
                                    fontSize: '0.75rem', fontWeight: 900, color: 'var(--secondary)',
                                    background: 'var(--secondary-light)', borderRadius: 999, padding: '3px 8px',
                                }}>
                                    📍 {isRTL ? `${deal.locations.length} مواقع` : `${deal.locations.length} locations`}
                                </span>
                            )}
                        </div>
                    );
                })()}

                {/* v16.79 — «ماذا يشمل العرض»: هذا ما يصنع الإحساس بالقيمة بعد
                    سقوط النسبة. والمشتري هو من يقارن الباقةَ بما كان سيدفعه
                    منفرداً — ونحن لا نذكر تلك المقارنة أبداً.
                    🪤 التاجرُ يكتب ما شاء، والبطاقةُ تعرض ما تسعه المساحةُ وحده
                       (سطران) وصفحةُ العرض تعرضها كلَّها. وقصُّ النصّ بـ
                       `-webkit-line-clamp` لا بعددٍ ثابت: «قهوتان مختصّتان»
                       أطولُ من «عصير»، فالقصُّ بالعدد يُفرغ سطراً أو يقصّ كلمة. */}
                {incl.length > 0 && (
                    <div style={{
                        marginTop: 6, fontSize: '0.78rem', fontWeight: 700,
                        color: 'var(--text-secondary)', lineHeight: 1.6,
                        display: '-webkit-box', WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical' as const, overflow: 'hidden',
                    }}>
                        {incl.join(' · ')}
                    </div>
                )}

                {/* v16.93 — «💚 مفضّل المشترين» على **المنتج**: التاجرُ قد يُنزل
                    عرضين أحدهما جيّدٌ والآخر سيّئ (أمرُ ناصر)، فالحكمُ على العرض.
                    🔴 بلا نسبةٍ وبلا عدّاد: أيُّ رقمٍ هنا يُلمّح بأن الباقي رفض.
                    ومن لم يبلغ العتبة **لا يظهر عليه شيء** — لا شارةَ سلبيّة.
                    وبجانبها سندٌ ملموسٌ لا حُكم: «حُجز N مرّة». */}
                {(loved.show || (deal.bookingsCount || 0) > 0) && (
                    <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        {loved.show && (
                            <span style={{
                                display: 'inline-flex', alignItems: 'center',
                                background: loved.bg, color: loved.color,
                                padding: '3px 9px', borderRadius: 999, fontSize: '0.75rem', fontWeight: 900,
                                whiteSpace: 'nowrap',
                            }}>{loved.label}</span>
                        )}
                        {(deal.bookingsCount || 0) > 0 && (
                            <span style={{
                                display: 'inline-flex', alignItems: 'center',
                                background: 'var(--surface-2, rgba(148,163,184,0.16))', color: 'var(--text-secondary)',
                                padding: '3px 9px', borderRadius: 999, fontSize: '0.72rem', fontWeight: 800,
                                whiteSpace: 'nowrap',
                            }}>{isRTL
                                ? `🔥 حُجز ${arCount(deal.bookingsCount || 0, TIMES)}`
                                : `🔥 Booked ${enCount(deal.bookingsCount || 0, 'time', 'times')}`}</span>
                        )}
                    </div>
                )}

                <div style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 800 }}>
                        {(() => {
                            if (deal.quantity === 'unlimited') return isRTL ? 'الكمية: لامحدودة' : 'Qty: Unlim';
                            if (typeof deal.quantity === 'number' && deal.quantity > 0) {
                                return isRTL ? `الكمية: ${deal.quantity}` : `Qty: ${deal.quantity}`;
                            }
                            const hasCap = typeof deal.initialQuantity === 'number' && deal.initialQuantity > 0;
                            // No stock cap means the seller is running a time-based offer.
                            if (!hasCap) return isRTL ? '⏱ عرض زمني' : '⏱ Time-limited';
                            return isRTL ? 'نفذت' : 'Sold Out';
                        })()}
                    </div>
                    <div style={{ background: 'var(--secondary-light)', color: '#92400e', padding: '4px 10px', borderRadius: 8, fontSize: '0.8rem', fontWeight: 900 }}>
                        ★ {average > 0 ? average : (isRTL ? 'جديد' : 'New')}
                    </div>
                </div>
            </div>
        </div>
    );
};

// v13.61 — المقارن يتجاهل `onClick` عمداً: كل الصفحات تمرّره كدالة سهمية
// مكتوبة داخل JSX، فهويّتها تتغيّر في كل رسم للصفحة الأم وتُبطل `React.memo`
// تماماً (أي: كل بطاقات الشبكة تُعاد كلما تحرّك أي شيء في الصفحة — نبضة
// الانتهاء كل ١٥ ثانية، وصول البنرات، الموقع المباشر…). الدالة لا تفعل سوى
// `history.push('/deal/'+id)` بمُعرّف يصلها كوسيط، فلا حالة تتقادم فيها.
const sameCard = (a: Props, b: Props): boolean =>
    a.deal === b.deal &&
    a.isSponsored === b.isSponsored &&
    a.sponsorLabel === b.sponsorLabel;

export default React.memo(DealCard, sameCard);
