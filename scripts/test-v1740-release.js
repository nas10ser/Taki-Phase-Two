#!/usr/bin/env node
'use strict';
/**
 * test-v1740-release.js — ما يُشغَّل على جدة لإشعارات التطبيقين (v17.40) كما جُرِّب: الهجرةُ · أمرُ النشر · أمرُ المفتاح.
 * ══════════════════════════════════════════════════════════════════════════════
 * السلوكُ أُثبت بالتشغيل (progress.md § v17.40): الهجرةُ على PostgreSQL 17.6 بأدوار جدة، وأمرُ النشر بأداته نفسِها،
 * وأمرُ المفتاح ببash 3.2 وLibreSSL كما في الماك. وهذا الملفُّ يحرس ما بعد ذلك:
 *
 *  ① شروطُ كلّ هجرة إنتاج، وبصمةُ الهجرة وبصمةُ أمر المفتاح بصمةُ ما جُرِّب: تعديلٌ بلا تجربةٍ بعده يسقط هنا.
 *  ② وأسطرُ أمر النشر هي ما جُرّب، بترتيبه.
 *  ③ التطبيقُ والقاعدة: لا يُرسل معاملاً لا تعرفه (PostgREST يختار الدالّةَ بأسماء المعاملات)، ولا يُغفل لازماً،
 *     والمسجَّلُ وحده يسجّل جهازاً، ومحوُه يعمل بعد انتهاء الجلسة.
 *  ④ أسماءٌ يكتبها أمرُ المفتاح ويقرؤها غيرُه: أسرارُ الخزنة (دالّةُ الإرسال) · إعدادُ التشغيل (التطبيق وسياسةُ القراءة) ·
 *     نداءُ الفحص. اسمٌ مخطوءٌ في أحدها إشعاراتٌ لا تعمل بلا خطأٍ واحد.
 *  ⑤ وجسمُ أمر المفتاح مجموعةٌ واحدة: bash يقرأ الملفَّ وهو ينفّذه، ولصقُ الأمر ثانيةً يكتب فوقه.
 *  🔨 وكلُّ فحصٍ يُكسر وحده فيسقط هو.
 */
process.exitCode = 1;

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sqlCode, migrationBasics } = require('./lib/migrationText');

const ROOT = path.join(__dirname, '..');
const FILES = {
    sql: 'supabase/migrations/v17_40_device_push.sql',
    keys: 'supabase/ops/set-push-keys.sh',
    release: 'supabase/ops/releases/v17.40.release',
    app: 'src/native/devicePush.ts',
    sender: 'supabase/functions/send-push/index.ts',
};
/** بصمةُ ما جُرِّب. تُحدَّث بعد إعادة التجربة — لا قبلها. */
const REHEARSED_SHA256 = {
    sql: 'bf52a7c7af7aa926bba20047c6fe281eb4abf34534572a350e92c6d41a80c7cd',
    keys: 'dd492f5ddeeeca7270424fc78008c12cb93c534534c1c969f92f4d50cf584103',
};
const REHEARSED_RELEASE = [
    'fn|phone-login/index.ts',
    'fn|send-push/index.ts',
    'probe|phone-login|400|bad_action|{"action":"release-probe"}',
    'probe|send-push|401|UNAUTHORIZED|{}',
    'sql|v17_35_revoke_verification.sql',
    'sql|v17_35b_drop_owner_nid.sql',
    'sql|v17_35c_purge_never_blocked.sql',
    'sql|v17_40_device_push.sql',
];

let passed = 0;
let failed = 0;
const check = (name, ok, detail) => {
    if (ok) passed++; else failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const lines = (s) => s.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const names = (s, re) => [...s.matchAll(re)].map((m) => m[1]);
const same = (a, b) => a.length > 0 && [...a].sort().join(' ') === [...b].sort().join(' ');

/** معاملاتُ دالّةٍ في الهجرة: اسمُها وهل لها افتراض. */
const paramsOf = (sql, fn) => {
    const m = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\(([^)]*)\\)`).exec(sql);
    return m ? m[1].split(',').map((p) => ({ name: p.trim().split(/\s+/)[0], optional: /\bDEFAULT\b/.test(p) })) : [];
};
/** لمن مُنحت الدالّة، بعد أن سُحبت من الجميع. */
const grantedTo = (sql, fn) => {
    const m = new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\([^)]*\\) TO ([^;]+);`).exec(sql);
    return m ? m[1].split(',').map((r) => r.trim()).sort().join(' ') : '';
};

