/**
 * v17.32 — نصوصُ تعديل بيانات الحساب وقراراتُها الصافية (الاسم · الجوّال · البريد · كلمة السرّ).
 * ═══════════════════════════════════════════════════════════════════════════
 * خرجت من `AccountSettingsCard.tsx` لتُختبر بالتنفيذ لا بالقراءة (`scripts/test-account-edit.js`).
 *
 * 🔴 تغييرُ البريد يحتاج رابطين لا رابطاً واحداً. قِيس على GoTrue حقيقيّ (`MAILER_SECURE_EMAIL_CHANGE_ENABLED`
 *    افتراضُه `true` ولا يُغيَّر في `docker-compose.taki.yml`): رسالتان — إلى البريد الحاليّ وإلى الجديد — ولا
 *    يتغيّر البريدُ إلّا بعد فتح الرابطين كليهما، بأيّ ترتيب. وأوّلُ رابطٍ يُفتح يعود إلى الموقع بـ
 *    `#message=Confirmation link accepted…`، والثاني بـ`#access_token=…&type=email_change`. وكانت الشاشةُ
 *    تذكر رابطاً واحداً، فيفتحه صاحبُ الحساب ويظنّ التغييرَ تمّ وهو معلّق.
 *    🪤 فإن أُطفئ ذلك الإعدادُ يوماً تغيّر هذا النصُّ معه (القوانينُ تتبع الكود).
 */
import { arCount, SECONDS } from './arPlural';
import { priceClaimMessage } from './priceClaim';

type Pair = readonly [ar: string, en: string];
const pick = (p: Pair, en: boolean): string => p[en ? 1 : 0];

/**
 * حسابٌ أنشأه دخولُ تيليجرام: بريدُه في GoTrue مصطنعٌ وكلمةُ سرّه عشوائيّةٌ لم يعرفها صاحبُه قطّ
 * (`supabase/functions/telegram-auth`). فلا يجتاز إعادةَ المصادقة بكلمة السرّ أبداً — ويُقال له ذلك
 * بدل أن يُطلب منه ما لا يملكه، ولا يُعرض العنوانُ المصطنع كأنه بريدُه.
 *
 * 🔴 v17.33 — النطاقُ صار `telegram.taki.invalid`: `.invalid` محجوزٌ (RFC 2606) فلا يستقبل بريداً
 *    أبداً. والقديمُ `telegram.taki.app` يُعرف هنا أيضاً: نطاقُ `taki.app` ليس لنا، وحسابٌ لم تبلغه
 *    الهجرةُ بعدُ (أو جلسةٌ تحمل رمزاً أقدم منها) ما زال يحمله.
 */
export const isSyntheticAuthEmail = (email: string | null | undefined): boolean =>
    /^tg\d+@telegram\.taki\.(?:invalid|app)$/i.test(String(email || '').trim());

/**
 * 🪤 اسمُ الزرّ كما يُرسم: «أرسل شكوى للإدارة» / «Send a complaint» في تذييل الصفحة (`SiteFooter.tsx`،
 *    للحساب المسجَّل وحده). والاسمُ القديم «📣 الشكاوى / تواصل الإدارة» لم يعد يُرسم منذ v16.74 —
 *    و`scripts/test-account-edit.js` يقرأ الاسمَ من التذييل نفسِه لا من ذاكرته.
 */
export const SYNTHETIC_ACCOUNT_TEXT: Pair = [
    'حسابك أُنشئ بالدخول عبر تيليجرام بلا كلمة سرّ، فلا نستطيع التحقّق منك بكلمة سرٍّ هنا — ولذلك لا يُغيَّر من هذه الشاشة الجوّالُ ولا البريدُ ولا كلمةُ السرّ. لتغييرها تواصل مع إدارة تاكي من زرّ «أرسل شكوى للإدارة» في أسفل الصفحة.',
    'Your account was created by signing in with Telegram and has no password, so we cannot verify you with one here — that is why phone, email and password cannot be changed from this screen. To change them, contact TAKI with the «Send a complaint» button at the bottom of the page.',
];

