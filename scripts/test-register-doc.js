#!/usr/bin/env node
/* global Response, Blob */
/**
 * صورةُ السجل تُفتح داخل بطاقة الطلب (v17.54)
 * ══════════════════════════════════════════════════════════════════
 * «عند النقر على صورة السجل المرفوع فانه لا يفتح شي» (ناصر، ٢٩ ديسمبر ٢٠٢٦). كان الزرُّ يسأل الخادمَ عن رابطٍ ثمّ يفتحه في
 * نافذةٍ خارج الموقع، ونافذةٌ تُفتح بعد انتظارٍ يحجبها الجوّال بلا كلمة. فالملفُّ يُجلب الآن ويُرسم تحت ما كتبه التاجر.
 *
 * العارضُ والمستودعُ هنا كما يُشحنان، والخادمُ وحده وهميّ: يُضغط الزرُّ، ويُقرأ ما على الشاشة، ثمّ تُكسر كلُّ قاعدة.
 */
'use strict';
process.exitCode = 1;
const React = require('react');
const { makeLoader, read } = require('./lib/realModules');
const { mountScreen } = require('./lib/liveScreen');
const { makeBreakOf } = require('./lib/breakOf');
const { makeClock } = require('./lib/fakeClock');

let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const DOC = 'src/components/admin/verification/RegisterDoc.tsx', REPO = 'src/repositories/verificationRepository.ts', CARD = 'src/components/admin/verification/VerificationReview.tsx';
/** v17.56 — التاجرُ لا يُخبَر بأن ملفَّه لا يُقرأ، فيُقال للمراجع ما يفعله: والسببُ باسمه كما يُرسم في قائمة الرفض. */
const ASK = `، أو ارفض الطلب بسبب «${/code: 'other',\s+ar: '([^']+)'/.exec(read(REPO))[1]}» واكتب للتاجر أن يرفع صورة واضحة للسجل.`;
/** رأسُ صورةٍ بمقاسها، ولا شيءَ بعده: منه يُعرف مقاسُها قبل فكّها. */
const png = (w, h) => { const b = Buffer.alloc(41); Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13]).copy(b); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b.write('IDAT', 37); return new Blob([b], { type: 'image/png' }); };
/** صورةٌ سليمةٌ ١٢٠٠×١٦٠٠ كما يحفظها رفعُنا. */
const JPG = () => new Blob([Buffer.from([0xFF, 0xD8, 0xFF, 0xC0, 0, 17, 8, 6, 64, 4, 176, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0])], { type: 'image/jpeg' });
const webp = (flags) => { const b = Buffer.alloc(30); b.write('RIFF', 0); b.write('WEBPVP8X', 8); b[20] = flags; b.writeUIntLE(799, 24, 3); b.writeUIntLE(599, 27, 3); return new Blob([b], { type: 'image/webp' }); };
const SIGNED = 'https://api.example/storage/v1/object/sign/verifications/S1/register.jpg?token=t', SAVED = `${SIGNED}&download=`;

