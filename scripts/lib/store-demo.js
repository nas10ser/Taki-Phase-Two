/**
 * store-demo.js — محتوى العرض التمثيليّ للقطات المتجر (v16.65)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **لماذا وُجد، ولماذا هو مُصمَّمٌ لا مصوَّر** (أمرُ ناصر، ٢ ديسمبر ٢٠٢٦):
 *    «أريد الصورَ احترافيّة… حسّن مظهرها بطريقةٍ احترافيّة كالمواقع العالميّة
 *    ولا تجعلها متداخلةً غيرَ مريحةٍ للعين. ودون تغييرٍ في الشكل، فقط المحتوى».
 *
 *    وقِيس المحتوى الحيُّ أوّلاً فكان غيرَ صالحٍ للمتجر: أسماءٌ مثل `Hbdd`
 *    و«كوووووووورة»، وصورٌ التُقطت للتجربة — حصىً، ومدرَّجُ ملعب، وغرفةٌ
 *    معتمة، وكرتونةٌ في زاوية. (فُحصت أكبرُ أربع صورٍ من ١٣٩ بورقةِ تماسٍ.)
 *
 * 🔴 **ولا تُختلق صورٌ فوتوغرافيّة.** صورةٌ تُوهم أنها لمنتجٍ بعينه وهي ليست
 *    كذلك خداعٌ للمشتري — وصنفٌ من الادّعاء يرفضه هذا المشروع في كلّ موضع.
 *    فالبديلُ **صورةٌ مُصمَّمة**: تدرّجٌ لونيٌّ هادئ + رمزُ الصنف كبيراً
 *    واضحاً. تُقرأ فوراً «هذه فئةُ المنتج» ولا تدّعي أنها تصويرٌ له.
 *
 * 🪤 ولا تُمسّ واجهةُ التطبيق: هذا **بيانٌ** يُحقن وقت الالتقاط وحده،
 *    والبطاقاتُ والألوانُ والتخطيطُ كما هي بالضبط.
 *
 * 🪤 والأسماءُ قصيرةٌ عمداً (≤ ١٦ محرفاً): بطاقتان في الصفّ، والاسمُ الأطولُ
 *    يُقصّ بثلاث نقاطٍ فيبدو ناقصاً — قِيس على «بوكس إفطار لشخصين» فقُصّ.
 *
 * 🪤 والألوانُ مختارةٌ لتهدأ العينُ عليها: تدرّجان متقاربان في كلّ صورة
 *    (لا تباينٌ صارخ)، وتشبّعٌ متوسّط. وشبكةُ بطاقتين في الصفّ تجعل أيَّ
 *    لونٍ صاخبٍ متداخلاً ومتعباً — وهو ما نهى عنه ناصرُ صراحةً.
 */

/**
 * ثمانيةُ عروضٍ تمثيليّة. الأسعارُ واقعيّةٌ لسوقٍ سعوديّ، والخصمُ معقولٌ
 * (لا «٩٠٪» التي لا يصدّقها أحد)، والأسماءُ كما يكتبها تاجرٌ حقيقيّ.
 * 🪤 والصنفُ `cat` يطابق `CATEGORIES` في `src/data/mock.ts` حرفاً بحرف،
 *    وإلّا ظهر العرضُ تحت فئةٍ لا توجد في المرشّحات. وقِيست المعرّفاتُ من
 *    الملفّ لا من الذاكرة — وكانت أربعةٌ منها خطأً في أوّل كتابة
 *    (`Restaurant`/`Perfume`/`BarberM`/`MenClothes` ولا وجودَ لها).
 */
