#!/usr/bin/env node
/**
 * رفضُ الخادم يُقرأ بلغة القارئ، وما تُسمّيه الرسائلُ مرسومٌ بهذا الاسم (v17.41)
 * ════════════════════════════════════════════════════════════════
 * حرّاسُ القاعدة يكتبون بالعربيّة أو برمزٍ آليّ، والشاشاتُ كانت تلصق ما وصل. و`audit-i18n.js` لا يرى ذلك: الجملةُ
 * ليست في المصدر أصلاً. فهنا يُقرأ **كلُّ رفضٍ في نصّ القاعدة** يبلغ هذه الشاشات، ويمرّ بالمترجم نفسِه الذي تناديه:
 *   ① الطلبُ والمحادثةُ والحجزُ والمسابقاتُ وحفظُ العرض: للإنجليزيّ بلا حرفٍ عربيّ، وللعربيّ بلا رمز، ولا أحدَ يُقال
 *      له «تحقّق من الاتصال» والخادمُ قد أجاب.
 *   ② حرّاسُ النشر يرفضون حجزَ المشتري في متجرٍ موقوف — فلا يقرأ جملةً كُتبت للتاجر.
 *   ③ جملةٌ لا نعرفها تصل موسومةً بلغتها، والخطأُ التقنيُّ لا يصل أحداً.
 *   ④ كلُّ اسمٍ بين علامتَي تنصيصٍ في هذه الرسائل عنوانٌ ترسمه شاشةٌ فعلاً، باللغتين.
 *   ⑤ ما يُقال خارج المكوّنات يتبع لغةَ الصفحة.
 *   ⑥ واتّجاهُها يُكتب على `<html>` وحده: ما يُكتب على `body` يغلبه، فكانت نوافذُ الإنجليزيّ وشريطُه السفليّ معكوسين.
 *   ⑦ وسؤالٌ فعلُه الإلغاء لا يُجاب بزرٍّ اسمُه «إلغاء»: من ضغطه بقي طلبُه وهو يظنّه أُلغي.
 * ولكلٍّ كسرتُه في آخر الملفّ.
 */
'use strict';
process.exitCode = 1;
const ts = require('typescript');
const { ROOT, read, makeLoader } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
const { readDb } = require('./lib/dbRefusals');
const { walk } = require('./lib/walk');

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

const REFUSAL = 'src/utils/serverRefusal.ts', PUBLISH = 'src/utils/publishError.ts', LANG = 'src/utils/pageLang.ts', PLACES = 'src/data/complaints.ts';
const CSS = 'src/styles.css', LABELS = 'src/utils/confirmLabels.ts', WINDOW = 'src/context/AppContext.tsx', BUYER = 'src/components/RefundAction.tsx';
const db = readDb();

/** شاشةٌ ⇐ ما يُنادى خلفها ⇐ المترجمُ الذي تناديه ⇐ أقلُّ ما قُرئ منها (قارئٌ لا يجد شيئاً لا يحرس شيئاً). */
const SCREENS = [
    ['الطلب', ['cancel_booking', 'complete_booking', 'acknowledge_booking', 'merchant_handover_booking', 'buyer_confirm_receipt', 'bookings:UPDATE:status,paid_at'], 'refusalReason', 18],
    ['المحادثة', ['send_booking_message', 'booking_messages:INSERT'], 'refusalReason', 12],
    ['الحجز', ['bookings:INSERT'], 'bookingRefusalText', 36],
    ['المسابقات', ['submit_contest_entry', 'contest_entries:INSERT'], 'refusalReason', 9],
    ['حفظُ عرض', ['deals:INSERT', 'deals:UPDATE'], 'saveErrorMessage', 20],
];
/** ما نصُّه متغيّرٌ كلُّه في القاعدة ⇐ ما يصل فعلاً. ومتغيّرٌ جديدٌ ليس هنا يوقف الاختبار. */
const DYNAMIC = {
    VARIANT_STOCK: ['VARIANT_STOCK:قميص أحمر:2'],
    bad_daily_windows: db.returned('taki_valid_daily_windows'),
};
/** يكفيه «أعد المحاولة بعد قليل»: لا يبلغه أحدٌ من الشاشة — تلاعبٌ بالطلب يردّه الحارس. */
const GENERAL = /^forbidden: /;
const GENERAL_SAID = /أعد المحاولة بعد قليل|try again shortly/;

const AR = /[\u0621-\u064A]/;
const CONNECTION = /connection|الاتصال|اتصالك/i;
const CODE = /[A-Za-z]{3,}/;
/** ما يحمله النصُّ من عند التاجر (اسمُ منتجه) لا يُترجَم. */
const ours = (text) => text.replace(/قميص أحمر/g, '');

