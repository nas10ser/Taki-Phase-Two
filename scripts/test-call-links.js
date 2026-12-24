#!/usr/bin/env node
/**
 * رابطُ الاتصال ورسائلُ بطاقة الموقع (v17.41)
 * ══════════════════════════════════════════
 * زرُّ «📞 اتصال» كان يبني رابطَه من الرقم كما حُفظ: محفوظٌ قديمٌ «966501234567» يُطلب رقماً
 * محلّياً لا وجودَ له. ورسائلُ حفظ الموقع كانت عربيّةً لتاجرٍ واجهتُه إنجليزيّة.
 *   ① `telHref` على كلّ صيغةٍ محفوظة، ولا أحدَ يبني `tel:` غيرُها.
 *   ② أزرارُ الفرع الثلاثةُ تحملها، وتبقى لرقمِ المتجر حين لا رقمَ للفرع.
 *   ③ كلُّ رفضٍ لحفظ الموقع بلغة الواجهة، والقاعدةُ تُجيب بما تُجيب به.
 * ولكلٍّ كسرتُه في آخر الملفّ.
 */
'use strict';
process.exitCode = 1;
const { ROOT, read, makeLoader, live } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');
const { walk } = require('./lib/walk');

let pass = 0, fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); ok ? pass++ : fail++; };

const TEL = 'src/utils/telHref.ts', ROW = 'src/components/BranchContactRow.tsx', REPO = 'src/repositories/branchRepository.ts';

const NUMBERS = [
    ['966501234567', 'tel:0501234567'], ['+966 50 123 4567', 'tel:0501234567'], ['00966501234567', 'tel:0501234567'],
    ['0501234567', 'tel:0501234567'], ['501234567', 'tel:0501234567'], ['٠٥٠١٢٣٤٥٦٧', 'tel:0501234567'],
    ['011 234 5678', 'tel:0112345678'], ['920012345', 'tel:920012345'], ['8001234567', 'tel:8001234567'],
    ['+971 50 123 4567', 'tel:+971501234567'], ['', undefined], [null, undefined], ['—', undefined],
];

const loader = (patched, answer) => makeLoader({
    patched,
    stubs: { 'services/supabaseClient': { supabase: { from: () => ({ update: () => ({ eq: () => ({ select: async () => answer }) }) }) } } },
});

const linkCases = (patched = {}) => {
    const load = loader(patched);
    const { telHref } = load(TEL);
    const wrong = NUMBERS.filter(([raw, want]) => telHref(raw) !== want).map(([raw]) => `${raw} ⇐ ${telHref(raw)}`);
    const Row = load(ROW).BranchContactRow || load(ROW).default;
    const calls = (props) => live(Row, { isRTL: true, branchName: 'فرع الرياض', ...props })
        .all((el) => el.type === 'a' && /^tel:|^$/.test(String(el.props.href ?? ''))).map((el) => el.props.href).join();
    const row = ['row', 'card', 'inline'].map((variant) => calls({ variant, branchPhone: '966501234567', storePhone: '0555555555' }));
    return {
        numbers: wrong.length === 0, wrong: wrong.join(' · '),
        row: row.join('|') === Array(3).fill('tel:0501234567').join('|'), rowGot: row.join('|'),
        store: calls({ variant: 'card', branchPhone: '', storePhone: '966555555555' }) === 'tel:0555555555',
    };
};

