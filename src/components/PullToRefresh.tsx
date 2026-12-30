import React, { useEffect, useRef, useState } from 'react';
import { overlayOpen } from '../utils/overlay';
import { createPull, type PullLook } from '../utils/pullGesture';

/**
 * «اسحب إلى أسفل لتحديث الصفحة» — الرسمُ والسمع. والقرارُ كلُّه في `utils/pullGesture`
 * (ومعه السببُ والأرقام).
 *
 * v17.56 — أُعيد بناؤه بعد بلاغ ناصر:
 *  • **الصفحةُ لا تتحرّك.** كانت تنزل كلُّها مع الإصبع فينفصل الرأسُ عن أعلى الشاشة مع كلّ
 *    لمسة. والدائرةُ وحدها تنزل الآن من تحت الرأس، ولا تظهر إلا بعد نزولٍ مقصود.
 *  • **ولا رسمَ لـReact مع كلّ حركة إصبع**: كانت كلُّ حركةٍ تكتب حالةً وتفكّ المستمعين الأربعة
 *    وتُعيد ربطهم. والآن خاصّيّتان على عنصرٍ واحد (`--pull` و`data-ready`)، والباقي CSS.
 *  • **ومستمعُ الحركة الذي يُنتظر جوابُه يُربط في أعلى الصفحة وحده**: المتصفّحُ ينتظره قبل أن
 *    يبدأ أيَّ تمرير (`passive: false`)، فلا يُدفع هذا الثمنُ حيث لا سحبةَ أصلاً.
 *    🪤 ويُربط مع التمرير لا مع أوّل اللمس: مستمعٌ يُضاف أثناء اللمسة نفسِها لا يُحترم منعُه في WebKit.
 */
interface Props {
    onRefresh: () => Promise<unknown>;
    children: React.ReactNode;
    isRTL?: boolean;
}

const atTop = (): boolean => window.scrollY <= 0 && ((document.scrollingElement || document.documentElement)?.scrollTop ?? 0) <= 0;

/**
 * هل بدأت اللمسةُ على ما له تمريرُه؟ شريطٌ أفقيٌّ قصير (التصنيفات · المناطق) لا يُسحب منه
 * أبداً: الإصبعُ عليه تقصده. والشريطُ الطويل (بطاقاتُ العروض) يملأ أغلبَ الشاشة فيُسحب منه
 * إن كان النزولُ واضحاً — وحكمُ الاتّجاه يكفيه.
 */
const STRIP_MAX_HEIGHT = 120;
const owned = (target: EventTarget | null): boolean => {
    let el = target instanceof Element ? target : null;
    if (el?.closest('.leaflet-container, input[type="range"], textarea, [data-no-pull]')) return true;
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        const wide = el.scrollWidth > el.clientWidth + 1, tall = el.scrollHeight > el.clientHeight + 1;
        if (!wide && !tall) continue;
        const css = getComputedStyle(el);
        if (wide && /auto|scroll/.test(css.overflowX) && el.clientHeight <= STRIP_MAX_HEIGHT) return true;
        if (tall && el.scrollTop > 0 && /auto|scroll/.test(css.overflowY)) return true;
    }
    return false;
};

/** حدّا ظهور الدائرة بعد أن يُترك الإصبع: لا وميضَ على شبكةٍ سريعة، ولا دورانَ إلى الأبد على شبكةٍ ميتة (v12.06). */
const SPIN_MIN_MS = 500;
const SPIN_MAX_MS = 7000;

