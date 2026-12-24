import { supabase } from './supabaseClient';
import { logger } from '../utils/logger';

/**
 * promoPushConsent — الموافقةُ المستقلّة على دفعِ العروض إلى الجوّال (v16.65)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بندُ أبل ٤.٥.٤: لا يُستعمل الدفعُ للتسويق إلّا بموافقةٍ صريحةٍ **مستقلّة**
 *    مع إمكان السحب. وكان الدفعُ عندنا قناةً واحدة بلا مرشّحِ نوع: حملةُ
 *    `marketing` تصل على موافقةٍ نصُّها يَعِد بإشعاراتِ الطلب وحدها.
 *
 * والعلمُ في القاعدة (`users.promo_push_opt_in`) لا في المتصفّح — خلافاً
 * لمفتاح القياس: ذاك يلزمه عملٌ للزائر بلا حساب، وهذا **لا معنى له بلا حساب**
 * (لا إشعارَ لمن لا صفَّ له)، والمشغّلُ في القاعدة هو من يقرأه. فحالةٌ واحدة
 * في موضعٍ واحد، ولا مفتاحانِ يتناقضان.
 *
 * 🪤 وما تعذّرت قراءتُه يعود `null` لا «مطفأ»: المفتاحُ يقول «لا نعلم» ويعرض إعادةَ
 *    المحاولة، وبوّابةُ الموافقة لا تسأل عنه. والقاعدةُ لا تُرسل إلّا لمن وافق صراحةً.
 *
 * v17.39 — يُسأل صاحبُ الحساب مرّةً عند التسجيل أو في بوّابة الموافقة
 * (`PromoConsentCheck`)، ومفتاحُه الدائم في سياسة الخصوصية (القسم ٩).
 */

/** ما يُقال حين حُفظت الموافقةُ على الوثائق وتعذّر حفظُ جواب هذا السؤال. */
export const promoNotSavedText = (isRTL: boolean): string => (isRTL
    ? '⚠️ لم يُحفظ اختيارُك لعروض تاكي على جوّالك (شبكة). تجده في سياسة الخصوصية — القسم ٩ — وتغيّره متى شئت.'
    : '⚠️ Your choice about TAKI offers on your phone was not saved (network). You will find it in the Privacy Policy — section 9 — and can change it any time.');

/** هل وافق صاحبُ الحساب على دفعِ العروض؟ `null` لزائرٍ أو تعذّرِ قراءة. */
export const getPromoPushOptIn = async (): Promise<boolean | null> => {
    try {
        const { data, error } = await supabase.rpc('get_promo_push_opt_in');
        if (error) { logger.warn('promoPushConsent: تعذّرت القراءة:', error.message); return null; }
        if (data === null || data === undefined) return null;   // زائر
        return data === true;
    } catch (e) {
        logger.warn('promoPushConsent: تعذّرت القراءة:', (e as any)?.message || e);
        return null;
    }
};

/** يضبط الموافقة. يُرجع `true` عند الحفظ المؤكَّد وحده. */
export const setPromoPushOptIn = async (on: boolean): Promise<boolean> => {
    try {
        const { error } = await supabase.rpc('set_promo_push_opt_in', { p_on: on });
        if (error) { logger.warn('promoPushConsent: تعذّر الحفظ:', error.message); return false; }
        return true;
    } catch (e) {
        logger.warn('promoPushConsent: تعذّر الحفظ:', (e as any)?.message || e);
        return false;
    }
};
