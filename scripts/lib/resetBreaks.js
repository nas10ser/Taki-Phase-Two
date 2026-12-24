/**
 * resetBreaks.js — كسراتُ `test-forgot-password.js` (v17.36): كلٌّ منها تُعيد عيباً بعينه.
 *
 * [الاسم · ما يُبدَّل في المصدر (مرساةٌ فريدةٌ وإلّا رُميت) · الحالاتُ التي تُعاد · ما يسقط]. والساقطُ هو المسمّى **وحده**:
 * فحصٌ آخرُ يسقط معه يُسقط الكسرة — فالفحصُ يقول أيَّ عيبٍ عاد، لا «شيءٌ تغيّر».
 */
'use strict';

module.exports = ({ HOOK, CAP, SVC, REC, SCR, EDGE, NATIVE, WIDGET, BRIDGE, PAGE, ACC }) => [
    // ── رمزُ «لست روبوتاً» ──
    ['الرمزُ المستعمَل لا يُجدَّد (بلاغُ ناصر)', { [CAP]: [['        } finally {\n            renew();\n        }', '        } finally { /* */ }']] },
        ['minute', 'faults'], ['ومن الشاشة نفسِها مرّةً بعد مرّة', 'وكلُّ طلبٍ برمز', 'عطلٌ عندنا ⇒ يُقال إنّه عندنا', 'والمحاولةُ التالية تنجح بلا خروج']],
    ['لا يُنتظر رمزٌ لم يصل بعد', { [CAP]: [['        if (!live.current) {', '        if (false) {']] }, ['captcha'], ['ويعود يعمل من الصفحة نفسِها', 'رمزٌ متأخّرٌ يُنتظر', 'نداءان معاً قبل وصول الرمز', 'ونداءان والرمزُ حاضر']],
    ['الرمزُ يبقى حيّاً أثناء ندائه', { [CAP]: [["        live.current = '';   // قبل النداء لا بعده: نداءٌ ثانٍ أثناءه ينتظر رمزاً آخر\n", '']] }, ['captcha'], ['ونداءان والرمزُ حاضر']],
    ['رمزٌ واحدٌ يوقظ كلَّ المنتظرين', { [CAP]: [['if (next) waiting.current.shift()?.();', 'if (next) waiting.current.splice(0).forEach(w => w());']] }, ['captcha'], ['نداءان معاً قبل وصول الرمز']],
    // ── شاشةُ الرمز ──
    ['لمن أُرسل الرمز لا يعبر إعادةَ التحميل', { [REC]: [['if (t) sessionStorage.setItem(TARGET_KEY, JSON.stringify(t));\n        else ', 'if (!t) ']] },
        ['phone', 'reload', 'email'], ['الشاشةُ محفوظةٌ قبل أن يُقال شيء', 'الشاشةُ تعرف لمن أُرسل', 'والرمزُ الصحيح يُقبل', 'بعد إعادة التحميل يُطلب الرمز ويُقبل', 'خاطئٌ بنصٍّ عربيّ', 'طلبٌ ثانٍ داخل الدقيقة كما في الجوّال']],
    ['الشاشةُ تُفتح بعد الرسالة لا قبلها', { [HOOK]: [['            if (r.masked) {\n', '            await customAlert(t(...r.text));\n            if (r.masked) {\n']] }, ['phone'], ['الشاشةُ محفوظةٌ قبل أن يُقال شيء']],
    ['زرٌّ يدور خلف الرسالة', { [HOOK]: [['            setLoading(false); setSending(false);           // قبل التنبيه: لا زرَّ يدور خلف رسالة\n', '']] }, ['phone'], ['ولا زرَّ يدور خلف الرسالة']],
    ['طلبٌ لم يُرسِل يمحو الرمزَ المكتوب', { [HOOK]: [["if (!r.already) setResetCode('');", "setResetCode('');"]] }, ['minute'], ['ولا يمحو ما كُتب']],
    ['«رمزٌ جديد» يمحو كلمةَ المرور المكتوبة', { [HOOK]: [["if (!again) { setNewPw(''); setNewPw2(''); }", "setNewPw(''); setNewPw2('');"]] }, ['minute', 'resend'], ['ولا يمحو ما كُتب', 'خانةُ الرمز تُفرَّغ وكلمةُ المرور تبقى']],
    ['رمزٌ قُبل يُطلب ثانيةً بعد إعادة التحميل', { [HOOK]: [['            remember({ ...target, proven: true });\n', '']] }, ['refused'], ['ولا يُطلب رمزٌ قُبل', 'جلسةٌ انتهت ⇒ يعود إلى خطوة الرمز']],
    ['جلسةٌ انتهت لا تُعيد إلى خطوة الرمز', { [HOOK]: [["if (error.name !== 'AuthSessionMissingError') return", 'if (error) return']] }, ['refused'], ['جلسةٌ انتهت ⇒ يعود إلى خطوة الرمز', 'ومن هناك يُكمل']],
    ['نصُّ الخادم الخامّ يصل عند عطلٍ مجهول', { [ACC]: [['return unknown ? pick(unknown, en) : raw;', 'return raw;']] }, ['refused'], ['عطلٌ مجهولٌ في الحفظ بنصّنا']],
    ['صمتُ الخادم أثناء الحفظ يُقال عنه «لم يُحفظ»', { [HOOK]: [["            if (!r) return t('⏳", "            if (!r) return t(...failed);\n            if (!r) return t('⏳"]] }, ['slowSave'], ['صمتُ الخادم']],
    ['عَلَمٌ بلا جلسةٍ يُبقي شاشةً لا مخرجَ منها', { [HOOK]: [['            if (live || target) { setIdentityProven(live); return; }', '            setIdentityProven(live); return;']] }, ['flag'], ['عَلَمٌ بلا جلسةٍ']],
    ['جلسةٌ من زيارةٍ سابقة تُغني عن الرمز', { [HOOK]: [['return sent && !sent.proven ? false : null;', 'return null;']] }, ['flag'], ['ومن طلب رمزاً يُسأل عنه']],
    ['نقرتان على «نسيت» طلبان', { [HOOK]: [['        if (loading) return;\n        setLoading(true); setSending(true);', '        setLoading(true); setSending(true);']] }, ['twice'], ['نقرتان على «نسيت»', 'ونقرتان على الحفظ']],
    ['نقرتان على الحفظ حفظان', { [HOOK]: [['        if (loading) return;   // نقرتان سريعتان', '        // نقرتان سريعتان']] }, ['twice'], ['ونقرتان على الحفظ']],
    // ── الرابط ──
    ['رابطٌ هبط على أصل الموقع لا يُنقَل', { [REC]: [["if (window.location.pathname !== '/register') {", 'if (false) {']] }, ['link'], ['هبوطٌ على أصل الموقع']],
    ['الرابطُ لا ينسى رمزاً طُلب قبله', { [REC]: [['        sessionStorage.removeItem(TARGET_KEY);   // الرابطُ نفسُه', '        // الرابطُ نفسُه']] }, ['link'], ['وينسى رمزاً طُلب قبله']],
    ['حدثُ الاستعادة لا يُثبت الهويّة', { [HOOK]: [["            setIdentityProven(true);\n            setMode('reset');", "            setMode('reset');"]] }, ['link'], ['وحدثُ الاستعادة من تبويبٍ آخر']],
    ['رابطٌ عاد إلى التطبيق يُبقي رمزاً طُلب قبله', { [NATIVE]: [['            setRecoveryTarget(null);', '           ']] }, ['native'], ['ورابطٌ عاد إلى التطبيق']],
    ['من التطبيق يُرسَل عنوانٌ محلّيّ', { [SVC]: [['native ? SITE_ORIGIN : window.location.origin', 'window.location.origin']] }, ['native'], ['من التطبيق تعود الروابطُ']],
    // ── ما يُقال ──
    ['عطلٌ عندنا يُقال عنه «اتصالك»', { [SVC]: [['    return refused(answered ? SEND_FAILED : NO_ANSWER);', '    return refused(NO_ANSWER);']] }, ['faults'], ['عطلٌ عندنا ⇒ يُقال إنّه عندنا']],
    ['انقطاعٌ يُقال عنه «عندنا»', { [SVC]: [["if (error?.name === 'AuthRetryableFetchError' && status < 500) return NO_ANSWER;", '']] }, ['faults'], ['انقطاعٌ أو صمتٌ']],
    ['حدُّ المحاولات بلا مدّته', { [SVC]: [["    if (code === 'rate_limited') return refused(busyText(srv));", "    if (code === 'rate_limited') return refused(BUSY);"]] }, ['faults'], ['حدُّ المحاولات']],
    ['نقصُ «لست روبوتاً» يُقال عنه عطل', { [SVC]: [["    if (code === 'captcha_failed') return refused(CAPTCHA_UNFINISHED_TEXT);\n", '']] }, ['captcha'], ['لا رمزَ ⇒ «لست روبوتاً»']],
    ['طلبُ البريد يجزم بالإرسال', { [SVC]: [['text: sentText(masked, false, again)', 'text: sentText(masked, true, again)']] }, ['email'], ['لا يُجزم بالإرسال']],
    ['مهلةُ البريد تُقال عطلاً', { [SVC]: [["if (code === 'over_email_send_rate_limit' && wait > 0) return", "if (code === 'never') return"]] }, ['email'], ['طلبٌ ثانٍ داخل الدقيقة كما في الجوّال']],
    // ── دالّةُ الحافة ──
    ['الدالّة: مهلةُ الدقيقة فشل', { [EDGE]: [['if (res.status === 429 && wait) {', 'if (false) {']] }, ['edge', 'minute'], ['داخل المهلة', 'يقول إنّ رمزاً طُلب', 'ومن الشاشة نفسِها مرّةً بعد مرّة', 'ويفتح شاشةَ الرمز', 'ولا يمحو ما كُتب', 'والرمزُ الأوّل ما زال يعمل', 'وكلُّ طلبٍ برمز']],
    ['الدالّة: سقفُ الرسائل العامّ يُقال «أُرسل»', { [EDGE]: [['/after (\\d+) seconds?/i.exec(String(b?.msg || "")) : null', '(/after (\\d+) seconds?/i.exec(String(b?.msg || "")) || ["", "60"]) : null']] }, ['edge', 'faults'], ['سقفُ الرسائل العامّ', 'عطلٌ عندنا ⇒ يُقال إنّه عندنا', 'الشاشةُ تبقى والزرُّ يعود']],
    ['الدالّة: ردُّ المهلة بلا ما تقرؤه النسخُ المثبَّتة', { [EDGE]: [['found: true, masked: maskEmail(email), already_sent: true', 'already_sent: true']] }, ['edge'], ['داخل المهلة']],
    // ── الودجتُ والجسر ──
    ['الجسرُ: انتهاءُ المدّة عطل', { [BRIDGE]: [["if (d.code !== 'expired' && d.code !== 'timeout') setFailed(", 'setFailed(']] }, ['widget'], ['انتهاءُ مدّة الرمز']],
    ['الجسرُ: رمزُه يبقى بعد إزالته', { [BRIDGE]: [["            window.removeEventListener('message', onMsg);\n            cb.current('');", "            window.removeEventListener('message', onMsg);\n"]] }, ['widget'], ['لا يقبل رمزاً من أصلٍ آخر، ويُفرغ']],
    ['الجسرُ: يقبل رمزاً من أيّ أصل', { [BRIDGE]: [['            if (ev.origin !== TURNSTILE_BRIDGE_ORIGIN) return;\n', '']] }, ['widget'], ['لا يقبل رمزاً من أصلٍ آخر']],
    ['الودجتُ: رمزُها يبقى بعد إزالتها', { [WIDGET]: [["            cb.current('');   // ", '            // ']] }, ['widget'], ['يُفرغ رمزَه عند إزالته']],
    ['صفحةُ الجسر: رسالةُ العطل تبقى بعد النجاح', { [PAGE]: [["document.getElementById('err').style.display = 'none'; send({ ok: true", 'send({ ok: true']] }, ['widget'], ['صفحةُ الجسر']],
    // ── الربطُ في الشاشة ──
    ['ودجتُ شاشة الرمز خارج الخطّاف', { [SCR]: [['                    {identityProven === false && (\n                        <TurnstileWidget onToken={captcha.onToken}', '                    {identityProven === false && (\n                        <TurnstileWidget onToken={() => {}}']] }, ['screen'], ['الودجتُ في الشاشات الثلاث']],
    ['إعادةُ إرسال كود التسجيل برمزٍ قد يكون مستعملاً', { [SCR]: [['captcha.spend(token => authService.resendVerification(email, token))', 'authService.resendVerification(email, captchaToken)']] }, ['screen'], ['إعادةُ إرسال كود التسجيل']],
    ['تنبيهُ المسافات يعود فيُحرّك الزرّ', { [SCR]: [["rawVal = rawVal.replace(/\\s/g, '');", "setEmailError('⚠️ لا يمكن أن يحتوي على مسافات');"]] }, ['screen'], ['المسافاتُ تُنزع']],
];
