#!/usr/bin/env node
/**
 * check-csp.js — حارس سياسة الأمان (v14.79)
 * ═══════════════════════════════════════════════════════════════════════════
 * ثلاثة أشياء يمنعها، وكلّها وقعت فعلاً في هذا المستودع:
 *
 *  ١) **نسخةٌ ثانية من السياسة.** كانت مكتوبةً بخطّ اليد في `index.html` وفي
 *     `vercel.json` معاً، وكلتاهما مُنفَّذة، فانحرفتا. المصدر الآن واحد
 *     (`vercel.json`) و`inject-csp.js` يحقنه في البناء — وهذا الفحص يرفض
 *     عودةَ سياسةٍ مكتوبةٍ يدوياً في `index.html`.
 *
 *  ٢) **عناوين تطويرٍ محلّي في سياسة الإنتاج.** `ws://127.0.0.1:*` و
 *     `ws://localhost:*` كانتا تُشحنان فعلاً.
 *
 *  ٣) **مضيفٌ مسموحٌ لا يستعمله أحد.** كل سطرٍ في `connect-src` بابٌ مفتوح:
 *     سبعة وسطاء عامّين كانوا مسموحين ويستقبلون روابط مواقع التجار.
 *     المضيف الذي لا يظهر في الكود يجب أن يخرج من السياسة.
 *
 * 🪤 والمقارنة تتجاهل **التعليقات**: بعد حذف الوسطاء بقيت أسماؤهم في تعليقٍ
 *    يشرح سبب الحذف، وفحصٌ ساذج كان سيعدّها «استعمالاً» فيُبقي الباب مفتوحاً.
 * 🪤 وبعض المضيفات تُستعمل **بلا أن يُذكر اسمها في الكود** (خطوط جوجل تجلب
 *    ملفّات الخطّ من `fonts.gstatic.com` بنفسها). لذلك قائمة استثناءٍ صريحة
 *    ومعلَّلة — لا تُوسَّع إلا بسبب مكتوب.
 *
 *  ٤) **نمطٌ على نطاقٍ يوزّع نطاقاتٍ فرعيّةً لمن طلب** (v15.79، S8-04). كانت
 *     السياسةُ تسمح بـ`https://*.supabase.co` و`wss://*.supabase.co`، وتسجيلُ
 *     مضيفٍ داخل ذلك النمط يأخذ دقيقتين ومشروعاً مجّانياً — أي أن السياسةَ،
 *     التي وظيفتُها منعُ البيانات من الخروج بعد تنفيذِ سكربتٍ على أصلنا،
 *     كانت تحمل نقطةَ تصريفٍ جاهزة. والفرقُ ليس في وجود النمط بل في **من
 *     يملك النطاقَ الأمّ**: `*.takisa.net` نطاقُنا لا يُنشئ فيه أحدٌ سجلّاً،
 *     و`*.supabase.co` بابٌ مفتوح. فقائمةُ المنع أدناه بالنطاقات الأمّ.
 *
 *  ٥) **انحرافُ مضيف قاعدة المعاينة**. المضيفُ مثبَّتٌ بعينه في ثلاثة مواضع
 *     (`vercel.json` · `scripts/inject-csp.js` · `scripts/preview-env.js`)،
 *     وتغييرُ واحدٍ منها بلا الآخرين يُنتج معاينةً محجوبةً بصمت. يُقارَن هنا.
 */

const fs = require('fs');
const path = require('path');
const { walk } = require('./lib/walk');

const root = path.resolve(__dirname, '..');
const problems = [];

// ── المصدر الوحيد ───────────────────────────────────────────────────────────
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));

/**
 * 🔴 v17.06 — **سياسةُ التطبيق هي سياسةُ القاعدة العامّة `/(.*)`، لا آخرُ ما
 *    يُصادَف.** كان هذا الملفُّ يأخذ **آخر** `Content-Security-Policy` في
 *    `vercel.json` ويُسمّيها «سياسةَ الإنتاج» — فلمّا احتاجت صفحةُ جسرِ
 *    التحقّق سياسةً خاصّةً بمسارها صار الحارسُ يقيس **الصفحةَ الخطأ**:
 *    اتّهم `frame-ancestors` فيها بأنها «عنوانُ تطويرٍ في سياسة الإنتاج»،
 *    وطالب سياسةَ صفحةٍ واحدةٍ بأن تحوي مضيفاتِ الموقع كلِّه.
 *    ⇒ **أُعيد تعريفُ ما يقيسه، ولم يُضعَّف**: القاعدةُ العامّة تُقاس كما
 *    كانت بالضبط، والسياساتُ الخاصّةُ بمسارٍ تُقاس بعقدها هي (أدناه).
 */
