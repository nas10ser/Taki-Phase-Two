#!/usr/bin/env node
/**
 * كتّابُ الملفّ الشخصيّ وقوائمُه — **تنفيذيّ** (v17.32)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 العيبُ الأوّل: كان كلُّ حفظٍ في الملفّ `upsert` (أي `INSERT … ON CONFLICT`)،
 *    وPostgreSQL يُطلق مشغّلاتِ `BEFORE INSERT` قبل فحص التعارض. والحارسُ الحيّ
 *    `tr_guard_user_privileges` يرفض كلَّ إدراجٍ من غير الأدمن الأعلى بـ`42501`
 *    ⇒ لم يُحفظ لأحدٍ قطّ: تنبيهٌ ذكيّ · متابعة · لغة · رقمُ تواصل · ساعاتُ عمل.
 * 🔴 والثاني (المراجعة): القائمتان (المتابعات · التنبيهات) تُكتبان كاملتين من نسخةٍ
 *    قُرئت قبل ذلك ⇒ ما أضافه البوتُ أو جهازٌ آخر يُمحى (XS-2)؛ ونيّةُ «تابِع» تُحسب
 *    بعد القراءة فتُلغي متابعةً قائمة (CW-1)؛ والتراجعُ والطابورُ والحذفُ بالموضع
 *    وخروجٌ لا يمرّ بـ`logout` (CW-2..4). والتصميمُ الآن في رأس `profileWrites.ts`.
 *    (والكتابةُ المشروطة نفسُها قِيست على PostgreSQL 16 + PostgREST 12 بالمكتبة
 *    الحقيقيّة — انظر `progress.md`؛ وهذا الملفّ يحرسها في سلسلة البناء بلا قاعدة.)
 *
 * ── ما يُشغَّل هنا هو ما يُشحن ───────────────────────────────────────────
 *    `profileWrite.ts` (الكاتب) و`profileWrites.ts` (كتّابُ السياق) مترجمَين بـ
 *    `transpileModule`، أمام خادمٍ مزيَّفٍ يحاكي `public.users` الحيّ: الإدراجُ يُرفض
 *    بـ`42501` · كلُّ تحديثٍ يختم `updated_at` (`set_updated_at_users`) · شرطُ
 *    `eq`/`is` على الختم يُعيد صفرَ صفوفٍ إن تغيّر · RLS بجلسة الطلب لحظةَ إرساله
 *    (صفرُ صفوفٍ بلا خطأ) · `jsonb` يُعيد المفاتيحَ بترتيبه · الجوالُ فريد · اسمُ
 *    المتجر يمرّ بالموافقة ولا يحمل ادّعاءً سعريّاً، واسمُه الأوّل بقواعد الطابور
 *    (`P0001` بـHINT `P0034` والسببُ في `details` كما يُرسلها PostgREST) · اللغةُ `ar|en`.
 *    ومهلةُ ㉜ بـ`withTimeout` الحقيقيّ من `helpers.ts`، لا ببديل المِنصّة.
 *    وReact بديلٌ صغيرٌ بخاناتٍ تبقى بين الرسمات: الخطّافُ يُرسم ثانيةً عند تبدّل
 *    الحساب فتجري آثارُه كما في المتصفّح.
 *
 * ── واختبارُ الاختبار مُدمَج: كسراتٌ تُحقن في المصدر الحقيقيّ ويجب أن يسقط
 *    كلٌّ منها **لسببه**، والمرساةُ فريدةٌ أو يتوقّف الفحص (كسرةٌ لا تُحقن تمرّ).
 */
const fs = require('fs');
const path = require('path');
const { walk } = require('./lib/walk');

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

// 🔴 وعدٌ لا يُحسم يُفرغ حلقةَ الأحداث فيخرج Node بصفرٍ صامت — والتعلّقُ فشل.
let stage = 'البدء';
process.on('beforeExit', () => {
    console.log(`  ✗ تعلّق عند «${stage}»: وعدٌ لم يُحسم — والتعلّقُ فشلٌ لا نجاح`);
    process.exit(1);
});
const { ROOT, settle, clone, same, jsonb, makeServer, load, mount, SYNTH, REAL, mountLoaded, STORE_NAME_MESSAGES } = require('./lib/profileHarness');

const attempt = async (label, fn, mutations) => {
    stage = label;
    try { return await fn(mutations); } catch (e) { return { error: String(e && e.message || e) }; }
};
const shape = (e) => ({ op: e.op, cols: e.cols, where: (e.where || []).map(([k, c]) => `${k}.${c}`), returning: e.returning, rows: e.rows });
const NOT_SAVED = 'لم يُحفظ التعديل';
const FORBIDDEN = 'لا يُسمح بهذا التعديل';

/* ═════════════════════════ السيناريوهات ═════════════════════════ */

/** ① الكاتب: تحديثٌ لا إدراج، لعمودٍ واحدٍ بعينه، ويُثبَت بالصفّ المكتوب؛ والقائمتان ليستا له. */
const writerContract = async (m) => {
    const srv = makeServer();
    const { W } = load(srv, m);
    await W.patchProfile('viewer', { name: 'س' });
    const reason = async (patch) => { try { await W.patchProfile('viewer', patch); return 'ok'; } catch (e) { return e && e.reason; } };
    const listFollow = await reason({ followedMerchants: ['X'] });
    const listAlerts = await reason({ smartAlerts: [{ keywords: ['X'] }] });
    return { log: srv.writes().map(shape), name: srv.rows.viewer.name, listFollow, listAlerts,
        follows: srv.rows.viewer.followed_merchants, alerts: srv.rows.viewer.smart_alerts };
};

/** ② الكتابةُ المشروطة: الختمُ يُقرأ، وكتابةٌ بختمٍ قديمٍ صفرُ صفوفٍ لا تمسّ الصفّ، وختمٌ فارغٌ `is null`. */
const casContract = async (m) => {
    const srv = makeServer();
    const { W } = load(srv, m);
    const r = await W.readProfileLists('viewer');
    const ok1 = await W.writeListIfUnchanged('viewer', 'followed_merchants', ['A', 'B', 'C'], r.at);
    const stale = await W.writeListIfUnchanged('viewer', 'followed_merchants', ['Z'], r.at);
    const afterStale = clone(srv.rows.viewer.followed_merchants);
    srv.rows.viewer.updated_at = null;
    const okNull = await W.writeListIfUnchanged('viewer', 'followed_merchants', ['A', 'B', 'C', 'N'], null);
    return { r, ok1, stale, afterStale, okNull, server: srv.rows.viewer.followed_merchants,
        readCols: srv.reads()[0] && srv.reads()[0].cols, log: srv.writes().map(shape) };
};

/** ③ ملفٌّ مصطنع (CW-1): «تابِع» متجراً يتابعه الخادمُ والشاشةُ لم تعرضه بعد ⇒ يبقى متابَعاً. */
const syntheticBase = async (m) => {
    const srv = makeServer();
    const env = load(srv, m);
    const { app, W } = mount(env, SYNTH);
    const shown0 = app.view().followed;
    const okA = await W.setFollowMerchant('A', true);
    const afterA = { server: clone(srv.rows.viewer.followed_merchants), shown: app.view().followed, writes: srv.writes().length };
    const okC = await W.setFollowMerchant('C', true);
    return { shown0, okA, afterA, okC, server: srv.rows.viewer.followed_merchants, shown: app.view().followed,
        reads: srv.reads().length, alerts: app.shown };
};

/** ④ البوتُ يكتب بين قراءة الموقع وكتابته (XS-2) ⇒ الكتابةُ تُرفض بالشرط، وتُعاد على ما وُجد. */
const botBetween = async (m) => {
    const srv = makeServer();
    const env = load(srv, m);
    const { app, W } = mountLoaded(env, srv);
    srv.onUpdate.push(() => srv.bot('viewer', { followed_merchants: [...srv.rows.viewer.followed_merchants, 'X'] }));
    const ok = await W.setFollowMerchant('C', true);
    return { ok, server: srv.rows.viewer.followed_merchants, shown: app.view().followed, alerts: app.shown,
        path: srv.log.map((e) => (e.op === 'update' ? `update:${e.rows}` : e.op)) };
};

/** ⑤ ثلاثُ نقراتٍ والأولى تفشل (CW-3): تسقط وحدها ويُقال سببُها، والباقيتان تُكتبان. */
const tripleTap = async (m) => {
    const srv = makeServer();
    const env = load(srv, m);
    const { app, W } = mountLoaded(env, srv);
    srv.hold = true;
    srv.next.push({ on: 'update', kind: 'forbidden' });
    const c = W.setFollowMerchant('C', true);
    const d = W.setFollowMerchant('D', true);
    const a = W.setFollowMerchant('A', false);
    await settle();
    const mid = app.view().followed;
    srv.hold = false; srv.release();
    const [okC, okD, okA] = await Promise.all([c, d, a]);
    await settle();
    return { okC, okD, okA, mid, server: srv.rows.viewer.followed_merchants, shown: app.view().followed,
        alerts: app.shown, updates: srv.writes().length };
};

/** ⑥ تبديلُ الحساب ونيّةٌ في الطريق (CW-2): لا تحجب قوائمَ اللاحق، ولا تُكتب بجلسته، ولا تُقال له. */
const switchAccounts = async (m) => {
    const srv = makeServer();
    const env = load(srv, m);
    const { app, W } = mountLoaded(env, srv);
    srv.holdReads = true;
    const c = W.setFollowMerchant('C', true);
    await settle();
    app.switchTo(null);                                        // خروجٌ من أيّ طريق
    const afterOut = app.view();
    srv.session = 'seller';
    app.switchTo({ id: 'seller', name: 'تاجر', userType: 'seller' });
    W.listsLoaded('seller', REAL(srv, 'seller'));
    const seller = app.view();
    const at = srv.log.length;
    srv.holdReads = false; srv.releaseReads();
    const okC = await c;
    await settle();
    return { afterOut, seller, okC, later: srv.log.slice(at).map((e) => `${e.op}:${e.uid}`), viewer: srv.rows.viewer.followed_merchants,
        sellerNow: app.view().followed, alerts: app.shown };
};

/** ⑦ خروجٌ لا يمرّ بـ`logout` (CW-4): القوائمُ تُفرغ مع الحساب. */
const signOut = async (m) => {
    const srv = makeServer();
    const env = load(srv, m);
    const { app } = mountLoaded(env, srv);
    const before = app.view();
    app.switchTo(null);
    return { before, after: app.view() };
};

/** ⑧ التنبيهاتُ بالقيمة (CW-4): ترتيبُ مفاتيح `jsonb` لا يفرّق، وإضافةُ البوت لا تُزيح الحذف. */
const alertsByValue = async (m) => {
    const srv = makeServer();
    srv.rows.viewer.smart_alerts = jsonb([{ keywords: ['قهوة'] }, { categories: ['food'], radiusKm: 5 }]);
    const env = load(srv, m);
    const { app, W } = mountLoaded(env, srv);
    // أ) تنبيهٌ قائمٌ يُضاف ثانيةً بترتيب مفاتيح التطبيق ⇒ لا يتكرّر ولا يُكتب
    const okDup = await W.addSmartAlert({ categories: ['food'], radiusKm: 5 });
    const dup = { count: srv.rows.viewer.smart_alerts.length, writes: srv.writes().length };
    // ب) حذفُ ما تعرضه الشاشة، والبوتُ أضاف تنبيهاً في أوّل القائمة لم يصل صداه
    const food = app.view().alerts[1];
    srv.bot('viewer', { smart_alerts: [{ keywords: ['عطور'] }, ...srv.rows.viewer.smart_alerts] });
    const okRm = await W.removeSmartAlert(food);
    const afterRm = clone(srv.rows.viewer.smart_alerts);
    // ج) إضافةٌ ثمّ حذفُها قبل أن تُكتب، بالكائن الذي تعرضه الشاشة (بترتيب التطبيق)
    srv.hold = true;
    const rule = { radiusKm: 3, categories: ['cafe'], coords: { lng: 46.7, lat: 24.7 } };
    const add = W.addSmartAlert(rule);
    await settle();
    const pendingShown = app.view().alerts.find((r) => r.radiusKm === 3);
    const rm = W.removeSmartAlert(pendingShown);
    srv.hold = false; srv.release();
    const [okAdd, okRm2] = await Promise.all([add, rm]);
    await settle();
    return { okDup, dup, okRm, afterRm, okAdd, okRm2, final: clone(srv.rows.viewer.smart_alerts),
        shown: clone(app.view().alerts), alerts: app.shown };
};

/** ⑨ إشاراتُ الخادم (⑤): أثناء الكتابة وبعدها لا تُطبَّق إن خالفت، بل يُقرأ الصفّ — مرّةً واحدة. */
const hints = async (m) => {
    const srv = makeServer();
    const env = load(srv, m);
    const { app, W } = mountLoaded(env, srv);
    const old = REAL(srv);                                     // ترطيبٌ خرج قبل النقرة
    srv.hold = true;
    const c = W.setFollowMerchant('C', true);
    await settle();
    W.listsLoaded('viewer', old);                              // يصل والكتابةُ في الطريق
    const during = app.view().followed;
    srv.hold = false; srv.release();
    await c; await settle();
    const r0 = srv.reads().length;
    W.listsLoaded('viewer', old);                              // ويصل بعد اكتمالها
    const lateNow = app.view().followed;
    await settle();
    const late = app.view().followed;
    const lateReads = srv.reads().length - r0;
    srv.bot('viewer', { followed_merchants: [...srv.rows.viewer.followed_merchants, 'X'] });
    W.listsLoaded('viewer', { followedMerchants: clone(srv.rows.viewer.followed_merchants) });   // صدى البوت
    await settle();
    const learned = app.view().followed;
    const r1 = srv.reads().length;
    W.listsLoaded('viewer', old); W.listsLoaded('viewer', old); W.listsLoaded('viewer', old);
    await settle();
    const coalesced = srv.reads().length - r1;
    const r2 = srv.reads().length;
    W.listsLoaded('viewer', REAL(srv));                        // إشارةٌ تطابق ما نعرف
    await settle();
    return { during, lateNow, late, lateReads, learned, coalesced, freeReads: srv.reads().length - r2,
        writes: srv.writes().length, server: srv.rows.viewer.followed_merchants, alerts: app.shown };
};

/** ⑩ الحجبُ يسبق المتابعة (⑥): نيّةٌ في الطريق تسقط معه، وحجبٌ يلتزم بين القراءة والكتابة يمنعها. */
const blockWins = async (m) => {
    const srv = makeServer();
    const env = load(srv, m);
    const one = mountLoaded(env, srv);
    srv.holdReads = true;
    const c = one.W.setFollowMerchant('C', true);              // قُرئ الصفُّ (بلا حجب) وردُّه في الطريق
    await settle();
    srv.bot('viewer', { blocked_merchants: ['C'] });           // `blockService` كتب الحجبَ في القاعدة
    await one.W.setBlockMerchant('C', true);                   // ثمّ مرآتُه هنا
    const shownNow = one.app.view();
    srv.holdReads = false; srv.releaseReads();
    const okC = await c; await settle();
    const a = { okC, shownNow, server: clone(srv.rows.viewer.followed_merchants), writes: srv.writes().length, alerts: one.app.shown.slice() };

    const srv2 = makeServer();
    const env2 = load(srv2, m);
    const two = mountLoaded(env2, srv2);
    srv2.onUpdate.push(() => srv2.bot('viewer', { blocked_merchants: ['D'] }));   // حجبٌ من جهازٍ آخر بين القراءة والكتابة
    const okD = await two.W.setFollowMerchant('D', true);
    const b = { okD, server: clone(srv2.rows.viewer.followed_merchants), shown: two.app.view(), alerts: two.app.shown.slice(),
        updates: srv2.writes().length };
    return { a, b };
};

/** ⑪ صفٌّ يتغيّر بين كلّ قراءةٍ وكتابة: أربعُ محاولاتٍ ثمّ «لم يُحفظ» — لا دورانٌ بلا نهاية. */
const exhaustion = async (m) => {
    const srv = makeServer();
    const env = load(srv, m);
    const { app, W } = mountLoaded(env, srv);
    for (let i = 0; i < 8; i++) srv.onUpdate.push(() => srv.bot('viewer', { smart_alerts: [...srv.rows.viewer.smart_alerts, { keywords: ['b' + i] }] }));
    const ok = await W.setFollowMerchant('C', true);
    await settle();
    return { ok, updates: srv.writes().length, reads: srv.reads().length, server: srv.rows.viewer.followed_merchants,
        shown: app.view().followed, alerts: app.shown, botWrites: srv.rows.viewer.smart_alerts.length - 1 };
};

