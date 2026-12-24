/**
 * capacitor.ts — جسرُ التطبيق الأصليّ (v15.58)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **كلُّ استيرادٍ هنا ديناميكيّ (`await import`) بلا استثناء.** الموقعُ
 *    يُحمَّل في متصفّحٍ لا يعرف Capacitor، وحزمةُ الدخول عند ٦٣٧ ك.ب من سقف
 *    ٧٦٠ — فاستيرادٌ ساكنٌ واحد يُدخل إضافاتِ المنصّتين في حزمة **كل زائر**
 *    ويكسر ميزانيّةَ الحزم (ودرسُ `@sentry/react` في v14.84 بعينه).
 *    و`isNative()` وحدها متزامنةٌ لأنها تقرأ كائناً يحقنه الجسرُ الأصليّ.
 *
 * 🪤 ولا يُفترض وجودُ إضافةٍ لأنها في `package.json`: البناءُ للويب لا يضمّها،
 *    وجهازٌ قديمٌ قد يفشل تحميلُها. كلُّ نداءٍ هنا داخل `try` يرتدّ بهدوء إلى
 *    سلوك الويب — فالتطبيقُ يعمل بالكامل حتى لو سقطت كلُّ الإضافات.
 */

type Platform = 'ios' | 'android' | 'web';

/**
 * المخطَّطُ المخصَّص الذي تعود به عمليّاتُ المصادقة إلى التطبيق.
 * 🔴 **ثلاثُ نسخٍ يجب أن تتّفق**، وتغييرُ واحدةٍ وحدَها يكسر الدخولَ بصمت:
 *    • `ios/App/App/Info.plist` → `CFBundleURLSchemes`
 *    • `android/app/src/main/res/values/strings.xml` → `custom_url_scheme`
 *    • هذا السطر.
 * 🪤 وكان المخطَّطُ **معلَناً في المنصّتين ولا يذكره سطرٌ واحدٌ من TypeScript**
 *    (قِيس: `grep -rn 'net.takisa.app' src/` ⇒ صفر). والعودةُ كانت تُطلب إلى
 *    `window.location.origin` — وهو `capacitor://localhost` داخل آيفون و
 *    `https://localhost` داخل أندرويد، أي عنوانٌ لا يستطيع أيُّ متصفّحٍ
 *    خارجيٍّ ولا أيُّ مزوّدِ هويّةٍ الوصولَ إليه.
 */
export const NATIVE_AUTH_SCHEME = 'net.takisa.app';
export const NATIVE_AUTH_REDIRECT = `${NATIVE_AUTH_SCHEME}://auth/callback`;

interface CapGlobal {
    isNativePlatform?: () => boolean;
    getPlatform?: () => Platform;
}

const cap = (): CapGlobal | undefined => (globalThis as any).Capacitor;

/** هل نحن داخل التطبيق المنشور في المتجر؟ (متزامنة — تُستعمل في التصيير) */
export const isNative = (): boolean => {
    try { return cap()?.isNativePlatform?.() === true; } catch { return false; }
};

export const nativePlatform = (): Platform => {
    try { return cap()?.getPlatform?.() ?? 'web'; } catch { return 'web'; }
};

