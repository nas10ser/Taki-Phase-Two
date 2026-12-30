import type { Deal, DealLocation } from '../data/mock';
import { locKey } from './dealRenewal';
import { isDealSoldOut } from './dealAvailability';

/** حجزٌ لم يُسلَّم: `n` قطعٌ من المكان `place` (`null`: حُجز والعرضُ في مكانٍ واحد)، و`types` ما فيه من كلّ نوع. */
export interface OpenHold { place: string | null; n: number; types: Record<string, number> }
type Pin = { lat?: number | null; lng?: number | null } | null;
type Cells = Record<string, number>;
/** رفٌّ في نسخةٍ من العرض: مكانٌ من أماكنه، أو العرضُ نفسُه (بلا `place`) إن كان في مكانٍ واحد. */
interface Shelf { place?: string; quantity?: number; onHand?: number; variantQtys?: Cells; variantOnHand?: Cells }

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const eachType = (deal: Deal, count: 'qty' | 'onHand') =>
    Object.fromEntries((deal.variants || []).filter((v) => typeof v[count] === 'number').map((v) => [v.id, v[count] as number]));
const severalOf = (deal: Deal) => (deal.locations?.length ?? 0) > 1;
/** المكانُ نفسُه كما يعرّفه النموذجُ والقاعدة (`locKey`): دبّوسان بينهما أمتارٌ مكانٌ واحد. */
const at = (a: Pin | undefined, b: Pin | undefined) => a?.lat != null && b?.lat != null && locKey(null, a.lat, a.lng) === locKey(null, b.lat, b.lng);

const whole = (deal: Deal): Shelf => ({
    quantity: deal.quantity === 'unlimited' ? undefined : deal.quantity, onHand: deal.onHand ?? undefined,
    variantQtys: eachType(deal, 'qty'), variantOnHand: eachType(deal, 'onHand'),
});
/**
 * رفُّ المكان `spot` في نسخةٍ أخرى من العرض، بموضعه قبل معرّفه: من بدّل المكانَ الرئيسيّ صار `primary` فرعاً آخر، وله
 * كمّيتُه هو. و`all` أماكنُ العرض بعد التعديل: مكانٌ جديدٌ يرث كمّيةَ الرئيسيّ، إلّا إن بقي الأوّلُ معه فرعاً. وفرعٌ صحّح
 * التاجرُ دبّوسَه بعد النشر يُعرف باسمه، ما دام موضعُه القديمُ لم يبقَ لغيره.
 */
const shelfOf = (deal: Deal, spot: { id: string; name?: string; lat?: number | null; lng?: number | null }, all: Pin[]): Shelf | undefined => {
    const places = severalOf(deal) ? deal.locations! : undefined, home = spot.id === 'primary';
    if (!places) return at(deal.mapLocation, spot) || (home && !all.some((p) => at(deal.mapLocation, p))) ? whole(deal) : undefined;
    const left = places.filter((l) => !all.some((p) => at(l, p))), same = places.find((l) => l.id === spot.id);
    const there = at(same, spot) ? same : places.find((l) => at(l, spot)) ?? left.find((l) => !!spot.name && l.name === spot.name) ?? left.find((l) => l === same);
    return there && { ...there, place: there.id };
};

/** الرئيسيُّ الذي خرج من العرض. */
const leftLead = (deal: Deal, all: Pin[]): Shelf | undefined => {
    const lead = severalOf(deal) ? deal.locations!.find((l) => l.id === 'primary') : undefined;
    return lead && !all.some((p) => at(lead, p)) ? { ...lead, place: 'primary' } : undefined;
};

/** قطعٌ حُجزت قبل أن يصير للعرض أنواع: من كمّيته كلِّها، ولا يُعرف من أيّ نوع. */
const untyped = (list: OpenHold[]) => sum(list.map((h) => Math.max(0, h.n - sum(Object.values(h.types)))));

const gap = (full: unknown, rest: unknown) => (typeof full === 'number' && typeof rest === 'number' ? Math.max(0, full - rest) : 0);
/** محجوزُ العرض كما يقوله صفُّه: الكاملُ ناقصُ المتاح. وما ليس له عددٌ فيه، أو أُزيل مكانُه من قبل، لا يُعرف إلّا من الحجوزات (`openHolds`). */
const holdsOf = (deal: Deal): OpenHold[] => {
    const hold = (place: string | null, n: number, full: Cells = {}, rest: Cells = {}): OpenHold => {
        const types = Object.fromEntries(Object.keys(full).map((id): [string, number] => [id, gap(full[id], rest[id])]));
        return { place, n: Math.max(n, sum(Object.values(types))), types };
    };
    if (severalOf(deal) && deal.locQtyMode === 'per_location') return deal.locations!.map((l) => hold(l.id, gap(l.onHand, l.quantity), l.variantOnHand, l.variantQtys));
    const of = whole(deal);
    return [hold(null, gap(of.onHand, of.quantity), of.variantOnHand, of.variantQtys)];
};
/** ما يخصّ `deal` من حجز: كلُّه، إلّا قطعَ نوعٍ لم يعد فيه. */
const owed = (deal: Deal, h: OpenHold) => h.n - (deal.variants?.length
    ? sum(Object.keys(h.types).filter((id) => !deal.variants!.some((v) => v.id === id)).map((id) => h.types[id])) : 0);

