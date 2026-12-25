import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { subscriptionPayAdminRepository as repo, type PayTry, type PayTryStatus } from '../../repositories/subscriptionPayAdminRepository';
import { subDay } from '../../utils/subscription';
import { fmtSAR } from '../../utils/vat';
import { AdmButton, AdmError, AdmPill, AdmSkeleton, admCount, DAYS, type Tone } from './ui';

/**
 * محاولاتُ دفع الاشتراك من الموقع (v17.46): ما ينتظر قرارَ المدير أوّلاً، وسجلُّها كلُّه لمن يسأل «دفعتُ ولم تتفعّل».
 * القرارُ اثنان: تفعيلُ الباقة بما وصل، أو تسجيلُ أن المبلغ رُدّ — والردُّ نفسُه من لوحة ميسر، فلا يخرج من هنا مال.
 */
const STATUS: Record<PayTryStatus, [text: string, tone: Tone]> = {
    open: ['لم يصل دفعها بعد', 'neutral'],
    applied: ['فُعّلت بها الباقة', 'ok'],
    review: ['تنتظر القرار', 'warn'],
    returned: ['رُدّ مبلغها', 'neutral'],
    closed: ['لم تكتمل', 'neutral'],
};

/** لماذا تنتظر — وما الذي يصحّ فعلُه. */
export const tryProblem = (row: PayTry): string => {
    switch (row.problem) {
        case 'amount': return 'وصل مبلغ غير المبلغ المعروض. ردّه من لوحة ميسر، ثم سجّل ذلك هنا.';
        case 'missing': return 'لا تجدها ميسر بالمفتاح المحفوظ الآن، فلا نعرف هل وصل مالها. ابحث عنها في الحساب الذي كان قبله.';
        case 'test_money': return 'دُفعت بمفتاح تجربة، فلا مال وراءها.';
        case 'two_packages': return 'وصل مبلغها وللمتجر باقتان: الجارية والتي بعدها. فعّلها بعد أن تنتهي الأولى، أو ردّ المبلغ.';
        case 'exempt': return 'وصل مبلغها والمتجر معفى من الاشتراك. ألغِ إعفاءه ثم فعّلها، أو ردّ المبلغ.';
        case 'covered': return 'وصل مبلغها، وللمتجر باقة بلا مقابل تتجدد وحدها وتكفي هذا العدد من المواقع. ردّ المبلغ.';
        case 'account_gone': return 'وصل مبلغها بعد حذف حساب المتجر. ردّ المبلغ من لوحة ميسر، ثم سجّل ذلك هنا.';
        default: return 'وصل مبلغها وتعذّر تفعيل الباقة. اضغط «فعّل الباقة» لإعادة المحاولة، أو ردّ المبلغ.';
    }
};
const sar = (n: number) => `${fmtSAR(n)} ر.س`;

/** ما لا يُفعَّل به شيءٌ مهما أُعيد. */
const DEAD = new Set(['amount', 'missing', 'test_money', 'account_gone']);

