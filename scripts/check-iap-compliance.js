#!/usr/bin/env node
/**
 * check-iap-compliance.js — البندُ ٣٫١٫١ لا يُترك لذاكرة أحد (v15.67)
 * ═══════════════════════════════════════════════════════════════════════════
 * أبل تُلزم بنظام دفعها لأيّ خدمةٍ رقميّة تُشترى في التطبيق، **وتمنع حتى
 * الإحالةَ** إلى شراءٍ خارجه. وقوقل تُلزم بالمِثل. وعقوبةُ المخالفة ليست
 * تحذيراً: رفضُ النشرة، وقد يتكرّر أسابيع.
 *
 * 🔴 وهذا من صنف العيوب التي **لا يكشفها أيّ اختبارٍ وظيفيّ**: التطبيقُ
 *    يعمل، والزرُّ يعمل، والمراجعُ وحده يرفض. فيلزم حارسٌ في سلسلة البناء.
 *
 * 🪤 ولا يُفحص بكلمةٍ مفتاحيّة: الباقاتُ بأسعارها موجودةٌ في الملفّ بطبيعتها (مسارُ الموقع)، ووجودُها ليس
 *    مخالفة. والعقدُ **بنيويٌّ يُقرأ بمحلّل TypeScript**: كلُّ ما يحمل سعرَ الموقع داخل مكوّنٍ واحد (`Packages`)،
 *    ولا يُرسم هذا المكوّنُ إلّا في فرع «ليس تطبيقَ متجر» (v17.45).
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const F = path.join(ROOT, 'src', 'pages', 'Subscription.tsx');
const fail = (m) => { console.error('❌ ' + m); process.exit(1); };

if (!fs.existsSync(F)) fail('src/pages/Subscription.tsx غير موجود.');
const s = fs.readFileSync(F, 'utf8');

// ١) و٢) سعرُ الموقع في مكوّنٍ واحد، ولا يُرسم داخل التطبيق.
let ts;
try { ts = require('typescript'); } catch (e) { fail('لا محلّلَ TypeScript — ' + e.message); }
/** ما يحمل سعرَ الموقع أو طريقَ الدفع فيه. اسمٌ منها خارج `Packages` = سعرٌ قد يُرسم داخل التطبيق. */
const WEB_ONLY = new Set(['SubscriptionPackages', 'PackageTaxLine', 'effectivePrice', 'subscriptionRepository', 'canPay', 'PayBox']);
/** عيوبُ البنية في نصّ الصفحة — دالّةٌ نقيّة، فتُكسر بنصٍّ معدَّل. */
const storeFlowProblems = (code) => {
    const sf = ts.createSourceFile('Subscription.tsx', code, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX);
    const problems = [];
    let gate = 0, drawn = 0, inside = 0, panel = 0, back = 0;
    const within = (node, stop) => { for (let p = node.parent; p; p = p.parent) if (stop(p)) return p; return null; };
    const isPackages = (p) => ts.isVariableDeclaration(p) && p.name.getText(sf) === 'Packages';
    const visit = (n) => {
        if (ts.isVariableDeclaration(n) && n.name.getText(sf) === 'store' && n.initializer
            && n.initializer.getText(sf) === 'iapIsStoreFlow()') gate++;
        if (ts.isIdentifier(n) && WEB_ONLY.has(n.text) && !within(n, ts.isImportDeclaration)) {
            if (within(n, isPackages)) inside++;
            else problems.push(`«${n.text}» خارج مكوّن الباقات — سعرُ الموقع قد يُرسم داخل التطبيق`);
        }
        if ((ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) && ['Packages', 'StoreSubscription'].includes(n.tagName.getText(sf))) {
            const web = n.tagName.getText(sf) === 'Packages';
            if (web) drawn++; else panel++;
            // الفرعُ نفسُه: `store ? <StoreSubscription/> : <Packages/>` — لا شرطٌ يشبهه.
            const c = within(n, ts.isConditionalExpression);
            const side = c && (c.whenFalse === n || c.whenFalse === n.parent ? 'web' : c.whenTrue === n || c.whenTrue === n.parent ? 'app' : '');
            if (!c || c.condition.getText(sf) !== 'store' || side !== (web ? 'web' : 'app')) {
                problems.push(web ? 'الباقاتُ بأسعار الموقع تُرسم في غير فرع «ليس تطبيقَ متجر»' : 'لوحةُ المتجر ليست في فرع التطبيق');
            }
        }
        // والعائدُ من صفحة الدفع (v17.46) يصل الموقعَ وحده: داخل التطبيق لا يُذكر دفعٌ خارجه.
        if ((ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) && n.tagName.getText(sf) === 'PayReturn') {
            back++;
            const and = within(n, (p) => ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken);
            if (!and || !and.left.getText(sf).split('&&').some((x) => x.trim() === '!store')) problems.push('نتيجةُ الدفع من الموقع تُرسم داخل التطبيق');
        }
        ts.forEachChild(n, visit);
    };
    visit(sf);
    if (back !== 1) problems.push(`نتيجةُ الدفع من الموقع تُرسم في ${back} موضع لا في واحد`);
    if (gate !== 1) problems.push(`سؤالُ «أنحن داخل تطبيق متجر؟» (\`const store = iapIsStoreFlow()\`) ورد ${gate} مرّة لا مرّةً واحدة`);
    // 🪤 وصفرُ موضعٍ ليس نجاحاً: يعني أن الأسماء تخلّفت عن الصفحة فصار الحارسُ أخضرَ بلا أن يحرس شيئاً.
    if (drawn !== 1 || panel !== 1) problems.push(`مواضعُ الرسم: الباقاتُ ${drawn} ولوحةُ المتجر ${panel} — والمنتظَرُ واحدٌ لكلٍّ`);
    if (inside < 4) problems.push(`لم يُعثر على مسار الموقع داخل مكوّن الباقات (${inside}) — تخلّفت الأسماءُ عن الصفحة`);
    return { problems, inside };
};
const flow = storeFlowProblems(s);
if (flow.problems.length) {
    fail(flow.problems[0] + '\n   والبندُ ٣٫١٫١ يمنع سعراً أو دفعاً غيرَ نظام المتجر داخل التطبيق.');
}
const found = flow.inside;
for (const [what, from, to, said] of [
    ['الشرطُ معكوس', '{store ? <StoreSubscription', '{!store ? <StoreSubscription', 'في غير فرع'],
    ['الباقاتُ تُرسم في الحالين', '<MySubscriptionInvoices key', '<Packages sub={sub} /><MySubscriptionInvoices key', 'في غير فرع'],
    ['سطرُ السعر خرج إلى الصفحة', '<MySubscriptionInvoices key', '<PackageTaxLine /><MySubscriptionInvoices key', 'خارج مكوّن الباقات'],
    ['زرُّ الدفع خرج إلى الصفحة', '<MySubscriptionInvoices key', '<PayBox /><MySubscriptionInvoices key', 'خارج مكوّن الباقات'],
    ['نتيجةُ الدفع داخل التطبيق', '!!watch && !store && (', '!!watch && (', 'تُرسم داخل التطبيق'],
    ['السؤالُ صار جواباً ثابتاً', 'const store = iapIsStoreFlow();', 'const store = false;', 'ورد 0'],
]) {
    if (s.split(from).length !== 2) fail(`كسرةُ «${what}»: مرساتُها ليست فريدة — الفحصُ غيرُ موثوق.`);
    const broken = storeFlowProblems(s.replace(from, () => to)).problems;
    if (!broken.some((p) => p.includes(said))) fail(`كسرةُ «${what}» لم تُمسَك — الحارسُ لا يحرس: ${JSON.stringify(broken)}`);
}

