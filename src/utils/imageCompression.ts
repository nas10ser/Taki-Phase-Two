// Client-side image compression.
//
// Why this exists: modern phone photos are 3–8 MB. Uploading them raw to
// Supabase storage from a Saudi mobile connection took up to ~10 s each.
// Downscaling to a sane web size (≤1600 px, JPEG ~0.82) shrinks a typical
// 4 MB photo to ~200–350 KB, so the same upload finishes in ~1 s.
//
// This runs on EVERY upload path (camera, gallery, crop-applied,
// crop-skipped, decode-fail) because it is wired into storageService —
// it is the single chokepoint, so no path can bypass it.
//
// Fail-open by contract: any decode/encode failure returns the ORIGINAL
// File untouched. Compression must never block a seller from uploading.

type CompressOptions = {
    maxDim?: number;        // longest-side cap in px
    quality?: number;       // JPEG quality 0..1
    skipUnderBytes?: number; // already-small JPEGs are passed through as-is
    /**
     * أقلّ **عرض** مضمون للناتج (v14.73c). `maxDim` يقيّد الضلع **الأطول**،
     * وكلّ مستهلك في التطبيق يستهلك **العرض** (أو الضلع القصير داخل مربّعٍ
     * بـ`objectFit:cover`). فصورة جوالٍ عمودية ٩:١٦ عند `maxDim=600` تخرج
     * ٣٣٧×٦٠٠ — والبطاقة تعرضها بعرض ١٨٠ نقطة = ٥٤٠ بكسل على 3x، فتُمدَّد
     * ٣٣٧ إلى ٥٤٠ فتظهر ضبابية. هذا سببُ «الصور غير واضحة» للصور العمودية،
     * ولا علاقة لـ`quality` به.
     * 🪤 ولا يُكبَّر مصدرٌ صغير أبداً: `Math.min(1, …)` الخارجي يمنع ذلك.
     */
    minWidth?: number;
    /** مستندٌ يُراجَع (v17.55): يُرفع كما رسمناه ولو ثقل، بلا موضع التصوير ولا مقاسٍ هائلٍ في ملفٍّ صغير. وما لا يُرسم يعود كما هو كغيره (v17.56). */
    redraw?: boolean;
};
type Preset = Required<Omit<CompressOptions, 'redraw'>>;

// v13.32 — نسختان لكل صورة (طلب ناصر بعد قياس النقل الفعلي):
//
//  • النسخة الكاملة (هذه) — لصفحة المنتج وعارض التكبير. رُفعت جودتها عن v13.31
//    (١٤٠٠ بكسل / ٠.٨٢ بدل ١٢٠٠ / ٠.٧٥) لأن البطاقات لم تعد تُنزّلها، فصار
//    بالإمكان إعطاء أوضح صورة حيث ينظر المشتري فعلاً.
//  • النسخة المصغّرة (THUMB أدناه) — للبطاقات والقوائم.
//
// القياس الذي دفع هذا: صور الإنتاج كان متوسطها ٨٣٨ كيلوبايت وأكبرها ٥.٤
// ميجابايت، فصفحة ٣٠ منتجاً تُنزّل ~٢٤ ميجابايت على شبكة الجوال — بينما بطاقة
// المنتج تعرض الصورة بعرض ~١٨٠ نقطة فقط.
const DEFAULTS: Preset = {
    maxDim: 1400,
    quality: 0.82,
    skipUnderBytes: 150 * 1024,
    // الملفّ الكامل لا يُعرض في قائمة أبداً (البطاقات على المصغّرة) — فيبقى
    // على قياس v13.32 بلا ضمان عرضٍ يضاعف وزنه بلا شاشةٍ تطلبه.
    minWidth: 0,
};

// ٦٠٠ بكسل: البطاقة تُرسم بعرض ~١٨٠ نقطة، وحتى على شاشة آيفون برو (3x) تحتاج
// ٥٤٠ بكسل — فـ٦٠٠ أوضح مما تستطيع الشاشة إظهاره. الناتج ~٤٠–٦٠ كيلوبايت.
export const THUMB: Preset = {
    maxDim: 600,
    // v14.73c — البطاقة تعرضها بعرض ~١٨٠ نقطة = ٥٤٠ بكسل على 3x، ويقصّها
    // `objectFit:cover`. فالعرض هو ما يُرى لا الضلع الأطول.
    minWidth: 540,
    quality: 0.72,
    skipUnderBytes: 0,   // المصغّرة تُنتَج دائماً — لا تمرير
};

