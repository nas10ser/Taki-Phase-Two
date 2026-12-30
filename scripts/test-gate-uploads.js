#!/usr/bin/env node
/**
 * بوّابةُ الخادم: طريقٌ واحدٌ لرفع الملفّات، وحجمٌ للطلب الواحد (v17.52).
 * ══════════════════════════════════════════════════════════════════════════════
 * يُشغَّل السكربتُ نفسُه (`supabase/ops/gate-uploads.sh`) على خادمٍ وهميٍّ في مجلّدٍ مؤقّت: `sudo` و`docker` و`caddy` و`curl`
 * بدائلُ صغيرة. وبديلُ `docker` كالحقيقيّ: لا يعرف إلّا الحاويتين باسميهما، ولا يُوصل ما يُكتب إليه إلّا بـ`-i`، وما يُطلب
 * داخل الحاوية يُنفَّذ بنصّه. و«المحمَّلُ» في البوّابة نسخةٌ من ملفّ الإعداد عند آخر تحميلٍ نجح، ومنها يجيب بديلُ `curl`.
 *  ① يضيف الكتلةَ فيصير ملفُّ الخادم هو ملفَّ المستودع حرفاً بحرف، في مكانه نفسِه، ويترك نسخةً ممّا قبله.
 *  ② وإعادتُه لا تغيّر شيئاً، وتشغيلٌ انقطع بين الكتابة والتحميل يُكمله التشغيلُ التالي.
 *  ③ وما لا يعرفه يقف عنده قبل أن يكتب: إعدادٌ مختلف · ملفٌّ غيرُ ما في الحاوية · إعدادٌ لا تقبله البوّابة · نسخةٌ لم تُحفظ · خادمٌ لا يجيب.
 *  ④ وما فشل بعد الكتابة يعود ويُحمَّل السابق: تحميلٌ يفشل · تحميلٌ بلا أثر · طلبٌ كبيرٌ يمرّ · شيءٌ مفتوحٌ تغيّر.
 *  ⑤ وانقطاعُ الاتّصال في منتصف التغيير لا يوقفه.
 *  ⑥ والكتلةُ في ملفّ المستودع قبل مُمرِّر الخدمات، وتغلق كلَّ طريقٍ لا نستعمله، ولا تمسّ طريقاً نستعمله.
 *  🔨 وكلُّ فحصٍ يُكسر وحده فيسقط هو.
 *
 * وقِيس معه على البرامج الحقيقيّة (Caddy 2.10.2 · Kong 3.9.3 · خدمةُ التخزين 1.60.4) قبل النشر؛ وهذا الاختبارُ يحفظ ما قِيس.
 */
'use strict';
process.exitCode = 1;
require('./lib/linuxOnly')('بوّابةُ الخادم');

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { makeBreakOf } = require('./lib/breakOf');

const ROOT = path.join(__dirname, '..');
const SCRIPT = fs.readFileSync(path.join(ROOT, 'supabase/ops/gate-uploads.sh'), 'utf8');
const CADDY = fs.readFileSync(path.join(ROOT, 'supabase/ops/caddy/Caddyfile'), 'utf8');
const DIR = '/opt/taki/supabase/volumes/proxy/caddy';

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) { pass += 1; console.log('  ✓ ' + name); } else { fail += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); } };
const breakOf = makeBreakOf(check);

const blockOf = (sh) => (/<<'CADDY'\n([\s\S]*?)\nCADDY\n/.exec(sh) || [])[1] || '';
const BLOCK = blockOf(SCRIPT);
const BEFORE = CADDY.replace(BLOCK + '\n\n', '');

