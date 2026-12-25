/**
 * fakeClock.js — ساعةٌ يملكها الاختبار (v17.40)
 *
 * لا تتقدّم إلّا حين يفرغ كلُّ ما كان ينتظر دورَه، فلا يتعلّق حكمُ الاختبار بسرعة الجهاز ولا بزحمته: مهلةُ
 * ثماني ثوانٍ تُقاس كاملةً في لحظة، ومئةُ مشهدٍ تُجرى معاً بلا أن يؤخّر بعضُها بعضاً.
 *
 *   const clock = makeClock();
 *   globals: { setTimeout: clock.set, clearTimeout: clock.clear }   ساعةُ الكود المختبَر
 *   await clock.later(30)       تأخيرٌ داخل الخادم الوهميّ
 *   await clock.run(1000)       تمرّ ثانية
 *   clock.now()                 كم مرّ منذ البداية (م.ث)
 *   await clock.ask(promise)    جوابُه · أو «رمى: …» · أو «لم يُجب» إن لم يبقَ ما يُحسم به
 *   const p = hold(promise)     لنداءٍ يُنتظر لاحقاً: ما يرميه قبل ذلك يصير جواباً ولا يوقف الاختبار
 */
'use strict';
/* global setImmediate */

const idle = () => new Promise((r) => { setImmediate(r); });
const hold = (promise) => promise.catch((e) => `رمى: ${(e && e.message) || e}`);

const makeClock = () => {
    let now = 0, order = 0;
    const due = [];
    const set = (f, ms = 0, ...args) => {
        const t = { at: now + Math.max(0, Number(ms) || 0), n: order++, fire: () => f(...args) };
        due.push(t);
        return t;
    };
    const clear = (t) => { const i = due.indexOf(t); if (i >= 0) due.splice(i, 1); };
    /** يُجري أوّلَ ما يحين حتى `end` — و`false` إن لم يكن شيء. */
    const step = async (end) => {
        await idle();
        due.sort((a, b) => a.at - b.at || a.n - b.n);
        if (!due.length || due[0].at > end) return false;
        const t = due.shift();
        now = t.at;
        t.fire();
        return true;
    };
    const run = async (ms) => {
        const end = now + ms;
        while (await step(end)) { /* حتى يفرغ ما حان */ }
        now = end;
    };
    const ask = async (promise, cap = 60_000) => {
        const end = now + cap;
        let got = null;
        void hold(promise).then((value) => { got = { value }; });
        for (;;) {
            await idle();
            if (got) return got.value;
            if (!await step(end) && !got) return 'لم يُجب';
        }
    };
    return { set, clear, run, ask, now: () => now, later: (ms = 1) => new Promise((r) => { set(r, ms); }) };
};

module.exports = { makeClock, hold };
