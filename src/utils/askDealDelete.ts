/**
 * askDealDelete — سؤالُ حذف العرض: نصٌّ واحدٌ في لوحة التاجر وصفحة متجره (v17.58)
 *
 * وصار يقول ما على العرض من طلباتٍ لم تُسلَّم: مهلةُ الاستلام صارت أيّاماً وأشهراً، فمن حذف عرضاً ظنّ أن طلباته أُغلقت معه.
 * والحذفُ لا يمسّها (قِيس في القاعدة: لا شيءَ على صفّ العرض يغيّر طلباً) — تبقى لأصحابها بموعدها في «الطلبات».
 * 🪤 والعددُ لا يُؤخّر السؤال: انقطعت القراءةُ أو طالت ⇐ يُسأل بلا عدد، ولا يُقال «لا طلبات».
 */
import { dealRepository } from '../repositories/dealRepository';
import { withTimeout } from './helpers';

const COUNT_WAIT_MS = 4000;

export const askDealDelete = async (
    dealId: string, isRTL: boolean, confirm: (message: string) => Promise<boolean>,
): Promise<boolean> => {
    const open = await withTimeout(dealRepository.openHolds(dealId), COUNT_WAIT_MS).then(rows => rows.length, () => 0);
    const about = !open ? ''
        : open === 1
            ? (isRTL
                ? 'على هذا العرض طلب لم يُسلَّم بعد. حذف العرض لا يلغيه: يبقى محجوزاً لصاحبه حتى موعده، وتجده في «الطلبات».\n\n'
                : 'One order on this deal has not been handed over yet. Deleting the deal does not cancel it: it stays reserved until its time, and you will find it under “Orders”.\n\n')
            : (isRTL
                ? `على هذا العرض طلبات لم تُسلَّم بعد، عددها ${open}. حذف العرض لا يلغيها: تبقى محجوزة لأصحابها حتى موعدها، وتجدها في «الطلبات».\n\n`
                : `${open} orders on this deal have not been handed over yet. Deleting the deal does not cancel them: they stay reserved until their time, and you will find them under “Orders”.\n\n`);
    return confirm(about + (isRTL
        ? 'هل تريد حذف هذا العرض نهائياً؟ لا يمكن التراجع عن هذه الخطوة.'
        : 'Are you sure you want to delete this deal permanently? This action cannot be undone.'));
};
