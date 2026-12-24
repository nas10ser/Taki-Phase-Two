import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { getPromoPushOptIn, setPromoPushOptIn } from '../services/promoPushConsent';

/**
 * PromoPushToggleRow — موافقةٌ مستقلّةٌ على عروضِ تاكي على الجوّال (v16.65)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بندُ أبل ٤.٥.٤ يشترط موافقةً **منفصلةً وواضحةَ التسمية** مع إمكان السحب.
 *    فالمفتاحُ منفصلٌ عن إذن إشعاراتِ الجوّال، **ومطفأٌ افتراضاً**، ولا
 *    يُفعَّل إلّا بضغطةٍ صريحة.
 * موضعُه سياسةُ الخصوصية (القسم ٩) منذ v17.39، ويُسأل عنه مرّةً عند التسجيل أو
 * في بوّابة الموافقة (`PromoConsentCheck`).
 *
 * 🪤 والنصُّ يقول بالضبط ما يفعله المفتاح: يحجب **الدفعَ إلى الجوّال** ولا
 *    يحجب صندوقَ الإشعارات داخل التطبيق — ووعدٌ أوسعُ من التنفيذ أسوأ من
 *    لا وعد (درس v14.82).
 *
 * 🔴 **و«المجهول» ليس «موقوفاً».** أوّلُ صياغةٍ كانت `setOn(v === true)`،
 *    فحسابٌ موافقتُه `true` تعذّرت قراءتُها (شبكة) كان يُعرض له «موقوف — لا
 *    يصل جوّالَك أيُّ إعلان» **والحملاتُ تصله**؛ ثمّ `!on` تحسب `true` فلا
 *    يستطيع إيقافَها أبداً من تلك الحالة. وعرضُ حالةِ سحبٍ لم تقع أسوأُ من
 *    عدم العرض أصلاً في **ضابطِ سحبٍ** يُقدَّم لأبل.
 *    ⇒ ثلاثُ حالات لا حالتان: `true` · `false` · `null` (تعذّرت القراءة،
 *      فلا يُدّعى شيء ويُعرض زرُّ إعادة المحاولة).
 * 🪤 والتباينُ مقصود: القاعدةُ تفشل **مغلقةً** (لا تدفع عند الشكّ) والواجهةُ
 *    تفشل **ساكتةً** (لا تدّعي حالةً لم تُقرأ). والاثنان صحيحان معاً.
 */
const PromoPushToggleRow: React.FC = () => {
    const { user, language, customAlert } = useApp();
    const isRTL = language === 'ar';
    const [on, setOn] = useState<boolean | null>(null);
    const [ready, setReady] = useState(false);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const v = await getPromoPushOptIn();
        setOn(v === true ? true : v === false ? false : null);
        setReady(true);
    }, []);

    useEffect(() => {
        let alive = true;
        if (!user) { setReady(false); return () => { alive = false; }; }
        getPromoPushOptIn().then(v => {
            if (!alive) return;
            setOn(v === true ? true : v === false ? false : null);
            setReady(true);
        });
        return () => { alive = false; };
    }, [user?.id]);

    const toggle = useCallback(async () => {
        if (on === null) { setBusy(true); await load(); setBusy(false); return; }
        setBusy(true);
        const next = !on;
        const saved = await setPromoPushOptIn(next);
        setBusy(false);
        if (saved) { setOn(next); return; }
        // 🪤 لا يُحرَّك المفتاح حين لا تُحفظ الموافقة: مفتاحٌ يبدو مفعّلاً
        //    والقاعدةُ تقول «مطفأ» يجعل المستخدم ينتظر ما لن يصل — والعكس
        //    أخطر: يُوهم بموافقةٍ لم تُسجَّل.
        await customAlert(isRTL
            ? '⚠️ لم يُحفظ التفضيل (شبكة). أعِد المحاولة — ويبقى الوضعُ كما تراه الآن.'
            : '⚠️ The preference was not saved (network). Try again — the state stays as you see it now.');
    }, [on, isRTL, customAlert, load]);

    if (!user || !ready) return null;

    const unknown = on === null;
    return (
        <div style={{
            display: 'flex', alignItems: 'center', gap: 12,
            padding: '11px 13px',
            borderRadius: 16, background: 'var(--card-bg)', border: '1px solid var(--border-color)',
        }}>
            <span style={{ fontSize: '1.2rem' }}>{unknown ? '❓' : on ? '📣' : '🔇'}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 900, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                    {isRTL ? 'عروض وإعلانات تاكي على جوّالك' : 'TAKI offers and announcements on your phone'}
                </div>
                <div style={{
                    fontWeight: 600, fontSize: '0.75rem', color: 'var(--text-secondary)',
                    marginTop: 3, lineHeight: 1.6,
                }}>
                    {unknown
                        ? (isRTL
                            ? 'تعذّرت قراءةُ تفضيلك الآن — فلا نقول لك «مفعّل» ولا «موقوف». اضغط «إعادة المحاولة».'
                            : 'Your preference could not be read right now — so we claim neither On nor Off. Press “Retry”.')
                        : on
                        ? (isRTL
                            ? 'مفعّل — تصلك حملاتُ تاكي وعروضُها على جوّالك. أوقفه متى شئت، وإشعاراتُ طلبك لا تتأثّر.'
                            : 'On — TAKI campaigns and offers reach your phone. Turn it off any time; your order alerts are unaffected.')
                        : (isRTL
                            ? 'موقوف — لا يصل جوّالَك أيُّ إعلانٍ أو حملةٍ ترويجيّة. (تظهر داخل صندوق الإشعارات في التطبيق فقط، وإشعاراتُ طلبك تعمل كما هي.)'
                            : 'Off — no ad or promotional campaign reaches your phone. (They appear in the in-app notification inbox only; your order alerts work as usual.)')}
                </div>
            </div>
            <button
                onClick={toggle}
                disabled={busy}
                aria-pressed={unknown ? undefined : on}
                aria-label={isRTL ? 'عروض وإعلانات تاكي على جوّالك' : 'TAKI offers and announcements on your phone'}
                style={{
                    padding: '8px 16px', borderRadius: 999, border: 'none', whiteSpace: 'nowrap',
                    background: on ? 'var(--gray-100)' : 'linear-gradient(135deg,#10b981,#059669)',
                    color: on ? 'var(--text-primary)' : '#fff',
                    fontWeight: 900, fontSize: '0.78rem', cursor: busy ? 'default' : 'pointer',
                    opacity: busy ? 0.6 : 1,
                }}
            >
                {busy ? '…' : unknown ? (isRTL ? 'إعادة المحاولة' : 'Retry')
                    : on ? (isRTL ? 'إيقاف' : 'Turn off') : (isRTL ? 'تفعيل' : 'Turn on')}
            </button>
        </div>
    );
};

export default PromoPushToggleRow;
