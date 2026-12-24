#!/usr/bin/env node
/**
 * «خدمات التوصيل تم الغاءها من حساب الادمن والمفترض ان لا تظهر للعامه ولكن لا زالت
 *  ظاهره» (ناصر، ٢١ ديسمبر ٢٠٢٦) — v17.38
 * ════════════════════════════════════════════════════════════════════
 * القاعدةُ تمنع طلبَ التوصيل منذ v14.39 حين يوقفه المدير؛ والعيبُ كان فيما **يُعرض**:
 * الشروطُ والأسئلةُ والخصوصيّةُ و«حسابي» ولوحةُ التاجر تصف خدمةً ملغاة. فيُقاس هنا
 * المعروضُ نفسُه — بتشغيل المكوّنات كما تُشحن — لا وجودُ الشرط في المصدر:
 *   ① المفتاحُ يُقرأ كما تقرؤه القاعدة، ومطفأٌ حتى يُعرف، وفي مواضعه الثلاثة
 *      (قائمةُ الجلب · الفرع · قائمةُ السماح في RLS — نسيانُ الثالث يعود بلا خطأ).
 *   ② الصفحاتُ القانونيّة: موقوفٌ ⇒ لا كلمةَ عنه (عربيّ وإنجليزيّ)، ومشغَّلٌ ⇒ تعود.
 *   ③ البطاقات: دفترُ العناوين · دعوةُ الإشعارات · مهلةُ الحجز · حالةُ التوصيل.
 *   ④ ما يُبنى بلا إعداداتٍ حيّة (index.html · api/page.js · مخطّطُ الأسئلة) بلا ذكرٍ له.
 *   ⑤ وكلُّ جملةٍ في المصدر تذكر التوصيلَ داخلَ شرطٍ يخصّه، أو في ملفٍّ لا يُرسم إلّا به.
 *   ⑥ وقائمةُ التاجر في البوتين.
 * 🪤 «لا يظهر» يُسبق بـ«يظهر حين يُشغَّل»: وإلّا مرّ الفحصُ وهو لا يرى الصفحةَ أصلاً.
 * 🪤 ولكلّ فحصٍ كسرتُه في آخر الملفّ — تُعيد العيبَ نفسَه فيسقط هو.
 */
process.exitCode = 1;
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { makeReact } = require('./lib/miniReact');
const { makeBreakOf } = require('./lib/breakOf');

const ROOT = path.resolve(__dirname, '..');
const ts = require(path.join(ROOT, 'node_modules', 'typescript'));
const React = require(path.join(ROOT, 'node_modules', 'react'));
const { renderToStaticMarkup } = require(path.join(ROOT, 'node_modules', 'react-dom', 'server'));
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

/** كلُّ ما يُسمّي الخدمةَ أو صاحبَها. و«التسليم» ليس منها: تسليمُ التاجر للمشتري في متجره. */
const WORDS = /توصيل|مندوب|\bdeliver(?:y|ies|ed|s|ing|able)?\b|\bcouriers?\b/i;

