/**
 * test-order-tax-paper.js — ما تقوله ورقةُ الطلب عن الضريبة، في الموقع وملفّ البوتين معاً (v17.53).
 *
 * 🔴 متجرٌ مسجَّلٌ يطبع طلباً لم يُدفع ولم يكتمل كانت ورقتُه تقول «المتجر غير مسجّل في ضريبة القيمة المضافة»، لأن رقمَ
 *    الفاتورة لم يصدر بعد. ومثلُها ورقةٌ لم يصل جوابُ الخادم عنها.
 *
 * تُشغَّل `printOrderInvoice` و`buildInvoicePdf` كما تُشحنان، ويُقرأ ما رُسم فعلاً. والجملُ مكتوبةٌ هنا بنصّها لا من مصدرها.
 */
'use strict';
process.exitCode = 1;
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { makeLoader } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

const ROOT = path.join(__dirname, '..');
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SITE = 'src/utils/printInvoice.ts';
const BOT = 'server/lib/invoicePdf.js';
const RULE = 'shared/orderTax.js';
const VAT = '311111111100003';

let bad = 0; let ran = 0;
const check = (name, ok, why = '') => { ran++; if (!ok) bad++; console.log(`${ok ? '✅' : '❌'} ${name}${ok || !why ? '' : ` — ${why}`}`); };

const SAY = {
    ar: {
        none: 'المتجر غير مسجّل في ضريبة القيمة المضافة — لم تُحصَّل ضريبة على هذا الطلب.', includes: 'الإجمالي شامل ضريبة القيمة المضافة.',
        failed: 'تعذّر جلب بيانات الضريبة لهذا الطلب. أغلق الورقة وافتحها من جديد قبل طباعتها.',
        title: 'فاتورة ضريبية مبسطة', line: 'ضريبة القيمة المضافة 15٪', later: 'الفاتورة الضريبية تصدر برقمها بعد دفع الطلب أو اكتماله.',
        receipt: 'سند طلب صادر عبر منصة تاكي، وليس فاتورة ضريبية.', issued: 'فاتورة ضريبية مبسطة صادرة إلكترونياً', total: '115.00',
    },
    en: {
        none: 'Store not VAT-registered — no VAT was charged.', includes: 'The total includes VAT.',
        failed: 'The tax details of this order could not be loaded. Close this paper and open it again before printing.',
        title: 'Simplified Tax Invoice', line: 'VAT 15%', later: 'The numbered tax invoice is issued once the order is paid or completed.',
        receipt: 'Order receipt issued via TAKI — not a tax invoice.', issued: 'Simplified tax invoice issued electronically', total: '115.00',
    },
};
/** ما على الورقة: مفاتيحُ الجمل الموجودة فيها، مرتَّبة. */
const heard = (text, lang) => Object.entries(SAY[lang]).filter(([, s]) => text.includes(s)).map(([k]) => k).sort().join(' ');

const snap = (over) => ({ barcode: '104455', invoice_no: null, issued_at: null, currency: 'SAR', total: 115, vat_rate: 15, vat_base: 100, vat_amount: 15,
    seller: { name: 'متجر الورد', vat_number: VAT }, zatca_tlv: 'AQID', ...over });
const REG = { open: ['pending', snap()], done: ['completed', snap({ invoice_no: 'TK-000001', issued_at: '2026-12-20T10:00:00Z' })], gone: ['cancelled', snap()] };
const NONE = snap({ vat_rate: null, vat_base: null, vat_amount: null, zatca_tlv: null, seller: { name: 'متجر الورد' } });

