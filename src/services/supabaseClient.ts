import { createClient, isAuthSessionMissingError } from '@supabase/supabase-js';
import { logger } from '../utils/logger';
import { lsGetJson, lsRemove } from '../utils/safeStorage';
import { IMP_KEY } from '../utils/impersonationSession';
import { AUTH_RECOVERY_EVENT, readRecoveryMark, recentRecovery, takeRecoveryNotice, writeRecoveryMark } from './authRecoveryMark';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
        '[TAKI] Missing Supabase environment variables. ' +
        'Set SUPABASE_URL and SUPABASE_ANON_KEY in your .env before starting the app.'
    );
}

export const supabaseConfig = {
    url: supabaseUrl,
    key: supabaseAnonKey
};

// Custom auth lock: serialise token-refresh attempts within this tab so a
// fresh request can never "steal" the lock from a still-running one. The
// default Web Locks adapter throws "another request stole it" when the
// browser revokes a stale lock; that warning was bubbling up to users via
// the deal-save error toast. A simple in-tab promise queue avoids it
// entirely without weakening security (cross-tab coordination still works
// through localStorage events).
/**
 * 🔴 **v17.11 — والقفلُ لا يحبس أبداً** (بلاغُ ناصر على TestFlight: «سجّلتُ
 *    خروجاً ثمّ دخولاً فيعلّق ويقول الشبكة ضعيفة رغم أنها سريعة جداً»).
 *
 *    كان الطابورُ وعداً واحداً لا يُعاد ضبطُه، و`_acquireTimeout` **مُهمَلاً
 *    بالكامل** (اسمُه نفسُه يبدأ بشرطةٍ سفليّة). فأيُّ عمليةِ مصادقةٍ **تتعلّق**
 *    — لا تنجح ولا تفشل — تحبس **كلَّ** ما بعدها إلى الأبد، ومنه `signIn`
 *    التالي. فتظهر مهلةُ الدخول (١٠ ثوانٍ) وتقول «الشبكة بطيئة» — وهي بريئة.
 *
 *    القياسُ بالتنفيذ على نسخةٍ من الكود القديم: عمليةٌ معلّقةٌ ثمّ دخولٌ
 *    بعدها ⇒ **الدخولُ لم يبدأ بعد ٢٠٠٠ م.ث**. وبهذا الإصلاح يبدأ عند السقف.
 *
 * 🪤 والتسلسلُ يبقى (هو سببُ وجود القفل: منعُ «another request stole it»)،
 *    لكنه **مسقوفٌ**: ننتظر الطابورَ بقدر `acquireTimeout`، فإن لم يتحرّر
 *    مضينا **واستبدلنا الطابورَ** — فلا تبقى عمليةٌ ميّتةٌ تحبس من بعدها.
 * 🪤 و`acquireTimeout` قد تصل `0` أو `-1` (تعني «بلا انتظار» أو «إلى الأبد»
 *    عند supabase-js) — وكلاهما يُسقَّف هنا: **لا انتظارَ بلا نهاية عندنا**.
 */
const LOCK_WAIT_CAP_MS = 8000;
let authQueue: Promise<unknown> = Promise.resolve();
const inTabLock = async <T,>(_name: string, acquireTimeout: number, fn: () => Promise<T>): Promise<T> => {
    const cap = acquireTimeout > 0 ? Math.min(acquireTimeout, LOCK_WAIT_CAP_MS) : LOCK_WAIT_CAP_MS;
    // 🪤 **الحجزُ متزامنٌ، والانتظارُ مسقوف.** أوّلُ صيغةٍ كتبتُها حجزت
    //    الموضعَ **بعد** `await` — ونداءان في نفس الدورة يقرآن الطابورَ
    //    القديمَ فيعملان **معاً**، وهو عينُ ما وُجد القفلُ ليمنعه. قِيس
    //    بالتنفيذ فظهر «بدأ بعد صفر م.ث» حيث يجب أن ينتظر.
    const prev = authQueue;
    let release!: () => void;
    authQueue = new Promise<void>((r) => { release = r; });

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        await Promise.race([
            prev.then(() => undefined, () => undefined),
            new Promise<void>((res) => { timer = setTimeout(res, cap); }),
        ]);
    } finally { if (timer) clearTimeout(timer); }

    // والتحريرُ في `finally`: عمليةٌ ترمي لا تحبس من بعدها. وعمليةٌ **تتعلّق**
    // لا تحبس أيضاً — لأن من بعدها ينتظر بسقفٍ لا إلى الأبد.
    try { return await fn(); } finally { release(); }
};

