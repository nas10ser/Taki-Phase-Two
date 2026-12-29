import { CONFIG } from '../config';
import { supabase } from './supabaseClient';
import { logger } from '../utils/logger';
import { compressImage, THUMB, HERO } from '../utils/imageCompression';
import { markThumbed } from '../utils/thumb';
import { lsGet, lsSet, lsRemove, lsClear, lsGetJson } from '../utils/safeStorage';
import { retryPhotoLabels, type ConfirmLabels } from '../utils/confirmLabels';
import { uploadQuotaReached, uploadQuotaText } from '../utils/attachments';

/**
 * سقف الرفع وصيغه — v14.71.
 * ٤ ميجابايت هو سقف مستودع `deals` على الخادم نفسه، فالفحص هنا يمنع رحلةً
 * فاشلة ويقول السبب بدل خطأٍ عامّ من القاعدة. والصيغ هي ما تقبله سياسة
 * الكتابة فعلاً (فُحصت على جدة) — لا ما يقبله المستودع وحده.
 */
/** سقف مستودع `deals` على الخادم — يُقاس على الملف **بعد** الضغط. */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
/**
 * سقفٌ خام سخيّ قبل الضغط: صورة الجوال اليوم ٦–١٢ ميجابايت وتخرج من الضاغط
 * بمئات الكيلوبايتات. 🔴 v14.72c — قياسُ الخام بسقف المستودع كان **انحداراً**
 * يرفض صورة هاتفٍ عادية في **كل** مسارات الرفع (منتجات · بنرات · مسابقات ·
 * شعار)، لا في الشعار وحده. السقف الخام يمنع الملفّ السخيف وحده.
 */
const MAX_RAW_BYTES = 25 * 1024 * 1024;
/**
 * ما يقبله المستودع فعلاً على الخادم: `{image/jpeg,image/png,image/webp,image/gif}`
 * — **بلا heic/heif**. ولذلك يُفحص النوع **بعد** الضغط: الضاغط يُخرج JPEG دائماً
 * حين ينجح، فصورة آيفون تمرّ؛ وحين يفشل فكّ الترميز يرتدّ إلى الملفّ الخام
 * (fail-open بالتصميم) فيبقى HEIC — وهذه هي الحالة التي يجب أن تُرفض هنا
 * برسالةٍ مفهومة بدل خطأ سياسةٍ مبهم من القاعدة.
 */
const OK_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

/**
 * سببُ فشل الرفع، مصوغاً للمستخدم — **مصدرٌ واحد** (v16.44).
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر (١٩ نوفمبر): «عند إضافة بنر ومحاولة رفع صورة أو تصوير صورة
 *    ورفعها لا يعمل ويفشل في الرفع» — والرسالةُ التي رآها: «تأكد من الإنترنت».
 *
 * 🔴 **والرسالةُ كانت تكذب.** الرفضُ يقع في ثلاثة مواضع مختلفة، اثنان منها
 *    **محلّيّان بالكامل ولا علاقة للشبكة بهما**:
 *      · `too_big`  — أكبرُ من سقف المستودع (٤ م.ب) بعد الضغط.
 *      · `bad_type` — صيغةٌ لا يقبلها المستودع (`{jpeg,png,webp,gif}` — ولا
 *                     heic/heif؛ وهو الفخُّ المسجَّل في v14.71 عند آيفون).
 *      · `nsfw`     — رفضها فلتر المحتوى.
 *    ومع ذلك كان ثلاثةٌ من أربعة مسارات رفعٍ تطبع «تأكد من الإنترنت» لكلّ
 *    ما ليس `nsfw` — فيذهب المستخدم يفحص شبكتَه وهي سليمة، ولا يعرف أبداً
 *    أن الملفّ نفسَه هو المرفوض. (`StoreDetails` وحدها كانت تقول الصواب
 *    منذ v14.71 — وهذه هي نسختُها مُخرَجةً إلى مصدرٍ واحد لا نسخةً رابعة.)
 */