/** ورقةُ الموقع: ما رُسم قبل الجواب وبعده. */
const sitePaper = async (patched, lang, status, answer) => {
    const paints = [];
    const supabase = { rpc: (fn) => Promise.resolve(fn === 'get_order_invoice' ? answer : { data: null, error: null }) };
    const load = makeLoader({
        patched, globals: { window: {}, document: {}, navigator: {}, localStorage: { getItem: () => null, setItem() {} } },
        stubs: {
            'services/supabaseClient': { supabase }, printOverlay: { openPrintOverlay: () => ({ paint: (h) => paints.push(h), close() {} }), prepared: (p) => p },
            zatcaQr: { qrFromTlv: async () => 'data:image/png;base64,QR', isValidSaudiVat: (v) => /^3\d{13}3$/.test(String(v || '')) },
        },
    });
    const m = load(SITE);
    const order = { barcode: '104455', status, bookedQuantity: 1, itemName: 'باقة ورد', shopName: 'متجر الورد', totalAmount: 115, bookedAt: 1766200000000, deal: { itemName: 'باقة ورد', shopName: 'متجر الورد', discountedPrice: 115 } };
    await m.printOrderInvoice(m.buildBookingInvoice(order, lang === 'ar'));
    const text = (h) => h.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    return { first: heard(text(paints[0]), lang), last: heard(text(paints[paints.length - 1]), lang), paints: paints.length };
};

/** ورقةُ البوتين: الكلماتُ كما رُسمت سطراً سطراً (والعربيُّ يُرسم من يمينه، فتُعكس قطعُ السطر). */
const botPaper = async (patched, lang, status, v) => {
    const drawn = [];
    class Paper extends PDFDocument { text(s, x, y, o) { drawn.push([y, s]); return super.text(s, x, y, o); } }
    const load = makeLoader({ patched: { [BOT]: src(BOT), ...patched }, globals: { __dirname: path.join(ROOT, 'server/lib') }, stubs: { fs, path, pdfkit: Paper, qrcode: require('qrcode') } });
    await load(BOT).buildInvoicePdf({
        ok: true, barcode: '104455', status, quantity: 1, unit_price: 115, total: 115, shop_name: 'متجر الورد', item_name: 'باقة ورد', items: [{ label: 'باقة ورد', qty: 1, kind: 'main' }],
        fulfillment: 'pickup', booked_at: 1766200000000, ...v,
    }, lang);
    const lines = [];
    drawn.forEach(([y, s], i) => { if (i && drawn[i - 1][0] === y) lines[lines.length - 1].push(s); else lines.push([s]); });
    return heard(lines.map((l) => (lang === 'ar' ? l.reverse() : l).join('')).join(' ').replace(/\s+/g, ' '), lang);
};
const botView = (s) => ({ total_source: 'invoice', invoice_no: s.invoice_no, issued_at: s.issued_at, vat_number: s.seller.vat_number ?? null, seller_name: s.seller.name,
    vat_rate: s.vat_rate, vat_base: s.vat_base, vat_amount: s.vat_amount, zatca_tlv: null });

const cases = async (patched = {}) => {
    const got = {};
    for (const lang of ['ar', 'en']) {
        const both = async (key, status, s, want) => {
            const site = await sitePaper(patched, lang, status, { data: s, error: null });
            const bot = await botPaper(patched, lang, status, botView(s));
            got[`wait_${key}_${lang}`] = site.paints > 1 && site.first === 'receipt total';
            got[`site_${key}_${lang}`] = site.last === want; got[`bot_${key}_${lang}`] = bot === want;
        };
        await both('open', ...REG.open, 'includes later total');
        await both('done', ...REG.done, 'issued line title total');
        await both('gone', ...REG.gone, 'receipt total');
        await both('none', 'completed', NONE, 'none receipt total');
        got[`fail_${lang}`] = (await sitePaper(patched, lang, 'completed', { data: null, error: { message: 'down' } })).last === 'failed receipt total';
        got[`empty_${lang}`] = (await sitePaper(patched, lang, 'completed', { data: null, error: null })).last === 'receipt total';
        got[`botempty_${lang}`] = (await botPaper(patched, lang, 'completed', { total_source: 'order' })) === 'receipt total';
    }
    return got;
};

