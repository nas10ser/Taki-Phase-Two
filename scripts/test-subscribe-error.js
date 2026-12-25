#!/usr/bin/env node
/**
 * رفضُ تفعيل باقةٍ — الرسالةُ بلغتيها، ومن يُنادى حين يضغط التاجرُ أو الإدارة.
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر (١٩ نوفمبر ٢٠٢٦): «عند رفع الباقة يتعذّر التفعيل» — وكان يقرأ رمزاً إنجليزيّاً.
 *
 * 🔴 **وحارسُ الخادم لا يُمسّ** (v15.40): كان أيُّ تاجرٍ يمنح نفسه أيَّ باقةٍ بلا دفع. فالتاجرُ لا يبلغ من الموقع
 *    إلّا `subscribe_self_to_package` (تسأل عن دفعةٍ مؤكَّدة)، ومنحُ الإدارة بنداءٍ محروسٍ يخصّها. والضغطاتُ نفسُها
 *    تُجرَّب على الصفحة في `test-subscription-page.js`؛ وهنا ما يصل الخادمَ وما يُقال.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { makeLoader, read, ROOT } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

process.exitCode = 1;
let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const AR = /[؀-ۿ]/;
const FILE = 'src/utils/subscribeError.ts';
const REPO = 'src/repositories/subscriptionRepository.ts';

/** رموزُ الخادم كما تكتبها دالّتاه (`subscribe_self_to_package` · `_taki_apply_package`)، وما تفعله الجملةُ بصاحبها. */
const CODES = {
    payment_not_confirmed: /راسلنا/, not_authenticated: /سجّل الدخول/, not_a_merchant: /سجّل الدخول بحسابه/, verify_first: /وثّق متجرك/,
    package_running: /راسلنا/, unknown_package: /اختر/, package_inactive: /اختر/, free_mode: /مجانية للجميع/, exempt: /لا يلزمه اشتراك/,
};
const OFFLINE = ['TypeError: Failed to fetch', 'TypeError: Load failed', 'TypeError: NetworkError when attempting to fetch resource.'];

