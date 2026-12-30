#!/usr/bin/env node
/**
 * audit-i18n.js — نصٌّ عربيٌّ يراه المستخدم بلا مقابلٍ إنجليزيّ (v17.22 · أُعيدت كتابتُه v17.41)
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر: «تأكّد أن كلَّ شيءٍ يُترجَم عدا ما لا يُترجَم».
 *
 * كانت الصيغةُ الأولى تخمّن من الأسطر المجاورة (١٣٣ موضعاً أكثرُها كاذب، وتفوتها حواراتٌ
 * كاملة). وهذه تقرأ شجرةَ الكود: لكلّ نصٍّ عربيٍّ يُسأل — أين مقابلُه الإنجليزيّ؟
 *   · الفرعُ الآخر من شرطٍ (`isRTL ? 'ع' : 'en'`)، أو كتلةٌ يحكمها شرطُ لغة.
 *   · أخٌ في نداءٍ أو مصفوفةٍ أو كائن (`t('ع', 'en')` · `['ع', 'en']` · `{ ar, en }`).
 * وما لا مقابلَ له موضعٌ يراه من واجهتُه إنجليزيّةٌ بالعربيّة.
 *
 * ولا تُحسب: لوحةُ الأدمن (عربيّةٌ عمداً) · الوثائقُ القانونيّة (لها نسخُها) · كلماتُ البحث التي
 * **يكتبها** المستخدم · وسجلُّ المطوّر (`console` · `logger` · `throw`).
 *
 *   node scripts/audit-i18n.js            القائمةُ كاملة
 *   node scripts/audit-i18n.js --count    العددُ لكلّ ملفّ
 *   node scripts/audit-i18n.js --check    الحارس (في `npm test`): لا موضعَ يزيد على `ON_PURPOSE`، ولا سطرَ فيها لم يعد له محلّ
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const { walk } = require('./lib/walk');

const ROOT = path.join(__dirname, '..');
const AR = /[\u0621-\u064A]{2}|ر\.س/;
const LATIN = /[A-Za-z]/;
const EXCLUDE = /^src\/(pages\/admin\/|components\/admin\/|pages\/legal\/|data\/)/;
const LANG = /isRTL|isAr\b|isArabic|language|\blang\b|\brtl\b|\bar\b/i;
const QUIET = /^(console\.\w+|logger\.\w+|log\w*|warn|debug|Error|TypeError|RegExp|captureException|reportError)$/;

const isText = (n) => ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n) || ts.isJsxText(n);
const textOf = (n) => (ts.isTemplateExpression(n) ? n.head.text + n.templateSpans.map((s) => '…' + s.literal.text).join('') : n.text);
const isLatin = (s) => LATIN.test(s) && !AR.test(s);

/** أفي هذا الفرع نصٌّ كهذا يُقرأ؟ (لا اسمُ متغيّر). */
const says = (node, like) => {
    let yes = false;
    const see = (n) => { if (yes) return; if (isText(n) && like(textOf(n))) { yes = true; return; } ts.forEachChild(n, see); };
    see(node);
    return yes;
};
const saysLatin = (node) => says(node, isLatin);

/** نصٌّ يُبنى: حرفيٌّ · قالبٌ · وصلٌ بـ`+` · أو اختيارٌ بين نصّين — لا كائنُ خيارات. */
const isTextExpr = (n) => {
    if (isText(n)) return true;
    if (ts.isParenthesizedExpression(n)) return isTextExpr(n.expression);
    if (ts.isBinaryExpression(n)) return n.operatorToken.kind === ts.SyntaxKind.PlusToken && (isTextExpr(n.left) || isTextExpr(n.right));
    return ts.isConditionalExpression(n) && (isTextExpr(n.whenTrue) || isTextExpr(n.whenFalse));
};
/** وما فيه عربيٌّ وإنجليزيٌّ معاً نصٌّ آخر مترجَمٌ في نفسه، لا مقابلُ جاره. */
const english = (n) => isTextExpr(n) && saysLatin(n) && !says(n, (s) => AR.test(s));
/** كلمةٌ برمجيّةٌ وحدها (`act('saveOnly', 'حفظ التعديل فقط')`) ليست ترجمةَ جارها، إلّا في دالّة الترجمة: `t('إلى', 'to')`. */
const isCode = (n) => ts.isStringLiteral(n) && /^[a-z][A-Za-z0-9_:-]*$/.test(n.text);
/** فرعٌ عربيٌّ كلُّه: شرطُ لغةٍ فرعاه عربيّان لم يُترجم شيئاً. */
const allArabic = (n) => isText(n) && AR.test(textOf(n)) && !saysLatin(n);
/** `HINT_AR` ومعه `HINT_EN` · `capMsgAr` ومعه `capMsgEn` · `ar` ومعه `en`. */
const twinOf = (name) => (/_AR$/.test(name) ? name.replace(/_AR$/, '_EN') : /Ar$/.test(name) ? name.replace(/Ar$/, 'En') : name === 'ar' ? 'en' : /^AR_/.test(name) ? name.replace(/^AR_/, 'EN_') : '');

