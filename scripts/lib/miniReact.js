/**
 * React مصغَّر لاختبارات الخطّافات بلا DOM (v17.32): خاناتٌ تبقى بين الرسمات، وآثارٌ تجري بعد الرسم إن تغيّرت
 * تبعيّاتُها — كما في React. يستعمله `test-profile-writes.js` و`test-follower-count.js` ليُشغّلا
 * `src/context/profileWrites.ts` نفسَه (نسخةٌ واحدة، فلا ينحرف اختبارٌ عن الآخر).
 * v17.36 — وكما في React: ضابطُ الحالة ثابتٌ بين الرسمات (فهو تبعيّةٌ لا تتغيّر)، وما يُعيده الأثرُ يُنادى قبل إعادته وعند
 * `unmount`. كان الأوّلُ يتجدّد كلَّ رسمةٍ فيُعاد كلُّ أثرٍ يعتمد عليه، والثاني يُهمَل فلا يُختبر تنظيف.
 */
const makeReact = () => {
    const slots = [];
    let i = 0;
    let effects = [];
    const sameDeps = (a, b) => !!a && !!b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
    const R = {
        render(fn) {
            i = 0; effects = [];
            const out = fn();
            const run = effects; effects = [];
            run.forEach((f) => f());
            return out;
        },
        useState(init) {
            const k = i++;
            if (!slots[k]) {
                const cell = { v: typeof init === 'function' ? init() : init };
                cell.set = (x) => { cell.v = typeof x === 'function' ? x(cell.v) : x; };
                slots[k] = cell;
            }
            return [slots[k].v, slots[k].set];
        },
        useRef(init) { const k = i++; if (!slots[k]) slots[k] = { current: init }; return slots[k]; },
        useCallback(fn, deps) {
            const k = i++;
            if (slots[k] && sameDeps(slots[k].deps, deps)) return slots[k].fn;
            slots[k] = { fn, deps };
            return fn;
        },
        useEffect(fn, deps) {
            const k = i++;
            if (slots[k] && sameDeps(slots[k].deps, deps)) return;
            const cell = { deps, stop: slots[k] && slots[k].stop };
            slots[k] = cell;
            effects.push(() => { if (typeof cell.stop === 'function') cell.stop(); cell.stop = fn(); });
        },
        unmount() { for (const s of slots) if (s && typeof s.stop === 'function') { const { stop } = s; s.stop = null; stop(); } },
    };
    return R;
};

module.exports = { makeReact };
