#!/usr/bin/env node
/**
 * build-web.js — واجهةُ الموقع كما يبنيها `npm run build`، بلا ما شغّلته «بوّابةُ الجودة» على الإيداع نفسِه (v17.41)
 *
 * لأجهزة أبل: القياسُ على المحاكي، ورفعُ التطبيق (وشرطُه `scripts/gate-passed.js`). فالفحوصُ الثلاثة تأخذ أكثرَ وقت البناء هناك،
 * وبعضُها لأدوات لينكس، وسيرُ `ci.yml` يشغّلها كلَّها على كلّ دفعة.
 * والخطواتُ تُقرأ من `package.json` فلا تنحرف نسخةٌ ثانيةٌ منها — وإن تغيّر اسمُ واحدةٍ توقّف هنا بدل أن يُسقطها بصمت.
 */
'use strict';
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const RUN_BY_CI = ['npm run lint', 'npm run typecheck', 'npm test'];
const steps = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts.build.split('&&').map((s) => s.trim());
const gone = RUN_BY_CI.filter((s) => !steps.includes(s));
if (gone.length) { console.error(`❌ لم تعد في \`npm run build\`: ${gone.join(' · ')}`); process.exit(1); }
execSync(steps.filter((s) => !RUN_BY_CI.includes(s)).join(' && '), {
    cwd: ROOT, stdio: 'inherit',
    env: { ...process.env, PATH: path.join(ROOT, 'node_modules', '.bin') + path.delimiter + process.env.PATH },
});