const cases = (t) => {
    const sql = sqlCode(t.sql);
    const basics = migrationBasics(t.sql);
    const calls = [...t.app.matchAll(/call\('(device_push_\w+)',\s*\{([^}]*)\}/g)]
        .map((m) => ({ fn: m[1], sent: names(m[2], /\b(p_\w+)\s*:/g) }));
    const setting = names(t.app, /from\('platform_settings'\)[^;]*?\.eq\('key', '(\w+)'\)/g);
    const written = names(t.keys, /(?:printf '|\\n)([a-z0-9_]+)\\t%s/g);
    const read = names((/APP_KEYS = \[([^\]]*)\]/.exec(t.sender) || ['', ''])[1], /'(\w+)'/g);
    const body = lines(t.keys);
    return {
        basics: basics.stopFirst && basics.labGuard && basics.oneTransaction,
        'bytes:sql': sha(t.sql) === REHEARSED_SHA256.sql,
        'bytes:keys': sha(t.keys) === REHEARSED_SHA256.keys,
        release: lines(t.release).join('\n') === REHEARSED_RELEASE.join('\n'),
        params: same([...new Set(calls.map((c) => c.fn))], ['device_push_claim', 'device_push_release'])
            && calls.every(({ fn, sent }) => {
                const known = paramsOf(sql, fn);
                return sent.every((p) => known.some((k) => k.name === p))
                    && known.every((k) => k.optional || sent.includes(k.name));
            }),
        grants: /REVOKE ALL ON FUNCTION public\.device_push_claim\([^)]*\), public\.device_push_release\([^)]*\) FROM PUBLIC, anon;/.test(sql)
            && grantedTo(sql, 'device_push_claim') === 'authenticated'
            && grantedTo(sql, 'device_push_release') === 'anon authenticated',
        secrets: same(written, read),
        setting: setting.length === 1 && sql.includes(`'\\1''${setting[0]}''::text, '`)
            && t.keys.includes(`VALUES ('${setting[0]}', '{$on}'::jsonb`)
            && ['ios', 'android'].every((os) => t.keys.includes(`"${os}`) && sql.includes(`WHEN '${os}'`)
                && new RegExp(`^\\s+${os}: ${os}\\.why === `, 'm').test(t.sender)),
        ask: t.keys.includes(`'x-push-secret', (SELECT value FROM public.app_secrets WHERE key = 'push_shared_secret')`)
            && t.sender.includes(`req.headers.get('x-push-secret')`)
            && t.keys.includes(`body := '{\\"check\\":true}'::jsonb`) && t.sender.includes('if (p.check === true) return await check('),
        oneGroup: body[0] === '{' && body[body.length - 1] === '}' && body[body.length - 2] === 'exit $rc',
    };
};

const NAMES = {
    basics: '① الهجرة: تقف عند أوّل خطأ · حارسُ المختبر · معاملةٌ واحدة',
    'bytes:sql': '① الهجرةُ هي ما جُرِّب',
    'bytes:keys': '① وأمرُ المفتاح هو ما جُرِّب',
    release: '② أمرُ النشر: الدالّتان وقياسُهما والهجراتُ الأربع بالترتيب الذي جُرّب',
    params: '③ يُرسل التطبيقُ ما تطلبه الدالّتان ولا يزيد',
    grants: '③ المسجَّلُ وحده يسجّل جهازاً، ومحوُه يعمل بعد انتهاء الجلسة',
    secrets: '④ ما يكتبه أمرُ المفتاح في الخزنة هو ما تقرؤه دالّةُ الإرسال',
    setting: '④ وإعدادُ التشغيل واحدٌ في التطبيق والسياسة وأمر المفتاح، وبأسماء المنصّات نفسِها',
    ask: '④ ونداءُ الفحص تعرفه الدالّة',
    oneGroup: '⑤ جسمُ أمر المفتاح مجموعةٌ واحدة',
};

const text = {};
for (const [k, rel] of Object.entries(FILES)) text[k] = fs.readFileSync(path.join(ROOT, rel), 'utf8');

console.log('\nما يُشغَّل على جدة لإشعارات التطبيقين');
const now = cases(text);
for (const k of Object.keys(now)) check(NAMES[k] || k, now[k] === true);
check('وكلُّ فحصٍ له اسمُه', Object.keys(now).join(' ') === Object.keys(NAMES).join(' '));

