/**
 * Realtime Service — Central hub for ALL real-time synchronization in TAKI.
 * 
 * Handles:
 * - Supabase Realtime channel management with auto-reconnect
 * - Visibility-change re-sync (when user returns to tab/app)
 * - Online/offline detection with automatic data refresh
 * - Heartbeat monitoring to detect stale connections
 * - Focus-based re-hydration for all data types
 * 
 * This ensures ALL services (notifications, bookings, deals, favorites,
 * follows, store profiles, etc.) update in real-time without requiring
 * the user to refresh or re-open the app.
 */

import { supabase } from './supabaseClient';
import { logger } from '../utils/logger';

// ─── Types ──────────────────────────────────────────────────────
type EventCallback = (payload: any) => void;
type CleanupFn = () => void;

interface RealtimeConfig {
    userId?: string | null;
    onNotificationInsert: EventCallback;
    onNotificationUpdate: EventCallback;
    onBookingChange: EventCallback;
    onBookingMessage?: EventCallback;
    onDealChange: EventCallback;
    onRatingChange?: EventCallback;
    onUserChange: EventCallback;
    onFavoriteChange: EventCallback;
    /** `false`: شيءٌ ممّا طُلب لم يصل. */
    onRefreshAll: () => Promise<boolean>;
    /** عادت قناةُ الحساب بعد انقطاع: يُقرأ ما كانت ستحمله هي وحدها (الطلباتُ والإشعارات)، لا الموقعُ كلُّه. */
    onAccountBack?: () => void;
    /** تاجرٌ، أو من لم يصل جوابُ قراءته الأولى: يقرأ حين تبدأ القناةُ تسمع ولو كان الفتحُ قبل لحظة. */
    awaitsOrders?: () => boolean;
}

// ─── State ──────────────────────────────────────────────────────
let currentConfig: RealtimeConfig | null = null;
let userChannel: ReturnType<typeof supabase.channel> | null = null;
let globalChannel: ReturnType<typeof supabase.channel> | null = null;
let favoritesChannel: ReturnType<typeof supabase.channel> | null = null;
// v13.82 — قناة رسائل المحادثة.
let messagesChannel: ReturnType<typeof supabase.channel> | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let lastActivityAt = Date.now();
// When the page was last genuinely hidden (backgrounded / locked / app-switched),
// 0 once that return has been handled. iOS standalone PWAs fire a window `focus`
// event when the soft keyboard is dismissed — e.g. tapping "Send" after typing a
// chat message — even though the app never left the foreground. Treating that as a
// return-from-background kicked off onRefreshAll() (5 heavy queries + 5 big
// setState → a full re-render) right on top of the send, which froze the UI for
// ~6s before the message appeared. So a focus/visible counts only after a hide.
// 🪤 v17.56 — كان يُقاس بـ`lastHiddenAt > lastActivityAt`، وحدثٌ واحدٌ يصل والصفحةُ مخفيّةٌ يجعلها «لم تغب»: فلا يُقرأ
//    عند العودة ما فات بعده. والحكمُ الآن للإخفاء نفسِه.
let hiddenAt = 0;
let isConnected = false;
let reconnectAttempts = 0;
const MAX_RECONNECT_DELAY = 30_000; // 30s max backoff
const HEARTBEAT_INTERVAL = 15_000; // Check every 15s
const STALE_THRESHOLD = 60_000; // Consider stale after 60s of no activity
const QUIET_REFRESH = 5 * 60_000; // …unless the socket answers its heartbeats
// v13.83 — مهلة استقرار بعد بناء القنوات قبل الحكم عليها بالعطل (القناة تمرّ
// بحالة `joining` قبل `joined`، والحكم عليها قبل ذلك يُنتج حلقة هدم/بناء)،
// وحدّ أدنى بين عمليات إعادة البناء القسرية حتى لا نُرهق شبكة متعثّرة.
const SETUP_GRACE = 12_000;
const RECONNECT_MIN_INTERVAL = 20_000;
/** ما تكتبه صفحةٌ واحدةٌ من طلبات القنوات قبل أن يُفتح مقبسُها، وزيادة. */
const STALE_SENDS = 16;
let lastSetupAt = 0;
let lastForcedReconnectAt = 0;

// Track last sync timestamps per data type
const lastSyncAt: Record<string, number> = {
    notifications: 0,
    bookings: 0,
    deals: 0,
    favorites: 0,
    storeProfiles: 0,
    user: 0,
};

// ─── Refresh coalescing ─────────────────────────────────────────
// Multiple subsystems ask for a full re-sync near-simultaneously:
// `visibilitychange` AND `focus` both fire when a tab is re-entered;
// `online` / `pageshow` can pile on top. Without coalescing, returning
// to the app fired onRefreshAll (5 heavy queries) 2-3× back-to-back —
// a major contributor to "الموقع ثقيل". This collapses any burst into a
// single refresh and enforces a minimum gap between full refreshes.
// Explicit pull-to-refresh (forceRefresh) deliberately bypasses it.
// v17.56 — ومن طُلب قبل مضيّ المهلة **يؤجَّل ولا يُسقط**: كان يُسقط، فما كُتب في تلك الثواني لا يقرؤه أحد.
const REFRESH_MIN_INTERVAL = 6_000; // two refreshes are never closer than this
const REFRESH_DEBOUNCE = 600;       // collapse a burst of triggers into one

/**
 * قراءةٌ لا تتكرّر قبل مهلتها.
 * 🪤 والانتظارُ محدودٌ من أعلاه: ساعةُ جهازٍ أُرجعت للخلف كانت ستؤجّلها ساعات.
 * `spread`: خادمٌ أُعيد تشغيلُه يعود إليه كلُّ المتّصلين في ثانيةٍ واحدة، فتتفرّق قراءاتُهم عليها.
 */
