// ⚠️ أول استيراد عمداً: وحدةُ كشف مسار الاستعادة تقرأ تجزئة العنوان لحظة
// تحميلها، ويجب أن يسبق ذلك تهيئةَ عميل supabase الذي يمسح التجزئة.
import { isPasswordRecovery } from './utils/passwordRecovery';
import { emailChangeLanding, EMAIL_CHANGE_LANDING_TEXT, isExpiredLinkHash, LINK_EXPIRED_TEXT } from './utils/emailChangeLanding';
import { returnTo } from './utils/returnTo';
import React, { useState, useEffect, lazy, Suspense } from 'react';
import { BrowserRouter as Router, Switch, Route, Redirect, useHistory, useLocation } from 'react-router-dom';
import { applyRouteSeo } from './utils/seo';
import { trackVisit } from './services/siteVisit';
import { useApp } from './context/AppContext';
import { validationService } from './services/validationService';
import { normalizeArabicNumerals } from './utils/helpers';
import { bumpNavDepth, scrollPositions } from './utils/navHistory';
import { supabase } from './services/supabaseClient';
import { logger } from './utils/logger';
import InAppBanner from './components/InAppBanner';
// v17.28 — رسالةُ «أُخرجتَ حمايةً لحسابك» بعد رفض الخادم للجلسة. ساكنةٌ: تقرأ وسمَ الإقلاع عند أوّل رسم.
import AuthRecoveryNotice from './components/AuthRecoveryNotice';
// v15.80 — بوّابةُ الموافقة. **ليست كسولةً عمداً**: مكوّنٌ كسولٌ خارج
// `Suspense` يرفع استثناءً، ومكوّنٌ مركَّبٌ دائماً يُبطل الحملَ الكسول أصلاً
// (درس v14.86) — وهذا حارسٌ قانونيٌّ يجب أن يكون جاهزاً في أوّل إطار.
import ConsentGate from './components/ConsentGate';
import SeasonFX from './components/SeasonFX';
// 🔴 v15.84 — التذييلُ **ساكنٌ لا كسول**: حزمتُه ٢٫٤ ك.ب، وكسلُه كان يعني
//    حدَّ تعليقٍ ثانياً يُحلّ قبل الصفحة أحياناً. وساكناً يُرسَم في نفس اللقطة.
import SiteFooter from './components/SiteFooter';
import { campaignPublicLive, campaignSellerOpen } from './data/seasons';
import { isTelegramMiniApp } from './services/telegramMiniApp';

// True only inside Telegram AND when the user arrived via the bot's "ربط حسابي"
// link (index.tsx stamps sessionStorage on ?tglink=1). Used to send the user to
// the profile linking page right after they authenticate inside Telegram —
// other browsers keep their normal home/dashboard landing.
const tgLinkIntent = (): boolean => {
    try { return isTelegramMiniApp() && sessionStorage.getItem('taki_tglink') === '1'; } catch { return false; }
};

// Code-split each route. Initial bundle no longer pays for pages the user
// hasn't visited (e.g. SellerDashboard's 1124 lines on a buyer's first paint).
const Home            = lazy(() => import('./pages/Home'));
const Bookings        = lazy(() => import('./pages/Bookings'));
const BookingReceipt  = lazy(() => import('./pages/BookingReceipt'));
const Nearby          = lazy(() => import('./pages/Nearby'));
const DealDetails     = lazy(() => import('./pages/DealDetails'));
const DealsList       = lazy(() => import('./pages/DealsList'));
const Profile         = lazy(() => import('./pages/Profile'));
const Register        = lazy(() => import('./pages/Register'));
const CompleteProfile = lazy(() => import('./pages/CompleteProfile'));
const SellerDashboard = lazy(() => import('./pages/SellerDashboard'));
const StoreDetails    = lazy(() => import('./pages/StoreDetails'));
const Notifications   = lazy(() => import('./pages/Notifications'));
const SeasonalOffers  = lazy(() => import('./pages/SeasonalOffers'));
const AdminDashboard  = lazy(() => import('./pages/AdminDashboard'));
const Subscription    = lazy(() => import('./pages/Subscription'));
const Contests        = lazy(() => import('./pages/Contests'));
const Favorites       = lazy(() => import('./pages/Favorites'));
const MyComplaints    = lazy(() => import('./pages/MyComplaints'));
const Terms           = lazy(() => import('./pages/legal/Terms'));
const Privacy         = lazy(() => import('./pages/legal/Privacy'));
const Refund          = lazy(() => import('./pages/legal/Refund'));
const About           = lazy(() => import('./pages/legal/About'));
const Contact         = lazy(() => import('./pages/legal/Contact'));
const FAQ             = lazy(() => import('./pages/legal/FAQ'));
const DeleteAccount   = lazy(() => import('./pages/legal/DeleteAccount'));
const NotFound        = lazy(() => import('./pages/NotFound'));

