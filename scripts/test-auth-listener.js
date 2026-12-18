#!/usr/bin/env node
/**
 * test-auth-listener.js — **الدخولُ الثاني لا يتجمّد** (v17.25) — بالتنفيذ
 * ═══════════════════════════════════════════════════════════════════════════
 * بلاغُ ناصر: «خروج ⇒ دخولٌ بحسابٍ آخر ⇒ خروج ⇒ دخولٌ بالحساب الأوّل ⇒
 * يعلّق الموقع». والجذرُ قفلُ مصادقةٍ ميّت: المستمعُ القديم كان `async`
 * ينادي المكتبةَ وهي ممسكةٌ بالقفل (الشرحُ في `src/context/authListener.ts`).
 *
 * يُشغَّل هنا **الكودُ الحقيقيّ** لا نسخةٌ منه: `@supabase/supabase-js` كما
 * في الإنتاج، و`authService` و`supabaseClient` و`authListener` مترجَمةً من
 * `src/` — والشبكةُ وحدها وهميّة (GoTrue · PostgREST · دالّةُ `phone-login`).
 * وكلُّ حالةٍ في عمليّةٍ مستقلّة: عميلٌ وقفلٌ وتخزينٌ جديدة، فلا تتسرّب
 * مؤقّتاتُ حالةٍ إلى أخرى.
 *
 *  ① تسلسلُ ناصر بأربع تركيبات (جوّال/بريد × الحسابين): كلُّ خطوةٍ تنتهي،
 *     والقفلُ حرٌّ في الختام، والحسابُ الأخير محمَّلٌ من صفّه الحقيقيّ.
 *  ② عودةُ التطبيق من الخلفية (`visibilitychange`): المكتبةُ تبثّ `SIGNED_IN`
 *     وهي ممسكةٌ بالقفل — الطريقُ الثاني إلى نفس القفل الميّت.
 *  ③ تحميلٌ متأخّرٌ لا يكتب فوق حسابٍ خرج (خصوصيّةُ جهازٍ مشترك).
 *  ④ `SIGNED_OUT` يُحترم دائماً: تجديدٌ طائرٌ + خروج ⇒ لا «دخولَ شبحٍ».
 *  ⑤ الخروجُ يُبطل جلسةَ هذا الجهاز على الخادم (`scope=local`) — ولا يمسّ
 *     جلسةً أحدث، ولا يُعيد تحميلَ الصفحة.
 *  ⑥ الهويّةُ: يُفرَّغ المخزونُ عند تبدّلها وحده، والتحميلُ مرّةً لكلّ دخول.
 *  ⑦ ورمزٌ مخزَّنٌ انتهى (ساعةُ الجهاز متأخّرة) يرفضه الإبطالُ بـ`bad_jwt` —
 *     الردُّ المقيس على الإنتاج — فيُجدَّد تجديداً خامّاً ثمّ تُبطَل الجلسة،
 *     بلا أن تعود إلى الجهاز.
 *  ⑧ ويُبطَل ولو لم تبلغ ترويسةُ الإصدار المتصفّحَ (إعدادُ CORS): المكتبةُ
 *     حينها لا تقرأ `bad_jwt` من الشكل الجديد، فالتجديدُ لا يُشترط برمزٍ بعينه.
 *  ⑨ الخروجُ أثناء «الدخول كحسابٍ آخر» يُبطل الجلستين: التنكّرَ ونسخةَ المدير.
 *  ⑩ و`dropImpersonationBackup` (مستمعُ `SIGNED_OUT`): يمحو النسخةَ فوراً ولا
 *     يطلب الشبكةَ داخل الحدث، ثمّ يُبطلها بعده.
 *  ⑪ (v17.26) **ومسارُ «التوكن مرفوض»** (`fetchWithAuthRecovery`): ردُّ PostgREST
 *     ٤٠١ على رمزٍ مرفوض ⇒ يُقرأ الرمزان ثمّ يُمسح التخزينُ ثمّ تُبطَل الجلسةُ على
 *     الخادم **ثمّ** يُعاد التحميل — كان يمسح ويُعيد التحميل فتبقى الجلسةُ يتيمةً
 *     حيّة. بخمسَ عشرةَ حالة (`recover-*`): توقيعٌ مرفوض (الشكلُ المقيس) · رمزٌ منتهٍ —
 *     وكلاهما بأشواطٍ بزمن جدة (١٣٥ م.ث) · إبطالٌ معلَّق (التحميلُ عند السقف لا بعده) ·
 *     جلسةٌ أُبطلت أصلاً (لا تكرار) · ردّان مرفوضان معاً (استردادٌ واحد — والقديمُ أعاد
 *     التحميلَ مرّتين) · ٤٠١ لا تخصّ الرمز (لا شيء) · تخزينٌ يرفض المسح (لا إبطالَ ولا
 *     تحميلَ — وإلّا فحلقةُ إعادة تحميلٍ لا تنتهي) · تخزينٌ يرمي عند القراءة (المنادي
 *     يتسلّم الـ٤٠١ نفسَه، وكان القديمُ يحوّله استثناءً: `status 0`) · زائرٌ رُفض مفتاحُه
 *     (لا شيء — وإلّا فحلقةٌ لكلّ زائر) · ٤٠١ من دالّة حافة (`telegram-auth` «expired»،
 *     ودالّةٌ يُسمّي جسمُها الرمز: لا شيء — PostgREST وحده الحَكَم) · جلسةٌ أحدثُ حلّت قبل
 *     الردّ، أو **أثناء قراءة جسمه** (لا تُمسّ) · التنكّر (نسخةُ المدير تُمحى وتُبطَل معها) ·
 *     وجلسةٌ تُكتب أثناء انتظار الإبطال: نفسُها ⇒ تُمسح قبل التحميل، وأخرى ⇒ تبقى.
 *  ⑫ (v17.26) **والإقلاعُ بلا جلسة** (`boot-*`): المكتبةُ تمسح عند الإقلاع جلسةً رُفض
 *     تجديدُها قبل أن نشترك، فتُسقَط نسخةُ المدير اليتيمة وتُبطَل — وتبقى إن بقيت الجلسةُ
 *     في التخزين (تجديدٌ تعذّر مؤقّتاً: إسقاطُها يقطع على المدير طريقَ عودته).
 *  ⑬ (v17.28) **وإعادةُ التحميل لا تتكرّر** (`loop-*` · `boot-drop-*` · `recover-in-window*`):
 *     داخل تيليجرام يُدخَل المستخدمُ تلقائياً عند كلّ إقلاع، فإن رفض PostgREST رموزاً أصدرها
 *     GoTrue للتوّ (تدويرُ المفتاح: الخدمتان تُعاد تشغيلُهما بلا ترتيب) صار «مسحٌ ⇐ إبطالٌ ⇐
 *     تحميلٌ ⇐ دخولٌ ⇐ رفض» حلقةً لا تنتهي. والحالاتُ **عبر تحميلاتٍ حقيقيّة**: كلُّ مرحلةٍ
 *     (`#1` `#2` `#3`) عمليّةٌ جديدة تتسلّم تخزينَ سابقتها (`--state`) كما يتسلّمه المتصفّح.
 *     · `loop-tg`: الأولى تُعيد التحميل · الثانية لا تُدخل تلقائياً، وإن رُفضت جلسةٌ فيها خرجت
 *       في مكانها بلا تحميل وقيل السبب · الثالثة لا شيء — والزرُّ الصريحُ يبقى يعمل.
 *     · `loop-writeback`: تجديدٌ طائرٌ يكتب الجلسةَ المُبطَلة بعد آخر فحص ⇒ يُسقطها الإقلاعُ
 *       بمعرّفها قبل أن تراها المكتبة ثمّ يُبطلها — ولا رسالةَ ثانية.
 *     · `boot-drop-*` / `boot-keep-other`: وسمٌ قديمٌ يُسقط جلستَه أيضاً، وجلسةٌ أخرى لا تُمسّ ولا
 *       يُقال لصاحبها «أخرجناك». · `recover-in-window*`: داخل النافذة لا تحميل، ودخولٌ في تبويبٍ آخر
 *       **أثناء انتظار القفل** لا يُبطَل. · `recover-mark-unwritable`: وسمٌ لا يُكتب ⇒ خروجٌ في المكان.
 *
 * 🪤 **والخادمُ الوهميُّ يُقاس على الحقيقيّ لا يُتخيَّل** (قِيس على الإنتاج):
 *    Kong يردّ ٤٠١ «No API key found in request» لكلّ طلبٍ بلا `apikey`، وGoTrue
 *    يردّ الشكلَ الجديد `{code,message}` لطلبٍ يحمل `X-Supabase-Api-Version`.
 *    ونومٌ ثابتٌ قبل الفحص لا يكفي: سلسلةُ إبطالٍ ثمّ خروجٍ متأخّرٍ أطولُ منه —
 *    فالفحصُ ينتظر **هدوءَ الشبكة** (`settle`).
 *
 * 🪤 **الفشلُ افتراضيّ** (`process.exitCode = 1`) وحارسُ تجمّدٍ لكلّ حالة:
 *    القفلُ الميّتُ وعدٌ لا ينتهي، وNode يخرج بصفرٍ صامتاً إن فرغت حلقتُه.
 * 🪤 وكُسر الاختبارُ عمداً قبل اعتماده (المستمعُ يَنتظر التحميل ⇒ ① و②
 *    تتجمّدان · `isCurrent` دائماً صحيح ⇒ ③ تسقط · إهمالُ `SIGNED_OUT` ⇒ ④ ·
 *    حذفُ الإبطال أو نطاقٌ `global` ⇒ ⑤ · إبطالٌ بلا تجديد ⇒ ⑦ · تجديدٌ
 *    بـ`refreshSession` يحفظ الجلسة ⇒ ⑦ · انتظارُ الإبطال قبل تسجيل الخروج ⇒ ⑤
 *    · تجديدٌ خامٌّ بلا `apikey` ⇒ ⑦ · الشرطُ `bad_jwt` وحده ⇒ ⑧ · خروجٌ لا يقرأ
 *    نسخةَ المدير ⇒ ⑨ · شبكةٌ داخل الحدث ⇒ ⑩) — والتفصيلُ في `progress.md`.
 *    ولـ⑪ (v17.26) عشرُ كسراتٍ في `supabaseClient.ts`، كلٌّ سقط لسببه: بلا إبطال ·
 *    إبطالٌ لا يُنتظر (يضيع مع التحميل) · الرمزان بعد المسح · بلا فحص `recovering`
 *    الثاني (تحميلان) · `refreshSession` (عادت الجلسة) · تحميلٌ أو إبطالٌ رغم فشل
 *    المسح · نمطٌ أوسع («unauthorized» ⇒ تمسح ردَّ البوّابة) · الإبطالُ قبل المسح ·
 *    سقفٌ تسعُ ثوانٍ — ثمّ قراءةُ التخزين القديمة (⇒ `status 0`). والكودُ القديم
 *    كاملاً ⇒ ١٥ إخفاقاً. ثمّ بعد المراجعة ثلاثَ عشرةَ كسرةً أخرى، كلٌّ سقط لسببه وحده:
 *    بلا حارس الزائر (حلقة) · النمطُ القديم مع أيّ مسار · أيُّ مسارٍ وحده · بلا مطابقة
 *    الرمز · بلا إعادة السؤال بعد القراءة · بلا نسخة المدير · بلا مسح العائدة · مسحُ أيِّ
 *    عائدة · بلا نداء الإقلاع · ندائه مع حساب · ندائه عند الخروج · إسقاطٌ رغم الجلسة ·
 *    وسقفٌ ١٠٠ م.ث (يمرّ بأشواطٍ ١٥ م.ث ويسقط بـ١٣٥ — أمسكته المراجعة).
 *    ولـ⑬ (v17.28) سبعَ عشرةَ كسرةً، كلٌّ سقط لسببه: بلا تخطّي تيليجرام · بلا فرع النافذة ·
 *    بلا إسقاط الإقلاع · بلا كتابة الوسم · «حديثةٌ؟» بعد الكتابة (فلا تحميلَ أبداً: ١٤ حالة) ·
 *    `out` دائماً صحيح · بلا انتظار القفل قبل السؤال · نافذةُ ١٠ م.ث · رسالةٌ لا تُطوى (عند الإقلاع،
 *    وفي المكان، ولجلسةٍ أخرى) · بلا حدث · بلا إبطال الإقلاع · علَمٌ لا يُنزَل · إسقاطٌ بالعمر ·
 *    بلا رسالة الإقلاع · ووسمٌ بلا معرّف.
 * 🪤 **وأوّلُ تشغيلٍ لـ`recover-in-window-other-login` لم يختبر شيئاً**: افترضتُ أن الطلبَ يخرج قبل أن
 *    يأخذ التجديدُ القفل، فخرج بعده **حاملاً رمزَ التبويب الآخر** — فالـ٤٠١ لم تخصّ جلستنا أصلاً. ⇒ يُؤخَّر
 *    الردّ، ويُنتظر حتى يُسجَّل الطلبُ برمز الجلسة الأولى، ثمّ يبدأ التجديد؛ ويُفحص الرمزُ الذي حمله.
 *    وكشفت الحالةُ عيباً حقيقيّاً: السؤالُ «هل حلّت جلسةٌ أخرى؟» لحظةَ المسح يرى تخزيناً فارغاً **حتماً**،
 *    فيُبطل `signOut` (بعد انتظار القفل) دخولاً وقع أثناءه ⇒ يُسأل بعد `getSession()` (ينتظر القفل).
 * 🪤 وردودُ ⑪ مقيسةٌ على الإنتاج (١٨ ديسمبر ٢٠٢٦، رمزٌ بتوقيعٍ مزوَّر ومفتاحٌ خاطئ):
 *    PostgREST ⇒ ٤٠١ `PGRST301` «No suitable key or wrong key type» · GoTrue ⇒ ٤٠٣
 *    `bad_jwt` · Kong بمفتاحٍ خاطئ ⇒ ٤٠١ `{"message":"Unauthorized"}`. أمّا جسمُ
 *    «رمزٍ منتهٍ» عند PostgREST (`PGRST303` «JWT expired») فمن وثيقته **لا من قياس**:
 *    لا يُوقَّع رمزٌ منتهٍ صحيحٌ بلا سرّ الخادم — والمسارُ لا يتوقّف عليه: ٤٠١ و«JWT».
 */