/** `[الموضع, النصّ]` لكلّ نصٍّ عربيٍّ بلا مقابل. */
const auditSource = (file, src) => {
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.ES2022, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const hits = [];
    const translated = (node) => {
        let at = node;
        for (let up = node.parent; up; at = up, up = up.parent) {
            if (ts.isConditionalExpression(up) && at !== up.condition) {
                const other = at === up.whenTrue ? up.whenFalse : up.whenTrue;
                // وشرطٌ ليس شرطَ لغةٍ ترجمةٌ حين يقابل النصَّ نصٌّ — لا حين تكون في الفرع الآخر كلمةٌ إنجليزيّةٌ من شاشةٍ أخرى
                if ((LANG.test(up.condition.getText(sf)) && !(allArabic(at) && allArabic(other))) || (isTextExpr(at) && english(other))) return true;
            }
            if (ts.isIfStatement(up) && at !== up.expression && LANG.test(up.expression.getText(sf))) return true;
            if (ts.isBinaryExpression(up) && at === up.right && LANG.test(up.left.getText(sf)) && up.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return true;
            if (ts.isCallExpression(up) && at !== up.expression) {
                if (QUIET.test(up.expression.getText(sf))) return true;
                if (up.arguments.some((a) => a !== at && english(a) && (!isCode(a) || /^(t|tr)$/.test(up.expression.getText(sf))))) return true;
            }
            if (ts.isNewExpression(up) && QUIET.test(up.expression.getText(sf))) return true;
            if (ts.isArrayLiteralExpression(up) && up.elements.some((e) => e !== at && english(e))) return true;
            if (ts.isVariableDeclaration(up) && ts.isIdentifier(up.name)) {
                const twin = twinOf(up.name.text);
                if (twin && new RegExp(`\\b${twin}\\b`).test(src)) return true;
            }
            if (ts.isObjectLiteralExpression(up)) {
                const name = at.name ? at.name.getText(sf) : '';
                if (/ar$|_ar\b|^ar/i.test(name) && up.properties.some((p) => p !== at && p.name && /en$|^en/i.test(p.name.getText(sf)))) return true;
            }
            if (ts.isFunctionLike(up) || ts.isBlock(up)) {
                // `if (isRTL) return 'ع'; return 'en';` — والعكس: الأخُ الذي يسبقه يحكمه شرطُ لغة
                if (ts.isBlock(up)) {
                    const i = up.statements.indexOf(at);
                    if (i > 0 && up.statements.slice(0, i).some((s) => ts.isIfStatement(s) && LANG.test(s.expression.getText(sf)) && saysLatin(s.thenStatement) && /return/.test(s.thenStatement.getText(sf)))) return true;
                }
            }
        }
        return false;
    };
    /** ما يُقارَن به أو يُبحث به ليس معروضاً: مفتاحُ كائن · طرفُ مقارنة · وسيطُ بحث. */
    const notShown = (node) => {
        const p = node.parent;
        if (ts.isPropertyAssignment(p) && p.name === node) return true;
        if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken].includes(p.operatorToken.kind)) return true;
        if (ts.isCaseClause(p) || ts.isLiteralTypeNode(p) || ts.isImportDeclaration(p)) return true;
        if (ts.isCallExpression(p) && ts.isPropertyAccessExpression(p.expression) && /^(includes|startsWith|endsWith|indexOf|replace|replaceAll|split|test|match)$/.test(p.expression.name.text)) return true;
        return false;
    };
    const see = (n) => {
        if (isText(n) && AR.test(textOf(n))) {
            if (!notShown(n) && !translated(n)) {
                const { line } = sf.getLineAndCharacterOfPosition(n.getStart(sf));
                hits.push({ file, line: line + 1, text: textOf(n).replace(/\s+/g, ' ').trim() });
            }
            if (!ts.isTemplateExpression(n)) return;
        }
        ts.forEachChild(n, see);
    };
    see(sf);
    return hits;
};