const translators = (patched) => {
    const load = makeLoader({ patched });
    const { refusalReason, bookingRefusalText } = load(REFUSAL);
    const { saveErrorMessage, arabicReply } = load(PUBLISH);
    return { refusalReason, bookingRefusalText, saveErrorMessage, arabicReply };
};

const spoken = (patched = {}, source = db) => {
    const say = translators(patched);
    const bad = [], thin = [];
    for (const [screen, targets, fn, least] of SCREENS) {
        const all = targets.flatMap((t) => source(t));
        if (all.length < least) thin.push(`${screen}: ${all.length}`);
        for (const r of all) {
            const texts = r.dynamic ? DYNAMIC[r.hint] : [r.message];
            if (!texts || !texts.length) { bad.push(`${screen} — ${r.fn}: نصٌّ متغيّرٌ لا مثالَ له (${r.hint})`); continue; }
            for (const message of texts) {
                const err = { code: r.code, hint: r.hint, message };
                const en = say[fn](err, false), ar = say[fn](err, true);
                const why = AR.test(ours(en)) ? 'عربيٌّ للإنجليزيّ'
                    : CODE.test(ar.replace(/TAKI|TK/g, '')) ? 'رمزٌ للعربيّ'
                    : !AR.test(ar) ? 'لا عربيّةَ للعربيّ'
                    : CONNECTION.test(en + ar) ? 'يتّهم الاتصال'
                    : GENERAL_SAID.test(en + ar) && !GENERAL.test(message) ? 'لا يقول السبب' : '';
                if (why) bad.push(`${screen} — ${r.fn} (${r.file}): ${why} ⇐ ${message.slice(0, 70)}`);
            }
        }
    }
    return { all: bad.length === 0, bad: [...new Set(bad)], read: thin.length === 0, thin };
};

/** الحجزُ والإلغاءُ يكتبان الكمّيةَ في صفّ العرض، فيمرّان بحرّاسِ النشر التي تعمل على كلّ تعديل. */
const buyerCases = (patched = {}) => {
    const say = translators(patched);
    const guards = db('deals:UPDATE').filter((r) => /^P00(18|22|35)$/.test(r.hint));
    const wrong = guards.flatMap((g) => ['refusalReason', 'bookingRefusalText'].flatMap((fn) => [true, false].map((ar) => [g.hint, say[fn]({ ...g }, ar)])))
        .filter(([, t]) => !/هذا المتجر غيرُ متاحٍ الآن|This store is not available right now/.test(t));
    return { three: new Set(guards.map((g) => g.hint)).size === 3, buyer: wrong.length === 0, wrong: wrong.map((w) => w.join(' ⇐ ')).join(' · ') };
};

const unknownCases = (patched = {}) => {
    const say = translators(patched);
    const fresh = { code: 'P0001', hint: 'P0099', message: 'هذه جملةٌ من حارسٍ كُتب بعد هذا الاختبار.' };
    const both = (fn, e) => [say[fn](e, true), say[fn](e, false)];
    const told = ['refusalReason', 'bookingRefusalText', 'saveErrorMessage'].map((fn) => both(fn, fresh));
    const technical = [{ code: '23505', message: 'duplicate key value violates unique constraint "bookings_pkey"' }, { message: '' }, null, undefined, new Error('RPC returned no row')];
    const leaked = technical.flatMap((e) => ['refusalReason', 'bookingRefusalText', 'saveErrorMessage'].flatMap((fn) => both(fn, e)))
        .filter((t) => !t || /duplicate|constraint|RPC|undefined|null/.test(t) || CONNECTION.test(t));
    const offline = ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.'].map((message) => both('refusalReason', { message }));
    return {
        arabic: told.every(([ar]) => ar.includes(fresh.message) && !/reply/.test(ar)),
        labelled: told.every(([, en]) => en.includes(say.arabicReply(fresh.message))),
        technical: leaked.length === 0, leaked: leaked.join(' · '),
        offline: offline.every(([ar, en]) => /الاتصال/.test(ar) && !CODE.test(ar) && /Check your connection/.test(en)),
    };
};