// v13.58 — الجلسة تُحفظ بمفتاح ثابت ('sb-taki-auth') لا يتغيّر بتغيّر الخادم،
// فعند نقل قاعدة البيانات إلى خادم آخر تبقى الجلسة القديمة في المتصفح ويرفضها
// الخادم الجديد لأنها موقّعة بمفتاح مختلف. النتيجة: التطبيق يظنّ المستخدم داخلاً
// بينما كل طلب يفشل بصمت، فتظهر الحجوزات والطلبات والمنتجات فارغة — بلاغ ناصر.
// نتحقّق هنا من أن مُصدِر التوكن (iss) هو هذا الخادم، وإلا نمسح الجلسة فوراً
// ليُطلب تسجيل الدخول بوضوح بدل صفحات فارغة.
const AUTH_STORAGE_KEY = 'sb-taki-auth';

// v13.87 — الفحص كان يقارن مُصدِر التوكن بعنوان الخادم **نصّاً**، فأي تغيير
// في الاسم — لا في الخادم — يُسقط كل الجلسات. ولمّا صار للخادم نفسه اسمان
// (`api.takisa.net` الجديد و`…sslip.io` القديم) ظهر الخطر بوضوح:
//   • التطبيق على الاسم الجديد + توكن مُصدَره الاسم القديم ⇒ يُمسح
//   • يسجّل المستخدم دخولاً، فيُصدِر الخادم توكناً بالاسم القديم مجدداً ⇒ يُمسح
//   ⇒ **حلقة تسجيل دخول لا تنتهي** لكل المستخدمين.
// والتوكن في هذه الحالة **صحيح تماماً**: نفس الخادم ونفس مفتاح التوقيع، ولا
// يرفضه إلا فحصنا نحن. فالسؤال الصحيح ليس «هل النصّ متطابق؟» بل «هل هذا
// المُصدِر خادمٌ نثق به؟».
const TRUSTED_ISSUER_HOSTS = [
    (() => { try { return new URL(supabaseUrl).host; } catch { return ''; } })(),
    'api.takisa.net',
    // 🪤 ويبقى الاسمُ القديم **هنا وحده** (v15.32): هذه قائمةُ **قَبولِ
    //    مُصدِري توكن** لا قائمةُ سماحٍ شبكيّ — إسقاطُها يُخرج جلسةَ من
    //    بقي توكنُه من قبل ١٩ أكتوبر، ولا يمنحها شيئاً (التوكن يبقى موقَّعاً
    //    بسرّنا، ومن يملك العنوانَ القديم لا يملك السرّ). وأُسقط من سياسة
    //    الأمان والخدمة العاملة لأن هناك **منحٌ** لا قَبول.
    '141-147-142-147.sslip.io',
].filter(Boolean);

/**
 * هل في هذا المتصفّح جلسةٌ محفوظة؟ — سؤالٌ **متزامنٌ بلا شبكة**.
 *
 * 🔴 بلاغُ ناصر (٩ نوفمبر ٢٠٢٦): «أوّلَ ما أدخل الموقع يطلع أني ماني مسجّل
 *    ثلاثَ ثوانٍ، وبعدها يدخّلني فجأة». والسببُ أنّ الترويسة كانت تقرأ `user`
 *    وحده: أوّلُ رسمٍ يقع **قبل** أن تُحسم الجلسة، و`user` حينها `null` —
 *    فتُعلن الشاشةُ «غيرُ مسجّل» وهي لا تعلم بعد، ثمّ تتراجع. وإعلانُ ما لا
 *    نعرفه أسوأُ من عدم الإعلان، ويُشبه «الموقع عندي لا يفتح» في أثره النفسيّ.
 *
 * والعلاجُ ليس إخفاءَ الومضة بل **ألّا تقع**: الجلسةُ محفوظةٌ في هذا المتصفّح
 * بمفتاحٍ ثابت، فالجوابُ معروفٌ في نفس اللحظة بلا انتظارِ شبكة.
 * 🪤 والمعيارُ **رمزُ التحديث** لا رمزُ الوصول: الوصولُ عمرُه ساعة، فمستخدمٌ
 *    عائدٌ بعد يومين رمزُه منتهٍ وجلستُه **ستُستعاد** — فالحكمُ عليه بانتهاء
 *    الوصول يُعيد العيبَ بعينه لكلّ من غاب أكثر من ساعة.
 * 🪤 ويُنادى بعد `dropForeignSession()` التي تعمل عند تحميل الوحدة، فجلسةٌ من
 *    خادمٍ غير موثوقٍ تكون قد أُزيلت قبل أن يُسأل هذا السؤال.
 */