/** أزال التاجرُ مكاناً وبقي للعرض مكانٌ واحدٌ له كمّية (`was` كما فُتح، و`deal` ما على الشاشة). */
export const leavesOne = (was: Deal, deal: Deal) =>
    severalOf(was) && was.locQtyMode === 'per_location' && !severalOf(deal) && deal.quantity !== 'unlimited';    // وكمّيةٌ واحدةٌ لكلّ الأماكن محجوزُها منها أينما كان
/** ما حُجز في المكان الذي أُزيل ولم يُسلَّم، ويُطرح ممّا بقي. */
export const heldAway = (was: Deal, deal: Deal, holds: OpenHold[] = holdsOf(was)): number => {
    if (!leavesOne(was, deal)) return 0;
    const spot = { id: 'primary', ...(deal.mapLocation ?? {}) }, kept = shelfOf(was, spot, [spot])?.place;
    return sum(holds.filter((h) => h.place !== kept && !(h.place === null && kept === 'primary')).map((h) => owed(deal, h)));
};

/** نفدت كمّيتُه، لا «نفد» الذي رفعه التاجرُ بيده. */
export const ranOut = (deal: Deal): boolean => isDealSoldOut({ ...deal, soldOut: false });

/**
 * عرضٌ نفدت كمّيتُه يُحفظ بكمّيةٍ لا تُعيده إلى البيع: يُرجع عددَ المحجوز منها (صفرٌ إن بيعت كلُّها)، أو `null` إن بقي بعدها
 * ما يُباع أو لم ينفد أصلاً. وما يبقى يُحسب كما سيُكتب: محجوزُ فرعٍ أو نوعٍ أُزيل لا يمنع ما كُتب لغيره.
 * و«نفد» الذي رفعه التاجرُ بيده ليس هنا: يُسأل عنه، ولا يُمنع به الحفظ.
 */
export const stockGap = (deal: Deal | null | undefined, next: Deal | 0, was?: Deal | null, read?: OpenHold[]): number | null => {
    if (!deal || !ranOut(deal)) return null;
    // `read`: الحجوزاتُ نفسُها (`heldIfOut`). وبلاها ما يقوله الصفّ، ومعه ما يقوله مجموعُه ولا يقوله مكانٌ فيه: فروعٌ بلا عدد، أو فرعٌ أُزيل
    const seen = read ?? holdsOf(deal), hidden = read ? 0 : gap(deal.onHand, deal.quantity) - sum(seen.map((h) => h.n));
    const holds = hidden > 0 ? [...seen, { place: '', n: hidden, types: {} }] : seen, all = sum(holds.map((h) => h.n));
    if (next === 0) return all;
    const before = was ?? deal, spots = next.locations ?? [];
    const made = withLiveStock(next, before, deal, holds).quantity;
    // وما طابق المحفوظَ لا يُكتب، فيبقى نافداً ولو قالت أجزاؤه غيرَ ذلك
    if (made === 'unlimited' || (made > all && made !== withLiveStock(before, before, deal, holds).quantity)) return null;
    const apart = severalOf(next) && next.locQtyMode === 'per_location' && spots.every((l) => l.quantity !== undefined);
    const stays = (h: OpenHold) => !apart || !h.place || spots.some((l) => shelfOf(deal, l, spots)?.place === h.place);
    return sum(holds.filter(stays).map((h) => owed(next, h)));
};

