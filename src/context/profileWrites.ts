/**
 * v17.32 — كتّابُ الملفّ الشخصيّ في السياق: كلُّ نقرةٍ نيّةٌ تُكتب فوق ما في الخادم
 * لحظةَ كتابتها، ولكلّ حسابٍ قوائمُه، وكلُّ فشلٍ يُقال بسببه ويُسقط نيّتَه وحدها.
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 ما كان (وأثبتته المراجعةُ بالتنفيذ):
 *    · الموقعُ يكتب القائمةَ **كاملةً** من نسخةٍ قرأها مرّةً في الجلسة — فمتابعةٌ أو
 *      تنبيهٌ أضافه البوتُ أو جهازٌ آخر بعدها يُمحى عند أوّل نقرة (XS-2).
 *    · نيّةُ «متابعة» تُحسب **بعد** قراءة الخادم: متجرٌ متابَعٌ لم تعرضه الشاشةُ بعدُ
 *      تُلغى متابعتُه وتظهر بشارةُ «سيصلك تنبيه» (CW-1).
 *    · التراجعُ عن نقرةٍ فاشلةٍ يعكس نقرةً لاحقة (CW-3)، والطابورُ لكلّ عمودٍ لا لكلّ
 *      حساب فيُسقط ترطيبَ حسابٍ دخل بعده (CW-2)، وقوائمُ الحساب السابق تبقى بعد خروجٍ
 *      لا يمرّ بـ`logout`، والحذفُ بالموضع يحذف تنبيهاً آخر (CW-4).
 *
 * ── القواعد ──────────────────────────────────────────────────────────────────
 *  ① النيّةُ يحدّدها المنادي من الزرّ الذي رآه المستخدم (`setFollowMerchant(id, true)` ·
 *     `removeSmartAlert(rule)`)، لا ما يُقرأ بعد النقرة. والنيّةُ **عمليّةُ مجموعة**
 *     تتكرّر بلا أثرٍ ثانٍ: «تابِع س» · «ألغِ س» · «أضِف التنبيهَ إن غاب» · «احذفه».
 *  ② كلُّ نيّةٍ تُكتب في دورها: قراءةٌ طازجةٌ للصفّ، ثمّ النيّةُ فوقها، ثمّ كتابةٌ
 *     **مشروطةٌ** بأن الصفَّ لم يتغيّر منذ القراءة (`writeListIfUnchanged`) — وإلّا
 *     قُرئ ثانيةً. فلا تُمحى إضافةُ غيرِنا مهما تقاربت.
 *  ③ ما تعرضه الشاشة = ما عرفناه من الخادم + النيّاتُ التي لم تُكتب بعد. والفشلُ
 *     يُسقط نيّتَه **وحدها** ويُقال سببُه؛ فما بعدها باقٍ.
 *  ④ لكلّ حسابٍ حالُه، والحالةُ في React تعرض الحسابَ الحاضرَ وحده — فخروجٌ من أيّ
 *     طريقٍ يُفرغها، ونيّاتُ حسابٍ سابقٍ لا تحجب ترطيبَ اللاحق ولا تُكتب بجلسته.
 *  ⑤ ما يصل من الخادم بلا طلبٍ منّا (إقلاعٌ · ترطيب · صدى الريل‑تايم) **إشارةٌ لا أساس**:
 *     يصير الأساسَ إن لم نعرف شيئاً بعد، وإن خالف ما نعرفه قُرئ الصفُّ طازجاً في دوره
 *     (`sync`). 🔴 لأن الإشارةَ قد تحمل صفّاً أقدمَ ممّا كتبناه للتوّ: ترطيبٌ أُرسل قبل
 *     النقرة ووصل بعد كتابتها، أو صدى كتابةٍ سبقت — وتطبيقُها يُخفي متابعةً محفوظة.
 *     ولا تُرتَّب الصفوفُ بـ`updated_at`: هو `now()` بدايةَ المعاملة، فمعاملةٌ انتظرت
 *     قفلَ الصفّ تلتزم بعد أخرى وختمُها أقدم.
 *  ⑥ الحجبُ يكتبه الخادم: `user_blocks` ومشغّلُ مرآته يحدّثان `blocked_merchants`
 *     ويُسقطان المتابعة في المعاملة نفسِها. فهنا مرآتُه وحدها — ونيّةُ متابعةٍ للمتجر
 *     نفسِه تنتظر دورها تسقط معه، وإلّا أعادت متابعةَ متجرٍ حجبه صاحبُه. وما يقول الخادمُ
 *     في قراءته الطازجة إنه محجوبٌ لا يُتابَع: الحجبُ قد يلتزم بين النقرة وكتابتها.
 *  ⑦ الزائرُ لا يتابع: المتابعةُ صفٌّ في الحساب وبها تصل إشعاراتُ المتجر — وكانت للزائر
 *     ذاكرةً تضيع عند التحديث وبشارةً بتنبيهٍ لا يصل. فيُقال له أن يدخل.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { SmartAlertRule, UserProfile } from '../services/authService';
import { authService } from '../services/authService';
import {
    patchProfile, readAccountBasics, readProfileLists, writeListIfUnchanged, ProfileWriteError, profileWriteErrorFrom,
} from '../repositories/profileWrite';
import type { AccountBasics, ProfileLists, ProfilePatch } from '../repositories/profileWrite';
import { logger } from '../utils/logger';

/** ما يكتبه «حفظ» النماذج — القوائمُ لها كتّابُها، واللغةُ لها `setLanguage`. */
export type ProfileFieldsPatch = Omit<ProfilePatch, 'preferredLang'>;

