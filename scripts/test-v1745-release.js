#!/usr/bin/env node
'use strict';
/**
 * test-v1745-release.js — هجرتا الاشتراك والإشعارات وأمرُ نشرهما على جدة، كما جُرِّبا (v17.45).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * السلوكُ أُثبت بالتشغيل على PostgreSQL 17.6 بأدوار جدة (progress.md § v17.45). وهذا الملفُّ يحرس ما بعد ذلك:
 *
 *  ① شروطُ هجرة الإنتاج، وبصمةُ كلٍّ منهما بصمةُ ما جُرِّب: تعديلٌ بلا تجربةٍ بعده يسقط هنا.
 *  ② أمرُ النشر: الاثنتان بترتيبهما — الثانيةُ تستعمل ما تُنشئه الأولى.
 *  ③ ما يناديه الموقعُ يطابق توقيعَ الدالّة: PostgREST يختارها بأسماء المعاملات، واسمٌ زائدٌ أو ناقصٌ = «غير موجودة».
 *  ④ ولا ينادي الموقعُ ولا البوتان ما تحذفه الهجرة.
 *  ⑤ وكلُّ رفضٍ تكتبه الدوالُّ يُقال في مكانه جملةً تخصّه، بلغة قارئه.
 *  ⑥ وما تقرؤه صفحةُ الاشتراك من جواب القاعدة تكتبه القاعدةُ باسمه.
 *  🔨 وكلُّ فحصٍ يُكسر وحده فيسقط هو.
 */
process.exitCode = 1;

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ts = require('typescript');
const { sqlCode, migrationBasics } = require('./lib/migrationText');
const { makeLoader } = require('./lib/realModules');
const { walk } = require('./lib/walk');

const ROOT = path.join(__dirname, '..');
const FILES = {
    first: 'supabase/migrations/v17_45_subscription.sql',
    second: 'supabase/migrations/v17_45b_notices.sql',
    release: 'supabase/ops/releases/v17.45.release',
    pay: 'src/utils/subscribeError.ts',
    admin: 'src/repositories/subscriptionAdminRepository.ts',
    deal: 'src/utils/publishError.ts',
    reader: 'shared/subscriptionText.js',
};
/** بصمةُ ما جُرِّب. تُحدَّث بعد إعادة التجربة — لا قبلها. */
const REHEARSED = {
    first: '5babe6d31f871863993887948d22d81e713859d03c9adbfd580531b3a94c25cd',
    second: '7a3568b35c154f799b35bde9f76b47fa89463d71a6cde4556a554a000a4159ad',
};

let passed = 0;
let failed = 0;
const check = (name, ok, detail) => {
    if (ok) passed++; else failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const lines = (s) => s.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const AR = /[؀-ۿ]/;

/** توقيعاتُ الدوالّ العامّة: `{ الاسم: { all: [...], must: [...] } }` — الأقواسُ المتداخلة (`now()`) تُعدّ. */
const signatures = (sql) => {
    const out = {};
    for (const m of sql.matchAll(/CREATE (?:OR REPLACE )?FUNCTION public\.([a-z_0-9]+)\(/g)) {
        let i = m.index + m[0].length, deep = 1, part = '';
        const parts = [];
        for (; deep > 0; i++) {
            const c = sql[i];
            if (c === '(') deep++; else if (c === ')') deep--;
            if ((c === ',' && deep === 1) || deep === 0) { parts.push(part.trim()); part = ''; } else part += c;
        }
        const args = parts.filter(Boolean);
        out[m[1]] = { all: args.map((a) => a.split(/\s+/)[0]), must: args.filter((a) => !/\sDEFAULT\s|\s=\s/i.test(a)).map((a) => a.split(/\s+/)[0]) };
    }
    return out;
};

/** نداءاتُ `….rpc('اسم', { … })` في الموقع بأسماء معاملاتها؛ وما بُني خارج النداء (`args`) يُعرف اسمُه وحده. */
const SOURCES = walk(ROOT, ['src', 'shared', 'api'], /\.(tsx?|m?js)$/).map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]).filter(([, s]) => s.includes('rpc('));
const callsIn = (file, source) => {
    const out = [];
    const see = (node) => {
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'rpc' && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
            const o = node.arguments[1];
            const plain = !o || (ts.isObjectLiteralExpression(o) && o.properties.every((p) => p.name));
            out.push({ file, fn: node.arguments[0].text, args: plain ? (o ? o.properties.map((p) => p.name.text) : []) : null });
        }
        ts.forEachChild(node, see);
    };
    see(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
    return out;
};
const mismatches = (sigs, calls) => calls.filter((c) => sigs[c.fn] && c.args).filter((c) => {
    const { all, must } = sigs[c.fn];
    return c.args.some((a) => !all.includes(a)) || must.some((a) => !c.args.includes(a));
}).map((c) => `${c.fn} (${path.basename(c.file)})`);

