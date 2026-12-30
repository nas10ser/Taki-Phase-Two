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
 * 🪤 **والنوعُ من بايتات الملفّ لا من اسمه** (v17.55): ملفٌّ لا يعرف المتصفّحُ امتدادَه يصل بلا نوع.
 * 🔴 v17.56 (أمرُ ناصر) — **وما لا يُقرأ يُقال للمدير لا للتاجر**: ملفٌّ تالفٌ أو بصيغةٍ لا يرسمها جهازُ التاجر يُرسل كما
 *    هو بلا كلمة، وشاشةُ المراجعة (`RegisterDoc`) تقول إنه لا يُعرض وتُنزّله. ولا يُردّ إلّا ما لا يمكن إرسالُه: ملفٌّ لم
 *    يصل من الجهاز، وملفٌّ فوق السقف.
 */
import { fileKind } from './fileKind';
import { compressImage } from './imageCompression';

/** ما يعرضه الجهازُ للاختيار: ما يُخزَّن (`FileKind`)، وصيغُ كاميرا آيفون التي تُحوَّل عند الضغط. */
export const CR_DOC_PICK = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf';

/** السقفُ الصلب — نفسُ رقم المستودع، فلا ينحرف الرقمان. */
export const CR_DOC_MAX_BYTES = 2 * 1024 * 1024;

/** ضغطُ المستند: عريضٌ ليُقرأ، صغيرٌ ليُخزَّن. */
export const CR_DOC_COMPRESS = { maxDim: 1600, quality: 0.75, skipUnderBytes: 0, minWidth: 0, redraw: true };

/** الملفُّ كما يُرفع، أو `null`: ملفٌّ في السحابة لم يكتمل تنزيلُه، فلا بايتاتَ فيه تُرسل. */
const ready = async (file: File): Promise<File | null> => {
    const as = (f: File, type: string) => (f.type === type ? f : new File([f], f.name, { type }));
    try {
        if (!file?.size) return null;
        const given = await fileKind(file);
        const out = await compressImage(given ? as(file, given) : file, CR_DOC_COMPRESS);   // وما لا يُرسم على هذا الجهاز يعود كما هو
        // 🪤 المستودعُ لا يقبل إلّا الأنواعَ الأربعة، فما لا نعرفه يُسمّى صورة. ولا يُخدع به المراجع: شاشتُه تقرأ البايتات لا الاسم
        return as(out, (await fileKind(out)) ?? 'image/jpeg');
    } catch { return null; }
};

/**
 * يُجهّز الملفَّ للرفع: يضغط الصورَ، ويمرّر PDF وما لا يُرسم هنا كما هما.
 * يُرجع الملفَّ الجاهز، أو ما يفعله التاجرُ حين لا يمكن إرسالُه.
 */
export async function prepareCrDoc(
    file: File, isRTL: boolean,
): Promise<{ ok: true; file: File } | { ok: false; error: string }> {
    const L = (ar: string, en: string) => (isRTL ? ar : en);
    const out = await ready(file);
    if (!out) return { ok: false, error: L('لم يصل الملف من جهازك. اختره مرة أخرى.', 'The file did not arrive from your device. Choose it again.') };
    if (out.size > CR_DOC_MAX_BYTES) {
        return {
            ok: false,
            error: L(
                `الملف كبير (${(out.size / 1048576).toFixed(1)} م.ب). أرفق لقطة شاشة للسجل، أو ملف PDF أصغر.`,
                `File too large (${(out.size / 1048576).toFixed(1)} MB). Attach a screenshot of the certificate, or a smaller PDF.`,
            ),
        };
    }
    return { ok: true, file: out };
}
