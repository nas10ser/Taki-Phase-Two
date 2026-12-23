#!/usr/bin/env node
'use strict';
/**
 * test-release-jeddah.js — أداةُ النشر على جدة (`supabase/ops/release-jeddah.sh`) وملفّاتُ إصداراتها (v17.33).
 *
 * الأداةُ تُشغَّل على خادم الإنتاج بأمرٍ يلصقه ناصر: تستبدل دوالَّ الحافة وتُشغّل الهجرات. فكلُّ حارسٍ فيها
 * يُثبَت هنا بالتنفيذ على خادمٍ وهميّ، ثمّ يُنزع وحده فيُرى سقوطُ مشهده هو.
 *
 * ① ملفّاتُ الإصدار (`supabase/ops/releases/*.release`): كلُّ سطرٍ بالصيغة التي تقرؤها الأداة، وكلُّ ملفٍّ يُسمّيه
 *    موجودٌ في المستودع — فاسمٌ خاطئٌ يُقال هنا قبل أن يصير أمراً فاشلاً بين يدَي ناصر.
 * ② الأداةُ نفسُها بلا تعديل، على خادمٍ وهميّ: `sudo`/`docker`/`curl`/`sleep`/`mktemp` بدائلُ في مجلّدٍ مؤقّت
 *    (القاعدةُ سجلٌّ في ملفّ · البوّابةُ تجيب بما في ملفّ الدالّة «العاملة» · والوقتُ افتراضيٌّ فلا انتظار)،
 *    والباقي أدواتُ النظام الحقيقيّة بمسارٍ مغلق — فأداةٌ تنقص تُرى. وناقلُ السجلّ `tail` الحقيقيّ.
 *    ومشاهدُ انقطاع الاتّصال وإشاراتِ الإيقاف تُوقف الأداةَ عند نقطةٍ معلومةٍ في بديل (`SHIM_HOLD_*`) حتى يُطلقها
 *    الاختبار: يُغلق أنبوبُ المشغّل أو تُرسل الإشارة والأداةُ واقفة — فلا سباقَ توقيت. وتُشغَّل بنوعَي الوصل:
 *    أنبوبٌ حقيقيٌّ يقرؤه `cat` (هكذا يوصل sshd ناتجَ الأمر: `USE_PIPES` في session.c) ومقبسُ Node.
 * 🔨 كسرات: كلُّ حارسٍ يُنزع وحده من نسخةٍ في الذاكرة، فيسقط فحصُه ويبقى غيرُه.
 * ③ المشاهدُ نفسُها والأداةُ بمحلّيّةٍ لاتينيّة (ما يبتلع متغيّراً قبل حرفٍ غير لاتينيّ يموت هناك لا هنا).
 *
 * و② و🔨 و③ دقيقتان ونصف وتقيس عمليّاتٍ حقيقيّة (إشارات · أنابيب · أقفال) ⇒ لا تُعاد في كلّ بناء:
 *   node scripts/test-release-jeddah.js --full   يُشغّلها كلَّها، وعند نجاحٍ كاملٍ يكتب ختماً ببصمات ما قِيس
 *                                                (`scripts/test-release-jeddah.seal.json` — لا يُحرَّر باليد).
 *   node scripts/test-release-jeddah.js          (في `npm test`) ① ثمّ يتحقّق أن الختمَ لهذه البايتات بعينها:
 *                                                الأداة · هذا الملفّ · مكتبةُ الكسر · ملفُّ الإصدار. فأيُّ تعديلٍ على
 *                                                أحدها بلا تشغيلٍ كاملٍ بعده يُسقط البناء.
 *
 * وما لا يثبته خادمٌ وهميّ (الهجراتُ الحقيقيّة · GoTrue وPostgREST · قفلُ القاعدة الحقيقيّ) جُرّب قبل النشر
 * بهذه المشاهد نفسِها على PostgreSQL وGoTrue وPostgREST حقيقيّة — انظر `progress.md` (v17.33).
 */
process.exitCode = 1;

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const { makeBreakOf } = require('./lib/breakOf');
const { sqlCode } = require('./lib/migrationText');

// صلاحيّاتُ ما تُنشئه الأداةُ تُقاس (سجلُّ التشغيل لصاحبه وحده) — فقناعُ الإنشاء هنا معلومٌ لا موروث
process.umask(0o022);

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const TOOL = 'supabase/ops/release-jeddah.sh';
const RELEASES = 'supabase/ops/releases';
const SHA = '0123456789abcdef0123456789abcdef01234567';
const LAB_MARKER = 'TAKI_LAB_TOKYO_MARKER_v1382';
const FULL = process.argv.includes('--full');
const SEAL = 'scripts/test-release-jeddah.seal.json';
// ما تقيسه المشاهدُ والكسرات: تغيّرُ بايتٍ في أحدها يُبطل الختم
const SEALED = [TOOL, 'scripts/test-release-jeddah.js', 'scripts/lib/breakOf.js', `${RELEASES}/v17.33.release`];
const sealNow = () => Object.fromEntries(SEALED.map((f) => [f, crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, f))).digest('hex')]));
// حكمُ الختم — دالّةٌ خالصة: تُجرَّب في ① على أختامٍ معطوبةٍ عمداً، فلا يُصدَّق ختمٌ لم يُرَ رفضُ مثله
const sealVerdict = (seal, now) => {
    if (!seal || typeof seal !== 'object' || !seal.inputs || typeof seal.inputs !== 'object') return { ok: false, why: 'لا ختم' };
    const stale = SEALED.filter((f) => typeof now[f] !== 'string' || seal.inputs[f] !== now[f]);
    if (stale.length) return { ok: false, why: `تغيّر بعد آخر تشغيلٍ كامل: ${stale.join(' · ')}` };
    if (seal.complete !== true || !Number.isInteger(seal.passed) || seal.passed <= 0) return { ok: false, why: 'الختمُ ناقص' };
    return { ok: true, why: '' };
};

let passed = 0;
let failed = 0;
let done = false;
const check = (name, ok, detail) => {
    if (ok) passed++; else failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};
process.on('beforeExit', () => {
    if (!done) { console.error('❌ test-release-jeddah: لم يكتمل'); process.exit(1); }
});
const breakOf = makeBreakOf(check);
const count = (text, needle) => text.split(needle).length - 1;

