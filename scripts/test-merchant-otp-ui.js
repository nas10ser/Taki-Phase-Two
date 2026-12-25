#!/usr/bin/env node
/**
 * test-merchant-otp-ui.js — إثباتُ جوّال التاجر برمزٍ في رسالة: ما تفعله الشاشات (v17.47)
 *
 * طلبُ ناصر: «في صفحة تسجيل التاجر: أضف زر «إرسال رمز التحقق» بجانب حقل الجوال، وحقل إدخال الرمز مع عداد تنازلي … وعطّل زر
 * «إكمال التسجيل» حتى ينجح التحقق» · «ولا يتغير الرقم القديم إذا أغلق التاجر النافذة أو فشل التحقق» · والمشتري مُعفى تماماً.
 *
 * تُشغَّل الشاشاتُ الثلاث كما تُشحن — التسجيل · «أكمل بياناتك» · بطاقةُ «بيانات الحساب» — بوحداتها الحقيقيّة وفوق مكتبة Supabase
 * نفسِها، على خادمٍ وهميٍّ بصرامة العقد (`lib/otpWorld.js`). ثمّ تُكسر كلُّ قاعدةٍ وحدها ويُرى أن الساقطَ فحصُها هي.
 */
'use strict';
/* global Response */
process.exitCode = 1;
const { openScreen, reply, EXPIRES_IN } = require('./lib/otpWorld');
const { read } = require('./lib/realModules');

const REGISTER = 'src/pages/Register.tsx', COMPLETE = 'src/pages/CompleteProfile.tsx', CARD = 'src/components/AccountSettingsCard.tsx';
const STEP = 'src/components/MerchantPhoneStep.tsx', HOOK = 'src/hooks/useMerchantOtp.ts', SERVICE = 'src/services/merchantOtp.ts';
const SETTINGS = 'src/context/platformSettings.ts', AUTH = 'src/services/authService.ts', WRITES = 'src/context/profileWrites.ts';
const ROWS = 'src/repositories/profileWrite.ts', TEXTS = 'src/utils/accountEdit.ts';

const PHONE = '0551234567', OTHER = '0559876543', PASSWORD = 'Str0ng!pass';
const FN = 'fn:merchant-otp';
const SHOP = 'متجر سالم', NAME = 'سالم العتيبي', OLD = '0500000001', B_PHONE = '0500000002';
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const arabic = (s) => /[\u0600-\u06FF]/.test(s);
const latin = (s) => /[A-Za-z]/.test(s);
/** أسماءُ الأزرار وما يُقرأ، كما طلبها ناصر — لا كما في الكود. */
const SAY = {
    ar: { create: 'إنشاء حساب جديد', seller: 'بائع / متجر', buyer: 'ابحث عن أفضل العروض', login: 'تسجيل الدخول', send: 'إرسال رمز التحقق', resend: 'إعادة إرسال الرمز', confirm: 'تأكيد الرمز', finish: 'إكمال التسجيل',
        today: 'إرسال كود التحقق', verified: 'تم التحقق من رقم جوالك', hint: 'تحقّق من رقم جوالك لإكمال التسجيل', shop: 'بوتيك الأناقة', name: 'محمد أحمد', go: 'متابعة',
        connection: /تحقّق من اتصالك/ },
    en: { create: 'Create Account', seller: 'Seller / Store', buyer: 'Buyer', login: 'Sign In', send: 'Send verification code', resend: 'Resend code', confirm: 'Confirm code', finish: 'Complete registration',
        today: 'Send Verification Code', verified: 'Your mobile number is verified', hint: 'Verify your mobile number to complete registration', shop: 'Elegance Boutique', name: 'John Doe', go: 'Continue',
        connection: /check your connection/i },
};
const codeField = (ui) => ui.all((h) => h.type === 'input' && h.props.autoComplete === 'one-time-code');
const calls = (w, op) => w.srv.log.filter((r) => r.what === FN && (!op || r.body.op === op));
const signups = (w) => w.srv.log.filter((r) => r.what === 'signup');
const patches = (w) => w.srv.log.filter((r) => r.method === 'PATCH');
const flat = (w) => w.srv.log.map((r) => [r.what, r.method, r.body, r.who, r.query]);
const status = (ui) => ui.all((h) => h.props.role === 'status').map((h) => ui.words(h)).join(' ');

/** نموذجُ التسجيل مملوءاً كلُّه — إلّا إثباتَ الجوّال. */
const signup = async (patched, { on = true, buyer = false, lang = 'ar', phone = PHONE, ...more } = {}) => {
    const w = await openScreen('src/pages/Register', { on, lang, patched, ...more });
    const t = SAY[lang], { ui } = w;
    await ui.press(t.create);
    await ui.press(buyer ? t.buyer : t.seller);
    ui.type(ui.input(t.name), lang === 'ar' ? NAME : 'Salem Otaibi');
    ui.type(ui.input('user@example.com'), 'salem@example.com');
    ui.type(ui.input('05xxxxxxxx'), phone);
    ui.type(ui.input('******'), PASSWORD);
    if (!buyer) ui.type(ui.input(t.shop), lang === 'ar' ? SHOP : 'Salem Store');
    ui.all((h) => h.props.type === 'checkbox')[0].props.onChange({ target: { checked: true } });
    await w.pass(2);
    w.srv.log.length = 0;
    return w;
};
/** «إرسال رمز التحقق» وما يتبعه حتى يصل جوابُه. */
const send = async (w, label) => { const pressed = await w.ui.press(label); await w.pass(1); return pressed; };
const enter = async (w, code) => { const got = codeField(w.ui).length === 1 && w.ui.type(codeField(w.ui)[0], code); await w.ui.settle(); return got; };
const proveIt = async (w, lang = 'ar') => { await send(w, SAY[lang].send); await enter(w, w.code()); await w.pass(1); return w; };
const finish = async (w, label) => { const pressed = await w.ui.press(label); await w.pass(2); return pressed; };
const proved = (w) => w.ui.has(SAY.ar.verified) && w.ui.buttons(SAY.ar.send).length === 0;

