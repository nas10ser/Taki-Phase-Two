/**
 * AdminSellers — التجّارُ واشتراكاتُهم.
 *
 * البحثُ والترشيحُ بحالة الاشتراك، والصفُّ نفسُه يفتح نافذةَ المتجر (`SellerSubscriptionModal`). وفوق القائمة:
 * نظامُ الاشتراك للمنصّة كلِّها، وباقاتُ المواقع وأسعارُها، ومنحُ باقةٍ أو أيامٍ مجانيّةٍ لعدّة متاجر معاً.
 */

import React, { useEffect, useState, useCallback, useMemo, useRef, memo } from 'react';
import { StoreNameRequests } from '../../components/admin/StoreNameRequests';
import { adminService, AdminUserRow } from '../../services/adminService';
import { useApp } from '../../context/AppContext';
import { sponsorRepository, AdminSponsorRow } from '../../repositories/sponsorRepository';
import { useLocalStringList } from '../../hooks/useLocalStringList';
import { useAdminRecents } from '../../hooks/useAdminRecents';
import { CopyButton } from '../../components/admin/CopyButton';
import { PinButton } from '../../components/admin/PinButton';
import { ExportButton } from '../../components/admin/ExportButton';
import { SmartChip } from '../../components/admin/SmartChip';
import { admNum } from '../../components/admin/ui';
import { admCount, DAYS, ACTIVE_M, SHOWN_M } from '../../components/admin/ui';
import {
    AdmSection, AdmStat, AdmStatGrid, AdmPill,
    AdmEmpty, AdmSkeleton, AdmError, AdmButton, toneFg,
} from '../../components/admin/ui';
import type { Tone } from '../../components/admin/ui';
import PackagePricingPanel from '../../components/admin/PackagePricingPanel';
import SubscriptionModeCard from '../../components/admin/SubscriptionModeCard';
import SubscriptionPayCard from '../../components/admin/SubscriptionPayCard';
import SubscriptionBulkPanel from '../../components/admin/SubscriptionBulkPanel';
import { stateLabel } from '../../utils/subscriptionGrant';
import { daysLeft, endWord } from '../../components/admin/analystSeller';
import SponsorLayoutPanel from '../../components/admin/SponsorLayoutPanel';
import { CsvColumn } from '../../utils/csvExport';

/** المبالغُ لمن له «الأمور المالية» وحده: لا تدخل الشاشةَ ولا ملفَّها لغيره. */
const withoutMoney = (s: AdminUserRow): AdminUserRow => ({ ...s, subscription_amount: null, discount_percentage: null });

const SELLER_CSV_COLUMNS: CsvColumn<AdminUserRow>[] = [
    { header: 'المتجر',           accessor: (s) => s.shop ?? '' },
    { header: 'اسم المالك',       accessor: (s) => s.name },
    { header: 'الجوال',           accessor: (s) => s.phone ?? '' },
    { header: 'الإيميل',          accessor: (s) => s.email ?? '' },
    { header: 'الاشتراك',         accessor: (s) => stateLabel(s.sub_state)?.label ?? '' },
    { header: 'ينتهي في',         accessor: (s) => s.sub_ends_at ?? '' },
    { header: 'المبلغ الشهري',    accessor: (s) => s.subscription_amount ?? '' },
    { header: 'الخصم %',          accessor: (s) => s.discount_percentage ?? '' },
    { header: 'معلّق',            accessor: (s) => (s.is_suspended ? 'نعم' : 'لا') },
    { header: 'آخر نشاط',         accessor: (s) => s.last_active_at ?? '' },
    { header: 'تاريخ التسجيل',    accessor: (s) => s.created_at ?? '' },
    { header: 'المعرّف',           accessor: (s) => s.id },
];

type FilterTab = 'all' | 'paid' | 'free_period' | 'ended' | 'exempt' | 'suspended';

/**
 * سقف ما تحمّله هذه الشاشة دفعةً واحدة. مذكورٌ هنا مرّةً واحدة لأن كل بطاقة
 * رقمٍ في الأعلى تُعلنه في `scope` — الرقم المحسوب في المتصفّح لا يصف المنصّة.
 */
const LOADED_CAP = 200;

