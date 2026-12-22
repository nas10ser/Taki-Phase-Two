/**
 * useStoredField — حقلٌ يُحرَّر فوق قيمةٍ محفوظة (v17.32)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 رقمُ التواصل في «حسابي» كان يُهيَّأ مرّةً عند أوّل رسم — وأوّلُ رسمٍ بعد إعادة التحميل يقع **قبل**
 *    وصول الحساب، فيبقى فارغاً و«حفظ» يكتب الفراغَ فوق رقم المتجر ويقول «تمّ».
 * القواعد:
 *   ① يتبع المحفوظَ ما لم يُكتب فيه (الحسابُ يصل بعد الرسم الأوّل، أو يتغيّر من جهازٍ آخر).
 *   ② ولا يدهس ما يُكتب: صفٌّ يصل أو صدى يتردّد أثناء الكتابة لا يمحو ما كتبه صاحبُه.
 *   ③ وبعد الحفظ (`saved`) يعود تابعاً للمحفوظ، وقيمتُه ما حُفظ.
 *   ④ وما كُتب لحسابٍ لا يبقى لغيره (`owner`): تبويبٌ آخر يخرج ويدخل بحسابٍ آخر فيتبدّل الحسابُ هنا في مكانه —
 *      فيعود الحقلُ تابعاً لمحفوظ الحساب الجديد، ولا يُحفظ فيه رقمٌ كُتب لمتجرٍ آخر (v17.32، STA-1).
 *   ⑤ وحفظٌ يعود بعد أن تبدّل الحساب لا يُكتب في حقل الحساب الجديد: `saved(v, owner)` يُرجع `false` ولا يمسّ
 *      الحقل إن لم يعد صاحبَه — وإلّا صار رقمُ المتجر الأوّل «محفوظَ» الثاني فيكتبه حفظُه التالي (SEG32-3).
 * يُختبر بالتنفيذ في `scripts/test-account-screens.js`.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export function useStoredField(stored: string, owner?: string | null): readonly [value: string, edit: (v: string) => void, saved: (v: string, forOwner?: string | null) => boolean] {
    const [value, setValue] = useState(stored);
    const edited = useRef(false);
    const lastOwner = useRef(owner);
    useEffect(() => {
        if (lastOwner.current !== owner) { lastOwner.current = owner; edited.current = false; }
        if (!edited.current) setValue(stored);
    }, [stored, owner]);
    const edit = useCallback((v: string) => { edited.current = true; setValue(v); }, []);
    const saved = useCallback((v: string, forOwner?: string | null) => {
        if (forOwner !== undefined && lastOwner.current !== forOwner) return false;
        edited.current = false; setValue(v); return true;
    }, []);
    return [value, edit, saved] as const;
}
