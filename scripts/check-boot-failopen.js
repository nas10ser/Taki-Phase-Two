#!/usr/bin/env node
/**
 * check-boot-failopen.js — **الإقلاعُ يفشل مفتوحاً لا مغلقاً** (v17.06)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **وُلد من رفضِ أبل الثاني، ٨ ديسمبر ٢٠٢٦ — البند 2.1(a):**
 *    «the activity indicator spun indefinitely and content was not loaded»
 *
 *    السبب المقيس: `src/index.tsx` كان يقرأ `localStorage` **عارياً** قبل
 *    `createRoot` بسطرين. و`localStorage` يرمي عند القراءة نفسِها حين يُحجب
 *    التخزين ⇒ تتوقّف الوحدة، ولا يُنادى `root.render` أبداً، ويبقى هيكلُ
 *    `#taki-boot` (وهو داخل `#root`) على الشاشة إلى الأبد. و`ErrorBoundary`
 *    لا يمسكه: هو يحرس ما **بعد** التركيب.
 *
 * العقودُ المحروسة هنا:
 *  ① لا تخزينَ عارياً (بلا `try`) في `src/index.tsx` قبل `createRoot`.
 *  ② وتصييرٌ مضمونٌ بمؤقّتٍ مستقلّ لا يَشرطُه أيُّ فرع.
 *  ③ وحارسُ الإقلاع `boot-watchdog` **أوّلُ** سكربتٍ في `index.html`.
 *  ④ وهو نفسُه لا يمسّ التخزين — حارسٌ يموت بنفس سبب من يحرسه ليس حارساً.
 *  ⑤ و`#taki-boot` **داخل** `#root`: عليه يقوم الشفاءُ الذاتيّ (تصييرُ رياكت
 *     يمسح الهيكلَ واللوحةَ معاً)، فلو خرج منه صار الهيكلُ دائماً فوق التطبيق.
 *
 * 🪤 ويُجرَّد التعليقُ قبل أيّ فحصٍ نصّيّ: تعليقاتُ v17.06 نفسُها تحوي
 *    `localStorage.getItem` حرفياً (تشرح العيب) — وحارسٌ يقرأ تعليقَه يُفشل
 *    الإصلاحَ الصحيح. (رابعُ مرّةٍ يقع هذا الفخُّ في المشروع.)
 */
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, '..', ...p);
const read = (f) => (fs.existsSync(R(f)) ? fs.readFileSync(R(f), 'utf8') : null);

/** تجريدُ التعليقات — ونمطُ الكتلة مشروطٌ ببدايةِ سطرٍ أو `{` حتى لا يبتلع
 *  `accept="image/*"` كلَّ ما بعده (درس v16.30: ١٤٬٤٦٧ محرفاً في كتلةٍ واحدة). */
const strip = (s) => s
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/^[ \t]*\*[^\n]*$/gm, '')
    .replace(/<!--[\s\S]*?-->/g, '');

const ok = [], bad = [];
const check = (label, pass, hint) => (pass ? ok : bad).push(pass ? label : `${label}${hint ? ' — ' + hint : ''}`);

// ═══ ① لا تخزينَ عارياً قبل `createRoot` ══════════════════════════════════
const idxRaw = read('src/index.tsx');
if (idxRaw === null) { console.error('❌ src/index.tsx مفقود'); process.exit(1); }
const idx = strip(idxRaw);
const iRoot = idx.indexOf('createRoot(');
check('index.tsx: نداءُ createRoot موجود', iRoot !== -1, 'تغيّرت البنية — يُراجَع الحارس');

if (iRoot !== -1) {
    const head = idx.slice(0, iRoot);
    // كلُّ مسٍّ للتخزين في المقدّمة يجب أن يقع داخل كتلةِ `try`.
    const hits = [...head.matchAll(/\b(localStorage|sessionStorage)\s*\./g)];
    const naked = hits.filter((m) => {
        // أقربُ `try {` قبله، وهل أُغلقت قبل الموضع؟ يُعدّ الأقواسُ بعد `try {`.
        const before = head.slice(0, m.index);
        const t = before.lastIndexOf('try');
        if (t === -1) return true;
        let depth = 0, seen = false;
        for (let i = t; i < m.index; i++) {
            const c = before[i];
            if (c === '{') { depth++; seen = true; }
            else if (c === '}') { depth--; }
        }
        return !(seen && depth > 0);
    });
    check('index.tsx: صفرُ مسٍّ عارٍ للتخزين قبل createRoot',
        naked.length === 0,
        naked.length ? `${naked.length} موضعاً عارياً — رميةٌ هناك تمنع التصيير إلى الأبد` : '');
}

