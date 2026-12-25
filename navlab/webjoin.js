/* لكلّ لقطةٍ آخرُ قياسٍ وصل قبلها من صيغتها. */
const fs = require('fs');
const [ui, web] = process.argv.slice(2).map((f) => fs.readFileSync(f, 'utf8'));
const got = [...web.matchAll(/^TAKI_WEB (\S+) (\d+) (\{.*\})$/gm)].map((m) => ({ v: m[1], t: +m[2], d: m[3] }));
console.log('TAKI_JOIN قياسات', got.length);
// تسلسلُ الأيقونة: كلُّ تغيّرٍ بوقته من أوّله، مختصراً
const icon = got.filter((g) => /"st":true/.test(g.d)); let was = '';
for (const g of icon.slice(0, 400)) {
    const d = JSON.parse(g.d), t = d.fix !== undefined ? `علاجٌ من ${d.fix}` : `h=${d.in[1]} ch=${d.ch} vv=${d.vv} y=${d.sy} env=${d.env} nav=${d.nav} hdr=${d.hdr}`;
    if (t === was) continue; was = t; console.log(`TAKI_LINE ${g.v} +${g.t - icon[0].t} ${t}`);
}
const seen = new Set();
for (const m of ui.matchAll(/TAKI_UI SHOT (W\d)-(\S+) (\d+)/g)) {
    const key = m[1] + m[2]; if (seen.has(key)) continue; seen.add(key);
    const last = got.filter((g) => g.v === m[1] && g.t <= +m[3] + 400 && !/"fix"/.test(g.d)).pop();
    console.log(`TAKI_JOIN ${m[1]} ${m[2]} ${last ? `${+m[3] - last.t}ms ${last.d}` : '-'}`);
}
