#!/usr/bin/env node
/**
 * بطاقتا المهلة كما يستعملهما التاجر: الاستلامُ (ساعاتٌ وأيّامٌ وموعدٌ حتى شهر) والتوصيل (v17.25، وأُعيد بناؤه في v17.57)
 *
 * أمرُ ناصر (١٧ ديسمبر): عنوانُ البطاقة جملتُه كاملةً. وأمرُه (٣٠ ديسمبر): «ارفع سقف الاستلام واجعله يحدد بالساعات أو الأيام
 * أو بالتاريخ والوقت، بحيث يصل أقصى حد للاستلام لمدة شهر».
 *
 * البطاقتان والمستودعُ والذاكرةُ والصيغُ ملفّاتُ التطبيق نفسُها، والخادمُ وهميٌّ بقواعد هجرتَي v15_43 وv17_57: يفحص المدى،
 * ويحفظ كلَّ مهلةٍ وحدَها، ويعيد المعمولَ به. والوسائطُ تعبر `JSON` كما تعبر الشبكة (`undefined` يسقط).
 * 🪤 والجهازُ في نيويورك (`TZ`) والمتجرُ في السعودية: موعدٌ يُحسب بساعة الجهاز يسقط هنا.
 */
process.env.TZ = 'America/New_York';
process.exitCode = 1;
const React = require('react');
const { makeLoader, read } = require('./lib/realModules');
const { mountScreen } = require('./lib/liveScreen');
const { suite } = require('./lib/dealFormKit');
const { open: openForm } = require('./lib/dealFormWorld');

const FORM = 'src/pages/SellerDashboard.tsx', CAL = 'src/components/DualCalendarPicker.tsx', PICK = 'src/components/seller/PickupWindowCard.tsx', SEND = 'src/components/seller/HoldHoursCard.tsx';
const REPO = 'src/repositories/refundRepository.ts', WIN = 'src/utils/pickupWindow.ts', HOLD = 'src/utils/bookingHold.ts';
const HOUR = 3600000, NOW = Date.parse('2026-12-30T11:20:00Z');            // الأربعاء 2:20 م في الرياض
const at = (s) => Date.parse(`${s}:00+03:00`);
const NASSER = '⏳ كم من الوقت سيبقى الطلب محجوزاً للمشتري؟ وفي حال عدم حضوره خلال المدّة التي تضعها، سيُلغى طلبه.';
const SAVE = '💾 حفظ المهلة', SAVED = '✓ محفوظة', PICK_DATE = 'اضغط لاختيار التاريخ';
const say = (...list) => list.filter(([, ok]) => !ok).map(([name]) => name).join(' · ');

/** قاعدةُ المتجر الواحد. `old`: قبل هجرة v17.57 (لا بابَ جديداً ولا سقفَ شهرٍ ولا موعد). */
const makeServer = ({ pickup = null, until = null, delivery = null, min = 1, cap = null, maxP = cap === null ? 744 : Math.floor((cap - NOW) / (HOUR / 4)) / 4, maxD = 72, old = false, taki = null } = {}) => {
    const s = { pickup, until, delivery, min, maxP, maxD, old, taki, cap, now: NOW, calls: [], down: false, lose: false, gate: null };
    const usual = (kind) => { const own = kind === 'pickup' ? s.pickup : s.delivery, top = kind === 'pickup' && !s.old ? s.maxP : s.maxD; return own == null ? (kind === 'pickup' ? 2 : 6) : Math.max(s.min, Math.min(top, own)); };
    const live = () => (s.until !== null && s.until >= s.now + s.min * HOUR ? s.until : null);
    /** موعدُ المنصّة لمن لا مدّةَ له ولا موعد (v17.58). */
    const theirs = () => (s.pickup === null && s.taki !== null && s.taki >= s.now + s.min * HOUR ? s.taki : null), upto = () => live() ?? theirs();
    const last = () => cap ?? at(`${new Date(s.now + s.maxP * HOUR + 3 * HOUR).toISOString().slice(0, 10)}T23:59`);
    const out = (x, top) => x !== null && (x < s.min || x > top);
    s.policies = () => ({
        hold_pickup_custom: s.pickup, hold_delivery_custom: s.delivery, hold_min_hours: s.min, hold_max_hours: s.maxD, hold_delivery_hours: usual('delivery'),
        hold_pickup_hours: upto() ? Math.floor((upto() - s.now) / (HOUR / 4)) / 4 : usual('pickup'),
        ...(s.old ? {} : { hold_pickup_max: s.maxP, hold_pickup_usual: usual('pickup'), hold_pickup_until: upto(), hold_pickup_until_saved: s.until }),
    });
    const FN = {
        store_policies: () => s.policies(),
        merchant_set_hold: (a) => {
            const top = a.p_kind === 'pickup' ? s.maxP : s.maxD, until1 = a.p_until === null ? null : Date.parse(a.p_until);
            if (out(a.p_hours, top)) return { ok: false, error: 'OUT_OF_RANGE', min: s.min, max: top };
            if (until1 !== null && (until1 < s.now + s.min * HOUR || until1 > last())) return { ok: false, error: 'UNTIL_OUT_OF_RANGE', min: s.min, max: top, last: last() };
            if (a.p_kind === 'pickup') Object.assign(s, { pickup: a.p_hours, until: until1 }); else s.delivery = a.p_hours;
            return { ...s.policies(), ok: true };
        },
        merchant_set_booking_holds: (a) => {
            if (out(a.p_pickup, s.maxD)) return { ok: false, error: 'PICKUP_OUT_OF_RANGE', min: s.min, max: s.maxD };
            if (out(a.p_delivery, s.maxD)) return { ok: false, error: 'DELIVERY_OUT_OF_RANGE', min: s.min, max: s.maxD };
            Object.assign(s, { pickup: a.p_pickup, delivery: a.p_delivery }); return { ok: true };
        },
    };
    const NEED = { store_policies: ['p_store_id'], merchant_set_hold: ['p_kind', 'p_hours', 'p_until'], merchant_set_booking_holds: ['p_pickup', 'p_delivery'] };
    s.rpc = async (fn, args) => {
        const sent = JSON.parse(JSON.stringify(args)), writes = fn !== 'store_policies';
        if (writes) s.calls.push([fn, ...NEED[fn].map((k) => sent[k])]);
        if (!NEED[fn].every((k) => k in sent) || (s.old && fn === 'merchant_set_hold')) return { data: null, error: { code: 'PGRST202', message: fn } };
        if (s.gate && writes) await s.gate;
        if (s.down === true || s.down === fn) return { data: null, error: { message: 'Failed to fetch' } };
        const data = JSON.parse(JSON.stringify(FN[fn](sent)));
        return s.lose && writes ? { data: null, error: { message: 'Failed to fetch' } } : { data, error: null };
    };
    return s;
};

