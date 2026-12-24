/**
 * useCaptchaToken — رمزُ «لست روبوتاً» يُنفَق مرّةً واحدة (v17.36).
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 Cloudflare تقبل الرمزَ مرّةً واحدة، فمحاولةٌ ثانيةٌ به تُردّ `timeout-or-duplicate` مهما كان صاحبُها. وكان كلُّ
 *    معالجٍ يُجدّده بيده بعد ندائه، ونسيه مسارُ «نسيت كلمة المرور» بالجوّال: أوّلُ طلبٍ لا ينجح أنفق الرمزَ، وكلُّ
 *    ضغطةٍ بعده أعادت إرسالَ المستعمَل نفسِه حتى يُغلق المستخدمُ التطبيق (بلاغُ ناصر، وأُعيد إظهارُه في متصفّح حقيقيّ).
 *    ⇒ `spend` هي التي تأخذ الرمزَ وتُسقطه وتطلب غيرَه، فلا يبقى للمعالج ما ينساه.
 *
 * 🪤 و`spend` تنتظر الرمزَ إن لم يصل بعد (ثانيةٌ أو أقلُّ بعد كلّ تجديد) بدل أن ترسل فارغاً مرفوضاً. وللانتظار سقفٌ
 *    يُرسَل بعده على كلّ حال: لا يُقفل طلبٌ على ودجتٍ قد لا يصل أبداً (قاعدةُ v16.33 — انقطاعُ Cloudflare يصير بطئاً
 *    برسالةٍ مفهومة لا استحالة).
 */
import { useCallback, useRef, useState } from 'react';

/** أقصى انتظارٍ لرمزٍ لم يصل بعد. */
export const CAPTCHA_WAIT_MS = 8000;

export interface CaptchaTokenApi {
    /** آخرُ رمزٍ وصل ولم يُنفَق — للمسارات التي تُجدّد بـ`renew` بعد ندائها. */
    token: string;
    /** يُمرَّر إلى `<TurnstileWidget resetSignal>`. */
    nonce: number;
    /** يُمرَّر إلى `<TurnstileWidget onToken>`. */
    onToken: (token: string) => void;
    /** يُسقط الرمزَ ويطلب غيرَه. */
    renew: () => void;
    /** يُنفّذ النداءَ برمزٍ لم يُستعمل (`''` إن لم يصل رمزٌ في المهلة)، ثمّ يطلب غيرَه نجح أو فشل. */
    spend: <T>(run: (token: string) => Promise<T>) => Promise<T>;
}

export const useCaptchaToken = (): CaptchaTokenApi => {
    const [token, setToken] = useState('');
    const [nonce, setNonce] = useState(0);
    const live = useRef('');
    const waiting = useRef<Array<() => void>>([]);

    const onToken = useCallback((next: string) => {
        live.current = next;
        setToken(next);
        if (next) waiting.current.shift()?.();   // رمزٌ واحدٌ لمنتظرٍ واحد
    }, []);

    const renew = useCallback(() => {
        live.current = '';
        setToken('');
        setNonce(n => n + 1);
    }, []);

    const spend = useCallback(async <T,>(run: (token: string) => Promise<T>): Promise<T> => {
        if (!live.current) {
            await new Promise<void>((resolve) => {
                const wake = () => { clearTimeout(cap); resolve(); };
                const cap = setTimeout(() => {
                    waiting.current = waiting.current.filter(w => w !== wake);
                    resolve();
                }, CAPTCHA_WAIT_MS);
                waiting.current.push(wake);
            });
        }
        const mine = live.current;
        live.current = '';   // قبل النداء لا بعده: نداءٌ ثانٍ أثناءه ينتظر رمزاً آخر
        setToken('');
        try {
            return await run(mine);
        } finally {
            renew();
        }
    }, [renew]);

    return { token, nonce, onToken, renew, spend };
};
