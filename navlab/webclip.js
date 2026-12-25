/* خادمٌ محلّيٌّ لصيغ أيقونة الشاشة الرئيسية: كلُّ منفذٍ صيغةٌ، والمسبارُ يرسل قياسَه إليه فيُطبع سطراً. */
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };
const style = (to) => (h) => h.replace(/(<meta name="?apple-mobile-web-app-status-bar-style"? content="?)[a-z-]+("?)/, (m, a, b) => a + to + b);
const VARIANTS = {
    8101: { name: 'W1', edit: (h) => h },
    8102: { name: 'W2', edit: style('default') },
    8103: { name: 'W3', edit: (h) => h.replace(/,\s*viewport-fit=cover/, '') },
};
const probe = `(${function () {
    var env, last = '', n = 0;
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
            var t = read(); n += 1; if (t === last && n % 40) return; last = t;
            new window.Image().src = '/__probe?d=' + encodeURIComponent(t) + '&n=' + n;
        }, 250);
    });
}})();`;
for (const [port, v] of Object.entries(VARIANTS)) {
    http.createServer((req, res) => {
        const u = new URL(req.url, 'http://x');
        if (u.pathname === '/__probe') { console.log(`TAKI_WEB ${v.name} ${Date.now()} ${u.searchParams.get('d')}`); res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' }); res.end(); return; }
        if (u.pathname === '/__probe.js') { res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); res.end(probe); return; }
        if (u.pathname === '/sw.js') { res.writeHead(404); res.end(); return; }
        let f = path.join(root, path.normalize(decodeURIComponent(u.pathname)));
        if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.extname(u.pathname) ? '' : path.join(root, 'index.html');
        if (!f) { res.writeHead(404); res.end(); return; }
        const ext = path.extname(f); let body = fs.readFileSync(f);
        if (ext === '.html') {
            let h = v.edit(body.toString('utf8'));
            h = h.replace(/(<meta name="?apple-mobile-web-app-title"? content="?)[^">]+("?)/, (m, a, b) => a + v.name + b);
            h = h.replace(/<head(?: [^>]*)?>|(?=<meta )/, (m) => `${m}<script src="/__probe.js"></script>`);
            if (!h.includes('/__probe.js') || !h.includes(v.name)) { console.log(`TAKI_WEB ${v.name} لم يُحقن`); }
            body = Buffer.from(h);
        }
        if (ext === '.webmanifest' || ext === '.json') body = Buffer.from(body.toString('utf8').replace(/"(short_name|name)"\s*:\s*"[^"]*"/g, (m, k) => `"${k}":"${v.name}"`));
        res.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(body);
    }).listen(Number(port), () => console.log(`TAKI_WEB ${v.name} يسمع ${port}`));
}
