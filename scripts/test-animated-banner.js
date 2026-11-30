#!/usr/bin/env node
/**
 * البانر المتحرّك (GIF) — يصل كما هو، ولا تُسطّحه لوحةٌ في الطريق (v16.60)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 أمرُ ناصر: بانراتٌ متحرّكة «فيها حياة وحركة». والمستودعُ كان يقبل
 *    `image/gif` **منذ زمن** (قِيس على جدّة: `deals` عامّ · سقف ٤ م.ب ·
 *    `{image/jpeg,image/png,image/webp,image/gif}`) — فالحاجزُ لم يكن الخادم.
 *
 * 🔴 الحاجزُ **لوحتان في المتصفّح**، كلتاهما تُخرج إطاراً واحداً بلا أيّ خطأ:
 *      ① `imageCompression.compressImage` ⇐ `canvas.toBlob(…, 'image/jpeg')`
 *      ② `BannerImageEditor` (أداةُ القصّ) ⇐ ترسم وتُخرج `banner_*.jpg`
 *    فكلُّ GIF متحرّكٍ كان يُرفع **ساكناً**، والمعلنُ يظنّ الملفَّ معطوباً.
 *
 * 🪤 ويُقاس بالتنفيذ لا بالقراءة: الفرعُ الجديد يُنادى على ملفٍّ GIF حقيقيّ
 *    (رأسٌ صحيح `GIF89a`) ويُتحقَّق أن المُعاد **هو هو** — نفسُ النوع ونفسُ
 *    البايتات. و`compressImage` تخرج قبل أيّ نداء DOM، فلا تلزم لوحةٌ هنا.
 */
const cp = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path');
const root = path.join(__dirname, '..');

let pass = 0, fail = 0;
const check = (n, ok, d) => {
    console.log(`${ok ? '  ✓' : '  ✗'} ${n}`);
    if (!ok && d) console.log('      ' + d);
    ok ? pass++ : fail++;
};
const strip = (s) => s.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/^[ \t]*\/\/.*$/gm, '');

console.log('\nالبانر المتحرّك — GIF يمرّ بلا تسطيح');

// ── ١) الضاغط: يُترجَم ويُشغَّل على GIF حقيقيّ ────────────────────────────
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-gif-'));
let compressImage;
try {
    cp.execFileSync('npx', ['tsc', path.join(root, 'src/utils/imageCompression.ts'),
        '--outDir', out, '--module', 'commonjs', '--target', 'es2020',
        '--skipLibCheck', '--esModuleInterop', '--lib', 'es2020,dom'], { cwd: root, stdio: 'pipe' });
    ({ compressImage } = require(path.join(out, 'imageCompression.js')));
} catch (e) {
    check('ترجمةُ `imageCompression.ts`', false, String(e.stdout || e.message).slice(0, 400));
}

/**
 * 🔴 لوحةٌ وهميّة — **وبدونها كان هذا الاختبارُ يمرّ كذباً.**
 *    بلا DOM يرمي `decode()` فيرتدّ `catch { return file }` إلى الأصل، أي أن
 *    «GIF يعود كما هو» تتحقّق **سواءٌ وُجد الفرعُ أم لا**. قِيس: حُذف الفرعُ
 *    فمرّت ثلاثُ فحوصٍ تنفيذيّةٍ من أربع. فالمسارُ غيرُ المتحرّك يجب أن يكون
 *    **حيّاً** حتى يصير «لم يُعَد ترميزُه» خبراً. وهذا تطبيقُ قاعدة المشروع:
 *    كسرةٌ لا تكسر تُبرّئ حارساً عاجزاً.
 */
const installFakeDom = () => {
    globalThis.createImageBitmap = async () => ({ width: 1000, height: 400, close() {} });
    globalThis.document = {
        createElement: (tag) => {
            if (tag !== 'canvas') return {};
            const c = { width: 0, height: 0 };
            c.getContext = () => ({
                imageSmoothingEnabled: false, imageSmoothingQuality: '',
                fillStyle: '', fillRect() {}, drawImage() {},
            });
            // ناتجٌ **أصغرُ من المصدر** وإلّا أعاد الضاغطُ الأصلَ عمداً.
            c.toBlob = (cb) => cb(new globalThis.Blob([Buffer.alloc(256, 1)], { type: 'image/jpeg' }));
            return c;
        },
    };
};

