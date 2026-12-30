#!/usr/bin/env node
/**
 * المهلةُ كما يراها المشتري: ورقةُ الحجز، وعدّادُ «حجوزاتي»، وقارئُ مهلة المتجر، ومسافةُ الفرع، والبوتان (v17.57)
 *
 * صارت مهلةُ الاستلام تبلغ شهراً وتقبل تاريخاً ووقتاً. فكلُّ موضعٍ يقولها يقولها بالأيّام أو بالموعد، والموعدُ يسقط
 * في لحظته لا حين تُعاد قراءةُ الصفحة، والبوتُ يقول ما يقوله الموقعُ حرفاً بحرف.
 */
process.env.TZ = 'America/New_York';
process.exitCode = 1;
const React = require('react');
const { makeLoader, read } = require('./lib/realModules');
const { mountScreen } = require('./lib/liveScreen');
const { makeClock } = require('./lib/fakeClock');
const { suite } = require('./lib/dealFormKit');
const { openApp, person, row, NOW: OPENED } = require('./lib/appWorld');
const BOT = require('../server/lib/holds'), HOURS_BOT = require('../server/lib/hours');

const WIN = 'src/utils/pickupWindow.ts', NOTICE = 'src/components/HoldNotice.tsx', LEFT = 'src/components/HoldCountdown.tsx';
const DEAL = 'src/pages/DealDetails.tsx', HOURS = 'src/utils/workingHours.ts';
const HOOK = 'src/hooks/useStoreHold.ts', FLIGHT = 'src/utils/bookingPreflight.ts';
const HOLDS = 'server/lib/holds.js', CTX = 'src/context/AppContext.tsx', BOOK = 'src/repositories/bookingRepository.ts';
const HOUR = 3600000, NOW = Date.parse('2026-12-30T11:20:00Z'), at = (s) => Date.parse(`${s}:00+03:00`);
const say = (...list) => list.filter(([, ok]) => !ok).map(([name]) => name).join(' · ');

const world = (o, { policies = null, down = false } = {}) => {
    const clock = makeClock(), start = clock.now(), w = { policies, down, asks: 0, said: null, taki: { pickupHours: 2, deliveryHours: 6, pickupUntil: null, capUntil: null, minHours: 1 }, clock, now: () => NOW + clock.now() - start };
    class Now extends Date { constructor(...a) { if (a.length) super(...a); else super(w.now()); } static now() { return w.now(); } }
    const channel = { on: (_, filter, fn) => { w.filter = filter; w.live = fn; return channel; }, subscribe: () => channel };
    w.load = makeLoader({ patched: o.patched, globals: { Date: Now, setTimeout: (f, ms) => clock.set(f, ms > 2 ** 31 - 1 ? 1 : ms), clearTimeout: clock.clear }, stubs: {
        'context/AppContext': { useApp: () => ({ platformSettings: { bookingHolds: w.taki } }) },
        'services/supabaseClient': { supabase: { channel: () => channel, removeChannel() {}, rpc: async () => { w.asks++; await w.pause; return w.down ? { data: null, error: { message: 'x' } } : { data: { ...w.policies }, error: null }; } } },
        'services/realtimeService': { realtimeService: {} }, 'utils/logger': { logger: { info() {}, warn() {}, error() {}, debug() {} } }, 'utils/useCountdownTick': { useCountdownTick: () => 0 },
    } });
    w.show = (file, name, props) => { const ui = mountScreen(w.load(file)[name], props), t = ui.lines().join(' ').replace(/\s+/g, ' '); ui.close(); return t; };
    w.hold = async () => { const { useStoreHold } = w.load(HOOK); w.ui = mountScreen(() => { const [, again] = React.useState(0); w.again = async () => { again((n) => n + 1); await w.ui.settle(); }; w.said = useStoreHold('S1'); return null; }); await w.ui.settle(); return w.said; };
    return w;
};
const POL = (over) => ({ hold_pickup_hours: 4, hold_delivery_hours: 6, hold_pickup_usual: 4, hold_min_hours: 1, hold_max_hours: 72, hold_pickup_max: 744, hold_pickup_until: null, hold_pickup_until_saved: null, ...over });
const UNTIL = at('2027-01-02T16:30');
const H = (over) => ({ pickup: 2, delivery: 6, pickupUntil: null, loaded: true, known: true, ...over });

