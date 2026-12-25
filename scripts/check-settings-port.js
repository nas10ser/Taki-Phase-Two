#!/usr/bin/env node
/**
 * حارسُ منفذ الإعدادات الواحد (v16.25) — node scripts/check-settings-port.js
 *
 * ── العيبُ الذي يحرسه ───────────────────────────────────────────────────
 * صفُّ `tax_settings` كان يُجلب **ثلاث مرّاتٍ** في فتحةٍ واحدة: دفعةً في
 * `AppContext`، ومفتاحاً مستقلّاً في `operatorIdentity` (يظهر في **كلّ** صفحةٍ
 * فيها تذييل)، وثالثاً في `useVatMode`. وقِيس على الإنتاج: نداءان
 * لـ`platform_settings` في فتحةِ الرئيسية.
 *
 *   ① كلُّ قارئٍ للإعدادات يمرّ بالمنفذ الواحد، لا بـ`from('platform_settings')`.
 *   ② و`tax_settings` في قائمة الجلب — وإلّا عاد المنفذُ بلا قيمةٍ له
 *      **بصمت** فترتدّ الشاشاتُ إلى الافتراضي وتبدو سليمة (درسُ v14.92).
 *   ③ وأيُّ حفظٍ من لوحة الضريبة يُبطل الدفعةَ — وإلّا قُدّمت القديمةُ دقيقة.
 *
 * 🪤 ويُستثنى ما يقرأ مفاتيحَ **خارج** قائمة الجلب (بوّابةُ الدفع · مفتاحُ
 *    الدفع داخل التطبيق · باقاتُ المواقع): منفذُ الدفعة لا يحملها، فتوجيهُها
 *    إليه يُرجع عدماً. الحارسُ يُقاس بالمفاتيح لا بأسماء الملفّات.
 */
const fs = require('fs');
const path = require('path');
const { walk } = require('./lib/walk');
const ROOT = path.join(__dirname, '..');
const R = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const strip = (src) => src
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '');

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

console.log('\nمنفذُ الإعدادات الواحد');

const ps = strip(R('src/context/platformSettings.ts'));

// ② المفتاحُ في قائمة الجلب
const keysMatch = /PLATFORM_SETTING_KEYS = \[([\s\S]*?)\];/.exec(ps);
const keysBlock = keysMatch ? keysMatch[1] : '';
check('`tax_settings` داخل قائمة الجلب', /'tax_settings'/.test(keysBlock),
    'مفتاحٌ خارج القائمة يعود بعدمٍ **بلا خطأ**، فترتدّ الشاشةُ إلى الافتراضي');