const paced = (run: () => void, spread = 0) => {
    let last = 0;
    let due = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const drop = () => { if (timer) clearTimeout(timer); timer = null; };
    return {
        /** `wait`: لا قبلها. والأقربُ موعداً يغلب: عودةُ صاحب الجهاز لا تنتظر إعادةً مؤجَّلة. */
        ask(reason: string, wait = 0) {
            if (!currentConfig) return;
            const now = Date.now(), left = Math.min(REFRESH_MIN_INTERVAL, last + REFRESH_MIN_INTERVAL - now);
            const ms = Math.max(REFRESH_DEBOUNCE, left, wait) + Math.random() * spread;
            if (timer && due <= now + ms) return;
            drop();
            due = now + ms;
            timer = setTimeout(() => {
                timer = null;
                if (!currentConfig) return;
                last = Date.now();
                logger.info(`🔄 Coalesced refresh (${reason})`);
                run();
            }, ms);
        },
        waiting: () => timer !== null,
        drop,
        /** وقعت الآن من غير هذا الباب: لا تُعاد بعد لحظة. */
        ran() { drop(); last = Date.now(); },
        reset() { drop(); last = 0; },
    };
};
/** متى قُرئ الموقعُ كلُّه آخرَ مرّة (أو فُتح)، وهل وصل كلُّ ما طُلب. والفتحُ «لا نعلم»: ما تعذّر من قراءاته لا ينتظر. */
let readAt = 0, whole = false;
const readAll = async () => {
    const asked = currentConfig;
    readAt = Date.now();
    account.drop();                     // وفيها قراءةُ الحساب: ما أُجّل منها لا يُعاد
    const ok = await asked?.onRefreshAll();
    if (asked && asked === currentConfig) whole = ok !== false;
};
const everything = paced(() => { void readAll(); });
const account = paced(() => currentConfig?.onAccountBack?.(), 1_500);
const requestRefresh = (reason: string, wait = 0) => everything.ask(reason, wait);
/** انقطاعٌ أصاب الجميعَ في لحظةٍ واحدة (خادمٌ أُعيد تشغيلُه): لا يعودون إليه بقراءاتهم كلِّها في ثانية. */
const CROWD = 3_000;
const crowd = () => Math.random() * CROWD;
/** ما بقي من `gap` منذ آخر قراءةٍ كاملة (ومن فوقه: ساعةٌ أُرجعت للخلف). */
const since = (gap: number) => Math.min(gap, readAt + gap - Date.now());
/**
 * بُنيت القنواتُ من جديد: يُقرأ ما فات. ومحاولةٌ بعد محاولةٍ والبثُّ ساقطٌ لا تقرأ كلٌّ منها الموقعَ كلَّه، فبينها دقيقة.
 * وما يخصّ الحسابَ لا ينتظرها: يقرؤه عودُ قناته (`accountHears`).
 */
const rebuilt = (reason: string) => requestRefresh(reason, Math.max(crowd(), since(STALE_THRESHOLD)));
/** عاد البثُّ فعلاً: ما فات يُقرأ في ثوانٍ لا بعد دقيقة. وإن ظلّ يسقط ويعود فلا يُقرأ الموقعُ كلُّه أكثرَ من مرّةٍ كلَّ `BACK_SPACING`. */
const BACK_SPACING = 20_000;
const soon = () => Math.max(crowd(), since(BACK_SPACING));

// ─── Visibility & Online Handlers ───────────────────────────────

const PROBE_PATIENCE = 5_000;
const OVERDUE_BEAT = 300;
const ANSWER_LIFE = 45_000;      // نبضُ المكتبة كلَّ ٢٥ ثانية
let probeTimer: ReturnType<typeof setTimeout> | null = null;
/** نبضةٌ خرجت (من المكتبة أو منّا) ولم تُجَب بعد · ومتى أُجيبت آخرُها. */
let unanswered = false, answeredAt = 0;
function hearBeats() {
    try {
        supabase.realtime.onHeartbeat((s: string) => { unanswered = s === 'sent'; if (s === 'ok') answeredAt = Date.now(); });
    } catch { /* مكتبةٌ لا تقولها: يبقى الحكمُ بالصمت */ }
}
/**
 * v17.56 — المقبسُ الذي مات والتطبيقُ نائمٌ يبقى «مفتوحاً» عند الجهاز، ولا تكتشفه المكتبةُ إلّا بنبضتين من نبضاتها: نحوَ
 * دقيقةٍ بعد العودة لا يصل فيها شيء، والتاجرُ ينظر إلى الشاشة. ⇒ نبضةٌ الآن وأخرى بعد ثوانٍ: إن لم تُجَب الأولى عدّته
 * المكتبةُ ميّتاً ووصلت غيرَه، وعودةُ قناة الحساب تقرأ ما فات (`accountHears`).
 * 🪤 والمكتبةُ لها نبضُها: مؤقّتُه نام مع الصفحة فينطلق لحظةَ العودة، ونبضةٌ فوق أخرى لم تُجَب تعني عندها مقبساً
 *    ميّتاً، فكان السليمُ يُغلق بعد كلّ غيبة. ⇒ تُترك نبضتُها أوّلاً، ولا نُرسل فوق ما لم يُجَب إلّا بعد الثواني.
 */
function probeSocket() {
    const beat = () => { try { supabase.realtime.sendHeartbeat().catch(() => {}); } catch { /* لا مقبسَ بعد */ } };
    if (probeTimer) clearTimeout(probeTimer);
    probeTimer = setTimeout(() => {
        if (!unanswered) beat();
        probeTimer = setTimeout(() => { probeTimer = null; if (unanswered) beat(); }, PROBE_PATIENCE);
    }, OVERDUE_BEAT);
}

function handleVisibilityChange() {
    if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
    }
    if (document.visibilityState === 'visible') comeBack('visibility');
}

/**
 * iOS Safari pauses the realtime websocket as soon as the app leaves the foreground, so a real return re-reads.
 * `visible` و`focus` يقعان معاً: من سبق أخذ العودةَ، والثاني يجدها `0`.
 */
function comeBack(reason: string) {
    const since = hiddenAt;
    hiddenAt = 0;
    if (since) {
        logger.info(`⏰ Away for ${Math.round((Date.now() - since) / 1000)}s — full re-sync (${reason})`);
        requestRefresh(reason);
        probeSocket();
    }
    if (since || reason === 'visibility') verifyAndReconnect(reason);
    lastActivityAt = Date.now();
}

