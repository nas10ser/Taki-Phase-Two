#!/usr/bin/env node
/**
 * تعديلُ بيانات الحساب — رسائلُه وقراراتُه، **تنفيذيّ** (v17.32)
 * ═══════════════════════════════════════════════════════════════════════════
 * طلبُ ناصر: «عند تعديل بيانات المستخدم كلمة السر والايميل ورقم الجوال والاسم تأكّد أنه يتم التعديل
 * بشكلٍ كامل وصحيح». وما يحرسه هذا الملفّ هو ما يقوله التطبيقُ لصاحب الحساب في كلّ حالةٍ قِيست:
 *
 *   • ردودُ GoTrue **مسجَّلةٌ من خادمٍ حقيقيّ** (`fixtures/gotrue-account-responses.json`: سياسةُ كلمة السرّ
 *     كالإنتاج، وتغييرُ البريد الآمن مفعَّلٌ كالإنتاج) وتمرّ في `handleError` من auth-js **نفسِها** — أي
 *     الخطأُ الذي يصل `AccountSettingsCard` كما يصلها في المتصفّح، لا كائنٌ مصنوعٌ باليد.
 *   • `src/utils/accountEdit.ts` و`src/utils/emailChangeLanding.ts` مترجمَين بـ`transpileModule`.
 *   • ومصادرُ الحقيقة تُقرأ من مواضعها لا من ذاكرة الاختبار: رموزُ `merchant_request_store_name` وسقفُه من
 *     لقطة عقل القاعدة الحيّة، واسمُ زرّ الشكوى من التذييل الذي يرسمه، وصيغةُ البريد المصطنع من
 *     `telegram-auth` التي تصنعه.
 *   • وعناوينُ رسائل GoTrue: ما يقرؤه الخادمُ (`docker-compose.taki.yml`) = نسخةُ المرجع (`subjects.env`)، وعنوانُ
 *     تغيير البريد = عنوانُ رسالته. 🔴 ومن compose لا يُقرأ إلّا سطورُ العناوين — فيه سرّ.
 *
 * ── واختبارُ الاختبار مُدمَج: كسراتٌ تُحقن في المصدر الحقيقيّ، ويجب أن يسقط بكلٍّ منها **ما يخصّها
 *    وحده** (مجموعةُ الساقطين تُطابَق تماماً)، والمرساةُ فريدةٌ أو يتوقّف الفحص — فكسرةٌ لا تُحقن تمرّ.
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const ROOT = path.join(__dirname, '..');
const ts = require(path.join(ROOT, 'node_modules/typescript'));
const { handleError } = require(path.join(ROOT, 'node_modules/@supabase/auth-js/dist/main/lib/fetch.js'));
const FX = require('./fixtures/gotrue-account-responses.json');

// 🔴 وعدٌ لا يُحسم يُفرغ حلقةَ الأحداث فيخرج Node بصفرٍ صامت — والتعلّقُ فشل.
let finished = false;
process.on('beforeExit', () => {
    if (finished) return;
    console.log('  ✗ تعلّق الاختبار: وعدٌ لم يُحسم — والتعلّقُ فشلٌ لا نجاح');
    process.exit(1);
});

/* ═════════════════════ تحميلُ المصدر الحقيقيّ مع كسراتٍ اختياريّة ═════════════════════ */
const FILES = {
    footer: 'src/components/SiteFooter.tsx',
    db: 'supabase/schema/10-live-db-logic.sql',
    tg: 'supabase/functions/telegram-auth/index.ts',
    card: 'src/components/AccountSettingsCard.tsx',
    app: 'src/App.tsx',
    register: 'src/pages/Register.tsx',
    tpl: 'supabase/email-templates/email_change.html',
    env: 'supabase/email-templates/subjects.env',
    compose: 'supabase/email-templates/docker-compose.taki.yml',
};
// 🔴 ملفُّ compose يحمل سرّاً: لا يبقى منه في الذاكرة إلّا سطورُ عناوين البريد، فلا يبلغ تفصيلٌ ولا خطأٌ غيرَها.
const subjectLines = (text) => text.split('\n').filter((l) => /^\s*GOTRUE_MAILER_SUBJECTS_[A-Z_]+:/.test(l)).join('\n');
const load = (mutations = {}) => {
    const used = new Set();
    const read = (rel) => {
        let code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        for (const { anchor, to } of mutations[rel] || []) {
            if (code.split(anchor).length - 1 !== 1) throw new Error(`مرساةُ الكسرة ليست فريدة في ${rel} — الكسرةُ غيرُ موثوقة`);
            code = code.replace(anchor, () => to);
            used.add(rel + '\u0000' + anchor);
        }
        return code;
    };
    const cache = new Map();
    const loadTs = (abs) => {
        if (cache.has(abs)) return cache.get(abs).exports;
        const js = ts.transpileModule(read(path.relative(ROOT, abs)), {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true },
        }).outputText;
        const mod = { exports: {} };
        cache.set(abs, mod);
        const req = (id) => {
            if (id.startsWith('.')) {
                const base = path.join(path.dirname(abs), id);
                for (const ext of ['.ts', '.tsx']) if (fs.existsSync(base + ext)) return loadTs(base + ext);
            }
            return Module.createRequire(abs)(id);
        };
        new Function('module', 'exports', 'require', js)(mod, mod.exports, req);
        return mod.exports;
    };
    const A = loadTs(path.join(ROOT, 'src/utils/accountEdit.ts'));
    const L = loadTs(path.join(ROOT, 'src/utils/emailChangeLanding.ts'));
    const src = Object.fromEntries(Object.entries(FILES).map(([k, rel]) => [k, k === 'compose' ? subjectLines(read(rel)) : read(rel)]));
    const want = Object.values(mutations).flat().length;
    if (used.size !== want) throw new Error('كسرةٌ لم تُحقن — الفحصُ غيرُ موثوق');
    return { A, L, src };
};

