/**
 * AdminSellerAnalytics — تحليلاتُ أيّ تاجرٍ بالبحث عن اسمه (v16.73)
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر: «افتح صفحةً في لوحة التحكّم فيها تحليلاتُ التجّار بنفس ما هو
 * موجودٌ في صفحة تحليلات التاجر، أبحث باسم التاجر فتظهر لي نفسُ التحليلات —
 * فلا أحتاج أن أدخل صفحةَ التاجر نفسِه».
 *
 * 🔴 **ونفسُ المكوّن حرفياً لا نسخةٌ منه**: `SellerAnalytics` يأخذ
 *    `{ myDeals, myOrders, isRTL }` خالصةً بلا سياق، فيُغذّى هنا ببيانات
 *    التاجر المختار. ونسخةٌ ثانيةٌ من حساباته كانت ستنحرف عنه عند أوّل تعديل
 *    — وهو عيبُ «الرقمُ في مكانين» المتكرّر في هذا المشروع.
 *
 * 🪤 **والنافذةُ مُعلَنةٌ في الشاشة لا مخفيّة**: `getByUser` تجلب أحدثَ
 *    `BOOKINGS_WINDOW` طلباً، فإن تجاوزها تاجرٌ فالأرقامُ تصف النافذةَ لا
 *    عمرَ المتجر. ورقمٌ بلا نطاقٍ كذبٌ مؤجَّل (درس v14.89).
 *
 * 🪤 ويُرشَّح بـ`deal.storeId`: الاستعلامُ يجلب أيضاً ما حجزه التاجرُ
 *    **كمشترٍ** (`user_id.eq`)، وإدخالُها في مبيعاته يضخّمها.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { adminService, type AdminUserRow } from '../../services/adminService';
import { bookingRepository, BOOKINGS_WINDOW } from '../../repositories/bookingRepository';
import { dealRepository } from '../../repositories/dealRepository';
import { arCount, ORDERS } from '../../utils/arPlural';
import { lazyBoundary } from '../../utils/lazyBoundary';
import { AdmSection, AdmSkeleton } from '../../components/admin/ui/AdminKit';
import type { Deal, Booking } from '../../data/mock';

// 🪤 `lazyBoundary` لا `React.lazy` خاماً: حارسُ `check-lazy-boundaries` يفرضها،
//    وهي التي تضمن حدَّ `Suspense` وحدَّ الخطأ معاً (فخُّ v14.86).
const SellerAnalytics = lazyBoundary(() => import('../../components/seller/SellerAnalytics'));

const AdminSellerAnalytics: React.FC = () => {
    const { language } = useApp();
    const isRTL = language === 'ar';
    const t = (ar: string, en: string) => (isRTL ? ar : en);

    const [query, setQuery] = useState('');
    const [debounced, setDebounced] = useState('');
    const [rows, setRows] = useState<AdminUserRow[]>([]);
    const [searching, setSearching] = useState(false);
    const [picked, setPicked] = useState<AdminUserRow | null>(null);
    const [deals, setDeals] = useState<Deal[]>([]);
    const [orders, setOrders] = useState<Booking[]>([]);
    const [loading, setLoading] = useState(false);
    const reqRef = useRef(0);

    useEffect(() => {
        const h = setTimeout(() => setDebounced(query.trim()), 350);
        return () => clearTimeout(h);
    }, [query]);

    useEffect(() => {
        let alive = true;
        (async () => {
            setSearching(true);
            try {
                const data = await adminService.searchUsers(debounced, 'seller', 25, 0);
                if (alive) setRows(Array.isArray(data) ? data : []);
            } finally { if (alive) setSearching(false); }
        })();
        return () => { alive = false; };
    }, [debounced]);

    const open = useCallback(async (s: AdminUserRow) => {
        setPicked(s);
        setLoading(true);
        // 🪤 عدّادُ طلبات: نقرتان سريعتان على تاجرين تُنهيان بترتيبٍ غير مضمون،
        //    فيُعرض تاجرٌ وبياناتُ آخر. يُقبل جوابُ آخرِ نقرةٍ وحده.
        const my = ++reqRef.current;
        try {
            const d = await dealRepository.getByStore(s.id);
            const b = await bookingRepository.getByUser(s.id, d);
            if (reqRef.current !== my) return;
            setDeals(Array.isArray(d) ? d : []);
            setOrders((Array.isArray(b) ? b : []).filter(x => x?.deal?.storeId === s.id));
        } finally { if (reqRef.current === my) setLoading(false); }
    }, []);

    const input: React.CSSProperties = {
        width: '100%', padding: '12px 14px', borderRadius: 14,
        border: '1px solid var(--border-color)', background: 'var(--body-bg)',
        color: 'var(--text-primary)', fontSize: '0.88rem', fontWeight: 700, outline: 'none',
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <AdmSection
                title={t('🔎 ابحث عن تاجر', '🔎 Find a merchant')}
                desc={t('اكتب اسم التاجر أو اسم متجره، ثم اختره لترى تحليلاته كما يراها هو.',
                            'Type a merchant or shop name, then pick one to see their analytics exactly as they see them.')}
            >
                <input
                    style={input}
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder={t('اسم التاجر أو المتجر…', 'Merchant or shop name…')}
                />
                <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {searching && !rows.length && <AdmSkeleton rows={3} />}
                    {!searching && !rows.length && (
                        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)', padding: '8px 2px' }}>
                            {debounced
                                ? t('لا تاجر يطابق بحثك.', 'No merchant matches your search.')
                                : t('لا تجّار بعد.', 'No merchants yet.')}
                        </div>
                    )}
                    {rows.map(s => {
                        const on = picked?.id === s.id;
                        return (
                            <button
                                key={s.id}
                                onClick={() => open(s)}
                                style={{
                                    textAlign: isRTL ? 'right' : 'left', padding: '11px 13px', borderRadius: 14,
                                    border: `1.5px solid ${on ? 'var(--primary)' : 'var(--border-color)'}`,
                                    background: on ? 'rgba(16,185,129,0.08)' : 'var(--card-bg)',
                                    color: 'var(--text-primary)', cursor: 'pointer', fontWeight: 800, fontSize: '0.85rem',
                                }}
                            >
                                <div>{s.shop || s.name || s.id}</div>
                                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)', marginTop: 3 }}>
                                    {s.shop && s.name && s.shop !== s.name ? `${s.name} · ` : ''}
                                    {s.is_suspended ? t('موقوف', 'suspended') : t('نشط', 'active')}
                                </div>
                            </button>
                        );
                    })}
                </div>
            </AdmSection>

            {picked && (
                <AdmSection
                    title={`📊 ${picked.shop || picked.name}`}
                    desc={t(
                        // 🪤 `arCount` لا صياغةٌ بيد: «٢٠٠ طلباً» تصحّ و«١ طلباً» لا،
                        //    وأيُّ تغييرٍ للنافذة يكسر عبارةً مصنوعةً يدوياً.
                        `نفسُ الشاشة التي يراها التاجر في لوحته. النافذة: أحدث ${arCount(BOOKINGS_WINDOW, ORDERS)}.`,
                        `The same screen the merchant sees. Window: latest ${BOOKINGS_WINDOW} orders.`)}
                >
                    {loading ? <AdmSkeleton rows={6} /> : (
                        <SellerAnalytics myDeals={deals} myOrders={orders} isRTL={isRTL} />
                    )}
                </AdmSection>
            )}
        </div>
    );
};

export default AdminSellerAnalytics;
