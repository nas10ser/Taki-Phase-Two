// ============================================================================
// صفحةٌ لكلِّ عرضٍ ومتجر — /deal/:id و /store/:id
// ----------------------------------------------------------------------------
// 🔴 **العيبُ الذي تعالجه، مقيسٌ لا مفترَض** (١٤ ديسمبر ٢٠٢٦):
//    `curl` بهويّة Googlebot وGPTBot وPerplexityBot وbingbot على أيّ رابط في
//    `takisa.net` يُعيد **نفس الـ١٨٬٢٠٩ بايت حرفياً** — صفحةُ عرضٍ وصفحةُ
//    الرئيسيّة متطابقتان بـ`cmp`. وفيها **سبعُ كلماتٍ مرئيّة** وعنوانٌ واحد
//    «TAKI — عروض اليوم» لكلّ رابطٍ في الموقع.
//    وذلك لأن الموقع تطبيقُ صفحةٍ واحدة يُركَّب في المتصفّح: الزاحفُ يأخذ
//    القشرةَ قبل أن يعمل أيُّ جافاسكربت.
//    · **زواحفُ الذكاء الاصطناعي لا تُشغّل جافاسكربت إطلاقاً** ⇒ فـ`robots.txt`
//      يسمح لـGPTBot ولا شيءَ عنده ليقرأه. السماحُ بلا محتوىً لا يفعل شيئاً.
//    · وبينغ وياندكس يُركّبان بالكاد ⇒ وبينغ هو بوّابةُ بحثِ ChatGPT.
//    · وقوقل يُركّب، لكنّ **عنواناً واحداً لكلّ الروابط** يجعلها متكرّرةً عنده.
//   ⇒ أيُّ عملٍ في الأرشفة الفوريّة أو البيانات المنظَّمة أو «الإجابة المباشرة»
//     **لا أثرَ له قبل هذا**: لا يُفهرَس ما لا يُقرأ.
//
// 🪤 **وليست تمويهاً (Cloaking)**: الصفحةُ المحقونة تُقدَّم **للجميع** — للزائر
//    وللزاحف سواء — وما فيها هو نفسُ ما يراه الزائر بعد التركيب. والتمويهُ
//    هو اختلافُ ما يُقدَّم بينهما، وهو ما نتجنّبه عمداً بعدم التفريع على
//    `User-Agent` إطلاقاً.
//
// 🪤 **ويفشل مفتوحاً**: أيُّ خطأٍ — قاعدةٌ لا تردّ، صفٌّ غائب، JSON فاسد —
//    يُعيد القشرةَ كما هي. صفحةٌ بلا وسومٍ خيرٌ من 500 على رابطٍ يشاركه عميل.
//
// 🔴 **وبوّابةُ الكتالوج نفسُها** التي تحكم `sitemap.xml`: ما دامت مغلقةً
//    فصفحاتُ العروض والمتاجر تحمل `noindex`. العروضُ الحيّةُ اليوم بياناتُ
//    تجربة («Hbdd» · «منتج تجريبي»)، وما يدخل الفهرسَ يبقى فيه بعد مسحه.
//    والوسومُ الاجتماعيّة تُحقَن **دائماً**: مشاركةُ رابطٍ في واتساب تستفيد
//    منها اليوم، وهي لا تُفهرِس شيئاً.
//
// ⚠️ ولا تُقرأ إلّا بياناتٌ عامّةٌ يراها الزائر أصلاً (مفتاح anon + RLS)،
//    والمتاجرُ من العرض العام `sellers_public` لا من `users`.
// 🔴 ولا كلمةَ من عائلة «خصم/تخفيض/وفّر» ولا سعرٌ سابقٌ في أيّ وسم (قاعدة ١١).
// ============================================================================

const SITE = 'https://www.takisa.net';
const CATALOGUE_KEY = 'sitemap_catalogue_enabled';
const FALLBACK_IMG = `${SITE}/og-image.png`;

const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** نصٌّ نظيفٌ للوسوم: بلا أسطرٍ ولا مسافاتٍ زائدة، ومقصوصٌ بحدّ. */
const trim = (s, max) => {
    const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return t.length <= max ? t : t.slice(0, max - 1).trimEnd() + '…';
};

const restGet = async (base, key, path) => {
    const r = await fetch(`${base}/rest/v1/${path}`, {
        headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' },
    });
    if (!r.ok) throw new Error(`supabase ${r.status}`);
    return r.json();
};

/** مدينةٌ بالعربيّة حيث نعرفها — القاعدةُ تخزّنها لاتينيّةً («dammam»). */
const CITY_AR = {
    riyadh: 'الرياض', jeddah: 'جدة', dammam: 'الدمام', khobar: 'الخبر',
    makkah: 'مكة المكرمة', madinah: 'المدينة المنورة', taif: 'الطائف',
    abha: 'أبها', tabuk: 'تبوك', buraidah: 'بريدة', hail: 'حائل',
    najran: 'نجران', jazan: 'جازان', qatif: 'القطيف', jubail: 'الجبيل',
    yanbu: 'ينبع', khamis: 'خميس مشيط', hofuf: 'الهفوف',
};
const cityAr = (c) => CITY_AR[String(c || '').toLowerCase().trim()] || c || '';

