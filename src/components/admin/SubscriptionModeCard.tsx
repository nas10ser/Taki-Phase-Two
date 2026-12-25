import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { subscriptionAdminRepository, type ModeRead, type ModeWrite, type SubscriptionMode } from '../../repositories/subscriptionAdminRepository';
import { subscriptionPayAdminRepository } from '../../repositories/subscriptionPayAdminRepository';
import { subDay } from '../../utils/subscription';
import { ADM_FIELD, AdmButton, AdmError, AdmNumber, AdmPill, AdmSection, AdmSkeleton, AdmStat, AdmStatGrid, admCount, DAYS, STORES } from './ui';

/**
 * «نظام الاشتراك» (v17.45): كم يوماً مجّانيّاً لكلّ متجر، ومتى يلزم الاشتراك — والموضعُ الوحيد لهما في اللوحة كلّها.
 * الاسمُ مثبَّت: رسالةُ القاعدة حين يُكتب المفتاحُ من غير هنا تُسمّي هذه البطاقةَ به.
 */
/** كيف يدفع التاجر حين يبدأ الاشتراك — من بطاقة «الدفع من الموقع» لحظةَ السؤال، و`null` = لم نستطع سؤالَها. */
const howToPay = (open: boolean | null): string => {
    if (open) return 'الدفع من الموقع مفتوح: يدفع كل تاجر باقته من صفحة اشتراكه، وتُفعَّل لحظة وصول المبلغ.';
    const byHand = 'من يريد باقة قبل فتحه تفعّلها له أنت: اضغط على اسم متجره في «قائمة المتاجر» أسفل هذه الشاشة.';
    return open === null ? `انتبه: تعذّرت معرفة هل الدفع من الموقع مفتوح. ${byHand}` : `انتبه: الدفع من الموقع لم يُفتح بعد. ${byHand}`;
};

const startText = (days: number, m: SubscriptionMode, payOpen: boolean | null): string => [
    `تبدأ الاشتراك لكل المتاجر، والأيام المجانية ${admCount(days, DAYS)}؟`,
    '',
    '• كل متجر يأخذ أيامه المجانية كاملة: الموثّق من الآن، وغير الموثّق حين يُوثَّق.',
    '• تصل كل متجر رسالة تقول له متى تنتهي أيامه، ورسالة قبل نهايتها.',
    '• من لم يختر باقة حتى تنتهي أيامه تتوقف عروضه ولا تُحذف، ويعيدها هو بعد أن يختار.',
    '• من عنده باقة أو إعفاء لا يتغيّر عليه شيء الآن.',
    '',
    howToPay(payOpen),
    ...(m.unverified > 0 ? ['', `غير الموثّق الآن: ${admCount(m.unverified, STORES)}.`] : []),
].join('\n');

const freeText = (m: SubscriptionMode): string => [
    'تجعل المنصة مجانية للجميع؟',
    '',
    '• تنشر كل المتاجر مجاناً من الآن، وتختفي الباقات عنها.',
    '• سقف المواقع لا يرتفع: يبقى لكل متجر سقفه.',
    '• العروض التي توقفت عند انتهاء مدة أصحابها لا تعود وحدها: يعيدها كل تاجر من «عروضي».',
    '• من دفع باقة تبقى له إلى نهايتها.',
    ...(m.appStore > 0 ? ['', `انتبه: ${admCount(m.appStore, STORES)} يُجدَّد لها من App Store أو Google Play. لا نستطيع إيقاف خصمها من هنا، ويلغيه كل تاجر من جواله.`] : []),
].join('\n');

