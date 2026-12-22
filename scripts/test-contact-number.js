#!/usr/bin/env node
'use strict';
/**
 * test-contact-number.js — رقمُ التواصل للمتجر، بالتنفيذ (v17.32)
 * ═══════════════════════════════════════════════════════════════════════════
 * رقمُ التواصل (`contact_phone`) هو ما يراه الزبائن في صفحة المتجر فيتّصلون به ويراسلونه — غيرُ جوّال الدخول.
 * يُشغّل هذا الاختبارُ قواعدَه كما تُشحن، على كلّ صيغةٍ يكتبها الناس:
 *   ① `phoneChangePatch` — تغييرُ جوّال الدخول يغيّر رقمَ التواصل إن كان يتبعه وحده: لا مستقلٌّ يُمحى ولا فارغٌ يُنشر،
 *      و«📞» (`storeToo`) لمن له صفحةُ متجر.
 *   ② `contactEdit` — ما يُكتب يُحفظ بصيغته الوحيدة (`contactCanon`): جوّال `05…` · ثابت `01…` · موحّد `920…` · مجّانيّ
 *      `800…` · دوليٌّ بـ«+». و«لم يتغيّر» حين لم يُمسّ الحقل أو طابق المكتوبُ المحفوظَ **بنصّه** — فمحفوظٌ بصيغةٍ قديمة
 *      يُصحَّح متى مُسّ (SEG32-2)، وما لم يُمسّ لا يُفحص. والمحوُ نوعٌ يُسأل عنه، و`valid` رقمٌ واحدٌ كامل. والدوليُّ يُعرف
 *      بمفتاحه المكتوب (`+` · `00`) لا بطوله (SEG32-5)، وطولُه بين حدّين يُقاس كلٌّ منهما من جهتيه: سبعُ خاناتٍ وستّ ·
 *      خمسَ عشرةَ وستَّ عشرة — v17.32 (AUD-TQ-7). وصفرٌ يُكتب بعد «+966» أو «00966» يُسقَط («+966 0 50…» جوّال) —
 *      v17.32 (AUD-TQ-5 · AUD-CONTACT-3).
 *   ③ `contactInput` — ما يقبله الحقلُ وهو يُكتب: أرقامٌ لاتينيّة و«+» واحدةٌ في أوّله.
 *   ④ `waNumber` (`shared/phone.js`، البوتان والموقع) — المجّانيُّ لا يُراسَل: لا زرَّ واتساب له.
 * من `src/repositories/profileWrite.ts` مترجمةً بـTypeScript (`scripts/lib/profileHarness.js`) ومن `shared/phone.js`.
 * ولكلّ قاعدةٍ كسرةٌ تُحقن في المصدر الحقيقيّ في الذاكرة (المرساةُ فريدةٌ والحقنُ واقع، أو يتوقّف الفحص)، ويجب أن تُسقط
 * من الجداول ما يخصّها **بأعيانه** — لا أقلّ ولا أكثر — **وللسبب المقصود**، ويُطبع ما سقط.
 * (كانت ㉑ و㉑ب في `test-profile-writes.js`، ونُقلتا إلى هنا في v17.32 حين تجاوز ذاك حدَّ حجم الملفّ.)
 *
 * التشغيل:  node scripts/test-contact-number.js
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { ROOT, same, jsonb, makeServer, load } = require('./lib/profileHarness');

const PW = 'src/repositories/profileWrite.ts';
const PHONE = 'shared/phone.js';

let pass = 0;
let fail = 0;
let finished = false;
const check = (label, ok, detail) => {
    if (ok) { pass++; console.log('  ✓ ' + label); return; }
    fail++;
    console.log('  ✗ ' + label);
    if (detail) console.log('      ' + String(detail).slice(0, 1200));
};
// وعدٌ معلّقٌ يُفرغ حلقةَ الأحداث فيخرج Node بصفرٍ بلا ملخّص (CLAUDE.md v17.25) — فلا خروجَ قبل الملخّص.
process.on('beforeExit', () => { if (!finished) { console.log('\n❌ لم يكتمل الفحص — وعدٌ معلّق'); process.exit(1); } });

/** `shared/phone.js` كما يُشحن، أو بكسرةٍ مرساتُها فريدة (يُحمَّل من نصّه — لا من ذاكرة `require`). */
const loadPhone = (muts = []) => {
    const file = path.join(ROOT, PHONE);
    let code = fs.readFileSync(file, 'utf8');
    for (const { anchor, to } of muts) {
        if (code.split(anchor).length !== 2) throw new Error(`مرساةُ الكسرة ليست فريدة في ${PHONE} — الكسرةُ غيرُ موثوقة`);
        code = code.replace(anchor, () => to);
    }
    const mod = new Module(file, module);
    mod.filename = file;
    mod.paths = Module._nodeModulePaths(path.dirname(file));
    mod._compile(code, file);
    return mod.exports;
};

