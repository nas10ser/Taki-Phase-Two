/**
 * useFavorites — المفضّلة (v17.54): للزائر على جهازه، وللمسجَّل في حسابه.
 * ═════════════════════════════════════════════════════════════════════
 * كانت في السياق، وتكتبها أربعةُ مسارات لا يعرف أحدُها ما كتبه الآخر: جوابُ الخادم، وعلامةُ الحفظ، وخبرٌ من جهازٍ
 * آخر، وخروجُ الحساب.
 *
 * 🔴 القائمةُ تتبع الحسابَ الظاهر (`me`) من نفسها: للدخول مساراتٌ لا تمرّ كلُّها بتحميل القوائم (جلسةٌ تجدّدت بعد انقطاع)، وبين
 *    ظهور الاسم ووصول الصفّ وقتٌ يُضغط فيه. فمن ضغط وهو داخلٌ كُتب له، ولا يبقى على الجهاز لمن بعده.
 * 🪤 جوابٌ سُئل قبل الضغطة لا يمحوها: كانت العلامةُ تنطفئ والعرضُ محفوظٌ في القاعدة.
 * 🪤 وجوابٌ وصل بعد خروج صاحبه لا يُرسم لمن بعده على الجهاز نفسه، ولا يُكتب في نسخته المحفوظة.
 * 🪤 وما حفظه الزائرُ يُنسب إلى الحساب الذي دخل به قبل أن يُرسل (`claim`): كان يبقى للزائر إن انقطع الإنترنت، فيُكتب
 *    في حساب من يدخل بعده. ويُرسل مرّةً واحدةً في الوقت نفسه، وما أزاله صاحبُه بيده لا يُرسل ولا يعود.
 * 🪤 و«لم تحفظ أي عرض» جوابٌ من الخادم لا صمتُه. `ready`: ما على الشاشة قائمتُه كلُّها، من الخادم أو من آخر جوابٍ حُفظ له.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { userRepository } from '../repositories/userRepository';
import { guestFavorites } from '../utils/favoritesStore';
import { readSnapshot, writeSnapshot } from '../utils/snapshotCache';

export type FavoritesState = 'loading' | 'ready' | 'failed';
interface Shown { uid: string | null; ids: string[]; state: FavoritesState }
/** ما سُمع عن عرضٍ بعد آخر سؤال: ضغطةٌ هنا (`sent`: وصلت الخادمَ) أو خبرٌ من جهازٍ آخر. */
interface Heard { on: boolean; sent: boolean; at: number }
export interface FavoriteChange { eventType: string; new?: { deal_id?: string }; old?: { deal_id?: string } }

