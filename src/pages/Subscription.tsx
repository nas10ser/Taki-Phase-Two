import React, { useEffect, useState } from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { fetchPlatformSetting } from '../context/platformSettings';
import MySubscriptionInvoices from '../components/MySubscriptionInvoices';
import SubscriptionPackages, { PackageTaxLine } from '../components/SubscriptionPackages';
import { PayBox, PayReturn } from '../components/SubscriptionPay';
import SubscriptionStatusCard from '../components/SubscriptionStatusCard';
import StoreSubscription from '../components/seller/StoreSubscription';
import type { LocationPackage } from '../data/packages';
import { effectivePrice } from '../data/packages';
import useMySubscription, { useFreeForEveryone } from '../hooks/useMySubscription';
import { iapIsStoreFlow } from '../native/iap';
import { packageRepository } from '../repositories/packageRepository';
import { subscriptionRepository } from '../repositories/subscriptionRepository';
import { ownStorePackage } from '../utils/subscriptionGrant';
import { createT } from '../utils/helpers';
import { goRegister } from '../utils/returnTo';
import type { InvoiceTaxSettings } from '../utils/invoice';
import { subscribeErrorMessage } from '../utils/subscribeError';
import { fewerText, freeForAll, subDay, type MySubscription } from '../utils/subscription';
import { isBlocked, payIdFrom } from '../utils/subscriptionPay';

/**
 * صفحةُ الاشتراك (v17.45): حالةُ المتجر كما قالها الخادم، ثمّ الباقاتُ حين يلزم اشتراك، ثمّ فواتيره.
 *
 * - تاكي مجّانيّةٌ للجميع أو المتجرُ معفى ⇒ لا باقاتَ ولا دفع، وسقفُ المواقع يُقال: المجّانيّةُ لا تُلغيه، ومن بلغه
 *   أرسلته شاشةُ النشر إلى هنا، فيجد كيف يطلب أكثر.
 * - متجرٌ غيرُ موثَّق لا يُطالَب بباقة (قرارُ ناصر ١٩ نوفمبر): لا يستطيع النشر، فلا يدفع عن مدّةٍ لا ينتفع بها.
 * - متجرُ الإدارة لا يلزمه اشتراك، ومنها يرفع سقفَ مواقعه بلا دفع — لا يظهر متجرُه في قائمة التجّار.
 * - زرُّ الدفع لمن تقول القاعدةُ إنه يدفع الآن (`canPay`)، وبالمبلغ الذي حسبته هي. وقبل أن تفتحه الإدارةُ يُقال ذلك ومعه الطريق.
 * - والعودةُ من صفحة البوّابة تحمل رقمَ المحاولة (`?pay=`)، وجوابُها يُسأل عنه قبل كلّ شيء.
 */

const Box: React.FC<{ icon: string; title: string; children: React.ReactNode; action?: { label: string; go: () => void } }> = ({ icon, title, children, action }) => (
    <div className="mt-5 rounded-2xl border border-[var(--border-color)] bg-[var(--card-bg)] p-4">
        <div className="font-extrabold text-[15px] text-[var(--text-primary)]">{icon} {title}</div>
        <div className="mt-1 text-[13px] font-semibold leading-relaxed text-[var(--text-secondary)]">{children}</div>
        {action && (
            <button type="button" onClick={action.go} className="mt-3 w-full min-h-[46px] rounded-xl bg-emerald-700 text-white font-extrabold text-sm active:scale-[0.99]">{action.label}</button>
        )}
    </div>
);

