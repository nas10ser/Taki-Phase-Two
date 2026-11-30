/**
 * PendingOrdersBanners — بانرا الطلبات التي تنتظر التاجر (v12.69 · خرجا في v16.60)
 * ═══════════════════════════════════════════════════════════════════════════
 * البرتقاليّ للطلبات الجديدة بانتظار تأكيد الاستلام، والأزرق المخضرّ للطلبات
 * المؤكَّدة بانتظار «إتمام الحجز» بعد تسليمها للمشتري — يبقى ظاهراً حتى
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
 * 🪤 وصياغةُ العدد هنا يدويّةٌ ثلاثيّة (واحد · اثنان · جمع) **كما كانت
 *    حرفاً بحرف** — لم تُمسّ في النقل عمداً، فالنقلُ لا يغيّر نصّاً ظاهراً.
 *    وهي ناقصةٌ لما فوق العشرة («١١ طلبات جديدة» والصوابُ «١١ طلباً
 *    جديداً»)، وعلاجُها صيغةُ `arPlural` — وذاك تغييرُ نصٍّ ظاهرٍ يُطلب وحده.
 */
import React from 'react';

interface Props {
    /** طلباتُ هذا التاجر كما تراها اللوحة. */
    orders: Array<{ status?: string }>;
    isRTL: boolean;
    /** يفتح تبويبَ الطلبات (يضبط العرضَ والمسار ويصعد لأعلى الصفحة). */
    onGoToOrders: () => void;
}

const PendingOrdersBanners: React.FC<Props> = ({ orders, isRTL, onGoToOrders }) => {
    const pendingCount = orders.filter(b => b.status === 'pending').length;
    const ackCount = orders.filter(b => b.status === 'acknowledged').length;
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
                    ? `لديك ${pendingCount} ${pendingCount === 1 ? 'طلب جديد' : pendingCount === 2 ? 'طلبان جديدان' : 'طلبات جديدة'} بانتظار تأكيدك`
                    : `${pendingCount} new ${pendingCount === 1 ? 'order' : 'orders'} waiting for your confirmation`,
                isRTL ? 'اضغط لفتح قائمة الطلبات وتأكيد الاستلام' : 'Tap to open the orders list and confirm receipt',
            )}
            {ackCount > 0 && banner(
                'ack',
                'linear-gradient(135deg, #0d9488, #0369a1)', '0 6px 18px rgba(13, 148, 136, 0.35)', '📦',
                isRTL
                    ? `لديك ${ackCount} ${ackCount === 1 ? 'طلب مؤكد' : ackCount === 2 ? 'طلبان مؤكدان' : 'طلبات مؤكدة'} بانتظار الإتمام`
                    : `${ackCount} confirmed ${ackCount === 1 ? 'order' : 'orders'} awaiting completion`,
                isRTL ? 'بعد تسليم الطلب للمشتري اضغط «إتمام الحجز» حتى يُغلق الطلب' : 'After handing over, tap “Complete booking” to close the order',
            )}
        </>
    );
};

export default PendingOrdersBanners;
