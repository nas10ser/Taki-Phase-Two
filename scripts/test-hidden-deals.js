#!/usr/bin/env node
/**
 * العرضُ الذي تخفيه الإدارة: يُخفى بسببٍ يصل التاجر، ويعود من هنا وحده (v17.45).
 * ════════════════════════════════════════════════════════════════════════════
 * المستودعُ ونافذةُ الإخفاء وبطاقةُ «عروض أخفتها الإدارة» وبطاقةُ البلاغ تُشغَّل كما تُشحن؛ والخادمُ وحده وهميّ،
 * ويردّ ما تردّه `admin_hide_deal` و`admin_hidden_deals` (وقاعدةٌ لم تصلها الهجرةُ تردّ `PGRST202`).
 */
'use strict';
const React = require('react');
const { makeLoader, live, read } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

process.exitCode = 1;
let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const REPO = 'src/repositories/hiddenDealsRepository.ts';
const HOOK = 'src/components/admin/useHideDeal.ts';
const CARD = 'src/components/admin/HiddenDealsCard.tsx';
const REPORTS = 'src/pages/admin/AdminReports.tsx';
const MODERATION = 'src/pages/admin/AdminModeration.tsx';
const h = React.createElement;
const kit = makeLoader()('src/components/admin/ui/index.ts');
/** القسمُ وحده يُبدَّل: يفتح ويطوي بحالته، والقائمةُ داخله هي السؤال. */
const ui = { ...kit, AdmSection: ({ title, badge, children }) => h('section', null, h('h2', null, title), badge && h('b', null, `شارة:${badge.text}`), children) };

const row = (n, over = {}) => ({ deal_id: `d${n}`, name: `عرض ${n}`, store_id: 's1', store: 'متجر', reason: 'صورة لا تخصّ المنتج', hidden_at: '2026-12-24T09:00:00Z', ...over });
const world = (o = {}, patched = {}) => {
    const w = {
        said: [], asked: [], calls: [], confirm: true, prompt: '  سببٌ واضح  ', gate: null,
        answer: { admin_hide_deal: { data: { ok: true, hidden: true, status: 'paused' }, error: null }, admin_hidden_deals: { data: { total: 1, rows: [row(1)] }, error: null } }, ...o,
    };
    const supabase = { rpc: async (fn, args) => {
        w.calls.push([fn, args]);
        const a = w.answer[fn];
        if (!a) throw new Error(`نداءٌ لا يُتوقَّع: ${fn}`);
        const r = typeof a === 'function' ? a(args) : a;
        if (w.gate) await w.gate;
        if (r === 'cut') throw new TypeError('Failed to fetch');
        return r;
    } };
    const useApp = () => ({
        customAlert: async (m) => { w.said.push(m); }, customConfirm: async (m) => { w.asked.push(m); return w.confirm; },
        customPrompt: async (m, o) => { w.asked.push(m); w.button = o?.confirmLabel; return w.prompt; }, hasPermission: () => true, language: 'ar', user: { id: 'a1' },
    });
    w.load = makeLoader({ stubs: { 'services/supabaseClient': { supabase }, 'context/AppContext': { useApp }, ui, 'components/admin/ui': ui }, patched });
    return w;
};
const refused = (error) => ({ admin_hide_deal: { data: { ok: false, error }, error: null } });