// ── ① ملفّاتُ الإصدار ───────────────────────────────────────────────────
// الصيغُ الثلاث كما تكتبها الأداة حرفاً بحرف: إن غيّرتها الأداةُ سقط الفحصُ الأوّل، فلا تنحرف النسختان بصمت.
const GRAMMAR = {
    fn: '^[a-z0-9-]+/[A-Za-z0-9_-]+\\.ts$',
    probeFn: '^[a-z0-9-]+$',
    probeStatus: '^[0-9]{3}$',
    sql: '^[A-Za-z0-9_]+\\.sql$',
    rel: '^v[0-9]+\\.[0-9]+[a-z]?$',
};
function parseManifest(text) {
    const out = { fns: [], probes: [], sqls: [], bad: [] };
    for (const raw of text.split('\n')) {
        const line = raw.replace(/\r$/, '');
        if (line === '' || line.startsWith('#')) continue;
        const [kind, a = '', b = '', c = '', ...rest] = line.split('|');
        const d = rest.join('|');
        if (kind === 'fn' && new RegExp(GRAMMAR.fn).test(a) && !b) out.fns.push(a);
        else if (kind === 'probe' && new RegExp(GRAMMAR.probeFn).test(a) && new RegExp(GRAMMAR.probeStatus).test(b) && c && d) out.probes.push({ fn: a, status: b, needle: c, body: d });
        else if (kind === 'sql' && new RegExp(GRAMMAR.sql).test(a) && !b) out.sqls.push(a);
        else out.bad.push(line);
    }
    return out;
}
// إعادةُ الهجرة آليّاً حين تجد القاعدةَ مشغولة (وإعادةُ الأمر كلِّه باليد) تقومان على أن الفاشلةَ لا تُبقي أثراً:
// معاملةٌ واحدة، ولا كتابةَ خارجها (قبلها حارسٌ وفحصٌ يقرآن، وبعدها جدولُ نتيجةٍ يقرأ).
const WRITES = /\b(INSERT\s+INTO|UPDATE\s+[\w."]+\s+SET|DELETE\s+FROM|MERGE\s+INTO|CREATE\s|ALTER\s|DROP\s|GRANT\s|REVOKE\s|TRUNCATE\s|COMMENT\s+ON|NOTIFY\s|COPY\s|LOCK\s+TABLE|REINDEX\s|VACUUM\b|set_config\s*\()/i;
function notRetrySafe(sql) {
    const code = sqlCode(sql);
    const begins = [...code.matchAll(/^BEGIN;$/gm)];
    const commits = [...code.matchAll(/^COMMIT;$/gm)];
    if (begins.length !== 1 || commits.length !== 1 || begins[0].index > commits[0].index) return 'ليست معاملةً واحدة';
    const outside = code.slice(0, begins[0].index) + code.slice(commits[0].index + 'COMMIT;'.length);
    const w = WRITES.exec(outside);
    if (w) return `تكتب خارج معاملتها («${w[0].trim()}»)`;
    // ولا جملةَ بعد التثبيت ولو كانت قراءة: فشلُها يُخرج psql بحالة «خطأٌ في السكربت» والهجرةُ ثابتة — والأداةُ تقول عن
    // تلك الحالة «رُفضت ولم تُبقِ أثراً». فجدولُ النتيجة داخل المعاملة.
    return code.slice(commits[0].index + 'COMMIT;'.length).trim() ? 'تُنفّذ جملةً بعد تثبيتها' : '';
}
function manifestCases(files, tool) {
    const out = {};
    out.grammarIsTheTools = [GRAMMAR.fn, GRAMMAR.sql, GRAMMAR.rel].every((re) => tool.includes(`=~ ${re} ]]`))
        && tool.includes(`[[ "$a" =~ ${GRAMMAR.probeFn} && "$b" =~ ${GRAMMAR.probeStatus} && -n "$c" && -n "$d" ]]`);
    // الأداةُ مجموعةٌ واحدة يقرؤها bash كاملةً قبل أن ينفّذ منها سطراً: أوّلُ سطرَي كودٍ `set -u` ثمّ `{`، وآخرُ سطرين
    // `exit 0` ثمّ `}` — فلا أمرَ يُقرأ من الملفّ بعد أن بدأ التنفيذ. ولا تُغلق في المنتصف: كلُّ `}` في أوّل سطرٍ غيرَ
    // الأخير إغلاقُ دالّةٍ فُتحت بسطرها.
    const codeLines = tool.split('\n').filter((l) => l.trim() !== '' && !/^\s*#/.test(l));
    const lineCount = (re) => (tool.match(re) || []).length;
    out.wholeParsed = codeLines[0] === 'set -u' && codeLines[1] === '{'
        && codeLines[codeLines.length - 2] === 'exit 0' && codeLines[codeLines.length - 1] === '}'
        && lineCount(/^\{$/gm) === 1 && lineCount(/^\}$/gm) === lineCount(/^[A-Za-z_]+\(\) \{$/gm) + 1;
    out.found = Object.keys(files.manifests).length > 0;
    const problems = [];
    for (const [name, text] of Object.entries(files.manifests)) {
        if (!new RegExp(GRAMMAR.rel).test(name.replace(/\.release$/, '')) || !name.endsWith('.release')) problems.push(`${name}: اسمُ الملفّ`);
        const m = parseManifest(text);
        for (const l of m.bad) problems.push(`${name}: سطرٌ لا تقرؤه الأداة «${l}»`);
        if (m.fns.length + m.sqls.length === 0) problems.push(`${name}: لا دالّةَ ولا هجرة`);
        const all = [...m.fns, ...m.sqls, ...m.probes.map((p) => `probe:${p.fn}`)];
        if (new Set(all).size !== all.length) problems.push(`${name}: بندٌ مكرّر`);
        for (const f of m.fns) {
            if (!files.exists(`supabase/functions/${f}`)) problems.push(`${name}: الدالّةُ ${f} ليست في المستودع`);
            if (!m.probes.some((p) => p.fn === f.split('/')[0])) problems.push(`${name}: ${f} بلا قياس`);
        }
        for (const p of m.probes) {
            if (!m.fns.some((f) => f.split('/')[0] === p.fn)) problems.push(`${name}: قياسٌ لدالّةٍ لا ينشرها (${p.fn})`);
            try { JSON.parse(p.body); } catch { problems.push(`${name}: جسمُ قياس ${p.fn} ليس JSON`); }
        }
        for (const s of m.sqls) {
            if (!files.exists(`supabase/migrations/${s}`)) { problems.push(`${name}: الهجرةُ ${s} ليست في المستودع`); continue; }
            const sql = files.read(`supabase/migrations/${s}`);
            if (!sql.startsWith('\\set ON_ERROR_STOP on\n')) problems.push(`${name}: ${s} لا تبدأ بـON_ERROR_STOP`);
            if (!sqlCode(sql).includes(LAB_MARKER)) problems.push(`${name}: ${s} بلا حارس المختبر`);
            const why = notRetrySafe(sql);
            if (why) problems.push(`${name}: ${s} ${why} — والأداةُ تُعيدها آليّاً عند انشغال القاعدة`);
        }
    }
    out.valid = problems.length === 0;
    out.problems = problems;
    // v17.33: الترتيبُ الذي جُرّب على خدماتٍ حقيقيّة — الدالّتان، ثمّ الهجراتُ الأربع بهذا التسلسل
    const m33 = parseManifest(files.manifests['v17.33.release'] || '');
    out.order1733 = m33.fns.join(' ') === 'telegram-auth/index.ts phone-login/index.ts'
        && m33.sqls.join(' ') === 'v17_33_admin_hidden_synthetic_email.sql v17_33b_chat_identity_guard.sql v17_25_windows_days_or_date.sql v17_33c_link_token_search_path.sql';
    return out;
}
const repoFiles = () => ({
    manifests: Object.fromEntries(fs.readdirSync(path.join(ROOT, RELEASES)).filter((f) => !f.startsWith('.')).map((f) => [f, read(`${RELEASES}/${f}`)])),
    exists: (rel) => fs.existsSync(path.join(ROOT, rel)),
    read,
});

// ── ② الخادمُ الوهميّ ───────────────────────────────────────────────────
const which = (name) => {
    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
        const p = path.join(dir, name);
        try { fs.accessSync(p, fs.constants.X_OK); if (fs.statSync(p).isFile()) return p; } catch { /* ليس هنا */ }
    }
    return '';
};
// الأدواتُ الحقيقيّة التي تُتاح للأداة ولبدائلها — وحدها (المسارُ مغلق)
const REAL_TOOLS = ['cat', 'cp', 'cut', 'date', 'flock', 'grep', 'head', 'ln', 'mkdir', 'seq', 'sha256sum', 'tail', 'tee', 'test', 'true'];
const BASH = which('bash');
const REAL_SLEEP = which('sleep');
const REAL_ENV = which('env');
const MISSING = ['bash', 'sleep', 'env', ...REAL_TOOLS].filter((t) => !which(t));
// بديلُ docker يُعيد INT وTERM إلى أصلهما بـ`env --default-signal` (coreutils 8.31 فما بعد) — يُسأل عنه هنا مرّة
if (REAL_ENV && which('true') && spawnSync(REAL_ENV, ['--default-signal=INT,TERM', which('true')]).status !== 0) MISSING.push('env --default-signal');
// مشاهدُ الناقل تقرأ جدولَ العمليّات (من يتبع سجلَّ هذا الصندوق · ما يمسكه من واصفات · ما يتجاهله من إشارات)
if (!fs.existsSync('/proc/self/cmdline')) MISSING.push('/proc');

const SHIMS = {
    sudo: `#!@BASH@
SB='@SB@'
if [ "\${1:-}" = "-n" ]; then
  if [ -n "\${SHIM_SUDO_PW:-}" ]; then echo "sudo: a password is required" >&2; exit 1; fi
  shift
fi
args=()
for a in "$@"; do
  case "$a" in /opt/taki/supabase/volumes/functions*) a="$SB/fn\${a#/opt/taki/supabase/volumes/functions}" ;; esac
  args+=("$a")
done
set -- "\${args[@]}"
if [ "\${1:-}" = "sha256sum" ] && [ -n "\${SHIM_SHA_FAIL_AT:-}" ]; then
  n=$(( $(cat "$SB/state/sha.count") + 1 )); echo "$n" > "$SB/state/sha.count"
  case ",$SHIM_SHA_FAIL_AT," in *",$n,"*) echo "sha256sum: \${2:-}: Input/output error" >&2; exit 1 ;; esac
fi
if [ "\${1:-}" = "cp" ] && [ $# -eq 3 ]; then
  case "$2" in "$SB"/tmp/*)
    if [ -n "\${SHIM_CP_FAIL:-}" ]; then echo "cp: cannot create regular file: Read-only file system" >&2; exit 1; fi
    if [ -n "\${SHIM_BAD_COPY:-}" ]; then echo "garbage ((" > "$3"; exit 0; fi ;;
  esac
  case "$3" in */taki-release-backups/*)
    if [ -n "\${SHIM_BAD_BACKUP:-}" ]; then echo "x" > "$3"; exit 0; fi ;;
  esac
fi
exec "$@"
`,
    // عميلُ docker الحقيقيُّ يلتقط INT وTERM ويخرج بهما خروجاً عاديّاً (130 · 143) ولو بدأ وهما متجاهَلتان، وHUP تبقى
    // كما ورثها — قِيس على docker 29.10 مع `restart` و`exec -i`. والصدفةُ لا تلتقط إشارةً دخلتها متجاهَلة ⇒ يُعاد
    // تشغيلُ البديل عبر `env --default-signal` ثمّ يلتقطهما. (بديلٌ يرث التجاهلَ أرحمُ من الحقيقيّ: يُكمل ما يقطعه ذاك.)
    docker: `#!@BASH@
SB='@SB@'
if [ -z "\${SHIM_DOCKER_SIGS:-}" ]; then export SHIM_DOCKER_SIGS=1; exec '@ENV@' --default-signal=INT,TERM '@BASH@' "$0" "$@"; fi
trap 'exit 130' INT
trap 'exit 143' TERM
echo "docker $*" >> "$SB/state/docker.log"
case "\${1:-}" in
  inspect)
    case "\${3:-}" in
      *State.Running*)
        case "\${4:-}" in
          supabase-db) if [ -n "\${SHIM_DB_DOWN:-}" ]; then echo false; else echo true; fi ;;
          supabase-edge-functions) if [ -n "\${SHIM_EDGE_DOWN:-}" ] || [ -s "$SB/state/edge.dead" ]; then echo false; else echo true; fi ;;
          *) exit 1 ;;
        esac ;;
      *Config.Image*) echo "sandbox/\${4:-}:test" ;;
      *) exit 125 ;;
    esac ;;
  exec)
    if [ "\${2:-}" != "-i" ] || [ "\${3:-}" != "supabase-db" ] || [ "\${4:-}" != "psql" ]; then exit 125; fi
    shift 4
    exec "$SB/bin/fake-psql" "$@" ;;
  restart)
    if [ "\${2:-}" != "supabase-edge-functions" ]; then exit 1; fi
    if [ -n "\${SHIM_HOLD_RESTART:-}" ]; then
      : > "$SHIM_HOLD_RESTART.reached"
      while [ ! -e "$SHIM_HOLD_RESTART" ]; do '@SLEEP@' 0.02; done
      : > "$SHIM_HOLD_RESTART.passed"
    fi
    if [ -n "\${SHIM_RESTART_FAIL:-}" ]; then echo "Error response from daemon: cannot restart container" >&2; exit 1; fi
    n=$(( $(cat "$SB/state/boot.count") + 1 )); echo "$n" > "$SB/state/boot.count"
    cp -R "$SB/fn" "$SB/running.$n"
    if [ -n "\${SHIM_EDGE_DIES:-}" ]; then echo dead > "$SB/state/edge.dead"; fi
    if [ -n "\${SHIM_EDGE_SLOW:-}" ]; then echo $(( $(cat "$SB/state/clock") + SHIM_EDGE_SLOW )) > "$SB/state/edge.up_at"; fi
    echo "$2" ;;
  *) exit 125 ;;
esac
`,
    'fake-psql': `#!@BASH@
SB='@SB@'
mode=""
while [ $# -gt 0 ]; do
  case "$1" in
    -c) mode=query; shift 2 ;;
    -f) mode=file; shift 2 ;;
    -U|-d|-v) shift 2 ;;
    *) shift ;;
  esac
done
if [ "$mode" = query ]; then
  if [ -n "\${SHIM_DB_UNREACHABLE:-}" ]; then echo 'psql: error: connection to server on socket failed: No such file or directory'; exit 2; fi
  if [ -n "\${SHIM_DB_NOISE:-}" ]; then echo 'WARNING:  database "postgres" has a collation version mismatch'; fi
  if [ -n "\${SHIM_DB_ANSWER:-}" ]; then printf '%s\\n' "$SHIM_DB_ANSWER"; exit 0; fi
  echo "\${SHIM_DB_MARKER:--}|17.6"
  exit 0
fi
sql=$(cat)
id=$(printf '%s\\n' "$sql" | grep -m1 '^-- fake-id: ' | cut -c13-)
echo "$id" >> "$SB/state/db.attempts"
echo "BEGIN"
if printf '%s\\n' "$sql" | grep -q '^-- fake: fail'; then
  echo "psql:<stdin>:9: ERROR:  v99: deliberate failure"
  exit 3
fi
if printf '%s\\n' "$sql" | grep -q '^-- fake: lost'; then
  echo "psql:<stdin>:9: server closed the connection unexpectedly"
  echo "connection to server was lost"
  exit 2
fi
read -r busy kind < "$SB/state/db.busy"
if [ "\${busy:-0}" -gt 0 ]; then
  echo "$((busy - 1)) $kind" > "$SB/state/db.busy"
  if [ "$kind" = deadlock ]; then
    echo "psql:<stdin>:7: ERROR:  deadlock detected"
    echo "DETAIL:  Process 101 waits for ShareLock on transaction 202; blocked by process 303."
  else
    echo "psql:<stdin>:7: ERROR:  canceling statement due to lock timeout"
  fi
  exit 3
fi
if ! grep -qxF -- "$id" "$SB/state/db.journal"; then echo "$id" >> "$SB/state/db.journal"; fi
echo " الخادم | وهميّ"
echo "COMMIT"
exit 0
`,
    curl: `#!@BASH@
SB='@SB@'
out=""; url=""; resolve=0; prev=""
for a in "$@"; do
  case "$prev" in -o) out="$a" ;; --resolve) resolve=1 ;; esac
  case "$a" in https://*) url="$a" ;; esac
  prev="$a"
done
case "$url" in
  https://raw.githubusercontent.com/nas10ser/Taki-Phase-Two/*)
    if [ -n "\${SHIM_HOLD_FETCH:-}" ]; then
      : > "$SHIM_HOLD_FETCH.reached"
      while [ ! -e "$SHIM_HOLD_FETCH" ]; do '@SLEEP@' 0.02; done
      : > "$SHIM_HOLD_FETCH.passed"
    fi
    rest="\${url#https://raw.githubusercontent.com/nas10ser/Taki-Phase-Two/}"; rest="\${rest#*/}"
    if [ -f "$SB/export/$rest" ]; then cat "$SB/export/$rest" > "$out"; exit 0; fi
    echo "curl: (22) The requested URL returned error: 404" >&2
    exit 22 ;;
  https://api.takisa.net/functions/v1/*)
    fn="\${url#https://api.takisa.net/functions/v1/}"
    echo "probe $fn resolve=$resolve" >> "$SB/state/curl.log"
    if [ -n "\${SHIM_HOLD_PROBE:-}" ] && [ "$(cat "$SB/state/boot.count")" -ge 2 ]; then
      : > "$SHIM_HOLD_PROBE.reached"
      while [ ! -e "$SHIM_HOLD_PROBE" ]; do '@SLEEP@' 0.02; done
      : > "$SHIM_HOLD_PROBE.passed"
    fi
    if [ -n "\${SHIM_GATEWAY_DEAD:-}" ] || { [ "$resolve" = 1 ] && [ -n "\${SHIM_LOCAL_ROUTE_DEAD:-}" ]; }; then printf '000'; exit 7; fi
    if [ -n "\${SHIM_GATEWAY_DEAD_FROM_BOOT:-}" ] && [ "$(cat "$SB/state/boot.count")" -ge "$SHIM_GATEWAY_DEAD_FROM_BOOT" ]; then printf '000'; exit 7; fi
    if [ -s "$SB/state/edge.dead" ] || [ "$(cat "$SB/state/clock")" -lt "$(cat "$SB/state/edge.up_at")" ]; then
      echo '{"message":"An invalid response was received from the upstream server"}' > "$out"; printf '502'; exit 0
    fi
    read -r skip fail < "$SB/state/flaky"
    if [ "$skip" -gt 0 ]; then echo "$((skip - 1)) $fail" > "$SB/state/flaky"
    elif [ "$fail" -gt 0 ]; then echo "0 $((fail - 1))" > "$SB/state/flaky"; echo '{"msg":"transient"}' > "$out"; printf '500'; exit 0
    fi
    line=$(grep -m1 '^// probe: ' "$SB/running.$(cat "$SB/state/boot.count")/$fn/index.ts" 2>/dev/null)
    if [ -z "$line" ]; then echo '{"msg":"boot error"}' > "$out"; printf '500'; exit 0; fi
    line="\${line#// probe: }"
    # ردٌّ ينقطع قبل جسمه — كما قِيس على curl 8.5: يطبع الحالةَ، لا يمسّ ملفَّ -o، ويخرج بـ١٨
    if [ "\${line#* }" = "@cut" ]; then printf '%s' "\${line%% *}"; exit 18; fi
    printf '%s\\n' "\${line#* }" > "$out"
    printf '%s' "\${line%% *}"
    exit 0 ;;
esac
echo "shim curl: unexpected: $*" >&2
exit 99
`,
    sleep: `#!@BASH@
SB='@SB@'
n="\${1%%.*}"
echo $(( $(cat "$SB/state/clock") + \${n:-0} )) > "$SB/state/clock"
`,
    mktemp: `#!@BASH@
SB='@SB@'
n=$(( $(cat "$SB/state/tmp.count") + 1 )); echo "$n" > "$SB/state/tmp.count"
mkdir -p "$SB/tmp/taki-release.$n" && echo "$SB/tmp/taki-release.$n"
`,
};

// ── ③ المحلّيّةُ اللاتينيّة ─────────────────────────────────────────────
// في محلّيّةٍ من بايتٍ واحد (ISO-8859-1) يعدّ bash البايتَ الأوّل من «»» (0xC2) حرفاً في اسم متغيّر: متغيّرٌ بلا
// قوسين يليه «»» يصير اسماً لا وجودَ له، و`set -u` يقتل الأداة — وأحدُ مواضعه رسالةُ فشل القياس، أي قبل أن
// تُعاد النسخةُ السابقة. (العيبُ نفسُه أسقط رفعتَي آيفون في ٢ ديسمبر ٢٠٢٦. `check-shell-var-braces.js` يمنع
// الصيغة نصّاً؛ وهنا يُقاس السلوك: المشاهدُ كلُّها تُعاد والأداةُ تعمل بتلك المحلّيّة.)
// المحلّيّةُ تُبنى في مجلّدٍ مؤقّت، ثمّ تُقاس هي أوّلاً: إن لم تُعِد إنتاجَ الابتلاع لم يُصدَّق ما يُقاس بها.
let BASE_ENV = {};
function latin1Env() {
    const localedef = which('localedef');
    if (!localedef) return { why: 'لا `localedef` على هذا الجهاز' };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-release-locale-'));
    spawnSync(localedef, ['-i', 'en_US', '-f', 'ISO-8859-1', path.join(dir, 'en_US.ISO-8859-1')], { encoding: 'utf8' });
    const env = { LOCPATH: dir, LC_ALL: 'en_US.ISO-8859-1' };
    const canary = spawnSync(BASH, ['-c', 'set -u; x=1; : "$x»"'], { env, encoding: 'utf8' });
    if (canary.status === 0 || !/unbound variable/.test(canary.stderr || '')) {
        fs.rmSync(dir, { recursive: true, force: true });
        return { why: 'تعذّر بناءُ محلّيّةٍ لاتينيّةٍ تُعيد إنتاجَ الابتلاع على هذا الجهاز' };
    }
    return { env, dir };
}
const LATIN1_ANCHOR = '«${needle}»';

const REAL = parseManifest(read(`${RELEASES}/v17.33.release`));
const probeOf = (fn) => REAL.probes.find((p) => p.fn === fn.split('/')[0]);
const fnSource = (fn, tag) => `// ${fn} (${tag})\n// probe: ${probeOf(fn).status} {"x":"${probeOf(fn).needle}"}\n`;
const fakeSql = (name, kind = 'ok') => `\\set ON_ERROR_STOP on\n-- fake-id: ${name}\n-- fake: ${kind}\nBEGIN;\nSELECT 1;\nCOMMIT;\n`;
const DONE_LINE = (replaced) => `✅ اكتمل نشرُ v17.33: ${REAL.fns.length} دالّة (${replaced} استُبدلت) · ${REAL.sqls.length} هجرة`;
const FIRST_FN = REAL.fns[0];

function fresh(toolSrc, { without = [], dead = [] } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-release-test-'));
    const p = (rel) => path.join(dir, rel);
    const put = (rel, text) => { fs.mkdirSync(path.dirname(p(rel)), { recursive: true }); fs.writeFileSync(p(rel), text); };
    const get = (rel) => { try { return fs.readFileSync(p(rel), 'utf8'); } catch { return ''; } };
    for (const d of ['bin', 'tools', 'fn', 'export', 'home', 'tmp', 'state']) fs.mkdirSync(p(d));
    for (const [name, text] of Object.entries(SHIMS)) fs.writeFileSync(p(`bin/${name}`), text.replace(/@BASH@/g, BASH).replace(/@SB@/g, dir).replace(/@SLEEP@/g, REAL_SLEEP).replace(/@ENV@/g, REAL_ENV), { mode: 0o755 });
    for (const t of REAL_TOOLS) if (!without.includes(t)) fs.symlinkSync(which(t), p(`tools/${t}`));
    // أداةٌ موجودةٌ ولا تعمل: بديلٌ يخرج بخطأٍ فوراً، ويسبق الحقيقيّةَ في المسار
    for (const t of dead) fs.writeFileSync(p(`bin/${t}`), `#!${BASH}\nexit 1\n`, { mode: 0o755 });
    // `db.busy`: «<عدد> <lock|deadlock>» — عددُ المرّات التي تجد فيها الهجرةُ القاعدةَ مشغولةً قبل أن تمرّ
    for (const [f, v] of Object.entries({ clock: '0', 'edge.up_at': '0', flaky: '0 0', 'edge.dead': '', 'db.busy': '0 lock', 'db.journal': '', 'db.attempts': '', 'docker.log': '', 'curl.log': '', 'sha.count': '0', 'tmp.count': '0', 'boot.count': '0' })) put(`state/${f}`, v);
    put(`export/${RELEASES}/v17.33.release`, read(`${RELEASES}/v17.33.release`));
    for (const f of REAL.fns) { put(`fn/${f}`, fnSource(f, 'old')); put(`export/supabase/functions/${f}`, fnSource(f, 'new')); }
    for (const s of REAL.sqls) put(`export/supabase/migrations/${s}`, fakeSql(s));
    put('tool.sh', toolSrc);
    const sb = {
        dir, put, get,
        // «إقلاعُ» حاوية الدوالّ: لقطةٌ مرقّمةٌ ممّا في مجلّد الدوالّ لحظتَها — والبوّابةُ تجيب من آخر لقطة
        boot() {
            const n = Number(get('state/boot.count')) + 1;
            put('state/boot.count', String(n));
            fs.cpSync(p('fn'), p(`running.${n}`), { recursive: true });
        },
        env: (extra = {}) => ({ PATH: `${p('bin')}:${p('tools')}`, HOME: p('home'), ...BASE_ENV, ...extra }),
        // الناتجُ يُلتقط بأنبوب كما يلتقطه ssh: `spawnSync` لا تعود قبل أن يُغلق الأنبوب، أي قبل أن ينسخ الناقلُ آخرَ سطر
        run(rel = 'v17.33', env = {}, argv = [SHA, rel]) {
            put('state/sha.count', '0');
            const r = spawnSync(BASH, [p('tool.sh'), ...argv], { env: sb.env(env), encoding: 'utf8', timeout: 60000 });
            return { rc: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
        },
        // سجلُّ آخر تشغيل كما يقرؤه ناصر: عبر الوصلة `~/taki-release.log`
        logLink() { try { return fs.readlinkSync(p('home/taki-release.log')); } catch { return ''; } },
        log() { const t = sb.logLink(); try { return t ? fs.readFileSync(t, 'utf8') : ''; } catch { return ''; } },
        logs() { try { return fs.readdirSync(p('home/taki-release-logs')); } catch { return []; } },
        attempts: (id) => get('state/db.attempts').split('\n').filter((l) => l === id).length,
        clock: () => Number(get('state/clock')),
        fnHash() {
            const h = crypto.createHash('sha256');
            for (const f of REAL.fns) h.update(`${f}\0${get(`fn/${f}`)}\0`);
            return h.digest('hex');
        },
        restarts: () => count(get('state/docker.log'), 'docker restart '),
        journal: () => get('state/db.journal').split('\n').filter(Boolean),
        snap: () => `${sb.fnHash()}|${get('state/db.journal')}|${sb.restarts()}`,
        deployedIsNew: () => REAL.fns.every((f) => get(`fn/${f}`) === fnSource(f, 'new')),
        backupIsOld() {
            const root = p('home/taki-release-backups');
            const dirs = fs.existsSync(root) ? fs.readdirSync(root) : [];
            return dirs.length === 1 && REAL.fns.every((f) => get(`home/taki-release-backups/${dirs[0]}/${f}`) === fnSource(f, 'old'));
        },
        done: () => fs.rmSync(dir, { recursive: true, force: true }),
    };
    sb.boot();
    return sb;
}
const manifestWith = (...lines) => `${lines.join('\n')}\n`;
const FN_LINES = [...REAL.fns.map((f) => `fn|${f}`), ...REAL.probes.map((p) => `probe|${p.fn}|${p.status}|${p.needle}|${p.body}`)];

// «رُفض قبل أيّ تغيير»: حالةُ الخروج ١ · قال السبب · قال «لم يتغيّر شيء» · ولم يُمسّ منشورٌ ولا قاعدةٌ ولا حاوية
function refusal(src, msg, { rel, env, argv, prep, without, dead, extra } = {}) {
    const sb = fresh(src, { without, dead });
    try {
        if (prep) prep(sb);
        const before = sb.snap();
        const r = sb.run(rel, env, argv);
        return r.rc === 1 && r.out.includes(msg) && r.out.includes('لم يتغيّر شيء') && sb.snap() === before && (!extra || extra(r, sb));
    } finally { sb.done(); }
}
// «نُشر ثمّ أُعيد»: حالةُ الخروج ١ · قال السبب · الملفّاتُ كما كانت · ولا هجرةَ شُغّلت
function rolledBack(src, msgs, { env, prep, rel = 'v17.33', extra } = {}) {
    const sb = fresh(src);
    try {
        if (prep) prep(sb);
        const before = sb.fnHash();
        const r = sb.run(rel, env);
        return r.rc === 1 && msgs.every((m) => r.out.includes(m)) && sb.fnHash() === before && sb.journal().length === 0 && !r.out.includes('④ الهجرة')
            && (!extra || extra(r, sb));
    } finally { sb.done(); }
}
// الأحوالُ الثلاث التي تُترك عليها الدوالُّ بعد محاولة الإعادة — كلٌّ بنصّه
const RESTORED = 'أُعيدت الدوالُّ كما كانت وهي تجيب';
const RESTORE_FAILED = 'وتعذّر نسخُ النسخة السابقة أو إعادةُ تشغيل الحاوية';
const RESTORED_SILENT = 'لكنّ الدوالَّ لم تُجب القياسَ بعدها';
const KEPT_AT = 'النسخةُ المحفوظة في:';
const GATE_MSG = 'ناتجُ هذا الأمر لا يصل شاشتَك، فلم أبدأ أوّلَ تغيير';
const NO_RELAY = '(ناقلُ السجلّ متوقّف)';
const NO_CHANNEL = '(أنبوبُ الاتّصال مغلق)';
const GO_LINE = '▶ يبدأ الآن أوّلُ تغيير';
// فتحُ المجموعة التي تضمّ جسمَ الأداة كلَّه: السطرُ `{` قبل أوّل سطرٍ من الجسم
const GROUP_OPEN = '\n{\nREPO_RAW=';
const LOG_LINE = 'سجلُّ هذا التشغيل على الخادم (يُقرأ منه إن انقطع ما تراه): ';
const brokenFirst = (sb) => sb.put(`export/supabase/functions/${FIRST_FN}`, '}}} broken(\n');
const alreadyDeployed = (sb) => { for (const f of REAL.fns) sb.put(`fn/${f}`, fnSource(f, 'new')); sb.boot(); };
// الشاشة = سطرُ موضع السجلّ (تكتبه الأداةُ مباشرةً) ثمّ السجلُّ حرفاً بحرف (ينقله الناقلُ حتى آخر سطر)، وفيه سطرٌ
// فارغٌ واحدٌ — هو ما كتبته العتبةُ في الأنبوب مباشرةً لتسأله
function screenIsLog(out, first, log) {
    if (!first || !out.startsWith(first)) return false;
    const rest = out.slice(first.length);
    if (rest.length !== log.length + 1) return false;
    let i = 0;
    while (i < log.length && rest[i] === log[i]) i++;
    return rest[i] === '\n' && rest.slice(i + 1) === log.slice(i);
}

// ── تشغيلٌ يُوقَف عند نقطةٍ معلومة ──────────────────────────────────────
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(cond, ms = 10000) {
    const until = Date.now() + ms;
    for (;;) {
        if (cond()) return true;
        if (Date.now() > until) return false;
        await delay(10);
    }
}
// جدولُ العمليّات: الرقم · الأب · سطرُ الأمر. عمليّةٌ ماتت ولم تُحصد بعدُ بلا سطر أمر — فلا تُعدّ.
function procs() {
    const out = [];
    for (const name of fs.readdirSync('/proc')) {
        if (!/^\d+$/.test(name)) continue;
        try {
            const args = fs.readFileSync(`/proc/${name}/cmdline`, 'utf8').split('\0').filter(Boolean);
            if (!args.length) continue;
            const stat = fs.readFileSync(`/proc/${name}/stat`, 'utf8');
            out.push({ pid: Number(name), ppid: Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]), args });
        } catch { /* انتهت بين القراءتين */ }
    }
    return out;
}
// الناقل: عمليّةُ `tail` التي تتبع سجلَّ هذا الصندوق (مسارُ السجلّ فريدٌ لكلّ صندوق)
function relayPidOf(sb) {
    const logs = `${path.join(sb.dir, 'home/taki-release-logs')}${path.sep}`;
    const r = procs().find((p) => /(^|\/)tail$/.test(p.args[0]) && p.args.some((a) => a.startsWith(logs)));
    return r ? r.pid : 0;
}
// كلُّ عمليّةٍ يحمل سطرُ أمرها مسارَ هذا الصندوق: الأداةُ وفروعُها · البدائل · الناقل
function killSandbox(sb) {
    for (const p of procs()) {
        if (p.args.some((a) => a.includes(sb.dir))) { try { process.kill(p.pid, 'SIGKILL'); } catch { /* انتهت */ } }
    }
}
// الأداةُ تقف في البديل المسمّى (`SHIM_HOLD_FETCH`: عند أوّل تنزيل، قبل أيّ تغيير · `SHIM_HOLD_RESTART`: عند إعادة
// تشغيل الحاوية، بعد نسخ الدوالّ · `SHIM_HOLD_PROBE`: عند قياس الجديد بعدها — أي والإقلاعُ ثانٍ: الأوّلُ بناءُ الصندوق) حتى يُنادى `release`. وما يُحكم به بعد قطع الاتّصال يُقرأ من السجلّ لا من الشاشة.
// `pipe`: ناتجُ الأداة في أنبوبٍ حقيقيٍّ يقرؤه `cat` — كما يوصله sshd؛ وبدونه مقبسُ Node. والأداةُ قائدةُ مجموعتها
// (كما يُشغّلها sshd بـ`setsid`) فتُرسل الإشارةُ إلى المجموعة كلِّها: الأداة وما شغّلته.
function startHeld(sb, holdVar, { rel = 'v17.33', env = {}, pipe = false } = {}) {
    const gate = path.join(sb.dir, 'state/hold.gate');
    const toolPath = path.join(sb.dir, 'tool.sh');
    sb.put('state/sha.count', '0');
    const opts = { env: sb.env({ ...env, [holdVar]: gate }), stdio: ['ignore', 'pipe', 'pipe'], detached: true };
    const child = pipe
        ? spawn(BASH, ['-c', '"$0" "$@" 2>&1 | cat; exit "${PIPESTATUS[0]}"', BASH, toolPath, SHA, rel], opts)
        : spawn(BASH, [toolPath, SHA, rel], opts);
    let screen = '';
    child.stdout.on('data', (d) => { screen += d; });
    child.stderr.on('data', (d) => { screen += d; });
    // `exit`: انتهت العمليّة · `close`: وأُغلق ناتجُها كلُّه (فالشاشةُ اكتملت)
    let dead = false;
    let ended = null;
    const died = new Promise((res) => { child.on('exit', (code, signal) => { dead = true; res({ code, signal }); }); });
    const exited = new Promise((res) => { child.on('close', (code, signal) => { ended = { code, signal }; res(ended); }); });
    const kids = () => procs().filter((p) => p.ppid === child.pid);
    const toolPid = () => (pipe ? (kids().find((p) => p.args[1] === toolPath) || {}).pid || 0 : child.pid);
    const readerPid = () => (pipe ? (kids().find((p) => /(^|\/)cat$/.test(p.args[0])) || {}).pid || 0 : 0);
    let reader = 0;
    let tool = 0;
    const guard = setTimeout(() => killSandbox(sb), 45000);
    const h = {
        // `toolExit`: انتهت العمليّةُ نفسُها · `exited`: وأُغلق ناتجُها كلُّه — أي انتهى معها كلُّ من يمسكه (الناقل)
        toolExit: died,
        exited,
        screen: () => screen,
        async reached() {
            const ok = await waitFor(() => fs.existsSync(`${gate}.reached`));
            reader = readerPid();
            tool = toolPid();
            return ok && tool > 0 && (!pipe || reader > 0);
        },
        // انقطاعُ الاتّصال: يزول قارئُ الأنبوب. بالأنبوب الحقيقيّ يُقتل القارئُ ويُنتظر أن يموت الناقلُ وحده (tail يرى
        // إغلاقَ أنبوبه بلا كتابة)؛ وبمقبس Node يُغلق الطرفُ فحسب — الناقلُ هناك لا يراه قبل كتابته التالية.
        async cut() {
            if (!pipe) { child.stdout.destroy(); child.stderr.destroy(); return true; }
            process.kill(reader, 'SIGKILL');
            return waitFor(() => !relayPidOf(sb), 5000);
        },
        // شاشةٌ عالقة: يُوقَف القارئُ ويُنتظر أن يقف فعلاً — قارئٌ لم يقف بعدُ يبتلع ما مُلئ به الأنبوبُ دفعةً واحدةً ثمّ
        // يقف، فيعود الأنبوبُ فارغاً (قِيس: أربعةُ تشغيلاتٍ من ثمانية عشر). ثمّ يُملأ من طرف كتابته صفحاتٍ ثمّ بايتاً
        // بايتاً حتى لا يقبل بايتاً واحداً (صفحةٌ أخيرةٌ ناقصةٌ تقبل كتابةً صغيرة والأنبوبُ «ممتلئ» للكبيرة).
        async stall() {
            process.kill(reader, 'SIGSTOP');
            const stopped = () => { try { const st = fs.readFileSync(`/proc/${reader}/stat`, 'utf8'); return st.slice(st.lastIndexOf(')') + 2)[0] === 'T'; } catch { return false; } };
            if (!await waitFor(stopped, 3000)) return false;
            const fd = fs.openSync(`/proc/${tool}/fd/3`, fs.constants.O_WRONLY | fs.constants.O_NONBLOCK);
            const fill = (chunk) => { try { for (let i = 0; i < 65536; i++) fs.writeSync(fd, chunk); return false; } catch (e) { return e.code === 'EAGAIN'; } };
            try { return fill(Buffer.alloc(4096, 0x20)) && fill(Buffer.alloc(1, 0x20)); } finally { fs.closeSync(fd); }
        },
        signal: (sig) => process.kill(-child.pid, sig),
        release: () => { if (!fs.existsSync(gate)) fs.writeFileSync(gate, ''); },
        // هل انتهت الأداةُ خلال المهلة؟ (بالأنبوب الحقيقيّ تبقى العمليّةُ الحاضنة ما بقي القارئ — فيُسأل جدولُ العمليّات)
        diedWithin: (ms) => (pipe ? waitFor(() => !procs().some((p) => p.pid === tool), ms) : Promise.race([died.then(() => true), delay(ms).then(() => false)])),
        // فروعٌ للأداة ما زالت حيّةً بعدها (سطرُ أمرها سطرُ أمر الأداة)
        orphans: () => procs().filter((p) => p.args[1] === toolPath && p.pid !== tool && p.pid !== child.pid).length,
        async dispose() {
            h.release();
            if (!dead || !ended) {
                killSandbox(sb);
                if (reader) { try { process.kill(reader, 'SIGKILL'); } catch { /* انتهى */ } }
                await Promise.race([exited, delay(5000)]);
            }
            clearTimeout(guard);
            killSandbox(sb);
            if (reader) { try { process.kill(reader, 'SIGKILL'); } catch { /* انتهى */ } }
        },
    };
    return h;
}
// مشهدٌ موقوف: صندوقٌ جديد، تشغيلٌ يقف عند النقطة، ثمّ `body(sb, h, reached, before)` — والتنظيفُ مضمون
async function held(src, holdVar, body, { prep, env, pipe } = {}) {
    const sb = fresh(src);
    let h = null;
    try {
        if (prep) prep(sb);
        const before = sb.snap();
        h = startHeld(sb, holdVar, { env, pipe });
        return await body(sb, h, await h.reached(), before);
    } finally {
        if (h) await h.dispose();
        sb.done();
    }
}

// تشغيلٌ آخر يمسك القفل: عمليّةٌ حقيقيّةٌ تمسكه حتى تُقتل (وتنتهي وحدها بعد دقيقةٍ إن مات الاختبارُ قبل قتلها)
async function busyRefused(src) {
    const sb = fresh(src);
    const lock = path.join(sb.dir, 'home/.taki-release.lock');
    const holder = spawn(which('flock'), [lock, which('sleep'), '60'], { stdio: 'ignore', detached: true });
    try {
        let locked = false;
        for (let i = 0; i < 200 && !locked; i++) {
            locked = fs.existsSync(lock) && spawnSync(which('flock'), ['-n', lock, BASH, '-c', ':']).status === 1;
            if (!locked) await delay(10);
        }
        if (!locked) return { busyRefused: false, busyNoLog: false };
        const before = sb.snap();
        const r = sb.run();
        return {
            busyRefused: r.rc === 1 && r.out.includes('تشغيلٌ آخر لهذا الأمر ما زال يعمل') && r.out.includes('لم يتغيّر شيء') && sb.snap() === before,
            busyNoLog: sb.logs().length === 0 && sb.logLink() === '',
        };
    } finally {
        try { process.kill(-holder.pid, 'SIGKILL'); } catch { /* انتهت */ }
        sb.done();
    }
}

// كلُّ مشهدٍ يُعيد فحوصَه بأسمائها. والكسراتُ تُشغّل المشاهدَ التي تخصّها وحدها.
const SCENES = {
    args: (src) => ({
        badSha: refusal(src, 'بصمةُ الإيداع يجب أن تكون', { argv: ['abc', 'v17.33'] }),
        badRel: refusal(src, 'اسمُ الإصدار يجب أن يكون', { argv: [SHA, '17.33'] }),
        noArgs: refusal(src, 'بصمةُ الإيداع يجب أن تكون', { argv: [] }),
    }),
    tools: (src) => ({
        toolMissing: refusal(src, 'الأداة «flock» غيرُ موجودةٍ على الخادم', { without: ['flock'] }),
        tailMissing: refusal(src, 'الأداة «tail» غيرُ موجودةٍ على الخادم', { without: ['tail'] }),
        // `tail` موجودٌ ولا ينقل (لا يعرف `--pid`): يُقال على الشاشة قبل أن يُعتمد عليه، ولا تُمسّ وصلةُ آخر سجلّ
        tailBroken: refusal(src, 'أداةُ «tail» على هذا الخادم لا تنقل سجلَّ التشغيل كما يلزم', { dead: ['tail'], extra: (r, sb) => sb.logLink() === '' }),
    }),
    sudo: (src) => ({ sudoPw: refusal(src, 'sudo يطلب كلمةَ مرور', { env: { SHIM_SUDO_PW: '1' } }) }),
    lockDir: (src) => {
        const prep = (sb) => fs.mkdirSync(path.join(sb.dir, 'home/.taki-release.lock'));
        return {
            lockDirRefused: refusal(src, 'تعذّر فتحُ ملفّ القفل', { prep }),
            lockDirNotBlamed: refusal(src, 'لم يتغيّر شيء', { prep, extra: (r) => !r.out.includes('تشغيلٌ آخر') }),
        };
    },
    busy: (src) => busyRefused(src),
    containers: (src) => ({
        edgeDown: refusal(src, '«supabase-edge-functions» لا تعمل', { env: { SHIM_EDGE_DOWN: '1' } }),
        dbDown: refusal(src, '«supabase-db» لا تعمل', { env: { SHIM_DB_DOWN: '1' } }),
    }),
    database: (src) => {
        const proceeds = (env, shown) => {
            const sb = fresh(src);
            try {
                const r = sb.run('v17.33', env);
                return r.rc === 0 && r.out.includes(`✅ القاعدة: PostgreSQL ${shown} · ليست المختبر`) && r.out.includes(DONE_LINE(REAL.fns.length));
            } finally { sb.done(); }
        };
        const UBUNTU = '16.16 (Ubuntu 16.16-0ubuntu0.24.04.1)';
        return {
            dbUnreachable: refusal(src, 'تعذّر الاتصالُ بالقاعدة', { env: { SHIM_DB_UNREACHABLE: '1' } }),
            labMarker: refusal(src, 'تحمل وسمَ المختبر', { env: { SHIM_DB_MARKER: LAB_MARKER } }),
            labMarkerNoisy: refusal(src, 'تحمل وسمَ المختبر', { env: { SHIM_DB_MARKER: LAB_MARKER, SHIM_DB_NOISE: '1' } }),
            dbGarbled: refusal(src, 'جوابُ القاعدة عن هويّتها غيرُ مفهوم', { env: { SHIM_DB_ANSWER: 'psql: warning: extra command-line argument "x" ignored' } }),
            dbNoVersion: refusal(src, 'جوابُ القاعدة عن هويّتها غيرُ مفهوم', { env: { SHIM_DB_ANSWER: 'standard public schema|' } }),
            dbTrailing: refusal(src, 'جوابُ القاعدة عن هويّتها غيرُ مفهوم', { env: { SHIM_DB_ANSWER: `-|${UBUNTU}\nWARNING:  there is no transaction in progress` } }),
            dbNoisyOk: proceeds({ SHIM_DB_NOISE: '1' }, '17.6'),
            dbLongVersion: proceeds({ SHIM_DB_ANSWER: `-|${UBUNTU}` }, UBUNTU),
        };
    },
    manifest: (src) => {
        const withManifest = (rel, lines, more) => (sb) => { sb.put(`export/${RELEASES}/${rel}.release`, manifestWith(...lines)); if (more) more(sb); };
        return {
            manifestMissing: refusal(src, 'تعذّر تنزيلُ supabase/ops/releases/v99.0.release', { rel: 'v99.0' }),
            unknownLine: refusal(src, 'سطرٌ غيرُ معروفٍ في ملفّ الإصدار', { rel: 'v99.1', prep: withManifest('v99.1', ['bogus|x']) }),
            fnPath: refusal(src, 'سطرُ دالّةٍ غيرُ صالحٍ', { rel: 'v99.2', prep: withManifest('v99.2', ['fn|../etc/index.ts', 'probe|etc|400|x|{}']) }),
            sqlPath: refusal(src, 'سطرُ هجرةٍ غيرُ صالحٍ', { rel: 'v99.3', prep: withManifest('v99.3', ['sql|../x.sql']) }),
            probeLine: refusal(src, 'سطرُ قياسٍ غيرُ صالحٍ', { rel: 'v99.4', prep: withManifest('v99.4', ['probe|telegram-auth|4x0|a|{}', `sql|${REAL.sqls[0]}`]) }),
            emptyManifest: refusal(src, 'لا يحمل دالّةً ولا هجرة', { rel: 'v99.5', prep: withManifest('v99.5', ['# تعليقٌ وحده', '']) }),
            fnWithoutProbe: refusal(src, 'بلا سطر قياسٍ (probe)', { rel: 'v99.6', prep: withManifest('v99.6', [`fn|${FIRST_FN}`]) }),
            newFn: refusal(src, 'غيرُ منشورةٍ على الخادم من قبل', {
                rel: 'v99.7',
                prep: withManifest('v99.7', ['fn|brand-new/index.ts', 'probe|brand-new|400|x|{}'], (sb) => sb.put('export/supabase/functions/brand-new/index.ts', '// probe: 400 {"x":"x"}\n')),
            }),
            sqlMissing: refusal(src, 'تعذّر تنزيلُ supabase/migrations/v99_missing.sql', { rel: 'v99.8', prep: withManifest('v99.8', ['sql|v99_missing.sql']) }),
            noStop: refusal(src, 'لا تبدأ بـ', {
                rel: 'v99.9',
                prep: withManifest('v99.9', ['sql|v99_nostop.sql'], (sb) => sb.put('export/supabase/migrations/v99_nostop.sql', 'BEGIN;\nSELECT 1;\nCOMMIT;\n')),
            }),
            emptyFn: refusal(src, `الملفّ supabase/functions/${FIRST_FN} وصل فارغاً`, { prep: (sb) => sb.put(`export/supabase/functions/${FIRST_FN}`, '') }),
        };
    },
    hashes: (src) => ({
        shaCur: refusal(src, `تعذّر حسابُ بصمة ${FIRST_FN}`, { env: { SHIM_SHA_FAIL_AT: '1' } }),
        shaBackup: refusal(src, `نسخةُ ${FIRST_FN} الاحتياطيّةُ لا تطابق المنشور`, { env: { SHIM_SHA_FAIL_AT: '3,4' } }),
        badBackup: refusal(src, `نسخةُ ${FIRST_FN} الاحتياطيّةُ لا تطابق المنشور`, { env: { SHIM_BAD_BACKUP: '1' } }),
    }),
    baseline: (src) => ({
        gatewayDead: refusal(src, 'لا تجيب هذا القياسَ كما يُنتظر', { env: { SHIM_GATEWAY_DEAD: '1' }, extra: (r) => r.out.includes('لم يبلغها النداءُ من داخل الخادم') }),
        baselineBad: refusal(src, 'لا تجيب هذا القياسَ كما يُنتظر', {
            prep: (sb) => { sb.put(`fn/${FIRST_FN}`, 'this is not typescript ((\n'); sb.boot(); },
            extra: (r) => r.out.includes(`${FIRST_FN.split('/')[0]} — أجابت 500`),
        }),
    }),
    clean: (src) => {
        const sb = fresh(src);
        try {
            const o = {};
            const r = sb.run();
            const at = (t) => r.out.indexOf(t);
            o.cleanOk = r.rc === 0 && r.out.includes(DONE_LINE(REAL.fns.length));
            o.cleanDeployed = sb.deployedIsNew();
            o.cleanBackup = sb.backupIsOld();
            o.cleanJournal = sb.journal().join(' ') === REAL.sqls.join(' ');
            o.cleanOneRestart = sb.restarts() === 1;
            o.cleanOrder = at('القياسُ على المنشور الآن') >= 0 && at('القياسُ على المنشور الآن') < at('نسخةٌ من المنشور في')
                && at('نسخةٌ من المنشور في') < at('القياسُ على الجديد') && at('القياسُ على الجديد') < at('④ الهجرة 1 من');
            o.cleanLocalRoute = count(sb.get('state/curl.log'), 'resolve=1') === 2 * REAL.probes.length && !sb.get('state/curl.log').includes('resolve=0');
            const logAt = sb.logLink();
            const log = sb.log();
            o.cleanLogIsScreen = logAt !== '' && screenIsLog(r.out, `${LOG_LINE}${logAt}\n`, log) && log.includes(DONE_LINE(REAL.fns.length));
            // سطرُ «يبدأ الآن أوّلُ تغيير» مرّةً واحدة: بعد ما سيُستبدل وقبل النسخة الاحتياطيّة
            o.cleanGoLine = count(log, GO_LINE) === 1 && log.indexOf('   •  ') >= 0 && log.indexOf('   •  ') < log.indexOf(GO_LINE) && log.indexOf(GO_LINE) < log.indexOf('نسخةٌ من المنشور في');
            const mode = (f) => { try { return fs.statSync(f).mode & 0o777; } catch { return -1; } };
            o.cleanLogPrivate = mode(logAt) === 0o600 && mode(path.dirname(logAt)) === 0o700;
            // الإعادة — والطريقُ المحلّيُّ ميّتٌ هذه المرّة، فيُسلك العامّ
            sb.put('state/curl.log', '');
            const r2 = sb.run('v17.33', { SHIM_LOCAL_ROUTE_DEAD: '1' });
            o.rerunOk = r2.rc === 0 && r2.out.includes(DONE_LINE(0));
            o.rerunSkips = count(r2.out, '⏭') === REAL.fns.length;
            o.rerunNoRestart = sb.restarts() === 1;
            o.rerunPublicRoute = count(sb.get('state/curl.log'), 'resolve=0') === REAL.probes.length;
            o.rerunJournal = sb.journal().join(' ') === REAL.sqls.join(' ');
            o.rerunNewLog = sb.logs().length === 2 && sb.logLink() !== logAt && sb.log().includes(DONE_LINE(0));
            // لا دالّةَ تُستبدل: العتبةُ عند أوّل هجرة
            o.rerunGoLine = count(sb.log(), GO_LINE) === 1 && sb.log().indexOf(GO_LINE) < sb.log().indexOf('④ الهجرة 1 من');
            return o;
        } finally { sb.done(); }
    },
    broken: (src) => {
        const sb = fresh(src);
        try {
            brokenFirst(sb);
            const before = sb.fnHash();
            const r = sb.run();
            return {
                brokenRestored: r.rc === 1 && r.out.includes('الدوالُّ الجديدةُ لا تجيب كما يُنتظر') && r.out.includes(RESTORED) && sb.fnHash() === before && sb.restarts() === 2,
                brokenNoSql: sb.journal().length === 0 && !r.out.includes('④ الهجرة'),
            };
        } finally { sb.done(); }
    },
    wrongText: (src) => ({
        wrongText: rolledBack(src, [`أجابت ${probeOf(FIRST_FN).status} والمنتظَر ${probeOf(FIRST_FN).status}`, RESTORED], {
            prep: (sb) => sb.put(`export/supabase/functions/${FIRST_FN}`, `// probe: ${probeOf(FIRST_FN).status} {"x":"other"}\n`),
        }),
    }),
    wrongStatus: (src) => ({
        wrongStatus: rolledBack(src, [`أجابت 200 والمنتظَر ${probeOf(FIRST_FN).status}`, RESTORED], {
            prep: (sb) => sb.put(`export/supabase/functions/${FIRST_FN}`, `// probe: 200 {"x":"${probeOf(FIRST_FN).needle}"}\n`),
        }),
    }),
    restartFail: (src) => ({ restartFail: rolledBack(src, ['تعذّرت إعادةُ تشغيل حاوية الدوالّ', RESTORE_FAILED, KEPT_AT], { env: { SHIM_RESTART_FAIL: '1' } }) }),
    cpFail: (src) => ({ cpFail: rolledBack(src, [`تعذّر نسخُ ${FIRST_FN} إلى مجلّد الدوالّ`, RESTORED], { env: { SHIM_CP_FAIL: '1' } }) }),
    badCopy: (src) => ({ badCopy: rolledBack(src, [`الملفُّ ${FIRST_FN} بعد النسخ لا يطابق المنزَّل`, RESTORED], { env: { SHIM_BAD_COPY: '1' } }) }),
    deadAfterRestart: (src) => ({ deadAfterRestart: rolledBack(src, ['حاويةُ الدوالّ لم تعد إلى العمل بعد إعادة تشغيلها', RESTORE_FAILED, KEPT_AT], { env: { SHIM_EDGE_DIES: '1' } }) }),
    // الجديدُ معطوب، والحاويةُ بعد الإعادة تُقلع في ٤٠ ثانية: سقفُ القياس بعد الإعادة هو سقفُه بعد النشر (٦٠) لا نصفُه
    restoreSlow: (src) => ({
        restoreSlow: rolledBack(src, ['الدوالُّ الجديدةُ لا تجيب كما يُنتظر', RESTORED], { env: { SHIM_EDGE_SLOW: '40' }, prep: brokenFirst, extra: (r, sb) => sb.restarts() === 2 }),
    }),
    // الجديدُ معطوب، والبوّابةُ لا تُبلَغ بعد الإعادة: الملفّاتُ أُعيدت والحاويةُ أُعيد تشغيلُها — ويُقال ذلك بعينه
    restoreSilent: (src) => ({
        restoreSilent: rolledBack(src, ['الدوالُّ الجديدةُ لا تجيب كما يُنتظر', RESTORED_SILENT, KEPT_AT], {
            env: { SHIM_GATEWAY_DEAD_FROM_BOOT: '3' }, prep: brokenFirst,
            extra: (r, sb) => sb.restarts() === 2 && !r.out.includes(RESTORED) && !r.out.includes(RESTORE_FAILED),
        }),
    }),
    // إصدارٌ بدالّةٍ واحدة: جسمُ قياس المنشور (الصحيحُ) هو آخرُ ما كُتب في ملفّ الجسم حين تُقاس الجديدة — والجديدةُ
    // تردّ بالحالة المنتظَرة وينقطع ردُّها قبل جسمه
    cutBody: (src) => {
        const one = REAL.probes[0];
        const fn = REAL.fns.find((f) => f.split('/')[0] === one.fn);
        return {
            cutBodyRolledBack: rolledBack(src, ['الدوالُّ الجديدةُ لا تجيب كما يُنتظر', RESTORED], {
                rel: 'v99.11',
                prep: (sb) => {
                    sb.put(`export/${RELEASES}/v99.11.release`, manifestWith(`fn|${fn}`, `probe|${one.fn}|${one.status}|${one.needle}|${one.body}`));
                    sb.put(`export/supabase/functions/${fn}`, `// probe: ${one.status} @cut\n`);
                },
                extra: (r, sb) => sb.restarts() === 2,
            }),
        };
    },
    flakyBaseline: (src) => {
        const sb = fresh(src);
        try {
            sb.put('state/flaky', '0 1');
            const r = sb.run();
            return { flakyBaseline: r.rc === 0 && r.out.includes(DONE_LINE(REAL.fns.length)) && sb.get('state/flaky').trim() === '0 0' };
        } finally { sb.done(); }
    },
    flakyAfter: (src) => {
        const sb = fresh(src);
        try {
            sb.put('state/flaky', `${REAL.probes.length} 1`);
            const r = sb.run();
            return { flakyAfter: r.rc === 0 && !r.out.includes('↩️') && sb.restarts() === 1 && sb.get('state/flaky').trim() === '0 0' && sb.deployedIsNew() };
        } finally { sb.done(); }
    },
    slowBoot: (src) => {
        const sb = fresh(src);
        try {
            const r = sb.run('v17.33', { SHIM_EDGE_SLOW: '12' });
            return { slowBoot: r.rc === 0 && !r.out.includes('↩️') && sb.deployedIsNew() && sb.journal().length === REAL.sqls.length };
        } finally { sb.done(); }
    },
    // القاعدةُ مشغولةٌ مرّةً (مهلةُ قفلٍ · قفلٌ ميّت) ⇒ تُعاد الهجرةُ نفسُها بعد انتظار، ويكتمل النشرُ في التشغيل نفسِه
    dbBusyOnce: (src) => {
        const once = (kind) => {
            const sb = fresh(src);
            try {
                sb.put('state/db.busy', `1 ${kind}`);
                const r = sb.run();
                return {
                    retried: r.rc === 0 && r.out.includes(`⏳ الهجرةُ ${REAL.sqls[0]} وجدت القاعدةَ مشغولةً فتراجعت بلا أثر`)
                        && r.out.includes(`④ الهجرة 1 من ${REAL.sqls.length}: ${REAL.sqls[0]} — المحاولة 2 من 4`)
                        && sb.attempts(REAL.sqls[0]) === 2 && sb.journal().join(' ') === REAL.sqls.join(' ') && r.out.includes(DONE_LINE(REAL.fns.length)),
                    waited: sb.clock() === 20,
                };
            } finally { sb.done(); }
        };
        const lock = once('lock');
        return { lockRetried: lock.retried, lockWaited: lock.waited, deadlockRetried: once('deadlock').retried };
    },
    // … ومشغولةٌ في كلّ المحاولات ⇒ يقف بعد سقفها، ولا هجرةَ بعدها، والإعادةُ باليد تُكمل
    dbBusy: (src) => {
        const sb = fresh(src);
        try {
            sb.put('state/db.busy', '99 lock');
            const r = sb.run();
            const o = {
                busyGivesUp: r.rc === 1 && r.out.includes(`⏳ الهجرةُ ${REAL.sqls[0]} وجدت القاعدةَ مشغولةً في 4 محاولات`) && r.out.includes('أعِد الأمرَ نفسَه كما هو بعد دقائق')
                    && sb.attempts(REAL.sqls[0]) === 4 && sb.clock() === 60,
                busyStops: r.rc === 1 && !r.out.includes('④ الهجرة 2 من') && sb.journal().length === 0 && sb.deployedIsNew(),
            };
            sb.put('state/db.busy', '0 lock');
            const r2 = sb.run();
            o.busyRerun = r2.rc === 0 && r2.out.includes(DONE_LINE(0)) && sb.journal().join(' ') === REAL.sqls.join(' ');
            return o;
        } finally { sb.done(); }
    },
    midfail: (src) => {
        const sb = fresh(src);
        try {
            sb.put('export/supabase/migrations/v99_fail.sql', fakeSql('v99_fail.sql', 'fail'));
            sb.put(`export/${RELEASES}/v99.10.release`, manifestWith(...FN_LINES, `sql|${REAL.sqls[0]}`, 'sql|v99_fail.sql', `sql|${REAL.sqls[1]}`));
            const r = sb.run('v99.10');
            return {
                midfailStops: r.rc === 1 && r.out.includes('❌ الهجرةُ v99_fail.sql رُفضت (حالةُ الخروج 3)') && r.out.includes('ما قبلها (1 من 3) ثبت') && r.out.includes('v99: deliberate failure'),
                midfailFirstKept: sb.journal()[0] === REAL.sqls[0],
                midfailThirdNotRun: !r.out.includes('④ الهجرة 3 من 3'),
                midfailNotRetried: sb.attempts('v99_fail.sql') === 1 && !r.out.includes('المحاولة 2 من'),
            };
        } finally { sb.done(); }
    },
    // هجرةٌ انقطع تنفيذُها (حالةُ الخروج ليست 3: انقطع الاتّصالُ بالقاعدة · خرج عميلُ docker بإشارة) ⇒ لا يُقال
    // «رُفضت ولم تُبقِ أثراً»: يُقال إن حالَها لا يُعرف من هنا. ولا تُعاد وحدها، ولا يُشغَّل ما بعدها.
    midlost: (src) => {
        const sb = fresh(src);
        try {
            sb.put('export/supabase/migrations/v99_lost.sql', fakeSql('v99_lost.sql', 'lost'));
            sb.put(`export/${RELEASES}/v99.12.release`, manifestWith(...FN_LINES, `sql|${REAL.sqls[0]}`, 'sql|v99_lost.sql', `sql|${REAL.sqls[1]}`));
            const r = sb.run('v99.12');
            return {
                midlostSaysUnknown: r.rc === 1 && r.out.includes('❌ الهجرةُ v99_lost.sql انقطع تنفيذُها (حالةُ الخروج 2)') && r.out.includes('لا يُعرف من هنا أثبتت أم تراجعت') && r.out.includes('ما قبلها (1 من 3) ثبت') && !r.out.includes('رُفضت') && !r.out.includes('ولم تُبقِ أثراً'),
                midlostStops: sb.journal().join(' ') === REAL.sqls[0] && !r.out.includes('④ الهجرة 3 من 3') && sb.attempts('v99_lost.sql') === 1 && !r.out.includes('المحاولة 2 من'),
            };
        } finally { sb.done(); }
    },
    // ── الناقلُ والسجلّ ──
    // الأداةُ واقفةٌ قبل أيّ تغيير: يُقرأ الناقلُ من جدول العمليّات، ثمّ تُطلق ويُنتظر أن ينتهي بانتهائها
    relay: (src) => held(src, 'SHIM_HOLD_FETCH', async (sb, h, reached) => {
        const pid = reached ? relayPidOf(sb) : 0;
        const o = { relayRuns: pid > 0, relayNoLock: false, relayIgnoresStops: false, relayEnds: false };
        if (!pid) return o;
        const fds = fs.readdirSync(`/proc/${pid}/fd`).map((fd) => { try { return fs.readlinkSync(`/proc/${pid}/fd/${fd}`); } catch { return ''; } });
        o.relayNoLock = fds.length > 0 && !fds.some((t) => t.endsWith('/.taki-release.lock'));
        // SigIgn: قناعُ الإشارات المتجاهَلة (البتُّ رقمُ الإشارة ناقصاً واحداً) — HUP=1 · INT=2 · TERM=15
        const ign = BigInt(`0x${(/^SigIgn:\s*([0-9a-f]+)/m.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8')) || ['', '0'])[1]}`);
        o.relayIgnoresStops = [1, 2, 15].every((sig) => ((ign >> BigInt(sig - 1)) & 1n) === 1n);
        h.release();
        // لحظةُ انتهاء الأداة نفسِها: إغلاقُ ناتجها ينتظر الناقلَ — فلو انتُظر هو لمرّ ناقلٌ لا ينتهي حين يقتله حارسُ المهلة
        const end = await h.toolExit;
        o.relayEnds = end.code === 0 && await waitFor(() => !relayPidOf(sb), 3000);
        return o;
    }),
    // ── عتبةُ أوّل تغيير ──
    // الناقلُ قُتل والأنبوبُ مفتوح ⇒ توقف العتبة، والسببُ على الشاشة مباشرةً (فالناقلُ لن ينسخه)
    relayKilled: (src) => held(src, 'SHIM_HOLD_FETCH', async (sb, h, reached, before) => {
        const pid = reached ? relayPidOf(sb) : 0;
        if (pid) process.kill(pid, 'SIGKILL');
        const gone = pid > 0 && await waitFor(() => !relayPidOf(sb), 3000);
        h.release();
        const end = await h.exited;
        const log = sb.log();
        return {
            relayKilledStops: gone && end.code === 1 && log.includes(GATE_MSG) && log.includes(NO_RELAY) && sb.snap() === before,
            relayKilledSaysWhy: gone && h.screen().includes(`\n❌ ${GATE_MSG}`) && h.screen().endsWith(`${NO_RELAY}.\n`),
        };
    }),
    // الناقلُ حيٌّ (موقوفٌ فلا يكتب ولا يموت) والأنبوبُ أُغلق ⇒ العتبةُ تسأل الأنبوبَ نفسَه فتوقف
    chanClosed: (src) => held(src, 'SHIM_HOLD_FETCH', async (sb, h, reached, before) => {
        const pid = reached ? relayPidOf(sb) : 0;
        if (pid) process.kill(pid, 'SIGSTOP');
        await h.cut();
        h.release();
        const end = await h.exited;
        const log = sb.log();
        return { chanClosedStops: pid > 0 && end.code === 1 && log.includes(GATE_MSG) && log.includes(NO_CHANNEL) && sb.snap() === before };
    }),
    // انقطاعُ الاتّصال والأداةُ قبل أوّل تغيير ⇒ تتوقّف عند العتبة ولم يُمسّ شيء — بنوعَي الوصل
    cutBefore: async (src) => {
        const one = (pipe) => held(src, 'SHIM_HOLD_FETCH', async (sb, h, reached, before) => {
            const cutOk = reached && await h.cut();
            h.release();
            const end = await h.exited;
            const log = sb.log();
            return cutOk && end.code === 1 && log.includes(GATE_MSG) && log.includes('لم يتغيّر شيء') && log.includes('③ دوالُّ الحافة') && !log.includes(GO_LINE)
                && sb.snap() === before && !fs.existsSync(path.join(sb.dir, 'home/taki-release-backups')) && !log.includes('④ الهجرة');
        }, { pipe });
        return { cutBeforePipe: await one(true), cutBeforeSocket: await one(false) };
    },
    // … والدوالُّ منشورةٌ أصلاً: العتبةُ قبل أوّل هجرة
    cutBeforeSql: (src) => held(src, 'SHIM_HOLD_FETCH', async (sb, h, reached, before) => {
        const cutOk = reached && await h.cut();
        h.release();
        const end = await h.exited;
        const log = sb.log();
        return { cutBeforeSqlStops: cutOk && end.code === 1 && log.includes(GATE_MSG) && count(log, '⏭') === REAL.fns.length && sb.snap() === before && sb.attempts(REAL.sqls[0]) === 0 };
    }, { prep: alreadyDeployed, pipe: true }),
    // انقطاعُ الاتّصال بعد نسخ الدوالّ ⇒ تُكمل الأداةُ وحدها، والنتيجةُ في السجلّ — بنوعَي الوصل
    cutAfter: async (src) => {
        const one = (pipe) => held(src, 'SHIM_HOLD_RESTART', async (sb, h, reached) => {
            const cutOk = reached && await h.cut();
            h.release();
            const end = await h.exited;
            return cutOk && end.code === 0 && sb.log().includes(DONE_LINE(REAL.fns.length)) && sb.deployedIsNew() && sb.restarts() === 1
                && sb.journal().join(' ') === REAL.sqls.join(' ') && await waitFor(() => !relayPidOf(sb), 3000);
        }, { pipe });
        return { cutAfterPipe: await one(true), cutAfterSocket: await one(false) };
    },
    // … والجديدُ معطوب: تُعاد النسخةُ السابقة ولا أحدَ يرى (وكانت الأداةُ تموت هنا بين النسخ والقياس)
    cutAfterBroken: (src) => {
        let hash = '';
        return held(src, 'SHIM_HOLD_RESTART', async (sb, h, reached) => {
            const cutOk = reached && await h.cut();
            h.release();
            const end = await h.exited;
            return { cutAfterRestores: cutOk && end.code === 1 && sb.log().includes(RESTORED) && sb.fnHash() === hash && sb.restarts() === 2 && sb.journal().length === 0 };
        }, { prep: (sb) => { hash = sb.fnHash(); brokenFirst(sb); }, pipe: true });
    },
    // ملفُّ الأداة يتغيّر وهي تعمل — وهو ما يفعله لصقُ الأمر ثانيةً: `curl -o` يُفرغ الملفَّ نفسَه ثمّ يكتبه. وbash يقرأ
    // السكربت من ملفّه أمراً بعد أمر: أداةٌ لم تُقرأ كلُّها قبل أن تبدأ كانت تقف هنا بصمتٍ (خروجٌ 0) بين نسخ الدوالّ
    // والهجرات. ثلاثُ أحوال: مُفرَّغ (لحظةَ التنزيل، أو تنزيلٌ انقطع) · نصٌّ آخر (إيداعٌ آخر) · والنصُّ نفسُه ثمّ التشغيلُ
    // الثاني نفسُه — يُرفض بالقفل ولا يمسّ سجلَّ القائم.
    rewritten: async (src) => {
        const one = (rewrite, second) => held(src, 'SHIM_HOLD_RESTART', async (sb, h, reached) => {
            if (reached) rewrite(path.join(sb.dir, 'tool.sh'));
            const side = reached && (!second || second(sb));
            h.release();
            const end = await h.exited;
            return side && end.code === 0 && sb.log().includes(DONE_LINE(REAL.fns.length)) && sb.deployedIsNew() && sb.restarts() === 1
                && sb.journal().join(' ') === REAL.sqls.join(' ');
        });
        return {
            rewriteEmpty: await one((f) => fs.truncateSync(f, 0)),
            rewriteOther: await one((f) => fs.writeFileSync(f, `#!/usr/bin/env bash\n# إيداعٌ آخر\n${src}`)),
            repasteRefused: await one((f) => fs.writeFileSync(f, src), (sb) => {
                const link = sb.logLink();
                const r = sb.run();
                return r.rc === 1 && r.out.includes('تشغيلٌ آخر لهذا الأمر ما زال يعمل') && r.out.includes('لم يتغيّر شيء') && link !== '' && sb.logLink() === link;
            }),
        };
    },
    // شاشةٌ عالقة (أنبوبٌ ممتلئٌ لا يُقرأ) ⇒ العتبةُ لا تنتظر إلى الأبد: توقف بلا تغيير، والفرعيّةُ التي علقت كتابتُها
    // لا تمسك القفلَ عن التشغيل التالي
    stalled: (src) => held(src, 'SHIM_HOLD_FETCH', async (sb, h, reached, before) => {
        const full = reached && await h.stall();
        h.release();
        const gone = full && await h.diedWithin(9000);
        const log = sb.log();
        const o = { stalledStops: gone && log.includes(GATE_MSG) && log.includes(NO_CHANNEL) && sb.snap() === before, stalledLockFree: false };
        if (!gone) return o;
        const stuck = h.orphans() > 0;
        const r2 = sb.run();
        o.stalledLockFree = stuck && r2.rc === 0 && r2.out.includes(DONE_LINE(REAL.fns.length));
        return o;
    }, { pipe: true }),
    // إشارةُ إيقافٍ والأداةُ قبل أوّل تغيير ⇒ تنتهي بها ولم يُمسّ شيء، ولا يبقى ناقل
    termBefore: (src) => held(src, 'SHIM_HOLD_FETCH', async (sb, h, reached, before) => {
        if (reached) h.signal('SIGTERM');
        const died = reached && await h.diedWithin(2000);
        h.release();
        const end = await h.exited;
        return { termBeforeStops: died && end.signal === 'SIGTERM' && sb.snap() === before && !sb.log().includes('③ دوالُّ الحافة') && await waitFor(() => !relayPidOf(sb), 3000) };
    }),
    // إشارةُ إيقافٍ إلى الأداة وكلِّ ما شغّلته، والأداةُ تقيس الجديدَ بعد نسخ الدوالّ (curl لا docker): تتجاهلها الأداةُ
    // ويرث تجاهلَها ما شُغّل ⇒ يكتمل النشر. ولكلّ إشارةٍ تشغيلُها — فكسرةٌ تُسقط واحدةً من قائمة التجاهل يسقط بها فحصُها هي.
    sigIgnored: async (src) => {
        const one = (sig) => held(src, 'SHIM_HOLD_PROBE', async (sb, h, reached) => {
            if (reached) h.signal(sig);
            const died = !reached || await h.diedWithin(300);
            h.release();
            const end = await h.exited;
            return !died && end.code === 0 && end.signal === null && sb.log().includes(DONE_LINE(REAL.fns.length)) && sb.deployedIsNew() && sb.journal().join(' ') === REAL.sqls.join(' ');
        });
        return { hupIgnored: await one('SIGHUP'), intIgnored: await one('SIGINT'), termIgnored: await one('SIGTERM') };
    },
    // والإشارةُ تصيب خطوةَ docker (إعادةُ تشغيل الحاوية): عميلُ docker يلتقط INT وTERM ويخرج بهما ولو ورثهما متجاهَلتين
    // ⇒ تفشل خطوتُه، والأداةُ الحيّةُ تعاملها كأيّ فشل: تُعيد النسخةَ السابقة وتقول ذلك، ولا تُشغَّل هجرة.
    sigDocker: async (src) => {
        const one = (sig) => {
            let hash = '';
            return held(src, 'SHIM_HOLD_RESTART', async (sb, h, reached) => {
                if (reached) h.signal(sig);
                const died = !reached || await h.diedWithin(300);
                h.release();
                const end = await h.exited;
                const log = sb.log();
                return !died && end.code === 1 && end.signal === null && log.includes('تعذّرت إعادةُ تشغيل حاوية الدوالّ') && log.includes(RESTORED) && sb.fnHash() === hash && sb.journal().length === 0;
            }, { prep: (sb) => { hash = sb.fnHash(); } });
        };
        return { intDockerRestores: await one('SIGINT'), termDockerRestores: await one('SIGTERM') };
    },
};
const TITLES = {
    badSha: 'بصمةُ إيداعٍ قصيرة ⇒ تُرفض بلا تغيير', badRel: 'اسمُ إصدارٍ بلا v ⇒ يُرفض', noArgs: 'بلا وسائط ⇒ يُرفض',
    toolMissing: 'أداةٌ ناقصةٌ على الخادم (flock) ⇒ يُرفض ويسمّيها', tailMissing: '… و`tail` الذي ينقل السجلّ كذلك',
    tailBroken: '`tail` موجودٌ ولا ينقل (لا يعرف --pid) ⇒ يُرفض ويُقال على الشاشة، بلا تغيير', sudoPw: 'sudo يطلب كلمةَ مرور ⇒ يُرفض',
    lockDirRefused: 'ملفُّ القفل لا يُفتح ⇒ يُرفض', lockDirNotBlamed: '… ولا يتّهم تشغيلاً آخر', busyRefused: 'تشغيلٌ آخر يمسك القفل ⇒ يُرفض بلا تغيير',
    busyNoLog: '… ولا يمسّ سجلَّ التشغيل القائم ولا وصلتَه',
    edgeDown: 'حاويةُ الدوالّ متوقّفة ⇒ يُرفض', dbDown: 'حاويةُ القاعدة متوقّفة ⇒ يُرفض',
    dbUnreachable: 'القاعدةُ لا تُبلَغ ⇒ يُرفض', labMarker: 'قاعدةٌ تحمل وسمَ المختبر ⇒ يُرفض',
    labMarkerNoisy: '… ولو سبق الوسمَ سطرُ تحذيرٍ في الجواب', dbGarbled: 'جوابُ القاعدة عن هويّتها ليس جواباً ⇒ يُرفض',
    dbNoVersion: '… وجوابٌ بلا رقم إصدار ⇒ يُرفض', dbTrailing: '… وجوابٌ يليه سطرٌ آخر ⇒ يُرفض',
    dbNoisyOk: 'تحذيرٌ يسبق جوابَ قاعدة الإنتاج لا يوقف النشر', dbLongVersion: 'رقمُ إصدارٍ طويل (توزيعة) يُقبل ويُعرض كما هو',
    manifestMissing: 'ملفُّ إصدارٍ غيرُ موجود ⇒ يُرفض', unknownLine: 'سطرٌ غيرُ معروف ⇒ يُرفض', fnPath: 'مسارُ دالّةٍ يخرج من مجلّده ⇒ يُرفض',
    sqlPath: 'مسارُ هجرةٍ يخرج من مجلّده ⇒ يُرفض', probeLine: 'قياسٌ بحالةٍ غير رقميّة ⇒ يُرفض', emptyManifest: 'ملفُّ إصدارٍ فارغ ⇒ يُرفض',
    fnWithoutProbe: 'دالّةٌ بلا قياس ⇒ تُرفض', newFn: 'دالّةٌ لم تُنشر من قبل ⇒ تُرفض', sqlMissing: 'هجرةٌ ليست في الإيداع ⇒ تُرفض',
    noStop: 'هجرةٌ بلا ON_ERROR_STOP ⇒ تُرفض', emptyFn: 'ملفُّ دالّةٍ وصل فارغاً ⇒ يُرفض قبل أيّ نسخ',
    shaCur: 'بصمةُ المنشور يتعذّر حسابُها ⇒ يُرفض (لا «مطابقة» بفراغين)', shaBackup: 'بصمتا النسخة والمنشور تتعذّران معاً ⇒ يُرفض', badBackup: 'نسخةٌ احتياطيّةٌ لا تطابق المنشور ⇒ يُرفض قبل الاستبدال',
    gatewayDead: 'البوّابةُ لا تُبلَغ من الخادم ⇒ يُرفض ويقول ذلك', baselineBad: 'المنشورُ الآن لا يجيب القياس ⇒ لا يُصدَّق القياسُ فلا يُنشر',
    cleanOk: 'نشرٌ نظيف: يكتمل ويقول ما استبدل وما شغّل', cleanDeployed: '… والمنشورُ صار ملفّاتِ الإيداع', cleanBackup: '… والنسخةُ المحفوظة هي ما كان منشوراً',
    cleanJournal: '… والهجراتُ كلُّها بترتيب ملفّ الإصدار', cleanOneRestart: '… وإعادةُ تشغيلٍ واحدة', cleanOrder: '… والترتيب: قياسُ المنشور ← النسخة ← قياسُ الجديد ← الهجرات',
    cleanLocalRoute: '… والقياسُ سلك الطريقَ المحلّيّ',
    cleanLogIsScreen: '… والشاشة: سطرُ موضع السجلّ ثمّ السجلُّ حرفاً بحرف حتى آخر سطر', cleanLogPrivate: '… والسجلُّ ومجلّدُه لصاحبهما وحده',
    cleanGoLine: '… وسطرُ «يبدأ الآن أوّلُ تغيير» مرّةً واحدة قبل النسخة الاحتياطيّة',
    rerunOk: 'إعادةُ الأمر: تكتمل ولا تستبدل شيئاً', rerunSkips: '… وتتخطّى كلَّ دالّةٍ منشورةٍ بالبصمة نفسِها',
    rerunNoRestart: '… ولا تُعيد تشغيلَ الحاوية', rerunPublicRoute: '… والطريقُ المحلّيُّ ميّتٌ فسُلك العامّ', rerunJournal: '… والقاعدةُ كما هي',
    rerunNewLog: '… وسجلٌّ جديدٌ لهذا التشغيل والوصلةُ إليه', rerunGoLine: '… والعتبةُ عند أوّل هجرة',
    brokenRestored: 'دالّةٌ جديدةٌ لا تُقلع ⇒ تُعاد السابقة وتُقاس', brokenNoSql: '… ولا تُشغَّل هجرة',
    wrongText: 'دالّةٌ تجيب بالحالة نفسِها ونصٍّ آخر ⇒ تُعاد السابقة', wrongStatus: 'دالّةٌ تجيب بالنصّ المنتظَر وحالةٍ أخرى ⇒ تُعاد السابقة',
    restartFail: 'إعادةُ تشغيل الحاوية تفشل ⇒ تُعاد الملفّاتُ ويُقال أين النسخة', cpFail: 'النسخُ يُرفض ⇒ تُعاد السابقة', badCopy: 'المنسوخُ لا يطابق المنزَّل ⇒ تُعاد السابقة',
    deadAfterRestart: 'الحاويةُ لا تعود بعد إعادة تشغيلها ⇒ تُعاد الملفّاتُ ويُقال أين النسخة',
    restoreSlow: 'النسخةُ المُعادة تتأخّر في الإقلاع ⇒ تُنتظر بسقف القياس بعد النشر، وتُقال «تجيب»',
    restoreSilent: 'النسخةُ المُعادة لا تجيب القياس ⇒ يُقال ذلك بعينه وأين النسخة (لا «أُعيدت وهي تجيب»)',
    cutBodyRolledBack: 'ردٌّ بالحالة المنتظَرة ينقطع قبل جسمه ⇒ لا يُقرأ جسمُ نداءٍ سابق: تُعاد السابقة',
    flakyBaseline: 'ردٌّ شاذٌّ واحدٌ قبل النشر لا يوقفه', flakyAfter: 'ردٌّ شاذٌّ واحدٌ بعد إعادة التشغيل لا يُعيد نسخةً سليمة', slowBoot: 'حاويةٌ تتأخّر في الإقلاع ⇒ تُنتظر',
    lockRetried: 'هجرةٌ وجدت القاعدةَ مقفلةً مرّة ⇒ تُعاد وحدها ويكتمل النشرُ في التشغيل نفسِه', lockWaited: '… بعد انتظار',
    deadlockRetried: '… وكذلك ضحيّةُ قفلٍ ميّت',
    busyGivesUp: 'القاعدةُ مشغولةٌ في كلّ المحاولات ⇒ يقف بعد سقفها ويقول «أعِد الأمرَ نفسَه بعد دقائق»', busyStops: '… ولا هجرةَ بعدها، والدوالُّ الجديدةُ باقية',
    busyRerun: '… والإعادةُ باليد تُكمل',
    midfailStops: 'هجرةٌ في الوسط تفشل ⇒ يقف ويسمّيها وحالةَ خروجها', midfailFirstKept: '… وما قبلها ثابت', midfailThirdNotRun: '… وما بعدها لم يُشغَّل',
    midfailNotRetried: '… ولا تُعاد: الإعادةُ لمن وجد القاعدةَ مشغولةً وحده',
    midlostSaysUnknown: 'هجرةٌ انقطع تنفيذُها (حالةُ خروجٍ غيرُ 3) ⇒ يُقال إن حالَها لا يُعرف، لا «رُفضت ولم تُبقِ أثراً»', midlostStops: '… وما قبلها ثابت، وما بعدها لم يُشغَّل، ولم تُعَد وحدها',
    relayRuns: 'الناقلُ قائمٌ والأداةُ تعمل', relayNoLock: '… ولا يمسك واصفَ القفل', relayIgnoresStops: '… ويتجاهل إشاراتِ الإيقاف الثلاث',
    relayEnds: '… وينتهي بانتهاء الأداة',
    relayKilledStops: 'الناقلُ مات والأنبوبُ مفتوح ⇒ العتبةُ توقف قبل أوّل تغيير', relayKilledSaysWhy: '… والسببُ على الشاشة مباشرةً',
    chanClosedStops: 'الناقلُ حيٌّ والأنبوبُ مغلق ⇒ العتبةُ تسأل الأنبوبَ نفسَه فتوقف',
    cutBeforePipe: 'انقطاعُ الاتّصال قبل أوّل تغيير (أنبوبٌ حقيقيّ كما يوصله sshd) ⇒ يتوقّف ولم يُمسّ شيء', cutBeforeSocket: '… وبمقبسٍ كذلك',
    cutBeforeSqlStops: '… والدوالُّ منشورةٌ أصلاً: العتبةُ قبل أوّل هجرة',
    cutAfterPipe: 'انقطاعُ الاتّصال بعد نسخ الدوالّ (أنبوبٌ حقيقيّ) ⇒ يُكمل وحده والنتيجةُ في السجلّ', cutAfterSocket: '… وبمقبسٍ كذلك',
    cutAfterRestores: '… والجديدُ معطوب: تُعاد النسخةُ السابقة ولا أحدَ يرى',
    rewriteEmpty: 'ملفُّ الأداة يُفرَّغ وهي تعمل (لصقُ الأمر ثانيةً يُنزّله فوق نفسِه) ⇒ يُكمل النشرُ كما بدأ', rewriteOther: '… ويُستبدل بنصٍّ آخر (إيداعٌ آخر) ⇒ كذلك',
    repasteRefused: '… واللصقُ الثاني نفسُه يُرفض بالقفل ولا يمسّ سجلَّ القائم، والقائمُ يُكمل',
    stalledStops: 'شاشةٌ عالقة (أنبوبٌ ممتلئٌ لا يُقرأ) ⇒ العتبةُ لا تنتظر إلى الأبد: توقف بلا تغيير', stalledLockFree: '… والتشغيلُ التالي لا يُردّ بـ«تشغيلٌ آخر»',
    termBeforeStops: 'إشارةُ إيقافٍ قبل أوّل تغيير ⇒ ينتهي الأمرُ ولم يُمسّ شيء', 
    hupIgnored: 'HUP بعد أوّل تغيير والأداةُ تقيس الجديد ⇒ تُتجاهل ويكتمل النشر', intIgnored: 'INT كذلك ⇒ تُتجاهل ويكتمل النشر', termIgnored: 'TERM كذلك ⇒ تُتجاهل ويكتمل النشر',
    intDockerRestores: 'INT تصيب إعادةَ تشغيل الحاوية ⇒ يخرج عميلُ docker بها، والأداةُ حيّةٌ: تُعيد النسخةَ السابقة وتقول ذلك', termDockerRestores: 'TERM تصيبها ⇒ كذلك',
};
async function runScenes(src, names) {
    const out = {};
    for (const n of names) Object.assign(out, await SCENES[n](src));
    return out;
}

(async () => {
    // بصماتُ ما يُقاس تُؤخذ قبل قراءته، وتُعاد بعد آخر مشهد: الختمُ لما شُغّل بعينه، لا لما صار إليه الملفُّ أثناء التشغيل
    const sealedAtStart = sealNow();
    const tool = read(TOOL);

    console.log('⓪ حكمُ الختم');
    const goodSeal = { inputs: sealedAtStart, passed: 5, complete: true };
    check('ختمٌ لهذه البايتات بعينها يُقبل', sealVerdict(goodSeal, sealedAtStart).ok === true);
    check('بايتٌ تغيّر في أيّ ملفٍّ مختوم ⇒ يُرفض ويُسمّى الملفّ', SEALED.every((f) => {
        const v = sealVerdict({ ...goodSeal, inputs: { ...sealedAtStart, [f]: '0'.repeat(64) } }, sealedAtStart);
        return v.ok === false && v.why.includes(f) && SEALED.filter((g) => g !== f).every((g) => !v.why.includes(g));
    }));
    check('ملفٌّ مختومٌ غائبٌ عن الختم ⇒ يُرفض', SEALED.every((f) => {
        const inputs = { ...sealedAtStart }; delete inputs[f];
        return sealVerdict({ ...goodSeal, inputs }, sealedAtStart).ok === false;
    }));
    check('لا ختم ⇒ يُرفض', [null, undefined, {}, { inputs: null }, 'x'].every((x) => sealVerdict(x, sealedAtStart).ok === false));
    check('ختمُ تشغيلٍ ناقصٍ أو بلا فحوص ⇒ يُرفض', [{ complete: false }, { complete: 'true' }, { passed: 0 }, { passed: 1.5 }, { passed: '187' }]
        .every((x) => sealVerdict({ ...goodSeal, ...x }, sealedAtStart).ok === false));

    console.log('① ملفّاتُ الإصدار');
    const m = manifestCases(repoFiles(), tool);
    check('صيغُ السطور هنا هي صيغُ الأداة حرفاً بحرف', m.grammarIsTheTools);
    check('في المستودع ملفُّ إصدارٍ واحدٌ على الأقلّ', m.found);
    check('كلُّ ملفّ إصدار: سطورٌ تقرؤها الأداة · ملفّاتٌ موجودة · قياسٌ لكلّ دالّة · هجراتٌ بحارسَيها', m.valid, (m.problems || []).join(' · '));
    check('v17.33: الدالّتان ثمّ الهجراتُ الأربع بالترتيب المجرَّب', m.order1733);
    check('الأداةُ مجموعةٌ واحدة تُقرأ كلُّها قبل أن يبدأ أوّلُ سطرٍ منها، وآخرُها خروج (ملفٌّ يُستبدل وهي تعمل لا يغيّر تشغيلَها)', m.wholeParsed);

    // 🔨 كسراتُ ① على نسخٍ في الذاكرة
    const base = repoFiles();
    const withManifest = (text) => ({ ...base, manifests: { ...base.manifests, 'v17.33.release': text } });
    const real = base.manifests['v17.33.release'];
    const mBreak = (name, from, to, mustFail, mustPass) => breakOf(name, real, from, to, (t) => manifestCases(withManifest(t), tool), mustFail, mustPass);
    const firstSql = REAL.sqls[0];
    const toolBreak = (name, from, to) => breakOf(name, tool, from, to, (t) => manifestCases(base, t), ['wholeParsed'], ['grammarIsTheTools', 'valid']);
    // كسرةٌ في نصّ هجرةٍ من ملفّ الإصدار (الثالثة: هي التي كان جدولُ نتيجتها بعد تثبيتها) — والباقي يُقرأ من المستودع
    const brokenSql = `supabase/migrations/${REAL.sqls[2]}`;
    const sqlBreak = (name, from, to) => breakOf(name, base.read(brokenSql), from, to,
        (t) => manifestCases({ ...base, read: (rel) => (rel === brokenSql ? t : base.read(rel)) }, tool), ['valid'], ['grammarIsTheTools', 'order1733', 'wholeParsed']);
    const staticBreaks = [
        mBreak('اسمُ هجرةٍ خاطئ ⇒ يسقط ①', `sql|${firstSql}`, `sql|${firstSql.replace('.sql', '_x.sql')}`, ['valid'], ['grammarIsTheTools']),
        mBreak('سطرٌ لا تقرؤه الأداة ⇒ يسقط ①', `sql|${firstSql}`, `migration|${firstSql}`, ['valid'], ['grammarIsTheTools']),
        mBreak('دالّةٌ بلا قياس ⇒ يسقط ①', `probe|${REAL.probes[0].fn}|`, `probe|${REAL.probes[1].fn}|`, ['valid'], ['found']),
        mBreak('ترتيبٌ غيرُ المجرَّب ⇒ يسقط ①', `sql|${REAL.sqls[1]}\nsql|${REAL.sqls[2]}`, `sql|${REAL.sqls[2]}\nsql|${REAL.sqls[1]}`, ['order1733'], ['valid']),
        breakOf('الأداةُ تغيّر صيغةَ الهجرة ⇒ يسقط ①', tool, `=~ ${GRAMMAR.sql} ]]`, '=~ ^[A-Za-z0-9_.]+\\.sql$ ]]', (t) => manifestCases(base, t), ['grammarIsTheTools'], ['valid']),
        toolBreak('الأداةُ بلا قوس المجموعة (تُقرأ من ملفّها وهي تعمل) ⇒ يسقط ①', GROUP_OPEN, '\nREPO_RAW='),
        toolBreak('أمرٌ بعد المجموعة ⇒ يسقط ①', 'exit 0\n}\n', 'exit 0\n}\nexit 0\n'),
        toolBreak('المجموعةُ لا تنتهي بخروج ⇒ يسقط ①', 'exit 0\n}\n', '}\n'),
        toolBreak('المجموعةُ تُغلق في منتصف الأداة وتُفتح ثانيةً ⇒ يسقط ①', '\n# ── ④ الهجرات ', '\n}\n{\n# ── ④ الهجرات '),
        sqlBreak('هجرةٌ تُنفّذ جملةً بعد تثبيتها (ولو قراءة) ⇒ يسقط ①', '\nCOMMIT;\n', '\nCOMMIT;\n\nSELECT 1;\n'),
        sqlBreak('هجرةٌ بمعاملتين ⇒ يسقط ①', '\nCOMMIT;\n', '\nCOMMIT;\nBEGIN;\nCOMMIT;\n'),
        sqlBreak('هجرةٌ تكتب قبل معاملتها ⇒ يسقط ①', '\nBEGIN;\n', '\nCREATE TABLE IF NOT EXISTS public.x_break (id int);\nBEGIN;\n'),
    ];
    for (const b of staticBreaks) await b();

    // كسراتُ ②: المرساةُ تُفحص هنا — على كلّ منصّة — موجودةً مرّةً واحدة، فلا تتعفّن كسرةٌ بصمت حين تُعدَّل الأداة.
    const BREAKS = [
        ['بصمةُ الإيداع لا تُفحص', '[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || die', ': || die', ['args'], ['badSha', 'noArgs'], ['badRel']],
        ['اسمُ الإصدار لا يُفحص', `[[ "$REL" =~ ${GRAMMAR.rel} ]] || die`, ': || die', ['args'], ['badRel'], ['badSha']],
        ['الأدواتُ لا تُفحص', 'command -v "$tool" >/dev/null 2>&1 || die', ': || die', ['tools', 'sudo'], ['toolMissing', 'tailMissing'], ['sudoPw']],
        ['`tail` ليس في قائمة الأدوات', 'docker sudo mktemp flock tail ln; do', 'docker sudo mktemp flock ln; do', ['tools'], ['tailMissing'], ['toolMissing']],
        ['الناقلُ لا يُجرَّب قبل الاعتماد عليه', '>/dev/null 2>&1 </dev/null || die "أداةُ «tail»', '>/dev/null 2>&1 </dev/null || : "أداةُ «tail»', ['tools'], ['tailBroken'], ['toolMissing']],
        ['sudo لا يُفحص', 'sudo -n true 2>/dev/null || die', ': || die', ['sudo', 'tools'], ['sudoPw'], ['toolMissing']],
        ['بلا قفلِ التشغيل الواحد', 'flock -n 9 || die', ': || die', ['busy', 'lockDir'], ['busyRefused'], ['lockDirRefused']],
        ['فتحُ ملفّ القفل لا يُفحص', 'exec 9>"$HOME/.taki-release.lock" || die', 'exec 9>"$HOME/.taki-release.lock" || :', ['lockDir', 'busy'], ['lockDirRefused', 'lockDirNotBlamed'], ['busyRefused']],
        ['حاويةُ الدوالّ لا تُفحص', 'running "$FN_CT" || die', ': || die', ['containers'], ['edgeDown'], ['dbDown']],
        ['حاويةُ القاعدة لا تُفحص', 'running "$DB_CT" || die', ': || die', ['containers'], ['dbDown'], ['edgeDown']],
        ['وسمُ المختبر لا يُفحص', 'case "$DB_INFO" in *"$LAB_MARKER"*) die', 'case "$DB_INFO" in *"$LAB_MARKER"*) :', ['database'], ['labMarker', 'labMarkerNoisy'], ['dbUnreachable', 'dbGarbled']],
        ['وسمُ المختبر يُقارَن بأوّل الجواب وحده', 'case "$DB_INFO" in *"$LAB_MARKER"*) die', 'case "${DB_INFO%%|*}" in "$LAB_MARKER") die', ['database'], ['labMarkerNoisy'], ['labMarker', 'dbNoisyOk']],
        ['شكلُ جواب القاعدة لا يُفحص', '[[ "$DB_LINE" =~ $DB_SHAPE ]] || die', ': || die', ['database'], ['dbGarbled', 'dbNoVersion', 'dbTrailing'], ['labMarker', 'dbNoisyOk']],
        ['شكلُ الجواب يُفحص على الجواب كلِّه لا على آخر سطر', 'DB_LINE="${DB_INFO##*$\'\\n\'}"', 'DB_LINE="$DB_INFO"', ['database'], ['dbTrailing'], ['dbGarbled', 'dbNoisyOk', 'dbLongVersion']],
        ['سطرٌ غيرُ معروفٍ يُتجاهل', '*) die "سطرٌ غيرُ معروفٍ', '*) : "سطرٌ غيرُ معروفٍ', ['manifest'], ['unknownLine'], ['emptyManifest', 'fnPath']],
        ['مسارُ الدالّة لا يُفحص', `[[ "$a" =~ ${GRAMMAR.fn} ]] || die`, ': || die', ['manifest'], ['fnPath'], ['sqlPath', 'unknownLine']],
        ['مسارُ الهجرة لا يُفحص', `[[ "$a" =~ ${GRAMMAR.sql} ]] || die`, ': || die', ['manifest'], ['sqlPath'], ['fnPath']],
        ['سطرُ القياس لا يُفحص', '&& -n "$c" && -n "$d" ]] || die', '&& -n "$c" && -n "$d" ]] || :', ['manifest'], ['probeLine'], ['fnPath']],
        ['ملفُّ إصدارٍ فارغٌ يمرّ', '[ $(( ${#FNS[@]} + ${#SQLS[@]} )) -gt 0 ] || die', ': || die', ['manifest'], ['emptyManifest'], ['unknownLine']],
        ['دالّةٌ بلا قياسٍ تمرّ', '[ "$has" = yes ] || die', ': || die', ['manifest'], ['fnWithoutProbe'], ['newFn']],
        ['دالّةٌ غيرُ منشورةٍ تمرّ', 'sudo test -f "$FN_DIR/$f" || die', ': || die', ['manifest'], ['newFn'], ['fnWithoutProbe']],
        ['ملفٌّ فارغٌ يمرّ', '[ -s "$2" ] || die', ': || die', ['manifest'], ['emptyFn'], ['noStop', 'sqlMissing']],
        ['السطرُ الأوّل للهجرة لا يُفحص', "= '\\set ON_ERROR_STOP on' ] || die", "= '\\set ON_ERROR_STOP on' ] || :", ['manifest'], ['noStop'], ['emptyFn']],
        ['بلا قياسِ المنشور قبل التغيير', 'probe_all 3 || die', ': || die', ['baseline', 'clean'], ['baselineBad', 'gatewayDead'], ['cleanOk']],
        ['بصمةٌ فارغةٌ تُعدّ بصمة', '[ ${#new} -eq 64 ] && [ ${#cur} -eq 64 ] || die', ': || die', ['hashes'], ['shaCur'], ['badBackup']],
        ['طولُ بصمة النسخة لا يُفحص', '[ ${#b} -eq 64 ] && [ "$b" = ', '[ "$b" = ', ['hashes'], ['shaBackup'], ['badBackup', 'shaCur']],
        ['النسخةُ الاحتياطيّةُ لا تُطابَق', '[ ${#b} -eq 64 ] && [ "$b" = "$(sha_of "$FN_DIR/$f")" ] || die', ': || die', ['hashes'], ['badBackup', 'shaBackup'], ['shaCur']],
        ['دالّةٌ مطابقةٌ تُنسخ على كلّ حال', 'if [ "$new" = "$cur" ]; then', 'if [ "$new" = "-" ]; then', ['clean'], ['rerunSkips', 'rerunNoRestart'], ['cleanOk']],
        ['حالةُ النسخ لا تُفحص', 'sudo cp "$T/fn/$f" "$FN_DIR/$f" || restore_and_die', 'sudo cp "$T/fn/$f" "$FN_DIR/$f" || :', ['cpFail', 'badCopy'], ['cpFail'], ['badCopy']],
        ['المنسوخُ لا يُطابَق', '[ "$(sha_of "$FN_DIR/$f")" = "${NEWSHA[$i]}" ] || restore_and_die', ': || restore_and_die', ['badCopy', 'cpFail'], ['badCopy'], ['cpFail']],
        ['حالةُ إعادة التشغيل لا تُفحص', 'sudo docker restart "$FN_CT" >/dev/null || restore_and_die', 'sudo docker restart "$FN_CT" >/dev/null || :', ['restartFail', 'broken'], ['restartFail'], ['brokenRestored']],
        ['عودةُ الحاوية لا تُنتظر', 'wait_running "$FN_CT" || restore_and_die', ': || restore_and_die', ['deadAfterRestart', 'broken'], ['deadAfterRestart'], ['brokenRestored']],
        ['قياسُ الجديد لا يوقف', 'probe_all "$PROBE_TRIES" || restore_and_die', ': || restore_and_die', ['broken', 'clean'], ['brokenRestored', 'brokenNoSql'], ['cleanOk']],
        ['الإعادةُ لا تُعيد الملفّات', 'if ! restore_fns; then', 'if false; then', ['broken'], ['brokenRestored'], ['brokenNoSql']],
        ['سقفُ القياس بعد الإعادة نصفُ سقفه بعد النشر', 'if probe_all "$PROBE_TRIES"; then', 'if probe_all 6; then', ['restoreSlow', 'broken'], ['restoreSlow'], ['brokenRestored']],
        ['يُقال «أُعيدت وهي تجيب» بلا قياس', 'if probe_all "$PROBE_TRIES"; then', 'if true; then', ['restoreSilent', 'broken'], ['restoreSilent'], ['brokenRestored']],
        ['جسمُ القياس لا يُفرَّغ قبل كلّ محاولة', '        : > "$T/probe.body"', '        :', ['cutBody', 'clean'], ['cutBodyRolledBack'], ['cleanOk']],
        ['نصُّ الردّ لا يُفحص', 'if [ "$code" = "$want" ] && grep -qF -- "$needle" "$T/probe.body" 2>/dev/null; then PROBE_CODE', 'if [ "$code" = "$want" ]; then PROBE_CODE', ['wrongText', 'wrongStatus'], ['wrongText'], ['wrongStatus']],
        ['حالةُ الردّ لا تُفحص', 'if [ "$code" = "$want" ] && grep -qF', 'if grep -qF', ['wrongStatus', 'wrongText'], ['wrongStatus'], ['wrongText']],
        ['ردٌّ شاذٌّ واحدٌ يُحكم به', 'if [ "$other" -ge 3 ]; then break; fi', 'break', ['flakyBaseline', 'flakyAfter', 'slowBoot'], ['flakyBaseline', 'flakyAfter'], ['slowBoot']],
        ['محاولةٌ واحدةٌ بعد إعادة التشغيل', 'probe_all "$PROBE_TRIES" || restore_and_die', 'probe_all 1 || restore_and_die', ['slowBoot', 'flakyBaseline'], ['slowBoot'], ['flakyBaseline']],
        ['٥٠٢ لا تُنتظر', '000|502|503|504) ;;', '000|502|503|504) break ;;', ['slowBoot', 'flakyAfter'], ['slowBoot'], ['flakyAfter']],
        ['حالةُ psql تُقرأ من الأنبوب', 'rc=${PIPESTATUS[0]}', 'rc=$?', ['midfail', 'clean'], ['midfailStops', 'midfailThirdNotRun'], ['cleanOk', 'midfailFirstKept']],
        ['مهلةُ القفل لا تُعدّ انشغالاً', "'canceling statement due to lock timeout|deadlock detected'", "'deadlock detected'", ['dbBusyOnce'], ['lockRetried'], ['deadlockRetried']],
        ['القفلُ الميّت لا يُعدّ انشغالاً', "'canceling statement due to lock timeout|deadlock detected'", "'canceling statement due to lock timeout'", ['dbBusyOnce'], ['deadlockRetried'], ['lockRetried']],
        ['بلا إعادةِ محاولة', 'if [ "$busy" = yes ] && [ "$try" -lt "$SQL_TRIES" ]; then', 'if false; then', ['dbBusyOnce', 'dbBusy'], ['lockRetried', 'deadlockRetried', 'busyGivesUp'], ['busyStops', 'busyRerun']],
        ['إعادةٌ بلا سقف', 'if [ "$busy" = yes ] && [ "$try" -lt "$SQL_TRIES" ]; then', 'if [ "$busy" = yes ]; then', ['dbBusy', 'dbBusyOnce'], ['busyGivesUp', 'busyStops'], ['lockRetried']],
        ['بلا انتظارٍ بين المحاولات', '            sleep "$SQL_WAIT"', '            :', ['dbBusyOnce'], ['lockWaited'], ['lockRetried']],
        ['كلُّ فشلٍ يُعدّ انشغالاً فيُعاد', 'if grep -qE \'canceling statement due to lock timeout|deadlock detected\' "$T/sql.$n.out"; then busy=yes; fi', 'busy=yes', ['midfail', 'dbBusyOnce'], ['midfailNotRetried', 'midfailStops'], ['lockRetried', 'midfailFirstKept']],
        ['فشلُ هجرةٍ لا يوقف', '        exit 1\n    done\ndone', '        break\n    done\ndone', ['midfail', 'dbBusy'], ['midfailThirdNotRun', 'busyStops'], ['midfailFirstKept']],
        ['الأداةُ لا تُقرأ كلُّها قبل أن تبدأ (بلا قوس المجموعة)', GROUP_OPEN, '\nREPO_RAW=', ['rewritten', 'clean'], ['rewriteEmpty'], ['repasteRefused', 'cleanOk']],
        // ── السجلُّ والناقلُ والعتبة ──
        ['الأداةُ تكتب في أنبوب الاتّصال بنفسها (بلا سجلّ)', 'exec >>"$LOG" 2>&1 || die', ': || die', ['cutAfter', 'relay'], ['cutAfterPipe', 'cutAfterSocket'], ['relayRuns']],
        ['السطرُ الأوّل لا يقول أين السجلّ', 'say "سجلُّ هذا التشغيل على الخادم (يُقرأ منه', ': "سجلُّ هذا التشغيل على الخادم (يُقرأ منه', ['clean'], ['cleanLogIsScreen'], ['cleanOk', 'cleanLogPrivate']],
        ['سجلٌّ يقرؤه غيرُ صاحبه', '( umask 077 && mkdir -p "$LOG_DIR"', '( mkdir -p "$LOG_DIR"', ['clean'], ['cleanLogPrivate'], ['cleanOk', 'cleanLogIsScreen']],
        ['الناقلُ يموت بإشارة الإيقاف', "( trap '' HUP INT TERM; exec tail", '( exec tail', ['relay'], ['relayIgnoresStops'], ['relayNoLock', 'relayEnds']],
        ['الناقلُ يرث واصفَ القفل', '3>&- 9>&- </dev/null ) &', '3>&- </dev/null ) &', ['relay'], ['relayNoLock'], ['relayIgnoresStops', 'relayEnds']],
        ['الناقلُ لا ينتهي بانتهاء الأداة', 'exec tail -n +1 -s 0.1 -f --pid=$$ "$LOG" >&3', 'exec tail -n +1 -s 0.1 -f "$LOG" >&3', ['relay'], ['relayEnds'], ['relayRuns', 'relayNoLock']],
        ['العتبةُ لا تسأل عن الناقل', 'if ! kill -0 "$RELAY_PID" 2>/dev/null; then', 'if false; then', ['relayKilled', 'chanClosed'], ['relayKilledStops'], ['chanClosedStops']],
        ['سببُ التوقّف لا يُكتب على الشاشة حين يموت الناقل', 'to_screen $\'\\n\'"❌ $UNSEEN (ناقلُ السجلّ متوقّف)."$\'\\n\'', ':', ['relayKilled'], ['relayKilledSaysWhy'], ['relayKilledStops']],
        ['العتبةُ لا تسأل أنبوبَ الاتّصال', 'to_screen $\'\\n\' || die', ': || die', ['chanClosed', 'relayKilled', 'stalled'], ['chanClosedStops', 'stalledStops'], ['relayKilledStops']],
        ['سؤالُ الأنبوب بلا مهلة', 'read -r -t 3 ok < <(', 'read -r ok < <(', ['stalled', 'chanClosed'], ['stalledStops'], ['chanClosedStops']],
        ['الفرعيّةُ العالقة تمسك واصفَ القفل', '( exec 9>&- 2>/dev/null; printf', '( exec 2>/dev/null; printf', ['stalled'], ['stalledLockFree'], ['stalledStops']],
        ['سؤالُ الأنبوب يُصدَّق بلا جواب', '    [ "$ok" = ok ]\n}', '    :\n}', ['chanClosed', 'clean'], ['chanClosedStops'], ['cleanOk']],
        ['لا عتبةَ قبل استبدال الدوالّ', '    if [ ${#CHANGED[@]} -gt 0 ]; then\n        begin_changes\n', '    if [ ${#CHANGED[@]} -gt 0 ]; then\n', ['cutBefore', 'cutBeforeSql'], ['cutBeforePipe', 'cutBeforeSocket'], ['cutBeforeSqlStops']],
        ['لا عتبةَ قبل أوّل هجرة', '    n=$((n + 1))\n    begin_changes\n', '    n=$((n + 1))\n', ['cutBeforeSql', 'cutBefore'], ['cutBeforeSqlStops'], ['cutBeforePipe', 'cutBeforeSocket']],
        ['HUP تقتل الأداةَ بعد أوّل تغيير', "    trap '' HUP INT TERM\n    CHANGING=yes", "    trap '' INT TERM\n    CHANGING=yes", ['sigIgnored', 'sigDocker', 'termBefore'], ['hupIgnored'], ['intIgnored', 'termIgnored', 'intDockerRestores', 'termDockerRestores', 'termBeforeStops']],
        ['INT تقتل الأداةَ بعد أوّل تغيير', "    trap '' HUP INT TERM\n    CHANGING=yes", "    trap '' HUP TERM\n    CHANGING=yes", ['sigIgnored', 'sigDocker', 'termBefore'], ['intIgnored'], ['hupIgnored', 'termIgnored', 'intDockerRestores', 'termDockerRestores', 'termBeforeStops']],
        ['TERM تقتل الأداةَ بعد أوّل تغيير', "    trap '' HUP INT TERM\n    CHANGING=yes", "    trap '' HUP INT\n    CHANGING=yes", ['sigIgnored', 'sigDocker', 'termBefore'], ['termIgnored', 'termDockerRestores'], ['hupIgnored', 'intIgnored', 'intDockerRestores', 'termBeforeStops']],
        ['إشاراتُ الإيقاف تُتجاهل من أوّل الأمر', 'CHANGING=no\nbegin_changes() {', "CHANGING=no\ntrap '' HUP INT TERM\nbegin_changes() {", ['termBefore', 'sigIgnored', 'sigDocker'], ['termBeforeStops'], ['hupIgnored', 'intIgnored', 'termIgnored', 'intDockerRestores', 'termDockerRestores']],
        ['هجرةٌ انقطع تنفيذُها تُسمّى مرفوضةً بلا أثر', '        elif [ "$rc" -eq 3 ]; then', '        elif [ "$rc" -ne 0 ]; then', ['midlost', 'midfail'], ['midlostSaysUnknown'], ['midlostStops', 'midfailStops']],
        ['هجرةٌ رفضها psql تُسمّى منقطعة', '        elif [ "$rc" -eq 3 ]; then', '        elif [ "$rc" -eq 4 ]; then', ['midfail', 'midlost'], ['midfailStops'], ['midlostSaysUnknown', 'midlostStops', 'midfailFirstKept']],
        ['سطرُ «يبدأ الآن» يُقال قبل أن تُسأل العتبة', '    if [ "$CHANGING" = yes ]; then return 0; fi\n', '    if [ "$CHANGING" = yes ]; then return 0; fi\n    say "   ▶ يبدأ الآن أوّلُ تغيير (كسرة)"\n', ['clean', 'cutBefore'], ['cleanGoLine', 'cutBeforePipe'], ['cleanOk']],
    ];
    const once = BREAKS.filter((b) => count(tool, b[1]) !== 1).map((b) => `${b[0]} (${count(tool, b[1])})`);
    check(`كلُّ مرساةِ كسرةٍ (${BREAKS.length}) موجودةٌ في الأداة مرّةً واحدة`, once.length === 0, once.join(' · '));
    const known = new Set(Object.keys(TITLES));
    const strays = BREAKS.flatMap((b) => [...b[4], ...b[5]]).filter((k) => !known.has(k));
    check('كلُّ فحصٍ تُسمّيه كسرةٌ فحصٌ معرَّف', strays.length === 0, strays.join(' '));
    check('مرساةُ كسرة المحلّيّة اللاتينيّة موجودةٌ في الأداة مرّةً واحدة', count(tool, LATIN1_ANCHOR) === 1, String(count(tool, LATIN1_ANCHOR)));

    if (!FULL) {
        let seal = null;
        try { seal = JSON.parse(read(SEAL)); } catch { /* لا ختم */ }
        const verdict = sealVerdict(seal, sealedAtStart);
        check(`المشاهدُ والكسراتُ (② 🔨 ③) شُغّلت كاملةً على هذه البايتات بعينها${verdict.ok ? ` — ${seal.passed} فحصاً` : ''}`, verdict.ok,
            `${verdict.why} — شغّل: node scripts/test-release-jeddah.js --full`);
        done = true;
        console.log(`\n${failed ? '❌' : '✅'} test-release-jeddah: ${passed} نجح · ${failed} فشل`);
        process.exitCode = failed ? 1 : 0;
        return;
    }

    if (MISSING.length) {
        done = true;
        console.log(`\n⏭ ② و🔨 لم تُشغَّل: ينقص هذا الجهازَ ${MISSING.join(' · ')} (والأداةُ تعمل على خادم لينكس). شغّل هذا الاختبارَ على لينكس قبل أيّ تعديلٍ على الأداة.`);
        console.log(`❌ test-release-jeddah: ${passed} نجح · ${failed} فشل · والمشاهدُ لم تُشغَّل — فلا ختم`);
        process.exitCode = 1;
        return;
    }

    console.log('② الأداةُ على خادمٍ وهميّ');
    const all = await runScenes(tool, Object.keys(SCENES));
    for (const k of Object.keys(all)) check(TITLES[k] || k, all[k] === true);
    const untitled = Object.keys(all).filter((k) => !known.has(k));
    check('كلُّ فحصٍ له اسمٌ يُقرأ', untitled.length === 0 && Object.keys(all).length === known.size, `${untitled.join(' ')} · ${Object.keys(all).length}/${known.size}`);

    console.log('🔨 كسرات');
    for (const [name, from, to, scenes, mustFail, mustPass] of BREAKS) {
        await breakOf(`${name} ⇒ يسقط «${TITLES[mustFail[0]]}»`, tool, from, to, (t) => runScenes(t, scenes), mustFail, mustPass)();
    }

    console.log('③ المشاهدُ نفسُها والأداةُ تعمل بمحلّيّةٍ لاتينيّة');
    const lat = latin1Env();
    let complete = true;
    if (!lat.env) {
        complete = false;
        console.log(`  ⏭ لم تُشغَّل: ${lat.why}. (الحارسُ النصّيّ check-shell-var-braces.js قائمٌ في السلسلة.)`);
    } else {
        try {
            const inLatin1 = async (src, names) => { BASE_ENV = lat.env; try { return await runScenes(src, names); } finally { BASE_ENV = {}; } };
            const allL = await inLatin1(tool, Object.keys(SCENES));
            const fell = Object.keys(allL).filter((k) => allL[k] !== true);
            check(`المشاهدُ كلُّها (${known.size} فحصاً) تمرّ والأداةُ بمحلّيّةٍ لاتينيّة`, fell.length === 0 && Object.keys(allL).length === known.size, fell.join(' '));
            await breakOf(`متغيّرٌ بلا قوسين قبل «»» في رسالة فشل القياس ⇒ تموت الأداةُ قبل الإعادة فيسقط «${TITLES.wrongText}»`,
                tool, LATIN1_ANCHOR, '«$needle»', (t) => inLatin1(t, ['wrongText', 'clean']), ['wrongText'], ['cleanOk'])();
        } finally { fs.rmSync(lat.dir, { recursive: true, force: true }); }
    }

    done = true;
    // الختمُ يُكتب هنا وحده: كلُّ شيءٍ شُغّل وكلُّه نجح. وفشلٌ أو جزءٌ لم يُشغَّل يُبقي الختمَ القديم — فيسقط به البناء.
    const sealedAtEnd = sealNow();
    const moved = SEALED.filter((f) => sealedAtEnd[f] !== sealedAtStart[f]);
    if (moved.length) complete = false;
    if (!failed && complete) {
        fs.writeFileSync(path.join(ROOT, SEAL), `${JSON.stringify({ note: 'يكتبه `node scripts/test-release-jeddah.js --full` وحده عند نجاحٍ كامل — لا يُحرَّر باليد', inputs: sealedAtStart, passed, complete: true }, null, 2)}\n`);
        console.log(`\n🔏 كُتب الختم: ${SEAL}`);
    } else if (!failed) {
        console.log(`\n⏭ لم يُكتب الختم: ${moved.length ? `تغيّر أثناء التشغيل: ${moved.join(' · ')} — أعِد التشغيل` : 'جزءٌ لم يُشغَّل على هذا الجهاز'}.`);
    }
    console.log(`\n${failed ? '❌' : '✅'} test-release-jeddah: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed || !complete ? 1 : 0;
})().catch((e) => { done = true; console.error('❌ test-release-jeddah: ' + (e && e.stack || e)); process.exitCode = 1; });
