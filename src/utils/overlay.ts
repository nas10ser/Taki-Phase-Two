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
