#!/usr/bin/env node
/**
 * الردُّ والإعجابُ والحذفُ في قائمة التعليقات: يُرى أثرُها حيث ضُغطت (v17.45).
 * ═══════════════════════════════════════════════════════════════════════════
 * صفحةُ العرض تعرض تعليقاتٍ من مصدرين: ما حُمّل مع العروض (يعرفه `AppContext`)، وصفحاتُ `browse_store_ratings`
 * (لا يعرفها). فضغطةٌ نجحت على تعليقٍ من الثاني كانت لا تُغيّر شيئاً أمام صاحبها، والمحذوفُ يبقى ظاهراً.
 * الخطّافُ والقائمةُ والأفعالُ الثلاثةُ من `AppContext.tsx` تُشغَّل كما تُشحن؛ والخادمُ وحده وهميّ.
 */
'use strict';
const React = require('react');
const { makeLoader, live, read } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

process.exitCode = 1;
let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const CONTEXT = 'src/context/AppContext.tsx';
const HOOK = 'src/hooks/useStoreReviews.ts';
const PAGE = 'src/pages/DealDetails.tsx';
const ACTS = 'src/context/__reviewActs.tsx';
const AR = /[؀-ۿ]/;

/** الأفعالُ الثلاثةُ بنصّها من `AppContext`، في وحدةٍ تأخذ ما كان حولها. */
const actsOf = (source) => {
    const a = source.indexOf('    const addReply = useCallback('), z = source.indexOf('    // Booking logic - uses');
    if (a < 0 || z < a) throw new Error('لم تُوجد أفعالُ التعليقات في AppContext');
    return `export const make = ({ useCallback, setDeals, user, language, customAlert }: any) => {\n${source.slice(a, z)}\n    return { addReply, toggleRatingLike, removeRating };\n};\n`;
};
const review = (id, over = {}) => ({ id, deal_id: 'd1', item_name: 'عرض', user_name: 'مشترٍ', score: 5, comment: `تعليق ${id}`, created_at: '2026-12-01T10:00:00Z', reply: null, like_count: 2, liked_by_me: false, is_mine: false, ...over });

const open = async (o = {}, patched = {}) => {
    const { [CONTEXT]: context, ...rest } = patched;
    const w = {
        user: { id: 'u1', userType: 'seller' }, language: 'ar', owner: true, said: [], calls: [], fails: false, answer: true,
        deals: [{ id: 'd1', storeId: 's1', ratings: [] }], rows: [review('r1'), review('r2')], ...o,
    };
    const answer = { set_rating_reply: null, delete_rating: null, toggle_rating_like: [{ like_count: 3, liked: true }] };
    const load = makeLoader({
        stubs: { 'services/supabaseClient': { supabase: { rpc: async (fn, a) => {
            if (fn === 'browse_store_ratings') return { data: { ok: true, rows: w.rows, has_more: false, total: w.rows.length, total_all: w.rows.length }, error: null };
            if (!(fn in answer)) throw new Error(`نداءٌ لا يُتوقَّع: ${fn}`);
            w.calls.push([fn, a]);
            return w.fails ? { data: null, error: { message: 'boom_code' } } : { data: answer[fn], error: null };
        } } } },
        globals: { console: { ...console, error() {}, warn() {} } },      // «boom_code» مقصودٌ هنا
        patched: { ...rest, [ACTS]: actsOf(context || read(CONTEXT)) },
    });
    const { useStoreReviews } = load(HOOK);
    const { ReviewList } = load('src/components/ReviewList.tsx');
    const quiet = { useCallback: (fn) => fn, setDeals: (fn) => { w.deals = fn(w.deals); }, user: w.user, language: w.language, customAlert: async (m) => { w.said.push(m); } };
    const acts = load(ACTS).make(quiet);
    /** ما تفعله صفحةُ العرض بالقائمة: دمجُ المحلّيّ فوق الخادم، ثمّ الأفعالُ كما تُمرَّر إليها. */
    const Screen = () => {
        const feed = useStoreReviews('s1');
        const [active, setActive] = React.useState(null);
        const [drafts, setDrafts] = React.useState({});
        w.feed = feed;
        const rows = new Map(feed.rows.map((r) => [r.id, r]));
        for (const d of w.deals) for (const r of d.ratings) rows.set(r.id, { ...r, dealId: d.id });
        return React.createElement(ReviewList, {
            rows: [...rows.values()], state: feed.state, onRetry: feed.reload, user: w.user, isRTL: w.language === 'ar', isOwner: w.owner, filterActive: false,
            activeReplyId: active, setActiveReplyId: setActive, replyDrafts: drafts, setReplyDrafts: setDrafts,
            customConfirm: async () => w.answer, ...feed.mirror(acts),
        });
    };
    w.ui = live(Screen);
    await w.ui.settle();
    w.reply = async (text) => {
        await w.ui.press(w.language === 'ar' ? 'الرد على هذا التعليق' : 'Reply to this review');
        w.ui.all((e) => e.type === 'textarea')[0].props.onChange({ target: { value: text } });
        w.ui.draw();
        await w.ui.press(w.language === 'ar' ? 'إرسال الرد' : 'Send Reply');
        await w.ui.settle();
    };
    return w;
};

