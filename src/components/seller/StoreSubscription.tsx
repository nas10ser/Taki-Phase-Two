import React, { useCallback, useEffect, useState } from 'react';
import { Link, useHistory } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { iapProducts, iapPurchase, iapRestore, type IapProduct, type IapResult } from '../../native/iap';
import { nativePlatform } from '../../native/capacitor';
import { storeName, subDay, type MySubscription } from '../../utils/subscription';

/**
 * شراءُ الباقات داخل تطبيقَي المتجرين (v15.67) — بنظام دفعهما وحده: البندُ ٣٫١٫١ عند أبل، وقوقل بالمِثل.
 * السعرُ والمدّةُ من المتجر حرفياً (`priceLabel`)، ولا رابطَ ولا إحالةَ إلى شراءٍ خارج التطبيق.
 *
 * 🔴 v17.45 — كانت تعرض «اشترك الآن» لمتجرٍ غير موثَّق (يدفع ولا يستطيع النشر) ولمن له اشتراكٌ جارٍ: وشراءٌ ثانٍ
 *    على أندرويد أو من متجرٍ آخر اشتراكان يُخصمان معاً. ⇒ الشراءُ لمن يحتاجه ويصحّ له وحده (`blockOf`).
 */

const t = (isRTL: boolean, ar: string, en: string) => (isRTL ? ar : en);

/** رسالةٌ لكلّ نتيجة — لا رمزَ خامّاً على شاشة دفع. */
const MSG: Record<Exclude<IapResult, { ok: true }>['code'], [string, string]> = {
    cancelled: ['أُلغيت العملية، ولم يُخصم شيء.', 'Cancelled — nothing was charged.'],
    unavailable: ['متجر التطبيقات غير متاح الآن. أعد المحاولة بعد قليل.', 'The app store is unavailable right now. Please try again shortly.'],
    pending: ['الشراء قيد المعالجة عند المتجر، وتُفعَّل باقتك وحدها حين يكتمل.', 'Your purchase is pending with the store. Your package activates by itself once it completes.'],
    not_mapped: ['هذه الباقة غير مربوطة بعد. راسلنا ولا تُعد المحاولة.', 'This package is not linked yet. Please contact us instead of retrying.'],
    not_configured: ['الشراء داخل التطبيق غير متاح الآن، ولم يُخصم شيء. راسلنا من «حسابي ← اتصل بنا».', 'In-app purchase is unavailable right now — nothing was charged. Please contact us from Profile → Contact us.'],
    verify_failed: ['تعذّر التحقق من الشراء، فلم تُفعَّل الباقة بعد. اضغط «استعادة المشتريات» ولا تشترِ مرة ثانية.', 'We could not verify the purchase, so the package is not active yet. Tap “Restore purchases” — do not buy it again.'],
    nothing_to_restore: ['لا اشتراك سارياً على حسابك في المتجر.', 'There is no active subscription on your store account.'],
    refunded: ['أعاد إليك المتجر مبلغ هذا الشراء، فانتهت باقته.', 'The store refunded this purchase, so its package has ended.'],
    owned_elsewhere: ['هذا الاشتراك مسجّل لحساب آخر في تاكي. سجّل الدخول بذلك الحساب، أو راسلنا.', 'This subscription belongs to a different TAKI account. Sign in with that account, or contact us.'],
};

/** لماذا لا يُشترى الآن؟ `null` = يُشترى. */
type Block = 'verify' | 'other_store' | 'google_running' | null;
const blockOf = (sub: MySubscription, ios: boolean): Block =>
    sub.needsVerification ? 'verify'
    : sub.appStore && sub.appStore !== (ios ? 'apple' : 'google') ? 'other_store'
    // أبل تُبدّل الباقةَ داخل مجموعة الاشتراك نفسِها، وإضافتُنا على أندرويد لا تستبدل اشتراكاً قائماً.
    : sub.appStore === 'google' ? 'google_running'
    : null;

const Info: React.FC<{ icon: string; title: string; children: React.ReactNode }> = ({ icon, title, children }) => (
    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--card-bg)] p-4">
        <div className="font-extrabold text-[15px] text-[var(--text-primary)]">{icon} {title}</div>
        <div className="mt-1 text-[13px] font-semibold leading-relaxed text-[var(--text-secondary)]">{children}</div>
    </div>
);

interface Props {
    sub: MySubscription;
    isRTL: boolean;
    onActivated: () => void | Promise<void>;
}