/** ⑫ تعذّرُ القراءة: لا كتابةَ تُخمَّن، والسببُ يُقال، والشاشةُ على ما تعرفه. */
const readFails = async (m) => {
    const srv = makeServer();
    const env = load(srv, m);
    const { app, W } = mount(env, SYNTH);
    srv.next.push({ on: 'select', kind: 'offline' });
    const ok = await W.setFollowMerchant('C', true);
    return { ok, writes: srv.writes().length, server: srv.rows.viewer.followed_merchants, shown: app.view().followed, alerts: app.shown };
};

/** ⑬ اللغة: تتبدّل فوراً، وتُحفظ وحدها، وفشلُ حفظها يُقال. */
const language = async (m) => {
    const srv = makeServer();
    const env = load(srv, m);
    const { app, W } = mount(env, REAL(srv));
    W.setLanguage('en');
    await settle();
    const saved = srv.rows.viewer.preferred_lang;
    srv.next.push({ on: 'update', kind: 'offline' });
    W.setLanguage('ar');
    await settle();
    return { saved, after: srv.rows.viewer.preferred_lang, ui: app.lang, shown: app.shown, cols: srv.writes().map((x) => x.cols.join()) };
};

/** ⑭ حقولُ النماذج: تُنتظر، وترمي بسببها، ولا تمسّ الواجهةَ قبل النجاح. */
const fields = async (m) => {
    const srv = makeServer();
    srv.session = 'seller';
    const env = load(srv, m);
    const seller = { id: 'seller', name: 'تاجر', userType: 'seller', shop: 'متجر قديم', phone: '0500000002', contactPhone: '0500000002' };
    env.setMem({ ...seller });
    const { app, W } = mount(env, { ...seller });
    const out = {};
    await W.updateProfile({ workingHours: { enabled: true, days: { 0: [['09:00', '17:00']] } } });
    out.hours = srv.rows.seller.working_hours;
    out.hoursUi = app.user.workingHours;
    out.hoursMem = env.mem()?.workingHours;
    const reason = async (patch) => { try { await W.updateProfile(patch); return 'ok'; } catch (e) { return e && e.reason; } };
    out.phoneTaken = await reason({ phone: '0500000001' });
    out.rename = await reason({ shop: 'اسم جديد' });
    srv.rows.seller.shop = null;
    out.claim = await reason({ shop: 'خصم ٥٠٪ على كل شيء' });
    out.firstName = await reason({ shop: 'متجر البنّ' });
    srv.next.push({ on: 'update', kind: 'forbidden' });
    out.forbidden = await reason({ contactPhone: '0555555555' });
    out.contactAfterForbidden = { server: srv.rows.seller.contact_phone, ui: app.user.contactPhone };
    srv.next.push({ on: 'update', kind: 'offline' });
    out.offline = await reason({ contactPhone: '0555555555' });
    srv.next.push({ on: 'update', kind: 'zero' });
    out.zero = await reason({ contactPhone: '0555555555' });
    out.unknownField = await reason({ email: 'x@y.z' });
    out.writesSeen = srv.writes().map((x) => x.op).filter((x, i, a) => a.indexOf(x) === i);
    return out;
};

/** ⑮ مهلةُ الخادم: سببٌ مسمّى لا دورانٌ إلى الأبد. */
const timeout = async (m) => {
    const srv = makeServer();
    const { W } = load(srv, m, { timeoutMs: 30 });
    srv.next.push({ on: 'update', kind: 'hang' });
    try { await W.patchProfile('viewer', { name: 'س' }); return 'ok'; } catch (e) { return e && e.reason; }
};

/** ⑯ الزائر (⑦): لا متابعةَ بلا حساب ولا بشارة — يُقال له أن يدخل، وقبل معرفة الجلسة «يُحمَّل». */
const guest = async (m) => {
    const srv = makeServer();
    const g = mount(load(srv, m), null, { ready: true });
    const ok = await g.W.setFollowMerchant('C', true);
    const shown = g.app.view().followed;
    const early = mount(load(srv, m), null, { ready: false });
    const okEarly = await early.W.setFollowMerchant('C', true);
    return { ok, shown, msgs: g.app.shown, okEarly, msgsEarly: early.app.shown, net: srv.log.length };
};

/**
 * ⑱ أثرا الإقلاع (`[]`) والريل‑تايم (`[user?.id]`) في `AppContext` يحملان أوّلَ نسخةٍ من
 * `listsLoaded` ما عاش التطبيق — فهويّتُها يجب ألّا تتبدّل مع أيّ رسم: كتابةٍ ولا إشارةٍ ولا
 * جاهزيّةِ جلسةٍ ولا لغةٍ ولا تبديلِ حسابٍ ولا خروج. وإلّا نادى الأثرُ نسخةً قديمةً بحالٍ قديمة.
 */
const stableHint = async (m) => {
    const srv = makeServer();
    const env = load(srv, m);
    const { app, W } = mountLoaded(env, srv);
    const first = W.listsLoaded;
    const seen = [];
    const note = (step) => { app.view(); seen.push([step, W.listsLoaded === first]); };
    await W.setFollowMerchant('C', true); note('follow');
    W.listsLoaded('viewer', { followedMerchants: ['A'] }); await new Promise((r) => setTimeout(r, 0)); note('hint');
    app.ready = false; note('auth-not-ready'); app.ready = true; note('auth-ready');
    W.setLanguage('en'); await new Promise((r) => setTimeout(r, 0)); note('language');
    app.switchTo({ id: 'seller', name: 'تاجر', userType: 'seller' }); note('switch');
    app.switchTo(null); note('sign-out');
    return { seen, moved: seen.filter(([, same2]) => !same2).map(([step]) => step) };
};

/* ── ⑲–㉓ قواعدُ الشاشات (v17.32): «أكمل بياناتك» · تغييرُ الجوّال · رقمُ التواصل ── */
const asErr = (fn) => { try { return fn(); } catch (e) { return { error: (e && e.reason) || String(e) }; } };
const ROW = (o) => ({ userType: 'buyer', phone: '', shop: '', contactPhone: '', ...o });
const FORM = (o) => ({ name: 'سارة', phone: '0551234567', userType: '', shop: '', ...o });

/**
 * ⑲ «أكمل بياناتك» يُقرّر على صفّ الحساب: لا شيءَ للأدمن · النوعُ لمشترٍ إن تغيّر وحده (ولا يُكتب لتاجرٍ
 *    أبداً) · اسمٌ قائمٌ لا يُعاد · الجوّالُ ورقمُ التواصل بالرقم لا بالحرف · وشاشةٌ قديمةٌ لا تُقرّر.
 */
const completionPlan = async (m) => {
    const { W } = load(makeServer(), m);
    const plan = (row, form, shown) => asErr(() => W.planProfileCompletion(ROW(row), FORM(form), shown));
    const BUYER = { seller: false, shop: '' };
    return {
        admin: plan({ userType: 'admin' }, { userType: 'seller', shop: 'متجر' }, BUYER),
        firstSeller: plan({}, { userType: 'seller', shop: 'متجر البنّ' }, BUYER),
        firstBuyer: plan({}, { userType: 'buyer' }, BUYER),
        nullType: plan({ userType: '' }, { userType: 'buyer' }, BUYER),
        buyerAgain: plan({ phone: '0551234567', contactPhone: '0551234567' }, { userType: 'buyer' }, BUYER),
        sellerSamePhone: plan({ userType: 'seller', phone: '+966551234567', contactPhone: '+966551234567' },
            { userType: 'seller', shop: 'متجر' }, { seller: true, shop: '' }),
        sellerWithShop: plan({ userType: 'seller', phone: '0551234567', shop: 'متجر قديم', contactPhone: '0551234567' },
            { userType: 'seller' }, { seller: true, shop: 'متجر قديم' }),
        separate: plan({ userType: 'seller', phone: '0551111111', shop: 'م', contactPhone: '0559999999' },
            { userType: 'seller', phone: '0552222222' }, { seller: true, shop: 'م' }),
        mirrored: plan({ userType: 'seller', phone: '0551111111', shop: 'م', contactPhone: '+966551111111' },
            { userType: 'seller', phone: '0552222222' }, { seller: true, shop: 'م' }),
        emptyContact: plan({ phone: '0551111111' }, { userType: 'buyer', phone: '0551111111' }, BUYER),
        staleType: plan({ userType: 'seller', shop: 'م' }, { userType: 'buyer' }, BUYER),
        staleShop: plan({ userType: 'seller', shop: 'م' }, { userType: 'seller' }, { seller: true, shop: '' }),
        noType: plan({}, { userType: '' }, BUYER),
        noShop: plan({ userType: 'seller' }, { userType: 'seller', shop: '   ' }, { seller: true, shop: '' }),
    };
};

/** ⑳ ما تفتح عليه الشاشة: الجوّالُ بصيغة الحقل أو فارغ · التاجرُ لا يُسأل عن نوعه · اسمُ المتجر مشذَّباً. */
const completionStart = async (m) => {
    const { W } = load(makeServer(), m);
    return [
        W.completionDefaults({ phone: '+966551234567', userType: 'seller', shop: '  متجر  ' }),
        W.completionDefaults({ phone: '٠٥٥١٢٣٤٥٦٧', userType: 'buyer', shop: null }),
        W.completionDefaults({ phone: '+14155552671', userType: 'admin' }),
        W.completionDefaults({ phone: '12345' }),
        W.completionDefaults(null),
    ];
};

// ㉑ و㉑ب (رقمُ التواصل: يتبع الجوّال · صيغُه · الحقل · واتساب) في `scripts/test-contact-number.js` منذ v17.32.

/** ㉒ قراءةُ صفّ الحساب: أعمدتُه الأربعة · صفُّ غيرك (RLS) «يُحمَّل» لا صفٌّ فارغ · الانقطاعُ بسببه · وبلا معرّفٍ لا طلب. */
const accountBasics = async (m) => {
    const srv = makeServer();
    const { W } = load(srv, m);
    const read = async (uid) => { try { return await W.readAccountBasics(uid); } catch (e) { return { error: (e && e.reason) || String(e) }; } };
    const own = await read('viewer');
    const cols = srv.reads().map((e) => e.cols.join());
    const other = await read('seller');
    srv.next.push({ on: 'select', kind: 'offline' });
    const off = await read('viewer');
    const before = srv.log.length;
    const none = await read('');
    return { own, cols, other, off, none, noRequest: srv.log.length === before };
};

/**
 * ㉓ تاجرٌ له متجرٌ وجوّالٌ (بصيغةٍ أخرى في الذاكرة) يُكمل بياناته — الخطّةُ ثمّ الكاتبُ الحقيقيّ على الخادم:
 *    يُكتب الاسمُ وحده، فلا يرفضه حارسُ تغيير الاسم ولا قيدُ تفرّد الجوّال.
 */
const completeSeller = async (m) => {
    const srv = makeServer();
    srv.session = 'seller';
    const { W } = load(srv, m);
    const shown = W.completionDefaults({ id: 'seller', userType: 'seller', phone: '+966500000002', shop: 'متجر قديم' });
    const plan = W.planProfileCompletion(await W.readAccountBasics('seller'),
        { name: 'تاجر جديد', phone: shown.phone, userType: 'seller', shop: '' }, shown);
    let reason = 'ok';
    try { await W.patchProfile('seller', plan.patch); } catch (e) { reason = e && e.reason; }
    const row = srv.rows.seller;
    return { shownPhone: shown.phone, patch: plan.patch, checkPhone: plan.checkPhone, reason,
        writes: srv.writes().map((x) => x.cols.join()), row: { name: row.name, shop: row.shop, phone: row.phone, type: row.user_type } };
};

/**
 * ㉔ الرقمُ الضريبيّ للمتجر (SC-1): تحديثٌ لصفّ المتجر لا إدراج — الإدراجُ يرفضه حارسُ الاشتراك لكلّ تاجر، لأن
 *    القيمَ الافتراضيّة لأعمدة الفوترة تجعله «يمسّها» · عموداه وحدهما ويُثبَت بالصفّ المكتوب · الأرقامُ العربيّة
 *    تُقرأ · الفارغُ «غيرُ مسجّل» · الصيغةُ تُفحص قبل الإرسال (لا قيدَ عليها في القاعدة) · صفرُ صفوفٍ «لم نجد ملفَّ
 *    متجرك» · المنعُ والانقطاعُ يُسمّيان · ولا يُرسل بلا معرّف.
 */
const storeVat = async (m) => {
    const srv = makeServer();
    srv.session = 'seller';
    const { W } = load(srv, m);
    const reason = async (id, v) => { try { await W.saveStoreVat(id, v); return 'ok'; } catch (e) { return (e && e.reason) || String(e); } };
    const row = () => ({ vat: srv.stores.seller.vat_number, status: srv.stores.seller.vat_status });
    const out = {};
    out.save = await reason('seller', ' ٣١٠١٢٣٤٥٦٧٨٩٠٠٣ ');
    out.afterSave = row();
    out.clear = await reason('seller', '');
    out.afterClear = row();
    const before = srv.log.length;
    out.invalid = await reason('seller', '3101');
    out.invalidRequests = srv.log.length - before;
    out.afterInvalid = row();
    out.other = await reason('viewer', '310123456789003');   // صفُّ متجرٍ ليس لصاحب الجلسة (أو لا صفّ)
    srv.next.push({ on: 'update', kind: 'forbidden' });
    out.forbidden = await reason('seller', '310123456789003');
    srv.next.push({ on: 'update', kind: 'offline' });
    out.offline = await reason('seller', '310123456789003');
    const beforeNoId = srv.log.length;
    out.noId = await reason('', '310123456789003');
    out.noIdRequests = srv.log.length - beforeNoId;
    out.writes = srv.writes().map((e) => ({ table: e.table, ...shape(e) }));
    out.cr = srv.stores.seller.cr_number;
    return out;
};

/**
 * ㉕ ملفُّ المتجر في الذاكرة (SC-3): أعمدةُ الدليل العامّ وحدها مهما حمل الصفُّ الوارد — فلا جوّالَ دخولٍ ولا
 *    بريدَ ولا عدّاداتٌ خاصّة ولا قوائمُ صاحبه، ويبقى رقمُ التواصل الفارغُ فارغاً (لا يُملأ بغيره).
 */
const publicSeller = async (m) => {
    const srv = makeServer();
    const env = load(srv, m, { extra: ['src/repositories/userRepository.ts'] });
    const U = env.X['src/repositories/userRepository.ts'];
    const p = U.mapPublicSellerRow({ id: 'S', name: 'نورة', shop: 'متجر', phone: '0500000009', email: 'x@y.z', contact_phone: '',
        user_type: 'seller', bio: 'نبذة', followed_merchants: ['A'], smart_alerts: [{ keywords: ['قهوة'] }], blocked_merchants: ['B'],
        savings: 5, bookings_count: 2, preferred_lang: 'en' });
    return { phone: p.phone, email: p.email, savings: p.savings, bookings: p.bookingsCount, contact: p.contactPhone, shop: p.shop,
        bio: p.bio, type: p.userType, lang: p.preferredLang, lists: [p.followedMerchants, p.smartAlerts, p.blockedMerchants],
        cols: U.PUBLIC_SELLER_COLUMNS };
};

/**
 * ㉖ تبديلُ الحساب والكتابةُ في الطريق ثمّ تفشل (TS-1): الطلبُ خرج بجلسة صاحبه قبل التبديل، وسببُ فشله
 *    لا يُقال للحساب اللاحق — فالحاضرُ يُسأل قبل كلّ رسالة كما يُسأل قبل كلّ طلب.
 */
const switchDuringWrite = async (m) => {
    const srv = makeServer();
    const env = load(srv, m);
    const { app, W } = mountLoaded(env, srv);
    srv.hold = true;                                           // تُمسك الكتابةُ بعد القراءة
    srv.next.push({ on: 'update', kind: 'forbidden' });       // وتفشل حين تصل
    const c = W.setFollowMerchant('C', true);
    await settle();
    const held = srv.held.length;
    const sentAs = srv.writes().map((e) => e.sess);
    srv.session = 'seller';
    app.switchTo({ id: 'seller', name: 'تاجر', userType: 'seller' });
    W.listsLoaded('seller', REAL(srv, 'seller'));
    srv.hold = false; srv.release();
    const okC = await c;
    await settle();
    return { held, sentAs, okC, alerts: app.shown.slice(), viewer: clone(srv.rows.viewer.followed_merchants) };
};

/**
 * ㉗ مرآةُ بيانات الدخول بعد «أكمل بياناتك» (SC-6): نجاحٌ بنداءٍ واحد · رفضٌ (`{ error }`) يُعاد مرّةً · رميٌ
 *    لا يُفلت ولا يُفشل ما حُفظ · فشلان يُسجَّلان ويُعاد السبب.
 */