/* ═════════════════════════ الجداول ═════════════════════════ */
/** ① [المعرّف · الحساب · الجوّالُ الجديد · ما يُرجعه `phoneChangePatch`] */
const NEW = '0552222222';
const CHANGE = [
    ['يتبع الجوّالَ بصيغةٍ أخرى', { userType: 'seller', phone: '0551111111', contactPhone: '+966551111111' },
        { patch: { phone: NEW, contactPhone: NEW }, contactFollows: true, storeToo: true }],
    ['رقمٌ مستقلّ', { userType: 'seller', phone: '0551111111', contactPhone: '0559999999' },
        { patch: { phone: NEW }, contactFollows: false, storeToo: false }],
    ['فارغ', { userType: 'seller', phone: '0551111111', contactPhone: '' },
        { patch: { phone: NEW }, contactFollows: false, storeToo: false }],
    ['بلا جوّالٍ قديم', { userType: 'seller', phone: '', contactPhone: null },
        { patch: { phone: NEW }, contactFollows: false, storeToo: false }],
    // `storeToo`: لا صفحةَ متجرٍ للمشتري، ومتجرُ ناصر لحساب أدمن.
    ['مشترٍ', { userType: 'buyer', phone: '0551111111', contactPhone: '0551111111' },
        { patch: { phone: NEW, contactPhone: NEW }, contactFollows: true, storeToo: false }],
    ['أدمن', { userType: 'admin', phone: '0551111111', contactPhone: '0551111111' },
        { patch: { phone: NEW, contactPhone: NEW }, contactFollows: true, storeToo: true }],
];

