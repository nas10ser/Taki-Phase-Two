/**
 * attachments — ما يُقبل مرفقاً في محادثة الطلب وفي الشكوى، ولماذا يُرفض (v17.41)
 * ═════════════════════════════════════════════════
 * 🔴 كانت القاعدةُ نفسُها في أربعة مواضع (الشاشتان والخدمتان) وأسبابُ الرفض في الخدمتين
 *    عربيّةً وحدها: من يستعمل الإنجليزيّة يرى «الصيغة غير مدعومة». ونموذجُ الشكوى لم يكن
 *    يفحص الصيغةَ عند الاختيار، فتُرسَل الشكوى ثمّ يقال له إن مرفقَه لم يُرفع.
 * ⇒ يُسأل السؤالُ مرّةً عند الاختيار وبلغة القارئ، والمستودعُ على الخادم هو الحدُّ الحاكم
 *   (`file_size_limit` و`allowed_mime_types` في `storage.buckets`).
 */
export const ATTACHMENT_MAX_MB = 5;

/** 🪤 heic/heif ليستا رفاهية: كاميرا آيفون تُخرجهما، وغيابُهما يرفض صورةَ هاتفٍ عاديّة بقيد الصيغة. */
const IMAGES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

export type AttachmentKind = 'image' | 'image-or-pdf';

/** سببُ رفض الملفّ بلغة القارئ، أو `null` إن صلح للرفع. */
export const attachmentProblem = (file: File, kind: AttachmentKind, isRTL: boolean): string | null => {
    if (file.size > ATTACHMENT_MAX_MB * 1024 * 1024) {
        const mb = (file.size / 1048576).toFixed(1);
        return isRTL
            ? `«${file.name}» حجمُه ${mb} ميجابايت، والحدّ ${ATTACHMENT_MAX_MB}.`
            : `"${file.name}" is ${mb} MB. The limit is ${ATTACHMENT_MAX_MB} MB.`;
    }
    const ok = kind === 'image' ? IMAGES : [...IMAGES, 'application/pdf'];   // PDF: كشفُ الحساب الذي تطلبه سياسةُ الاسترداد
    // بعض أجهزة أندرويد ترسل `type` فارغاً — تُقبل، والمستودعُ يفحص.
    if (file.type && !ok.includes(file.type)) {
        return kind === 'image'
            ? (isRTL ? `«${file.name}» صيغتُه غير مدعومة — أرسل صورة (JPG أو PNG).`
                : `"${file.name}" is not a supported format. Send an image (JPG or PNG).`)
            : (isRTL ? `«${file.name}» صيغتُه غير مدعومة — أرفق صورة أو ملف PDF.`
                : `"${file.name}" is not a supported format. Attach an image or a PDF.`);
    }
    return null;
};

/** امتدادُ الملفّ لاسمه في المستودع — من اسمه إن صلح، وإلّا فمن نوعه. */
export const extOf = (f: File): string => {
    const fromName = (f.name.split('.').pop() || '').toLowerCase();
    if (/^[a-z0-9]{2,5}$/.test(fromName)) return fromName;
    return (f.type.split('/')[1] || 'jpg').toLowerCase();
};

/**
 * v17.52 — لكلّ حسابٍ نصيبٌ ممّا يُرفع في نافذةٍ متحرّكة، والقاعدةُ تردّ ما فوقه بهذا الاسم (`storage.taki_upload_limits`).
 * وإعادةُ المحاولة في الحال لا تُصلحه، فلا تُعرض: يُقال السببُ وما يفعله صاحبُه.
 */
export const uploadQuotaReached = (error: unknown): boolean =>
    String((error as { message?: unknown } | null | undefined)?.message ?? '').includes('STORAGE_QUOTA_EXCEEDED');

export const uploadQuotaText = (isRTL: boolean): string => isRTL
    ? 'رفعتَ ملفّاتٍ كثيرةً في مدّةٍ قصيرة، فتوقّف الرفعُ من حسابك مؤقّتاً. أعد المحاولة بعد أيّام، أو راسلنا من «اتصل بنا» أسفل «حسابي».'
    : 'You have uploaded a lot of files in a short time, so uploads from your account are paused for now. Try again in a few days, or write to us from “Contact us” at the bottom of “Profile”.';

/** نتيجةُ رفع مرفق: مسارُه، أو `null` ومعه هل السببُ امتلاءُ نصيب الحساب. */
export type Uploaded = { path: string | null; full: boolean };