/** نصٌّ يُرسم في شاشة: سلسلةٌ أو نصُّ JSX، بلا رمزِه ولا فراغه. ولا يُحسب منها ما يُسمّي غيرَه داخل جملة. */
const bare = (t) => t.replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
const drawnLabels = () => {
    const out = new Set();
    for (const file of walk(ROOT, ['src/components', 'src/pages'], /\.tsx$/)) {
        const sf = ts.createSourceFile(file, read(file), ts.ScriptTarget.ES2022, false, ts.ScriptKind.TSX);
        const visit = (n) => {
            if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n)) out.add(bare(n.text));
            ts.forEachChild(n, visit);
        };
        visit(sf);
    }
    return out;
};
const drawn = drawnLabels();
const named = (text) => [...text.matchAll(/«([^»]+)»|“([^”]+)”/g)].flatMap((m) => (m[1] || m[2]).split(/[←→]/)).map(bare)
    .filter((x) => x && x !== 'قميص أحمر');
const placeCases = (patched = {}) => {
    const say = translators(patched);
    const { sendComplaintPlace, myComplaintsPlace } = makeLoader({ patched })(PLACES);
    const texts = [true, false].flatMap((ar) => [
        ...SCREENS.flatMap(([, targets, fn]) => targets.flatMap((t) => db(t)).flatMap((r) => (r.dynamic ? DYNAMIC[r.hint] : [r.message]).map((message) => say[fn]({ ...r, message }, ar)))),
        ...['LOCATION_LIMIT_EXCEEDED', 'P0023', 'P0024', 'SUBSCRIPTION_REQUIRED', 'P0018'].map((hint) => say.saveErrorMessage({ hint }, ar)),
        sendComplaintPlace(ar), myComplaintsPlace(ar),
    ]);
    const all = [...new Set(texts.flatMap(named))];
    const lost = all.filter((x) => !drawn.has(x));
    return { enough: all.length >= 16, drawn: lost.length === 0, lost: lost.join(' · ') };
};

const langCases = (patched = {}) => {
    const at = (lang) => makeLoader({ patched, globals: { document: { documentElement: { lang } } } })(LANG);
    const none = makeLoader({ patched, globals: { document: undefined } })(LANG);
    return {
        page: at('en').pageIsEnglish() === true && at('ar').pageIsEnglish() === false && none.pageIsEnglish() === false,
        deal: at('en').unnamedDeal() === 'Deal' && at('ar').unnamedDeal() === 'عرض',
        names: [['مستخدم', 'User'], ['مستخدم محذوف', 'Deleted user'], ['', 'User'], [null, 'User'], ['نورة', 'نورة']]
            .every(([raw, en]) => at('en').shownName(raw, false) === en && at('ar').shownName(raw, true) === (raw || 'مستخدم')),
    };
};