// pagehide is the most reliable "the app is going to the background" signal
// on iOS standalone PWAs (visibilitychange is sometimes skipped there).
function handlePageHide() {
    hiddenAt = Date.now();
}

// iOS Safari restores the page from the back-forward cache (bfcache) on
// swipe-back / "rerun previous tab" — visibilitychange does NOT fire in
// that path. `pageshow` does, and the `persisted` flag distinguishes a
// bfcache restore (where the websocket is definitely dead) from a normal
// first load.
function handlePageShow(e: PageTransitionEvent) {
    if (e.persisted && currentConfig) {
        logger.info('♻️ Restored from bfcache — full reconnect + re-sync');
        hiddenAt = 0;
        teardownChannels();
        setupChannels(currentConfig);
        requestRefresh('bfcache');
        lastActivityAt = Date.now();
    }
}

function handleOnline() {
    logger.info('🌐 Network came online — reconnecting');
    if (currentConfig) {
        // Small delay to let the network stabilize
        setTimeout(() => {
            if (!currentConfig || !onDuty()) return;      // مخفيّةٌ لا تنتظر شيئاً: عودتُها تُوصلها وتقرأ (`comeBack`)
            if (document.visibilityState !== 'visible') return void rejoinHidden(currentConfig);
            teardownChannels();
            setupChannels(currentConfig);
            requestRefresh('online');
        }, 1000);
    }
}

function handleOffline() {
    logger.info('📡 Network went offline');
    isConnected = false;
}

// Handle page focus (works on mobile browsers better than visibilitychange).
// Only a focus that follows a genuine hide counts as a return — a bare
// focus with the page never hidden is the iOS keyboard-dismiss case (e.g.
// tapping "Send" after typing), which must NOT trigger onRefreshAll().
function handleFocus() {
    comeBack('focus');
}

// ─── Heartbeat ──────────────────────────────────────────────────

function startHeartbeat() {
    stopHeartbeat();
    heartbeatTimer = setInterval(() => {
        if (document.visibilityState !== 'visible') {
            if (onDuty()) void stayAwake();
            return;
        }

        // v13.83 — الفحص يجري في **كل** نبضة، لا بعد ٦٠ ثانية صمت فقط.
        // الفحص محلّي بالكامل (حالة الـsocket + حالة القنوات) بلا أي طلب
        // شبكة، فتكلفته صفر عملياً. وهذا ما يمسك الحالة التي أبلغ عنها ناصر:
        // المستخدم **داخل** التطبيق يتابع محادثة، فلا يقع أي حدث visibility
        // أو focus يوقظ المزامنة، والـsocket ميت بصمت منذ دقائق.
        verifyAndReconnect('heartbeat');

        // فحص ثانٍ ألطف: القنوات تبدو سليمة لكن لا يصل شيء منذ مدة طويلة —
        // نطلب إعادة جلب تحوّطية (مكبوحة بـrequestRefresh) لا إعادة بناء.
        // v17.56 — ومقبسٌ يُجيب نبضَه حيٌّ وإن لم يقع شيء: كانت صفحةٌ ساكنةٌ تقرأ كلَّ شيء كلَّ ٧٥ ثانية.
        // 🪤 والنبضُ يقول إن المقبسَ حيٌّ، لا إن الخادم يسمع ما يُكتب (`unheard`)، ولا إن آخرَ ما طُلب وصل (`whole`): فمعهما
        //    يبقى الموعدُ القديم، ومنه أوّلُ قراءةٍ بعد الفتح. ويُعدّ من آخر **قراءة** لا من آخر حدث: حدثٌ كلَّ دقائقَ (عدّاداتُ
        //    عروضه) كان يؤجّلها إلى الأبد.
        const alive = whole && !unheard && Date.now() - answeredAt < ANSWER_LIFE;
        if (Date.now() - readAt > (alive ? QUIET_REFRESH : STALE_THRESHOLD)) requestRefresh('heartbeat-stale');
    }, HEARTBEAT_INTERVAL);
}

function stopHeartbeat() {
    if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
    }
}

// ─── Channel Management ─────────────────────────────────────────

/** حالة قناة بالاسم، أو null إن لم تعد موجودة أصلاً. */
function channelState(topicPart: string): string | null {
    const ch = supabase.getChannels().find((c: any) =>
        typeof c?.topic === 'string' && c.topic.includes(topicPart)
    );
    return ch ? String((ch as any).state || '') : null;
}

/**
 * v13.83 — ما الذي يجعل الريل‑تايم «ميتاً وهو يبدو حيّاً»؟
 *
 * النسخة السابقة كانت تسأل سؤالاً واحداً: «هل كائن القناة موجود في القائمة؟»
 * وهذا السؤال **يُجاب بنعم دائماً**: في `realtime-js` تُنادى `_remove` من مكان
 * واحد فقط (إغلاق القناة بنفسها)، فالقناة التي ماتت بـ`CHANNEL_ERROR` أو
 * `TIMED_OUT` — حين يقتل iOS الـwebsocket، أو ينتقل الجهاز بين Wi‑Fi والبيانات،
 * أو تنتهي مهلة وسيط — **تبقى في `getChannels()` بحالة `errored`**. فكان الفحص
 * يمرّ كل ١٥ ثانية ولا يُعيد الاتصال أبداً، وتتوقّف الرسائل بلا أي إشارة.
 *
 * أُثبت بالتجربة على عميل realtime حقيقي موجَّه لمنفذ غير قابل للوصول:
 *     getChannels() → "realtime:rt-user-TEST=errored"
 *     الفحص القديم → «سليم ✅»   ·   الفحص الجديد → «معطّل ❌»
 *
 * الآن نسأل عن **الصحة لا الوجود**: الـsocket متصل فعلاً، وكل قناة متوقَّعة في
 * حالة `joined` (و`joining` مقبولة لأنها انضمام قيد التنفيذ).
 *
 * قنوات `rt-deal-*` مستثناة عمداً: مؤقّتة تُفتح وتُغلق مع صفحة العرض، فغيابها
 * ليس عطلاً.
 */
