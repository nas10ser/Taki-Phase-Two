import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { subscriptionAdminRepository, type StoreRead, type StoreSubscriptionAdmin } from '../../repositories/subscriptionAdminRepository';
import { arCount, LOCATIONS } from '../../utils/arPlural';
import { subDay, type MySubscription } from '../../utils/subscription';
import { currentPackage, draftProblem, GRANT_KINDS, grantParams, netPrice, newDraft, stateLabel, type GrantDraft } from '../../utils/subscriptionGrant';
import SubscriptionGrantForm, { usePackageCatalogue } from './SubscriptionGrantForm';
import { ADM_FIELD, AdmButton, AdmError, AdmNumber, AdmPill, AdmSkeleton, admCount, admMoney, DAYS, DEALS } from './ui';

/** ما سيُحفظ بجملةٍ واحدة — تُقرأ قبل الضغط. */
export const grantSummary = (d: GrantDraft, packageName: string | null, showMoney: boolean): string => {
    const day = subDay(`${d.until}T12:00:00+03:00`, true);
    if (d.kind === 'package') return `${packageName ?? 'باقة'} إلى آخر يوم ${day}${showMoney ? `، بسعر ${admMoney(netPrice(d))} شهرياً قبل الضريبة` : ''}.`;
    if (d.kind === 'free') return `أيام مجانية إلى آخر يوم ${day}.`;
    return d.kind === 'exempt' ? 'إعفاء دائم من الاشتراك.' : 'إنهاء باقته الآن.';
};

/** سطورُ الحالة كما يقولها الخادمُ عن هذا المتجر. */
const facts = (s: MySubscription, x: StoreSubscriptionAdmin, showMoney: boolean): string[] => {
    const out: string[] = [];
    if (s.pkg && s.state === 'paid') out.push(`الباقة: ${s.pkg.ar}`);
    // الباقةُ المسمّاةُ فوقه أوسعُ ما يسري له، وقد تكون مشتراه من التطبيق: وسعرُنا سعرُ باقتنا وحدها
    const agreed = currentPackage(x);
    if (showMoney && agreed.price !== null && s.pkg?.id === agreed.packageId) {
        const net = netPrice({ price: agreed.price, discount: agreed.discount });
        out.push(net > 0 ? `سعرها عليه: ${admMoney(net)} شهرياً قبل الضريبة` : 'باقته بلا مقابل');
    }
    // باقتان: لكلٍّ موعدُها — نهايةُ الثانية بجوار اسم الأولى وعدٌ بأيّامٍ ليست لها.
    const last = s.state === 'paid' ? s.endsAt : null;
    const next = last ? s.nextPkg : null;
    if (next && last) out.push(
        `تنتهي${next.startsIn === 0 ? ' اليوم' : ''}: ${subDay(next.startsAt, true)}${next.startsIn ? ` (بقي ${admCount(next.startsIn, DAYS)})` : ''}`,
        `وبعدها: ${next.ar}${next.renews ? '، بلا مقابل وتتجدد وحدها' : ` حتى ${subDay(last, true)}`}`,
    );
    else if (s.endsAt) out.push(`${s.state === 'ended' ? 'انتهت' : s.endsRenews ? 'تتجدد' : s.daysLeft === 0 ? 'تنتهي اليوم' : 'تنتهي'}: ${subDay(s.endsAt, true)}${s.daysLeft && s.state !== 'ended' ? ` (بقي ${admCount(s.daysLeft, DAYS)})` : ''}`);
    if (s.freeLeft) out.push(`أيام مجانية محفوظة له${s.state === 'paid' ? ' بعد باقته' : ''}: ${admCount(s.freeLeft, DAYS)}`);
    if (s.appStore) {
        const on = s.renewsAt && !s.endsRenews ? ` في ${subDay(s.renewsAt, true)}` : '';
        out.push(`مشترك من ${s.appStore === 'apple' ? 'App Store' : 'Google Play'}، ${s.paymentFailed ? 'وتعذّر هناك تحصيل تجديده' : s.appRenews ? `ويُجدَّد له من هناك${on}${s.appStore === 'apple' ? '، ما لم يكن أوقفه' : ''}` : 'وأوقف التجديد من هناك'}`);
    }
    else if (s.state === 'paid' && !next) out.push(s.renews ? 'تُجدَّد وحدها' : 'لا تُجدَّد وحدها');
    if (s.needsVerification) out.push('غير موثّق: لا ينشر، ولا تجري أيامه حتى يُوثَّق');
    out.push(`سقف المواقع: ${arCount(s.maxLocations, LOCATIONS)}${x.customCap !== null ? ' (سقف خاص بهذا المتجر)' : ''}`);
    return out;
};