/** صورةٌ مطلقةٌ صالحةٌ للمشاركة، أو البديل. */
const firstImage = (images) => {
    const u = Array.isArray(images) ? images.find(x => typeof x === 'string' && /^https?:\/\//.test(x)) : null;
    return u || FALLBACK_IMG;
};

// ── بناءُ الوسوم لعرض ────────────────────────────────────────────────────
function dealMeta(d, store) {
    const city = cityAr(d.city);
    const shop = trim(d.shop_name || (store && (store.shop || store.name)) || 'متجر', 60);
    const name = trim(d.item_name || 'عرض', 70);
    const price = Number(d.discounted_price);
    const priceTxt = Number.isFinite(price) && price > 0 ? `${price} ر.س` : '';
    const bits = [shop, city, priceTxt].filter(Boolean).join(' · ');
    const desc = trim(d.description || '', 110);

    return {
        url: `${SITE}/deal/${encodeURIComponent(d.id)}`,
        title: `${name} — ${shop} | تاكي`,
        description: trim(
            `${name} من ${shop}${city ? ` في ${city}` : ''}${priceTxt ? ` — ${priceTxt}` : ''}. ` +
            `${desc ? desc + ' ' : ''}احجزه الآن عبر تاكي واستلمه من المتجر.`, 160),
        image: firstImage(d.images),
        // سطورٌ مقروءةٌ للزاحف وللقارئ — وهي نفسُها ما يعرضه التطبيق بعد التركيب.
        lines: [
            ['المنتج', name], ['المتجر', shop], ['المدينة', city],
            ['السعر', priceTxt], ['الحالة', d.status === 'active' ? 'متاح للحجز' : 'غير متاح'],
        ].filter(([, v]) => v),
        jsonld: {
            '@context': 'https://schema.org', '@type': 'Product',
            name, description: trim(d.description || `${name} من ${shop}`, 300),
            image: firstImage(d.images), category: d.category || undefined,
            brand: { '@type': 'Brand', name: shop },
            offers: {
                '@type': 'Offer', url: `${SITE}/deal/${encodeURIComponent(d.id)}`,
                priceCurrency: 'SAR',
                ...(Number.isFinite(price) && price > 0 ? { price: String(price) } : {}),
                availability: d.status === 'active'
                    ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
                areaServed: city || undefined,
                seller: { '@type': 'Organization', name: shop },
            },
        },
        bits,
    };
}

// ── بناءُ الوسوم لمتجر ───────────────────────────────────────────────────
function storeMeta(s) {
    const shop = trim(s.shop || s.name || 'متجر', 70);
    const bio = trim(s.bio || '', 120);
    return {
        url: `${SITE}/store/${encodeURIComponent(s.id)}`,
        title: `${shop} — عروض اليوم | تاكي`,
        description: trim(`${shop} على تاكي. ${bio ? bio + ' ' : ''}تصفّح عروضه واحجز ما يناسبك واستلمه من المتجر.`, 160),
        image: (typeof s.avatar_url === 'string' && /^https?:\/\//.test(s.avatar_url)) ? s.avatar_url : FALLBACK_IMG,
        lines: [['المتجر', shop], ['عن المتجر', bio]].filter(([, v]) => v),
        jsonld: {
            '@context': 'https://schema.org', '@type': 'Store',
            name: shop, description: bio || `${shop} على منصّة تاكي`,
            url: `${SITE}/store/${encodeURIComponent(s.id)}`,
            ...(s.lat && s.lng ? { geo: { '@type': 'GeoCoordinates', latitude: s.lat, longitude: s.lng } } : {}),
            address: { '@type': 'PostalAddress', addressCountry: 'SA' },
        },
        bits: shop,
    };
}

/** يحقن الوسومَ في القشرة. لا يُضاف وسمٌ مكرّر: القديمُ يُستبدل لا يُلحق. */
function inject(shell, m, indexable) {
    const head =
        `<link rel="canonical" href="${esc(m.url)}">\n` +
        `<meta name="robots" content="${indexable ? 'index, follow, max-image-preview:large' : 'noindex, follow'}">\n` +
        `<meta property="og:url" content="${esc(m.url)}">\n` +
        `<meta property="og:type" content="website">\n` +
        `<script type="application/ld+json">${JSON.stringify(m.jsonld).replace(/</g, '\\u003c')}</script>\n`;

    let out = shell
        .replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(m.title)}</title>`)
        .replace(/<meta name="description" content="[^"]*">/i, `<meta name="description" content="${esc(m.description)}">`)
        .replace(/<meta property="og:title" content="[^"]*">/i, `<meta property="og:title" content="${esc(m.title)}">`)
        .replace(/<meta property="og:description" content="[^"]*">/i, `<meta property="og:description" content="${esc(m.description)}">`)
        .replace(/<meta property="og:image" content="[^"]*">/i, `<meta property="og:image" content="${esc(m.image)}">`)
        .replace(/<meta name="twitter:title" content="[^"]*">/i, `<meta name="twitter:title" content="${esc(m.title)}">`)
        .replace(/<meta name="twitter:description" content="[^"]*">/i, `<meta name="twitter:description" content="${esc(m.description)}">`)
        .replace(/<meta name="twitter:image" content="[^"]*">/i, `<meta name="twitter:image" content="${esc(m.image)}">`)
        .replace('</head>', head + '</head>');

    // 🪤 ويُحقن داخل `#root`: React يستبدل أبناءَه كلَّهم عند التركيب فيختفي
    //    وحده بلا وميضٍ ولا طبقةٍ ثانيةٍ تُدار. وهو نفسُ ما تعرضه الشاشة.
    const summary =
        `<div id="taki-seo"><h1>${esc(m.title)}</h1>` +
        `<p>${esc(m.description)}</p><dl>` +
        m.lines.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('') +
        `</dl></div>`;
    // 🪤 ومرساةٌ **فريدة** لا `<div id="root">` وحده: ذاك يظهر أوّلَ مرّةٍ
    //    داخل **تعليقٍ** في `index.html` يشرح الحالةَ القديمة، فكان الملخّصُ
    //    يُحقن داخل التعليق — لا يراه زاحفٌ ولا إنسان، ويُفسد التعليق.
    //    (أمسكه عدُّ الكلمات في `test-page-meta.js`، لا العينُ المجرّدة.)
    //    وإن لم تُوجد المرساةُ لا يُحقن شيءٌ أصلاً — فشلٌ مغلقٌ على الحقن
    //    وحده، والقشرةُ تُقدَّم كاملةً كما هي.
    const ANCHOR = '<div id="root"><div id="taki-boot"';
    if (out.includes(ANCHOR)) {
        out = out.replace(ANCHOR, `<div id="root">${summary}<div id="taki-boot"`);
    }
    return out;
}

module.exports = async (req, res) => {
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'www.takisa.net';
    const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0];
    let shell = '';
    try {
        const r = await fetch(`${proto}://${host}/index.html`);
        shell = await r.text();
        if (!r.ok || !/<div id="root">/.test(shell)) throw new Error('shell');
    } catch {
        // بلا قشرةٍ لا شيءَ نفعله — نترك التوجيهَ الافتراضيَّ يعمل.
        res.statusCode = 302;
        res.setHeader('Location', '/');
        return res.end();
    }

    const send = (html, cache) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', cache);
        res.statusCode = 200;
        res.end(html);
    };

    try {
        const url = new URL(req.url, `${proto}://${host}`);
        const kind = url.searchParams.get('kind');
        const id = url.searchParams.get('id');
        const base = process.env.SUPABASE_URL;
        const key = process.env.SUPABASE_ANON_KEY;
        if (!kind || !id || !base || !key) return send(shell, 'public, max-age=0, s-maxage=60');

        // البوّابةُ نفسُها التي تحكم الخريطة. `=== true` لا `!== false`.
        let indexable = false;
        try {
            const g = await restGet(base, key, `platform_settings?select=value&key=eq.${CATALOGUE_KEY}&limit=1`);
            indexable = Array.isArray(g) && g.length === 1 && g[0].value === true;
        } catch { indexable = false; }

        let m = null;
        if (kind === 'deal') {
            const rows = await restGet(base, key,
                'deals?select=id,item_name,shop_name,store_id,description,discounted_price,images,city,status,category'
                + `&id=eq.${encodeURIComponent(id)}&limit=1`);
            if (Array.isArray(rows) && rows[0]) {
                let store = null;
                try {
                    const s = await restGet(base, key,
                        `sellers_public?select=id,name,shop&id=eq.${encodeURIComponent(rows[0].store_id)}&limit=1`);
                    store = Array.isArray(s) ? s[0] : null;
                } catch { /* الاسمُ المجمَّد على العرض يكفي */ }
                m = dealMeta(rows[0], store);
                // عرضٌ غيرُ نشطٍ لا يُفهرَس — صفحةٌ تقول «غير متاح» محتوىً رقيق.
                if (rows[0].status !== 'active') indexable = false;
            }
        } else if (kind === 'store') {
            const rows = await restGet(base, key,
                `sellers_public?select=id,name,shop,bio,avatar_url,lat,lng&id=eq.${encodeURIComponent(id)}&limit=1`);
            if (Array.isArray(rows) && rows[0]) m = storeMeta(rows[0]);
        }

        if (!m) return send(shell, 'public, max-age=0, s-maxage=60');
        return send(inject(shell, m, indexable),
            'public, max-age=0, s-maxage=300, stale-while-revalidate=3600');
    } catch {
        return send(shell, 'public, max-age=0, s-maxage=60');
    }
};