/** العارضُ فوق مخزنٍ يجيب `answer(مرّةُ السؤال)`: بلا رابط `null`، أو ردٌّ، أو `'never'` لمن لا يجيب. */
const open = (patched, { answer = () => new Response(JPG()), path = 'S1/register.jpg', pages = 0, waiting = true } = {}) => {
    const log = { read: [], asked: [], fetched: 0, drawn: 0, signal: null, made: 0, freed: [], windows: 0, at: null }, clock = makeClock();
    const load = makeLoader({
        patched,
        stubs: {
            'services/supabaseClient': { supabase: { storage: { from: (bucket) => ({ createSignedUrl: async (p, s) => { log.asked.push(`${bucket}/${p}/${s}`); return answer(log.asked.length) === null ? { data: null, error: { message: 'no' } } : { data: { signedUrl: SIGNED }, error: null }; } }) } } },
            // صفحةُ PDF الأولى صورةً: `pages` صفحاتُه، وصفرٌ لملفٍّ تعذّر رسمُه
            'services/registerReader/pdf': { pdfPicture: async (_, signal) => { log.drawn++; log.signal = signal; const n = typeof pages === 'function' ? await pages(log.drawn) : pages; if (!n) throw new Error('bad pdf'); return { picture: new Blob(['drawn'], { type: 'image/png' }), pages: n }; } },
            ImageZoomViewer: { __esModule: true, default: (p) => React.createElement('section', null, `مكبَّرة:${p.images.join()}`, React.createElement('button', { type: 'button', onClick: p.onClose }, 'أغلق التكبير')) },
        },
        globals: {
            // `log.at` ما انتقل إليه المراجع. والزرُّ الذي ضُغط يختفي، فيعود المؤشّرُ إلى الصفحة
            document: { body: 'الصفحة', get activeElement() { return log.at || 'الصفحة'; } },
            Date: { now: clock.now }, setTimeout: clock.set, clearTimeout: clock.clear, window: { open: () => { log.windows++; } },
            URL: { createObjectURL: () => { log.onMade?.(); return `blob:${++log.made}`; }, revokeObjectURL: (u) => { log.freed.push(u); } },
            fetch: (_url, { signal }) => {
                log.fetched++;
                const r = answer(log.asked.length);
                if (r === 'never') return new Promise((_, no) => { signal.addEventListener('abort', () => no(new Error('aborted'))); });
                return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
            },
        },
    });
    const ui = mountScreen(load(DOC).RegisterDoc, { path, waiting, children: (picture) => { log.read.push(picture); return React.createElement('em', null, `يُقرأ:${picture.type}`); } });
    const press = async (label) => { const b = ui.buttons(label)[0]; if (b) ui.tap(b); await ui.settle(6); };
    const pictures = () => ui.all((n) => n.type === 'img');
    return { ui, log, clock, press, pictures, link: () => ui.all((n) => n.type === 'a')[0]?.props };
};
const SHOW = 'اعرض صورة السجل', LOST = 'تعذّر فتح الصورة. تأكّد من الإنترنت ثم أعد المحاولة.';