/* global Response, Headers, ReadableStream */
// 🪤 عالميّان في نود ١٨+ (والمحرّكُ المعلَن ≥٢٤) ويغيبان عن قائمة المدقّق لسكربتات
//    Node — وغيابُهما أسقط `npm run lint` وحده: الاختبارُ أخضرُ تحت `node`، فلا
//    يكشفه `npm test`؛ البناءُ الكاملُ يكشفه. والتصريحُ هنا لا في الإعداد العامّ:
//    `scripts/lib/cdp-shot.js` يصرّح بـ`Response` لنفسه، فإدراجُه عامّاً يُسقطه
//    بـ`no-redeclare` (قِيس) — النمطُ القائمُ هو التصريحُ في الملفّ.
'use strict';
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'node_modules', '.cache-authlistener');
const STEP_MS = 3000;     // خطوةٌ لم تنتهِ في ثلاث ثوانٍ (والشبكةُ ١٥ م.ث) = متجمّدة

// ═══════════════════════════════════════════════════════════════════════════
//  الأب: يُترجم مرّةً ويُشغّل كلَّ حالةٍ في عمليّةٍ مستقلّة
// ═══════════════════════════════════════════════════════════════════════════
const SCENARIOS = [
    'relogin:phone:phone', 'relogin:phone:email', 'relogin:email:phone', 'relogin:email:email',
    'visibility', 'stale-hydration', 'signed-out-honored', 'revoke', 'revoke-expired', 'identity',
    'revoke-expired-hidden-version', 'impersonation-logout', 'drop-backup',
    'recover-bad-signature', 'recover-expired', 'recover-hanging-revoke', 'recover-already-revoked',
    'recover-concurrent', 'recover-not-jwt', 'recover-storage-locked', 'recover-storage-blocked',
    'recover-anon', 'recover-edge-function', 'recover-stale-bearer', 'recover-swapped-during-read',
    'recover-impersonation', 'recover-writeback-same', 'recover-writeback-other',
    'boot-orphan-backup', 'boot-backup-kept',
    // ⑬ (v17.28) — «إعادةُ تحميل» = عمليّةٌ جديدة (عالمُ JS جديد) ترث التخزينين وحالَ الخادم من سابقتها:
    //    `<اسم>#<مرحلة>` تُشغَّل بالترتيب، وكلُّ مرحلةٍ تقرأ ما كتبته التي قبلها (`--state`).
    'loop-tg#1', 'loop-tg#2', 'loop-tg#3', 'loop-writeback#1', 'loop-writeback#2',
    'loop-tg-stale-mark', 'recover-in-window', 'recover-in-window-other-login', 'recover-mark-unwritable',
    'boot-drop-same', 'boot-drop-old-mark', 'boot-keep-other',
];

function parent() {
    process.exitCode = 1;
    fs.rmSync(OUT, { recursive: true, force: true });
    execFileSync('npx', ['tsc', 'src/services/authService.ts', 'src/context/authListener.ts',
        'src/services/telegramMiniApp.ts',
        '--outDir', OUT, '--rootDir', 'src', '--module', 'commonjs', '--target', 'es2020',
        '--esModuleInterop', '--skipLibCheck'], { cwd: ROOT, stdio: 'pipe' });

    const ok = [], bad = [];
    const failedBase = new Set();          // مرحلةٌ سقطت ⇒ ما بعدها يُعلَن ساقطاً لا يُشغَّل على حالٍ ناقص
    for (const name of SCENARIOS) {
        const [base, phase] = name.split('#');
        if (phase && Number(phase) > 1 && failedBase.has(base)) {
            bad.push(`[${name}] لم تُشغَّل — سقطت مرحلةٌ قبلها فحالُها ليس ما تفترضه`);
            continue;
        }
        const args = [__filename, '--run', name];
        if (phase) args.push('--state', path.join(OUT, `state-${base}.json`));
        const r = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 25000 });
        const line = (r.stdout || '').split('\n').find((l) => l.startsWith('RESULT '));
        if (!line) {
            const why = r.error ? r.error.message : `خرجت بـ${r.status} بلا نتيجة`;
            bad.push(`[${name}] لم تكتمل — ${why}\n      ${(r.stderr || '').trim().split('\n').slice(-3).join('\n      ')}`);
            failedBase.add(base);
            continue;
        }
        for (const c of JSON.parse(line.slice(7))) {
            (c.pass ? ok : bad).push(c.pass ? `[${name}] ${c.label}` : `[${name}] ${c.label} — ${c.hint}`);
            if (!c.pass) failedBase.add(base);
        }
    }
    for (const l of ok) console.log('✓ ' + l);
    for (const l of bad) console.log('✗ ' + l);
    if (bad.length) {
        console.error(`\n✗ مستمعُ المصادقة: ${bad.length} إخفاقاً — البناء متوقّف.`);
        process.exit(1);
    }
    console.log(`\n✅ مستمعُ المصادقة: ${ok.length} فحصاً بالتنفيذ على supabase-js الحقيقيّة · صفرُ إخفاق`);
    process.exitCode = 0;
}

// ═══════════════════════════════════════════════════════════════════════════
//  الابن: بيئةُ متصفّحٍ وخادمٌ وهميّ، ثمّ حالةٌ واحدة
// ═══════════════════════════════════════════════════════════════════════════
class MemStorage {
    getItem(k) { return Object.prototype.hasOwnProperty.call(this, k) ? this[k] : null; }
    setItem(k, v) { this[k] = String(v); }
    removeItem(k) { delete this[k]; }
    clear() { for (const k of Object.keys(this)) delete this[k]; }
    key(i) { return Object.keys(this)[i] ?? null; }
    get length() { return Object.keys(this).length; }
}
for (const m of ['getItem', 'setItem', 'removeItem', 'clear', 'key']) {
    Object.defineProperty(MemStorage.prototype, m, { enumerable: false });
}

const SUPA = 'https://auth-sim.invalid';
const STORE_KEY = 'sb-taki-auth';
const IMP_KEY = 'TAKI_IMPERSONATION_SESSION';
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const decode = (jwt) => JSON.parse(Buffer.from(String(jwt).split('.')[1], 'base64url').toString());
const USERS = {
    'u-A': { id: 'u-A', email: 'a@test.invalid', phone: '0500000001', name: 'حساب أ', user_type: 'seller' },
    'u-B': { id: 'u-B', email: 'b@test.invalid', phone: '0500000002', name: 'حساب ب', user_type: 'admin' },
};
let sessionSeq = 0;
// `jwtTtlSec` ⇒ انتهاءُ الرمز كما يراه **الخادم**؛ و`ttlSec` ⇒ كما يحفظه الجهاز
// (`expires_at`). اختلافُهما = ساعةُ جهازٍ متأخّرة. و`sid` يُمرَّر عند التجديد:
// GoTrue يُبقي معرّفَ الجلسة نفسَه، وإبطالُها يُسقط كلَّ رموز تحديثها.
function makeTokens(u, ttlSec = 3600, sid = `sess-${++sessionSeq}`, jwtTtlSec = ttlSec) {
    const now = Math.floor(Date.now() / 1000);
    const payload = { sub: u.id, aud: 'authenticated', role: 'authenticated', exp: now + jwtTtlSec, iat: now,
        iss: `${SUPA}/auth/v1`, session_id: sid };
    return { access_token: `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u(payload)}.c2ln`,
        refresh_token: `rt-${u.id}-${sid}`, expires_in: ttlSec, expires_at: now + ttlSec, token_type: 'bearer' };
}
// ⑪ توقيعٌ لا يتحقّق عند الخادم (مفتاحٌ تبدّل · رمزٌ من خادمٍ آخر): الحمولةُ سليمة، والتوقيعُ «forged».
const FORGED_SIG = 'Zm9yZ2Vk';
const isForged = (jwt) => String(jwt).split('.')[2] === FORGED_SIG;
const gotrueUser = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, phone: u.phone,
    app_metadata: { provider: 'email' }, user_metadata: { name: u.name, user_type: u.user_type },
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', identities: [] });

