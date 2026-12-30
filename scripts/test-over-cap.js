#!/usr/bin/env node
/**
 * عرضٌ في مواقعَ أكثرَ من سقف متجره (v17.45): ما يُنزع منه يُقال، مرّةً في كلّ فتح — وسببُ الرفض سببُ هذا العرض.
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * «تعديل» من صفحة المتجر كان يصل النموذجَ كأن صاحبَه قرأ رسالةً لم تُقَل، فتُنزع مواقعُ عرضه صامتة؛ ورسالةُ «أزل
 * الزائد» تُقال والنموذجُ أزاله؛ وعرضٌ في موقعٍ واحدٍ يُقال عنه إنه «منشورٌ في أربعة» لأن مواقعَ المتجر كلَّها أربعة.
 * تُشغَّل هنا القطعُ كما تُشحن: فتحُ الرابط، وفتحُ التعديل، والتفعيل، وما ينزع الزائد — وروابطُ صفحة المتجر من ملفّاتها.
 */
'use strict';
const { makeLoader, read } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

process.exitCode = 1;
let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const DASH = 'src/pages/SellerDashboard.tsx', ACTS = 'src/hooks/useStoreDealActions.ts', STORE = 'src/pages/StoreDetails.tsx', CAP = 'src/utils/locationCapText.ts';
const REFUSAL = 'src/utils/publishError.ts', RENEW = 'src/utils/dealRenewal.ts', APP = 'src/context/AppContext.tsx', FORM = 'src/pages/__overCapForm.ts';

