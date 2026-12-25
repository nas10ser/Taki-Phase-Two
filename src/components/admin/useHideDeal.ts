/**
 * useHideDeal — «أخفِ هذا العرض» بنافذةٍ واحدةٍ لكلّ شاشةٍ تعرض الزرّ (المخالفات · البلاغات).
 * تُرجع `true` حين أُخفي فعلاً.
 */
import { useApp } from '../../context/AppContext';
import { hiddenDealsRepository } from '../../repositories/hiddenDealsRepository';

const useHideDeal = (): ((dealId: string, name?: string) => Promise<boolean>) => {
    const { customAlert, customPrompt } = useApp();
    return async (dealId, name) => {
        const why = await customPrompt(
            `🚫 إخفاء ${name ? `«${name}»` : 'هذا العرض'}؟\n\nيختفي عن كل المشترين فوراً، وتبقى طلباته وفواتيره كما هي.\nيصل التاجر إشعار بالسبب ويُسجَّل في سجلّه.\n\nاكتب السبب:`, { confirmLabel: 'أخفِ العرض' });
        if (why == null) return false;
        const reason = String(why).trim();
        if (reason.length < 3) { await customAlert('⚠️ اكتب سبباً واضحاً — يصل التاجر.'); return false; }
        const r = await hiddenDealsRepository.hide(dealId, reason);
        await customAlert(r.ok ? '🚫 أُخفي العرض ووصل التاجر السبب.' : `❌ ${r.message}`);
        return r.ok;
    };
};

export default useHideDeal;