/** الرسالةُ بعد طلب تغيير البريد: رابطان، والتغييرُ بعد فتحهما كليهما. */
export const emailChangeSentText = (current: string, next: string, en: boolean): string => en
    ? `📧 We sent two confirmation links: one to your current address ${current} and one to the new address ${next}.\n\nYour TAKI email changes only after you open both links (in any order) — until then, sign in with your current address.\n\nNo longer have access to your current address? Contact TAKI with the «Send a complaint» button at the bottom of the page.`
    : `📧 أرسلنا رابطَي تأكيد: واحداً إلى بريدك الحاليّ ${current} وآخرَ إلى البريد الجديد ${next}.\n\nلا يتغيّر بريدك في تاكي إلّا بعد فتح الرابطين كليهما (بأيّ ترتيب) — وحتى ذلك الحين ادخل ببريدك الحاليّ.\n\nلم تعد تصل إلى بريدك الحاليّ؟ تواصل مع إدارة تاكي من زرّ «أرسل شكوى للإدارة» في أسفل الصفحة.`;

/** الملاحظةُ الثابتة تحت حقل البريد — قبل الإرسال. */
export const EMAIL_CHANGE_NOTE: Pair = [
    '⚠️ يصلك رابطان: إلى بريدك الحاليّ وإلى الجديد. لا يتغيّر بريدك في تاكي إلّا بعد فتح الرابطين كليهما — وحتى ذلك الحين ادخل ببريدك الحاليّ.',
    '⚠️ Two links are sent: to your current address and to the new one. Your TAKI email changes only after you open both — until then, sign in with your current address.',
];

/** طلبُ تغييرٍ معلّقٌ يُرى عند فتح القسم (`new_email` من GoTrue). */
export const emailPendingText = (next: string, en: boolean): string => en
    ? `⏳ A change to ${next} is waiting for confirmation: open the two links sent to your current and new addresses. Sending again replaces it.`
    : `⏳ تغييرُ بريدك إلى ${next} ينتظر التأكيد: افتح الرابطين المرسلين إلى بريدك الحاليّ والجديد. وإرسالُ طلبٍ جديدٍ يحلّ محلّه.`;

/** رموزُ `merchant_request_store_name` كلُّها — وكان `BAD_WORDS` وغيرُه يسقطان إلى «تعذّر إرسال الطلب». */
const RENAME: Record<string, Pair> = {
    NAME_TAKEN: ['هذا الاسم مستعمَلٌ لمتجرٍ آخر — اختر اسماً غيره.', 'That name is already used by another store — choose a different one.'],
    ALREADY_PENDING: ['لديك طلبُ تغيير اسمٍ قيد المراجعة — انتظر قرار الإدارة فيه.', 'You already have a rename request under review — wait for the decision on it.'],
    BAD_NAME: ['اسم المتجر يجب أن يكون بين حرفين و٦٠ حرفاً.', 'The store name must be 2–60 characters.'],
    BAD_WORDS: ['اسم المتجر يحوي كلمةً غيرَ مسموحة — اختر اسماً غيره.', 'The store name contains a word that is not allowed — choose a different one.'],
    SAME_NAME: ['هذا اسمُ متجرك الحاليّ.', 'That is already your store name.'],
    NOT_A_MERCHANT: ['تغييرُ اسم المتجر لحسابات التجّار وحدها.', 'Only merchant accounts can rename a store.'],
    AUTH_REQUIRED: ['انتهت جلستك — سجّل الدخول ثمّ أعد المحاولة.', 'Your session ended — sign in and try again.'],
};
const RENAME_UNKNOWN: Pair = ['تعذّر إرسال طلب تغيير الاسم. أعد المحاولة.', 'Could not send the rename request. Please try again.'];
export const renameRequestText = (code: string | null | undefined, en: boolean): string =>
    pick(RENAME[String(code || '')] || RENAME_UNKNOWN, en);

/**
 * تحقّقُ «لست روبوتاً» لم يكتمل أو انتهى (`captcha_failed`). 🪤 والودجتُ عندنا غيرُ مرئيّ (CLAUDE.md: صندوقُه
 * فارغٌ في الحالة السليمة) — فالنصُّ القديم «انتظر علامة الصح» كان يأمر بانتظار ما لا يُرسم. والنصُّ هنا صادقٌ
 * في كلّ أنماط الودجت، ومصدرٌ واحدٌ لشاشة الحساب وشاشة الدخول (`Register.tsx`).
 */
