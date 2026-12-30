#!/usr/bin/env node
'use strict';
/**
 * test-set-otp-key.js — أمرُ رمز جوّال التاجر على خادم جدة (`supabase/ops/set-otp-key.sh`، v17.48).
 *
 * السكربتُ نفسُه بلا تعديل: جزءُ الماك في صدفة، و`ssh` بديلٌ يُشغّل جزءَ الخادم في صدفةٍ أخرى لها بيتُها وأدواتُها.
 * والخادمُ وهميٌّ في هذه العمليّة: `docker` و`curl` و`sleep` بدائلُ صغيرةٌ تسأله، والباقي أدواتُ النظام بمسارٍ مغلق.
 *   · الدالّةُ التي تجيب هي الملفُّ الذي وضعه السكربتُ على القرص، ببيئة حاويتها: مفتاحٌ ابتلع compose بعضَه يرفضه المزوّد.
 *   · والحاويةُ لا تقرأ ملفّاً ولا بيئةً إلّا حين تُنشأ أو تُعاد، وعنوانُها يتغيّر، والبوّابةُ تبقى على القديم حتى تقرأه.
 *   · وخيارٌ أو استعلامٌ لا يعرفه البديلُ خطأ، وأيُّ سطرِ خطأٍ من الصدفتين يُسقط المشهد.
 * وفي كلّ مشهد: لا مفتاحَ ولا رقمَ ولا رمزَ في ناتجٍ ولا سجلٍّ ولا سطر أمر.
 *
 * ثمّ يُكسر السكربتُ في موضعٍ واحدٍ كلَّ مرّة، فيسقط المشهدُ المقصود. ومشهدٌ وحده مع ما طبعه السكربت: `node scripts/test-set-otp-key.js install`.
 * وما لا يثبته خادمٌ وهميّ جُرّب بالسكربت نفسِه على PostgreSQL وedge-runtime و`docker compose` حقيقيّة، وبـbash 3.2 وشاشةٍ حقيقيّة.
 */
/* global AbortSignal, DOMException, Response, Request */
process.exitCode = 1;
require('./lib/linuxOnly')('أمرُ رمز جوّال التاجر');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { loadEdgeSource, compileTs } = require('./lib/edgeFn');
const { makeBreakOf } = require('./lib/breakOf');
const { otpDb } = require('./lib/merchantOtpDb');
const { readEnv, readService, config } = require('./lib/fakeCompose');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SCRIPT = read('supabase/ops/set-otp-key.sh');
const FN = 'supabase/functions/merchant-otp', MIG = 'supabase/migrations/v17_48_merchant_phone_otp.sql';
const TAKI = read('supabase/email-templates/docker-compose.taki.yml');
/** ملفُّ الخادم قبل أوّل تشغيل: نسخةُ المستودع بلا أسطر المفتاح الثلاثة. */
const TAKI_BEFORE = TAKI.split('\n').filter((l) => !/^ {6}(?:OTP_|# v17\.48 )/.test(l)).join('\n');
const SHA = crypto.createHash('sha1').update('taki').digest('hex');
const KEY = '$2y$10$FirstKey.Of/The.Test', KEY2 = '$2y$10$SecondKey.Of/The.Test', PHONE = '0559123456', CODES = ['424242', '535353', '646464'];
const SERVICE = 'service.key.of-the-test', ANON = 'anon.key.of-the-test';

let good = 0, bad = 0;
const check = (name, ok, why = '') => { if (ok) good++; else { bad++; console.log(`  ✗ ${name}${why ? ` — ${why}` : ''}`); } };

const found = (t) => (process.env.PATH || '').split(':').map((d) => path.join(d, t)).filter((f) => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } });
const which = (t) => found(t)[0];
const TOOLS = ['awk', 'cat', 'chmod', 'chown', 'cp', 'cut', 'date', 'env', 'flock', 'grep', 'head', 'mkdir', 'mktemp', 'mv', 'rm', 'sed', 'seq', 'sort', 'stty', 'tail', 'tee', 'test', 'tr', 'true', 'wc'];
const BASH = process.env.TAKI_BASH || which('bash');   // `TAKI_BASH`: جزءُ الماك بـbash 3.2

