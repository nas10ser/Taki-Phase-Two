/**
 * bookedItem — مكانُ الطلب ووقتُ وصول صاحبه كما يُقرآن في الشاشات والورق (v17.59).
 *
 * `booking.deal` ما حُجز يوم الحجز لا العرضُ كما صار (`bookedDeal` في `bookingRepository`)، فمكانُه هنا مكانُ
 * الاستلام المتّفق عليه، ولو نقل المتجرُ عرضَه بعدها.
 */
import { arCount, MINUTES } from './arPlural';
import { locLabel } from './geoLabel';
import { directionsLink } from './mapLinks';

/** `name` لمن اختار فرعاً وحدَه: المتجرُ ذو المكان الواحد لا يحتاج تسمية. و`map` لكلّ مكانٍ له موضعٌ على الخريطة. */
export const bookedPlace = (order: any, isRTL: boolean): { name: string; map: string } => {
    const places = order?.deal?.locations;
    const at = Array.isArray(places) ? places.find((l: any) => l?.id === (order.locationId || 'primary')) : undefined;
    return { name: order?.locationId ? locLabel(at, isRTL) : '', map: at ? directionsLink(at) : '' };
};

/** ما كتبه المشتري عن وصوله: `arrival` أو `20min` (الموقع) أو `20` (البوت). */
export const prepText = (value: unknown, isRTL: boolean): string => {
    if (value === 'arrival') return isRTL ? 'عند الوصول' : 'On arrival';
    const minutes = Number(String(value ?? '').replace(/[^\d]/g, ''));
    return minutes ? (isRTL ? arCount(minutes, MINUTES) : `${minutes} min`) : '';
};