export const CAPTCHA_UNFINISHED_TEXT: Pair = [
    '🤖 لم يكتمل التحقّق من أنك لست روبوتاً. انتظر لحظةً ثمّ أعد المحاولة.',
    '🤖 The human check did not finish. Wait a moment, then try again.',
];

/**
 * v17.47 — رفضُ القاعدة `PHONE_NOT_VERIFIED` (`P0043`): جوّالُ تاجرٍ وصلها بلا إثباتٍ يصلح. يقع حين تكون الصفحةُ أقدمَ
 * من تشغيل التحقّق فلا يظهر زرُّه، وحين يقدُم إثباتٌ أو يُستعمل. مصدرٌ واحدٌ لكاتب الملفّ الشخصيّ (`profileWrite.ts`)
 * وللتسجيل (`accountErrorText`). واسمُ الزرّ كما ترسمه `MerchantPhoneStep.tsx`.
 */
export const PHONE_NOT_VERIFIED_TEXT: Pair = [
    'لم يُحفظ رقم الجوال لأنه لم يُتحقّق منه. اضغط «إرسال رمز التحقق» بجانب الرقم ثمّ أعد المحاولة، وإن لم يظهر لك الزرّ فحدّث الصفحة.',
    'The mobile number was not saved because it is not verified. Tap “Send verification code” next to the number, then try again. If you do not see that button, refresh the page.',
];

/** أسبابُ فشل الدخول بالبريد (رموزُ GoTrue في `/token?grant_type=password`) — بلغتين، بلا نصّ الخادم الخامّ. */
const LOGIN_FAIL: Record<'creds' | 'unconfirmed' | 'banned' | 'busy' | 'down' | 'offline' | 'other', Pair> = {
    creds: ['كلمة المرور أو البريد/الجوال غير صحيح، يرجى المحاولة مرة أخرى.', 'Wrong password or email/phone — please try again.'],
    // رسالةُ التأكيد فيها زرٌّ بهذا الاسم ورمزٌ من ستّ خانات (`supabase/email-templates/confirmation.html`).
    unconfirmed: ['لم يُؤكَّد بريدك بعد — افتح رسالة التأكيد التي أرسلناها إلى بريدك واضغط «تأكيد البريد»، ثمّ ادخل.',
        'Your email is not confirmed yet — open the confirmation email we sent you and tap «Confirm email», then sign in.'],
    // إيقافُ الإدارة يكتب `auth.users.banned_until` (`JEDDAH_v14_32_real_suspension.sql`)، وGoTrue يقوله قبل فحص الكلمة.
    banned: ['هذا الحساب موقوف، فلا يمكن الدخول به.', 'This account is suspended, so it cannot sign in.'],
    busy: ['محاولات كثيرة — أعد المحاولة بعد قليل.', 'Too many attempts — try again shortly.'],
    down: ['خدمةُ الدخول لا تستجيب الآن. أعد المحاولة بعد قليل.', 'The sign-in service is not responding right now. Try again shortly.'],
    offline: ['لا اتصال بتاكي. تحقّق من اتصالك وأعد المحاولة.', 'No connection to TAKI. Check your connection and try again.'],
    other: ['تعذّر تسجيل الدخول الآن — أعد المحاولة بعد قليل.', 'Could not sign in right now — please try again shortly.'],
};

/**
 * رسالةُ فشل الدخول بلغتين (`Register.tsx`). رسائلُ الدخول بالجوّال نصّان كتبناهما (`message` + `messageEn` من
 * `fail(ar, en)` في `authService.ts`) فتُعرضان كما هما. 🔴 v17.32 (RUL-1) — ورسائلُ GoTrue (الدخولُ بالبريد)
 * إنجليزيّةٌ خامّة كانت تصل العربيَّ كما هي: «Email not confirmed» · «Request rate limit reached» · «{}» حين لا
 * يستجيب الخادم (`AuthRetryableFetchError`) · «Load failed». تُقرأ الآن برمزها (`code`) ثمّ بنصّها، وما لا
 * يُعرف «تعذّر تسجيل الدخول الآن» — فلا يصل نصُّ الخادم لأحد.
 */