/** كودُ الموقع والبوتين بلا تعليقاته (الاسمُ في تعليقٍ ليس نداءً). */
const CLIENT = walk(ROOT, ['src', 'server', 'shared', 'api', 'supabase/functions'], /\.(tsx?|m?js)$/)
    .map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/^\s*\/\/.*$/gm, '')).join('\n');

const bodyOf = (sql, name) => (new RegExp(`CREATE OR REPLACE FUNCTION (?:public|taki_internal)\\.${name}\\([\\s\\S]*?AS \\$function\\$([\\s\\S]*?)\\$function\\$`).exec(sql) || [])[1] || '';
const NO_DATE = /_taki_apply_package\(v_uid, p_package_id, NULL, true\)/;
const codes = (body) => [...new Set([...body.matchAll(/'error',\s*'([A-Za-z_]+)'/g)].map((m) => m[1]))].sort();

const cases = (t, calls = SOURCES.flatMap(([f, s]) => callsIn(f, s)), client = CLIENT) => {
    const sql = { first: sqlCode(t.first), second: sqlCode(t.second) };
    const both = `${sql.first}\n${sql.second}`;
    const basics = [t.first, t.second].map(migrationBasics);
    const load = makeLoader({ patched: { [FILES.pay]: t.pay, [FILES.admin]: t.admin, [FILES.deal]: t.deal }, stubs: { 'services/supabaseClient': { supabase: {} }, 'services/adminService': { clearAdminCache() {} } }, globals: { document: { documentElement: { lang: 'ar' } } } });
    const { subscribeErrorMessage } = load(FILES.pay);
    const { refusalText } = load(FILES.admin);
    const { saveErrorMessage } = load(FILES.deal);
    /** جملةٌ تخصّ الرمزَ بلغتيها، وليست التي تُقال لما لا يُعرف. */
    const own = (say, code) => {
        const [ar, en] = [say(code, true), say(code, false)];
        return !!ar && AR.test(ar) && ar !== say('zz_unknown', true) && !!en && !AR.test(en) && en !== say('zz_unknown', false) && !ar.includes(code) && !en.includes(code);
    };
    // تاريخٌ مضى لا يقع لمن يختار باقتَه بنفسه: لا يُمرَّر من طريقه تاريخ، ونهايةُ باقته تُحسب من الآن.
    const self = bodyOf(sql.first, 'subscribe_self_to_package');
    const paying = [...codes(self), ...codes(bodyOf(sql.first, '_taki_apply_package'))].filter((c) => c !== 'expiry_in_past' || !NO_DATE.test(self));
    const mode = ['days', 'start', 'free'].flatMap((k) => codes(bodyOf(sql.first, `admin_subscription_${k}`)));
    const hidden = { code: 'P0001', hint: 'P0042', message: 'x', details: null };
    const drops = [...((/v_names constant text\[\] := ARRAY\[([\s\S]*?)\]/.exec(sql.first) || [])[1] || '').matchAll(/'([a-z_0-9]+)'/g)].map((m) => m[1]);
    const parser = (/const parseSubscription = [\s\S]*?\n\};/.exec(t.reader) || [''])[0];
    const reads = [...new Set([...parser.matchAll(/\br\.([a-z_]+)/g)].map((m) => m[1]))];
    const state = bodyOf(sql.first, 'subscription_state');
    const missing = reads.filter((k) => !state.includes(`'${k}'`));
    const wrong = mismatches(signatures(both), calls);
    const known = calls.filter((c) => signatures(both)[c.fn]).length;
    return {
        basics: basics.every((b) => b.stopFirst && b.labGuard && b.oneTransaction),
        bytes: sha(t.first) === REHEARSED.first && sha(t.second) === REHEARSED.second,
        reload: [t.first, t.second].every((s) => /NOTIFY pgrst, 'reload schema';/.test(sqlCode(s))),
        release: lines(t.release).join('\n') === 'sql|v17_45_subscription.sql\nsql|v17_45b_notices.sql',
        calls: known >= 15 && wrong.length === 0,
        drops: drops.length === 15 && drops.every((n) => !new RegExp(`['"\`]${n}['"\`]`).test(client)),
        pay: paying.length === 9 && paying.every((c) => own((x, ar) => subscribeErrorMessage(x, ar), c)),
        mode: mode.length >= 5 && mode.every((c) => refusalText(c) !== refusalText('') && AR.test(refusalText(c))),
        // والموقعُ يقول ما تقوله القاعدةُ حرفاً (البوتان يعرضان نصَّ القاعدة).
        hidden: /ERRCODE = 'P0001', HINT = 'P0042'/.test(sql.second) && [true, false].every((ar) => sql.second.includes(`'${saveErrorMessage(hidden, ar)}'`)) && own((x, ar) => saveErrorMessage(x === 'zz_unknown' ? { code: 'XX000', message: 'internal error', hint: null } : hidden, ar), 'P0042'),
        reads: reads.length >= 14 && missing.length === 0,
        wrong: wrong.join(' · '), missing: missing.join(' '),
    };
};