// ── بدائلُ الأوامر: صدفةٌ صغيرةٌ تُمرّر ما وصلها إلى هذه العمليّة وتُعيد جوابَها ──
const LAB = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-otp-test-'));
process.on('exit', () => fs.rmSync(LAB, { recursive: true, force: true }));
const ASK = (body) => `exec 3<> "/dev/tcp/127.0.0.1/$PORT" || exit 99
printf '%s\\0' "$BOX" "$tool" "$#" "$@" "$in" >&3
IFS=' ' read -r rc n <&3
while [ "$n" -gt 0 ]; do IFS= read -r l <&3; printf '%s\\n' "$l" >&2; n=$((n - 1)); done
${body}`;
const FAKE = `in=''
case "$tool $* " in 'docker exec -i '* | 'curl '*' -K - '*) IFS= read -r -d '' in ;; esac
${ASK(`IFS= read -r -d '' out <&3
printf %s "$out"
exit "$rc"`)}`;
const shims = {
    server: {
        fake: `tool=\${0##*/}\n${FAKE}`,
        sudo: `[ "$1" = -n ] || exit 97\nshift\nprintf '%s\\n' "$*" >> "$HOME/../argv"\n[ "$1" = docker ] || exec "$@"\ntool=docker; shift\n${FAKE}`,
        mktemp: `[ "$2" != /tmp/taki-otp.XXXXXX ] || set -- -d "$HOME/../tmp/taki-otp.XXXXXX"\nexec ${which('mktemp')} "$@"`,
        flock: `[ "$1 $2" = '-w 10' ] || exit 96\nshift 2\nexec ${which('flock')} -w 0.2 "$@"`,
    },
    mac: {
        fake: `tool=\${0##*/}\nin=''\n${ASK('exit "$rc"')}`,
        // `LOSE`: سطرٌ من الخادم يصل اسمُه بلا قيمته (وقع على خادم بناءٍ مزدحم)
        ssh: `tool=ssh\nin=''\n${ASK('[ "$rc" = 0 ] || exit "$rc"')}\n[ -z "\${LOSE:-}" ] || exec > >(sed "s/^@$LOSE .*/@$LOSE /")\nexec env -i HOME="$HOME/../home" PATH="${LAB}/server:${LAB}/next" BOX="$BOX" PORT="$PORT" LANG=en_US.UTF-8 ${which('bash')} -s 3>&-`,
    },
};
// أوّلُ أداةٍ في المسار قد تكون حارساً يفحص ثمّ ينادي التي بعدها (`rm` في بيئة الوكيل): تبقى أوّلاً، والتي بعدها بعدها.
const NEXT = path.join(LAB, 'next');
fs.mkdirSync(NEXT);
for (const t of TOOLS) { const after = found(t).find((f) => fs.realpathSync(f) !== fs.realpathSync(which(t))); if (after) fs.symlinkSync(after, path.join(NEXT, t)); }
/** `cmp` و`diff` على خادم جدة وليسا على خادم بناء Vercel (سقطت بهما نشرة): بديلان في كلّ بيئة، يقبلان ما يكتبه السكربتُ وحده. */
const OWN = {
    cmp: `const { readFileSync: r } = require('fs'), [s, a, b, ...more] = process.argv.slice(2);
if (s !== '-s' || !b || more.length) process.exit(2);
let same = 2;
try { same = r(a).equals(r(b)) ? 0 : 1; } catch { /* ملفٌّ غائب: ٢ كالأصل */ }
process.exit(same);`,
    diff: `const { readFileSync: r } = require('fs'), [a, b, ...more] = process.argv.slice(2);
if (!b || more.length || a[0] === '-') process.exit(2);
const [x, y] = [a, b].map((f) => r(f, 'utf8').split('\\n').slice(0, -1)), t = x.concat('').map(() => new Uint32Array(y.length + 1));
for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i][j] = x[i] === y[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
let i = 0, j = 0, out = '';
while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) { i++; j++; } else if (j >= y.length || (i < x.length && t[i + 1][j] >= t[i][j + 1])) out += '< ' + x[i++] + '\\n'; else out += '> ' + y[j++] + '\\n';
}
process.stdout.write(out);
process.exitCode = out ? 1 : 0;`,
};
/** وحيث يوجد الأصلُ يُقارَن البديلُ به: لا يكون أرحمَ منه. */
const ownLikeReal = () => {
    const files = ['a\nb\nc\n', 'a\nb\nc\n', 'a\nc\n', 'a\nb\nX: 1\nY: 2\nc\n', 'a\nB\nc\n', ''].map((text, n) => { const f = path.join(LAB, `own-${n}`); fs.writeFileSync(f, text); return f; });
    const ask = (tool, args) => { const { status, stdout } = spawnSync(tool, args, { encoding: 'utf8' }); return `${status} ${stdout.split('\n').filter((l) => /^[<>]/.test(l)).join('|')}`; };
    return files.concat(path.join(LAB, 'own-none')).every((b) => ask(which('cmp'), ['-s', files[0], b]) === ask(path.join(LAB, 'server/cmp'), ['-s', files[0], b]))
        && files.every((b) => ask(which('diff'), [files[0], b]) === ask(path.join(LAB, 'server/diff'), [files[0], b]));
};
for (const [side, list] of Object.entries(shims)) {
    const dir = path.join(LAB, side);
    fs.mkdirSync(dir);
    for (const [name, body] of Object.entries(OWN)) fs.writeFileSync(path.join(dir, name), `#!${process.execPath}\n${body}\n`, { mode: 0o755 });
    for (const t of TOOLS) if (!list[t] && which(t)) fs.symlinkSync(which(t), path.join(dir, t));
    for (const [name, body] of Object.entries(list)) fs.writeFileSync(path.join(dir, name), `#!${which('bash')}\n${body}\n`, { mode: 0o755 });
    for (const t of side === 'server' ? ['docker', 'curl', 'sleep'] : ['sleep']) fs.symlinkSync('fake', path.join(dir, t));
}

const boxes = new Map();
const server = net.createServer((sock) => {
    let got = '';
    sock.setEncoding('utf8');
    sock.on('error', () => {});
    sock.on('data', async (d) => {
        got += d;
        const f = got.split('\0');
        if (f.length < 4 || f.length < Number(f[2]) + 5) return;
        got = '';
        const box = boxes.get(f[0]), a = f.slice(3, 3 + Number(f[2]));
        let r;
        try { r = await box.answer(f[1], a, f[3 + a.length]); } catch (e) { box.wrong.push(`${f[1]} ${a.join(' ').slice(0, 160)} ⇐ ${e.message}`); r = { rc: 1, err: e.message }; }
        const err = r.err ? r.err.split('\n') : [];
        sock.end(`${r.rc || 0} ${err.length}\n${err.map((l) => `${l}\n`).join('')}${r.out ?? ''}`);
    });
});

/** خادمٌ وماكٌ لمشهدٍ واحد. `ready`: ما بعد تشغيلٍ ناجح (الدالّةُ والقاعدةُ والمفتاحُ والتحقّقُ يعمل). */
class Box {
    constructor(script, { ready = false, on = ready, ...faults } = {}) {
        this.id = String(boxes.size + 1);
        boxes.set(this.id, this);
        this.dir = path.join(LAB, `box${this.id}`);
        this.wd = path.join(this.dir, 'opt');
        this.fns = path.join(this.wd, 'volumes/functions');
        for (const d of ['mac/.ssh', 'mac/tmp', 'home', 'tmp', 'opt/volumes/functions/phone-login']) fs.mkdirSync(path.join(this.dir, d), { recursive: true });
        const put = (f, text, mode = 0o644) => { fs.mkdirSync(path.dirname(path.join(this.dir, f)), { recursive: true }); fs.writeFileSync(path.join(this.dir, f), text, { mode }); };
        put('mac/.ssh/taki_jeddah2', 'k', 0o600);
        put('mac/run.sh', script);
        put('opt/volumes/functions/phone-login/index.ts', '// جارة');
        put('opt/docker-compose.yml', 'services:\n  functions:\n    image: supabase/edge-runtime:v1.74.0\n    environment:\n      SUPABASE_URL: http://kong:8000\n      SUPABASE_ANON_KEY: ${ANON_KEY}\n      SUPABASE_SERVICE_ROLE_KEY: ${SERVICE_ROLE_KEY}\n      SUPABASE_DB_URL: postgresql://postgres:${POSTGRES_PASSWORD}@db:5432/postgres\n      VERIFY_JWT: "false"\n  rest:\n    image: postgrest\n');
        put('opt/docker-compose.taki.yml', ready ? TAKI : TAKI_BEFORE);
        // آخرُ سطرٍ بلا نهاية سطر: ما يُضاف بعده لا يلتصق به
        put('opt/.env', `ANON_KEY=${ANON}\nSERVICE_ROLE_KEY=${SERVICE}\nPOSTGRES_PASSWORD='p$x&<y>'\nVAPID_PUBLIC_KEY=pub\nVAPID_PRIVATE_KEY=prv\nVAPID_SUBJECT=mailto:a@b.c\nPUSH_SHARED_SECRET='s$1'${ready ? `\nOTP_API_KEY='${KEY}'\n` : ''}`, 0o640);
        if (ready) for (const f of ['index.ts', 'helpers.ts']) put(`opt/volumes/functions/merchant-otp/${f}`, read(`${FN}/${f}`));
        Object.assign(this, { files: ['docker-compose.yml', 'docker-compose.taki.yml'].map((f) => path.join(this.wd, f)), did: [], argv: [], logs: [], wrong: [], cache: {}, ip: 7, gate: 7, migrated: ready, live: 'v99.1', valid: KEY, balance: '100', provider: 'ok', codes: [...CODES], t: Date.UTC(2026, 0, 5, 9), sent: 0, faults });
        this.db = otpDb({ now: () => ++this.t, setting: on ? { enabled: true } : undefined, serviceKey: SERVICE });
        this.fn = { ...this.planned('.env'), up: true };
        if (faults.sql === 'busy') this.busy = 2;
    }
    planned(env, files = this.files) { return readService('functions', files.map((f) => fs.readFileSync(f, 'utf8')), readEnv(fs.readFileSync(path.resolve(this.wd, env), 'utf8'))); }
    /** ما يجب ألّا يتغيّر: ملفّاتُ المشروع وصلاحيّاتُها، والحاويةُ، والإعداد. */
    snap() {
        const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((e) => { const f = path.join(d, e.name); return e.isDirectory() ? [f, ...walk(f)] : [`${f} ${fs.statSync(f).mode.toString(8)} ${crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex')}`]; });
        return JSON.stringify([walk(this.wd), this.fn.environment, this.migrated, this.on()]);
    }
    on() { return this.db.setting?.enabled === true; }
    file(f) { return fs.readFileSync(path.join(this.wd, f), 'utf8'); }

