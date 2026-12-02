#!/usr/bin/env node
/**
 * build-store-cards.js — لقطاتُ المتجر الاحترافيّة: عنوانٌ تسويقيٌّ فوق كلّ شاشة.
 * ═══════════════════════════════════════════════════════════════════════════
 *   node scripts/build-store-cards.js            # يبني من store/screenshots
 *   node scripts/build-store-cards.js --check    # يتحقّق بلا بناء
 *
 * 🔴 **لماذا وُجد** (أمرُ ناصر، ٢ ديسمبر ٢٠٢٦): «أريد الصورَ احترافيّة».
 *    واللقطاتُ الخامُّ وحدَها — مهما صحّت مقاساتُها — تعرض شاشةً بلا سياق.
 *    وأوّلُ ثانيتين في صفحة المتجر هما كلُّ ما يراه أكثرُ الناس، فالعنوانُ
 *    التسويقيُّ فوق اللقطة هو الفرقُ بين «تطبيقٌ ما» و«أعرف لماذا أُنزّله».
 *
 * 🔴 **والمقاسُ يخرج كما دخل، بالبكسل.** App Store Connect يرفض الرفعَ إن
 *    اختلف بكسلٌ واحد عن المقاس المُعلن. فالناتجُ يُقاس بعد البناء، ولا
 *    يُفترض أن المتصفّحَ أطاع `--window-size`.
 *
 * 🪤 ويُرسم بمتصفّحٍ بلا رأس لأن النصَّ عربيّ: وصلُ الحروف واتجاهُها لا
 *    يُصنعان بتركيب بكسلات (نفسُ سببِ `og-card.html` في `logo_build.py`).
 *
 * 🪤 واللقطةُ تُمرَّر **مضمّنةً** (data: URI) لا بمسارِ ملفّ: متصفّحٌ بلا رأس
 *    يفتح `file://` ويمنع قراءةَ ملفّاتٍ أخرى منه (CORS على الأصل المحلّيّ)،
 *    فمسارٌ نسبيٌّ يُنتج صورةً **فارغة** بلا أيّ خطأ — وهو صنفُ العطل الذي
 *    يمرّ من فحص «الملفُّ موجود».
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'store', 'screenshots');
const OUT = path.join(ROOT, 'store', 'cards');
const TPL = path.join(__dirname, 'lib', 'store-card.html');

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/** خلفيّةُ البطاقة — أردوازيٌّ داكنٌ يُبرز اللقطةَ ولا ينافسها. */
const BG = '#0b1220';

/**
 * المقاساتُ المطلوبة — نفسُ أرقام `build-store-screenshots.js` حرفاً بحرف.
 * 🪤 وتُقرأ من هناك لا تُكتب مرّتين: رقمان في موضعين ينحرفان (قاعدةُ المشروع).
 */
const SIZES = (() => {
    const src = fs.readFileSync(path.join(__dirname, 'build-store-screenshots.js'), 'utf8');
    const out = {};
    for (const m of src.matchAll(/name:\s*'([\w.-]+)'[^}]*?px:\s*\[(\d+),\s*(\d+)\]/g)) {
        out[m[1]] = [Number(m[2]), Number(m[3])];
    }
    return out;
})();

/**
 * القصّةُ: أيُّ شاشةٍ أوّلاً، وبأيّ عنوان.
 * 🔴 وكلُّ عنوانٍ يصف **ما يُرى في تلك اللقطة بعينها** — عنوانٌ يَعِد بما لا
 *    تُظهره الشاشةُ سببُ رفضٍ عند أبل، وكذبٌ على من يُنزّل التطبيق.
 */
const STORY = [
    { slug: 'home',   title: 'خصوماتُ متاجرِ مدينتك في مكانٍ واحد', sub: 'تصفّح العروض القريبة منك واحجز قبل أن تنفد' },
    { slug: 'deals',  title: 'اعرف كم توفّر قبل أن تحجز',           sub: 'السعرُ قبل الخصم وبعده، والكمّيةُ المتبقّية' },
    { slug: 'nearby', title: 'شوف العروضَ حولك على الخريطة',        sub: 'أقربُ متجرٍ إليك، ومواعيدُ عمله' },
    { slug: 'deal',   title: 'احجز بضغطة، واستلم من المتجر',        sub: 'أو اطلب توصيلاً — والخيارُ لك' },
];

