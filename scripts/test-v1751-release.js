#!/usr/bin/env node
/**
 * محوُ الحساب كاملاً — ما يُشغَّل على جدة يطابق بعضُه بعضاً (v17.51).
 * ═════════════════════════════════════════════════════════════════════
 *  ① الهجرةُ: تقف عند أوّل خطأ · حارسُ المختبر · معاملةٌ واحدة · وهي ما جُرِّب على PostgreSQL حقيقيّ حرفاً بحرف.
 *  ② الليليّةُ تنادي الدالّةَ بعنوانها وعمليّتها وترويستها وسرّها، والدالّةُ تنادي القاعدةَ باسم معاملها، والمستودعاتُ واحدةٌ فيهما.
 *  ③ لا يُسأل عن الملفّات بغير مفتاح الخدمة، ولا يُقرأ الطابورُ بمفتاحٍ ولا بجلسة.
 *  ④ يُجمع ما يدلّ على الملفّات قبل أن يُمحى، ولا صفَّ ملفٍّ يُحذف من القاعدة، ونصُّ `purge_expired_accounts` لا يُمسّ.
 *  ⑤ ملفُّ الإصدار يضع الدالّةَ كلَّها والهجرةَ، وما يضعه `seed-function.sh` يجيب عن فحصه.
 *  ⑥ وسكربتُ المكان الأوّل يُشغَّل هنا على خادمٍ وهميّ: لا يلمس دالّةً قائمة، ولا يترك نصفَ مجلّد.
 *  🔨 وكلُّ فحصٍ يُكسر وحده فيسقط هو.
 */
/* global Request */
'use strict';
process.exitCode = 1;
require('./lib/linuxOnly')('هجرةُ v17.51');

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { sqlCode, migrationBasics } = require('./lib/migrationText');
const { signatures } = require('./lib/rpcCalls');
const { walk } = require('./lib/walk');

const ROOT = path.join(__dirname, '..');
const NAME = 'account-files';
const EDGE = `supabase/functions/${NAME}`;
const FILES = { sql: 'supabase/migrations/v17_51_account_erasure.sql', cols: 'supabase/migrations/v17_51b_private_reads.sql', edge: `${EDGE}/index.ts`, release: 'supabase/ops/releases/v17.51.release', seed: 'supabase/ops/seed-function.sh' };
/** بصمتا ما جُرِّب. تُحدَّثان بعد إعادة التجربة — لا قبلها. */
const REHEARSED = { sql: '8b5f1398da981f452613b6748ec652008d3d51888dee718a8581506a8cc70fa3', cols: '12247e6583a2c531ffb313f983de5686a567eb4009ac0c46fa0e2f9775ebcae0' };
const hashOf = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };
const same = (a, b) => [...a].sort().join() === [...b].sort().join();
const one = (text, re) => (re.exec(text) || [])[1];
const body = (sql, name) => (new RegExp(`CREATE OR REPLACE FUNCTION (?:public|taki_internal)\\.${name}\\([\\s\\S]*?AS \\$fn\\$([\\s\\S]*?)\\$fn\\$`).exec(sql) || [])[1] || '';
const quoted = (text) => [...(text || '').matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);