/** القطعُ الأربعُ من اللوحة بنصّها، وحولها حالةُ نموذجٍ بسيطة. */
const formOf = (source) => {
    const cut = (from, to, at = 0) => {
        const a = source.indexOf(from, at), z = source.indexOf(to, a);
        if (a < 0 || z < a) throw new Error(`لم تُوجد القطعة: ${from.slice(0, 60)}`);
        return source.slice(a, z + to.length);
    };
    const spot = source.indexOf('const allowedExtras = Math.max(0, MAX_LOCATIONS - 1);');
    const trim = source.slice(source.lastIndexOf('useEffect(() => {', spot) + 'useEffect(() => {'.length, source.indexOf('}, [view, MAX_LOCATIONS', spot));
    return `import { dealOverCapText, trimmedToCapText } from '../utils/locationCapText';
export const seller = (deals: any[], MAX_LOCATIONS: number, isRTL = true, userType = 'seller') => {
    const user: any = { userType }, said: string[] = [], window: any = {}, productsTab = 'active', currentCandidateKey = 'main', mainName = 'primary', chipId = (c: any) => c.id;
    let view = 'products', editingDealId: string | null = null, extraLocKeys: string[] = [], mergedLocationChips: any[] = [];
    const _trimNoticeRef: any = { current: null }, _skipTrimNoticeRef: any = { current: null };
    const customAlert = async (m: string) => { said.push(m); }, setView = (v: string) => { view = v; }, setOriginTab = (_: string) => {};
    const begin = (_: any) => {}, setEditingDealId = (id: string) => { editingDealId = id; }, setExtraLocKeys = (v: string[]) => { extraLocKeys = v; };
    ${cut('const handleEdit = (deal: Deal, forceOrigin?', 'setEditingDealId(deal.id);').replace('deal: Deal', 'deal: any')}
        mergedLocationChips = deal.extras.map((id: string) => ({ id, key: id })); setExtraLocKeys([...deal.extras]);
    };
    const paint = () => { for (let i = 0; i < 3; i++) (() => { ${trim} })(); };
    const done = () => { paint(); return { kept: extraLocKeys.length + 1, said: said.splice(0) }; };
    return {
        edit: (id: string) => { handleEdit(deals.find((d) => d.id === id)); setView('form'); return done(); },
        link: (search: string) => {
            const location = { search }, params = new URLSearchParams(location.search), editId = params.get('edit');
            const dealToEdit = deals.find((d) => d.id === editId);
            ${cut("const origin = params.get('origin')", 'if (source) (window as any).editSource = source;', source.indexOf("const editId = params.get('edit');"))}
            return done();
        },
        // عرضٌ جديدٌ بعد إغلاق التعديل: اختيرت مواقعُه قبل أن يصل السقف
        fresh: (n: number) => { editingDealId = null; extraLocKeys = Array.from({ length: n }, (_, i) => 'n' + i); mergedLocationChips = extraLocKeys.map((id) => ({ id, key: id })); return done(); },
        activate: async (id: string) => {
            const deal = deals.find((d) => d.id === id), count = deal.extras.length + 1, liveMax = MAX_LOCATIONS;
            const go = async () => { ${cut('if (count > liveMax) {', 'return null;\n        }')} return deal; };
            await go(); return done();
        },
    };
};`;
};
/** روابطُ التعديل كما تكتبها الملفّات، بمعرّف عرضٍ بعينه. */
const links = (source, id) => [...source.matchAll(/`\/seller(\?tab=form&edit=\$\{deal\.id\}[^`]*)`/g)].map(([, q]) => q.replace('${deal.id}', id));

const cases = async (patched = {}) => {
    const src = (f) => patched[f] ?? read(f);
    const load = makeLoader({ patched: { ...patched, [FORM]: formOf(src(DASH)) } });
    const { seller } = load(FORM), cap = load(CAP), { locationLimitText, publishErrorMessage } = load(REFUSAL), { dealLocationCount } = load(RENEW);
    const deal = (id, extras) => ({ id, extras: Array.from({ length: extras }, (_, i) => `${id}-${i}`) });
    const deals = [deal('A', 5), deal('B', 5), deal('C', 1)];
    const told = links(src(ACTS), 'A'), plain = links(src(STORE), 'A');
    const silent = (r) => r.kept === 3 && r.said.length === 0, says = (r) => r.kept === 3 && r.said.length === 1 && r.said[0].includes('فأزلنا ما زاد');

    const s = seller(deals, 3), store = plain.map((q) => seller(deals, 3).link(q)), after = told.map((q) => seller(deals, 3).link(q));
    const twice = [s.edit('A'), s.edit('A'), s.edit('B'), s.edit('C')];
    const leak = seller(deals, 3); const first = leak.link(told[0]), other = leak.edit('B'), again = leak.edit('A');
    const blank = seller(deals, 3); blank.link(told[0]); const fresh = blank.fresh(5);
    const act = seller(deals, 3), acted = await act.activate('A'), later = act.edit('A');
    const opened = [];
    for (const n of [1, 2, 3, 5]) for (const ar of [true, false]) { const r = await seller(deals, n, ar).activate('A'); opened.push([n, ar, r]); }

    // جملةُ القاعدة واحدةٌ لحالين: العرضُ وحده زاد على السقف، أو مواقعُ المتجر كلُّها. (متجرٌ سقفُه ٣، وعروضُه مع هذا في ٤)
    const raw = 'LOCATION_LIMIT_EXCEEDED: Plan allows 3 distinct locations; this deal needs 4.';
    const place = (n) => ({ lat: 24 + n / 10, lng: 46, locationId: null });
    const at = (n) => dealLocationCount({ id: 'x', mapLocation: { lat: 24, lng: 46 }, locations: [{ id: 'primary' }, ...Array.from({ length: n - 1 }, (_, i) => ({ id: `b${i}`, ...place(i + 1) }))] });
    const both = (n) => [true, false].flatMap((ar) => [locationLimitText(raw, ar, at(n)), publishErrorMessage(`P0001 ${raw} `, ar, at(n))]);
    const full = [true, false].flatMap((ar) => [cap.capFullText(3, ar), cap.capFullText(3, ar)]);
    const over = [true, false].flatMap((ar) => [cap.dealOverCapText(6, 3, 'elsewhere', ar), cap.dealOverCapText(6, 3, 'elsewhere', ar)]);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const app = src(APP).replace(/^\s*\/\/.*$/gm, '');
    return {
        store: plain.length === 2 && store.every(says),
        told: told.length === 4 && after.every(silent),
        each: twice.slice(0, 3).every(says) && twice[3].kept === 2 && twice[3].said.length === 0,
        leak: silent(first) && says(other) && says(again) && says(fresh),
        acted: acted.said.length === 1 && acted.kept === 3 && acted.said[0].includes('منشور في 6 مواقع') && acted.said[0].includes('أول 3 مواقع منها') && says(later),
        truth: opened.every(([n, ar, r]) => r.kept === n && r.said.length === 1 && !/أزل المواقع|remove the extra/i.test(r.said[0])
            && r.said[0].includes(ar ? { 1: 'موقعه الأساسي وحده', 2: 'أول موقعين منها', 3: 'أول 3 مواقع منها', 5: 'أول 5 مواقع منها' }[n] : { 1: 'only its main location selected', 2: 'the first 2 locations selected', 3: 'the first 3 locations selected', 5: 'the first 5 locations selected' }[n])),
        // المديرُ بلا سقف: لا يُنزع من عرضه موقعٌ، ولا يُقال له شيء (v17.54)
        admin: ['A', 'B', 'C'].every((id) => { const d = deals.find((x) => x.id === id), x = seller(deals, 3, true, 'admin').edit(id); return x.kept === d.extras.length + 1 && x.said.length === 0; }),
        mine: at(1) === 1 && at(6) === 6 && same(both(1), full) && same(both(3), full) && same(both(6), over) && same([locationLimitText(raw, true)], [cap.capFullText(3, true)]),
        wired: [/\? locationLimitText\(msg, language === 'ar', dealLocationCount\(deal\)\)/, /publishErrorMessage\(`[^`]+`, language === 'ar', dealLocationCount\(deal\)\)/].every((re) => re.test(app)),
    };
};
const NAMES = {
    store: '① «تعديل» من صفحة المتجر يقول ما نُزع من العرض', told: '① ومن قيل له السببُ هناك لا يُعاد عليه، في المواضع الأربعة',
    each: '② وكلُّ فتحٍ يقوله مرّةً، وعرضٌ داخل السقف لا يُمسّ ولا يُقال عنه شيء', leak: '② وصمتُ فتحٍ لا يعبر إلى عرضٍ آخر ولا إلى الفتح التالي ولا إلى عرضٍ جديد',
    acted: '③ والتفعيلُ رسالةٌ واحدة، والفتحُ بعده يقول من جديد', truth: '③ وما تقوله الرسالةُ هو ما يجده في النموذج، لكلّ سقفٍ وبلغتين',
    admin: '③ والمديرُ بلا سقف: عرضُه بمواقعه كلِّها',
    mine: '④ وعرضٌ في موقعٍ واحدٍ لا يُقال عنه إنه منشورٌ في أربعة', wired: '④ والحفظُ والنشرُ يمرّران مواقعَ العرض نفسِه',
};

