#!/usr/bin/env node
/**
 * test-badge-switch.js — مفتاحُ شارة «متجر موثّق» أمام المشترين (v17.54)
 *
 * طلبُ ناصر (٢٩ ديسمبر ٢٠٢٦): «اتحكم في زر متجر موثق اخليه يظهر او لا بشكل عام». وكان المفتاحُ موجوداً داخل بطاقةٍ
 * مطويّةٍ بعد أوضاع الإلزام فلم يره. تُشغَّل هنا البطاقةُ كما تُشحن فوق خادمٍ بديل (`lib/adminScreen`): أين المفتاح، وماذا
 * يكتب، وماذا يقول إن رُفض — ثمّ تُكسر كلُّ قاعدةٍ وحدها.
 */
'use strict';
process.exitCode = 1;
const { read } = require('./lib/realModules');
const { open, DOWN } = require('./lib/adminScreen');
const { makeBreakOf } = require('./lib/breakOf');

let pass = 0, fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? '  ✓' : '  ✗'} ${name}`); if (!ok && detail) console.log('      ' + detail); ok ? pass++ : fail++; };
const CARD = 'src/components/admin/verification/VerificationPolicyCard.tsx', PAGE = 'src/pages/StoreDetails.tsx', BADGE = 'src/components/VerifiedBadge.tsx';
const POLICY = { mode: 'required', kinds: { cr: true, freelance: false, business_sa: false }, vacation: false, sla_hours: 240, show_badge: true };
const ROW = 'إظهار الشارة على صفحات المتاجر';
const ON = 'شارة «متجر موثّق» للمشترين: ظاهرة', OFF = 'شارة «متجر موثّق» للمشترين: مخفية';

/** البطاقةُ بسياسةٍ محفوظة: `put` ما كُتب في الإعداد، و`forgot` كم مرّةً نُسيت الأجوبةُ المحفوظة. */
const card = async (patched, policy = {}, who = 'super', { refuse = false, props = {}, down = [] } = {}) => {
    const put = [], kept = { forgot: 0 }, tables = { verification: { ...POLICY, ...policy } };
    const ui = await open(CARD, who, {
        patched, props, tables, down,
        stubs: {
            'utils/memoAsync': { clearAsyncMemo: () => { kept.forgot++; }, memoAsync: (_k, _ms, ask) => ask() },
            'services/platformSettingWrite': {
                writePlatformSetting: async (key, value) => {
                    put.push([key, value]);
                    if (refuse) return 'هذا الإعدادُ لا تملك صلاحيّتَه.';
                    tables[key] = value;
                    return null;
                },
            },
            'repositories/verificationRepository': {
                DOC_KINDS: [{ kind: 'cr', ar: 'سجل تجاري' }],
                verificationRepository: { adminStats: async () => ({ ok: true, stats: { mode: policy.mode || 'required', pending: 0, policy: {} } }) },
            },
        },
    });
    return Object.assign(ui, { put, kept, tables, down });
};
/** قيمتان سواء، بلا نظرٍ إلى ترتيب المفاتيح. */
const flat = (o) => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v).map((x) => `${k}.${x}`) : [`${k}=${v}`])).sort();
const same = (a, b) => flat(a).join() === flat(b).join();

const cases = async (patched = {}) => {
    const got = {};
    let ui = await card(patched);
    const words = ui.text();
    got.first = words.indexOf('شارة «متجر موثّق» أمام المشترين') === 0 && ui.says('ظاهرة الآن', ROW) && ui.buttons(ON).length === 1;
    await ui.press(ON);
    got.off = ui.put.length === 1 && ui.put[0][0] === 'verification' && same(ui.put[0][1], { ...POLICY, show_badge: false })
        && ui.says('مخفية الآن', 'ولو كان موثّقاً') && ui.buttons(OFF).length === 1;
    got.told = ui.told.join() === '✅ أُخفيت الشارة عن المشترين في كل المتاجر.';
    got.forgot = ui.kept.forgot === 1;
    if (ui.buttons(OFF).length) await ui.press(OFF);
    got.on = ui.put.length === 2 && same(ui.put[1][1], POLICY) && ui.says('ظاهرة الآن') && ui.told[1] === '✅ صارت الشارة ظاهرة للمشترين على المتاجر الموثّقة.';

    ui = await card(patched, { mode: 'off', show_badge: false });
    got.anyMode = ui.buttons(OFF).length === 1;
    ui = await card(patched, {}, 'super', { refuse: true });
    await ui.press(ON);
    got.refused = ui.told.join() === '❌ هذا الإعدادُ لا تملك صلاحيّتَه.' && ui.says('ظاهرة الآن') && ui.kept.forgot === 0 && ui.buttons(ON).length === 1;
    ui = await card(patched, {}, ['tab_verification'], { props: { locked: 'ضبطُها لغيرك' } });
    got.helper = ui.says('ظاهرة الآن', ROW, 'ضبطُها لغيرك') && ui.buttons('شارة «متجر موثّق»').length === 0;

    // مديرٌ آخر غيّر المهلةَ والوضعَ والصفحةُ مفتوحة: المفتاحُ يكتب الشارةَ وحدها فوق المحفوظ الآن
    ui = await card(patched);
    const newer = ui.tables.verification = { ...POLICY, mode: 'advisory', sla_hours: 48, kinds: { cr: true, freelance: true, business_sa: false } };
    await ui.press(ON);
    got.others = ui.put.length === 1 && same(ui.put[0][1], { ...newer, show_badge: false });
    // ومن لم يصله المحفوظُ لا يكتب فوقه
    ui = await card(patched);
    ui.down.push('verification');
    await ui.press(ON);
    got.unread = ui.put.length === 0 && ui.told.join() === '❌ لم يُحفظ: تعذّرت قراءة الإعداد الحالي. تأكّد من الإنترنت ثم أعد المحاولة.';
    // إطفاءُ التوثيق لا يُخفي الشارة، ويُقال ذلك حين تكون ظاهرةً وحدها
    const turnOff = async (show_badge) => { const x = await card(patched, { show_badge }); await x.press('⚪️ مُطفأ'); return x.told.join(); };
    const [withBadge, without] = [await turnOff(true), await turnOff(false)];
    got.modeOff = /^✅ أُطفئ التوثيق/.test(withBadge) && /والشارة تبقى على المتاجر الموثّقة/.test(withBadge) && /^✅ أُطفئ التوثيق/.test(without) && !/الشارة/.test(without);
    // سياسةٌ لم تُقرأ: القسمُ ظاهرٌ بسببه وبزرٍّ يعيد، لا بطاقةٌ مطويّةٌ بلا مفتاح
    ui = await card(patched, {}, 'super', { down: ['verification'] });
    got.unreadable = ui.says('شارة «متجر موثّق» وسياسة التوثيق', 'تعذّرت قراءة السياسة') && !ui.buttons(ON).length && ui.buttons('أعِد المحاولة').length === 1;
    if (got.unreadable) { ui.down.length = 0; await ui.press('أعِد المحاولة'); got.unreadable = ui.buttons(ON).length === 1; }

    // أمام المشتري: لا تُرسم إلّا بجواب الخادم «نعم»، وفي موضعٍ واحدٍ من صفحة المتجر
    const badge = async (answer) => (await open(BADGE, [], { patched, props: { storeId: 's1' }, answers: { store_is_verified: answer } })).text();
    got.buyer = /متجر موثّق/.test(await badge(true)) && (await badge(false)) === '' && (await badge(DOWN)) === '' && [...read(PAGE).matchAll(/<VerifiedBadge key=\{[^}]*\}`\} storeId=\{id\}/g)].length === 1;
    return got;
};