/** ② [المعرّف · ما فُتح عليه الحقل · ما كُتب · النوع · ما يُكتب · صالح] */
const EDIT = [
    ['دوليّ⇐محلّيّ', '', '+966 50 123 4567', 'write', '0501234567', true],
    ['كما فُتح', '0501234567', '0501234567', 'unchanged', '0501234567', true],
    ['هو بصيغةٍ أخرى', '0501234567', '+966 50 123 4567', 'unchanged', '0501234567', true],
    ['هو بأرقامٍ فارسيّة', '0551111111', '۰۵۵۱۱۱۱۱۱۱', 'unchanged', '0551111111', true],
    ['00966', '', '00966501234567', 'write', '0501234567', true],
    ['9660', '', '9660501234567', 'write', '0501234567', true],
    // v17.32 (AUD-TQ-5 · AUD-CONTACT-3) — صفرٌ بعد المفتاح المكتوب (`+` · `00`) يُسقَط كما يُسقَط بعد «966» بلا مفتاح.
    ['+966 ثمّ صفرٌ قبل الجوّال', '', '+966 0 50 123 4567', 'write', '0501234567', true],
    ['009660', '', '009660501234567', 'write', '0501234567', true],
    ['00966 ثمّ صفر', '', '00966 0501234567', 'write', '0501234567', true],
    ['+966 ثمّ صفرٌ قبل الثابت', '', '+966 0 11 234 5678', 'write', '0112345678', true],
    ['بلا صفر', '', '501234567', 'write', '0501234567', true],
    ['أرقامٌ عربيّة', '', '٠٥٠١٢٣٤٥٦٧', 'write', '0501234567', true],
    ['أرقامٌ فارسيّة', '', '۰۵۰۱۲۳۴۵۶۷', 'write', '0501234567', true],
    ['رقمٌ آخرُ بمسافات', '0551111111', '055 111 1112', 'write', '0551111112', true],
    ['رقمان متلاصقان', '', '0501234567 / 0559876543', 'write', '05012345670559876543', false],
    ['خانةٌ زائدة', '', '05012345670', 'write', '05012345670', false],
    ['قصير', '', '0501', 'write', '0501', false],
    ['سبعَ عشرةَ خانة', '', '12345678901234567', 'write', '12345678901234567', false],
    ['ثابت', '', '0112345678', 'write', '0112345678', true],
    ['ثابتٌ بلا صفر', '', '11 234 5678', 'write', '0112345678', true],
    ['ثابتٌ دوليّ', '', '+966 11 234 5678', 'write', '0112345678', true],
    ['ثابتٌ بـ00966', '', '00966 11 234 5678', 'write', '0112345678', true],
    ['ثابتٌ بـ9660', '', '9660112345678', 'write', '0112345678', true],
    ['ثابتٌ بلا منطقة', '', '0152345678', 'write', '0152345678', false],
    ['ثابتٌ دوليٌّ بلا منطقة', '', '96615234567', 'write', '96615234567', false],
    ['الموحّد 920', '', '920012345', 'write', '920012345', true],
    ['الموحّد بمفتاح', '', '+966 9200 12345', 'write', '920012345', true],
    ['المجّانيّ 800', '', '8001234567', 'write', '8001234567', true],
    ['المجّانيّ بمفتاح', '', '+966 800 123 4567', 'write', '8001234567', true],
    // الدوليّ يُعرف بمفتاحه المكتوب (SEG32-5): يُحفظ بـ«+»، وبلا مفتاحٍ لا يُقبل أيّاً كان طولُه.
    ['مفتاحُ دولةٍ أخرى', '', '+20 100 123 4567', 'write', '+201001234567', true],
    ['دوليٌّ بـ+', '', '+971501234567', 'write', '+971501234567', true],
    ['دوليٌّ بـ00', '', '00971 50 123 4567', 'write', '+971501234567', true],
    ['دوليٌّ بأرقامٍ عربيّة', '', '+٩٧١ ٥٠ ١٢٣ ٤٥٦٧', 'write', '+971501234567', true],
    ['دوليٌّ بلا مفتاح', '', '971501234567', 'write', '971501234567', false],
    ['عشرُ خاناتٍ تبدأ بـ5', '', '5012345678', 'write', '5012345678', false],
    ['عشرُ خاناتٍ تبدأ بـ1', '', '1234567890', 'write', '1234567890', false],
    ['سعوديٌّ مشوّهٌ بـ+', '', '+966 1234', 'write', '+9661234', false],
    ['دوليٌّ يبدأ بصفر', '', '+0123456789', 'write', '+0123456789', false],
    ['دوليٌّ طويل', '', '+1234567890123456', 'write', '+1234567890123456', false],
    // v17.32 (AUD-TQ-7) — حدّا الطول بأعيانهما: ستُّ خاناتٍ تُرفض وسبعٌ تُقبل، وخمسَ عشرةَ تُقبل وستَّ عشرةَ («دوليٌّ طويل») تُرفض.
    ['دوليٌّ قصير', '', '+971 5', 'write', '+9715', false],
    ['دوليٌّ بستِّ خانات', '', '+123456', 'write', '+123456', false],
    ['دوليٌّ بسبعِ خانات', '', '+1234567', 'write', '+1234567', true],
    ['دوليٌّ بخمسَ عشرةَ خانة', '', '+123456789012345', 'write', '+123456789012345', true],
    // المحوُ والفراغ: نوعٌ مستقلّ يُسأل عنه، وفراغٌ لم يُمسّ ليس محواً.
    ['محو', '0501234567', '', 'erase', '', true],
    ['+ وحدها', '0501234567', '+', 'erase', '', true],
    ['فارغٌ لم يُمسّ', '', '', 'unchanged', '', true],
    ['null لم يُمسّ', null, '', 'unchanged', '', true],
    // المحفوظُ بصيغةٍ قديمة: ما لم يُمسّ لا يُفحص ولا يُكتب، وما مُسّ يُكتب بصيغته (SEG32-2).
    ['قديمٌ غيرُ صالحٍ لم يُمسّ', '12345', '12345', 'unchanged', '12345', true],
    ['قديمٌ متلاصقٌ لم يُمسّ', '0501234567 0559876543', '0501234567 0559876543', 'unchanged', '05012345670559876543', true],
    ['قديمٌ بـ+966 لم يُمسّ', '+966551111111', '+966551111111', 'unchanged', '0551111111', true],
    ['قديمٌ بلا + لم يُمسّ', '966501234567', '966501234567', 'unchanged', '0501234567', true],
    ['قديمٌ دوليٌّ بـ+ لم يُمسّ', '+971501234567', '+971501234567', 'unchanged', '+971501234567', true],
    ['المحفوظُ 966', '966501234567', '0501234567', 'write', '0501234567', true],
    ['قديمٌ بـ+966 مُسّ إلى صيغته', '+966551111111', '0551111111', 'write', '0551111111', true],
    ['قديمٌ دوليٌّ بلا + مُسّ فأُضيف +', '971501234567', '+971501234567', 'write', '+971501234567', true],
];

