/**
 * AdminTax v12.16 — تبويب «الزكاة والضريبة» 🧾 (نظام متكامل بزر واحد)
 *
 * v12.15: عدّاد التسجيل + جدول شهري + تقدير زكاة + فواتير مبيعات للطباعة.
 * v12.16 (طلب ناصر: «نظام متكامل يعمل بزر واحد ويفهم متطلبات الهيئة والاسترداد»):
 *  1. سجلّ فواتير المشتريات/المصروفات (ضريبة المدخلات) — جدول expense_invoices —
 *     هذا هو أساس «استرداد المبالغ الضريبية»: ضريبة مشترياتك تُخصم من ضريبة مبيعاتك.
 *  2. «الإقرار الضريبي بزر واحد»: اختر الربع → زر واحد يولّد تقريراً بنفس بنود
 *     نموذج إقرار الهيئة (مبيعات خاضعة ١٥٪، مشتريات خاضعة، صافي مستحق/مسترد)
 *     جاهزاً للطباعة/PDF، ومعه CSV.
 *  3. «كل فواتير العملاء بزر واحد»: ملف طباعة واحد يضم كل فواتير الفترة
 *     (فاتورة لكل صفحة) — للأرشفة أو تسليم المحاسب.
 *  4. حاسبة الوعاء الزكوي (رأس المال + الأرباح − الأصول الثابتة) تُحفظ بالإعدادات.
 *
 * ملاحظة نظامية مضمّنة بالواجهة: الربط الفعلي API مع «فاتورة» (المرحلة الثانية)
 * يتطلب تسجيلاً ضريبياً سارياً وتفعيل ربط من بوابة الهيئة — كل البيانات هنا مخزّنة
 * بالصيغة الصحيحة بحيث يكون الربط لاحقاً تشغيلاً لا إعادة بناء.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { AdmError, AdmSection, AdmSearch, INVOICES } from '../../components/admin/ui';
import useListSearch from '../../hooks/useListSearch';
import { arCount } from '../../utils/arPlural';
import { supabase } from '../../services/supabaseClient';
import { adminService } from '../../services/adminService';
import { permLabel } from '../../data/adminPermissions';
import { ExportButton } from '../../components/admin/ExportButton';
import { CsvColumn } from '../../utils/csvExport';
import { buildInvoiceHtml, invoiceAmounts, invoiceDocument, invoiceDisplayNo, invoiceIsPaid, InvoiceCustomer, esc } from '../../utils/invoice';
import { openPrintOverlay, prepared } from '../../utils/printOverlay';
import { invoiceQrForPayment } from '../../utils/zatcaQr';
import { salesTotal } from '../../utils/subscriptionSales';
import { splitVat, vatIsOn } from '../../../shared/vatMath';
import { invalidateVatMode } from '../../hooks/useVatMode';
import { invalidatePlatformSettings } from '../../context/platformSettings';
import { invalidateOperatorIdentity } from '../../data/operatorIdentity';
import { normalizeArabicNumerals } from '../../utils/helpers';
import { saveErrorMessage } from '../../utils/publishError';

// ─── أنواع ───────────────────────────────────────────────────────────────────
interface TaxSettings {
    entity_name: string;
    cr_number: string;
    vat_number: string;
    entity_address: string;
    vat_enabled: boolean;
    prices_include_vat: boolean;
    vat_rate: number;
    zakat_rate: number;
    zakat_capital: number;       // رأس المال — لحاسبة الوعاء
    zakat_profit: number;        // صافي الربح السنوي
    zakat_fixed_assets: number;  // الأصول الثابتة (تُخصم)
}

const DEFAULT_SETTINGS: TaxSettings = {
    entity_name: 'TAKI — تاكي', cr_number: '', vat_number: '', entity_address: '',
    vat_enabled: false, prices_include_vat: true, vat_rate: 15, zakat_rate: 2.5,
    zakat_capital: 0, zakat_profit: 0, zakat_fixed_assets: 0,
};

interface PaymentRow {
    id: string; merchant_id: string; plan_id: string | null; amount: number; invoice_no?: number | null;
    currency: string | null; status: string | null; branches_count: number | null;
    period_start: string | null; period_end: string | null; discount_percent: number | null;
    paid_at: string | null; created_at: string; tax?: Partial<TaxSettings> | null;
}

interface ExpenseRow {
    id: string; invoice_date: string; supplier_name: string; supplier_vat_number: string | null;
    invoice_ref: string | null; description: string | null; category: string | null;
    amount_gross: number; vat_amount: number; created_at: string;
}

interface MonthRow { key: string; label: string; count: number; gross: number; vat: number; net: number; }
interface Quarter { key: string; label: string; start: number; end: number; }

const VAT_MANDATORY = 375_000;
const VAT_VOLUNTARY = 187_500;
const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const Q_NAMES = ['الأول', 'الثاني', 'الثالث', 'الرابع'];
const EXPENSE_CATS = [
    { id: 'hosting', label: '☁️ استضافة وتقنية' }, { id: 'marketing', label: '📣 تسويق وإعلان' },
    { id: 'equipment', label: '💻 أجهزة ومعدات' }, { id: 'services', label: '🤝 خدمات مهنية' },
    { id: 'other', label: '📦 أخرى' },
];

// v13.37 — بيانات العميل الضريبية للفاتورة القياسية (B2B). builder الخاص
// بـSupabase كائن thenable لا Promise، فلا .catch عليه — نلفّه هنا.
const fetchInvoiceCustomer = async (merchantId: string): Promise<InvoiceCustomer | null> => {
    try {
        const { data } = await supabase.rpc('invoice_customer_details', { p_merchant_id: merchantId });
        return (data as InvoiceCustomer) || null;
    } catch { return null; }
};

const isPaid = invoiceIsPaid;   // المصدر الموحّد في utils/invoice (v12.17)
const fmt = (n: number): string => n.toLocaleString('ar-SA', { maximumFractionDigits: 2 });
const catLabel = (id: string | null): string => EXPENSE_CATS.find(c => c.id === id)?.label || '📦 أخرى';

// آخر ٤ أرباع (الحالي أولاً) — الإقرار ربع سنوي للمنشآت تحت ٤٠ مليون ر.س.
function lastQuarters(): Quarter[] {
    const out: Quarter[] = [];
    const now = new Date();
    let y = now.getFullYear(), qi = Math.floor(now.getMonth() / 3);
    for (let k = 0; k < 4; k++) {
        const start = new Date(y, qi * 3, 1).getTime();
        const end = new Date(y, qi * 3 + 3, 1).getTime();
        out.push({ key: `${y}-Q${qi + 1}`, label: `الربع ${Q_NAMES[qi]} ${y} (${AR_MONTHS[qi * 3]}–${AR_MONTHS[qi * 3 + 2]})`, start, end });
        qi--; if (qi < 0) { qi = 3; y--; }
    }
    return out;
}

/**
 * VatStatusPanel (v13.38) — من أعلن وضعه الضريبي ومن لم يفعل.
 * «لم يحدّد» هي الخانة الخطرة: قد يكون بينهم مسجّل تصدر فواتيره بلا ضريبة.
 */
/**
 * MerchantVatCard — ضريبة **طلبات التجار** (v14.17)
 * ═══════════════════════════════════════════════════════════════════════════
 * مفصولة تماماً عن ضريبة اشتراكات تاكي. قاعدتان تحكمانها ولا ثالث:
 *   ١) تظهر الضريبة على فاتورة الطلب **برقم التاجر الضريبي وحده** — لا بمفتاح
 *      من هنا. البائع في ذلك العقد هو التاجر، فتسجيلُ تاكي لا يخصّه.
 *   ٢) أسعار التجزئة في السعودية **شاملة** الضريبة، فتُستخرج من السعر المعلن
 *      ولا تُضاف فوقه. لا خيار هنا لأن لا خيار في النظام.
 * والنسبة رقمٌ واحد يقرؤه الموقع والبوتان والقاعدة معاً من هذه البطاقة.
 */
