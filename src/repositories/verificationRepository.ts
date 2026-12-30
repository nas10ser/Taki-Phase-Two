/**
 * verificationRepository — توثيق المتجر قبل النشر (v14.95)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 ما كان: «أي شخصٍ يصير متجراً حيّاً في دقيقتين» — بلا رقم سجلٍّ ولا اسمٍ
 *    مسجَّل ولا مراجعةٍ من بشر. وفاتورةُ الطلب (v14.17) تُطبع **برقم التاجر
 *    الضريبي وحده**، أي أن المنصّة كانت تُصدر مستنداً باسم هويّةٍ لم تُفحص قطّ.
 *
 * ما صار: طلبٌ واحدٌ مفتوح لكل متجر، يراجعه بشرٌ ويعتمده، ويُكتب الرقم المعتمد
 * في `store_profiles.cr_number` **بدور الأدمن وحده** — فلا نسختان متباعدتان
 * من هويّةٍ واحدة (درس v14.71: عمودان في جدولين وكاتبان لا يعرف أحدهما الآخر).
 *
 * 🪤 كل الكتابات عبر دوال SECURITY DEFINER: لا سياسة كتابة على
 *    `store_verifications` إطلاقاً، و`REVOKE INSERT,UPDATE,DELETE` صريح لأن
 *    سوبابيس تمنح `authenticated` كل DML على أي جدولٍ عامّ جديد افتراضياً.
 *
 * 🪤 ولا تُخترع هنا رسالةُ خطأ: الدوال تُرجع **رمزاً** (`NUMBER_TAKEN`…)
 *    والنصُّ في `SUBMIT_ERRORS` أدناه — مكانٌ واحد يقرؤه كل مَن يعرض الخطأ.
 */
import { memoAsync } from '../utils/memoAsync';
import { supabase } from '../services/supabaseClient';
import { logger } from '../utils/logger';
import { newId } from '../utils/newId';
import { uploadQuotaReached } from '../utils/attachments';

// ═══════════════════════════════════════════════════════════════════════════
// الأنواع — مطابقةٌ لقيود CHECK على `public.store_verifications`
// ═══════════════════════════════════════════════════════════════════════════
export type VerificationStatus =
    | 'submitted'    // بانتظار المراجعة
    | 'approved'     // معتمد (وهو وحده يعني «موثّق»، ما لم ينتهِ التاريخ)
    | 'rejected'     // مرفوض بسببٍ مذكور
    | 'withdrawn'    // سحبه التاجر قبل البتّ
    | 'expired'      // انتهت صلاحية الوثيقة (كرون يومي)
    | 'revoked'      // سحبته الإدارة بعد الاعتماد
    | 'superseded';  // حلّ محلّه اعتمادٌ أحدث

export type DocKind = 'business_sa' | 'cr' | 'freelance';

/** درجةُ الإسناد: `registry` من سجلٍّ رسمي · `declared` إقرارٌ من صاحبه. */
export type Assurance = 'registry' | 'declared';

export type VerificationMode = 'off' | 'advisory' | 'required';

/** رموز الرفض — القائمة **مقفلة بقيد CHECK على القاعدة**، فلا يُضاف رمزٌ هنا
 *  وحده: الكتابة برمزٍ خارجها تُرفض بانتهاك قيد، لا برسالة مفهومة. */
export type RejectCode =
    | 'not_found' | 'name_mismatch' | 'expired_doc' | 'suspended_doc'
    | 'not_owner' | 'duplicate_cr' | 'wrong_activity' | 'other';

/** حالة التاجر كما تُرجعها `my_verification_state()`. */
export interface MyVerification {
    /** الوضع **الفعليّ** بعد أثر «السفر» (`vacation` يُنزِّل required ⇐ advisory). */
    mode: VerificationMode;
    /** المهلة المعلنة للمراجعة — لا يُكتب رقمها نصّاً في أي مكان (درس v14.12). */
    slaHours: number;
    /** موثّقٌ الآن فعلاً (معتمد وغير منتهٍ). */
    verified: boolean;
    /** امتيازٌ انتقاليّ يسمح بالنشر حتى هذا التاريخ، أو `null`. */
    graceUntil: string | null;
    /** `none` = لم يُرسل طلباً قطّ. */
    status: VerificationStatus | 'none';
    docKind: DocKind | null;
    docNumber: string | null;
    /** الاسم كما اعتمده الأدمن من السجل (بعد القبول). */
    legalName: string | null;
    /** الاسم كما كتبه التاجر عند الإرسال — لقطةٌ للمقارنة. */
    claimedName: string | null;
    docExpiry: string | null;
    rejectCode: RejectCode | null;
    adminNote: string | null;
    submittedAt: string | null;
    decidedAt: string | null;
    /** طلبٌ مفتوح الآن — لا يُقبل ثانٍ قبل البتّ فيه. */
    hasOpen: boolean;
    /**
     * v16.52 — أنواعُ الوثيقة التي فتحها الأدمن. مصدرُها `taki_verification_policy()`
     * نفسُها التي تفرضها `merchant_submit_verification`، فلا تعرض الشاشةُ خياراً
     * يرفضه الخادمُ بعد الضغط (درس «القائمةُ والحارسُ مصدرٌ واحد»).
     */
    kinds: Record<DocKind, boolean>;
    /**
     * موعدُ التأكيد السنويّ للسجل التجاري — بديلُ تاريخ الانتهاء بعد أن ألغته
     * وزارةُ التجارة في نظام السجل التجاري الجديد. `null` لغير هذا النوع.
     */
    confirmationDue: string | null;
}

/** v17.56 — تحديثٌ لم يُقبل، والمتجرُ ما زال موثّقاً بسجلّه المعتمد. */
export interface RefusedUpdate { code: RejectCode | null; note: string | null; sentAt: string | null }

/** v17.56 — ما كتبه التاجرُ في طلبٍ له. */
export interface SentRegister { docKind: DocKind; docNumber: string; name: string; docExpiry: string | null }
/** v17.56 — طلباتُ المتجر كما هي في القاعدة (`mySends`). */
export interface MySends {
    /** المفتوح؛ و`hasDoc`: وصلت صورتُه. */
    open: (SentRegister & { id: string; hasDoc: boolean }) | null;
    refused: RefusedUpdate | null;
    /** آخرُ ما كتبه ولم يُعتمد (رُدّ أو سحبه): يُملأ به النموذجُ ليُصحّحه، لا بالمعتمد القديم. */
    typed: SentRegister | null;
}

