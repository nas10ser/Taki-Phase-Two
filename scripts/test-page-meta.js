#!/usr/bin/env node
/**
 * صفحةٌ لكلّ عرضٍ ومتجر — وسومٌ حقيقيّةٌ لا قشرةٌ واحدة (v17.01)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 العيبُ المقيس (١٤ ديسمبر ٢٠٢٦): `curl` بهويّة Googlebot وGPTBot
 *    وPerplexityBot وbingbot على **أيّ** رابط يُعيد نفسَ الـ١٨٬٢٠٩ بايت —
 *    صفحةُ عرضٍ والرئيسيّةُ متطابقتان بـ`cmp` — وفيها **٧ كلماتٍ مرئيّة**
 *    وعنوانٌ واحد لكلّ الموقع. وزواحفُ الذكاء الاصطناعي **لا تُشغّل
 *    جافاسكربت**، فالسماحُ لها في `robots.txt` كان سماحاً بلا شيءٍ يُقرأ.
 *
 * 🪤 **وليس تمويهاً**: لا تفريعَ على `User-Agent` إطلاقاً — الصفحةُ المحقونة
 *    تُقدَّم للجميع، ومضمونُها نفسُ ما يراه الزائر بعد التركيب. وهذا الاختبارُ
 *    يرفض ظهورَ `User-Agent` في الملفّ أصلاً.
 * 🪤 **ويفشل مفتوحاً**: أيُّ خطأٍ يُعيد القشرةَ بـ200، لا 500 على رابطٍ يُشارَك.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SHELL = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

let pass = 0, fail = 0;
const ck = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };

const DEAL = {
    id: '1797012820986', item_name: 'شاي عالجمر', shop_name: 'تاكي',
    store_id: 'st1', description: 'شاي على الجمر يُحضّر أمامك',
    discounted_price: 2, images: ['https://api.takisa.net/x.jpg'],
    city: 'dammam', status: 'active', category: 'food',
};
const STORE = { id: 'st1', name: 'ناصر', shop: 'تاكي', bio: 'عروضنا اليوم ودوم', avatar_url: null, lat: 1, lng: 2 };

/** يُشغّل الدالّة بـfetch مزيَّف ويُعيد {html, headers, status}. */
async function run({ kind, id, gate = false, deal = DEAL, store = STORE, boom = false }) {
    delete require.cache[require.resolve(path.join(ROOT, 'api/page.js'))];
    process.env.SUPABASE_URL = 'https://db.test';
    process.env.SUPABASE_ANON_KEY = 'k';
    global.fetch = async (u) => {
        const s = String(u);
        if (s.endsWith('/index.html')) return { ok: true, text: async () => SHELL };
        if (boom) return { ok: false, status: 500, json: async () => ({}) };
        if (s.includes('platform_settings')) return { ok: true, json: async () => (gate ? [{ value: true }] : []) };
        if (s.includes('/deals?')) return { ok: true, json: async () => (deal ? [deal] : []) };
        if (s.includes('sellers_public')) return { ok: true, json: async () => (store ? [store] : []) };
        return { ok: true, json: async () => [] };
    };
    const handler = require(path.join(ROOT, 'api/page.js'));
    const out = { headers: {}, status: 0, html: '' };
    const res = {
        setHeader: (k, v) => { out.headers[k.toLowerCase()] = v; },
        set statusCode(v) { out.status = v; }, get statusCode() { return out.status; },
        end: (b) => { out.html = b || ''; },
    };
    await handler({ url: `/api/page?kind=${kind}&id=${id}`, headers: { host: 'www.takisa.net' } }, res);
    return out;
}

const ldOf = (html) => {
    const all = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    return all.map(m => { try { return JSON.parse(m[1]); } catch { return { BAD: true }; } });
};

