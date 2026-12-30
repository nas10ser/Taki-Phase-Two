/**
 * v17.32 — كاتبُ الملفّ الشخصيّ: يكتب ما يُطلب منه وحده، ويقول لماذا رُفض.
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 العيب الذي أُغلق: كان الحفظُ `upsert` على `public.users` — أي
 *    `INSERT … ON CONFLICT DO UPDATE` — وPostgreSQL يُطلق مشغّلاتِ `BEFORE INSERT`
 *    على الصفّ المقترَح **قبل** فحص التعارض. وفرعُ الإدراج في الحارس الحيّ
 *    `tr_guard_user_privileges` يقول `OR NEW.admin_permissions IS NOT NULL`،
 *    والعمودُ `NOT NULL DEFAULT '{}'` ⇒ الشرطُ صادقٌ دائماً ⇒ كلُّ حفظٍ من غير
 *    الأدمن الأعلى سقط بـ`42501 forbidden: cannot create a privileged account`:
 *    التنبيهاتُ الذكيّة · المتابعة · اللغة · الاسم · الجوال · رقمُ التواصل ·
 *    ساعاتُ العمل · موقعُ المتجر. (كتب v15.79 «سياسةُ `users_insert_own`
 *    ميّتة» — وفاته أن `upsert` إدراجٌ.)
 *
 * ── القواعد ──────────────────────────────────────────────────────────────────
 *  ① `UPDATE … WHERE id = me` لا `upsert`: الصفُّ يُنشئه الخادم عند التسجيل
 *     (`handle_new_user`)، فالعميلُ لا يُدرج أبداً.
 *  ② قائمةُ سماحٍ بالأعمدة: يُكتب الحقلُ الممرَّر وحده. 🔴 فالكاتبُ القديم كان
 *     يُرسل الملفَّ كلَّه من نسخةٍ في الذاكرة قد تكون قديمةً أو **مصطنعة**
 *     (`optimisticProfileOf`: قوائمُ فارغة ونوعُ حسابٍ من بيانات التوكن) — فحفظُ
 *     حقلٍ واحد يمحو ما سواه. ولا يُكتب من هنا أبداً: البريد (يزامنه الخادم من
 *     `auth.users`) · الصورةُ والنبذة (`merchant_set_store_card`) · الادّخارُ
 *     وعدّادُ الحجوزات (للخادم) · أعمدةُ الإدارة والفرض.
 *  ③ الكتابةُ تُثبَت بعدد الصفوف: `select('id')` يُعيد الصفَّ المكتوب، وصفرُ
 *     صفوفٍ بلا خطأ (RLS) ليس نجاحاً.
 *  ④ كلُّ رفضٍ يُترجَم إلى سببه بلغة الواجهة — لا «تحقّق من اتصالك» لرفضٍ لا
 *     علاقة له بالاتصال.
 *  ⑤ القائمتان (المتابعات · التنبيهات الذكيّة) ليستا هنا: يكتبهما البوتان وكلُّ جهازٍ
 *     للحساب، فكتابةُ القائمة كاملةً من نسخةٍ قُرئت قبل ذلك تمحو ما أضافه غيرُها.
 *     تُكتبان بـ`writeListIfUnchanged` وحدها: قراءةٌ ثمّ كتابةٌ **مشروطةٌ** بأن الصفَّ لم
 *     يتغيّر بينهما (`updated_at`) — وإلّا قُرئ ثانيةً.
 */
import { supabase } from '../services/supabaseClient';
import { withTimeout } from '../utils/helpers';
import { samePhone, toLatinDigits, waNumber } from '../../shared/phone';
import { isValidSaudiVat } from '../utils/saudiVat';
import { PHONE_NOT_VERIFIED_TEXT } from '../utils/phoneNotVerified';
import { logger } from '../utils/logger';
import type { UserProfile } from '../services/authService';

/** الحقولُ التي يجوز للمستخدم كتابتُها في صفّه، واسمُ عمود كلٍّ منها. */
const PROFILE_COLUMNS = {
    name: 'name',
    phone: 'phone',
    contactPhone: 'contact_phone',
    shop: 'shop',
    address: 'address',
    userType: 'user_type',
    preferredLang: 'preferred_lang',
    lat: 'lat',
    lng: 'lng',
    deliveryAddress: 'delivery_address',
    googleMapsLink: 'google_maps_link',
    workingHours: 'working_hours',
} as const;

export type ProfilePatch = Partial<Pick<UserProfile,
    'name' | 'phone' | 'contactPhone' | 'shop' | 'address'
    | 'preferredLang' | 'lat' | 'lng' | 'deliveryAddress' | 'googleMapsLink' | 'workingHours'>> & {
    /** الحارسُ يسمح بالتبديل بين المشتري والتاجر وحدهما — فالنوعُ كذلك. */
    userType?: 'buyer' | 'seller';
};