const SubscriptionPayTries: React.FC<{ waiting: number; canEdit: boolean; onChanged: () => Promise<void> }> = ({ waiting, canEdit, onChanged }) => {
    const { customConfirm, customAlert, customPrompt } = useApp();
    const [all, setAll] = useState(false);
    const [rows, setRows] = useState<PayTry[] | null>(null);
    const [more, setMore] = useState(false);
    const [failed, setFailed] = useState(false);
    const [busy, setBusy] = useState<string | null>(null);
    const whole = useRef(all);
    whole.current = all;       // التبويبُ لحظةَ وصول الجواب، لا لحظةَ الضغط
    const turn = useRef(0);   // جوابُ القائمة السابقة لا يكتب فوق التي اختيرت بعدها

    const load = useCallback(async (whole: boolean, before: PayTry | null) => {
        const mine = ++turn.current;
        const r = await repo.tries(!whole, before?.createdAt ?? null).catch(() => ({ ok: false as const }));
        if (mine !== turn.current) return;
        setFailed(!r.ok);
        if (!r.ok) return;
        setRows((old) => (before && old ? [...old, ...r.rows] : r.rows));
        setMore(r.more);
    }, []);
    const show = all || waiting > 0;
    useEffect(() => {
        setRows(null); setMore(false); setFailed(false);
        if (show) void load(all, null);
        return () => { turn.current += 1; };
    }, [all, show, load]);

    const decide = async (row: PayTry, action: 'apply' | 'returned' | 'ask', note: string | null) => {
        setBusy(row.id);
        const r = await repo.decide(row.id, action, note).catch(() => ({ ok: false as const, error: 'انقطع الاتصال، ولا نعرف هل وصل الطلب. حدّث الصفحة وانظر.' }));
        await Promise.all([load(whole.current, null), onChanged()]);
        setBusy(null);
        await customAlert(r.ok === false ? r.error : action === 'apply' ? '✅ فُعّلت الباقة، ووصلت صاحبها فاتورتها.'
            : action === 'ask' ? '✅ نسأل ميسر عنها من جديد بالمفتاح المحفوظ الآن. حدّث هذه القائمة بعد قليل لترى الجواب.'
            : row.kind === 'trial' ? '✅ سُجّل.' : '✅ سُجّل، ووصلت صاحبها رسالة.');
    };
    const apply = async (row: PayTry) => {
        if (await customConfirm(`تفعّل باقة «${row.pkg}» لمتجر «${row.store}» بمبلغ ${sar(row.total)} الذي وصل؟`, { yes: 'فعّلها', no: 'إلغاء' })) await decide(row, 'apply', null);
    };
    const finish = async (row: PayTry) => {
        const note = await customPrompt(row.paidAt
            ? `رددت ${sar(row.total)} إلى «${row.store}» من لوحة ميسر؟\n\nاكتب رقم عملية الرد أو ما يذكّرك بها. لا يخرج مال من هنا: هذا تسجيل لما فعلته هناك.`
            : `تُنهي محاولة «${row.store}» لأن مالها لم يصل؟\n\nاكتب ما وجدته في ميسر.`, { confirmLabel: row.paidAt ? 'سجّل أنه رُدّ' : 'أنهها' });
        if (note !== null) await decide(row, 'returned', note);
    };

    const chip = (on: boolean, label: string, go: () => void) => (
        <button type="button" aria-pressed={on} onClick={go} className="min-h-[40px] px-3 rounded-full text-[.82rem] font-extrabold"
            style={{ border: '1px solid var(--adm-border)', background: on ? 'var(--adm-fg)' : 'transparent', color: on ? 'var(--adm-surface)' : 'var(--adm-fg-2)' }}>{label}</button>
    );

    return (
        <div className="mt-4 pt-3" style={{ borderTop: '1px solid var(--adm-border)' }}>
            <div className="flex gap-2 flex-wrap">
                {chip(!all && show, canEdit ? `ينتظر قرارك (${waiting})` : `ينتظر قرار المدير الأعلى (${waiting})`, () => setAll(false))}
                {chip(all, 'كل المحاولات', () => setAll(true))}
            </div>
            {show && failed && <div className="mt-3"><AdmError message="تعذّرت قراءة المحاولات." onRetry={() => { setFailed(false); void load(all, null); }} /></div>}
            {show && !failed && !rows && <div className="mt-3"><AdmSkeleton rows={2} /></div>}
            {show && rows?.length === 0 && <p className="text-[.82rem] mt-3" style={{ color: 'var(--adm-fg-3)' }}>{all ? 'لم يدفع أحد من الموقع بعد.' : 'لا شيء ينتظر قرارك.'}</p>}
            {show && rows?.map((row) => (
                <div key={row.id} className="mt-3 p-3" style={{ border: '1px solid var(--adm-border)', borderRadius: 'var(--adm-r-sm)' }}>
                    <div className="flex items-center gap-2 flex-wrap">
                        <b className="text-[.9rem]" style={{ color: 'var(--adm-fg)' }}>{row.kind === 'trial' ? 'دفعة تجربة' : row.store || 'متجر بلا اسم'}</b>
                        <AdmPill tone={STATUS[row.status][1]}>{row.kind === 'trial' && row.status === 'applied' ? 'وصل ريالها' : STATUS[row.status][0]}</AdmPill>
                        <b className="text-[.9rem]" style={{ color: 'var(--adm-fg)', marginInlineStart: 'auto' }}>{sar(row.total)}</b>
                    </div>
                    <p className="text-[.8rem] mt-1" style={{ color: 'var(--adm-fg-2)' }}>
                        {row.kind === 'package' && `باقة «${row.pkg}»، ${admCount(row.days, DAYS)} · `}{subDay(row.createdAt, true)}{row.env === 'test' ? ' · بمفتاح تجربة' : ''}
                    </p>
                    {row.ref && <p className="text-[.75rem] mt-1" style={{ color: 'var(--adm-fg-3)' }}>رقم الفاتورة في ميسر: <bdi dir="ltr" style={{ userSelect: 'all' }}>{row.ref}</bdi></p>}
                    {row.note && <p className="text-[.8rem] mt-1" style={{ color: 'var(--adm-fg-2)' }}>ملاحظتك: {row.note}</p>}
                    {row.status === 'review' && (
                        <>
                            <p className="text-[.82rem] font-bold leading-relaxed mt-2" style={{ color: 'var(--adm-warn)' }}>{tryProblem(row)}</p>
                            {canEdit && (
                                <div className="flex gap-2 flex-wrap mt-2">
                                    {!DEAD.has(row.problem || '') && <AdmButton variant="primary" size="sm" disabled={busy !== null} onClick={() => void apply(row)}>{busy === row.id ? 'جارٍ التنفيذ…' : 'فعّل الباقة'}</AdmButton>}
                                    {row.problem === 'missing' && <AdmButton size="sm" disabled={busy !== null || row.asking} onClick={() => void decide(row, 'ask', null)}>{row.asking ? 'نسأل ميسر عنها…' : 'اسأل ميسر من جديد'}</AdmButton>}
                                    <AdmButton size="sm" disabled={busy !== null} onClick={() => void finish(row)}>{row.paidAt ? 'رددت المبلغ' : 'أنهها'}</AdmButton>
                                </div>
                            )}
                        </>
                    )}
                </div>
            ))}
            {show && more && !!rows?.length && <div className="mt-3"><AdmButton size="sm" onClick={() => void load(all, rows[rows.length - 1])}>المزيد</AdmButton></div>}
        </div>
    );
};

export default SubscriptionPayTries;
