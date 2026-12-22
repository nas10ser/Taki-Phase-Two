/**
 * useStoreTaxFields — حقلا الضريبة في محرّر صفحة المتجر (v17.32، خرج من `StoreDetails.tsx`)
 * ═══════════════════════════════════════════════════════════════════════════
 * • الرقمُ الضريبيّ (v13.35): وجودُه يحوّل سندَ طلبات التاجر المطبوع إلى «فاتورة ضريبية مبسطة» بـQR.
 * • السجلُّ التجاريّ (v13.37): يظهر على الفاتورة القياسية التي يستلمها التاجرُ منّا — **للعرض وحده**:
 *   يُعتمد من طلب التوثيق، والقاعدةُ ترفض كتابتَه من المحرّر (`taki_guard_store_cr`).
 *
 * 🔴 v17.32 — الرقمُ الضريبيّ يُكتب إن غيّره التاجرُ عمّا فُتح به المحرّر (`base`)، لا في كلّ حفظ: كان كلُّ
 *    حفظٍ للمحرّر يكتبه، والفارغُ منه يُعلن «غيرَ مسجّل» عن تاجرٍ لم يُجب عن السؤال بعد. وما لم يُقرأ بعد أو
 *    تعذّرت قراءتُه (`base = null`) لا يُكتب، والحقلُ مقفلٌ حتى يُقرأ (`state`) — وإلّا دهست قراءةٌ متأخّرةٌ ما
 *    كتبه التاجر، أو كُتب الفراغُ الذي فُتح عليه الحقلُ فوق رقمه.
 * 🪤 وكلُّ فتحٍ للمحرّر قراءةٌ جديدة، وجوابُ قراءةٍ سبقتها لا يكتب شيئاً (`seq`): فتحٌ ثمّ إغلاقٌ ثمّ فتحٌ
 *    سريع كان سيُكمل بجواب الأولى إن وصل بعد الثانية.
 * 🪤 والحقلُ يُفرَّغ عند كلّ فتح: كان يعرض ما كُتب في فتحٍ سابقٍ ولم يُحفظ حتى تصل القراءة — وإن تعذّرت بقي
 *    ظاهراً بجوار «تعذّر تحميل رقمك الضريبي» كأنه الرقمُ المحفوظ.
 * الاختبار: `scripts/test-account-screens.js` ⑥ (بالتنفيذ، ومعه كسراتُه).
 */
import { useCallback, useRef, useState } from 'react';

type TaxLoad = 'loading' | 'ready' | 'failed';

export function useStoreTaxFields(storeId: string) {
    const [vat, setVat] = useState('');
    const [cr, setCr] = useState('');
    const [state, setState] = useState<TaxLoad>('loading');
    /** ما فُتح عليه الحقلُ الضريبيّ — `null` ما لم يُقرأ. */
    const base = useRef<string | null>(null);
    const seq = useRef(0);
    const load = useCallback(() => {
        const mine = ++seq.current;
        base.current = null;
        setVat(''); setCr('');
        setState('loading');
        import('../services/supabaseClient')
            .then(({ supabase }) => supabase.from('store_profiles').select('vat_number, cr_number').eq('store_id', storeId).maybeSingle())
            .then(({ data, error }) => {
                if (mine !== seq.current) return;
                if (error) { setState('failed'); return; }
                const row = data as { vat_number?: string | null; cr_number?: string | null } | null;
                const v = String(row?.vat_number || '');
                base.current = v;
                setVat(v);
                setCr(String(row?.cr_number || ''));
                setState('ready');
            }, () => { if (mine === seq.current) setState('failed'); });
    }, [storeId]);
    return { vat, setVat, cr, state, base, load };
}