/**
 * كمّياتُ `deal` كما هي على الخادم **الآن** (`live`)، إلّا ما غيّره التاجرُ فيها عمّا فُتح (`was`) (v17.54).
 *
 * الأنواعُ عمودٌ واحد، والفروعُ كذلك: من غيّر سعرَ نوعٍ أو اسمَ فرعٍ يكتبها كلَّها، ومعها كمّياتُ لحظة الفتح — فيعود إلى
 * البيع ما سُلّم أثناء الكتابة. ⇒ يُمرَّر بها طرفا المقارنة معاً: العرضُ الجديد، والعرضُ كما فُتح. فما لم يلمسه التاجرُ يتطابق
 * فيهما ولا يُكتب، وما لمس جارَه يُكتب معه بعدده الآن.
 *
 * 🔴 ويُحسب لكلّ خانةٍ **ما يُباع منها** أوّلاً: عددُ التاجر ناقصُ المحجوز على رفّها. ثمّ يُضاف إليه ما ستطرحه القاعدةُ من تلك
 *    الخانة (`tr_stock_declare` ← `taki_open_holds`: بمعرّف المكان والنوع)، فيصير بعد طرحها كما أردناه. والعددان واحدٌ في
 *    الغالب، ويفترقان حين يُبدَّل المكانُ الرئيسيّ، أو يُضاف فرعٌ أو يُزال، أو يُحذف نوع، أو يكون العرضُ بلا سقف (لا تطرح منه
 *    القاعدةُ شيئاً) — وكانت القطعةُ المحجوزةُ تُطرح فيها مرّتين أو لا تُطرح. والمجاميعُ ممّا يُباع من أجزائها.
 * 🪤 وقطعٌ حُجزت قبل أن يصير للعرض أنواع (`untyped`) تُطرح من مجموعه، لا من نوع.
 * 🪤 وما بقي في مكانٍ واحد يُطرح منه كلُّ محجوز العرض، ولو حُجز في فرعٍ أُزيل: ما أُلغي منه تعيده القاعدةُ إلى كمّية العرض، فمن لم
 *    يطرحه عُرض بعد الإلغاء أكثرَ ممّا عنده. ويُقال ذلك للتاجر قبل الحفظ (`heldAway`).
 */