const GLOBAL_SOURCE = '/(.*)';
const perPath = [];          // { source, policy }
let policy = null;
for (const e of cfg.headers || []) {
    for (const h of e.headers || []) {
        if (String(h.key).toLowerCase() !== 'content-security-policy') continue;
        if (e.source === GLOBAL_SOURCE) policy = String(h.value);
        else perPath.push({ source: String(e.source), policy: String(h.value) });
    }
}
if (!policy) {
    console.error(`\n❌ لا توجد Content-Security-Policy على القاعدة العامّة «${GLOBAL_SOURCE}» في vercel.json.\n`);
    process.exit(1);
}

/**
 * ── سياساتٌ خاصّةٌ بمسارٍ واحد ────────────────────────────────────────────
 * كلُّ واحدةٍ **مُعلَنةٌ هنا بسببٍ مكتوب**، ولها عقدُها الخاصّ. ومسارٌ يحمل
 * سياسةً غيرَ مُعلَنةٍ هنا يُفشل البناء — فلا تتكاثر السياساتُ بصمت.
 */
const PER_PATH_ALLOWED = {
    '/turnstile-bridge.html':
        'جسرُ التحقّق لتطبيقَي المتجرين (v17.06): Turnstile يرفض المفتاحَ على مضيف ' +
        '`localhost` بـ110200 (قِيس)، فالودجت تُحمَّل في إطارٍ على نطاقنا. ' +
        'ويلزمها `frame-ancestors` يسمح بأصل التطبيق — والقاعدةُ العامّة `DENY`.',
    '/models/ocr/(.*)':
        'محرّكُ قراءة صورة السجل (v17.55): خيطُ عملٍ يأخذ سياستَه من ردّه، ويلزمه WebAssembly وحدَه. ' +
        'فيُؤذَن به لملفّات هذا المجلّد دون صفحات الموقع، ولا مصدرَ فيها إلّا موقعُنا.',
};
for (const { source, policy: pp } of perPath) {
    if (!PER_PATH_ALLOWED[source]) {
        problems.push(`سياسةُ أمانٍ على المسار «${source}» غيرُ مُعلَنةٍ في PER_PATH_ALLOWED — تُعلَن بسببٍ مكتوب أو تُحذف.`);
        continue;
    }
    // عقدُ السياسات الخاصّة: لا تنفيذَ نصّيّ، ولا تخفيفَ للسكربت، ولزومُ تقييدِ التأطير.
    if (/script-src[^;]*'unsafe-(eval|inline)'/.test(pp)) {
        problems.push(`«${source}»: تخفيفٌ في script-src — ممنوعٌ في أيّ سياسةٍ عندنا.`);
    }
    if (!/frame-ancestors/.test(pp)) {
        problems.push(`«${source}»: بلا frame-ancestors — ومسارٌ له سياسةٌ خاصّةٌ إنّما أُفرد لأجل التأطير.`);
    }
    // و`localhost` مسموحٌ هنا **في frame-ancestors وحدها**: أصلُ التطبيق محلّيٌّ
    // بطبيعته، أمّا في script/connect/frame-src فهو العيبُ الذي يحرسه الفحص ②.
    const nonAncestors = pp.replace(/frame-ancestors[^;]*/g, '');
    for (const m of nonAncestors.match(/\S*(?:localhost|127\.0\.0\.1)\S*/gi) || []) {
        problems.push(`«${source}»: عنوانُ تطويرٍ خارج frame-ancestors: ${m}`);
    }
}

