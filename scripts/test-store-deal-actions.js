#!/usr/bin/env node
/**
 * أزرارُ عروض «صفحتي» (تجديد · إيقاف/تفعيل · حذف) — **تنفيذيّ** (v17.32)
 * ════════════════════════════════════════════════════════════════════════
 * خرجت هذه الأزرارُ من `StoreDetails.tsx` إلى `src/hooks/useStoreDealActions.ts` حين أوقفت السقّافةُ نموَّ
 * الصفحة. والنقلُ وحده لا يُثبت شيئاً: يُشغَّل هنا **الخطّافُ نفسُه** مترجماً بـ`transpileModule`، ومعه
 * `utils/dealRenewal.ts` و`utils/helpers.ts` الحقيقيّان، فوق خادمٍ مزيَّف (سقفُ الباقة · إطفاءُ «نفد»)
 * وReact المصغَّر (`scripts/lib/miniReact.js`). المزيَّفُ وحده: `useApp` (الحفظُ والنوافذ) و`useHistory`.
 *
 * ── ما يُقاس ─────────────────────────────────────────────────────────────
 *   ① التجديد: إطفاءُ «نفد» **قبل** الحفظ، والحفظُ بـ`active` وكمّيةٍ مستعادة، ثمّ تبويبُ «النشطة».
 *   ② عرضٌ يتجاوز سقفَ الباقة المقروءَ **من الخادم لحظةَ الضغط**: رسالةٌ ثمّ نموذجُ التعديل، بلا حفظ،
 *      والسقفُ المحلّيّ يُحدَّث إلى المقروء.
 *   ③ حفظٌ ترفضه القاعدة: ينتقل إلى نموذج التعديل ولا يبدّل التبويب.
 *   ④ الإيقاف: حفظٌ بـ`paused` بلا قراءة سقف، ثمّ «السابقة» · ⑤ والتفعيل: قراءةُ السقف ثمّ `active`.
 *   ⑥ الحذف بعد «موافق» وحده · ⑦ ضغطةٌ ثانيةٌ أثناء الانشغال لا تسأل ولا تحفظ · ⑧ «إلغاء» لا يكتب شيئاً.
 *
 * ── واختبارُ الاختبار مُدمَج: كسراتٌ تُحقن في مصدر الخطّاف بمرساةٍ فريدة، ويجب أن يسقط كلٌّ منها لسببه.
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { makeReact } = require('./lib/miniReact');
const ROOT = path.join(__dirname, '..');
const ts = require(path.join(ROOT, 'node_modules/typescript'));
const HOOK = 'src/hooks/useStoreDealActions.ts';

let stage = 'البدء';
process.on('beforeExit', () => {
    console.log(`  ✗ تعلّق عند «${stage}»: وعدٌ لم يُحسم — والتعلّقُ فشلٌ لا نجاح`);
    process.exit(1);
});
const tick = () => new Promise((r) => setTimeout(r, 0));
const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };

/** يحمّل الخطّافَ الحقيقيّ بكسراتٍ اختياريّة، ويُعيد عالَماً يُقاس. */
const world = ({ mutations = [], maxBranches = 3, saveOk = true, confirmAnswer = true, holdSave = false, deletes = true } = {}) => {
    const log = [];
    const MR = makeReact();
    const saveGate = holdSave ? gate() : null;
    const supabase = {
        from: (t) => ({
            select: () => ({ eq: () => ({ maybeSingle: async () => {
                log.push(`read:${t}`);
                return { data: { max_branches: maxBranches }, error: null };
            } }) }),
        }),
        rpc: async (fn, args) => {
            log.push(`rpc:${fn}:${args.p_on}`);
            return { data: { ok: true }, error: null };
        },
    };
    const app = {
        language: 'ar',
        user: { id: 'store-1' },
        updateDeal: async (d) => {
            log.push(`save:${d.status}:${d.quantity}`);
            if (saveGate) await saveGate.p;
            return saveOk;
        },
        deleteDeal: async (id) => { log.push(`delete:${id}`); return deletes; },
        customAlert: async (m) => { log.push(`alert:${String(m).split('\n')[0]}`); },
        customConfirm: async (m) => { log.push(`confirm:${String(m).slice(0, 18)}`); return confirmAnswer; },
    };
    const history = { push: (u) => log.push(`go:${u}`) };
    const stubs = {
        'context/AppContext': { useApp: () => app },
        'services/supabaseClient': { supabase },
    };
    const cache = new Map();
    const loadFile = (abs) => {
        if (cache.has(abs)) return cache.get(abs).exports;
        const rel = path.relative(ROOT, abs);
        let code = fs.readFileSync(abs, 'utf8');
        if (rel === HOOK) {
            for (const { anchor, to } of mutations) {
                if (code.split(anchor).length - 1 !== 1) throw new Error(`مرساةُ الكسرة ليست فريدة: ${anchor.slice(0, 50)}`);
                code = code.replace(anchor, () => to);
            }
        }
        const js = ts.transpileModule(code, {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true },
        }).outputText;
        const mod = { exports: {} };
        cache.set(abs, mod);
        const req = (id) => {
            if (id === 'react') return MR;
            if (id === 'react-router-dom') return { useHistory: () => history };
            for (const [k, v] of Object.entries(stubs)) if (id.endsWith('/' + k)) return v;
            if (id.startsWith('.')) {
                const base = path.join(path.dirname(abs), id);
                for (const ext of ['.ts', '.tsx']) if (fs.existsSync(base + ext)) return loadFile(base + ext);
            }
            return Module.createRequire(abs)(id);
        };
        new Function('module', 'exports', 'require', js)(mod, mod.exports, req);
        return mod.exports;
    };
    const { useStoreDealActions } = loadFile(path.join(ROOT, HOOK));
    const state = { max: 3, tab: 'past' };
    const render = () => MR.render(() => useStoreDealActions({
        ownerMaxLocations: state.max,
        setOwnerMaxLocations: (n) => { state.max = n; log.push(`max:${n}`); },
        setViewTab: (t) => { state.tab = t; log.push(`tab:${t}`); },
    }));
    return { log, render, state, saveGate };
};

