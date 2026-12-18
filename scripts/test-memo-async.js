#!/usr/bin/env node
/**
 * اختبارُ `memoAsync` — **تنفيذيّ لا نصّيّ** (v16.17)
 *
 * يُترجَم الملفُّ الحقيقيُّ بـtsc إلى مجلّدٍ مؤقّت ثمّ يُشغَّل، فما يُقاس هو
 * الكودُ الذي يُشحن لا نسخةٌ منه. والعقدُ خمسُ خصائص:
 *   ① نداءان متزامنان على نفس المفتاح ⇒ **تشغيلٌ واحد**.
 *   ② نداءٌ ثانٍ داخل العمر ⇒ بلا تشغيل.
 *   ③ نداءٌ بعد العمر ⇒ تشغيلٌ جديد (ذاكرةٌ بلا عمرٍ تكذب على التاجر).
 *   ④ **الفشلُ لا يُخزَّن** — وإلّا جمّد خطأُ شبكةٍ عابرٌ دقيقةً كاملة.
 *   ⑤ مفتاحان مختلفان ⇒ تشغيلان (مفتاحٌ ناقصٌ يُسلّم جوابَ متجرٍ لآخر).
 *   ⑩–⑬ (v17.25) **الإبطالُ يُبطل الطائرَ أيضاً**: طلبٌ أُبطل وهو في الطريق لا
 *      يكتب جوابَه القديم حين يصل، ولا يطرد الطلبَ الأحدث (بعد الحفظ تُقرأ
 *      الذاكرة — وجوابٌ قديمٌ متأخّرٌ كان يُعيد ما قبل الحفظ دقيقةً كاملة).
 *      وجدته جلستان معاً: الإصلاحُ شُحن في v17.24 (`fly`، ومعه
 *      `test-follower-count.js` من باب صفحة المتجر)، وهذه حالاتُه من باب الذاكرة.
 *   ⑭–⑯ (v17.25) **جوابُ سوبابيس الفاشل لا يُخزَّن**: النداءُ لا يرمي بل يُرجع
 *      `{ data: null, error }` قيمةً — فكان الخطأُ يُحفظ جواباً دقيقةً كاملة.
 *      وحجزٌ يُرفض بلا منضمٍّ لا يترك «رفضاً بلا معالج».
 *   ⑰ والحجزُ المحسومُ يعيش بعمره ثمّ يُعاد السؤال.
 *   ⑱–⑲ (v17.25) **بالمستمع الحقيقيّ وتوصيلة `AppContext` نفسِها**: الإقلاعُ
 *      بحسابٍ محفوظ لا يمحو جوابَ الإقلاع الطائر (كان يُعاد: نداءان بدل واحد)،
 *      ودخولٌ حقيقيٌّ بعد تصفّحٍ مجهول يُفرّغ.
 * 🪤 وحارسُ الاكتمال: وعدٌ لا يُحسم يُفرغ حلقةَ الأحداث فيخرج Node **بصفر**
 *    بلا ملخّص — أي أن كسرةً تُعلّق اختباراً كانت «تنجح». (أمسكته المراجعة.)
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-memo-'));
try {
    execFileSync('npx', ['tsc', path.join(root, 'src/utils/memoAsync.ts'),
        '--outDir', out, '--module', 'commonjs', '--target', 'es2020', '--skipLibCheck'],
        { cwd: root, stdio: 'pipe' });
} catch (e) {
    console.error('✗ تعذّرت ترجمةُ memoAsync.ts:', String(e.stdout || e.message).slice(0, 400));
    process.exit(1);
}
const { memoAsync, clearAsyncMemo, reserveAsyncMemo, primeAsyncMemo, invalidateAsyncMemo } = require(path.join(out, 'memoAsync.js'));
// المستمعُ الحقيقيّ — `transpileModule` لا `tsc`: `tsc` يتبع استيراداته (أنواعاً) إلى
// التطبيق كلِّه. واستيراداتُه كلُّها `import type` فتُحذف عند الترجمة.
const ts = require(path.join(root, 'node_modules', 'typescript'));
fs.writeFileSync(path.join(out, 'authListener.js'), ts.transpileModule(
    fs.readFileSync(path.join(root, 'src/context/authListener.ts'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } }).outputText);
const { createAuthListener } = require(path.join(out, 'authListener.js'));

// 🪤 حارسُ الاكتمال (السببُ في الترويسة): خروجٌ قبل الملخّص فشلٌ لا نجاح.
let finished = false;
process.on('beforeExit', () => {
    if (!finished) { console.log('  ✗ الاختبارُ لم يكتمل — وعدٌ لم يُحسم فخرج Node قبل الملخّص'); process.exit(1); }
});
setTimeout(() => { console.log('  ✗ الاختبارُ تجاوز مهلتَه (٣٠ ثانية)'); process.exit(1); }, 30_000).unref();

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}`);
    if (!ok && detail) console.log(`      ${detail}`);
    ok ? pass++ : fail++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
    console.log('\nmemoAsync — مُقاسٌ بالتنفيذ');

    // ① نداءان متزامنان
    clearAsyncMemo();
    let runs = 0;
    const slow = async () => { runs++; await sleep(40); return 'A'; };
    const [a, b] = await Promise.all([memoAsync('k', 5000, slow), memoAsync('k', 5000, slow)]);
    check('نداءان متزامنان ⇒ تشغيلٌ واحد', runs === 1 && a === 'A' && b === 'A', `runs=${runs}`);

    // ② داخل العمر
    const c = await memoAsync('k', 5000, slow);
    check('نداءٌ داخل العمر ⇒ بلا تشغيل', runs === 1 && c === 'A', `runs=${runs}`);

    // ③ بعد العمر
    await sleep(60);
    await memoAsync('k', 50, slow);
    check('نداءٌ بعد العمر ⇒ تشغيلٌ جديد', runs === 2, `runs=${runs}`);

    // ④ الفشلُ لا يُخزَّن
    clearAsyncMemo();
    let fruns = 0;
    const boom = async () => { fruns++; throw new Error('شبكة'); };
    await memoAsync('f', 5000, boom).catch(() => {});
    await memoAsync('f', 5000, boom).catch(() => {});
    check('الفشلُ لا يُخزَّن', fruns === 2, `fruns=${fruns}`);

    // ⑤ مفتاحان مختلفان
    clearAsyncMemo();
    let kruns = 0;
    const idn = async () => { kruns++; return kruns; };
    const r1 = await memoAsync('s:1', 5000, idn);
    const r2 = await memoAsync('s:2', 5000, idn);
    check('مفتاحان مختلفان ⇒ تشغيلان وجوابان', kruns === 2 && r1 !== r2, `kruns=${kruns}`);

    // ⑥ التفريغ يعمل فعلاً
    clearAsyncMemo();
    let zruns = 0;
    const z = async () => { zruns++; return 'z'; };
    await memoAsync('z', 5000, z);
    clearAsyncMemo();
    await memoAsync('z', 5000, z);
    check('clearAsyncMemo يُفرّغ فعلاً', zruns === 2, `zruns=${zruns}`);

    // ⑦ الحجزُ بوعدٍ طائر — وهو ما يُسقط نداءات الأبناء فعلاً
    clearAsyncMemo();
    let childRuns = 0;
    let settle; const bundle = new Promise((r) => { settle = r; });
    reserveAsyncMemo('k2', bundle.then((v) => ({ data: v })));
    const childAsk = memoAsync('k2', 5000, async () => { childRuns++; return { data: 'own' }; });
    settle('bundled');
    const got = await childAsk;
    check('⑦ الابنُ ينضمّ للوعد المحجوز ولا يفتح نداءه',
        childRuns === 0 && got.data === 'bundled', `runs=${childRuns} got=${JSON.stringify(got)}`);

    // ⑧ ولا يدهس الحجزُ جواباً حيّاً
    // 🪤 ويُقرأ **بعد** أن يُحسم وعدُ الحجز: القراءةُ الفوريّة تُصيب `done`
    //    فتمرّ ولو كان الحجزُ قد داس — والدهسُ يقع عند الحسم لا عند الحجز.
    clearAsyncMemo();
    primeAsyncMemo('k3', { data: 'الأقدمُ حيّ' });
    reserveAsyncMemo('k3', Promise.resolve({ data: 'الوافدُ' }));
    await new Promise((r) => setTimeout(r, 20));
    const keep = await memoAsync('k3', 5000, async () => ({ data: 'نداءٌ' }));
    check('⑧ ولا يدهس الحجزُ جواباً حيّاً', keep.data === 'الأقدمُ حيّ', JSON.stringify(keep));

    // ⑨ وبعد الحسم يُخزَّن فيُصيب السائلُ المتأخّر بلا شبكة
    clearAsyncMemo();
    let lateRuns = 0;
    reserveAsyncMemo('k4', Promise.resolve({ data: 'جاهز' }));
    await memoAsync('k4', 5000, async () => { lateRuns++; return { data: 'x' }; });
    await new Promise((r) => setTimeout(r, 10));
    const late = await memoAsync('k4', 5000, async () => { lateRuns++; return { data: 'x' }; });
    check('⑨ والسائلُ المتأخّرُ يُصيب المخزون', lateRuns === 0 && late.data === 'جاهز', `runs=${lateRuns}`);

    // ⑩ جوابٌ قديمٌ يصل بعد إبطالٍ وقراءةٍ طازجة ⇒ لا يُسمّم الذاكرة
    clearAsyncMemo();
    let s10; const old10 = new Promise((r) => { s10 = r; });
    const p10 = memoAsync('k10', 5000, () => old10);            // قراءةٌ طائرة قبل الحفظ
    invalidateAsyncMemo('k10');                                   // الحفظُ يُبطل
    // 🪤 بسباقٍ مع مؤقّت: إبطالٌ لا يُسقط الطائرَ يجعل هذه القراءةَ تنضمّ إلى القديم
    //    الذي لا يُحسم إلّا بعدها — فيتعلّق الاختبارُ بدل أن يفشل باسمه.
    const fresh10 = await Promise.race([memoAsync('k10', 5000, async () => 'بعد الحفظ'),
        sleep(300).then(() => '⏱ عالقة: انضمّت إلى الطائر القديم')]);
    s10('قبل الحفظ');
    const asked10 = await p10;                                    // السائلُ الأقدمُ يستلم ما سأل
    let runs10 = 0;
    const after10 = await memoAsync('k10', 5000, async () => { runs10++; return 'نداء'; });
    check('⑩ جوابٌ قديمٌ يصل بعد الإبطال لا يُسمّم الذاكرة',
        fresh10 === 'بعد الحفظ' && asked10 === 'قبل الحفظ' && after10 === 'بعد الحفظ' && runs10 === 0,
        `الذاكرة: «${after10}» (المتوقَّع: «بعد الحفظ») · runs=${runs10}`);

    // ⑪ وجوابٌ قديمٌ يصل والأحدثُ ما زال طائراً ⇒ لا يطرده: السائلُ الثالث ينضمّ للأحدث
    clearAsyncMemo();
    let sa, sb; const A11 = new Promise((r) => { sa = r; }), B11 = new Promise((r) => { sb = r; });
    let runs11 = 0;
    const pa = memoAsync('k11', 5000, () => { runs11++; return A11; });
    invalidateAsyncMemo('k11');
    const pb = memoAsync('k11', 5000, () => { runs11++; return B11; });
    sa('قديم'); await pa;
    const pc = memoAsync('k11', 5000, () => { runs11++; return Promise.resolve('ثالث'); });
    sb('أحدث');
    const [vb, vc] = await Promise.all([pb, pc]);
    check('⑪ ولا يطرد الطلبَ الأحدث: السائلُ الثالث ينضمّ إليه',
        vb === 'أحدث' && vc === 'أحدث' && runs11 === 2,
        `الثالثُ استلم «${vc}» (المتوقَّع: «أحدث») · runs=${runs11}`);

    // ⑫ والحجزُ مثلُه: حجزٌ أُبطل وهو طائرٌ لا يكتب حين يُحسم
    clearAsyncMemo();
    let s12; const r12 = new Promise((r) => { s12 = r; });
    reserveAsyncMemo('k12', r12);
    invalidateAsyncMemo('k12');
    s12('محجوزٌ قديم'); await r12; await sleep(5);
    let runs12 = 0;
    const got12 = await memoAsync('k12', 5000, async () => { runs12++; return 'طازج'; });
    check('⑫ وحجزٌ أُبطل وهو طائرٌ لا يكتب حين يُحسم', got12 === 'طازج' && runs12 === 1,
        `استُلم «${got12}» (المتوقَّع: «طازج») · runs=${runs12}`);

    // ⑬ وحجزٌ أُبطل وهو طائرٌ لا يطرد الطلبَ الأحدث حين يُحسم
    clearAsyncMemo();
    let s13, t13; const r13 = new Promise((r) => { s13 = r; }), n13 = new Promise((r) => { t13 = r; });
    let runs13 = 0;
    reserveAsyncMemo('k13', r13);
    invalidateAsyncMemo('k13');
    const pn = memoAsync('k13', 5000, () => { runs13++; return n13; });
    s13('محجوزٌ قديم'); await r13; await sleep(5);
    const pt = memoAsync('k13', 5000, () => { runs13++; return Promise.resolve('ثالث'); });
    t13('أحدث');
    const [vn, vt] = await Promise.all([pn, pt]);
    check('⑬ وحجزٌ أُبطل وهو طائرٌ لا يطرد الأحدث: السائلُ الثالث ينضمّ إليه',
        vn === 'أحدث' && vt === 'أحدث' && runs13 === 1,
        `الثالثُ استلم «${vt}» (المتوقَّع: «أحدث») · runs=${runs13}`);

    // ⑭ جوابُ سوبابيس الفاشل قيمةٌ لا رمي — يُسلَّم ولا يُخزَّن، والناجحُ بعده يُخزَّن
    clearAsyncMemo();
    let runs14 = 0;
    const e1 = await memoAsync('k14', 5000, async () => { runs14++; return { data: null, error: { message: 'شبكة' } }; });
    const e2 = await memoAsync('k14', 5000, async () => { runs14++; return { data: 'عاد الخادم', error: null }; });
    const e3 = await memoAsync('k14', 5000, async () => { runs14++; return { data: 'لا يُنادى', error: null }; });
    check('⑭ جوابٌ يحمل خطأً يُسلَّم ولا يُخزَّن، والناجحُ بعده يُخزَّن',
        !!e1.error && e2.data === 'عاد الخادم' && e3.data === 'عاد الخادم' && runs14 === 2,
        `الثاني: «${e2.data}» (المتوقَّع: «عاد الخادم» — لا الخطأُ المخزَّن) · runs=${runs14}`);

    // ⑮ والحجزُ مثلُه — وهو ارتدادُ صفحة المتجر حين تسقط حمولتُها ثمّ ارتدادُها
    clearAsyncMemo();
    reserveAsyncMemo('k15', Promise.resolve({ data: null, error: { message: 'شبكة' } }));
    const j15 = await memoAsync('k15', 5000, async () => ({ data: 'لا يُنادى', error: null }));
    await sleep(5);
    let runs15 = 0;
    const a15 = await memoAsync('k15', 5000, async () => { runs15++; return { data: 'طازج', error: null }; });
    check('⑮ وحجزٌ حُسم بخطأ: المنضمُّ يرى الخطأ، والتالي يسأل الخادم',
        !!j15.error && a15.data === 'طازج' && runs15 === 1, `التالي استلم «${a15.data}» · runs=${runs15}`);

    // ⑯ حجزٌ يُرفض بلا منضمّ ⇒ لا «رفضٌ بلا معالج»؛ والمنضمُّ يرى الرفضَ كما هو
    let unhandled = 0;
    const onUnhandled = () => { unhandled++; };
    process.on('unhandledRejection', onUnhandled);
    clearAsyncMemo();
    reserveAsyncMemo('k16', Promise.reject(new Error('سقطت الحمولةُ وارتدادُها')));
    await sleep(20);
    reserveAsyncMemo('k16b', new Promise((_, rej) => setTimeout(() => rej(new Error('رفض')), 5)));
    const seen16 = await memoAsync('k16b', 5000, async () => 'لا يُنادى').then(() => 'حُسم', (e) => e.message);
    await sleep(20);
    process.off('unhandledRejection', onUnhandled);
    check('⑯ حجزٌ يُرفض بلا منضمٍّ لا يترك «رفضاً بلا معالج»، والمنضمُّ يرى الرفض',
        unhandled === 0 && seen16 === 'رفض', `بلا معالج: ${unhandled} · المنضمّ: ${seen16}`);

    // ⑰ والحجزُ المحسومُ يعيش بعمره ثمّ يُعاد السؤال (ذاكرةٌ بلا عمرٍ تكذب على التاجر)
    clearAsyncMemo();
    reserveAsyncMemo('k17', Promise.resolve('محجوز'));
    await sleep(5);
    let runs17 = 0;
    const in17 = await memoAsync('k17', 40, async () => { runs17++; return 'نداء'; });
    await sleep(60);
    const out17 = await memoAsync('k17', 40, async () => { runs17++; return 'نداء'; });
    check('⑰ والحجزُ المحسومُ يعيش بعمره ثمّ يُعاد السؤال', in17 === 'محجوز' && out17 === 'نداء' && runs17 === 1,
        `داخل العمر: «${in17}» · بعده: «${out17}» · runs=${runs17}`);

    // ⑱–⑲ بالمستمع الحقيقيّ — وبتوصيلة `AppContext` نفسِها (مُثبَّتةٌ نصّاً هنا)
    const appSrc = fs.readFileSync(path.join(root, 'src/context/AppContext.tsx'), 'utf8');
    const wired = /onIdentityChange:\s*\(\)\s*=>\s*clearAsyncMemo\(\)/.test(appSrc);
    check('وتوصيلةُ AppContext هي التي تُحاكى هنا: `onIdentityChange: () => clearAsyncMemo()`', wired);
    const mkListener = () => createAuthListener({ hydrated: { current: null }, onIdentityChange: () => clearAsyncMemo(),
        onSignedOut: () => {}, onSessionUser: () => {}, hydrate: () => {}, defer: () => {} });
    const sess = (id) => ({ user: { id, user_metadata: {} } });
    // ⑱ فتحٌ بحسابٍ محفوظ: دفعةُ الإعدادات طائرةٌ حين تصل الجلسةُ المستعادة
    clearAsyncMemo();
    let boot = 0; let s18; const gate18 = new Promise((r) => { s18 = r; });
    const L18 = mkListener();
    const first18 = memoAsync('platform_settings:batch', 60_000, () => { boot++; return gate18; });
    L18('INITIAL_SESSION', sess('u-1'));
    s18(['rows']); await first18;
    await memoAsync('platform_settings:batch', 60_000, async () => { boot++; return ['again']; });
    check('⑱ الإقلاعُ بحسابٍ محفوظ لا يمحو جوابَ الإقلاع الطائر: نداءٌ واحد', boot === 1,
        `نداءاتُ الدفعة: ${boot} (المتوقَّع ١)`);
    // ⑲ تصفّحٌ مجهولٌ ثمّ دخول، ثمّ خروجٌ ودخولٌ بحسابٍ آخر ⇒ يُفرَّغ في كلٍّ منهما
    clearAsyncMemo();
    let runs19 = 0; const L19 = mkListener();
    const ask19 = (v) => memoAsync('who', 60_000, async () => { runs19++; return v; });
    L19('INITIAL_SESSION', null);
    await ask19('مجهول');
    L19('SIGNED_IN', sess('u-1'));
    const w1 = await ask19('u-1');
    L19('SIGNED_OUT', null); L19('SIGNED_IN', sess('u-2'));
    const w2 = await ask19('u-2');
    check('⑲ ودخولٌ حقيقيٌّ يُفرّغ: بعد المجهول وبعد حسابٍ آخر', w1 === 'u-1' && w2 === 'u-2' && runs19 === 3,
        `بعد الدخول: «${w1}» · بعد التبديل: «${w2}» · runs=${runs19}`);

    fs.rmSync(out, { recursive: true, force: true });
    finished = true;
    console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} ناجح · ${fail} فاشل\n`);
    process.exit(fail === 0 ? 0 : 1);
})();
