import React, { useState, useRef } from 'react';
import { hasStoredSession } from '../services/supabaseClient';
import { goRegister } from '../utils/returnTo';
import SearchInput from './SearchInput';
import { useHistory, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import Sidebar from './Sidebar';
import { geoName, getRegion, getCity, getLocation } from '../data/mock';
import { useHeaderHeightRef } from '../hooks/useHeaderHeightRef';
import { useBandSurface, useMergedRef } from '../utils/statusBand';

interface NavbarProps {
    searchQuery?: string;
    onSearchChange?: (q: string) => void;
}

const Navbar: React.FC<NavbarProps> = ({ searchQuery, onSearchChange }) => {
    const history = useHistory();
    const location = useLocation();
    const { language, user, topLocation, geoVersion, isAuthReady } = useApp();
    // الجوابُ يُقرأ مرّةً واحدةً عند أوّل رسم: `localStorage` لا يتغيّر تحتنا
    // أثناء استعادة الجلسة، وقراءتُه في كلّ رسمٍ عملٌ بلا فائدة.
    const storedSession = useRef<boolean | null>(null);
    if (storedSession.current === null) storedSession.current = hasStoredSession();
    const resumingSession = !isAuthReady && storedSession.current;
    const [sidebarOpen, setSidebarOpen] = useState(false);
    // v17.30 — ارتفاعُ الرأس لما يلصق تحته (شريطُ التصنيفات في الرئيسيّة)،
    // ولوحُ شريط الحالة يرسم طلاءَه (`utils/statusBand.ts`).
    const barRef = useMergedRef(useHeaderHeightRef(), useBandSurface());

    const isRTL = language === 'ar';

    const showLocation = topLocation.city || topLocation.region;
    /**
     * 🔴 كانت تُعرض **المعرّفاتُ الخام**: اختيارُ «منطقة الرياض» يكتب في
     *    الترويسة `riyadh` بالإنجليزية الصغيرة — في صفحةٍ عربيّةٍ بالكامل.
     *    والسببُ أن `topLocation` يحمل المعرّف لا الاسم، وكان يُطبع كما هو.
     * 🪤 ويُستعمل المحوِّلُ القائم (`geoName` + `getRegion/getCity/getLocation`)
     *    لا نسخةٌ ثانية: قائمةُ المولات تُحمَّل من القاعدة وتُبدَّل في مكانها،
     *    فجدولُ أسماءٍ خاصٌّ بالترويسة كان سينحرف عنها بصمت.
     * 🪤 و`geoVersion` مقروءٌ عمداً: المولاتُ تصل بعد الإقلاع، وبلا قراءته
     *    تبقى الترويسةُ على الاسم المُجمَّع حتى أوّل إعادة تصيير لسببٍ آخر.
     */
    void geoVersion;
    const locationLabel = topLocation.mall
        ? (geoName(getLocation(topLocation.mall), language) || topLocation.mall)
        : topLocation.city
            ? (geoName(getCity(topLocation.city), language) || topLocation.city)
            : topLocation.region
                ? (geoName(getRegion(topLocation.region), language) || topLocation.region)
                : (isRTL ? 'كل المناطق' : 'All Regions');

    return (
        <>
            <div className="premium-bar" ref={barRef}>
                {/* Top Row */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                        <button aria-label={isRTL ? 'فتح القائمة' : 'Open menu'} onClick={() => setSidebarOpen(true)}
                            style={{ background: 'rgba(80, 80, 95, 0.2)', border: 'none', fontSize: '1.3rem', width: 44, height: 44, minWidth: 44, minHeight: 44, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>☰</button>
                        {/* ── هُويّةُ تاكي: شارةٌ + اسم (v15.26) ────────────────────────
                            🔴 وأوّلُ صياغةٍ شحنتُها كانت **قصاصةً عائمة**: الرسمةُ وحدها
                               عند ٤٠ بكسل. والقياسُ بالنظر أدانها — نقوشُ السدو تصير
                               نقاطاً فلا يُعرف ما هي، وبلا إطارٍ تبدو مُلصقاً سقط على
                               الشريط. ورأيُ ناصر كان «غير احترافي أبداً»، وهو محقّ.
                            🪤 والعلاجُ هو نمطُ التطبيقات المعروف: **علامةٌ في شارة + اسم**.
                               الشارةُ تمنح الرسمةَ إطاراً فتُقرأ شكلاً ولوناً لا تفصيلاً،
                               والاسمُ يُعيد الهويّة — فترويسةٌ بلا اسمٍ زينةٌ لا علامة.
                            🪤 وألوانُ الشارة **أبيضُ شفّاف** لا لونٌ ثابت: شريطُ الترويسة
                               أخضرُ في الوضع الفاتح وأردوازيٌّ في الداكن وبنفسجيٌّ في
                               المواسم (`--header-gradient` بثلاث قيم)، ولونٌ ثابتٌ كان
                               سيُصادم أحدَها. */}
                        <div style={{
                            width: 46, height: 46, flex: 'none', borderRadius: 15,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            background: 'linear-gradient(160deg, rgba(255,255,255,.16), rgba(255,255,255,.04))',
                            border: '1px solid rgba(255,255,255,.18)',
                            boxShadow: '0 6px 16px rgba(0,0,0,.30), inset 0 1px 0 rgba(255,255,255,.20)',
                        }}>
                            {/* 🔴 v15.59 — كانت `/logo-mark.png`: **١٠٠ ك.ب بعرض ٢٥٦ بكسلاً
                                تُعرض بـ٣٦ CSS px**، في ترويسة **كلّ صفحة**. وقِيس على
                                الموقع الحيّ أنها استغرقت ١٤١٦ م.ث على شبكة ٤G وكانت
                                أثقلَ موردٍ بعد حزمة الجافاسكربت. والبديلُ ١٢٨ بكسلاً
                                بصيغة WebP = **٧ ك.ب** — تكفي شاشةَ ٣× (٣٦×٣ = ١٠٨)
                                بهامش، وتوفّر ٩٣ ك.ب لكلّ زائرٍ في كلّ زيارة.
                                🪤 و`onError` يرتدّ إلى PNG **مرّةً واحدة** (علامةٌ على
                                   العنصر) فلا تدور حلقةٌ لو عجز متصفّحٌ قديم عن WebP. */}
                            <img src="/logo-mark-sm.webp" alt="TAKI" width={36} height={34}
                                onError={e => { const i = e.currentTarget; if (!i.dataset.fb) { i.dataset.fb = '1'; i.src = '/logo-mark-sm.png'; } }}
                                style={{ width: 36, height: 34, objectFit: 'contain', display: 'block' }} />
                        </div>
                        <div>
                            {/* 🪤 والاسمُ بلغة الواجهة (طلبُ ناصر ٢٦ أكتوبر): «تاكي» عربياً
                                و«TAKI» إنجليزياً. 🔴 و`letterSpacing` **يُصفَّر** في
                                العربية: الخطُّ العربيّ موصول، وتباعدُ الحروف يفكّ
                                وصلَها فتصير «ت ا ك ي» — وهو كسرٌ للنصّ لا تنسيقٌ له.
                                وحجمُ الخطّ أكبرُ قليلاً لأن المحارف العربية أقصر. */}
                            <div className="navbar-logo" style={{
                                fontSize: isRTL ? '1.42rem' : '1.3rem', fontWeight: 900,
                                letterSpacing: isRTL ? 'normal' : '2.5px', lineHeight: 1.15,
                                background: 'linear-gradient(135deg, #ffffff 0%, #cbd5e1 100%)',
                                WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
                            }}>{isRTL ? 'تاكي' : 'TAKI'}</div>
                            <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.78)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, marginTop: 3 }}>
                                📍 {locationLabel}
                            </div>
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        {/* 🔴 ثلاثُ حالاتٍ لا اثنتان (v15.82 — بلاغُ ناصر):
                            «غيرُ مسجّل» و«لا نعرف بعد» ليستا شيئاً واحداً. وكان
                            الشرطُ `!user` وحده، فأوّلُ رسمٍ — قبل حسم الجلسة —
                            يُعلن «تسجيل» لمستخدمٍ **مسجَّل**، ثمّ يتراجع بعد
                            ثوانٍ. والحالةُ الوسطى تُرسم بشكل الصورة نفسِه فلا
                            يقفز شيءٌ عند الحسم. */}
                        {!user && resumingSession ? (
                            <div aria-hidden="true" className="animate-pulse"
                                style={{ width: 44, height: 44, borderRadius: 14, background: 'rgba(80, 80, 95, 0.2)', border: '2px solid rgba(80, 80, 95, 0.3)' }} />
                        ) : !user ? (
                            <button onClick={() => goRegister(history)}
                                style={{ padding: '8px 18px', borderRadius: 12, background: 'var(--card-bg)', color: 'var(--primary)', fontWeight: 800, fontSize: '0.85rem', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
                                {isRTL ? 'تسجيل' : 'Login'}
                            </button>
                        ) : (
                            <button aria-label={isRTL ? 'الملف الشخصي' : 'Profile'} onClick={() => history.push('/profile')}
                                style={{ width: 44, height: 44, minWidth: 44, minHeight: 44, borderRadius: 14, background: 'rgba(80, 80, 95, 0.2)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem', border: '2px solid rgba(80, 80, 95, 0.3)' }}>
                                👤
                            </button>
                        )}
                    </div>
                </div>

                {/* Search */}
                {onSearchChange && (
                    <div className="search-box" style={{ background: 'rgba(80, 80, 90, 0.2)', backdropFilter: 'blur(12px)', border: '1px solid rgba(100, 100, 100, 0.15)', borderRadius: 16, display: 'flex', alignItems: 'center', height: 48 }}>
                        {/* v13.34 — حقل بحالة محلية: الحرف يظهر فوراً، والصفحة
                            تُبلَّغ بعد سكوت قصير — يُنهي «تعليق الكتابة» (بلاغ ناصر) */}
                        <SearchInput
                            className="search-input"
                            placeholder={isRTL ? 'ابحث عن منتج أو محل...' : 'Search for product or store...'}
                            value={searchQuery || ''}
                            onChange={onSearchChange}
                            style={{
                                direction: isRTL ? 'rtl' : 'ltr',
                                color: 'white',
                                flex: 1,
                                fontWeight: 600,
                                border: 'none',
                                background: 'transparent',
                                padding: '0 16px',
                                outline: 'none',
                                /* 16px+ stops iOS Safari from auto-zooming on focus. */
                                fontSize: '16px',
                                minWidth: 0
                            }}
                            inputMode="search"
                            autoComplete="off"
                            autoCorrect="off"
                            autoCapitalize="off"
                            spellCheck={false}
                        />
                        <div style={{ 
                            display: 'flex', 
                            alignItems: 'center', 
                            gap: 10, 
                            padding: isRTL ? '0 12px 0 16px' : '0 16px 0 12px', 
                            borderLeft: isRTL ? 'none' : '1px solid rgba(80, 80, 90, 0.3)',
                            borderRight: isRTL ? '1px solid rgba(80, 80, 90, 0.3)' : 'none',
                            color: 'white',
                            fontWeight: 800,
                            whiteSpace: 'nowrap',
                            fontSize: '0.85rem'
                        }}>
                            <span>🔍</span>
                            <span>{isRTL ? 'بحث' : 'Search'}</span>
                        </div>
                    </div>
                )}
            </div>

            <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        </>
    );
};

export default React.memo(Navbar);
