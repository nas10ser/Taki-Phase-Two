/**
 * pushService — اشتراك إشعارات الجوّال (Web Push) — v14.13
 * ═══════════════════════════════════════════════════════════════════════════
 * الإرسال يتم على الخادم: مشغّل `tr_notification_push` على جدول `notifications`
 * ينادي دالة `send-push` التي تُرسل لكل أجهزة صاحب الإشعار.
 *
 * 🪤 ما أُصلح هنا (v14.13):
 *   ١) **الإذن كان يُطلب لحظة فتح التطبيق** مقابل لا شيء يراه المستخدم — وهو
 *      أسوأ وقت لطلبه: أغلب الناس يرفضون، والرفض على الويب شبه نهائي (لا
 *      يُعاد السؤال). صار الطلب بزرٍّ صريح بعد أول حجز ناجح، حين يكون للإشعار
 *      معنى واضح: «طلبك جاهز» و«مندوبك انطلق».
 *   ٢) **تسجيل عامل الخدمة كان مربوطاً بطلب الإذن** — انتقل إلى `sw-cleanup`
 *      فصار يعمل دائماً بلا سؤال.
 *   ٣) **المفتاح العام كان يُنتظر من متغيّر بناء** لم يُضبط قط، فكانت الدالة
 *      تخرج صامتة. صار يُقرأ من `platform_settings.vapid_public_key` لحظياً —
 *      لا خطوة بناء ولا متغيّر بيئة على Vercel.
 *
 * v17.39 — **الإذنُ مرّةً، والباقي من تلقاء نفسه** (أمرُ ناصر: «المفروض تتفعل تلقائيا»):
 *   • من أذِن لا يُسأل ثانيةً: `ensure` تُجدّد اشتراكَ جهازه وتربطه بصاحب الجلسة عند كلّ
 *     فتحٍ وبعد كلّ دخول. 🔴 كان الخروجُ يُلغي الاشتراكَ ولا يُعيده الدخولُ بعده: تتوقّف
 *     الإشعاراتُ على الجهاز بصمتٍ وإذنُه قائم. (والمتصفّحاتُ لا تطلب ضغطةً لمن أذِن —
 *     `PushManager::subscribe` في WebKit تشترطها حين يكون الإذنُ لم يُسأل عنه وحده.)
 *   • والسؤالُ الأوّل لا يكون إلّا بضغطة: هكذا تشترط المتصفّحات.
 *   • وداخل تطبيق المتجر لا Web Push أصلاً ⇒ لا تُعرض دعوةٌ إليه: كان الآيفون يُقال له
 *     «ثبّت تاكي من سفاري» وهو يستعمل تاكي المثبَّت (قِيس في المتصفّح ٢٤ ديسمبر ٢٠٢٦).
 *
 * v17.40 — وللتطبيقين قناتُهما (أبل وجوجل) في `native/devicePush.ts`، تُنادى من هنا وحده: من ينادي
 *   `ensure` و`unsubscribe` لا يعرف أين يعمل.
 */

import { supabase } from './supabaseClient';
import { logger } from '../utils/logger';
import { isNative } from '../native/capacitor';

/** أيحتاج هذا الجهازُ شيئاً من صاحبه كي تصله الإشعارات؟ — تقودُ ما يُعرض له. */
export type PushState =
    | 'unsupported'     // متصفّح بلا Push، أو تطبيقُ المتجر (تتولّاه قناتُه بلا بطاقة)
    | 'app-denied'      // تطبيقُ المتجر وإشعاراتُه مغلقةٌ في إعدادات الجوّال
    | 'ios-needs-install' // آيفون: لا إشعارات إلا بعد «إضافة إلى الشاشة الرئيسية»
    | 'denied'          // المستخدم رفض — لا يُعاد السؤال، يُفتح من إعدادات المتصفّح
    | 'off'             // لم يُسأل بعد: تلزمه ضغطة
    | 'on';             // الإذنُ قائم — والاشتراكُ تتولّاه `ensure`

let _vapidCache = '';

/**
 * المفتاح العام من القاعدة (عامٌّ بطبيعته — المتصفّح يحتاجه ليشترك).
 * 🪤 وما تعذّرت قراءتُه لا يُحفظ جواباً: كان انقطاعٌ لحظةَ الضغطة يُفشل كلَّ ضغطةٍ بعده حتى يُغلق الموقع.
 */