const FAKES = {
    sudo: `#!/usr/bin/env bash
[ "$1" = "-n" ] && shift
[ -f "$FAKE/ask-password" ] && exit 1
[ -f "$FAKE/no-backup" ] && [ "$1 $2" = "cp -p" ] && exit 1
exec "$@"
`,
    awk: '#!/usr/bin/env bash\n[ -f "$FAKE/no-awk" ] && exec cat "${@: -1}"\nPATH="${PATH#*:}" exec awk "$@"\n',
    sleep: '#!/usr/bin/env bash\nexit 0\n',
    flock: '#!/usr/bin/env bash\n[ "$*" = "-n 9" ] && [ -e /dev/fd/9 ] && [ ! -f "$FAKE/locked" ]\n',
    docker: `#!/usr/bin/env bash
# الحاويتان: القاعدةُ تعطي أسماءَ الصور وتقارن إعدادَين، والبوّابةُ يُنفَّذ فيها ما طُلب ببرنامجها.
printf '%s\\n' "\${*%%$'\\n'*}" >> "$FAKE/calls"
known() { [ "$1" = supabase-caddy ] || [ "$1" = supabase-db ] || { echo "Error response from daemon: No such container: $1" >&2; exit 1; }; }
if [ "$1" = inspect ]; then known "\${@: -1}"; [ -f "$FAKE/stopped" ] && echo false || echo true; exit 0; fi
shift; in=/dev/null
[ "$1" = "-i" ] && { shift; in=/dev/stdin; }
known "$1"
if [ "$1" = supabase-db ]; then
  [ -f "$FAKE/db-down" ] && exit 1
  sql="\${@: -1}"; [ "$sql" = "-At" ] && sql=$(cat < "$in")
  names="^SELECT name FROM storage\\.objects WHERE bucket_id = 'deals' .* ORDER BY created_at DESC LIMIT ([0-9]+)$"
  same='^SELECT \\$taki_a\\$(.*)\\$taki_a\\$::jsonb = \\$taki_b\\$(.*)\\$taki_b\\$::jsonb;$'
  text() { local a="\${1#*\\"text\\":\\"}" b="\${1#*\\"hide\\":\\"}"; printf '%s %s' "\${a%%\\"*}" "\${b%%\\"*}"; }
  if [[ "$sql" =~ $names ]]; then head -n "\${BASH_REMATCH[1]}" "$FAKE/image"
  elif [[ "$sql" =~ $same ]]; then [ "$(text "\${BASH_REMATCH[1]}")" = "$(text "\${BASH_REMATCH[2]}")" ] && echo t || echo f
  else echo "ERROR:  syntax error" >&2; exit 3; fi
  exit 0
fi
shift
PATH="$FAKE/in-bin:$PATH" exec "$@" < "$in"
`,
    curl: `#!/usr/bin/env bash
# يجيب ممّا هو محمَّل: المغلقُ ٤٠٤ بلا جسم، والكبيرُ ٤١٣، وغيرُهما ما تردّه الخدمةُ خلف البوّابة.
url="\${@: -1}"; p="\${url#https://api.takisa.net}"; big=no; here=no
for a in "$@"; do [ "$a" = "--data-binary" ] && big=yes; [ "$a" = "api.takisa.net:443:127.0.0.1" ] && here=yes; done
[ "$here" = yes ] || exit 6
loaded=$(<"$FAKE/loaded"); gate=no; [[ "$loaded" == *$'\\n    @upload_unused path '* ]] && gate=yes
[ "$gate" = yes ] && [ -f "$FAKE/late" ] && { mv "$FAKE/late" "$FAKE/late.done"; printf '502 0'; exit 0; }
[ -f "$FAKE/still-open" ] && [ "$p" = "$(<"$FAKE/still-open")" ] && gate=no
if [ "$big" = yes ]; then
  n=$(wc -c); [ "$n" -gt 10000000 ] || { printf 'small'; exit 0; }
  if [[ "$loaded" == *$'\\n        max_size 10MB\\n'* ]] && [ ! -f "$FAKE/heavy-passes" ]; then printf 413; else printf 400; fi
  exit 0
fi
[ -f "$FAKE/down" ] && { printf '502 0'; exit 0; }
case "$p" in
  /storage/v1/upload/*|/storage/v1/s3/*|/storage/v1/object/upload/*) [ "$gate" = yes ] && printf '404 0' || printf '400 97' ;;
  /auth/v1/health) if [ "$gate" = yes ] && [ -f "$FAKE/site-breaks" ]; then printf '502 0'; else printf '401 96'; fi ;;
  /storage/v1/object/public/deals/*)
    name="\${p#/storage/v1/object/public/deals/}"
    has() { [[ $'\\n'"$(<"$FAKE/$1")"$'\\n' == *$'\\n'"$name"$'\\n'* ]]; }
    if has lost; then printf '500 60'
    elif [ "$gate" = yes ] && [ -f "$FAKE/image-breaks" ]; then printf '404 0'
    elif has image; then printf '200 81234'; else printf '404 70'; fi ;;
  *) printf '400 88' ;;
esac
`,
};

/** برنامجُ البوّابة داخل حاويته: يفحص ملفّاً ويحمّل ملفّاً. وكالحقيقيّ: لا يقبل ملفّاً فارغاً. */
const CADDY_FAKE = `#!/usr/bin/env bash
as_json() { printf '{"admin":1,"hide":"%s","text":"%s"}\\n' "$1" "$(sha256sum < "$1")"; }
cmd=$1; shift; cfg=; ad=
while [ $# -gt 0 ]; do case "$1" in --config) cfg=$2; shift ;; --adapter) ad=$2; shift ;; esac; shift; done
[ "$ad" = caddyfile ] && [ -r "$cfg" ] || { echo "Error: reading config from file: open $cfg: no such file or directory" >&2; exit 1; }
[ -s "$cfg" ] || { echo "Error: adapting config using caddyfile: EOF" >&2; exit 1; }
case "$cmd" in
  validate) echo "caddy validate" >> "$FAKE/calls"; cat "$cfg" > "$FAKE/validated"; [ ! -f "$FAKE/bad-config" ] ;;
  reload)
    [ -f "$FAKE/cut" ] && kill -HUP 0
    n=$(grep -c 'caddy reload' "$FAKE/calls")
    if [ "$n" = 1 ] && [ -f "$FAKE/bad-reload" ]; then exit 1; fi
    if [ -f "$FAKE/dead-reload" ]; then exit 1; fi
    if [ "$n" = 2 ] && [ -f "$FAKE/stays" ]; then exit 0; fi
    if [ "$n" = 1 ] && [ -f "$FAKE/no-effect" ]; then exit 0; fi
    cat "$cfg" > "$FAKE/loaded" ;;
  adapt) as_json "$cfg" ;;
  *) exit 1 ;;
esac
`;
/** ما تعمل به البوّابةُ الآن: تجيب به هي (ومفاتيحُه بترتيبٍ غيرِ ترتيب المُحوِّل، وفيه مسارُ ملفّها)، وتحفظه في ملفّ. */
const RUNNING = 'printf \'{"text":"%s","admin":1,"hide":"%s"}\\n\' "$(sha256sum < "$FAKE/loaded")" "$FAKE/in/Caddyfile"\n';
const IN_BIN = {
    caddy: CADDY_FAKE,
    wget: '#!/usr/bin/env bash\n[ ! -f "$FAKE/no-wget" ] && [ "${@: -1}" = "http://127.0.0.1:2019/config/" ] || { echo "wget: error" >&2; exit 1; }\n' + RUNNING,
    cat: '#!/usr/bin/env bash\n[ "$1" = "$FAKE/autosave.json" ] || exec "$(PATH="${PATH#*:}" command -v cat)" "$@"\n[ ! -f "$FAKE/no-autosave" ] || exit 1\n' + RUNNING,
};