const RouteFallback = () => (
    <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        minHeight: '60vh', fontFamily: 'Tajawal, sans-serif', color: 'var(--text-secondary)'
    }}>
        <div style={{
            width: 36, height: 36, borderRadius: '50%',
            border: '3px solid var(--border-color)', borderTopColor: '#10b981',
            animation: 'taki-spin 0.8s linear infinite'
        }} />
        <style>{`@keyframes taki-spin{to{transform:rotate(360deg)}}`}</style>
    </div>
);

const AuthRedirector = () => {
    const context = useApp();
    const user = context.user;
    const isAuthReady = context.isAuthReady;
    const language = context.language;
    const customAlert = context.customAlert;
    const impersonating = context.impersonating;
    const history = useHistory();
    const location = useLocation();
    const isRTL = language === 'ar';
    // v17.32 — رسالةُ العائد من رابط تغيير البريد تُقال مرّةً لكلّ رابط: التأثيرُ أدناه يُعاد عند وصول الحساب.
    const emailLandingSaid = React.useRef('');

    // Helper: determine user type from context user OR directly from Supabase session metadata
    const getUserType = async (): Promise<string> => {
        if (user && user.userType) return user.userType;
        // Fallback: read directly from Supabase session
        try {
            const { data } = await supabase.auth.getSession();
            const meta = data?.session?.user?.user_metadata;
            if (meta?.user_type) return meta.user_type;
        } catch {}
        return 'buyer';
    };

    // Helper: figure out where to send the user post-auth. OAuth users
    // (Google/Apple) arrive with no phone/shop, so they must complete
    // their profile before reaching the role-specific dashboard.
    const getPostAuthDestination = async (uType: string): Promise<string> => {
        // Inside Telegram's link flow → finish on the profile linking page.
        if (tgLinkIntent()) return '/profile?tglink=1';
        // Direct DB lookup is safer than trusting user_metadata mirrors.
        try {
            const { data: sess } = await supabase.auth.getSession();
            const uid = sess?.session?.user?.id;
            if (uid) {
                const { data: row } = await supabase
                    .from('users')
                    .select('phone, shop, user_type')
                    .eq('id', uid)
                    .maybeSingle();
                const phoneMissing = !row?.phone || String(row.phone).length < 9;
                const effectiveType = row?.user_type || uType;
                const shopMissing = effectiveType === 'seller' && !row?.shop;
                // v17.32 — الأدمنُ لا يُساق إلى «أكمل بياناتك»: الشاشةُ تكتب نوعَ الحساب.
                if (effectiveType !== 'admin' && (phoneMissing || shopMissing)) return '/complete-profile';
            }
        } catch {}
        // v14.28 — الوجهة التي جاء منها الزائر أولى بالعودة من الرئيسية.
        // ترتيبها بعد `complete-profile` عمداً: من لا يملك هاتفاً لا يستطيع
        // الحجز أصلاً، فإعادته إلى العرض تُوقعه في رفضٍ لا يفهمه.
        const back = returnTo.take();
        if (back) return back;
        return uType === 'admin' ? '/admin' : uType === 'seller' ? '/seller' : '/';
    };

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>;
        if (location.hash) {
            logger.info('🔗 AuthRedirector: Hash detected:', location.hash.substring(0, 50) + '...');
            // 🔴 v17.32 — تغييرُ البريد برابطين (`utils/emailChangeLanding.ts`): الأوّلُ لا يُغيّر شيئاً، فيُقال
            //    لصاحبه أن يفتح الآخر — وكان يهبط بلا كلمة فيظنّ التغييرَ تمّ وهو معلّق.
            const landing = emailChangeLanding(location.hash);
            if (landing && emailLandingSaid.current !== location.hash) {
                emailLandingSaid.current = location.hash;
                customAlert(EMAIL_CHANGE_LANDING_TEXT[landing][isRTL ? 0 : 1]);
                if (landing === 'half') history.replace(location.pathname + location.search);
            }
            // 🔴 v14.03 — رابط الاستعادة تجزئته تحوي `access_token` أيضاً، فكان
            // هذا الشرط يبتلعه ويحوّل المستخدم للرئيسية بعد ثانية — قبل أن
            // يُطلب منه تعيين كلمة مرور. هذا هو سبب «الرابط دخّلني مباشرة».
            if (isPasswordRecovery()) {
                logger.info('🔑 مسار إعادة تعيين كلمة المرور — لا تحويل.');
            } else if (location.hash.indexOf('access_token') !== -1 || location.hash.indexOf('type=signup') !== -1 || location.hash.indexOf('type=magiclink') !== -1) {
                timer = setTimeout(async () => {
                    const uType = await getUserType();
                    const dest = await getPostAuthDestination(uType);
                    logger.info('🔄 Redirecting based on hash auth to:', dest);
                    // After magic-link / signup auth, buyers land on the
                    // home feed. Admins/sellers go to their dashboards.
                    // OAuth users with an incomplete profile are funneled
                    // through /complete-profile first (see getPostAuthDestination).
                    history.replace(dest);
                }, 1000);
            }

            if (location.hash.indexOf('error_description') !== -1) {
                const params = new URLSearchParams(location.hash.replace('#', ''));
                const errorDesc = params.get('error_description') || '';
                const decodedError = decodeURIComponent(errorDesc.replace(/\+/g, ' '));
                // v17.32 — المنتهي والمستعمَلُ (أشيعُ الحالتين) يُقال بلغة الواجهة؛ وما سواه يبقى كما يصل.
                customAlert(isExpiredLinkHash(location.hash) ? LINK_EXPIRED_TEXT[isRTL ? 0 : 1]
                    : isRTL ? '⚠️ خطأ في الرابط: ' + decodedError : '⚠️ Link Error: ' + decodedError);
                history.replace('/register');
            }
        }

        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get('access_token') && !isPasswordRecovery()) {
            logger.info('🔗 AuthRedirector: Query access_token detected');
            timer = setTimeout(async () => {
                const uType = await getUserType();
                const dest = await getPostAuthDestination(uType);
                logger.info('🔄 Redirecting based on query auth to:', dest);
                history.replace(dest);
            }, 1000);
        }
        return () => clearTimeout(timer);
    }, [location.hash, history, user, customAlert, isRTL]);

    useEffect(() => {
        if (user) {
            // 🔴 v14.03 — **أول حارس على الإطلاق**: التحقّق من رمز الاستعادة
            // يُنشئ جلسةً، وكل تحويل بعده كان يسحب المستخدم من شاشة تعيين
            // كلمة المرور قبل أن يحفظها. وُضع في v14.02 بعد فحص «الملف ناقص»
            // فكان مستخدمٌ بلا جوال (حساب OAuth مثلاً) يُسحب إلى
            // /complete-profile رغم أنه في منتصف استعادة كلمته.
            //
            // القاعدة: ما دام المستخدم في مسار الاستعادة فلا يحرّكه أحد حتى
            // يحفظ كلمته أو يغادر الشاشة بنفسه.
            if (isPasswordRecovery()) return;

            // While an admin is "browsing as" a target user, skip the
            // profile-completion + register/complete-profile redirects —
            // admin is just observing and must NOT be funneled into editing
            // the target's profile. The exit banner is the way back.
            if (impersonating) return;

            // Telegram link flow: once authenticated inside Telegram, finish
            // linking on the profile page. Other browsers keep their normal
            // landing (the intent flag is only set inside Telegram).
            if (tgLinkIntent()) {
                if (location.pathname !== '/profile') history.replace('/profile?tglink=1');
                return;
            }

            // Detect OAuth users whose profile is missing required fields.
            // Email/password signups never reach this branch with a missing
            // phone — the Register form blocks that. OAuth providers
            // (Google/Apple) hand us email+name but never the Saudi phone
            // or the buyer/seller choice, so funnel them through
            // /complete-profile before granting access to the rest of the
            // app. Once they fill it in, CompleteProfile redirects to the
            // correct landing page.
            const phoneMissing = !user.phone || String(user.phone).length < 9;
            const shopMissing = user.userType === 'seller' && !user.shop;
            // 🔴 v17.32 — والأدمنُ مستثنىً: أدمنٌ بلا جوّال (حسابُ تيليجرام رُقّي مثلاً) كان يُساق إليها على
            //    كلّ مسار، وحفظُها يكتب نوعَ الحساب «مشترٍ» أو «تاجر» فيفقد لوحةَ الإدارة.
            const profileIncomplete = user.userType !== 'admin' && (phoneMissing || shopMissing);
            // 🔴 v17.32 — والحكمُ بالاتّجاهين من صفّ الحساب وحده، لا من الهويّة المتفائلة (`synthetic`): تلك
            //    تُبنى من بيانات الجلسة، وحسابُ تيليجرام لا جوّالَ فيها ⇒ كان يُساق إلى «أكمل بياناتك» عند كلّ
            //    فتحة، ثمّ يُعاد إلى الرئيسية حين يصل صفُّه بجوّاله — فيفقد الصفحةَ التي فتحها (قِيس في متصفّح).
            const rowKnown = !user.synthetic;

            if (rowKnown && profileIncomplete && location.pathname !== '/complete-profile') {
                history.replace('/complete-profile');
                return;
            }

            if (location.pathname === '/register' || (rowKnown && !profileIncomplete && location.pathname === '/complete-profile')) {
                const dest = user.userType === 'admin' ? '/admin'
                           : user.userType === 'seller' ? '/seller'
                           : '/';
                history.replace(dest);
            }
        } else if (isAuthReady) {
            // Only kick to home AFTER auth has resolved. Without this guard,
            // a refresh on /admin or /seller bounces logged-in users to '/'
            // because user is briefly null while the Supabase session loads
            // (the white-screen bug the admin reported).
            if (location.pathname === '/seller' || location.pathname === '/admin') {
                logger.info('🚪 AuthRedirector: Guest on protected route, redirecting to home');
                history.replace('/');
            }
        }
    }, [user, isAuthReady, location.pathname, location.search, history]);

    return null;
};