const authMirror = async (m) => {
    const out = {};
    for (const [name, faults] of [['ok', []], ['errorThenOk', ['error']], ['throwThenOk', ['throw']], ['twice', ['error', 'throw']]]) {
        const srv = makeServer();
        const { W } = load(srv, m);
        srv.authFaults = faults.slice();
        let threw = null, ret;
        try { ret = await W.mirrorAuthMetadata({ name: 'سارة', user_type: 'seller' }, 0); } catch (e) { threw = String(e); }
        out[name] = { calls: srv.authCalls.length, failed: ret != null, threw, warns: srv.warns.length,
            data: srv.authCalls[0] || null };
    }
    return out;
};

/**
 * ㉘ اللغة (TS-5): نقرتان سريعتان والأولى أبطأُ على الطريق — الحسابُ ينتهي على الأخيرة، لأن الكتاباتِ في دورٍ
 *    واحد (`langChain`) فلا تُرسَل الثانيةُ قبل أن تُحسم الأولى. ولو أُرسلتا معاً لالتزمت الأولى أخيراً: الواجهةُ
 *    عربيّةٌ والحسابُ إنجليزيّ، فتصل رسائلُ البوتين والبريد والإشعارات بغير لغة صاحبها.
 *    وفشلُ الحفظ في واجهةٍ إنجليزيّة يُقال بالإنجليزيّة كلُّه (النصُّ وسببُه).
 */
const langOrder = async (m) => {
    const srv = makeServer();
    const env = load(srv, m);
    const { app, W } = mount(env, REAL(srv));
    srv.hold = true;
    W.setLanguage('en');
    W.setLanguage('ar');
    await settle();
    const inFlight = srv.held.length;
    for (let i = 0; i < 4; i++) { srv.releaseReversed(); await settle(); }
    srv.hold = false; srv.release(); await settle();
    const server = srv.rows.viewer.preferred_lang;
    const ui = app.lang;
    let enAlert = '';
    try {
        global.document.documentElement.lang = 'en';      // كما يضبطه `AppContext` بعد رسم الواجهة الإنجليزيّة
        srv.next.push({ on: 'update', kind: 'offline' });
        W.setLanguage('en');
        await settle();
        enAlert = String(app.shown.slice(-1)[0] || '');
    } finally { global.document.documentElement.lang = 'ar'; }
    return { inFlight, server, ui, enAlert, writes: srv.writes().map((x) => x.cols.join()) };
};

/**
 * ㉙ حفظُ حقلٍ في الطريق ثمّ يتبدّل الحساب (TS-7): الكتابةُ تلتزم في صفّ صاحبها، وما حفظه لا يُدمج في ملفّ
 *    اللاحق — لا في الواجهة ولا في ذاكرة الجلسة — وإلّا فتح اللاحقُ محرّراتِه بقيم سابقه وكتبها في صفّه.
 */
const fieldsSwitch = async (m) => {
    const srv = makeServer();
    const env = load(srv, m);
    const viewer = { id: 'viewer', name: 'مشترٍ', userType: 'buyer', phone: '0500000001', contactPhone: '0500000001' };
    env.setMem({ ...viewer });
    const { app, W } = mount(env, { ...viewer });
    srv.hold = true;
    const p = W.updateProfile({ name: 'اسمٌ جديد', contactPhone: '0555000111' });
    await settle();
    const held = srv.held.length;
    const seller = { id: 'seller', name: 'تاجر', userType: 'seller', phone: '0500000002', contactPhone: '0500000002' };
    srv.session = 'seller';
    env.setMem({ ...seller });
    app.switchTo({ ...seller });
    srv.hold = false; srv.release();
    let threw = null;
    try { await p; } catch (e) { threw = (e && e.reason) || String(e); }
    await settle();
    const mem = env.mem() || {};
    return { held, threw, ui: [app.user.id, app.user.name, app.user.contactPhone], mem: [mem.id, mem.name, mem.contactPhone],
        server: [srv.rows.viewer.name, srv.rows.viewer.contact_phone], sellerRow: [srv.rows.seller.name, srv.rows.seller.contact_phone] };
};

/* ── ㉑ب·㉚–㉜ المراجعةُ الثالثة (v17.32): كلُّ حالةٍ تحمل توقّعها، والسيناريو يُعيد ما سقط منها بأسمائها ── */
const ARABIC = /[\u0600-\u06FF]/;
/** نصٌّ عربيٌّ لا يحمل حرفاً لاتينيّاً · ونصٌّ إنجليزيٌّ لا يحمل حرفاً عربيّاً. */
const pureAr = (s) => typeof s === 'string' && ARABIC.test(s) && !/[A-Za-z]/.test(s);
const pureEn = (s) => typeof s === 'string' && /[A-Za-z]/.test(s) && !ARABIC.test(s);
/** يُجري `fn` بلغة واجهةٍ (`<html lang>` كما يضبطه `AppContext`) ثمّ يُعيدها عربيّة — نجح أو رمى. */
const inLang = async (lang, fn) => {
    global.document.documentElement.lang = lang;
    try { return await fn(); } finally { global.document.documentElement.lang = 'ar'; }
};
const fellOf = (cases) => Object.keys(cases).filter((id) => !cases[id]);

/**
 * ㉚ الاسمُ الأوّل للمتجر على الخادم (TST-4): حارسُ الهجرة (`taki_assert_store_name`) يرفض بـHINT `P0034` والسببُ في
 *    DETAIL — وPostgREST يُسمّي الحقلَ `details` — فيقول الكاتبُ الحقيقيُّ السببَ بعينه وبلغة الواجهة، ولا يُكتب شيء.
 *    والادّعاءُ السعريُّ يجتاز حارسَ الاسم ثمّ يرفضه حارسُه (HINT آخر). المشتري (`viewer`، بلا اسم متجر) يُسمّي
 *    متجرَه الأوّل، و«متجر قديم» اسمُ متجر التاجر القائم. [المعرّف · الاسم · DETAIL الخادم · السببُ في الواجهة]
 */
const NAME_CASES = [
    ['حرفٌ واحد', 'ك', 'BAD_NAME', 'store_name_invalid'],
    ['أطولُ من ستّين', 'م'.repeat(61), 'BAD_NAME', 'store_name_invalid'],
    ['رموزٌ بلا حرف', '!!! ؟؟', 'BAD_NAME', 'store_name_invalid'],
    ['كلمةٌ ممنوعة', 'متجر كلمةممنوعة', 'BAD_WORDS', 'store_name_words'],
    ['اسمُ متجرٍ قائم', 'متجرٌ  قديم!', 'NAME_TAKEN', 'store_name_taken'],
    ['ادّعاءٌ سعريّ', 'خصم ٥٠٪ على كل شيء', null, 'price_claim'],
    ['صالح', 'متجر البنّ', null, 'ok'],
];
/** ما لا يرفعه الحارس ويقرؤه المخطِّطُ نفسُه: سببُ الفحص المسبق (`taki_check_store_name`) ورمزٌ لم نعرفه بعد. */
const NAME_DETAILS = [['DETAIL PRICE_CLAIM', 'PRICE_CLAIM', 'price_claim'], ['DETAIL مجهول', 'SOMETHING_NEW', 'store_name_invalid']];
const firstStoreName = async (m) => {
    const cases = {};
    const seen = {};
    for (const [id, shop, detail, want] of NAME_CASES) {
        const one = async () => {
            const srv = makeServer();
            const { W } = load(srv, m);
            try { await W.patchProfile('viewer', { shop }); } catch (e) {
                const wire = (e && typeof e.detail === 'object' && e.detail) || {};
                return { reason: e && e.reason, message: String((e && e.message) || ''), hint: wire.hint ?? null, details: wire.details ?? null,
                    shop: srv.rows.viewer.shop };
            }
            return { reason: 'ok', message: '', hint: null, details: null, shop: srv.rows.viewer.shop };
        };
        const ar = await inLang('ar', one);
        const en = await inLang('en', one);
        seen[id] = { ar, en: { reason: en.reason, message: en.message } };
        cases[id] = ar.reason === want && en.reason === want && (want === 'ok'
            ? ar.shop === shop && en.shop === shop
            : ar.shop === null && en.shop === null && pureAr(ar.message) && pureEn(en.message)
                // الخادمُ رفض للسبب المقصود — لا لغيره ممّا يُترجَم إلى السبب نفسِه.
                && (detail ? ar.hint === 'P0034' && ar.details === detail : ar.hint === 'PRICE_CLAIM_NOT_ALLOWED'));
    }
    const { W } = load(makeServer(), m);
    for (const [id, details, want] of NAME_DETAILS) {
        const wire = { code: 'P0001', hint: 'P0034', details, message: 'x' };
        const ar = await inLang('ar', () => W.profileWriteErrorFrom(wire));
        const en = await inLang('en', () => W.profileWriteErrorFrom(wire));
        seen[id] = { ar: { reason: ar.reason, message: ar.message }, en: { reason: en.reason, message: en.message } };
        cases[id] = ar.reason === want && en.reason === want && pureAr(ar.message) && pureEn(en.message);
    }
    const fell = fellOf(cases);
    return { ran: Object.keys(cases).length, fell, seen: Object.fromEntries(fell.map((id) => [id, seen[id]])) };
};

/**
 * ㉛ النموذجُ يُحفظ للحساب الذي فُتح له (STA-1): `updateProfile(data, expectId)` الحقيقيّ يرمي «تبدّل الحساب» ولا
 *    يُرسل طلباً حين يكون الحاضرُ غيرَه — في مرجع الرسم (`userRef`، تبويبٌ آخر دخل بحسابٍ آخر ورُسم) أو في ذاكرة
 *    الجلسة (يكتبها مستمعُ الدخول لحظةَ الحدث، قبل الرسم). والمطابقُ يكتب، وذاكرةٌ لم تُملأ بعد لا تُعدّ تبدّلاً.
 *    وإلّا كُتب ما ملأه المشتري في صفّ التاجر الذي دخل بعده.
 */
const expectAccount = async (m) => {
    const VIEWER = { id: 'viewer', name: 'مشترٍ', userType: 'buyer', phone: '0500000001', contactPhone: '0500000001' };
    const SELLER = { id: 'seller', name: 'تاجر', userType: 'seller', shop: 'متجر قديم', phone: '0500000002', contactPhone: '0500000002' };
    const run = async ({ session, shown, mem, name }) => {
        const srv = makeServer();
        srv.session = session;
        const env = load(srv, m);
        env.setMem(mem ? { ...mem } : null);
        const { app, W } = mount(env, { ...shown });
        const before = srv.log.length;
        let threw = null, message = '';
        try { await W.updateProfile({ name }, 'viewer'); } catch (e) { threw = (e && e.reason) || String(e); message = String((e && e.message) || ''); }
        await settle();
        return { threw, message, requests: srv.log.slice(before).map((e) => `${e.op}:${e.uid}@${e.sess}`),
            rows: [srv.rows.viewer.name, srv.rows.seller.name], ui: app.user && app.user.name };
    };
    const { W } = load(makeServer(), m);
    const textAr = await inLang('ar', () => new W.ProfileWriteError('account_changed').message);
    const textEn = await inLang('en', () => new W.ProfileWriteError('account_changed').message);
    const seen = {
        'المرجعُ تبدّل': await run({ session: 'seller', shown: SELLER, mem: SELLER, name: 'اسمُ المشتري' }),
        'الذاكرةُ تبدّلت': await run({ session: 'seller', shown: VIEWER, mem: SELLER, name: 'اسمُ المشتري' }),
        'الحسابُ نفسُه': await run({ session: 'viewer', shown: VIEWER, mem: VIEWER, name: 'اسمٌ جديد' }),
        'الذاكرةُ فارغة': await run({ session: 'viewer', shown: VIEWER, mem: null, name: 'اسمٌ جديد' }),
    };
    const halted = (r) => r.threw === 'account_changed' && r.message === textAr && r.requests.length === 0 && same(r.rows, ['مشترٍ', 'تاجر']);
    const wrote = (r) => r.threw === null && same(r.requests, ['update:viewer@viewer']) && same(r.rows, ['اسمٌ جديد', 'تاجر']) && r.ui === 'اسمٌ جديد';
    const cases = {
        'المرجعُ تبدّل': halted(seen['المرجعُ تبدّل']),
        'الذاكرةُ تبدّلت': halted(seen['الذاكرةُ تبدّلت']),
        'الحسابُ نفسُه': wrote(seen['الحسابُ نفسُه']),
        'الذاكرةُ فارغة': wrote(seen['الذاكرةُ فارغة']),
        'النصُّ عربيّاً': pureAr(textAr),
        'النصُّ إنجليزيّاً': pureEn(textEn),
    };
    const fell = fellOf(cases);
    return { ran: Object.keys(cases).length, fell, seen: Object.fromEntries(fell.map((id) => [id, seen[id] || { textAr, textEn }])) };
};

/**
 * ㉜ مهلةُ الخادم بـ`withTimeout` و`TimeoutError` الحقيقيَّين من `helpers.ts` (TST-5): الخطأُ يُعرف باسمه، فيقول
 *    كاتبُ الملفّ «تأخّر الخادم» وتقول بطاقةُ النبذة والعنوان (`storeCardFailText`، كما تناديها صفحةُ المتجر) نصَّ المهلة
 *    لا «تحقّق من اتصالك» — باللغتين. (مهلةُ الخادم المزيَّف يصنع خطأَها بنفسه، فلا ترى صنفاً فقد اسمه.)
 */
const HELPERS = 'src/utils/helpers.ts';
const ACC = 'src/utils/accountEdit.ts';
const realTimeout = async (m) => {
    const env = load(makeServer(), m, { extra: [HELPERS, ACC] });
    const { W } = env;
    const H = env.X[HELPERS], A = env.X[ACC];
    let e = null;
    const t0 = Date.now();
    try { await H.withTimeout(new Promise(() => {}), 25); } catch (x) { e = x; }
    const waited = Date.now() - t0;
    const conn = new TypeError('Failed to fetch');
    const ar = await inLang('ar', () => W.profileWriteErrorFrom(e));
    const en = await inLang('en', () => W.profileWriteErrorFrom(e));
    const seen = { name: e && e.name, cls: e instanceof H.TimeoutError, waited, writer: [ar.reason, ar.message, en.reason, en.message],
        card: [A.storeCardFailText(e, false), A.storeCardFailText(e, true)], conn: [A.storeCardFailText(conn, false), A.storeCardFailText(conn, true)] };
    const cases = {
        'الصنف': seen.cls && seen.name === 'TimeoutError' && waited >= 15 && waited < 2000,
        'الكاتبُ عربيّاً': ar.reason === 'timeout' && pureAr(ar.message),
        'الكاتبُ إنجليزيّاً': en.reason === 'timeout' && pureEn(en.message),
        'البطاقةُ عربيّاً': pureAr(seen.card[0]) && seen.card[0].startsWith('تأخّر الخادم') && seen.card[0] !== seen.conn[0],
        'البطاقةُ إنجليزيّاً': pureEn(seen.card[1]) && seen.card[1].startsWith('The server took too long') && seen.card[1] !== seen.conn[1],
    };
    return { ran: Object.keys(cases).length, fell: fellOf(cases), seen };
};