export const hasStoredSession = (): boolean => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return false;
        const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
        if (!raw) return false;
        const s = JSON.parse(raw);
        return typeof s?.refresh_token === 'string' && s.refresh_token.length > 10;
    } catch { return false; }   // تخزينٌ محجوب أو صيغةٌ غريبة ⇒ لا ندّعي جلسة
};

/**
 * رمزا الجلسة المخزَّنة (الوصولُ والتحديث) — متزامنٌ بلا قفلٍ ولا شبكة (v17.25).
 * يقرؤهما الخروجُ **قبل** أن يمسح التخزين ليُبطل الجلسةَ على الخادم: بعد المسح
 * لا تجد `signOut()` جلسةً فلا تنادي الخادمَ أصلاً، فكانت الجلسةُ تُنسى على
 * الجهاز وتبقى **حيّةً** على الخادم (رمزُ تحديثٍ مسروقٍ يبقى صالحاً بعد الخروج).
 * 🪤 ورمزُ التحديث معه لا الوصولُ وحده: رمزُ وصولٍ انتهى (جهازٌ نام ساعةً)
 *    يرفضه الإبطالُ بـ`bad_jwt` — قِيس على الإنتاج — فلا يُبطَل إلّا بعد تجديد.
 */
export interface StoredTokens {
    access: string | null;
    refresh: string | null;
    /** صاحبُ رمز الوصول (`sub`) **بلا تحقّق توقيع** — لمقارنةٍ محلّية وحدها. */
    uid?: string | null;
    /**
     * معرّفُ الجلسة (`session_id`) بلا تحقّق توقيع (v17.26). GoTrue يُبقيه عبر التجديد، فرمزٌ
     * جديدٌ بالمعرّف نفسِه هو **الجلسةُ نفسُها** — وبمعرّفٍ آخر جلسةٌ أخرى (دخولٌ جديد).
     */
    sid?: string | null;
}
export const storedTokens = (): StoredTokens | null => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return null;
        const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
        const s = raw ? JSON.parse(raw) : null;
        const access = typeof s?.access_token === 'string' && s.access_token.split('.').length === 3 ? s.access_token : null;
        const refresh = typeof s?.refresh_token === 'string' && s.refresh_token.length > 0 ? s.refresh_token : null;
        let uid: string | null = null, sid: string | null = null;
        try {
            const claims = access ? JSON.parse(atob(access.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) : null;
            uid = typeof claims?.sub === 'string' && claims.sub ? claims.sub : null;
            sid = typeof claims?.session_id === 'string' && claims.session_id ? claims.session_id : null;
        } catch { /* رمزٌ لا يُفكّ ⇒ لا هويّة، ومن يقارن يمتنع */ }
        return access || refresh ? { access, refresh, uid, sid } : null;
    } catch { return null; }   // تخزينٌ محجوب أو صيغةٌ غريبة ⇒ لا رمز
};

/**
 * رمزا جلسة المدير المحفوظان أثناء «الدخول كحسابٍ آخر» — يُقرآن ويُمحيان معاً.
 * 🔴 v17.25 — كان الخروجُ يمحو هذه النسخة **بلا إبطال**: جلسةُ المدير تبقى حيّةً
 *    على الخادم ورمزُها لا يحمله أحد (أو يحمله من سرقه). فكلُّ ماحٍ لها يُبطلها.
 * 🪤 إلّا فحصَ الإقلاع في `AppContext` (الهدفُ ≠ الحساب الحاليّ): هناك قد تكون
 *    النسخةُ **هي الجلسةَ الحاليّة** بعد عودةٍ ناجحة — فيمحوها ولا يُبطلها.
 * 🪤 v17.26 — وانتقل من `authService.ts` إلى هنا: يمحوه مسارُ «التوكن مرفوض» أدناه مع
 *    الجلسة، و`authService` يستورد هذا الملفّ — فبقاؤه هناك حلقةُ استيراد.
 */
export const takeImpersonationBackup = (): StoredTokens | null => {
    const b = lsGetJson<{ adminAccessToken?: unknown; adminRefreshToken?: unknown }>(IMP_KEY);
    lsRemove(IMP_KEY);
    const access = typeof b?.adminAccessToken === 'string' && b.adminAccessToken.split('.').length === 3
        ? b.adminAccessToken : null;
    const refresh = typeof b?.adminRefreshToken === 'string' && b.adminRefreshToken.length > 0
        ? b.adminRefreshToken : null;
    return access || refresh ? { access, refresh } : null;
};

