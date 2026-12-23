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
 *    والباقي أدواتُ النظام الحقيقيّة بمسارٍ مغلق — فأداةٌ تنقص تُرى.
 * 🔨 كسرات: كلُّ حارسٍ يُنزع وحده من نسخةٍ في الذاكرة، فيسقط فحصُه ويبقى غيرُه.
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

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const TOOL = 'supabase/ops/release-jeddah.sh';
const RELEASES = 'supabase/ops/releases';
const SHA = '0123456789abcdef0123456789abcdef01234567';
const LAB_MARKER = 'TAKI_LAB_TOKYO_MARKER_v1382';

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
function manifestCases(files, tool) {
    const out = {};
    out.grammarIsTheTools = [GRAMMAR.fn, GRAMMAR.sql, GRAMMAR.rel].every((re) => tool.includes(`=~ ${re} ]]`))
        && tool.includes(`[[ "$a" =~ ${GRAMMAR.probeFn} && "$b" =~ ${GRAMMAR.probeStatus} && -n "$c" && -n "$d" ]]`);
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
const REAL_TOOLS = ['cat', 'cp', 'cut', 'date', 'flock', 'grep', 'head', 'mkdir', 'seq', 'sha256sum', 'tee', 'test', 'true'];
const BASH = which('bash');
const MISSING = ['bash', 'sleep', ...REAL_TOOLS].filter((t) => !which(t));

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
    docker: `#!@BASH@
SB='@SB@'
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
  echo "\${SHIM_DB_MARKER:--}|17.6"
  exit 0
fi
sql=$(cat)
id=$(printf '%s\\n' "$sql" | grep -m1 '^-- fake-id: ' | cut -c13-)
echo "BEGIN"
if printf '%s\\n' "$sql" | grep -q '^-- fake: fail'; then
  echo "psql:<stdin>:9: ERROR:  v99: deliberate failure"
  exit 3
fi
if [ -s "$SB/state/db.locked" ]; then
  : > "$SB/state/db.locked"
  echo "psql:<stdin>:7: ERROR:  canceling statement due to lock timeout"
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
    rest="\${url#https://raw.githubusercontent.com/nas10ser/Taki-Phase-Two/}"; rest="\${rest#*/}"
    if [ -f "$SB/export/$rest" ]; then cat "$SB/export/$rest" > "$out"; exit 0; fi
    echo "curl: (22) The requested URL returned error: 404" >&2
    exit 22 ;;
  https://api.takisa.net/functions/v1/*)
    fn="\${url#https://api.takisa.net/functions/v1/}"
    echo "probe $fn resolve=$resolve" >> "$SB/state/curl.log"
    if [ -n "\${SHIM_GATEWAY_DEAD:-}" ] || { [ "$resolve" = 1 ] && [ -n "\${SHIM_LOCAL_ROUTE_DEAD:-}" ]; }; then printf '000'; exit 7; fi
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

function fresh(toolSrc, { without = [] } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-release-test-'));
    const p = (rel) => path.join(dir, rel);
    const put = (rel, text) => { fs.mkdirSync(path.dirname(p(rel)), { recursive: true }); fs.writeFileSync(p(rel), text); };
    const get = (rel) => { try { return fs.readFileSync(p(rel), 'utf8'); } catch { return ''; } };
    for (const d of ['bin', 'tools', 'fn', 'export', 'home', 'tmp', 'state']) fs.mkdirSync(p(d));
    for (const [name, text] of Object.entries(SHIMS)) fs.writeFileSync(p(`bin/${name}`), text.replace(/@BASH@/g, BASH).replace(/@SB@/g, dir), { mode: 0o755 });
    for (const t of REAL_TOOLS) if (!without.includes(t)) fs.symlinkSync(which(t), p(`tools/${t}`));
    for (const [f, v] of Object.entries({ clock: '0', 'edge.up_at': '0', flaky: '0 0', 'edge.dead': '', 'db.locked': '', 'db.journal': '', 'docker.log': '', 'curl.log': '', 'sha.count': '0', 'tmp.count': '0', 'boot.count': '0' })) put(`state/${f}`, v);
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
        run(rel = 'v17.33', env = {}, argv = [SHA, rel]) {
            put('state/sha.count', '0');
            const r = spawnSync(BASH, [p('tool.sh'), ...argv], { env: { PATH: `${p('bin')}:${p('tools')}`, HOME: p('home'), ...BASE_ENV, ...env }, encoding: 'utf8', timeout: 60000 });
            return { rc: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
        },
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
function refusal(src, msg, { rel, env, argv, prep, without, extra } = {}) {
    const sb = fresh(src, { without });
    try {
        if (prep) prep(sb);
        const before = sb.snap();
        const r = sb.run(rel, env, argv);
        return r.rc === 1 && r.out.includes(msg) && r.out.includes('لم يتغيّر شيء') && sb.snap() === before && (!extra || extra(r));
    } finally { sb.done(); }
}
// «نُشر ثمّ أُعيد»: حالةُ الخروج ١ · قال السبب · الملفّاتُ كما كانت · ولا هجرةَ شُغّلت
function rolledBack(src, msgs, { env, prep } = {}) {
    const sb = fresh(src);
    try {
        if (prep) prep(sb);
        const before = sb.fnHash();
        const r = sb.run('v17.33', env);
        return r.rc === 1 && msgs.every((m) => r.out.includes(m)) && sb.fnHash() === before && sb.journal().length === 0 && !r.out.includes('④ الهجرة');
    } finally { sb.done(); }
}
const RESTORED = 'أُعيدت الدوالُّ كما كانت وهي تجيب';
const KEPT_AT = 'النسخةُ المحفوظة في:';

// تشغيلٌ آخر يمسك القفل: عمليّةٌ حقيقيّةٌ تمسكه حتى تُقتل (وتنتهي وحدها بعد دقيقةٍ إن مات الاختبارُ قبل قتلها)
async function busyRefused(src) {
    const sb = fresh(src);
    const lock = path.join(sb.dir, 'home/.taki-release.lock');
    const holder = spawn(which('flock'), [lock, which('sleep'), '60'], { stdio: 'ignore', detached: true });
    try {
        let held = false;
        for (let i = 0; i < 200 && !held; i++) {
            held = fs.existsSync(lock) && spawnSync(which('flock'), ['-n', lock, BASH, '-c', ':']).status === 1;
            if (!held) await new Promise((r) => setTimeout(r, 10));
        }
        if (!held) return false;
        const before = sb.snap();
        const r = sb.run();
        return r.rc === 1 && r.out.includes('تشغيلٌ آخر لهذا الأمر ما زال يعمل') && r.out.includes('لم يتغيّر شيء') && sb.snap() === before;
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
    tools: (src) => ({ toolMissing: refusal(src, 'الأداة «flock» غيرُ موجودةٍ على الخادم', { without: ['flock'] }) }),
    sudo: (src) => ({ sudoPw: refusal(src, 'sudo يطلب كلمةَ مرور', { env: { SHIM_SUDO_PW: '1' } }) }),
    lockDir: (src) => {
        const prep = (sb) => fs.mkdirSync(path.join(sb.dir, 'home/.taki-release.lock'));
        return {
            lockDirRefused: refusal(src, 'تعذّر فتحُ ملفّ القفل', { prep }),
            lockDirNotBlamed: refusal(src, 'لم يتغيّر شيء', { prep, extra: (r) => !r.out.includes('تشغيلٌ آخر') }),
        };
    },
    busy: async (src) => ({ busyRefused: await busyRefused(src) }),
    containers: (src) => ({
        edgeDown: refusal(src, '«supabase-edge-functions» لا تعمل', { env: { SHIM_EDGE_DOWN: '1' } }),
        dbDown: refusal(src, '«supabase-db» لا تعمل', { env: { SHIM_DB_DOWN: '1' } }),
    }),
    database: (src) => ({
        dbUnreachable: refusal(src, 'تعذّر الاتصالُ بالقاعدة', { env: { SHIM_DB_UNREACHABLE: '1' } }),
        labMarker: refusal(src, 'تحمل وسمَ المختبر', { env: { SHIM_DB_MARKER: LAB_MARKER } }),
    }),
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
            // الإعادة — والطريقُ المحلّيُّ ميّتٌ هذه المرّة، فيُسلك العامّ
            sb.put('state/curl.log', '');
            const r2 = sb.run('v17.33', { SHIM_LOCAL_ROUTE_DEAD: '1' });
            o.rerunOk = r2.rc === 0 && r2.out.includes(DONE_LINE(0));
            o.rerunSkips = count(r2.out, '⏭') === REAL.fns.length;
            o.rerunNoRestart = sb.restarts() === 1;
            o.rerunPublicRoute = count(sb.get('state/curl.log'), 'resolve=0') === REAL.probes.length;
            o.rerunJournal = sb.journal().join(' ') === REAL.sqls.join(' ');
            return o;
        } finally { sb.done(); }
    },
    broken: (src) => {
        const sb = fresh(src);
        try {
            sb.put(`export/supabase/functions/${FIRST_FN}`, '}}} broken(\n');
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
    restartFail: (src) => ({ restartFail: rolledBack(src, ['تعذّرت إعادةُ تشغيل حاوية الدوالّ', KEPT_AT], { env: { SHIM_RESTART_FAIL: '1' } }) }),
    cpFail: (src) => ({ cpFail: rolledBack(src, [`تعذّر نسخُ ${FIRST_FN} إلى مجلّد الدوالّ`, RESTORED], { env: { SHIM_CP_FAIL: '1' } }) }),
    badCopy: (src) => ({ badCopy: rolledBack(src, [`الملفُّ ${FIRST_FN} بعد النسخ لا يطابق المنزَّل`, RESTORED], { env: { SHIM_BAD_COPY: '1' } }) }),
    deadAfterRestart: (src) => ({ deadAfterRestart: rolledBack(src, ['حاويةُ الدوالّ لم تعد إلى العمل بعد إعادة تشغيلها', KEPT_AT], { env: { SHIM_EDGE_DIES: '1' } }) }),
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
    dbLock: (src) => {
        const sb = fresh(src);
        try {
            sb.put('state/db.locked', '1');
            const r = sb.run();
            const o = {
                lockSaysRetry: r.rc === 1 && r.out.includes(`⏳ الهجرةُ ${REAL.sqls[0]}`) && r.out.includes('أعِد الأمرَ نفسَه كما هو'),
                lockStops: r.rc === 1 && !r.out.includes('④ الهجرة 2 من') && sb.journal().length === 0 && sb.deployedIsNew(),
            };
            const r2 = sb.run();
            o.lockRerun = r2.rc === 0 && r2.out.includes(DONE_LINE(0)) && sb.journal().join(' ') === REAL.sqls.join(' ');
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
            };
        } finally { sb.done(); }
    },
};
const TITLES = {
    badSha: 'بصمةُ إيداعٍ قصيرة ⇒ تُرفض بلا تغيير', badRel: 'اسمُ إصدارٍ بلا v ⇒ يُرفض', noArgs: 'بلا وسائط ⇒ يُرفض',
    toolMissing: 'أداةٌ ناقصةٌ على الخادم (flock) ⇒ يُرفض ويسمّيها', sudoPw: 'sudo يطلب كلمةَ مرور ⇒ يُرفض',
    lockDirRefused: 'ملفُّ القفل لا يُفتح ⇒ يُرفض', lockDirNotBlamed: '… ولا يتّهم تشغيلاً آخر', busyRefused: 'تشغيلٌ آخر يمسك القفل ⇒ يُرفض بلا تغيير',
    edgeDown: 'حاويةُ الدوالّ متوقّفة ⇒ يُرفض', dbDown: 'حاويةُ القاعدة متوقّفة ⇒ يُرفض',
    dbUnreachable: 'القاعدةُ لا تُبلَغ ⇒ يُرفض', labMarker: 'قاعدةٌ تحمل وسمَ المختبر ⇒ يُرفض',
    manifestMissing: 'ملفُّ إصدارٍ غيرُ موجود ⇒ يُرفض', unknownLine: 'سطرٌ غيرُ معروف ⇒ يُرفض', fnPath: 'مسارُ دالّةٍ يخرج من مجلّده ⇒ يُرفض',
    sqlPath: 'مسارُ هجرةٍ يخرج من مجلّده ⇒ يُرفض', probeLine: 'قياسٌ بحالةٍ غير رقميّة ⇒ يُرفض', emptyManifest: 'ملفُّ إصدارٍ فارغ ⇒ يُرفض',
    fnWithoutProbe: 'دالّةٌ بلا قياس ⇒ تُرفض', newFn: 'دالّةٌ لم تُنشر من قبل ⇒ تُرفض', sqlMissing: 'هجرةٌ ليست في الإيداع ⇒ تُرفض',
    noStop: 'هجرةٌ بلا ON_ERROR_STOP ⇒ تُرفض', emptyFn: 'ملفُّ دالّةٍ وصل فارغاً ⇒ يُرفض قبل أيّ نسخ',
    shaCur: 'بصمةُ المنشور يتعذّر حسابُها ⇒ يُرفض (لا «مطابقة» بفراغين)', shaBackup: 'بصمتا النسخة والمنشور تتعذّران معاً ⇒ يُرفض', badBackup: 'نسخةٌ احتياطيّةٌ لا تطابق المنشور ⇒ يُرفض قبل الاستبدال',
    gatewayDead: 'البوّابةُ لا تُبلَغ من الخادم ⇒ يُرفض ويقول ذلك', baselineBad: 'المنشورُ الآن لا يجيب القياس ⇒ لا يُصدَّق القياسُ فلا يُنشر',
    cleanOk: 'نشرٌ نظيف: يكتمل ويقول ما استبدل وما شغّل', cleanDeployed: '… والمنشورُ صار ملفّاتِ الإيداع', cleanBackup: '… والنسخةُ المحفوظة هي ما كان منشوراً',
    cleanJournal: '… والهجراتُ كلُّها بترتيب ملفّ الإصدار', cleanOneRestart: '… وإعادةُ تشغيلٍ واحدة', cleanOrder: '… والترتيب: قياسُ المنشور ← النسخة ← قياسُ الجديد ← الهجرات',
    cleanLocalRoute: '… والقياسُ سلك الطريقَ المحلّيّ', rerunOk: 'إعادةُ الأمر: تكتمل ولا تستبدل شيئاً', rerunSkips: '… وتتخطّى كلَّ دالّةٍ منشورةٍ بالبصمة نفسِها',
    rerunNoRestart: '… ولا تُعيد تشغيلَ الحاوية', rerunPublicRoute: '… والطريقُ المحلّيُّ ميّتٌ فسُلك العامّ', rerunJournal: '… والقاعدةُ كما هي',
    brokenRestored: 'دالّةٌ جديدةٌ لا تُقلع ⇒ تُعاد السابقة وتُقاس', brokenNoSql: '… ولا تُشغَّل هجرة',
    wrongText: 'دالّةٌ تجيب بالحالة نفسِها ونصٍّ آخر ⇒ تُعاد السابقة', wrongStatus: 'دالّةٌ تجيب بالنصّ المنتظَر وحالةٍ أخرى ⇒ تُعاد السابقة',
    restartFail: 'إعادةُ تشغيل الحاوية تفشل ⇒ تُعاد الملفّاتُ ويُقال أين النسخة', cpFail: 'النسخُ يُرفض ⇒ تُعاد السابقة', badCopy: 'المنسوخُ لا يطابق المنزَّل ⇒ تُعاد السابقة',
    deadAfterRestart: 'الحاويةُ لا تعود بعد إعادة تشغيلها ⇒ تُعاد الملفّاتُ ويُقال أين النسخة',
    flakyBaseline: 'ردٌّ شاذٌّ واحدٌ قبل النشر لا يوقفه', flakyAfter: 'ردٌّ شاذٌّ واحدٌ بعد إعادة التشغيل لا يُعيد نسخةً سليمة', slowBoot: 'حاويةٌ تتأخّر في الإقلاع ⇒ تُنتظر',
    lockSaysRetry: 'القاعدةُ مقفلةٌ لحظتَها ⇒ يقول «أعِد الأمرَ نفسَه»', lockStops: '… ويقف: لا هجرةَ بعدها، والدوالُّ الجديدةُ باقية', lockRerun: '… والإعادةُ تُكمل',
    midfailStops: 'هجرةٌ في الوسط تفشل ⇒ يقف ويسمّيها وحالةَ خروجها', midfailFirstKept: '… وما قبلها ثابت', midfailThirdNotRun: '… وما بعدها لم يُشغَّل',
};
async function runScenes(src, names) {
    const out = {};
    for (const n of names) Object.assign(out, await SCENES[n](src));
    return out;
}

(async () => {
    const tool = read(TOOL);

    console.log('① ملفّاتُ الإصدار');
    const m = manifestCases(repoFiles(), tool);
    check('صيغُ السطور هنا هي صيغُ الأداة حرفاً بحرف', m.grammarIsTheTools);
    check('في المستودع ملفُّ إصدارٍ واحدٌ على الأقلّ', m.found);
    check('كلُّ ملفّ إصدار: سطورٌ تقرؤها الأداة · ملفّاتٌ موجودة · قياسٌ لكلّ دالّة · هجراتٌ بحارسَيها', m.valid, (m.problems || []).join(' · '));
    check('v17.33: الدالّتان ثمّ الهجراتُ الأربع بالترتيب المجرَّب', m.order1733);

    // 🔨 كسراتُ ① على نسخٍ في الذاكرة
    const base = repoFiles();
    const withManifest = (text) => ({ ...base, manifests: { ...base.manifests, 'v17.33.release': text } });
    const real = base.manifests['v17.33.release'];
    const mBreak = (name, from, to, mustFail, mustPass) => breakOf(name, real, from, to, (t) => manifestCases(withManifest(t), tool), mustFail, mustPass);
    const firstSql = REAL.sqls[0];
    const staticBreaks = [
        mBreak('اسمُ هجرةٍ خاطئ ⇒ يسقط ①', `sql|${firstSql}`, `sql|${firstSql.replace('.sql', '_x.sql')}`, ['valid'], ['grammarIsTheTools']),
        mBreak('سطرٌ لا تقرؤه الأداة ⇒ يسقط ①', `sql|${firstSql}`, `migration|${firstSql}`, ['valid'], ['grammarIsTheTools']),
        mBreak('دالّةٌ بلا قياس ⇒ يسقط ①', `probe|${REAL.probes[0].fn}|`, `probe|${REAL.probes[1].fn}|`, ['valid'], ['found']),
        mBreak('ترتيبٌ غيرُ المجرَّب ⇒ يسقط ①', `sql|${REAL.sqls[1]}\nsql|${REAL.sqls[2]}`, `sql|${REAL.sqls[2]}\nsql|${REAL.sqls[1]}`, ['order1733'], ['valid']),
        breakOf('الأداةُ تغيّر صيغةَ الهجرة ⇒ يسقط ①', tool, `=~ ${GRAMMAR.sql} ]]`, '=~ ^[A-Za-z0-9_.]+\\.sql$ ]]', (t) => manifestCases(base, t), ['grammarIsTheTools'], ['valid']),
    ];
    for (const b of staticBreaks) await b();

    // كسراتُ ②: المرساةُ تُفحص هنا — على كلّ منصّة — موجودةً مرّةً واحدة، فلا تتعفّن كسرةٌ بصمت حين تُعدَّل الأداة.
    const BREAKS = [
        ['بصمةُ الإيداع لا تُفحص', '[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || die', ': || die', ['args'], ['badSha', 'noArgs'], ['badRel']],
        ['اسمُ الإصدار لا يُفحص', `[[ "$REL" =~ ${GRAMMAR.rel} ]] || die`, ': || die', ['args'], ['badRel'], ['badSha']],
        ['الأدواتُ لا تُفحص', 'command -v "$tool" >/dev/null 2>&1 || die', ': || die', ['tools', 'sudo'], ['toolMissing'], ['sudoPw']],
        ['sudo لا يُفحص', 'sudo -n true 2>/dev/null || die', ': || die', ['sudo', 'tools'], ['sudoPw'], ['toolMissing']],
        ['بلا قفلِ التشغيل الواحد', 'flock -n 9 || die', ': || die', ['busy', 'lockDir'], ['busyRefused'], ['lockDirRefused']],
        ['فتحُ ملفّ القفل لا يُفحص', 'exec 9>"$HOME/.taki-release.lock" || die', 'exec 9>"$HOME/.taki-release.lock" || :', ['lockDir', 'busy'], ['lockDirRefused', 'lockDirNotBlamed'], ['busyRefused']],
        ['حاويةُ الدوالّ لا تُفحص', 'running "$FN_CT" || die', ': || die', ['containers'], ['edgeDown'], ['dbDown']],
        ['حاويةُ القاعدة لا تُفحص', 'running "$DB_CT" || die', ': || die', ['containers'], ['dbDown'], ['edgeDown']],
        ['وسمُ المختبر لا يُفحص', '[ "${DB_INFO%%|*}" != "$LAB_MARKER" ] || die', ': || die', ['database'], ['labMarker'], ['dbUnreachable']],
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
        ['الإعادةُ لا تُعيد الملفّات', 'if restore_fns && probe_all 6; then', 'if probe_all 6; then', ['broken'], ['brokenRestored'], ['brokenNoSql']],
        ['نصُّ الردّ لا يُفحص', 'if [ "$code" = "$want" ] && grep -qF -- "$needle" "$T/probe.body" 2>/dev/null; then PROBE_CODE', 'if [ "$code" = "$want" ]; then PROBE_CODE', ['wrongText', 'wrongStatus'], ['wrongText'], ['wrongStatus']],
        ['حالةُ الردّ لا تُفحص', 'if [ "$code" = "$want" ] && grep -qF', 'if grep -qF', ['wrongStatus', 'wrongText'], ['wrongStatus'], ['wrongText']],
        ['ردٌّ شاذٌّ واحدٌ يُحكم به', 'if [ "$other" -ge 3 ]; then break; fi', 'break', ['flakyBaseline', 'flakyAfter', 'slowBoot'], ['flakyBaseline', 'flakyAfter'], ['slowBoot']],
        ['محاولةٌ واحدةٌ بعد إعادة التشغيل', 'probe_all "$PROBE_TRIES" || restore_and_die', 'probe_all 1 || restore_and_die', ['slowBoot', 'flakyBaseline'], ['slowBoot'], ['flakyBaseline']],
        ['٥٠٢ لا تُنتظر', '000|502|503|504) ;;', '000|502|503|504) break ;;', ['slowBoot', 'flakyAfter'], ['slowBoot'], ['flakyAfter']],
        ['حالةُ psql تُقرأ من الأنبوب', 'rc=${PIPESTATUS[0]}', 'rc=$?', ['midfail', 'clean'], ['midfailStops', 'midfailThirdNotRun'], ['cleanOk', 'midfailFirstKept']],
        ['قفلُ القاعدة يُقال «رُفضت»', "grep -q 'canceling statement due to lock timeout'", "grep -q 'no such text'", ['dbLock'], ['lockSaysRetry'], ['lockStops', 'lockRerun']],
        ['فشلُ هجرةٍ لا يوقف', '        exit 1\n    fi\ndone', '    fi\ndone', ['midfail', 'dbLock'], ['midfailThirdNotRun', 'lockStops'], ['midfailFirstKept']],
    ];
    const once = BREAKS.filter((b) => count(tool, b[1]) !== 1).map((b) => `${b[0]} (${count(tool, b[1])})`);
    check(`كلُّ مرساةِ كسرةٍ (${BREAKS.length}) موجودةٌ في الأداة مرّةً واحدة`, once.length === 0, once.join(' · '));
    const known = new Set(Object.keys(TITLES));
    const strays = BREAKS.flatMap((b) => [...b[4], ...b[5]]).filter((k) => !known.has(k));
    check('كلُّ فحصٍ تُسمّيه كسرةٌ فحصٌ معرَّف', strays.length === 0, strays.join(' '));
    check('مرساةُ كسرة المحلّيّة اللاتينيّة موجودةٌ في الأداة مرّةً واحدة', count(tool, LATIN1_ANCHOR) === 1, String(count(tool, LATIN1_ANCHOR)));

    if (MISSING.length) {
        done = true;
        console.log(`\n⏭ ② و🔨 لم تُشغَّل: ينقص هذا الجهازَ ${MISSING.join(' · ')} (والأداةُ تعمل على خادم لينكس). شغّل هذا الاختبارَ على لينكس قبل أيّ تعديلٍ على الأداة.`);
        console.log(`${failed ? '❌' : '✅'} test-release-jeddah: ${passed} نجح · ${failed} فشل · والمشاهدُ لم تُشغَّل`);
        process.exitCode = failed ? 1 : 0;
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
    if (!lat.env) {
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
    console.log(`\n${failed ? '❌' : '✅'} test-release-jeddah: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed ? 1 : 0;
})().catch((e) => { done = true; console.error('❌ test-release-jeddah: ' + (e && e.stack || e)); process.exitCode = 1; });
