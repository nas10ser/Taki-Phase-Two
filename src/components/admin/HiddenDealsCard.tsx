/**
 * HiddenDealsCard — «عروض أخفتها الإدارة» (v17.45).
 *
 * التاجرُ لا يستطيع إعادةَ عرضٍ أخفته الإدارة، فهذه القائمةُ وزرُّها هما الطريقُ الوحيد. و`refresh` يزيد كلّما
 * أُخفي عرضٌ من الشاشة نفسِها، فيظهر هنا بلا تحديث الصفحة.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { hiddenDealsRepository, type HiddenDeal } from '../../repositories/hiddenDealsRepository';
import { AdmButton, AdmEmpty, AdmError, AdmSection, AdmSkeleton, admNum } from './ui';

const day = (iso: string): string => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
};

type State = { kind: 'loading' } | { kind: 'missing' } | { kind: 'failed' } | { kind: 'ready'; total: number; rows: HiddenDeal[] };

const HiddenDealsCard: React.FC<{ refresh: number }> = ({ refresh }) => {
    const { customAlert, customConfirm } = useApp();
    const [state, setState] = useState<State>({ kind: 'loading' });
    const [busy, setBusy] = useState<string | null>(null);
    const asked = useRef(0);

    const load = useCallback(async () => {
        const mine = ++asked.current;
        const page = await hiddenDealsRepository.list();
        if (mine !== asked.current) return;
        setState(page === 'missing' ? { kind: 'missing' } : page ? { kind: 'ready', ...page } : { kind: 'failed' });
    }, []);
    useEffect(() => { void load(); return () => { asked.current += 1; }; }, [load, refresh]);

    const more = async () => {
        if (state.kind !== 'ready' || busy) return;
        const mine = asked.current;
        setBusy('more');
        const page = await hiddenDealsRepository.list(state.rows.length);
        setBusy(null);
        if (mine !== asked.current) return;
        if (!page || page === 'missing') { await customAlert('لم تصل بقية القائمة. أعد المحاولة.'); return; }
        const have = new Set(state.rows.map((r) => r.dealId));
        setState({ kind: 'ready', total: page.total, rows: [...state.rows, ...page.rows.filter((r) => !have.has(r.dealId))] });
    };

    const restore = async (d: HiddenDeal) => {
        if (busy) return;
        const yes = await customConfirm(
            `رفع الإخفاء عن «${d.name}»؟\n\nيعود إلى المشترين إن كان ظاهراً قبل الإخفاء وكان متجره يستطيع النشر الآن. ويصل التاجر إشعار.`,
            { yes: 'ارفع الإخفاء', no: 'رجوع' });
        if (!yes) return;
        setBusy(d.dealId);
        const r = await hiddenDealsRepository.restore(d.dealId);
        setBusy(null);
        await load();
        if (!r.ok) { await customAlert(`❌ ${r.message}`); return; }
        await customAlert(r.active
            ? `✅ رُفع الإخفاء عن «${d.name}» وعاد نشطاً. وصل التاجر إشعار.`
            : `✅ رُفع الإخفاء عن «${d.name}»، وهو متوقف الآن: يشغّله التاجر من «عروضي» متى كان متجره يستطيع النشر. وصله إشعار.`);
    };

    if (state.kind === 'missing') return null;
    return (
        <AdmSection
            icon="🚫"
            title="عروض أخفتها الإدارة"
            desc="لا يستطيع التاجر إعادتها بنفسه. تعود من هنا وحده."
            badge={state.kind === 'ready' && state.total > 0 ? { text: admNum(state.total), tone: 'warn' } : undefined}
            collapsible
            defaultOpen={false}
        >
            {state.kind === 'loading' && <AdmSkeleton rows={2} />}
            {state.kind === 'failed' && <AdmError message="لم تصل قائمة العروض المخفية." onRetry={() => void load()} />}
            {state.kind === 'ready' && !state.rows.length && (
                <AdmEmpty icon="✅" title="لا عرض مخفي الآن" hint="ما تخفيه من المخالفات أو البلاغات يظهر هنا." />
            )}
            {state.kind === 'ready' && state.rows.map((d) => (
                <div key={d.dealId} style={{
                    display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 0',
                    borderBottom: '1px solid var(--adm-border)',
                }}>
                    <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                        <a href={`/deal/${encodeURIComponent(d.dealId)}`} target="_blank" rel="noopener noreferrer" className="adm-focusable"
                            style={{ fontWeight: 800, fontSize: '.86rem', color: 'var(--adm-accent)', overflowWrap: 'anywhere' }}>{d.name}</a>
                        <div style={{ fontSize: '.76rem', color: 'var(--adm-fg-2)', overflowWrap: 'anywhere' }}>{d.store}{day(d.hiddenAt) && ` · أُخفي ${day(d.hiddenAt)}`}</div>
                        <div style={{ fontSize: '.78rem', color: 'var(--adm-fg)', marginTop: 3, overflowWrap: 'anywhere' }}>السبب: {d.reason}</div>
                    </div>
                    <AdmButton size="sm" disabled={!!busy} onClick={() => void restore(d)}>
                        {busy === d.dealId ? 'لحظة…' : '✅ ارفع الإخفاء'}
                    </AdmButton>
                </div>
            ))}
            {state.kind === 'ready' && state.rows.length < state.total && (
                <div style={{ marginTop: 10 }}>
                    <AdmButton size="sm" variant="ghost" disabled={!!busy} onClick={() => void more()}>{busy === 'more' ? 'لحظة…' : 'عرض المزيد'}</AdmButton>
                </div>
            )}
        </AdmSection>
    );
};

export default HiddenDealsCard;
