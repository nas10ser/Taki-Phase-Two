/**
 * seo.ts — العنوان والوصف والبيانات المهيكلة لكل صفحة (v13.94)
 * ---------------------------------------------------------------------------
 * الموقع تطبيق صفحة واحدة، فالعنوان والوصف في index.html ثابتان لكل المسارات.
 * جوجل يُنفّذ JavaScript ويقرأ ما نكتبه هنا، فتحصل كل صفحة عرض ومتجر على
 * عنوانها ووصفها وبياناتها المهيكلة الخاصة — وهذا ما يُظهر السعر والتوفّر
 * داخل نتيجة البحث نفسها بدل سطر نصّي عام.
 *
 * ⚠️ ما لا تفعله هذه الوحدة: زواحف محرّكات الإجابات (GPTBot وPerplexityBot)
 * لا تُنفّذ JavaScript غالباً، فلا ترى شيئاً من هذا. ما تراه هو كتلة
 * <noscript> الدلالية في index.html. لذلك الاثنان ضروريان معاً لا بديلان.
 */

import { pageIsEnglish, shownName } from './pageLang';

const SITE = 'https://www.takisa.net';

/** لا نترك وسماً مكرّراً خلفنا: كل وسم نكتبه يحمل هذه السمة فنعرف ملكيّتنا له. */
const OWNED = 'data-taki-seo';

const setMeta = (selector: string, create: () => HTMLElement, value: string) => {
    let el = document.head.querySelector<HTMLElement>(selector);
    if (!el) {
        el = create();
        el.setAttribute(OWNED, '1');
        document.head.appendChild(el);
    }
    return el;
};

const setNamedMeta = (name: string, content: string) => {
    const el = setMeta(`meta[name="${name}"]`, () => {
        const m = document.createElement('meta');
        m.setAttribute('name', name);
        return m;
    }, content);
    el.setAttribute('content', content);
};

const setPropMeta = (property: string, content: string) => {
    const el = setMeta(`meta[property="${property}"]`, () => {
        const m = document.createElement('meta');
        m.setAttribute('property', property);
        return m;
    }, content);
    el.setAttribute('content', content);
};

const setCanonical = (href: string) => {
    const el = setMeta('link[rel="canonical"]', () => {
        const l = document.createElement('link');
        l.setAttribute('rel', 'canonical');
        return l;
    }, href);
    el.setAttribute('href', href);
};

/** عنوانُ المتصفّح ووصفُ المشاركة بلغتي الواجهة: عنوانٌ واحدٌ للصفحة، ومن يستعمل الإنجليزيّة يقرأ لسانَها بها (v17.41). */
interface SeoText { title: string; description: string }
interface SeoTexts { ar: SeoText; en: SeoText }

/** القيم الأصلية من index.html — نعود إليها عند مغادرة الصفحة. */
const DEFAULTS = {
    canonical: `${SITE}/`,
    image: `${SITE}/og-image.png`,
};

export interface PageSeo extends SeoText {
    /** المسار فقط، مثل `/deal/abc` — يُبنى العنوان الكامل داخلياً. */
    path: string;
    image?: string;
}

/**
 * ROUTE_SEO — عنوانٌ ووصفٌ لكلّ مسارٍ ثابت.
 *
 * 🔴 **لماذا وُلد هذا (قِيس ٧ ديسمبر ٢٠٢٦):** `applyPageSeo` كان يناديه
 *    **مكوّنان فقط** (العرض والمتجر)، فثلاثةَ عشرَ مساراً — ومنها الصفحاتُ
 *    القانونيّةُ والأسئلةُ الشائعة — تتشارك عنوانَ الرئيسية ووصفَها حرفياً.
 *    وصفحتان بنفس العنوان والوصف عند قوقل **مرشّحتان للطيّ** في نتيجةٍ واحدة.
 */
