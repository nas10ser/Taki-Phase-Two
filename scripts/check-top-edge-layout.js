#!/usr/bin/env node
/**
 * check-top-edge-layout.js — الحافّةُ العلويّة في المكوّنات (v17.30)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر: «أعلى لوحة التحكّم باهت، وأعلى أزرار الفاتورة ضبابيّ — تأكّد
 *    من جميع أنواع الحدود العلويّة لجميع الأجهزة والتطبيقات». وقِيس على ٢٦
 *    مساراً في سبعة أغلفة (أداةُ قياسٍ بمتصفّحٍ حقيقيّ) فظهرت أربعةُ أنماط:
 *      ① نافذةٌ تتوسّط بالمحاذاة: بطاقةٌ أطولُ من الشاشة تفيض من الطرفين
 *         فيقع رأسُها فوق الحافّة ولا يبلغه تمرير (قِيس −٣٢١ بكسل).
 *      ② رأسٌ لاصقٌ عند `top: 0` بلا حافّة: يقف تحت ساعة الجوّال.
 *      ③ عنصرٌ ثابتٌ أعلى الشاشة برقمٍ مكتوبٍ باليد: تحت الشريط في غلاف،
 *         وبعيدٌ عنه في آخر.
 *      ④ شاشةٌ بلا رأس (زائرٌ · تحميل) نصُّها عند صفر.
 *    والأنماطُ في `check-safe-top.js`؛ وهذا يحرس المكوّنات.
 *
 * 🪤 يقرأ الكودَ بشجرة المُصرِّف لا بالنصّ: التعليقُ لا يُتّهم ولا يُبرّئ،
 *    والأنماطُ تُتبَع إلى ثوابتها — في الملفّ نفسِه وعبر `import` النسبيّ —
 *    فـ`style={modalHead}` يُقرأ من `modalKit.tsx`.
 *    ويُتبَع كذلك عضوُ كائنٍ ثابت (`style={ST.ov}`) وصنفٌ من ثابتٍ نصّيّ
 *    (`className={OV}`).
 * 🪤 وما لا يُقرأ ثابتاً (نمطٌ من دالّةٍ أو خاصيّةٍ ممرَّرة) لا يُرى هنا —
 *    فلا يُكتب نمطُ نافذةٍ أو رأسٍ إلّا كائناً أو ثابتاً.
 * 🪤 والبطاقةُ تُكتب ابناً حرفيّاً للنافذة في JSX الملفّ نفسِه: `{children}`
 *    ومكوّنٌ آخر لا يُتتبَّعان، فتبدو النافذةُ «بلا بطاقة» وهي تحملها.
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const { walk } = require('./lib/walk');

const root = path.join(__dirname, '..');
const TOKEN = 'var(--taki-safe-top)';
const HEADER_H = 'var(--taki-header-h';

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}`);
    if (!ok && detail) console.log('      ' + detail);
    ok ? pass++ : fail++;
};

// ── شجرةُ المُصرِّف ────────────────────────────────────────────────────────
const sfCache = new Map();
function sourceOf(rel) {
    if (!sfCache.has(rel)) {
        const src = fs.readFileSync(path.join(root, rel), 'utf8');
        sfCache.set(rel, ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true,
            rel.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
    }
    return sfCache.get(rel);
}
const unwrap = (e) => {
    while (e && (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isSatisfiesExpression(e)
        || ts.isTypeAssertionExpression(e) || ts.isNonNullExpression(e))) e = e.expression;
    return e;
};
const where = (n) => {
    const sf = n.getSourceFile();
    return `${sf.fileName}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
};
const fileOf = (n) => n.getSourceFile().fileName;

function moduleFile(fromRel, spec) {
    if (!spec.startsWith('.')) return null;
    const base = path.posix.join(path.posix.dirname(fromRel.split(path.sep).join('/')), spec);
    for (const ext of ['.tsx', '.ts', '/index.tsx', '/index.ts']) {
        if (fs.existsSync(path.join(root, base + ext))) return base + ext;
    }
    return null;
}
function topConst(sf, name) {
    for (const s of sf.statements) {
        if (!ts.isVariableStatement(s)) continue;
        for (const d of s.declarationList.declarations) {
            if (ts.isIdentifier(d.name) && d.name.text === name && d.initializer) return unwrap(d.initializer);
        }
    }
    return null;
}
/** يتتبّع معرّفاً إلى تعريفه: النطاقُ المحيط ثمّ الملفّ ثمّ `import` نسبيّ. */
function resolveIdent(id) {
    const name = id.text;
    for (let p = id.parent; p; p = p.parent) {
        const stmts = ts.isSourceFile(p) || ts.isBlock(p) || ts.isModuleBlock(p)
            || ts.isCaseClause(p) || ts.isDefaultClause(p) ? p.statements : null;
        if (!stmts) continue;
        for (const s of stmts) {
            if (ts.isVariableStatement(s)) {
                for (const d of s.declarationList.declarations) {
                    if (ts.isIdentifier(d.name) && d.name.text === name) return d.initializer ? unwrap(d.initializer) : null;
                }
            } else if (ts.isImportDeclaration(s) && s.importClause && s.importClause.namedBindings
                && ts.isNamedImports(s.importClause.namedBindings)) {
                for (const el of s.importClause.namedBindings.elements) {
                    if (el.name.text !== name) continue;
                    const file = moduleFile(p.fileName, s.moduleSpecifier.text);
                    return file ? topConst(sourceOf(file), (el.propertyName || el.name).text) : null;
                }
            }
        }
    }
    return null;
}