/** عددٌ محدودٌ من الخوادم الوهميّة معاً: كلُّ واحدٍ في مجلّدٍ يخصّه، والباقي ينتظر دورَه. */
const lanes = Math.max(2, os.cpus().length); let busy = 0; const queue = [];
const lane = async (job) => {
    if (busy >= lanes) await new Promise((go) => queue.push(go)); else busy += 1;
    try { return await job(); } finally { const next = queue.shift(); if (next) next(); else busy -= 1; }
};
/** في مجموعةِ عمليّاتٍ تخصّه: انقطاعُ الاتّصال يصل السكربتَ وكلَّ ما بدأه، ولا يصل هذا الاختبار. */
const bash = (file, env) => new Promise((done) => {
    let out = ''; const p = spawn('bash', [file], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 30000, env, detached: true });
    p.stdout.on('data', (d) => { out += d; }); p.on('close', (status) => done({ status, stdout: out }));
});

/** يشغّل السكربتَ على خادمٍ وهميّ. `flags` = ملفّاتٌ يقرؤها البدائلُ لتفشل في موضعٍ بعينه. */
const run = (sh, how) => lane(() => once(sh, how));
async function once(sh, { file = BEFORE, loaded, flags = [], inside, image = 'store/a.jpg\n', lost = '', open, again } = {}) {
    const T = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-gate-'));
    try {
        const at = (f) => path.join(T, f);
        for (const d of ['bin', 'in-bin', 'caddy', 'in', 'in-tmp', 'home', 'tmp']) fs.mkdirSync(at(d));
        for (const [n, text] of Object.entries(FAKES)) fs.writeFileSync(at('bin/' + n), text, { mode: 0o755 });
        for (const [n, text] of Object.entries(IN_BIN)) fs.writeFileSync(at('in-bin/' + n), text, { mode: 0o755 });
        fs.writeFileSync(at('caddy/Caddyfile'), file); fs.writeFileSync(at('loaded'), loaded || file);
        fs.writeFileSync(at('image'), image); fs.writeFileSync(at('lost'), lost); fs.writeFileSync(at('calls'), ''); if (open) fs.writeFileSync(at('still-open'), open);
        for (const f of flags) fs.writeFileSync(at(f), '');
        // ملفُّ الخادم مربوطٌ بالحاوية: هو نفسُه في موضعه داخلها، إلّا حين يُختبر اختلافُهما.
        if (inside) fs.writeFileSync(at('in/Caddyfile'), inside); else fs.linkSync(at('caddy/Caddyfile'), at('in/Caddyfile'));
        fs.writeFileSync(at('gate.sh'), sh.split('/tmp/taki-gate.$$').join(at('in-tmp/file.$$')).split(DIR).join(at('caddy')).split('/etc/caddy/').join(at('in/')).split('/config/caddy/autosave.json').join(at('autosave.json')));
        const ino = fs.statSync(at('caddy/Caddyfile')).ino;
        const go = () => bash(at('gate.sh'), { ...process.env, PATH: at('bin') + ':' + process.env.PATH, FAKE: T, TMPDIR: at('tmp'), HOME: at('home') });
        let r = await go(); if (again) r = await go();
        return {
            code: r.status, out: (r.stdout || '').trim(), last: (r.stdout || '').trim().split('\n').pop() || '',
            file: fs.readFileSync(at('caddy/Caddyfile'), 'utf8'), loaded: fs.readFileSync(at('loaded'), 'utf8'), same: fs.statSync(at('caddy/Caddyfile')).ino === ino,
            baks: fs.readdirSync(at('caddy')).filter((f) => f.startsWith('Caddyfile.bak-')).map((f) => fs.readFileSync(at('caddy/' + f), 'utf8')),
            reloads: (fs.readFileSync(at('calls'), 'utf8').match(/caddy reload/g) || []).length,
            checked: fs.existsSync(at('validated')) ? fs.readFileSync(at('validated'), 'utf8') : null, left: [...fs.readdirSync(at('in-tmp')), ...fs.readdirSync(at('tmp'))],
        };
    } finally { fs.rmSync(T, { recursive: true, force: true }); }
}