const ROUTE_SEO: Record<string, SeoTexts> = {
    '/': {
        ar: { title: 'TAKI — عروض اليوم في السعودية', description: 'TAKI - منصة حجز عروض اليوم في المملكة العربية السعودية. احجز أفضل العروض في المولات والأسواق قبل الجميع.' },
        en: { title: 'TAKI — Today’s deals in Saudi Arabia', description: 'TAKI is the platform for booking today’s deals in Saudi Arabia. Reserve the best deals in malls and markets before everyone else.' },
    },
    '/deals': {
        ar: { title: 'كل عروض اليوم — تاكي', description: 'تصفّح كل عروض المحلات في السعودية: رتّب بالأكثر طلباً أو أقلّ سعر، وفلتر بالقسم والمدينة.' },
        en: { title: 'All of today’s deals — TAKI', description: 'Browse every store deal in Saudi Arabia: sort by most requested or lowest price, and filter by category and city.' },
    },
    '/nearby': {
        ar: { title: 'عروض قريبة منك على الخريطة — تاكي', description: 'شاهد المحلات القريبة منك على الخريطة واحجز عروضها، مع ساعات العمل وأرقام الفروع.' },
        en: { title: 'Deals near you on the map — TAKI', description: 'See the stores near you on the map and book their deals, with working hours and branch phone numbers.' },
    },
    '/seasonal': {
        ar: { title: 'عروض الموسم — تاكي', description: 'عروض المواسم في السعودية مجمّعةً في صفحة واحدة.' },
        en: { title: 'Season deals — TAKI', description: 'Seasonal deals in Saudi Arabia, gathered on one page.' },
    },
    '/contests': {
        ar: { title: 'المسابقات والسحوبات — تاكي', description: 'شارك مجّاناً في مسابقات تاكي وسحوباتها، والنتائج تُعرض بهويّة مموّهة حفاظاً على خصوصية الفائزين.' },
        en: { title: 'Contests and draws — TAKI', description: 'Enter TAKI contests and draws for free. Results are shown with masked identities to protect the winners’ privacy.' },
    },
    '/register': {
        ar: { title: 'إنشاء حساب — تاكي', description: 'أنشئ حسابك في تاكي مجّاناً واحجز عروض المحلات القريبة منك.' },
        en: { title: 'Create an account — TAKI', description: 'Create your free TAKI account and book deals from stores near you.' },
    },
    '/about': {
        ar: { title: 'من نحن — تاكي', description: 'تاكي منصّة سعودية لحجز عروض المحلات: تحجز من التطبيق وتستلم وتدفع في المحل.' },
        en: { title: 'About us — TAKI', description: 'TAKI is a Saudi platform for booking store deals: you book in the app, then collect and pay in the store.' },
    },
    '/faq': {
        ar: { title: 'الأسئلة الشائعة — تاكي', description: 'إجابات عن الحجز والاستلام والدفع والإلغاء والاسترداد في تاكي.' },
        en: { title: 'Frequently asked questions — TAKI', description: 'Answers about booking, pickup, payment, cancellation and refunds on TAKI.' },
    },
    '/contact': {
        ar: { title: 'تواصل معنا — تاكي', description: 'تواصل مع فريق تاكي للاستفسارات والشكاوى ودعم التجّار.' },
        en: { title: 'Contact us — TAKI', description: 'Contact the TAKI team for questions, complaints and merchant support.' },
    },
    '/terms': {
        ar: { title: 'الشروط والأحكام — تاكي', description: 'الشروط والأحكام التي تحكم استخدام منصّة تاكي للمشترين والتجّار.' },
        en: { title: 'Terms and conditions — TAKI', description: 'The terms and conditions that govern the use of TAKI by buyers and merchants.' },
    },
    '/privacy': {
        ar: { title: 'سياسة الخصوصية — تاكي', description: 'ما تجمعه تاكي من بيانات ولماذا ومع مَن تُشارَك، وكيف تطلب حذف حسابك.' },
        en: { title: 'Privacy policy — TAKI', description: 'What data TAKI collects, why, who it is shared with, and how to request deletion of your account.' },
    },
    '/refund': {
        ar: { title: 'سياسة الاسترداد — تاكي', description: 'كيف يُطلب الاسترداد في تاكي، ودور المنصّة ودور التاجر في البتّ فيه.' },
        en: { title: 'Refund policy — TAKI', description: 'How to request a refund on TAKI, and the roles of the platform and the merchant in deciding it.' },
    },
    '/delete-account': {
        ar: { title: 'حذف الحساب — تاكي', description: 'كيف تحذف حسابك في تاكي وما الذي يُحذف ومتى.' },
        en: { title: 'Delete your account — TAKI', description: 'How to delete your TAKI account, what is deleted and when.' },
    },
    '/favorites': {
        ar: { title: 'مفضّلتي — تاكي', description: 'العروض التي حفظتها في تاكي.' },
        en: { title: 'My favorites — TAKI', description: 'The deals you saved on TAKI.' },
    },
};

