import { useEffect, useState } from 'react';
import { verificationRepository } from '../repositories/verificationRepository';
import type { AdminVerificationRow } from '../repositories/verificationRepository';
import { retryWhenSeen } from '../utils/retryWhenSeen';

const EVERY = 5_000;
/** ما بعدها لا تكون الصورةُ «في الطريق»: إمّا وصلت أو سقط رفعُها. */
const ON_ITS_WAY = 10 * 60_000;

/**
 * v17.56 — صورةُ سجلٍّ لم تكن مع الطلب حين جُلب الطابور. الخادمُ يُخبر المديرَ لحظةَ وصول الطلب، والصورةُ تُرفع
 * بعده: فمن فتحه من الإشعار قرأ «لا صورة» وبقيت مكتوبةً بعد وصولها، وقد يرفض طلباً كاملاً.
 * يُسأل عنها عند الفتح، ثمّ كلَّ خمس ثوانٍ ما دام الطلبُ حديثاً، فيُعاد الطلبُ ومعه صورتُه. و`awaited` = ما زالت تُنتظر.
 */
export const useLateRegisterDoc = (row: AdminVerificationRow): { row: AdminVerificationRow; awaited: boolean } => {
    const [late, setLate] = useState<{ id: string; path: string | null; awaited: boolean } | null>(null);
    const { id, docPath, submittedAt } = row;
    const missing = row.docKind === 'cr' && !docPath && row.status === 'submitted';
    useEffect(() => {
        if (!missing) return undefined;
        let alive = true, stop = () => { /* لم يُحدَّد موعدٌ بعد */ };
        const ask = async (): Promise<void> => {
            const path = await verificationRepository.lateDoc(id);
            if (!alive) return;
            const awaited = !path && Date.now() - Date.parse(submittedAt ?? '') < ON_ITS_WAY;
            setLate({ id, path, awaited });
            if (awaited) stop = retryWhenSeen(() => { void ask(); }, EVERY);
        };
        void ask();
        return () => { alive = false; stop(); };
    }, [id, missing, submittedAt]);
    if (!missing || late?.id !== id) return { row, awaited: false };
    return { row: late.path ? { ...row, docPath: late.path } : row, awaited: late.awaited };
};
