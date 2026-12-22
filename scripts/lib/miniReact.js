/**
 * React مصغَّر لاختبارات الخطّافات بلا DOM (v17.32): خاناتٌ تبقى بين الرسمات، وآثارٌ تجري بعد الرسم إن تغيّرت
 * تبعيّاتُها — كما في React. يستعمله `test-profile-writes.js` و`test-follower-count.js` ليُشغّلا
 * `src/context/profileWrites.ts` نفسَه (نسخةٌ واحدة، فلا ينحرف اختبارٌ عن الآخر).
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
            if (!slots[k]) slots[k] = { v: typeof init === 'function' ? init() : init };
            const s = slots[k];
            return [s.v, (x) => { s.v = typeof x === 'function' ? x(s.v) : x; }];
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
            slots[k] = { deps };
            effects.push(fn);
        },
    };
    return R;
};

module.exports = { makeReact };
