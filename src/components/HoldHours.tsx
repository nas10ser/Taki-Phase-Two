/**
 * HoldHours — مهلة الحجز داخل أي جملة، مقروءةً من الإعدادات لا مكتوبةً نصّاً.
 *
 * تُستعمل داخل نصوص الشروط والاسترداد والأسئلة الشائعة، وهي المكوّن الوحيد
 * الذي يُدخل الرقم في نصٍّ قانوني. فحين يضبط ناصر المهلة من لوحة المدير
 * (`platform_settings.booking_holds`) تتغيّر كل هذه الجمل معاً في اللحظة نفسها،
 * ولا يبقى وعدٌ مكتوب يخالف ما تفرضه القاعدة على الطلب فعلاً.
 *
 * `form="gen"` لصيغة المجرور العربية: «خلال ساعتين» لا «خلال ساعتان». ومن يومين فأكثر بالأيّام،
 * وموعدُ المنصّة تاريخٌ لا مدّة (v17.58).
 */
import React from 'react';
import { useApp } from '../context/AppContext';
import { liveMoment, momentLabel, windowLabel } from '../utils/pickupWindow';

export const HoldHours: React.FC<{ kind: 'pickup' | 'delivery'; form?: 'nom' | 'gen' }> = ({ kind, form = 'nom' }) => {
    const { language, platformSettings } = useApp();
    const isRTL = language === 'ar';
    const holds = platformSettings.bookingHolds;
    const until = kind === 'delivery' ? null : liveMoment(holds.pickupUntil, holds.minHours);
    if (until !== null) return <>{isRTL ? 'حتى ' : 'until '}{momentLabel(until, isRTL)}</>;
    return <>{windowLabel(kind === 'delivery' ? holds.deliveryHours : holds.pickupHours, isRTL, form === 'gen')}</>;
};

export default HoldHours;
