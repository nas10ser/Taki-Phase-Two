import { CONFIG } from '../config';

/**
 * favoritesStore — مفضلة الزائر (غير المسجَّل) · v14.63
 * ═══════════════════════════════════════════════════════════════════════════
 * المفتاح `taki_favorites` كان مُعلناً في `config.ts` منذ إصدارات **ولم
 * يُستعمل ولا مرّة**. الزائر الذي يعجبه عرضٌ قبل أن يسجّل كان لا يملك أي طريقة
 * لحفظه، فيفقده إن أغلق الصفحة.
 *
 * كل قراءة وكتابة ملفوفة بـtry: المتصفّح في الوضع الخاص أو الممتلئ الحصّة
 * يرمي عند الكتابة، ولا يجوز أن يُسقط ذلك زرّاً في الواجهة.
 */
const KEY = CONFIG.STORAGE_KEYS.FAVORITES;
/** ما حفظه الزائرُ ثمّ دخل بحسابه ولم يصل الخادمَ بعد: `{ الحساب: [العروض] }`. */
const OWED = KEY + '_owed';

const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : []);
/** ذاكرةُ الجهاز ممتلئة: ما لم يُكتب فيها يبقى هنا حتى يصل الخادم. */
let unsaved: Record<string, unknown> | null = null;
const owedAll = (): Record<string, unknown> => {
    if (unsaved) return unsaved;
    try { const v = JSON.parse(localStorage.getItem(OWED) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
};
const keepOwed = (uid: string, ids: string[]): void => {
    const { [uid]: _, ...others } = owedAll(), all = ids.length ? { ...others, [uid]: ids } : others;
    try { if (Object.keys(all).length) localStorage.setItem(OWED, JSON.stringify(all)); else localStorage.removeItem(OWED); unsaved = null; } catch { unsaved = all; }
};

export const guestFavorites = {
    read(): string[] {
        try {
            const raw = localStorage.getItem(KEY);
            return strings(raw ? JSON.parse(raw) : []);
        } catch { return []; }
    },
    write(ids: string[]): void {
        try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch { /* تجاهل */ }
    },
    clear(): void {
        try { localStorage.removeItem(KEY); } catch { /* تجاهل */ }
    },
    /** ما على الخادم أن يعرفه لهذا الحساب. */
    owed(uid: string): string[] { return strings(owedAll()[uid]); },
    /** دخل بهذا الحساب: ما حفظه زائراً صار له، قبل أن يُرسل (v17.54). 🪤 كان يبقى للزائر إن تعذّر إرسالُه، فيُكتب في حساب من يدخل بعده. */
    claim(uid: string): string[] {
        const mine = [...new Set([...guestFavorites.owed(uid), ...guestFavorites.read()])];
        if (mine.length) { keepOwed(uid, mine); guestFavorites.clear(); if (unsaved) keepOwed(uid, mine); }
        return mine;
    },
    /** وصلت الخادمَ، أو أزالها صاحبُها بيده: لا تُرسل ثانيةً. */
    settled(uid: string, ids: string[]): void {
        const owed = guestFavorites.owed(uid), left = owed.filter(x => !ids.includes(x));
        if (left.length !== owed.length) keepOwed(uid, left);
    },
};

export default guestFavorites;
