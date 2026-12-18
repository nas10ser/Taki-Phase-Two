/* global window, document, getComputedStyle, location */
/**
 * ios-smoke-probe.js — مسبارُ الحافّة العلويّة داخل تطبيق آيفون (v17.30)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🪤 **لا يدخل الإنتاجَ ولا حزمةَ المتجر**: يحقنه سيرُ `ios-sim-smoke.yml` وحده
 *    في نسخة المحاكي (`ios/App/App/public/`) بعد المزامنة، ولا يستورده شيء.
 *
 * يقيس من داخل WebView التطبيق نفسِه ما لا تقوله القراءة:
 *   • `env(safe-area-inset-top)`: أكبرُ من صفر ⇒ الصفحةُ تمتدّ تحت شريط الحالة
 *     (`contentInset: 'never'` + `overlaysWebView: true` من
 *     `TakiBridgeViewController`). صفرٌ ⇒ دُفعت الصفحةُ تحت الشريط فلا لوح.
 *   • `#taki-band`: موضعُه وارتفاعُه وطلاؤه، ورأسُ الصفحة تحته.
 * ويكتب النتيجةَ سطراً `TAKI_SMOKE {json}` في السجلّ (Capacitor يطبع
 * `console.log` في بناء Debug) وصندوقاً أسفل الشاشة تلتقطه الصورة.
 */
(function () {
    'use strict';
    var n = 0;
    var num = function (v) { return Math.round(parseFloat(v) * 10) / 10; };
    var cut = function (s) { return String(s || '').slice(0, 90); };

    function measure(reason) {
        var out = { n: ++n, reason: reason, path: location.pathname };
        var probe = document.createElement('div');
        probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;'
            + 'padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
        document.body.appendChild(probe);
        var ps = getComputedStyle(probe);
        out.envTop = num(ps.paddingTop);
        out.envBottom = num(ps.paddingBottom);
        probe.remove();
        out.token = getComputedStyle(document.documentElement).getPropertyValue('--taki-safe-top').trim();
        out.viewport = window.innerWidth + 'x' + window.innerHeight;
        out.screen = window.screen.width + 'x' + window.screen.height;
        out.darkClass = document.documentElement.classList.contains('dark-mode');
        out.darkMedia = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
        var band = document.getElementById('taki-band');
        if (band) {
            var r = band.getBoundingClientRect();
            var b = getComputedStyle(band);
            out.band = {
                top: num(r.top), h: num(r.height), display: b.display,
                color: b.backgroundColor, image: cut(b.backgroundImage),
                size: b.backgroundSize, pos: b.backgroundPosition,
            };
        }
        var hdr = document.querySelector('.premium-bar');
        if (hdr) {
            var hr = hdr.getBoundingClientRect();
            var hs = getComputedStyle(hdr);
            out.header = {
                top: num(hr.top), h: num(hr.height), padTop: hs.paddingTop,
                color: hs.backgroundColor, image: cut(hs.backgroundImage),
            };
        }
        return out;
    }

    function show(reason) {
        var m = measure(reason);
        console.log('TAKI_SMOKE ' + JSON.stringify(m));
        var box = document.getElementById('taki-smoke-probe') || document.createElement('pre');
        box.id = 'taki-smoke-probe';
        box.textContent = 'TAKI_SMOKE #' + m.n + ' ' + m.reason + (m.darkMedia ? ' · dark' : ' · light')
            + '\nenv top ' + m.envTop + ' · bottom ' + m.envBottom + ' · token ' + m.token
            + '\nviewport ' + m.viewport + ' · screen ' + m.screen
            + (m.band ? '\nband top ' + m.band.top + ' h ' + m.band.h + ' ' + m.band.display + ' · ' + m.band.color
                + '\n  ' + m.band.image + '\n  size ' + m.band.size + ' · pos ' + m.band.pos : '\nband: none')
            + (m.header ? '\nheader top ' + m.header.top + ' h ' + m.header.h + ' · pad ' + m.header.padTop
                + '\n  ' + m.header.image : '\nheader: none');
        box.style.cssText = 'position:fixed;left:0;right:0;bottom:0;margin:0;padding:6px 8px;'
            + 'z-index:2147483646;background:#000;color:#3f3;font:12px/1.3 Menlo,monospace;'
            + 'white-space:pre-wrap;word-break:break-all;direction:ltr;text-align:left;pointer-events:none';
        if (!box.parentNode) document.body.appendChild(box);
    }

    window.addEventListener('load', function () {
        window.setTimeout(function () { show('load'); }, 6000);
        window.setTimeout(function () { show('settled'); }, 15000);
    });
    if (window.matchMedia) {
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
            window.setTimeout(function () { show('appearance'); }, 2500);
        });
    }
})();
