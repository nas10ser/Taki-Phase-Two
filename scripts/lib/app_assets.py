#!/usr/bin/env python3
"""مصادرُ أصولِ تطبيقَي المتجرين — يُنادى من scripts/build-app-assets.js.

يُنتج **المصادرَ** الخمسة التي تقرؤها `@capacitor/assets` فتولّد منها عشراتِ
المقاسات لآيفون وآيباد وكلّ كثافات أندرويد.

🪤 ولماذا خمسةٌ لا واحد: الأيقونةُ على آيفون **مربّعةٌ مُصمتة** يقصّها النظام
   بحوافّه هو؛ وأيقونةُ أندرويد **تكيّفيّة** من طبقتين (أمامٌ شفّافٌ وخلفيّة)
   يقصّهما المشغّلُ بأشكالٍ مختلفة (دائرة · مربّع · معيّن)؛ وشاشةُ البدء
   مربّعةٌ ضخمةٌ تُقصّ من الوسط لأيّ نسبةِ شاشة.

🔴 ومساحةُ الأمان في الطبقة الأمامية ليست رأياً: أندرويد يقصّ خارج دائرةٍ
   قطرُها ٧٢٪ من الضلع في أسوأ الحالات، فالرسمةُ عند ٠٫٥٥ من الضلع تنجو من
   كلّ الأشكال. وأكبرُ منها يقطع رأسَ الرجل أو جوّالَه (قِيس في v15.25).
"""
import os, subprocess, sys, tempfile
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import img
from logo_build import resize, place, BRAND_BG, DARK_BG

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SRC  = os.path.join(ROOT, 'branding', 'taki-logo-master.png')
OUT  = os.path.join(ROOT, 'assets')

made = []

def emit(rel, arr, drop_alpha=False):
    p = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    img.write_png(p, arr[:, :, :3] if drop_alpha else arr)
    with open(p, 'rb') as f:
        ct = f.read(26)[25]
    made.append((rel, arr.shape[1], arr.shape[0], ct, os.path.getsize(p)))

def unsharp(arr, amount=0.6):
    """قناعُ حِدّةٍ خفيف — يُعيد للرسمة حِدّةَ حوافِّها بعد التصغير.

    🔴 أمرُ ناصر (٢ ديسمبر ٢٠٢٦): «أريد اللوقو واضحاً جدّاً وفائقَ الدقّة».
       و**١٠٢٤×١٠٢٤ هو سقفُ أبل** — لا دقّةَ أعلى يقبلها المتجر. فما يبقى
       هو حِدّةُ الحوافّ بعد تصغيرِ الأصل (٢٥٤٤ عرضاً ⇐ ٨٤٠)، وكلُّ تصغيرٍ
       يُطرّي الحوافَّ بطبيعته.
    🪤 والشدّةُ قِيست لا قُدِّرت: ٠٫٣ ⇒ حِدّة ٢٧٫٩٧ · **٠٫٦ ⇒ ٣٠٫٠٧** ·
       ١٫٠ ⇒ ٣٢٫٥٥، والقصُّ عند الطرفين ١٫٨٦٪ و٢٫٧٢٪ و٣٫٧٢٪. واختير ٠٫٦:
       ‎+١٧٪ حِدّةً، وفُحصت حافّةٌ بتكبير ٢× فلا هالةَ ولا رنين. (والرسمةُ
       خطّيّةٌ على أبيض، فالقصُّ يقع حيث اللونُ أبيضُ أو أسودُ أصلاً.)
    🪤 ويُطبَّق على الأيقونات وحدها لا على شاشة البدء: تلك ٢٧٣٢ والرسمةُ
       فيها ٠٫٣٨ فقط، فلا تصغيرَ يُطرّيها.
    """
    rgb = arr[:, :, :3].astype(np.float32)
    k = np.array([1., 2., 1.]); k /= k.sum()
    blur = rgb
    for ax in (0, 1):
        blur = np.apply_along_axis(lambda m: np.convolve(m, k, mode='same'), ax, blur)
    out = arr.copy()
    out[:, :, :3] = np.clip(rgb + amount * (rgb - blur), 0, 255).astype(np.uint8)
    return out


