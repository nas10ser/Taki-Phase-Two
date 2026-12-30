#!/usr/bin/env node
/**
 * test-register-reading.js — ما يراه المراجعُ بجوار صورة السجل (v17.55)
 *
 * «يقرا معلومات السجل … وقارن بينها خصوصا رقم السجل التجاري واسم المؤسسة بين المدخل والصوره» (ناصر).
 *
 * الشاشةُ الحقيقيّة فوق قارئٍ وهميّ: ماذا تقول لكلّ قراءة، وماذا يبقى عليها حين يتعذّر المحرّك أو تتعذّر الصورة.
 * 🪤 والأسماءُ والأرقامُ هنا كلُّها مصنوعة.
 */
process.exitCode = 1;
const React = require('react');
React.memo = (C) => C;   // الأداةُ تُشغّل المكوّناتِ عاريةً (كما في `adminScreen.js`)
const { read, makeLoader } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
const { mountScreen } = require('./lib/liveScreen');

let pass = 0, fail = 0;
const check = (name, ok, why = '') => { if (ok) pass += 1; else fail += 1; console.log(`  ${ok ? '✓' : '✗'} ${name}${ok ? '' : ` ${why}`}`); };
const SCREEN = 'src/components/admin/verification/RegisterReading.tsx', CERT = 'src/services/registerReader/certificate.ts', REVIEW = 'src/components/admin/verification/VerificationReview.tsx', REPO = 'src/repositories/verificationRepository.ts';

const U = '7000001235', OTHER = '7000009870', OLD = '1010000123', NAME = 'مؤسسة النور للتجارة', OWNER = 'سالم أحمد الفلاني';
const box = { x0: 0, y0: 0, x1: 100, y1: 20 };
const num = (value, over = {}) => ({ value, sure: true, candidate: true, reads: value ? [value] : [], box, ...over });
const line = (value, over = {}) => ({ value, conf: 90, high: 20, box, ...over });