(async () => {
    const real = await cases();
    for (const [k, ok] of Object.entries(real)) check(NAMES[k] ?? k, ok === true);
    const breakOf = makeBreakOf(check);
    const src = Object.fromEntries([DASH, ACTS, CAP, REFUSAL, APP].map((f) => [f, read(f)]));
    const on = (file, name, from, to, fell) => breakOf(name, src[file], from, to, (s) => cases({ [file]: s }), fell, Object.keys(NAMES).filter((k) => !fell.includes(k)));
    for (const run of [
        on(DASH, 'كلُّ قادمٍ من صفحة المتجر يُظنّ أنه قرأ (كما كان)', "if (params.get('told'))", "if (source === 'store')", ['store']),
        on(DASH, 'الرابطُ لا يُسأل', "if (params.get('told')) _skipTrimNoticeRef.current = editId;", '', ['told', 'leak']),
        on(DASH, 'الصمتُ يبقى للعرض نفسِه في كلّ فتح', '_skipTrimNoticeRef.current = _trimNoticeRef.current = null;', '_trimNoticeRef.current = null;', ['leak', 'acted']),
        on(DASH, 'فتحٌ ثانٍ للعرض نفسِه صامت (كما كان)', '_skipTrimNoticeRef.current = _trimNoticeRef.current = null;', '_skipTrimNoticeRef.current = null;', ['each']),
        on(DASH, 'الصمتُ لأيّ عرضٍ كان', 'if (editingDealId && _skipTrimNoticeRef.current === editingDealId) return;', 'if (_skipTrimNoticeRef.current) return;', ['leak']),
        on(DASH, 'والمديرُ يُنزع من عرضه كغيره', "if (user?.userType === 'admin') return;", '', ['admin']),
        on(DASH, 'والتفعيلُ يقولها مرّتين', '_skipTrimNoticeRef.current = deal.id;   //', '//', ['acted', 'truth']),
        on(ACTS, 'رابطٌ منها بلا علامة', '&source=store&told=1`);\n            return null;', '&source=store`);\n            return null;', ['told', 'leak']),
        on(CAP, 'يُقال له «أزل» والنموذجُ أزال (كما كان)', "وفيها ${cap === 1 ? 'موقعه الأساسي وحده' : `أول ${placesText(cap, true, true)} منها`}. راجع", 'أزل المواقع الزائدة وراجع', ['acted', 'truth']),
        on(CAP, 'والمثنّى مرفوعاً بعد «أول»', 'أول ${placesText(cap, true, true)} منها', 'أول ${placesText(cap, true)} منها', ['truth']),
        on(REFUSAL, 'مواقعُ المتجر كلِّها تُحسب على العرض (كما كان)', 'cap > 0 && own > cap ? dealOverCapText(own,', "Number(raw.match(/needs\\s+(\\d+)/i)?.[1] ?? 0) > cap ? dealOverCapText(4,", ['mine']),
        on(REFUSAL, 'ومن زاد عرضُه وحده يُقال له «اكتملت مواقعك»', 'cap > 0 && own > cap ?', 'false ?', ['mine']),
        on(REFUSAL, 'والنشرُ لا يمرّر ما عرف', 'locationLimitText(raw, isRTL, ownLocations)', 'locationLimitText(raw, isRTL)', ['mine']),
        on(APP, 'والحفظُ لا يعدّ مواقعَ العرض', "? locationLimitText(msg, language === 'ar', dealLocationCount(deal))", "? locationLimitText(msg, language === 'ar')", ['wired']),
        on(APP, 'ولا النشر', "language === 'ar', dealLocationCount(deal));\n            if (known)", "language === 'ar');\n            if (known)", ['wired']),
    ]) await run();
    check('عددُ الفحوص', Object.keys(real).length === 9);
    console.log(fail ? `\n❌ عرضٌ فوق السقف: ${pass} نجح · ${fail} فشل` : `\n✅ عرضٌ فوق السقف: ${pass} نجح · ${fail} فشل`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
