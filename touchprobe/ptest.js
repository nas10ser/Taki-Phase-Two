/* يشغّل خطواتِ `npm test` (كما هي في package.json) في مسالكَ متوازية، وكلُّ خطوةٍ عمليّةٌ بناتجها في ملفّ.
   يخرج بـ1 إن سقطت خطوة. الاستعمال: node ptest.js [المسالك] [--root=مجلّد] */
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const root = (process.argv.find((a) => a.startsWith('--root=')) || '--root=/home/user/taki-phase-two').slice(7);
const lanes = Number(process.argv[2]) || os.cpus().length;
const steps = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts.test.split(' && ');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptest-')); const t0 = Date.now(); const done = []; let i = 0;
process.exitCode = 1;
function next() {
  if (i >= steps.length) return;
  const n = i++; const f = path.join(dir, `${n}.txt`); const out = fs.openSync(f, 'w'); const t = Date.now();
  const c = spawn('bash', ['-c', steps[n]], { cwd: root, stdio: ['ignore', out, out], env: { ...process.env, PATH: `${root}/node_modules/.bin:${process.env.PATH}` } });
  c.on('close', (rc, sig) => {
    fs.closeSync(out); done.push({ n, rc: sig || rc, ms: Date.now() - t, f });
    if (rc !== 0) console.log(`✗ [${n + 1}] ${steps[n]} (${sig || rc})\n${fs.readFileSync(f, 'utf8').split('\n').slice(-25).join('\n')}`);
    next();
    if (done.length === steps.length) {
      const bad = done.filter((d) => d.rc !== 0).length;
      console.log(`${bad ? '❌' : '✅'} ${done.length}/${steps.length} خطوة · سقط ${bad} · ${Math.round((Date.now() - t0) / 1000)} ث في ${lanes} مسالك`);
      console.log('الأبطأ: ' + done.sort((a, b) => b.ms - a.ms).slice(0, 6).map((d) => `${steps[d.n].replace('node scripts/', '')} ${Math.round(d.ms / 1000)}ث`).join(' · '));
      process.exitCode = bad ? 1 : 0;
    }
  });
}
for (let k = 0; k < lanes; k++) next();
