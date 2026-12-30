#!/usr/bin/env node
/**
 * اختبارُ قفزة المسار المرشد (`src/utils/anchorJump.ts`) — **تنفيذيّ لا نصّيّ** (v17.25)
 *
 * يُترجَم الملفُّ الحقيقيُّ بـtsc ثمّ يُشغَّل على متصفّحٍ وهميٍّ بساعةٍ يدويّة، فما
 * يُقاس هو الكودُ الذي يُشحن. والعيوبُ التي يحرسها **قِيست** في النسخة المبنيّة
 * (Chromium · ٣٩٠×٨٤٤) قبل الإصلاح:
 *   ① تمريرةُ «إلى الأعلى» عند تبديل التبويب (v12.93) قطعت القفزة ⇒ من تبويب
 *      «الطلبات» بقيت بطاقةُ سياسة الاسترداد خارج الشاشة كلُّها.
 *   ② `block: 'center'` رمى عنوانَ بطاقةٍ طولُها ١٦١٦ بكسلاً ٣٧٤ بكسلاً فوق الحافّة.
 *   ③ والترويسةُ اللاصقة تغطّي ١٩٤ بكسلاً من أعلى الشاشة.
 * والعقد:
 *   ق١–ق٣ أعلى البطاقة تحت الترويسة **المقيسة** (طويلةً كانت أو قصيرة · شريطان
 *         متكدّسان · طبقةٌ منبثقةٌ ليست ترويسة).
 *   ق٤–ق٥ هدفٌ يتأخّر رسمُه يُنتظَر، وهدفٌ لا يُرسم أبداً ⇒ أعلى الصفحة مرّةً واحدة.
 *   ق٦–ق٧ يُعاد التصويب حين **يتحرّك الهدف** (بطاقةٌ كسولة فوقه) — لا حين يتحرّك
 *         التمرير وحده (قارئُ شاشةٍ يتنقّل لا يُصارَع)، ولا لارتعاشٍ دون ٤ بكسلات.
 *   ق٨–ق١١ تنتهي بلمسة المستخدم (أربعةُ أنواع) · بالإلغاء · بانقضاء النافذة ·
 *         باختفاء الهدف — وكلُّ نهايةٍ تُزيل المستمعات والمؤقّت وتُطفئ `anchorJumpLive`.
 *   ق١٢–ق١٤ القصُّ إلى حدود الصفحة · تقليلُ الحركة · قفزةٌ أحدث تتسلّم التمرير.
 *   ر١–ر٣ التوصيلةُ في لوحة التاجر: تمريرةُ v12.93 تسأل `anchorJumpLive()` **داخلَ
 *         ردّ النداء** · القفزةُ تُنهى بتنظيف التأثير · وكلُّ مِرساةٍ في المسار لها عنصر.
 * 🪤 وحارسُ الاكتمال: اختبارٌ يتعلّق يُفرغ حلقةَ الأحداث فيخرج Node **بصفر** (v17.25).
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-anchor-'));
try {
    execFileSync('npx', ['tsc', path.join(root, 'src/utils/anchorJump.ts'),
        '--outDir', out, '--module', 'commonjs', '--target', 'es2020', '--skipLibCheck'],
        { cwd: root, stdio: 'pipe' });
} catch (e) {
    console.error('✗ تعذّرت ترجمةُ anchorJump.ts:', String(e.stdout || e.message).slice(0, 400));
    process.exit(1);
}
const { jumpToAnchor, anchorJumpLive, isAnchorOnScreen } = require(path.join(out, 'anchorJump.js'));

let pass = 0;
let fail = 0;
let finished = false;
const check = (name, ok, detail) => {
    if (ok) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
};
process.on('beforeExit', () => {
    if (!finished) { console.error('✗ لم يكتمل الاختبار (وعدٌ عالق؟)'); process.exit(1); }
});

const GAP = 12;   // نفسُ فسحة الوحدة — الاختبارُ يقيس موضعَ العنوان لا الثابت

/**
 * متصفّحٌ وهميٌّ بقدر ما تلمسه الوحدة: ساعةٌ ومؤقّتاتٌ يدويّة · تمريرٌ يُسجَّل
 * ويُقصّ إلى حدود الصفحة · مستمعاتٌ بعلم `capture` (الإزالةُ تُطابقه كالمتصفّح) ·
 * ترويساتٌ لاصقة/ثابتة تُعاد من `elementFromPoint` عبر ابنٍ عاديّ (فالمشيُ إلى
 * الأب مُختبَر) · ومراسٍ بإحداثيّات الصفحة.
 */