(async () => {
console.log('\nصفحةٌ لكلّ عرضٍ ومتجر');

// ① عرضٌ: وسومٌ خاصّةٌ به
{
    const r = await run({ kind: 'deal', id: DEAL.id, gate: true });
    ck('يردّ 200', r.status === 200, `status=${r.status}`);
    ck('العنوانُ يحمل اسمَ المنتج والمتجر',
        /<title>شاي عالجمر — تاكي \| تاكي<\/title>/.test(r.html),
        (r.html.match(/<title>[^<]*<\/title>/) || [''])[0]);
    ck('ولم يبقَ العنوانُ العامّ', !/<title>TAKI — عروض اليوم<\/title>/.test(r.html));
    ck('وصفٌ خاصٌّ بالصفحة',
        /name="description" content="[^"]*شاي عالجمر[^"]*"/.test(r.html));
    ck('canonical يشير إلى العرض',
        r.html.includes(`<link rel="canonical" href="https://www.takisa.net/deal/${DEAL.id}">`));
    ck('og:image صورةُ العرض', /og:image" content="https:\/\/api\.takisa\.net\/x\.jpg"/.test(r.html));

    const ld = ldOf(r.html);
    ck('JSON-LD صالحٌ ومن نوع Product',
        ld.some(o => o['@type'] === 'Product' && o.name === 'شاي عالجمر'),
        JSON.stringify(ld.map(o => o['@type'])));
    ck('ويحمل السعرَ والعملة',
        ld.some(o => o.offers && o.offers.price === '2' && o.offers.priceCurrency === 'SAR'));
    ck('وتوفّرَه InStock',
        ld.some(o => o.offers && /InStock/.test(o.offers.availability)));

    ck('نصٌّ مرئيٌّ داخل #root الحقيقيّ',
        /<div id="root"><div id="taki-seo">[\s\S]*?<div id="taki-boot"/.test(r.html),
        '🪤 أوّلُ ظهورٍ لـ`<div id="root">` داخل تعليقٍ — الحقنُ هناك لا يراه أحد');
    const words = r.html.replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<[^>]+>/g, ' ').split(/\s+/).filter(w => w.length > 1).length;
    ck('الكلماتُ المرئيّةُ تجاوزت العشرين', words >= 20, `${words} كلمة (كانت ٧)`);
}

// ② البوّابة: لا فهرسةَ ما دام الكتالوجُ مغلقاً
{
    const off = await run({ kind: 'deal', id: DEAL.id, gate: false });
    ck('البوّابةُ مغلقة ⇒ noindex', /content="noindex, follow"/.test(off.html));
    const on = await run({ kind: 'deal', id: DEAL.id, gate: true });
    ck('والبوّابةُ مفتوحة ⇒ index', /content="index, follow/.test(on.html));
    const dead = await run({ kind: 'deal', id: DEAL.id, gate: true, deal: { ...DEAL, status: 'expired' } });
    ck('وعرضٌ غيرُ نشطٍ لا يُفهرَس ولو فُتحت', /content="noindex, follow"/.test(dead.html));
}

// ③ متجر
{
    const r = await run({ kind: 'store', id: 'st1', gate: true });
    ck('المتجر: عنوانٌ خاصٌّ به', /<title>تاكي — عروض اليوم \| تاكي<\/title>/.test(r.html));
    ck('و JSON-LD من نوع Store', ldOf(r.html).some(o => o['@type'] === 'Store'));
}

// ④ يفشل مفتوحاً
{
    const r = await run({ kind: 'deal', id: 'x', boom: true });
    ck('خطأُ القاعدة ⇒ 200 والقشرةُ كما هي', r.status === 200 && r.html.includes('<title>TAKI'), `status=${r.status}`);
    const miss = await run({ kind: 'deal', id: 'nope', gate: true, deal: null });
    ck('وعرضٌ غيرُ موجود ⇒ القشرةُ بلا حقن', miss.status === 200 && !/taki-seo/.test(miss.html));
}

// ⑤ لا تمويه، ولا ادّعاءَ سعرٍ، ولا هروبَ من الوسوم
{
    const src = fs.readFileSync(path.join(ROOT, 'api/page.js'), 'utf8');
    const code = src.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/^[ \t]*\/\/[^\n]*$/gm, '');
    ck('لا تفريعَ على User-Agent (لا تمويه)',
        !/user-?agent/i.test(code), 'التفريعُ على الزاحف هو تعريفُ التمويه');
    const r = await run({ kind: 'deal', id: DEAL.id, gate: true });
    const injected = (r.html.match(/<title>[\s\S]*?<\/title>|content="[^"]*"|<div id="taki-seo">[\s\S]*?<\/div>/g) || []).join(' ');
    ck('لا كلمةَ من عائلة التخفيض في الوسوم',
        !/تخفيض|خصم|مخفض|وفّر|بدلاً من|discount|save \d/i.test(injected));
    const evil = await run({ kind: 'deal', id: 'x', gate: true,
        deal: { ...DEAL, item_name: '</title><script>alert(1)</script>' } });
    ck('اسمٌ خبيثٌ يُهرَّب ولا يكسر الوسم',
        !/<\/title><script>/.test(evil.html) && /&lt;\/title&gt;/.test(evil.html));
}

console.log(`\n${fail ? '❌' : '✅'} ${pass} ناجحاً · ${fail} فاشلاً\n`);
process.exit(fail ? 1 : 0);
})();
