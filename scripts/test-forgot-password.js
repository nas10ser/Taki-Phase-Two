#!/usr/bin/env node
/**
 * test-forgot-password.js — «نسيت كلمة المرور» تُشغَّل كما تُشحن (v17.36)
 * ═══════════════════════════════════════════════════════════════════════════
 * بلاغُ ناصر: «احيانا تصير لخبطه في حال النقر على نسيت كلمة المرور والتحقق من الروبوت … تعذر ارسال الرمز الان واضطر للخروج
 * من التطبيق والدخول مجددا». وأسبابُه المقيسة، وكلُّ واحدٍ له حالةٌ هنا وكسرةٌ تُعيده:
 *   · رمزُ «لست روبوتاً» المستعمَل يُعاد إرسالُه في كلّ محاولة ⇒ رفضٌ لا ينتهي حتى يُغلَق التطبيق.
 *   · إعادةُ تحميل الصفحة أثناء قراءة البريد تُنسي الشاشةَ لمن أُرسل الرمز ⇒ الرمزُ الصحيح يُرفض، و«رمزٌ جديد» يُرفض.
 *   · طلبٌ ثانٍ داخل الدقيقة يُقال عنه «تأكّد من اتصالك» مع أن رمزاً في البريد يعمل.
 *   · والرابطُ المطلوبُ من داخل التطبيق يعود إلى أصل الموقع فلا يُسأل صاحبُه عن كلمةٍ جديدة.
 *
 * يُشغَّل الخطّافُ والخدمةُ ودالّةُ الحافة بنصوصها أمام خادمِ دخولٍ مزيَّفٍ صارم (`lib/resetHarness.js`)، وضغطةُ المستخدم تصل
 * الدالّةَ التي يناديها الزرّ. وما في `Register.tsx` (الربط) يُثبَّت بنصّه.
 */
'use strict';
/* global Request */
process.exitCode = 1;
const H = require('./lib/resetHarness');