const now = Date.now();
/** عرضٌ نفدت كمّيتُه وانتهى عمرُه، في موقعٍ واحد أو أكثر. */
const deal = (extra = {}) => ({
    id: 'd1', status: 'expired', soldOut: true, quantity: 0, initialQuantity: 7,
    createdAt: now - 10 * 3600e3, expiresInMinutes: 60, locationId: 'L1', mapLocation: { lat: 24.7, lng: 46.6 },
    ...extra,
});
const twoPlaces = { locations: [{ id: 'primary' }, { id: 'b2', locationId: 'L2', lat: 21.5, lng: 39.2 }] };

const scenarios = {
    async renew(opts) {
        const w = world(opts);
        await w.render().reActivateDeal(deal());
        return w;
    },
    async overCap(opts) {
        const w = world({ ...opts, maxBranches: 1 });
        await w.render().reActivateDeal(deal(twoPlaces));
        return w;
    },
    async rejected(opts) {
        const w = world({ ...opts, saveOk: false });
        await w.render().reActivateDeal(deal());
        return w;
    },
    async pause(opts) {
        const w = world(opts);
        await w.render().togglePauseDeal(deal({ status: 'active', soldOut: false, quantity: 4, createdAt: now }));
        return w;
    },
    async resume(opts) {
        const w = world(opts);
        await w.render().togglePauseDeal(deal({ status: 'paused', soldOut: false, quantity: 4, createdAt: now }));
        return w;
    },
    async del(opts) {
        const w = world(opts);
        await w.render().handleDeleteDeal('d1');
        return w;
    },
    async delFails(opts) {
        const w = world({ ...opts, deletes: false });
        await w.render().handleDeleteDeal('d1');
        return w;
    },
    async delNo(opts) {
        const w = world({ ...opts, confirmAnswer: false });
        await w.render().handleDeleteDeal('d1');
        return w;
    },
    async doubleTap(opts) {
        const w = world({ ...opts, holdSave: true });
        const first = w.render().reActivateDeal(deal());
        for (let i = 0; i < 20 && !w.log.some((l) => l.startsWith('save:')); i++) await tick();
        const again = w.render();                       // رسمٌ بعد `setBusyDealId` — كما يفعل React
        const busyNow = again.busyDealId;
        // 🪤 لا يُنتظر النداءُ الثاني قبل فتح البوّابة: إن لم يحرسه شيءٌ بلغ الحفظَ المعلَّق نفسَه، فانتظارُه
        //    قبل الفتح تعلّقٌ لا فشلٌ يُقرأ (قِيس: الكسرةُ أوقفت الاختبارَ كلَّه بدل أن تُسقط ⑦).
        const second = again.reActivateDeal(deal());
        for (let i = 0; i < 20; i++) await tick();
        w.saveGate.open();
        await first; await second;
        const after = w.render().busyDealId;
        return Object.assign(w, { busyNow, after });
    },
    async declined(opts) {
        const w = world({ ...opts, confirmAnswer: false });
        await w.render().reActivateDeal(deal());
        return w;
    },
};

