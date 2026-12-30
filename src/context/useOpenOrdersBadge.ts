/**
 * useOpenOrdersBadge — عددُ الطلبات التي تنتظر التاجر، لشارة «لوحتي».
 * ═══════════════════════════════════════════════════════════════════════════
 * 🪤 خرج من `AppContext.tsx` في v16.14 حين رفضت السقّافةُ نموَّه — والقاعدةُ
 *    عندنا «قلّص ولا ترفع السقف». وكان الخروجُ مكسباً لا التفافاً: صار
 *    للشارة موضعٌ واحدٌ يُقرأ ويحرسه `scripts/check-live-badge.js`.
 *
 * 🔴 v15.77 (أمرُ ناصر) — نظيرُ شارة «حجوزاتي» للتاجر. والعدُّ **من الخادم**
 *    لأن نافذة `bookings` المحمَّلة ٢٠٠ صفّ للطرفين معاً، فتاجرٌ نشطٌ تكذب
 *    شارتُه. والعدُّ المحلّيُّ يبقى **أرضيّةً** حتى يصل جوابُ الخادم (نفسُ
 *    نمط `notifUnread` المقيس في v14.26).
 *
 * 🔴 v16.14 — **سباقٌ قِيس** (بلاغُ ناصر: «الشارة تبقى ١ ولا تنزل إلّا إذا
 *    خرجتُ من التطبيق»). والدليلُ من القاعدة: الطلبُ `9225912126` خُتم
 *    ٢١:٢٢:٢٥ ولقطةُ الشاشة ٢١:٢٣ والشارةُ ما زالت ١.
 *
 *    والسببُ أن القياسَ كان مربوطاً بالعدّ **المحلّيّ** وحده:
 *      ① `completeBooking` يكتب الحالةَ محلّياً **تفاؤلاً** قبل أن يردّ الخادم.
 *      ② فينزل العدُّ المحلّيُّ من ١ إلى ٠ ⇒ يعمل الأثرُ **فوراً**.
 *      ③ فيسأل الخادمَ وهو **لم يستلم الكتابة بعد** ⇒ يردّ ١.
 *      ④ ثمّ يصل حدثُ الريل‑تايم بعد الالتزام، فلا يُغيّر عدّاً محلّياً هو
 *         صفرٌ أصلاً ⇒ **قائمةُ الاعتماد لا تتغيّر فلا قياسَ ثانياً أبداً**،
 *         و`Math.max` تُبقي الواحدَ الميّت حتى يُعاد تركيبُ السياق.
 *
 *    ⇒ القياسُ يُربط بما يقع **بعد الالتزام**: `bookingEventSeq` مشتقٌّ من
 *      `lastBookingEvent.seq` الذي لا يزيد إلّا على حدثِ قاعدةٍ ملتزَم.
 * 🪤 وتنظيفُ الأثر (`alive = false`) يُبطل جوابَ القياس السابق، فلا يدهس
 *    جوابٌ متأخّرٌ جواباً أحدث منه حين يتوالى حدثان.
 *
 * 🔴 v17.56 — **بلاغُ ناصر الثالث في العلامة نفسِها** (٣٠ ديسمبر): «يعلق إلّا إذا أغلقت التطبيق وفتحته». وأُعيد في المتصفّح:
 *    المشتري يؤكّد والتاجرُ خارج التطبيق ⇒ الحدثُ لا يصله، وعند عودته تُقرأ الطلباتُ (وفيها «مكتمل») ولا يُعاد **العدّ**،
 *    فيبقى جوابُ ما قبل العودة، و`Math.max` تُثبّته. وكذا التاجرُ يغلقه بنفسه «بدون كود» والبثُّ مقطوع.
 *    ⇒ ① كلُّ ما قد يكون فات يزيد العدّادَ أيضاً (`SYNC` في السياق)، فيُعاد السؤال.
 *      ② وما رأيناه بأعيننا يُغلق **يُطرح من جواب الخادم** فوراً: فلا تنتظر العلامةُ شبكةً، ولا يُثبّتها عدٌّ لم يصل.
 *      ③ وعدٌّ لم يصل ليس صفراً: يبقى آخرُ ما عُرف، ويُعاد السؤال.
 * 🪤 وما **غاب** عن قائمتنا ليس «مغلقاً»: نافذتُها آخرُ مئتَي طلب، وطلبٌ قديمٌ مفتوحٌ يخرج منها بطلبٍ جديد. كان
 *    يُطرح فتقلّ العلامةُ عن الصحيح. ⇒ يُطرح ما نراه فيها مغلقاً أو منتهياً وحده.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { bookingRepository } from '../repositories/bookingRepository';
import { openOrders } from './ratingPrompts';
import { retryWhenSeen } from '../utils/retryWhenSeen';

const RETRY_FIRST = 4_000, RETRY_MAX = 60_000;
const LONGEST_TIMER = 2 ** 31 - 1;      // وما فوقه يُطلق المؤقّتَ فوراً
/** جوابُ الخادم: لمن، وكم، وما رأيناه قائماً منذ سؤاله. */
interface Answer { who: string; n: number; seen: Set<string> }

export const useOpenOrdersBadge = (
    bookings: any[],
    userId: string | undefined,
    effectiveUserType: 'buyer' | 'seller' | 'admin',
    /** يزيد مع كلّ حدثٍ **ملتزَم**، ومع كلّ «قد يكون فاتك شيء». */
    bookingEventSeq: number,
): number => {
    const [ended, setEnded] = useState(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ended` يُعيد الحساب: طلبٌ مضت مهلتُه بلا تغيّرٍ في القائمة
    const open = useMemo(() => openOrders(bookings, userId), [bookings, userId, ended]);
    const openNow = useRef(open);
    openNow.current = open;
    const [answer, setAnswer] = useState<Answer | null>(null);
    const who = userId && effectiveUserType !== 'buyer' ? userId : '';

    useEffect(() => { open.forEach(b => answer?.seen.add(b)); }, [open, answer]);

    // وما تنتهي مهلتُه ينزل في لحظته: لا حدثَ يقع حينها ولا قراءة
    useEffect(() => {
        const ends = bookings.filter(b => b.expiryTime && open.includes(b.barcode)).map(b => b.expiryTime - Date.now());
        if (!ends.length) return undefined;
        const t = setTimeout(() => setEnded(x => x + 1), Math.min(LONGEST_TIMER, Math.max(0, ...[Math.min(...ends)]) + 50));
        return () => clearTimeout(t);
    }, [bookings, open]);

    useEffect(() => {
        if (!who) return;
        let alive = true, stop = () => {};
        const asked = openNow.current;
        const ask = (wait: number): Promise<void> => bookingRepository.countOpenForStore(who).then(n => {
            if (!alive) return;
            if (n === null) stop = retryWhenSeen(() => { void ask(Math.min(RETRY_MAX, wait * 2)); }, wait);
            else setAnswer({ who, n, seen: new Set([...asked, ...openNow.current]) });
        });
        void ask(RETRY_FIRST);
        return () => { alive = false; stop(); };
    }, [who, bookingEventSeq]);

    if (!who) return 0;
    const still = new Set(open);
    const closed = answer?.who === who ? bookings.filter(b => answer.seen.has(b.barcode) && !still.has(b.barcode)).length : 0;
    return Math.max(open.length, answer?.who === who ? answer.n - closed : 0);
};

export default useOpenOrdersBadge;
