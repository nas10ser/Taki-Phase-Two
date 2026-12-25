import type { LocationPackage } from '../data/packages';
import type { MySubscription, SubState } from './subscription';

/**
 * ما تمنحه الإدارةُ لمتجرٍ بعينه (v17.45) — قاعدةٌ واحدة لنافذة المتجر وللوحة «عدة متاجر معاً».
 * أربعةُ أفعالٍ لا «خطط»: باقةٌ إلى يوم · أيّامٌ مجّانيّةٌ إلى يوم · إعفاءٌ دائم · إنهاءُ الباقة. وسقفُ المواقع الخاصّ
 * ليس منها: له بطاقتُه في نافذة المتجر، فلا يتغيّر سقفٌ لأن أحداً مدّد باقة.
 */
export type GrantKind = 'package' | 'free' | 'exempt' | 'end';

export interface GrantDraft {
    kind: GrantKind;
    packageId: number | null;
    /** يومٌ بتوقيت الرياض «2026-12-31»، والمنحُ يسري إلى آخره. */
    until: string;
    price: number;
    discount: number;
    notes: string;
    notify: boolean;
}

export const GRANT_KINDS: ReadonlyArray<{ kind: GrantKind; icon: string; label: string; hint: string }> = [
    { kind: 'package', icon: '📦', label: 'باقة حتى تاريخ', hint: 'تسري الباقة إلى آخر اليوم الذي تختاره ثم تنتهي، ولا تُجدَّد وحدها.' },
    { kind: 'free', icon: '🎁', label: 'أيام مجانية حتى تاريخ', hint: 'ينشر المتجر مجاناً إلى آخر اليوم الذي تختاره. وإن كانت له باقة سارية بدأت أيامه المجانية بعد نهايتها.' },
    { kind: 'exempt', icon: '🤝', label: 'معفى دائماً', hint: 'لا يُطلب منه اشتراك أبداً، حتى تغيّر أنت ذلك. ويأخذ سقف مواقع آخر باقة كانت له، وإن لم تكن له باقة بقي سقفه كما هو.' },
    { kind: 'end', icon: '⏹️', label: 'إنهاء الباقة الآن', hint: 'تنتهي باقته منا الآن وتتوقف عروضه إن كان الاشتراك ملزماً (وإن حفظت ليلاً توقّفت صباحاً). ومن اشترك من App Store أو Google Play يلغي اشتراكه من جواله، ولا نلغيه نحن.' },
];

/** حالةُ المتجر كما تُقال للمدير. */
export const SUB_STATE_AR: Record<SubState, { label: string; tone: 'ok' | 'info' | 'warn' | 'bad' | 'neutral' }> = {
    exempt: { label: 'معفى دائماً', tone: 'info' },
    paid: { label: 'باقة سارية', tone: 'ok' },
    free_all: { label: 'مجاني للجميع', tone: 'neutral' },
    waiting: { label: 'لم تبدأ أيامه', tone: 'neutral' },
    free_period: { label: 'في أيامه المجانية', tone: 'ok' },
    ended: { label: 'انتهت مدته', tone: 'bad' },
};

/** حالةٌ من الخادم، أو لا شيء: خادمٌ لم يُحدَّث لا يُرسلها، ولا تُخمَّن له. */
export const stateLabel = (s: unknown): { label: string; tone: 'ok' | 'info' | 'warn' | 'bad' | 'neutral' } | null =>
    typeof s === 'string' && Object.prototype.hasOwnProperty.call(SUB_STATE_AR, s) ? SUB_STATE_AR[s as SubState] : null;

const RIYADH_MS = 3 * 60 * 60 * 1000;
/** اليومُ بتوقيت الرياض بعد عددٍ من الأيّام: «2026-12-31». */
export const riyadhDay = (now: number, plusDays = 0): string =>
    new Date(now + RIYADH_MS + plusDays * 86400000).toISOString().slice(0, 10);