// ① القرّاءُ الثلاثة يمرّون بالمنفذ
for (const [name, file] of [
    ['AppContext', 'src/context/AppContext.tsx'],
    ['operatorIdentity', 'src/data/operatorIdentity.ts'],
    ['useVatMode', 'src/hooks/useVatMode.ts'],
    ['Subscription', 'src/pages/Subscription.tsx'],
]) {
    const src = strip(R(file));
    check(`${name} يستعمل المنفذ`, /fetchPlatformSetting(Rows)?\(/.test(src));
    const direct = [...src.matchAll(/from\(\s*'platform_settings'\s*\)[\s\S]{0,180}?eq\(\s*'key'\s*,\s*'([a-z_]+)'/g)]
        .map(m => m[1]);
    const batched = direct.filter(k => new RegExp(`'${k}'`).test(keysBlock));
    check(`${name}: لا قراءةَ مباشرةٍ لمفتاحٍ في الدفعة`, batched.length === 0,
        `يقرأ مباشرةً: ${batched.join(' · ')}`);
}

// ②ب 🔴 المنفذُ يقرأ من الدفعة وحدها، ومفتاحٌ ليس فيها يعود `null` بلا خطأ: صفحةُ الاشتراك سألته عن `payment_gateway_enabled`
//     فقالت «تعذّر التحميل» لكلّ تاجرٍ على خادمٍ لم تصله الهجرة (كشفه المتصفّحُ لا الاختبار: خادمُه الوهميّ كان يُجيب عن كلّ مفتاح).
const asked = (files) => files.flatMap(([f, src]) => [...strip(src).matchAll(/fetchPlatformSetting\(\s*(['"`])([a-z_]+)\1/g)].map((m) => [f, m[2]]));
const strays = (files) => asked(files).filter(([, k]) => !new RegExp(`'${k}'`).test(keysBlock)).map(([f, k]) => `${f}: ${k}`);
const every = walk(ROOT, ['src'], /\.tsx?$/).map((f) => [f, R(f)]);
check(`كلُّ مفتاحٍ يُسأل عنه المنفذُ داخلَ الدفعة (${asked(every).length} سؤالاً)`, asked(every).length >= 4 && strays(every).length === 0, strays(every).join(' · '));
check('🔨 وسؤالٌ عن مفتاحٍ خارجها يُمسك', strays([['x.tsx', "fetchPlatformSetting('payment_gateway_enabled').then(f)"]]).length === 1);

// ③ الإبطالُ بعد الحفظ
const tax = strip(R('src/pages/admin/AdminTax.tsx'));
check('لوحةُ الضريبة تُبطل الدفعةَ بعد الحفظ',
    /invalidatePlatformSettings\(\)/.test(tax) && /invalidateOperatorIdentity\(\)/.test(tax),
    'بلا إبطالٍ يُقدَّم الإعدادُ القديمُ لكلّ قارئٍ حتى تنتهي المهلة');
check('والمنفذُ يُصدّر الإبطال', /export const invalidatePlatformSettings/.test(ps));

// والمنفذُ مشاركٌ للطلب الطائر لا نداءٌ لكلّ سائل
check('المنفذُ يشارك الطلبَ الطائر', /memoAsync\(\s*'platform_settings:batch'/.test(ps));

// ④ 🔴 **التفريغُ على تبدّل الهويّة وحده.** كان يقع على كلّ حدثِ مصادقة،
//    و`INITIAL_SESSION` يقع لزائرٍ مجهولٍ أيضاً — فيمحو طلباً **طائراً**
//    فيُعاد فتحُه. قِيس على الإنتاج: دفعةُ الإعدادات مرّتين بفارق ٩٣ م.ث.
//    (v17.25: تتبّعُ الهويّة انتقل إلى `context/authListener.ts`، و`AppContext`
//    يُفرّغ في `onIdentityChange` وحده. والسلوكُ يُقاس بالتنفيذ أيضاً في
//    `test-auth-listener.js`: الزائرُ المجهولُ ليس «تبدّلاً»، والتجديدُ ليس تبدّلاً.)
{
    const ctx = strip(R('src/context/AppContext.tsx'));
    const calls = ctx.split('clearAsyncMemo()').length - 1;
    check('التفريغُ في `AppContext` على تبدّل الهويّة وحده',
        calls === 1 && /onIdentityChange: \(\) => clearAsyncMemo\(\)/.test(ctx),
        `مواضعُ التفريغ: ${calls} — تفريغٌ خارج تبدّل الهويّة يمحو الطلبَ الطائرَ فيتكرّر النداء`);
    const lis = strip(R('src/context/authListener.ts'));
    const i = lis.indexOf('sink.onIdentityChange(uid)');
    const near = i > 0 ? lis.slice(Math.max(0, i - 300), i) : '';
    check('والمستمعُ يُنادي التبدّلَ مشروطاً بتغيّر المعرّف',
        /if \(uid !== lastUid\) \{/.test(near),
        'نداءٌ بلا شرطٍ يمحو الطلبَ الطائرَ فيتكرّر النداء');
    // 🪤 والشرطُ وحده لا يكفي: المرجعُ إن بدأ `undefined` صار أوّلُ حدثٍ
    //    «تبدّلاً» للزائر المجهول (يصل بـ`null`) — فيُفرَّغ المخزونُ وسطَ
    //    الطلب الطائر ويتكرّر النداءُ كما كان. قِيس مرّتين قبل أن يُضبط.
    check('ومرجعُ الهويّة يبدأ `null` لا `undefined`',
        /let lastUid: string \| null = null;/.test(lis),
        'بدءٌ بـ undefined يجعل أوّلَ حدثٍ تبدّلاً فيعود التكرار');
}

console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} ناجح · ${fail} فاشل\n`);
process.exit(fail === 0 ? 0 : 1);
