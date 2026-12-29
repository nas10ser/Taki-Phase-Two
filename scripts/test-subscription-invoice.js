#!/usr/bin/env node
/**
 * test-subscription-invoice.js — فاتورةُ اشتراك تاكي وإقرارُها: كلُّ دفعةٍ بإعداد ضريبتها يومَ دُفعت (v17.46).
 *
 * كانت الفاتورةُ تُحسب بإعداد اليوم، فتبديلُ النسبة أو التسجيلُ في الضريبة يُغيّر فواتيرَ صدرت قبله. واللقطةُ الآن
 * محفوظةٌ مع الدفعة (`subscription_payments.tax`)، ويقرؤها الأربعةُ معاً: وجهُ الفاتورة ورمزُها وقائمةُ التاجر والإقرار.
 */
'use strict';
const path = require('path');
const React = require('react');
const { read, makeLoader, live } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
const { walk } = require('./lib/walk');

process.exitCode = 1;
let pass = 0; let fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const INVOICE = 'src/utils/invoice.ts'; const SALES = 'src/utils/subscriptionSales.ts'; const QR = 'src/utils/zatcaQr.ts';
const TAX = 'src/pages/admin/AdminTax.tsx'; const MINE = 'src/components/MySubscriptionInvoices.tsx'; const VAT = 'shared/vatMath.js';

/** ما خرج من القاعدة نفسِها (`taki_internal.bill`، PostgreSQL 17.6) لأسعارٍ يقع نصفُ الهللة فيها: السعر · النسبة · الضريبة · الإجمالي. */
const FROM_DB = [[14.5, 15, 2.18, 16.68], [15.9, 15, 2.39, 18.29], [27.9, 15, 4.19, 32.09], [29.3, 15, 4.4, 33.7], [30.1, 15, 4.52, 34.62], [29, 7.5, 2.18, 31.18]];
/** والحكمُ على الباقي بأعدادٍ صحيحةٍ بلا حدّ: ضريبةُ المبلغ بالهللات، والنصفُ يُرفع. */
const exact = (h, rate, included) => { const r = BigInt(rate * 10); const d = 1000n + (included ? r : 0n); return Number((2n * BigInt(h) * r + d) / (2n * d)); };
/** ومن يحسب ضريبةً بيده خارج مكانها الواحد. */
const byHand = () => walk(path.join(__dirname, '..'), ['src', 'server', 'shared'], /\.(?:ts|tsx|js)$/).filter((f) => f !== VAT
    && /100 \+ [\w.]*(?:rate|\br\b)|\* [\w.]*rate\)? ?\/ ?100/i.test(read(f).replace(/^\s*(?:\/\/|\*).*$/gm, '')));

const THEN = { entity_name: 'منشأة يوم الدفع', cr_number: '7001', vat_number: '300000000000003', vat_enabled: true, prices_include_vat: false, vat_rate: 15 };
const TODAY = { entity_name: 'منشأة اليوم', cr_number: '7009', vat_number: '311111111111113', vat_enabled: true, prices_include_vat: true, vat_rate: 5 };
const NOW = Date.parse('2026-12-25T10:00:00Z');
class FixedDate extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
const pay = (id, amount, tax, at = '2026-12-20T10:00:00Z', over = {}) => ({ id, merchant_id: 'm1', plan_id: '1', amount, status: 'paid', paid_at: at, created_at: at, invoice_no: 7, period_start: null, period_end: null, tax, ...over });

/** سطرُ الرقم الضريبيّ كما تُطبعه «فواتيري» بجواب القاعدة هذا. */
const CUSTOMER = 'src/repositories/invoiceCustomer.ts';
const vatRow = async (patched, answer) => {
    const load = makeLoader({ patched, globals: { window: { addEventListener() {}, removeEventListener() {} }, Date: FixedDate }, stubs: {
        'services/supabaseClient': { supabase: { rpc: answer } }, zatcaTlv: { zatcaTlvBase64: () => 'AQID' } } });
    const customer = await load(CUSTOMER).fetchInvoiceCustomer('m1');
    const paper = load(INVOICE).buildInvoiceHtml(pay('a', 199.99, THEN), TODAY, 'متجر الورد', false, { customer });
    return (/<td>الرقم الضريبي<\/td><td>(.*?)<\/td>/.exec(paper) || ['', ''])[1].replace(/<[^>]+>/g, '');
};

