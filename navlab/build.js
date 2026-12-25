const { execSync } = require('child_process'); const fs = require('fs'); const path = require('path'); const ROOT = process.cwd();
const steps = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts.build.split(/&&|;/).map((s) => s.trim()).filter((s) => s && !/lint|typecheck|npm test/.test(s));
execSync(steps.join(' && '), { cwd: ROOT, stdio: 'inherit', env: { ...process.env, PATH: path.join(ROOT, 'node_modules', '.bin') + path.delimiter + process.env.PATH } });
