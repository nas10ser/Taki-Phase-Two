const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const dir = process.argv[2];
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.png'))) {
    const j = path.join(dir, f + '.jpg');
    try { execFileSync('sips', ['-Z', '760', '-s', 'format', 'jpeg', '-s', 'formatOptions', '45', path.join(dir, f), '--out', j], { stdio: 'ignore' }); } catch (e) { console.log('sips', f, e.message); continue; }
    const b = fs.readFileSync(j).toString('base64'), n = Math.ceil(b.length / 6000);
    for (let i = 0; i < n; i++) console.log(`TAKI_IMG ${f.slice(0, -4)} ${i + 1}/${n} ${b.slice(i * 6000, (i + 1) * 6000)}`);
}