/** كسرةٌ في نسخةٍ بالذاكرة: المرساةُ فريدة، ويسقط ما سُمّي بعينه لا غيرُه. */
const broken = new Set();
const breakIt = (name, key, from, to, mustFail) => {
    if (text[key].split(from).length !== 2) { check(`🔨 ${name}`, false, 'المرساةُ ليست فريدة'); return; }
    const got = cases({ ...text, [key]: text[key].replace(from, () => to) });
    const fell = Object.keys(got).filter((k) => got[k] !== true).sort().join(' ');
    mustFail.forEach((k) => broken.add(k));
    check(`🔨 ${name}`, fell === [...mustFail].sort().join(' '), `سقط: «${fell}» والمقصود: «${mustFail.join(' ')}»`);
};
console.log('\n🔨 كسرات');
breakIt('هجرةٌ لا تقف عند أوّل خطأ', 'sql', '\\set ON_ERROR_STOP on\n', '', ['basics', 'bytes:sql']);
breakIt('الزائرُ يسجّل جهازاً', 'sql', 'text, text, text) TO authenticated;', 'text, text, text) TO anon, authenticated;', ['bytes:sql', 'grants']);
breakIt('محوُ الجهاز يحتاج جلسة', 'sql', 'public.device_push_release(text) TO anon, authenticated;', 'public.device_push_release(text) TO authenticated;', ['bytes:sql', 'grants']);
breakIt('معاملٌ لازمٌ جديدٌ لا يُرسله التطبيق', 'sql', 'p_app_version text DEFAULT NULL', 'p_app_version text DEFAULT NULL, p_model text', ['bytes:sql', 'params']);
breakIt('معاملٌ باسمٍ آخر في القاعدة', 'sql', 'public.device_push_release(p_token text)', 'public.device_push_release(p_value text)', ['bytes:sql', 'params']);
breakIt('التطبيقُ يُرسل معاملاً زائداً', 'app', 'p_platform: platform,', 'p_platform: platform, p_model: platform,', ['params']);
breakIt('والتطبيقُ يُغفل لازماً', 'app', '        p_platform: platform,\n', '', ['params']);
breakIt('التطبيقُ يقرأ إعداداً باسمٍ آخر', 'app', ".eq('key', 'native_push')", ".eq('key', 'app_push')", ['setting']);
breakIt('أمرُ المفتاح يشغّل إعداداً باسمٍ آخر', 'keys', "VALUES ('native_push', ", "VALUES ('app_push', ", ['bytes:keys', 'setting']);
breakIt('الدالّةُ تُجيب عن آيفون باسمٍ آخر', 'sender', 'ios: ios.why === ', 'iphone: ios.why === ', ['setting']);
breakIt('سرٌّ يُكتب باسمٍ لا يُقرأ', 'keys', '\\napns_team_id\\t%s', '\\napns_team\\t%s', ['bytes:keys', 'secrets']);
breakIt('والدالّةُ تقرأ سرّاً لا يُكتب', 'sender', "'apns_team_id', 'fcm_service_account'];", "'apns_team', 'fcm_service_account'];", ['secrets']);
breakIt('الدالّةُ لا تعرف نداءَ الفحص', 'sender', 'p.check === true', 'p.probe === true', ['ask']);
breakIt('وترويسةُ السرّ باسمٍ آخر', 'sender', "req.headers.get('x-push-secret')", "req.headers.get('x-secret')", ['ask']);
breakIt('الهجراتُ بترتيبٍ آخر', 'release', 'sql|v17_35c_purge_never_blocked.sql\nsql|v17_40_device_push.sql', 'sql|v17_40_device_push.sql\nsql|v17_35c_purge_never_blocked.sql', ['release']);
breakIt('دالّةُ الإرسال سقطت من أمر النشر', 'release', 'fn|send-push/index.ts\n', '', ['release']);
breakIt('أمرُ المفتاح لا يُقرأ كلُّه قبل أن يُنفَّذ', 'keys', '\nexit $rc\n}\n', '\nexit $rc\n', ['bytes:keys', 'oneGroup']);
check('ولكلّ فحصٍ كسرتُه', Object.keys(NAMES).every((k) => broken.has(k)), Object.keys(NAMES).filter((k) => !broken.has(k)).join(' '));

console.log(`\n${failed ? '❌' : '✅'} ما يُشغَّل على جدة لإشعارات التطبيقين: ${passed} نجح · ${failed} فشل`);
process.exitCode = failed ? 1 : 0;