/** الباقاتُ وما يستطيعه صاحبُ المتجر معها الآن. */
const Packages: React.FC<{ sub: MySubscription; userId: string; isAdmin: boolean; isRTL: boolean; onChanged: () => Promise<void>; onPaid: (id: string) => Promise<void> }> = ({ sub, userId, isAdmin, isRTL, onChanged, onPaid }) => {
    const history = useHistory();
    const { customAlert } = useApp();
    const t = createT(isRTL);
    const [all, setAll] = useState<LocationPackage[] | null | 'loading'>('loading');
    const [tax, setTax] = useState<InvoiceTaxSettings | null>(null);
    const [picked, setPicked] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const [attempt, setAttempt] = useState(0);
    // تبدّل ما له (وصل دفعٌ مثلاً): ما اختاره قبلها لا يبقى معروضاً للدفع مرّةً ثانية.
    useEffect(() => { setPicked(null); }, [sub.state, sub.endsAt, sub.pkg?.id]);

    useEffect(() => {
        let alive = true;
        setAll('loading');
        packageRepository.load()
            .then((found) => { if (alive) setAll(found); })
            .catch(() => { if (alive) setAll(null); });
        fetchPlatformSetting('tax_settings').then((v) => { if (alive && v) setTax(v as InvoiceTaxSettings); }).catch(() => undefined);
        return () => { alive = false; };
    }, [attempt]);

    if (all === 'loading') {
        return <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">{[0, 1].map((i) => <div key={i} className="h-44 bg-[var(--gray-100)] rounded-2xl animate-pulse" />)}</div>;
    }
    if (all === null) {
        return <Box icon="📡" title={t('تعذّر تحميل الباقات', 'The packages could not be loaded')} action={{ label: t('إعادة المحاولة', 'Try again'), go: () => setAttempt((n) => n + 1) }}>{t('تحقق من اتصالك ثم أعد المحاولة.', 'Check your connection, then try again.')}</Box>;
    }
    const list = all.filter((p) => p.active);
    if (list.length === 0) return <Box icon="📦" title={t('لا باقات متاحة الآن', 'No packages are available right now')}>{t('ستظهر هنا حين تُتاح.', 'They will appear here when available.')}</Box>;

    const running = sub.state === 'paid' || sub.state === 'exempt';
    const mine = sub.pkg && sub.state !== 'waiting' && sub.state !== 'free_period' ? { id: sub.pkg.id, running } : null;
    const selected = list.find((p) => p.id === picked) || list.find((p) => p.id === mine?.id) || list[0];
    const name = isRTL ? selected.ar : (selected.en || selected.ar);
    const isMine = !!mine?.running && mine.id === selected.id;
    // باقةٌ لها ثمنٌ ما زالت سارية: القاعدةُ لا تُبدّلها بباقةٍ بلا مقابلٍ قبل موعدها، فلا يُعرض زرٌّ يُرفض. وما لا يُعرف
    // سعرُه (منحٌ بلا باقة، أو باقةٌ حُذفت من القائمة) تعدّه القاعدةُ ذا ثمن.
    const current = all.find((p) => p.id === sub.pkg?.id);
    const priced = sub.state === 'paid' && !isMine && !(current && effectivePrice(current) === 0);

    const act = async (work: () => Promise<string | null>, done: string) => {
        setBusy(true);
        const refusal = await work().catch(() => 'failed');
        await onChanged();
        setBusy(false);
        await customAlert(refusal ? subscribeErrorMessage(refusal, isRTL) : done);
    };
    const chosen = t(`✅ باقتك الآن «${selected.ar}».`, `✅ Your package is now "${selected.en || selected.ar}".`);

    // السعرُ أو الباقةُ تغيّرا قبل أن يدفع: تُقرأ القائمةُ من جديدٍ في مكانها، ومعها ما يُدفع.
    const refresh = async () => {
        await Promise.all([packageRepository.load().then(setAll).catch(() => undefined), onChanged()]);
    };

    // مواقعُها أقلُّ ممّا للمتجر الآن: يعرف قبل أن يفعّلها أن عروضاً ستتوقف.
    const cap = Math.max(1, selected.max, isAdmin ? 0 : sub.ownCap || 0); // وسقفٌ خصّته به الإدارةُ لا تُنزله باقة
    const fewer = cap < sub.maxLocations
        ? <div style={{ marginTop: 8, fontWeight: 700 }}>{fewerText(sub.maxLocations, isRTL)}</div> : null;

    const step = (): React.ReactNode => {
        if (isAdmin) {
            return (
                <Box icon="🏬" title={t('متجر الإدارة', 'Administration store')}
                    action={isMine ? undefined : {
                        label: busy ? t('لحظة…', 'One moment…') : t(`طبّق «${name}» على متجري`, `Apply "${name}" to my store`),
                        go: () => {
                            if (busy) return;
                            void act(async () => {
                                // بلا تاريخٍ: سقفٌ دائمٌ لا يعود بعد مدّةٍ فيوقف ما زاد عليه من عروضه.
                                // أدواتُ الإدارة لا تُحمَّل مع صفحة التاجر.
                                const { subscriptionAdminRepository } = await import('../repositories/subscriptionAdminRepository');
                                const r = await subscriptionAdminRepository.grant(userId, ownStorePackage(selected.id));
                                return r.ok ? null : 'failed';
                            }, chosen);
                        },
                    }}>
                    {t('لا يلزم متجرك اشتراك. الباقة هنا تحدد عدد مواقعه وحده، بلا دفع ولا تاريخ انتهاء.', 'Your store does not need a subscription. A package here only sets how many locations it has, with no payment and no end date.')}
                    {fewer}
                </Box>
            );
        }
        if (sub.needsVerification) {
            return (
                <Box icon="🪪" title={t('وثّق متجرك أولاً', 'Verify your store first')} action={{ label: t('وثّق متجرك', 'Verify your store'), go: () => history.push('/seller?tab=form') }}>
                    {t('النشر مغلق حتى يُعتمد توثيقك، فلا نطلب منك باقة قبله. اطّلع على الباقات الآن واختر بعد التوثيق.',
                        'Publishing is closed until your verification is approved, so we do not ask you for a package before that. Look at the packages now and choose after verification.')}
                </Box>
            );
        }
        if (sub.appStore) {
            return <Box icon="📱" title={t('باقتك من متجر التطبيقات', 'Your package is from the app store')}>{t('غيّرها من صفحة الاشتراك داخل التطبيق.', 'Change it from the subscription page inside the app.')}</Box>;
        }
        // بلا مقابلٍ وسارية: حالُها وتجديدُها في البطاقة أعلاه، والقاعدةُ تردّ تفعيلَها ثانيةً.
        if (isMine && (sub.renews || effectivePrice(selected) === 0)) return null;
        if (effectivePrice(selected) === 0 && sub.nextPkg?.id === selected.id) {
            const from = subDay(sub.nextPkg.startsAt, isRTL);
            return <Box icon="📦" title={t('هذه باقتك التالية', 'This is your next package')}>{t(`تبدأ وحدها في ${from} بلا مقابل، ولا يلزمك شيء.`, `It starts by itself on ${from} at no charge, and nothing is needed from you.`)}</Box>;
        }
        if (effectivePrice(selected) === 0 && priced) {
            return (
                <Box icon="📦" title={t('باقتك الحالية ما زالت سارية', 'Your current package is still running')} action={{ label: t('اتصل بنا', 'Contact us'), go: () => history.push('/contact') }}>
                    {t(`تختار «${selected.ar}» بعد انتهائها. ولتغييرها قبل ذلك راسلنا.`, `You can choose "${selected.en || selected.ar}" when it ends. To change it sooner, write to us.`)}
                </Box>
            );
        }
        if (effectivePrice(selected) === 0) {
            return (
                <Box icon="🎁" title={t('هذه الباقة بلا مقابل', 'This package costs nothing')}
                    action={{
                        label: busy ? t('لحظة…', 'One moment…') : t(`فعّل «${name}»`, `Activate "${name}"`),
                        go: () => { if (!busy) void act(() => subscriptionRepository.subscribeFree(selected.id), chosen); },
                    }}>
                    {t('تبدأ فوراً وتتجدد وحدها، وتوقف تجديدها من هنا متى شئت.', 'It starts right away and renews by itself; you can stop its renewal here at any time.')}
                    {fewer}
                </Box>
            );
        }
        if (sub.canPay) {
            const offer = sub.offers[selected.id];
            if (offer && !isBlocked(offer)) {
                // من دفع للتوّ يرى باقتَه لا زرَّ دفعٍ ثانٍ: التمديدُ بضغطةٍ يقصدها.
                if (isMine && picked !== selected.id) {
                    return (
                        <Box icon="📦" title={t('هذه باقتك الجارية', 'This is your running package')} action={{ label: t(`مدّد «${name}»`, `Extend "${name}"`), go: () => setPicked(selected.id) }}>
                            {t('تمدّدها متى شئت فتُضاف أيامها إلى ما بقي لك، أو تختار باقة أخرى من أعلاه.', 'Extend it whenever you like and its days are added to what you have left, or choose another package above.')}
                        </Box>
                    );
                }
                return (
                    <>
                        {!offer.vatOn && <PackageTaxLine pkg={selected} tax={tax} isRTL={isRTL} />}
                        <PayBox key={selected.id} pkg={selected} offer={offer} sub={sub} isRTL={isRTL} onRefused={refresh} onPaid={onPaid} />
                    </>
                );
            }
            if (offer && offer.error === 'covered') {
                return (
                    <Box icon="✅" title={t('باقتك تكفي هذا العدد', 'Your package covers this number')}>
                        {t('لك باقة بلا مقابل تتجدد وحدها وتغطي مواقع هذه الباقة، فلا تدفع إلا لباقة أوسع منها.', 'You have a package at no charge that renews by itself and covers the locations of this one. Pay only for a larger package.')}
                    </Box>
                );
            }
            if (offer && offer.error === 'two_packages') {
                const after = offer.after ? subDay(offer.after, isRTL) : '';
                const both = !sub.nextPkg?.renews; // والتي تتجدّد وحدها بلا مقابلٍ لا تُمدَّد بدفع
                return (
                    <Box icon="📦" title={t('لك باقتان الآن', 'You have two packages now')}>
                        {t(`الجارية والتي بعدها. تمدّد ${both ? 'إحداهما' : 'الجارية'} الآن، أو تختار غيرهما بعد ${after}.`, `The current one and the one after it. You can extend ${both ? 'either of them' : 'the current one'} now, or choose another after ${after}.`)}
                    </Box>
                );
            }
            return (
                <Box icon="📡" title={t('تعذّر حساب مبلغ هذه الباقة', 'The amount of this package could not be worked out')} action={{ label: t('إعادة المحاولة', 'Try again'), go: () => void refresh() }}>
                    {t('لم يُخصم منك شيء. أعد المحاولة، أو اختر باقة أخرى.', 'Nothing was charged. Try again, or choose another package.')}
                </Box>
            );
        }
        if (sub.payWhy === 'suspended') {
            return (
                <Box icon="⛔" title={t('حسابك موقوف', 'Your account is suspended')} action={{ label: t('اتصل بنا', 'Contact us'), go: () => history.push('/contact') }}>
                    {t('لا تُدفع باقة لحساب موقوف. راسلنا لنراجعه معك.', 'A package cannot be paid for while the account is suspended. Write to us and we will review it with you.')}
                </Box>
            );
        }
        return (
            <>
                <PackageTaxLine pkg={selected} tax={tax} isRTL={isRTL} />
                <Box icon="💬" title={t('الدفع من الموقع لم يُفتح بعد', 'Paying on the website is not open yet')} action={{ label: t('اتصل بنا', 'Contact us'), go: () => history.push('/contact') }}>
                    {t(`راسلنا باسم متجرك وباسم الباقة «${selected.ar}» لنفعّلها لك.`, `Write to us with your store name and the package "${selected.en || selected.ar}", and we will activate it for you.`)}
                </Box>
            </>
        );
    };

    return (
        <>
            <SubscriptionPackages packages={list} selectedId={selected.id} onSelect={setPicked} mine={mine} isRTL={isRTL} />
            {step()}
        </>
    );
};

