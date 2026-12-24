import { contactCanon } from '../repositories/profileWrite';

/**
 * رابطُ الاتصال — موضعُه الوحيد، كما أن `waLink` وحدها تبني رابطَ واتساب (v17.41).
 *
 * الرقمُ المحفوظ قد يكون «966501234567» (صيغةٌ قديمة) أو بأرقامٍ عربيّةٍ أو بمسافات،
 * و`tel:966…` رقمٌ محلّيٌّ لا وجودَ له: يفتح الجوّالُ لوحةَ الاتصال فيفشل النداء.
 * وبلا رقمٍ `undefined`: وصلةٌ بلا عنوانٍ نصٌّ فحسب، لا وصلةٌ إلى الصفحة نفسِها.
 */
export const telHref = (raw: string | null | undefined): string | undefined => {
    const n = contactCanon(raw);
    return n ? `tel:${n}` : undefined;
};