/* global Response */
// 🪤 عالميٌّ في نود ١٨+ ويغيب عن قائمة المدقّق لسكربتات Node — فيُعلَن هنا لا في الإعداد العامّ (درسُ v17.25).

/* ═════════════════════ أدوات ═════════════════════ */
const ARABIC = /[\u0600-\u06FF]/;
/** نصٌّ عربيٌّ لا يحمل حرفاً لاتينيّاً — بعد نزع العناوين التي يذكرها عمداً. */
const pureAr = (s) => ARABIC.test(s) && !/[A-Za-z]/.test(String(s).replace(/\S+@\S+/g, ''));
const pureEn = (s) => /[A-Za-z]/.test(s) && !ARABIC.test(s);
/** يُمرّر ردَّ GoTrue المسجَّل في `handleError` من auth-js — يُعيد الخطأَ الذي ترميه المكتبة. */
const replay = async (name) => {
    const r = FX.responses[name];
    if (!r) throw new Error(`لا ردَّ مسجَّلاً باسم ${name}`);
    const res = new Response(JSON.stringify(r.body), {
        status: r.status, headers: { 'content-type': 'application/json', 'x-supabase-api-version': r.apiVersion },
    });
    try { await handleError(res); } catch (e) { return e; }
    throw new Error('handleError لم يرمِ');
};
/** ما ترميه المكتبةُ حين لا يصل الطلب أصلاً (fetch يرفض) — نفسُ المسار في `_request`. */
const networkError = async (message) => { try { await handleError(new TypeError(message)); } catch (e) { return e; } return null; };
/** ما ترميه حين يردّ الوسيطُ (Caddy/Kong) بـ5xx والخادمُ يُعاد تشغيلُه — جسمٌ لا يُقرأ أصلاً. */
const gatewayError = async (status) => {
    try { await handleError(new Response('<html>Bad Gateway</html>', { status, headers: { 'content-type': 'text/html' } })); } catch (e) { return e; }
    return null;
};
const hashAt = (s) => String(s).slice(String(s).indexOf('#'));