const setTexts = (t: SeoText) => {
    document.title = t.title;
    setNamedMeta('description', t.description);
    setPropMeta('og:title', t.title);
    setPropMeta('og:description', t.description);
    setNamedMeta('twitter:title', t.title);
    setNamedMeta('twitter:description', t.description);
};

/**
 * applyRouteSeo — يُنادى عند **كلّ** تغيّر مسار، من `App` لا من الصفحات.
 *
 * 🔴 **ويضبط `canonical` دائماً وذاتيَّ الإشارة.** والسببُ مقيسٌ لا نظريّ:
 *    كان `index.html` يحمل `<link rel="canonical" href="https://www.takisa.net/">`
 *    فيحوّله Parcel إلى `href=4f17003bd82aa371` (بصمةُ حزمة، بلا نطاق).
 *    وهو **نسبيّ**، فيُحلّ على كلّ مسارٍ إلى عنوانٍ آخر — وقِيس أثرُه في
 *    Search Console: صفحةٌ وهميّةٌ `/deal/4f17003bd82aa371` **لا وجود لها في
 *    القاعدة** صارت مفهرسة، وصفحاتُنا الحقيقيّةُ وُسمت «Alternate page with
 *    proper canonical tag». ⇒ أُسقط الوسمُ الثابت من `index.html` نهائياً
 *    (لا قيمةَ واحدةً تصحّ لكلّ المسارات في تطبيق صفحةٍ واحدة)، وصار يُكتب
 *    هنا من `location.pathname`.
 * 🪤 ومسارٌ بلا عنوانٍ يخصّه («طلباتي» · «حسابي» · عرضٌ لم يصل صفُّه بعد) يأخذ عنوانَ الرئيسية — كان
 *    يبقى عليه عنوانُ الصفحة السابقة. وصفحتا العرض والمتجر تكتبان فوقه بـ`applyPageSeo`: `RouteSeo`
 *    قبلهما في الشجرة، فأثرُه يسبق أثرَهما في كلّ تركيبٍ وعند كلّ تبديل لغة.
 */
export const applyRouteSeo = (pathname: string, isRTL: boolean) => {
    const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
    setCanonical(SITE + path);
    setPropMeta('og:url', SITE + path);
    setTexts((ROUTE_SEO[path] ?? ROUTE_SEO['/'])[isRTL ? 'ar' : 'en']);
};

/**
 * noindex — صفحةٌ لا وجودَ لها يجب ألّا تدخل الفهرس.
 *
 * 🔴 ولهذا سببٌ مقيس: تطبيقُ الصفحة الواحدة يردّ **٢٠٠ لكلّ مسار** (قاعدةُ
 *    التوجيه في `vercel.json`)، فعرضٌ محذوفٌ أو معرّفٌ مخترَع يبدو صفحةً
 *    سليمة. والوسمُ هو الإشارةُ الوحيدةُ المتاحةُ لنا بلا خادمٍ يردّ ٤٠٤.
 */
export const applyNoIndex = (on: boolean): (() => void) => {
    const el = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (on) {
        if (!el) {
            const m = document.createElement('meta');
            m.setAttribute('name', 'robots');
            m.setAttribute('content', 'noindex, follow');
            m.setAttribute(OWNED, '1');
            document.head.appendChild(m);
        } else {
            el.setAttribute('content', 'noindex, follow');
        }
    } else if (el) {
        el.remove();
    }
    return () => { document.head.querySelector('meta[name="robots"]')?.remove(); };
};

