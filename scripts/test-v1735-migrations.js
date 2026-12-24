#!/usr/bin/env node
'use strict';
/**
 * test-v1735-migrations.js — هجراتُ v17.35 الثلاث كما جُرّبت (سحبُ التوثيق · حذفُ رقم الهويّة · محوُ الحسابات).
 * ═══════════════════════════════════════════════════════════════════════════
 * سلوكُها أُثبت بتشغيلها على PostgreSQL 17.6 بأدوار جدة وعلى 16، وعبر GoTrue وPostgREST حقيقيَّين (progress.md).
 * وهذا الملفُّ يحرس ما بعد ذلك:
 *
 *  ① شروطُ كلّ هجرة إنتاج: وقوفٌ عند أوّل خطأ · حارسُ المختبر · معاملةٌ واحدةٌ آخرُها `COMMIT;`.
 *  ② وبصمةُ كلّ ملفٍّ بصمةُ ما جُرِّب: تعديلٌ بلا تجربةٍ بعده يسقط هنا.
 *  ③ وبصماتُ الدوالّ المكتوبةُ داخل الهجرة (يقبلها الحارسُ ويطلبها التحقّق) هي بصماتُ ما تكتبه فعلاً.
 *  ④ عقدُ الموقع مع القاعدة: كلُّ رمز رفضٍ تُعيده دالّةُ السحب تعرفه الشاشة، والحقلان اللذان تقرؤهما الشاشةُ
 *     تُعيدهما الدالّة، ولا يُرسل الموقعُ معاملاً لا تعرفه القاعدة (PostgREST يختار الدالّةَ بأسماء المعاملات،
 *     فاسمٌ زائدٌ يردّ النداءَ بـPGRST202).
 *  ⑤ وأمرُ النشر يحملها بالترتيب الذي جُرّب بالأداة نفسِها: الدالّةُ، ثمّ السحبُ، ثمّ رقمُ الهويّة، ثمّ المحوُ آخراً
 *     (تجربتُه تمرّ بجدول التوثيق كما تركته التي قبلها).
 *  🔨 وكلُّ فحصٍ يُكسر وحده فيسقط هو.
 */
process.exitCode = 1;

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sqlCode, migrationBasics } = require('./lib/migrationText');

const ROOT = path.join(__dirname, '..');
const FILES = {
    revoke: 'supabase/migrations/v17_35_revoke_verification.sql',
    nid: 'supabase/migrations/v17_35b_drop_owner_nid.sql',
    purge: 'supabase/migrations/v17_35c_purge_never_blocked.sql',
    screen: 'src/components/admin/verification/RevokeVerification.tsx',
    repo: 'src/repositories/verificationRepository.ts',
    release: 'supabase/ops/releases/v17.36.release',
};
/** بصمةُ ما جُرِّب. تُحدَّث بعد إعادة التجربة على PostgreSQL حقيقيّ — لا قبلها. */
const REHEARSED_SHA256 = {
    revoke: 'de889516c34445d782d157d9de2ec8e700d69ef98fbe2df172f5b31aed6cf1c8',
    nid: '5579374f4f5fda9172b18ca66a2f4fe0a0a8952d41f0b9cb6b6810e2a84f1eb9',
    purge: '413898d882de8b47db1a17a2eb6f9b840077fe724368132474963bc296eaf0bc',
};
/** الدوالُّ المستبدَلةُ كاملةً: اسمُها ⇐ [بصمةُ ما على الخادم اليوم · بصمةُ جسمها الجديد]. */
const BODIES = {
    revoke: { admin_revoke_verification: ['f5deb9fa3075fb81c15a3b0a2504780e', '5c42a4eb4bcfaa32dbeea69f1c61a401'] },
    nid: {
        merchant_set_verification_doc: ['da306f6cdb12c43765587938bcde1e8d', 'f11002b3a30e4cfd88bc2c1f94872a8d'],
        admin_list_verifications: ['7e5010241c10c09b76ddd72847474db7', 'ff5d7f023a7f3b236080b04512a1b1ed'],
    },
};
const MIGRATIONS = Object.keys(REHEARSED_SHA256);

let passed = 0;
let failed = 0;
const check = (name, ok, detail) => {
    if (ok) passed++; else failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};
const hash = (kind, s) => crypto.createHash(kind).update(s, 'utf8').digest('hex');

