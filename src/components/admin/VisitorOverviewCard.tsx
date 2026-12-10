import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../services/supabaseClient';
import { AdmSection, AdmStat, AdmStatGrid, AdmSkeleton, AdmNumber, ADM_FIELD, admCount, admNum, HOURS, DAYS, BUYERS, SELLERS } from './ui';

/**
 * VisitorOverviewCard — الزوّارُ والمسجَّلون بمدىً يختاره ناصر (v16.71)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 طلبُ ناصر (٢ ديسمبر ٢٠٢٦): «يشمل الزوّارَ المسجَّلين وغيرَ المسجَّلين،
 *    وإحصاءً بالوقت الذي أختاره أو الساعة أو عدد الأيّام الذي أضيفه».
 *
 * 🪤 والمصدرُ `site_sessions` لا `user_sessions`: الثاني للمسجَّلين وحدهم،
 *    والزائرُ هو `user_id IS NULL`. (قِيس: ٩٩٥ زائراً من ١٢٠٣ جلسة.)
 *
 * 🔴 **ولا يُخترع هنا عددُ تنزيلاتٍ من المتجرين.** قاعدتُنا لا تعرفه ولا
 *    تستطيع: التنزيلُ يقع في متجر أبل/قوقل قبل أن يُفتح التطبيق، فلا يصل
 *    خادمَنا منه شيء. وما نعرفه هو **الفتحُ من التطبيق المثبَّت** (`is_pwa`)
 *    — وهو رقمٌ آخرُ يُسمّى باسمه. ورقمُ التنزيلات مكانُه تقاريرُ المتجرين.
 */
const RANGES: Array<{ k: string; h: number }> = [
    { k: 'ساعة', h: 1 },
    { k: '٢٤ ساعة', h: 24 },
    { k: '٧ أيام', h: 24 * 7 },
    { k: '٣٠ يوماً', h: 24 * 30 },
];

interface Ov {
    hours: number; sessions: number; guests: number; signed_sessions: number;
    signed_people: number; from_app: number; from_web: number; booked_sessions: number;
    new_accounts: number; new_buyers: number; new_sellers: number; bookings: number;
    prev_sessions: number; prev_accounts: number; total_accounts: number;
    total_sessions: number; channels: Record<string, number>; devices: Record<string, number>;
}

const num = (n?: number) => (typeof n === 'number' ? admNum(n) : '—');

/** فرقٌ بالنسبة المئوية — و«لا أساسَ» حين يكون السابقُ صفراً. */
const delta = (now?: number, prev?: number): { text: string; good?: boolean } | undefined => {
    if (typeof now !== 'number' || typeof prev !== 'number') return undefined;
    if (prev === 0) return now > 0 ? { text: 'جديد', good: true } : undefined;
    const p = Math.round(((now - prev) / prev) * 100);
    const sign = p > 0 ? '▲' : p < 0 ? '▼' : '—';
    return { text: `${sign} ${Math.abs(p)}٪ عن المدى السابق`, good: p === 0 ? undefined : p > 0 };
};

