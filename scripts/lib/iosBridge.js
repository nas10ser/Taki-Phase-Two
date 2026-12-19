/**
 * iosBridge.js — أيُّ متحكّمِ جسرٍ يُعرض فعلاً في تطبيق آيفون (v17.31)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 كلُّ ما يُضاف إلى الجسر في آيفون — تسجيلُ إضافة الشراء، وإخفاءُ أثرِ
 *    الحافة العلويّة في iOS 26 — يُكتب في صنفٍ فرعيٍّ من `CAPBridgeViewController`،
 *    ولا يسري إلّا إن كان **هذا الصنفُ هو المعروض**. والجذرُ يُعلَن في موضعين:
 *    `SceneDelegate` يبنيه بالكود، و`Main.storyboard` يُسمّيه في مشهد التطبيق
 *    (`UISceneStoryboardFile` في `Info.plist` — وهكذا قالبُ Capacitor نفسُه).
 *    ووثائقُ أبل (TN3187 · `scene(_:willConnectTo:options:)` · `window`) لا تقول
 *    أيُّ النافذتين تُعرض حين يجتمعان. ⇒ لا يُخمَّن: يُشترط أن يتّفق الموضعان.
 *
 * 🪤 وتُجرَّد تعليقاتُ Swift بقارئٍ يعرف السلاسلَ والتعليقاتِ المتداخلة
 *    (والتعليقُ داخل التعليق صالحٌ في Swift): سطرٌ معلَّقٌ يحمل الكودَ حرفياً، فنمطٌ
 *    على النصّ الخامّ يراه حيّاً.
 */
const fs = require('fs');
const path = require('path');

/**
 * يُجرّد تعليقاتِ Swift (`//` و`/* … *\/` المتداخلة) ويحترم السلاسل (ومنها `"""`).
 * `blank` يُفرغ محتوى السلاسل أيضاً فلا يُخدع عدُّ الأقواس ولا نمطٌ بنصٍّ داخل سلسلة.
 */
function stripSwift(src, blank) {
    let out = '';
    let i = 0;
    let depth = 0;
    const n = src.length;
    const keep = (s) => (blank ? s.replace(/[^\n]/g, ' ') : s);
    while (i < n) {
        if (depth > 0) {
            if (src.startsWith('/*', i)) { depth++; i += 2; out += '  '; continue; }
            if (src.startsWith('*/', i)) { depth--; i += 2; out += '  '; continue; }
            out += src[i] === '\n' ? '\n' : ' ';
            i++;
            continue;
        }
        if (src.startsWith('//', i)) {
            while (i < n && src[i] !== '\n') { out += ' '; i++; }
            continue;
        }
        if (src.startsWith('/*', i)) { depth = 1; i += 2; out += '  '; continue; }
        const q = src.startsWith('"""', i) ? '"""' : (src[i] === '"' ? '"' : '');
        if (q) {
            let j = i + q.length;
            while (j < n && !src.startsWith(q, j)) {
                if (q === '"' && src[j] === '\n') break;
                j += src[j] === '\\' ? 2 : 1;
            }
            const end = Math.min(n, j + q.length);
            out += q + keep(src.slice(i + q.length, j)) + src.slice(j, end);
            i = end;
            continue;
        }
        out += src[i++];
    }
    return out;
}

/** حدودُ الكتلة من أوّل `{` بعد `at` حتى قوسها المقابل — على نصٍّ مُفرَغ السلاسل. */
function blockAt(t, at) {
    const open = t.indexOf('{', at);
    if (open < 0) return null;
    let d = 0;
    for (let x = open; x < t.length; x++) {
        if (t[x] === '{') d++;
        else if (t[x] === '}') { d--; if (d === 0) return { open, close: x }; }
    }
    return null;
}

/**
 * يجد صنفَ الجسر المعروض ويتحقّق أن موضعَي الجذر يتّفقان عليه.
 * @param {string} root جذرُ المستودع
 * @returns {{ errors: string[], name?: string, file?: string,
 *             didLoad?: string|null, storyboards: string[] }}
 *   `didLoad`: جسمُ `capacitorDidLoad()` مجرَّداً من التعليقات ومُفرَغَ السلاسل
 *   (بلا القوسين)، أو `null` إن لم يُعَد تعريفُها.
 */