// v12.48 — بوابة صفحة عروض الموسم: تفتح للعامة خلال النافذة العامة التي
// حددها المالك فقط (public_from → public_to)، وللتجار والأدمن معاينة مبكرة
// خلال نافذة إضافة العروض. خارج ذلك أي رابط قديم يعود للرئيسية بصمت.
const SeasonalGate: React.FC = () => {
    const { platformSettings, platformSettingsReady, user } = useApp();
    // فتح /seasonal برابط مباشر يسبق وصول الإعدادات من الخادم — لا نحكم
    // بالطرد قبل أن نعرف نوافذ الحملة فعلاً (كان يعيد التوجيه خطأً).
    if (!platformSettingsReady) return <RouteFallback />;
    const camp = platformSettings.seasonCampaign;
    const allowed = campaignPublicLive(camp)
        || (campaignSellerOpen(camp) && (user?.userType === 'seller' || user?.userType === 'admin'));
    if (!allowed) {
        return <Redirect to="/" />;
    }
    return <SeasonalOffers />;
};

const UpdateBanner = lazy(() => import('./components/UpdateBanner'));
// v12.35 — mobile-browser «ثبّت التطبيق» recommendation (non-blocking).
const InstallPrompt = lazy(() => import('./components/InstallPrompt'));

// v12.98 — «استعادة موضع التمرير» بمستوى المواقع العالمية (بلاغ ناصر: زر الرجوع كان
// يرمي المتسوّق لأعلى الرئيسية بدل إعادته لمكانه). القاعدة الطبيعية للمتصفحات:
//   • فتح صفحة جديدة (PUSH بمسار مختلف)  → قفزة فورية للأعلى.
//   • رجوع/تقدّم (POP)                    → استعادة الموضع المحفوظ لتلك الصفحة بالضبط.
//   • تغيّر ?query/#hash بنفس المسار       → لا نلمس التمرير (الصفحة تدير تمريرها:
//     تبويبات ?tab= للتاجر، وتمرير تذكرة الإشعار ?barcode= داخل صفحة المنتج).
// نُعطّل استعادة المتصفح الأصلية (scrollRestoration='manual') لنتحكّم نحن بها.
const jumpScroll = (y: number) => {
    try {
        window.scrollTo(0, y);
        if (document.scrollingElement) (document.scrollingElement as HTMLElement).scrollTop = y;
        document.documentElement.scrollTop = y;
        document.body.scrollTop = y;
    } catch { /* ignore */ }
};

