#!/usr/bin/env node
/**
 * check-safe-top.js — الحافّةُ العلويّة في الأنماط والتطبيقين (v16.45 · v17.11 · v17.30)
 * ═══════════════════════════════════════════════════════════════════════════
 * الشاشةُ تبدأ تحت شريط حالة الجوّال في ثلاثة أغلفة، وفوقه في الباقي:
 *   • تطبيقُ آيفون (`contentInset: 'never'`، والتراكبُ يفرضه
 *     `TakiBridgeViewController` — ⑧)، وتطبيقُ الشاشة الرئيسيّة في آيفون
 *     (`black-translucent` + `viewport-fit=cover` في `index.html`)، وتطبيقُ
 *     أندرويد بـWebView ‏١٤٠+ (يُمرّر Capacitor الحوافَّ إلى الصفحة —
 *     `SystemBars.java`) ⇒ `env(safe-area-inset-top)` بقدر الشريط (٢٠–٦٢
 *     بكسل)، ويطليه اللوحُ `#taki-band` (⑤).
 *   • المتصفّح وتيليجرام ⇒ صفر. وفي أندرويد ١٤ فما دون يرسم النظامُ شريطَه
 *     معتماً بلون الإعداد (⑦) فوق الصفحة أيّاً كانت الحافّة.
 *
 * 🔴 بلاغا ناصر: «رمز الرجوع موجود مكان علامة الشحن» (v16.45)، و«أعلى لوحة
 *    التحكّم باهت، وأعلى أزرار الفاتورة ضبابيّ» (v17.30). والسببُ المقيس في
 *    الثاني ثلاثة: ما يُمرَّر يمرّ **تحت ساعة الجوّال وأيقوناته البيضاء**
 *    فلا يُقرأ شيء؛ وحوافُّ `env()` مكتوبةٌ في ٤٠ موضعاً بأربعة ارتدادات
 *    فاختلفت الفجوةُ من شاشةٍ لأخرى؛ وآيفون ٢٦ يُبهت أعلى المحتوى تحت الشريط
 *    («تأثيرُ الحافّة العلويّة» في `UIScrollView`).
 *
 * يحرس هذا الملفُّ الأنماطَ والتطبيقين، و`check-top-edge-layout.js` يحرس
 * المكوّنات (النوافذ · الرؤوس اللاصقة · ما يثبت أعلى الشاشة).
 *
 * 🪤 التعليقاتُ تُفرَّغ قبل الفحص (CSS بنمطها الوحيد، وTS بشجرة المُصرِّف:
 *    النصُّ الذي يُفحص هو قيمُ السلاسل وحدها) — فتعليقٌ يذكر `env(…)` لا يُتّهم.
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const { walk } = require('./lib/walk');

const root = path.join(__dirname, '..');
const R = (f) => fs.readFileSync(path.join(root, f), 'utf8');

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}`);
    if (!ok && detail) console.log('      ' + detail);
    ok ? pass++ : fail++;
};

// ── قارئُ CSS: كتلُ التصريحات الورقيّة بترتيبها وأغلفتها (@media · @supports) ──
// التعليقاتُ تُستبدل مسافاتٍ فتبقى أرقامُ الأسطر صحيحة في الرسائل.
function cssBlocks(src) {
    const s = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
    const out = [];
    const stack = [];
    let start = 0;
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c === '{') {
            stack.push({ prelude: s.slice(start, i).trim(), open: i, kids: false });
            start = i + 1;
        } else if (c === '}') {
            const t = stack.pop();
            if (!t) throw new Error(`قوسُ إغلاقٍ زائد في السطر ${s.slice(0, i).split('\n').length}`);
            if (!t.kids) {
                out.push({
                    selectors: t.prelude.split(',').map((x) => x.trim().replace(/\s+/g, ' ')),
                    wrappers: stack.map((x) => x.prelude.replace(/\s+/g, ' ')),
                    decls: s.slice(t.open + 1, i).split(';').map((d) => {
                        const k = d.indexOf(':');
                        if (k < 0) return null;
                        const prop = d.slice(0, k).trim().toLowerCase();
                        const raw = d.slice(k + 1).trim();
                        const important = /!\s*important\s*$/i.test(raw);
                        return prop ? { prop, value: raw.replace(/!\s*important\s*$/i, '').trim(), important } : null;
                    }).filter(Boolean),
                    line: s.slice(0, t.open).split('\n').length,
                    pos: t.open,
                });
            }
            if (stack.length) stack[stack.length - 1].kids = true;
            start = i + 1;
        } else if (c === ';' && !stack.length) {
            start = i + 1;
        }
    }
    if (stack.length) throw new Error('كتلةٌ لم تُغلق في الأنماط');
    return { blocks: out, text: s };
}
const val = (b, prop) => {
    if (!b) return undefined;
    for (let i = b.decls.length - 1; i >= 0; i--) if (b.decls[i].prop === prop) return b.decls[i].value;
    return undefined;
};
const has = (b, sel) => b.selectors.includes(sel);
const lastCompound = (x) => x.split(/\s*[ >+~]\s*/).pop();
const subjectHasClass = (b, cls) => b.selectors.some((x) => new RegExp('\\.' + cls.slice(1) + '(?![\\w-])').test(lastCompound(x)));
// effective top padding of one block, in declaration order
const topPad = (b) => { let v; for (const d of b.decls) if (/^padding(-top|-block|-block-start)?$/.test(d.prop)) v = d; return v; };
const inPrint = (b) => b.wrappers.some((w) => /^@media\s+print\b/i.test(w));
const at = (b) => `styles.css:${b.line}`;