const NAMES = {
    first: 'المفتاحُ أوّلُ ما في البطاقة، ظاهرٌ بلا فتح', off: 'إطفاؤه يكتب الشارةَ وحدها وبقيّةُ ضبط التوثيق كما هي، ويُقرأ ما حُفظ',
    told: 'ويُقال ما صار', forgot: 'وتُنسى الأجوبةُ المحفوظة فيُرى الأثرُ في صفحة المتجر فوراً', on: 'وتشغيلُه يُعيدها',
    anyMode: 'وموجودٌ والتوثيقُ مُطفأ', refused: 'وإن رُفض الحفظُ قيل السببُ وبقي على حاله', helper: 'ومن لا يضبط يرى حالَها بلا مفتاح',
    others: 'وما غيّره مديرٌ آخر والصفحةُ مفتوحةٌ يبقى كما غيّره', unread: 'ومن لم يصله المحفوظُ لا يكتب فوقه',
    modeOff: 'وإطفاءُ التوثيق يقول إن الشارة باقية، حين تكون ظاهرة', unreadable: 'وسياسةٌ لم تُقرأ: القسمُ ظاهرٌ بسببه وزرّه',
    buyer: 'وصفحةُ المتجر ترسمها بجواب الخادم وحده',
};

(async () => {
    console.log('\n══ مفتاحُ شارة «متجر موثّق» ══');
    const got = await cases();
    for (const [k, name] of Object.entries(NAMES)) check(name, got[k] === true);
    check('كلُّ حالةٍ لها اسم', Object.keys(got).every((k) => NAMES[k]));

    const src = read(CARD), brk = makeBreakOf(check), on = (broken) => cases({ [CARD]: broken });
    for (const [name, from, to, mustFail, mustPass] of [
        ['يُكتب المفتاحُ وحده فتُمحى الأنواع', '            kinds: next.kinds,\n', '', ['off', 'on'], ['told', 'helper']],
        ['يكتب القيمةَ التي هو عليها', 'save(() => ({ show_badge: !shown })', 'save(() => ({ show_badge: shown })', ['off'], ['first', 'helper']],
        ['يقول «أُخفيت» وإن رُفض', "if (!(await save(() => ({ show_badge: !shown }), 'badge'))) return;", "await save(() => ({ show_badge: !shown }), 'badge');", ['refused'], ['off', 'told']],
        ['ولا تُنسى الأجوبة', '                            clearAsyncMemo();\n', '', ['forgot'], ['off', 'told']],
        ['ويُكتب فوق ما رُسم لا فوق المحفوظ', 'const next = { ...now, ...patch(now) };', 'const next = { ...p, ...patch(p) };', ['others'], ['off', 'on']],
        ['ويُكتب ولم يُقرأ المحفوظ', 'now = policyOf(data?.value);', 'now = policyOf(data?.value) ?? p;', ['unread'], ['off', 'others']],
        ['وإطفاءُ التوثيق يَعِد باختفاء الشارة', "\\nوالشارة تبقى على المتاجر الموثّقة حتى تطفئ مفتاحها في أعلى الصفحة.", '', ['modeOff'], ['off']],
        ['وسياسةٌ لم تُقرأ بلا كلمة', '⚠️ {readErr}', '', ['unreadable'], ['first', 'off']],
        ['ومن لا يضبط يُعرض له المفتاح', 'right={canSet && (', 'right={(', ['helper'], ['first', 'off']],
    ]) await brk(name, src, from, to, on, mustFail, mustPass)();

    console.log(`\n${fail ? '❌' : '✅'} مفتاحُ الشارة: ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌', e); process.exitCode = 1; });