// استعادة موضع محفوظ عند الرجوع/التقدّم. الصفحة الهدف (route كسول + بيانات غير
// متزامنة) قد لا يكون ارتفاعها كافياً في أول إطار، فنعيد المحاولة بلطف بضعة أطر
// حتى نصل الموضع أو ينتهي الحدّ (بلا وميض: نُصر على نفس القيمة فقط لا غير).
let restoreToken = 0;
const restoreScroll = (y: number) => {
    const token = ++restoreToken;
    if (!(y > 0)) { jumpScroll(0); return; }
    const startedAt = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    let userMoved = false;
    const onUser = () => { userMoved = true; };
    const opts: AddEventListenerOptions = { passive: true };
    window.addEventListener('wheel', onUser, opts);
    window.addEventListener('touchmove', onUser, opts);
    window.addEventListener('keydown', onUser, opts);
    // v13.07 — نُوقف «scroll anchoring» **مؤقتاً أثناء الاستعادة فقط** حتى لا يزيح
    // المتصفح موضعنا كلما ارتفع محتوى فوق العرض؛ ونعيده بعدها فيبقى التصفّح العادي
    // (نموذج التاجر…) بلا قفزات.
    try { document.documentElement.style.overflowAnchor = 'none'; } catch { /* ignore */ }
    const cleanup = () => {
        window.removeEventListener('wheel', onUser, opts as any);
        window.removeEventListener('touchmove', onUser, opts as any);
        window.removeEventListener('keydown', onUser, opts as any);
        try { document.documentElement.style.overflowAnchor = ''; } catch { /* ignore */ }
    };
    // نُعيد تأكيد الموضع كل إطار حتى نبلغه فعلاً (الصفحة قد ترتفع تدريجياً بعد
    // الرجوع)، ونتوقّف فور الوصول أو عند تمرير المستخدم يدوياً أو بعد سقف ~2ث.
    // نعتمد setTimeout لا requestAnimationFrame: الأخير يتجمّد كلياً عندما يكون
    // التبويب مخفياً (visibility hidden) فلا تُنفَّذ الاستعادة أبداً. الاستعادة قفزة
    // فورية لا رسم متحرّك، فـ setTimeout كافٍ وسلس (ويعمل ظاهراً ومخفياً).
    //
    // مهم: لا نتوقّف عند أول «وصول». الرئيسية تُعاد بناؤها والصور تُحمّل تدريجياً،
    // و«scroll anchoring» في المتصفح يزيح التمرير كلما أُدرج محتوى فوق الموضع — فلو
    // توقفنا مبكراً يتراكم الانزياح بعدنا (كان يعطي +161px ثابتة). لذا نُعيد تأكيد
    // الموضع حتى يثبت فعلاً عدّة تكرارات متتالية (استقرار المحتوى)، أو ينتهي السقف.
    let stable = 0;
    const attempt = () => {
        if (token !== restoreToken || userMoved) { cleanup(); return; }
        jumpScroll(y);
        const cur = window.scrollY || document.documentElement.scrollTop || 0;
        const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        stable = (Math.abs(cur - y) <= 2) ? stable + 1 : 0;
        if (stable >= 6 || now - startedAt > 3000) { cleanup(); return; }
        setTimeout(attempt, 32);
    };
    attempt(); // محاولة أولى فورية (متزامنة داخل layout-effect)
};