const cases = async (patched = {}) => {
    const at = (o) => world(o, patched);
    const repo = (o) => { const w = at(o); return [w.load(REPO).hiddenDealsRepository, w]; };
    const list = async (answer) => repo({ answer: { admin_hidden_deals: answer } })[0].list();
    const full = await list({ data: { total: '3', rows: [row(1), { deal_id: 'd2', name: '  ', store: null, reason: null, hidden_at: null }] }, error: null });
    const [r1, w1] = repo(); await r1.list(50); await r1.hide('d1', 'سبب'); await r1.restore('d1');
    const why = async (code) => (await repo({ answer: refused(code) })[0].restore('d1')).message;
    const said = async (message) => (await repo({ answer: { admin_hide_deal: { data: null, error: { message } } } })[0].hide('d1', 'س')).message;
    const back = async (status) => (await repo({ answer: { admin_hide_deal: { data: { ok: true, status }, error: null } } })[0].restore('d1'));

    const hook = async (o) => { const w = at(o); const Probe = () => { w.hide = w.load(HOOK).default(); return null; }; live(Probe); w.got = await w.hide('d9', 'قهوة'); return w; };
    const done = await hook(); const left = await hook({ prompt: null }); const thin = await hook({ prompt: ' لا ' });
    const no = await hook({ answer: refused('DEAL_DELETED') });

    const card = async (o) => { const w = at(o); w.ui = live(w.load(CARD).default, { refresh: 0 }); await w.ui.settle(); return w; };
    const pages = (args) => ({ data: { total: 3, rows: args.p_offset ? [row(2), row(3)] : [row(1), row(2)] }, error: null });
    const shown = await card();
    const none = await card({ answer: { admin_hidden_deals: { data: { total: 0, rows: [] }, error: null } } });
    const old = await card({ answer: { admin_hidden_deals: { data: null, error: { code: 'PGRST202', message: 'x' } } } });
    const off = await card({ answer: { admin_hidden_deals: 'cut' } }); const offText = off.ui.text();
    off.answer.admin_hidden_deals = { data: { total: 1, rows: [row(7)] }, error: null };
    if (off.ui.buttons('إعادة المحاولة').length) await off.ui.press('إعادة المحاولة');
    const many = await card({ answer: { admin_hidden_deals: pages } }); const first = many.ui.text(); if (many.ui.buttons('عرض المزيد').length) await many.ui.press('عرض المزيد');
    const stuck = await card({ answer: { admin_hidden_deals: (a) => (a.p_offset ? 'cut' : pages(a)) } }); if (stuck.ui.buttons('عرض المزيد').length) await stuck.ui.press('عرض المزيد');
    const lift = async (o) => { const w = await card(o); w.calls.length = 0; w.answer.admin_hidden_deals = o.after ?? w.answer.admin_hidden_deals; if (w.ui.buttons('ارفع الإخفاء').length) await w.ui.press('ارفع الإخفاء'); await w.ui.settle(); return w; };
    const empty = { data: { total: 0, rows: [] }, error: null };
    const with_ = (status) => ({ admin_hidden_deals: { data: { total: 1, rows: [row(1)] }, error: null }, admin_hide_deal: { data: { ok: true, status }, error: null } });
    const live1 = await lift({ answer: with_('active'), after: empty }); const paused = await lift({ answer: with_('paused'), after: empty });
    const kept = await lift({ answer: with_('active'), confirm: false });
    const gone = await lift({ answer: { ...with_('active'), ...refused('NOT_HIDDEN') } });

    /** بطاقةُ البلاغ بنصّها، ومن يملك الإذنَ وحده يرى الزرّ. */
    const src = patched[REPORTS] ?? read(REPORTS);
    const { ReportCard } = makeLoader({ stubs: { 'services/supabaseClient': { supabase: {} }, supabaseClient: { supabase: {} }, 'context/AppContext': { useApp: () => ({}) }, 'components/admin/ui': ui, 'components/admin/Tooltip': { Tooltip: ({ children }) => children } }, patched: { ...patched, [REPORTS]: `${src}\nexport { ReportCard };\n` } })(REPORTS);
    const pressed = [];
    const report = (over, may = true) => live(ReportCard, { report: { id: 'r1', status: 'open', reason: 'spam', created_at: '2026-12-24T09:00:00Z', ...over }, onOpenAccount() {}, onStatusChange() {}, onHideDeal: may ? (id, name) => pressed.push([id, name]) : undefined });
    const named = report({ deal_id: 'd5', deal_name: ' قهوة ' }); if (named.buttons('أخفِ العرض').length) await named.press('أخفِ العرض');
    const link = named.all((e) => e.type === 'a').map((e) => e.props.href);
    const plain = report({}); const looks = report({ deal_id: 'd5', deal_name: null }, false);

    return {
        list: !!full && full.total === 3 && full.rows[0].name === 'عرض 1' && full.rows[1].name === 'عرض بلا اسم' && full.rows[1].store === 'متجر بلا اسم' && full.rows[1].reason === '',
        states: (await list({ data: null, error: { code: 'PGRST202' } })) === 'missing' && (await list({ data: null, error: { code: '42501' } })) === null && (await list('cut')) === null && (await list({ data: {}, error: null })) === null,
        sent: JSON.stringify(w1.calls) === JSON.stringify([['admin_hidden_deals', { p_limit: 50, p_offset: 50 }], ['admin_hide_deal', { p_deal_id: 'd1', p_hide: true, p_reason: 'سبب' }], ['admin_hide_deal', { p_deal_id: 'd1', p_hide: false, p_reason: null }]]),
        reasons: /لم يعد موجوداً/.test(await why('NOT_FOUND')) && /حذف التاجر/.test(await why('DEAL_DELETED')) && /لا إخفاء/.test(await why('NOT_HIDDEN')) && /اكتب سبب/.test(await why('REASON_REQUIRED')) && /لم يصل الطلب/.test(await why('X_NEW')),
        words: (await said('⚠️ لا تملك هذا الإذن.')) === '⚠️ لا تملك هذا الإذن.' && /^لم يصل الطلب/.test(await said('permission denied for function')),
        active: (await back('active')).active === true && (await back('paused')).active === false,
        hide: done.got === true && done.calls.length === 1 && done.calls[0][1].p_reason === 'سببٌ واضح' && /«قهوة»/.test(done.asked[0]) && done.button === 'أخفِ العرض' && /أُخفي العرض/.test(done.said[0]),
        leave: left.got === false && !left.calls.length && !left.said.length && thin.got === false && !thin.calls.length && /سبباً واضحاً/.test(thin.said[0]),
        denied: no.got === false && no.said.length === 1 && /حذف التاجر/.test(no.said[0]),
        shown: /شارة:1/.test(shown.ui.text()) && /عرض 1/.test(shown.ui.text()) && /24 ديسمبر 2026/.test(shown.ui.text()) && /السبب: صورة لا تخصّ المنتج/.test(shown.ui.text()) && !shown.ui.buttons('عرض المزيد').length,
        none: /لا عرض مخفي الآن/.test(none.ui.text()) && !/شارة:/.test(none.ui.text()), old: old.ui.text().trim() === '',
        off: /لم تصل قائمة العروض/.test(offText) && !/لا عرض مخفي/.test(offText) && /عرض 7/.test(off.ui.text()),
        more: !/عرض 3/.test(first) && /عرض 3/.test(many.ui.text()) && many.ui.buttons('ارفع الإخفاء').length === 3 && !many.ui.buttons('عرض المزيد').length,
        stuck: stuck.said.length === 1 && /بقية القائمة/.test(stuck.said[0]) && /عرض 1/.test(stuck.ui.text()),
        back: /عاد نشطاً/.test(live1.said[0]) && /لا عرض مخفي/.test(live1.ui.text()) && /متوقف الآن/.test(paused.said[0]) && !/عاد نشطاً/.test(paused.said[0]),
        kept: kept.calls.length === 0 && kept.said.length === 0 && /عرض 1/.test(kept.ui.text()), gone: gone.said.length === 1 && /لا إخفاء/.test(gone.said[0]),
        report: /قهوة/.test(named.text()) && link.includes('/deal/d5') && JSON.stringify(pressed) === '[["d5","قهوة"]]', plain: !/العرض:/.test(plain.text()) && !plain.buttons('أخفِ العرض').length,
        look: /عرض بلا اسم/.test(looks.text()) && !looks.buttons('أخفِ العرض').length,
    };
};
const NAMES = {
    list: 'القائمةُ تُقرأ، وما لا اسمَ له يُقال', states: 'قاعدةٌ بلا الهجرة غيرُ قراءةٍ تعذّرت، والجوابُ المشوّه تعذّر', sent: 'ما يُرسل: الصفحةُ التالية، والإخفاءُ بسببه، ورفعُه بلا سبب',
    reasons: 'كلُّ رفضٍ يقوله الخادمُ بكلمةٍ يفهمها الإنسان', words: 'ورسالتُه العربيّةُ كما هي، والإنجليزيّةُ لا تُعرض', active: 'ويُقال أعاد ظاهراً أم متوقّفاً',
    hide: 'الإخفاءُ يطلب السببَ ويُرسله مقلَّماً ويقول ما وقع', leave: 'ومن رجع لم يُخفِ شيئاً، والسببُ القصيرُ لا يُرسل', denied: 'وإخفاءٌ لم يقع لا يُقال عنه وقع',
    shown: 'البطاقةُ: الاسمُ والمتجرُ واليومُ والسبب والعدد', none: 'والفارغةُ تقول ذلك', old: 'وقاعدةٌ بلا الهجرة: لا بطاقة', off: 'وقراءةٌ تعذّرت لا تقول «لا عرض»، والإعادةُ تنجح',
    more: 'و«المزيد» يُكمل القائمةَ بلا تكرار', stuck: 'وإن تعذّر قيل ذلك وبقي المعروض', back: 'رفعُ الإخفاء يقول ظهر أم بقي متوقّفاً، ثمّ تُعاد القراءة',
    kept: 'ومن رجع لم يُرفع عنده شيء', gone: 'ورفعٌ لم يقع يُقال سببُه', report: 'البلاغُ يُسمّي عرضَه ويفتحه، والزرُّ يُخفيه هو', plain: 'وبلاغٌ بلا عرضٍ كما كان', look: 'ومن لا يملك الإذنَ يرى الاسمَ بلا زرّ',
};
/** الشاشتان تسألان الإذنَ نفسَه، والقائمةُ تُعاد بعد كلّ إخفاء. */
const wired = ({ reports, moderation, board }) => ({
    board: board.includes("{deal.status === 'paused' ? (isRTL ? 'متوقف ⏸️' : 'Paused ⏸️') : (isRTL ? 'منتهي ⏳' : 'Expired ⏳')}"),
    reports: reports.includes("const mayHide = hasPermission('action_delete_deals');") && reports.includes('onHideDeal={mayHide ? (id, name) => void hideDeal(id, name) : undefined}'),
    moderation: moderation.includes("const canAct = hasPermission('action_delete_deals');") && moderation.includes('{canAct && <HiddenDealsCard refresh={hides} />}') && moderation.includes('if (await hide(f.ref_id)) setHides((n) => n + 1);'),
});

