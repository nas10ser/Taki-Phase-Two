/**
 * test-edit-leave.js — مغادرةُ نموذج العرض وشيءٌ منه في الطريق: رابطٌ يُقرأ، وصورةٌ تُرفع، وحفظٌ لم يعد جوابُه (v17.54)
 *
 * لكلّ نموذجٍ عرضُه ومعرّفُه وصورتُه. كان عرضان جديدان يُحفظان بمعرّفٍ واحد إن حُفظ الأوّلُ والتاجرُ في غيره، فيحلّ الثاني
 * محلَّ الأوّل بصمت. ورابطٌ أُعيد كما كان ليس رابطاً جديداً، فلا يُسأل عنه. (فحصٌ مستقلٌّ ثالث، قبل النشر.)
 */
'use strict';
const { PAGE } = require('./lib/dealFormWorld');
const { row, SAVED, OWN, LINKS, TYPED, A, B, tap, type, start, done, columns, blankForm, titled, mapLink, suite } = require('./lib/dealFormKit');

const SLOW = 'https://maps.app.goo.gl/SLOW', FAR = [24.9, 46.6], slowLink = { links: { ...LINKS, [SLOW]: FAR }, linkMs: 5000 };
const fillNew = async (w, title, price, n) => { await titled(w, title); await type(w, w.ui.input('مثال: 29'), price); await type(w, w.ui.input('مثال: 50'), n); await w.photo(); await w.go(100); };
const again = async (w) => { await tap(w, 'عروضي'); await blankForm(w); };
const stored = (w) => [...w.rows.values()].filter((r) => r.id !== 'D2').map((r) => `${r.item_name} ${r.discounted_price} ${r.quantity}`).sort().join(' · ');
const lostNew = (v, op) => (op === 'upsert' && v.item_name === 'العرض أ' ? { message: 'TypeError: Failed to fetch' } : null);

