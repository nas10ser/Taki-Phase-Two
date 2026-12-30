import { arCount, LOCATIONS } from './arPlural';

/**
 * سقفُ المواقع كما يُقال لصاحب المتجر — كلُّ جملةٍ عنه من هنا (v17.45).
 *
 * كانت مكتوبةً في أحد عشر موضعاً: جمعٌ خاطئ («2 مواقع») · واسمُ باقةٍ من أسماء الكود لا من الكتالوج · و«رقِّ باقتك من
 * «الاشتراك»» والمنصّةُ مجّانيّةٌ للجميع ولا باقاتَ معروضةً فيها. السقفُ سقفُ المتجر في كلّ حال، والطريقُ إلى مواقعَ
 * أكثر واحد: «اتصل بنا»، أو صفحةُ «اشتراك متجرك» حين يُفتح لها باب.
 */

const SECTION_AR = '«انشر نفس العرض في عدة مواقع»';
const SECTION_EN = '“Publish this deal at multiple locations”';

/** «موقع واحد» · «موقعان» (وبعد حرف جرّ «موقعين») · «3 مواقع» · «11 موقعاً». */
export const placesText = (n: number, isRTL: boolean, genitive = false): string =>
    isRTL ? arCount(n, LOCATIONS, genitive) : n === 1 ? 'one location' : `${n} locations`;

/**
 * السقفُ لم يصل بعد، أو تعذّرت قراءتُه. لا يُخمَّن: كان «٣» يُفترض حتى يصل الجواب، فعرضٌ منشورٌ في ستّة مواقعَ يُفتح للتعديل
 * قبل وصوله تُنزع منه ثلاثة. ⇒ لا يُمنع شيءٌ ولا يُزال ما دام مجهولاً (المقارنةُ بما لا نهايةَ له لا تتحقّق)، والقاعدةُ تقرّر
 * عند الحفظ — ولا يُكتب رقمٌ لا نعرفه.
 */
export const CAP_UNKNOWN = Infinity;

/** «2 من 3»، ومن جُهل سقفُه «2» وحدها. */
export const outOf = (used: number, cap: number, isRTL: boolean): string =>
    cap === CAP_UNKNOWN ? `${used}` : isRTL ? `${used} من ${cap}` : `${used} of ${cap}`;

/** «سقف متجرك 3 مواقع». */
export const capText = (cap: number, isRTL: boolean): string =>
    isRTL ? `سقف متجرك ${placesText(cap, true)}` : `Your store can use ${placesText(cap, false)}`;

/** سطرُ المستعمَل فوق اختيار الموقع. */
export const inUseText = (used: number, cap: number, isRTL: boolean): string => {
    if (cap === CAP_UNKNOWN) return isRTL ? `المستعمل من مواقع متجرك الآن ${used}` : `Your store locations in use now: ${used}`;
    return isRTL ? `${capText(cap, true)} • المستعمل الآن ${used}` : `${capText(cap, false)} • ${used} in use now`;
};

const moreText = (isRTL: boolean): string => isRTL
    ? 'لمواقع أكثر راسلنا من «اتصل بنا» أسفل «حسابي».'
    : 'For more locations, write to us from “Contact us” at the bottom of “Profile”.';

/**
 * عرضٌ منشورٌ في مواقعَ أكثرَ من السقف: يُصلَح من العرض نفسِه. `where`: أين صاحبُه الآن — و`opening` لمن يُفتح له
 * النموذجُ بعد الرسالة: يجد فيه أوّلَ ما يسعه سقفُه مختاراً، فيُقال له ذلك لا «أزل».
 */
export const dealOverCapText = (count: number, cap: number, where: 'form' | 'opening' | 'elsewhere', isRTL: boolean): string => {
    const head = isRTL
        ? `⚠️ هذا العرض منشور في ${placesText(count, true, true)}، و${capText(cap, true)}.`
        : `⚠️ This deal is published at ${placesText(count, false)}. ${capText(cap, false)}.`;
    const step = isRTL
        ? { form: `أزل المواقع الزائدة من قسم ${SECTION_AR} ثم احفظ.`,
            opening: `سنفتح لك صفحة التعديل، وفيها ${cap === 1 ? 'موقعه الأساسي وحده' : `أول ${placesText(cap, true, true)} منها`}. راجع اختيارك في قسم ${SECTION_AR} ثم احفظ.`,
            elsewhere: `افتح «تعديل» على العرض، وأزل المواقع الزائدة من قسم ${SECTION_AR}، ثم احفظ.` }
        : { form: `Remove the extra locations from ${SECTION_EN}, then save.`,
            opening: `We will open the edit page with only ${cap === 1 ? 'its main location' : `the first ${placesText(cap, false)}`} selected. Review your choice in ${SECTION_EN}, then save.`,
            elsewhere: `Open “Edit” on the deal, remove the extra locations from ${SECTION_EN}, then save.` };
    return `${head}\n\n${step[where]}`;
};