/**
 * تجديدُ رمز الوصول **بلا حفظٍ ولا حدثٍ ولا قفل** — نداءٌ خامّ (v17.25).
 * للخروج وحده: `refreshSession()` تحفظ الجلسةَ وتبثّ `TOKEN_REFRESHED` وتطلب
 * القفل — فتُعيد جلسةً إلى جهازٍ مسح صاحبُه تخزينَه للتوّ.
 * 🪤 والكابتشا لا تحرس هذا المسار: `grant_type=refresh_token` مستثنىً في GoTrue
 *    (`isIgnoreCaptchaRoute`) — وقِيس على الإنتاج: رمزٌ زائفٌ يعود
 *    `validation_failed` بينما دخولٌ بكلمة مرورٍ بلا كابتشا يعود `captcha_failed`.
 */
export const refreshAccessTokenRaw = async (refreshToken: string): Promise<string | null> => {
    const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: supabaseAnonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!res.ok) return null;
    const body = await res.json().catch(() => null);
    return typeof body?.access_token === 'string' ? body.access_token : null;
};

const dropForeignSession = () => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
        if (!raw) return;
        const token = JSON.parse(raw)?.access_token;
        if (typeof token !== 'string' || token.split('.').length !== 3) return;
        const claims = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        const issuer = String(claims?.iss || '');
        if (!issuer) return;

        // مُصدِر غير قابل للتحليل كعنوان (مثل 'supabase') يبقى مقبولاً كما كان
        // قبل هذا التغيير — لا نوسّع الرفض إلى حالات لم تكن مرفوضة.
        let host = '';
        try { host = new URL(issuer).host; } catch { return; }

        if (!TRUSTED_ISSUER_HOSTS.includes(host)) {
            window.localStorage.removeItem(AUTH_STORAGE_KEY);
            logger.log('🔄 جلسة من خادم غير موثوق — أُزيلت، يلزم تسجيل الدخول من جديد');
        }
    } catch { /* أي فشل هنا لا يجوز أن يمنع إقلاع التطبيق */ }
};
dropForeignSession();

/**
 * 🔴 v17.28 — **جلسةٌ أُبطلت للتوّ لا تُقلع بها الصفحة.** مسارُ «التوكن مرفوض» (أدناه) يمسح الجلسةَ ويُبطلها
 *    ثمّ يُعيد التحميل، وتجديدٌ كان طائراً (في تبويبٍ آخر غالباً) قد يكتبها ثانيةً **بعد** آخر فحصٍ هناك. فوسمُ
 *    الاستعادة (`authRecoveryMark.ts`) يحمل معرّفَها، وجلسةٌ بالمعرّف نفسِه تُسقَط هنا **قبل** أن تراها المكتبة،
 *    ثمّ تُبطَل في آخر الملفّ (ما يُمسح يُبطَل — والإبطالُ الأوّلُ ربّما قطعه سقفُه).
 * 🪤 والمعيارُ المعرّفُ وحده لا عمرُ الوسم: جلسةٌ أُبطلت تبقى مُبطَلةً مهما مضى. وجلسةٌ بمعرّفٍ آخر (دخولٌ
 *    جديد) لا تُمسّ — **وتُطوى معها رسالةُ «أخرجناك»**: صاحبُها داخلٌ بتلك (دخلَ في تبويبٍ آخر بين الاستعادة
 *    والإقلاع)، فقولُها له كذب.
 */
const dropRecoveredSession = (): StoredTokens | null => {
    const sid = readRecoveryMark()?.sid;
    const t = sid ? storedTokens() : null;
    if (!t) return null;
    if (t.sid !== sid) { takeRecoveryNotice(); return null; }
    try { window.localStorage.removeItem(AUTH_STORAGE_KEY); } catch { return null; }
    logger.log('🔄 جلسةٌ أُبطلت عند الاستعادة عادت إلى التخزين — أُسقطت قبل الإقلاع');
    return t;
};
const droppedAtBoot = dropRecoveredSession();

/** أصلُ الخادم: مسارُ «التوكن مرفوض» لا يحكم إلّا على ردٍّ منه (v17.26). */
const SUPABASE_ORIGIN = (() => { try { return new URL(supabaseUrl).origin; } catch { return ''; } })();