const cases = async (patched = {}) => {
    const one = { rows: [review('r1')] };
    const at = (o = {}) => open({ ...one, ...o }, patched);
    const ok = await at(); await ok.reply('  شكراً لك  ');
    const lost = await at({ fails: true }); await lost.reply('شكراً لك');
    const held = lost.ui.all((e) => e.type === 'textarea').some((e) => e.props.value === 'شكراً لك'); await lost.ui.press('إلغاء');
    const drop = await at({ rows: [review('r1', { reply: 'ردٌّ قديم' })] }); const had = /ردٌّ قديم/.test(drop.ui.text()); await drop.ui.press('حذف الرد');
    const like = await at({ owner: false, user: { id: 'b1', userType: 'buyer' } }); const cold = like.ui.text(); await like.ui.press('إعجاب');
    const mine = await open({ owner: false, user: { id: 'b1', userType: 'buyer' }, rows: [review('r1', { is_mine: true }), review('r2')] }, patched);
    const before = mine.feed.totalAll; await mine.ui.press('حذف التعليق');
    const kept = await at({ owner: false, user: { id: 'b1', userType: 'buyer' }, rows: [review('r1', { is_mine: true })], fails: true }); await kept.ui.press('حذف التعليق');
    const en = await at({ language: 'en', fails: true, owner: false, user: { id: 'b1', userType: 'buyer' }, rows: [review('r1', { is_mine: true })] }); await en.ui.press('Delete review');
    const near = { id: 'r1', userId: 'b9', userName: 'م', score: 4, comment: 'محلّيّ', date: '2026-12-01', reply: 'السابق', likedBy: [], likeCount: 0 };
    const local = await at({ deals: [{ id: 'd1', storeId: 's1', ratings: [near] }], fails: true }); await local.ui.press('تعديل الرد');
    local.ui.all((e) => e.type === 'textarea')[0].props.onChange({ target: { value: 'الجديد' } }); local.ui.draw(); await local.ui.press('حفظ التعديل');
    const localGone = await at({ deals: [{ id: 'd1', storeId: 's1', ratings: [near] }], owner: false, user: { id: 'b9', userType: 'buyer' } }); await localGone.ui.press('حذف التعليق');
    return {
        reply: JSON.stringify(ok.calls) === '[["set_rating_reply",{"p_rating_id":"r1","p_reply":"شكراً لك"}]]' && /ردك:/.test(ok.ui.text()) && /شكراً لك/.test(ok.ui.text()) && ok.ui.all((e) => e.type === 'textarea').length === 0,
        kept: held && !/ردك:/.test(lost.ui.text()) && lost.said.length === 1 && !/boom_code/.test(lost.said[0]),
        dropped: had && !/ردٌّ قديم/.test(drop.ui.text()),
        like: /🤍\s*2(\D|$)/.test(cold) && /❤️/.test(like.ui.text()) && /❤️\s*3(\D|$)/.test(like.ui.text()),
        gone: before === 2 && !/تعليق r1/.test(mine.ui.text()) && /تعليق r2/.test(mine.ui.text()) && mine.feed.totalAll === 1 && mine.feed.total === 1,
        refused: /تعليق r1/.test(kept.ui.text()) && kept.said.length === 1 && /لم يُحذف التعليق/.test(kept.said[0]),
        english: en.said.length === 1 && !AR.test(en.said[0]),
        rollback: local.deals[0].ratings[0].reply === 'السابق' && local.ui.all((e) => e.type === 'textarea').some((e) => e.props.value === 'الجديد'),
        local: localGone.deals[0].ratings.length === 0 && !/محلّيّ|تعليق r1/.test(localGone.ui.text()),
    };
};
const NAMES = {
    reply: 'ردٌّ على تعليقٍ لم يُحمَّل مع العروض يظهر فور حفظه، مقلَّماً', kept: 'وإن لم يُحفظ بقي المكتوبُ في مكانه وقيل ذلك بلا رمز',
    dropped: 'وحذفُ الردّ يُخفيه', like: 'والإعجابُ يتبدّل بعدد الخادم', gone: 'والتعليقُ المحذوفُ يختفي ومعه عدُّه',
    refused: 'وحذفٌ لم يقع يُقال، والتعليقُ باقٍ', english: 'وبالإنجليزيّة لا حرفَ عربيّ',
    rollback: 'والمحلّيُّ يعود إلى ردّه السابق إن لم يُحفظ الجديد، والمكتوبُ باقٍ', local: 'والمحلّيُّ المحذوفُ لا يعود من صفوف الخادم',
};
/** صفحةُ العرض تمرّر الأفعالَ من هذا الباب وحده. */
const wired = (src) => ({ page: src.includes('{...reviewFeed.mirror({ toggleRatingLike, removeRating, addReply })}') && !/addReply=\{addReply\}|removeRating=\{removeRating\}/.test(src) });

