/**
 * notificationSound — نغمةُ الإشعار، وإنذارُ الطلب الذي لا يسكت (v16.58 · v17.47)
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرا ناصر:
 *   ③ «عند إرسال طلبٍ من متجر أريد نفس نغمة الإشعار، ولكن تتكرّر إلى أن
 *      يُستلم الطلب من التاجر أو يُلغى من أحد الطرفين».
 *   ④ «وعند وصول الرسائل يظهر صوتُ النغمة، لا عند الإشعارات فقط».
 *
 * وبعد تجربة v16.58: «النغمةُ لا تُعاد وتسكت على طول. أريد الصوتَ **بدون
 * توقّف** إلى أن يؤكّد التاجرُ الاستلام أو تُلغى… ونغمةٌ واحدةٌ لن يفرّق بها
 * التاجرُ بينها وبين إشعار، خصوصاً مع عشرات الطلبات في نفس الوقت».
 *
 * وفي v17.47: «عندي حجز منتج جديد من اي مشتري لابد انه في حساب التاجر من النغمة
 * تبقى شغاله ولا تنطفي الا في حال اكد استلام الطلب او الغاه».
 *
 * 🔴 ① عنصرٌ واحدٌ يُعاد استعماله: إذنُ التشغيل يُمنح للعنصر الذي شُغّل داخل لمسة،
 *    فعنصرٌ يُولد لحظةَ الإشعار تُرفض `play()` عليه بصمت.
 * 🔴 ② الإنذارُ ملفٌّ يُلَفّ بذاته (`loop`)، لا نغمةٌ يُعيدها مؤقّت: المتصفّحُ يُبطّئ
 *    المؤقّتاتِ في التاب الخلفيّ ولا يُبطّئ الصوت. والملفُّ يبنيه
 *    `scripts/build-alarm-tone.js`.
 * 🔴 ③ إنذارٌ واحدٌ لكلّ الطلبات المنتظرة — عشرةٌ متراكبةٌ تشويشٌ لا تنبيه.
 * 🔴 ④ اللمسةُ الواحدةُ عدّةُ أحداث. كانت التجربةُ الصامتةُ تبدأ مرّتين في اللمسة
 *    نفسِها، فتقرأ الثانيةُ الكتمَ الذي وضعته الأولى وتُعيده: يبقى العنصران
 *    مكتومَين حتى يُغلق التطبيق، والكودُ يظنّ أنه يرنّ (قِيس في كروم بلمسٍ
 *    حقيقيّ). فالتجربةُ لعنصرٍ متوقّفٍ وحده، ولا تُعيد إلّا «غيرَ مكتوم».
 * 🔴 ⑤ من يُسكته غيرُنا (مكالمة · زرُّ الوسائط · تحميلٌ انقطع · خروجٌ وعودة)
 *    يُعيده الكودُ وحده ما دام طلبٌ ينتظر، وبلا سقفِ وقت.
 *
 * ويُشغَّل والصفحةُ مخفيّة: التاجرُ في تابٍ آخر أحوجُ إليه.
 * 🪤 وقيدٌ لا يزول من هنا: الجوّالُ يُوقف الصوتَ إذا خرج المستخدمُ من التطبيق.
 *    والتنبيهُ والتطبيقُ مغلقٌ وظيفةُ إشعار الجوّال.
 */

/** نغمةُ الحدث الواحد — ملفٌّ محلّيٌّ عمداً: الخارجيَّ حجبته سياسةُ الأمان (v16.02). */
const TONE_SRC = '/notify.mp3';

/** إنذارُ الطلب — نفسُ النغمة بفسحةٍ، يُلفّ بذاته. */
const ALARM_SRC = '/order-alarm.mp3';

/**
 * كلَّ كم يُسأل «أما زال يُسمع؟» ما دام طلبٌ ينتظر. ليس هو الذي يرنّ (الملفُّ يُلفّ
 * بذاته) بل الذي **يُعيده** إن أسكته غيرُنا: زرُّ الوسائط · مكالمة · ملفٌّ لم يُحمَّل.
 *
 * 🔴 v17.47 — ولا سقفَ للرنين. كان هنا سقفُ ساعةٍ أُضيف احتياطاً لتابٍ منسيّ، وأمرُ
 *    ناصر صريح: «النغمة تبقى شغّالة ولا تنطفي إلّا في حال أكّد استلامَ الطلب أو ألغاه».
 *    ونهايتُه الطبيعيّة قائمة: خروجُ الطلب من الانتظار (تأكيد · إلغاء · انتهاءُ مهلته).
 */
