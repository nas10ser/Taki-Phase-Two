/**
 * turnstile-bridge.js — منطقُ جسرِ التحقّق (v17.06)
 * ═══════════════════════════════════════════════════════════════════════════
 * ملفٌّ مستقلٌّ لا سكربتٌ مضمّن: سياسةُ الأمان `script-src 'self'` بلا
 * `'unsafe-inline'`، فالمضمّنُ يُحجب **صامتاً**. (نفسُ درس حارس الإقلاع.)
 *
 * العقد مع التطبيق (رسائلُ `postMessage`):
 *   ← { taki: 'turnstile', ok: true,  token }   رمزٌ جاهزٌ للاستعمال مرّةً واحدة
 *   ← { taki: 'turnstile', ok: false, code }    تعذّر — ومعه رمزُ Cloudflare
 *   → { taki: 'turnstile-reset' }               يطلب التطبيقُ رمزاً جديداً
 *                                               (الرمزُ يُستهلك مرّةً واحدة)
 */
(function () {
    'use strict';
    var SITE_KEY = '0x4AAAAAAEHE5xdLn_Bn5wIN';
    var wid = null;

    function send(msg) {
        msg.taki = 'turnstile';
        try { if (window.parent && window.parent !== window) window.parent.postMessage(msg, '*'); } catch (e) { /* لا أب */ }
    }
    function fail(code) {
        var el = document.getElementById('err');
        el.style.display = 'block';
        el.textContent = 'تعذّر التحقّق من أنك لست روبوتاً (' + code + ').';
        send({ ok: false, code: String(code) });
    }

    function mount() {
        if (!window.turnstile) { fail('script'); return; }
        try {
            wid = window.turnstile.render('#box', {
                sitekey: SITE_KEY,
                callback: function (token) { document.getElementById('err').style.display = 'none'; send({ ok: true, token: token }); },
                'expired-callback': function () { send({ ok: false, code: 'expired' }); },
                'timeout-callback': function () { send({ ok: false, code: 'timeout' }); },
                'error-callback': function (code) { fail(code || 'error'); }
            });
        } catch (e) { fail('render'); }
    }

    window.addEventListener('message', function (ev) {
        var d = ev && ev.data;
        if (!d || d.taki !== 'turnstile-reset') return;
        try { if (wid !== null && window.turnstile) window.turnstile.reset(wid); } catch (e) { /* تُتجاهل */ }
    });

    // 🪤 ولا يُنتظر `onload=` في عنوان السكربت: لو تعذّر جلبُ سكربت Cloudflare
    //    (شبكةٌ أو حجب) لم يُنادَ شيءٌ أبداً، فيبقى التطبيق بلا جوابٍ ولا سبب.
    //    هنا: مهلةٌ صريحةٌ تُبلّغ الفشلَ باسمه.
    var s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true; s.defer = true;
    s.onload = mount;
    s.onerror = function () { fail('script'); };
    document.head.appendChild(s);
    setTimeout(function () { if (wid === null) send({ ok: false, code: 'slow' }); }, 12000);
})();