/** الشاشةُ فوق قارئٍ يجيب بما يُعطى. `over.page` ما في الصورة، و`Error` تعذّر، و`hold` جوابٌ يُمسك حتى يُطلق. */
const open = async (patched, { numbers = [num(U)], name = NAME, owner = OWNER, manager = null, code = { kind: 'official', host: 'qr.saudibusiness.gov.sa', url: 'https://qr.saudibusiness.gov.sa/viewcr?x=1' }, isRegister = true, more = [], typed = {}, page = null, names = null, digits = null, hold = null, elsewhere = '', dated = false, torn = false, codeLost = false } = {}) => {
    const log = { opened: [], read: 0, looked: 0, signals: [] }, gate = {}, held = hold && new Promise((r) => { gate.open = r; });
    const turns = new Set(), window = { addEventListener: (type, fn) => type === 'resize' && turns.add(fn), removeEventListener: (type, fn) => turns.delete(fn) };
    const load = makeLoader({ patched, globals: { setTimeout, clearTimeout, window }, stubs: {
        'services/registerReader': {
            openPage: async (blob) => { log.opened.push(blob); if (page instanceof Error || page?.(log.opened.length)) throw new Error('DECODE'); return { im: { w: 10, h: 10 }, code, codeLost, blob }; },
            quickLook: async (p, signal) => { log.looked += 1; log.signals.push(signal); if (digits?.(log.looked)) throw new Error('DIGITS'); return p.blob === 'ثانية' ? [num(OTHER)] : numbers; },
            readNames: async (p, asked, signal) => {
                log.read += 1; log.signals.push(signal); if (held && p.blob === 'أولى') await held;
                if (names?.(log.read)) throw new Error('ENGINE');
                const { findClaim } = load(CERT), title = p.blob === 'ثانية' ? 'مخابز الواحة الحديثة' : name, rows = [['شهادة السجل التجاري', -60], [title, 0], [elsewhere, 200]].filter(([text]) => text).map(([text, y]) => ({ text, conf: 90, words: [{ text, x0: 0, x1: 100, y0: y, y1: y + 20 }], box: { ...box, y0: y, y1: y + 20 } }));
                return { name: title && line(title, { torn }), owner: owner && line(owner), manager: manager && line(manager), isRegister, numbers: digits?.(log.looked) ? null : more, claim: findClaim(rows, asked.name), person: findClaim(rows, asked.owner) };
            },
            canRead: () => !dated,
            cropUrl: (_, b) => `blob:crop-${b.y0}`, nameShot: (p, field) => ({ src: `blob:name-${p.blob}-${field.value}`, tall: 6 }),
        },
    } });
    // البطاقةُ من فوق: تُبدَّل الصورةُ والقراءةُ جارية
    const Screen = load(SCREEN).RegisterReading; let change = null;
    const Card = () => { const [props, set] = React.useState({ picture: 'أولى', number: U, name: NAME, owner: OWNER, ...typed }); change = set; return React.createElement(Screen, props); };
    const ui = mountScreen(Card);
    for (let i = 0; i < 12; i++) await ui.settle();
    return { ui, log, gate, turns, change: (props) => change(props), tone: (t) => ui.all((n) => n.type === 'span' && n.props.children === t)[0]?.props.style.color, settle: async () => { for (let i = 0; i < 12; i++) await ui.settle(); } };
};
/** بطاقةُ الطلب كلُّها، فوق خادمٍ يرى الاسمين مختلفين ولا يعتمد بلا إقرار. */
const openReview = async (patched) => {
    const asked = [], none = () => null, real = makeLoader({ stubs: { 'services/supabaseClient': { supabase: {} } } })(REPO);
    const load = makeLoader({ patched, stubs: {
        'repositories/verificationRepository': { ...real, verificationRepository: { lateDoc: async () => null,
            lastRevocation: async () => ({ ok: true, found: false }),
            adminResolve: async (a) => { asked.push(a.nameAck); return a.nameAck ? { ok: true } : { ok: false, error: 'NAME_MISMATCH_UNACKED', legalName: a.legalName, shop: 'متجر الورد' }; },
        } },
        'context/AppContext': { useApp: () => ({ customAlert: async () => {}, customConfirm: async () => true }) },
        RegistryPanel: { RegistryPanel: none }, './RegisterDoc': { RegisterDoc: none }, './RegisterReading': { RegisterReading: none },
    } });
    const row = { id: 'v1', storeId: 'S1', shop: 'متجر الورد', ownerName: OWNER, docKind: 'cr', docNumber: U, claimedName: 'متجر الورد', legalName: null, nameMatches: true, dupNumber: false, docExpiry: null, docPath: null, status: 'submitted', decidedAt: null, rejectCode: null, adminNote: null };
    const ui = mountScreen(load(REVIEW).VerificationReview, { row, onDone: () => asked.push('اعتُمد') });
    const field = (type) => ui.all((n) => n.type === 'input' && n.props.type === type)[0], send = async () => { ui.tap(ui.buttons('اعتماد التوثيق')[0]); await ui.settle(6); };
    await ui.settle(4); ui.type(field('text'), 'متجر الورد'); await ui.settle(2);
    return { ui, asked, field, send };
};
const count = (w, t) => w.ui.text().split(t).length - 1;
const shots = (w) => w.ui.all((n) => n.type === 'img' && n.props.alt === 'قصاصةُ الرقم مكبّرةً من الصورة').map((n) => n.props.src).join();
/** قصاصاتُ الأسماء: الصورةُ داخل شريطٍ يُسحب، له اسمُه. */
const nameShots = (w) => w.ui.all((n) => n.props?.['aria-label'] === 'قصاصةُ الاسم مكبّرةً من الصورة' && n.props.tabIndex === 0 && n.props.style.overflowX === 'auto').map((n) => n.props.children);