/** يُنفَّذ مرّةً واحدة عند الإقلاع — ولا يُنادى في الويب إطلاقاً. */
export async function initNative(opts: {
    onDeepLink: (path: string) => void;
    onBack: () => boolean;      // تُرجع true إن ابتلعت الضغطة
    /** عودةُ مصادقةٍ على المخطَّط المخصَّص — يُمرَّر جسمُ التجزئة أو الاستعلام. */
    onAuthReturn: (fragment: string) => void;
}): Promise<void> {
    if (!isNative()) return;

    /**
     * ── شاشةُ البدء — **أوّلُ سطرٍ، ولا `await` قبله إطلاقاً** ──────────────
     * 🔴 v16.78 — هنا كان سببُ رفضِ أبل (البند 2.1(a)، ٧ ديسمبر ٢٠٢٦):
     *    «your app launched into a non-interactive splash screen».
     *    كان إخفاءُ الشاشة **بعد** `await StatusBar.setStyle(...)`. وذاك داخل
     *    `try/catch` — لكنّ `try/catch` يمسك **الخطأ** لا **التعلّق**: نداءٌ
     *    لا يُرجع جواباً يوقف الدالّةَ عند `await` فلا يُبلَغ الإخفاءُ أبداً،
     *    ومع `launchAutoHide: false` تبقى الشاشةُ إلى الأبد.
     * 🪤 والتعليقُ القديم كان يقول إنه «في `finally`» — **ولم يكن**. وصفُ
     *    النيّة في تعليقٍ لا ينفّذها الكود.
     * 🪤 ولا تُنتظر الاستيرادةُ بـ`await` في المسار الرئيسيّ: تُفصل في وعدٍ
     *    مستقلّ، فلو تعلّقت لم تمنع ما بعدها.
     */
    void (async () => {
        try {
            const { SplashScreen } = await import('@capacitor/splash-screen');
            await SplashScreen.hide({ fadeOutDuration: 220 });
        } catch { /* الإعدادُ يُخفيها تلقائياً على أيّ حال */ }
    })();

    // ── شريطُ الحالة ──────────────────────────────────────────────────────
    // 🪤 ولا `await` عارٍ بعد اليوم: نداءُ إضافةٍ يتعلّق كان يوقف كلَّ ما بعده.
    //    يُسابَق بمهلةٍ قصيرة، فأسوأُ حالاته تأخيرٌ لا شلل.
    const withTimeout = <T,>(p: Promise<T>, ms = 3000): Promise<T | null> =>
        Promise.race([p.then(v => v as T | null), new Promise<null>(r => setTimeout(() => r(null), ms))]);
    try {
        const { StatusBar, Style } = await withTimeout(import('@capacitor/status-bar')) as any || {};
        if (StatusBar) {
            await withTimeout(StatusBar.setStyle({ style: Style.Dark }));
            // 🔴 v17.30 — لونُ الشريط **في `capacitor.config.ts` وحده** للمنصّتين.
            //    كان هنا نداءُ `setBackgroundColor('#1e293b')` لأندرويد وحده
            //    (v17.11)، وآيفون بقي على لون الإعداد الأغمق — والإضافةُ في
            //    آيفون تُعيد لونَ الإعداد عند كلّ `viewDidAppear` فتمحو أيَّ
            //    لونٍ يُضبط من هنا. فصُحّح الإعدادُ نفسُه، وسقط النداءُ المكرَّر.
        }
    } catch { /* شريطُ حالةٍ غيرُ مضبوط لا يمنع التطبيق */ }

    // ── زرُّ الرجوع في أندرويد ─────────────────────────────────────────────
    // 🔴 بلا هذا المعالج يُغلق زرُّ الرجوع **التطبيقَ كلَّه** من أيّ شاشة —
    //    وهو أوّلُ ما يلاحظه المستخدم وأسرعُ سببٍ لتقييمٍ بنجمة.
    try {
        const { App } = await import('@capacitor/app');
        await App.addListener('backButton', ({ canGoBack }) => {
            if (opts.onBack()) return;              // ابتلعتها الشاشة (نافذةٌ مفتوحة)
            if (canGoBack) window.history.back();
            else void App.exitApp();                // الجذرُ وحده يُغلق التطبيق
        });

        // ── الروابطُ العميقة وعودةُ المصادقة ──────────────────────────────
        // 🔴 **المخطَّطُ يُفحص أوّلاً، لا المضيف.** كان الشرطُ الوحيدُ هنا
        //    `hostname` ينتهي بـ`takisa.net`، و`net.takisa.app://auth/callback`
        //    مضيفُه `auth` (قِيس بـ`new URL`) — فكانت كلُّ عودةِ مصادقةٍ
        //    **تُسقط بلا سجلٍّ ولا فرعِ else**.
        // 🪤 ولا يكفي تمريرُ المسار: supabase-js يقرأ رموزَ العنوان **مرّةً
        //    واحدةً داخل `_initialize()`** عند إنشاء العميل، فتجزئةٌ تصل
        //    بعد ذلك خاملةٌ تماماً ⇒ يلزم `setSession` صريحة.
        await App.addListener('appUrlOpen', ({ url }) => {
            try {
                const u = new URL(url);
                if (u.protocol === `${NATIVE_AUTH_SCHEME}:`) {
                    opts.onAuthReturn(u.hash || u.search);
                    // ورقةُ المتصفّح داخل التطبيق تُغلق بنفسها، وإلّا بقيت
                    // فوق الشاشة بعد نجاح الدخول فيظنّ المستخدمُ أنه فشل.
                    void (async () => {
                        try {
                            const { Browser } = await import('@capacitor/browser');
                            await Browser.close();
                        } catch { /* لا ورقةَ مفتوحة */ }
                    })();
                    return;
                }
                if (/(^|\.)takisa\.net$/i.test(u.hostname)) {
                    opts.onDeepLink(u.pathname + u.search + u.hash);
                }
            } catch { /* رابطٌ مشوّه يُتجاهل */ }
        });
    } catch { /* لا شيء */ }

    // ── وثائقُنا بتبويبٍ جديد: لا تبويبَ في التطبيق (v17.39) ──────────────
    try {
        const { openSiteLinksAbove } = await import('./siteLinks');
        openSiteLinksAbove(openExternal);
    } catch { /* تبقى الروابطُ كما هي */ }

    // ── لوحةُ المفاتيح: لا تُغطّي الحقلَ المركَّز ─────────────────────────
    try {
        const { Keyboard } = await import('@capacitor/keyboard');
        await Keyboard.setAccessoryBarVisible({ isVisible: true });
    } catch { /* الإضافةُ اختيارية */ }
}