/** v17.56 — ما هو معتمدٌ الآن للمتجر الذي أرسل الطلب. */
export interface CurrentRegister { docKind: DocKind; docNumber: string; legalName: string | null; docExpiry: string | null; decidedAt: string | null }

/** صفٌّ في طابور المراجعة (`admin_list_verifications`). */
export interface AdminVerificationRow {
    id: string;
    storeId: string;
    shop: string | null;
    ownerName: string | null;
    ownerPhone: string | null;
    ownerEmail: string | null;
    docKind: DocKind;
    docNumber: string;
    claimedName: string | null;
    legalName: string | null;
    docExpiry: string | null;
    status: VerificationStatus;
    rejectCode: RejectCode | null;
    adminNote: string | null;
    submittedAt: string;
    decidedAt: string | null;
    /** الرقم نفسه على طلبٍ آخر مفتوحٍ أو معتمد — إنذارُ ازدواجٍ للمراجع. */
    dupNumber: boolean;
    /** الاسم المكتوب يطابق اسم المتجر (بعد التطبيع العربي على الخادم). */
    nameMatches: boolean;
    /** v17.18 — مسارُ صورة السجل في مستودع `verifications` الخاصّ. */
    docPath: string | null;
    /**
     * v17.56 — السجلُّ المعتمدُ الآن للمتجر نفسِه، فالطلبُ تحديثٌ له لا توثيقٌ أوّل · `null` = ليس موثّقاً.
     * 🪤 وغيابُه (`undefined`) = لم يُقرأ: لا يُقال للمراجع عنه «ليس موثّقاً».
     */
    current?: CurrentRegister | null;
}

/**
 * v16.52 — محاولةُ توثيقٍ برقمٍ يخصّ متجراً آخر. تُكتب من القاعدة وحدها
 * (`merchant_submit_verification`)؛ لا سياسةَ كتابةٍ على الجدول إطلاقاً.
 */
export interface DupAttempt {
    id: string;
    storeId: string;
    shop: string | null;
    ownerName: string | null;
    ownerPhone: string | null;
    docKind: DocKind;
    docNumber: string;
    claimedName: string | null;
    /** المتجرُ الذي يملك الرقمَ فعلاً. */
    heldByStoreId: string | null;
    heldByShop: string | null;
    /** `approved` = موثَّقٌ فعلاً · `submitted` = طلبٌ مفتوحٌ سبقه. */
    heldStatus: 'approved' | 'submitted' | null;
    attempts: number;
    status: 'open' | 'reviewed' | 'dismissed';
    adminNote: string | null;
    createdAt: string;
    lastAt: string;
    decidedAt: string | null;
}

/** عدّادات شاشة الأدمن (`admin_verification_stats`) — تُقرأ **قبل** تبديل الوضع. */
export interface VerificationStats {
    mode: VerificationMode;
    policy: { mode: VerificationMode; sla_hours: number; vacation: boolean; show_badge: boolean };
    pending: number;
    oldestPendingHours: number | null;
    approved: number;
    rejected30d: number;
    expiring30d: number;
    merchants: number;
    /** كم تاجراً سيُمنع من النشر لو صار الوضع `required` الآن. */
    wouldBlock: number;
    /** وكم عرضاً حيّاً يخصّهم — رقمُ نصف القطر الحقيقي. */
    wouldBlockLiveDeals: number;
}

// ═══════════════════════════════════════════════════════════════════════════
// الكتالوج: نوعُ الوثيقة، ومن أين يجلب التاجر رقمها
// ═══════════════════════════════════════════════════════════════════════════
/**
 * 🪤 `hint` مرشِّحُ أخطاءٍ مطبعية **لا إثبات**: لا خانة تدقيق منشورة لأي سجلٍّ
 *    سعودي. والقاعدة هي الحَكَم (`merchant_submit_verification` تُعيد
 *    `BAD_NUMBER`) — فما هنا نسخةٌ للعرض تُوفّر على التاجر نداءً فاشلاً.
 *
 * 🔴 **رابطان لا رابط** (v15.29): كان الحقل `url` واحداً يخدم جمهورين —
 *    التاجرَ الذي يسأل «من أين أجلب الرقم؟» والمراجعَ الذي يسأل «أين
 *    أتحقّق منه؟» — وهما وجهتان مختلفتان. وثمنُ دمجهما أن `cr.mc.gov.sa`
 *    بقي في الشاشتين **وهو ميت**: قِيس من ثلاثة محلِّلات أسماء (المحلّي
 *    و8.8.8.8 و1.1.1.1) فلا سجلّ له إطلاقاً، بينما `mc.gov.sa` يعمل.
 *    فصار `url` للتاجر و`verifyUrl` للمراجع، وكلاهما مقيسٌ حيّاً.
 */
export const DOC_KINDS: {
    kind: DocKind; ar: string; en: string; url: string; verifyUrl: string;
    hintAr: string; hintEn: string; test: (n: string) => boolean;
}[] = [
    {
        kind: 'business_sa', ar: 'منصّة الأعمال', en: 'Business Center',
        url: 'https://business.sa',
        verifyUrl: 'https://eauthenticate.saudibusiness.gov.sa/inquiry',
        hintAr: 'رقم المنشأة كما يظهر في منصّة الأعمال (٥–١٤ رقماً).',
        hintEn: 'Establishment number as shown on the Business Center (5–14 digits).',
        test: (n) => /^[0-9]{5,14}$/.test(n.trim()),
    },
    {
        kind: 'cr', ar: 'السجل التجاري', en: 'Commercial Registration',
        url: 'https://business.sa',
        verifyUrl: 'https://mc.gov.sa/ar/eservices/Pages/Commercial-data.aspx',
        hintAr: 'رقم السجل التجاري — عشرة أرقام.',
        hintEn: 'Commercial registration number — 10 digits.',
        test: (n) => /^[0-9]{10}$/.test(n.trim()),
    },
    {
        kind: 'freelance', ar: 'وثيقة العمل الحر', en: 'Freelance document',
        url: 'https://freelance.sa',
        verifyUrl: 'https://eauthenticate.saudibusiness.gov.sa/inquiry',
        hintAr: 'رقم وثيقة العمل الحر كما يظهر في المنصّة.',
        hintEn: 'Freelance document number as shown on the platform.',
        test: (n) => n.trim().length >= 4,
    },
];

