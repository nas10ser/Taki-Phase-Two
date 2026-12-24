import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TURNSTILE_BRIDGE_ORIGIN } from '../data/siteOrigin';

/**
 * TurnstileBridge — **التحقّقُ داخل تطبيقَي المتجرين** (v17.06)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **العيبُ المقيس: الدخولُ والتسجيلُ كانا مستحيلَين داخل التطبيق.**
 *    Cloudflare Turnstile يرفض مفتاحَ الإنتاج على أيّ مضيفٍ غيرِ مُدرَج،
 *    وصفحةُ التطبيق مضيفُها `localhost` (`capacitor://localhost` على آيفون،
 *    `https://localhost` على أندرويد). القياس بمتصفّحٍ حقيقيّ على
 *    `http://localhost` بمفتاح الإنتاج: **`110200` وصفرُ رمز**؛ وبمفتاح
 *    الاختبار الرسميّ على **نفس** المضيف: **رمزٌ صدر** — فالرفضُ خاصٌّ
 *    بالنطاق لا بالمسبار.
 *    وGoTrue على جدة يرفض بلا رمز: `token` · `signup` · `recover` ·
 *    `resend` · `otp` · `magiclink` كلُّها
 *    `captcha protection: request disallowed (no captcha_token found)`.
 *    ⇒ ما كان المستخدمُ يراه: «انتهت صلاحية التحقّق… أعد المحاولة» —
 *    **وإعادةُ المحاولة لا تنجح أبداً**.
 *
 * ── الحلّ: الودجت تعمل على نطاقِنا، لا على `localhost` ─────────────────────
 *    إطارٌ إلى `https://www.takisa.net/turnstile-bridge.html` — مضيفٌ مُدرَجٌ
 *    ويعمل منذ سبتمبر — ويُعيد الرمزَ بـ`postMessage`.
 * 🪤 ولا يُضاف `localhost` إلى المفتاح: وثيقةُ Cloudflare توصي نصّاً بألّا
 *    يسمح مفتاحُ الإنتاج بالنطاقات المحلّيّة — فذاك يُضعف الحارسَ على
 *    **الموقع كلِّه** لأجل التطبيق.
 * 🪤 والويبُ لا يُمَسّ إطلاقاً: `TurnstileWidget` يبقى كما هو، وهذا المكوّن
 *    لا يُركَّب إلّا حين `Capacitor.isNativePlatform()`. فمسارُ الويب العامل
 *    صفرُ خطر، والمسارُ الوحيدُ المتغيّر هو المعطوبُ كلّياً.
 * 🪤 و`ev.origin` يُفحص بدقّة: الأبُ يقرأ أصلَ الإطار دائماً مهما كان مخطَّطُه.
 */

interface Props {
    onToken: (token: string) => void;
    isRTL?: boolean;
    resetSignal?: number;
}

const BRIDGE_URL = `${TURNSTILE_BRIDGE_ORIGIN}/turnstile-bridge.html`;

const TurnstileBridge: React.FC<Props> = ({ onToken, isRTL = true, resetSignal = 0 }) => {
    const frame = useRef<HTMLIFrameElement | null>(null);
    const cb = useRef(onToken);
    cb.current = onToken;

    const [failed, setFailed] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const onMsg = (ev: MessageEvent) => {
            if (ev.origin !== TURNSTILE_BRIDGE_ORIGIN) return;
            const d = ev.data as { taki?: string; ok?: boolean; token?: string; code?: string } | null;
            if (!d || d.taki !== 'turnstile') return;
            if (d.ok && d.token) { setFailed(null); cb.current(d.token); return; }
            cb.current('');
            // v17.36 — رمزٌ انتهت مدّتُه ليس عطلاً: Turnstile تطلب غيرَه وحدها، فلا يُقال «تعذّر — تحقّق من اتصالك».
            if (d.code !== 'expired' && d.code !== 'timeout') setFailed(String(d.code || 'error'));
        };
        window.addEventListener('message', onMsg);
        return () => {
            window.removeEventListener('message', onMsg);
            cb.current('');   // رمزُ إطارٍ أُزيل لا يُجدَّد حين تنتهي مدّتُه، فلا يبقى عند الشاشة
        };
    }, []);

    // الرمزُ يُستهلك مرّةً واحدة — فكلُّ محاولةٍ تالية تطلب رمزاً جديداً.
    // 🪤 ويُتخطّى أوّلُ تشغيل: وإلّا مُسح رمزٌ وصل للتوّ قبل أن يُرسَل.
    const firstRun = useRef(true);
    useEffect(() => {
        if (firstRun.current) { firstRun.current = false; return; }
        cb.current('');
        try {
            frame.current?.contentWindow?.postMessage({ taki: 'turnstile-reset' }, TURNSTILE_BRIDGE_ORIGIN);
        } catch { /* الإطارُ اختفى */ }
    }, [resetSignal]);

    const retry = useCallback(() => { setFailed(null); setAttempt(n => n + 1); }, []);

    return (
        <div className="flex justify-center my-3" style={{ flexDirection: 'column', alignItems: 'center', gap: 8, width: '100%' }}>
            <iframe
                key={attempt}
                ref={frame}
                src={BRIDGE_URL}
                title={isRTL ? 'التحقّق من أنك لست روبوتاً' : 'Human verification'}
                style={{ width: '100%', maxWidth: 320, height: 72, border: 0, background: 'transparent' }}
            />
            {failed && (
                <div
                    role="alert"
                    style={{
                        display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
                        justifyContent: 'center', padding: '9px 14px', borderRadius: 12,
                        border: '1px solid rgba(245,158,11,0.45)', background: 'rgba(245,158,11,0.10)',
                        fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-secondary)', textAlign: 'center',
                    }}
                >
                    <span>
                        {isRTL
                            ? '⚠️ تعذّر التحقّق من أنك لست روبوتاً — تحقّق من اتصالك ثم أعد المحاولة.'
                            : '⚠️ The human check could not load — check your connection and retry.'}
                    </span>
                    <button
                        type="button"
                        onClick={retry}
                        style={{
                            padding: '6px 14px', borderRadius: 9, border: 'none', cursor: 'pointer',
                            background: '#b45309', color: '#fff', fontWeight: 900, fontSize: '0.75rem',
                            fontFamily: 'inherit', minHeight: 32,
                        }}
                    >
                        {isRTL ? 'أعد المحاولة' : 'Retry'}
                    </button>
                </div>
            )}
        </div>
    );
};

export default TurnstileBridge;
