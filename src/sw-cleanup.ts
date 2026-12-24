/**
 * الخدمةُ العاملة، وتحديثُ الصفحة وهي مفتوحة.
 *
 * القرارُ كلُّه على سؤالٍ واحد: هل إصدارُ هذه الصفحة (`APP_VERSION`) هو ما على الخادم (`CACHE_NAME` في `/sw.js`)؟
 *  - هو نفسُه ⇒ لا شيء. ومنه أوّلُ زيارةٍ وأوّلُ فتحٍ بعد نشرة: الصفحةُ تُجلب من الشبكة أوّلاً فهي الجديدةُ أصلاً.
 *    🪤 وكان كلاهما يُحمّلها مرّتين (قِيس في v17.36): كلُّ خدمةٍ عاملةٍ تتسلّم الصفحةَ كانت تُعدّ تحديثاً.
 *  - أحدث، وقد فُتحت الصفحةُ الآن أو عاد إليها صاحبُها ⇒ تُبدَّل من تلقائها — ما لم يكن فيها ما يضيع:
 *    كتابةٌ لم تُرسل · صورةٌ يختارها · نافذةٌ مفتوحة · شاشةٌ تنتظر رسالةَ بريد (`data-keep-page`).
 *    🪤 آيفون يُعيد التطبيقَ المثبَّت من الذاكرة بلا تحميل، فبلا هذا السؤال عند كلّ عودةٍ يبقى على القديم أيّاماً.
 *  - أحدث وهو يستعملها ⇒ الشريطُ الأخضر (`UpdateBanner`)، ومتى يُبدّلها قرارُه.
 *    وإن طلبت صفحةٌ قديمةٌ قطعةً لم تعد على الخادم بدّلها `ErrorBoundary` وحده.
 */
import { overlayOpen } from './utils/overlay';

export const UPDATE_EVENT = 'taki:sw-update-available';

/** إصدارُ هذه الصفحة: يكتبه البناءُ في ترويستها (`scripts/inject-version.js`). وبلا وسمٍ (خادمُ التطوير) لا مقارنة. */
const APP_VERSION = typeof document === 'undefined' ? ''
    : document.querySelector('meta[name="taki-version"]')?.getAttribute('content') ?? '';

/** إصدارُ الخادم كما تكتبه `sw.js` في نصّها وفي رسالتها — أو فراغ. */
const versionIn = (text: unknown): string => /taki-cache-v([\d.]+)/.exec(String(text ?? ''))?.[1] ?? '';

const MARK = '_taki_r';
/**
 * لأيّ إصدارٍ أُعيد التحميلُ قبل لحظة — فلا يُعاد لأجله ثانيةً إن عادت الصفحةُ قديمة.
 * يعبر في العنوان لا في التخزين (قد يُمنع)، ويُمحى منه فوراً فلا يُنسخ مع الرابط.
 */
const arrivedFor = ((): string => {
    try {
        const u = new URL(window.location.href);
        const mark = u.searchParams.get(MARK);
        if (mark === null) return '';
        u.searchParams.delete(MARK);
        window.history.replaceState(window.history.state, '', u.toString());
        return mark.split('-')[0];
    } catch { return ''; }
})();

/** ما كتب فيه صاحبُ الصفحة أو اختار منه صورة. (وقائمةُ مدينةٍ أو مفتاحٌ ليسا كتابةً تضيع.) */
const touched = new Set<HTMLInputElement>();
const NOT_WRITING = 'select, [type="checkbox"], [type="radio"], [type="range"]';
const onTouch = (e: Event): void => {
    const el = e.target as HTMLInputElement | null;
    if (!el || (e.type === 'click' ? el.type !== 'file' : el.matches(NOT_WRITING))) return;
    for (const old of touched) if (!old.isConnected) touched.delete(old);
    touched.add(el);
};

/** حقلٌ غادر الشاشةَ أو أُفرغ لا يحمل شيئاً. والصورةُ تُقرأ ويُفرغ حقلُها، فيكفي أنه ما زال معروضاً. */
const holdsWork = (el: HTMLInputElement): boolean =>
    el.isConnected && (el.type === 'file' || !!el.value);

const wouldLoseWork = (): boolean =>
    !!document.activeElement?.matches('input, textarea, iframe')
    || [...touched].some(holdsWork)
    || overlayOpen()
    || !!document.querySelector('[data-keep-page]');

let newest = '';
let offered = false;
/** أعلى الخادم أحدثُ من هذه الصفحة وينتظر ضغطةَ صاحبها؟ (الشريطُ يُحمَّل بعد الحدث أحياناً فيسأل.) */
export const updateWaiting = (): boolean => offered;