const h = React.createElement;
const kit = makeLoader()('src/components/admin/ui/index.ts');
const ui = { ...kit, AdmSection: ({ title, children }) => h('section', null, h('h2', null, title), children) };

const world = (patched, rows, tax) => {
    const query = (data) => { const q = { select: () => q, order: () => q, not: () => q, in: () => q, eq: () => q, limit: () => Promise.resolve({ data, error: null }), then: (f, g) => Promise.resolve({ data, error: null, count: 0 }).then(f, g) }; return q; };
    const codes = [];
    const load = makeLoader({
        patched,
        globals: { window: { addEventListener() {}, removeEventListener() {} }, Date: FixedDate },
        stubs: {
            supabaseClient: { supabase: {} }, 'services/supabaseClient': { supabase: { from: (t) => query(t === 'subscription_payments' ? rows : []), rpc: async () => ({ data: null, error: null }) } },
            'services/adminService': { adminService: { getPlatformSetting: async () => ({ ok: true, value: tax }) } },
            'context/AppContext': { useApp: () => ({ customAlert() {}, customConfirm() {}, hasPermission: () => true, isSuperAdmin: true }) },
            'components/admin/ui': ui, 'components/admin/ExportButton': { ExportButton: ({ rows: data, filenameStem }) => h('data', { value: filenameStem, rows: data }) },
            fetchPlatformSetting: { fetchPlatformSetting: async () => tax },
            qrcode: { __esModule: true, default: { toDataURL: async (text) => { codes.push(text); return 'data:,'; } }, toDataURL: async (text) => { codes.push(text); return 'data:,'; } },
        },
    });
    return { load, codes };
};
/** ما في رمز الفاتورة: اسمُ البائع · رقمُه · الوقت · الإجمالي · الضريبة. */
const tlv = (b64) => { const b = Buffer.from(b64, 'base64'); const out = []; for (let i = 0; i < b.length; i += 2 + b[i + 1]) out.push(b.slice(i + 2, i + 2 + b[i + 1]).toString('utf8')); return out; };

