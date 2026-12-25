#!/usr/bin/env node
/**
 * test-alert-tone.js — الطلبُ يُسمع حتى يُجاب (v16.58 ⇐ أُعيدت كتابتُه في v17.47)
 *
 * بلاغُ ناصر (٢٥ ديسمبر ٢٠٢٦): «عندي حجز منتج جديد من اي مشتري لابد انه في حساب التاجر
 * من النغمة تبقى شغاله ولا تنطفي الا في حال اكد استلام الطلب او الغاه».
 *
 * 🔴 وكان هذا الاختبارُ أخضرَ والإنذارُ صامتٌ على كلّ جوّال: لمستُه حدثٌ واحد، واللمسةُ
 *    الحقيقيّة عدّةُ أحداث تتداخل بينها تجربتا الإذن فيبقى الصوتُ مكتوماً. فالمتصفّحُ
 *    الوهميُّ هنا (`lib/fakeAudio`) بقواعده كما تُنفَّذ، ويُقاس **ما سُمع** لا ما نُودي.
 *
 * وكلُّ حالةٍ تُسقطها كسرةٌ في الكود تخصّها.
 */
'use strict';
process.exitCode = 1;
const React = require('react');
const { read, makeLoader, live } = require('./lib/realModules');
const { browser } = require('./lib/fakeAudio');

const SOUND = 'src/services/notificationSound.ts';
const HOOK = 'src/hooks/useOrderAlertTone.ts';
const ALARM = '/order-alarm.mp3', TONE = '/notify.mp3';
const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN;
const orders = (n) => Array.from({ length: n }, (_, i) => `order:${i + 1}`);

const NAMES = {
    quiet: 'أوّلُ لمسةٍ بلا طلبٍ لا يُسمع منها شيء',
    after: 'لمسةٌ ثمّ طلب: يُسمع من أوّله بلا انقطاع',
    before: 'طلبٌ قبل أوّل لمسة: يُسمع من اللمسة',
    during: 'طلبٌ وصل والإذنُ يُؤخذ: يُسمع',
    swipe: 'والتمريرُ بالإصبع لا يضيّع الإذنَ على اللمسة بعده',
    app: 'وفي التطبيق يرنّ بلا لمسة، واللمسةُ لا تُسكته',
    forgets: 'ومتصفّحٌ لا يحفظ الإذنَ يُسمِع الطلبَ داخل اللمسة نفسِها',
    hours: 'خمسُ ساعاتٍ بلا سقف',
    interrupted: 'ومكالمةٌ أو زرُّ الوسائط تُوقفه: يعود وحده',
    away: 'خرج من التطبيق وعاد: يُسمع لحظةَ عودته',
    stuck: 'وملفٌّ انقطع في منتصفه يُحمَّل من جديد',
    slow: 'وملفٌّ بطيءُ التحميل يُنتظر ولا يُعاد من أوّله',
    missing: 'وملفٌّ لا يصل: تُلَفّ نغمةُ الإشعار مكانه',
    many: 'ثلاثون طلباً إنذارٌ واحد، والتحديثُ لا يُعيده من أوّله',
    partly: 'أُجيب واحدٌ وبقي غيرُه: يرنّ',
    answered: 'أُجيب الأخير: يسكت فوراً ولا يبقى مؤقّت',
    race: 'أُجيب والصوتُ لم يبدأ بعد: لا يبدأ',
    again: 'وطلبٌ جديدٌ بعد الصمت يرنّ بلا لمسة',
    tone: 'نغمةُ الإشعار تُسمع مرّةً، ولا تُعزف فوق الإنذار',
    who: 'ومن يرنّ عنده: التاجرُ وحده، وعلى ما لم يُجَب',
    out: 'والخروجُ من الحساب يُسكته',
};

