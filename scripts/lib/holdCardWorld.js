/**
 * holdCardWorld.js — بطاقتا مهلة الحجز كما يفتحهما التاجر، فوق قاعدةٍ في الذاكرة (v17.57، وخرجت من اختبارها في v17.61)
 * ═══════════════════════════════════════════════════════════════════════════
 *   const s = makeServer({ pickup: 720 }), ui = await page(o, s);      ⇐ `o.patched` كسرات
 *   ui.hit('بالأيام') · ui.write('3') · await ui.save()      ⇒ s.calls ما وصل القاعدة · ui.said ما قيل للتاجر
 */
'use strict';
const React = require('react');
const { makeLoader } = require('./realModules');
const { mountScreen } = require('./liveScreen');

const PICK = 'src/components/seller/PickupWindowCard.tsx', CAL = 'src/components/DualCalendarPicker.tsx';
const HOUR = 3600000, NOW = Date.parse('2026-12-30T11:20:00Z');            // الأربعاء 2:20 م في الرياض
/** «2027-01-02T16:30» بساعة السعودية. */
const at = (s) => Date.parse(`${s}:00+03:00`);

/**
 * قاعدةُ المتجر الواحد. `old`: قبل هجرة v17.57 (لا بابَ جديداً ولا سقفَ شهرٍ ولا موعد).
 * `season` (v17.61): الموسمُ الجاري `{ id, ends }`، وما اختاره المتجرُ لعروضه في `own`/`ownAt` — كما في `v17_61_season_hold.sql`.
 */