// ── القيم والأنماط ─────────────────────────────────────────────────────────
// القيمةُ مصفوفةُ احتمالات (`a ? x : y` ⇒ [x, y])، و«⟨⟩» لما لا يُقرأ ثابتاً.
function vals(e, depth = 0) {
    e = unwrap(e);
    if (!e || depth > 8) return ['⟨⟩'];
    if (ts.isConditionalExpression(e)) return [...vals(e.whenTrue, depth + 1), ...vals(e.whenFalse, depth + 1)];
    if (ts.isBinaryExpression(e) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken]
        .includes(e.operatorToken.kind)) return [...vals(e.left, depth + 1), ...vals(e.right, depth + 1)];
    if (ts.isNumericLiteral(e)) return [Number(e.text)];
    if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(e.operand)) {
        return [-Number(e.operand.text)];
    }
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return [e.text];
    if (ts.isTemplateExpression(e)) return [e.head.text + e.templateSpans.map((s) => '⟨⟩' + s.literal.text).join('')];
    if (ts.isIdentifier(e)) {
        const r = resolveIdent(e);
        if (r && !ts.isObjectLiteralExpression(r)) return vals(r, depth + 1);
    }
    return ['⟨⟩'];
}
const keyOf = (n) => (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isNumericLiteral(n) ? n.text : null);
/** خصائصُ النمط: الكائنُ بترتيبه (اللاحقُ يغلب)، والبديلان (`?:`) اتّحاد. */
const TOP_PAD = new Set(['padding', 'paddingTop', 'paddingBlock', 'paddingBlockStart']);
const PT = '⟨padTop⟩';
function styleOf(expr, depth = 0) {
    const props = new Map();
    expr = unwrap(expr);
    if (!expr || depth > 8) return props;
    if (ts.isIdentifier(expr)) {
        const r = resolveIdent(expr);
        return r ? styleOf(r, depth + 1) : props;
    }
    if (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression)) {
        const o = resolveIdent(expr.expression);
        const p = o && ts.isObjectLiteralExpression(o) && o.properties.find((q) => ts.isPropertyAssignment(q) && keyOf(q.name) === expr.name.text);
        return p ? styleOf(p.initializer, depth + 1) : props;
    }
    const alt = ts.isConditionalExpression(expr) ? [expr.whenTrue, expr.whenFalse]
        : ts.isBinaryExpression(expr) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken,
            ts.SyntaxKind.AmpersandAmpersandToken].includes(expr.operatorToken.kind) ? [expr.left, expr.right] : null;
    if (alt) {
        const ms = alt.map((x) => styleOf(x, depth + 1));
        for (const m of ms) {
            for (const [k, v] of m) props.set(k, [...(props.get(k) || []), ...v]);
        }
        if (ms.some((m) => m.has(PT)) && ms.some((m) => !m.has(PT))) props.set(PT, [...props.get(PT), 'none']);
        return props;
    }
    if (!ts.isObjectLiteralExpression(expr)) return props;
    for (const p of expr.properties) {
        if (ts.isPropertyAssignment(p)) {
            const k = keyOf(p.name);
            if (k) { props.set(k, vals(p.initializer)); if (TOP_PAD.has(k)) props.set(PT, props.get(k)); }
        } else if (ts.isShorthandPropertyAssignment(p)) {
            props.set(p.name.text, vals(p.name)); if (TOP_PAD.has(p.name.text)) props.set(PT, props.get(p.name.text));
        } else if (ts.isSpreadAssignment(p)) {
            const e = unwrap(p.expression);
            if (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'ovPad') {
                props.set('--taki-ov-pad', e.arguments.length ? vals(e.arguments[0]) : ['⟨⟩']);
            } else {
                const m = styleOf(e, depth + 1);
                for (const [k, v] of m) props.set(k, v);
                if (!m.size) props.set(PT, ['⟨⟩']);   // unreadable spread: effective top padding unknown
            }
        }
    }
    return props;
}