/** صفحةٌ فيها بطاقةٌ أو البطاقتان، ومستودعُها وذاكرتُه الحقيقيّان. */
const page = async (o, s, { language = 'ar', show = [PICK], real = false } = {}) => {
    const said = [], clock = { ms: NOW }; let calendar = null;
    class Now extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.ms); } static now() { return clock.ms; } }
    const app = { user: { id: 'S1' }, language, platformSettings: { bookingHolds: { pickupHours: 2, deliveryHours: 6, selfCloseMinutes: 10, pickupUntil: s.taki, capUntil: s.cap, minHours: s.min } }, customAlert: async (m) => { said.push(m); } };
    const load = makeLoader({ patched: o.patched, globals: { Date: Now }, stubs: {
        'context/AppContext': { useApp: () => app }, 'services/supabaseClient': { supabase: { rpc: s.rpc } }, 'utils/useNowTick': { useNowTick: () => 0 }, 'services/realtimeService': { realtimeService: {} },
        'utils/logger': { logger: { info() {}, warn() {}, error() {}, debug() {} } },
        'utils/lazyBoundary': { lazyBoundary: () => (p) => { calendar = p; return real ? React.createElement(load(CAL).default, p) : React.createElement('i', null, 'التقويم'); } },
        'hooks/useEscClose': { useEscClose() {} }, 'hooks/useBackClose': { useBackClose() {} }, 'hooks/useFocusTrap': { useFocusTrap() {} },
    } });
    const parts = show.map((f) => load(f).default);
    const ui = mountScreen(() => React.createElement(React.Fragment, null, ...parts.map((C, k) => React.createElement(C, { key: k }))));
    await ui.settle();
    const field = () => ui.all((h) => h.type === 'input' && h.props.inputMode === 'decimal');
    const time = () => ui.all((h) => h.type === 'input' && h.props.type === 'time')[0];
    const save = async (k = 0) => { const b = ui.all((h) => h.type === 'button' && /^(💾|✓|جارٍ|Saving)/.test(ui.words(h)))[k]; if (b.props.disabled) return false; const p = b.props.onClick(); await ui.settle(); await p; await ui.settle(); return true; };
    return Object.assign(ui, {
        s, said, clock, field, time, save, load, calendar: () => calendar,
        write: (v, k = 0) => ui.type(field()[k], v),
        pick: async (date, hm) => { await ui.press('📅'); calendar.onSelect({ gregorian: date, hijri: '' }); await ui.settle(); if (hm) ui.type(time(), hm); },
        /** زرٌّ بنصّه كاملاً: «أسبوع» لا «أسبوعان». */
        hit: async (text) => { ui.all((h) => h.type === 'button' && ui.words(h) === text)[0].props.onClick(); await ui.settle(); },
        state: (k = 0) => ui.words(ui.all((h) => h.type === 'button' && /^(💾|✓|جارٍ|Saving)/.test(ui.words(h)))[k]),
        on: () => ui.all((h) => h.type === 'button' && h.props['aria-pressed'] === true).map(ui.words).join('|'),
        line: () => ui.words(ui.all((h) => h.props.role === 'status')[0]),
    });
};
const ADM = 'src/components/admin/BookingHoldsCard.tsx';
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const sent = (s) => JSON.stringify(s.calls.map((c) => c.slice(1)));