export const loginErrorText = (error: unknown): Pair => {
    const wrap = (p: Pair): Pair => [`⚠️ خطأ في الدخول: ${p[0]}`, `⚠️ Login Error: ${p[1]}`];
    const e = (typeof error === 'string' ? { message: error } : error && typeof error === 'object' ? error : {}) as {
        message?: unknown; messageEn?: unknown; code?: unknown; status?: unknown; name?: unknown;
    };
    const ar = String(e.message || '');
    const en = String(e.messageEn || '');
    if (ar && en) return wrap([ar, en]);
    const code = String(e.code || '');
    const raw = ar.toLowerCase();
    const status = Number(e.status) || 0;
    if (code === 'captcha_failed' || raw.includes('captcha')) return CAPTCHA_UNFINISHED_TEXT;
    if (code === 'invalid_credentials' || raw.includes('invalid login credentials')) return wrap(LOGIN_FAIL.creds);
    if (code === 'email_not_confirmed' || raw.includes('email not confirmed')) return wrap(LOGIN_FAIL.unconfirmed);
    if (code === 'user_banned' || raw.includes('user is banned')) return wrap(LOGIN_FAIL.banned);
    if (status === 429 || /rate limit|too many/.test(raw)) return wrap(LOGIN_FAIL.busy);
    if (status >= 500) return wrap(LOGIN_FAIL.down);
    if (e.name === 'AuthRetryableFetchError' || /failed to fetch|networkerror|load failed|network request failed/.test(raw)) {
        return wrap(LOGIN_FAIL.offline);
    }
    return wrap(LOGIN_FAIL.other);
};

/** اسمُ حقل النبذة في رسائل الادّعاء السعريّ: في الفحص قبل الإرسال وفي رفض القاعدة (`storeCardFailText`). */
export const STORE_BIO_LABEL: Pair = ['نبذة المتجر', 'the store bio'];

/**
 * 🔴 v17.32 (SCR-3) — رقمُ تواصلٍ لا يُطلب (`contactEdit(…).valid` في `profileWrite.ts`): «حسابي» ومحرّرُ صفحة المتجر.
 *    كان المحرّرُ يحفظ أيَّ نصّ، فرقمان متلاصقان صارا «رقمَ التواصل» بلا اتصالٍ ولا واتساب.
 */
export const CONTACT_INVALID_TEXT: Pair = [
    'رقمُ التواصل غيرُ صحيح — اكتب رقماً واحداً كاملاً: جوّالاً 05XXXXXXXX أو ثابتاً 011XXXXXXX أو الموحّدَ 920XXXXXX أو المجّانيَّ 800XXXXXXX. والرقمُ الدوليُّ يبدأ بـ+ ثمّ رمزِ الدولة.',
    'The contact number is not valid — enter one complete number: a mobile 05XXXXXXXX, a landline 011XXXXXXX, a unified 920XXXXXX or a toll-free 800XXXXXXX. An international number starts with + and the country code.',
];

/**
 * محوُ رقم التواصل يُسأل عنه أوّلاً — في «حسابي» ومحرّر صفحة المتجر بنصٍّ واحد. صفحةُ المتجر تعرض رقمَ التواصل وحده؛
 * أمّا البوتان فيرتدّان حين يخلو إلى رقمٍ آخر للمتجر (`bot_store_contact` · `bot_booking_contact`: عمودٌ قديم ثمّ
 * جوّالُ الدخول) — فلا يُقال للتاجر «حُذف» عمّا يبقى ظاهراً في البوتين. 🔴 v17.32 (SCR-2) — وكان المحرّرُ يمحوه بلا سؤال.
 */
export const CONTACT_ERASE_CONFIRM: Pair = [
    'سيُحذف رقم التواصل من صفحة متجرك.\n\nتنبيه: بوتا تيليجرام وواتساب يعرضان للزبون رقماً لمتجرك حين يخلو رقم التواصل، وقد يكون جوّالَ حسابك.\n\nهل تريد المتابعة؟',
    'This removes the contact number from your store page.\n\nNote: the Telegram and WhatsApp bots show customers a number for your store when the contact number is empty, and it may be your account’s mobile number.\n\nContinue?',
];