/** نيّةُ نقرةٍ واحدة (①). */
type Op =
    | { list: 'follows'; id: string; on: boolean }
    | { list: 'alerts'; rule: SmartAlertRule; key: string; on: boolean };

/** حالُ حسابٍ واحد (④): ما عرفناه من الخادم (`null` = لم يُقرأ بعد) والنيّاتُ المنتظِرة. */
interface Account {
    follows: string[] | null;
    alerts: SmartAlertRule[] | null;
    blocked: string[] | null;
    ops: Op[];
    chain: Promise<unknown>;
    /** قراءةٌ طازجةٌ تنتظر دورها (⑤) — فعشرُ إشاراتٍ متتالية قراءةٌ واحدة. */
    syncing: boolean;
}

/** قراءةٌ وكتابةٌ مشروطة، وثلاثُ إعاداتٍ إن تغيّر الصفُّ بينهما (②). */
const MAX_TRIES = 4;

/**
 * مفتاحُ تنبيهٍ ذكيّ للمقارنة بالقيمة: المفاتيحُ مرتّبة لأن `jsonb` يُعيدها بترتيبه هو
 * لا بترتيب من كتبها — فتنبيهٌ كتبه البوتُ يساوي ما تعرضه الشاشة.
 */
export const ruleKey = (rule: unknown): string => JSON.stringify(rule, (_k, v) => (
    v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Record<string, unknown>)[k]]))
        : v));

/** النيّةُ فوق قائمة — والقائمةُ نفسُها (المرجعُ ذاتُه) إن كانت النيّةُ قائمةً فيها. */
const withFollow = (list: string[], op: { id: string; on: boolean }): string[] => {
    const has = list.includes(op.id);
    if (op.on) return has ? list : [...list, op.id];
    return has ? list.filter((x) => x !== op.id) : list;
};
const withAlert = (list: SmartAlertRule[], op: { rule: SmartAlertRule; key: string; on: boolean }): SmartAlertRule[] => {
    const has = list.some((r) => ruleKey(r) === op.key);
    if (op.on) return has ? list : [...list, op.rule];
    return has ? list.filter((r) => ruleKey(r) !== op.key) : list;
};

/** قائمةٌ فارغةٌ واحدة لا تُعدَّل أبداً (كلُّ تغييرٍ ينسخ): نشرُها ثانيةً لا يُعيد الرسم. */
const NONE: never[] = [];

/** ما تعرضه الشاشةُ لحسابٍ (③) — والزائرُ (لا حساب) قوائمُه فارغة. */
const shownOf = (acc: Account | undefined) => {
    let follows: string[] = acc?.follows ?? NONE;
    let alerts: SmartAlertRule[] = acc?.alerts ?? NONE;
    for (const op of acc?.ops ?? NONE) {
        if (op.list === 'follows') follows = withFollow(follows, op);
        else alerts = withAlert(alerts, op);
    }
    return { follows, alerts, blocked: acc?.blocked ?? NONE };
};

const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const sameRules = (a: readonly SmartAlertRule[], b: readonly SmartAlertRule[]) => (
    a.length === b.length && a.every((r, i) => ruleKey(r) === ruleKey(b[i])));
const sameList = (a: unknown[] | undefined, b: unknown[]) => a === b || JSON.stringify(a) === JSON.stringify(b);

