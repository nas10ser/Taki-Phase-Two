import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { iapIsStoreFlow } from '../../native/iap';
import { subscriptionPayRepository } from '../../repositories/subscriptionPayRepository';
import { subscriptionPayAdminRepository as repo, type PayGate, type PayGateRead, type PayWrite } from '../../repositories/subscriptionPayAdminRepository';
import { jumpToAnchor } from '../../utils/anchorJump';
import { payIdFrom, type PayLook, type PayOutcome } from '../../utils/subscriptionPay';
import { subDay } from '../../utils/subscription';
import { PayReturn } from '../SubscriptionPay';
import SubscriptionPayTries from './SubscriptionPayTries';
import { ADM_FIELD, AdmButton, AdmError, AdmPill, AdmSection, AdmSkeleton } from './ui';

/**
 * «الدفع من الموقع» (v17.46): مفتاحُ حساب تاكي في ميسر ⇐ فحصُه من خادمنا ⇐ ريالُ تجربةٍ يدفعه المدير ⇐ فتحُ الدفع للتجار.
 * القاعدةُ ترفض الفتحَ قبل أن يكتمل الريالُ بالمفتاح الحيّ، ومفتاحٌ جديدٌ يُعيدها إلى أوّلها.
 *
 * الاسمُ والزرُّ «افحص المفتاح» مثبَّتان: تنبيهُ القاعدة حين ترفض البوّابةُ المفتاحَ يُسمّيهما.
 */

/** عنوانُ خادم جدة كما تراه ميسر: المفتاحُ الحيُّ لا يعمل إلّا من عنوانٍ في قائمتها. */
const SERVER_IP = '207.127.99.122';
const CARD_ID = 'website-payment';

const FG2: React.CSSProperties = { color: 'var(--adm-fg-2)' };

/** لماذا لم يعمل المفتاحُ أو لم تُفتح صفحةُ التجربة. */
export const gateReason = (why: string): string => {
    switch (why) {
        case 'no_key': return 'لم يُحفظ مفتاح بعد.';
        case 'refused':
            return `رفضت ميسر المفتاح من خادمنا. تأكد في لوحة ميسر أن عنوان خادمنا ${SERVER_IP} ضمن العناوين المسموحة، وأن المفتاح لم يُبدَّل، ثم افحصه ثانية.`;
        case 'unreachable': case 'gateway_silent': case 'silent': return 'لم تُجب ميسر الآن، والمفتاح محفوظ كما هو. أعد المحاولة بعد قليل.';
        case 'rejected': return 'لم تفتح ميسر صفحة الدفع مع أن المفتاح وصلها. تأكد في لوحة ميسر أن حسابك مفعّل ويقبل الدفع، ثم أعد دفعة التجربة. وإن تكرر فراسل دعم ميسر.';
        // الرفضُ عند فتح الصفحة له سببان، والبطاقةُ تعرض أيَّهما وقع بعد كلّ محاولة
        case 'gateway_refused': return 'لم تفتح ميسر صفحة الدفع. السبب مكتوب في خطوة «فحصه من خادمنا» من هذه البطاقة.';
        case 'forbidden': case 'FORBIDDEN': return 'هذا القرار للمدير الأعلى وحده.';
        case 'slow_down': case 'RATE_LIMITED': return 'محاولات كثيرة متتالية. انتظر قليلاً ثم أعد المحاولة.';
        case 'NOT_READY': return 'تعمل هذه البطاقة بعد تشغيل أمر تحديث خادم جدة.';
        case 'AUTH_REQUIRED': return 'انتهت جلستك. سجّل الدخول من جديد.';
        default: return 'لم يصلنا جواب الخادم. تحقق من اتصالك ثم أعد المحاولة.';
    }
};