const CASES = {
    same: ['الرقمُ والاسمُ نفسُهما، ورمزُ الورقة يفتح الموقعَ الرسميّ', async (o) => {
        const w = await open(o); return w.ui.has('✅ الرقم نفسه في الصورة') && w.ui.has('✅ الاسم نفسه في الصورة') && w.ui.has('✅ هو اسم صاحب الحساب') && w.ui.has('الموقع الرسمي للسجل التجاري. افتحه وقارن الاسم والرقم') && w.ui.all((n) => n.type === 'a')[0]?.props.href === 'https://qr.saudibusiness.gov.sa/viewcr?x=1' && !w.ui.has('تعذّر');
    }],
    number: ['ورقمٌ آخر يُقال، ومعه الرقمان وقصاصتُه', async (o) => {
        const w = await open(o, { numbers: [num(OTHER, { box: { ...box, y0: 40, y1: 60 } })] }); return w.ui.has('⛔ في الصورة رقمٌ آخر') && w.ui.has(U) && w.ui.has(OTHER) && shots(w) === 'blob:crop-40';
    }],
    old: ['وسجلٌّ قديمٌ في الصورة لا يُقال عنه «رقمٌ آخر»', async (o) => {
        const a = await open(o, { numbers: [num(OLD)] }), b = await open(o, { numbers: [num(U)], typed: { number: OLD } });
        return a.ui.has('⚠️ في الصورة رقمٌ من نوعٍ آخر') && a.ui.has('رقمُ سجلٍّ قديم') && !a.ui.has('⛔') && b.ui.has('ولم يُقرأ فيها الرقمُ الذي كتبه التاجر');
    }],
    near: ['واسمٌ يختلف بحرفٍ يُدلّ على كلمته', async (o) => {
        const w = await open(o, { name: 'مؤسسة النوز للتجارة' }); return w.ui.has('🔎 اسمٌ قريب — دقّق في الفرق') && w.ui.has('كتب التاجر «النور» وفي الصورة «النوز»') && !w.ui.has('✅ الاسم نفسه');
    }],
    more: ['وكلمةٌ زائدةٌ في وسط الاسم تُسمَّى: ليس هو نفسَه', async (o) => {
        const w = await open(o, { name: 'مؤسسة سما النور للتجارة' }); return !w.ui.has('✅ الاسم نفسه') && w.ui.has('🔎 اسمٌ قريب — دقّق في الفرق') && w.ui.has('وفي الصورة كلمات لم يكتبها التاجر: سما');
    }],
    order: ['وأبٌ وابنُه كلماتُهما واحدةٌ واسماهما اثنان', async (o) => {
        const w = await open(o, { owner: 'محمد أحمد الغامدي', typed: { owner: 'أحمد محمد الغامدي' } });
        return !w.ui.has('✅ هو اسم صاحب الحساب') && w.ui.has('🔎 قريبٌ من اسم صاحب الحساب') && w.ui.has('كلمات في الاسمين بترتيب مختلف: أحمد، محمد');
    }],
    family: ['وحسابٌ باسمه واسم عائلته لا يُقال إنه غيرُ صاحب السجل الرباعيّ', async (o) => {
        const w = await open(o, { owner: 'سالم أحمد محمد الفلاني', typed: { owner: 'سالم الفلاني' } });
        return !w.ui.has('غير اسم صاحب الحساب') && w.ui.has('🔎 قريبٌ من اسم صاحب الحساب') && w.ui.has('وفي الصورة أيضا: أحمد، محمد') && !w.ui.has('في الحساب «');
    }],
    place: ['وما كتبه التاجر في غير موضع الاسم يُقال أين هو', async (o) => {
        const w = await open(o, { name: 'مخابز الواحة الحديثة', elsewhere: NAME });
        return w.ui.has('🔎 ما كتبه التاجر ليس في موضع الاسم') && w.ui.has(`وما كتبه التاجر مقروء في موضع آخر من الصورة: «${NAME}»`) && w.ui.has('مخابز الواحة الحديثة') && !w.ui.has('✅ الاسم نفسه');
    }],
    cell: ['ورقمُ هويّةٍ كتبه التاجر لا يُقال إنه رقمُ السجل', async (o) => {
        const id = '1088888888', at = { ...box, y0: 40, y1: 60 }, w = await open(o, { numbers: [num(OLD), num(id, { candidate: false, other: true, box: at })], typed: { number: id } });
        return !w.ui.has('✅ الرقم نفسه') && w.ui.has('⛔ في الصورة رقمٌ آخر') && w.ui.has(OLD) && w.ui.has('في خانة غير خانة السجل، كالهوية أو الهاتف');
    }],
    digits: ['وإن لم تُنزَّل شبكةُ الأرقام بقي الاسمُ ورمزُ الورقة، ويُعاد بضغطة', async (o) => {
        const w = await open(o, { digits: (n) => n === 1 }), first = w.ui.has('تعذّرت قراءة الرقم. قارنه بعينك') && w.ui.has('✅ الاسم نفسه في الصورة') && w.ui.all((n) => n.type === 'a').length === 1 && !w.ui.has('⏳');
        w.ui.tap(w.ui.buttons('القراءة')[0]); await w.settle(); return first && w.ui.has('✅ الرقم نفسه في الصورة') && !w.ui.has('تعذّرت');
    }],
    number2: ['ورقمٌ مكتوبٌ لم تُعرف خانتُه يُقال كما هو', async (o) => {
        const w = await open(o, { numbers: [num(OLD, { candidate: false }), num(U)], typed: { number: OLD } }); return w.ui.has('🔎 الرقم مكتوبٌ في الصورة ولم نعرف خانته') && !w.ui.has('✅ الرقم') && !w.ui.has('⛔');
    }],
    wait: ['ولا يُقال «لم يُقرأ» ولا «نوعٌ آخر» والمحرّكُ يقرأ', async (o) => {
        const w = await open(o, { numbers: [], hold: true }), sort = await open(o, { numbers: [num(OLD)], more: [num(U, { box: { ...box, y0: 90, y1: 110 } })], hold: true }), busy = [w, sort].every((x) => x.ui.has('⏳ نتحقّق من الرقم…') && !x.ui.has('لم يُقرأ الرقم بوضوح') && !x.ui.has('⚠️ في الصورة رقمٌ من نوعٍ آخر') && !x.ui.has('رقمُ سجلٍّ قديم'));
        for (const x of [w, sort]) { x.gate.open(); await x.settle(); } return busy && w.ui.has('لم يُقرأ الرقم بوضوح — قارن بعينك') && sort.ui.has('✅ الرقم نفسه في الصورة') && !w.ui.has('⏳');
    }],
    alone: ['وما في خانة الهويّة يُقال وحدَه، لا أنه رقمُ سجلٍّ آخر', async (o) => {
        const id = '1088888888', w = await open(o, { numbers: [num(U), num(id, { candidate: false, other: true, box: { ...box, y0: 40, y1: 60 } })], typed: { number: id } });
        return w.ui.has('في خانة غير خانة السجل، كالهوية أو الهاتف') && !w.ui.has('ولم يُقرأ فيها الرقمُ الذي كتبه التاجر');
    }],
    crop: ['وقصاصةُ الاسم بجواره', async (o) => {
        const w = await open(o), none = await open(o, { name: null }); const [img, second] = nameShots(w); if (!img || nameShots(none).some((n) => n.props.src !== second?.props.src)) return false;
        // ستّةُ أسطرٍ من ارتفاع حروفه ⇒ ٩٠: حروفُه بحجم كلام البطاقة، ولا يُحشر في عرضها. ويُقال «اسحبها» إن بقي منها ما لا يُرى
        const fits = img.props.src === `blob:name-أولى-${NAME}` && img.props.style.height === 90 && img.props.style.maxWidth === 'none' && !w.ui.has('اسحب القصاصة');
        const load = async (scrollWidth) => { nameShots(w)[0].props.onLoad({ currentTarget: { parentElement: { scrollWidth, clientWidth: 246 } } }); await w.settle(); return w.ui.has('↔️ اسحب القصاصة لترى بقيتها.'); };
        const told = await load(400) === true && await load(246) === false;
        // ويُدار الجوّالُ فتضيق البطاقةُ عمّا كان يسعها، ثمّ تتّسع
        const parentElement = { scrollWidth: 400, clientWidth: 600 }, says = async () => { w.turns.forEach((f) => f()); await w.settle(); return w.ui.has('↔️ اسحب القصاصة لترى بقيتها.'); };
        nameShots(w)[0].props.onLoad({ currentTarget: { parentElement } }); await w.settle(); const wide = w.ui.has('↔️ اسحب القصاصة'); parentElement.clientWidth = 246; const narrow = await says(); parentElement.clientWidth = 600; const again = await says(), live = w.turns.size; w.ui.close();
        return fits && told && !wide && narrow && !again && live > 0 && w.turns.size === 0;
    }],
    holders: ['وقصاصةُ صاحب السجل بجوار اسمه، وقصاصةُ المدير إن كان هو', async (o) => {
        const src = async (more) => nameShots(await open(o, more)).map((n) => n.props.src).join();
        return await src({}) === `blob:name-أولى-${NAME},blob:name-أولى-${OWNER}` && await src({ owner: 'خالد سعيد الفرضي', manager: OWNER }) === `blob:name-أولى-${NAME},blob:name-أولى-${OWNER}` && await src({ owner: null }) === `blob:name-أولى-${NAME}`;
    }],
    nofile: ['وقارئُ الرمز إن لم يصل لا يُقال «لا رمزَ في الصورة»', async (o) => {
        const w = await open(o, { code: null, codeLost: true }), none = await open(o, { code: null }), said = 'لم يكتمل تنزيل قارئ الرمز، فقد تنقص القراءة. تأكّد من الإنترنت وحدّث الصفحة.';
        return w.ui.has(said) && !w.ui.has('لم يُقرأ في الصورة رمز') && !w.ui.has('رمز الصورة (QR)') && w.ui.has('✅ الرقم نفسه في الصورة') && !none.ui.has(said);
    }],
    cellless: ['واسمٌ مكتوبٌ لم تُعرف خانتُه قد يكون اسمَ صاحبها', async (o) => {
        const w = await open(o, { name: null, elsewhere: NAME }); return w.ui.has('🔎 الاسم مكتوبٌ في الصورة ولم نعرف خانته — تأكّد أنه اسم المنشأة، لا اسم صاحبها') && !w.ui.has('✅ الاسم نفسه');
    }],
    torn: ['واسمٌ بقي بجواره ما لم يُقرأ ليس «نفسه»', async (o) => {
        const w = await open(o, { torn: true }); return !w.ui.has('✅ الاسم نفسه') && w.ui.has('🔎 ما قُرئ من الاسم هو نفسه، وقد تكون له بقيّةٌ في الصورة') && w.ui.has('بجوار الاسم في الصورة كتابةٌ قد تكون بقيّتَه: انظر القصاصة.');
    }],
    script: ['واسمٌ كُتب بحروفٍ لاتينيّةٍ لا يُنذر به', async (o) => {
        const w = await open(o, { typed: { name: 'Alnoor Trading Est' } }); return w.ui.has('كُتب الاسمان بلغتين مختلفتين — قارن بعينك') && !w.ui.has('⚠️ الاسم في الصورة غير') && !w.ui.has('ولم تُقرأ هذه الكلمة');
    }],
    manager: ['والمديرُ يُسمّى مديراً، ويُقال مَن المالك', async (o) => {
        const boss = 'هند ماجد الفرضي', w = await open(o, { owner: null, manager: boss }), both = await open(o, { owner: 'خالد سعيد الفرضي', manager: OWNER });
        return w.ui.has('المدير في السجل') && !w.ui.has('صاحب السجل') && w.ui.has('والمدير قد يكون غير المالك') && w.ui.has('ولم يُقرأ في الصورة اسمُ المالك.') && !w.ui.has('تأكّد من صلته') && both.ui.has('المدير في السجل') && both.ui.has('✅ هو اسم صاحب الحساب') && both.ui.has('والمالك في الصورة: «خالد سعيد الفرضي»');
    }],
    aside: ['وصاحبٌ لم تُقرأ خانتُه يُقال أين اسمُه', async (o) => {
        const w = await open(o, { owner: null, elsewhere: OWNER }); return w.ui.has('🔎 اسم صاحب الحساب مكتوبٌ في الصورة ولم نعرف خانته') && !w.ui.has('✅ هو اسم صاحب الحساب') && !w.ui.has('لم يُقرأ في الصورة اسمُ صاحب السجل.');
    }],
    leave: ['وإغلاقُ البطاقة يوقف القراءة', async (o) => {
        const w = await open(o, { hold: true }), before = w.log.signals.length === 2 && w.log.signals.every((s) => s && !s.aborted); w.ui.close(); return before && w.log.signals.every((s) => s.aborted);
    }],
    other: ['واسمُ منشأةٍ أخرى يُقال', async (o) => {
        const w = await open(o, { name: 'مخابز الواحة الحديثة' }); return w.ui.has('⚠️ الاسم في الصورة غير الذي كتبه التاجر') && w.ui.has('مخابز الواحة الحديثة') && w.tone('⚠️ الاسم في الصورة غير الذي كتبه التاجر') === 'var(--adm-bad-fg)';
    }],
    holder: ['وصاحبُ سجلٍّ غيرُ صاحب الحساب تنبيهٌ لا إنذار', async (o) => {
        const w = await open(o, { owner: 'خالد سعيد الفرضي' }); return w.ui.has('غير اسم صاحب الحساب — تأكّد من صلته بالمنشأة') && w.tone('غير اسم صاحب الحساب — تأكّد من صلته بالمنشأة') === 'var(--adm-warn-fg)' && w.ui.has('✅ الاسم نفسه في الصورة');
    }],
    fake: ['ورمزٌ يقود إلى غير موقعٍ حكوميّ يُنذَر به، ولا زرَّ له', async (o) => {
        const w = await open(o, { code: { kind: 'other', host: 'example.com', url: null } }), none = await open(o, { code: null });
        return w.ui.has('⚠️ رمز الصورة يقود إلى موقعٍ غير حكومي') && w.ui.has('example.com') && w.ui.all((n) => n.type === 'a').length === 0 && none.ui.has('لم يُقرأ في الصورة رمز.');
    }],
    alien: ['وصورةٌ ليست سجلاً تُقال', async (o) => {
        const w = await open(o, { isRegister: false, numbers: [], name: null, owner: null, code: null });
        return w.ui.has('⚠️ لم نقرأ في الصورة عبارات السجل التجاري') && w.ui.has('لم يُقرأ الرقم بوضوح — قارن بعينك') && !w.ui.has('⛔') && !w.ui.has('⚠️ الاسم في الصورة غير');
    }],
    engine: ['وإن تعذّر محرّكُ الأسماء بقي الرقمُ والرمز، ويُعاد بضغطة', async (o) => {
        const w = await open(o, { names: (n) => n === 1 }), first = w.ui.has('تعذّرت قراءة الاسم. قارنه بعينك') && w.ui.has('✅ الرقم نفسه في الصورة') && w.ui.has('رمز الصورة (QR)') && !w.ui.has('⏳');
        w.ui.tap(w.ui.buttons('القراءة')[0]); await w.settle(); return first && w.log.read === 2 && w.ui.has('✅ الاسم نفسه في الصورة') && !w.ui.has('تعذّرت');
    }],
    dated: ['وجهازٌ لا يشغّل المحرّك لا يُعرض عليه زرُّ إعادةٍ لا ينفع', async (o) => {
        const w = await open(o, { dated: true, names: () => true }); return w.ui.has('لا تعمل على هذا الجهاز لأن نظامه قديم') && w.ui.buttons('القراءة').length === 0 && w.ui.has('✅ الرقم نفسه في الصورة');
    }],
    picture: ['وصورةٌ لا تُفتح يُقال فيها ذلك، وتُعاد', async (o) => {
        const w = await open(o, { page: (n) => n === 1 }), first = w.ui.has('تعذّرت قراءة الصورة على هذا الجهاز') && !w.ui.has('رقم السجل') && !w.ui.has('⏳');
        w.ui.tap(w.ui.buttons('القراءة')[0]); await w.settle(); return first && w.log.opened.length === 2 && w.ui.has('✅ الرقم نفسه في الصورة');
    }],
    late: ['وجوابُ صورةٍ سابقةٍ لا يُكتب فوق التي بعدها', async (o) => {
        const w = await open(o, { hold: true }), waiting = w.ui.has('⏳ نقرأ الاسم…') && w.ui.has('✅ الرقم نفسه في الصورة');
        w.change({ picture: 'ثانية', number: U, name: 'مخابز الواحة الحديثة', owner: OWNER }); await w.settle(); const now = w.ui.text(); w.gate.open(); await w.settle();
        return waiting && now.includes('⛔ في الصورة رقمٌ آخر') && now.includes('✅ الاسم نفسه في الصورة') && w.ui.text() === now;
    }],
    twice: ['والرقمُ الذي قرأه المحرّكُ وحده يُضاف مرّةً واحدة', async (o) => {
        const w = await open(o, { numbers: [], more: [num(U)] }), both = await open(o, { more: [num(U, { box: { ...box, x0: 2 } })] });
        return w.ui.has('✅ الرقم نفسه في الصورة') && shots(both) === 'blob:crop-0';
    }],
    ack: ['واسمان رآهما الخادمُ وحده مختلفين يظهر صندوقُ إقرارهما، ويُعتمد به', async (o) => {
        const w = await openReview(o), before = !w.field('checkbox'); await w.send();
        const box = w.field('checkbox'); if (!box) return false;
        box.props.onChange({ target: { checked: true } }); await w.ui.settle(3); await w.send();
        return before && w.asked.join() === 'false,true,اعتُمد';
    }],
    eye: ['ويُقال دائماً إنها قراءةٌ آليّةٌ والحكمُ للمراجع', async (o) => {
        const w = await open(o); return count(w, 'الحكمُ لعينك وللموقع الرسمي') === 1;
    }],
};
const run = async (o = {}, keys = Object.keys(CASES)) => { const got = {}; for (const k of keys) { try { got[k] = (await CASES[k][1](o)) === true; } catch { got[k] = false; } } return got; };
module.exports = { open, CASES };