const DEMO_DEALS = [
    { name: 'قهوة مختصّة',      cat: 'Cafe',        was: 18,  now: 12,  glyph: '☕️', a: '#1f3b5c', b: '#2d5a7b', qty: 40 , desc: "حبوبٌ محمّصةٌ طازجة، تُحضَّر أمامك. الكوبُ الواحد بسعر العرض — استلم من الفرع وادفع هناك." },
    { name: 'بوكس إفطار',      cat: 'Food',  was: 95,  now: 65,  glyph: '🍳', a: '#5c3a1f', b: '#7b5a2d', qty: 25 , desc: "بوكس إفطارٍ كامل لشخصين: بيضٌ وجبنٌ وخبزٌ طازج ومشروبٌ ساخن. يُجهَّز عند الطلب." },
    { name: 'عطر شرقي',          cat: 'Beauty',     was: 320, now: 199, glyph: '🧴', a: '#4a2d5c', b: '#6b4480', qty: 18 , desc: "عطرٌ شرقيٌّ بتركيزٍ عالٍ وثباتٍ طويل، عبوة ١٠٠ مل بعلبتها الأصليّة." },
    { name: 'سمّاعات لاسلكيّة',        cat: 'Electronics', was: 249, now: 169, glyph: '🎧', a: '#1f4c4a', b: '#2d6b68', qty: 30 , desc: "سمّاعاتٌ لاسلكيّةٌ بعلبةِ شحن، عزلُ ضجيجٍ ومكالماتٌ واضحة. ضمانُ الوكيل سنة." },
    { name: 'قص وتصفيف',       cat: 'MensSalon',     was: 70,  now: 45,  glyph: '💈', a: '#5c1f2d', b: '#7b2d40', qty: 22 , desc: "قصٌّ وتصفيفٌ لدى حلّاقٍ محترف، مع غسيلٍ وتجفيف. بالموعد أو بلا موعد." },
    { name: 'نظارة شمسيّة',  cat: 'Glasses',     was: 400, now: 260, glyph: '🕶', a: '#2d3a4a', b: '#44556b', qty: 15 , desc: "نظّارةٌ شمسيّةٌ بعدساتٍ مستقطِبة وحمايةٍ كاملةٍ من الأشعّة، مع جرابها وقطعةِ التنظيف." },
    { name: 'غسيل سيّارة',        cat: 'CarWash',     was: 60,  now: 39,  glyph: '🚗', a: '#1f3a5c', b: '#2d527b', qty: 50 , desc: "غسيلٌ خارجيٌّ وداخليٌّ كامل، مع تلميعِ الإطارات وتنظيفِ الزجاج. ينتهي خلال أقلّ من ساعة." },
    { name: 'تيشيرت قطن',      cat: 'Fashion_Men',  was: 120, now: 79,  glyph: '👕', a: '#3a4a2d', b: '#556b40', qty: 35 , desc: "تيشيرتٌ قطنٌ ١٠٠٪ بخاماتٍ مريحة، متوفّرٌ بعدّة مقاسات وألوان." },
];

/**
 * بنراتُ الواجهة التمثيليّة — **نسبةُ ٢٫٥:١** كما يفرضها
 * `.banner-slider-card` في `styles.css` (لا تُخمَّن: قُرئت من الملفّ).
 * 🔴 ولماذا وُجدت (بلاغُ ناصر، ٢ ديسمبر ٢٠٢٦): «لم تُغيّر صورةَ البنر».
 *    وكان محقّاً — `DEMO_JS` يُعيد رسمَ كلّ كائنٍ فيه `item_name`، والبنرُ
 *    شكلُه آخرُ تماماً (`image_url` + `title_ar`) فمرّ بلا مساس. فبقيت في
 *    أبرزِ موضعٍ على الشاشة **صورةُ تجربةٍ حقيقيّة**: فنجانٌ على رخام وعليه
 *    بقيّةُ كلمةٍ مقطوعة. وهي أوّلُ ما تقع عليه عينُ مراجعِ أبل.
 */
const DEMO_BANNERS = [
    { ar: 'خصوماتُ هذا الأسبوع', en: 'This week’s discounts',
      sub_ar: 'من متاجرِ مدينتك — احجز قبل أن تنفد', sub_en: 'From stores in your city — book before they run out',
      glyph: '🏷️', a: '#0f766e', b: '#134e4a' },
    { ar: 'مطاعمُ ومقاهٍ قريبة', en: 'Restaurants & cafés nearby',
      sub_ar: 'عروضٌ يوميّةٌ على بُعد دقائق', sub_en: 'Daily offers minutes away',
      glyph: '🍽️', a: '#7c2d12', b: '#4a1d0a' },
    { ar: 'جمال وعناية', en: 'Beauty & care',
      sub_ar: 'صالوناتٌ ومنتجاتٌ بأسعارِ عروض', sub_en: 'Salons and products at offer prices',
      glyph: '✨', a: '#4a2d5c', b: '#2e1b3a' },
];