/** ③ [المعرّف · ما يُكتب في الحقل · ما يبقى فيه] */
const INPUT = [
    ['مفتاحٌ بمسافات', '+966 50 123', '+96650123'],
    ['أرقامٌ عربيّة', '٠٥٠١ ٢٣', '050123'],
    ['أرقامٌ عربيّةٌ بمفتاح', '+٩٧١ ٥٠', '+97150'],
    ['«+» في الوسط', '5+5', '55'],
    ['«+» مكرّرة', '++971', '+971'],
    ['أقواسٌ ومسافات', '  +1 (415) 555', '+1415555'],
    ['00 تبقى أرقاماً', '00971', '00971'],
    ['حروف', 'abc', ''],
];

/** ④ [المعرّف · الرقم · رقمُ واتساب (`''` = لا زرّ)] */
const WA = [
    ['المجّانيّ', '8001234567', ''],
    ['المجّانيّ بمسافات', '800 123 4567', ''],
    ['المجّانيّ بمفتاح', '+966 800 123 4567', ''],
    ['الموحّد', '920012345', ''],
    ['جوّال', '0501234567', '966501234567'],
    ['دوليّ', '+971501234567', '971501234567'],
    ['إحدى عشرةَ خانةً تبدأ بـ800', '80012345678', '80012345678'],
];
const TOTAL = CHANGE.length + EDIT.length + INPUT.length + WA.length;

/* ═════════════════════════ السيناريو ═════════════════════════ */
/** يُشغّل الجداولَ الأربعة على المصدر (أو على كسرةٍ فيه)، ويُعيد ما سقط بأسمائه وما رآه فيه. */
const run = async (m = {}) => {
    const { [PHONE]: phoneMuts = [], ...srcMuts } = m;
    const { W } = load(makeServer(), srcMuts);
    const P = loadPhone(phoneMuts);
    const ok = {};
    const got = {};
    const put = (id, good, seen) => {
        if (id in ok) throw new Error('معرّفٌ مكرّر: ' + id);
        ok[id] = good; got[id] = seen;
    };
    for (const [id, u, want] of CHANGE) {
        const r = W.phoneChangePatch(u, NEW);
        put('change:' + id, same(jsonb(r), jsonb(want)), r);
    }
    for (const [id, base, typed, kind, next, valid] of EDIT) {
        const r = W.contactEdit(base, typed);
        const seen = r && `${r.kind}:${r.next}:${r.valid}`;
        put('edit:' + id, seen === `${kind}:${next}:${valid}`, seen);
    }
    for (const [id, typed, want] of INPUT) {
        const r = W.contactInput(typed);
        put('input:' + id, r === want, r);
    }
    for (const [id, typed, want] of WA) {
        const r = P.waNumber(typed);
        put('wa:' + id, r === want, r);
    }
    const fell = Object.keys(ok).filter((id) => !ok[id]);
    return { ran: Object.keys(ok).length, fell, got: Object.fromEntries(fell.map((id) => [id, got[id]])) };
};

/* ═════════════════════════ الكسرات ═════════════════════════ */
const M = (file, anchor, to) => ({ [file]: [{ anchor, to }] });
// ① التبعيّة
const M_CHANGE_ALWAYS = M(PW, '    const contactFollows = samePhone(u.contactPhone, u.phone);\n', '    const contactFollows = true;\n');
const M_CHANGE_LITERAL = M(PW, '    const contactFollows = samePhone(u.contactPhone, u.phone);\n',
    "    const contactFollows = (u.contactPhone || '') === (u.phone || '');\n");