export const docKindInfo = (kind: DocKind | null | undefined) =>
    DOC_KINDS.find(k => k.kind === kind) || null;

/**
 * أسبابُ الرفض الثمانية.
 * `ar`/`en` نصُّ الاختيار أمام المراجع، و`merchantAr` **النصّ الذي سيصل
 * التاجر فعلاً** — منسوخٌ حرفياً من الهجرة كي يرى المراجع ما يقوله لا ما
 * يظنّه (درس v14.82: وثيقةٌ تَعِد بما لا يُنفَّذ أسوأ من وثيقةٍ لا تَعِد).
 */
export const REJECT_REASONS: {
    code: RejectCode; ar: string; merchantAr: string; merchantEn: string;
}[] = [
    { code: 'not_found',      ar: 'رقم غير صحيح',      merchantAr: 'الرقم غير موجود في السجل الرسمي.', merchantEn: 'The number is not in the official register.' },
    { code: 'suspended_doc',  ar: 'السجل غير سارٍ', merchantAr: 'السجل موقوف.', merchantEn: 'The commercial registration is suspended.' },
    { code: 'name_mismatch',  ar: 'الاسم لا يطابق',         merchantAr: 'الاسم في السجل لا يطابق اسم متجرك.', merchantEn: 'The name on the registration does not match your store name.' },
    { code: 'wrong_activity', ar: 'النشاط لا يناسب المنصّة', merchantAr: 'النشاط لا يشمل البيع الإلكتروني.', merchantEn: 'The registered activity does not cover online selling.' },
    { code: 'expired_doc',    ar: 'وثيقة منتهية',      merchantAr: 'السجل/الوثيقة منتهية الصلاحية.', merchantEn: 'The registration or document has expired.' },
    { code: 'duplicate_cr',   ar: 'الرقم مستعمل لمتجرٍ آخر',   merchantAr: 'هذا الرقم موثَّق لمتجرٍ آخر.', merchantEn: 'This number is already verified for another store.' },
    { code: 'not_owner',      ar: 'الوثيقة ليست باسم صاحب الحساب', merchantAr: 'الوثيقة ليست باسم صاحب الحساب.', merchantEn: 'The document is not in the account owner’s name.' },
    { code: 'other',          ar: 'أخرى',                 merchantAr: 'راجع الملاحظة أدناه.', merchantEn: 'See the note below.' },
];

export const rejectReason = (code: RejectCode | null | undefined) =>
    REJECT_REASONS.find(r => r.code === code) || null;

/** رموزُ رفض الإرسال ونصُّها — مكانٌ واحد لا يُعاد كتابته في كل شاشة. */
const SUBMIT_ERRORS: Record<string, { ar: string; en: string }> = {
    AUTH_REQUIRED:   { ar: 'سجّل دخولك أولاً.', en: 'Please sign in first.' },
    NOT_A_MERCHANT:  { ar: 'هذا الحساب ليس حساب تاجر. تواصل مع إدارة تاكي لتحويله.', en: 'This is not a merchant account. Contact TAKI to switch it.' },
    BAD_KIND:        { ar: 'اختر نوع الوثيقة.', en: 'Pick a document type.' },
    BAD_NUMBER:      { ar: 'الرقم غير مطابق لصيغة هذه الوثيقة — راجعه رقماً رقماً.', en: 'The number does not match this document’s format — check it digit by digit.' },
    BAD_NAME:        { ar: 'اكتب الاسم المسجَّل كاملاً كما في الوثيقة.', en: 'Write the full registered name exactly as on the document.' },
    ALREADY_PENDING: { ar: 'لديك طلبٌ قيد المراجعة — اسحبه أولاً إن أردت تعديله.', en: 'You already have a request under review — withdraw it first to change it.' },
    NUMBER_TAKEN:    { ar: 'هذا الرقم موثَّق لمتجرٍ آخر. إن كان لك فتواصل مع إدارة تاكي.', en: 'This number is already verified for another store. Contact TAKI if it is yours.' },
    TOO_MANY:        { ar: 'حاولت مرّاتٍ كثيرة اليوم — أعِد المحاولة غداً.', en: 'Too many attempts today — try again tomorrow.' },
    NO_OPEN_REQUEST: { ar: 'لا يوجد طلبٌ مفتوح لسحبه.', en: 'There is no open request to withdraw.' },
    // v16.52 — مفاتيحُ الأدمن وشروطُ تاريخ كلّ وثيقة
    KIND_DISABLED:   { ar: 'هذا النوع غير متاحٍ حالياً — اختر نوعاً آخر من القائمة.', en: 'This document type is not available right now — pick another from the list.' },
    VERIFICATION_CLOSED: { ar: 'التوثيق متوقّف مؤقّتاً. تواصل مع إدارة تاكي.', en: 'Verification is paused right now. Contact TAKI.' },
    EXPIRY_REQUIRED: { ar: 'اكتب تاريخ انتهاء الوثيقة — فبدونه لن يصلك تنبيهٌ قبل انتهائها.', en: 'Enter the document’s expiry date — without it you get no reminder before it lapses.' },
    EXPIRY_PAST:     { ar: 'تاريخ الانتهاء مضى. جدّد وثيقتك ثم أرسل الرقم الجديد.', en: 'That expiry date has passed. Renew the document, then submit again.' },
};

/** نصُّ رمزٍ راجعٍ من دوال التاجر — و`null` لرمزٍ لا نعرفه (يُبقي المنادي بديله). */
export const submitErrorText = (code: string | undefined | null, isRTL: boolean): string | null => {
    if (!code) return null;
    const e = SUBMIT_ERRORS[code];
    return e ? (isRTL ? e.ar : e.en) : null;
};