const cases = async (patched = {}) => {
    const got = {};
    const open = (opts) => {
        const b = browser(opts);
        const load = makeLoader({ patched, globals: b.globals });
        const S = load(SOUND.replace('.ts', ''));
        return { b, S, load };
    };
    const ready = async (opts) => { const o = open(opts); o.S.unlockSound(); await o.b.tap(); await o.b.run(200); return o; };
    /** كم سُمع من الإنذار في هذه المدّة؟ */
    const during = async (b, ms, src = ALARM) => { const was = b.heard(src); await b.run(ms); return b.heard(src) - was; };
    let o;

    o = await ready();
    got.quiet = b0(o) && o.b.els.length === 2 && o.b.els.every((a) => a.ok && !a.muted && a.paused);

    o = await ready();
    o.S.syncOrderAlarm(orders(1));
    got.after = await during(o.b, MIN) > MIN - 100 && o.S.isAlarmRinging();

    o = open(); o.S.unlockSound(); o.S.syncOrderAlarm(orders(1));
    const blocked = await during(o.b, 10 * SEC);
    await o.b.tap();
    got.before = blocked === 0 && await during(o.b, MIN) > MIN - 300;

    o = open(); o.S.unlockSound();
    const tapping = o.b.tap(); o.S.syncOrderAlarm(orders(1)); await tapping;
    const mid = open(); mid.S.unlockSound(); await mid.b.tap(); mid.S.syncOrderAlarm(orders(1));   // التجربةُ لم تُستوفَ
    got.during = await during(o.b, MIN) > MIN - 300 && await during(mid.b, MIN) > MIN - 300;

    o = open(); o.S.unlockSound(); await o.b.swipe(); await o.b.run(SEC); await o.b.tap(); await o.b.run(SEC);
    o.S.syncOrderAlarm(orders(1));
    got.swipe = await during(o.b, MIN) > MIN - 100;

    o = open({ autoplay: true }); o.S.unlockSound(); o.S.syncOrderAlarm(orders(1));
    const untouched = await during(o.b, MIN);
    await o.b.tap(); const at = o.b.of(ALARM)[0].at;
    got.app = untouched > MIN - 100 && await during(o.b, MIN) === MIN && at > 0;

    o = open({ forgets: true }); o.S.unlockSound(); o.S.syncOrderAlarm(orders(1));
    await o.b.run(SEC); await o.b.tap();
    got.forgets = await during(o.b, MIN) > MIN - 300;

    o = await ready(); o.S.syncOrderAlarm(orders(1));
    got.hours = await during(o.b, 5 * HOUR) > 5 * HOUR - 100;

    o = await ready(); o.S.syncOrderAlarm(orders(1)); await o.b.run(10 * SEC); o.b.interrupt();
    got.interrupted = await during(o.b, 10 * SEC) > 6 * SEC;

    o = await ready(); o.S.syncOrderAlarm(orders(1)); await o.b.run(10 * SEC); await o.b.leave();
    const gone = await during(o.b, MIN);
    await o.b.comeBack();
    got.away = gone === 0 && await during(o.b, SEC) > SEC - 100;

    o = await ready(); o.S.syncOrderAlarm(orders(1)); await o.b.run(10 * SEC); o.b.of(ALARM)[0].stuck = true;
    got.stuck = await during(o.b, MIN) > 30 * SEC;

    o = open({ autoplay: true, slow: 12 * SEC }); o.S.unlockSound(); o.S.syncOrderAlarm(orders(1));
    got.slow = await during(o.b, MIN) > 45 * SEC;

    o = open({ autoplay: true, missing: [ALARM] }); o.S.unlockSound(); o.S.syncOrderAlarm(orders(1));
    got.missing = await during(o.b, MIN, TONE) > MIN - 5 * SEC;

    o = await ready(); o.S.syncOrderAlarm(orders(30)); await o.b.run(2 * SEC);
    const before = o.b.of(ALARM)[0].at;
    o.S.syncOrderAlarm(orders(30)); o.S.syncOrderAlarm(orders(31));
    got.many = o.b.of(ALARM).length === 1 && before > SEC && o.b.of(ALARM)[0].at === before && await during(o.b, MIN) === MIN;

    o.S.syncOrderAlarm(orders(31).slice(1));
    got.partly = await during(o.b, MIN) === MIN;

    o.S.syncOrderAlarm([]);
    got.answered = await during(o.b, HOUR) === 0 && o.b.timers() === 0 && !o.S.isAlarmRinging();

    o = await ready(); o.S.syncOrderAlarm(orders(1)); o.S.syncOrderAlarm([]);
    const trial = open(); trial.S.unlockSound(); await trial.b.tap(); trial.S.syncOrderAlarm(orders(1)); trial.S.syncOrderAlarm([]);
    got.race = await during(o.b, MIN) === 0 && await during(trial.b, MIN) === 0 && trial.b.els.every((a) => !a.muted && a.paused);

    o.S.syncOrderAlarm(['order:جديد']);
    got.again = await during(o.b, MIN) > MIN - 100;

    o = await ready(); o.S.playSound(); await o.b.run(5 * SEC);
    const once = o.b.heard(TONE);
    o.S.syncOrderAlarm(orders(1)); await o.b.run(5 * SEC); o.S.playSound();
    const over = await during(o.b, 5 * SEC, TONE);
    const app = open({ autoplay: true }); app.S.unlockSound(); app.S.playSound(); await app.b.run(100); await app.b.tap();   // لمسةٌ في وسطها
    got.tone = once > 300 && once <= 392 && over === 0 && await during(app.b, 5 * SEC, TONE) > 300;

    // الخطّافُ كما يناديه التطبيق
    const { b, load } = open({ autoplay: true });
    const { useOrderAlertTone } = load(HOOK.replace('.ts', ''));
    const Shop = (p) => { useOrderAlertTone(p.bookings, p.me); return React.createElement('i', null); };
    const rings = async (bookings, me = 'me') => {
        const ui = live(Shop, { bookings, me }); const n = await during(b, 5 * SEC); ui.close(); return n > 4 * SEC;
    };
    const order = (status, storeId = 'me') => ({ barcode: `${status}1`, status, userId: 'x', deal: { storeId } });
    got.who = await rings([order('completed'), order('pending')])
        && !await rings([order('pending', 'غيري')]) && !await rings(undefined)
        && !await rings(['acknowledged', 'completed', 'cancelled', 'expired'].map((s) => order(s)));
    const props = { bookings: [order('pending')], me: 'me' };
    const shop = live(Shop, props);
    const inside = await during(b, 5 * SEC);
    props.me = undefined; shop.draw();                 // خرج، والشاشةُ مفتوحة
    const outside = await during(b, MIN);
    props.me = 'me'; shop.draw(); await b.run(SEC); shop.close();   // أُزيلت الشاشةُ كلُّها
    got.out = inside > 4 * SEC && outside === 0 && await during(b, MIN) === 0;
    return got;
};
/** لم يُسمع شيءٌ من الملفّين. */
const b0 = ({ b }) => b.heard(ALARM) === 0 && b.heard(TONE) === 0;