export function useFavorites(me: string | undefined) {
    const [first] = useState<Shown>(() => ({ uid: null, ids: guestFavorites.read(), state: 'ready' }));
    const now = useRef<Shown>(first);
    const [shown, setShown] = useState<Shown>(first);
    const heard = useRef(new Map<string, Heard>()), step = useRef(0), drawn = useRef(0);
    const trips = useRef(new Map<string, Promise<void>>());

    const saved = useMemo(() => {
        const put = (next: Partial<Shown>) => { now.current = { ...now.current, ...next }; setShown(now.current); };
        /** ما على الشاشة ومعه نسختُه على الجهاز. والناقصُ لا يُحفظ نسخةً: يُقرأ بعدها كأنه القائمةُ كلُّها. */
        const keep = (ids: string[], more: Partial<Shown> = {}) => {
            put({ ...more, ids });
            const { uid, state } = now.current;
            if (!uid) guestFavorites.write(ids); else if (state === 'ready') writeSnapshot('fav_' + uid, ids);
        };
        const without = (id: string) => now.current.ids.filter(x => x !== id);
        const withIt = (id: string) => (now.current.ids.includes(id) ? now.current.ids : [...now.current.ids, id]);

        /** ما حفظه زائراً يُكتب في حسابه. رحلةٌ واحدةٌ في الوقت نفسه: اثنتان تُعيد أولاهما ما أُزيل بعد الثانية. */
        const send = (uid: string): Promise<void> => {
            const going = trips.current.get(uid);
            if (going || !guestFavorites.owed(uid).length) return going ?? Promise.resolve();
            const trip = userRepository.mergeFavorites(uid, () => guestFavorites.owed(uid)).then(({ kept, refused }) => {
                trips.current.delete(uid);
                const mine = guestFavorites.owed(uid);
                guestFavorites.settled(uid, [...kept, ...refused]);
                if (now.current.uid !== uid) return;
                // وصلت بعد أن سُئل عن القائمة: جوابُها لا يعرفها. وما رُفض (عرضٌ حُذف) لا يبقى أمامه كأنه محفوظ.
                const learn = (ids: string[], on: boolean) => ids.forEach(id => { if (mine.includes(id) && !heard.current.has(id)) heard.current.set(id, { on, sent: true, at: ++step.current }); });
                learn(kept, true); learn(refused, false);
                if (refused.some(id => mine.includes(id) && now.current.ids.includes(id))) keep(now.current.ids.filter(id => !refused.includes(id)));
            });
            trips.current.set(uid, trip);
            return trip;
        };

        /** `false`: لم يصل الجواب. */
        const ask = async (uid: string): Promise<boolean> => {
            const mine = ++step.current;
            void send(uid);
            const ids = await userRepository.getFavorites(uid);
            if (now.current.uid !== uid || mine < drawn.current) return true;
            if (!ids) { if (now.current.state === 'loading') put({ state: 'failed' }); return false; }
            drawn.current = mine;
            const all = new Set([...ids, ...guestFavorites.owed(uid)]);      // ما لم يصل بعدُ ممّا حفظه زائراً يبقى أمامه
            heard.current.forEach(({ on, sent, at }, id) => {
                if (sent && at < mine) heard.current.delete(id);             // سُئل الخادمُ بعدها: الجوابُ يعرفها
                else if (on) all.add(id); else all.delete(id);
            });
            keep([...all], { state: 'ready' });
            return true;
        };

        const clear = () => { heard.current.clear(); drawn.current = ++step.current; put({ uid: null, ids: guestFavorites.read(), state: 'ready' }); };
        const refresh = (): Promise<boolean> => {
            const { uid, state } = now.current;
            if (!uid) return Promise.resolve(true);
            if (state === 'failed') put({ state: 'loading' });
            return ask(uid);
        };

        return {
            clear, refresh,
            /** الحسابُ الظاهرُ تغيّر: ما حُفظ له على الجهاز من المرّة السابقة، ثمّ جوابُ الخادم. */
            follow: (uid: string | null) => {
                if (now.current.uid === uid) return;
                clear();
                if (!uid) return;
                const owed = guestFavorites.claim(uid), kept = readSnapshot<string[]>('fav_' + uid) ?? [];
                put({ uid, ids: [...new Set([...kept, ...owed])], state: kept.length ? 'ready' : 'loading' });
                void ask(uid);
            },
            /** عاد الإنترنت: ما تعذّر، وما لم يُرسل. */
            online: () => { const { uid, state } = now.current; if (uid && (state !== 'ready' || guestFavorites.owed(uid).length)) void refresh(); },
            has: (id: string) => now.current.ids.includes(id),
            toggle: async (id: string): Promise<void> => {
                const { uid, ids } = now.current, on = !ids.includes(id);
                keep(on ? withIt(id) : without(id));
                if (!uid) return;
                const tap: Heard = { on, sent: false, at: ++step.current };
                heard.current.set(id, tap);
                if (!on) guestFavorites.settled(uid, [id]);
                await trips.current.get(uid);
                const ok = on ? await userRepository.addFavorite(uid, id) : await userRepository.removeFavorite(uid, id);
                if (heard.current.get(id) !== tap) return;                   // ضُغطت بعدها، أو خرج الحساب
                if (ok) { heard.current.set(id, { on, sent: true, at: ++step.current }); return; }
                heard.current.delete(id);
                keep(on ? without(id) : withIt(id));                         // رُفضت: يرجع هذا العرضُ وحده
            },
            change: ({ eventType, new: added, old: removed }: FavoriteChange) => {
                const on = eventType === 'INSERT', id = on ? added?.deal_id : eventType === 'DELETE' ? removed?.deal_id : undefined;
                if (!now.current.uid || !id || heard.current.get(id)?.sent === false) return;
                heard.current.set(id, { on, sent: true, at: ++step.current });
                if (on !== now.current.ids.includes(id)) keep(on ? withIt(id) : without(id));
            },
        };
    }, []);

    // قبل أن تُرسم الشاشةُ باسمه، وبعد كلّ رسمة: لا ضغطةَ بين دخوله وقائمته
    useLayoutEffect(() => { saved.follow(me ?? null); });
    useEffect(() => { window.addEventListener('online', saved.online); return () => window.removeEventListener('online', saved.online); }, [saved]);

    return { favorites: shown.ids, favoritesState: shown.state, saved };
}