// v15.71 — توأمُ الهيرو `<الاسم>_h.jpg`: صفحةُ تفاصيل العرض تعرض الصورةَ
// بعرض الشاشة كاملاً، فالمصغّرةُ (٦٠٠) لا تكفيها والأصلُ إسرافٌ فاحش (قِيس:
// ٢٨٠١ ك.ب لصورةٍ تُعرض على ٣٩٠ بكسلاً).
// 🔴 ولماذا **ملفٌّ ثابتٌ** لا تحويلٌ آنيّ: قِيس أن محوّلَ الخادم **لا يخزّن
//    شيئاً** (بارد ≈ متكرّر) ويكلّف `x-kong-upstream-latency: 412` م.ث لكلّ
//    طلب — أي سقفُ ~٢٫٤ مشاهدةٍ في الثانية على نواةٍ واحدة. فالتحويلُ
//    الآنيُّ ينقل الحملَ من النطاق إلى المعالج ولا يُزيله، وهو أسوأُ على
//    خادمٍ بنواةٍ واحدة. والملفُّ الثابتُ يُخدَم بصفر معالجة.
// و١٠٨٠ بكسلاً: أعرضُ شاشةِ جوّالٍ شائعة (٤٣٠ نقطة × ٢٫٥) — والناتجُ ~٩٠ ك.ب.
export const HERO: Preset = {
    maxDim: 1080,
    minWidth: 1080,
    quality: 0.78,
    skipUnderBytes: 0,   // يُنتَج دائماً — لا تمرير
};

// v13.33 — البنر: يُعرض بعرض الشاشة كاملاً (١٢٠٠×٦٠٠ من محرّر البنر) فلا تصلح
// له المصغّرة إطلاقاً — تُخطّى بـthumb:false. قياس فعلي بمحرّك المتصفح على بنر
// إنتاج حقيقي: الأصل ٢٣٦ كيلوبايت ← ٠.٧٢ يعطي ٨٨ و٠.٧٨ يعطي ١٠٢. اخترنا ٠.٧٨:
// الفرق ١٤ كيلوبايت فقط، والبنر أول ما تقع عليه العين فلا نساوم على وضوحه.
export const BANNER: Preset = {
    maxDim: 1200,
    quality: 0.78,
    skipUnderBytes: 100 * 1024,
    minWidth: 0,   // البنر عريضٌ بطبعه فالضلع الأطول هو عرضه أصلاً
};

// شعار المتجر.
//
// 🔴 v14.73 (بلاغ ناصر: «الصور مضغوطة غير واضحة») — الرقم القديم ٤٠٠ بكسل بُني
// على تعليقٍ يقول «يُعرض في دائرة قطرها ٦٤ نقطة». قِيس فلم يكن ذلك صحيحاً:
//   • صفحة المتجر تعرضه في مربّع **١٠٠ نقطة** (StoreDetails.tsx) = ٣٠٠ بكسل
//     على شاشة 3x — و`objectFit:cover` يقصّ، فالمتاح أقلّ من ٣٠٠ لأي صورة
//     غير مربّعة.
//   • وصار منذ v14.72d/e يُرسل **صورةً كاملة** في بطاقة المتجر داخل تيليجرام
//     وواتساب، وهناك تُعرض بعرض الفقاعة (٨٠٠–١٢٨٠ بكسل) — فأربعمئة بكسل
//     تُمدَّد فتظهر ضبابية.
// القياس على جدة: الشعاران المرفوعان ٢١ سبتمبر خرجا **٢٠ و٣٤ كيلوبايت**.
// الرقم الجديد يُمليه أكبر مستهلك (فقاعة المحادثة) لا أصغرهم:
// ٨٠٠ بكسل بجودة ٠٫٨٥ ⇒ نحو ٨٠–١٥٠ كيلوبايت لصورةٍ **واحدة لكل متجر**
// تُحمَّل مرّة وتُخزَّن سنةً (`cacheControl: 31536000`). لا أثر على وزن
// الصفحات: الشعار ليس في البطاقات ولا في القوائم.
export const AVATAR: Preset = {
    maxDim: 800,
    quality: 0.85,
    skipUnderBytes: 40 * 1024,
    // شعارٌ من صورة جوال عمودية كان يخرج ٤٥٠ بكسل عرضاً عند maxDim=800،
    // والمربّع في صفحة المتجر يقصّ بالعرض، وفقاعة المحادثة تعرضه أوسع.
    minWidth: 640,
};