/**
 * اشتراكُ متجرٍ بعينه في نافذته (v17.45): حالتُه من الخادم · ما تمنحه له الإدارة · وسقفُ مواقعه بحفظٍ مستقلّ.
 */
const StoreSubscriptionPanel: React.FC<{
    storeId: string;
    storeName: string;
    canEdit: boolean;
    showMoney: boolean;
    onSaved: () => void;
}> = ({ storeId, storeName, canEdit, showMoney, onSaved }) => {
    const { customConfirm, customAlert } = useApp();
    const { packages, reload: reloadPackages } = usePackageCatalogue();
    const [read, setRead] = useState<StoreRead | null>(null);
    const [draft, setDraft] = useState<GrantDraft | null>(null);
    const [cap, setCap] = useState<number>(1);
    const [busy, setBusy] = useState<null | 'grant' | 'cap'>(null);
    const alive = useRef(true);

    const load = useCallback(async () => {
        const r = await subscriptionAdminRepository.store(storeId);
        if (!alive.current) return;
        setRead(r);
        if (r.kind === 'ready') setCap(r.store.customCap ?? r.store.sub.maxLocations);
    }, [storeId]);
    useEffect(() => {
        alive.current = true;
        void load();
        return () => { alive.current = false; };
    }, [load]);

    // النموذجُ يبدأ بباقة المتجر كما هي (السعرُ المتّفق عليه وموعدُ نهايتها) بعد أن تصل القراءتان، ولا يُعاد ملؤه فوق ما
    // اختاره المدير. وحالةٌ تعذّرت قراءتُها لا يُبنى عليها نموذج: سعرُ الكتالوج كان سيُكتب فوق سعرٍ لم نره.
    const store = read?.kind === 'ready' ? read.store : null;
    const ready = (store !== null || read?.kind === 'old') && packages !== undefined;
    useEffect(() => { if (ready) setDraft((d) => d ?? newDraft(packages ?? [], Date.now(), store && currentPackage(store))); }, [ready, packages, store]);

    const save = async () => {
        if (!draft || busy) return;
        const problem = draftProblem(draft, packages ?? [], Date.now());
        if (problem) { await customAlert(problem); return; }
        const name = packages?.find((p) => p.id === draft.packageId)?.ar ?? null;
        if (!(await customConfirm(`${storeName}\n\n${grantSummary(draft, name, showMoney)}\n${GRANT_KINDS.find((k) => k.kind === draft.kind)!.hint}\n\nتحفظ؟`))) return;
        setBusy('grant');
        const res = await subscriptionAdminRepository.grant(storeId, grantParams(draft, !showMoney && store !== null)).catch(() => ({ ok: false as const, error: 'انقطع الاتصال، ولا نعرف هل حُفظ. أغلق النافذة وافتحها وانظر الحالة.' }));
        if (alive.current) setBusy(null);
        await load();
        if (!res.ok) { await customAlert(res.error); return; }
        const kept = res.sub?.freeLeft ?? 0;
        const nothing = draft.kind === 'end' && res.ended === false;
        const lines = [nothing ? 'ليست له باقة منا سارية، فلم يتغيّر في اشتراكه شيء.' : '✅ حُفظ.'];
        if (res.paused > 0) lines.push(`وتوقّف من عروضه ${admCount(res.paused, DEALS)}.`);
        if (res.atMorning) lines.push('وتتوقّف عروضه وتصله الرسالة صباحاً: لا نوقف عرضاً ولا نرسل رسالة ليلاً.');
        if (draft.kind === 'free' && kept > 0) lines.push(`له باقة سارية، فحُفظت له ${admCount(kept, DAYS)} تبدأ بعد نهايتها، وتصله رسالة حينها.`);
        else if (draft.kind !== 'end' && res.told !== null) lines.push(res.told ? 'وأُرسلت له رسالة.' : 'ولم تُرسل له رسالة.');
        if (res.sub?.appStore && draft.kind === 'end') lines.push('وما اشترك به من متجر التطبيقات باقٍ، ويلغيه هو من جواله.');
        await customAlert(lines.join('\n'));
        onSaved();
    };

    const saveCap = async (value: number) => {
        if (busy) return;
        const text = value === 0 ? 'يعود سقف مواقعه إلى سقف باقته.' : `يصير سقف مواقعه ${arCount(value, LOCATIONS, true)}، ويبقى له مهما تغيّرت باقته. وإن كانت باقته السارية أوسع عُمل بها.`;
        if (!(await customConfirm(`${storeName}\n\n${text}\nإن نزل السقف عمّا يستعمله الآن توقّف ما زاد من عروضه.\n\nتحفظ؟`))) return;
        setBusy('cap');
        const res = await subscriptionAdminRepository.setCap(storeId, value).catch(() => ({ ok: false as const, error: 'انقطع الاتصال، ولا نعرف هل حُفظ. أغلق النافذة وافتحها وانظر الحالة.' }));
        if (alive.current) setBusy(null);
        await load();
        await customAlert(!res.ok ? res.error
            : res.atMorning ? `✅ حُفظ. ينزل سقف مواقعه صباحاً${value > 0 ? ` إلى ${arCount(value, LOCATIONS, true)}` : ''}، ومعه يتوقّف ما زاد من عروضه.`
                : `✅ سقف المواقع الآن: ${arCount(res.sub?.maxLocations ?? value, LOCATIONS)}.${res.paused > 0 ? `\nوتوقّف من عروضه ${admCount(res.paused, DEALS)}.` : ''}`);
        if (res.ok) onSaved();
    };

    const box: React.CSSProperties = { background: 'var(--adm-surface-2)', border: '1px solid var(--adm-border)', borderRadius: 'var(--adm-r-sm)', padding: 14 };
    const label = read?.kind === 'ready' ? stateLabel(read.store.sub.state) : null;
    return (
        <div className="space-y-4">
            <div style={box}>
                <div className="text-sm font-extrabold mb-2 flex items-center gap-2" style={{ color: 'var(--adm-fg)' }}>
                    الاشتراك {label && <AdmPill tone={label.tone}>{label.label}</AdmPill>}
                </div>
                {!read && <AdmSkeleton rows={1} />}
                {read?.kind === 'old' && <p className="text-[.8rem]" style={{ color: 'var(--adm-fg-2)' }}>تظهر حالة هذا المتجر هنا بعد تشغيل أمر تحديث خادم جدة.</p>}
                {read?.kind === 'failed' && <AdmError message="تعذّرت قراءة اشتراك هذا المتجر." onRetry={() => { setRead(null); void load(); }} />}
                {read?.kind === 'ready' && (
                    <ul className="text-[.82rem] leading-relaxed" style={{ color: 'var(--adm-fg-2)', listStyle: 'none', padding: 0, margin: 0 }}>
                        {facts(read.store.sub, read.store, showMoney).map((l) => <li key={l}>{l}</li>)}
                        {read.store.notes && <li>ملاحظتك: {read.store.notes}</li>}
                    </ul>
                )}
            </div>

            {!canEdit && <p className="text-[.8rem] font-bold" style={{ color: 'var(--adm-fg-3)' }}>تعديل الاشتراكات ليس ضمن صلاحياتك.</p>}
            {canEdit && draft && ready && (
                <div style={box}>
                    <SubscriptionGrantForm draft={draft} onChange={setDraft} packages={packages} onRetry={reloadPackages} showMoney={showMoney} current={store && currentPackage(store)} />
                    <div className="mt-4"><AdmButton full variant="primary" disabled={busy !== null} onClick={() => void save()}>{busy === 'grant' ? 'جارٍ الحفظ…' : 'احفظ'}</AdmButton></div>
                </div>
            )}

            {canEdit && read?.kind === 'ready' && (
                <div style={box}>
                    <div className="text-sm font-extrabold mb-1" style={{ color: 'var(--adm-fg)' }}>سقف المواقع</div>
                    <p className="text-[.8rem] mb-2" style={{ color: 'var(--adm-fg-2)' }}>
                        {read.store.customCap === null ? 'يتبع باقته. ولك أن تضع له سقفاً خاصاً يبقى مهما تغيّرت باقته.' : 'له سقف خاص وضعته الإدارة.'}
                    </p>
                    <div className="flex items-center gap-2 flex-wrap">
                        <AdmNumber value={cap} onChange={setCap} min={1} max={500} fallback={read.store.sub.maxLocations} style={{ ...ADM_FIELD, width: '100%' }} />
                        <AdmButton disabled={busy !== null || cap < 1 || cap === (read.store.customCap ?? read.store.sub.maxLocations)} onClick={() => void saveCap(cap)}>{busy === 'cap' ? 'جارٍ الحفظ…' : 'احفظ سقفاً خاصاً'}</AdmButton>
                        {read.store.customCap !== null && <AdmButton variant="ghost" disabled={busy !== null} onClick={() => void saveCap(0)}>أعِده إلى سقف باقته</AdmButton>}
                    </div>
                </div>
            )}
        </div>
    );
};

export default StoreSubscriptionPanel;
