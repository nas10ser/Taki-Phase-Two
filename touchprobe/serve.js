#!/usr/bin/env node
/**
 * يخدم بناءَ الموقع على جهاز القياس ومعه مسبارُ اللمس، ولا يغيّر في البناء ملفّاً:
 *   node touchprobe/serve.js <مجلّد البناء> <المنفذ>
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const [, , dir, port] = process.argv;
const root = dir ? path.resolve(dir) : '';
if (!root || !port || !fs.existsSync(path.join(root, 'index.html'))) {
    console.error('❌ الاستعمال: node touchprobe/serve.js <مجلّدٌ فيه index.html> <المنفذ>');
    process.exit(1);
}
const TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg',
};
const probe = fs.readFileSync(path.join(__dirname, 'probe.js'));
/** ما جرى في الصفحة بثوانيه منذ أوّل طلب: يُقرأ من سجلّ الخطوة حين لا يظهر الشريط. */
let t0 = 0;
const say = (what) => { t0 = t0 || Date.now(); console.log(`${((Date.now() - t0) / 1000).toFixed(1)}ث ${what}`); };
const page = () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    if (!/<body[\s>]/i.test(html)) throw new Error('لا <body> في index.html');
    // 🪤 سفاري يطبّق upgrade-insecure-requests على 127.0.0.1 أيضاً (وكروم يستثنيه): يطلب كلَّ ملفٍّ بـhttps من خادمٍ بلا شهادة، فلا يصل
    //    إلا الصفحةُ ويبقى شعارُ البداية. والموقعُ الحيُّ كلُّه https فلا يمسّه ذلك.
    const bare = html.replace(/;?\s*upgrade-insecure-requests/g, '');
    if (/upgrade-insecure-requests/.test(bare)) throw new Error('بقيت upgrade-insecure-requests في الصفحة');
    return bare.replace(/<body([^>]*)>/i, (tag) => `${tag}<script src="/touch-probe.js"></script>`);
};

http.createServer((req, res) => {
    const at = decodeURIComponent((req.url || '/').split('?')[0]);
    const send = (code, type, body) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (at === '/touch-log') { say('الصفحة: ' + decodeURIComponent((req.url.split('?')[1] || '')).slice(0, 300)); return send(204, 'text/plain', ''); }
    if (/^\/(index\.html)?$|\.(js|css)$/.test(at)) say(at);
    if (at === '/touch-probe.js') return send(200, TYPES['.js'], probe);
    // عاملُ الخدمة يخدم صفحةً حفظها بلا المسبار
    if (at === '/sw.js') return send(404, 'text/plain', '');
    const file = path.join(root, path.normalize(at));
    if (file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile() && file !== path.join(root, 'index.html')) {
        return send(200, TYPES[path.extname(file)] || 'application/octet-stream', fs.readFileSync(file));
    }
    return path.extname(at) && at !== '/index.html' ? send(404, 'text/plain', '') : send(200, TYPES['.html'], page());
}).listen(Number(port), '127.0.0.1', () => console.log(`يخدم ${root} على ${port}`));
