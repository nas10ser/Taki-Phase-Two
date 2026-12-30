#!/usr/bin/env node
'use strict';
/**
 * gate-passed.js — هل نجحت «بوّابةُ الجودة» على هذا الإيداع نفسِه؟ (v17.59b)
 *
 *   GH_TOKEN=… GITHUB_REPOSITORY=<المالك>/<المستودع> node scripts/gate-passed.js <الإيداعُ كاملاً>
 *
 * شرطُ رفع تطبيق آيفون (`build-ios.yml`): كلُّ الفحوص تجري على لينكس في `ci.yml` عند كلّ دفعة، ولا تُعاد على جهاز أبل. أُعيدت هناك فأسقط
 * رفعةً كاملةً فحصٌ يحتاج أداةً من لينكس، والكودُ سليم (٣٠ ديسمبر). فما لم ينتهِ يُنتظر، وما فشل أو أُلغي أو لم يعمل يُرفض.
 * 🪤 وطلبُ الدمج يفحص خليطاً لا الإيداعَ نفسَه ⇒ لا يُحسب.
 */
const MINUTE = 60000, WAIT = MINUTE / 2, LONGEST = 60 * MINUTE, UNSEEN = 3 * MINUTE, REFUSED = 4;

/** `null`: يُسأل من جديد. */
const verdict = (runs, sha, waited) => {
    const mine = runs.filter((r) => r.head_sha === sha && r.event !== 'pull_request');
    if (mine.some((r) => r.status === 'completed' && r.conclusion === 'success')) return { ok: true, why: 'نجحت' };
    if (mine.some((r) => r.status !== 'completed')) return null;
    if (mine.length) return { ok: false, why: `لم تنجح (${mine.map((r) => r.conclusion).join('، ')}). أصلح ما أسقطها، أو أعد تشغيلها إن أُلغيت` };
    return waited < UNSEEN ? null : { ok: false, why: 'لم تعمل عليه. ادفعه إلى main أوّلاً' };
};

const gatePassed = async ({ sha, repo, token, get = fetch, sleep = (ms) => new Promise((r) => { setTimeout(r, ms); }) }) => {
    if (!/^[0-9a-f]{40}$/.test(sha || '') || !/^[\w.-]+\/[\w.-]+$/.test(repo || '') || !token) return { ok: false, why: 'ينقص الإيداعُ كاملاً أو اسمُ المستودع أو رمزُ القراءة' };
    let refused = 0;
    for (let waited = 0; waited <= LONGEST; waited += WAIT) {
        if (waited) await sleep(WAIT);
        const res = await get(`https://api.github.com/repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${sha}&per_page=50`, {
            headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' }, signal: globalThis.AbortSignal.timeout(20000),
        }).catch(() => null);
        const runs = res?.ok ? await res.json().then((b) => b.workflow_runs, () => null) : null;
        // صلاحيّةٌ ناقصةٌ لا تُصلحها ساعةُ انتظار؛ وتعثّرُ الشبكة أو GitHub يُعاد سؤالُه
        refused = res && res.status >= 400 && res.status < 500 && res.status !== 429 ? refused + 1 : 0;
        if (refused >= REFUSED) return { ok: false, why: `رفض GitHub السؤالَ عنها (${res.status}): تحقّق من \`actions: read\`` };
        const said = Array.isArray(runs) ? verdict(runs, sha, waited) : null;
        if (said) return said;
    }
    return { ok: false, why: 'لم تنتهِ في ساعة' };
};
module.exports = { gatePassed };

if (require.main === module) {
    process.exitCode = 1;
    const sha = process.argv[2];
    gatePassed({ sha, repo: process.env.GITHUB_REPOSITORY, token: process.env.GH_TOKEN }).then(({ ok, why }) => {
        console.log(`::${ok ? 'notice' : 'error'} title=بوّابةُ الجودة::${String(sha).slice(0, 7)}: ${why}.`);
        process.exitCode = ok ? 0 : 1;
    });
}