(async () => {
    console.log('العرضُ الذي تخفيه الإدارة');
    const got = await cases();
    for (const [k, name] of Object.entries(NAMES)) check(name, got[k]);
    const both = { reports: read(REPORTS), moderation: read(MODERATION), board: read('src/pages/SellerDashboard.tsx') };
    check('وزرُّ البلاغات لمن يملك حذفَ العروض وحده', wired(both).reports); check('وشاشةُ المخالفات كذلك، وقائمتُها تُعاد بعد كلّ إخفاء', wired(both).moderation);
    check('وعرضٌ متوقّفٌ عند التاجر يُقال عنه «متوقف» لا «منتهي»', wired(both).board);
    console.log('\n🔨 كلُّ وعدٍ يُكسر وحده فيسقط');
    const breakOf = makeBreakOf(check);
    const broken = (name, file, from, to, mustFail, mustPass) => breakOf(name, read(file), from, to, (s) => cases({ [file]: s }), mustFail, mustPass)();
    await broken('زرُّ الإخفاء اسمُه «إرسال» (كما كان)', 'src/components/admin/useHideDeal.ts', ", { confirmLabel: 'أخفِ العرض' }", '', ['hide'], []);
    await broken('قاعدةٌ قديمةٌ تُحسب عطلاً', REPO, "error.code === 'PGRST202' ? 'missing' : null", 'null', ['states', 'old'], ['off', 'list']);
    await broken('قراءةٌ تعذّرت تصير «لا عرض»', REPO, 'if (!d || !Array.isArray(d.rows)) return null;', 'if (!d || !Array.isArray(d.rows)) return { total: 0, rows: [] };', ['states'], ['list', 'none']);
    await broken('الصفحةُ التالية هي الأولى', REPO, 'p_offset: offset', 'p_offset: 0', ['sent', 'more'], ['shown', 'off']);
    await broken('الرفعُ يُخفي', REPO, 'setHidden(dealId, false, null)', 'setHidden(dealId, true, null)', ['sent'], ['reasons', 'hide']);
    await broken('رفضٌ يُقرأ نجاحاً', REPO, 'return r.ok ?', 'return data ?', ['reasons', 'denied', 'gone'], ['hide', 'list']);
    await broken('رسالةُ الخادم الخامّ تُعرض', REPO, 'isOurArabic(error.message) ? error.message : FAILED', 'error.message', ['words'], ['reasons']);
    await broken('«ظاهرٌ» دائماً', REPO, "active: r.status === 'active'", 'active: true', ['active', 'back'], ['kept', 'gone']);
    await broken('سببٌ من حرفين يُرسل', HOOK, 'reason.length < 3', 'reason.length < 1', ['leave'], ['hide', 'denied']);
    await broken('إخفاءٌ لم يقع يقول «أُخفي»', HOOK, "r.ok ? '🚫 أُخفي العرض ووصل التاجر السبب.' : `❌ ${r.message}`", "'🚫 أُخفي العرض ووصل التاجر السبب.'", ['denied'], ['hide', 'leave']);
    await broken('«المزيد» يُكرّر', CARD, 'page.rows.filter((r) => !have.has(r.dealId))', 'page.rows', ['more'], ['shown', 'stuck']);
    await broken('الرفعُ بلا سؤال', CARD, 'if (!yes) return;', '', ['kept'], ['back', 'gone']);
    await broken('القائمةُ لا تُعاد بعد الرفع', CARD, '        await load();\n        if (!r.ok)', '        if (!r.ok)', ['back'], ['kept', 'more']);
    await broken('بطاقةُ البلاغ بلا اسم العرض', REPORTS, '{r.deal_id && (', '{false && (', ['report', 'look'], ['plain']);
    await broken('الزرُّ لمن لا يملكه', REPORTS, '{onHideDeal && <AdmButton', '{<AdmButton', ['look'], ['report', 'plain']);
    await breakOf('البلاغاتُ بلا سؤالٍ عن الإذن', both.reports, "const mayHide = hasPermission('action_delete_deals');", 'const mayHide = true;', (s) => wired({ ...both, reports: s }), ['reports'], ['moderation'])();
    await breakOf('القائمةُ لا تعرف أن عرضاً أُخفي للتوّ', both.moderation, 'if (await hide(f.ref_id)) setHides((n) => n + 1);', 'await hide(f.ref_id);', (s) => wired({ ...both, moderation: s }), ['moderation'], ['reports'])();
    await breakOf('المتوقّفُ يُقال عنه «منتهي» (كما كان)', both.board, "deal.status === 'paused' ? (isRTL ? 'متوقف ⏸️' : 'Paused ⏸️') : ", '', (b) => wired({ ...both, board: b }), ['board'], ['reports', 'moderation'])();
    console.log(`\n${fail ? '❌' : '✅'} العروضُ المخفيّة: ${pass} ناجحاً · ${fail} فاشلاً`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ تعذّر التشغيل:', e); process.exitCode = 1; });