/**
 * رمزا الجلسة المخزَّنة **إن كان رمزُ وصولها هو ما حمله هذا الطلبُ إلى PostgREST** — وإلّا `null` (v17.26).
 * 🔴 فالحكمُ على **الرمز المرفوض** لا على ما في التخزين ساعةَ الردّ، ولا على أيّ ٤٠١:
 *    • **PostgREST وحده** (`/rest/v1/`): ٤٠١ عنده تعني «رمزٌ رُفض» (`PGRST301`/`PGRST303`) لا غير.
 *      أمّا دوالُّ الحافة فتكتب أجسامَها بنفسها — `telegram-auth` تردّ ٤٠١ «expired — reopen the app»
 *      حين تقدُم بياناتُ تيليجرام، وكان النمطُ القديم (`expired`) يمسح بها جلسةً سليمة ويُبطلها
 *      (قاسته المراجعة). والتخزينُ يردّ الرمزَ المرفوضَ بـ٤٠٠ لا ٤٠١ (قِيس على الإنتاج، ١٨ ديسمبر).
 *    • **ورمزُ الطلب = رمزُ التخزين**: تجديدٌ أو دخولٌ وقع والطلبُ في الطريق يجعل المخزَّنَ أحدث
 *      من المرفوض — ومسحُه حينها يُخرج صاحبَ جلسةٍ سليمة، ويُبطل الجديدةَ ويترك المرفوضة.
 *      والزائرُ المجهولُ يحمل مفتاحَ `anon` رمزاً فلا يطابق شيئاً — فلا حلقةَ إعادة تحميلٍ له إن
 *      رُفض المفتاحُ نفسُه.
 * 🪤 وتخزينٌ محجوبٌ يرمي عند القراءة نفسِها (سفاري بحظر الكوكيز): `storedTokens` تُعيد `null`
 *    فيصل الـ٤٠١ إلى منادِيه كما هو — وكان القديمُ يقرأ التخزينَ عارياً فيحوّله استثناءً (`status 0`).
 */
const rejectedSession = (input: RequestInfo | URL, init?: RequestInit): StoredTokens | null => {
    try {
        const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
        if (url.origin !== SUPABASE_ORIGIN || !url.pathname.startsWith('/rest/v1/')) return null;
        const sent = new Headers(init?.headers ?? (typeof input === 'object' && 'headers' in input ? input.headers : undefined))
            .get('Authorization');
        const tokens = storedTokens();
        return tokens?.access && sent === `Bearer ${tokens.access}` ? tokens : null;
    } catch { return null; }
};