function makeEnv({ vh = 844, vw = 390, docHeight = 6000, headers = [{ top: 0, height: 194, position: 'sticky' }], reduced = false } = {}) {
    let clock = 1000;
    let scrollY = 0;
    let nextId = 1;
    const timers = new Map();
    const listeners = [];
    const scrolls = [];
    const anchors = new Map();
    const html = { parentElement: null };
    const body = { parentElement: html };
    const content = { parentElement: body, position: 'static' };
    const layers = headers.map((h) => {
        const el = { parentElement: body, position: h.position,
            getBoundingClientRect: () => ({ top: h.top, bottom: h.top + h.height, height: h.height }) };
        return { h, el, child: { parentElement: el, position: 'static' } };
    });
    const env = {
        vh, vw, docHeight, scrolls, listeners, anchors,
        get scrollY() { return scrollY; },
        set scrollY(v) { scrollY = v; },
        pending: () => timers.size,
        advance(ms) {
            const end = clock + ms;
            for (;;) {
                let next = null;
                for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
                if (!next) break;
                timers.delete(next[0]);
                clock = next[1].at;
                next[1].fn();
            }
            clock = end;
        },
        dispatch(type) { for (const l of listeners.filter((x) => x.type === type)) l.fn({ type }); },
        /** موضعُ أعلى الهدف في الشاشة الآن. */
        topOf: (id) => anchors.get(id).docTop - scrollY,
    };
    const captureOf = (o) => (typeof o === 'boolean' ? o : !!(o && o.capture));
    globalThis.window = {
        get innerWidth() { return env.vw; },
        get innerHeight() { return env.vh; },
        get scrollY() { return scrollY; },
        scrollTo(o) {
            scrolls.push({ top: o.top, behavior: o.behavior });
            scrollY = Math.max(0, Math.min(Math.max(0, env.docHeight - env.vh), o.top));
        },
        setTimeout(fn, ms) { const id = nextId++; timers.set(id, { at: clock + ms, fn }); return id; },
        clearTimeout(id) { timers.delete(id); },
        addEventListener(type, fn, o) { listeners.push({ type, fn, capture: captureOf(o), passive: !!(o && o.passive) }); },
        removeEventListener(type, fn, o) {
            const i = listeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === captureOf(o));
            if (i >= 0) listeners.splice(i, 1);
        },
        matchMedia: (q) => ({ matches: reduced && /prefers-reduced-motion:\s*reduce/.test(q) }),
    };
    globalThis.document = {
        body,
        documentElement: { get scrollHeight() { return env.docHeight; } },
        getElementById(id) {
            const a = anchors.get(id);
            if (!a) return null;
            return { getBoundingClientRect: () => ({ top: a.docTop - scrollY, bottom: a.docTop - scrollY + a.height, height: a.height }) };
        },
        elementFromPoint(x, y) {
            if (y < 0 || y >= env.vh || x < 0 || x >= env.vw) return null;
            for (const l of [...layers].reverse()) {
                const r = l.el.getBoundingClientRect();
                if (y >= r.top && y < r.bottom) return l.child;
            }
            return content;
        },
    };
    globalThis.getComputedStyle = (n) => ({ position: n.position || 'static' });
    Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true, writable: true });
    return env;
}

/** نهايةٌ نظيفة: لا قفزةَ حيّة · لا مستمعات · لا مؤقّتات. */
const clean = (env) => !anchorJumpLive() && env.listeners.length === 0 && env.pending() === 0;

