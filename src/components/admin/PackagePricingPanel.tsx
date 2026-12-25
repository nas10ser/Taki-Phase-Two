import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { packageRepository, type CapSync } from '../../repositories/packageRepository';
import { effectivePrice, type LocationPackage } from '../../data/packages';
import { arCount, LOCATIONS } from '../../utils/arPlural';
import { PACKAGE_DAYS_MAX } from '../../../shared/vatMath';
import { fieldCss, labelCss } from './sellerStyles';
import { ADM_FIELD, AdmButton, AdmError, AdmNumber, AdmSection, AdmSelect, AdmSkeleton, AdmSwitch, admCount, admMoney, DAYS, STORES } from './ui';

/** لماذا لا تُحفظ الباقات — أو لا شيء. */
export const catalogueProblem = (packages: LocationPackage[]): string | null => {
    if (!packages.some((p) => p.active)) return 'أبقِ باقة ظاهرة واحدة على الأقل، وإلا لم يجد التاجر ما يشترك به.';
    if (packages.some((p) => !p.ar.trim() || !p.en.trim())) return 'اكتب اسم كل باقة بالعربية وبالإنجليزية.';
    if (packages.some((p) => !(p.discount >= 0 && p.discount <= 100))) return 'النسبة المخصومة بين صفر و100.';
    return null;
};

/** سقوفُ الباقات كلِّها (والمخفيّةُ منها: قد يكون عليها متاجر) والباقةُ الافتراضيّة: أتغيّر منها شيءٌ في هذا الحفظ؟ */
const capsOf = (all: LocationPackage[], defaultId: number | null): string => JSON.stringify([defaultId, ...all.map((p) => [p.id, p.max])]);

/** ما وصل المشتركين بعد الحفظ، بجملٍ تُعرض كما هي. حفظٌ لم يغيّر سقفاً لا يُحدَّث صاحبُه عن السقوف الخاصّة. */
export const syncLines = (r: CapSync | null, capsChanged = true): string[] => {
    if (!r) return ['لكن لم نتأكد من وصول عدد المواقع الجديد إلى المشتركين. اضغط «احفظ الباقات» مرة أخرى.'];
    const out: string[] = [];
    if (r.updated > 0) out.push(`تغيّر سقف المواقع عند ${admCount(r.updated, STORES, true)}.`);
    if (r.more) out.push('وبقية المتاجر يصلها السقف الجديد تباعاً من الخادم.');
    if (capsChanged && r.specialCount > 0) {
        const names = r.special.slice(0, 5).map((s) => `«${s.name}» (${s.max})`).join('، ');
        out.push(`ولم يتغيّر عند ${admCount(r.specialCount, STORES, true)} لها سقف خاص وضعته الإدارة${names ? `: ${names}${r.specialCount > 5 ? '، وغيرها' : ''}` : ''}.`);
    }
    return out;
};

const isFree = (p: LocationPackage): boolean => p.active && effectivePrice(p) <= 0;

const newPackage = (all: LocationPackage[]): LocationPackage => {
    const last = all[all.length - 1];
    return {
        // رقمٌ لم يُستعمل قطّ: متاجرُ قد تكون على رقمٍ قديم، ولذلك لا تُحذف باقةٌ محفوظة بل تُخفى.
        id: all.reduce((m, p) => Math.max(m, p.id), 0) + 1,
        max: (last?.max ?? 0) + 5, price: last?.price ?? 200, discount: 0, durationDays: last?.durationDays ?? 30,
        ar: '', en: '', active: true,
    };
};