/** كم يوماً بيننا وبين تاريخ، بيوم الرياض كما تعدّه القاعدة (`days_until`): صفرٌ آخرُ يوم، والسالبُ مضى. */
export const daysUntil = (iso: string | null, now: number = Date.now()): number | null => {
    const at = iso ? Date.parse(iso) : NaN;
    return Number.isNaN(at) ? null : Math.floor((at + RIYADH_MS) / 86400000) - Math.floor((now + RIYADH_MS) / 86400000);
};

const isDay = (d: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
/** آخرُ لحظةٍ من اليوم بتوقيت الرياض. */
export const endOfRiyadhDay = (day: string): string => `${day}T23:59:59+03:00`;

export const netPrice = (d: Pick<GrantDraft, 'price' | 'discount'>): number =>
    Math.max(0, Math.round(d.price * (1 - d.discount / 100) * 100) / 100);

/**
 * باقةُ المتجر الآن كما اتُّفق عليها معه: منها يبدأ النموذج، فلا يُبدَّل سعرُه بسعر الكتالوج ولا تُقصَّر مدّتُه لأن المديرَ
 * فتح النافذةَ وضغط «احفظ». `price: null` = لا سعرَ متّفقاً عليه يُعرف (لا باقةَ منّا سارية، أو لا تُعرض له المبالغ).
 */
export interface CurrentPackage {
    packageId: number | null;
    price: number | null;
    discount: number;
    /** آخرُ يومٍ لباقتنا السارية. */
    until: string | null;
    /** أوّلُ «آخر يوم» يمنحه أيّاماً مجّانيّة: نهايةُ أيّامه الجارية، أو اليومُ التالي لنهاية حقِّه المدفوع. */
    freeFrom: string | null;
}

export const currentPackage = (s: { sub: Pick<MySubscription, 'state' | 'endsAt' | 'paidUntil'>; packageId: number | null; monthly: number | null; discount: number | null }, now = Date.now()): CurrentPackage => {
    const day = (iso: string | null, plus = 0): string | null => (iso ? riyadhDay(Date.parse(iso), plus) : null);
    // اشتراكٌ من متجر التطبيقات وحده «سارٍ» أيضاً، وباقتُنا منتهية: موعدُها هي ما يُسأل عنه، لا الحالة.
    const ours = s.sub.state === 'paid' && s.sub.paidUntil !== null && Date.parse(s.sub.paidUntil) > now;
    return {
        packageId: s.packageId,
        price: ours ? s.monthly : null,
        discount: s.discount ?? 0,
        until: ours ? day(s.sub.paidUntil) : null,
        freeFrom: s.sub.state === 'free_period' ? day(s.sub.endsAt) : s.sub.state === 'paid' ? day(s.sub.endsAt, 1) : null,
    };
};

/**
 * اختيارُ باقةٍ يملأ سعرَها ونسبتَها: ما اتُّفق عليه مع المتجر إن كانت باقتَه السارية، وإلّا ما في الكتالوج. وسعرُ
 * الكتالوج عن مدّة الباقة كلِّها، والمنحُ يُسجَّل شهريّاً.
 */
export const withPackage = (d: GrantDraft, p: LocationPackage, current?: CurrentPackage | null): GrantDraft => ({
    ...d, packageId: p.id,
    ...(current && current.packageId === p.id && current.price !== null
        ? { price: current.price, discount: current.discount }
        : { price: Math.round(((Number(p.price) || 0) * 30 / Math.max(1, p.durationDays)) * 100) / 100, discount: Number(p.discount) || 0 }),
});

/** «آخر يوم» الذي يبدأ به الحقل: ما للمتجر الآن من هذا النوع، أو ثلاثون يوماً. */
const firstDay = (kind: GrantKind, now: number, current?: CurrentPackage | null): string =>
    (kind === 'free' ? current?.freeFrom : current?.until) ?? riyadhDay(now, 30);

export const newDraft = (packages: LocationPackage[], now: number, current?: CurrentPackage | null): GrantDraft => {
    const base: GrantDraft = { kind: 'package', packageId: null, until: firstDay('package', now, current), price: 0, discount: 0, notes: '', notify: true };
    // باقتُه التي لم تعد في القائمة لا تُبدَّل بغيرها من عندنا: يختار المدير.
    const p = current && current.packageId !== null ? packages.find((x) => x.id === current.packageId) : packages.find((x) => x.active) ?? packages[0];
    return p ? withPackage(base, p, current) : base;
};

/** نوعٌ آخرُ يبدأ من يومه هو، ما لم يكتب المديرُ يوماً بيده. */
export const withKind = (d: GrantDraft, kind: GrantKind, now: number, current?: CurrentPackage | null): GrantDraft => {
    const ownDay = (['package', 'free'] as const).every((k) => firstDay(k, now, current) !== d.until);
    return { ...d, kind, until: ownDay ? d.until : firstDay(kind, now, current) };
};

/** أبقي السعرُ والنسبةُ كما في الكتالوج، أم كتب المديرُ غيرَهما؟ */
export const atCataloguePrice = (d: GrantDraft, packages: LocationPackage[]): boolean => {
    const p = packages.find((x) => x.id === d.packageId);
    if (!p) return false;
    const c = withPackage(d, p);
    return c.price === d.price && c.discount === d.discount;
};

/** لماذا لا يُحفظ — أو لا شيء. */
export const draftProblem = (d: GrantDraft, packages: LocationPackage[], now: number): string | null => {
    if (d.kind === 'exempt' || d.kind === 'end') return null;
    if (d.kind === 'package' && !packages.some((p) => p.id === d.packageId)) return 'اختر الباقة أولاً.';
    if (!isDay(d.until)) return 'اختر التاريخ.';
    if (d.until < riyadhDay(now)) return 'هذا اليوم مضى. اختر يوماً قادماً.';
    if (d.kind === 'package' && !(d.price >= 0 && d.discount >= 0 && d.discount <= 100)) return 'السعر أو النسبة غير صحيحة.';
    return null;
};

export interface GrantParams {
    p_plan: 'premium' | 'trial' | 'free';
    p_expires_at: string | null;
    p_package_id: number | null;
    /** `null` = يقرّره الخادم: ما اتُّفق عليه مع المتجر ما دامت باقتُه هذه سارية، وإلّا سعرُ الباقة. */
    p_amount: number | null;
    p_discount: number | null;
    p_notes: string | null;
    p_send_notification: boolean;
    p_max_branches: null;
}

/** `keepPrice`: لا يُرسل سعرٌ فيقرّره الخادم — يفهمه خادمٌ بلغته v17.45 وحده. */
export const grantParams = (d: GrantDraft, keepPrice = false): GrantParams => ({
    p_plan: d.kind === 'free' ? 'trial' : d.kind === 'end' ? 'free' : 'premium',
    p_expires_at: d.kind === 'package' || d.kind === 'free' ? endOfRiyadhDay(d.until) : null,
    p_package_id: d.kind === 'package' ? d.packageId : null,
    p_amount: d.kind !== 'package' ? 0 : keepPrice ? null : d.price,
    p_discount: d.kind !== 'package' ? 0 : keepPrice ? null : d.discount,
    p_notes: d.notes.trim() || null,
    // إنهاءُ الباقة تقوله رسالةُ المهمّة نفسِها؛ فلا رسالتان.
    p_send_notification: d.kind === 'end' ? false : d.notify,
    p_max_branches: null,
});

/** باقةُ متجر الإدارة نفسِه: سقفُ مواقعها بلا مقابلٍ ولا تاريخ ولا رسالة. */
export const ownStorePackage = (packageId: number): GrantParams => ({
    p_plan: 'premium', p_expires_at: null, p_package_id: packageId, p_amount: 0, p_discount: 0,
    p_notes: null, p_send_notification: false, p_max_branches: null,
});
