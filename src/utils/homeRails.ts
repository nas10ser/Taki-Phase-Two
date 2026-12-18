/**
 * رقاقتا «القسم» و«الفئة» على رفّي الرئيسية (v17.30)
 * ═══════════════════════════════════════════════════════════════════════════
 * بلاغُ ناصر (ثلاثُ لقطاتٍ من تطبيق آيفون، ١٨ ديسمبر ٢٠٢٦): «تأكّد من أن الفلاترَ
 * العلويّة تعمل مع وصل حديثاً، ينتهي قريباً، وكل العروض — أمّا الأكثر تداولاً فأبقِه».
 * الشبكةُ («كل العروض») كانت تتبع الرقاقتين لأنها تسأل `browse_deals` بهما؛ والرفّان
 * لا: يأتيان من `taki_home_payload`، ولا قسمَ فيها ولا فئة.
 *
 * ⇒ حين تُختار رقاقةٌ يُسأل `taki_home_rails` (هجرةُ v17.30) عن الرفّين بها، ومعنى
 *    الرقاقة هناك في `browse_deals` وحدها. وهذا الملفُّ ثلاثةُ أشياء صغيرةٍ نقيّة:
 *    ① متى تكون الرقاقةُ مرشِّحاً: «الكل» والفراغ ليسا مرشِّحاً (قاعدةُ `browse_deals`).
 *    ② «عرض المزيد» يحمل الرقاقتين إلى القائمة (`DealsList` تقرأ `cat` و`gender`).
 *    ③ ما يُعرض قبل وصول الجواب أو عند تعذّره: ما في الحمولة ممّا يطابق الرقاقة وحده.
 *       فلا يظهر تحت «مقاهي» عرضٌ ليس مقهىً لحظةً واحدة، ولا يختفي الرفُّ كلُّه لأن
 *       الشبكةَ تعثّرت أو لأن الهجرةَ لم تُشغَّل بعد على الخادم.
 *
 * 🪤 و③ مرآةُ شرط `browse_deals` — `(d.category = %L OR d.category = 'all')` ومثلُه
 *    للفئة — على العرض **كما يصل الواجهة**: `mapRowToDeal` تقرأ الفئةَ الغائبة «الكل»
 *    (`gender || 'all'`). فهو احتياطٌ صادقٌ لما تعرفه الصفحة، لا بديلٌ عن الخادم: لا
 *    يأتي بعرضٍ لم يُحمَّل، والخادمُ يملأ الرفَّ إلى سقفه حين يجيب.
 *    و`scripts/test-home-rails.js` يقارنه بالشرط المكتوب في الهجرة نفسِها.
 */
import type { Deal } from '../data/mock';

/** «الكل» والفراغ ليسا مرشِّحاً — نفسُ قاعدة `browse_deals`. */
export const railFilterValue = (v?: string | null): string | null =>
    v && v !== 'all' ? v : null;

export const railFilterOn = (category?: string | null, gender?: string | null): boolean =>
    railFilterValue(category) !== null || railFilterValue(gender) !== null;

/** يطابق العرضُ الرقاقتين؟ القيمةُ نفسُها أو «الكل» — في كلٍّ منهما. */
export const matchesRailFilter = (
    d: { category?: string | null; gender?: string | null },
    category?: string | null,
    gender?: string | null,
): boolean => {
    const c = railFilterValue(category);
    const g = railFilterValue(gender);
    return (!c || d.category === c || d.category === 'all')
        && (!g || d.gender === g || d.gender === 'all');
};

/** «عرض المزيد»: الوجهةُ نفسُها، ومعها الرقاقتان إن اختيرتا (وإلّا كما هي حرفاً). */
export const withRailFilter = (path: string, category?: string | null, gender?: string | null): string => {
    const c = railFilterValue(category);
    const g = railFilterValue(gender);
    if (!c && !g) return path;
    const at = path.indexOf('?');
    const qs = new URLSearchParams(at < 0 ? '' : path.slice(at + 1));
    if (c) qs.set('cat', c);
    if (g) qs.set('gender', g);
    return `${at < 0 ? path : path.slice(0, at)}?${qs.toString()}`;
};

/** جوابُ `taki_home_rails` موسوماً بالرقاقة والنطاق اللذين طُلب بهما. */
export interface RailsResult {
    key: string;
    fresh: Deal[];
    ending: Deal[];
}

/**
 * ما يُعرض في الرفّين:
 *   · بلا رقاقة ⇒ الحمولةُ كما هي (نداءٌ واحدٌ كما كانت الرئيسيةُ دائماً).
 *   · برقاقةٍ وجوابُها هي وصل ⇒ جوابُ `taki_home_rails`.
 *   · برقاقةٍ والجوابُ لم يصل أو تعذّر ⇒ ما في الحمولة ممّا يطابقها وحده (③ أعلاه).
 * و«الأكثر تداولاً» وغيرُه من الحمولة لا يُمسّ في أيّ حال (أمرُ ناصر).
 */
export const railsView = <P extends { fresh: Deal[]; ending: Deal[] }>(
    payload: P,
    key: string,
    category: string | null,
    gender: string | null,
    rails: RailsResult | null,
): P => {
    if (!key) return payload;
    if (rails && rails.key === key) return { ...payload, fresh: rails.fresh, ending: rails.ending };
    const keep = (d: Deal) => matchesRailFilter(d, category, gender);
    return { ...payload, fresh: payload.fresh.filter(keep), ending: payload.ending.filter(keep) };
};