export type ProfileWriteReason =
    | 'loading' | 'follow_sign_in' | 'offline' | 'timeout' | 'forbidden' | 'not_saved'
    | 'phone_taken' | 'phone_not_verified' | 'store_rename' | 'store_name_taken' | 'store_name_words' | 'store_name_invalid'
    | 'price_claim' | 'invalid' | 'hours_incomplete' | 'alerts_invalid' | 'too_long'
    | 'no_store' | 'follow_blocked' | 'account_changed' | 'unknown';

const MESSAGES: Record<ProfileWriteReason, readonly [ar: string, en: string]> = {
    loading: ['لم يكتمل تحميلُ حسابك بعد — أعد المحاولة بعد لحظات.',
        'Your account is still loading — try again in a moment.'],
    // زائرٌ بلا حساب: المتابعةُ تُحفظ في الحساب وبها تصل إشعاراتُ المتجر، فلا متابعةَ بلا دخول.
    follow_sign_in: ['سجّل الدخول لتتابع المتاجر.',
        'Sign in to follow stores.'],
    offline: ['لا اتصال بالإنترنت، فلم يُحفظ شيء. تحقّق من الاتصال وأعد المحاولة.',
        'No internet connection, so nothing was saved. Check your connection and try again.'],
    timeout: ['تأخّر الخادم في الردّ فلم نتأكّد من الحفظ. أعد المحاولة.',
        'The server took too long, so the save was not confirmed. Please try again.'],
    forbidden: ['لا يُسمح بهذا التعديل على حسابك.',
        'This change is not allowed on your account.'],
    not_saved: ['لم يُحفظ التعديل. أعد تحميل الصفحة ثم حاول مجدّداً.',
        'The change was not saved. Reload the page and try again.'],
    phone_taken: ['رقم الجوال مسجَّل لحساب آخر.',
        'This phone number belongs to another account.'],
    phone_not_verified: PHONE_NOT_VERIFIED_TEXT,
    // 🪤 طلبُ التغيير في بطاقة «بيانات الحساب» وحدها (`AccountSettingsCard.tsx`) — وكانت الرسالةُ تُحيل
    //    إلى لوحة التاجر ولا طلبَ فيها. ونصُّ القاعدة (`taki_guard_store_rename`) يقول الشيءَ نفسَه.
    store_rename: ['تغيير اسم المتجر يمرّ بموافقة إدارة تاكي — اطلبه من «حسابي ← الإعدادات ← بيانات الحساب».',
        'Changing the store name needs approval from TAKI — request it from Profile → Settings → Account Info.'],
    // 🔴 v17.32 — الاسمُ الأوّل للمتجر معفىً من طابور الموافقة لا من قواعده (`merchant_request_store_name`):
    //    والسببُ في DETAIL خطأ الحارس (`taki_guard_store_rename`، HINT `P0034`)، ونصُّه هنا ونصُّ القاعدة واحد.
    store_name_taken: ['هذا الاسم مستعمَلٌ لمتجرٍ آخر — اختر اسماً غيره.',
        'That name is already used by another store — choose a different one.'],
    store_name_words: ['اسم المتجر يحوي كلمةً غيرَ مسموحة — اختر اسماً غيره.',
        'The store name contains a word that is not allowed — choose a different one.'],
    store_name_invalid: ['اسم المتجر غيرُ صالح: اكتب اسماً بحروفٍ أو أرقام، لا قصيراً جداً ولا طويلاً جداً.',
        'The store name is not valid: use letters or digits, and keep it neither too short nor too long.'],
    price_claim: ['اسمُ المتجر لا يحمل ادّعاءً سعريّاً: لا نسبةَ ولا وعدَ بسعرٍ أقلّ. اختر اسماً بلا ادّعاء.',
        'A store name cannot carry a price claim: no percentage and no promise of a lower price. Choose a name without one.'],
    invalid: ['بعضُ البيانات غيرُ صالحة. راجعها وأعد المحاولة.',
        'Some details are not valid. Check them and try again.'],
    // v17.42 — الخادمُ يفحص ما كان يقبله ثمّ يتعطّل به (`tr_client_write_users` · `tr_client_write_size`).
    hours_incomplete: ['لم تُحفظ ساعات العمل: لكلّ فترةٍ وقتُ بدايةٍ ووقتُ نهاية. أكمل الناقص ثم احفظ.',
        'Working hours were not saved: every period needs a start time and an end time. Complete them, then save.'],
    alerts_invalid: ['لم تُحفظ التنبيهات: عددُها أكبر من المسموح أو فيها تنبيهٌ غير مكتمل. احذف ما لا تحتاجه ثم أعد المحاولة.',
        'Your alerts were not saved: there are too many of them, or one is incomplete. Remove what you do not need, then try again.'],
    too_long: ['لم يُحفظ التعديل: النصُّ أطولُ من المسموح. اختصره ثم أعد المحاولة.',
        'The change was not saved: the text is too long. Shorten it, then try again.'],
    // صفُّ المتجر يُنشئه الخادمُ عند تحويل الحساب إلى تاجر، والتاجرُ لا يُنشئه بنفسه (`saveStoreVat`).
    no_store: ['لم نجد ملفَّ متجرك، فلم يُحفظ شيء. تواصل مع إدارة تاكي.',
        'Your store profile was not found, so nothing was saved. Contact TAKI support.'],
    // 🔴 v17.32 (SC-5) — متابعةُ متجرٍ محجوبٍ لا تُكتب (الحجبُ يسبق)، وكانت تختفي من الشاشة بلا كلمة.
    follow_blocked: ['ألغِ حظر هذا المتجر أوّلاً لتتابعه.',
        'Unblock this store first to follow it.'],
    // 🔴 v17.32 (STA-1) — تبويبٌ آخر خرج ودخل بحسابٍ آخر والمحرّرُ مفتوح: ما كُتب لحسابٍ لا يُكتب في غيره
    //    (`updateProfile(…, expectId)`). وقد يكون بعضُ الحفظ تمّ قبل التبدّل — فالنصُّ يقول «توقّف» لا «لم يُحفظ شيء».
    account_changed: ['تبدّل الحسابُ المسجَّل في هذا المتصفّح، فتوقّف الحفظ عند ذلك. افتح الصفحة من جديد وراجع ما حُفظ.',
        'The signed-in account changed in this browser, so saving stopped there. Reopen the page and check what was saved.'],
    unknown: ['تعذّر الحفظ. أعد المحاولة.',
        'Could not save. Please try again.'],
};