const cases = (src) => {
    const { subscribeErrorMessage: say } = makeLoader({ patched: { [FILE]: src } })(FILE.replace(/\.ts$/, ''));
    const all = Object.keys(CODES);
    return {
        arabic: all.every((c) => AR.test(say(c, true)) && !say(c, true).includes(c) && !/_/.test(say(c, true))),
        english: all.every((c) => !AR.test(say(c, false)) && !say(c, false).includes(c)),
        next: all.every((c) => CODES[c].test(say(c, true))),
        apart: new Set(all.map((c) => say(c, true))).size === all.length && new Set(all.map((c) => say(c, false))).size === all.length,
        nothingTaken: /ولم يُخصم منك شيء/.test(say('payment_not_confirmed', true)) && /nothing was charged/.test(say('payment_not_confirmed', false)),
        // لا يُقال «لم يتغيّر شيء»: قد يكون الطلبُ وصل وانقطع الجوابُ وحده
        offline: OFFLINE.every((e) => /لم يصلنا جواب الخادم/.test(say(e, true)) && /did not get an answer/.test(say(e, false))
            && ![say(e, true), say(e, false)].some((m) => /fetch|TypeError|Load failed|لم يتغيّر|nothing changed/i.test(m))),
        unknown: AR.test(say('weird_db_thing_42', true)) && say('weird_db_thing_42', true).indexOf('weird_db_thing_42') > 20,
        silent: [undefined, null, '', 'failed'].every((x) => !/\(/.test(say(x, true)) && !/failed/i.test(say(x, true)) && !/\(/.test(say(x, false))),
    };
};
const NAMES = {
    arabic: `${Object.keys(CODES).length} رموزٍ: كلٌّ جملةٌ عربيّةٌ لا يظهر فيها الرمز`,
    english: 'وبالإنجليزيّة لا حرفَ عربيّ ولا رمز',
    next: 'وكلُّ رسالةٍ تقول ماذا يفعل أو لماذا لا يلزمه شيء',
    apart: 'ولا رمزان بجملةٍ واحدة',
    nothingTaken: '«لا دفعَ الآن ولم يُخصم شيء» في اللغتين',
    offline: 'وانقطاعُ الشبكة (نصُّ المتصفّحات الثلاثة) يُحيل إلى حالة الاشتراك ولا يدّعي أن شيئاً لم يتغيّر',
    unknown: 'ورمزٌ مجهول ⇒ جملةٌ أوّلاً ثمّ الرمزُ بين قوسين',
    silent: 'والفراغُ و«failed» بلا قوسين',
};

/** ما يصل الخادمَ من ضغطة التاجر، وما يعود منها. */
const sent = async (src) => {
    const calls = [];
    let reply = { data: { success: true }, error: null };
    const supabase = { rpc: async (fn, args) => { calls.push([fn, args]); return JSON.parse(JSON.stringify(reply)); } };
    const { subscriptionRepository: repo } = makeLoader({ stubs: { 'services/supabaseClient': { supabase } }, patched: { [REPO]: src } })(REPO.replace(/\.ts$/, ''));
    const good = await repo.subscribeFree(7);
    reply = { data: { success: false, error: 'payment_not_confirmed' }, error: null };
    const refused = await repo.subscribeFree(7);
    reply = { data: null, error: { message: 'TypeError: Failed to fetch' } };
    const lost = await repo.subscribeFree(7);
    reply = { data: null, error: null };
    const odd = await repo.subscribeFree(7);
    return {
        guarded: calls.length === 4 && calls.every(([fn, a]) => fn === 'subscribe_self_to_package' && JSON.stringify(a) === '{"p_package_id":7}'),
        success: good === null,
        refused: refused === 'payment_not_confirmed',
        lost: lost === 'TypeError: Failed to fetch',
        odd: odd === 'failed',
    };
};
const SENT = {
    guarded: 'التاجرُ لا يبلغ إلّا `subscribe_self_to_package` وبرقم الباقة وحده — لا سعرَ ولا مدّةَ من المتصفّح',
    success: 'والنجاحُ لا رسالةَ رفضٍ له',
    refused: 'والرفضُ يعود برمزه', lost: 'وانقطاعُ الشبكة يعود بنصّه', odd: 'وجوابٌ فارغٌ ليس نجاحاً',
};

/** الدفعُ المحاكى (`success: true` بلا بوّابة) باقٍ في الشجرة إلى أن يحلّ محلَّه الحقيقيّ: لا يستورده أحد. */
const importers = (extra = {}) => {
    const hits = [];
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return walk(p);
        if (!/\.tsx?$/.test(e.name)) return undefined;
        const rel = path.relative(ROOT, p).split(path.sep).join('/');
        if (/(?:from|import)\s*\(?\s*['"][^'"]*\/paymentService['"]/.test(extra[rel] ?? fs.readFileSync(p, 'utf8'))) hits.push(rel);
        return undefined;
    });
    walk(path.join(ROOT, 'src'));
    return hits;
};

(async () => {
    console.log('\nرفضُ تفعيل الباقة');
    const src = read(FILE), repo = read(REPO);
    const got = cases(src);
    for (const [k, name] of Object.entries(NAMES)) check(name, got[k]);
    const calls = await sent(repo);
    for (const [k, name] of Object.entries(SENT)) check(name, calls[k]);
    check('ولا أحدَ يستورد الدفعَ المحاكى', importers().length === 0, importers().join(' · '));

    const breakOf = makeBreakOf(check);
    await breakOf('رمزٌ بلا جملته', src, "if (/verify_first/i.test(r))", "if (/verify_gone/i.test(r))", cases, ['arabic', 'english', 'next'], ['offline', 'silent', 'nothingTaken'])();
    await breakOf('انقطاعُ الشبكة يُعرض بنصّه', src, 'load failed|', '', cases, ['offline'], ['arabic', 'unknown'])();
    await breakOf('«failed» تعود بين قوسين', src, "r && r !== 'failed'", 'r', cases, ['silent'], ['unknown', 'offline'])();
    await breakOf('الإنجليزيُّ يقرأ عربيّة', src, "'✅ Your store does not need a subscription.'", "'✅ متجرك لا يلزمه اشتراك.'", cases, ['english'], ['arabic', 'next'])();
    await breakOf('التاجرُ يُنادي منحَ الإدارة', repo, "'subscribe_self_to_package'", "'admin_apply_subscription'", sent, ['guarded'], ['success', 'refused'])();
    await breakOf('جوابٌ فارغٌ يُحسب نجاحاً', repo, 'return data?.success ? null : data?.error', 'return data?.success !== false ? null : data?.error', sent, ['odd'], ['refused', 'success'])();
    const page = 'src/pages/Subscription.tsx';
    check('🔨 صفحةٌ تستورد المحاكاةَ ⇒ تُمسك', importers({ [page]: `import { paymentService } from '../services/paymentService';\n${read(page)}` }).join() === page);

    console.log(`\n${fail ? '❌' : '✅'} رفضُ تفعيل الباقة: ${pass} ناجحاً · ${fail} فاشلاً`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ تعذّر التشغيل:', e); process.exitCode = 1; });