// ② الصيغة
const M_LAND_NOT_LOCAL = M(PW, "/^5\\d{8}$/.test(n) || /^1[1-467]\\d{7}$/.test(n) ? '0' + n", "/^5\\d{8}$/.test(n) ? '0' + n");
const M_00_NOT_INTL = M(PW, 'if (/^(\\+|00)/.test(t)) {', 'if (/^\\+/.test(t)) {');
const M_INTL_NO_PLUS = M(PW, ": '+' + cc;", ': cc;');
const M_RAW_NEXT = M(PW, 'const next = contactCanon(raw);', "const next = toLatinDigits(raw).replace(/\\D/g, '');");
// ② «لم يتغيّر»
const M_SAMEPHONE = M(PW, "raw === stored || next === stored ? 'unchanged'", "samePhone(raw, stored) ? 'unchanged'");
const M_CANON_BASE = M(PW, "raw === stored || next === stored ? 'unchanged'", "raw === stored || next === contactCanon(stored) ? 'unchanged'");
const M_UNTOUCHED_CHECKED = M(PW, "raw === stored || next === stored ? 'unchanged'", "next === stored ? 'unchanged'");
// ② الصلاحيّة
const M_NO_920 = M(PW, ' || /^920\\d{6}$/.test(c)', '');
const M_NO_800 = M(PW, ' || /^800\\d{7}$/.test(c)', '');
const M_VALID_ALWAYS = M(PW, "valid: kind !== 'write' || isContactNumber(next)", 'valid: true');
const M_INTL_BARE = M(PW, '/^\\+(?!966)[1-9]\\d{6,14}$/.test(c)', '/^\\+?(?!966)[1-9]\\d{6,14}$/.test(c)');
// v17.32 (AUD-TQ-7) — حدّا طول الدوليّ: كلُّ حدٍّ يُرخى ويُشدّ خانةً واحدة، فيسقط صفُّه وحده.
const INTL_LEN = '[1-9]\\d{6,14}$/.test(c)';
const M_INTL_NO_MIN = M(PW, INTL_LEN, '[1-9]\\d{0,14}$/.test(c)');
const M_INTL_MIN_5 = M(PW, INTL_LEN, '[1-9]\\d{5,14}$/.test(c)');
const M_INTL_MIN_7 = M(PW, INTL_LEN, '[1-9]\\d{7,14}$/.test(c)');
const M_INTL_MAX_15 = M(PW, INTL_LEN, '[1-9]\\d{6,15}$/.test(c)');
const M_INTL_MAX_13 = M(PW, INTL_LEN, '[1-9]\\d{6,13}$/.test(c)');
// v17.32 (AUD-TQ-5 · AUD-CONTACT-3) — صفرُ ما بعد المفتاح المكتوب
const M_PLUS_ZERO = M(PW, "saudiLocal(cc.slice(3).replace(/^0+/, ''))", 'saudiLocal(cc.slice(3))');
// ③ الحقل
const M_INPUT_NO_PLUS = M(PW, "toLatinDigits(v).replace(/[^\\d+]/g, '')", "toLatinDigits(v).replace(/\\D/g, '')");
const M_INPUT_NO_LATIN = M(PW, "toLatinDigits(v).replace(/[^\\d+]/g, '')", "String(v).replace(/[^\\d+]/g, '')");
const M_INPUT_INNER_PLUS = M(PW, ".replace(/(?!^)\\+/g, '')", '');
// ④ واتساب
const M_WA_800 = M(PHONE, "    if (/^800\\d{7}$/.test(d)) return '';\n", '');