const WATCH_MS = 3000;

/** كم سؤالاً متتالياً بلا تقدّمٍ قبل أن يُعاد تحميلُ الملفّ — أطولُ من تحميله الأوّل على شبكةٍ بطيئة. */
const STILL_TIMES = 6;

let tone: HTMLAudioElement | null = null;
let alarm: HTMLAudioElement | null = null;
let unlockBound = false;
/** عنصرٌ نال إذنَ التشغيل — يُشغَّل بعدها بلا لمسة. */
const granted = new WeakSet<HTMLAudioElement>();

const make = (src: string, loop: boolean): HTMLAudioElement | null => {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    try {
        const a = new Audio(src);
        // 🪤 لا أثرَ لهذا السطر على آيفون (`volume` غيرُ قابلٍ للضبط هناك
        //    بنصّ أبل) — فالصوتُ على الجوّال بكامل مستوى الجهاز. يبقى لأنه
        //    يعمل على الويب وعلى أندرويد، ولا بديلَ له بلا Web Audio كامل.
        a.volume = 0.5;
        a.preload = 'auto';
        a.loop = loop;
        return a;
    } catch { return null; }
};

const toneEl = (): HTMLAudioElement | null => {
    if (!tone) tone = make(TONE_SRC, false);
    return tone;
};

const alarmEl = (): HTMLAudioElement | null => {
    if (!alarm) {
        alarm = make(ALARM_SRC, true);
        /**
         * 🪤 شبكةُ أمانٍ لو لم يصل ملفُّ الإنذار (نشرةٌ ناقصة · مخزنٌ قديم):
         *    يُرتدّ إلى نغمة الإشعار **مع `loop`** — فيصير أزيزاً أسرعَ إيقاعاً
         *    لكنه **يرنّ**، وصمتٌ هنا أسوأ من إيقاعٍ غير مثاليّ. والإذنُ لا
         *    يضيع: هو على العنصر لا على المصدر.
         */
        if (alarm) {
            alarm.addEventListener('error', () => {
                if (!alarm || alarm.dataset?.fallback === '1') return;
                try {
                    alarm.dataset.fallback = '1';
                    alarm.src = TONE_SRC;
                    alarm.loop = true;
                    if (alarmKeys.length) { const p = alarm.play(); if (p && p.catch) p.catch(() => { /* تُعيده المراقبة */ }); }
                } catch { /* ignore */ }
            }, { once: true });
        }
    }
    return alarm;
};

/**
 * الأحداثُ التي يمنح بها المتصفّحُ إذنَ الصوت — من مواصفة HTML («activation triggering
 * input event»): `keydown` · `mousedown` · `pointerup` لغير الفأرة · `touchend`؛ و`click`
 * معها لأنه ما تشترطه WebKit. 🪤 و`touchstart` و`pointerdown` باللمس **ليسا منها** (قد
 * يكونان أوّلَ تمرير) — وكانا الوحيدين هنا حتى v17.47.
 */
const GESTURES = ['pointerup', 'touchend', 'mousedown', 'click', 'keydown'] as const;

/**
 * يأخذ الإذنَ لعنصرٍ واحد: يُشغَّل مكتوماً داخل اللمسة ثمّ يُوقَف.
 *
 * 🔴 v16.73 — **`muted` لا `volume`.** وثيقةُ أبل بنصّها: «On iOS devices … **The volume
 *    property is not settable in JavaScript.**» فكان `volume = 0` يعزف النغمةَ والإنذارَ
 *    بكامل الصوت عند أوّل لمسة. و`muted` قابلٌ للضبط هناك.
 *
 * 🔴 v17.47 — **تجربةٌ واحدةٌ في كلّ وقت، والكتمُ يُرفع إلى «مسموع» لا إلى «ما كان».**
 *    اللمسةُ الواحدة تُطلق عدّةَ أحداث، فكانت التجربةُ تبدأ مرّتين متداخلتين: الثانيةُ
 *    تقرأ `muted = true` الذي كتبته الأولى فتحفظه «الأصلَ» وتُعيده في النهاية ⇒ النغمةُ
 *    والإنذارُ **مكتومان إلى أن يُغلَق التطبيق**، والطلبُ يصل بلا صوت (قِيس في كروم
 *    باللمس: `paused=false muted=true`). وهو بلاغُ ناصر ٢٥ ديسمبر.
 */