async function vapidKey(): Promise<string> {
    if (!_vapidCache) {
        const { data } = await supabase
            .from('platform_settings').select('value').eq('key', 'vapid_public_key').maybeSingle();
        if (typeof data?.value === 'string') _vapidCache = data.value;
    }
    return _vapidCache;
}

const urlBase64ToUint8Array = (b64: string): Uint8Array => {
    const padding = '='.repeat((4 - (b64.length % 4)) % 4);
    const base64 = (b64 + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
};

const arrayBufferToBase64 = (buf: ArrayBuffer | null): string => {
    if (!buf) return '';
    const bytes = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
};

const isIOS = (): boolean =>
    typeof navigator !== 'undefined' &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && (navigator as any).maxTouchPoints > 1));

/** التطبيق مثبَّت على الشاشة الرئيسية؟ شرطٌ لا مفرّ منه لإشعارات آيفون. */
const isStandalone = (): boolean => {
    if (typeof window === 'undefined') return false;
    return (window.navigator as any).standalone === true
        || window.matchMedia?.('(display-mode: standalone)').matches === true;
};

/** لا يُسجِّل عاملاً جديداً — التسجيل مسؤولية `sw-cleanup` وحدها. */
async function getRegistration(): Promise<ServiceWorkerRegistration | null> {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
    try {
        return (await navigator.serviceWorker.getRegistration('/')) || null;
    } catch {
        return null;
    }
}

/**
 * عاملٌ **مفعَّل** — الاشتراكُ بلا عاملٍ مفعَّل يُرفض.
 * 🪤 و`ready` لا تُحسم أبداً حين لا عاملَ إطلاقاً ⇒ بسقف، وإلّا بقي الزرُّ «جارٍ التفعيل…».
 */
const READY_CAP_MS = 10_000;
async function activeRegistration(): Promise<ServiceWorkerRegistration | null> {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
    return Promise.race([
        navigator.serviceWorker.ready.catch(() => null),
        new Promise<null>((resolve) => { setTimeout(() => resolve(null), READY_CAP_MS); }),
    ]);
}

/** `taken`: عنوانُ هذا الجهاز مسجَّلٌ باسم حسابٍ آخر (ترفض سياسةُ الجدول تحويلَه). */
type Saved = 'saved' | 'taken' | 'failed';

/** يكتب/يحدّث صفّ الاشتراك باسم صاحب الجلسة. */
async function persist(sub: PushSubscription, userId: string): Promise<Saved> {
    const json = sub.toJSON?.() as any;
    const endpoint = json?.endpoint || (sub as any).endpoint;
    const p256dh = json?.keys?.p256dh || arrayBufferToBase64(sub.getKey?.('p256dh') || null);
    const auth = json?.keys?.auth || arrayBufferToBase64(sub.getKey?.('auth') || null);
    if (!endpoint || !p256dh || !auth) return 'failed';

    // ⚠️ الكتابة تُرجع خطأً يجب فحصه — زرٌّ صامت يقول «تم» وهو لم يتم
    // هو بالضبط ما يجعل المستخدم ينتظر إشعاراً لن يصل.
    const { error } = await supabase.from('push_subscriptions').upsert({
        user_id: userId,
        endpoint,
        p256dh,
        auth,
        user_agent: navigator.userAgent.slice(0, 240),
        last_used_at: new Date().toISOString(),
    }, { onConflict: 'endpoint' });
    if (error) {
        logger.warn('Push subscription upsert failed:', error.message);
        return error.code === '42501' ? 'taken' : 'failed';
    }
    return 'saved';
}

/** إلغاءُ الخروج الذي ما زال يعمل: دخولٌ يتبعه فوراً ينتظره، وإلّا ألغى اشتراكَ الداخل. */
let leaving: Promise<void> | null = null;

/** قناةُ تطبيقَي المتجرين. */
const inApp = () => import('../native/devicePush');
/** آخرُ جوابٍ من الجوّال (`status` متزامنة، وسؤالُه ليس كذلك — وقد ينتظر ضغطةَ صاحبه). */
let appDenied = false;
const watchers = new Set<() => void>();