// ── العناصر ────────────────────────────────────────────────────────────────
const openingOf = (el) => (ts.isJsxElement(el) ? el.openingElement : el);
function attr(el, name) {
    for (const a of openingOf(el).attributes.properties) {
        if (ts.isJsxAttribute(a) && a.name.getText() === name) return a;
    }
    return null;
}
const infoCache = new Map();
function info(el) {
    if (infoCache.has(el)) return infoCache.get(el);
    const cls = new Set();
    const ca = attr(el, 'className');
    const add = (t) => t.split(/\s+/).filter(Boolean).forEach((x) => cls.add(x.split(':').pop()));
    const grab = (n) => {
        if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) add(n.text);
        else if (ts.isTemplateExpression(n)) {
            add(n.head.text);
            n.templateSpans.forEach((s) => { grab(s.expression); add(s.literal.text); });
        } else if (ts.isIdentifier(n)) { const r = resolveIdent(n); if (r && (ts.isStringLiteral(r) || ts.isNoSubstitutionTemplateLiteral(r) || ts.isTemplateExpression(r))) grab(r); }
        else ts.forEachChild(n, grab);
    };
    if (ca && ca.initializer) grab(ca.initializer);
    const sa = attr(el, 'style');
    const style = sa && sa.initializer && ts.isJsxExpression(sa.initializer) && sa.initializer.expression
        ? styleOf(sa.initializer.expression) : new Map();
    const v = { el, cls, style, tag: openingOf(el).tagName.getText() };
    infoCache.set(el, v);
    return v;
}
const S = (i, k) => i.style.get(k) || [];
const isZero = (x) => x === 0 || x === '0' || x === '0px';
const padTop = (i) => S(i, PT);
// GUARDS-2: every branch must carry the token
const allTok = (arr) => arr.length > 0 && arr.every((x) => typeof x === 'string' && x.includes(TOKEN));
const hdrOk = (x) => typeof x === 'string' && x.includes(HEADER_H) && x.includes(TOKEN);

// `.taki-overlay` ثابتٌ بملء الشاشة بصنفه (`styles.css`)، وموضعُه لا يُكتب مضمَّناً (②).
const isFixed = (i) => S(i, 'position').includes('fixed') || i.cls.has('fixed') || i.cls.has('taki-overlay');
const isFull = (i) => i.cls.has('taki-overlay') || S(i, 'inset').some(isZero) || i.cls.has('inset-0')
    || ['top', 'right', 'bottom', 'left'].every((k) => S(i, k).some(isZero))
    || (S(i, 'insetBlock').some(isZero) && S(i, 'insetInline').some(isZero))
    || (S(i, 'top').some(isZero) && S(i, 'left').some(isZero) && S(i, 'width').some((x) => /^100(%|vw|dvw)$/.test(String(x))) && S(i, 'height').some((x) => /^100(%|vh|dvh|svh|lvh)$/.test(String(x))))
    || (i.cls.has('inset-x-0') && i.cls.has('inset-y-0'))
    || (i.cls.has('top-0') && i.cls.has('left-0') && ['w-full', 'w-screen'].some((t) => i.cls.has(t)) && ['h-full', 'h-screen'].some((t) => i.cls.has(t)));
const isFlexOrGrid = (i) => S(i, 'display').some((x) => /flex|grid/.test(String(x)))
    || ['flex', 'inline-flex', 'grid'].some((t) => i.cls.has(t));
const isColumn = (i) => S(i, 'flexDirection').some((x) => /^column/.test(String(x)))
    || i.cls.has('flex-col') || i.cls.has('flex-col-reverse');
function vCentres(i) {
    if (!isFlexOrGrid(i)) return false;
    const c = (k) => S(i, k).includes('center');
    if (c('placeItems') || c('placeContent') || i.cls.has('place-items-center') || i.cls.has('place-content-center')) return true;
    return isColumn(i) ? c('justifyContent') || i.cls.has('justify-center')
        : c('alignItems') || c('alignContent') || i.cls.has('items-center') || i.cls.has('content-center');
}
function bottomAligned(i) {
    if (!isFlexOrGrid(i)) return false;
    const e = (k) => S(i, k).some((x) => x === 'flex-end' || x === 'end');
    return isColumn(i) ? e('justifyContent') || i.cls.has('justify-end') : e('alignItems') || i.cls.has('items-end');
}
/** مكوّنٌ مستورَدٌ يُرسَم بـ`createPortal` خارج أبيه (يُقرأ ملفُّه نفسُه). */
const portalCache = new Map();
function portals(i) {
    if (!/^[A-Z]/.test(i.tag)) return false;
    const sf = i.el.getSourceFile();
    let file = null;
    for (const s of sf.statements) {
        if (!ts.isImportDeclaration(s) || !s.importClause) continue;
        const c = s.importClause;
        const named = c.namedBindings && ts.isNamedImports(c.namedBindings)
            && c.namedBindings.elements.some((e) => e.name.text === i.tag);
        if ((c.name && c.name.text === i.tag) || named) file = moduleFile(sf.fileName, s.moduleSpecifier.text);
    }
    if (!file) return false;
    if (!portalCache.has(file)) {
        let found = false;
        const v = (n) => {
            if (!found && ts.isCallExpression(n) && /(^|\.)createPortal$/.test(n.expression.getText())) found = true;
            ts.forEachChild(n, v);
        };
        v(sourceOf(file));
        portalCache.set(file, found);
    }
    return portalCache.get(file);
}
const outOfFlow = (i) => S(i, 'position').some((x) => x === 'absolute' || x === 'fixed')
    || i.cls.has('absolute') || i.cls.has('fixed') || i.cls.has('taki-overlay')
    || ['style', 'script'].includes(i.tag) || portals(i);