/** لغةُ الواجهة لحظةَ الخطأ — يضبطها `AppContext` على `<html lang>` قبل كلّ رسم. */
const uiIsEnglish = (): boolean => {
    try { return document.documentElement.lang === 'en'; } catch { return false; }
};

export class ProfileWriteError extends Error {
    readonly reason: ProfileWriteReason;
    /** الخطأُ الخامّ كما وصل — للسجلّ وحده، لا يُعرض. */
    readonly detail: unknown;
    constructor(reason: ProfileWriteReason, detail?: unknown) {
        super(MESSAGES[reason][uiIsEnglish() ? 1 : 0]);
        this.name = 'ProfileWriteError';
        this.reason = reason;
        this.detail = detail;
    }
}

/**
 * 🔴 v17.32 — سببُ رفض اسم المتجر الأوّل، من رمز القاعدة: DETAIL خطأ الحارس (`taki_assert_store_name`، HINT
 *    `P0034`) أو جوابُ الفحص المسبق عند التسجيل (`taki_check_store_name`). ورمزٌ مجهولٌ «غيرُ صالح» — لا «مقبول».
 */
export const storeNameProblemReason = (code: string): ProfileWriteReason =>
    code === 'NAME_TAKEN' ? 'store_name_taken'
        : code === 'BAD_WORDS' ? 'store_name_words'
            : code === 'PRICE_CLAIM' ? 'price_claim' : 'store_name_invalid';

/** يحوّل ردَّ PostgREST أو استثناءً إلى سببٍ مسمّى. */
export const profileWriteErrorFrom = (err: any, status?: number): ProfileWriteError => {
    if (err instanceof ProfileWriteError) return err;
    if (err?.name === 'TimeoutError') return new ProfileWriteError('timeout', err);
    // postgrest-js يُعيد فشلَ الشبكة ردّاً بحالة صفر (لا استثناءً).
    if (status === 0) return new ProfileWriteError('offline', err);
    const code = String(err?.code || '');
    const hint = String(err?.hint || '');
    if (code === '42501') return new ProfileWriteError('forbidden', err);
    // القيدُ الفريد الوحيد على أعمدة هذا الكاتب: `users_phone_key`.
    if (code === '23505') return new ProfileWriteError('phone_taken', err);
    if (code === '23514' || code === '22P02' || code === '22023') return new ProfileWriteError('invalid', err);
    if (code === 'P0001' && hint === 'P0020') return new ProfileWriteError('store_rename', err);
    if (code === 'P0001' && hint === 'P0034') return new ProfileWriteError(storeNameProblemReason(String(err?.details || '')), err);
    if (code === 'P0001' && hint === 'PRICE_CLAIM_NOT_ALLOWED') return new ProfileWriteError('price_claim', err);
    if (code === 'P0001' && hint === 'P0037') return new ProfileWriteError('hours_incomplete', err);
    if (code === 'P0001' && hint === 'P0038') return new ProfileWriteError('alerts_invalid', err);
    if (code === 'P0001' && hint === 'P0039') return new ProfileWriteError('too_long', err);
    // v17.47 — 🪤 والرمزُ حيث وُضع: في `hint` كأخواته، أو في `code` نفسِه.
    if (code === 'P0043' || (code === 'P0001' && hint === 'P0043')) return new ProfileWriteError('phone_not_verified', err);
    return new ProfileWriteError('unknown', err);
};