/* ═════════════════════════ الكسرات ═════════════════════════ */
const PW = 'src/repositories/profileWrite.ts';
const PWS = 'src/context/profileWrites.ts';
const M_UPSERT = { [PW]: [{
    anchor: "supabase.from('users').update(row).eq('id', uid).select('id')",
    to: "supabase.from('users').upsert({ id: uid, ...row }, { onConflict: 'id' }).select('id')",
}] };
const M_LISTS_WRITABLE = { [PW]: [{
    anchor: "    workingHours: 'working_hours',\n} as const;",
    to: "    workingHours: 'working_hours',\n    followedMerchants: 'followed_merchants',\n    smartAlerts: 'smart_alerts',\n} as const;",
}] };
const M_NO_CAS = { [PW]: [{
    anchor: "const unchanged = at === null ? row.is('updated_at', null) : row.eq('updated_at', at);",
    to: 'const unchanged = row;',
}] };
const M_INTENT_LATE = { [PWS]: [{
    // النيّةُ تُحسب بعد القراءة (القلبُ القديم) لا من الزرّ.
    anchor: "const after = op.list === 'follows' ? withFollow(fresh.followedMerchants, op) : withAlert(fresh.smartAlerts, op);",
    to: "const after = op.list === 'follows' ? withFollow(fresh.followedMerchants, { ...op, on: !fresh.followedMerchants.includes(op.id) }) : withAlert(fresh.smartAlerts, op);",
}] };
const M_NO_REREAD = { [PWS]: [{
    // الإعادةُ على أوّل قراءة (وختمِها القديم) لا على قراءةٍ طازجة.
    anchor: '                const fresh = await readProfileLists(uid);\n',
    to: '                const fresh = (acc as any).first || await readProfileLists(uid); (acc as any).first = fresh;\n',
}] };
const M_DROP_ALL = { [PWS]: [{
    // الفشلُ يُسقط كلَّ النيّات المنتظِرة لا نيّتَه وحدها.
    anchor: '        } catch (e) {\n            finish(false);\n',
    to: '        } catch (e) {\n            acc.ops.length = 0; finish(false);\n',
}] };
const M_SHARED_ACCOUNT = { [PWS]: [
    { anchor: '        let acc = accounts.current.get(uid);\n', to: "        let acc = accounts.current.get('shared');\n" },
    { anchor: '            accounts.current.set(uid, acc);\n', to: "            accounts.current.set('shared', acc);\n" },
] };
const M_NO_STALE_USER = { [PWS]: [{
    anchor: 'const stale = () => userRef.current?.id !== uid || !acc.ops.includes(op);',
    to: 'const stale = () => !acc.ops.includes(op);',
}] };
const M_NO_SWITCH_PUBLISH = { [PWS]: [{
    anchor: '        publish(uidNow);\n    }, [uidNow, publish]);',
    to: '    }, [uidNow, publish]);',
}] };
const M_REMOVE_BY_REF = { [PWS]: [{
    anchor: '    return has ? list.filter((r) => ruleKey(r) !== op.key) : list;',
    to: '    return has ? list.filter((r) => r !== op.rule) : list;',
}] };
const M_KEY_ORDER = { [PWS]: [{
    anchor: "export const ruleKey = (rule: unknown): string => JSON.stringify(rule, (_k, v) => (",
    to: "export const ruleKey = (rule: unknown): string => JSON.stringify(rule); const ruleKeySorted = (rule: unknown): string => JSON.stringify(rule, (_k, v) => (",
}] };
const M_HINT_APPLIED = { [PWS]: [{
    anchor: '            else differs ||= !sameIds(acc.follows, p.followedMerchants as string[]);\n',
    to: '            else acc.follows = p.followedMerchants as string[];\n',
}] };
const M_NO_COALESCE = { [PWS]: [{ anchor: '        if (acc.syncing) return;\n', to: '' }] };
const M_ALWAYS_SYNC = { [PWS]: [{ anchor: '        if (differs) sync(uid, acc);\n', to: '        sync(uid, acc);\n' }] };
const M_BLOCK_KEEPS_OP = { [PWS]: [{
    anchor: "            acc.ops = acc.ops.filter((o) => !(o.list === 'follows' && o.id === merchantId));\n",
    to: '',
}] };
const M_NO_BLOCK_WINS = { [PWS]: [{
    anchor: "                if (op.list === 'follows' && op.on && fresh.blockedMerchants.includes(op.id)) {   // ⑥ الحجبُ يسبق\n",
    to: '                if (false) {\n',
}] };
const M_SILENT_BLOCK = { [PWS]: [{
    anchor: "                    void alertRef.current('⚠️ ' + new ProfileWriteError('follow_blocked').message);\n", to: '' }] };
const M_REPORT_ANY_USER = { [PWS]: [{
    anchor: "            if (userRef.current?.id === uid) report(e, op.list === 'follows' ? 'follow' : 'alert');",
    to: "            report(e, op.list === 'follows' ? 'follow' : 'alert');" }] };
const M_MIRROR_IGNORES_ERROR = { [PW]: [{
    anchor: '            const { error } = await supabase.auth.updateUser({ data });\n            return error || null;',
    to: '            await supabase.auth.updateUser({ data });\n            return null;' }] };
const M_MIRROR_THROWS = { [PW]: [{
    anchor: "        } catch (e) {\n            return e || new Error('updateUser threw');\n        }",
    to: '        } finally { /* لا التقاط */ }' }] };
const M_MIRROR_NO_RETRY = { [PW]: [{
    anchor: '    if (err) {\n        await new Promise((resolve) => setTimeout(resolve, retryMs));\n        err = await once();\n    }\n', to: '' }] };
const M_NO_LANG_CHAIN = { [PWS]: [{
    // كلُّ نقرةٍ تُرسل كتابتَها فوراً (بلا دور): الأبطأُ على الطريق يلتزم أخيراً.
    anchor: '        const job = langChain.current.then(() => patchProfile(uid, { preferredLang: lang }));\n',
    to: '        const job = patchProfile(uid, { preferredLang: lang });\n' }] };
const M_LANG_EN_ARABIC = { [PWS]: [{
    anchor: "                ? 'The app language changed on this device, but it was not saved to your account, so your messages will keep arriving in the previous language. ' + err.message\n",
    to: "                ? 'تغيّرت لغةُ الواجهة على هذا الجهاز، لكنّها لم تُحفظ في حسابك. ' + err.message\n" }] };
const M_MERGE_ANY_USER = { [PWS]: [{
    anchor: '        setUser((prev: any) => (prev && prev.id === uid ? { ...prev, ...defined } : prev));\n',
    to: '        setUser((prev: any) => (prev ? { ...prev, ...defined } : prev));\n' }] };
const M_MEM_ANY_USER = { [PWS]: [{
    anchor: '        if (mem && mem.id === uid) authService.setUser({ ...mem, ...defined } as UserProfile);\n',
    to: '        if (mem) authService.setUser({ ...mem, ...defined } as UserProfile);\n' }] };
const M_NO_GIVE_UP = { [PWS]: [{
    anchor: "            throw new ProfileWriteError('not_saved', 'the profile row kept changing between read and write');\n",
    to: '',
}] };
const M_GUEST_FAKE = { [PWS]: [{
    // متابعةٌ في ذاكرة الجهاز للزائر (ما قبل v17.32): «نعم» بلا حسابٍ ولا إشعار.
    anchor: "            void alertRef.current(new ProfileWriteError(authReady.current ? 'follow_sign_in' : 'loading').message);\n            return Promise.resolve(false);\n",
    to: '            return Promise.resolve(true);\n',
}] };
const M_NO_PHONE_MAP = { [PW]: [{
    anchor: "    if (code === '23505') return new ProfileWriteError('phone_taken', err);\n",
    to: '',
}] };
const M_UI_FIRST = { [PWS]: [{
    anchor: "        await patchProfile(uid, data);\n        const defined",
    to: "        setUser((prev: any) => (prev ? { ...prev, ...data } : prev));\n        await patchProfile(uid, data);\n        const defined",
}] };
const M_SILENT_LANG = { [PWS]: [{
    anchor: "            void alertRef.current('⚠️ ' + (lang === 'en'",
    to: "            void (() => '⚠️ ' + (lang === 'en'",
}] };
const M_UNSTABLE_HINT = { [PWS]: [{
    // تبعيّةٌ تتبدّل مع الحساب: يبقى أثرُ الإقلاع على نسخةٍ تعرف حساباً مضى.
    anchor: '        if (differs) sync(uid, acc);\n    }, [account, publish, sync]);',
    to: '        if (differs) sync(uid, acc);\n    }, [account, publish, sync, d.user]);',
}] };
const M_NO_ROWCOUNT = { [PW]: [{
    anchor: "    if (!Array.isArray(res.data) || res.data.length !== 1) throw new ProfileWriteError('not_saved', res.data);\n",
    to: '',
}] };

// ── كسراتُ قواعد الشاشات (v17.32) ──
const M_ADMIN_WRITES = { [PW]: [{ anchor: "    if (row.userType === 'admin') return { kind: 'admin' };\n", to: '' }] };
const M_TYPE_ALWAYS = { [PW]: [{
    anchor: '    if (!rowSeller && userType !== row.userType) patch.userType = userType;\n', to: '    patch.userType = userType;\n' }] };
const M_SHOP_ALWAYS = { [PW]: [{
    anchor: "    if (userType === 'seller' && !rowShop) patch.shop = form.shop;\n", to: "    if (userType === 'seller') patch.shop = form.shop;\n" }] };
const M_PHONE_LITERAL = { [PW]: [{
    anchor: '    const checkPhone = !samePhone(form.phone, row.phone);\n', to: '    const checkPhone = form.phone !== row.phone;\n' }] };
const M_CONTACT_ALWAYS = { [PW]: [{
    anchor: '    const contactFollows = !row.contactPhone.trim() || samePhone(row.contactPhone, row.phone);\n', to: '    const contactFollows = true;\n' }] };
const M_NO_STALE_FORM = { [PW]: [{
    anchor: "    if (rowSeller !== shown.seller || !!rowShop !== !!shown.shop) throw new ProfileWriteError('not_saved', 'stale completion form');\n",
    to: '' }] };
const M_DEFAULTS_RAW = { [PW]: [{
    anchor: "        phone: /^9665\\d{8}$/.test(wa) ? '0' + wa.slice(3) : '',\n", to: "        phone: u?.phone || '',\n" }] };
const M_BASICS_NULL = { [PW]: [{ anchor: "    if (!res.data) throw new ProfileWriteError('loading', 'profile row not readable');\n", to: '' }] };
const M_VAT_UPSERT = { [PW]: [{
    anchor: ".update({ vat_number: vat || null, vat_status: vat ? 'registered' : 'not_registered' })",
    to: ".upsert({ store_id: storeId, vat_number: vat || null, vat_status: vat ? 'registered' : 'not_registered' })" }] };
const M_VAT_NO_ROWCOUNT = { [PW]: [{
    anchor: "    if (!Array.isArray(res.data) || res.data.length !== 1) throw new ProfileWriteError('no_store', res.data);\n", to: '' }] };
const M_VAT_NO_FORMAT = { [PW]: [{
    anchor: "    if (vat && !isValidSaudiVat(vat)) throw new ProfileWriteError('invalid', 'vat_number');\n", to: '' }] };
const M_VAT_RAW_DIGITS = { [PW]: [{ anchor: "const vat = toLatinDigits(vatNumber ?? '').trim();", to: "const vat = (vatNumber ?? '').trim();" }] };
const M_VAT_STATUS_FIXED = { [PW]: [{ anchor: "vat_status: vat ? 'registered' : 'not_registered' })", to: "vat_status: 'registered' })" }] };
const M_PUBLIC_FULL = { 'src/repositories/userRepository.ts': [{ anchor: '    return mapUserRowToProfile(pub);', to: '    return mapUserRowToProfile(d);' }] };
// ── كسراتُ المراجعة الثالثة (v17.32): كلٌّ يُسقط من حالات سيناريوه ما يخصّه وحده (`kf` يطابق المجموعة) ──
// ㉚ الاسمُ الأوّل
const M_P0034_DETAIL = { [PW]: [{ anchor: "String(err?.details || '')", to: "String(err?.detail || '')" }] };
const M_NO_P0034 = { [PW]: [{
    anchor: "    if (code === 'P0001' && hint === 'P0034') return new ProfileWriteError(storeNameProblemReason(String(err?.details || '')), err);\n",
    to: '' }] };
const M_DETAIL_NO_PRICE = { [PW]: [{ anchor: "            : code === 'PRICE_CLAIM' ? 'price_claim' : 'store_name_invalid';", to: "            : 'store_name_invalid';" }] };
const M_TAKEN_EN_ARABIC = { [PW]: [{
    anchor: "'That name is already used by another store — choose a different one.'",
    to: "'هذا الاسم مستعمَل — That name is already used by another store — choose a different one.'" }] };
// ㉛ الحسابُ الذي فُتح له النموذج
const M_EXPECT_NO_MEM = { [PWS]: [{ anchor: ' || (authService.getUser()?.id ?? uid) !== expectId', to: '' }] };
const M_EXPECT_NONE = { [PWS]: [{
    anchor: "        if (expectId !== undefined && (uid !== expectId || (authService.getUser()?.id ?? uid) !== expectId)) {\n"
        + "            throw new ProfileWriteError('account_changed');\n        }\n",
    to: '' }] };
const M_EXPECT_EMPTY_MEM = { [PWS]: [{ anchor: '(authService.getUser()?.id ?? uid) !== expectId', to: 'authService.getUser()?.id !== expectId' }] };
const M_CHANGED_EN_ARABIC = { [PW]: [{
    anchor: "'The signed-in account changed in this browser, so saving stopped there.",
    to: "'تبدّل الحساب — The signed-in account changed in this browser, so saving stopped there." }] };
// ㉜ المهلةُ الحقيقيّة
const M_TIMEOUT_NO_NAME = { [HELPERS]: [{ anchor: "        this.name = 'TimeoutError';\n", to: '' }] };
const M_CARD_NO_TIMEOUT = { [ACC]: [{ anchor: "if ((error as { name?: unknown }).name === 'TimeoutError') {", to: 'if (false) {' }] };
const M_WRITER_NO_TIMEOUT = { [PW]: [{ anchor: "    if (err?.name === 'TimeoutError') return new ProfileWriteError('timeout', err);\n", to: '' }] };