const DONE = '══ ✅ اكتمل ضبطُ البوّابة ══';
const refused = (r, why, file = BEFORE, loaded = file) => r.code === 1 && r.file === file && r.loaded === loaded && r.reloads === 0 && r.baks.length === 0 && r.last.startsWith('❌ ') && r.last.endsWith('لم يتغيّر شيء.') && r.last.includes(why);
const undone = (r, why) => r.code === 1 && r.file === BEFORE && r.loaded === BEFORE && r.last.includes(why) && r.last.endsWith('فأعدتُ الإعدادَ السابق، والخادمُ كما كان.');

/** تعديلٌ في الملفّ لا نعرفه، كُتب ولم يُحمَّل. */
const edited = (text) => text.replace('    handle @supabase_api {', '    @closed path /functions/v1/*\n    respond @closed 404\n\n    handle @supabase_api {');
const SHUT = ['/storage/v1/upload/resumable', '/storage/v1/upload/resumable/sign', '/storage/v1/upload/resumable/sign/gate-check', '/storage/v1/object/upload/sign/deals/gate-check', '/storage/v1/s3/deals'];

const LIVE = {
    add: async (sh) => { const r = await run(sh); return r.code === 0 && r.last === DONE && r.file === CADDY && r.loaded === CADDY; },
    checked: async (sh) => { const r = await run(sh); return r.code === 0 && r.checked === CADDY && r.left.length === 0; },
    place: async (sh) => { const r = await run(sh); return r.same && r.baks.length === 1 && r.baks[0] === BEFORE; },
    again: async (sh) => { const r = await run(sh, { again: true }); return r.code === 0 && r.last === DONE && r.file === CADDY && r.baks.length === 1 && r.reloads === 1; },
    noImage: async (sh) => { const r = await run(sh, { image: '' }); return r.code === 0 && r.out.includes('(5 من 5)\n'); },
    other: async (sh) => { const odd = BEFORE.replace('    handle @supabase_api {', '    handle @api {'); const r = await run(sh, { file: odd }); return r.code === 1 && r.file === odd && r.reloads === 0 && r.last.includes('مختلفٌ عن المعروف'); },
    inside: async (sh) => refused(await run(sh, { inside: BEFORE + '\n' }), 'غيرُ الملفّ الذي على الخادم'),
    invalid: async (sh) => refused(await run(sh, { flags: ['bad-config'] }), 'لا تقبل الإعدادَ الجديد'),
    backup: async (sh) => refused(await run(sh, { flags: ['no-backup'] }), 'حفظُ نسخة'),
    prepared: async (sh) => refused(await run(sh, { flags: ['no-awk'] }), 'تجهيزُ الإعداد'),
    down: async (sh) => refused(await run(sh, { flags: ['down'] }), 'لا يجيب الآن'),
    stopped: async (sh) => refused(await run(sh, { flags: ['stopped'] }), 'لا تعمل'),
    password: async (sh) => refused(await run(sh, { flags: ['ask-password'] }), 'كلمةَ مرور'),
    reload: async (sh) => undone(await run(sh, { flags: ['bad-reload'] }), 'لم تُحمّل'),
    effect: async (sh) => undone(await run(sh, { flags: ['no-effect'] }), 'ما زال مفتوحاً'),
    dead: async (sh) => undone(await run(sh, { flags: ['dead-reload'] }), 'لم تُحمّل'),
    stays: async (sh) => { const r = await run(sh, { flags: ['heavy-passes', 'stays'] }); return r.code === 1 && r.file === BEFORE && r.loaded === CADDY && r.last.startsWith('🔴 ') && r.last.includes('وتعذّرت إعادةُ الإعداد السابق') && !r.last.includes('كما كان'); },
    heavy: async (sh) => undone(await run(sh, { flags: ['heavy-passes'] }), 'الطلبُ الكبير لم يُردّ'),
    site: async (sh) => undone(await run(sh, { flags: ['site-breaks'] }), 'كان يردّ (401 96) وصار (502 0)'),
    written: async (sh) => { const r = await run(sh, { file: CADDY, loaded: BEFORE }); return r.code === 0 && r.last === DONE && r.file === CADDY && r.loaded === CADDY && r.checked === CADDY && r.reloads === 1 && r.baks.length === 1 && r.baks[0] === BEFORE; },
    broken: async (sh) => refused(await run(sh, { file: CADDY, loaded: BEFORE, flags: ['bad-config'] }), 'لا تقبل الإعدادَ الجديد', CADDY, BEFORE),
    unread: async (sh) => undone(await run(sh, { file: CADDY, loaded: BEFORE, flags: ['bad-reload'] }), 'لم تُحمّل'),
    half: async (sh) => refused(await run(sh, { file: CADDY, flags: ['heavy-passes'] }), 'مكتوبٌ ومحمَّلٌ والقياسُ يخالفه: الطلبُ الكبير', CADDY),
    altered: async (sh) => { const own = CADDY.replace('        max_size 10MB', '        max_size 1MB'); return refused(await run(sh, { file: own }), 'غيرُ التي في هذا الأمر', own); },
    pending: async (sh) => refused(await run(sh, { file: edited(BEFORE), loaded: BEFORE }), 'غيرِ المكتوب في ملفّها', edited(BEFORE), BEFORE),
    pendingToo: async (sh) => refused(await run(sh, { file: edited(CADDY), loaded: BEFORE }), 'غيرِ المكتوب في ملفّها', edited(CADDY), BEFORE),
    unsure: async (sh) => (await Promise.all([['db-down'], ['no-wget', 'no-autosave']].map((flags) => run(sh, { flags })))).every((r) => refused(r, 'تعذّرت مقارنة')),
    saved: async (sh) => { const r = await run(sh, { flags: ['no-wget'] }); return r.code === 0 && r.file === CADDY && r.loaded === CADDY; },
    lost: async (sh) => { const r = await run(sh, { image: 'store/z.jpg\nstore/y.jpg\nstore/a.jpg\n', lost: 'store/z.jpg\nstore/y.jpg\n' }); return r.code === 0 && r.out.includes('(6 من 6)\n'); },
    picture: async (sh) => undone(await run(sh, { flags: ['image-breaks'] }), 'object/public/deals/store/a.jpg» كان يردّ (200 81234) وصار (404 0)'),
    each: async (sh) => (await Promise.all(SHUT.map((open) => run(sh, { open })))).every((r, i) => undone(r, `${SHUT[i]}» ما زال مفتوحاً`)),
    late: async (sh) => { const r = await run(sh, { flags: ['late'] }); return r.code === 0 && r.last === DONE && r.loaded === CADDY; },
    alone: async (sh) => refused(await run(sh, { flags: ['locked'] }), 'ما زال يعمل'),
    cut: async (sh) => { const r = await run(sh, { flags: ['cut'] }); return r.code === 0 && r.file === CADDY && r.last === DONE; },
};
const only = (keys) => async (sh) => Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await LIVE[k](sh)])));

