/**
 * v17.32 — العائدُ إلى الموقع من رابط تأكيد تغيير البريد (GoTrue `verify.go`، قِيس على GoTrue حقيقيّ).
 * ═══════════════════════════════════════════════════════════════════════════
 * تغييرُ البريد يحتاج رابطين (إلى البريد الحاليّ وإلى الجديد). أوّلُ رابطٍ يُفتح **لا يُغيّر شيئاً**
 * ويعود بـ`#message=Confirmation link accepted…`، والثاني يعود بجلسةٍ و`type=email_change`.
 * وكان الأوّلُ يهبط على الصفحة بلا كلمة فيظنّ صاحبُ الحساب أن التغيير تمّ وهو معلّق.
 * 🪤 ملفٌّ مستقلٌّ صغير عمداً: يستورده `App.tsx` (حزمةُ الدخول)، و`accountEdit.ts` تُحمَّل مع «حسابي» وحدها.
 */
type Pair = readonly [ar: string, en: string];

/** ما يحمله رابطُ تأكيد تغيير البريد حين يعود إلى الموقع (GoTrue `verify.go`). */
export type EmailChangeLanding = 'half' | 'done' | null;
export const emailChangeLanding = (hash: string | null | undefined): EmailChangeLanding => {
    let p: URLSearchParams;
    try { p = new URLSearchParams(String(hash || '').replace(/^#/, '')); } catch { return null; }
    if (p.get('type') === 'email_change' && p.get('access_token')) return 'done';
    if (/^Confirmation link accepted\b/i.test(p.get('message') || '')) return 'half';
    return null;
};
export const EMAIL_CHANGE_LANDING_TEXT: Record<'half' | 'done', Pair> = {
    half: ['✅ تأكّد أحدُ الرابطين. افتح الآن الرابطَ الآخر — المرسلَ إلى بريدك الآخر — ليتغيّر بريدك في تاكي.',
        '✅ One of the two links is confirmed. Now open the other link — sent to your other address — to finish changing your TAKI email.'],
    done: ['✅ تغيّر بريدك في تاكي. ادخل بالبريد الجديد من الآن.',
        '✅ Your TAKI email has changed. Sign in with the new address from now on.'],
};

/**
 * رابطُ بريدٍ منتهٍ أو مستعمَل — لكلّ روابط GoTrue (تأكيدُ التسجيل · الاستعادة · تغييرُ البريد). قِيس: فتحُ الرابط
 * نفسِه مرّتين يعود بـ`#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired`،
 * وكانت الشاشةُ تعرض الوصفَ الإنجليزيَّ الخامّ للعربيّ («⚠️ خطأ في الرابط: Email link is invalid…»).
 */
export const isExpiredLinkHash = (hash: string | null | undefined): boolean => {
    try { return new URLSearchParams(String(hash || '').replace(/^#/, '')).get('error_code') === 'otp_expired'; } catch { return false; }
};
export const LINK_EXPIRED_TEXT: Pair = [
    '⚠️ انتهت صلاحيةُ هذا الرابط أو استُعمل من قبل. إن لم يكتمل ما طلبته فاطلب رابطاً جديداً.',
    '⚠️ This link has expired or was already used. If what you asked for did not finish, request a new link.',
];
