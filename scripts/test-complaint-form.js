#!/usr/bin/env node
/**
 * نموذجُ الشكوى ومرفقاتُه، ومرفقُ محادثة الطلب (v17.41)
 * ═══════════════════════════════════════════════
 * النموذجُ والمستودعُ نفساهما، وتحتهما خادمٌ يُسأل عمّا وصله:
 *   ① الملفُّ يُسأل عنه عند **اختياره** بلغة القارئ — لا بعد أن تُرسَل الشكوى.
 *   ② وما تعذّر رفعُه يُعرض رفعُه من جديدٍ وحده، ولا يُقال «وصل» لما لم يصل.
 *   ③ ورفضُ القاعدة يُقال سببُه: كثرةُ الإرسال ليست «تحقّق من الاتصال»، ولا يُعرض نصُّها.
 *   ④ والتصنيفُ بلغة القارئ في كلّ شاشةٍ تعرضه.
 * ولكلٍّ كسرتُه في آخر الملفّ.
 */
'use strict';
process.exitCode = 1;
const { ROOT, read, makeLoader, live } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
const { walk } = require('./lib/walk');

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

const FORM = 'src/components/ComplaintDialog.tsx', REPO = 'src/repositories/complaintRepository.ts', RULES = 'src/utils/attachments.ts', DATA = 'src/data/complaints.ts';
const AR = /[\u0600-\u06FF]/;
const DB_TEXT = 'أرسلتَ شكاوى كثيرة — نصُّ القاعدة';
const file = (name, type, mb = 0.1) => ({ name, type, size: mb * 1048576 });

/** خادمٌ يفعل ما يُطلب منه ويسجّل ما وصله. `fail`: كم مرّةً يُرفض رفعُ كلّ ملفّ · `link`: كم مرّةً يُرفض الربط. */
const backend = ({ create = null, fail: failing = {}, link = 0, reply = null } = {}) => {
    const got = { created: [], uploaded: [], linked: [] };
    const left = { ...failing };
    const refused = { message: 'x' };
    return { got, supabase: {
        from: () => ({ insert: (row) => ({ select: () => ({ single: async () => {
            got.created.push(row);
            return create ? { data: null, error: create } : { data: { id: 'c1' }, error: null };
        } }) }) }),
        rpc: async (fn, args) => {
            if (fn === 'complaint_reply') return { error: reply };
            if (fn !== 'complaint_set_attachments') throw new Error(`نداءٌ غيرُ متوقَّع: ${fn}`);
            if (link-- > 0) return { error: refused };
            got.linked.push(args.p_paths);
            return { error: null };
        },
        storage: { from: () => ({ upload: async (path, f) => {
            got.uploaded.push(f.name);
            return { error: left[f.name]-- > 0 ? refused : null };
        } }) },
    } };
};

const open = (server, isRTL, patched, retry = true) => {
    const said = { alerts: [], asked: [], closed: 0 };
    const app = {
        user: { id: 'u1', userType: 'buyer' }, bookings: [],
        customAlert: (t) => { said.alerts.push(t); },
        customConfirm: async (t) => { said.asked.push(t); return retry; },
    };
    const load = makeLoader({ patched, globals: { document: { body: {} } }, stubs: {
        'react-dom': { createPortal: (x) => x }, 'context/AppContext': { useApp: () => app }, 'services/supabaseClient': { supabase: server.supabase },
        'hooks/useEscClose': { useEscClose() {} }, 'hooks/useBackClose': { useBackClose() {} }, 'utils/logger': { logger: { warn() {} } },
    } });
    const ui = live(load(FORM).default, { isRTL, onClose: () => { said.closed++; } });
    const field = (pred) => ui.all(pred)[0].props;
    return { ui, said,
        choose: (...files) => { field((e) => e.type === 'input' && e.props.type === 'file').onChange({ target: { files } }); ui.draw(); },
        write: (text) => { field((e) => e.type === 'textarea').onChange({ target: { value: text } }); ui.draw(); },
        send: () => ui.press(isRTL ? 'إرسال الشكوى' : 'Send complaint') };
};

const chooseCases = (patched = {}) => {
    const told = (isRTL, ...files) => { const f = open(backend(), isRTL, patched); f.choose(...files); return f.ui.text(); };
    const good = [file('كشف.pdf', 'application/pdf'), file('IMG_1.HEIC', 'image/heic'), file('a.jpg', '')];
    const en = [told(false, file('big.jpg', 'image/jpeg', 6)), told(false, file('run.exe', 'application/x-msdownload'))];
    const ar = [told(true, file('big.jpg', 'image/jpeg', 6)), told(true, file('run.exe', 'application/x-msdownload'))];
    const { attachmentProblem } = makeLoader({ patched })(RULES);
    return {
        big: /"big\.jpg" is 6\.0 MB\. The limit is 5 MB\./.test(en[0]) && /«big\.jpg» حجمُه 6\.0 ميجابايت، والحدّ 5\./.test(ar[0]),
        format: /"run\.exe" is not a supported format\. Attach an image or a PDF\./.test(en[1]) && /«run\.exe» صيغتُه غير مدعومة — أرفق صورة أو ملف PDF\./.test(ar[1]),
        good: good.every((f) => told(true, f).includes(f.name)) && !/غير مدعومة|والحدّ/.test(told(true, ...good)),
        five: /أقصى عدد مرفقات 5/.test(told(true, ...Array.from({ length: 6 }, (_, i) => file(`${i}.jpg`, 'image/jpeg')))),
        chat: attachmentProblem(good[0], 'image', false) !== null && !AR.test(attachmentProblem(file('x.pdf', 'application/pdf'), 'image', false))
            && attachmentProblem(good[1], 'image', true) === null,
    };
};

