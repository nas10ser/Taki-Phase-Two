import React, { useEffect, useRef, useState } from 'react';
import { useHistory } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import type { LocationPackage } from '../data/packages';
import { subscriptionPayRepository } from '../repositories/subscriptionPayRepository';
import { createT } from '../utils/helpers';
import { goRegister } from '../utils/returnTo';
import { subscribeErrorMessage } from '../utils/subscribeError';
import type { MySubscription, PayOffer } from '../utils/subscription';
import { offerFewer, offerWhen, payOutcome, type PayLook, type PayOutcome } from '../utils/subscriptionPay';
import { fmtSAR } from '../utils/vat';

/**
 * دفعُ باقةٍ من الموقع (v17.46): المبلغُ كما حسبته القاعدة، ثمّ صفحةُ بوّابة الدفع، ثمّ جوابُها بعد العودة.
 * لا يُرسم شيءٌ من هذا داخل تطبيق المتجرين: هناك يبيع نظامُ دفعهما وحده (`check-iap-compliance.js`).
 */

const Row: React.FC<{ label: string; value: string; strong?: boolean }> = ({ label, value, strong }) => (
    <div className={`flex items-baseline justify-between gap-3 ${strong ? 'pt-2 mt-2 border-t border-[var(--border-color)] text-[17px] font-black text-[var(--text-primary)]' : 'text-[13px] font-bold text-[var(--text-secondary)]'}`}>
        <span>{label}</span><span>{value}</span>
    </div>
);

/** ما سيدفعه، ومتى تبدأ باقتُه وتنتهي، ثمّ زرٌّ واحد. */
export const PayBox: React.FC<{ pkg: LocationPackage; offer: PayOffer; sub: MySubscription; isRTL: boolean; onRefused: () => Promise<void>; onPaid: (id: string) => Promise<void> }> = ({ pkg, offer, sub, isRTL, onRefused, onPaid }) => {
    const history = useHistory();
    const { customAlert } = useApp();
    const t = createT(isRTL);
    const [busy, setBusy] = useState(false);
    const here = useRef(true);
    const sar = (n: number) => t(`${fmtSAR(n)} ر.س`, `${fmtSAR(n)} SAR`);
    const fewer = offerFewer(offer, offer.cap ?? Math.max(1, pkg.max), sub.maxLocations, isRTL);

    // زرُّ «رجوع» من صفحة البوّابة قد يُعيد هذه الصفحةَ كما تُركت، والزرُّ فيها مشغول.
    useEffect(() => {
        const back = () => setBusy(false);
        here.current = true;
        window.addEventListener('pageshow', back);
        return () => { here.current = false; window.removeEventListener('pageshow', back); };
    }, []);

    const pay = async () => {
        setBusy(true);   // والزرُّ المشغولُ معطَّل، فلا ضغطةَ ثانية
        const r = await subscriptionPayRepository.open(pkg, offer.halalas, isRTL ? 'ar' : 'en');
        // اختار باقةً أخرى أو ترك الصفحةَ قبل أن يصل الجواب: لا يُساق إلى دفعٍ عدل عنه.
        if (!here.current) return;
        if ('url' in r) { window.location.assign(r.url); return; }
        if ('paid' in r) { await onPaid(r.paid); return; }
        await onRefused();
        setBusy(false);
        await customAlert(subscribeErrorMessage((r as { error: string }).error, isRTL));
    };

    const legal = (to: string, label: string) => (
        <button type="button" onClick={() => history.push(to)} className="underline font-bold text-emerald-700">{label}</button>
    );

    return (
        <div className="mt-5 rounded-2xl border border-[var(--border-color)] bg-[var(--card-bg)] p-4">
            <div className="font-extrabold text-[15px] text-[var(--text-primary)] mb-3">💳 {isRTL ? pkg.ar : (pkg.en || pkg.ar)}</div>
            {offer.vatOn && <Row label={t('المبلغ قبل الضريبة', 'Amount before VAT')} value={sar(offer.net)} />}
            {offer.vatOn && <Row label={t(`ضريبة القيمة المضافة ${offer.rate}٪`, `VAT ${offer.rate}%`)} value={sar(offer.vat)} />}
            <Row strong label={t('المجموع', 'Total')} value={sar(offer.total)} />
            <div className="mt-3 text-[13px] font-semibold leading-relaxed text-[var(--text-secondary)]">
                <p>{offerWhen(offer, isRTL)}</p>
                {offer.how === 'new' && sub.state === 'free_period' && <p className="mt-1">{t('وما بقي من مدتك المجانية محفوظ لك بعدها.', 'What is left of your free period is saved for you after it.')}</p>}
                {fewer && <p className="mt-1 font-bold">{fewer}</p>}
                <p className="mt-1">{t('لا تتجدد وحدها، ولا يُخصم منك شيء بعد هذه المرة.', 'It does not renew by itself, and nothing more is charged after this.')}</p>
            </div>
            <button type="button" onClick={() => void pay()} disabled={busy} aria-busy={busy}
                className="mt-4 w-full min-h-[50px] rounded-xl bg-emerald-700 text-white font-extrabold text-[15px] active:scale-[0.99] disabled:opacity-70">
                {busy ? t('لحظة…', 'One moment…') : t(`ادفع ${fmtSAR(offer.total)} ر.س`, `Pay ${fmtSAR(offer.total)} SAR`)}
            </button>
            <p className="mt-3 text-xs font-semibold leading-relaxed text-[var(--text-secondary)]">
                {t('تكتب بطاقتك في صفحة بوابة الدفع «ميسر»، ولا يصل تاكي رقمها. وبالدفع توافق على ', 'You enter your card on the page of the payment gateway Moyasar, and TAKI does not receive its number. By paying you agree to the ')}
                {legal('/terms', t('الشروط', 'terms'))}{t(' و', ' and the ')}{legal('/refund', t('سياسة الاسترداد', 'refund policy'))}.
            </p>
        </div>
    );
};

