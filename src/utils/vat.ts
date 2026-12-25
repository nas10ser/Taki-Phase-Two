/**
 * vat.ts — ضريبة القيمة المضافة السعودية (v13.30)
 *
 * المصدر الموحّد لكل حسابات الضريبة في الواجهة. الأسعار المعروضة للمستهلك في
 * السعودية يجب أن تكون شاملة الضريبة (نظام ضريبة القيمة المضافة — المادة ٥٣)،
 * لذلك أسعار العروض تُعامل «شاملة» والضريبة تُستخرج منها لا تُضاف فوقها.
 *
 * قاعدة التقريب (بدون فروقات هللة): تُقرَّب الضريبة أولاً لأقرب هللة، ثم
 * الأساس = الإجمالي − الضريبة المقرَّبة — فيبقى (الأساس + الضريبة = الإجمالي)
 * صحيحاً دائماً مهما كان الرقم.
 */

import { splitVat } from '../../shared/vatMath';

export const KSA_VAT_RATE = 15;

/** تفكيك سعر شامل إلى {أساس، ضريبة، إجمالي}. مثال: 20 ← 17.39 + 2.61 */
export const splitInclusive = (gross: number, rate: number = KSA_VAT_RATE): { base: number; vat: number; total: number } => {
    const { net, vat, total } = splitVat(gross, rate, true);
    return { base: net, vat, total };
};

/** ضريبة تُضاف فوق سعر غير شامل (اشتراك تاكي حين يختار الأدمن «تُضاف فوق السعر»). */
export const vatOnTop = (net: number, rate: number = KSA_VAT_RATE): number => splitVat(net, rate, false).vat;

/** تنسيق مبلغ بهللتين (أرقام لاتينية ثابتة للفواتير). */
export const fmtSAR = (n: number): string => (Number.isFinite(n) ? n : 0).toFixed(2);