const NAMES = {
    s_off: 'لا صفَّ، أو صفٌّ ليس فيه `true` صريحة، أو إعداداتٌ لا تُقرأ ⇒ مطفأ',
    s_on: '`{ enabled: true }` يُشغّله، من نداء الإعدادات الواحد نفسِه',
    t_said: 'لكلّ رمزٍ في العقد جملتُه: عربيّةٌ بلا لاتينيّ، وإنجليزيّةٌ بلا عربيّ، ولا جملتان سواء، ولا رمزَ خامٌّ يُعرض',
    t_time: 'والمدّةُ من جواب الخادم وحده: ما قاله يُقال، وما لم يقله لا رقمَ له',
    t_line: '«تحقّق من اتصالك» لمن لم يُجبه أحدٌ وحده — لا لرفضٍ ولا لبوّابةٍ متعثّرة',
    t_left: 'وما بقي من محاولاتٍ يُقال بلغته: محاولةٌ واحدة · محاولتان · ثلاث',
    t_proof: 'وجوابُ نجاحٍ ناقصٌ (بلا إثباتٍ للتسجيل) ليس نجاحاً',
    t_db: 'رفضُ القاعدة `PHONE_NOT_VERIFIED` له جملةٌ تسمّي الزرَّ كما يُرسم، من كاتب الملفّ ومن الدخول',

    r_off: 'مطفأ: تسجيلُ التاجر كما كان — لا أثرَ للتحقّق في الشاشة، والطلبُ حرفاً بحرف',
    r_buyer: 'والمشتري والمفتاحُ مشغَّل: الشاشةُ عنصراً بعنصرٍ والطلباتُ كما هي ومفتاحُه مطفأ',
    r_turned: 'ومن أثبت رقمَه تاجراً ثمّ اختار «مشتري» يُسجَّل كأيّ مشترٍ، بلا إثبات',
    r_login: 'والدخولُ كما هو',
    r_gate: 'التاجرُ: النموذجُ مكتملٌ و«إكمال التسجيل» معطَّلٌ حتى يصحّ الرمز، ويُقال لماذا',
    r_send: 'الزرُّ بجانب الحقل يُرسل طلباً واحداً بالعقد ومعه رمزُ «لست روبوتاً»، ويُقال إلى أين وكم يعيش الرمز',
    r_field: 'خانةُ الرمز: أرقامٌ وتعبئةٌ تلقائيّةٌ من الرسالة وعنوانٌ مربوطٌ بها، والمؤشّرُ فيها',
    r_type: 'أرقامٌ عربيّةٌ أو رسالةٌ مُلصقةٌ تُقرأ، والخانةُ السادسةُ تكفي بلا ضغطة',
    r_sign: 'والتسجيلُ يحمل إثباتَ الخادم ورمزَ «لست روبوتاً» غيرَ رمز الإرسال ولو لم يصل بعد، فيُقبل',
    r_change: 'تغييرُ الرقم بعد النجاح يُلغيه: الزرُّ يُعطَّل ولا يُرسَل إثباتُ رقمٍ لرقم',
    r_back: 'والعودةُ إلى الرقم الأوّل لا تُعيد نجاحَه',
    r_late: 'وجوابُ رقمٍ تُرك لا يُثبت الرقمَ الذي بعده ولا الذي عاد إليه',
    r_count: 'العدُّ التنازليُّ من الجواب، ينقص ويُعطّل «إعادة إرسال الرمز» حتى ينتهي',
    r_wait: '«انتظر» من الخادم: يُقال متى كما قال، وتُفتح الخانةُ لرمزٍ وصل قبلها فيُقبل',
    r_wrong: 'رمزٌ خطأ: تُفرَّغ الخانةُ ويُقال كم بقي، وبعد آخر محاولةٍ تُزال ويُطلب غيرُه',
    r_expired: 'رمزٌ انتهى: يُقال، وتُزال خانتُه، ويُطلب جديد',
    r_refused: 'رفضت القاعدةُ الإثبات: يُقال، ولا تبقى الشاشةُ تقول «تم التحقق»',
    r_masked: 'وإن أخفت خدمةُ الدخول سببَ القاعدة فكذلك — وللمشتري جملتُه كما هي اليوم',
    r_stale: 'صفحةٌ فُتحت قبل التشغيل: رفضُ القاعدة يُقال بجملته في اللغتين، ويُسمّى الزرُّ الذي سيظهر',
    r_enter: 'ومفتاحُ الإدخال في كلمة المرور لا يتجاوز التحقّق',
    r_serverOff: 'أطفأه الخادمُ بعد فتح الصفحة: تختفي الخطوةُ ويُكمَل التسجيلُ كما كان',
    r_hang: 'لا جوابَ عن الإرسال: يتحرّر الزرُّ، ولا يُقال «لم تُرسَل»، والخانةُ تنتظر رمزاً قد يصل',
    r_unsure: 'وقال الخادمُ إن المزوّدَ لم يؤكّد: لا يُقال «أرسلنا»، والخانةُ مفتوحة',
    r_retry: 'وضاع جوابُ التحقّق: يبقى ما كُتب، وضغطةُ «تأكيد الرمز» تكفي',
    r_keep: 'الصفحةُ لا تُبدَّل نسختُها ورمزٌ منتظَر، وقبله وبعده تُبدَّل',
    r_focus: 'التركيزُ لا يُنزع من حقل الجوّال: لا حين يُصحَّح الرقمُ بعد الإرسال ولا أثناء كتابته',
    r_elsewhere: 'ومن راح يُكمل كلمةَ المرور والجوابُ في الطريق لا يُنزع منه المؤشّر، لا بعد الإرسال ولا بعد التحقّق',
    r_confirm: 'ورمزٌ خطأ أُكّد بالزرّ يعود المؤشّرُ إلى خانته',
    r_typing: 'خاناتُ رمزٍ في اليد تُكتب وطلبُ غيره في الطريق: رُفض الطلبُ فتبقى وتُقبل',
    r_english: 'والشاشةُ الإنجليزيّةُ كلُّها بالإنجليزيّة، بالأسماء نفسِها',

    c_off: '«أكمل بياناتك» ومفتاحُه مطفأ: مَن يصير تاجراً يُحفظ بضغطةٍ كما كان',
    c_buyer: 'والمشتري والمفتاحُ مشغَّل: كما هي ومفتاحُه مطفأ',
    c_new: 'مَن يصير تاجراً: «متابعة» معطَّلةٌ حتى يصحّ الرمز، والتحقّقُ يُربط بحسابه، والحفظُ يُقبل',
    c_have: 'تاجرٌ ينقصه الجوّال: يحفظه الخادمُ ولا يُكتب ثانيةً، وبقيّةُ ما كتبه تُحفظ من ضغطته',
    c_same: 'تاجرٌ رقمُه كما هو: لا يُطلب منه رمزٌ ولا يتغيّر طلبُه',
    c_focus: 'والحقلُ لا يُعاد تركيبُه حين يغيّر أوّلَ خانةٍ منه',
    c_switch: 'وتبدّل الحسابُ في مكانه بعد النجاح: يبدأ الثاني من أوّلها',
    c_refused: 'وإثباتٌ قدُم: يُقال، وتعود الخطوةُ إلى أوّلها',

    k_off: 'بطاقةُ الحساب ومفتاحُه مطفأ: كلمةُ السرّ ثمّ الكتابةُ كما كانت حرفاً بحرف',
    k_buyer: 'ومشترٍ والمفتاحُ مشغَّل: الطلباتُ نفسُها، ولا خطوة',
    k_wait: '«حفظ الجوال» للتاجر: رمزٌ إلى الجديد ولا كتابة، والقديمُ في الحساب وفي الشاشة',
    k_close: '«إلغاء»: القديمُ باقٍ ولا طلبَ بعده، والفتحُ التالي من أوّله',
    k_early: 'أُغلق القسمُ قبل أن يخرج الطلب: لا تُرسَل رسالةٌ لمن لا خانةَ له، والقديمُ باقٍ',
    k_gone: 'وفُتح قسمٌ آخر والرسالةُ في الطريق: لا تُفتح الخطوةُ عليه، وكلمةُ السرّ المكتوبةُ فيه لا تُمسح',
    k_done: 'صحّ الرمزُ: لا كتابةَ ثانية، والواجهةُ من صفّ الخادم، ويُقال إن رقمَ التواصل تبعه',
    k_own: 'ورقمُ تواصلٍ مستقلٌّ يبقى، ولا يُقال إنه تغيّر',
    k_failed: 'رمزٌ خطأ حتى النهاية: القديمُ باقٍ',
    k_taken: 'رقمٌ لحسابٍ آخر: يُقال ويبقى النموذجُ بما كُتب فيه',
    k_before: 'تبدّل الحسابُ قبل أن يخرج الطلب: لا يخرج، ولا شيءَ باسم الثاني',
    k_bound: 'وتبدّل بين الفحص والإرسال: الطلبُ باسم الأوّل لا باسم الحاضر',
    k_after: 'وتبدّل والرمزُ في الطريق: يُحفظ للأوّل، وشاشةُ الثاني لا يدخلها رقمُه، ويُقال لمن حُفظ',
    k_mid: 'وتبدّل والواجهةُ تقرأ صفَّ الأوّل: لا يُكتب في شاشة الثاني',
    k_other: 'والاسمُ يُحفظ والخطوةُ مفتوحة، وما كُتب فيه لا يضيع بجوابٍ متأخّر',
    k_cancel: 'و«إلغاء» معطَّلٌ لحظةَ التحقّق: لا يعد بما لا يفعله',
    k_unread: 'وتعذّرت قراءةُ الصفّ بعد النجاح: «تم حفظ» لا «فشل الحفظ»',
    k_serverOff: 'أطفأه الخادمُ: يُحفظ الرقمُ كما كان يُحفظ',
    k_stale: 'صفحةٌ أقدمُ من التشغيل: رفضُ القاعدة يُقال بجملته في اللغتين، والقديمُ باقٍ',
};

/* ═══ الإعداد ═══ */
const settings = {
    's_off s_on': async (patched) => {
        const seen = [];
        for (const stored of [undefined, null, {}, { enabled: false }, { enabled: 'true' }, { enabled: 1 }, 'true', []]) seen.push(await openScreen('src/pages/Register', { patched, stored }));
        seen.push(await openScreen('src/pages/Register', { patched, stored: { enabled: true }, settingsDown: true }));
        const { applyPlatformSetting, defaultPlatformSettings } = seen[0].load('src/context/platformSettings');
        const turnedOff = applyPlatformSetting('merchant_phone_otp', { enabled: false })({ ...defaultPlatformSettings(), merchantPhoneOtp: true });
        const w = await openScreen('src/pages/Register', { patched, on: true });
        return { s_off: seen.length === 9 && seen.every((x) => x.settings.merchantPhoneOtp === false) && turnedOff.merchantPhoneOtp === false, s_on: w.settings.merchantPhoneOtp === true && w.settingsAsked.length === 1 };
    },
};

/* ═══ الجُمل ═══ */
const REFUSALS = { OFF: 403, BAD_REQUEST: 400, BAD_PHONE: 400, AUTH_REQUIRED: 401, NOT_A_MERCHANT: 403, PHONE_TAKEN: 409, SAME_PHONE: 409, CAPTCHA: 400, WAIT: 429, HOURLY_LIMIT: 429,
    BUSY: 503, SEND_FAILED: 503, NO_CODE: 409, EXPIRED: 410, WRONG_CODE: 400, TOO_MANY_ATTEMPTS: 429 };