if (require.main === module) (async () => {
    console.log('\n🔎 ما يراه المراجعُ بجوار صورة السجل\n');
    const got = await run(); for (const [k, [name]] of Object.entries(CASES)) check(name, got[k]);
    console.log('\n🔨 كسراتٌ متعمَّدة');
    const brk = makeBreakOf(check), src = read(SCREEN), on = (keys) => (b) => run({ [SCREEN]: b }, keys);
    for (const go of [
        brk('جوابٌ متأخّرٌ يُكتب فوق ما بعده', src, 'if (gone()) return;\n            setFull(read);', 'setFull(read);', on(['late', 'same']), ['late'], ['same']),
        brk('تعذّرُ المحرّك يُسقط الرقمَ معه', src, 'readNames(page, { name, owner }, off.signal).catch(() => null);', 'readNames(page, { name, owner }, off.signal);', on(['engine', 'same']), ['engine'], ['same']),
        brk('ولا يُعاد بضغطة', src, '[picture, name, owner, turn]', '[picture, name, owner]', on(['engine', 'picture', 'same']), ['engine', 'picture'], ['same']),
        brk('ونوعان من الأرقام يصيران «رقماً آخر»', src, "'other-sort': { tone: 'warn', say: '⚠️ في الصورة رقمٌ من نوعٍ آخر' }", "'other-sort': { tone: 'bad', say: '⛔ في الصورة رقمٌ آخر' }", on(['old', 'number']), ['old'], ['number']),
        brk('الكلمةُ المختلفةُ لا تُذكر', src, "(near || (is === 'other'", "(false || (is === 'other'", on(['near', 'same']), ['near'], ['same']),
        brk('وصاحبُ السجل يُقاس كالمنشأة', src, "holder.role === 'manager' ? MANAGER : HOLDER", "holder.role === 'manager' ? MANAGER : SHOP", on(['holder', 'other']), ['holder'], ['other']),
        brk('ورمزٌ مزوّرٌ له زرّ', src, '{code?.url && (', '{code && (', on(['fake', 'same']), ['fake'], ['same']),
        brk('وصورةٌ ليست سجلاً لا يُقال فيها شيء', src, 'full && !full.isRegister &&', 'false &&', on(['alien', 'same']), ['alien'], ['same']),
        brk('والرقمُ من القراءتين يُعرض مرّتين', src, 'joinNumbers(seen.numbers, full.numbers || [])', '[...seen.numbers, ...(full.numbers || [])]', on(['twice', 'same']), ['twice'], ['same']),
        brk('وأبعدُ رقمٍ يُعرض أوّلاً', src, 'nearestFirst(typed, read).slice(0, 2)', 'read.slice(1, 3)', on(['number', 'other']), ['number'], ['other']),
        brk('والزائدُ في الصورة لا يُذكر', src, 'near && more.length > 0', 'false', on(['more', 'family', 'same']), ['more', 'family'], ['same']),
        brk('ولا الترتيبُ المختلف', src, 'near && moved.length > 0', 'false', on(['order', 'same']), ['order'], ['same']),
        brk('وجهازٌ قديمٌ يُعرض عليه زرُّ الإعادة', src, '{canRead() && again}', '{again}', on(['dated', 'engine']), ['dated'], ['engine']),
        brk('والرسالةُ تطلب إقراراً لا موضعَ له (كما كان)', read(REVIEW), '|| (!!refused && refused === legalName.trim())', '', (b) => run({ [REVIEW]: b }, ['ack', 'same']), ['ack'], ['same']),
        brk('ولا أين وُجد ما كتبه', src, '{also && <span', '{false && <span', on(['place', 'same']), ['place'], ['same']),
        brk('ولا أن الرقم في خانةٍ أخرى', src, '{elsewhere && <span', '{false && <span', on(['cell', 'alone', 'same']), ['cell', 'alone'], ['same']),
        brk('ورقمُ الهويّة يُقال إنه سجلٌّ آخر معه', src, '!wait && !elsewhere && verdict', '!wait && verdict', on(['alone', 'old']), ['alone'], ['old']),
        brk('والحكمُ يسبق المحرّك (كما كان)', src, "const wait = busy && (verdict === 'unclear' || verdict === 'other-sort');", 'const wait = false;', on(['wait', 'same']), ['wait'], ['same']),
        brk('ويبقى ينتظر بعده', src, 'busy={!full && !lost}', 'busy={true}', on(['wait', 'old', 'same']), ['wait', 'old'], ['same']),
        brk('وما لم تُعرف خانتُه من الأسماء يُقال «نفسه» (كما كان)', src, 'same && verdict.loose ? talk.somewhere : ', '', on(['cellless', 'aside', 'same']), ['cellless', 'aside'], ['same']),
        brk('والاسمُ الناقصُ يُقال «نفسه» (كما كان)', src, 'same && torn ? PART : ', '', on(['torn', 'same']), ['torn'], ['same']),
        brk('ولا يُقال إن بجواره كتابةً', src, '{torn && <span', '{false && <span', on(['torn', 'same']), ['torn'], ['same']),
        brk('ولغتان تُقالان «لم يُقرأ»', src, 'verdict.script ? OTHER_SCRIPT : ', '', on(['script', 'same']), ['script'], ['same']),
        brk('والمديرُ يُعرض مالكاً (كما كان)', src, "holder.role === 'manager' ? MANAGER : HOLDER", 'HOLDER', on(['manager', 'holder']), ['manager'], ['holder']),
        brk('ولا يُقال مَن المالك', src, "{holder.role === 'manager' && <span", '{false && <span', on(['manager', 'holder']), ['manager'], ['holder']),
        brk('ولا قصاصةَ للاسم', src, 'verdict={named} shot={shots.name}', 'verdict={named}', on(['crop', 'same']), ['crop'], ['same']),
        brk('ومن أدار جوّالَه لا يُقال له «اسحبها» (كما كان)', src, "window.addEventListener('resize', measure);", '', on(['crop', 'same']), ['crop'], ['same']),
        brk('أو يبقى السؤالُ بعد إغلاق البطاقة', src, "return () => window.removeEventListener('resize', measure);", '', on(['crop', 'same']), ['crop'], ['same']),
        brk('ولا قصاصةَ لصاحبه (كما كان)', src, ' shot={holder.role && shots[holder.role]}', '', on(['holders', 'crop']), ['holders'], ['crop']),
        brk('وقصاصةُ المالك مع اسم المدير', src, 'shot={holder.role && shots[holder.role]}', 'shot={shots.owner}', on(['holders', 'crop']), ['holders'], ['crop']),
        brk('ويُقال «لا رمز» ولم يصل قارئُه (كما كان)', src, '{!seen.page.codeLost && <div', '{<div', on(['nofile', 'fake']), ['nofile'], ['fake']),
        brk('ولا يُقال إنه لم يصل', src, '{seen.page.codeLost && <span', '{false && <span', on(['nofile', 'fake']), ['nofile'], ['fake']),
        brk('وتُحشر في عرض البطاقة (كما كانت)', src, 'height: Math.round(15 * tall), maxWidth: \'none\'', "maxWidth: '100%', maxHeight: 150", on(['crop', 'same']), ['crop'], ['same']),
        brk('ولا يُقال إن منها ما لا يُرى', src, '{cut && <span', '{false && <span', on(['crop', 'same']), ['crop'], ['same']),
        brk('ولا رقمَ «لم نعرف خانته»', src, "loose: { tone: 'warn', say: '🔎 الرقم مكتوبٌ", "loose: { tone: 'warn', say: '✅ الرقم مكتوبٌ", on(['number2', 'same']), ['number2'], ['same']),
        brk('وتعذّرُ الأرقام يُسقط الاسمَ والرمز', src, 'quickLook(page, off.signal).catch(() => null);', 'quickLook(page, off.signal);', on(['digits', 'same']), ['digits'], ['same']),
        brk('ولا يُقال إنها تعذّرت', src, "numbers || read.numbers ? '' : 'digits'", "''", on(['digits', 'same']), ['digits'], ['same']),
        brk('والقراءةُ تستمرّ بعد الإغلاق', src, 'return () => off.abort();', 'return () => {};', on(['leave', 'late', 'same']), ['leave', 'late'], ['same']),
    ]) await go();
    console.log(`\n${fail ? '❌' : '✅'} شاشةُ قراءة السجل: ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ ' + (e.stack || e)); process.exitCode = 1; });
