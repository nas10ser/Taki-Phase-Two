import React, { useState } from 'react';
import { useHistory } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { subscriptionRepository, type RenewRefusal } from '../repositories/subscriptionRepository';
import { createT } from '../utils/helpers';
import { describeSubscription, subDay, type MySubscription, type SubTone } from '../utils/subscription';

/**
 * بطاقةُ حالة الاشتراك (v17.45) — تعرض ما قاله الخادمُ ولا تحسب شيئاً: الحالةُ والجملُ من `utils/subscription.ts`.
 * `compact` شريطٌ في لوحة التاجر يقود إلى الباقات، والكاملةُ في صفحة الاشتراك.
 */

/** لونٌ يُقرأ فوقه الأبيضُ في الوضعين، وخلفيّةٌ شفّافةٌ منه. */
const TONES: Record<SubTone, { solid: string; soft: string; line: string }> = {
    ok: { solid: '#047857', soft: 'rgba(16,185,129,0.13)', line: 'rgba(16,185,129,0.45)' },
    info: { solid: '#0369a1', soft: 'rgba(14,165,233,0.13)', line: 'rgba(14,165,233,0.45)' },
    soon: { solid: '#b45309', soft: 'rgba(245,158,11,0.16)', line: 'rgba(245,158,11,0.60)' },
    ended: { solid: '#b91c1c', soft: 'rgba(239,68,68,0.13)', line: 'rgba(239,68,68,0.55)' },
};

const renewRefusal = (why: RenewRefusal, t: (ar: string, en: string) => string): string =>
    why === 'store' ? t('اشتراكك يُدار من متجر التطبيقات: غيّر تجديده من صفحة الاشتراكات في إعدادات جوالك.',
        'Your subscription is managed by the app store: change its renewal from the subscriptions page in your phone settings.')
    : why === 'none' ? t('هذه الباقة لا تتجدد وحدها: اختر باقتك من جديد عند انتهائها.',
        'This package does not renew by itself: choose your package again when it ends.')
    : t('لم يتغيّر شيء: تعذّر الوصول إلى الخادم. حاول بعد قليل.', 'Nothing changed: the server could not be reached. Try again shortly.');

interface Props {
    sub: MySubscription;
    compact?: boolean;
    /** بعد تغيير التجديد: تُعاد القراءةُ من الخادم. */
    onChanged?: () => void | Promise<void>;
}