/** ملفُّ المستودع نفسُه: مواضعُ الكتلة ومساراتُها، بلا تشغيل. */
function text(caddy) {
    const code = caddy.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    const paths = ((/^ {4}@upload_unused path (.+)$/m.exec(code) || [])[1] || '').split(' ');
    const hit = (u) => paths.some((p) => (p.endsWith('*') ? u.startsWith(p.slice(0, -1)) : u === p));
    const used = [...new Set((fs.readFileSync(path.join(ROOT, 'src/services/storageService.ts'), 'utf8').match(/\/storage\/v1\/[a-z/]+/g) || []))];
    return {
        same: caddy.includes(BLOCK + '\n\n    handle @supabase_api {\n') && BLOCK.length > 200,
        before: code.indexOf('handle @upload_unused {') > 0 && code.indexOf('handle @upload_unused {') < code.indexOf('handle @supabase_api {') && /handle @upload_unused \{\s*respond 404\s*\}/.test(code),
        shut: ['/storage/v1/upload', '/storage/v1/upload/resumable', '/storage/v1/upload/resumable/sign/x', '/storage/v1/s3', '/storage/v1/s3/deals/x', '/storage/v1/object/upload/sign/deals/x'].every(hit),
        open: ['/storage/v1/object/deals/u/x.jpg', '/storage/v1/object/public/deals/u/upload/x.jpg', '/storage/v1/object/sign/chat/u/x.jpg', '/storage/v1/object/list/deals', '/storage/v1/object/authenticated/chat/u/x', '/storage/v1/render/image/public/deals/x', ...used].every((u) => !hit(u)),
        mine: paths.length >= 5 && paths.every((p) => p.startsWith('/storage/v1/')),
        size: /^ {4}@sized not path \/realtime\/v1\/\*\n {4}request_body @sized \{\n {8}max_size 10MB\n {4}\}$/m.test(code),
    };
}

