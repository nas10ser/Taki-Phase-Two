/**
 * confirmLabels.ts — زرّا نافذة التأكيد حين لا تكفي «موافق» و«إلغاء» (v17.41).
 *
 * سؤالٌ عن إلغاء شيءٍ بزرٍّ اسمُه «إلغاء» يُقرأ معكوساً: «إلغاء الحجز؟» ثمّ [إلغاء] [موافق] — ومن ضغط «إلغاء» بقي
 * حجزُه وهو يظنّه أُلغي. فالسؤالُ الذي فعلُه الإلغاء يُسمّي زرّيه بما يقع.
 */
export interface ConfirmLabels { yes: string; no: string }

export const cancelOrderLabels = (isRTL: boolean): ConfirmLabels => isRTL
    ? { yes: 'نعم، ألغِ الطلب', no: 'لا، أبقِه' }
    : { yes: 'Yes, cancel it', no: 'No, keep it' };

/** المشتري يطلب إلغاءَ طلبٍ مدفوعٍ واسترداده: الضغطةُ تُرسل طلباً، ولا تُلغي شيئاً. */
export const refundRequestLabels = (isRTL: boolean): ConfirmLabels => isRTL
    ? { yes: 'أرسل الطلب', no: 'رجوع' }
    : { yes: 'Send request', no: 'Go back' };

/** والتاجرُ يوافق على إلغائه. */
export const approveCancelLabels = (isRTL: boolean): ConfirmLabels => isRTL
    ? { yes: 'أوافق على الإلغاء', no: 'رجوع' }
    : { yes: 'Approve cancellation', no: 'Go back' };

/** صورةٌ لم تُرفع: الضغطةُ ترفعها ثانيةً، أو يُكمل بدونها. */
export const retryPhotoLabels = (isRTL: boolean): ConfirmLabels => isRTL
    ? { yes: 'أعد المحاولة', no: 'ليس الآن' }
    : { yes: 'Try again', no: 'Not now' };