const CASES = {
    two: ['عرضان جديدان، والأوّلُ يُحفظ وصاحبُه في الثاني: كلٌّ بمعرّفه', async (o) => {
        const w = await start({ ...o, ...slowLink }, []); await blankForm(w); await fillNew(w, 'العرض أ', 20, 5); await type(w, await mapLink(w), SLOW); await w.press(w.NEW, 300);
        await again(w); await fillNew(w, 'العرض ب', 77, 9); await w.go(7000); await w.press(w.NEW, 2000);
        const first = [stored(w), w.rows.size]; w.ui.close();
        // ومن فتح عرضاً آخر بينهما ثمّ ألغاه
        const x = await start({ ...o, ...slowLink }, [B()]); await blankForm(x); await fillNew(x, 'العرض أ', 20, 5); await type(x, await mapLink(x), SLOW); await x.press(x.NEW, 300);
        await tap(x, 'عروضي'); await x.edit('D2'); await x.go(500); await tap(x, 'إلغاء التعديل'); await x.go(8000); await blankForm(x); await fillNew(x, 'العرض ب', 77, 9); await x.press(x.NEW, 2500);
        return done(x, ['في الجدول', first, ['العرض أ 20 5 · العرض ب 77 9', 2]], ['وبعد تعديلٍ أُلغي', [stored(x), x.rows.size], ['العرض أ 20 5 · العرض ب 77 9', 3]]);
    }],
    fresh: ['و«➕ إضافة» والأوّلُ ما زال يُحفظ تفتح نموذجاً فارغاً', async (o) => {
        const w = await start({ ...o, slow: 4000 }, []); await blankForm(w); await fillNew(w, 'العرض أ', 20, 5); await w.press(w.NEW, 500); await again(w);
        const empty = [w.ui.input('مثال: 29')?.props.value, w.ui.buttons('جاري').length]; await w.go(6000);
        return done(w, ['الخانةُ والزرّ', empty, ['', 0]], ['وحُفظ الأوّل', stored(w), 'العرض أ 20 5'], ['ولا «حُفظ» فوق الجديد', w.ui.has(SAVED), false]);
    }],
    named: ['وما لم يُحفظ بعد المغادرة يُقال باسمه وما يُفعل له: الجديدُ يُضاف، والقائمُ يُفتح', async (o) => {
        const w = await start({ ...o, slow: 3000, refuse: lostNew }, [B()]); await blankForm(w); await fillNew(w, 'العرض أ', 20, 5); await w.press(w.NEW, 300); await tap(w, 'عروضي'); await w.edit('D2'); await w.go(6000);
        const born = w.log.said.at(-1); w.ui.close();
        const x = await start({ ...o, slow: 3000, refuse: (v, op) => op === 'update' && { message: 'TypeError: Failed to fetch' } }, [A(), B()]); await x.edit('D1'); await x.go(1000); await x.fill('وصف', 'وصف جديد'); await x.press(x.PUBLISH, 500); await tap(x, 'عروضي'); await x.edit('D2'); await x.go(6000);
        return done(x, ['الجديد', born, '⚠️ لم نتأكد أن عرض «العرض أ» أُضيف. ابحث عنه في «عروضي»، وأضفه من جديد إن لم تجده.'], ['والقائم', x.log.said.at(-1), `⚠️ عرض «${row().item_name}»: افتحه من «عروضي» وأعد الحفظ.`]);
    }],
    lost: ['وجديدٌ كُتب وضاع جوابُه، أو طال انتظارُه: لا يُقال «أضفه» قبل «ابحث عنه»', async (o) => {
        const out = []; let w;
        for (const more of [{ slow: 3000, lose: (v, op) => op === 'upsert' }, { slow: 60_000 }]) {
            w?.ui.close(); w = await start({ ...o, ...more }, [B()]); await blankForm(w); await fillNew(w, 'العرض أ', 20, 5); await w.press(w.NEW, 300); await tap(w, 'عروضي'); await w.edit('D2'); await w.go(45_000);
            out.push([w.log.said.at(-1), w.log.said.some((t) => t.includes('لم يُضف'))]);
        }
        const say = '⚠️ لم نتأكد أن عرض «العرض أ» أُضيف. ابحث عنه في «عروضي»، وأضفه من جديد إن لم تجده.'; w.ui.close();
        // وقائمٌ قراءتُه بطيئةٌ وكتابتُه بطيئة: ينقضي وقتُ الحفظ كلُّه
        const x = await start({ ...o, slowRead: 24_000, slow: 24_000 }, [row(TYPED), B()]); await x.edit('D1'); await x.go(1500); await x.fill('15', '16'); await x.press(x.PUBLISH, 300); await tap(x, 'عروضي'); await x.edit('D2'); await x.go(45_000);
        return done(x, ['ضاع الجواب', out[0], [say, false]], ['طال', out[1], [say, false]], ['والقائم', x.log.said, [`⚠️ عرض «${row().item_name}»: افتحه من «عروضي» وأعد الحفظ.`]]);
    }],
    full: ['ومكانٌ فوق السقف عُرف بعد المغادرة يُقال باسم عرضه', async (o) => {
        const cap = '⚠️ سقف متجرك موقع واحد';
        const w = await start({ ...o, ...slowLink, cap: 1 }, [B()]); await blankForm(w); await fillNew(w, 'العرض أ', 20, 5); await type(w, await mapLink(w), SLOW); await w.press(w.NEW, 300); await tap(w, 'عروضي'); await w.edit('D2'); await w.go(9000);
        const born = [w.log.said.length, w.log.said[0]?.startsWith(`⚠️ عرض «العرض أ» لم يُضف.\n${cap}`), w.rows.size]; w.ui.close();
        const x = await start({ ...o, ...slowLink, cap: 1 }, [A(), B()]); await x.edit('D1'); await x.go(1000); await type(x, await mapLink(x), SLOW); await x.press(x.PUBLISH, 300); await tap(x, 'عروضي'); await x.edit('D2'); await x.go(9000);
        const y = [x.log.said.length, x.log.said[0]?.startsWith(`⚠️ عرض «${A().item_name}» لم يُحفظ تعديله.\n${cap}`), columns(x)];
        return done(x, ['الجديد', born, [1, true, 1]], ['والقائم', y, [1, true, '']]);
    }],
    link: ['ومن غادر والرابطُ يُقرأ: مكانُ عرضه حيث يشير رابطُه', async (o) => {
        const w = await start({ ...o, ...slowLink }, [A(), B()]); await w.edit('D1'); await w.go(1000); await type(w, await mapLink(w), SLOW); await w.press(w.PUBLISH, 300); await tap(w, 'عروضي'); await w.edit('D2'); await w.go(9000);
        const r = w.rows.get('D1');
        return done(w, ['المكان', [r.map_lat, r.map_lng, r.google_maps_link], [...FAR, SLOW]], ['ولم يُمسّ الثاني', columns(w, 'D2'), '']);
    }],
    same: ['ورابطٌ أُعيد كما كان لا يُسأل عنه', async (o) => {
        const w = await start({ ...o, answer: false }, [A()]); await w.edit('D1'); await w.go(1500); await w.fill('وصف', 'وصف جديد');
        await type(w, await mapLink(w), `${OWN}x`); await w.go(200); await type(w, await mapLink(w), OWN); await w.press(w.PUBLISH, 1500);
        const back = [w.log.asked, columns(w)]; w.ui.close();
        const x = await start({ ...o, answer: false }, [A()]); await x.edit('D1'); await x.go(1500); await x.fill('وصف', 'وصف جديد'); await type(x, await mapLink(x), ''); await type(x, await mapLink(x), OWN); await x.go(5000); await x.press(x.PUBLISH, 1500);
        return done(x, ['كُتب ثمّ أُعيد', back, [[], 'description']], ['مُسح ثمّ لُصق', [x.log.asked, columns(x)], [[], 'description']]);
    }],
    photo: ['وصورةٌ تُرفع في نموذجٍ لا تمنع حفظَ غيره', async (o) => {
        const w = await start({ ...o, photoMs: 20000 }, [A(), B()]); await w.edit('D1'); await w.go(1000); await w.photo(); await w.go(100); await tap(w, 'عروضي'); await w.edit('D2'); await w.go(500);
        await w.fill('وصفُ الآخر', 'كتبتُ في الثاني'); await w.press(w.PUBLISH, 1500);
        return done(w, ['قيل', w.log.said, []], ['وكُتب الثاني', [columns(w, 'D2'), w.rows.get('D2').images.length], ['description', 1]]);
    }],
};

