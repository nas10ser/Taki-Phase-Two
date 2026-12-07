/**
 * impersonationSession — حالةُ «الدخول كحساب آخر» كما تُقرأ من الخزنة المحلّية.
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 v11.16 بدّل الجلسةَ تبديلاً حقيقياً: بعد النداء تكون جلسةُ Supabase هي
 *    **جلسةَ الهدف**، وكلُّ قراءةٍ وكتابةٍ تُصرَّح باسمه. وهويّةُ الأدمن ورموزُه
 *    تُحفظ في `TAKI_IMPERSONATION_SESSION` ليستطيع الخروجُ استعادتَها.
 *
 * 🪤 **وكان `targetName` و`targetUserType` يُكتبان في الخزنة ويُسقَطان عند
 *    القراءة** — فلم يستطع أيُّ مكوّنٍ أن يقول «تتصفّح كـمَن»، وهذا جزءٌ من
 *    سببِ أن شريطَ الخروج لم يُبنَ أصلاً رغم أن التعليقات تُحيل إليه.
 *
 * 🪤 وملفٌّ مستقلٌّ لا سطرٌ في `AppContext`: السقّافة رفضت نموَّ ذاك الملفّ،
 *    **وهي التصميم** — قراءةُ خزنةٍ وتطهيرُ مفاتيحَ مهجورةٍ ليست مسؤوليّةَ سياق.
 */
export const IMP_KEY = 'TAKI_IMPERSONATION_SESSION';

export interface ImpersonationState {
    adminId: string;
    adminName: string;
    targetId: string;
    startedAt: string;
    targetName?: string;
    targetUserType?: string;
}

/**
 * يقرأ الحالةَ من الخزنة، ويُطهّر مفاتيحَ v11.15 المهجورة في طريقه.
 * يُرجع `null` عند الغياب أو الفساد أو منعِ المتصفّح للتخزين — ثلاثتُها
 * تعني «لا انتحالَ»، ولا فرقَ بينها عند المنادي.
 */
export const readImpersonation = (): ImpersonationState | null => {
    try {
        localStorage.removeItem('TAKI_IMPERSONATE_TARGET');   // مهجورٌ منذ v11.16
        localStorage.removeItem('TAKI_IMPERSONATE_ADMIN');
        const raw = localStorage.getItem(IMP_KEY);
        if (!raw) return null;
        const p = JSON.parse(raw);
        if (!p?.targetId) return null;
        return {
            adminId: p.adminId,
            adminName: p.adminName,
            targetId: p.targetId,
            startedAt: p.startedAt,
            targetName: p.targetName,
            targetUserType: p.targetUserType,
        };
    } catch { return null; }
};