const onlyBuilder = (patched = {}) => {
    const files = walk(ROOT, ['src'], /\.tsx?$/);
    const raw = files.filter((f) => f !== TEL && /tel:\$\{|['"`]tel:['"`]\s*\+/.test(patched[f] ?? read(f)));
    return { only: files.length > 200 && raw.length === 0, raw: raw.join(' ') };
};

const AR = /[\u0600-\u06FF]/;
const messageCases = async (patched = {}) => {
    const refusals = [
        ['بلا صلاحيّة', { data: [], error: null }, (r, en) => r.setCard('b', { nameAr: 'x' }, en)],
        ['بلا صلاحيّة (إظهار)', { data: [], error: null }, (r, en) => r.setDisplayed('b', true, en)],
        ['سقفُ الباقة', { data: null, error: { message: 'BRANCH_DISPLAY_CAP:3' } }, (r, en) => r.setDisplayed('b', true, en)],
        ['اسمٌ مكرّر', { data: null, error: { message: 'BRANCH_NAME_DUP' } }, (r, en) => r.setCard('b', { nameAr: 'x' }, en)],
        ['خطأٌ عامّ', { data: null, error: { message: 'boom' } }, (r, en) => r.setCard('b', { nameAr: 'x' }, en)],
        ['خطأٌ عامّ (إظهار)', { data: null, error: { message: 'boom' } }, (r, en) => r.setDisplayed('b', true, en)],
        ['اسمٌ فارغ', { data: [{}], error: null }, (r, en) => r.setCard('b', { nameAr: '  ' }, en)],
        ['رقمٌ لا يصحّ', { data: [{}], error: null }, (r, en) => r.setCard('b', { phone: '123' }, en)],
    ];
    const bad = [], said = [];
    const err = console.error; console.error = () => {};
    try {
        for (const [name, answer, ask] of refusals) {
            const repo = loader(patched, answer)(REPO).branchRepository;
            const ar = await ask(repo, true), en = await ask(repo, false);
            if (ar.ok || en.ok || !AR.test(ar.error || '') || !/[a-z]{3}/i.test(en.error || '') || AR.test(en.error)) bad.push(name);
            said.push(en.error);
        }
        const fine = await loader(patched, { data: [{ id: 'b' }], error: null })(REPO).branchRepository.setCard('b', { nameAr: 'x', phone: '0501234567' }, false);
        if (!fine.ok) bad.push('الحفظُ السليم');
    } finally { console.error = err; }
    return { messages: bad.length === 0, bad: bad.join(' · '), cap: said[2].includes('3') };
};

let done = false;
process.on('beforeExit', () => { if (!done) { console.log('\n❌ توقّف الاختبارُ قبل أن يكتمل'); process.exit(1); } });
(async () => {
    const l = linkCases(), o = onlyBuilder(), m = await messageCases();
    console.log('① الرابط');
    check(`🔴 كلُّ صيغةٍ محفوظة تُطلب كما يطلبها الجوّال (${NUMBERS.length} رقماً)`, l.numbers, l.wrong);
    check('🔴 ولا أحدَ يبني `tel:` غيرُها في الواجهة كلّها', o.only, o.raw);
    console.log('\n② أزرارُ الفرع');
    check('الأشكالُ الثلاثةُ تطلب رقمَ الفرع صحيحاً', l.row, l.rowGot);
    check('ورقمَ المتجر حين لا رقمَ للفرع', l.store);
    console.log('\n③ رسائلُ حفظ الموقع');
    check('🔴 كلُّ رفضٍ بلغة الواجهة: عربيٌّ للعربيّ وإنجليزيٌّ للإنجليزيّ', m.messages, m.bad);
    check('وسقفُ الباقة يذكر العدد', m.cap);

    const breakOf = makeBreakOf(check);
    const make = (file, cases) => (name, from, to, mustFail, mustPass) => {
        if (read(file).split(from).length !== 2) throw new Error(`مرساةٌ غيرُ فريدة في ${file}: ${from}`);
        return breakOf(name, read(file), from, to, (src) => cases({ [file]: src }), mustFail, mustPass);
    };
    const tel = make(TEL, linkCases), row = make(ROW, linkCases), msg = make(REPO, messageCases), src = make('src/pages/BookingReceipt.tsx', onlyBuilder);
    console.log('\n🔨 الكسرات');
    for (const b of [
        tel('الرقمُ كما حُفظ', 'contactCanon(raw)', "String(raw ?? '')", ['numbers', 'row', 'store']),
        tel('بلا رقمٍ ⇐ وصلةٌ إلى الصفحة نفسِها', ': undefined', ": ''", ['numbers'], ['row', 'store']),
        row('زرُّ الفرع يطلب رقمَ المتجر', 'telHref(phone)', 'telHref(storePhone)', ['row'], ['numbers', 'store']),
        msg('رفضُ الصلاحيّة عربيٌّ دائماً', 'const notSaved = (isRTL: boolean): string => isRTL', 'const notSaved = (isRTL: boolean): string => (isRTL || true)', ['messages'], ['cap']),
        msg('والاسمُ المكرّر', "isRTL\n                    ? 'لديك موقعٌ آخر", "(isRTL || true)\n                    ? 'لديك موقعٌ آخر", ['messages'], ['cap']),
        src('رابطٌ يُبنى باليد', 'telHref(data.buyer_phone)', '`tel:${data.buyer_phone}`', ['only']),
    ]) await b();

    console.log(fail ? `\n❌ ${pass} ناجح · ${fail} فاشل` : `\n✅ ${pass} ناجح · 0 فاشل`);
    done = true;
    process.exit(fail ? 1 : 0);
})();