/**
 * الصفُّ المكتوب: كلُّ حقلٍ معرَّفٍ في الرقعة إلى عموده، و`undefined` = «لا تلمس».
 * 🔴 ومفتاحٌ خارج القائمة يُرفض بصوتٍ لا يُهمَل بصمت: الإهمالُ الصامت هو بعينه
 *    «قال حُفظ ولم يُحفظ».
 */
export const toProfileRow = (patch: ProfilePatch): Record<string, unknown> => {
    const row: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) continue;
        const col = (PROFILE_COLUMNS as Record<string, string>)[key];
        if (!col) throw new ProfileWriteError('invalid', 'unsupported profile field: ' + key);
        row[col] = value;
    }
    if ('name' in row && (typeof row.name !== 'string' || !row.name.trim())) {
        throw new ProfileWriteError('invalid', 'empty name');
    }
    if ('user_type' in row && row.user_type !== 'buyer' && row.user_type !== 'seller') {
        throw new ProfileWriteError('invalid', 'user_type');
    }
    return row;
};

/** سقفُ انتظار الكتابة: لا يبقى زرُّ حفظٍ يدور إلى الأبد إن علق التجديد. */
export const PROFILE_WRITE_TIMEOUT_MS = 15000;

/**
 * يكتب حقولَ الرقعة في صفّ المستخدم، ويرمي `ProfileWriteError` بسببٍ مسمّى.
 * رقعةٌ فارغةٌ لا تُرسل شيئاً.
 */
export const patchProfile = async (uid: string, patch: ProfilePatch): Promise<void> => {
    if (!uid) throw new ProfileWriteError('loading');
    const row = toProfileRow(patch);
    if (!Object.keys(row).length) return;
    let res: { data: any; error: any; status?: number };
    try {
        res = await withTimeout(
            supabase.from('users').update(row).eq('id', uid).select('id') as unknown as Promise<typeof res>,
            PROFILE_WRITE_TIMEOUT_MS,
        );
    } catch (e) {
        throw profileWriteErrorFrom(e);
    }
    if (res.error) throw profileWriteErrorFrom(res.error, res.status);
    if (!Array.isArray(res.data) || res.data.length !== 1) throw new ProfileWriteError('not_saved', res.data);
};

/**
 * 🔴 v17.32 — الوضعُ الضريبيّ للمتجر (`store_profiles.vat_number` + `vat_status`): الكاتبُ الوحيد.
 *    كان يُحفظ بـ`upsert` من موضعين — بطاقةِ «هل أنت مسجّل في ضريبة القيمة المضافة؟» ومحرّرِ صفحة
 *    المتجر — و`upsert` إدراجٌ (`INSERT … ON CONFLICT`) يمرّ بمشغّل `BEFORE INSERT`
 *    (`tr_guard_store_billing_ins`)، والصفُّ المقترَح يحمل افتراضاتِ الجدول (`subscription_plan`
 *    · `subscription_amount` · `max_branches`) فيراه الحارسُ مسّاً بحقول الاشتراك ⇒ `42501` لكلّ
 *    تاجر. قِيس عبر PostgREST حقيقيّ بجلسة تاجر: البطاقةُ تقول «تعذّر الحفظ» دائماً، والمحرّرُ
 *    يبتلع الخطأ ويقول «✅ تم حفظ التعديلات» — فلم يُحفظ رقمٌ ضريبيٌّ واحدٌ من الموقع.
 *  ⇒ `UPDATE` بالعمودين وحدهما، و`select` يُثبت أن صفّاً واحداً تغيّر. ولا إدراجَ أبداً: الصفُّ يُنشئه
 *    الخادمُ لحظةَ تحويل الحساب إلى تاجر (`handle_new_seller_trial`)، وإدراجُ التاجر صفَّه يرفضه الحارسُ
 *    نفسُه — فغيابُه يُقال بسببه (`no_store`) ولا يُخفى. (قِيس على الإنتاج: صفرُ متجرٍ بلا صفّ.)
 *  فراغٌ أو `null` ⇒ «غيرُ مسجّل» بلا رقم. ويرمي `ProfileWriteError`.
 */