/** ريالُ التجربة بعد العودة من البوّابة — للمدير، فلا تقول «باقتك». */
export const trialOutcome = (look: PayLook, _isRTL?: boolean, asking = true): PayOutcome => {
    switch (look.status) {
        case 'applied': return look.test ? { icon: '✅', done: true, title: 'نجحت التجربة بمفتاح تجربة', body: 'عملت صفحة الدفع ووصل جوابها، بلا مال حقيقي. احفظ المفتاح السري الذي يبدأ بـ sk_live ثم أعد التجربة به، فلا يُفتح الدفع للتجار إلا بعدها.' } : { icon: '✅', done: true, title: 'نجحت التجربة', body: 'وصل ريال التجربة إلى حساب تاكي في ميسر، وتأكدنا منه من خادمنا. تابع الخطوة التالية في هذه البطاقة.' };
        case 'review': return { icon: '🕓', done: true, title: 'وصل مبلغ غير ريال التجربة', body: 'تجده في «ينتظر قرارك» أسفل هذه البطاقة. راجعه ثم أعد التجربة.' };
        case 'open':
            if (look.failed) return { icon: '✖️', done: true, title: 'لم تنجح عملية الدفع', body: 'لم يصل ريال التجربة. أعدها متى شئت، أو جرّب بطاقة أخرى.' };
            return { icon: '⏳', done: false, title: 'لم يصل ريال التجربة بعد', body: (asking ? 'إن أكملت الدفع فانتظر لحظات: نسأل ميسر الآن.' : 'إن أكملت الدفع فلا تدفع مرة ثانية: نتابعه مع ميسر، وتظهر نتيجته في هذه البطاقة.') + (look.url ? ' وإن لم تُكمله فأكمله من هنا.' : '') };
        default: return { icon: '✖️', done: true, title: 'لم تكتمل التجربة', body: 'لم يصل ريال التجربة. أعدها متى شئت.' };
    }
};

const Step: React.FC<{ n: number; title: string; done: boolean; state: string; children?: React.ReactNode }> = ({ n, title, done, state, children }) => (
    <li style={{ borderTop: '1px solid var(--adm-border)', padding: '12px 0', listStyle: 'none' }}>
        <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[.9rem] font-extrabold" style={{ color: 'var(--adm-fg)' }}>{done ? '✅' : `${n}.`} {title}</span>
            <span className="text-[.8rem]" style={FG2}>{state}</span>
        </div>
        {children && <div className="mt-2">{children}</div>}
    </li>
);

type Busy = null | 'key' | 'check' | 'trial' | 'open';
const PROBLEM: Record<string, string> = { refused: 'المفتاح مرفوض', silent: 'ميسر لا تجيب', rejected: 'لا تُفتح صفحة الدفع' };