/** قاعدةٌ تكتب الاتّجاهَ على `body` أو `html` نفسِهما (لا على عنصرٍ داخلهما). */
const directionCases = (css) => {
    const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    const root = rules.filter(([, sel]) => sel.split(',').some((x) => /^(?:html|body|:root)(?:[.#:[][^\s>+~]*)?$/.test(x.trim())));
    return { read: root.length >= 3, htmlOnly: !root.some(([, , body]) => /(?:^|[;\s])direction\s*:/.test(body)) };
};

/** كلُّ نداءٍ لنافذة التأكيد: سطرُه الأوّل بالعربيّة، وهل سمّى زرّيه. */
const questions = (patched = {}) => walk(ROOT, ['src'], /\.tsx?$/).flatMap((file) => {
    const src = patched[file] ?? read(file);
    if (!src.includes('customConfirm(')) return [];
    const tree = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const out = [];
    const visit = (n) => {
        if (ts.isCallExpression(n) && n.expression.getText(tree) === 'customConfirm') {
            const first = /[`'"]([^`'"]*[\u0621-\u064A][^`'"]*)/.exec(n.arguments[0].getText(tree));
            out.push({ at: `${file}:${tree.getLineAndCharacterOfPosition(n.getStart(tree)).line + 1}`, title: first ? first[1].split('\\n')[0] : '', named: n.arguments.length > 1 });
        }
        ts.forEachChild(n, visit);
    };
    visit(tree);
    return out;
});
const cancelCases = (patched = {}) => {
    const asked = questions(patched), cancels = asked.filter((q) => /إلغاء/.test(q.title));
    const labels = Object.values(makeLoader({ patched })(LABELS)).filter((f) => typeof f === 'function').flatMap((f) => [[f(true), true], [f(false), false]]);
    const win = (patched[WINDOW] ?? read(WINDOW)).replace(/\s+/g, ' ');
    return {
        enough: asked.length >= 90 && cancels.length >= 6 && labels.length >= 6,
        named: cancels.every((q) => q.named), bare: cancels.filter((q) => !q.named).map((q) => q.at).join(' · '),
        clear: labels.every(([l, ar]) => l.yes && l.no && !/إلغاء|cancel/i.test(l.no) && [l.yes, l.no].every((x) => AR.test(x) === ar && !(ar && CODE.test(x)))),
        drawn: /dialogConfig\.resolve\(false\);[^<]*<?[^<]*\{dialogConfig\.labels\?\.no \?\?/.test(win) && /dialogConfig\.resolve\(true\);[^<]*\{dialogConfig\.labels\?\.yes \?\?/.test(win),
    };
};

(async () => {
    console.log('\n① كلُّ رفضٍ في نصّ القاعدة، بلغتَي القارئ');
    const s = spoken();
    check(`${SCREENS.map(([name, targets]) => `${name} ${new Set(targets.flatMap((t) => db(t)).map((r) => r.message)).size}`).join(' · ')} — قُرئت`, s.read, s.thin.join(' · '));
    check('للإنجليزيّ بلا حرفٍ عربيّ، وللعربيّ بلا رمز، ولكلٍّ سببُه لا «تحقّق من الاتصال»', s.all, `${s.bad.slice(0, 12).join('\n      ')}\n      ⇒ أضِف الجملةَ إلى KNOWN في ${REFUSAL}، أو إلى publishErrorMessage في ${PUBLISH} إن كانت لحفظ عرض`);

    console.log('\n② متجرٌ موقوف');
    const b = buyerCases();
    check('حرّاسُ النشر الثلاثةُ التي تعمل على كلّ تعديلٍ (P0018 · P0022 · P0035) في القاعدة', b.three);
    check('والمشتري يقرأ «هذا المتجر غيرُ متاحٍ الآن»، لا جملةَ التاجر', b.buyer, b.wrong);

    console.log('\n③ ما لا نعرفه');
    const u = unknownCases();
    check('جملةُ حارسٍ جديدٍ تصل العربيَّ كما كُتبت', u.arabic);
    check('وتصل الإنجليزيَّ موسومةً بأنها ردٌّ بالعربيّة، بعد ما لم يتمّ بلغته', u.labelled);
    check('والخطأُ التقنيُّ والفارغُ لا يصلان أحداً، ولا يُتّهم اتصالُه', u.technical, u.leaked);
    check('وانقطاعُ الشبكة وحده يقول «تحقّق من الاتصال»', u.offline);

    console.log('\n④ ما تُسمّيه الرسائل');
    const p = placeCases();
    check('كلُّ اسمٍ بين علامتَي تنصيصٍ عنوانٌ ترسمه شاشة', p.drawn && p.enough, p.lost || 'أسماءٌ أقلُّ من المتوقَّع');

    console.log('\n⑤ خارج المكوّنات');
    const l = langCases();
    check('لغةُ الصفحة تُقرأ من وسمها، والعربيّةُ حين لا صفحة', l.page);
    check('عرضٌ بلا اسم: «عرض» أو “Deal”', l.deal);
    check('واسمٌ حجبه الخادم أو غاب يُكتب بلغة القارئ، والاسمُ الحقيقيُّ كما هو', l.names);

    console.log('\n⑥ اتّجاهُ الصفحة');
    const dir = directionCases(read(CSS));
    check('لا اتّجاهَ على `body` ولا `html` في ورقة الأنماط — يكتبه الموقعُ على `<html>` مع اللغة', dir.read && dir.htmlOnly);

    console.log('\n⑦ سؤالُ الإلغاء');
    const c = cancelCases();
    check('كلُّ سؤالٍ عن إلغاءٍ يُسمّي زرّيه بما يقع', c.enough && c.named, c.bare || 'أسئلةٌ أقلُّ من المتوقَّع');
    check('ولا يقول زرُّ البقاء «إلغاء»، وكلٌّ بلغة قارئه', c.clear);
    check('والنافذةُ ترسم الاسمين في موضعَيهما', c.drawn);

    console.log('\n🔨 كلُّ كسرةٍ تُسقط فحصَها');
    const breakOf = makeBreakOf(check);
    const refusal = read(REFUSAL), publish = read(PUBLISH);
    const all = (file) => (src) => ({ ...spoken({ [file]: src }), ...unknownCases({ [file]: src }), ...buyerCases({ [file]: src }), ...placeCases({ [file]: src }) });
    for (const run of [
        breakOf('جملةُ رفضٍ أُسقطت من الجدول', refusal, '    [/هذه المسابقة مخصّصة للتجار/, ', '    [/لا شيء يطابقها/, ', all(REFUSAL), ['all'], ['buyer', 'technical', 'read']),
        breakOf('رمزٌ بلا جملةٍ عربيّة', refusal, `        'هذا الطلب مدفوع، فإلغاؤه يمرّ بردّ المال من الطلب نفسِه: المشتري من «طلب إلغاء واسترداد»، والمتجر من «أقرّ الإلغاء وسجّل الدَّين».'],`, '        ],', all(REFUSAL), ['all'], ['buyer', 'technical']),
        breakOf('رفضٌ معروفٌ يُنسب إلى الاتصال (كما كان)', refusal, 'const known = knownReason(err, isRTL);\n    if (known) return known;', 'if (parts(err).msg) return OFFLINE[isRTL ? 0 : 1];', all(REFUSAL), ['all', 'technical'], ['read', 'offline']),
        breakOf('المشتري يقرأ جملةَ التاجر', refusal, '[/\\bP00(?:18|22|35)\\b/,', '[/\\bP00(?:22|35)\\b/,', all(REFUSAL), ['buyer'], ['three', 'offline']),
        breakOf('ردٌّ عربيٌّ لا يُوسم للإنجليزيّ', refusal, 'return isRTL ? msg : arabicReply(msg);', 'return msg;', all(REFUSAL), ['labelled'], ['all', 'arabic']),
        breakOf('الخطأُ التقنيُّ يُعرض كما وصل', refusal, 'return why[isRTL ? 0 : 1];', 'return msg || why[isRTL ? 0 : 1];', all(REFUSAL), ['technical'], ['buyer', 'arabic']),
        breakOf('حفظُ عرضٍ بأوقاتٍ لا تصحّ: عربيٌّ للإنجليزيّ', publish, 'if (!isRTL && /bad_daily_windows/.test(raw)) {', 'if (false) {', all(PUBLISH), ['all'], ['read', 'buyer', 'arabic']),
        breakOf('الموسمُ المغلق: عربيٌّ للإنجليزيّ', publish, 'if (/العروض لهذا الموسم غير متاحة/.test(n)) {', 'if (false) {', all(PUBLISH), ['all'], ['read', 'buyer']),
        breakOf('رسالةٌ تُسمّي مكاناً لا وجودَ له', read(PLACES), '“Send a complaint” at the bottom of “Profile”', '“Help desk” at the bottom of “Profile”', (src) => placeCases({ [PLACES]: src }), ['drawn'], ['enough']),
        breakOf('لغةُ الصفحة معكوسة', read(LANG), read(LANG).match(/documentElement\.lang === 'en'/)[0], `documentElement.lang !== 'en'`, (src) => langCases({ [LANG]: src }), ['page', 'deal']),
        breakOf('الاتّجاهُ يعود إلى `body` (كما كان)', read(CSS), read(CSS).match(/\nbody \{\n/)[0], '\nbody {\n  direction: rtl;\n', directionCases, ['htmlOnly'], ['read']),
        breakOf('سؤالُ إلغاء الحجز بلا اسمَي زرّيه (كما كان)', read(BUYER), "'Cancel this booking?', cancelOrderLabels(isRTL))", "'Cancel this booking?')", (src) => cancelCases({ [BUYER]: src }), ['named'], ['enough', 'clear', 'drawn']),
        breakOf('زرُّ البقاء يعود «إلغاء»', read(LABELS), "no: 'لا، أبقِه'", "no: 'إلغاء'", (src) => cancelCases({ [LABELS]: src }), ['clear'], ['enough', 'named', 'drawn']),
        breakOf('النافذةُ تتجاهل اسمَ زرّ البقاء', read(WINDOW), 'dialogConfig.labels?.no ??', 'undefined ??', (src) => cancelCases({ [WINDOW]: src }), ['drawn'], ['enough', 'named', 'clear']),
    ]) await run();
    // والقارئُ نفسُه: حارسٌ جديدٌ في هجرةٍ جديدةٍ لا يعرفه المترجم يوقف البناءَ باسمه.
    const fresh = readDb({ extra: [['v99_new_guard.sql', `
CREATE OR REPLACE FUNCTION public.taki_lab_new_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  -- RAISE EXCEPTION 'جملةٌ في تعليقٍ لا تُحسب';
  raise exception 'هذا الطلب يحتاج موافقةً لم تُكتب ترجمتُها بعد' using errcode = 'P0001', hint = 'P0098';
END $f$;
CREATE TRIGGER tr_lab BEFORE UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.taki_lab_new_guard();`]] });
    const f = spoken({}, fresh);
    check('🔨 حارسٌ جديدٌ في هجرةٍ جديدةٍ بلا ترجمةٍ يُمسك باسمه وحده', !f.all && f.bad.length === 1 && /taki_lab_new_guard \(v99_new_guard\.sql\)/.test(f.bad[0]), f.bad.join(' · '));

    console.log(`\n${fail ? '❌' : '✅'} ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})();