/**
 * VisitTracker — يسجّل الزيارة ومصدرها (v14.80).
 *
 * مكوّنٌ مستقلّ لا حشوٌ في `ScrollManager`: مسؤوليّتان مختلفتان، وخلطهما يجعل
 * أي تعديلٍ على إحداهما يمسّ الأخرى. لا يُصيّر شيئاً، ويصمت عند أي فشل.
 */
const VisitTracker: React.FC = () => {
    const location = useLocation();
    useEffect(() => { trackVisit(location.pathname); }, [location.pathname]);
    return null;
};

/**
 * RouteSeo — العنوانُ والوصفُ و`canonical` لكلّ مسار (v16.72).
 *
 * مكوّنٌ مستقلٌّ بجوار `VisitTracker` لا حشوٌ فيه: ذاك يقيس وهذا يصف.
 * 🪤 ويقع **قبل** صفحات العرض والمتجر في ترتيب تشغيل الخطّافات، فـ
 *    `applyPageSeo` فيهما يكتب فوقه عنوانَه الأخصّ — وهو المقصود.
 */
const RouteSeo: React.FC = () => {
    const location = useLocation();
    const isRTL = useApp().language === 'ar';
    useEffect(() => { applyRouteSeo(location.pathname, isRTL); }, [location.pathname, isRTL]);
    return null;
};

