/**
 * ImpersonationBanner — المخرجُ من «الدخول كحساب آخر» (v16.73)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **ولماذا وُلد:** بلاغُ ناصر «عند الدخول كأدمن على حساب التاجر أو المشتري
 *    ثمّ الخروج منها يعلق ولا يرجعني لصفحة الأدمن إلّا إذا طلعتُ من التطبيق».
 *    والقياسُ كان أسوأَ من البلاغ: `stopImpersonating` موجودةٌ في السياق
 *    ومُصدَّرةٌ منذ v11.16 و**صفرُ مكوّنٍ يناديها** — أي أن **المخرجَ لم يكن
 *    موجوداً أصلاً**. والتعليقُ في `App.tsx` يقول «The exit banner is the way
 *    back»، والشريطُ غيرُ مكتوب. فما ظنّه ناصر تعليقاً كان غياباً.
 *
 * 🪤 **ويُصيَّر فوق كلّ شيء وبعيداً عن الشريط السفليّ**: المكانُ الوحيد الذي
 *    يراه الأدمنُ مهما كانت الصفحةُ التي انتحل إليها (لوحةُ التاجر · الرئيسية
 *    · صفحةٌ بلا صلاحية). و`z-index` فوق `BottomNav`، و`bottom` فوق ارتفاعه
 *    فلا يُغطّيه — نفسُ فخّ `.book-cta` الموثَّق.
 *
 * 🪤 **ولونٌ ثابتٌ لا متغيّرُ ثيم**: التحذيرُ يجب أن يُقرأ في الوضعين، ومتغيّرُ
 *    النصّ يصير أبيضَ ليلاً فيختفي على خلفيةٍ فاتحة (درس v14.64).
 */
import React from 'react';
import { useApp } from '../context/AppContext';

export const ImpersonationBanner: React.FC = () => {
    const { impersonating, stopImpersonating, language } = useApp();
    const [busy, setBusy] = React.useState(false);
    if (!impersonating) return null;
    const isRTL = language === 'ar';

    const exit = async () => {
        if (busy) return;
        setBusy(true);
        try { await stopImpersonating(); }
        finally {
            // 🪤 لا يُترك الزرُّ معطَّلاً أبداً: `stopImpersonating` تنتهي
            //    بانتقالٍ كامل، لكن إن مُنع الانتقالُ لأيّ سبب فالزرُّ يعود
            //    قابلاً للضغط بدل أن «يعلق» — وهو نصُّ بلاغ ناصر.
            setTimeout(() => setBusy(false), 4000);
        }
    };

    const who = impersonating.targetName || (isRTL ? 'مستخدم' : 'user');
    return (
        <div
            role="status"
            style={{
                position: 'fixed', insetInlineStart: 12, insetInlineEnd: 12,
                // 🪤 ٧٦px لا حسابٌ مخترَع: `.page-content` في `styles.css` تحجز
                //    `padding-bottom: 70px` للشريط السفليّ، وهو الثابتُ القائم.
                //    ولا تُضاف `safe-area` هنا: الشريطُ يحجزها في حشوته أصلاً،
                //    فإضافتُها مرّةً ثانيةً ترفع البانر فوق المحتوى بلا داعٍ.
                bottom: 76,
                zIndex: 1200,   // فوق الشريط السفليّ (1100) ودونَ النوافذ المشروطة display: 'flex', alignItems: 'center', gap: 10,
                padding: '10px 14px', borderRadius: 16,
                background: '#7f1d1d', color: '#fff',
                boxShadow: '0 8px 24px rgba(0,0,0,.38)',
                border: '1px solid rgba(255,255,255,.22)',
                contain: 'paint',
            }}
        >
            <span style={{ fontSize: '1.05rem', lineHeight: 1 }} aria-hidden>🔓</span>
            <span style={{ flex: 1, fontWeight: 800, fontSize: '.82rem', minWidth: 0 }}>
                {isRTL ? 'تتصفّح كـ' : 'Viewing as '}
                <span style={{ textDecoration: 'underline' }}>{who}</span>
            </span>
            <button
                onClick={exit}
                disabled={busy}
                style={{
                    flexShrink: 0, padding: '8px 16px', borderRadius: 12, border: 'none',
                    background: busy ? 'rgba(255,255,255,.35)' : '#fff',
                    color: busy ? '#fff' : '#7f1d1d',
                    fontWeight: 900, fontSize: '.82rem',
                    cursor: busy ? 'default' : 'pointer',
                }}
            >
                {busy ? (isRTL ? '…جارٍ الخروج' : 'Exiting…') : (isRTL ? 'خروج ↩' : 'Exit ↩')}
            </button>
        </div>
    );
};

export default ImpersonationBanner;