const StoreSubscription: React.FC<Props> = ({ sub, isRTL, onActivated }) => {
    const history = useHistory();
    const { customConfirm } = useApp();
    const [products, setProducts] = useState<IapProduct[] | null>(null);
    const [loadErr, setLoadErr] = useState<'unavailable' | 'not_mapped' | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
    const ios = nativePlatform() === 'ios';
    const block = blockOf(sub, ios);

    const load = useCallback(() => {
        setLoadErr(null); setProducts(null);
        iapProducts().then((r) => {
            if (r.ok) { setProducts(r.products); return; }
            setProducts([]); setLoadErr(r.code);
        });
    }, []);
    useEffect(() => { if (!block) load(); }, [load, block]);

    const run = async (key: string, work: () => Promise<IapResult>) => {
        setNote(null); setBusy(key);
        try {
            const r = await work();
            if (r.ok) await onActivated();
            const text = r.ok ? ['✅ باقتك فعّالة.', '✅ Your package is active.'] : MSG[r.code];
            setNote({ kind: r.ok || r.code === 'pending' ? 'ok' : 'err', text: isRTL ? text[0] : text[1] });
        } finally { setBusy(null); }
    };
    const buy = async (p: IapProduct) => {
        // باقةٌ منّا سارية: الشراءُ يُحصَّل اليومَ ويسري معها لا بعدها.
        if (sub.state === 'paid' && !sub.appStore && sub.endsAt) {
            const day = subDay(sub.endsAt, isRTL);
            if (!await customConfirm(t(isRTL, `باقتك الحالية سارية حتى ${day}. الشراء الآن يُحصَّل اليوم ويسري معها لا بعدها. نُكمل؟`,
                `Your current package is active until ${day}. Buying now is charged today and runs alongside it, not after it. Continue?`))) return;
        }
        await run(p.productId, () => iapPurchase(p.productId));
    };

    const noteLine = note && (
        <div role="status" className={`rounded-2xl px-4 py-3 text-sm font-bold text-[var(--text-primary)] ${note.kind === 'ok' ? 'bg-emerald-500/15' : 'bg-red-500/15'}`}>{note.text}</div>
    );
    /** «استعادة المشتريات» — يُلزم بها البند ٣٫١٫١، وتُنقذ من تبديل الجهاز. حاضرةٌ في كلّ حال. */
    const restoreButton = (
        <button type="button" onClick={() => { void run('restore', () => iapRestore()); }} disabled={busy !== null}
            className="w-full min-h-[46px] rounded-full font-bold border-2 border-[var(--border-color)] text-[var(--text-primary)] disabled:opacity-60">
            {busy === 'restore' ? t(isRTL, 'جاري الاستعادة…', 'Restoring…') : t(isRTL, '↻ استعادة المشتريات', '↻ Restore purchases')}
        </button>
    );
    /** أين يُدار الاشتراك في كلّ متجر — مكانُه مختلفٌ فيهما. */
    const manageAt = (store: 'apple' | 'google') => store === 'apple'
        ? t(isRTL, 'الإعدادات ← اسمك ← الاشتراكات', 'Settings → your name → Subscriptions')
        : t(isRTL, 'تطبيق Google Play ← صورة حسابك ← المدفوعات والاشتراكات', 'Google Play app → your profile picture → Payments & subscriptions');

    if (block) {
        const store = sub.appStore || (ios ? 'apple' : 'google');
        return (
            <div className="space-y-4">
                {noteLine}
                {block === 'verify' ? (
                    <Info icon="🪪" title={t(isRTL, 'وثّق متجرك أولاً', 'Verify your store first')}>
                        {t(isRTL, 'النشر مغلق حتى يُعتمد توثيقك، فلا نطلب منك باقة قبله. تختار باقتك هنا بعد التوثيق.',
                            'Publishing is closed until your verification is approved, so we do not ask you for a package before that. You choose your package here after verification.')}
                        <button type="button" onClick={() => history.push('/seller?tab=form')}
                            className="mt-3 w-full min-h-[46px] rounded-xl bg-emerald-700 text-white font-extrabold text-sm">{t(isRTL, 'وثّق متجرك', 'Verify your store')}</button>
                    </Info>
                ) : block === 'other_store' ? (
                    <Info icon="📱" title={t(isRTL, `باقتك من ${storeName(store, true)}`, `Your package is from ${storeName(store, false)}`)}>
                        {t(isRTL, `غيّرها أو أوقفها من هناك: ${manageAt(store)}. شراء ثانٍ من هذا الجهاز يعني خصمين.`,
                            `Change it or stop it there: ${manageAt(store)}. A second purchase from this device would charge you twice.`)}
                    </Info>
                ) : (
                    <Info icon="📱" title={t(isRTL, 'لتغيير باقتك', 'To change your package')}>
                        {t(isRTL, `أوقف تجديد الحالية من ${manageAt('google')}، ثم اختر غيرها من هنا حين تنتهي. شراء ثانٍ قبل ذلك يعني خصمين.`,
                            `Stop the renewal of the current one from ${manageAt('google')}, then choose another here when it ends. A second purchase before that would charge you twice.`)}
                    </Info>
                )}
                {restoreButton}
            </div>
        );
    }

    if (products === null) {
        return (
            <div className="space-y-3" role="status" aria-label={t(isRTL, 'جاري جلب الباقات من المتجر…', 'Loading packages from the store…')}>
                {[0, 1].map((i) => <div key={i} className="h-36 bg-[var(--gray-100)] rounded-3xl animate-pulse" />)}
            </div>
        );
    }

    if (!products.length) {
        // ثلاثُ حالاتٍ تُنتج «لا باقات»، ولكلٍّ نصيحتُها: الشبكة · لم تُربط بعد · لم يعتمدها المتجر.
        const [title, hint] = loadErr === 'unavailable'
            ? [t(isRTL, 'تعذّر جلب الباقات من المتجر.', 'Could not load packages from the store.'),
               t(isRTL, 'تحقق من الاتصال وأعد المحاولة. لا خطأ في حسابك.', 'Check your connection and try again — nothing is wrong with your account.')]
            : loadErr === 'not_mapped'
            ? [t(isRTL, 'الباقات غير متاحة للشراء الآن.', 'Packages are not available for purchase right now.'),
               t(isRTL, 'نجهّزها، فأعد المحاولة لاحقاً. لا خطأ في حسابك.', 'We are still setting them up — please try again later; nothing is wrong with your account.')]
            : [t(isRTL, 'لا باقات متاحة في المتجر الآن.', 'No packages are available from the store right now.'),
               t(isRTL, 'قد تكون قيد الاعتماد، فأعد المحاولة لاحقاً.', 'They may still be under review — try again later.')];
        return (
            <div className="py-6 space-y-3 text-center">
                {noteLine}
                <p className="font-bold text-[var(--text-primary)]">{title}</p>
                <p className="text-sm text-[var(--text-secondary)]">{hint}</p>
                <button type="button" onClick={load} disabled={busy !== null}
                    className="w-full min-h-[46px] rounded-full font-bold bg-[var(--card-bg)] border-2 border-[var(--border-color)] text-[var(--text-primary)] disabled:opacity-60">
                    {t(isRTL, '↻ إعادة المحاولة', '↻ Try again')}
                </button>
                {restoreButton}
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {noteLine}
            {products.map((p) => {
                const current = !!sub.appStore && sub.pkg?.id === p.packageId;
                return (
                    <div key={p.productId} className="rounded-3xl p-5 bg-[var(--card-bg)] border-2 border-[var(--border-color)]">
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <h3 className="font-extrabold text-lg text-[var(--text-primary)]">{p.title}</h3>
                                {p.description && <p className="text-sm text-[var(--text-secondary)] mt-0.5">{p.description}</p>}
                            </div>
                            {/* السعرُ من المتجر حرفياً — لا يُصاغ ولا تُضاف عليه ضريبة. */}
                            <div className="shrink-0 text-end">
                                <div className="font-extrabold text-xl text-[var(--text-primary)]">{p.priceLabel}</div>
                                <div className="text-xs text-[var(--text-secondary)]">{t(isRTL, 'شهرياً · يتجدد وحده', 'per month · auto-renews')}</div>
                            </div>
                        </div>
                        {current ? (
                            <div className="mt-4 min-h-[46px] rounded-full font-extrabold text-sm flex items-center justify-center bg-emerald-500/15 text-[var(--text-primary)]">
                                {t(isRTL, '✓ باقتك الحالية', '✓ Your current package')}
                            </div>
                        ) : (
                            <button type="button" onClick={() => { void buy(p); }} disabled={busy !== null}
                                className="mt-4 w-full min-h-[48px] rounded-full font-extrabold text-white bg-emerald-700 disabled:opacity-60">
                                {busy === p.productId ? t(isRTL, 'جاري الشراء…', 'Purchasing…')
                                    : sub.appStore ? t(isRTL, 'غيّر إلى هذه الباقة', 'Change to this package') : t(isRTL, 'اشترك الآن', 'Subscribe')}
                            </button>
                        )}
                    </div>
                );
            })}

            {/* ── الإفصاحاتُ التي يُلزم بها البند ٣٫١٫٢ ── لا يُكتب توقيتُ التجديد رقماً من عندنا: يُعلنه كلُّ متجرٍ على شاشته. */}
            <div className="rounded-2xl p-4 bg-[var(--card-bg)] border border-[var(--border-color)] text-xs leading-7 text-[var(--text-secondary)] space-y-2">
                <p>
                    {t(isRTL,
                        'الاشتراك شهري ويتجدد وحده بالسعر نفسه حتى تلغيه، ويُحصَّل من حسابك في متجر التطبيقات لا من تاكي. وموعد التجديد والمهلة قبله يحددهما المتجر ويعلنهما على شاشة الشراء.',
                        'This is a monthly subscription that renews automatically at the same price until you cancel, and you are charged through your app store account, not by TAKI. The renewal date and the notice before it are set by the store and shown on its purchase screen.')}
                </p>
                <p>
                    {t(isRTL, `للإلغاء: ${manageAt(ios ? 'apple' : 'google')}. الإلغاء من المتجر لا من تاكي.`,
                        `To cancel: ${manageAt(ios ? 'apple' : 'google')}. Cancellation is handled by the store, not by TAKI.`)}
                </p>
                <p className="flex flex-wrap gap-x-4 gap-y-1">
                    <Link to="/terms" className="underline font-bold">{t(isRTL, 'الشروط والأحكام', 'Terms of Use')}</Link>
                    <Link to="/privacy" className="underline font-bold">{t(isRTL, 'سياسة الخصوصية', 'Privacy Policy')}</Link>
                </p>
            </div>
            {restoreButton}
        </div>
    );
};

export default StoreSubscription;
