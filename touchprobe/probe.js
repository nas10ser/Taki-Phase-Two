/**
 * مسبارُ اللمس: يكتب على الصفحة ما فعلته آخرُ لمسة، فيقرؤه اختبارُ المحاكي (TouchFeelTests.m)
 *
 * يحقنه `serve.js` في ما يخدمه وحده، فلا يصل الموقعَ ولا التطبيق. وكلُّ مستمعٍ هنا سالبٌ (`passive`): مسبارٌ يمنع
 * المتصفّحَ من شيءٍ يقيس نفسَه.
 *   moved   أقصى ما تحرّكه شريطُ التصنيفات منذ وُضع الإصبع
 *   circle  ظهرت دائرةُ التحديث أثناء اللمسة
 *   refresh كم مرّةً حُدّثت الصفحة منذ فُتحت
 */
(function () {
    'use strict';
    var told = {}, tell = function (what) { if (told[what]) return; told[what] = 1; try { new Image().src = '/touch-log?' + encodeURIComponent(what); } catch (e) { /* لا يُسقط القياس */ } };
    window.addEventListener('error', function (e) { tell('خطأ: ' + (e.message || (e.target && (e.target.src || e.target.href)) || '؟')); }, true);
    window.addEventListener('unhandledrejection', function (e) { tell('وعدٌ مرفوض: ' + String((e.reason && e.reason.message) || e.reason)); });
    document.addEventListener('DOMContentLoaded', function () { tell('قُرئت الصفحة'); });
    window.addEventListener('load', function () { tell('اكتملت ملفّاتُها'); });
    // زائرٌ سبق أن اختار مدينته: نافذةُ «وين مدينتك؟» تغطّي الشريطَ عن الإصبع (وأوّلُ فتحةٍ تمسح الذاكرة: `INIT_KEY` في index.tsx)
    try { localStorage.setItem('taki_initialized_v8', 'true'); localStorage.setItem('taki_home_city', '{"regionId":"riyadh","cityId":"riyadh_city"}'); } catch (e) { /* تصفّحٌ خاصّ */ }
    var s = { n: 0, moved: 0, circle: 0, refresh: 0, from: 0, busy: false }, strip = null, mark, board;
    var asked = 0;
    var look = function () {
        if (strip && strip.isConnected) return strip;
        // البحثُ يمرّ على كلّ عنصرٍ بأنماطه: مرّتين في الثانية لا مع كلّ إطار، فالمحاكي بطيء
        if (Date.now() - asked < 500) return null;
        asked = Date.now();
        var all = document.querySelectorAll('body *');
        for (var i = 0; i < all.length; i++) {
            var e = all[i];
            if (e.scrollWidth <= e.clientWidth + 60 || e.clientHeight > 150 || e.clientHeight < 20 || !/auto|scroll/.test(getComputedStyle(e).overflowX)) continue;
            var top = e.getBoundingClientRect().top;
            if (top > 40 && top < innerHeight - 180) { strip = e; tell('ظهر الشريط'); return e; }
        }
        return null;
    };
    // النسخةُ القديمةُ ترسم دائرتَها بأنماطٍ مكتوبةٍ في العنصر، والجديدةُ بصنف `taki-pull`
    var shown = function () {
        var now = document.querySelector('.taki-pull');
        if (now) return Number(getComputedStyle(now).opacity) > 0.02;
        return !!document.querySelector('[aria-hidden][style*="translateX(-50%)"]');
    };
    var spins = function () { return !!document.querySelector('.taki-pull.is-refreshing, [style*="taki-ptr-spin"]'); };
    var tick = function () {
        var e = look();
        if (e) s.moved = Math.max(s.moved, Math.abs(Math.round(e.scrollLeft - s.from)));
        if (shown()) s.circle = 1;
        var b = spins(); if (b && !s.busy) s.refresh++; s.busy = b;
        requestAnimationFrame(tick);
    };
    var write = function () {
        var e = look(), r = e && e.getBoundingClientRect();
        if (r) { mark.style.top = r.top + 'px'; mark.style.height = r.height + 'px'; mark.setAttribute('aria-label', 'TAKI_STRIP'); }
        board.textContent = 'TAKI_TOUCH n=' + s.n + ' moved=' + s.moved + ' circle=' + s.circle + ' refresh=' + s.refresh + ' y=' + Math.round(scrollY) + ' left=' + (e ? Math.round(e.scrollLeft) : '-');
    };
    var start = function () {
        mark = document.createElement('div'); mark.setAttribute('role', 'img');
        mark.style.cssText = 'position:fixed;left:0;right:0;pointer-events:none;z-index:99999';
        board = document.createElement('div');
        board.style.cssText = 'position:fixed;left:0;top:45%;font:10px/12px monospace;color:#000;background:#ff0;pointer-events:none;z-index:99999;direction:ltr';
        document.body.appendChild(mark); document.body.appendChild(board);
        addEventListener('touchstart', function () { var e = look(); s.n++; s.moved = 0; s.circle = 0; s.from = e ? e.scrollLeft : 0; }, { capture: true, passive: true });
        requestAnimationFrame(tick); setInterval(write, 120);
    };
    if (document.body) start(); else addEventListener('DOMContentLoaded', start);
})();