export const uploadFailureMessage = (isRTL = true): string => {
    switch (storageService.lastBlockReason) {
        case 'too_big':
            return isRTL ? 'الصورة أكبر من ٤ ميجابايت — اختر صورة أصغر أو أعد قصّها.'
                         : 'The image is larger than 4 MB — pick a smaller one.';
        case 'bad_type':
            return isRTL ? 'صيغة الصورة غير مدعومة — استعمل JPG أو PNG أو WebP.'
                         : 'Unsupported image format — use JPG, PNG or WebP.';
        case 'timeout':
            return isRTL ? 'استغرق الرفع وقتاً طويلاً — جرّب صورة أصغر، أو أطفئ «وضع الطاقة المنخفضة» وأعد المحاولة.'
                         : 'The upload took too long — try a smaller image, or turn off Low Power Mode and retry.';
        case 'quota':
            return uploadQuotaText(isRTL);
        case 'nsfw':
            return isRTL ? 'رفض فلتر المحتوى هذه الصورة.'
                         : 'The content filter rejected this image.';
        default:
            return isRTL ? 'تحقّق من اتصالك ثم أعد المحاولة.'
                         : 'Check your connection and try again.';
    }
};

/**
 * v17.42 — رفعُ صورةِ منتجٍ يُسأل صاحبُها عن إعادته حين يكون السببُ الاتصال. وما رفضه الفحصُ
 * (حجمٌ أو صيغةٌ أو محتوى أو نصيبٌ امتلأ) لا تُصلحه إعادة: يعود `null` والسببُ في `lastBlockReason`.
 */
export const uploadPhotoAsking = async (
    file: File, isRTL: boolean, ask: (question: string, labels: ConfirmLabels) => Promise<boolean>,
): Promise<string | null> => {
    for (;;) {
        const url = await storageService.uploadImage(file);
        if (url) return url;
        const why = storageService.lastBlockReason;
        if (why !== null && why !== 'timeout') return null;
        if (!await ask(isRTL
            ? `⚠️ لم تُرفع الصورة.\n${uploadFailureMessage(true)}\n\nهل نحاول رفعها مرّةً أخرى؟`
            : `⚠️ The photo was not uploaded.\n${uploadFailureMessage(false)}\n\nTry uploading it again?`, retryPhotoLabels(isRTL))) return null;
    }
};

