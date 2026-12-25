const fs = require('fs'); const path = require('path'); const pub = process.argv[2]; const f = path.join(pub, 'index.html');
fs.copyFileSync(path.join(__dirname, 'probe.js'), path.join(pub, 'navprobe.js')); const s = fs.readFileSync(f, 'utf8');
const tag = '<script src="/navprobe.js"></script>'; fs.writeFileSync(f, s.includes('</body>') ? s.replace('</body>', () => tag + '</body>') : s.trimEnd() + '\n' + tag + '\n');
if (!fs.readFileSync(f, 'utf8').includes(tag)) process.exit(1); console.log('حُقن');