/** اهتزازةٌ خفيفة عند نجاح المسح أو تأكيد الحجز. */
export async function tapFeedback(kind: 'light' | 'success' | 'error' = 'light'): Promise<void> {
    if (!isNative()) return;
    try {
        const { Haptics, ImpactStyle, NotificationType } = await import('@capacitor/haptics');
        if (kind === 'light') await Haptics.impact({ style: ImpactStyle.Light });
        else if (kind === 'success') await Haptics.notification({ type: NotificationType.Success });
        else await Haptics.notification({ type: NotificationType.Error });
    } catch { /* الاهتزازُ تحسينٌ لا وظيفة */ }
}

/**
 * مسحُ باركود بالماسح الأصليّ (ML Kit).
 * 🔴 وهذه **القيمةُ الأصليّة الأوضح** في التطبيق: الماسحُ في الويب يفكّ
 *    الصورةَ برمجياً (`jsQR`) إطاراً بإطار — بطيءٌ في الضوء الخافت وداخل
 *    المتاجر. والأصليُّ مُسرَّعٌ بالعتاد ويقرأ صيغاً أكثر.
 * تُرجع `null` إن ألغى المستخدم، و`undefined` إن تعذّر الماسحُ الأصليّ
 * (فيرتدّ المنادي إلى ماسح الويب — لا يُترك بلا وسيلة).
 */
export async function scanBarcodeNative(): Promise<string | null | undefined> {
    if (!isNative()) return undefined;
    try {
        const { BarcodeScanner, BarcodeFormat } = await import('@capacitor-mlkit/barcode-scanning');

        // 🪤 وأندرويد يُنزّل وحدةَ ML Kit من خدمات قوقل عند أوّل استعمال —
        //    فيجب التأكّد من توفّرها، وإلّا فشل المسحُ بخطأٍ غامض.
        if (nativePlatform() === 'android') {
            const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
            if (!available) await BarcodeScanner.installGoogleBarcodeScannerModule();
        }

        const perm = await BarcodeScanner.requestPermissions();
        if (perm.camera !== 'granted' && perm.camera !== 'limited') return null;

        const { barcodes } = await BarcodeScanner.scan({
            formats: [BarcodeFormat.QrCode, BarcodeFormat.Code128, BarcodeFormat.Ean13],
        });
        if (!barcodes.length) return null;
        await tapFeedback('success');
        return barcodes[0].rawValue ?? null;
    } catch {
        return undefined;    // ارتدادٌ معلَن إلى ماسح الويب
    }
}

/**
 * نتيجةُ تسجيلِ الإشعارات.
 * • `granted`     — وصل رمزُ الجهاز فعلاً وحُفظ.
 * • `denied`      — رفض المستخدمُ الإذن.
 * • `no-token`    — أُذن ولم يصل رمزٌ (جسرٌ مفقود · بلا Firebase · بلا شبكة).
 * • `unavailable` — لا منصّةَ أصليّة أو سقطت الإضافة.
 */
export type NativePushResult = 'granted' | 'denied' | 'no-token' | 'unavailable';