const PullToRefresh: React.FC<Props> = ({ onRefresh, children, isRTL = true }) => {
    const [refreshing, setRefreshing] = useState(false);
    const dot = useRef<HTMLDivElement>(null);
    const busy = useRef(false);
    const run = useRef(onRefresh);
    run.current = onRefresh;

    useEffect(() => {
        let alive = true;
        const draw = ({ progress, ready }: PullLook): void => {
            const el = dot.current;
            if (!el) return;
            el.style.setProperty('--pull', String(Math.round(progress * 100) / 100));
            if (ready) el.setAttribute('data-ready', ''); else el.removeAttribute('data-ready');
        };
        const refresh = async (): Promise<void> => {
            busy.current = true;
            setRefreshing(true);
            const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
            const done = Promise.resolve().then(() => run.current()).catch(() => { /* الصفحةُ تقول تعذّرَها بنفسها */ });
            await Promise.race([Promise.all([done, pause(SPIN_MIN_MS)]), pause(SPIN_MAX_MS)]);
            busy.current = false;
            if (alive) setRefreshing(false);
        };
        const pull = createPull({
            // 🪤 `overlayOpen`: نافذةٌ فوق الصفحة (القائمةُ الجانبيّة · ورقةُ حجز) تستقبل اللمسَ
            //    والمستمعون على `document` يسمعونه — فكانت السحبةُ عليها تحرّك ما خلفها.
            free: () => !busy.current && !overlayOpen() && atTop(),
            owned, draw,
            refresh: () => { void refresh(); },
            now: () => Date.now(),
            later: (fn, ms) => setTimeout(fn, ms),
            forget: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
        });

        const onStart = (e: TouchEvent): void => { const t = e.touches[0]; pull.start(t?.clientX ?? 0, t?.clientY ?? 0, e.touches.length, e.target);
            // 🪤 وما تحت الإصبع قد يُحذف وهو عليه (وصلت العروضُ مكان هيكلها): لا تصل نهايةُ لمسته إلى المستند، فتبقى الدائرةُ مرسومة.
            if (!listening) return;
            e.target?.addEventListener('touchend', onEnd, ONCE); e.target?.addEventListener('touchcancel', onCancel, ONCE);
        };
        // 🪤 وحركةٌ لا تُمنع (`cancelable` كاذبة) لا تُسقط السحبة: آيفون قد يبدأ ارتدادَ الصفحة قبل أن يُحكم على الاتّجاه، فتصير كلُّ حركاتها كذلك.
        const onMove = (e: TouchEvent): void => { const t = e.touches[0]; if (t && pull.move(t.clientX, t.clientY) && e.cancelable) e.preventDefault(); };
        const onEnd = (): void => pull.end();
        const onCancel = (): void => pull.cancel();
        const ONCE = { once: true, passive: true };

        let listening = false;
        const follow = (): void => {
            const want = atTop();
            if (want === listening) return;
            listening = want;
            if (want) document.addEventListener('touchmove', onMove, { passive: false });
            else { document.removeEventListener('touchmove', onMove); pull.cancel(); }
        };
        follow();
        window.addEventListener('scroll', follow, { passive: true });
        document.addEventListener('touchstart', onStart, { passive: true });
        document.addEventListener('touchend', onEnd, { passive: true });
        document.addEventListener('touchcancel', onCancel, { passive: true });
        return () => {
            alive = false;
            pull.cancel();
            window.removeEventListener('scroll', follow);
            document.removeEventListener('touchmove', onMove);
            document.removeEventListener('touchstart', onStart);
            document.removeEventListener('touchend', onEnd);
            document.removeEventListener('touchcancel', onCancel);
        };
    }, []);

    return (
        <>
            <div ref={dot} className={`taki-pull${refreshing ? ' is-refreshing' : ''}`} aria-hidden="true">
                <svg viewBox="0 0 44 44" width="44" height="44" fill="none">
                    <circle className="taki-pull-ring" cx="22" cy="22" r="16" pathLength={100} />
                    <path className="taki-pull-arrow" d="M22 15v14m-6-6 6 6 6-6" />
                </svg>
            </div>
            <span role="status" className="sr-only">{refreshing ? (isRTL ? 'جارٍ تحديث الصفحة' : 'Refreshing the page') : ''}</span>
            {children}
        </>
    );
};

export default PullToRefresh;
