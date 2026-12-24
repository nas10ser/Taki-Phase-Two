/**
 * PushOptIn — دعوةُ إشعارات الجهاز (v14.13 · v17.39)
 * ═══════════════════════════════════════════════════════════════════════════
 * المتصفّحُ لا يأذن بلا ضغطةٍ من صاحب الجهاز، فهذه ضغطتُه الوحيدة: بعدها يبقى الجهازُ
 * مشتركاً من تلقاء نفسه (`pushService.ensure`) وتختفي الدعوة. ولا بطاقةَ في «حسابي».
 *
 * وتظهر حيث للإشعار معنى — لا عند فتح الموقع (أغلبُ الناس يرفضون سؤالاً بلا سبب، والرفضُ
 * على الويب شبهُ نهائيّ):
 *   • `orders` «حجوزاتي» لمن له طلب · `store` طلباتُ المتجر للتاجر — وتُخفى بضغطة.
 *   • `inbox` صفحةُ «الإشعارات» — لا تُخفى: هي الطريقُ الباقي لمن أخفى الدعوةَ ثمّ أرادها.
 *
 * ثلاث حالات يقولها صراحةً بدل الصمت:
 *   • آيفون غير مثبَّت ⇒ لا إشعارات أصلاً حتى «إضافة إلى الشاشة الرئيسية».
 *   • مرفوض سابقاً ⇒ لا يستطيع الموقع إعادة السؤال؛ يُفتح من إعدادات المتصفّح.
 *   • متصفّح لا يدعمها ⇒ لا نعرض شيئاً (لا نَعِد بما لا نستطيع).
 *   • v17.40 — وتطبيقُ المتجر يسأل بنفسه عند أوّل دخولٍ ويُسجّل الجهازَ تلقائيّاً، فلا يُعرض فيه شيءٌ
 *     إلّا لمن أغلقها: التطبيقُ لا يستطيع إعادةَ السؤال، فيُقال له أين يفتحها.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { pushService, PushState } from '../services/pushService';

type Place = 'orders' | 'store' | 'inbox';

const DISMISS_KEY: Record<Exclude<Place, 'inbox'>, string> = {
    orders: 'TAKI_PUSH_OPTIN_DISMISSED',
    store: 'TAKI_PUSH_OPTIN_DISMISSED_STORE',
};

const wasDismissed = (place: Place): boolean => {
    if (place === 'inbox') return false;
    try { return localStorage.getItem(DISMISS_KEY[place]) === '1'; } catch { return false; }
};

const PushOptIn: React.FC<{ place: Place }> = ({ place }) => {
    const { user, language, customAlert, platformSettings, impersonating } = useApp();
    // v17.38 — «انطلاق المندوب» يُوعَد به ما دام التوصيلُ مشغَّلاً على المنصّة وحده.
    const deliveryOn = platformSettings?.deliveryEnabled === true;
    const isRTL = language === 'ar';
    const [state, setState] = useState<PushState>(pushService.status);
    const [busy, setBusy] = useState(false);
    const [dismissed, setDismissed] = useState(() => wasDismissed(place));
    const uid = user?.id;

    useEffect(() => {
        const show = () => setState(pushService.status());
        show();
        return pushService.watch(show);
    }, [uid]);

    // عاد من إعدادات الجوّال بعد أن فتحها هناك: يُسجَّل الجهازُ وتختفي البطاقة بلا إعادة فتح التطبيق.
    useEffect(() => {
        if (state !== 'app-denied' || !uid || impersonating) return;
        const again = () => {
            if (document.visibilityState === 'visible') void pushService.ensure(uid);
        };
        document.addEventListener('visibilitychange', again);
        return () => document.removeEventListener('visibilitychange', again);
    }, [state, uid, impersonating]);

    const enable = useCallback(async () => {
        if (!uid) return;
        setBusy(true);
        const next = await pushService.enable(uid);
        setBusy(false);
        setState(next);
        if (next === 'on') {
            await customAlert(isRTL
                ? '✅ فُعّلت الإشعارات على هذا الجهاز، وتبقى مفعّلةً تلقائيّاً كلّما دخلت إلى حسابك منه.'
                : '✅ Notifications are on for this device, and they stay on automatically whenever you sign in on it.');
        } else if (next === 'denied') {
            await customAlert(isRTL
                ? '🔕 الإشعارات محظورة لهذا الموقع في متصفّحك. افتح إعدادات الموقع في المتصفّح واسمح بالإشعارات، ثم أعد المحاولة.'
                : '🔕 Notifications are blocked for this site in your browser. Allow them from the browser\'s site settings, then try again.');
        } else {
            await customAlert(isRTL
                ? '⚠️ تعذّر تفعيل الإشعارات على هذا الجهاز. جرّب مجدداً، وإن تكرّر فالمتصفّح لا يدعمها هنا.'
                : '⚠️ Could not enable notifications on this device. Try again; if it repeats, this browser does not support them here.');
        }
    }, [uid, isRTL, customAlert]);

    const hide = useCallback(() => {
        if (place === 'inbox') return;
        setDismissed(true);
        try { localStorage.setItem(DISMISS_KEY[place], '1'); } catch { /* private mode */ }
    }, [place]);

    // 🪤 ولا أثناء «التصفّح كحسابٍ آخر»: الجهازُ جهازُ المدير، والتفعيلُ يربطه بحساب غيره.
    if (!uid || impersonating || dismissed || state === 'on' || state === 'unsupported') return null;

    const ios = state === 'ios-needs-install';
    const inApp = state === 'app-denied';
    const denied = state === 'denied' || inApp;
    const title = {
        orders: isRTL ? 'تنبيه على جهازك عند تحديث طلبك' : 'Get an alert on your device when your order changes',
        store: isRTL ? 'تنبيه على جهازك عند كلّ طلبٍ جديد' : 'Get an alert on your device for every new order',
        inbox: isRTL ? 'استقبل هذه الإشعارات على جهازك' : 'Receive these notifications on your device',
    }[place];
    const closed = isRTL ? (inApp ? 'والتطبيق مغلق' : 'والموقع مغلق') : (inApp ? 'the app closed' : 'the site closed');
    const what = {
        orders: isRTL
            ? `يصلك تنبيه عند قبول التاجر لطلبك،${deliveryOn ? ' وعند انطلاق المندوب،' : ''} وقبل انتهاء مهلة الحجز، ومع التنبيهات التي تُنشئها بنفسك — حتى ${closed}.`
            : `You are alerted when the merchant accepts your order,${deliveryOn ? ' when the courier departs,' : ''} before the booking window ends, and for the alerts you create yourself — even with ${closed}.`,
        store: isRTL
            ? `يصلك الطلبُ الجديد ورسائلُ المشترين حتى ${closed}.`
            : `New orders and buyers’ messages reach you even with ${closed}.`,
        inbox: isRTL
            ? `تصلك إشعاراتُ طلباتك وحسابك والتنبيهاتُ التي تُنشئها حتى ${closed}.`
            : `Notifications about your orders, your account and the alerts you create reach you even with ${closed}.`,
    }[place];

    return (
        <div style={{
            display: 'flex', alignItems: 'flex-start', gap: 12,
            padding: '14px 16px', borderRadius: 16, marginBottom: 14,
            background: 'var(--card-bg)',
            border: '1.5px solid rgba(16,185,129,0.45)',
            boxShadow: '0 2px 10px rgba(0,0,0,0.05)',
        }}>
            <span style={{ fontSize: '1.35rem', lineHeight: 1 }}>{ios ? '📲' : denied ? '🔕' : '🔔'}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 900, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                    {ios ? (isRTL ? 'لاستقبال الإشعارات: ثبّت تاكي أولاً' : 'To receive notifications: install TAKI first')
                        : inApp ? (isRTL ? 'إشعارات تاكي مغلقة في جوالك' : 'TAKI notifications are off on your phone')
                        : denied ? (isRTL ? 'الإشعارات محظورة في متصفّحك' : 'Notifications are blocked in your browser')
                            : title}
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.7 }}>
                    {ios
                        ? (isRTL
                            ? 'الآيفون لا يوصّل إشعارات المواقع إلا للتطبيقات المثبَّتة. من سفاري: زرّ المشاركة ⬆️ ← «إضافة إلى الشاشة الرئيسية»، ثم افتح تاكي من الأيقونة وفعّلها من هنا.'
                            : 'On iPhone, website notifications work only for installed apps. In Safari: Share ⬆️ → «Add to Home Screen», then open TAKI from the icon and enable it here.')
                        : inApp
                            ? `${isRTL
                                ? 'لتشغيلها: افتح إعدادات جوالك ← الإشعارات ← تاكي، واسمح بها. وبعدها'
                                : 'To turn them on: open your phone’s Settings → Notifications → TAKI, and allow them. Once allowed:'} ${what}`
                        : denied
                            ? (isRTL
                                ? 'لا يستطيع الموقع إعادة السؤال بعد الحظر. من شريط العنوان: أيقونة القفل 🔒 ← إعدادات الموقع ← الإشعارات ← السماح.'
                                : 'A site cannot ask again after being blocked. From the address bar: lock icon 🔒 → Site settings → Notifications → Allow.')
                            : <>
                                {what}{' '}
                                {isRTL
                                    ? 'ضغطةٌ واحدة ثمّ تبقى مفعّلةً تلقائيّاً. ولا تصلك بهذا الإذن وحده إعلاناتٌ ولا عروضٌ ترويجيّة: لها موافقةٌ مستقلّة.'
                                    : 'One tap, then they stay on automatically. This permission alone brings no ads or promotional offers: those need a separate consent.'}
                            </>}
                </div>
                {!ios && !denied && (
                    <button
                        onClick={enable}
                        disabled={busy}
                        style={{
                            marginTop: 10, padding: '9px 18px', borderRadius: 12, border: 'none',
                            background: busy ? 'var(--gray-400)' : 'linear-gradient(135deg,#10b981,#059669)',
                            color: '#fff', fontWeight: 900, fontSize: '0.82rem',
                            cursor: busy ? 'default' : 'pointer',
                        }}
                    >
                        {busy ? (isRTL ? 'جارٍ التفعيل…' : 'Enabling…') : (isRTL ? '🔔 تفعيل الإشعارات' : '🔔 Enable notifications')}
                    </button>
                )}
            </div>
            {place !== 'inbox' && (
                <button
                    onClick={hide}
                    aria-label={isRTL ? 'إخفاء' : 'Dismiss'}
                    style={{
                        background: 'none', border: 'none', cursor: 'pointer', padding: 4,
                        color: 'var(--text-muted)', fontSize: '1rem', fontWeight: 900, lineHeight: 1,
                    }}
                >✕</button>
            )}
        </div>
    );
};

export default PushOptIn;
