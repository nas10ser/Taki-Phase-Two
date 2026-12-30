/**
 * test-bot-orders.js — طلباتُ البوتين: يُبلَغ آخرُها، ويُقال فرعُها، وموعدُها بتوقيت الرياض (v17.59)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * الطلبُ يبقى شهراً وأكثر، والقائمةُ تعرض الأحدثَ أوّلاً: فالأقربُ إلى انتهاء موعده آخرُها، وكان خلف «غير معروض» بلا
 * زرٍّ يوصل إليه. والخادمُ الذي يعمل عليه البوتان بتوقيت غرينتش: كان كلُّ موعدٍ فيهما ينقص ثلاث ساعات.
 * يُشغَّل البوتان نفسُهما (`lib/botWorld.js`)، وساعةُ هذه العمليّة ساعةُ نيويورك.
 */
'use strict';
process.exitCode = 1;
process.env.TZ = 'America/New_York';
const fs = require('fs'), path = require('path');
const { telegram, whatsapp, TG, WA, HOUR, DAY } = require('./lib/botWorld');
const { makeLoader, read } = require('./lib/realModules');
const { suite } = require('./lib/dealFormKit');
const PDFDocument = require('pdfkit');

const FORMAT = 'server/lib/format.js', PAPER = 'server/lib/invoicePdf.js', FEW = { buyer: 200, seller: 200 };
const order = (i, o = {}) => ({ barcode: String(9100000 + i), status: 'acknowledged', sort_at: Date.now() - i * HOUR, booked_at: Date.UTC(2026, 11, 24, 22, 30), user_name: 'مشترٍ', user_phone: '05', deal_name: 'خبز', shop_name: 'متجر', store_id: 'S', quantity: 1, prep_time: '15min', fulfillment: 'pickup', expiry_time: Date.UTC(2027, 1, 10, 22, 30), location_name: null, ...o });
const orders = (n, o) => Array.from({ length: n }, (_, i) => order(i, o));
const wrong = (t) => (/NaN|undefined|\[object/.exec(t) || [''])[0];
/** يُضغط «الأقدم» حتى لا يبقى، ويُجمع ما عُرض. */
const walk = async (w, first, isMore, codes) => {
    const seen = []; let id = first, pages = 0, most = 0, bad = '';
    for (; id && pages < 40; pages++) { const t = await w.tap(id); bad = bad || w.refused?.[0] || wrong(t); seen.push(...codes(w, t)); most = Math.max(most, w.rows().length); id = (w.rows().find((r) => isMore.test(r[0])) || [''])[0]; }
    return { seen, pages, most, bad };
};
const inTelegram = (who) => [`${who}:bk:current`, /^(buyer|seller):bk:current:\d+$/, (w) => w.sent.flatMap((m) => m.text.match(/`(91\d{5})`/)?.[1] || [])];
const inWhatsApp = (who) => [who === 'buyer' ? 'wa:bk:cur' : 'wa:so:cur', /^wa:(bk|so):cur:\d+$/, (w) => w.rows().filter((r) => /^wa:[bs][ko]1:/.test(r[0])).map((r) => r[0].slice(7))];
/** كلُّ طلبٍ مرّةً واحدة، بترتيبه، وفي عددٍ من الصفحات يُعرف سلفاً. */
const whole = async (make, way, n, pages) => {
    for (const who of ['buyer', 'seller']) { const r = await walk(make(who, orders(n)), ...way(who)); if (r.bad || r.pages !== pages || r.seen.join() !== orders(n).map((b) => b.barcode).join()) return `${who}: ${r.pages} صفحة · ${new Set(r.seen).size} من ${n} · ${r.bad}`; }
    return '';
};
/** ورقةُ البوت كلمةً كلمة، سطراً سطراً (والعربيُّ يُرسم من يمينه، فتُعكس قطعُ السطر). */
const paper = async (o, lang, v) => {
    const drawn = [], root = path.resolve(__dirname, '..'), lines = [];
    class Paper extends PDFDocument { text(s, x, y, a) { drawn.push([y, s]); return super.text(s, x, y, a); } }
    const load = makeLoader({ patched: { [PAPER]: read(PAPER), ...o.patched }, globals: { __dirname: path.join(root, 'server/lib') }, stubs: { fs, path, pdfkit: Paper, qrcode: require('qrcode') } });
    await load(PAPER).buildInvoicePdf({ ok: true, barcode: '104455', status: 'pending', quantity: 1, unit_price: 115, total: 115, total_source: 'order', shop_name: 'متجر', item_name: 'ورد', items: [], fulfillment: 'pickup', booked_at: 1766200000000, expiry_time: Date.UTC(2126, 1, 10, 22, 30), ...v }, lang);
    drawn.forEach(([y, s], i) => { if (i && drawn[i - 1][0] === y) lines[lines.length - 1].push(s); else lines.push([s]); });
    return lines.map((l) => (lang === 'ar' ? l.reverse() : l).join('')).join(' ').replace(/\s+/g, ' ');
};

const CASES = {
    telegram: ['تيليجرام: خمسةٌ وثلاثون طلباً تُقرأ كلُّها بزرّ «الأقدم»، كلٌّ مرّةً واحدة', (o) => whole((who, db) => telegram(o, who, db, FEW), inTelegram, 35, 4)],
    whatsapp: ['وفي واتساب كذلك، ولا تتجاوز القائمةُ عشرةَ صفوف', async (o) => {
        const r = await whole((who, db) => whatsapp(o, who, db, FEW), inWhatsApp, 35, 5); if (r) return r;
        const w = whatsapp(o, 'buyer', orders(35), FEW), rows = []; for (const id of ['wa:bk:cur', 'wa:bk:cur:8']) { await w.tap(id); rows.push(w.rows()); }
        const long = rows.flat().find((x) => x[1].length > 24 || x[2].length > 72); return rows.some((x) => x.length > 10) ? 'صفوفٌ ' + rows.map((x) => x.length) : long ? 'طويلٌ ' + long : '';
    }],
    exact: ['ومن عنده صفحةٌ واحدةٌ لا يرى زرّاً لا شيء بعده، ولا «من … إلى»', async (o) => {
        const t = telegram(o, 'seller', orders(10), FEW), a = await t.tap('seller:bk:current'), w = whatsapp(o, 'seller', orders(9), FEW); await w.tap('wa:so:cur');
        return [t.rows().filter((r) => /:\d+$/.test(r[0]) && /bk:current/.test(r[0])).length, /من 1 إلى/.test(a), w.rows().length, w.rows().filter((r) => /cur:\d/.test(r[0])).length].join(' ') === '0 false 10 0' ? '' : a.slice(0, 80) + w.rows().length;
    }],
    numbers: ['والصفحةُ الثانية تقول مكانها وتكمل العدّ، وتسمّي الباقي', async (o) => {
        const w = telegram(o, 'buyer', orders(35), FEW), t = await w.tap('buyer:bk:current:10');
        return /\(35 — من 11 إلى 20\\\)/.test(t) && /\*11\\\./.test(t) && /\*20\\\./.test(t) && /حجوزات أقدم: 15/.test(t) && !w.refused.length ? '' : t.slice(0, 200) + w.refused;
    }],
    gone: ['وزرٌّ قديمٌ أُغلقت طلباتُ صفحته يفتح الأولى، لا قائمةً بلا طلبات', async (o) => {
        const t = telegram(o, 'buyer', orders(4), FEW), a = await t.tap('buyer:bk:current:30'), w = whatsapp(o, 'buyer', orders(4), FEW); await w.tap('wa:bk:cur:32');
        return /9100000/.test(a) && w.rows().length === 5 ? '' : `${a.slice(0, 80)} ${w.rows().length}`;
    }],
    past: ['وفي السابقة كما في الحاليّة', async (o) => {
        const db = orders(12, { status: 'completed' }), t = telegram(o, 'seller', db, FEW), w = whatsapp(o, 'seller', db, FEW); await t.tap('seller:bk:previous'); await w.tap('wa:so:prev');
        const next = [t.rows(), w.rows()].map((r) => (r.find((x) => /(previous|prev):\d+$/.test(x[0])) || [''])[0]); await w.tap(next[1]); const a = await t.tap(next[0]);
        return next.join() === 'seller:bk:previous:10,wa:so:prev:8' && /9100011/.test(a) && w.rows().some((r) => r[0].endsWith('9100011')) ? '' : next.join();
    }],
    place: ['وبطاقةُ الطلب في البوتين تسمّي الفرعَ لمن اختار فرعاً، ولا تزيد شيئاً لمن لا فروعَ له', async (o) => {
        const see = async (location_name) => { const db = orders(1, { location_name }), out = []; for (const who of ['buyer', 'seller']) { const t = telegram(o, who, db, FEW), w = whatsapp(o, who, db, FEW); out.push(await t.tap('bkOne:9100000'), await w.tap((who === 'buyer' ? 'wa:bk1:' : 'wa:so1:') + '9100000'), t.refused[0] || ''); } return out; };
        const a = await see('فرعُ العليا (2)'), b = await see(null), says = (t) => /استلام من المتجر — فرعُ العليا \\?\(2/.test(t), bare = (t) => /استلام من المتجر/.test(t) && !/استلام من المتجر —/.test(t);
        return [0, 1, 3, 4].every((i) => says(a[i]) && bare(b[i])) && !a[2] && !a[5] ? '' : JSON.stringify(a.map((t) => (t.match(/استلام من.{0,24}/) || [''])[0])) + a[2] + a[5];
    }],
    riyadh: ['والموعدُ بتوقيت الرياض وبالتقويم الذي يعرضه الموقع، أينما عمل الخادم', async (o) => {
        const t = telegram(o, 'buyer', orders(1), FEW), w = whatsapp(o, 'buyer', orders(1), FEW), a = await t.tap('buyer:bk:current'), b = await w.tap('wa:bk1:9100000'), want = /11 فبراير 2027، 01:30 ص/;
        const { fmtDay, fmtTime } = makeLoader({ patched: { [FORMAT]: read(FORMAT), ...o.patched } })(FORMAT), at = Date.UTC(2027, 1, 10, 22, 30);
        return want.test(a) && want.test(b) && fmtDay(at) === '11 فبراير 2027' && fmtTime(at) === '01:30 ص' && !wrong(a + b) ? '' : [a, b].map((x) => (x.match(/\d{1,2} \S+ \d{4}\S? \S+ \S/) || [x.slice(-160)])[0]).join(' / ') + fmtDay(at) + fmtTime(at);
    }],
    held: ['وورقةُ البوت تقول حتى متى يُحجز، كورقة الموقع: لطلبٍ قائمٍ يُستلم من المتجر ولم يُدفع', async (o) => {
        const say = async (lang, v) => { const t = await paper(o, lang, v); return (lang === 'ar' ? /محجوز حتى/ : /Held until/).test(t) ? (/2126/.test(t) ? 'ن' : 'بلا موعد') : '-'; };
        const got = [await say('ar'), await say('en'), await say('ar', { paid: true }), await say('ar', { fulfillment: 'delivery' }), await say('ar', { status: 'completed' }), await say('en', { expiry_time: Date.now() - DAY }), await say('ar', { expiry_time: undefined })].join('');
        return got === 'نن-----' ? '' : got;
    }],
};

const ROWS = "const i = at < list.length ? at : 0, n = list.length - i > 9 ? 8 : 9, left";
const BREAKS = [
    ['زرُّ الأقدم في تيليجرام يعيد الصفحةَ نفسَها', TG, "tr('bk_older'),`buyer:bk:${scope}:${from+10}`", "tr('bk_older'),`buyer:bk:${scope}:${from}`", ['telegram'], ['whatsapp', 'exact']],
    ['ولا زرَّ للتاجر (كما كان)', TG, "[...(more>0?[[Markup.button.callback(tr('bk_older'),`seller:bk:", "[...(false?[[Markup.button.callback(tr('bk_older'),`seller:bk:", ['telegram', 'past'], ['whatsapp', 'numbers']],
    ['والعدُّ يبدأ من واحدٍ في كلّ صفحة', TG, "`*${from+i+1}\\\\.* 🛍", "`*${i+1}\\\\.* 🛍", ['numbers'], ['telegram']],
    ['والرقمُ بلا هروبٍ فيردّه تيليجرام', TG, "`*${from+i+1}\\\\.* 📋", "`*${from+i+1}.* 📋", ['telegram'], ['numbers']],
    ['وزرُّ واتساب يفتح الأولى دائماً', WA, "'current' : 'previous', Number(id.split(':')[3]) || 0);\n        if (id.startsWith('wa:bk1:'))", "'current' : 'previous');\n        if (id.startsWith('wa:bk1:'))", ['whatsapp'], ['telegram', 'past']],
    ['وقائمةٌ من أحد عشر صفّاً يردّها واتساب', WA, ROWS, ROWS.replace('? 8 : 9', '? 9 : 9'), ['whatsapp', 'past'], ['telegram', 'exact']],
    ['وزرٌّ بلا شيءٍ بعده', WA, '...(left > 0 ? [row(', '...(left > -9 ? [row(', ['exact', 'gone'], ['telegram']],
    ['وصفحةٌ أُغلقت طلباتُها فارغة', WA, ROWS, ROWS.replace('at < list.length ? at : 0', 'at'), ['gone'], ['whatsapp', 'exact']],
    ['والفرعُ لا يُقال للتاجر في واتساب', WA, "dlv += `\\n${tr('dlv_pickup_line')}${b.location_name ? ` — ${b.location_name}` : ''}`", "dlv += `\\n${tr('dlv_pickup_line')}`", ['place'], ['telegram']],
    ['ولا في تيليجرام', TG, "tr('dlv_pickup_line') + (b.location_name ? ` — ${b.location_name}` : '')", "tr('dlv_pickup_line')", ['place'], ['telegram']],
    ['واسمُ الفرع بلا هروب', TG, "md(tr('dlv_pickup_line') + (b.location_name ? ` — ${b.location_name}` : ''))", "md(tr('dlv_pickup_line')) + (b.location_name ? ` — ${b.location_name}` : '')", ['place'], ['telegram']],
    ['واليومُ بتوقيت الجهاز (كما كان)', FORMAT, "day: 'numeric', timeZone: 'Asia/Riyadh' }", "day: 'numeric' }", ['riyadh'], ['telegram']],
    ['والوقتُ كذلك', FORMAT, "toLocaleTimeString(_loc(), { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Riyadh' })", "toLocaleTimeString(_loc(), { hour: '2-digit', minute: '2-digit' })", ['riyadh'], ['telegram']],
    ['والأرقامُ والتقويمُ كما يشاء الخادم', FORMAT, "'ar-SA-u-ca-gregory-nu-latn'", "'ar-SA'", ['riyadh'], ['telegram']],
    ['والورقةُ تعد المدفوعَ بموعد', PAPER, "if (!paid && !delivery && ['pending'", "if (!delivery && ['pending'", ['held'], ['telegram']],
    ['وتعد به ما مضى', PAPER, "&& Number(v.expiry_time) > Date.now()) row(", "&& v.expiry_time) row(", ['held'], ['telegram']],
];

suite('طلباتُ البوتين', CASES, BREAKS);
