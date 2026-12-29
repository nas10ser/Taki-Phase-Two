import React, { useDeferredValue, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { AdminUserRow } from '../../services/adminService';
import type { LocationPackage } from '../../data/packages';
import { subscriptionAdminRepository } from '../../repositories/subscriptionAdminRepository';
import { atCataloguePrice, draftProblem, grantParams, newDraft, stateLabel, withPackage, type GrantDraft } from '../../utils/subscriptionGrant';
import SubscriptionGrantForm, { usePackageCatalogue } from './SubscriptionGrantForm';
import { grantSummary } from './StoreSubscriptionPanel';
import { fieldCss, labelCss } from './sellerStyles';
import { AdmButton, AdmEmpty, AdmError, AdmPill, AdmSection, admCount, STORES } from './ui';

const nameOf = (s: AdminUserRow): string => s.shop || s.name || '(بدون اسم)';
/** نداءاتٌ متزامنةٌ في الدفعة الواحدة. */
const CHUNK = 8;

interface Props { sellers: AdminUserRow[]; failed: boolean; showMoney: boolean; onApplied: () => void }

const Body: React.FC<Props> = ({ sellers, failed, showMoney, onApplied }) => {
    const { customAlert, customConfirm } = useApp();
    const { packages, reload, refresh } = usePackageCatalogue();
    const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
    const [text, setText] = useState('');
    const q = useDeferredValue(text.trim().toLowerCase());
    const [draftState, setDraft] = useState<GrantDraft | null>(null);
    const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
    const [asking, setAsking] = useState(false);
    const shownDraft = draftState ?? newDraft(packages ?? [], Date.now());

    const open = useMemo(() => sellers.filter((s) => !s.is_suspended), [sellers]);
    const shown = useMemo(() => (q ? open.filter((s) => `${s.shop ?? ''} ${s.name ?? ''} ${s.phone ?? ''} ${s.email ?? ''}`.toLowerCase().includes(q)) : open), [open, q]);
    // ما خرج من القائمة المحمَّلة لا يُمنح شيئاً: المدير لا يراه.
    const targets = useMemo(() => open.filter((s) => picked.has(s.id)), [open, picked]);

    // خادمٌ بلغته v17.45 يعرف سعرَ كلّ متجرٍ من المختار: ما لم يكتب المديرُ سعراً آخر لا يُدهس ما اتُّفق عليه مع أحدهم.
    const fresh = targets.length > 0 && targets.every((s) => typeof s.sub_state === 'string');
    const keepsPrice = (d: GrantDraft, list: LocationPackage[]): boolean => fresh && d.kind === 'package' && (!showMoney || atCataloguePrice(d, list));

    /** ما سيُسأل عنه ويُحفظ: سعرُ الكتالوج يُقرأ لحظتَها — بطاقةُ الباقات في الشاشة نفسِها، وقد حُفظ منها سعرٌ بعد أن فُتحت. */
    const latest = async (): Promise<{ draft: GrantDraft; list: LocationPackage[] } | null> => {
        if (shownDraft.kind !== 'package') return { draft: shownDraft, list: packages ?? [] };
        const list = await refresh();
        if (!list) return null;
        const p = list.find((x) => x.id === shownDraft.packageId);
        return { draft: p && atCataloguePrice(shownDraft, packages ?? []) ? withPackage(shownDraft, p) : shownDraft, list };
    };

    const toggle = (id: string) => setPicked((prev) => { const n = new Set(prev); if (!n.delete(id)) n.add(id); return n; });

    const save = async () => {
        if (progress || asking) return;
        if (targets.length === 0) { await customAlert('اختر متجراً واحداً على الأقل.'); return; }
        setAsking(true);
        const now = await latest().finally(() => setAsking(false));
        if (!now) { await customAlert('تعذّرت قراءة أسعار الباقات، فلم يُحفظ شيء. تحقق من اتصالك ثم أعد المحاولة.'); return; }
        const { draft, list } = now;
        const problem = draftProblem(draft, list, Date.now());
        if (problem) { await customAlert(problem); return; }
        setDraft(draft);
        const keepPrice = keepsPrice(draft, list);
        const moved = showMoney && (draft.price !== shownDraft.price || draft.discount !== shownDraft.discount);
        const pkg = list.find((p) => p.id === draft.packageId)?.ar ?? null;
        const names = targets.slice(0, 5).map(nameOf).join('، ');
        if (!(await customConfirm(`${grantSummary(draft, pkg, showMoney)}${moved ? '\nتغيّر سعر هذه الباقة بعد أن فتحت الشاشة، وهذا سعرها الآن.' : ''}${keepPrice && showMoney ? '\nومن كانت باقته هذه سارية يبقى على سعره المتفق عليه.' : ''}\n\nعلى ${admCount(targets.length, STORES, true)}: ${names}${targets.length > 5 ? '، وغيرها' : ''}.\n\nتحفظ؟`))) return;
        const params = grantParams(draft, keepPrice);
        const failed: Array<{ id: string; line: string }> = [];
        let nothing = 0, atMorning = false;
        setProgress({ done: 0, total: targets.length });
        for (let i = 0; i < targets.length; i += CHUNK) {
            const slice = targets.slice(i, i + CHUNK);
            const results = await Promise.all(slice.map((s) => subscriptionAdminRepository.grant(s.id, params)
                .catch(() => ({ ok: false as const, error: 'انقطع الاتصال، ولا نعرف هل حُفظ.' }))));
            results.forEach((r, j) => {
                if (!r.ok) failed.push({ id: slice[j].id, line: `• ${nameOf(slice[j])}: ${r.error}` });
                else if (draft.kind === 'end' && r.ended === false) nothing++;
                else if (r.atMorning) atMorning = true;
            });
            setProgress({ done: Math.min(i + CHUNK, targets.length), total: targets.length });
        }
        setProgress(null);
        // يبقى مختاراً ما لم يُحفظ وحده، فإعادةُ الضغط لا تُعيد ما نجح.
        setPicked(new Set(failed.map((f) => f.id)));
        const ok = targets.length - failed.length - nothing;
        const more = `${nothing > 0 ? `\n\nليست لها باقة منا سارية، فلم يتغيّر في اشتراكها شيء: ${admCount(nothing, STORES)}.` : ''}${atMorning ? '\n\nوما يتوقّف من العروض يتوقّف صباحاً: لا نوقف عرضاً ولا نرسل رسالة ليلاً.' : ''}`;
        const said = ok > 0 ? `${failed.length === 0 ? '✅ ' : ''}حُفظ على ${admCount(ok, STORES, true)}.${more}` : more.trim();
        await customAlert(failed.length === 0
            ? said
            : `${said ? `${said}\n\n` : ''}لم يُحفظ على ${admCount(failed.length, STORES, true)}، وبقيت مختارة:\n${failed.slice(0, 6).map((f) => f.line).join('\n')}${failed.length > 6 ? '\n• وغيرها' : ''}`);
        if (ok > 0) onApplied();
    };

    return (
        <div className="space-y-5">
            <div>
                <div className="text-xs font-bold mb-2" style={labelCss}>المتاجر ({targets.length} مختار)</div>
                <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="🔍 ابحث باسم المتجر أو الاسم أو الجوال أو الإيميل" aria-label="بحث في المتاجر لاختيارها" className="adm-focusable" style={fieldCss} />
                <div className="flex gap-2 my-2">
                    <AdmButton size="sm" onClick={() => setPicked((prev) => new Set([...prev, ...shown.map((s) => s.id)]))}>اختر كل المعروض ({shown.length})</AdmButton>
                    <AdmButton size="sm" variant="ghost" onClick={() => setPicked(new Set())}>امسح الاختيار</AdmButton>
                </div>
                <div className="max-h-56 overflow-y-auto" style={{ border: '1px solid var(--adm-border)', borderRadius: 'var(--adm-r-sm)' }}>
                    {shown.length === 0 && failed && <AdmError message="تعذّر تحميل قائمة المتاجر." onRetry={onApplied} />}
                    {shown.length === 0 && !failed && <AdmEmpty icon="🔍" title="لا متجر بهذا البحث" hint="البحث هنا على المتاجر المعروضة في القائمة أسفل الشاشة. ابحث هناك أولاً ليظهر غيرها." />}
                    {shown.map((s) => {
                        const label = stateLabel(s.sub_state);
                        return (
                            <label key={s.id} className="flex items-center gap-3 p-2.5 cursor-pointer" style={{ background: picked.has(s.id) ? 'var(--adm-accent-weak)' : 'transparent', borderBottom: '1px solid var(--adm-border)' }}>
                                <input type="checkbox" checked={picked.has(s.id)} onChange={() => toggle(s.id)} className="adm-focusable w-4 h-4" style={{ accentColor: 'var(--adm-accent)' }} />
                                <span className="flex-1 min-w-0">
                                    <span className="block text-sm font-bold truncate" style={{ color: 'var(--adm-fg)' }}>{nameOf(s)}</span>
                                    <span className="block text-[.72rem] truncate" style={{ color: 'var(--adm-fg-3)' }}><bdi dir="ltr">{s.phone ?? s.email ?? '—'}</bdi></span>
                                </span>
                                {label && <AdmPill tone={label.tone}>{label.label}</AdmPill>}
                            </label>
                        );
                    })}
                </div>
            </div>
            <SubscriptionGrantForm draft={shownDraft} onChange={setDraft} packages={packages} onRetry={reload} showMoney={showMoney}
                priceNote={!fresh ? null : keepsPrice(shownDraft, packages ?? []) ? 'ومن كانت باقته هذه سارية يبقى على سعره المتفق عليه، ما لم تكتب هنا سعراً آخر.' : 'يُسجَّل هذا السعر على كل متجر اخترته، ولو اتُّفق معه على غيره.'} />
            <AdmButton full variant="primary" disabled={progress !== null || asking} onClick={() => void save()}>
                {progress ? `جارٍ الحفظ… ${progress.done} من ${progress.total}` : `احفظ على المختار (${targets.length})`}
            </AdmButton>
        </div>
    );
};

/** «عدة متاجر معاً» (v17.45): النموذجُ نفسُه الذي في نافذة المتجر، على ما تختاره بالاسم. ولا يُبنى جسمُها إلّا عند الفتح. */
const SubscriptionBulkPanel: React.FC<Props> = (props) => (
    <AdmSection icon="⚡" title="باقة أو أيام مجانية لعدة متاجر معاً" desc="اختر المتاجر بالاسم، ثم ما تمنحه لها." collapsible defaultOpen={false}>
        <Body {...props} />
    </AdmSection>
);

export default SubscriptionBulkPanel;
