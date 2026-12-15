/**
 * stuckGuard.ts — **لا زرَّ يُعطَّل خلف انتظارٍ بلا سقف** (v17.09)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 عائلةُ عطبٍ كلّفتنا رفضَ أبل، ثمّ وُجدت في مسارَي الحجز والتسجيل.
 *    `try/catch` يمسك **الخطأ** لا **التعلّق**: اتّصالٌ يُفتح ولا يردّ لا
 *    يُحلّ الوعدَ ولا يرفضه، فكلُّ زرٍّ عُطِّل قبله يبقى معطّلاً **إلى الأبد**.
 *    وهو نصُّ رفضِ أبل حرفياً: «the activity indicator spun indefinitely».
 *
 * شكلان لأن الحاجتين مختلفتان:
 *  • `settledOrTimeout` — حين يصحّ **التخلّي** عن الانتظار (طباعةٌ، قراءة).
 *  • `watchSlow` — حين **لا يصحّ** التخلّي لأن النتيجة قد تكون وقعت على
 *    الخادم (تسجيلٌ، حجز): المؤقّتُ يحرّر الواجهةَ ويُعلم المستخدم، والانتظارُ
 *    يمضي فإن عاد بنجاحٍ متأخّرٍ **لم يُرمَ**.
 *
 * 🪤 و**نتيجةٌ مجهولة لا تُسمّى فشلاً** (قاعدةُ v14.97): «تعذّر» تدفع المستخدمَ
 *    إلى إعادةٍ تُنتج حجزاً ثانياً أو حساباً ثانياً. `unknownResultText` تقول
 *    الحقيقةَ وتوجّه إلى مكان التحقّق.
 */

/** انتظارٌ بسقف. يُرجع `null` إن انقضى السقفُ قبل الجواب — ولا يرمي. */
export async function settledOrTimeout<T>(p: PromiseLike<T>, ms: number): Promise<T | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([
            Promise.resolve(p),
            new Promise<null>((res) => { timer = setTimeout(() => res(null), ms); }),
        ]);
    } finally { if (timer) clearTimeout(timer); }
}

/** يُطلق `onSlow` بعد `ms` **بلا أن يُلغي الانتظار**. يُرجع دالّةَ الإلغاء. */
export function watchSlow(ms: number, onSlow: () => void): () => void {
    const t = setTimeout(onSlow, ms);
    return () => clearTimeout(t);
}

/** نصُّ «لم يصلنا ردّ» — لا «فشل»: العمليةُ قد تكون تمّت على الخادم. */
export const unknownResultText = (isRTL: boolean, whereAr: string, whereEn: string): string =>
    isRTL
        ? `⏳ لم يصلنا ردُّ الخادم. افتح «${whereAr}» للتأكّد قبل إعادة المحاولة — قد تكون العمليةُ تمّت.`
        : `⏳ No reply from the server. Check “${whereEn}” before retrying — it may have gone through.`;