export const saveStoreVat = async (storeId: string, vatNumber: string | null): Promise<void> => {
    if (!storeId) throw new ProfileWriteError('loading');
    const vat = toLatinDigits(vatNumber ?? '').trim();
    if (vat && !isValidSaudiVat(vat)) throw new ProfileWriteError('invalid', 'vat_number');
    let res: { data: any; error: any; status?: number };
    try {
        res = await withTimeout(
            supabase.from('store_profiles')
                .update({ vat_number: vat || null, vat_status: vat ? 'registered' : 'not_registered' })
                .eq('store_id', storeId)
                .select('store_id') as unknown as Promise<typeof res>,
            PROFILE_WRITE_TIMEOUT_MS,
        );
    } catch (e) {
        throw profileWriteErrorFrom(e);
    }
    if (res.error) throw profileWriteErrorFrom(res.error, res.status);
    if (!Array.isArray(res.data) || res.data.length !== 1) throw new ProfileWriteError('no_store', res.data);
};

/** مهلةُ الإعادة الوحيدة لمرآة بيانات الدخول (`mirrorAuthMetadata`). */
export const AUTH_MIRROR_RETRY_MS = 800;

/**
 * 🔴 v17.32 (SC-6) — مرآةُ الحساب في بيانات الدخول (`user_metadata`) بعد «أكمل بياناتك»: يقرؤها مشغّلٌ عند
 *    الدخول التالي والملفُّ المتفائلُ قبل وصول الصفّ. و`updateUser` لا يرمي عند الرفض — يُعيد `{ error }` —
 *    فكان خطؤه يُتجاهل بلا أثر؛ ورميُه (انقطاعٌ) كان يُظهر «خطأ» لحسابٍ حُفظ صفُّه للتوّ فلا يُنقل إلى وجهته.
 *    والصفُّ هو الحاكم (`rowKnown` في `App.tsx`)، فلا يُقال للمستخدم شيء: تُعاد مرّةً بعد مهلةٍ قصيرة ثمّ يُسجَّل
 *    السبب. لا ترمي أبداً، وتُعيد سببَ الفشل الأخير أو `null`.
 */
export const mirrorAuthMetadata = async (data: Record<string, unknown>, retryMs = AUTH_MIRROR_RETRY_MS): Promise<unknown> => {
    const once = async (): Promise<unknown> => {
        try {
            const { error } = await supabase.auth.updateUser({ data });
            return error || null;
        } catch (e) {
            return e || new Error('updateUser threw');
        }
    };
    let err = await once();
    if (err) {
        await new Promise((resolve) => setTimeout(resolve, retryMs));
        err = await once();
    }
    if (err) logger.warn('auth metadata mirror failed:', (err as { message?: string })?.message || err);
    return err;
};

/**
 * 🔴 v17.32 — تغييرُ جوّال الدخول (بطاقةُ «بيانات الحساب»). رقمُ التواصل العامّ (`contact_phone`) هو ما يراه
 *    الزبائن في صفحة المتجر، وهو غيرُ جوّال الدخول — وكان الحفظُ يكتبه بالرقم الجديد دائماً: فيمحو رقمَ
 *    متجرٍ مستقلّاً، أو يَنشر جوّالَ الدخول حيث كان فارغاً. يتبعه الآن حين كان هو جوّالَ الدخول القديمَ
 *    نفسَه وحده (ولو بصيغةٍ أخرى). (ولم يكن يسري قبل v17.32: كان الحفظُ كلُّه يُرفض.)
 *    و`storeToo`: رقمُ صفحة المتجر يتغيّر معه — تبعه رقمُ التواصل وصاحبُ الحساب ليس مشترياً (لا صفحةَ متجرٍ
 *    للمشتري؛ ومتجرُ ناصر لحساب أدمن). منه وحده تقول بطاقةُ الحساب «📞 وصار رقمُ التواصل…» — كانت تحسبه بنفسها.
 */
export const phoneChangePatch = (
    u: { phone?: string | null; contactPhone?: string | null; userType?: string | null }, next: string,
): { patch: ProfilePatch; contactFollows: boolean; storeToo: boolean } => {
    const contactFollows = samePhone(u.contactPhone, u.phone);
    return {
        patch: contactFollows ? { phone: next, contactPhone: next } : { phone: next },
        contactFollows,
        storeToo: contactFollows && u.userType !== 'buyer',
    };
};

/** رقمٌ سعوديٌّ بلا مفتاحٍ ولا صفرٍ بادئ ⇐ صيغتُه المحفوظة، أو `''` إن لم يكن من صيغنا الأربع. */
const saudiLocal = (n: string): string =>
    /^5\d{8}$/.test(n) || /^1[1-467]\d{7}$/.test(n) ? '0' + n      // جوّال · ثابت (011…017)
        : /^920\d{6}$/.test(n) || /^800\d{7}$/.test(n) ? n : '';  // الموحّد · المجّانيّ

