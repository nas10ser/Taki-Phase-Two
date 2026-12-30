import type { Deal } from '../data/mock';
import { fullStock } from './dealExpiryEdit';

/** ما في خانات كلّ قسمٍ من النموذج: يُلتقط عند فتح العرض وعند حفظه. */
export interface Typed { time: string; stock: string; place: string }

/**
 * ما يُقارَن به المحفوظُ الآن ليُكتب الفرقُ وحده (v17.54).
 *
 * النموذجُ يملأ ما لم يُكتب ليحسب به: مدّةٌ فارغةٌ تُركَّب سنةً، وما نفد يُركَّب «بلا حدّ»، وعرضٌ بلا مكانٍ يُركَّب في الرياض.
 * 🪤 فمن اختار بيده «سنةً» أو «بلا حدّ» أو «الرياض» قيل له «حُفظ» ولم يُكتب شيء: اختيارُه يساوي ما رُكِّب عند الفتح. ⇒ قسمٌ لُمس
 *    يُقارَن بما في القاعدة، وما لم يُلمس يُقارَن بما رُكِّب فيبقى كما هو فيها.
 *
 * `renewed`: يبدأ العرضُ عمراً جديداً، فتُكتب مدّتُه وكمّيتُه معاً. والكمّيةُ بلغة النموذج: الكاملةُ لا المتاحة.
 */
export const baselineOf = (drawn: Deal, stored: Deal, then: Typed, now: Typed, renewed: boolean): Deal => ({
    ...drawn,
    ...(renewed && {
        expiryType: stored.expiryType, expiresInMinutes: stored.expiresInMinutes, expiryDate: stored.expiryDate,
        createdAt: stored.createdAt, startsAt: stored.startsAt,
    }),
    ...((renewed || then.stock !== now.stock) && { quantity: fullStock(stored), initialQuantity: stored.initialQuantity }),
    ...(then.place !== now.place && {
        locationId: stored.locationId, region: stored.region, city: stored.city, googleMapsLink: stored.googleMapsLink, mapLocation: stored.mapLocation,
    }),
});
