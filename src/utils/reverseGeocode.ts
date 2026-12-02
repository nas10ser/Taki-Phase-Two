/**
 * reverseGeocode — بابٌ واحدٌ للترميز العكسي، وإلى خادمنا وحده (v16.65)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 لا يُنادى أيُّ مضيفٍ خارجيّ من المتصفّح بعد اليوم: الطلبُ يذهب إلى
 *    `api.takisa.net/functions/v1/geo-reverse` (داخلَ `connect-src 'self'
 *    https://api.takisa.net` القائمة أصلاً)، وهو من يكلّم المزوّد.
 * 🪤 و`signal` مدعومٌ فعلاً في النسخة المثبَّتة — قِيس لا فُرض:
 *    `@supabase/functions-js` → `types.d.ts:115  signal?: AbortSignal;`
 *    (supabase-js 2.105.1). ولولاه لسقط حارسُ «الردُّ المتأخّر» في البطاقتين.
 * 🪤 و`null` تعني «لا جواب» (شبكة · سقف · مزوّد) — والمنادي يُبقي الحقلَ
 *    للمستخدم ولا يمنع الحفظ، كما كان بالضبط.
 */
import { supabase } from '../services/supabaseClient';

export interface RevAddress { details: string; city: string }

export const reverseGeocode = async (
    lat: number,
    lng: number,
    isRTL: boolean,
    signal?: AbortSignal,
): Promise<RevAddress | null> => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    try {
        const { data, error } = await supabase.functions.invoke('geo-reverse', {
            body: { lat, lng, lang: isRTL ? 'ar' : 'en' },
            signal,
        });
        if (error || !data || (data as any).ok !== true) return null;
        return {
            details: String((data as any).details || ''),
            city: String((data as any).city || ''),
        };
    } catch {
        return null;
    }
};