const MerchantVatCard: React.FC = () => {
    // النسبةُ مفتاحٌ محميّ يكتبه المديرُ الأعلى وحده، وعددُ الفواتير لأصحاب «الأمور المالية».
    const { customAlert, hasPermission, isSuperAdmin } = useApp();
    const [rate, setRate] = useState('15');
    const [saved, setSaved] = useState('15');
    const [busy, setBusy] = useState(false);
    const [stats, setStats] = useState<{ invoices: number; taxed: number } | null>(null);

    // «محفوظة» تُقال عن نسبةٍ قُرئت وحدها، وعددُ الفواتير لا يُعرض صفراً إن تعذّر عدُّه.
    const [failed, setFailed] = useState(false);
    const load = useCallback(async () => {
        const [read, all, taxed] = await Promise.all([
            adminService.getPlatformSetting<{ rate?: number | string | null }>('merchant_vat'),
            supabase.from('order_invoices').select('barcode', { count: 'exact', head: true }),
            supabase.from('order_invoices').select('barcode', { count: 'exact', head: true }).not('vat_amount', 'is', null),
        ]);
        setFailed(!read.ok);
        if (read.ok) {
            const r = read.value?.rate == null ? NaN : Number(read.value.rate);
            const v = Number.isFinite(r) && r >= 0 && r <= 100 ? String(r) : '15';
            setRate(v); setSaved(v);
        }
        if (!all.error && !taxed.error) setStats({ invoices: all.count || 0, taxed: taxed.count || 0 });
    }, []);
    useEffect(() => { load(); }, [load]);

    const card = 'bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--border-color)] shadow-sm';
    const dirty = rate !== saved;

    const save = async () => {
        const n = parseFloat(normalizeArabicNumerals(rate));
        if (!Number.isFinite(n) || n < 0 || n > 100) { await customAlert('⚠️ أدخل نسبة بين 0 و100.'); return; }
        setBusy(true);
        const { error } = await supabase.from('platform_settings').upsert({
            key: 'merchant_vat',
            value: { rate: n },
            description: 'نسبة ضريبة القيمة المضافة على طلبات التجار (تجزئة، مضمّنة في السعر)',
            updated_at: new Date().toISOString(),
        });
        setBusy(false);
        if (error) { await customAlert(saveErrorMessage(error, true)); return; }
        setSaved(String(n));
        await customAlert(`✅ حُفظت النسبة (${n}٪).\nتسري على الطلبات الجديدة فقط — والفواتير الصادرة تحتفظ بنسبتها كما جُمِّدت.`);
    };

    return (
        <section className={card}>
            <h3 className="font-extrabold text-sm text-[var(--text-primary)] mb-1">🧾 ضريبة طلبات التجار</h3>
            <p className="text-[11px] font-bold text-[var(--text-secondary)] mb-3 leading-relaxed">
                الضريبة تظهر على فاتورة الطلب <b>إذا كان لذلك التاجر رقم ضريبي صحيح</b> — لا دخل لتسجيل تاكي بها،
                لأن البائع في ذلك الطلب هو التاجر. وأسعار التجزئة في السعودية <b>شاملة</b> الضريبة، فتُستخرج من
                السعر المعلن ولا تُضاف فوقه.
            </p>
            {failed ? <AdmError message="تعذّر تحميل النسبة المحفوظة." onRetry={load} /> : (<div className="flex flex-wrap items-end gap-3">
                <label className="block">
                    <span className="text-[10px] font-bold text-[var(--text-secondary)] block mb-1">نسبة الضريبة ٪</span>
                    <input
                        type="number" min={0} max={100} step={0.5} inputMode="decimal" dir="ltr"
                        value={rate} disabled={!isSuperAdmin}
                        onChange={e => setRate(normalizeArabicNumerals(e.target.value))}
                        className="w-28 px-3 py-2 bg-[var(--body-bg)] border border-[var(--border-color)] rounded-xl text-sm font-extrabold text-[var(--text-primary)] text-center outline-none focus:border-teal-500"
                    />
                </label>
                {!isSuperAdmin && <span className="text-[11px] font-bold text-[var(--text-secondary)]">تغيير النسبة للمدير الأعلى وحده.</span>}
                {isSuperAdmin && <button onClick={save} disabled={busy || !dirty}
                    className="px-5 py-2 rounded-xl text-xs font-extrabold text-white disabled:opacity-40"
                    style={{ background: 'linear-gradient(135deg,#0d9488,#0f766e)' }}>
                    {busy ? 'جاري الحفظ…' : dirty ? '💾 حفظ النسبة' : '✓ محفوظة'}
                </button>}
                {stats && hasPermission('action_view_finance') && (
                    <div className="text-[11px] font-bold text-[var(--text-secondary)]">
                        الفواتير: <b className="text-[var(--text-primary)]">{stats.invoices.toLocaleString('en-US')}</b>
                        {' · '}عليها ضريبة: <b className="text-[var(--text-primary)]">{stats.taxed.toLocaleString('en-US')}</b>
                    </div>
                )}
            </div>)}
            <div className="text-[11px] font-bold text-amber-600 mt-3 leading-relaxed">
                ⚠️ تغيير النسبة يسري على الطلبات الجديدة وحدها. كل فاتورة صادرة تحتفظ بنسبتها ومبلغها كما جُمِّدا
                لحظة البيع — فلا تتغيّر ورقةٌ سُلِّمت لمشترٍ.
            </div>
        </section>
    );
};

