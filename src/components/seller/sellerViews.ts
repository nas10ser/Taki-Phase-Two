/**
 * sellerViews — تبويباتُ لوحة التاجر وشارةُ شكاواه (v16.81)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **لماذا ملفٌّ ثالثٌ خفيف**: `MerchantComplaints` يُحمَّل كسولاً (تجاوز
 *    حزمةُ اللوحة ميزانيتَها بثلاثة كيلوبايت، ولا يُقسّم الحزمةَ إلّا
 *    `React.lazy`). ولو بقي الثابتُ والخطّافُ معه لجرَّت اللوحةُ الملفَّ
 *    كلَّه عند الإقلاع فبطل الكسل — وهو فخُّ «مكوّنٌ مركَّبٌ دائماً يُبطل
 *    الحملَ الكسول» بصيغةٍ أخرى: استيرادٌ ساكنٌ لأيّ رمزٍ في الوحدة يجرّها.
 */
import { useEffect, useState } from 'react';

/** v16.81 — تبويباتُ لوحة التاجر: مصدرٌ واحد. كانت القائمةُ مكرَّرةً ثلاثَ
 *  مرّات في `SellerDashboard` (النوع · فحصُ المسار · شريطُ الأزرار)، وأيُّ
 *  تبويبٍ جديد كان يحتاج تعديلَ الثلاثة — ونسيانُ واحدٍ يُنتج تبويباً لا
 *  يُفتح من الرابط أو لا يظهر. */
export const SELLER_VIEWS = ['form', 'products', 'orders', 'complaints', 'reviews', 'scanner', 'insights'] as const;
export type SellerView = typeof SELLER_VIEWS[number];

/**
 * useComplaintsBadge — كم شكوى تنتظر ردَّ التاجر.
 * 🪤 شارةٌ لا يُكتب عدُّها حقلٌ ميّت. تُجلب عند فتح اللوحة وعند كلّ عودةٍ إلى
 *    التبويب، فتنخفض بعد الردّ بلا إعادة تحميل.
 */
export const useComplaintsBadge = (deps: unknown): number => {
    const [pending, setPending] = useState(0);

    useEffect(() => {
        let alive = true;
        void (async () => {
            try {
                const { complaintRepository } = await import('../../repositories/complaintRepository');
                const rows = await complaintRepository.merchantInbox(50);
                if (alive) setPending(rows.filter(r => r.needs_reply).length);
            } catch { /* شبكةٌ منقطعة: الشارةُ تبقى على قيمتها لا تكذب */ }
        })();
        return () => { alive = false; };
    }, [deps]);

    return pending;
};
