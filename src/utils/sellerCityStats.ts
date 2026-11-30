/**
 * sellerCityStats — تحويلُ مخرَج `seller_order_stats` إلى صفوفِ المدن (v16.60)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 أمرُ ناصر: «يحتاجها التاجر لتحليل السوق — كم باع من منتجٍ معيّن في مدينةٍ
 *    معيّنة». ولم يكن للمدن محورٌ واحدٌ في لوحة التاجر إطلاقاً، مع أن المدينة
 *    **مخزَّنةٌ أصلاً** في `deal_branches.city` و`deals.city` — فالناقصُ كان
 *    عرضاً لا بيانات. (الدالّةُ وُسِّعت في `JEDDAH_v16_60_seller_city_analytics`.)
 *
 * 🪤 ولماذا ملفٌّ مستقلّ لا منطقٌ داخل المكوّن: المكوّن يجلب بياناته في
 *    `useEffect`، و`renderToStaticMarkup` لا يُشغّل الآثار — فمنطقٌ داخلَه
 *    **لا يمكن قياسُه بالتنفيذ** في هذا المشروع (لا jsdom). ودالّةٌ خالصةٌ
 *    تُشغَّل على حمولةٍ حقيقيّةٍ من القاعدة فتصير النتيجةُ مقيسةً لا مُفترَضة.
 *
 * 🪤 والمقياسُ **وحداتٌ لا طلبات**: طلبٌ بعشر قطعٍ ليس كعشرة طلبات، وسؤالُ
 *    السوق «كم بِيع» لا «كم طلباً». والطلباتُ تبقى بجانبها لا بدلاً منها.
 */

export interface CityRow { label: string; value: number; orders: number; revenue: number }
export interface DealCityRow {
    deal: string; name: string; city: string; cityName: string; units: number; orders: number;
}

const num = (v: unknown): number => {
    const n = Number(v);
    // 🪤 `Number(null)` صفرٌ صالح و`Number(undefined)` ليس كذلك — والقاعدةُ قد
    //    تُعيد `null` لمجموعٍ فارغ، فالصفرُ هو الجواب الصحيح لا NaN.
    return Number.isFinite(n) ? n : 0;
};

/** صفوفُ «المبيعات حسب المدينة» — اسمٌ عربيٌّ إن وُجد، وإلّا اللصيقة. */
export const toCityRows = (stats: any): CityRow[] =>
    (Array.isArray(stats?.cities) ? stats.cities : []).map((c: any) => ({
        label: String(c?.name || c?.city || ''),
        value: num(c?.units),
        orders: num(c?.orders),
        revenue: num(c?.revenue),
    }));

/** صفوفُ «المنتج × المدينة». */
export const toDealCityRows = (stats: any): DealCityRow[] =>
    (Array.isArray(stats?.deal_cities) ? stats.deal_cities : []).map((r: any) => ({
        deal: String(r?.deal || ''),
        name: String(r?.name || ''),
        city: String(r?.city || ''),
        cityName: String(r?.cityName || r?.city || ''),
        units: num(r?.units),
        orders: num(r?.orders),
    }));

/**
 * مدنُ المرشِّح — **من النتيجة نفسِها** لا من قائمةٍ ثابتة.
 * 🪤 ولو بُنيت من جدول المدن كلِّه لعرض التاجرُ مدناً لم يبع فيها شيئاً،
 *    ولو بقيت مدينةٌ مختارةٌ بعد تغيير المدى لظهر جدولٌ فارغٌ بلا سبب ظاهر —
 *    ولذلك `isPickValid` تُستشار قبل الترشيح.
 */
export const cityTabsOf = (rows: DealCityRow[]): Array<{ id: string; name: string }> => {
    const seen = new Map<string, string>();
    for (const r of rows) if (r.city && !seen.has(r.city)) seen.set(r.city, r.cityName);
    return Array.from(seen, ([id, name]) => ({ id, name }));
};

export const isPickValid = (pick: string | null, tabs: Array<{ id: string }>): boolean =>
    pick !== null && tabs.some(c => c.id === pick);

/** الصفوفُ المعروضة: المدينةُ المختارة إن كانت ما زالت موجودة، وإلّا الكلّ. */
export const filterByCity = (rows: DealCityRow[], pick: string | null): DealCityRow[] =>
    isPickValid(pick, cityTabsOf(rows)) ? rows.filter(r => r.city === pick) : rows;
