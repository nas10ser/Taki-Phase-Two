/**
 * AdminInvoices v12.81 — «🧾 فواتير الموقع» (مركز سجل الدفع المباشر).
 *
 * مبدأ ناصر المعتمد: «الموقع يحفظ الفواتير دون إصدار» — التخزين سجل خفيف
 * دائماً (platform_payment_log — صف واحد لكل عملية من الـwebhook)، والتوليد
 * (PDF/CSV) عند الطلب فقط. مصمم لملايين العمليات:
 *  - keyset pagination (50 صفاً بالطلب — لا OFFSET عميق مهما كبر السجل)
 *  - بطاقات مجاميع عبر RPC تجميعية تعمل على الفهارس دون جلب صفوف
 *  - PDF الفاتورة يتولد في المتصفح لحظة الضغط (بترويسة التاجر — هو مصدر
 *    الفاتورة نظاماً وتاكي «سجل وسيط» فقط)
 *  - تصدير CSV بدفعات 10K صف وبحد نطاق شهر واحد لكل تصدير
 *  - إدارة بوابات التجار (إيقاف/تفعيل إداري) + مفتاح الإيقاف الشامل
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../services/supabaseClient';
import { useApp } from '../../context/AppContext';
import { AdmStat, AdmPill, AdmError, admNum, admMoney } from '../../components/admin/ui';
import { admCount, OPERATIONS, LINKED_GATEWAYS } from '../../components/admin/ui';
import RefundWindowCard from '../../components/admin/RefundWindowCard';
import { invoiceDocument, esc } from '../../utils/invoice';
import { openPrintOverlay } from '../../utils/printOverlay';
import { downloadCsv } from '../../utils/csvExport';

interface LogRow {
    id: number;
    booking_barcode: string;
    merchant_id: string;
    merchant_name: string | null;
    buyer_id: string | null;
    buyer_name: string | null;
    amount: number;
    vat_amount: number;
    provider: string;
    payment_ref: string;
    status: string;
    created_at: string;
}

interface GatewayRow {
    merchant_id: string;
    store_name: string | null;
    provider: string;
    payment_modes: string;
    is_enabled: boolean;
    disabled_by_admin: boolean;
    verified_at: string | null;
    fail_count: number;
    key_last4: string | null;
    agreement_accepted_at: string | null;
    created_at: string;
    /** v14.44 — المفتاح السرّي موجود في الخزنة فعلاً؟ (لا «المؤشِّر غير فارغ») */
    secret_ok?: boolean;
    /** v14.44 — ما يراه المشتري فعلاً بعد كل الحرّاس */
    effective_mode?: string;
}

const PROVIDER_AR: Record<string, string> = {
    sim: '🧪 تجريبي (محاكاة)',
    moyasar: 'ميسر', tap: 'تاب', paytabs: 'بيتابس',
    payfort: 'بيفورت', hyperpay: 'هايبر باي', checkout: 'Checkout.com',
};

/** مفاتيحُ المزوّدين كما هي على الخادم الآن، و`null` = تعذّرت قراءتُها. */
const readSwitches = async (): Promise<Record<string, boolean> | null> => {
    const { data, error } = await supabase.from('platform_settings').select('value').eq('key', 'enabled_pay_providers').maybeSingle();
    if (error) return null;
    const saved = (data?.value || {}) as Record<string, boolean>;
    return Object.fromEntries(Object.keys(PROVIDER_AR).map(k => [k, saved[k] === true]));
};
// 🪤 v15.79 — ومفتاحٌ ثالثٌ لزم: `amount_unknown`. والمفتاحُ هنا يسكن
//    **موضعين لا واحداً**: هذا الجدولُ للعرض، ومُرشِّحُ الحالة أدناه يُبنى من
//    `Object.entries(STATUS_AR)` — فنسيانُه يُخفي الحالةَ من القائمة كلّها.
//    (نفسُ شكلِ «المفتاحُ الجديد في ثلاثة مواضع» الذي كلّف v14.92.)
// 🔴 ومعناها: مزوّدُ الدفع أكّد العمليةَ ولم يُرجع مبلغاً. وكان الكودُ يَضع
//    **إجماليَّ الفاتورة** مكانَ المبلغ الغائب فيختم الطلبَ «مدفوعاً» بلا
//    مال؛ صار المجهولُ فشلاً، وهذا الصفُّ أثرُه في سجلّ المدفوعات.
const STATUS_AR: Record<string, string> = { paid: 'مدفوعة', amount_mismatch: '⚠️ مبلغ غير مطابق', amount_unknown: '⚠️ مبلغ مجهول', refunded: 'مستردة' };

const fmtDate = (iso: string) => {
    const d = new Date(iso);
    // 'ar-SA' وحدها تطبع هجرياً — نجبر الميلادي (قاعدة ثابتة)
    return `${d.toLocaleDateString('ar-SA-u-ca-gregory')} ${d.toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' })}`;
};

const inputStyle: React.CSSProperties = {
    padding: '10px 12px', borderRadius: 12, border: '1.5px solid var(--border-color)',
    background: 'var(--card-bg)', color: 'var(--text-primary)', fontWeight: 700, fontSize: '0.8rem', outline: 'none',
};