/** يشترك إن لم يكن مشتركاً، ويربط الجهازَ بصاحب الجلسة. الإذنُ ممنوحٌ قبل النداء. */
async function connect(userId: string): Promise<boolean> {
    if (leaving) await leaving;
    const reg = await activeRegistration();
    if (!reg) return false;

    const old = await reg.pushManager.getSubscription();
    if (old) {
        const saved = await persist(old, userId);
        if (saved !== 'taken') return saved === 'saved';
        // خروجُ الحساب السابق لم يبلغ الخادم (بلا شبكة) ⇒ إشعاراتُه ما زالت تصل إلى هذا
        // الجهاز ولا تصله إشعاراتُ الداخل. عنوانٌ جديدٌ يُميت القديمَ ويُصلح الاثنين.
        await old.unsubscribe();
    }

    const key = await vapidKey();
    if (!key) { logger.warn('VAPID public key missing — push disabled'); return false; }
    try {
        const sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(key) as unknown as BufferSource,
        });
        return (await persist(sub, userId)) === 'saved';
    } catch (e) {
        logger.warn('Push subscribe failed:', (e as any)?.message || e);
        return false;
    }
}

export const pushService = {
    /** ماذا نعرض للمستخدم على هذا الجهاز تحديداً؟ */
    status: (): PushState => {
        if (typeof window === 'undefined') return 'unsupported';
        if (isNative()) return appDenied ? 'app-denied' : 'unsupported';
        // آيفون لا يوصّل إشعاراً إلا للتطبيق المثبَّت — قوله صراحةً أفضل من صمت.
        if (isIOS() && !isStandalone()) return 'ios-needs-install';
        if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported';
        if (Notification.permission === 'denied') return 'denied';
        return Notification.permission === 'granted' ? 'on' : 'off';
    },

    /**
     * السؤالُ الأوّل — يُنادى **من ضغطة زرّ صريحة فقط**: يطلب الإذن ثمّ يشترك ويحفظ.
     * يُرجع الحالة النهائية كي يعرض المتّصل الرسالة الصحيحة.
     */
    enable: async (userId: string): Promise<PushState> => {
        const pre = pushService.status();
        if (pre !== 'off' && pre !== 'on') return pre;
        if (pre === 'off') {
            let perm: NotificationPermission;
            try { perm = await Notification.requestPermission(); } catch { return 'off'; }
            if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
        }
        try { return (await connect(userId)) ? 'on' : 'off'; } catch { return 'off'; }   // وإلّا بقي الزرُّ «جارٍ التفعيل…»
    },

    /**
     * v17.39 — بلا سؤالٍ ولا شاشة: جهازٌ أذِن صاحبُه يبقى مشتركاً باسم الحساب الداخل الآن.
     * يُنادى عند كلّ فتحٍ وبعد كلّ دخول (ويُبقي الصفَّ حيّاً فلا يكنسه تنظيف التسعين يوماً).
     */
    ensure: async (userId: string): Promise<boolean> => {
        try {
            if (!isNative()) return pushService.status() === 'on' && await connect(userId);
            if (leaving) await leaving;
            const answer = await (await inApp()).ensure(userId);
            appDenied = answer === 'denied';
            watchers.forEach((tell) => tell());
            return answer === 'on';
        } catch { return false; /* صامتة عمداً: لم يطلبها أحدٌ بضغطة */ }
    },

    /** يُنادى حين يُعرف جوابُ الجوّال، وتُقرأ `status` بعده. يُرجع ما يُوقف النداء. */
    watch: (tell: () => void): (() => void) => {
        watchers.add(tell);
        return () => { watchers.delete(tell); };
    },

    /** الخروجُ من الحساب: لا تصل إشعاراتُه إلى هذا الجهاز بعده. */
    unsubscribe: (): Promise<void> => {
        leaving = (async () => {
            if (isNative()) { await (await inApp()).leave(); return; }
            const sub = await (await getRegistration())?.pushManager?.getSubscription();
            if (!sub) return;
            const endpoint = sub.endpoint;
            await sub.unsubscribe().catch(() => {});
            await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
        })().catch(() => { /* `ensure` عند الدخول التالي تُصلح ما بقي */ });
        return leaving;
    },
};
