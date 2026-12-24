/**
 * pageLang — لغةُ الواجهة خارج المكوّنات، واسمٌ غائبٌ بلغة من يقرأ (v17.41)
 * ═════════════════════════════════════════════════
 * المكوّنُ يأخذ لغتَه من `useApp()`. وما يُبنى خارجه (مُحوِّلُ صفٍّ · رسالةُ خطأ · مكوّنُ
 * صنف) يقرؤها من `<html lang>`: يكتبها `AppContext` في `useLayoutEffect` قبل كلّ رسم.
 */
export const pageIsEnglish = (): boolean => {
    try { return document.documentElement.lang === 'en'; } catch { return false; }
};

/** عرضٌ لم يصل صفُّه بعد (حُذف · أو رفضته السياسة) — يُسمّى بلغة الصفحة. */
export const unnamedDeal = (): string => (pageIsEnglish() ? 'Deal' : 'عرض');

/**
 * ما تكتبه القاعدةُ أو الجلسةُ مكانَ الاسم — عربيٌّ محفوظ، فيُترجَم عند العرض وحده:
 * «مستخدم» من الملفّ المتفائل (`authListener`) ويقارن به `CompleteProfile`، و«مستخدم محذوف»
 * يكتبه تجهيلُ الحساب تحت تقييماته (`purge_expired_accounts`).
 */
const PLACEHOLDER_EN: Record<string, string> = { 'مستخدم': 'User', 'مستخدم محذوف': 'Deleted user' };

/** اسمُ شخصٍ كما يُعرض: ما كتبه هو كما هو، والبديلُ بلغة القارئ. */
export const shownName = (name: string | null | undefined, isRTL: boolean): string => {
    const n = (name || '').trim() || 'مستخدم';
    return isRTL ? n : (PLACEHOLDER_EN[n] ?? n);
};