const Subscription: React.FC = () => {
    const history = useHistory();
    const { user, language, isAuthReady } = useApp();
    const isRTL = language === 'ar';
    const t = createT(isRTL);
    const { search } = useLocation();
    const [payId, setPayId] = useState<string | null>(() => payIdFrom(search));
    const [paid, setPaid] = useState(0); // دفعةٌ وصلت: تُقرأ الفواتيرُ من جديد
    const [hidden, setHidden] = useState<string | null>(null); // محاولةٌ أغلق خبرَها
    const [fromGateway] = useState(!!payId); // قبل هذه الصفحة في سجلّ المتصفّح صفحةُ البوّابة
    const { status, sub: known, maxLocations, reload } = useMySubscription(user?.id);
    // خادمٌ لم تبلغه الهجرة أو قراءةٌ تعذّرت: مفتاحُ المنصّة وحده يقول «مجّانيّةٌ للجميع»، وغيرُ ذلك لا يُخمَّن.
    const { free: settingFree, ask } = useFreeForEveryone(status === 'unknown');
    const retry = () => { ask(); void reload(); };

    // 🪤 «ليس مشترياً» لا «تاجر»: متجرُ ناصر على حساب إدارة.
    if (!user && !isAuthReady) return <div className="m-4 h-44 bg-[var(--gray-100)] rounded-2xl animate-pulse" style={{ marginTop: 'calc(var(--taki-safe-top) + 2.5rem)' }} />;
    if (!user || user.userType === 'buyer') {
        return (
            <div className="p-8 text-center font-tajawal" dir={isRTL ? 'rtl' : 'ltr'} style={{ paddingTop: 'calc(var(--taki-safe-top) + 2rem)' }}>
                <p className="font-bold text-[var(--text-primary)] mb-5">
                    {user ? t('هذه الصفحة لأصحاب المتاجر.', 'This page is for store owners.')
                        : payId ? t('سجّل الدخول بحساب متجرك لترى نتيجة دفعك. ولا تدفع مرة ثانية: ما دفعته يصلنا ولو لم تسجّل الدخول.', 'Sign in with your store account to see the result of your payment. Do not pay again: what you paid reaches us even if you are not signed in.')
                            : t('سجّل الدخول بحساب متجرك لترى اشتراكه.', 'Sign in with your store account to see its subscription.')}
                </p>
                <button type="button" onClick={() => (user ? history.push('/') : goRegister(history))} className="min-h-[46px] px-6 rounded-xl bg-emerald-700 text-white font-extrabold text-sm">{user ? t('الرئيسية', 'Home') : t('تسجيل الدخول', 'Sign in')}</button>
            </div>
        );
    }

    const isAdmin = user.userType === 'admin';
    const sub = known || (status === 'unknown' && settingFree && maxLocations !== null ? freeForAll(maxLocations) : null);
    const waiting = status === 'loading' || (!sub && status === 'unknown' && settingFree === null);
    // المتجرُ المعفى لا يختار باقة. ومتجرُ الإدارة يرفع سقفَه منها في الحالين، من الموقع لا من التطبيق: لا سعرَ يُعرض
    // في تطبيق المتجرين إلّا ما يبيعه نظامُ دفعهما.
    const store = iapIsStoreFlow();
    // عاد بغير رابط البوّابة، أو فتح الصفحةَ من جديد: محاولتُه التي لم يُعرف مصيرُها يُسأل عنها قبل أن يدفع ثانيةً.
    const watch = payId || (known && known.openPay !== hidden ? known.openPay : null);
    const onPaid = async (id: string) => { setPayId(id); await reload(); window.scrollTo?.({ top: 0, behavior: 'smooth' }); };
    const shows = !!sub && (isAdmin ? !store && !!known : sub.required && sub.state !== 'exempt');

    return (
        <div className="pb-28 px-4 max-w-2xl mx-auto font-tajawal animate-fade-in" dir={isRTL ? 'rtl' : 'ltr'} style={{ paddingTop: 'calc(var(--taki-safe-top) + 2.5rem)' }}>
            <div className="flex justify-between items-center gap-3 mb-5">
                <h1 className="text-2xl font-extrabold text-[var(--text-primary)]">{t('اشتراك متجرك', 'Your store subscription')}</h1>
                <button type="button" onClick={() => (fromGateway ? history.push('/seller') : history.goBack())} aria-label={t('رجوع', 'Back')}
                    className="shrink-0 flex items-center gap-1.5 bg-[var(--card-bg)] border border-[var(--border-color)] text-[var(--text-primary)] font-bold text-sm px-3 min-h-[44px] rounded-xl">
                    <span aria-hidden>{isRTL ? '→' : '←'}</span> {t('رجوع', 'Back')}
                </button>
            </div>

            {!!watch && !store && (
                <PayReturn key={watch} id={watch} isRTL={isRTL} once={!payId} pulse={sub ? `${sub.state} ${sub.endsAt}` : ''}
                    onSettled={async (look) => { setPayId(look.id); if (look.status === 'applied') setPaid((n) => n + 1); await reload(); }}
                    onClose={() => { setHidden(watch); setPayId(null); history.replace('/subscription'); }} />
            )}

            {waiting ? <div className="h-44 bg-[var(--gray-100)] rounded-2xl animate-pulse" />
                : sub ? <SubscriptionStatusCard sub={sub} onChanged={reload} />
                    : (
                        <Box icon="📡" title={t('تعذّر تحميل حالة اشتراكك', 'Your subscription status could not be loaded')} action={{ label: t('إعادة المحاولة', 'Try again'), go: retry }}>
                            {t('لم يتغيّر شيء في متجرك. تحقق من اتصالك ثم أعد المحاولة.', 'Nothing changed in your store. Check your connection, then try again.')}
                        </Box>
                    )}

            {shows && sub && (
                <>
                    <h2 className="text-lg font-extrabold text-[var(--text-primary)] mt-7 mb-3">
                        {isAdmin ? t('عدد مواقع متجرك', 'Your store locations') : sub.state === 'paid' || sub.needsVerification ? t('الباقات', 'Packages')
                            : t('اختر باقتك', 'Choose your package')}
                    </h2>
                    {store ? <StoreSubscription sub={sub} isRTL={isRTL} onActivated={reload} />
                        : <Packages sub={sub} userId={user.id} isAdmin={isAdmin} isRTL={isRTL} onChanged={reload} onPaid={onPaid} />}
                </>
            )}

            {!!sub && !shows && !isAdmin && (
                <Box icon="📍" title={t('تحتاج مواقع أكثر؟', 'Need more locations?')} action={{ label: t('اتصل بنا', 'Contact us'), go: () => history.push('/contact') }}>
                    {t('راسلنا باسم متجرك وعدد المواقع الذي تحتاجه.', 'Write to us with your store name and the number of locations you need.')}
                </Box>
            )}

            <MySubscriptionInvoices key={paid} userId={user.id} merchantName={user.shop || user.name || user.id} isRTL={isRTL} />
        </div>
    );
};

export default Subscription;