/**
 * فشلُ حفظ النبذة والعنوان (`merchant_set_store_card`) في صفحة المتجر، و`null` إن نجح. `error`: ما أعاده النداءُ
 * أو رماه. 🔴 v17.32 — نبذةٌ فيها ادّعاءٌ سعريّ يرفضها مشغّلُ القاعدة بتلميح `PRICE_CLAIM_NOT_ALLOWED`، وكان رفضُه
 * يُقال «تحقّق من اتصالك» فيُعاد الحفظُ بلا نهاية.
 */
export const storeCardFailText = (error: unknown, en: boolean): string | null => {
    if (!error) return null;
    if ((error as { hint?: unknown }).hint === 'PRICE_CLAIM_NOT_ALLOWED') return priceClaimMessage(pick(STORE_BIO_LABEL, en), !en);
    // v17.32 — للنداء سقفٌ الآن (`PROFILE_WRITE_TIMEOUT_MS`): قد يكون وصل، فلا يُقال «تحقّق من اتصالك» — والإعادةُ آمنة.
    if ((error as { name?: unknown }).name === 'TimeoutError') {
        return en ? 'The server took too long, so saving the blurb and address was not confirmed — please try again.'
            : 'تأخّر الخادم فلم نتأكّد من حفظ النبذة والعنوان — أعد المحاولة.';
    }
    return en ? 'Could not save the blurb and address — check your connection and try again.'
        : 'تعذّر حفظ النبذة والعنوان — تحقّق من اتصالك وأعد المحاولة.';
};

/**
 * 🔴 «كلمةُ السرّ الحاليّة غيرُ صحيحة» لِما رفضه الخادمُ لأجلها وحده: `invalid_credentials` (قِيس على GoTrue:
 *    400 «Invalid login credentials»). وكان كلُّ فشلٍ في إعادة المصادقة يُعرض كذلك **ويُحسب محاولةً خاطئة** —
 *    تحقّقُ «لست روبوتاً» لم يكتمل (`captcha_failed`، والدخولُ محروسٌ به في الإنتاج) · انقطاعُ الشبكة · ضغطُ
 *    الطلبات — فيُهدَّأ صاحبُ الحساب ويُقال له إن كلمتَه خاطئة وهي صحيحة.
 */
export const isWrongPassword = (e: any): boolean => {
    const code = String(e?.code || '');
    if (code) return code === 'invalid_credentials';
    return /invalid login credentials/i.test(String(e?.message || ''));
};

/**
 * v17.32 — رسالةٌ كتبتها الشاشةُ بلغة واجهتها (مهلةُ التهدئة · «كلمة السر الحالية غير صحيحة» …): تُعرض كما هي.
 * 🪤 كانت تُرمى `Error` عاديّاً فتمرّ بأنماط `accountErrorText`، و«Too many failed attempts — wait 42s…» تطابق
 *    `/too many/i` فتُستبدل بـ«Too many attempts — try again shortly.» — فلا يرى الإنجليزيُّ كم بقي (قِيس بالتنفيذ).
 */
export class LocalizedError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'LocalizedError';
    }
}

/**
 * رسالةُ رفضٍ مفهومةٌ بلغة الواجهة بدل نصّ الخادم الخامّ. 🪤 وتُقرأ رموزُ GoTrue (`code`) قبل نصّه:
 * «For security purposes, you can only request this after 59 seconds.» لا تحوي «rate limit»
 * فكانت تمرّ إنجليزيّةً خامّةً للعربيّ (قِيس: 429 `over_email_send_rate_limit`).
 * v17.36 — و`unknown` ما يُقال لِما لا يُعرف: بدونه يصل نصُّ الخادم الخامّ كما هو.
 */
