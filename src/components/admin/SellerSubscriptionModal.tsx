/**
 * SellerSubscriptionModal — بطاقة التاجر ونافذة اشتراكه (v14.89)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🪤 استُخرج من `AdminSellers.tsx` لأن ذلك الملفّ بلغ ٢٢٢٨ سطراً — فوق حدّ
 *    «ما يُقرأ في جلسة واحدة»، وهو أعلى مصدرٍ لكسر ميزةٍ أثناء إصلاح أخرى
 *    (درس مسجَّل في قواعد المشروع، وسقّافة `check-file-size.js` تفرضه).
 *    لم يتغيّر سطرٌ من منطقه: نفس نداءات القاعدة ونفس الصلاحيات.
 */

import React, { useEffect, useState, useCallback, memo } from 'react';
import type { AdminUserRow } from '../../services/adminService';
import { useApp } from '../../context/AppContext';
import { sponsorRepository } from '../../repositories/sponsorRepository';
import { useEscClose } from '../../hooks/useEscClose';
// v15.51 — زرُّ الرجوع في الجهاز يُغلق الطبقة كما يفعل Esc على الحاسوب.
import { useBackClose } from '../../hooks/useBackClose';
import { CATEGORIES, REGIONS, CITIES } from '../../data/mock';
import { CopyButton } from './CopyButton';
import { AdmButton, AdmError, AdmSwitch, toDateInput } from './ui';
import { fieldCss, labelCss, pickCss } from './sellerStyles';
import StoreSubscriptionPanel from './StoreSubscriptionPanel';
import { Tooltip } from './Tooltip';