// 🪤 v14.89 — نافذة اشتراك التاجر استُخرجت إلى
//    `src/components/admin/SellerSubscriptionModal.tsx` (٧٣٥ سطراً):
//    هذا الملفّ كان ٢٢٢٨ سطراً، فوق حدّ ما يُقرأ في جلسة واحدة.
import { SubscriptionModal } from '../../components/admin/SellerSubscriptionModal';



// ============================================================
// Seller Row
// ============================================================
const SellerRow = memo<{
    seller: AdminUserRow;
    onEdit: (s: AdminUserRow) => void;
    pinned: boolean;
    onTogglePin: (id: string) => void;
}>(({ seller, onEdit, pinned, onTogglePin }) => {
    const expiresAt = seller.sub_ends_at ? new Date(seller.sub_ends_at) : null;
    const monthly = !seller.sub_state || seller.sub_state === 'paid' ? seller.subscription_amount ?? 0 : 0;
    const ends = { plan: seller.sub_state ?? null, expires_at: seller.sub_ends_at ?? null };
    const left = daysLeft(ends.expires_at);
    const word = endWord(ends);
    const meta = stateLabel(seller.sub_state);
    // نغمة الانتهاء: أحمرُ في الأسبوع الأخير، وكهرمانيّ في الشهر الأخير.
    const expiryTone: Tone = left === null ? 'neutral' : left < 7 ? 'bad' : left < 30 ? 'warn' : 'neutral';

    return (
        <button
            onClick={() => onEdit(seller)}
            className="adm-focusable w-full text-right p-3.5"
            style={{
                background: 'var(--adm-surface)',
                border: '1px solid var(--adm-border)',
                borderRadius: 'var(--adm-r)',
                borderInlineStartWidth: seller.is_suspended ? 4 : 1,
                borderInlineStartColor: seller.is_suspended ? 'var(--adm-bad-fg)' : 'var(--adm-border)',
                cursor: 'pointer',
            }}
        >
            <div className="flex items-center gap-3">
                <div
                    className="w-11 h-11 flex items-center justify-center text-lg font-bold flex-shrink-0"
                    style={{ borderRadius: 'var(--adm-r-sm)', background: 'var(--adm-surface-3)', color: 'var(--adm-fg-2)' }}
                    aria-hidden="true"
                >
                    {seller.shop?.[0] ?? seller.name?.[0] ?? '?'}
                </div>
                <div className="flex-1 min-w-0 text-right">
                    <div className="font-bold text-sm truncate flex items-center gap-2" style={{ color: 'var(--adm-fg)' }}>
                        {seller.shop ?? seller.name}
                        {meta && <AdmPill tone={meta.tone}>{meta.label}</AdmPill>}
                        {seller.is_suspended && <AdmPill tone="bad">🚫 معلّق</AdmPill>}
                    </div>
                    <div className="text-xs mt-1 truncate flex items-center gap-1.5" dir="ltr" style={{ color: 'var(--adm-fg-2)' }}>
                        <span>{seller.phone ?? '—'}</span>
                        {seller.phone && <CopyButton value={seller.phone} label="الجوال" size="xs" />}
                    </div>
                    {expiresAt && left !== null && (
                        <div className="text-[10px] mt-1 font-bold" style={{ color: toneFg(expiryTone) }}>
                            {word ? `${word} · ` : ''}
                            {expiresAt.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
                        </div>
                    )}
                </div>
                <div className="flex-shrink-0 text-left flex items-center gap-2">
                    {/* القاعدةُ تُرسله محسوباً لثلاثين يوماً أيّاً كانت مدّةُ الباقة، ولا مبلغَ لمن لا باقةَ ساريةً له */}
                    {monthly > 0 && <div>
                        <div className="text-base font-extrabold tabular-nums" style={{ color: 'var(--adm-fg)' }}>
                            {admNum(monthly)}
                        </div>
                        <div className="text-[10px] font-medium" style={{ color: 'var(--adm-fg-3)' }}>ر.س/شهر</div>
                        {(seller.discount_percentage ?? 0) > 0 && (
                            <div className="mt-1"><AdmPill tone="warn">خصم {seller.discount_percentage}%</AdmPill></div>
                        )}
                    </div>}
                    <PinButton pinned={pinned} onToggle={() => onTogglePin(seller.id)} />
                </div>
            </div>
        </button>
    );
});
SellerRow.displayName = 'SellerRow';


// ============================================================
// Main Component
// ============================================================
type SellerSmartFilter = 'pinned' | 'expiring_7d' | 'expiring_30d' | 'no_plan' | 'high_discount';

// ============================================================
// Sponsors box — every sponsor/advertiser in ONE place, with its own search,
// so the gold-frame accounts are instantly distinguishable among thousands of
// ordinary sellers. Each row jumps straight to that store's subscription modal.
// ============================================================
const SPONSOR_LABEL_BADGE: Record<string, string> = {
    ad: '📢 إعلان',
    sponsor: '⭐ راعٍ رسمي',
    none: '⬜ إطار فقط',
    star: '✨ نجمة بالزاوية',
};

const SponsorsBox: React.FC<{
    refreshKey: number;
    onManage: (storeId: string, name: string) => void;
}> = ({ refreshKey, onManage }) => {
    const [rows, setRows] = useState<AdminSponsorRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [retry, setRetry] = useState(0);
    const [q, setQ] = useState('');

    useEffect(() => {
        let alive = true;
        setLoading(true);
        sponsorRepository.listAll().then((r) => { if (alive) { setRows(r ?? []); setFailed(!r); setLoading(false); } });
        return () => { alive = false; };
    }, [refreshKey, retry]);

    const filtered = useMemo(() => {
        const term = q.trim().toLowerCase();
        if (!term) return rows;
        return rows.filter((r) =>
            (r.storeName || '').toLowerCase().includes(term) || (r.shop || '').toLowerCase().includes(term));
    }, [rows, q]);

    const activeCount = rows.filter((r) => r.isActive).length;

    return (
        <AdmSection
            icon="🌟"
            title="الرعاة والمعلنون"
            desc="المتاجر التي تظهر عروضها بإطار ذهبي. «إدارة» تفتح بطاقة اشتراك المتجر نفسه، فالرعاية تُضبط من هناك."
            collapsible
            defaultOpen={false}
            badge={failed ? undefined : { text: admCount(activeCount, ACTIVE_M), tone: activeCount > 0 ? 'ok' : 'neutral' }}
        >
            <div className="space-y-2">
                <input
                    type="search"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="🔍 ابحث باسم المتجر الراعي..."
                    aria-label="بحث في الرعاة"
                    className="adm-focusable w-full px-3 py-2.5 text-sm outline-none"
                    style={{ background: 'var(--adm-surface-2)', border: '1px solid var(--adm-border)', borderRadius: 'var(--adm-r-sm)', color: 'var(--adm-fg)' }}
                />
                {loading ? (
                    <AdmSkeleton rows={3} height={58} />
                ) : failed ? (
                    <AdmError message="تعذّر تحميل قائمة الرعاة." onRetry={() => setRetry((n) => n + 1)} />
                ) : filtered.length === 0 ? (
                    <AdmEmpty
                        icon="🌟"
                        title={rows.length === 0 ? 'لا رعاة بعد' : 'لا نتيجة مطابقة'}
                        hint={rows.length === 0
                            ? 'الرعاية تُفعَّل من بطاقة التاجر نفسه: افتح متجره من «قائمة المتاجر» بالأسفل ثم بدّل مفتاح «راعٍ رسمي».'
                            : 'جرّب اسماً أقصر — البحث هنا على الرعاة المحمّلين فقط.'}
                    />
                ) : (
                    <div className="space-y-2 max-h-80 overflow-y-auto">
                        {filtered.map((r) => (
                            <div
                                key={r.storeId}
                                className="p-3 flex items-center gap-3"
                                style={{ background: 'var(--adm-surface-2)', border: '1px solid var(--adm-border)', borderRadius: 'var(--adm-r-sm)' }}
                            >
                                <span
                                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                    style={{ background: r.isActive ? 'var(--adm-ok-fg)' : 'var(--adm-fg-3)' }}
                                    aria-hidden="true"
                                />
                                <div className="flex-1 min-w-0">
                                    <div className="font-bold text-sm truncate" style={{ color: 'var(--adm-fg)' }}>{r.storeName || r.shop || r.storeId}</div>
                                    <div className="text-[11px] mt-1 flex flex-wrap items-center gap-1.5" style={{ color: 'var(--adm-fg-2)' }}>
                                        <AdmPill tone="warn">{SPONSOR_LABEL_BADGE[r.labelType || 'ad']}</AdmPill>
                                        <AdmPill tone={r.isActive ? 'ok' : 'neutral'}>{r.isActive ? 'نشط' : 'متوقف'}</AdmPill>
                                        {r.expiresAt && <span>حتى {new Date(r.expiresAt).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}</span>}
                                    </div>
                                </div>
                                <AdmButton size="sm" onClick={() => onManage(r.storeId, r.storeName || r.shop || '')}>⚙️ إدارة</AdmButton>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </AdmSection>
    );
};

const AdminSellers: React.FC = () => {
    // v14.38 — الأرقام المالية تُخفى عمّن لا يملك «💰 الأمور المالية».
    const { hasPermission: hasPerm } = useApp();
    const canSeeFinanceMain = hasPerm('action_view_finance');
    const canSponsor = hasPerm('action_manage_sponsors');
    // ترتيبُ الظهور إعدادٌ في `platform_settings`، والكتابةُ فيها لأصحاب هذه الشاشات الثلاث.
    const canWriteSettings = hasPerm('tab_tools') || hasPerm('tab_launch') || hasPerm('tab_reports');
    const { customAlert } = useApp();
    const [query, setQuery] = useState('');
    const [boxesRefresh, setBoxesRefresh] = useState(0);
    const [debouncedQuery, setDebouncedQuery] = useState('');
    const [filter, setFilter] = useState<FilterTab>('all');
    const [smartFilter, setSmartFilter] = useState<SellerSmartFilter | null>(null);
    const [sellers, setSellers] = useState<AdminUserRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [editing, setEditing] = useState<AdminUserRow | null>(null);
    const pins = useLocalStringList('taki:admin:sellers:pins', { maxItems: 100 });
    const { push: pushRecent } = useAdminRecents();

    // Push to recents whenever the admin opens a seller's subscription modal.
    useEffect(() => {
        if (editing) {
            pushRecent({
                id: editing.id,
                name: editing.name ?? 'تاجر',
                shop: editing.shop,
                type: 'seller',
                phone: editing.phone,
            });
        }
    }, [editing, pushRecent]);

    useEffect(() => {
        const t = setTimeout(() => setDebouncedQuery(query), 300);
        return () => clearTimeout(t);
    }, [query]);

    /** آخرُ سؤال: جوابُ بحثٍ تُرك لا يُكتب فوق ما بعده. */
    const turn = useRef(0);
    const fetchSellers = useCallback(async () => {
        const mine = ++turn.current;
        setLoading(true);
        const found = await adminService.searchUsers(debouncedQuery, 'seller', LOADED_CAP, 0);
        if (mine !== turn.current) return;
        const data = found ?? [];
        setFailed(!found);
        setSellers(canSeeFinanceMain ? data : data.map(withoutMoney));
        setLoading(false);
    }, [debouncedQuery, canSeeFinanceMain]);

    useEffect(() => {
        fetchSellers();
    }, [fetchSellers]);

    const filtered = useMemo(() => {
        // Step 1: plan/status filter (the existing tabs).
        let base: AdminUserRow[];
        if (filter === 'all') base = sellers;
        else if (filter === 'suspended') base = sellers.filter((s) => s.is_suspended);
        else base = sellers.filter((s) => s.sub_state === filter && !s.is_suspended);

        // Step 2: smart filter on top (optional).
        if (!smartFilter) return base;
        const now = Date.now();
        const in7d = now + 7 * 24 * 60 * 60 * 1000;
        const in30d = now + 30 * 24 * 60 * 60 * 1000;
        if (smartFilter === 'pinned') return base.filter((s) => pins.has(s.id));
        const endsBefore = (s: AdminUserRow, limit: number) => {
            const t = s.sub_ends_at && s.sub_state !== 'ended' ? new Date(s.sub_ends_at).getTime() : NaN;
            return t >= now && t <= limit;
        };
        if (smartFilter === 'expiring_7d') return base.filter((s) => endsBefore(s, in7d));
        if (smartFilter === 'expiring_30d') return base.filter((s) => endsBefore(s, in30d));
        if (smartFilter === 'no_plan') return base.filter((s) => s.sub_state !== 'paid' && s.sub_state !== 'exempt');
        if (smartFilter === 'high_discount') return base.filter((s) => (s.discount_percentage ?? 0) >= 30);
        return base;
    }, [sellers, filter, smartFilter, pins]);

    // Split into pinned vs the rest so favourites float to the top.
    const { pinnedSellers, restSellers } = useMemo(() => {
        const pinnedSellers: AdminUserRow[] = [];
        const restSellers: AdminUserRow[] = [];
        for (const s of filtered) {
            if (pins.has(s.id)) pinnedSellers.push(s);
            else restSellers.push(s);
        }
        return { pinnedSellers, restSellers };
    }, [filtered, pins]);

    const stats = useMemo(() => {
        const of = (state: string) => sellers.filter((s) => s.sub_state === state);
        const paid = of('paid');
        const net = paid.reduce((sum, s) => sum + (s.subscription_amount ?? 0) * (1 - (s.discount_percentage ?? 0) / 100), 0);
        // خادمٌ لم يُحدَّث لا يُرسل الحالة: لا تُعرض أصفارٌ كأنها أرقام.
        return { known: sellers.some((s) => s.sub_state), paid: paid.length, freePeriod: of('free_period').length, ended: of('ended').length, net };
    }, [sellers]);

    // Open a sponsor's subscription modal: reuse the loaded row if present,
    // otherwise look it up by name so the modal works even for stores outside
    // the current 200-row page.
    const manageSponsor = useCallback(async (storeId: string, name: string) => {
        const found = sellers.find((s) => s.id === storeId);
        if (found) { setEditing(found); return; }
        const rows = await adminService.searchUsers(name || '', 'seller', 20, 0);
        const match = rows?.find((r) => r.id === storeId) || (rows?.length === 1 ? rows[0] : undefined);
        if (match) setEditing(match);
        else await customAlert('تعذّر فتح حساب هذا المتجر تلقائياً. ابحث عنه بالأسفل بالاسم.');
    }, [sellers, customAlert]);

    return (
        <div className="space-y-5 animate-fade-in" dir="rtl">
            {/* v14.36 — طلبات تغيير اسم المتجر أولاً: طلبٌ معلّق يجب أن يُرى قبل
                أي شيء آخر، والبطاقة تُخفي نفسها حين لا يوجد طلب. */}
            <StoreNameRequests />
            {/* 🪤 v14.89b — كان هنا عنوان الشاشة ووصفها، وقشرةُ اللوحة تطبع
                الاثنين من `adminNav.ts` — فظهر العنوان مرّتين فوق بعضه بصياغتين
                مختلفتين (بلاغ ناصر). بقي الوصفُ التشغيليّ والإجراءات. */}
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <p style={{ flex: '1 1 260px', margin: 0, fontSize: '.85rem', lineHeight: 1.8, color: 'var(--adm-fg-2)' }}>
                    البحث يسأل الخادم، والأرقام أدناه تُحسب من الصفحة المحمّلة وحدها — لذلك يقول كلٌّ منها نطاقه.
                </p>
                <ExportButton
                    rows={filtered}
                    columns={SELLER_CSV_COLUMNS}
                    filenameStem="taki-sellers"
                    accent="purple"
                    tooltip="تنزيل القائمة المعروضة حالياً كملف CSV — يحتوي على الباقة، تاريخ الانتهاء، الخصم، والمبلغ لكل تاجر"
                />
            </div>

            {/* 🪤 v14.89 — هذه الأرقام تُحسب في المتصفّح من الصفحة المحمّلة (٢٠٠ صفّاً
                كحدٍّ أقصى) لا من المنصّة كلّها، وشاشة «الرئيسية» تحسب اشتراكاتها بطريقةٍ
                أخرى. لذلك `scope` هنا إلزامي، واسم بطاقة المال يقول «هذه القائمة» صراحةً
                حتى لا تُقرأ كإيراد المنصّة. */}
            {stats.known && (
                <AdmStatGrid cols={canSeeFinanceMain ? 4 : 3}>
                    {canSeeFinanceMain && (
                        <AdmStat
                            icon="💰"
                            label="اشتراكات هذه القائمة شهرياً"
                            value={`${admNum(Math.round(stats.net * 100) / 100)} ر.س`}
                            tone="ok"
                            scope={`الباقات السارية ضمن ${admNum(LOADED_CAP)} متجرٍ محمّلة، قبل الضريبة`}
                        />
                    )}
                    {([
                        { state: 'paid', icon: '📦', label: 'باقة سارية', value: stats.paid, tone: 'ok' },
                        { state: 'free_period', icon: '🎁', label: 'في أيامها المجانية', value: stats.freePeriod, tone: 'neutral' },
                        { state: 'ended', icon: '⌛', label: 'انتهت مدتها', value: stats.ended, tone: stats.ended > 0 ? 'warn' : 'neutral' },
                    ] as const).map((c) => (
                        <AdmStat key={c.state} icon={c.icon} label={c.label} value={c.value} tone={c.tone}
                            scope={`ضمن ${admNum(LOADED_CAP)} متجرٍ محمّلة`} onClick={() => setFilter(c.state)} title="اعرض هذه المتاجر وحدها" />
                    ))}
                </AdmStatGrid>
            )}

            {/* Dedicated boxes so sponsors & admins are distinguishable among
                thousands of ordinary accounts (each with its own search). */}
            {canSponsor && <SponsorsBox refreshKey={boxesRefresh} onManage={manageSponsor} />}
            {/* v12.50 — تحكم يدوي كامل بنمط ظهور الرعاة/المعلنين في القوائم.
                قائمتُه تحتاج صلاحية الرعاة، وحفظُه صلاحيةَ الكتابة في الإعدادات. */}
            {canSponsor && canWriteSettings && <SponsorLayoutPanel />}

            <SubscriptionModeCard onChanged={fetchSellers} />
            <SubscriptionPayCard />

            {/* Per-package monthly pricing — owner edits every package freely. */}
            <PackagePricingPanel />


            {hasPerm('action_manage_users') && (
                <SubscriptionBulkPanel sellers={sellers} failed={failed} showMoney={canSeeFinanceMain} onApplied={fetchSellers} />
            )}

            {/* القائمة — عمل هذه الشاشة الأساسي، فهي وحدها المفتوحة دائماً. */}
            <AdmSection
                icon="🏪"
                title="قائمة المتاجر"
                desc="البحث يسأل الخادم فيصل إلى ما هو خارج الصفحة؛ والمرشّحان أدناه يعملان على المحمّل. اضغط أي متجر لفتح اشتراكه."
                badge={failed ? undefined : { text: admCount(filtered.length, SHOWN_M), tone: 'info' }}
            >
                <div className="space-y-3">
                    <input
                        type="search"
                        placeholder="🔍 ابحث باسم المتجر، الجوال، الإيميل..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        aria-label="بحث في المتاجر"
                        className="adm-focusable w-full text-sm font-semibold outline-none"
                        style={{
                            padding: '10px 14px', borderRadius: 'var(--adm-r-sm)',
                            border: '1px solid var(--adm-border)',
                            background: 'var(--adm-surface-2)', color: 'var(--adm-fg)',
                        }}
                    />
                    <div>
                        <div className="text-[11px] font-extrabold mb-1.5" style={{ color: 'var(--adm-fg-3)' }}>حالة الاشتراك</div>
                        <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
                            {([
                                { value: 'all', label: 'الكل', icon: '👥' },
                                { value: 'paid', label: 'باقة سارية', icon: '📦' },
                                { value: 'free_period', label: 'في أيامه المجانية', icon: '🎁' },
                                { value: 'ended', label: 'انتهت مدته', icon: '⌛' },
                                { value: 'exempt', label: 'معفى دائماً', icon: '🤝' },
                                { value: 'suspended', label: 'معلّق', icon: '🚫' },
                            ] as const).map((f) => (
                                <SmartChip
                                    key={f.value}
                                    active={filter === f.value}
                                    onClick={() => setFilter(f.value)}
                                    icon={f.icon}
                                    label={f.label}
                                />
                            ))}
                        </div>
                    </div>
                    {/* مرشّحٌ ثانٍ يُركَّب فوق الأوّل لا يستبدله. */}
                    <div>
                        <div className="text-[11px] font-extrabold mb-1.5" style={{ color: 'var(--adm-fg-3)' }}>مرشّح ذكي (يُركَّب فوق ما سبق)</div>
                        <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
                            <SmartChip active={smartFilter === null}             onClick={() => setSmartFilter(null)}             icon="✓" label="بلا فلتر ذكي" />
                            <SmartChip active={smartFilter === 'pinned'}         onClick={() => setSmartFilter('pinned')}         icon="★" label="المفضّلة" count={pins.list.length} />
                            <SmartChip active={smartFilter === 'expiring_7d'}    onClick={() => setSmartFilter('expiring_7d')}    icon="⏰" label="ينتهي خلال 7 أيام" />
                            <SmartChip active={smartFilter === 'expiring_30d'}   onClick={() => setSmartFilter('expiring_30d')}   icon="📅" label={`ينتهي خلال ${admCount(30, DAYS, true)}`} />
                            <SmartChip active={smartFilter === 'no_plan'}        onClick={() => setSmartFilter('no_plan')}        icon="🆓" label="بدون اشتراك" />
                            {canSeeFinanceMain && <SmartChip active={smartFilter === 'high_discount'} onClick={() => setSmartFilter('high_discount')} icon="🏷️" label="خصم ≥ 30%" />}
                        </div>
                    </div>

                    {loading ? (
                        <AdmSkeleton rows={5} height={76} />
                    ) : failed ? (
                        <AdmError message="تعذّر تحميل قائمة المتاجر." onRetry={fetchSellers} />
                    ) : filtered.length === 0 ? (
                        <AdmEmpty
                            icon={smartFilter === 'pinned' ? '★' : '🔍'}
                            title={smartFilter === 'pinned' ? 'لا متاجر في مفضّلتك بعد' : 'لا متجر يطابق هذا المرشّح'}
                            hint={
                                smartFilter === 'pinned'
                                    ? 'اضغط ★ بجانب أي متجر في القائمة ليصعد إلى أعلى الشاشة في كل زيارة.'
                                    : 'جرّب «الكل» مع «بلا فلتر ذكي»، أو ابحث بالاسم — البحث يسأل الخادم فيصل إلى ما هو خارج الصفحة المحمّلة.'
                            }
                            action={
                                (filter !== 'all' || smartFilter !== null) ? (
                                    <AdmButton size="sm" onClick={() => { setFilter('all'); setSmartFilter(null); }}>مسح المرشّحات</AdmButton>
                                ) : undefined
                            }
                        />
                    ) : (
                        <div className="space-y-3">
                            {pinnedSellers.length > 0 && smartFilter !== 'pinned' && (
                                <div>
                                    <div className="text-xs font-extrabold mb-2 px-1" style={{ color: 'var(--adm-warn-fg)' }}>
                                        ★ المفضّلة ({pinnedSellers.length})
                                    </div>
                                    <div className="space-y-2">
                                        {pinnedSellers.map((s) => (
                                            <SellerRow
                                                key={s.id}
                                                seller={s}
                                                onEdit={setEditing}
                                                pinned={true}
                                                onTogglePin={pins.toggle}
                                            />
                                        ))}
                                    </div>
                                </div>
                            )}
                            {restSellers.length > 0 && (
                                <div>
                                    {pinnedSellers.length > 0 && smartFilter !== 'pinned' && (
                                        <div className="text-xs font-extrabold mb-2 px-1" style={{ color: 'var(--adm-fg-3)' }}>
                                            باقي المتاجر ({restSellers.length})
                                        </div>
                                    )}
                                    <div className="space-y-2">
                                        {restSellers.map((s) => (
                                            <SellerRow
                                                key={s.id}
                                                seller={s}
                                                onEdit={setEditing}
                                                pinned={false}
                                                onTogglePin={pins.toggle}
                                            />
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </AdmSection>

            {/* Subscription Modal */}
            {editing && (
                <SubscriptionModal
                    seller={editing}
                    onClose={() => { setEditing(null); setBoxesRefresh((k) => k + 1); }}
                    onSaved={() => { fetchSellers(); setBoxesRefresh((k) => k + 1); }}
                />
            )}
        </div>
    );
};

export default memo(AdminSellers);