/** عنوانُ صفحة المتجر ووصفُها بلغة القارئ — ونبذةٌ كتبها التاجرُ تتقدّم على الوصف الجاهز. */
export const storePageSeo = (s: { id: string; name: string; bio?: string | null; city?: string; image?: string }, isRTL: boolean): PageSeo => {
    const where = s.city ? (isRTL ? ` في ${s.city}` : ` in ${s.city}`) : '';
    return {
        title: isRTL ? `${s.name} — العروض | TAKI` : `${s.name} — Deals | TAKI`,
        description: (s.bio || (isRTL
            ? `تصفّح عروض ${s.name}${where} واحجزها عبر تاكي. احجز الآن واستلم من المتجر وادفع عند الاستلام.`
            : `Browse ${s.name}’s deals${where} and book them on TAKI. Reserve now, collect in store, pay on pickup.`)).slice(0, 300),
        path: `/store/${s.id}`,
        image: s.image,
    };
};

/**
 * يضبط عنوان الصفحة ووصفها ووسوم المشاركة، ويعيدها لأصلها عند الخروج.
 * يُستدعى داخل useEffect في الصفحة.
 */
export const applyPageSeo = (seo: PageSeo | null, isRTL: boolean): (() => void) => {
    if (!seo) return () => {};

    const url = SITE + (seo.path.startsWith('/') ? seo.path : `/${seo.path}`);
    const img = seo.image || DEFAULTS.image;

    setTexts(seo);
    setCanonical(url);
    setPropMeta('og:url', url);
    setPropMeta('og:image', img);
    setNamedMeta('twitter:image', img);

    return () => {
        setTexts(ROUTE_SEO['/'][isRTL ? 'ar' : 'en']);
        setCanonical(DEFAULTS.canonical);
        setPropMeta('og:url', DEFAULTS.canonical);
        setPropMeta('og:image', DEFAULTS.image);
        setNamedMeta('twitter:image', DEFAULTS.image);
    };
};

/**
 * يحقن كتلة JSON-LD خاصة بالصفحة ويزيلها عند الخروج.
 * المعرّف يمنع التكرار حين تعيد React التركيب مرتين (StrictMode).
 */
export const applyJsonLd = (id: string, data: unknown | null): (() => void) => {
    const elId = `taki-jsonld-${id}`;
    document.getElementById(elId)?.remove();
    if (!data) return () => { document.getElementById(elId)?.remove(); };

    const s = document.createElement('script');
    s.type = 'application/ld+json';
    s.id = elId;
    // JSON.stringify يهرّب المحارف الخاصة، لكن `</script>` داخل نصّ وصفٍ
    // كتبه تاجر سيُنهي الوسم مبكراً — نغلق هذا الباب صراحةً.
    s.textContent = JSON.stringify(data).replace(/</g, '\\u003c');
    document.head.appendChild(s);

    return () => { document.getElementById(elId)?.remove(); };
};

const clean = (s: unknown, max = 300): string =>
    String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export interface DealSeoInput {
    id: string;
    itemName: string;
    description?: string;
    images?: string[];
    discountedPrice: number;
    originalPrice?: number;
    shopName?: string;
    storeId?: string;
    city?: string;
    category?: string;
    quantity?: number | 'unlimited';
    expiryDate?: string;
    /** تقييماتُ هذا العرض **وحده** — من `ratings.deal_id` لا من تقييمات المتجر. */
    ratings?: Array<{ score: number; userName?: string; comment?: string; createdAt?: string }>;
}