// ═══════════════════════════════════════════════════════════════════════════
// المحوّلات — صفُّ jsonb ⇐ الشكل الذي تقرؤه الواجهة
// ═══════════════════════════════════════════════════════════════════════════
const numOrNull = (x: any): number | null => {
    const n = typeof x === 'number' ? x : parseFloat(String(x ?? ''));
    return Number.isFinite(n) ? n : null;
};

const mapDup = (d: any): DupAttempt => ({
    id: d.id,
    storeId: d.store_id,
    shop: d.shop ?? null,
    ownerName: d.owner_name ?? null,
    ownerPhone: d.owner_phone ?? null,
    docKind: d.doc_kind as DocKind,
    docNumber: d.doc_number,
    claimedName: d.claimed_name ?? null,
    heldByStoreId: d.owner_store_id ?? null,
    heldByShop: d.owner_shop ?? null,
    heldStatus: (d.owner_status ?? null) as 'approved' | 'submitted' | null,
    attempts: Number(d.attempts) || 1,
    status: (d.status || 'open') as 'open' | 'reviewed' | 'dismissed',
    adminNote: d.admin_note ?? null,
    createdAt: d.created_at,
    lastAt: d.last_at,
    decidedAt: d.decided_at ?? null,
});

const mapMyState = (d: any): MyVerification => ({
    mode: (['off', 'advisory', 'required'].includes(d?.mode) ? d.mode : 'off') as VerificationMode,
    // 🪤 `Number(null)` صفرٌ صالح — ومهلةٌ صفرٌ مهلةٌ منتهية قبل أن تبدأ (v14.92).
    slaHours: numOrNull(d?.sla_hours) ?? 24,
    verified: d?.verified === true,
    graceUntil: d?.grace_until ?? null,
    status: (d?.status || 'none') as VerificationStatus | 'none',
    docKind: (d?.doc_kind ?? null) as DocKind | null,
    docNumber: d?.doc_number ?? null,
    legalName: d?.legal_name ?? null,
    claimedName: d?.claimed_name ?? null,
    docExpiry: d?.doc_expiry ?? null,
    rejectCode: (d?.reject_code ?? null) as RejectCode | null,
    adminNote: d?.admin_note ?? null,
    submittedAt: d?.submitted_at ?? null,
    decidedAt: d?.decided_at ?? null,
    hasOpen: d?.has_open === true,
    // 🪤 غيابُ المفتاح يعني خادماً لم تصله هجرةُ v16.52 — والافتراضُ حينها
    //    «الثلاثةُ مفتوحة»، وهو ما كان السلوكَ قبلها بالضبط. والعكس (افتراضُ
    //    الإطفاء) كان يُخفي الشاشةَ كلَّها على خادمٍ سليمٍ لمجرّد تأخّر الهجرة.
    kinds: {
        cr: d?.kinds?.cr !== false,
        business_sa: d?.kinds?.business_sa !== false,
        freelance: d?.kinds?.freelance !== false,
    },
    confirmationDue: d?.confirmation_due ?? null,
});

const mapAdminRow = (r: any): AdminVerificationRow => ({
    id: r.id,
    storeId: r.store_id,
    shop: r.shop ?? null,
    ownerName: r.owner_name ?? null,
    ownerPhone: r.owner_phone ?? null,
    ownerEmail: r.owner_email ?? null,
    docKind: r.doc_kind,
    docNumber: r.doc_number,
    claimedName: r.claimed_name ?? null,
    legalName: r.legal_name ?? null,
    docExpiry: r.doc_expiry ?? null,
    status: r.status,
    rejectCode: (r.reject_code ?? null) as RejectCode | null,
    adminNote: r.admin_note ?? null,
    submittedAt: r.submitted_at,
    decidedAt: r.decided_at ?? null,
    dupNumber: r.dup_number === true,
    nameMatches: r.name_matches === true,
    docPath: r.doc_path ?? null,
});

const sameNumber = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** أهو الطلبُ نفسُه؟ يُقارَن كلُّ ما كتبه: رقمٌ واحدٌ باسمٍ صحّحه التاجرُ طلبٌ آخر. */
export const sameRegister = (a: SentRegister, b: SentRegister): boolean =>
    a.docKind === b.docKind && sameNumber(a.docNumber, b.docNumber) && a.name.trim() === b.name.trim() && (a.docExpiry || '') === (b.docExpiry || '');

/**
 * v17.56 — يضع بجانب كلّ طلبٍ مفتوحٍ ما هو معتمدٌ لمتجره. ولا يُنذَر المراجعُ بأن الرقمَ «في طلبٍ آخر» وهو رقمُ
 * المتجر نفسِه: رقمٌ معتمدٌ لمتجرٍ لا يقبله الخادمُ من غيره (`idx_ver_number` و`NUMBER_TAKEN`).
 * 🪤 وRLS تُصفّر النتيجةَ **بلا خطأ** ⇒ يُقرأ الطلبُ المفتوح نفسُه معها شاهداً (كما في `lastRevocation`).
 */
const withCurrent = async (rows: AdminVerificationRow[]): Promise<AdminVerificationRow[]> => {
    const open = rows.filter((r) => r.status === 'submitted');
    if (!open.length) return rows;
    const { data, error } = await supabase.from('store_verifications')
        .select('id,store_id,status,doc_kind,doc_number,legal_name,doc_expiry,decided_at')
        .in('store_id', open.map((r) => r.storeId)).in('status', ['submitted', 'approved']);
    if (error) { logger.warn('store_verifications (approved):', error.message); return rows; }
    const read: any[] = data || [];
    return rows.map((r) => {
        if (r.status !== 'submitted' || !read.some((x) => x.id === r.id)) return r;
        const x = read.find((v) => v.store_id === r.storeId && v.status === 'approved');
        if (!x) return { ...r, current: null };
        const current: CurrentRegister = { docKind: x.doc_kind, docNumber: String(x.doc_number), legalName: x.legal_name ?? null, docExpiry: x.doc_expiry ?? null, decidedAt: x.decided_at ?? null };
        const own = current.docKind === r.docKind && sameNumber(current.docNumber, r.docNumber);
        return { ...r, current, dupNumber: r.dupNumber && !own };
    });
};

