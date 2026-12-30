/**
 * v17.56 — إعادةُ ما تعذّر بعد `ms`، ولا تقع والصفحةُ مخفيّة: تنتظر حتى يراها صاحبُها.
 * 🪤 كان لسانٌ متروكٌ في الخلفية يُعيد أسئلتَه كلَّ دقيقةٍ طولَ انقطاع الخادم، ولا أحد ينظر إلى جوابها.
 * تُعيد دالّةَ الإلغاء.
 */
export const retryWhenSeen = (run: () => void, ms: number): (() => void) => {
    const look = () => { if (document.visibilityState === 'hidden') return; stop(); run(); };
    const t = setTimeout(() => {
        if (document.visibilityState === 'hidden') document.addEventListener('visibilitychange', look); else run();
    }, ms);
    const stop = () => { clearTimeout(t); document.removeEventListener('visibilitychange', look); };
    return stop;
};