const SubscriptionModeCard: React.FC<{ onChanged?: () => void }> = ({ onChanged }) => {
    const { customConfirm, customAlert } = useApp();
    const [read, setRead] = useState<ModeRead | null>(null);
    const [days, setDays] = useState<number>(0);
    const [busy, setBusy] = useState<null | 'days' | 'start' | 'free' | 'ask'>(null);
    const alive = useRef(true);

    const load = useCallback(async () => {
        const r = await subscriptionAdminRepository.mode();
        if (!alive.current) return;
        setRead(r);
        if (r.kind === 'ready') setDays(r.mode.freeDays);
    }, []);

    useEffect(() => {
        alive.current = true;
        void load();
        return () => { alive.current = false; };
    }, [load]);

    const run = async (kind: 'days' | 'start' | 'free', action: () => Promise<ModeWrite>, done: string) => {
        setBusy(kind);
        const res = await action().catch((): ModeWrite => ({ ok: false, error: 'انقطع الاتصال، ولا نعرف هل وصل الطلب. حدّث الصفحة وانظر الحالة.' }));
        if (alive.current) setBusy(null);
        // الحالةُ من الخادم بعد كلّ ضغطة، نجحت أو لم تنجح: «بدأ أصلاً» تعني أن المعروضَ هنا قديم.
        await load();
        await customAlert(res.ok ? done : res.error);
        if (res.ok) onChanged?.();
    };

    const body = () => {
        if (!read) return <AdmSkeleton rows={2} />;
        if (read.kind === 'old') return <p className="text-[.85rem]" style={{ color: 'var(--adm-fg-2)' }}>تعمل هذه البطاقة بعد تشغيل أمر تحديث خادم جدة.</p>;
        if (read.kind === 'failed') return <AdmError message="تعذّرت قراءة نظام الاشتراك." onRetry={() => { setRead(null); void load(); }} />;
        const m = read.mode;
        const daysOk = Number.isInteger(days) && days >= 1 && days <= 365;
        const locked = busy !== null || !m.canEdit;
        return (
            <>
                <div className="flex items-center gap-2 flex-wrap mb-3">
                    <AdmPill tone={m.required ? 'info' : 'ok'}>{m.required ? 'الاشتراك ملزم' : 'مجاني للجميع'}</AdmPill>
                    <span className="text-[.85rem]" style={{ color: 'var(--adm-fg-2)' }}>
                        {m.required
                            ? 'كل متجر يأخذ أيامه المجانية كاملة، ثم يلزمه أن يختار باقة.'
                            : 'كل المتاجر تنشر مجاناً، ولا تظهر الباقات لأحد. وسقف المواقع يبقى سقف كل متجر.'}
                    </span>
                </div>

                <AdmStatGrid cols={4}>
                    <AdmStat label="كل المتاجر" value={m.stores} />
                    <AdmStat label="بباقة سارية" value={m.paid} tone="ok" />
                    {m.required && <AdmStat label="في أيام مجانية" value={m.freePeriod} />}
                    {m.required && <AdmStat label="انتهت مدتها" value={m.ended} tone={m.ended > 0 ? 'warn' : 'neutral'} />}
                    {m.required && <AdmStat label="موثّقة لم تبدأ أيامها" value={m.toStart} />}
                    <AdmStat label="معفاة دائماً" value={m.exempt} />
                    <AdmStat label="غير موثّقة" value={m.unverified} />
                </AdmStatGrid>
                {m.required && m.nextEnd && (
                    <p className="text-[.8rem] mt-2" style={{ color: 'var(--adm-fg-3)' }}>أقرب مدة تنتهي: {subDay(m.nextEnd, true)}</p>
                )}

                <div className="flex items-end gap-2 flex-wrap mt-4">
                    <label className="text-[.8rem] font-bold" style={{ color: 'var(--adm-fg-2)' }}>
                        الأيام المجانية لكل متجر
                        <span className="block mt-1"><AdmNumber value={days} onChange={setDays} min={1} max={365} fallback={m.freeDays || 1} style={{ ...ADM_FIELD, width: '100%' }} /></span>
                    </label>
                    <AdmButton
                        disabled={locked || !daysOk || days === m.freeDays}
                        onClick={() => void run('days', () => subscriptionAdminRepository.setDays(days), `✅ حُفظ: ${admCount(days, DAYS)}. يسري على كل متجر لم تبدأ أيامه، ومن بدأت أيامه لا تتغيّر.`)}
                    >{busy === 'days' ? 'جارٍ الحفظ…' : 'احفظ'}</AdmButton>
                </div>

                <div className="mt-4">
                    {m.required ? (
                        <AdmButton variant="danger" disabled={locked} onClick={async () => {
                            if (!(await customConfirm(freeText(m), { yes: 'اجعلها مجانية', no: 'إلغاء' }))) return;
                            await run('free', subscriptionAdminRepository.makeFree, '✅ المنصة مجانية للجميع من الآن. وتصل رسالة لكل متجر كانت له مدة تجري أو انتهت.');
                        }}>{busy === 'free' ? 'جارٍ التنفيذ…' : 'اجعلها مجانية للجميع'}</AdmButton>
                    ) : (
                        <AdmButton variant="primary" disabled={locked || !daysOk} onClick={async () => {
                            setBusy('ask');
                            const pay = await subscriptionPayAdminRepository.gate().catch(() => null);
                            setBusy(null);
                            const open = pay?.kind === 'ready' ? pay.gate.open : pay?.kind === 'old' ? false : null;
                            if (!(await customConfirm(startText(days, m, open), { yes: 'ابدأ الاشتراك', no: 'إلغاء' }))) return;
                            await run('start', () => subscriptionAdminRepository.start(days), '✅ بدأ الاشتراك. تأخذ المتاجر أيامها على دفعات، ولا تصل الرسائل ليلاً.');
                        }}>{busy === 'start' ? 'جارٍ التنفيذ…' : 'ابدأ الاشتراك'}</AdmButton>
                    )}
                    {!m.canEdit && <p className="text-[.8rem] mt-2" style={{ color: 'var(--adm-fg-3)' }}>التغيير هنا للمدير الأعلى وحده.</p>}
                </div>
            </>
        );
    };

    return (
        <AdmSection icon="💼" title="نظام الاشتراك" desc="كم يوماً مجانياً لكل متجر، ومتى يلزم الاشتراك." collapsible defaultOpen={false}>
            {body()}
        </AdmSection>
    );
};

export default SubscriptionModeCard;
