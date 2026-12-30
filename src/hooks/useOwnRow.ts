/**
 * useOwnRow — صفُّ الحساب الذي لم يصل عند الفتح (v17.54)
 * ═════════════════════════════════════════════════════
 * من فتح التطبيق بلا إنترنت، أو ضاع جوابُ صفّه وحده، يدخل بهويّةٍ من جلسته (`synthetic`): اسمٌ مؤقّت،
 * بلا متابعاتٍ ولا تنبيهاتٍ ولا محظورين. وكانت تبقى الزيارةَ كلَّها، ولو عاد الإنترنت بعد ثانية.
 *
 * ⇒ ما دام صفُّه لم يصل يُسأل عنه: بعد الفتح، وبعودة الإنترنت أو الصفحة. ولكلٍّ منها محاولاتٌ معدودة،
 *   فحسابٌ لا صفَّ له لا يُسأل عنه بلا نهاية.
 */
import { useEffect, useRef } from 'react';
import { userRepository } from '../repositories/userRepository';
import type { UserProfile } from '../services/authService';

/** أوّلُها بعد أن يأخذ الدخولُ وقتَه: قراءتُه هي الأصل، وهذه لمن ضاعت منه. */
const AFTER_OPENING = [4_000, 20_000, 60_000];
/** خبرُ عودة الإنترنت يسبق أحياناً عودتَه. */
const AFTER_RETURN = [0, 4_000, 20_000];

/** `take`: وصل الصفُّ. ومن خرج والجوابُ في الطريق يعرفه السياقُ، فيسأل هو قبل أن يكتب. */
export function useOwnRow(user: UserProfile | null, take: (row: UserProfile) => void): void {
    const missing = user?.synthetic ? user.id : '';
    const now = useRef(take), shown = useRef(user);
    now.current = take; shown.current = user;

    useEffect(() => {
        if (!missing) return;
        let asking = false, timers: ReturnType<typeof setTimeout>[] = [];
        const ask = async () => {
            if (asking || navigator.onLine === false || document.hidden) return;
            asking = true;
            for (let turn = 0; turn < 3; turn++) {
                const at = shown.current, row = await userRepository.findById(missing).catch(() => null);
                if (shown.current === at) { if (row?.id === missing && !row.synthetic) now.current(row); break; }
                if (shown.current?.id !== missing || !shown.current.synthetic) break;      // خرج، أو وصل صفُّه مع الدخول
            }                                                                              // وإلّا: حفظ شيئاً والسؤالُ في الطريق، فالجوابُ أقدمُ ممّا حفظ
            asking = false;
        };
        const plan = (at: number[]) => { timers.forEach(clearTimeout); timers = at.map(ms => setTimeout(() => { void ask(); }, ms)); };
        const again = () => { if (!document.hidden) plan(AFTER_RETURN); };
        plan(AFTER_OPENING);
        window.addEventListener('online', again);
        document.addEventListener('visibilitychange', again);
        return () => {
            timers.forEach(clearTimeout);
            window.removeEventListener('online', again);
            document.removeEventListener('visibilitychange', again);
        };
    }, [missing]);
}