const CASES = {
    title: ['عنوانُ الاستلام جملةُ ناصر بنصّها، وشرحُها، والإنجليزيّةُ بلا حرفٍ عربيّ', async (o) => {
        const ar = await page(o, makeServer()), en = await page(o, makeServer({ until: at('2027-01-02T16:30') }), { language: 'en' });
        return say(['العنوان', ar.lines()[0] === NASSER], ['المخبز', ar.has('المخبز') && en.has('bakery')], ['في طريقهم', ar.has('في طريقهم إليك')], ['المدفوع', ar.has('المدفوع إلكترونياً لا يُلغى تلقائياً')],
            ['الشرطُ مرّةً واحدة', ar.text().split('عدم حضوره').length === 2], ['ولا شرحَ للتوصيل', !ar.has('بدء التوصيل')], ['القائمةُ على مهلتها', ar.has('الحجوزات القائمة تبقى على المهلة')],
            ['عنوانُ الإنجليزيّة', en.lines()[0].startsWith('⏳ How long will the order stay held for the buyer?')], ['بلا عربيّة', !/[\u0600-\u06FF]/.test(en.text())]);
    }],
    fresh: ['متجرٌ لم يختر: مهلةُ تاكي مختارةٌ ومقولة، ولا شيءَ يُحفظ قبل أن يُغيَّر', async (o) => {
        const ui = await page(o, makeServer());
        return say(['الاختيار', ui.on() === 'بالساعات|مهلة تاكي (ساعتان)'], ['محفوظة', ui.state() === SAVED && !(await ui.save())], ['المعمولُ به', ui.has('والمعمول به الآن: ساعتان.')],
            ['المدى', ui.has('مهلة الاستلام بين ساعة واحدة و31 يوماً.')], ['السطرُ الحيّ', ui.line() === 'لو حجز مشترٍ الآن للاستلام من متجرك، يبقى طلبه محجوزاً له حتى الأربعاء 30 ديسمبر، الساعة 4:20 م.']) && `${ui.on()} / ${ui.line()}`;
    }],
    scope: ['وتقول البطاقةُ في كلّ صورةٍ إنها للاستلام: مهلةُ التوصيل غيرُها، ولا يعده الموعدُ بها', async (o) => {
        const out = [];
        for (const language of ['ar', 'en']) for (const s of [{ pickup: 4 }, { pickup: 72 }, { until: at('2027-01-02T16:30') }]) {
            const ui = await page(o, makeServer(s), { language }), t = ui.text(), on = ui.on(), word = language === 'ar' ? /الاستلام|استلام/ : /pick ?up/;
            const lines = [ui.line(), ...ui.lines().filter((l) => /^(كل طلب|Every new|مهلة الاستلام بين|The pickup window)/.test(l))]; ui.close();
            out.push([`${language} ${on}`, lines.every((l) => word.test(l)) && lines.length === (s.until ? 3 : 2) && !/كل طلب جديد|Every new order/.test(t)]);
        }
        return say(...out);
    }],
    heard: ['والسطرُ الذي يمشي مع الساعة لا يُقرأ على من لم يغيّر شيئاً، ولزرّ التاريخ اسمُه ويومُه', async (o) => {
        const ui = await page(o, makeServer()), live = () => ui.all((h) => h.props.role === 'status')[0].props['aria-live'], idle = live(); await ui.press('4 ساعات'); const busy = live(); await ui.press('بتاريخ ووقت');
        const names = () => (ui.all((h) => h.type === 'button' && h.props['aria-labelledby'])[0]?.props['aria-labelledby'] || '').split(' ').map((id) => ui.words(ui.all((h) => h.props.id === id)[0] || { props: {} })).join(' ');
        const none = names(); await ui.pick('2027-01-02', '16:30'); const some = names();
        return say(['ساكن', idle === 'off'], ['يُغيَّر', busy === 'polite'], ['بلا يوم', none === `التاريخ ${PICK_DATE}`], ['بيومه', some.startsWith('التاريخ السبت 2 يناير 2027')]) && `${idle}/${busy}/${none}/${some}`;
    }],
    saving: ['وزرُّ الحفظ أثناء الحفظ «جارٍ الحفظ…» ولا يُضغط ثانية', async (o) => {
        const s = makeServer(), rpc = s.rpc; let go; s.rpc = async (fn, a) => { if (/^merchant_set/.test(fn)) await new Promise((r) => { go = r; }); return rpc(fn, a); };
        const ui = await page(o, s); await ui.press('4 ساعات'); const b = () => ui.all((h) => h.type === 'button' && /^(💾|✓|جارٍ)/.test(ui.words(h)))[0], p = b().props.onClick(); await ui.settle();
        const during = `${ui.words(b())}/${b().props.disabled}`; go(); await p; await ui.settle();
        return say(['أثناءه', during === 'جارٍ الحفظ…/true'], ['بعده', ui.state() === SAVED], ['مرّةً واحدة', s.calls.length === 1]) && during;
    }],
    quick: ['ضغطةُ «4 ساعات» ثمّ الحفظ ⇒ 4، وضغطةُ «مهلة تاكي» ترجع إلى المنصّة', async (o) => {
        const ui = await page(o, makeServer()); await ui.press('4 ساعات'); await ui.save();
        const first = sent(ui.s), after = ui.state(); await ui.press('مهلة تاكي (ساعتان)'); await ui.save();
        return say(['أربع', first === '[["pickup",4,null]]' && after === SAVED], ['تاكي', ui.s.pickup === null && ui.has('والمعمول به الآن: ساعتان.')], ['الرسالة', ui.said.length === 2 && ui.said.every((m) => m.startsWith('✅ حُفظت'))]);
    }],
    days: ['«بالأيام»: أسبوعٌ ⇒ 168 ساعة، وشهرٌ ⇒ السقف، ونصفُ يومٍ يُكتب', async (o) => {
        const ui = await page(o, makeServer()); await ui.press('بالأيام'); await ui.hit('أسبوع'); await ui.save();
        const week = [ui.s.pickup, ui.on(), ui.has('والمعمول به الآن: 7 أيام.')]; await ui.press('شهر'); const line = ui.line(); await ui.save();
        const month = ui.s.pickup; ui.write('1.5'); await ui.save(); const half = [ui.s.pickup, ui.field()[0].props.value, ui.state()]; ui.write('0.5'); await ui.save();
        return say(['أسبوع', week[0] === 168 && week[1] === 'بالأيام|أسبوع' && week[2]], ['شهر', month === 744 && line.includes('السبت 30 يناير 2027، الساعة 2:20 م')], ['يومٌ ونصف', half.join() === `36,1.5,${SAVED}`], ['نصفُ يوم', ui.s.pickup === 12 && ui.field()[0].props.value === '0.5' && ui.state() === SAVED]) && `${week} / ${line} / ${month} / ${half} / ${ui.s.pickup}`;
    }],
    again: ['ومهلةُ الأيّام تُفتح بالأيّام، ومهلةُ الساعات بالساعات', async (o) => {
        const d = await page(o, makeServer({ pickup: 72 })), h = await page(o, makeServer({ pickup: 4 })), odd = await page(o, makeServer({ pickup: 50 }));
        return say(['3 أيام', d.on() === 'بالأيام|3 أيام' && d.field()[0].props.value === '3'], ['4 ساعات', h.on() === 'بالساعات|4 ساعات'], ['50 ساعة', odd.on() === 'بالساعات' && odd.field()[0].props.value === '50' && odd.has('والمعمول به الآن: يومان وساعتان.')], ['ولا تُحفظ وهي لم تُمسّ', d.state() === SAVED && odd.state() === SAVED]);
    }],
    convert: ['تبديلُ الوحدة ينقل المكتوب: 48 ساعةً يومان، ويومٌ ونصفٌ 36 ساعة، وما ليس أيّاماً لا يُخمَّن', async (o) => {
        const ui = await page(o, makeServer()); ui.write('48'); await ui.press('بالأيام'); const two = ui.field()[0].props.value; ui.write('1.5'); await ui.press('بالساعات'); const h = ui.field()[0].props.value;
        ui.write('5'); await ui.press('بالأيام'); const none = ui.field()[0].props.value;
        return say(['يومان', two === '2'], ['36', h === '36'], ['خمسُ ساعات', none === '' && ui.line().includes('اكتب عدد الأيام')]) && `${two}/${h}/${none}`;
    }],
    steps: ['زرّا الزيادة والنقصان يقفان عند الحدّين', async (o) => {
        const ui = await page(o, makeServer({ pickup: 2 })); await ui.press('أقل'); await ui.press('أقل'); const low = ui.field()[0].props.value; await ui.press('أكثر'); const up = ui.field()[0].props.value;
        await ui.press('بالأيام'); ui.write('30.5'); await ui.press('أكثر'); await ui.press('أكثر'); const top = ui.field()[0].props.value; ui.write(''); await ui.press('أكثر'); const from = ui.field()[0].props.value;
        return say(['الأرضيّة', low === '1'], ['زيادة', up === '2'], ['السقف', top === '31'], ['من فراغ', from === '1']) && `${low}/${up}/${top}/${from}`;
    }],
    parse: ['«١٫٥» تُحفظ 1.5، و«2-3» و«1.30» و800 ساعةً تُردّ بسببها ولا يُرسَل شيء', async (o) => {
        const ui = await page(o, makeServer()); ui.write('١٫٥'); await ui.save(); const ok = sent(ui.s), shown = ui.field()[0].props.value;
        for (const bad of ['2-3', '1.30', '800', '0']) { ui.write(bad); await ui.save(); }
        const [, a, b, c, d] = ui.said;
        return say(['1.5', ok === '[["pickup",1.5,null]]' && shown === '1.5'], ['لا نداء', ui.s.calls.length === 1], ['غيرُ مقروء', /اكتب رقم ساعات صحيحاً/.test(a)], ['الأرباع', /^المهلة تُضبط /.test(b)], ['المدى', c === 'المهلة يجب أن تكون بين ساعة واحدة و31 يوماً.' && d === c]) && ui.said.join(' | ');
    }],
    dparse: ['وفي الأيّام: ربعُ يومٍ و40 يوماً يُردّان بسببهما', async (o) => {
        const ui = await page(o, makeServer()); await ui.press('بالأيام'); for (const bad of ['1.25', '40', '']) { ui.write(bad); await ui.save(); }
        return say(['ربع', /الأيام تُكتب كاملة أو بنصف يوم/.test(ui.said[0])], ['40', ui.said[1] === 'المهلة يجب أن تكون بين ساعة واحدة و31 يوماً.'], ['فراغ', ui.said.length === 2 || /اكتب عدد الأيام/.test(ui.said[2])], ['لا نداء', ui.s.calls.length === 0]) && ui.said.join(' | ');
    }],
    until: ['«بتاريخ ووقت»: ما اختاره التاجرُ يُحفظ بساعة السعودية، والمدّةُ المعتادة تبقى', async (o) => {
        const ui = await page(o, makeServer({ pickup: 4 })); await ui.press('بتاريخ ووقت'); const empty = [ui.has(PICK_DATE), ui.line()]; await ui.pick('2027-01-02', '16:30'); const line = ui.line(); const st = ui.state(); await ui.save();
        return say(['قبل الاختيار', empty[0] && empty[1] === '👉 اختر التاريخ والوقت.'], ['المُرسَل', sent(ui.s) === '[["pickup",4,"2027-01-02T13:30:00.000Z"]]'], ['السطر', line === 'لو حجز مشترٍ الآن للاستلام من متجرك، يبقى طلبه محجوزاً له حتى السبت 2 يناير 2027، الساعة 4:30 م.'], ['الزرّ', st === SAVE && ui.state() === SAVED],
            ['ما بعده', ui.has('تعود مهلة الطلبات الجديدة إلى 4 ساعات.')], ['المعمولُ به', ui.has('والمعمول به الآن: حتى السبت 2 يناير 2027، الساعة 4:30 م.')], ['الهجريّ', ui.has('24 رجب 1448 هـ')]) && `${sent(ui.s)} / ${line}`;
    }],
    bounds: ['والتقويمُ محدودٌ بيوم السقف، وآخرُ دقيقةٍ فيه تُقبل، وما بعده وما قبل الأرضيّة يُردّان', async (o) => {
        const ui = await page(o, makeServer()); await ui.press('بتاريخ ووقت'); await ui.pick('2027-01-30', '23:59'); const c = ui.calendar(), limits = `${c.minDate} ${c.maxDate}`; await ui.save(); const ok = ui.s.until === at('2027-01-30T23:59');
        await ui.pick('2027-01-31', '00:00'); await ui.save(); await ui.pick('2026-12-30', '15:00'); await ui.save();
        return say(['الحدّان', limits === '2026-12-30 2027-01-30'], ['آخرُ دقيقة', ok], ['بعده', ui.said[1] === 'أبعد موعد تختاره السبت 30 يناير 2027، الساعة 11:59 م.'], ['قبل الأرضيّة', ui.said[2] === 'اختر موعداً بعد ساعة واحدة من الآن على الأقل.'], ['لا نداءَ غيرَه', ui.s.calls.length === 1]) && `${limits} / ${ui.said.join(' | ')}`;
    }],
    days2: ['والتقويمُ الحقيقيّ: يقول آخرَ يومٍ للاستلام لا «الموسم»، والتبديلُ إلى الميلاديّ يبقي اليومَ والتقويمَ مفتوحاً، واليومُ المختار يغلقه', async (o) => {
        const ui = await page(o, makeServer({ until: at('2027-01-02T16:30') }), { real: true }); await ui.press('📅'); const open = ui.lines().join(' ');
        const chosen = (t) => (/التاريخ المختار (\d+ \S+ \d+هـ \d+ \S+ \d{4})/.exec(t) || [])[1], shown = chosen(open) === '24 رجب 1448هـ 2 يناير 2027', words = open.includes('اختر آخر يوم للاستلام') || open.includes('من الأربعاء 30 ديسمبر إلى السبت 30 يناير 2027');
        await ui.press('الميلادي'); const after = ui.lines().join(' '), kept = chosen(after) === chosen(open) && ui.has('يبقى طلبه محجوزاً له حتى السبت 2 يناير 2027'), stays = ui.has('التاريخ المختار');
        const day = ui.all((h) => h.type === 'button' && /dcal-day-btn/.test(h.props.className || '') && !h.props.disabled && ui.words(h).startsWith('15'))[0]; day.props.onClick(); await ui.settle();
        const gone = !ui.has('التاريخ المختار'); await ui.save();
        const none = await page(o, makeServer(), { real: true }); await none.press('بتاريخ ووقت'); await none.press('📅'); const first = none.lines().join(' ');
        return say(['اليوم', shown], ['الجملة', words && !/الموسم|الانتهاء/.test(open + first) && first.includes('اختر آخر يوم للاستلام')], ['بقي', kept && stays], ['أُغلق', gone], ['حُفظ', ui.s.until === at('2027-01-15T16:30')]) && `${chosen(open)} ‖ ${chosen(after)} ‖ ${ui.s.until}`;
    }],
    wipe: ['و«مسح» يفرّغ التاريخَ ولا يحفظ شيئاً', async (o) => {
        const ui = await page(o, makeServer({ until: at('2027-01-02T16:30') }), { real: true }); await ui.press('📅'); await ui.press('مسح'); const line = ui.line(); await ui.save();
        return say(['يُطلب', line.includes('اختر التاريخ والوقت.')], ['لا حفظ', sent(ui.s) === '[]' && ui.s.until === at('2027-01-02T16:30')]) && `${line} ${sent(ui.s)}`;
    }],
    months: ['v17.58 — «اختر الشهر والسنة»: بضغطتين إلى أيّ شهر، وما خارج المدى لا يُضغط', async (o) => {
        const ui = await page(o, makeServer({ maxP: 26304 }), { real: true }); await ui.press('بتاريخ ووقت'); await ui.press('📅'); await ui.press('الميلادي');
        const title = () => ui.all((h) => h.type === 'button' && /اختر الشهر والسنة$/.test(h.props['aria-label'] || ''))[0], cells = () => ui.all((h) => h.type === 'button' && MONTHS.includes(ui.words(h)));
        const open = () => cells().filter((h) => !h.props.disabled).map(ui.words).join('/'), tap = async (label) => { ui.all((h) => h.type === 'button' && h.props['aria-label'] === label)[0].props.onClick(); await ui.settle(); };
        const closed = `${title().props['aria-label']} ${title().props['aria-expanded']} ${cells().length}`; title().props.onClick(); await ui.settle();
        const now = `${cells().length} ${open()}`; await tap('السنة التالية'); await tap('السنة التالية'); const mid = open(); await tap('السنة التالية'); const last = open(); await tap('السنة السابقة');
        cells().find((h) => ui.words(h) === 'مارس').props.onClick(); await ui.settle(); const there = title().props['aria-label'];
        ui.all((h) => h.type === 'button' && /dcal-day-btn/.test(h.props.className || '') && !h.props.disabled && ui.words(h).startsWith('15'))[0].props.onClick(); await ui.settle(); ui.type(ui.time(), '16:30'); await ui.save();
        return say(['مغلقٌ أوّلاً', closed === 'ديسمبر 2026، اختر الشهر والسنة false 0'], ['هذه السنة', now === '12 ديسمبر'], ['سنةٌ كاملة', mid === MONTHS.join('/')], ['آخرُ المدى', last === MONTHS.join('/').slice(0, last.length) && last.endsWith('ديسمبر')],
            ['الشهر', there === 'مارس 2028، اختر الشهر والسنة'], ['المحفوظ', ui.s.until === at('2028-03-15T16:30')]) && `${closed} ‖ ${now} ‖ ${mid} ‖ ${last} ‖ ${there} ‖ ${ui.s.until}`;
    }],
    hmonths: ['وكذلك بالهجريّ وبالإنجليزيّة، والسهمان في الشبكة للسنين وخارجَها للأشهر', async (o) => {
        const ui = await page(o, makeServer({ maxP: 26304 }), { real: true }); await ui.press('بتاريخ ووقت'); await ui.press('📅');
        const title = (u) => u.all((h) => h.type === 'button' && /(اختر الشهر والسنة|pick the month and year)$/.test(h.props['aria-label'] || ''))[0], tap = async (u, label) => { u.all((h) => h.type === 'button' && h.props['aria-label'] === label)[0].props.onClick(); await u.settle(); };
        const first = title(ui).props['aria-label']; await tap(ui, 'الشهر التالي'); const next = title(ui).props['aria-label']; title(ui).props.onClick(); await ui.settle(); await tap(ui, 'السنة التالية'); await ui.press('رمضان'); const there = title(ui).props['aria-label'];
        const en = await page(o, makeServer({ maxP: 26304 }), { real: true, language: 'en' }); await en.press('Date and time'); await en.press('📅'); await en.press('Gregorian'); title(en).props.onClick(); await en.settle(); await tap(en, 'Next year'); await en.press('June'); const enThere = title(en).props['aria-label'];
        return say(['الأوّل', first === 'رجب 1448هـ، اختر الشهر والسنة'], ['سهمُ الشهر', next === 'شعبان 1448هـ، اختر الشهر والسنة'], ['بعد سنة', there === 'رمضان 1449هـ، اختر الشهر والسنة'], ['إنجليزيّ', enThere === 'June 2027, pick the month and year'], ['بلا عربيّة', !/[\u0600-\u06FF]/.test(en.text() + enThere)])
            && `${first} ‖ ${next} ‖ ${there} ‖ ${enThere} ‖ ${en.lines().slice(-20).join('|')}`;
    }],
    bare: ['وتقويمُ بطاقة المدير: عنوانُه وحدَه، بلا جملة مدىً ولا موسم', async (o) => {
        const ui = await page(o, makeServer(), { real: true }); await ui.press('بتاريخ ووقت'); await ui.press('📅'); const p = ui.calendar(), load = makeLoader({ patched: o.patched, stubs: { 'hooks/useEscClose': { useEscClose() {} }, 'hooks/useBackClose': { useBackClose() {} }, 'hooks/useFocusTrap': { useFocusTrap() {} } } });
        const asked = ((o.patched || {})[ADM] || read(ADM)).includes('rangeNote="" minDate=') ? '' : undefined;      // كما تفتحه بطاقةُ المدير
        const cal = mountScreen(() => React.createElement(load(CAL).default, { ...p, rangeNote: asked, heading: 'اختر آخر يوم للاستلام' })); await cal.settle(); const t = cal.lines().join(' ');
        return say(['العنوان', t.includes('اختر آخر يوم للاستلام')], ['لا موسم', !t.includes('الموسم')]) && t.slice(0, 200);
    }],
    back: ['ومن موعدٍ إلى مدّة: الموعدُ يُلغى', async (o) => {
        const ui = await page(o, makeServer({ until: at('2027-01-02T16:30') })); const first = [ui.on(), ui.time().props.value, ui.state()]; await ui.press('بالساعات'); await ui.press('8 ساعات'); await ui.save();
        return say(['يُفتح على موعده', first[0] === 'بتاريخ ووقت' && first[1] === '16:30' && first[2] === SAVED], ['8', sent(ui.s) === '[["pickup",8,null]]' && ui.s.until === null]) && `${first} ${sent(ui.s)}`;
    }],
    passed: ['وموعدٌ مضى: تُفتح على المدّة، ويُقال إنه انتهى، ولا يُحفظ شيءٌ من تلقائها', async (o) => {
        const ui = await page(o, makeServer({ pickup: 4, until: at('2026-12-29T10:00') }));
        return say(['المدّة', ui.on() === 'بالساعات|4 ساعات'], ['انتهى', ui.has('انتهى الموعد الذي حدّدته من قبل (الثلاثاء 29 ديسمبر، الساعة 10:00 ص).')], ['المعمولُ به', ui.has('والمعمول به الآن: 4 ساعات.')], ['ساكن', ui.state() === SAVED && ui.s.calls.length === 0]);
    }],
    near: ['والصفحةُ مفتوحةٌ حتى اقترب الموعد: لا تقول «حتى» لما لم يعد يسري', async (o) => {
        const ui = await page(o, makeServer({ pickup: 4, until: at('2026-12-30T18:00') })); const before = ui.has('والمعمول به الآن: حتى الأربعاء 30 ديسمبر، الساعة 6:00 م.');
        ui.clock.ms = at('2026-12-30T17:01'); await ui.press('بتاريخ ووقت');
        return say(['قبل', before], ['بعد', ui.has('والمعمول به الآن: 4 ساعات.')]);
    }],
    soon: ['وموعدٌ بقي عليه أقلُّ من الأرضيّة: «اقترب» لا «انتهى»، ويُقال ما عادت إليه المهلة', async (o) => {
        const ui = await page(o, makeServer({ pickup: 4, until: at('2026-12-30T14:50') })), en = await page(o, makeServer({ pickup: 4, until: at('2026-12-30T14:50') }), { language: 'en' });
        return say(['عربيّ', ui.has('اقترب الموعد الذي حدّدته (الأربعاء 30 ديسمبر، الساعة 2:50 م)، فعادت مهلة الطلبات الجديدة إلى 4 ساعات.')], ['لا «انتهى»', !ui.has('انتهى الموعد')], ['إنجليزيّ', en.has('is close, so new orders are back to 4 hours.')]);
    }],
    after: ['وبعد الحفظ في بطاقة التوصيل يُقال المعمولُ به الجديد، لا ما قُرئ قبله', async (o) => {
        const got = [];
        for (const language of ['ar', 'en']) {
            const ui = await page(o, makeServer(), { show: [SEND], language }), now = () => (/(?:والمعمول به الآن|In effect now): ([^.]+)\./.exec(ui.text()) || [])[1]; got.push(now());
            for (const v of ['5', '10', '']) { ui.write(v); await ui.save(); got.push(now()); }
        }
        return got.join() === '6 ساعات,5 ساعات,10 ساعات,6 ساعات,6 hours,5 hours,10 hours,6 hours' ? '' : got.join();
    }],
    lowered: ['والمديرُ خفض السقفَ بعد أن حفظ التاجر: يُعرض ويُوعد بما يسري لا بما حُفظ', async (o) => {
        const ui = await page(o, makeServer({ pickup: 240, delivery: 60, maxP: 48, maxD: 24 }), { show: [PICK, SEND] }), up = await page(o, makeServer({ pickup: 1, min: 3 }));
        return say(['الاستلام', ui.has('والمعمول به الآن: يومان.')], ['الوعد', ui.line().includes('الجمعة 1 يناير 2027، الساعة 2:20 م')], ['التوصيل', ui.has('والمعمول به الآن: 24 ساعة.')], ['والأرضيّةُ رُفعت', up.has('والمعمول به الآن: 3 ساعات.') && up.line().includes('الساعة 5:20 م')]) && `${ui.line()} ‖ ${up.line()}`;
    }],
    capped: ['وموعدٌ محفوظٌ ومعه مدّةٌ فوق السقف الجديد: بطاقةٌ لم تُمسّ ليس فيها ما يُحفظ', async (o) => {
        const ui = await page(o, makeServer({ pickup: 240, maxP: 48, until: at('2026-12-31T18:00') })), quiet = ui.state(); ui.type(ui.time(), '19:00'); const moved = ui.state(); await ui.save();
        return say(['ساكنة', quiet === SAVED], ['تُحفظ حين يتغيّر الوقت', moved === SAVE], ['بمدّةٍ يقبلها الخادم', sent(ui.s) === JSON.stringify([['pickup', 48, new Date(at('2026-12-31T19:00')).toISOString()]])]) && `${quiet} ${moved} ${sent(ui.s)}`;
    }],
    form: ['وتقويمُ نموذج العرض: لا موسمَ يُذكر وليس ثمّ موسم، ولتاريخ البدء عنوانُه، وللموسم القائم مداه', async (o) => {
        const seen = async (language, from) => {
            const w = openForm({ rows: [], patched: o.patched, language }); await w.go(5000); for (const t of language === 'ar' ? ['يبدأ في موعد لاحق', 'بالتاريخ'] : ['Starts later', 'By Date']) await w.press(t, 100);
            const text = [];
            for (const k of [0, 1]) {
                w.ui.tap(w.ui.buttons('📅')[k]); await w.go(100); const p = w.lazy.DualCalendarPicker, load = makeLoader({ patched: o.patched, stubs: { 'hooks/useEscClose': { useEscClose() {} }, 'hooks/useBackClose': { useBackClose() {} }, 'hooks/useFocusTrap': { useFocusTrap() {} } } });
                const cal = mountScreen(() => React.createElement(load(CAL).default, { ...p, currentHijri: '', currentGregorian: '', ...from })); await cal.settle(); text.push(cal.lines().join(' ')); cal.close(); p.onClose(); await w.go(100);
            }
            w.ui.close(); return text;
        };
        const [start, end] = await seen('ar'), [enStart, enEnd] = await seen('en'), [, season] = await seen('ar', { maxDate: '2027-02-10' });
        return say(['البدء', start.includes('اختر تاريخ البدء') && !/الموسم|الانتهاء/.test(start)], ['الانتهاء', end.includes('اختر تاريخ الانتهاء') && !end.includes('الموسم')], ['إنجليزيّ', enStart.includes('Select a start date') && enEnd.includes('Select an expiry date') && !/Season/.test(enStart + enEnd)],
            ['والموسمُ القائم', season.includes('المسموح داخل الموسم') && season.includes('إلى 2027-02-10')]) && `${start.slice(0, 160)} ‖ ${end.slice(0, 160)} ‖ ${enStart.slice(0, 160)}`;
    }],
    takidate: ['v17.58 — موعدُ المنصّة لمتجرٍ لم يختر: يُقال «حتى…» ولا يُعدّ موعدَه، ولا شيءَ يُحفظ', async (o) => {
        const taki = at('2027-03-15T16:30'), ui = await page(o, makeServer({ taki })), en = await page(o, makeServer({ taki }), { language: 'en' }), own = await page(o, makeServer({ taki, pickup: 4 }));
        return say(['الاختيار', /^بالساعات\|مهلة تاكي \(حتى \S+ 15 مارس/.test(ui.on())], ['محفوظة', ui.state() === SAVED && !(await ui.save())], ['المعمولُ به', /والمعمول به الآن: حتى \S+ 15 مارس/.test(ui.text())],
            ['السطرُ الحيّ', /محجوزاً له حتى \S+ 15 مارس/.test(ui.line())], ['إنجليزيّ', /TAKI default \(until .*March 15/.test(en.text()) && !/[\u0600-\u06FF]/.test(en.text())],
            ['ومن اختار مدّتَه على مدّته', own.has('والمعمول به الآن: 4 ساعات.')]) && `${ui.on()} ‖ ${ui.line()} ‖ ${ui.text().slice(-260)}`;
    }],
    takiown: ['وموعدُ المتجر فوق موعد المنصّة، وحين يقترب يعود إلى مهلة تاكي', async (o) => {
        const taki = at('2027-03-15T16:30'), ui = await page(o, makeServer({ taki, until: at('2027-01-02T16:30') })), gone = await page(o, makeServer({ taki, until: NOW + 20 * 60000 }));
        return say(['موعدُه', ui.on().startsWith('بتاريخ ووقت') && /والمعمول به الآن: حتى \S+ 2 يناير/.test(ui.text())], ['وما اقترب', /فعادت مهلة الطلبات الجديدة إلى مهلة تاكي/.test(gone.text()) && /والمعمول به الآن: حتى \S+ 15 مارس/.test(gone.text())])
            && `${ui.on()} ‖ ${gone.text().slice(0, 900)}`;
    }],
    longest: ['وسقفٌ من مئة سنة: أزرارُ الأيّام حتى سنة ثم السقفُ نفسُه، ويُحفظ ما اختير', async (o) => {
        const ui = await page(o, makeServer({ maxP: 876000 })); await ui.press('بالأيام'); const t = ui.text(); await ui.hit('شهران'); await ui.save();
        return say(['الأزرار', ['أسبوع', 'شهر', 'شهران', '3 أشهر', '6 أشهر', 'سنة', '100 سنة'].every((x) => ui.buttons(x).length > 0)], ['المحفوظ', ui.s.pickup === 1440], ['المدى', t.includes('مهلة الاستلام بين ساعة واحدة و100 سنة.')], ['شهران لا ستّون يوماً', (await page(o, makeServer({ maxP: 1440 }))).has('بين ساعة واحدة وشهرين.')], ['إنجليزيّ', (await page(o, makeServer({ maxP: 43800 }), { language: 'en' })).has('between one hour and 5 years')], ['وما ليس أشهراً كاملة بأيّامه', (await page(o, makeServer({ maxP: 1464 }))).has('بين ساعة واحدة و61 يوماً.')]) && `${sent(ui.s)} ‖ ${t.slice(0, 700)}`;
    }],
    capdate: ['وسقفٌ وضعه المديرُ تاريخاً: يُقال بالأيّام التامّة، وآخرُ يومٍ في التقويم لا يتقدّم والبطاقةُ مفتوحة', async (o) => {
        const end = at('2027-06-30T23:59'), ui = await page(o, makeServer({ cap: end })), t = ui.text();
        ui.clock.ms += 20 * 60000; await ui.press('بتاريخ ووقت'); await ui.press('📅'); const p = ui.calendar();
        return say(['المدى', t.includes('بين ساعة واحدة و182 يوماً.')], ['آخرُ يوم', p.maxDate === '2027-06-30']) && `${p.maxDate} ${(/بين ساعة[^.]*\./.exec(t) || [])[0]}`;
    }],
    dayturns: ['وسقفٌ بالأيّام والبطاقةُ مفتوحةٌ عبر منتصف الليل: آخرُ يومٍ كما عُرض أوّلاً', async (o) => {
        const ui = await page(o, makeServer({ maxP: 240 })); await ui.press('بتاريخ ووقت'); await ui.press('📅'); const was = ui.calendar().maxDate; ui.clock.ms += 23 * HOUR; await ui.press('بالأيام'); await ui.press('بتاريخ ووقت'); await ui.press('📅'); const p = ui.calendar();
        return say(['آخرُ يوم', was === p.maxDate && /^2027-01-\d\d$/.test(was)]) && `${was} ${p.maxDate}`;
    }],
    capcut: ['وتاجرٌ مدّتُه أطولُ من سقفٍ بتاريخ: يُقال له اليومُ الذي يُطبَّق، لا «100 يوم و5.25 ساعة»', async (o) => {
        const cap = at('2027-04-10T23:59'), ar = (await page(o, makeServer({ pickup: 4320, cap }))).text(), en = (await page(o, makeServer({ pickup: 4320, cap }), { language: 'en' })).text(), free = (await page(o, makeServer({ pickup: 1440, cap }))).text();
        return say(['المعمولُ به', ar.includes('والمعمول به الآن: حتى السبت 10 أبريل 2027، الساعة 11:59 م.')], ['ومثالُه', ar.split('حتى السبت 10 أبريل 2027، الساعة 11:59 م').length === 3], ['بلا كسور', !/يوماً? و[\d.]+ ساعة/.test(ar)], ['إنجليزيّ', en.includes('In effect now: until Saturday, April 10, 2027 at 11:59 PM.')], ['ومن دون السقف بمدّته', free.includes('والمعمول به الآن: 60 يوماً.')]) && [ar, en, free].map((x) => (/(?:والمعمول به الآن|In effect now)[^\n]*/.exec(x) || [])[0]).join(' ‖ ');
    }],
    limits: ['والسقفُ من المدير: عشرةُ أيّامٍ ⇒ لا أسبوعين ولا شهرَ في الأزرار', async (o) => {
        const ui = await page(o, makeServer({ maxP: 240 })); await ui.press('بالأيام'); const t = ui.text();
        return say(['أسبوع', t.includes('أسبوع')], ['لا أسبوعان', !t.includes('أسبوعان')], ['لا شهر', !t.includes('شهر')], ['السقفُ زرّ', t.includes('10 أيام')], ['المدى', t.includes('بين ساعة واحدة و10 أيام')]);
    }],
    typing: ['وما كُتب أثناء الحفظ يبقى تحت يد التاجر', async (o) => {
        const s = makeServer(), ui = await page(o, s); let open; s.gate = new Promise((r) => { open = r; }); ui.write('3'); const b = ui.button(SAVE); const p = b.props.onClick(); await ui.settle(); const busy = ui.state(); ui.write('5'); open(); await p; await ui.settle();
        return say(['جارٍ', busy === 'جارٍ الحفظ…'], ['حُفظ 3', s.pickup === 3], ['وبقيت 5', ui.field()[0].props.value === '5' && ui.state() === SAVE]) && `${busy} ${ui.field()[0].props.value} ${ui.state()}`;
    }],
    unread: ['وتعذّرُ القراءة لا يعرض حقلاً، والإعادةُ تعمل', async (o) => {
        const s = makeServer({ pickup: 4 }); s.down = 'store_policies'; const ui = await page(o, s); const none = ui.field().length === 0 && ui.has('تعذّر جلب مهلتك الحالية'); s.down = false; await ui.press('↻ إعادة المحاولة');
        return say(['بلا حقول', none], ['بعد الإعادة', ui.on() === 'بالساعات|4 ساعات']);
    }],
    lost: ['وردٌّ ضاع بعد أن كُتب: يُقال «تعذّر»، وبطاقةٌ تُفتح بعده تقرأ الحقيقة', async (o) => {
        const s = makeServer(), ui = await page(o, s); s.lose = true; await ui.press('8 ساعات'); await ui.save(); s.lose = false;
        const r = await ui.load(REPO).refundRepository.storePolicies('S1');
        return say(['قيل', ui.said[0] === 'تعذّر الحفظ — حاول مرة أخرى.'], ['وبقي ما كتبه', ui.field()[0].props.value === '8' && ui.state() === SAVE], ['والذاكرةُ أُبطلت', r.holdPickupCustom === 8]);
    }],
    moved: ['والسقفُ ضُيّق وهي مفتوحة: الرسالةُ بمدى الخادم لا بما في الشاشة', async (o) => {
        const s = makeServer(), ui = await page(o, s); s.maxP = 48; await ui.press('بالأيام'); await ui.press('3 أيام'); await ui.save(); await ui.press('بتاريخ ووقت'); await ui.pick('2027-01-20', '10:00'); await ui.save();
        return say(['المدّة', ui.said[0] === 'المهلة يجب أن تكون بين ساعة واحدة ويومين.'], ['الموعد', ui.said[1] === 'الموعد خارج المدى المسموح. أبعد موعد تختاره الجمعة 1 يناير 2027، الساعة 11:59 م.']) && ui.said.join(' | ');
    }],
    old: ['وقبل هجرة الخادم: لا موعدَ ولا شهر، والحفظُ من الباب القديم ولا يمسّ التوصيل', async (o) => {
        const s = makeServer({ old: true, delivery: 5 }), ui = await page(o, s); const t = ui.text(); await ui.press('بالأيام'); const top = ui.text(); await ui.press('3 أيام'); await ui.save();
        return say(['لا موعد', !t.includes('بتاريخ ووقت')], ['السقف', t.includes('بين ساعة واحدة و3 أيام') && !top.includes('أسبوع')], ['حُفظ', s.pickup === 72 && s.delivery === 5 && s.calls.at(-1)[0] === 'merchant_set_booking_holds'], ['قيل', ui.said[0]?.startsWith('✅') && ui.state() === SAVED]) && `${s.pickup} ${s.delivery} ${ui.said}`;
    }],
    oldout: ['وهناك: مهلةُ توصيلٍ خارج المدى لا تقفل حفظَ الاستلام، وخارجُ المدى يُسمّى', async (o) => {
        const s = makeServer({ old: true, delivery: 100 }), ui = await page(o, s); await ui.press('4 ساعات'); await ui.save(); const kept = s.delivery; s.maxD = 3; ui.write('5'); await ui.save();
        return say(['حُفظ', s.pickup === 4 && kept === 72], ['المدى', ui.said[1] === 'المهلة يجب أن تكون بين ساعة واحدة و3 ساعات.']) && `${s.pickup} ${kept} ${ui.said.join(' | ')}`;
    }],
    send: ['بطاقةُ التوصيل: جملتُها وشرحُها، ولا تَعِد بـ«عدم حضوره»', async (o) => {
        const ar = await page(o, makeServer(), { show: [SEND] }), en = await page(o, makeServer(), { show: [SEND], language: 'en' }), t = ar.text();
        return say(['العنوان', ar.lines()[0] === '⏳ كم من الوقت سيبقى طلب التوصيل محجوزاً للمشتري؟ وفي حال عدم بدء توصيله خلال المدّة التي تضعها، سيُلغى طلبه.'], ['لا حضور', !t.includes('حضوره') && !t.includes('المخبز') && !t.includes('في طريقهم إليك')],
            ['متى تتوقّف', t.includes('تتوقّف المهلة بمجرّد أن تضغط «🚚 بدء التوصيل»، ويظهر هذا الزرّ بعد «تأكيد استلام الطلب».')], ['وليس إلى الأبد', t.includes('فالطلب الذي انطلق ولم يُتمَّ يُلغى تلقائياً بعد مهلة أمانٍ تحدّدها المنصّة.')],
            ['المدى', t.includes('المهلة بين ساعة واحدة و3 أيام. والمعمول به الآن: 6 ساعات.')], ['بلا عربيّة', !/[\u0600-\u06FF]/.test(en.text()) && en.has('How long will a delivery order stay held')]);
    }],
    sendsave: ['وتحفظ التوصيلَ وحده، ومهلةُ الاستلام وموعدُه كما هما', async (o) => {
        const s = makeServer({ pickup: 4, until: at('2027-01-02T16:30') }), ui = await page(o, s, { show: [SEND] }); ui.write('٣'); await ui.save(); const shown = ui.field()[0].props.value; ui.write('1.30'); await ui.save(); ui.write('100'); await ui.save(); ui.write(''); await ui.save();
        return say(['3', s.calls[0].join() === 'merchant_set_hold,delivery,3,' && shown === '3'], ['الأرباع', /^المهلة تُضبط /.test(ui.said[1])], ['المدى', ui.said[2] === 'المهلة يجب أن تكون بين ساعة واحدة و3 أيام.'], ['وفراغٌ يتبع تاكي', s.delivery === null], ['الاستلام', s.pickup === 4 && s.until === at('2027-01-02T16:30')]) && `${s.calls.join(' | ')} / ${ui.said.join(' | ')}`;
    }],
    both: ['والبطاقتان معاً، كلٌّ تحفظ مهلتَها ولا تُعيد الأخرى', async (o) => {
        const s = makeServer({ pickup: 2, delivery: 2 }), ui = await page(o, s, { show: [PICK, SEND] }); await ui.press('8 ساعات'); await ui.save(0); ui.write('5', 1); await ui.save(1); await ui.press('بالأيام'); await ui.press('3 أيام'); await ui.save(0);
        return say(['الاستلام', s.pickup === 72], ['التوصيل', s.delivery === 5]) && `${s.pickup} ${s.delivery}`;
    }],
};

const BREAKS = [
    ['والمعمولُ به يبقى ما قبل الحفظ', SEND, 'text, now: undefined });', 'text });', ['after'], ['lowered', 'send']],
    ['وبطاقةٌ لم تُمسّ تعرض الحفظ', PICK, 'asked.until !== live || (asked.until === null && asked.hours !== known.hours)', 'asked.until !== live || asked.hours !== known.hours', ['capped'], ['until']],
    ['وسقفُ التاريخ لا يُقرأ', PICK, 'const capAt = liveMoment(taki.capUntil, taki.minHours, now), last = capAt ?? known.last;', 'const capAt = null as number | null, last = known.last;', ['capcut'], ['title']],
    ['والمعمولُ به بالمدّة لا باليوم', PICK, "cut ? `حتى ${momentLabel(capAt, true)}` : windowLabel(usual, true)}.`", 'windowLabel(usual, true)}.`', ['capcut'], ['title']],
    ['ومثالُه يتجاوز السقف', PICK, 'Math.min(capAt ?? Infinity, now +', 'Math.min(Infinity, now +', ['capcut'], ['title']],
    ['وسقفُ التاريخ يُقال بكسور الساعات', 'src/utils/bookingHold.ts', 'hi > 720 ? Math.floor(hi / 24) * 24 : hi', 'hi', ['capdate'], ['longest']],
    ['وآخرُ يومٍ يتقدّم مع الساعة', PICK, 'last = capAt ?? known.last;', 'last = capAt ?? lastPickupMoment(now, known.max);', ['dayturns'], ['longest', 'capdate']],
    ['والموسمُ يُذكر بلا موسم', CAL, '{(rangeNote ?? maxDate) && (', '{(rangeNote || minDate || maxDate) && (', ['form'], ['days2']],
    ['وبطاقةُ المدير يُذكر فيها موسم', ADM, 'rangeNote="" minDate=', 'minDate=', ['bare'], ['title']],
    ['والبدءُ بعنوان الانتهاء', FORM, "(isRTL ? 'اختر تاريخ البدء' : 'Select a start date')", 'undefined', ['form'], ['days2']],
    ['والموعدُ وعدٌ لكلّ طلب', PICK, 'كل طلب استلام جديد يبقى', 'كل طلب جديد يبقى', ['scope'], ['fresh']],
    ['والسطرُ بلا كلمة الاستلام', PICK, 'الآن للاستلام من متجرك، يبقى', 'الآن يبقى', ['scope', 'fresh'], ['steps']],
    ['ويُقرأ كلَّ دقيقة', PICK, "aria-live={dirty ? 'polite' : 'off'}", "aria-live='polite'", ['heard'], ['quick']],
    ['وزرُّ التاريخ بلا اسم', PICK, ' aria-labelledby="taki-pickup-date taki-pickup-day"', '', ['heard'], ['quick']],
    ['والزرُّ يُضغط أثناء الحفظ', PICK, 'disabled={busy || !dirty}', 'disabled={!dirty}', ['saving'], ['quick']],
    ['ويومٌ ونصفٌ يُفرَّغ بعد الحفظ', PICK, 'h % (24 * DAY_STEP) === 0', 'wholeDays(h)', ['days'], ['fresh']],
    ['وما اقترب يُقال إنه انتهى', PICK, 'known.passed > now', 'known.passed < 0', ['soon'], ['passed']],
    ['والمعمولُ به ما حُفظ لا ما يسري', PICK, 'usual: r.holdPickupUsual ?? r.holdPickupHours', 'usual: r.holdPickupCustom ?? r.holdPickupHours', ['lowered'], ['fresh']],
    ['والوعدُ بما حُفظ فوق السقف', PICK, 'Math.max(known.min, capAt === null ? Math.min(known.max, asked.hours) : asked.hours)', 'asked.hours', ['lowered'], ['fresh']],
    ['ومهلةُ التوصيل كذلك', SEND, 'saved?.now ??', 'undefined ??', ['lowered'], ['send']],
    ['التبديلُ يمسح ما اختير', CAL, "        const at = selectedGreg ?? today;\n", "        const at = selectedGreg ?? today; onSelect({ hijri: '', gregorian: '' });\n", ['days2'], ['wipe']],
    ['ويومُ التقويم بغرينتش', CAL, 'const d = new Date(y, m - 1, day);', 'const d = new Date(currentGregorian);', ['days2'], ['wipe']],
    ['وجملةُ الموسم في المهلة', CAL, '{rangeNote ?? (isRTL', '{false || (isRTL', ['days2'], ['wipe']],
    ['وعنوانُ الانتهاء', CAL, '{heading ?? (isRTL', '{false || (isRTL', ['days2'], ['wipe']],
    ['الموعدُ يُحسب بساعة الجهاز', WIN, "const ms = Date.parse(`${date}T${time}:00+03:00`);", "const ms = Date.parse(`${date}T${time}:00`);", ['until', 'bounds'], ['quick']],
    ['والعرضُ بساعة الجهاز', WIN, "{ timeZone: 'Asia/Riyadh', ...o }", '{ ...o }', ['until', 'fresh'], ['quick']],
    ['السقفُ إلى الساعة لا إلى آخر اليوم', WIN, "riyadhMoment(riyadhParts(now + maxHours * HOUR_MS).date, '23:59') as number", 'now + maxHours * HOUR_MS', ['bounds'], ['until']],
    ['المدّةُ الطويلة بالساعات', WIN, 'if (days < 2) return say(hours, false);', 'return say(hours, false);', ['fresh', 'days', 'limits'], ['quick']],
    ['الأيّامُ تُحفظ كما كُتبت', PICK, 'const hours = days ? x * 24 : x;', 'const hours = x;', ['days', 'both'], ['quick', 'until']],
    ['الموعدُ يمحو المدّةَ المعتادة', PICK, 'return { hours: known.hours === null ? null : Math.max(known.min, Math.min(known.max, known.hours)), until: at };', 'return { hours: null, until: at };', ['until'], ['bounds']],
    ['المدّةُ لا تُلغي الموعد', PICK, 'return { hours, until: null };', 'return { hours, until: live };', ['back'], ['quick']],
    ['موعدٌ لا يسري يبقى «المعمول به»', PICK, 'const live = known.until !== null && known.until >= first ? known.until : null;', 'const live = known.until;', ['near'], ['until']],
    ['والماضي لا يُقال', PICK, 'passed: until === null ? r.holdPickupUntilSaved ?? null : null,', 'passed: null,', ['passed'], ['until']],
    ['ما كُتب أثناء الحفظ يُمحى', PICK, 'setDraft((cur) => (!cur || !sent || same(cur, sent) ? { ...draftOf(k), ...(sent ? { mode: sent.mode } : {}) } : cur));', 'setDraft(draftOf(k));', ['typing'], ['until']],
    ['فشلُ القراءة يعرض الحقول فارغة', PICK, 'if (!r.ok || r.holdMinHours == null || max == null) { setFailed(true); return; }', 'if (!r.ok || r.holdMinHours == null || max == null) { setKnown({ hours: null, until: null, min: 1, max: 744, passed: null, dates: true }); setDraft(draftOf({ hours: null, until: null })); return; }', ['unread'], ['quick']],
    ['بلا فحص الأرباع', PICK, 'if (hours !== known.hours && !onHoldStep(x, days ? DAY_STEP : HOLD_HOUR_STEP)) {', 'if (false) {', ['parse', 'dparse'], ['quick']],
    ['بلا فحص المدى في الصفحة', PICK, 'if (hours !== known.hours && (hours < known.min || hours > known.max)) return', 'if (false) return', ['parse', 'dparse'], ['moved']],
    ['الموعدُ البعيد يصل إلى الخادم', PICK, 'if (at > last) return', 'if (false) return', ['bounds'], ['until', 'moved']],
    ['الأزرارُ لا تعرف سقفَ المدير', PICK, 'QUICK_DAYS.filter((n) => n * 24 >= known.min && n < topDays && ', 'QUICK_DAYS.filter((n) => ', ['limits'], ['title']],
    ['سهما الشبكة للأشهر', CAL, "if (months) return mode === 'hijri'", "if (false) return mode === 'hijri'", ['months', 'hmonths'], ['title']],
    ['شهرٌ خارج المدى يُضغط', CAL, 'off = (firstMonth !== null && at < firstMonth) || (lastMonth !== null && at > lastMonth), here', 'off = false, here', ['months'], ['title']],
    ['واختيارُ الشهر لا يفتحه', CAL, "else setViewGreg({ y: viewGreg.y, m: m - 1 });\n        setMonths(false);", "else setViewGreg({ y: viewGreg.y, m: m - 1 });", ['months'], ['title']],
    ['موعدُ المنصّة يُحسب موعدَه', 'src/repositories/refundRepository.ts', "holdPickupUntilOwn: n(d.hold_pickup_until_saved) != null &&", "holdPickupUntilOwn: true ||", ['takidate'], ['title']],
    ['ولا يُقال', PICK, 'const takiUntil = liveMoment(taki.pickupUntil, taki.minHours, now);', 'const takiUntil = null as number | null;', ['takidate', 'takiown'], ['title']],
    ['والسنينُ تُقال أيّاماً', 'src/utils/bookingHold.ts', '${spanLabel(top, true, true)}', '${windowLabel(top, true, true)}', ['longest'], ['title']],
    ['والأيّامُ تقف عند شهر', PICK, 'const QUICK_DAYS = [1, 2, 3, 7, 14, 30, 60, 90, 180, 365];', 'const QUICK_DAYS = [1, 2, 3, 7, 14, 30];', ['longest'], ['title']],
    ['زرُّ الزيادة لا يقف', PICK, 'Math.min(Math.floor(known.max / unit), by > 0', 'Math.min(Infinity, by > 0', ['steps'], ['quick']],
    ['التبديلُ يخمّن يوماً من خمس ساعات', PICK, '{ days: inDaysText(h) }', '{ days: String(Math.ceil(h / 24)) }', ['convert'], ['quick']],
    ['الخادمُ القديم يُعرض له الموعد', PICK, 'dates: r.holdPickupMax != null,', 'dates: true,', ['old'], ['until']],
    ['ولا بابَ قديماً', REPO, "if (error?.code === 'PGRST202' && until === null) {", 'if (false) {', ['old', 'oldout'], ['quick']],
    ['والبابُ القديم يمحو المهلةَ الأخرى', REPO, "const other = (kind === 'pickup' ? now.holdDeliveryCustom : now.holdPickupCustom) ?? null;", 'const other = null;', ['old'], ['quick']],
    ['ومهلةٌ خارج المدى تقفله', REPO, 'const kept = other === null ? null : Math.max(lo, Math.min(hi, other));', 'const kept = other;', ['oldout'], ['old']],
    ['والحفظُ لا يُبطل الذاكرة', REPO, "        invalidateAsyncMemo(storePoliciesKey(storeId));\n        if (error) return { ok: false, error: error.message };\n        const d: any = data || {};\n        return d.ok ? { ok: true }\n", "        if (error) return { ok: false, error: error.message };\n        const d: any = data || {};\n        return d.ok ? { ok: true }\n", ['lost'], ['quick']],
    ['بطاقةُ التوصيل تحفظ الاستلام', SEND, "refundRepository.saveHold(uid, 'delivery', hours)", "refundRepository.saveHold(uid, 'pickup', hours)", ['sendsave', 'both'], ['quick', 'send']],
    ['وتحفظ «1.30»', SEND, 'if (hours !== null && !onHoldStep(hours, HOLD_HOUR_STEP)) {', 'if (false) {', ['sendsave'], ['both']],
    ['والقارئُ يقصّ «2-3» إلى 2', HOLD, null, null, ['parse'], ['quick']],
];
{
    // قارئُ الحقل: أيُّ شكلٍ كان في الملفّ، الكسرةُ تجعله `parseFloat` القديم
    const src = read(HOLD), m = /export const parseHoldHours = [\s\S]*?\n\};\n/.exec(src);
    if (!m) throw new Error('parseHoldHours ليست في utils/bookingHold.ts');
    const last = BREAKS[BREAKS.length - 1]; last[2] = m[0]; last[3] = "export const parseHoldHours = (raw: string): number | null | undefined => { const n = parseFloat(raw); return raw.trim() === '' ? null : Number.isFinite(n) ? n : undefined; };\n";
}

suite('بطاقتا مهلة الحجز', CASES, BREAKS);