export const accountErrorText = (e: any, en: boolean, unknown?: Pair): string => {
    // كاتبُ الملفّ الشخصيّ (`profileWrite.ts`) يرمي رسالتَه مترجمةً أصلاً — تُعرض كما هي ولا تمرّ بالأنماط.
    if (e?.name === 'ProfileWriteError' && e?.message) return String(e.message);
    if (e?.name === 'LocalizedError' && e?.message) return String(e.message);
    const raw = String(e?.message || e?.error_description || e || '');
    const code = String(e?.code || '');
    if (/PHONE_NOT_VERIFIED|\bP0043\b/.test(`${raw} ${code} ${e?.hint || ''}`)) return pick(PHONE_NOT_VERIFIED_TEXT, en);
    // 🪤 auth-js يرمي `AuthRetryableFetchError` لـ502/503/504 برسالة `JSON.stringify(response)` = «{}» (قِيس
    //    بتمرير ردٍّ حقيقيٍّ في `handleError`) — فكان المستخدمُ يرى «فشل الحفظ: {}» حين يُعاد تشغيلُ الخادم.
    if (e?.name === 'AuthRetryableFetchError' && Number(e?.status) >= 500) {
        return en ? 'TAKI is not responding right now, so nothing was changed. Try again in a moment.'
            : 'تاكي لا تستجيب الآن، فلم يتغيّر شيء. أعد المحاولة بعد قليل.';
    }
    if (code === 'over_email_send_rate_limit' || /only request this after/i.test(raw)) {
        const n = Number((raw.match(/after (\d+) seconds?/i) || [])[1]);
        if (Number.isInteger(n) && n > 0) {
            return en ? `For your security, wait ${n}s before sending again.`
                : `لأمان حسابك لا يُرسَل طلبٌ جديد قبل مرور ${arCount(n, SECONDS, true)} — انتظر ثمّ أعد المحاولة.`;
        }
        return en ? 'For your security, wait a little before sending again.' : 'لأمان حسابك انتظر قليلاً قبل إرسال طلبٍ جديد.';
    }
    if (/users_phone_key|duplicate key|unique constraint/i.test(raw)) {
        return en ? 'This phone number belongs to another account.' : 'رقم الجوال مسجَّل لحساب آخر.';
    }
    if (code === 'email_exists' || /already registered|already been registered|email_exists/i.test(raw)) {
        return en ? 'This email belongs to another account.' : 'هذا البريد مسجَّل لحساب آخر.';
    }
    if (/rate limit|too many/i.test(raw)) {
        return en ? 'Too many attempts — try again shortly.' : 'محاولات كثيرة — أعد المحاولة بعد قليل.';
    }
    // v14.01 — الخادم يرفض بـweak_password لسببين لا يفرّق بينهما رمزُه: (أ) الشروط الخمسة، (ب) ورودُها
    // في تسريباتٍ معروفة. والعلاجُ مختلف: الأولى تُصلَح بالتعديل، والثانية تحتاج كلمةً أخرى تماماً.
    if (/known to be weak|pwned|breach|easy to guess/i.test(raw)) {
        return en ? '🔓 This password appeared in known data breaches. Choose a different one.'
            : '🔓 كلمة السر هذه ظهرت في تسريبات معروفة على الإنترنت. اختر واحدة أخرى.';
    }
    if (/at least one character of each|should be at least/i.test(raw)) {
        return en ? 'The password misses one of the five requirements — see the checklist below the field.'
            : 'كلمة السر لا تستوفي الشروط الخمسة — راجع القائمة أسفل الحقل.';
    }
    if (code === 'same_password' || /should be different from the old password/i.test(raw)) {
        return en ? 'The new password matches the current one — choose a different one.' : 'كلمة السر الجديدة مطابقة للحالية — اختر غيرها.';
    }
    if (code === 'captcha_failed' || /captcha/i.test(raw)) return pick(CAPTCHA_UNFINISHED_TEXT, en);
    if (e?.name === 'AuthRetryableFetchError' || /failed to fetch|networkerror|load failed|network request failed/i.test(raw)) {
        return en ? 'No connection to TAKI, so nothing was changed. Check your connection and try again.'
            : 'لا اتصال بتاكي، فلم يتغيّر شيء. تحقّق من الاتصال وأعد المحاولة.';
    }
    return unknown ? pick(unknown, en) : raw;
};