/* ═════════════════════════ الفحوص ═════════════════════════ */
const verdicts = {
    writer: (w) => same(w.log, [{ op: 'update', cols: ['name'], where: ['eq.id'], returning: 'id', rows: 1 }])
        && w.name === 'س' && w.listFollow === 'invalid' && w.listAlerts === 'invalid'
        && same(w.follows, ['A', 'B']) && same(w.alerts, [{ keywords: ['قهوة'] }]),
    cas: (c) => typeof c.r.at === 'string' && same(c.readCols, ['blocked_merchants', 'followed_merchants', 'smart_alerts', 'updated_at'])
        && c.ok1 && same(c.ok1.followedMerchants, ['A', 'B', 'C']) && c.ok1.at && c.ok1.at !== c.r.at
        && c.stale === null && same(c.afterStale, ['A', 'B', 'C'])
        && c.okNull && same(c.okNull.followedMerchants, ['A', 'B', 'C', 'N']) && same(c.server, ['A', 'B', 'C', 'N'])
        && same(c.log.map((e) => e.where.join('+')), ['eq.id+eq.updated_at', 'eq.id+eq.updated_at', 'eq.id+is.updated_at'])
        && c.log.every((e) => e.returning === 'followed_merchants,smart_alerts,blocked_merchants,updated_at'),
    synth: (s) => same(s.shown0, []) && s.okA === true && same(s.afterA, { server: ['A', 'B'], shown: ['A', 'B'], writes: 0 })
        && s.okC === true && same(s.server, ['A', 'B', 'C']) && same(s.shown, ['A', 'B', 'C']) && s.reads === 2 && s.alerts.length === 0,
    bot: (b) => b.ok === true && same(b.server, ['A', 'B', 'X', 'C']) && same(b.shown, ['A', 'B', 'X', 'C'])
        && same(b.path, ['select', 'update:0', 'select', 'update:1']) && b.alerts.length === 0,
    triple: (t) => t.okC === false && t.okD === true && t.okA === true && same(t.mid, ['B', 'C', 'D'])
        && same(t.server, ['B', 'D']) && same(t.shown, ['B', 'D']) && t.updates === 3
        && t.alerts.length === 1 && t.alerts[0].includes(FORBIDDEN),
    switch: (s) => same(s.afterOut, { followed: [], alerts: [], blocked: [] }) && same(s.seller.followed, ['S1'])
        && s.okC === false && same(s.later, []) && same(s.viewer, ['A', 'B']) && same(s.sellerNow, ['S1']) && s.alerts.length === 0,
    signOut: (o) => same(o.before.followed, ['A', 'B']) && same(o.before.alerts, [{ keywords: ['قهوة'] }])
        && same(o.after, { followed: [], alerts: [], blocked: [] }),
    alerts: (a) => a.okDup === true && same(a.dup, { count: 2, writes: 0 })
        && a.okRm === true && same(a.afterRm, [{ keywords: ['عطور'] }, { keywords: ['قهوة'] }])
        && a.okAdd === true && a.okRm2 === true && same(a.final, [{ keywords: ['عطور'] }, { keywords: ['قهوة'] }])
        && same(a.shown, a.final) && a.alerts.length === 0,
    hints: (h) => same(h.during, ['A', 'B', 'C']) && same(h.lateNow, ['A', 'B', 'C']) && same(h.late, ['A', 'B', 'C'])
        && h.lateReads === 1 && same(h.learned, ['A', 'B', 'C', 'X']) && h.coalesced === 1 && h.freeReads === 0
        && h.writes === 1 && same(h.server, ['A', 'B', 'C', 'X']) && h.alerts.length === 0,
    blockA: (b) => b.a && b.a.okC === false && same(b.a.shownNow.followed, ['A', 'B']) && same(b.a.shownNow.blocked, ['C'])
        && same(b.a.server, ['A', 'B']) && b.a.writes === 0 && b.a.alerts.length === 0,
    blockB: (b) => b.b && b.b.okD === false && same(b.b.server, ['A', 'B']) && same(b.b.shown.followed, ['A', 'B'])
        && same(b.b.shown.blocked, ['D']) && same(b.b.alerts, ['⚠️ ألغِ حظر هذا المتجر أوّلاً لتتابعه.']) && b.b.updates === 1,
    exhaust: (x) => x.ok === false && x.updates === 4 && x.reads === 4 && x.botWrites === 4 && same(x.server, ['A', 'B'])
        && same(x.shown, ['A', 'B']) && x.alerts.length === 1 && x.alerts[0].includes(NOT_SAVED),
    guest: (g) => g.ok === false && same(g.shown, []) && same(g.msgs, ['سجّل الدخول لتتابع المتاجر.'])
        && g.okEarly === false && g.msgsEarly.length === 1 && g.msgsEarly[0].includes('لم يكتمل تحميلُ حسابك') && g.net === 0,
    completion: (c) => {
        const plan = (patch, checkPhone, userType, shop) => ({ kind: 'write', patch, checkPhone, userType, shop });
        const eq = (a, b) => same(jsonb(a), jsonb(b));
        return eq(c.admin, { kind: 'admin' })
            && eq(c.firstSeller, plan({ name: 'سارة', userType: 'seller', shop: 'متجر البنّ', phone: '0551234567', contactPhone: '0551234567' }, true, 'seller', 'متجر البنّ'))
            && eq(c.firstBuyer, plan({ name: 'سارة', phone: '0551234567', contactPhone: '0551234567' }, true, 'buyer', ''))
            && eq(c.nullType, plan({ name: 'سارة', userType: 'buyer', phone: '0551234567', contactPhone: '0551234567' }, true, 'buyer', ''))
            && eq(c.buyerAgain, plan({ name: 'سارة' }, false, 'buyer', ''))
            && eq(c.sellerSamePhone, plan({ name: 'سارة', shop: 'متجر' }, false, 'seller', 'متجر'))
            && eq(c.sellerWithShop, plan({ name: 'سارة' }, false, 'seller', 'متجر قديم'))
            && eq(c.separate, plan({ name: 'سارة', phone: '0552222222' }, true, 'seller', 'م'))
            && eq(c.mirrored, plan({ name: 'سارة', phone: '0552222222', contactPhone: '0552222222' }, true, 'seller', 'م'))
            && eq(c.emptyContact, plan({ name: 'سارة', contactPhone: '0551111111' }, false, 'buyer', ''))
            && eq(c.staleType, { error: 'not_saved' }) && eq(c.staleShop, { error: 'not_saved' })
            && eq(c.noType, { error: 'invalid' }) && eq(c.noShop, { error: 'invalid' });
    },
    start: (d) => same(d, [
        { phone: '0551234567', seller: true, shop: 'متجر' },
        { phone: '0551234567', seller: false, shop: '' },
        { phone: '', seller: false, shop: '' },
        { phone: '', seller: false, shop: '' },
        { phone: '', seller: false, shop: '' },
    ]),
    basics: (b) => same(b.own, { userType: 'buyer', phone: '0500000001', shop: '', contactPhone: '0500000001' })
        && same(b.cols, ['contact_phone,phone,shop,user_type'])
        && same(b.other, { error: 'loading' }) && same(b.off, { error: 'offline' }) && same(b.none, { error: 'loading' }) && b.noRequest,
    storeVat: (v) => v.save === 'ok' && same(v.afterSave, { vat: '310123456789003', status: 'registered' })
        && v.clear === 'ok' && same(v.afterClear, { vat: null, status: 'not_registered' })
        && v.invalid === 'invalid' && v.invalidRequests === 0 && same(v.afterInvalid, v.afterClear)
        && v.other === 'no_store' && v.forbidden === 'forbidden' && v.offline === 'offline'
        && v.noId === 'loading' && v.noIdRequests === 0
        && v.writes.length === 5 && v.writes.every((e) => e.op === 'update' && e.table === 'store_profiles'
            && same(e.cols, ['vat_number', 'vat_status']) && same(e.where, ['eq.store_id']) && e.returning === 'store_id')
        && same(v.writes.map((e) => e.rows), [1, 1, 0, 'error', 'error']) && v.cr === '1010123456',
    switchDuringWrite: (x) => x.held === 1 && same(x.sentAs, ['viewer']) && x.okC === false && x.alerts.length === 0
        && same(x.viewer, ['A', 'B']),
    authMirror: (a) => same(a.ok, { calls: 1, failed: false, threw: null, warns: 0, data: { name: 'سارة', user_type: 'seller' } })
        && a.errorThenOk && a.errorThenOk.calls === 2 && !a.errorThenOk.failed && a.errorThenOk.warns === 0 && a.errorThenOk.threw === null
        && a.throwThenOk && a.throwThenOk.calls === 2 && !a.throwThenOk.failed && a.throwThenOk.threw === null
        && a.twice && a.twice.calls === 2 && a.twice.failed && a.twice.threw === null && a.twice.warns === 1,
    langOrder: (x) => x.inFlight === 1 && x.server === 'ar' && x.ui === 'ar'
        && same(x.writes, ['preferred_lang', 'preferred_lang', 'preferred_lang'])
        && x.enAlert.startsWith('⚠️ The app language changed on this device') && !/[\u0600-\u06FF]/.test(x.enAlert),
    fieldsSwitch: (x) => x.held === 1 && x.threw === null
        && same(x.ui, ['seller', 'تاجر', '0500000002']) && same(x.mem, ['seller', 'تاجر', '0500000002'])
        && same(x.server, ['اسمٌ جديد', '0555000111']) && same(x.sellerRow, ['تاجر', '0500000002']),
    publicSeller: (p) => p.phone === undefined && p.email === undefined && p.savings === undefined && p.bookings === undefined
        && p.contact === '' && p.shop === 'متجر' && p.bio === 'نبذة' && p.type === 'seller' && p.lang === 'en'
        && same(p.lists, [[], [], []]) && !/(^|,)(phone|email)(,|$)/.test(String(p.cols)),
    completeSeller: (x) => x.shownPhone === '0500000002' && same(x.patch, { name: 'تاجر جديد' }) && x.checkPhone === false
        && x.reason === 'ok' && same(x.writes, ['name'])
        && same(x.row, { name: 'تاجر جديد', shop: 'متجر قديم', phone: '0500000002', type: 'seller' }),
    // v17.32 — المراجعةُ الثالثة: كلُّ حالةٍ تحمل توقّعها، فالحكمُ «لم يسقط شيءٌ والحالاتُ كلُّها جرت» — وجدولٌ نقص
    //    عن عدده المقيس يسقط (جدولٌ فارغٌ لا يُسقط حالةً فيمرّ).
    firstStoreName: (o) => !o.error && o.ran === NAME_CASES.length + NAME_DETAILS.length && o.ran >= 9 && o.fell.length === 0,
    expectAccount: (o) => !o.error && o.ran === 6 && o.fell.length === 0,
    realTimeout: (o) => !o.error && o.ran === 5 && o.fell.length === 0,
};