function findBridgeRoot(root) {
    const errors = [];
    const storyboards = [];
    const dir = path.join(root, 'ios/App/App');
    if (!fs.existsSync(dir)) return { errors: ['مجلّدُ ios/App/App غير موجود'], storyboards };
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.swift'))
        .map((f) => ({ f, t: stripSwift(fs.readFileSync(path.join(dir, f), 'utf8'), true) }));

    // ① صنفٌ واحدٌ يرث CAPBridgeViewController.
    const subs = [];
    for (const { f, t } of files) {
        for (const m of t.matchAll(/\bclass\s+([A-Za-z_]\w*)\s*:\s*CAPBridgeViewController\b/g)) {
            subs.push({ f, t, name: m[1], at: m.index });
        }
    }
    if (subs.length !== 1) {
        errors.push(`المطلوبُ صنفٌ واحدٌ يرث CAPBridgeViewController في ios/App/App، والموجود ${subs.length}`
            + (subs.length ? ` (${subs.map((s) => s.name).join(' · ')})` : ''));
        return { errors, storyboards };
    }
    const X = subs[0];
    const cls = blockAt(X.t, X.at);
    if (!cls) {
        errors.push(`تعذّر تحديدُ جسم الصنف ${X.name}`);
        return { errors, name: X.name, file: X.f, storyboards };
    }
    const clsBody = X.t.slice(cls.open, cls.close + 1);
    const mDid = /\bfunc\s+capacitorDidLoad\s*\(\s*\)/.exec(clsBody);
    const did = mDid ? blockAt(clsBody, mDid.index) : null;
    const didLoad = did ? clsBody.slice(did.open + 1, did.close) : null;

    // ② كلُّ إسنادٍ للجذر في الكود هو هذا الصنف، وإسنادٌ واحدٌ على الأقلّ.
    //    (`=(?!=)`: المقارنةُ `== nil` ليست إسناداً.)
    let assigns = 0;
    for (const { f, t } of files) {
        for (const m of t.matchAll(/\brootViewController\s*=(?!=)\s*([^\n;]*)/g)) {
            assigns++;
            const rhs = m[1].trim();
            if (!new RegExp(`^${X.name}\\s*\\(\\s*\\)$`).test(rhs)) {
                errors.push(`${f}: rootViewController = ${rhs} — والمطلوبُ ${X.name}() وحده`);
            }
        }
    }
    if (!assigns) errors.push('لا يُسنَد rootViewController في أيّ ملفّ Swift — فلا يُعرف المتحكّمُ المعروض');

    // ③ وكلُّ storyboard يُسمّيه Info.plist متحكّمُ بدايته هذا الصنفُ من وحدة الهدف.
    const plistF = path.join(dir, 'Info.plist');
    const plist = fs.existsSync(plistF) ? fs.readFileSync(plistF, 'utf8') : '';
    if (!plist) errors.push('ios/App/App/Info.plist غير موجود');
    const names = new Set();
    for (const m of plist.matchAll(/<key>(UISceneStoryboardFile|UIMainStoryboardFile)<\/key>\s*<string>([^<]+)<\/string>/g)) {
        names.add(m[2].trim());
    }
    for (const b of names) {
        storyboards.push(b);
        const sbF = path.join(dir, 'Base.lproj', `${b}.storyboard`);
        if (!fs.existsSync(sbF)) { errors.push(`Info.plist يُسمّي ${b}.storyboard ولا ملفَّ بهذا الاسم`); continue; }
        const sb = fs.readFileSync(sbF, 'utf8');
        const init = /<document\b[^>]*\binitialViewController="([^"]+)"/.exec(sb);
        const tag = init && new RegExp(`<viewController\\b[^>]*\\bid="${init[1]}"[^>]*>`).exec(sb);
        if (!tag) { errors.push(`${b}.storyboard: لا يُعرف متحكّمُ البداية`); continue; }
        const attr = (k) => (new RegExp(`\\b${k}="([^"]*)"`).exec(tag[0]) || [])[1];
        if (attr('customClass') !== X.name || attr('customModuleProvider') !== 'target') {
            const show = (k) => (attr(k) === undefined ? `${k} غائب` : `${k}="${attr(k)}"`);
            errors.push(`${b}.storyboard: متحكّمُ البداية ${show('customClass')} ${show('customModule')}`
                + ` ${show('customModuleProvider')}`
                + ` — والمطلوب customClass="${X.name}" customModuleProvider="target"`);
        }
    }
    return { errors, name: X.name, file: X.f, didLoad, storyboards };
}

module.exports = { stripSwift, blockAt, findBridgeRoot };
