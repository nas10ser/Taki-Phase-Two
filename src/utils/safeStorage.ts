/**
 * safeStorage.ts — **التخزينُ المحلّيّ لا يرمي أبداً** (v17.06)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **وُلد من رفضِ أبل الثاني، ٨ ديسمبر ٢٠٢٦ — البند 2.1(a):**
 *    «the activity indicator spun indefinitely and content was not loaded»
 *
 * الفخُّ الذي كلّف رفضةً كاملة: **`localStorage` يرمي عند القراءة نفسِها**،
 * لا عند الكتابة فقط. فحين يُحجب التخزين (إعدادُ خصوصيّةٍ على الجهاز · حصّةٌ
 * ممتلئة · أصلٌ تعدّه WebKit معتماً) يرمي `getItem` بـ`SecurityError` —
 * وليس `null`. وأيُّ موضعٍ عارٍ في مسار الإقلاع يُسقط الوحدةَ كلَّها.
 *
 * ── القياسُ الذي أثبته ─────────────────────────────────────────────────────
 *    شُغِّلت حزمةُ الإنتاج على خادمٍ ثابت بعد تعطيل التخزين: **٢٦ محاولةَ
 *    وصولٍ** في أوّل إقلاع. خمسٌ وعشرون محروسة، و**واحدةٌ عارية**
 *    (`TAKI_VIEW_AS` في مُهيّئِ `useState`) أسقطت الشجرةَ إلى `ErrorBoundary`.
 *    ومثلُها عشرةُ مواضعَ أُخرى في `authService` و`storageService`.
 *
 * ── ولماذا مصدرٌ واحدٌ لا أحدَ عشرَ ترقيعاً ────────────────────────────────
 *    `try` حول كلّ نداءٍ على حدة ينجح اليوم ويُنسى غداً، ولا يمنعه شيء.
 *    هنا: الواجهةُ نفسُها لا تملك أن ترمي، و`scripts/check-boot-failopen.js`
 *    يرفض أيَّ مسٍّ عارٍ في مسار الإقلاع.
 *
 * 🪤 ولا يُخزَّن مرجعٌ إلى `window.localStorage` وقتَ تحميل الوحدة: القراءةُ
 *    نفسُها قد ترمي، فتموت الوحدةُ قبل أن تُستعمل — وهو العيبُ ذاته بثوبٍ آخر.
 */

/** هل التخزينُ متاحٌ أصلاً؟ يُقاس عند الحاجة، ولا يُفترض. */
function store(): Storage | null {
    try {
        const s = globalThis.localStorage;
        return s ?? null;
    } catch { return null; }
}

/** يُرجع القيمة، أو `null` إن تعذّر — ولا يرمي إطلاقاً. */
export function lsGet(key: string): string | null {
    try { return store()?.getItem(key) ?? null; } catch { return null; }
}

/** يكتب إن أمكن. يُرجع `true` حين تمّت الكتابةُ فعلاً. */
export function lsSet(key: string, value: string): boolean {
    try { store()?.setItem(key, value); return true; } catch { return false; }
}

/** يحذف إن أمكن. */
export function lsRemove(key: string): void {
    try { store()?.removeItem(key); } catch { /* تخزينٌ محجوب */ }
}

/** يمسح الكلَّ إن أمكن. */
export function lsClear(): void {
    try { store()?.clear(); } catch { /* تخزينٌ محجوب */ }
}

/**
 * أسماءُ المفاتيح المخزَّنة، أو مصفوفةٌ فارغةٌ إن تعذّر.
 * 🪤 و`Object.keys(localStorage)` ترمي هي أيضاً حين يُحجب التخزين — وليست
 *    `localStorage.getItem` وحدها. (أمسكها القياسُ في `authService`.)
 */
export function lsKeys(): string[] {
    try {
        const s = store();
        return s ? Object.keys(s) : [];
    } catch { return []; }
}

/** قراءةُ JSON محروسة: أيُّ عطبٍ (حجبٌ أو نصٌّ فاسد) يُعيد `null`. */
export function lsGetJson<T>(key: string): T | null {
    const raw = lsGet(key);
    if (!raw) return null;
    try { return JSON.parse(raw) as T; } catch { return null; }
}