// ═══ الخادمُ الوهميّ ═══
const FN_DIR = '/opt/taki/supabase/volumes/functions';
/** يُشغّل السكربتَ على مجلّدٍ مؤقّت: `sudo` تُنفّذ ما بعدها، و`fail` أمرٌ يفشل منها. */
function runSeed(seed, { args = [NAME], setup = () => {}, fail = '' } = {}) {
    const box = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-seed-'));
    try {
        const dir = path.join(box, 'functions'), bin = path.join(box, 'bin');
        fs.mkdirSync(path.join(dir, 'main'), { recursive: true }); fs.mkdirSync(bin);
        fs.writeFileSync(path.join(dir, 'main', 'index.ts'), 'main', { mode: 0o640 });
        setup(dir);
        fs.writeFileSync(path.join(bin, 'sudo'), `#!/usr/bin/env bash\n[ "$1" = -n ] && shift\n[ "$1" = "${fail}" ] && exit 1\nexec "$@"\n`, { mode: 0o755 });
        fs.writeFileSync(path.join(box, 'seed.sh'), seed.split(FN_DIR).join(dir));
        const r = spawnSync('bash', [path.join(box, 'seed.sh'), ...args], { encoding: 'utf8', input: '', timeout: 20_000, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
        const file = path.join(dir, NAME, 'index.ts'), there = fs.existsSync(file);
        return { code: r.status, out: r.stdout + r.stderr, text: there ? fs.readFileSync(file, 'utf8') : null, mode: there ? fs.statSync(file).mode & 0o777 : 0, dirs: fs.readdirSync(dir).sort().join(' ') };
    } finally { fs.rmSync(box, { recursive: true, force: true }); }
}
/** ما يجيب به المكانُ الأوّل. */
async function answerOf(source) {
    let handler = null;
    new Function('Deno', source)({ serve: (h) => { handler = h; } });
    const r = await handler(new Request('http://fn/', { method: 'POST', body: '{}' }));
    return { status: r.status, text: await r.text() };
}

const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
/** ما تطلبه الواجهةُ من صفّ المتجر: كلُّ قراءةٍ بقائمتها، وما تُصفّي به. وقراءةٌ بغير قائمةٍ مكتوبةٍ تُعدّ «؟». */
const asksOfStore = (src) => src.split(/\.from\(['"`]store_profiles['"`]\)/).slice(1).flatMap((chunk) => {
    const list = one(chunk, /^[\s\S]{0,400}?\.select\(['"`]([a-z_, ]+)['"`]\)/), by = one(chunk, /^[\s\S]{0,600}?\.eq\('([a-z_]+)'/);
    return [...(list || '؟').split(','), by || '؟'].map((x) => x.trim());
});
const PRIVATE = /^(email|phone|address|admin_notes|discount_percentage|custom_features|subscription_\w+|free_\w+|package_\w+)$/;

const cases = async (t) => {
    const cols = sqlCode(t.cols), granted = (one(cols, /GRANT SELECT \(([^)]*)\) ON public\.store_profiles TO authenticated;/) || '').split(',').map((x) => x.trim()).filter(Boolean), wanted = asksOfStore(t.app), asksMail = one(cols, /FUNCTION public\.account_exists\([\s\S]*?AS \$function\$([\s\S]*?)\$function\$;/) || 'ILIKE';
    const sql = sqlCode(t.sql), basics = [t.sql, t.cols].map(migrationBasics), sigs = signatures(sql), night = body(sql, 'taki_erased_accounts_night'), rest = body(sql, 'erase_account_rest'), due = body(sql, 'account_files_due');
    const swept = night.slice(night.indexOf('IF v_ids IS NOT NULL THEN'), night.indexOf('INTO v_old')), whole = one(rest, /IF p_gone THEN([\s\S]*?)END IF;/) || '';
    const rpc = one(t.edge, /service\.rpc\('([a-z_]+)'/), arg = one(t.edge, /service\.rpc\('[a-z_]+', \{ ([a-z_]+):/);
    const key = one(t.edge, /\.eq\('key', '([a-z_]+)'\)/), buckets = quoted(one(t.edge, /const BUCKETS = \[([^\]]*)\]/));
    const used = new Set([...sql.matchAll(/bucket_id (?:= ('[a-z]+')|IN \(([^)]*)\))/g)].flatMap((m) => quoted(m[1] || m[2])));
    const lines = t.release.split('\n').filter((l) => l && !l.startsWith('#')), of = (k) => lines.filter((l) => l.startsWith(`${k}|`)).map((l) => l.split('|').slice(1));
    const probe = of('probe')[0] || [], fresh = runSeed(t.seed), stub = fresh.text === null ? {} : await answerOf(fresh.text);
    const again = runSeed(t.seed, { setup: (d) => { fs.mkdirSync(path.join(d, NAME)); fs.writeFileSync(path.join(d, NAME, 'index.ts'), 'live'); } });
    const bad = [[], ['../x'], ['A'], ['a b'], ['.hidden']].map((args) => runSeed(t.seed, { args })), lost = runSeed(t.seed, { setup: (d) => fs.rmSync(path.join(d, 'main'), { recursive: true }) }), half = runSeed(t.seed, { fail: 'mv' });
    const kinds = [...rest.matchAll(/'([a-z]+):'\s*\|\|/g)].map((m) => m[1]), asked = [...night.matchAll(/WHEN '([a-z]+)'\s+THEN '[a-z_?]+\$'/g)].map((m) => m[1]);
    const firstWrite = Math.min(...['UPDATE ', 'DELETE FROM '].map((w) => rest.indexOf(`\n  ${w}`)).filter((i) => i >= 0));
    return {
        basics: basics.every((b) => b.stopFirst && b.labGuard && b.oneTransaction) && [sql, cols].every((x) => /NOTIFY pgrst, 'reload schema';/.test(x)),
        bytes: Object.entries(REHEARSED).every(([k, h]) => hashOf(t[k]) === h),
        columns: cols.includes('REVOKE SELECT ON public.store_profiles FROM PUBLIC, authenticated;') && wanted.length > 10 && wanted.every((c) => granted.includes(c)) && !granted.some((c) => PRIVATE.test(c)) && !/store_profiles\s*[(!]/.test(t.app),
        call: night.includes(`functions/v1/${NAME}'`) && night.includes(`body := '{"op":"${one(t.edge, /body\?\.op !== '([a-z]+)'/)}"}'::jsonb`) && night.includes(`'${one(t.edge, /req\.headers\.get\('([a-z-]+)'\)/)}', v_sec`),
        secret: Boolean(key) && night.includes(`WHERE key = '${key}'`) && sql.includes(`vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'app_secret:${key}'`) && !/RAISE[^;]*v_sec/.test(night),
        ask: Boolean(sigs[rpc]) && sigs[rpc].all.includes(arg) && same(buckets, used),
        shut: (sql.match(/GRANT /g) || []).length === 1 && /IF r\.proname = 'account_files_due' THEN EXECUTE format\('GRANT EXECUTE ON FUNCTION %s TO service_role', r\.obj\); END IF;/.test(sql)
            && /EXECUTE format\('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', r\.obj\);/.test(sql) && /REVOKE ALL ON taki_internal\.erased_accounts, taki_internal\.erased_files, taki_internal\.invoice_customers FROM PUBLIC, anon, authenticated, service_role;/.test(sql)
            && ['erased_accounts', 'erased_files', 'invoice_customers'].every((x) => sql.includes(`ALTER TABLE taki_internal.${x} ENABLE ROW LEVEL SECURITY;`)) && /IF v_n <> 8 THEN RAISE/.test(sql),
        first: rest.includes('INSERT INTO taki_internal.erased_accounts') && rest.indexOf('INSERT INTO taki_internal.erased_accounts') < firstWrite,
        // كلُّ رقمٍ يُكتب في الطابور بنوعه تسأل عنه الكنسةُ بمفتاح ذلك النوع وحده. ومعرّفُ الحساب وحده تحت أيّ مفتاح.
        typed: same(kinds, ['user', ...asked]) && /WHERE f\.kind = 'user'\s+OR e\.key ~\* CASE f\.kind/.test(night) && night.includes('JOIN refs f ON f.val = e.value') && (night.match(/DELETE FROM public\.notifications/g) || []).length === 1,
        // ما يحتاجه من مُحي: فاتورتُه تُحفظ قبل أن تُفرَّغ أرقامُه، والسرُّ يذهب مع صفّه، وصفٌّ يُحذف كلُّه يمرّ من هنا قبل حذفه.
        paper: rest.includes('INSERT INTO taki_internal.invoice_customers') && rest.indexOf('INSERT INTO taki_internal.invoice_customers') < rest.indexOf('SET vat_number = NULL') && /from taki_internal\.invoice_customers c where c\.user_id = p_merchant_id;\s+if found then return v_out; end if;/.test(sql),
        paths: ['merchant_gateways', 'stock_integrations'].every((x) => new RegExp(`TRIGGER tr_zz_forget_secrets AFTER DELETE ON public\\.${x}\\s+FOR EACH ROW EXECUTE FUNCTION public\\.taki_forget_secrets\\(\\)`).test(sql))
            && /TRIGGER tr_zz_erase_account_rest AFTER UPDATE OF is_anonymized ON public\.users/.test(sql) && /TRIGGER tr_zz_erase_deleted_account BEFORE DELETE ON public\.users/.test(sql),
        // صفٌّ يُحذف مع صاحبه لا يُكتب فيه: حارسُ السجلّ التجاريّ يردّ خدمةَ الدخول. والفرعُ يُغلق مع تسميته: حارسُ تكرار الاسم يسأل المفتوحة.
        leaves: /UPDATE public\.store_profiles\s[^;]*WHERE NOT p_gone AND store_id = p_user;/.test(rest) && /UPDATE public\.store_branches b SET is_active = false,[^;]*WHERE NOT p_gone AND n\.id = b\.id;/.test(rest),
        // جوالٌ مفرَّغٌ لا يمنع محوَ غيره من المسابقة نفسِها.
        once: sql.includes('DROP CONSTRAINT IF EXISTS contest_entries_contest_id_phone_key;') && sql.includes("INDEX IF NOT EXISTS contest_entries_phone_once ON public.contest_entries (contest_id, phone) WHERE phone <> '';"),
        // نصُّ التحذير يتبدّل بالمحو، والكاشفُ يعرف تحذيرَه السابق بنصّه.
        quiet: /\('taki_cancel_abuse_scan',\s+1, \$a\$\(AND u\\\.user_type <> 'admin'\)\$a\$,\s+\$b\$\\1 AND u\.deleted_at IS NULL\$b\$, 'u\.deleted_at IS NULL'\)/.test(sql) && sql.includes('CONTINUE WHEN position(r.mark IN v_def) > 0;'),
        // كلُّ جملةٍ في الكنسة تقرأ الطابورَ من أوّله إلا بقيد: من مُحي أثناءها لم تكنسه الجملُ السابقة.
        fixed: night.includes('ORDER BY a.erased_at FOR UPDATE) q;') && swept.split('taki_internal.erased_accounts').length > 5
            && swept.split('taki_internal.erased_accounts').slice(1).every((x) => /^(?: a)?(?:, unnest\(a\.\w+\) \w+)?\s+WHERE (?:a\.user_id IN \(SELECT unnest\(v_ids\)\)|user_id = r\.user_id;)/.test(x)),
        // مئةٌ لكلّ حسابٍ ثمّ مئةٌ أخرى، والوثائقُ أوّلُها (آخرُ المستودعات أبجديّاً)، وما سُئل عنه لا يعود في النداء نفسِه.
        fair: /row_number\(\) OVER \(ORDER BY l\.bucket DESC, l\.name\) - 1\) \/ 100/.test(night) && [...used].sort().pop() === 'verifications' && due.includes('ORDER BY f.asked_at NULLS FIRST, f.turn, f.user_id')
            && due.includes("f.asked_at IS NULL OR f.asked_at < now() - interval '1 hour'") && /WHERE f\.asked_at IS NOT NULL AND NOT EXISTS \(SELECT 1 FROM storage\.objects o/.test(due),
        named: sql.includes("unnest(ARRAY['', '.jpg'") && sql.includes("o.name = CASE e WHEN '' THEN n ELSE taki_internal.deal_file_stem(n) || e END"),
        log: /UPDATE public\.activity_log l\s+SET metadata = CASE WHEN l\.entity_type = 'user' THEN NULL ELSE/.test(swept),
        bot: /\('bot_submit_contest_entry',\s+1, \$a\$[^$]*\$a\$, \$b\$\\1user_id,\\2v_uid,\$b\$/.test(sql) && rest.includes("OR (user_id IS NULL AND phone = NULLIF(p_was ->> 'phone', ''))"),
        whole: ['email_outbox', 'pending_warnings', 'telegram_link_tokens', 'analytics_events', 'store_analytics_events', 'site_sessions', 'complaints', 'complaint_replies', 'reports', 'moderation_flags', 'user_warnings', 'activity_log',
            'admin_impersonation_log', 'verification_dup_attempts'].every((x) => new RegExp(`(?:DELETE FROM|UPDATE) public\\.${x}\\s[^;]*= p_user;`).test(whole)),
        paid: /\('tell_review',\s+2, [^\n]*\$b\$\\1, c\.store_id\);\$b\$/.test(sql) && /'kind', 'sub_pay', 'aboutId', p_about,/.test(body(sql, 'tell_admins_pay')),
        api: !/(DELETE FROM|UPDATE|TRUNCATE) storage\./i.test(sql) && !/FUNCTION public\.purge_expired_accounts/.test(sql),
        mail: /WHERE lower\(email\) = lower\(btrim\(p_email\)\) AND deleted_at IS NULL\)/.test(asksMail) && !/ILIKE/i.test(asksMail) && cols.includes('INDEX IF NOT EXISTS idx_users_email_lower ON public.users (lower(email));'),
        release: same(of('fn').map(([f]) => f), fs.readdirSync(path.join(ROOT, EDGE)).map((f) => `${NAME}/${f}`)) && of('sql').join() === `${path.basename(FILES.sql)},${path.basename(FILES.cols)}` && lines.findIndex((l) => l.startsWith('fn|')) < lines.findIndex((l) => l.startsWith('sql|')),
        probe: probe[0] === NAME && fresh.code === 0 && String(stub.status) === probe[1] && String(stub.text).includes(probe[2]) && t.edge.includes(`json(${probe[1]}, { error: '${probe[2]}' })`),
        fresh: fresh.code === 0 && fresh.dirs === `${NAME} main` && fresh.mode === 0o640,
        again: again.code === 0 && again.text === 'live' && again.dirs === `${NAME} main`,
        refuse: bad.every((r) => r.code === 1 && r.dirs === 'main') && lost.code === 1 && lost.dirs === '',
        half: half.code === 1 && half.dirs === 'main' && half.out.includes('❌'),
        why: { ask: `${rpc}(${arg}) · ${buckets} · ${[...used]}`, fresh: `${fresh.code} ${fresh.out} ${fresh.dirs} ${fresh.mode.toString(8)}`, half: `${half.code} ${half.dirs}`, refuse: bad.map((r) => `${r.code}:${r.dirs}`).join(' '), typed: `${kinds} · ${asked}`, columns: `خارج القائمة: ${wanted.filter((c) => !granted.includes(c))}` },
    };
};
const NAMES = {
    basics: '① الهجرةُ تقف عند أوّل خطأ · حارسُ المختبر · معاملةٌ واحدة', bytes: '① وهما ما جُرِّب', columns: '① الحسابُ المسجَّل يقرأ من صفّ المتجر ما تطلبه الواجهةُ، لا أكثر', mail: '① «هل البريدُ مسجَّل» تُسأل بالبريد كاملاً وعلى فهرس',
    call: '② الليليّةُ تنادي الدالّةَ بعنوانها وعمليّتها وترويستها', secret: '② وسرٌّ واحدٌ باسمه في الطرفين، يُولَّد هناك ولا يُطبع', ask: '② والدالّةُ تسأل باسم المعامل، والمستودعاتُ واحدةٌ فيهما',
    shut: '③ السؤالُ بمفتاح الخدمة وحده، والطابورُ مغلقٌ على الجميع', first: '④ يُجمع ما يدلّ على الملفّات قبل أوّل محو', typed: '④ رقمٌ يختاره كاتبُه لا يصيب إشعارَ غيره', paper: '④ فاتورةُ الاشتراك تبقى كما صدرت', paths: '④ وكلُّ طريقٍ إلى الحذف يمرّ من هنا', api: '④ ولا ملفَّ يُحذف من القاعدة، ولا يُمسّ نصُّ المحو الليليّ',
    leaves: '④ صفٌّ يذهب مع صاحبه لا يُكتب فيه، والفرعُ يُغلق مع تسميته', once: '④ ثاني من يُمحى من مشاركي مسابقةٍ يُمحى', quiet: '④ وكاشفُ الإلغاءات لا ينظر في حسابٍ محذوف',
    fixed: '④ من مُحي أثناء الكنسة ينتظر الليلةَ القادمة', log: '④ وسجلُّ الإدارة لا يحفظ قيمَه', bot: '④ ومشاركتُه من البوت باسمه', whole: '④ وصفٌّ يُحذف كلُّه يُمحى منه ما يمحوه المحوُ الليليّ', paid: '④ وإشعارُ دفعته يحمل معرّفَه',
    fair: '② الملفّاتُ بالدور بين الحسابات، والوثائقُ أوّلُها', named: '② والملفُّ باسمه كما رُفع',
    release: '⑤ ملفُّ الإصدار: الدالّةُ كلُّها ثمّ الهجرة', probe: '⑤ وما يوضع أوّلاً يجيب عن فحصه، والدالّةُ مثلُه',
    fresh: '⑥ أوّلُ مرّة: مجلّدٌ واحدٌ بصلاحيّات الدوالّ القائمة', again: '⑥ دالّةٌ قائمةٌ لا تُمسّ', refuse: '⑥ اسمٌ بغير صيغته أو خادمٌ آخر: لا شيء', half: '⑥ وما فشل لا يترك نصفَ مجلّد',
};

const text = {};
for (const [k, rel] of Object.entries(FILES)) text[k] = fs.readFileSync(path.join(ROOT, rel), 'utf8');
text.app = walk(ROOT, ['src'], /\.tsx?$/).map((f) => stripComments(fs.readFileSync(path.join(ROOT, f), 'utf8'))).filter((s) => s.includes('store_profiles')).join('\n');
const broken = new Set();
const breakIt = async (name, key, from, to, mustFail) => {
    const n = text[key].split(from).length - 1;
    if (n !== 1) { check(`🔨 ${name}`, false, `المرساةُ ليست فريدة (${n})`); return; }
    const now = await cases({ ...text, [key]: text[key].replace(from, () => to) }), got = Object.keys(NAMES).filter((k) => now[k] !== true).sort().join(' ');
    mustFail.forEach((k) => broken.add(k));
    check(`🔨 ${name}`, got === [...mustFail].sort().join(' '), `سقط: «${got}» والمقصود: «${mustFail.join(' ')}»`);
};

(async () => {
    console.log('\nمحوُ الحساب كاملاً — ما يُشغَّل على جدة');
    const now = await cases(text);
    for (const k of Object.keys(NAMES)) check(NAMES[k], now[k] === true, now.why[k]);
    if (process.argv.includes('--hash')) for (const k of Object.keys(REHEARSED)) console.log(k, hashOf(text[k]));
    console.log('\n🔨 كسرات');
    await breakIt('الهجرةُ تُكمل بعد خطأ', 'sql', '\\set ON_ERROR_STOP on\n', '', ['basics', 'bytes']);
    await breakIt('الليليّةُ تنادي عمليّةً لا تعرفها الدالّة', 'sql', `'{"op":"sweep"}'`, `'{"op":"run"}'`, ['bytes', 'call']);
    await breakIt('الدالّةُ تقرأ السرَّ من ترويسةٍ أخرى', 'edge', "req.headers.get('x-taki-sweep')", "req.headers.get('x-taki-key')", ['call']);
    await breakIt('والدالّةُ تسأل عن سرٍّ آخر', 'edge', "'account_files_secret'", "'sub_sweep_secret'", ['secret']);
    await breakIt('معاملٌ بغير اسمه', 'edge', '{ p_limit: 500 }', '{ limit: 500 }', ['ask']);
    await breakIt('مستودعٌ ينقص الدالّة', 'edge', "'complaints', 'verifications']", "'complaints']", ['ask']);
    await breakIt('كلُّ حسابٍ يسأل عن الملفّات', 'sql', 'EXECUTE ON FUNCTION %s TO service_role', 'EXECUTE ON FUNCTION %s TO service_role, authenticated', ['bytes', 'shut']);
    await breakIt('الطابورُ يُقرأ', 'sql', 'REVOKE ALL ON taki_internal.erased_accounts, taki_internal.erased_files, taki_internal.invoice_customers FROM', 'REVOKE ALL ON taki_internal.erased_accounts FROM', ['bytes', 'shut']);
    await breakIt('يُمحى ما يدلّ على الملفّات قبل أن يُقرأ', 'sql', '  -- قبل كلّ شيء: ما يدلّ على ملفّاته، وعلى ما يذكره عند غيره.\n', "\n  UPDATE public.store_profiles SET avatar_url = NULL WHERE store_id = p_user;\n", ['bytes', 'first']);
    await breakIt('رقمٌ بلا نوعٍ في الطابور', 'sql', "UNION SELECT 'deal:'      || d.id ", 'UNION SELECT d.id ', ['bytes', 'typed']);
    await breakIt('والكنسةُ لا تسأل عن النوع', 'sql', "WHERE f.kind = 'user'\n", "WHERE f.kind <> ''\n", ['bytes', 'typed']);
    await breakIt('أرقامُه تُفرَّغ قبل أن تُحفظ لفاتورته', 'sql', '  -- فاتورةُ اشتراكه عند تاكي تبقى كما صدرت.\n', '  UPDATE public.store_profiles SET vat_number = NULL WHERE store_id = p_user;\n', ['bytes', 'paper']);
    await breakIt('رمزُ ربطٍ يبقى بعد حذف صفّه', 'sql', 'CREATE OR REPLACE TRIGGER tr_zz_forget_secrets AFTER DELETE ON public.stock_integrations FOR EACH ROW EXECUTE FUNCTION public.taki_forget_secrets();\n', '', ['bytes', 'paths']);
    await breakIt('صفٌّ يُحذف كلُّه يُقرأ بعد أن ذهبت صفوفُه', 'sql', 'tr_zz_erase_deleted_account BEFORE DELETE', 'tr_zz_erase_deleted_account AFTER DELETE', ['bytes', 'paths']);
    await breakIt('يُكتب في متجرٍ يُحذف صاحبُه', 'sql', '   WHERE NOT p_gone AND store_id = p_user;\n', '   WHERE store_id = p_user;\n', ['bytes', 'leaves']);
    await breakIt('الفرعُ يُسمّى وهو مفتوح', 'sql', "b SET is_active = false, name_ar", 'b SET name_ar', ['bytes', 'leaves']);
    await breakIt('جوالٌ مفرَّغٌ واحدٌ لكلّ مسابقة', 'sql', "(contest_id, phone) WHERE phone <> '';", '(contest_id, phone);', ['bytes', 'once']);
    await breakIt('حسابٌ محذوفٌ يُحذَّر', 'sql', "$b$\\1 AND u.deleted_at IS NULL$b$, 'u.deleted_at IS NULL')", "$b$\\1$b$, 'u.deleted_at IS NULL')", ['bytes', 'quiet']);
    await breakIt('الكنسةُ تقرأ الطابورَ من جديد', 'sql', "FROM taki_internal.erased_accounts a, unnest(a.files) n WHERE a.user_id IN (SELECT unnest(v_ids)))", 'FROM taki_internal.erased_accounts a, unnest(a.files) n)', ['bytes', 'fixed']);
    await breakIt('حسابٌ واحدٌ يأخذ كلَّ جواب', 'sql', 'ORDER BY f.asked_at NULLS FIRST, f.turn, f.user_id', 'ORDER BY f.queued_at, f.user_id', ['bytes', 'fair']);
    await breakIt('ملفٌّ بلاحقةٍ كبيرةٍ يُنسى', 'sql', "unnest(ARRAY['', '.jpg'", "unnest(ARRAY['.jpg'", ['bytes', 'named']);
    await breakIt('السجلُّ يحفظ ما عدّله المدير', 'sql', "CASE WHEN l.entity_type = 'user' THEN NULL ELSE l.metadata", "CASE WHEN false THEN NULL ELSE l.metadata", ['bytes', 'log']);
    await breakIt('مشاركةُ البوت بلا صاحب', 'sql', '$b$\\1user_id,\\2v_uid,$b$', '$b$\\1\\2$b$', ['bytes', 'bot']);
    await breakIt('جدولٌ يُنسى حين يُحذف الصفُّ كلُّه', 'sql', "    UPDATE public.user_warnings     SET context_message = NULL, context_barcode = NULL                  WHERE user_id = p_user;\n", '', ['bytes', 'whole']);
    await breakIt('إشعارُ الدفعة بلا معرّف', 'sql', '$b$\\1, c.store_id);$b$', '$b$\\1);$b$', ['bytes', 'paid']);
    await breakIt('صفُّ الملفّ يُحذف من القاعدة', 'sql', '  DELETE FROM public.store_name_requests  WHERE', '  DELETE FROM storage.objects WHERE owner_id = p_user;\n  DELETE FROM public.store_name_requests  WHERE', ['api', 'bytes']);
    await breakIt('شاشةٌ تطلب عموداً خارج القائمة', 'app', ".select('instant_refund')", ".select('subscription_plan')", ['columns']);
    await breakIt('القائمةُ تنقص عموداً تقرؤه شاشة', 'cols', 'store_terms, instant_refund, delivery', 'store_terms, delivery', ['bytes', 'columns']);
    await breakIt('والقائمةُ تزيد ما لا يحتاجه أحد', 'cols', '  store_id, avatar_url, bio,', '  store_id, email, avatar_url, bio,', ['bytes', 'columns']);
    await breakIt('منحُ الجدول كلِّه يبقى', 'cols', 'REVOKE SELECT ON public.store_profiles FROM PUBLIC, authenticated;\n', '', ['bytes', 'columns']);
    await breakIt('البريدُ يُقارَن بنمط بحث', 'cols', 'WHERE lower(email) = lower(btrim(p_email)) AND', 'WHERE email ILIKE p_email AND', ['bytes', 'mail']);
    await breakIt('الهجرةُ الثانية بلا حارس المختبر', 'cols', "= 'TAKI_LAB_TOKYO_MARKER_v1382'", "= 'OTHER'", ['basics', 'bytes']);
    await breakIt('والثانيةُ ليست في ملفّ الإصدار', 'release', 'sql|v17_51b_private_reads.sql\n', '', ['release']);
    await breakIt('الهجرةُ قبل الدالّة', 'release', 'fn|account-files/index.ts\n', '', ['release']);
    await breakIt('المكانُ الأوّل يجيب بغير ما يُنتظر', 'seed', '"error":"UNKNOWN_OP"', '"error":"SOON"', ['probe']);
    await breakIt('تُستبدل دالّةٌ قائمة', 'seed', 'if sudo -n test -e "$FN_DIR/$NAME"; then', 'if false; then sudo -n rm -rf "$FN_DIR/$NAME";', ['again']);
    await breakIt('اسمٌ يخرج من المجلّد', 'seed', '[[ "$NAME" =~ ^[a-z][a-z0-9-]{2,40}$ ]] || stop', '[ -n "$NAME" ] || stop', ['refuse']);
    await breakIt('صلاحيّاتٌ غيرُ صلاحيّات الدوالّ', 'seed', 'sudo -n chmod --reference="$FN_DIR/main/index.ts" "$FN_DIR/.$NAME.new/index.ts" &&', 'true &&', ['fresh']);
    await breakIt('نصفُ مجلّدٍ يبقى', 'seed', 'sudo -n rm -rf "$FN_DIR/.$NAME.new"; stop', 'stop', ['half']);
    check('وكلُّ فحصٍ أسقطته كسرة', Object.keys(NAMES).every((k) => broken.has(k)), Object.keys(NAMES).filter((k) => !broken.has(k)).join(' '));
    console.log(`\n${failed ? '❌' : '✅'} هجرةُ v17.51: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed ? 1 : 0;
})();