function kids(el) {
    const out = [];
    const scan = (n) => {
        if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) { out.push(n); return; }
        if (ts.isJsxFragment(n)) { n.children.forEach(scan); return; }
        ts.forEachChild(n, scan);
    };
    if (ts.isJsxElement(el)) el.children.forEach(scan);
    return out;
}
function ancestors(el) {
    const out = [];
    for (let p = el.parent; p; p = p.parent) if (ts.isJsxElement(p)) out.push(p);
    return out;
}

const files = walk(root, ['src'], /\.tsx$/).map((f) => f.split(path.sep).join('/'));
const all = [];
for (const rel of files) {
    const visit = (n) => {
        if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) all.push(info(n));
        ts.forEachChild(n, visit);
    };
    visit(sourceOf(rel));
}

console.log('\nالحافّةُ العلويّة — المكوّنات');

// ── ① كلُّ نافذةٍ تتوسّط بطاقةً على `.taki-overlay` ───────────────────────
const OVERLAY_EXEMPT = {
    // عارضُ صورٍ بملء الشاشة، لا نافذةٌ ببطاقة: الصورةُ تُصغَّر لتسع الشاشة و
    // `overflow: hidden` فلا شيءَ يُمرَّر إليه، وأزرارُه العلويّة تُفحص في ③ أدناه.
    'src/components/ImageZoomViewer.tsx': 1,
};
{
    const centred = all.filter((i) => isFixed(i) && isFull(i) && vCentres(i) && !i.cls.has('taki-overlay'));
    const bad = centred.filter((i) => !OVERLAY_EXEMPT[fileOf(i.el)]);
    check(`كلُّ نافذةٍ بملء الشاشة تتوسّط بطاقةً تستعمل \`.taki-overlay\` (فُحص ${all.length} عنصراً)`, bad.length === 0,
        bad.map((i) => where(i.el)).join(' · ') + ' — التوسيطُ بالمحاذاة يفيض من الطرفين فيُقصّ رأسُ البطاقة');
    for (const [f, n] of Object.entries(OVERLAY_EXEMPT)) {
        const hit = centred.filter((i) => fileOf(i.el) === f);
        check(`  واستثناءُ «${f}» ما زال يطابق ما استُثني له`, hit.length === n
            && hit.every((i) => S(i, 'overflow').includes('hidden')),
            `يطابق ${hit.length} — استثناءٌ لا يطابق شيئاً يُحذف، وما زاد عليه يُراجَع`);
    }
}

