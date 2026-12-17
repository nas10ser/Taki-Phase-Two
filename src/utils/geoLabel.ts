/**
 * geoLabel.ts — **اسمُ الموقع بلغةِ الواجهة** (v17.22)
 * ═══════════════════════════════════════════════════════════════════════════
 * بلاغُ ناصر (١٧ ديسمبر): «أسماءُ المدن في اللغة الإنجليزيّة بالعربي —
 * تأكّد أن كلَّ شيءٍ يُترجَم عدا ما لا يُترجَم كاسمِ منتجٍ أضافه التاجر».
 *
 * 🔴 **والسببُ أن العرضَ يحمل لقطةً عربيّةً مجمّدة.** `deals.locations` تخزّن
 *    `name` عربيّاً لحظةَ النشر (وهذا صحيحٌ ومقصود: الاسمُ وقتَ البيع لا
 *    يتغيّر بتعديلٍ لاحق)، فكان يُعرض كما هو في الواجهة الإنجليزيّة.
 *    لكنّ اللقطةَ تحمل معها **المعرّفات** (`locationId` · `city`)، والكتالوج
 *    يحمل الإنجليزيّة كاملةً — فيُحلّ الاسمُ منها عند العرض وحده.
 *
 * 🪤 **وما لا يُترجَم لا يُخترَع**: فرعٌ سمّاه التاجرُ باسمٍ من عنده يبقى كما
 *    كتبه. ولا نُترجم إلّا حين نملك مقابلاً **موثّقاً** في الكتالوج.
 * 🪤 واسمُ الفرع كثيراً ما يكون اسمَ مدينته («الدمام» · «الخبر») — فيُقارَن
 *    بالاسم العربيّ للمدينة، وعند التطابق تُستعمل إنجليزيّتُها الرسميّة.
 *    والمقارنةُ بعد تجريدِ «ال» والمسافات، فلا يُخطئها فرقُ تعريف.
 */
import { LOCATIONS, CITIES, geoName } from '../data/mock';

/** تجريدٌ خفيف: «الدمام» و«دمام» و«الدمّام» سواء. */
const norm = (s: string): string => String(s || '')
    .replace(/[ً-ْـ]/g, '')          // تشكيلٌ وتطويل
    .replace(/^ال/, '')
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();

export interface GeoSnapshot {
    name?: string | null;
    nameEn?: string | null;
    locationId?: string | null;
    city?: string | null;
}

/**
 * يُرجع اسمَ الموقع بلغةِ الواجهة، ويرتدّ إلى المخزَّن حين لا مقابلَ موثّقاً.
 */
export const locLabel = (l: GeoSnapshot | null | undefined, isRTL: boolean): string => {
    const stored = String(l?.name || '').trim();
    if (!l) return '';
    if (isRTL) return stored;

    // ① سوقٌ/مَعلمٌ من الكتالوج — أدقُّ مصدرٍ عندنا
    if (l.locationId) {
        const m = LOCATIONS.find(x => x.id === l.locationId);
        if (m?.nameEn) return geoName(m, 'en');
    }
    // ② إنجليزيّةٌ محفوظةٌ مع اللقطة نفسِها (فروعٌ كتبها التاجر بلغتين)
    const own = String(l.nameEn || '').trim();
    if (own) return own;
    // ③ فرعٌ اسمُه اسمُ مدينته
    if (l.city) {
        const c = CITIES.find(x => x.id === l.city);
        if (c?.nameEn && norm(c.name) === norm(stored)) return geoName(c, 'en');
    }
    // ④ ولا يُخترَع ما لا نملكه
    return stored;
};
