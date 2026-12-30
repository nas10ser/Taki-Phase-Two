import type { PlaceState } from './locationCap';
import { placeMovedText, placeTakenText } from './locationCapText';

/** ما يمنع حفظَ العرض الآن: جملتُه، وضغطةٌ تُصلحه. يُرسم فوق أزرار الحفظ مباشرةً (`DealSaveBar`). */
export interface SaveStop { text: string; fix: string; onFix: () => void }

/** مرساتا النموذج اللتان تأخذ إليهما ضغطةُ الإصلاح. */
export const PRICE_ID = 'deal-price', PLACE_ID = 'deal-place';

/** لمن ترك النموذجَ قبل أن ينتهي حفظُه: باسم عرضه، فقد يكون أمامه نموذجُ غيره. */
export const leftFormText = (name: string, fresh: boolean, why: string, isRTL: boolean): string =>
    (isRTL ? `⚠️ عرض «${name}» لم ${fresh ? 'يُضف' : 'يُحفظ تعديله'}.` : `⚠️ “${name}” was not ${fresh ? 'added' : 'saved'}.`) + '\n' + why;
/** ولم يصلنا جوابُه: قد يكون كُتب. 🪤 من قيل له «لم يُضف، أضفه من جديد» وقد أُضيف يعرض البضاعةَ نفسَها مرّتين. */
export const unheardText = (name: string, fresh: boolean, isRTL: boolean): string => (fresh
    ? (isRTL ? `⚠️ لم نتأكد أن عرض «${name}» أُضيف. ابحث عنه في «عروضي»، وأضفه من جديد إن لم تجده.` : `⚠️ We could not confirm that “${name}” was added. Look for it in “My Deals”, and add it again only if it is missing.`)
    : (isRTL ? `⚠️ عرض «${name}»: افتحه من «عروضي» وأعد الحفظ.` : `⚠️ “${name}”: open it from “My Deals” and save again.`));

export const saveStops = ({ isRTL, priceInvalid, place, cap, goTo, keepPlace }: {
    isRTL: boolean; priceInvalid: boolean; place: PlaceState; cap: number; goTo: (id: string) => void; keepPlace: () => void;
}): SaveStop[] => {
    const t = (ar: string, en: string) => (isRTL ? ar : en);
    const stops: SaveStop[] = [];
    if (priceInvalid) stops.push({ text: t('اكتب سعراً أكبر من صفر.', 'Enter a price greater than zero.'), fix: t('إلى خانة السعر', 'Go to the price'), onFix: () => goTo(PRICE_ID) });
    if (place.full) {
        stops.push(place.canKeep
            ? { text: placeMovedText(cap, isRTL), fix: `↩️ ${t('إبقاء موقع العرض كما كان', 'Keep the offer’s location as it was')}`, onFix: keepPlace }
            : { text: placeTakenText(cap, isRTL), fix: t('إلى مواقعك', 'Go to your locations'), onFix: () => goTo(PLACE_ID) });
    }
    return stops;
};