const BREAKS = [
    ['الكتمُ لا يُرفع (ما أسكت الجوّالات)', SOUND, "        a.muted = false;\n        if (a === alarm) ring();", '        if (a === alarm) ring();', 'quiet race tone'],
    ['اللمسةُ تقطع نغمةً تُعزف', SOUND, 'granted.has(a) || !a.paused', 'granted.has(a)', 'tone'],
    ['الإذنُ يُطلب من أحداثٍ لا تمنحه (القديم)', SOUND, "['pointerup', 'touchend', 'mousedown', 'click', 'keydown']", "['pointerdown', 'touchstart', 'keydown']", 'quiet after before during swipe forgets hours interrupted away stuck many partly again tone'],
    ['التجربةُ تُسمع', SOUND, '!a.paused) return;\n    a.muted = true;', '!a.paused) return;', 'quiet tone'],
    ['ما وصل أثناء التجربة يُنسى', SOUND, '        if (a === alarm) ring();   //', '        //', 'during'],
    ['لمسةٌ تكتفي بالتجربة والطلبُ ينتظر', SOUND, 'if (alarmKeys.length) ring(); else tryQuietly(alarmEl());', 'tryQuietly(alarmEl());', 'forgets'],
    ['لمسةٌ توقف ما يرنّ (القديم)', SOUND, "        if (alarmKeys.length) ring(); else tryQuietly(alarmEl());", "        if (alarm) { alarm.pause(); }\n        tryQuietly(alarmEl());", 'app forgets'],
    ['سقفُ ساعة (القديم)', SOUND, 'const lookAfter = (): void => {\n', 'const lookAfter = (): void => {\n    if (Date.now() > 1e6 + 3600000) { stopOrderAlarm(); return; }\n', 'hours'],
    ['لا أحدَ يراقب', SOUND, 'watch = setInterval(lookAfter, WATCH_MS)', 'watch = setInterval(() => {}, WATCH_MS)', 'interrupted stuck'],
    ['العودةُ لا تُسمِع', SOUND, "document.addEventListener('visibilitychange', back)", "document.addEventListener('x', back)", 'away'],
    ['المنقطعُ يُترك', SOUND, 'if (still >= STILL_TIMES) {', 'if (still < 0) {', 'stuck'],
    ['والبطيءُ يُعاد تحميلُه قبل أن يصل', SOUND, 'STILL_TIMES = 6', 'STILL_TIMES = 1', 'slow'],
    ['لا بديلَ للملفّ الغائب', SOUND, '                    alarm.src = TONE_SRC;\n', '', 'missing'],
    ['الإنذارُ لا يُلَفّ', SOUND, 'make(ALARM_SRC, true)', 'make(ALARM_SRC, false)', 'after before during swipe app forgets hours stuck slow many partly again'],
    ['كلُّ تحديثٍ يُعيده من أوّله', SOUND, 'const a = alarmKeys.length ? alarmEl() : null;\n    if (!a || !a.paused) return;', 'const a = alarmKeys.length ? alarmEl() : null;\n    if (!a) return;', 'app stuck many'],
    ['الإسكاتُ لا يُسكت', SOUND, 'try { alarm.pause(); alarm.currentTime = 0; }', 'try { alarm.currentTime = 0; }', 'answered race who out'],
    ['والمؤقّتُ يبقى بعده', SOUND, 'clearInterval(watch); ', '', 'answered'],
    ['والإشعارُ يُعزف فوق الإنذار', SOUND, 'if (isAlarmRinging()) return;', '', 'tone'],
    ['والمستلَمُ يرنّ', HOOK, "b?.status === 'pending' &&", "b?.status !== 'cancelled' &&", 'who'],
    ['والمشتري يرنّ عنده', HOOK, ' && b?.deal?.storeId === userId', '', 'who'],
    ['والخروجُ لا يُسكته', HOOK, 'if (!userId) { stopOrderAlarm(); return; }', 'if (!userId) return;', 'out'],
    ['وإزالةُ الشاشة لا تُسكته', HOOK, 'useEffect(() => () => { stopOrderAlarm(); }, []);', '', 'out'],
];

