#!/usr/bin/env node
/**
 * عنوانُ الصفحة ووصفُها بلغة القارئ، ولكلّ صفحةٍ عنوانُها (v17.41)
 * ══════════════════════════════════════════════════════
 * العنوانُ في لسان المتصفّح وبطاقةِ المشاركة كان عربيّاً لمن واجهتُه إنجليزيّة، ومسارٌ بلا عنوانٍ يخصّه يبقى عليه
 * عنوانُ الصفحة التي قبله. هنا تُشغَّل `seo.ts` نفسُها على رأسِ صفحةٍ صغيرٍ يُسأل عمّا كُتب فيه:
 *   ① كلُّ مسارٍ في التطبيق باللغتين، و`canonical` إلى نفسِه.
 *   ② صفحتا العرض والمتجر تكتبان فوقه، والخروجُ منهما يُعيد اللغةَ نفسَها.
 *   ③ وصفُ المتجر: مدينتُه من فروعه، ونبذتُه إن كتبها.
 * ولكلٍّ كسرتُه في آخر الملفّ. (و`check-canonical.js` يحرس من يناديها.)
 */
'use strict';
process.exitCode = 1;
const { read, makeLoader } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

const SEO = 'src/utils/seo.ts', CITIES = 'src/data/mock.ts', SITE = 'https://www.takisa.net';
const AR = /[\u0600-\u06FF]/;

/** رأسُ صفحة: وسومٌ تُضاف وتُقرأ بالمحدِّد الذي يكتبه الكود. */
const page = () => {
    const tags = [];
    const document = { title: '', documentElement: { lang: 'ar' }, head: {
        querySelector: (sel) => {
            const m = sel.match(/^(\w+)\[([\w:-]+)="([^"]+)"\]$/);
            if (!m) throw new Error(`محدِّدٌ لا يعرفه الاختبار: ${sel}`);
            return tags.find((t) => t.tag === m[1] && t.at[m[2]] === m[3]) || null;
        },
        appendChild: (el) => { tags.push(el); },
    }, createElement: (tag) => ({ tag, at: {}, setAttribute(k, v) { this.at[k] = v; }, getAttribute(k) { return this.at[k] ?? null; }, remove() { tags.splice(tags.indexOf(this), 1); } }) };
    const tag = (kind, key, value, of = 'content') => tags.filter((t) => t.tag === kind && t.at[key] === value).map((t) => t.at[of]).join('|');
    return { document, shown: () => ({
        title: document.title, og: tag('meta', 'property', 'og:title'), twitter: tag('meta', 'name', 'twitter:title'),
        description: tag('meta', 'name', 'description'), ogDescription: tag('meta', 'property', 'og:description'),
        canonical: tag('link', 'rel', 'canonical', 'href'), url: tag('meta', 'property', 'og:url'), image: tag('meta', 'property', 'og:image'),
    }) };
};
const open = (patched) => { const p = page(); return { ...p, seo: makeLoader({ patched, globals: { document: p.document } })(SEO) }; };