const cssSrc = R('src/styles.css');
const { blocks, text: cssText } = cssBlocks(cssSrc);
const rootBlock = blocks.find((b) => b.selectors.length === 1 && b.selectors[0] === ':root' && !b.wrappers.length);

console.log('\nالحافّةُ العلويّة — الأنماطُ والتطبيقان');

// ── ① الحوافُّ الأربع من مصدرٍ واحد في `:root` ─────────────────────────────
check('`:root` قائمٌ في الأنماط', !!rootBlock);
// والسفليّةُ تجمع ما ينزل خلف حافّة الشاشة في أيقونة Safari (`utils/lostViewport.ts`، v17.47).
const EDGE = (side) => (side === 'bottom' ? 'calc(env(safe-area-inset-bottom, 0px) + var(--taki-lost, 0px))' : `env(safe-area-inset-${side}, 0px)`);
for (const side of ['top', 'right', 'bottom', 'left']) {
    check(`\`--taki-safe-${side}\` = \`${EDGE(side)}\``,
        val(rootBlock, `--taki-safe-${side}`) === EDGE(side),
        `القيمةُ الآن: ${val(rootBlock, `--taki-safe-${side}`) || 'غائبة'} — والارتدادُ صفر، ولا يُستعمل إلّا لاسمٍ لا يعرفه المتصفّح (ومتصفّحٌ لا يعرف \`env()\` أصلاً يُسقط القيمةَ كلَّها عند الاستعمال)`);
}
const tokenHomes = blocks.filter((b) => b.decls.some((d) => /^--taki-safe-(top|right|bottom|left)$/.test(d.prop)));
check('ولا يُعاد تعريفُها في كتلةٍ أخرى', tokenHomes.length === 1 && tokenHomes[0] === rootBlock,
    tokenHomes.filter((b) => b !== rootBlock).map(at).join(' · '));
// 🪤 Capacitor 8 يحقن `--safe-area-inset-*` على `<html>` في أندرويد وحده — فمن
//    يعرّفه يُدهَس هناك، ومن يقرؤه يجد فراغاً في آيفون والمتصفّح.
const capDefs = blocks.filter((b) => b.decls.some((d) => d.prop.startsWith('--safe-area-inset-')));
check('ولا نعرّف `--safe-area-inset-*` (اسمٌ يحقنه Capacitor في أندرويد)', capDefs.length === 0,
    capDefs.map(at).join(' · '));

// ── ② لا `safe-area-inset-top` خارج الرمز — في الأنماط والمكوّنات ─────────
{
    const hits = [];
    const cssHits = [...cssText.matchAll(/safe-area-inset-top/g)];
    const tokenAt = cssText.indexOf('--taki-safe-top:');
    for (const m of cssHits) {
        const line = cssText.slice(0, m.index).split('\n').length;
        const decl = cssText.slice(tokenAt, cssText.indexOf(';', tokenAt));
        if (!(tokenAt !== -1 && m.index > tokenAt && m.index < tokenAt + decl.length)) hits.push(`src/styles.css:${line}`);
    }
    const files = walk(root, ['src'], /\.(ts|tsx)$/);
    for (const rel of files) {
        const src = R(rel);
        if (!src.includes('safe-area-inset-top')) continue;
        const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, rel.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
        const visit = (n) => {
            if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n)
                || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) && n.text.includes('safe-area-inset-top')) {
                hits.push(`${rel}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`);
            }
            ts.forEachChild(n, visit);
        };
        visit(sf);
    }
    const html = R('index.html').replace(/<!--[\s\S]*?-->/g, '');
    if (html.includes('safe-area-inset-top')) hits.push('index.html');
    check('`safe-area-inset-top` لا يُكتب إلّا في `--taki-safe-top` (نصٌّ واحد للفجوة في كلّ غلاف)',
        hits.length === 0 && cssHits.length === 1,
        hits.length ? `يُكتب خارج الرمز: ${hits.join(' · ')} — اكتب \`var(--taki-safe-top)\`` : 'الرمزُ نفسُه غائب');
}