let passed = 0;
const failures = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; return; } failures.push(`✗ ${name}${detail ? `\n     ${String(detail).slice(0, 400)}` : ''}`); };
const MAIL = 'seller1@example.com';
const PHONE = '0500000011';
const NEW = 'New#Pass2026';
const MASK = 'se•••••@example.com';
const ARABIC = /[\u0600-\u06FF]/;
/** نصُّ الخادم الخامّ لا يصل أحداً. */
const RAW = /security purposes|rate limit|Token has expired|captcha protection|Failed to fetch|session_not_found|should be different|\{"|undefined|null/i;
const BUSY_DB = '⏳ محاولات كثيرة خلال وقت قصير — انتظر دقيقة ثم أعد المحاولة.';

/** كلُّ حالةٍ: تفتح صفحةً (أو صفحتين) وتُعيد ما ثبت بأسمائه. */
const CASES = {
    async phone(m) {
        const S = H.makeServer(m), p = H.openPage(S, m);
        const said = await p.forgot();
        const v = p.view, last = p.said[0];
        p.type(S.codes[MAIL], NEW); const done = await p.save();
        return {
            'phone: يقول إنّه أُرسل وإلى أين': said.includes(`أرسلنا إلى بريدك ${MASK}`) && /٦ أرقام/.test(said),
            'phone: شاشةُ الرمز بعنوانها المموَّه': v.mode === 'reset' && v.identityProven === false && v.sentTo === MASK,
            'phone: الشاشةُ محفوظةٌ قبل أن يُقال شيء، ولا زرَّ يدور خلف الرسالة': last.mode === 'reset' && last.screen && !last.busy,
            'phone: الرمزُ يُقبل والكلمةُ تُحفظ': /تم تغيير كلمة المرور/.test(done) && S.users[MAIL].password === NEW,
            'phone: غادر الشاشةَ قبل رسالة النجاح ولم يبقَ أثر': p.leftAt === p.said.length - 1 && !p.store.session.size,
        };
    },
    async reload(m) {
        const S = H.makeServer(m), p = H.openPage(S, m);
        await p.forgot();
        const q = p.reload(); const v = await q.settle();
        const known = v.mode === 'reset' && v.identityProven === false && v.sentTo === MASK;
        q.type(S.codes[MAIL], NEW); const done = await q.save();
        return { 'reload: الشاشةُ تعرف لمن أُرسل': known, 'reload: والرمزُ الصحيح يُقبل': /تم تغيير كلمة المرور/.test(done) && S.users[MAIL].password === NEW };
    },
    async minute(m) {
        const S = H.makeServer(m), p = H.openPage(S, m);
        await p.forgot(); const code = S.codes[MAIL];
        p.type('12', null); p.view.leaveReset(); await p.settle();
        S.clock = 20; const said = await p.forgot();
        const opened = p.view.mode === 'reset' && p.view.sentTo === MASK;
        p.type('123', NEW); S.clock = 25; const again = await p.again(); S.clock = 30; const third = await p.again(); const kept = p.view.resetCode === '123' && p.view.newPw === NEW;
        p.type(code, NEW); const done = await p.save();
        const t = S.calls.map((c) => c.token);
        return {
            'minute: يقول إنّ رمزاً طُلب، وكم ينتظر': /طُلب رمزٌ لهذا الحساب قبل لحظات/.test(said) && said.includes(MASK) && /بعد ٤٠ ثانية|بعد 40 ثانية/.test(said),
            'minute: ولا يقول «تحقّق من اتصالك»': !/(?:تحقّق|تأكّد) من اتصالك/.test(said + again + third),
            'minute: ومن الشاشة نفسِها مرّةً بعد مرّة: الجوابُ نفسُه': [again, third].every((x) => /طُلب رمزٌ لهذا الحساب قبل لحظات/.test(x)),
            'minute: ويفتح شاشةَ الرمز بلا رسالةٍ ثانية': opened && S.mails.length === 1,
            'minute: ولا يمحو ما كُتب — فلم يُرسَل غيرُه': kept,
            'minute: والرمزُ الأوّل ما زال يعمل': /تم تغيير/.test(done),
            'minute: وكلُّ طلبٍ برمز «لست روبوتاً» جديد': t.length === 4 && t.every(Boolean) && new Set(t).size === 4,
        };
    },
    async resend(m) {
        const S = H.makeServer(m), p = H.openPage(S, m);
        await p.forgot(); const c1 = S.codes[MAIL];
        p.type(c1 === '111111' ? '222222' : '111111', NEW); const wrong = await p.save();
        S.clock = 61; const said = await p.again(); const c2 = S.codes[MAIL];
        const cleared = p.view.resetCode === '' && p.view.newPw === NEW;
        p.type(c1, NEW); const old = await p.save(); p.type(c2, NEW); const done = await p.save();
        return {
            'resend: رمزٌ خاطئ يُقال عنه خاطئ أو منتهٍ': /الرمز غير صحيح أو انتهت صلاحيته/.test(wrong) && p.said[1].mode === 'reset',
            'resend: جديدٌ فعليّ يُقال إنّه جديد وإنّ السابق أُلغي': said.includes(`أرسلنا إلى بريدك ${MASK} رمزاً جديداً`) && /أُلغيت/.test(said) && c1 !== c2,
            'resend: خانةُ الرمز تُفرَّغ وكلمةُ المرور تبقى': cleared,
            'resend: السابقُ لا يعمل والجديدُ يعمل': /غير صحيح/.test(old) && /تم تغيير/.test(done),
        };
    },
    async faults(m) {
        const S = H.makeServer(m), p = H.openPage(S, m), one = async (set, typed) => { Object.assign(S, set); const said = await p.forgot(typed); const at = p.view.mode; Object.assign(S, { offline: false, hang: false, mailCap: false, authDown: false, gate: null }); S.sentAt = {}; if (at === 'reset') { p.view.leaveReset(); await p.settle(); } return { said, at, free: !p.view.loading }; };
        const ours = /السببُ عندنا لا في اتصالك/, none = /لم يصلنا ردٌّ من تاكي\. تحقّق من اتصالك/;
        const off = await one({ offline: true }), hang = await one({ hang: true }), cap = await one({ mailCap: true }), down = await one({ authDown: true });
        const busy = await one({ gate: { message: BUSY_DB, code: 'P0001', hint: 'P0011' } }), gate = await one({ gate: { message: 'boom', code: 'XX000' } });
        const eOff = await one({ offline: true }, MAIL), eCap = await one({ mailCap: true }, MAIL), eDown = await one({ authDown: true }, MAIL), eHang = await one({ hang: true }, MAIL);
        const after = await one({});
        const stays = [off, hang, cap, down, busy, gate, eOff, eCap, eDown, eHang].every((x) => x.at === 'login' && x.free);
        return {
            'faults: انقطاعٌ أو صمتٌ ⇒ «لم يصلنا ردّ … اتصالك»': [off, hang, eOff, eHang].every((x) => none.test(x.said)),
            'faults: عطلٌ عندنا ⇒ يُقال إنّه عندنا': [cap, down, gate, eCap, eDown].every((x) => ours.test(x.said)),
            'faults: حدُّ المحاولات ⇒ نصُّ القاعدة بمدّته': busy.said === BUSY_DB,
            'faults: الشاشةُ تبقى والزرُّ يعود': stays,
            'faults: والمحاولةُ التالية تنجح بلا خروج': after.said.includes('أرسلنا إلى بريدك'),
        };
    },
    async captcha(m) {
        const S = H.makeServer(m), p = H.openPage(S, m, { captcha: { dead: true } });
        const dead = await p.forgot(); const none = S.calls.map((c) => c.token);
        p.widget.dead = false; p.draw(); const back = await p.forgot();
        const S2 = H.makeServer(m), slow = H.openPage(S2, m, { captcha: { delay: 40 } });
        const late = await slow.forgot();
        // نداءان معاً: قبل أن يصل أيُّ رمز، ثمّ والرمزُ حاضر — ولكلٍّ رمزُه
        const S3 = H.makeServer(m), two = H.openPage(S3, m, { captcha: { delay: 5 } }), got = [];
        const both = () => two.act((v) => Promise.all([v.token.spend(async (t) => { got.push(t); await H.tick(3); }), v.token.spend(async (t) => { got.push(t); })]));
        await both(); await two.settle(20); const live = !!two.view.token.token; await both();
        return {
            'captcha: لا رمزَ ⇒ «لست روبوتاً» لا «اتصالك»': /لست روبوتاً/.test(dead) && !/اتصال/.test(dead) && none.length === 1,
            'captcha: ويعود يعمل من الصفحة نفسِها': back.includes('أرسلنا إلى بريدك'),
            'captcha: رمزٌ متأخّرٌ يُنتظر ولا يُرسَل فراغ': late.includes('أرسلنا إلى بريدك') && S2.calls.length === 1 && !!S2.calls[0].token,
            'captcha: نداءان معاً قبل وصول الرمز: رمزٌ لكلّ منتظر': got.length === 4 && got.slice(0, 2).every(Boolean) && got[0] !== got[1],
            'captcha: ونداءان والرمزُ حاضر: لا يتشاركانه': live && got.slice(2).every(Boolean) && got[2] !== got[3],
        };
    },
    async email(m) {
        const S = H.makeServer(m), p = H.openPage(S, m);
        const no = await p.forgot('nobody@example.com'); p.view.leaveReset(); await p.settle();
        const yes = await p.forgot(` ${MAIL} `); const code = S.codes[MAIL];
        const q = p.reload(); await q.settle(); const asks = q.view.identityProven === false;
        q.type(code === '000000' ? '111111' : '000000', NEW); const wrong = await q.save();
        S.clock = 10; const again = await q.again();
        q.type(code, NEW); const done = await q.save();
        const bad = await H.openPage(S, m).forgot('someone@bad domain.com');
        return {
            'email: لا يُجزم بالإرسال (الخادمُ يجيب «نجح» لغير المسجَّل)': /إن كان no•+@example\.com مسجَّلاً في تاكي/.test(no) && yes.includes(`إن كان ${MASK} مسجَّلاً`),
            'email: بعد إعادة التحميل يُطلب الرمز ويُقبل': asks && /تم تغيير/.test(done) && S.users[MAIL].password === NEW,
            'email: خاطئٌ بنصٍّ عربيّ': /الرمز غير صحيح أو انتهت صلاحيته/.test(wrong),
            'email: طلبٌ ثانٍ داخل الدقيقة كما في الجوّال': /طُلب رمزٌ لهذا الحساب قبل لحظات/.test(again) && /٥٠ ثانية|50 ثانية/.test(again),
            'email: وعنوانٌ لا يصحّ يُقال قبل أيّ طلب': /رقم جوالٍ كاملاً أو بريداً إلكترونياً صحيحاً/.test(bad),
        };
    },
    async input(m) {
        const S = H.makeServer(m), out = [];
        for (const f of ['+966500000011', '٠٥٠٠٠٠٠٠١١', '966 50 000 0011']) { S.sentAt = {}; out.push(await H.openPage(S, m).forgot(f)); }
        const n = S.calls.length, p = H.openPage(S, m); const empty = await p.forgot('  '), short = await p.forgot('05000'), stays = S.calls.length === n;
        const none = await p.forgot('0599999999'); const at = p.view.mode;
        S.telegram = true; const tg = await p.forgot(PHONE);
        return {
            'input: الجوّال بصيغه الثلاث': out.every((s) => s.includes(MASK)),
            'input: فارغٌ وناقصٌ يُقال لهما ما يُكتب، بلا طلب': /اكتب جوالك أو بريدك/.test(empty) && /رقم جوالٍ كاملاً/.test(short) && stays,
            'input: رقمٌ بلا حساب': /لم نجد حساباً بهذا الرقم/.test(none) && at === 'login',
            'input: حسابُ تيليجرام': /عبر تيليجرام/.test(tg) && p.view.mode === 'login',
        };
    },
    async refused(m) {
        const S = H.makeServer(m), p = H.openPage(S, m);
        await p.forgot(); p.type(S.codes[MAIL], S.users[MAIL].password); const same = await p.save(); const asked = p.view.identityProven;
        p.type(null, NEW); S.saveFault = true; const odd = await p.save(); S.saveFault = false;
        const q = p.reload(); await q.settle(); const after = q.view.identityProven;
        S.sessions.clear(); q.type(null, NEW); const gone = await q.save(); const back = q.view.identityProven === false && q.view.mode === 'reset' && q.view.sentTo === MASK;
        S.clock = 61; await q.again(); q.type(S.codes[MAIL], NEW); const done = await q.save();
        return {
            'refused: الكلمةُ نفسُها يُقال عنها ذلك': /مطابقة للحالية/.test(same),
            'refused: عطلٌ مجهولٌ في الحفظ بنصّنا لا بنصّ الخادم': /^تعذّر تغيير كلمة المرور الآن/.test(odd),
            'refused: ولا يُطلب رمزٌ قُبل — ولا بعد إعادة التحميل': asked === true && after === true,
            'refused: جلسةٌ انتهت ⇒ يعود إلى خطوة الرمز ويقول لماذا': /انتهت صلاحية التحقّق من هويتك/.test(gone) && back,
            'refused: ومن هناك يُكمل': /تم تغيير/.test(done),
        };
    },
    async slowSave(m) {
        const S = H.makeServer(m), p = H.openPage(S, m);
        await p.forgot(); p.type(S.codes[MAIL], S.users[MAIL].password); await p.save();
        S.hang = true; p.type(null, NEW); const said = await p.save();
        return { 'slowSave: صمتُ الخادم ⇒ «لم نتأكّد» لا «لم يتغيّر شيء»، والزرُّ يعود': /لم نتأكّد هل حُفظت/.test(said) && !p.view.loading && p.view.mode === 'reset' };
    },
    async flag(m) {
        const S = H.makeServer(m), store = { session: new Map([['taki_pw_recovery', '1']]), local: new Map() };
        const p = H.openPage(S, m, { store }); await p.settle(30); const said = (p.said[0] || {}).text || '';
        const live = { session: new Map([['taki_pw_recovery', '1']]), local: new Map([['sb-taki-auth', JSON.stringify(S.session(MAIL))]]) };
        const q = H.openPage(S, m, { store: live }); await q.settle(30);
        const asked = { session: new Map([['taki_pw_recovery', '1'], ['taki_pw_recovery_to', JSON.stringify({ phone: '0500000011', email: '', masked: MASK, proven: false })]]), local: new Map([['sb-taki-auth', JSON.stringify(S.session(MAIL))]]) };
        const r = H.openPage(S, m, { store: asked }); await r.settle(30);
        return {
            'flag: عَلَمٌ بلا جلسةٍ ولا رمزٍ مطلوب ⇒ شاشةُ الدخول وما العمل': p.view.mode === 'login' && /انتهت جلسة الاستعادة/.test(said) && !store.session.size,
            'flag: وبجلسةٍ حيّة (رابطٌ فُتح) ⇒ لا يُطلب رمز': q.view.mode === 'reset' && q.view.identityProven === true && !q.said.length,
            'flag: ومن طلب رمزاً يُسأل عنه ولو بقيت جلسةٌ من زيارةٍ سابقة': r.view.identityProven === false,
        };
    },
    async link(m) {
        const S = H.makeServer(m), hash = '#access_token=x&refresh_token=y&type=recovery', asked = () => ({ session: new Map([['taki_pw_recovery_to', JSON.stringify({ phone: PHONE, email: '', masked: MASK, proven: false })]]), local: new Map() });
        const at = (u, o = {}) => H.openPage(S, m, { at: u, store: asked(), ...o });
        const here = at('/register' + hash), root = at('/' + hash), query = at('/?type=recovery&code=1'), plain = at('/deals?x=1');
        const other = at('/register'); await other.settle(); other.view.setMode('login'); await other.settle();
        const back = await other.client.auth.verifyOtp({ email: MAIL, token: '1', type: 'recovery' }).catch((e) => e); S.codes[MAIL] = '777777'; await other.client.auth.verifyOtp({ email: MAIL, token: '777777', type: 'recovery' }); await other.settle(20);
        return {
            'link: يفتح شاشةَ التعيين وينسى رمزاً طُلب قبله': here.recovery.isPasswordRecovery() && here.recovery.recoveryTarget() === null && !here.moved.length,
            'link: هبوطٌ على أصل الموقع يُنقَل إلى الشاشة ومعه رموزُه': root.recovery.isPasswordRecovery() && root.loc.pathname === '/register' && root.loc.hash === hash && query.loc.pathname === '/register' && query.loc.search === '?type=recovery&code=1',
            'link: وصفحةٌ عاديّةٌ لا تُمسّ': !plain.recovery.isPasswordRecovery() && !plain.moved.length && !!plain.recovery.recoveryTarget(),
            'link: وحدثُ الاستعادة من تبويبٍ آخر يفتح الشاشةَ مُثبَتة': !!back.error && other.view.mode === 'reset' && other.view.identityProven === true,
        };
    },
    async native(m) {
        const S = H.makeServer(m), a = H.openPage(S, m, { native: true }); await a.forgot(); a.view.leaveReset(); await a.settle(); S.sentAt = {}; await a.forgot(MAIL);
        const w = H.openPage(S, m); S.sentAt = {}; await w.forgot();
        const r = a.load('src/services/nativeAuthReturn'); a.store.session.set('taki_pw_recovery_to', '{"phone":"1","email":"","masked":"x","proven":false}');
        const s = S.session(MAIL); const opened = await r.consumeNativeAuthReturn(`#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&token_type=bearer&type=recovery`);
        return {
            'native: من التطبيق تعود الروابطُ إلى الموقع العامّ (جوّالاً وبريداً)': S.calls.slice(0, 2).every((c) => c.redirectTo === 'https://www.takisa.net/register'),
            'native: ومن المتصفّح إلى موقعه': S.calls[2].redirectTo === `${H.SITE}/register`,
            'native: ورابطٌ عاد إلى التطبيق ينسى رمزاً طُلب قبله': opened && a.recovery.isPasswordRecovery() && a.recovery.recoveryTarget() === null,
        };
    },
    async twice(m) {
        const S = H.makeServer(m), p = H.openPage(S, m); await p.settle();
        await p.act((v) => { const a = v.handleForgotPassword(PHONE); const b = p.draw().handleForgotPassword(PHONE); return Promise.all([a, b]); });
        const asked = S.calls.length === 1 && p.said.length === 1;
        p.type(S.codes[MAIL], NEW); await p.act((v) => { const a = v.handleSetNewPassword(); const b = p.draw().handleSetNewPassword(); return Promise.all([a, b]); });
        return { 'twice: نقرتان على «نسيت» ⇒ طلبٌ واحد ورسالةٌ واحدة': asked, 'twice: ونقرتان على الحفظ ⇒ حفظٌ واحد': p.said.length === 2 && /تم تغيير/.test(p.said[1].text) };
    },
    async english(m) {
        const S = H.makeServer(m), p = H.openPage(S, m, { lang: 'en' }), said = [];
        const go = async (set, typed) => { Object.assign(S, set); said.push(await p.forgot(typed)); Object.assign(S, { offline: false, mailCap: false, gate: null, telegram: false }); if (p.view.mode === 'reset') { p.view.leaveReset(); await p.settle(); } };
        for (const [set, typed] of [[{ offline: true }], [{ mailCap: true }], [{ gate: { message: BUSY_DB, code: 'P0001', hint: 'P0011' } }], [{ telegram: true }], [{}, '0599999999'], [{}, ''], [{}, '05'], [{}, 'nobody@example.com'], [{}], [{}]]) await go(set, typed);
        const already = said[said.length - 1];
        S.clock = 61; await p.forgot(); p.type('1', NEW); said.push(await p.save()); p.type(null, 'weak'); said.push(await p.save()); p.type('123456', NEW, NEW + 'x'); said.push(await p.save());
        p.type(S.codes[MAIL] === '123456' ? '654321' : '123456', NEW); said.push(await p.save()); S.clock = 122; said.push(await p.again());
        p.type(S.codes[MAIL], S.users[MAIL].password); said.push(await p.save()); S.sessions.clear(); p.type(null, NEW); said.push(await p.save()); S.clock = 183; await p.again(); p.type(S.codes[MAIL], NEW); said.push(await p.save());
        const f = H.openPage(S, m, { lang: 'en', store: { session: new Map([['taki_pw_recovery', '1']]), local: new Map() } }); await f.settle(30); said.push(f.said[0]?.text || '');
        return {
            [`english: كلُّ نصٍّ بالإنجليزيّة وحدها`]: said.length === 19 && said.every((s) => s && !ARABIC.test(s)),
            'english: ولا نصَّ خامّاً من الخادم': said.every((s) => !RAW.test(s)),
            'english: ومدّةُ الانتظار تُقال': /requested for this account a moment ago/.test(already) && /in 60s/.test(already),
        };
    },
    async edge(m) {
        const S = H.makeServer(m), call = async (o = {}) => { const r = await S.edge(new Request(`${H.API}/functions/v1/phone-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'recover', phone: PHONE, captchaToken: S.issue(), redirectTo: `${H.SITE}/register`, ...o }) })); return [r.status, await r.json()]; };
        const [s1, b1] = await call(); S.clock = 13; const [s2, b2] = await call(); S.sentAt = {}; S.mailCap = true; const [s3, b3] = await call(); const [s4, b4] = await call({ captchaToken: '' });
        return {
            'edge: أُرسلت': s1 === 200 && b1.found === true && b1.masked === MASK && !b1.already_sent,
            'edge: داخل المهلة ⇒ 200 بـalready_sent والثواني، وما تقرؤه النسخُ المثبَّتة (found · masked)': s2 === 200 && b2.ok === true && b2.found === true && b2.masked === MASK && b2.already_sent === true && b2.retry_after === 47,
            'edge: سقفُ الرسائل العامّ يبقى فشلاً': s3 === 503 && b3.error === 'recover_failed',
            'edge: ورفضُ «لست روبوتاً» كما هو': s4 === 400 && b4.error === 'captcha_failed',
        };
    },
};

/** الودجتُ والجسر بمكوّنيهما: الرمزُ يعيش ما عاشت ودجتُه، والانتهاءُ ليس عطلاً. */
CASES.widget = async (m) => {
    const S = H.makeServer(m), p = H.openPage(S, m);
    const React = require('react');
    const mount = (dep, extra = {}) => {
        const { makeReact } = require('./lib/miniReact'); const R = makeReact(); const got = []; const on = {};
        const win = { ...extra, addEventListener: (k, f) => { on[k] = f; }, removeEventListener: () => {}, location: p.loc };
        const doc = { querySelector: () => null, createElement: () => ({ style: {} }), head: { appendChild() {} }, getElementById: () => null };
        const load = H.makeLoader(m, { react: { ...React, ...R, default: { ...React, ...R } }, 'src/utils/lazyBoundary': { lazyBoundary: () => () => null } }, { window: win, document: doc, setTimeout: (f, ms) => setTimeout(f, ms / H.FAST), globalThis: Object.create(globalThis, { Capacitor: { value: undefined } }) });
        const Outer = load(dep).default; const props = { onToken: (t) => got.push(t), isRTL: true, resetSignal: 0 };
        const text = (n) => (n == null || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(text).join('') : typeof n === 'object' ? text(n.props && n.props.children) : String(n));
        const refs = (n) => { if (Array.isArray(n)) n.forEach(refs); else if (n && n.props) { if (n.ref && typeof n.ref === 'object') n.ref.current = {}; refs(n.props.children); } };
        const draw = () => {                    // المكوّنُ الخارجيّ يختار: ودجتُ الويب مكوّنٌ داخله، والجسرُ يُرسم بنفسه
            const tree = R.render(() => { const el = Outer(props); return typeof el.type === 'function' ? el.type(el.props) : el; });
            refs(tree); return tree;
        };
        return { got, on, R, draw, shown: () => text(draw()) };
    };
    const b = mount('src/components/TurnstileBridge'); b.draw();
    const say = (d, origin = 'https://www.takisa.net') => b.on.message({ origin, data: { taki: 'turnstile', ...d } });
    say({ ok: true, token: 'A' }); say({ ok: false, code: 'expired' }); const quiet = b.shown(); say({ ok: false, code: '300010' }); const loud = b.shown(); say({ ok: true, token: 'B' }); const calm = b.shown(); say({ ok: true, token: 'X' }, 'https://evil.example'); b.R.unmount();
    let cb = null; const cf = { render: (_e, o) => { cb = o.callback; return 'w'; }, reset() {}, remove() {} };
    const w = mount('src/components/TurnstileWidget', { turnstile: cf });
    w.draw(); await H.tick(4);
    if (cb) cb('W'); w.R.unmount();
    const page = {}; const script = H.source('turnstile-bridge.js', m); const err = { style: {} }; const sent = []; let opt = null;
    const pdoc = { getElementById: () => err, createElement: () => page, head: { appendChild() {} } }; const parent = { postMessage: (d) => sent.push({ ...d }) };
    const pwin = { parent, addEventListener() {}, turnstile: { render: (_b, o) => { opt = o; return 1; }, reset() {} } };
    new Function('window', 'document', 'setTimeout', script)(pwin, pdoc, () => 0); page.onload(); opt['error-callback']('300010'); const seen = err.style.display; opt.callback('T'); const gone = err.style.display;
    return {
        'widget: الجسرُ — انتهاءُ مدّة الرمز يُفرغه بلا رسالةِ عطل': b.got.slice(0, 2).join('|') === 'A|' && !/تعذّر/.test(quiet),
        'widget: الجسرُ — والعطلُ الحقيقيُّ يُقال، ويزول حين يصل رمز': /تعذّر/.test(loud) && !/تعذّر/.test(calm),
        'widget: الجسرُ — لا يقبل رمزاً من أصلٍ آخر، ويُفرغ عند الإزالة': b.got.join('|') === 'A|||B|',
        'widget: الودجتُ — يُفرغ رمزَه عند إزالته': !!cb && w.got[w.got.length - 1] === '' && w.got.includes('W'),
        'widget: صفحةُ الجسر — رسالةُ العطل تختفي حين يصل رمز': seen === 'block' && gone === 'none' && sent[sent.length - 1].token === 'T',
    };
};

/** ما في الشاشة نفسِها: الربطُ والخانة. */
CASES.screen = async (m) => {
    const src = H.source('src/pages/Register.tsx', m).replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/^\s*\/\/.*$/gm, '');
    const n = (s) => src.split(s).length - 1;
    return {
        'screen: الودجتُ في الشاشات الثلاث على الخطّاف نفسِه': n('<TurnstileWidget onToken={captcha.onToken} isRTL={isRTL} resetSignal={captcha.nonce} />') === 3 && n('<TurnstileWidget') === 3,
        'screen: زرّا «نسيت» و«رمزٌ جديد» والحفظُ والرجوع على خطّاف الاستعادة': n('onClick={() => handleForgotPassword(email)}') === 1 && n('onClick={handleResendResetCode}') === 1 && n('onClick={handleSetNewPassword}') === 1 && n('<button onClick={leaveReset}') === 1,
        'screen: وكلُّها مقفلةٌ أثناء العمل': /onClick=\{\(\) => handleForgotPassword\(email\)\}\s*disabled=\{loading\}/.test(src) && /onClick=\{handleResendResetCode\} disabled=\{loading\}/.test(src),
        'screen: إعادةُ إرسال كود التسجيل تُنفق رمزاً وتطلب غيرَه، بلا نصٍّ خامّ': n('captcha.spend(token => authService.resendVerification(email, token))') === 1 && !/Resend Error|خطأ في إعادة الإرسال/.test(src),
        'screen: المسافاتُ تُنزع بلا سطرِ تنبيهٍ يُحرّك الزرّ': n("rawVal = rawVal.replace(/\\s/g, '');") === 1 && !/لا يمكن أن يحتوي على مسافات/.test(src),
    };
};

/** كلُّ كسرةٍ تُعيد عيباً بعينه: تُسقط ما سُمّي، وتُبقي ما بعده. */
const HOOK = 'src/hooks/usePasswordReset.ts', CAP = 'src/hooks/useCaptchaToken.ts', SVC = 'src/services/passwordReset.ts', REC = 'src/utils/passwordRecovery.ts', SCR = 'src/pages/Register.tsx';
const BREAKS = require('./lib/resetBreaks')({
    HOOK, CAP, SVC, REC, SCR, EDGE: H.EDGE, NATIVE: 'src/services/nativeAuthReturn.ts', ACC: 'src/utils/accountEdit.ts',
    WIDGET: 'src/components/TurnstileWidget.tsx', BRIDGE: 'src/components/TurnstileBridge.tsx', PAGE: 'turnstile-bridge.js',
});

(async () => {
    const t0 = Date.now();
    const loud = console.error;                 // المكتبةُ تطبع كلَّ انقطاعٍ نصنعه عمداً
    console.error = (...a) => { if (!(a[0] instanceof Error)) loud(...a); };
    await H.warm();
    const base = {};
    await Promise.all(Object.entries(CASES).map(async ([k, f]) => { try { base[k] = await f({}); } catch (e) { check(`${k}: توقّف`, false, e.stack); base[k] = {}; } }));
    for (const got of Object.values(base)) for (const [n, ok] of Object.entries(got)) check(n, ok);
    const total = Object.values(base).reduce((a, g) => a + Object.keys(g).length, 0);
    check('عددُ الفحوص ثابت (حالةٌ لم تجرِ لا تمرّ صامتة)', total === 72, total);
    if (!failures.length) {
        const run = async ([name, m, cases, fails]) => {
            const got = {};
            try { for (const c of cases) Object.assign(got, await CASES[c](m)); } catch (e) { check(`🔨 ${name}`, false, 'رمت بدل أن تُسقط: ' + e.message); return; }
            const fell = Object.keys(got).filter((n) => !got[n]);
            const want = Object.keys(got).filter((n) => fails.some((x) => n.includes(x)));
            check(`🔨 ${name}`, want.length === fails.length && fell.length === want.length && want.every((n) => fell.includes(n)), `سقط: ${fell.join(' · ') || 'لا شيء'}`);
        };
        for (let i = 0; i < BREAKS.length; i += 8) await Promise.all(BREAKS.slice(i, i + 8).map(run));
    }
    if (failures.length) { loud(`❌ نسيت كلمة المرور: ${failures.length} فشلاً (نجح ${passed})\n${failures.join('\n')}`); process.exit(1); }
    console.log(`✅ نسيت كلمة المرور: ${passed} فحصاً (${total} حالةً و${BREAKS.length} كسرة) في ${((Date.now() - t0) / 1000).toFixed(1)} ث`);
    process.exitCode = 0;
    process.exit(0);
})();
