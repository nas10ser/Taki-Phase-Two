#!/usr/bin/env node
/**
 * test-gate-passed.js — لا يصل المتجرَ إيداعٌ لم تنجح عليه بوّابةُ الجودة (v17.59b)
 *
 * `scripts/gate-passed.js` نفسُه فوق GitHub وهميٍّ يجيب بما يُعطى سؤالاً بعد سؤال، وساعةٍ مصنوعة. ثمّ يُكسر موضعاً موضعاً فيسقط المقصود.
 */
/* global Response, AbortSignal */
'use strict';
process.exitCode = 1;
const fs = require('fs');
const path = require('path');
const { makeBreakOf } = require('./lib/breakOf');

const SRC = fs.readFileSync(path.join(__dirname, 'gate-passed.js'), 'utf8').replace(/^#!.*\n/, '');
const SHA = 'a'.repeat(40), REPO = 'owner/site', TOKEN = 'token-of-the-test';
const done = (conclusion, over = {}) => ({ head_sha: SHA, event: 'push', status: 'completed', conclusion, ...over });
const going = (status = 'in_progress') => ({ head_sha: SHA, event: 'push', status, conclusion: null });

/** يسأل حتى يُحكم. `looks`: جوابُ كلّ سؤالٍ بدوره، والأخيرُ يتكرّر. الجوابُ قائمةُ تشغيلات، أو رقمُ رفض، أو `Error` شبكةٌ انقطعت. */
const ask = async (source, looks, args = {}) => {
    const box = { exports: {} }, asked = [];
    let slept = 0;
    // eslint-disable-next-line no-new-func
    new Function('module', 'exports', 'require', 'AbortSignal', source)(box, box.exports, () => { throw new Error('لا يستورد شيئاً'); }, AbortSignal);
    const got = await box.exports.gatePassed({
        sha: SHA, repo: REPO, token: TOKEN, ...args,
        sleep: async (ms) => { slept += ms; if (slept > 5 * 3600000) throw new Error('لا يتوقّف'); },
        get: async (url, init) => {
            const look = looks[Math.min(asked.length, looks.length - 1)];
            asked.push({ url: new URL(url), init });
            if (look instanceof Error) throw look;
            return typeof look === 'number' ? new Response('{"message":"x"}', { status: look }) : new Response(JSON.stringify({ workflow_runs: look }), { status: 200 });
        },
    });
    return { ...got, asked, minutes: slept / 60000 };
};

const CASES = {
    passed: ['نجحت ⇒ يُبنى من أوّل سؤال', async (s) => { const r = await ask(s, [[done('success')]]); return r.ok && r.asked.length === 1 && r.minutes === 0; }],
    waits: ['وتعمل الآن أو تنتظر دورَها ⇒ يُنتظر آخرُها', async (s) => { const r = await ask(s, [[going('queued')], [going()], [going()], [done('success')]]); return r.ok && r.asked.length === 4; }],
    failed: ['وفشلت بعد الانتظار ⇒ لا يُبنى ويُقال ما نتيجتُها', async (s) => { const r = await ask(s, [[going()], [done('failure')]]); return !r.ok && /failure/.test(r.why) && r.asked.length === 2; }],
    cancelled: ['وأُلغيت أو انتهت مهلتُها ⇒ لا يُبنى', async (s) => { const r = await Promise.all(['cancelled', 'timed_out', 'skipped', 'startup_failure'].map((c) => ask(s, [[done(c)]]))); return r.every((x) => !x.ok && x.asked.length === 1); }],
    again: ['وسقطت ثمّ أُعيدت فنجحت ⇒ يُبنى، وما دامت الإعادةُ تعمل يُنتظر', async (s) => { const r = await ask(s, [[done('failure'), going()], [done('failure'), done('success')]]); return r.ok && r.asked.length === 2; }],
    late: ['ولم تظهر بعدُ لحظةَ الدفع ⇒ يُسأل ثانيةً', async (s) => { const r = await ask(s, [[], [], [done('success')]]); return r.ok; }],
    absent: ['ولم تعمل عليه أصلاً ⇒ يُرفض في دقائق لا في ساعة', async (s) => { const r = await ask(s, [[]]); return !r.ok && /main/.test(r.why) && r.minutes >= 1 && r.minutes <= 5; }],
    mixture: ['ونجاحُ طلب دمجٍ أو إيداعٍ آخر لا يُحسب', async (s) => { const r = await Promise.all([done('success', { event: 'pull_request' }), done('success', { head_sha: 'b'.repeat(40) })].map((x) => ask(s, [[x]]))); return r.every((x) => !x.ok); }],
    flaky: ['وتعثّرُ الشبكة أو GitHub يُعاد سؤالُه', async (s) => { const r = await ask(s, [new Error('انقطعت'), 502, 503, 429, 429, 429, 429, 429, [done('success')]]); return r.ok; }],
    denied: ['وصلاحيّةٌ ناقصةٌ تُقال برقمها ولا تُنتظر ساعة', async (s) => { const r = await ask(s, [403]); return !r.ok && /403/.test(r.why) && r.minutes <= 5; }],
    endless: ['وما لا ينتهي يُرفض في ساعة', async (s) => { const r = await ask(s, [[going()]]); return !r.ok && r.minutes >= 45 && r.minutes <= 60; }],
    asks: ['ويسأل عن الإيداع نفسِه في سير البوّابة، برمزه في الترويسة وحدها', async (s) => {
        const { asked: [{ url, init }], why } = await ask(s, [[done('success')]]);
        return url.origin === 'https://api.github.com' && url.pathname === `/repos/${REPO}/actions/workflows/ci.yml/runs` && url.searchParams.get('head_sha') === SHA
            && init.headers.authorization === `Bearer ${TOKEN}` && !url.href.includes(TOKEN) && !why.includes(TOKEN);
    }],
    needs: ['وإيداعٌ مختصرٌ أو مستودعٌ أو رمزٌ ناقص ⇒ يُرفض بلا سؤال', async (s) => { const r = await Promise.all([{ sha: SHA.slice(0, 7) }, { repo: undefined }, { repo: 'x' }, { token: '' }].map((a) => ask(s, [[done('success')]], a))); return r.every((x) => !x.ok && x.asked.length === 0); }],
};
const run = async (source, only = Object.keys(CASES)) => Object.fromEntries(await Promise.all(only.map(async (k) => [k, await CASES[k][1](source).catch(() => false)])));

let good = 0, bad = 0;
const check = (name, ok, why = '') => { if (ok) good++; else bad++; console.log(`  ${ok ? '✓' : '✗'} ${name}${ok || !why ? '' : ` — ${why}`}`); };
const BREAKS = [
    ['أيُّ نهايةٍ نجاح', " && r.conclusion === 'success'", '', ['failed', 'cancelled'], ['passed', 'waits']],
    ['لا ينتظر ما يعمل', "if (mine.some((r) => r.status !== 'completed')) return null;", '', ['waits', 'again'], ['passed']],
    ['طلبُ الدمج يُحسب', " && r.event !== 'pull_request'", '', ['mixture'], ['passed', 'absent']],
    ['إيداعٌ آخر يُحسب', 'r.head_sha === sha && ', '', ['mixture'], ['passed', 'absent']],
    ['ما لم يظهر يُرفض فوراً', 'waited < UNSEEN ? null : ', '', ['late', 'absent'], ['passed', 'failed']],
    ['وما لم يعمل يُنتظر ساعة', 'UNSEEN = 3 * MINUTE', 'UNSEEN = 50 * MINUTE', ['absent'], ['late', 'endless']],
    ['الرفضُ يُنتظر ساعة', 'if (refused >= REFUSED)', 'if (refused > 1000)', ['denied'], ['flaky', 'passed']],
    ['والزحامُ رفض', ' && res.status !== 429', '', ['flaky'], ['denied', 'passed']],
    ['شبكةٌ انقطعت تُسقط السؤال', '.catch(() => null);\n        const runs', ';\n        const runs', ['flaky'], ['passed', 'denied']],
    ['لا مهلة', 'waited <= LONGEST', 'waited <= 9 * LONGEST', ['endless'], ['passed', 'waits']],
    ['يسأل عن غيره', 'head_sha=${sha}', 'branch=main', ['asks'], ['passed']],
    ['ويقبل المختصر', '/^[0-9a-f]{40}$/.test(sha || \'\')', 'sha', ['needs'], ['passed']],
];
(async () => {
    const now = await run(SRC);
    for (const [k, [name]] of Object.entries(CASES)) check(name, now[k]);
    const breakOf = makeBreakOf(check);
    for (const [name, from, to, fails, passes] of BREAKS) {
        if (SRC.split(from).length !== 2) { check(`🔨 ${name}`, false, 'المرساةُ ليست مرّةً واحدة'); continue; }
        await breakOf(name, SRC, from, to, (s) => run(s, [...fails, ...passes]), fails, passes)();
    }
    const fell = new Set(BREAKS.flatMap((b) => b[3]));
    check('وكلُّ مشهدٍ رفضٍ أو انتظارٍ أسقطته كسرة', Object.keys(CASES).filter((k) => k !== 'passed').every((k) => fell.has(k)), Object.keys(CASES).filter((k) => !fell.has(k)).join(' '));
    console.log(`\n${bad ? '❌' : '✅'} شرطُ البوّابة قبل رفع التطبيق: ${good} نجح · ${bad} فشل`);
    process.exitCode = bad ? 1 : 0;
})();