/* ═════════════════════ الفحوص ═════════════════════ */
const suite = async ({ A, L, src }) => {
    const out = [];
    const check = (id, ok, detail) => out.push({ id, ok: !!ok, detail });
    const T = (e, en = false) => A.accountErrorText(e, en);

    // ── ① أخطاءُ GoTrue كما تصل الشاشة ───────────────────────────────────────────
    const rate = await replay('over_email_send_rate_limit');
    check('rate:wire', rate.code === 'over_email_send_rate_limit' && rate.status === 429 && /after 59 seconds/.test(rate.message),
        `${rate.name} ${rate.status} ${rate.code} «${rate.message}»`);
    check('rate:ar59', pureAr(T(rate)) && T(rate).includes('59 ثانية') && T(rate).startsWith('لأمان حسابك'), T(rate));
    check('rate:en59', pureEn(T(rate, true)) && T(rate, true).includes('wait 59s'), T(rate, true));
    const sec = (n) => Object.assign(Object.create(rate), { message: `For security purposes, you can only request this after ${n} seconds.` });
    check('rate:gen2', T(sec(2)).includes('قبل مرور ثانيتين'), T(sec(2)));
    check('rate:one', T(sec(1)).includes('قبل مرور ثانية واحدة') && !/\b1\b/.test(T(sec(1))), T(sec(1)));
    check('rate:few10', T(sec(10)).includes('قبل مرور 10 ثوانٍ'), T(sec(10)));
    check('rate:zero', pureAr(T(sec(0))) && T(sec(0)).includes('انتظر قليلاً'), T(sec(0)));
    // نصُّ الحدّ العامّ للبريد (`EmailRateLimitExceeded` في mail.go) بالرمز نفسِه وبلا عدد.
    const global = Object.assign(Object.create(rate), { message: 'email rate limit exceeded' });
    check('rate:global', T(global) === 'لأمان حسابك انتظر قليلاً قبل إرسال طلبٍ جديد.', T(global));
    const noCode = { message: rate.message };
    check('rate:nocode', T(noCode) === T(rate) && pureAr(T(noCode)), T(noCode));

    const exists = await replay('email_exists');
    check('exists', T(exists) === 'هذا البريد مسجَّل لحساب آخر.' && T(exists, true) === 'This email belongs to another account.', `${exists.code}: ${T(exists)}`);
    const same = await replay('same_password');
    check('same', T(same) === 'كلمة السر الجديدة مطابقة للحالية — اختر غيرها.' && pureEn(T(same, true)), `${same.code}: ${T(same)}`);
    const weakC = await replay('weak_password_characters');
    const weakL = await replay('weak_password_length_and_characters');
    check('weak:wire', weakC.name === 'AuthWeakPasswordError' && weakC.code === 'weak_password', `${weakC.name} ${weakC.code}`);
    check('weak:chars', T(weakC) === 'كلمة السر لا تستوفي الشروط الخمسة — راجع القائمة أسفل الحقل.', T(weakC));
    check('weak:len', T(weakL) === T(weakC), T(weakL));
    const pwned = { name: 'AuthWeakPasswordError', code: 'weak_password', message: 'Password is known to be weak and easy to guess, please choose a different one.' };
    check('weak:pwned', T(pwned).startsWith('🔓') && pureAr(T(pwned).replace('🔓', '')), T(pwned));

    const captcha = await replay('captcha_failed_no_token');
    check('captcha', T(captcha) === A.CAPTCHA_UNFINISHED_TEXT[0] && T(captcha, true) === A.CAPTCHA_UNFINISHED_TEXT[1], `${captcha.code}: ${T(captcha)}`);
    // 🪤 الودجتُ غيرُ مرئيٍّ عندنا: لا «علامةَ صحٍّ» تُنتظر — في أيّ نصٍّ من الثلاثة (الحساب · الدخول مرّتين).
    check('captcha:noTick', !/علامة الصح|green tick/.test(A.CAPTCHA_UNFINISHED_TEXT.join(' ') + src.register),
        'نصٌّ يأمر بانتظار علامةٍ لا تُرسم');

    for (const [id, msg] of [['net:chrome', 'Failed to fetch'], ['net:safari', 'Load failed'], ['net:firefox', 'NetworkError when attempting to fetch resource.']]) {
        const e = await networkError(msg);
        check(id, e && e.name === 'AuthRetryableFetchError' && T(e) === 'لا اتصال بتاكي، فلم يتغيّر شيء. تحقّق من الاتصال وأعد المحاولة.', `${e && e.name} ${e && e.status}: ${T(e)}`);
    }
    const gw = await gatewayError(503);
    check('net:5xx', gw && gw.message === '{}' && T(gw) === 'تاكي لا تستجيب الآن، فلم يتغيّر شيء. أعد المحاولة بعد قليل.'
        && pureEn(T(gw, true)), `${gw && gw.name} ${gw && gw.status} «${gw && gw.message}» ⇒ ${T(gw)}`);

    const dup = { code: '23505', message: 'duplicate key value violates unique constraint "users_phone_key"' };
    check('phone:dup', T(dup) === 'رقم الجوال مسجَّل لحساب آخر.', T(dup));
    const written = { name: 'ProfileWriteError', message: 'Too many changes to this name' };
    check('profileWrite:passthrough', T(written) === written.message, T(written));
    const unknown = { message: 'Something new the server says' };
    check('raw:unknown', T(unknown) === unknown.message, T(unknown));

    // ── ② «كلمةُ السرّ غيرُ صحيحة» لِما رُفض لأجلها وحده ──────────────────────────
    const wrong = await replay('invalid_credentials');
    check('wrongpw:yes', A.isWrongPassword(wrong) && A.isWrongPassword({ message: 'Invalid login credentials' }), `${wrong.code}`);
    check('wrongpw:no', ![captcha, rate, await networkError('Failed to fetch'), gw, weakC].some((e) => A.isWrongPassword(e)),
        'فشلٌ ليس سببُه الكلمة يُعدّ «كلمةً خاطئة»');

    // ── ③ طلبُ تغيير اسم المتجر: كلُّ رمزٍ تُرجعه القاعدةُ له نصُّه ───────────────
    const fnStart = src.db.indexOf('FUNCTION public.merchant_request_store_name(');
    const body = fnStart < 0 ? '' : src.db.slice(fnStart, src.db.indexOf('$function$', src.db.indexOf('AS $function$', fnStart) + 13));
    const codes = [...new Set([...body.matchAll(/'error',\s*'([A-Z_]+)'/g)].map((m) => m[1]))];
    const fallback = A.renameRequestText('__unknown__', false);
    const unmapped = codes.filter((c) => A.renameRequestText(c, false) === fallback || A.renameRequestText(c, true) === A.renameRequestText('__unknown__', true));
    check('rename:codes', codes.length >= 7 && unmapped.length === 0, `رموزُ القاعدة: ${codes.join(' · ')} — بلا نصّ: ${unmapped.join(' · ') || '—'}`);
    check('rename:unknown', [null, undefined, '', 'NOPE'].every((c) => A.renameRequestText(c, false) === fallback && pureAr(fallback)), fallback);
    const cap = body.match(/length\(v_name\)\s*<\s*(\d+)\s+OR\s+length\(v_name\)\s*>\s*(\d+)/);
    const toLatin = (s) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    const badAr = A.renameRequestText('BAD_NAME', false), badEn = A.renameRequestText('BAD_NAME', true);
    const enCap = badEn.match(/(\d+)\D+(\d+)/);
    const cardCap = src.card.match(/placeholder=\{isRTL \? 'اسم المتجر' : 'Shop name'\} maxLength=\{(\d+)\}/);
    check('rename:cap', cap && cap[1] === '2' && badAr.includes('حرفين') && toLatin(badAr).includes(`و${cap[2]} حرفاً`)
        && enCap && enCap[1] === cap[1] && enCap[2] === cap[2] && cardCap && cardCap[1] === cap[2],
        `القاعدة ${cap && cap.slice(1).join('–')} · النصّ «${badAr}» / «${badEn}» · حقلُ البطاقة ${cardCap && cardCap[1]}`);

    // ── ④ حسابُ تيليجرام بلا كلمة سرّ ──────────────────────────────────────────
    // v17.33 — النطاقُ ثابتٌ مسمّى في الدالّة (`SYNTHETIC_EMAIL_HOST`)، والقالبُ يبنيه منه: يُقرأ الاثنان، فلا يمرّ
    //   الفحصُ على قالبٍ لم يعد يستعمل الثابت ولا على ثابتٍ لا يعرفه الموقع.
    const host = (src.tg.match(/const SYNTHETIC_EMAIL_HOST = "([^"]+)";/) || [])[1];
    const tpl = (src.tg.match(/`(tg\$\{telegramId\}@\$\{SYNTHETIC_EMAIL_HOST\})`/) || [])[1];
    const made = host && tpl && tpl.replace('${telegramId}', '5512345678').replace('${SYNTHETIC_EMAIL_HOST}', host);
    check('synthetic:made', made && A.isSyntheticAuthEmail(made), `telegram-auth يصنع «${tpl}» على «${host}» ⇒ ${made}`);
    // القديمُ `telegram.taki.app` يبقى معروفاً: حسابٌ لم تبلغه الهجرة، أو جلسةٌ تحمل رمزاً أقدم منها.
    check('synthetic:pos', ['TG42@Telegram.Taki.Invalid', ' tg7@telegram.taki.invalid ', 'TG42@Telegram.Taki.App', ' tg7@telegram.taki.app ']
        .every((x) => A.isSyntheticAuthEmail(x)), 'النطاقان · حالةُ الحروف والمسافات');
    const negs = ['evil-tg1@telegram.taki.invalid', 'tg1@telegram.taki.invalid.evil.com', 'tg@telegram.taki.invalid', 'tg1x@telegram.taki.invalid',
        'evil-tg1@telegram.taki.app', 'tg1@telegram.taki.app.evil.com', 'tg@telegram.taki.app', 'tg1x@telegram.taki.app',
        'tg1@telegram-taki.app', 'tg1@telegram.taki.com', '0551234567@taki.invalid', 'someone@example.com', '', null, undefined];
    check('synthetic:neg', negs.every((x) => !A.isSyntheticAuthEmail(x)), negs.filter((x) => A.isSyntheticAuthEmail(x)).join(' · '));

    // ── ⑤ العائدُ من رابطَي تغيير البريد (المسجَّلَين من GoTrue) ───────────────────
    check('landing:half', L.emailChangeLanding(hashAt(FX.redirects.firstLink)) === 'half', FX.redirects.firstLink);
    check('landing:done', L.emailChangeLanding(hashAt(FX.redirects.secondLink)) === 'done', FX.redirects.secondLink);
    const landNeg = ['#access_token=x&refresh_token=y&type=signup', '#access_token=x&type=recovery', '#access_token=x&type=magiclink',
        '#type=email_change', '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb=',
        '#message=Something+else', '', null, undefined];
    check('landing:neg', landNeg.every((h) => L.emailChangeLanding(h) === null), landNeg.filter((h) => L.emailChangeLanding(h) !== null).join(' | '));
    const expired = '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb=';
    check('expired', L.isExpiredLinkHash(expired) && !L.isExpiredLinkHash(hashAt(FX.redirects.firstLink))
        && !L.isExpiredLinkHash('#error=server_error&error_description=x') && !L.isExpiredLinkHash(null), 'otp_expired وحده');

    // ── ⑥ النصوص: لغةٌ واحدةٌ لكلّ نسخة · العناوينُ مذكورة · الزرُّ كما يُرسم ────────
    const cur = 'old.addr@example.com', nxt = 'new.addr@example.com';
    const pairs = [A.SYNTHETIC_ACCOUNT_TEXT, A.EMAIL_CHANGE_NOTE, A.CAPTCHA_UNFINISHED_TEXT, L.LINK_EXPIRED_TEXT,
        L.EMAIL_CHANGE_LANDING_TEXT.half, L.EMAIL_CHANGE_LANDING_TEXT.done,
        [A.emailChangeSentText(cur, nxt, false), A.emailChangeSentText(cur, nxt, true)],
        [A.emailPendingText(nxt, false), A.emailPendingText(nxt, true)]];
    const badLang = pairs.filter(([ar, en]) => !pureAr(ar) || !pureEn(en));
    check('texts:lang', badLang.length === 0, badLang.map((p) => p.join(' ‖ ').slice(0, 120)).join('\n      '));
    check('texts:addresses', [false, true].every((en) => A.emailChangeSentText(cur, nxt, en).includes(cur) && A.emailChangeSentText(cur, nxt, en).includes(nxt)
        && A.emailPendingText(nxt, en).includes(nxt)), 'العنوانان');
    const btn = src.footer.match(/setShowComplaint\(true\)}[\s\S]*?\{t\('([^']+)',\s*'([^']+)'\)\}/);
    const named = [A.SYNTHETIC_ACCOUNT_TEXT, [A.emailChangeSentText(cur, nxt, false), A.emailChangeSentText(cur, nxt, true)]];
    check('texts:button', btn && named.every(([ar, en]) => ar.includes(`«${btn[1]}»`) && en.includes(`«${btn[2]}»`)),
        `التذييلُ يرسم «${btn && btn[1]}» / «${btn && btn[2]}»`);
    check('texts:nomd', !pairs.flat().some((s) => s.includes('**')), 'نجمتان');

    // ── ⑦ الأسلاك: الشاشةُ تنادي ما يُختبر هنا، والقالبُ لا يَعِد بما لا شاشةَ له ────────
    check('wire:card', /humanError = \(e: any\): string => accountErrorText\(e, !isRTL\)/.test(src.card)
        && /if \(!isWrongPassword\(error\)\) throw error;/.test(src.card) && !/rate limit\|too many/.test(src.card)
        && src.card.includes('renameRequestText(') && src.card.includes('isSyntheticAuthEmail('), 'البطاقة');
    check('wire:app', /emailChangeLanding\(location\.hash\)/.test(src.app) && /isExpiredLinkHash\(location\.hash\)/.test(src.app), 'App.tsx');
    // 🪤 لا شاشةَ لإدخال رمز تغيير البريد (`verifyOtp` بنوع `email_change`) ⇒ القالبُ لا يعرض `{{ .Token }}`.
    check('wire:template', !/\.Token\b/.test(src.tpl) && /\{\{\s*\.Email\s*\}\}/.test(src.tpl) && /\{\{\s*\.NewEmail\s*\}\}/.test(src.tpl),
        'email_change.html');

    // ── ⑧ عناوينُ البريد: ما يقرؤه GoTrue (compose، و`$$` فيه `$`) = نسخةُ المرجع، و`$` وحده في compose متغيّرُ بيئةٍ
    //    يُمحى فيسقط القالبُ إلى الإنجليزيّ المدمج بصمت، وعنوانُ تغيير البريد بفرعيه = عنوانُ رسالته. (التفاصيلُ عناوينُ وحدها.)
    const subjectsOf = (text, re, unquote) => {
        const m = {};
        for (const [, key, val] of text.matchAll(re)) (m[key] = m[key] || []).push(unquote(val));
        return m;
    };
    const env = subjectsOf(src.env, /^GOTRUE_MAILER_SUBJECTS_([A-Z_]+)=(.*)$/gm, (v) => v);
    const yml = subjectsOf(src.compose, /^\s*GOTRUE_MAILER_SUBJECTS_([A-Z_]+):\s*'((?:[^']|'')*)'\s*$/gm, (v) => v.replace(/''/g, "'"));
    // الثلاثةُ لازمةٌ، وكلُّ عنوانٍ في الملفّين مرّةً واحدة — فعنوانٌ رابعٌ يُضاف إلى نسخةٍ وحدها يسقط هنا أيضاً.
    const KEYS = ['CONFIRMATION', 'EMAIL_CHANGE', 'RECOVERY'];
    const keys = [...new Set([...Object.keys(env), ...Object.keys(yml)])].sort();
    const count = (m, key) => (m[key] || []).length;
    const whole = KEYS.every((key) => keys.includes(key)) && keys.every((key) => count(env, key) === 1 && count(yml, key) === 1);
    const asRead = (v) => v.replace(/\$\$/g, '$');
    const drift = whole ? keys.filter((key) => env[key][0] !== asRead(yml[key][0])) : keys;
    check('subjects:copies', whole && drift.length === 0, whole
        ? drift.map((key) => `${key}: subjects.env «${env[key][0]}» ≠ compose «${asRead(yml[key][0])}»`).join(' ، ')
        : [...new Set([...KEYS, ...keys])].map((key) => `${key}: subjects.env×${count(env, key)} · compose×${count(yml, key)}`).join(' ، '));
    const lone = Object.keys(yml).filter((key) => yml[key].some((v) => v.replace(/\$\$/g, '').includes('$')));
    check('subjects:dollar', Object.keys(yml).length > 0 && lone.length === 0, `«$» وحده في compose: ${lone.join(' ، ')}`);
    const branches = (s) => { const b = /\{\{ if \$en \}\}(.*?)\{\{ else \}\}(.*?)\{\{ end \}\}$/.exec(s || ''); return b ? [b[1], b[2]] : null; };
    const head = branches(src.tpl.split('\n').map((l) => l.trim())
        .find((l) => /^\{\{ if \$en \}\}[^<{]*\{\{ else \}\}[^<{]*\{\{ end \}\}$/.test(l)));
    const told = [env.EMAIL_CHANGE && env.EMAIL_CHANGE[0], yml.EMAIL_CHANGE && asRead(yml.EMAIL_CHANGE[0])].map(branches);
    check('subjects:heading', !!head && told.every((b) => JSON.stringify(b) === JSON.stringify(head)),
        `عنوانُ الرسالة ${JSON.stringify(head)} · subjects.env ${JSON.stringify(told[0])} · compose ${JSON.stringify(told[1])}`);
    return out;
};

/* ═════════════════════ الكسرات: كلٌّ يُسقط ما يخصّه وحده ═════════════════════ */
const AE = 'src/utils/accountEdit.ts', LD = 'src/utils/emailChangeLanding.ts';
const BREAKS = [
    { why: 'نسيانُ فرع الانتظار', file: AE, anchor: "if (code === 'over_email_send_rate_limit' || /only request this after/i.test(raw)) {", to: 'if (false) {',
        expect: ['rate:ar59', 'rate:en59', 'rate:gen2', 'rate:one', 'rate:few10', 'rate:zero', 'rate:global', 'rate:nocode'] },
    { why: 'العددُ بلا جرّ', file: AE, anchor: 'arCount(n, SECONDS, true)', to: 'arCount(n, SECONDS)', expect: ['rate:gen2'] },
    { why: 'الرمزُ وحده لا يُقرأ', file: AE, anchor: "code === 'over_email_send_rate_limit' || ", to: '', expect: ['rate:global'] },
    { why: 'نسيانُ «البريد لحسابٍ آخر»', file: AE, anchor: "if (code === 'email_exists' || /already registered|already been registered|email_exists/i.test(raw)) {", to: 'if (false) {', expect: ['exists'] },
    { why: 'نسيانُ «الكلمةُ نفسُها»', file: AE, anchor: "if (code === 'same_password' || /should be different from the old password/i.test(raw)) {", to: 'if (false) {', expect: ['same'] },
    { why: '5xx يعود «{}»', file: AE, anchor: "if (e?.name === 'AuthRetryableFetchError' && Number(e?.status) >= 500) {", to: 'if (false) {', expect: ['net:5xx'] },
    { why: 'الشبكةُ بالنصّ وحده', file: AE, anchor: "if (e?.name === 'AuthRetryableFetchError' || /failed to fetch|networkerror|load failed|network request failed/i.test(raw)) {",
        to: 'if (/failed to fetch/i.test(raw)) {', expect: ['net:safari', 'net:firefox'] },
    { why: 'رسالةُ الكاتب تمرّ بالأنماط', file: AE, anchor: "if (e?.name === 'ProfileWriteError' && e?.message) return String(e.message);", to: '', expect: ['profileWrite:passthrough'] },
    { why: 'كلُّ فشلٍ «كلمةٌ خاطئة»', file: AE, anchor: "if (code) return code === 'invalid_credentials';", to: 'if (code) return true;', expect: ['wrongpw:no'] },
    { why: 'العودةُ إلى «علامة الصح»', file: AE, anchor: "'🤖 لم يكتمل التحقّق من أنك لست روبوتاً. انتظر لحظةً ثمّ أعد المحاولة.',",
        to: "'🤖 انتهت صلاحية التحقّق من أنك لست روبوتاً. انتظر علامة الصح ثم أعد المحاولة.',", expect: ['captcha:noTick'] },
    { why: 'رمزُ «كلمةٍ محظورة» بلا نصّ', file: AE,
        anchor: "    BAD_WORDS: ['اسم المتجر يحوي كلمةً غيرَ مسموحة — اختر اسماً غيره.', 'The store name contains a word that is not allowed — choose a different one.'],\n", to: '', expect: ['rename:codes'] },
    { why: 'رمزٌ جديدٌ في القاعدة', file: FILES.db, anchor: "RETURN jsonb_build_object('ok', false, 'error', 'SAME_NAME');",
        to: "RETURN jsonb_build_object('ok', false, 'error', 'SAME_NAME');\n  RETURN jsonb_build_object('ok', false, 'error', 'NAME_LOCKED');", expect: ['rename:codes'] },
    { why: 'سقفٌ في النصّ يخالف القاعدة', file: AE, anchor: "'اسم المتجر يجب أن يكون بين حرفين و٦٠ حرفاً.'", to: "'اسم المتجر يجب أن يكون بين حرفين و٥٠ حرفاً.'", expect: ['rename:cap'] },
    { why: 'مرساتا البريد المصطنع', file: AE, anchor: '/^tg\\d+@telegram\\.taki\\.(?:invalid|app)$/i', to: '/tg\\d+@telegram\\.taki\\.(?:invalid|app)/i', expect: ['synthetic:neg'] },
    { why: 'الموقعُ لا يعرف النطاقَ الجديد', file: AE, anchor: '/^tg\\d+@telegram\\.taki\\.(?:invalid|app)$/i', to: '/^tg\\d+@telegram\\.taki\\.app$/i', expect: ['synthetic:made', 'synthetic:pos'] },
    { why: 'ولا القديم (حسابٌ لم تبلغه الهجرة)', file: AE, anchor: '/^tg\\d+@telegram\\.taki\\.(?:invalid|app)$/i', to: '/^tg\\d+@telegram\\.taki\\.invalid$/i', expect: ['synthetic:pos'] },
    { why: 'نطاقٌ آخر يصنعه telegram-auth', file: FILES.tg, anchor: 'const SYNTHETIC_EMAIL_HOST = "telegram.taki.invalid";', to: 'const SYNTHETIC_EMAIL_HOST = "tg.takisa.net";', expect: ['synthetic:made'] },
    { why: 'قالبٌ لا يبنيه من الثابت', file: FILES.tg, anchor: '`tg${telegramId}@${SYNTHETIC_EMAIL_HOST}`', to: '`tg${telegramId}@telegram.taki.app`', expect: ['synthetic:made'] },
    { why: '«تمّ» بلا جلسة', file: LD, anchor: "if (p.get('type') === 'email_change' && p.get('access_token')) return 'done';",
        to: "if (p.get('type') === 'email_change') return 'done';", expect: ['landing:neg'] },
    { why: 'رسالةُ الرابط الأوّل لا تُعرف', file: LD, anchor: '/^Confirmation link accepted\\b/i', to: '/^Confirmation link accepted$/i', expect: ['landing:half'] },
    { why: 'كلُّ خطأِ رابطٍ «منتهٍ»', file: LD, anchor: ".get('error_code') === 'otp_expired';", to: ".has('error');", expect: ['expired'] },
    { why: 'عربيّةٌ في النسخة الإنجليزيّة', file: AE, anchor: "'⚠️ Two links are sent:", to: "'⚠️ رابطان. Two links are sent:", expect: ['texts:lang'] },
    { why: 'زرٌّ باسمٍ لا يُرسم', file: AE, anchor: 'لتغييرها تواصل مع إدارة تاكي من زرّ «أرسل شكوى للإدارة» في أسفل الصفحة.',
        to: 'لتغييرها تواصل مع إدارة تاكي من زرّ «📣 الشكاوى / تواصل الإدارة».', expect: ['texts:button'] },
    { why: 'التذييلُ يُعيد تسمية الزرّ', file: FILES.footer, anchor: "{t('أرسل شكوى للإدارة', 'Send a complaint')}", to: "{t('راسل الإدارة', 'Message the admin')}", expect: ['texts:button'] },
    { why: 'البطاقةُ تُعيد «غيرُ صحيحة» لكلّ فشل', file: FILES.card, anchor: 'if (!isWrongPassword(error)) throw error;', to: '', expect: ['wire:card'] },
    { why: 'القالبُ يَعِد برمزٍ لا شاشةَ له', file: FILES.tpl, anchor: '<a href="{{ .ConfirmationURL }}"', to: '{{ .Token }}<a href="{{ .ConfirmationURL }}"', expect: ['wire:template'] },
    // ⑧ عناوينُ البريد: نسختان تنحرفان · `$` وحده (تراه النسختان متطابقتين) · عنوانٌ يخالف رسالته.
    { why: 'عنوانُ الاستعادة يتغيّر في compose وحده', file: FILES.compose, anchor: '{{ if $$en }}Reset your password{{ else }}',
        to: '{{ if $$en }}Reset your TAKI password{{ else }}', expect: ['subjects:copies'] },
    { why: 'عنوانُ تغيير البريد يتغيّر في نسخة المرجع وحدها', file: FILES.env, anchor: 'Confirm your email change{{ else }}',
        to: 'Confirm your new email{{ else }}', expect: ['subjects:copies', 'subjects:heading'] },
    { why: '«$» وحده في compose', file: FILES.compose, anchor: '{{ if $$en }}Confirm your email change{{ else }}',
        to: '{{ if $en }}Confirm your email change{{ else }}', expect: ['subjects:dollar'] },
    { why: 'عنوانُ الرسالة يتغيّر وعنوانُ البريد لا', file: FILES.tpl, anchor: 'Confirm your email change{{ else }}',
        to: 'Confirm the change of your email{{ else }}', expect: ['subjects:heading'] },
    { why: 'عنوانٌ رابعٌ في نسخة المرجع وحدها', file: FILES.env,
        anchor: 'GOTRUE_MAILER_SUBJECTS_RECOVERY=', to: 'GOTRUE_MAILER_SUBJECTS_MAGIC_LINK=x\nGOTRUE_MAILER_SUBJECTS_RECOVERY=', expect: ['subjects:copies'] },
];

(async () => {
    let fail = 0;
    const base = await suite(load());
    console.log('🧪 تعديلُ بيانات الحساب — رسائلُه وقراراتُه بردود GoTrue المسجَّلة');
    for (const r of base) {
        console.log(`${r.ok ? '  ✓' : '  ✗'} ${r.id}`);
        if (!r.ok) { fail++; if (r.detail) console.log('      ' + r.detail); }
    }
    console.log('\n🔨 الكسرات — يجب أن يسقط بكلٍّ منها ما يخصّه وحده:');
    for (const b of BREAKS) {
        let res;
        try { res = await suite(load({ [b.file]: [{ anchor: b.anchor, to: b.to }] })); } catch (e) {
            fail++; console.log(`  ✗ ${b.why}: ${e.message}`); continue;
        }
        const fell = res.filter((r) => !r.ok).map((r) => r.id).sort();
        const want = [...b.expect].sort();
        const ok = fell.length === want.length && fell.every((x, i) => x === want[i]);
        console.log(`${ok ? '  ✓' : '  ✗'} ${b.why} ⇒ ${fell.join(' · ') || 'لا شيء سقط'}`);
        if (!ok) { fail++; console.log(`      المتوقَّع: ${want.join(' · ')}`); }
    }
    finished = true;
    console.log(`\n${fail ? '❌' : '✅'} ${base.length} فحصاً · ${BREAKS.length} كسرة · ${fail} فشل`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { finished = true; console.log('  ✗ انفجر الاختبار:', e && e.stack); process.exit(1); });
