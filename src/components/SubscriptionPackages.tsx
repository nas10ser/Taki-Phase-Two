import React from 'react';
import { effectivePrice, type LocationPackage } from '../data/packages';
import { createT } from '../utils/helpers';
import type { InvoiceTaxSettings } from '../utils/invoice';
import { daysText, locationsText } from '../utils/subscription';
import { fmtSAR, splitInclusive, vatOnTop } from '../utils/vat';

/** باقاتُ الاشتراك كما يراها صاحبُ المتجر: سعرٌ واحدٌ من الكتالوج الحيّ، ومعه ضريبتُه إن كانت تُحصَّل. */

/** إطارٌ ذهبيٌّ يصحّ في الوضعين: داخلُه لونُ البطاقة، والمختارةُ بلمسةٍ دافئة وظلّ. */
const goldRing = (selected: boolean): React.CSSProperties => ({
    border: `${selected ? 2.5 : 2}px solid transparent`,
    borderRadius: 24,
    backgroundImage: selected
        ? 'linear-gradient(var(--gold-soft), var(--gold-soft)), linear-gradient(var(--card-bg), var(--card-bg)), var(--gold-grad)'
        : 'linear-gradient(var(--card-bg), var(--card-bg)), var(--gold-grad)',
    backgroundOrigin: 'border-box',
    backgroundClip: selected ? 'padding-box, padding-box, border-box' : 'padding-box, border-box',
    boxShadow: selected ? '0 14px 34px rgba(245,158,11,0.42)' : '0 4px 18px rgba(245,158,11,0.13)',
    transition: 'box-shadow 0.2s ease',
});

const Feature: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <span className="flex items-start gap-2">
        <span aria-hidden className="mt-[1px] w-[18px] h-[18px] rounded-full bg-emerald-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">✓</span>
        <span className="text-[13px] leading-relaxed font-semibold text-[var(--text-secondary)]">{children}</span>
    </span>
);

/** ما يدفعه فعلاً عن مدّةٍ واحدة: صافي الباقة، وضريبتُه حين تُضاف فوقه. */
export const packageDue = (p: LocationPackage, tax: InvoiceTaxSettings | null): { net: number; vat: number; total: number } => {
    const net = effectivePrice(p);
    const vat = tax?.vat_enabled && tax.prices_include_vat === false ? vatOnTop(net, tax.vat_rate ?? 15) : 0;
    return { net, vat, total: Math.round((net + vat) * 100) / 100 };
};

/** سطرُ الضريبة تحت الباقة المختارة. */
export const PackageTaxLine: React.FC<{ pkg: LocationPackage; tax: InvoiceTaxSettings | null; isRTL: boolean }> = ({ pkg, tax, isRTL }) => {
    const t = createT(isRTL);
    const { net, vat, total } = packageDue(pkg, tax);
    if (net === 0 || !tax) return null;
    const rate = tax.vat_rate ?? 15;
    if (!tax.vat_enabled) {
        return (
            <p className="text-center text-xs font-bold text-[var(--text-secondary)] mt-3 leading-relaxed">
                🧾 {t('لا تُحصَّل ضريبة قيمة مضافة على الاشتراك الآن: المنشأة غير مسجّلة فيها بعد. وبعد تسجيلها تُضاف على السعر.',
                    'No VAT is charged on subscriptions right now: the entity is not VAT-registered yet. Once it is, VAT is added on top of the price.')}
            </p>
        );
    }
    const inside = tax.prices_include_vat !== false ? splitInclusive(net, rate) : null;
    return (
        <div className="text-center mt-3 leading-relaxed rounded-xl py-2 px-3 mx-auto max-w-sm border border-teal-600/30 bg-teal-600/10">
            <div className="text-xs font-bold text-[var(--text-secondary)]">
                {inside
                    ? t(`السعر يشمل ضريبة القيمة المضافة ${rate}٪: ${fmtSAR(inside.base)} ر.س + ${fmtSAR(inside.vat)} ر.س`,
                        `The price includes ${rate}% VAT: ${fmtSAR(inside.base)} SAR + ${fmtSAR(inside.vat)} SAR`)
                    : t(`سعر الباقة ${fmtSAR(net)} ر.س + ضريبة القيمة المضافة ${rate}٪ (${fmtSAR(vat)} ر.س)`,
                        `Package price ${fmtSAR(net)} SAR + ${rate}% VAT (${fmtSAR(vat)} SAR)`)}
            </div>
            <div className="text-[13px] font-extrabold text-[var(--text-primary)]">
                {t(`الإجمالي: ${fmtSAR(total)} ر.س`, `Total: ${fmtSAR(total)} SAR`)}
            </div>
        </div>
    );
};