/** كم ينتظر قبل كلّ سؤال: نحو دقيقة، ثمّ يصير السؤالُ بيد صاحبه. */
export const PAY_ASKS_MS = [0, 3500, 3500, 4000, 5000, 7000, 9000, 12000, 15000];

/** بعد العودة من صفحة البوّابة: نسأل حتى يصل جواب، ولا نقول «وصل» إلّا بقول القاعدة. */
export const PayReturn: React.FC<{
    id: string;
    isRTL: boolean;
    /** ما يُقال عن النتيجة — وريالُ تجربة المدير له كلامُه. */
    outcome?: (look: PayLook, isRTL: boolean, asking?: boolean) => PayOutcome;
    /** لم يأتِ من صفحة البوّابة: محاولةٌ وجدناها له، فيُسأل عنها مرّةً ويُغلقها متى شاء. */
    once?: boolean;
    /** حالُ اشتراكه: إن تبدّلت بعد آخر سؤالٍ فقد يكون الدفعُ وصل، فيُسأل من جديد. */
    pulse?: string;
    onSettled: (look: PayLook) => Promise<void> | void;
    onClose: () => void;
}> = ({ id, isRTL, outcome = payOutcome, once = false, pulse = '', onSettled, onClose }) => {
    const history = useHistory();
    const t = createT(isRTL);
    const [look, setLook] = useState<PayLook | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [asking, setAsking] = useState(true);
    const [round, setRound] = useState(0);

    useEffect(() => {
        let alive = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const step = async (n: number) => {
            const r = await subscriptionPayRepository.look(id);
            if (!alive) return;
            if (r.ok) {
                setLook(r.look); setError(null);
                if (r.look.status !== 'open' || r.look.failed || r.look.replaced) { setAsking(false); void onSettled(r.look); return; }
            } else {
                const why = (r as { error: string }).error;
                setError(why);
                if (why === 'NOT_FOUND' || why === 'AUTH_REQUIRED') { setAsking(false); return; }
            }
            if (n + 1 >= (once ? 1 : PAY_ASKS_MS.length)) { setAsking(false); return; }
            timer = setTimeout(() => void step(n + 1), PAY_ASKS_MS[n + 1]);
        };
        void step(0);
        return () => { alive = false; clearTimeout(timer); };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- المحاولةُ نفسُها لا تُسأل من جديدٍ لأن الأبَ أعاد الرسم
    }, [id, round]);

    const again = () => { setAsking(true); setRound((n) => n + 1); };
    const seen = useRef(pulse);
    useEffect(() => {
        if (seen.current === pulse) return;
        seen.current = pulse;
        if (!asking && look?.status === 'open') again();
    }, [pulse, asking, look]);
    const btn = 'mt-3 w-full min-h-[46px] rounded-xl font-extrabold text-sm active:scale-[0.99]';
    const o = look ? outcome(look, isRTL, asking) : null;
    const out = !look && error === 'AUTH_REQUIRED';
    const lost = !look && error === 'NOT_FOUND';
    const title = o ? `${o.icon} ${o.title}`
        : out ? t('🔑 سجّل الدخول لترى نتيجة دفعك', '🔑 Sign in to see the result of your payment')
        : lost ? t('🔎 لم نجد هذا الدفع في حسابك', '🔎 We could not find this payment in your account')
            : asking ? t('⏳ نسأل بوابة الدفع…', '⏳ Asking the payment gateway…') : t('📡 تعذّر سؤال بوابة الدفع', '📡 The payment gateway could not be asked');
    const body = o ? o.body
        : out ? t('انتهت جلستك في هذا المتصفح. لا تدفع مرة ثانية: ما دفعته يصلنا ولو لم تسجّل الدخول.', 'Your session in this browser has ended. Do not pay again: what you paid reaches us even if you are not signed in.')
        : lost ? t('إن دفعت من حساب آخر فسجّل الدخول به وافتح الرابط من جديد.', 'If you paid from another account, sign in with it and open the link again.')
            : asking ? t('لا تُغلق الصفحة، ولا تدفع مرة ثانية.', 'Keep this page open, and do not pay again.')
                : t('لا تدفع مرة ثانية. تحقق من اتصالك ثم اسأل من جديد: ما دفعته يصلنا ولو أغلقت الصفحة.', 'Do not pay again. Check your connection and ask again: what you paid reaches us even if you close this page.');

    return (
        <div role="status" className="mb-5 rounded-2xl border-2 border-emerald-600/40 bg-[var(--card-bg)] p-4">
            <div className="font-extrabold text-[16px] text-[var(--text-primary)]">{title}</div>
            <div className="mt-1 text-[13px] font-semibold leading-relaxed text-[var(--text-secondary)]">{body}</div>
            {!!look && !o!.done && look.url && (
                <button type="button" onClick={() => window.location.assign(look.url!)} className={`${btn} bg-emerald-700 text-white`}>{t('أكمل الدفع', 'Continue to payment')}</button>
            )}
            {out && (
                <button type="button" onClick={() => goRegister(history)} className={`${btn} bg-emerald-700 text-white`}>{t('تسجيل الدخول', 'Sign in')}</button>
            )}
            {!asking && !lost && !out && !o?.done && (
                <button type="button" onClick={again} className={`${btn} border border-[var(--border-color)] text-[var(--text-primary)]`}>{t('اسأل من جديد', 'Ask again')}</button>
            )}
            {(look?.status === 'closed' || (look?.status === 'open' && look.failed)) && look.kind === 'package' && (
                <button type="button" onClick={() => history.push('/contact')} className={`${btn} border border-[var(--border-color)] text-[var(--text-primary)]`}>{t('اتصل بنا', 'Contact us')}</button>
            )}
            {(!!o?.done || lost) && (
                <button type="button" onClick={onClose} className={`${btn} bg-emerald-700 text-white`}>{t('حسناً', 'OK')}</button>
            )}
            {once && !asking && !lost && !o?.done && (
                <button type="button" onClick={onClose} className={`${btn} text-[var(--text-secondary)]`}>{t('إغلاق', 'Close')}</button>
            )}
        </div>
    );
};