/**
 * تسجيلُ الجهاز للإشعارات الأصليّة (APNs / FCM).
 * 🔴 ولماذا هذا لا يُغني عنه Web Push: آيفون لا يُسلّم Web Push إلا لتطبيقٍ
 *    **مثبَّتٍ من المتصفّح**، ولا يُسلّمه إطلاقاً داخل تطبيقٍ من المتجر.
 *    فالإشعاراتُ في تطبيق أبل تمرّ بـAPNs حصراً.
 * 🪤 والإذنُ يُطلب **بزرٍّ صريح** لا عند الإقلاع — قاعدةٌ قائمة في المنصّة
 *    منذ v14.13، وأبل ترفض طلبَ الإذن بلا سياق.
 */
export async function registerNativePush(
    save: (token: string, platform: 'ios' | 'android') => Promise<void>,
): Promise<NativePushResult> {
    if (!isNative()) return 'unavailable';
    try {
        const { PushNotifications } = await import('@capacitor/push-notifications');
        let perm = await PushNotifications.checkPermissions();
        if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
            perm = await PushNotifications.requestPermissions();
        }
        if (perm.receive !== 'granted') return 'denied';

        const platform = nativePlatform() === 'ios' ? 'ios' : 'android';

        // 🔴 **ينتظر الرمزَ، لا الإذن.** كان هنا `return 'granted'` بعد
        //    `register()` مباشرةً — فتقول الواجهةُ «✅ تم تفعيل الإشعارات»
        //    وقد لا يوجد رمزُ جهازٍ إطلاقاً. و«نجاحٌ واثقٌ كاذب» أغلى من
        //    فجوةٍ ظاهرة: لا أحدَ يبحث عن عيبٍ أُعلن إصلاحُه.
        const token = await new Promise<string | null>((resolve) => {
            let done = false;
            const finish = (v: string | null) => { if (!done) { done = true; resolve(v); } };
            // 🪤 ويُسجَّل المستمعان **قبل** `register()`: الرمزُ قد يصل في
            //    نفس الدورة على جهازٍ سجّل سابقاً، فمستمعٌ يُضاف بعدها يفوته.
            void PushNotifications.addListener('registration', (t) => finish(t.value));
            void PushNotifications.addListener('registrationError', () => finish(null));
            void PushNotifications.register().catch(() => finish(null));
            // مهلةٌ قصوى: APNs/FCM قد يصمتان تماماً (بلا شبكة، أو جسرُ
            // AppDelegate مفقود) — وبلا مهلةٍ يبقى الزرُّ «جاري…» إلى الأبد.
            setTimeout(() => finish(null), 12000);
        });

        if (!token) return 'no-token';
        await save(token, platform);
        return 'granted';
    } catch {
        return 'unavailable';
    }
}

/** فتحُ رابطٍ خارجيّ (بوّابةُ الدفع) في متصفّحٍ داخل التطبيق لا خارجه. */
export async function openExternal(url: string): Promise<boolean> {
    if (!isNative()) return false;
    try {
        const { Browser } = await import('@capacitor/browser');
        await Browser.open({ url, presentationStyle: 'popover', toolbarColor: '#0f172a' });
        return true;
    } catch { return false; }
}

/** إغلاقُ المتصفّح الداخليّ بعد أن يتمّ الدفع — فلا يبقى التاجرُ في ورقةٍ انتهت. */
export async function closeExternal(): Promise<void> {
    try {
        const { Browser } = await import('@capacitor/browser');
        await Browser.close();
    } catch { /* مغلقٌ أصلاً */ }
}

/** يُبلّغ حين يُغلق المستخدمُ المتصفّحَ الداخليّ بنفسه. يُرجع دالّةَ إلغاء. */
export async function onExternalClosed(cb: () => void): Promise<() => void> {
    try {
        const { Browser } = await import('@capacitor/browser');
        const h = await Browser.addListener('browserFinished', cb);
        return () => { try { void h.remove(); } catch { /* ignore */ } };
    } catch { return () => { /* لا مستمعَ */ }; }
}

/** مشاركةٌ أصليّة (ورقةُ المشاركة في النظام) بدل نسخِ الرابط. */
export async function shareNative(title: string, text: string, url: string): Promise<boolean> {
    if (!isNative()) return false;
    try {
        const { Share } = await import('@capacitor/share');
        await Share.share({ title, text, url, dialogTitle: title });
        return true;
    } catch { return false; }
}