const ROUTES = [...new Set([...read('src/App.tsx').matchAll(/<Route\b[^>]*?\bpath="(\/[^"]*)"/g)].map((m) => m[1].replace(/:\w+/g, 'x1')))];
const OWN = /^\/(?:deal|store)\//;

const routeCases = (patched = {}) => {
    const { seo, shown } = open(patched);
    const bad = [], titles = { ar: new Map(), en: new Map() };
    const home = (isRTL) => { seo.applyRouteSeo('/', isRTL); return shown().title; };
    const homes = [home(true), home(false)];
    for (const route of ROUTES) {
        for (const isRTL of [true, false]) {
            seo.applyRouteSeo('/about', !isRTL);   // صفحةٌ قبلها بلغةٍ أخرى: لا يبقى منها شيء
            const before = shown().title;
            seo.applyRouteSeo(route, isRTL);
            const s = shown();
            const right = s.title && s.description && s.title === s.og && s.title === s.twitter && s.description === s.ogDescription
                && AR.test(s.title) === isRTL && AR.test(s.description) === isRTL
                && s.canonical === SITE + route && s.url === s.canonical && (s.title !== before || route === '/about');
            if (!right) bad.push(`${route} ${isRTL ? 'ar' : 'en'} ⇐ ${s.title} · ${s.canonical}`);
            else titles[isRTL ? 'ar' : 'en'].set(route, s.title);
        }
    }
    const named = [...titles.en].filter(([, t]) => t !== homes[1]);
    seo.applyRouteSeo('/terms/', false);
    return {
        all: ROUTES.length >= 20 && bad.length === 0, bad: bad.slice(0, 6).join('\n      '),
        own: named.length >= 12 && new Set(named.map(([, t]) => t)).size === named.length
            && [...titles.ar].filter(([, t]) => t !== homes[0]).map(([r]) => r).join() === named.map(([r]) => r).join(),
        slash: shown().canonical === `${SITE}/terms`,
    };
};

const pageCases = (patched = {}) => {
    const out = [true, false].map((isRTL) => {
        const { seo, shown } = open(patched);
        seo.applyRouteSeo('/', isRTL);
        const home = shown();
        const leave = seo.applyPageSeo({ title: 'قهوة — TAKI', description: 'وصف', path: '/deal/d1', image: 'https://x/1.jpg' }, isRTL);
        const on = shown();
        leave();
        const left = shown();
        seo.applyRouteSeo('/deals', isRTL);
        return { on: on.title === 'قهوة — TAKI' && on.canonical === `${SITE}/deal/d1` && on.image === 'https://x/1.jpg',
            left: left.title === home.title && left.canonical === `${SITE}/` && left.image === `${SITE}/og-image.png`, next: shown().title !== home.title };
    });
    return { on: out.every((x) => x.on), left: out.every((x) => x.left), next: out.every((x) => x.next) };
};

const storeCases = (patched = {}) => {
    const { seo } = open(patched);
    const { getCity, geoName } = makeLoader()(CITIES);
    const riyadh = [geoName(getCity('riyadh_city'), 'ar'), geoName(getCity('riyadh_city'), 'en')];
    const of = (extra, isRTL) => seo.storePageSeo({ id: 's1', name: 'Bloom', ...extra }, isRTL);
    const ar = of({ city: riyadh[0] }, true), en = of({ city: riyadh[1] }, false), no = [of({ city: geoName(getCity('nowhere'), 'ar') }, true), of({}, false)];
    return {
        city: riyadh.join('/') === 'الرياض/Riyadh' && / في الرياض /.test(ar.description) && / in Riyadh /.test(en.description),
        none: !/ في {2}| في و|undefined/.test(no[0].description) && /عروض Bloom واحجزها/.test(no[0].description) && /Bloom’s deals and book/.test(no[1].description),
        lang: AR.test(ar.title + ar.description) && !AR.test(en.title + en.description),
        bio: of({ bio: 'نبذتي', city: riyadh[1] }, false).description === 'نبذتي' && of({ bio: 'x'.repeat(900) }, true).description.length === 300,
        path: ar.path === '/store/s1',
    };
};

(async () => {
    console.log('\n① كلُّ مسار');
    const r = routeCases();
    check(`${ROUTES.length} مساراً باللغتين: عنوانٌ ووصفٌ بلغة القارئ، وبطاقةُ المشاركة مثلُهما، و\`canonical\` إلى نفسِه`, r.all, r.bad);
    check('ولكلّ صفحةٍ معروفةٍ عنوانٌ لا يتكرّر، بلغتيه معاً', r.own);
    check('وشرطةٌ في آخر العنوان لا تصنع صفحةً ثانية', r.slash);
    console.log('\n② صفحتا العرض والمتجر');
    const p = pageCases();
    check('تكتبان عنوانَهما وصورتَهما فوق عنوان المسار', p.on);
    check('والخروجُ يُعيد عنوانَ الموقع بلغة القارئ', p.left);
    check('والصفحةُ التالية تكتب عنوانَها', p.next);
    console.log('\n③ وصفُ المتجر');
    const s = storeCases();
    check('مدينتُه بلغة القارئ', s.city);
    check('ومن لا مدينةَ واحدةَ له لا تُذكر، ولا فراغَ مكانها', s.none);
    check('والإنجليزيُّ بلا حرفٍ عربيّ', s.lang);
    check('ونبذةُ التاجر تتقدّم، بسقفها', s.bio && s.path);

    console.log('\n🔨 كلُّ كسرةٍ تُسقط فحصَها');
    const breakOf = makeBreakOf(check);
    const src = read(SEO);
    const all = (x) => ({ ...routeCases({ [SEO]: x }), ...pageCases({ [SEO]: x }), ...storeCases({ [SEO]: x }) });
    if (ROUTES.some((x) => OWN.test(x)) === false) check('مسارا العرض والمتجر في التطبيق', false);
    for (const run of [
        breakOf('مسارٌ بلا عنوانٍ يُترك عليه السابق (كما كان)', src, `    setTexts((ROUTE_SEO[path] ?? ROUTE_SEO['/'])[isRTL ? 'ar' : 'en']);`, `    if (ROUTE_SEO[path]) setTexts(ROUTE_SEO[path][isRTL ? 'ar' : 'en']);`, all, ['all'], ['own', 'on', 'city']),
        breakOf('العنوانُ عربيٌّ دائماً (كما كان)', src, `(ROUTE_SEO[path] ?? ROUTE_SEO['/'])[isRTL ? 'ar' : 'en']`, `(ROUTE_SEO[path] ?? ROUTE_SEO['/']).ar`, all, ['all'], ['slash', 'on', 'city']),
        breakOf('الخروجُ يُعيد العربيّةَ للجميع', src, `        setTexts(ROUTE_SEO['/'][isRTL ? 'ar' : 'en']);\n        setCanonical(DEFAULTS.canonical);`, `        setTexts(ROUTE_SEO['/'].ar);\n        setCanonical(DEFAULTS.canonical);`, all, ['left'], ['all', 'on', 'next']),
        breakOf('الخروجُ يُبقي عنوانَ العرض', src, '        setCanonical(DEFAULTS.canonical);', '', all, ['left'], ['all', 'on']),
        breakOf('بطاقةُ المشاركة بلا العنوان الجديد', src, `    setPropMeta('og:title', t.title);`, '', all, ['all'], ['on', 'city']),
        breakOf('المدينةُ تُكتب ولو غابت', src, `const where = s.city ? (isRTL ? \` في \${s.city}\` : \` in \${s.city}\`) : '';`, `const where = isRTL ? \` في \${s.city}\` : \` in \${s.city}\`;`, all, ['none'], ['city', 'all']),
    ]) await run();
    console.log(`\n${fail ? '❌' : '✅'} ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})();
