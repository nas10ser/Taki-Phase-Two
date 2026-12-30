import { useApp } from '../context/AppContext';
import type { AppNotification } from '../repositories/notificationRepository';
import { verificationRepository } from '../repositories/verificationRepository';

/**
 * ما يمسّ توثيقَ هذا المتجر من إشعارات تاكي (v17.56): القرارُ والسحبُ وانتهاءُ الوثيقة تصل كلُّها إلى صاحبها وتفتح لوحتَه.
 * 🪤 ولا تُعدّ الرسالةُ العامّة: تصل كلَّ تاجرٍ في اللحظة نفسِها، فتسأل كلُّ لوحةٍ مفتوحةٍ الخادمَ معاً بلا سبب.
 */
const concerns = ({ type, metadata: m }: AppNotification): boolean =>
    type === 'system' && m?.broadcast !== true && /^\/(seller|subscription)\b/.test(String(m?.actionUrl || ''));

/** معرّفُ آخرها: من يعرض حالَ التوثيق يُعيد قراءتَه حين يتبدّل، وإلّا بقيت لوحةٌ مفتوحةٌ «قيد المراجعة» بعد القبول. */
export const useVerificationNews = (): string | undefined => useApp().notifications?.find(concerns)?.id;

let together: ReturnType<typeof verificationRepository.myState> | null = null;
/** البطاقةُ وقفلُ الأقسام يسألان في اللحظة نفسِها: سؤالٌ واحدٌ لهما، ومن يسأل بعدها يسأل من جديد. */
export const readMyState = (): ReturnType<typeof verificationRepository.myState> => {
    if (!together) {
        together = verificationRepository.myState();
        void Promise.resolve().then(() => { together = null; });
    }
    return together;
};
