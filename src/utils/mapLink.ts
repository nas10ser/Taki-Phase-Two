import { normalizeArabicNumerals } from './helpers';

/**
 * رابطُ خرائط قوقل ⇒ إحداثيّاتُ المكان (خرج من `SellerDashboard` في v17.54 بلا تغييرٍ في أنماطه).
 *
 * الرابطُ المختصر يفكّه خادمُنا وحده (`/api/resolve-map`: قائمةُ نطاقاتٍ وجلسةُ التاجر وعشرون نداءً في الساعة) — وكان
 * يُرسَل إلى سبعة وسطاء عامّين (v14.79). وما عجز عنه يبقى له اختيارُ المكان من الخريطة.
 */
export type LatLng = [number, number];

const PAIR = String.raw`(-?\d+\.\d+)\s*(?:,|%2C)\s*(-?\d+\.\d+)`;
const inSaudi = (lat: number, lng: number) => lat > 15 && lat < 33 && lng > 33 && lng < 56;
const pick = (lat: string, lng: string): LatLng | null => {
    const at: LatLng = [parseFloat(lat), parseFloat(lng)];
    return inSaudi(at[0], at[1]) ? at : null;
};

/** أوّلُ إحداثيّتين داخل السعوديّة في نصّ الرابط. */
export const coordsInText = (text: string): LatLng | null => {
    if (!text || text.length < 5) return null;
    let decoded = text;
    try { decoded = decodeURIComponent(text); } catch { /* نصٌّ غير مُرمَّز */ }
    const texts = [text, decoded];
    const all = (re: string): LatLng | null => {
        for (const s of texts) for (const m of s.matchAll(new RegExp(re, 'gi'))) { const at = pick(m[1], m[2]); if (at) return at; }
        return null;
    };
    const pin = (): LatLng | null => {
        const one = (re: RegExp) => (text.match(re) || decoded.match(re))?.[1];
        const lat = one(/!3d(-?\d+\.\d+)/), lng = one(/!(?:2d|4d)(-?\d+\.\d+)/);
        return lat && lng ? pick(lat, lng) : null;
    };
    return all(`@${PAIR}`)
        || all(`[?&](?:q|ll|query|center|markers|latlng|daddr|destination)=${PAIR}`)
        || pin()
        || all(PAIR);
};

/** «24.71, 46.67» مكتوبةً وحدها. ومن كتبها معكوسةً (كذلك يراها من يقرؤها في سطرٍ عربيّ) قُرئت كما قصد: المملكةُ لا تحتمل إلّا ترتيباً واحداً. */
export const typedCoords = (text: string): LatLng | null => {
    const m = text.match(/^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/);
    if (!m) return null;
    const at: LatLng = [parseFloat(m[1]), parseFloat(m[2])];
    if (inSaudi(at[1], at[0])) return [at[1], at[0]];
    return Math.abs(at[0]) <= 90 && Math.abs(at[1]) <= 180 ? at : null;
};

/** رابطٌ كتبه التاجرُ وتعذّرت قراءتُه: مكانُ العرض هو الدبّوس، ولا يُحفظ ذلك بلا كلمة (v17.54). */
export const unreadLinkAsk = (isRTL: boolean) => isRTL
    ? '📍 لم نستطع قراءة رابط الخريطة، فبقي مكان العرض حيث الدبوس على الخريطة.\n\n«موافق» يحفظه في هذا المكان، و«إلغاء» يعيدك لتحرّك الدبوس أو تلصق رابطاً آخر.'
    : '📍 We could not read the map link, so the offer stays where the pin is on the map.\n\nOK saves it there; Cancel takes you back to move the pin or paste another link.';

/** المكانُ الذي يشير إليه ما لصقه التاجر، أو `null` إن تعذّر. */
export const readMapLink = async (raw: string): Promise<LatLng | null> => {
    const link = normalizeArabicNumerals(raw.trim());
    const known = typedCoords(link) || coordsInText(link);
    if (known || !link.includes('http')) return known;
    // `AbortSignal.timeout` لا يعرفها آيفون قبل 16.4 فيبقى النداءُ بلا مهلة.
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 8000);
    try {
        const { supabase } = await import('../services/supabaseClient');
        const { data } = await supabase.auth.getSession();
        const jwt = data?.session?.access_token;
        const url = link.startsWith('http') ? link : `https://${link}`;
        const res = await fetch(`/api/resolve-map?url=${encodeURIComponent(url)}`, {
            headers: jwt ? { Authorization: `Bearer ${jwt}` } : undefined, signal: ac.signal,
        });
        if (!res.ok) return null;
        const d = await res.json();
        if (typeof d?.lat === 'number' && typeof d?.lng === 'number') return [d.lat, d.lng];
        return d?.url ? coordsInText(d.url) : null;
    } catch { return null; } finally { clearTimeout(timer); }
};