// ── تشغيلُ المكوّنات كما تُشحن ────────────────────────────────────────────
const world = { language: 'ar', settings: null, addresses: [], addressError: null, push: 'off', policies: null, block: null };
const supabase = {
    from: (table) => {
        const answer = () => (table === 'user_addresses'
            ? { data: world.addressError ? null : world.addresses, error: world.addressError }
            : { data: world.block, error: null });
        const q = { select: () => q, eq: () => q, order: () => q, in: () => q, maybeSingle: async () => answer(), then: (ok, no) => Promise.resolve(answer()).then(ok, no) };
        return q;
    },
};
const nothing = () => null;
const link = (p) => React.createElement('a', { href: p.to }, p.children);
/** بدائلُ ما لا يخصّ السؤال — بآخر المسار، فالاستيرادُ يُكتب بأعماقٍ مختلفة. */
const STUBS = {
    'react': React,
    'react-router-dom': { Link: link, NavLink: link, useHistory: () => ({ push: () => {}, goBack: () => {} }), useLocation: () => ({ pathname: '/', search: '', hash: '' }) },
    'react-leaflet': { MapContainer: nothing, TileLayer: nothing, Marker: nothing, Circle: nothing, useMap: () => null },
    'leaflet': { __esModule: true, default: { divIcon: () => ({}), icon: () => ({}) } },
    'context/AppContext': { useApp: () => ({
        user: { id: 'u-test' }, language: world.language, platformSettings: world.settings, liveLocation: null,
        updateProfile: async () => true, customAlert: async () => {}, customConfirm: async () => true,
    }) },
    'services/supabaseClient': { supabase },
    'services/pushService': { pushService: { status: async () => world.push, enable: async () => ({ ok: true }), disable: async () => {} } },
    'repositories/refundRepository': { refundRepository: { storePolicies: async () => world.policies, setBookingHolds: async () => ({ ok: true }) } },
    'components/OperatorIdentityBlock': { __esModule: true, default: nothing },
    'components/AnalyticsToggleRow': { __esModule: true, default: nothing },
    './MapAutoResize': { __esModule: true, default: nothing },
    'data/operatorIdentity': { useOperatorIdentity: () => ({ legalName: '', vatNumber: '', crNumber: '', emails: {} }) },
    'utils/leafletSetup': { TAKI_TILE_URL: '', TAKI_TILE_ATTRIBUTION: '', TAKI_TILE_MAX_ZOOM: 19 },
    'utils/reverseGeocode': { reverseGeocode: async () => null },
};
const stubOf = (id) => {
    const k = Object.keys(STUBS).find((s) => id === s || id.replace(/^(\.\.?\/)+/, '') === s);
    return k ? STUBS[k] : null;
};
const compiled = new Map();
const compile = (file, src) => {
    const key = `${file}\n${src}`;
    if (!compiled.has(key)) {
        compiled.set(key, ts.transpileModule(src, {
            fileName: file,
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true },
        }).outputText);
    }
    return compiled.get(key);
};
/** مُحمِّلٌ جديدٌ لكلّ حالة؛ `patched` = مصادرُ مكسورةٌ عمداً بمساراتها. */
const makeLoader = (patched = {}) => {
    const cache = new Map();
    const load = (rel) => {
        const file = ['', '.tsx', '.ts', '.js'].map((e) => rel + e).find((f) => fs.existsSync(path.join(ROOT, f)) && fs.statSync(path.join(ROOT, f)).isFile());
        if (!file) throw new Error(`ملفٌّ غيرُ موجود: ${rel}`);
        if (file.endsWith('.js')) return require(path.join(ROOT, file));   // `shared/` كما يقرؤها البوت
        if (cache.has(file)) return cache.get(file).exports;
        const m = new Module(path.join(ROOT, file), null);
        cache.set(file, m);
        const req = (id) => {
            const s = stubOf(id);
            if (s) return s;
            return id.startsWith('.') ? load(path.join(path.dirname(file), id)) : require(path.join(ROOT, 'node_modules', id));
        };
        try { new Function('exports', 'require', 'module', compile(file, patched[file] ?? read(file)))(m.exports, req, m); }
        catch (e) { cache.delete(file); throw e; }
        return m.exports;
    };
    return load;
};
/** ما يقرؤه الإنسان: نصُّ الصفحة وعناوينُ الأزرار، وسطرٌ لكلّ كتلة. */
const textOf = (el) => {
    const html = renderToStaticMarkup(el);
    const attrs = [...html.matchAll(/\s(?:aria-label|title|placeholder|alt)="([^"]*)"/g)].map((m) => m[1]);
    return [html.replace(/<\/?(?:strong|em|b|i|a|code|span)\b[^>]*>/g, '').replace(/<[^>]+>/g, '\n'), ...attrs].join('\n')
        .replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
        .split('\n').map((x) => x.trim()).filter(Boolean);
};
/** مكوّنٌ بخطّافات: يُرسم، وتجري آثارُه، ثمّ يُرسم بما وصل. */
const settle = () => new Promise((r) => setTimeout(r, 0));
const mounted = async (C, props) => {
    const mini = makeReact();
    const hooks = { useState: mini.useState, useRef: mini.useRef, useCallback: mini.useCallback, useEffect: mini.useEffect, useLayoutEffect: mini.useEffect, useMemo: (fn) => fn() };
    const draw = () => {
        const real = Object.fromEntries(Object.keys(hooks).map((k) => [k, React[k]]));
        Object.assign(React, hooks);
        try { return mini.render(() => C(props)); } finally { Object.assign(React, real); }
    };
    const lines = () => { const el = draw(); return el ? textOf(el) : []; };
    const first = lines();
    await settle(); lines(); await settle();
    const after = lines();
    mini.unmount();
    return { first, after };
};
const settingsOf = (load, on) => ({ ...load('src/context/platformSettings').defaultPlatformSettings(''), ...(on === null ? {} : { deliveryEnabled: on }) });
const inWorld = (load, lang, on, extra = {}) => Object.assign(world, { language: lang, settings: settingsOf(load, on), addresses: [], addressError: null, push: 'off', policies: null, block: null, ...extra });
const named = (lines) => lines.filter((l) => WORDS.test(l));

// ── ① المفتاح ────────────────────────────────────────────────────────────
const PS = 'src/context/platformSettings.ts';
const SCHEMA = 'supabase/schema/00-full-schema.sql';
const settingCases = (src) => {
    const load = makeLoader({ [PS]: src });
    const m = load('src/context/platformSettings');
    const start = m.defaultPlatformSettings('');
    const after = (v) => m.applyPlatformSetting('delivery_enabled', v)(start).deliveryEnabled;
    return {
        hiddenUntilKnown: start.deliveryEnabled === false,
        offAsBoolean: after(false) === false,
        offAsText: after('false') === false,
        onAsBoolean: after(true) === true,
        onAsText: after('true') === true,
        fetched: m.PLATFORM_SETTING_KEYS.includes('delivery_enabled'),
    };
};
const allowListed = () => {
    const policy = read(SCHEMA).split('\n').find((l) => l.startsWith('CREATE POLICY platform_settings_select ON public.platform_settings'));
    return !!policy && policy.includes("'delivery_enabled'");
};