function run() {
    // ── ق١ بطاقةٌ أطولُ من الشاشة (سياسةُ الاسترداد): أعلاها تحت الترويسة ──
    console.log('ق١ بطاقةٌ طويلة');
    {
        const env = makeEnv();
        env.anchors.set('setup-refund', { docTop: 1800, height: 1616 });
        const stop = jumpToAnchor('setup-refund');
        check('ق١أ القفزةُ حيّةٌ فورَ بدئها ولا تمريرَ متزامن', anchorJumpLive() && env.scrolls.length === 0);
        env.advance(59);
        check('ق١ب لا تمريرَ قبل أن يرسم المتصفّحُ التبويب', env.scrolls.length === 0);
        env.advance(1);
        const t = env.topOf('setup-refund');
        check('ق١ج العنوانُ تحت الترويسة مباشرةً (لا فوق الحافّة ولا تحتها)',
            env.scrolls.length === 1 && t >= 194 && t <= 194 + GAP + 1, `أعلى البطاقة عند ${t} والترويسة ١٩٤`);
        check('ق١د تمريرٌ أملس', env.scrolls[0] && env.scrolls[0].behavior === 'smooth');
        env.advance(1000);
        check('ق١هـ هدفٌ ثابت ⇒ لا تمريرةَ ثانية', env.scrolls.length === 1, `${env.scrolls.length} تمريرات`);
        check('ق١و المستمعاتُ الأربعة بعلم capture وpassive (لا تحجب التمرير)',
            env.listeners.length === 4 && env.listeners.every((l) => l.capture && l.passive)
            && ['wheel', 'touchstart', 'pointerdown', 'keydown'].every((ty) => env.listeners.some((l) => l.type === ty)));
        stop();
        check('ق١ز الإنهاءُ نظيف', clean(env));
    }

    // ── ق٢ بطاقةٌ قصيرة: نفسُ القاعدة — أعلاها تحت الترويسة لا في الوسط ──
    console.log('ق٢ بطاقةٌ قصيرة');
    {
        const env = makeEnv();
        env.anchors.set('setup-vat', { docTop: 900, height: 300 });
        const stop = jumpToAnchor('setup-vat');
        env.advance(60);
        const t = env.topOf('setup-vat');
        check('ق٢ أعلاها تحت الترويسة', t >= 194 && t <= 194 + GAP + 1, `عند ${t}`);
        stop();
    }

    // ── ق٣ الترويسةُ تُقاس لا تُثبَّت ──
    console.log('ق٣ قياسُ الترويسة');
    {
        const cases = [
            { name: 'ق٣أ ترويسةٌ أقصر (١٢٠)', headers: [{ top: 0, height: 120, position: 'sticky' }], covered: 120 },
            { name: 'ق٣ب شريطان متكدّسان (١٩٤ لاصق + ٦٠ ثابت) ⇒ ٢٥٤', headers: [{ top: 0, height: 194, position: 'sticky' }, { top: 194, height: 60, position: 'fixed' }], covered: 254 },
            { name: 'ق٣ج طبقةٌ منبثقةٌ أطولُ من نصف الشاشة ليست ترويسة', headers: [{ top: 0, height: 700, position: 'fixed' }], covered: 0 },
            { name: 'ق٣د بلا ترويسة', headers: [], covered: 0 },
            { name: 'ق٣هـ عنصرٌ عاديّ في الأعلى (ليس لاصقاً) لا يُحسب', headers: [{ top: 0, height: 150, position: 'relative' }], covered: 0 },
        ];
        for (const c of cases) {
            const env = makeEnv({ headers: c.headers });
            env.anchors.set('setup-hours', { docTop: 2000, height: 947 });
            const stop = jumpToAnchor('setup-hours');
            env.advance(60);
            const t = env.topOf('setup-hours');
            check(c.name, t === c.covered + GAP, `أعلى البطاقة عند ${t} والمتوقّع ${c.covered + GAP}`);
            stop();
        }
    }

    // ── ق٤ هدفٌ يتأخّر رسمُه يُنتظَر ──
    console.log('ق٤ هدفٌ متأخّر');
    {
        const env = makeEnv();
        const stop = jumpToAnchor('setup-refund');
        env.advance(60 + 80 * 4);
        check('ق٤أ لا تمريرَ قبل وجود الهدف (لا قفزةَ إلى الأعلى قبل أوانها)', env.scrolls.length === 0, JSON.stringify(env.scrolls));
        env.anchors.set('setup-refund', { docTop: 1700, height: 1616 });
        env.advance(80);
        const t = env.topOf('setup-refund');
        check('ق٤ب يقفز إليه حين يظهر', env.scrolls.length === 1 && t === 194 + GAP, `عند ${t}`);
        stop();
    }

    // ── ق٥ هدفٌ لا يُرسم أبداً ⇒ أعلى الصفحة مرّةً واحدة (سلوكُ v14.69) ──
    console.log('ق٥ هدفٌ غائب');
    {
        const env = makeEnv();
        env.scrollY = 900;
        jumpToAnchor('setup-nowhere');
        env.advance(60 + 80 * 19 - 1);
        check('ق٥أ يُصبر عليه عشرين محاولة', env.scrolls.length === 0 && anchorJumpLive());
        env.advance(1);
        check('ق٥ب ثمّ أعلى الصفحة مرّةً واحدة', env.scrolls.length === 1 && env.scrolls[0].top === 0, JSON.stringify(env.scrolls));
        check('ق٥ج وتنتهي نظيفة', clean(env));
        env.advance(2000);
        check('ق٥د ولا شيء بعدها', env.scrolls.length === 1);
    }

    // ── ق٦ إعادةُ التصويب حين يتحرّك الهدف ──
    console.log('ق٦ إعادةُ التصويب');
    {
        const env = makeEnv();
        env.anchors.set('setup-refund', { docTop: 1800, height: 1616 });
        const stop = jumpToAnchor('setup-refund');
        env.advance(60);
        env.anchors.get('setup-refund').docTop += 947;   // وصلت بطاقةُ ساعات العمل فوقها
        env.advance(80);
        const t = env.topOf('setup-refund');
        check('ق٦أ بطاقةٌ كسولةٌ وصلت فوقه ⇒ يلحقه', env.scrolls.length === 2 && t === 194 + GAP, `${env.scrolls.length} تمريرات · عند ${t}`);
        env.anchors.get('setup-refund').docTop += 3;
        env.advance(80);
        check('ق٦ب تحرّكٌ دون ٤ بكسلات ⇒ لا ارتعاش', env.scrolls.length === 2, `${env.scrolls.length}`);
        env.anchors.get('setup-refund').docTop += 2;
        env.advance(80);
        check('ق٦ج وتراكمُه فوق ٤ ⇒ يلحقه', env.scrolls.length === 3, `${env.scrolls.length}`);
        stop();
    }

    // ── ق٧ تمريرٌ غريبٌ والهدفُ ثابت ⇒ يُحترم ──
    console.log('ق٧ لا مصارعة');
    {
        const env = makeEnv();
        env.anchors.set('setup-refund', { docTop: 1800, height: 1616 });
        const stop = jumpToAnchor('setup-refund');
        env.advance(60);
        env.scrollY = 300;                                // قارئُ شاشةٍ نقل التمرير
        env.advance(800);
        check('ق٧ التمريرُ وحده تحرّك ⇒ لا تمريرةَ تُعيده', env.scrolls.length === 1 && env.scrollY === 300, `${env.scrolls.length} · ${env.scrollY}`);
        stop();
    }

    // ── ق٨ لمسةُ المستخدم تُنهيها (أربعةُ أنواع) ──
    console.log('ق٨ لمسةُ المستخدم');
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
        const env = makeEnv();
        env.anchors.set('setup-refund', { docTop: 1800, height: 1616 });
        jumpToAnchor('setup-refund');
        env.advance(60);
        env.dispatch(type);
        const endedClean = clean(env);
        env.anchors.get('setup-refund').docTop += 500;
        env.advance(800);
        check(`ق٨ ${type} ⇒ تنتهي نظيفةً ولا تمرّر بعدها`, endedClean && env.scrolls.length === 1, `نظيفة=${endedClean} · ${env.scrolls.length} تمريرات`);
    }

    // ── ق٩ الإلغاءُ (تنظيفُ التأثير) ──
    console.log('ق٩ الإلغاء');
    {
        const env = makeEnv();
        env.anchors.set('setup-refund', { docTop: 1800, height: 1616 });
        const stop = jumpToAnchor('setup-refund');
        env.advance(60);
        stop();
        stop();                                            // مرّتان: لا ضرر
        const endedClean = clean(env);
        env.anchors.get('setup-refund').docTop += 500;
        env.advance(800);
        check('ق٩ الإلغاءُ نظيفٌ ولا تمريرَ بعده', endedClean && env.scrolls.length === 1);
    }

    // ── ق٩ب من غادر البطاقةَ لا تُنقَل صفحتُه إليها (v17.56) ──
    {
        const env = makeEnv(), at = (docTop, height) => { env.anchors.set('taki-verification', { docTop, height }); return isAnchorOnScreen('taki-verification'); };
        check('ق٩ب يظهر منها شيء', at(100, 300) && at(-250, 300) && at(env.vh - 5, 300) && at(-900, 3000));
        check('ق٩ج فوق الشاشة أو تحتها أو أُغلق تبويبُها', !at(-300, 300) && !at(env.vh, 300) && !isAnchorOnScreen('setup-nowhere'));
    }

    // ── ق١٠ نافذةُ المراقبة تنقضي ──
    console.log('ق١٠ انقضاءُ النافذة');
    {
        const env = makeEnv();
        env.anchors.set('setup-refund', { docTop: 1800, height: 1616 });
        jumpToAnchor('setup-refund');
        env.advance(60 + 5000 - 80);
        check('ق١٠أ حيّةٌ داخل النافذة', anchorJumpLive());
        env.advance(200);
        check('ق١٠ب ثمّ تنتهي نظيفة', clean(env));
        env.anchors.get('setup-refund').docTop += 500;
        env.advance(800);
        check('ق١٠ج ولا تمرّر بعدها', env.scrolls.length === 1);
    }

    // ── ق١١ اختفاءُ الهدف (تبدّل التبويب) ──
    console.log('ق١١ اختفاءُ الهدف');
    {
        const env = makeEnv();
        env.anchors.set('setup-refund', { docTop: 1800, height: 1616 });
        jumpToAnchor('setup-refund');
        env.advance(60);
        env.anchors.delete('setup-refund');
        env.advance(80);
        check('ق١١ تنتهي نظيفةً بلا قفزةٍ إلى الأعلى', clean(env) && env.scrolls.length === 1, JSON.stringify(env.scrolls));
    }

    // ── ق١٢ القصُّ إلى حدود الصفحة ──
    console.log('ق١٢ حدودُ الصفحة');
    {
        const env = makeEnv({ docHeight: 3000 });
        env.anchors.set('setup-dealform', { docTop: 2800, height: 900 });
        const stop = jumpToAnchor('setup-dealform');
        env.advance(60);
        check('ق١٢أ لا يتجاوز آخرَ الصفحة', env.scrolls.length === 1 && env.scrolls[0].top === 3000 - 844, JSON.stringify(env.scrolls));
        env.docHeight = 4000;                              // وصلت بطاقاتٌ تحته فطالت الصفحة
        env.advance(80);
        const t = env.topOf('setup-dealform');
        check('ق١٢ب طالت الصفحة ⇒ يكمل إلى العنوان', env.scrolls.length === 2 && t === 194 + GAP, `عند ${t}`);
        stop();
        const env2 = makeEnv();
        env2.anchors.set('setup-pay', { docTop: 100, height: 400 });
        const stop2 = jumpToAnchor('setup-pay');
        env2.advance(60);
        check('ق١٢ج ولا يطلب موضعاً سالباً', env2.scrolls.length === 1 && env2.scrolls[0].top === 0, JSON.stringify(env2.scrolls));
        stop2();
    }

    // ── ق١٣ تقليلُ الحركة ──
    console.log('ق١٣ تقليلُ الحركة');
    {
        const env = makeEnv({ reduced: true });
        env.anchors.set('setup-refund', { docTop: 1800, height: 1616 });
        const stop = jumpToAnchor('setup-refund');
        env.advance(60);
        check('ق١٣أ من طلب تقليلَ الحركة يقفز بلا انزلاق', env.scrolls[0] && env.scrolls[0].behavior === 'auto');
        stop();
        const env2 = makeEnv({ reduced: true });
        jumpToAnchor('setup-nowhere');
        env2.advance(60 + 80 * 19);
        check('ق١٣ب وكذا الارتدادُ إلى الأعلى', env2.scrolls[0] && env2.scrolls[0].behavior === 'auto');
    }

    // ── ق١٤ قفزةٌ أحدث تتسلّم التمرير ──
    console.log('ق١٤ قفزةٌ واحدة');
    {
        const env = makeEnv();
        env.anchors.set('setup-hours', { docTop: 1000, height: 947 });
        env.anchors.set('setup-refund', { docTop: 1960, height: 1616 });
        const stopA = jumpToAnchor('setup-hours');
        env.advance(60);
        const stopB = jumpToAnchor('setup-refund');
        check('ق١٤أ الأولى أُنهيت (أربعةُ مستمعات لا ثمانية)', env.listeners.length === 4, `${env.listeners.length}`);
        stopA();
        check('ق١٤ب إنهاءُ القديمة لا يُطفئ الحيّة', anchorJumpLive());
        env.advance(60);
        const t = env.topOf('setup-refund');
        check('ق١٤ج والجديدةُ وحدها تصوّب', env.scrolls.length === 2 && t === 194 + GAP, `${env.scrolls.length} · عند ${t}`);
        stopB();
        check('ق١٤د وتنتهي نظيفة', clean(env));
    }

    // ── ر١–ر٣ التوصيلة ──
    console.log('ر التوصيلةُ في لوحة التاجر');
    {
        const strip = (s) => s.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/\/\/[^\n]*/g, '');
        const dash = strip(fs.readFileSync(path.join(root, 'src/pages/SellerDashboard.tsx'), 'utf8'));
        const toTop = dash.match(/const toTop = \(\) => \{([\s\S]*?)\};\s*const raf = requestAnimationFrame\(toTop\)/);
        check('ر١ تمريرةُ v12.93 تسأل `anchorJumpLive()` داخل ردّ النداء قبل أن تمرّر',
            !!toTop && /^\s*if \(anchorJumpLive\(\) && view === 'form'\) return;/.test(toTop[1])
                && toTop[1].indexOf('anchorJumpLive') < toTop[1].indexOf('scrollTo'),
            toTop ? toTop[1].trim().slice(0, 120) : 'لم يُعثر على toTop');
        check('ر٢ القفزةُ تُبدأ في تأثيرٍ يُنهيها في تنظيفه',
            /useEffect\(\(\) => \(jump \? jumpToAnchor\(jump\.id\) : undefined\), \[jump\]\)/.test(dash));
        const anchorType = fs.readFileSync(path.join(root, 'src/components/seller/SetupPath.tsx'), 'utf8')
            .match(/export type SetupAnchor = ([^;]+);/);
        const anchorsInPath = anchorType ? [...anchorType[1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]) : [];
        const cards = fs.readFileSync(path.join(root, 'src/components/seller/SellerSetupCards.tsx'), 'utf8') + dash;
        const missing = anchorsInPath.filter((a) => a !== 'card')
            .map((a) => (a === 'deal' ? 'setup-dealform' : `setup-${a}`))
            .filter((id) => !cards.includes(`id="${id}"`));
        check('ر٣ كلُّ مِرساةٍ في المسار المرشد لها عنصرٌ يُقفز إليه',
            anchorsInPath.length >= 5 && missing.length === 0 && /setJump\(\{ id: a === 'deal' \? 'setup-dealform' : `setup-\$\{a\}` \}\)/.test(dash),
            missing.length ? `بلا عنصر: ${missing.join(' · ')}` : `مراسٍ: ${anchorsInPath.join(',')}`);
    }
}

try {
    run();
} catch (e) {
    fail++;
    console.log(`  ✗ انفجر الاختبار: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`);
}
finished = true;
fs.rmSync(out, { recursive: true, force: true });
console.log(`\n${fail ? '❌' : '✅'} قفزةُ المسار المرشد: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