const cases = async (patched = {}) => {
    const got = {};
    let w = open(patched);
    got.quiet = w.log.asked.length === 0 && w.pictures().length === 0;
    await w.press(SHOW);
    got.shown = w.log.asked.join() === 'verifications/S1/register.jpg/3600' && w.pictures()[0]?.props.src === 'blob:1' && w.log.windows === 0 && w.ui.has('اضغط الصورة لتكبيرها');
    got.focus = typeof w.ui.focused()?.focus === 'function';   // ركّزه المكوّنُ نفسُه، لا الضغطة
    const picture = w.ui.all((n) => n.props?.['aria-label'] === 'تكبير صورة السجل')[0];
    if (picture) { w.ui.tap(picture); await w.ui.settle(3); }
    got.zoom = w.ui.has('مكبَّرة:blob:1');
    got.read = w.ui.has('يُقرأ:image/jpeg') && new Set(w.log.read).size === 1;
    if (got.zoom) await w.press('أغلق التكبير');
    got.zoom = got.zoom && !w.ui.has('مكبَّرة') && w.pictures().length === 1;
    const hide = w.ui.buttons('إخفاء').length === 1;
    if (hide) { await w.press('إخفاء'); got.read = got.read && !w.ui.has('يُقرأ:'); await w.press(SHOW); }
    got.again = hide && w.pictures().length === 1 && w.log.fetched === 1;
    w.ui.close(); got.freed = new Set(w.log.freed).size === 1 && w.log.freed[0] === 'blob:1';
    // ومن انتقل إلى حقل الاسم والصورةُ في طريقها يُترك فيه
    let arrive; w = open(patched, { answer: () => new Promise((r) => { arrive = () => r(new Response(JPG())); }) });
    await w.press(SHOW); w.log.at = 'حقلُ الاسم النظاميّ'; arrive?.(); await w.ui.settle(6);
    got.kept = w.pictures().length === 1 && typeof w.ui.focused()?.focus !== 'function';
    // وأُغلقت البطاقةُ والصورةُ في طريقها إلى الشاشة: لم تُرسم بعدُ، فلا أثرَ يُنظّفها
    w = open(patched); w.log.onMade = () => { w.log.onMade = null; void Promise.resolve().then(() => w.ui.close()); }; await w.press(SHOW); got.handed = w.log.made === 1 && w.log.freed.includes('blob:1');

    const lost = async (first) => {
        const x = open(patched, { answer: (n) => (n === 1 ? first() : new Response(png(800, 600))) });
        await x.press(SHOW); await x.clock.run(first() === 'never' ? 31000 : 10); await x.ui.settle(6);
        const said = x.ui.has(LOST) && x.pictures().length === 0;
        if (!x.ui.buttons('إعادة المحاولة').length) return false;
        await x.press('إعادة المحاولة');
        return said && x.pictures().length === 1 && !x.ui.has(LOST);
    };
    got.lost = await lost(() => null) && await lost(() => new Response('no', { status: 400 })) && await lost(() => new Error('Failed to fetch'));
    got.empty = await lost(() => new Response(new Blob([])));
    got.slow = await lost(() => 'never');

    w = open(patched, { path: 'S1/register.pdf', answer: () => new Response(new Blob(['%PDF'], { type: 'application/pdf' })) });
    got.name = w.ui.buttons('اعرض ملف السجل').length === 1 && !w.ui.has(SHOW);
    await w.press('اعرض ملف السجل');
    got.pdf = w.pictures().length === 0 && !w.ui.has('يُقرأ:') && w.ui.has('تعذّر عرض الملف هنا. افتحه من الزرّ وقارنه بما كتبه التاجر.') && w.ui.has('افتح ملف السجل (PDF)') && w.link()?.href === SIGNED && w.link()?.target === '_blank' && /noopener/.test(w.link()?.rel || '');
    // رابطُ الملفّ يموت على الخادم بعد ساعة: تُغلق المعاينةُ قبله، والفتحُ بعدها بملفٍّ ورابطٍ جديدين
    w = open(patched, { path: 'S1/register.pdf', pages: 1, answer: () => new Response(new Blob(['%PDF'], { type: 'application/pdf' })) });
    await w.press('اعرض ملف السجل'); await w.clock.run(51 * 60_000); await w.ui.settle(3);
    got.dead = !w.link() && w.ui.buttons('اعرض ملف السجل').length === 1;
    if (got.dead) { await w.press('اعرض ملف السجل'); got.dead = w.log.asked.length === 2 && w.link()?.href === SIGNED; }
    const page = async (pages) => {
        const x = open(patched, { path: 'S1/register.pdf', pages, answer: () => new Response(new Blob(['%PDF'], { type: 'application/pdf' })) });
        await x.press('اعرض ملف السجل');
        return x.pictures()[0]?.props.src === 'blob:1' && x.ui.has('يُقرأ:image/png') && x.link()?.href === SIGNED && x.ui.has('هذه الصفحة الأولى') === (pages > 1) && !x.ui.has('تعذّر عرض الملف هنا');
    };
    got.page = await page(1) && await page(3);
    const pdf = (pages) => open(patched, { path: 'S1/register.pdf', pages, answer: () => new Response(new Blob(['%PDF'], { type: 'application/pdf' })) });
    w = pdf((n) => (n === 1 ? 0 : 1)); await w.press('اعرض ملف السجل'); const failed = w.ui.has('تعذّر عرض الملف هنا') && w.pictures().length === 0;
    await w.press('إخفاء'); await w.press('اعرض ملف السجل'); got.redraw = failed && w.log.drawn === 2 && w.pictures().length === 1;
    // والمعاينةُ التي أغلقها موعدُها مكبَّرةً لا تُفتح مكبَّرةً من نفسها
    const lens = () => w.ui.all((n) => /^تكبير/.test(n.props?.['aria-label'] || ''))[0];
    w = pdf(1); await w.press('اعرض ملف السجل'); if (lens()) { w.ui.tap(lens()); await w.ui.settle(3); } const large = w.ui.has('مكبَّرة:blob:1');
    await w.clock.run(51 * 60_000); await w.ui.settle(3); const shut = !w.ui.has('مكبَّرة'); await w.press('اعرض ملف السجل'); got.lens = large && shut && w.pictures().length === 1 && !w.ui.has('مكبَّرة');
    w = pdf(() => new Promise(() => {})); await w.press('اعرض ملف السجل'); const during = w.log.signal?.aborted === false; w.ui.close(); got.left = during && w.log.signal.aborted === true;
    const shot = async (blob) => { const x = open(patched, { answer: () => new Response(blob) }); await x.press(SHOW); return { x, seen: x.pictures().length, read: x.ui.has('يُقرأ:') }; };
    const vast = await shot(png(16000, 16000)), plain = await shot(png(1200, 1600)), moves = await shot(webp(2)), still = await shot(webp(0));
    got.vast = !vast.seen && !vast.read && vast.x.ui.has('مقاس هذه الصورة كبير جدا فلم نعرضها') && vast.x.ui.has(ASK) && !vast.x.ui.has('ملفها تالفا') && vast.x.link()?.href === SAVED && plain.seen === 1 && plain.read;
    // صيغةٌ أخرى باسم JPEG (رُفعت من خارج شاشتنا): لا مقاسَ يُعرف ولا حركة
    const odd = await shot(new Blob([Buffer.from('GIF89a')], { type: 'image/jpeg' })), heic = await shot(new Blob([Buffer.from([0, 0, 0, 24]), 'ftypheic'], { type: 'image/heic' }));
    got.strange = [odd, heic].every(({ x, seen, read: got }) => !seen && !got && x.log.made === 0 && x.ui.has('تعذّرت قراءة هذا الملف: ليس صورة نعرفها ولا ملف PDF') && x.ui.has(ASK) && !x.ui.has('مقاس هذه الصورة') && !x.ui.has('ملفها تالفا') && x.link()?.href === SAVED);
    got.moving = moves.seen === 1 && !moves.read && moves.x.ui.has('هذه صورة متحرّكة') && still.read && !still.x.ui.has('متحرّكة');
    w = open(patched, { path: 'S1/register.heic', answer: () => new Response(JPG()) });
    await w.press(SHOW);
    if (w.pictures()[0]) { w.pictures()[0].props.onError?.(); await w.ui.settle(3); }
    got.unseen = w.pictures().length === 0 && !w.ui.has('يُقرأ:') && w.ui.has('تعذّرت قراءة هذه الصورة، وقد يكون ملفها تالفا') && w.ui.has(ASK) && w.link()?.href === SAVED;
    // طلبٌ بُتّ فيه يُفتح للنظر: لا يُقال «ارفض الطلب» لمن لا طلبَ أمامه
    const past = await Promise.all([png(16000, 16000), new Blob([Buffer.from('GIF89a')], { type: 'image/jpeg' })].map(async (blob) => { const x = open(patched, { waiting: false, answer: () => new Response(blob) }); await x.press(SHOW); return x.ui; }));
    past.push(await (async () => { const x = open(patched, { waiting: false }); await x.press(SHOW); x.pictures()[0]?.props.onError?.(); await x.ui.settle(3); return x.ui; })());
    got.past = past.every((ui) => /نزّل(ها|ه) لت(راها|تأكد)\./.test(ui.text()) && !ui.has('ارفض الطلب'));

    // ضغطةٌ ثانيةٌ والملفُّ يُفتح لا تطلبه مرّتين، والزرُّ لا يُعطَّل فيضيع تركيزُه
    w = open(patched, { answer: () => 'never' });
    await w.press(SHOW); await w.press('نفتح الصورة');
    const busy = w.ui.buttons('نفتح الصورة')[0]?.props;
    got.twice = w.log.asked.length === 1 && !!busy && !busy.disabled && busy['aria-disabled'] === true;

    const card = patched[CARD] || read(CARD);
    got.wired = /<RegisterDoc key=\{row\.docPath\} path=\{row\.docPath\} waiting=\{!decided\}>\s*\{\(picture\) => row\.docKind === 'cr' && <RegisterReading\b/.test(card) && !/window\.open|openExternalUrl/.test(card);
    return got;
};

(async () => {
    console.log('\n📄 صورةُ السجل في بطاقة الطلب\n');
    const NAMES = {
        quiet: 'لا يُطلب شيءٌ قبل الضغط',
        shown: 'ضغطةٌ واحدة: الصورةُ في مكانها، بلا نافذة',
        focus: 'ويبقى التركيزُ على الزرّ الذي حلّ مكانَ ما ضُغط',
        kept: 'ومن انتقل يكتب والصورةُ في طريقها لا يُنتزع منه المؤشّر',
        lens: 'ومعاينةٌ أغلقها موعدُها وهي مكبَّرة لا تُفتح مكبَّرةً من نفسها',
        zoom: 'وضغطُها يكبّرها، ويُغلق التكبيرُ وهي باقية',
        again: 'وإخفاؤها ثمّ فتحُها لا يُنزّلها مرّةً أخرى',
        freed: 'وتخرج من الذاكرة بإغلاق البطاقة',
        lost: 'تعذّرت (بلا رابط، أو رفضَ الخادم، أو انقطع الإنترنت): يُقال ذلك، وتنجح الإعادة',
        empty: 'وملفٌّ فارغٌ متعذّرٌ لا «مفتوح»',
        slow: 'وما لم يصل في ثلاثين ثانية يُقال إنه تعذّر، ولا يدور بلا نهاية',
        name: 'والملفُّ يُسمّى ملفّاً لا صورة',
        pdf: 'وملفُّ PDF رابطُه وسمٌ يُضغط، يفتحه الجوّال والتطبيق. وإن لم تُرسم صفحتُه قيل ذلك',
        page: 'وصفحتُه الأولى تُرسم في مكانها، ويُقال إن كانت له غيرُها',
        read: 'وما يُرسم يُسلَّم لمن يقرأه، ما دام ظاهراً',
        dead: 'وقبل أن يموت رابطُه تُغلق المعاينة، وفتحُها يأتي برابطٍ جديد',
        twice: 'وضغطةٌ ثانيةٌ وهو يُفتح لا تطلبه مرّتين',
        unseen: 'وصورةٌ لا تُعرض: يُقال ما يُفعل، ومعها زرٌّ يُنزّلها',
        past: 'وطلبٌ بُتّ فيه: لا يُقال «ارفض الطلب»',
        redraw: 'وملفٌّ لم تُرسم صفحتُه تُعاد محاولتُه بإخفائه وفتحه',
        left: 'وإغلاقُ البطاقة يوقف رسمَه',
        vast: 'وصورةٌ بمقاسٍ هائلٍ في ملفٍّ صغير لا تُفكّ: يُقال ذلك، ومعها رابطُها',
        strange: 'وصيغةٌ أخرى باسم JPEG لا تُعرض ولا تُقرأ، ويُقال لماذا',
        handed: 'ولا تبقى إن أُغلقت البطاقةُ وهي في طريقها إلى الشاشة',
        moving: 'وصورةٌ متحرّكةٌ تُعرض ولا تُقرأ: يُقرأ منها غيرُ ما يُرى',
        wired: 'والبطاقةُ تعرضه، ولا نافذةَ فيها',
    };
    const got = await cases();
    for (const [k, name] of Object.entries(NAMES)) check(name, got[k] === true, `${k} = ${got[k]}`);

    const B = makeBreakOf(check);
    const br = (name, file, from, to, mustFail, mustPass) => B(name, read(file), from, to, (src) => cases({ [file]: src }), mustFail, mustPass);
    console.log('\n🔨 كسراتٌ متعمَّدة');
    for (const run of [
        br('نافذةٌ بعد انتظار (العيبُ نفسُه)', DOC, "        setState('open');\n    };", "        window.open(file.url);\n    };", ['shown', 'zoom'], ['quiet']),
        br('تُطلب عند الرسم', DOC, 'const here = closed.current = new AbortController(); return', 'const here = closed.current = new AbortController(); void open(); return', ['quiet'], ['shown']),
        br('التعذّرُ بلا كلمة', DOC, "if (!file) { setState('lost'); return; }", "if (!file) { setState('shut'); return; }", ['lost', 'slow'], ['shown']),
        br('وتُنزَّل مع كلّ فتح', DOC, "if (doc && (doc.picture || !doc.pdf) && Date.now() < doc.until) { setState('open'); return; }", '', ['again'], ['shown']),
        
        br('وجوابُ خطإٍ يُحسب ملفّاً', REPO, 'res.ok ? await res.blob() : null', 'await res.blob()', ['lost'], ['shown', 'empty']),
        br('والفارغُ يُحسب ملفّاً', REPO, 'return blob?.size ? { blob, url } : null;', 'return blob ? { blob, url } : null;', ['empty'], ['shown', 'lost']),
        br('وبلا مهلة', REPO, 'setTimeout(() => ac.abort(), 30000)', 'setTimeout(() => {}, 30000)', ['slow'], ['shown', 'lost']),
        br('وPDF يُرسم صورةً مكسورة', DOC, "const isPdf = file.blob.type === 'application/pdf' || pdf;", 'const isPdf = false;', ['pdf'], ['shown', 'unseen']),
        br('وملفٌّ تعذّر رسمُه يُعرض صورةً مكسورة', DOC, 'await pdfPicture(file.blob, signal).catch(() => null)', 'await pdfPicture(file.blob, signal).catch(() => ({ picture: file.blob, pages: 1 }))', ['pdf'], ['shown', 'page']),
        br('وما يُرسم لا يُقرأ', DOC, '{doc.picture && !unseen && !doc.moving && children?.(doc.picture)}', '', ['read', 'page'], ['shown', 'pdf']),
        br('ويُقرأ ما لا يُعرض', DOC, '{doc.picture && !unseen && !doc.moving && children?.(doc.picture)}', '{doc.picture && !doc.moving && children?.(doc.picture)}', ['unseen'], ['shown', 'read']),
        br('ولا يُقال إن له صفحاتٍ أخرى', DOC, "doc.pages > 1 ? '. هذه", "doc.pages > 9 ? '. هذه", ['page'], ['shown', 'pdf']),
        br('ورابطُه نسخةٌ في الذاكرة لا يفتحها التطبيق', DOC, 'href={doc.pdf ? doc.link : asDownload(doc.link)}', 'href={doc.url}', ['pdf', 'unseen'], ['shown']),
        br('وما لا يُرسم يُفتح صفحةً مكسورة (كما كان)', DOC, 'doc.pdf ? doc.link : asDownload(doc.link)', 'doc.link', ['unseen', 'vast', 'strange'], ['pdf']),
        br('وPDF يُنزَّل بدل أن يُفتح', DOC, 'doc.pdf ? doc.link : asDownload(doc.link)', 'asDownload(doc.link)', ['pdf'], ['unseen']),
        br('ويُطلب الرفضُ لطلبٍ بُتّ فيه', DOC, "waiting ? ASK_AGAIN : '.'", 'ASK_AGAIN', ['past'], ['unseen', 'vast']),
        br('وصيغةٌ لا تُعرض تبقى مربّعاً فارغاً', DOC, 'onError={() => setUnseen(true)}', '', ['unseen'], ['shown', 'pdf']),
        br('ورابطٌ مات يبقى أمامه', DOC, 'if (!linkUntil) return;', 'return;', ['dead'], ['shown', 'pdf']),
        br('ويُفتح من جديدٍ بالرابط الذي مات', DOC, ' && Date.now() < doc.until) {', ') {', ['dead'], ['shown', 'again']),
        br('وضغطتان طلبان', DOC, "if (state === 'busy') return;", '', ['twice'], ['shown']),
        br('ويُعطَّل الزرُّ وهو يعمل', DOC, "aria-disabled={state === 'busy'}", "disabled={state === 'busy'}", ['twice'], ['shown']),
        br('ويضيع التركيز', DOC, 'toggle.current?.focus({ preventScroll: true });', ';', ['focus'], ['shown', 'kept']),
        br('ويُنتزع المؤشّرُ ممن يكتب (كما كان)', DOC, 'if (!document.activeElement || document.activeElement === document.body) toggle', 'toggle', ['kept'], ['shown', 'focus']),
        br('والتكبيرُ يبقى وراء معاينةٍ أُغلقت (كما كان)', DOC, "setZoom(false); setState('shut');", "setState('shut');", ['lens'], ['shown', 'zoom', 'dead']),
        br('وتعذّرُ رسمه يُحفظ إلى أن تُغلق البطاقة', DOC, '(doc.picture || !doc.pdf) && ', '', ['redraw'], ['shown', 'again', 'pdf']),
        br('والرسمُ يستمرّ بعد الإغلاق', DOC, 'return () => here.abort();', 'return () => {};', ['left'], ['shown', 'page']),
        br('والهائلةُ تُفكّ', DOC, 'facts.w * facts.h > VAST', 'false', ['vast'], ['shown', 'moving']),
        br('ورأسٌ لا نعرفه يُعرض ويُقرأ (كما كان)', DOC, "!facts ? 'strange' :", "!facts ? '' :", ['strange'], ['shown', 'vast']),
        br('ويُقال عنه إنه كبير', DOC, "doc.hidden === 'vast' &&", 'doc.hidden &&', ['strange'], ['shown', 'vast']),
        br('وتبقى في الذاكرة إن أُغلقت قبل أن تُرسم (كما كان)', DOC, "if (shown) signal.addEventListener('abort', () => URL.revokeObjectURL(shown), { once: true });", '', ['handed'], ['shown', 'freed']),
        br('والمتحرّكةُ تُقرأ', DOC, '!doc.moving && children', 'children', ['moving'], ['shown', 'vast', 'read']),
        br('والبطاقةُ بلا الصورة', CARD, '<RegisterDoc key={row.docPath} path={row.docPath} waiting={!decided}>', '<section>', ['wired'], ['shown']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} صورةُ السجل: ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ ' + (e.stack || e)); process.exitCode = 1; });