// ============================================================
// Subscription Control Modal — أهم مكوّن في اللوحة
// ============================================================
export const SubscriptionModal = memo<{
    seller: AdminUserRow;
    onClose: () => void;
    onSaved: () => void;
}>(({ seller, onClose, onSaved }) => {
    const { customAlert, startImpersonating, hasPermission, isSuperAdmin } = useApp();
    // v11.19 — both admin powers (impersonate + promote) are
    // permission-gated. The super admin gets both automatically.
    const canImpersonate = hasPermission('action_impersonate');
    const canPromote = isSuperAdmin && seller.user_type !== 'admin';
    const canManageSponsors = hasPermission('action_manage_sponsors');
    // v14.38 — الأرقام المالية والتعديل على الحسابات صارا محروسين فعلاً.
    const canSeeFinance = hasPermission('action_view_finance');
    const canManageUsers = hasPermission('action_manage_users');
    // Loading flag for the "act as seller" button — see AdminBuyers comment.
    const [opening, setOpening] = useState(false);
    const [promoting, setPromoting] = useState(false);
    const handleOpenAsUser = useCallback(async () => {
        if (opening) return;
        setOpening(true);
        try { await startImpersonating(seller.id); }
        finally { setOpening(false); }
    }, [opening, startImpersonating, seller.id]);

    const handlePromote = useCallback(async () => {
        if (promoting || !canPromote) return;
        const { default: openPromoteDialog } = await import('../../components/admin/PromoteToAdminDialog');
        const perms = await openPromoteDialog(seller.shop || seller.name || seller.email || seller.id);
        if (!perms) return;
        setPromoting(true);
        try {
            const { supabase } = await import('../../services/supabaseClient');
            const { error } = await supabase.rpc('admin_promote_user', { target_id: seller.id, perms });
            if (error) throw error;
            await customAlert('✅ تمت الترقية لمسؤول. الصلاحيات نشطة فوراً.');
            onSaved();
            onClose();
        } catch (e: any) {
            await customAlert('❌ ' + (e?.message || 'فشلت الترقية'));
        } finally {
            setPromoting(false);
        }
    }, [promoting, canPromote, seller.id, seller.name, seller.shop, seller.email, customAlert, onSaved, onClose]);
    // ── v11.23 Sponsor (راعٍ رسمي) state ──────────────────────────────
    const [sponsorOn, setSponsorOn] = useState(false);
    /** راعٍ محفوظٌ الآن: بلا هذا يُعرض «إلغاء الرعاية» على متجرٍ لم يكن راعياً. */
    const [isSponsor, setIsSponsor] = useState(false);
    const [spLabel, setSpLabel] = useState<'ad' | 'sponsor' | 'none' | 'star'>('ad'); // v11.25 badge text
    const [spCategory, setSpCategory] = useState('');   // '' = كل التصنيفات
    const [spRegion, setSpRegion] = useState('');        // '' = كل المناطق
    const [spCity, setSpCity] = useState('');            // '' = كل المدن
    const [spRadius, setSpRadius] = useState('');        // كم (اختياري) — يتطلب موقع المتجر
    const [spPriority, setSpPriority] = useState(0);
    const [spStarts, setSpStarts] = useState(toDateInput(new Date()));
    const [spExpires, setSpExpires] = useState(toDateInput(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)));
    const [savingSponsor, setSavingSponsor] = useState(false);
    /** `null` لم تصل بعد · `false` تعذّرت. وقبل أن تُقرأ رعايةُ المتجر لا مفتاحَ ولا حفظ: الافتراضُ كان يُكتب فوق المحفوظ. */
    const [sponsorRead, setSponsorRead] = useState<boolean | null>(null);
    const [sponsorTry, setSponsorTry] = useState(0);
    // Load current sponsor state for this seller so the toggle reflects reality.
    useEffect(() => {
        if (!canManageSponsors) return;
        let alive = true;
        (async () => {
            const all = await sponsorRepository.listAll();
            if (!alive) return;
            setSponsorRead(!!all);
            const mine = all?.find(s => s.storeId === seller.id);
            if (mine) {
                setSponsorOn(!!mine.isActive);
                setIsSponsor(!!mine.isActive);
                setSpCategory(mine.targetCategory || '');
                setSpRegion(mine.targetRegion || '');
                setSpCity(mine.targetCity || '');
                setSpRadius(mine.targetRadiusKm != null ? String(mine.targetRadiusKm) : '');
                setSpLabel((mine.labelType as any) || 'ad');
                setSpPriority(mine.priority || 0);
                if (mine.startsAt) {
                    const d = new Date(mine.startsAt);
                    if (!isNaN(d.getTime())) setSpStarts(toDateInput(d));
                }
                if (mine.expiresAt) {
                    const d = new Date(mine.expiresAt);
                    if (!isNaN(d.getTime())) setSpExpires(toDateInput(d));
                }
            }
        })();
        return () => { alive = false; };
    }, [seller.id, canManageSponsors, sponsorTry]);

    const handleSaveSponsor = async () => {
        if (savingSponsor) return;
        const startMs = spStarts ? new Date(spStarts).getTime() : null;
        const expMs = spExpires ? new Date(spExpires).getTime() : null;
        if (sponsorOn && startMs !== null && Number.isNaN(startMs)) {
            await customAlert('❌ تاريخ ابتداء غير صالح.');
            return;
        }
        if (sponsorOn && expMs !== null && Number.isNaN(expMs)) {
            await customAlert('❌ تاريخ انتهاء غير صالح.');
            return;
        }
        if (sponsorOn && startMs !== null && expMs !== null && expMs <= startMs) {
            await customAlert('❌ تاريخ الانتهاء يجب أن يكون بعد تاريخ الابتداء.');
            return;
        }
        setSavingSponsor(true);
        let res: { success: boolean; error?: string } = { success: false };
        try {
            if (sponsorOn) {
                res = await sponsorRepository.set({
                    storeId: seller.id,
                    isActive: true,
                    targetCategory: spCategory || null,
                    targetRegion: spRegion || null,
                    targetCity: spCity || null,
                    targetRadiusKm: spRadius ? Number(spRadius) || null : null,
                    priority: Number(spPriority) || 0,
                    startsAt: spStarts ? new Date(spStarts).toISOString() : null,
                    expiresAt: spExpires ? new Date(spExpires).toISOString() : null,
                    labelType: spLabel,
                });
            } else {
                res = await sponsorRepository.remove(seller.id);
            }
        } catch (e: any) {
            res = { success: false, error: e?.message || 'فشل الحفظ' };
        } finally {
            setSavingSponsor(false);
        }
        if (res.success) {
            setIsSponsor(sponsorOn);
            await customAlert(sponsorOn ? '🌟 تم تفعيل الراعي الرسمي — تظهر منتجاته كإعلان ذهبي.' : '✅ تم إلغاء الرعاية.');
            onSaved();
        } else {
            await customAlert('❌ ' + (res.error ?? 'فشل حفظ الرعاية'));
        }
    };

    // كلُّ حفظٍ في النافذة بزرّه، فالإغلاقُ لا يُضيّع إلّا ما لم يُضغط له «احفظ».
    useEscClose(true, onClose);
    useBackClose(true, onClose);

    return (
        <div className="taki-overlay bg-black/50 backdrop-blur-sm z-[3000] animate-fade-in">
            <div
                className="taki-overlay-card max-w-2xl w-full max-h-[min(92vh,100%)] overflow-y-auto"
                style={{ background: 'var(--adm-surface)', borderRadius: 'var(--adm-r)', border: '1px solid var(--adm-border)', boxShadow: 'var(--adm-shadow-lift)' }}
            >
                {/* Header */}
                <div
                    className="sticky top-0 p-4 flex items-center justify-between z-10"
                    style={{ background: 'var(--adm-surface-2)', borderBottom: '1px solid var(--adm-border)' }}
                >
                    <div className="min-w-0">
                        <div className="text-[.7rem] font-bold" style={{ color: 'var(--adm-fg-3)' }}>إدارة الاشتراك</div>
                        <div className="text-lg font-extrabold truncate" style={{ color: 'var(--adm-fg)' }}>{seller.shop ?? seller.name}</div>
                        <div className="text-xs mt-0.5 flex items-center gap-1.5" dir="ltr" style={{ color: 'var(--adm-fg-2)' }}>
                            <span>{seller.phone ?? '—'}</span>
                            {seller.phone && (
                                <CopyButton value={seller.phone} label="الجوال" size="xs" />
                            )}
                        </div>
                    </div>
                    <Tooltip text="إغلاق (Esc)">
                        <button
                            onClick={onClose}
                            aria-label="إغلاق"
                            className="adm-focusable w-9 h-9 rounded-full flex items-center justify-center text-lg flex-shrink-0"
                            style={{ background: 'var(--adm-surface-3)', color: 'var(--adm-fg-2)', border: '1px solid var(--adm-border)', cursor: 'pointer' }}
                        >
                            ✕
                        </button>
                    </Tooltip>
                </div>

                <div className="p-5 space-y-5">
                    {/* Act-as-user action — full session swap. After clicking,
                        the admin's Supabase session becomes this seller's:
                        every deal, message, deletion is attributed to them.
                        v11.19 — gated on `action_impersonate` permission. */}
                    {(canImpersonate || canPromote) && (
                        <div className="space-y-2">
                            {canImpersonate && (
                                <>
                                    <button
                                        type="button"
                                        onClick={handleOpenAsUser}
                                        disabled={opening}
                                        className="adm-focusable w-full p-3 font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-wait"
                                        style={{ background: 'var(--adm-bad-bg)', color: 'var(--adm-bad-fg)', border: '1px solid currentColor', borderRadius: 'var(--adm-r-sm)', cursor: 'pointer' }}
                                    >
                                        {opening ? (
                                            <>
                                                <span className="inline-block w-4 h-4 rounded-full animate-spin" style={{ border: '2px solid transparent', borderTopColor: 'currentColor', borderInlineStartColor: 'currentColor' }} />
                                                <span>جاري فَتح الجَلسة...</span>
                                            </>
                                        ) : (
                                            <>
                                                <span className="text-base">🔓</span>
                                                <span>دخول كَهذا التاجِر (جَلسة كاملة)</span>
                                            </>
                                        )}
                                    </button>
                                    <div className="text-[10px] text-center leading-relaxed" style={{ color: 'var(--adm-fg-2)' }}>
                                        كأنّك سَجَّلت دخول بِحسابه — تَنشر عُروض، تَحذف، تُراسِل، تُعدِّل بَيانات المتجر. كل إجراء مُسجَّل في سِجل التَّدقيق.
                                    </div>
                                </>
                            )}
                            {canPromote && (
                                <button
                                    type="button"
                                    onClick={handlePromote}
                                    disabled={promoting}
                                    className="adm-focusable w-full p-3 font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                                    style={{ background: 'var(--adm-warn-bg)', color: 'var(--adm-warn-fg)', border: '1px solid currentColor', borderRadius: 'var(--adm-r-sm)', cursor: 'pointer' }}
                                >
                                    {promoting ? (
                                        <>
                                            <span className="inline-block w-4 h-4 rounded-full animate-spin" style={{ border: '2px solid transparent', borderTopColor: 'currentColor', borderInlineStartColor: 'currentColor' }} />
                                            <span>جاري الترقية...</span>
                                        </>
                                    ) : (
                                        <>
                                            <span className="text-base">👑</span>
                                            <span>ترقية لمسؤول (مع اختيار الصلاحيات)</span>
                                        </>
                                    )}
                                </button>
                            )}
                        </div>
                    )}

                    <StoreSubscriptionPanel
                        storeId={seller.id} storeName={seller.shop ?? seller.name}
                        canEdit={canManageUsers} showMoney={canSeeFinance} onSaved={onSaved}
                    />
                </div>

                {/* ── v11.23 Sponsor (راعٍ رسمي) ───────────────────────────
                    A separate, self-contained block with its own save button —
                    sponsorship is independent of the subscription above. Gold
                    theme to match the on-card ad styling. Gated on the
                    action_manage_sponsors permission (v11.24). */}
                {canManageSponsors && (
                <div className="px-5 pb-5">
                    <div className="p-4" style={{ border: '1px solid var(--adm-border)', borderInlineStartWidth: 4, borderInlineStartColor: 'var(--adm-warn-fg)', borderRadius: 'var(--adm-r-sm)', background: 'var(--adm-surface-2)' }}>
                        <div className="flex items-center justify-between gap-3 mb-3">
                            <div>
                                <div className="font-extrabold text-sm flex items-center gap-2" style={{ color: 'var(--adm-fg)' }}>
                                    <span aria-hidden="true">⭐</span> راعٍ رسمي (إعلان ذهبي)
                                </div>
                                <div className="text-[11px] mt-0.5 leading-relaxed" style={{ color: 'var(--adm-fg-2)' }}>
                                    منتجاته تظهر كإعلان بإطار ذهبي بعد كل ٥ عروض، بالمداورة مع باقي الرعاة.
                                </div>
                            </div>
                            {sponsorRead ? <AdmSwitch on={sponsorOn} onToggle={() => setSponsorOn((v) => !v)} label="تفعيل الراعي الرسمي" tone="warn" />
                                : sponsorRead === null && <span className="text-[11px]" style={{ color: 'var(--adm-fg-2)' }}>جارٍ التحميل…</span>}
                        </div>
                        {sponsorRead === false && <AdmError message="تعذّر تحميل حالة الرعاية." onRetry={() => { setSponsorRead(null); setSponsorTry((n) => n + 1); }} />}

                        {sponsorOn && (
                            <div className="space-y-3">
                                {/* v11.25 — badge text on the gold frame */}
                                <div>
                                    <label className="block text-[11px] font-bold mb-1" style={labelCss}>النص على الإطار الذهبي</label>
                                    <div className="grid grid-cols-2 gap-2">
                                        {([
                                            { v: 'ad', label: '📢 إعلان' },
                                            { v: 'sponsor', label: '⭐ راعٍ رسمي' },
                                            { v: 'none', label: '⬜ بدون (إطار فقط)' },
                                            { v: 'star', label: '✨ نجمة بالزاوية' },
                                        ] as const).map(o => (
                                            <button
                                                key={o.v}
                                                type="button"
                                                onClick={() => setSpLabel(o.v)}
                                                aria-pressed={spLabel === o.v}
                                                className="adm-focusable text-xs"
                                                style={{ ...pickCss(spLabel === o.v), padding: '8px' }}
                                            >
                                                {o.label}
                                            </button>
                                        ))}
                                    </div>
                                    <div className="text-[10px] mt-1 leading-relaxed" style={{ color: 'var(--adm-fg-3)' }}>
                                        💡 «راعٍ رسمي» يظهر دائماً قبل «إعلان» في كل الصفحات. «بدون» = إطار ذهبي بلا كلمة. «نجمة بالزاوية» = إطار ذهبي + ⭐ صغيرة في الزاوية العلوية بدون شريط نص.
                                    </div>
                                </div>
                                {/* Targeting */}
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-[11px] font-bold mb-1" style={labelCss}>التصنيف المستهدف</label>
                                        <select value={spCategory} onChange={(e) => setSpCategory(e.target.value)}
                                            className="adm-focusable" style={fieldCss}>
                                            <option value="">كل التصنيفات</option>
                                            {CATEGORIES.filter(c => c.id !== 'all').map(c => (
                                                <option key={c.id} value={c.id}>{c.emoji} {c.ar}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold mb-1" style={labelCss}>المنطقة المستهدفة</label>
                                        <select value={spRegion} onChange={(e) => { setSpRegion(e.target.value); setSpCity(''); }}
                                            className="adm-focusable" style={fieldCss}>
                                            <option value="">كل المناطق</option>
                                            {REGIONS.map(r => (<option key={r.id} value={r.id}>{r.name}</option>))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold mb-1" style={labelCss}>المدينة المستهدفة</label>
                                        <select value={spCity} onChange={(e) => setSpCity(e.target.value)}
                                            className="adm-focusable" style={fieldCss}>
                                            <option value="">كل المدن</option>
                                            {CITIES.filter(c => !spRegion || c.regionId === spRegion).map(c => (
                                                <option key={c.id} value={c.id}>{c.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold mb-1" style={labelCss}>نطاق كيلومتري (اختياري)</label>
                                        <input type="tel" inputMode="numeric" value={spRadius}
                                            onChange={(e) => setSpRadius(e.target.value.replace(/\D/g, ''))}
                                            placeholder="مثال: 10 كم"
                                            className="adm-focusable" style={fieldCss} />
                                    </div>
                                </div>
                                {/* v11.28 — explicit start + end dates, each in its own box. */}
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-[11px] font-bold mb-1" style={labelCss}>يبدأ في</label>
                                        <input type="date" value={spStarts} onChange={(e) => setSpStarts(e.target.value)}
                                            className="adm-focusable" style={fieldCss} />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold mb-1" style={labelCss}>ينتهي في (فارغ = بلا انتهاء)</label>
                                        <input type="date" value={spExpires} onChange={(e) => setSpExpires(e.target.value)}
                                            className="adm-focusable" style={fieldCss} />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold mb-1" style={labelCss}>الأولوية (الأعلى يظهر أولاً)</label>
                                    <input type="tel" inputMode="numeric" value={String(spPriority)}
                                        onChange={(e) => setSpPriority(Number(e.target.value.replace(/\D/g, '')) || 0)}
                                        className="adm-focusable" style={fieldCss} />
                                </div>
                                <div className="text-[10px] leading-relaxed" style={{ color: 'var(--adm-fg-3)' }}>
                                    💡 النطاق الكيلومتري يتطلب وجود موقع محدد للمتجر على الخريطة. اترك كل الحقول فارغة ليظهر الإعلان في كل مكان.
                                </div>
                            </div>
                        )}

                        {(sponsorOn || isSponsor) && <div className="mt-3">
                            <AdmButton
                                full
                                variant={sponsorOn ? 'primary' : 'danger'}
                                onClick={handleSaveSponsor}
                                disabled={savingSponsor}
                            >
                                {savingSponsor ? 'جاري الحفظ...' : (sponsorOn ? '⭐ حفظ إعدادات الراعي' : '🚫 إلغاء الرعاية')}
                            </AdmButton>
                        </div>}
                    </div>
                </div>
                )}

                <div className="sticky bottom-0 p-4" style={{ background: 'var(--adm-surface-2)', borderTop: '1px solid var(--adm-border)' }}>
                    <AdmButton full onClick={onClose}>إغلاق</AdmButton>
                </div>
            </div>
        </div>
    );
});
SubscriptionModal.displayName = 'SubscriptionModal';