function child(name) {
    process.exitCode = 1;
    const WATCHDOG = setTimeout(() => {
        console.error(`✗ [${name}] تجمّدت الحالة كلُّها — لم تكتمل خلال ٢٠ ثانية`);
        process.exit(1);
    }, 20000);

    // ── بيئةُ المتصفّح ─────────────────────────────────────────────────────
    const storage = new MemStorage();
    const winListeners = {};
    let reloads = 0;
    // ⑪ خطُّ زمنٍ لما يهمّ ترتيبُه (المسحُ · الإبطالُ على الخادم · إعادةُ التحميل)، و
    //    `pageGone`: إعادةُ التحميل تُجهض كلَّ طلبٍ لم يبلغ الخادمَ بعد — كما المتصفّح.
    //    فإبطالٌ لا يُنتظر قبلها **لا يقع**، لا «يقع متأخّراً» كما يوهم خادمٌ وهميٌّ رحيم.
    const timeline = [];
    const mark = (ev) => timeline.push({ ev, t: Date.now() });
    let pageGone = false;
    const mockOpts = { hideApiVersion: false, rest401: false, lockStorage: false, barrier: null,
        anon401: false, slowBodyMs: 0, rotated: false, tgAuth: false };
    // كلُّ مسحٍ لمفتاح الجلسة يُسجَّل؛ و`lockStorage` ⇒ المسحُ يرمي (تخزينٌ يرفض الكتابة).
    Object.defineProperty(storage, 'removeItem', { enumerable: false, configurable: true, writable: true,
        value(k) {
            if (k === STORE_KEY) {
                if (mockOpts.lockStorage) throw new Error('SecurityError: The operation is insecure.');
                mark('wipe');
            }
            if (k === IMP_KEY && this.getItem(k) !== null) mark('wipe-backup');
            MemStorage.prototype.removeItem.call(this, k);
        } });
    // ⑬ (v17.28) `sessionStorage` يعبر إعادةَ التحميل في التبويب نفسِه ويحمل وسمَ الاستعادة؛ و`recover-mark-unwritable`
    //    ⇒ الكتابةُ فيه ترمي (تخزينٌ ممتلئٌ أو محجوب) فلا وسمَ يعبر التحميل.
    const sessionStore = new MemStorage();
    if (name === 'recover-mark-unwritable') {
        Object.defineProperty(sessionStore, 'setItem', { enumerable: false, configurable: true, writable: true,
            value() { throw new Error('QuotaExceededError: The quota has been exceeded.'); } });
    }
    // ⑬ والمراحلُ (`<اسم>#<رقم>`): ما تركته المرحلةُ السابقة — التخزينان وحالُ الخادم — يُستعاد قبل أيّ شيء،
    //    كما تجده صفحةٌ أُعيد تحميلُها. (`revoked` يُستعاد بعد تعريفه أدناه.)
    const stateAt = process.argv.indexOf('--state');
    const stateFile = stateAt > 0 ? process.argv[stateAt + 1] : null;
    const prior = stateFile && fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : null;
    if (prior) {
        for (const [k, v] of Object.entries(prior.local)) MemStorage.prototype.setItem.call(storage, k, v);
        for (const [k, v] of Object.entries(prior.session)) MemStorage.prototype.setItem.call(sessionStore, k, v);
        sessionSeq = prior.sessionSeq;          // وإلّا وُلدت في المرحلة التالية جلسةٌ بمعرّفِ المرفوضة
    }
    const dispatched = [];                      // أحداثُ `window` المبثوثة (`taki:auth-recovery`)
    globalThis.window = {
        localStorage: storage,
        sessionStorage: sessionStore,
        location: Object.assign(new URL('https://www.takisa.net/register'),
            { reload: () => { reloads++; mark('reload'); pageGone = true; } }),
        history: { replaceState() {} },
        addEventListener(t, cb) { (winListeners[t] ||= []).push(cb); },
        removeEventListener(t, cb) { winListeners[t] = (winListeners[t] || []).filter((x) => x !== cb); },
        dispatchEvent(ev) { dispatched.push(ev.type); for (const cb of winListeners[ev.type] || []) cb(ev); return true; },
    };
    // ⑬ داخل تيليجرام: `initData` موقَّعةٌ حاضرة (الخادمُ الوهميُّ لا يتحقّق منها — `telegram-auth` يفعل).
    if (/^loop-tg/.test(name)) {
        globalThis.window.Telegram = { WebApp: { initData: 'user=%7B%22id%22%3A1%7D&hash=abc', ready() {}, expand() {} } };
    }
    globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
    globalThis.localStorage = storage;
    globalThis.sessionStorage = sessionStore;
    globalThis.BroadcastChannel = undefined;     // تبويبٌ واحد
    process.env.SUPABASE_URL = SUPA;
    process.env.SUPABASE_ANON_KEY = 'anon-key-test';

    // ── الخادمُ الوهميّ ────────────────────────────────────────────────────
    const lat = { default: 15 };                 // ساقُ الطلب: يبلغ الخادمَ متأخّراً (ثمّ يُعالَج)
    const latResp = {};                          // ساقُ الردّ: عُولج فوراً وتأخّر ردُّه
    // و`mockOpts` (أعلاه): `hideApiVersion` ترويسةُ الإصدار محجوبةٌ عن المتصفّح (CORS) ·
    // `rest401` بوّابةُ Kong ترفض الطلبَ نفسَه لا الرمز · `barrier` يحبس ردودَ ٤٠١ حتى
    // يكتمل عددُها فتصل معاً · `anon401` PostgREST يرفض مفتاحَ الزائر نفسَه (مفتاحٌ تبدّل) ·
    // `slowBodyMs` جسمُ ردِّ الرفض يصل بعد الترويسة بهذا القدر (يُقرأ في أثناء تبدّل الجلسة).
    // و(⑬) `rotated` لحظةُ تدوير المفتاح: GoTrue يوقّع بسرٍّ وPostgREST يتحقّق بآخر — فكلُّ رمز مستخدمٍ مرفوضٌ
    // عند PostgREST ولو صدر للتوّ، وGoTrue نفسُه يقبله · `tgAuth` دالّةُ `telegram-auth` تُصدر رمزَ دخول.
    const revoked = new Map(prior ? prior.revoked : []);   // session_id ⇒ scope (ويعبر المراحل: حالُ الخادم)
    const requests = [];
    let inflight = 0;
    const json = (status, body, extra = {}) => new Response(body === null ? null : JSON.stringify(body),
        { status, headers: { 'content-type': 'application/json', ...extra } });
    // كما GoTrue (قِيس على الإنتاج): طلبٌ يحمل `X-Supabase-Api-Version` ⇒ الشكلُ الجديد
    // `{code,message}` ومعه ترويسةُ الإصدار في الردّ؛ وبلاها ⇒ الشكلُ القديم. والمتصفّحُ لا
    // يُري الترويسةَ للمكتبة إلّا إن سمح بها CORS — وإخفاؤها (`hideApiVersion`) يُحاكي ذلك.
    const gotrueError = (rec, status, code, message) => {
        const body = rec.versioned ? { code, message } : { code: status, error_code: code, msg: message };
        rec.hiddenVersion = mockOpts.hideApiVersion;
        return json(status, body, mockOpts.hideApiVersion ? {} : { 'x-supabase-api-version': '2024-01-01' });
    };
    globalThis.fetch = async (input, init = {}) => {
        const url = new URL(typeof input === 'string' ? input : input.url);
        const method = (init.method || 'GET').toUpperCase();
        const h = new Headers(init.headers);
        const bearer = (h.get('authorization') || '').replace(/^Bearer\s+/i, '');
        const route = `${method} ${url.pathname}`;
        const rec = { route, search: url.search, bearer, versioned: (h.get('x-supabase-api-version') || '') >= '2024-01-01' };
        requests.push(rec);
        if (url.origin !== SUPA) throw new Error(`[mock] شبكةٌ حقيقيّةٌ مرفوضة: ${url.href}`);
        inflight++;
        try {
        const grant = url.searchParams.get('grant_type') || '';
        const key = `${route}${grant ? ':' + grant : ''}`;
        await new Promise((r) => setTimeout(r, lat[key] ?? lat[route] ?? lat.default));
        // الصفحةُ أُعيد تحميلُها والطلبُ لم يبلغ الخادمَ بعد ⇒ لا يبلغه أبداً (ولا ردّ).
        if (pageGone) { rec.result = 'lost-on-reload'; return new Promise(() => {}); }
        const res = (() => {
        // كما Kong (قِيس على الإنتاج: ٤٠١ «No API key found in request»): كلُّ مسارٍ هنا يحرسه `key-auth`.
        if (!h.get('apikey')) { rec.result = 'no_apikey'; return json(401, { message: 'No API key found in request' }); }
        const body = init.body ? JSON.parse(init.body) : null;
        // كما GoTrue (قِيس على الإنتاج، ١٨ ديسمبر: رمزٌ بتوقيعٍ مزوَّر إلى `/user` و`/logout`):
        // التوقيعُ يُفحص قبل أيّ شيء، فيُرفض بـ٤٠٣ `bad_jwt` — لا ٤٠١ (فلا يمرّ بمسار الاسترداد).
        const forgedReject = () => {
            rec.result = 'bad_jwt';
            return gotrueError(rec, 403, 'bad_jwt',
                'invalid JWT: unable to parse or verify signature, token signature is invalid: signature is invalid');
        };
        if (route === 'GET /auth/v1/user') {
            if (isForged(bearer)) return forgedReject();
            const p = decode(bearer);
            if (revoked.has(p.session_id)) return gotrueError(rec, 403, 'session_not_found', 'Session not found');
            return json(200, gotrueUser(USERS[p.sub]));
        }
        if (route === 'POST /auth/v1/token' && grant === 'password') {
            const u = Object.values(USERS).find((x) => x.email === body.email);
            if (!u) return gotrueError(rec, 400, 'invalid_credentials', 'Invalid login credentials');
            return json(200, { ...makeTokens(u), user: gotrueUser(u) });
        }
        if (route === 'POST /auth/v1/token' && grant === 'refresh_token') {
            const parts = String(body.refresh_token).split('-');          // rt-<u-X>-<sess-N>
            const u = USERS[parts.slice(1, 3).join('-')];
            const sid = parts.slice(3).join('-');
            if (revoked.has(sid)) {                                         // جلسةٌ أُبطلت لا تُجدَّد
                rec.result = 'refresh_token_not_found';
                return gotrueError(rec, 400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
            }
            rec.result = 'refreshed';
            return json(200, { ...makeTokens(u, 3600, sid), user: gotrueUser(u) });
        }
        if (route === 'POST /auth/v1/logout') {
            rec.storedAtArrival = storage.getItem(STORE_KEY) !== null;   // ⑪ هل مُسح الجهازُ قبل أن يبلغ الإبطالُ الخادم؟
            if (isForged(bearer)) return forgedReject();
            const p = decode(bearer);
            // كما GoTrue: رمزٌ منتهٍ يُرفض قبل أيّ شيء (`parseJWTClaims`) — والنصُّ والرمزُ
            // كما قِيسا على الإنتاج (`bad_jwt` · 403).
            if (p.exp <= Math.floor(Date.now() / 1000)) {
                rec.result = 'bad_jwt';
                return gotrueError(rec, 403, 'bad_jwt',
                    'invalid JWT: unable to parse or verify signature, token has invalid claims: token is expired');
            }
            if (revoked.has(p.session_id)) { rec.result = 'session_not_found'; return gotrueError(rec, 403, 'session_not_found', 'Session not found'); }
            rec.result = 'revoked';
            revoked.set(p.session_id, url.searchParams.get('scope') || 'global');
            mark(`revoked:${p.session_id}`);
            return new Response(null, { status: 204 });
        }
        // ⑪ دوالُّ الحافة تكتب أجسامَها بنفسها (خادمُ الدوال هنا `VERIFY_JWT=false`، مقيس —
        //    `geo-reverse`). و`telegram-auth` تردّ هذا حرفاً حين تقدُم بياناتُ تيليجرام.
        if (route === 'POST /functions/v1/telegram-auth') {
            // ⑬ `tgAuth` ⇒ يُصدر رمزَ دخولٍ لمرّةٍ واحدة (`hashed_token`) يُستبدل بجلسةٍ عند `/verify`؛
            //    والدخولُ الصريحُ بزرّه يرسل `allowCreate` — فيُعرف من أيّ الطريقين جاء.
            if (mockOpts.tgAuth) {
                rec.result = body && body.allowCreate ? 'tg_login_explicit' : 'tg_login_auto';
                return json(200, { hashed_token: `ht-${requests.length}` });
            }
            rec.result = 'fn_401_expired';
            return json(401, { error: 'expired — reopen the app' });
        }
        if (route === 'POST /auth/v1/verify') {      // ⑬ رمزُ الدخول ⇐ جلسةٌ جديدة (كما GoTrue: الجلسةُ في الجسم)
            if (!body || typeof body.token_hash !== 'string' || !body.token_hash) {
                rec.result = 'otp_bad';
                return gotrueError(rec, 403, 'otp_expired', 'Email link is invalid or has expired');
            }
            rec.result = 'verified';
            return json(200, { ...makeTokens(USERS['u-A']), user: gotrueUser(USERS['u-A']) });
        }
        if (route === 'POST /functions/v1/names-the-jwt') {      // دالّةٌ يُسمّي جسمُها الرمزَ (لا يُحكم بها)
            rec.result = 'fn_401_jwt';
            return json(401, { error: 'JWT required' });
        }
        if (route === 'POST /functions/v1/phone-login') {
            const u = Object.values(USERS).find((x) => x.phone === body.phone);
            if (!u) return json(400, { ok: false, error: 'invalid_credentials' });
            const t = makeTokens(u);
            return json(200, { ok: true, session: { access_token: t.access_token, refresh_token: t.refresh_token } });
        }
        if (url.pathname.startsWith('/rest/v1/')) {
            // ⑪ كما Kong بمفتاحٍ مرفوض (قِيس على الإنتاج): ٤٠١ لا تخصّ رمزَ المستخدم إطلاقاً.
            if (mockOpts.rest401) {
                rec.result = 'kong_401';
                return json(401, { message: 'Unauthorized', request_id: '4f9c2b7e1d0a8c6b5e3f2a1d0c9b8a7e' });
            }
            // ⑪ وكما PostgREST: يتحقّق من رمز المستخدم بنفسه (لا من الجلسة: رمزُ جلسةٍ أُبطلت
            //    يبقى مقبولاً حتى ينتهي). ومفتاحُ `anon` هنا نصٌّ لا رمز ⇒ يمرّ — إلّا مع `anon401`.
            const pgrst301 = () => {        // قِيس على الإنتاج حرفاً (رمزٌ بتوقيعٍ مزوَّر)
                const body = JSON.stringify({ code: 'PGRST301', details: 'None of the keys was able to decode the JWT',
                    hint: null, message: 'No suitable key or wrong key type' });
                const headers = { 'content-type': 'application/json',
                    'www-authenticate': 'Bearer error="invalid_token", error_description="No suitable key or wrong key type"' };
                if (!mockOpts.slowBodyMs) return new Response(body, { status: 401, headers });
                // الترويسةُ تصل فوراً والجسمُ بعدها — كما ردٌّ على شبكةٍ بطيئة.
                const ms = mockOpts.slowBodyMs;
                return new Response(new ReadableStream({ start(c) {
                    setTimeout(() => { mark('body-sent'); c.enqueue(new TextEncoder().encode(body)); c.close(); }, ms);
                } }), { status: 401, headers });
            };
            if (mockOpts.anon401 && bearer.split('.').length !== 3) { rec.result = 'pgrst301-anon'; return pgrst301(); }
            if (mockOpts.rotated && bearer.split('.').length === 3) { rec.result = 'pgrst301'; return pgrst301(); }
            if (bearer.split('.').length === 3) {
                if (isForged(bearer)) { rec.result = 'pgrst301'; return pgrst301(); }
                if (decode(bearer).exp <= Math.floor(Date.now() / 1000)) {
                    // 🪤 من وثيقة PostgREST لا من قياس (رمزٌ منتهٍ صحيحٌ يلزمه سرُّ الخادم).
                    rec.result = 'pgrst303';
                    return json(401, { code: 'PGRST303', details: null, hint: null, message: 'JWT expired' },
                        { 'www-authenticate': 'Bearer error="invalid_token", error_description="JWT expired"' });
                }
            }
            if (route === 'GET /rest/v1/users') {
                const u = USERS[(url.searchParams.get('id') || '').replace(/^eq\./, '')];
                return json(200, u ? [{ id: u.id, name: u.name, user_type: u.user_type }] : []);
            }
            return json(200, []);
        }
        throw new Error(`[mock] مسارٌ غيرُ معرَّف: ${route}`);
        })();
        if (res.status === 401 && url.pathname.startsWith('/rest/v1/')) {
            mark('rest401');
            // ⑪ ردّا ٤٠١ يصلان معاً (صفحةٌ تُطلق طلباتها دفعةً): كلاهما يجتاز الفحصَ الأوّل
            //    قبل أن يُقرأ جسمُ أيٍّ منهما — وهذا ما يجعل الفحصَ الثاني لازماً.
            const b = mockOpts.barrier;
            if (b) { b.arrived++; if (b.arrived >= b.n) b.open(); await b.gate; }
        }
        const back = latResp[key] ?? latResp[route] ?? 0;
        if (back) await new Promise((r) => setTimeout(r, back));
        return res;
        } finally { inflight--; }
    };

    const storeSession = (uid, ttlSec, jwtTtlSec = ttlSec) => {
        const t = makeTokens(USERS[uid], ttlSec, undefined, jwtTtlSec);
        storage.setItem(STORE_KEY, JSON.stringify({ ...t, user: gotrueUser(USERS[uid]) }));
        return decode(t.access_token).session_id;
    };
    // ⑪ جلسةٌ يرفض الخادمُ توقيعَ رمزها (والجهازُ يراه صالحاً ساعةً فلا يجدّده)، ورمزُ
    //    تحديثها حيٌّ في `auth.sessions` — حالُ جلسةٍ بعد تبديل مفتاح التوقيع.
    const storeForged = (uid) => {
        const t = makeTokens(USERS[uid], 3600);
        const parts = t.access_token.split('.');
        parts[2] = FORGED_SIG;
        storage.setItem(STORE_KEY, JSON.stringify({ ...t, access_token: parts.join('.'), user: gotrueUser(USERS[uid]) }));
        return decode(t.access_token).session_id;
    };
    const storedSid = () => { const raw = storage.getItem(STORE_KEY); return raw ? decode(JSON.parse(raw).access_token).session_id : null; };
    const storedUid = () => { const raw = storage.getItem(STORE_KEY); return raw ? JSON.parse(raw).user?.id : null; };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    // هدوءُ الشبكة: لا طلبَ طائرٌ طوالَ `quietMs` — بسقف. نومٌ ثابتٌ (كان ٧٠٠ م.ث) أقصرُ
    // من سلسلة «إبطالٍ ثمّ خروجٍ متأخّر» (٤٠٠ + ٤٠٠)، فمرّ بها كسرٌ يمحو الجلسةَ الأحدث.
    async function settle(quietMs = 150, capMs = 8000) {
        const t0 = Date.now();
        let quietSince = null;
        while (Date.now() - t0 < capMs) {
            await sleep(10);
            if (inflight > 0) quietSince = null;
            else if (quietSince === null) quietSince = Date.now();
            else if (Date.now() - quietSince >= quietMs) return true;
        }
        return false;
    }
    const backupAdmin = () => {                    // نسخةُ المدير كما يكتبها `startImpersonating`
        const t = makeTokens(USERS['u-B']);
        storage.setItem(IMP_KEY, JSON.stringify({ adminAccessToken: t.access_token, adminRefreshToken: t.refresh_token,
            adminId: 'u-B', adminName: 'حساب ب', targetId: 'u-A', startedAt: '2026-12-17T00:00:00Z' }));
        return decode(t.access_token).session_id;
    };
    async function within(p, ms) {
        let timer;
        const r = await Promise.race([
            Promise.resolve(p).then((v) => ({ done: true, v }), (e) => ({ done: true, err: e })),
            new Promise((res) => { timer = setTimeout(() => res({ done: false }), ms); }),
        ]);
        clearTimeout(timer);
        return r;
    }

    // الحالةُ التي تحتاج جلسةً مخزّنةً عند الإقلاع تضعها قبل تحميل العميل.
    if (/^relogin|^visibility/.test(name)) storeSession('u-A', 3600);
    if (name === 'signed-out-honored') storeSession('u-A', 60);           // ٦٠ ث ⇒ داخل هامش التجديد
    if (/^revoke-expired/.test(name)) storeSession('u-A', 3600, -60);    // الجهازُ: ساعةٌ باقية · الخادمُ: انتهى منذ دقيقة
    if (name === 'impersonation-logout' || name === 'drop-backup') storeSession('u-A', 3600);   // جلسةُ التنكّر: المديرُ ب «يتصفّح كـ» أ
    if (/^recover-(bad-signature|hanging-revoke|concurrent|storage-locked|storage-blocked)$/.test(name)) storeForged('u-A');
    if (/^recover-(expired|already-revoked)$/.test(name)) storeSession('u-A', 3600, -60);
    if (name === 'recover-not-jwt') storeSession('u-A', 3600);        // رمزٌ سليمٌ تماماً — والرفضُ من البوّابة
    if (/^recover-(stale-bearer|swapped-during-read|impersonation|writeback-same|writeback-other)$/.test(name)) storeForged('u-A');
    if (name === 'recover-edge-function') storeSession('u-A', 3600);
    // ⑫ جلسةٌ انتهت على الجهاز وأُبطلت على الخادم ⇒ المكتبةُ تمسحها عند الإقلاع قبل أن نشترك.
    let bootSid = null;
    if (name === 'boot-orphan-backup') { bootSid = storeSession('u-A', -60, -60); revoked.set(bootSid, 'global'); }
    if (name === 'boot-backup-kept') storeSession('u-A', 3600);
    const bootAdminSid = /^boot-(orphan-backup|backup-kept)$/.test(name) ? backupAdmin() : null;

    // ⑬ (v17.28) الوسمُ يُكتب بوحدته نفسِها (لا بمفتاحٍ منسوخ) — وهي بلا أثرٍ عند التحميل فتُحمَّل قبل العميل.
    const { readRecoveryMark, writeRecoveryMark, subscribeRecoveryNotice, AUTH_RECOVERY_WINDOW_MS, AUTH_RECOVERY_EVENT } =
        require(path.join(OUT, 'services/authRecoveryMark.js'));
    const OLD_MARK_AT = Date.now() - AUTH_RECOVERY_WINDOW_MS - 60000;       // وسمٌ خارج النافذة
    let seeded = null;                                                      // ما وضعته الحالةُ قبل الإقلاع
    if (/^(boot-drop-same|boot-drop-old-mark)$/.test(name)) {
        const s = storeSession('u-A', 3600);                                // لم تُبطَل بعد: إبطالُ الإقلاع يُرى أثرُه
        seeded = { sid: s, at: name === 'boot-drop-same' ? Date.now() - 5000 : OLD_MARK_AT };
        writeRecoveryMark({ at: seeded.at, sid: s, notice: true });
    }
    if (name === 'boot-keep-other') {
        seeded = { sid: storeSession('u-A', 3600), markSid: 'sess-other-999' };   // دخولٌ أحدثُ من الاستعادة
        writeRecoveryMark({ at: Date.now() - 5000, sid: seeded.markSid, notice: true });
    }
    if (name === 'loop-tg-stale-mark') writeRecoveryMark({ at: OLD_MARK_AT, sid: 'sess-old', notice: true });
    if (name === 'loop-writeback#1') storeSession('u-A', 3600);
    if (name === 'recover-in-window' || name === 'recover-in-window-other-login') {
        storeSession('u-A', 3600);
        seeded = { at: Date.now() - 5000 };                                 // استعادةٌ قبل لحظات، ورسالتُها عُرضت
        writeRecoveryMark({ at: seeded.at, sid: 'sess-earlier', notice: false });
    }
    if (name === 'recover-mark-unwritable') storeSession('u-A', 3600);

    const { authService, dropImpersonationBackup, dropOrphanImpersonationBackup } = require(path.join(OUT, 'services/authService.js'));
    const { supabase, storedTokens, REVOKE_WAIT_CAP_MS } = require(path.join(OUT, 'services/supabaseClient.js'));
    const { createAuthListener, optimisticProfileOf } = require(path.join(OUT, 'context/authListener.js'));
    const tg = require(path.join(OUT, 'services/telegramMiniApp.js'));
    // ما بعد تحميل الوحدات = ما رآه الإقلاع: هل أسقط شيئاً قبل أن تُقرأ الجلسة؟
    const bootTimeline = timeline.map((e) => e.ev);

    // ── نسخةُ `AppContext`: الحالةُ والمصبّ كما في التطبيق ─────────────────
    const app = { user: null, hydrated: { current: null }, identity: [], hydrations: [], events: [],
        signedOut: 0, snapshots: {}, errors: [], hydrateCalls: 0, bootNoSession: 0, impersonating: 'u-A' };
    const sink = {
        hydrated: app.hydrated,
        onIdentityChange: (uid) => app.identity.push(uid),
        onSignedOut: () => { app.user = null; authService.setUser(null); app.snapshots = {}; app.signedOut++; },
        onSessionUser: (u) => {
            const o = optimisticProfileOf(u);
            app.user = app.user && app.user.id === o.id ? app.user : { ...o, optimistic: true };
            authService.setUser(o);
        },
        // مثلُ `hydrate` في `AppContext`: صفُّ الحساب (REST ⇐ `getSession` ⇐ القفل)
        // ثمّ نداءُ حالةِ الحساب ثمّ القوائمُ في الخلفية — وكلُّ كتابةٍ تسأل `isCurrent`.
        hydrate: async (u, isCurrent) => {
            app.hydrateCalls++;
            const { data: row } = await supabase.from('users').select('*').eq('id', u.id).maybeSingle();
            if (!isCurrent()) return;
            if (row) app.user = { id: row.id, name: row.name, userType: row.user_type, canonical: true };
            await supabase.rpc('get_my_account_status');
            if (!isCurrent()) return;
            app.hydrations.push(u.id);
            supabase.from('bookings').select('*').then(() => { if (isCurrent()) app.snapshots['bk_' + u.id] = true; });
        },
        // مثلُ `AppContext` (v17.26): إقلاعٌ بلا جلسة ⇒ تُسقط نسخةُ المدير اليتيمة ويُطوى الشريط.
        onNoSessionAtBoot: () => { app.bootNoSession++; if (dropOrphanImpersonationBackup()) app.impersonating = null; },
        onError: (e) => app.errors.push(String(e && e.message || e)),
    };
    // كما في التطبيق: يُسجَّل بعد أوّل رسمٍ (`useEffect` + استيرادٌ ديناميكيّ).
    const register = () => {
        supabase.auth.onAuthStateChange((event, session) => { app.events.push(`${event}:${session?.user?.id || '-'}`); });
        supabase.auth.onAuthStateChange(createAuthListener(sink));
    };
    const lockFree = () => supabase.auth.lockAcquired === false && supabase.auth.pendingInLock.length === 0;
    const lockState = () => `lockAcquired=${supabase.auth.lockAcquired} · pendingInLock=${supabase.auth.pendingInLock.length}`;
    const logoutLikeApp = () => { app.user = null; authService.logout().catch(() => {}); };   // `AppContext.logout`: لا يُنتظر
    const login = (mode, uid) => authService.signInWithPassword(mode === 'phone' ? USERS[uid].phone : USERS[uid].email, 'pw', mode);
    const dataFetch = () => supabase.rpc('browse_bookings', { p_scope: 'buyer' });     // ما تفعله صفحةُ الحجوزات

    const checks = [];
    const check = (label, pass, hint) => checks.push({ label, pass: !!pass, hint: pass ? '' : hint });
    // ⑬ ما تجده المرحلةُ التالية (صفحةٌ أُعيد تحميلُها): التخزينان وحالُ الخادم وعدّادُ الجلسات.
    const saveState = () => {
        if (!stateFile) return;
        fs.writeFileSync(stateFile, JSON.stringify({ local: { ...storage }, session: { ...sessionStore },
            revoked: [...revoked], sessionSeq }));
    };
    const finish = () => {
        saveState();
        console.log('RESULT ' + JSON.stringify(checks));
        clearTimeout(WATCHDOG);
        process.exitCode = 0;
        setTimeout(() => process.exit(0), 10);
    };

    // ⑬ (v17.28) ما يفعله `AuthRecoveryNotice` عند أوّل رسم: يُوصل الرسالةَ بنافذة التطبيق — هنا بعدّاد.
    const notices = [];
    const coldStart = async () => {
        const s0 = await within(supabase.auth.getSession(), STEP_MS);        // `initData` يحمّل الحسابَ بنفسه
        app.hydrated.current = s0.v?.data?.session?.user?.id || null;
        if (app.hydrated.current) app.user = { id: app.hydrated.current, canonical: true };
        await sleep(30); register(); subscribeRecoveryNotice(() => notices.push(Date.now())); await sleep(30);
        return s0.done;
    };

    // ═══ ⑬ (v17.28) كاسرُ الحلقة عبر إعادة التحميل ═══════════════════════════════════════════════════
    // كلُّها في لحظةِ تدويرِ المفتاح (`rotated`): GoTrue يُصدر ويقبل، وPostgREST يرفض كلَّ رمز مستخدم.
    async function loopScenario() {
        const idx = (ev) => timeline.findIndex((e) => e.ev === ev);
        const before = (a, b) => idx(a) >= 0 && idx(b) >= 0 && idx(a) < idx(b);   // بالترتيب لا بالمللي ثانية
        const order = () => timeline.map((e) => e.ev).join(' → ') || '(فارغ)';
        const outs = () => requests.filter((q) => q.route === 'POST /auth/v1/logout');
        const tgCalls = () => requests.filter((q) => q.route === 'POST /functions/v1/telegram-auth').map((q) => q.result);
        const verifies = () => requests.filter((q) => q.route === 'POST /auth/v1/verify').length;
        const restResults = () => requests.filter((q) => q.route.includes(' /rest/v1/')).map((q) => q.result || '200');
        const got401 = (r) => r.done && r.v && r.v.status === 401;
        const recEvents = () => dispatched.filter((t) => t === AUTH_RECOVERY_EVENT).length;
        const signedOuts = () => app.events.filter((e) => e === 'SIGNED_OUT:-').length;
        const markStr = () => JSON.stringify(readRecoveryMark());
        const why = () => `الترتيب: ${order()} · مُبطَلة: ${JSON.stringify([...revoked])} · تحميل ${reloads} · رسائل ${notices.length}`
            + ` · أحداث ${recEvents()} · خروج ${signedOuts()} · الوسم ${markStr()} · التخزين ${storedSid() || 'فارغ'}`;
        // خرج في الصفحة نفسِها: أُبطلت جلستُه وبلّغت المكتبةُ (`SIGNED_OUT`) والتخزينُ فارغ — بلا إعادة تحميل.
        const signedOutInPlace = (sid) => reloads === 0 && revoked.get(sid) === 'local'
            && storage.getItem(STORE_KEY) === null && app.user === null && signedOuts() >= 1;
        mockOpts.rotated = true;
        if (/^loop-tg/.test(name)) mockOpts.tgAuth = true;
        const phase = Number(name.split('#')[1] || 0);
        if (phase > 1) {
            check('حالُ المرحلة السابقة استُعيد (وإلّا فالمرحلةُ لا تختبر ما تدّعيه)', prior !== null && readRecoveryMark() !== null,
                `الحال: ${prior ? 'موجود' : 'غائب'} · الوسم ${markStr()}`);
        }

        if (name === 'loop-tg#1') {
            // تيليجرام: الدخولُ التلقائيّ عند الإقلاع ⇒ رمزٌ يرفضه PostgREST ⇒ الاستعادةُ الأولى كما كانت.
            check('الحالةُ تبدأ نظيفة: لا جلسةَ ولا وسم', prior === null && storage.getItem(STORE_KEY) === null
                && readRecoveryMark() === null, why());
            const auto = await within(tg.initTelegramMiniApp(), STEP_MS);
            const sid1 = storedSid();
            check('الدخولُ التلقائيّ جرى: `telegram-auth` ثمّ `/verify` ثمّ جلسة',
                auto.done && auto.v === true && tgCalls().join(',') === 'tg_login_auto' && verifies() === 1 && sid1 !== null,
                `النتيجة: ${auto.done ? auto.v : 'لم تعد'} · الدالّة: ${tgCalls().join(',') || '(لا نداء)'} · التحقّق ${verifies()}`);
            await coldStart();
            const r = await within(dataFetch(), 6000);
            const quiet = await settle();
            check('الحالةُ تختبر ما تدّعيه: PostgREST رفض رمزاً أصدره GoTrue للتوّ (تدويرُ المفتاح)',
                got401(r) && restResults()[0] === 'pgrst301', `ردودُ REST: ${restResults().join(' · ')}`);
            check('والشبكةُ هدأت قبل الفحص', quiet, `طلباتٌ طائرة: ${inflight}`);
            check('الاستعادةُ الأولى كما كانت: إبطالٌ يبلغ الخادمَ ثمّ إعادةُ تحميلٍ واحدة',
                revoked.get(sid1) === 'local' && reloads === 1 && before(`revoked:${sid1}`, 'reload'), why());
            const m = readRecoveryMark();
            check('والوسمُ يعبر التحميل: معرّفُ الجلسة المرفوضة ورسالةٌ معلّقة',
                m !== null && m.sid === sid1 && m.notice === true, why());
            check('ولا رسالةَ في هذه الصفحة (تُقال في التالية) · والجهازُ بلا جلسة',
                notices.length === 0 && recEvents() === 0 && storage.getItem(STORE_KEY) === null, why());
        } else if (name === 'loop-tg#2') {
            const markSid = readRecoveryMark()?.sid;
            const auto = await within(tg.initTelegramMiniApp(), STEP_MS);
            check('🔴 الإقلاعُ التالي لا يُدخل تلقائياً: لا `telegram-auth` ولا `/verify` — وإلّا فالحلقة',
                auto.done && auto.v === false && tgCalls().length === 0 && verifies() === 0,
                `النتيجة: ${auto.done ? auto.v : 'لم تعد'} · الدالّة: ${tgCalls().join(',') || '(لا نداء)'} · التحقّق ${verifies()}`);
            await coldStart();
            await settle();
            check('والإقلاعُ يقول السببَ مرّةً، خارجاً بلا إعادة تحميل',
                notices.length === 1 && reloads === 0 && storage.getItem(STORE_KEY) === null && app.user === null, why());
            // المستخدمُ يضغط «متابعة عبر تيليجرام» بنفسه — الزرُّ الصريحُ يبقى متاحاً.
            const e1 = await within(tg.loginViaTelegram(), STEP_MS);
            const sid2 = storedSid();
            check('والدخولُ الصريحُ بزرّه يبقى متاحاً', e1.done && e1.v === true
                && tgCalls().join(',') === 'tg_login_explicit' && sid2 !== null && sid2 !== markSid,
                `النتيجة: ${e1.done ? e1.v : 'لم تعد'} · الدالّة: ${tgCalls().join(',')} · الجلسة ${sid2}`);
            const r = await within(dataFetch(), 6000);
            const quiet = await settle();
            check('والشبكةُ هدأت قبل الفحص', quiet, `طلباتٌ طائرة: ${inflight}`);
            check('🔴 ورفضٌ ثانٍ داخل النافذة لا يُعيد التحميل: يُبطل ويخرج في الصفحة نفسِها ويقول السبب',
                got401(r) && signedOutInPlace(sid2) && signedOuts() === 1 && notices.length === 2 && recEvents() === 1, why());
            const e2 = await within(tg.loginViaTelegram(), STEP_MS);
            const sid3 = storedSid();
            const r2 = await within(dataFetch(), 6000);
            await settle();
            check('ومحاولةٌ ثالثةٌ تُعالَج كذلك — لا ٤٠١ صامتة ولا تحميل',
                e2.done && e2.v === true && sid3 !== null && sid3 !== sid2 && got401(r2) && signedOutInPlace(sid3)
                    && signedOuts() === 2 && notices.length === 3 && recEvents() === 2, why());
            const m = readRecoveryMark();
            check('والوسمُ يحمل آخرَ جلسةٍ مرفوضة، ورسالتُه طُويت مع حدثها', m !== null && m.sid === sid3 && m.notice === false, why());
        } else if (name === 'loop-tg#3') {
            const auto = await within(tg.initTelegramMiniApp(), STEP_MS);
            await coldStart();
            await settle();
            check('إعادةُ تحميلٍ يدويّةٌ داخل النافذة: ما زال لا دخولَ تلقائيّ', auto.done && auto.v === false
                && tgCalls().length === 0 && verifies() === 0, why());
            check('ولا تُكرَّر الرسالة (قيلت مع استعادتها) · ولا تحميلَ ولا جلسة',
                notices.length === 0 && reloads === 0 && storage.getItem(STORE_KEY) === null, why());
        } else if (name === 'loop-tg-stale-mark') {
            check('الحالةُ تختبر ما تدّعيه: وسمٌ قديمٌ خارج النافذة برسالةٍ معلّقة',
                readRecoveryMark()?.at === OLD_MARK_AT && readRecoveryMark()?.notice === true, markStr());
            const auto = await within(tg.initTelegramMiniApp(), STEP_MS);
            const sid1 = storedSid();
            check('وسمٌ قديمٌ لا يمنع الدخولَ التلقائيّ', auto.done && auto.v === true
                && tgCalls().join(',') === 'tg_login_auto' && sid1 !== null, why());
            await coldStart();
            check('ولا يقول رسالتَه (قديمة)', notices.length === 0, why());
            const r = await within(dataFetch(), 6000);
            await settle();
            check('والرفضُ بعده استعادةٌ أولى: إبطالٌ ثمّ إعادةُ تحميلٍ واحدة',
                got401(r) && revoked.get(sid1) === 'local' && reloads === 1 && before(`revoked:${sid1}`, 'reload'), why());
            const m = readRecoveryMark();
            check('والوسمُ يتجدّد بالجلسة الجديدة', m !== null && m.sid === sid1 && m.notice === true
                && Date.now() - m.at < AUTH_RECOVERY_WINDOW_MS, why());
        } else if (name === 'loop-writeback#1') {
            await coldStart();
            const sid1 = storedSid();
            const r = await within(dataFetch(), 6000);
            // بعد طلب التحميل — أي بعد آخر فحصٍ هناك — يصل تجديدٌ كان طائراً في تبويبٍ آخر: الجلسةُ نفسُها برموزٍ جديدة.
            const t0 = Date.now();
            while (idx('reload') < 0 && Date.now() - t0 < 6000) await sleep(5);
            const t = makeTokens(USERS['u-A'], 3600, sid1);
            storage.setItem(STORE_KEY, JSON.stringify({ ...t, user: gotrueUser(USERS['u-A']) }));
            mark('writeback');
            await settle();
            check('الحالةُ تختبر ما تدّعيه: الجلسةُ عادت إلى التخزين **بعد** طلب التحميل (ما لا يراه فحصُ المسار)',
                got401(r) && before('reload', 'writeback') && storedSid() === sid1, why());
            check('والمرحلةُ الأولى أبطلت ثمّ أعادت التحميلَ مرّةً، والوسمُ يحمل المعرّف',
                revoked.get(sid1) === 'local' && reloads === 1 && readRecoveryMark()?.sid === sid1
                    && readRecoveryMark()?.notice === true, why());
        } else if (name === 'loop-writeback#2') {
            const markSid = readRecoveryMark()?.sid;
            const back = prior && prior.local[STORE_KEY] ? decode(JSON.parse(prior.local[STORE_KEY]).access_token).session_id : null;
            check('الحالةُ تختبر ما تدّعيه: الصفحةُ تُقلع والجلسةُ المُبطَلةُ في التخزين بمعرّف الوسم',
                back !== null && back === markSid && revoked.has(markSid), `العائدة ${back} · الوسم ${markStr()}`);
            check('🔴 تُسقَط عند تحميل الوحدة — قبل أن تراها المكتبة',
                bootTimeline[0] === 'wipe' && storage.getItem(STORE_KEY) === null,
                `ما جرى عند الإقلاع: ${bootTimeline.join(' → ') || '(لا شيء)'}`);
            await coldStart();
            const quiet = await settle();
            check('والشبكةُ هدأت قبل الفحص', quiet, `طلباتٌ طائرة: ${inflight}`);
            check('فالمكتبةُ تُقلع بلا جلسة — لا دخولَ بجلسةٍ أُبطلت ولا تجديدَ لها',
                app.events[0] === 'INITIAL_SESSION:-' && !app.events.some((e) => /^(SIGNED_IN|TOKEN_REFRESHED)/.test(e))
                    && !requests.some((q) => q.route === 'POST /auth/v1/token'), `الأحداث: ${app.events.join(' → ')}`);
            check('وتُبطَل ثانيةً (الإبطالُ الأوّلُ قد يقطعه سقفُه) — فيردّ الخادمُ أنها مُبطَلةٌ أصلاً',
                outs().length === 1 && outs()[0].result === 'session_not_found',
                `الإبطال: ${outs().map((q) => q.result).join(' → ') || '(لا طلب)'}`);
            check('ويُقال السببُ مرّةً، بلا إعادة تحميل', notices.length === 1 && reloads === 0 && app.user === null, why());
        } else if (name === 'boot-drop-same' || name === 'boot-drop-old-mark') {
            const old = name === 'boot-drop-old-mark';
            check(`الحالةُ تختبر ما تدّعيه: جلسةٌ بمعرّف الوسم في التخزين${old ? ' والوسمُ خارج النافذة' : ''}`,
                seeded !== null && readRecoveryMark()?.sid === seeded.sid && !revoked.has(seeded.sid)
                    && (Date.now() - seeded.at > AUTH_RECOVERY_WINDOW_MS) === old, markStr());
            check(`تُسقَط عند الإقلاع قبل أن تراها المكتبة${old ? ' — مهما قدُم الوسم: المُبطَلةُ مُبطَلةٌ أبداً' : ''}`,
                bootTimeline[0] === 'wipe' && storage.getItem(STORE_KEY) === null,
                `عند الإقلاع: ${bootTimeline.join(' → ') || '(لا شيء)'}`);
            await coldStart();
            const quiet = await settle();
            check('والشبكةُ هدأت قبل الفحص', quiet, `طلباتٌ طائرة: ${inflight}`);
            check('وتُبطَل على الخادم (local) — ما يُمسح يُبطَل', revoked.get(seeded.sid) === 'local' && outs().length === 1, why());
            check('والمكتبةُ تُقلع بلا جلسة', app.events[0] === 'INITIAL_SESSION:-', `الأحداث: ${app.events.join(' → ')}`);
            check(old ? 'ولا تُقال رسالةُ وسمٍ قديم' : 'ويُقال السببُ مرّةً', notices.length === (old ? 0 : 1) && reloads === 0, why());
        } else if (name === 'boot-keep-other') {
            check('الحالةُ تختبر ما تدّعيه: الوسمُ لجلسةٍ والتخزينُ يحمل أخرى (دخولٌ أحدث)',
                seeded !== null && seeded.sid !== seeded.markSid && readRecoveryMark()?.sid === seeded.markSid, markStr());
            await coldStart();
            await settle();
            check('جلسةٌ بمعرّفٍ آخر لا تُمسّ ولا تُبطَل', !bootTimeline.includes('wipe') && storedSid() === seeded.sid
                && app.events[0] === 'INITIAL_SESSION:u-A' && outs().length === 0 && revoked.size === 0, why());
            check('ولا يُقال لصاحبها «أخرجناك» — وتُطوى الرسالةُ من الوسم',
                notices.length === 0 && readRecoveryMark()?.notice === false, why());
        } else if (name === 'recover-in-window') {
            check('الحالةُ تختبر ما تدّعيه: استعادةٌ قبل لحظاتٍ في هذا التبويب، ورسالتُها عُرضت',
                readRecoveryMark()?.at === seeded.at && readRecoveryMark()?.notice === false, markStr());
            await coldStart();
            const sid1 = storedSid();
            const b = { n: 2, arrived: 0 };
            b.gate = new Promise((res) => { b.open = res; });
            mockOpts.barrier = b;
            const [r1, r2] = await Promise.all([within(dataFetch(), 6000), within(dataFetch(), 6000)]);
            mockOpts.barrier = null;
            const quiet = await settle();
            check('الحالةُ تختبر ما تدّعيه: ردّا ٤٠١ وصلا معاً', b.arrived === 2 && got401(r1) && got401(r2),
                `وصل ${b.arrived} · ردودُ REST: ${restResults().join(' · ')}`);
            check('والشبكةُ هدأت قبل الفحص', quiet, `طلباتٌ طائرة: ${inflight}`);
            check('🔴 رفضٌ داخل النافذة لا يُعيد التحميل: معالجةٌ واحدة — إبطالٌ وخروجٌ في الصفحة ورسالةٌ واحدة',
                signedOutInPlace(sid1) && signedOuts() === 1 && notices.length === 1 && recEvents() === 1 && outs().length === 1, why());
            const m = readRecoveryMark();
            check('والوسمُ يتجدّد (النافذةُ تنزلق مع الحلقة) ويحمل الجلسةَ المرفوضة',
                m !== null && m.sid === sid1 && m.at > seeded.at, why());
            const lg = await within(login('email', 'u-A'), STEP_MS);
            const sid2 = storedSid();
            const r3 = await within(dataFetch(), 6000);
            await settle();
            check('ودخولٌ جديدٌ يُرفض بعدها يُعالَج كذلك — لا ٤٠١ صامتةً وشاشةً «داخلة» بلا جلسة',
                lg.done && sid2 !== null && sid2 !== sid1 && got401(r3) && signedOutInPlace(sid2)
                    && signedOuts() === 2 && notices.length === 2 && recEvents() === 2, why());
        } else if (name === 'recover-in-window-other-login') {
            // تجديدُ هذا التبويب يُمسك القفل، وفي أثنائه يُرفض الرمز؛ ولحظةَ يحفظ التجديدُ يدخل المستخدمُ في تبويبٍ آخر
            // (جلسةٌ بمعرّفٍ آخر) — فتجدها الاستعادةُ في التخزين بعد القفل.
            await coldStart();
            const sid1 = storedSid();
            let otherSid = null;
            supabase.auth.onAuthStateChange((event) => {
                if (event === 'TOKEN_REFRESHED' && otherSid === null) {
                    const t = makeTokens(USERS['u-A'], 3600);
                    storage.setItem(STORE_KEY, JSON.stringify({ ...t, user: gotrueUser(USERS['u-A']) }));
                    otherSid = decode(t.access_token).session_id;
                    mark('other-login');
                }
            });
            latResp['POST /auth/v1/token:refresh_token'] = 300;
            // 🪤 الطلبُ يخرج برمز الجلسة المرفوضة **قبل** أن يأخذ التجديدُ القفل، ويعود رفضُه وهو ممسوك — وإلّا قرأ
            //    الطلبُ رمزَ التبويب الآخر فرُفض هو (أوّلُ تشغيلٍ لهذه الحالة: «other-login → rest401»، فلم تختبر شيئاً).
            lat['POST /rest/v1/rpc/browse_bookings'] = 100;
            const p = within(dataFetch(), 6000);
            const t0 = Date.now();
            while (!requests.some((q) => q.route === 'POST /rest/v1/rpc/browse_bookings') && Date.now() - t0 < 2000) await sleep(1);
            const sentWith = requests.find((q) => q.route === 'POST /rest/v1/rpc/browse_bookings')?.bearer;
            const refreshing = within(supabase.auth.refreshSession(), 6000);
            const [r] = await Promise.all([p, refreshing]);
            const quiet = await settle();
            check('الحالةُ تختبر ما تدّعيه: رُفض رمزُ الجلسة نفسِها والقفلُ ممسوكٌ بتجديد، ودخولُ التبويب الآخر بعد المسح',
                got401(r) && otherSid !== null && sentWith && decode(sentWith).session_id === sid1
                    && before('rest401', 'other-login') && before('wipe', 'other-login') && restResults()[0] === 'pgrst301', why());
            check('والشبكةُ هدأت قبل الفحص', quiet, `طلباتٌ طائرة: ${inflight}`);
            check('🔴 دخولُ التبويب الآخر لا يُبطَل ولا يُمسح — السؤالُ بعد القفل لا لحظةَ المسح',
                storedSid() === otherSid && !revoked.has(otherSid) && reloads === 0, why());
            check('والمرفوضةُ وحدها تُبطَل، ولا يُقال «أخرجناك» لمن هو داخل — وتُطوى من الوسم',
                revoked.get(sid1) === 'local' && notices.length === 0 && recEvents() === 0 && readRecoveryMark()?.notice === false, why());
        } else if (name === 'recover-mark-unwritable') {
            const probe = writeRecoveryMark({ at: Date.now(), sid: 'probe', notice: false });
            check('الحالةُ تختبر ما تدّعيه: الوسمُ لا يُكتب (تخزينٌ ممتلئ)', probe === false && readRecoveryMark() === null, markStr());
            await coldStart();
            const sid1 = storedSid();
            const r = await within(dataFetch(), 6000);
            const quiet = await settle();
            check('والشبكةُ هدأت قبل الفحص', quiet, `طلباتٌ طائرة: ${inflight}`);
            check('🔴 بلا وسمٍ يعبر التحميل لا تحميل — الصفحةُ التالية لا تعرف أنها وُلدت من استعادة فتعود الحلقة',
                got401(r) && signedOutInPlace(sid1) && signedOuts() === 1, why());
            check('ويُقال السببُ ولو لم يُكتب الوسم', notices.length === 1 && recEvents() === 1, why());
        } else {
            check('حالةٌ معروفة', false, `لا حالةَ بهذا الاسم: ${name}`);
        }
    }

    (async () => {
        try {
            if (/^(loop-|boot-drop-|boot-keep-other$|recover-in-window|recover-mark-unwritable$)/.test(name)) {
                await loopScenario();
            } else if (name.startsWith('relogin:')) {
                const [, modeA, modeB] = name.split(':');
                const steps = [];
                const step = async (label, p) => { const r = await within(p, STEP_MS); steps.push({ label, done: r.done, lock: lockState() }); return r; };
                check('إقلاعٌ باردٌ بجلسةٍ مخزّنة', await coldStart(), 'الإقلاعُ نفسُه تجمّد');
                await step('جلبُ بياناتٍ بعد الإقلاع', dataFetch());
                logoutLikeApp(); await sleep(300);
                await step(`دخولُ الحساب ب (${modeB})`, login(modeB, 'u-B'));
                await sleep(200);   // المستخدمُ ينظر إلى لوحته قبل أن يخرج
                await step('جلبُ بياناتٍ للحساب ب', dataFetch());
                logoutLikeApp(); await sleep(300);
                await step(`دخولُ الحساب أ ثانيةً (${modeA})`, login(modeA, 'u-A'));
                await sleep(200);
                await step('جلبُ بياناتٍ للحساب أ', dataFetch());
                for (const s of steps) check(`${s.label} ينتهي`, s.done, `تجمّد ${STEP_MS} م.ث — ${s.lock}`);
                check('والقفلُ حرٌّ في الختام', lockFree(), `القفلُ ما زال محجوزاً — ${lockState()}`);
                check('والحسابُ أ محمَّلٌ من صفّه الحقيقيّ (لا الهويّة المتفائلة)',
                    app.user && app.user.id === 'u-A' && app.user.canonical && app.user.userType === 'seller',
                    `الشاشةُ: ${JSON.stringify(app.user)} — تاجرٌ يظهر بشريط مشترٍ`);
                check('وكلٌّ من الحسابين حُمِّل مرّةً عند دخوله',
                    app.hydrations.join(',') === 'u-B,u-A', `التحميلات: ${app.hydrations.join(',') || '(لا شيء)'}`);
                check('والتخزينُ يحمل جلسةَ الحساب أ', storedUid() === 'u-A', `التخزين: ${storedUid()}`);
                check('وبلا خطأٍ في المستمع', app.errors.length === 0, app.errors.join(' | '));
            } else if (name === 'visibility') {
                // `initData` لم يُنهِ تحميلَه (شبكةٌ متقطّعة) ⇒ المعرّفُ غيرُ محجوز
                await coldStart();
                app.hydrated.current = null;
                for (const cb of winListeners.visibilitychange || []) cb();   // العودةُ من الخلفية
                await sleep(100);
                const r = await within(dataFetch(), STEP_MS);
                await sleep(200);
                check('العودةُ من الخلفية تبثّ SIGNED_IN تحت القفل', app.events.filter((e) => e === 'SIGNED_IN:u-A').length >= 1,
                    `الأحداث: ${app.events.join(' → ')} — الحالةُ لا تختبر ما تدّعيه`);
                check('وجلبُ البيانات بعدها ينتهي', r.done, `تجمّد — ${lockState()}`);
                check('والتحميلُ وقع (خارج القفل)', app.hydrations.includes('u-A'), `التحميلات: ${app.hydrations.join(',') || '(لا شيء)'}`);
                check('والقفلُ حرّ', lockFree(), lockState());
            } else if (name === 'stale-hydration') {
                await coldStart();                                   // زائرٌ بلا جلسة
                lat['GET /rest/v1/users'] = 600;                     // صفُّ الحساب بطيء
                const r = await within(login('email', 'u-A'), STEP_MS);
                await sleep(100);                                    // التحميلُ المؤجَّل بدأ وينتظر الصفّ
                const startedBeforeLogout = app.hydrateCalls;
                logoutLikeApp();
                await sleep(1200);                                   // يصل الصفُّ المتأخّر بعد الخروج
                check('الدخولُ ينتهي', r.done, 'تجمّد');
                check('والتحميلُ بدأ قبل الخروج (وإلّا فالحالةُ لا تختبر شيئاً)', startedBeforeLogout === 1,
                    `نداءاتُ التحميل قبل الخروج: ${startedBeforeLogout}`);
                check('وصفٌّ متأخّرٌ لا يُرجع الحسابَ إلى شاشةٍ خرج منها', app.user === null,
                    `الشاشةُ بعد الخروج: ${JSON.stringify(app.user)}`);
                check('ولا تُكتب قوائمُه بعد الخروج', Object.keys(app.snapshots).length === 0,
                    `كُتب: ${Object.keys(app.snapshots).join(',')}`);
            } else if (name === 'signed-out-honored') {
                // جلسةٌ داخل هامش التجديد ⇒ تجديدٌ طائرٌ على شبكةٍ بطيئة، ثمّ نقرُ «خروج»
                // 🪤 والبطءُ في ساقِ **الردّ**: الخادمُ جدّد قبل أن يبلغه الإبطال. فلو تأخّر
                //    الطلبُ نفسُه لأبطل الخروجُ الجلسةَ أوّلاً فرُفض التجديد — كما يفعل GoTrue
                //    حقّاً، وكما صار الخادمُ الوهميُّ يفعل — فلا يقع `TOKEN_REFRESHED` أصلاً.
                latResp['POST /auth/v1/token:refresh_token'] = 400;
                await coldStart();
                const refreshing = supabase.auth.refreshSession();
                await sleep(50);
                logoutLikeApp();
                await within(refreshing, STEP_MS);
                await sleep(800);
                const stored = storage.getItem(STORE_KEY);
                check('الحالةُ تختبر ما تدّعيه: SIGNED_OUT وصل بعد التجديد',
                    app.events.indexOf('SIGNED_OUT:-') > app.events.indexOf('TOKEN_REFRESHED:u-A') && app.events.includes('TOKEN_REFRESHED:u-A'),
                    `الأحداث: ${app.events.join(' → ')}`);
                check('لا «دخولَ شبح»: الشاشةُ تطابق التخزين',
                    (app.user === null) === (stored === null),
                    `الشاشة: ${JSON.stringify(app.user)} · التخزين: ${stored ? 'فيه جلسة' : 'بلا جلسة'}`);
                check('والنتيجةُ خروجٌ فعليّ', app.user === null && stored === null, `الشاشة: ${JSON.stringify(app.user)}`);
            } else if (name === 'revoke') {
                await coldStart();
                await within(login('email', 'u-A'), STEP_MS);
                const sidA = storedSid();
                lat['POST /auth/v1/logout'] = 400;                   // الإبطالُ بطيء — والخروجُ لا ينتظره
                const t0 = Date.now();
                logoutLikeApp();
                const r = await within(login('email', 'u-B'), STEP_MS);   // دخولٌ سريعٌ بعده
                const tLogin = Date.now() - t0;
                const sidB = storedSid();
                const quiet = await settle();
                check('والشبكةُ هدأت قبل الفحص (وإلّا فالفحصُ مبكّر)', quiet, `طلباتٌ طائرة: ${inflight}`);
                check('الخروجُ يُبطل جلسةَ هذا الجهاز على الخادم', revoked.has(sidA),
                    `جلساتٌ مُبطَلة: ${[...revoked.keys()].join(',') || '(لا شيء)'} — رمزُ التحديث يبقى صالحاً بعد الخروج`);
                check('وبنطاق local وحده (لا كلّ أجهزة الحساب)', revoked.get(sidA) === 'local',
                    `النطاق: ${revoked.get(sidA)}`);
                check('والدخولُ التالي لا ينتظر نداءَ الإبطال', r.done && tLogin < 350,
                    `استغرق الدخولُ ${tLogin} م.ث والإبطالُ ٤٠٠`);
                check('والجلسةُ الأحدث لم تُمسّ', sidB && !revoked.has(sidB) && storedUid() === 'u-B',
                    `ب: ${sidB} · مُبطَلة: ${[...revoked.keys()].join(',')}`);
                check('ولا إعادةَ تحميلٍ للصفحة', reloads === 0, `أُعيد التحميل ${reloads} مرّة`);
                const refreshes = requests.filter((q) => q.route === 'POST /auth/v1/token' && /refresh_token/.test(q.search)).length;
                check('ولا تجديدَ حين يكون الرمزُ صالحاً', refreshes === 0, `طلباتُ تجديد: ${refreshes}`);
            } else if (name === 'revoke-expired') {
                // ساعةُ الجهاز متأخّرة: التخزينُ يقول «صالحٌ ساعةً» فلا تجدّده المكتبة،
                // والخادمُ يراه منتهياً. (وهو أيضاً حالُ جهازٍ فشل تجديدُه بلا شبكةٍ ثمّ عاد.)
                await coldStart();
                const sidA = storedSid();
                logoutLikeApp();
                await settle();
                const outs = requests.filter((q) => q.route === 'POST /auth/v1/logout');
                check('الحالةُ تختبر ما تدّعيه: الرمزُ المخزَّن رُفض لانتهائه (`bad_jwt`)',
                    outs[0] && outs[0].result === 'bad_jwt',
                    `نتائجُ الإبطال: ${outs.map((q) => q.result).join(' → ') || '(لا طلب)'}`);
                check('الخروجُ يُبطل جلسةَ هذا الجهاز ولو انتهى رمزُها', revoked.has(sidA),
                    `مُبطَلة: ${[...revoked.keys()].join(',') || '(لا شيء)'} — جلسةٌ حيّةٌ على الخادم بعد «تسجيل الخروج»`);
                check('وبنطاق local وحده', revoked.get(sidA) === 'local', `النطاق: ${revoked.get(sidA)}`);
                check('والتجديدُ لم يُعِد الجلسةَ إلى الجهاز',
                    storage.getItem(STORE_KEY) === null && app.user === null && !app.events.includes('TOKEN_REFRESHED:u-A'),
                    `التخزين: ${storage.getItem(STORE_KEY) ? 'فيه جلسة' : 'فارغ'} · الشاشة: ${JSON.stringify(app.user)} · الأحداث: ${app.events.join(' → ')}`);
                check('ولا إعادةَ تحميلٍ للصفحة', reloads === 0, `أُعيد التحميل ${reloads} مرّة`);
            } else if (name === 'revoke-expired-hidden-version') {
                // ⑧ إعدادُ CORS لا يُري `X-Supabase-Api-Version` ⇒ المكتبةُ لا تقرأ `code`
                //    من الشكل الجديد فيصل الخطأُ بلا رمز. والإبطالُ يجب ألّا يتوقّف بصمت.
                mockOpts.hideApiVersion = true;
                await coldStart();
                const sidA = storedSid();
                logoutLikeApp();
                await settle();
                const outs = requests.filter((q) => q.route === 'POST /auth/v1/logout');
                check('الحالةُ تختبر ما تدّعيه: رُفض بالشكل الجديد والترويسةُ محجوبة',
                    outs[0] && outs[0].result === 'bad_jwt' && outs[0].versioned && outs[0].hiddenVersion,
                    `أوّلُ إبطال: ${JSON.stringify(outs[0] || null)}`);
                check('والجلسةُ تُبطَل ولو لم تُقرأ ترويسةُ الإصدار', revoked.get(sidA) === 'local',
                    `مُبطَلة: ${[...revoked.keys()].join(',') || '(لا شيء)'} — رمزُ الخطأ لم يُقرأ فتوقّف الإبطالُ بصمت`);
                check('والتجديدُ لم يُعِد الجلسةَ إلى الجهاز', storage.getItem(STORE_KEY) === null,
                    'التخزينُ فيه جلسة');
            } else if (name === 'impersonation-logout') {
                // ⑨ المديرُ ب «يتصفّح كـ» التاجر أ ثمّ يخرج: الجهازُ يحمل جلستين.
                const sidAdmin = backupAdmin();
                await coldStart();
                const sidImp = storedSid();
                const st = storedTokens();
                check('ويقرأ `storedTokens` صاحبَ الجلسة من رمزها (`uid`)', st && st.uid === 'u-A',
                    `uid: ${st && st.uid}`);
                logoutLikeApp();
                check('ونسخةُ المدير تُمحى في لحظة النقر', storage.getItem(IMP_KEY) === null, 'بقيت في التخزين');
                const quiet = await settle();
                check('والشبكةُ هدأت قبل الفحص', quiet, `طلباتٌ طائرة: ${inflight}`);
                check('الخروجُ يُبطل جلسةَ التنكّر', revoked.get(sidImp) === 'local',
                    `مُبطَلة: ${JSON.stringify([...revoked])}`);
                check('ويُبطل نسخةَ جلسة المدير — لا تبقى حيّةً على الخادم بلا حامل', revoked.get(sidAdmin) === 'local',
                    `مُبطَلة: ${JSON.stringify([...revoked])} — المديرُ ${sidAdmin}`);
                check('والجهازُ بلا جلسة', storage.getItem(STORE_KEY) === null && app.user === null, 'بقيت جلسة');
                check('ولا إعادةَ تحميلٍ للصفحة', reloads === 0, `أُعيد التحميل ${reloads} مرّة`);
            } else if (name === 'drop-backup') {
                // ⑩ ما يناديه مستمعُ `SIGNED_OUT` في `AppContext` — والمكتبةُ ممسكةٌ بالقفل.
                const sidAdmin = backupAdmin();
                await coldStart();
                const sidCur = storedSid();
                const before = requests.length;
                dropImpersonationBackup();
                check('النسخةُ تُمحى فوراً', storage.getItem(IMP_KEY) === null, 'بقيت في التخزين');
                check('ولا طلبَ شبكةٍ داخل النداء نفسِه (لا يجري داخل الحدث)', requests.length === before,
                    `طلباتٌ داخل النداء: ${requests.slice(before).map((q) => q.route).join(' · ')}`);
                await settle();
                check('ثمّ تُبطَل جلسةُ المدير بعد الحدث', revoked.get(sidAdmin) === 'local',
                    `مُبطَلة: ${JSON.stringify([...revoked])}`);
                check('ولا تُمسّ الجلسةُ الحاليّة', !revoked.has(sidCur) && storedUid() === 'u-A',
                    `مُبطَلة: ${JSON.stringify([...revoked])} · التخزين: ${storedUid()}`);
                dropImpersonationBackup();
                await settle();
                check('ونداءٌ بلا نسخةٍ لا يفعل شيئاً', revoked.size === 1, `مُبطَلة: ${JSON.stringify([...revoked])}`);
            } else if (name.startsWith('recover-')) {
                // ⑪ مسارُ «التوكن مرفوض» (`fetchWithAuthRecovery`) — كلُّ حالةٍ بسببها أدناه.
                const at = (ev) => { const x = timeline.find((e) => e.ev === ev); return x ? x.t : null; };
                const order = () => timeline.map((e) => e.ev).join(' → ') || '(فارغ)';
                const outs = () => requests.filter((q) => q.route === 'POST /auth/v1/logout');
                const refreshes = () => requests.filter((q) => q.route === 'POST /auth/v1/token' && /refresh_token/.test(q.search));
                const restResults = () => requests.filter((q) => q.route.includes(' /rest/v1/')).map((q) => q.result || '200');
                const chain = () => `الإبطال: ${outs().map((q) => q.result).join(' → ') || '(لا طلب)'} · التجديد: ${refreshes().map((q) => q.result).join(' → ') || '(لا طلب)'}`;
                const got401 = (r) => r.done && r.v && r.v.status === 401;
                check(name === 'recover-anon' ? 'إقلاعٌ باردٌ بلا جلسة' : 'إقلاعٌ باردٌ بالجلسة المخزّنة',
                    await coldStart(), 'الإقلاعُ نفسُه تجمّد');
                const sid = storedSid();
                if (name === 'recover-bad-signature' || name === 'recover-expired') {
                    const want = name === 'recover-bad-signature' ? 'pgrst301' : 'pgrst303';
                    // 🪤 أشواطٌ بزمن جدة المقيس (أوّلُ بايت ١٣٥ م.ث): بخمسة عشر كانت سلسلةُ الإبطال كلُّها
                    //    ~٥٠ م.ث، فمرّ سقفٌ ١٠٠ م.ث وهو يقطعها في الإنتاج (أمسكته المراجعة).
                    lat.default = 135;
                    const r = await within(dataFetch(), 6000);
                    const quiet = await settle();
                    check(`الحالةُ تختبر ما تدّعيه: PostgREST رفض الرمزَ (٤٠١ ${want.toUpperCase()})`,
                        restResults()[0] === want, `ردودُ REST: ${restResults().join(' · ')}`);
                    check('والطلبُ يعود إلى منادِيه بالـ٤٠١ (لا يتعلّق)', got401(r), `النتيجة: ${r.done ? r.v && r.v.status : 'لم يعد'}`);
                    check('والشبكةُ هدأت قبل الفحص', quiet, `طلباتٌ طائرة: ${inflight}`);
                    check('الجلسةُ تُبطَل على الخادم قبل أن تُنسى (لا جلسةَ يتيمة)', revoked.get(sid) === 'local',
                        `مُبطَلة: ${JSON.stringify([...revoked])} — رمزُ التحديث يبقى صالحاً بعد المسح · ${chain()}`);
                    check('بنطاق local، برمزٍ جُدِّد تجديداً خامّاً بعد أن رُفض المخزَّنُ بـ`bad_jwt`',
                        outs().map((q) => q.result).join(',') === 'bad_jwt,revoked'
                            && refreshes().map((q) => q.result).join(',') === 'refreshed', chain());
                    check('والمسحُ يسبق الإبطال (لا تبقى في الجهاز جلسةٌ مرفوضةٌ أثناء انتظاره)',
                        outs().length > 0 && outs().every((q) => q.storedAtArrival === false),
                        `في التخزين لحظةَ وصول الإبطال: ${outs().map((q) => q.storedAtArrival).join(',')}`);
                    check('وإعادةُ التحميل بعد أن يبلغ الإبطالُ الخادم (التحميلُ يُجهض ما لم يصل)',
                        at(`revoked:${sid}`) !== null && at('reload') !== null && at(`revoked:${sid}`) <= at('reload'),
                        `الترتيب: ${order()}`);
                    check('وإعادةُ تحميلٍ واحدة', reloads === 1, `أُعيد التحميل ${reloads} مرّة`);
                    check('والجهازُ بلا جلسة — والتجديدُ لم يُعِدها إليه',
                        storage.getItem(STORE_KEY) === null && !app.events.includes('TOKEN_REFRESHED:u-A'),
                        `التخزين: ${storage.getItem(STORE_KEY) ? 'فيه جلسة' : 'فارغ'} · الأحداث: ${app.events.join(' → ')}`);
                } else if (name === 'recover-hanging-revoke') {
                    lat['POST /auth/v1/logout'] = 10000;                 // الخادمُ لا يجيب الإبطال
                    const r = await within(dataFetch(), 6000);
                    check('السقفُ مُصدَّرٌ رقماً (وإلّا فالحالةُ لا تقيس شيئاً)',
                        typeof REVOKE_WAIT_CAP_MS === 'number' && REVOKE_WAIT_CAP_MS > 0, `REVOKE_WAIT_CAP_MS: ${REVOKE_WAIT_CAP_MS}`);
                    const wait = at('reload') === null || at('rest401') === null ? null : at('reload') - at('rest401');
                    check('إبطالٌ معلَّقٌ لا يحبس الصفحة: يُعاد التحميلُ عند السقف',
                        wait !== null && wait >= REVOKE_WAIT_CAP_MS - 50 && wait < REVOKE_WAIT_CAP_MS + 1500,
                        `من الرفض إلى التحميل: ${wait === null ? 'لم يقع' : wait + ' م.ث'} · السقف ${REVOKE_WAIT_CAP_MS} · الترتيب: ${order()}`);
                    check('والطلبُ يعود إلى منادِيه', got401(r), `النتيجة: ${r.done ? r.v && r.v.status : 'لم يعد'}`);
                    check('والإبطالُ أُطلق (لم يُتخطَّ)', outs().length === 1, chain());
                    check('وإعادةُ تحميلٍ واحدة · والجهازُ بلا جلسة', reloads === 1 && storage.getItem(STORE_KEY) === null,
                        `أُعيد التحميل ${reloads} · التخزين: ${storage.getItem(STORE_KEY) ? 'فيه جلسة' : 'فارغ'}`);
                } else if (name === 'recover-already-revoked') {
                    revoked.set(sid, 'global');            // خرج صاحبُها «من كلّ الأجهزة» في جهازٍ آخر
                    const r = await within(dataFetch(), 6000);
                    const quiet = await settle();
                    check('الحالةُ تختبر ما تدّعيه: ٤٠١ على رمزٍ منتهٍ لجلسةٍ مُبطَلةٍ أصلاً',
                        restResults()[0] === 'pgrst303' && got401(r), `ردودُ REST: ${restResults().join(' · ')}`);
                    check('والشبكةُ هدأت قبل الفحص', quiet, `طلباتٌ طائرة: ${inflight}`);
                    check('محاولةٌ واحدةٌ لا تتكرّر: إبطالٌ رُفض فتجديدٌ رُفض فلا شيء',
                        outs().map((q) => q.result).join(',') === 'bad_jwt'
                            && refreshes().map((q) => q.result).join(',') === 'refresh_token_not_found', chain());
                    check('والإبطالُ السابقُ لم يُمسّ', revoked.size === 1 && revoked.get(sid) === 'global',
                        `مُبطَلة: ${JSON.stringify([...revoked])}`);
                    check('وإعادةُ تحميلٍ واحدة — لا حلقة', reloads === 1, `أُعيد التحميل ${reloads} مرّة`);
                    check('والجهازُ بلا جلسة', storage.getItem(STORE_KEY) === null, 'بقيت جلسة');
                } else if (name === 'recover-concurrent') {
                    const b = { n: 2, arrived: 0 };
                    b.gate = new Promise((res) => { b.open = res; });
                    mockOpts.barrier = b;
                    const [r1, r2] = await Promise.all([within(dataFetch(), 6000), within(dataFetch(), 6000)]);
                    const quiet = await settle();
                    check('الحالةُ تختبر ما تدّعيه: ردّا ٤٠١ وصلا معاً', b.arrived === 2
                        && restResults().filter((x) => x === 'pgrst301').length === 2, `وصل: ${b.arrived} · ردودُ REST: ${restResults().join(' · ')}`);
                    check('وكلا الطلبين يعود إلى منادِيه', got401(r1) && got401(r2),
                        `النتيجتان: ${[r1, r2].map((r) => (r.done ? r.v && r.v.status : 'لم يعد')).join(' · ')}`);
                    check('والشبكةُ هدأت قبل الفحص', quiet, `طلباتٌ طائرة: ${inflight}`);
                    check('استردادٌ واحد: إعادةُ تحميلٍ واحدة', reloads === 1, `أُعيد التحميل ${reloads} مرّة · الترتيب: ${order()}`);
                    check('وسلسلةُ إبطالٍ واحدة تنتهي بالإبطال قبل التحميل',
                        outs().map((q) => q.result).join(',') === 'bad_jwt,revoked' && refreshes().length === 1
                            && revoked.get(sid) === 'local' && at(`revoked:${sid}`) <= at('reload'),
                        `${chain()} · الترتيب: ${order()}`);
                } else if (name === 'recover-not-jwt') {
                    mockOpts.rest401 = true;
                    const r = await within(dataFetch(), STEP_MS);
                    await settle();
                    check('الحالةُ تختبر ما تدّعيه: ٤٠١ من البوّابة لا من الرمز', got401(r)
                        && restResults()[0] === 'kong_401', `ردودُ REST: ${restResults().join(' · ')}`);
                    check('ولا مسحَ ولا إبطالَ ولا إعادةَ تحميل: الرمزُ ليس المرفوض',
                        storedSid() === sid && outs().length === 0 && reloads === 0 && !revoked.has(sid),
                        `التخزين: ${storedSid()} · ${chain()} · أُعيد التحميل ${reloads}`);
                } else if (name === 'recover-storage-locked') {
                    mockOpts.lockStorage = true;                        // التخزينُ يرفض المسح
                    const r1 = await within(dataFetch(), STEP_MS);
                    await settle();
                    const r2 = await within(dataFetch(), STEP_MS);      // ثمّ رفضٌ ثانٍ
                    await settle();
                    check('الحالةُ تختبر ما تدّعيه: رُفض الرمزُ مرّتين والجلسةُ باقيةٌ في التخزين',
                        got401(r1) && got401(r2) && restResults().filter((x) => x === 'pgrst301').length === 2 && storedSid() === sid,
                        `ردودُ REST: ${restResults().join(' · ')} · التخزين: ${storedSid()}`);
                    check('لا إعادةَ تحميل — وإلّا عادت الجلسةُ نفسُها فرُفضت فأُعيد التحميلُ بلا نهاية', reloads === 0,
                        `أُعيد التحميل ${reloads} مرّة`);
                    check('ولا إبطالَ لجلسةٍ لم تُمسح (ما زالت في الجهاز — ليست يتيمة)', outs().length === 0 && !revoked.has(sid),
                        chain());
                } else if (name === 'recover-storage-blocked') {
                    // تخزينُ الصفحة يرمي عند الوصول نفسِه (سفاري بحظر الكوكيز) — والمكتبةُ تحمل
                    // جلستَها في ذاكرتها (هنا: `globalThis.localStorage` يبقى يعمل لها وحدها).
                    Object.defineProperty(globalThis.window, 'localStorage', { configurable: true,
                        get() { throw new Error('SecurityError: The operation is insecure.'); } });
                    const r = await within(dataFetch(), STEP_MS);
                    await settle();
                    check('الحالةُ تختبر ما تدّعيه: PostgREST رفض الرمز', restResults()[0] === 'pgrst301',
                        `ردودُ REST: ${restResults().join(' · ')}`);
                    check('والمنادي يتسلّم ردَّ ٤٠١ نفسَه — لا استثناءً من قراءة تخزينٍ محجوب', got401(r),
                        `النتيجة: ${r.done ? JSON.stringify({ status: r.v && r.v.status, error: r.v && r.v.error && r.v.error.message }) : 'لم يعد'}`);
                    check('ولا إبطالَ ولا إعادةَ تحميل حين يرمي التخزين', outs().length === 0 && reloads === 0,
                        `${chain()} · أُعيد التحميل ${reloads}`);
                } else if (name === 'recover-anon') {
                    // زائرٌ بلا جلسة، ومفتاحُ الزائر نفسُه مرفوض (مفتاحٌ تبدّل على الخادم).
                    mockOpts.anon401 = true;
                    const r = await within(dataFetch(), STEP_MS);
                    await settle();
                    check('الحالةُ تختبر ما تدّعيه: رُفض مفتاحُ الزائر (٤٠١ PGRST301) ولا جلسةَ في الجهاز',
                        got401(r) && restResults()[0] === 'pgrst301-anon' && sid === null,
                        `ردودُ REST: ${restResults().join(' · ')} · الجلسة: ${sid}`);
                    check('لا مسحَ ولا إبطالَ ولا إعادةَ تحميل — وإلّا فحلقةٌ لا تنتهي لكلّ زائر',
                        !timeline.some((e) => e.ev === 'wipe') && outs().length === 0 && reloads === 0,
                        `الترتيب: ${order()} · ${chain()} · أُعيد التحميل ${reloads}`);
                } else if (name === 'recover-edge-function') {
                    // دالّةُ حافة تردّ ٤٠١ بجسمها هي — لا حكمَ بها على الرمز (AUTH-2). وكلٌّ يُفحص
                    // عقب ندائه: فحصٌ واحدٌ بعد الاثنين لا يقول أيُّهما مسح الجلسة.
                    const fnResults = () => requests.filter((q) => q.route.startsWith('POST /functions/v1/')).map((q) => q.result);
                    const untouched = () => storedSid() === sid && !timeline.some((e) => e.ev === 'wipe')
                        && outs().length === 0 && reloads === 0 && !revoked.has(sid);
                    const why = () => `التخزين: ${storedSid()} · الترتيب: ${order()} · ${chain()} · أُعيد التحميل ${reloads}`;
                    const r1 = await within(supabase.functions.invoke('telegram-auth', { body: { mode: 'link' } }), STEP_MS);
                    await settle();
                    check('الحالةُ تختبر ما تدّعيه: ٤٠١ «expired — reopen the app» من `telegram-auth` وجلسةٌ سليمة',
                        r1.done && fnResults().join(',') === 'fn_401_expired' && sid !== null, `ردودُ الدوال: ${fnResults().join(' · ')}`);
                    check('وردُّها لا يمسّ الجلسة (كان النمطُ `expired` يمسحها ويُبطلها)', untouched(), why());
                    const r2 = await within(supabase.functions.invoke('names-the-jwt', { body: {} }), STEP_MS);
                    await settle();
                    check('الحالةُ تختبر ما تدّعيه: ٤٠١ من دالّةٍ يُسمّي جسمُها الرمز',
                        r2.done && fnResults().join(',') === 'fn_401_expired,fn_401_jwt', `ردودُ الدوال: ${fnResults().join(' · ')}`);
                    check('ولا تُمسّ الجلسةُ بها أيضاً — PostgREST وحده الحَكَم على الرمز', untouched(), why());
                } else if (name === 'recover-stale-bearer') {
                    // الطلبُ خرج بالرمز المرفوض، وقبل ردّه حلّت في التخزين جلسةٌ أحدث (دخولٌ في تبويبٍ آخر).
                    lat['POST /rest/v1/rpc/browse_bookings'] = 200;
                    const p = within(dataFetch(), STEP_MS);
                    await sleep(60);
                    const newSid = storeSession('u-A', 3600);
                    const r = await p;
                    await settle();
                    check('الحالةُ تختبر ما تدّعيه: رُفض الرمزُ القديم والتخزينُ يحمل الأحدث',
                        got401(r) && restResults()[0] === 'pgrst301' && newSid !== sid,
                        `ردودُ REST: ${restResults().join(' · ')} · القديمة ${sid} · الأحدث ${newSid}`);
                    check('الجلسةُ الأحدث لا تُمسح ولا تُبطَل ولا يُعاد التحميل — المرفوضُ ليس هي',
                        storedSid() === newSid && !timeline.some((e) => e.ev === 'wipe') && outs().length === 0
                            && !revoked.has(newSid) && reloads === 0,
                        `التخزين: ${storedSid()} · ${chain()} · الترتيب: ${order()}`);
                } else if (name === 'recover-swapped-during-read') {
                    // الترويسةُ وصلت والجسمُ متأخّر؛ وفي أثناء قراءته حلّت جلسةٌ أخرى.
                    mockOpts.slowBodyMs = 300;
                    const p = within(dataFetch(), STEP_MS);
                    const t0 = Date.now();
                    while (at('rest401') === null && Date.now() - t0 < 2000) await sleep(5);
                    await sleep(40);
                    const newSid = storeSession('u-A', 3600);
                    const swappedAt = Date.now();
                    const r = await p;
                    await settle();
                    check('الحالةُ تختبر ما تدّعيه: التبدّلُ وقع بين الترويسة والجسم',
                        got401(r) && at('rest401') !== null && at('body-sent') !== null
                            && at('rest401') < swappedAt && swappedAt < at('body-sent'),
                        `الترتيب: ${order()}`);
                    check('بعد قراءة الجسم يُعاد السؤال: الجلسةُ الأحدث لا تُمسح ولا تُبطَل',
                        storedSid() === newSid && !timeline.some((e) => e.ev === 'wipe') && outs().length === 0
                            && !revoked.has(newSid) && reloads === 0,
                        `التخزين: ${storedSid()} · ${chain()} · الترتيب: ${order()}`);
                } else if (name === 'recover-impersonation') {
                    // المديرُ «يتصفّح كـ» أ، ورُفض رمزُ جلسة التنكّر (AUTH-1).
                    const sidAdmin = backupAdmin();
                    const r = await within(dataFetch(), 6000);
                    const quiet = await settle();
                    check('الحالةُ تختبر ما تدّعيه: رُفض رمزُ التنكّر والجهازُ يحمل نسخةَ المدير',
                        got401(r) && restResults()[0] === 'pgrst301' && sidAdmin !== sid, `ردودُ REST: ${restResults().join(' · ')}`);
                    check('والشبكةُ هدأت قبل الفحص', quiet, `طلباتٌ طائرة: ${inflight}`);
                    check('نسخةُ المدير تُمحى مع الجلسة — لا يعود شريطُ «رجوع للمدير» لمن يدخل بعدها',
                        storage.getItem(IMP_KEY) === null && at('wipe-backup') !== null && at('wipe-backup') <= at('reload'),
                        `في التخزين: ${storage.getItem(IMP_KEY) ? 'باقية' : 'ممحوّة'} · الترتيب: ${order()}`);
                    check('والجلستان تُبطَلان على الخادم (local) قبل إعادة التحميل',
                        revoked.get(sid) === 'local' && revoked.get(sidAdmin) === 'local'
                            && at(`revoked:${sid}`) <= at('reload') && at(`revoked:${sidAdmin}`) <= at('reload'),
                        `مُبطَلة: ${JSON.stringify([...revoked])} · الترتيب: ${order()}`);
                    check('وإعادةُ تحميلٍ واحدة · والجهازُ بلا جلسة', reloads === 1 && storage.getItem(STORE_KEY) === null,
                        `أُعيد التحميل ${reloads} · التخزين: ${storage.getItem(STORE_KEY) ? 'فيه جلسة' : 'فارغ'}`);
                } else if (name === 'recover-writeback-same' || name === 'recover-writeback-other') {
                    // في أثناء انتظار الإبطال يكتب تبويبٌ آخر جلسةً: الجلسةَ نفسَها (تجديدٌ كان طائراً)
                    // أو جلسةً أخرى (دخولٌ جديد). التخزينُ مشتركٌ بين التبويبات.
                    const same = name === 'recover-writeback-same';
                    lat['POST /auth/v1/logout'] = 250;
                    const p = within(dataFetch(), 6000);
                    const t0 = Date.now();
                    while (at('wipe') === null && Date.now() - t0 < 3000) await sleep(5);
                    await sleep(30);
                    const t = same ? makeTokens(USERS['u-A'], 3600, sid) : makeTokens(USERS['u-A'], 3600);
                    storage.setItem(STORE_KEY, JSON.stringify({ ...t, user: gotrueUser(USERS['u-A']) }));
                    mark('writeback');
                    const backSid = decode(t.access_token).session_id;
                    const r = await p;
                    const quiet = await settle();
                    check('الحالةُ تختبر ما تدّعيه: الكتابةُ وقعت بين المسح وإعادة التحميل',
                        got401(r) && quiet && at('wipe') < at('writeback') && at('writeback') < at('reload')
                            && (same ? backSid === sid : backSid !== sid),
                        `الترتيب: ${order()} · المكتوبة ${backSid} · المرفوضة ${sid}`);
                    if (same) {
                        check('الجلسةُ نفسُها إن عادت تُمسح قبل التحميل — أُبطلت فلا تُقلع الصفحةُ «داخلة» ثمّ تُطرد',
                            storage.getItem(STORE_KEY) === null && revoked.get(sid) === 'local' && reloads === 1,
                            `التخزين: ${storedSid() || 'فارغ'} · مُبطَلة: ${JSON.stringify([...revoked])} · الترتيب: ${order()}`);
                    } else {
                        check('وجلسةٌ أخرى (دخولٌ جديد) تبقى ولا تُبطَل — والمرفوضةُ وحدها تُبطَل',
                            storedSid() === backSid && !revoked.has(backSid) && revoked.get(sid) === 'local' && reloads === 1,
                            `التخزين: ${storedSid() || 'فارغ'} · مُبطَلة: ${JSON.stringify([...revoked])} · الترتيب: ${order()}`);
                    }
                } else {
                    check('حالةٌ معروفة', false, `لا حالةَ بهذا الاسم: ${name}`);
                }
            } else if (name === 'boot-orphan-backup') {
                // ⑫ المكتبةُ مسحت عند الإقلاع جلسةً رفض الخادمُ تجديدَها — قبل أن نشترك (AUTH-1).
                await coldStart();
                const quiet = await settle();
                check('الحالةُ تختبر ما تدّعيه: الإقلاعُ بلا جلسة بعد تجديدٍ مرفوض',
                    storage.getItem(STORE_KEY) === null && app.events[0] === 'INITIAL_SESSION:-'
                        && requests.some((q) => q.result === 'refresh_token_not_found'),
                    `الأحداث: ${app.events.join(' → ')} · التخزين: ${storedSid() || 'فارغ'}`);
                check('والشبكةُ هدأت قبل الفحص', quiet, `طلباتٌ طائرة: ${inflight}`);
                check('نسخةُ المدير اليتيمة تُمحى عند الإقلاع ويُطوى الشريط',
                    app.bootNoSession === 1 && storage.getItem(IMP_KEY) === null && app.impersonating === null,
                    `نداءات: ${app.bootNoSession} · النسخة: ${storage.getItem(IMP_KEY) ? 'باقية' : 'ممحوّة'} · الشريط: ${app.impersonating}`);
                check('وتُبطَل جلسةُ المدير على الخادم (local)', revoked.get(bootAdminSid) === 'local',
                    `مُبطَلة: ${JSON.stringify([...revoked])} · المدير ${bootAdminSid}`);
            } else if (name === 'boot-backup-kept') {
                // ⑫ جلسةٌ سليمة ⇒ النسخةُ باقية. والجلسةُ في التخزين بلا مستخدمٍ في الحدث (تجديدٌ تعذّر
                //    مؤقّتاً — المكتبةُ تُبقيها) ⇒ باقيةٌ أيضاً: إسقاطُها يقطع على المدير طريقَ عودته.
                await coldStart();
                await settle();
                check('إقلاعٌ بجلسةٍ سليمة لا يمسّ النسخة',
                    app.events[0] === 'INITIAL_SESSION:u-A' && app.bootNoSession === 0 && storage.getItem(IMP_KEY) !== null
                        && revoked.size === 0,
                    `الأحداث: ${app.events.join(' → ')} · نداءات: ${app.bootNoSession} · مُبطَلة: ${JSON.stringify([...revoked])}`);
                const kept = dropOrphanImpersonationBackup();
                await settle();
                check('وجلسةٌ في التخزين ⇒ `dropOrphanImpersonationBackup` تُبقي النسخةَ وتُرجع false',
                    kept === false && storage.getItem(IMP_KEY) !== null && revoked.size === 0,
                    `أرجعت ${kept} · النسخة: ${storage.getItem(IMP_KEY) ? 'باقية' : 'ممحوّة'} · مُبطَلة: ${JSON.stringify([...revoked])}`);
                MemStorage.prototype.removeItem.call(storage, STORE_KEY);
                const dropped = dropOrphanImpersonationBackup();
                await settle();
                check('وبلا جلسة ⇒ تُمحى وتُبطَل وتُرجع true',
                    dropped === true && storage.getItem(IMP_KEY) === null && revoked.get(bootAdminSid) === 'local',
                    `أرجعت ${dropped} · النسخة: ${storage.getItem(IMP_KEY) ? 'باقية' : 'ممحوّة'} · مُبطَلة: ${JSON.stringify([...revoked])}`);
            } else if (name === 'identity') {
                // المستمعُ وحده، بأحداثٍ مصنوعة — عقودُ الهويّة والتحميل
                const ids = []; let hydrations = 0; const deferred = [];
                const h = { current: null };
                const L = createAuthListener({ hydrated: h, onIdentityChange: (u) => ids.push(u), onSignedOut: () => {},
                    onSessionUser: () => {}, hydrate: () => { hydrations++; }, defer: (fn) => deferred.push(fn) });
                const sess = (uid) => ({ user: { id: uid, user_metadata: {} } });
                const ret = L('INITIAL_SESSION', null);
                check('المستمعُ لا يُرجع وعداً (المكتبةُ تنتظره ممسكةً بالقفل)', ret === undefined, `أرجع: ${typeof ret}`);
                check('الزائرُ المجهولُ ليس «تبدّلاً»', ids.length === 0, `تبدّلات: ${JSON.stringify(ids)}`);
                L('SIGNED_IN', sess('u-A')); L('TOKEN_REFRESHED', sess('u-A')); L('SIGNED_IN', sess('u-A')); L('USER_UPDATED', sess('u-A'));
                check('دخولٌ ثمّ تجديدٌ وتكرار ⇒ تبدّلٌ واحد', JSON.stringify(ids) === '["u-A"]', `تبدّلات: ${JSON.stringify(ids)}`);
                check('والتحميلُ لا يقع داخل الحدث', hydrations === 0 && deferred.length === 1, `داخل الحدث: ${hydrations} · مؤجَّل: ${deferred.length}`);
                deferred.splice(0).forEach((f) => f()); await sleep(0);
                check('ومرّةً واحدةً لكلّ دخول', hydrations === 1, `حُمِّل ${hydrations} مرّة`);
                L('SIGNED_OUT', null); L('SIGNED_IN', sess('u-A'));
                deferred.splice(0).forEach((f) => f()); await sleep(0);
                check('والخروجُ ثمّ نفسُ الحساب ⇒ يُحمَّل من جديد', hydrations === 2 && JSON.stringify(ids) === '["u-A",null,"u-A"]',
                    `حُمِّل ${hydrations} · تبدّلات ${JSON.stringify(ids)}`);
                L('SIGNED_IN', sess('u-B')); L('SIGNED_OUT', null);
                deferred.splice(0).forEach((f) => f()); await sleep(0);
                check('وتحميلٌ تجاوزه خروجٌ قبل موعده لا يبدأ', hydrations === 2, `حُمِّل ${hydrations}`);
                h.current = 'u-Z'; L('SIGNED_OUT', null);     // بلا تبدّل هويّة (المجهولُ يخرج ثانيةً)
                check('والخروجُ يُسقط حجزَ التحميل ولو بلا تبدّل هويّة', h.current === null, `بقي محجوزاً: ${h.current}`);
                h.current = 'u-C'; L('SIGNED_IN', sess('u-C'));
                check('وحسابٌ حمّله الإقلاعُ لا يُعاد تحميلُه', deferred.length === 0, `مؤجَّل: ${deferred.length}`);
                // 🔴 v17.25 — الإقلاعُ بحسابٍ محفوظ ليس «تبدّلاً»: كلُّ طلبٍ قبله خرج بالجلسة
                //    نفسِها، وتفريغُ الذاكرة عنده يمحو جوابَ الإقلاع الطائر فيُعاد.
                const ids2 = [];
                const L2 = createAuthListener({ hydrated: { current: null }, onIdentityChange: (u) => ids2.push(u),
                    onSignedOut: () => {}, onSessionUser: () => {}, hydrate: () => {}, defer: () => {} });
                L2('INITIAL_SESSION', sess('u-boot')); L2('SIGNED_IN', sess('u-boot')); L2('TOKEN_REFRESHED', sess('u-boot'));
                check('والإقلاعُ بحسابٍ محفوظ ليس «تبدّلاً» — ولا دخولُ الحساب نفسِه بعده', ids2.length === 0,
                    `تبدّلات: ${JSON.stringify(ids2)}`);
                L2('SIGNED_OUT', null); L2('SIGNED_IN', sess('u-other'));
                check('والخروجُ بعده ثمّ حسابٌ آخر تبدّلان', JSON.stringify(ids2) === '[null,"u-other"]',
                    `تبدّلات: ${JSON.stringify(ids2)}`);
                // ⑫ (v17.26) إقلاعٌ بلا جلسة وحده ينادي `onNoSessionAtBoot` — لا الخروجُ (له `onSignedOut`)
                //    ولا الإقلاعُ بحساب.
                let boots = 0;
                const L3 = createAuthListener({ hydrated: { current: null }, onIdentityChange: () => {},
                    onSignedOut: () => {}, onSessionUser: () => {}, hydrate: () => {}, defer: () => {},
                    onNoSessionAtBoot: () => { boots++; } });
                L3('INITIAL_SESSION', null);
                check('إقلاعٌ بلا جلسة ⇒ `onNoSessionAtBoot` مرّةً واحدة', boots === 1, `نُودي ${boots}`);
                L3('SIGNED_OUT', null); L3('TOKEN_REFRESHED', null); L3('INITIAL_SESSION', sess('u-A'));
                check('ولا يُنادى عند الخروج ولا عند الإقلاع بحساب', boots === 1, `نُودي ${boots}`);
            } else {
                check('حالةٌ معروفة', false, `لا حالةَ بهذا الاسم: ${name}`);
            }
        } catch (e) {
            check('الحالةُ اكتملت بلا استثناء', false, String(e && e.stack || e));
        }
        finish();
    })();
}

if (process.argv[2] === '--run') child(process.argv[3]);
else parent();