const VatStatusPanel: React.FC = () => {
    const [data, setData] = useState<any>(null);
    useEffect(() => {
        supabase.rpc('admin_vat_status_summary').then(({ data }) => setData(data));
    }, []);
    if (!data) return null;
    const cardCls = 'bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--border-color)] shadow-sm';
    const undeclared = Number(data.undeclared) || 0;
    const chip = (label: string, n: number, color: string) => (
        <div className="rounded-xl border border-[var(--border-color)] p-3 text-center">
            <div className="text-[10px] font-bold text-[var(--text-secondary)]">{label}</div>
            <div className="text-lg font-black" style={{ color }}>{n}</div>
        </div>
    );
    return (
        <section className={cardCls} style={{ borderTop: '3px solid #6366f1' }}>
            <h3 className="font-extrabold text-sm text-[var(--text-primary)] mb-1">🏪 الأوضاع الضريبية للتجار</h3>
            <p className="text-[11px] text-[var(--text-secondary)] font-bold mb-3 leading-relaxed">
                التاجر المسجّل تصدر فواتير طلباته «فاتورة ضريبية مبسطة» برمز QR. ومن <b>لم يحدّد</b> قد يكون
                مسجّلاً دون أن ينتبه لإدخال رقمه — فتصدر فواتيره بلا ضريبة، وهي مخالفة عليه.
            </p>
            <div className="grid grid-cols-3 gap-2 mb-3">
                {chip('مسجّل ✅', Number(data.registered) || 0, '#0d9488')}
                {chip('غير مسجّل', Number(data.not_registered) || 0, 'var(--text-secondary)')}
                {chip('لم يحدّد ⚠️', undeclared, undeclared > 0 ? '#b45309' : 'var(--text-secondary)')}
            </div>
            {undeclared > 0 && (
                <div className="text-[11px] font-bold text-amber-600 leading-relaxed">
                    ⚠️ {undeclared} تاجر لم يحدّد وضعه بعد — تظهر لهم بطاقة السؤال في لوحاتهم تلقائياً.
                </div>
            )}
            {Array.isArray(data.merchants) && data.merchants.length > 0 && (
                <div className="mt-3 space-y-1.5 max-h-64 overflow-y-auto">
                    {data.merchants.map((m: any, i: number) => (
                        <div key={i} className="flex items-center justify-between gap-2 border border-[var(--border-color)] rounded-lg px-3 py-1.5">
                            <span className="text-[11px] font-extrabold text-[var(--text-primary)] truncate">{m.name}</span>
                            <span className="text-[10px] font-bold shrink-0" style={{
                                color: m.status === 'registered' ? '#0d9488' : m.status === 'undeclared' ? '#b45309' : 'var(--text-secondary)',
                            }}>
                                {m.status === 'registered' ? `✅ ${m.vat || 'مسجّل'}` : m.status === 'undeclared' ? '⚠️ لم يحدّد' : 'غير مسجّل'}
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
};

// ─── المكوّن ─────────────────────────────────────────────────────────────────
const AdminTax: React.FC = () => {
    const { customAlert, customConfirm, user, hasPermission, isSuperAdmin } = useApp();
    // بلا هذه الصلاحية تعود دفعاتُ الاشتراك صفرَ صفوفٍ بلا خطأ: فلا يُعرض ما يُحسب منها.
    const canMoney = hasPermission('action_view_finance');
    const [settings, setSettings] = useState<TaxSettings>(DEFAULT_SETTINGS);
    const [payments, setPayments] = useState<PaymentRow[]>([]);
    const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
    const [names, setNames] = useState<Record<string, string>>({});
    // v16.30 — بحثٌ في فواتير المشتريات وفواتير العملاء. 🔴 والشاشةُ تعرض
    //    أحدثَ ٣٠/٥٠ من ألفٍ وألفين محمَّلة، فالبحثُ هنا **يوسّع** ما يُرى
    //    لا يضيّقه: يطابق على الكلّ ثمّ يُقتطع المعروض.
    const expSearch = useListSearch(expenses, e => [e.supplier_name, e.supplier_vat_number, e.invoice_ref, e.description, e.category]);
    const paySearch = useListSearch(payments, p2 => [names[p2.merchant_id], p2.merchant_id, p2.plan_id, p2.invoice_no, p2.status]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [dirty, setDirty] = useState(false);
    const quarters = useMemo(lastQuarters, []);
    const [qKey, setQKey] = useState(quarters[0].key);
    // نموذج فاتورة مشتريات جديدة
    const [exp, setExp] = useState({ date: new Date().toISOString().slice(0, 10), supplier: '', vatNo: '', ref: '', desc: '', cat: 'hosting', gross: '', vat: '' });
    const [addingExp, setAddingExp] = useState(false);

    // الإقرارُ يُحسب من الثلاثة معاً: ما لم يُقرأ منها لا يُعرض صفراً، ولا يُحفظ فوقه.
    const [failed, setFailed] = useState(false);
    const load = useCallback(async () => {
        setLoading(true);
        const [s, { data: pays, error: payErr }, { data: exps, error: expErr }] = await Promise.all([
            adminService.getPlatformSetting<Partial<TaxSettings>>('tax_settings'),
            supabase.from('subscription_payments').select('*').order('created_at', { ascending: false }).limit(2000),
            supabase.from('expense_invoices').select('*').order('invoice_date', { ascending: false }).limit(1000),
        ]);
        if (!s.ok || payErr || expErr) { setFailed(true); setLoading(false); return; }
        setFailed(false);
        if (s.value) setSettings({ ...DEFAULT_SETTINGS, ...s.value });
        const rows = (pays || []) as PaymentRow[];
        setPayments(rows);
        setExpenses((exps || []) as ExpenseRow[]);
        const ids = Array.from(new Set(rows.map(r => r.merchant_id).filter(Boolean)));
        if (ids.length) {
            const { data: us } = await supabase.from('users').select('id, name, shop').in('id', ids.slice(0, 500));
            const m: Record<string, string> = {};
            (us || []).forEach((u: any) => { m[u.id] = u.shop || u.name || u.id; });
            setNames(m);
        }
        setLoading(false);
        setDirty(false);
    }, []);
    useEffect(() => { load(); }, [load]);

    const upd = (patch: Partial<TaxSettings>) => { setSettings(prev => ({ ...prev, ...patch })); setDirty(true); };

    const saveSettings = async () => {
        if (saving) return;
        setSaving(true);
        const res = await adminService.setPlatformSetting('tax_settings', settings, 'إعدادات الزكاة والضريبة والفواتير (v12.16)');
        setSaving(false);
        if (!res.success) { await customAlert(res.error ?? 'لم يُحفظ التغيير. أعد المحاولة بعد قليل.'); return; }
        setDirty(false);
        // v13.38 — كل واجهات الضريبة تقرأ من useVatMode المخزّن؛ نُبطله هنا
        // فتظهر آثار التفعيل فوراً في كل الصفحات بلا إعادة تحميل.
        // v16.25 — ويُبطَّل مخزونُ **دفعة الإعدادات** كذلك، وإلّا بقي
        //          `tax_settings` القديمُ يُقدَّم لكلّ قارئٍ حتى تنتهي مهلتُه.
        invalidatePlatformSettings();
        invalidateOperatorIdentity();
        invalidateVatMode();
        await customAlert(vatIsOn(settings)
            ? '✅ حُفظت الإعدادات — ضريبة الاشتراكات مفعّلة الآن وتظهر على فواتير الباقات. (فواتير طلبات المشترين لا تتأثّر — تلك ترتبط برقم كل تاجر الضريبي وحده.)'
            : '✅ حُفظت إعدادات الزكاة والضريبة.');
    };

    // ─── حسابات المبيعات ─────────────────────────────────────────────────────
    const paid = useMemo(() => payments.filter(isPaid), [payments]);
    const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

    const rev12m = useMemo(() => {
        const cutoff = Date.now() - 365 * 86400000;
        return paid.reduce((a, p) => (new Date(p.paid_at || p.created_at).getTime() >= cutoff ? a + (Number(p.amount) || 0) : a), 0);
    }, [paid]);

    const monthly = useMemo<MonthRow[]>(() => {
        const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const byMonth = new Map<string, PaymentRow[]>();
        for (const p of paid) {
            const k = monthKey(new Date(p.paid_at || p.created_at));
            const of = byMonth.get(k);
            if (of) of.push(p); else byMonth.set(k, [p]);
        }
        const now = new Date();
        return Array.from({ length: 12 }, (_, i) => {
            const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
            return { key: monthKey(d), label: `${AR_MONTHS[d.getMonth()]} ${d.getFullYear()}`, ...salesTotal(byMonth.get(monthKey(d)) || [], settings) };
        });
    }, [paid, settings]);

    const totals = useMemo(() => monthly.reduce(
        (a, r) => ({ count: a.count + r.count, gross: a.gross + r.gross, vat: a.vat + r.vat, net: a.net + r.net }),
        { count: 0, gross: 0, vat: 0, net: 0 }
    ), [monthly]);

    // ─── الإقرار الربع سنوي (زر واحد) ────────────────────────────────────────
    const quarter = useMemo(() => quarters.find(q => q.key === qKey) || quarters[0], [quarters, qKey]);
    const vatReturn = useMemo(() => {
        const inQ = (t: number) => t >= quarter.start && t < quarter.end;
        const sales = salesTotal(paid.filter((p) => inQ(new Date(p.paid_at || p.created_at).getTime())), settings);
        let purchGross = 0, purchVat = 0, purchCount = 0;
        for (const e of expenses) {
            const t = new Date(e.invoice_date + 'T00:00:00').getTime();
            if (!inQ(t)) continue;
            purchGross += Number(e.amount_gross) || 0; purchVat += Number(e.vat_amount) || 0; purchCount += 1;
        }
        // v13.30 — تصفير انجراف الفاصلة العائمة بعد الجمع: كل بند في الإقرار
        // مُقرَّب لأقرب هللة، والبند ٧ = البند ٥ − البند ٦ حرفياً (بلا فرق هللة).
        purchGross = round2(purchGross); purchVat = round2(purchVat);
        const netDue = round2(sales.vat - purchVat);   // موجب = تدفع للهيئة، سالب = رصيد استرداد
        return { salesGross: sales.gross, salesVat: sales.vat, salesNet: sales.net, salesCount: sales.count, purchGross, purchVat, purchNet: round2(purchGross - purchVat), purchCount, netDue };
    }, [paid, expenses, quarter, settings]);

    // ─── الزكاة (حاسبة الوعاء) ───────────────────────────────────────────────
    const zakatBase = useMemo(() => Math.max(0, (settings.zakat_capital || 0) + (settings.zakat_profit || 0) - (settings.zakat_fixed_assets || 0)), [settings]);
    const zakatDue = useMemo(() => (zakatBase * (settings.zakat_rate || 2.5)) / 100, [zakatBase, settings.zakat_rate]);
    const zakatQuick = useMemo(() => (totals.net * (settings.zakat_rate || 2.5)) / 100, [totals.net, settings.zakat_rate]);

    const meter = Math.min(100, (rev12m / VAT_MANDATORY) * 100);
    const meterState = rev12m >= VAT_MANDATORY ? 'over' : rev12m >= VAT_VOLUNTARY ? 'mid' : 'under';

    // ─── فواتير المشتريات (CRUD) ─────────────────────────────────────────────
    const suggestedVat = (grossStr: string): string => {
        const g = parseFloat(grossStr);
        if (!Number.isFinite(g) || g <= 0) return '';
        return splitVat(g, settings.vat_rate, true).vat.toFixed(2);
    };
    const addExpense = async () => {
        const gross = parseFloat(exp.gross);
        if (!exp.supplier.trim() || !Number.isFinite(gross) || gross <= 0) {
            await customAlert('أدخل اسم المورد ومبلغ الفاتورة على الأقل.'); return;
        }
        const vat = parseFloat(exp.vat);
        setAddingExp(true);
        const { error } = await supabase.from('expense_invoices').insert({
            invoice_date: exp.date, supplier_name: exp.supplier.trim(),
            supplier_vat_number: exp.vatNo.trim() || null, invoice_ref: exp.ref.trim() || null,
            description: exp.desc.trim() || null, category: exp.cat,
            amount_gross: gross, vat_amount: Number.isFinite(vat) && vat >= 0 ? vat : parseFloat(suggestedVat(exp.gross)) || 0,
            created_by: (user as any)?.id || null,
        });
        setAddingExp(false);
        if (error) { await customAlert(saveErrorMessage(error, true)); return; }
        setExp({ date: new Date().toISOString().slice(0, 10), supplier: '', vatNo: '', ref: '', desc: '', cat: exp.cat, gross: '', vat: '' });
        load();
    };
    const removeExpense = async (id: string) => {
        const ok = await customConfirm('حذف فاتورة المشتريات هذه؟');
        if (!ok) return;
        // v13.71 — كان الحذف بلا أي فحص: لو رفضته السياسة أو انقطع الاتصال
        // أعادت الصفحة التحميل والصفّ مكانه، بلا كلمة واحدة للمدير. و`select`
        // إلزامي هنا لأن حذفاً ترفضه RLS يعود بـ`error=null` وصفر صفوف.
        const { data, error } = await supabase.from('expense_invoices').delete().eq('id', id).select('id');
        if (error) { await customAlert('لم تُحذف الفاتورة. أعد المحاولة بعد قليل.'); return; }
        if (!data || data.length === 0) {
            await customAlert('❌ لم تُحذف الفاتورة (لا صلاحية على هذا الصف). حدّث الصفحة وحاول مجدداً.');
            return;
        }
        load();
    };

    // ─── الطباعة (المولّد المشترك utils/invoice — نفسه في صفحة التاجر) ───────
    // 🔴 v17.31 — داخل التطبيق لا في نافذةٍ جديدة (`printOverlay.ts`): في تطبيق
    //    آيفون لا تُفتح نافذةٌ أبداً (`createWebViewWith` في Capacitor يُعيد `nil`).
    //    والطبقةُ تُفتح قبل أيّ انتظار، والتجهيزُ مسقوف (`prepared`) فلا يعلق.
    const openDoc = (title: string, jobName: string) =>
        openPrintOverlay({ rtl: true, title, jobName, paper: 'page' });
    // v13.35 — توليد QR قابل للمسح قبل الطباعة (شرط الهيئة للفاتورة المبسطة)
    const openInvoice = async (p: PaymentRow) => {
        const ov = openDoc('فاتورة الاشتراك', `TAKI-${invoiceDisplayNo(p)}`);
        if (!ov) return;
        // v13.37 — فاتورة قياسية (B2B): بيانات العميل الضريبية كاملة
        const [qr, cust] = await prepared(
            Promise.all([invoiceQrForPayment(p, settings), fetchInvoiceCustomer(p.merchant_id)]),
            ['', null],
        );
        ov.paint(invoiceDocument(`فاتورة ${p.id}`, buildInvoiceHtml(p, settings, names[p.merchant_id] || p.merchant_id, false, { qrDataUrl: qr, customer: cust })));
    };

    // زر واحد: كل فواتير العملاء في الفترة المختارة (فاتورة لكل صفحة).
    const printAllInvoices = async () => {
        const inQ = paid.filter(p => { const t = new Date(p.paid_at || p.created_at).getTime(); return t >= quarter.start && t < quarter.end; });
        if (!inQ.length) { customAlert(`لا توجد فواتير مدفوعة في ${quarter.label}.`); return; }
        const ov = openDoc(`فواتير ${quarter.label}`, `TAKI-invoices-${quarter.label}`);
        if (!ov) return;
        const [qrs, custs] = await prepared(
            Promise.all([
                Promise.all(inQ.map(p => invoiceQrForPayment(p, settings))),
                // v13.37 — بيانات كل عميل مرة واحدة (طباعة جماعية = فواتير قياسية)
                Promise.all(inQ.map(p => fetchInvoiceCustomer(p.merchant_id))),
            ]),
            [[] as string[], [] as (InvoiceCustomer | null)[]],
        );
        const html = inQ.map((p, i) => buildInvoiceHtml(p, settings, names[p.merchant_id] || p.merchant_id, i < inQ.length - 1, { qrDataUrl: qrs[i], customer: custs[i] })).join('\n');
        ov.paint(invoiceDocument(`فواتير ${quarter.label}`, `<div class="sub" style="text-align:center;font-weight:800">📚 كل فواتير العملاء — ${esc(quarter.label)} (${arCount(inQ.length, INVOICES)})</div>` + html));
    };

    // زر واحد: تقرير الإقرار الضريبي بصيغة بنود نموذج الهيئة.
    const printVatReturn = () => {
        const r = vatReturn;
        const refundable = r.netDue < 0;
        const html = `<div class="inv">
 <h1>⚖️ تقرير الإقرار الضريبي — ${esc(quarter.label)}</h1>
 <div class="sub">${esc(settings.entity_name)}${settings.cr_number ? ' — سجل/وثيقة: ' + esc(settings.cr_number) : ''}${settings.vat_number ? ' — الرقم الضريبي: ' + esc(settings.vat_number) : ' — (غير مسجّل ضريبياً بعد)'}</div>
 <table>
  <tr><th>البند (مطابق لنموذج إقرار الهيئة)</th><th>المبلغ (ر.س)</th><th>الضريبة (ر.س)</th></tr>
  <tr><td>١. المبيعات الخاضعة للنسبة الأساسية ١٥٪ (${arCount(r.salesCount, INVOICES)})</td><td>${r.salesNet.toFixed(2)}</td><td>${r.salesVat.toFixed(2)}</td></tr>
  <tr><td>٢. المبيعات الصفرية / المعفاة</td><td>0.00</td><td>—</td></tr>
  <tr><td>٣. إجمالي المبيعات</td><td>${r.salesNet.toFixed(2)}</td><td>${r.salesVat.toFixed(2)}</td></tr>
  <tr><td>٤. المشتريات الخاضعة للنسبة الأساسية ١٥٪ (${arCount(r.purchCount, INVOICES)})</td><td>${r.purchNet.toFixed(2)}</td><td>${r.purchVat.toFixed(2)}</td></tr>
  <tr><td>٥. إجمالي ضريبة المخرجات (على مبيعاتك)</td><td>—</td><td>${r.salesVat.toFixed(2)}</td></tr>
  <tr><td>٦. إجمالي ضريبة المدخلات القابلة للخصم (على مشترياتك)</td><td>—</td><td>${r.purchVat.toFixed(2)}</td></tr>
  <tr class="${refundable ? 'ref' : 'tot'}"><td>٧. ${refundable ? '💚 رصيد قابل للاسترداد / الترحيل' : 'صافي الضريبة المستحقة للهيئة'}</td><td>—</td><td>${Math.abs(r.netDue).toFixed(2)}</td></tr>
 </table>
 <div class="meta">
  ${refundable
        ? 'ضريبة مشترياتك أعلى من ضريبة مبيعاتك هذا الربع — عند تقديم الإقرار في بوابة الهيئة يمكنك طلب <b>استرداد</b> المبلغ أو <b>ترحيله</b> للربع التالي.'
        : 'هذا المبلغ يُسدَّد للهيئة عبر فاتورة سداد تصدر تلقائياً بعد تقديم الإقرار في بوابة فاتورة.'}
  <br>${settings.vat_enabled ? '' : '⚠️ الضريبة غير مفعّلة بعد (قبل التسجيل) — هذا التقرير تجريبي وستمتلئ أرقامه تلقائياً بعد التسجيل والتفعيل.'}
 </div>
 <div class="foot">أُنشئ آلياً من منصة تاكي — انسخ الأرقام إلى نموذج الإقرار في بوابة الهيئة (دقائق)، أو سلّمه لمحاسبك.</div>
</div>`;
        const ov = openDoc(`إقرار ${quarter.label}`, `TAKI-vat-return-${quarter.label}`);
        ov?.paint(invoiceDocument(`إقرار ${quarter.label}`, html));
    };

    // ─── CSV ─────────────────────────────────────────────────────────────────
    const csvMonthly: CsvColumn<MonthRow>[] = [
        { header: 'الشهر', accessor: r => r.label },
        { header: 'عدد المدفوعات', accessor: r => r.count },
        { header: 'الإيراد الإجمالي (ر.س)', accessor: r => r.gross.toFixed(2) },
        { header: `الضريبة ${settings.vat_rate}% (ر.س)`, accessor: r => r.vat.toFixed(2) },
        { header: 'الصافي (ر.س)', accessor: r => r.net.toFixed(2) },
    ];
    const csvExpenses: CsvColumn<ExpenseRow>[] = [
        { header: 'التاريخ', accessor: r => r.invoice_date },
        { header: 'المورد', accessor: r => r.supplier_name },
        { header: 'الرقم الضريبي للمورد', accessor: r => r.supplier_vat_number || '' },
        { header: 'رقم الفاتورة', accessor: r => r.invoice_ref || '' },
        { header: 'التصنيف', accessor: r => catLabel(r.category) },
        { header: 'الإجمالي (ر.س)', accessor: r => Number(r.amount_gross).toFixed(2) },
        { header: 'الضريبة (ر.س)', accessor: r => Number(r.vat_amount).toFixed(2) },
    ];

    // ─── واجهة ───────────────────────────────────────────────────────────────
    const card = 'bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--border-color)] shadow-sm';
    const inputCls = 'w-full px-3 py-2 bg-[var(--body-bg)] border border-[var(--border-color)] rounded-xl text-sm font-bold text-[var(--text-primary)] outline-none focus:border-teal-500';
    const lbl = 'text-[10px] font-bold text-[var(--text-secondary)] block mb-1';

    if (failed && !loading) return <AdmError message="تعذّر تحميل إعدادات الضريبة والفواتير." onRetry={load} />;
    if (loading) {
        return <div className="space-y-3 animate-pulse">{[0, 1, 2].map(i => <div key={i} className="h-36 bg-[var(--gray-100)] rounded-2xl" />)}</div>;
    }

    return (
        <div className="space-y-4" dir="rtl">
            {/* 🪤 v14.89 — حُذف العنوان المحلّي: قشرة اللوحة تطبع اسم الشاشة
                ووصفها من `src/data/adminNav.ts`، فكان يظهر مرّتين. */}
            <section className={card}>
                {!canMoney && <p className="text-xs leading-relaxed" style={{ color: 'var(--adm-fg-2)' }}>
                    الإقرار الضريبي والجدول الشهري وفواتير العملاء تحتاج صلاحية «{permLabel('action_view_finance')}».
                </p>}
                {canMoney && <p className="text-xs leading-relaxed" style={{ color: 'var(--adm-fg-2)' }}>
                    مبيعاتك تُحتسب تلقائياً من الاشتراكات، وأنت تضيف <b>فواتير مشترياتك</b> فقط — والنظام يجهّز
                    <b> الإقرار الضريبي بزر واحد</b> (ويحسب <b>الاسترداد</b> إذا كانت ضريبة مشترياتك أعلى)، ويطبع
                    <b> كل فواتير العملاء دفعة واحدة</b>. الربط الآلي API مع بوابة «فاتورة» يتطلب تسجيلاً ضريبياً سارياً —
                    كل بياناتك هنا مخزّنة بالصيغة الصحيحة بحيث يكون الربط لاحقاً تشغيلاً لا إعادة بناء.
                </p>}
            </section>

            {/* متى أسجل؟ */}
            <AdmSection title="متى أسجّل في هيئة الزكاة والضريبة؟" icon="📏" desc="مرجعٌ يُقرأ مرّةً: حدّ التسجيل الإلزامي والاختياري وما يترتّب عليه." collapsible defaultOpen={false}>
                <section className={card}>
                <h3 className="font-extrabold text-sm text-[var(--text-primary)] mb-2">📏 متى أسجل في هيئة الزكاة والضريبة والجمارك؟</h3>
                <div className="text-xs text-[var(--text-secondary)] leading-loose">
                    <b>الزكاة:</b> بمجرد إصدار السجل التجاري تُسجَّل منشأتك وتقدّم إقراراً زكوياً سنوياً (خلال ١٢٠ يوماً من نهاية السنة المالية).<br />
                    <b>ضريبة القيمة المضافة (١٥٪):</b> التسجيل <b>إلزامي</b> عند تجاوز {fmt(VAT_MANDATORY)} ر.س خلال ١٢ شهراً، و<b>اختياري</b> من {fmt(VAT_VOLUNTARY)} ر.س
                    (التسجيل الاختياري مفيد إذا كانت مشترياتك كبيرة — يتيح لك استرداد ضريبتها).
                </div>
                {canMoney && <div className="mt-3">
                    <div className="flex justify-between text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                        <span>إيراد آخر ١٢ شهراً: {fmt(rev12m)} ر.س</span>
                        <span>حد الإلزام: {fmt(VAT_MANDATORY)} ر.س</span>
                    </div>
                    <div className="h-3 rounded-full bg-[var(--gray-100)] overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${meter}%`, background: meterState === 'over' ? '#ef4444' : meterState === 'mid' ? '#f59e0b' : '#10b981', transition: 'width .4s' }} />
                    </div>
                    <div className="text-[11px] font-bold mt-2" style={{ color: meterState === 'over' ? '#ef4444' : meterState === 'mid' ? '#b45309' : '#059669' }}>
                        {meterState === 'over' && '🔴 تجاوزت حد التسجيل الإلزامي — سجِّل في الهيئة خلال ٣٠ يوماً وفعِّل الضريبة هنا فوراً.'}
                        {meterState === 'mid' && '🟠 تجاوزت حد التسجيل الاختياري — يمكنك التسجيل الآن لاسترداد ضريبة مشترياتك، والإلزام عند ٣٧٥ ألف.'}
                        {meterState === 'under' && '🟢 أنت تحت حدود التسجيل — لا يلزمك تسجيل حالياً، والعدّاد يتابع تلقائياً.'}
                    </div>
                </div>}
            </section>
            </AdmSection>

            {/* ⚖️ الإقرار بزر واحد */}
            {canMoney && <section className={card} style={{ borderTop: '3px solid #6366f1' }}>
                <h3 className="font-extrabold text-sm text-[var(--text-primary)] mb-2">⚖️ الإقرار الضريبي والاسترداد — بزر واحد</h3>
                <div className="flex flex-wrap gap-2 mb-3">
                    {quarters.map(q => (
                        <button key={q.key} onClick={() => setQKey(q.key)}
                            className={`px-3 py-2 rounded-xl text-[11px] font-extrabold ${qKey === q.key ? 'bg-indigo-600 text-white' : 'bg-[var(--gray-100)] text-[var(--text-secondary)]'}`}>
                            {q.label}
                        </button>
                    ))}
                </div>
                <div className="grid grid-cols-3 gap-2 mb-3 text-center">
                    <div className="rounded-xl border border-[var(--border-color)] p-3">
                        <div className="text-[10px] font-bold text-[var(--text-secondary)]">ضريبة مبيعاتك (مخرجات)</div>
                        <div className="text-sm font-black text-[var(--text-primary)]">{fmt(vatReturn.salesVat)} ر.س</div>
                    </div>
                    <div className="rounded-xl border border-[var(--border-color)] p-3">
                        <div className="text-[10px] font-bold text-[var(--text-secondary)]">ضريبة مشترياتك (مدخلات)</div>
                        <div className="text-sm font-black text-[var(--text-primary)]">{fmt(vatReturn.purchVat)} ر.س</div>
                    </div>
                    <div className="rounded-xl p-3" style={{ background: vatReturn.netDue < 0 ? '#ecfdf5' : 'var(--gray-100)', border: '1px solid var(--border-color)' }}>
                        <div className="text-[10px] font-bold" style={{ color: vatReturn.netDue < 0 ? '#047857' : 'var(--text-secondary)' }}>
                            {vatReturn.netDue < 0 ? '💚 رصيد استرداد' : 'صافي مستحق للهيئة'}
                        </div>
                        <div className="text-sm font-black" style={{ color: vatReturn.netDue < 0 ? '#047857' : 'var(--text-primary)' }}>{fmt(Math.abs(vatReturn.netDue))} ر.س</div>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button onClick={printVatReturn}
                        className="flex-1 min-w-[180px] py-3 rounded-xl text-sm font-extrabold text-white active:scale-95"
                        style={{ background: 'linear-gradient(135deg,#6366f1,#4338ca)' }}>
                        📄 توليد تقرير الإقرار كاملاً (طباعة / PDF)
                    </button>
                    <button onClick={printAllInvoices}
                        className="flex-1 min-w-[180px] py-3 rounded-xl text-sm font-extrabold text-white active:scale-95"
                        style={{ background: 'linear-gradient(135deg,#0d9488,#0f766e)' }}>
                        📚 كل فواتير العملاء للفترة (فاتورة لكل صفحة)
                    </button>
                </div>
                <p className="text-[10px] text-[var(--text-secondary)] font-bold mt-2 leading-relaxed">
                    💡 «الاسترداد» يعني: إذا كانت ضريبة مشترياتك أعلى من ضريبة مبيعاتك في الربع، الفرق يرجع لك من الهيئة (أو يُرحَّل للربع التالي) — لذلك سجِّل كل فاتورة مشتريات أدناه ولا تضيّع ريالاً.
                </p>
            </section>}

            {/* 🛒 فواتير المشتريات (المدخلات) */}
            <AdmSection title="فواتير مشترياتك (ضريبة المدخلات)" icon="🛒" desc="تُدخلها أنت لتُخصم من ضريبة مبيعاتك عند الإقرار. تُراجَع مرّةً كل ربع." collapsible defaultOpen={false}>
                <section className={card} style={{ borderTop: '3px solid #f59e0b' }}>
                <div className="flex items-center justify-between mb-2">
                    <h3 className="font-extrabold text-sm text-[var(--text-primary)]">🛒 فواتير مشترياتك (ضريبة المدخلات — للاسترداد)</h3>
                    <ExportButton rows={expenses} columns={csvExpenses} filenameStem="taki-expenses" label="CSV" tooltip="تنزيل سجل المشتريات كاملاً" />
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed mb-3">
                    أضف هنا أي فاتورة تدفعها للمنصة (استضافة، إعلانات، أجهزة، محاسب…) — النظام يستخرج ضريبتها تلقائياً ويخصمها في الإقرار.
                </p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-2">
                    <label className="block"><span className={lbl}>تاريخ الفاتورة</span>
                        <input type="date" className={inputCls} value={exp.date} onChange={e => setExp({ ...exp, date: e.target.value })} /></label>
                    <label className="block"><span className={lbl}>المورد *</span>
                        <input className={inputCls} value={exp.supplier} onChange={e => setExp({ ...exp, supplier: e.target.value })} placeholder="مثال: شركة الاتصالات" /></label>
                    <label className="block"><span className={lbl}>الرقم الضريبي للمورد</span>
                        <input className={inputCls} value={exp.vatNo} onChange={e => setExp({ ...exp, vatNo: e.target.value })} placeholder="اختياري لكنه مهم للاسترداد" /></label>
                    <label className="block"><span className={lbl}>رقم الفاتورة</span>
                        <input className={inputCls} value={exp.ref} onChange={e => setExp({ ...exp, ref: e.target.value })} placeholder="اختياري" /></label>
                    <label className="block"><span className={lbl}>التصنيف</span>
                        <select className={inputCls} value={exp.cat} onChange={e => setExp({ ...exp, cat: e.target.value })}>
                            {EXPENSE_CATS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                        </select></label>
                    <label className="block"><span className={lbl}>الإجمالي شامل الضريبة (ر.س) *</span>
                        <input type="number" inputMode="decimal" step="0.01" className={inputCls} value={exp.gross}
                            onChange={e => setExp({ ...exp, gross: e.target.value, vat: suggestedVat(e.target.value) })} placeholder="115.00" /></label>
                    <label className="block"><span className={lbl}>الضريبة (تُحسب تلقائياً)</span>
                        <input type="number" inputMode="decimal" step="0.01" className={inputCls} value={exp.vat}
                            onChange={e => setExp({ ...exp, vat: e.target.value })} placeholder="15.00" /></label>
                    <label className="block"><span className={lbl}>الوصف</span>
                        <input className={inputCls} value={exp.desc} onChange={e => setExp({ ...exp, desc: e.target.value })} placeholder="اختياري" /></label>
                </div>
                <button onClick={addExpense} disabled={addingExp}
                    className="w-full py-2.5 rounded-xl text-sm font-extrabold text-white disabled:opacity-40 active:scale-95"
                    style={{ background: 'linear-gradient(135deg,#f59e0b,#b45309)' }}>
                    {addingExp ? 'جاري الإضافة…' : '➕ إضافة فاتورة المشتريات'}
                </button>
                {expenses.length > 0 && (
                    <div className="mt-3 space-y-2">
                        <AdmSearch value={expSearch.q} onChange={expSearch.set}
                            placeholder="ابحث بالمورّد أو الرقم الضريبي أو المرجع…" label="بحث في فواتير المشتريات" />
                        {expSearch.active && expSearch.rows.length === 0 && (
                            <div className="text-center py-6 text-xs font-extrabold text-[var(--text-secondary)]">🔍 لا فاتورة تطابق بحثك</div>
                        )}
                        {expSearch.rows.slice(0, 30).map(e => (
                            <div key={e.id} className="flex items-center gap-2 border border-[var(--border-color)] rounded-xl px-3 py-2">
                                <div className="flex-1 min-w-0">
                                    <div className="text-xs font-extrabold text-[var(--text-primary)] truncate">{e.supplier_name} <span className="font-bold text-[var(--text-secondary)]">— {catLabel(e.category)}</span></div>
                                    <div className="text-[10px] text-[var(--text-secondary)] font-bold">
                                        {e.invoice_date} • الإجمالي {fmt(Number(e.amount_gross))} ر.س • الضريبة <span className="text-amber-600">{fmt(Number(e.vat_amount))} ر.س</span>
                                        {e.invoice_ref ? ` • #${e.invoice_ref}` : ''}
                                    </div>
                                </div>
                                <button onClick={() => removeExpense(e.id)} className="w-8 h-8 rounded-lg bg-red-50 text-red-600 text-sm flex items-center justify-center active:scale-90" aria-label="حذف">🗑</button>
                            </div>
                        ))}
                    </div>
                )}
            </section>
            </AdmSection>

            {/* v13.38 — الأوضاع الضريبية للتجار */}
            <VatStatusPanel />

            {/* v14.17 — ضريبة **طلبات التجار**، مفصولة تماماً عن ضريبة اشتراكات تاكي */}
            <MerchantVatCard />

            {/* الإعدادات */}
            <section className={card}>
                <h3 className="font-extrabold text-sm text-[var(--text-primary)] mb-1">⚙️ ضريبة اشتراكات تاكي وفواتيرها</h3>
                {/* v14.17 — كان مفتاح واحد يقود أمرين متعاكسين: ضريبة اشتراكات
                    تاكي (بين منشأتين، تُضاف فوق السعر) وضريبة طلب المشتري (تجزئة،
                    مضمّنة في السعر). فُصلا. هذا القسم للاشتراكات وحدها. */}
                <p className="text-[11px] font-bold text-[var(--text-secondary)] mb-3 leading-relaxed">
                    هذه الإعدادات تخصّ <b>فواتير اشتراكات التجار في تاكي</b> وحدها: هويّة منشأتك، ورقمك الضريبي،
                    وهل تُضاف الضريبة فوق سعر الباقة. <b>لا تمسّ فواتير طلبات المشترين إطلاقاً</b> — تلك في البطاقة أعلاه.
                </p>
                {!isSuperAdmin && <p className="text-[11px] font-bold text-[var(--text-secondary)] mb-3">التغيير هنا للمدير الأعلى وحده.</p>}
                <fieldset disabled={!isSuperAdmin} style={{ display: 'contents' }}>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <label className="block"><span className={lbl}>اسم المنشأة (يظهر على الفاتورة)</span>
                        <input className={inputCls} value={settings.entity_name} onChange={e => upd({ entity_name: e.target.value })} /></label>
                    <label className="block"><span className={lbl}>السجل التجاري / وثيقة العمل الحر</span>
                        <input className={inputCls} value={settings.cr_number} onChange={e => upd({ cr_number: e.target.value })} placeholder="اختياري" /></label>
                    <label className="block"><span className={lbl}>الرقم الضريبي (بعد التسجيل)</span>
                        <input className={inputCls} value={settings.vat_number} onChange={e => upd({ vat_number: e.target.value })} placeholder="3XXXXXXXXXXXXXX3" /></label>
                    <label className="block md:col-span-3"><span className={lbl}>العنوان الوطني للمنشأة (يظهر على الفاتورة — تشترطه الهيئة)</span>
                        <input className={inputCls} value={settings.entity_address} onChange={e => upd({ entity_address: e.target.value })} placeholder="مثال: RRRD1234، شارع الملك فهد، الرياض 12345" /></label>
                </div>
                <div className="flex flex-wrap gap-2 mt-3">
                    <button onClick={() => upd({ vat_enabled: !settings.vat_enabled })}
                        className={`px-3 py-2 rounded-xl text-xs font-extrabold ${settings.vat_enabled ? 'bg-teal-600 text-white' : 'bg-[var(--gray-100)] text-[var(--text-secondary)]'}`}>
                        {settings.vat_enabled ? '✅ ضريبة الاشتراكات مفعّلة (تاكي مسجَّلة)' : '⭕ ضريبة الاشتراكات غير مفعّلة'}
                    </button>
                    <button onClick={() => upd({ prices_include_vat: !settings.prices_include_vat })}
                        className={`px-3 py-2 rounded-xl text-xs font-extrabold ${settings.prices_include_vat ? 'bg-blue-600 text-white' : 'bg-[var(--gray-100)] text-[var(--text-secondary)]'}`}>
                        {settings.prices_include_vat ? 'أسعار الباقات شاملة الضريبة' : 'الضريبة تُضاف فوق سعر الباقة'}
                    </button>
                    {isSuperAdmin && <button onClick={saveSettings} disabled={saving || !dirty}
                        className="px-5 py-2 rounded-xl text-xs font-extrabold text-white disabled:opacity-40" style={{ background: 'linear-gradient(135deg,#0d9488,#0f766e)' }}>
                        {saving ? 'جاري الحفظ…' : dirty ? '💾 حفظ الإعدادات' : '✓ محفوظة'}
                    </button>}
                </div>
                </fieldset>
                {settings.vat_enabled && !settings.vat_number && (
                    <div className="text-[11px] font-bold text-amber-600 mt-2">⚠️ الضريبة مفعّلة بلا رقم ضريبي، فلا تُحصَّل على الاشتراكات ولا تُكتب في فواتيرها. {isSuperAdmin && 'أدخل الرقم لتبدأ.'}</div>
                )}
                {/* v13.30 — فحص صيغة الرقم الضريبي حسب معيار الهيئة: ١٥ رقماً يبدأ
                    وينتهي بـ«3». رقم بصيغة خاطئة = فواتير مرفوضة عند التدقيق. */}
                {!!settings.vat_number && !/^3\d{13}3$/.test(settings.vat_number.trim()) && (
                    <div className="text-[11px] font-bold text-red-600 mt-2">⛔ صيغة الرقم الضريبي غير صحيحة — يجب أن يكون ١٥ رقماً يبدأ وينتهي بـ«3» (مثل 300000000000003). وحتى يُصحَّح لا تُحصَّل ضريبة على الاشتراكات.</div>
                )}
            </section>

            {/* الجدول الشهري */}
            {canMoney && <section className={card}>
                <div className="flex items-center justify-between mb-3">
                    <h3 className="font-extrabold text-sm text-[var(--text-primary)]">📅 الجدول الشهري (آخر ١٢ شهراً)</h3>
                    <ExportButton rows={monthly} columns={csvMonthly} filenameStem="taki-tax-monthly" label="تصدير CSV" tooltip="تنزيل الجدول الشهري كملف CSV جاهز للمحاسب" />
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead><tr className="text-[var(--text-secondary)]">
                            <th className="text-right py-2 px-2 font-extrabold">الشهر</th>
                            <th className="text-right py-2 px-2 font-extrabold">مدفوعات</th>
                            <th className="text-right py-2 px-2 font-extrabold">الإيراد</th>
                            <th className="text-right py-2 px-2 font-extrabold">الضريبة {settings.vat_enabled ? `${settings.vat_rate}٪` : '(غير مفعّلة)'}</th>
                            <th className="text-right py-2 px-2 font-extrabold">الصافي</th>
                        </tr></thead>
                        <tbody>
                            {monthly.map(r => (
                                <tr key={r.key} className="border-t border-[var(--border-color)] text-[var(--text-primary)] font-bold">
                                    <td className="py-2 px-2">{r.label}</td>
                                    <td className="py-2 px-2">{r.count}</td>
                                    <td className="py-2 px-2">{fmt(r.gross)} ر.س</td>
                                    <td className="py-2 px-2">{fmt(r.vat)} ر.س</td>
                                    <td className="py-2 px-2">{fmt(r.net)} ر.س</td>
                                </tr>
                            ))}
                            <tr className="border-t-2 border-[var(--border-color)] font-extrabold text-[var(--text-primary)] bg-[var(--gray-100)]">
                                <td className="py-2 px-2">الإجمالي</td>
                                <td className="py-2 px-2">{totals.count}</td>
                                <td className="py-2 px-2">{fmt(totals.gross)} ر.س</td>
                                <td className="py-2 px-2">{fmt(totals.vat)} ر.س</td>
                                <td className="py-2 px-2">{fmt(totals.net)} ر.س</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                {totals.count === 0 && (
                    <div className="text-[11px] text-[var(--text-secondary)] font-bold mt-2">لا توجد مدفوعات مسجلة بعد — الجدول يمتلئ تلقائياً فور تفعيل بوابة الدفع الحقيقية.</div>
                )}
            </section>}

            {/* الزكاة */}
            <AdmSection title="حاسبة الوعاء الزكوي" icon="🕌" desc={isSuperAdmin ? 'رأس المال والأرباح ناقص الأصول الثابتة — تُحفظ في الإعدادات.' : 'رأس المال والأرباح ناقص الأصول الثابتة. ما تكتبه هنا للحساب ولا يُحفظ.'} collapsible defaultOpen={false}>
                <section className={card} style={{ borderTop: '3px solid #f59e0b' }}>
                <h3 className="font-extrabold text-sm text-[var(--text-primary)] mb-2">🕌 الزكاة — حاسبة الوعاء الزكوي</h3>
                <div className="grid grid-cols-3 gap-2 mb-2">
                    <label className="block"><span className={lbl}>رأس المال (ر.س)</span>
                        <input type="number" inputMode="decimal" className={inputCls} value={settings.zakat_capital || ''} onChange={e => upd({ zakat_capital: parseFloat(e.target.value) || 0 })} placeholder="0" /></label>
                    <label className="block"><span className={lbl}>صافي الربح السنوي (ر.س)</span>
                        <input type="number" inputMode="decimal" className={inputCls} value={settings.zakat_profit || ''} onChange={e => upd({ zakat_profit: parseFloat(e.target.value) || 0 })} placeholder="0" /></label>
                    <label className="block"><span className={lbl}>الأصول الثابتة (تُخصم)</span>
                        <input type="number" inputMode="decimal" className={inputCls} value={settings.zakat_fixed_assets || ''} onChange={e => upd({ zakat_fixed_assets: parseFloat(e.target.value) || 0 })} placeholder="0" /></label>
                </div>
                <div className="flex items-baseline gap-3 flex-wrap">
                    <div><span className="text-[10px] font-bold text-[var(--text-secondary)]">الوعاء الزكوي: </span><b className="text-[var(--text-primary)]">{fmt(zakatBase)} ر.س</b></div>
                    <div className="text-2xl font-black" style={{ color: '#b45309' }}>الزكاة: {fmt(zakatDue)} ر.س</div>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed mt-1">
                    الوعاء = رأس المال + صافي الربح − الأصول الثابتة، والزكاة {settings.zakat_rate}٪ (سنة هجرية).
                    {canMoney && <>{' '}وللمقارنة السريعة: {settings.zakat_rate}٪ من صافي إيرادات آخر ١٢ شهراً = <b>{fmt(zakatQuick)} ر.س</b>.</>}
                    {' '}الوعاء النظامي الدقيق يعتمده محاسبك من قائمة المركز المالي في الإقرار السنوي.
                </p>
            </section>
            </AdmSection>

            {/* الفواتير */}
            {canMoney && <AdmSection title="فواتير العملاء" icon="📄" desc="أحدث ٥٠ دفعة اشتراكٍ دفعها التجّار لتاكي — للطباعة أو الأرشيف." collapsible defaultOpen={false}>
                <section className={card}>
                <h3 className="font-extrabold text-sm text-[var(--text-primary)] mb-3">📄 فواتير العملاء (أحدث ٥٠ دفعة)</h3>
                {payments.length === 0 ? (
                    <div className="text-[11px] text-[var(--text-secondary)] font-bold">لا توجد مدفوعات بعد — كل دفعة اشتراك ستظهر هنا بفاتورة جاهزة، وزر «كل الفواتير» أعلاه يطبعها دفعة واحدة.</div>
                ) : (
                    <div className="space-y-2">
                        <AdmSearch value={paySearch.q} onChange={paySearch.set}
                            placeholder="ابحث باسم التاجر أو رقم الفاتورة أو الباقة…" label="بحث في فواتير العملاء" />
                        {paySearch.active && paySearch.rows.length === 0 && (
                            <div className="text-center py-6 text-xs font-extrabold text-[var(--text-secondary)]">🔍 لا فاتورة تطابق بحثك</div>
                        )}
                        {paySearch.rows.slice(0, 50).map(p => (
                            <div key={p.id} className="flex items-center gap-2 border border-[var(--border-color)] rounded-xl px-3 py-2">
                                <div className="flex-1 min-w-0">
                                    <div className="text-xs font-extrabold text-[var(--text-primary)] truncate">{names[p.merchant_id] || p.merchant_id}</div>
                                    <div className="text-[10px] text-[var(--text-secondary)] font-bold">
                                        {new Date(p.paid_at || p.created_at).toLocaleDateString('ar-SA-u-ca-gregory')} • {fmt(invoiceAmounts(p, settings).total)} ر.س •
                                        <span className={isPaid(p) ? 'text-emerald-600' : 'text-amber-600'}> {isPaid(p) ? 'مدفوعة' : (p.status || 'معلّقة')}</span>
                                    </div>
                                </div>
                                <button onClick={() => openInvoice(p)}
                                    className="px-3 py-1.5 rounded-lg text-[11px] font-extrabold bg-teal-50 text-teal-700 border border-teal-200 active:scale-95">
                                    🖨 فاتورة
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </section>
            </AdmSection>}
        </div>
    );
};

export default AdminTax;