const run = async (patched = {}) => {
    const R = {};
    const { load, codes } = world(patched, [], TODAY);
    const { invoiceAmounts, buildInvoiceHtml } = load(INVOICE); const { salesTotal } = load(SALES); const { invoiceQrForPayment } = load(QR);
    const sum = (p, s = TODAY) => { const a = invoiceAmounts(p, s); return [a.net, a.vat, a.total, a.isTax]; };
    R.then = same(sum(pay('a', 199.99, THEN)), [199.99, 30, 229.99, true]);
    R.today = same(sum(pay('a', 199.99, null)), [190.47, 9.52, 199.99, true]) && same(sum({ ...pay('a', 199.99), tax: undefined }), [190.47, 9.52, 199.99, true]);
    const taxed = (price, rate, included) => invoiceAmounts({ ...pay('v', price), tax: { ...THEN, vat_rate: rate, prices_include_vat: included } }, TODAY);
    R.halala = FROM_DB.every(([price, rate, vat, total]) => { const a = taxed(price, rate, false); return same([a.net, a.vat, a.total], [price, vat, total]); });
    R.grid = [[15, false], [15, true], [7.5, false], [5, false]].every(([rate, included]) => {
        for (let i = 1; i <= 60000; i += included ? 7 : 1) { const a = taxed(i / 100, rate, included); const v = exact(i, rate, included); if (a.vat !== v / 100 || a.total !== (included ? i : i + v) / 100 || a.net !== (included ? i - v : i) / 100) return false; }
        return true;
    });
    R.before = same(sum(pay('a', 199.99, {})), [199.99, 0, 199.99, false]);   // دُفعت ولا إعدادَ ضريبةٍ محفوظ: لا ضريبةَ عليها اليوم أيضاً
    const face = buildInvoiceHtml(pay('a', 199.99, THEN), TODAY, 'متجر الورد'); const bare = buildInvoiceHtml(pay('a', 199.99, {}), TODAY, 'متجر الورد');
    R.face = face.includes('منشأة يوم الدفع') && face.includes('300000000000003') && face.includes('229.99') && !face.includes('منشأة اليوم') && !face.includes('311111111111113');
    R.bare = bare.includes('TAKI — تاكي') && !bare.includes('undefined') && !bare.includes('311111111111113');
    await invoiceQrForPayment(pay('a', 199.99, THEN), TODAY);
    const code = codes.length === 1 ? tlv(codes[0]) : [];
    R.code = code[0] === 'منشأة يوم الدفع' && code[1] === '300000000000003' && code[3] === '229.99' && code[4] === '30.00';
    R.sum = same(salesTotal([pay('a', 199.99, THEN), pay('b', 105, null)], TODAY), { count: 2, gross: 334.99, vat: 35, net: 299.99 }) && same(salesTotal([], TODAY), { count: 0, gross: 0, vat: 0, net: 0 });
    // ألفُ دفعةٍ: مجموعُ الفواتير هللةً بهللة، لا ضريبةُ المجموع ولا انجرافُ الكسور
    const many = Array.from({ length: 1000 }, (_, i) => pay(`p${i}`, 1.1, THEN));
    R.many = same(salesTotal(many, TODAY), { count: 1000, gross: 1270, vat: 170, net: 1100 });
    // الإقرارُ كما يراه المدير: الربعُ الجاري وحده، والشهرُ بشهره، والقائمةُ بما دُفع فعلاً
    const rows = [pay('a', 199.99, THEN), pay('b', 105, null, '2026-11-03T10:00:00Z'), pay('c', 400, THEN, '2026-08-03T10:00:00Z'), pay('d', 999, THEN, '2026-12-21T10:00:00Z', { status: 'failed', paid_at: null })];
    const page = live(world(patched, rows, TODAY).load(TAX).default, {}, { apart: ['VatStatusPanel', 'MerchantVatCard'] }); await page.settle();
    const t = page.text().replace(/\s+/g, ' ');
    R.quarter = /ضريبة مبيعاتك \(مخرجات\) ٣٥ ر\.س/.test(t) && /صافي مستحق للهيئة ٣٥ ر\.س/.test(t);
    const monthly = page.all((e) => e.type === 'data' && e.props.value === 'taki-tax-monthly')[0]?.props.rows.filter((r) => r.count).map((r) => [r.key, r.count, r.gross, r.vat, r.net]);
    R.monthly = same(monthly, [['2026-08', 1, 460, 60, 400], ['2026-11', 1, 105, 5, 100], ['2026-12', 1, 229.99, 30, 199.99]]);
    R.list = /• ٢٢٩٫٩٩ ر\.س/.test(t);
    const mine = live(world(patched, [pay('a', 199.99, THEN)], TODAY).load(MINE).default, { userId: 'm1', merchantName: 'متجر الورد', isRTL: true }); await mine.settle();
    R.mine = /229\.99 ر\.س/.test(mine.text()) && !/199\.99/.test(mine.text());
    // عميلٌ بلا رقمٍ ضريبيٍّ غيرُ عميلٍ تعذّر جلبُ بياناته
    const LOST = 'تعذّر جلبه. أغلق الفاتورة وافتحها من جديد قبل طباعتها.';
    R.known = await vatRow(patched, async () => ({ data: { name: 'متجر الورد', vat: '311111111111113' }, error: null })) === '311111111111113';
    R.none = await vatRow(patched, async () => ({ data: { name: 'متجر الورد', vat: null }, error: null })) === 'غير مسجّل ضريبياً';
    R.lost = await vatRow(patched, async () => ({ data: null, error: { message: 'down' } })) === LOST && await vatRow(patched, async () => { throw new Error('down'); }) === LOST
        && await vatRow(patched, async () => ({ data: null, error: null })) === LOST;
    return R;
};