export const verificationRepository = {
    /**
     * حالة متجري. تُفرّق ثلاثَ حالاتٍ لا اثنتين (درس `storePolicies` في v14.18):
     *  • `ok:false`            — **لم يُجب الخادم**، فلا يُقال للتاجر شيءٌ قاطع.
     *  • `ok:true, state:null` — أجاب، وهذا الحساب ليس حساب تاجر أصلاً.
     *  • `ok:true, state:{…}`  — الحالة.
     */
    myState: async (): Promise<{ ok: boolean; state?: MyVerification | null; msg?: string }> => {
        const { data, error } = await supabase.rpc('my_verification_state');
        if (error) { logger.warn('my_verification_state:', error.message); return { ok: false, msg: error.message }; }
        if (data == null) return { ok: true, state: null };
        return { ok: true, state: mapMyState(data) };
    },

    /**
     * v17.56 — ما لا تقوله `my_verification_state` (صفٌّ واحد): هل وصلت صورةُ الطلب المفتوح، وهل رُدّ لمتجرٍ ما زال موثّقاً
     * تحديثٌ ولماذا، وما كتبه فيه. تُقرأ صفوفُ المتجر نفسِه (`ver_select_own`). `undefined` = تعذّرت القراءة، فيبقى المعروض.
     */
    mySends: async (storeId: string): Promise<MySends | undefined> => {
        const { data, error } = await supabase.from('store_verifications')
            .select('id,status,doc_kind,doc_number,claimed_name,doc_expiry,doc_path,reject_code,admin_note,submitted_at')
            .eq('store_id', storeId).order('submitted_at', { ascending: false, nullsFirst: false }).limit(10);
        if (error) { logger.warn('store_verifications (own):', error.message); return undefined; }
        // 🪤 آخرُ ما بُتَّ فيه بترتيبه: وثيقةٌ انتهت أو سُحبت بعد طلبٍ مرفوض هي الأخيرة، لا المرفوضُ قبلها.
        const past = (...but: string[]): any => (data as any[] | null)?.find((r) => !['submitted', ...but].includes(r.status));
        const sent = (r: any): SentRegister => ({ docKind: r.doc_kind, docNumber: String(r.doc_number ?? ''), name: String(r.claimed_name ?? ''), docExpiry: r.doc_expiry ?? null });
        const open = (data as any[] | null)?.find((r) => r.status === 'submitted'), judged = past('withdrawn'), closed = past();
        return {
            open: open ? { ...sent(open), id: open.id, hasDoc: !!open.doc_path } : null,
            refused: !open && judged?.status === 'rejected' ? { code: judged.reject_code ?? null, note: judged.admin_note ?? null, sentAt: judged.submitted_at ?? null } : null,
            typed: ['rejected', 'withdrawn'].includes(closed?.status) ? sent(closed) : null,
        };
    },

    /**
     * إرسال طلب التوثيق. `expiry` تاريخٌ بصيغة `YYYY-MM-DD` أو `null`
     * (السجل الجديد ألغى الانتهاء، فالفراغ حالةٌ صحيحة لا نقصٌ في البيانات).
     */
    submit: async (
        kind: DocKind, number: string, legalName: string, expiry?: string | null,
    ): Promise<{ ok: boolean; id?: string; error?: string; msg?: string }> => {
        const { data, error } = await supabase.rpc('merchant_submit_verification', {
            p_kind: kind,
            p_number: number.trim(),
            p_legal_name: legalName.trim(),
            p_expiry: expiry || null,
        });
        if (error) { logger.warn('merchant_submit_verification:', error.message); return { ok: false, msg: error.message }; }
        const d: any = data || {};
        // 🪤 الردُّ jsonb لا استثناء: `ok:false` تصل بـ`error=null` من PostgREST،
        //    فمن يفحص `error` وحده يرى «نجاحاً» لطلبٍ لم يُحفظ (الأزرار الصامتة).
        if (!d.ok) return { ok: false, error: d.error || 'FAILED' };
        return { ok: true, id: d.id };
    },

    /**
     * رفعُ صورة السجل ثمّ ربطُها بالطلب — **نفسُ نمط الشكاوى المُثبَت**
     * (إنشاء ⇐ رفع ⇐ ربط)، فلا تُمسّ `merchant_submit_verification` الكبيرة
     * بمعاملٍ جديد يُنشئ حِملاً ثانياً ويُسكت المنادي (درس v14.25).
     *
     * 🪤 والمسارُ `<store_id>/<ver_id>/<uuid>.<ext>` **جزءٌ من الحماية**: سياسةُ
     *    التخزين تقرأ أوّلَ مقطعٍ منه وترفض الكتابةَ خارج مجلّد صاحبها —
     *    فالرفضُ عند الرفع لا عند القراءة. والدالّةُ تُعيد فحصَه لأن الربطَ
     *    يكتب في جدولٍ آخر.
     */
    /**
     * 🔴 المقطعُ الأوّلُ من المسار **هويّةُ الحساب** (`auth.uid()`) لا معرّفَ
     *    متجر: سياسةُ التخزين تقرأ `split_part(name,'/',1)` وتقارنه بها.
     *    وكان الاسمُ `storeId` فيدعو منادياً لاحقاً إلى تمرير معرّف المتجر —
     *    فيُرفض الرفعُ بـRLS بلا سببٍ ظاهر.
     */
    uploadDoc: async (
        ownerUid: string, verId: string, file: File,
    ): Promise<{ ok: boolean; path?: string; error?: string; full?: boolean }> => {
        const ext = file.type.split('/')[1];   // النوعُ من بايتات الملفّ (`prepareCrDoc`)
        const path = `${ownerUid}/${verId}/${newId()}.${ext}`;
        const { error } = await supabase.storage.from('verifications').upload(path, file, {
            cacheControl: '3600', upsert: false, contentType: file.type,
        });
        if (error) { logger.warn('verification doc upload:', error.message); return { ok: false, error: error.message, full: uploadQuotaReached(error) }; }
        return { ok: true, path };
    },

    /** v17.56 — صورةٌ وصلت بعد أن جُلب الطابور (للمراجع): مسارُها، و`null` = لم تصل بعد (أو تعذّرت القراءة). */
    lateDoc: async (id: string): Promise<string | null> => {
        const { data, error } = await supabase.from('store_verifications').select('doc_path').eq('id', id).limit(1);
        if (error) logger.warn('store_verifications (doc):', error.message);
        return (data as any[] | null)?.[0]?.doc_path ?? null;
    },

    /** يربط مسارَ الصورة بالطلب المفتوح. */
    setDoc: async (docPath: string): Promise<{ ok: boolean; error?: string }> => {
        const { data, error } = await supabase.rpc('merchant_set_verification_doc', { p_doc_path: docPath });
        if (error) { logger.warn('merchant_set_verification_doc:', error.message); return { ok: false, error: 'FAILED' }; }
        const d: any = data || {};
        if (!d.ok) return { ok: false, error: d.error || 'FAILED' };
        return { ok: true };
    },

    /** رابطٌ موقّتٌ لعرض المستند في لوحة الأدمن — ساعةٌ تكفي لمراجعةٍ ولا تُشارَك. */
    docUrl: async (path: string): Promise<string | null> => {
        try {
            const { data, error } = await supabase.storage.from('verifications').createSignedUrl(path, 3600);
            if (error || !data?.signedUrl) return null;
            return data.signedUrl;
        } catch { return null; }
    },

    /** ملفُّ السجل نفسُه ليُعرض داخل الصفحة، ومعه رابطُه لما لا يُرسم فيها (v17.54). `null` = تعذّر: لا رابطَ، أو لم يصل كاملاً. */
    docFile: async (path: string): Promise<{ blob: Blob; url: string } | null> => {
        const url = await verificationRepository.docUrl(path);
        if (!url) return null;
        const ac = new AbortController();   // `AbortSignal.timeout` لا يعرفها آيفون قبل 16.4
        const timer = setTimeout(() => ac.abort(), 30000);
        try {
            const res = await fetch(url, { signal: ac.signal });
            const blob = res.ok ? await res.blob() : null;
            return blob?.size ? { blob, url } : null;
        } catch { return null; } finally { clearTimeout(timer); }
    },

    /** سحبُ الطلب المفتوح قبل البتّ فيه. */
    withdraw: async (): Promise<{ ok: boolean; error?: string; msg?: string }> => {
        const { data, error } = await supabase.rpc('merchant_withdraw_verification');
        if (error) { logger.warn('merchant_withdraw_verification:', error.message); return { ok: false, msg: error.message }; }
        const d: any = data || {};
        return d.ok ? { ok: true } : { ok: false, error: d.error || 'FAILED' };
    },

    /**
     * شارةُ المشتري. مُتاحةٌ للزائر بلا حساب عمداً — وهي **الشيء الوحيد** الذي
     * يراه من هذا النظام كلّه.
     * 🪤 بوّابةُ `show_badge` **على الخادم داخل الدالّة**: لا يُضاف فحصٌ ثانٍ في
     *    الواجهة، وإلا صار للمفتاح مصدران يفترقان (درس v14.71).
     */
    isVerified: async (storeId: string): Promise<boolean> => {
        if (!storeId) return false;
        try {
            const { data, error } = await memoAsync<{ data: any; error: any }>(
                `store_is_verified:${storeId}`, 60_000,
                async () => await supabase.rpc('store_is_verified', { p_store_id: storeId }));
            if (error) { logger.warn('store_is_verified:', error.message); return false; }
            return data === true;
        } catch { return false; }
    },

    // ── الأدمن ───────────────────────────────────────────────────────────────
    /**
     * طابورُ المراجعة. `cursor` هو `submittedAt` آخر صفٍّ في الصفحة السابقة
     * (keyset على `submitted_at < cursor`) — لا OFFSET، فلا يسقط صفٌّ بين
     * صفحتين حين يصل طلبٌ جديد أثناء التصفّح (قاعدة «لا يسقط شيء»).
     * `status = null` يعني **كل** الحالات.
     */
    adminList: async (
        status: VerificationStatus | null = 'submitted',
        limit = 50,
        cursor: string | null = null,
        /** v16.30 — بحثٌ على الخادم: رقمُ الوثيقة · الجوّال · اسمُ المتجر/المالك. */
        q: string | null = null,
    ): Promise<{ ok: boolean; rows?: AdminVerificationRow[]; nextCursor?: string | null; msg?: string }> => {
        const { data, error } = await supabase.rpc('admin_list_verifications', {
            p_status: status, p_limit: limit, p_cursor: cursor, p_q: q || null,
        });
        if (error) { logger.warn('admin_list_verifications:', error.message); return { ok: false, msg: error.message }; }
        const d: any = data || {};
        if (!d.ok) return { ok: false, msg: d.error };
        const rows: AdminVerificationRow[] = (Array.isArray(d.rows) ? d.rows : []).map(mapAdminRow);
        // صفحةٌ ناقصة = لا مزيد. ومؤشّرٌ بلا صفوفٍ بعده يُعيد صفحةً فارغة لا خطأ.
        const nextCursor = rows.length === limit && rows.length > 0
            ? rows[rows.length - 1].submittedAt
            : null;
        return { ok: true, rows: await withCurrent(rows), nextCursor };
    },

    /**
     * قرارُ المراجع. `nameAck` إقرارٌ صريح بأن اسم السجل يخالف اسم المتجر:
     * بلا هذا الإقرار تردّ القاعدة `NAME_MISMATCH_UNACKED` ومعها الاسمان — فلا
     * يُعتمد اختلافُ اسمٍ بالسهو (والفاتورة تحمل الاسم المسجَّل).
     */
    adminResolve: async (p: {
        id: string;
        approve: boolean;
        legalName?: string | null;
        note?: string | null;
        rejectCode?: RejectCode | null;
        expiry?: string | null;
        nameAck?: boolean;
    }): Promise<{
        ok: boolean; approved?: boolean; error?: string;
        legalName?: string; shop?: string; status?: string; msg?: string;
    }> => {
        const { data, error } = await supabase.rpc('admin_resolve_verification', {
            p_id: p.id,
            p_approve: p.approve,
            p_legal_name: p.legalName?.trim() || null,
            p_note: p.note?.trim() || null,
            p_reject_code: p.rejectCode || null,
            p_expiry: p.expiry || null,
            p_name_ack: p.nameAck === true,
        });
        if (error) { logger.warn('admin_resolve_verification:', error.message); return { ok: false, msg: error.message }; }
        const d: any = data || {};
        if (!d.ok) {
            return {
                ok: false, error: d.error || 'FAILED',
                legalName: d.legal_name, shop: d.shop, status: d.status,
            };
        }
        return { ok: true, approved: d.approved === true };
    },

    /**
     * سحبُ توثيقٍ معتمد. يُوقف عروض المتجر الحيّة فوراً ويُخبره — والرقمُ
     * المُعاد (`pausedDeals`) هو الدليل، لا الافتراض.
     * v17.35 — و`canPublish` جوابُ بوّابة النشر نفسِها بعد السحب (`taki_publish_block`): هل يستطيع أن
     * يُعيد عروضَه بنفسه؟ وهو غائبٌ عن خادمٍ لم تصله هجرةُ v17.35 ⇒ لا يُقال فيه شيء.
     */
    adminRevoke: async (
        storeId: string, reason: string,
    ): Promise<{ ok: boolean; pausedDeals?: number; canPublish?: boolean; error?: string; msg?: string }> => {
        const { data, error } = await supabase.rpc('admin_revoke_verification', {
            p_store_id: storeId, p_reason: reason?.trim() || null,
        });
        if (error) { logger.warn('admin_revoke_verification:', error.message); return { ok: false, msg: error.message }; }
        const d: any = data || {};
        if (!d.ok) return { ok: false, error: d.error || 'FAILED' };
        return {
            ok: true, pausedDeals: Number(d.paused_deals) || 0,
            ...(typeof d.can_publish === 'boolean' ? { canPublish: d.can_publish } : {}),
        };
    },

    /**
     * v17.35 — آخرُ سحبِ توثيقٍ لهذا المتجر إن وُجد: يُعرض للمراجع على طلبٍ جديدٍ من متجرٍ سُحب
     * توثيقُه، فلا يُعتمد ثانيةً بلا علم. قراءةٌ مباشرة تأذن بها سياسةُ `ver_select_own` لصاحب
     * صلاحيّة التوثيق (ولصاحب المتجر عن متجره).
     * 🪤 تعذّرُ القراءة ليس «لا سحبَ سابق»: يعود `ok:false` فلا تقول البطاقةُ شيئاً قاطعاً. وRLS تُصفّر
     *    النتيجةَ **بلا خطأ**، فالطلبُ المفتوح نفسُه (`openId`) يُقرأ معها شاهداً: غاب ⇒ لم نقرأ شيئاً.
     */
    lastRevocation: async (
        storeId: string, openId: string,
    ): Promise<{ ok: boolean; found?: boolean; at?: string | null; note?: string | null }> => {
        const { data, error } = await supabase
            .from('store_verifications')
            .select('id,status,decided_at,admin_note')
            .eq('store_id', storeId).in('status', ['submitted', 'revoked'])
            .order('decided_at', { ascending: false, nullsFirst: true }).limit(20);
        if (error) { logger.warn('store_verifications (revoked):', error.message); return { ok: false }; }
        const rows: any[] = data || [];
        if (!rows.some((x) => x.id === openId)) return { ok: false };
        const r = rows.find((x) => x.status === 'revoked');
        if (!r) return { ok: true, found: false };
        return { ok: true, found: true, at: r.decided_at ?? null, note: r.admin_note ?? null };
    },

    /**
     * الامتيازُ الانتقاليّ: لقطةٌ مجمّدة لكل تاجرٍ قائمٍ **تلك اللحظة** يسمح له
     * بالنشر حتى `until`. لا يُشتقّ من عمودٍ يملكه التاجر (وإلا صار خانةَ نشرٍ
     * دائمة)، و`until` نصٌّ ISO.
     */
    adminOpenGrace: async (
        until: string,
    ): Promise<{ ok: boolean; stores?: number; until?: string; error?: string; msg?: string }> => {
        const { data, error } = await supabase.rpc('admin_open_verification_grace', { p_until: until });
        if (error) { logger.warn('admin_open_verification_grace:', error.message); return { ok: false, msg: error.message }; }
        const d: any = data || {};
        if (!d.ok) return { ok: false, error: d.error || 'FAILED' };
        return { ok: true, stores: Number(d.stores) || 0, until: d.until };
    },

    /** عدّادات نصف القطر — تُقرأ **قبل** كل تبديل وضع، لا بعده. */
    /**
     * v16.52 — خانةُ محاولات التكرار (أمرُ ناصر: «يأتي للأدمن تنبيهٌ في خانةٍ
     * داخل حسابه ليتحقّق»). الصفُّ واحدٌ لكلّ (متجر × نوع × رقم) وعدّادُه
     * يزيد — فلا تُغرَق الخانةُ بضغطاتٍ متكرّرة.
     */
    adminDupAttempts: async (status: 'open' | 'reviewed' | 'dismissed' | 'all' = 'open'):
        Promise<{ ok: boolean; rows?: DupAttempt[]; open?: number; msg?: string }> => {
        const { data, error } = await supabase.rpc('admin_list_dup_attempts', { p_status: status, p_limit: 200 });
        if (error) { logger.error('dup attempts', error); return { ok: false, msg: error.message }; }
        if (data?.ok !== true) return { ok: false, msg: String(data?.error || '') };
        return { ok: true, rows: (data.rows || []).map(mapDup), open: Number(data.open) || 0 };
    },

    adminResolveDup: async (id: string, action: 'reviewed' | 'dismissed' | 'open', note?: string):
        Promise<{ ok: boolean; msg?: string }> => {
        const { data, error } = await supabase.rpc('admin_resolve_dup_attempt',
            { p_id: id, p_action: action, p_note: note ?? null });
        if (error) { logger.error('resolve dup', error); return { ok: false, msg: error.message }; }
        // 🪤 `ok:false` يصل بـ`error=null` — فمن يفحص الخطأ وحده يقول «تمّ» عن لا شيء.
        if (data?.ok !== true) return { ok: false, msg: String(data?.error || '') };
        return { ok: true };
    },

    adminStats: async (): Promise<{ ok: boolean; stats?: VerificationStats; msg?: string }> => {
        const { data, error } = await supabase.rpc('admin_verification_stats');
        if (error) { logger.warn('admin_verification_stats:', error.message); return { ok: false, msg: error.message }; }
        const d: any = data || {};
        return {
            ok: true,
            stats: {
                mode: (['off', 'advisory', 'required'].includes(d.mode) ? d.mode : 'off') as VerificationMode,
                policy: d.policy || { mode: 'off', sla_hours: 24, vacation: false, show_badge: false },
                pending: Number(d.pending) || 0,
                // 🪤 `null` هنا تعني «لا طلب معلَّق» لا «صفر ساعة» — وصفرُ ساعةٍ
                //    على شاشةٍ يقرؤها ناصر يعني «كل شيء منجَز»، وهو غيرُ ما جرى.
                oldestPendingHours: numOrNull(d.oldest_pending_hours),
                approved: Number(d.approved) || 0,
                rejected30d: Number(d.rejected_30d) || 0,
                expiring30d: Number(d.expiring_30d) || 0,
                merchants: Number(d.merchants) || 0,
                wouldBlock: Number(d.would_block) || 0,
                wouldBlockLiveDeals: Number(d.would_block_live_deals) || 0,
            },
        };
    },

    /**
     * كنسةُ عروض غير الموثّقين. `dryRun = true` **يقيس ولا يلمس** — وهو
     * الافتراضي عمداً: الامتياز لا ينتهي من تلقاء نفسه، فالإيقاف قرارُ ناصر
     * بعد أن يرى الرقم، لا أثرٌ جانبيّ لتبديل وضع.
     */
    adminSweep: async (
        dryRun = true,
    ): Promise<{ ok: boolean; dryRun?: boolean; wouldPause?: number; paused?: number; msg?: string }> => {
        const { data, error } = await supabase.rpc('admin_sweep_unverified_deals', { p_dry_run: dryRun });
        if (error) { logger.warn('admin_sweep_unverified_deals:', error.message); return { ok: false, msg: error.message }; }
        const d: any = data || {};
        if (!d.ok) return { ok: false, msg: d.error };
        return {
            ok: true,
            dryRun: d.dry_run === true,
            wouldPause: d.would_pause != null ? Number(d.would_pause) || 0 : undefined,
            paused: d.paused != null ? Number(d.paused) || 0 : undefined,
        };
    },
};

