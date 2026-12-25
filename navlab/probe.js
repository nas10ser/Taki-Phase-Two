/* global window, document, getComputedStyle, requestAnimationFrame */
(function () {
    'use strict';
    try {
        window.localStorage.setItem('taki_initialized_v8', 'true');
        if (!window.localStorage.getItem('taki_home_city')) window.localStorage.setItem('taki_home_city', JSON.stringify({ cityId: 'riyadh', regionId: 'riyadh' }));
    } catch (e) { /* تخزينٌ مقفل */ }
    var r1 = function (v) { return Math.round(parseFloat(v) * 10) / 10; };
    var box, env, seen = { min: 1e9, max: -1e9, vv: 0 };
    function rect(e) { var r = e.getBoundingClientRect(); return [r1(r.top), r1(r.bottom)]; }
    function read() {
        var o = {}, vv = window.visualViewport, nav = document.querySelector('.bottom-nav'), h = document.querySelector('.premium-bar'), b = document.getElementById('taki-band');
        o.p = window.location.pathname; o.in = [window.innerWidth, window.innerHeight]; o.ch = document.documentElement.clientHeight;
        o.vv = vv ? [r1(vv.height), r1(vv.offsetTop), r1(vv.pageTop), r1(vv.scale)] : null; o.sy = r1(window.scrollY);
        var s = getComputedStyle(env); o.env = [r1(s.paddingTop), r1(s.paddingBottom)];
        if (nav) o.nav = rect(nav).concat(r1(getComputedStyle(nav).paddingBottom));
        if (h) o.hdr = rect(h).concat(r1(getComputedStyle(h).paddingTop));
        if (b) o.band = [r1(b.getBoundingClientRect().height), getComputedStyle(b).backgroundColor];
        o.seen = [r1(seen.min), r1(seen.max), r1(seen.vv)];
        return o;
    }
    function start() {
        env = document.createElement('div');
        env.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
        box = document.createElement('div'); box.setAttribute('role', 'img');
        box.style.cssText = 'position:fixed;top:60px;left:2px;width:3px;height:3px;z-index:2147483646;background:#f0f;pointer-events:none';
        var pr = document.createElement('button'); pr.setAttribute('aria-label', 'NAVPRINT');
        pr.style.cssText = 'position:fixed;top:60px;right:0;width:26px;height:26px;z-index:2147483646;background:#f0f;border:0';
        pr.onclick = function () { var P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Printer; if (P && P.printWebView) P.printWebView({ name: 'lab' }).catch(function () {}); else pr.style.background = '#000'; };
        document.body.appendChild(env); document.body.appendChild(box); document.body.appendChild(pr);
        window.setInterval(function () {
            if (!box.isConnected) { document.body.appendChild(env); document.body.appendChild(box); document.body.appendChild(pr); }
            box.setAttribute('aria-label', 'NAVPROBE ' + JSON.stringify(read()));
        }, 250);
        (function loop() { var nav = document.querySelector('.bottom-nav'); if (nav) { var t = nav.getBoundingClientRect().top; seen.min = Math.min(seen.min, t); seen.max = Math.max(seen.max, t); } if (window.visualViewport) seen.vv = Math.max(seen.vv, window.visualViewport.offsetTop); requestAnimationFrame(loop); })();
    }
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
})();
