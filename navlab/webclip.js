/* خادمٌ محلّيٌّ لصيغ أيقونة الشاشة الرئيسية: كلُّ منفذٍ صيغةٌ، والمسبارُ يرسل قياسَه إليه فيُطبع سطراً. */
const http = require('http');
const SITE = process.argv[2];   // الموقعُ المنشور نفسُه: تُؤخذ ملفّاتُه كما هي، ولا يُغيَّر إلّا ما تقوله الصيغة
const kept = new Map();
async function live(p) {
    if (kept.has(p)) return kept.get(p);
    const r = await fetch(SITE + p); const e = { ok: r.ok, type: r.headers.get('content-type') || 'application/octet-stream', body: Buffer.from(await r.arrayBuffer()) };
    if (r.ok) kept.set(p, e);
    return e;
}
const style = (to) => (h) => h.replace(/(<meta name="?apple-mobile-web-app-status-bar-style"? content="?)[a-z-]+("?)/, (m, a, b) => a + to + b);
const VARIANTS = {
    8101: { name: 'W1', edit: (h) => h },
    8102: { name: 'W2', edit: style('default') },
    8103: { name: 'W3', edit: (h) => h.replace(/,\s*viewport-fit=cover/, '') },
    8104: { name: 'W4', edit: (h) => h.replace('</head>', '<script src="/__fix.js"></script></head>').replace(/<body/, '<script src="/__fix.js"></script><body') },
};
let cmd = { id: 0, what: '' }, as = 'real', last = '';
/* صفحةٌ خفيفةٌ تُرسم فوراً: رأسٌ وشريطٌ سفليٌّ ثابتان كما في الموقع، بلا أيّ ملفٍّ آخر. */
const light = (withFix) => `<!DOCTYPE html><html><head><script src="/__probe.js"></script><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="W1"><title>W1</title>
<style>:root{--taki-safe-top:env(safe-area-inset-top,0px);--taki-safe-bottom:calc(env(safe-area-inset-bottom,0px) + var(--taki-lost,0px))}
html{height:-webkit-fill-available}body{margin:0;min-height:100dvh;background:#eef;overscroll-behavior-y:none}
header{position:sticky;top:0;background:#123;color:#fff;padding:calc(20px + var(--taki-safe-top)) 16px 60px}
.bottom-nav{position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:1px solid #999;padding:6px 0 var(--taki-safe-bottom)}
.bottom-nav b{display:block;height:67px}main{height:1600px;background:linear-gradient(#eef,#9ab)}</style>${withFix ? '<script src="/__fix.js"></script>' : ''}</head>
<body><header>W1</header><main></main><nav class="bottom-nav"><b>الرئيسية</b></nav></body></html>`;
/* العلاجُ نفسُه من كود الموقع (lost.js تُبنى منه). */
const fix = require('fs').readFileSync(require('path').join(__dirname, 'lost.js'), 'utf8');
const fixes = [], busy = [];
process.on('exit', () => busy.forEach((p) => p.kill('SIGKILL')));
process.on('SIGTERM', () => process.exit(0));
const probe = `(${function () {
    var env, last = '', n = 0, done;
    try { window.localStorage.setItem('taki_initialized_v8', 'true'); window.localStorage.setItem('taki_home_city', JSON.stringify({ cityId: 'riyadh', regionId: 'riyadh' })); } catch (e) { /* مقفل */ }
    var r = function (v) { return Math.round(parseFloat(v) * 10) / 10; };
    var box = function (e) { if (!e) return null; var b = e.getBoundingClientRect(); return [r(b.top), r(b.bottom)]; };
    function read() {
        var vv = window.visualViewport, s = window.getComputedStyle(env);
        return JSON.stringify({ p: window.location.pathname, st: !!window.navigator.standalone, in: [window.innerWidth, window.innerHeight], out: window.outerHeight, scr: window.screen.height, ch: document.documentElement.clientHeight,
            vv: vv ? [r(vv.height), r(vv.offsetTop), r(vv.pageTop)] : null, sy: r(window.scrollY), sY: r(window.screenY), env: [r(s.paddingTop), r(s.paddingBottom)], nav: box(document.querySelector('.bottom-nav')), hdr: box(document.querySelector('.premium-bar')), dvh: r(s.height), lvh: r(s.width) });
    }
    window.addEventListener('load', function () {
        env = document.createElement('div');
        env.style.cssText = 'position:fixed;top:0;left:-9999px;visibility:hidden;box-sizing:content-box;height:100dvh;width:100lvh;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
        document.body.appendChild(env);
        window.setInterval(function () {
            if (!env.isConnected) document.body.appendChild(env);
            var t = read(); n += 1;
            if (n % 4 === 0) window.fetch('/__cmd').then(function (q) { return q.json(); }).then(function (c) {
                if (done === undefined) { done = c.id; return; }
                if (c.id === done) return; done = c.id;
                if (c.what === 'scroll0') window.scrollTo(0, 0);
            }).catch(function () { /* الخادمُ أُغلق */ });
            if (t === last && n % 40) return; last = t;
            new window.Image().src = '/__probe?d=' + encodeURIComponent(t) + '&n=' + n;
        }, 250);
    });
}})();`;
for (const [port, v] of Object.entries(VARIANTS)) {
    http.createServer(async (req, res) => {
        const u = new URL(req.url, 'http://x');
        if (u.pathname === '/__probe') { const d0 = u.searchParams.get('d'); if (/"st":true/.test(d0) && !/"fix"/.test(d0)) last = d0; if (/"fix":-/.test(d0)) fixes.push(JSON.parse(d0).fix); console.log(`TAKI_WEB ${v.name} ${Date.now()} ${u.searchParams.get('d')}`); res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' }); res.end(); return; }
        if (u.pathname === '/__probe.js') { res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); res.end(probe); return; }
        if (u.pathname === '/__fix.js') { res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); res.end(fix); return; }
        if (u.pathname === '/__cmd') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(cmd)); return; }
        if (u.pathname === '/__mode') {
            // إبطاءٌ مقصود: حركاتُ النظام عشرةُ أضعاف، والمعالجُ مشغول.
            const { spawn, spawnSync } = require('child_process'), key = 'com.apple.UIKit.SimulatorSlowMotionAnimationState';
            const r = spawnSync('xcrun', ['simctl', 'spawn', process.env.UDID || 'booted', 'notifyutil', '-s', key, u.searchParams.get('slow') || '0', '-p', key], { encoding: 'utf8', timeout: 30000 });
            while (busy.length) busy.pop().kill('SIGKILL');
            for (let i = 0; i < Number(u.searchParams.get('load') || 0); i++) busy.push(spawn('yes', [], { stdio: ['ignore', 'ignore', 'ignore'] }));
            res.writeHead(200); res.end(`ok ${r.status} ${busy.length}`); return;
        }
        if (u.pathname === '/__last') { res.writeHead(200); res.end(`${last || '-'} FIX ${JSON.stringify(fixes)}`); return; }
        if (u.pathname === '/__as') { as = u.searchParams.get('v'); last = ''; fixes.length = 0; res.writeHead(200); res.end('ok'); return; }
        if (u.pathname === '/__do') { cmd = { id: cmd.id + 1, what: u.searchParams.get('what') }; res.writeHead(200); res.end('ok'); return; }
        if (u.pathname === '/sw.js') { res.writeHead(404); res.end(); return; }
        if (u.pathname === '/' && as.startsWith('light')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(light(as === 'lightfix')); return; }
        const f = await live(u.pathname + u.search).catch((e) => { console.log(`TAKI_WEB ${v.name} ${u.pathname} ${e.message}`); return null; });
        if (!f || !f.ok) { res.writeHead(f ? 404 : 502); res.end(); return; }
        let body = f.body;
        if (/text\/html/.test(f.type)) {
            let h = body.toString('utf8').replace(/<meta http-equiv="?content-security-policy"?[^>]*>/i, '');
            h = v.edit(h);
            if (as === 'realfix') h = VARIANTS[8104].edit(h);
            h = h.replace(/(<meta name="?apple-mobile-web-app-title"? content="?)[^">]+("?)/, (m, a, b) => a + v.name + b);
            h = h.replace(/<head(?: [^>]*)?>|(?=<meta )/, (m) => `${m}<script src="/__probe.js"></script>`);
            if (!h.includes('/__probe.js') || !h.includes(v.name) || /upgrade-insecure/.test(h)) console.log(`TAKI_WEB ${v.name} لم يُحقن`);
            body = Buffer.from(h);
        }
        if (/manifest/.test(f.type) || /\.webmanifest$/.test(u.pathname)) body = Buffer.from(body.toString('utf8').replace(/"(short_name|name)"\s*:\s*"[^"]*"/g, (m, k) => `"${k}":"${v.name}"`));
        res.writeHead(200, { 'content-type': f.type, 'cache-control': 'no-store' }); res.end(body);
    }).listen(Number(port), () => console.log(`TAKI_WEB ${v.name} يسمع ${port}`));
}
