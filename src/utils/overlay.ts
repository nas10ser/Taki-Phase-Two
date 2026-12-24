import type React from 'react';

/**
 * v17.30 — حشوةُ النافذة المركزيّة (`.taki-overlay` في styles.css) حين تختلف
 * عن الافتراض (١٦ بكسل). الصنفُ يأخذ `max(الحافّة الآمنة، هذه الحشوة)` في
 * كلّ جهة، فتبقى كلُّ نافذةٍ بحشوتها التي كانت لها قبل الصنف.
 *
 * 🪤 تُدمج في `style` بالنشر (`...ovPad(18)`): المتغيّرُ يُضبط على العنصر
 *    نفسِه فلا يتسرّب إلى نافذةٍ أخرى.
 */
export const ovPad = (px: number): React.CSSProperties =>
    ({ '--taki-ov-pad': `${px}px` } as React.CSSProperties);

/**
 * أفوق الصفحة نافذةٌ مفتوحة؟ ثلاثُ علاماتٍ لأن نوافذنا ثلاثةُ أصناف: المركزيّة (`.taki-overlay`) · وما أعلن نفسَه
 * (`aria-modal` — والقائمةُ الجانبيّةُ المغلقة تبقى في الشجرة بـ`aria-hidden`) · وما يقفل تمريرَ الصفحة (الكاميرا ومحرّرا
 * الصور والطباعة).
 */
export const overlayOpen = (): boolean =>
    document.body.style.overflow === 'hidden'
    || !!document.querySelector('.taki-overlay, [aria-modal="true"]:not([aria-hidden="true"])');
