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

/** القيم الأصلية من index.html — نعود إليها عند مغادرة الصفحة. */
const DEFAULTS = {
    title: 'TAKI — حجز التخفيضات الذكية في السعودية',
    description: 'TAKI - منصة حجوزات التخفيضات الذكية في المملكة العربية السعودية. احجز أفضل العروض في المولات والأسواق قبل الجميع.',
    canonical: `${SITE}/`,
    image: `${SITE}/og-image.png`,
};

export interface PageSeo {
    title: string;
    description: string;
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
const ROUTE_SEO: Record<string, { title: string; description: string }> = {
    '/': { title: DEFAULTS.title, description: DEFAULTS.description },
    '/deals': {
        title: 'كل العروض والتخفيضات — تاكي',
        description: 'تصفّح كل عروض وتخفيضات المحلات في السعودية: رتّب بأعلى خصم أو أقلّ سعر، وفلتر بالقسم والمدينة.',
    },
    '/nearby': {
        title: 'عروض قريبة منك على الخريطة — تاكي',
        description: 'شاهد المحلات القريبة منك على الخريطة واحجز عروضها، مع ساعات العمل وأرقام الفروع.',
    },
    '/seasonal': {
        title: 'عروض الموسم — تاكي',
        description: 'عروض وتخفيضات المواسم في السعودية مجمّعةً في صفحة واحدة.',
    },
    '/contests': {
        title: 'المسابقات والسحوبات — تاكي',
        description: 'شارك مجّاناً في مسابقات تاكي وسحوباتها، والنتائج تُعرض بهويّة مموّهة حفاظاً على خصوصية الفائزين.',
    },
    '/register': {
        title: 'إنشاء حساب — تاكي',
        description: 'أنشئ حسابك في تاكي مجّاناً واحجز عروض المحلات القريبة منك.',
    },
    '/about': {
        title: 'من نحن — تاكي',
        description: 'تاكي منصّة سعودية لحجز عروض وتخفيضات المحلات: تحجز من التطبيق وتستلم وتدفع في المحل.',
    },
    '/faq': {
        title: 'الأسئلة الشائعة — تاكي',
        description: 'إجابات عن الحجز والاستلام والدفع والإلغاء والاسترداد في تاكي.',
    },
    '/contact': {
        title: 'تواصل معنا — تاكي',
        description: 'تواصل مع فريق تاكي للاستفسارات والشكاوى ودعم التجّار.',
    },
    '/terms': {
        title: 'الشروط والأحكام — تاكي',
        description: 'الشروط والأحكام التي تحكم استخدام منصّة تاكي للمشترين والتجّار.',
    },
    '/privacy': {
        title: 'سياسة الخصوصية — تاكي',
        description: 'ما تجمعه تاكي من بيانات ولماذا ومع مَن تُشارَك، وكيف تطلب حذف حسابك.',
    },
    '/refund': {
        title: 'سياسة الاسترداد — تاكي',
        description: 'كيف يُطلب الاسترداد في تاكي، ودور المنصّة ودور التاجر في البتّ فيه.',
    },
    '/delete-account': {
        title: 'حذف الحساب — تاكي',
        description: 'كيف تحذف حسابك في تاكي وما الذي يُحذف ومتى.',
    },
    '/favorites': {
        title: 'مفضّلتي — تاكي',
        description: 'العروض التي حفظتها في تاكي.',
    },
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
 * 🪤 ولا يُمسّ العنوانُ والوصفُ لمسارٍ غير معروف (عرض · متجر): صاحبُ الصفحة
 *    يضبطهما بـ`applyPageSeo` بعد هذا المكوّن، فالكتابةُ هنا تدهسه ثمّ يعود.
 */
export const applyRouteSeo = (pathname: string) => {
    const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
    setCanonical(SITE + path);
    setPropMeta('og:url', SITE + path);
    const r = ROUTE_SEO[path];
    if (!r) return;
    document.title = r.title;
    setNamedMeta('description', r.description);
    setPropMeta('og:title', r.title);
    setPropMeta('og:description', r.description);
    setNamedMeta('twitter:title', r.title);
    setNamedMeta('twitter:description', r.description);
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

/**
 * يضبط عنوان الصفحة ووصفها ووسوم المشاركة، ويعيدها لأصلها عند الخروج.
 * يُستدعى داخل useEffect في الصفحة.
 */
export const applyPageSeo = (seo: PageSeo | null): (() => void) => {
    if (!seo) return () => {};

    const url = SITE + (seo.path.startsWith('/') ? seo.path : `/${seo.path}`);
    const img = seo.image || DEFAULTS.image;

    document.title = seo.title;
    setNamedMeta('description', seo.description);
    setCanonical(url);
    setPropMeta('og:title', seo.title);
    setPropMeta('og:description', seo.description);
    setPropMeta('og:url', url);
    setPropMeta('og:image', img);
    setNamedMeta('twitter:title', seo.title);
    setNamedMeta('twitter:description', seo.description);
    setNamedMeta('twitter:image', img);

    return () => {
        document.title = DEFAULTS.title;
        setNamedMeta('description', DEFAULTS.description);
        setCanonical(DEFAULTS.canonical);
        setPropMeta('og:title', DEFAULTS.title);
        setPropMeta('og:description', DEFAULTS.description);
        setPropMeta('og:url', DEFAULTS.canonical);
        setPropMeta('og:image', DEFAULTS.image);
        setNamedMeta('twitter:title', DEFAULTS.title);
        setNamedMeta('twitter:description', DEFAULTS.description);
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
                author: { '@type': 'Person', name: clean(r.userName, 60) || 'مشترٍ' },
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