/** يُعيد قائمةَ الإخفاقات (فارغةٌ = سليم). */
const verify = async (mutations = []) => {
    const bad = [];
    const need = (name, ok, got) => { if (!ok) bad.push(`${name} — ${got}`); };
    const run = async (n) => { stage = n; return scenarios[n]({ mutations }); };

    let w = await run('renew');
    const L = w.log;
    const iSold = L.indexOf('rpc:merchant_set_sold_out:false');
    const iSave = L.findIndex((l) => l.startsWith('save:'));
    need('① إطفاءُ «نفد» قبل الحفظ', iSold !== -1 && iSave !== -1 && iSold < iSave, L.join(' | '));
    need('① حفظٌ بـactive وكمّيةٍ مستعادة', L.includes('save:active:7'), L.join(' | '));
    need('① ثمّ تبويبُ «النشطة»', w.state.tab === 'active' && L.includes('read:store_profiles'), L.join(' | '));

    w = await run('overCap');
    need('② رسالةُ السقف ثمّ نموذجُ التعديل بلا حفظ',
        w.log.some((l) => l.startsWith('alert:⚠️')) && w.log.some((l) => l.startsWith('go:/seller?tab=form&edit=d1'))
        && !w.log.some((l) => l.startsWith('save:')), w.log.join(' | '));
    need('② السقفُ المحلّيُّ يُحدَّث إلى المقروء من الخادم', w.state.max === 1, `max=${w.state.max}`);

    w = await run('rejected');
    need('③ رفضُ القاعدة ⇒ نموذجُ التعديل، والتبويبُ كما هو',
        w.log.some((l) => l.startsWith('go:/seller?tab=form&edit=d1')) && w.state.tab === 'past', w.log.join(' | '));

    w = await run('pause');
    need('④ الإيقاف: paused بلا قراءة سقف ثمّ «السابقة»',
        w.log.includes('save:paused:4') && !w.log.includes('read:store_profiles') && w.state.tab === 'past'
        && w.log.includes('tab:past'), w.log.join(' | '));

    w = await run('resume');
    need('⑤ التفعيل: قراءةُ السقف ثمّ active ثمّ «النشطة»',
        w.log.includes('read:store_profiles') && w.log.includes('save:active:4') && w.state.tab === 'active', w.log.join(' | '));

    w = await run('del');
    need('⑥ الحذفُ بعد «موافق» ثمّ رسالةُ نجاح', w.log.includes('delete:d1') && w.log.some((l) => l.startsWith('alert:🗑️')), w.log.join(' | '));
    w = await run('delFails');
    need('⑥ وحذفٌ لم يصل لا يُقال عنه «حُذف»', w.log.includes('delete:d1') && !w.log.some((l) => l.startsWith('alert:🗑️')), w.log.join(' | '));
    w = await run('delNo');
    need('⑥ و«إلغاء» لا يحذف', !w.log.includes('delete:d1'), w.log.join(' | '));

    w = await run('doubleTap');
    const confirms = w.log.filter((l) => l.startsWith('confirm:')).length;
    const saves = w.log.filter((l) => l.startsWith('save:')).length;
    need('⑦ ضغطةٌ ثانيةٌ أثناء الانشغال لا تسأل ولا تحفظ', w.busyNow === 'd1' && confirms === 1 && saves === 1,
        `busy=${w.busyNow} · confirms=${confirms} · saves=${saves}`);
    need('⑦ والانشغالُ يُرفع بعد الحفظ', w.after === null, `after=${w.after}`);

    w = await run('declined');
    need('⑧ «إلغاء» التجديد لا يقرأ ولا يكتب', w.log.length === 1 && w.log[0].startsWith('confirm:'), w.log.join(' | '));
    return bad;
};