(async () => {
    let bad = 0;
    const say = (ok, name, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}${ok || !why ? '' : `\n      ${why}`}`); if (!ok) bad++; };
    console.log('\nالطلبُ يُسمع حتى يُجاب');
    const got = await cases();
    for (const [k, name] of Object.entries(NAMES)) say(got[k] === true, name, `${k} = ${got[k]}`);

    console.log('🔨 كسرات');
    const fellOnce = new Set();
    for (const [name, file, from, to, want] of BREAKS) {
        const src = read(file);
        if (src.split(from).length !== 2) { say(false, name, `المرساةُ ${src.split(from).length - 1} مرّة`); continue; }
        let fell;
        try { const g = await cases({ [file]: src.replace(from, () => to) }); fell = Object.keys(NAMES).filter((k) => g[k] !== true); } catch (e) { fell = [`رمت: ${e.message.slice(0, 120)}`]; }
        fell.forEach((k) => fellOnce.add(k));
        say(fell.join(' ') === want, name, `سقط: ${fell.join(' ') || 'لا شيء'} · المتوقَّع: ${want}`);
    }
    const never = Object.keys(NAMES).filter((k) => !fellOnce.has(k));
    say(!never.length, 'وكلُّ حالةٍ أسقطتها كسرة', never.join(' '));
    console.log(bad ? `\n❌ ${bad} فاشلاً\n` : `\n✅ ${Object.keys(NAMES).length} حالةً · ${BREAKS.length} كسرة\n`);
    process.exitCode = bad ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