interface Deps {
    user: (UserProfile & { synthetic?: boolean }) | null;
    userRef: MutableRefObject<any>;
    setUser: Dispatch<SetStateAction<any>>;
    setLanguageState: (lang: 'ar' | 'en') => void;
    /** اكتملت معرفةُ الجلسة؟ قبلها «بلا حساب» تحميلٌ لا زائر. */
    isAuthReady: boolean;
    /** نافذةُ التنبيه — تُمرَّر بمرجعٍ فلا تتبدّل هويّةُ الكتّاب مع كلّ رسم. */
    alertRef: MutableRefObject<(msg: string) => unknown>;
    /** مرآةُ رقم التواصل في ملفّ المتجر الذي تقرؤه صفحةُ المتجر (`updateProfile`). ثابتةُ الهويّة. */
    mirrorStoreContact?: (uid: string, contactPhone: string) => void;
}

export function useProfileWrites(d: Deps) {
    const { userRef, setUser, setLanguageState, alertRef, mirrorStoreContact } = d;
    const authReady = useRef(d.isAuthReady);
    useEffect(() => { authReady.current = d.isAuthReady; }, [d.isAuthReady]);

    // ④ الحالةُ هنا وحدها: لا كاتبَ آخر لها في السياق.
    const [followedMerchants, setFollowedMerchants] = useState<string[]>([]);
    const [smartAlerts, setSmartAlerts] = useState<SmartAlertRule[]>([]);
    const [blockedMerchants, setBlockedMerchants] = useState<string[]>([]);

    const accounts = useRef(new Map<string, Account>());
    const account = useCallback((uid: string): Account => {
        let acc = accounts.current.get(uid);
        if (!acc) {
            acc = { follows: null, alerts: null, blocked: null, ops: [], chain: Promise.resolve(), syncing: false };
            accounts.current.set(uid, acc);
        }
        return acc;
    }, []);

    /** الحسابُ الذي تعرض الحالةُ قوائمَه (`''` = زائر). */
    const shownFor = useRef('');

    const publish = useCallback((uid: string) => {
        if (uid !== shownFor.current) return;
        const v = shownOf(uid ? accounts.current.get(uid) : undefined);
        setFollowedMerchants(v.follows);
        setSmartAlerts(v.alerts);
        setBlockedMerchants(v.blocked);
        if (!uid) return;
        setUser((prev: any) => (prev && prev.id === uid && !(sameList(prev.followedMerchants, v.follows)
            && sameList(prev.smartAlerts, v.alerts) && sameList(prev.blockedMerchants, v.blocked))
            ? { ...prev, followedMerchants: v.follows, smartAlerts: v.alerts, blockedMerchants: v.blocked }
            : prev));
    }, [setUser]);

    // ④ تبدّلُ الحساب (دخولٌ · خروجٌ من أيّ طريق · تبديل): تُعرض قوائمُ الحاضر وحده، ولا
    //    يبقى في الذاكرة حسابٌ غيرُه إلّا لنيّةٍ لم تُكتب بعد.
    const uidNow: string = d.user?.id || '';
    useEffect(() => {
        if (shownFor.current === uidNow) return;
        shownFor.current = uidNow;
        for (const [k, acc] of accounts.current) {
            if (k !== uidNow && acc.ops.length === 0) accounts.current.delete(k);
        }
        publish(uidNow);
    }, [uidNow, publish]);

    const report = useCallback((e: unknown, where: string) => {
        const err = profileWriteErrorFrom(e);
        logger.error(`profile write failed (${where}):`, err.reason, err.detail);
        void alertRef.current('⚠️ ' + err.message);
        return err;
    }, [alertRef]);

    const learn = (acc: Account, row: ProfileLists) => {
        acc.follows = row.followedMerchants;
        acc.alerts = row.smartAlerts;
        acc.blocked = row.blockedMerchants;
    };

    /** ⑤ قراءةٌ طازجةٌ للصفّ في دوره — بعد ما سبقها من نيّات الحساب، فلا تسبق كتابةً ولا تُدهَس. */
    const sync = useCallback((uid: string, acc: Account) => {
        if (acc.syncing) return;
        acc.syncing = true;
        acc.chain = acc.chain.then(async () => {
            acc.syncing = false;   // إشارةٌ تصل أثناء القراءة قد تكون أحدثَ منها ⇒ قراءةٌ أخرى بعدها
            if (userRef.current?.id !== uid) return;
            const fresh = await readProfileLists(uid);
            if (userRef.current?.id !== uid) return;
            learn(acc, fresh);
            publish(uid);
        }).catch((e) => {
            // لا يُقال للمستخدم: لم يطلب شيئاً، والشاشةُ باقيةٌ على آخر ما عرفناه.
            logger.warn('profile lists re-read failed:', profileWriteErrorFrom(e).reason);
        });
    }, [userRef, publish]);

    /**
     * ⑤ قوائمُ وصلت من الخادم بلا طلبٍ منّا. `undefined` لقائمةٍ = لم تصل (صدىً بلا العمود).
     * تصير الأساسَ إن لم نعرف شيئاً بعد، وإن خالفت ما نعرفه قُرئ الصفُّ طازجاً — لا تُطبَّق.
     * وهويّتُها لا تتبدّل: أثرا الإقلاع والريل‑تايم في `AppContext` يُركَّبان مرّةً فيحملان
     * أوّلَ نسخةٍ منها، فلا يدخل تبعيّاتِها إلّا ثابت (⑱ في `test-profile-writes.js` يقيسه).
     */
    const listsLoaded = useCallback((uid: string, p: {
        followedMerchants?: unknown; smartAlerts?: unknown; blockedMerchants?: unknown;
    }) => {
        if (!uid) return;
        const acc = account(uid);
        let differs = false;
        if (Array.isArray(p.followedMerchants)) {
            if (acc.follows === null) acc.follows = p.followedMerchants as string[];
            else differs ||= !sameIds(acc.follows, p.followedMerchants as string[]);
        }
        if (Array.isArray(p.smartAlerts)) {
            if (acc.alerts === null) acc.alerts = p.smartAlerts as SmartAlertRule[];
            else differs ||= !sameRules(acc.alerts, p.smartAlerts as SmartAlertRule[]);
        }
        if (Array.isArray(p.blockedMerchants)) {
            if (acc.blocked === null) acc.blocked = p.blockedMerchants as string[];
            else differs ||= !sameIds(acc.blocked, p.blockedMerchants as string[]);
        }
        publish(uid);
        if (differs) sync(uid, acc);
    }, [account, publish, sync]);

    /** ② كتابةُ نيّةٍ واحدة في دورها. `false` = لم تُكتب (والسببُ قيل إن كان للحاضر). */
    const write = useCallback(async (uid: string, acc: Account, op: Op): Promise<boolean> => {
        const finish = (ok: boolean) => {
            const i = acc.ops.indexOf(op);
            if (i >= 0) acc.ops.splice(i, 1);
            publish(uid);
            return ok;
        };
        // نيّةُ حسابٍ لم يعد الحاضرَ لا تُكتب بجلسة غيره، ونيّةٌ أسقطها الحجبُ لا تُكتب.
        const stale = () => userRef.current?.id !== uid || !acc.ops.includes(op);
        try {
            for (let tries = 0; tries < MAX_TRIES; tries++) {
                if (stale()) return finish(false);
                const fresh = await readProfileLists(uid);
                if (stale()) return finish(false);
                learn(acc, fresh);
                if (op.list === 'follows' && op.on && fresh.blockedMerchants.includes(op.id)) {   // ⑥ الحجبُ يسبق
                    // 🔴 v17.32 (SC-5) — ويُقال لماذا: كانت المتابعةُ تختفي من الشاشة بلا كلمة. (و`stale()` قبلها بلا انتظارٍ
                    //    بينهما، فالحاضرُ صاحبُ النيّة.) وحجبٌ من هذا الجهاز يُسقط النيّةَ قبل هنا بلا رسالة (`setBlockMerchant`).
                    void alertRef.current('⚠️ ' + new ProfileWriteError('follow_blocked').message);
                    return finish(false);
                }
                const before = op.list === 'follows' ? fresh.followedMerchants : fresh.smartAlerts;
                const after = op.list === 'follows' ? withFollow(fresh.followedMerchants, op) : withAlert(fresh.smartAlerts, op);
                if (after === before) return finish(true);          // النيّةُ قائمةٌ في الخادم أصلاً
                const wrote = await writeListIfUnchanged(uid, op.list === 'follows' ? 'followed_merchants' : 'smart_alerts', after, fresh.at);
                if (wrote) { learn(acc, wrote); return finish(true); }
                // تغيّر الصفُّ بين القراءة والكتابة ⇒ يُقرأ ثانيةً وتُبنى النيّةُ على ما وُجد.
            }
            throw new ProfileWriteError('not_saved', 'the profile row kept changing between read and write');
        } catch (e) {
            finish(false);
            if (userRef.current?.id === uid) report(e, op.list === 'follows' ? 'follow' : 'alert');
            return false;
        }
    }, [publish, userRef, report, alertRef]);

    /** ③ تُضاف النيّةُ فتظهر فوراً، وتُكتب بعد ما قبلها من نيّات الحساب نفسِه. */
    const enqueue = useCallback((uid: string, op: Op): Promise<boolean> => {
        const acc = account(uid);
        acc.ops.push(op);
        publish(uid);
        const job = acc.chain.then(() => write(uid, acc, op));
        acc.chain = job.catch(() => undefined);
        return job;
    }, [account, publish, write]);

    /** متابعةُ متجرٍ أو إلغاؤها كما طلبها الزرّ. `true` = هي الآن في الحساب. */
    const setFollowMerchant = useCallback((merchantId: string, follow: boolean): Promise<boolean> => {
        const uid: string = userRef.current?.id || '';
        if (!uid) {   // ⑦ زائرٌ — أو جلسةٌ لم تكتمل معرفتُها بعد
            void alertRef.current(new ProfileWriteError(authReady.current ? 'follow_sign_in' : 'loading').message);
            return Promise.resolve(false);
        }
        return enqueue(uid, { list: 'follows', id: merchantId, on: follow });
    }, [userRef, alertRef, enqueue]);

    /** ⑥ مرآةٌ محلّيّة بعد أن كتب `blockService` الحجبَ أو رفعَه في القاعدة. */
    const setBlockMerchant = useCallback(async (merchantId: string, blocked: boolean): Promise<void> => {
        const uid: string = userRef.current?.id || '';
        if (!uid) return;
        const acc = account(uid);
        acc.blocked = withFollow(acc.blocked ?? [], { id: merchantId, on: blocked });
        if (blocked) {
            acc.ops = acc.ops.filter((o) => !(o.list === 'follows' && o.id === merchantId));
            if (acc.follows) acc.follows = withFollow(acc.follows, { id: merchantId, on: false });
        }
        publish(uid);
    }, [userRef, account, publish]);

    const addSmartAlert = useCallback((rule: SmartAlertRule): Promise<boolean> => {
        const uid: string = userRef.current?.id || '';
        if (!uid) { report(new ProfileWriteError('loading'), 'alert-add'); return Promise.resolve(false); }
        return enqueue(uid, { list: 'alerts', rule, key: ruleKey(rule), on: true });
    }, [userRef, report, enqueue]);

    /** يحذف التنبيهَ الذي نُقر صفُّه — بقيمته لا بموضعه. */
    const removeSmartAlert = useCallback((rule: SmartAlertRule): Promise<boolean> => {
        const uid: string = userRef.current?.id || '';
        if (!uid) { report(new ProfileWriteError('loading'), 'alert-remove'); return Promise.resolve(false); }
        return enqueue(uid, { list: 'alerts', rule, key: ruleKey(rule), on: false });
    }, [userRef, report, enqueue]);

    /**
     * لغةُ الواجهة تتبدّل فوراً على الجهاز، وتُحفظ في الحساب لأن البوتين والبريدَ
     * وإشعاراتِ الجوّال تُكتب بها. وفشلُ الحفظ يُقال: الواجهةُ تبقى على ما اختار،
     * لكنّ رسائله ستصل بلغته السابقة حتى يُحفظ. والكتاباتُ في دورٍ واحد: نقرتان
     * سريعتان لا تلتزمان بغير ترتيبهما.
     */
    const langChain = useRef<Promise<unknown>>(Promise.resolve());
    const setLanguage = useCallback((lang: 'ar' | 'en') => {
        setLanguageState(lang);
        const uid: string | undefined = userRef.current?.id;
        if (!uid) return;
        setUser((prev: any) => (prev ? { ...prev, preferredLang: lang } : prev));
        const job = langChain.current.then(() => patchProfile(uid, { preferredLang: lang }));
        langChain.current = job.catch(() => undefined);
        job.catch((e) => {
            const err = profileWriteErrorFrom(e);
            logger.error('profile write failed (language):', err.reason, err.detail);
            void alertRef.current('⚠️ ' + (lang === 'en'
                ? 'The app language changed on this device, but it was not saved to your account, so your messages will keep arriving in the previous language. ' + err.message
                : 'تغيّرت لغةُ الواجهة على هذا الجهاز، لكنّها لم تُحفظ في حسابك، فستصلك رسائلُك باللغة السابقة. ' + err.message));
        });
    }, [setLanguageState, userRef, setUser, alertRef]);

    /**
     * حفظُ حقول النماذج: يُنتظر، ويرمي `ProfileWriteError` بسببه (فيعرضه المنادي)،
     * ولا يُحدَّث الحسابُ في الواجهة إلّا بعد أن تقول القاعدة نعم.
     * `expectId`: الحسابُ الذي كُتب النموذجُ له. 🔴 v17.32 (STA-1) — تبويبٌ آخر يخرج ويدخل بحسابٍ آخر فيتبدّل
     * الحسابُ هنا في مكانه والنموذجُ مفتوح؛ فما كُتب لمتجرٍ كان يُحفظ في صفّ الحساب الجديد. يرمي `account_changed`.
     * 🪤 ويُسأل معه ذاكرةُ الجلسة (`authService.getUser()`): يكتبها مستمعُ الدخول لحظةَ الحدث، و`userRef` يتبعها بعد الرسم.
     */
    // 🔴 v17.32 (SEG32-4) — `expectId` إلزاميٌّ في النوع: كلُّ نموذجٍ يقول لمن مُلئ. كان اختيارياً فنسيه أربعةُ نماذج
    //    (الاسم · الساعات · الدبّوس · أكمل بياناتك)، فكتب كلٌّ منها ما كُتب لحسابٍ في صفّ حسابٍ تبدّل في مكانه.
    //    ويبقى التنفيذُ يتسامح مع غيابه (اختباراتٌ بلا أنواع تنادي بلا معرّف) — والنوعُ هو الحارس.
    const updateProfile = useCallback(async (data: ProfileFieldsPatch, expectId: string): Promise<void> => {
        const uid: string | undefined = userRef.current?.id;
        if (expectId !== undefined && (uid !== expectId || (authService.getUser()?.id ?? uid) !== expectId)) {
            throw new ProfileWriteError('account_changed');
        }
        if (!uid) throw new ProfileWriteError('loading');
        await patchProfile(uid, data);
        const defined = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
        const mem = authService.getUser();
        if (mem && mem.id === uid) authService.setUser({ ...mem, ...defined } as UserProfile);
        setUser((prev: any) => (prev && prev.id === uid ? { ...prev, ...defined } : prev));
        // 🔴 v17.32 — وصفحةُ المتجر تقرأ رقمَ التواصل من ملفّ المتجر في الذاكرة لا من الحساب: يُعكس هنا بعد أن
        //    قالت القاعدةُ نعم، موضعاً واحداً لكلّ نموذجٍ يكتبه. كانت ثلاثةُ نماذج تعكسه بأيديها و«أكمل بياناتك» لا.
        if (typeof defined.contactPhone === 'string') mirrorStoreContact?.(uid, defined.contactPhone);
    }, [userRef, setUser, mirrorStoreContact]);

    /**
     * v17.47 — جوّالٌ حفظه الخادمُ نفسُه بعد أن صحّ رمزُه (`hooks/useMerchantOtp.ts`): تُحدَّث به الواجهةُ من صفّ الحساب ولا
     * يُكتب ثانيةً، ومعه رقمُ التواصل — ينقله الخادمُ حين كان هو الجوّالَ نفسَه. يُعيد الصفَّ كما قُرئ، ويرمي كأخيه.
     * 🪤 وصاحبُ الجلسة يُسأل بعد القراءة أيضاً: تبدّلُه وهي في الطريق يكتب جوّالَ الأوّل في شاشة الثاني.
     */
    const refreshPhones = useCallback(async (expectId: string): Promise<AccountBasics> => {
        const still = () => userRef.current?.id === expectId && (authService.getUser()?.id ?? expectId) === expectId;
        if (!still()) throw new ProfileWriteError('account_changed');
        const row = await readAccountBasics(expectId);
        if (!still()) throw new ProfileWriteError('account_changed');
        const phones = { phone: row.phone, contactPhone: row.contactPhone };
        const session = authService.getUser();
        if (session) authService.setUser({ ...session, ...phones });
        setUser((prev: any) => (prev && prev.id === expectId ? { ...prev, ...phones } : prev));
        mirrorStoreContact?.(expectId, row.contactPhone);
        return row;
    }, [userRef, setUser, mirrorStoreContact]);

    return {
        followedMerchants, smartAlerts, blockedMerchants,
        setFollowMerchant, setBlockMerchant, addSmartAlert, removeSmartAlert,
        setLanguage, updateProfile, refreshPhones, listsLoaded,
    };
}
