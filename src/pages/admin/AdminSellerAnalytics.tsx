/**
 * AdminSellerAnalytics — تحليلاتُ أيّ تاجرٍ بالبحث عن اسمه (v16.73)
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر: «افتح صفحةً في لوحة التحكّم فيها تحليلاتُ التجّار بنفس ما هو
 * موجودٌ في صفحة تحليلات التاجر، أبحث باسم التاجر فتظهر لي نفسُ التحليلات —
 * فلا أحتاج أن أدخل صفحةَ التاجر نفسِه».
 *
 * 🔴 **ونفسُ المكوّن حرفياً لا نسخةٌ منه**، والحسابُ على الخادم: `admin_store_order_stats` تنادي دالّتَي التاجر
 *    بهويّته. 🪤 وحتى v17.52 كان المكوّنُ يسأل `seller_order_stats` عن صاحب الجلسة، فقرأ المديرُ أرقامَ حسابه
 *    هو تحت اسم كلّ متجرٍ يختاره — وما جلبته هذه الشاشةُ من طلباتٍ لم يكن يقرؤه أحد.
 */
import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { adminService, type AdminStoreRow } from '../../services/adminService';
import { lazyBoundary } from '../../utils/lazyBoundary';
import { AdmSection, AdmSkeleton, AdmError } from '../../components/admin/ui/AdminKit';

// 🪤 `lazyBoundary` لا `React.lazy` خاماً: حارسُ `check-lazy-boundaries` يفرضها،
//    وهي التي تضمن حدَّ `Suspense` وحدَّ الخطأ معاً (فخُّ v14.86).
const SellerAnalytics = lazyBoundary(() => import('../../components/seller/SellerAnalytics'));

const AdminSellerAnalytics: React.FC = () => {
    const { language } = useApp();
    const isRTL = language === 'ar';
    const t = (ar: string, en: string) => (isRTL ? ar : en);

    const [query, setQuery] = useState('');
    const [debounced, setDebounced] = useState('');
    const [rows, setRows] = useState<AdminStoreRow[]>([]);
    const [searching, setSearching] = useState(false);
    const [failed, setFailed] = useState(false);
    const [retry, setRetry] = useState(0);
    const [picked, setPicked] = useState<AdminStoreRow | null>(null);

    useEffect(() => {
        const h = setTimeout(() => setDebounced(query.trim()), 350);
        return () => clearTimeout(h);
    }, [query]);

    useEffect(() => {
        let alive = true;
        (async () => {
            setSearching(true);
            try {
                const data = await adminService.listStores(debounced);
                if (alive) { setRows(data ?? []); setFailed(!data); }
            } finally { if (alive) setSearching(false); }
        })();
        return () => { alive = false; };
    }, [debounced, retry]);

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
                    {!searching && failed && (
                        <AdmError message={t('تعذّر تحميل قائمة التجّار.', 'Could not load the merchants.')} onRetry={() => setRetry(n => n + 1)} />
                    )}
                    {!searching && !failed && !rows.length && (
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
                                onClick={() => setPicked(s)}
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
                    desc={t('نفسُ الشاشة التي يراها التاجر في لوحته، محسوبةً من كل طلباته.',
                        'The same screen the merchant sees, computed from all their orders.')}
                >
                    <SellerAnalytics key={picked.id} storeId={picked.id} isRTL={isRTL} />
                </AdmSection>
            )}
        </div>
    );
};

export default AdminSellerAnalytics;