// ٢ب) والصفحاتُ القانونيّةُ تُرسم داخل التطبيق كما في الموقع: لا تقول لتاجرٍ إن اشتراكه يُدفع في الموقع.
//      (وما يخصّ الموقعَ وحده يُكتب داخل `<OnSite>` فلا يُرسم في التطبيق.)
const LEGAL = path.join(ROOT, 'src', 'pages', 'legal');
const PAY_ELSEWHERE = [
    /(?:دفع|يدفع|ادفع|دُفع)[^<>.،؛:»]{0,40}(?:من|في|على|عبر) (?:الموقع|موقع تاكي|موقعنا|المتصفح|متصفح)/,
    /\b(?:pay|pays|paid|paying|payment)\b[^<>.;:]{0,60}\b(?:on|from|through|via|in) (?:the|our|a|your) (?:TAKI )?(?:website|web ?site|browser)\b/i,
];
const legalProblem = (text) => {
    const drawn = text.replace(/<OnSite>[\s\S]*?<\/OnSite>/g, '').replace(/<\/?(?:strong|b|em|bdi)[^>]*>/g, '');
    for (const re of PAY_ELSEWHERE) { const m = re.exec(drawn); if (m) return m[0]; }
    return '';
};
const legalFiles = fs.readdirSync(LEGAL).filter((f) => f.endsWith('.tsx'));
if (legalFiles.length < 6) fail(`لم يُقرأ من الصفحات القانونيّة إلّا ${legalFiles.length} — تبدّل موضعُها فصار الفحصُ بلا عمل.`);
for (const f of legalFiles) {
    const hit = legalProblem(fs.readFileSync(path.join(LEGAL, f), 'utf8'));
    if (hit) fail(`src/pages/legal/${f} تقول داخل التطبيق إن الاشتراك يُدفع خارجه: «${hit}»\n   والبندُ ٣٫١٫١ يمنع إرسالَ المستخدم إلى دفعٍ غير نظام المتجر. اكتبها بلا ذكر الموقع، أو داخل <OnSite>.`);
}
const FAQ_TEXT = fs.readFileSync(path.join(LEGAL, 'FAQ.tsx'), 'utf8');
const ONCE = ['والباقة التي تُدفع مرة واحدة', 'A package that is paid for once'];
for (const [i, said] of ['والباقة التي تدفعها من <strong>الموقع</strong>', 'A package that you pay for on the website'].entries()) {
    if (FAQ_TEXT.split(ONCE[i]).length !== 2) fail(`كسرةُ الصفحة القانونيّة ${i + 1}: مرساتُها ليست فريدة — الفحصُ غيرُ موثوق.`);
    if (!legalProblem(FAQ_TEXT.replace(ONCE[i], () => said))) fail(`كسرةُ الصفحة القانونيّة ${i + 1} لم تُمسَك — الحارسُ لا يحرس.`);
    if (legalProblem(FAQ_TEXT.replace(ONCE[i], () => `<OnSite>${said}</OnSite>`))) fail(`وما داخل <OnSite> لا يُرسم في التطبيق، فلا يُتَّهم (${i + 1}).`);
}