// ═══ ② تصييرٌ مضمونٌ بمؤقّتٍ لا يَشرطُه فرع ═══════════════════════════════
const renderFn = /setTimeout\(\s*(renderOnce|renderApp)\s*,/.exec(idx);
check('index.tsx: التصييرُ مضمونٌ بمؤقّتٍ مستقلّ',
    !!renderFn,
    'بلا مؤقّتٍ غيرِ مشروط يبقى التصييرُ رهنَ فرعٍ قد يرمي قبل أن يُبنى وعدُه');
if (renderFn) {
    // والمؤقّتُ **قبل** أيّ فرعٍ على تيليجرام، وإلّا لم يكن شبكةَ أمان.
    const iTimer = idx.indexOf(renderFn[0]);
    const iTg = idx.indexOf('looksLikeTelegram()');
    check('index.tsx: المؤقّتُ يسبق فرعَ تيليجرام',
        iTg === -1 || iTimer < iTg,
        'مؤقّتٌ بعد الفرع لا يُنقذ من رميةٍ داخله');
    check('index.tsx: التصييرُ يقع مرّةً واحدةً فقط',
        /\brendered\s*=\s*true\b/.test(idx) || /renderOnce/.test(idx),
        'نداءان لـrender يُعيدان بناءَ الشجرة');
}

// ═══ ③ حارسُ الإقلاع أوّلُ سكربت ═══════════════════════════════════════════
const htmlRaw = read('index.html');
const html = strip(htmlRaw || '');
const scripts = [...html.matchAll(/<script[^>]*\bsrc=["']?([^"'\s>]+)/g)].map((m) => m[1]);
check('index.html: حارسُ الإقلاع مربوط',
    scripts.some((s) => s.includes('boot-watchdog')),
    'بلا الحارس يعود «مؤشّرٌ يدور إلى الأبد» عند أوّل عطبٍ جديد');
check('index.html: الحارسُ أوّلُ سكربتٍ يُحمَّل',
    scripts.length > 0 && scripts[0].includes('boot-watchdog'),
    `الأوّلُ الآن «${scripts[0] || 'لا شيء'}» — وما يسبقه قد يرمي قبل أن يُسلَّح الالتقاط`);

// ═══ ④ الحارسُ لا يمسّ التخزين ════════════════════════════════════════════
const wdRaw = read('src/boot-watchdog.ts');
check('حارسُ الإقلاع: الملفُّ موجود', wdRaw !== null);
if (wdRaw !== null) {
    const wd = strip(wdRaw);
    check('حارسُ الإقلاع: صفرُ مسٍّ للتخزين',
        !/\b(localStorage|sessionStorage|indexedDB)\b/.test(wd),
        'حارسٌ يموت بنفس سبب من يحرسه ليس حارساً');
    check('حارسُ الإقلاع: يستبدل #taki-boot بلوحةٍ فيها زرّ',
        /getElementById\(\s*['"]taki-boot['"]\s*\)/.test(wd)
        && /createElement\(\s*['"]button['"]\s*\)/.test(wd)
        && /replaceWith\(/.test(wd),
        'لوحةٌ بلا زرٍّ تبقى «شاشةً غيرَ تفاعليّة» — وهو نصُّ رفضِ أبل الأوّل');
    check('حارسُ الإقلاع: يلتقط الخطأ بمرحلة الالتقاط',
        /addEventListener\(\s*['"]error['"][\s\S]{0,120}?,\s*true\s*\)/.test(wd),
        'بلا الالتقاط لا يصل خطأُ تحميل وسمٍ فتُعرض لوحةٌ بلا سبب');
}

// ═══ ⑤ #taki-boot داخل #root ══════════════════════════════════════════════
/**
 * 🪤 وكان هذا الفحصُ أوّلَ مرّةٍ بتعبيرٍ نمطيّ
 *    (`<div id=root>([\s\S]*?)<\/div>\s*<\/div>`) فمرّ **كاذباً** على
 *    كسرةٍ حقيقيّة: النمطُ غيرُ الجشِع طابق منطقةً أخرى من الصفحة. البديلُ
 *    **عدُّ وسومٍ متوازنة** — بنيةٌ لا نمط. (نفسُ درس «الكسرةُ هي ما يُصحّح
 *    الحارس»، v15.93.)
 */
if (htmlRaw) {
    /**
     * 🪤 **ويُجرَّد تعليقُ HTML أوّلاً.** أوّلُ `<div id="root">` في هذا الملفّ
     *    يقع **داخل تعليق CSS** داخل `<style>` (سطر ١٣٦ — شرحُ فخٍّ قديم)،
     *    فمسحي الأوّلُ وجد حدوداً وهميّةً
     *    وأفشل الملفَّ السليم. وتجريدُ تعليقِ HTML وحده **لم يكفِ** — فالبحثُ
     *    يبدأ من `<body` حيث لا كتلَ تنسيقٍ أصلاً. وهذا **خامسُ** حارسٍ في
     *    المشروع يقرأ تعليقاً، وأوّلُ مرّةٍ يكون التعليقُ تعليقَ CSS.
     */
    const iBody = htmlRaw.search(/<body\b/i);
    const htmlBody = (iBody === -1 ? htmlRaw : htmlRaw.slice(iBody)).replace(/<!--[\s\S]*?-->/g, '');
    const openRoot = /<div\s+id=["']?root["']?[^>]*>/i.exec(htmlBody);
    let inside = null;
    if (openRoot) {
        const start = openRoot.index + openRoot[0].length;
        let depth = 1, i = start;
        const tag = /<(\/?)div\b[^>]*>/gi;
        tag.lastIndex = start;
        let m2;
        while ((m2 = tag.exec(htmlBody)) !== null) {
            depth += m2[1] ? -1 : 1;
            if (depth === 0) { i = m2.index; break; }
        }
        inside = depth === 0 ? htmlBody.slice(start, i) : null;
    }
    check('index.html: #root موجودٌ ومتوازنُ الوسوم', inside !== null,
        'لم أستطع تحديدَ حدودِ #root — يُراجَع الحارس');
    check('index.html: #taki-boot داخل #root',
        inside !== null && /id=["']?taki-boot/.test(inside),
        'خارجَه يبقى الهيكلُ فوق التطبيق بعد التصيير، ويسقط الشفاءُ الذاتيّ للوحة');
}

// ═══ ⑥ ولا مسَّ تخزينٍ عارٍ في `src/` كلِّها ══════════════════════════════
/**
 * 🔴 القياسُ الذي أوجب هذا الفحص: بعد إصلاح `index.tsx` بقي التطبيقُ يسقط
 *    إلى `ErrorBoundary` بلا تخزين — ٢٦ مسّاً في أوّل إقلاع، **واحدٌ** منها
 *    عارٍ (`TAKI_VIEW_AS` في مُهيّئِ `useState`) وعشرةٌ أخرى في الخدمات.
 *    و«شاشةُ خطأ» أهونُ من «مؤشّرٍ أبديّ» — لكنّها رفضٌ آخرُ من أبل.
 * 🪤 ولا يُمنع المسُّ المحروس: خمسةٌ وعشرون موضعاً ملفوفةٌ بـ`try` تعمل
 *    صحيحاً. المقيسُ هو **العُري** لا الوجود.
 */
const SRC = R('src');
const walkTs = (d, out = []) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) walkTs(f, out);
        else if (/\.tsx?$/.test(e.name)) out.push(f);
    }
    return out;
};
const nakedSites = [];
for (const f of walkTs(SRC)) {
    const body = strip(fs.readFileSync(f, 'utf8'));
    for (const m of body.matchAll(/\b(localStorage|sessionStorage)\s*\.\s*(getItem|setItem|removeItem|clear)/g)) {
        const before = body.slice(0, m.index);
        const t = before.lastIndexOf('try');
        let openTry = false;
        if (t !== -1) {
            let depth = 0, seen = false;
            for (let i = t; i < m.index; i++) {
                if (before[i] === '{') { depth++; seen = true; }
                else if (before[i] === '}') { depth--; }
            }
            openTry = seen && depth > 0;
        }
        if (!openTry) {
            nakedSites.push(`${path.relative(R('.'), f)} «${body.slice(0, m.index).split('\n').pop().trim().slice(0, 60)}»`);
        }
    }
}
check('src/: صفرُ مسٍّ عارٍ للتخزين (خارج try أو safeStorage)',
    nakedSites.length === 0,
    nakedSites.length ? `${nakedSites.length} موضعاً: ${nakedSites.slice(0, 3).join(' · ')}` : '');

for (const l of ok) console.log('✓ ' + l);
for (const l of bad) console.log('✗ ' + l);
if (bad.length) {
    console.error(`\n✗ الإقلاعُ يفشل مغلقاً: ${bad.length} إخفاقاً — البناء متوقّف.`);
    process.exit(1);
}
console.log(`\n✅ الإقلاعُ يفشل مفتوحاً: ${ok.length} فحوص · صفرُ إخفاق`);
