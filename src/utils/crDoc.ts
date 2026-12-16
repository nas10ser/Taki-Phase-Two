/**
 * crDoc.ts — **هويّةُ المالك وصورةُ السجل** (v17.18)
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر: «رقمُ السجل المدنيّ للتحقّق من السجل التجاريّ عند تسجيله، مع
 * صورةٍ من السجل تُحفظ في لوحة الأدمن — **والصورةُ صغيرةٌ** كالمواقع
 * العالميّة فلا تأكل مساحةَ الخادم».
 *
 * 🪤 **والسقفُ يُقاس بعد الضغط لا قبله** (درس v14.72): صورةُ هاتفٍ ٦–١٢ م.ب
 *    تخرج من الضاغط بمئات الكيلوبايتات، وحارسٌ يقيس الخامَ يرفض صورةً عاديّة.
 * 🪤 **ومستندٌ يُقرأ لا صورةٌ تُزيَّن**: الضغطُ هنا أعرضُ وأقلُّ عدوانيّةً من
 *    الصور العاديّة — ١٦٠٠ بكسلٍ للضلع الأطول بجودة ٠٫٧٥ — فيبقى نصُّ السجل
 *    مقروءاً. (وبـ`THUMB` ٦٠٠ كان يصير غيرَ مقروء.)
 * 🪤 و`PDF` يمرّ **كما هو**: الضاغطُ يرسم على لوحةٍ فيحوّل المستندَ صورةً
 *    بيضاء. والمستودعُ يقبله، وسقفُه يحكم.
 */
import { compressImage } from './imageCompression';

/** هويّةٌ سعوديّةٌ (١…) أو إقامة (٢…) — عشرةُ أرقامٍ لا غير. */
export const isValidSaudiNid = (v: string): boolean => /^[12][0-9]{9}$/.test(String(v || '').trim());

/** صيغُ ما يُقبل رفعُه — ومصدرٌ واحدٌ للواجهة والمستودع. */
export const CR_DOC_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
/** وصيغُ الكاميرا التي تصل من آيفون وتُحوَّل عند الضغط. */
export const CR_DOC_PICK = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf';

/** السقفُ الصلب — نفسُ رقم المستودع، فلا ينحرف الرقمان. */
export const CR_DOC_MAX_BYTES = 2 * 1024 * 1024;

/** ضغطُ المستند: عريضٌ ليُقرأ، صغيرٌ ليُخزَّن. */
export const CR_DOC_COMPRESS = { maxDim: 1600, quality: 0.75, skipUnderBytes: 0, minWidth: 0 };

/**
 * يُجهّز الملفَّ للرفع: يضغط الصورَ ويمرّر PDF.
 * يُرجع الملفَّ الجاهز، أو رسالةَ رفضٍ يفهمها المستخدم.
 */
export async function prepareCrDoc(
    file: File, isRTL: boolean,
): Promise<{ ok: true; file: File } | { ok: false; error: string }> {
    const L = (ar: string, en: string) => (isRTL ? ar : en);
    if (!file) return { ok: false, error: L('لم يُختَر ملف.', 'No file selected.') };

    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    let out = file;
    if (!isPdf) {
        try { out = await compressImage(file, CR_DOC_COMPRESS); }
        catch { out = file; }   // فشلُ الضغط لا يمنع الرفع — السقفُ يحكم
    }

    if (out.size > CR_DOC_MAX_BYTES) {
        return {
            ok: false,
            error: L(
                `الملفُّ كبير (${(out.size / 1048576).toFixed(1)} م.ب) — صوّر السجلَّ بوضوحٍ أو أرفق PDF أصغر.`,
                `File too large (${(out.size / 1048576).toFixed(1)} MB) — retake the photo or attach a smaller PDF.`,
            ),
        };
    }
    if (out.type && !(CR_DOC_TYPES as readonly string[]).includes(out.type)) {
        return { ok: false, error: L('الصيغةُ غير مدعومة — صورة أو PDF.', 'Unsupported format — image or PDF.') };
    }
    return { ok: true, file: out };
}