const NAMES = {
    add: 'يضيف الكتلةَ ويحمّلها، وملفُّ الخادم هو ملفُّ المستودع حرفاً بحرف',
    place: 'والكتابةُ في الملفّ نفسِه، ونسخةٌ ممّا قبله باقية',
    again: 'وإعادتُه لا تغيّر شيئاً ولا تحمّل شيئاً',
    noImage: 'ومتجرٌ بلا صورٍ بعد: يُقاس ما سواها',
    other: 'إعدادٌ مختلفٌ على الخادم: يقف قبل الكتابة',
    inside: 'ملفٌّ غيرُ الذي تراه الحاوية: يقف قبل الكتابة',
    invalid: 'إعدادٌ لا تقبله البوّابة: لا يُكتب',
    down: 'خادمٌ لا يجيب: لا يُقاس عليه تغيير',
    stopped: 'حاويةٌ متوقّفة: يقف',
    password: 'وsudo يطلب كلمة: يقف',
    reload: 'تحميلٌ يفشل: يعود السابق',
    effect: 'تحميلٌ بلا أثر: يعود السابق',
    dead: 'ولا يُحمَّل شيءٌ إطلاقاً: البوّابةُ على السابق، ويُقال ذلك',
    stays: 'وإعادةٌ بلا أثر: لا يقول «كما كان»',
    heavy: 'طلبٌ كبيرٌ ما زال يمرّ: يعود السابق',
    site: 'شيءٌ يستعمله الموقعُ تغيّر جوابُه: يعود السابق',
    checked: 'والذي فُحص داخل الحاوية هو الذي كُتب، ولا يبقى فيها ملفٌّ من الفحص',
    backup: 'ونسخةٌ لا تُحفظ: لا يُكتب شيء',
    prepared: 'وإعدادٌ لم يتجهّز: لا يُكتب شيء',
    written: 'كتلةٌ مكتوبةٌ لم تُحمَّل: يفحصها ويحمّلها، ولا يكتب شيئاً',
    broken: 'ومكتوبٌ لا تقبله البوّابة: لا يُحمَّل',
    unread: 'ومكتوبٌ تعذّر تحميلُه: يعود ما قبله',
    half: 'ومحمَّلٌ يخالفه القياس: لا يدّعي نجاحاً ولا يغيّر شيئاً',
    altered: 'كتلةٌ بالاسم نفسِه ونصٍّ آخر: يقف ولا يقول «اكتمل»',
    pending: 'تعديلٌ كُتب في الملفّ ولم يُحمَّل: لا يُحمَّل مع كتلتنا',
    pendingToo: 'وكذلك إن كانت كتلتُنا فيه',
    unsure: 'وتعذّرت المقارنة: يقف قبل الكتابة',
    saved: 'وبوّابةٌ لا يُسأل عنوانُها الداخليّ: يُقرأ ما حفظته في ملفّها',
    lost: 'صورةٌ ضاع ملفُّها لا توقفه: يُسأل عن التي بعدها',
    picture: 'وصورُ العروض تغيّر جوابُها: يعود السابق',
    each: 'وطريقٌ واحدٌ من المغلقة بقي مفتوحاً، أيّاً كان: يعود السابق',
    late: 'وتعثّرٌ عابرٌ بعد التحميل ليس فشلاً',
    alone: 'وتشغيلٌ ثانٍ مع الأوّل: يقف',
    cut: 'واتّصالٌ ينقطع في منتصف التغيير لا يوقفه',
};
const TEXT = {
    same: 'الكتلةُ في السكربت هي التي في ملفّ المستودع، وموضعُها قبل مُمرِّر الخدمات',
    before: 'وتُقرأ قبله، وتردّ ٤٠٤',
    shut: 'وتغلق كلَّ طريق رفعٍ لا نستعمله',
    open: 'ولا تمسّ طريقاً يستعمله الموقع',
    mine: 'ولا تتجاوز طرقَ الملفّات إلى الدخول والبيانات والدوالّ',
    size: 'وحجمُ الطلب محدود، عدا الاتّصال الحيّ',
};

