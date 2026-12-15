/**
 * liveWatch.ts — **تتبّعُ الموقع يطلب إذنَ التطبيق لا إذنَ الويب** (v17.11)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **بلاغُ ناصر على TestFlight**: «عند طلب اللوكيشن مكتوب localhost، لم أفهم».
 *    وهو محقّ: `navigator.geolocation.watchPosition` داخل WKWebView يطلب إذناً
 *    **للصفحة**، وصفحةُ التطبيق أصلُها `capacitor://localhost` — فيقرأ
 *    المستخدمُ «"localhost" would like to use your current location» داخل
 *    تطبيقٍ نزّله من المتجر. وهو نصٌّ **يخيف** ويبدو غريباً، وأبل تعدّه تجربةً
 *    رديئة.
 * 🪤 و`getCurrentPositionSafe` كانت تستعمل الإضافةَ الأصليّة **منذ v15.58** —
 *    لكنّ **المُراقِب** (`watchPosition`) بقي على واجهة المتصفّح. فظهر السؤالُ
 *    مرّتين: مرّةً باسم التطبيق (من الإضافة) ومرّةً باسم `localhost` (من هنا).
 *    وهذا ما تُظهره لقطةُ ناصر نصّاً: «because "TAKI" currently has access».
 *
 * ⇒ هنا: الإضافةُ الأصليّة داخل التطبيق، وواجهةُ المتصفّح على الويب — بعقدٍ
 *   واحدٍ لا يعرف المنادي أيَّهما يعمل.
 *
 * 🪤 وملفٌّ مستقلٌّ عمداً: `AppContext` عند سقف السقّافة، والاستيرادُ هنا
 *    **ديناميكيّ** فلا تدخل إضافةُ المنصّتين حزمةَ دخولِ زائرِ الويب.
 */

const isNative = (): boolean => {
    try { return !!(globalThis as { Capacitor?: { isNativePlatform?: () => boolean } })
        .Capacitor?.isNativePlatform?.(); } catch { return false; }
};

/**
 * هل يمكن تتبّعُ الموقع أصلاً؟
 * 🪤 ولا يُسأل `navigator.geolocation` وحده: داخل التطبيق تعمل إضافةُ النظام
 *    حتى لو غابت واجهةُ المتصفّح — وفحصٌ يسأل المتصفّحَ وحده يرفض جهازاً سليماً.
 */
export function geolocationAvailable(): boolean {
    if (isNative()) return true;
    return typeof navigator !== 'undefined' && !!navigator.geolocation?.watchPosition;
}

export type WatchHandle = { web?: number; native?: string; stopped?: boolean };

export interface WatchCallbacks {
    onPosition: (lat: number, lng: number) => void;
    /** `denied === true` عند رفضٍ صريحٍ من المستخدم (لا عند تعذّرٍ عابر). */
    onError: (denied: boolean) => void;
}

/** يبدأ التتبّع ويُرجع مقبضاً يُمرَّر إلى `stopLiveWatch`. */
export function startLiveWatch(cb: WatchCallbacks): WatchHandle {
    const handle: WatchHandle = {};

    if (isNative()) {
        void (async () => {
            try {
                const { Geolocation } = await import('@capacitor/geolocation');
                const id = await Geolocation.watchPosition(
                    { enableHighAccuracy: true, timeout: 15000, maximumAge: 1000 },
                    (pos, err) => {
                        if (err) { cb.onError(/denied|permission/i.test(String(err.message || err))); return; }
                        if (pos?.coords) cb.onPosition(pos.coords.latitude, pos.coords.longitude);
                    },
                );
                // 🪤 أُوقف قبل أن يصل المعرّف؟ يُلغى فوراً وإلّا بقي يبثّ.
                if (handle.stopped) { try { await Geolocation.clearWatch({ id }); } catch { /* ignore */ } }
                else handle.native = id;
            } catch { /* الإضافةُ غائبة — يبقى الويبُ أدناه بلا تتبّع */ }
        })();
        return handle;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation?.watchPosition) return handle;
    handle.web = navigator.geolocation.watchPosition(
        (pos) => cb.onPosition(pos.coords.latitude, pos.coords.longitude),
        (err) => cb.onError(!!err && err.code === 1),
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 },
    );
    return handle;
}

/** يوقف التتبّع — آمنٌ للتكرار وآمنٌ قبل وصول المعرّف الأصليّ. */
export function stopLiveWatch(handle: WatchHandle | null): void {
    if (!handle) return;
    handle.stopped = true;
    if (handle.web != null) {
        try { navigator.geolocation.clearWatch(handle.web); } catch { /* ignore */ }
        handle.web = undefined;
    }
    if (handle.native) {
        const id = handle.native;
        handle.native = undefined;
        void import('@capacitor/geolocation')
            .then(({ Geolocation }) => Geolocation.clearWatch({ id }))
            .catch(() => { /* ignore */ });
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// صيغةٌ أغنى لمتتبّع التوصيل: يحتاج الدقّةَ والاتّجاهَ والسرعة، ويحتاج رمزَ
// خطأٍ يفرّق بين «رفضٍ صريح» و«تعذّرٍ عابر» (قرارٌ مختلفٌ تماماً عنده).
// 🪤 ورموزُ الخطأ تُبقى على اصطلاح المتصفّح (1 رفض · 3 مهلة) فلا يتغيّر
//    منطقُ المنادي الذي يفرّق بينها منذ v14.07.
// ═══════════════════════════════════════════════════════════════════════════
export interface FixExtra { accuracy?: number | null; heading?: number | null; speed?: number | null }
export interface WatchError { code: number; message?: string }

export function startSharedWatch(
    onFix: (lat: number, lng: number, extra: FixExtra) => void,
    onErr: (err: WatchError) => void,
): WatchHandle {
    const handle: WatchHandle = {};

    if (isNative()) {
        void (async () => {
            try {
                const { Geolocation } = await import('@capacitor/geolocation');
                const id = await Geolocation.watchPosition(
                    { enableHighAccuracy: true, timeout: 15000, maximumAge: 1000 },
                    (pos, err) => {
                        if (err) {
                            const m = String((err as { message?: string }).message || err);
                            onErr({ code: /denied|permission/i.test(m) ? 1 : /timeout/i.test(m) ? 3 : 2, message: m });
                            return;
                        }
                        if (!pos?.coords) return;
                        onFix(pos.coords.latitude, pos.coords.longitude, {
                            accuracy: pos.coords.accuracy, heading: pos.coords.heading, speed: pos.coords.speed,
                        });
                    },
                );
                if (handle.stopped) { try { await Geolocation.clearWatch({ id }); } catch { /* ignore */ } }
                else handle.native = id;
            } catch (e) { onErr({ code: 2, message: String(e) }); }
        })();
        return handle;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation?.watchPosition) {
        onErr({ code: 2, message: 'unsupported' });
        return handle;
    }
    handle.web = navigator.geolocation.watchPosition(
        (pos) => onFix(pos.coords.latitude, pos.coords.longitude,
            { accuracy: pos.coords.accuracy, heading: pos.coords.heading, speed: pos.coords.speed }),
        (err) => onErr({ code: err?.code ?? 2, message: err?.message }),
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 },
    );
    return handle;
}

export const stopSharedWatch = stopLiveWatch;
