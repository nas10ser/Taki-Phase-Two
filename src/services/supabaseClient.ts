import { createClient } from '@supabase/supabase-js';
import { logger } from '../utils/logger';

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
}
export const storedTokens = (): StoredTokens | null => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return null;
        const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
        const s = raw ? JSON.parse(raw) : null;
        const access = typeof s?.access_token === 'string' && s.access_token.split('.').length === 3 ? s.access_token : null;
        const refresh = typeof s?.refresh_token === 'string' && s.refresh_token.length > 0 ? s.refresh_token : null;
        let uid: string | null = null;
        try {
            const sub = access ? JSON.parse(atob(access.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub : null;
            uid = typeof sub === 'string' && sub ? sub : null;
        } catch { /* رمزٌ لا يُفكّ ⇒ لا هويّة، ومن يقارن يمتنع */ }
        return access || refresh ? { access, refresh, uid } : null;
    } catch { return null; }   // تخزينٌ محجوب أو صيغةٌ غريبة ⇒ لا رمز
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

// شبكة أمان ثانية: لو رفض الخادم التوكن أثناء الاستخدام (منتهٍ أو غير صالح)،
// امسح الجلسة وأعد التحميل مرة واحدة فقط بدل إظهار صفحات فارغة بلا تفسير.
let recovering = false;
const fetchWithAuthRecovery: typeof fetch = async (input, init) => {
    const res = await fetch(input, init);
    if (res.status === 401 && !recovering && typeof window !== 'undefined'
        && window.localStorage?.getItem(AUTH_STORAGE_KEY)) {
        try {
            const body = await res.clone().text();
            if (/JWS|JWT|invalid.*token|expired/i.test(body)) {
                recovering = true;
                window.localStorage.removeItem(AUTH_STORAGE_KEY);
                logger.log('🔄 التوكن مرفوض من الخادم — إعادة تحميل لتسجيل الدخول');
                window.location.reload();
            }
        } catch { /* تجاهل */ }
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

logger.log('🔗 Database Layer Initialized: Connected to Supabase');