// ٣) ولوحةُ المتجر تحمل ما يُلزم به البندُ ٣٫١٫٢: الاستعادةُ والإفصاح.
const P = path.join(ROOT, 'src', 'components', 'seller', 'StoreSubscription.tsx');
if (!fs.existsSync(P)) fail('src/components/seller/StoreSubscription.tsx غير موجود.');
const p = fs.readFileSync(P, 'utf8');
// 🔴 والعلاماتُ **تعابيرُ نمطيّةٌ بحدودِ كلمات، لا نصوصٌ مُضمَّنة.** جُرِّب
//    الحارسُ مكسوراً فمرّ كاذباً: أُعيدت تسميةُ `iapRestore` إلى
//    `iapRestore_gone` و`'iapRestore_gone'.includes('iapRestore')` **صحيح** —
//    فبقي الحارسُ أخضرَ وزرُّ الاستعادة مكسور. والعقدُ الصحيح: **نداءٌ**
//    بحدودِ كلمةٍ (`\biapRestore\s*\(`)، و**وسمٌ** للرابط لا مسارٌ عارٍ.
const MUST = [
    [/\biapRestore\s*\(/, 'نداءُ «استعادة المشتريات» — يُلزم به البند ٣٫١٫١ لكل اشتراكٍ متجدّد'],
    [/to=["']\/terms["']/, 'رابطُ الشروط — يُلزم به البند ٣٫١٫٢ على شاشة الشراء'],
    [/to=["']\/privacy["']/, 'رابطُ الخصوصية — يُلزم به البند ٣٫١٫٢ على شاشة الشراء'],
    [/\bpriceLabel\b/, 'السعرُ من المتجر — لا يُصاغ عندنا ولا تُضاف عليه ضريبة'],
];
for (const [re, why] of MUST) {
    if (!re.test(p)) fail(`ناقصٌ في لوحة المتجر: ${why}\n   (المطلوب نمطُ ${re})`);
}
// ٤) ولا يُعرض سعرٌ نحسبه نحن بجوار سعر المتجر — تناقضٌ يراه المستخدم.
for (const bad of ['vatOnTop', 'effectivePrice', 'fmtSAR']) {
    if (new RegExp('\\b' + bad + '\\s*\\(').test(p)) {
        fail(`لوحةُ المتجر تستعمل «${bad}» — السعرُ هنا من المتجر وحده،\n`
           + '   وعرضُ رقمٍ يخالف ما يقوله المتجر مخالفةُ البند ٣٫١٫٢.');
    }
}

console.log(`✅ امتثالُ الشراء داخل التطبيق: مسارُ الموقع كلُّه (${found} مواضع) في فرعٍ لا يُرسم داخل التطبيق، وأربعُ كسراتٍ أُمسكت`
          + ' · والاستعادةُ والإفصاحُ والسعرُ من المتجر قائمة (٤ فحوص)');

// ═══════════════════════════════════════════════════════════════════════════
// ٥) الإقرار/الإنهاء — في الثلاثة معاً
// ───────────────────────────────────────────────────────────────────────────
// 🔴 غيابُه **يُلغي البيع بلا أيّ رسالة**: قوقل تستردّ مالَ شراءٍ لم يُقَرّ
//    خلال ثلاثة أيّام وتُلغي الاشتراك، وأبل تُعيد تسليمَ معاملةٍ لم تُنتهَ
//    عند كل إقلاع. والعيبُ لا يظهر في أيّ اختبار: الشراءُ ينجح والاشتراكُ
//    يُفعَّل ثمّ يتبخّر بعد ثلاثة أيّام.
// 🪤 ويُفحص في **ثلاثة ملفّات**: الجسرُ ينادي، والمنصّتان تُنفّذان. ونقصُ
//    واحدٍ يُنتج منصّةً تعمل وأخرى تخسر المالَ صامتةً.
{
    const FILES = [
        // 🔴 والنمطُ **نداءُ عضوٍ** (`.finalizePurchase(`) لا الاسمَ وحده:
        //    `finalizePurchase(o: {…}): Promise<unknown>;` في تصريح الواجهة
        //    يُطابق `/finalizePurchase\s*\(/` بذاته، فحذفُ **النداء الوحيد**
        //    كان يمرّ أخضرَ (أُثبت بالتنفيذ). والتصريحُ بلا نقطةٍ سابقة
        //    والنداءُ بها — فهي الفارقُ الوحيد الذي لا يُلتبس.
        [path.join(ROOT, 'src/native/iap.ts'), /[.?]\s*finalizePurchase\s*\(/,
         'جسرُ الويب لا ينادي الإقرار بعد التحقّق (تصريحُ الواجهة لا يكفي)'],
        [path.join(ROOT, 'android/app/src/main/java/net/takisa/app/TakiIapPlugin.java'),
         /acknowledgePurchase\s*\(/,
         'إضافةُ أندرويد لا تُقِرّ الشراء — قوقل تستردّ المالَ بعد ثلاثة أيّام'],
        [path.join(ROOT, 'ios/App/App/TakiIapPlugin.swift'), /await\s+txn\.finish\(\)/,
         'إضافةُ آيفون لا تُنهي المعاملة — تُعاد تسليمُها إلى الأبد'],
    ];
    for (const [f, re, why] of FILES) {
        if (!fs.existsSync(f)) fail(`ملفٌّ ناقص: ${path.relative(ROOT, f)}`);
        if (!re.test(fs.readFileSync(f, 'utf8'))) fail(`${why}\n   (المطلوب نمطُ ${re})`);
    }
    // ٦) وملفُّ Swift مسجَّلٌ في مرحلة Sources — وإلّا لم يُترجَم إطلاقاً.
    const pbx = path.join(ROOT, 'ios/App/App.xcodeproj/project.pbxproj');
    if (fs.existsSync(pbx)) {
        const t = fs.readFileSync(pbx, 'utf8');
        const i = t.indexOf('isa = PBXSourcesBuildPhase');
        const j = t.indexOf('/* End PBXSourcesBuildPhase section */');
        const inSources = i >= 0 && j > i
            && t.slice(i, j).includes('TakiIapPlugin.swift in Sources');
        if (!inSources) {
            fail('TakiIapPlugin.swift ليس في مرحلة Sources من مشروع Xcode —\n'
               + '   فلن يُترجَم إطلاقاً، والبناءُ ينجح أخضرَ وأوّلُ نداءٍ يردّ «غير منفَّذة».\n'
               + '   يُصلَح بـ: node scripts/ios-project-patch.js');
        }
    }
    // ٧) وتسجيلُ الإضافة في أندرويد يسبق super.onCreate.
    const ma = path.join(ROOT, 'android/app/src/main/java/net/takisa/app/MainActivity.java');
    if (fs.existsSync(ma)) {
        // 🪤 **تُجرَّد التعليقاتُ قبل الفحص.** وقع فعلاً: التعليقُ الذي يشرح
        //    «التسجيلُ قبل super.onCreate» يحوي العبارةَ نفسَها ويسبقها، فاتّهم
        //    الحارسُ كوداً سليماً. وهو فخٌّ تكرّر في هذا المشروع أربع مرّات —
        //    أيُّ فحصٍ بموضعٍ نصّيّ يُجرّد التعليقَ أوّلاً، بلا استثناء.
        const t = fs.readFileSync(ma, 'utf8')
            .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/\/\/[^\n]*/g, '');
        if (!/registerPlugin\s*\(\s*TakiIapPlugin\.class\s*\)/.test(t)) {
            fail('TakiIapPlugin غيرُ مسجَّلٍ في MainActivity — الـWebView لن يراه.');
        }
        // 🔴 ويُستعمل **نفسُ النمط المتسامح** لتحديد الموضع. كان الوجودُ
        //    يُفحص بـ`/registerPlugin\s*\(…\)/` والترتيبُ بـ`indexOf` على
        //    حرفيّةٍ بلا فراغ — فمسافةٌ واحدة تجعل `indexOf` يردّ `-1`،
        //    و`-1 > sup` خطأٌ دائماً ⇒ **فحصُ الترتيب يصير لا شيء، بصمت**.
        //    وهو الفحصُ الوحيد الذي يحمي مسارَ أندرويد من الموت الكامل.
        const mReg = /registerPlugin\s*\(\s*TakiIapPlugin\.class\s*\)/.exec(t);
        const mSup = /super\s*\.\s*onCreate\s*\(/.exec(t);
        const r = mReg ? mReg.index : -1;
        const sup = mSup ? mSup.index : -1;
        if (r < 0) fail('تعذّر تحديدُ موضع registerPlugin — تغيّرت البنيةُ فلا يُحكم عمياً.');
        if (sup >= 0 && r > sup) {
            fail('registerPlugin بعد super.onCreate — الجسرُ يُبنى داخل super،\n'
               + '   فتسجيلٌ بعده لا يراه الـWebView ويردّ «الإضافةُ غير موجودة».');
        }
    }
    console.log('✅ الإقرار/الإنهاء: الجسرُ + أندرويد + آيفون · والتسجيلُ في المشروعين (٤ فحوص)');
}

// ═══════════════════════════════════════════════════════════════════════════
// ٧ب) آيفون: الإضافةُ مسجَّلةٌ في الجسر الذي يُعرض فعلاً (v17.31)
// ───────────────────────────────────────────────────────────────────────────
// 🔴 كان هذا التسجيلُ غائباً منذ v15.67 ولا شيءَ صرخ. Capacitor يسجّل وحدَه
//    إضافاتِ الحزم (`packageClassList` في `capacitor.config.json`، يكتبها
//    `cap sync`) ولا يسجّل صنفاً في هدف التطبيق أبداً (`registerPlugins()` في
//    `CapacitorBridge.swift`). فكلُّ نداءٍ من `src/native/iap.ts` رُدّ «غيرَ
//    منفَّذ» ⇒ «متجرُ التطبيقات غيرُ متاحٍ الآن» — ولم يستطع تاجرٌ أن يشترك من
//    تطبيق آيفون. وفحصُ ٦ (الملفُّ في Sources) كان أخضرَ طوال الوقت: الصنفُ
//    يُترجَم ولا يُنادى. ونظيرُ هذا في أندرويد (٧) قائمٌ منذ البدء.
// 🔴 و`registerPluginType` **لا تفعل شيئاً** هنا: أوّلُ سطرٍ فيها
//    `if autoRegisterPlugins { return }`، والعلَمُ صحيحٌ افتراضاً. فالمقبولُ
//    `registerPluginInstance` وحدها — وهي ما تنصّ عليه وثيقةُ Capacitor
//    («Custom Native iOS Code»: داخل `capacitorDidLoad()`).
// 🔴 ويُفحص **في المتحكّم الذي يُعرض**: الجذرُ يُعلَن في موضعين — `SceneDelegate`
//    يبنيه بالكود، و`Main.storyboard` يُسمّيه في مشهد التطبيق — ولا تقول
//    وثائقُ أبل أيُّهما يُعرض حين يجتمعان. فيُشترط أن يتّفقا على صنفنا.
// 🔴 والنداءُ **جملةٌ في أعلى جسم `capacitorDidLoad`**: داخلَ `if #available`
//    أو `#if` أو مغلّفٍ مؤجَّل يغيب عن أجهزةٍ أو نُسخٍ بعينها، ومتأخّراً عن
//    تحميل الصفحة لا يبلغ ترويستُه الـWebView.
// 🪤 والتعليقاتُ تُجرَّد بقارئٍ يعرف السلاسلَ والتعليقاتِ المتداخلة: سطرٌ
//    معلَّقٌ بـ`//` يحمل النداءَ حرفياً، فنمطٌ على النصّ الخامّ يراه مسجَّلاً.
// ═══════════════════════════════════════════════════════════════════════════
{
    const { stripSwift, findBridgeRoot } = require('./lib/iosBridge');
    const read = (rel) => {
        const f = path.join(ROOT, rel);
        if (!fs.existsSync(f)) fail(`ملفٌّ ناقص: ${rel}`);
        return fs.readFileSync(f, 'utf8');
    };

    // ① صنفُ الجسر المعروض — واحدٌ، وموضعا الجذر (الكودُ والـstoryboard) يتّفقان عليه.
    const root = findBridgeRoot(ROOT);
    if (root.errors.length) {
        fail('لا يُعرف بيقينٍ متحكّمُ الجسر المعروض في آيفون — وفيه وحده يسري تسجيلُ الإضافة:\n'
           + root.errors.map((e) => '     • ' + e).join('\n'));
    }
    if (root.didLoad === null) {
        fail(`${root.name} لا يُعيد تعريفَ capacitorDidLoad() — وهي الموضعُ الذي يوجد فيه الجسرُ\n`
           + '   قبل تحميل الصفحة، فلا تسجيلَ لإضافة الشراء في آيفون.');
    }

    // ② نداءٌ واحد، بـregisterPluginInstance، وجملةٌ في أعلى جسم capacitorDidLoad.
    const body = root.didLoad;
    if (/\bregisterPluginType\s*\(\s*TakiIapPlugin\s*\.\s*self\s*\)/.test(body)) {
        fail('registerPluginType(TakiIapPlugin.self) لا تسجّل شيئاً: أوّلُ سطرٍ فيها\n'
           + '   `if autoRegisterPlugins { return }` والعلَمُ صحيحٌ افتراضاً. المطلوب\n'
           + '   bridge?.registerPluginInstance(TakiIapPlugin()).');
    }
    const REG = /\b(?:self\s*\.\s*)?bridge\s*[?!]\s*\.\s*registerPluginInstance\s*\(\s*TakiIapPlugin\s*\(\s*\)\s*\)/g;
    const regs = [...body.matchAll(REG)];
    if (regs.length !== 1) {
        fail(`المطلوبُ نداءٌ واحد bridge?.registerPluginInstance(TakiIapPlugin()) في ${root.name}.capacitorDidLoad،\n`
           + `   والموجود ${regs.length}. Capacitor لا يسجّل صنفاً في هدف التطبيق وحدَه، فبلا\n`
           + '   هذا النداء يُرَدّ كلُّ نداءٍ للإضافة «غيرَ منفَّذ» ولا يشترك أحدٌ من آيفون.');
    }
    const before = body.slice(0, regs[0].index);
    const depthBefore = [...before].reduce((d, c) => d + (c === '{') - (c === '}'), 0);
    if (depthBefore !== 0) {
        fail('تسجيلُ إضافة الشراء داخل كتلةٍ في capacitorDidLoad (شرطٌ أو `if #available` أو مغلّف) —\n'
           + '   فيغيب عن أجهزةٍ بعينها أو يتأخّر عن تحميل الصفحة. يُكتب جملةً في أعلى الجسم.');
    }
    const ifs = (before.match(/^[ \t]*#if\b/gm) || []).length;
    const ends = (before.match(/^[ \t]*#endif\b/gm) || []).length;
    if (ifs !== ends) {
        fail('تسجيلُ إضافة الشراء داخل `#if … #endif` — فيُحذف من بعض النُّسخ عند الترجمة\n'
           + '   والبناءُ أخضر. يُكتب خارج كلّ ترجمةٍ شرطيّة.');
    }

    // ④ والإضافةُ قابلةٌ للتسجيل، والاسمُ والطرائقُ واحدةٌ في الطبقات الثلاث.
    const swiftRaw = stripSwift(read('ios/App/App/TakiIapPlugin.swift'), false);
    const decl = /\bclass\s+TakiIapPlugin\s*:\s*([^{]+)\{/.exec(swiftRaw);
    if (!decl || !/\bCAPPlugin\b/.test(decl[1]) || !/\bCAPBridgedPlugin\b/.test(decl[1])) {
        fail('TakiIapPlugin لا يرث CAPPlugin ويطابق CAPBridgedPlugin معاً — وregisterPluginInstance\n'
           + '   تطبع سطراً في السجلّ وتترك الإضافةَ بلا تسجيلٍ حينها (لا خطأَ ترجمة).');
    }
    const jsT = read('src/native/iap.ts')
        .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/\/\/[^\n]*/g, '');
    const andT = read('android/app/src/main/java/net/takisa/app/TakiIapPlugin.java')
        .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/\/\/[^\n]*/g, '');
    const names = {
        'آيفون (jsName)': (/\bjsName\s*=\s*"([^"]+)"/.exec(swiftRaw) || [])[1],
        'أندرويد (@CapacitorPlugin)': (/@CapacitorPlugin\s*\(\s*name\s*=\s*"([^"]+)"/.exec(andT) || [])[1],
        'الويب (registerPlugin)': (/\bregisterPlugin\s*(?:<[^>]*>)?\s*\(\s*['"]([^'"]+)['"]/.exec(jsT) || [])[1],
    };
    if (new Set(Object.values(names)).size !== 1 || Object.values(names).includes(undefined)) {
        fail('اسمُ الإضافة يختلف بين الطبقات — والجسرُ يربطها بالاسم وحده:\n'
           + Object.entries(names).map(([k, v]) => `     ${k}: ${v === undefined ? '(غائب)' : v}`).join('\n'));
    }
    const iface = /\binterface\s+TakiIapPlugin\s*\{([\s\S]*?)\n\}/.exec(jsT);
    if (!iface) fail('واجهةُ TakiIapPlugin غائبةٌ من src/native/iap.ts — لا تُقارَن الطرائق.');
    const sorted = (it) => [...new Set(it)].sort().join(' · ');
    const methods = {
        'الويب (الواجهة)': sorted([...iface[1].matchAll(/^\s*(\w+)\s*\(/gm)].map((m) => m[1])),
        'آيفون (pluginMethods)': sorted([...swiftRaw.matchAll(/CAPPluginMethod\s*\(\s*name:\s*"(\w+)"/g)].map((m) => m[1])),
        'آيفون (@objc func)': sorted([...swiftRaw.matchAll(/@objc\s+func\s+(\w+)\s*\(\s*_\s+\w+\s*:\s*CAPPluginCall\s*\)/g)].map((m) => m[1])),
        'أندرويد (@PluginMethod)': sorted([...andT.matchAll(/@PluginMethod\b[^\n]*\n\s*public\s+void\s+(\w+)\s*\(\s*PluginCall\b/g)].map((m) => m[1])),
    };
    if (new Set(Object.values(methods)).size !== 1 || Object.values(methods).includes('')) {
        fail('طرائقُ الإضافة تختلف بين الطبقات — وطريقةٌ يناديها الويبُ ولا تُعلَن في المنصّة تُرَدّ\n'
           + '   «غيرَ منفَّذة» على تلك المنصّة وحدها:\n'
           + Object.entries(methods).map(([k, v]) => `     ${k}: ${v || '(لا شيء)'}`).join('\n'));
    }

    console.log(`✅ تسجيلُ آيفون: ${root.name}.capacitorDidLoad يسجّل TakiIapPlugin بـregisterPluginInstance`
              + ` · وهو الجذرُ في الكود و${root.storyboards.length} storyboard · والاسمُ «${names['آيفون (jsName)']}»`
              + ` وطرائقُه (${methods['آيفون (pluginMethods)'].split(' · ').length}) واحدةٌ في الطبقات الثلاث`);
}

// ═══════════════════════════════════════════════════════════════════════════
// ٩) **لا إحالةَ شراءٍ خارجَ التطبيق** — في نصّ الشاشات لا في بنيتها وحدها
// ───────────────────────────────────────────────────────────────────────────
// 🔴 والعيبُ كان في هذا الملفّ بعينه: كلُّ ما سبق **بنيويّ** (موضعُ التصيير
//    بعد الخروج المبكّر)، وذاك ما كسر v15.67. أمّا البندُ ٣٫١٫١ فيمنع
//    **الإحالة** نصّاً — و`StoreSubscription.tsx` كانت تحمل جملتين صريحتين:
//      «الاشتراكُ داخل التطبيق لم يُفعَّل بعد. اشترِك من الموقع مؤقّتاً.»
//      «يمكنك الاشتراك من موقع تاكي على المتصفّح الآن.»
//    وقِيس بالتنفيذ أن الحارسَ كان يخرج بصفرٍ عليهما، **وحتى بعد إدخال
//    رابطِ شراءٍ خارجيّ حيٍّ** في نفس الملفّ.
//
// 🔴 **والهروبُ بتقطيع النصّ (`'…the web' + 'site…'`) يهزم كلَّ تعبيرٍ
//    نمطيّ** — فالعلاجُ **مُطبِّعٌ لا مانع**: تُدمج الحرفيّاتُ المتجاورة
//    قبل الفحص. ومنعُ الدمج نفسِه كان سيتّهم كوداً سليماً (فقرةُ إفصاح
//    ٣٫١٫٢ في نفس الملفّ مبنيّةٌ بالدمج على عدّة أسطر) — وقاعدةٌ تصرخ كذباً
//    أسوأُ من غيابها.
//
// 🪤 والأنماطُ **مُثبِتةٌ ببنيتها**: تشترط صيغةَ **أمرٍ أو مخاطبة** («يمكنك
//    الاشتراك من الموقع» · «Please subscribe from the website»)، فلا تتّهم
//    جملةً خبريّةً مشروعةً مثل «والاشتراكُ من موقع تاكي يمرّ ببوّابتنا» —
//    وهي إفصاحٌ صادقٌ عن اختلاف المسارين، لا دعوةٌ للشراء خارجَ التطبيق.
//    (وهذا هو درسُ «حارسٌ يتّهم النصَّ الذي يحرسه»، وقد دُفع ثمنُه مرّتين:
//     نمطُ «فاتورة المرحلة الثانية» ونمطُ `current_user`.)
// 🪤 وتُجرَّد التعليقاتُ قبل كلّ فحص — وإلّا اتّهم هذا القسمُ تعليقَه هو.
// ═══════════════════════════════════════════════════════════════════════════
{
    const strip = (t) => t.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/\/\/[^\n]*/g, '');
    // مُطبِّعُ الدمج: `'a' + 'b'` ⇐ `'ab'`، مرّاتٍ متتابعةً حتى يستقرّ.
    const joinLiterals = (t) => {
        let out = t;
        for (let i = 0; i < 12; i++) {
            const next = out.replace(/(['"])((?:\\.|(?!\1)[^\\])*)\1\s*\+\s*(['"])((?:\\.|(?!\3)[^\\])*)\3/g,
                (_m, q1, a, _q2, b) => q1 + a + b + q1);
            if (next === out) break;
            out = next;
        }
        return out;
    };

    // 🪤 وتُجرَّد الحركاتُ العربيّة قبل الفحص. نصُّ المشروع مشكولٌ بكثافة
    //    («اشترِك» · «متصفّح»)، فنمطٌ يحمل حركةً يُخطئ عند أوّل تعديلٍ
    //    إملائيّ؛ ومحاولةُ وضع الحركة داخل صنفِ محارفٍ يرفضها المدقِّقُ
    //    أصلاً (`no-misleading-character-class`) لأنها تُدمَج بما قبلها.
    //    ⇒ التجريدُ أوّلاً، والأنماطُ بلا حركاتٍ إطلاقاً.
    const DIACRITICS = new RegExp('[\\u064B-\\u0652\\u0670]', 'g');
    const bare = (t) => t.replace(DIACRITICS, '');

    // 🔴 كلُّ نمطٍ يشترط: (مخاطبةٌ أو أمر) + (اشتراك/شراء) + (موقع/متصفح).
    const OUTBOUND = [
        [/(?:يمكنك|يمكنكم|بإمكانك|باستطاعتك)[^.،؛]{0,40}(?:الاشتراك|الشراء|شراء)[^.،؛]{0,24}(?:من|عبر|على)\s*(?:ال)?(?:موقع|متصفح)/,
         'دعوةٌ عربيّةٌ للاشتراك من الموقع/المتصفّح'],
        [/اشترك\s*(?:الآن\s*)?(?:من|عبر|على)\s*(?:ال)?(?:موقع|متصفح)/,
         'أمرٌ عربيٌّ بالشراء من الموقع/المتصفّح'],
        [/\b(?:you\s+(?:can|may|could|should)|please|just)\s+(?:then\s+)?subscri(?:be|ption)\b[^.!?]{0,40}\b(?:web\s?site|site|browser)\b/i,
         'an English invitation to subscribe on the website/browser'],
        [/(?:^|[.!?]\s+)\s*subscribe\s+(?:from|on|at|via|through|in)\s+(?:the|our)\b/im,
         'an English imperative “subscribe from/on the …”'],
        [/https?:\/\/[^"'\s]*takisa\.net/,
         'رابطٌ مطلقٌ إلى takisa.net داخل شاشةِ شراء'],
    ];

    const SCAN = [
        'src/components/seller/StoreSubscription.tsx',
        'src/pages/Subscription.tsx',
        // 🪤 والأسئلةُ الشائعة في المدى **لأنها تُحزَم داخل التطبيق** وهي
        //    نقرتان من رابطَي الشروط والخصوصية على شاشة الشراء نفسِها.
        'src/pages/legal/FAQ.tsx',
    ];
    let scanned = 0;
    for (const rel of SCAN) {
        const f = path.join(ROOT, rel);
        if (!fs.existsSync(f)) fail(`ملفٌّ ناقصٌ من مدى فحص ٣٫١٫١: ${rel}`);
        const txt = bare(joinLiterals(strip(fs.readFileSync(f, 'utf8'))));
        scanned++;
        for (const [re, why] of OUTBOUND) {
            const m = re.exec(txt);
            if (m) {
                fail(`${rel}: إحالةُ شراءٍ خارجَ التطبيق — ${why}\n`
                   + `   النصُّ المُمسَك: «${m[0].replace(/\s+/g, ' ').slice(0, 120)}»\n`
                   + '   والبندُ ٣٫١٫١ يمنع **الإحالة** لا المعاملةَ وحدها، والرفضُ فوريّ.');
            }
        }
    }

    // ٩ب) حياةُ القسم: فروعُ الحالة الفارغة الثلاثةُ قائمةٌ فعلاً.
    // 🔴 و«لم يُعثر على شيء» ليس نجاحاً: لو أُعيدت كتابةُ الفرع لصار هذا
    //    القسمُ يفحص نصّاً لا وجودَ له — ويبقى أخضرَ أبداً.
    {
        const p2 = strip(fs.readFileSync(
            path.join(ROOT, 'src/components/seller/StoreSubscription.tsx'), 'utf8'));
        const i = p2.indexOf('if (!products.length)');
        if (i < 0) {
            fail('فرعُ «لا باقاتٍ» (`if (!products.length)`) غيرُ موجود في لوحة المتجر —\n'
               + '   أُعيدت كتابةُ الشاشة، فيُحدَّث هذا الحارسُ عمداً. و«غيرُ موجود» ليس حمايةً.');
        }
        // 🪤 وحدودُ الفرع **بعمق الأقواس** لا بأوّل `}`: الفرعُ يحوي
        //    أقواساً متداخلةً (JSX ومصفوفات).
        let d = 0, end = -1;
        for (let x = p2.indexOf('{', i); x < p2.length && x >= 0; x++) {
            if (p2[x] === '{') d++;
            else if (p2[x] === '}') { d--; if (d === 0) { end = x; break; } }
        }
        if (end < 0) fail('تعذّر تحديدُ نهاية فرع «لا باقاتٍ» — لا يُحكم عمياً.');
        const branch = bare(joinLiterals(p2.slice(i, end)));

        // 🔴 والأذرعُ تُقاس **بشرطها داخل الفرع** لا بوجود النصّ في الملفّ:
        //    جُرِّب الحارسُ مكسوراً فمرّ كاذباً — غُيِّر `loadErr === 'not_mapped'`
        //    إلى اسمٍ آخر وبقي `'not_mapped'` في تصريح النوع وفي خريطة
        //    الرسائل، فوجدَه `includes` ومرّ. والوحدةُ الصحيحةُ **الشرط**.
        for (const [re, arm] of [
            [/loadErr\s*===\s*'unavailable'/, 'unavailable (شبكةٌ أو متجرٌ غيرُ متاح)'],
            [/loadErr\s*===\s*'not_mapped'/, 'not_mapped (لا منتجاتَ مربوطة)'],
        ]) {
            if (!re.test(branch)) {
                fail(`ذراعُ «${arm}» غائبةٌ عن فرع «لا باقاتٍ» — الحالاتُ الثلاثُ هي ما يمنع\n`
                   + '   أن تُعطى نصيحةٌ واحدةٌ لثلاث مشاكلَ مختلفة، وإحداها كانت إحالةً\n'
                   + '   إلى شراءٍ خارج التطبيق. يُحدَّث الحارسُ عمداً لا يُطفأ.');
            }
        }
        // 🪤 وكتبتُ هنا أوّلاً عتبةً رقميّة («ثلاثُ أذرعٍ على الأقلّ» بعدّ
        //    `? [`) ثمّ **أسقطتُها بعد قياس**: كلُّ كسرةٍ واقعيّةٍ تُسقط معها
        //    شرطَ ذراعٍ فيصرخ الفحصان أعلاه أوّلاً، فلم أستطع بناءَ حالةٍ
        //    تبلغها — أي أنها فحصٌ لا يُمكن إثباتُ أنه يفشل. وعتبةٌ مخترعةٌ
        //    لا تُختبَر إمّا ضجيجٌ وإمّا تتّهم كوداً سليماً. والشرطان أعلاه
        //    هما الحارسُ الحقيقيّ، وكلاهما مُجرَّبٌ مكسوراً.
        for (const [re, why] of [[/href\s*=/, 'وسمُ رابط'], [/https?:\/\//, 'عنوانٌ مطلق']]) {
            if (re.test(branch)) {
                fail(`فرعُ «لا باقاتٍ» يحمل ${why} — وهو الفرعُ الذي يراه المراجعُ\n`
                   + '   حين لا تُجلب منتجات، فأيُّ خروجٍ منه إلى الشبكة إحالةُ شراء (٣٫١٫١).');
            }
        }
    }
    console.log(`✅ البند ٣٫١٫١ نصّاً: ${scanned} ملفّاتٍ · صفرُ إحالةِ شراءٍ خارجيّ`
              + ' · والحرفيّاتُ المدموجةُ مُطبَّعةٌ قبل الفحص · وفروعُ الحالة الفارغة قائمة');
}

// ═══════════════════════════════════════════════════════════════════════════
// ٨) كلُّ نداءِ فوترةٍ في أندرويد تُقرأ نتيجتُه — **بوحدة الدالّة**
// ───────────────────────────────────────────────────────────────────────────
// 🔴 `queryPurchasesAsync` كان يتجاهل `BillingResult`: استعلامٌ فاشل يُسلّم
//    قائمةً فارغة فيردّ كائناً فارغاً — **مطابقاً تماماً** لـ«هذا الحساب لا
//    يملك اشتراكاً». فيُقال لتاجرٍ يملك اشتراكاً إنه لا يملكه، وهو الذي
//    يحتاج هذا الزرَّ بعينه (بدّل جهازه).
//
// 🪤 وهذا الحارسُ أُعيد **مرّتين** بعد قياسٍ كشف ثقبيه:
//    (أ) أوّلُه عدّ **المجموع** (١١ قراءةً مقابل ٣ مُستدعيات) فمُستدعىً فيه
//        ثلاثُ قراءاتٍ يُغطّي آخرَ بلا قراءة.
//    (ب) وثانيه قطّع «من مُستدعىً إلى الذي يليه» — فنَزَّ جسمُ `restore`
//        إلى `finalizePurchase` بعده (لامبدا `r -> {` بلا أقواس لا يراها
//        النمط) فابتلع قراءتَه ومرّ أخضرَ على كسرةٍ حقيقيّة. وثمّ مُستدعىً
//        رابعٌ باسم `result` كان **غيرَ مرئيٍّ أصلاً**.
//    ⇒ الوحدةُ الصحيحة **الدالّة**: أيُّ دالّةٍ تُنادي فوترةً غيرَ متزامنةٍ
//      يجب أن تقرأ النتيجةَ في جسمها هي. وأسماءُ المعاملات لا تُفترض.
{
    const f = path.join(ROOT, 'android/app/src/main/java/net/takisa/app/TakiIapPlugin.java');
    if (fs.existsSync(f)) {
        const t = fs.readFileSync(f, 'utf8')
            .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/\/\/[^\n]*/g, '');
        // نداءاتُ الفوترة غيرُ المتزامنة: كلٌّ منها يُسلّم BillingResult.
        const ASYNC = /(queryProductDetailsAsync|queryPurchasesAsync|acknowledgePurchase|startConnection)\s*\(/;
        // الوحداتُ: دوالُّ الإضافة + حقلُ المُستدعى العامّ (listener).
        const units = [];
        // 🪤 وحدودُ الوحدة تُقاس **بعمق الأقواس**: تصريحُ دالّةٍ داخل صنفٍ
        //    مجهولٍ (`new BillingClientStateListener() { @Override public void
        //    onBillingSetupFinished(…) }`) يطابق نمطَ الدالّة، فيبدأ وحدةً
        //    جديدةً **تقطع جسمَ حاضنتها قبل قراءتها** — واتُّهمت `withClient`
        //    بالعمى وهي تقرأ النتيجةَ فعلاً. والدالّةُ الحقيقيّة وحدها على
        //    عمق ١ (جسمُ الصنف)، وما دونها جزءٌ من حاضنته.
        const depthAt = (idx) => {
            let d = 0;
            for (let x = 0; x < idx; x++) {
                const c = t[x];
                if (c === '{') d++; else if (c === '}') d--;
            }
            return d;
        };
        const reMethod = /(?:public|private)\s+(?:void|[A-Za-z<>,\s\[\]]+)\s+(\w+)\s*\([^)]*\)\s*\{/g;
        const marks = [...t.matchAll(reMethod)]
            .filter((m) => depthAt(m.index) === 1)
            .map((m) => ({ name: m[1], at: m.index }));
        const reField = /private\s+final\s+PurchasesUpdatedListener\s+(\w+)\s*=/g;
        for (const m of t.matchAll(reField)) marks.push({ name: m[1], at: m.index });
        marks.sort((a, b) => a.at - b.at);
        for (let k = 0; k < marks.length; k++) {
            units.push({
                name: marks[k].name,
                body: t.slice(marks[k].at, k + 1 < marks.length ? marks[k + 1].at : t.length),
            });
        }
        if (!units.length) fail('لم تُقرأ بنيةُ إضافة أندرويد — يُحدَّث الحارس، ولا يُحكم عمياً.');

        const blind = [];
        let checked = 0;
        for (const u of units) {
            // وحدةٌ تستلم نتيجةَ فوترةٍ: إمّا تُنادي نداءً غيرَ متزامن، أو
            // هي المُستدعى العامّ (يستلم BillingResult دائماً).
            const takesResult = ASYNC.test(u.body) || /PurchasesUpdatedListener/.test(u.body);
            if (!takesResult) continue;
            checked++;
            if (!/\.\s*getResponseCode\s*\(\s*\)/.test(u.body)) blind.push(u.name);
        }
        if (!checked) fail('صفرُ وحدةٍ تستلم نتيجةَ فوترة — تغيّرت البنيةُ فلا يُحكم عمياً.');
        if (blind.length) {
            fail(`وحداتُ فوترةٍ لا تقرأ BillingResult: ${blind.join(' · ')}\n`
               + '   نداءٌ يتجاهل النتيجةَ يردّ "لا شيء" عن فشلٍ — وهو كذبٌ صامت.');
        }
        console.log(`✅ أندرويد: ${checked}/${checked} وحدةَ فوترةٍ تقرأ نتيجتَها`);
    }
}
