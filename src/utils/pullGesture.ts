/**
 * pullGesture — إيماءةُ «اسحب إلى أسفل لتحديث الصفحة» (v17.56)
 * ═══════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر (٣٠ ديسمبر ٢٠٢٦): «أيُّ لمسةٍ للأسفل ولو بسيطةٍ جداً تحدّث الصفحة، فيعلق
 *    تحريكُ التصنيفات يميناً ويساراً». وقِيس بلمسٍ حقيقيّ على النسخة السابقة: سحبةٌ مائلةٌ
 *    على الشريط ⇒ **الشريطُ لم يتحرّك بكسلاً** ونزلت الصفحةُ ٣٣ وظهرت الدائرة؛ وحركةٌ أفقيّةٌ
 *    فيها نزولُ ١٤ بكسلاً تُظهر الدائرة؛ ونقرةٌ سريعةٌ إلى أسفل (عُشرُ ثانية) تُحدّث الصفحة.
 *    والسببُ أن القديمةَ كانت تقيس النزولَ وحده من أوّل بكسل، وتمنع تمريرَ المتصفّح
 *    (`preventDefault`) بعد ستّة بكسلات **مهما كان اتّجاهُ الحركة**.
 *
 * والقاعدةُ الآن، بالترتيب:
 *   ١) **الاتّجاهُ يُحكم عليه مرّةً واحدة** بعد أوّل `decide` بكسلات: نزولٌ واضحٌ (ضعفُ
 *      الحركة الجانبيّة على الأقلّ) أو لا شأنَ لنا باللمسة كلِّها — فيعمل فيها المتصفّحُ وحده.
 *   ٢) **ولمسةٌ بدأت على شريطٍ أو خريطةٍ أو قائمةٍ لها تمريرُها** ليست لنا أبداً (`owned`).
 *   ٣) `quiet`: نزولٌ لا يُرى له أثرٌ على الشاشة — لمسةٌ عابرةٌ لا تُظهر شيئاً.
 *   ٤) والتحديثُ يحتاج **المسافةَ والوقتَ معاً** (`full` و`hold`): إصبعٌ ينزل ويبقى ضاغطاً،
 *      كما طلب («إذا ضغط للأسفل مطوّلاً»). فالنقرةُ السريعةُ التي يعود بها الناسُ إلى أعلى
 *      الصفحة لا تُحدّثها. والوقتُ من أوّل النزول لا من أوّل اللمس: إصبعٌ استراح ثمّ نقر سريعاً ليس ضاغطاً.
 *   ٥) ومن رجع إلى حيث بدأ أو صعد فوقه فاللمسةُ للمتصفّح: كانت الصفحةُ تبقى واقفةً تحت من نزل قليلاً ثمّ صعد.
 *   ٦) ولمسةٌ قطعها الجهازُ (إشعارٌ · مركزُ التحكّم · إصبعٌ ثانية) لا تُحدّث شيئاً.
 *
 * 🪤 والملفُّ بلا صفحةٍ ولا React عمداً: القرارُ كلُّه هنا فيُجرَّب وحده بساعةٍ مصنوعة
 *    (`scripts/test-pull-refresh.js`)، و`PullToRefresh` ترسم وتسمع فقط.
 * 🪤 و`move` تقول هل يُمنع تمريرُ المتصفّح: يُمنع من لحظة الحكم بالنزول لا بعدها — آيفون
 *    يبدأ ارتدادَ الصفحة بعد ≈١٠ بكسلات، ولا يُوقَف بعد أن يبدأ.
 */

/** بكسلُ الإصبع (لا بكسلُ الرسم)، والمدّةُ بالمللي ثانية منذ أوّل النزول. */
export const PULL = { decide: 10, quiet: 40, full: 170, hold: 450 } as const;

export interface PullLook {
    /** ٠ = لا يُرى شيء، و١ = اكتملت المسافة. */
    progress: number;
    /** تركُ الإصبع الآن يُحدّث الصفحة. */
    ready: boolean;
}

export interface PullWorld {
    /** الصفحةُ في أعلاها، ولا نافذةَ مفتوحة، ولا تحديثَ جارٍ. */
    free: () => boolean;
    /** بدأت اللمسةُ على ما له تمريرُه (شريطٌ أفقيّ · خريطة · قائمةٌ داخليّة). */
    owned: (target: EventTarget | null) => boolean;
    draw: (look: PullLook) => void;
    refresh: () => void;
    now: () => number;
    later: (fn: () => void, ms: number) => unknown;
    forget: (id: unknown) => void;
}

const NOTHING: PullLook = { progress: 0, ready: false };

export const createPull = (w: PullWorld) => {
    let phase: 'idle' | 'watching' | 'pulling' = 'idle';
    let x0 = 0, y0 = 0, t0 = 0, down = 0;
    let target: EventTarget | null = null;
    let timer: unknown = null;
    let shown = false;

    const look = (): PullLook => {
        const progress = Math.max(0, Math.min(1, (down - PULL.quiet) / (PULL.full - PULL.quiet)));
        return { progress, ready: progress >= 1 && w.now() - t0 >= PULL.hold };
    };
    const paint = (v: PullLook): void => {
        // 🪤 لمسةٌ لم يظهر لها شيءٌ لا تُرسم أصلاً: لا كتابةَ على الصفحة في كلّ حركة إصبع.
        if (!shown && v.progress === 0) return;
        shown = v.progress > 0;
        w.draw(v);
    };
    const stopClock = (): void => { if (timer != null) { w.forget(timer); timer = null; } };
    const leave = (): void => {
        stopClock();
        phase = 'idle'; target = null; down = 0;
        paint(NOTHING);
    };

    return {
        /** وإصبعٌ ثانية تصل بدايةً جديدةً بإصبعين: تُلغي ما قبلها ولا تبدأ شيئاً. */
        start(x: number, y: number, fingers: number, on: EventTarget | null): void {
            leave();
            if (fingers !== 1 || !w.free()) return;
            phase = 'watching'; x0 = x; y0 = y; t0 = w.now(); target = on;
        },

        /** `true` ⇒ يُمنع تمريرُ المتصفّح لهذه الحركة. */
        move(x: number, y: number): boolean {
            if (phase === 'idle') return false;
            if (!w.free()) { leave(); return false; }
            const dx = Math.abs(x - x0), dy = y - y0;
            if (phase === 'watching') {
                if (Math.max(dx, Math.abs(dy)) < PULL.decide) return false;
                if (dy < dx * 2 || w.owned(target)) { leave(); return false; }
                phase = 'pulling'; t0 = w.now();
            } else if (dy <= 0 || dx > Math.max(dy, PULL.decide)) {
                // بدأ نازلاً ثمّ صعد أو انحرف: ليست سحبةَ تحديث، ولا تعود إليها هذه اللمسة.
                leave();
                return false;
            }
            down = dy;
            paint(look());
            // 🪤 إصبعٌ وصل ثمّ سكن لا تصل منه حركةٌ أخرى، فلا يُعرف أن وقتَه اكتمل ⇒ ساعةٌ تُعيد الرسم.
            stopClock();
            const left = PULL.hold - (w.now() - t0);
            if (down >= PULL.full && left > 0) timer = w.later(() => { timer = null; if (phase === 'pulling') paint(look()); }, left);
            return true;
        },

        end(): void {
            const go = phase === 'pulling' && look().ready && w.free();
            leave();
            if (go) w.refresh();
        },

        /** قطعها الجهازُ أو زالت الصفحة: لا تحديث. */
        cancel(): void { leave(); },
    };
};