const tryQuietly = (a: HTMLAudioElement | null): void => {
    if (!a || granted.has(a) || !a.paused) return;
    a.muted = true;
    const settle = (ok: boolean) => {
        if (ok) granted.add(a);
        try { a.pause(); a.currentTime = 0; } catch { /* ignore */ }
        a.muted = false;
        if (a === alarm) ring();   // طلبٌ وصل أثناء التجربة
    };
    try {
        const p = a.play();
        if (p && typeof p.then === 'function') p.then(() => settle(true), () => settle(false));
        else settle(true);
    } catch { settle(false); }
};

/**
 * يربط الصوتَ بتفاعل المستخدم وبعودته إلى الصفحة.
 * 🔴 **والعنصران معاً في نفس اللمسة**: الإذنُ لكلّ عنصرٍ على حِدة، فعنصرُ إنذارٍ
 *    يُفتح قفلُه لاحقاً (بلا لمسة) يبقى محجوباً — وهو العيبُ نفسُه مكرَّراً.
 * 🔴 v17.47 — **واللمسةُ لا تُجرّب عنصراً يرنّ**: كانت توقفه (والتطبيقُ يرنّ قبل أوّل لمسة،
 *    إذ لا يشترطها) ولا يُعيده شيء. وطلبٌ ينتظر يُسمَع بصوته داخل اللمسة نفسِها.
 * 🔴 **والمستمعُ يبقى**: لمسةٌ واحدةٌ قد تُرفض، وآيفون يُوقف الصوتَ كلّما خرج صاحبُه من
 *    التطبيق — فكلُّ لمسةٍ وكلُّ عودةٍ تسأل: أطلبٌ ينتظر ولا يُسمَع؟
 */
export const unlockSound = (): void => {
    if (unlockBound || typeof window === 'undefined') return;
    unlockBound = true;
    const touched = () => {
        tryQuietly(toneEl());
        if (alarmKeys.length) ring(); else tryQuietly(alarmEl());
    };
    const back = () => { if (typeof document === 'undefined' || !document.hidden) ring(); };
    for (const ev of GESTURES) window.addEventListener(ev, touched, { passive: true });
    for (const ev of ['focus', 'pageshow', 'online']) window.addEventListener(ev, back);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', back);
};

/**
 * أقلُّ فاصلٍ بين نغمتين مفردتين. النغمةُ نفسُها ٠٫٣٩ ثانية، والفاصلُ أوسعُ
 * منها عمداً: حدثان متتاليان خلالَه يُسمعان **نغمةً واحدة** لا تراكباً.
 */
const TONE_GAP_MS = 1500;
let lastToneAt = 0;

/**
 * نغمةٌ واحدة — للإشعار والرسالة الواردة.
 *
 * 🔴 v16.63 (بلاغ ناصر: «تداخلٌ وتكرارٌ في أصوات النغمة») — وكان عيباً مقيساً
 *    له مصدران، وكلاهما يُسكَت هنا لأن هذا هو **المختنقُ الوحيد**:
 *
 *    ① **النغمةُ المفردة كانت تُعزف فوق الإنذار.** وملفُّ الإنذار
 *       (`order-alarm.mp3`) هو **نفسُ نغمة الإشعار** مكرّرةً بفسحة — يبنيه
 *       `scripts/build-alarm-tone.js` منها حرفاً بحرف. فطلبٌ جديد كان يُطلق
 *       الاثنين في نفس اللحظة: الإشعارُ عبر الريل‑تايم، والإنذارُ عبر
 *       `useOrderAlertTone` ⇒ **نسختان من النغمة نفسِها بفارق أجزاءٍ من
 *       الثانية**. وهذا بالضبط ما وصفه ناصر. والإنذارُ يحملها أصلاً، فالثانيةُ
 *       ضجيجٌ خالص.
 *
 *    ② **ورسائلُ المحادثة كانت تتجاوز المُهلة.** `AppContext` كان يحمي
 *       الإشعاراتِ بمهلةٍ، بينما نداءُ الرسالة الواردة ينادي `playSound`
 *       **مباشرةً** — فإشعارٌ ورسالةٌ في نفس الثانية = نغمتان متراكبتان.
 *       والمهلةُ انتقلت إلى هنا فصارت تشمل كلَّ منادٍ، حاضراً وقادماً.
 *
 * 🪤 ولا يُعاد التشغيلُ من الصفر فوق نغمةٍ تعمل: `currentTime = 0` في منتصف
 *    العزف يقطعها فيُسمع «نقرٌ» لا نغمة — وهو ثالثُ أوجه التداخل.
 */