(async () => {
    console.log('\n👤 كتّابُ الملفّ الشخصيّ وقوائمُه — مُقاسةٌ بالتنفيذ');
    global.document = { documentElement: { lang: 'ar' } };

    const w = await attempt('①', writerContract);
    check('① الحفظُ تحديثٌ لصفّ المستخدم لا إدراج، لعموده وحده ويُثبَت بالصفّ المكتوب — والقائمتان ليستا له',
        verdicts.writer(w), JSON.stringify(w));
    const c = await attempt('②', casContract);
    check('② الكتابةُ المشروطة: الختمُ يُقرأ · بختمٍ قديمٍ صفرُ صفوفٍ والصفُّ كما هو · وختمٌ فارغٌ `is null`',
        verdicts.cas(c), JSON.stringify(c));
    const s = await attempt('③', syntheticBase);
    check('③ ملفٌّ مصطنع (CW-1): «تابِع» متجراً متابَعاً لم تعرضه الشاشة يُبقيه، والتالي يُبنى على قائمة الخادم',
        verdicts.synth(s), JSON.stringify(s));
    const b = await attempt('④', botBetween);
    check('④ البوتُ كتب بين القراءة والكتابة (XS-2): رُفضت الكتابةُ بالشرط وأُعيدت على ما وُجد (A,B,X,C)',
        verdicts.bot(b), JSON.stringify(b));
    const t = await attempt('⑤', tripleTap);
    check('⑤ ثلاثُ نقراتٍ والأولى تفشل (CW-3): تسقط وحدها بسببها، والباقيتان تُكتبان (B,D)',
        verdicts.triple(t), JSON.stringify(t));
    const sw = await attempt('⑥', switchAccounts);
    check('⑥ تبديلُ الحساب ونيّةٌ في الطريق (CW-2): قوائمُ اللاحق فوراً، ولا طلبَ بجلسته للسابق، ولا رسالة',
        verdicts.switch(sw), JSON.stringify(sw));
    const o = await attempt('⑦', signOut);
    check('⑦ خروجٌ لا يمرّ بـlogout (CW-4): تُفرغ القوائمُ الثلاث مع الحساب', verdicts.signOut(o), JSON.stringify(o));
    const a = await attempt('⑧', alertsByValue);
    check('⑧ التنبيهاتُ بالقيمة: لا تكرار بترتيب مفاتيحٍ آخر · حذفُ ما تعرضه الشاشة وإن أضاف البوتُ قبله · وحذفُ ما لم يُكتب بعد',
        verdicts.alerts(a), JSON.stringify(a));
    const h = await attempt('⑨', hints);
    check('⑨ إشارةُ الخادم المخالفة لا تُطبَّق بل يُقرأ الصفّ: ترطيبٌ أقدمُ لا يُخفي C · صدى البوت يُعلّم X · ثلاثُ إشاراتٍ قراءةٌ واحدة · والمطابقةُ بلا طلب',
        verdicts.hints(h), JSON.stringify(h));
    const bw = await attempt('⑩', blockWins);
    check('⑩أ حجبٌ ومتابعتُه في الطريق: تختفي من الشاشة فوراً ولا تُكتب', verdicts.blockA(bw), JSON.stringify(bw && bw.a));
    check('⑩ب حجبٌ يلتزم بين قراءة المتابعة وكتابتها: لا تُكتب متابعةُ محجوب', verdicts.blockB(bw), JSON.stringify(bw && bw.b));
    const x = await attempt('⑪', exhaustion);
    check('⑪ صفٌّ يتغيّر قبل كلّ كتابة: أربعُ محاولاتٍ ثمّ «لم يُحفظ»، والشاشةُ على ما في الخادم',
        verdicts.exhaust(x), JSON.stringify(x));
    const r = await attempt('⑫', readFails);
    check('⑫ تعذّرُ قراءة الصفّ ⇒ لا كتابةَ تُخمَّن، والسببُ «لا اتصال»',
        r.ok === false && r.writes === 0 && same(r.server, ['A', 'B']) && same(r.shown, [])
        && r.alerts.length === 1 && r.alerts[0].includes('لا اتصال'), JSON.stringify(r));
    const l = await attempt('⑬', language);
    check('⑬ اللغةُ تُحفظ وحدها، وفشلُ حفظها يُقال والواجهةُ على ما اختار',
        l.saved === 'en' && l.after === 'en' && l.ui === 'ar' && same(l.cols, ['preferred_lang', 'preferred_lang'])
        && l.shown.length === 1 && l.shown[0].includes('لم تُحفظ في حسابك'), JSON.stringify(l));
    const f = await attempt('⑭', fields);
    check('⑭ ساعاتُ العمل تُكتب وتُرسم بعد النجاح (والحسابُ في الذاكرة معها)',
        f.hours && f.hours.enabled === true && f.hoursUi && f.hoursMem && f.hoursMem.enabled === true, JSON.stringify(f));
    check('   والرفضُ يُسمّى: جوالٌ مكرّر · تغييرُ اسم · ادّعاءٌ سعريّ · منع · انقطاع · صفرُ صفوف · حقلٌ غيرُ مسموح',
        f.phoneTaken === 'phone_taken' && f.rename === 'store_rename' && f.claim === 'price_claim' && f.firstName === 'ok'
        && f.forbidden === 'forbidden' && f.offline === 'offline' && f.zero === 'not_saved' && f.unknownField === 'invalid',
        JSON.stringify(f));
    check('   ورفضٌ لا يمسّ الواجهة، ولا إدراجَ في أيّ مسار',
        f.contactAfterForbidden && f.contactAfterForbidden.ui === '0500000002' && f.contactAfterForbidden.server === '0500000002'
        && same(f.writesSeen, ['update']), JSON.stringify(f.contactAfterForbidden) + ' ' + JSON.stringify(f.writesSeen));
    const to = await attempt('⑮', timeout);
    check('⑮ خادمٌ لا يردّ ⇒ «تأخّر الخادم» لا دورانٌ إلى الأبد', to === 'timeout', String(to));
    const g = await attempt('⑯', guest);
    check('⑯ الزائرُ لا يتابع: يُقال له أن يدخل (وقبل معرفة الجلسة «يُحمَّل») بلا طلبٍ ولا بشارة', verdicts.guest(g), JSON.stringify(g));

    const st = await attempt('⑱', stableHint);
    check('⑱ هويّةُ `listsLoaded` ثابتةٌ عبر كلّ رسم (أثرا الإقلاع والريل‑تايم يحملان أوّلَ نسخة)',
        !st.error && st.seen.length === 7 && st.moved.length === 0, JSON.stringify(st));

    stage = 'اللغة';
    {
        const srv = makeServer();
        const { W } = load(srv);
        global.document.documentElement.lang = 'en';
        const en = W.profileWriteErrorFrom({ code: '23505' }).message;
        const enGuest = new W.ProfileWriteError('follow_sign_in').message;
        global.document.documentElement.lang = 'ar';
        const ar = W.profileWriteErrorFrom({ code: '23505' }).message;
        check('⑰ الرسالةُ بلغة الواجهة لحظةَ الخطأ', /another account/.test(en) && /لحساب آخر/.test(ar) && /^Sign in to follow/.test(enGuest),
            en + ' | ' + ar + ' | ' + enGuest);
    }

    console.log('\n🧩 قواعدُ الشاشات (v17.32)');
    const cp = await attempt('⑲', completionPlan);
    check('⑲ «أكمل بياناتك» يُقرّر على صفّ الحساب: لا شيءَ للأدمن · النوعُ لمشترٍ إن تغيّر (ولا يُكتب لتاجر) · اسمٌ قائمٌ لا يُعاد · الجوّالُ والتواصلُ بالرقم لا بالحرف · وشاشةٌ قديمةٌ لا تُقرّر',
        verdicts.completion(cp), JSON.stringify(cp));
    const cs = await attempt('⑳', completionStart);
    check('⑳ الشاشةُ تفتح على ما في الحساب: الجوّالُ بصيغة الحقل أو فارغ · التاجرُ لا يُسأل عن نوعه · الاسمُ مشذَّباً',
        verdicts.start(cs), JSON.stringify(cs));
    const ab = await attempt('㉒', accountBasics);
    check('㉒ قراءةُ صفّ الحساب: أعمدتُه الأربعة · صفُّ غيرك «يُحمَّل» لا فارغ · الانقطاعُ بسببه · وبلا معرّفٍ لا طلب',
        verdicts.basics(ab), JSON.stringify(ab));
    const sc = await attempt('㉓', completeSeller);
    check('㉓ تاجرٌ له متجرٌ وجوّالٌ يُكمل بياناته على الخادم: يُكتب الاسمُ وحده، فلا رفضَ تغيير اسمٍ ولا «جوّالٌ مسجَّل»',
        verdicts.completeSeller(sc), JSON.stringify(sc));
    const sv = await attempt('㉔', storeVat);
    check('㉔ الرقمُ الضريبيّ: تحديثٌ لصفّ المتجر لعموديه ويُثبَت بالصفّ · الأرقامُ العربيّة تُقرأ · الفارغُ «غيرُ مسجّل» · '
        + 'الصيغةُ قبل الإرسال · صفرُ صفوفٍ «لم نجد ملفَّ متجرك» · المنعُ والانقطاعُ يُسمّيان', verdicts.storeVat(sv), JSON.stringify(sv));
    const swr = await attempt('㉖', switchDuringWrite);
    check('㉖ تبديلُ الحساب والكتابةُ في الطريق ثمّ تفشل: خرجت بجلسة صاحبها، ولا يُقال سببُ فشلها للحساب اللاحق',
        verdicts.switchDuringWrite(swr), JSON.stringify(swr));
    const am = await attempt('㉗', authMirror);
    check('㉗ مرآةُ بيانات الدخول: نداءٌ واحدٌ إن نجحت · رفضٌ أو رميٌ يُعاد مرّةً · فشلان يُسجَّلان ولا يُرميان',
        verdicts.authMirror(am), JSON.stringify(am));
    const lo = await attempt('㉘', langOrder);
    check('㉘ نقرتا لغةٍ والأولى أبطأ: الثانيةُ لا تُرسَل قبل حسم الأولى فينتهي الحسابُ على الأخيرة · والفشلُ في واجهةٍ إنجليزيّة يُقال بالإنجليزيّة كلُّه',
        verdicts.langOrder(lo), JSON.stringify(lo));
    const fsw = await attempt('㉙', fieldsSwitch);
    check('㉙ حفظُ حقلٍ في الطريق ثمّ تبدّل الحساب: يلتزم في صفّ صاحبه، ولا يُدمج في ملفّ اللاحق ولا في ذاكرة الجلسة',
        verdicts.fieldsSwitch(fsw), JSON.stringify(fsw));
    const ps = await attempt('㉕', publicSeller);
    check('㉕ ملفُّ المتجر في الذاكرة: الأعمدةُ العامّة وحدها — لا جوّالَ دخولٍ ولا بريدَ ولا قوائمُ صاحبه، والتواصلُ الفارغُ فارغ',
        verdicts.publicSeller(ps), JSON.stringify(ps));
    // ── v17.32 المراجعةُ الثالثة: جداولُ حالاتٍ تُنفَّذ على المصدر الحقيقيّ، وما سقط منها يُسمّى ──
    const fsn = await attempt('㉚', firstStoreName);
    check('㉚ الاسمُ الأوّل للمتجر: رفضُ الخادم (P0034) يُقال بسببه — غيرُ صالح · كلمةٌ ممنوعة · مستعمَل · ادّعاءٌ سعريّ — بالعربيّة وبالإنجليزيّة، ولا يُكتب',
        verdicts.firstStoreName(fsn), JSON.stringify(fsn));
    const ea = await attempt('㉛', expectAccount);
    check('㉛ النموذجُ يُحفظ للحساب الذي فُتح له: تبدّلُ مرجع الرسم أو ذاكرةِ الجلسة يوقف الحفظ بلا طلب، والحسابُ نفسُه يكتب',
        verdicts.expectAccount(ea), JSON.stringify(ea));
    const rt = await attempt('㉜', realTimeout);
    check('㉜ مهلةُ الخادم بـ`withTimeout` الحقيقيّ: الكاتبُ يقول «تأخّر الخادم» وبطاقةُ النبذة والعنوان نصَّ المهلة — باللغتين',
        verdicts.realTimeout(rt), JSON.stringify(rt));

    // ── 🔨 كسراتٌ مقصودة: يجب أن يسقط كلٌّ منها لسببه ──────────────────────
    console.log('\n🔨 كسراتٌ مقصودة');
    const k = async (label, fn, mutation, caught, why) => {
        const out = await attempt('🔨 ' + label, fn, mutation);
        check(`${label} ⇒ ${why}`, caught(out), JSON.stringify(out));
    };
    await k('upsert بدل update', writerContract, M_UPSERT,
        (o) => /لا يُسمح بهذا التعديل/.test(String(o.error || '')), 'يرفضه حارسُ الإدراج (42501) كما في الإنتاج');
    await k('القائمتان في كاتب الحقول', writerContract, M_LISTS_WRITABLE,
        (o) => !verdicts.writer(o) && o.listFollow === 'ok' && same(o.follows, ['X']), 'يكتب «حفظُ» نموذجٍ القائمةَ كاملةً فيسقط ①');
    await k('كتابةٌ بلا شرط', casContract, M_NO_CAS,
        (o) => !verdicts.cas(o) && o.stale !== null && same(o.afterStale, ['Z']), 'تكتب بختمٍ قديمٍ فوق الصفّ فيسقط ②');
    await k('كتابةٌ بلا شرط', botBetween, M_NO_CAS,
        (o) => !verdicts.bot(o) && same(o.server, ['A', 'B', 'C']), 'تمحو X الذي أضافه البوت فيسقط ④');
    await k('النيّةُ بعد القراءة', syntheticBase, M_INTENT_LATE,
        (o) => !verdicts.synth(o) && o.afterA && same(o.afterA.server, ['B']), '«تابِع» تُلغي متابعةَ A القائمة (CW-1) فيسقط ③');
    await k('إعادةٌ بلا قراءةٍ طازجة', botBetween, M_NO_REREAD,
        (o) => !verdicts.bot(o) && o.ok === false && same(o.path, ['select', 'update:0', 'update:0', 'update:0', 'update:0'])
            && o.alerts.length === 1 && o.alerts[0].includes(NOT_SAVED), 'تُرفض أربعاً على الختم القديم ثمّ «لم يُحفظ» فيسقط ④');
    await k('الفشلُ يُسقط كلَّ النيّات', tripleTap, M_DROP_ALL,
        (o) => !verdicts.triple(o) && o.okD === false && same(o.server, ['A', 'B']), 'تضيع D وإلغاءُ A مع C فيسقط ⑤');
    await k('حالٌ واحدةٌ لكلّ الحسابات', switchAccounts, M_SHARED_ACCOUNT,
        (o) => !verdicts.switch(o) && !same(o.seller && o.seller.followed, ['S1']), 'لا تظهر قوائمُ الحساب اللاحق فيسقط ⑥');
    await k('نيّةُ السابق تُكمل بجلسة اللاحق', switchAccounts, M_NO_STALE_USER,
        (o) => !verdicts.switch(o) && o.later.some((e) => e.endsWith(':viewer')), 'يخرج طلبٌ للحساب السابق بجلسة اللاحق فيسقط ⑥');
    await k('تبدّلُ الحساب لا يُعيد العرض', signOut, M_NO_SWITCH_PUBLISH,
        (o) => !verdicts.signOut(o) && same(o.after.followed, ['A', 'B']), 'تبقى قوائمُ الخارج على الشاشة فيسقط ⑦');
    await k('الحذفُ بالمرجع لا بالقيمة', alertsByValue, M_REMOVE_BY_REF,
        (o) => !verdicts.alerts(o) && o.afterRm && o.afterRm.length === 3, 'لا يُحذف تنبيهُ الشاشة من قراءةٍ طازجة فيسقط ⑧');
    await k('المقارنةُ بترتيب المفاتيح', alertsByValue, M_KEY_ORDER,
        (o) => !verdicts.alerts(o) && o.dup && o.dup.count === 3, 'يتكرّر تنبيهٌ قائمٌ بترتيبٍ آخر فيسقط ⑧');
    await k('الإشارةُ تُطبَّق', hints, M_HINT_APPLIED,
        (o) => !verdicts.hints(o) && same(o.lateNow, ['A', 'B']), 'ترطيبٌ أقدمُ يُخفي C المحفوظة فيسقط ⑨');
    await k('بلا جمعٍ للإشارات', hints, M_NO_COALESCE,
        (o) => !verdicts.hints(o) && o.coalesced === 3, 'ثلاثُ إشاراتٍ ثلاثُ قراءات فيسقط ⑨');
    await k('قراءةٌ لكلّ إشارة', hints, M_ALWAYS_SYNC,
        (o) => !verdicts.hints(o) && o.freeReads === 1, 'إشارةٌ مطابقةٌ تُكلّف قراءةً فيسقط ⑨');
    await k('الحجبُ يُبقي نيّةَ المتابعة', blockWins, M_BLOCK_KEEPS_OP,
        (o) => !verdicts.blockA(o) && o.a && same(o.a.shownNow.followed, ['A', 'B', 'C']), 'تبقى متابعةُ المحجوب على الشاشة فيسقط ⑩أ');
    await k('بلا «الحجبُ يسبق»', blockWins, M_NO_BLOCK_WINS,
        (o) => !verdicts.blockB(o) && o.b && same(o.b.server, ['A', 'B', 'D']), 'تُكتب متابعةُ متجرٍ محجوب فيسقط ⑩ب');
    await k('بلا استسلام', exhaustion, M_NO_GIVE_UP,
        (o) => !verdicts.exhaust(o) && o.ok === undefined && same(o.shown, ['A', 'B', 'C']), 'تبقى النيّةُ معلّقةً بلا رسالة فيسقط ⑪');
    await k('متابعةُ الزائر في الذاكرة', guest, M_GUEST_FAKE,
        (o) => !verdicts.guest(o) && o.ok === true && o.msgs.length === 0, '«نعم» بلا حسابٍ ولا إشعار فيسقط ⑯');
    await k('بلا ترجمة 23505', fields, M_NO_PHONE_MAP, (o) => o.phoneTaken === 'unknown', '«تعذّر الحفظ» العامّة بدل «الجوال مسجَّل»');
    await k('الواجهةُ أوّلاً', fields, M_UI_FIRST,
        (o) => o.contactAfterForbidden && o.contactAfterForbidden.ui === '0555555555', 'الواجهةُ تعرض رقماً رفضته القاعدة');
    await k('لغةٌ صامتة', language, M_SILENT_LANG, (o) => o.shown && o.shown.length === 0, 'فشلُ حفظ اللغة بلا رسالة فيسقط ⑬');
    await k('بلا عدّ الصفوف', fields, M_NO_ROWCOUNT, (o) => o.zero === 'ok', 'صفرُ صفوفٍ يُحسب نجاحاً');
    await k('تبعيّةٌ تتبدّل في `listsLoaded`', stableHint, M_UNSTABLE_HINT,
        (o) => !o.error && o.seen.length === 7 && o.moved.includes('switch') && o.moved.includes('sign-out'),
        'تتبدّل هويّتُها مع الحساب (تبديلاً وخروجاً) فيسقط ⑱');
    await k('خطّةٌ للأدمن', completionPlan, M_ADMIN_WRITES,
        (o) => !verdicts.completion(o) && o.admin && o.admin.kind === 'write' && o.admin.patch.userType === 'seller',
        'يُكتب للأدمن نوعُ «تاجر» فيفقد لوحةَ الإدارة فيسقط ⑲');
    await k('النوعُ يُكتب دائماً', completionPlan, M_TYPE_ALWAYS,
        (o) => !verdicts.completion(o) && o.sellerWithShop && o.sellerWithShop.patch && o.sellerWithShop.patch.userType === 'seller',
        'يُكتب «تاجر» فوق تاجرٍ (يُعيد مشغّلُ التجربة اشتراكَه المنتهي) فيسقط ⑲');
    await k('اسمُ المتجر يُعاد', completeSeller, M_SHOP_ALWAYS,
        (o) => !verdicts.completeSeller(o) && o.reason === 'store_rename' && o.row && o.row.shop === 'متجر قديم',
        'يرفضه حارسُ تغيير الاسم ولا يُحفظ شيء فيسقط ㉓');
    await k('الجوّالُ بالحرف', completionPlan, M_PHONE_LITERAL,
        (o) => !verdicts.completion(o) && o.sellerSamePhone && o.sellerSamePhone.checkPhone === true && o.sellerSamePhone.patch.phone === '0551234567',
        'رقمُه نفسُه بصيغةٍ أخرى يُعاد كتابتُه ويُفحص تفرّدُه («مسجَّلٌ مسبقاً») فيسقط ⑲');
    await k('التواصلُ يتبع دائماً', completionPlan, M_CONTACT_ALWAYS,
        (o) => !verdicts.completion(o) && o.separate && o.separate.patch.contactPhone === '0552222222',
        'يُكتب فوق رقم متجرٍ مستقلّ فيسقط ⑲');
    await k('بلا فحص الشاشة القديمة', completionPlan, M_NO_STALE_FORM,
        (o) => !verdicts.completion(o) && o.staleType && o.staleType.kind === 'write',
        'تُقرّر شاشةٌ رُسمت على نسخةٍ قديمةٍ عن حسابٍ صار تاجراً فيسقط ⑲');
    await k('الجوّالُ كما خُزّن', completionStart, M_DEFAULTS_RAW,
        (o) => !verdicts.start(o) && Array.isArray(o) && o[0].phone === '+966551234567',
        'يُعرض «+966…» في حقلٍ يقبل «05…» وحدها فيسقط ⑳');
    await k('صفٌّ لا يُرى', accountBasics, M_BASICS_NULL,
        (o) => !verdicts.basics(o) && o.other && o.other.error !== 'loading',
        'صفُّ غيرك يصير خطأً مجهولاً بدل «يُحمَّل» فيسقط ㉒');
    await k('upsert للرقم الضريبيّ', storeVat, M_VAT_UPSERT,
        (o) => !verdicts.storeVat(o) && o.save === 'forbidden' && o.writes.some((e) => e.op === 'upsert'),
        'يرفضه حارسُ الاشتراك (42501) لكلّ تاجر — العيبُ الأصليّ — فيسقط ㉔');
    await k('الرقمُ الضريبيّ بلا عدّ الصفوف', storeVat, M_VAT_NO_ROWCOUNT,
        (o) => !verdicts.storeVat(o) && o.other === 'ok', 'صفرُ صفوفٍ يُقال «حُفظ» فيسقط ㉔');
    await k('الرقمُ الضريبيّ بلا فحص صيغة', storeVat, M_VAT_NO_FORMAT,
        (o) => !verdicts.storeVat(o) && o.invalid === 'ok' && o.afterInvalid && o.afterInvalid.vat === '3101',
        'يُحفظ «3101» رقماً ضريبيّاً — فلا قيدَ في القاعدة يمنعه — فيسقط ㉔');
    await k('الرقمُ الضريبيّ بأرقامه كما كُتبت', storeVat, M_VAT_RAW_DIGITS,
        (o) => !verdicts.storeVat(o) && o.save === 'invalid', 'يُرفض رقمٌ صحيحٌ كُتب بأرقامٍ عربيّة فيسقط ㉔');
    await k('الوضعُ «مسجّل» دائماً', storeVat, M_VAT_STATUS_FIXED,
        (o) => !verdicts.storeVat(o) && o.afterClear && o.afterClear.status === 'registered',
        'إفراغُ الرقم يُبقي التاجرَ «مسجّلاً» فتصدر فواتيرُه ضريبيّةً بلا رقم فيسقط ㉔');
    await k('متابعةُ المحجوب تسقط بصمت', blockWins, M_SILENT_BLOCK,
        (o) => !verdicts.blockB(o) && o.b && o.b.alerts.length === 0 && same(o.b.server, ['A', 'B']),
        'تختفي المتابعةُ بلا كلمةٍ عن السبب (SC-5) فيسقط ⑩ب');
    await k('سببُ الفشل لأيّ حاضر', switchDuringWrite, M_REPORT_ANY_USER,
        (o) => !verdicts.switchDuringWrite(o) && o.alerts.length === 1, 'يُقال للحساب اللاحق سببُ فشل نيّة سابقه فيسقط ㉖');
    await k('المرآةُ تتجاهل الرفض', authMirror, M_MIRROR_IGNORES_ERROR,
        (o) => !verdicts.authMirror(o) && o.errorThenOk && o.errorThenOk.calls === 1, 'رفضٌ يُحسب نجاحاً بلا إعادة فيسقط ㉗');
    await k('المرآةُ ترمي', authMirror, M_MIRROR_THROWS,
        (o) => !verdicts.authMirror(o) && o.throwThenOk && /Failed to fetch/.test(String(o.throwThenOk.threw)),
        'انقطاعٌ يُفلت فيُظهر «خطأ» لحسابٍ حُفظ فيسقط ㉗');
    await k('المرآةُ بلا إعادة', authMirror, M_MIRROR_NO_RETRY,
        (o) => !verdicts.authMirror(o) && o.errorThenOk && o.errorThenOk.calls === 1 && o.errorThenOk.failed,
        'رفضٌ عابرٌ واحدٌ يترك البيانات قديمة فيسقط ㉗');
    await k('اللغةُ بلا دور', langOrder, M_NO_LANG_CHAIN,
        (o) => !verdicts.langOrder(o) && o.inFlight === 2 && o.server === 'en', 'تُرسَل النقرتان معاً فيلتزم «en» أخيراً والواجهةُ عربيّة فيسقط ㉘');
    await k('فشلُ اللغة بالعربيّة في واجهةٍ إنجليزيّة', langOrder, M_LANG_EN_ARABIC,
        (o) => !verdicts.langOrder(o) && o.server === 'ar' && /[\u0600-\u06FF]/.test(o.enAlert), 'يرى صاحبُ الواجهة الإنجليزيّة نصّاً عربيّاً فيسقط ㉘');
    await k('الحقلُ يُدمج في أيّ حساب', fieldsSwitch, M_MERGE_ANY_USER,
        (o) => !verdicts.fieldsSwitch(o) && o.ui[1] === 'اسمٌ جديد', 'يفتح التاجرُ محرّراتِه باسم المشتري فيسقط ㉙');
    await k('الذاكرةُ تُدمج في أيّ حساب', fieldsSwitch, M_MEM_ANY_USER,
        (o) => !verdicts.fieldsSwitch(o) && o.mem[1] === 'اسمٌ جديد', 'تحمل ذاكرةُ الجلسة اسمَ المشتري للتاجر فيسقط ㉙');
    await k('ملفُّ المتجر من الصفّ كاملاً', publicSeller, M_PUBLIC_FULL,
        (o) => !verdicts.publicSeller(o) && o.phone === '0500000009', 'يدخل جوّالُ الدخول ملفَّ المتجر فيسقط ㉕');

    // ── كسراتُ المراجعة الثالثة: كلٌّ يُسقط من جدوله الحالاتِ المقصودةَ بأعيانها — لا أقلَّ ولا أكثر — **وللسبب المقصود**
    //    (`because` يقرأ ما رآه السيناريو في حالةٍ ساقطة)، ويُطبع ما سقط ──
    const kf = async (label, fn, mutation, expect, because, why) => {
        const out = await attempt('🔨 ' + label, fn, mutation);
        const fell = Array.isArray(out && out.fell) ? out.fell : [];
        let reason = false;
        try { reason = !out.error && !!because(out); } catch { reason = false; }
        check(`${label} ⇒ ${why} — سقط: ${fell.join(' ، ') || 'لا شيء'}`,
            !out.error && same([...fell].sort(), [...expect].sort()) && reason, JSON.stringify(out));
    };
    await kf('DETAIL يُقرأ باسمٍ لا يُرسله PostgREST', firstStoreName, M_P0034_DETAIL, ['كلمةٌ ممنوعة', 'اسمُ متجرٍ قائم', 'DETAIL PRICE_CLAIM'],
        (o) => o.seen['اسمُ متجرٍ قائم'].ar.reason === 'store_name_invalid' && o.seen['اسمُ متجرٍ قائم'].ar.details === 'NAME_TAKEN',
        'كلُّ رفضٍ «غيرُ صالح» والخادمُ قال سببه (TST-4)، فيسقط ㉚ إلّا ما يوافقه صدفةً');
    await kf('لا فرعَ لـP0034', firstStoreName, M_NO_P0034,
        ['حرفٌ واحد', 'أطولُ من ستّين', 'رموزٌ بلا حرف', 'كلمةٌ ممنوعة', 'اسمُ متجرٍ قائم', 'DETAIL PRICE_CLAIM', 'DETAIL مجهول'],
        (o) => o.seen['كلمةٌ ممنوعة'].ar.reason === 'unknown', 'كلُّ رفضٍ للاسم «خطأ غيرُ متوقّع» فيسقط ㉚');
    await kf('سببُ الفحص المسبق PRICE_CLAIM مجهول', firstStoreName, M_DETAIL_NO_PRICE, ['DETAIL PRICE_CLAIM'],
        (o) => o.seen['DETAIL PRICE_CLAIM'].ar.reason === 'store_name_invalid', 'يُقال «غيرُ صالح» عن ادّعاءٍ سعريّ فيسقط ㉚ في صفّه وحده');
    await kf('عربيّةٌ في نصّ «مستعمَل» الإنجليزيّ', firstStoreName, M_TAKEN_EN_ARABIC, ['اسمُ متجرٍ قائم'],
        (o) => o.seen['اسمُ متجرٍ قائم'].en.reason === 'store_name_taken' && ARABIC.test(o.seen['اسمُ متجرٍ قائم'].en.message),
        'السببُ صحيحٌ والنصُّ مختلط، فيسقط ㉚ في صفّه وحده');
    await kf('ذاكرةُ الجلسة لا تُسأل', expectAccount, M_EXPECT_NO_MEM, ['الذاكرةُ تبدّلت'],
        (o) => same(o.seen['الذاكرةُ تبدّلت'].requests, ['update:viewer@seller']), 'يخرج طلبٌ للمشتري بجلسة التاجر (STA-1) فيسقط ㉛');
    await kf('لا حارسَ للحساب', expectAccount, M_EXPECT_NONE, ['المرجعُ تبدّل', 'الذاكرةُ تبدّلت'],
        (o) => same(o.seen['المرجعُ تبدّل'].rows, ['مشترٍ', 'اسمُ المشتري']), 'يُكتب اسمُ المشتري في صفّ التاجر فيسقط ㉛');
    await kf('ذاكرةٌ فارغةٌ تُعدّ تبدّلاً', expectAccount, M_EXPECT_EMPTY_MEM, ['الذاكرةُ فارغة'],
        (o) => o.seen['الذاكرةُ فارغة'].threw === 'account_changed' && o.seen['الذاكرةُ فارغة'].requests.length === 0, 'يتوقّف حفظٌ سليم فيسقط ㉛');
    await kf('عربيّةٌ في نصّ «تبدّل الحساب» الإنجليزيّ', expectAccount, M_CHANGED_EN_ARABIC, ['النصُّ إنجليزيّاً'],
        (o) => ARABIC.test(o.seen['النصُّ إنجليزيّاً'].textEn), 'يسقط ㉛ في صفّه وحده');
    await kf('`TimeoutError` بلا اسم', realTimeout, M_TIMEOUT_NO_NAME,
        ['الصنف', 'الكاتبُ عربيّاً', 'الكاتبُ إنجليزيّاً', 'البطاقةُ عربيّاً', 'البطاقةُ إنجليزيّاً'],
        (o) => o.seen.cls && o.seen.name === 'Error' && o.seen.writer[0] === 'unknown' && o.seen.card[0] === o.seen.conn[0],
        'تصير المهلةُ «خطأً غيرَ متوقّع» و«تحقّق من اتصالك» (TST-5) فيسقط ㉜');
    await kf('بطاقةُ النبذة لا تعرف المهلة', realTimeout, M_CARD_NO_TIMEOUT, ['البطاقةُ عربيّاً', 'البطاقةُ إنجليزيّاً'],
        (o) => o.seen.card[0] === o.seen.conn[0] && o.seen.writer[0] === 'timeout', 'تقول «تحقّق من اتصالك» عن مهلةٍ فيسقط ㉜');
    await kf('الكاتبُ لا يعرف المهلة', realTimeout, M_WRITER_NO_TIMEOUT, ['الكاتبُ عربيّاً', 'الكاتبُ إنجليزيّاً'],
        (o) => o.seen.writer[0] === 'unknown' && o.seen.card[0] !== o.seen.conn[0], 'يقول «خطأ غيرُ متوقّع» عن مهلةٍ فيسقط ㉜');

    // ── بنيويّ: لا كاتبَ ثانٍ للملفّ ولا للقوائم، والنيّةُ من الزرّ ─────────────
    stage = 'البنية';
    console.log('\n🔗 البنية');
    const strip = (src) => src
        .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
        .replace(/^[ \t]*\/\/[^\n]*$/gm, '');
    const files = walk(ROOT, ['src'], /\.(ts|tsx)$/).map((file) => [file, strip(fs.readFileSync(path.join(ROOT, file), 'utf8'))]);
    const USERS_WRITE = /from\(\s*['"]users['"]\s*\)\s*\.(update|upsert|insert|delete)\(/g;
    const usersUpsert = (src) => /from\(\s*['"]users['"]\s*\)\s*\.(upsert|insert)\(/.test(src);
    const bad = files.filter(([, s2]) => usersUpsert(s2)).map(([file]) => file);
    check('لا `upsert` ولا `insert` على جدول المستخدمين في الواجهة كلّها', bad.length === 0, bad.join(' ، '));
    check('🔨 كسرة: upsert مزروع على سطرين يُرصد', usersUpsert("supabase\n    .from('users')\n    .upsert(row)"), 'النمطُ لا يرى ما يحرسه');
    // v17.32 — وكذلك صفُّ المتجر: حارسُ الاشتراك يرفض كلَّ إدراجٍ من تاجر (القيمُ الافتراضيّة لأعمدة الفوترة تمسّها)،
    //    فكلُّ upsert هناك كتابةٌ لا تقع — كانت اثنتان في شاشتي الرقم الضريبيّ، واثنتان ميّتتان في مستودع الاشتراك.
    const storeUpsert = (src2) => /from\(\s*['"]store_profiles['"]\s*\)\s*\.(upsert|insert)\(/.test(src2);
    const badStore = files.filter(([, s2]) => storeUpsert(s2)).map(([file]) => file);
    check('لا `upsert` ولا `insert` على صفّ المتجر في الواجهة كلّها', badStore.length === 0, badStore.join(' ، '));
    check('🔨 كسرة: upsert على صفّ المتجر مزروع على سطرين يُرصد',
        storeUpsert("supabase.from('store_profiles')\n            .upsert({ store_id: userId, vat_number: n }, { onConflict: 'store_id' })"), 'النمطُ لا يرى ما يحرسه');
    // قائمةُ سماحٍ بكتّاب صفّ المستخدم، وكلٌّ بسببه — كاتبٌ جديدٌ يمرّ بأحد كاتبَي الملفّ أو يُضاف هنا بسببٍ مكتوب.
    const WRITERS = {
        'src/repositories/profileWrite.ts': 2,   // `patchProfile` (الحقول) · `writeListIfUnchanged` (القائمتان، مشروطةً)
        'src/context/AppContext.tsx': 2,         // حجزُ نافذة العروض (شرطٌ ذرّيّ `.or`) · موقعُ المشتري الحيّ (بذلُ جهد)
    };
    const countWriters = (list) => Object.fromEntries(list.map(([file, s2]) => [file, (s2.match(USERS_WRITE) || []).length]).filter(([, n]) => n > 0));
    const ws = countWriters(files);
    const sorted = (obj) => JSON.stringify(Object.entries(obj).sort(([x], [y]) => x.localeCompare(y)));
    check('كتّابُ صفّ المستخدم من الواجهة هم قائمةُ السماح وحدها', sorted(ws) === sorted(WRITERS), JSON.stringify(ws));
    // v17.32 (TS-6) — الكسرةُ تمرّ بالكاشف نفسِه على كودٍ مزروع (كانت تزيد عدداً محسوباً فلا تستطيع السقوط).
    const plantWriter = (code) => files.map(([file, s2]) => [file, file === 'src/context/AppContext.tsx' ? s2 + code : s2]);
    check('🔨 كسرة: كاتبٌ ثالثٌ مزروعٌ في AppContext يُرصد بالكاشف نفسِه — سطراً واحداً وعلى أسطر',
        sorted(countWriters(plantWriter("\nawait supabase.from('users').update({ name }).eq('id', uid);\n"))) !== sorted(WRITERS)
        && sorted(countWriters(plantWriter("\nawait supabase\n    .from('users')\n    .delete()\n    .eq('id', uid);\n"))) !== sorted(WRITERS),
        'الكاشفُ لا يرى الكاتبَ المزروع');
    const GONE_NAMES = /\bsaveProfile\b|\bgetFollowedMerchants\b|\btoggleFollowMerchant\b|\btoggleBlockMerchant\b/;
    const gone = files.filter(([, s2]) => GONE_NAMES.test(s2))
        .map(([file]) => file);
    check('لا `saveProfile` ولا قراءةٌ تُعيد `[]` عند التعذّر ولا «قلبٌ» يُحسب بعد النقرة', gone.length === 0, gone.join(' ، '));
    // حالةُ القوائم الثلاث يملكها الخطّافُ وحده: لا كاتبَ لها في غيره.
    const SETTERS = /\b(setFollowedMerchants|setSmartAlerts|setBlockedMerchants)\b/;
    const owners = files.filter(([, s2]) => SETTERS.test(s2)).map(([file]) => file);
    check('حالةُ القوائم الثلاث في `profileWrites.ts` وحده', same(owners, ['src/context/profileWrites.ts']), owners.join(' ، '));
    // (TS-6) — والكسرةُ بالنمطين نفسيهما لكلّ اسمٍ يحرسانه، لا بنمطٍ يُعاد كتابتُه هنا.
    check('🔨 كسرة: كلُّ كاتبٍ لحالة القوائم وكلُّ اسمٍ محذوفٍ يُرصد بنمطه',
        ['setFollowedMerchants(x)', 'const [smartAlerts, setSmartAlerts] = useState([]);', 'setBlockedMerchants(x)'].every((x) => SETTERS.test(x))
        && ['saveProfile(p)', 'getFollowedMerchants(uid)', 'toggleFollowMerchant(id)', 'toggleBlockMerchant(id)'].every((x) => GONE_NAMES.test(x)),
        'النمطان لا يريان ما يحرسانه');

    // النيّةُ من الزرّ: كلُّ نداءٍ يمرّ بالحالة المطلوبة، والحذفُ بالقيمة لا بالموضع.
    const argsOf = (src, name) => {
        const out = [];
        const re = new RegExp('\\b' + name + '\\(', 'g');
        let mm;
        while ((mm = re.exec(src))) {
            let i = mm.index + mm[0].length, depth = 1, top = 1;
            const start = i;
            for (; i < src.length && depth; i++) {
                const ch = src[i];
                if ('([{'.includes(ch)) depth++;
                else if (')]}'.includes(ch)) depth--;
                else if (ch === ',' && depth === 1) top++;
            }
            out.push({ args: src.slice(start, i - 1).trim(), count: top });
        }
        return out;
    };
    const intentBad = (s2) => [
        ...argsOf(s2, 'setFollowMerchant').filter((x) => x.count !== 2).map((x) => 'setFollowMerchant(' + x.args + ')'),
        ...argsOf(s2, 'setBlockMerchant').filter((x) => x.count !== 2).map((x) => 'setBlockMerchant(' + x.args + ')'),
        ...argsOf(s2, 'removeSmartAlert').filter((x) => x.count !== 1 || /^(\d+|i|idx|index)$/.test(x.args)).map((x) => 'removeSmartAlert(' + x.args + ')'),
    ];
    const callSites = files.reduce((n, [, s2]) => n + argsOf(s2, 'setFollowMerchant').length, 0);
    const intent = files.flatMap(([file, s2]) => intentBad(s2).map((x) => file + ': ' + x));
    check(`كلُّ نداءٍ للمتابعة والحجب يحمل نيّةَ زرّه، والحذفُ بالقيمة (مواضعُ المتابعة: ${callSites})`,
        intent.length === 0 && callSites >= 6, intent.join(' ، ') || `مواضعُ المتابعة: ${callSites}`);
    check('🔨 كسرة: نداءٌ بلا نيّة وحذفٌ بالموضع يُرصدان',
        intentBad('x(); setFollowMerchant(store.id); removeSmartAlert(idx);').length === 2, 'المستخرِجُ لا يرى ما يحرسه');

    const src = (file) => strip(fs.readFileSync(path.join(ROOT, file), 'utf8'));
    const ctx = src('src/context/AppContext.tsx');
    const usp = /const updateStoreProfile = useCallback\(\(storeId: string, profile: StoreProfile\) => \{([\s\S]*?)\n {4}\}, \[\]\);/.exec(ctx);
    check('`updateStoreProfile` مرآةٌ محلّيّة لا تكتب في القاعدة',
        !!usp && !/supabase|userRepository|patchProfile|updateProfile/.test(usp[1]), usp ? usp[1] : 'لم يُعثر عليها');
    check('الترطيبُ لا يتّخذ الملفَّ المصطنع أساساً (الإقلاع والدخول)',
        /if \(!currentUser\.synthetic\) \{[\s\S]{0,200}?listsLoaded\(currentUser\.id, currentUser\);/.test(ctx)
        && /const existingProfile = fetched && !fetched\.synthetic \? fetched : null;/.test(ctx), '');
    const synth = [['src/context/authListener.ts', 'optimisticProfileOf'], ['src/repositories/userRepository.ts', 'const fallback: UserProfile']]
        .filter(([file, anchor]) => { const s2 = src(file); const i = s2.indexOf(anchor); return i < 0 || !/synthetic: true/.test(s2.slice(i, i + 900)); })
        .map(([file]) => file);
    check('كلُّ ملفٍّ مصطنعٍ موسومٌ `synthetic: true`', synth.length === 0, synth.join(' ، '));


    // ── الشاشاتُ تنادي القواعدَ المختبَرة أعلاه، والكتاباتُ القديمة غائبة (v17.32) ─────────
    const SCREENS = [
        ['src/pages/CompleteProfile.tsx', 'planProfileCompletion(await readAccountBasics(user.id), {', '«أكمل بياناتك» يُقرّر على صفّ الحساب'],
        ['src/pages/CompleteProfile.tsx', '            await updateProfile(plan.patch, user.id);\n', 'ويكتب الخطّةَ وحدها، لصاحبها (SEG32-4)'],
        ['src/pages/CompleteProfile.tsx', 'if (plan.checkPhone && await authService.checkPhoneExists(phone)) {', 'ولا يفحص تفرّدَ رقمه هو'],
        ['src/pages/CompleteProfile.tsx', "if (user.userType === 'admin') {\n            history.replace('/admin');", 'والأدمنُ يُعاد إلى لوحته'],
        ['src/pages/CompleteProfile.tsx', '            await mirrorAuthMetadata({\n', 'ومرآةُ بيانات الدخول تمرّ بالمختبَرة في ㉗'],
        ['src/pages/CompleteProfile.tsx', "{userType === 'seller' && contactFollowsPhone && (", 'والتاجرُ يُقال له إن جوّالَه يظهر للزبائن (SC-4)'],
        ['src/App.tsx', "if (effectiveType !== 'admin' && (phoneMissing || shopMissing)) return '/complete-profile';", 'ولا يُساق الأدمنُ إليها بعد الدخول'],
        ['src/App.tsx', "const profileIncomplete = user.userType !== 'admin' && (phoneMissing || shopMissing);", 'ولا عند التنقّل'],
        ['src/App.tsx', 'const rowKnown = !user.synthetic;', 'والاكتمالُ يُحكم عليه من صفّ الحساب'],
        ['src/App.tsx', "if (rowKnown && profileIncomplete && location.pathname !== '/complete-profile') {", 'فلا تُساق الهويّةُ المتفائلة إلى «أكمل بياناتك»'],
        ['src/App.tsx', "|| (rowKnown && !profileIncomplete && location.pathname === '/complete-profile')) {", 'ولا تُخرَج منها'],
        ['src/components/AccountSettingsCard.tsx', 'const { patch, storeToo } = phoneChangePatch(row, cleaned);\n            await updateProfile(patch, owner);',
            'تغييرُ الجوّال يمرّ بقاعدة رقم التواصل، ويُكتب لصاحب القسم (SEG32-4)'],
        ['src/components/AccountSettingsCard.tsx', 'const row = await readAccountBasics(owner);\n            if (samePhone(cleaned, row.phone)) {',
            'ويُقرّر على صفّ الحساب الآن لا على نسخة الذاكرة — صفِّ صاحب القسم'],
        ['src/components/AccountSettingsCard.tsx', 'if (samePhone(cleaned, user.phone)) {', 'ورقمُه نفسُه بصيغةٍ أخرى ليس تغييراً'],
        ['src/pages/Profile.tsx', 'const { kind, next, valid } = contactEdit(storedContact, contactPhone);', 'بطاقةُ التواصل تكتب ما تغيّر وحده'],
        // v17.32 (SCR-3) — وما لا يجتاز قاعدةَ ㉑ب لا يُحفظ في الشاشتين، بنصٍّ واحد.
        ['src/pages/Profile.tsx', "if (!valid) { await customAlert('⚠️ ' + CONTACT_INVALID_TEXT[isRTL ? 0 : 1]); return; }",
            'ورقمٌ ناقصٌ أو رقمان متلاصقان لا يُحفظان'],
        ['src/pages/Profile.tsx', "if (kind === 'erase' && !(await customConfirm(", 'والمحوُ يُسأل عنه'],
        ['src/pages/StoreDetails.tsx', 'contactEdit(editPhoneBase.current, editPhone);', 'محرّرُ المتجر يقارن بما فُتح عليه'],
        ['src/pages/StoreDetails.tsx', "if (!phone.valid) { customAlert('⚠️ ' + CONTACT_INVALID_TEXT[isRTL ? 0 : 1]); return; }",
            'ولا يحفظ ما لا يجتاز ㉑ب'],
        // (رسائلُ النبذة والدخول ومرآةُ رقم التواصل وحقلُه: `test-account-screens.js`، بالتنفيذ.)
        // v17.32 — الرقمُ الضريبيّ: كاتبٌ واحدٌ مختبَرٌ في ㉔ للشاشتين، والسجلُّ للعرض وحده.
        ['src/components/seller/VatStatusCard.tsx', 'await saveStoreVat(userId, vat);', 'بطاقةُ الوضع الضريبيّ تحفظ بالكاتب الموحّد'],
        ['src/components/seller/VatStatusCard.tsx', 'onChange={e => setDraft(vatDigits(e.target.value))}', 'وتقرأ الأرقامَ العربيّة'],
        ['src/components/seller/VatStatusCard.tsx', "setVatNumber(''); setStatus('not_registered'); setEditing(false);", 'و«لستُ مسجّلاً» تُغلق التعديل'],
        ['src/pages/StoreDetails.tsx', 'await saveStoreVat(id, vatNext || null);', 'محرّرُ المتجر يحفظ الرقمَ الضريبيّ بالكاتب الموحّد'],
        ['src/pages/StoreDetails.tsx', 'const vatChanged = vatBase !== null && vatNext !== vatBase;', 'حين غيّره التاجرُ وحده'],
        ['src/pages/StoreDetails.tsx', 'onChange={e => tax.setVat(vatDigits(e.target.value))}', 'ويقرأ الأرقامَ العربيّة'],
        ['src/pages/StoreDetails.tsx', "disabled={tax.state !== 'ready'}", 'والحقلُ مقفلٌ حتى يُقرأ'],
        ['src/pages/StoreDetails.tsx', '{crByVerificationText(isRTL)}', 'والسجلُّ يُعرض مع سبب أنه لا يُكتب هنا'],
        // v17.32 — رقمُ المتجر الظاهر هو رقمُ التواصل وحده، وملفُّ المتجر في الذاكرة عامٌّ (㉕).
        ['src/pages/StoreDetails.tsx', "const storeContactPhone = String((profile as any)?.contactPhone || '');", 'صفحةُ المتجر: رقمُ التواصل وحده'],
        ['src/pages/DealDetails.tsx', "const storePhone = String(sp.contactPhone || '');", 'صفحةُ العرض: رقمُ التواصل وحده'],
        ['src/pages/Bookings.tsx', "return String(sp.contactPhone || '');", 'حجوزاتي: رقمُ التواصل وحده'],
        ['src/context/AppContext.tsx', 'else if (newUser) next[sid] = { ...(prev as any)[sid], ...mapPublicSellerRow(newUser) };',
            'والتحديثُ اللحظيّ يدمج الأعمدةَ العامّة وحدها'],
    ];
    const GONE = [
        ['src/components/AccountSettingsCard.tsx', 'updateProfile({ phone: cleaned, contactPhone: cleaned })', 'كتابةُ رقم التواصل بلا شرط'],
        ['src/pages/Profile.tsx', 'user?.contactPhone || user?.phone', 'حقلُ التواصل يُملأ بجوّال الدخول'],
        ['src/pages/CompleteProfile.tsx', 'updateProfile({', 'كتابةٌ في «أكمل بياناتك» غيرُ الخطّة'],
        ['src/pages/CompleteProfile.tsx', 'supabase.auth.updateUser(', 'مرآةٌ لا يُقرأ خطؤها'],
        ['src/App.tsx', "if (profileIncomplete && location.pathname !== '/complete-profile') {", 'حكمُ الاكتمال من بيانات الجلسة'],
        ['src/pages/StoreDetails.tsx', 'value={editCr}', 'حقلٌ يكتب السجلَّ وتردّه القاعدة (P0023)'],
        ['src/pages/StoreDetails.tsx', 'value={tax.cr}', 'حقلٌ يكتب السجلَّ (من `useStoreTaxFields`) وتردّه القاعدة (P0023)'],
        ['src/pages/StoreDetails.tsx', "(profile as any)?.phone", 'صفحةُ المتجر ترتدّ إلى جوّال الدخول'],
        ['src/pages/DealDetails.tsx', 'sp.contactPhone || sp.phone', 'صفحةُ العرض ترتدّ إلى جوّال الدخول'],
        ['src/pages/Bookings.tsx', 'sp.contactPhone || sp.phone', 'حجوزاتي ترتدّ إلى جوّال الدخول'],
        ['src/context/AppContext.tsx', '...mapUserRowToProfile(newUser)', 'التحديثُ اللحظيّ يدمج صفَّ users كاملاً'],
    ];
    const screenMiss = (pick) => SCREENS.filter(([file, code]) => !pick(file).includes(code)).map(([file, , why]) => file + ': ' + why);
    const screenBack = (pick) => GONE.filter(([file, code]) => pick(file).includes(code)).map(([file, , why]) => file + ': ' + why);
    check('الشاشاتُ تنادي قواعدَ ⑲–㉑ المختبَرة، والكتاباتُ القديمة غائبة',
        screenMiss(src).length === 0 && screenBack(src).length === 0, [...screenMiss(src), ...screenBack(src)].join(' ، '));
    const broken = (file, from, to) => (f) => (f === file ? src(f).replace(from, to) : src(f));
    check('🔨 كسرة: شاشةٌ تعود إلى الكتابة المباشرة، وحقلٌ يُملأ بجوّال الدخول، يُرصدان',
        screenMiss(broken('src/pages/CompleteProfile.tsx', 'await updateProfile(plan.patch, user.id);', 'await updateProfile({ name, phone, userType, shop: shopName }, user.id);')).length === 1
        && screenBack(broken('src/pages/CompleteProfile.tsx', 'await updateProfile(plan.patch, user.id);', 'await updateProfile({ name, phone, userType, shop: shopName }, user.id);')).length === 1
        && screenBack(broken('src/pages/Profile.tsx', 'const storedContact = user?.contactPhone || \'\';', 'const storedContact = user?.contactPhone || user?.phone || \'\';')).length === 1
        // v17.32 — وعودةُ الحكم من بيانات الجلسة (الشرطُ القديم بلا `rowKnown`) تُرصد من الجهتين.
        && screenMiss(broken('src/App.tsx', 'if (rowKnown && profileIncomplete && location', 'if (profileIncomplete && location')).length === 1
        && screenBack(broken('src/App.tsx', 'if (rowKnown && profileIncomplete && location', 'if (profileIncomplete && location')).length === 1
        // v17.32 — عودةُ الرقم الضريبيّ إلى كتابةٍ مباشرة، والارتدادُ إلى جوّال الدخول، يُرصدان.
        && screenMiss(broken('src/components/seller/VatStatusCard.tsx', 'await saveStoreVat(userId, vat);', 'await supabase.from(\'store_profiles\').upsert({ store_id: userId, vat_number: vat });')).length === 1
        && screenMiss(broken('src/pages/StoreDetails.tsx', "const storeContactPhone = String((profile as any)?.contactPhone || '');", "const storeContactPhone = String((profile as any)?.contactPhone || (profile as any)?.phone || '');")).length === 1
        && screenBack(broken('src/pages/StoreDetails.tsx', "const storeContactPhone = String((profile as any)?.contactPhone || '');", "const storeContactPhone = String((profile as any)?.contactPhone || (profile as any)?.phone || '');")).length === 1
        && screenBack(broken('src/context/AppContext.tsx', '...mapPublicSellerRow(newUser)', '...mapUserRowToProfile(newUser)')).length === 1,
        'المرساةُ لا ترى ما تحرسه');
    // v17.32 (SCR-3) — شاشةٌ تُسقط سؤالَ `valid` فتحفظ رقمين متلاصقين تُرصد، كلٌّ وحدها.
    const validGone = [
        screenMiss(broken('src/pages/Profile.tsx', 'if (!valid) { await customAlert(', 'if (false) { await customAlert(')),
        screenMiss(broken('src/pages/StoreDetails.tsx', 'if (!phone.valid) { customAlert(', 'if (false) { customAlert(')),
    ];
    check('🔨 كسرة: شاشةٌ لا تسأل `valid` فتحفظ ما يرفضه ㉑ب تُرصد — «حسابي» ومحرّرُ المتجر كلٌّ وحده',
        validGone.every((x) => x.length === 1) && validGone[0][0].startsWith('src/pages/Profile.tsx')
            && validGone[1][0].startsWith('src/pages/StoreDetails.tsx'), JSON.stringify(validGone));
    // رسائلُ الدخول بالجوّال: كلُّ ردٍّ بلغتين، والكلمةُ الخاطئةُ والحدُّ يدلّان على البريد بسطرٍ واحدٍ للجميع.
    const auth = src('src/services/authService.ts');
    const from = auth.indexOf('const fail = (ar: string, en: string)');
    const phoneBranch = from < 0 ? '' : auth.slice(from, auth.indexOf("return await supabase.auth.signInWithPassword({ email: identifier", from));
    const bilingual = (seg) => seg !== '' && (seg.match(/error: \{ message:/g) || []).length === 1 && (seg.match(/\bfail\(/g) || []).length >= 6
        && /code === 'invalid_credentials'\) return fail\('[^']+' \+ EMAIL_HINT_AR,\s*'[^']+' \+ EMAIL_HINT_EN\)/.test(seg)
        && /ar \+ ' ' \+ EMAIL_HINT_AR,\s*'[^']+' \+ EMAIL_HINT_EN\)/.test(seg);
    check('رسائلُ الدخول بالجوّال كلُّها بلغتين، والكلمةُ الخاطئةُ والحدُّ يدلّان على البريد', bilingual(phoneBranch), phoneBranch.slice(0, 200));
    check('🔨 كسرة: ردٌّ عربيٌّ وحده في الفرع يُرصد',
        !bilingual(phoneBranch.replace("return fail('خدمةُ الدخول", "return { error: { message: 'x' } } as any; fail('خدمةُ الدخول")), 'الفحصُ لا يرى الردَّ العربيّ');
    // نصُّ تغيير اسم المتجر يدلّ على موضع الطلب نفسِه في الواجهة والقاعدة.
    const RENAME_PATH = '«حسابي ← الإعدادات ← بيانات الحساب»';
    const renameIn = ['src/repositories/profileWrite.ts', 'src/pages/SellerDashboard.tsx', 'src/pages/CompleteProfile.tsx']
        .filter((f) => !src(f).includes(RENAME_PATH));
    const mig = fs.readFileSync(path.join(ROOT, 'supabase/migrations/v17_32_store_first_name_phone_login.sql'), 'utf8');
    check('نصُّ تغيير اسم المتجر يدلّ على «حسابي ← الإعدادات ← بيانات الحساب» في الواجهة والقاعدة معاً',
        renameIn.length === 0 && mig.includes("اطلبه من " + RENAME_PATH + ".'"), renameIn.join(' ، ') || 'الهجرة');
    // ㉚ والخادمُ المزيَّف يرفع ما ترفعه الهجرةُ نفسُها: أسبابُ `taki_store_name_problem` بأسمائها، و`P0001` بـHINT `P0034`
    //    والسببُ في DETAIL — وإلّا مرّ ㉚ على عقدٍ لم يعد في الخادم الحقيقيّ.
    const nameContract = (sql) => {
        const at = sql.indexOf('CREATE OR REPLACE FUNCTION public.taki_store_name_problem(');
        const body = at < 0 ? '' : sql.slice(at, sql.indexOf('END $function$;', at));
        return { codes: [...new Set([...body.matchAll(/RETURN '([A-Z_]+)';/g)].map((x) => x[1]))].sort(),
            raise: /RAISE EXCEPTION USING\s+MESSAGE\s*=\s*v_msg,\s*ERRCODE\s*=\s*'P0001',\s*HINT\s*=\s*'P0034',\s*DETAIL\s*=\s*v_why\s*;/.test(sql) };
    };
    const fakeCodes = Object.keys(STORE_NAME_MESSAGES).sort();
    const nc = nameContract(mig);
    check('㉚ حارسُ الاسم في الخادم المزيَّف بعقد الهجرة: أسبابُ `taki_store_name_problem` الثلاثة، ورفعُها P0001 بـHINT P0034 والسببُ في DETAIL',
        nc.raise && same(nc.codes, fakeCodes), JSON.stringify({ migration: nc, fake: fakeCodes }));
    const migBroken = (from, to) => (mig.split(from).length === 2 ? nameContract(mig.replace(from, to)) : null);
    const renamed = migBroken("RETURN 'NAME_TAKEN';", "RETURN 'TAKEN';");
    const noDetail = migBroken("HINT = 'P0034', DETAIL = v_why;", "HINT = 'P0034';");
    check('🔨 كسرة: سببٌ يُعاد تسميتُه في الهجرة، وDETAIL يسقط من رفعها، يُرصدان',
        !!renamed && !same(renamed.codes, fakeCodes) && renamed.raise && !!noDetail && !noDetail.raise && same(noDetail.codes, fakeCodes),
        renamed && noDetail ? JSON.stringify({ renamed, noDetail }) : 'مرساةُ الكسرة ليست فريدةً في الهجرة');
    console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} ناجح · ${fail} فاشل\n`);
    process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('✗ تعذّر التشغيل:', e && e.stack || e); process.exit(1); });