// شبكة أمان ثانية: لو رفض الخادم التوكن أثناء الاستخدام (منتهٍ أو غير صالح)،
// امسح الجلسة وأعد التحميل مرة واحدة فقط بدل إظهار صفحات فارغة بلا تفسير.
/**
 * 🔴 v17.26 — **وما يُمسح يُبطَل أوّلاً.** كان هذا المسارُ يمسح الجلسةَ من الجهاز
 *    ويُعيد التحميل **بلا إبطالها على الخادم** — فيبقى رمزُ تحديثها صالحاً في
 *    `auth.sessions` حتى ينتهي عمرُه: جلسةٌ يتيمةٌ لا يحملها أحد، إلّا من سرقها قبل
 *    المسح. وهو نقيضُ ما صار عليه الخروجُ العاديّ في v17.25.
 *    ⇒ تُقرأ الجلسةُ المرفوضة (`rejectedSession` أعلاه) **قبل** المسح، ويُبطَل رمزاها
 *    بـ`revokeSessions` (أسفل الملفّ)، ثمّ يُعاد التحميل.
 * 🔴 **ونسخةُ المدير تُمحى وتُبطَل معها** (`takeImpersonationBackup`): الجهازُ أثناء «الدخول
 *    كحسابٍ آخر» يحمل جلستين، ومسحُ الأولى وحدها كان يترك الثانيةَ حيّةً **ويُبقي شريطَ «رجوع
 *    للمدير»** لأوّل من يدخل بعدها على هذا الجهاز — فيستعيد جلسةَ المدير (قاسته المراجعة).
 * 🪤 والإبطالُ **يُنتظر بسقفٍ** (`REVOKE_WAIT_CAP_MS`): إعادةُ التحميل تُجهض كلَّ
 *    طلبٍ طائر، فإبطالٌ لا يُنتظر لا يقع. والسقفُ يمنع خادماً بطيئاً من حبس الصفحة.
 * 🪤 وهو **أفضلُ جهد**: ٤٠١ قد تعني جلسةً أُبطلت أصلاً، والرمزُ المرفوضُ يُرفض غالباً
 *    عند الإبطال أيضاً (قِيس على الإنتاج: توقيعٌ مزوَّر ⇒ ٤٠١ من PostgREST و٤٠٣
 *    `bad_jwt` من GoTrue) — فيُجدَّد برمز التحديث ثمّ يُبطَل. ولا يُكرَّر ولا يمنع
 *    إعادةَ التحميل.
 * 🪤 و**كلُّ فحصٍ يُعاد بعد `await`**: ردّان مرفوضان معاً كانا يجتازان فحصَ `recovering` الأوّل
 *    كلاهما قبل أن يرفعه أحدُهما (فأُعيد التحميلُ مرّتين — عيبٌ أقدمُ من هذا الإصدار)، وجلسةٌ
 *    أحدثُ قد تحلّ في التخزين أثناء قراءة الجسم.
 * 🪤 **وما يعود في أثناء الانتظار يُمسح إن كان الجلسةَ نفسَها**: تجديدٌ كان طائراً (في هذا التبويب
 *    أو غيره — التخزينُ مشترك) يكتبها ثانيةً، وقد أُبطلت الآن — فتُقلع الصفحةُ «داخلةً» ثمّ تُطرد
 *    بلا مقدّمات حين ينتهي رمزُها. والمعيارُ معرّفُ الجلسة (`sid`): جلسةٌ **أخرى** (دخولٌ في تبويبٍ
 *    آخر) لا تُمسّ.
 * 🪤 ولا تمرّ هذه الطلباتُ بالمسار نفسِه في حلقة: GoTrue يرفض الرمزَ بـ٤٠٣ لا ٤٠١،
 *    والتجديدُ (`refreshAccessTokenRaw`) يمرّ بـ`fetch` الخامّ، و`recovering` مرفوع.
 * 🪤 وإن تعذّر المسحُ (تخزينٌ يرمي) فلا إعادةَ تحميل: الجلسةُ نفسُها ستُحمَّل ثانيةً
 *    فتُرفض فيُعاد التحميل — حلقةٌ لا تنتهي. **ولا إبطال**: الجلسةُ باقيةٌ في الجهاز فليست
 *    يتيمة — ما يُمسح يُبطَل، وما لا يُمسح لا يُبطَل.
 * 🔴 v17.28 — **وإعادةُ التحميل لا تتكرّر: وسمٌ يعبرها** (`authRecoveryMark.ts`). كان المسارُ يُعيد التحميلَ مع كلّ
 *    رفض، وتيليجرام يُدخل صاحبَه تلقائياً مع كلّ إقلاع — فإن رفض PostgREST رموزاً أصدرها GoTrue للتوّ (سرّان
 *    مختلفان لحظةَ تدوير المفتاح) دارت الصفحةُ بلا نهاية. فالآن:
 *    • يُكتب الوسمُ (`{at, sid}`) **قبل** إعادة التحميل، والإقلاعُ التالي يتخطّى دخولَ تيليجرام التلقائيّ.
 *    • واستعادةٌ ثانيةٌ داخل النافذة — أو وسمٌ تعذّرت كتابتُه — **لا تُعيد التحميل**: تُبطل وتخرج في الصفحة
 *      نفسِها وتقول السبب (`signOutInPlace`). كاسرُ حلقةٍ لا يحتاج أن نعرف كلَّ مصدرٍ للدخول التلقائيّ.
 *    • وتجديدٌ طائرٌ يكتب الجلسةَ **بعد** آخر فحصٍ هنا (بعد طلب التحميل) تُسقطه الصفحةُ التالية قبل أن تراه
 *      المكتبة: معرّفُها في الوسم (`dropRecoveredSession`).
 * والسلوكُ مقيسٌ بالتنفيذ: `test-auth-listener.js` (حالاتُ `recover-*` و`boot-*` و`loop-*`).
 */
let recovering = false;

/**
 * الخروجُ في الصفحة نفسِها حين لا يجوز التحميل (v17.28): الجلسةُ مُسحت قبل النداء، فيُبطَل ما مُسح، وتُبلَّغ
 * المكتبةُ (`SIGNED_OUT` ⇒ تُمسح حالةُ الحساب، وفي كلّ تبويب)، ثمّ يُقال للمستخدم السبب (`AUTH_RECOVERY_EVENT`).
 * 🪤 و`signOut` لا تُنادى إن حلّت في التخزين جلسةٌ **أخرى** (دخولٌ في تبويبٍ آخر): `_signOut` يُبطل ويمسح **ما
 *    يجده** لا ما رُفض. **والسؤالُ بعد قفل المصادقة لا لحظةَ المسح** (`getSession` تنتظره): تجديدُ هذا التبويب
 *    الطائرُ يُمسك القفلَ ثمّ يحفظ، و`_signOut` يقرأ التخزينَ بعده — فسؤالٌ لحظةَ المسح (والتخزينُ فارغٌ حتماً)
 *    كان يُبطل دخولاً وقع في تبويبٍ آخر أثناء الانتظار (قِيس: `recover-in-window-other-login`). ولا تُقال الرسالةُ
 *    حينها **وتُطوى من الوسم** — صاحبُها داخلٌ بتلك، وإلّا قالتها إعادةُ تحميلٍ يدويّةٌ بعدها. أمّا الجلسةُ نفسُها
 *    (تجديدٌ طائرٌ أعادها) فتُبطلها وتمسحها — وهو المراد.
 * 🪤 و`recovering` يبقى مرفوعاً حتى ينتهي الخروج — ردودُ ٤٠١ الطائرةُ للجلسة نفسِها لا تُكرّر الاستعادة — ثمّ
 *    يُنزَل: دخولٌ جديدٌ يُرفض بعدها يجد استعادةً، لا ٤٠١ صامتةً وشاشةً «داخلةً» بلا جلسة.
 */
