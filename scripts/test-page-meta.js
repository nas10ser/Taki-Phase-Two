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
/**
 * 🔴 **تُختبر القشرةُ المبنيّة لا المصدر.** Parcel يُصغّر `index.html` ويحذف
 *    علاماتِ الاقتباس (`<div id="root">` ⇐ `<div id=root>`)، وأوّلُ نسخةٍ من
 *    هذا الاختبار قرأت المصدرَ فمرّت ٢١/٢١ — ثمّ **حوّلت كلَّ صفحةِ عرضٍ على
 *    الإنتاج إلى الرئيسيّة**، لأن كلَّ `replace` لم يُصب شيئاً في البناء.
 * 🪤 وتُحاكى الصيغةُ المصغَّرةُ دائماً (بنزع الاقتباس) فلا تعتمد التغطيةُ على
 *    وجود `dist/` — ويُختبر الملفُّ المبنيُّ الحقيقيُّ أيضاً متى وُجد.
 */
const SRC_SHELL = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
/** محاكاةُ تصغير Parcel: نزعُ الاقتباس عن قيم السمات البسيطة. */
const minify = (h) => h.replace(/(\s[a-zA-Z-]+)="([^"\s<>]+)"/g, '$1=$2');
const DIST = path.join(ROOT, 'dist/index.html');
const BUILT = fs.existsSync(DIST) ? fs.readFileSync(DIST, 'utf8') : null;
let SHELL = BUILT || minify(SRC_SHELL);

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
        if (s.endsWith('/faq-schema.json')) return { ok: true, json: async () => ({
            '@context': 'https://schema.org', '@type': 'FAQPage',
            mainEntity: [{ '@type': 'Question', name: 'س', acceptedAnswer: { '@type': 'Answer', text: 'ج' } }] }) };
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

    // 🪤 والاقتباسُ اختياريّ (Parcel يحذفه)، والملخّصُ يجب أن يقع **بعد جذرِ
    //    التطبيق الحقيقيّ** مباشرةً — لا داخل التعليق الذي يذكر الجذرَ أيضاً.
    // 🪤 ويُشترط أن يقع الملخّصُ **بين الجذر وقشرةِ الإقلاع** — ذاك موضعُ
    //    التركيب الحقيقيّ. و`<div id=root>` وحده يرد أوّلاً **داخل تعليق**،
    //    وقد وقع الحقنُ هناك مرّتين (باقتباسٍ ثمّ بدونه بعد التصغير).
    ck('الملخّصُ بين الجذر وقشرةِ الإقلاع (لا داخل تعليق)',
        /<div\s+id=["']?root["']?\s*><div id="taki-seo">[\s\S]{0,1200}?<div\s+id=["']?taki-boot/.test(r.html),
        (r.html.match(/<div[^>]*id=["']?root[\s\S]{0,90}/) || [''])[0]);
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

// ⑥ الصفحاتُ الثابتة — تُفهرَس اليوم بلا بوّابة، وكانت كلُّها بعنوانٍ واحد
{
    const faq = await run({ kind: 'static', id: '/faq' });
    ck('الأسئلة: عنوانٌ خاصٌّ بها',
        /<title>الأسئلة الشائعة[^<]*<\/title>/.test(faq.html),
        (faq.html.match(/<title>[^<]*<\/title>/) || [''])[0]);
    ck('وتُفهرَس رغم إغلاق بوّابة الكتالوج', /content="index, follow/.test(faq.html));
    ck('ومعها مخطّطُ FAQPage',
        ldOf(faq.html).some(o => o['@type'] === 'FAQPage' && Array.isArray(o.mainEntity)));
    ck('canonical للصفحة نفسِها', faq.html.includes('href="https://www.takisa.net/faq"'));

    const about = await run({ kind: 'static', id: '/about' });
    ck('و«حولي» بعنوانٍ مختلفٍ عن الأسئلة',
        /<title>عن تاكي[^<]*<\/title>/.test(about.html));
    const terms = await run({ kind: 'static', id: '/terms' });
    ck('والشروطُ كذلك', /<title>الشروط والأحكام[^<]*<\/title>/.test(terms.html));
    ck('ولا عنوانَ عامٌّ باقٍ في أيٍّ منها',
        ![faq, about, terms].some(r => /<title>TAKI — عروض اليوم<\/title>/.test(r.html)));
    ck('ولا ملخّصَ مرئيّاً يُحقن فيها (نصُّها فيها أصلاً)',
        !/taki-seo/.test(faq.html));
    const bad = await run({ kind: 'static', id: '/nope' });
    ck('ومسارٌ غيرُ معروفٍ ⇒ القشرةُ كما هي', !/taki-seo/.test(bad.html) && bad.status === 200);
}

// ⑦ ومخطّطُ الأسئلة يُولَّد من المصدر لا من نسخةٍ ثانية
{
    const gen = fs.readFileSync(path.join(ROOT, 'scripts/build-faq-schema.js'), 'utf8');
    // 🪤 وشرطٌ **بنيويّ** لا نصّيّ: أوّلُ صياغةٍ لهذا الفحص أمسكت نصَّ رسالةِ
    //    الخطأ في المولّد نفسِه (عربيّةٌ طويلةٌ قرب `acceptedAnswer`) — وهو
    //    رابعُ وقوعٍ لفخّ «الحارسُ يقرأ كلامَه» في هذا المشروع.
    ck('مُولِّدُ المخطّط يقرأ `FAQ.tsx` ويبني من المستخرَج',
        /src\/pages\/legal\/FAQ\.tsx/.test(gen) && /mainEntity:\s*items\.map\(/.test(gen),
        'نسخةٌ ثانيةٌ من الأجوبة تنحرف فتَعِد قوقل بما ليس على الصفحة');
    const built = path.join(ROOT, 'dist/faq-schema.json');
    if (fs.existsSync(built)) {
        const d = JSON.parse(fs.readFileSync(built, 'utf8'));
        ck('والمُخرَجُ المبنيُّ صالحٌ وفيه أسئلة',
            d['@type'] === 'FAQPage' && d.mainEntity.length >= 5, `${d.mainEntity && d.mainEntity.length}`);
    }
}

// ⑧ 🔴 الصيغتان معاً: بالاقتباس وبدونه — وهو العيبُ الذي كسر الإنتاج
for (const [label, shell] of [['المصدر (باقتباس)', SRC_SHELL],
                              ['المصغَّر (بلا اقتباس)', minify(SRC_SHELL)],
                              ...(BUILT ? [['البناء الحقيقيّ', BUILT]] : [])]) {
    SHELL = shell;
    const r = await run({ kind: 'deal', id: DEAL.id, gate: true });
    ck(`[${label}] يردّ 200 لا تحويلاً`, r.status === 200, `status=${r.status}`);
    ck(`[${label}] العنوانُ استُبدل`, /شاي عالجمر/.test((r.html.match(/<title>[^<]*<\/title>/) || [''])[0]));
    ck(`[${label}] والوصفُ حُقن`, /content="[^"]*شاي عالجمر[^"]*"/.test(r.html));
    ck(`[${label}] والملخّصُ المرئيُّ ظهر`, /taki-seo/.test(r.html));
    ck(`[${label}] وcanonical موجود`, /rel="canonical" href="https:\/\/www\.takisa\.net\/deal\//.test(r.html));
}
SHELL = BUILT || minify(SRC_SHELL);
if (!BUILT) console.log('      ℹ️ لا `dist/index.html` — اختُبرت المحاكاةُ وحدها');

// ⑨ 🔴 **عاجزةٌ عن كسر الصفحة**: قشرةٌ غريبةُ الشكل ⇒ تُقدَّم كما هي بـ200،
//    لا تحويلاً. هذا هو بالضبط ما كسر الإنتاج في أوّل شحنة.
{
    const odd = '<!doctype html><html><head><title>X</title></head><body><div id=app></div></body></html>'.padEnd(600, ' ');
    SHELL = odd;
    const r = await run({ kind: 'deal', id: DEAL.id, gate: true });
    ck('قشرةٌ بلا مرساةِ جذر ⇒ 200 لا 302', r.status === 200, `status=${r.status}`);
    ck('وتُقدَّم صفحةٌ صالحة', /<html/.test(r.html) && r.html.length > 400);
    ck('والوسومُ تُلحق رغم غياب أصلها', /rel="canonical"/.test(r.html) && /شاي عالجمر/.test(r.html));
    SHELL = BUILT || minify(SRC_SHELL);
}

console.log(`\n${fail ? '❌' : '✅'} ${pass} ناجحاً · ${fail} فاشلاً\n`);
process.exit(fail ? 1 : 0);
})();