/** جسمُ دالّةٍ كما تحفظه القاعدةُ في `pg_proc.prosrc`: ما بين علامتَي الدولار حرفاً بحرف. */
const bodyOf = (sql, fn) => {
    const head = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${fn}(`);
    const from = sql.indexOf('AS $function$', head) + 'AS $function$'.length;
    const to = sql.indexOf('$function$;', from);
    return head < 0 || to < 0 ? '' : sql.slice(from, to);
};
/** أسماءُ معاملات الدالّة كما يراها PostgREST. */
const paramsOf = (sql, fn) => {
    const m = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\(([^)]*)\\)`).exec(sql);
    return m ? m[1].split(',').map((p) => p.trim().split(/\s+/)[0]) : [];
};
/** ما يُرسله الموقعُ في نداء الدالّة: مفاتيحُ الكائن الثاني في `rpc('اسم', { … })`. */
const sentBySite = (repo, fn) => {
    const m = new RegExp(`rpc\\('${fn}',\\s*\\{([^}]*)\\}`).exec(repo);
    return m ? [...m[1].matchAll(/(?:^|,)\s*(p_\w+)\s*:/g)].map((x) => x[1]) : [];
};

const cases = (t) => {
    const out = {};
    for (const k of MIGRATIONS) {
        const b = migrationBasics(t[k]);
        out[`basics:${k}`] = b.stopFirst && b.labGuard && b.oneTransaction;
        out[`bytes:${k}`] = hash('sha256', t[k]) === REHEARSED_SHA256[k];
    }
    for (const [k, fns] of Object.entries(BODIES)) {
        // لا بصمةَ في الهجرة غيرُ هذه: واحدةٌ مخطوءةٌ في الحارس أو التحقّق ترفض نشراً سليماً — أو تقبل نصّاً لا نعرفه.
        const written = [...sqlCode(t[k]).matchAll(/'([0-9a-f]{32})'/g)].map((m) => m[1]);
        const known = Object.values(fns).flat();
        out[`bodies:${k}`] = Object.entries(fns).every(([fn, [, md5]]) => hash('md5', bodyOf(t[k], fn)) === md5)
            && known.every((md5) => written.includes(md5)) && written.every((md5) => known.includes(md5));
    }
    const revokeBody = sqlCode(bodyOf(t.revoke, 'admin_revoke_verification'));
    const codes = [...revokeBody.matchAll(/'error',\s*'([A-Z_]+)'/g)].map((m) => m[1]);
    out.codesKnown = codes.length === 2 && codes.every((c) => t.screen.includes(`r.error === '${c}'`));
    out.fieldsRead = ['paused_deals', 'can_publish'].every((f) => revokeBody.includes(`'${f}', v_`) && t.repo.includes(`d.${f}`));
    const pairs = [['admin_revoke_verification', t.revoke], ['merchant_set_verification_doc', t.nid]];
    out.paramsKnown = pairs.every(([fn, sql]) => {
        const sent = sentBySite(t.repo, fn);
        const known = paramsOf(sql, fn);
        return sent.length > 0 && sent.every((p) => known.includes(p));
    });
    out.order = t.release.split('\n').filter((l) => /^(?:fn|sql)\|/.test(l)).join(' ')
        === `fn|phone-login/index.ts ${MIGRATIONS.map((k) => `sql|${path.basename(FILES[k])}`).join(' ')}`;
    return out;
};

const NAMES = {
    'basics:revoke': '① سحبُ التوثيق: تقف عند أوّل خطأ · حارسُ المختبر · معاملةٌ واحدة',
    'basics:nid': '① حذفُ رقم الهويّة: كذلك',
    'basics:purge': '① محوُ الحسابات: كذلك',
    'bytes:revoke': '② سحبُ التوثيق: الملفُّ هو ما جُرِّب',
    'bytes:nid': '② حذفُ رقم الهويّة: الملفُّ هو ما جُرِّب',
    'bytes:purge': '② محوُ الحسابات: الملفُّ هو ما جُرِّب',
    'bodies:revoke': '③ بصمةُ دالّة السحب المكتوبةُ هي بصمةُ ما يُكتب',
    'bodies:nid': '③ وكذلك دالّتا المستند والطابور',
    codesKnown: '④ كلُّ رمز رفضٍ من دالّة السحب تعرفه الشاشة',
    fieldsRead: '④ وما تقرؤه الشاشةُ من الجواب تُعيده الدالّة',
    paramsKnown: '④ ولا يُرسل الموقعُ معاملاً لا تعرفه القاعدة',
    order: '⑤ أمرُ النشر يحملها بالترتيب الذي جُرّب',
};

