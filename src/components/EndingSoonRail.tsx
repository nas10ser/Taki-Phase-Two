/**
 * EndingSoonRail — «ينتهي قريباً ⏰» في الرئيسية (v16.86)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر: «العرض الذي سينتهي قريباً لم يظهر في الصفحة الرئيسية كما
 *    ذكرنا سابقاً — إذا كانت الكمّية أقلّ من ١٠ أو بقي أقلّ من يوم، مع عدّاد».
 *    وكان محقّاً: بُنيت الشارةُ والفرزُ في v16.79 ولم يُبنَ الرفُّ إطلاقاً.
 *
 * 🪤 **ولا يُنبَّض الرفُّ كلُّه كلَّ ثانية.** النبضُ داخل `<Remaining>` وحدها —
 *    عنصرٌ نصّيٌّ صغير لكلّ بطاقة — فتُعيد ثمانيةُ أسطرٍ رسمَ نفسها لا ثمانيةُ
 *    بطاقاتٍ بصورها. (والرئيسيةُ تنبض كلَّ ١٥ ثانية أصلاً، وهي بطيئةٌ جداً
 *    لعدٍّ بالثواني وسريعةٌ جداً لإعادة رسم الشبكة كلِّها.)
 *
 * 🪤 **وتخشُن وحدةُ النبض مع بُعد الموعد**: ثانيةً دون الساعة، ودقيقةً فوقها.
 *    مؤقّتٌ كلَّ ثانيةٍ على عرضٍ أمامه عشرون ساعةً إيقاظٌ بلا أثرٍ مرئيّ.
 *
 * 🪤 والسببُ يُقال كما هو: عرضٌ شحيحُ الكمّية يرى «بقي ٤» — لا عدّاداً إلى
 *    موعدٍ بعيدٍ لا علاقة له بسبب وجوده في الرفّ. وقد يجتمعان.
 */
import React, { useEffect, useState } from 'react';
import DealCard from './DealCard';
import type { Deal } from '../data/mock';
import { dealExpiryTs, fmtRemaining, isDealExpiredByTime } from '../utils/helpers';
import { ENDING_SOON_MS, lowStockLabel } from '../utils/dealBadges';

/** العدُّ وحدَه ينبض — لا البطاقة. */
const Remaining: React.FC<{ endsAt: number; isRTL: boolean }> = ({ endsAt, isRTL }) => {
    const [, setTick] = useState(0);
    const left = endsAt - Date.now();
    useEffect(() => {
        // دون الساعة: ثانية. فوقها: دقيقة.
        const every = left < 3600000 ? 1000 : 60000;
        const t = setInterval(() => setTick(n => n + 1), every);
        return () => clearInterval(t);
    }, [left < 3600000]);   // eslint-disable-line react-hooks/exhaustive-deps
    if (left <= 0) return null;
    return (
        <span style={{
            fontSize: '0.68rem', fontWeight: 900, borderRadius: 999, padding: '2px 8px',
            background: 'rgba(239,68,68,0.14)', color: '#b91c1c', whiteSpace: 'nowrap',
            fontVariantNumeric: 'tabular-nums',
        }}>
            ⏰ {fmtRemaining(left, isRTL)}
        </span>
    );
};

interface Props {
    deals: Deal[];
    isRTL: boolean;
    onOpen: (id: string) => void;
    onViewAll: () => void;
}

export const EndingSoonRail: React.FC<Props> = ({ deals, isRTL, onOpen, onViewAll }) => {
    // 🪤 ما انتهى أثناء العرض يختفي فوراً — كبقيّة الأرفف (`isDealExpiredByTime`).
    const rows = deals.filter(d => !isDealExpiredByTime(d)).slice(0, 8);
    if (rows.length === 0) return null;   // رفٌّ فارغٌ عنوانُه وعدٌ لا يُوفى

    return (
        <div style={{ padding: '10px 0 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 16px 12px' }}>
                <h2 style={{ fontSize: '1.1rem', fontWeight: 900, color: 'var(--text-primary)' }}>
                    {isRTL ? 'ينتهي قريباً ⏰' : 'Ending Soon ⏰'}
                </h2>
                <button
                    onClick={onViewAll}
                    aria-label={isRTL ? 'عرض كل ما ينتهي قريباً' : 'View all ending soon'}
                    style={{ background: 'transparent', border: 'none', color: 'var(--primary)', fontSize: '0.85rem', fontWeight: 800, padding: '6px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                    {isRTL ? 'عرض المزيد' : 'View more'} <span style={{ fontSize: '0.95rem' }}>{isRTL ? '‹' : '›'}</span>
                </button>
            </div>
            <div style={{ display: 'flex', gap: 12, padding: '0 16px 10px', overflowX: 'auto' }} className="hide-scrollbar">
                {rows.map(deal => {
                    const endsAt = dealExpiryTs(deal);
                    const timeUrgent = endsAt - Date.now() < ENDING_SOON_MS;
                    const stock = lowStockLabel(deal, isRTL);
                    return (
                        <div key={deal.id} style={{ width: 175, flexShrink: 0 }}>
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6, minHeight: 22 }}>
                                {timeUrgent && <Remaining endsAt={endsAt} isRTL={isRTL} />}
                                {stock && (
                                    <span style={{
                                        fontSize: '0.68rem', fontWeight: 900, borderRadius: 999, padding: '2px 8px',
                                        background: 'rgba(245,158,11,0.16)', color: '#b45309', whiteSpace: 'nowrap',
                                    }}>📦 {stock}</span>
                                )}
                            </div>
                            <DealCard deal={deal} onClick={onOpen} />
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default EndingSoonRail;