/** بيانات مهيكلة لصفحة عرض: نوع Product مع Offer — يُظهر السعر في نتيجة البحث. */
export const dealJsonLd = (d: DealSeoInput) => {
    const inStock = d.quantity === 'unlimited' || (typeof d.quantity === 'number' && d.quantity > 0);
    const node: Record<string, unknown> = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: clean(d.itemName, 120),
        description: clean(d.description || d.itemName, 500),
        sku: d.id,
        url: `${SITE}/deal/${d.id}`,
        offers: {
            '@type': 'Offer',
            url: `${SITE}/deal/${d.id}`,
            price: Number(d.discountedPrice) || 0,
            priceCurrency: 'SAR',
            availability: inStock
                ? 'https://schema.org/InStock'
                : 'https://schema.org/OutOfStock',
            // نية الشراء في تاكي «احجز ثم استلم من المتجر» — وschema.org يسمّيها
            // هكذا بالضبط، فلا نصفها شحناً ولا شراءً إلكترونياً.
            availableDeliveryMethod: 'https://schema.org/OnSitePickup',
            ...(d.expiryDate ? { priceValidUntil: d.expiryDate } : {}),
            ...(d.shopName ? { seller: { '@type': 'Organization', name: clean(d.shopName, 100) } } : {}),
        },
    };
    const imgs = (d.images || []).filter(Boolean).slice(0, 5);
    if (imgs.length) node.image = imgs;
    if (d.category) node.category = clean(d.category, 60);
    if (d.shopName) node.brand = { '@type': 'Brand', name: clean(d.shopName, 100) };

    // ── التقييم: يُكتب **فقط** إن وُجد تقييمٌ حقيقيّ لهذا العرض ────────────
    // 🔴 وهذا شرطٌ لا تجميل. Search Console طلبت `aggregateRating` و`review`
    //    (مقتطفاتُ المنتج، ٢٢ أكتوبر ٢٠٢٦)، والإغراءُ أن يُحشى الحقلُ بتقييم
    //    **المتجر** — وهو كذبٌ على قوقل وعلى المشتري، وعقوبتُه إجراءٌ يدويّ.
    //    وجدولُ `ratings` يحمل `deal_id` و`store_id` معاً، فالتقييمُ لهذا
    //    العرض بعينه متاحٌ صادقاً. وحين لا تقييم: يُحذف الحقلُ ولا يُختلق.
    const rs = (d.ratings || []).filter(r => Number.isFinite(Number(r?.score)));
    if (rs.length) {
        const sum = rs.reduce((a, r) => a + Number(r.score), 0);
        node.aggregateRating = {
            '@type': 'AggregateRating',
            ratingValue: Math.round((sum / rs.length) * 10) / 10,
            reviewCount: rs.length,
            bestRating: 5,
            worstRating: 1,
        };
        const withText = rs.filter(r => clean(r.comment, 1).length > 0).slice(0, 5);
        if (withText.length) {
            node.review = withText.map(r => ({
                '@type': 'Review',
                reviewRating: { '@type': 'Rating', ratingValue: Number(r.score), bestRating: 5, worstRating: 1 },
                author: { '@type': 'Person', name: clean(shownName(r.userName, !pageIsEnglish()), 60) },
                reviewBody: clean(r.comment, 500),
                ...(r.createdAt ? { datePublished: String(r.createdAt).slice(0, 10) } : {}),
            }));
        }
    }
    return node;
};

export interface StoreSeoInput {
    id: string;
    shop?: string;
    name?: string;
    bio?: string;
    avatarUrl?: string;
    city?: string;
    lat?: number;
    lng?: number;
}

/** بيانات مهيكلة لصفحة متجر: LocalBusiness — يخدم البحث المحلّي والخرائط. */
export const storeJsonLd = (s: StoreSeoInput) => {
    const name = clean(s.shop || s.name || '', 100);
    if (!name) return null;
    const node: Record<string, unknown> = {
        '@context': 'https://schema.org',
        '@type': 'LocalBusiness',
        name,
        url: `${SITE}/store/${s.id}`,
        ...(s.bio ? { description: clean(s.bio, 500) } : {}),
        ...(s.avatarUrl ? { image: s.avatarUrl } : {}),
        address: {
            '@type': 'PostalAddress',
            addressCountry: 'SA',
            ...(s.city ? { addressLocality: clean(s.city, 60) } : {}),
        },
    };
    if (typeof s.lat === 'number' && typeof s.lng === 'number') {
        node.geo = { '@type': 'GeoCoordinates', latitude: s.lat, longitude: s.lng };
    }
    return node;
};

/** مسار التنقّل — يُظهر في جوجل فتات الطريق بدل عنوان URL خام. */
export const breadcrumbJsonLd = (items: Array<{ name: string; path: string }>) => ({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: clean(it.name, 100),
        item: SITE + it.path,
    })),
});