/**
 * رقمُ التواصل بصيغته المحفوظة الوحيدة، أيّاً كانت كتابتُه (`+966` · `00966` · `9660…` · بلا صفر · أرقامٌ عربيّة ·
 * مسافات): الجوّالُ `05…` · الثابتُ `01…` · الموحّدُ `920…` · المجّانيّ `800…` · والدوليّ `+` ثمّ مفتاحُ الدولة.
 * 🔴 v17.32 (SCR-3) — كان «+966 50…» يُحفظ «966501234567» فيصير رابطُ الاتصال `tel:966…` رقماً محلّياً لا يُطلب.
 * 🔴 v17.32 (SEG32-5) — والدوليُّ يُعرف بمفتاحه المكتوب (`+` أو `00`) لا بطوله: كان الحقلُ ينزع «+» فيُحفظ
 *    «971501234567» ويُطلب `tel:971…` رقماً محلّياً، وكان «5012345678» و«1234567890» يُقبلان «دوليَّين».
 */
export const contactCanon = (v: string | null | undefined): string => {
    const t = toLatinDigits(v).trim();
    const d = t.replace(/\D/g, '');
    if (!d) return '';
    if (/^(\+|00)/.test(t)) {
        const cc = t.startsWith('00') ? d.slice(2) : d;
        return cc.startsWith('966') ? (saudiLocal(cc.slice(3).replace(/^0+/, '')) || '+' + cc) : '+' + cc;
    }
    if (d.startsWith('966')) return saudiLocal(d.slice(3).replace(/^0+/, '')) || d;
    return saudiLocal(d.replace(/^0+/, '')) || d;
};

/** ما يقبله حقلُ رقم التواصل وهو يُكتب: أرقامٌ لاتينيّة و«+» واحدةٌ في أوّله (للرقم الدوليّ) — والباقي يُنزع. */
export const contactInput = (v: string): string => toLatinDigits(v).replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');

/**
 * رقمٌ واحدٌ كاملٌ يُطلب ويُرسَل إليه — يُطبَّق على ما بعد `contactCanon`، فلا يقبل إلّا صيغه المحفوظة: جوّالٌ ·
 * ثابت (`011`…`017`) · الموحّد · المجّانيّ · أو دوليٌّ بمفتاح دولةٍ غير السعوديّة (سبعُ خاناتٍ إلى خمسَ عشرة، حدُّ
 * E.164). 🔴 v17.32 (SCR-3) — كان محرّرُ المتجر يحفظ أيَّ نصّ: رقمان متلاصقان (عشرون خانة) صارا «رقمَ التواصل».
 */
const isContactNumber = (c: string): boolean =>
    /^05\d{8}$/.test(c) || /^01[1-467]\d{7}$/.test(c) || /^920\d{6}$/.test(c) || /^800\d{7}$/.test(c)
    || /^\+(?!966)[1-9]\d{6,14}$/.test(c);

/**
 * حفظُ رقم التواصل العامّ من محرّرٍ فُتح على `base`: ما كُتب بصيغته المحفوظة (`contactCanon`)، و«لم يتغيّر» حين
 * لم يُمسّ الحقل أو حين يطابق ما كُتب المحفوظَ **بصيغته** — فلا يُكتب إلّا ما غيّره صاحبُه.
 * والمحوُ نوعٌ مستقلّ يُسأل عنه، و`valid` يقول هل الرقمُ المكتوبُ رقمٌ يُحفظ (والمحوُ و«لم يتغيّر» صالحان دائماً:
 * رقمٌ قديمٌ لم يُمسّ لا يُفحص — وإلّا قفل حفظَ ما سواه).
 * 🔴 v17.32 (SEG32-2) — وكانت المقارنةُ بصيغة المحفوظ لا بنصّه: محفوظٌ قديمٌ «966501234567» (ورابطُه `tel:966…` لا
 *    يُطلب) يُعاد كتابتُه «0501234567» فيُقال «لم يتغيّر» ولا يُصلَح أبداً. فالمحفوظُ بغير صيغته يُكتب بها متى مُسّ.
 * 🪤 والمقارنةُ بالأرقام لا بـ`samePhone`: فراغان عندها رقمان مختلفان، فيصير «لم يتغيّر» محواً.
 */
export const contactEdit = (base: string | null | undefined, typed: string | null | undefined) => {
    const stored = String(base ?? '');
    const raw = String(typed ?? '');
    const next = contactCanon(raw);
    const kind: 'unchanged' | 'write' | 'erase' = raw === stored || next === stored ? 'unchanged' : next ? 'write' : 'erase';
    return { kind, next, valid: kind !== 'write' || isContactNumber(next) };
};

/** ما يُقرَّر عليه «أكمل بياناتك»: صفُّ الحساب كما في الخادم لحظةَ الحفظ. */
export interface AccountBasics {
    userType: string;
    phone: string;
    shop: string;
    contactPhone: string;
}

/**
 * يقرأ أعمدةً من صفّ صاحب الجلسة الآن، ويرمي `ProfileWriteError` بسببه. 🪤 صفٌّ لا يُرى (RLS: صفُّ غيرك، أو
 * لم يُنشأ بعد) يعود بلا خطأ — فهو «يُحمَّل»، لا صفٌّ فارغٌ يُقرَّر عليه أو يُبنى عليه.
 */