const main = async () => {
    if (typeof compressImage !== 'function') {
        check('`compressImage` مُصدَّرة', false, 'لم تُحمَّل.');
        return;
    }
    installFakeDom();
    // ① المسارُ غيرُ المتحرّك حيٌّ فعلاً: PNG يخرج JPEG. هذا ما يجعل ② خبراً.
    const png = new globalThis.File([Buffer.alloc(4096, 3)], 'x.png', { type: 'image/png' });
    const pngOut = await compressImage(png, { maxDim: 1200, quality: 0.78, skipUnderBytes: 0, minWidth: 0 });
    check('مسارُ اللوحة حيٌّ في هذا الاختبار (PNG ⇐ JPEG)',
        pngOut !== png && pngOut.type === 'image/jpeg',
        `المُعاد: type=${pngOut && pngOut.type} · same=${pngOut === png} — بلا هذا تمرّ فحوصُ GIF كذباً`);
    // رأسُ GIF89a حقيقيّ + حشوٌ — المهمُّ أن `type` هو `image/gif`.
    const bytes = Buffer.concat([Buffer.from('GIF89a', 'ascii'), Buffer.alloc(2048, 7)]);
    const gif = new globalThis.File([bytes], 'promo.gif', { type: 'image/gif' });
    const res = await compressImage(gif, { maxDim: 1200, quality: 0.78, skipUnderBytes: 100 * 1024, minWidth: 0 });

    check('GIF يعود **نفسَ الملفّ** (لا نسخةً مُعاد ترميزُها)', res === gif,
        `المُعاد: name=${res && res.name} type=${res && res.type}`);
    check('ونوعُه ما زال image/gif لا image/jpeg', res && res.type === 'image/gif',
        `type=${res && res.type}`);
    check('وحجمُه لم يتغيّر', res && res.size === gif.size, `${res && res.size} ≠ ${gif.size}`);

    // 🪤 كسرةُ الاختبار مُثبَتةٌ على العيب نفسِه: لو سقط فرعُ GIF لَدخل الملفُّ
    //    مسارَ اللوحة. وبلا DOM هنا يرتدّ `catch` إلى الأصل — فالتفرقةُ تكون
    //    بأن الفرعَ موجودٌ **قبل** أيّ نداءِ فكّ ترميز، لا بالنتيجة وحدها.
    let src = '';
    try { src = strip(fs.readFileSync(path.join(root, 'src/utils/imageCompression.ts'), 'utf8')); } catch { /* يسقط */ }
    const body = src.slice(src.indexOf('export const compressImage'));
    const iGif = body.indexOf("file.type === 'image/gif'");
    const iDecode = body.indexOf('await decode(');
    check('فرعُ GIF يسبق فكَّ الترميز (فلا يمرّ باللوحة أصلاً)',
        iGif > -1 && iDecode > -1 && iGif < iDecode,
        `موضعُ gif=${iGif} · موضعُ decode=${iDecode}`);
    check('واللوحةُ ما زالت تُخرج JPEG لغير GIF (لم يُكسر المسارُ القائم)',
        /toBlob\(resolve, 'image\/jpeg', quality\)/.test(body));
};

// ── ٢) شاشةُ البانر: GIF لا يدخل أداةَ القصّ ──────────────────────────────
const checkModal = () => {
    let m = '';
    try { m = strip(fs.readFileSync(path.join(root, 'src/components/admin/BannerModal.tsx'), 'utf8')); } catch { /* يسقط */ }
    const pick = m.slice(m.indexOf('const handleFilePick'), m.indexOf('const handleAdjustExisting'));
    check('شاشةُ البانر تتعرّف على GIF قبل فتح أداة القصّ',
        /file\.type === 'image\/gif'/.test(pick), 'لا فرعَ GIF في `handleFilePick`.');
    check('وترفعه مباشرةً بلا قصّ', /handleEditorApply\(file\)/.test(pick),
        'لا رفعَ مباشراً — سيمرّ باللوحة فيُسطَّح.');
    check('وتقرأ قبلها الصورةَ إلى أداة القصّ لغير GIF (المسارُ القائم سليم)',
        /readAsDataURL\(file\)/.test(pick));
    // والسقفُ ٤ م.ب = سقفُ المستودع نفسِه، لا رقمٌ مخترَع.
    check('سقفُ GIF ٤ م.ب (سقفُ مستودع `deals` المقيس)',
        /4 \* 1024 \* 1024/.test(pick), 'السقفُ مفقودٌ أو مختلفٌ عن سقف المستودع.');
};

main().then(checkModal).then(() => {
    console.log(`\n${fail === 0 ? '✅' : '❌'} ناجح ${pass} · فاشل ${fail}\n`);
    process.exit(fail === 0 ? 0 : 1);
});
