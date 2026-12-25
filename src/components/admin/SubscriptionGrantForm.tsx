import React, { useEffect, useState } from 'react';
import { LOCATIONS, arCount } from '../../utils/arPlural';
import type { LocationPackage } from '../../data/packages';
import { packageRepository } from '../../repositories/packageRepository';
import { GRANT_KINDS, netPrice, riyadhDay, withKind, withPackage, type CurrentPackage, type GrantDraft } from '../../utils/subscriptionGrant';
import { fieldCss, labelCss, pickCss } from './sellerStyles';
import { ADM_FIELD, AdmButton, AdmError, AdmNumber, AdmSkeleton, AdmSwitch, admCount, admMoney, DAYS } from './ui';

/** الكتالوجُ كما هو على الخادم: `undefined` = يُقرأ · `null` = تعذّرت قراءتُه (ولا تُعرض أسعارٌ من الكود مكانه). */
export const usePackageCatalogue = (): {
    packages: LocationPackage[] | null | undefined;
    reload: () => void;
    /** يقرؤها من جديدٍ بلا أن تختفي من الشاشة: قد حُفظ سعرٌ آخر بعد فتحها. `null` = تعذّرت القراءة، والمعروضُ كما هو. */
    refresh: () => Promise<LocationPackage[] | null>;
} => {
    const [packages, setPackages] = useState<LocationPackage[] | null | undefined>(undefined);
    const [round, setRound] = useState(0);
    useEffect(() => {
        let alive = true;
        packageRepository.load().then((l) => { if (alive) setPackages(l); }, () => { if (alive) setPackages(null); });
        return () => { alive = false; };
    }, [round]);
    return {
        packages,
        reload: () => { setPackages(undefined); setRound((n) => n + 1); },
        refresh: async () => {
            const l = await packageRepository.load().catch(() => null);
            if (l) setPackages(l);
            return l;
        },
    };
};

const SPANS = [30, 90, 180, 365] as const;

/** نموذجٌ واحدٌ لما تمنحه الإدارة: لنافذة المتجر وللوحة «عدة متاجر معاً». لا يحفظ شيئاً بنفسه. */
const SubscriptionGrantForm: React.FC<{
    draft: GrantDraft;
    onChange: (d: GrantDraft) => void;
    packages: LocationPackage[] | null | undefined;
    onRetry: () => void;
    /** السعرُ من «الأمور المالية»: يُخفى عمّن لا يملكها. */
    showMoney: boolean;
    /** باقةُ المتجر السارية: الرجوعُ إليها يعيد سعرَه هو لا سعرَ الكتالوج. */
    current?: CurrentPackage | null;
    /** جملةٌ تحت السعر. */
    priceNote?: string | null;
}> = ({ draft, onChange, packages, onRetry, showMoney, current, priceNote }) => {
    const set = (p: Partial<GrantDraft>) => onChange({ ...draft, ...p });
    const dated = draft.kind === 'package' || draft.kind === 'free';
    return (
        <div className="space-y-4">
            <div>
                <div className="text-xs font-bold mb-2" style={labelCss}>ماذا تمنح؟</div>
                <div className="grid grid-cols-2 gap-2">
                    {GRANT_KINDS.map((k) => (
                        <button key={k.kind} type="button" aria-pressed={draft.kind === k.kind} onClick={() => onChange(withKind(draft, k.kind, Date.now(), current))}
                            className="adm-focusable text-sm" style={pickCss(draft.kind === k.kind)}>
                            <span aria-hidden="true">{k.icon}</span> {k.label}
                        </button>
                    ))}
                </div>
                <p className="text-[.78rem] mt-2 leading-relaxed" style={{ color: 'var(--adm-fg-2)' }}>{GRANT_KINDS.find((k) => k.kind === draft.kind)!.hint}</p>
            </div>

            {draft.kind === 'package' && (
                <div>
                    <div className="text-xs font-bold mb-2" style={labelCss}>الباقة</div>
                    {packages === undefined && <AdmSkeleton rows={1} />}
                    {packages === null && <AdmError message="تعذّرت قراءة الباقات." onRetry={onRetry} />}
                    {packages && packages.length === 0 && <p className="text-[.8rem]" style={{ color: 'var(--adm-fg-2)' }}>لا باقات بعد. أضفها من «باقات المواقع والأسعار» في شاشة التجّار.</p>}
                    {packages && packages.length > 0 && (
                        <div className="grid grid-cols-2 gap-2">
                            {packages.map((p) => (
                                <button key={p.id} type="button" aria-pressed={draft.packageId === p.id} onClick={() => onChange(withPackage(draft, p, current))}
                                    className="adm-focusable text-sm" style={pickCss(draft.packageId === p.id)}>
                                    {p.ar}
                                    <span className="block text-[.75rem] mt-0.5" style={{ fontWeight: 500 }}>
                                        {arCount(p.max, LOCATIONS)}{p.active ? '' : ' • مخفية عن التجّار'}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {dated && (
                <div>
                    <label className="block text-xs font-bold mb-1.5" style={labelCss} htmlFor="grant-until">إلى آخر يوم</label>
                    <input id="grant-until" type="date" value={draft.until} min={riyadhDay(Date.now())} onChange={(e) => set({ until: e.target.value })} className="adm-focusable" style={fieldCss} />
                    <div className="flex flex-wrap gap-2 mt-2">
                        {SPANS.map((n) => <AdmButton key={n} size="sm" onClick={() => set({ until: riyadhDay(Date.now(), n) })}>بعد {admCount(n, DAYS, true)}</AdmButton>)}
                    </div>
                </div>
            )}

            {draft.kind === 'package' && showMoney && (
                <div className="flex items-end gap-3 flex-wrap">
                    <label className="text-xs font-bold" style={labelCss}>السعر الشهري (ر.س)
                        <span className="block mt-1"><AdmNumber value={draft.price} onChange={(price) => set({ price })} min={0} max={100000} fallback={0} decimals style={{ ...ADM_FIELD, width: '100%' }} /></span>
                    </label>
                    <label className="text-xs font-bold" style={labelCss}>النسبة المخصومة ٪
                        <span className="block mt-1"><AdmNumber value={draft.discount} onChange={(discount) => set({ discount })} min={0} max={100} fallback={0} style={{ ...ADM_FIELD, width: '100%' }} /></span>
                    </label>
                    <span className="text-[.85rem] font-bold" style={{ color: 'var(--adm-fg)' }}>يُسجَّل عليه {admMoney(netPrice(draft))} شهرياً قبل الضريبة</span>
                    {priceNote && <p className="text-[.78rem] w-full m-0 leading-relaxed" style={{ color: 'var(--adm-fg-2)' }}>{priceNote}</p>}
                </div>
            )}

            <div>
                <label className="block text-xs font-bold mb-1.5" style={labelCss} htmlFor="grant-notes">ملاحظة لك (لا يراها التاجر)</label>
                <textarea id="grant-notes" rows={2} maxLength={500} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} className="adm-focusable" style={fieldCss} />
            </div>

            {draft.kind !== 'end' && (
                <div className="flex items-center justify-between gap-3">
                    <span className="text-[.85rem] font-bold" style={{ color: 'var(--adm-fg)' }}>أرسل للتاجر رسالة بما حصل عليه</span>
                    <AdmSwitch on={draft.notify} onToggle={() => set({ notify: !draft.notify })} label="أرسل للتاجر رسالة بما حصل عليه" />
                </div>
            )}
        </div>
    );
};

export default SubscriptionGrantForm;
