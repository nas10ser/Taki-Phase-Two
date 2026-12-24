import React, { useState, useMemo, useEffect, useRef } from 'react';
import { goRegister } from '../utils/returnTo';
import { useHistory, useLocation } from 'react-router-dom';
import BottomNav from '../components/BottomNav';
import { PushToggleRow } from '../components/PushOptIn';
import AnalyticsToggleRow from '../components/AnalyticsToggleRow';
import PromoPushToggleRow from '../components/PromoPushToggleRow';
import { useApp } from '../context/AppContext';
import ListSearchRow from '../components/ListSearchRow';
import useListSearch from '../hooks/useListSearch';
import { REGIONS, CITIES, LOCATIONS, Category, CATEGORIES , geoName } from '../data/mock';
import { SmartAlertRule } from '../services/authService';
import { normalizeArabicNumerals, getCurrentPositionSafe, geoErrorMessage } from '../utils/helpers';
import AccountSettingsCard from '../components/AccountSettingsCard';
import BuyerAddressCard from '../components/BuyerAddressCard';
import TelegramLinkButton from '../components/TelegramLinkButton';
import WhatsAppLinkButton from '../components/WhatsAppLinkButton';
import { isTelegramMiniApp, linkTelegramToCurrentUser } from '../services/telegramMiniApp';
import { supabase } from '../services/supabaseClient';
import { useBandSurface } from '../utils/statusBand';
import { contactEdit, contactInput } from '../repositories/profileWrite';
import { CONTACT_ERASE_CONFIRM, CONTACT_INVALID_TEXT, isSyntheticAuthEmail } from '../utils/accountEdit';
import { useStoredField } from '../hooks/useStoredField';

type ProfileTab = 'notifications' | 'followed' | 'settings';

/**
 * v14.08 (بلاغ ناصر ٣) — «عند النقر على تغيير العنوان في خدمة التوصيل يوديني
 * إلى تنبيهات ذكية وليس إلى الإعدادات».
 *
 * السبب أن التبويب كان يُقرأ من `sessionStorage` وحده، فأي رابط عميق
 * (`/profile?tab=settings`) يُفتح على آخر تبويب زاره المستخدم لا على المطلوب.
 * هذه الدالة تقرأ الوسم من العنوان، و`null` تعني «لا وسم» فيبقى المحفوظ.
 * ⚠️ ترتيبها خارج المكوّن مقصود: استدعاؤها من مُهيّئ `useState` لمتغيّر معرّف
 * بعده داخل المكوّن يقع في TDZ ويُسقط أول رسم.
 */
const readTabFromSearch = (search: string): ProfileTab | null => {
    try {
        const v = new URLSearchParams(search || '').get('tab');
        return v === 'settings' || v === 'followed' || v === 'notifications' ? v : null;
    } catch { return null; }
};

