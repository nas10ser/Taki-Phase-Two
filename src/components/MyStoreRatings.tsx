/**
 * MyStoreRatings — «تقييماتي في هذا المتجر» (v16.93)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 أمرُ ناصر: «يقيّم المشتري التاجرَ مرّةً واحدة على كلّ منتج **ويستطيع
 *    الذهابَ لصفحة التاجر إذا أراد تقييمَه مرّةً أخرى أو تعديلَ تعليقه**».
 *    وهذا هو ذاك الطريق: كلُّ منتجٍ شُتري يظهر هنا — إمّا بتقييمه وزرِّ
 *    تعديل، أو بزرِّ «قيّمه» إن لم يُقيَّم بعد.
 *
 * 🪤 **ولا محرّرَ ثانٍ هنا**: الزرُّ يفتح `/deal/<id>?review=1` فيُستعمل
 *    المحرّرُ القائمُ في صفحة العرض (مع تهيئةِ النجوم والتعليق). ومحرّرٌ
 *    ثانٍ ينحرف عن الأوّل عند أوّل تعديلٍ في أحدهما — وهذا ما جعل بطاقةَ
 *    المتجر تُكتب في جدولين (فخُّ v14.72).
 *
 * 🪤 ويقرأ اسمَ المنتج من عروض المتجر المحمَّلة أصلاً في الصفحة — لا بتضمينٍ
 *    من PostgREST: أعمدةُ `deals` الثقيلة مسحوبةُ الصلاحية (`DEAL_SELECT`).
 */
import React, { useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { logger } from '../utils/logger';

interface Row { dealId: string; score: number | null; comment: string }

export const MyStoreRatings: React.FC<{
    storeId: string;
    userId: string | undefined;
    /** عروضُ هذا المتجر المحمَّلة في الصفحة — مصدرُ أسماء المنتجات. */
    names: Record<string, string>;
    isRTL: boolean;
}> = ({ storeId, userId, names, isRTL }) => {
    const [rows, setRows] = useState<Row[] | null>(null);

    useEffect(() => {
        if (!userId || !storeId) { setRows([]); return; }
        let alive = true;
        (async () => {
            const [rated, bought] = await Promise.all([
                supabase.from('ratings').select('deal_id,score,comment')
                    .eq('store_id', storeId).eq('user_id', userId).is('deleted_at', null),
                supabase.from('bookings').select('deal_id')
                    .eq('store_id', storeId).eq('user_id', userId).eq('status', 'completed'),
            ]);
            if (!alive) return;
            if (rated.error) { logger.warn('myStoreRatings:', rated.error.message); setRows([]); return; }
            const mine = new Map<string, Row>();
            for (const r of (rated.data || [])) {
                mine.set(r.deal_id, { dealId: r.deal_id, score: Number(r.score) || 0, comment: r.comment || '' });
            }
            // منتجاتٌ شُتريت ولم تُقيَّم — وهي بابُ «قيّم منتجاً آخر».
            for (const b of (bought.data || [])) {
                if (!mine.has(b.deal_id)) mine.set(b.deal_id, { dealId: b.deal_id, score: null, comment: '' });
            }
            setRows(Array.from(mine.values()));
        })();
        return () => { alive = false; };
    }, [storeId, userId]);

    if (!userId || !rows || rows.length === 0) return null;

    return (
        <div style={{
            background: 'var(--card-bg)', border: '1px solid var(--border-color)',
            borderRadius: 18, padding: 16, marginBottom: 14, direction: isRTL ? 'rtl' : 'ltr',
        }}>
            <div style={{ fontWeight: 900, fontSize: '0.95rem', marginBottom: 4, color: 'var(--text-primary)' }}>
                ⭐ {isRTL ? 'تقييماتي في هذا المتجر' : 'My ratings at this store'}
            </div>
            <div style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 10, lineHeight: 1.7 }}>
                {isRTL ? 'لكلّ منتجٍ شريتَه تقييمٌ مستقلّ — تستطيع تعديلَه أو تقييمَ منتجٍ آخر.'
                       : 'Each product you bought has its own rating — edit it, or rate another one.'}
            </div>
            {rows.map(r => (
                <div key={r.dealId} style={{
                    display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
                    padding: '9px 0', borderTop: '1px solid var(--gray-100)',
                }}>
                    <div style={{ flex: '1 1 140px', minWidth: 0 }}>
                        <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                            🏷️ {names[r.dealId] || (isRTL ? 'منتج' : 'Product')}
                        </div>
                        {r.score ? (
                            <div style={{ fontSize: '0.78rem', color: '#f59e0b', fontWeight: 700 }}>
                                {'★'.repeat(r.score)}{'☆'.repeat(5 - r.score)}
                                {r.comment ? <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}> · {r.comment.slice(0, 40)}</span> : null}
                            </div>
                        ) : (
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                                {isRTL ? 'لم تُقيّمه بعد' : 'Not rated yet'}
                            </div>
                        )}
                    </div>
                    <a href={`/deal/${r.dealId}?review=1`} style={{
                        flexShrink: 0, padding: '6px 12px', borderRadius: 999, textDecoration: 'none',
                        background: r.score ? 'var(--gray-100)' : 'var(--primary)',
                        color: r.score ? 'var(--text-primary)' : '#fff',
                        fontSize: '0.78rem', fontWeight: 800,
                    }}>
                        {r.score ? (isRTL ? '✏️ تعديل' : '✏️ Edit') : (isRTL ? '⭐ قيّمه' : '⭐ Rate it')}
                    </a>
                </div>
            ))}
        </div>
    );
};