function findUnhealthyChannel(): string | null {
    if (!currentConfig) return null;

    // مستوى الـsocket نفسه — أرخص وأصدق فحص، وبلا أي طلب شبكة.
    try {
        if (!supabase.realtime.isConnected()) return 'socket:disconnected';
    } catch {
        /* واجهة غير متاحة — نكمل بفحص القنوات وحدها */
    }

    const hasUser = !!currentConfig.userId;
    const expected: Array<[string, boolean]> = [
        ['rt-global', true],
        ['rt-user-', hasUser],
        // قناة المحادثة المستقلة (v13.82). `rt-msgs` تطابق النسختين:
        // المُرشَّحة `rt-msgs-<id>` والمرتدّة `rt-msgs-fb-<id>`.
        ['rt-msgs', hasUser],
        ['rt-favorites-', hasUser],
    ];

    for (const [topic, required] of expected) {
        if (!required) continue;
        const st = channelState(topic);
        if (st === null) return `${topic}:missing`;
        if (st !== 'joined' && st !== 'joining') return `${topic}:${st}`;
    }
    return null;
}

function verifyAndReconnect(reason: string = 'verify') {
    if (!currentConfig) return;

    // مهلة استقرار بعد كل بناء: القنوات تحتاج لحظات للانضمام، وفحصها قبل ذلك
    // يُنتج حلقة هدم/بناء لا تنتهي.
    if (Date.now() - lastSetupAt < SETUP_GRACE) return;

    const problem = findUnhealthyChannel();
    if (!problem) {
        // سليمة — نصفّر عدّاد المحاولات فلا يرث اتصالٌ ناجح تأخيرَ ما قبله.
        isConnected = true;
        reconnectAttempts = 0;
        return;
    }

    if (Date.now() - lastForcedReconnectAt < RECONNECT_MIN_INTERVAL) return;
    lastForcedReconnectAt = Date.now();

    logger.warn(`🔄 Realtime unhealthy (${problem}) via ${reason} — rebuilding channels`);
    isConnected = false;
    teardownChannels();
    setupChannels(currentConfig);

    // ⚠️ جوهري: إعادة الاشتراك **لا تُعيد بثّ** الصفوف التي فاتت أثناء
    // الانقطاع — Supabase لا يحتفظ بها. فبلا إعادة جلب صريحة هنا تبقى رسالة
    // المحادثة مفقودة إلى الأبد رغم نجاح إعادة الاتصال. هذا السطر هو الفرق
    // بين «عاد الاتصال» و«عادت الرسالة».
    rebuilt(`reconnect:${reason}`);
}

function teardownChannels() {
    // Remove only our managed channels. 🪤 v17.56 — و`rt-deal-*` ليست منها: يفتحها ويغلقها عارضُ العرض، وكانت تُهدم هنا ولا
    // يعيدها أحد، فيبقى «المتبقّي» أمام المشتري على ما قبل أوّل انقطاع. والمكتبةُ تعيد انضمامَها بنفسها.
    const channels = supabase.getChannels();
    channels
        .filter((c: any) => {
            const topic = typeof c?.topic === 'string' ? c.topic : '';
            return topic.includes('rt-user-') ||
                   topic.includes('rt-global') ||
                   topic.includes('rt-msgs') ||
                   topic.includes('rt-favorites-');
        })
        .forEach((c: any) => supabase.removeChannel(c));

    // 🪤 v17.57 — والمقبسُ ساقطٌ: طلبُ ما هُدم وما بُني يبقى عند المكتبة، وكلُّ محاولةٍ تزيد عليه، فيخرج كلُّه دفعةً حين يعود
    //    الخادم (قِيس ٩٦٠ اشتراكاً من صفحةٍ واحدةٍ بعد ساعة). ما يُبنى بعد هذا يكتب طلبَه من جديد، وقناةُ العرض تعيدها المكتبة.
    const waiting = supabase.realtime.sendBuffer;
    if (waiting?.length > STALE_SENDS) waiting.length = 0;

    userChannel = null;
    globalChannel = null;
    messagesChannel = null;
    favoritesChannel = null;
    isConnected = false;
}

// ─── The account channel is back ─────────────────────────────────────
let hearTimer: ReturnType<typeof setTimeout> | null = null;
/** الخادمُ لا يسمع ما يُكتب، أو لم يقل بعدُ إنه يسمعه. */
let unheard = false;
/** متى فُتحت الجلسةُ ولمّا تسمع بعد. صفرٌ بعد أوّل مرّة. */
let openedAt = 0;
/** قراءاتٌ للحساب تعذّرت متتاليةً. */
let misses = 0;
const HEAR_PATIENCE = 3_000;
const FIRST_JOIN = 4_000;

/**
 * v17.56 — قناةُ الحساب تسمع الآن ما يُكتب. وما كُتب وهي مقطوعةٌ **لا يُعاد بثُّه**، والمكتبةُ تعيد الانضمامَ بنفسها بلا علمنا:
 * فكانت علامةُ «لوحتي» وبطاقاتُ الطلبات تبقى على ما قبل الانقطاع حتى يُقفل التطبيق (بلاغُ ناصر، ٣٠ ديسمبر).
 *
 * 🪤 «انضممت» (`SUBSCRIBED`) تسبق «أسمع»: الخادمُ يفتح الاستماعَ للجداول بعدها ويقوله برسالة `system`. فالقراءةُ بعد
 *    الثانية، وإن تأخّرت (أو لم يقلها الخادم) فبعد مهلةٍ قصيرة، ثم مرّةً أخرى حين تصل.
 * 🪤 وأوّلُ انضمامٍ مع فتح الصفحة لا يقرأ: القراءةُ الأولى جاريةٌ معه. إلّا إن تأخّر عنها، فقد كُتب بينهما ما لم يُسمع.
 *    ومن ينتظر الطلبات (`awaitsOrders`) يقرأ على كلّ حال: طلبٌ وقع بين القراءة والسماع لا نغمةَ له ولا بطاقة.
 * 🪤 و«أسمع» تأتي ثانيةً بلا انضمامٍ جديد حين يسقط سمعُ الخادم نفسِه ثم يعود: وما كُتب بينهما فات.
 */