const period = (d: number, isRTL: boolean): string =>
    d === 30 ? (isRTL ? 'ر.س / شهرياً' : 'SAR / month') : isRTL ? `ر.س كل ${daysText(d, true)}` : `SAR every ${daysText(d, false)}`;

interface Props {
    packages: LocationPackage[];
    selectedId: number | null;
    onSelect: (id: number) => void;
    /** باقتُه السارية، أو آخرُ باقةٍ بعد انتهائها. */
    mine: { id: number; running: boolean } | null;
    isRTL: boolean;
}

const SubscriptionPackages: React.FC<Props> = ({ packages, selectedId, onSelect, mine, isRTL }) => {
    const t = createT(isRTL);
    return (
        <div role="radiogroup" aria-label={t('الباقات', 'Packages')} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {packages.map((p) => {
                const selected = p.id === selectedId;
                const price = effectivePrice(p);
                return (
                    <button key={p.id} type="button" role="radio" aria-checked={selected} onClick={() => onSelect(p.id)}
                        style={goldRing(selected)} className="text-start p-5 relative flex flex-col">
                        <span className="flex items-start justify-between gap-2 min-h-[28px] mb-1">
                            {mine?.id === p.id ? (
                                <span className={`text-xs font-extrabold text-white px-2.5 py-1 rounded-full ${mine.running ? 'bg-emerald-700' : 'bg-slate-600'}`}>
                                    {mine.running ? t('باقتك الحالية', 'Your current package') : t('آخر باقة لك', 'Your last package')}
                                </span>
                            ) : <span />}
                            <span aria-hidden className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-sm font-black shrink-0 ${selected ? '' : 'border-2 border-amber-300/50'}`}
                                style={selected ? { background: 'var(--gold-grad)' } : undefined}>{selected ? '✓' : ''}</span>
                        </span>
                        <span className="text-xl font-black text-[var(--text-primary)]">{isRTL ? p.ar : (p.en || p.ar)}</span>
                        <span className="flex items-end gap-1.5 mt-3">
                            {price > 0 ? (
                                <>
                                    <span className="text-[2.4rem] leading-none font-black text-[var(--text-primary)]">{price.toLocaleString('en-US')}</span>
                                    <span className="text-[var(--text-secondary)] font-bold mb-1 text-sm">{period(p.durationDays, isRTL)}</span>
                                </>
                            ) : <span className="text-[1.8rem] leading-none font-black text-[var(--text-primary)]">{t('بلا مقابل', 'Free of charge')}</span>}
                        </span>
                        <span className="mt-4 pt-4 border-t border-amber-300/40 flex flex-col gap-2.5">
                            <Feature>{p.max === 1
                                ? t('موقع واحد على الخريطة', 'One location on the map')
                                : t(`حتى ${locationsText(p.max, true)} على الخريطة لفروع متجرك`, `Up to ${locationsText(p.max, false)} on the map for your branches`)}</Feature>
                            <Feature>{t('عروض وحجوزات بلا حد', 'Unlimited deals and bookings')}</Feature>
                            <Feature>{t('بلا عمولة على مبيعاتك', 'No commission on your sales')}</Feature>
                        </span>
                    </button>
                );
            })}
        </div>
    );
};

export default SubscriptionPackages;
