/**
 * capacitor.config.ts — تطبيقا المتجرين (v15.58)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **لماذا تُحزَم الواجهةُ محلياً ولا يُفتح الموقعُ من الشبكة** (أهمُّ قرارٍ هنا):
 *    Capacitor يسمح بالأمرين — `server.url` يجعل التطبيقَ يعرض
 *    `https://www.takisa.net` مباشرةً، وهو أسهلُ ويحدَّث بلا نشرٍ في المتجر.
 *    لكنّه **بالضبط ما يرفضه البند ٤٫٢ عند أبل** («الحدُّ الأدنى من
 *    الوظائف»): تطبيقٌ ليس إلا موقعاً مُغلَّفاً يُرفض رفضاً معروفاً متكرّراً.
 *    ⇒ `webDir: 'dist'` بلا `server.url`: الحزمةُ داخل التطبيق، والطلباتُ
 *      وحدها تذهب إلى `api.takisa.net`. وهذا يعني أيضاً أن أوّلَ إطارٍ يُرسم
 *      بلا شبكة، وأن التطبيق يعمل جزئياً بلا اتّصال.
 *
 * 🪤 واسمُ المشروع لاتينيّ (`TAKI`) عمداً: اسمُ مشروع Xcode وGradle يدخل في
 *    مساراتِ ملفّاتٍ وأسماءِ أهداف، والعربيُّ فيها مصدرُ أعطالٍ لا طائلَ منها.
 *    **والاسمُ الظاهر للمستخدم عربيٌّ** — يُضبط في `Info.plist`
 *    (`CFBundleDisplayName`) و`strings.xml` (`app_name`)، ويُترجَم في المتجرين.
 *
 * 🪤 و`androidScheme: 'https'` إلزاميّ لا تجميل: بـ`http` يرفض أندرويدُ
 *    الحديث تخزينَ الكوكيز الآمنة ويعطّل خصائصَ تشترط سياقاً آمناً
 *    (الموقع · الكاميرا · العاملُ الخدميّ) — فتنكسر نصفُ المنصّة بصمت.
 */

import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
    appId: 'net.takisa.app',
    appName: 'TAKI',
    webDir: 'dist',

    // سياقٌ آمن في المنصّتين: `https://localhost` على أندرويد،
    // و`capacitor://localhost` على آيفون (الافتراضيّ هناك).
    android: { allowMixedContent: false },
    server: {
        androidScheme: 'https',
        // 🪤 ولا `cleartext`: أيُّ طلبٍ غيرِ مشفَّر يُرفض — والمنصّةُ كلُّها HTTPS.
        cleartext: false,
    },

    ios: {
        // آيفون: الخلفيةُ تحت شريط الحالة تتبع ثيم الموقع (نيفي #0f172a).
        backgroundColor: '#0f172a',
        contentInset: 'always',
        limitsNavigationsToAppBoundDomains: false,
    },

    plugins: {
        SplashScreen: {
            /**
             * 🔴 **v16.78 — سببُ رفضِ أبل، وهذا السطرُ بعينه.**
             *    رفضُ ٧ ديسمبر ٢٠٢٦، البند 2.1(a): «We were unable to access the
             *    app because your app **launched into a non-interactive splash
             *    screen**» — على iPad Air 11″ (M3) وiPhone 17 Pro Max،
             *    iPadOS 27.2.1 وiOS 27.3.
             *
             *    كان `launchAutoHide: false` والإخفاءُ موكولاً إلى الكود وحده.
             *    وفي `initNative` يسبق الإخفاءَ `await StatusBar.setStyle(...)`
             *    داخل `try/catch` — و`try/catch` يمسك **الخطأ** لا **التعلّق**:
             *    نداءُ إضافةٍ لا يُرجع جواباً على نظامٍ جديد يوقف السطرَ إلى
             *    الأبد، فلا يُنفَّذ الإخفاءُ ولا يرى المراجعُ إلا شاشةَ بدء.
             *
             * 🔴 **والقاعدةُ المستخلَصة: شاشةُ البدء تفشل مفتوحةً لا مغلقة.**
             *    `true` مع مدّةٍ قصيرة ⇒ تختفي **ولو لم يعمل سطرُ جافاسكربت
             *    واحد**. والإخفاءُ من الكود يبقى مساراً سريعاً يسبقها عادةً،
             *    لا شرطاً لظهور التطبيق. و`hide()` على شاشةٍ مخفيّةٍ لا أثرَ له.
             * 🪤 و`scripts/check-splash-failopen.js` يرفض عودةَ `false`.
             */
            launchAutoHide: true,
            launchShowDuration: 2000,
            launchFadeOutDuration: 220,
            // 🔴 v16.51 — خلفيةُ البدء بيضاءُ كلون الهويّة الجديد. والصورةُ
            //    نفسُها لها فرعان: `splash.png` أبيض و`splash-dark.png` داكن
            //    (أندرويد يختار `drawable-night-*`، وآيفون `appearances` في
            //    `Splash.imageset`) — فهذا اللونُ خلفيّةُ ما لا تغطّيه الصورة.
            backgroundColor: '#FFFFFF',
            androidScaleType: 'CENTER_CROP',
            showSpinner: false,
            splashFullScreen: true,
            splashImmersive: false,
        },
        StatusBar: {
            style: 'DARK',              // أيقوناتٌ فاتحة فوق الشريط الداكن
            backgroundColor: '#0f172a',
            overlaysWebView: false,
        },
        PushNotifications: {
            // الصوتُ والشارةُ والتنبيهُ — والإذنُ يُطلب بزرٍّ صريح لا عند الفتح
            // (قاعدةٌ قائمة في المنصّة منذ v14.13).
            presentationOptions: ['badge', 'sound', 'alert'],
        },
        Keyboard: { resize: 'native' },
    },
};

export default config;