function accountHears(said: boolean) {
    unheard = !said;
    if (hearTimer) clearTimeout(hearTimer);
    hearTimer = null;
    const first = openedAt > 0 && Date.now() - openedAt < FIRST_JOIN;
    openedAt = 0;
    // 🪤 وقراءةٌ كاملةٌ مؤجَّلةٌ (`rebuilt`) لا يُكتفى بانتظارها: كانت نغمةُ طلبٍ وقع في انقطاعِ لحظةٍ تتأخّر إلى دقيقة.
    //    فتُعجَّل، وإن بقيت بعيدةً قُرئ الحسابُ وحده الآن.
    const late = everything.waiting(), wait = soon();
    if (late) requestRefresh('account channel back', wait);
    if ((!late || wait > CROWD) && (!first || currentConfig?.awaitsOrders?.())) account.ask('account channel back');
}

function setupChannels(config: RealtimeConfig) {
    const { userId } = config;
    // v13.83 — ختم وقت البناء: فحص الصحة يمتنع عن الحكم قبل انقضاء مهلة
    // الاستقرار، وإلا هدم القنوات وهي لا تزال في حالة `joining`.
    lastSetupAt = Date.now();

    if (userId) {
        // ─── 1. User-specific channel (notifications + bookings) ────
        userChannel = supabase.channel(`rt-user-${userId}`);

    // Notifications: INSERT
    userChannel.on('system', {}, (m: any) => { if (m?.extension === 'postgres_changes') { if (m.status === 'ok') accountHears(true); else unheard = true; } });

    userChannel.on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`
    }, (payload) => {
        lastActivityAt = Date.now();
        lastSyncAt.notifications = Date.now();
        config.onNotificationInsert(payload);
    });

    // Notifications: UPDATE (mark as read from another device)
    userChannel.on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`
    }, (payload) => {
        lastActivityAt = Date.now();
        config.onNotificationUpdate(payload);
    });

    // Notifications: DELETE
    // 🔴 v15.57 — كان هذا الاشتراك **بلا `filter`** بينما جاراه (INSERT و
    //    UPDATE) مُرشَّحان على `user_id`. أي أن خادم الريل‑تايم كان يُقيّم
    //    **كلّ** حذفِ إشعارٍ في المنصّة أمام **كلّ** متّصل. ولم يكن ذلك ظاهراً
    //    لأن لا شيء كان يحذف الإشعارات أصلاً — والمنظّفُ الجديد
    //    (`taki_prune_notifications`) كان سيكشفه فجأةً: ٩٥٩ صفّاً مرشّحاً
    //    للحذف ⇒ ٩٥٩ حدثاً × كلّ جهازٍ مفتوح. (نفسُ العيب الذي أُصلح على
    //    `bookings` في v13.80 — انظر التعليق أسفله.)
    // 🪤 والمرشّح يعمل على الحذف **لأن** `notifications` بـREPLICA IDENTITY
    //    FULL (مقيس)، فالصفُّ القديم يصل كاملاً ومعه `user_id`. ولو أُنزلت
    //    هويّةُ النسخ إلى DEFAULT يوماً، صار هذا المرشّح يحجب كلّ حدثِ حذف.
    userChannel.on('postgres_changes', {
        event: 'DELETE',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`
    }, (payload) => {
        lastActivityAt = Date.now();
        config.onNotificationUpdate(payload);
    });

    // ─────────────────────────────────────────────────────────────
    // Bookings — v13.80: مُرشَّحة على الخادم بدل استقبال كل حجوزات المنصّة.
    //
    // كان الاشتراك بلا `filter`، أي أن خادم الريل‑تايم يُقيّم صلاحية **كل**
    // تغيير على `bookings` أمام **كل** متصل ثم يرمي ما لا يخصّه. هذا حسابياً
    // (عدد التغييرات × عدد المتصلين): مقبول بآلاف المستخدمين، ومستحيل
    // بملايينهم — كل حجز في المملكة كان يُقيَّم أمام كل جهاز مفتوح.
    //
    // الآن اشتراكان مُرشَّحان على القاعدة: صفوفي كمشترٍ، وصفوفي كتاجر. الحساب
    // صار بعدد التغييرات وحدها، وما يصل الجهاز يخصّه أصلاً.
    //
    // الحذف يبقى باشتراك ثالث بلا ترشيح **عمداً**: صفّ الحذف في WAL لا يحمل
    // إلا المفتاح الأساسي (`barcode`)، فأي ترشيح على `user_id`/`store_id` لن
    // يطابقه أبداً وتضيع أحداث الحذف. والحذف نادر (الإلغاء تغيير حالة لا حذف)
    // فحِمله لا يُذكر.
    // ─────────────────────────────────────────────────────────────
    const onBooking = (payload: any) => {
        lastActivityAt = Date.now();
        lastSyncAt.bookings = Date.now();
        config.onBookingChange(payload);
    };

    userChannel.on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'bookings',
        filter: `user_id=eq.${userId}`
    }, onBooking);

    userChannel.on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'bookings',
        filter: `store_id=eq.${userId}`
    }, onBooking);

    userChannel.on('postgres_changes', {
        event: 'DELETE',
        schema: 'public',
        table: 'bookings'
    }, onBooking);

    // ─────────────────────────────────────────────────────────────
    // Booking messages — v13.82: قناة مستقلة مُرشَّحة.
    //
    // كانت آخر اشتراك بلا ترشيح: كل رسالة في المنصّة تُقيَّم أمام كل جهاز.
    // الترشيح صار ممكناً بعد عمود `recipient_id` (يُملأ بمشغّل في القاعدة،
    // فلا يُزوَّر من العميل):
    //     recipient_id = أنا  → الوارد
    //     sender_id    = أنا  → إيصالات القراءة على رسائلي أنا
    //
    // 🔴 v17.56 — وكان لها ارتدادٌ إلى اشتراكٍ بلا ترشيح إن سقطت (لخادمٍ لم تصله هجرة v13.82): وكلُّ انقطاعٍ عابرٍ
    //    يُسقطها، فيبقى الجهازُ بعده يسمع رسائلَ المنصّة كلِّها حتى يُعاد تحميلُ الصفحة. والعمودُ على الخادم ⇒ أُزيل.
    // ─────────────────────────────────────────────────────────────
    const onMessage = (payload: any) => {
        lastActivityAt = Date.now();
        config.onBookingMessage?.(payload);
    };

    messagesChannel = supabase.channel(`rt-msgs-${userId}`);
    messagesChannel.on('postgres_changes', {
        event: '*', schema: 'public', table: 'booking_messages',
        filter: `recipient_id=eq.${userId}`,
    }, onMessage);
    messagesChannel.on('postgres_changes', {
        event: '*', schema: 'public', table: 'booking_messages',
        filter: `sender_id=eq.${userId}`,
    }, onMessage);
    messagesChannel.subscribe();

    // User profile changes (for this user — settings, keywords, etc.)
    userChannel.on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'users',
        filter: `id=eq.${userId}`
    }, (payload) => {
        lastActivityAt = Date.now();
        lastSyncAt.user = Date.now();
        config.onUserChange(payload);
    });

        userChannel.subscribe((status) => {
            if (status === 'SUBSCRIBED') {
                logger.info('✅ Realtime user channel connected:', userId);
                isConnected = true;      // والعدّادُ يصفّره فحصٌ يرى **كلَّ** القنوات سليمة: قناةٌ تُرفض وأختُها تُقبل كانت تُعيد البناءَ كلَّ ثانية
                unheard = true;
                if (hearTimer) clearTimeout(hearTimer);
                hearTimer = setTimeout(() => accountHears(false), HEAR_PATIENCE);
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                logger.warn('❌ Realtime user channel error:', status);
                isConnected = false;
                scheduleReconnect();
            } else if (status === 'CLOSED') {
                isConnected = false;
            }
        });
    }

    // ─── 2. Global channel (deals + store profiles) ────────────
    globalChannel = supabase.channel('rt-global');

    // ─────────────────────────────────────────────────────────────
    // Deals + Ratings — v13.81: من بثّ عام إلى ما يخصّ المستخدم فعلاً.
    //
    // كانا مشتركين على **كل** صفوف الجدولين بلا ترشيح. معناه أن كل نقص كمية
    // في أي عرض بأي مدينة (وهو يحدث مع كل حجز في المنصّة) كان يُقيَّم ويُبَثّ
    // إلى **كل جهاز مفتوح**. بعشرات العروض لا يُلاحَظ؛ بمليون عرض ومليون
    // متصل يصير أضخم بند في فاتورة الخادم — وأول ما ينهار.
    //
    // القاعدة الصحيحة: لا أحد يحتاج بثّاً حيّاً لمليون عرض، إنما لما يخصّه:
    //   • التاجر  → عروضه هو وتقييمات متجره (ترشيح على store_id).
    //   • المشتري → العرض المفتوح أمامه الآن (اشتراك موجّه — `watchDeal`).
    //   • البقية  → تحديث عند العودة للتطبيق/السحب للتحديث (قائم منذ v10.22).
    // ─────────────────────────────────────────────────────────────
    if (userId) {
        globalChannel.on('postgres_changes', {
            event: '*',
            schema: 'public',
            table: 'deals',
            filter: `store_id=eq.${userId}`
        }, (payload) => {
            lastActivityAt = Date.now();
            lastSyncAt.deals = Date.now();
            config.onDealChange(payload);
        });

        globalChannel.on('postgres_changes', {
            event: '*',
            schema: 'public',
            table: 'ratings',
            filter: `store_id=eq.${userId}`
        }, (payload) => {
            lastActivityAt = Date.now();
            config.onRatingChange?.(payload);
        });
    }

    // Store profiles (sellers)
    //
    // v13.21 — SCALE-CRITICAL: this used to subscribe to EVERY row of `users`
    // and discard non-sellers on the CLIENT. The server still had to evaluate
    // and fan out every buyer row change to every connected client — and the
    // live-location watcher writes users.lat/lng for every shopper as they
    // move. At a million shoppers that is a permanent firehose broadcast to a
    // million sockets (the single most expensive thing the app did).
    // The server-side filter below drops buyers at the source; the merchant's
    // own profile updates still arrive on the per-user channel above
    // (filter: id=eq.<me>), so nothing is lost.
    //
    // The filter is `neq.buyer`, NOT `eq.seller`: Nasser's own store is
    // ADMIN-owned, and every `user_type='seller'` filter in this codebase has
    // historically hidden it (see the admin-owner gate lessons). `neq.buyer`
    // keeps sellers AND admin-owned stores while still dropping the millions
    // of shopper rows that cause the fan-out.
    globalChannel.on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'users',
        filter: 'user_type=neq.buyer'
    }, (payload) => {
        lastActivityAt = Date.now();
        lastSyncAt.storeProfiles = Date.now();
        config.onUserChange(payload);
    });

    globalChannel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
            logger.info('✅ Realtime global channel connected');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            logger.warn('❌ Realtime global channel error:', status);
            scheduleReconnect();
        }
    });

    if (userId) {
        // ─── 3. Favorites channel (for this user) ──────────────────
        favoritesChannel = supabase.channel(`rt-favorites-${userId}`);

        favoritesChannel.on('postgres_changes', {
            event: '*',
            schema: 'public',
            table: 'favorites',
            filter: `user_id=eq.${userId}`
        }, (payload) => {
            lastActivityAt = Date.now();
            lastSyncAt.favorites = Date.now();
            config.onFavoriteChange(payload);
        });

        favoritesChannel.subscribe((status) => {
            if (status === 'SUBSCRIBED') {
                logger.info('✅ Realtime favorites channel connected');
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                // v13.83 — كانت هذه القناة وحدها بلا أي معالجة خطأ: تسقط
                // فتبقى ساقطة إلى الأبد (المفضّلة تتوقف عن التحديث بصمت).
                logger.warn('❌ Realtime favorites channel error:', status);
                scheduleReconnect();
            }
        });
    }
}

/**
 * v17.57 — لسانٌ مفتوحٌ في الخلفية على حاسب المتجر ينتظر الطلبات. والمكتبةُ **لا تعيد وصلَ صفحةٍ مخفيّة**: كان أوّلُ انقطاعٍ يُصمّه،
 * فيصل الطلبُ بلا نغمةٍ حتى يعود إليه صاحبُه. ومن لا ينتظر طلباً لا يُوصل مخفيّاً: عودتُه تقرأ كلَّ شيء.
 */
const onDuty = () => document.visibilityState === 'visible' || !!(currentConfig?.userId && currentConfig.awaitsOrders?.());

/**
 * 🪤 والمكتبةُ تُبقي المقبسَ الساقط في يدها ما دامت الصفحةُ مخفيّة، فيعود طلبُ الاتصال بلا عمل: يُترك أوّلاً، ثم تُبنى القنوات.
 *    ويقرأ الحسابَ عودُ قناته (`accountHears`) وحده، والبقيّةَ عودةُ صاحب الصفحة (`comeBack`).
 */
async function rejoinHidden(config: RealtimeConfig) {
    const built = lastSetupAt, live = await signedIn();
    if (config !== currentConfig || !findUnhealthyChannel()) return;
    if (!live) return scheduleReconnect();
    try { if (!supabase.realtime.isConnected()) await supabase.realtime.disconnect(); } catch { /* لا مقبسَ يُترك */ }
    if (config !== currentConfig || built !== lastSetupAt) return;   // خرج من حسابه، أو عاد إلى الصفحة فبُنيت له
    teardownChannels();
    setupChannels(config);
}

let asking: Promise<boolean> | null = null;
/** هل رمزُ الدخول صالح؟ يُقرأ من الجهاز بلا طلب، ولا يُجدَّد إلا ما انتهى أو أوشك. وسؤالٌ واحدٌ في وقتٍ واحد. */
const signedIn = (): Promise<boolean> => {
    if (!asking) asking = supabase.auth.getSession().then(({ data }) => !!data?.session, () => false).finally(() => { asking = null; });
    return asking;
};

/**
 * v17.57 — ورمزُ الدخول عمرُه ساعة، والمكتبةُ توقف تجديدَه ما دامت الصفحةُ مخفيّة، ونداءاتُ الصفحة واقفة: فيُغلق الخادمُ
 * قنواتِها كلَّها بعد ساعةٍ من مغادرتها، وتبقى صمّاء. فيُسأل عنه مع كلّ نبضة، وما أُغلق (`CLOSED` لا يطلب أحدٌ عودتَه) يُطلب.
 * 🪤 وقناةٌ تُبنى برمزٍ منتهٍ تُرفض، والمكتبةُ تعيد طلبَها كلَّ ثوانٍ بلا نهاية: لذا يُسأل `rejoinHidden` عنه قبل البناء.
 */
async function stayAwake() {
    await signedIn();
    if (document.visibilityState !== 'visible' && onDuty() && Date.now() - lastSetupAt >= SETUP_GRACE) {
        if (findUnhealthyChannel()) scheduleReconnect(); else reconnectAttempts = 0;
    }
}

function scheduleReconnect() {
    if (reconnectTimer) return;

    // Exponential backoff: 1s, 2s, 4s, 8s, ... up to MAX_RECONNECT_DELAY
    const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), MAX_RECONNECT_DELAY);
    reconnectAttempts++;

    logger.info(`🔄 Scheduling reconnect in ${delay}ms (attempt ${reconnectAttempts})`);

    const broke = Date.now();
    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (!currentConfig || !onDuty()) return;
        if (document.visibilityState !== 'visible') return void rejoinHidden(currentConfig);
        // 🪤 v17.56 — والقنواتُ قد أُعيد بناؤها أثناء الانتظار (عاد من الخلفية): كان خبرُ سقوط القديمة يهدم الجديدةَ السليمة
        //    ويقرأ الموقعَ كلَّه مرّةً ثانية مع كلّ عودة.
        if (findUnhealthyChannel()) {
            teardownChannels();
            setupChannels(currentConfig);
            // v13.83 — نفس درس verifyAndReconnect: إعادة الاشتراك لا تُعيد
            // الصفوف الفائتة، فبلا إعادة الجلب هنا يبقى ما فات مفقوداً.
            rebuilt('reconnect-backoff');
        } else if (readAt < broke && !everything.waiting()) {
            // عادت وحدها (المكتبةُ تعيد وصلَها): لا تُهدم، ويُقرأ ما كُتب وهي ساقطة
            requestRefresh('reconnect-backoff', soon());
        }
    }, delay);
}

// ─── Public API ─────────────────────────────────────────────────

export const realtimeService = {
    /**
     * Initialize the realtime service for a logged-in user.
     * Sets up all channels, listeners, and background monitors.
     */
    connect(config: RealtimeConfig): CleanupFn {
        logger.info('🚀 Realtime Service: Connecting for user', config.userId || 'guest');

        // Tear down any previous session
        this.disconnect();

        currentConfig = config;
        lastActivityAt = openedAt = Date.now();
        reconnectAttempts = misses = 0;
        readAt = Date.now();
        whole = false;
        hearBeats();

        // Setup channels
        setupChannels(config);

        // Start heartbeat monitoring
        startHeartbeat();

        // Register visibility and network listeners
        document.addEventListener('visibilitychange', handleVisibilityChange);
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        window.addEventListener('focus', handleFocus);
        window.addEventListener('pagehide', handlePageHide);
        window.addEventListener('pageshow', handlePageShow);

        // NOTE: no auto-refresh on connect. Cold load is owned by
        // AppContext.initData(); a login re-connect is hydrated by the
        // SIGNED_IN auth path; a genuine "was away → came back" reconnect
        // goes through the visibility/focus/online/pageshow handlers, which
        // all funnel into the coalesced requestRefresh(). The old
        // unconditional 500 ms onRefreshAll here fired a 5-query refetch
        // right on top of initData on every single page open.

        return () => this.disconnect();
    },

    /**
     * Disconnect all channels and remove all listeners.
     */
    disconnect() {
        logger.info('🔌 Realtime Service: Disconnecting');

        currentConfig = null;
        stopHeartbeat();

        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
        // Reset so the first refresh after a genuine reconnect is honored.
        everything.reset();
        account.reset();
        if (hearTimer) clearTimeout(hearTimer);
        if (probeTimer) clearTimeout(probeTimer);
        hearTimer = probeTimer = null;
        unheard = false;

        teardownChannels();

        document.removeEventListener('visibilitychange', handleVisibilityChange);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
        window.removeEventListener('focus', handleFocus);
        window.removeEventListener('pagehide', handlePageHide);
        window.removeEventListener('pageshow', handlePageShow);
    },

    /**
     * Force a full data refresh right now.
     */
    async forceRefresh() {
        if (currentConfig) {
            logger.info('🔄 Realtime Service: Force refresh (explicit)');
            // Explicit user intent (pull-to-refresh) — bypass the coalescer
            // but still stamp the clock so an incidental focus/visibility
            // event a second later doesn't immediately refetch again.
            everything.ran();
            await readAll();
        }
    },

    /**
     * v17.56 — طلبٌ غيّر حالتَه **هذا الجهازُ نفسُه** وقبله الخادم: صفُّه الذي أعاده يُعامَل كحدثٍ وصل.
     * 🪤 كان من يحتاج الخبرَ (العلامةُ والنغمةُ واللافتة) ينتظره من البثّ وحده: والبثُّ مقطوعٌ ⇒ «تم تسليم الطلب» على
     *    الشاشة، وفوقها علامةُ طلبٍ لم يُسلَّم. والحدثُ نفسُه حين يصل بعدها لا يغيّر شيئاً.
     */
    bookingSettled(row: any) {
        if (row?.barcode) currentConfig?.onBookingChange({ eventType: 'UPDATE', new: row, old: {} });
    },

    /** ما على الشاشة قد يكون أقدمَ ممّا عند الخادم: رفض تغييراً، أو غيّر بابٌ آخرُ حالةَ طلب. */
    rereadAccount(reason: string) { account.ask(reason); },

    /** هل وصل كلُّ ما يخصّ الحساب؟ وما لم يصل يُطلب ثانيةً، ويتباعد الطلبُ ما دام لا يصل. والمخفيّةُ لا تطلب إلّا لمن ينتظر الطلبات: عودتُها تقرأ. */
    accountRead(ok: boolean) {
        misses = ok ? 0 : misses + 1;
        if (!ok && onDuty()) account.ask('account read failed', Math.min(60_000, 4_000 * 2 ** misses));
    },

    /**
     * هل كلُّ قنواتنا منضمّةٌ والـsocket متصل؟ **بلا أيّ طلب شبكة**.
     *
     * 🔴 v16.14 — وُجدت لسببٍ مقيس: `AppContext` كان يستطلع صفحةَ العروض
     *    الأولى **كلَّ ٣٠ ثانية** لكلّ جهازٍ في المقدّمة، حارساً من «حزمةِ
     *    ريل‑تايم سقطت بصمت». وقِيس وزنُ الاستطلاع من الإنتاج: **٤٠٬٦٣٦
     *    بايتاً** للنداء الواحد ⇒ ٤٫٨ م.ب/ساعة لكلّ جهازٍ مفتوح، واستعلامٌ
     *    لكلّ جهازٍ كلَّ ٣٠ ثانية على **نواةٍ واحدة**. بمليون جهازٍ مفتوح
     *    = ٣٣ ألف استعلامٍ في الثانية — أي أن الحارسَ نفسَه كان سقفَ التوسّع.
     * ⇒ الحارسُ يبقى، لكنّه يُقاس بصحّة القناة: صحيحةٌ ⇒ نافذةٌ طويلة،
     *    معطّلةٌ ⇒ الاستطلاعُ هو الشبكة. وهذا نفسُ المميِّز الذي يستعمله
     *    `verifyAndReconnect` فلا قاعدتان تنحرفان.
     */
    isHealthy(): boolean {
        if (!currentConfig) return false;
        return findUnhealthyChannel() === null;
    },

    /**
     * Get connection status.
     */
    getStatus() {
        return {
            isConnected,
            lastActivityAt,
            reconnectAttempts,
            lastSyncAt: { ...lastSyncAt },
        };
    },

    /**
     * Mark activity — call this from any handler that receives
     * realtime data to keep the heartbeat happy.
     */
    markActivity() {
        lastActivityAt = Date.now();
    },

    /**
     * v13.81 — اشتراك موجّه على **عرض واحد**: يستعمله من يفتح صفحة العرض.
     *
     * بعد إلغاء البثّ العام للعروض، هذا هو ما يُبقي «٣ متبقية» تتناقص أمام
     * عين المشتري وهو ينظر إلى الصفحة — وهو الموضع الوحيد الذي تهمّ فيه
     * اللحظية للمشتري. قناة مستقلة لكل عرض مفتوح، تُغلق بمغادرته، فالتكلفة
     * على الخادم بعدد من يشاهدون هذا العرض الآن لا بعدد مستخدمي المنصّة.
     *
     * يُرجع دالة إلغاء الاشتراك (استعملها في `useEffect` cleanup).
     * `onBack`: عاد سمعُها بعد انقطاع، وما كُتب بينهما لا يُعاد بثُّه: يُقرأ العرضُ من جديد.
     */
    watchDeal(dealId: string, onChange: EventCallback, onBack: () => void): CleanupFn {
        if (!dealId) return () => {};
        const ch = supabase.channel(`rt-deal-${dealId}`);
        ch.on('postgres_changes', {
            event: '*', schema: 'public', table: 'deals', filter: `id=eq.${dealId}`,
        }, (payload) => {
            lastActivityAt = Date.now();
            lastSyncAt.deals = Date.now();
            onChange(payload);
        });
        let heard = false;
        ch.on('system', {}, (m: any) => {
            if (m?.extension !== 'postgres_changes' || m.status !== 'ok') return;
            if (heard) onBack();
            heard = true;
        });
        ch.subscribe();
        return () => { try { supabase.removeChannel(ch); } catch { /* ignore */ } };
    }
};