// ═══════════════════════════════════════════════════════════════════════════
// واثق — سجلُّ وزارة التجارة (v15.30)
// ═══════════════════════════════════════════════════════════════════════════
/**
 * 🪤 كلُّ هذه الدوالّ تُرجع `ok:false` **بـ`error=null` من PostgREST** حين
 *    ترفض القاعدةُ الصلاحية — فمن يفحص `error` وحده يرى «نجاحاً». ولذلك
 *    يُقرأ الحقلُ `ok` من الحمولة دائماً (قاعدةُ «الأزرار الصامتة»).
 */
export interface WathqState {
    subscribed: boolean;
    env: 'production' | 'sandbox';
    last4: string | null;
    setAt: string | null;
    checkOwners: boolean;
    convertCr: boolean;
    monthlyCapSar: number;
    spentThisMonthSar: number;
    queue: Record<string, number>;
}

const mapWathqState = (d: any): WathqState => ({
    subscribed: d?.subscribed === true,
    env: d?.env === 'sandbox' ? 'sandbox' : 'production',
    last4: d?.last4 ?? null,
    setAt: d?.set_at ?? null,
    checkOwners: d?.check_owners === true,
    convertCr: d?.convert_cr === true,
    monthlyCapSar: Number(d?.monthly_cap_sar ?? 0),
    spentThisMonthSar: Number(d?.spent_this_month_sar ?? 0),
    queue: (d?.queue && typeof d.queue === 'object') ? d.queue : {},
});