// ── ١) لا نسخة ثانية ────────────────────────────────────────────────────────
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
if (/http-equiv=["']?Content-Security-Policy/i.test(indexHtml)) {
    problems.push(
        'index.html يحمل سياسة أمان مكتوبة يدوياً — وهذه نسخةٌ ثانية تنحرف عن vercel.json.\n' +
        '     السياسة تُكتب في vercel.json وحدها، و scripts/inject-csp.js يحقنها في البناء.'
    );
}

// ── ١ب) لا سكربتَ مضمَّناً في صفحةٍ ننشرها ─────────────────────────────────
// v17.37 — `script-src 'self'` تحجبه بلا رسالة على الشاشة: زرُّ «إعادة المحاولة» في شاشة الانقطاع لم يفعل شيئاً
// منذ v14.28 لأن معالجَه كان مضمَّناً.
const pages = ['index.html', ...require('./copy-static.js').REQUIRED_FILES.filter((f) => f.endsWith('.html'))];
for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    for (const [tag, attrs] of html.matchAll(/<script\b([^>]*)>/gi)) {
        if (/\bsrc=/i.test(attrs) || /type=["']?application\/ld\+json/i.test(attrs)) continue;
        problems.push(`${page}: سكربتٌ مضمَّن «${tag}» — السياسةُ تحجبه بصمت. انقله إلى ملفٍّ مستقلّ.`);
    }
    for (const [handler] of html.matchAll(/<[a-z][^>]*\son[a-z]+\s*=/gi)) {
        problems.push(`${page}: معالجٌ مضمَّن «${handler.slice(-24)}…» — السياسةُ تحجبه بصمت. اربطه في ملفٍّ مستقلّ.`);
    }
}

// ── ٢) لا عناوين تطوير في الإنتاج ───────────────────────────────────────────
for (const m of policy.match(/\S*(?:localhost|127\.0\.0\.1)\S*/gi) || []) {
    problems.push(`عنوان تطويرٍ محلّي في سياسة الإنتاج: ${m}`);
}
for (const m of policy.match(/\bws:\/\/\S+/gi) || []) {
    problems.push(`اتصال غير مشفّر (ws://) في سياسة الإنتاج: ${m}`);
}

// ── ٣) كل مضيفٍ مسموح يجب أن يُستعمل ────────────────────────────────────────
/**
 * مضيفات تُستعمل بلا ذكرٍ حرفيّ في الكود — ولكلٍّ سببٌ مكتوب.
 * لا يُضاف إليها شيء بلا سبب: هي الثقب الوحيد في هذا الفحص.
 */
const INDIRECT = {
    'fonts.gstatic.com': 'ملفّات الخطّ يطلبها ملفّ fonts.googleapis.com بنفسه، فلا يظهر اسمها في كودنا',
    // 🔴 كان هنا `*.supabase.co` بالعلّة نفسها — وهو نمطٌ يستطيع أيُّ إنسانٍ
    //    تسجيلَ مضيفٍ داخله، أي نقطةُ تصريفٍ مجّانيّة في سياسة الإنتاج (S8-04).
    //    حلَّ مكانَه المضيفُ **بعينه**، و`inject-csp.js` يُسقطه من النسخة
    //    المحقونة في كلّ بناءٍ غيرِ معاينة فيحجبه التقاطعُ في الإنتاج.
    'kbmqzxcjdankdgiovctm.supabase.co':
        'قاعدةُ المعاينة — يُحقَن اسمُها وقتَ البناء (scripts/preview-env.js) فلا يظهر في كود المتصفّح',
    '*.sentry.io': 'يُبنى العنوان داخل حزمة Sentry من الـDSN',
    'challenges.cloudflare.com': 'Turnstile يجلب موارده بنفسه بعد تحميل السكربت',
    'web.telegram.org': 'frame-ancestors — تيليجرام هو من يضع صفحتنا في إطاره (التطبيق المصغّر)، فلا نذكره نحن',
};

/**
 * نطاقاتٌ أمٌّ **توزّع نطاقاتٍ فرعيّةً لمن طلب**. نمطٌ على أيٍّ منها يعني
 * «اسمح لأيّ إنسان على الأرض»، فلا يجوز في أيّ توجيه.
 * 🪤 والمعيارُ مِلكيّةُ النطاق الأمّ لا شكلُ النمط: `*.takisa.net` نطاقُنا.
 */
const SELF_SERVICE_DOMAINS = [
    'supabase.co', 'supabase.in', 'vercel.app', 'netlify.app', 'pages.dev', 'workers.dev',
    'github.io', 'firebaseapp.com', 'web.app', 'herokuapp.com', 'ngrok.io', 'ngrok-free.app',
    'sslip.io', 'nip.io', 'r2.dev', 'amazonaws.com', 'blob.core.windows.net', 'trycloudflare.com',
];

/** ملفّات المصدر التي قد تحمل مضيفاً، بلا تعليقات. */
function sourceTextWithoutComments() {
    // 🪤 كان `git ls-files` — وهي تنفجر على Vercel (تبني بلا .git) فأسقطت
    //    نشرَتين. لا فحصَ في سلسلة البناء يفترض وجود git.
    const files = walk(root, [
        'src', 'api', 'shared', 'sw.js', 'index.html', 'manifest.webmanifest', 'public',
    ], /\.(ts|tsx|js|jsx|css|html|json|webmanifest)$/);

    let out = '';
    for (const f of files) {
        let t;
        try { t = fs.readFileSync(path.join(root, f), 'utf8'); } catch { continue; }
        // تُزال التعليقات: /* … */ و // … و <!-- … -->
        t = t.replace(/\/\*[\s\S]*?\*\//g, ' ')
             .replace(/<!--[\s\S]*?-->/g, ' ')
             .replace(/(^|[^:])\/\/.*$/gm, '$1 ');
        out += '\n' + t;
    }
    return out;
}

const src = sourceTextWithoutComments();

const hosts = new Set();
for (const tok of policy.split(/[\s;]+/)) {
    const m = /^(?:https?|wss?):\/\/(.+)$/.exec(tok);
    if (m) hosts.add(m[1].replace(/\/$/, ''));
}

const unused = [];
for (const h of hosts) {
    if (INDIRECT[h]) continue;
    // `*.example.com` ⇐ يُطابَق بالجذر
    const needle = h.startsWith('*.') ? h.slice(2) : h;
    if (!src.includes(needle)) unused.push(h);
}
for (const h of unused) {
    problems.push(
        `المضيف «${h}» مسموحٌ في السياسة ولا يظهر في الكود إطلاقاً (خارج التعليقات).\n` +
        '     إمّا يُحذف من vercel.json، أو يُضاف إلى INDIRECT في هذا الملفّ **بسببٍ مكتوب**.'
    );
}

// ── ٤) لا نمطَ على نطاقٍ يوزّع نطاقاتٍ فرعيّةً لمن طلب ──────────────────────
for (const h of hosts) {
    if (!h.startsWith('*.')) continue;
    const base = h.slice(2).toLowerCase();
    const hit = SELF_SERVICE_DOMAINS.find((d) => base === d || base.endsWith('.' + d));
    if (hit) {
        problems.push(
            `نمطٌ على نطاقٍ مفتوحٍ للتسجيل: «${h}» — أيُّ إنسانٍ يسجّل مضيفاً داخل «${hit}»\n` +
            '     فيصير مسموحاً في سياستنا، أي نقطةُ تصريفِ بياناتٍ جاهزة.\n' +
            '     يُستبدل بالمضيف **بعينه**، لا بنمطٍ على نطاقٍ لا نملكه.'
        );
    }
}

// ── ٥) مضيفُ قاعدة المعاينة: قيمةٌ واحدةٌ في ثلاثة مواضع ────────────────────
/** يقرأ ملفّ سكربتٍ بلا تعليقاته — فلا يُمسك الحارسُ تعليقاً يسمّي ما يحرسه. */
function scriptBody(rel) {
    let t;
    try { t = fs.readFileSync(path.join(root, rel), 'utf8'); } catch { return null; }
    return t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/.*$/gm, '$1 ');
}

const injectBody = scriptBody('scripts/inject-csp.js');
const previewBody = scriptBody('scripts/preview-env.js');
if (!injectBody || !previewBody) {
    problems.push('لم أجد scripts/inject-csp.js أو scripts/preview-env.js — ولا يُحكم على سياسةٍ بلا حاقنها.');
} else {
    const pinned = (/PREVIEW_DB_HOST\s*=\s*['"]([^'"]+)['"]/.exec(injectBody) || [])[1] || null;
    const fromEnv = (/SUPABASE_URL:\s*['"]https:\/\/([^/'"]+)/.exec(previewBody) || [])[1] || null;
    if (!pinned) {
        problems.push('scripts/inject-csp.js لا يُثبّت PREVIEW_DB_HOST — فمضيفُ المعاينة لا يُسقَط من بناء الإنتاج.');
    } else if (!fromEnv) {
        problems.push('scripts/preview-env.js لا يحمل SUPABASE_URL بصيغةٍ تُقرأ — تعذّرت مقارنةُ مضيف المعاينة.');
    } else if (pinned !== fromEnv) {
        problems.push(
            `مضيفُ قاعدة المعاينة منحرف: inject-csp.js يقول «${pinned}» و preview-env.js يقول «${fromEnv}».\n` +
            '     الانحرافُ هنا يُنتج معاينةً محجوبةً بصمت — لا خطأً ظاهراً.'
        );
    } else if (!hosts.has(pinned)) {
        problems.push(
            `مضيفُ قاعدة المعاينة «${pinned}» غائبٌ عن سياسة vercel.json — فالمعاينةُ ستُحجب،\n` +
            '     لأن الترويسةَ واحدةٌ للبيئتين والمتصفّحُ ينفّذ تقاطعَ السياسات لا اتّحادَها.'
        );
    }
}

if (problems.length) {
    console.error('\n❌ البناء متوقّف: سياسة الأمان\n');
    for (const p of problems) console.error('   • ' + p);
    console.error('');
    process.exit(1);
}

console.log(`✅ سياسة الأمان: مصدرٌ واحد · بلا عناوين تطوير · ${hosts.size} مضيفاً كلّها مستعملة`);