const makeServer = ({ pickup = null, until = null, delivery = null, min = 1, cap = null, maxP = cap === null ? 744 : Math.floor((cap - NOW) / (HOUR / 4)) / 4, maxD = 72, old = false, taki = null, season = null, own = null, ownAt = null, now = NOW } = {}) => {
    const s = { pickup, until, delivery, min, maxP, maxD, old, taki, cap, season, own, ownAt, now, late: 0, calls: [], down: false, lose: false, gate: null };
    const usual = (kind) => { const own = kind === 'pickup' ? s.pickup : s.delivery, top = kind === 'pickup' && !s.old ? s.maxP : s.maxD; return own == null ? (kind === 'pickup' ? 2 : 6) : Math.max(s.min, Math.min(top, own)); };
    const live = () => (s.until !== null && s.until >= s.now + s.min * HOUR ? s.until : null);
    /** موعدُ المنصّة لمن لا مدّةَ له ولا موعد (v17.58). */
    const theirs = () => (s.pickup === null && s.taki !== null && s.taki >= s.now + s.min * HOUR ? s.taki : null), upto = () => live() ?? theirs();
    const last = () => cap ?? at(`${new Date(s.now + s.maxP * HOUR + 3 * HOUR).toISOString().slice(0, 10)}T23:59`);
    const out = (x, top) => x !== null && (x < s.min || x > top);
    const running = () => (s.season && s.season.ends > s.now ? s.season : null);
    const seasonal = () => {
        const w = running(); if (!w) return {};
        const at1 = s.ownAt !== null && s.ownAt >= s.now + s.min * HOUR ? Math.min(s.ownAt, last()) : s.own === null ? upto() : s.cap !== null && s.now + s.own * HOUR > s.cap ? s.cap : null;
        return { hold_season_id: w.id, hold_season_ends: w.ends, hold_season_now: s.now, hold_season_hours: s.own === null ? usual('pickup') : Math.max(s.min, Math.min(s.maxP, s.own)),
            hold_season_until: at1 === null ? null : Math.min(at1, w.ends), hold_season_custom: s.own, hold_season_until_saved: s.ownAt };
    };
    s.policies = () => ({
        hold_pickup_custom: s.pickup, hold_delivery_custom: s.delivery, hold_min_hours: s.min, hold_max_hours: s.maxD, hold_delivery_hours: usual('delivery'),
        hold_pickup_hours: upto() ? Math.floor((upto() - s.now) / (HOUR / 4)) / 4 : usual('pickup'),
        ...(s.old ? {} : { hold_pickup_max: s.maxP, hold_pickup_usual: usual('pickup'), hold_pickup_until: upto(), hold_pickup_until_saved: s.until }),
        ...seasonal(),
    });
    const FN = {
        store_policies: () => s.policies(),
        merchant_set_hold: (a) => {
            const until1 = a.p_until === null ? null : Date.parse(a.p_until), w = running(), its = /^season:/.test(a.p_kind);
            if (!its && a.p_kind !== 'pickup' && a.p_kind !== 'delivery') return { ok: false, error: 'BAD_KIND' };
            if (its && a.p_kind !== `season:${w?.id}`) return { ok: false, error: 'NO_SEASON' };
            const left = its && until1 === null ? Math.max(s.min, Math.floor((w.ends - s.now) / (HOUR / 4)) / 4) : Infinity;
            const top = a.p_kind === 'delivery' ? s.maxD : Math.min(s.maxP, left), far = its ? Math.min(last(), w.ends) : last();
            if (out(a.p_hours, top)) return { ok: false, error: 'OUT_OF_RANGE', min: s.min, max: top };
            if (until1 !== null && (until1 < s.now + s.min * HOUR + s.late || until1 > far)) return { ok: false, error: 'UNTIL_OUT_OF_RANGE', min: s.min, max: top, last: far };
            if (its) Object.assign(s, { own: a.p_hours, ownAt: until1 }); else if (a.p_kind === 'pickup') Object.assign(s, { pickup: a.p_hours, until: until1 }); else s.delivery = a.p_hours;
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

/** صفحةٌ فيها بطاقةٌ أو البطاقتان، ومستودعُها وذاكرتُه الحقيقيّان. `camp`: حملةُ الموسم كما تصل الموقعَ. */
const page = async (o, s, { language = 'ar', show = [PICK], real = false, camp = null, props = {} } = {}) => {
    const said = [], clock = { ms: s.now }; let calendar = null;
    class Now extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.ms); } static now() { return clock.ms; } }
    const app = { user: { id: 'S1' }, language, platformSettings: { seasonCampaign: camp, bookingHolds: { pickupHours: 2, deliveryHours: 6, selfCloseMinutes: 10, pickupUntil: s.taki, capUntil: s.cap, minHours: s.min } }, customAlert: async (m) => { said.push(m); } };
    const load = makeLoader({ patched: o.patched, globals: { Date: Now }, stubs: {
        'context/AppContext': { useApp: () => app }, 'services/supabaseClient': { supabase: { rpc: s.rpc } }, 'utils/useNowTick': { useNowTick: () => 0 }, 'services/realtimeService': { realtimeService: {} },
        'utils/logger': { logger: { info() {}, warn() {}, error() {}, debug() {} } },
        'utils/lazyBoundary': { lazyBoundary: () => (p) => { calendar = p; return real ? React.createElement(load(CAL).default, p) : React.createElement('i', null, 'التقويم'); } },
        'hooks/useEscClose': { useEscClose() {} }, 'hooks/useBackClose': { useBackClose() {} }, 'hooks/useFocusTrap': { useFocusTrap() {} },
    } });
    const parts = show.map((f) => load(f).default);
    let again; const ui = mountScreen(() => { const [, turn] = React.useState(0); again = turn; return React.createElement(React.Fragment, null, ...parts.map((C, k) => React.createElement(C, { key: k, ...props }))); });
    await ui.settle();
    const field = () => ui.all((h) => h.type === 'input' && h.props.inputMode === 'decimal');
    const time = () => ui.all((h) => h.type === 'input' && h.props.type === 'time')[0];
    const save = async (k = 0) => { const b = ui.all((h) => h.type === 'button' && /^(💾|✓|جارٍ|Saving)/.test(ui.words(h)))[k]; if (b.props.disabled) return false; const p = b.props.onClick(); await ui.settle(); await p; await ui.settle(); return true; };
    return Object.assign(ui, {
        s, said, app, clock, field, time, save, load, calendar: () => calendar,
        write: (v, k = 0) => ui.type(field()[k], v),
        pick: async (date, hm) => { await ui.press('📅'); calendar.onSelect({ gregorian: date, hijri: '' }); await ui.settle(); if (hm) ui.type(time(), hm); },
        /** زرٌّ بنصّه كاملاً: «أسبوع» لا «أسبوعان». */
        /** الصفحةُ التي فوقها أعطتها غيرَ ما أعطتها. */
        give: async (more) => { Object.assign(props, more); again((n) => n + 1); await ui.settle(); },
        hit: async (text) => { ui.all((h) => h.type === 'button' && ui.words(h) === text)[0].props.onClick(); await ui.settle(); },
        state: (k = 0) => ui.words(ui.all((h) => h.type === 'button' && /^(💾|✓|جارٍ|Saving)/.test(ui.words(h)))[k]),
        on: () => ui.all((h) => h.type === 'button' && h.props['aria-pressed'] === true).map(ui.words).join('|'),
        line: () => ui.words(ui.all((h) => h.props.role === 'status')[0]),
    });
};

module.exports = { makeServer, page, PICK, CAL, HOUR, NOW, at };