def main():
    if not os.path.exists(SRC):
        print('❌ أصلُ الشعار المقصوص غير موجود — شغّل `node scripts/build-logo.js`:', SRC)
        sys.exit(1)
    art = img.read_png(SRC)
    print(f'ℹ️ الأصلُ المقصوص {art.shape[1]}×{art.shape[0]}')

    # ── أيقونةُ آيفون/المتجر: مربّعةٌ مُصمتةٌ بلا قناةِ شفافية ───────────────
    # 🔴 أبل ترفض قناةَ ألفا صراحةً في أيقونة المتجر، والنظامُ هو من يستدير
    #    الحوافّ — فتدويرُها في الملفّ يُنتج هالةً مزدوجة.
    # 🔴 v16.51 — والنسبةُ ٠٫٨٢ لا ٠٫٧٤: نفسُ نسبة `apple-touch-icon` التي
    #    تعمل على جهاز ناصر منذ v16.19، فهي **مقيسةٌ على آيفون حيّاً** لا
    #    مقدَّرة. وقِيست هنا أيضاً بالنظر تحت قصّ آبل (superellipse): ٠٫٨٢
    #    لا يُقتطع منها شيء، و٠٫٧٤ تترك هامشاً أبيضَ يُصغّر الرسمة بلا داعٍ.
    emit('icon.png', unsharp(place(1024, 1024, art, 0.82, BRAND_BG)), drop_alpha=True)

    # ── أندرويد التكيّفيّة: طبقتان ─────────────────────────────────────────
    emit('icon-foreground.png', unsharp(place(1024, 1024, art, 0.55, None)))  # شفّافة
    bg = np.zeros((1024, 1024, 4), np.uint8)
    bg[:, :, 0], bg[:, :, 1], bg[:, :, 2], bg[:, :, 3] = BRAND_BG[0], BRAND_BG[1], BRAND_BG[2], 255
    emit('icon-background.png', bg, drop_alpha=True)

    # ── شاشةُ البدء: مربّعٌ ٢٧٣٢ يُقصّ من الوسط لأيّ نسبة ───────────────────
    # 🪤 والرسمةُ عند ٠٫٣٨ فقط: الشاشةُ تُقصّ بقوّةٍ على الأجهزة الطويلة،
    #    وشعارٌ كبيرٌ هنا يخرج نصفُه خارج الإطار على آيفون الطويل.
    emit('splash.png', place(2732, 2732, art, 0.38, BRAND_BG), drop_alpha=True)
    # 🔴 v16.51 — ونسخةُ الظلام **داكنةٌ فعلاً** لا نسخةً من الفاتحة: شاشةُ
    #    بدءٍ بيضاءُ أمام مستخدمٍ على الوضع الداكن تبهر العين ثمّ يفتح تطبيقاً
    #    داكناً. وهذا هو سببُ وجود ملفَّين أصلاً. ولونُها خلفيّةُ الموقع في
    #    الوضع الداكن (`body` في index.html) لا لونُ هويّة.
    emit('splash-dark.png', place(2732, 2732, art, 0.38, DARK_BG), drop_alpha=True)

    for rel, w, h, ct, sz in made:
        kind = 'RGB' if ct == 2 else ('RGBA' if ct == 6 else str(ct))
        print(f'   ✓ {rel:26} {w}×{h}  {kind:4}  {sz/1024:.0f} KB')

    # عقدٌ صريح: أيقونةُ أبل وشاشاتُ البدء بلا ألفا، والطبقةُ الأمامية بألفا.
    d = {m[0]: m[3] for m in made}
    if d.get('icon.png') == 6:
        print('❌ icon.png خرجت بقناة ألفا — أبل ترفضها.'); sys.exit(1)
    if d.get('icon-foreground.png') != 6:
        print('❌ icon-foreground.png بلا قناة ألفا — الأيقونةُ التكيّفيّة تحتاجها.'); sys.exit(1)
    print(f'✅ مصادرُ أصول التطبيق: {len(made)} ملفّاتٍ في assets/')

# 🪤 v16.51 — وحارسُ `__main__` هنا كما في `logo_build` (v15.56): بدونه يُعيد
#    أيُّ استيرادٍ لهذا الملفّ بناءَ الأصول الخمسة كأثرٍ جانبيّ صامت.
if __name__ == '__main__':
    main()
