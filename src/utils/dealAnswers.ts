/**
 * جوابُ الخادم عن العروض، وما يبقى منها في ذاكرة هذا الجهاز (v17.54)
 * ═════════════════════════════════════════════════
 * `deals` في السياق نافذةٌ تملؤها أسئلةٌ كثيرة: أحدثُ صفحة، ومتجرٌ بعينه، والمحفوظات، وعرضٌ من رابط، والبثُّ الحيّ.
 * وكان فيها عيبان متقابلان:
 *   • الصفحةُ الأولى عند الإقلاع تحلّ محلَّ القائمة كلِّها. فعرضٌ فُتح من رابطٍ ووصل قبلها يُرمى، وتقول صفحتُه «العرض غير
 *     موجود» متى زادت العروضُ الأحدثُ منه على صفحةٍ واحدة. وكذلك عروضُ متجرٍ فُتح من رابطه.
 *   • وما عداها يُدمج ولا يَنسى: عرضٌ حُذف والجوّالُ نائمٌ يبقى معروضاً حتى تُفتح الصفحةُ من جديد.
 *
 * ⇒ لكلّ سؤالٍ نطاقُه (`covers`): ما وصل يُدمج، وما شمله السؤالُ وغاب عن جوابه حُذف.
 *
 * 🪤 والترتيبُ بعدّادٍ لا بساعة: ما سُمع عنه **بعد** إرسال السؤال (نشره التاجرُ الآن، أو وصل بالبثّ) لا يَحكم عليه جوابُه.
 *    وكذلك ما في الجواب نفسِه: قائمةٌ طُلبت قبل الحفظ ووصلت بعده تحمل السعرَ القديم، وعرضاً أُوقف يعود فيها نشطاً. ⇒ ما في
 *    الذاكرة يغلبها. والسؤالان الطائران معاً: أحدثُهما طلباً أصدقُهما، لا آخرُهما وصولاً.
 * 🪤 وصفٌّ حالُه `deleted` لا يصل إلّا بسؤالٍ عن رقمه (مشترٍ يفتح طلبَه على عرضٍ حذفه متجرُه)، فلا يُسقطه جوابٌ لا يذكر المحذوف.
 */
import type { Deal } from '../data/mock';
import { mergeDealPages } from '../context/dealMerge';

/** `asked`: رقمُ السؤال (`askedNow`) · `hasMore`: للجواب بقيّةٌ لم تصل، فلا حكمَ على ما هو أقدمُ من آخر صفٍّ فيه. */
export interface DealAnswer { ok: boolean; deals: Deal[]; asked: number; hasMore: boolean; /** وصلت العروضُ وتعذّرت تقييماتُ بعضها. */ unrated?: boolean }

let step = 0;
/** `heard`: متى وصل خبرُ العرض آخرَ مرّة · `told`: إلى أيّ سؤالٍ يعود ما في الذاكرة عنه. */
const heard = new Map<string, number>(), told = new Map<string, number>();

/** يُنادى قبل إرسال السؤال، ورقمُه يُحمل مع جوابه. */
export const askedNow = (): number => ++step;

/** سمع هذا الجهازُ الآن عن هذه العروض: كتبها هو أو حذفها وقُبل ذلك، أو وصلت بالبثّ أو وحدها. */
export const heardOf = (deals: readonly { id: string }[]): void => { step += 1; for (const d of deals) { heard.set(d.id, step); told.set(d.id, step); } };

/** القائمةُ بعد هذا الجواب. يُنادى لحظةَ وصوله، وما يعيده يُسلَّم إلى `setDeals`. */
export const settle = (answer: DealAnswer, covers: (d: Deal) => boolean): ((prev: Deal[]) => Deal[]) => {
    const late = new Set(answer.deals.filter(d => (told.get(d.id) ?? 0) > answer.asked).map(d => d.id));
    step += 1;
    for (const d of answer.deals) { heard.set(d.id, step); if (!late.has(d.id)) told.set(d.id, answer.asked); }
    const here = new Set(answer.deals.map(d => d.id));
    const oldest = answer.hasMore ? Number(answer.deals[answer.deals.length - 1]?.createdAt) : -Infinity;
    const gone = (d: Deal) => !here.has(d.id) && d.status !== 'deleted' && covers(d)
        && Number(d.createdAt) > oldest && (heard.get(d.id) ?? 0) <= answer.asked;
    return (prev) => {
        const list = mergeDealPages(answer.deals, answer.ok ? prev.filter(d => !gone(d)) : prev);
        if (!late.size) return list;
        const mine = new Map(prev.filter(d => late.has(d.id)).map(d => [d.id, d]));     // وما سُمع عنه بعد السؤال وليس في الذاكرة حُذف منها
        return mergeDealPages([...mine.values()], list.filter(d => !late.has(d.id) || mine.has(d.id)));
    };
};

/** أحدثُ صفحةٍ في المنصّة. وما بقي من الزيارة السابقة ولم يذكره الخادمُ في هذه يخرج معها، كما كان عند الإقلاع. */
export const settleFeed = (answer: DealAnswer): ((prev: Deal[]) => Deal[]) => {
    const known = new Set(heard.keys()), next = settle(answer, () => true);
    return (prev) => next(prev.filter(d => known.has(d.id)));
};