const readOwnRow = async (uid: string, columns: string): Promise<Record<string, unknown>> => {
    if (!uid) throw new ProfileWriteError('loading');
    let res: { data: any; error: any; status?: number };
    try {
        res = await withTimeout(
            supabase.from('users').select(columns).eq('id', uid).maybeSingle() as unknown as Promise<typeof res>,
            PROFILE_WRITE_TIMEOUT_MS,
        );
    } catch (e) {
        throw profileWriteErrorFrom(e);
    }
    if (res.error) throw profileWriteErrorFrom(res.error, res.status);
    if (!res.data) throw new ProfileWriteError('loading', 'profile row not readable');
    return res.data;
};

/** يقرأ نوعَ الحساب وجوّالَه واسمَ متجره ورقمَ تواصله من الخادم الآن. يرمي `ProfileWriteError`. */
export const readAccountBasics = async (uid: string): Promise<AccountBasics> => {
    const r = await readOwnRow(uid, 'user_type,phone,shop,contact_phone');
    const text = (v: unknown): string => (typeof v === 'string' ? v : '');
    return { userType: text(r.user_type), phone: text(r.phone), shop: text(r.shop), contactPhone: text(r.contact_phone) };
};

/** ما يُعرض في «أكمل بياناتك» عند فتحه: ما في الحساب، لا خاناتٌ فارغة يُعاد كتابتُها. */
export const completionDefaults = (u?: { phone?: string | null; shop?: string | null; userType?: string | null } | null) => {
    const wa = waNumber(u?.phone || '');
    return {
        /** الجوّالُ بصيغة الحقل (`05…`)، أو فارغٌ إن لم يُكتب بها. */
        phone: /^9665\d{8}$/.test(wa) ? '0' + wa.slice(3) : '',
        /** التاجرُ لا يُسأل عن نوع حسابه هنا: الشاشةُ تُكمل حساباً لا تبدّله. */
        seller: u?.userType === 'seller',
        /** اسمُ متجرٍ قائمٌ يُعرض ولا يُحرَّر: تغييرُه طلبٌ تبتّ فيه الإدارة. */
        shop: String(u?.shop || '').trim(),
    };
};

export interface CompletionForm { name: string; phone: string; userType: 'buyer' | 'seller' | ''; shop: string }

export type CompletionPlan =
    | { kind: 'admin' }
    | { kind: 'write'; patch: ProfilePatch; checkPhone: boolean; userType: 'buyer' | 'seller'; shop: string };

/**
 * 🔴 v17.32 — ما يكتبه «أكمل بياناتك»، مقرَّراً على صفّ الحساب الآن لا على نسخة الذاكرة. وكان
 *    يكتب كلَّ شيءٍ دائماً، فصار — حين صار الحفظُ يسري — يُنتج ثلاثةَ عيوب:
 *    · أدمنٌ بلا جوّالٍ يُساق إليها فيُكتب نوعُه «مشترٍ» أو «تاجر» ⇒ يفقد لوحةَ الإدارة.
 *    · تاجرٌ له جوّالٌ وبلا اسم متجر يكتب جوّالَه فيُقال «مسجَّلٌ مسبقاً» (يُعَدّ صفُّه هو).
 *    · تاجرٌ له اسمُ متجرٍ يُعيد كتابتَه بحرفٍ مختلف فيرفضه حارسُ تغيير الاسم.
 *  القواعد: الأدمنُ لا يُكتب له شيء · النوعُ في الإكمال الأوّل وحده (حسابُ مشترٍ) وإن تغيّر وحده ·
 *  اسمُ المتجر إن لم يكن له اسم · الجوّالُ إن تغيّر (ويُفحص تفرّدُه حينها وحدها) · رقمُ التواصل العامّ
 *  يتبع الجوّالَ إن كان فارغاً أو هو الجوّالَ نفسَه، ولا يُكتب فوق رقمٍ مستقلّ.
 *  🔴 ولا يُكتب النوعُ لتاجرٍ أبداً ولو بالقيمة نفسِها: مشغّلُ `tr_new_seller_trial` يجري على
 *     `UPDATE OF user_type` بلا مقارنةٍ للقديم، فيُعيد اشتراكَ متجرٍ منتهٍ «تجربةً» جديدة.
 *  🪤 وما عُرض يُطابَق بما في الخادم: شاشةٌ رُسمت على نسخةٍ قديمة (حسابٌ صار تاجراً · متجرٌ سُمّي
 *     بعد الفتح) لا تُقرّر عنه — يُعاد تحميلُها.
 */
