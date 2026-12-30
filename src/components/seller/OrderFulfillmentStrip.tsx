/**
 * OrderFulfillmentStrip — أوّلُ ما يحتاجه التاجرُ من بطاقة الطلب: توصيلٌ أم استلام، وإلى أين، ومتى حُجز، وحتى متى يبقى.
 *
 * التاجر يحتاج ثلاثة أشياء قبل أي شيء آخر: **هل هو توصيل؟** وإلى **أي عنوان**؟
 * و**كيف يصل إليه**؟ — فزرّ الخريطة يفتح ملاحة فعلية بالإحداثيات المحفوظة على
 * الطلب لحظة الحجز (لا بعنوان المشتري الحالي، فقد يغيّره بعد الحجز).
 * الإحداثيات تُفحص بـ`Number.isFinite` قبل بناء الرابط — رابطٌ يقود إلى NaN
 * أسوأ من غياب الزرّ. (v14.06، وخرج من `SellerDashboard.tsx` في v17.58)
 *
 * v17.58 — والموعدان: صارت المهلةُ أيّاماً وأشهراً، وطلبان للمنتج نفسِه — أحدُهما ينتهي غداً والآخرُ بعد شهرين — كانا
 * بطاقتين متطابقتين. 🪤 ولا يُكتب هنا رقمُ الطلب: هو ما يثبت به المشتري حضورَه.
 */
import React from 'react';
import { directionsLink } from '../../utils/mapLinks';
import { bookedPlace } from '../../utils/bookedItem';
import { telHref } from '../../utils/telHref';
import { HOUR_MS, momentLabel } from '../../utils/pickupWindow';

/** ما دون يومين مهلةٌ تُعدّ بالساعات بلا تنبيه. وما فوقهما يُنبَّه في ربعها الأخير، ويومين على الأكثر. */
const TWO_DAYS = 48 * HOUR_MS;
const ON_ITS_WAY = ['preparing', 'on_the_way', 'arrived', 'delivered'];

const Dates: React.FC<{ order: any; stage?: string; isRTL: boolean }> = ({ order, stage, isRTL }) => {
    if (order?.status !== 'pending' && order?.status !== 'acknowledged') return null;
    const booked = Number(order.bookedAt), ends = Number(order.expiryTime), left = ends - Date.now();
    // المدفوعُ وما خرج به المندوب توقّفت مهلتُه: لا موعدَ يُقال
    const timed = left > 0 && !order.paidAt && !ON_ITS_WAY.includes(stage || '');
    const soon = timed && ends - booked >= TWO_DAYS && left < Math.min(TWO_DAYS, (ends - booked) / 4);
    if (!(booked > 0) && !timed) return null;
    return (
        <div style={{
            marginBottom: 12, padding: '9px 13px', borderRadius: 12, lineHeight: 1.8, fontSize: '0.8rem', fontWeight: 700,
            color: 'var(--text-secondary)', background: soon ? 'rgba(245,158,11,0.14)' : 'var(--gray-100)',
            border: `1px solid ${soon ? 'rgba(245,158,11,0.55)' : 'var(--border-color)'}`,
        }}>
            {booked > 0 && <div>🗓 {isRTL ? 'حُجز ' : 'Booked '}{momentLabel(booked, isRTL)}</div>}
            {timed && (
                <div style={{ color: 'var(--text-primary)', fontWeight: 800 }}>
                    ⏳ {isRTL ? 'محجوز للعميل حتى ' : 'Held for the customer until '}{momentLabel(ends, isRTL)}
                    {soon && <b> · {isRTL ? 'يقترب موعده' : 'ending soon'}</b>}
                </div>
            )}
        </div>
    );
};

const Where: React.FC<{ order: any; isRTL: boolean }> = ({ order, isRTL }) => {
    const delivery = order?.fulfillment === 'delivery';
    const addr = order?.deliveryAddress || null;
    const fee = Number(order?.deliveryFee) > 0 ? Number(order.deliveryFee) : 0;
    const lat = Number(addr?.lat), lng = Number(addr?.lng);
    const hasGeo = Number.isFinite(lat) && Number.isFinite(lng);
    if (!delivery) {
        const branch = bookedPlace(order, isRTL).name;
        return (
            <div style={{
                display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12,
                padding: '9px 13px', borderRadius: 12, background: 'var(--gray-100)',
                border: '1px solid var(--border-color)',
            }}>
                <span style={{ fontSize: '1.05rem' }}>🏪</span>
                <span style={{ fontWeight: 900, fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                    {isRTL ? 'استلام من المتجر' : 'Pickup at store'}{branch && ` — ${branch}`}
                </span>
            </div>
        );
    }
    return (
        <div style={{
            marginBottom: 12, padding: '11px 14px', borderRadius: 14,
            background: 'rgba(59,130,246,0.12)', border: '1.5px solid rgba(59,130,246,0.5)',
        }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: '1.25rem', lineHeight: 1 }}>🚚</span>
                <div style={{ fontWeight: 900, fontSize: '0.92rem', color: '#1e40af' }}>
                    {isRTL ? 'توصيل إلى العميل' : 'Deliver to the customer'}
                    {fee > 0 ? (isRTL ? ` — رسوم ${fee} ر.س` : ` — fee ${fee} SAR`) : ''}
                </div>
            </div>
            <div style={{ fontWeight: 800, fontSize: '0.85rem', color: 'var(--text-primary)', marginTop: 6, lineHeight: 1.7 }}>
                📍 {[addr?.label, addr?.details, addr?.city].filter(Boolean).join(' — ') || (isRTL ? 'عنوان المشتري' : 'Buyer address')}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 9 }}>
                {hasGeo && (
                    <a href={directionsLink({ lat, lng })} target="_blank" rel="noopener noreferrer"
                        style={{ background: '#1d4ed8', color: '#fff', borderRadius: 12, padding: '9px 13px', fontWeight: 900, fontSize: '0.8rem', textDecoration: 'none' }}>
                        🗺️ {isRTL ? 'موقع التوصيل' : 'Delivery location'}
                    </a>
                )}
                {addr?.phone && (
                    <a href={telHref(addr.phone)}
                        style={{ background: 'var(--card-bg)', color: 'var(--text-primary)', border: '1px solid var(--border-color)', borderRadius: 12, padding: '9px 13px', fontWeight: 900, fontSize: '0.8rem', textDecoration: 'none' }}>
                        📞 {isRTL ? 'جوال التوصيل' : 'Delivery phone'}
                    </a>
                )}
            </div>
        </div>
    );
};

const OrderFulfillmentStrip: React.FC<{ order: any; stage?: string; isRTL: boolean }> = ({ order, stage, isRTL }) => (
    <>
        <Where order={order} isRTL={isRTL} />
        <Dates order={order} stage={stage} isRTL={isRTL} />
    </>
);

export default OrderFulfillmentStrip;