const NAMES = {
    wait: 'قبل وصول الجواب: الإجماليُّ وحده، بلا كلمةٍ عن تسجيل المتجر', site_open: 'الموقع · متجرٌ مسجَّلٌ وطلبٌ لم يكتمل: شاملٌ الضريبة وفاتورتُه تصدر لاحقاً', bot_open: 'البوتان · الطلبُ نفسُه: الجملةُ نفسُها',
    site_done: 'الموقع · صدر رقمُها: فاتورةٌ ضريبيّةٌ بأرقامها', bot_done: 'البوتان · صدر رقمُها: فاتورةٌ ضريبيّةٌ بأرقامها', site_gone: 'الموقع · طلبٌ ملغي: لا يُوعَد بفاتورة', bot_gone: 'البوتان · طلبٌ ملغي: لا يُوعَد بفاتورة',
    site_none: 'الموقع · متجرٌ غيرُ مسجَّل: تُقال', bot_none: 'البوتان · متجرٌ غيرُ مسجَّل: تُقال', fail: 'الموقع · تعذّر الجلب: يُقال ذلك ولا يُتَّهم المتجر', empty: 'الموقع · طلبٌ بلا لقطة: لا يُقال شيء', botempty: 'البوتان · طلبٌ بلا لقطة: لا يُقال شيء',
};

(async () => {
    const good = await cases();
    for (const [k, v] of Object.entries(good)) { const m = /^(wait|site_\w+|bot_\w+|\w+?)(?:_\w+)?_(ar|en)$/.exec(k); check(`${NAMES[k.startsWith('wait') ? 'wait' : k.replace(/_(ar|en)$/, '')]} (${m[2]}${k.startsWith('wait') ? ` · ${k.split('_')[1]}` : ''})`, v); }
    for (const f of [SITE, BOT]) check(`${f}: الجملةُ من مصدرها الواحد`, !/غير مسجّل في ضريبة القيمة/.test(src(f).replace(/(^|\s)\/\/[^\n]*/g, '')) && src(f).includes('orderTaxText('));

    const brk = makeBreakOf(check);
    const both = (k) => [`${k}_ar`, `${k}_en`];
    const on = (file) => (broken) => cases({ [file]: broken });
    const rule = src(RULE); const site = src(SITE); const bot = src(BOT);
    await brk('رقمٌ لم يصدر يُقرأ «غير مسجّل» كما كان', rule, 'if (!f.registered) return', 'if (!f.registered || !f.invoiceNo) return', on(RULE), [...both('site_open'), ...both('bot_open'), ...both('site_gone')], [...both('site_done'), ...both('bot_none')])();
    await brk('التعذّرُ لا يُقال', rule, "if (f.failed) return 'failed';", '', on(RULE), both('fail'), [...both('empty'), ...both('site_open')])();
    await brk('طلبٌ ملغي يُوعَد بفاتورة', rule, "f.status === 'cancelled' ? 'void' : 'pending'", "'pending'", on(RULE), [...both('site_gone'), ...both('bot_gone')], [...both('site_open'), ...both('site_done')])();
    await brk('الموقع: ما لم يصل يُقرأ كأنه وصل', site, 'known: d.vatAmount !== undefined', 'known: true', on(SITE), [...both('wait_open'), ...both('empty')], both('site_open'))();
    await brk('الموقع: خطأُ الخادم لا يُلتقط', site, 'data.taxFailed = !!error;', 'data.taxFailed = false;', on(SITE), both('fail'), both('empty'))();
    await brk('البوتان: طلبٌ بلا لقطةٍ يُقرأ «غير مسجّل»', bot, "known: v.total_source === 'invoice'", 'known: true', on(BOT), both('botempty'), both('bot_none'))();
    await brk('الموقع: عنوانُ «فاتورة ضريبية» على ورقةٍ بلا رقم', site, "if (tax === 'invoice') {", 'if (true) {', on(SITE), [...both('site_open'), ...both('site_none')], both('site_done'))();

    console.log(`\n${ran} فحصاً · ${bad} فشل`);
    if (ran !== 39) { bad++; console.log('❌ عددُ الفحوص غيرُ المتوقَّع'); }
    process.exitCode = bad ? 1 : 0;
})().catch((e) => { console.log('❌ رمى الاختبار:', e.stack); process.exitCode = 1; });
