/**
 * devicePush.ts — إشعاراتُ الجهاز داخل تطبيقَي المتجرين: أبل (APNs) وجوجل (FCM) — v17.40
 * ═══════════════════════════════════════════════════════════════════════════════
 * توأمُ Web Push الذي في `pushService`، وهو وحدَه من يناديه: `ensure` عند كلّ فتحٍ ودخول، و`leave` عند
 * الخروج. ويُستورد ديناميكيّاً داخل التطبيق وحده — زائرُ الموقع لا يُنزّل منه شيئاً.
 *
 *   • سؤالُ الإذن يخرج من تلقاء نفسه بعد الدخول (أمرُ ناصر: «المفروض تتفعل تلقائيا في التطبيق»)
 *     ومرّةً واحدة: من رفض لا يُعاد سؤالُه، ويُقال له من أين يفتحها.
 *   • ولا يُسأل قبل أن يستطيع الخادمُ الإرسالَ إلى هذه المنصّة (`platform_settings.native_push`). وهو
 *     مفتاحُ إيقافٍ من بعيدٍ أيضاً: ما في التطبيق المثبَّت لا يُبدَّل بنشرِ الموقع.
 *   • ورمزُ الجهاز لحسابٍ واحد: `device_push_claim` تنقله إلى من دخل، و`device_push_release` تمحوه عند
 *     الخروج. وخروجٌ لم يبلغ الخادم يُكمَل عند أوّل فتحٍ بعده — الرمزُ محفوظٌ هنا حتى يُقِرّ الخادمُ بمحوه.
 *
 * 🪤 أندرويد بُني بلا ملفّ Firebase: `register()` و`unregister()` تُسقطان التطبيقَ كلَّه (استثناءٌ في خيط
 *    الإضافة لا يبلغه `try` هنا). فوسمُ `taki-fcm` — يكتبه `scripts/native-sync.js` في صفحة أندرويد حين
 *    يوجد الملفّ — شرطٌ قبل كلٍّ منهما.
 */
import { PushNotifications } from '@capacitor/push-notifications';
import { supabase, storedTokens } from '../services/supabaseClient';
import { lsGet, lsRemove, lsSet } from '../utils/safeStorage';
import { withTimeout } from '../utils/helpers';
import { logger } from '../utils/logger';
import { nativePlatform, PUSH_ARRIVED_EVENT } from './capacitor';

const TOKEN_KEY = 'taki_push_token';
const CALL_CAP_MS = 8000;

/** `denied`: الإشعاراتُ مغلقةٌ لتاكي في إعدادات الجوّال. */
export type DevicePush = 'on' | 'denied' | 'off';

/** لمن يُسجَّل هذا الجهازُ الآن — فارغٌ بعد الخروج. */
let owner = '';
let listening = false;

/** نداءٌ بعد نداء: محوُ الرمز لا يسبق تسجيلاً له ما زال في الطريق. */
let turn: Promise<unknown> = Promise.resolve();
const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const done = turn.then(job);
    turn = done.catch(() => {});
    return done;
};

const call = async (fn: string, args: Record<string, string>): Promise<boolean> => {
    try {
        const { error } = await withTimeout(supabase.rpc(fn, args), CALL_CAP_MS);
        if (error) logger.warn(`${fn}:`, error.message);
        return !error;
    } catch { return false; }   // انقطاعٌ أو مهلة
};

const canRegister = (): boolean =>
    nativePlatform() === 'ios' || !!document.querySelector('meta[name="taki-fcm"]');

/** وما تعذّرت قراءتُه «لا»: يُسأل الناسُ عن إذنٍ حين يصل به شيء. */
const serverSends = async (): Promise<boolean> => {
    const { data } = await supabase
        .from('platform_settings').select('value').eq('key', 'native_push').maybeSingle();
    return (data?.value as Record<string, unknown> | null)?.[nativePlatform()] === true;
};

/** وصل رمزُ الجهاز من أبل أو جوجل (يصل عند كلّ تسجيل، وحين يُبدَّل). */
const claim = (value: string): Promise<void> => inTurn(async () => {
    // الجلسةُ التي على الجهاز الآن قد لا تكون جلسةَ من سُجّل له: المديرُ يتصفّح كحسابٍ آخر.
    if (!owner || storedTokens()?.uid !== owner) return;
    const platform = nativePlatform();
    const token = platform === 'ios' ? value.toLowerCase() : value;
    const before = lsGet(TOKEN_KEY);
    lsSet(TOKEN_KEY, token);   // قبل النداء: تسجيلٌ نجح وضاع جوابُه يبقى له ما يمحوه
    await call('device_push_claim', {
        p_token: token,
        p_platform: platform,
        p_app_version: document.querySelector('meta[name="taki-version"]')?.getAttribute('content') ?? '',
    });
    if (before && before !== token) await call('device_push_release', { p_token: before });
});

/** يُبقي الجهازَ مسجَّلاً باسم الحساب الداخل. */
export const ensure = async (userId: string): Promise<DevicePush> => {
    owner = userId;
    if (!canRegister() || !(await serverSends())) return 'off';
    let { receive } = await PushNotifications.checkPermissions();
    if (receive === 'prompt') ({ receive } = await PushNotifications.requestPermissions());
    if (receive !== 'granted') return 'denied';
    if (owner !== userId) return 'off';   // خرج وهو يُجيب
    if (!listening) {
        listening = true;                 // المستمعُ قبل التسجيل: الرمزُ قد يصل في الدورة نفسِها
        await PushNotifications.addListener('registration', ({ value }) => { void claim(value); });
        await PushNotifications.addListener('registrationError', ({ error }) => logger.warn('push registration:', error));
    }
    if (nativePlatform() === 'android') {
        const en = document.documentElement.lang === 'en';
        await PushNotifications.createChannel({
            id: 'taki',                   // المعرّفُ نفسُه في AndroidManifest.xml وفي `send-push`
            name: en ? 'Orders and alerts' : 'الطلبات والتنبيهات',
            importance: 4,
            visibility: 0,
            vibration: true,
        });
    }
    await PushNotifications.register();
    return 'on';
};

/** الخروجُ من الحساب: لا تصل إشعاراتُه إلى هذا الجهاز بعده. */
export const leave = (): Promise<void> => {
    owner = '';
    return inTurn(async () => {
        const token = lsGet(TOKEN_KEY);
        if (!token) return;
        await PushNotifications.removeAllDeliveredNotifications().catch(() => {});
        if (await call('device_push_release', { p_token: token })) lsRemove(TOKEN_KEY);
        else if (canRegister()) await PushNotifications.unregister();   // يصمت الجهازُ نفسُه حتى يُمحى رمزُه
    });
};

/** عند إقلاع التطبيق: يستمع لما يصل من إشعاراتٍ وما يُلمس منها، ويُكمل خروجاً لم يبلغ الخادم. */
export const start = (open: (path: string) => void): void => {
    let last = '';
    void PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
        const id = String(notification.data?.notifId ?? '');
        if (id && id === last) return;    // لمسةٌ أقلعت آيفون قد تصل من بابين (`SceneDelegate.swift`)
        last = id;
        open(id ? `/notifications?open=${encodeURIComponent(id)}` : '/notifications');
    });
    void PushNotifications.addListener('pushNotificationReceived', ({ data }) => {
        const id = String(data?.notifId ?? '');
        if (id) window.dispatchEvent(new CustomEvent(PUSH_ARRIVED_EVENT, { detail: id }));
    });
    if (!storedTokens()) void leave();
};