const ScrollManager: React.FC = () => {
    const location = useLocation();
    const history = useHistory();
    const prevKeyRef = React.useRef<string>(location.key || 'root');
    const prevPathRef = React.useRef<string>(location.pathname);

    // مرة واحدة: أطفئ استعادة المتصفح الأصلية حتى لا تتضارب مع منطقنا.
    useEffect(() => {
        try { if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'; } catch { /* ignore */ }
    }, []);

    // احفظ موضع تمرير الصفحة **المغادِرة** لحظة بدء الانتقال (history.listen يعمل
    // متزامناً قبل أن يعيد React رسم الصفحة الجديدة وقبل أي تمرير برمجي منّا)، فلا
    // يتلوّث الموضع المحفوظ بقفزة jumpScroll(0) كما كان يحدث مع مستمع scroll مستمر.
    useEffect(() => {
        const unlisten = history.listen(() => {
            scrollPositions.set(prevKeyRef.current, window.scrollY || document.documentElement.scrollTop || 0);
        });
        return unlisten;
    }, [history]);

    // قرار التمرير عند كل انتقال (قبل الرسم عبر layout-effect لتفادي أي وميض).
    React.useLayoutEffect(() => {
        const action = history.action; // 'PUSH' | 'POP' | 'REPLACE'
        const key = location.key || 'root';
        const samePath = prevPathRef.current === location.pathname;
        // عمق السجل داخل التطبيق (لأزرار «الرجوع الذكي») — يُحدَّث لكل انتقال حتى
        // تغيّر ?query (فهو إدخال سجل جديد أيضاً).
        bumpNavDepth(action);
        if (!samePath) {
            if (action === 'POP') restoreScroll(scrollPositions.get(key) ?? 0);
            else jumpScroll(0);   // PUSH/REPLACE لمسار جديد → ابدأ من الأعلى فوراً
        }
        // (تغيّر ?query/#hash بنفس المسار → لا نلمس التمرير؛ الصفحة تديره)
        prevKeyRef.current = key;
        prevPathRef.current = location.pathname;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.key]);

    return null;
};

const App = () => {
    return (
        <Router>
            <ScrollManager />
            <VisitTracker />
            <RouteSeo />
            <AuthRedirector />
            {/* v15.80 — طبقةٌ فوق الجميع لا مسارٌ باسم `/consent`: مسارٌ
                يُتجاوَز بكتابة عنوانٍ آخر، ويُسابق تحويلَ `AuthRedirector`.
                وموضعُها بعده مباشرةً: داخل `Router` (تحتاج التحويلَ عند
                الخروج) وداخل `AppProvider` (تقرأ الجلسةَ والمعاينة). */}
            <ConsentGate />
            <InAppBanner />
            <AuthRecoveryNotice />
            {/* v12.45 — عمق الموسم: عناصر متحركة عبر كامل الصفحة في كل صفحات
                المتسوّق عندما يكون هناك موسم مفعّل (مخفية داخل /admin). */}
            <SeasonFX />
            <Suspense fallback={null}>
                <UpdateBanner />
                <InstallPrompt />
            </Suspense>
            <div className="app-container">
                <Suspense fallback={<RouteFallback />}>
                    <Switch>
                        <Route exact path="/" component={Home} />
                        <Route path="/register" component={Register} />
                        <Route path="/complete-profile" component={CompleteProfile} />
                        <Route path="/seller" component={SellerDashboard} />
                        <Route path="/admin" component={AdminDashboard} />
                        <Route path="/subscription" component={Subscription} />
                        <Route path="/contests" component={Contests} />
                        <Route path="/favorites" component={Favorites} />
                        {/* v14.92 — «شكواي»: لم تكن هناك شاشةٌ تعرض للمستخدم شكاواه ولا ردودها. */}
                        <Route path="/complaints" component={MyComplaints} />
                        <Route path="/store/:id" component={StoreDetails} />
                        <Route path="/nearby" component={Nearby} />
                        <Route path="/bookings" component={Bookings} />
                        <Route path="/booking/:barcode" component={BookingReceipt} />
                        <Route path="/deals" component={DealsList} />
                        <Route path="/deal/:id" component={DealDetails} />
                        <Route path="/profile" component={Profile} />
                        <Route path="/notifications" component={Notifications} />
                        <Route path="/seasonal" component={SeasonalGate} />
                        {/* Legal + informational pages (lazy-loaded, SEO indexable) */}
                        <Route path="/terms"   component={Terms} />
                        <Route path="/privacy" component={Privacy} />
                        <Route path="/refund"  component={Refund} />
                        <Route path="/about"   component={About} />
                        <Route path="/contact" component={Contact} />
                        <Route path="/faq"     component={FAQ} />
                        {/* v15.56 — رابطٌ عامّ لحذف الحساب: شرطٌ صريح في سياسة
                            قوقل بلاي (يُعلَن في «أمان البيانات») ولا يكفي عنه
                            الزرُّ داخل «حسابي». */}
                        <Route path="/delete-account" component={DeleteAccount} />
                        {/* 🔄 Unified Redirects for v7.2 */}
                        <Route path="/dashboard">
                            <Redirect to="/seller" />
                        </Route>
                        {/* PWA users whose manifest pointed at /index.html
                            (start_url before v11.6) still hit that URL when
                            launching the installed app from the home screen.
                            Vercel's rewrite skips paths ending in an
                            extension, so without this redirect React Router
                            sees `/index.html` as an unknown route and
                            renders NotFound. */}
                        <Route path="/index.html">
                            <Redirect to="/" />
                        </Route>
                        {/* 404 catch-all — previously redirected silently to /
                            which confused SEO crawlers (every URL returned 200).
                            Now any unknown route renders NotFound. */}
                        <Route component={NotFound} />
                    </Switch>
                    {/* v15.74 — تذييلٌ عامّ: لم يكن للوثائق القانونيّة طريقٌ
                        ثابتٌ من أيّ صفحة، ومراجعُ المتجر والجهةُ الرقابيّة
                        يبحثان عنه أوّلاً. ويُخفي نفسَه في /admin و/seller.

                        🔴 v15.84 (بلاغُ ناصر) — **وموضعُه داخل حدّ التعليق
                        لا بعده.** كان خارجَه بحدٍّ خاصٍّ به، فيُرسم بينما
                        حزمةُ الصفحة ما زالت تُحمَّل: قِيس على الإنتاج عند
                        ٢٤٨ م.ث أن الشاشة لا تحمل غير **نصّ التذييل وحده**
                        (١٩٧ محرفاً) فوق الدوّارة، ثم قفز التذييلُ ٤٢٠٠٠
                        بكسل لأسفل عند وصول الصفحة عند ١٤٠٦ م.ث.
                        وهو نفسُ عيب «ماني مسجّل»: سطحٌ يُعلن حالةً مستقرّة
                        قبل أن تُعرف. وداخلَ الحدّ يُرسمان معاً أو لا يُرسم
                        أيٌّ منهما. */}
                    <SiteFooter />
                </Suspense>
            </div>
        </Router>
    );
};

export default App;