const AdminInvoices: React.FC = () => {
    // مفتاحا الدفع المباشر والمزوّدين محميّان في القاعدة: يكتبهما المديرُ الأعلى وحده، وغيرُه يرى الحالة.
    const { customAlert, customConfirm, isSuperAdmin } = useApp();
    const [rows, setRows] = useState<LogRow[]>([]);
    const [stats, setStats] = useState<{ count: number; total: number; vat_total: number } | null>(null);
    const [gateways, setGateways] = useState<GatewayRow[]>([]);
    const [directPayOn, setDirectPayOn] = useState<boolean | null>(null);
    // v12.82 — مفاتيح المزودين الستة (خدمة خدمة بيد ناصر — الافتراضي: الكل موقوف)
    // null = لم تُقرأ: الحفظُ يكتب المفاتيحَ كلَّها، فضغطةٌ على ما لم يُقرأ تُغلق المفتوحَ لكلّ التجّار.
    const [providerSwitches, setProviderSwitches] = useState<Record<string, boolean> | null>(null);
    const [gatewaysFailed, setGatewaysFailed] = useState(false);
    const [logFailed, setLogFailed] = useState(false);
    /** آخرُ سؤال: جوابُ مرشِّحٍ تُرك لا يُكتب فوق ما بعده. */
    const turn = useRef(0);
    /** عددُ ما حُفظ من المفاتيح: قراءةٌ بدأت قبل حفظٍ لا تُعيد ما كان قبله. */
    const saves = useRef(0);
    const [savingProvider, setSavingProvider] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [hasMore, setHasMore] = useState(false);

    // فلاتر — التاريخ من/إلى + تاجر + مزود + حالة
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [merchantFilter, setMerchantFilter] = useState('');
    const [providerFilter, setProviderFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    // v12.84 — بحث برقم الحجز/العملية/مرجع البوابة (prefix مفهرس — لا مسح
    // كامل مهما بلغ السجل). الإدخال منفصل عن المطبَّق كي لا يُستعلم مع كل حرف.
    const [searchInput, setSearchInput] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    // عرض العملية على الشاشة كفاتورة متكاملة (بلا أي تحميل — والـPDF يبقى خياراً)
    const [viewRow, setViewRow] = useState<LogRow | null>(null);


    const filterArgs = useCallback(() => ({
        p_from: fromDate ? new Date(fromDate).toISOString() : null,
        // «إلى» شامل لليوم كاملاً — نضيف يوماً ونستخدم < في الـRPC
        p_to: toDate ? new Date(new Date(toDate).getTime() + 86400000).toISOString() : null,
        p_merchant: merchantFilter || null,
        p_provider: providerFilter || null,
        p_status: statusFilter || null,
    }), [fromDate, toDate, merchantFilter, providerFilter, statusFilter]);

    const loadPage = useCallback(async (beforeId: number | null) => {
        const { data, error } = await supabase.rpc('admin_payment_log', {
            ...filterArgs(),
            p_search: searchTerm.trim() || null,
            p_before_id: beforeId,
            p_limit: 50,
        });
        if (error) throw error;
        return (data || []) as LogRow[];
    }, [filterArgs, searchTerm]);

    const refresh = useCallback(async () => {
        const mine = ++turn.current;
        const before = saves.current;
        setLoading(true);
        try {
            const [page, { data: st }, { data: gws, error: gwsErr }, { data: dp, error: dpErr }, switches] = await Promise.all([
                loadPage(null).catch(() => null),
                supabase.rpc('admin_payment_log_stats', filterArgs()),
                supabase.rpc('admin_list_gateways'),
                supabase.from('platform_settings').select('value').eq('key', 'direct_pay_enabled').maybeSingle(),
                readSwitches(),
            ]);
            if (mine !== turn.current) return;
            setLogFailed(!page);
            setRows(page ?? []);
            setHasMore(page?.length === 50);
            const s = st as any;
            setStats(s ? { count: Number(s.count) || 0, total: Number(s.total) || 0, vat_total: Number(s.vat_total) || 0 } : null);
            setGatewaysFailed(!!gwsErr);
            if (!gwsErr) setGateways((gws || []) as GatewayRow[]);
            if (before !== saves.current) return;
            setDirectPayOn(dpErr ? null : dp?.value === true);
            setProviderSwitches(switches);
        } finally {
            if (mine === turn.current) setLoading(false);
        }
    }, [loadPage, filterArgs]);

    useEffect(() => { refresh(); }, [refresh]);

    const loadMore = async () => {
        if (loadingMore || rows.length === 0) return;
        const mine = turn.current;
        setLoadingMore(true);
        try {
            const page = await loadPage(rows[rows.length - 1].id);
            if (mine !== turn.current) return;
            setRows(prev => [...prev, ...page]);
            setHasMore(page.length === 50);
        } catch (e: any) {
            customAlert(`❌ ${e?.message || 'خطأ'}`);
        } finally {
            setLoadingMore(false);
        }
    };

    // PDF فردي — بترويسة التاجر (مصدر الفاتورة نظاماً)، تاكي سجل وسيط فقط
    // 🔴 v15.79 — كلُّ حقلٍ نصّيّ يمرّ بـ`esc`: `buyer_name` يأتي من
    //    `users.name` **كما كتبه المشتري بنفسه**، وهذه الورقةُ تُكتب
    //    بـ`document.write` في إطارٍ يرث أصلَ التطبيق. (التفصيلُ في رأس `utils/invoice.ts`.)
    const printRow = (r: LogRow) => {
        const html = `<div class="inv">
 <h1>🧾 سند عملية دفع إلكتروني <span class="badge">${esc(STATUS_AR[r.status] || r.status)}</span></h1>
 <div class="sub">البائع (مصدر الفاتورة الضريبية نظاماً): ${esc(r.merchant_name || r.merchant_id)}</div>
 <div class="meta">
  رقم العملية: <b>PPL-${Number(r.id)}</b><br>
  مرجع بوابة الدفع: <b>${esc(r.payment_ref)}</b><br>
  رقم الحجز: <b>${esc(r.booking_barcode)}</b><br>
  التاريخ: <b>${esc(fmtDate(r.created_at))}</b><br>
  العميل: <b>${esc(r.buyer_name || r.buyer_id || '—')}</b><br>
  بوابة الدفع: <b>${esc(PROVIDER_AR[r.provider] || r.provider)}</b>
 </div>
 <table><tr><th>البند</th><th>المبلغ (ر.س)</th></tr>
  <tr class="tot"><td>المبلغ المدفوع لحساب التاجر مباشرة</td><td>${Number(r.amount).toFixed(2)}</td></tr></table>
 <div class="qr">هذا سند مرجعي صادر من منصة تاكي بصفتها «وسيطاً تقنياً للربط والعرض فقط» — المبلغ انتقل من العميل
 إلى حساب التاجر مباشرة عبر بوابة دفع مرخصة، والفاتورة الضريبية (ZATCA) تصدر من التاجر بصفته البائع.</div>
 <div class="foot">سجل صادر إلكترونياً من منصة تاكي</div></div>`;
        // 🔴 v17.31 — داخل التطبيق لا في نافذةٍ جديدة (`printOverlay.ts`): في تطبيق
        //    آيفون لا تُفتح نافذةٌ أبداً، فكان يُقال «تعذّر فتح نافذة السند» في كلّ مرّة.
        const ov = openPrintOverlay({ rtl: true, title: 'سند عملية الدفع', jobName: `TAKI-PPL-${Number(r.id)}`, paper: 'page' });
        ov?.paint(invoiceDocument(`سند دفع PPL-${Number(r.id)}`, html));
    };

    // تصدير CSV — يتطلب نطاق تاريخ بحد شهر، دفعات 10K صف من الخادم
    const exportCsv = async () => {
        if (!fromDate || !toDate) {
            customAlert('📅 حدد «من تاريخ» و«إلى تاريخ» أولاً — التصدير بحد شهر واحد لكل ملف (الطلبات الأكبر تُقسَّم شهراً بشهر)');
            return;
        }
        setExporting(true);
        try {
            const all: LogRow[] = [];
            let before: number | null = null;
            for (let i = 0; i < 200; i++) {
                const { data, error } = await supabase.rpc('admin_payment_log_export', { ...filterArgs(), p_before_id: before });
                if (error) throw error;
                const chunk = (data || []) as LogRow[];
                all.push(...chunk);
                if (chunk.length < 10000) break;
                before = chunk[chunk.length - 1].id;
            }
            const ok = downloadCsv(`taki-payments-${fromDate}--${toDate}`, all, [
                { header: 'رقم العملية', accessor: (r: LogRow) => r.id },
                { header: 'التاريخ', accessor: (r: LogRow) => new Date(r.created_at) },
                { header: 'المتجر', accessor: (r: LogRow) => r.merchant_name || r.merchant_id },
                { header: 'رقم الحجز', accessor: (r: LogRow) => r.booking_barcode },
                { header: 'المبلغ (ر.س)', accessor: (r: LogRow) => Number(r.amount).toFixed(2) },
                { header: 'البوابة', accessor: (r: LogRow) => PROVIDER_AR[r.provider] || r.provider },
                { header: 'مرجع البوابة', accessor: (r: LogRow) => r.payment_ref },
                { header: 'الحالة', accessor: (r: LogRow) => STATUS_AR[r.status] || r.status },
            ]);
            customAlert(ok ? `✅ تم تصدير ${admCount(all.length, OPERATIONS)}` : '❌ تعذّر إنشاء الملف');
        } catch (e: any) {
            const msg = String(e?.message || '');
            customAlert(msg.includes('RANGE_TOO_WIDE')
                ? '📅 النطاق أوسع من شهر — قسّم التصدير شهراً بشهر حفاظاً على سرعة الموقع'
                : `❌ فشل التصدير: ${msg}`);
        } finally {
            setExporting(false);
        }
    };

    const toggleDirectPay = async () => {
        if (directPayOn === null) { refresh(); return; }
        const next = !directPayOn;
        const ok = await customConfirm(next
            ? 'تفعيل «الدفع المباشر لحساب التاجر» على مستوى المنصة؟ سيظهر «ادفع الآن» لعملاء التجار المفعّلين.'
            : '⚠️ إيقاف الدفع الإلكتروني على مستوى المنصة بالكامل؟ كل المنتجات تعود لـ«عند الاستلام» فوراً.');
        if (!ok) return;
        const { error } = await supabase.from('platform_settings').upsert({
            key: 'direct_pay_enabled',
            value: next as any,
            description: 'الدفع المباشر لحساب التاجر (0% عمولة) — إيقافه يخفي «ادفع الآن» في كل المنصة فوراً',
            updated_at: new Date().toISOString(),
        });
        if (error) customAlert(`❌ ${error.message}`);
        else { saves.current++; setDirectPayOn(next); customAlert(next ? '✅ الدفع المباشر مفعّل' : '⏸ الدفع المباشر موقوف'); }
    };

    // v12.82 — فتح/إيقاف مزود بعينه: الموقوف يختفي من بطاقة التاجر، وبوابات
    // التجار المرتبطة به تسقط تلقائياً لعند الاستلام (لا حجب حجز إطلاقاً)
    const toggleProvider = async (pid: string) => {
        if (savingProvider || !providerSwitches) return;
        const wanted = !providerSwitches[pid];
        if (!wanted) {
            const affected = gateways.filter(g => g.provider === pid).length;
            const ok = await customConfirm(
                `إيقاف مزود «${PROVIDER_AR[pid]}»؟ سيختفي من خيارات التجار${affected ? `، و${admCount(affected, LINKED_GATEWAYS)} به ستسقط تلقائياً لـ«عند الاستلام»` : ''}.`);
            if (!ok) return;
        }
        setSavingProvider(pid);
        // الحفظُ يكتب المفاتيحَ كلَّها ⇒ تُقرأ لحظةَ الكتابة، لا من لقطة الشاشة.
        const now = await readSwitches();
        if (!now) { setSavingProvider(null); await customAlert('❌ تعذّرت قراءة المفاتيح المحفوظة، فلم يتغيّر شيء. أعد المحاولة.'); return; }
        const next = { ...now, [pid]: wanted };
        const { error } = await supabase.from('platform_settings').upsert({
            key: 'enabled_pay_providers',
            value: next as any,
            description: 'مزودو الدفع المفتوحون للتجار — ناصر يفعّلهم خدمة خدمة من تبويب «فواتير الموقع»',
            updated_at: new Date().toISOString(),
        });
        setSavingProvider(null);
        if (error) customAlert(`❌ ${error.message}`);
        else {
            saves.current++;
            setProviderSwitches(next);
            customAlert(next[pid] ? `✅ فُتح مزود «${PROVIDER_AR[pid]}» — صار متاحاً في بطاقات التجار` : `⏸ أُوقف مزود «${PROVIDER_AR[pid]}»`);
        }
    };

    const toggleGatewayBlock = async (g: GatewayRow) => {
        const block = !g.disabled_by_admin;
        const ok = await customConfirm(block
            ? `إيقاف بوابة «${g.store_name || g.merchant_id}» إدارياً؟ منتجاته تعود لعند الاستلام تلقائياً وسيصله إشعار.`
            : `إعادة تفعيل بوابة «${g.store_name || g.merchant_id}»؟`);
        if (!ok) return;
        const { error } = await supabase.rpc('admin_set_gateway_blocked', { p_merchant_id: g.merchant_id, p_blocked: block });
        if (error) customAlert(`❌ ${error.message}`);
        else {
            setGateways(prev => prev.map(x => x.merchant_id === g.merchant_id ? { ...x, disabled_by_admin: block } : x));
            customAlert(block ? '⛔️ أوقفت البوابة وأُشعر التاجر' : '✅ أعيد تفعيل البوابة وأُشعر التاجر');
        }
    };

    const statCard = (icon: string, label: string, value: string, grad: string) => (
        <div style={{ background: grad, borderRadius: 20, padding: '18px 20px', color: '#fff' }}>
            <div style={{ fontSize: '1.4rem' }}>{icon}</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 900, marginTop: 6 }}>{value}</div>
            <div style={{ fontSize: '0.75rem', fontWeight: 800, opacity: 0.9, marginTop: 2 }}>{label}</div>
        </div>
    );

    return (
        <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* رأس الصفحة + مفتاح الإيقاف الشامل */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                {/* 🪤 v14.89 — العنوان من قشرة اللوحة. ووُضّح اللبس: كلمة
                    «فواتير» كانت تعني هنا سندات دفع المشترين للتجّار، وفي
                    شاشة الضريبة فواتير اشتراك التجّار في تاكي. */}
                <div style={{ flex: 1, minWidth: 220 }}>
                    <p style={{ margin: 0, fontSize: '0.78rem', fontWeight: 700, color: 'var(--adm-fg-2)', lineHeight: 1.8 }}>
                        سجلٌّ مرجعيّ لكل عملية دفعٍ إلكتروني <strong>من المشتري إلى التاجر مباشرةً</strong> —
                        لا يمرّ بحساب تاكي ولا عمولة عليه. (أمّا ما يدفعه التجّار لتاكي فهو في شاشة «الزكاة والضريبة».)
                    </p>
                </div>
                {!isSuperAdmin && directPayOn !== null && (
                    <AdmPill tone={directPayOn ? 'ok' : 'neutral'}>{directPayOn ? 'الدفع المباشر: مفعّل' : 'الدفع المباشر: موقوف'}</AdmPill>
                )}
                {isSuperAdmin && <button onClick={toggleDirectPay}
                    style={{
                        padding: '12px 18px', borderRadius: 14, border: 'none', cursor: 'pointer', fontWeight: 900, fontSize: '0.85rem',
                        background: directPayOn ? 'linear-gradient(135deg, #059669, #0d9488)' : 'var(--gray-200)',
                        color: directPayOn ? '#fff' : 'var(--text-secondary)',
                    }}>
                    {directPayOn === null ? (loading ? '…' : '⚠️ تعذّرت قراءة حالة الدفع المباشر — اضغط للإعادة') : directPayOn ? '🟢 الدفع المباشر: مفعّل — اضغط للإيقاف' : '⚪️ الدفع المباشر: موقوف — اضغط للتفعيل'}
                </button>}
            </div>

            {/* 🪤 v14.97 — موضعُ الضبط حيث يُنفَّذ الوعد (درس v14.92): نافذةُ
                الاسترداد المضمون وزرُّ التاجر يُضبطان في شاشة المدفوعات نفسها،
                لا في درجٍ عامّ يُنسى. */}
            <RefundWindowCard />

            {/* بطاقات المجاميع — تجميع على الفهارس دون جلب صفوف */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
                {/* 🪤 v14.89 — «إجمالي المبالغ» كان يُقرأ كأنه دخل تاكي، وهو
                    مالٌ انتقل من المشترين إلى التجّار. والبطاقة الثالثة كانت
                    حرفياً طول القائمة المعروضة كاملةً أسفل الصفحة بنفس
                    العنوان — حُذفت، والعدد صار شارةً على عنوان ذلك القسم. */}
                <AdmStat icon="🧮" label="عدد العمليات" value={stats ? admNum(stats.count) : '—'} scope="حسب المرشِّح المختار" />
                <AdmStat
                    icon="💰"
                    label="مالٌ انتقل للتجّار"
                    value={stats ? admMoney(stats.total) : '—'}
                    scope="من المشترين إلى التجّار — لا دخلَ لتاكي فيه"
                    title="مجموع ما دفعه المشترون للتجّار عبر بوّابات التجّار أنفسهم. لا يمرّ بحساب تاكي، ولا عمولة عليه، وليس إيراد المنصّة."
                />
            </div>

            {/* v12.84 — البحث الفوري · v16.29: أُضيف **رقمُ الفاتورة** والجوّالُ
                والاسم. 🔴 قِيس قبلها: من يشتكي بـ«فاتورتي TK-000054» لم يكن
                لناصرَ سبيلٌ لإيجادها في اللوحة إطلاقاً. */}
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: 20, padding: 16, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: '1.2rem' }}>🔎</span>
                <input
                    value={searchInput}
                    onChange={e => setSearchInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') setSearchTerm(searchInput); }}
                    placeholder="ابحث برقم الفاتورة أو الطلب أو الجوّال أو الاسم أو مرجع البوابة — وتظهر لك كفاتورة متكاملة"
                    style={{ ...inputStyle, flex: 1, minWidth: 220 }}
                />
                <button onClick={() => setSearchTerm(searchInput)}
                    style={{ padding: '10px 18px', borderRadius: 12, border: 'none', background: 'var(--primary)', color: '#fff', fontWeight: 900, fontSize: '0.8rem', cursor: 'pointer' }}>
                    بحث
                </button>
                {searchTerm && (
                    <button onClick={() => { setSearchInput(''); setSearchTerm(''); }}
                        style={{ padding: '10px 14px', borderRadius: 12, border: '1.5px solid var(--border-color)', background: 'transparent', color: 'var(--text-secondary)', fontWeight: 900, fontSize: '0.8rem', cursor: 'pointer' }}>
                        ✕ مسح
                    </button>
                )}
            </div>

            {/* الفلاتر */}
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: 20, padding: 16, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div><label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-secondary)', marginBottom: 4 }}>من تاريخ</label>
                    <input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} style={inputStyle} /></div>
                <div><label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-secondary)', marginBottom: 4 }}>إلى تاريخ</label>
                    <input type="date" value={toDate} onChange={e => setToDate(e.target.value)} style={inputStyle} /></div>
                <div><label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-secondary)', marginBottom: 4 }}>التاجر</label>
                    <select value={merchantFilter} onChange={e => setMerchantFilter(e.target.value)} style={{ ...inputStyle, minWidth: 140 }}>
                        <option value="">الكل</option>
                        {gateways.map(g => <option key={g.merchant_id} value={g.merchant_id}>{g.store_name || g.merchant_id}</option>)}
                    </select></div>
                <div><label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-secondary)', marginBottom: 4 }}>البوابة</label>
                    <select value={providerFilter} onChange={e => setProviderFilter(e.target.value)} style={{ ...inputStyle, minWidth: 120 }}>
                        <option value="">الكل</option>
                        {Object.entries(PROVIDER_AR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select></div>
                <div><label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-secondary)', marginBottom: 4 }}>الحالة</label>
                    <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ ...inputStyle, minWidth: 120 }}>
                        <option value="">الكل</option>
                        {Object.entries(STATUS_AR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select></div>
                <button onClick={exportCsv} disabled={exporting}
                    style={{ padding: '10px 16px', borderRadius: 12, border: 'none', background: 'var(--primary)', color: '#fff', fontWeight: 900, fontSize: '0.8rem', cursor: 'pointer', opacity: exporting ? 0.6 : 1 }}>
                    {exporting ? '⏳ جاري التصدير…' : '📥 تصدير CSV (بحد شهر)'}
                </button>
            </div>

            {/* الجدول — keyset pagination */}
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: 20, overflow: 'hidden' }}>
                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                        <thead>
                            <tr style={{ background: 'var(--body-bg)' }}>
                                {['#', 'التاريخ', 'المتجر', 'العميل', 'الحجز', 'المبلغ', 'البوابة', 'الحالة', 'عرض', 'PDF'].map(h => (
                                    <th key={h} style={{ padding: '12px 10px', textAlign: 'right', fontWeight: 900, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{h}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <tr><td colSpan={10} style={{ padding: 24, textAlign: 'center', fontWeight: 800, color: 'var(--text-secondary)' }}>⏳ جاري التحميل…</td></tr>
                            ) : logFailed ? (
                                <tr><td colSpan={10} style={{ padding: 16 }}><AdmError message="تعذّر تحميل السجل." onRetry={refresh} /></td></tr>
                            ) : rows.length === 0 ? (
                                <tr><td colSpan={10} style={{ padding: 32, textAlign: 'center', fontWeight: 800, color: 'var(--text-secondary)' }}>
                                    {searchTerm ? 'لا نتائج لهذا البحث — جرّب رقم الفاتورة أو الطلب أو جوّال المشتري.' : 'لا توجد عمليات دفع بعد — بمجرد ربط أول تاجر بوابته ودفع أول عميل، تظهر العمليات هنا تلقائياً.'}
                                </td></tr>
                            ) : rows.map(r => (
                                <tr key={r.id} style={{ borderTop: '1px solid var(--border-color)' }}>
                                    <td style={{ padding: '10px', fontWeight: 800, color: 'var(--text-secondary)' }}>{r.id}</td>
                                    <td style={{ padding: '10px', whiteSpace: 'nowrap', color: 'var(--text-primary)', fontWeight: 700 }}>{fmtDate(r.created_at)}</td>
                                    <td style={{ padding: '10px', fontWeight: 800, color: 'var(--text-primary)' }}>{r.merchant_name || r.merchant_id}</td>
                                    <td style={{ padding: '10px', fontWeight: 700, color: 'var(--text-secondary)' }}>{r.buyer_name || '—'}</td>
                                    <td style={{ padding: '10px', fontFamily: 'monospace', fontWeight: 800, color: 'var(--text-primary)' }}>{r.booking_barcode}</td>
                                    <td style={{ padding: '10px', fontWeight: 900, color: 'var(--primary)', whiteSpace: 'nowrap' }}>{Number(r.amount).toFixed(2)} ر.س</td>
                                    <td style={{ padding: '10px', fontWeight: 800, color: 'var(--text-primary)' }}>{PROVIDER_AR[r.provider] || r.provider}</td>
                                    <td style={{ padding: '10px' }}>
                                        <span style={{
                                            padding: '4px 10px', borderRadius: 999, fontSize: '0.75rem', fontWeight: 900,
                                            background: r.status === 'paid' ? 'rgba(16,185,129,0.15)' : 'rgba(245,158,11,0.15)',
                                            color: r.status === 'paid' ? '#059669' : '#b45309',
                                        }}>{STATUS_AR[r.status] || r.status}</span>
                                    </td>
                                    <td style={{ padding: '10px' }}>
                                        <button onClick={() => setViewRow(r)} title="عرض على الشاشة كفاتورة متكاملة — بلا أي تحميل"
                                            style={{ border: 'none', background: 'var(--gray-100)', borderRadius: 10, padding: '6px 10px', cursor: 'pointer', fontWeight: 800 }}>👁</button>
                                    </td>
                                    <td style={{ padding: '10px' }}>
                                        <button onClick={() => printRow(r)} title="فاتورة PDF — تتولد لحظة الضغط فقط"
                                            style={{ border: 'none', background: 'var(--gray-100)', borderRadius: 10, padding: '6px 10px', cursor: 'pointer', fontWeight: 800 }}>🧾</button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {hasMore && !loading && (
                    <button onClick={loadMore} disabled={loadingMore}
                        style={{ width: '100%', padding: 14, border: 'none', borderTop: '1px solid var(--border-color)', background: 'var(--body-bg)', color: 'var(--primary)', fontWeight: 900, fontSize: '0.85rem', cursor: 'pointer' }}>
                        {loadingMore ? '⏳ …' : '⬇️ تحميل 50 عملية إضافية'}
                    </button>
                )}
            </div>

            {/* v12.82 — مفاتيح المزودين الستة: تفتحهم خدمة خدمة بعد التحقق منهم */}
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: 20, padding: 16 }}>
                <h3 style={{ margin: '0 0 4px', fontWeight: 900, fontSize: '1rem', color: 'var(--text-primary)' }}>{isSuperAdmin ? '🧩 مزودو الدفع — افتحهم خدمة خدمة' : '🧩 مزودو الدفع'}</h3>
                <p style={{ margin: '0 0 12px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
                    {isSuperAdmin
                        ? 'لا يظهر للتجار إلا المزودون المفتوحون هنا — فعّل كل خدمة بعد أن تتحقق منها بنفسك، فلا تحصل أي لخبطة. إيقاف مزودٍ لاحقاً يسقط بوابات تجاره تلقائياً لـ«عند الاستلام» دون حجب أي حجز.'
                        : 'لا يظهر للتجار إلا المزودون المفتوحون هنا. التغيير هنا للمدير الأعلى وحده.'}
                </p>
                {!providerSwitches && !loading && <AdmError message="تعذّرت قراءة مفاتيح المزودين." onRetry={refresh} />}
                {providerSwitches && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10 }}>
                    {Object.entries(PROVIDER_AR).map(([pid, name]) => {
                        const on = providerSwitches[pid] === true;
                        const linked = gateways.filter(g => g.provider === pid).length;
                        return (
                            <button key={pid} onClick={() => toggleProvider(pid)} disabled={!isSuperAdmin || savingProvider === pid}
                                style={{
                                    display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 14,
                                    border: on ? '1.5px solid #059669' : '1.5px solid var(--border-color)',
                                    background: on ? 'rgba(16,185,129,0.1)' : 'var(--body-bg)',
                                    cursor: isSuperAdmin ? 'pointer' : 'default', textAlign: 'right', fontFamily: 'inherit',
                                    opacity: savingProvider === pid ? 0.6 : 1,
                                }}>
                                {isSuperAdmin && <span style={{
                                    width: 38, height: 22, borderRadius: 999, flexShrink: 0, position: 'relative',
                                    background: on ? '#059669' : 'var(--gray-300)', transition: 'background 0.2s',
                                }}>
                                    <span style={{
                                        position: 'absolute', top: 2, width: 18, height: 18, borderRadius: '50%',
                                        background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                                        insetInlineStart: on ? 18 : 2, transition: 'inset-inline-start 0.2s',
                                    }} />
                                </span>}
                                <span style={{ flex: 1, minWidth: 0 }}>
                                    <span style={{ display: 'block', fontWeight: 900, fontSize: '0.8rem', color: 'var(--text-primary)' }}>{name}</span>
                                    <span style={{ display: 'block', fontWeight: 700, fontSize: '0.75rem', color: on ? '#059669' : 'var(--text-secondary)', marginTop: 2 }}>
                                        {on ? 'مفتوح للتجار' : 'موقوف'}{linked ? ` · ${admCount(linked, LINKED_GATEWAYS)}` : ''}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </div>}
            </div>

            {/* بوابات التجار — إيقاف/تفعيل إداري */}
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: 20, padding: 16 }}>
                <h3 style={{ margin: '0 0 12px', fontWeight: 900, fontSize: '1rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    🏪 بوّابات التجّار المربوطة
                    <AdmPill tone={gateways.length ? 'ok' : 'neutral'}>{admNum(gateways.length)}</AdmPill>
                </h3>
                {gatewaysFailed && <AdmError message="تعذّر تحميل بوّابات التجّار." onRetry={refresh} />}
                {gatewaysFailed && gateways.length === 0 ? null : gateways.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                        لا يوجد تجار ربطوا بواباتهم بعد — بطاقة «💳 بوابة الدفع» متاحة الآن في لوحة كل تاجر.
                    </p>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {gateways.map(g => (
                            <div key={g.merchant_id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 14, border: '1px solid var(--border-color)', background: 'var(--body-bg)', flexWrap: 'wrap' }}>
                                <div style={{ flex: 1, minWidth: 180 }}>
                                    <div style={{ fontWeight: 900, fontSize: '0.88rem', color: 'var(--text-primary)' }}>{g.store_name || g.merchant_id}</div>
                                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', marginTop: 2 }}>
                                        {PROVIDER_AR[g.provider] || g.provider} · طرق الدفع: {g.payment_modes === 'both' ? 'الاثنان' : g.payment_modes === 'online' ? 'إلكتروني فقط' : 'عند الاستلام'}
                                        {g.key_last4 ? ` · سر ••••${g.key_last4}` : ''}
                                        {g.effective_mode ? ` · يراه المشتري: ${g.effective_mode === 'both' ? 'الاثنان' : g.effective_mode === 'online' ? 'إلكتروني فقط' : 'عند الاستلام'}` : ''}
                                    </div>
                                </div>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                    {g.is_enabled
                                        ? <span style={{ fontSize: '0.75rem', fontWeight: 900, padding: '4px 10px', borderRadius: 999, background: 'rgba(16,185,129,0.15)', color: '#059669' }}>مفعّلة</span>
                                        : <span style={{ fontSize: '0.75rem', fontWeight: 900, padding: '4px 10px', borderRadius: 999, background: 'var(--gray-100)', color: 'var(--text-secondary)' }}>غير مفعّلة</span>}
                                    {g.verified_at
                                        ? <span style={{ fontSize: '0.75rem', fontWeight: 900, padding: '4px 10px', borderRadius: 999, background: 'rgba(16,185,129,0.15)', color: '#059669' }}>✓ مختبرة</span>
                                        : <span style={{ fontSize: '0.75rem', fontWeight: 900, padding: '4px 10px', borderRadius: 999, background: 'rgba(245,158,11,0.15)', color: '#b45309' }}>لم تُختبر</span>}
                                    {/* v14.44 — المفتاح يُقاس من الخزنة. مؤشِّرٌ معلَّق كان يظهر
                                        «محفوظ» فتبقى البوّابة ميتة بلا أن يظهر سببها في أي شاشة. */}
                                    {g.secret_ok === false && <span style={{ fontSize: '0.75rem', fontWeight: 900, padding: '4px 10px', borderRadius: 999, background: 'var(--danger-light)', color: 'var(--danger)' }}>🔑 لا مفتاح في الخزنة</span>}
                                    {g.fail_count >= 5 && <span style={{ fontSize: '0.75rem', fontWeight: 900, padding: '4px 10px', borderRadius: 999, background: 'var(--danger-light)', color: 'var(--danger)' }}>فشل متكرر</span>}
                                    <button onClick={() => toggleGatewayBlock(g)}
                                        style={{
                                            padding: '8px 14px', borderRadius: 10, border: 'none', cursor: 'pointer', fontWeight: 900, fontSize: '0.75rem',
                                            background: g.disabled_by_admin ? '#059669' : 'var(--danger)', color: '#fff',
                                        }}>
                                        {g.disabled_by_admin ? '✅ إعادة تفعيل' : '⛔️ إيقاف إداري'}
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* v12.84 — عرض العملية على الشاشة كفاتورة متكاملة (بلا أي تحميل) */}
            {viewRow && (
                <div onClick={() => setViewRow(null)}
                    className="taki-overlay"
                    style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', zIndex: 1300 }}>
                    <div onClick={e => e.stopPropagation()}
                        className="taki-overlay-card"
                        style={{ background: 'var(--card-bg)', borderRadius: 22, maxWidth: 460, width: '100%', maxHeight: 'min(88vh, 100%)', overflowY: 'auto', padding: 24 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                            <h3 style={{ margin: 0, fontWeight: 900, fontSize: '1.05rem', color: 'var(--text-primary)' }}>🧾 سند عملية دفع إلكتروني</h3>
                            <button onClick={() => setViewRow(null)}
                                style={{ width: 34, height: 34, borderRadius: 17, border: 'none', background: 'var(--gray-100)', color: 'var(--text-primary)', fontWeight: 900, cursor: 'pointer' }}>✕</button>
                        </div>
                        <div style={{ textAlign: 'center', background: 'var(--body-bg)', border: '1px solid var(--border-color)', borderRadius: 16, padding: 16, marginBottom: 14 }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-secondary)' }}>المبلغ المدفوع لحساب التاجر مباشرة</div>
                            <div style={{ fontSize: '2rem', fontWeight: 900, color: 'var(--primary)' }}>{Number(viewRow.amount).toFixed(2)} <span style={{ fontSize: '1rem' }}>ر.س</span></div>
                            <span style={{
                                display: 'inline-block', marginTop: 6, padding: '4px 12px', borderRadius: 999, fontSize: '0.75rem', fontWeight: 900,
                                background: viewRow.status === 'paid' ? 'rgba(16,185,129,0.15)' : 'rgba(245,158,11,0.15)',
                                color: viewRow.status === 'paid' ? '#059669' : '#b45309',
                            }}>{STATUS_AR[viewRow.status] || viewRow.status}</span>
                        </div>
                        {([
                            ['رقم العملية', `PPL-${viewRow.id}`],
                            ['رقم الحجز', viewRow.booking_barcode],
                            ['مرجع بوابة الدفع', viewRow.payment_ref],
                            ['التاريخ والوقت', fmtDate(viewRow.created_at)],
                            ['المتجر (البائع — مصدر الفاتورة نظاماً)', viewRow.merchant_name || viewRow.merchant_id],
                            ['العميل', viewRow.buyer_name || viewRow.buyer_id || '—'],
                            ['بوابة الدفع', PROVIDER_AR[viewRow.provider] || viewRow.provider],
                        ] as Array<[string, string]>).map(([k, v]) => (
                            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 4px', borderBottom: '1px dashed var(--border-color)' }}>
                                <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-secondary)', flexShrink: 0 }}>{k}</span>
                                <span style={{ fontSize: '0.78rem', fontWeight: 900, color: 'var(--text-primary)', textAlign: 'left', wordBreak: 'break-all' }}>{v}</span>
                            </div>
                        ))}
                        <p style={{ margin: '12px 0 14px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
                            سند مرجعي من منصة تاكي بصفتها وسيطاً تقنياً — المبلغ انتقل من العميل لحساب التاجر مباشرة عبر
                            بوابة مرخصة، والفاتورة الضريبية (ZATCA) تصدر من التاجر بصفته البائع.
                        </p>
                        <div style={{ display: 'flex', gap: 8 }}>
                            <button onClick={() => printRow(viewRow)}
                                style={{ flex: 1, padding: '12px', borderRadius: 12, border: 'none', background: 'var(--primary)', color: '#fff', fontWeight: 900, fontSize: '0.85rem', cursor: 'pointer' }}>
                                🧾 طباعة / PDF (اختياري)
                            </button>
                            <button onClick={() => setViewRow(null)}
                                style={{ padding: '12px 18px', borderRadius: 12, border: '1.5px solid var(--border-color)', background: 'transparent', color: 'var(--text-primary)', fontWeight: 900, fontSize: '0.85rem', cursor: 'pointer' }}>
                                إغلاق
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminInvoices;