const args = process.argv.slice(2);
const checkOnly = args.includes('--check');

const exists = (p) => { try { return fs.statSync(p).size > 0; } catch { return false; } };

/** أبعادُ PNG من ترويسته — بلا مكتبة، فلا يعتمد الفحصُ على اعتقاد. */
const pngSize = (file) => {
    const b = fs.readFileSync(file).subarray(0, 33);
    if (b.readUInt32BE(0) !== 0x89504e47) return null;
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

// ── الفحص: كلُّ بطاقةٍ موجودةٌ وبمقاسها المُعلن ────────────────────────────
if (checkOnly) {
    let bad = 0, n = 0;
    for (const [size, px] of Object.entries(SIZES)) {
        for (const s of STORY) {
            const f = path.join(OUT, `${size}-${s.slug}.png`);
            if (!exists(f)) continue;          // غيرُ مبنيّةٍ بعد — ليست خطأ
            n++;
            const got = pngSize(f);
            if (!got || got[0] !== px[0] || got[1] !== px[1]) {
                console.error(`❌ ${path.basename(f)}: ${got ? got.join('×') : 'ليس PNG'} — والمطلوب ${px.join('×')}`);
                bad++;
            }
        }
    }
    if (bad) process.exit(1);
    console.log(n ? `✅ بطاقاتُ المتجر: ${n} بطاقةً، كلُّها بمقاسها المُعلن.`
                  : 'ℹ️ لا بطاقاتٍ مبنيّةً بعد — شغّل: node scripts/build-store-cards.js');
    process.exit(0);
}

if (!fs.existsSync(CHROME)) {
    console.error('❌ يحتاج Google Chrome (على جهاز ناصر فقط؛ البطاقاتُ تُحفظ في المستودع).');
    process.exit(1);
}

let made = 0, skipped = 0;
for (const [size, px] of Object.entries(SIZES)) {
    for (const s of STORY) {
        const raw = path.join(SRC, `${size}-${s.slug}.png`);
        if (!exists(raw)) { skipped++; continue; }

        const data = JSON.stringify({
            w: px[0], h: px[1], bg: BG, title: s.title, sub: s.sub,
            img: 'data:image/png;base64,' + fs.readFileSync(raw).toString('base64'),
        });

        // 🪤 صفحةٌ مؤقّتةٌ **بجانب القالب**: المسارات النسبيّة والخطوطُ تُحلّ
        //    من نفس المجلّد، ولا يُمرَّر شيءٌ في العنوان (اللقطةُ ملايينُ المحارف).
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-card-'));
        const page = path.join(path.dirname(TPL), `.card-tmp-${process.pid}.html`);
        fs.writeFileSync(page, fs.readFileSync(TPL, 'utf8').replace('/*DATA*/null', data));
        const dest = path.join(OUT, `${size}-${s.slug}.png`);
        const tmp = path.join(dir, 'o.png');
        try {
            execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars',
                '--force-device-scale-factor=1',
                `--window-size=${px[0]},${px[1]}`,
                '--virtual-time-budget=6000',
                '--screenshot=' + tmp,
                'file://' + page], { stdio: 'pipe' });
        } finally { try { fs.unlinkSync(page); } catch { /* ignore */ } }

        // 🔴 يُقاس المخرَجُ ولا يُفترض: `--window-size` ليست وعداً، والمقاسُ
        //    الخاطئ يُرفض عند الرفع بعد عشرين دقيقةً من البناء.
        const got = pngSize(tmp);
        if (!got || got[0] !== px[0] || got[1] !== px[1]) {
            console.error(`❌ ${size}-${s.slug}: خرجت ${got ? got.join('×') : '؟'} والمطلوب ${px.join('×')}`);
            process.exit(1);
        }
        fs.copyFileSync(tmp, dest);
        fs.rmSync(dir, { recursive: true, force: true });
        made++;
        console.log(`   ✓ ${size}-${s.slug}.png  ${px.join('×')}  ${(fs.statSync(dest).size / 1024).toFixed(0)} KB`);
    }
}
console.log(`\n✅ بطاقاتُ المتجر: ${made} بطاقة${skipped ? ` · ${skipped} بلا لقطةٍ خام` : ''} → store/cards/`);