const two = [file('one.jpg', 'image/jpeg'), file('two.jpg', 'image/jpeg')];
const sendCases = async (patched = {}) => {
    const run = async (plan, isRTL = true, retry = true) => {
        const server = backend(plan), f = open(server, isRTL, patched, retry);
        f.choose(...two); f.write('الجهاز لم يصل كما وُصف'); await f.send();
        return { ...server.got, ...f.said, last: f.said.alerts[f.said.alerts.length - 1] || '' };
    };
    const fine = await run({}), again = await run({ fail: { 'two.jpg': 1 } }), gave = await run({ fail: { 'two.jpg': 9 } }, true, false);
    const gaveEn = await run({ fail: { 'two.jpg': 9 } }, false, false), unlinked = await run({ link: 1 }), none = await run({ link: 9 }, true, false);
    return {
        fine: fine.created.length === 1 && fine.linked.join() === fine.linked[0]?.join() && fine.linked[0]?.length === 2 && !fine.asked.length && /المرفقات: 2/.test(fine.last) && fine.closed === 1,
        again: again.asked.length === 1 && /تعذّر إرفاق ملف واحد/.test(again.asked[0]) && again.uploaded.join() === 'one.jpg,two.jpg,two.jpg'
            && again.created.length === 1 && again.linked[again.linked.length - 1].length === 2 && /المرفقات: 2/.test(again.last) && !/لم يصلنا/.test(again.last),
        truth: gave.asked.length === 1 && /المرفقات: 1/.test(gave.last) && /ولم يصلنا معها ملف واحد/.test(gave.last)
            && /We did not receive one file with it/.test(gaveEn.last) && !AR.test(gaveEn.last + gaveEn.asked[0]),
        linked: unlinked.asked.length === 1 && unlinked.linked.length === 1 && unlinked.linked[0].length === 2 && /المرفقات: 2/.test(unlinked.last)
            && !/المرفقات:/.test(none.last) && /ولم يصلنا معها ملفّان/.test(none.last),
        got: [fine, again, gave, unlinked, none].map((x) => `${x.asked.join('/')} ⇐ ${x.last}`).join('\n      '),
    };
};

const refusedCases = async (patched = {}) => {
    const run = async (create, isRTL) => { const f = open(backend({ create }), isRTL, patched); f.write('تفاصيلُ الشكوى'); await f.send(); return { ...f.said, last: f.said.alerts.join('\n') }; };
    const many = { code: 'P0001', hint: 'P0011', message: DB_TEXT }, down = { code: '', message: 'TypeError: Failed to fetch' };
    const m = [await run(many, true), await run(many, false)], d = [await run(down, true), await run(down, false)];
    const repo = (reply) => makeLoader({ patched, stubs: { 'services/supabaseClient': { supabase: backend({ reply }).supabase }, 'utils/logger': { logger: { warn() {} } } } })(REPO).complaintRepository;
    const replies = [await repo(many).reply('c1', 'x'), await repo(down).reply('c1', 'x'), await repo(null).reply('c1', 'x')];
    return {
        many: /أرسلتَ كثيراً/.test(m[0].last) && /sent a lot/.test(m[1].last) && !/connection|الاتصال/.test(m[0].last + m[1].last) && !m.some((x) => x.last.includes(DB_TEXT)),
        down: /تحقّق من الاتصال/.test(d[0].last) && /Check your connection/.test(d[1].last) && !/fetch/.test(d[0].last + d[1].last),
        stays: [...m, ...d].every((x) => x.closed === 0),   // ما كُتب لا يضيع: النموذجُ يبقى مفتوحاً
        reply: JSON.stringify(replies) === JSON.stringify([{ ok: false, tooMany: true }, { ok: false, tooMany: false }, { ok: true }]),
        told: [...m, ...d].map((x) => x.last).join(' | '),
    };
};