/** الوصول المباشر لبطاقة العنوان: `?focus=address` أو `#delivery-address`. */
const wantsAddressFocus = (search: string, hash: string): boolean => {
    try {
        return new URLSearchParams(search || '').get('focus') === 'address'
            || (hash || '').replace(/^#/, '') === 'delivery-address';
    } catch { return false; }
};

const Profile: React.FC = () => {
    const history = useHistory();
    const bandRef = useBandSurface();   // v17.30 — لوحُ شريط الحالة يرسم طلاءَ الرأس
    // ⚠️ من `useLocation` لا من `window.location`: التنقّل داخل التطبيق
    // (`history.push`) لا يُعيد تحميل الصفحة، فقراءة `window.location` في تأثير
    // لا تُعيد التشغيل ويبقى المستخدم على التبويب الخاطئ.
    const location = useLocation();
    const {
        user, followedMerchants, deals, language, setLanguage, logout, deleteAccount,
        smartAlerts, addSmartAlert, removeSmartAlert,
        notifications, markNotifRead, bookings,
        storeProfiles, updateProfile, customAlert, customConfirm,
        isAuthReady, effectiveUserType, platformSettings, liveLocation
    } = useApp();

    // Honour admin "view-as" impersonation. When an admin previews as
    // buyer, every display branch below must read effectiveUserType so the
    // page renders the buyer's UI (no shop banner, "Buyer" badge, buyer
    // stats, no seller-only contact section). The real user.userType
    // stays 'admin' — only the rendered surface flips.
    // v13.90 — لا تلميح لدور الأدمن في أي نصّ يراه المستخدمون. حساب ناصر
    // أدمن ويملك متجراً، وكان يظهر له «مدير النظام 👑» على صفحته الشخصية —
    // وهو كشفٌ لسطح إداري بلا فائدة لأحد. الأدمن يُعرض الآن كبائع إن كان
    // يملك متجراً، وكمشترٍ إن لم يكن — تماماً كأي حساب.
    // (الصلاحيات لا تتأثر إطلاقاً: هذا عرضٌ فقط، والتحقّق يتم في القاعدة.)
    const displayUserType = effectiveUserType === 'admin'
        ? (user?.shop ? 'seller' : 'buyer')
        : effectiveUserType;

    // Auto-link Telegram when opened inside the Mini App via the bot's
    // "ربط حسابي" button (which targets /profile?tglink=1). If the user is
    // signed in we link THIS account directly (admin/seller/buyer). If they
    // aren't, we DON'T silently create a duplicate — we let them sign in first
    // (then tap the button) or explicitly create a new Telegram account. This
    // replaces the broken in-app-browser token flow that dead-ended on
    // "تعذّر إنشاء رابط الربط".
    const tgLinkRan = useRef(false);
    useEffect(() => {
        if (!isAuthReady || tgLinkRan.current) return;
        const params = new URLSearchParams(window.location.search);
        if (params.get('tglink') !== '1' || !isTelegramMiniApp()) return;
        tgLinkRan.current = true;
        const isAr = language === 'ar';
        (async () => {
            // Decide by the LIVE Supabase session, NOT the cached `user` (which
            // can be a stale localStorage value with no valid session behind it —
            // that mismatch was making the link call fail as "not authenticated").
            const { data: sess } = await supabase.auth.getSession();
            if (sess?.session) {
                const r = await linkTelegramToCurrentUser();
                try { sessionStorage.removeItem('taki_tglink'); } catch { /* ignore */ }
                await customAlert(r === 'linked'
                    ? (isAr ? '✅ تم ربط حسابك بتيليجرام بنجاح.' : '✅ Your account is now linked to Telegram.')
                    : (isAr ? '⚠️ تعذّر الربط، حاول مرة أخرى بعد قليل.' : '⚠️ Could not link, please try again shortly.'));
                try { window.history.replaceState({}, '', '/profile'); } catch { /* ignore */ }
            } else {
                // No live session → sign in / register first (merchant or shopper);
                // the auth redirector returns here afterwards to finish linking.
                await customAlert(isAr
                    ? 'سجّل دخولك أو أنشئ حسابك (تاجر أو متسوّق) لإتمام الربط بتيليجرام.'
                    : 'Sign in or create your account (merchant or shopper) to finish linking with Telegram.');
                history.push('/register?tglink=1');
            }
        })();
    }, [isAuthReady]);

    const myNotifications = useMemo(
        () => notifications.filter(n => n.userId === user?.id).slice().sort((a, b) => b.createdAt - a.createdAt),
        [notifications, user?.id]
    );

    // Seller stats: completed bookings on their deals
    const sellerStats = useMemo(() => {
        if (user?.userType !== 'seller') return { soldQty: 0, completedCount: 0 };
        const completed = bookings.filter(b =>
            b.status === 'completed' &&
            (b.deal?.storeId === user.id || (b.deal as any)?.store_id === user.id)
        );
        const soldQty = completed.reduce((s, b) => s + (b.bookedQuantity || 1), 0);
        return { soldQty, completedCount: completed.length };
    }, [bookings, user]);

    // Buyer stats: total savings and completed booking count
    const buyerStats = useMemo(() => {
        if (!user || user.userType === 'seller') return { savings: 0, completedCount: 0 };
        const completed = bookings.filter(b =>
            b.status === 'completed' && b.userId === user.id
        );
        const savings = completed.reduce((s, b) => {
            const orig = Number(b.deal?.originalPrice || 0);
            const disc = Number(b.deal?.discountedPrice || 0);
            return s + (orig - disc) * (b.bookedQuantity || 1);
        }, 0);
        return { savings: Math.round(savings), completedCount: completed.length };
    }, [bookings, user]);
    const unreadCount = useMemo(
        () => myNotifications.filter(n => !n.isRead).length,
        [myNotifications]
    );

    // Persist the active tab in sessionStorage so that navigating away
    // (e.g. opening a legal page from "Settings") and coming back via the
    // browser/native back button returns to the same tab the user left.
    // v14.08 — أولوية العنوان على المحفوظ: رابط عميق يعني نيّة صريحة الآن،
    // والمحفوظ مجرّد ذاكرة لما كان. وبطاقة العنوان تعيش في «الإعدادات»،
    // فطلب التركيز عليها يفتح ذلك التبويب ولو لم يُذكر `tab`.
    const [activeTab, setActiveTab] = useState<ProfileTab>(() => {
        // التركيز على العنوان يسبق `tab`: البطاقة لا تعيش إلا في «الإعدادات»،
        // فرابطٌ يطلبها مع تبويب آخر لا يُفتح على تبويب لا تظهر فيه.
        if (wantsAddressFocus(location.search, location.hash)) return 'settings';
        const fromUrl = readTabFromSearch(location.search);
        if (fromUrl) return fromUrl;
        try {
            const saved = sessionStorage.getItem('taki:profile:activeTab');
            return saved === 'followed' || saved === 'settings' ? saved : 'notifications';
        } catch { return 'notifications'; }
    });
    useEffect(() => {
        try { sessionStorage.setItem('taki:profile:activeTab', activeTab); } catch { /* ignore */ }
    }, [activeTab]);

    /**
     * عدّاد التركيز على بطاقة العنوان — لا قيمة منطقية، لأن الوصول من شاشة
     * الحجز مرتين متتاليتين يجب أن يُمرّر الصفحة في المرتين. يُصفَّر بعد ثوانٍ
     * حتى لا تُبرَز البطاقة من جديد كلما عاد المستخدم إلى تبويب الإعدادات.
     */
    const [addressFocusSignal, setAddressFocusSignal] = useState(0);
    useEffect(() => {
        const fromUrl = readTabFromSearch(location.search);
        const focusAddr = wantsAddressFocus(location.search, location.hash);
        if (focusAddr) setActiveTab('settings');
        else if (fromUrl) setActiveTab(fromUrl);
        if (!focusAddr) return;
        setAddressFocusSignal(n => n + 1);
        const t = setTimeout(() => setAddressFocusSignal(0), 4000);
        return () => clearTimeout(t);
    }, [location.search, location.hash, location.key]);
    const [newKeyword, setNewKeyword] = useState('');
    const [filterRegion, setFilterRegion] = useState('');
    const [filterCity, setFilterCity] = useState('');
    const [filterMall, setFilterMall] = useState('');
    const [filterCategories, setFilterCategories] = useState<string[]>([]);
    const [filterKm, setFilterKm] = useState('');
    // v13.79 — يُبذَر من الموقع المعروف (حيّ أو مستعاد): من فعّل موقعه مرة لا
    // يُطلب منه الضغط على «موقعي» في كل تنبيه ذكي ينشئه. يبقى الزرّ متاحاً
    // لتحديث الإحداثيات يدوياً.
    const [preciseCoords, setPreciseCoords] = useState<{lat: number, lng: number} | null>(
        liveLocation ? { lat: liveLocation.lat, lng: liveLocation.lng } : null
    );
    const [gettingLocation, setGettingLocation] = useState(false);
    // أول تثبيت يصل بعد فتح الصفحة يملأ الحقل إن كان فارغاً (لا يدهس اختياراً يدوياً).
    useEffect(() => {
        if (liveLocation) setPreciseCoords(prev => prev || { lat: liveLocation.lat, lng: liveLocation.lng });
    }, [liveLocation?.lat, liveLocation?.lng]);
    /**
     * 🔴 v17.32 — رقمُ التواصل العامّ (يظهر للزبائن في صفحة المتجر). كان الحقلُ يُهيَّأ مرّةً
     *    عند أوّل رسم — وأوّلُ رسمٍ بعد إعادة التحميل يقع **قبل** وصول الحساب، فيبقى فارغاً،
     *    و«حفظ» يكتب الفراغ فوق رقم المتجر ويقول «تمّ». وحين لا رقمَ كان يُملأ بجوّال الدخول
     *    الخاصّ، فيَنشره «حفظ» بلا أن يقصده صاحبُه. الآن: أساسُه الرقمُ المحفوظ وحده، ويتبعه
     *    ما لم يُعدَّل (`useStoredField`)، ولا يُكتب إلّا ما غيّره صاحبُه، ومحوُ رقمٍ قائمٍ يُسأل عنه أوّلاً.
     */
    const storedContact = user?.contactPhone || '';
    const [contactPhone, editContactPhone, contactSaved] = useStoredField(storedContact, user?.id);
    const isRTL = language === 'ar';

    // v16.30 — بحثٌ في المتاجر المتابَعة: القائمةُ كاملةٌ في الذاكرة.
    const followedMerchantsList = useMemo(() => {
        return followedMerchants.map(id => {
            const profile = storeProfiles[id];
            const storeDeals = deals.filter(d => d.storeId === id);
            // v13.29 — متوسط موزون من العدّادات المثبّتة (لا يتأثر بسقف جلب
            // صفوف التقييمات، ويظل دقيقاً على منتج بعشرات آلاف المراجعات).
            let rSum = 0, rCount = 0;
            for (const d of storeDeals) {
                const n = d.ratingCount ?? 0;
                if (n > 0) { rSum += (d.ratingAvg || 0) * n; rCount += n; }
            }
            const avg = rCount > 0 ? (rSum / rCount).toFixed(1) : null;

            if (profile) {
                const sp = profile as any;
                return { id, name: sp.shop || sp.name || 'متجر', avatar: sp.avatar_url || sp.avatar, rating: avg };
            }
            const deal = deals.find(d => d.storeId === id);
            if (deal) return { id, name: deal.shopName, avatar: null, rating: avg };
            return { id, name: isRTL ? 'متجر' : 'Store', avatar: null, rating: avg };
        });
    }, [followedMerchants, storeProfiles, deals, isRTL]);

    const followedSearch = useListSearch(followedMerchantsList, (m2: any) => [m2.name, m2.shop, m2.city]);

    // Wait for the auth gate before deciding the visitor is a guest.
    // Without this, a refresh on /profile briefly shows the "Welcome"
    // screen for ~1-2s while Supabase rehydrates the session, even
    // for fully-logged-in users.
    if (!isAuthReady) {
        return (
            <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--body-bg)' }}>
                <div style={{ width: 36, height: 36, borderRadius: '50%', border: '3px solid var(--border-color)', borderTopColor: '#10b981', animation: 'taki-spin 0.8s linear infinite' }} />
                <style>{`@keyframes taki-spin{to{transform:rotate(360deg)}}`}</style>
            </div>
        );
    }

    if (!user) {
        return (
            <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 40, textAlign: 'center', background: 'var(--body-bg)' }}>
                <div style={{ fontSize: '4rem', marginBottom: 20 }}>👋</div>
                <h2 style={{ fontWeight: 900, fontSize: '1.5rem', marginBottom: 8 }}>{isRTL ? 'مرحباً بك في تاكي' : 'Welcome to TAKI'}</h2>
                <p style={{ color: 'var(--text-secondary)', marginBottom: 30, fontWeight: 600 }}>{isRTL ? 'يرجى تسجيل الدخول للوصول لهذه الصفحة' : 'Please login to access this page'}</p>
                <button onClick={() => goRegister(history)}
                    style={{ width: '100%', maxWidth: 320, padding: '16px', borderRadius: 16, background: 'var(--dark)', color: 'white', fontWeight: 900, border: 'none', fontSize: '1rem' }}>
                    {isRTL ? 'تسجيل الدخول' : 'Login / Register'}
                </button>
            </div>
        );
    }

    return (
        <div className="page-content" style={{ background: 'var(--body-bg)', minHeight: '100vh', direction: isRTL ? 'rtl' : 'ltr' }}>
            {/* Profile Header */}
            {/* `position: 'static'` overrides the sticky default from
                .premium-bar. On Home and Nearby the sticky search bar is
                useful, but on Profile the avatar/stats banner is purely
                informational — leaving it pinned ate half the viewport
                whenever the user scrolled down to find the smart-alerts
                form. Static means it scrolls away cleanly. */}
            <div className="premium-bar" ref={bandRef} style={{ textAlign: 'center', padding: '0 20px 32px', paddingTop: 'calc(var(--taki-safe-top) + 12px)', position: 'static' }}>
                {/* Top Actions Bar — No overlap */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, paddingTop: 8 }}>
                    <button onClick={() => history.push('/')}
                        aria-label={isRTL ? 'الرئيسية' : 'Home'}
                        style={{ background: 'rgba(100, 100, 100, 0.15)', backdropFilter: 'blur(10px)', border: '1px solid rgba(80, 80, 95, 0.2)', color: 'white', width: 40, height: 40, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem', cursor: 'pointer' }}>
                        {isRTL ? '→' : '←'}
                    </button>
                    <span style={{ color: 'white', fontWeight: 900, fontSize: '1.1rem' }}>{isRTL ? 'الملف الشخصي' : 'Profile'}</span>
                    <button onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
                        style={{ background: 'rgba(100, 100, 100, 0.15)', backdropFilter: 'blur(10px)', border: '1px solid rgba(80, 80, 95, 0.2)', color: 'white', padding: '8px 14px', borderRadius: 12, fontSize: '0.8rem', fontWeight: 800, cursor: 'pointer' }}>
                        {language === 'ar' ? 'EN' : 'عربي'}
                    </button>
                </div>

                <div style={{ width: 100, height: 100, borderRadius: 50, background: 'rgba(80, 80, 95, 0.2)', backdropFilter: 'blur(10px)', margin: '0 auto 16px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '3rem', border: '4px solid rgba(80, 80, 95, 0.3)', boxShadow: '0 8px 25px rgba(0,0,0,0.1)' }}>
                    👤
                </div>
                <h1 style={{ fontSize: '1.4rem', fontWeight: 900, color: 'white', marginBottom: 4 }}>{displayUserType === 'seller' && user.shop ? user.shop : user.name}</h1>
                {displayUserType === 'seller' && user.shop && user.name && (
                    <div style={{ color: 'rgba(150, 150, 150, 0.8)', fontSize: '0.8rem', fontWeight: 600, marginBottom: 4 }}>{user.name}</div>
                )}
                <div style={{ color: 'rgba(200, 200, 200, 0.9)', fontSize: '0.85rem', fontWeight: 700, marginBottom: 20 }}>
                    {displayUserType === 'seller' ? (isRTL ? 'بائع مميز ⭐' : 'Premium Seller ⭐')
                                                   : (isRTL ? 'مشتري ⭐' : 'Buyer ⭐')}
                </div>

                <div style={{ display: 'flex', gap: 15, justifyContent: 'center' }}>
                    {displayUserType === 'seller' ? (
                        <>
                            <div style={{ background: 'rgba(80, 80, 90, 0.3)', padding: '12px 20px', borderRadius: 16, minWidth: 100, textAlign: 'center' }}>
                                <div style={{ fontSize: '1.3rem', fontWeight: 900, color: 'white' }}>{sellerStats.soldQty}</div>
                                <div style={{ fontSize: '0.75rem', color: 'rgba(220, 220, 230, 0.85)', fontWeight: 800 }}>{isRTL ? 'كمية مباعة' : 'Units Sold'}</div>
                            </div>
                            <div style={{ background: 'rgba(80, 80, 90, 0.3)', padding: '12px 20px', borderRadius: 16, minWidth: 100, textAlign: 'center' }}>
                                <div style={{ fontSize: '1.3rem', fontWeight: 900, color: 'white' }}>{sellerStats.completedCount}</div>
                                <div style={{ fontSize: '0.75rem', color: 'rgba(220, 220, 230, 0.85)', fontWeight: 800 }}>{isRTL ? 'حجز مكتمل' : 'Completed'}</div>
                            </div>
                        </>
                    ) : (
                        <>
                            <div style={{ background: 'rgba(80, 80, 90, 0.3)', padding: '12px 20px', borderRadius: 16, minWidth: 100, textAlign: 'center' }}>
                                <div style={{ fontSize: '1.3rem', fontWeight: 900, color: 'white' }}>{buyerStats.savings}</div>
                                <div style={{ fontSize: '0.75rem', color: 'rgba(220, 220, 230, 0.85)', fontWeight: 800 }}>{isRTL ? 'توفيرك (ر.س)' : 'Total Savings'}</div>
                            </div>
                            <div style={{ background: 'rgba(80, 80, 90, 0.3)', padding: '12px 20px', borderRadius: 16, minWidth: 100, textAlign: 'center' }}>
                                <div style={{ fontSize: '1.3rem', fontWeight: 900, color: 'white' }}>{buyerStats.completedCount}</div>
                                <div style={{ fontSize: '0.75rem', color: 'rgba(220, 220, 230, 0.85)', fontWeight: 800 }}>{isRTL ? 'حجز مكتمل' : 'Completed'}</div>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* Tabs */}
            <div style={{ padding: '24px 16px 8px' }}>
                <div style={{ display: 'flex', gap: 6, background: 'var(--chip-inactive-bg)', padding: 5, borderRadius: 18 }}>
                    <button onClick={() => setActiveTab('notifications')} className={`segment-chip${activeTab === 'notifications' ? ' active' : ''}`}>
                        {isRTL ? '🧠 تنبيهات ذكية' : '🧠 Smart Alerts'}
                    </button>
                    <button onClick={() => setActiveTab('followed')} className={`segment-chip${activeTab === 'followed' ? ' active' : ''}`}>
                        {isRTL ? '❤️ المتابعة' : '❤️ Following'}
                    </button>
                    <button onClick={() => setActiveTab('settings')} className={`segment-chip${activeTab === 'settings' ? ' active' : ''}`}>
                        {isRTL ? '⚙️ الإعدادات' : '⚙️ Settings'}
                    </button>
                </div>
            </div>

            <div style={{ padding: 16 }}>
                {activeTab === 'followed' && (
                    <div className="animate-fade-in">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                            {followedMerchantsList.length > 0 && (
                                <ListSearchRow search={followedSearch} isRTL={isRTL}
                                    placeholder={isRTL ? 'ابحث في متاجرك المتابَعة بالاسم…' : 'Search followed stores by name…'}
                                    noMatch={isRTL ? 'لا متجر يطابق بحثك' : 'No store matches your search'} />
                            )}
                            {followedSearch.rows.length > 0 ? followedSearch.rows.map(m => (
                                <div
                                    key={m.id}
                                    role="button"
                                    tabIndex={0}
                                    aria-label={m.name}
                                    onClick={() => history.push(`/store/${m.id}`)}
                                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); history.push(`/store/${m.id}`); } }}
                                    style={{ background: 'var(--card-bg)', padding: '14px 16px', borderRadius: 16, border: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', boxShadow: 'var(--shadow-sm)', WebkitTapHighlightColor: 'transparent' }}
                                >
                                    <div style={{ width: 50, height: 50, borderRadius: 14, background: m.avatar ? 'transparent' : 'var(--primary-light)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem', overflow: 'hidden' }}>
                                        {m.avatar ? <img src={m.avatar} alt="Store" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : '🏪'}
                                    </div>
                                    <div style={{ flex: 1 }}>
                                        <div style={{ fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                            <span>{m.name}</span>
                                            <span style={{ fontSize: '0.8rem', color: '#f59e0b', fontWeight: 900 }}>
                                                ★ {m.rating || (isRTL ? 'جديد' : 'New')}
                                            </span>
                                        </div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>{isRTL ? 'عرض صفحة المتجر' : 'View Store Profile'}</div>
                                    </div>
                                    <div style={{ color: 'var(--primary)', fontSize: '1.2rem' }}>{isRTL ? '←' : '→'}</div>
                                </div>
                            )) : followedSearch.active ? null : (
                                <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
                                    <div style={{ fontSize: '3rem', marginBottom: 15 }}>🏪</div>
                                    <div style={{ fontWeight: 800 }}>{isRTL ? 'لم تتبع أي متاجر بعد' : 'Not following any stores yet'}</div>
                                    <button onClick={() => history.push('/')} style={{ marginTop: 20, padding: '10px 24px', borderRadius: 12, background: 'var(--accent)', color: 'white', border: 'none', fontWeight: 800 }}>
                                        {isRTL ? 'تصفح العروض' : 'Browse Deals'}
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === 'notifications' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        {/* v14.13 — المفتاح الدائم لإشعارات الجوّال على هذا الجهاز.
                            البانر في «حجوزاتي» يُخفى بضغطة ولا يعود؛ هذا يبقى. */}
                        <PushToggleRow />
                        {/* v16.65 — موافقةٌ **مستقلّة** على دفعِ العروض إلى
                            الجوّال (بندُ أبل ٤.٥.٤)، مطفأةٌ افتراضاً. موضعُها
                            تحت مفتاحِ الإشعارات مباشرةً لأنها تَخصّه، ولا
                            تُدمج فيه: الدمجُ هو العيبُ نفسُه. */}
                        <PromoPushToggleRow />
                        {/* v14.82 — مفتاح إيقاف القياس السلوكي. موضعه هنا لأن
                            سياسة الخصوصية تَعِد بحقّ سحب الموافقة، وكانت تُحيل
                            إلى «إعدادات المتصفّح» — وهي لا توقف قياسنا لأنه
                            لا يمرّ بالكوكيز. النسخة الثانية داخل صفحة السياسة
                            نفسها، بحالةٍ واحدة، ليصلها الزائر بلا حساب. */}
                        <AnalyticsToggleRow />
                        {/* Smart Alerts builder — comes FIRST so the user sees the
                            engine that drives the inbox entries, not after them. */}
                        <SmartAlertsCard
                            isRTL={isRTL}
                            smartAlerts={smartAlerts}
                            addSmartAlert={addSmartAlert}
                            removeSmartAlert={removeSmartAlert}
                            customAlert={customAlert}
                            filterRegion={filterRegion} setFilterRegion={setFilterRegion}
                            filterCity={filterCity} setFilterCity={setFilterCity}
                            filterMall={filterMall} setFilterMall={setFilterMall}
                            filterCategories={filterCategories} setFilterCategories={setFilterCategories}
                            filterKm={filterKm} setFilterKm={setFilterKm}
                            preciseCoords={preciseCoords} setPreciseCoords={setPreciseCoords}
                            gettingLocation={gettingLocation} setGettingLocation={setGettingLocation}
                            newKeyword={newKeyword} setNewKeyword={setNewKeyword}
                        />

                    </div>
                )}

                {activeTab === 'settings' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {/* v11.19 — self-service account management. Lets the
                            user change their display name, phone, email and
                            password from one card. Email + password go
                            through Supabase auth (email-confirmation hop for
                            new email; in-session reset for password). */}
                        <AccountSettingsCard />

                        {/* v14.06 → v14.08 (طلبا ناصر) — دفتر عناوين التوصيل:
                            حتى ١٠ عناوين وواحدٌ افتراضي يُقاس عليه نطاق التاجر.
                            يراه كل حساب — فالتاجر مشترٍ أيضاً.
                            `focusSignal` يأتي من `?focus=address` القادم من شاشة
                            الحجز، فتُمرَّر الصفحة إلى البطاقة بلا بحث.
                            v17.38 — والتوصيلُ موقوفٌ على المنصّة ⇒ البطاقةُ
                            تُخفي نفسَها، إلّا لمن بقيت له عناوينُ يمحوها. */}
                        <BuyerAddressCard focusSignal={addressFocusSignal} />

                        {/* Secure Telegram linking — the bot binds to THIS
                            account via a one-time token minted for the signed-in
                            user. Lets everything work inside the @TakiKSA_bot.
                            v11.97 — the WHOLE section is hidden when the admin
                            disables the Telegram bot (not just the button). */}
                        {platformSettings.telegramBotEnabled && (
                        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', padding: 20, borderRadius: 20 }}>
                            <h3 style={{ fontSize: '1rem', fontWeight: 900, marginBottom: 6 }}>{isRTL ? 'بوت تيليجرام 🤖' : 'Telegram Bot 🤖'}</h3>
                            <p style={{ fontSize: '0.82rem', opacity: 0.7, margin: '0 0 14px', lineHeight: 1.6 }}>
                                {isRTL
                                    ? 'اربط حسابك مرة واحدة لتدير كل شيء من داخل تيليجرام: تصفح، حجز، وللتجار إدارة العروض والحجوزات.'
                                    : 'Link once to manage everything inside Telegram: browse, book, and (for sellers) manage deals & bookings.'}
                            </p>
                            <TelegramLinkButton />
                        </div>
                        )}

                        {/* Secure WhatsApp linking — same one-time-token model as
                            Telegram (no phone claiming). Stays hidden until the
                            admin sets whatsapp_bot_enabled + whatsapp_bot_number. */}
                        {platformSettings.whatsappBotEnabled && platformSettings.whatsappBotNumber && (
                        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', padding: 20, borderRadius: 20 }}>
                            <h3 style={{ fontSize: '1rem', fontWeight: 900, marginBottom: 6 }}>{isRTL ? 'بوت واتساب 💬' : 'WhatsApp Bot 💬'}</h3>
                            <p style={{ fontSize: '0.82rem', opacity: 0.7, margin: '0 0 14px', lineHeight: 1.6 }}>
                                {isRTL
                                    ? 'اربط حسابك مرة واحدة لتدير كل شيء من واتساب: تصفح، حجز، وللتجار إدارة العروض والحجوزات.'
                                    : 'Link once to manage everything from WhatsApp: browse, book, and (for sellers) manage deals & bookings.'}
                            </p>
                            <WhatsAppLinkButton />
                        </div>
                        )}

                        {displayUserType === 'seller' && (
                        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', padding: 20, borderRadius: 20 }}>
                                <h3 style={{ fontSize: '1rem', fontWeight: 900, marginBottom: 15 }}>{isRTL ? 'معلومات التواصل للمتجر 🏪' : 'Store Contact Info 🏪'}</h3>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 700, opacity: 0.7 }}>{isRTL ? 'رقم التواصل العام (يظهر للزبائن)' : 'Public Contact Phone (Shown to customers)'}</label>
                                    <input type="tel" value={contactPhone} onChange={e => editContactPhone(contactInput(e.target.value))} placeholder="05xxxxxxxx" style={{ width: '100%', padding: '14px', borderRadius: 12, border: '1.5px solid var(--gray-200)', fontSize: '0.9rem', outline: 'none', background: 'var(--body-bg)', color: 'var(--text-primary)', fontWeight: 600 }} />

                                    <label style={{ fontSize: '0.8rem', fontWeight: 700, opacity: 0.7, marginTop: 10 }}>{isRTL ? 'البريد للإشعارات' : 'Email for Notifications'}</label>
                                    <input value={isSyntheticAuthEmail(user.email) ? '—' : (user.email || '')} type="email" disabled aria-label={isRTL ? 'بريد الحساب' : 'Account email'} style={{ width: '100%', padding: '14px', borderRadius: 12, border: '1.5px solid var(--gray-200)', fontSize: '0.9rem', outline: 'none', background: 'var(--gray-100)', color: 'var(--text-secondary)', fontWeight: 600, cursor: 'not-allowed' }} />

                                    <button
                                        onClick={async () => {
                                            const { kind, next, valid } = contactEdit(storedContact, contactPhone);
                                            if (kind === 'unchanged') {
                                                await customAlert(isRTL ? 'لم يتغيّر رقم التواصل.' : 'The contact number has not changed.');
                                                return;
                                            }
                                            // v17.32 (SCR-3) — رقمٌ واحدٌ كاملٌ يُطلب، بالقاعدة نفسِها في محرّر صفحة المتجر.
                                            if (!valid) { await customAlert('⚠️ ' + CONTACT_INVALID_TEXT[isRTL ? 0 : 1]); return; }
                                            // 🔴 v17.32 — محوُ رقمٍ قائمٍ يُسأل عنه، بنصٍّ واحدٍ مع محرّر صفحة المتجر (`CONTACT_ERASE_CONFIRM`).
                                            //    والحسابُ الذي فُتح عليه الحقل هو الذي يُكتب له (`expectId`): تبويبٌ آخر قد يبدّله أثناء السؤال.
                                            const owner = user?.id ?? '';
                                            if (kind === 'erase' && !(await customConfirm(CONTACT_ERASE_CONFIRM[isRTL ? 0 : 1]))) return;
                                            // v17.32 — الرفضُ يُقال بسببه (كان يُبتلع والزرُّ لا يقول شيئاً).
                                            // ومعه ملفُّ المتجر الذي تقرؤه صفحةُ المتجر (`updateProfile`).
                                            try { await updateProfile({ contactPhone: next }, owner); }
                                            catch (e: any) { await customAlert('⚠️ ' + (e?.message || (isRTL ? 'تعذّر الحفظ.' : 'Could not save.'))); return; }
                                            // ⑤ حفظٌ عاد بعد أن بدّل تبويبٌ آخر الحسابَ هنا: كُتب لصاحبه، ولا يدخل حقلَ الحساب الجديد
                                            //    ولا يُقال «حُفظ» على شاشته (SEG32-3).
                                            if (!contactSaved(next, owner)) return;
                                            await customAlert(next
                                                ? (isRTL ? 'تم حفظ رقم التواصل بنجاح ✅' : 'Contact phone saved successfully ✅')
                                                : (isRTL ? 'حُذف رقم التواصل من صفحة متجرك ✅' : 'The contact number was removed from your store page ✅'));
                                        }}
                                        style={{ width: '100%', padding: '16px', borderRadius: 14, background: 'var(--primary)', color: 'white', fontWeight: 900, border: 'none', marginTop: 12, fontSize: '1.1rem', boxShadow: '0 4px 15px rgba(16, 185, 129, 0.2)' }}>
                                        {isRTL ? 'حفظ التعديلات' : 'Save Changes'}
                                    </button>
                                </div>
                            </div>
                        )}
                        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', padding: 20, borderRadius: 20 }}>
                            <h3 style={{ fontSize: '1rem', fontWeight: 900, marginBottom: 15 }}>{isRTL ? 'اللغة والتفضيلات' : 'Language & Prefs'}</h3>
                            <button onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
                                style={{ width: '100%', padding: '16px', borderRadius: 15, border: '1.5px solid var(--border-color)', background: 'var(--card-bg)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <span style={{ fontWeight: 800, color: 'var(--text-primary)' }}>{isRTL ? 'لغة التطبيق' : 'App Language'}</span>
                                <span style={{ fontWeight: 900, color: 'var(--primary)' }}>{language === 'ar' ? 'العربية' : 'English'}</span>
                            </button>
                        </div>

                        {/* Help & legal box — lives between "language" and
                            "account management" on the Profile/Settings tab.
                            Originally these links lived in the hamburger
                            drawer; v11.6 moves them here so signed-in users
                            find them where they expect (in the same place as
                            language + logout). */}
                        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', padding: 20, borderRadius: 20 }}>
                            <h3 style={{ fontSize: '1rem', fontWeight: 900, marginBottom: 15 }}>{isRTL ? 'المساعدة والصفحات القانونية' : 'Help & Legal'}</h3>
                            {[
                                { icon: '❓', ar: 'الأسئلة الشائعة', en: 'FAQ', path: '/faq' },
                                { icon: 'ℹ️', ar: 'من نحن', en: 'About', path: '/about' },
                                { icon: '📄', ar: 'شروط الاستخدام', en: 'Terms of Service', path: '/terms' },
                                { icon: '🔒', ar: 'سياسة الخصوصية', en: 'Privacy Policy', path: '/privacy' },
                                { icon: '💳', ar: 'سياسة الاسترداد', en: 'Refund Policy', path: '/refund' },
                                { icon: '✉️', ar: 'اتصل بنا', en: 'Contact us', path: '/contact' },
                            ].map((item, idx, arr) => (
                                <button
                                    key={item.path}
                                    onClick={() => history.push(item.path)}
                                    style={{
                                        width: '100%',
                                        padding: '14px 14px',
                                        borderRadius: 12,
                                        border: '1.5px solid var(--border-color)',
                                        background: 'var(--card-bg)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 12,
                                        cursor: 'pointer',
                                        textAlign: isRTL ? 'right' : 'left',
                                        color: 'var(--text-primary)',
                                        fontWeight: 800,
                                        fontSize: '0.92rem',
                                        marginBottom: idx === arr.length - 1 ? 0 : 8,
                                        transition: 'background 0.15s ease, border-color 0.15s ease',
                                    }}
                                    onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--gray-50, #f8fafc)'; }}
                                    onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--card-bg)'; }}
                                >
                                    <span style={{ fontSize: '1.1rem', width: 26, textAlign: 'center' }} aria-hidden>{item.icon}</span>
                                    <span style={{ flex: 1 }}>{isRTL ? item.ar : item.en}</span>
                                    <span aria-hidden style={{ color: 'var(--text-muted)', fontWeight: 900, fontSize: '1rem' }}>{isRTL ? '‹' : '›'}</span>
                                </button>
                            ))}
                        </div>

                        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', padding: 20, borderRadius: 20 }}>
                            <h3 style={{ fontSize: '1rem', fontWeight: 900, marginBottom: 15 }}>{isRTL ? 'إدارة الحساب' : 'Account Management'}</h3>
                            <button onClick={() => { logout(); goRegister(history); }} style={{ width: '100%', padding: '16px', borderRadius: 15, background: 'rgba(239, 68, 68, 0.15)', color: 'var(--danger)', fontWeight: 800, border: 'none', marginBottom: 10 }}>
                                {isRTL ? 'تسجيل الخروج' : 'Logout'}
                            </button>
                            <button onClick={async () => {
                                const confirmMsg = isRTL
                                    ? 'سيتم تعطيل حسابك مؤقتاً. لديك ٣٠ يوماً لاسترجاعه بإعادة تسجيل الدخول، وبعدها سيُحذف نهائياً مع جميع بياناتك. هل تريد المتابعة؟'
                                    : 'Your account will be deactivated. You have 30 days to restore it by logging in again — after that, it and all data will be permanently deleted. Continue?';
                                if (await customConfirm(confirmMsg)) {
                                    await deleteAccount();
                                    goRegister(history);
                                }
                            }}
                                style={{ width: '100%', background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}>
                                {isRTL ? 'حذف الحساب' : 'Delete Account'}
                            </button>
                        </div>
                    </div>
                )}
            </div>

            <BottomNav />
        </div>
    );
};

/**
 * Smart-alerts builder. The user composes a rule out of any subset of:
 * regions / cities / malls / categories (multi-select chips) / keywords /
 * radius around a captured location. The rule is matched conjunctively
 * by `tr_deal_smart_notifications` (migration v8.13) — a deal must
 * satisfy every set criterion in a rule to fire one notification.
 *
 * Multiple rules per user are OR'd, and a deal that triggers more
 * than one rule (or also matches a followed merchant) collapses
 * server-side into ONE combined notification listing every reason.
 */
const SmartAlertsCard: React.FC<{
    isRTL: boolean;
    smartAlerts: SmartAlertRule[];
    addSmartAlert: (rule: SmartAlertRule) => Promise<boolean>;
    removeSmartAlert: (rule: SmartAlertRule) => Promise<boolean>;
    customAlert: (msg: string) => Promise<void>;
    filterRegion: string; setFilterRegion: (s: string) => void;
    filterCity: string; setFilterCity: (s: string) => void;
    filterMall: string; setFilterMall: (s: string) => void;
    filterCategories: string[]; setFilterCategories: (a: string[]) => void;
    filterKm: string; setFilterKm: (s: string) => void;
    preciseCoords: { lat: number; lng: number } | null;
    setPreciseCoords: (c: { lat: number; lng: number } | null) => void;
    gettingLocation: boolean; setGettingLocation: (b: boolean) => void;
    newKeyword: string; setNewKeyword: (s: string) => void;
}> = ({
    isRTL, smartAlerts, addSmartAlert, removeSmartAlert, customAlert,
    filterRegion, setFilterRegion, filterCity, setFilterCity,
    filterMall, setFilterMall, filterCategories, setFilterCategories,
    filterKm, setFilterKm, preciseCoords, setPreciseCoords,
    gettingLocation, setGettingLocation, newKeyword, setNewKeyword,
}) => {
    const toggleCategory = (id: string) => {
        if (filterCategories.includes(id)) {
            setFilterCategories(filterCategories.filter(c => c !== id));
        } else {
            setFilterCategories([...filterCategories, id]);
        }
    };

    const ruleCount =
        (filterRegion ? 1 : 0) + (filterCity ? 1 : 0) + (filterMall ? 1 : 0) +
        (filterCategories.length > 0 ? 1 : 0) + (newKeyword.trim() ? 1 : 0) +
        (filterKm && preciseCoords ? 1 : 0);

    // v11.41 — cross-browser geolocation that never hangs on Safari; the
    // loading flag always resets in `finally`.
    const handleCaptureLocation = async () => {
        if (gettingLocation) return;
        setGettingLocation(true);
        try {
            const { lat, lng } = await getCurrentPositionSafe();
            setPreciseCoords({ lat, lng });
            customAlert(isRTL ? '📍 تم تحديد موقعك بدقة' : '📍 Location captured');
        } catch (e) {
            customAlert(geoErrorMessage(e, isRTL));
        } finally {
            setGettingLocation(false);
        }
    };

    const [adding, setAdding] = React.useState(false);
    const handleAdd = async () => {
        if (adding) return;
        if (ruleCount === 0) {
            customAlert(isRTL
                ? 'أضف معياراً واحداً على الأقل (منطقة، مدينة، تصنيف، كلمة، أو موقع).'
                : 'Add at least one criterion (region, city, category, keyword, or location).');
            return;
        }
        if (filterKm && !preciseCoords) {
            customAlert(isRTL
                ? 'اضغط "تحديد موقعي" لتفعيل فلتر المسافة، أو احذف الكيلومترات.'
                : 'Press "Capture Location" to use the distance filter, or clear KM.');
            return;
        }

        const rule: SmartAlertRule = {};
        if (filterRegion) rule.regions = [filterRegion];
        if (filterCity) rule.cities = [filterCity];
        if (filterMall) rule.malls = [filterMall];
        if (filterCategories.length > 0) rule.categories = [...filterCategories];
        if (newKeyword.trim()) rule.keywords = [newKeyword.trim()];
        if (filterKm && preciseCoords) {
            rule.coords = preciseCoords;
            rule.radiusKm = Number(filterKm);
        }

        setAdding(true);
        const ok = await addSmartAlert(rule);
        setAdding(false);
        if (!ok) return;   // v17.32 — السياقُ قال السببَ بعينه (لا «تحقّق من الإنترنت» لكلّ رفض)
        // Reset
        setFilterRegion(''); setFilterCity(''); setFilterMall('');
        setFilterCategories([]); setFilterKm(''); setNewKeyword('');
        setPreciseCoords(null);
        customAlert(isRTL
            ? '✅ تم حفظ التنبيه. سيصلك إشعار فور نزول عرض مطابق، وبما يطابقه من العروض النشطة التي نزلت مؤخّراً.'
            : '✅ Alert saved. You will get a notification the moment a matching deal is posted, and for matching active deals posted recently.');
    };

    // v17.32 — يُحذف التنبيهُ المنقورُ صفُّه بقيمته (لا بموضعه)، والفشلُ يقوله السياقُ بسببه ويُعيده.
    const handleRemove = async (rule: SmartAlertRule) => { await removeSmartAlert(rule); };

    const ruleLabel = (r: SmartAlertRule) => {
        const out: string[] = [];
        if (r.regions?.length) out.push((isRTL ? '🗺️ ' : '🗺️ ') + r.regions.map(id => REGIONS.find(x => x.id === id)?.name || id).join('، '));
        if (r.cities?.length) out.push((isRTL ? '🏙️ ' : '🏙️ ') + r.cities.map(id => CITIES.find(x => x.id === id)?.name || id).join('، '));
        if (r.malls?.length) out.push((isRTL ? '🛍️ ' : '🛍️ ') + r.malls.map(id => LOCATIONS.find(x => x.id === id)?.name || id).join('، '));
        if (r.categories?.length) out.push((isRTL ? '🏷️ ' : '🏷️ ') + r.categories.map(id => {
            const c = CATEGORIES.find(x => x.id === id);
            return c ? `${c.emoji} ${isRTL ? c.ar : c.en}` : id;
        }).join('، '));
        if (r.keywords?.length) out.push('🔍 ' + r.keywords.join('، '));
        if (r.radiusKm && r.coords) out.push(`📍 ${r.radiusKm} ${isRTL ? 'كم' : 'km'}`);
        return out.length > 0 ? out.join('  •  ') : (isRTL ? 'تنبيه فارغ' : 'empty rule');
    };

    return (
        <div style={{ background: 'var(--card-bg)', border: '2px solid var(--primary)', borderRadius: 22, padding: 20, boxShadow: '0 10px 30px var(--primary-glow)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                <span style={{ fontSize: '1.5rem' }}>🧠</span>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 900, margin: 0 }}>{isRTL ? 'تنبيهات ذكية فورية' : 'Smart Alerts'}</h3>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 18, fontWeight: 600, lineHeight: 1.6 }}>
                {isRTL
                    ? 'حدد ما تهتم به وسيصلك إشعار فوري عند نزول عرض مطابق — يمكنك اختيار معيار واحد أو دمج عدة معايير في قاعدة واحدة.'
                    : 'Pick what matters; we ping you the instant a deal matches. Combine criteria in a single rule, or use just one.'}
            </p>

            {/* Region & City */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                <select aria-label={isRTL ? 'المنطقة' : 'Region'} value={filterRegion}
                    onChange={e => { setFilterRegion(e.target.value); setFilterCity(''); setFilterMall(''); }}
                    style={{ flex: 1, minWidth: 130, padding: '12px', borderRadius: 12, border: '1.5px solid var(--border-color)', background: 'var(--card-bg)', fontWeight: 700, fontSize: '0.85rem' }}>
                    <option value="">{isRTL ? 'المنطقة (اختياري)' : 'Region (Opt)'}</option>
                    {REGIONS.map(r => <option key={r.id} value={r.id}>{geoName(r, isRTL ? 'ar' : 'en')}</option>)}
                </select>
                <select aria-label={isRTL ? 'المدينة' : 'City'} value={filterCity}
                    onChange={e => { setFilterCity(e.target.value); setFilterMall(''); }}
                    style={{ flex: 1, minWidth: 130, padding: '12px', borderRadius: 12, border: '1.5px solid var(--border-color)', background: 'var(--card-bg)', fontWeight: 700, fontSize: '0.85rem' }}>
                    <option value="">{isRTL ? 'المدينة (اختياري)' : 'City (Opt)'}</option>
                    {CITIES.filter(c => !filterRegion || c.regionId === filterRegion).map(c =>
                        <option key={c.id} value={c.id}>{geoName(c, isRTL ? 'ar' : 'en')}</option>)}
                </select>
            </div>

            {/* Mall (only if a city is set) */}
            {filterCity && (
                <select aria-label={isRTL ? 'المول أو السوق' : 'Mall or market'} value={filterMall} onChange={e => setFilterMall(e.target.value)}
                    style={{ width: '100%', padding: '12px', borderRadius: 12, border: '1.5px solid var(--border-color)', background: 'var(--card-bg)', fontWeight: 700, fontSize: '0.85rem', marginBottom: 10 }}>
                    <option value="">{isRTL ? 'مول/سوق محدد (اختياري)' : 'Specific mall/market (Opt)'}</option>
                    {LOCATIONS.filter(l => l.cityId === filterCity).map(l =>
                        <option key={l.id} value={l.id}>{geoName(l, isRTL ? 'ar' : 'en')}</option>)}
                </select>
            )}

            {/* Categories — multi-select chips */}
            <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-secondary)', marginBottom: 8 }}>
                    {isRTL ? 'تصنيفات (اختر واحد أو أكثر):' : 'Categories (pick one or more):'}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '4px 2px' }}>
                    {CATEGORIES.filter(c => c.id !== 'all').map(c => {
                        const active = filterCategories.includes(c.id as string);
                        return (
                            <button key={c.id} onClick={() => toggleCategory(c.id as string)}
                                style={{
                                    padding: '7px 13px',
                                    borderRadius: 999,
                                    border: active ? '2px solid var(--primary)' : '1.5px solid var(--border-color)',
                                    background: active ? 'var(--primary)' : 'var(--card-bg)',
                                    color: active ? 'white' : 'var(--text-primary)',
                                    fontWeight: 800, fontSize: '0.78rem',
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap',
                                    minHeight: 36
                                }}>
                                {c.emoji} {isRTL ? c.ar : c.en}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Keyword + KM + capture button */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                <input value={newKeyword} onChange={e => setNewKeyword(e.target.value)}
                    placeholder={isRTL ? 'كلمة مفتاحية (اختياري)' : 'Keyword (Opt)'}
                    style={{ flex: '2 1 160px', minWidth: 0, padding: '12px', borderRadius: 12, border: '1.5px solid var(--border-color)', background: 'var(--card-bg)', fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }} />
                <div style={{ display: 'flex', alignItems: 'center', flex: '1 1 110px', minWidth: 0, background: 'var(--card-bg)', borderRadius: 12, border: '1.5px solid var(--border-color)', padding: '0 10px', boxSizing: 'border-box', overflow: 'hidden' }}>
                    <input type="tel" value={filterKm}
                        onChange={e => setFilterKm(normalizeArabicNumerals(e.target.value).replace(/\D/g, ''))}
                        placeholder={isRTL ? 'مثال: 5' : 'e.g. 5'}
                        style={{ flex: 1, minWidth: 0, width: '100%', padding: '12px 0', border: 'none', background: 'transparent', fontSize: '0.9rem', outline: 'none', textAlign: isRTL ? 'right' : 'left' }} />
                    <span style={{ fontWeight: 900, color: 'var(--text-primary)', fontSize: '0.8rem', marginInlineStart: 6, flexShrink: 0 }}>{isRTL ? 'كم' : 'KM'}</span>
                </div>
                {filterKm && (
                    <button onClick={handleCaptureLocation} disabled={gettingLocation}
                        style={{
                            padding: '0 14px', borderRadius: 12,
                            border: preciseCoords ? '2px solid var(--primary)' : '1.5px solid var(--border-color)',
                            background: preciseCoords ? 'var(--primary)' : 'var(--card-bg)',
                            color: preciseCoords ? 'white' : 'var(--text-primary)', fontWeight: 800, fontSize: '0.78rem',
                            whiteSpace: 'nowrap', cursor: 'pointer', minHeight: 44, flexShrink: 0
                        }}>
                        {gettingLocation ? '⌛' : preciseCoords ? '✅' : (isRTL ? '📍 موقعي' : '📍 Capture')}
                    </button>
                )}
            </div>

            {/* Add button */}
            <button onClick={handleAdd}
                disabled={adding}
                style={{
                    width: '100%', padding: '14px', borderRadius: 14,
                    background: ruleCount > 0 ? 'var(--primary)' : 'var(--card-bg)',
                    color: ruleCount > 0 ? '#ffffff' : 'var(--text-primary)',
                    border: ruleCount > 0 ? 'none' : '1.5px solid var(--border-color)',
                    fontWeight: 900, fontSize: '0.95rem',
                    cursor: adding ? 'default' : 'pointer',
                    transition: 'all .2s ease',
                    opacity: adding ? 0.6 : (ruleCount > 0 ? 1 : 0.7)
                }}>
                {adding
                    ? (isRTL ? '⏳ جاري الحفظ...' : '⏳ Saving...')
                    : (isRTL
                        ? `➕ إضافة قاعدة تنبيه${ruleCount > 1 ? ' (' + ruleCount + ' معايير)' : ''}`
                        : `➕ Add Alert Rule${ruleCount > 1 ? ' (' + ruleCount + ' criteria)' : ''}`)}
            </button>

            {/* Active rules */}
            <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {smartAlerts.length === 0 ? (
                    <div style={{ textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 700, fontSize: '0.85rem', padding: '6px 0' }}>
                        {isRTL ? 'لم تُنشئ أي تنبيهات بعد.' : 'No alerts yet.'}
                    </div>
                ) : smartAlerts.map((rule, i) => (
                    <div key={i} style={{ background: 'var(--card-bg)', border: '1.5px solid var(--border-color)', padding: '12px 14px', borderRadius: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ flex: 1, fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-primary)' }}>{ruleLabel(rule)}</span>
                        <button onClick={() => handleRemove(rule)}
                            aria-label={isRTL ? 'حذف هذا التنبيه' : 'Remove this alert'}
                            style={{ background: 'rgba(239, 68, 68, 0.15)', border: 'none', color: 'var(--danger)', borderRadius: 8, padding: '6px 10px', fontSize: '0.85rem', fontWeight: 900, cursor: 'pointer' }}>
                            ✕
                        </button>
                    </div>
                ))}
            </div>
        </div>
    );
};

export default Profile;
