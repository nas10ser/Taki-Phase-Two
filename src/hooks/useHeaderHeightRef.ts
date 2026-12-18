/**
 * useHeaderHeightRef — ارتفاعُ الرأس اللاصق في متغيّرٍ واحد (v17.30)
 * ═══════════════════════════════════════════════════════════════════════════
 * يُعيد `ref` يُوضع على الرأس، فيكتب ارتفاعَه (حدَّه الخارجيّ، بالحشو) في
 * `--taki-header-h` على `<html>`، ويُعيد كتابته كلّما تغيّر (خطٌّ يصل · تدوير
 * الجوّال · سطرٌ يلتفّ) ويمحوه حين يزول الرأس.
 *
 * 🔴 لماذا: ما يلصق **تحت** الرأس كان يُكتب برقمٍ ثابت — شريطُ التصنيفات في
 *    الرئيسيّة `top: 110` وشريطُ التحديد في «المشترين» `top: 60` — والرأسُ
 *    نفسُه ١٥٢–٢١٧ بكسل بحسب الجهاز والغلاف (قِيس). فيقف الشريطُ **تحت**
 *    الرأس ويُغطّى صفُّه الأوّل كلُّه حين يلصق، في كلّ جهاز. والارتفاعُ لا
 *    يُعرف في CSS (يتبع شريطَ الحالة والخطَّ وعرضَ الشاشة) — فيُقاس.
 * 🪤 `ref` بدالّة لا `useRef` + أثر: الصفحةُ قد تُرسم أوّلاً بلا رأس (شاشةُ
 *    دخولٍ أو انتظار — لوحةُ الإدارة تفعل) ثمّ يظهر الرأس؛ وأثرٌ يُنفَّذ مرّةً
 *    عند التركيب لا يراه أبداً. الدالّةُ تُنادى حين يُركَّب العنصرُ نفسُه
 *    وحين يزول — وقبل الرسم، فلا يومض الشريطُ في موضعه الخاطئ.
 * 🪤 ويُقاس **الحدُّ الخارجيّ** (`box: 'border-box'`): حشوُ الرأس العلويّ هو
 *    شريطُ الحالة نفسُه، وتغيّرُه (تدوير) لا يغيّر صندوقَ المحتوى فلا يُبلغ
 *    عنه المراقبُ الافتراضيّ.
 * 🪤 ويُقرَّب للأسفل: كسرُ بكسلٍ يُغطّيه الرأسُ أفضلُ من شقٍّ يظهر منه ما تحته.
 * 🪤 ولا يمحو رأسٌ يزول ما كتبه رأسٌ أحدثُ منه (`owner`).
 */
import { useCallback, useRef } from 'react';

export const HEADER_HEIGHT_VAR = '--taki-header-h';

let owner: HTMLElement | null = null;

const watch = (el: HTMLElement): (() => void) => {
    const root = document.documentElement;
    const write = (): void => {
        owner = el;
        root.style.setProperty(HEADER_HEIGHT_VAR, `${Math.floor(el.getBoundingClientRect().height)}px`);
    };
    write();
    let ro: ResizeObserver | null = null;
    try {
        ro = new ResizeObserver(write);
        ro.observe(el, { box: 'border-box' });
    } catch { ro = null; /* متصفّحٌ بلا مراقب: القيمةُ الأولى تكفي */ }
    return () => {
        ro?.disconnect();
        if (owner === el) {
            owner = null;
            root.style.removeProperty(HEADER_HEIGHT_VAR);
        }
    };
};

export const useHeaderHeightRef = (): ((el: HTMLElement | null) => void) => {
    const stop = useRef<(() => void) | null>(null);
    return useCallback((el: HTMLElement | null) => {
        stop.current?.();
        stop.current = el ? watch(el) : null;
    }, []);
};