/** عرضٌ في موقعٍ جديد والمواقعُ مكتملة. `cap` صفرٌ = لم يقل الخادمُ كم. */
export const capFullText = (cap: number, isRTL: boolean): string => {
    if (cap === 1) {
        return isRTL
            ? `⚠️ سقف متجرك موقع واحد، وهذا العرض في موقع غير موقع منتجاتك النشطة.\n\nاختر الموقع نفسه، أو أوقف منتجات الموقع الحالي أولاً. ${moreText(true)}`
            : `⚠️ Your store can use one location, and this deal is at a different location from your active products.\n\nUse the same location, or pause the products at the current one first. ${moreText(false)}`;
    }
    return isRTL
        ? `⚠️ اكتملت مواقع متجرك${cap > 1 ? `: سقفه ${placesText(cap, true)}` : ''}.\n\nاختر موقعاً من مواقعك الحالية، أو أوقف كل منتجات أحدها ليفرغ مكانه. ${moreText(true)}`
        : `⚠️ Your store has reached its location limit${cap > 1 ? ` (${placesText(cap, false)})` : ''}.\n\nPick one of your current locations, or pause all products at one of them to free its place. ${moreText(false)}`;
};

/** فوق أزرار الحفظ: نُقل عرضٌ محفوظٌ إلى مكانٍ لا يسعه السقف، وموقعُه الأوّلُ ما زال له. */
export const placeMovedText = (cap: number, isRTL: boolean): string => isRTL
    ? `تغيّر موقع هذا العرض، ومواقع متجرك مكتملة (${placesText(cap, true)}). أبقِ موقعه كما كان، أو اختر موقعاً من مواقعك الحالية.`
    : `This offer’s location changed, and your store already uses all its locations (${placesText(cap, false)}). Keep it where it was, or pick one of your current locations.`;

/** ومثلُها لعرضٍ جديد، أو لعرضٍ لم يعد موقعُه لك. */
export const placeTakenText = (cap: number, isRTL: boolean): string => isRTL
    ? `مواقع متجرك مكتملة (${placesText(cap, true)})، والموقع المختار ليس منها. اختر موقعاً من مواقعك الحالية.`
    : `Your store already uses all its locations (${placesText(cap, false)}), and this place is not one of them. Pick one of your current locations.`;

/** ما يقوله النموذجُ حين يُنزع من العرض ما زاد على السقف. */
export const trimmedToCapText = (cap: number, isRTL: boolean): string => isRTL
    ? `⚠️ كان هذا العرض منشوراً في مواقع أكثر من سقف متجرك (${placesText(cap, true)})، فأزلنا ما زاد من قسم ${SECTION_AR}. راجع اختيارك ثم احفظ.`
    : `⚠️ This deal was published at more locations than your store can use (${placesText(cap, false)}), so we removed the extra ones from ${SECTION_EN}. Review your choice, then save.`;

/** سؤالُ من ضغط موقعاً فوق السقف داخل النموذج. */
export const askMoreInFormText = (cap: number, isRTL: boolean): string => isRTL
    ? `📍 ${capText(cap, true)} للعرض الواحد${cap === 1 ? '، وهو موقعه الأساسي' : '، وموقعه الأساسي محسوب منها'}.\n\n«موافق» يفتح «اشتراك متجرك» لتعرف كيف تزيد مواقعك، وما لم تحفظه هنا لا يبقى.\n«إلغاء» يبقيك في عرضك.`
    : `📍 ${capText(cap, false)} per deal${cap === 1 ? ', and that is its main location' : ', including its main location'}.\n\nOK opens “Your store subscription” to see how to add locations; anything you have not saved here is lost.\nCancel keeps you on your deal.`;

/** سؤالُ من حفظ موقعاً جديداً والسقفُ مكتمل. */
export const askMoreOnSaveText = (cap: number, isRTL: boolean): string => isRTL
    ? `📍 لم يُحفظ الموقع، ولم يتحرّك دبوس متجرك على الخريطة: ${cap === CAP_UNKNOWN ? 'اكتملت مواقع متجرك' : `${capText(cap, true)}، وقد اكتمل`}.\n\n«موافق» يفتح «اشتراك متجرك» لتعرف كيف تزيد مواقعك.\n«إلغاء» يبقيك هنا: احذف موقعاً من القائمة أعلاه ثم أعد الحفظ.`
    : `📍 The location was not saved and your map pin did not move. ${cap === CAP_UNKNOWN ? 'Your store has reached its location limit' : `${capText(cap, false)}, and all of it is in use`}.\n\nOK opens “Your store subscription” to see how to add locations.\nCancel keeps you here: delete a location from the list above, then save again.`;

/** إظهارُ موقعٍ على صفحة المتجر فوق السقف. */
export const displayCapText = (cap: number, isRTL: boolean): string => isRTL
    ? `${capText(cap, true)} على صفحته. أخفِ موقعاً آخر أولاً. ${moreText(true)}`
    : `${capText(cap, false)} on its page. Hide another one first. ${moreText(false)}`;
