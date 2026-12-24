import type { AppNotification } from '../repositories/notificationRepository';
import { safeInternalPath } from './returnTo';

/**
 * أين يفتح هذا الإشعار؟ جوابٌ واحد (v17.40) لمن يضغطه في صفحة الإشعارات ولمن يضغطه
 * على شاشة جوّاله — وكان إشعارُ الجوّال يفتح صفحةَ العرض أو «حسابي» لا الطلبَ نفسَه.
 *
 * الحَكَمُ جمهورُ الإشعار (`metadata.audience`، تكتبه القاعدة) لا نوعُ الحساب: الشخصُ الواحد
 * قد يكون تاجراً ومديراً. و`null` = لا وجهةَ له (يُقرأ في القائمة).
 */
export function notificationPath(n: Pick<AppNotification, 'type' | 'metadata'>, userId: string): string | null {
    const { audience, barcode, storeId, dealId, followerId, actionUrl } = n.metadata ?? {};

    if (n.type === 'booking') {
        if (!barcode) return audience === 'admin' ? '/admin?tab=overview' : '/bookings';
        // إشعارُ الإدارة عن طلبٍ في متجر المدير نفسِه يفتح بطاقةَ الطلب عنده.
        if (audience === 'seller' || (audience === 'admin' && storeId === userId)) return `/seller?tab=orders&barcode=${barcode}`;
        if (audience === 'buyer') return `/bookings?barcode=${barcode}`;
        // الإيصالُ العامّ بالباركود: لا يقول «غير موجود» إن حُذف العرض بعد البيع.
        return `/booking/${barcode}`;
    }

    // حملةٌ أو مسابقةٌ تحمل وجهتَها: داخليّةٌ حصراً (`//host` و`/\host` يخرجان من الموقع).
    const to = safeInternalPath(typeof actionUrl === 'string' ? actionUrl : null);
    if (to) return to;
    if (n.type === 'report') return '/admin?tab=reports';
    if (dealId) return `/deal/${dealId}${barcode ? `?barcode=${barcode}` : ''}`;
    if (n.type === 'follow' || followerId) return '/profile';
    return n.type === 'marketing' ? '/' : null;
}