// ── ③ `.page-safe-top` (صفحةٌ تبدأ بنصٍّ لا برأسٍ ملوّن — v16.45) ─────────
{
    const pst = blocks.filter((b) => has(b, '.page-safe-top') && !inPrint(b));
    const fb = pst.find((b) => !b.wrappers.length);
    const real = pst.find((b) => b.wrappers.some((w) => /^@supports\b/.test(w)));
    check('`.page-safe-top` له ارتدادٌ لمتصفّحٍ بلا `env()`', !!fb && /^\d+px$/.test(val(fb, 'padding-top') || ''));
    check('والارتدادُ **قبل** كتلة `@supports` (التحديدُ واحد فالأخيرُ يفوز)', !!fb && !!real && fb.pos < real.pos,
        'لو جاء بعدها لدهس القيمةَ الصحيحة وعاد الزرُّ تحت شريط الحالة');
    const pt = val(real, 'padding-top') || '';
    check('وقيمتُه الحقيقيّة من `--taki-safe-top` بأرضيّة `max()`',
        /var\(--taki-safe-top\)/.test(pt) && /^max\(/.test(pt),
        `القيمةُ: ${pt || 'غائبة'} — بلا أرضيّةٍ يعود الزرُّ تحت الشريط على جهازٍ بلا نتوء`);
    check('ولا قاعدةَ بعدها تضبط حشوتَه العلويّة', pst.every((b) => b === real || b.pos < real.pos
        || !b.decls.some((d) => d.prop === 'padding-top' || d.prop === 'padding')));
}

// ── ④ رأسُ التطبيق `.premium-bar`: فجوةٌ ثابتة **تحت** الشريط في كلّ غلاف ──
{
    const pb = blocks.filter((b) => subjectHasClass(b, '.premium-bar') && !inPrint(b) && topPad(b));
    const last = pb[pb.length - 1];
    const lt = last && topPad(last);
    const pt = lt && lt.prop === 'padding-top' ? lt.value : (lt ? lt.prop + ': ' + lt.value : '');
    const stray = pb.filter((b) => b !== last && !(b.selectors.length >= 1 && b.selectors.every((x) => x === '.premium-bar' || !subjectHasClass({ selectors: [x] }, '.premium-bar'))));
    check('  ولا قاعدةٌ أدقُّ تحديداً (ثيمٌ · صنفٌ مركّب) تضبط حشوتَه العلويّة', stray.length === 0, stray.map(at).join(' · '));
    const calcOk = /^calc\(\s*(var\(--taki-safe-top\)\s*\+\s*\d+px|\d+px\s*\+\s*var\(--taki-safe-top\))\s*\)$/.test(pt);
    check('آخرُ ما يضبط حشوةَ `.premium-bar` هو `calc(var(--taki-safe-top) + Npx)`',
        !!last && last.wrappers.some((w) => /^@supports\b/.test(w)) && calcOk,
        `${last ? at(last) : '—'}: ${pt || 'غائبة'} — المتوقَّع \`padding-top: calc(var(--taki-safe-top) + Npx)\` داخل \`@supports\` في src/styles.css`
        + (/^max\(/.test(pt) ? ' — و`max(inset, N)` تُعطي الفجوةَ صفراً كلّما تجاوز الشريطُ N (قِيس في أندرويد: الشعارُ ملاصقٌ للشريط)' : ''));
    const imp = pb.filter((b) => b.decls.some((d) => (d.prop === 'padding-top' || d.prop === 'padding') && d.important));
    check('ولا `!important` على حشوته (تهزم القاعدةَ أينما كانت)', imp.length === 0, imp.map(at).join(' · '));
}

// ── ⑤ لوحُ شريط الحالة `#taki-band` ──────────────────────────────────
// عنصرٌ في `index.html` (يُرسم قبل الحزمة) بمقاسٍ وموضعٍ من الأنماط وحدها، وما
// يرسمه تكتبه `src/utils/statusBand.ts` وحده على العنصر: الطلاءُ (`background-*`)
// ولونُ الصفحة ليلاً (`--taki-band-page`) ووسمُ ما يطالب به (`data-mode`).
// 🪤 كان `body::before` حتى v17.30 — طلاءٌ واحدٌ لا يتبع الشاشة المعروضة.
{
    const html = R('index.html').replace(/<!--[\s\S]*?-->/g, '');
    const els = [...html.matchAll(/<([a-z][\w-]*)\b[^>]*\bid\s*=\s*["']taki-band["'][^>]*>/gi)];
    const bodyAt = html.search(/<body\b/i);
    // 🪤 بعد `<body>`: تعليقٌ في `<head>` يذكر `<div id="root">` نصّاً.
    const rootRel = bodyAt === -1 ? -1 : html.slice(bodyAt).search(/<div\b[^>]*\bid\s*=\s*["']root["']/i);
    const rootAt = rootRel === -1 ? -1 : bodyAt + rootRel;
    const el = els[0];
    check('`index.html`: `<div id="taki-band" aria-hidden="true"></div>` مرّةً واحدة في `<body>` قبل `#root`',
        els.length === 1 && el[1].toLowerCase() === 'div' && /\baria-hidden\s*=\s*["']true["']/.test(el[0])
        && /^<div\b[^>]*>\s*<\/div>/i.test(html.slice(el.index)) && bodyAt !== -1 && rootAt !== -1 && el.index > bodyAt && el.index < rootAt,
        `وُجد ${els.length} — بلا العنصر في الصفحة يُنشئه \`statusBand.ts\` بعد تحميل الحزمة، فيمرّ ما قبلها تحت الساعة`);
    const sbFile = 'src/utils/statusBand.ts';
    const sbSrc = fs.existsSync(path.join(root, sbFile)) ? R(sbFile) : '';
    const bandId = /export const BAND_ID\s*=\s*(['"])([^'"]+)\1/.exec(sbSrc);
    const pageVar = /export const BAND_PAGE_VAR\s*=\s*(['"])([^'"]+)\1/.exec(sbSrc);
    check(`  و\`BAND_ID = 'taki-band'\` و\`BAND_PAGE_VAR = '--taki-band-page'\` في \`${sbFile}\``,
        !!bandId && bandId[2] === 'taki-band' && !!pageVar && pageVar[2] === '--taki-band-page',
        sbSrc ? `القيمتان: ${bandId ? bandId[2] : 'غائبة'} · ${pageVar ? pageVar[2] : 'غائبة'}` : `الملفُّ غائب: ${sbFile}`);

    const subj = (x) => /#taki-band(?![\w-])/.test(lastCompound(x));
    const band = blocks.filter((b) => b.selectors.some(subj));
    const main = band.find((b) => !b.wrappers.length && b.selectors.length === 1 && b.selectors[0] === '#taki-band');
    const want = {
        position: 'fixed', top: '0', left: '0', right: '0',
        height: 'var(--taki-safe-top)',
        'background-color': 'var(--taki-statusbar-bg)',
        'background-repeat': 'no-repeat',
        'z-index': '2147483647',
        'pointer-events': 'none',
    };
    check('اللوحُ `#taki-band { … }` قائمٌ في الأنماط بلا غلاف', !!main, 'المتوقَّع قاعدةٌ مستقلّة `#taki-band` في src/styles.css');
    for (const [p, v] of Object.entries(want)) {
        check(`  \`${p}: ${v}\``, val(main, p) === v, `القيمةُ الآن: ${val(main, p) || 'غائبة'}`);
    }
    const extra = main ? main.decls.filter((d) => !(d.prop in want)).map((d) => d.prop) : [];
    check('  ولا خاصّيّةَ غيرُها (الطلاءُ والمقاسُ والموضعُ يكتبها `statusBand.ts` على العنصر)', extra.length === 0, extra.join(' · '));

    // الأخرى: الطباعةُ تُخفيه · الليلُ يتبع لونَ الصفحة (بصنف الثيم وبتفضيل النظام) ·
    // والألوانُ القسريّة (تباينٌ عالٍ) لونُ خلفيّةٍ أو `forced-color-adjust` وحده.
    const PAGE = 'var(--taki-band-page, var(--body-bg))';
    const only = (b, props) => b.decls.length > 0 && b.decls.every((d) => props.includes(d.prop));
    const isPrint = (b) => b.wrappers.length === 1 && /^@media print$/i.test(b.wrappers[0]) && only(b, ['display']) && val(b, 'display') === 'none';
    const isForced = (b) => b.wrappers.length === 1 && /^@media \(forced-colors: active\)$/i.test(b.wrappers[0]) && only(b, ['background-color', 'forced-color-adjust']);
    const darkClass = (b) => !b.wrappers.length && b.selectors.length === 1 && b.selectors[0] === 'html.dark-mode #taki-band';
    const darkMedia = (b) => b.wrappers.length === 1 && /^@media \(prefers-color-scheme: dark\)$/i.test(b.wrappers[0])
        && b.selectors.length === 1 && b.selectors[0] === 'html:not(.light-mode) #taki-band';
    const isDark = (b) => (darkClass(b) || darkMedia(b)) && only(b, ['background-color']) && val(b, 'background-color') === PAGE;
    check('  ويختفي في الطباعة (`@media print { #taki-band { display: none } }`)', band.some(isPrint),
        'وإلّا طُبع شريطٌ ملوّنٌ أعلى كلّ إيصال');
    check(`  وليلاً لونُه \`${PAGE}\` بصنف الثيم وبتفضيل النظام معاً`, band.some((b) => isDark(b) && darkClass(b)) && band.some((b) => isDark(b) && darkMedia(b)),
        'المتوقَّع `html.dark-mode #taki-band` و`@media (prefers-color-scheme: dark) { html:not(.light-mode) #taki-band }` بلون الخلفيّة وحده');
    const stray = band.filter((b) => b !== main && !isPrint(b) && !isForced(b) && !isDark(b));
    check('  ولا قاعدةَ أخرى تمسّه (غيرُ الطباعة والليل والألوان القسريّة)', stray.length === 0,
        stray.map((b) => `${at(b)} «${b.selectors.join(', ')}»`).join(' · '));
    const imp = band.filter((b) => b.decls.some((d) => d.important));
    check('  وبلا `!important` (يهزم النمطَ المضمَّن الذي يكتبه `statusBand.ts`)', imp.length === 0, imp.map(at).join(' · '));

    // لا شيءَ في الواجهة غيرُ `statusBand.ts` يذكر اللوح (سلسلةً في الكود)، وهو
    // لا يكتب عليه إلّا الطلاءَ ولونَ الصفحة ووسمَ المطالبة.
    const touch = [];
    for (const rel of walk(root, ['src'], /\.(ts|tsx)$/)) {
        if (rel === sbFile) continue;
        const src = R(rel);
        if (!src.includes('taki-band')) continue;
        const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, rel.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
        const visit = (n) => {
            if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n)
                || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) && n.text.includes('taki-band')) {
                touch.push(`${rel}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`);
            }
            ts.forEachChild(n, visit);
        };
        visit(sf);
    }
    check('  ولا يذكره في الواجهة إلّا `src/utils/statusBand.ts` (المطالبةُ بخطّافاته)', touch.length === 0,
        touch.join(' · ') + ' — استعمل `useBandSurface` · `useBandPage` · `useBandBlack` · `claimBand`');
    const writes = [];
    if (sbSrc) {
        const sf = ts.createSourceFile(sbFile, sbSrc, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
        const STYLE_OK = new Set(['backgroundColor', 'backgroundImage', 'backgroundSize', 'backgroundPosition']);
        const line = (n) => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
        const visit = (n) => {
            if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(n.left)) {
                const l = n.left;
                if (ts.isPropertyAccessExpression(l.expression) && l.expression.name.text === 'style' && !STYLE_OK.has(l.name.text)) writes.push(`style.${l.name.text} (${line(n)})`);
                if (['className', 'cssText', 'hidden'].includes(l.name.text)) writes.push(`${l.name.text} (${line(n)})`);
            }
            if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
                const m = n.expression.name.text, a0 = n.arguments[0];
                const txt = a0 ? (ts.isStringLiteral(a0) || ts.isNoSubstitutionTemplateLiteral(a0) ? a0.text : a0.getText()) : '';
                if (['setProperty', 'removeProperty'].includes(m) && txt !== 'BAND_PAGE_VAR') writes.push(`${m}(${txt}) (${line(n)})`);
                if (['setAttribute', 'removeAttribute', 'toggleAttribute'].includes(m) && !['data-mode', 'aria-hidden'].includes(txt)) writes.push(`${m}(${txt}) (${line(n)})`);
                if (ts.isPropertyAccessExpression(n.expression.expression) && n.expression.expression.name.text === 'classList') writes.push(`classList.${m} (${line(n)})`);
            }
            ts.forEachChild(n, visit);
        };
        visit(sf);
    }
    check('  و`statusBand.ts` لا يكتب عليه إلّا `background-*` و`--taki-band-page` و`data-mode`', !!sbSrc && writes.length === 0,
        writes.join(' · ') + ' — المقاسُ والموضعُ والظهورُ للأنماط وحدها (ارتفاعُه الرمزُ نفسُه)');
}

// ── ⑥ لونُ الشريط = أوّلُ لونٍ في تدرّج الرأس، في كلّ ثيمٍ وموسم ─────────
{
    const primaryRoot = val(rootBlock, '--primary');
    // فواصلُ المستوى الأعلى وحدها (`rgb(1, 2, 3)` لونٌ واحد).
    const splitTop = (x) => { const out = []; let d = 0, cur = ''; for (const ch of x) { if (ch === '(') d++; else if (ch === ')') d--; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } out.push(cur.trim()); return out; };
    const toHex = (c) => {
        c = String(c || '').trim().toLowerCase();
        let m = /^#([0-9a-f]{6})$/.exec(c);
        if (m) return '#' + m[1];
        if ((m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(c))) return '#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3];
        m = /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*(?:[,/]\s*(1|1\.0+|100%)\s*)?\)$/.exec(c);
        if (m && [m[1], m[2], m[3]].every((n) => Number(n) <= 255)) return '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
        return null;
    };
    const stop1 = (grad, b) => {
        const m = /^linear-gradient\(([\s\S]*)\)$/i.exec((grad || '').trim());
        if (!m) return null;
        const parts = splitTop(m[1]);
        let c = /^(-?[\d.]+(deg|turn|rad|grad)|to\s+[a-z ]+)$/i.test(parts[0]) ? parts[1] : parts[0];
        c = String(c || '').replace(/\s+-?[\d.]+(%|px)$/, '').trim();
        if (c === 'var(--primary)') c = val(b, '--primary') || primaryRoot || '';
        return toHex(c);
    };
    // كتلةٌ تمسّ أعلى الشجرة (`:root` · `html` · صنفُ الثيم على `<html>`): هناك
    // يُحسب `--header-gradient`، فما يُعرَّف تحتها يرث القيمةَ محسوبةً ولا يغيّرها.
    const atRoot = (b) => b.selectors.every((x) => /^(:root|html)(?![\w-])/.test(x) || /^\.(dark|light)-mode$/.test(x));
    const themed = blocks.filter((b) => b.decls.some((d) => d.prop === '--header-gradient')
        || (atRoot(b) && b.decls.some((d) => d.prop === '--primary'))
        || b.decls.some((d) => d.prop === '--taki-statusbar-bg'));
    const bad = [];
    for (const b of themed) {
        const grad = val(b, '--header-gradient') || val(rootBlock, '--header-gradient');
        const want = stop1(grad, b);
        const got = toHex(val(b, '--taki-statusbar-bg')) || (val(b, '--taki-statusbar-bg') || '').toLowerCase();
        if (!want) bad.push(`${at(b)}: تعذّر قراءةُ أوّل لونٍ في التدرّج «${grad}» — المقروء: \`linear-gradient([زاوية · to …,] #hex | rgb() | var(--primary), …)\``);
        else if (got !== want) bad.push(`${at(b)} «${b.selectors.join(', ')}»: الشريط «${got || 'غائب'}» والرأسُ يبدأ «${want}»`);
    }
    check(`لونُ الشريط يطابق أوّلَ لونٍ في الرأس في الكتل الـ${themed.length}`, themed.length >= 3 && bad.length === 0,
        bad.join('\n      ') + '\n      لماذا يهمّ: شريطٌ أغمقُ أو أفتحُ من الرأس فوقه مباشرةً يُرى خطّاً غريباً أعلى كلّ شاشة');
}

// ── ⑦ التطبيقان: لونُ الشريط الأصليّ من الإعداد وحده ──────────────────────
// 🪤 لونُ الإعداد واحد: يطابق الثيمَ الافتراضيّ (`:root`) ولا يتبع المواسم —
//    حدٌّ معروفٌ في أندرويد ١٤ فما دون وحدها (هناك وحدها يُرسم).
{
    const js = ts.transpileModule(R('capacitor.config.ts'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 },
    }).outputText;
    const mod = { exports: {} };
    new Function('exports', 'module', 'require', js)(mod.exports, mod, () => ({}));
    const sb = ((mod.exports.default || {}).plugins || {}).StatusBar || {};
    const want = (val(rootBlock, '--taki-statusbar-bg') || '').toLowerCase();
    check('`StatusBar.backgroundColor` في `capacitor.config.ts` = لونُ الشريط في `:root`',
        !!want && String(sb.backgroundColor || '').toLowerCase() === want,
        `الإعداد «${sb.backgroundColor}» والأنماط «${want}» — تطبّقه الإضافةُ عند تحميلها في أندرويد ١٤ فما دون وحده (\`shouldSetStatusBarColor\` في \`StatusBar.java\`)؛ آيفون يتراكب (⑧) وأندرويد ١٥+ لا يُلوَّن`);
    check('`StatusBar.overlaysWebView: false` في الإعداد (لأندرويد؛ وآيفون يفرض `true` في ⑧)', sb.overlaysWebView === false,
        `القيمةُ: ${sb.overlaysWebView} — بـ\`true\` في أندرويد ١٤ فما دون يمرّ ما تحت الساعة بلا لوحٍ حين يُرجع WebView القديم الحافّةَ صفراً`);
    check('`StatusBar.style: \'DARK\'` (أيقوناتٌ بيضاء فوق شريطٍ داكن)', sb.style === 'DARK', `القيمةُ: ${sb.style}`);
    // 🪤 لونٌ يُضبط من جافاسكربت يُمحى في آيفون عند كلّ `viewDidAppear`، ويصير
    //    في أندرويد مصدراً ثانياً ينحرف عن الأوّل (وكان هذا عيبَ v17.11) — في أيّ ملفّ.
    const calls = [];
    for (const rel of walk(root, ['src'], /\.(ts|tsx)$/)) {
        const src = R(rel);
        if (!/setBackgroundColor|setOverlaysWebView/.test(src)) continue;
        const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, rel.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
        const visit = (n) => {
            if ((ts.isPropertyAccessExpression(n) && ['setBackgroundColor', 'setOverlaysWebView'].includes(n.name.text))
                || ((ts.isElementAccessExpression(n)) && ts.isStringLiteral(n.argumentExpression) && ['setBackgroundColor', 'setOverlaysWebView'].includes(n.argumentExpression.text))) {
                calls.push(`${rel}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`);
            }
            ts.forEachChild(n, visit);
        };
        visit(sf);
    }
    check('ولا يُغيَّر لونُ الشريط ولا تراكبُه من جافاسكربت (أيُّ ملفٍّ في `src`)', calls.length === 0, calls.join(' · '));
}

// ── ⑧ متحكّمُ الجسر في آيفون: الصفحةُ تحت الشريط بلا «تأثير الحافّة» ─────
{
    const dirIos = path.join(root, 'ios/App/App');
    const swiftFiles = fs.existsSync(dirIos) ? fs.readdirSync(dirIos).filter((x) => x.endsWith('.swift')).sort() : [];
    const strip = (x) => x.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const swift = swiftFiles.map((x) => ({ name: 'ios/App/App/' + x, src: strip(fs.readFileSync(path.join(dirIos, x), 'utf8')) }));
    const sd = swift.find((x) => /class\s+SceneDelegate\b/.test(x.src));
    const assign = sd ? /window\?\.rootViewController\s*=\s*([A-Za-z_]\w*(?:\(\))?)/.exec(sd.src) : null;
    let rootOk = false;
    if (assign) {
        const rhs = assign[1];
        rootOk = rhs === 'TakiBridgeViewController()'
            || (!rhs.endsWith('()') && new RegExp('\\b(let|var)\\s+' + rhs + '\\s*(:\\s*[\\w.]+)?\\s*=\\s*TakiBridgeViewController\\(\\)').test(sd.src));
    }
    check('`SceneDelegate` يجعل جذرَ النافذة `TakiBridgeViewController()`', rootOk && !/=\s*CAPBridgeViewController\(\)/.test(sd ? sd.src : ''),
        sd ? `${sd.name}: ${assign ? 'window?.rootViewController = ' + assign[1] : 'لا إسنادَ لـ window?.rootViewController'} — المتحكّمُ الأصليّ لا يتراكب ولا يُطفئ التأثير`
            : `لا \`class SceneDelegate\` في ${swiftFiles.length ? swiftFiles.map((x) => 'ios/App/App/' + x).join(' · ') : 'ios/App/App/*.swift'}`);
    let body = '', clsFile = '';
    for (const x of swift) {
        const m = /class\s+TakiBridgeViewController\s*:\s*CAPBridgeViewController\s*\{([\s\S]*?)\n\}/.exec(x.src);
        if (m) { body = m[1]; clsFile = x.name; break; }
    }
    check('وهو صنفٌ فرعيٌّ من `CAPBridgeViewController`', !!clsFile,
        `المتوقَّع \`class TakiBridgeViewController: CAPBridgeViewController { … }\` في ios/App/App/*.swift (قُرئ ${swiftFiles.length} ملفّاً)`);
    check('  يفرض `overlaysWebView = true` على إعداد `StatusBar` في `instanceDescriptor()`',
        /override\s+func\s+instanceDescriptor\(\)\s*->\s*InstanceDescriptor\s*\{[\s\S]*?super\.instanceDescriptor\(\)/.test(body)
        && /\["StatusBar"\]/.test(body) && /\["overlaysWebView"\]\s*=\s*true\b/.test(body) && /\.pluginConfigurations\s*=/.test(body),
        `${clsFile || 'ios/App/App/*.swift'}: بلا الفرض تُنزل الإضافةُ الصفحةَ تحت الشريط فتعود الحافّةُ صفراً، ولا يُرسم شريطُها في الواقع (قِيس من لقطات ناصر)`);
    check('  يُطفئ التأثيرَ في `capacitorDidLoad` بعد `super`',
        /override\s+func\s+capacitorDidLoad\(\)\s*\{\s*super\.capacitorDidLoad\(\)/.test(body)
        && /topEdgeEffect\.isHidden\s*=\s*true/.test(body),
        `${clsFile || 'ios/App/App/*.swift'}: المتوقَّع \`webView?.scrollView.topEdgeEffect.isHidden = true\` بعد \`super.capacitorDidLoad()\``);
    check('  بحارسَي المُصرِّف ونظامِ التشغيل (يُبنى على Xcode قديم ويعمل على iOS أقدم)',
        /#if\s+compiler\(>=6\.2\)[\s\S]*#available\(iOS 26\.0,\s*\*\)[\s\S]*topEdgeEffect[\s\S]*#endif/.test(body),
        'المتوقَّع `#if compiler(>=6.2)` ثمّ `if #available(iOS 26.0, *)` حول السطر');
    // 🪤 دليلُ Capacitor 8.5: المفتاحُ يجعل iOS يبني متحكّماً ثانياً من
    //    `Main.storyboard` في كلّ إقلاعٍ ولا يُستعمل — والنافذةُ تُبنى في الكود.
    const plistPath = 'ios/App/App/Info.plist';
    const plist = fs.existsSync(path.join(root, plistPath)) ? R(plistPath).replace(/<!--[\s\S]*?-->/g, '') : '';
    check('`Info.plist` يُسند المشهد إلى `SceneDelegate` بلا `UISceneStoryboardFile`',
        /<key>UISceneDelegateClassName<\/key>\s*<string>\$\(PRODUCT_MODULE_NAME\)\.SceneDelegate<\/string>/.test(plist) && !/UISceneStoryboardFile/.test(plist),
        plist ? `${plistPath}: ${/UISceneStoryboardFile/.test(plist) ? 'المفتاحُ موجود — يُبنى متحكّمٌ ثانٍ من Main.storyboard في كلّ إقلاع' : 'لا UISceneDelegateClassName = $(PRODUCT_MODULE_NAME).SceneDelegate'}` : `الملفُّ غائب: ${plistPath}`);
}

// ── ⑨ ما يلصق بأعلى الشاشة في الأنماط ─────────────────────────────────────
// كلُّ قاعدةٍ `position: sticky; top: 0` تقف تحت الشريط حيث تمتدّ الصفحةُ تحته،
// إلّا أن تحمل حشوةَ الحافّة أو تلصق داخل حاويةٍ لا بالشاشة.
{
    const IN_CONTAINER = {
        // جدولُ اللوحة: `.adm-table-wrap` تمريرٌ أفقيّ ⇒ حاويةُ تمريرٍ يلصق بها الرأس.
        '.adm-table thead th': () => /^auto$/.test(val(blocks.find((b) => has(b, '.adm-table-wrap')), 'overflow-x') || ''),
    };
    const bySel = new Map();
    for (const b of blocks) if (!inPrint(b)) for (const x of b.selectors) { if (!bySel.has(x)) bySel.set(x, []); bySel.get(x).push(b); }
    const lastOf = (bs, p) => { let v; for (const b of bs) { const w = val(b, p); if (w !== undefined) v = w; } return v; };
    const stuck = [];
    for (const [x, bs] of bySel) {
        const pos = lastOf(bs, 'position');
        if (!/^(-webkit-)?sticky$/.test(pos || '')) continue;
        const top = lastOf(bs, 'top');
        if (top === undefined) continue;
        stuck.push({ ...bs.find((b) => val(b, 'top') !== undefined), selectors: [x], topv: top });
    }
    const bad = [];
    for (const b of stuck) {
        for (const sel of b.selectors) {
            if (sel === '.premium-bar') continue;                        // ④ أعلاه
            if (IN_CONTAINER[sel] && IN_CONTAINER[sel]()) continue;
            if (/var\(--taki-safe-top\)/.test(b.topv) || /var\(--taki-header-h, var\(--taki-safe-top\)\)/.test(b.topv)) continue;
            if (!/^0(px|rem|em|vh|%)?$/.test(b.topv)) { bad.push(`${at(b)} «${sel}» (top: ${b.topv})`); continue; }
            let eff; for (const x of (bySel.get(sel) || [])) { const t = topPad(x); if (t) eff = t; }
            const padded = !!eff && /var\(--taki-safe-top\)/.test(eff.value.split(/\s+(?![^(]*\))/)[0]);
            if (!padded) bad.push(`${at(b)} «${sel}»`);
        }
    }
    check(`قواعدُ \`sticky; top: 0\` تحمل الحافّة أو تلصق داخل حاوية (${stuck.length})`, bad.length === 0,
        bad.join(' · ') + ' — أضف `padding-top: calc(var(--taki-safe-top) + Npx)`');
}

// ── ⑩ النافذةُ المركزيّة `.taki-overlay` وورقةُ الأسفل ─────────────────────
{
    const ov = blocks.find((b) => b.selectors.length === 1 && b.selectors[0] === '.taki-overlay' && !b.wrappers.length);
    const want = { position: 'fixed', inset: '0', display: 'flex', 'overflow-y': 'auto', 'overscroll-behavior': 'contain' };
    check('`.taki-overlay` قائم', !!ov);
    for (const [p, v] of Object.entries(want)) check(`  \`${p}: ${v}\``, val(ov, p) === v, `القيمةُ الآن: ${val(ov, p) || 'غائبة'}`);
    for (const side of ['top', 'right', 'bottom', 'left']) {
        check(`  \`padding-${side}: max(var(--taki-safe-${side}), var(--taki-ov-pad, 16px))\``,
            val(ov, `padding-${side}`) === `max(var(--taki-safe-${side}), var(--taki-ov-pad, 16px))`);
    }
    // 🔴 مع مساحةٍ سالبة يفيض `center` من الطرفين فيقع رأسُ البطاقة فوق الحافّة
    //    ولا يبلغه تمرير (قِيس: −٣٢١ بكسل). التوسيطُ بهوامش البطاقة وحدها.
    const centring = blocks.filter((b) => subjectHasClass(b, '.taki-overlay')
        && b.decls.some((d) => /^(justify-content|align-items|align-content|place-items|place-content|flex-direction)$/.test(d.prop)));
    check('  بلا `justify-content` ولا `align-items` ولا اتّجاه (التوسيطُ بهوامش البطاقة)', centring.length === 0, centring.map(at).join(' · '));
    const card = blocks.filter((b) => has(b, '.taki-overlay-card'));
    check('`.taki-overlay-card { margin: auto }` وحده', card.length === 1 && val(card[0], 'margin') === 'auto' && card[0].decls.length === 1,
        card.map(at).join(' · '));
    // ورقةُ الأسفل تُبقي فوقها ٨٪ من الشاشة على الأقلّ ⇒ أكبرُ من شريط الحالة في
    // كلّ غلافٍ قيس (أطولُه ٦٢ بكسل على ٨٧٤ = ٧٫١٪).
    const sheet = blocks.find((b) => has(b, '.taki-sheet-panel'));
    const caps = sheet ? sheet.decls.filter((d) => d.prop === 'max-height').map((d) => d.value) : [];
    // سقفٌ بالشاشة: `Nvh` (أو dvh · svh · lvh)، أو `min(…)` أحدُ وسائطه كذلك.
    const capVh = (v) => {
        const one = (x) => { const m = /^(\d+(?:\.\d+)?)[dsl]?vh$/.exec(String(x).trim()); return !!m && Number(m[1]) <= 92; };
        if (one(v)) return true;
        const m = /^min\(([\s\S]*)\)$/.exec(String(v).trim());
        if (!m) return false;
        const args = []; let d = 0, cur = '';
        for (const ch of m[1]) { if (ch === '(') d++; else if (ch === ')') d--; if (ch === ',' && d === 0) { args.push(cur); cur = ''; } else cur += ch; }
        args.push(cur);
        return args.some(one);
    };
    check('`.taki-sheet-panel` لا يتجاوز ٩٢٪ من الشاشة', caps.length > 0 && caps.every(capVh),
        `القيمُ: ${caps.join(' · ') || 'غائبة'} — المقروء: \`Nvh\` · \`Ndvh\` · \`min(Nvh, …)\` بـN ≤ 92`);
}

{
    // ⑪ اللوحُ نفسُه (⑤) · النافذةُ (حشوتُها الرمز، ⑩) · زخرفةُ الموسم (`pointer-events: none`)
    const FIXED_OK = new Set(['#taki-band', '.taki-overlay', '.season-fx']);
    const by = new Map();
    for (const b of blocks) if (!inPrint(b)) for (const x of b.selectors) { if (!by.has(x)) by.set(x, []); by.get(x).push(b); }
    const last = (bs, p) => { let v; for (const b of bs) { const w = val(b, p); if (w !== undefined) v = w; } return v; };
    const bad = [];
    for (const [x, bs] of by) {
        if (last(bs, 'position') !== 'fixed' || FIXED_OK.has(x)) continue;
        const inset = last(bs, 'inset'); const top = last(bs, 'top') ?? (inset ? inset.split(/\s+/)[0] : undefined);
        if (top !== undefined && top !== 'auto' && !/var\(--taki-safe-top\)/.test(top)) bad.push(`${x} (top: ${top})`);
        if (/^0(px)?$/.test(inset || '') && /flex|grid/.test(last(bs, 'display') || '') && /center/.test((last(bs, 'align-items') || '') + (last(bs, 'justify-content') || '') + (last(bs, 'place-items') || ''))) bad.push(`${x} (full-screen centred by alignment — use .taki-overlay)`);
    }
    check('⑪ قواعدُ `position: fixed` في الأنماط لا تكتب موضعاً علويّاً باليد ولا توسّط بالمحاذاة', bad.length === 0, bad.join(' · '));
}
console.log(`\n${fail ? '❌' : '✅'} الحافّةُ العلويّة (الأنماطُ والتطبيقان): ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