const audit = (read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8')) => walk(ROOT, ['src'], /\.tsx?$/)
    .map((f) => f.split(path.sep).join('/'))
    .filter((f) => !EXCLUDE.test(f) && !f.endsWith('.d.ts'))
    .flatMap((f) => auditSource(f, read(f)));

/**
 * ما بقي عربيّاً عن قصدٍ — وسببُه. يزيد عددُ ملفٍّ ⇒ يقف البناء: نصٌّ جديدٌ بلا مقابل.
 * وينقص ⇒ يقف أيضاً حتى يُخفض هنا، فلا يبقى مكانٌ يختبئ فيه النصُّ التالي.
 */
const ON_PURPOSE = {
    'src/services/registerReader/certificate.ts': [123, 'كلماتُ الشهادة كما تُطبع عليها: يُبحث عنها في الصورة ولا تُعرض'],
    'src/utils/arPlural.ts': [125, 'جداولُ الجمع العربيّ — والإنجليزيُّ له `enCount`'],
    'src/repositories/operationsRepository.ts': [28, 'شاشاتُ الإدارة وحدها'],
    'src/repositories/outageCreditRepository.ts': [16, 'شاشاتُ الإدارة وحدها'],
    'src/utils/invoice.ts': [18, 'الفاتورةُ الضريبيّة لاشتراك تاكي — مستندٌ عربيٌّ بنظامه'],
    'src/context/AppContext.tsx': [14, 'تصفّحُ المدير بحساب غيره (١٣) · والاسمُ المحفوظ «مستخدم» يُترجَم عند العرض بـ`shownName`'],
    'src/repositories/contestRepository.ts': [12, 'أخطاءُ شاشة المسابقات في الإدارة · وعنوانُ إعلانها، وإنجليزيُّه في `p_meta`'],
    'src/pages/AdminDashboard.tsx': [9, 'لوحةُ الإدارة'],
    'src/services/platformSettingWrite.ts': [6, 'حفظُ إعدادات المنصّة — للإدارة'],
    'src/boot-watchdog.ts': [3, 'شاشةُ تعذّر الفتح: باللغتين معاً، قبل أن تُعرف اللغة'],
    'src/components/MySubscriptionInvoices.tsx': [1, 'عنوانُ الفاتورة الضريبيّة لاشتراك تاكي — مستندٌ عربيٌّ بنظامه'],
    'src/utils/subscriptionGrant.ts': [18, 'منحُ باقةٍ أو أيّامٍ من لوحة المدير — وحدها'],
    'src/repositories/subscriptionAdminRepository.ts': [6, 'رسائلُ لوحة المدير وحدها'],
    'src/repositories/subscriptionPayAdminRepository.ts': [14, 'رسائلُ لوحة المدير وحدها'],
    'src/repositories/packageRepository.ts': [2, 'رفضُ حفظ الباقات — لوحةُ المدير وحدها'],
    'src/repositories/hiddenDealsRepository.ts': [7, 'إخفاءُ العروض ورفعُه — لوحةُ المدير وحدها'],
    'src/context/authListener.ts': [1, 'الاسمُ المحفوظ «مستخدم» — يُترجَم عند العرض بـ`shownName`'],
    'src/context/stopImpersonating.ts': [1, 'رجوعُ المدير إلى حسابه'],
    'src/repositories/userRepository.ts': [1, 'الاسمُ المحفوظ «مستخدم» — يُترجَم عند العرض بـ`shownName`'],
    'src/services/adminService.ts': [1, 'شاشاتُ الإدارة وحدها'],
    'src/services/moderationService.ts': [1, 'سببُ رفض صورةٍ في طابور البلاغات — يقرؤه المدير وحده'],
    'src/services/dealService.ts': [1, 'خريطةُ لوحة المفاتيح في البحث'],
    'src/utils/pageLang.ts': [1, 'الاسمُ المحفوظ الذي تُترجمه `shownName`'],
    'src/utils/printInvoice.ts': [1, 'قالبُ الفاتورة — وكلُّ سطرٍ فيه باللغتين من جدوله'],
};

/** الفرقُ بين المقيس وما كُتب: `[ملفّ, المقيس, المكتوب]`. */
const drift = (hits, onPurpose) => {
    const got = {};
    for (const h of hits) got[h.file] = (got[h.file] || 0) + 1;
    return [...new Set([...Object.keys(got), ...Object.keys(onPurpose)])]
        .map((f) => [f, got[f] || 0, onPurpose[f] ? onPurpose[f][0] : 0]).filter(([, a, b]) => a !== b);
};

module.exports = { auditSource, audit, drift, ON_PURPOSE };

/** الحارس: القارئُ يُقاس أوّلاً (يُمسك الناقصَ ولا يتّهم المترجَم)، ثمّ يُقاس المصدرُ به. */
const guard = () => {
    let bad = 0;
    const check = (name, ok, detail = '') => { console.log(`  ${ok ? '✓' : '✗'} ${name}${ok || !detail ? '' : `\n      ${detail}`}`); if (!ok) bad++; };
    const found = (src) => auditSource('src/x.tsx', src).map((h) => h.text);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    console.log('🌐 كلُّ نصٍّ يراه المستخدمُ باللغتين');
    check('القارئُ يُمسك نصّاً بلا مقابل: في رسالةٍ وعنصرٍ وقالبٍ وسمة', same(found(`
        customAlert('تعذّر الحفظ');
        const a = <b title="عنوانٌ هنا">نصٌّ هنا</b>;
        const c = \`بقي \${n} يوماً\`;`), ['تعذّر الحفظ', 'عنوانٌ هنا', 'نصٌّ هنا', 'بقي … يوماً']));
    check('ولا يتّهم المترجَم: شرطُ لغةٍ · `t(ع، en)` · `{ ar, en }` · رجوعٌ يحكمه شرط · ولا سجلَّ المطوّر', same(found(`
        customAlert(isRTL ? 'تعذّر الحفظ' : 'Could not save');
        const a = t('حفظ', 'Save'), b = { ar: 'حفظ', en: 'Save' };
        const f = (isRTL) => { if (!isRTL) return 'Save'; return 'حفظ'; };
        console.warn('للمطوّر وحده');`), []));
    check('وشرطٌ ليس شرطَ لغةٍ لا يُعدّ ترجمة', same(found("const a = ready ? 'جاهزٌ الآن' : 'ينتظر قليلاً';"), ['جاهزٌ الآن', 'ينتظر قليلاً']));
    check('ولا يُعدّ مقابلاً: إنجليزيٌّ مترجَمٌ في الفرع الآخر · ولا كلمةٌ في شاشةٍ أخرى من الشرط (سعرُ البطاقة v17.44)', same(found(`
        const a = many ? (isRTL ? \`من \${n} ر.س\` : \`From \${n} SAR\`) : \`\${n} ر.س\`;
        const b = open ? <Lock note="يُفتح بعد التوثيق" /> : <p className="card">Later</p>;`), ['… ر.س', 'يُفتح بعد التوثيق']));
    check('ومقابلٌ من حرفٍ واحدٍ مقابل: `t(…متر, …m)`', same(found("const a = far ? t(`${n} متر`, `${n} m`) : t(`${n} كم`, `${n} km`);"), []));
    check('ولا كلمةٌ برمجيّةٌ بجانب النصّ، ولا شرطُ لغةٍ فرعاه عربيّان (v17.54)', same(found(`
        act('saveOnly', side, 'حفظ التعديل فقط');
        const a = isRTL ? 'لا إشعارات' : 'لا توجد إشعارات';
        const b = t('إلى', 'to');`), ['حفظ التعديل فقط', 'لا إشعارات', 'لا توجد إشعارات']));
    const hits = audit();
    const off = drift(hits, ON_PURPOSE);
    check(`المصدر: ${hits.length} موضعاً عربيّاً عن قصدٍ في ${Object.keys(ON_PURPOSE).length} ملفّاً، ولا موضعَ غيرُها`, !off.length,
        off.map(([f, a, b]) => (a > b
            ? `${f}: ${a} والمقصودُ ${b} — نصٌّ بلا مقابلٍ إنجليزيّ:\n        ${hits.filter((h) => h.file === f).map((h) => `${h.line}: ${h.text.slice(0, 90)}`).join('\n        ')}`
            : `${f}: ${a} والمكتوبُ ${b} — اخفضه في ON_PURPOSE`)).join('\n      '));
    const one = hits.length ? hits[0].file : '';
    check('كسرة: نصٌّ زاد في ملفٍّ · أو نُسي خفضُ عددٍ · أو ملفٌّ جديد ⇒ كلٌّ يوقف البناء وحده',
        same(drift([...hits, { file: one }], ON_PURPOSE), [[one, ON_PURPOSE[one]?.[0] + 1, ON_PURPOSE[one]?.[0]]])
        && same(drift(hits.slice(1), ON_PURPOSE), [[one, ON_PURPOSE[one]?.[0] - 1, ON_PURPOSE[one]?.[0]]])
        && same(drift([...hits, { file: 'src/pages/New.tsx' }], ON_PURPOSE), [['src/pages/New.tsx', 1, 0]]));
    console.log(bad ? `❌ ${bad} لم يصحّ` : '✅ كلُّ نصٍّ يراه المستخدمُ له مقابلُه');
    process.exitCode = bad ? 1 : 0;
};

if (require.main === module && process.argv.includes('--check')) {
    process.exitCode = 1;
    guard();
} else if (require.main === module) {
    const hits = audit();
    const by = new Map();
    for (const h of hits) by.set(h.file, [...(by.get(h.file) || []), h]);
    const files = [...by].sort((a, b) => b[1].length - a[1].length);
    console.log(`نصوصٌ عربيّةٌ بلا مقابلٍ إنجليزيّ: ${hits.length} في ${files.length} ملفّاً`);
    for (const [f, hs] of files) {
        console.log(`  ${String(hs.length).padStart(3)}  ${f}`);
        if (!process.argv.includes('--count')) for (const h of hs) console.log(`        ${h.line}: ${h.text.slice(0, 110)}`);
    }
}
