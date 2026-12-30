/**
 * PendingOrdersBanners — بانرا الطلبات التي تنتظر التاجر (v12.69 · خرجا في v16.60)
 * ═══════════════════════════════════════════════════════════════════════════
 * البرتقاليّ للطلبات الجديدة بانتظار تأكيد الاستلام، والأزرق المخضرّ للطلبات
 * المؤكَّدة بانتظار إغلاقها بكود المشتري عند تسليمها — يبقى ظاهراً حتى
 * الإتمام فلا ينسى التاجر إغلاق الطلب. وكلاهما يقفز إلى تبويب الطلبات.
 *
 * 🪤 وخروجُهما من `SellerDashboard.tsx` لم يكن تجميلاً: الملفُّ كان **عند
 *    سقّافته بالضبط** (٥٥٠٠ سطراً في `file-size-ledger.json`)، وقاعدةُ
 *    المشروع عند رفضها «قلّص، لا ترفع السقف». فكان الثمنُ مكسباً: صار
 *    للبانرين موضعٌ واحدٌ يُقرأ في جلسة.
 *
 * 🔴 وموضعُهما **فوق بطاقة الاشتراك** (أمرُ ناصر، v16.60): ما ينتظر فعلاً
 *    من التاجر يسبق ما يُخبره عن حسابه. وكانا تحتها منذ v12.69.
 *
 * 🔴 v17.58 — والعددُ من **كلّ** طلباته القائمة لا من أوّل صفحةٍ في القائمة: كان من عنده أكثرُ من عشرين يرى «20»،
 *    ولا يُقال له إن طلباً أقدمَ منها ما زال ينتظر تأكيدَه. وصيغةُ العدد من `arPlural` (كانت «11 طلبات جديدة»).
 */
import React from 'react';
import { arCount, CONFIRMED_ORDERS, NEW_ORDERS } from '../../utils/arPlural';

interface Props {
    /** ما في الذاكرة من طلبات صاحب الحساب، بائعاً ومشترياً: وفيها كلُّ قائم (`bookingRepository.getByUser`). */
    orders: Array<{ status?: string; deal?: { storeId?: string } }>;
    storeId?: string;
    isRTL: boolean;
    /** يفتح تبويبَ الطلبات (يضبط العرضَ والمسار ويصعد لأعلى الصفحة). */
    onGoToOrders: () => void;
}

const PendingOrdersBanners: React.FC<Props> = ({ orders, storeId, isRTL, onGoToOrders }) => {
    const count = (status: string) => orders.filter(b => b.status === status && b.deal?.storeId === storeId).length;
    const pendingCount = count('pending'), ackCount = count('acknowledged');
    if (pendingCount === 0 && ackCount === 0) return null;

    const bannerStyle = (bg: string, shadow: string): React.CSSProperties => ({
        display: 'flex', alignItems: 'center', gap: 12,
        margin: '12px 16px 0',
        padding: '14px 16px',
        borderRadius: 16,
        background: bg,
        color: 'white',
        border: 'none',
        cursor: 'pointer',
        boxShadow: shadow,
        width: 'calc(100% - 32px)',
        textAlign: isRTL ? 'right' : 'left',
        fontFamily: 'inherit',
    });

    const banner = (
        key: string, bg: string, shadow: string, icon: string, title: string, hint: string,
    ) => (
        <button key={key} type="button" onClick={onGoToOrders} style={bannerStyle(bg, shadow)}>
            <span style={{ fontSize: '1.6rem', flexShrink: 0 }}>{icon}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 900, fontSize: '0.95rem' }}>{title}</div>
                <div style={{ fontSize: '0.78rem', opacity: 0.95, fontWeight: 600, marginTop: 2 }}>{hint}</div>
            </div>
            <span style={{ fontSize: '1.4rem', fontWeight: 900, flexShrink: 0 }}>{isRTL ? '‹' : '›'}</span>
        </button>
    );

    return (
        <>
            {pendingCount > 0 && banner(
                'pending',
                'linear-gradient(135deg, #f59e0b, #ef4444)', '0 6px 18px rgba(239, 68, 68, 0.35)', '🔔',
                isRTL
                    ? `لديك ${arCount(pendingCount, NEW_ORDERS)} بانتظار تأكيدك`
                    : `${pendingCount} new ${pendingCount === 1 ? 'order' : 'orders'} waiting for your confirmation`,
                isRTL ? 'اضغط لفتح قائمة الطلبات وتأكيد الاستلام' : 'Tap to open the orders list and confirm receipt',
            )}
            {ackCount > 0 && banner(
                'ack',
                'linear-gradient(135deg, #0d9488, #0369a1)', '0 6px 18px rgba(13, 148, 136, 0.35)', '📦',
                isRTL
                    ? `لديك ${arCount(ackCount, CONFIRMED_ORDERS)} بانتظار الإتمام`
                    : `${ackCount} confirmed ${ackCount === 1 ? 'order' : 'orders'} awaiting completion`,
                isRTL ? 'عند التسليم امسح كود المشتري أو اكتبه ليُغلق الطلب' : 'At handover, scan the buyer’s code or type it to close the order',
            )}
        </>
    );
};

export default PendingOrdersBanners;