(async () => {
    console.log('\n📞 رقمُ التواصل للمتجر — بالتنفيذ');
    const base = await run().catch((e) => ({ error: String(e && e.message || e) }));
    const fellIn = (prefix) => (base.fell || []).filter((id) => id.startsWith(prefix));
    const shown = (prefix) => JSON.stringify({ fell: fellIn(prefix), got: base.got });
    check(`① تغييرُ جوّال الدخول (${CHANGE.length} حالات): رقمُ التواصل يتبعه حين كان هو وحده — لا مستقلٌّ يُمحى ولا فارغٌ يُنشر، و«📞» لمن له صفحةُ متجر`,
        !base.error && fellIn('change:').length === 0, base.error || shown('change:'));
    check(`② ما يُكتب في ${EDIT.length} صيغةً يكتبها الناس: يُحفظ بصيغته الوحيدة، و«لم يتغيّر» لما لم يُمسّ أو طابق بنصّه، والمحفوظُ القديمُ يُصحَّح متى مُسّ، ولا يُقبل إلّا رقمٌ واحدٌ كامل`,
        !base.error && fellIn('edit:').length === 0, base.error || shown('edit:'));
    check(`③ الحقلُ وهو يُكتب (${INPUT.length} حالات): أرقامٌ لاتينيّة و«+» واحدةٌ في أوّله وحده`,
        !base.error && fellIn('input:').length === 0, base.error || shown('input:'));
    check(`④ زرُّ واتساب (${WA.length} حالات): المجّانيُّ والموحّدُ بلا زرّ، والجوّالُ والدوليُّ بزرّ`,
        !base.error && fellIn('wa:').length === 0, base.error || shown('wa:'));
    // جدولٌ ينقص يمرّ بلا أن يُسقط شيئاً — فعددُه مقيسٌ أيضاً.
    check(`والجداولُ كاملة: ${TOTAL} حالةً جرت (≥ 6 · 55 · 8 · 7)`,
        !base.error && base.ran === TOTAL && CHANGE.length >= 6 && EDIT.length >= 55 && INPUT.length >= 8 && WA.length >= 7,
        JSON.stringify({ ran: base.ran, TOTAL }));

    console.log('🔨 كسراتٌ مقصودة — كلٌّ يُسقط من الجداول حالاتِه بأعيانها، وللسبب المقصود');
    // v17.32 — صفوفٌ جديدةٌ تمرّ بقواعدَ قائمة فتنضمّ إلى ما تُسقطه كسراتُها (AUD-TQ-5 · AUD-CONTACT-3 · AUD-TQ-7).
    const ZERO_AFTER_KEY = ['edit:+966 ثمّ صفرٌ قبل الجوّال', 'edit:009660', 'edit:00966 ثمّ صفر', 'edit:+966 ثمّ صفرٌ قبل الثابت'];
    const INTL_BOUNDS = ['edit:دوليٌّ قصير', 'edit:دوليٌّ بستِّ خانات', 'edit:دوليٌّ بسبعِ خانات', 'edit:دوليٌّ بخمسَ عشرةَ خانة'];
    const kf = async (label, mutation, expect, because, why) => {
        let out;
        try { out = await run(mutation); } catch (e) { out = { error: String(e && e.message || e) }; }
        const fell = Array.isArray(out.fell) ? out.fell : [];
        let reason = false;
        try { reason = !out.error && !!because(out.got || {}); } catch { reason = false; }
        check(`${label} ⇒ ${why} — سقط: ${fell.join(' ، ') || 'لا شيء'}`,
            !out.error && same([...fell].sort(), [...expect].sort()) && reason, JSON.stringify(out));
    };
    await kf('التواصلُ يتبع كلَّ تغيير جوّال', M_CHANGE_ALWAYS,
        ['change:رقمٌ مستقلّ', 'change:فارغ', 'change:بلا جوّالٍ قديم'],
        (g) => g['change:رقمٌ مستقلّ'].patch.contactPhone === NEW, 'يُمحى رقمُ متجرٍ مستقلّ ويُنشر جوّالُ الدخول حيث كان فارغاً');
    await kf('التواصلُ يتبع بالحرف', M_CHANGE_LITERAL,
        ['change:يتبع الجوّالَ بصيغةٍ أخرى', 'change:بلا جوّالٍ قديم'],
        (g) => g['change:يتبع الجوّالَ بصيغةٍ أخرى'].contactFollows === false && g['change:بلا جوّالٍ قديم'].contactFollows === true,
        'يتخلّف رقمٌ هو الجوّالُ بصيغةٍ أخرى، ويُعَدّ الفراغان رقماً واحداً');
    await kf('الثابتُ ليس من صيغنا', M_LAND_NOT_LOCAL,
        ['edit:ثابتٌ بلا صفر', 'edit:ثابتٌ دوليّ', 'edit:ثابتٌ بـ00966', 'edit:ثابتٌ بـ9660', 'edit:+966 ثمّ صفرٌ قبل الثابت'],
        (g) => g['edit:ثابتٌ دوليّ'] === 'write:+966112345678:false', 'يُكتب الثابتُ بمفتاحه أو بلا صفره فيُرفض — والمكتوبُ 01… وحده يمرّ');
    await kf('«00» ليست مفتاحاً دوليّاً', M_00_NOT_INTL,
        ['edit:00966', 'edit:009660', 'edit:00966 ثمّ صفر', 'edit:ثابتٌ بـ00966', 'edit:دوليٌّ بـ00'],
        (g) => g['edit:دوليٌّ بـ00'] === 'write:00971501234567:false', 'يُرفض كلُّ رقمٍ كُتب بـ00 — سعوديّاً كان أو دوليّاً');
    await kf('الدوليُّ يُحفظ بلا «+»', M_INTL_NO_PLUS,
        ['edit:مفتاحُ دولةٍ أخرى', 'edit:دوليٌّ بـ+', 'edit:دوليٌّ بـ00', 'edit:دوليٌّ بأرقامٍ عربيّة', 'edit:دوليٌّ يبدأ بصفر', 'edit:دوليٌّ طويل',
            ...INTL_BOUNDS, 'edit:قديمٌ دوليٌّ بـ+ لم يُمسّ', 'edit:قديمٌ دوليٌّ بلا + مُسّ فأُضيف +'],
        (g) => g['edit:دوليٌّ بـ+'] === 'write:971501234567:false',
        'يصير «+971…» «971…» فيطلب `tel:` رقماً محلّياً لا وجودَ له (SEG32-5)');
    await kf('يُكتب ما كُتب', M_RAW_NEXT,
        ['edit:دوليّ⇐محلّيّ', 'edit:هو بصيغةٍ أخرى', 'edit:00966', 'edit:9660', ...ZERO_AFTER_KEY, 'edit:بلا صفر', 'edit:ثابتٌ بلا صفر', 'edit:ثابتٌ دوليّ',
            'edit:ثابتٌ بـ00966', 'edit:ثابتٌ بـ9660', 'edit:الموحّد بمفتاح', 'edit:المجّانيّ بمفتاح', 'edit:مفتاحُ دولةٍ أخرى', 'edit:دوليٌّ بـ+',
            'edit:دوليٌّ بـ00', 'edit:دوليٌّ بأرقامٍ عربيّة', 'edit:سعوديٌّ مشوّهٌ بـ+', 'edit:دوليٌّ يبدأ بصفر', 'edit:دوليٌّ طويل', ...INTL_BOUNDS,
            'edit:قديمٌ بـ+966 لم يُمسّ', 'edit:قديمٌ بلا + لم يُمسّ', 'edit:قديمٌ دوليٌّ بـ+ لم يُمسّ', 'edit:قديمٌ دوليٌّ بلا + مُسّ فأُضيف +'],
        (g) => g['edit:دوليّ⇐محلّيّ'] === 'write:966501234567:false',
        'يُقرأ ما كُتب حرفاً: «+966 50…» يصير «966…» فيُرفض رقمٌ صحيح، والدوليُّ يفقد «+» (SCR-3)');
    await kf('«لم يتغيّر» بـsamePhone', M_SAMEPHONE,
        ['edit:فارغٌ لم يُمسّ', 'edit:null لم يُمسّ', 'edit:المحفوظُ 966', 'edit:قديمٌ بـ+966 مُسّ إلى صيغته', 'edit:قديمٌ دوليٌّ بلا + مُسّ فأُضيف +'],
        (g) => g['edit:فارغٌ لم يُمسّ'] === 'erase::true' && g['edit:المحفوظُ 966'] === 'unchanged:0501234567:true',
        'فراغٌ لم يُمسّ يُعَدّ محواً فيُسأل عنه، ومحفوظٌ بصيغةٍ قديمة لا يُصحَّح أبداً');
    await kf('«لم يتغيّر» بصيغة المحفوظ', M_CANON_BASE,
        ['edit:المحفوظُ 966', 'edit:قديمٌ بـ+966 مُسّ إلى صيغته'],
        (g) => g['edit:المحفوظُ 966'] === 'unchanged:0501234567:true', 'يُكتب الرقمُ بصيغته فيُقال «لم يتغيّر» ويبقى المحفوظُ القديمُ أبداً (SEG32-2)');
    await kf('ما لم يُمسّ يُفحص', M_UNTOUCHED_CHECKED,
        ['edit:قديمٌ متلاصقٌ لم يُمسّ', 'edit:قديمٌ بـ+966 لم يُمسّ', 'edit:قديمٌ بلا + لم يُمسّ'],
        (g) => g['edit:قديمٌ متلاصقٌ لم يُمسّ'] === 'write:05012345670559876543:false',
        'رقمٌ قديمٌ لم يمسّه صاحبُه يقفل حفظَ ما سواه، وما لم يُمسّ يُكتب');
    await kf('الموحّدُ ليس رقماً', M_NO_920, ['edit:الموحّد 920', 'edit:الموحّد بمفتاح'],
        (g) => g['edit:الموحّد 920'] === 'write:920012345:false', 'يُرفض 920… في صيغتيه');
    await kf('المجّانيُّ ليس رقماً', M_NO_800, ['edit:المجّانيّ 800', 'edit:المجّانيّ بمفتاح'],
        (g) => g['edit:المجّانيّ 800'] === 'write:8001234567:false', 'يُرفض 800… في صيغتيه');
    await kf('كلُّ رقمٍ صالح', M_VALID_ALWAYS,
        ['edit:رقمان متلاصقان', 'edit:خانةٌ زائدة', 'edit:قصير', 'edit:سبعَ عشرةَ خانة', 'edit:ثابتٌ بلا منطقة', 'edit:ثابتٌ دوليٌّ بلا منطقة',
            'edit:دوليٌّ بلا مفتاح', 'edit:عشرُ خاناتٍ تبدأ بـ5', 'edit:عشرُ خاناتٍ تبدأ بـ1', 'edit:سعوديٌّ مشوّهٌ بـ+', 'edit:دوليٌّ يبدأ بصفر', 'edit:دوليٌّ طويل',
            'edit:دوليٌّ قصير', 'edit:دوليٌّ بستِّ خانات'],
        (g) => g['edit:رقمان متلاصقان'] === 'write:05012345670559876543:true', 'يُقبل رقمان متلاصقان والناقصُ والزائد (SCR-3)');
    await kf('الدوليُّ يُعرف بطوله', M_INTL_BARE,
        ['edit:دوليٌّ بلا مفتاح', 'edit:عشرُ خاناتٍ تبدأ بـ5', 'edit:عشرُ خاناتٍ تبدأ بـ1'],
        (g) => g['edit:عشرُ خاناتٍ تبدأ بـ5'] === 'write:5012345678:true', 'يُقبل جوّالٌ مشوّهٌ رقماً «دوليّاً» (SEG32-5)');
    await kf('الدوليُّ بلا حدٍّ أدنى', M_INTL_NO_MIN, ['edit:دوليٌّ قصير', 'edit:دوليٌّ بستِّ خانات'],
        (g) => g['edit:دوليٌّ قصير'] === 'write:+9715:true', 'يُقبل «+971 5» رقماً كاملاً (AUD-TQ-7)');
    await kf('الحدُّ الأدنى ستُّ خانات', M_INTL_MIN_5, ['edit:دوليٌّ بستِّ خانات'],
        (g) => g['edit:دوليٌّ بستِّ خانات'] === 'write:+123456:true', 'تُقبل ستُّ خانات');
    await kf('الحدُّ الأدنى ثماني خانات', M_INTL_MIN_7, ['edit:دوليٌّ بسبعِ خانات'],
        (g) => g['edit:دوليٌّ بسبعِ خانات'] === 'write:+1234567:false', 'تُرفض سبعُ خانات');
    await kf('الحدُّ الأعلى ستَّ عشرةَ خانة', M_INTL_MAX_15, ['edit:دوليٌّ طويل'],
        (g) => g['edit:دوليٌّ طويل'] === 'write:+1234567890123456:true', 'تُقبل ستَّ عشرةَ خانة، وحدُّ E.164 خمسَ عشرة');
    await kf('الحدُّ الأعلى أربعَ عشرةَ خانة', M_INTL_MAX_13, ['edit:دوليٌّ بخمسَ عشرةَ خانة'],
        (g) => g['edit:دوليٌّ بخمسَ عشرةَ خانة'] === 'write:+123456789012345:false', 'تُرفض خمسَ عشرةَ خانة');
    await kf('الصفرُ بعد المفتاح المكتوب يبقى', M_PLUS_ZERO,
        ZERO_AFTER_KEY,
        (g) => g['edit:+966 ثمّ صفرٌ قبل الجوّال'] === 'write:+9660501234567:false' && g['edit:009660'] === 'write:+9660501234567:false',
        'يصير «+966 0 50…» «+9660…» فيُرفض جوّالٌ صحيح (AUD-TQ-5 · AUD-CONTACT-3)');
    await kf('الحقلُ ينزع «+»', M_INPUT_NO_PLUS,
        ['input:مفتاحٌ بمسافات', 'input:أرقامٌ عربيّةٌ بمفتاح', 'input:«+» مكرّرة', 'input:أقواسٌ ومسافات'],
        (g) => g['input:أقواسٌ ومسافات'] === '1415555', 'لا يُكتب رقمٌ دوليّ أصلاً (SEG32-5)');
    await kf('الحقلُ لا يقرأ الأرقامَ العربيّة', M_INPUT_NO_LATIN,
        ['input:أرقامٌ عربيّة', 'input:أرقامٌ عربيّةٌ بمفتاح'],
        (g) => g['input:أرقامٌ عربيّة'] === '', 'تختفي الأرقامُ العربيّةُ وهي تُكتب');
    await kf('«+» في غير أوّله', M_INPUT_INNER_PLUS,
        ['input:«+» في الوسط', 'input:«+» مكرّرة'],
        (g) => g['input:«+» في الوسط'] === '5+5', 'يبقى «+» حيث لا معنى له');
    await kf('واتساب للمجّانيّ', M_WA_800,
        ['wa:المجّانيّ', 'wa:المجّانيّ بمسافات'],
        (g) => g['wa:المجّانيّ'] === '8001234567', 'يظهر زرٌّ يفتح `wa.me/800…` — رقماً لا وجودَ له (SEG32-5)');

    console.log(fail ? `\n❌ ${pass} ناجح · ${fail} فاشل` : `\n✅ ${pass} ناجح · 0 فاشل`);
    finished = true;
    process.exit(fail ? 1 : 0);
})().catch((e) => {
    console.log('\n❌ تعذّر التشغيل: ' + (e && e.stack || e));
    finished = true;
    process.exit(1);
});
