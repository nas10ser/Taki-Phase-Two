import { admCount, MERCHANTS } from './ui/adminForms';

/** ما أعاده الخادمُ بعد «نفّذ التعويض». */
export interface OutageGrant { granted: number; skipped: number; noEnd: number }

/**
 * ما وقع فعلاً: من وصله التعويض، ومن لم يصله ولماذا.
 * كانت الشاشةُ تقول «المشمولون: 11 تاجراً» ثمّ «نُفِّذ لـ7» ولا تذكر الأربعة: الأيّامُ تُضاف إلى موعد نهاية،
 * والمعفى ومن لم تبدأ أيّامُه (وكلُّ متجرٍ ما دامت تاكي مجّانيّةً للجميع) لا موعدَ له.
 */
export const outageOutcome = (kind: 'days' | 'cash', r: OutageGrant): string => {
    const lines = [r.granted > 0 ? `✅ نُفِّذ التعويض لـ${admCount(r.granted, MERCHANTS, true)}.` : '⚠️ لم يُضف شيء لأحد.'];
    if (r.noEnd > 0) {
        lines.push(`لم تُضف الأيام إلى ${admCount(r.noEnd, MERCHANTS, true)}، إذ لا موعد نهاية الآن تُضاف إليه (تاكي مجانية للجميع، أو متجر معفى دائماً، أو لم تبدأ أيامه بعد). وللتعويض في هذه الحال اختر «مبلغ».`);
    }
    if (r.skipped > 0) lines.push(`ولم يتكرّر التعويض لـ${admCount(r.skipped, MERCHANTS, true)}، إذ سبق في هذه الدفعة نفسها.`);
    if (kind === 'cash' && r.granted > 0) lines.push('المبالغ مسجّلة «مستحقة»: حوّلها ثم اختمها من السجلّ أدناه.');
    return lines.join('\n\n');
};
