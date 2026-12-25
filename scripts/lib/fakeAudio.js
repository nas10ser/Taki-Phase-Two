/**
 * fakeAudio.js — متصفّحٌ وهميٌّ للصوت بقواعده كما تُنفَّذ، لا كما يُتمنّى (v17.47)
 *
 *   const b = browser({ autoplay: false });
 *   const S = makeLoader({ globals: b.globals })('src/services/notificationSound');
 *   await b.tap();            // لمسةٌ كاملةٌ بأحداثها السبعة
 *   await b.run(5000);        // يمضي الوقت
 *   b.heard('order-alarm')    // كم ملّي ثانية سُمع هذا الملفّ
 *
 * ما يُحاكى، وكلُّه ممّا أسكت الإنذارَ يوماً أو كاد:
 *   · إذنُ التشغيل **للعنصر** الذي شُغّل داخل حدثٍ يمنحه — و`pointerdown` باللمس
 *     و`touchstart` لا يمنحانه (مواصفة HTML)، واللمسةُ الواحدة عدّةُ أحداث.
 *   · `play()` لا يُستوفى فوراً، و`pause()` قبل استيفائه يرفضه.
 *   · آيفون: `volume` لا يُضبط.
 *   · الوقتُ يمضي بالعنصر: ما لا يُلفّ ينتهي، وما انقطع تحميلُه لا يتقدّم.
 */
/* global setImmediate */
'use strict';

/** المدّةُ مقيسةٌ من الملفّين (`afinfo`). */
const LENGTH = { '/notify.mp3': 392, '/order-alarm.mp3': 6008 };
/** يبدأ الصوتُ بعد هذا، ويعلم الكودُ أنه بدأ بعد ذاك — وما بينهما يُسمع إن لم يُكتم. */
const LATENCY = 25, TOLD = 15;
/** أحداثُ لمسةٍ واحدة بترتيبها، وما يمنح الإذنَ منها. */
const TAP = [['pointerdown', false], ['touchstart', false], ['pointerup', true], ['touchend', true], ['mousedown', true], ['click', true]];
const settle = () => new Promise((r) => setImmediate(r));

/**
 * `autoplay`: تطبيقُ الجوّال، يُشغّل بلا لمسة · `forgets`: متصفّحٌ لا يحفظ الإذن
 * للعنصر، فلا يُشغَّل شيءٌ إلّا داخل لمسة · `missing`: ملفّاتٌ لا تصل · `slow`: كم
 * يستغرق تحميلُ الملفّ، ويبدأ من جديدٍ إن أُعيد.
 */
const browser = ({ autoplay = false, forgets = false, missing = [], slow = 0 } = {}) => {
    let now = 0, gesture = false, asleep = false, seq = 0;
    const els = [], timers = [], listeners = [], heard = {};
    const fail = (name) => Object.assign(new Error(name), { name });

    class FakeAudio {
        constructor(src) { Object.assign(this, { src, at: 0, loop: false, paused: true, muted: false, dataset: {}, waiting: [], ok: autoplay, on: {}, here: now + slow }); els.push(this); }
        get volume() { return 1; }
        set volume(_) { /* آيفون يتجاهلها */ }
        get currentTime() { return this.at / 1000; }
        set currentTime(v) { this.at = v * 1000; }
        addEventListener(type, fn) { (this.on[type] ||= []).push(fn); }
        play() {
            if (gesture && !forgets) this.ok = true;
            if (!this.ok && !gesture) return Promise.reject(fail('NotAllowedError'));
            if (this.paused) { this.paused = false; this.startsAt = Math.max(now, this.here) + LATENCY; }
            if (now >= this.startsAt + TOLD) return Promise.resolve();
            return new Promise((yes, no) => { this.waiting.push({ yes, no }); });
        }
        stop(name) { this.paused = true; this.waiting.splice(0).forEach((w) => w.no(fail(name))); }
        pause() { this.stop('AbortError'); }
        load() { this.stop('AbortError'); this.at = 0; this.stuck = false; this.here = now + slow; }
        get sounding() { return !this.paused && now >= this.startsAt && !this.stuck; }
    }

    const send = async (type, may) => {
        gesture = may;
        for (const l of listeners.filter((x) => x.type === type)) l.fn({ type });
        gesture = false;
        await settle();
    };
    /** يمضي الوقتُ من حدثٍ إلى الذي يليه، ويُحسب ما سُمع بينهما. */
    const run = async (ms) => {
        const end = now + ms;
        while (now < end) {
            const next = Math.min(end,
                ...(asleep ? [] : timers.map((t) => t.next)),
                ...els.filter((a) => !a.paused && now < a.startsAt).map((a) => a.startsAt),
                ...els.filter((a) => !a.paused && now < a.startsAt + TOLD).map((a) => a.startsAt + TOLD),
                ...els.filter((a) => a.sounding && !a.loop).map((a) => now + LENGTH[a.src] - a.at));
            const dt = Math.max(next - now, 0);
            for (const a of els.filter((x) => x.sounding)) {
                a.at += dt;
                if (a.loop) a.at %= LENGTH[a.src];
                if (!a.muted) heard[a.src] = (heard[a.src] || 0) + dt;
            }
            now = next;
            for (const a of els) {
                if (!a.paused && now === a.startsAt && missing.includes(a.src)) { a.stop('NotSupportedError'); (a.on.error || []).splice(0).forEach((f) => f()); }
                if (!a.paused && now === a.startsAt + TOLD) a.waiting.splice(0).forEach((w) => w.yes());
                if (a.sounding && !a.loop && a.at >= LENGTH[a.src]) { a.paused = true; a.at = 0; }
            }
            if (!asleep) for (const t of [...timers]) if (t.next <= now) { t.next = now + t.ms; t.fn(); }
            await settle();
        }
    };
    const document = { hidden: false, addEventListener: (type, fn) => listeners.push({ type, fn }) };
    return {
        run, els,
        globals: {
            Audio: FakeAudio, document, window: { addEventListener: (type, fn) => listeners.push({ type, fn }) },
            Date: { now: () => now + 1e6 },
            setInterval: (fn, ms) => { timers.push({ id: ++seq, fn, ms, next: now + ms }); return seq; },
            clearInterval: (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
        },
        tap: async () => { for (const [type, may] of TAP) await send(type, may); },
        /** تمريرٌ بالإصبع: يبدأ كاللمسة ولا يمنح شيئاً. */
        swipe: async () => { for (const type of ['pointerdown', 'touchstart', 'touchmove', 'pointercancel', 'touchend']) await send(type, false); },
        /** مكالمةٌ أو زرُّ الوسائط: توقّفٌ لم يطلبه الكود. */
        interrupt: () => els.forEach((a) => { if (!a.paused) a.stop('AbortError'); }),
        leave: async () => { document.hidden = true; await send('visibilitychange', false); asleep = true; els.forEach((a) => { if (!a.paused) a.stop('AbortError'); }); },
        comeBack: async () => { asleep = false; document.hidden = false; timers.forEach((t) => { t.next = now + t.ms; }); await send('visibilitychange', false); },
        heard: (src) => heard[src] || 0,
        timers: () => timers.length,
        of: (src) => els.filter((a) => a.src === src),
    };
};

module.exports = { browser };