/** باقاتُ المواقع وأسعارُها (v17.45): قائمةٌ واحدة يقرؤها التاجرُ ويُحاسَب بها، ومعها سقفُ من لا باقةَ له. */
const PackagePricingPanel: React.FC<{ onSaved?: () => void }> = ({ onSaved }) => {
    const { customAlert, customConfirm, isSuperAdmin } = useApp();
    const [packages, setPackages] = useState<LocationPackage[] | null | undefined>(undefined);
    const [defaultId, setDefaultId] = useState<number | null>(null);
    /** أرقامُ الباقات المحفوظة على الخادم: لا تُحذف. */
    const [saved, setSaved] = useState<ReadonlySet<number>>(new Set());
    const [dirty, setDirty] = useState(false);
    const [saving, setSaving] = useState(false);
    const alive = useRef(true);
    const savedCaps = useRef('');
    const savedFree = useRef<ReadonlySet<number>>(new Set());

    const load = useCallback(async () => {
        const c = await packageRepository.loadCatalogue().catch(() => null);
        if (!alive.current) return;
        setPackages(c ? c.packages : null);
        setDefaultId(c?.defaultId ?? null);
        savedCaps.current = c ? capsOf(c.packages, c.defaultId) : '';
        savedFree.current = new Set(c?.packages.filter(isFree).map((p) => p.id) ?? []);
        setSaved(new Set(c?.packages.map((p) => p.id) ?? []));
        setDirty(false);
    }, []);
    useEffect(() => {
        alive.current = true;
        void load();
        return () => { alive.current = false; };
    }, [load]);

    const list = packages ?? [];
    const change = (next: LocationPackage[]) => { setPackages(next); setDirty(true); };
    // حقلُ الرقم يُبلّغ عند كلّ خروجٍ منه ولو لم يتغيّر: لا يُوسَم «لم يُحفظ» ما لم يتغيّر فعلاً.
    const update = (id: number, patch: Partial<LocationPackage>) => {
        const same = list.some((p) => p.id === id && (Object.keys(patch) as Array<keyof LocationPackage>).every((k) => p[k] === patch[k]));
        if (!same) change(list.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    };
    const shown = list.filter((p) => p.active);
    // الباقةُ الافتراضيّة إن أُخفيت أو غابت: أوّلُ باقةٍ ظاهرة، ويراها المديرُ هنا قبل أن يحفظ.
    const base = shown.find((p) => p.id === defaultId) ?? shown[0];

    const save = async () => {
        if (saving) return;
        const problem = catalogueProblem(list);
        if (problem) { await customAlert(problem); return; }
        if (!base) return;
        // باقةٌ بلا مقابل يفعّلها أيُّ تاجرٍ بنفسه: لا تصير كذلك بخطأِ كتابةٍ في السعر أو النسبة.
        const freed = list.filter((p) => isFree(p) && !savedFree.current.has(p.id)).map((p) => `«${p.ar}»`).join('، ');
        if (freed && !(await customConfirm(`بلا مقابل بعد هذا الحفظ: ${freed}.\nيفعّل التاجر الباقة التي بلا مقابل بنفسه، ولا يدفع شيئاً.\n\nهل تحفظ؟`, { yes: 'احفظها بلا مقابل', no: 'رجوع' }))) return;
        const capsChanged = capsOf(list, base.id) !== savedCaps.current;
        setSaving(true);
        const res = await packageRepository.saveCatalogue({ packages: list, defaultId: base.id })
            .catch(() => ({ success: false, error: 'انقطع الاتصال، ولا نعرف هل حُفظت الباقات. حدّث الصفحة وانظر قبل أن تعيد.' }));
        const sync = res.success ? await packageRepository.syncCaps().catch(() => null) : null;
        if (res.success) await load();
        if (alive.current) {
            setSaving(false);
            if (res.success && !sync) setDirty(true);
        }
        await customAlert(res.success ? ['✅ حُفظت الباقات.', ...syncLines(sync, capsChanged)].join('\n') : (res.error ?? 'لم تُحفظ الباقات.'));
        if (res.success) onSaved?.();
    };

    return (
        <AdmSection icon="💎" title="باقات المواقع والأسعار" collapsible defaultOpen={false}
            desc="يراها التاجر في «اشتراك متجرك» حين يكون الاشتراك ملزماً. تغيير السعر يسري على من يدفع بعده، وتغيير عدد المواقع يصل المشتركين أيضاً.">
            {packages === undefined && <AdmSkeleton rows={3} height={96} />}
            {packages === null && <AdmError message="تعذّرت قراءة الباقات، ولا يُحفظ شيء قبل قراءتها." onRetry={() => { setPackages(undefined); void load(); }} />}
            {packages && (
                <div className="space-y-3">
                    {!isSuperAdmin && <p className="text-[.8rem] font-bold" style={{ color: 'var(--adm-fg-3)' }}>أسعار الباقات يغيّرها المدير الأعلى وحده.</p>}
                    {list.map((p) => (
                        <fieldset key={p.id} disabled={!isSuperAdmin || saving} className="min-w-0"
                            style={{ background: 'var(--adm-surface-2)', border: '1px solid var(--adm-border)', borderRadius: 'var(--adm-r-sm)', padding: 12, margin: 0 }}>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                <label className="text-xs font-bold" style={labelCss}>الاسم بالعربية
                                    <input value={p.ar} maxLength={40} onChange={(e) => update(p.id, { ar: e.target.value })} className="adm-focusable mt-1" style={fieldCss} />
                                </label>
                                <label className="text-xs font-bold" style={labelCss}>الاسم بالإنجليزية
                                    <input value={p.en} maxLength={40} dir="ltr" onChange={(e) => update(p.id, { en: e.target.value })} className="adm-focusable mt-1" style={fieldCss} />
                                </label>
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-2">
                                {([
                                    { label: 'عدد المواقع', value: p.max, min: 1, max: 500, fallback: 1, set: (max: number) => update(p.id, { max }) },
                                    { label: 'المدة (يوم)', value: p.durationDays, min: 1, max: PACKAGE_DAYS_MAX, fallback: 30, set: (durationDays: number) => update(p.id, { durationDays }) },
                                    { label: 'سعر المدة كلها (ر.س)', value: p.price, min: 0, max: 1000000, fallback: 0, decimals: true, set: (price: number) => update(p.id, { price }) },
                                    // عددٌ صحيح كعمود المتجر `discount_percentage` (integer): كسرٌ هنا يُعرض بسعرٍ ويُحفظ بغيره. والكسرُ مكانُه السعر.
                                    { label: 'النسبة المخصومة ٪', value: p.discount, min: 0, max: 100, fallback: 0, set: (discount: number) => update(p.id, { discount }) },
                                ]).map((f) => (
                                    <label key={f.label} className="text-xs font-bold" style={labelCss}>{f.label}
                                        <span className="block mt-1">
                                            <AdmNumber value={f.value} onChange={f.set} min={f.min} max={f.max} fallback={f.fallback} decimals={f.decimals} style={{ ...ADM_FIELD, width: '100%' }} />
                                        </span>
                                    </label>
                                ))}
                            </div>
                            <div className="flex items-center justify-between gap-3 flex-wrap mt-3">
                                <span className="text-[.82rem] font-bold" style={{ color: 'var(--adm-fg)' }}>
                                    {effectivePrice(p) > 0 ? `يدفع التاجر ${admMoney(effectivePrice(p))} كل ${admCount(p.durationDays, DAYS)} قبل الضريبة` : 'باقة بلا مقابل'}، و{arCount(p.max, LOCATIONS)} على الأكثر
                                </span>
                                <span className="flex items-center gap-2 text-[.8rem] font-bold" style={{ color: 'var(--adm-fg-2)' }}>
                                    {p.active ? 'ظاهرة للتجّار' : 'مخفية عن التجّار'}
                                    <AdmSwitch on={p.active} disabled={!isSuperAdmin || saving} onToggle={() => update(p.id, { active: !p.active })} label={`إظهار ${p.ar || 'الباقة'} للتجّار`} />
                                    {!saved.has(p.id) && <AdmButton size="sm" variant="ghost" onClick={() => change(list.filter((x) => x.id !== p.id))}>أزِلها</AdmButton>}
                                </span>
                            </div>
                        </fieldset>
                    ))}
                    {base && (
                        <fieldset disabled={!isSuperAdmin || saving} style={{ border: 0, padding: 0, margin: 0 }}>
                            <AdmSelect
                                label="سقف المواقع لمتجر لا باقة له"
                                value={String(base.id)}
                                onChange={(v) => { setDefaultId(Number(v)); setDirty(true); }}
                                options={shown.map((p) => ({ value: String(p.id), label: `كسقف «${p.ar}»: ${arCount(p.max, LOCATIONS)}` }))}
                            />
                        </fieldset>
                    )}
                    {isSuperAdmin && (
                        <div className="flex gap-2 flex-wrap">
                            <AdmButton disabled={saving} onClick={() => change([...list, newPackage(list)])}>➕ أضف باقة</AdmButton>
                            <AdmButton variant="primary" disabled={saving || !dirty} onClick={() => void save()}>{saving ? 'جارٍ الحفظ…' : dirty ? 'احفظ الباقات' : '✓ محفوظة'}</AdmButton>
                        </div>
                    )}
                </div>
            )}
        </AdmSection>
    );
};

export default PackagePricingPanel;