const categoryCases = (patched = {}) => {
    const { COMPLAINT_CATEGORIES, complaintCategory } = makeLoader({ patched })(DATA);
    const files = walk(ROOT, ['src'], /\.tsx?$/).filter((f) => f !== DATA && !/^src\/(?:pages|components)\/admin\//.test(f));
    const copies = files.filter((f) => /['"]مشكلة في التطبيق['"]/.test(patched[f] ?? read(f)));
    return {
        both: COMPLAINT_CATEGORIES.length === 5 && COMPLAINT_CATEGORIES.every((c) => complaintCategory(c.key, true) === c.ar && complaintCategory(c.key, false) === c.en && AR.test(c.ar) && !AR.test(c.en))
            && complaintCategory('later', true) === 'later',
        one: files.length > 200 && copies.length === 0, copies: copies.join(' '),
    };
};

(async () => {
    console.log('\n① عند الاختيار');
    const c = chooseCases();
    check('أكبرُ من الحدّ يُقال فوراً باللغتين، بحجمه والحدّ', c.big);
    check('وصيغةٌ لا تُقبل كذلك', c.format);
    check('وصورةُ آيفون وPDF وملفٌّ بلا نوعٍ تُقبل كلُّها', c.good);
    check('وخمسةٌ على الأكثر', c.five);
    check('ومحادثةُ الطلب صورٌ وحدها، بالقاعدة نفسِها', c.chat);

    console.log('\n② ما وصل وما لم يصل');
    const s = await sendCases();
    check('شكوى بمرفقين: تُنشأ مرّةً، ويُربطان معاً، ولا سؤال', s.fine, s.got);
    check('ومرفقٌ تعذّر: يُسأل عنه، ويُرفع وحده، ويُربط مع سابقه', s.again, s.got);
    check('ومن اكتفى يُقال له ما وصل وما لم يصل، باللغتين', s.truth, s.got);
    check('وما رُفع ولم يُربط لم يصل', s.linked, s.got);

    console.log('\n③ حين تُرفض الشكوى نفسُها');
    const r = await refusedCases();
    check('كثرةُ الإرسال يُقال سببُها، بلا اتّهام الاتصال وبلا نصّ القاعدة', r.many, r.told);
    check('وانقطاعُ الشبكة يُقال هو، بلا نصٍّ تقنيّ', r.down, r.told);
    check('والنموذجُ يبقى مفتوحاً بما كُتب', r.stays);
    check('والردُّ على شكوى قائمةٍ يفرّق بينهما كذلك', r.reply);

    console.log('\n④ التصنيف');
    const g = categoryCases();
    check('خمسةٌ بلغتين، ورمزٌ لا نعرفه يُعرض كما هو', g.both);
    check('ولا نسخةَ ثانيةً منها في الواجهة', g.one, g.copies);

    console.log('\n🔨 كلُّ كسرةٍ تُسقط فحصَها');
    const breakOf = makeBreakOf(check);
    const form = read(FORM), repo = read(REPO), rules = read(RULES);
    for (const run of [
        breakOf('الصيغةُ لا تُفحص عند الاختيار (كما كان)', form, 'if (problem) { setFileErr(problem); continue; }', '', (src) => chooseCases({ [FORM]: src }), ['big', 'format'], ['good', 'five']),
        breakOf('صورةُ آيفون مرفوضة', rules, `, 'image/heic', 'image/heif'`, '', (src) => chooseCases({ [RULES]: src }), ['good', 'chat'], ['big', 'format']),
        breakOf('سببٌ عربيٌّ للإنجليزيّ', rules, '            : `"${file.name}" is ${mb} MB. The limit is ${ATTACHMENT_MAX_MB} MB.`;', '            : `«${file.name}» كبير`;', (src) => chooseCases({ [RULES]: src }), ['big'], ['format', 'good']),
        breakOf('ما تعذّر رفعُه يضيع بلا سؤال', form, 'left = failed;', 'left = [];', (src) => sendCases({ [FORM]: src }), ['again', 'truth', 'linked'], ['fine']),
        breakOf('إعادةُ المحاولة ترفع الجميع', form, 'left = failed;', 'left = failed.length ? files : [];', (src) => sendCases({ [FORM]: src }), ['again'], ['fine']),
        breakOf('ما لم يُربط يُعدّ واصلاً', form, 'else failed.splice(0, failed.length, ...left);', 'else paths.push(...fresh);', (src) => sendCases({ [FORM]: src }), ['linked'], ['fine', 'again', 'truth']),
        breakOf('كلُّ رفضٍ «تحقّق من الاتصال»', repo, `return { ok: false, tooMany: isPgCode(error, 'P0011') };\n        }\n        if (!data?.id)`, 'return { ok: false };\n        }\n        if (!data?.id)', (src) => refusedCases({ [REPO]: src }), ['many'], ['down', 'stays', 'reply']),
        breakOf('والردُّ كذلك', repo, `logger.warn('complaint_reply:', error.message);\n            return { ok: false, tooMany: isPgCode(error, 'P0011') };`, 'return { ok: false, tooMany: false };', (src) => refusedCases({ [REPO]: src }), ['reply'], ['many', 'down']),
        breakOf('النموذجُ يُغلق على شكوى لم تصل', form, '        setBusy(false);\n\n        if (res.ok) {', '        setBusy(false);\n        onClose();\n        if (res.ok) {', (src) => refusedCases({ [FORM]: src }), ['stays'], ['many', 'down']),
        breakOf('نسخةٌ ثانيةٌ من التصنيفات', read('src/pages/MyComplaints.tsx'), 'import ', `const X = { app_issue: 'مشكلة في التطبيق' };\nimport `, (src) => categoryCases({ 'src/pages/MyComplaints.tsx': src }), ['one'], ['both']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})();
