#!/usr/bin/env node
/**
 * عرضُ الموسم لا يبقى حجزُه بعد آخر يومٍ في الموسم: التاجرُ والمشتري والبوتان (v17.61)
 *
 * أمرُ ناصر (٣٠ ديسمبر ٢٠٢٦): «أريد بطاقات المواسم متسقة مع مدة مهلة الحجز، بحيث ما يكون هناك حجز من قبل مشتري إلى ما بعد
 * الموسم… عرض في موسم رمضان وحط مدة الحجز بالتاريخ إلى ما بعد الموسم هنا لا يقبل… ينبه المشتري عندما سيحجز أن مدة الحجز إلى
 * تاريخ ١٥ وهو آخر يوم… أما خارج المواسم فأبقها مثل ما هي الآن».
 *
 * الشاشاتُ والمستودعُ والبوتُ ملفّاتُ التطبيق نفسُها، والقاعدةُ وهميّةٌ بقواعد `v17_61_season_hold.sql`. والهجرةُ نفسُها جُرّبت
 * على قاعدةٍ حقيقيّةٍ قبل النشر، وهنا يُحرس نصُّها.
 * 🪤 الجهازُ في نيويورك والموسمُ بساعة السعودية: آخرُ يومٍ يُحسب بساعة الجهاز يسقط هنا.
 */
process.env.TZ = 'America/New_York';
process.exitCode = 1;
const React = require('react');
const { makeLoader, read } = require('./lib/realModules');
const { mountScreen } = require('./lib/liveScreen');
const { makeClock } = require('./lib/fakeClock');
const { suite } = require('./lib/dealFormKit');
const { open: openForm } = require('./lib/dealFormWorld');
const { openApp, person, row, NOW: OPENED } = require('./lib/appWorld');
const { makeServer, page: card, PICK, HOUR, at } = require('./lib/holdCardWorld');

const HOOK = 'src/hooks/useStoreHold.ts', NOTICE = 'src/components/HoldNotice.tsx', DEAL = 'src/pages/DealDetails.tsx', REPO = 'src/repositories/refundRepository.ts';
const HOLDS = 'server/lib/holds.js', TG = 'server/bot.js', WA = 'server/flows/whatsapp.js', SQL = 'supabase/migrations/v17_61_season_hold.sql';
const DASH = 'src/pages/SellerDashboard.tsx', SETUP = 'src/components/seller/SellerSetupCards.tsx', POLICIES = 'src/components/seller/StorePoliciesCard.tsx', WIN = 'src/utils/pickupWindow.ts';
const DAY = 24 * HOUR;
/** الجمعة 5 رمضان 1448، الساعة 2:20 م. وآخرُ الموسم الاثنين 15 رمضان. */
const NOW = at('2027-02-12T14:20'), ENDS = at('2027-02-22T23:59') + 59999, LAST = '2027-02-22';
const CAMP = { seasonId: 'ramadan', sellerFrom: '2027-01-20', sellerTo: '2027-02-20', publicFrom: '2027-01-24', publicTo: LAST };
const SEASON = { id: 'ramadan', ends: ENDS };
const MOMENT = 'الاثنين 22 فبراير، الساعة 11:59 م', RAMADAN = '🏮 عروض رمضان', OTHERS = 'بقية عروضي', LATE = `عروض رمضان لا يبقى حجزها بعد آخر يوم في الموسم. أبعد موعد تختاره ${MOMENT}.`;
const say = (...list) => list.filter(([, ok]) => !ok).map(([name]) => name).join(' · ');
const tell = (names, seen) => names && `${names} — ${seen}`;
const sent = (s) => JSON.stringify(s.calls.map((c) => c.slice(1)));
const latin = (t) => !/[\u0600-\u06FF]/.test(t);
/** الموعدُ في سطرٍ وحدَه، فلا مسافةَ بعده في النصّ المقروء: تُوضع كي يُقرأ ما يليه مباشرةً. */
const spaced = (t) => t.replace(/\)\.(?=\S)/g, '). ');

const inSeason = (o, server = {}, more = {}) => card(o, makeServer({ now: NOW, season: SEASON, ...server }), { camp: CAMP, props: { inSeason: true }, ...more });

/** ما يقوله الموقعُ لمشترٍ فتح عرضاً موسومُه `tag`. */
const buyer = (o, policies) => {
    const clock = makeClock(), start = clock.now(), w = { policies, asks: 0, said: null, camp: CAMP, clock, now: () => NOW + clock.now() - start };
    class Now extends Date { constructor(...a) { if (a.length) super(...a); else super(w.now()); } static now() { return w.now(); } }
    const channel = { on: () => channel, subscribe: () => channel };
    const load = makeLoader({ patched: o.patched, globals: { Date: Now, setTimeout: (f, ms) => clock.set(f, ms > 2 ** 31 - 1 ? 1 : ms), clearTimeout: clock.clear }, stubs: {
        'context/AppContext': { useApp: () => ({ platformSettings: { seasonCampaign: w.camp, bookingHolds: { pickupHours: 2, deliveryHours: 6, pickupUntil: null, capUntil: null, minHours: 1 } } }) },
        'services/supabaseClient': { supabase: { channel: () => channel, removeChannel() {}, rpc: async () => { w.asks++; return { data: { ...w.policies }, error: null }; } } },
        'services/realtimeService': { realtimeService: {} }, 'utils/logger': { logger: { info() {}, warn() {}, error() {}, debug() {} } },
    } });
    w.open = async (tag) => {
        const { useStoreHold } = load(HOOK);
        w.ui = mountScreen(() => { const [, again] = React.useState(0); w.again = async () => { again((n) => n + 1); await w.ui.settle(); }; w.said = useStoreHold('S1', tag); return null; }); await w.ui.settle(); return w.said;
    };
    w.sheet = (tag, isRTL = true, delivery = false) => { const ui = mountScreen(load(NOTICE).HoldNotice, { hold: w.said, delivery, isRTL, seasonId: tag }), t = spaced(ui.lines().join(' ').replace(/\s+/g, ' ')); ui.close(); return t; };
    return w;
};
const POL = (over) => ({ hold_pickup_hours: 720, hold_delivery_hours: 6, hold_pickup_usual: 720, hold_min_hours: 1, hold_max_hours: 72, hold_pickup_max: 744, hold_pickup_until: null, hold_pickup_until_saved: null, ...over });
const TAGGED = (over) => POL({ hold_season_id: 'ramadan', hold_season_ends: ENDS, hold_season_hours: 720, hold_season_until: null, hold_season_custom: null, hold_season_until_saved: null, ...over });

/** البوتُ يسأل عن مهلة عرضٍ وسمُه `tag`. `undefined`: تعذّرت قراءةُ الوسم. */
const bot = async (o, tag, store, ms = NOW) => {
    class Now extends Date { constructor(...a) { if (a.length) super(...a); else super(ms); } static now() { return ms; } }
    const lib = makeLoader({ globals: { Date: Now }, patched: { [HOLDS]: read(HOLDS), ...o.patched } })(HOLDS), asked = [];
    lib.init({
        from: (t) => ({ select: () => ({ eq: (_, id) => ({ maybeSingle: async () => { asked.push(`${t}:${id}`); return t === 'platform_settings' ? { data: { value: { pickup_hours: 2, delivery_hours: 6, min_hold_hours: 1 } } } : tag === undefined ? { data: null, error: { message: 'x' } } : { data: { season_id: tag }, error: null }; } }) }) }),
        rpc: async () => ({ data: store, error: null }),
    });
    const h = await lib.forDeal({ id: 'D1', store_id: 'S1' });
    return { h, asked, ar: h.until ? lib.untilLabel(h, 'ar') : lib.label(h.pickup, 'ar'), en: h.until ? lib.untilLabel(h, 'en') : lib.label(h.pickup, 'en'), lib };
};

