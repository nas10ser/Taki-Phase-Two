/**
 * chatAttachments — صور داخل محادثة الطلب (v14.27)
 * ═══════════════════════════════════════════════════════════════════════════
 * قرار ناصر: المرفق يعيش **داخل محادثة الطلب** بين المشتري والتاجر، لا في
 * نموذج شكوى ولا عند الإدارة — «لا أريد لتاكي أن تتدخّل إلا في حال تصعّد
 * الموضوع».
 *
 * ولذلك المستودع `chat` **خاصّ**: لا يُفتح بعنوان مباشر مهما عُرف، وإنما
 * برابط موقّع قصير العمر يُصدره الخادم لعضو المحادثة وحده. مستودع `deals`
 * عام لأن العروض للناس — أمّا صورة منتجٍ تالف في نزاع فليست كذلك.
 */
import { supabase } from './supabaseClient';
import { logger } from '../utils/logger';
import { newId } from '../utils/newId';
import { extOf, uploadQuotaReached, type Uploaded } from '../utils/attachments';

const BUCKET = 'chat';

export const chatAttachments = {
    /**
     * يرفع صورة تحت مجلّد الباركود. المسار جزءٌ من الحماية لا تنظيمٌ فقط:
     * سياسة التخزين تقرأ الجزء الأول منه وتسأل القاعدة «هل هذا المستخدم طرفٌ
     * في هذا الحجز؟» — فملفٌ خارج مجلّد باركودك يُرفض عند الرفع لا عند القراءة.
     * والحجمُ والصيغةُ يُسأل عنهما عند الاختيار (`attachmentProblem`) ويفرضهما المستودع.
     */
    upload: async (barcode: string, file: File): Promise<Uploaded> => {
        const name = `${barcode}/${newId()}.${extOf(file)}`;
        const { error } = await supabase.storage.from(BUCKET).upload(name, file, {
            cacheControl: '31536000',
            upsert: false,
            contentType: file.type || 'image/jpeg',
        });
        if (error) {
            logger.warn('chat upload:', error.message);
            return { path: null, full: uploadQuotaReached(error) };
        }
        return { path: name, full: false };
    },

    /** رابط موقّت لعرض المرفق. ساعة تكفي لجلسة قراءة ولا تصلح للمشاركة الدائمة. */
    signedUrl: async (path: string): Promise<string | null> => {
        try {
            const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
            if (error || !data?.signedUrl) return null;
            return data.signedUrl;
        } catch { return null; }
    },
};

export default chatAttachments;