/**
 * صفحةُ HTML لبنرٍ واحد — **بلا نصٍّ إطلاقاً**.
 * 🔴 وأوّلُ نسخةٍ كتبت العنوانَ داخل الصورة، فقِيس أنه يظهر **مرّتين**:
 *    `BannerSlider` يرسم `title_ar` فوق الصورة بنفسه، فاجتمع سطرانِ
 *    متطابقان أحدُهما فوق الآخر. ⇒ الصورةُ خلفيّةٌ مُصمَّمة، والنصُّ من
 *    التطبيق — وهذا هو الشكلُ الذي لم يتغيّر، والمحتوى وحده تغيّر.
 */
const bannerHtml = (b, w, h) => `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;padding:0;box-sizing:border-box}
body{width:${w}px;height:${h}px;overflow:hidden}
.c{width:${w}px;height:${h}px;position:relative;overflow:hidden;
   background:linear-gradient(115deg, ${b.a} 0%, ${b.b} 100%)}
/* أشكالٌ هندسيّةٌ خافتةٌ تمنع المستطيلَ من أن يبدو مسطّحاً، ولا تزاحم النصّ:
   كلُّها في النصف البعيد عن مكان العنوان. */
.c:before{content:'';position:absolute;border-radius:50%;
   width:${Math.round(h*1.15)}px;height:${Math.round(h*1.15)}px;
   left:${Math.round(w*0.60)}px;top:${-Math.round(h*0.30)}px;
   background:radial-gradient(circle, rgba(255,255,255,0.14), rgba(255,255,255,0) 70%)}
.c:after{content:'';position:absolute;border-radius:50%;
   width:${Math.round(h*0.55)}px;height:${Math.round(h*0.55)}px;
   left:${Math.round(w*0.80)}px;top:${Math.round(h*0.52)}px;
   background:radial-gradient(circle, rgba(255,255,255,0.10), rgba(255,255,255,0) 70%)}
.g{position:absolute;left:${Math.round(w*0.70)}px;top:50%;transform:translateY(-50%);
   font-size:${Math.round(h*0.52)}px;line-height:1;
   filter:drop-shadow(0 ${Math.round(h*0.02)}px ${Math.round(h*0.05)}px rgba(0,0,0,0.33))}
/* تعتيمٌ متدرّجٌ في الجهة التي يكتب فيها التطبيقُ عنوانَه — فيُقرأ النصُّ
   مهما كان لونُ التدرّج. */
.v{position:absolute;inset:0;
   background:linear-gradient(90deg, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0.12) 45%, rgba(0,0,0,0) 70%)}
</style></head><body><div class="c"><div class="g">${b.glyph}</div><div class="v"></div></div></body></html>`;

/** صفحةُ HTML لصورةِ منتجٍ واحدة — تُصوَّر بمتصفّحٍ بلا رأس. */
const imageHtml = (d, w, h) => `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;padding:0}
body{width:${w}px;height:${h}px;overflow:hidden}
.c{width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center;
   background:linear-gradient(145deg, ${d.a} 0%, ${d.b} 100%);position:relative}
/* وهجٌ خفيفٌ يمنع الخلفيّةَ من أن تبدو مسطّحةً ميّتة */
.c:after{content:'';position:absolute;inset:0;
   background:radial-gradient(circle at 32% 26%, rgba(255,255,255,0.16), transparent 58%)}
.g{font-size:${Math.round(h * 0.42)}px;line-height:1;filter:drop-shadow(0 ${Math.round(h*0.02)}px ${Math.round(h*0.04)}px rgba(0,0,0,0.33));position:relative;z-index:1}
</style></head><body><div class="c"><div class="g">${d.glyph}</div></div></body></html>`;

module.exports = { DEMO_DEALS, imageHtml, DEMO_BANNERS, bannerHtml };