const SubscriptionStatusCard: React.FC<Props> = ({ sub, compact = false, onChanged }) => {
    const history = useHistory();
    const { customConfirm, customAlert, language } = useApp();
    const isRTL = language === 'ar';
    const t = createT(isRTL);
    const [busy, setBusy] = useState(false);

    const view = describeSubscription(sub, isRTL);
    const tone = TONES[view.tone];

    if (compact) {
        return (
            <button type="button" onClick={() => history.push('/subscription')}
                style={{
                    display: 'flex', alignItems: 'center', gap: 12, margin: '12px 16px 0', width: 'calc(100% - 32px)',
                    padding: '12px 14px', borderRadius: 16, cursor: 'pointer', background: 'var(--card-bg)',
                    border: `1.5px solid ${tone.line}`, boxShadow: 'var(--shadow)', textAlign: 'start',
                }}>
                <span aria-hidden style={{ fontSize: '1.3rem', width: 40, height: 40, borderRadius: 12, background: tone.soft, display: 'grid', placeItems: 'center', flexShrink: 0 }}>{view.icon}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontWeight: 900, color: 'var(--text-primary)', fontSize: '0.9rem' }}>{view.title}</span>
                    <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 700, marginTop: 2, lineHeight: 1.6 }}>
                        {view.when ? `${view.when.label} ${view.when.value}` : view.body[0]}
                    </span>
                </span>
                <span style={{ fontSize: '0.78rem', fontWeight: 900, color: '#fff', background: tone.solid, padding: '8px 12px', borderRadius: 10, whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {/* المعفى لا تُعرض له باقات في صفحته، فلا يعده الزرُّ بها */}
                    {sub.state === 'exempt' ? t('التفاصيل', 'Details') : t('الباقات', 'Packages')}
                </span>
            </button>
        );
    }

    const setRenew = async (on: boolean) => {
        const until = sub.paidUntil ? subDay(sub.paidUntil, isRTL) : '';
        const sure = await customConfirm(on
            ? t('تعود باقتك إلى التجدد وحدها عند موعدها. نُكمل؟', 'Your package will renew by itself again when it is due. Continue?')
            : t(`تبقى باقتك سارية حتى ${until}، ولا تتجدد بعده. نُكمل؟`, `Your package stays active until ${until} and will not renew after that. Continue?`));
        if (!sure) return;
        setBusy(true);
        const r = await subscriptionRepository.setAutoRenew(on);
        await onChanged?.();
        setBusy(false);
        await customAlert(r.ok
            ? on ? t('✅ ستتجدد باقتك وحدها.', '✅ Your package will renew by itself.') : t('✅ أُوقف التجديد.', '✅ Renewal is off.')
            : renewRefusal(r.why, t));
    };

    return (
        <section aria-label={t('حالة اشتراكك', 'Your subscription')}
            style={{ background: 'var(--card-bg)', borderRadius: 22, border: `1.5px solid ${tone.line}`, boxShadow: 'var(--shadow)', padding: 18 }}>
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                <span aria-hidden style={{ fontSize: '1.6rem', width: 52, height: 52, borderRadius: 16, background: tone.soft, display: 'grid', placeItems: 'center', flexShrink: 0 }}>{view.icon}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <h2 style={{ margin: 0, fontWeight: 900, fontSize: '1.1rem', color: 'var(--text-primary)' }}>{view.title}</h2>
                    {view.body.map((line) => (
                        <p key={line} style={{ margin: '6px 0 0', fontSize: '0.88rem', lineHeight: 1.8, fontWeight: 600, color: 'var(--text-secondary)' }}>{line}</p>
                    ))}
                </div>
            </div>
            {view.facts.length > 0 && <dl style={{ display: 'flex', flexWrap: 'wrap', gap: 10, margin: '16px 0 0' }}>
                {view.facts.map((f) => (
                    <div key={f.label} style={{ flex: '1 1 140px', background: tone.soft, borderRadius: 14, padding: '10px 12px' }}>
                        <dt style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>{f.label}</dt>
                        <dd style={{ margin: '3px 0 0', fontSize: '0.9rem', fontWeight: 900, color: 'var(--text-primary)' }}>{f.value}</dd>
                    </div>
                ))}
            </dl>}
            {view.next === 'verify' && (
                <button type="button" onClick={() => history.push('/seller?tab=form')}
                    style={{ marginTop: 14, width: '100%', minHeight: 48, borderRadius: 14, border: 'none', cursor: 'pointer', background: tone.solid, color: '#fff', fontWeight: 900, fontSize: '0.95rem' }}>
                    {t('🪪 وثّق متجرك', '🪪 Verify your store')}
                </button>
            )}
            {sub.freeRenewal !== null && (
                <button type="button" disabled={busy} onClick={() => { void setRenew(!sub.freeRenewal); }}
                    style={{ marginTop: 12, width: '100%', minHeight: 44, borderRadius: 14, border: '1.5px solid var(--border-color)', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1, background: 'transparent', color: 'var(--text-primary)', fontWeight: 800, fontSize: '0.88rem' }}>
                    {busy ? t('لحظة…', 'One moment…') : sub.freeRenewal ? t('أوقف التجديد', 'Stop renewal') : t('أعد تشغيل التجديد', 'Turn renewal back on')}
                </button>
            )}
        </section>
    );
};

export default SubscriptionStatusCard;
