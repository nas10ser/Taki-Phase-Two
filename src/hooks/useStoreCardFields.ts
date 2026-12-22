/**
 * useStoreCardFields — نصّا بطاقة المتجر في محرّر صفحته: النبذةُ والعنوان (v17.32، خرج من `StoreDetails.tsx`)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 v17.32 (AUD-STORECARD-2) — كان كلُّ حفظٍ للمحرّر يُرسل النبذةَ والعنوانَ كما فُتح عليهما ولو لم يمسّهما التاجر.
 *    والعنوانُ لا يحمله الدليلُ العامّ: يصل في حمولة الصفحة (`taki_store_page`) وحدها، وكان الحقلُ يُفتح قبلها (وحين
 *    تتعذّر) على بديلٍ فارغ — فيمحو الحفظُ عنوانَ المنشأة (`taki_set_store_card`: الفراغُ NULL)، ومعه عنوانَ البائع في كلّ
 *    فاتورة طلبٍ بعده (`tr_af_order_invoice_draft` ينسخه). وكان يُعيد عنواناً قديماً فوق ما غيّره جهازٌ آخر.
 *    الآن كالرقم الضريبيّ ورقم التواصل:
 *    · يُرسل الحقلُ إن غيّره التاجرُ عمّا فُتح عليه (`args`)، وغيرُه `null` فتُبقي القاعدةُ عمودَه — ولا نداءَ إن لم يتغيّر شيء.
 *    · والعنوانُ ما لم يُعرف المحفوظُ (`stored.address === null`) مقفلٌ في الشاشة ولا يُرسل.
 *    · وما يصل بعد الفتح يملأ الحقلَ الذي لم يمسّه التاجرُ (هو وأساسَه)، ولا يمسّ ما كتبه.
 *    · وبعد الحفظ يُعكس صفُّ القاعدة كلُّه (`savedCard`) — هو المخزَّنُ بعد التطبيع — وإن لم تُعِده فما أُرسل وحده، مطبَّعاً كما تطبّعه.
 * الاختبار: `scripts/test-store-editor.js` (بالتنفيذ فوق `useStorePage.ts` الحقيقيّ، ومعه كسراتُه).
 */
import { useEffect, useRef, useState } from 'react';

/** ما يُرسل إلى `merchant_set_store_card` — `null`: لم يتغيّر فتُبقيه القاعدة. */
export interface StoreCardArgs { p_bio: string | null; p_address: string | null }
/** ما تعرضه الصفحةُ بعد الحفظ — الغائبُ لا يُمسّ. */
export interface StoreCardSaved { bio?: string; address?: string }

/**
 * v17.32 (AUD-TQ-3) — كـ`nullif(left(btrim(x), n), '')` في `taki_set_store_card` (والفراغُ هنا ''): فما يُعرض بلا صفٍّ عائدٍ هو ما خُزّن.
 * 🪤 `btrim` بلا وسيطٍ ثانٍ تقلّم المسافةَ وحدها — لا السطرَ الجديد ولا الجدولة — و`left` تعدّ المحارفَ لا وحداتِ UTF-16.
 */
export const cardText = (s: string, n: number): string => [...s.replace(/^ +| +$/g, '')].slice(0, n).join('');

/** v17.32 (AUD-TQ-3) — ما تعرضه الصفحةُ بعد حفظٍ ناجح: الصفُّ إن عاد (والعمودان منه، لا ما أُرسل)، وإلّا ما أُرسل وحده. */
export const savedCard = (row: { bio?: string | null; address?: string | null } | null, sent: StoreCardArgs): StoreCardSaved => (row
    ? { bio: row.bio ?? '', address: row.address ?? '' }
    : {
        ...(sent.p_bio !== null ? { bio: cardText(sent.p_bio, 500) } : {}),
        ...(sent.p_address !== null ? { address: cardText(sent.p_address, 300) } : {}),
    });

/**
 * `stored`: المحفوظُ كما تعرفه الصفحةُ الآن — والعنوانُ `null` ما لم يُعرف (قبل الحمولة، أو حين تتعذّر).
 * 🪤 والملءُ يجري والمحرّرُ مغلقٌ أيضاً: لا يُرى هناك، و`open` يبدأ من المحفوظ على كلّ حال — فشرطُ «مفتوح» لا يغيّر شيئاً.
 */
export function useStoreCardFields(stored: { bio: string; address: string | null }) {
    const [bio, setBio] = useState('');
    const [address, setAddress] = useState('');
    /** ما فُتح عليه كلُّ حقلٍ أو حُفظ فيه بعد الفتح — والعنوانُ `null` ما لم يُعرف. */
    const bioBase = useRef('');
    const addressBase = useRef<string | null>(null);
    /** الحقلُ وأساسُه معاً: ما يُعرض هو ما يُقارَن به، فلا يُعدّ ما لم يمسّه التاجرُ تغييراً. */
    const putBio = (v: string) => {
        bioBase.current = v;
        setBio(v);
    };
    const putAddress = (v: string | null) => {
        addressBase.current = v;
        setAddress(v ?? '');
    };
    const open = () => { putBio(stored.bio); putAddress(stored.address); };
    // ما يصل أو يتغيّر من المحفوظ يملأ الحقلَ الذي لم يمسّه التاجر (هو وأساسَه)، ولا يمسّ ما كتبه. والعنوانُ إن صار مجهولاً
    // (انتقالٌ إلى متجرٍ آخر) عاد حقلُه الذي لم يُمسّ مجهولاً، فلا يبقى فيه عنوانُ صفحةٍ سابقة.
    useEffect(() => {
        if (bio === bioBase.current) putBio(stored.bio);
        if (address === (addressBase.current ?? '')) putAddress(stored.address);
    }, [stored.bio, stored.address, bio, address]);
    /** `null`: لم يتغيّر شيءٌ فلا نداء. */
    const args = (): StoreCardArgs | null => {
        const p_bio = bio !== bioBase.current ? bio : null;
        const p_address = addressBase.current !== null && address !== addressBase.current ? address : null;
        return p_bio === null && p_address === null ? null : { p_bio, p_address };
    };
    /** حُفظ ما أُرسل فصار أساسَ حقله: لا يُعيده الحفظُ التالي، وما كُتب بعده أثناء الحفظ يبقى تغييراً. */
    const sent = (a: StoreCardArgs) => {
        if (a.p_bio !== null) bioBase.current = a.p_bio;
        if (a.p_address !== null) addressBase.current = a.p_address;
    };
    return { bio, setBio, address, setAddress, addressKnown: stored.address !== null, bioBase, open, args, sent };
}