const signOutInPlace = async (tokens: StoredTokens, adminBackup: StoredTokens | null): Promise<void> => {
    let out = false;
    try {
        void revokeSessions([tokens, adminBackup]);
        try { await supabase.auth.getSession(); } catch { /* لا يرمي أصلاً — والسؤالُ بعده على كلّ حال */ }
        const cur = storedTokens();
        out = !cur || cur.sid === tokens.sid;
        if (out) await supabase.auth.signOut({ scope: 'local' });
    } catch { /* أفضلُ جهد — والتخزينُ ممسوحٌ قبلها */ }
    finally {
        recovering = false;
        if (out) {
            try { window.dispatchEvent(new CustomEvent(AUTH_RECOVERY_EVENT)); } catch { /* بيئةٌ بلا أحداث */ }
        } else takeRecoveryNotice();
    }
};

const fetchWithAuthRecovery: typeof fetch = async (input, init) => {
    const res = await fetch(input, init);
    if (res.status !== 401 || recovering || !rejectedSession(input, init)) return res;
    let rejected = false;
    try { rejected = /JWS|JWT/i.test(await res.clone().text()); }   // `PGRST301`/`PGRST303`: كلُّها تُسمّي الرمز
    catch { /* جسمٌ لا يُقرأ ⇒ لا حكم */ }
    const tokens = rejected && !recovering ? rejectedSession(input, init) : null;   // بعد `await`: يُعاد السؤال
    if (!tokens) return res;
    recovering = true;
    try { window.localStorage.removeItem(AUTH_STORAGE_KEY); }
    catch { return res; }                              // تخزينٌ محجوب — السببُ أعلاه
    const adminBackup = takeImpersonationBackup();
    // v17.28 — «حديثةٌ؟» تُسأل **قبل** كتابة الوسم الجديد، وإلّا كانت كلُّ استعادةٍ حديثة.
    const again = recentRecovery() !== null;
    const marked = writeRecoveryMark({ at: Date.now(), sid: tokens.sid ?? null, notice: true });
    if (again || !marked) {
        logger.log('🔄 التوكن مرفوض بُعيد استعادة (أو لا وسمَ يعبر التحميل) — خروجٌ في الصفحة نفسِها بلا إعادة تحميل');
        void signOutInPlace(tokens, adminBackup);
        return res;
    }
    logger.log('🔄 التوكن مرفوض من الخادم — إبطالُ الجلسة ثمّ إعادة تحميل لتسجيل الدخول');
    try { await revokeSessions([tokens, adminBackup]); }
    catch { /* لا يرمي أصلاً — والتحميلُ يقع على كلّ حال */ }
    finally {
        if (tokens.sid && storedTokens()?.sid === tokens.sid) {
            try { window.localStorage.removeItem(AUTH_STORAGE_KEY); } catch { /* أفضلُ جهد */ }
        }
        window.location.reload();
    }
    return res;
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: AUTH_STORAGE_KEY,
        lock: inTabLock as any
    },
    global: { fetch: fetchWithAuthRecovery },
    realtime: {
        params: { eventsPerSecond: 10 }
    }
});