(async () => {
    console.log('الردُّ والإعجابُ والحذف');
    const got = await cases();
    for (const [k, name] of Object.entries(NAMES)) check(name, got[k]);
    check('وصفحةُ العرض تمرّرها من الخطّاف نفسِه', wired(read(PAGE)).page);
    console.log('\n🔨 كلُّ وعدٍ يُكسر وحده فيسقط');
    const breakOf = makeBreakOf(check);
    const broken = (name, file, from, to, mustFail, mustPass) => breakOf(name, read(file), from, to, (s) => cases({ [file]: s }), mustFail, mustPass)();
    await broken('الردُّ لا يُعكس', HOOK, "if (saved) patch(id, { reply: text.trim() || undefined });", '', ['reply', 'dropped'], ['like', 'gone', 'kept']);
    await broken('ردٌّ لم يُحفظ يُعرض محفوظاً', HOOK, 'if (saved) patch(', 'patch(', ['kept'], ['reply', 'like']);
    await broken('الإعجابُ لا يُعكس', HOOK, 'if (now) patch(id, { likedByMe: now.liked, likedBy: [], likeCount: now.likeCount });', '', ['like'], ['reply', 'gone']);
    await broken('المحذوفُ يبقى', HOOK, 'setRows((prev) => prev.filter((r) => r.id !== id));', '', ['gone', 'local'], ['reply', 'refused']);
    await broken('العدُّ لا ينقص', HOOK, 'setTotalAll((n) => n && n - 1);', '', ['gone'], ['local', 'refused']);
    await broken('حذفٌ لم يقع بلا كلمة', CONTEXT, "            await customAlert(language === 'ar' ? '⚠️ لم يُحذف التعليق.", "            void (language === 'ar' ? '⚠️ لم يُحذف التعليق.", ['refused', 'english'], ['gone', 'kept']);
    await broken('الردُّ السابقُ يضيع', CONTEXT, '        put(before, false);\n', '', ['rollback'], ['reply', 'kept']);
    await breakOf('صفحةُ العرض تمرّر أفعالَ السياق وحدها', read(PAGE), '{...reviewFeed.mirror({ toggleRatingLike, removeRating, addReply })}', 'toggleRatingLike={toggleRatingLike} removeRating={removeRating} addReply={addReply}', wired, ['page'], [])();
    console.log(`\n${fail ? '❌' : '✅'} أفعالُ التعليقات: ${pass} ناجحاً · ${fail} فاشلاً`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ تعذّر التشغيل:', e); process.exitCode = 1; });