// Decode a File to something canvas-drawable. Prefer createImageBitmap
// (off-main-thread, honours EXIF orientation via the options bag on
// modern Safari/Chrome). Fall back to an <img> for older engines.
const decode = async (
    file: File,
): Promise<{ draw: CanvasImageSource; w: number; h: number; cleanup: () => void }> => {
    if (typeof createImageBitmap === 'function') {
        try {
            const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
            return { draw: bmp, w: bmp.width, h: bmp.height, cleanup: () => bmp.close() };
        } catch {
            /* fall through to the <img> path */
        }
    }
    const url = URL.createObjectURL(file);
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('decode_failed'));
            el.src = url;
        });
        return {
            draw: img,
            w: img.naturalWidth,
            h: img.naturalHeight,
            cleanup: () => URL.revokeObjectURL(url),
        };
    } catch (e) {
        URL.revokeObjectURL(url);
        throw e;
    }
};

export const compressImage = async (
    file: File,
    opts: CompressOptions = {},
): Promise<File> => {
    const { maxDim, quality, skipUnderBytes, minWidth, redraw = false } = { ...DEFAULTS, ...opts };

    // Non-images (shouldn't reach here, but be safe) and already-small
    // JPEGs are passed through untouched — re-encoding a small JPEG only
    // adds generation-loss artefacts for no bandwidth win.
    if (!file.type.startsWith('image/')) return file;
    // 🔴 v16.60 (أمرُ ناصر: بانراتٌ متحرّكة) — GIF يمرّ **كما هو**.
    //    الضاغطُ يرسم على لوحةٍ ثمّ `toBlob(…,'image/jpeg')`، واللوحةُ تحمل
    //    **إطاراً واحداً** — فكلُّ GIF متحرّكٍ كان يخرج صورةً ساكنة، بلا أيّ
    //    خطأ ولا رسالة. والمستودعُ يقبل `image/gif` أصلاً (قِيس على جدّة:
    //    `{image/jpeg,image/png,image/webp,image/gif}`)، وسقفُه ٤ م.ب يفرضه
    //    `storageService` بعد هذا السطر — فالكبيرُ يُرفض برسالةٍ تقول السبب.
    // 🪤 ولا يُقصّ GIF في أداة القصّ كذلك (نفسُ اللوحة، نفسُ الإطار الواحد).
    //    وصورةُ السجلّ وحدها تُرسم (`redraw`): المستودعُ لا يقبل GIF، والورقةُ لا تتحرّك (v17.56).
    if (file.type === 'image/gif' && !redraw) return file;
    if (
        skipUnderBytes > 0 &&
        (file.type === 'image/jpeg' || file.type === 'image/webp') &&
        file.size <= skipUnderBytes
    ) {
        return file;
    }

    let handle: Awaited<ReturnType<typeof decode>> | null = null;
    try {
        handle = await decode(file);
        const { draw, w, h } = handle;
        if (!w || !h) throw new Error('decode_failed');

        // الضلع الأطول مقيَّدٌ بـ`maxDim`، والعرض مضمونٌ بـ`minWidth` — وأيّهما
        // طلب تكبيراً فوق المصدر ألغاه `Math.min(1, …)` الخارجي.
        const scale = Math.min(1, Math.max(
            maxDim / Math.max(w, h),
            minWidth > 0 ? minWidth / w : 0,
        ));
        const outW = Math.max(1, Math.round(w * scale));
        const outH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return file;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        // 🔴 v14.73c — أرضيةٌ بيضاء **قبل** الرسم. اللوحة تبدأ شفّافةً، وJPEG
        // لا يحمل قناة شفافية — فشعار PNG بخلفيةٍ شفّافة (وهو الشكل الشائع
        // للشعارات) كان يخرج على **مربّعٍ أسود**. لا علاقة لـ`quality` بذلك:
        // الصورة سليمة والخلفية هي التي انقلبت.
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
        ctx.drawImage(draw, 0, 0, outW, outH);

        const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/jpeg', quality),
        );
        if (!blob || blob.size === 0) throw new Error('decode_failed');

        // If the "compressed" result is somehow larger than the source
        // (tiny images, already-optimised PNG screenshots), keep the
        // original — never make an upload heavier than it started.
        if (blob.size >= file.size && !redraw) return file;

        const base = file.name.replace(/\.[^./\\]+$/, '') || 'image';
        return new File([blob], `${base}.jpg`, {
            type: 'image/jpeg',
            lastModified: Date.now(),
        });
    } catch {
        return file;
    } finally {
        handle?.cleanup();
    }
};