const BREAKS = [
    { name: 'حذفُ إطفاء «نفد»', expect: '①', mutations: [{ anchor: '            await clearSoldOut(deal);\n', to: '' }] },
    { name: 'إسقاطُ تحديث السقف المحلّيّ', expect: '②',
        mutations: [{ anchor: 'if (liveMax !== ownerMaxLocations) setOwnerMaxLocations(liveMax);', to: '' }] },
    { name: 'رفضُ القاعدة لا ينقل إلى التعديل', expect: '③',
        mutations: [{ anchor: "                history.push(`/seller?tab=form&edit=${deal.id}&origin=expired&source=store&told=1`);\n                return;\n            }\n            setViewTab('active');",
            to: "                return;\n            }\n            setViewTab('active');" }] },
    { name: 'التفعيلُ بلا مواءمةٍ مع الباقة', expect: '⑤',
        mutations: [{ anchor: 'const prepared = await prepareDealForActivation(deal, { restoreQuantity: false });', to: 'const prepared = deal;' }] },
    { name: 'الإيقافُ ينقل إلى «النشطة»', expect: '④',
        mutations: [{ anchor: "setViewTab(isCurrentlyPaused ? 'active' : 'past');", to: "setViewTab('active');" }] },
    { name: 'الحذفُ بلا انتظار «موافق»', expect: '⑥', mutations: [{ anchor: 'if (await askDealDelete(dealId, isRTL, customConfirm) && ', to: 'if ((await askDealDelete(dealId, isRTL, customConfirm), true) && ' }] },
    { name: '«حُذف» ولم يُحذف', expect: '⑥', mutations: [{ anchor: 'customConfirm) && await deleteDeal(dealId))', to: 'customConfirm) && (await deleteDeal(dealId), true))' }] },
    { name: 'حارسُ الضغطة الثانية في «تجديد»', expect: '⑦',
        mutations: [{ anchor: "        if (busyDealId) return;\n        const confirmed = await customConfirm(isRTL ? 'هل تريد تجديد", to: "        const confirmed = await customConfirm(isRTL ? 'هل تريد تجديد" }] },
    { name: 'الانشغالُ لا يُرفع', expect: '⑦', mutations: [{ anchor: '            setViewTab(\'active\');\n        } finally {\n            setBusyDealId(null);', to: '            setViewTab(\'active\');\n        } finally {\n            void 0;' }] },
];

(async () => {
    let pass = 0, fail = 0;
    const bad = await verify();
    if (bad.length) { bad.forEach((b) => console.log(`  ✗ ${b}`)); fail += bad.length; }
    else { console.log('  ✓ الخطّافُ الحقيقيّ: تجديد · سقف · رفض · إيقاف · تفعيل · حذف · ضغطةٌ ثانية · إلغاء'); pass++; }

    for (const b of BREAKS) {
        let got;
        try { got = await verify(b.mutations); } catch (e) { got = [`انهيار: ${e.message}`]; }
        const hit = got.some((x) => x.startsWith(b.expect));
        if (hit) { console.log(`  ✓ الكسرة «${b.name}» تُسقط ${b.expect}`); pass++; }
        else { console.log(`  ✗ الكسرة «${b.name}» لم تُسقط ${b.expect}: ${got.join(' ؛ ') || 'مرّ كلُّ شيء'}`); fail++; }
    }
    stage = 'النهاية';
    console.log(`\n${fail ? '❌' : '✅'} أزرارُ عروض «صفحتي»: ${pass} ناجحاً · ${fail} فاشلاً`);
    process.exit(fail ? 1 : 0);
})();
