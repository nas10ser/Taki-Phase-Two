/**
 * crDoc.ts — **صورةُ السجل التجاريّ** (v17.18)
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر: «صورةٌ من السجل تُحفظ في لوحة الأدمن — **والصورةُ صغيرةٌ** كالمواقع
 * العالميّة فلا تأكل مساحةَ الخادم».
 *
 * 🪤 **والسقفُ يُقاس بعد الضغط لا قبله** (درس v14.72): صورةُ هاتفٍ ٦–١٢ م.ب
 *    تخرج من الضاغط بمئات الكيلوبايتات، وحارسٌ يقيس الخامَ يرفض صورةً عاديّة.
 * 🪤 **ومستندٌ يُقرأ لا صورةٌ تُزيَّن**: الضغطُ هنا أعرضُ وأقلُّ عدوانيّةً من
 *    الصور العاديّة — ١٦٠٠ بكسلٍ للضلع الأطول بجودة ٠٫٧٥ — فيبقى نصُّ السجل
 *    مقروءاً. (وبـ`THUMB` ٦٠٠ كان يصير غيرَ مقروء.)
 * 🪤 و`PDF` يمرّ **كما هو**: الضاغطُ يرسم على لوحةٍ فيحوّل المستندَ صورةً
 *    بيضاء. والمستودعُ يقبله، وسقفُه يحكم.
 * 🪤 **والنوعُ من بايتات الملفّ لا من اسمه** (v17.55): ملفٌّ لا يعرف المتصفّحُ امتدادَه يصل بلا نوع، فكان يمرّ ويُخزَّن صورةً
 *    وهو ليس صورة، فلا يرى المراجعُ إلّا مربّعاً مكسوراً.
 */
import { fileKind, type FileKind } from './fileKind';
import { compressImage } from './imageCompression';

/** ما يعرضه الجهازُ للاختيار: ما يُخزَّن (`FileKind`)، وصيغُ كاميرا آيفون التي تُحوَّل عند الضغط. */
export const CR_DOC_PICK = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf';

/** السقفُ الصلب — نفسُ رقم المستودع، فلا ينحرف الرقمان. */
export const CR_DOC_MAX_BYTES = 2 * 1024 * 1024;

/** ضغطُ المستند: عريضٌ ليُقرأ، صغيرٌ ليُخزَّن. */
export const CR_DOC_COMPRESS = { maxDim: 1600, quality: 0.75, skipUnderBytes: 0, minWidth: 0, strict: true };

/**
 * يُجهّز الملفَّ للرفع: يضغط الصورَ ويمرّر PDF.
 * يُرجع الملفَّ الجاهز، أو رسالةَ رفضٍ يفهمها المستخدم.
 */
export async function prepareCrDoc(
    file: File, isRTL: boolean,
): Promise<{ ok: true; file: File } | { ok: false; error: string }> {
    const L = (ar: string, en: string) => (isRTL ? ar : en);
    if (!file) return { ok: false, error: L('لم يُختَر ملف.', 'No file selected.') };

    const as = (f: File, type: string) => (f.type === type ? f : new File([f], f.name, { type }));
    let out = file, kind: FileKind | null = null;
    try {
        const given = await fileKind(file);
        out = await compressImage(given ? as(file, given) : file, CR_DOC_COMPRESS);   // وما ليس صورةً يعود منه كما هو
        kind = await fileKind(out);
    } catch { /* ملفٌّ لم يصل الجهاز (في السحابة)، أو صورةٌ تالفة: يُقال ذلك أدناه، ولا يصل المراجعَ مربّعٌ مكسور */ }
    if (!kind) {
        return { ok: false, error: L('تعذّرت قراءة هذا الملف. صوّر السجل بكاميرا جوالك، أو أرفقه ملف PDF.', 'This file could not be read. Take a photo of the certificate with your phone, or attach it as a PDF.') };
    }
    out = as(out, kind);

    if (out.size > CR_DOC_MAX_BYTES) {
        return {
            ok: false,
            error: L(
                `الملفُّ كبير (${(out.size / 1048576).toFixed(1)} م.ب) — صوّر السجلَّ بوضوحٍ أو أرفق PDF أصغر.`,
                `File too large (${(out.size / 1048576).toFixed(1)} MB) — retake the photo or attach a smaller PDF.`,
            ),
        };
    }
    return { ok: true, file: out };
}