(async () => {
    const R = await run();
    for (const [k, v] of Object.entries(R)) check(k, v === true);
    const own = byHand(); check('الضريبةُ تُحسب في مكانٍ واحد', own.length === 0, own.join(' · '));
    check('عددُ الحالات', Object.keys(R).length === 17, String(Object.keys(R).length));
    const br = makeBreakOf(check);
    const B = (name, file, from, to, must, keep) => br(name, read(file), from, to, (s) => run({ [file]: s }), must, keep);
    await Promise.all([
        B('إعدادُ اليوم على دفعةٍ قديمة', INVOICE, 'p.tax ? {', 'false ? {', ['then', 'before', 'face', 'code'], ['today']),
        B('اللقطةُ الفارغةُ تُقرأ إعدادَ اليوم', INVOICE, 'p.tax ? {', 'p.tax?.vat_enabled ? {', ['before', 'bare'], ['then', 'today']),
        B('الضريبةُ بالكسور العشريّة (كما كانت)', VAT, 'Math.round((h * r) / d)', 'Math.round((Math.round(((Number(amount) * Number(rate)) / (included ? 100 + Number(rate) : 100) + Number.EPSILON) * 100)))', ['halala', 'grid'], ['then', 'today']),
        B('النصفُ يُسقط', VAT, 'Math.round((h * r) / d)', 'Math.floor((h * r) / d)', ['halala', 'grid'], ['before']),
        B('بائعٌ بلا اسم', INVOICE, "p.tax.entity_name || 'TAKI — تاكي'", 'p.tax.entity_name as string', ['bare'], ['face']),
        B('الرمزُ بالسعر لا بما دُفع', QR, 'totalWithVat: total.toFixed(2)', 'totalWithVat: Number(p.amount).toFixed(2)', ['code'], ['face']),
        B('مجموعٌ يجمع السعرَ لا الإجمالي', SALES, 'halalas(a.total)', 'halalas(Number(p.amount))', ['sum', 'monthly'], ['quarter']),
        B('مجموعٌ بالكسور', SALES, 'Math.round(n * 100)', 'n * 100', ['many'], ['quarter']),
        B('الإقرارُ لكلّ ما دُفع', TAX, 'paid.filter((p) => inQ(new Date(p.paid_at || p.created_at).getTime()))', 'paid', ['quarter'], ['monthly']),
        B('دفعةٌ فشلت تُحسب', TAX, 'payments.filter(isPaid)', 'payments', ['quarter', 'monthly'], ['sum']),
        B('قائمةُ المدير بالسعر', TAX, 'fmt(invoiceAmounts(p, settings).total)', 'fmt(Number(p.amount))', ['list'], ['monthly']),
        B('بياناتٌ لم تُجلب تُقرأ «غير مسجّل»', INVOICE, "opts?.customer ? 'غير مسجّل ضريبياً'", "true ? 'غير مسجّل ضريبياً'", ['lost'], ['none', 'known']),
        B('خطأُ القاعدة لا يُلتقط', CUSTOMER, 'return error ? null : (data as InvoiceCustomer | null);', 'return (data as InvoiceCustomer | null) || {};', ['lost'], ['none', 'known']),
        B('قائمةُ التاجر بالسعر', MINE, 'fmtSAR(invoiceAmounts(p, taxSettings).total)', 'fmtSAR(Number(p.amount))', ['mine'], ['list']),
    ].map((go) => go()));
    console.log(`فاتورةُ الاشتراك وإقرارُها: نجح ${pass} · فشل ${fail}`);
    process.exit(fail ? 1 : 0);
})();
