/**
 * offline.js — شاشةُ «لا يوجد اتصال» (v17.37)
 *
 * ملفٌّ مستقلٌّ لا سكربتٌ مضمَّن: سياسةُ الأمان `script-src 'self'` تحجب المضمَّنَ بلا رسالة — فكان زرُّ «إعادة
 * المحاولة» لا يفعل شيئاً، والصفحةُ لا تعود وحدها حين يعود الاتصال.
 *
 * الخدمةُ العاملة تُقدّم هذه الشاشةَ بعنوان الصفحة المطلوبة نفسِها، فإعادةُ التحميل تفتح ما أراده صاحبُها.
 */
(function () {
    'use strict';
    var english = false;
    try { english = localStorage.getItem('taki_lang') === 'en'; } catch (e) { /* تخزينٌ ممنوع: العربيّة */ }
    var say = function (ar, en) { return english ? en : ar; };

    if (english) {
        document.documentElement.lang = 'en';
        document.documentElement.dir = 'ltr';
        document.querySelectorAll('[data-en]').forEach(function (el) { el.textContent = el.getAttribute('data-en'); });
    }

    var button = document.getElementById('retry');
    var state = document.getElementById('state');
    var leaving = false;
    function reopen(message) {
        if (leaving) return;
        leaving = true;
        button.disabled = true;
        state.textContent = message;
        if (location.pathname === '/offline.html') location.replace('/');
        else location.reload();
    }
    button.addEventListener('click', function () { reopen(say('جارٍ المحاولة…', 'Trying…')); });

    // «عادت الشبكة» حدثٌ لا يأتي دائماً (شبكةٌ متّصلةٌ بلا إنترنت): يُسأل الخادمُ نفسُه ما دامت الشاشةُ أمامه.
    var asking = false;
    function ask() {
        if (asking || document.visibilityState === 'hidden') return;
        asking = true;
        fetch('/sw.js?_v=' + Date.now(), { cache: 'no-store' })
            .then(function (res) { if (res.ok) reopen(say('✅ عاد الاتصال — جارٍ الفتح…', '✅ Back online — opening…')); })
            .catch(function () { /* ما زال منقطعاً */ })
            .then(function () { asking = false; });
    }
    window.addEventListener('online', ask);
    document.addEventListener('visibilitychange', ask);
    setTimeout(ask, 1000);   // انقطاعُ لحظة (تبديلُ شبكة) لا ينتظر الدورةَ الأولى
    setInterval(ask, 5000);
})();