    async answer(tool, a, input) {
        this.argv.push(`${tool} ${a.join(' ')}`);
        if (tool === 'sleep') { this.t += Number(a[0]) * 1000; this.slept = (this.slept || 0) + Number(a[0]); return {}; }
        if (tool === 'ssh') {
            const known = `-T -i ${path.join(this.dir, 'mac')}/.ssh/taki_jeddah2 -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=8 ubuntu@207.127.99.122 bash -s`;
            if (a.join(' ') !== known) throw new Error('نداءُ ssh غيرُ معروف');
            return { rc: this.faults.net === 'down' ? 255 : 0 };
        }
        return tool === 'docker' ? this.docker(a, input) : this.curl(a, input);
    }

    docker(a, input) {
        const c = a.join(' '), FNC = 'supabase-edge-functions';
        if (a[0] === 'inspect' && a[1] === '-f' && a[3] === FNC) {
            const says = {
                '{{.State.Running}}': String(this.fn.up), '{{.Config.Image}}': this.fn.image,
                '{{range .Config.Env}}{{println .}}{{end}}': `PATH=/usr/bin\n${Object.entries(this.fn.environment).map(([k, v]) => `${k}=${v}\n`).join('')}`,
                '{{range .NetworkSettings.Networks}}{{println .IPAddress}}{{end}}': `172.18.0.${this.ip}\n`,
                '{{index .Config.Labels "com.docker.compose.project"}}': 'supabase', '{{index .Config.Labels "com.docker.compose.project.working_dir"}}': this.wd,
                '{{index .Config.Labels "com.docker.compose.project.config_files"}}': this.files.join(','),
            };
            if (!(a[2] in says)) throw new Error('قالبٌ غيرُ معروف');
            return { out: `${says[a[2]]}\n` };
        }
        if (c.startsWith('exec -i supabase-db psql -U supabase_admin -d postgres -X -q -At -v ON_ERROR_STOP=1 ')) return a[a.length - 2] === '-c' && a[a.length - 1].length > 5 ? this.sql(a[a.length - 1]) : this.migrate(a, input);
        if (c === 'exec supabase-kong kong reload') { this.did.push('reload'); if (this.faults.gate !== 'stuck' && this.faults.gate !== 'dead') this.gate = this.ip; return {}; }
        if (c === 'restart supabase-kong') { this.did.push('restart kong'); if (this.faults.gate !== 'dead') this.gate = this.ip; return { out: 'supabase-kong\n' }; }
        if (c === `restart ${FNC}`) { this.did.push('restart fn'); this.cache = {}; return { out: `${FNC}\n` }; }
        if (c === `logs --since 2m ${FNC}`) return { err: this.logs.join('\n') };
        if (a[0] === 'compose') return this.compose(a.slice(1));
        throw new Error('أمرُ docker غيرُ معروف');
    }

    compose(a) {
        const files = [];
        let env = '.env', i = 0;
        for (; ['-p', '--project-directory', '-f', '--env-file'].includes(a[i]); i += 2) {
            if (a[i] === '-f') files.push(a[i + 1]); else if (a[i] === '--env-file') env = a[i + 1]; else if (a[i + 1] !== (a[i] === '-p' ? 'supabase' : this.wd)) throw new Error('مشروعٌ آخر');
        }
        const want = this.planned(env, files), verb = a.slice(i).join(' ');
        if (verb === 'config') return { out: config('functions', want, 'yaml') };
        if (verb === 'config --format json') return { out: config('functions', want, 'json') };
        if (verb !== 'up -d --no-deps functions') throw new Error('أمرُ compose غيرُ معروف');
        if (JSON.stringify([want.environment, want.image]) !== JSON.stringify([this.fn.environment, this.fn.image])) {
            this.did.push(`recreate${this.on() ? ' while on' : ''}`);
            this.fn = { ...want, up: true };
            Object.assign(this, { ip: this.ip + 1, cache: {}, logs: [] });
        }
        return { err: ' Container supabase-edge-functions  Started' };
    }

    sql(q) {
        const is = (...parts) => parts.every((p) => q.includes(p));
        if (is("obj_description('public'::regnamespace, 'pg_namespace')", "current_setting('server_version')")) return { out: `${this.faults.sql === 'lab' ? 'TAKI_LAB_TOKYO_MARKER_v1382' : '-'}|17.6\n` };
        if (/^SELECT CASE WHEN EXISTS \(SELECT 1 FROM public\.platform_settings WHERE key = 'merchant_phone_otp' AND value -> 'enabled' = 'true'::jsonb\) THEN 'on' ELSE 'off' END$/.test(q)) return { out: `${this.on() ? 'on' : 'off'}\n` };
        const sw = /^INSERT INTO public\.platform_settings AS p \(key, value, description\)\s+VALUES \('merchant_phone_otp', '\{"enabled": (true|false)\}', '[^']+'\)\s+ON CONFLICT \(key\) DO UPDATE SET value = CASE jsonb_typeof\(p\.value\) WHEN 'object' THEN p\.value ELSE '\{\}'::jsonb END \|\| excluded\.value, updated_at = now\(\)\s+RETURNING value -> 'enabled' = '\1'::jsonb$/.exec(q);
        if (sw) { this.db.setting = { ...this.db.setting, enabled: sw[1] === 'true' }; this.did.push(sw[1] === 'true' ? 'on' : 'off'); return { out: 't\n' }; }
        if (is('to_regprocedure', 'merchant_otp_reserve(uuid,text,text,text,text,text,boolean)', 'merchant_otp_verify(uuid,text,text,text,boolean)', 'taki_guard_merchant_phone', 'platform_settings_select', 'taki_prune_merchant_otps')) return { out: this.migrated ? 't\n' : 'f\n' };
        if (is('FROM public.merchant_phone_otps', "FILTER (WHERE delivery = 'sent')", "interval '1 day'")) return { out: `أُرسلت ${this.db.rows.length} · رُفضت 0 · بلا جواب 0\n` };
        throw new Error('استعلامٌ غيرُ معروف');
    }