export const playSound = (): void => {
    // ① الإنذارُ يرنّ ⇒ النغمةُ المفردة مكرَّرةٌ لا مفيدة.
    if (isAlarmRinging()) return;
    const now = Date.now();
    // ② حدثان متقاربان ⇒ نغمةٌ واحدة.
    if (now - lastToneAt < TONE_GAP_MS) return;
    const a = toneEl();
    if (!a) return;
    lastToneAt = now;
    try {
        // ③ لا تُقطع نغمةٌ ما زالت تُعزف.
        if (a.paused) a.currentTime = 0;
        const p = a.play();
        if (p && typeof p.catch === 'function') p.catch(() => { /* محجوبٌ حتى أوّل تفاعل */ });
    } catch { /* ignore */ }
};

// ═══════════════════════════════════════════════════════════════════════════
// إنذارُ الطلب — حالةٌ واحدة: «هل ينتظرني طلبٌ لم أستلمه؟»
// ═══════════════════════════════════════════════════════════════════════════
let alarmKeys: string[] = [];
let watch: ReturnType<typeof setInterval> | null = null;
/** موضعُ العزف عند آخر سؤال، وكم سؤالاً لم يتقدّم — ما لا يتقدّم لا يُسمع. */
let lastAt = -1;
let still = 0;

/** يُسمِع الإنذارَ إن كان طلبٌ ينتظر ولا يرنّ. نداءٌ ثانٍ وهو يرنّ **لا يُعيده من البداية**. */
const ring = (): void => {
    const a = alarmKeys.length ? alarmEl() : null;
    if (!a || !a.paused) return;
    try {
        a.muted = false;
        a.currentTime = 0;
        lastAt = -1;
        still = 0;
        const p = a.play();
        if (p && typeof p.then === 'function') p.then(() => { granted.add(a); }, () => { /* محجوبٌ حتى لمسةٍ أو عودة */ });
    } catch { /* ignore */ }
};

/**
 * المراقبة: ما دام طلبٌ ينتظر، يُسمَع. متوقّفٌ ⇒ يُشغَّل؛ «يعمل» ولا يتقدّم (انقطع تحميلُ
 * ملفّه) ⇒ يُحمَّل من جديد. 🪤 وتباطؤُ المؤقّت في تابٍ خلفيٍّ لا يُسكت شيئاً: الرنينُ للملفّ.
 */
const lookAfter = (): void => {
    const a = alarm;
    if (a && !a.paused) {
        still = a.currentTime === lastAt ? still + 1 : 0;
        lastAt = a.currentTime;
        if (still >= STILL_TIMES) { try { a.pause(); a.load(); } catch { /* ignore */ } }
    }
    ring();
};

/** يُسكت الإنذار — حين لا يبقى طلبٌ ينتظر، أو عند الخروج من الحساب. */
export const stopOrderAlarm = (): void => {
    alarmKeys = [];
    if (watch) { clearInterval(watch); watch = null; }
    if (alarm) {
        try { alarm.pause(); alarm.currentTime = 0; } catch { /* ignore */ }
    }
};

/**
 * يُوفّق الإنذارَ مع قائمةِ الطلبات المنتظرة: يرنّ ما دام فيها شيء، ويسكت
 * حين تفرغ.
 * 🔴 وهذا هو **الضمانُ الوحيد** أنه يتوقّف: ربطُ الإسكات بحدثٍ بعينه
 *    (استلام/إلغاء) يترك الإنذارَ يرنّ إن وصل التغييرُ بمسارٍ آخر — إعادةُ
 *    جلبٍ، أو إلغاءٌ من المشتري، أو انتهاءُ مهلة. والمقارنةُ بالقائمة تُصيب
 *    كلَّ المسارات.
 */
export const syncOrderAlarm = (keys: string[]): void => {
    const want = (keys || []).filter(Boolean);
    if (!want.length) { stopOrderAlarm(); return; }
    alarmKeys = want;
    ring();
    if (!watch) watch = setInterval(lookAfter, WATCH_MS);
};

/** هل يُسمَع الإنذارُ الآن؟ (تجربةُ الإذن الصامتةُ ليست رنيناً.) */
export const isAlarmRinging = (): boolean => !!alarm && !alarm.paused && alarmKeys.length > 0;

/** للاختبار وحده: كم طلباً ينتظر؟ */
export const waitingCount = (): number => alarmKeys.length;

export default { unlockSound, playSound, stopOrderAlarm, syncOrderAlarm };