// ── ② الصفحات ────────────────────────────────────────────────────────────
const PAGES = ['Terms', 'Refund', 'Privacy', 'About', 'FAQ'].map((n) => `src/pages/legal/${n}.tsx`);
/** ما يجب أن يقوله من كان له طلبٌ قبل الإيقاف — البياناتُ باقيةٌ في طلبه فيُفصَح عنها. */
const KEPT = {
    'src/pages/legal/Terms.tsx': [/طلبٌ سابقٌ اتُّفق فيه على تسليمه في عنوانه/, /handed over at the buyer/i],
    'src/pages/legal/Privacy.tsx': [/عناوين من طلباتٍ سابقة/, /Addresses from earlier orders/],
};
/** نصٌّ انكسر حين حُذفت منه الجملة: مسافةٌ قبل علامة · علامتان · قوسٌ فارغ · «أو» معلّقة. */
const BROKEN = /\s[،.؛](?:\s|$)|،\s*[،.]|\(\s*\)|«\s*»|\b(?:undefined|null|NaN)\b|(?:^|\s)أو\s*[.،]|\b(?:or|and)\s*[.,]/;
const pageCases = (file) => (src) => {
    const out = { hiddenAr: true, hiddenEn: true, hiddenBeforeLoad: true, shownWhenOn: true, whole: true, kept: true };
    const why = [];
    const load = makeLoader({ [file]: src });
    const Page = load(file.replace(/\.tsx$/, '')).default;
    const lines = (lang, on) => { inWorld(load, lang, on); return textOf(React.createElement(Page)); };
    for (const lang of ['ar', 'en']) {
        const off = lines(lang, false);
        const seen = named(off);
        if (seen.length || off.length < 5) { out[lang === 'ar' ? 'hiddenAr' : 'hiddenEn'] = false; why.push(`${lang}: ${seen[0] || 'لم تُرسم'}`); }
        const early = named(lines(lang, null));
        if (early.length) { out.hiddenBeforeLoad = false; why.push(`${lang} قبل وصول الإعداد: ${early[0]}`); }
        const on = lines(lang, true);
        if (!named(on).length) { out.shownWhenOn = false; why.push(`${lang}: مشغَّلٌ ولا يُذكر`); }
        const was = new Set(on);
        const bad = off.find((l) => !was.has(l) && BROKEN.test(l)) || on.find((l) => /undefined|NaN/.test(l));
        if (bad) { out.whole = false; why.push(`${lang}: «${bad.slice(0, 140)}»`); }
        const keep = KEPT[file];
        if (keep && !off.some((l) => keep[lang === 'ar' ? 0 : 1].test(l))) { out.kept = false; why.push(`${lang}: إفصاحُ الطلبات السابقة غائب`); }
    }
    return Object.defineProperty(out, 'why', { value: why.join(' · '), enumerable: false });
};