export const storageService = {
    /**
     * v12.31 — سبب رفض آخر رفع (null = لا رفض). تقرؤه نقاط الاستدعاء لعرض
     * رسالة «محتوى غير لائق» بدل «فشل الرفع» العامة عندما يحجب فلتر الصور
     * الإباحية (moderationService) الصورة.
     */
    lastBlockReason: null as 'nsfw' | 'too_big' | 'bad_type' | 'timeout' | 'quota' | null,

    get: <T>(key: keyof typeof CONFIG.STORAGE_KEYS): T | null => {
        return lsGetJson<T>(CONFIG.STORAGE_KEYS[key]);
    },

    set: <T>(key: keyof typeof CONFIG.STORAGE_KEYS, value: T): void => {
        lsSet(CONFIG.STORAGE_KEYS[key], JSON.stringify(value));
    },

    remove: (key: keyof typeof CONFIG.STORAGE_KEYS): void => {
        lsRemove(CONFIG.STORAGE_KEYS[key]);
    },

    // Sensitive Data Handling (Obfuscation as a placeholder for real Encryption)
    getSecure: <T>(key: keyof typeof CONFIG.STORAGE_KEYS): T | null => {
        const stored = lsGet(CONFIG.STORAGE_KEYS[key]);
        if (!stored) return null;
        try {
            const decoded = atob(stored);
            return JSON.parse(decoded) as T;
        } catch {
            return null;
        }
    },

    setSecure: <T>(key: keyof typeof CONFIG.STORAGE_KEYS, value: T): void => {
        const encoded = btoa(JSON.stringify(value));
        lsSet(CONFIG.STORAGE_KEYS[key], encoded);
    },

    clear: (): void => {
        lsClear();
    },

    /**
     * v17.42 — صورةٌ محفوظةٌ نصّاً (`data:`) داخل عرضٍ من نسخةٍ سابقة ⇒ تُرفع وتعود رابطاً. وما تعذّر رفعُه يبقى كما هو:
     * الخادمُ يقبل المحفوظَ من قبل، ويرفض ما زاد عليه بجملةٍ تقول ما يُفعل (P0040).
     */
    uploadInlineImages: async (images: string[]): Promise<string[]> => {
        const out: string[] = [];
        for (const src of images) {
            const m = /^data:(image\/[a-z.+-]+);base64,(.+)$/is.exec(src);
            let url: string | null = null;
            if (m) {
                try {
                    const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
                    url = await storageService.uploadImage(new File([bytes], 'photo.jpg', { type: m[1] }));
                } catch { /* نصٌّ لا يُفكّ: يبقى كما هو */ }
            }
            out.push(url || src);
        }
        return out;
    },

    /**
     * v13.33 — لكل نوع صورة مقاسه (طلب ناصر: «والبنرات لا تنساها»):
     *   • منتج  (الافتراضي) — كاملة ١٤٠٠ + مصغّرة ٦٠٠ للبطاقات
     *   • بنر   `BANNER`    — عريض بلا مصغّرة (لا يُعرض صغيراً أبداً)
     *   • شعار متجر `AVATAR` — يُعرض بقطر ٦٤ نقطة فقط، فـ٤٠٠ بكسل تكفيه بسخاء
     * كان الجميع يُرفع بمقاس المنتج نفسه، فشعار المتجر (دائرة ٦٤ نقطة) كان
     * يُنزَّل بحجم صورة منتج كاملة على كل فتح للصفحة.
     */
    uploadImage: async (
        rawFile: File,
        opts?: { compress?: Partial<{ maxDim: number; quality: number; skipUnderBytes: number }>; thumb?: boolean },
    ): Promise<string | null> => {
        try {
            storageService.lastBlockReason = null;
            // 🪤 v14.71 — فحصُ الحجم والصيغة **قبل** كل شيء. لم يكن هنا أيّ فحص:
            // `accept="image/*"` على حقل الملف تلميحٌ للمتصفّح لا قيد، والضاغط
            // fail-open بالتصميم (`catch { return file }`) فصورة HEIC لا يفكّها
            // المتصفّح تُرفع **خاماً**، فيرفضها سقف المستودع (٤ ميجابايت) بخطأ
            // عامّ ⇒ `null` ⇒ ورسالةُ فشلٍ لا تقول السبب. (`chatAttachments`
            // كانت تفعل الصواب منذ v14.27 — هذا هو نفس النمط، لا نمطٌ ثانٍ.)
            if (rawFile.size > MAX_RAW_BYTES) {
                storageService.lastBlockReason = 'too_big';
                logger.warn(`🚫 upload rejected (raw): ${Math.round(rawFile.size / 1024 / 1024)}MB > 25MB`);
                return null;
            }
            // v12.31 — فحص الصور الإباحية قبل الرفع (NSFWJS داخل المتصفح).
            // نقطة اختناق واحدة = كل مسارات الرفع (منتجات/بنرات/مسابقات)
            // مفحوصة تلقائياً. الفحص fail-open فلا يعطّل الرفع أبداً.
            try {
                const { moderationService } = await import('./moderationService');
                const verdict = await moderationService.checkImage(rawFile);
                if (!verdict.ok) {
                    storageService.lastBlockReason = 'nsfw';
                    moderationService.reportBlockedUpload(rawFile.name, verdict);
                    logger.warn(`🚫 upload blocked by NSFW filter: ${verdict.label} ${Math.round((verdict.score || 0) * 100)}%`);
                    return null;
                }
            } catch { /* الفلتر لا يمنع الرفع عند أي عطل */ }

            // Single chokepoint: every upload path (camera, gallery,
            // crop-applied, crop-skipped, decode-fail) flows through here,
            // so compressing here guarantees no raw multi-MB photo ever
            // hits the network. This is the fix for the ~10s/image uploads.
            const file = await compressImage(rawFile, opts?.compress);
            // v13.32 — نسخة مصغّرة إضافية للبطاقات والقوائم. تُرفع باسم
            // `<الاسم>_t.jpg` بجوار الأصل، وتقرؤها الواجهة عبر thumbUrl()
            // التي ترتدّ للأصل تلقائياً لو لم توجد (صور ما قبل هذا الإصدار).
            // البنرات والشعارات لا تحتاجها (تُعرض بمقاس واحد) فتُخطّى.
            // 🪤 الفحص الحاسم هنا لا قبل الضغط: المستودع يقيس الملفّ المرسَل،
            // والضاغط قد يرتدّ إلى الخام عند فشل فكّ الترميز (HEIC مثلاً).
            if (file.size > MAX_UPLOAD_BYTES) {
                storageService.lastBlockReason = 'too_big';
                logger.warn(`🚫 upload rejected: ${Math.round(file.size / 1024 / 1024)}MB بعد الضغط > 4MB`);
                return null;
            }
            if (file.type && !OK_UPLOAD_TYPES.includes(file.type)) {
                storageService.lastBlockReason = 'bad_type';
                logger.warn(`🚫 upload rejected: نوع غير مقبول في المستودع ${file.type}`);
                return null;
            }
            const wantThumb = opts?.thumb !== false;
            const thumb = wantThumb ? await compressImage(rawFile, THUMB) : null;
            // توأمُ الهيرو — بنفس شرط المصغّرة: ما لا مصغّرةَ له لا هيروَ له
            // (بانرٌ أو صورةُ محادثة)، وما له كلتاهما يُنتجهما معاً فلا تنشأ
            // صورةٌ موسومةٌ `t=1` بلا `_h.jpg` بجوارها.
            const hero = wantThumb ? await compressImage(rawFile, HERO) : null;
            // v14.57 — 🔴 كانت الصور تُرفع في **جذر المستودع** بلا مجلّد، وسياسة
            // الكتابة لا تفحص إلا امتداد الاسم: `bucket_id='deals' AND name LIKE
            // '%.jpg'`. أي أن **أي مستخدم موثَّق** — ولو مشترياً لا متجر له —
            // يرفع ما يشاء بأي اسم وبأي عدد، بما فيه أسماءٌ تبدو ملفّات تاجرٍ آخر.
            // الآن لكل مستخدم مجلّده باسم معرّفه، والسياسة تفرضه في القاعدة.
            const { data: authData } = await supabase.auth.getUser();
            const uid = authData?.user?.id;
            if (!uid) throw new Error('AUTH_REQUIRED');
            const stem = `${uid}/${Date.now()}_${Math.random().toString(36).substring(2)}`;
            const fileName = `${stem}.jpg`;
            logger.info(`📸 Uploading image: ${Math.round(rawFile.size/1024)}KB → ${Math.round(file.size/1024)}KB${thumb ? ` (مصغّرة ${Math.round(thumb.size/1024)}KB)` : ''}`);

            // Create a timeout promise
            // 🔴 v16.44 — ٣٠ ثانيةً بدل ١٢ (بلاغُ ناصر ١٩ نوفمبر: «لا يعمل
            //    ويفشل في الرفع»). واثنتا عشرة ثانيةً كافيةٌ على شبكةٍ سليمة
            //    وغيرُ كافيةٍ حيث يقع البلاغُ فعلاً: جوّالٌ في **وضع الطاقة
            //    المنخفضة** (بطّاريةُ لقطته ٣٪ — وiOS يُقلّص فيه عملَ الشبكة
            //    والمعالج معاً) ومعه فحصُ المحتوى بـTensorFlow قبل الرفع.
            //    ⇒ فشلٌ بسبب جهازٍ مُقيَّد كان يُقرأ «الموقع لا يعمل».
            // 🪤 والسببُ يُسمّى: كان الانتهاءُ يسقط في `catch` العامّ فيُعيد
            //    `null` بلا سبب، فتُطبع رسالةُ الشبكة العامّة على **كلّ** فشل.
            const timeoutPromise = new Promise<null>((_, reject) =>
                setTimeout(() => reject(new Error('UPLOAD_TIMEOUT')), 30000)
            );

            // v13.71 — نتيجة رفع المصغّرة (نجاح/فشل). الرابط لا يُوسَم بعلامة
            // المصغّرة إلا إذا تأكّد وصولها فعلاً — انظر thumb.ts.
            let thumbUploaded: Promise<boolean> | null = null;

            const uploadPromise = (async () => {
                const { data: uploadData, error: uploadError } = await supabase.storage
                    .from('deals')
                    .upload(fileName, file, {
                        // v13.32 — سنة كاملة بدل ساعة: اسم الملف فريد ولا يُعاد
                        // استخدامه أبداً، فتخزين المتصفح والوسيط له آمن تماماً —
                        // والزائر العائد لا يُعيد تنزيل صورة رآها.
                        cacheControl: '31536000',
                        upsert: false
                    });

                if (uploadError) throw uploadError;

                // المصغّرة: رفعها لا يُعطّل المنتج أبداً — لو فشلت يبقى الرابط
                // بلا علامة `?t=1` فتعرض الواجهةُ الأصلَ مباشرة (بلا طلب فاشل).
                if (hero) {
                    // 🪤 ولا يُنتظَر: فشلُ الهيرو لا يمنع العرضَ من الظهور —
                    //    `heroUrl` يرتدّ إلى المحوّل ثمّ إلى الأصل. والانتظارُ
                    //    له كان سيُبطئ كلَّ رفعٍ لأجل ملفٍّ له بديلان.
                    void supabase.storage.from('deals')
                        .upload(`${stem}_h.jpg`, hero, { cacheControl: '31536000', upsert: false })
                        .then(({ error }) => { if (error) logger.warn('hero upload failed:', error.message); });
                }
                if (thumb) {
                    thumbUploaded = supabase.storage.from('deals')
                        .upload(`${stem}_t.jpg`, thumb, { cacheControl: '31536000', upsert: false })
                        .then(({ error }) => {
                            if (error) logger.warn('thumb upload failed:', error.message);
                            return !error;
                        })
                        .catch(() => false);
                }

                const { data } = supabase.storage.from('deals').getPublicUrl(fileName);
                return data.publicUrl;
            })();

            // Race the upload against the timeout
            let result = await Promise.race([uploadPromise, timeoutPromise]);

            // v13.71 — الوسم يقع **بعد** تأكيد وصول المصغّرة، وخارج سباق المهلة
            // أعلاه حتى لا يتحوّل تأخّر مصغّرة إلى فشل رفعٍ نجح فعلاً. مهلة ٥
            // ثوانٍ للتأكيد: لو تأخّرت أو فشلت نُبقي الرابط بلا علامة فتُعرض
            // الصورة الأصلية — لا صورة ناقصة ولا طلب فاشل في الحالتين.
            if (result && thumbUploaded) {
                const ok = await Promise.race([
                    thumbUploaded,
                    new Promise<boolean>(r => setTimeout(() => r(false), 5000)),
                ]);
                if (ok) result = markThumbed(result);
            }

            if (result) {
                logger.info('✅ Image uploaded successfully:', result);
            }
            return result;
        } catch (error: any) {
            console.error('❌ Failed to upload image to Supabase:', error.message || error);
            // v16.44 — يُسمّى السبب: «انتهت المهلة» غير «تعذّر الاتصال»، و
            // المستخدمُ يفعل شيئاً مختلفاً في كلٍّ منهما.
            if (String(error?.message || '') === 'UPLOAD_TIMEOUT') {
                storageService.lastBlockReason = 'timeout';
            } else if (uploadQuotaReached(error)) {
                storageService.lastBlockReason = 'quota';
            }
            // Fallback: we return null, the UI will handle local preview (Base64)
            return null; 
        }
    }
};