const text = {};
for (const [k, rel] of Object.entries(FILES)) text[k] = fs.readFileSync(path.join(ROOT, rel), 'utf8');

console.log('\nهجراتُ v17.35');
const now = cases(text);
for (const k of Object.keys(now)) check(NAMES[k] || k, now[k] === true);
check('وكلُّ فحصٍ له اسمُه', Object.keys(now).length === Object.keys(NAMES).length && Object.keys(now).every((k) => NAMES[k]));

/** كسرةٌ في نسخةٍ بالذاكرة: المرساةُ فريدة، ويسقط ما سُمّي بعينه لا غيرُه. */
const breakIt = (name, key, from, to, mustFail) => {
    if (text[key].split(from).length !== 2) { check(`🔨 ${name}`, false, 'المرساةُ ليست فريدة'); return; }
    const got = cases({ ...text, [key]: text[key].replace(from, () => to) });
    const fell = Object.keys(got).filter((k) => got[k] !== true).sort().join(' ');
    check(`🔨 ${name}`, fell === [...mustFail].sort().join(' '), `سقط: «${fell}» والمقصود: «${mustFail.join(' ')}»`);
};
console.log('\n🔨 كسرات');
breakIt('لا تقف عند أوّل خطأ', 'revoke', '\\set ON_ERROR_STOP on\n', '', ['basics:revoke', 'bytes:revoke']);
breakIt('بلا حارس المختبر', 'nid', "RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج", "RAISE NOTICE '🔴 هذه هجرةُ إنتاج", ['basics:nid', 'bytes:nid']);
breakIt('جملةٌ بعد التثبيت', 'purge', '\nCOMMIT;', '\nCOMMIT;\nSELECT 1;', ['basics:purge', 'bytes:purge']);
breakIt('سطرٌ تغيّر في دالّة السحب بلا تجربة', 'revoke', 'SET until = now()\n', 'SET until = until\n', ['bodies:revoke', 'bytes:revoke']);
breakIt('سطرٌ تغيّر في دالّة الطابور', 'nid', "'doc_path',   v.doc_path,", "'doc_path',   NULL,", ['bodies:nid', 'bytes:nid']);
breakIt('البصمةُ المطلوبةُ في التحقّق غيرُ المكتوبة', 'revoke', "md5(p.prosrc) = '5c42a4eb4bcfaa32dbeea69f1c61a401'", "md5(p.prosrc) = '00000000000000000000000000000000'", ['bodies:revoke', 'bytes:revoke']);
breakIt('رمزُ رفضٍ لا تعرفه الشاشة', 'screen', "r.error === 'REASON_REQUIRED'", "r.error === 'NO_REASON'", ['codesKnown']);
breakIt('الشاشةُ تقرأ حقلاً باسمٍ آخر', 'repo', 'Number(d.paused_deals)', 'Number(d.paused)', ['fieldsRead']);
breakIt('الموقعُ يُرسل معاملاً زائداً', 'repo', '{ p_doc_path: docPath }', '{ p_doc_path: docPath, p_doc_kind: docPath }', ['paramsKnown']);
breakIt('الموقعُ يُرسل السببَ باسمٍ آخر', 'repo', 'p_store_id: storeId, p_reason: reason?.trim() || null,\n        });\n        if (error) { logger.warn(\'admin_revoke_verification', 'p_store_id: storeId, p_why: reason?.trim() || null,\n        });\n        if (error) { logger.warn(\'admin_revoke_verification', ['paramsKnown']);
breakIt('المحوُ قبل رقم الهويّة في أمر النشر', 'release', 'sql|v17_35b_drop_owner_nid.sql\nsql|v17_35c_purge_never_blocked.sql', 'sql|v17_35c_purge_never_blocked.sql\nsql|v17_35b_drop_owner_nid.sql', ['order']);
breakIt('هجرةٌ سقطت من أمر النشر', 'release', 'sql|v17_35_revoke_verification.sql\n', '', ['order']);

console.log(`\n${failed ? '❌' : '✅'} هجراتُ v17.35: ${passed} نجح · ${failed} فشل`);
process.exitCode = failed ? 1 : 0;