(async () => {
    console.log('🚪 بوّابةُ الخادم — رفعُ الملفّات وحجمُ الطلب');
    check('السكربتُ مجموعةٌ واحدة تُقرأ كاملةً، وآخرُها خروج', /\nset -u\n\n\{\n[\s\S]*\ndone_\n\}\n$/.test(SCRIPT) && /\ndone_\(\) \{[\s\S]*?\n {4}exit 0\n\}\n/.test(SCRIPT));
    check('والمستودعُ قبل الكتلة هو ما على الخادم اليوم', BEFORE !== CADDY && !BEFORE.includes('@upload_unused') && BEFORE.split('\n').filter((l) => l === '    handle @supabase_api {').length === 1);
    const live = await only(Object.keys(LIVE))(SCRIPT); for (const k of Object.keys(NAMES)) check(NAMES[k], live[k] === true);
    const now = text(CADDY); for (const k of Object.keys(TEXT)) check(TEXT[k], now[k] === true);

    console.log('\n🔨 كسرات');
    const seen = new Set();
    const sh = (name, from, to, must, keep = []) => { must.forEach((k) => seen.add(k)); return breakOf(name, SCRIPT, from, to, only([...must, ...keep]), must, keep); };
    const tx = (name, from, to, must, keep = []) => { must.forEach((k) => seen.add(k)); return breakOf(name, CADDY, from, to, text, must, keep); };
    await Promise.all([
        sh('السكربتُ يكتب كتلةً أخرى', '        respond 404\n    }\n\n    # وللطلب', '        respond 403\n    }\n\n    # وللطلب', ['add']),
        sh('الملفُّ يُستبدل بغيره', 'sudo -n cp "$T/new" "$FILE"', 'sudo -n cp "$T/new" "$FILE.x" && sudo -n mv "$FILE.x" "$FILE"', ['add', 'place'], ['invalid']),
        sh('لا يعرف ما أضافه من قبل', 'if grep -qF -- "$MARK" "$T/old"; then', 'if false; then', ['again'], ['add']),
        sh('الصورةُ شرط', '# طلبٌ أكبرُ من الحدّ المكتوب', '[ "${#OPEN[@]}" = 6 ] || die "لا صورة."\n# طلبٌ أكبرُ من الحدّ المكتوب', ['noImage'], ['add', 'lost']),
        sh('أحدثُ صورةٍ وحدها', 'ORDER BY created_at DESC LIMIT 5', 'ORDER BY created_at DESC LIMIT 1', ['lost'], ['add', 'picture']),
        sh('والصورةُ تُقاس ولو لم تُجب', '"200 "*) OPEN+=', '*) OPEN+=', ['lost'], ['add', 'picture']),
        sh('وصورُ مستودعٍ آخر', "WHERE bucket_id = 'deals'", "WHERE bucket_id = 'chat'", ['lost', 'picture'], ['add', 'noImage']),
        sh('وعنوانُ الصورة غيرُ الذي يستعمله الموقع', 'case "$(ask "GET /storage/v1/object/public/deals/$name")" in', 'case "$(ask "GET /storage/v1/object/public/$name")" in', ['lost', 'picture'], ['add', 'noImage']),
        sh('يسأل الموقعَ لا هذا الخادم', ' --resolve "$API_HOST:443:127.0.0.1" "https://$API_HOST${1#* }"', ' "https://$API_HOST${1#* }"', ['add']),
        sh('القياسُ مرّةٌ واحدة', 'for n in 1 2 3 4 5; do', 'for n in 1; do', ['late'], ['add', 'effect']),
        sh('طريقٌ مغلقٌ لا يُسأل عنه', ' "GET /storage/v1/s3/deals")', ')', ['each'], ['add', 'effect']),
        sh('كتلةٌ بنصٍّ آخر تُعدّ كتلتَنا (كما كانت)', '[[ "$old" == *"$BLOCK"* ]] || die', '[ 1 = 1 ] || die', ['altered'], ['add', 'again', 'written']),
        sh('لا يقارن ما تعمل به البوّابةُ بالمكتوب (كما كان)', 'case "$(runs "$T/was")" in', 'case t in', ['pending', 'pendingToo', 'unsure'], ['add', 'written']),
        sh('ويقارن نصّاً بنصّ', '| sudo -n docker exec -i "$DB_CT" psql -U supabase_admin -d postgres -At 2>/dev/null\n}', '> /dev/null; [ "$now" = "$text" ] && echo t || echo f\n}', ['add', 'written']),
        sh('ومسارُ المؤقّت يبقى في المقارنة', ' | sed "s#$f#$0#g"; rm -f', '; rm -f', ['add', 'written']),
        sh('ومقارنةٌ تعذّرت تُعدّ مطابقة', '    t) ;;\n', '    t | "") ;;\n', ['unsure'], ['add', 'pending']),
        sh('ولا يقرأ ما حفظته في ملفّها', ' || cat /config/caddy/autosave.json', '', ['saved'], ['add']),
        sh('وما عاد لا يُقارَن بما كان', 'load; [ "$(runs "$T/was")" = "t" ]; }; then say "❌ $* فأعدتُ', 'load; [ "$(runs "$T/new")" = "t" ]; }; then say "❌ $* فأعدتُ', ['heavy', 'site'], ['add']),
        sh('وما قبل الكتلة هو المكتوب', 'printf \'%s\\n\' "${old/"$BLOCK$gap"/}" > "$T/was"', 'cp "$T/old" "$T/was"', ['written', 'unread'], ['add', 'again', 'half']),
        sh('ومحمَّلٌ يخالفه القياسُ يُعاد تحميلُه', '[ "$(runs "$T/old")" != "t" ] || die', '[ 1 = 1 ] || die', ['half'], ['add', 'written', 'again']),
        sh('تشغيلان معاً', 'flock -n 9 || die', 'flock -n 9 || true', ['alone'], ['add']),
        sh('لا يسأل عن موضع الكتلة', '[ "$(grep -cxF -- "$ANCHOR" "$T/old")" = "1" ] || die', '[ 1 = 1 ] || die', ['other'], ['add']),
        sh('لا يقارن بما في الحاوية', '[ "$(sha256sum < "$T/old")" = "$(sha256sum < "$T/inside")" ] || die', '[ 1 = 1 ] || die', ['inside'], ['add']),
        sh('لا يفحص الإعدادَ قبل كتابته', 'valid "$T/new" || die', 'valid "$T/new" || true', ['invalid', 'broken'], ['add']),
        sh('الفحصُ لا يصله الملفّ', 'sudo -n docker exec -i "$CT" sh -c', 'sudo -n docker exec "$CT" sh -c', ['add', 'checked', 'written']),
        sh('يفحص الملفَّ السابق', 'valid "$T/new" || die', 'valid "$T/old" || die', ['checked'], ['add', 'invalid']),
        sh('الفحصُ بلا البرنامج', '&& caddy validate --config "$f" --adapter caddyfile;', ';', ['checked', 'invalid', 'broken'], ['add']),
        sh('الفحصُ يقول نعم دائماً', 'rm -f "$f"; exit $r', 'rm -f "$f"; exit 0', ['invalid', 'broken'], ['add', 'checked']),
        sh('ملفُّ الفحص يبقى في الحاوية', 'r=$?; rm -f "$f"; exit $r', 'r=$?; exit $r', ['checked'], ['add', 'invalid']),
        sh('يحمّل ملفّاً آخر', 'caddy reload --config "$INSIDE"', 'caddy reload --config /etc/caddy/other', ['add', 'written'], ['invalid']),
        sh('اسمُ حاويةٍ آخر', 'CT=supabase-caddy\n', 'CT=caddy\n', ['add', 'place']),
        sh('نسخةٌ لم تُحفظ ولا يُسأل عنها', 'sudo -n cp "$T/was" "$BAK" || die', 'sudo -n cp "$T/was" "$BAK" || true', ['backup'], ['add']),
        sh('والنسخةُ ممّا كُتب لا ممّا تعمل به البوّابة', ' && sudo -n cp "$T/was" "$BAK" || die', ' || die', ['written', 'unread'], ['add', 'backup']),
        sh('لا يسأل: هل أُضيفت الكتلة؟', '[ "$(grep -cF -- "$MARK" "$T/new")" = "2" ] || die', '[ 1 = 1 ] || die', ['prepared'], ['add']),
        sh('ملفُّ العمل المؤقّت يبقى على الخادم', "trap 'rm -rf \"$T\"' EXIT", ':', ['checked'], ['add']),
        sh('لا يقيس قبل التغيير', 'case "$a" in 000*|5*) die', 'case "$a" in nothing) die', ['down'], ['add']),
        sh('لا يسأل عن الحاوية', '[ "$(sudo -n docker inspect -f \'{{.State.Running}}\' "$CT" 2>/dev/null)" = "true" ] || die', '[ 1 = 1 ] || die', ['stopped'], ['add']),
        sh('لا يسأل عن sudo', 'sudo -n true 2>/dev/null || die', 'true || die', ['password'], ['add']),
        sh('تحميلٌ يفشل ولا يُرى', 'load || back "لم تُحمّل', 'load || true "لم تُحمّل', ['reload', 'unread'], ['add']),
        sh('لا يقيس بعد التغيير', 'settled || back', 'true || back', ['effect', 'heavy', 'site', 'picture', 'each'], ['add']),
        sh('ولا يقيس ما وجده مكتوباً', 'if settled; then done_; fi', 'if true; then done_; fi', ['written', 'half'], ['add', 'again']),
        sh('لا يقيس المغلق', '[ "$a" = "404 0" ] || {', '[ -n "$a" ] || {', ['effect'], ['add', 'site']),
        sh('لا يقيس الطلبَ الكبير', '[ "$a" = "413" ] || {', '[ -n "$a" ] || {', ['heavy', 'half'], ['add', 'effect']),
        sh('لا يقيس المفتوح', '[ "$a" = "${BEFORE[$i]}" ] || {', '[ -n "$a" ] || {', ['site'], ['add', 'heavy']),
        sh('يعود الملفُّ ولا يُحمَّل', '{ load; [ "$(runs "$T/was")" = "t" ]; }; then', 'true; then', ['heavy', 'site', 'stays'], ['add', 'dead']),
        sh('يُحمَّل ولا يعود الملفّ', 'if sudo -n cp "$BAK" "$FILE" && {', 'if {', ['reload', 'effect'], ['add']),
        sh('والحكمُ لنجاح التحميل لا لما تعمل به', '{ load; [ "$(runs "$T/was")" = "t" ]; }; then', '{ load; }; then', ['dead', 'stays'], ['add', 'reload', 'heavy']),
        sh('وتحميلٌ رُفض يُعدّ تعذّراً ولو بقي السابق', '{ load; [ "$(runs "$T/was")" = "t" ]; }; then', 'load && [ "$(runs "$T/was")" = "t" ]; then', ['dead'], ['add', 'reload', 'stays']),
        sh('انقطاعُ الاتّصال يوقفه', "trap '' HUP INT TERM PIPE\nBAK=", ':\nBAK=', ['cut'], ['add']),
        tx('الكتلةُ في الملفّ غيرُ التي في السكربت', '        max_size 10MB', '        max_size 100MB', ['same', 'size'], ['before', 'shut', 'open']),
        tx('مُمرِّرُ الخدمات أوّلاً', '    handle @upload_unused {', '    handle @supabase_api {\n        reverse_proxy kong:8000\n    }\n    handle @upload_unused {', ['before'], ['shut', 'open']),
        tx('طريقٌ بقي مفتوحاً', ' /storage/v1/s3/* /storage/v1/object/upload/*', ' /storage/v1/s3/*', ['shut'], ['before', 'open']),
        tx('ويغلق الدوالّ', '@upload_unused path /storage/v1/upload ', '@upload_unused path /functions/v1/* /storage/v1/upload ', ['mine'], ['before', 'shut', 'open']),
        tx('ويغلق الدخول', '@upload_unused path /storage/v1/upload ', '@upload_unused path /auth/v1/token /storage/v1/upload ', ['mine'], ['before', 'shut', 'open']),
        tx('يغلق طريقَ الموقع', '@upload_unused path /storage/v1/upload ', '@upload_unused path /storage/v1/object/* /storage/v1/upload ', ['open'], ['before', 'shut']),
    ].map((b) => b()));
    check('ولكلّ فحصٍ كسرتُه', [...Object.keys(NAMES), ...Object.keys(TEXT)].every((k) => seen.has(k)), [...Object.keys(NAMES), ...Object.keys(TEXT)].filter((k) => !seen.has(k)).join(' '));

    console.log(`\n${fail ? '❌' : '✅'} بوّابةُ الخادم: ${pass} ناجحاً · ${fail} فاشلاً`);
    process.exitCode = fail ? 1 : 0;
})();
