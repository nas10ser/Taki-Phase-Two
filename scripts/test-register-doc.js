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
const SIGNED = 'https://api.example/storage/v1/object/sign/verifications/S1/register.jpg?token=t';

/** العارضُ فوق مخزنٍ يجيب `answer(مرّةُ السؤال)`: بلا رابط `null`، أو ردٌّ، أو `'never'` لمن لا يجيب. */
const open = (patched, { answer = () => new Response(new Blob(['x'], { type: 'image/jpeg' })), path = 'S1/register.jpg' } = {}) => {
    const log = { asked: [], fetched: 0, made: 0, freed: [], windows: 0 }, clock = makeClock();
    const load = makeLoader({
        patched,
        stubs: {
            'services/supabaseClient': { supabase: { storage: { from: (bucket) => ({ createSignedUrl: async (p, s) => { log.asked.push(`${bucket}/${p}/${s}`); return answer(log.asked.length) === null ? { data: null, error: { message: 'no' } } : { data: { signedUrl: SIGNED }, error: null }; } }) } } },
            ImageZoomViewer: { __esModule: true, default: (p) => React.createElement('section', null, `مكبَّرة:${p.images.join()}`, React.createElement('button', { type: 'button', onClick: p.onClose }, 'أغلق التكبير')) },
        },
        globals: {
            Date: { now: clock.now }, setTimeout: clock.set, clearTimeout: clock.clear, window: { open: () => { log.windows++; } },
            URL: { createObjectURL: () => `blob:${++log.made}`, revokeObjectURL: (u) => { log.freed.push(u); } },
            fetch: (_url, { signal }) => {
                log.fetched++;
                const r = answer(log.asked.length);
                if (r === 'never') return new Promise((_, no) => { signal.addEventListener('abort', () => no(new Error('aborted'))); });
                return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
            },
        },
    });
    const ui = mountScreen(load(DOC).RegisterDoc, { path });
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
    if (got.zoom) await w.press('أغلق التكبير');
    got.zoom = got.zoom && !w.ui.has('مكبَّرة') && w.pictures().length === 1;
    const hide = w.ui.buttons('إخفاء').length === 1;
    if (hide) { await w.press('إخفاء'); await w.press(SHOW); }
    got.again = hide && w.pictures().length === 1 && w.log.fetched === 1;
    w.ui.close(); got.freed = w.log.freed.join() === 'blob:1';

    const lost = async (first) => {
        const x = open(patched, { answer: (n) => (n === 1 ? first() : new Response(new Blob(['x'], { type: 'image/png' }))) });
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
    got.pdf = w.pictures().length === 0 && w.ui.has('افتح ملف السجل (PDF)') && w.link()?.href === SIGNED && w.link()?.target === '_blank' && /noopener/.test(w.link()?.rel || '');
    // رابطُ الملفّ يموت على الخادم بعد ساعة: تُغلق المعاينةُ قبله، والفتحُ بعدها بملفٍّ ورابطٍ جديدين
    await w.clock.run(51 * 60_000); await w.ui.settle(3);
    got.dead = !w.link() && w.ui.buttons('اعرض ملف السجل').length === 1;
    if (got.dead) { await w.press('اعرض ملف السجل'); got.dead = w.log.asked.length === 2 && w.link()?.href === SIGNED; }
    w = open(patched, { path: 'S1/register.heic', answer: () => new Response(new Blob(['h'], { type: 'image/heic' })) });
    await w.press(SHOW);
    if (w.pictures()[0]) { w.pictures()[0].props.onError?.(); await w.ui.settle(3); }
    got.unseen = w.pictures().length === 0 && w.ui.has('تعذّر عرض هذه الصورة') && w.ui.has('اطلب من التاجر أن يرفعها من جديد') && w.link()?.href === SIGNED;

    // ضغطةٌ ثانيةٌ والملفُّ يُفتح لا تطلبه مرّتين، والزرُّ لا يُعطَّل فيضيع تركيزُه
    w = open(patched, { answer: () => 'never' });
    await w.press(SHOW); await w.press('نفتح الصورة');
    const busy = w.ui.buttons('نفتح الصورة')[0]?.props;
    got.twice = w.log.asked.length === 1 && !!busy && !busy.disabled && busy['aria-disabled'] === true;

    const card = patched[CARD] || read(CARD);
    got.wired = /\{row\.docPath && <RegisterDoc path=\{row\.docPath\} \/>\}/.test(card) && !/window\.open|openExternalUrl/.test(card);
    return got;
};

(async () => {
    console.log('\n📄 صورةُ السجل في بطاقة الطلب\n');
    const NAMES = {
        quiet: 'لا يُطلب شيءٌ قبل الضغط',
        shown: 'ضغطةٌ واحدة: الصورةُ في مكانها، بلا نافذة',
        focus: 'ويبقى التركيزُ على الزرّ الذي حلّ مكانَ ما ضُغط',
        zoom: 'وضغطُها يكبّرها، ويُغلق التكبيرُ وهي باقية',
        again: 'وإخفاؤها ثمّ فتحُها لا يُنزّلها مرّةً أخرى',
        freed: 'وتخرج من الذاكرة بإغلاق البطاقة',
        lost: 'تعذّرت (بلا رابط، أو رفضَ الخادم، أو انقطع الإنترنت): يُقال ذلك، وتنجح الإعادة',
        empty: 'وملفٌّ فارغٌ متعذّرٌ لا «مفتوح»',
        slow: 'وما لم يصل في ثلاثين ثانية يُقال إنه تعذّر، ولا يدور بلا نهاية',
        name: 'والملفُّ يُسمّى ملفّاً لا صورة',
        pdf: 'وملفُّ PDF رابطُه وسمٌ يُضغط، يفتحه الجوّال والتطبيق',
        dead: 'وقبل أن يموت رابطُه تُغلق المعاينة، وفتحُها يأتي برابطٍ جديد',
        twice: 'وضغطةٌ ثانيةٌ وهو يُفتح لا تطلبه مرّتين',
        unseen: 'وصورةٌ لا تُعرض: يُقال ما يُفعل، ومعها رابطُها',
        wired: 'والبطاقةُ تعرضه، ولا نافذةَ فيها',
    };
    const got = await cases();
    for (const [k, name] of Object.entries(NAMES)) check(name, got[k] === true, `${k} = ${got[k]}`);

    const B = makeBreakOf(check);
    const br = (name, file, from, to, mustFail, mustPass) => B(name, read(file), from, to, (src) => cases({ [file]: src }), mustFail, mustPass);
    console.log('\n🔨 كسراتٌ متعمَّدة');
    for (const run of [
        br('نافذةٌ بعد انتظار (العيبُ نفسُه)', DOC, "        setState('open');\n    };", "        window.open(file.url);\n    };", ['shown', 'zoom'], ['quiet']),
        br('تُطلب عند الرسم', DOC, 'React.useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);', 'React.useEffect(() => { alive.current = true; void open(); return () => { alive.current = false; }; }, []);', ['quiet'], ['shown']),
        br('التعذّرُ بلا كلمة', DOC, "if (!file) { setState('lost'); return; }", "if (!file) { setState('shut'); return; }", ['lost', 'slow'], ['shown']),
        br('وتُنزَّل مع كلّ فتح', DOC, "if (doc && Date.now() < doc.until) { setState('open'); return; }", '', ['again'], ['shown']),
        br('وتبقى في الذاكرة', DOC, 'if (url) URL.revokeObjectURL(url);', '', ['freed'], ['shown', 'again']),
        br('وجوابُ خطإٍ يُحسب ملفّاً', REPO, 'res.ok ? await res.blob() : null', 'await res.blob()', ['lost'], ['shown', 'empty']),
        br('والفارغُ يُحسب ملفّاً', REPO, 'return blob?.size ? { blob, url } : null;', 'return blob ? { blob, url } : null;', ['empty'], ['shown', 'lost']),
        br('وبلا مهلة', REPO, 'setTimeout(() => ac.abort(), 30000)', 'setTimeout(() => {}, 30000)', ['slow'], ['shown', 'lost']),
        br('وPDF يُرسم صورةً مكسورة', DOC, "pdf: file.blob.type === 'application/pdf' || pdf", 'pdf: false', ['pdf'], ['shown', 'unseen']),
        br('ورابطُه نسخةٌ في الذاكرة لا يفتحها التطبيق', DOC, 'href={doc.link}', 'href={doc.url}', ['pdf', 'unseen'], ['shown']),
        br('وصيغةٌ لا تُعرض تبقى مربّعاً فارغاً', DOC, 'onError={() => setUnseen(true)}', '', ['unseen'], ['shown', 'pdf']),
        br('ورابطٌ مات يبقى أمامه', DOC, 'if (!linkUntil) return;', 'return;', ['dead'], ['shown', 'pdf']),
        br('ويُفتح من جديدٍ بالرابط الذي مات', DOC, 'if (doc && Date.now() < doc.until) {', 'if (doc) {', ['dead'], ['shown', 'again']),
        br('وضغطتان طلبان', DOC, "if (state === 'busy') return;", '', ['twice'], ['shown']),
        br('ويُعطَّل الزرُّ وهو يعمل', DOC, "aria-disabled={state === 'busy'}", "disabled={state === 'busy'}", ['twice'], ['shown']),
        br('ويضيع التركيز', DOC, 'toggle.current?.focus({ preventScroll: true });', '', ['focus'], ['shown']),
        br('والبطاقةُ بلا الصورة', CARD, '{row.docPath && <RegisterDoc path={row.docPath} />}', '', ['wired'], ['shown']),
    ]) await run();

    console.log(`\n${fail ? '❌' : '✅'} صورةُ السجل: ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ ' + (e.stack || e)); process.exitCode = 1; });
