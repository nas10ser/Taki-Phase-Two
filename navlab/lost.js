(function () {
if (window.__lost || window.navigator.standalone !== true) return; window.__lost = 1;
var real = window.scrollTo.bind(window);
window.scrollTo = function () { new window.Image().src = '/__probe?d=' + encodeURIComponent(JSON.stringify({ st: true, fix: window.scrollY })); return real.apply(null, arguments); };
var exports = {}, require = function () { return { isNative: function () { return false; } }; };
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.watchLostViewport = exports.lostBelow = void 0;
const capacitor_1 = require("../native/capacitor");
const STRIP = { 812: 50, 844: 47, 926: 47, 852: 59, 932: 59, 874: 62, 956: 62 };
const TALLEST = 68;
const HOME_BUTTON = 20;
const lostBelow = (f) => {
    var _a;
    if (!f.standalone || f.top > 0)
        return 0;
    if (f.pageH < f.screenH - 1 || f.pageW < f.screenW - 1 || f.pageW > f.pageH)
        return 0;
    return (_a = STRIP[Math.round(f.screenH)]) !== null && _a !== void 0 ? _a : (f.bottom > 0 ? TALLEST : HOME_BUTTON);
};
exports.lostBelow = lostBelow;
const px = (v) => parseFloat(v) || 0;
const REST_MS = 120;
const TRIES = 3;
const watchLostViewport = () => {
    if ((0, capacitor_1.isNative)() || navigator.standalone !== true)
        return;
    const probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:fixed;top:0;bottom:0;left:0;width:0;visibility:hidden;pointer-events:none;'
        + 'padding-top:var(--taki-safe-top);padding-bottom:env(safe-area-inset-bottom,0px)';
    document.body.appendChild(probe);
    let timer = 0, held = false, tries = 0, sunk = 0;
    const measure = () => {
        const edge = getComputedStyle(probe);
        const top = px(edge.paddingTop);
        const lost = (0, exports.lostBelow)({
            standalone: true, screenW: window.screen.width, screenH: window.screen.height,
            pageW: window.innerWidth, pageH: probe.getBoundingClientRect().height,
            top, bottom: px(edge.paddingBottom),
        });
        document.documentElement.style.setProperty('--taki-lost', `${Math.max(lost, sunk)}px`);
        return top;
    };
    const settle = () => {
        if (held)
            return;
        const above = Math.max(0, -window.scrollY);
        if (above > 0 && tries < TRIES && measure() > 0) {
            tries += 1;
            window.scrollTo(0, 0);
            later();
            return;
        }
        sunk = above;
        measure();
    };
    const later = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(settle, REST_MS);
    };
    const touch = (e) => {
        held = e.touches.length > 0;
        tries = 0;
        later();
    };
    const look = () => {
        measure();
        tries = 0;
        later();
    };
    look();
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(look);
    watch === null || watch === void 0 ? void 0 : watch.observe(probe);
    watch === null || watch === void 0 ? void 0 : watch.observe(document.body);
    for (const name of ['resize', 'orientationchange', 'pageshow', 'load'])
        window.addEventListener(name, look);
    document.addEventListener('visibilitychange', look);
    window.addEventListener('scroll', later, { passive: true });
    for (const name of ['touchstart', 'touchend', 'touchcancel'])
        window.addEventListener(name, touch, { passive: true, capture: true });
};
exports.watchLostViewport = watchLostViewport;

if (document.body) exports.watchLostViewport(); else document.addEventListener('DOMContentLoaded', exports.watchLostViewport);
})();