suite('مغادرةُ نموذج العرض وشيءٌ منه في الطريق', CASES, [
    ['معرّفُ الجديد من نموذجٍ فُتح بعده', PAGE, 'was: opening, stamped };', 'was: opening };', ['two'], ['photo', 'same']],
    ['النموذجُ الجديدُ يبقى على ما يُحفظ', PAGE, 'setCropQueue([]); setCropIndex(0); setUploadingImages(false);', 'setCropQueue([]); setCropIndex(0);', ['photo'], ['link', 'same']],
    ['الجديدُ يُقال فيه «افتحه من عروضي»', PAGE, 'else await customAlert(unheardText(newDeal.itemName, !was, isRTL));', 'else await customAlert(unheardText(newDeal.itemName, false, isRTL));', ['named'], ['link', 'photo']],
    ['ومن طال انتظارُه يُقال له «حاول مرّةً أخرى»', PAGE, 'await customAlert(!here() ? unheardText(newDeal.itemName, !was, isRTL) : isRTL', 'await customAlert(isRTL', ['lost'], ['named', 'photo']],
    ['والسقفُ بلا اسم العرض', PAGE, 'customAlert(here() ? text : leftFormText(', 'customAlert(turn ? text : leftFormText(', ['full'], ['named', 'photo']],
    ['المكانُ يبقى حيث كان', PAGE, '(here() || pinned ? null : await raw)', 'null', ['link'], ['same', 'photo']],
    ['الرابطُ نفسُه رابطٌ جديد', PAGE, 'if (link && link === lastResolvedLink && knownAt.current) {', 'if (false && knownAt.current) {', ['same'], ['link', 'photo']],
]);