/**
 * يُبطل جلسةَ **هذا الجهاز** على الخادم (`scope=local`) — بلا قفلٍ ولا انتظار (v17.25).
 * ① بالرمز المخزَّن. ② فإن رفضه الخادمُ لأنه انتهى (`bad_jwt`) جُدِّد تجديداً
 *    خامّاً لا يحفظ شيئاً ثمّ أُبطلت الجلسةُ برمزها الجديد: التجديدُ يُبقي
 *    معرّفَ الجلسة نفسَه، وإبطالُها يُسقط كلَّ رموز تحديثها.
 * 🪤 وبلا ②: جهازٌ نام حتى انتهى رمزُه ثمّ خرج صاحبُه — يُرفض الإبطالُ
 *    (قِيس على الإنتاج: `bad_jwt` · 403) فتبقى الجلسةُ حيّةً على الخادم.
 * 🔴 ويُجدَّد عند **أيّ** خطأٍ إلّا «الجلسةُ غيرُ موجودة» (أُبطلت أصلاً) — لا عند
 *    `bad_jwt` وحده. فالمكتبةُ لا تقرأ رمزَ الخطأ الجديد (`{"code":"bad_jwt"}`)
 *    إلّا من ترويسة `X-Supabase-Api-Version` في الردّ، والمتصفّحُ لا يُريها إلّا
 *    إن سمح بها `access-control-expose-headers`. قِيس على الإنتاج أنها مسموحةٌ
 *    اليوم؛ وأيُّ تعديلٍ لإعداد CORS غداً كان سيجعل الرمزَ `undefined` فيتوقّف
 *    إبطالُ الجلسات المنتهية **بلا أيّ صوت**. وكلفةُ التوسعة طلبُ تجديدٍ زائدٌ
 *    عند خطأ شبكةٍ يُفشل التجديدَ أيضاً.
 * 🪤 ونداءُ الإدارة لا يمرّ بقفل المصادقة (`GoTrueAdminApi`)، والتجديدُ خامّ.
 * 🪤 v17.26 — وانتقل من `authService.ts` إلى هنا: يناديه مسارُ «التوكن مرفوض»
 *    أعلاه، و`authService` يستورد هذا الملفّ — فبقاؤه هناك حلقةُ استيراد.
 */
const revokeDeviceSession = async ({ access, refresh }: StoredTokens): Promise<void> => {
    if (access) {
        const { error } = await supabase.auth.admin.signOut(access, 'local');
        if (!error || isAuthSessionMissingError(error)) return;
    }
    const fresh = refresh ? await refreshAccessTokenRaw(refresh) : null;
    if (fresh) await supabase.auth.admin.signOut(fresh, 'local');
};

/**
 * سقفُ انتظار الإبطال حين يليه انتقالُ صفحة: الانتقالُ يُجهض كلَّ طلبٍ طائر.
 * 🪤 **وله أرضيّة** (`check-relogin-order.js` يرفض ما دون ٢٠٠٠): أطولُ سلسلةٍ ثلاثةُ أشواطٍ
 *    متتالية إلى جدة — إبطالٌ يُرفض (`bad_jwt`) ثمّ تجديدٌ خامّ ثمّ إبطال — وأوّلُ بايتٍ من
 *    جدة ١٣٥ م.ث مقيسة، فالسلسلةُ ~٤٠٠ م.ث على شبكةٍ جيّدة وأضعافُها على جوّالٍ ضعيف. سقفٌ
 *    أقصرُ منها يقطع الإبطالَ قبل أن يبلغ الخادم — والاختباراتُ خضراء (أمسكته المراجعة: ١٠٠ م.ث
 *    مرّت كلُّها حين كانت أشواطُ الخادم الوهميّ ١٥ م.ث؛ صارت ١٣٥ في حالات `recover-*`).
 */
export const REVOKE_WAIT_CAP_MS = 3000;

/**
 * يُبطل جلساتٍ يتخلّى عنها هذا الجهاز — كلٌّ مستقلّة، ولا يرمي أبداً (v17.25).
 * والوعدُ المُرجَع مسقوفٌ: يُنتظر قبل انتقال صفحةٍ ولا يُعلّقه خادمٌ بطيء.
 * ومنادوه: الخروجُ (`authService.logout`) · إسقاطُ نسخة المدير · العودةُ من
 * التنكّر (`stopImpersonating`) · ومسارُ «التوكن مرفوض» أعلاه (v17.26).
 */
export const revokeSessions = (
    list: Array<StoredTokens | null>, capMs = REVOKE_WAIT_CAP_MS,
): Promise<void> => {
    const all = Promise.all(list.filter((t): t is StoredTokens => !!t)
        .map((t) => revokeDeviceSession(t).catch(() => undefined)));
    let timer: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([
        all.then(() => undefined),
        new Promise<void>((res) => { timer = setTimeout(res, capMs); }),
    ]).finally(() => { if (timer) clearTimeout(timer); });
};

// v17.28 — الجلسةُ التي أسقطها الإقلاعُ (`dropRecoveredSession`) تُبطَل الآن وقد وُجد العميل. لا يُنتظر: لا انتقال.
if (droppedAtBoot) void revokeSessions([droppedAtBoot]);

logger.log('🔗 Database Layer Initialized: Connected to Supabase');