export const wathqRepository = {
    state: async (): Promise<{ ok: boolean; state?: WathqState; error?: string }> => {
        const { data, error } = await supabase.rpc('admin_wathq_state');
        if (error) { logger.warn('admin_wathq_state:', error.message); return { ok: false, error: error.message }; }
        const d: any = data || {};
        if (!d.ok) return { ok: false, error: d.error || 'FAILED' };
        return { ok: true, state: mapWathqState(d) };
    },

    /** 🔴 المفتاحُ يُمرَّر ولا يُحفظ في أي حالةٍ محليّة ولا يُطبع في أي سجلّ. */
    setKey: async (key: string, env: 'production' | 'sandbox'): Promise<{ ok: boolean; error?: string }> => {
        const { data, error } = await supabase.rpc('admin_set_wathq_key', { p_key: key, p_env: env });
        if (error) { logger.warn('admin_set_wathq_key failed'); return { ok: false, error: error.message }; }
        const d: any = data || {};
        return d.ok ? { ok: true } : { ok: false, error: d.error || 'FAILED' };
    },

    setOptions: async (o: { checkOwners?: boolean; convertCr?: boolean; monthlyCap?: number }):
        Promise<{ ok: boolean; state?: WathqState; error?: string }> => {
        const { data, error } = await supabase.rpc('admin_set_wathq_options', {
            p_check_owners: o.checkOwners ?? null,
            p_convert_cr: o.convertCr ?? null,
            p_monthly_cap: o.monthlyCap ?? null,
        });
        if (error) { logger.warn('admin_set_wathq_options:', error.message); return { ok: false, error: error.message }; }
        const d: any = data || {};
        if (!d.ok) return { ok: false, error: d.error || 'FAILED' };
        return { ok: true, state: mapWathqState(d) };
    },

    /** ما قالته واثق عن طلبٍ بعينه — دليلٌ للمراجع، لا حُكمٌ نيابةً عنه. */
    registry: async (verId: string): Promise<{ ok: boolean; data?: any; error?: string }> => {
        const { data, error } = await supabase.rpc('admin_verification_registry', { p_ver_id: verId });
        if (error) { logger.warn('admin_verification_registry:', error.message); return { ok: false, error: error.message }; }
        const d: any = data || {};
        if (!d.ok) return { ok: false, error: d.error || 'FAILED' };
        return { ok: true, data: d };
    },
};