// ── ② شكلُ النافذة وبطاقتها ────────────────────────────────────────────────
const OV_STYLE_BANNED = /^(position|inset|insetBlock|insetInline|top|right|bottom|left|display|flexDirection|flexWrap|flexFlow|alignItems|justifyContent|alignContent|placeItems|placeContent|padding|paddingTop|paddingRight|paddingBottom|paddingLeft|paddingBlock|paddingBlockStart|paddingBlockEnd|paddingInline|paddingInlineStart|paddingInlineEnd|overflow|overflowX|overflowY|overscrollBehavior|overscrollBehaviorY)$/;
const CSS_TXT = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const projectBanned = (cls) => { const re = new RegExp('\\.' + cls.replace(/[^\w-]/g, (c) => '\\' + c) + '(?![\\w-])[^{}]*\\{([^{}]*)\\}', 'g'); let m; while ((m = re.exec(CSS_TXT))) if (/(^|;)\s*(position|inset|top|display|flex-direction|flex-flow|align-items|align-content|justify-content|place-items|place-content|padding[\w-]*|overflow[\w-]*)\s*:/.test(m[1])) return true; return false; };
const OV_TW_BANNED = /^(fixed|absolute|relative|static|sticky|inset(-[xy])?-.+|(top|right|bottom|left|start|end)-.+|flex|inline-flex|grid|block|flex-(row|col)(-reverse)?|flex-wrap|items-.+|justify-.+|content-.+|place-.+|p[trblxyse]?-.+|overflow(-[xy])?-.+|overscroll(-[xy])?-.+)$/;
{
    const overlays = all.filter((i) => i.cls.has('taki-overlay'));
    const bad = [];
    for (const i of overlays) {
        const st = [...i.style.keys()].filter((k) => OV_STYLE_BANNED.test(k));
        const tw = [...i.cls].filter((t) => OV_TW_BANNED.test(t) || (t !== 'taki-overlay' && projectBanned(t)));
        if (st.length || tw.length) bad.push(`${where(i.el)}: ${[...st, ...tw].join(', ')}`);
    }
    check(`النوافذ (${overlays.length}) لا تكتب ما يضبطه الصنف (الموضع · المحاذاة · الحشوة · التمرير)`,
        overlays.length > 0 && bad.length === 0,
        bad.join('\n      ') + '\n      المحاذاةُ تُعيد الفيضَ من الطرفين، والحشوةُ تُضبط بـ`ovPad(n)`');

    const noCard = [];
    for (const i of overlays) {
        const ks = kids(i.el).map(info);
        const cards = ks.filter((k) => k.cls.has('taki-overlay-card'));
        const loose = ks.filter((k) => !k.cls.has('taki-overlay-card') && !outOfFlow(k));
        if (!cards.length || loose.length) {
            noCard.push(`${where(i.el)}: ${cards.length ? 'وبجانبها ' + loose.map((k) => where(k.el)).join(', ') : 'بلا بطاقة (تُكتب ابناً حرفيّاً في JSX الملفّ نفسِه — `{children}` ومكوّنٌ آخر لا يُتتبَّعان)'}`);
        }
    }
    check('  وكلُّ ما يجري فيها بطاقةٌ `taki-overlay-card` (والمنفصلُ مطلقُ الموضع)', noCard.length === 0,
        noCard.join('\n      ') + '\n      `margin: auto` على البطاقة هو ما يوسّطها ويُبقي رأسَها عند الحافّة');

    const cards = all.filter((i) => i.cls.has('taki-overlay-card'));
    const orphan = [], margin = [], cap = [];
    for (const c of cards) {
        const parent = ancestors(c.el)[0];
        if (!parent || !info(parent).cls.has('taki-overlay')) orphan.push(where(c.el));
        const m = [...c.style.keys()].filter((k) => /^margin/.test(k));
        const mt = [...c.cls].filter((t) => /^-?m[trblxyse]?-/.test(t));
        if (m.length || mt.length) margin.push(`${where(c.el)}: ${[...m, ...mt].join(', ')}`);
        const vh = [...S(c, 'maxHeight'), ...[...c.cls].filter((t) => /^max-h-/.test(t))]
            .filter((x) => typeof x === 'string' && (/v?h\b|vh/.test(x) || x === 'max-h-screen'));
        const badCap = vh.filter((x) => /vh/.test(x) && !/100%/.test(x) || x === 'max-h-screen');
        if (badCap.length) cap.push(`${where(c.el)}: ${badCap.join(', ')}`);
    }
    check(`البطاقات (${cards.length}) ابنٌ مباشرٌ لنافذة`, cards.length > 0 && orphan.length === 0,
        orphan.join(' · ') + ' — البطاقةُ ابنٌ حرفيٌّ لعنصر `taki-overlay` في JSX الملفّ نفسِه (`{children}` ومكوّنٌ آخر لا يُتتبَّعان)');
    check('  ولا هامشَ عليها (الهامشُ التلقائيّ من الصنف هو التوسيط)', margin.length === 0, margin.join(' · '));
    check('  وسقفُ ارتفاعها بنسبةٍ من الشاشة يُحَدّ بـ`100%` (صندوقُ النافذة الآمن)', cap.length === 0,
        cap.join(' · ') + ' — اكتب `min(90vh, 100%)`: ٩٠٪ من شاشةٍ قد تتجاوز ما بين الشريطين فتتمرّر النافذةُ والبطاقةُ معاً');
}