const NAMES = {
    basics: '① الهجرتان: تقفان عند أوّل خطأ · حارسُ المختبر · معاملةٌ واحدة', bytes: '① وهما ما جُرِّب', reload: '① وتُعيدان قراءةَ التوقيعات بعدهما',
    release: '② أمرُ النشر: الاشتراكُ ثمّ الإشعارات، ولا غيرهما', calls: '③ كلُّ نداءٍ من الموقع بأسماء معاملات دالّته', drops: '④ لا أحدَ ينادي ما يُحذف (١٥)',
    pay: '⑤ رفضُ تفعيل الباقة: لكلّ رمزٍ جملتُه بلغتين', mode: '⑤ ورفضُ نظام الاشتراك في لوحة المدير', hidden: '⑤ ونشرُ عرضٍ أخفته الإدارة يقول ذلك', reads: '⑥ ما تقرؤه صفحةُ الاشتراك تكتبه القاعدةُ باسمه',
};

const text = {};
for (const [k, rel] of Object.entries(FILES)) text[k] = fs.readFileSync(path.join(ROOT, rel), 'utf8');

const broken = new Set();
const fell = (got) => Object.keys(NAMES).filter((k) => got[k] !== true).sort().join(' ');
const breakIt = (name, key, from, to, mustFail) => {
    if (text[key].split(from).length !== 2) { check(`🔨 ${name}`, false, `المرساةُ ليست فريدة (${text[key].split(from).length - 1})`); return; }
    let got;
    try { got = fell(cases({ ...text, [key]: text[key].replace(from, () => to) })); } catch (e) { got = `رمى: ${e.message}`; }
    mustFail.forEach((k) => broken.add(k));
    check(`🔨 ${name}`, got === [...mustFail].sort().join(' '), `سقط: «${got}» والمقصود: «${mustFail.join(' ')}»`);
};