const SubscriptionPayCard: React.FC = () => {
    const { customConfirm, customAlert } = useApp();
    const history = useHistory();
    const { search } = useLocation();
    const [read, setRead] = useState<PayGateRead | null>(null);
    const [key, setKey] = useState('');
    const [busy, setBusy] = useState<Busy>(null);
    const [payId, setPayId] = useState<string | null>(() => payIdFrom(search));
    const alive = useRef(true);
    const inApp = iapIsStoreFlow();

    const load = useCallback(async () => {
        const r = await repo.gate().catch((): PayGateRead => ({ kind: 'failed' }));
        if (alive.current) setRead(r);
    }, []);
    useEffect(() => {
        alive.current = true;
        void load();
        return () => { alive.current = false; };
    }, [load]);
    // زرُّ «رجوع» من صفحة البوّابة قد يُعيد الشاشةَ كما تُركت، وأزرارُها مقفلة.
    useEffect(() => {
        const back = () => setBusy((b) => (b === 'trial' ? null : b));
        window.addEventListener('pageshow', back);
        return () => window.removeEventListener('pageshow', back);
    }, []);
    // العائدُ من صفحة البوّابة يصل أعلى الشاشة، والجوابُ في هذه البطاقة
    useEffect(() => (payId ? jumpToAnchor(CARD_ID) : undefined), [payId]);

    /** `null` = نجح، وغيرُه ما يُقال. والحالةُ من الخادم بعد كلّ ضغطة، نجحت أو لم تنجح. */
    const run = async (kind: Busy, action: () => Promise<string | null>, done: string) => {
        setBusy(kind);
        const failure = await action().catch(() => gateReason('network'));
        await load();
        if (alive.current) setBusy(null);
        await customAlert(failure ?? done);
        return failure === null;
    };
    const saved = async (p: Promise<PayWrite>): Promise<string | null> => { const r = await p; return r.ok === false ? r.error : null; };

    const saveKey = async (g: PayGate) => {
        if (g.env && !(await customConfirm(g.open
            ? 'تبدّل المفتاح المحفوظ؟\n\nيُغلق الدفع عن التجار حتى تنجح دفعة تجربة بالمفتاح الجديد.'
            : 'تبدّل المفتاح المحفوظ؟\n\nيلزم أن تنجح دفعة تجربة بالمفتاح الجديد قبل فتح الدفع.', { yes: 'بدّله', no: 'إلغاء' }))) return;
        if (await run('key', () => saved(repo.saveKey(key.trim())), '✅ حُفظ المفتاح. افحصه الآن.')) setKey('');
    };
    const check = () => run('check', async () => {
        const r = await subscriptionPayRepository.checkKey();
        return r.ok === false ? gateReason(r.error) : null;
    }, '✅ قبلت ميسر المفتاح من خادمنا.');
    const trial = async () => {
        setBusy('trial');
        const r = await subscriptionPayRepository.openTrial();
        if (!alive.current) return;   // ترك الشاشةَ قبل أن يصل الجواب: لا يُساق إلى صفحة الدفع
        if (!('url' in r)) { setBusy(null); await load(); await customAlert(gateReason(r.ok ? 'network' : r.error)); return; }
        window.location.assign(r.url);   // والزرُّ يبقى مشغولاً حتى تُفتح صفحةُ البوّابة
    };
    const toggle = async (g: PayGate) => {
        if (!(await customConfirm(g.open
            ? 'تغلق الدفع من الموقع؟\n\n• يختفي زر الدفع عن التجار من الآن.\n• من فتح صفحة الدفع قبل الإغلاق ثم دفع تصل دفعته وتُفعَّل باقته.'
            : 'تفتح الدفع من الموقع للتجار؟\n\n• يدفع كل تاجر باقته من صفحة اشتراكه، والمبلغ يصل حساب تاكي في ميسر.\n• تُفعَّل الباقة لحظة وصول المبلغ، وتصل صاحبها فاتورة.\n• لا تتجدد وحدها: يدفع من جديد حين يريد.\n• لا يظهر الدفع والمنصة مجانية للجميع.',
            g.open ? { yes: 'أغلقه', no: 'إلغاء' } : { yes: 'افتحه', no: 'إلغاء' }))) return;
        await run('open', () => saved(repo.setOpen(!g.open)), g.open ? '✅ أُغلق الدفع من الموقع.' : '✅ فُتح الدفع من الموقع.');
    };

    const body = () => {
        if (!read) return <AdmSkeleton rows={2} />;
        if (read.kind === 'old') return <p className="text-[.85rem]" style={FG2}>{gateReason('NOT_READY')}</p>;
        if (read.kind !== 'ready') return <AdmError message="تعذّرت قراءة حال الدفع." onRetry={() => { setRead(null); void load(); }} />;
        const g = read.gate;
        const locked = busy !== null || !g.canEdit;
        const live = g.env === 'live';
        return (
            <>
                <p className="text-[.85rem]" style={FG2}>
                    {g.open ? 'يدفع التاجر باقته من صفحة اشتراكه، وتُفعَّل لحظة وصول المبلغ.' : 'لا يرى التجار زر الدفع حتى تكتمل هذه الخطوات وتفتحه.'}
                </p>
                <ol className="mt-3 p-0 m-0">
                    <Step n={1} title="المفتاح السري" done={!!g.env}
                        state={!g.env ? 'لم يُحفظ بعد' : `محفوظ، وآخره ${g.keyTail}${live ? '' : ' (مفتاح تجربة: لا يُفتح به الدفع للتجار)'}`}>
                        <p className="text-[.8rem] leading-relaxed" style={FG2}>
                            في لوحة ميسر أضف عنوان خادمنا <bdi dir="ltr" style={{ userSelect: 'all', fontWeight: 800 }}>{SERVER_IP}</bdi> إلى العناوين المسموحة، ثم انسخ المفتاح السري الذي يبدأ بـ <bdi dir="ltr">sk_live</bdi> والصقه هنا.
                        </p>
                        <div className="flex gap-2 flex-wrap mt-2">
                            <input type="password" dir="ltr" autoComplete="off" spellCheck={false} aria-label="المفتاح السري من ميسر" placeholder="sk_live_…"
                                value={key} onChange={(e) => setKey(e.target.value)} disabled={locked} style={{ ...ADM_FIELD, flex: '1 1 220px', textAlign: 'left' }} />
                            <AdmButton disabled={locked || !key.trim()} onClick={() => void saveKey(g)}>{busy === 'key' ? 'جارٍ الحفظ…' : 'احفظ المفتاح'}</AdmButton>
                        </div>
                    </Step>
                    <Step n={2} title="فحصه من خادمنا" done={!!g.checkedAt && !g.problem} state={g.checkedAt && !g.problem ? `قبلته ميسر في ${subDay(g.checkedAt, true)}` : ''}>
                        {g.problem && <p className="text-[.82rem] font-bold leading-relaxed mb-2" style={{ color: 'var(--adm-warn)' }}>⚠️ {gateReason(g.problem)}</p>}
                        <AdmButton disabled={locked || !g.env} onClick={() => void check()}>{busy === 'check' ? 'جارٍ الفحص…' : 'افحص المفتاح'}</AdmButton>
                    </Step>
                    <Step n={3} title="دفعة تجربة بريال" done={!!g.provedAt} state={g.provedAt ? `نجحت في ${subDay(g.provedAt, true)}` : 'تدفعها أنت ببطاقتك'}>
                        <AdmButton disabled={locked || !g.env} onClick={() => void trial()}>{busy === 'trial' ? 'لحظة…' : 'ادفع ريالاً للتجربة'}</AdmButton>
                    </Step>
                    <Step n={4} title="فتحه للتجار" done={g.open} state={g.open ? 'مفتوح' : 'مغلق'}>
                        <AdmButton variant={g.open ? 'danger' : 'primary'} disabled={locked || (!g.open && !(live && g.provedAt))} onClick={() => void toggle(g)}>
                            {busy === 'open' ? 'جارٍ التنفيذ…' : g.open ? 'أغلق الدفع' : 'افتح الدفع للتجار'}
                        </AdmButton>
                    </Step>
                </ol>
                {!g.canEdit && <p className="text-[.8rem] mt-2" style={{ color: 'var(--adm-fg-3)' }}>التغيير هنا للمدير الأعلى وحده.</p>}
                <SubscriptionPayTries waiting={g.review} canEdit={g.canEdit} onChanged={load} />
            </>
        );
    };

    if (read?.kind === 'denied') return null;   // مبالغُ الاشتراك لا تُعرض لمن لا يرى الأمور المالية
    // داخل تطبيق المتجرين لا يُرسم شيءٌ من دفع الموقع، ولو للإدارة — ويُقال أين هي، فتنبيهاتُها تُسمّيها.
    if (inApp) return <div id={CARD_ID}><AdmSection icon="💳" title="الدفع من الموقع"><p className="text-[.85rem]" style={FG2}>هذه البطاقة في لوحة المدير من المتصفح.</p></AdmSection></div>;
    const gate = read?.kind === 'ready' ? read.gate : null;
    return (
        <div id={CARD_ID}>
            <AdmSection icon="💳" title="الدفع من الموقع" desc="يدفع التاجر باقته ببطاقته، ويصل المبلغ حساب تاكي في ميسر." collapsible defaultOpen={!!payId}
                badge={!gate ? undefined : gate.review > 0 ? { text: gate.canEdit ? `ينتظر قرارك: ${gate.review}` : `ينتظر القرار: ${gate.review}`, tone: 'warn' } : gate.problem ? { text: PROBLEM[gate.problem] ?? 'يحتاج نظرك', tone: 'warn' } : { text: gate.open ? 'مفتوح' : 'مغلق', tone: gate.open ? 'ok' : 'neutral' }}>
                {!!payId && <PayReturn id={payId} isRTL outcome={trialOutcome} onSettled={() => void load()} onClose={() => { setPayId(null); history.replace('/admin?tab=sellers'); }} />}
                {body()}
            </AdmSection>
        </div>
    );
};

export default SubscriptionPayCard;