export const planProfileCompletion = (
    row: AccountBasics, form: CompletionForm, shown: { seller: boolean; shop: string },
): CompletionPlan => {
    if (row.userType === 'admin') return { kind: 'admin' };
    const rowSeller = row.userType === 'seller';
    const rowShop = row.shop.trim();
    if (rowSeller !== shown.seller || !!rowShop !== !!shown.shop) throw new ProfileWriteError('not_saved', 'stale completion form');
    if (!rowSeller && form.userType !== 'buyer' && form.userType !== 'seller') throw new ProfileWriteError('invalid', 'user_type');
    const userType: 'buyer' | 'seller' = rowSeller || form.userType === 'seller' ? 'seller' : 'buyer';
    if (userType === 'seller' && !rowShop && !form.shop.trim()) throw new ProfileWriteError('invalid', 'shop');
    const patch: ProfilePatch = { name: form.name };
    if (!rowSeller && userType !== row.userType) patch.userType = userType;
    if (userType === 'seller' && !rowShop) patch.shop = form.shop;
    const checkPhone = !samePhone(form.phone, row.phone);
    if (checkPhone) patch.phone = form.phone;
    const contactFollows = !row.contactPhone.trim() || samePhone(row.contactPhone, row.phone);
    if (contactFollows && !samePhone(row.contactPhone, form.phone)) patch.contactPhone = form.phone;
    return { kind: 'write', patch, checkPhone, userType, shop: userType === 'seller' ? (rowShop || form.shop) : '' };
};

/** أعمدةُ القوائم وختمُ آخر تعديل — ما تقرؤه الكتابةُ المشروطة وما تُعيده. */
const LIST_COLUMNS = 'followed_merchants,smart_alerts,blocked_merchants,updated_at';

/** قوائمُ الحساب كما في الخادم لحظةَ القراءة. */
export interface ProfileLists {
    followedMerchants: string[];
    smartAlerts: NonNullable<UserProfile['smartAlerts']>;
    blockedMerchants: string[];
    /**
     * `users.updated_at` نصّاً كما أعاده الخادم. يُقارَن **بالمساواة وحدها**: مشغّلُ
     * `set_updated_at_users` يكتب `now()` (بدءَ المعاملة)، وقد تلتزم معاملةٌ بدأت
     * أوّلاً بعد أخرى بدأت بعدها — فلا ترتيبَ يُستنتج منه.
     */
    at: string | null;
}

const listsFromRow = (r: any): ProfileLists => ({
    followedMerchants: Array.isArray(r?.followed_merchants) ? r.followed_merchants : [],
    smartAlerts: Array.isArray(r?.smart_alerts) ? r.smart_alerts : [],
    blockedMerchants: Array.isArray(r?.blocked_merchants) ? r.blocked_merchants : [],
    at: typeof r?.updated_at === 'string' ? r.updated_at : null,
});

/** يقرأ قوائمَ الحساب وختمَه من الخادم الآن. يرمي `ProfileWriteError` إن تعذّرت القراءة. */
export const readProfileLists = async (uid: string): Promise<ProfileLists> => listsFromRow(await readOwnRow(uid, LIST_COLUMNS));

/** قائمتا الحساب اللتان يكتبهما الموقع — والحجبُ يكتبه الخادم وحده (`user_blocks`). */
export type ListColumn = 'followed_merchants' | 'smart_alerts';

/**
 * كتابةٌ مشروطة: تُكتب القائمةُ إن لم يتغيّر الصفُّ منذ قُرئ (`updated_at` = ما قُرئ).
 * تُعيد قوائمَ الصفّ المكتوب، أو `null` إن تغيّر الصفُّ بينهما (صفرُ صفوف) — فيقرأ
 * المنادي ثانيةً ويُعيد بناءَ القائمة على ما وجد.
 * 🔴 بلا هذا الشرط تمحو الكتابةُ ما أضافه البوتان أو جهازٌ آخر بين القراءة والكتابة.
 */
export const writeListIfUnchanged = async (
    uid: string, col: ListColumn, list: unknown[], at: string | null,
): Promise<ProfileLists | null> => {
    if (!uid) throw new ProfileWriteError('loading');
    let res: { data: any; error: any; status?: number };
    try {
        const row = supabase.from('users').update({ [col]: list }).eq('id', uid);
        const unchanged = at === null ? row.is('updated_at', null) : row.eq('updated_at', at);
        res = await withTimeout(unchanged.select(LIST_COLUMNS) as unknown as Promise<typeof res>, PROFILE_WRITE_TIMEOUT_MS);
    } catch (e) {
        throw profileWriteErrorFrom(e);
    }
    if (res.error) throw profileWriteErrorFrom(res.error, res.status);
    if (!Array.isArray(res.data) || res.data.length > 1) throw new ProfileWriteError('not_saved', res.data);
    return res.data.length === 1 ? listsFromRow(res.data[0]) : null;
};