const VisitorOverviewCard: React.FC = () => {
    const [hours, setHours] = useState(24);
    // 🪤 ويُستعمل `AdmNumber` لا حقلٌ خام: النمطُ الخام `Number(v) || 1` كان
    //    يمنع المسحَ ويرفض الأرقام العربية في ١٩ موضعاً (أُصلح في v16.36)،
    //    و`commitOnly` يمنع نداءَ شبكةٍ لكلّ رقمٍ يُكتب («٣» ثمّ «٣٠»).
    const [days, setDays] = useState(1);
    const [d, setD] = useState<Ov | null>(null);
    const [loading, setLoading] = useState(true);
    const [err, setErr] = useState('');

    const load = useCallback(async (h: number) => {
        setLoading(true); setErr('');
        const { data, error } = await supabase.rpc('admin_visitor_overview', { p_hours: h });
        if (error) { setErr('تعذّرت القراءة — أعِد المحاولة.'); setLoading(false); return; }
        setD(data as Ov); setLoading(false);
    }, []);

    useEffect(() => { load(hours); }, [hours, load]);

    // 🪤 ولا تُبنى عبارةُ المعدود بيدها: «٣ ساعات» لا «٣ ساعة» — والصياغةُ
    //    مكانُها `admCount` وحدها (يحرسها `check-ar-plural.js`).
    const label = d ? `آخر ${d.hours < 24 ? admCount(d.hours, HOURS) : admCount(Math.round(d.hours / 24), DAYS)}` : '';

    return (
        <AdmSection
            title="الزوّار والمسجَّلون"
            desc="كلُّ من فتح الموقعَ أو التطبيق — بحسابٍ أو بلا حساب."
            icon="👥"
            action={
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    {RANGES.map(r => (
                        <button key={r.k} onClick={() => setHours(r.h)}
                            style={{
                                padding: '5px 11px', borderRadius: 999, cursor: 'pointer',
                                border: '1px solid var(--border-color)', fontWeight: 800, fontSize: '0.75rem',
                                background: hours === r.h ? 'var(--primary)' : 'transparent',
                                color: hours === r.h ? '#fff' : 'var(--text-secondary)',
                            }}>{r.k}</button>
                    ))}
                    <AdmNumber
                        value={days}
                        min={1}
                        max={366}
                        commitOnly
                        aria-label="عدد الأيام"
                        style={{ ...ADM_FIELD, width: 76 }}
                        onChange={(n) => { setDays(n); setHours(n * 24); }}
                    />
                    <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)' }}>يوماً</span>
                </div>
            }
        >
            {err && <div style={{ color: 'var(--danger)', fontWeight: 700, fontSize: '0.85rem' }}>{err}</div>}
            {loading && !d ? <AdmSkeleton rows={2} height={84} /> : (
                <>
                    <AdmStatGrid cols={4}>
                        <AdmStat icon="👣" label="زائر بلا حساب" value={num(d?.guests)} scope={label} tone="ok" />
                        <AdmStat icon="🙋" label="زيارة بحساب" value={num(d?.signed_sessions)}
                            scope={`${num(d?.signed_people)} شخصاً مختلفاً`} />
                        <AdmStat icon="📈" label="كل الزيارات" value={num(d?.sessions)}
                            scope={`من ${num(d?.total_sessions)} منذ البداية`} delta={delta(d?.sessions, d?.prev_sessions)} />
                        <AdmStat icon="✨" label="حساب جديد" value={num(d?.new_accounts)}
                            scope={`${admCount(d?.new_buyers ?? 0, BUYERS)} · ${admCount(d?.new_sellers ?? 0, SELLERS)}`}
                            delta={delta(d?.new_accounts, d?.prev_accounts)} />
                    </AdmStatGrid>
                    <div style={{ height: 10 }} />
                    <AdmStatGrid cols={4}>
                        <AdmStat icon="📱" label="فتحٌ من التطبيق" value={num(d?.from_app)}
                            scope="التطبيق المثبَّت — لا عددُ التنزيلات" />
                        <AdmStat icon="🌐" label="فتحٌ من المتصفّح" value={num(d?.from_web)} scope={label} />
                        <AdmStat icon="🎟️" label="زيارة انتهت بحجز" value={num(d?.booked_sessions)}
                            scope={d && d.sessions ? `${Math.round((d.booked_sessions / d.sessions) * 100)}٪ من الزيارات` : label} />
                        <AdmStat icon="🧾" label="طلبات" value={num(d?.bookings)} scope={label} />
                    </AdmStatGrid>
                    {/* 🪤 ولا يُعرض «عددُ التنزيلات» هنا بصفرٍ أو بتقدير — غيابُه
                        مقصودٌ ومشروح، فرقمٌ مخترَعٌ أسوأ من لا رقم. */}
                    <div style={{
                        marginTop: 12, padding: '9px 12px', borderRadius: 12, lineHeight: 1.7,
                        background: 'var(--bg-subtle, rgba(127,127,127,0.08))',
                        fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 600,
                    }}>
                        ℹ️ <strong>عددُ تنزيلات التطبيق</strong> لا تعرفه هذه اللوحة: التنزيلُ يقع في متجر
                        أبل أو قوقل قبل أن يُفتح التطبيق، فلا يصل خادمَنا منه شيء. مكانُه تقاريرُ
                        المتجرين. وما تراه هنا هو <strong>الفتحُ من التطبيق المثبَّت</strong>.
                    </div>
                </>
            )}
        </AdmSection>
    );
};

export default VisitorOverviewCard;