console.log('\nالاشتراكُ والإشعارات — ما يُشغَّل على جدة');
const now = cases(text);
for (const k of Object.keys(NAMES)) check(NAMES[k], now[k] === true, k === 'calls' ? now.wrong : k === 'reads' ? now.missing : '');

console.log('\n🔨 كسرات');
breakIt('الهجرةُ تُكمل بعد خطأ', 'second', '\\set ON_ERROR_STOP on\n', '', ['basics', 'bytes']);
breakIt('كلمةٌ بُدّلت بعد التجربة', 'first', '-- ② جوابٌ واحدٌ عن', '-- ② جوابٌ عن', ['bytes']);
breakIt('شيءٌ بعد التثبيت', 'first', '\nCOMMIT;', '\nCOMMIT;\nSELECT 1;', ['basics', 'bytes']);
breakIt('الإشعاراتُ قبل الاشتراك', 'release', 'sql|v17_45_subscription.sql\nsql|v17_45b_notices.sql', 'sql|v17_45b_notices.sql\nsql|v17_45_subscription.sql', ['release']);
breakIt('معاملٌ تغيّر اسمُه في القاعدة', 'first', 'FUNCTION public.admin_subscription_start(p_days ', 'FUNCTION public.admin_subscription_start(p_length ', ['bytes']);
breakIt('رفضٌ جديدٌ بلا جملة', 'pay', 'if (/package_running/i.test(r))', 'if (/package_runing/i.test(r))', ['pay']);
breakIt('رفضُ المدير بلا جملة', 'admin', "case 'already_started':", "case 'already_begun':", ['mode']);
breakIt('نصُّ الموقع عن العرض المخفيّ ينحرف عن نصّ القاعدة', 'deal', 'عدّله واضغط «حفظ التعديل فقط»، ثم راسل', 'عدّله ثم راسل', ['hidden']);
breakIt('عرضٌ أخفته الإدارة يُقال عنه «خطأ»', 'deal', 'if (/\\bP0042\\b/.test(raw))', 'if (/\\bP0099\\b/.test(raw))', ['hidden']);
breakIt('الصفحةُ تقرأ اسماً لا تكتبه القاعدة', 'reader', 'r.free_left', 'r.free_remaining', ['reads']);
{
    const bad = SOURCES.flatMap(([f, s]) => callsIn(f, f.endsWith('hiddenDealsRepository.ts') ? s.replace('p_reason: reason', 'p_why: reason') : s));
    check('🔨 نداءٌ بمعاملٍ لا تعرفه الدالّة', fell(cases(text, bad)) === 'calls', fell(cases(text, bad))); broken.add('calls');
    const short = SOURCES.flatMap(([f, s]) => callsIn(f, f.endsWith('hiddenDealsRepository.ts') ? s.replace('p_deal_id: dealId, ', '') : s));
    check('🔨 ونداءٌ ينقصه معاملٌ لازم', fell(cases(text, short)) === 'calls', fell(cases(text, short)));
    check('🔨 ونداءٌ لدالّةٍ تُحذف', fell(cases(text, undefined, `${CLIENT}\nrpc('expire_trials')`)) === 'drops'); broken.add('drops');
}
check('وتوقيعاتُ القاعدة تُقرأ بمعاملاتها اللازمة وحدها', JSON.stringify(signatures("CREATE OR REPLACE FUNCTION public.f(p_a text, p_b timestamptz DEFAULT now(), p_c numeric(5,2))")) === '{"f":{"all":["p_a","p_b","p_c"],"must":["p_a","p_c"]}}');
check('وكلُّ فحصٍ أسقطته كسرة', Object.keys(NAMES).filter((k) => !broken.has(k)).join(' ') === 'reload', Object.keys(NAMES).filter((k) => !broken.has(k)).join(' '));

console.log(`\n${failed ? '❌' : '✅'} هجرتا v17.45: ${passed} نجح · ${failed} فشل`);
process.exitCode = failed ? 1 : 0;