// ── ③ البطاقات ───────────────────────────────────────────────────────────
const ADDR = 'src/components/BuyerAddressCard.tsx';
const PUSH = 'src/components/PushOptIn.tsx';
const HOLD = 'src/components/seller/HoldHoursCard.tsx';
const STATUS = 'src/components/seller/DeliveryStatus.tsx';
const saved = [{ id: 'a1', label: 'المنزل', details: 'شارع الأمير', city: 'الخبر', phone: '0500000000', lat: 26.2, lng: 50.2, is_default: true }];
const addressCases = async (src) => {
    const out = {};
    const load = makeLoader({ [ADDR]: src });
    const Card = load('src/components/BuyerAddressCard').default;
    const show = async (lang, on, extra, props = {}) => { inWorld(load, lang, on, extra); return mounted(Card, props); };
    const none = await show('ar', false, {});
    out.nothingWithoutAddresses = none.first.length === 0 && none.after.length === 0;
    const ar = await show('ar', false, { addresses: saved });
    const en = await show('en', false, { addresses: saved });
    out.neutralForSaved = ar.first.length === 0 && !named([...ar.after, ...en.after]).length
        && ar.after.includes('📍 عناوينك المحفوظة') && en.after.includes('📍 Your saved addresses');
    out.canDelete = ar.after.some((l) => /حذف/.test(l)) && en.after.some((l) => /Delete$/.test(l)) && ar.after.some((l) => l.includes('الخبر'));
    const broken = await show('ar', false, { addressError: { message: 'x' } });
    out.errorIsSaid = !named(broken.after).length && broken.after.some((l) => /إعادة المحاولة/.test(l));
    const on = await show('ar', true, { addresses: saved });
    out.fullWhenOn = on.after.some((l) => l.startsWith('🚚 عناوين التوصيل'));
    const sheet = await show('ar', false, { addresses: saved }, { embedded: true });
    out.fullInsideOrderSheet = sheet.after.some((l) => l.startsWith('🚚 عناوين التوصيل'));
    return out;
};
const pushCases = async (src) => {
    const out = { hidden: true, shownWhenOn: true };
    const load = makeLoader({ [PUSH]: src });
    const Card = load('src/components/PushOptIn').default;
    for (const lang of ['ar', 'en']) for (const push of ['off', 'denied', 'ios-needs-install']) {
        inWorld(load, lang, false, { push });
        const off = (await mounted(Card, {})).after;
        if (!off.length || named(off).length) out.hidden = false;
        inWorld(load, lang, true, { push });
        if (push === 'off' && !named((await mounted(Card, {})).after).length) out.shownWhenOn = false;
    }
    return out;
};
const POLICIES = { holdPickupCustom: 3, holdDeliveryCustom: 6, holdPickupHours: 3, holdDeliveryHours: 6, holdMinHours: 1, holdMaxHours: 72, refundPolicy: '', storeTerms: '' };
const holdCases = async (src) => {
    const load = makeLoader({ [HOLD]: src });
    const Card = load('src/components/seller/HoldHoursCard').default;
    const seen = [];
    let drawn = true;
    for (const lang of ['ar', 'en']) {
        inWorld(load, lang, false, { policies: POLICIES });
        const { after } = await mounted(Card, { only: 'pickup' });
        if (after.length < 3) drawn = false;
        seen.push(...named(after));
    }
    return { pickupCardSilent: drawn && !seen.length };   // «اكتب» و«المعمول به الآن» بعد وصول الأرقام
};
const statusCases = (src) => {
    const load = makeLoader({ [STATUS]: src });
    const { deliveryStateLine, DeliverySwitch } = load('src/components/seller/DeliveryStatus');
    const T = { ar: (a) => a, en: (_a, e) => e };
    const line = (lang, p) => deliveryStateLine(T[lang], { loaded: true, savedOn: true, zones: 2, block: null, ...p });
    const box = (lang, p) => textOf(React.createElement(DeliverySwitch, { t: T[lang], enabled: true, savedOn: true, onChange: () => {}, block: null, ...p })).join('\n');
    return {
        saysSaved: /^مفعّلة/.test(line('ar', {})) && /^موقوفة/.test(line('ar', { savedOn: false })) && /^On/.test(line('en', {})) && /^Off/.test(line('en', { savedOn: false })),
        saysUnknown: line('ar', { savedOn: null }) === 'تعذّرت قراءة حالتها الآن' && !/^(?:On|Off)/.test(line('en', { savedOn: null })),
        saysBlocked: /إدارة تاكي/.test(line('ar', { block: { on: true, reason: '' } })) && /administration/.test(line('en', { block: { on: true, reason: '' } })),
        warnsUnsavedOff: /لم يُحفظ بعد: التوصيل ما زال ظاهراً/.test(box('ar', { enabled: false })) && /Not saved yet: buyers still see/.test(box('en', { enabled: false })),
        warnsUnsavedOn: /لم يُحفظ بعد: التوصيل ما زال موقوفاً/.test(box('ar', { savedOn: false })),
        quietWhenSame: !/لم يُحفظ/.test(box('ar', {})) && !/لم يُحفظ/.test(box('ar', { savedOn: null })),
        blockWithReason: /السبب: نطاقٌ خاطئ/.test(box('ar', { block: { on: true, reason: 'نطاقٌ خاطئ' } })) && !/السبب/.test(box('ar', { block: { on: true, reason: '' } })),
    };
};