const CASES = {
    hours: ['ورقةُ الحجز: ساعتان، و«خلال ساعتين»', async (o) => {
        const w = world(o), ar = w.show(NOTICE, 'HoldNotice', { hold: H(), delivery: false, isRTL: true }), en = w.show(NOTICE, 'HoldNotice', { hold: H(), delivery: false, isRTL: false });
        return say(['الرفع', ar.includes('مدة الحجز ساعتان.')], ['الجرّ', ar.includes('خلال ساعتين من تأكيد الحجز')], ['الإنجليزيّة', en.includes('valid for two hours.') && en.includes('within two hours of') && !/[\u0600-\u06FF]/.test(en)]) && `${ar} / ${en}`;
    }],
    days: ['وثلاثةُ أيّامٍ ونصفٌ تُقال أيّاماً', async (o) => {
        const w = world(o), ar = w.show(NOTICE, 'HoldNotice', { hold: H({ pickup: 84 }), delivery: false, isRTL: true }), en = w.show(NOTICE, 'HoldNotice', { hold: H({ pickup: 48 }), delivery: false, isRTL: false });
        return say(['عربيّ', ar.includes('مدة الحجز 3 أيام و12 ساعة.')], ['إنجليزيّ', en.includes('valid for two days.')]) && `${ar} / ${en}`;
    }],
    until: ['والموعدُ يُقال موعداً بساعة السعودية، ولا مدّةَ معه', async (o) => {
        const w = world(o), ar = w.show(NOTICE, 'HoldNotice', { hold: H({ pickup: 77.25, pickupUntil: UNTIL }), delivery: false, isRTL: true }), en = w.show(NOTICE, 'HoldNotice', { hold: H({ pickupUntil: UNTIL }), delivery: false, isRTL: false });
        return say(['عربيّ', ar.includes('يبقى طلبك محجوزاً حتى السبت 2 يناير 2027، الساعة 4:30 م.')], ['بلا مدّة', !/ساعات|ساعتان|77/.test(ar)], ['إنجليزيّ', en.includes('held until Saturday, January 2, 2027 at 4:30 PM.') && !/[\u0600-\u06FF]/.test(en)]) && `${ar} / ${en}`;
    }],
    courier: ['وطلبُ التوصيل بمهلته ولو كان للاستلام موعد', async (o) => {
        const w = world(o), ar = w.show(NOTICE, 'HoldNotice', { hold: H({ pickupUntil: UNTIL }), delivery: true, isRTL: true }), en = w.show(NOTICE, 'HoldNotice', { hold: H({ delivery: 48, pickupUntil: UNTIL }), delivery: true, isRTL: false });
        return say(['عربيّ', ar.includes('طلب توصيل — مهلته 6 ساعات.') && !ar.includes('يناير')], ['إنجليزيّ', en.includes('held for two days.')]) && `${ar} / ${en}`;
    }],
    clock: ['والعدّاد: ساعةٌ ونصفٌ بالثواني، ومن يومٍ معه موعدُه، ومن يومين بالأيّام', async (o) => {
        const w = world(o), t = (h, isRTL = true) => w.show(LEFT, 'HoldCountdown', { expiry: NOW + h * HOUR, isRTL });
        const a = t(1.5), b = t(47), c = t(76), d = t(-1), e = t(24 * 31, false);
        return say(['1:30', a.includes('01:30:00') && !a.includes('حتى')], ['47', b.includes('47:00:00') && b.includes('محجوز لك حتى الجمعة 1 يناير 2027، الساعة 1:20 م')], ['3 أيام', c.includes('3 أيام و4 ساعات')], ['انتهى', d.includes('00:00:00')], ['إنجليزيّ', e.includes('31 days') && e.includes('Held for you until')]) && [a, b, c, d, e].join(' / ');
    }],
    read: ['القارئ: المعمولُ به من الخادم، والموعدُ معه، ولا سؤالَ ثانياً لنفس المتجر', async (o) => {
        const w = world(o, { policies: POL({ hold_pickup_hours: 77, hold_pickup_until: UNTIL }) }); const a = await w.hold(); const n = w.asks; w.ui.close(); const b = await w.hold();
        return say(['الموعد', a.pickupUntil === UNTIL && a.delivery === 6 && a.loaded], ['المرشّح', w.filter.filter === 'store_id=eq.S1'], ['نداءٌ واحد', n === 1 && w.asks === 1 && b.pickupUntil === UNTIL]) && JSON.stringify([a, w.asks]);
    }],
    fall: ['والموعدُ يسقط في لحظته إلى المدّة المعتادة، بلا نداءٍ ولا بثّ', async (o) => {
        const w = world(o, { policies: POL({ hold_pickup_hours: 3, hold_pickup_until: NOW + 3 * HOUR }) }); await w.hold(); await w.clock.run(1.9 * HOUR); const before = w.said.pickupUntil, n = w.asks; await w.clock.run(0.2 * HOUR); await w.ui.settle();
        return say(['قبل', before === NOW + 3 * HOUR], ['بعد', w.said.pickupUntil === null && w.said.pickup === 4], ['بلا نداء', w.asks === n]) && JSON.stringify([before, w.said, w.asks]);
    }],
    far: ['وموعدٌ بعد شهر: مؤقّتٌ فوق حدّ المتصفّح يرنّ فوراً ولا يُسقطه', async (o) => {
        const w = world(o, { policies: POL({ hold_pickup_until: NOW + 31 * 24 * HOUR }) }); await w.hold(); await w.clock.run(HOUR); await w.ui.settle();
        return say(['الموعدُ قائم', w.said.pickupUntil === NOW + 31 * 24 * HOUR], ['نداءٌ واحد', w.asks === 1]);
    }],
    changed: ['وتغييرُ التاجر يصل في لحظته: يُسأل الخادمُ لا الذاكرة', async (o) => {
        const w = world(o, { policies: POL({}) }); const a = (await w.hold()).pickup; w.policies = POL({ hold_pickup_hours: 72, hold_pickup_usual: 72 }); w.live(); await w.ui.settle();
        return say(['قبل', a === 4], ['بعد', w.said.pickup === 72 && w.asks === 2]) && `${a} ${w.said.pickup} ${w.asks}`;
    }],
    down: ['وتعذّرُ القراءة يبقي مهلةَ المنصّة، ولا يُحفظ', async (o) => {
        const w = world(o, { policies: POL({}), down: true }); const a = await w.hold(); w.ui.close(); w.down = false; await w.clock.run(61000); const b = await w.hold();
        return say(['المنصّة', a.pickup === 2 && a.loaded && a.pickupUntil === null], ['ثمّ الحقيقة', b.pickup === 4 && b.loaded]) && JSON.stringify([a, b]);
    }],
    given: ['ومتى تعذّرت القراءةُ قيل إن الانتظار انتهى: «يغلق قريباً» لا يسقط لمن مهلتُه ساعتان', async (o) => {
        let go; const w = world(o, { policies: POL({}), down: true }); w.pause = new Promise((r) => { go = r; }); const a = await w.hold(); go(); await w.ui.settle(); const b = w.said;
        return say(['قبل الجواب', !a.loaded], ['وبعد التعذّر', b.loaded && b.pickup === 2 && b.pickupUntil === null]) && JSON.stringify([a, b]);
    }],
    unsaid: ['ومتجرٌ لم تُقرأ مهلتُه لا يُوعد مشتريه بموعد المنصّة: يُقال إن المتجر يحددها، وتُعاد القراءةُ حتى تصل', async (o) => {
        const w = world(o, { policies: POL({ hold_pickup_hours: 2, hold_pickup_usual: 2 }), down: true }); w.taki = { ...w.taki, pickupUntil: UNTIL };
        const a = await w.hold(), notice = (hold, delivery, isRTL) => w.show(NOTICE, 'HoldNotice', { hold, delivery, isRTL }), ar = notice(a, false, true), en = notice(a, false, false), car = notice(a, true, true), carEn = notice(a, true, false);
        await w.clock.run(3900); const quiet = w.asks; await w.clock.run(200); const second = w.asks; await w.clock.run(8100); const third = w.asks; w.down = false; await w.clock.run(16100); await w.ui.settle(); const b = w.said, n = w.asks; await w.clock.run(300000);
        return say(['لا موعدَ يُقال', !/2027|ساعتان|حتى/.test(ar) && ar.includes('المتجر يحدد مدة حجز طلبك') && ar.includes('فور تأكيده')], ['إنجليزيّ', !/2027|2 hours/.test(en) && en.includes('The store sets how long your order is held.')], ['والتوصيل', car.includes('مهلته يحددها المتجر') && !/ساعات/.test(car) && carEn.includes('the store sets how long it is held')], ['تُعاد وتتباعد', [quiet, second, third].join() === '1,2,3'], ['ثمّ الحقيقة', b.known && b.pickup === 2 && b.pickupUntil === null && n === 4], ['ولا سؤالَ بعدها', w.asks === n]) && JSON.stringify([ar, en, car, carEn, quiet, second, third, a, b, n, w.asks]);
    }],
    adminmoved: ['والمديرُ غيّر مهلَ المنصّة وصفحةُ العرض مفتوحة: يُعاد السؤال، والواصلُ مع فتحها لا يُعيده', async (o) => {
        const w = world(o, { policies: POL({ hold_pickup_until: UNTIL }) }); await w.hold(); w.taki = { ...w.taki, pickupUntil: UNTIL }; await w.again(); await w.clock.run(9000); const early = w.asks;
        await w.clock.run(60000); w.policies = POL({ hold_pickup_hours: 2, hold_pickup_usual: 2 }); w.taki = { ...w.taki, pickupUntil: null }; await w.again(); const was = w.said.pickupUntil; await w.clock.run(8100); await w.ui.settle();
        return say(['مع الفتح', early === 1], ['قبل', was === UNTIL], ['بعد', w.said.pickupUntil === null && w.said.pickup === 2 && w.asks === 2]) && JSON.stringify([early, was, w.said, w.asks]);
    }],
    before: ['وخادمٌ قبل الهجرة: المهلةُ بلا موعد', async (o) => {
        const w = world(o, { policies: { hold_pickup_hours: 5, hold_delivery_hours: 6, hold_min_hours: 1, hold_max_hours: 72 } }); const a = await w.hold();
        return a.pickup === 5 && a.pickupUntil === null ? '' : JSON.stringify(a);
    }],
    road: ['وفرعٌ بعيدٌ يمنع حين تقصر المهلة وحدها', async (o) => {
        const { bookingPreflight } = world(o).load(FLIGHT), ask = (holdHours) => bookingPreflight({ isRTL: true, hasVariants: false, variantPiecesTotal: 0, selectedKm: 900, holdHours, holdText: 'ساعتان' }).length;
        return say(['ساعتان', ask(2) === 1], ['يومٌ إلا ربعاً', ask(23.75) === 1], ['يوم', ask(24) === 0], ['شهر', ask(744) === 0]) && [2, 23.75, 24, 744].map(ask).join();
    }],
    promise: ['والحجزُ يحمل موعدَ الخادم فورَ نجاحه، لا ساعتين من عندنا — ولو كان البثُّ مقطوعاً', async (o) => {
        const until = Date.now() + 30 * 24 * HOUR, deal = { id: 'd1', storeId: 'S1', quantity: 'unlimited', itemName: 'قهوة', options: [] }, sent = [];
        const w = await openApp({ session: person('B', 'buyer'), patched: o.patched, wrote: { bookings: (r) => { sent.push(r.expiry_time); return { ...r, expiry_time: String(until) }; } } });
        const b = w.app.bookDeal(deal, 1, 'B'), first = b.expiryTime, done = await w.clock.ask(b.settled), mine = w.app.bookings.find((x) => x.barcode === b.barcode);
        const bad = await openApp({ session: person('B', 'buyer'), patched: o.patched, lost: ['bookings/upsert'] }), c = bad.app.bookDeal(deal, 1, 'B'), no = await bad.clock.ask(c.settled);
        return say(['نجح', done.ok === true && sent.length === 1], ['قبل الجواب ساعتان', first < until - 24 * HOUR], [`الموعد ⇐ ${mine?.expiryTime}`, mine?.expiryTime === until], ['ومن لم يصل طلبُه يُسحب', no.ok === false && !bad.app.bookings.some((x) => x.barcode === c.barcode)]);
    }],
    wait: ['وانتظارُ زرّ «استلمت طلبي» يُقال بالأيّام والساعات لا بآلاف الدقائق، وفي البوت حرفاً بحرف', async (o) => {
        const { waitLabelGen, selfCloseState } = world(o).load('src/utils/bookingHold.ts'), off = [], w = (m, ar = true) => waitLabelGen(m, ar);
        for (let m = 1; m <= 44640; m += m < 3000 ? 1 : 37) for (const ar of [true, false]) { const a = w(m, ar), b = BOT.waitLabel(m * 60, ar ? 'ar' : 'en'); if (a !== b) off.push(`${m}: ${a} ≠ ${b}`); }
        const far = selfCloseState({ status: 'pending', bookedAt: NOW, expiryTime: NOW + 744 * HOUR }, 10, NOW).label(true);
        return say(['دقائق', w(50) === '50 دقيقة'], ['ساعة', w(60) === 'ساعة واحدة'], ['وساعات', w(230) === '3 ساعات و50 دقيقة' && w(230, false) === '3 hours and 50 minutes'], ['أسبوع', w(10070) === '7 أيام'], ['وشهرٌ في الصياغة', w(44640) === '31 يوماً'], ['وأطولُ انتظارٍ بلا تأكيد', far === '3 أيام'], [`التوأم ${off[0]}`, !off.length]) && `${w(50)} / ${w(60)} / ${w(230)} / ${w(10070)} / ${far}`;
    }],
    closing: ['و«استلم قبل الإغلاق» لمن تنتهي مهلتُه قبل أن يفتح المحلُّ ثانيةً وحده — في صفحة العرض وعند التأكيد', async (o) => {
        // يُغلق بعد 40 دقيقة، ويفتح بعد 19 ساعةً من الآن
        const hm = (min) => new Date(OPENED + (180 + min) * 60000).toISOString().slice(11, 16), again = 1140, idle = { __esModule: true, default() {} }, none = (n) => ({ ...idle, [n]() {} });
        const hours = { enabled: true, days: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [[hm(-300), hm(40)]]])) }, shop = { id: 'S1', user_type: 'seller', shop: 'متجر', name: 'متجر', working_hours: hours };
        const page = async (pol, delivery = false) => {
            const SENT = "const isDelivery = fulfillment === 'delivery' && dlvCanChoose;", own = (o.patched && o.patched[DEAL]) || read(DEAL);
            if (own.split(SENT).length !== 2) throw new Error('موضعُ «توصيل» في صفحة العرض تبدّل');
            const w = await openApp({ session: person('B', 'buyer'), page: DEAL, param: 'D1', whole: true, patched: delivery ? { ...o.patched, [DEAL]: own.replace(SENT, 'const isDelivery = true;') } : o.patched,
                stubs: { 'hooks/useFocusTrap': none('useFocusTrap'), 'hooks/useEscClose': none('useEscClose'), 'hooks/useBackClose': none('useBackClose') },
                tables: { deals: [row({ id: 'D1', store_id: 'S1' })], users: [shop], sellers_public: [shop] }, rpc: { store_policies: () => POL(pol || {}) }, held: pol ? [] : ['rpc/store_policies'] });
            await w.wait(3000); const tap = async (label) => { const b = w.ui.buttons(label)[0]; if (!b) throw new Error(`لا زرَّ «${label}» — ${w.text().slice(0, 200)}`); b.props.onClick({ preventDefault() {}, stopPropagation() {} }); await w.wait(800); };
            const told = w.text().includes('تأكد أنك تستلم قبل الإغلاق'); if (delivery) { w.ui.close(); return told ? 'قيل' : 'سُكت'; } await tap('احجز الآن'); await tap('تأكيد الحجز النهائي');
            const asked = w.text().includes('هل تريد المتابعة بالحجز؟'); w.ui.close(); return `${told ? 'قيل' : 'سُكت'}/${asked ? 'سُئل' : 'مضى'}`;
        };
        const until = (min) => ({ hold_pickup_until: OPENED + min * 60000, hold_pickup_until_saved: OPENED + min * 60000, hold_pickup_hours: Math.floor(min / 60) }), seen = {
            'ساعتان': await page({ hold_pickup_hours: 2 }), 'عشرةُ أيّام': await page({ hold_pickup_hours: 240 }), 'موعدٌ بعد فتحه بنصف ساعة': await page(until(again + 30)),
            'وبعده بساعتين': await page(until(again + 120)), 'وتوصيل': await page({ hold_pickup_hours: 2 }, true), 'والجوابُ في الطريق': await page(null) };
        const want = { 'ساعتان': 'قيل/سُئل', 'عشرةُ أيّام': 'سُكت/مضى', 'موعدٌ بعد فتحه بنصف ساعة': 'قيل/سُئل', 'وبعده بساعتين': 'سُكت/مضى', 'وتوصيل': 'سُكت', 'والجوابُ في الطريق': 'سُكت/سُئل' };
        return Object.keys(want).filter((k) => seen[k] !== want[k]).map((k) => `${k}: ${seen[k]}`).join(' · ');
    }],
    closingBot: ['والبوتُ ينبّه من ينبّهه الموقع: كلُّ مهلةٍ إلى أربعة أيّام، وساعاتٌ متّصلةٌ ومنقطعةٌ ويومُ عطلة', async (o) => {
        const { closesOnPickup, getShopStatus } = world(o).load(HOURS), off = [], day = (...shifts) => shifts, all = (f) => ({ enabled: true, days: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), f(d)])) });
        const shops = [all(() => day(['08:00', '15:00'])), all(() => day(['08:00', '15:00'], ['16:30', '23:00'])), all((d) => (d === 4 || d === 5 ? [] : day(['08:00', '15:00']))), all(() => day(['00:00', '24:00'])), null];
        let warned = 0;
        for (const wh of shops) for (const now of [at('2026-12-30T14:20'), at('2026-12-30T10:00')]) for (let h = 1; h <= 96; h += 0.25) {
            const st = getShopStatus(wh, new Date(now)), os = { configured: st.configured, open: st.open, closes_in_min: st.closesInMin ?? null }, a = closesOnPickup(wh, now + h * HOUR, new Date(now));
            warned += a ? 1 : 0; if (a !== HOURS_BOT.closesOnPickup(wh, os, { pickup: h, until: null }, now) || a !== HOURS_BOT.closesOnPickup(wh, os, { pickup: 1, until: now + h * HOUR }, now)) off.push(`${h}`);
        }
        return say([`التوأم ${off.slice(0, 3)}`, !off.length], [`نُبّه ${warned}`, warned > 100 && warned < 1000]);
    }],
    twin: ['والبوتُ يقول ما يقوله الموقع: كلُّ ربع ساعةٍ حتى شهرين، ومواعيدُ على مدار السنة', async (o) => {
        const { windowLabel, momentLabel } = world(o).load(WIN), off = [];
        for (let h = 0.25; h <= 1488; h += 0.25) for (const ar of [true, false]) for (const gen of [true, false]) { const a = windowLabel(h, ar, gen), b = (gen ? BOT.labelGen : BOT.label)(h, ar ? 'ar' : 'en'); if (a !== b) off.push(`${a} ≠ ${b}`); }
        for (let k = 0; k < 400; k++) for (const ar of [true, false]) { const ms = NOW + k * 23.5 * HOUR, a = momentLabel(ms, ar, NOW), b = BOT.momentLabel(ms, ar ? 'ar' : 'en', NOW); if (a !== b) off.push(`${a} ≠ ${b}`); }
        return off.slice(0, 2).join(' | ');
    }],
    left: ['v17.58 — وما بقي في البوتين: من يومين فأكثر بالأيّام، ودونهما بالساعة والدقيقة، وما مضى لا يُقال', async (o) => {
        const { leftLabel } = world(o).load(HOLDS), s = (ms, lang) => leftLabel(NOW + ms, lang, NOW), long = 30 * 24 * HOUR + 4 * HOUR + 12 * 60000 + 33000;
        return say(['شهر', s(long, 'ar') === '30 يوماً و04:12:33' && s(long, 'en') === '30 days and 04:12:33'], ['يومان', s(48 * HOUR, 'ar') === 'يومان و00:00:00' && s(48 * HOUR, 'en') === 'two days and 00:00:00'], ['دونهما', s(48 * HOUR - 1000, 'ar') === '47:59:59' && s(90 * 60000, 'en') === '01:30:00'], ['وما مضى', s(0, 'ar') === null && s(-1, 'ar') === null && leftLabel(undefined, 'ar', NOW) === null]) && `${s(long, 'ar')} ${s(48 * HOUR, 'ar')} ${s(48 * HOUR, 'en')} ${s(48 * HOUR - 1000, 'ar')} ${s(0, 'ar')}`;
    }],
    botdate: ['وموعدُ المنصّة عند البوت: يُقال لمن لم يختر، وما اقترب أو مضى يسقط، ومن اختار على ما اختار', async (o) => {
        const far = NOW + 60 * 24 * HOUR, ask = async (value, store) => { const b = world({ patched: { [HOLDS]: read(HOLDS), ...o.patched } }).load(HOLDS); b.init({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { value } }) }) }) }), rpc: async () => ({ data: store, error: store ? null : { message: 'x' } }) }); return store === undefined ? b.get() : b.forStore('S1'); };
        const base = { pickup_hours: 2, delivery_hours: 6, in_progress_hours: 72, min_hold_hours: 1 };
        const taki = await ask({ ...base, pickup_until: far }), near = await ask({ ...base, pickup_until: NOW + 59 * 60000 }), none = await ask(base), year = await ask({ ...base, pickup_hours: 8760 });
        const follows = await ask({ ...base, pickup_until: far }, { hold_pickup_hours: 1440, hold_pickup_until: far }), own = await ask({ ...base, pickup_until: far }, { hold_pickup_hours: 4, hold_pickup_until: null }), lost = await ask({ ...base, pickup_until: far }, null);
        return say(['المنصّة', taki.until === far && taki.pickup === 2], ['ما اقترب', near.until === null], ['بلا موعد', none.until === null], ['سنة', year.pickup === 8760], ['متجرٌ لم يختر', follows.until === far && follows.pickup === 1440], ['متجرٌ اختار', own.until === null && own.pickup === 4], ['وتعذّرُ القراءة يبقي ما تقوله المنصّة', lost.until === far && lost.pickup === 2]) && JSON.stringify([taki, near, none, year, follows, own, lost]);
    }],
    floor: ['وافتراضُ المنصّة دون «أقلّ ما يختاره التاجر»: يُقال ما يُطبَّق في الموقع والبوت، كما في القاعدة', async (o) => {
        const value = { pickup_hours: 2, delivery_hours: 6, min_hold_hours: 5, max_pickup_until: NOW + 90 * 24 * HOUR }, bot = world({ patched: { [HOLDS]: read(HOLDS), ...o.patched } }).load(HOLDS);
        bot.init({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { value } }) }) }) }) }); const b = await bot.get();
        const { applyPlatformSetting, defaultPlatformSettings } = world(o).load('src/context/platformSettings.ts'), site = (v) => applyPlatformSetting('booking_holds', v)(defaultPlatformSettings()).bookingHolds, s = site(value), n = site({ pickup_hours: 2, delivery_hours: 6 });
        return say(['الموقع', s.pickupHours === 5 && s.deliveryHours === 6], ['البوت', b.pickup === 5 && b.delivery === 6], ['السقف', s.capUntil === value.max_pickup_until && n.capUntil === null], ['وبلا أرضيّة كما كُتب', n.pickupHours === 2 && n.minHours === 1]) && JSON.stringify([s, b, n]);
    }],
};
const BREAKS = [
    ['والباقي بالساعات كلِّها (كما كان)', HOLDS, 'const days = all >= 2 * 86400 ? Math.floor(all / 86400) : 0', 'const days = 0', ['left'], ['hours']],
    ['وموعدُ المنصّة لا يصل البوت', HOLDS, 'until: Number(v.pickup_until) >= now + min * 3600000 ? Number(v.pickup_until) : null,', 'until: null,', ['botdate'], ['hours']],
    ['وموعدٌ اقترب يُقال', HOLDS, 'until: Number(v.pickup_until) >= now + min * 3600000 ?', 'until: v.pickup_until ?', ['botdate'], ['hours']],
    ['والموقعُ يقول ما كُتب لا ما يُطبَّق', 'src/context/platformSettings.ts', 'pickupHours: Math.max(num((value || {}).min_hold_hours, 1, 0, LONGEST_HOLD, true), num((value || {}).pickup_hours, 2, 0, LONGEST_HOLD, true)),', 'pickupHours: num((value || {}).pickup_hours, 2, 0, LONGEST_HOLD, true),', ['floor'], ['botdate']],
    ['والبوتُ كذلك', HOLDS, 'pickup:   Math.max(min, sane(v.pickup_hours, FALLBACK.pickup)),', 'pickup:   sane(v.pickup_hours, FALLBACK.pickup),', ['floor'], ['botdate']],
    ['والمشتري يُوعد بمهلة المنصّة', NOTICE, ')) : !hold.known ? (isRTL ? (', ')) : false ? (isRTL ? (', ['unsaid'], ['until', 'hours']],
    ['ولا تُعاد القراءة', HOOK, 'retry = setTimeout(() => load(), wait);', '', ['unsaid'], ['until']],
    ['وتُعاد بلا تباعد', HOOK, 'wait = Math.min(RETRY_MAX, wait * 2);', '', ['unsaid'], ['until']],
    ['وتغييرُ المدير لا يصل صفحةً مفتوحة', HOOK, 'const t = setTimeout(() => again.current(), Math.random() * SPREAD_MS);', 'const t = setTimeout(() => {}, 0);', ['adminmoved'], ['changed']],
    ['والإعداداتُ الواصلةُ مع الفتح تُعيد السؤال', HOOK, 'if (!had || Date.now() - had.at < RETRY_MS) return undefined;', '', ['adminmoved'], ['changed']],
    ['ومن لم نعرف مهلتَه يفقد موعدَ المنصّة', HOLDS, 'if (error || !d) return base;', 'if (!d) return { ...base, until: null };', ['botdate'], ['hours']],
    ['ومهلةُ سنةٍ تُردّ إلى الافتراض (كما كان)', HOLDS, 'n <= 876000 ? n : d', 'n <= 168 ? n : d', ['botdate'], ['hours']],
    ['ويُستعجل من بقي له أيّام (كما كان)', HOURS, ' && !opensAgainWithin(wh, at, (until - now.getTime()) / 60000)', '', ['closing', 'closingBot'], ['hours']],
    ['ومن لا يبقى له إلا نصفُ ساعةٍ بعد الفتح يُترك', 'shared/storeHours.js', 'gap + next.opensInMin + 60 < leftMin', 'gap + next.opensInMin < leftMin', ['closing', 'closingBot'], ['hours']],
    ['ومن سبق الجوابَ يمضي بلا سؤال', DEAL, 'const closingSoon = !isDelivery && ', 'const closingSoon = !isDelivery && holdHours.loaded && ', ['closing'], ['hours']],
    ['والتنبيهُ يومض قبل الجواب', DEAL, '{closingSoon && holdHours.loaded && !booked && (', '{closingSoon && !booked && (', ['closing'], ['hours']],
    ['ولا يُنبَّه أحد', DEAL, 'const closingSoon = !isDelivery && ', 'const closingSoon = false && ', ['closing'], ['hours']],
    ['ومن يصله طلبُه يُستعجل', DEAL, 'const closingSoon = !isDelivery && ', 'const closingSoon = ', ['closing'], ['hours']],
    ['والانتظارُ بالدقائق وحدها', 'src/utils/bookingHold.ts', 'if (mins < 60) return minutesLabelGen(mins, isRTL);', 'if (mins < 1e9) return minutesLabelGen(mins, isRTL);', ['wait'], ['hours']],
    ['ورقةُ الحجز تتجاهل الموعد', NOTICE, 'const until = hold.pickupUntil;', 'const until = null as number | null;', ['until'], ['hours', 'courier']],
    ['والموعدُ يُقال لطلب التوصيل', NOTICE, '{delivery ? (isRTL', '{delivery && !until ? (isRTL', ['courier'], ['until']],
    ['«خلال ساعتان»', NOTICE, '<B>{windowLabel(hold.pickup, true, true)}</B>', '<B>{windowLabel(hold.pickup, true)}</B>', ['hours'], ['days']],
    ['العدّادُ بالساعات أبداً', LEFT, 'if (hours >= 48) return windowLabel(hours, isRTL, gen);', '', ['clock'], ['hours']],
    ['وبلا موعدٍ تحته', LEFT, 'const long = left >= 24 * HOUR_MS;', 'const long = false;', ['clock'], ['hours']],
    ['الموعدُ يبقى بعد لحظته', HOOK, 'at != null && at - floor > now ? at : null', 'at != null ? at : null', ['fall'], ['read']],
    ['ولا مؤقّتَ يوقظ الصفحة', HOOK, 'const t = setTimeout(() => setPassed((n) => n + 1),', 'const t = setTimeout(() => {},', ['fall'], ['read']],
    ['ويرجع إلى الساعات المتبقّية لا المعتادة', HOOK, 'hit.until && date === null ? hit.usual : hit.pickup', 'hit.pickup', ['fall'], ['read']],
    ['والبثُّ يقرأ الذاكرة', HOOK, '() => { if (alive) load(true); }', '() => { if (alive) load(); }', ['changed'], ['read']],
    ['والتعذّرُ انتظارٌ لا ينتهي', HOOK, ' || (!!id && asked === id)', '', ['given', 'down'], ['read']],
    ['والفشلُ يُحفظ', HOOK, 'if (r.ok && r.holdPickupHours != null && r.holdDeliveryHours != null) {', 'if (true) {', ['down'], ['read']],
    ['والمسافةُ تمنع مهما طالت المهلة', FLIGHT, 'i.holdHours < FAR_IS_FINE_HOURS && ', '', ['road'], []],
    ['والموقعُ يفترق عن البوت', WIN, 'if (days < 2) return say(hours, false);', 'if (days < 3) return say(hours, false);', ['twin'], ['hours']],
    ['وساعةُ الموعد بساعة الجهاز', WIN, "{ timeZone: 'Asia/Riyadh', ...o }", '{ ...o }', ['until', 'clock', 'twin'], ['hours']],
    ['والموعدُ من عندنا حتى يصل البثّ (كما كان)', CTX, "            if (until) setBookings(prev => prev.map(b => (b.barcode === barcode ? { ...b, expiryTime: until } : b)));\n", '', ['promise'], ['hours']],
    ['والحفظُ لا يسأل عمّا كُتب', BOOK, "return Number(data?.expiry_time) || null;", 'return null;', ['promise'], ['hours']],
];
if (require.main === module) suite('المهلةُ كما يراها المشتري', CASES, BREAKS);
