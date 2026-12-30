import { dealRepository } from '../repositories/dealRepository';
import { useState } from 'react';
import { useHistory } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { dealLocationCount, refreshDealLifespan, needsLifespanRefresh, fetchStoreMaxBranches, clearSoldOut } from '../utils/dealRenewal';
import { renewalStop } from '../utils/dealExpiryEdit';
import { dealOverCapText } from '../utils/locationCapText';

/**
 * أزرارُ عروض المتجر في «صفحتي» (تجديد · إيقاف/تفعيل · حذف) لصاحب المتجر.
 * v17.32 — خرجت من `StoreDetails` كما هي حين أوقفت السقّافةُ نموَّ الصفحة (١٥٠٠ سطر). والسقفُ وحالتُه
 * (`ownerMaxLocations`) يبقيان في الصفحة: بطاقةُ «المعروضة: x من y» تقرؤهما، والتفعيلُ هنا يُحدّثهما من القاعدة.
 */
export const useStoreDealActions = ({ ownerMaxLocations, setOwnerMaxLocations, setViewTab }: {
    ownerMaxLocations: number;
    setOwnerMaxLocations: (n: number) => void;
    setViewTab: (tab: 'active' | 'past') => void;
}) => {
    const history = useHistory();
    const { language, user, updateDeal, deleteDeal, customAlert, customConfirm } = useApp();
    const isRTL = language === 'ar';

    // v12.73 (تصويب طلب ناصر): نافذة التأكيد تبقى — وبعد «موافق» التنفيذ
    // فوري: بلا نافذة نجاح، الزر يعرض ⏳، والتبويب يتبدل تلقائياً.
    const [busyDealId, setBusyDealId] = useState<string | null>(null);

    /** v13.17/19 — العرض المتجاوز يُنقل لصفحة التعديل ليقرر التاجر بنفسه.
     *  v13.19: السقف يُقرأ **من القاعدة لحظة الضغط** — الاعتماد على الحالة
     *  (افتراضها ٣) كان يُسقط الاعتراض فترفض القاعدة وتتوالى ثلاث رسائل. */
    const prepareDealForActivation = async (
        deal: any,
        opts: { restoreQuantity: boolean }
    ): Promise<any | null> => {
        const count = dealLocationCount(deal);
        const liveMax = (user?.id ? await fetchStoreMaxBranches(user.id) : null) ?? ownerMaxLocations;
        if (liveMax !== ownerMaxLocations) setOwnerMaxLocations(liveMax);
        if (count > liveMax) {
            await customAlert(dealOverCapText(count, liveMax, 'opening', isRTL));
            history.push(`/seller?tab=form&edit=${deal.id}&origin=expired&source=store&told=1`);
            return null;
        }
        const stop = opts.restoreQuantity ? renewalStop(deal, isRTL, await dealRepository.heldIfOut(deal)) : null;
        if (stop) {
            await customAlert(stop);
            history.push(`/seller?tab=form&edit=${deal.id}&origin=expired&source=store&told=1`);
            return null;
        }
        let out = deal;
        if (opts.restoreQuantity || needsLifespanRefresh(out)) {
            out = refreshDealLifespan(out, opts.restoreQuantity);
        }
        return out;
    };

    const reActivateDeal = async (deal: any) => {
        if (busyDealId) return;
        const confirmed = await customConfirm(isRTL ? 'هل تريد تجديد هذا العرض ليعود للظهور في الصفحة الرئيسية؟' : 'Do you want to renew this deal to appear on the home page?');
        if (!confirmed) return;
        // v13.17 — مواءمة مع الباقة (قصّ المواقع الزائدة) + تجديد العمر والتاريخ
        const prepared = await prepareDealForActivation(deal, { restoreQuantity: true });
        if (!prepared) return;
        setBusyDealId(deal.id);
        try {
            // 🔴 v16.49 — نفسُ علاج لوحة التاجر: `deals.sold_out` عمودٌ ثالثٌ لا
            //    تكتبه حمولةُ الحفظ، و`isDealSoldOut` تقرؤه قبل الكمّية. (راجع
            //    `clearSoldOut` في `utils/dealRenewal.ts` للقصّة كاملةً.)
            await clearSoldOut(deal);
            const ok = await updateDeal({ ...prepared, status: 'active' }, deal, 'active');
            if (!ok) {
                // Renew REJECTED by the DB (almost always: the deal's old
                // location slot was deleted/changed and the location-cap
                // trigger refuses to re-activate it). v12.72: open the EDIT
                // FORM for this exact deal pre-filled (the deleted-location
                // banner there lets the seller re-pick with one tap) —
                // previously we dumped him on a blank dashboard form and it
                // read as «حذفت كل بيانات العرض».
                // v13.19 — `updateDeal` عرض السبب بالفعل، فلا نضيف رسالة ثانية:
                // ننقله مباشرة لنموذج التعديل (رسالة واحدة فقط — طلب ناصر).
                history.push(`/seller?tab=form&edit=${deal.id}&origin=expired&source=store&told=1`);
                return;
            }
            setViewTab('active');
        } finally {
            setBusyDealId(null);
        }
    };

    const togglePauseDeal = async (deal: any) => {
        if (busyDealId) return;
        const isCurrentlyPaused = deal.status === 'paused';
        const confirmed = await customConfirm(isCurrentlyPaused
            ? (isRTL ? 'هل تريد استئناف العرض ليعود نشطاً للمشترين؟' : 'Do you want to resume this deal and make it active for buyers?')
            : (isRTL ? 'هل تريد إيقاف العرض مؤقتاً؟ سينتقل للعروض السابقة ولن يراه المشترون.' : 'Do you want to pause this deal? It will move to previous deals and buyers won\'t see it.'));
        if (!confirmed) return;
        // v13.17 — الاستئناف يمرّ بنفس المواءمة (قصّ المواقع + تجديد العمر إن انتهى)
        let payload: any = deal;
        if (isCurrentlyPaused) {
            const prepared = await prepareDealForActivation(deal, { restoreQuantity: false });
            if (!prepared) return;
            payload = prepared;
        }
        setBusyDealId(deal.id);
        try {
            // v12.72 — الفشل يعرض سببه من updateDeal نفسه (كان يَعِد بالنجاح دائماً).
            const status = isCurrentlyPaused ? 'active' : 'paused';
            const ok = await updateDeal({ ...payload, status }, deal, status);
            if (!ok) {
                // v13.16 (طلب ناصر): «تفعيل» المرفوض بحد المواقع كان يقف عند
                // الرسالة — الآن ينقل التاجر لنموذج التعديل بكامل بيانات العرض
                // (مثل «تجديد») ليختار موقعاً متاحاً ويحفظ.
                // v13.19 — رسالة واحدة فقط: `updateDeal` شرح السبب، وننقله للتعديل.
                if (isCurrentlyPaused) {
                    history.push(`/seller?tab=form&edit=${deal.id}&origin=expired&source=store&told=1`);
                }
                return;
            }
            setViewTab(isCurrentlyPaused ? 'active' : 'past');
        } finally {
            setBusyDealId(null);
        }
    };

    const handleDeleteDeal = async (dealId: string) => {
        const confirmed = await customConfirm(isRTL ? 'هل تريد حذف هذا العرض نهائياً؟ لا يمكن التراجع عن هذه الخطوة.' : 'Are you sure you want to delete this deal permanently? This action cannot be undone.');
        if (confirmed) {
            await deleteDeal(dealId);
            customAlert(isRTL ? '🗑️ تم حذف العرض بنجاح' : '🗑️ Deal deleted successfully');
        }
    };

    return { busyDealId, reActivateDeal, togglePauseDeal, handleDeleteDeal };
};