// ── ③ ما يثبت أعلى الشاشة ─────────────────────────────────────────────────
// `fixed` غيرُ ممتدٍّ عليها، و`absolute` مرجعُه طبقةٌ ثابتةٌ بملء الشاشة (نافذة ·
// شاشةٌ كاملة · العارضُ المستثنى): مرجعُ الاثنين أعلى الشاشة نفسُه.
const posOf = (i) => {
    if (i.cls.has('taki-overlay')) return ['fixed'];
    const s = S(i, 'position').filter((x) => typeof x === 'string');
    return s.length ? s : ['relative', 'absolute', 'fixed', 'sticky'].filter((t) => i.cls.has(t));
};
{
    const pinned = all.filter((i) => isFixed(i) && !isFull(i));
    const inLayer = all.filter((i) => posOf(i).includes('absolute') && !isFull(i)).filter((i) => {
        const cb = ancestors(i.el).map(info).find((a) => posOf(a).length);   // أقربُ أبٍ مُموضَع
        return !!cb && isFixed(cb) && isFull(cb);
    });
    const bad = [];
    const first = (x) => (typeof x === 'string' ? x.trim().split(/\s+(?![^(]*\))/)[0] : x);
    for (const i of [...pinned, ...inLayer]) {
        const tops = S(i, 'top').length ? S(i, 'top') : S(i, 'insetBlockStart').length ? S(i, 'insetBlockStart')
            : S(i, 'insetBlock').length ? S(i, 'insetBlock').map(first) : S(i, 'inset').map(first).filter((x) => x !== 'auto');
        const tw = [...i.cls].filter((t) => /^top-/.test(t)).concat([...i.cls].filter((t) => /^inset-(y-)?(?!0$)[^xy]/.test(t) || /^inset-y-/.test(t)).map((t) => t.replace(/^inset-(y-)?/, 'top-')));
        if (!tops.length && !tw.length) continue;                   // مثبَّتٌ بالأسفل
        if (tops.some((x) => typeof x === 'string' && /%/.test(x) && !/var\(/.test(x))) continue;   // وسطُ الشاشة
        const ok = tops.every((x) => (typeof x === 'string' && x.includes(TOKEN)) || hdrOk(x) || (isZero(x) && allTok(padTop(i))))
            && tw.every((t) => t === 'top-0' && allTok(padTop(i)));
        if (!ok) bad.push(`${where(i.el)} (top: ${[...tops, ...tw].join(' | ')})`);
    }
    check(`ما يثبت أعلى الشاشة يبدأ من \`var(--taki-safe-top)\` (${pinned.length} ثابتاً · ${inLayer.length} مطلقاً داخل طبقة)`,
        bad.length === 0,
        bad.join('\n      ') + '\n      رقمٌ مكتوبٌ باليد يقع تحت الشريط في غلافٍ ويبتعد عنه في آخر');
}

// ── ④ الرؤوسُ اللاصقة ─────────────────────────────────────────────────────
const scrolls = (i) => i.cls.has('taki-overlay')
    || ['overflow', 'overflowY', 'overflowX'].some((k) => S(i, k).some((x) => /^(auto|scroll|hidden)$/.test(String(x))))
    || [...i.cls].some((t) => /^overflow(-[xy])?-(auto|scroll|hidden)$/.test(t));
const inOverlay = (el) => [el, ...ancestors(el)].some((a) => {
    const c = info(a).cls;
    return c.has('taki-overlay') || c.has('taki-overlay-card') || c.has('taki-sheet-panel');
});
{
    const stickies = all.filter((i) => S(i, 'position').includes('sticky') || i.cls.has('sticky'));
    const bad = [];
    let atTop = 0;
    for (const i of stickies) {
        const tops = S(i, 'top');
        const tw = [...i.cls].filter((t) => /^top-/.test(t));
        if (!tops.length && !tw.length) continue;                   // يلصق بالأسفل
        atTop++;
        const zero = tops.some(isZero) || tw.includes('top-0');
        const follows = tops.length > 0 && tops.every((x) => typeof x === 'string' && (x.includes(TOKEN) || hdrOk(x)));
        if (follows && !tw.length) continue;
        if (zero && !tops.some((x) => !isZero(x))) {
            if (allTok(padTop(i))) continue;                     // يحمل الحافّةَ في حشوته
            const box = ancestors(i.el).map(info).find(scrolls);   // يلصق بحاويةٍ لا بالشاشة
            if (box && (inOverlay(box.el) || allTok(padTop(box)))) continue;
            bad.push(`${where(i.el)}: \`top: 0\` بلا حافّة، وحاويتُه ${box ? where(box.el) + ' لا تبدأ تحت الشريط' : 'الشاشةُ نفسُها'}`);
        } else {
            bad.push(`${where(i.el)}: \`top: ${[...tops, ...tw].join(' | ')}\` — اكتب \`var(--taki-header-h, var(--taki-safe-top))\` تحت رأسٍ يُقاس`);
        }
    }
    check(`الرؤوسُ اللاصقة بالأعلى (${atTop}) تبدأ تحت الشريط`, atTop > 0 && bad.length === 0,
        bad.join('\n      ') + '\n      رأسٌ عند `top: 0` يقف تحت ساعة الجوّال حيث تمتدّ الصفحةُ تحتها');
}

// ── ⑤ الشاشاتُ الكاملة غيرُ النوافذ (محرّراتٌ · كاميرا · أدراج · أوراق) ──
{
    const screens = all.filter((i) => isFixed(i) && isFull(i) && !i.cls.has('taki-overlay') && !vCentres(i));
    const bad = [];
    for (const i of screens) {
        const ks = kids(i.el).map(info).filter((k) => !outOfFlow(k));
        if (!kids(i.el).length) continue;                           // خلفيّةٌ معتّمة بلا محتوى
        if (bottomAligned(i)) {
            // ورقةٌ من الأسفل: سقفُ ارتفاعها يُبقي فوقها ما يتجاوز الشريط.
            const one = (x) => { const m = /^(\d+(?:\.\d+)?)[dsl]?vh$/.exec(String(x).trim()); return !!m && Number(m[1]) <= 92; };
            const capped = (x) => {
                if (one(x)) return true;
                const m = /^min\(([\s\S]*)\)$/.exec(String(x).trim());
                if (!m) return false;
                const args = []; let d = 0, cur = '';
                for (const ch of m[1]) { if (ch === '(') d++; else if (ch === ')') d--; if (ch === ',' && d === 0) { args.push(cur); cur = ''; } else cur += ch; }
                args.push(cur);
                return args.some(one);
            };
            const loose = ks.filter((k) => !k.cls.has('taki-sheet-panel')
                && !S(k, 'maxHeight').some((x) => typeof x === 'string' && capped(x))
                && ![...k.cls].some((t) => { const m = /^max-h-\[(.+)\]$/.exec(t); return !!m && capped(m[1].replace(/_/g, ' ')); }));
            if (loose.length) bad.push(`${where(i.el)}: ورقةٌ بلا سقفٍ ≤ ٩٢٪ (${loose.map((k) => where(k.el)).join(', ')}) — المقروء: \`maxHeight: 'Nvh' | 'min(Nvh, …)'\` · \`max-h-[Nvh]\` · \`taki-sheet-panel\``);
            continue;
        }
        // الحافّةُ في حشوة الشاشة أو في رأسها: أوّلُ ما يجري فيها، ثمّ أوّلُ ما
        // يجري في ذاك (غلافٌ يحمل الرأس). 🪤 لا في أيّ ابنٍ عميق، ولا في ارتفاعٍ:
        // رمزٌ في `height` الرأس وحده يوسّطه في مساحةٍ أطول فيبقى نصفُه تحت الشريط.
        const chain = [];
        for (let k = i; k && chain.length < 6; k = kids(k.el).map(info).find((x) => !outOfFlow(x))) chain.push(k);
        if (!chain.some((k) => allTok(padTop(k)))) {
            bad.push(`${where(i.el)}: لا هي ولا رأسُها (${chain.slice(1).map((k) => where(k.el)).join(' ← ') || 'بلا رأس'}) يبدأ من \`var(--taki-safe-top)\``);
        }
    }
    check(`الشاشاتُ الكاملة (${screens.length}) تحمل الحافّةَ في رأسها أو تكون ورقةً بسقف`, bad.length === 0,
        bad.join('\n      '));
}

// ── ⑥ مقاسُ الرأس `--taki-header-h` يكتبه الرأسُ ويقرؤه ما يلصق تحته ───────
{
    const HOOK = 'src/hooks/useHeaderHeightRef.ts';
    const hookThere = fs.existsSync(path.join(root, HOOK));
    let writes = false, observes = false;
    const v = (n) => {
        if (ts.isStringLiteral(n) && n.text === '--taki-header-h') writes = true;
        if (ts.isNewExpression(n) && n.expression.getText() === 'ResizeObserver') observes = true;
        ts.forEachChild(n, v);
    };
    if (hookThere) v(sourceOf(HOOK));
    check('`useHeaderHeightRef` يكتب `--taki-header-h` ويتبع تغيّرَه بـ`ResizeObserver`', writes && observes,
        hookThere ? `${HOOK}: لا يكتب المتغيّرَ أو لا يراقب المقاس` : `الملفُّ غائب: ${HOOK} — إن نُقل فحدّث مسارَه هنا (scripts/check-top-edge-layout.js)`);
    // `ref={h}` حيث `h = useHeaderHeightRef()`، أو مدموجاً `useMergedRef(useHeaderHeightRef(), …)`
    // (رأسٌ يقيس نفسَه ويطالب باللوح معاً)، أو دالّةً تنادي `ref` الخطّاف.
    const isHook = (e, depth = 0) => {
        e = unwrap(e);
        if (e && ts.isIdentifier(e)) e = resolveIdent(e);
        if (!e || depth > 4 || !ts.isCallExpression(e)) return false;
        const callee = e.expression.getText();
        if (callee === 'useHeaderHeightRef') return true;
        return callee === 'useMergedRef' && e.arguments.some((a) => isHook(a, depth + 1));
    };
    const hooked = (i) => {
        const a = attr(i.el, 'ref');
        let x = a && a.initializer && ts.isJsxExpression(a.initializer) && unwrap(a.initializer.expression);
        if (x && ts.isIdentifier(x)) x = resolveIdent(x);
        if (!x) return false;
        if (isHook(x)) return true;
        if (ts.isArrowFunction(x) || ts.isFunctionExpression(x)) {
            let calls = false;
            const v = (n) => { if (ts.isCallExpression(n) && isHook(n.expression)) calls = true; ts.forEachChild(n, v); };
            v(x.body);
            return calls;
        }
        return false;
    };
    const SHAPE = 'المتوقَّع `ref={h}` بـ`h = useHeaderHeightRef()` أو `useMergedRef(useHeaderHeightRef(), …)` أو دالّةٌ تنادي `h(el)`';
    const inFile = (f) => all.filter((i) => fileOf(i.el) === f);
    check('  رأسُ التطبيق `.premium-bar` في `Navbar` يقيس نفسَه',
        inFile('src/components/Navbar.tsx').some((i) => i.cls.has('premium-bar') && hooked(i)), `src/components/Navbar.tsx — ${SHAPE}`);
    check('  ورأسُ لوحة الإدارة اللاصق يقيس نفسَه',
        inFile('src/pages/AdminDashboard.tsx').some((i) => S(i, 'position').includes('sticky') && hooked(i)), `src/pages/AdminDashboard.tsx — ${SHAPE}`);
    for (const f of ['src/pages/Home.tsx', 'src/pages/admin/AdminBuyers.tsx']) {
        check(`  و«${path.basename(f)}» يلصق تحت الرأس المقيس لا تحت الشريط وحده`,
            inFile(f).some((i) => S(i, 'position').includes('sticky') && S(i, 'top').some((x) => String(x).includes(HEADER_H))),
            'تحت الشريط وحده يختفي الصفُّ خلف الرأس');
    }
}

// ── ⑦ صفحاتٌ بلا رأسٍ ملوّن ─────────────────────────────────────────────
{
    const inFile = (f) => all.filter((i) => fileOf(i.el) === f);
    const users = all.filter((i) => i.cls.has('page-safe-top'));
    const beaten = users.filter((i) => padTop(i).length);
    check(`\`page-safe-top\` مستعملٌ (${users.length}) ولا تهزمه حشوةٌ مضمَّنة`, users.length > 0 && beaten.length === 0,
        beaten.map((i) => where(i.el)).join(' · ') + ' — `padding` المضمَّن يعلو على الصنف (قِيس: الزرُّ عند صفر)');
    const back = inFile('src/pages/MyComplaints.tsx').filter((i) => i.tag === 'button'
        && S(i, 'width').some((x) => typeof x === 'number' && x >= 44) && S(i, 'flexShrink').some(isZero));
    check('«شكواي»: زرُّ الرجوع ٤٤ بكسل فأكثر ولا ينكمش (أبل HIG · WCAG 2.5.5)', back.length > 0,
        'قِيس بلا `flexShrink: 0`: عرضُه ٢٧ بكسل بدل ٤٤');
    // شاشاتٌ بلا رأس في صفحاتٍ رأسُها يُرسم بعد البيانات أو لا رأسَ لها: نصُّها
    // كان عند صفر. 🪤 العددُ **تامّ** لا أدنى: بأدنى كانت إزالةُ الحافّة من شاشةٍ
    // تمرّ ما دامت جاراتُها تحملها (قِيس في «الاشتراك»: أربعٌ والحدُّ اثنتان).
    const VIEWS = {
        'src/pages/Notifications.tsx': 2,    // التحميل · الزائر
        'src/pages/MyComplaints.tsx': 1,     // الزائر (والصفحةُ بـ`page-safe-top` أعلاه)
        'src/pages/Bookings.tsx': 1,         // الزائر (والرأسُ اللاصق في ④)
        'src/pages/Subscription.tsx': 2,     // ليس متجراً · الصفحة (v17.45: صفحةٌ واحدةٌ لكلّ حالٍ ولكلّ بابِ شراء)
    };
    for (const [f, n] of Object.entries(VIEWS)) {
        if (!fs.existsSync(path.join(root, f))) {
            check(`  «${path.basename(f)}»: شاشاتُها بلا رأس (${n}) تبدأ تحت الشريط`, false,
                `الملفُّ غائب: ${f} — نُقل أو أُزيل؛ العدُّ لكلّ ملفٍّ في \`VIEWS\` (scripts/check-top-edge-layout.js)، فانقل سطرَه مع شاشاته`);
            continue;
        }
        const got = inFile(f).filter((i) => !isFixed(i) && !S(i, 'position').includes('sticky') && allTok(padTop(i)));
        check(`  «${path.basename(f)}»: شاشاتُها بلا رأس (${n}) تبدأ تحت الشريط`, got.length === n,
            `وُجد ${got.length}: ${got.map((i) => where(i.el)).join(' · ') || '—'} — نقصٌ يعني شاشةً عادت تحت الشريط أو نُقلت إلى ملفٍّ آخر (العدُّ لكلّ ملفٍّ في \`VIEWS\` — scripts/check-top-edge-layout.js)، وزيادةٌ مقصودة تُحدَّث هنا`);
    }
}

console.log(`\n${fail ? '❌' : '✅'} الحافّةُ العلويّة (المكوّنات): ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