    migrate(a, input) {
        if (a.slice(-2).join(' ') !== '-f -' || input !== read(MIG)) throw new Error('هجرةٌ غيرُ التي في الإصدار');
        this.did.push('migrate');
        if (this.busy > 0) { this.busy--; return { rc: 3, err: 'psql:<stdin>:47: ERROR:  canceling statement due to lock timeout' }; }
        if (this.faults.sql === 'refuse') return { rc: 3, err: 'psql:<stdin>:71: ERROR:  نصٌّ غيرُ معروف\nHINT:  لم يتغيّر شيء.' };
        if (this.faults.sql === 'cut') return { rc: 2, err: 'server closed the connection unexpectedly' };
        this.migrated = true;
        return { out: '0|الخادم|17.6\n' };
    }

    async curl(a, input) {
        const o = { headers: {} };
        const header = (h) => { const [, k, v] = /^([\w-]+): (.*)$/.exec(h); o.headers[k.toLowerCase()] = v; };
        for (let i = 0; i < a.length; i++) {
            if (a[i] === '-sS') continue;
            if (a[i] === '-fsSL') o.fail = true;
            else if (['-m', '--retry'].includes(a[i])) i++;
            else if (a[i] === '--resolve') { if (a[++i] !== 'api.takisa.net:443:127.0.0.1') throw new Error('عنوانٌ آخر'); } else if (a[i] === '-H') header(a[++i]);
            else if (['-d', '-o', '-w'].includes(a[i])) o[a[i][1]] = a[++i];
            else if (a[i] === '-K' && a[i + 1] === '-') {
                i++;
                for (const l of input.split('\n').filter(Boolean)) {
                    const [, k, raw] = /^(header|data) = "((?:[^"\\]|\\.)*)"$/.exec(l), v = raw.replace(/\\(.)/g, '$1');
                    if (k === 'header') header(v); else o.d = v;
                }
            } else if (/^https?:\/\//.test(a[i]) && !o.url) o.url = a[i];
            else throw new Error(`خيارُ curl غيرُ معروف: ${a[i]}`);
        }
        const r = await this.web(o);
        if (typeof r === 'number') return { rc: r, err: `curl: (${r})` };
        const [status, body] = [r[0], typeof r[1] === 'string' ? r[1] : JSON.stringify(r[1])];
        if (o.fail && status >= 400) return { rc: 22, err: `curl: (22) The requested URL returned error: ${status}` };
        if (o.o) { fs.writeFileSync(o.o, body); return {}; }
        return { out: body + (o.w ? o.w.replace('%{http_code}', status) : '') };
    }

    async web({ url, headers, d }) {
        const u = new URL(url), at = u.host + u.pathname;
        const file = /^raw\.githubusercontent\.com\/nas10ser\/Taki-Phase-Two\/([0-9a-f]{40})\/(.+)$/.exec(at);
        if (file) return file[1] === SHA ? [200, (this.faults.repo?.[file[2]] ?? ((t) => t))(read(file[2]))] : [404, '404: Not Found'];
        if (at === 'www.takisa.net/sw.js') return [200, `const CACHE_NAME = 'taki-cache-${this.live}';\n`];
        if (at === 'api.authentica.sa/api/v2/balance') return this.authentica('balance', headers);
        if (/^172\.18\.0\.\d+:9000\/merchant-otp$/.test(at)) return u.hostname === `172.18.0.${this.ip}` ? this.edge('merchant-otp', headers, d) : 7;
        if (at.startsWith('api.takisa.net/functions/v1/')) return this.gate === this.ip ? this.edge(at.split('/').pop(), headers, d) : [502, { message: 'An invalid response was received from the upstream server' }];
        if (at === 'api.takisa.net/rest/v1/platform_settings' && u.search === '?select=value&key=eq.merchant_phone_otp') {
            if (headers.apikey !== ANON) return [401, { message: 'Invalid API key' }];
            return [200, this.migrated && this.faults.visitor !== 'blind' && this.db.setting ? `[{"value":${JSON.stringify(this.db.setting).replace(/:/g, ': ')}}]` : '[]'];
        }
        throw new Error(`عنوانٌ غيرُ معروف: ${url}`);
    }

    authentica(at, headers, body) {
        if (this.provider === 'silent') return 28;
        if (headers['x-authorization'] !== this.valid || headers.accept !== 'application/json') return [401, { errors: [{ message: 'Unauthorized' }] }];
        if (at === 'balance') return [200, { success: true, data: { balance: this.balance }, message: 'Balance fetched successfully' }];
        if (body.method !== 'sms' || !/^\+9665\d{8}$/.test(body.phone) || !/^\d{6}$/.test(body.otp)) return [422, { success: false, message: 'The given data was invalid.' }];
        if (this.provider === 'poor') return [422, { success: false, message: `رصيدك لا يكفي للإرسال إلى ${body.phone}` }];
        this.sent++;
        return [200, { success: true, message: 'تم' }];
    }

    /** دالّةٌ في الحاوية: تُقرأ من القرص في أوّل نداءٍ وتبقى حتى تُعاد الحاوية. */
    async edge(name, headers, body) {
        const env = this.fn.environment;
        if (!this.fn.up || (this.faults.deadWith && env.OTP_API_KEY === this.faults.deadWith)) return 7;
        if (name === 'phone-login') return body === '{"action":"release-probe"}' ? [400, { ok: false, error: 'bad_action' }] : [400, {}];
        if (name !== 'merchant-otp') throw new Error(`دالّةٌ غيرُ معروفة: ${name}`);
        try {
            this.cache[name] ??= this.load(env);
        } catch (e) { return [500, { msg: `InvalidWorkerResponse: event loop error: ${e.message}` }]; }
        const res = await this.cache[name](new Request('http://fn/merchant-otp', { method: 'POST', headers: { ...headers }, body }));
        return [res.status, await res.text()];
    }

    load(env) {
        const src = (f) => fs.readFileSync(path.join(this.fns, 'merchant-otp', f), 'utf8');
        const fetchFake = async (url, init) => {
            const at = /^https:\/\/api\.authentica\.sa\/api\/v2\/([\w-]+)$/.exec(url)[1];
            const r = this.authentica(at, Object.fromEntries(Object.entries(init.headers).map(([k, v]) => [k.toLowerCase(), v])), init.body && JSON.parse(init.body));
            if (typeof r === 'number') throw new DOMException('Signal timed out.', 'TimeoutError');
            return new Response(JSON.stringify(r[1]), { status: r[0] });
        };
        const note = (...x) => this.logs.push(`[Error] ${x.map((v) => (typeof v === 'number' ? `\x1b[33m${v}\x1b[39m` : v)).join(' ')}`);
        const shared = {
            console: { log: note, error: note },
            crypto: { subtle: crypto.webcrypto.subtle, randomUUID: () => crypto.randomUUID(), getRandomValues: (b) => { b[0] = Number(this.codes.shift()); return b; } },
        };
        const helpers = {}, text = src('helpers.ts');
        new Function('exports', 'fetch', 'AbortSignal', ...Object.keys(shared), compileTs(text, 'helpers.ts'))(helpers, fetchFake, AbortSignal, ...Object.values(shared));
        const make = (...x) => { const c = this.db.createClient(...x); return this.migrated ? c : { ...c, rpc: async () => ({ data: null, error: { code: 'PGRST202' } }) }; };
        return loadEdgeSource(src('index.ts'), { env, createClient: make, fetch: fetchFake, imports: { './helpers.ts': helpers }, globals: shared, label: 'merchant-otp' });
    }

    /** يُشغّل السكربتَ كما يلصقه ناصر، وأجوبتُه في ملفٍّ بدل الشاشة. */
    run(args = [SHA], answers = []) {
        const tty = path.join(this.dir, 'answers');
        fs.writeFileSync(tty, answers.map((x) => `${x}\n`).join(''));
        const HOME = path.join(this.dir, 'mac');
        return new Promise((done) => {
            const p = spawn(BASH, [path.join(HOME, 'run.sh'), ...args], { env: { HOME, PATH: `${path.join(LAB, 'mac')}:${NEXT}`, TMPDIR: path.join(HOME, 'tmp'), BOX: this.id, PORT: String(server.address().port), LOSE: this.faults.lose || '', TAKI_TTY: tty, LANG: 'en_US.UTF-8', ...(process.env.TAKI_BASH ? { LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH || '' } : {}) }, stdio: ['ignore', 'pipe', 'pipe'] });
            let out = '', err = '';
            p.stdout.setEncoding('utf8').on('data', (x) => { out += x; });
            p.stderr.setEncoding('utf8').on('data', (x) => { err += x; });
            p.on('close', (code) => {
                if (err) this.wrong.push(`stderr: ${err.slice(0, 200)}`);
                this.out = out;
                done({ code, out, has: (...parts) => parts.every((x) => out.includes(x)) });
            });
        });
    }

    /** نظيف: لا سرَّ في ناتجٍ ولا سجلٍّ ولا سطر أمر، ولا أثرَ مؤقّتٌ باقٍ، ولا خطأَ من صدفة. */
    clean() {
        const logs = path.join(this.dir, 'home/taki-release-logs'), argv = path.join(this.dir, 'argv');
        const list = fs.existsSync(logs) ? fs.readdirSync(logs).map((f) => path.join(logs, f)) : [];
        const all = [this.out, ...this.argv, ...(fs.existsSync(argv) ? [fs.readFileSync(argv, 'utf8')] : []), ...list.map((f) => fs.readFileSync(f, 'utf8'))].join('\n');
        const leaked = [KEY, KEY2, KEY.slice(7, 20), KEY2.slice(7, 20), PHONE.slice(1), SERVICE, ANON, ...CODES].filter((s) => all.includes(s));
        const left = [...fs.readdirSync(this.wd).filter((f) => f.startsWith('.otp')), ...fs.readdirSync(path.join(this.dir, 'tmp')), ...fs.readdirSync(path.join(this.dir, 'mac/tmp'))];
        const open = list.filter((f) => (fs.statSync(f).mode & 0o077) !== 0);
        this.why = [...this.wrong, ...leaked.map((x) => `سرٌّ ظهر: ${x.slice(0, 6)}…`), ...left, ...open].join(' · ');
        return !this.why;
    }
}

const OFF = '══ ❌ لم يكتمل. التحقّقُ مطفأ، والتسجيلُ وتغييرُ الجوّال يعملان بلا رسالة ══';
const STAYS = '══ ❌ لم يكتمل. التحقّقُ من جوّال التاجر يعمل كما كان قبل هذا الأمر ══';
const envOf = (box) => box.file('.env').split('\n').filter((l) => /^OTP_API_KEY=/.test(l));
const CASES = {
    install: ['أوّلُ تشغيل: الدالّةُ والقاعدةُ والمفتاحُ ثمّ رسالةٌ واحدة، ولا يعمل إلّا بعد رمزها', async (s) => {
        const b = new Box(s), r = await b.run([SHA], [KEY, PHONE, '111111', CODES[0]]);
        return r.code === 0 && r.has('══ ✅ اكتمل', 'الرصيد: 100', 'الرمزُ غير صحيح') && b.on() && b.sent === 1 && b.did.join() === 'migrate,recreate,reload,on' && b.fn.environment.OTP_API_KEY === KEY && b.fn.environment.PUSH_SHARED_SECRET === 's$1'
            && envOf(b).join() === `OTP_API_KEY='${KEY}'` && b.file('.env').includes("\nPUSH_SHARED_SECRET='s$1'\n") && (fs.statSync(path.join(b.wd, '.env')).mode & 0o777) === 0o640 && b.file('docker-compose.taki.yml') === TAKI
            && ['index.ts', 'helpers.ts'].every((f) => b.file(`volumes/functions/merchant-otp/${f}`) === read(`${FN}/${f}`)) && b.clean();
    }],
    again: ['وتكرارُه لا يسأل عن مفتاحٍ يعمل ولا يغيّر شيئاً', async (s) => {
        const b = new Box(s, { ready: true }), was = b.snap(), r = await b.run([SHA], ['']);
        return r.code === 0 && r.has('محفوظٌ ويعمل · الرصيد 100', '══ ✅ يعمل من قبل، ولم يتغيّر شيء ══') && !r.has('الصقه هنا') && b.snap() === was && !b.did.length && b.sent === 0 && b.clean();
    }],
    replace: ['وتبديلُ المفتاح: يُطفأ قبله ويعود بعد رمزٍ وصل بالجديد، والبوّابةُ العالقةُ على العنوان القديم يُعاد تشغيلُها', async (s) => {
        const b = new Box(s, { ready: true, gate: 'stuck' });
        b.valid = KEY2;   // القديمُ أُلغي: يُطلب الجديدُ بلا سؤال
        const r = await b.run([SHA], ['short', KEY2, '٠٥٥٩١٢٣٤٥٦', CODES[0]]);
        return r.code === 0 && r.has('يرفضه Authentica الآن', 'ليس مفتاحاً كاملاً') && b.did.join() === 'off,recreate,reload,restart kong,on' && envOf(b).join() === `OTP_API_KEY='${KEY2}'` && b.file('docker-compose.taki.yml') === TAKI && b.on() && b.clean();
    }],
    badKey: ['مفتاحٌ يرفضه المزوّد: لا يُحفظ، ولا يتغيّر على الخادم شيء', async (s) => {
        const b = new Box(s, { ready: true, on: false });
        fs.writeFileSync(path.join(b.wd, '.env'), b.file('.env').replace(/\nOTP_API_KEY=.*\n/, '\n'));
        b.fn = { ...b.planned('.env'), up: true };
        const was = b.snap(), r = await b.run([SHA], [KEY2, KEY2, KEY2]);
        return r.code === 1 && r.has('رفضه Authentica، فلم أحفظه', 'لم يصلنا مفتاحٌ مقبول', OFF) && b.snap() === was && !b.did.length && b.clean();
    }],
    drift: ['إعدادٌ عُدّل من قبل ولم يُشغَّل: لا يسري مع المفتاح، ويُسمّى', async (s) => {
        const b = new Box(s);
        fs.writeFileSync(path.join(b.wd, '.env'), b.file('.env').replace('VAPID_PUBLIC_KEY=pub', 'VAPID_PUBLIC_KEY=changed'));
        const env = b.file('.env'), r = await b.run([SHA], [KEY]);
        return r.code === 1 && r.has('عُدّل من قبل ولم يُشغَّل (VAPID_PUBLIC_KEY)', OFF) && !r.has('changed') && b.file('.env') === env && b.file('docker-compose.taki.yml') === TAKI_BEFORE && b.did.join() === 'migrate' && b.clean();
    }],
    dead: ['دالّةٌ لا تعمل بالمفتاح الجديد: يُعاد الإعدادُ والحاويةُ والتحقّقُ كما كانت', async (s) => {
        const b = new Box(s, { ready: true, deadWith: KEY2 }), was = b.snap();
        b.valid = KEY2;
        const r = await b.run([SHA], [KEY2]);
        return r.code === 1 && r.has('فأُعيد الإعدادُ كما كان والدوالُّ تجيب', STAYS, '--off') && b.snap() === was && b.did.filter((x) => x.startsWith('recreate')).length === 2 && !b.did.includes('recreate while on') && b.gate === b.ip && b.clean();
    }],
    oldSite: ['الموقعُ المنشور بلا شاشة الرمز: لا يُلمس شيء', async (s) => {
        const b = new Box(s), was = b.snap();
        b.live = 'v17.45b';
        const r = await b.run([SHA], [KEY]);
        return r.code === 1 && r.has('الموقعُ المنشور v17.45b ليس فيه شاشةُ الرمز بعد', OFF) && b.snap() === was && !b.did.length && b.clean();
    }],
    wrongCode: ['رمزٌ خطأ لا يُشغّله، ومن أغلق النافذةَ قبل الصحيح يبقى مطفأً', async (s) => {
        const b = new Box(s, { ready: true, on: false }), r = await b.run([SHA], ['', '0112345678', PHONE, '12345', '111111']);
        return r.code === 1 && r.has('ليس جوالاً سعوديّاً', 'الرمزُ ستّةُ أرقام', 'الرمزُ غير صحيح', 'أُغلقت النافذةُ قبل كتابة الرمز', OFF) && !b.on() && !b.did.length && b.sent === 1 && b.clean();
    }],
    noSms: ['المزوّدُ لا يرسل: يبقى مطفأً، ويُقال ما قاله بلا رقم', async (s) => {
        const b = new Box(s, { ready: true, on: false }), z = new Box(s, { ready: true, on: true });
        b.provider = 'poor';
        z.balance = '0';
        const [r, q] = await Promise.all([b.run([SHA], ['', PHONE]), z.run([SHA], [''])]);
        return r.code === 1 && r.has('لم يقبل Authentica الرسالة (422 رصيدك لا يكفي للإرسال إلى +############)', OFF) && !b.on() && q.code === 1 && q.has('الرصيدُ صفر', 'فلا متجرَ جديدٌ يستطيع التسجيل', STAYS) && b.clean() && z.clean();
    }],
    unknown: ['ورصيدٌ لم يصل ليس صفراً: يمضي الأمرُ ولا يقول «الرصيدُ صفر»', async (s) => {
        const b = new Box(s, { lose: 'balance' }), z = new Box(s, { ready: true, lose: 'balance' });
        const [r, q] = await Promise.all([b.run([SHA], [KEY, PHONE, CODES[0]]), z.run([SHA], [''])]);
        return r.code === 0 && r.has('══ ✅ اكتمل') && !r.has('الرصيد: \n') && !r.has('الرصيدُ صفر') && !r.has('   الرصيد') && b.on() && b.sent === 1 && q.code === 0 && q.has('محفوظٌ ويعمل\n', '══ ✅ يعمل من قبل، ولم يتغيّر شيء ══') && !q.has('الرصيد') && b.clean() && z.clean();
    }],
    wait: ['رمزٌ أُرسل قبل قليل: ينتظر دقيقتَه ويُرسل غيرَه وحده', async (s) => {
        const b = new Box(s, { ready: true, on: false });
        await b.db.rpc('merchant_otp_reserve', { p_id: crypto.randomUUID(), p_purpose: 'register', p_phone: `966${PHONE.slice(1)}`, p_hash: 'a'.repeat(64), p_ip_key: 'k'.repeat(64), p_user: null, p_trial: true });
        const r = await b.run([SHA], ['', PHONE, CODES[1]]);   // وما رُدّ أوّلاً ولّد رمزاً لم يخرج
        return r.code === 0 && r.has('يُرسل غيرُه وحده') && b.sent === 1 && b.slept >= 59 && b.on() && b.clean();
    }],
    sql: ['القاعدةُ ترفض التحديث أو ينقطع: تُرفع الدالّةُ ولا يبقى أثر', async (s) => {
        const no = new Box(s, { sql: 'refuse' }), cut = new Box(s, { sql: 'cut' }), was = no.snap();
        const [a, b] = await Promise.all([no.run([SHA], [KEY]), cut.run([SHA], [KEY])]);
        return a.code === 1 && a.has('رفضت قاعدةُ البيانات التحديث، ولم يُبقِ أثراً', 'نصٌّ غيرُ معروف', OFF) && no.snap() === was && b.has('انقطع تحديثُ قاعدة البيانات', OFF) && !fs.existsSync(path.join(cut.fns, 'merchant-otp')) && no.clean() && cut.clean();
    }],
    busy: ['وقاعدةٌ مشغولةٌ تُنتظر ويُعاد التحديثُ وحده', async (s) => {
        const b = new Box(s, { sql: 'busy' }), r = await b.run([SHA]);
        return r.has('مشغولة. أُعيد المحاولةَ وحدي', 'جهّزتُها') && b.did.join() === 'migrate,migrate,migrate' && b.migrated && b.clean();
    }],
    lab: ['ومختبرُ طوكيو يُرفض قبل أن يُلمس', async (s) => {
        const b = new Box(s, { sql: 'lab' }), was = b.snap(), r = await b.run([SHA]);
        return r.code === 1 && r.has('هذا خادمُ المختبر لا جدة') && b.snap() === was && !b.did.length && b.clean();
    }],
    deadGate: ['والبوّابةُ لا تُجيب أبداً: يُقال، والنسخةُ السابقةُ باقيةٌ ويُسمّى مكانُها', async (s) => {
        const b = new Box(s, { ready: true, gate: 'dead' });
        b.valid = KEY2;
        const r = await b.run([SHA], [KEY2]), kept = fs.readdirSync(b.wd).find((f) => f.startsWith('.otp'));
        return r.code === 1 && r.has('An invalid response was received from the upstream server', `نسختُه في ${path.join(b.wd, kept)}`, OFF) && !b.on() && fs.readFileSync(path.join(b.wd, kept, 'env'), 'utf8') === b.file('.env');
    }],
    unseen: ['شُغّل ولم يره المتصفّح: يُطفأ', async (s) => {
        const b = new Box(s, { ready: true, on: false, visitor: 'blind' }), r = await b.run([SHA], ['', PHONE, CODES[0]]);
        return r.code === 1 && r.has('شُغّل ولم يره المتصفّح، فأُعيد مطفأً', OFF) && b.did.join() === 'on,off' && !b.on() && b.clean();
    }],
    newer: ['إصدارٌ أحدثُ من الدالّة يعمل بعد تشغيله', async (s) => {
        const b = new Box(s, { ready: true, repo: { [`${FN}/index.ts`]: (t) => `${t}\n// أحدث\n` } }), r = await b.run([SHA], ['']);
        return r.code === 0 && b.did.join() === 'restart fn' && b.file('volumes/functions/merchant-otp/index.ts').endsWith('// أحدث\n') && b.clean();
    }],
    broken: ['وما لا يعمل منها يُقال سببُه ويعود ما كان قبله', async (s) => {
        const b = new Box(s, { ready: true, repo: { [`${FN}/index.ts`]: (t) => t.replace('\nDeno.serve(', '\nboom();\nDeno.serve(') } }), was = b.snap(), r = await b.run([SHA], ['']);
        return r.code === 1 && r.has('boom is not defined', 'أُعيد ما كان', STAYS) && b.did.join() === 'restart fn,restart fn' && b.snap() === was && b.clean();
    }],
    off: ['والإطفاءُ يعمل ولو توقّفت الدوالّ، وتكرارُه لا يضرّ', async (s) => {
        const b = new Box(s, { ready: true });
        b.fn.up = false;
        const files = b.file('.env'), x = await b.run(['--off']), off = !b.on(), y = await b.run(['--off']);
        return x.code === 0 && x.has('══ ✅ أُطفئ') && off && y.code === 0 && y.has('كان مطفأً أصلاً') && b.did.join() === 'off' && b.file('.env') === files && b.clean();
    }],
    status: ['و`--status` يقرأ ولا يكتب، ويقول متى لا تصل رسالة', async (s) => {
        const b = new Box(s, { ready: true }), c = new Box(s, { ready: true }), d = new Box(s), was = b.snap();
        c.valid = KEY2;
        const [x, y, z] = await Promise.all([b, c, d].map((q) => q.run(['--status'])));
        return x.code === 0 && x.has('التحقّق: يعمل', 'الدالّة: تجيب', 'مقبول · الرصيد 100') && !x.has('⚠️') && y.has('يرفضه Authentica', 'فلا متجرَ جديدٌ يستطيع التسجيل', '--off') && z.has('التحقّق: مطفأ', 'لم تُنشر بعد') && !z.has('⚠️')
            && b.snap() === was && !fs.existsSync(path.join(b.dir, 'home/taki-release-logs')) && ![b, c, d].some((q) => q.did.length) && [b, c, d].every((q) => q.clean());
    }],
    refuse: ['أمرٌ ناقصٌ أو اتّصالٌ منقطعٌ أو أمرٌ آخر يعمل: يُقال، ولا يتغيّر شيء', async (s) => {
        const a = new Box(s), b = new Box(s, { net: 'down' }), c = new Box(s), was = c.snap(), lock = path.join(c.dir, 'home/.taki-release.lock');
        const holder = spawn(which('bash'), ['-c', `exec 9> '${lock}'; ${which('flock')} 9; echo held; read -r x`], { stdio: ['pipe', 'pipe', 'inherit'] });
        await new Promise((ok) => holder.stdout.once('data', ok));
        const [x, y, z] = await Promise.all([a.run(['1234']), b.run([SHA]), c.run([SHA], [KEY])]);
        holder.stdin.end('\n');
        return x.code === 1 && x.has('الأمرُ ناقص') && !a.argv.length && y.code === 1 && y.has('تعذّر الوصولُ إلى خادم جدة') && z.code === 1 && z.has('أمرٌ آخر يعمل على الخادم الآن') && c.snap() === was && !c.did.length && [a, b, c].every((q) => q.clean());
    }],
    hidden: ['والمفتاحُ يُكتب مخفيّاً، وتعود النافذةُ كما كانت ولو أُوقف', async (s) => (s.match(/^\s*read .*\bKEY\b.*$/gm) || []).join() === "  read -rs KEY <&4 || fail 'أُغلقت النافذةُ قبل كتابة المفتاح. أعد الأمر نفسَه.'"
        && s.includes('trap \'[ -z "$TTY" ] || stty "$TTY" <&4 2>/dev/null; rm -rf "$T"\' EXIT') && s.includes("trap 'exit 130' INT TERM HUP") && /TTY=\$\(stty -g <&4/.test(s) && /^\{\nset -u$/m.test(s) && s.trimEnd().endsWith('\nexit 0\n}')],
};

const reasons = {};
const run = async (s, keys = Object.keys(CASES)) => Object.fromEntries(await Promise.all(keys.map(async (k) => {
    const first = boxes.size;
    let ok = false;
    try { ok = (await CASES[k][1](s)) === true; } catch (e) { reasons[k] = e.message; }
    if (!ok) for (const b of [...boxes.values()].slice(first)) if (b.why || b.out) reasons[k] ??= [b.why, b.out?.trim().split('\n').slice(-3).join(' ⏎ ')].filter(Boolean).join(' · ');
    return [k, ok];
})));

/** لكلّ كسرةٍ مشاهدُها: ما يسقط بها، ومشهدٌ يبقى فيُرى أن السقوطَ لها لا لأن السكربتَ فسد كلُّه. */
const BREAKS = [
    ['المفتاحُ في .env بلا علامتين', 'printf "OTP_API_KEY=\'%s\'\\n" "$KEY"', 'printf "OTP_API_KEY=%s\\n" "$KEY"', ['install'], ['lab']],
    ['المفتاحُ في سطر أمر', '"$KEY" | curl -sS -m 20 -K - -w', '"$KEY" | curl -sS -m 20 -H "X-Authorization: $KEY" -H "Accept: application/json" -w', ['badKey'], ['lab']],
    ['سطرا المفتاح في كلّ خدمة', '/^  [^ #]/ { f = ($0 ~ /^  functions:[ \\t]*$/) }', '/^  [^ #]/ { f = 1 }', ['install'], ['lab']],
    ['البوّابةُ لا تُعاد قراءتُها ولا تشغيلُها', '    gate 1 && return 0\n', '    return 0\n', ['replace'], ['lab']],
    ['يُشغَّل برمزٍ خطأ', "    wrong) say '   ⚠️ الرمزُ غير صحيح. راجع الرسالة.' ;;", '    wrong) break ;;', ['wrongCode'], ['lab']],
    ['المفتاحُ المحفوظ يُطلب من جديد', 'STATE=$SAVED;', 'STATE=ask;', ['again'], ['lab']],
    ['يبقى يعمل والمفتاحُ يُبدَّل', '    if [ "$(state)" = on ]; then was=on;', '    if false; then was=on;', ['replace'], ['lab']],
    ['مفتاحٌ مرفوضٌ يُحفظ', '      401 | 403) mark key rejected; stop \'المفتاح: رفضه Authentica، فلم أحفظه.\' ;;', '      401 | 403) ;;', ['badKey'], ['lab']],
    ['ما لم يُشغَّل يسري مع المفتاح', '    [ -z "$drift" ] || {', '    true || {', ['drift'], ['lab']],
    ['لا يُعاد الإعدادُ بعد الفشل', '    if sudo -n cp -p "$BK/env" "$WD/.env" && sudo -n cp -p "$BK/taki" "$TAKI" && up; then', '    if true; then', ['dead'], ['lab']],
    ['لا يعود التحقّقُ الذي كان يعمل', '      [ "$was" = off ] || switch true\n', '', ['dead'], ['lab']],
    ['الموقعُ القديمُ لا يُفحص', '| sort -V | head -n 1)" = "$want" ] ||', '| sort -V | head -n 1)" != "" ] ||', ['oldSite'], ['lab']],
    ['رصيدٌ صفرٌ يُعدّ يعمل', '  funded\n  say \'══ ✅ يعمل من قبل', '  say \'══ ✅ يعمل من قبل', ['noSms'], ['lab']],
    ['لا ينتظر الدقيقة', '  sleep "$w"\n', '', ['wait'], ['lab']],
    ['الدالّةُ تبقى بعد رفض القاعدة', "        3) undo_files; stop", '        3) stop', ['sql'], ['lab']],
    ['القاعدةُ المشغولةُ لا تُنتظر', '&& [ $try != 4 ] &&', '&& false &&', ['busy'], ['lab']],
    ['وسمُ المختبر لا يُفحص', "      *TAKI_LAB_TOKYO_MARKER_v1382*) stop 'هذا خادمُ المختبر لا جدة.' ;;\n", '', ['lab'], ['off']],
    ['نسخةُ الإعداد تُمحى ولم يُعَد', '    stop "الدالّةُ لم تعمل بالمفتاح الجديد، وتعذّرت', '    drop; stop "الدالّةُ لم تعمل بالمفتاح الجديد، وتعذّرت', ['deadGate'], ['lab']],
    ['ما لا يعمل من الدالّة يبقى', "    serving || { said; undo_files;", "    serving || { said;", ['broken'], ['lab']],
    ['لا يُسأل المتصفّح', `        *'"enabled":true'*'"CAPTCHA"'*) mark now on; return ;;`, '        *) mark now on; return ;;', ['unseen'], ['lab']],
    ['العاملُ القديمُ يبقى في الذاكرة', '      [ "$had" = no ] || sudo -n docker restart "$FN_CT" > /dev/null\n    fi', '    fi', ['newer'], ['lab']],
    ['الإطفاءُ يحتاج الدوالَّ', '  turn_off() {\n    begin\n', '  turn_off() {\n    begin\n    known\n', ['off'], ['status']],
    ['القراءةُ تأخذ القفلَ وتكتب سجلّاً', '    now=$(state)\n    case "$now" in', '    begin\n    now=$(state)\n    case "$now" in', ['status'], ['lab']],
    ['لا قفل', '    flock -w 10 9 ||', '    true ||', ['refuse'], ['off']],
    ['رصيدٌ لم يصل يُقرأ صفراً', "case \"$BALANCE\" in '' | *[1-9]*) ;;", 'case "$BALANCE" in *[1-9]*) ;;', ['unknown'], ['lab']],
    ['المفتاحُ يظهر وهو يُكتب', '  read -rs KEY <&4', '  read -r KEY <&4', ['hidden'], ['lab']],
];

server.listen(0, '127.0.0.1', async () => {
    const missing = ['bash', ...TOOLS].filter((t) => !which(t));
    // 🪤 نصفُ الأمر يعمل على خادم لينكس بأدواته: غيابُ واحدةٍ على جهاز أبل يُقال ولا يُسقط بناءَ التطبيق هناك (أسقطه ٣٠ ديسمبر). وعلى لينكس، حيث تعمل البوّابة، يُسقط.
    if (missing.length && process.platform !== 'linux') { console.log(`⏭ أمرُ رمز جوّال التاجر لم يُشغَّل: ينقص هذا الجهازَ ${missing.join(' · ')}. تشغّله بوّابةُ الجودة على لينكس.`); process.exit(0); }
    if (missing.length || !SCRIPT.startsWith('#!/bin/bash\n')) { console.error(`❌ أدواتٌ ناقصة: ${missing.join(' ')}`); process.exit(1); }
    if (which('cmp') && which('diff')) check('بديلا `cmp` و`diff` كالأصل', ownLikeReal());
    const only = process.argv[2];
    const now = await run(SCRIPT, only ? [only] : undefined);
    for (const k of Object.keys(now)) check(CASES[k][0], now[k], reasons[k]);
    if (only) { for (const b of boxes.values()) console.log(b.out, b.did.join(), b.wrong.join('\n')); }
    const breakOf = makeBreakOf(check), queue = only ? [] : [...BREAKS];
    await Promise.all(Array.from({ length: 2 * os.cpus().length }, async () => {
        for (let b = queue.shift(); b; b = queue.shift()) { const [name, from, to, fails, passes] = b; await breakOf(name, SCRIPT, from, to, (s) => run(s, [...fails, ...passes]), fails, passes)(); }
    }));
    const broken = new Set(BREAKS.flatMap((b) => b[3]));
    if (!only) check('وكلُّ مشهدٍ أسقطته كسرة', Object.keys(CASES).every((k) => broken.has(k)), Object.keys(CASES).filter((k) => !broken.has(k)).join(' '));
    console.log(`${bad ? '❌' : '✅'} أمرُ رمز جوّال التاجر: ${good} نجح · ${bad} فشل`);
    process.exitCode = bad ? 1 : 0;
    server.close();
});