function settle(server: string, justOpened: boolean): void {
    if (!APP_VERSION || !server || server === APP_VERSION) return;
    newest = server;
    if (justOpened && server !== arrivedFor && !wouldLoseWork()) { void applySwUpdate(); return; }
    offered = true;
    window.dispatchEvent(new Event(UPDATE_EVENT));
}

/** أحداثُ العودة تأتي دفعةً (آيفون): سؤالٌ واحدٌ يكفيها. */
const PROBE_GAP_MS = 15_000;
/** جوابٌ تأخّر عن هذا يصل وقد بدأ يستعمل الصفحة: يُعرض عليه ولا تُبدَّل تحته. */
const FRESH_MS = 4_000;
let lastProbe = -Infinity;
async function probe(): Promise<void> {
    const asked = Date.now();
    if (document.visibilityState === 'hidden' || asked - lastProbe < PROBE_GAP_MS) return;
    lastProbe = asked;
    try {
        // عنوانٌ جديدٌ كلَّ مرّة: خدمةٌ عاملةٌ أقدمُ من v17.37 ما زالت على الجهاز تُجيب `/sw.js` من مخزونها
        const res = await fetch(`/sw.js?_v=${asked}`, { cache: 'no-store' });
        if (res.ok) settle(versionIn(await res.text()), Date.now() - asked < FRESH_MS);
    } catch { /* بلا شبكة — يُسأل عند العودة التالية */ }
}

async function watchWorker(): Promise<void> {
    // كلُّ خدمةٍ عاملةٍ تتسلّم العمل تقول إصدارَها. (وفي الخلفيّة قد يُسقطها آيفون: يكفيها سؤالُ العودة.)
    navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'TAKI_SW_UPDATED') settle(versionIn(event.data.version), false);
    });

    try {
        // v14.13 — التسجيلُ هنا مفصولاً تماماً عن إذن الإشعارات: العاملُ يُسجَّل دائماً، والإذنُ لا يُطلب إلّا
        // بزرٍّ صريح بعد أوّل حجزٍ ناجح.
        const reg = (await navigator.serviceWorker.getRegistration('/'))
            // العنوان عبر `import.meta.url` شرطُ Parcel لتجميع العامل صحيحاً.
            ?? (await navigator.serviceWorker.register(new URL('../sw.js', import.meta.url), { type: 'module' }));
        // آيفون يؤخّر فحصَ العامل حتى ٢٤ ساعة إن تُرك له: يُسأل عند الفتح والعودة وكلَّ دقيقةٍ والصفحةُ أمامه.
        const refresh = () => {
            if (document.visibilityState === 'visible') reg.update().catch(() => { /* بلا شبكة */ });
        };
        refresh();
        setInterval(refresh, 60_000);
        document.addEventListener('visibilitychange', refresh);
    } catch { /* متصفّحٌ يمنع التسجيل: يبقى سؤالُ العودة */ }

    // Defensive: unregister legacy non-/sw.js workers (pre-v10).
    try {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const r of regs) {
            const scriptUrl = r.active?.scriptURL || r.installing?.scriptURL || r.waiting?.scriptURL || '';
            const isOurNewSW = scriptUrl.endsWith('/sw.js') || /\/sw\.[a-f0-9]+\.js$/.test(scriptUrl);
            if (!isOurNewSW) {
                await r.unregister().catch(() => {});
            }
        }
    } catch { /* ignore */ }
}

if (typeof window !== 'undefined') {
    document.addEventListener('input', onTouch, { capture: true, passive: true });
    document.addEventListener('click', onTouch, { capture: true, passive: true });
    const onForeground = () => { void probe(); };
    onForeground();
    document.addEventListener('visibilitychange', onForeground);
    window.addEventListener('pageshow', onForeground);
    window.addEventListener('focus', onForeground);
    if ('serviceWorker' in navigator) void watchWorker();
}

/**
 * تبديلُ الصفحة بالنسخة الجديدة الآن — من تلقائها، أو بضغطة الشريط، أو من لوحة المدير.
 * لا تنتظر مصافحةَ الخدمة العاملة: في آيفون قد لا تأتي («التحديثُ يعلّق وأضطرّ للخروج»). فتمسح المخزونَ وتفتح
 * عنواناً لم يُفتح من قبل، فلا تبقى نسخةٌ قديمةٌ تُجيب.
 */
export async function applySwUpdate(): Promise<void> {
    try {
        const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('/') : undefined;
        reg?.waiting?.postMessage({ type: 'SKIP_WAITING' });
    } catch { /* المسحُ والتحميلُ أدناه يكفيان */ }

    try {
        if ('caches' in window) for (const key of await caches.keys()) await caches.delete(key);
    } catch { /* تخزينٌ ممنوع */ }

    try {
        const u = new URL(window.location.href);
        u.searchParams.set(MARK, `${newest}-${Date.now()}`);
        window.location.replace(u.toString());
    } catch {
        window.location.reload();
    }
}