const VERIFYING = ['NO_CODE', 'EXPIRED', 'WRONG_CODE', 'TOO_MANY_ATTEMPTS'];
const texts = {
    't_said t_time t_line t_left t_proof': async (patched) => {
        const w = await openScreen('src/pages/Register', { on: true, patched });
        const S = w.load('src/services/merchantOtp'), target = { purpose: 'register', phone: PHONE };
        const reply_ = async (planned, op) => { w.srv.next(FN, planned); return w.clock.ask(op === 'verify' ? S.verifyMerchantOtp(target, '271828') : S.sendMerchantOtp(target, 'x')); };
        const answer = async (planned, op) => S.otpRefusalText(await reply_(planned, op));
        const no = (code, more) => ({ status: REFUSALS[code] || 418, body: { ok: false, code, ...more } });
        const said = {};
        for (const code of Object.keys(REFUSALS)) said[code] = await answer(no(code), VERIFYING.includes(code) ? 'verify' : 'send');
        const silent = await answer(async () => { throw new TypeError('Failed to fetch'); });
        const gate = await answer(async () => new Response('<html>502 Bad Gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } }));
        const odd = [await answer(no('SOMETHING_NEW')), await answer({ status: 200, body: { hello: 1 } }), await answer({ status: 401, body: { code: 401, message: 'Invalid JWT' } })];
        const pairs = [...Object.values(said), silent, gate], alone = (i) => new Set(pairs.map((p) => p[i])).size === pairs.length;
        const digits = (p) => /[\d٠-٩]/.test(p.join(' ').replace(/\b05\b/g, ''));
        const waited = await reply_(no('WAIT', { retry_after: 37 }));
        const [soon, long] = [S.otpWaitText(37), S.otpWaitText(1500)];
        const line = ([ar, en]) => SAY.ar.connection.test(ar) || SAY.en.connection.test(en);
        const left = [];
        for (const n of [1, 2, 3]) left.push(await answer(no('WRONG_CODE', { attempts_left: n }), 'verify'));
        const halves = [await reply_({ status: 200, body: { ok: true, verified: true } }, 'verify'), await reply_({ status: 200, body: { ok: true } }, 'verify')];
        return {
            t_said: pairs.every(([ar, en]) => arabic(ar) && !latin(ar) && en.length > 10 && !arabic(en)) && alone(0) && alone(1) && !Object.entries(said).some(([code, p]) => p.join().includes(code)),
            t_time: !pairs.some(digits) && waited.wait === 37 && soon[0].includes('37 ثانية') && soon[1].includes('37 seconds') && long[0].includes('25 دقيقة') && long[1].includes('25 minutes'),
            t_line: SAY.ar.connection.test(silent[0]) && SAY.en.connection.test(silent[1]) && ![...Object.values(said), gate, ...odd].some(line) && odd.every((p) => eq(p, gate)),
            t_left: left[0][0].includes('محاولة واحدة') && left[1][0].includes('محاولتان') && left[2][0].includes('3 محاولات') && /one attempt left/.test(left[0][1]) && /two attempts left/.test(left[1][1]) && /3 attempts left/.test(left[2][1]),
            t_proof: halves.every((r) => r.ok === false && r.code === 'UNKNOWN'),
        };
    },
    t_db: async (patched) => {
        const w = await openScreen('src/pages/Register', { patched });
        const { accountErrorText } = w.load('src/utils/accountEdit'), { profileWriteErrorFrom } = w.load('src/repositories/profileWrite');
        const raised = { code: 'P0001', hint: 'P0043', message: 'PHONE_NOT_VERIFIED', details: null };
        const ways = (en) => { w.app.doc.lang = en ? 'en' : 'ar'; return [accountErrorText(raised, en), accountErrorText({ message: 'PHONE_NOT_VERIFIED', code: 'P0001' }, en), profileWriteErrorFrom(raised, 400).message, profileWriteErrorFrom({ ...raised, code: 'P0043', hint: null }, 500).message]; };
        const [ar, en] = [ways(false), ways(true)];
        return { t_db: new Set(ar).size === 1 && new Set(en).size === 1 && ar[0].includes(`«${SAY.ar.send}»`) && en[0].includes(`“${SAY.en.send}”`) && !latin(ar[0]) && !arabic(en[0]) };
    },
};

/* ═══ التسجيل ═══ */
/** جسمُ التسجيل كما كان قبل هذا العمل — وما يزيد عليه يُسمّى. */
const TODAY = (over = {}) => ({ email: 'salem@example.com', password: PASSWORD, data: { name: NAME, phone: PHONE, user_type: 'seller', shop: SHOP, contact_phone: PHONE,
    address: '', referral_source: null, referral_source_detail: null, referred_by_code: null, lang: 'ar', ...over }, gotrue_meta_security: { captcha_token: 'cf-1' }, code_challenge: null, code_challenge_method: null });
const t = SAY.ar;
const register = {
    r_off: async (patched) => {
        const w = await signup(patched, { on: false }), html = w.ui.html();
        await finish(w, t.today);
        return { r_off: ![t.send, t.hint, t.finish, 'role="status"', 'data-keep-page'].some((x) => html.includes(x)) && eq(w.asked(), ['rpc:account_exists', 'rpc:account_exists', 'rpc:taki_check_store_name', 'signup'])
            && eq(signups(w)[0].body, TODAY()) && Object.keys(w.srv.users).length === 1 };
    },
    r_buyer: async (patched) => {
        const run = async (on) => { const b = await signup(patched, { on, buyer: true }), before = b.ui.html(); await finish(b, t.today); return { before, after: b.ui.html(), log: flat(b), alerts: b.alerts, wrong: b.srv.wrong, made: Object.values(b.srv.users).map((u) => u.user_type) }; };
        const [was, is] = [await run(false), await run(true)];
        return { r_buyer: eq(was, is) && eq(is.made, ['buyer']) && eq(is.log.pop()[2], TODAY({ user_type: 'buyer', shop: null })) };
    },
    r_turned: async (patched) => {
        const w = await proveIt(await signup(patched)), was = proved(w);
        await w.ui.press('رجوع'); await w.ui.press(t.buyer);
        const asBuyer = !w.ui.has(t.verified) && w.ui.ready(t.today);
        await finish(w, t.today);
        return { r_turned: was && asBuyer && signups(w).length === 1 && !('phone_proof' in signups(w)[0].body.data) && signups(w)[0].body.data.user_type === 'buyer' };
    },
    r_login: async (patched) => {
        const page = async (on) => { const l = await openScreen('src/pages/Register', { on, patched }); await l.ui.press(t.login); l.ui.type(l.ui.input('******'), PASSWORD); return l.ui.html(); };
        const [was, is] = [await page(false), await page(true)];
        return { r_login: was === is && is.includes('type="password"') };
    },
    'r_gate r_send r_field r_keep r_sign': async (patched) => {
        const w = await signup(patched), { ui } = w;
        const shut = !ui.ready(t.finish) && ui.has(t.hint) && !ui.has(t.today), quiet = ui.all((h) => h.props.role === 'status').length === 1 && status(ui) === '', calm = !ui.html().includes('data-keep-page');
        await ui.press(t.send);   // ورمزُ «لست روبوتاً» التالي لم يصل بعد
        const field = codeField(ui)[0], label = ui.all((h) => h.type === 'label' && field && h.props.htmlFor === field.props.id);
        const said = status(ui), waiting = ui.html().includes('data-keep-page=""'), focus = ui.focused();
        const got = { r_send: eq(calls(w).map((r) => r.body), [{ op: 'send', purpose: 'register', phone: PHONE, captcha: 'cf-1' }]) && said.includes(PHONE) && said.includes('4 دقائق') && w.srv.sms.length === 1,
            r_field: !!field && field.props.inputMode === 'numeric' && label.length === 1 && ui.words(label[0]).includes('رمز التحقق') && focus === field && quiet && !field.props.maxLength };
        await enter(w, w.code());
        got.r_gate = shut && ui.ready(t.finish) && !ui.has(t.hint) && codeField(ui).length === 0 && ui.buttons(t.send).length === 0 && proved(w);
        got.r_keep = calm && waiting && !ui.html().includes('data-keep-page');
        await finish(w, t.finish);
        const [sent] = signups(w), expected = TODAY({ phone_proof: w.srv.otps[0] && w.srv.otps[0].id });
        expected.gotrue_meta_security.captcha_token = 'cf-2';
        got.r_sign = !!sent && eq(sent.body, expected) && Object.keys(w.srv.users).length === 1 && w.srv.wrong.length === 0;
        return got;
    },
    r_type: async (patched) => {
        const w = await signup(patched);
        await send(w, t.send);
        await enter(w, 'رمزك في تاكي ٢٧١٨٢٨');
        return { r_type: eq(calls(w, 'verify').map((r) => r.body), [{ op: 'verify', purpose: 'register', phone: PHONE, code: '271828' }]) && proved(w) };
    },
    'r_change r_back': async (patched) => {
        const w = await proveIt(await signup(patched)), was = w.ui.ready(t.finish), type = async (v) => { w.ui.type(w.ui.input('05xxxxxxxx'), v); await w.pass(2); };
        await type(OTHER);
        const pressed = await finish(w, t.finish), cancelled = !w.ui.has(t.verified) && pressed === false && signups(w).length === 0 && w.ui.has(t.hint);
        await type(PHONE);
        return { r_change: was && cancelled, r_back: was && !w.ui.has(t.verified) && !w.ui.ready(t.finish) && w.ui.buttons(t.send).length === 1 };
    },
    r_late: async (patched) => {
        const w = await signup(patched);
        await send(w, t.send);
        let release;
        w.srv.next(FN, (go) => new Promise((done) => { release = () => done(reply(...go())); }));
        await enter(w, w.code());
        w.ui.type(w.ui.input('05xxxxxxxx'), OTHER); w.ui.type(w.ui.input('05xxxxxxxx'), PHONE); await w.pass(2);
        release(); await w.pass(1);
        return { r_late: w.srv.otps[0].verified > 0 && !w.ui.has(t.verified) && !w.ui.ready(t.finish) };
    },
    r_count: async (patched) => {
        const w = await signup(patched);
        await send(w, t.send);
        const at44 = w.ui.has('44 ثانية') && w.ui.buttons(t.resend).length === 1 && !w.ui.ready(t.resend);
        await w.pass(34);
        const at10 = w.ui.has('10 ثوان') && !w.ui.ready(t.resend);
        await w.pass(10);
        const open = w.ui.ready(t.resend) && !/\d+ ثانية/.test(w.ui.text());
        await send(w, t.resend);
        return { r_count: at44 && at10 && open && w.srv.sms.length === 2 && w.ui.has('44 ثانية') && calls(w, 'send')[1].body.captcha === 'cf-2' };
    },
    r_wait: async (patched) => {
        const w = await signup(patched);
        await send(w, t.send);
        const { code } = w.srv.sms[0];
        w.ui.type(w.ui.input('05xxxxxxxx'), OTHER); w.ui.type(w.ui.input('05xxxxxxxx'), PHONE); await w.pass(9);   // كمن أعاد فتحَ الصفحة: لا يعرف أن رمزاً أُرسل
        const forgot = codeField(w.ui).length === 0;
        await send(w, t.send);
        const told = /طُلب رمزٌ قبل قليل/.test(status(w.ui)) && w.ui.has('34 ثانية') && !w.ui.ready(t.resend) && w.srv.sms.length === 1;
        await enter(w, code);
        return { r_wait: forgot && told && proved(w) };
    },
    r_wrong: async (patched) => {
        const w = await signup(patched);
        await send(w, t.send);
        await enter(w, '111111');
        const first = status(w.ui).includes('4 محاولات') && codeField(w.ui).length === 1 && codeField(w.ui)[0].props.value === '';
        for (let i = 0; i < 3; i++) await enter(w, '111111');
        const last = status(w.ui).includes('محاولة واحدة');
        await enter(w, '111111');
        return { r_wrong: first && last && codeField(w.ui).length === 0 && status(w.ui).includes('اطلب رمزاً جديداً') && !w.ui.ready(t.finish) && w.ui.buttons(t.send).length === 1 };
    },
    r_expired: async (patched) => {
        const w = await signup(patched);
        await send(w, t.send); await w.pass(EXPIRES_IN); await enter(w, w.code());
        const over = status(w.ui).includes('انتهت صلاحية الرمز') && codeField(w.ui).length === 0;
        await send(w, t.send);
        return { r_expired: over && w.srv.sms.length === 2 && codeField(w.ui).length === 1 };
    },
    r_refused: async (patched) => {
        const w = await proveIt(await signup(patched)), was = proved(w);
        w.srv.otps[0].used = true;   // استُعمل في مكانٍ آخر
        await finish(w, t.finish);
        return { r_refused: was && signups(w).length === 1 && Object.keys(w.srv.users).length === 0 && w.alerts.length === 1 && /أعد التحقق من رقم جوالك/.test(w.alerts[0]) && !w.ui.has(t.verified) && !w.ui.ready(t.finish) };
    },
    r_masked: async (patched) => {
        const hidden = { status: 500, body: { code: 500, error_code: 'unexpected_failure', msg: 'Database error saving new user' } };
        const w = await proveIt(await signup(patched)), was = proved(w);
        w.srv.next('signup', hidden);
        await finish(w, t.finish);
        const buyer = await signup(patched, { buyer: true });
        buyer.srv.next('signup', hidden);
        await finish(buyer, t.today);
        return { r_masked: was && w.alerts.length === 1 && /أعد التحقق من رقم جوالك/.test(w.alerts[0]) && !w.ui.has(t.verified) && !w.ui.ready(t.finish) && buyer.alerts.length === 1 && /^⚠️ لم يُنشأ الحساب — راجع بياناتك/.test(buyer.alerts[0]) };
    },
    r_stale: async (patched) => {
        const run = async (lang) => { const s = await signup(patched, { on: true, stored: { enabled: false }, lang }); await finish(s, SAY[lang].today); return { said: s.alerts, made: Object.keys(s.srv.users).length }; };
        const [ar, en] = [await run('ar'), await run('en')];
        return { r_stale: ar.made + en.made === 0 && ar.said.length === 1 && ar.said[0].includes(`«${t.send}»`) && !latin(ar.said[0]) && en.said.length === 1 && en.said[0].includes(`“${SAY.en.send}”`) && !arabic(en.said[0]) };
    },
    r_enter: async (patched) => {
        const w = await signup(patched);
        w.ui.key(w.ui.input('******'), 'Enter'); await w.pass(2);
        return { r_enter: signups(w).length === 0 && w.alerts.length === 1 && w.alerts[0].includes(`«${t.send}»`) };
    },
    r_serverOff: async (patched) => {
        const w = await signup(patched);
        w.srv.on = false;
        await send(w, t.send);
        const asToday = w.ui.buttons(t.send).length === 0 && !w.ui.has(t.hint) && w.ui.ready(t.today);
        await finish(w, t.today);
        return { r_serverOff: asToday && signups(w).length === 1 && !('phone_proof' in signups(w)[0].body.data) && Object.keys(w.srv.users).length === 1 };
    },
    r_hang: async (patched) => {
        const w = await signup(patched);
        w.srv.next(FN, () => new Promise(() => {}));
        await send(w, t.send);
        const busy = w.ui.buttons('جارٍ الإرسال…').length === 1 && !w.ui.ready('جارٍ الإرسال…') && codeField(w.ui).length === 0;
        await w.pass(25);
        return { r_hang: busy && t.connection.test(status(w.ui)) && /إن وصلك رمزٌ فاكتبه هنا/.test(status(w.ui)) && codeField(w.ui).length === 1 && w.ui.ready(t.resend) };
    },
    r_unsure: async (patched) => {
        const w = await signup(patched);
        w.srv.next(FN, (go) => { const [code, body] = go(); return reply(code, { ...body, uncertain: true }); });
        await send(w, t.send);
        const said = status(w.ui);
        await enter(w, w.code());
        return { r_unsure: !/أرسلنا/.test(said) && /وقد يتأخّر وصوله/.test(said) && said.includes(PHONE) && proved(w) };
    },
    r_retry: async (patched) => {
        const w = await signup(patched);
        await send(w, t.send);
        w.srv.next(FN, async (go) => { go(); throw new TypeError('Failed to fetch'); });   // وصله الطلبُ وضاع جوابُه
        await enter(w, w.code());
        const lost = codeField(w.ui).length === 1 && codeField(w.ui)[0].props.value === w.code() && t.connection.test(status(w.ui));
        await w.ui.press(t.confirm);
        return { r_retry: lost && proved(w) && w.ui.ready(t.finish) };
    },
    r_focus: async (patched) => {
        const w = await signup(patched, { phone: '055123456' }), tel = w.ui.input('05xxxxxxxx');
        w.ui.type(tel, PHONE); await w.pass(2);
        const typing = w.ui.focused() === tel && w.ui.input('05xxxxxxxx') === tel;
        await send(w, t.send);
        const moved = w.ui.focused() === codeField(w.ui)[0];
        w.ui.type(tel, '055123456'); await w.pass(1);
        return { r_focus: typing && moved && codeField(w.ui).length === 0 && w.ui.focused() === tel };
    },
    r_elsewhere: async (patched) => {
        const w = await signup(patched), pw = w.ui.input('******'), away = (go) => { w.ui.type(pw, PASSWORD); return reply(...go()); };
        w.srv.next(FN, away);
        await send(w, t.send);
        const kept = codeField(w.ui).length === 1 && w.ui.focused() === pw;
        w.srv.next(FN, away);
        await enter(w, w.code());
        return { r_elsewhere: kept && proved(w) && w.ui.focused() === pw };
    },
    r_confirm: async (patched) => {
        const w = await signup(patched);
        await send(w, t.send);
        w.srv.next(FN, async () => { throw new TypeError('Failed to fetch'); });
        await enter(w, '111111');
        w.ui.leave(codeField(w.ui)[0]);
        await w.ui.press(t.confirm);
        return { r_confirm: status(w.ui).includes('4 محاولات') && w.ui.focused() === codeField(w.ui)[0] };
    },
    r_typing: async (patched) => {
        const w = await signup(patched);
        await send(w, t.send); await w.pass(45);
        w.srv.next(FN, () => { w.ui.type(codeField(w.ui)[0], w.code().slice(0, 3)); return reply(503, { ok: false, code: 'SEND_FAILED' }); });
        await send(w, t.resend);
        const kept = codeField(w.ui)[0].props.value === w.code().slice(0, 3) && status(w.ui).includes('تعذّر إرسال الرسالة');
        await enter(w, w.code());
        return { r_typing: kept && proved(w) };
    },
    r_english: async (patched) => {
        const e = SAY.en, w = await signup(patched, { lang: 'en' }), shut = !w.ui.ready(e.finish) && w.ui.has(e.hint);
        await send(w, e.send);
        const step = w.ui.all((h) => h.props['data-keep-page'] === '')[0], text = step ? w.ui.words(step) : '';
        await enter(w, w.code());
        return { r_english: shut && !!text && !arabic(text) && text.includes(e.confirm) && text.includes(e.resend) && /44 seconds/.test(text) && /4 minutes/.test(text) && w.ui.has(e.verified) && w.ui.ready(e.finish) };
    },
};

/* ═══ «أكمل بياناتك» ═══ */
const NEWCOMER = { user_type: 'buyer' };
const complete = async (patched, row, { on = true, type = null, phone = PHONE, others = {} } = {}) => {
    const w = await openScreen('src/pages/CompleteProfile', { on, patched, as: 'A', users: { A: row, ...others } }), { ui } = w;
    ui.type(ui.input(t.name), NAME);
    if (type) await ui.press(type);
    if (phone) { ui.type(ui.input('05xxxxxxxx'), phone); ui.leave(ui.input('05xxxxxxxx')); }
    if (ui.inputs(t.shop).length) ui.type(ui.input(t.shop), SHOP);
    await w.pass(2);
    return w;
};
const NEW_SELLER = { name: NAME, user_type: 'seller', shop: SHOP, phone: PHONE, contact_phone: PHONE };
const completion = {
    c_off: async (patched) => {
        const w = await complete(patched, NEWCOMER, { on: false, type: 'بائع' }), html = w.ui.html();
        await finish(w, t.go);
        return { c_off: ![t.send, 'data-turnstile', 'role="status"', 'تحقّق من رقم جوالك'].some((x) => html.includes(x)) && eq(w.asked(), ['rpc:account_exists', 'rows:users', 'rpc:account_exists', 'rows:users:PATCH', 'user'])
            && eq(patches(w)[0].body, NEW_SELLER) && w.srv.users.A.user_type === 'seller' };
    },
    c_buyer: async (patched) => {
        const run = async (on) => { const b = await complete(patched, NEWCOMER, { on, type: 'مشتري' }), before = b.ui.html(); await finish(b, t.go); return { before, after: b.ui.html(), log: flat(b), alerts: b.alerts, routes: b.routes, wrong: b.srv.wrong, saved: patches(b).map((r) => r.body) }; };
        const [was, is] = [await run(false), await run(true)];
        return { c_buyer: eq(was, is) && eq(is.saved, [{ name: NAME, phone: PHONE, contact_phone: PHONE }]) && !is.before.includes(t.send) && !is.before.includes('data-turnstile') };
    },
    c_new: async (patched) => {
        const w = await complete(patched, NEWCOMER, { type: 'بائع' }), shut = !w.ui.ready(t.go) && w.ui.has('تحقّق من رقم جوالك للمتابعة');
        await proveIt(w);
        const open = w.ui.ready(t.go) && patches(w).length === 0;
        await finish(w, t.go);
        return { c_new: shut && open && eq(calls(w).map((r) => [r.who, r.body]), [['A', { op: 'send', purpose: 'register', phone: PHONE, captcha: 'cf-2' }], ['A', { op: 'verify', purpose: 'register', phone: PHONE, code: '271828' }]])
            && eq(patches(w).map((r) => r.body), [NEW_SELLER]) && w.srv.users.A.user_type === 'seller' && w.srv.wrong.length === 0 && w.routes.includes('/seller') && eq(w.alerts, ['✅ تم إكمال البيانات بنجاح!']) };
    },
    c_have: async (patched) => {
        const w = await complete(patched, { shop: 'متجر قائم' }), shut = !w.ui.ready(t.go) && !w.ui.html().includes('data-turnstile');
        await proveIt(w); await w.pass(2);
        return { c_have: shut && eq(calls(w, 'send').map((r) => [r.who, r.body]), [['A', { op: 'send', purpose: 'change_phone', phone: PHONE }]]) && eq(patches(w).map((r) => r.body), [{ name: NAME, contact_phone: PHONE }])
            && w.srv.users.A.phone === PHONE && w.app.user.phone === PHONE && w.app.user.contactPhone === PHONE && w.routes.includes('/seller') && w.srv.wrong.length === 0 };
    },
    c_same: async (patched) => {
        const run = async (on) => { const s = await complete(patched, { phone: PHONE, contact_phone: PHONE }, { on, phone: null }), offered = s.ui.buttons(t.send).length, pressed = await finish(s, t.go); return { offered, pressed, log: flat(s), alerts: s.alerts, shop: s.srv.users.A.shop }; };
        const [was, is] = [await run(false), await run(true)];
        return { c_same: eq(was, is) && is.offered === 0 && is.pressed && is.shop === SHOP };
    },
    c_focus: async (patched) => {
        const w = await complete(patched, { phone: PHONE, contact_phone: PHONE }, { phone: null }), tel = w.ui.input('05xxxxxxxx');
        w.ui.type(tel, PHONE.slice(0, 9)); await w.pass(1);
        const kept = w.ui.input('05xxxxxxxx') === tel && w.ui.focused() === tel;
        w.ui.type(tel, OTHER); await w.pass(1);
        return { c_focus: kept && w.ui.ready(t.send) && !w.ui.ready(t.go) && w.ui.focused() === tel };
    },
    c_switch: async (patched) => {
        const w = await proveIt(await complete(patched, NEWCOMER, { type: 'بائع', others: { B: NEWCOMER } })), was = proved(w) && w.ui.ready(t.go);
        await w.switchTo('B');
        return { c_switch: was && w.app.user.id === 'B' && !w.ui.has(t.verified) && !w.ui.ready(t.go) && w.ui.buttons(t.send).length === 1 };
    },
    c_refused: async (patched) => {
        const w = await proveIt(await complete(patched, NEWCOMER, { type: 'بائع' })), was = proved(w);
        await w.pass(3700);   // أكثرُ من ساعة
        await finish(w, t.go);
        return { c_refused: was && patches(w).length === 1 && w.srv.users.A.user_type === 'buyer' && w.alerts.length === 1 && w.alerts[0].includes('لم يُتحقّق منه') && !w.ui.has(t.verified) && !w.ui.ready(t.go) && w.ui.buttons(t.send).length === 1 };
    },
};

/* ═══ بطاقةُ «بيانات الحساب» ═══ */
const SAVED = '✅ تم حفظ رقم الجوال', SAVED_TOO = `${SAVED}\n\n📞 وصار رقمُ التواصل الظاهر للزبائن في صفحة متجرك هو الرقمَ الجديد أيضاً.`;
const BOTH = { phone: OTHER, contact_phone: OTHER };
const K = { ar: { row: 'رقم الجوال', pw: 'كلمة السر الحالية', save: 'حفظ الجوال', cancel: 'إلغاء', name: 'الاسم', newName: 'الاسم الجديد', saveName: 'حفظ الاسم', email: 'البريد الإلكتروني' }, en: { row: 'Phone', pw: 'Current password', save: '💾 Save' } };
const B = { B: { name: 'نورة', phone: B_PHONE, contact_phone: B_PHONE, shop: 'متجر نورة' } };
const card = async (patched, { row = {}, lang = 'ar', to = OTHER, others = {}, on = true, ...more } = {}) => {
    const w = await openScreen('src/components/AccountSettingsCard', { on, lang, patched, as: 'A', users: { A: { name: 'سالم', phone: OLD, contact_phone: OLD, shop: 'متجر', ...row }, ...others }, ...more });
    await w.ui.press(K[lang].row);
    w.ui.type(w.ui.input('05xxxxxxxx'), to);
    w.ui.type(w.ui.input(K[lang].pw), 'Pw-A-1');
    await w.pass(1);
    return w;
};
const save = async (w, lang = 'ar') => { await w.ui.press(K[lang].save); await w.pass(1); return w; };
const waiting = async (patched, more) => save(await card(patched, more));
const k = K.ar;
const account = {
    k_off: async (patched) => {
        const w = await waiting(patched, { on: false });
        return { k_off: eq(w.asked(), ['token', 'rows:users', 'rows:users:PATCH']) && eq(patches(w).map((r) => [r.who, r.body]), [['A', BOTH]]) && eq(w.alerts, [SAVED_TOO]) && w.app.user.phone === OTHER && codeField(w.ui).length === 0 };
    },
    k_buyer: async (patched) => {
        const run = async (on) => { const b = await waiting(patched, { on, row: { user_type: 'buyer', shop: null } }); return { log: flat(b), alerts: b.alerts, html: b.ui.html() }; };
        const [was, is] = [await run(false), await run(true)];
        return { k_buyer: eq(was, is) && eq(is.alerts, [SAVED]) && !is.log.some((r) => r[0] === FN) };
    },
    'k_wait k_close': async (patched) => {
        const w = await waiting(patched), { ui } = w;
        const k_wait = eq(w.asked(), ['token', 'rows:users', `${FN}:send`]) && eq(calls(w).map((r) => [r.who, r.body]), [['A', { op: 'send', purpose: 'change_phone', phone: OTHER }]])
            && w.srv.users.A.phone === OLD && ui.has(OLD) && ui.has('ويبقى رقمك الحالي كما هو') && codeField(ui).length === 1 && w.alerts.length === 0;
        const sofar = w.srv.log.length;
        await ui.press(k.cancel);
        const closed = codeField(ui).length === 0 && ui.has(OLD) && w.srv.log.length === sofar && w.srv.users.A.phone === OLD && w.app.user.phone === OLD;
        await ui.press(k.row);
        return { k_wait, k_close: closed && codeField(ui).length === 0 && ui.input('05xxxxxxxx').props.value === OLD && ui.input(k.pw).props.value === '' && w.alerts.length === 0 };
    },
    k_early: async (patched) => {
        const w = await card(patched);
        w.srv.next('rows:users', async (go) => { await w.ui.press(k.name); return reply(...go()); });
        await save(w);
        return { k_early: eq(w.asked(), ['token', 'rows:users']) && w.srv.sms.length === 0 && w.srv.users.A.phone === OLD && w.ui.inputs(k.newName).length === 1 && w.alerts.length === 0 };
    },
    k_gone: async (patched) => {
        const w = await card(patched);
        w.srv.next(FN, async (go) => { const out = go(); await w.ui.press(k.email); w.ui.type(w.ui.input(k.pw), 'كلمةٌ تُكتب'); return reply(...out); });
        await save(w);
        const field = w.ui.inputs(k.pw)[0], kept = !!field && field.props.value === 'كلمةٌ تُكتب' && w.ui.inputs('you@example.com').length === 1;
        await w.ui.press(k.row);
        return { k_gone: calls(w).length === 1 && kept && codeField(w.ui).length === 0 && w.ui.input('05xxxxxxxx').props.value === OLD && w.srv.users.A.phone === OLD && w.alerts.length === 0 };
    },
    k_done: async (patched) => {
        const w = await waiting(patched);
        await enter(w, w.code());
        return { k_done: eq(w.asked(), ['token', 'rows:users', `${FN}:send`, `${FN}:verify`, 'rows:users']) && w.srv.users.A.phone === OTHER && w.app.user.phone === OTHER && w.app.user.contactPhone === OTHER
            && eq(w.mirrored, [`A:${OTHER}`]) && eq(w.alerts, [SAVED_TOO]) && codeField(w.ui).length === 0 && w.ui.has(OTHER) && w.srv.wrong.length === 0 };
    },
    k_own: async (patched) => {
        const w = await waiting(patched, { row: { contact_phone: '0111234567' } });
        await enter(w, w.code());
        return { k_own: w.srv.users.A.phone === OTHER && w.app.user.phone === OTHER && w.app.user.contactPhone === '0111234567' && patches(w).length === 0 && eq(w.alerts, [SAVED]) };
    },
    k_failed: async (patched) => {
        const w = await waiting(patched);
        for (let i = 0; i < 5; i++) await enter(w, '111111');
        return { k_failed: calls(w, 'verify').length === 5 && w.srv.users.A.phone === OLD && w.app.user.phone === OLD && patches(w).length === 0 && codeField(w.ui).length === 0 && w.ui.buttons(t.send).length === 1 };
    },
    k_taken: async (patched) => {
        const w = await waiting(patched, { to: B_PHONE, others: B }), field = w.ui.inputs('05xxxxxxxx')[0];
        return { k_taken: w.alerts.length === 1 && w.alerts[0].startsWith('فشل الحفظ: هذا الرقم مسجَّل لحساب آخر') && codeField(w.ui).length === 0 && !!field && field.props.value === B_PHONE && w.srv.users.A.phone === OLD };
    },
    k_before: async (patched) => {
        const w = await card(patched, { others: B });
        w.srv.next('rows:users', async (go) => { const out = go(); await w.signIn('B'); return reply(...out); });
        await save(w);
        return { k_before: calls(w).length === 0 && patches(w).length === 0 && w.alerts.length === 1 && /تبدّل الحساب/.test(w.alerts[0]) && w.srv.users.A.phone === OLD && w.srv.users.B.phone === B_PHONE };
    },
    k_bound: async (patched) => {
        const w = await card(patched, { others: B }), real = w.supabase.auth.getSession.bind(w.supabase.auth);
        let armed = false;
        w.supabase.auth.getSession = async () => { const r = await real(); if (armed) { armed = false; await w.signIn('B'); } return r; };
        w.srv.next('rows:users', (go) => { armed = true; return reply(...go()); });
        await save(w);
        return { k_bound: calls(w).length === 1 && calls(w)[0].who === 'A' && !armed };
    },
    k_after: async (patched) => {
        const w = await waiting(patched, { others: B });
        w.srv.next(FN, async (go) => { const out = go(); await w.switchTo('B'); return reply(...out); });
        await enter(w, w.code()); await w.pass(1);
        return { k_after: w.srv.users.A.phone === OTHER && w.srv.users.B.phone === B_PHONE && w.app.user.id === 'B' && w.app.user.phone === B_PHONE && w.mirrored.length === 0 && patches(w).length === 0
            && w.alerts.length === 1 && w.alerts[0].includes('في الحساب الذي طلبتَه له') };
    },
    k_mid: async (patched) => {
        const w = await waiting(patched, { others: B });
        w.srv.next('rows:users', async (go) => { const out = go(); await w.switchTo('B'); return reply(...out); });
        await enter(w, w.code()); await w.pass(1);
        return { k_mid: w.srv.users.A.phone === OTHER && w.app.user.id === 'B' && w.app.user.phone === B_PHONE && w.mirrored.length === 0 && w.alerts.length === 1 && w.alerts[0].includes('في الحساب الذي طلبتَه له') };
    },
    k_other: async (patched) => {
        let w = await waiting(patched);
        await w.ui.press(k.name);
        w.ui.type(w.ui.input(k.newName), 'سالم الجديد');
        await w.ui.press(k.saveName);
        const named = w.srv.users.A.name === 'سالم الجديد' && w.srv.users.A.phone === OLD;
        w = await waiting(patched);
        w.srv.next(FN, async (go) => { await w.ui.press(k.name); w.ui.type(w.ui.input(k.newName), 'اسمٌ يُكتب'); return reply(...go()); });
        await enter(w, w.code()); await w.pass(1);
        const typed = w.ui.inputs(k.newName)[0];
        return { k_other: named && w.app.user.phone === OTHER && !!typed && typed.props.value === 'اسمٌ يُكتب' && eq(w.alerts, [SAVED_TOO]) };
    },
    k_cancel: async (patched) => {
        const w = await waiting(patched), before = w.ui.ready(k.cancel);
        let during = null;
        w.srv.next(FN, (go) => { during = w.ui.button(k.cancel).props.disabled; return reply(...go()); });
        await enter(w, w.code());
        return { k_cancel: before && during === true && w.srv.users.A.phone === OTHER };
    },
    k_unread: async (patched) => {
        const w = await waiting(patched);
        w.srv.next('rows:users', { status: 503, body: { message: 'down' } });
        await enter(w, w.code()); await w.pass(20);
        return { k_unread: w.srv.users.A.phone === OTHER && w.alerts.length === 1 && w.alerts[0].startsWith(SAVED) && /حدّث الصفحة/.test(w.alerts[0]) && patches(w).length === 0 };
    },
    k_serverOff: async (patched) => {
        const w = await card(patched);
        w.srv.on = false;
        await save(w);
        return { k_serverOff: eq(patches(w).map((r) => r.body), [BOTH]) && eq(w.alerts, [SAVED_TOO]) && codeField(w.ui).length === 0 && w.srv.users.A.phone === OTHER };
    },
    k_stale: async (patched) => {
        const run = async (lang) => { const s = await card(patched, { stored: { enabled: false }, lang }); await save(s, lang); return { said: s.alerts, phone: s.srv.users.A.phone }; };
        const [ar, en] = [await run('ar'), await run('en')];
        return { k_stale: ar.phone === OLD && en.phone === OLD && ar.said.length === 1 && ar.said[0].startsWith('فشل الحفظ: لم يُحفظ رقم الجوال') && !latin(ar.said[0]) && en.said.length === 1 && en.said[0].startsWith('Save failed: The mobile number was not saved') && !arabic(en.said[0]) };
    },
};

const SCENES = Object.entries({ ...settings, ...texts, ...register, ...completion, ...account }).map(([keys, run]) => ({ keys: keys.split(' '), run }));
/** المشاهدُ التي تُجيب عن هذه الأسماء — أو كلُّها. ومشهدٌ لم يجد زرَّه أو حقلَه سقط، ويُقال لماذا. */
const play = async (patched, wanted = null) => {
    const got = {}, why = {};
    for (const s of SCENES.filter((x) => !wanted || x.keys.some((key) => wanted.includes(key)))) {
        try { Object.assign(got, await s.run(patched)); } catch (e) { s.keys.forEach((key) => { got[key] = false; why[key] = e.message; }); }
    }
    return { got, why };
};

/* ═══ الكسرات: [ما كُسر، الملفّ، [من، إلى]…، ما يجب أن يسقط، ما يجب أن يبقى] ═══ */
const BREAKS = [
    ['قيمةٌ «صحيحةٌ» لا `true` تُشغّله', SETTINGS, [['(value || {}).enabled === true });\n', '!!(value || {}).enabled });\n']], ['s_off'], ['s_on']],
    ['مشغَّلٌ قبل أن يُقرأ', SETTINGS, [['    merchantPhoneOtp: false,\n', '    merchantPhoneOtp: true,\n']], ['s_off'], ['s_on']],
    ['لا يُطلب مع الإعدادات', SETTINGS, [["    'merchant_phone_otp',\n", '']], ['s_on'], ['s_off']],

    ['جسمُ الرفض لا يُقرأ', SERVICE, [["if (typeof res?.json === 'function') return", "if (typeof res?.json === 'never') return"]], ['t_said', 't_time', 't_line', 't_left'], ['r_send', 'r_hang']],
    ['رمزٌ لا نعرفه «تحقّق من اتصالك»', SERVICE, [["code as OtpCode : 'UNKNOWN'", "code as OtpCode : 'NO_ANSWER'"]], ['t_line', 't_said'], ['t_time', 't_left']],
    ['المدّةُ مكتوبةٌ لا مقروءة', SERVICE, [['resendIn: count(a.srv.resend_in)', 'resendIn: 60']], ['r_count'], ['r_send', 't_time']],
    ['وعمرُ الرمز كذلك', SERVICE, [['expiresIn: count(a.srv.expires_in)', 'expiresIn: 300']], ['r_send'], ['r_count']],
    ['ومهلةُ «انتظر» كذلك', SERVICE, [['wait: count(srv?.retry_after)', 'wait: 60']], ['t_time', 'r_wait'], ['t_said', 'r_count']],
    ['نجاحٌ بلا إثبات', SERVICE, [["return purpose === 'register' && !proof ? refusal('UNKNOWN') : { ok: true, proof };", 'return { ok: true, proof };']], ['t_proof'], ['r_sign', 't_line']],
    ['«قد يتأخّر» تُقال «أرسلنا»', SERVICE, [['sure: a.srv.uncertain !== true', 'sure: true']], ['r_unsure'], ['r_send']],
    ['لا يُسأل لمن الجلسة', SERVICE, [["            if (session.user?.id !== owner) return refusal('ACCOUNT_CHANGED');\n", '']], ['k_before'], ['k_wait', 'k_bound']],
    ['والطلبُ باسم الحاضر لحظةَ الإرسال', SERVICE, [['headers = { Authorization: `Bearer ${session.access_token}` };', 'headers = {};']], ['k_bound'], ['k_before', 'k_wait']],
    ['انتظارٌ بلا سقف', SERVICE, [['(await settledOrTimeout(askOnce(body, owner), ANSWER_CAP_MS)) ??', '(await askOnce(body, owner)) ??']], ['r_hang'], ['r_send']],

    ['حالُ الرقم تبقى لغيره', HOOK, [['const live = step.key && isFor(step, key, owner) ? step : START;', 'const live = step;'], ['setStep(prev => (prev.key && !isFor(prev, key, owner) ? START : prev));', '']], ['r_change', 'c_switch'], ['r_gate', 'r_sign']],
    ['والعودةُ إليه تُعيد نجاحَه', HOOK, [['setStep(prev => (prev.key && !isFor(prev, key, owner) ? START : prev));', '']], ['r_back'], ['r_change', 'c_switch', 'r_gate']],
    ['وصاحبُه لا يُسأل', HOOK, [['s.key === key && s.owner === owner;', 's.key === key;']], ['c_switch'], ['r_change', 'c_new']],
    ['جوابٌ قديمٌ يُكتب', HOOK, [['setStep(prev => (prev.run === run ? afterVerify(prev, reply, Date.now()) : prev));', 'setStep(prev => afterVerify({ ...prev, key: live.key, owner: live.owner }, reply, Date.now()));']], ['r_late'], ['r_gate', 'r_type']],
    ['الأرقامُ العربيّةُ لا تُقرأ', HOOK, [["toLatinDigits(raw).replace(/\\D/g, '')", "String(raw).replace(/\\D/g, '')"]], ['r_type'], ['r_gate']],
    ['«أُطفئ» من الخادم لا تُسمع', HOOK, [['        if (otpNotNeeded(reply)) setOff(true);\n        return reply;', '        return reply;']], ['r_serverOff'], ['r_send', 'k_serverOff']],
    ['«انتظر» تُغلق الخانة', HOOK, [["new Set<OtpCode>(['WAIT', 'HOURLY_LIMIT', 'NO_ANSWER'])", "new Set<OtpCode>(['NO_ANSWER'])"]], ['r_wait'], ['r_hang']],
    ['ولا جوابَ كذلك', HOOK, [["new Set<OtpCode>(['WAIT', 'HOURLY_LIMIT', 'NO_ANSWER'])", "new Set<OtpCode>(['WAIT', 'HOURLY_LIMIT'])"]], ['r_hang'], ['r_wait']],
    ['رمزٌ انتهى تبقى خانتُه', HOOK, [["new Set<OtpCode>(['NO_CODE', 'EXPIRED', 'TOO_MANY_ATTEMPTS'])", "new Set<OtpCode>(['NO_CODE'])"]], ['r_expired', 'r_wrong', 'k_failed'], ['r_retry']],
    ['ضاع الجوابُ فضاع ما كُتب', HOOK, [["code: gone || r.code === 'WRONG_CODE' ? '' : prev.code,", "code: '',"]], ['r_retry'], ['r_wrong']],

    ['«إعادة الإرسال» لا تنتظر العدّ', STEP, [['useSecondsLeft(otp.resendAt) > 0 || !ready', 'useSecondsLeft(otp.resendAt) > 1e9 || !ready']], ['r_count', 'r_wait'], ['r_send']],
    ['الصفحةُ تُبدَّل ورمزٌ منتظَر', STEP, [["data-keep-page={otp.stage === 'sent' || otp.busy === 'send' ? '' : undefined}", 'data-keep-page={undefined}']], ['r_keep', 'r_english'], ['r_gate']],
    ['ولا تُبدَّل أبداً', STEP, [["data-keep-page={otp.stage === 'sent' || otp.busy === 'send' ? '' : undefined}", 'data-keep-page=""']], ['r_keep'], ['r_gate', 'r_english']],
    ['والمؤشّرُ يُنزع ممّن ذهب يُكمل', STEP, [['        if (!isHere()) return;\n', '']], ['r_elsewhere'], ['r_field', 'r_focus', 'r_confirm']],
    ['ولا يعود بعد خطأ', STEP, [['    }, [otp.stage, otp.note]);', '    }, [otp.stage]);']], ['r_confirm'], ['r_field', 'r_focus']],
    ['وما يُكتب أثناء الإرسال يضيع', HOOK, [["prev.busy === 'verify' ? prev", 'prev.busy ? prev']], ['r_typing'], ['r_type', 'r_retry']],
    ['التركيزُ يُنزع من حقل الجوّال', STEP, [["else if (otp.note && (before === 'sent' || before === null))", "else if (before === 'sent')"]], ['r_focus'], ['r_field']],
    ['ولا ينتقل إلى الخانة', STEP, [["if (otp.stage === 'sent') codeRef.current?.focus();", "if (otp.stage === 'sent') void 0;"]], ['r_field', 'r_focus'], ['r_send']],
    ['العنوانُ لا يُربط بخانته', STEP, [['htmlFor="merchant-phone-code"', 'title=""']], ['r_field'], ['r_type']],
    ['زرٌّ لرقمٍ لا يلزمه', STEP, [["{!skip && otp.stage !== 'verified' &&", "{otp.stage !== 'verified' &&"]], ['c_same'], ['c_focus', 'c_new']],

    ['المشتري يُسأل في التسجيل', REGISTER, [["mode === 'form' && userType === 'seller' && !otp.off", "mode === 'form' && !!userType && !otp.off"]], ['r_buyer', 'r_turned'], ['r_gate', 'r_login']],
    ['والدخولُ كذلك', REGISTER, [["mode === 'form' && userType === 'seller' && !otp.off", '!otp.off']], ['r_buyer', 'r_turned', 'r_login'], ['r_off']],
    ['والمفتاحُ لا يُقرأ', REGISTER, [['const otpOn = platformSettings.merchantPhoneOtp && ', 'const otpOn = ']], ['r_off'], ['r_gate', 'r_buyer', 'r_login']],
    ['الزرُّ لا يُعطَّل', REGISTER, [['(!isLogin && !acceptedLegal) || phoneUnproven;', '(!isLogin && !acceptedLegal);']], ['r_gate', 'r_change', 'r_back', 'r_late', 'r_wrong', 'r_refused', 'r_english'], ['r_enter', 'r_sign']],
    ['مفتاحُ الإدخال يتجاوزه', REGISTER, [['            if (phoneUnproven) {\n', '            if (false) {\n']], ['r_enter'], ['r_gate', 'r_change']],
    ['الإثباتُ لا يُرسَل', REGISTER, [['                ...(otpOn ? { phone_proof: otp.proof } : {}),\n', '']], ['r_sign'], ['r_gate', 'r_off']],
    ['والدخولُ يُسقطه', AUTH, [['                    ...(userData.phone_proof ? { phone_proof: userData.phone_proof } : {}),\n', '']], ['r_sign'], ['r_gate', 'r_off']],
    ['التسجيلُ برمزٍ لم يصل', REGISTER, [['await captcha.spend(token => authService.signUpWithEmail(trimmedEmail, password, userData, token))', 'await authService.signUpWithEmail(trimmedEmail, password, userData, captchaToken)']], ['r_sign'], ['r_gate']],
    ['إثباتٌ مرفوضٌ يبقى «تم»', REGISTER, [['                    otp.reset();   // وإلّا', '                    // وإلّا']], ['r_refused', 'r_masked'], ['r_sign']],
    ['والسببُ المخفيُّ لا يُعرف', SERVICE, [['\\bP0043\\b|error saving new user/i', '\\bP0043\\b/i']], ['r_masked'], ['r_refused']],

    ['«أكمل بياناتك» تسأل المشتري', COMPLETE, [["platformSettings.merchantPhoneOtp && userType === 'seller' && !otp.off", 'platformSettings.merchantPhoneOtp && !otp.off']], ['c_buyer'], ['c_new', 'c_off']],
    ['ومفتاحُها لا يُقرأ', COMPLETE, [["platformSettings.merchantPhoneOtp && userType === 'seller'", "userType === 'seller'"]], ['c_off'], ['c_new', 'c_buyer', 'c_same']],
    ['و«متابعة» لا تُعطَّل', COMPLETE, [['!shopName.trim()) || phoneUnproven;', '!shopName.trim());']], ['c_new', 'c_have', 'c_focus', 'c_switch', 'c_refused'], ['c_buyer', 'c_same']],
    ['الواجهةُ لا تُحدَّث من الخادم', COMPLETE, [['        await refreshPhones(user.id).catch(() => undefined);', '        ']], ['c_have'], ['c_new']],
    ['وما كتبه لا يُحفظ', COMPLETE, [['if (name.trim() && (defaults.shop || shopName.trim())) await handleSubmit();', '']], ['c_have'], ['c_new']],
    ['رقمُ الحساب نفسُه يُسأل عنه', COMPLETE, [['const otpSkip = defaults.seller && samePhone(phone, user?.phone);', 'const otpSkip = false;']], ['c_same'], ['c_new', 'c_have']],
    ['والحقلُ يُعاد تركيبُه', COMPLETE, [["userType === 'seller' && !otp.off;", "userType === 'seller' && !otp.off && !(defaults.seller && samePhone(phone, user?.phone));"]], ['c_focus'], ['c_new', 'c_same']],
    ['وإثباتٌ قدُم يبقى «تم»', COMPLETE, [["            if (err?.reason === 'phone_not_verified') otp.reset();", '            ']], ['c_refused'], ['c_new']],

    ['البطاقةُ تكتب بلا تحقّق', CARD, [['            if (await askForCode(row, cleaned, owner, at)) return;\n', '']], ['k_wait', 'k_close', 'k_done'], ['k_off', 'k_buyer']],
    ['وتسأل المشتري', CARD, [["|| row.userType === 'buyer') return false;", ') return false;']], ['k_buyer'], ['k_wait', 'k_off']],
    ['وتكتب الرقمَ ثانيةً', CARD, [['await refreshPhones(job.owner).catch(() => null);', 'await updateProfile(job.patch, job.owner).then(() => refreshPhones(job.owner)).catch(() => null);']], ['k_done', 'k_own'], ['k_wait', 'k_cancel']],
    ['رقمٌ لغيره يفتح الخطوة', CARD, [['        if (otpFixFirst(sent)) throw new LocalizedError(otpRefusalText(sent)[isRTL ? 0 : 1]);\n', '']], ['k_taken', 'k_before'], ['k_wait']],
    ['والرسالةُ تُطلب لقسمٍ أُغلق', CARD, [['        if (visit.current !== at) return true;\n', '']], ['k_early'], ['k_wait', 'k_gone']],
    ['وخطوتُها تُفتح على غيره', CARD, [['        if (visit.current === at) { setPending(', '        { setPending(']], ['k_gone'], ['k_wait', 'k_early', 'k_close']],
    ['«إلغاء» يعمل لحظةَ التحقّق', CARD, [["<button onClick={close} disabled={busy || otp.busy === 'verify'}", '<button onClick={close} disabled={busy}']], ['k_cancel'], ['k_done']],
    ['والجوابُ المتأخّرُ يُغلق ما فُتح بعده', CARD, [["setOpen(o => (o === 'phone' && openFor.current === job.owner ? null : o));", 'setOpen(null);']], ['k_other'], ['k_done']],
    ['وتعذُّرُ القراءة «فشلَ الحفظ»', CARD, [['await refreshPhones(job.owner).catch(() => null);', 'await refreshPhones(job.owner);']], ['k_unread', 'k_after', 'k_mid'], ['k_done']],

    ['رقمُ الأوّل في شاشة الثاني', WRITES, [["        const row = await readAccountBasics(expectId);\n        if (!still()) throw new ProfileWriteError('account_changed');\n", '        const row = await readAccountBasics(expectId);\n']], ['k_mid'], ['k_after', 'k_done']],
    ['وصفحةُ المتجر لا تعرف الجديد', WRITES, [['        mirrorStoreContact?.(expectId, row.contactPhone);\n', '']], ['k_done'], ['k_own']],
    ['رفضُ القاعدة «تعذّر الحفظ»', ROWS, [["    if (code === 'P0043' || (code === 'P0001' && hint === 'P0043')) return new ProfileWriteError('phone_not_verified', err);\n", '']], ['t_db', 'k_stale', 'c_refused'], ['k_off']],
    ['وفي الدخول كذلك', TEXTS, [['if (/PHONE_NOT_VERIFIED|\\bP0043\\b/.test(', 'if (/NEVER/.test(']], ['t_db', 'r_stale'], ['k_stale']],
];

let passed = 0, failed = 0, ended = false;
const say = (ok, name, why = '') => { if (ok) passed++; else failed++; console.log(`  ${ok ? '✓' : '✗'} ${name}${ok || !why ? '' : `\n      ${why}`}`); };
process.on('beforeExit', () => { if (!ended) { console.log('✗ توقّف الاختبارُ قبل نهايته'); process.exitCode = 1; } });

(async () => {
    console.log('\n📱 إثباتُ جوّال التاجر — ما تفعله الشاشات');
    const { got, why } = await play({});
    for (const [key, name] of Object.entries(NAMES)) say(got[key] === true, name, `${key}: ${why[key] || got[key]}`);
    say(eq(Object.keys(got).sort(), Object.keys(NAMES).sort()), 'ولكلّ مشهدٍ اسمُه ولكلّ اسمٍ مشهدُه', Object.keys({ ...got, ...NAMES }).filter((key) => !(key in got) || !(key in NAMES)).join());

    console.log('\n🔨 كسراتٌ مقصودة — يسقط المقصودُ ويبقى ما سُمّي معه');
    for (const [what, file, edits, mustFail, mustPass] of BREAKS) {
        let src = read(file), missing = '';
        for (const [from, to] of edits) { if (src.split(from).length !== 2) missing = from; src = src.replace(from, () => to); }
        if (missing) { say(false, what, `مرساةُ الكسرة ليست واحدة: ${missing.slice(0, 80)}`); continue; }
        const { got: r, why: threw } = await play({ [file]: src }, [...mustFail, ...mustPass]);
        const still = mustFail.filter((key) => r[key] !== false), fell = mustPass.filter((key) => r[key] !== true);
        say(!still.length && !fell.length, what, `بقي ما يجب سقوطُه: ${still.join() || '—'} · سقط ما يجب بقاؤه: ${fell.map((key) => `${key} ${threw[key] || ''}`).join() || '—'}`);
    }
    ended = true;
    const whole = passed + failed === Object.keys(NAMES).length + 1 + BREAKS.length;
    console.log(`\n${failed || !whole ? '❌' : '✅'} ${passed} ناجح · ${failed} فاشل\n`);
    process.exitCode = failed || !whole ? 1 : 0;
})().catch((e) => { ended = true; console.error('✗ تعذّر التشغيل:', e); process.exitCode = 1; });