const CASES = {
    outside: ['خارج الموسم البطاقةُ كما كانت حرفاً: متجرٌ لم يشارك، ولا حملة، وخادمٌ قبل الهجرة، وموسمٌ انتهى', async (o) => {
        const shown = async (server, more) => { const ui = await card(o, makeServer({ now: NOW, pickup: 720, ...server }), more); return ui.text(); };
        const plain = await shown({}, {}), on = { camp: CAMP, props: { inSeason: true } };
        const seen = [await shown({ season: SEASON }, { camp: CAMP }), await shown({ season: SEASON }, { props: { inSeason: true } }), await shown({}, on), await shown({ season: { id: 'ramadan', ends: NOW - 1000 } }, on), await shown({ season: SEASON }, { ...on, camp: { ...CAMP, seasonId: 'eid' } })];
        return say(['بلا ذكرٍ للموسم', !/رمضان|موسم/.test(plain) && plain.includes('بالساعات')], ...['لم يشارك', 'لا حملة', 'خادمٌ قديم', 'انتهى', 'حملةٌ أخرى'].map((n, i) => [n, seen[i] === plain]));
    }],
    opens: ['ومن شارك يجد قسمين: عروضُ رمضان أوّلاً وفيه آخرُ يومٍ بالميلاديّ والهجريّ، ومهلتُها مهلةُ بقيّة عروضه', async (o) => {
        const ui = await inSeason(o), first = ui.on(), text = ui.text(), line = ui.line(), empty = ui.field()[0].props.placeholder; await ui.hit(OTHERS);
        return tell(say(['القسم', first === `${RAMADAN}|بالساعات|مثل بقية عروضي (ساعتان)`], ['آخرُ يوم', text.includes('لا يبقى حجز الاستلام على عروض رمضان بعد آخر يوم في الموسم: الاثنين 22 فبراير (15 رمضان 1448 هـ).')],
            ['المعمولُ به', text.includes('المعمول به الآن لعروض رمضان: ساعتان.')], ['ساعتان لا تُقصّان', line.includes('من عروض رمضان') && line.includes('4:20 م') && !line.includes('آخر يوم')], ['محفوظة', ui.state() === '✓ محفوظة'], ['الخانةُ الفارغة', empty === 'مثل البقية' && ui.field()[0].props.placeholder === 'فارغ = ساعتان'],
            ['وبقيّةُ العروض', ui.on() === `${OTHERS}|بالساعات|مهلة تاكي (ساعتان)` && ui.has('هذه المهلة لعروضك خارج الموسم') && ui.has('والمعمول به الآن: ساعتان.')]), `${first} / ${line} / ${ui.on()}`);
    }],
    month: ['ومتجرٌ مهلتُه شهر: عروضُ رمضان إلى آخر يومٍ في الموسم ويُقال ذلك، وبقيّةُ عروضه شهرٌ كما هي', async (o) => {
        const ui = await inSeason(o, { pickup: 720 }), text = ui.text(), line = ui.line(), on = ui.on(); await ui.hit(OTHERS); const rest = ui.line(), other = ui.text();
        return tell(say(['الزرّ', on.endsWith('مثل بقية عروضي (حتى آخر يوم في الموسم)')], ['السطر', line === `لو حجز مشترٍ الآن من عروض رمضان للاستلام من متجرك، يبقى طلبه محجوزاً له حتى ${MOMENT}، وهو آخر يوم في الموسم.`], ['المعمولُ به', text.includes('المعمول به الآن لعروض رمضان: حتى آخر يوم في الموسم.')],
            ['وبقيّةُ العروض', rest.includes('حتى الأحد 14 مارس، الساعة 2:20 م.') && other.includes('والمعمول به الآن: 30 يوماً.')]), `${on} / ${line} / ${rest}`);
    }],
    late: ['موعدٌ بعد آخر يومٍ في الموسم لا يُقبل ولا يصل الخادم، والتقويمُ يقف عنده؛ وفي بقيّة العروض يُقبل', async (o) => {
        const ui = await inSeason(o); await ui.hit('بتاريخ ووقت'); await ui.pick('2027-02-23', '00:30'); const { maxDate, minDate, rangeNote } = ui.calendar(), line = ui.line(); await ui.save(); const none = ui.s.calls.length === 0 && ui.said.join() === LATE;
        await ui.hit(OTHERS); await ui.hit('بتاريخ ووقت'); await ui.pick('2027-03-01', '16:00'); const free = ui.calendar().maxDate; await ui.save();
        return tell(say(['قيل', line === `👉 ${LATE}`], ['ولم يُرسل', none], ['التقويم', maxDate === LAST && minDate === '2027-02-12' && rangeNote.endsWith('إلى الاثنين 22 فبراير، آخر يوم في الموسم')], ['وبقيّةُ العروض', sent(ui.s) === '[["pickup",null,"2027-03-01T13:00:00.000Z"]]' && free === '2027-03-15'], ['وما للموسم لم يُمسّ', ui.s.own === null && ui.s.ownAt === null]), `${line} / ${maxDate} / ${rangeNote} / ${sent(ui.s)} / ${free}`);
    }],
    lastday: ['و«آخر يوم في الموسم» بضغطةٍ واحدة: يُحفظ لعروض رمضان وحدها', async (o) => {
        const ui = await inSeason(o, { pickup: 48 }); await ui.hit('بتاريخ ووقت'); await ui.hit('آخر يوم في الموسم'); const line = ui.line(), on = ui.on(); await ui.save(); const after = ui.text(), state = ui.state(); await ui.hit(OTHERS);
        return tell(say(['الزرّ', on.includes('آخر يوم في الموسم')], ['السطر', line.endsWith(`حتى ${MOMENT}، وهو آخر يوم في الموسم.`)], ['الخادم', sent(ui.s) === `[["season:ramadan",null,"${new Date(at(`${LAST}T23:59`)).toISOString()}"]]`], ['قيل', ui.said[0].startsWith('✅ حُفظت لعروض رمضان. تسري على الحجوزات الجديدة')], ['المعمولُ به', after.includes(`المعمول به الآن لعروض رمضان: حتى ${MOMENT}.`) && state === '✓ محفوظة'],
            ['وبقيّةُ عروضه يومان', ui.s.pickup === 48 && ui.s.until === null && ui.on().includes('يومان')]), `${on} / ${sent(ui.s)} / ${ui.said} / ${ui.on()}`);
    }],
    long: ['ومدّةٌ أطولُ ممّا بقي على الموسم لا تُقبل، والأزرارُ لا تعرضها', async (o) => {
        const ui = await inSeason(o); await ui.hit('بالأيام'); const days = ui.all((h) => h.type === 'button').map(ui.words), top = days.includes('10 أيام') && !days.includes('أسبوعان') && !days.includes('شهر'); ui.write('11'); const line = ui.line(); await ui.save(); ui.write('10'); await ui.save();
        await ui.hit('بالساعات'); ui.write('0.5'); const low = ui.line(), eve = await inSeason(o, { now: ENDS - 30.6 * HOUR }); eve.write('40'); const whole = eve.line();
        return tell(say(['الأزرار', top], ['قيل', line === '👉 عروض رمضان لا يبقى حجزها بعد آخر يوم في الموسم. أطول مدة لها الآن 10 أيام و9 ساعات.'], ['عشرةٌ تُحفظ', sent(ui.s) === '[["season:ramadan",240,null]]'], ['والقصيرة', low === '👉 أقصر مهلة ساعة واحدة.'], ['وقبل آخره بيومٍ ساعاتٌ كاملة', whole.endsWith('أطول مدة لها الآن 30 ساعة.')]), `${days} / ${line} / ${sent(ui.s)} / ${low}`);
    }],
    back: ['«مثل بقية عروضي» يمحو ما اختير للموسم', async (o) => {
        const ui = await inSeason(o, { pickup: 8, own: 24 }), was = ui.text().includes('المعمول به الآن لعروض رمضان: 24 ساعة.'); const tab = ui.on(); await ui.hit('مثل بقية عروضي (8 ساعات)'); await ui.save();
        return tell(say(['قبل', was], ['من تبويب الأيّام كذلك', tab.includes('بالأيام')], ['الخادم', sent(ui.s) === '[["season:ramadan",null,null]]' && ui.s.pickup === 8], ['بعد', ui.has('المعمول به الآن لعروض رمضان: 8 ساعات.')]), `${sent(ui.s)} ${ui.text()}`);
    }],
    after: ['ومع الموعد تبقى المدّةُ التي تعقبه ولو زادت على ما بقي من الموسم، ويُقال إلى أين تعود', async (o) => {
        const ui = await inSeason(o, { own: 480 }); await ui.hit('بتاريخ ووقت'); await ui.pick('2027-02-15', '20:00'); const own = ui.text(); await ui.save(); const two = await inSeason(o, { ownAt: at('2027-02-15T20:00') }), day = await inSeason(o, { own: 24, ownAt: at('2027-02-15T20:00') });
        return tell(say(['الخادم', sent(ui.s) === '[["season:ramadan",480,"2027-02-15T17:00:00.000Z"]]' && ui.s.own === 480], ['تعود إلى مدّته', own.includes('كل طلب استلام جديد على عروض رمضان يبقى محجوزاً حتى هذا الموعد') && own.includes('تعود مهلة الطلبات الجديدة إلى آخر يوم في الموسم.') && day.has('تعود مهلة الطلبات الجديدة إلى 24 ساعة.')], ['أو إلى بقيّة عروضه', two.has('تعود مهلة الطلبات الجديدة إلى مهلة بقية عروضك.')]), `${sent(ui.s)} / ${own}`);
    }],
    drafts: ['وما كُتب في قسمٍ ولم يُحفظ يبقى فيه بعد زيارة الآخر، وبعد حفظ الآخر', async (o) => {
        const ui = await inSeason(o); ui.write('5'); await ui.hit(OTHERS); const warned = ui.has('ما كتبته في «عروض رمضان» لم يُحفظ بعد.'); ui.write('7'); const kept = ui.state(); await ui.save(); await ui.hit(RAMADAN); const mine = ui.field()[0].props.value, calm = !ui.has('لم يُحفظ بعد'); await ui.save(); await ui.hit(OTHERS); const done = !ui.has('لم يُحفظ بعد'); const two = await inSeason(o, { own: 48 }); await two.hit('بالساعات'); await two.hit(OTHERS); const unit = !two.has('لم يُحفظ بعد');      // بدّل الوحدةَ ولم يكتب
        return tell(say(['غيرُ محفوظ', kept === '💾 حفظ المهلة'], ['ويُقال إن القسمَ الآخر لم يُحفظ', warned && calm && done && unit], ['بقي', mine === '5'], ['كلٌّ بابُه', sent(ui.s) === '[["pickup",7,null],["season:ramadan",5,null]]']), `${mine} ${sent(ui.s)}`);
    }],
    joins: ['وكتب مهلتَه ثمّ ضمّ عرضَه إلى الموسم: يبقى حيث كان، ولا يُنقل إلى قسمٍ يقول «محفوظة»', async (o) => {
        const ui = await inSeason(o, {}, { props: { inSeason: false } }); ui.write('5'); await ui.give({ inSeason: true }); const at1 = `${ui.on()} ${ui.state()} ${ui.field()[0].props.value}`; await ui.save();
        const calm = await inSeason(o, {}, { props: { inSeason: false } }); await calm.give({ inSeason: true });
        return tell(say(['بقي', at1.startsWith(`${OTHERS}|`) && at1.endsWith('💾 حفظ المهلة 5')], ['وحُفظ لبقيّة عروضه', sent(ui.s) === '[["pickup",5,null]]'], ['ومن لم يكتب يُفتح له قسمُ الموسم', calm.on().startsWith(RAMADAN)]), `${at1} / ${sent(ui.s)} / ${calm.on()}`);
    }],
    refused: ['ورفضُ الخادم لما هو أقصرُ أو أقربُ لا يُنسب إلى آخر الموسم', async (o) => {
        const ui = await inSeason(o); ui.s.min = 3; ui.write('2'); await ui.save(); await ui.hit('بتاريخ ووقت'); await ui.pick('2027-02-12', '15:21'); ui.s.min = 1; ui.s.late = 3 * 60000; await ui.save();
        const far = await inSeason(o); far.write('240'); far.s.season = { ...SEASON, ends: ENDS - 3 * DAY }; await far.save();
        return tell(say(['أقصر', ui.said[0] === 'المهلة يجب أن تكون بين 3 ساعات و10 أيام و9.5 ساعة.'], ['أقرب', ui.said[1] === 'اختر موعداً بعد ساعة واحدة من الآن على الأقل.'], ['وأطولُ كما هو', far.said[0]?.endsWith('أطول مدة لها الآن 7 أيام و9 ساعات.')]), `${ui.said.join(' / ')} / ${far.said}`);
    }],
    over: ['وانتهى الموسمُ والبطاقةُ مفتوحة: يُقال، وتعود بطاقةً واحدة. وأنهاه المديرُ فيختفي القسمُ فوراً', async (o) => {
        const ui = await inSeason(o); ui.write('5'); ui.s.season = null; await ui.save(); const said = ui.said.join(), one = !ui.text().includes('رمضان'), two = await inSeason(o); two.app.platformSettings = { ...two.app.platformSettings, seasonCampaign: null }; await two.hit('بالأيام');
        const eid = await inSeason(o); eid.write('5'); eid.s.season = { id: 'eid', ends: ENDS + 9 * DAY }; await eid.save();      // بدّله المديرُ وهو يكتب
        return tell(say(['قيل', said === 'انتهى الموسم، وعروضه على مهلة بقية عروضك.'], ['بطاقةٌ واحدة', one && ui.on().startsWith('بالساعات')], ['وإنهاءُ المدير', !two.text().includes('عروض رمضان') && two.has('والمعمول به الآن')], ['وبدّله', sent(eid.s) === '[["season:ramadan",5,null]]' && eid.s.own === null && eid.said.join() === said]), `${said} / ${ui.on()} / ${two.on()}`);
    }],
    near: ['وبقي على الموسم أقلُّ من أقصر مهلة: لا قسمَ يُختار فيه شيءٌ لا يُقبل', async (o) => {
        const ui = await inSeason(o, { now: ENDS - 0.9 * HOUR }), before = await inSeason(o, { now: ENDS - 1.5 * HOUR });
        return say(['أقلُّ من ساعة', !ui.text().includes('عروض رمضان')], ['وأكثر', before.on().startsWith(RAMADAN)]);
    }],
    moved: ['والمديرُ مدّد الموسمَ والبطاقةُ مفتوحة: التاريخُ الجديد بلا إعادة فتح', async (o) => {
        const ui = await inSeason(o, { pickup: 720 }), ends = at('2027-03-08T23:59') + 59999, was = ui.line(); ui.s.season = { id: 'ramadan', ends }; ui.app.platformSettings = { ...ui.app.platformSettings, seasonCampaign: { ...CAMP, publicTo: '2027-03-08' } }; ui.write(''); await ui.settle();
        return tell(say(['قبل', was.includes('22 فبراير')], ['بعد', ui.line().includes('الاثنين 8 مارس، الساعة 11:59 م، وهو آخر يوم في الموسم.') && ui.has('(29 رمضان 1448 هـ)')]), ui.line());
    }],
    roof: ['وسقفُ المدير أقربُ من آخر الموسم: يُقال هو لا آخرُ الموسم', async (o) => {
        const ui = await inSeason(o, { maxP: 72 }); await ui.hit('بتاريخ ووقت'); await ui.pick('2027-02-20', '10:00'); const line = ui.line(), date = ui.calendar(); await ui.hit('بالأيام'); ui.write('5'); const days = ui.line();
        const now = async (server) => { const c = await inSeason(o, server); return `${c.text().split('المعمول به الآن لعروض رمضان: ')[1]?.split('.')[0]} | ${c.line().split(' محجوزاً له ')[1]}`; };
        const hours = await now({ maxP: 72, own: 600 }), capped = await now({ cap: at('2027-02-15T12:00'), own: 120 }), dated = await now({ maxP: 72, ownAt: at('2027-02-18T12:00') });
        return tell(say(['الموعد', line === '👉 أبعد موعد تختاره الاثنين 15 فبراير، الساعة 11:59 م.'], ['التقويم', date.maxDate === '2027-02-15' && !date.rangeNote.includes('الموسم')], ['المدّة', days === '👉 المهلة يجب أن تكون بين ساعة واحدة و3 أيام.'], ['بلا زرّ آخر يوم', !ui.all((h) => h.type === 'button').map(ui.words).includes('آخر يوم في الموسم')], ['ما حُفظ أطولَ منه', hours === '3 أيام | حتى الاثنين 15 فبراير، الساعة 2:20 م.' && capped === 'حتى الاثنين 15 فبراير، الساعة 12:00 م | حتى الاثنين 15 فبراير، الساعة 12:00 م.' && dated === 'حتى الاثنين 15 فبراير، الساعة 11:59 م | حتى الاثنين 15 فبراير، الساعة 11:59 م.']), `${line} / ${days} / ${date.rangeNote} / ${hours} / ${capped} / ${dated}`);
    }],
    english: ['والقسمان بالإنجليزيّة بلا حرفٍ عربيّ', async (o) => {
        const ui = await inSeason(o, { pickup: 720 }, { language: 'en' }), a = ui.text(), line = ui.line(); await ui.hit('Date and time'); await ui.pick('2027-02-23', '00:30'); const late = ui.line(); await ui.hit('Last day of the season'); const b = ui.text(); await ui.save(); await ui.hit('My other deals'); const c = ui.text();
        return tell(say(['بلا عربيّة', latin((a + b + c + late + ui.said).replace(/التقويم/g, ''))], ['السطر', line === 'If a buyer books one of your Ramadan deals now to pick up from your store, their order stays held until Monday, February 22 at 11:59 PM, the last day of the season.'], ['الرفض', late === '👉 Ramadan deals are not held past the last day of the season. The latest time you can pick is Monday, February 22 at 11:59 PM.'], ['الهجريّ', a.includes('(Ramadan 15, 1448 AH)')], ['قيل', ui.said[0].startsWith('✅ Saved for Ramadan deals.')]), `${line} / ${late} / ${ui.said}`);
    }],
    chain: ['والقسمُ يصل من لوحة التاجر: بعرضٍ موسومٍ عنده، أو بزرّ الموسم في النموذج', async (o) => {
        const camp = { seasonId: 'ramadan', sellerFrom: '2026-12-01', sellerTo: '2027-01-20', publicFrom: '2026-12-01', publicTo: '2027-02-22' }, seen = [], spy = (p) => { seen.push(p.inSeason); return null; };
        const open = async (rows) => { seen.length = 0; const w = openForm({ rows, patched: o.patched, settings: { seasonCampaign: camp }, stubs: { 'components/seller/SellerSetupCards': { __esModule: true, default: spy, SellerSetupCards: spy } } }); if (rows.length) await w.arrive(); await w.go(3000); return w; };
        const mine = require('./lib/dealFormWorld').row, none = await open([mine({ id: 'D1' })]), a = seen.at(-1); none.ui.close();
        const tagged = await open([mine({ id: 'D1', season_id: 'ramadan' })]), b = seen.at(-1); tagged.ui.close(); const other = await open([mine({ id: 'D1', season_id: 'eid' })]), c = seen.at(-1); other.ui.close();
        const form = await open([]), before = seen.at(-1), toggle = form.ui.all((n) => n.props.role && form.ui.words(n).includes('شارك في عروض رمضان'))[0]; if (toggle) { form.ui.tap(toggle); await form.go(300); } const text = form.ui.text(), d = seen.at(-1); form.ui.close();
        const still = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, getElementById: () => null, querySelector: () => null };
        const cards = makeLoader({ patched: o.patched, globals: { document: still, window: still }, stubs: {
            PickupWindowCard: { __esModule: true, default: (p) => `وصل ${p.inSeason}` }, VerifyLock: { VerifyLock: ({ children }) => children }, SetupPath: { notifySetupGapsChanged() {} },
            ...Object.fromEntries(['PaymentDeclarationCard', 'VatStatusCard', 'InstantRefundToggle'].map((n) => [n, { __esModule: true, default: () => null, [n]: () => null }])),
            'utils/lazyBoundary': { lazyBoundary: (get) => (/StorePoliciesCard/.test(get) ? (p) => React.createElement(cards(POLICIES).default, p) : () => null) },
            'context/AppContext': { useApp: () => ({ user: { id: 'S1' }, language: 'ar', customAlert() {} }) }, 'repositories/refundRepository': { refundRepository: { storePolicies: async () => ({ ok: true }) } },
        } });
        const setup = mountScreen(cards(SETUP).SellerSetupCards, { userId: 'S1', isRTL: true, onAlert() {}, workingHours: null, hoursSaving: false, onSaveHours() {}, locked: false, inSeason: true }); await setup.settle(); const reached = setup.text().includes('وصل true'); setup.close();
        return tell(say(['عرضٌ بلا وسم', a === false], ['موسوم', b === true], ['لموسمٍ آخر', c === false], ['زرُّ الموسم موجود', !!toggle && before === false], ['وبضغطه', d === true], ['ويُقال تحته', text.includes('ولا يبقى حجز الاستلام عليه بعد آخر يوم في الموسم') && text.includes('«عروض رمضان»')], ['والبطاقاتُ تمرّره', reached]), `${a} ${b} ${c} ${before} ${d} ${reached}`);
    }],
    capped: ['المشتري: عرضُ رمضان ومهلةُ المتجر شهر ⇐ يُنبَّه إلى آخر موعدٍ لاستلامه، بالميلاديّ والهجريّ', async (o) => {
        const w = buyer(o, TAGGED()), h = await w.open('ramadan'), ar = w.sheet('ramadan'), en = w.sheet('ramadan', false);
        return tell(say(['الموعد', h.pickupUntil === ENDS && h.seasonLastDay && h.pickup === 249], ['عربيّ', ar.includes(`آخر موعد لاستلام طلبك ${MOMENT} (15 رمضان 1448 هـ). يُرجى`) && ar.includes('يُلغى حجزك تلقائياً') && !ar.includes('30')], ['إنجليزيّ', en.includes('Collect your order by Monday, February 22 at 11:59 PM (Ramadan 15, 1448 AH). If that') && latin(en)]), `${JSON.stringify(h)} ${ar} ${en}`);
    }],
    others: ['وعرضٌ بلا موسم، أو لموسمٍ آخر، في المتجر نفسِه: شهرٌ كما كان. والتوصيلُ بمهلته', async (o) => {
        const w = buyer(o, TAGGED()), a = await w.open(undefined), t = w.sheet(undefined); w.ui.close(); const b = await w.open('eid'), u = w.sheet('eid'); w.ui.close(); await w.open('ramadan'); const car = w.sheet('ramadan', true, true);
        return tell(say(['بلا موسم', a.pickup === 720 && a.pickupUntil === null && !a.seasonLastDay && t.includes('مدة الحجز 30 يوماً.')], ['موسمٌ آخر', b.pickup === 720 && b.pickupUntil === null && u.includes('مدة الحجز 30 يوماً.')], ['التوصيل', car.includes('طلب توصيل — مهلته 6 ساعات.') && !car.includes('رمضان')]), `${JSON.stringify([a, b])} ${t} ${car}`);
    }],
    chosen: ['ومهلةٌ اختارها المتجرُ لعروض الموسم: ساعاتٌ بلا تنبيه، وموعدٌ قبل آخر يومٍ موعداً، وموعدٌ في آخر يومٍ مع التنبيه', async (o) => {
        const see = async (over) => { const w = buyer(o, TAGGED(over)), h = await w.open('ramadan'), t = w.sheet('ramadan'); w.ui.close(); return [h, t]; };
        const [h, a] = await see({ hold_season_hours: 3 }), [, b] = await see({ hold_season_until: at('2027-02-20T18:00') }), [l, c] = await see({ hold_season_until: at(`${LAST}T18:00`) }), [m, d] = await see({ hold_season_hours: 230, hold_season_custom: 230 });
        return tell(say(['ثلاثُ ساعات', h.pickup === 3 && h.pickupUntil === null && a.includes('مدة الحجز 3 ساعات.')], ['موعدٌ قبله', b.includes('يبقى طلبك محجوزاً حتى السبت 20 فبراير، الساعة 6:00 م.') && !b.includes('رمضان')], ['موعدٌ فيه', l.seasonLastDay && c.includes('آخر موعد لاستلام طلبك الاثنين 22 فبراير، الساعة 6:00 م (15 رمضان 1448 هـ). يُرجى')],
            ['ومدّةٌ تبلغ آخرَ يوم', m.pickup === 230 && m.seasonLastDay && d.includes('آخر موعد لاستلام طلبك الاثنين 22 فبراير، الساعة 4:20 ص (15 رمضان 1448 هـ). يُرجى')]), `${a} / ${b} / ${c} / ${d}`);
    }],
    slides: ['والصفحةُ مفتوحة: مدّةٌ تبلغ آخرَ الموسم بمرور الوقت تصير تاريخاً، وبعد آخر لحظةٍ مهلةُ المتجر — بلا نداء', async (o) => {
        const w = buyer(o, TAGGED({ hold_season_hours: 216, hold_season_custom: 216 })), a = await w.open('ramadan'); await w.clock.run(9.6 * HOUR); await w.ui.settle(); const b = w.said; await w.clock.run(0.1 * HOUR); await w.ui.settle(); const c = w.said, full = w.now() + 216 * HOUR; await w.clock.run(2 * DAY); await w.again(); const e = w.said; await w.clock.run(8 * DAY); await w.ui.settle(); const d = w.said;
        return tell(say(['تسعةُ أيّام', a.pickup === 216 && a.pickupUntil === null && b.pickupUntil === null], ['ثمّ التاريخ', c.seasonLastDay && Math.abs(c.pickupUntil - full) < 6 * 60000 && c.pickup === 216], ['ثمّ آخرُ لحظة', e.pickupUntil === ENDS && e.seasonLastDay], ['ثمّ المتجر', d.pickupUntil === null && d.pickup === 720 && !d.seasonLastDay], ['نداءٌ واحد', w.asks === 1]), JSON.stringify([a, b, c, e, d, w.asks]));
    }],
    minutes: ['وبقي على الموسم نصفُ ساعة وللمتجر موعدٌ بعده: إلى آخر الموسم لا إلى مدّته', async (o) => {
        const w = buyer(o, TAGGED({ hold_pickup_until: ENDS + 5 * DAY, hold_season_until: ENDS })); await w.clock.run(ENDS - NOW - 0.5 * HOUR); const h = await w.open('ramadan'); w.ui.close(); const o2 = await w.open(undefined), z = buyer(o, TAGGED()); await z.clock.run(ENDS - NOW - 0.5 * HOUR); const m = await z.open('ramadan');
        return tell(say(['الموسم', h.pickupUntil === ENDS && h.pickup === 0.5], ['وغيرُه إلى موعد المتجر', o2.pickupUntil === ENDS + 5 * DAY], ['ومن لا موعدَ له', m.pickupUntil === ENDS && m.pickup === 0.5]), JSON.stringify([h, o2, m]));
    }],
    ahead: ['وجهازٌ ساعتُه متقدّمةٌ ثلاثَ ساعاتٍ في آخر ليلة: آخرُ الموسم لا «30 يوماً»، ومتأخّرةٌ: ينتهي بساعة الخادم', async (o) => {
        const see = async (off, real) => { const w = buyer(o, TAGGED({ hold_season_now: real })); await w.clock.run(real + off - NOW); const h = await w.open('ramadan'), t = w.sheet('ramadan'); return { w, h, t }; };
        const a = await see(3 * HOUR, ENDS - 2.5 * HOUR), b = await see(-3 * HOUR, ENDS - 2.5 * HOUR); await b.w.clock.run(2.6 * HOUR); await b.w.ui.settle(); const c = b.w.said;
        return tell(say(['متقدّمة', a.h.pickupUntil === ENDS && a.t.includes(`آخر موعد لاستلام طلبك ${MOMENT}`)], ['متأخّرة', b.h.pickupUntil === ENDS && c.pickupUntil === null && c.pickup === 720]), JSON.stringify([a.h, b.h, c]));
    }],
    falls: ['ومضى موعدُ الموسم والصفحةُ مفتوحة: مدّتُه التي اختارها، ومن لم يختر فموعدُ بقيّة عروضه — كما يفعل الخادم', async (o) => {
        const own = at('2027-02-13T10:00'), store = at('2027-02-18T18:00'), see = async (hours) => { const w = buyer(o, TAGGED({ hold_pickup_until: store, hold_season_until: own, hold_season_until_saved: own, hold_season_custom: hours, hold_season_hours: hours ?? 720 })), a = await w.open('ramadan'); await w.clock.run(19 * HOUR); await w.ui.settle(); return [a.pickupUntil, w.said]; };
        const [a, b] = await see(null), [c, d] = await see(48);
        return tell(say(['قبله', a === own && c === own], ['موعدُ البقيّة', b.pickupUntil === store && !b.seasonLastDay], ['ومدّتُه', d.pickupUntil === null && d.pickup === 48]), JSON.stringify([b, d]));
    }],
    older: ['وخادمٌ قبل الهجرة: مهلةُ المتجر كما هي، بلا وعدٍ لا يعمل به', async (o) => {
        const w = buyer(o, POL()), h = await w.open('ramadan'), t = w.sheet('ramadan');
        return tell(say(['شهر', h.pickup === 720 && h.pickupUntil === null && t.includes('مدة الحجز 30 يوماً.')]), t);
    }],
    ended: ['والمديرُ أنهى الموسمَ أو قصّره وصفحةُ العرض مفتوحة: تُعاد القراءة', async (o) => {
        const w = buyer(o, TAGGED()); await w.open('ramadan'); await w.clock.run(60000); w.policies = POL(); w.camp = null; await w.again(); await w.clock.run(8100); await w.ui.settle(); const a = w.said, n = w.asks;
        await w.clock.run(60000); w.policies = TAGGED({ hold_season_ends: ENDS - 5 * DAY }); w.camp = { ...CAMP, publicTo: '2027-02-17' }; await w.again(); await w.clock.run(8100); await w.ui.settle();
        return tell(say(['انتهى', a.pickup === 720 && a.pickupUntil === null && n === 2], ['قُصّر', w.said.pickupUntil === ENDS - 5 * DAY && w.asks === 3]), JSON.stringify([a, n, w.said, w.asks]));
    }],
    sheet: ['وفي صفحة العرض الحقيقيّة: من «احجز الآن» إلى ورقة الحجز، لعرض رمضان ولعرضٍ بلا موسم', async (o) => {
        const ends = at('2027-01-05T23:59') + 59999, idle = { __esModule: true, default() {} }, none = (n) => ({ ...idle, [n]() {} }), shop = { id: 'S1', user_type: 'seller', shop: 'متجر', name: 'متجر', working_hours: null };
        const see = async (tag) => {
            const w = await openApp({ session: person('B', 'buyer'), page: DEAL, param: 'D1', whole: true, patched: o.patched, stubs: { 'hooks/useFocusTrap': none('useFocusTrap'), 'hooks/useEscClose': none('useEscClose'), 'hooks/useBackClose': none('useBackClose') },
                tables: { deals: [row({ id: 'D1', store_id: 'S1', season_id: tag })], users: [shop], sellers_public: [shop] }, rpc: { store_policies: () => TAGGED({ hold_season_ends: ends }) } });
            await w.wait(3000); const b = w.ui.buttons('احجز الآن')[0]; if (!b) throw new Error(`لا زرَّ حجز — ${w.text().slice(0, 160)}`); b.props.onClick({ preventDefault() {}, stopPropagation() {} }); await w.wait(800); const t = spaced(w.text()); w.ui.close(); return t;
        };
        const a = await see('ramadan'), b = await see(null);
        return tell(say(['رمضان', a.includes('آخر موعد لاستلام طلبك الثلاثاء 5 يناير 2027، الساعة 11:59 م (27 رجب 1448 هـ). يُرجى') && !a.includes('مدة الحجز 30 يوماً')], ['وبلا موسم', b.includes('مدة الحجز 30 يوماً') && !b.includes('آخر موعد لاستلام')]), `${OPENED} ${a.slice(-420)}`);
    }],
    bot: ['والبوتُ يقول للمشتري ما يقوله الموقع، ولعرضٍ بلا موسمٍ مهلةَ المتجر', async (o) => {
        const a = await bot(o, 'ramadan', TAGGED()), b = await bot(o, null, TAGGED()), c = await bot(o, 'eid', TAGGED()), d = await bot(o, 'ramadan', TAGGED({ hold_season_hours: 3 })), e = await bot(o, 'ramadan', TAGGED({ hold_season_until: at('2027-02-20T18:00') })), f = await bot(o, 'ramadan', POL()), g = await bot(o, 'ramadan', TAGGED(), ENDS + 1000), i = await bot(o, 'ramadan', TAGGED({ hold_season_hours: 230 }));
        return tell(say(['رمضان', a.h.until === ENDS && a.ar === `${MOMENT} (15 رمضان 1448 هـ)` && a.en === 'Monday, February 22 at 11:59 PM (Ramadan 15, 1448 AH)'], ['بلا موسم', b.h.until === null && b.ar === '30 يوماً'], ['موسمٌ آخر', c.ar === '30 يوماً'], ['ثلاثُ ساعات', d.h.until === null && d.ar === '3 ساعات'], ['موعدٌ قبله', e.ar === 'السبت 20 فبراير، الساعة 6:00 م'], ['ومدّةٌ تبلغ آخرَ يوم', i.ar === 'الاثنين 22 فبراير، الساعة 4:20 ص (15 رمضان 1448 هـ)'],
            ['خادمٌ قديم', f.ar === '30 يوماً' && !f.asked.includes('deals:D1')], ['وانتهى', g.ar === '30 يوماً' && !g.asked.includes('deals:D1')]), [a, b, c, d, e, f, g, i].map((x) => x.ar).join(' / '));
    }],
    unsaid: ['ولا يُقال للمشتري إنه آخرُ يومٍ في الموسم — كلُّ موسم، في الموقع والبوت، بالعربيّة والإنجليزيّة (أمرُ ناصر)', async (o) => {
        const bad = [], ids = makeLoader({})('src/data/seasons.ts').SEASONS.map((s) => s.id), SAID = /آخر يوم|موسم|last day|season/i;
        const AR = `${MOMENT} (15 رمضان 1448 هـ)`, EN = 'Monday, February 22 at 11:59 PM (Ramadan 15, 1448 AH)';
        for (const id of ids) {
            const P = TAGGED({ hold_season_id: id }), w = buyer(o, P); await w.open(id); const ar = w.sheet(id), en = w.sheet(id, false), b = await bot(o, id, P);
            const miss = say(['عربيّ', ar.includes(`آخر موعد لاستلام طلبك ${AR}. يُرجى`)], ['إنجليزيّ', en.includes(`Collect your order by ${EN}. If that`)], ['بوتٌ عربيّ', b.ar === AR], ['بوتٌ إنجليزيّ', b.en === EN], ['والجملةُ لا تُقال', ![ar, en, b.ar, b.en].some((t) => SAID.test(t))]);
            if (miss) bad.push(`${id}: ${miss} — ${ar} / ${en} / ${b.ar} / ${b.en}`);
        }
        return ids.length < 7 ? `المواسم ${ids.length}` : bad.join('\n');
    }],
    lost: ['ووسمٌ لم يُقرأ: يُقال أقربُ الموعدين، ولا يُنسب إلى الموسم', async (o) => {
        const a = await bot(o, undefined, TAGGED()), b = await bot(o, undefined, TAGGED({ hold_pickup_hours: 3, hold_season_hours: 48 }));
        return tell(say(['آخرُ الموسم أقرب', a.h.until === ENDS && !a.ar.includes('موسم')], ['ومهلةُ المتجر أقرب', b.h.until === NOW + 3 * HOUR]), `${a.ar} ${b.ar}`);
    }],
    twin: ['والتاريخُ الهجريُّ في البوت والموقع واحد، والبوتان يسألان عن العرض لا عن المتجر', async (o) => {
        const lib = (await bot(o, null, POL())).lib, site = makeLoader({ patched: o.patched })(WIN), off = [ENDS, NOW, at('2027-06-01T00:10'), at('2028-02-29T23:59')].flatMap((ms) => ['ar', 'en'].map((l) => [lib.hijriLabel(ms, l), site.hijriLabel(ms, l === 'ar')])).filter(([a, b]) => a !== b);
        const src = (f) => ((o.patched && o.patched[f]) || read(f)).replace(/^\s*\/\/.*$/gm, ''), asks = [TG, WA].map((f) => /HOLDS\.forDeal\(d\)/.test(src(f)) && /HH\.until \? tr\('(hold_until_disclaimer|wa_hold_until)', (md\()?HOLDS\.untilLabel\(HH, hLang\)/.test(src(f)) && !/HOLDS\.forStore\(/.test(src(f)));
        return tell(say(['الهجريّ', !off.length], ['تيليجرام', asks[0]], ['واتساب', asks[1]]), JSON.stringify([off, asks]));
    }],
    sql: ['والقاعدة: مشغّلُ الحجز يسأل عن الموسم أوّلاً ولطلب الاستلام وحده، والرفضُ عند آخر يوم، والكتابةُ المباشرةُ مغلقة', async (o) => {
        const t = ((o.patched && o.patched[SQL]) || read(SQL)).replace(/--.*$/gm, ''), fn = (n) => new RegExp(`FUNCTION public\\.${n}\\([\\s\\S]*?\\$function\\$;`).exec(t)?.[0] || '';
        const book = fn('tr_ad_set_booking_hold'), set = fn('merchant_set_hold'), win = fn('taki_season_window'), hold = fn('taki_season_hold'), guard = fn('tr_guard_store_billing');
        return say(['المشغّل', /COALESCE\(\s*CASE WHEN v_kind <> 'delivery' THEN public\.taki_season_hold\(NEW\.store_id, NEW\.deal_id, NEW\.booked_at\) END,/.test(book)], ['الوسم', /d\.season_id = w\.season_id/.test(hold) && /LEAST\(w\.ends,/.test(hold)], ['آخرُ يومٍ بالرياض', /::date \+ 1\)::timestamp AT TIME ZONE 'Asia\/Riyadh'/.test(win) && /pg_input_is_valid/.test(win)],
            ['الرفض', /v_last := LEAST\(v_last, to_timestamp\(w\.ends/.test(set) && /'NO_SEASON'/.test(set)], ['المغلق', /ROW\(NEW\.hold_season_id, NEW\.hold_season_last, NEW\.hold_season_hours, NEW\.hold_season_until\)\s+IS DISTINCT FROM/.test(guard)],
            ['وما اختير لحملةٍ لا ترثه التالية', /\(c\.begins > sp\.hold_season_last\) IS NOT TRUE/.test(win) && /hold_season_last = EXCLUDED\.hold_season_last/.test(set)], ['والموسمُ يُسمّى', /w\.season_id IS DISTINCT FROM substr\(p_kind, 8\)/.test(set)], ['لا زائرَ يناديها', /REVOKE ALL ON FUNCTION public\.taki_season_window\(text\)/.test(t)]);
    }],
};

const BREAKS = [
    ['القسمُ لمن لم يشارك', PICK, 'const seasonOpen = inSeason && !!running', 'const seasonOpen = !!running', ['outside'], ['opens']],
    ['وحملةٌ أخرى لا تُسأل', PICK, '&& running.id === camp?.seasonId && running.ends', '&& running.ends', ['outside', 'over'], ['opens']],
    ['والخانةُ الفارغة تَعِد بمهلة تاكي', PICK, "placeholder={inDays ? '' : s ? ", "placeholder={inDays ? '' : false ? ", ['opens'], ['outside']],
    ['وبقيّةُ العروض أوّلاً', PICK, "useState<Scope>('season')", "useState<Scope>('all')", ['opens', 'late'], ['outside']],
    ['الموعدُ بعد الموسم يُقبل في الشاشة', PICK, 'last = Math.min(roof ?? known.last, s?.ends ?? Infinity);', 'last = roof ?? (s ? s.ends + 9e8 : known.last);', ['late'], ['opens']],
    ['وسببُ الرفض لا يُقال', PICK, 'if (at > last) return tooFar(last);', "if (at > last) return isRTL ? 'الموعد بعيد.' : 'Too far.';", ['late', 'english'], ['lastday']],
    ['والمدّةُ الطويلة تُقبل', PICK, 'if (hours > max && max < known.max) return tooLong(max);', '', ['long'], ['late']],
    ['وأطولُ مدّةٍ بكسر الساعة', PICK, 'const m = Math.floor(most) || most;', 'const m = most;', ['long'], ['late']],
    ['والأزرارُ إلى الشهر', PICK, 'const topDays = Math.floor(max / 24);', 'const topDays = Math.floor(known.max / 24);', ['long'], ['late']],
    ['ويُحفظ لكلّ العروض', PICK, "s ? `season:${s.id}` : 'pickup'", "'pickup'", ['lastday', 'long', 'drafts'], ['late']],
    ['والموسمُ لا يُسمّى عند الحفظ', PICK, '`season:${s.id}`', '`season:${camp?.seasonId === s.id ? "" : s.id}`', ['lastday', 'over'], ['late']],
    ['والكتابةُ لا تُثبّت القسم', PICK, 'setPicked(scope);', '', ['joins'], ['opens']],
    ['وما لم يُحفظ في القسم الآخر لا يُقال', PICK, '{left && (', '{false && (', ['drafts'], ['opens']],
    ['ويُقال لمن بدّل الوحدة ولم يكتب', PICK, 'meaning(other.draft) !== meaning(draftOf(other.known))', '!same(other.draft, draftOf(other.known))', ['drafts'], ['opens']],
    ['والأقصرُ يُنسب إلى آخر الموسم', PICK, ' && asked.hours !== null && asked.hours > r.max ? tooLong', ' ? tooLong', ['refused'], ['long']],
    ['والأقربُ كذلك', PICK, 'asked.until <= r.last ? tooSoon', 'false ? tooSoon', ['refused'], ['late']],
    ['ومدّةٌ فوق سقف المدير تُقال آخرَ الموسم', PICK, 'now + inForce(known.hours) * HOUR_MS > capAt', 'now + known.hours * HOUR_MS > capAt', ['roof'], ['month']],
    ['وسقفٌ بتاريخٍ يُقال آخرَ الموسم', PICK, '(s && capAt === s.ends) ? lastDayText', 's ? lastDayText', ['roof'], ['month']],
    ['والسطرُ يَعِد بأبعدَ من سقف المدير', PICK, 'roof === null ? Math.min(known.max, h) : h', 'h', ['roof'], ['month']],
    ['وموعدٌ حُفظ قبل السقف يُقال كما كُتب', PICK, '? Math.floor(eff / 60_000) * 60_000 : null', '? at : null', ['roof'], ['lastday']],
    ['وتعود المهلةُ إلى أبعدَ من الموسم', PICK, ': toLastDay ?', ': false ?', ['after'], ['lastday']],
    ['ولا يُقال إنه آخرُ يوم', PICK, 'riyadhParts(upTo).date === riyadhParts(s.ends).date', 'false', ['month', 'lastday'], ['opens']],
    ['ومهلةُ بقيّة العروض تتجاوز الموسم في السطر', PICK, '(s ? Math.min(othersEnd, s.ends) :', '(s ? othersEnd :', ['month', 'moved'], ['opens']],
    ['والزرُّ بلا «آخر يوم»', PICK, 'othersEnd >= s.ends ? lastDayText', 'false ? lastDayText', ['month'], ['opens']],
    ['والمكتوبُ في القسم الآخر يُمحى', PICK, 'const typing = was && !same(was.draft, mine ?? draftOf(was.known));', 'const typing = was && !!mine && !same(was.draft, mine);', ['drafts'], ['lastday']],
    ['وآخرُ الموسم الجديد لا يُقرأ', PICK, '}, [load, campKey]);', '}, [load]);', ['moved'], ['opens']],
    ['وانتهاءُ الموسم خطأٌ مبهم', PICK, "if (r.error === 'NO_SEASON') {", 'if (false) {', ['over'], ['opens']],
    ['وقسمٌ لا يُقبل فيه شيء', PICK, 'running.ends - now >= pages.season!.known.min * HOUR_MS', 'running.ends > now', ['near'], ['opens']],
    ['واللوحةُ لا تقول إنه مشارك', DASH, ' inSeason={seasonTag || ', ' inSeason={', ['chain'], ['opens']],
    ['ولا بعرضٍ موسوم', DASH, 'd.seasonId === platformSettings.seasonCampaign?.seasonId)}', 'false)}', ['chain'], ['opens']],
    ['والبطاقاتُ لا تمرّره', SETUP, '<StorePoliciesCard inSeason={inSeason} />', '<StorePoliciesCard />', ['chain'], ['opens']],
    ['ولا سياساتُ المتجر', POLICIES, '<PickupWindowCard inSeason={inSeason} />', '<PickupWindowCard />', ['chain'], ['opens']],
    ['المشتري: وسمُ العرض لا يُسأل عنه', HOOK, 'seasonId && hit?.season?.id === seasonId ? hit.season : null', 'hit?.season ?? null', ['others'], ['capped']],
    ['والموسمُ لا يُحسب', HOOK, 'const season = tagged && tagged', 'const season = null && tagged', ['capped', 'sheet'], ['others']],
    ['ومدّةٌ تتجاوز الموسمَ لا تُقصّ', HOOK, 'fills <= now ? Math.min(season!.ends, full) : null', 'null', ['capped', 'slides'], ['others']],
    ['ومدّةٌ تبلغ آخرَ يومٍ تُقال مدّةً', HOOK, 'season.ends - LAST_DAY_MS - hours', 'season.ends - hours', ['chosen', 'slides'], ['capped']],
    ['وتُقال بآخر لحظةٍ لا بموعدها', HOOK, 'Math.min(season!.ends, full)', 'season!.ends', ['chosen', 'slides'], ['capped']],
    ['وبعد موعد الموسم لا يُقرأ موعدُ البقيّة', HOOK, '(season.custom === null ? alive(hit?.until) : null)', 'null', ['falls'], ['capped']],
    ['والموسمُ بساعة الجهاز', HOOK, 'skew = tagged?.skew ?? 0', 'skew = 0', ['ahead'], ['capped']],
    ['والمستودعُ لا يقرأ ساعةَ الخادم', REPO, '(n(d.hold_season_now) ?? Date.now()) - Date.now()', '0', ['ahead'], ['capped']],
    ['ويغلب مدّةً اختيرت للموسم', HOOK, '(season.custom === null ? alive(hit?.until) : null)', 'alive(hit?.until)', ['falls'], ['capped']],
    ['ولا مؤقّتَ حين يمضي الموعد', HOOK, 'date !== null ? date - floor : Infinity', 'Infinity', ['falls'], ['capped']],
    ['ولا مؤقّتَ لحظةَ بلوغها', HOOK, 'fills > now ? fills : Infinity, season ? season.ends : Infinity', 'season ? season.ends : Infinity', ['slides'], ['capped']],
    ['ولا بعد انتهائه', HOOK, 'season ? season.ends : Infinity);', 'Infinity);', ['slides'], ['capped']],
    ['وما دون أقصر مهلةٍ من الموسم يسقط إلى مدّة المتجر', HOOK, 'const fills = season ? season.ends', 'const fills = season && season.ends - now > HOUR_MS ? season.ends', ['minutes'], ['capped']],
    ['والحملةُ تتبدّل ولا تُقرأ', HOOK, ', camp?.seasonId, camp?.publicTo].join()', '].join()', ['ended'], ['capped']],
    ['والتنبيهُ لا يُكتب', NOTICE, 'const season = hold.seasonLastDay && !delivery ?', 'const season = false ?', ['capped', 'chosen', 'sheet'], ['others']],
    ['والجملةُ التي حذفها ناصر تعود', NOTICE, '({hijriLabel(until, true)}).', '({hijriLabel(until, true)})، وهو آخر يوم في موسم {season.ar}.', ['unsaid', 'capped', 'sheet'], ['others']],
    ['وبالإنجليزيّة', NOTICE, '({hijriLabel(until, false)}).', '({hijriLabel(until, false)}) — the last day of the {season.en} season.', ['unsaid', 'capped'], ['others', 'sheet']],
    ['وإلى البوت', HOLDS, '` (${hijriLabel(h.until, lang)})`', "` (${hijriLabel(h.until, lang)})${lang === 'en' ? ', the last day of the season' : '، وهو آخر يوم في الموسم'}`", ['unsaid', 'bot'], ['twin', 'capped']],
    ['ويُحذف معها التاريخُ الهجريّ', NOTICE, ' ({hijriLabel(until, true)}).', '.', ['unsaid', 'capped', 'sheet'], ['others']],
    ['ومن البوت', HOLDS, '(h.seasonLast ? ` (${hijriLabel(h.until, lang)})` : \'\')', "''", ['unsaid', 'bot'], ['twin', 'capped']],
    ['والتوصيلُ يُنبَّه بالموسم', NOTICE, '{delivery ? (isRTL ? (', '{delivery && !hold.seasonLastDay ? (isRTL ? (', ['others'], ['capped']],
    ['وصفحةُ العرض لا تمرّر الموسم', DEAL, 'useStoreHold((deal as any)?.storeId, deal?.seasonId)', 'useStoreHold((deal as any)?.storeId)', ['sheet'], ['capped']],
    ['ولا ورقةُ الحجز', DEAL, ' seasonId={deal.seasonId} />', ' />', ['sheet'], ['capped']],
    ['والمستودعُ لا يقرأ آخرَ الموسم', REPO, 'season: d.hold_season_id && ends != null && hours != null ? {', 'season: false ? {', ['capped', 'opens'], ['older', 'outside']],
    ['البوت: كلُّ عرضٍ إلى آخر الموسم', HOLDS, 'if (asked && tag !== s.id) return h;', '', ['bot'], ['twin']],
    ['والبوتُ لا يقصّ', HOLDS, 'const end = Math.min(s.ends, s.until || now + s.hours * 3600000);', 'const end = s.until || now + s.hours * 3600000;', ['bot'], ['twin']],
    ['ومدّةٌ تبلغ آخرَ يومٍ يقولها البوتُ مدّةً', HOLDS, 'last = day(end) === day(s.ends);', 'last = end === s.ends;', ['bot'], ['twin']],
    ['ووسمٌ لم يُقرأ كأنه بلا موسم', HOLDS, 'let tag, asked = false;', 'let tag, asked = true;', ['lost'], ['bot']],
    ['والهجريُّ بتقويمٍ آخر', HOLDS, '-u-ca-islamic-umalqura-nu-latn', '-u-ca-islamic-civil-nu-latn', ['twin'], ['lost']],
    ['وتيليجرام يسأل عن المتجر', TG, 'const HH = await HOLDS.forDeal(d);', 'const HH = await HOLDS.forStore(d.store_id);', ['twin'], ['bot']],
    ['وواتساب لا يقول الهجريّ', WA, "tr('wa_hold_until', HOLDS.untilLabel(HH, hLang))", "tr('wa_hold_until', HOLDS.momentLabel(HH.until, hLang))", ['twin'], ['bot']],
    ['القاعدة: التوصيلُ يُقصّ', SQL, "CASE WHEN v_kind <> 'delivery' THEN public.taki_season_hold(NEW.store_id, NEW.deal_id, NEW.booked_at) END,", 'public.taki_season_hold(NEW.store_id, NEW.deal_id, NEW.booked_at),', ['sql'], ['bot']],
    ['وعيدٌ ثانٍ يرث الأوّل', SQL, ' AND (c.begins > sp.hold_season_last) IS NOT TRUE', '', ['sql'], ['bot']],
    ['والموعدُ البعيد يُقبل فيها', SQL, 'v_last := LEAST(v_last, to_timestamp(w.ends / 1000.0));', '', ['sql'], ['bot']],
];

suite('حجزُ عرض الموسم وآخرُ يومٍ فيه', CASES, BREAKS);