export const withLiveStock = (deal: Deal, was: Deal, live: Deal | null | undefined, holds: OpenHold[]): Deal => {
    if (!live) return deal;
    const open = deal.quantity === 'unlimited';
    const count = (list: OpenHold[], type?: string) => sum(list.map((h) => (type === undefined ? h.n : h.types[type] ?? 0)));
    const held = (place?: string, type?: string) => count(place === undefined ? holds : holds.filter((h) => h.place === place), type);
    /** ما يُكتب في خانةٍ ليبقى `free` للبيع منها. */
    const write = (free: number, place?: string, type?: string) => Math.max(0, free + (open ? 0 : held(place, type)));
    /** حجوزاتٌ قطعُها على الرفّ `from`، وهو بعد التعديل للمكان `to` (بلا قيمة: للعرض كلِّه، فعليه محجوزُه كلُّه). */
    const onShelf = (from: Shelf | undefined, to: string | undefined, own?: string) => (to === undefined ? holds : holds.filter((h) => (
        !from ? to !== 'primary' && h.place === to                  // ومحجوزُ `primary` لمن كان الرئيسيَّ قبله
            : from.place !== undefined ? h.place === from.place || h.place === own || (h.place === null && from.place === 'primary')
                : !deal.locations!.some((l) => l.id !== 'primary' && l.id !== to && l.id === h.place))));    // كان في مكانٍ واحد: كلُّها، إلّا ما لفرعٍ عاد
    /** ما يُباع من خانة. وما لم يلمسه التاجرُ فالباقي منها الآن. (وقد ينزل عن الصفر: أنقص التاجرُ عددَه عمّا حُجز.) */
    const free = (mine: number, opened: number | undefined, from: Shelf | undefined, to: string | undefined, type?: string, own?: string): number => {
        const list = onShelf(from, to, own), taken = count(list, type);
        const [full, rest] = type === undefined ? [from?.onHand, from?.quantity] : [from?.variantOnHand?.[type], from?.variantQtys?.[type]];
        // وحجزٌ أُخذ والعرضُ في مكانٍ واحد خرجت قطعتُه من كامل الرئيسيّ يوم صار له مكانٌ ثانٍ، ولا يعرف ذلك عددٌ كتبه التاجر
        const out = from?.place === 'primary' ? count(list.filter((h) => h.place === null), type) : 0;
        if (from && mine === opened && (full ?? rest) !== undefined) return full === undefined ? rest! : full - taken + out;
        return mine - taken;
    };
    /** عرضٌ بلا سقف: لا تحسب القاعدةُ كاملَه، فيُكتب معه — وإلّا عرض النموذجُ ما بقي كأنّه كلُّ ما عند التاجر. */
    const full = <K extends string>(name: K, n: number, place?: string, type?: string) =>
        (open ? { [name]: Math.max(0, n) + held(place, type) } : {}) as Partial<Record<K, number>>;

    const spots: Pin[] = severalOf(deal) ? deal.locations! : [deal.mapLocation ?? null];
    /** [كما فُتح، كما هو الآن]: الرفُّ الذي منه عددُ هذا المكان. ومن صار الرئيسيَّ ولا عددَ له أخذ في النموذج عددَ من خرج، وعليه محجوزُه هو أيضاً. */
    const shelf = (spot: Parameters<typeof shelfOf>[1], count: (s: Shelf) => number | undefined): [Shelf?, Shelf?, string?] => {
        const own: [Shelf?, Shelf?] = [shelfOf(was, spot, spots), shelfOf(live, spot, spots)], lead = leftLead(was, spots);
        return spot.id === 'primary' && own[0] && count(own[0]) === undefined && lead && count(lead) !== undefined ? [lead, leftLead(live, spots), own[0].place] : own;
    };
    const byType: Record<string, number[]> = {}, byPlace: number[] = [];       // ما يُباع: لكلّ نوعٍ في أماكنه، ولكلّ مكان
    const locations = deal.locations?.map((l): DealLocation => {
        const cells = l.variantQtys && Object.entries(l.variantQtys).map(([id, n]): [string, number] => {
            const [before, from, own] = shelf(l, (s) => s.variantQtys?.[id]);
            return [id, free(n, before?.variantQtys?.[id], from, l.id, id, own)];
        });
        cells?.forEach(([id, n]) => { (byType[id] ||= []).push(Math.max(0, n)); });
        const counted = cells && { variantQtys: Object.fromEntries(cells.map(([id, n]) => [id, write(n, l.id, id)])),
            ...(open && { variantOnHand: Object.fromEntries(cells.map(([id, n]) => [id, Math.max(0, n) + held(l.id, id)])) }) };
        if (l.quantity === undefined) return { ...l, ...counted };
        const [before, from, own] = shelf(l, (s) => s.quantity);
        const left = cells?.length ? sum(cells.map(([, n]) => Math.max(0, n))) - untyped(onShelf(from, l.id, own)) : free(l.quantity, before?.quantity, from, l.id, undefined, own);
        byPlace.push(Math.max(0, left));
        const quantity = write(left, l.id);
        return { ...l, ...counted, quantity, ...full('onHand', left, l.id) };
    });

    // بقي مكانٌ واحد: كمّيةُ العرض كمّيةُ ذلك المكان. وإلّا فكمّيةُ العرض نفسِه — ولو صار له فرعٌ من جهازٍ آخر أثناء الكتابة.
    const main = { id: 'primary', ...(deal.mapLocation ?? {}) }, alone = !severalOf(deal) && severalOf(was) && was.locQtyMode === 'per_location';
    const all: [Shelf, Shelf] = [whole(was), whole(live)];
    /** الرفُّ الذي كان فيه عددُ `count`: مكانُه، إلّا كمّيةً واحدةً كانت لكلّ الأماكن فهي للعرض كلِّه. */
    const shelves = (count: (s: Shelf) => number | undefined): [Shelf, Shelf] => {
        const [before, now] = alone ? shelf(main, count) : [];
        return before && count(before) !== undefined ? [before, (severalOf(live) && now) || all[1]] : all;
    };
    const places = locations?.length ?? 0, left: number[] = [];
    const variants = deal.variants?.map((v) => {
        // 🪤 بلا الكامل القديم: به يبقى الصفُّ مطابقاً لنفسه حين يكتب التاجرُ عدداً يساوي المتاح (كاملُه 4 والمحجوز 1، وكتب 3)،
        //    فلا تراه القاعدةُ كتابةً ويضيع ما كتب.
        const { onHand: _old, ...row } = v;
        if (v.qty === undefined) return row;
        const cells = byType[v.id], [before, now] = shelves((s) => s.variantQtys?.[v.id]);
        const n = cells?.length === places && places > 1 ? sum(cells) : free(v.qty, before.variantQtys?.[v.id], now, undefined, v.id);
        left.push(Math.max(0, n));
        return { ...row, qty: write(n, undefined, v.id), ...full('onHand', n, undefined, v.id) };
    });
    const byParts = deal.locQtyMode === 'per_location' && places > 1 && byPlace.length === places ? sum(byPlace)
        : left.length && left.length === variants?.length ? sum(left) - untyped(holds) : undefined;
    const [before, now] = shelves((s) => s.quantity);
    const quantity = open ? deal.quantity : write(byParts ?? free(deal.quantity as number, before.quantity, now, undefined));
    // و`initialQuantity` كما كتبها: بها يُجدَّد العرضُ بضغطة.
    return { ...deal, locations, variants, quantity };
};