// ── ④ ما يُبنى بلا إعداداتٍ حيّة ─────────────────────────────────────────
const BUILDER = 'scripts/build-faq-schema.js';
const FAQ = 'src/pages/legal/FAQ.tsx';
const answersOf = (builderSrc, faqSrc) => {
    const m = { exports: {} };
    new Function('module', 'exports', 'require', '__dirname', builderSrc.replace(/^#![^\n]*/, ''))(m, m.exports, require, __dirname);
    return m.exports.buildSchema(faqSrc).mainEntity.map((q) => q.acceptedAnswer.text);
};
const schemaCases = (builderSrc) => {
    const all = answersOf(builderSrc, read(FAQ));
    return {
        enough: all.length === 20 && all.every((a) => a.length > 40),
        silent: !named(all).length,
        whole: !all.some((a) => BROKEN.test(a) || /[<>{}\u0000]/.test(a)),
    };
};
const staticCases = (src) => ({ silent: !named(src.replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '').split('\n')).length });

// ── ⑤ كلُّ جملةٍ في المصدر داخلَ شرطٍ يخصّها ──────────────────────────────
/** ملفّاتٌ كلُّها عن التوصيل: لا تُفحص جملُها بل **مواضعُ رسمها** (`MOUNTED`)، ولبعضها فحصُه أعلاه. */
const WHOLE = {
    'src/components/BuyerAddressCard.tsx': 'يحرس نفسَه — مقيسٌ في ③',
    'src/components/seller/HoldHoursCard.tsx': 'نصفُ التوصيل لا يُرسم في بطاقة الاستلام — مقيسٌ في ③',
    'src/components/seller/DeliveryCard.tsx': 'بطاقةُ التاجر — موضعُ رسمها مشروط',
    'src/components/seller/DeliveryStatus.tsx': 'من بطاقة التاجر وحدها',
    'src/components/seller/deliveryErrors.ts': 'أخطاءُ حفظ بطاقة التاجر',
    'src/components/seller/DeliveryTrackerCard.tsx': 'لطلبِ توصيلٍ قائم',
    'src/components/DeliveryTrackMap.tsx': 'لطلبِ توصيلٍ قائم',
    'src/utils/bookingPreflight.ts': 'أسبابُ منعِ طلبِ توصيلٍ اختاره المشتري',
};
const MOUNTED = {
    DeliveryCard: /platformSettings\.deliveryEnabled/,
    DeliveryTrackerCard: /fulfillment === 'delivery'/,
    DeliveryTrackMap: /^trackBarcode$/,
    BuyerAddressCardLazy: /^addrSheetOpen$/,
};
/** جملٌ بلا شرطٍ مكتوبٍ حولها، وكلٌّ بسببه. */
const ALLOWED = [
    ['src/context/AppContext.tsx', /الحد الأدنى لطلب التوصيل من هذا المتجر|This store's delivery minimum is/, 'ردُّ القاعدة على طلبِ توصيل'],
    ['src/utils/printInvoice.ts', /box-sizing: border-box|justify-content: space-between|class="delivery"/, 'أسماءُ أصنافِ تنسيقٍ لا نصٌّ يُقرأ'],
    ['src/utils/printInvoice.ts', /رسوم التوصيل|Delivery fee/, 'سطرُ رسومٍ في فاتورةِ طلبٍ دُفعت فيه'],
    ['src/pages/Bookings.tsx', /وصل المندوب إلى عنوانك|The courier has arrived at your address/, 'مرحلةُ طلبِ توصيلٍ وحده (`st` فارغةٌ لغيره)'],
    ['src/context/AppContext.tsx', /نطاق التوصيل الذي حدّده هذا المتجر|outside this store's delivery area/, 'ردُّ القاعدة على طلبِ توصيل'],
    ['src/context/AppContext.tsx', /لا يوجد عنوان توصيل محفوظ|No saved delivery address/, 'ردُّ القاعدة على طلبِ توصيل'],
    ['src/context/AppContext.tsx', /التوصيل لدى هذا المتجر بالبطاقة فقط|Delivery at this store is card-only/, 'ردُّ القاعدة على طلبِ توصيل'],
    ['src/context/AppContext.tsx', /التوصيل غير متاح لهذا العرض الآن|Delivery is not available for this deal/, 'ردُّ القاعدة على طلبِ توصيل'],
];
const GATE = /(?:^|[^!\w])(?:deliveryOn|dlvOn|isDelivery|showDelivery|delivery|addrSheetOpen|platformSettings\??\.deliveryEnabled)\b|fulfillment === 'delivery'/;
/** ما يفتح طبقةً كلُّها عن التوصيل يُسأل عنه كما يُسأل عن جملها. */
const OPENERS = /^(?:setAddrSheetOpen|setTrackBarcode)$/;
const visibleText = (n) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) return n.text;
    return ts.isJsxText(n) ? n.text : null;
};
/** «لو لم يكن كذا فاخرج» ⇒ ما بعدها مشروطٌ بكذا. */
const opposite = (cond) => (cond.startsWith('!') && !/&&|\|\|/.test(cond) ? cond.slice(1) : / !== /.test(cond) && !/&&|\|\|/.test(cond) ? cond.replace(' !== ', ' === ') : `!(${cond})`);
const leaves = (st) => ts.isReturnStatement(st) || (ts.isBlock(st) && st.statements.length > 0 && ts.isReturnStatement(st.statements[st.statements.length - 1]));
const conditionsOver = (n, sf) => {
    const out = [];
    for (let c = n, p = n.parent; p; c = p, p = p.parent) {
        if (ts.isBlock(p)) for (const x of p.statements) { if (x === c) break; if (ts.isIfStatement(x) && !x.elseStatement && leaves(x.thenStatement)) out.push(opposite(x.expression.getText(sf))); }
        if (ts.isConditionalExpression(p) && c === p.whenTrue) out.push(p.condition.getText(sf));
        else if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && c === p.right) out.push(p.left.getText(sf));
        else if (ts.isIfStatement(p) && c === p.thenStatement) out.push(p.expression.getText(sf));
        else if (ts.isJsxElement(p) && p.openingElement.tagName.getText(sf) === 'IfDelivery') out.push('deliveryOn');
    }
    return out;
};
const loose = (file, src) => {
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.ES2022, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const found = [];
    const at = (n) => `${file}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
    const visit = (n) => {
        const t = visibleText(n);
        if (t && WORDS.test(t) && !(file in WHOLE) && (/[\u0600-\u06FF]/.test(t) || /\s/.test(t.trim()) || ts.isJsxText(n))
            && !conditionsOver(n, sf).some((c) => GATE.test(c)) && !ALLOWED.some(([f, re]) => f === file && re.test(t))) {
            found.push(`${at(n)} «${t.trim().replace(/\s+/g, ' ').slice(0, 70)}»`);
        }
        if ((ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) && MOUNTED[n.tagName.getText(sf)]
            && !conditionsOver(n, sf).some((c) => c.split('&&').some((x) => MOUNTED[n.tagName.getText(sf)].test(x.trim())))) {
            found.push(`${at(n)} <${n.tagName.getText(sf)}> بلا شرطه`);
        }
        if (ts.isCallExpression(n) && OPENERS.test(n.expression.getText(sf)) && n.arguments.length && !/^(?:false|null)$/.test(n.arguments[0].getText(sf))
            && !conditionsOver(n, sf).some((c) => GATE.test(c))) found.push(`${at(n)} ${n.getText(sf)} بلا شرط`);
        ts.forEachChild(n, visit);
    };
    visit(sf);
    return found;
};
const sourceFiles = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) return rel === 'src/pages/admin' || rel === 'src/components/admin' ? [] : sourceFiles(rel);
    return /\.tsx?$/.test(e.name) && !/^src\/data\/admin/.test(rel) ? [rel] : [];
});

// ── ⑥ البوتان ────────────────────────────────────────────────────────────
/** زرُّ إعدادات التوصيل وشاشتُه: لا يُبنيان إلّا بسؤال `platformOn()` (سلوكُه في test-delivery-logic.js). */
const botCases = (file) => (src) => {
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
    const buttons = [];
    let screen = false;
    const visit = (n) => {
        if (ts.isStringLiteral(n) && /^(?:menu_delivery|wa_dlv_btn)$/.test(n.text)) buttons.push(conditionsOver(n, sf).some((c) => /DLV\.platformOn\(\)/.test(c)));
        if (ts.isFunctionDeclaration(n) && n.name && /^showDelivery(?:WA)?$/.test(n.name.text)) {
            screen = n.body.statements.some((x) => ts.isIfStatement(x) && x.expression.getText(sf) === '!DLV.platformOn()' && ts.isReturnStatement(x.thenStatement));
        }
        ts.forEachChild(n, visit);
    };
    visit(sf);
    return { buttonsHidden: buttons.length > 0 && buttons.every(Boolean), screenHidden: screen };
};

(async () => {
    console.log('\nالتوصيلُ موقوفٌ على المنصّة ⇒ لا يظهر لأحد');
    const breakOf = makeBreakOf(check);
    const breaks = [];
    const all = (o) => Object.values(o).every((v) => v === true);
    const said = (o) => o.why || Object.entries(o).filter(([, v]) => v !== true).map(([k]) => k).join(' · ');

    console.log('\n① المفتاح');
    const st = settingCases(read(PS));
    check('مطفأٌ حتى يُعرف: خدمةٌ ملغاةٌ لا تومض عند الفتح ولا تظهر إن تعذّر الجلب', st.hiddenUntilKnown);
    check('ويُقرأ كما تقرؤه القاعدة: منطقيّاً كان الصفُّ أو نصّاً', st.offAsBoolean && st.offAsText && st.onAsBoolean && st.onAsText, said(st));
    check('وفي قائمة الجلب', st.fetched);
    check('وفي قائمة السماح في سياسة القراءة (الغيابُ يعود بلا خطأ)', allowListed());
    breaks.push(
        breakOf('الافتراضُ «مشغَّل» ⇒ يومض قبل وصول الإعداد', read(PS), '    deliveryEnabled: false,', '    deliveryEnabled: true,', settingCases, ['hiddenUntilKnown'], ['offAsText', 'fetched']),
        breakOf('قراءةٌ لا تعرف «false» نصّاً', read(PS), "deliveryEnabled: String(value) !== 'false'", 'deliveryEnabled: value !== false', settingCases, ['offAsText'], ['offAsBoolean', 'onAsText']),
        breakOf('المفتاحُ خارج قائمة الجلب', read(PS), "    'delivery_enabled',\n", '', settingCases, ['fetched'], ['offAsText']),
    );

    console.log('\n② الصفحات القانونيّة والأسئلة');
    for (const file of PAGES) {
        const name = path.basename(file, '.tsx');
        const r = pageCases(file)(read(file));
        check(`${name}: موقوفٌ ⇒ لا ذكرَ له عربيّاً ولا إنجليزيّاً ولا قبل وصول الإعداد`, r.hiddenAr && r.hiddenEn && r.hiddenBeforeLoad, r.why);
        check(`${name}: ومشغَّلٌ ⇒ يعود، والجملُ حوله سليمةٌ في الحالين${KEPT[file] ? '، وإفصاحُ الطلبات السابقة باقٍ' : ''}`, r.shownWhenOn && r.whole && r.kept, r.why);
    }
    const flag = 'platformSettings?.deliveryEnabled === true';
    for (const [n, to] of [['Terms', 'true'], ['Refund', 'true'], ['Privacy', 'true'], ['About', 'true'], ['FAQ', 'true || !platformSettings']]) {
        const file = `src/pages/legal/${n}.tsx`;
        breaks.push(breakOf(`${n}: الشرطُ منزوع`, read(file), flag, to, pageCases(file), ['hiddenAr', 'hiddenEn', 'hiddenBeforeLoad'], ['shownWhenOn']));
        breaks.push(breakOf(`${n}: الشرطُ معكوس`, read(file), flag, 'platformSettings?.deliveryEnabled !== true', pageCases(file), ['hiddenAr', 'shownWhenOn'], []));
    }

    console.log('\n③ البطاقات');
    const ad = await addressCases(read(ADDR));
    check('«حسابي»: لا بطاقةَ عناوين لمن لا عنوانَ له — ولا ومضةَ أثناء التحميل', ad.nothingWithoutAddresses);
    check('ومن له عناوينُ محفوظة يراها بلا ذكرٍ للتوصيل، ويحذفها', ad.neutralForSaved && ad.canDelete, said(ad));
    check('وتعذّرُ القراءة يُقال ومعه إعادةُ المحاولة', ad.errorIsSaid);
    check('ومشغَّلٌ ⇒ البطاقةُ كاملة، وورقةُ الطلب كاملةٌ دائماً (لا تُفتح إلّا لطلبِ توصيل)', ad.fullWhenOn && ad.fullInsideOrderSheet, said(ad));
    const pu = await pushCases(read(PUSH));
    check('ودعوةُ الإشعارات لا تَعِد بمندوبٍ وهو موقوف، وتذكره حين يعمل', all(pu), said(pu));
    const ho = await holdCases(read(HOLD));
    check('وبطاقةُ مهلة الاستلام لا تذكره', all(ho));
    const ss = statusCases(read(STATUS));
    check('وحالةُ البطاقة هي المحفوظة — وما لم تُقرأ يُقال عنه ذلك', ss.saysSaved && ss.saysUnknown, said(ss));
    check('وما غُيّر ولم يُحفظ يقوله سطرٌ تحت المفتاح بلغته، ويسكت حين يتطابقان', ss.warnsUnsavedOff && ss.warnsUnsavedOn && ss.quietWhenSame, said(ss));
    check('وإيقافُ الإدارة للمتجر يُقال ومعه السبب', ss.saysBlocked && ss.blockWithReason, said(ss));
    const DC = 'src/components/seller/DeliveryCard.tsx';
    const wiring = (src) => ({ header: /deliveryStateLine\(t, \{[^}]*\bsavedOn\b[^}]*\}\)/.test(src), box: /<DeliverySwitch\b[^>]*\bsavedOn=\{savedOn\}/.test(src.replace(/=>/g, '')) });
    check('والبطاقةُ تمرّر المحفوظَ إلى رأسها ومفتاحها', all(wiring(read(DC))), said(wiring(read(DC))));
    breaks.push(
        breakOf('دفترُ العناوين يبقى كاملاً والتوصيلُ موقوف', read(ADDR), 'if (!deliveryOn) {', 'if (false as boolean) {', addressCases, ['nothingWithoutAddresses', 'neutralForSaved'], ['fullWhenOn']),
        breakOf('ومن له عناوينُ محفوظة لا يجد طريقاً إليها', read(ADDR), 'if (loading || (!loadError && list.length === 0)) return null;', 'return null;', addressCases, ['canDelete', 'errorIsSaid'], ['nothingWithoutAddresses', 'fullWhenOn']),
        breakOf('ورقةُ الطلب تُختصر معه', read(ADDR), 'embedded || platformSettings', 'platformSettings', addressCases, ['fullInsideOrderSheet'], ['neutralForSaved']),
        breakOf('دعوةُ الإشعارات تَعِد بالمندوب دائماً', read(PUSH), flag, 'true', pushCases, ['hidden'], ['shownWhenOn']),
        breakOf('الرأسُ يقول «موقوفة» عمّا لم يُقرأ', read(STATUS), 'if (p.savedOn === null)', 'if (false)', statusCases, ['saysUnknown'], ['saysSaved']),
        breakOf('ما لم يُحفظ لا يُقال', read(STATUS), 'savedOn !== null && enabled !== savedOn', 'false', statusCases, ['warnsUnsavedOff', 'warnsUnsavedOn'], ['quietWhenSame']),
        breakOf('إيقافُ الإدارة يغيب عن الرأس', read(STATUS), 'if (p.block?.on) return', 'if (false) return', statusCases, ['saysBlocked'], ['blockWithReason']),
        breakOf('الرأسُ يعود إلى قراءة المربّع', read(DC), 'deliveryStateLine(t, { loaded, savedOn', 'deliveryStateLine(t, { loaded, savedOn: enabled as never', (src) => ({ header: /deliveryStateLine\(t, \{[^}]*\bsavedOn[,\s}]/.test(src) }), ['header'], []),
    );

    console.log('\n④ ما يُبنى بلا إعداداتٍ حيّة');
    const fq = schemaCases(read(BUILDER));
    check('مخطّطُ الأسئلة لمحرّكات البحث: عشرون جواباً بلا ذكرٍ له ولا جملةٍ مكسورة', all(fq), said(fq));
    for (const f of ['index.html', 'api/page.js', 'offline.html']) check(`${f} بلا ذكرٍ له`, staticCases(read(f)).silent);
    breaks.push(
        breakOf('المخطَّطُ يحمل ما بين وسمَي IfDelivery', read(BUILDER), "    .replace(/<IfDelivery>[\\s\\S]*?<\\/IfDelivery>/g, '')\n", '', schemaCases, ['silent'], ['enough']),
        breakOf('المخطَّطُ يحمل جملةً رقمُها غائب', read(BUILDER), '.filter((x) => !x.includes(LIVE))', '', schemaCases, ['whole'], ['enough', 'silent']),
        breakOf('صفحةُ الدخول تذكره', read('index.html'), '<body', '<p>توصيلٌ إلى بابك</p><body', staticCases, ['silent'], []),
    );

    console.log('\n⑤ كلُّ جملةٍ في المصدر داخلَ شرطٍ يخصّها');
    const files = sourceFiles('src');
    const free = files.flatMap((f) => loose(f, read(f)));
    check(`لا جملةَ عن التوصيل بلا شرط (${files.length} ملفّاً)`, files.length > 150 && !free.length,
        `${free.slice(0, 12).join('\n      ')}\n      ⇒ اشرطها بـ\`platformSettings.deliveryEnabled\` (أو بأن الطلبَ نفسَه توصيل)، أو أضِفها إلى ALLOWED بسببها.`);
    const gone = Object.keys(WHOLE).filter((f) => !files.includes(f));
    const mountedIn = Object.keys(MOUNTED).filter((c) => !files.some((f) => new RegExp(`<${c}\\b`).test(read(f))));
    const unused = ALLOWED.filter(([f, re]) => !re.test(read(f)));
    check('والقوائمُ الثلاثُ حيّة: كلُّ ملفٍّ ومكوّنٍ واستثناءٍ فيها موجود', !gone.length && !mountedIn.length && !unused.length, [...gone, ...mountedIn, ...unused.map(([, re]) => String(re))].join(' · '));
    const SD = 'src/pages/SellerDashboard.tsx';
    const looseIn = (f) => (src) => ({ none: !loose(f, src).length });
    breaks.push(
        breakOf('بطاقةُ التاجر تُرسم والتوصيلُ موقوف', read(SD), "{view === 'form' && user && platformSettings.deliveryEnabled && (", "{view === 'form' && user && (", looseIn(SD), ['none'], []),
        breakOf('جملةُ «حظر المتجر» تذكره دائماً', read('src/pages/StoreDetails.tsx'), "${platformSettings?.deliveryEnabled ? ' أو توصيلٍ' : ''}", ' أو توصيلٍ', looseIn('src/pages/StoreDetails.tsx'), ['none'], []),
        breakOf('وجملةُ «حظر الطرف» في المحادثة', read('src/components/BookingThread.tsx'), "${deliveryOn ? ' or delivery' : ''}", ' or delivery', looseIn('src/components/BookingThread.tsx'), ['none'], []),
        breakOf('وشرطٌ معكوسٌ ليس شرطاً', read('src/pages/StoreDetails.tsx'), '${platformSettings?.deliveryEnabled ? ', '${!platformSettings?.deliveryEnabled ? ', looseIn('src/pages/StoreDetails.tsx'), ['none'], []),
    );

    console.log('\n⑥ البوتان');
    for (const [f, n] of [['server/bot.js', 'تيليجرام'], ['server/flows/whatsapp.js', 'واتساب']]) {
        const b = botCases(f)(read(f));
        check(`${n}: زرُّ إعدادات التوصيل وشاشتُه بسؤال المفتاح العامّ`, all(b), said(b));
        breaks.push(breakOf(`${n}: الشاشةُ تُفتح بزرٍّ قديم`, read(f), 'if (!DLV.platformOn()) return', 'if (false) return', botCases(f), ['screenHidden'], f === 'server/bot.js' ? ['buttonsHidden'] : []));   // وعنوانُ الشاشة في واتساب يحرسه السطرُ نفسُه
    }
    breaks.push(
        breakOf('تيليجرام: زرُّ الأدمن المالك بلا سؤال', read('server/bot.js'), 'if (DLV.platformOn()) rows.push(', 'rows.push(', botCases('server/bot.js'), ['buttonsHidden'], ['screenHidden']),
        breakOf('واتساب: الزرُّ بلا سؤال', read('server/flows/whatsapp.js'), "...(DLV.platformOn() ? [{ id: 'wa:s:dlv'", "...(true ? [{ id: 'wa:s:dlv'", botCases('server/flows/whatsapp.js'), ['buttonsHidden'], ['screenHidden']),
    );

    console.log('\n🔨 الكسرات');
    for (const b of breaks) await b();
    console.log(`\n${fail ? '❌' : '✅'} ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
