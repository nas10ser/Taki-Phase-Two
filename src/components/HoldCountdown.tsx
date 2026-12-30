/**
 * HoldCountdown — ما بقي على مهلة الطلب (v17.57)
 *
 * «09:41:07» تعدّ بالثانية حين تقصر، ومن يومين فأكثر «3 أيام و4 ساعات» ومعها موعدُ الانتهاء: مهلةُ شهرٍ كانت
 * ستُكتب «743:59:58».
 * 🪤 والنبضةُ واحدةٌ لكلّ البطاقات (`useCountdownTick`)، وهذا أصغرُ مكوّنٍ يُعاد رسمه: كانت كلُّ بطاقةٍ تشغّل مؤقّتها.
 */
import React from 'react';
import { useCountdownTick } from '../utils/useCountdownTick';
import { HOUR_MS, momentLabel, windowLabel } from '../utils/pickupWindow';

const two = (n: number): string => String(n).padStart(2, '0');

/** `gen`: بعد «خلال». */
export const timeLeftLabel = (ms: number, isRTL: boolean, gen = false): string => {
    const left = Math.max(0, ms), hours = Math.floor(left / HOUR_MS);
    if (hours >= 48) return windowLabel(hours, isRTL, gen);
    return `${two(hours)}:${two(Math.floor((left % HOUR_MS) / 60_000))}:${two(Math.floor((left % 60_000) / 1000))}`;
};

export const HoldCountdown: React.FC<{ expiry: number; isRTL: boolean }> = ({ expiry, isRTL }) => {
    useCountdownTick();
    const left = expiry - Date.now();
    const long = left >= 24 * HOUR_MS;
    return (
        <div style={{ background: 'var(--dark)', borderRadius: 16, padding: '12px 20px', marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <span style={{ color: 'rgba(255,255,255,0.82)', fontSize: '0.75rem', fontWeight: 800 }}>
                    ⏰ {isRTL ? 'ينتهي خلال:' : 'Expires in:'}
                </span>
                <span style={{ color: 'white', fontWeight: 900, ...(left >= 48 * HOUR_MS ? { fontSize: '0.95rem' } : { fontFamily: 'monospace', fontSize: '1.2rem' }) }}>
                    {timeLeftLabel(left, isRTL, true)}
                </span>
            </div>
            {long && (
                <div style={{ color: 'rgba(255,255,255,0.82)', fontSize: '0.75rem', fontWeight: 700, marginTop: 6 }}>
                    {isRTL ? 'محجوز لك حتى ' : 'Held for you until '}{momentLabel(expiry, isRTL)}
                </div>
            )}
        </div>
    );
};

export default HoldCountdown;
